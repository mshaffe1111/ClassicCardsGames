import { describe, expect, it } from 'vitest';
import type { Card, MascotId, Rank, Suit } from '../../src/core/types';
import {
  MOBILE_ACTIVE_BANTER_MAX_CHARS,
  SIX_MAX_ROUTINE_WAVE_CEILING_MS,
  TURNING_POINT_HEADLINE_MAX_CHARS,
  TURNING_POINT_SUBLINE_MAX_CHARS,
} from '../../src/games/BroadcastTelemetryContract';
import {
  computeOverlappedWaveMs,
  evaluatePokerHand,
  validateBroadcastText,
} from '../../src/games/BroadcastTelemetryEngine';
import { createSeededPhysicsRng } from '../../src/games/cardPhysicsRng';
import {
  POKER_SEAT_COMPASS_6MAX,
  resolveSeatCompass6Max,
  snapChipBetAmount,
  type PokerBluffConfessionKind,
} from '../../src/games/PokerBlackjackContract';
import {
  applyPokerAction,
  assertPokerCardConservation52,
  assertPokerChipConservation,
  buildConfessionLine,
  buildPokerSidePots,
  choosePokerCpuDecision,
  clockwiseOffsetLeftOfButton,
  computeChenPreflopScore,
  createInitialPokerState,
  createPokerStandardDeck,
  getPokerArchetypeParams,
  getPokerLegalActions,
  resolvePokerActionBeat,
  stepPokerCpuTurn,
  stepPokerRunoutToShowdown,
  toPokerBlackjackSceneVisual,
  toPokerBroadcastSnapshot,
  toPokerCpuPublicView,
  validatePokerAction,
  type PokerPlayerCount,
  type PokerState,
} from '../../src/games/poker-holdem';

// ============================================================================
// Deterministic Test Deck Builder (Exact 52 Unique Cards)
// ============================================================================

function makeCard(rank: Rank, suit: Suit): Card {
  return { id: `${suit}-${rank}`, suit, rank };
}

/**
 * Builds a valid 52-card deck (top = index 51, popped via `deck.pop()`) that deals:
 * - Exact hole cards to each seat in deal order (round-robin starting clockwise left of `dealerSeatIndex`)
 * - Exact flop (3), turn (1), river (1) with genuine distinct burn cards before each street!
 */
function buildDeterministicHoldemDeck(params: {
  playerCount: number;
  dealerSeatIndex: number;
  holeCardsBySeatIndex: Record<number, [Card, Card]>;
  flop?: [Card, Card, Card];
  turn?: Card;
  river?: Card;
}): Card[] {
  const full = createPokerStandardDeck();
  const used = new Set<string>();
  const take = (c: Card): Card => {
    const key = `${c.suit}-${c.rank}`;
    if (used.has(key)) throw new Error(`Duplicate card in deterministic deck spec: ${key}`);
    used.add(key);
    return { id: key, suit: c.suit, rank: c.rank };
  };

  // Deal order: clockwise starting immediately left of dealerSeatIndex
  const dealOrder: number[] = [];
  for (let offset = 1; offset <= params.playerCount; offset += 1) {
    dealOrder.push((params.dealerSeatIndex + offset) % params.playerCount);
  }

  // Reserve explicitly requested cards first so filler cards never collide
  for (const idx of dealOrder) {
    const pair = params.holeCardsBySeatIndex[idx];
    if (pair) {
      take(pair[0]);
      take(pair[1]);
    }
  }
  const flopCards = params.flop ? params.flop.map(take) : [];
  const turnCard = params.turn ? take(params.turn) : null;
  const riverCard = params.river ? take(params.river) : null;

  const filler = full.filter((c) => !used.has(`${c.suit}-${c.rank}`));
  let fillerCursor = 0;
  const nextFiller = (): Card => {
    const c = filler[fillerCursor];
    fillerCursor += 1;
    if (!c) throw new Error('Ran out of filler cards');
    return c;
  };

  // Build pop sequence from TOP of deck (popped first -> last)
  const popSequence: Card[] = [];

  // Round 1 of hole cards
  const resolvedHoles: Record<number, [Card, Card]> = {};
  for (const idx of dealOrder) {
    const explicit = params.holeCardsBySeatIndex[idx];
    resolvedHoles[idx] = explicit ?? [nextFiller(), nextFiller()];
  }
  for (const idx of dealOrder) {
    popSequence.push(resolvedHoles[idx][0]);
  }
  // Round 2 of hole cards
  for (const idx of dealOrder) {
    popSequence.push(resolvedHoles[idx][1]);
  }

  // Burn 1 + Flop (3)
  popSequence.push(nextFiller());
  if (flopCards.length === 3) {
    popSequence.push(flopCards[0], flopCards[1], flopCards[2]);
  } else {
    popSequence.push(nextFiller(), nextFiller(), nextFiller());
  }

  // Burn 1 + Turn (1)
  popSequence.push(nextFiller());
  popSequence.push(turnCard ?? nextFiller());

  // Burn 1 + River (1)
  popSequence.push(nextFiller());
  popSequence.push(riverCard ?? nextFiller());

  // Remaining deck cards
  while (fillerCursor < filler.length) {
    popSequence.push(nextFiller());
  }

  // Since `deck.pop()` draws from the END of the array, reverse popSequence!
  return popSequence.reverse();
}

function assertVisualChipConservation(state: PokerState): void {
  const visual = toPokerBlackjackSceneVisual(state);
  const stackSum = Object.values(visual.seatStackChips ?? {}).reduce<number>((sum, v) => sum + (v ?? 0), 0);
  const betSum = Object.values(visual.seatBetChips ?? {}).reduce<number>((sum, v) => sum + (v ?? 0), 0);
  const mainPot = visual.pokerPotChips ?? 0;
  const sidePotSum = (visual.pokerSidePots ?? []).reduce((sum, v) => sum + v, 0);
  expect(stackSum + betSum + mainPot + sidePotSum).toBe(state.tableTotalChips);

  if (state.phase === 'betting') {
    const liveSidePotSum = state.sidePots.reduce((sum, p) => sum + p.amount, 0);
    expect(liveSidePotSum).toBe(state.potChips);
    const anyNonFoldedAllIn = state.seats.some((s) => !s.eliminated && !s.folded && s.allIn);
    if (!anyNonFoldedAllIn) {
      expect(state.sidePots.length).toBeLessThanOrEqual(1);
    }
  }
}

function playSingleHandToCompletion(
  initial: PokerState,
  rngSeed: number,
  checkEveryStep = true,
): { finalState: PokerState; actionsTaken: number; hadRunout: boolean } {
  const rng = createSeededPhysicsRng(rngSeed);
  let state = initial;
  let actionsTaken = 0;
  let hadRunout = false;

  if (checkEveryStep) {
    assertPokerCardConservation52(state);
    assertPokerChipConservation(state);
    assertVisualChipConservation(state);
  }

  while (state.phase === 'betting' || state.phase === 'all_in_runout') {
    if (actionsTaken > 200) {
      throw new Error(`Soft-lock detected on hand ${state.handNumber} (${state.street}, phase=${state.phase})`);
    }

    if (state.phase === 'all_in_runout') {
      hadRunout = true;
      expect(state.allInRunout).not.toBeNull();
      expect(state.postHandXRay).toBeNull();
      state = applyPokerAction(state, { type: 'ADVANCE_RUNOUT' });
    } else {
      expect(state.allInRunout).toBeNull();
      expect(state.postHandXRay).toBeNull();
      const { state: next } = stepPokerCpuTurn(state, rng);
      expect(next.lastRejection).toBeNull();
      state = next;
    }

    actionsTaken += 1;
    if (checkEveryStep) {
      assertPokerCardConservation52(state);
      assertPokerChipConservation(state);
      assertVisualChipConservation(state);
    }
  }

  expect(state.phase === 'hand_over' || state.phase === 'match_over').toBe(true);
  expect(state.allInRunout).toBeNull();
  expect(state.postHandXRay).not.toBeNull();
  assertPokerCardConservation52(state);
  assertPokerChipConservation(state);
  assertVisualChipConservation(state);

  return { finalState: state, actionsTaken, hadRunout };
}

// ============================================================================
// 1. 1,000+ Monte Carlo Hands across 2P, 3P, 4P & 6P 6-Max
// ============================================================================

describe('6-Max No-Limit Texas Hold\'em — 1,500-Hand Monte Carlo Stress & Conservation', () => {
  const tableConfigs: Array<{ count: PokerPlayerCount; hands: number; seedBase: number; ante: number }> = [
    { count: 2, hands: 300, seedBase: 1001, ante: 0 },
    { count: 3, hands: 300, seedBase: 2001, ante: 0 },
    { count: 4, hands: 300, seedBase: 3001, ante: 2 },
    { count: 5, hands: 300, seedBase: 3501, ante: 3 },
    { count: 6, hands: 300, seedBase: 4001, ante: 5 },
  ];

  for (const cfg of tableConfigs) {
    it(`runs ${cfg.hands} consecutive ${cfg.count}P hands with 0 throws, 0 soft-locks, 100% 52-card & chip conservation`, () => {
      let state = createInitialPokerState({
        playerCount: cfg.count,
        difficulty: 'club',
        smallBlind: 10,
        bigBlind: 20,
        ante: cfg.ante,
        startingStack: 400,
        seed: cfg.seedBase,
      });

      let completedHands = 0;
      let matchResets = 0;
      let totalActions = 0;

      for (let h = 0; h < cfg.hands; h += 1) {
        const { finalState, actionsTaken } = playSingleHandToCompletion(
          state,
          cfg.seedBase * 31 + h * 17,
          true,
        );
        completedHands += 1;
        totalActions += actionsTaken;

        // Verify compass invariants match PokerBlackjackContract 6-Max mapping
        for (let i = 0; i < finalState.seats.length; i += 1) {
          expect(finalState.seats[i].compass).toBe(resolveSeatCompass6Max(i, cfg.count));
          expect(finalState.seats[i].compass).toBe(POKER_SEAT_COMPASS_6MAX[cfg.count][i]);
        }

        if (finalState.phase === 'match_over') {
          matchResets += 1;
          state = createInitialPokerState({
            playerCount: cfg.count,
            difficulty: matchResets % 3 === 0 ? 'master' : matchResets % 2 === 0 ? 'relaxed' : 'club',
            smallBlind: 10,
            bigBlind: 20,
            ante: cfg.ante,
            startingStack: 400,
            seed: cfg.seedBase + matchResets * 997,
          });
        } else {
          const prevBb = finalState.bigBlindSeatIndex;
          const n = finalState.seats.length;
          let expectedNextBb = -1;
          for (let offset = 1; offset <= n; offset += 1) {
            const idx = (prevBb + offset) % n;
            if (finalState.seats[idx].stack > 0) {
              expectedNextBb = idx;
              break;
            }
          }
          state = applyPokerAction(finalState, { type: 'START_NEXT_HAND' });
          expect(state.lastRejection).toBeNull();
          // WSOP/TDA Rule 34: zero double consecutive Big Blinds & zero skipped Big Blinds!
          expect(state.bigBlindSeatIndex).not.toBe(prevBb);
          expect(state.bigBlindSeatIndex).toBe(expectedNextBb);
        }
      }

      expect(completedHands).toBe(cfg.hands);
      expect(totalActions).toBeGreaterThan(cfg.hands);
    }, 30000);
  }
});

// ============================================================================
// 2. 2P Heads-Up Button === SB Rule + 3–6P Blinds, Short-Stack Blinds & Burn
// ============================================================================

describe('6-Max No-Limit Texas Hold\'em — Heads-Up & Multi-Way Blinds, Action Order & Burn', () => {
  it('enforces exact 2P Heads-Up Button === SB rule: Button acts FIRST preflop and SECOND postflop', () => {
    const deck = buildDeterministicHoldemDeck({
      playerCount: 2,
      dealerSeatIndex: 0,
      holeCardsBySeatIndex: {
        0: [makeCard(14, 'spades'), makeCard(13, 'spades')],
        1: [makeCard(12, 'hearts'), makeCard(11, 'hearts')],
      },
      flop: [makeCard(2, 'clubs'), makeCard(7, 'diamonds'), makeCard(9, 'spades')],
      turn: makeCard(4, 'hearts'),
      river: makeCard(3, 'clubs'),
    });

    let state = createInitialPokerState({
      playerCount: 2,
      opponents: ['vesper'],
      smallBlind: 10,
      bigBlind: 20,
      startingStack: 1000,
      initialDealerSeatIndex: 0,
      presetDeck: deck,
    });

    // Button === SB === Seat 0; Non-Button === BB === Seat 1
    expect(state.dealerSeatIndex).toBe(0);
    expect(state.smallBlindSeatIndex).toBe(0);
    expect(state.bigBlindSeatIndex).toBe(1);
    expect(state.seats[0].streetBet).toBe(10);
    expect(state.seats[1].streetBet).toBe(20);
    expect(state.potChips).toBe(30);

    // Preflop: Button (Seat 0 / SB) acts FIRST!
    expect(state.activeSeatIndex).toBe(0);

    // Button limps (calls $10) -> BB (Seat 1) gets live option!
    state = applyPokerAction(state, { type: 'CALL', actorId: 'human' });
    expect(state.activeSeatIndex).toBe(1);
    expect(getPokerLegalActions(state, 1).canCheck).toBe(true);
    expect(getPokerLegalActions(state, 1).canRaise).toBe(true);

    // BB checks -> Flop dealt (1 card burned + 3 community cards!)
    state = applyPokerAction(state, { type: 'CHECK', actorId: 'cpu-1' });
    expect(state.street).toBe('flop');
    expect(state.burned.length).toBe(1);
    expect(state.communityCards.length).toBe(3);
    assertPokerCardConservation52(state);

    // Postflop: BB (Seat 1) acts FIRST, Button (Seat 0) acts SECOND!
    expect(state.activeSeatIndex).toBe(1);
    state = applyPokerAction(state, { type: 'CHECK', actorId: 'cpu-1' });
    expect(state.activeSeatIndex).toBe(0);

    // Button checks -> Turn dealt (2 burned + 4 community), BB acts first again
    state = applyPokerAction(state, { type: 'CHECK', actorId: 'human' });
    expect(state.street).toBe('turn');
    expect(state.burned.length).toBe(2);
    expect(state.communityCards.length).toBe(4);
    expect(state.activeSeatIndex).toBe(1);

    // Check-check Turn -> River dealt (3 burned + 5 community), BB acts first again
    state = applyPokerAction(state, { type: 'CHECK', actorId: 'cpu-1' });
    state = applyPokerAction(state, { type: 'CHECK', actorId: 'human' });
    expect(state.street).toBe('river');
    expect(state.burned.length).toBe(3);
    expect(state.communityCards.length).toBe(5);
    expect(state.activeSeatIndex).toBe(1);

    // Check-check River -> Showdown, A♠K♠ wins!
    state = applyPokerAction(state, { type: 'CHECK', actorId: 'cpu-1' });
    state = applyPokerAction(state, { type: 'CHECK', actorId: 'human' });
    expect(state.phase).toBe('hand_over');
    expect(state.seats[0].stack).toBe(1020);
    expect(state.seats[1].stack).toBe(980);
    assertPokerChipConservation(state);

    // Next hand rotates Button to Seat 1 (SB = Seat 1, BB = Seat 0, Seat 1 acts FIRST preflop!)
    const hand2 = applyPokerAction(state, { type: 'START_NEXT_HAND' });
    expect(hand2.dealerSeatIndex).toBe(1);
    expect(hand2.smallBlindSeatIndex).toBe(1);
    expect(hand2.bigBlindSeatIndex).toBe(0);
    expect(hand2.activeSeatIndex).toBe(1);
    assertPokerCardConservation52(hand2);
    assertPokerChipConservation(hand2);
  });

  it('handles 6-Max clockwise SB/BB/UTG preflop and SB-first postflop cleanly', () => {
    let state = createInitialPokerState({
      playerCount: 6,
      smallBlind: 10,
      bigBlind: 20,
      startingStack: 1000,
      initialDealerSeatIndex: 0,
      seed: 77,
    });

    expect(state.dealerSeatIndex).toBe(0);
    expect(state.smallBlindSeatIndex).toBe(1);
    expect(state.bigBlindSeatIndex).toBe(2);
    expect(state.activeSeatIndex).toBe(3); // UTG = clockwise left of BB!

    // Fold seats 3, 4, 5, 0 -> SB calls -> BB checks -> Flop opens with SB (Seat 1)!
    state = applyPokerAction(state, { type: 'FOLD', actorId: 'cpu-3' });
    state = applyPokerAction(state, { type: 'FOLD', actorId: 'cpu-4' });
    state = applyPokerAction(state, { type: 'FOLD', actorId: 'cpu-5' });
    state = applyPokerAction(state, { type: 'FOLD', actorId: 'human' });
    expect(state.activeSeatIndex).toBe(1);
    state = applyPokerAction(state, { type: 'CALL', actorId: 'cpu-1' });
    expect(state.activeSeatIndex).toBe(2);
    state = applyPokerAction(state, { type: 'CHECK', actorId: 'cpu-2' });

    expect(state.street).toBe('flop');
    expect(state.activeSeatIndex).toBe(1); // First active seat clockwise left of Button!
    assertPokerCardConservation52(state);
    assertPokerChipConservation(state);
  });

  it('handles short-stack blinds cleanly without negative stacks and auto-locks runout when covered', () => {
    // 2P where SB (Seat 0) only has $5 vs $10 SB / $20 BB -> SB posts $5 all-in, BB posts $20, $15 uncalled refunded!
    const state = createInitialPokerState({
      playerCount: 2,
      smallBlind: 10,
      bigBlind: 20,
      startingStacks: [5, 500],
      initialDealerSeatIndex: 0,
      seed: 123,
    });

    expect(state.seats[0].stack).toBe(0);
    expect(state.seats[1].stack).toBe(495); // $500 - $5 matched ($15 uncalled immediately refunded!)
    expect(state.potChips).toBe(10);
    expect(state.phase).toBe('all_in_runout');
    expect(state.allInRunout).not.toBeNull();
    assertPokerCardConservation52(state);
    assertPokerChipConservation(state);

    const settled = stepPokerRunoutToShowdown(state);
    expect(settled.phase === 'hand_over' || settled.phase === 'match_over').toBe(true);
    assertPokerChipConservation(settled);
  });

  it('handles 3P short-BB after BTN folds cleanly (auto-refund when SB > BB, exact partial call when SB < BB)', () => {
    // Case A: 3P, blinds 10/20, BB only has $5 (all-in). BTN folds -> SB ($10) ALREADY covers BB ($5)!
    // Must auto-refund $5 uncalled to SB and immediately lock all_in_runout (NEVER ask SB to call ghost $10!).
    let stateA = createInitialPokerState({
      playerCount: 3,
      smallBlind: 10,
      bigBlind: 20,
      startingStacks: [500, 500, 5],
      initialDealerSeatIndex: 0,
      seed: 141,
    });
    expect(stateA.activeSeatIndex).toBe(0); // BTN acts first preflop in 3P!
    stateA = applyPokerAction(stateA, { type: 'FOLD', actorId: 'human' });
    expect(stateA.phase).toBe('all_in_runout');
    expect(stateA.seats[1].stack).toBe(495); // $5 uncalled returned to SB!
    expect(stateA.potChips).toBe(10);        // $5 SB + $5 BB
    assertPokerChipConservation(stateA);

    // Case B: 3P, blinds 10/20, BB only has $15 (all-in). BTN folds -> SB ($10) only needs to call $5 (NOT $10)!
    let stateB = createInitialPokerState({
      playerCount: 3,
      smallBlind: 10,
      bigBlind: 20,
      startingStacks: [500, 500, 15],
      initialDealerSeatIndex: 0,
      seed: 142,
    });
    stateB = applyPokerAction(stateB, { type: 'FOLD', actorId: 'human' });
    expect(stateB.phase).toBe('betting');
    expect(stateB.activeSeatIndex).toBe(1); // SB acts
    const sbLegal = getPokerLegalActions(stateB, 1);
    expect(sbLegal.toCallChips).toBe(5);    // Exact $15 - $10 = $5!
    expect(sbLegal.canRaise).toBe(false);   // Nobody else has chips behind!
    stateB = applyPokerAction(stateB, { type: 'CALL', actorId: 'cpu-1' });
    expect(stateB.phase).toBe('all_in_runout');
    expect(stateB.seats[1].stack).toBe(485);
    expect(stateB.potChips).toBe(30);
    assertPokerChipConservation(stateB);
  });

  it('transitions seamlessly from 3P to 2P Heads-Up Button=SB rules when a player busts out', () => {
    const deck = buildDeterministicHoldemDeck({
      playerCount: 3,
      dealerSeatIndex: 0,
      holeCardsBySeatIndex: {
        0: [makeCard(14, 'spades'), makeCard(14, 'hearts')], // Hero AA
        1: [makeCard(7, 'clubs'), makeCard(2, 'diamonds')],  // SB folds
        2: [makeCard(13, 'clubs'), makeCard(13, 'diamonds')], // BB KK (short stack 50 -> busts!)
      },
      flop: [makeCard(3, 'spades'), makeCard(8, 'hearts'), makeCard(10, 'clubs')],
      turn: makeCard(4, 'diamonds'),
      river: makeCard(9, 'spades'),
    });

    let state = createInitialPokerState({
      playerCount: 3,
      smallBlind: 10,
      bigBlind: 20,
      startingStacks: [500, 500, 50],
      initialDealerSeatIndex: 0,
      presetDeck: deck,
    });
    // BTN raises to 50, SB folds, BB calls all-in 50 -> Hero AA busts BB KK!
    state = applyPokerAction(state, { type: 'RAISE', actorId: 'human', raiseTo: 50 });
    state = applyPokerAction(state, { type: 'FOLD', actorId: 'cpu-1' });
    state = applyPokerAction(state, { type: 'CALL', actorId: 'cpu-2' });
    state = stepPokerRunoutToShowdown(state);
    expect(state.phase).toBe('hand_over');
    expect(state.seats[2].stack).toBe(0);
    expect(state.seats[2].eliminated).toBe(true);

    // Hand 2: Only Seats 0 and 1 remain -> exact 2P Heads-Up Button=SB rules!
    const hand2 = applyPokerAction(state, { type: 'START_NEXT_HAND' });
    expect(hand2.seats[2].eliminated).toBe(true);
    expect(hand2.seats[2].holeCards).toHaveLength(0);
    expect(hand2.dealerSeatIndex).toBe(1);
    expect(hand2.smallBlindSeatIndex).toBe(1); // Button === SB in Heads-Up!
    expect(hand2.bigBlindSeatIndex).toBe(0);   // Other alive seat === BB!
    expect(hand2.activeSeatIndex).toBe(1);     // Button/SB acts FIRST preflop!
    assertPokerCardConservation52(hand2);
    assertPokerChipConservation(hand2);
  });
});

// ============================================================================
// 3. Exact WSOP / TDA Rule 47 — Short All-In Non-Reopen & Min-Raise Rules
// ============================================================================

describe('6-Max No-Limit Texas Hold\'em — TDA Rule 47 Short All-In Non-Reopen', () => {
  it('blocks Player A from re-raising after Player B short all-in 130 (< min-raise 200), while unacted Player C CAN raise to >= 230', () => {
    // 3P table: Seat 0 (Dealer=C, stack 1000), Seat 1 (SB=A, stack 1000), Seat 2 (BB=B, stack 150 -> 130 left on Flop!)
    let state = createInitialPokerState({
      playerCount: 3,
      opponents: ['vesper', 'barnaby'],
      smallBlind: 10,
      bigBlind: 20,
      startingStacks: [1000, 1000, 150],
      initialDealerSeatIndex: 0,
      seed: 555,
    });

    // Preflop: Seat 0 (BTN/C) calls 20, Seat 1 (SB/A) calls 10 (total 20), Seat 2 (BB/B) checks -> Flop!
    // Stacks entering Flop: C=980, A=980, B=130!
    state = applyPokerAction(state, { type: 'CALL', actorId: 'human' });
    state = applyPokerAction(state, { type: 'CALL', actorId: 'cpu-1' });
    state = applyPokerAction(state, { type: 'CHECK', actorId: 'cpu-2' });
    expect(state.street).toBe('flop');
    expect(state.seats[1].stack).toBe(980); // Player A (cpu-1)
    expect(state.seats[2].stack).toBe(130); // Player B (cpu-2)
    expect(state.seats[0].stack).toBe(980); // Player C (human)
    expect(state.activeSeatIndex).toBe(1);  // Player A acts first postflop!

    // 1) Player A bets 100
    state = applyPokerAction(state, { type: 'BET', actorId: 'cpu-1', amount: 100 });
    expect(state.currentBet).toBe(100);
    expect(state.minRaiseIncrement).toBe(100);
    expect(state.lastFullRaiseSeatId).toBe('cpu-1');
    expect(state.actedSinceLastFullRaise).toEqual(['cpu-1']);
    expect(state.activeSeatIndex).toBe(2);

    // 2) Player B goes all-in for 130 (+30 < minRaiseIncrement 100 -> SHORT ALL-IN!)
    state = applyPokerAction(state, { type: 'ALL_IN', actorId: 'cpu-2' });
    expect(state.currentBet).toBe(130);
    expect(state.minRaiseIncrement).toBe(100); // UNCHANGED!
    expect(state.lastFullRaiseSeatId).toBe('cpu-1'); // UNCHANGED!
    expect(state.actedSinceLastFullRaise).toContain('cpu-1');
    expect(state.activeSeatIndex).toBe(0); // Unacted Player C (human)!

    // 3) Verify unacted Player C CAN still raise to >= 230!
    const legalC = getPokerLegalActions(state, 0);
    expect(legalC.canRaise).toBe(true);
    expect(legalC.minRaiseToChips).toBe(230); // 130 + 100!
    expect(validatePokerAction(state, { type: 'RAISE', actorId: 'human', raiseTo: 229 }).valid).toBe(false);
    expect(validatePokerAction(state, { type: 'RAISE', actorId: 'human', raiseTo: 230 }).valid).toBe(true);

    // Branch A: Player C calls 130 -> action returns to Player A -> Player A has canRaise === false!
    const branchCall = applyPokerAction(state, { type: 'CALL', actorId: 'human' });
    expect(branchCall.activeSeatIndex).toBe(1); // Back to Player A!
    const legalA = getPokerLegalActions(branchCall, 1);
    expect(legalA.canRaise).toBe(false);
    expect(legalA.canAllIn).toBe(false);
    expect(legalA.canCall).toBe(true);
    expect(legalA.toCallChips).toBe(30);
    expect(legalA.canFold).toBe(true);

    // Raise & All-in MUST be rejected for Player A!
    expect(validatePokerAction(branchCall, { type: 'RAISE', actorId: 'cpu-1', raiseTo: 230 }).valid).toBe(false);
    expect(validatePokerAction(branchCall, { type: 'ALL_IN', actorId: 'cpu-1' }).valid).toBe(false);
    const rejectedRaise = applyPokerAction(branchCall, { type: 'RAISE', actorId: 'cpu-1', raiseTo: 230 });
    expect(rejectedRaise.lastRejection).not.toBeNull();
    expect(rejectedRaise.currentBet).toBe(130);
    expect(rejectedRaise.activeSeatIndex).toBe(1);

    // Calling $30 succeeds and advances to Turn!
    const afterACall = applyPokerAction(branchCall, { type: 'CALL', actorId: 'cpu-1' });
    expect(afterACall.lastRejection).toBeNull();
    expect(afterACall.street).toBe('turn');
    assertPokerChipConservation(afterACall);

    // Branch B: Player C makes a FULL raise to 230 -> action IS reopened for Player A!
    const branchRaise = applyPokerAction(state, { type: 'RAISE', actorId: 'human', raiseTo: 230 });
    expect(branchRaise.currentBet).toBe(230);
    expect(branchRaise.minRaiseIncrement).toBe(100);
    expect(branchRaise.lastFullRaiseSeatId).toBe('human');
    expect(branchRaise.activeSeatIndex).toBe(1); // Back to Player A!
    const legalAReopened = getPokerLegalActions(branchRaise, 1);
    expect(legalAReopened.canRaise).toBe(true);
    expect(legalAReopened.minRaiseToChips).toBe(330);
    assertPokerChipConservation(branchRaise);
  });

  it('reopens action when cumulative multiple short all-ins reach >= minRaiseIncrement (TDA Rule 47)', () => {
    // 4P: Seat 0 (BTN, 1000), Seat 1 (SB=A, 1000), Seat 2 (BB=B, 180 -> 160 on Flop), Seat 3 (UTG=C, 230 -> 210 on Flop)
    let state = createInitialPokerState({
      playerCount: 4,
      smallBlind: 10,
      bigBlind: 20,
      startingStacks: [1000, 1000, 180, 230],
      initialDealerSeatIndex: 0,
      seed: 666,
    });
    state = applyPokerAction(state, { type: 'CALL', actorId: 'cpu-3' });
    state = applyPokerAction(state, { type: 'CALL', actorId: 'human' });
    state = applyPokerAction(state, { type: 'CALL', actorId: 'cpu-1' });
    state = applyPokerAction(state, { type: 'CHECK', actorId: 'cpu-2' });
    expect(state.street).toBe('flop');

    // A (cpu-1) bets 100
    state = applyPokerAction(state, { type: 'BET', actorId: 'cpu-1', amount: 100 });
    // B (cpu-2) short all-in 160 (+60 < 100) -> does NOT reopen yet
    state = applyPokerAction(state, { type: 'ALL_IN', actorId: 'cpu-2' });
    expect(state.actedSinceLastFullRaise).toContain('cpu-1');
    // C (cpu-3) all-in 210 (+110 cumulative over 100 >= 100!) -> REOPENS action!
    state = applyPokerAction(state, { type: 'ALL_IN', actorId: 'cpu-3' });
    expect(state.actedSinceLastFullRaise).toEqual(['cpu-3']);
    // BTN (human) calls 210 (still has chips behind, so A can raise BTN!)
    state = applyPokerAction(state, { type: 'CALL', actorId: 'human' });
    expect(state.activeSeatIndex).toBe(1);
    const legalA = getPokerLegalActions(state, 1);
    expect(legalA.canRaise).toBe(true);
    // TDA Rule 43: cumulative short all-ins (+60 and +50) MUST NOT inflate minRaiseIncrement (stays 100 -> minRaiseTo 310, NOT 320!)
    expect(state.minRaiseIncrement).toBe(100);
    expect(legalA.minRaiseToChips).toBe(310);
    assertPokerChipConservation(state);
  });

  it('enforces official TDA Rule 47 5-player cumulative short all-in: reopens A (100->200) while keeping intervening caller C (125->200, +75 < 100) LOCKED', () => {
    // 5P: Seat 0 (BTN=E, 1000), Seat 1 (SB=A, 1000), Seat 2 (BB=B, 145 -> 125 on Flop),
    //     Seat 3 (UTG=C, 1000), Seat 4 (CO=D, 220 -> 200 on Flop)
    let state = createInitialPokerState({
      playerCount: 5,
      smallBlind: 10,
      bigBlind: 20,
      startingStacks: [1000, 1000, 145, 1000, 220],
      initialDealerSeatIndex: 0,
      seed: 677,
    });
    // Preflop limps: UTG(3), CO(4), BTN(0), SB(1), BB(2) check -> Flop!
    state = applyPokerAction(state, { type: 'CALL', actorId: 'cpu-3' });
    state = applyPokerAction(state, { type: 'CALL', actorId: 'cpu-4' });
    state = applyPokerAction(state, { type: 'CALL', actorId: 'human' });
    state = applyPokerAction(state, { type: 'CALL', actorId: 'cpu-1' });
    state = applyPokerAction(state, { type: 'CHECK', actorId: 'cpu-2' });
    expect(state.street).toBe('flop');
    expect(state.seats[2].stack).toBe(125); // B
    expect(state.seats[4].stack).toBe(200); // D

    // 1) A (Seat 1) opens for 100
    state = applyPokerAction(state, { type: 'BET', actorId: 'cpu-1', amount: 100 });
    // 2) B (Seat 2) short all-in for 125 (+25 < 100)
    state = applyPokerAction(state, { type: 'ALL_IN', actorId: 'cpu-2' });
    // 3) C (Seat 3) CALLS 125! (intervening caller at 125)
    state = applyPokerAction(state, { type: 'CALL', actorId: 'cpu-3' });
    // 4) D (Seat 4) short all-in for 200 (+75 over 125; +100 cumulative over A's 100!)
    state = applyPokerAction(state, { type: 'ALL_IN', actorId: 'cpu-4' });
    // 5) E (Seat 0 / human) calls 200
    state = applyPokerAction(state, { type: 'CALL', actorId: 'human' });

    // Action returns to A (Seat 1): 200 - 100 = 100 >= 100 -> A IS REOPENED (minRaiseTo = 300)!
    expect(state.activeSeatIndex).toBe(1);
    expect(state.minRaiseIncrement).toBe(100);
    const legalA = getPokerLegalActions(state, 1);
    expect(legalA.canRaise).toBe(true);
    expect(legalA.minRaiseToChips).toBe(300);

    // Suppose A calls 200 -> action goes to intervening caller C (Seat 3)!
    // C acted at 125 and only faces +75 (< 100 minRaiseIncrement) -> C MUST BE LOCKED (canRaise === false)!
    state = applyPokerAction(state, { type: 'CALL', actorId: 'cpu-1' });
    expect(state.activeSeatIndex).toBe(3);
    const legalC = getPokerLegalActions(state, 3);
    expect(legalC.canRaise).toBe(false);
    expect(legalC.canAllIn).toBe(false);
    expect(legalC.canCall).toBe(true);
    expect(legalC.toCallChips).toBe(75);
    expect(validatePokerAction(state, { type: 'RAISE', actorId: 'cpu-3', raiseTo: 300 }).valid).toBe(false);
    expect(validatePokerAction(state, { type: 'ALL_IN', actorId: 'cpu-3' }).valid).toBe(false);

    // Calling 75 closes Flop cleanly -> Turn!
    state = applyPokerAction(state, { type: 'CALL', actorId: 'cpu-3' });
    expect(state.street).toBe('turn');
    assertPokerChipConservation(state);
  });

  it('blocks prior checker from raising after a short opening all-in bet (< bigBlind) postflop', () => {
    // 3P: BTN (0, 500), SB (1, 500), BB (2, 30 -> 10 on Flop!)
    let state = createInitialPokerState({
      playerCount: 3,
      smallBlind: 10,
      bigBlind: 20,
      startingStacks: [500, 500, 30],
      initialDealerSeatIndex: 0,
      seed: 688,
    });
    state = applyPokerAction(state, { type: 'CALL', actorId: 'human' });
    state = applyPokerAction(state, { type: 'CALL', actorId: 'cpu-1' });
    state = applyPokerAction(state, { type: 'CHECK', actorId: 'cpu-2' });
    expect(state.street).toBe('flop');
    expect(state.seats[2].stack).toBe(10);

    // SB checks -> BB shoves $10 (< $20 bigBlind) -> BTN calls $10 -> SB cannot raise!
    state = applyPokerAction(state, { type: 'CHECK', actorId: 'cpu-1' });
    state = applyPokerAction(state, { type: 'ALL_IN', actorId: 'cpu-2' });
    expect(state.currentBet).toBe(10);
    expect(state.minRaiseIncrement).toBe(20);
    // Unacted BTN CAN raise to >= 30
    expect(getPokerLegalActions(state, 0).canRaise).toBe(true);
    expect(getPokerLegalActions(state, 0).minRaiseToChips).toBe(30);

    state = applyPokerAction(state, { type: 'CALL', actorId: 'human' });
    expect(state.activeSeatIndex).toBe(1);
    const sbLegal = getPokerLegalActions(state, 1);
    expect(sbLegal.canRaise).toBe(false);
    expect(sbLegal.canCall).toBe(true);
    expect(sbLegal.toCallChips).toBe(10);
    state = applyPokerAction(state, { type: 'CALL', actorId: 'cpu-1' });
    expect(state.street).toBe('turn');
    assertPokerChipConservation(state);
  });
});

// ============================================================================
// 4. 4-Way Uneven All-In + Folded Dead Money + Uncalled Refund + Side Pots
// ============================================================================

describe('6-Max No-Limit Texas Hold\'em — Multi-Way Side Pots, Dead Money & Uncalled Refund', () => {
  it('computes exact Main Pot, Side Pot 1, Side Pot 2, folded dead money & uncalled refund in pure buildPokerSidePots', () => {
    const res = buildPokerSidePots([
      { id: 'A', totalCommitted: 100, folded: false },
      { id: 'B', totalCommitted: 150, folded: true }, // Folded dead money!
      { id: 'C', totalCommitted: 250, folded: false },
      { id: 'D', totalCommitted: 400, folded: false },
      { id: 'E', totalCommitted: 600, folded: false }, // $200 uncalled excess!
    ]);

    expect(res.uncalledRefund).toEqual({ seatId: 'E', amount: 200 });
    expect(res.pots).toHaveLength(3);

    // Main Pot: 100 * 5 = $500; eligible [A, C, D, E] (folded B excluded!)
    expect(res.pots[0]).toMatchObject({
      potIndex: 0,
      label: 'Main Pot',
      amount: 500,
      eligibleSeatIds: ['A', 'C', 'D', 'E'],
    });
    expect(res.pots[0].eligibleSeatIds).not.toContain('B');

    // Side Pot 1: B's extra 50 + (C,D,E)'s 150 each = 50 + 450 = $500; eligible [C, D, E]
    expect(res.pots[1]).toMatchObject({
      potIndex: 1,
      label: 'Side Pot 1',
      amount: 500,
      eligibleSeatIds: ['C', 'D', 'E'],
    });

    // Side Pot 2: (D, E)'s extra 150 each = $300; eligible [D, E]
    expect(res.pots[2]).toMatchObject({
      potIndex: 2,
      label: 'Side Pot 2',
      amount: 300,
      eligibleSeatIds: ['D', 'E'],
    });

    // Exact chip conservation: 200 refund + 500 + 500 + 300 === 1500 === 100+150+250+400+600
    expect(res.totalPotChips + res.uncalledRefund!.amount).toBe(1500);
  });

  it('merges folded dead money cleanly without creating phantom side pots', () => {
    const res = buildPokerSidePots([
      { id: 'Folded1', totalCommitted: 20, folded: true },
      { id: 'Folded2', totalCommitted: 60, folded: true },
      { id: 'Active1', totalCommitted: 200, folded: false },
      { id: 'Active2', totalCommitted: 200, folded: false },
    ]);
    expect(res.uncalledRefund).toBeNull();
    expect(res.pots).toHaveLength(1);
    expect(res.pots[0]).toMatchObject({
      label: 'Main Pot',
      amount: 480,
      eligibleSeatIds: ['Active1', 'Active2'],
    });
  });

  it('settles a live 5-seat uneven all-in + folded dead money + uncalled excess hand dollar-for-dollar', () => {
    // Seat 0 (BTN, E): stack 600, holds 2♣3♦ (worst active hand -> gets $200 uncalled refund!)
    // Seat 1 (SB, A): stack 100, holds A♠A♥ (BEST hand -> wins Main Pot $500!)
    // Seat 2 (BB, B): stack 500, raises to 150 then folds (dead money $150!)
    // Seat 3 (UTG, C): stack 250, holds K♠K♥ (2nd BEST -> wins Side Pot 1 $500!)
    // Seat 4 (CO, D): stack 400, holds Q♠Q♥ (3rd BEST -> wins Side Pot 2 $300!)
    const deck = buildDeterministicHoldemDeck({
      playerCount: 5,
      dealerSeatIndex: 0,
      holeCardsBySeatIndex: {
        0: [makeCard(2, 'clubs'), makeCard(3, 'diamonds')],
        1: [makeCard(14, 'spades'), makeCard(14, 'hearts')],
        2: [makeCard(9, 'clubs'), makeCard(8, 'clubs')],
        3: [makeCard(13, 'spades'), makeCard(13, 'hearts')],
        4: [makeCard(12, 'spades'), makeCard(12, 'hearts')],
      },
      flop: [makeCard(4, 'spades'), makeCard(7, 'hearts'), makeCard(10, 'diamonds')],
      turn: makeCard(6, 'clubs'),
      river: makeCard(11, 'spades'),
    });

    let state = createInitialPokerState({
      playerCount: 5,
      smallBlind: 10,
      bigBlind: 20,
      startingStacks: [600, 100, 500, 250, 400],
      initialDealerSeatIndex: 0,
      presetDeck: deck,
    });

    // Preflop action:
    // UTG (Seat 3, C, 250): calls 20
    state = applyPokerAction(state, { type: 'CALL', actorId: 'cpu-3' });
    // CO (Seat 4, D, 400): calls 20
    state = applyPokerAction(state, { type: 'CALL', actorId: 'cpu-4' });
    // BTN (Seat 0, E, 600): calls 20
    state = applyPokerAction(state, { type: 'CALL', actorId: 'human' });
    // SB (Seat 1, A, 100): calls 10 (total 20)
    state = applyPokerAction(state, { type: 'CALL', actorId: 'cpu-1' });
    // BB (Seat 2, B, 500): raises to 150!
    state = applyPokerAction(state, { type: 'RAISE', actorId: 'cpu-2', raiseTo: 150 });
    // UTG (Seat 3, C, 250): ALL-IN for 250!
    state = applyPokerAction(state, { type: 'ALL_IN', actorId: 'cpu-3' });
    // CO (Seat 4, D, 400): ALL-IN for 400!
    state = applyPokerAction(state, { type: 'ALL_IN', actorId: 'cpu-4' });
    // BTN (Seat 0, E, 600): ALL-IN for 600!
    state = applyPokerAction(state, { type: 'ALL_IN', actorId: 'human' });
    // SB (Seat 1, A, 100): ALL-IN CALL for 100!
    state = applyPokerAction(state, { type: 'CALL', actorId: 'cpu-1' });
    // BB (Seat 2, B, 500, already put in 150): FOLDS! (leaves $150 dead money!)
    state = applyPokerAction(state, { type: 'FOLD', actorId: 'cpu-2' });

    // Action closed -> $200 uncalled refunded to Seat 0 immediately -> all_in_runout locked!
    expect(state.phase).toBe('all_in_runout');
    expect(state.seats[0].stack).toBe(200);
    expect(state.seats[0].uncalledRefunded).toBe(200);
    expect(state.potChips).toBe(1300); // 500 Main + 500 Side 1 + 300 Side 2
    expect(state.sidePots.map((p) => p.amount)).toEqual([500, 500, 300]);
    assertPokerChipConservation(state);

    // Run out to showdown
    const settled = stepPokerRunoutToShowdown(state);
    expect(settled.phase).toBe('hand_over');
    assertPokerCardConservation52(settled);
    assertPokerChipConservation(settled);

    // Exact dollar-for-dollar final stacks!
    expect(settled.seats[1].stack).toBe(500); // A (AA) won Main Pot $500!
    expect(settled.seats[3].stack).toBe(500); // C (KK) won Side Pot 1 $500!
    expect(settled.seats[4].stack).toBe(300); // D (QQ) won Side Pot 2 $300!
    expect(settled.seats[0].stack).toBe(200); // E (23o) kept $200 uncalled refund!
    expect(settled.seats[2].stack).toBe(350); // B started 500, folded 150 -> 350!
    expect(settled.seats.reduce((s, p) => s + p.stack, 0)).toBe(1850);
    // Distinct Main + Side pot winners MUST NOT be falsely labeled "Split Pot"!
    expect(settled.headline).not.toContain('Split Pot');
    // Verify sceneVisual during all-in runout did NOT double-count Main Pot in pokerSidePots, and cleared after settlement!
    const runoutVisual = toPokerBlackjackSceneVisual(state);
    expect(runoutVisual.pokerPotChips).toBe(500);
    expect(runoutVisual.pokerSidePots).toEqual([500, 300]);
    const settledVisual = toPokerBlackjackSceneVisual(settled);
    expect(settledVisual.pokerPotChips).toBe(0);
    expect(settledVisual.pokerSidePots).toEqual([]);
  });

  it('settles a live dead-money-only top side pot cleanly (C bets 300, B all-in 200, A shoves 500, C folds -> $200 refund + $600 Main + $200 Side 1 [A])', () => {
    // Seat 0 (BTN=A, stack 520 -> 500 on Flop, 7♣2♦ loses Main Pot to B's AA!)
    // Seat 1 (SB=C, stack 620 -> 600 on Flop, bets 300 then folds!)
    // Seat 2 (BB=B, stack 220 -> 200 on Flop, A♠A♥ wins Main Pot!)
    const deck = buildDeterministicHoldemDeck({
      playerCount: 3,
      dealerSeatIndex: 0,
      holeCardsBySeatIndex: {
        0: [makeCard(7, 'clubs'), makeCard(2, 'diamonds')],
        1: [makeCard(10, 'clubs'), makeCard(9, 'diamonds')],
        2: [makeCard(14, 'spades'), makeCard(14, 'hearts')],
      },
      flop: [makeCard(4, 'spades'), makeCard(8, 'hearts'), makeCard(12, 'clubs')],
      turn: makeCard(5, 'diamonds'),
      river: makeCard(13, 'spades'),
    });

    let state = createInitialPokerState({
      playerCount: 3,
      smallBlind: 10,
      bigBlind: 20,
      startingStacks: [520, 620, 220],
      initialDealerSeatIndex: 0,
      presetDeck: deck,
    });
    // Preflop: all limp 20 -> Flop pot = 60, stacks: A=500, C=600, B=200
    state = applyPokerAction(state, { type: 'CALL', actorId: 'human' });
    state = applyPokerAction(state, { type: 'CALL', actorId: 'cpu-1' });
    state = applyPokerAction(state, { type: 'CHECK', actorId: 'cpu-2' });
    expect(state.street).toBe('flop');

    // Flop: C bets 300 -> B calls all-in 200 -> A shoves 500 -> C folds!
    state = applyPokerAction(state, { type: 'BET', actorId: 'cpu-1', amount: 300 });
    state = applyPokerAction(state, { type: 'CALL', actorId: 'cpu-2' });
    state = applyPokerAction(state, { type: 'ALL_IN', actorId: 'human' });
    state = applyPokerAction(state, { type: 'FOLD', actorId: 'cpu-1' });

    // A put 520 total, C folded at 320 total, B all-in at 220 total -> A gets 200 refund!
    expect(state.phase).toBe('all_in_runout');
    expect(state.seats[0].uncalledRefunded).toBe(200);
    expect(state.seats[0].stack).toBe(200);
    // Main Pot: 220 * 3 = 660 [A, B]; Side Pot 1: 100(A) + 100(C folded) = 200 [A only]!
    expect(state.sidePots).toHaveLength(2);
    expect(state.sidePots[0]).toMatchObject({ label: 'Main Pot', amount: 660, eligibleSeatIds: ['human', 'cpu-2'] });
    expect(state.sidePots[1]).toMatchObject({ label: 'Side Pot 1', amount: 200, eligibleSeatIds: ['human'] });
    assertPokerChipConservation(state);

    const settled = stepPokerRunoutToShowdown(state);
    expect(settled.phase).toBe('hand_over');
    // B (AA) wins Main Pot $660; A (72o) STILL collects uncontested Side Pot 1 $200 + keeps $200 refund = $400!
    expect(settled.seats[2].stack).toBe(660);
    expect(settled.seats[0].stack).toBe(400);
    expect(settled.seats[1].stack).toBe(300); // Started 620, folded after putting in 320
    assertPokerChipConservation(settled);
  });

  it('handles simultaneous odd-chip splits on BOTH Main Pot AND Side Pot in the same hand across rotated buttons', () => {
    for (let buttonIdx = 0; buttonIdx < 4; buttonIdx += 1) {
      // Board Royal Flush -> ALL remaining seats chop BOTH Main Pot AND Side Pot!
      // 4P with SB=1, BB=10:
      // Seat left of button (SB) has stack 1 (all-in for $1? No: SB folds leaving $1 dead money!
      // Wait: to get odd chips in BOTH Main and Side pots:
      // Seat A (short all-in): commits 101; Seat B: commits 202; Seat C: commits 202; Seat D (folded): commits 102!
      // Wait: Main Pot = 101*4 = 404 (split 3 ways -> 134*3 + 2 odd chips!);
      // Side Pot 1 = 1(D folded) + 101(B) + 101(C) = 203 (split 2 ways -> 101*2 + 1 odd chip!)
      const deck = buildDeterministicHoldemDeck({
        playerCount: 4,
        dealerSeatIndex: buttonIdx,
        holeCardsBySeatIndex: {
          0: [makeCard(2, 'clubs'), makeCard(3, 'clubs')],
          1: [makeCard(4, 'diamonds'), makeCard(5, 'diamonds')],
          2: [makeCard(6, 'hearts'), makeCard(7, 'hearts')],
          3: [makeCard(8, 'clubs'), makeCard(9, 'clubs')],
        },
        flop: [makeCard(10, 'spades'), makeCard(11, 'spades'), makeCard(12, 'spades')],
        turn: makeCard(13, 'spades'),
        river: makeCard(14, 'spades'),
      });

      const sbIdx = (buttonIdx + 1) % 4;
      const bbIdx = (buttonIdx + 2) % 4;
      const utgIdx = (buttonIdx + 3) % 4;
      const stacks = [0, 0, 0, 0];
      stacks[utgIdx] = 101; // A: all-in 101
      stacks[buttonIdx] = 202; // B: all-in 202
      stacks[sbIdx] = 500; // D: raises to 102 then folds!
      stacks[bbIdx] = 202; // C: all-in 202

      let state = createInitialPokerState({
        playerCount: 4,
        smallBlind: 1,
        bigBlind: 10,
        startingStacks: stacks,
        initialDealerSeatIndex: buttonIdx,
        autoRunout: true,
        presetDeck: deck,
      });

      // UTG calls 10, BTN calls 10, SB raises to 102, BB shoves 202, UTG calls all-in 101, BTN calls all-in 202, SB folds!
      state = applyPokerAction(state, { type: 'CALL', actorId: state.seats[utgIdx].id });
      state = applyPokerAction(state, { type: 'CALL', actorId: state.seats[buttonIdx].id });
      state = applyPokerAction(state, { type: 'RAISE', actorId: state.seats[sbIdx].id, raiseTo: 102 });
      state = applyPokerAction(state, { type: 'ALL_IN', actorId: state.seats[bbIdx].id });
      state = applyPokerAction(state, { type: 'CALL', actorId: state.seats[utgIdx].id });
      state = applyPokerAction(state, { type: 'CALL', actorId: state.seats[buttonIdx].id });
      state = applyPokerAction(state, { type: 'FOLD', actorId: state.seats[sbIdx].id });

      // autoRunout: true ran straight to showdown!
      expect(state.phase).toBe('hand_over');
      assertPokerCardConservation52(state);
      assertPokerChipConservation(state);

      // Main Pot = 101*4 = $404 split 3 ways among [BB, UTG, BTN] (clockwise left of BTN: BB, UTG, BTN)
      // -> 134 each + 2 odd chips -> BB gets 135, UTG gets 135, BTN gets 134!
      // Side Pot 1 = 1(SB folded) + 101(BB) + 101(BTN) = $203 split 2 ways among [BB, BTN] (clockwise left of BTN: BB, BTN)
      // -> 101 each + 1 odd chip -> BB gets 102, BTN gets 101!
      expect(state.sidePots).toHaveLength(2);
      expect(state.sidePots[0].amount).toBe(404);
      expect(state.sidePots[0].oddChipSeatId).toBe(state.seats[bbIdx].id);
      expect(state.sidePots[1].amount).toBe(203);
      expect(state.sidePots[1].oddChipSeatId).toBe(state.seats[bbIdx].id);

      expect(state.seats[bbIdx].wonChipsThisHand).toBe(135 + 102);
      expect(state.seats[utgIdx].wonChipsThisHand).toBe(135);
      expect(state.seats[buttonIdx].wonChipsThisHand).toBe(134 + 101);
      expect(state.seats[sbIdx].wonChipsThisHand).toBe(0);
    }
  });
});

// ============================================================================
// 5. Odd-Chip Left-of-Button Split Rule (WSOP / TDA Rule 20)
// ============================================================================

describe('6-Max No-Limit Texas Hold\'em — Odd-Chip Left-of-Button Split Rule', () => {
  it('awards odd $1 chip strictly clockwise left of Button across every rotated button position (zero Seat 0 bias)', () => {
    // 4-Player table where Seats 0, 1, 2, 3 all chop a Royal Flush on the board!
    // We force an odd pot via $1 ante on 3 callers + 1 folder so pot is $100 split 3 ways (33+33+33 rem 1)!
    for (let buttonIdx = 0; buttonIdx < 4; buttonIdx += 1) {
      const deck = buildDeterministicHoldemDeck({
        playerCount: 4,
        dealerSeatIndex: buttonIdx,
        holeCardsBySeatIndex: {
          0: [makeCard(2, 'clubs'), makeCard(3, 'clubs')],
          1: [makeCard(4, 'diamonds'), makeCard(5, 'diamonds')],
          2: [makeCard(6, 'hearts'), makeCard(7, 'hearts')],
          3: [makeCard(8, 'clubs'), makeCard(9, 'clubs')],
        },
        flop: [makeCard(10, 'spades'), makeCard(11, 'spades'), makeCard(12, 'spades')],
        turn: makeCard(13, 'spades'),
        river: makeCard(14, 'spades'),
      });

      // Small blind = 5, Big blind = 10, Ante = 1 (4 * 1 = 4)
      // All 4 seats call 10 -> pot = 4 + 40 = 44; then Seat left-of-button folds? No:
      // Make Seat `buttonIdx` fold after posting $1 ante, and the other 3 seats all call $10 ->
      // Pot = 4 (antes) + 3 * 10 = $34! Split 3 ways: 11 + 11 + 11 + $1 odd chip!
      // Wait: even better, test ALL 4 seats chopping a $41 pot? How to get odd pot for 4-way chop:
      // 3P chop with 1 folded SB ($5) + 3 callers ($10 each) = $35 -> 11, 11, 11 rem $2!
      // Or 4P where SB=$5 folds (dead $5), other 3 seats call $10 -> Pot = $35 (35 % 3 = 2)!
      // Even cleaner: 4P where ALL 4 seats stay in, with `ante: 1`? 4*1=4 (even).
      // Make 3-way chop of $31: 4P with SB=1, BB=10; SB folds ($1 dead money!), other 3 call $10 -> Pot = $31!
      // 31 / 3 = 10 each + $1 odd chip!
      let state = createInitialPokerState({
        playerCount: 4,
        smallBlind: 1,
        bigBlind: 10,
        startingStack: 500,
        initialDealerSeatIndex: buttonIdx,
        presetDeck: deck,
      });

      const sbIdx = state.smallBlindSeatIndex; // (buttonIdx + 1) % 4
      const bbIdx = state.bigBlindSeatIndex;   // (buttonIdx + 2) % 4
      const utgIdx = (bbIdx + 1) % 4;          // (buttonIdx + 3) % 4

      // UTG calls 10, BTN calls 10, SB FOLDS (leaves $1 dead money!), BB checks!
      // Wait: in 4P, clockwise after BB is UTG=(buttonIdx+3)%4, then BTN=buttonIdx, then SB=(buttonIdx+1)%4, then BB=(buttonIdx+2)%4!
      expect(state.activeSeatIndex).toBe(utgIdx);
      state = applyPokerAction(state, { type: 'CALL', actorId: state.seats[utgIdx].id });
      state = applyPokerAction(state, { type: 'CALL', actorId: state.seats[buttonIdx].id });
      state = applyPokerAction(state, { type: 'FOLD', actorId: state.seats[sbIdx].id });
      state = applyPokerAction(state, { type: 'CHECK', actorId: state.seats[bbIdx].id });

      expect(state.potChips).toBe(31); // $1 dead SB + $10*3 = $31!

      // Check down Flop, Turn, River!
      for (let streetChecks = 0; streetChecks < 9; streetChecks += 1) {
        const actor = state.seats[state.activeSeatIndex!];
        state = applyPokerAction(state, { type: 'CHECK', actorId: actor.id });
      }

      expect(state.phase).toBe('hand_over');
      assertPokerChipConservation(state);

      // Active winners are [BB, UTG, BTN] (since SB folded).
      // Closest clockwise LEFT of Button among [BB, UTG, BTN] is ALWAYS BB = (buttonIdx + 2) % 4!
      const expectedOddWinnerId = state.seats[bbIdx].id;
      const expectedOrdered = [bbIdx, utgIdx, buttonIdx].sort(
        (a, b) => clockwiseOffsetLeftOfButton(a, buttonIdx, 4) - clockwiseOffsetLeftOfButton(b, buttonIdx, 4),
      );
      expect(expectedOrdered[0]).toBe(bbIdx);

      expect(state.sidePots[0].amount).toBe(31);
      expect(state.sidePots[0].oddChipSeatId).toBe(expectedOddWinnerId);
      expect(state.seats[bbIdx].wonChipsThisHand).toBe(11);
      expect(state.seats[utgIdx].wonChipsThisHand).toBe(10);
      expect(state.seats[buttonIdx].wonChipsThisHand).toBe(10);
      expect(state.seats[sbIdx].wonChipsThisHand).toBe(0);
    }
  });

  it('awards 2 odd remainder chips ($32 split 3 ways -> $11, $11, $10) strictly clockwise left of Button', () => {
    for (let buttonIdx = 0; buttonIdx < 4; buttonIdx += 1) {
      const deck = buildDeterministicHoldemDeck({
        playerCount: 4,
        dealerSeatIndex: buttonIdx,
        holeCardsBySeatIndex: {
          0: [makeCard(2, 'clubs'), makeCard(3, 'clubs')],
          1: [makeCard(4, 'diamonds'), makeCard(5, 'diamonds')],
          2: [makeCard(6, 'hearts'), makeCard(7, 'hearts')],
          3: [makeCard(8, 'clubs'), makeCard(9, 'clubs')],
        },
        flop: [makeCard(10, 'spades'), makeCard(11, 'spades'), makeCard(12, 'spades')],
        turn: makeCard(13, 'spades'),
        river: makeCard(14, 'spades'),
      });

      // SB=2 folds ($2 dead money), 3 callers put in $10 each -> Pot = $32 (32 = 10*3 + 2 remainder!)
      let state = createInitialPokerState({
        playerCount: 4,
        smallBlind: 2,
        bigBlind: 10,
        startingStack: 500,
        initialDealerSeatIndex: buttonIdx,
        presetDeck: deck,
      });

      const sbIdx = state.smallBlindSeatIndex;
      const bbIdx = state.bigBlindSeatIndex;
      const utgIdx = (bbIdx + 1) % 4;

      state = applyPokerAction(state, { type: 'CALL', actorId: state.seats[utgIdx].id });
      state = applyPokerAction(state, { type: 'CALL', actorId: state.seats[buttonIdx].id });
      state = applyPokerAction(state, { type: 'FOLD', actorId: state.seats[sbIdx].id });
      state = applyPokerAction(state, { type: 'CHECK', actorId: state.seats[bbIdx].id });
      for (let i = 0; i < 9; i += 1) {
        state = applyPokerAction(state, { type: 'CHECK', actorId: state.seats[state.activeSeatIndex!].id });
      }

      expect(state.phase).toBe('hand_over');
      assertPokerChipConservation(state);
      // Clockwise left of Button among [BB, UTG, BTN]: 1st = BB ($11), 2nd = UTG ($11), 3rd = BTN ($10)!
      expect(state.seats[bbIdx].wonChipsThisHand).toBe(11);
      expect(state.seats[utgIdx].wonChipsThisHand).toBe(11);
      expect(state.seats[buttonIdx].wonChipsThisHand).toBe(10);
    }
  });
});

// ============================================================================
// 6. Zero-Leak `allInRunout` & `PokerCpuPublicView`
// ============================================================================

describe('6-Max No-Limit Texas Hold\'em — Strict Zero-Leak allInRunout & PokerCpuPublicView', () => {
  it('keeps allInRunout strictly null while betting is live (even after shove before call) and populates exact Flop/Turn equities + outs once locked', () => {
    // Hero holds A♥K♥ (nut flush draw on flop 9♥5♥2♣); Rival holds 9♠9♦ (top set)!
    const deck = buildDeterministicHoldemDeck({
      playerCount: 2,
      dealerSeatIndex: 0,
      holeCardsBySeatIndex: {
        0: [makeCard(14, 'hearts'), makeCard(13, 'hearts')],
        1: [makeCard(9, 'spades'), makeCard(9, 'diamonds')],
      },
      flop: [makeCard(9, 'hearts'), makeCard(5, 'hearts'), makeCard(2, 'clubs')],
      turn: makeCard(4, 'clubs'), // Brick turn -> Hero has exact 9 flush outs? Wait: 9♥ paired board? No, 9♠9♦ has set -> 5♥/9♥ makes flush, wait 9♠9♦ makes FH on 5/2/4/9! Still exact!
      river: makeCard(10, 'hearts'), // Completes Hero's Ace-high flush!
    });

    let state = createInitialPokerState({
      playerCount: 2,
      opponents: ['vesper'],
      smallBlind: 10,
      bigBlind: 20,
      startingStack: 500,
      initialDealerSeatIndex: 0,
      presetDeck: deck,
    });

    // Preflop live betting -> allInRunout strictly NULL!
    expect(toPokerBroadcastSnapshot(state).allInRunout).toBeNull();
    state = applyPokerAction(state, { type: 'CALL', actorId: 'human' });
    state = applyPokerAction(state, { type: 'CHECK', actorId: 'cpu-1' });
    expect(state.street).toBe('flop');
    expect(toPokerBroadcastSnapshot(state).allInRunout).toBeNull();

    // CPU shoves all-in on Flop — Hero has NOT called yet!
    // CRITICAL ZERO-LEAK CHECK: allInRunout MUST STILL BE NULL!
    state = applyPokerAction(state, { type: 'ALL_IN', actorId: 'cpu-1' });
    expect(state.phase).toBe('betting');
    expect(state.allInRunout).toBeNull();
    expect(toPokerBroadcastSnapshot(state).allInRunout).toBeNull();

    // Hero pot-odds check: strictly uses Hero's A♥K♥ + Flop 9♥5♥2♣ (9 hearts flush outs + 0 non-heart? Wait A/K overcards = 6 -> 15 outs total!)
    const preCallSnap = toPokerBroadcastSnapshot(state);
    expect(preCallSnap.heroPotOdds).not.toBeNull();
    expect(preCallSnap.heroPotOdds!.categories.some((c) => c.kind === 'flush' && c.cards.length === 9)).toBe(true);

    // Hero calls all-in -> action closed -> all_in_runout LOCKED on Flop!
    state = applyPokerAction(state, { type: 'CALL', actorId: 'human' });
    expect(state.phase).toBe('all_in_runout');

    const flopSnap = toPokerBroadcastSnapshot(state);
    expect(flopSnap.allInRunout).not.toBeNull();
    expect(flopSnap.allInRunout!.street).toBe('flop');
    expect(flopSnap.allInRunout!.exact).toBe(true);
    const eqSumFlop = flopSnap.allInRunout!.seatEquities.human + flopSnap.allInRunout!.seatEquities['cpu-1'];
    expect(eqSumFlop).toBeGreaterThanOrEqual(99.9);
    expect(eqSumFlop).toBeLessThanOrEqual(100.1);
    // 9♠9♦ set is favorite over A♥K♥ flush draw on 9♥5♥2♣!
    expect(flopSnap.allInRunout!.seatEquities['cpu-1']).toBeGreaterThan(60);
    // Exact clean Flop outs for A♥K♥ vs 9♠9♦ on 9♥5♥2♣: 8 hearts (2♥ pairs the board giving 99 a Full House!)
    expect(flopSnap.allInRunout!.seatOuts.human.length).toBe(8);
    expect(flopSnap.allInRunout!.seatOuts.human.every((c) => c.suit === 'hearts')).toBe(true);
    expect(flopSnap.allInRunout!.seatOuts.human.some((c) => c.id === 'hearts-2')).toBe(false);

    // Advance to Turn (4♣) -> Turn exact equity & Turn outs!
    state = applyPokerAction(state, { type: 'ADVANCE_RUNOUT' });
    expect(state.phase).toBe('all_in_runout');
    const turnSnap = toPokerBroadcastSnapshot(state);
    expect(turnSnap.allInRunout).not.toBeNull();
    expect(turnSnap.allInRunout!.street).toBe('turn');
    expect(turnSnap.allInRunout!.exact).toBe(true);
    expect(turnSnap.allInRunout!.boardsEvaluated).toBe(44);
    // On 9♥5♥2♣4♣, both 2♥ and 4♥ pair the board for Rival's Full House (leaving 7 clean hearts),
    // AND the 4♣ turns on a live gutshot Wheel Straight (A-2-3-4-5) adding 3♠/3♦/3♣ -> 7 + 3 = 10 exact outs!
    const turnOutIds = turnSnap.allInRunout!.seatOuts.human.map((c) => c.id).sort();
    expect(turnOutIds).toEqual(
      [
        'hearts-12',
        'hearts-11',
        'hearts-10',
        'hearts-8',
        'hearts-7',
        'hearts-6',
        'hearts-3',
        'spades-3',
        'diamonds-3',
        'clubs-3',
      ].sort(),
    );
    expect(turnOutIds).not.toContain('hearts-2');
    expect(turnOutIds).not.toContain('hearts-4');

    // Advance to River (10♥) -> Hero spikes flush and busts Rival in 2P -> match_over settled!
    state = applyPokerAction(state, { type: 'ADVANCE_RUNOUT' });
    expect(state.phase).toBe('match_over');
    const riverSnap = toPokerBroadcastSnapshot(state);
    expect(riverSnap.allInRunout).toBeNull();
    expect(riverSnap.postHandXRay).not.toBeNull();
    expect(riverSnap.postHandXRay!.winnerSeatIds).toEqual(['human']);
    expect(state.seats[0].stack).toBe(1000);
    expect(state.seats[1].stack).toBe(0);
    assertPokerCardConservation52(state);
    assertPokerChipConservation(state);
  });

  it('never leaks opponent holeCards, deck, or burned cards inside PokerCpuPublicView', () => {
    const state = createInitialPokerState({
      playerCount: 6,
      smallBlind: 10,
      bigBlind: 20,
      startingStack: 1000,
      seed: 909,
    });

    const activeIdx = state.activeSeatIndex!;
    const view = toPokerCpuPublicView(state, activeIdx);
    const serialized = JSON.stringify(view);

    // Confirm structural absence of secret fields
    expect('deck' in view).toBe(false);
    expect('burned' in view).toBe(false);
    expect('xRayCheckpoints' in view).toBe(false);

    // Confirm ZERO opponent hole card IDs appear anywhere in the serialized public view!
    const myCardIds = new Set(view.myHoleCards.map((c) => c.id));
    for (const seat of state.seats) {
      if (seat.seatIndex === activeIdx) continue;
      for (const hidden of seat.holeCards) {
        expect(myCardIds.has(hidden.id)).toBe(false);
        expect(serialized).not.toContain(`"${hidden.id}"`);
      }
    }
    // Confirm ZERO deck cards appear anywhere in the serialized public view!
    for (const deckCard of state.deck) {
      expect(serialized).not.toContain(`"${deckCard.id}"`);
    }
  });

  it('computes heroPotOdds strictly from Hero hole cards + public board (invariant to Rival hole cards)', () => {
    const buildFlopWithRival = (rivalHole: [Card, Card]) => {
      const deck = buildDeterministicHoldemDeck({
        playerCount: 2,
        dealerSeatIndex: 0,
        holeCardsBySeatIndex: {
          0: [makeCard(14, 'hearts'), makeCard(13, 'hearts')],
          1: rivalHole,
        },
        flop: [makeCard(9, 'hearts'), makeCard(5, 'hearts'), makeCard(2, 'clubs')],
      });
      let s = createInitialPokerState({
        playerCount: 2,
        smallBlind: 10,
        bigBlind: 20,
        startingStack: 500,
        initialDealerSeatIndex: 0,
        presetDeck: deck,
      });
      s = applyPokerAction(s, { type: 'CALL', actorId: 'human' });
      s = applyPokerAction(s, { type: 'CHECK', actorId: 'cpu-1' });
      s = applyPokerAction(s, { type: 'BET', actorId: 'cpu-1', amount: 40 });
      return toPokerBroadcastSnapshot(s).heroPotOdds!;
    };

    // Even when Rival secretly holds 2 hearts blocking Hero's flush, heroPotOdds MUST NOT peek!
    const oddsVsNoHearts = buildFlopWithRival([makeCard(7, 'clubs'), makeCard(3, 'diamonds')]);
    const oddsVsTwoHearts = buildFlopWithRival([makeCard(12, 'hearts'), makeCard(11, 'hearts')]);
    expect(oddsVsNoHearts).toEqual(oddsVsTwoHearts);
    expect(oddsVsNoHearts.categories.find((c) => c.kind === 'flush')?.cards.length).toBe(9);
  });
});

// ============================================================================
// 7. 10-Animal Personality Archetype Divergence & 6-Max <= 3500ms Wave Pacing
// ============================================================================

describe('6-Max No-Limit Texas Hold\'em — 10-Animal Personality Archetypes & Timing', () => {
  const ALL_10_MASCOTS: readonly MascotId[] = [
    'mochi',
    'barnaby',
    'vesper',
    'pip',
    'aldous',
    'bramwell',
    'rocco',
    'clover',
    'peacock',
    'chameleon',
  ];

  it('produces markedly lower VPIP for aldous (tight_rock) than barnaby (calling_station) & rocco (maniac_trickster) across 360 preflop deals', () => {
    const measurePreflopRates = (mascotId: MascotId, deals: number) => {
      let vpipCount = 0;
      let pfrCount = 0;
      const rng = createSeededPhysicsRng(202601 + mascotId.charCodeAt(0) * 97);

      for (let i = 0; i < deals; i += 1) {
        const state = createInitialPokerState({
          playerCount: 6,
          opponents: [mascotId, 'vesper', 'bramwell', 'clover', 'mochi'],
          difficulty: 'club',
          smallBlind: 10,
          bigBlind: 20,
          startingStack: 1000,
          // Rotate button so cpu-1 (seat index 1) acts UTG preflop (dealer = 4 -> SB=5, BB=0, UTG=1!)
          initialDealerSeatIndex: 4,
          seed: 50000 + i,
        });
        expect(state.activeSeatIndex).toBe(1);
        expect(state.seats[1].mascotId).toBe(mascotId);

        const view = toPokerCpuPublicView(state, 1);
        const decision = choosePokerCpuDecision(view, rng);
        const validation = validatePokerAction(state, decision.action);
        expect(validation.valid).toBe(true);

        if (
          decision.action.type === 'CALL' ||
          decision.action.type === 'RAISE' ||
          decision.action.type === 'BET' ||
          decision.action.type === 'ALL_IN'
        ) {
          vpipCount += 1;
        }
        if (decision.action.type === 'RAISE' || decision.action.type === 'ALL_IN') {
          pfrCount += 1;
        }
      }

      return {
        vpipPct: (vpipCount / deals) * 100,
        pfrPct: (pfrCount / deals) * 100,
      };
    };

    const aldous = measurePreflopRates('aldous', 360);
    const barnaby = measurePreflopRates('barnaby', 360);
    const rocco = measurePreflopRates('rocco', 360);

    // Aldous (tight_rock) MUST be markedly tighter than Barnaby (calling_station) & Rocco (maniac_trickster)
    expect(aldous.vpipPct).toBeLessThan(32);
    expect(barnaby.vpipPct).toBeGreaterThan(55);
    expect(rocco.vpipPct).toBeGreaterThan(58);
    expect(barnaby.vpipPct - aldous.vpipPct).toBeGreaterThan(25);
    expect(rocco.vpipPct - aldous.vpipPct).toBeGreaterThan(28);

    // Rocco (maniac_trickster) raises far more often than Barnaby (calling_station) & Aldous (tight_rock)
    expect(rocco.pfrPct).toBeGreaterThan(barnaby.pfrPct + 15);
    expect(rocco.pfrPct).toBeGreaterThan(aldous.pfrPct + 15);
  });

  it('gives pip (broadway_hunter) dramatically higher VPIP on Broadway/Royalty hands than low rags', () => {
    const rng = createSeededPhysicsRng(77701);
    let broadwayPlays = 0;
    let ragPlays = 0;
    const trials = 120;

    for (let i = 0; i < trials; i += 1) {
      // Broadway hand: K♣J♦
      const bDeck = buildDeterministicHoldemDeck({
        playerCount: 6,
        dealerSeatIndex: 4,
        holeCardsBySeatIndex: { 1: [makeCard(13, 'clubs'), makeCard(11, 'diamonds')] },
      });
      const bState = createInitialPokerState({
        playerCount: 6,
        opponents: ['pip', 'vesper', 'bramwell', 'clover', 'mochi'],
        difficulty: 'club',
        smallBlind: 10,
        bigBlind: 20,
        startingStack: 1000,
        initialDealerSeatIndex: 4,
        presetDeck: bDeck,
      });
      const bDec = choosePokerCpuDecision(toPokerCpuPublicView(bState, 1), rng);
      if (bDec.action.type !== 'FOLD') broadwayPlays += 1;

      // Low rag hand: 8♣3♦
      const rDeck = buildDeterministicHoldemDeck({
        playerCount: 6,
        dealerSeatIndex: 4,
        holeCardsBySeatIndex: { 1: [makeCard(8, 'clubs'), makeCard(3, 'diamonds')] },
      });
      const rState = createInitialPokerState({
        playerCount: 6,
        opponents: ['pip', 'vesper', 'bramwell', 'clover', 'mochi'],
        difficulty: 'club',
        smallBlind: 10,
        bigBlind: 20,
        startingStack: 1000,
        initialDealerSeatIndex: 4,
        presetDeck: rDeck,
      });
      const rDec = choosePokerCpuDecision(toPokerCpuPublicView(rState, 1), rng);
      if (rDec.action.type !== 'FOLD') ragPlays += 1;
    }

    expect(broadwayPlays / trials).toBeGreaterThan(0.85);
    expect(ragPlays / trials).toBeLessThan(0.15);
  });

  it('supports all 10 mascot archetypes with distinct parameters and Chen score monotonicity', () => {
    const archetypesSeen = new Set<string>();
    for (const mascotId of ALL_10_MASCOTS) {
      const p = getPokerArchetypeParams(mascotId);
      archetypesSeen.add(p.archetype);

      const state = createInitialPokerState({
        playerCount: 2,
        opponents: [mascotId],
        difficulty: 'master',
        smallBlind: 10,
        bigBlind: 20,
        startingStack: 1000,
        initialDealerSeatIndex: 1, // cpu-1 acts first preflop
        seed: 700 + mascotId.length,
      });
      const { state: next, decision } = stepPokerCpuTurn(state);
      expect(next.lastRejection).toBeNull();
      expect(decision.timing.thinkMs).toBeGreaterThan(0);
    }
    expect(archetypesSeen.size).toBe(10);

    // Verify Chen formula ordering: AA > KK > AKs > AKo > JTs > 22 > 72o
    expect(computeChenPreflopScore(makeCard(14, 'spades'), makeCard(14, 'hearts'))).toBe(20);
    expect(computeChenPreflopScore(makeCard(13, 'spades'), makeCard(13, 'hearts'))).toBe(16);
    expect(computeChenPreflopScore(makeCard(14, 'spades'), makeCard(13, 'spades'))).toBe(12);
    expect(computeChenPreflopScore(makeCard(14, 'spades'), makeCard(13, 'hearts'))).toBe(10);
    expect(computeChenPreflopScore(makeCard(11, 'spades'), makeCard(10, 'spades'))).toBe(9);
    expect(computeChenPreflopScore(makeCard(2, 'spades'), makeCard(2, 'hearts'))).toBe(5);
    expect(computeChenPreflopScore(makeCard(7, 'spades'), makeCard(2, 'hearts'))).toBeLessThan(0);
  });

  it('keeps a 5-CPU routine preflop wave in 6-Max strictly <= 3500ms under Broadcast pace', () => {
    // 5 CPUs all dealt trash offsuit rag hands (72o..83o) so all 5 make routine folds/checks in a wave!
    const deck = buildDeterministicHoldemDeck({
      playerCount: 6,
      dealerSeatIndex: 0,
      holeCardsBySeatIndex: {
        0: [makeCard(14, 'spades'), makeCard(14, 'hearts')],
        1: [makeCard(7, 'clubs'), makeCard(2, 'diamonds')],
        2: [makeCard(8, 'clubs'), makeCard(3, 'diamonds')],
        3: [makeCard(9, 'clubs'), makeCard(3, 'hearts')],
        4: [makeCard(7, 'hearts'), makeCard(3, 'spades')],
        5: [makeCard(8, 'hearts'), makeCard(2, 'spades')],
      },
    });

    let state = createInitialPokerState({
      playerCount: 6,
      opponents: ['aldous', 'bramwell', 'vesper', 'mochi', 'chameleon'],
      difficulty: 'club',
      pacePreset: 'broadcast',
      smallBlind: 10,
      bigBlind: 20,
      startingStack: 1000,
      initialDealerSeatIndex: 0,
      presetDeck: deck,
    });

    const timings = [];
    // Collect 5 routine CPU timing decisions across the 6-Max seats
    for (let s = 1; s <= 5; s += 1) {
      const view = toPokerCpuPublicView(state, s);
      // Force legal check/fold context at seat s for timing audit
      const decision = choosePokerCpuDecision({
        ...view,
        legalActions: {
          canAct: true,
          canFold: true,
          canCheck: false,
          canCall: true,
          toCallChips: 20,
          canBet: false,
          canRaise: true,
          minRaiseToChips: 40,
          maxRaiseToChips: 1000,
          canAllIn: true,
          allInTotalChips: 1000,
        },
      });
      timings.push(decision.timing);
    }

    const totalWaveMs = computeOverlappedWaveMs(timings);
    expect(totalWaveMs).toBeLessThanOrEqual(SIX_MAX_ROUTINE_WAVE_CEILING_MS);
  });
});

// ============================================================================
// 8. Broadcast Snapshot, Scene Visual Bridge, Chip Drag Snap & Post-Hand X-Ray
// ============================================================================

describe('6-Max No-Limit Texas Hold\'em — Broadcast Snapshot, Scene Bridge, Beats & X-Ray Confessions', () => {
  it('maps action beats cleanly (including barnaby messy_splash_call), snaps raise presets & bridges scene visual state', () => {
    expect(resolvePokerActionBeat('deal')).toBe('cup_peek');
    expect(resolvePokerActionBeat('check')).toBe('felt_double_tap_check');
    expect(resolvePokerActionBeat('fold')).toBe('two_card_muck');
    expect(resolvePokerActionBeat('all_in')).toBe('all_in_shove');
    expect(resolvePokerActionBeat('bet', 'vesper')).toBe('chip_push_bet');
    expect(resolvePokerActionBeat('call', 'vesper')).toBe('chip_push_bet');
    expect(resolvePokerActionBeat('call', 'barnaby')).toBe('messy_splash_call');
    expect(resolvePokerActionBeat('showdown')).toBe('showdown_table');

    let state = createInitialPokerState({
      playerCount: 2,
      opponents: ['barnaby'],
      smallBlind: 10,
      bigBlind: 20,
      startingStack: 1000,
      initialDealerSeatIndex: 0,
      seed: 314,
    });

    // Squeeze progress 0.35 -> face-down corner peek; 0.85 -> face-up!
    const snapHalf = toPokerBroadcastSnapshot(state, 0.35);
    expect(snapHalf.potChips).toBe(30);
    // Zero phantom live side pots mid-betting when nobody is all-in!
    expect(snapHalf.sidePots).toEqual([
      { potIndex: 0, label: 'Main Pot', amount: 30, eligibleSeatIds: ['human', 'cpu-1'] },
    ]);
    expect(snapHalf.sceneVisual.mode).toBe('poker');
    expect(snapHalf.sceneVisual.dealerSeat).toBe('south');
    expect(snapHalf.sceneVisual.smallBlindSeat).toBe('south');
    expect(snapHalf.sceneVisual.bigBlindSeat).toBe('north');
    // Uncollected preflop blinds live strictly in seatBetChips — ZERO 3D center-pot double counting!
    expect(snapHalf.sceneVisual.pokerPotChips).toBe(0);
    expect(snapHalf.sceneVisual.pokerSidePots).toEqual([]);
    expect(snapHalf.sceneVisual.seatBetChips).toEqual({ south: 10, north: 20 });
    expect(snapHalf.sceneVisual.seatStackChips).toEqual({ south: 990, north: 980 });
    assertVisualChipConservation(state);
    expect(snapHalf.sceneVisual.pokerHoleCards).toHaveLength(2);
    expect(snapHalf.sceneVisual.pokerHoleCards!.every((c) => c.faceUp === false)).toBe(true);
    expect(Object.values(snapHalf.sceneVisual.holeCardSqueeze!)).toEqual([0.35, 0.35]);

    const visualFull = toPokerBlackjackSceneVisual(state, 0.85);
    expect(visualFull.pokerHoleCards!.every((c) => c.faceUp === true)).toBe(true);

    // Verify Hero Gesture Contract & chip-snapped presets
    expect(snapHalf.heroGesture.canFold).toBe(true);
    expect(snapHalf.heroGesture.canCheck).toBe(false);
    expect(snapHalf.heroGesture.toCallChips).toBe(10);
    expect(snapHalf.heroGesture.canRaise).toBe(true);
    expect(snapHalf.heroGesture.minRaiseToChips).toBe(40);
    expect(snapHalf.heroGesture.maxRaiseToChips).toBe(1000);
    expect(snapHalf.heroGesture.suggestedRaiseChips.length).toBeGreaterThanOrEqual(2);
    for (const preset of snapHalf.heroGesture.suggestedRaiseChips) {
      expect(preset).toBeGreaterThanOrEqual(snapHalf.heroGesture.minRaiseToChips);
      expect(preset).toBeLessThanOrEqual(snapHalf.heroGesture.maxRaiseToChips);
      expect(
        preset === snapHalf.heroGesture.minRaiseToChips ||
          preset === snapHalf.heroGesture.maxRaiseToChips ||
          preset === snapChipBetAmount(preset, 40, 1000),
      ).toBe(true);
    }

    // Hero raises to 60 -> still zero center-pot double counting mid-raise!
    state = applyPokerAction(state, { type: 'RAISE', actorId: 'human', raiseTo: 60 });
    expect(state.sidePots).toHaveLength(1);
    expect(state.sidePots[0]).toMatchObject({ label: 'Main Pot', amount: 80 });
    expect(toPokerBlackjackSceneVisual(state).pokerPotChips).toBe(0);
    expect(toPokerBlackjackSceneVisual(state).seatBetChips).toEqual({ south: 60, north: 20 });
    assertVisualChipConservation(state);

    // Barnaby calls -> street closes into Flop -> bets sweep into center Main Pot $120, seatBetChips zeroed!
    state = applyPokerAction(state, { type: 'CALL', actorId: 'cpu-1' });
    const flopVisual = toPokerBlackjackSceneVisual(state);
    expect(flopVisual.pokerPotChips).toBe(120);
    expect(flopVisual.pokerSidePots).toEqual([]);
    expect(flopVisual.seatBetChips).toEqual({ south: 0, north: 0 });
    assertVisualChipConservation(state);
    const callEvent = state.history.find((e) => e.actorId === 'cpu-1' && e.kind === 'call');
    expect(callEvent?.actionBeat).toBe('messy_splash_call');
  });

  it('detects river_bluff, hero_call, slowplay_trap, and cooler in postHandXRay with valid zero-ellipsis turning point', () => {
    // Scenario 1: River Bluff + Hero Call (CPU fires river bet with 7♣2♦ air, Hero hero-calls with One Pair and wins!)
    const bluffDeck = buildDeterministicHoldemDeck({
      playerCount: 2,
      dealerSeatIndex: 0,
      holeCardsBySeatIndex: {
        0: [makeCard(14, 'spades'), makeCard(10, 'spades')], // Hero hits pair of Tens on board
        1: [makeCard(7, 'clubs'), makeCard(2, 'diamonds')],  // CPU holds pure air
      },
      flop: [makeCard(10, 'hearts'), makeCard(6, 'diamonds'), makeCard(3, 'clubs')],
      turn: makeCard(4, 'spades'),
      river: makeCard(13, 'clubs'),
    });

    let bluffState = createInitialPokerState({
      playerCount: 2,
      opponents: ['peacock'],
      smallBlind: 10,
      bigBlind: 20,
      startingStack: 1000,
      initialDealerSeatIndex: 0,
      presetDeck: bluffDeck,
    });
    bluffState = applyPokerAction(bluffState, { type: 'CALL', actorId: 'human' });
    bluffState = applyPokerAction(bluffState, { type: 'CHECK', actorId: 'cpu-1' });
    // Flop & Turn check-check
    bluffState = applyPokerAction(bluffState, { type: 'CHECK', actorId: 'cpu-1' });
    bluffState = applyPokerAction(bluffState, { type: 'CHECK', actorId: 'human' });
    bluffState = applyPokerAction(bluffState, { type: 'CHECK', actorId: 'cpu-1' });
    bluffState = applyPokerAction(bluffState, { type: 'CHECK', actorId: 'human' });
    // River: Peacock fires $40 pot-sized river bluff with 7-high air -> Hero calls with One Pair -> Showdown!
    bluffState = applyPokerAction(
      bluffState,
      { type: 'BET', actorId: 'cpu-1', amount: 40 },
      { intent: { wasBluffIntent: true } },
    );
    bluffState = applyPokerAction(bluffState, { type: 'CALL', actorId: 'human' });

    const bluffSnap = toPokerBroadcastSnapshot(bluffState);
    expect(bluffSnap.postHandXRay).not.toBeNull();
    const xray = bluffSnap.postHandXRay!;
    expect(xray.winnerSeatIds).toEqual(['human']);
    expect(xray.showdownRankings).toHaveLength(2);
    expect(xray.showdownRankings[0].seatId).toBe('human');
    expect(xray.showdownRankings[0].category).toBe('one_pair');
    expect(xray.bluffConfessions.some((c) => c.kind === 'river_bluff' && c.fooledHuman === false)).toBe(true);
    expect(xray.bluffConfessions.some((c) => c.kind === 'hero_call')).toBe(true);
    expect(xray.winProbCurve.filter((p) => p.isTurningPoint)).toHaveLength(1);
    expect(
      validateBroadcastText(xray.turningPoint.headline, TURNING_POINT_HEADLINE_MAX_CHARS).valid,
    ).toBe(true);
    expect(
      validateBroadcastText(xray.turningPoint.subline, TURNING_POINT_SUBLINE_MAX_CHARS).valid,
    ).toBe(true);

    // Scenario 2: Slowplay Trap + Cooler (Vesper slowplays flop Full House 888KK vs Hero's Ace-high Flush!)
    const coolerDeck = buildDeterministicHoldemDeck({
      playerCount: 2,
      dealerSeatIndex: 0,
      holeCardsBySeatIndex: {
        0: [makeCard(14, 'hearts'), makeCard(11, 'hearts')], // Hero Ace-high Flush on Turn!
        1: [makeCard(8, 'spades'), makeCard(8, 'clubs')],    // Vesper flops Trip 8s -> Full House!
      },
      flop: [makeCard(8, 'hearts'), makeCard(13, 'hearts'), makeCard(13, 'diamonds')],
      turn: makeCard(4, 'hearts'),
      river: makeCard(2, 'hearts'),
    });

    let coolerState = createInitialPokerState({
      playerCount: 2,
      opponents: ['vesper'],
      smallBlind: 10,
      bigBlind: 20,
      startingStack: 1000,
      initialDealerSeatIndex: 0,
      presetDeck: coolerDeck,
    });
    coolerState = applyPokerAction(coolerState, { type: 'CALL', actorId: 'human' });
    coolerState = applyPokerAction(coolerState, { type: 'CHECK', actorId: 'cpu-1' });
    // Flop: Vesper checks slowplay trap with Full House! Hero checks behind.
    coolerState = applyPokerAction(
      coolerState,
      { type: 'CHECK', actorId: 'cpu-1' },
      { intent: { wasSlowplayIntent: true } },
    );
    coolerState = applyPokerAction(coolerState, { type: 'CHECK', actorId: 'human' });
    // Turn: Vesper springs the trap ($100 bet), Hero calls with Flush draw/made Flush!
    coolerState = applyPokerAction(coolerState, { type: 'BET', actorId: 'cpu-1', amount: 100 });
    coolerState = applyPokerAction(coolerState, { type: 'CALL', actorId: 'human' });
    // River: Vesper bets $200, Hero calls with Ace-high Flush -> loses to Full House (Cooler + Slowplay Trap)!
    coolerState = applyPokerAction(coolerState, { type: 'BET', actorId: 'cpu-1', amount: 200 });
    coolerState = applyPokerAction(coolerState, { type: 'CALL', actorId: 'human' });

    const coolerXRay = toPokerBroadcastSnapshot(coolerState).postHandXRay!;
    expect(coolerXRay.winnerSeatIds).toEqual(['cpu-1']);
    expect(coolerXRay.bluffConfessions.some((c) => c.kind === 'cooler' && c.fooledHuman === true)).toBe(true);
    expect(coolerXRay.bluffConfessions.some((c) => c.kind === 'slowplay_trap' && c.fooledHuman === true)).toBe(true);
    assertPokerCardConservation52(coolerState);
    assertPokerChipConservation(coolerState);
  });

  it('guards edge cases: river all-in CALL never triggers false river_bluff, board-only trips never trigger false cooler, mucked hero cards clear from scene, multi-word names conjugate cleanly, and NaN configs sanitize safely', () => {
    // 1) Short-stacked CPU CALLING all-in on river with High Card + board trips -> ZERO false river_bluff & ZERO false cooler!
    const deck = buildDeterministicHoldemDeck({
      playerCount: 2,
      dealerSeatIndex: 0,
      holeCardsBySeatIndex: {
        0: [makeCard(14, 'spades'), makeCard(4, 'clubs')], // Plays board 888 with A kicker (beats board trips)
        1: [makeCard(5, 'diamonds'), makeCard(3, 'hearts')], // Plays pure board 888-10-6 (does NOT beat board!)
      },
      flop: [makeCard(8, 'spades'), makeCard(8, 'hearts'), makeCard(8, 'diamonds')],
      turn: makeCard(10, 'clubs'),
      river: makeCard(6, 'spades'),
    });

    let state = createInitialPokerState(
      {
        playerCount: 2,
        opponents: ['barnaby'],
        smallBlind: 10,
        bigBlind: 20,
        startingStacks: [500, 40],
        initialDealerSeatIndex: 0,
        presetDeck: deck,
      },
      'Player One', // Multi-word name test!
    );
    state = applyPokerAction(state, { type: 'CALL', actorId: 'human' });
    state = applyPokerAction(state, { type: 'CHECK', actorId: 'cpu-1' });
    // Check down Flop & Turn
    state = applyPokerAction(state, { type: 'CHECK', actorId: 'cpu-1' });
    state = applyPokerAction(state, { type: 'CHECK', actorId: 'human' });
    state = applyPokerAction(state, { type: 'CHECK', actorId: 'cpu-1' });
    state = applyPokerAction(state, { type: 'CHECK', actorId: 'human' });
    // River: CPU checks, Hero bets 20, CPU CALLS all-in 20 (NOT an aggressive river bluff!)
    state = applyPokerAction(state, { type: 'CHECK', actorId: 'cpu-1' });
    state = applyPokerAction(state, { type: 'BET', actorId: 'human', amount: 20 });
    state = applyPokerAction(state, { type: 'CALL', actorId: 'cpu-1' });

    const xray = toPokerBroadcastSnapshot(state).postHandXRay!;
    expect(xray.bluffConfessions.some((c) => c.kind === 'river_bluff')).toBe(false);
    expect(xray.bluffConfessions.some((c) => c.kind === 'cooler')).toBe(false);
    // Multi-word name must conjugate cleanly without duplicating words ("Player One wins", NOT "Player One One wins"!)
    const awardEvent = state.history.find((e) => e.kind === 'pot_award');
    expect(awardEvent?.message).toContain('Player One wins');
    expect(awardEvent?.message).not.toContain('Player One One');

    // 2) Mucked Hero cards clear cleanly from sceneVisual during live play, AND heavy ante > stack + NaN config sanitize cleanly!
    let foldState = createInitialPokerState({
      playerCount: 3,
      smallBlind: Number.NaN,
      bigBlind: Number.POSITIVE_INFINITY,
      ante: Number.NaN,
      startingStack: Number.NaN,
      initialDealerSeatIndex: Number.NaN,
      seed: 912,
    });
    assertPokerChipConservation(foldState);
    expect(foldState.activeSeatIndex).toBe(0);
    foldState = applyPokerAction(foldState, { type: 'FOLD', actorId: 'human' });
    const foldedVisual = toPokerBlackjackSceneVisual(foldState, 0.9);
    expect(foldedVisual.pokerHoleCards).toEqual([]);
    expect(foldedVisual.holeCardSqueeze).toEqual({});

    // 3) Heavy ante > stack auto-locks runout with exact refund and chip conservation!
    const heavyAnte = createInitialPokerState({
      playerCount: 2,
      smallBlind: 10,
      bigBlind: 20,
      ante: 100,
      startingStacks: [50, 60],
      initialDealerSeatIndex: 0,
      autoRunout: true,
      seed: 913,
    });
    expect(heavyAnte.phase === 'hand_over' || heavyAnte.phase === 'match_over').toBe(true);
    assertPokerCardConservation52(heavyAnte);
    assertPokerChipConservation(heavyAnte);

    // 4) Stale folded turningPoint.actorId guard + proportional finalHumanPct on partial side-pot win:
    //    4P hand where Seat 1 (cpu-1, SB) folds preflop, Seat 2 (cpu-2, BB, stack 100) has AA (wins Main Pot),
    //    Hero (Seat 0, BTN, stack 300) has KK (loses Main Pot to AA, wins Side Pot 1 over Seat 3 QQ!).
    //    On River deal, Hero trails AA (0%), then at Showdown collects Side Pot 1 -> Showdown step (`cp === undefined`)
    //    has a huge swing and MUST attribute turningPoint to a real pot winner (NEVER preflop folder `cpu-1`!).
    const tpDeck = buildDeterministicHoldemDeck({
      playerCount: 4,
      dealerSeatIndex: 0,
      holeCardsBySeatIndex: {
        0: [makeCard(13, 'spades'), makeCard(13, 'hearts')],   // Hero KK (wins Side Pot 1!)
        1: [makeCard(7, 'clubs'), makeCard(2, 'diamonds')],    // SB folds preflop!
        2: [makeCard(14, 'spades'), makeCard(14, 'hearts')],   // BB AA (short stack 100 -> wins Main Pot!)
        3: [makeCard(12, 'spades'), makeCard(12, 'hearts')],   // UTG QQ (loses both pots!)
      },
      flop: [makeCard(9, 'clubs'), makeCard(5, 'diamonds'), makeCard(3, 'clubs')],
      turn: makeCard(4, 'diamonds'),
      river: makeCard(8, 'hearts'),
    });
    let tpState = createInitialPokerState({
      playerCount: 4,
      opponents: ['barnaby', 'vesper', 'mochi'],
      smallBlind: 10,
      bigBlind: 20,
      startingStacks: [300, 300, 100, 300],
      initialDealerSeatIndex: 0,
      autoRunout: true,
      presetDeck: tpDeck,
    });
    tpState = applyPokerAction(tpState, { type: 'ALL_IN', actorId: 'cpu-3' }); // UTG shoves 300
    tpState = applyPokerAction(tpState, { type: 'CALL', actorId: 'human' });   // Hero calls 300 all-in
    tpState = applyPokerAction(tpState, { type: 'FOLD', actorId: 'cpu-1' });   // SB folds ($10 dead)
    tpState = applyPokerAction(tpState, { type: 'CALL', actorId: 'cpu-2' });   // BB calls 100 all-in -> autoRunout!

    const tpXRay = toPokerBroadcastSnapshot(tpState).postHandXRay!;
    expect(tpXRay.winnerSeatIds).toContain('cpu-2');
    expect(tpXRay.winnerSeatIds).toContain('human');
    expect(tpXRay.turningPoint.actorId).not.toBe('cpu-1');
    // Main Pot = 100*3 + 10 = 310 (to cpu-2); Side Pot 1 = 200*2 = 400 (to human); Hero eligible = 710 -> 400/710 = 56.3%!
    expect(tpXRay.winProbCurve[tpXRay.winProbCurve.length - 1].humanEquityPct).toBeCloseTo(56.3, 1);
    expect(validateBroadcastText(tpXRay.turningPoint.headline, TURNING_POINT_HEADLINE_MAX_CHARS).valid).toBe(true);
    expect(validateBroadcastText(tpXRay.turningPoint.subline, TURNING_POINT_SUBLINE_MAX_CHARS).valid).toBe(true);
  });
});

// ============================================================================
// 9. Red-Team Regression Suite (P1-1, P1-2, P2-1..P2-5)
// ============================================================================

describe('6-Max No-Limit Texas Hold\'em — Red-Team Regressions (P1-1..P2-5)', () => {
  it('[P1-1] eliminates phantom mid-betting side pots and preserves exact 3D felt chip conservation across preflop, mid-raise, multi-way all-in with antes, runout, and settlement', () => {
    const deck = buildDeterministicHoldemDeck({
      playerCount: 4,
      dealerSeatIndex: 0,
      holeCardsBySeatIndex: {
        0: [makeCard(14, 'spades'), makeCard(14, 'hearts')],
        1: [makeCard(13, 'spades'), makeCard(13, 'hearts')],
        2: [makeCard(12, 'spades'), makeCard(12, 'hearts')],
        3: [makeCard(11, 'spades'), makeCard(11, 'hearts')],
      },
      flop: [makeCard(2, 'clubs'), makeCard(5, 'diamonds'), makeCard(8, 'clubs')],
      turn: makeCard(4, 'hearts'),
      river: makeCard(9, 'diamonds'),
    });

    // 4P with $5 ante, $10/$20 blinds; BTN (Seat 0) is short stack $105 ($5 ante + $100 behind)
    let state = createInitialPokerState({
      playerCount: 4,
      smallBlind: 10,
      bigBlind: 20,
      ante: 5,
      startingStacks: [105, 500, 500, 500],
      initialDealerSeatIndex: 0,
      presetDeck: deck,
    });

    // Preflop right after deal: zero all-in seats -> SINGLE Main Pot ($50), 4 eligible!
    // Visual: $20 collected antes in center pot + $30 blinds in seatBetChips!
    expect(state.sidePots).toEqual([
      {
        potIndex: 0,
        label: 'Main Pot',
        amount: 50,
        eligibleSeatIds: ['human', 'cpu-1', 'cpu-2', 'cpu-3'],
      },
    ]);
    const preflopVisual = toPokerBlackjackSceneVisual(state);
    expect(preflopVisual.pokerPotChips).toBe(20);
    expect(preflopVisual.pokerSidePots).toEqual([]);
    assertVisualChipConservation(state);

    // UTG (Seat 3) raises to $60 (still nobody all-in!) -> STILL a SINGLE Main Pot ($110)!
    state = applyPokerAction(state, { type: 'RAISE', actorId: 'cpu-3', raiseTo: 60 });
    expect(state.sidePots).toHaveLength(1);
    expect(state.sidePots[0]).toMatchObject({
      label: 'Main Pot',
      amount: 110,
      eligibleSeatIds: ['human', 'cpu-1', 'cpu-2', 'cpu-3'],
    });
    assertVisualChipConservation(state);

    // BTN (Seat 0) shoves ALL-IN ($100 streetBet -> $105 total) -> still nobody committed > $105, so single Main Pot!
    state = applyPokerAction(state, { type: 'ALL_IN', actorId: 'human' });
    expect(state.sidePots).toHaveLength(1);
    expect(state.sidePots[0].amount).toBe(210);
    assertVisualChipConservation(state);

    // SB (Seat 1) raises to $200 ($205 total) -> NOW BTN is allIn at $105 AND SB committed > $105!
    // Live sidePots MUST split strictly at $105 (BTN's all-in cap), NOT at BB's $25 or UTG's $65!
    state = applyPokerAction(state, { type: 'RAISE', actorId: 'cpu-1', raiseTo: 200 });
    expect(state.sidePots).toHaveLength(2);
    expect(state.sidePots[0]).toMatchObject({
      label: 'Main Pot',
      amount: 105 + 105 + 25 + 65, // 300
      eligibleSeatIds: ['human', 'cpu-1', 'cpu-2', 'cpu-3'],
    });
    expect(state.sidePots[1]).toMatchObject({
      label: 'Side Pot 1',
      amount: 100, // SB's excess 205 - 105
      eligibleSeatIds: ['cpu-1', 'cpu-2', 'cpu-3'],
    });
    assertVisualChipConservation(state);

    // BB (Seat 2) calls $200, UTG (Seat 3) calls $200 -> Flop!
    state = applyPokerAction(state, { type: 'CALL', actorId: 'cpu-2' });
    state = applyPokerAction(state, { type: 'CALL', actorId: 'cpu-3' });
    expect(state.street).toBe('flop');
    const flopVisual = toPokerBlackjackSceneVisual(state);
    // Collected center pots: Main Pot = 105*4 = 420; Side Pot 1 = 100*3 = 300; seatBetChips = all 0!
    expect(flopVisual.pokerPotChips).toBe(420);
    expect(flopVisual.pokerSidePots).toEqual([300]);
    assertVisualChipConservation(state);

    // Check/shove Flop -> runout -> settlement!
    state = applyPokerAction(state, { type: 'ALL_IN', actorId: 'cpu-1' });
    assertVisualChipConservation(state);
    state = applyPokerAction(state, { type: 'CALL', actorId: 'cpu-2' });
    assertVisualChipConservation(state);
    state = applyPokerAction(state, { type: 'CALL', actorId: 'cpu-3' });
    expect(state.phase).toBe('all_in_runout');
    assertVisualChipConservation(state);

    const settled = stepPokerRunoutToShowdown(state);
    expect(settled.phase).toBe('hand_over');
    const settledVisual = toPokerBlackjackSceneVisual(settled);
    expect(settledVisual.pokerPotChips).toBe(0);
    expect(settledVisual.pokerSidePots).toEqual([]);
    assertVisualChipConservation(settled);
  });

  it('[P1-2] enforces WSOP/TDA Rule 34: zero double consecutive BB on 3P->2P Dealer/SB bust AND zero skipped BB on 4P->3P BB bust', () => {
    // Case A: 3P -> 2P Dealer Bust (Hand 1: D=0, SB=1, BB=2; Dealer Seat 0 busts!)
    const deck3pDealerBust = buildDeterministicHoldemDeck({
      playerCount: 3,
      dealerSeatIndex: 0,
      holeCardsBySeatIndex: {
        0: [makeCard(13, 'clubs'), makeCard(13, 'diamonds')], // Dealer KK (short stack 50 -> busts!)
        1: [makeCard(14, 'spades'), makeCard(14, 'hearts')],  // SB AA (busts Dealer!)
        2: [makeCard(7, 'clubs'), makeCard(2, 'diamonds')],   // BB folds
      },
      flop: [makeCard(3, 'spades'), makeCard(8, 'hearts'), makeCard(10, 'clubs')],
      turn: makeCard(4, 'diamonds'),
      river: makeCard(9, 'spades'),
    });

    let s3 = createInitialPokerState({
      playerCount: 3,
      smallBlind: 10,
      bigBlind: 20,
      startingStacks: [50, 500, 500],
      initialDealerSeatIndex: 0,
      autoRunout: true,
      presetDeck: deck3pDealerBust,
    });
    expect(s3.dealerSeatIndex).toBe(0);
    expect(s3.smallBlindSeatIndex).toBe(1);
    expect(s3.bigBlindSeatIndex).toBe(2);

    s3 = applyPokerAction(s3, { type: 'ALL_IN', actorId: 'human' }); // Dealer shoves 50
    s3 = applyPokerAction(s3, { type: 'CALL', actorId: 'cpu-1' });   // SB calls 50
    s3 = applyPokerAction(s3, { type: 'FOLD', actorId: 'cpu-2' });   // BB folds -> autoRunout!
    expect(s3.phase).toBe('hand_over');
    expect(s3.seats[0].eliminated).toBe(true);

    // Hand 2 (Heads-Up survivors: Seat 1 & Seat 2): Seat 2 MUST NOT post BB twice!
    const h2 = applyPokerAction(s3, { type: 'START_NEXT_HAND' });
    expect(h2.bigBlindSeatIndex).toBe(1);    // Strictly Seat 1 (NOT Seat 2!)
    expect(h2.dealerSeatIndex).toBe(2);      // Seat 2 takes Button / SB
    expect(h2.smallBlindSeatIndex).toBe(2);  // Button === SB in Heads-Up!
    expect(h2.activeSeatIndex).toBe(2);      // Button/SB acts first preflop!

    // Case B: 3P -> 2P SB Bust (Hand 1: D=0, SB=1, BB=2; SB Seat 1 busts!)
    const deck3pSbBust = buildDeterministicHoldemDeck({
      playerCount: 3,
      dealerSeatIndex: 0,
      holeCardsBySeatIndex: {
        0: [makeCard(14, 'spades'), makeCard(14, 'hearts')],  // Dealer AA
        1: [makeCard(13, 'clubs'), makeCard(13, 'diamonds')], // SB KK (stack 50 -> busts!)
        2: [makeCard(7, 'clubs'), makeCard(2, 'diamonds')],   // BB folds
      },
      flop: [makeCard(3, 'spades'), makeCard(8, 'hearts'), makeCard(10, 'clubs')],
      turn: makeCard(4, 'diamonds'),
      river: makeCard(9, 'spades'),
    });
    let s3b = createInitialPokerState({
      playerCount: 3,
      smallBlind: 10,
      bigBlind: 20,
      startingStacks: [500, 50, 500],
      initialDealerSeatIndex: 0,
      autoRunout: true,
      presetDeck: deck3pSbBust,
    });
    s3b = applyPokerAction(s3b, { type: 'RAISE', actorId: 'human', raiseTo: 50 });
    s3b = applyPokerAction(s3b, { type: 'CALL', actorId: 'cpu-1' });
    s3b = applyPokerAction(s3b, { type: 'FOLD', actorId: 'cpu-2' });
    expect(s3b.seats[1].eliminated).toBe(true);
    const h2b = applyPokerAction(s3b, { type: 'START_NEXT_HAND' });
    expect(h2b.bigBlindSeatIndex).toBe(0);   // Seat 2 does NOT post BB twice!
    expect(h2b.dealerSeatIndex).toBe(2);
    expect(h2b.smallBlindSeatIndex).toBe(2);

    // Case C: 4P -> 3P BB Bust (Hand 1: D=0, SB=1, BB=2, UTG=3; BB Seat 2 busts!)
    const deck4pBbBust = buildDeterministicHoldemDeck({
      playerCount: 4,
      dealerSeatIndex: 0,
      holeCardsBySeatIndex: {
        0: [makeCard(14, 'spades'), makeCard(14, 'hearts')],  // BTN AA (busts BB!)
        1: [makeCard(7, 'clubs'), makeCard(2, 'diamonds')],   // SB folds
        2: [makeCard(13, 'clubs'), makeCard(13, 'diamonds')], // BB KK (stack 50 -> busts!)
        3: [makeCard(6, 'clubs'), makeCard(3, 'diamonds')],   // UTG folds
      },
      flop: [makeCard(4, 'spades'), makeCard(8, 'hearts'), makeCard(10, 'clubs')],
      turn: makeCard(5, 'diamonds'),
      river: makeCard(9, 'spades'),
    });
    let s4 = createInitialPokerState({
      playerCount: 4,
      smallBlind: 10,
      bigBlind: 20,
      startingStacks: [500, 500, 50, 500],
      initialDealerSeatIndex: 0,
      autoRunout: true,
      presetDeck: deck4pBbBust,
    });
    expect(s4.dealerSeatIndex).toBe(0);
    expect(s4.smallBlindSeatIndex).toBe(1);
    expect(s4.bigBlindSeatIndex).toBe(2);

    s4 = applyPokerAction(s4, { type: 'FOLD', actorId: 'cpu-3' });                  // UTG folds
    s4 = applyPokerAction(s4, { type: 'RAISE', actorId: 'human', raiseTo: 50 });    // BTN raises 50
    s4 = applyPokerAction(s4, { type: 'FOLD', actorId: 'cpu-1' });                  // SB folds
    s4 = applyPokerAction(s4, { type: 'CALL', actorId: 'cpu-2' });                  // BB calls 50 all-in -> busts!
    expect(s4.phase).toBe('hand_over');
    expect(s4.seats[2].eliminated).toBe(true);

    // Hand 2 (3 survivors: Seats 0, 1, 3): Seat 3 MUST post BB (ZERO skipped BB!)
    const s4h2 = applyPokerAction(s4, { type: 'START_NEXT_HAND' });
    expect(s4h2.bigBlindSeatIndex).toBe(3);
    expect(s4h2.smallBlindSeatIndex).toBe(1);
    expect(s4h2.dealerSeatIndex).toBe(0);
    expect(s4h2.activeSeatIndex).toBe(0); // 3-handed BTN acts first preflop!

    // Fold around Hand 2 -> Hand 3 rotates BB cleanly to Seat 0!
    let s4h2Done = applyPokerAction(s4h2, { type: 'FOLD', actorId: 'human' });
    s4h2Done = applyPokerAction(s4h2Done, { type: 'FOLD', actorId: 'cpu-1' });
    const s4h3 = applyPokerAction(s4h2Done, { type: 'START_NEXT_HAND' });
    expect(s4h3.bigBlindSeatIndex).toBe(0);
    expect(s4h3.smallBlindSeatIndex).toBe(3);
    expect(s4h3.dealerSeatIndex).toBe(1);
  });

  it('[P2-1] never sets fooledHuman: true on river_bluff or CPU hero_call when Human folded preflop', () => {
    // 1) 3P River Bluff after Human folded preflop: CPU-1 bluffs CPU-2 off pot on river -> fooledHuman MUST be false!
    const bluffDeck = buildDeterministicHoldemDeck({
      playerCount: 3,
      dealerSeatIndex: 0,
      holeCardsBySeatIndex: {
        0: [makeCard(7, 'spades'), makeCard(2, 'hearts')],  // Human folds preflop!
        1: [makeCard(7, 'clubs'), makeCard(2, 'diamonds')], // CPU-1 fires river air bluff!
        2: [makeCard(14, 'hearts'), makeCard(9, 'clubs')],  // CPU-2 folds on river
      },
      flop: [makeCard(10, 'hearts'), makeCard(6, 'diamonds'), makeCard(3, 'clubs')],
      turn: makeCard(4, 'spades'),
      river: makeCard(13, 'clubs'),
    });
    let s1 = createInitialPokerState({
      playerCount: 3,
      opponents: ['rocco', 'vesper'],
      smallBlind: 10,
      bigBlind: 20,
      startingStack: 1000,
      initialDealerSeatIndex: 0,
      presetDeck: bluffDeck,
    });
    s1 = applyPokerAction(s1, { type: 'FOLD', actorId: 'human' });  // Human folds preflop!
    s1 = applyPokerAction(s1, { type: 'CALL', actorId: 'cpu-1' });
    s1 = applyPokerAction(s1, { type: 'CHECK', actorId: 'cpu-2' });
    // Check down Flop & Turn
    s1 = applyPokerAction(s1, { type: 'CHECK', actorId: 'cpu-1' });
    s1 = applyPokerAction(s1, { type: 'CHECK', actorId: 'cpu-2' });
    s1 = applyPokerAction(s1, { type: 'CHECK', actorId: 'cpu-1' });
    s1 = applyPokerAction(s1, { type: 'CHECK', actorId: 'cpu-2' });
    // River: CPU-1 bluffs $40, CPU-2 folds -> CPU-1 wins uncontested, Human was NOT fooled!
    s1 = applyPokerAction(s1, { type: 'BET', actorId: 'cpu-1', amount: 40 }, { intent: { wasBluffIntent: true } });
    s1 = applyPokerAction(s1, { type: 'FOLD', actorId: 'cpu-2' });
    const bluffXRay = toPokerBroadcastSnapshot(s1).postHandXRay!;
    const riverBluff = bluffXRay.bluffConfessions.find((c) => c.kind === 'river_bluff');
    expect(riverBluff).toBeDefined();
    expect(riverBluff!.fooledHuman).toBe(false);

    // Contrast: 2P River Bluff where Human folds AFTER the river bluff -> fooledHuman MUST be true!
    const bluffHumanDeck = buildDeterministicHoldemDeck({
      playerCount: 2,
      dealerSeatIndex: 0,
      holeCardsBySeatIndex: {
        0: [makeCard(14, 'hearts'), makeCard(9, 'clubs')],
        1: [makeCard(7, 'clubs'), makeCard(2, 'diamonds')],
      },
      flop: [makeCard(10, 'hearts'), makeCard(6, 'diamonds'), makeCard(3, 'clubs')],
      turn: makeCard(4, 'spades'),
      river: makeCard(13, 'clubs'),
    });
    let s1b = createInitialPokerState({
      playerCount: 2,
      opponents: ['rocco'],
      smallBlind: 10,
      bigBlind: 20,
      startingStack: 1000,
      initialDealerSeatIndex: 0,
      presetDeck: bluffHumanDeck,
    });
    s1b = applyPokerAction(s1b, { type: 'CALL', actorId: 'human' });
    s1b = applyPokerAction(s1b, { type: 'CHECK', actorId: 'cpu-1' });
    s1b = applyPokerAction(s1b, { type: 'CHECK', actorId: 'cpu-1' });
    s1b = applyPokerAction(s1b, { type: 'CHECK', actorId: 'human' });
    s1b = applyPokerAction(s1b, { type: 'CHECK', actorId: 'cpu-1' });
    s1b = applyPokerAction(s1b, { type: 'CHECK', actorId: 'human' });
    s1b = applyPokerAction(s1b, { type: 'BET', actorId: 'cpu-1', amount: 40 }, { intent: { wasBluffIntent: true } });
    s1b = applyPokerAction(s1b, { type: 'FOLD', actorId: 'human' });
    const bluffHumanXRay = toPokerBroadcastSnapshot(s1b).postHandXRay!;
    expect(bluffHumanXRay.bluffConfessions.some((c) => c.kind === 'river_bluff' && c.fooledHuman === true)).toBe(true);

    // 2) 3P CPU Hero Call after Human folded preflop: CPU-1 bets river air, CPU-2 hero-calls with One Pair -> fooledHuman MUST be false!
    const heroCallDeck = buildDeterministicHoldemDeck({
      playerCount: 3,
      dealerSeatIndex: 0,
      holeCardsBySeatIndex: {
        0: [makeCard(7, 'spades'), makeCard(2, 'hearts')],  // Human folds preflop!
        1: [makeCard(7, 'clubs'), makeCard(2, 'diamonds')], // CPU-1 fires river bluff
        2: [makeCard(14, 'hearts'), makeCard(10, 'spades')], // CPU-2 hero-calls with pair of Tens!
      },
      flop: [makeCard(10, 'hearts'), makeCard(6, 'diamonds'), makeCard(3, 'clubs')],
      turn: makeCard(4, 'spades'),
      river: makeCard(13, 'clubs'),
    });
    let s2 = createInitialPokerState({
      playerCount: 3,
      opponents: ['rocco', 'vesper'],
      smallBlind: 10,
      bigBlind: 20,
      startingStack: 1000,
      initialDealerSeatIndex: 0,
      presetDeck: heroCallDeck,
    });
    s2 = applyPokerAction(s2, { type: 'FOLD', actorId: 'human' }); // Human folds preflop!
    s2 = applyPokerAction(s2, { type: 'CALL', actorId: 'cpu-1' });
    s2 = applyPokerAction(s2, { type: 'CHECK', actorId: 'cpu-2' });
    s2 = applyPokerAction(s2, { type: 'CHECK', actorId: 'cpu-1' });
    s2 = applyPokerAction(s2, { type: 'CHECK', actorId: 'cpu-2' });
    s2 = applyPokerAction(s2, { type: 'CHECK', actorId: 'cpu-1' });
    s2 = applyPokerAction(s2, { type: 'CHECK', actorId: 'cpu-2' });
    s2 = applyPokerAction(s2, { type: 'BET', actorId: 'cpu-1', amount: 40 });
    s2 = applyPokerAction(s2, { type: 'CALL', actorId: 'cpu-2' }, { intent: { wasHeroCall: true } });
    const hcXRay = toPokerBroadcastSnapshot(s2).postHandXRay!;
    const cpuHeroCall = hcXRay.bluffConfessions.find((c) => c.kind === 'hero_call');
    expect(cpuHeroCall).toBeDefined();
    expect(cpuHeroCall!.fooledHuman).toBe(false);

    // Contrast: 2P CPU Hero Call against Human's river bluff -> fooledHuman MUST be true!
    const hcHumanDeck = buildDeterministicHoldemDeck({
      playerCount: 2,
      dealerSeatIndex: 0,
      holeCardsBySeatIndex: {
        0: [makeCard(7, 'clubs'), makeCard(2, 'diamonds')],  // Human fires river bluff
        1: [makeCard(14, 'hearts'), makeCard(10, 'spades')], // CPU-1 hero-calls with One Pair!
      },
      flop: [makeCard(10, 'hearts'), makeCard(6, 'diamonds'), makeCard(3, 'clubs')],
      turn: makeCard(4, 'spades'),
      river: makeCard(13, 'clubs'),
    });
    let s2b = createInitialPokerState({
      playerCount: 2,
      opponents: ['vesper'],
      smallBlind: 10,
      bigBlind: 20,
      startingStack: 1000,
      initialDealerSeatIndex: 0,
      presetDeck: hcHumanDeck,
    });
    s2b = applyPokerAction(s2b, { type: 'CALL', actorId: 'human' });
    s2b = applyPokerAction(s2b, { type: 'CHECK', actorId: 'cpu-1' });
    s2b = applyPokerAction(s2b, { type: 'CHECK', actorId: 'cpu-1' });
    s2b = applyPokerAction(s2b, { type: 'CHECK', actorId: 'human' });
    s2b = applyPokerAction(s2b, { type: 'CHECK', actorId: 'cpu-1' });
    s2b = applyPokerAction(s2b, { type: 'CHECK', actorId: 'human' });
    s2b = applyPokerAction(s2b, { type: 'CHECK', actorId: 'cpu-1' });
    s2b = applyPokerAction(s2b, { type: 'BET', actorId: 'human', amount: 40 });
    s2b = applyPokerAction(s2b, { type: 'CALL', actorId: 'cpu-1' }, { intent: { wasHeroCall: true } });
    const hcHumanXRay = toPokerBroadcastSnapshot(s2b).postHandXRay!;
    expect(hcHumanXRay.bluffConfessions.some((c) => c.kind === 'hero_call' && c.fooledHuman === true)).toBe(true);
  });

  it('[P2-2] suppresses false slowplay_trap confession on board-only trips/quads while keeping genuine slowplays', () => {
    // Board trips 8♠ 8♥ 8♦ on Flop, 10♣ Turn, 6♠ River: CPU holds 5♦ 3♥ (pure board trips!), checks flop/turn, bets river -> ZERO slowplay_trap!
    const boardTripsDeck = buildDeterministicHoldemDeck({
      playerCount: 2,
      dealerSeatIndex: 0,
      holeCardsBySeatIndex: {
        0: [makeCard(4, 'clubs'), makeCard(2, 'hearts')],
        1: [makeCard(5, 'diamonds'), makeCard(3, 'hearts')],
      },
      flop: [makeCard(8, 'spades'), makeCard(8, 'hearts'), makeCard(8, 'diamonds')],
      turn: makeCard(10, 'clubs'),
      river: makeCard(6, 'spades'),
    });
    let sTrips = createInitialPokerState({
      playerCount: 2,
      opponents: ['vesper'],
      smallBlind: 10,
      bigBlind: 20,
      startingStack: 1000,
      initialDealerSeatIndex: 0,
      presetDeck: boardTripsDeck,
    });
    sTrips = applyPokerAction(sTrips, { type: 'CALL', actorId: 'human' });
    sTrips = applyPokerAction(sTrips, { type: 'CHECK', actorId: 'cpu-1' });
    sTrips = applyPokerAction(sTrips, { type: 'CHECK', actorId: 'cpu-1' });
    sTrips = applyPokerAction(sTrips, { type: 'CHECK', actorId: 'human' });
    sTrips = applyPokerAction(sTrips, { type: 'CHECK', actorId: 'cpu-1' });
    sTrips = applyPokerAction(sTrips, { type: 'CHECK', actorId: 'human' });
    sTrips = applyPokerAction(sTrips, { type: 'BET', actorId: 'cpu-1', amount: 40 });
    sTrips = applyPokerAction(sTrips, { type: 'CALL', actorId: 'human' });
    const tripsXRay = toPokerBroadcastSnapshot(sTrips).postHandXRay!;
    expect(tripsXRay.bluffConfessions.some((c) => c.kind === 'slowplay_trap')).toBe(false);

    // Board quads 8♠ 8♥ 8♦ 8♣ on Turn: CPU holds 5♦ 3♥, checks Turn, bets River -> ZERO slowplay_trap!
    const boardQuadsDeck = buildDeterministicHoldemDeck({
      playerCount: 2,
      dealerSeatIndex: 0,
      holeCardsBySeatIndex: {
        0: [makeCard(4, 'clubs'), makeCard(2, 'hearts')],
        1: [makeCard(5, 'diamonds'), makeCard(3, 'hearts')],
      },
      flop: [makeCard(8, 'spades'), makeCard(8, 'hearts'), makeCard(8, 'diamonds')],
      turn: makeCard(8, 'clubs'),
      river: makeCard(6, 'spades'),
    });
    let sQuads = createInitialPokerState({
      playerCount: 2,
      opponents: ['vesper'],
      smallBlind: 10,
      bigBlind: 20,
      startingStack: 1000,
      initialDealerSeatIndex: 0,
      presetDeck: boardQuadsDeck,
    });
    sQuads = applyPokerAction(sQuads, { type: 'CALL', actorId: 'human' });
    sQuads = applyPokerAction(sQuads, { type: 'CHECK', actorId: 'cpu-1' });
    sQuads = applyPokerAction(sQuads, { type: 'CHECK', actorId: 'cpu-1' });
    sQuads = applyPokerAction(sQuads, { type: 'CHECK', actorId: 'human' });
    sQuads = applyPokerAction(sQuads, { type: 'CHECK', actorId: 'cpu-1' });
    sQuads = applyPokerAction(sQuads, { type: 'CHECK', actorId: 'human' });
    sQuads = applyPokerAction(sQuads, { type: 'BET', actorId: 'cpu-1', amount: 40 });
    sQuads = applyPokerAction(sQuads, { type: 'CALL', actorId: 'human' });
    expect(toPokerBroadcastSnapshot(sQuads).postHandXRay!.bluffConfessions.some((c) => c.kind === 'slowplay_trap')).toBe(false);

    // Genuine Quads slowplay (CPU holds 8♣ 2♦ on 8♠ 8♥ 8♦ flop!): checks flop, bets turn -> DOES emit slowplay_trap!
    const realQuadsDeck = buildDeterministicHoldemDeck({
      playerCount: 2,
      dealerSeatIndex: 0,
      holeCardsBySeatIndex: {
        0: [makeCard(14, 'clubs'), makeCard(13, 'hearts')],
        1: [makeCard(8, 'clubs'), makeCard(2, 'diamonds')],
      },
      flop: [makeCard(8, 'spades'), makeCard(8, 'hearts'), makeCard(8, 'diamonds')],
      turn: makeCard(10, 'clubs'),
      river: makeCard(6, 'spades'),
    });
    let sReal = createInitialPokerState({
      playerCount: 2,
      opponents: ['vesper'],
      smallBlind: 10,
      bigBlind: 20,
      startingStack: 1000,
      initialDealerSeatIndex: 0,
      presetDeck: realQuadsDeck,
    });
    sReal = applyPokerAction(sReal, { type: 'CALL', actorId: 'human' });
    sReal = applyPokerAction(sReal, { type: 'CHECK', actorId: 'cpu-1' });
    sReal = applyPokerAction(sReal, { type: 'CHECK', actorId: 'cpu-1' });
    sReal = applyPokerAction(sReal, { type: 'CHECK', actorId: 'human' });
    sReal = applyPokerAction(sReal, { type: 'BET', actorId: 'cpu-1', amount: 40 });
    sReal = applyPokerAction(sReal, { type: 'FOLD', actorId: 'human' });
    expect(toPokerBroadcastSnapshot(sReal).postHandXRay!.bluffConfessions.some((c) => c.kind === 'slowplay_trap')).toBe(true);
  });

  it('[P2-3] keeps buildConfessionLine strictly <= 52 chars (zero ellipsis, zero silent fallback) across all 10 mascots x 4 kinds x fooledHuman true/false', () => {
    const all10Mascots: readonly MascotId[] = [
      'mochi',
      'barnaby',
      'vesper',
      'pip',
      'aldous',
      'bramwell',
      'rocco',
      'clover',
      'peacock',
      'chameleon',
    ];
    const all4Kinds: readonly PokerBluffConfessionKind[] = [
      'river_bluff',
      'hero_call',
      'cooler',
      'slowplay_trap',
    ];

    for (const mascotId of all10Mascots) {
      for (const kind of all4Kinds) {
        for (const fooledHuman of [true, false]) {
          const line = buildConfessionLine(mascotId, kind, fooledHuman);
          expect(line.length).toBeLessThanOrEqual(MOBILE_ACTIVE_BANTER_MAX_CHARS);
          expect(validateBroadcastText(line, MOBILE_ACTIVE_BANTER_MAX_CHARS).valid).toBe(true);
          expect(line).not.toBe('Big poker swing across the felt.');
        }
      }
    }
  });

  it('[P2-4] suppresses bogus $0 (all-in) blind history events when a seat already busted to the ante', () => {
    // 3P with $10 ante, $10/$20 blinds: SB (Seat 1) has $10 (all-in on ante), BB (Seat 2) has $5 (all-in on ante)!
    const state = createInitialPokerState({
      playerCount: 3,
      smallBlind: 10,
      bigBlind: 20,
      ante: 10,
      startingStacks: [500, 10, 5],
      initialDealerSeatIndex: 0,
      seed: 2026,
    });

    const blindEvents = state.history.filter(
      (e) => e.kind === 'small_blind' || e.kind === 'big_blind',
    );
    expect(blindEvents).toHaveLength(0);
    for (const ev of state.history) {
      expect(ev.message).not.toContain('$0');
    }
    const anteEvents = state.history.filter((e) => e.kind === 'ante');
    expect(anteEvents.length).toBe(3);
    assertPokerChipConservation(state);
    assertVisualChipConservation(state);
  });

  it('[P2-5] prevents AI overvaluing board-only Quads / non-playing 5-card Board Flush AND distinguishes Main+Side split headlines from single-pot splits', () => {
    // Part A1: AI on 5-card Board Quads (8♠ 8♥ 8♦ 8♣ A♠) holding 5♦ 3♥ MUST NOT slowplay/raise as monster!
    const boardQuadsDeck = buildDeterministicHoldemDeck({
      playerCount: 2,
      dealerSeatIndex: 0,
      holeCardsBySeatIndex: {
        0: [makeCard(13, 'spades'), makeCard(12, 'hearts')],
        1: [makeCard(5, 'diamonds'), makeCard(3, 'hearts')], // Pure board quads + board Ace!
      },
      flop: [makeCard(8, 'spades'), makeCard(8, 'hearts'), makeCard(8, 'diamonds')],
      turn: makeCard(8, 'clubs'),
      river: makeCard(14, 'spades'),
    });
    let qState = createInitialPokerState({
      playerCount: 2,
      opponents: ['aldous'],
      difficulty: 'master',
      smallBlind: 10,
      bigBlind: 20,
      startingStack: 1000,
      initialDealerSeatIndex: 0,
      presetDeck: boardQuadsDeck,
    });
    qState = applyPokerAction(qState, { type: 'CALL', actorId: 'human' });
    qState = applyPokerAction(qState, { type: 'CHECK', actorId: 'cpu-1' });
    // Flop check-check -> Turn 8♣ (4-card board quads!)
    qState = applyPokerAction(qState, { type: 'CHECK', actorId: 'cpu-1' });
    qState = applyPokerAction(qState, { type: 'CHECK', actorId: 'human' });
    const turnView = toPokerCpuPublicView(qState, 1);
    for (let t = 0; t < 20; t += 1) {
      const dec = choosePokerCpuDecision(turnView, createSeededPhysicsRng(9000 + t));
      expect(dec.intent.wasSlowplayIntent).toBe(false);
    }
    // Check Turn -> River A♠ (5-card board quads + board Ace): facing a huge $400 shove/bet, aldous MUST NOT raise as a monster!
    qState = applyPokerAction(qState, { type: 'CHECK', actorId: 'cpu-1' });
    qState = applyPokerAction(qState, { type: 'CHECK', actorId: 'human' });
    qState = applyPokerAction(qState, { type: 'CHECK', actorId: 'cpu-1' });
    qState = applyPokerAction(qState, { type: 'BET', actorId: 'human', amount: 400 });
    const riverQuadsView = toPokerCpuPublicView(qState, 1);
    for (let t = 0; t < 20; t += 1) {
      const dec = choosePokerCpuDecision(riverQuadsView, createSeededPhysicsRng(9100 + t));
      expect(dec.action.type).not.toBe('RAISE');
      expect(dec.action.type).not.toBe('ALL_IN');
    }

    // Part A2: AI on 5-card Board Flush (A♠ K♠ 10♠ 7♠ 5♠):
    // Holding 2♠ 3♦ (2♠ does NOT play in the 5-card flush!) MUST NOT raise/monster-call like Q♠ 3♦!
    const buildFiveFlushFacingBet = (cpuHole: [Card, Card]) => {
      const fDeck = buildDeterministicHoldemDeck({
        playerCount: 2,
        dealerSeatIndex: 0,
        holeCardsBySeatIndex: {
          0: [makeCard(11, 'spades'), makeCard(4, 'hearts')],
          1: cpuHole,
        },
        flop: [makeCard(14, 'spades'), makeCard(13, 'spades'), makeCard(10, 'spades')],
        turn: makeCard(7, 'spades'),
        river: makeCard(5, 'spades'),
      });
      let s = createInitialPokerState({
        playerCount: 2,
        opponents: ['aldous'],
        difficulty: 'master',
        smallBlind: 10,
        bigBlind: 20,
        startingStack: 1000,
        initialDealerSeatIndex: 0,
        presetDeck: fDeck,
      });
      s = applyPokerAction(s, { type: 'CALL', actorId: 'human' });
      s = applyPokerAction(s, { type: 'CHECK', actorId: 'cpu-1' });
      s = applyPokerAction(s, { type: 'CHECK', actorId: 'cpu-1' });
      s = applyPokerAction(s, { type: 'CHECK', actorId: 'human' });
      s = applyPokerAction(s, { type: 'CHECK', actorId: 'cpu-1' });
      s = applyPokerAction(s, { type: 'CHECK', actorId: 'human' });
      s = applyPokerAction(s, { type: 'CHECK', actorId: 'cpu-1' });
      // Human fires massive $300 overbet into $40 pot (req equity = 300/640 = 46.9% -> tight aldous needs > ~55%!)
      s = applyPokerAction(s, { type: 'BET', actorId: 'human', amount: 300 });
      return toPokerCpuPublicView(s, 1);
    };

    const nonPlayingFlushView = buildFiveFlushFacingBet([makeCard(2, 'spades'), makeCard(3, 'diamonds')]);
    const playingQueenFlushView = buildFiveFlushFacingBet([makeCard(12, 'spades'), makeCard(3, 'diamonds')]);
    let nonPlayingRaises = 0;
    let nonPlayingFolds = 0;
    let queenContinues = 0;
    for (let t = 0; t < 30; t += 1) {
      const dNon = choosePokerCpuDecision(nonPlayingFlushView, createSeededPhysicsRng(9200 + t));
      if (dNon.action.type === 'RAISE' || dNon.action.type === 'ALL_IN') nonPlayingRaises += 1;
      if (dNon.action.type === 'FOLD') nonPlayingFolds += 1;
      const dQueen = choosePokerCpuDecision(playingQueenFlushView, createSeededPhysicsRng(9300 + t));
      if (dQueen.action.type !== 'FOLD') queenContinues += 1;
    }
    expect(nonPlayingRaises).toBe(0);
    expect(nonPlayingFolds).toBeGreaterThan(20); // Tight rock folds pure-board 2♠ to huge overbet!
    expect(queenContinues).toBe(30);             // Tight rock ALWAYS continues with playing Q♠ flush!

    // Part B: Multi-pot headline distinguishes Main-Pot winner A + Side-Pot splitters B & C from "Split Pot"!
    const multiPotSplitDeck = buildDeterministicHoldemDeck({
      playerCount: 3,
      dealerSeatIndex: 0,
      holeCardsBySeatIndex: {
        0: [makeCard(13, 'spades'), makeCard(13, 'diamonds')], // Seat 0 (B): KK -> splits Side Pot 1!
        1: [makeCard(14, 'spades'), makeCard(14, 'hearts')],   // Seat 1 (A, short stack 100): AA -> wins Main Pot outright!
        2: [makeCard(13, 'clubs'), makeCard(13, 'hearts')],    // Seat 2 (C): KK -> splits Side Pot 1!
      },
      flop: [makeCard(2, 'clubs'), makeCard(5, 'diamonds'), makeCard(8, 'clubs')],
      turn: makeCard(4, 'hearts'),
      river: makeCard(9, 'diamonds'),
    });
    let mpState = createInitialPokerState({
      playerCount: 3,
      opponents: ['barnaby', 'vesper'],
      smallBlind: 10,
      bigBlind: 20,
      startingStacks: [300, 100, 300],
      initialDealerSeatIndex: 0,
      autoRunout: true,
      presetDeck: multiPotSplitDeck,
    });
    mpState = applyPokerAction(mpState, { type: 'ALL_IN', actorId: 'human' }); // 300
    mpState = applyPokerAction(mpState, { type: 'CALL', actorId: 'cpu-1' });   // 100 all-in
    mpState = applyPokerAction(mpState, { type: 'CALL', actorId: 'cpu-2' });   // 300 all-in -> autoRunout!

    expect(mpState.phase).toBe('hand_over');
    expect(mpState.sidePots).toHaveLength(2);
    expect(mpState.sidePots[0].winnerSeatIds).toEqual(['cpu-1']);
    expect(mpState.sidePots[1].winnerSeatIds).toHaveLength(2);
    expect(mpState.headline).toContain('Main & Side Pots');
    expect(mpState.headline).not.toContain('Split Pot');
    expect(mpState.headline).toContain('Main: Gus');
    expect(mpState.headline).toContain('Side 1 split');
    assertPokerChipConservation(mpState);
    assertVisualChipConservation(mpState);
  });

  it('[ADVERSARIAL FUZZ] 2,500 chaotic uneven-stack / ante-bust / multi-elim / random-legal-action hands satisfy ALL P1/P2 invariants', () => {
    const rng = createSeededPhysicsRng(20261215);
    const playerCounts: readonly PokerPlayerCount[] = [2, 3, 4, 5, 6];
    let totalHands = 0;
    let totalTransitions = 0;
    let multiElimCount = 0;
    let anteBustCount = 0;
    let totalConfessions = 0;
    const failures: string[] = [];

    const isAggHistory = (e: PokerState['history'][number]) =>
      e.kind === 'bet' ||
      e.kind === 'raise' ||
      (e.kind === 'all_in' && (e.meta?.isAggressive === true || e.raiseToChips !== undefined));

    const checkStepInvariants = (st: PokerState, tag: string) => {
      assertPokerCardConservation52(st);
      assertPokerChipConservation(st);
      assertVisualChipConservation(st);

      // Zero $0 blind or ante events
      for (const ev of st.history) {
        if (ev.kind === 'small_blind' || ev.kind === 'big_blind' || ev.kind === 'ante') {
          if ((ev.amountChips ?? 0) <= 0 || ev.message.includes('$0')) {
            failures.push(`${tag}: bogus $0 event ${ev.kind} "${ev.message}"`);
          }
        }
      }

      if (st.phase === 'betting') {
        const nonFolded = st.seats.filter((s) => !s.eliminated && !s.folded);
        const nonFoldedSet = new Set(nonFolded.map((s) => s.id));
        const allInLevels = new Set(
          nonFolded.filter((s) => s.allIn && s.totalCommitted > 0).map((s) => s.totalCommitted),
        );
        if (st.sidePots.length > allInLevels.size + 1) {
          failures.push(
            `${tag}: sidePots.length=${st.sidePots.length} > allInLevels.size+1 (${allInLevels.size + 1})`,
          );
        }
        if (allInLevels.size === 0 && st.potChips > 0) {
          if (st.sidePots.length !== 1) {
            failures.push(`${tag}: phantom sidePots when zero allIn: len=${st.sidePots.length}`);
          } else if (
            st.sidePots[0].amount !== st.potChips ||
            st.sidePots[0].eligibleSeatIds.length !== nonFolded.length
          ) {
            failures.push(`${tag}: single Main Pot mismatch`);
          }
        }
        for (const p of st.sidePots) {
          if (p.amount <= 0) failures.push(`${tag}: non-positive side pot ${p.amount}`);
          if (p.eligibleSeatIds.length === 0) failures.push(`${tag}: empty eligibleSeatIds`);
          for (const id of p.eligibleSeatIds) {
            if (!nonFoldedSet.has(id)) failures.push(`${tag}: folded/eliminated ${id} in eligibleSeatIds`);
          }
        }
        const snap = toPokerBroadcastSnapshot(st);
        if (snap.allInRunout !== null) failures.push(`${tag}: allInRunout leaked during betting`);
        if (snap.postHandXRay !== null) failures.push(`${tag}: postHandXRay leaked during betting`);
      }
    };

    const pickChaoticAction = (
      st: PokerState,
    ): {
      action: Parameters<typeof applyPokerAction>[1];
      options?: Parameters<typeof applyPokerAction>[2];
    } => {
      const idx = st.activeSeatIndex!;
      const seat = st.seats[idx];
      // 65% real AI (with authentic intent meta!), 35% chaotic legal actions (including open-folds, min-raises, shoves, random raises)
      if (rng.next() < 0.65) {
        const view = toPokerCpuPublicView(st, idx);
        const dec = choosePokerCpuDecision(view, rng);
        const v = validatePokerAction(st, dec.action);
        if (!v.valid) {
          failures.push(`hand ${st.handNumber}: AI produced illegal action ${JSON.stringify(dec.action)}: ${v.reason}`);
        }
        return {
          action: dec.action,
          options: {
            timing: dec.timing,
            intent: {
              wasBluffIntent: dec.intent.wasBluffIntent,
              wasSlowplayIntent: dec.intent.wasSlowplayIntent,
              wasHeroCall: dec.intent.wasHeroCall,
            },
          },
        };
      }
      const legal = getPokerLegalActions(st, idx);
      const roll = rng.next();
      if (roll < 0.12 && legal.canFold) {
        return { action: { type: 'FOLD', actorId: seat.id } };
      }
      if (roll < 0.35 && legal.canAllIn) {
        return { action: { type: 'ALL_IN', actorId: seat.id } };
      }
      if (roll < 0.55 && legal.canBet) {
        const amt =
          legal.minRaiseToChips +
          Math.floor(rng.next() * Math.max(1, legal.maxRaiseToChips - legal.minRaiseToChips + 1));
        return { action: { type: 'BET', actorId: seat.id, amount: amt } };
      }
      if (roll < 0.72 && legal.canRaise && st.currentBet > 0) {
        const amt =
          legal.minRaiseToChips +
          Math.floor(rng.next() * Math.max(1, legal.maxRaiseToChips - legal.minRaiseToChips + 1));
        return { action: { type: 'RAISE', actorId: seat.id, raiseTo: amt } };
      }
      if (legal.canCall) return { action: { type: 'CALL', actorId: seat.id } };
      if (legal.canCheck) return { action: { type: 'CHECK', actorId: seat.id } };
      return { action: { type: 'FOLD', actorId: seat.id } };
    };

    for (let series = 0; series < 500; series += 1) {
      const pc = playerCounts[series % playerCounts.length];
      const sb = [1, 5, 10, 25][series % 4];
      const bb = sb * 2;
      const ante = series % 3 === 0 ? 0 : [1, 5, 10, 20][series % 4];
      // Deliberately generate wild uneven stacks including ante-bust & micro-stacks!
      const stacks = Array.from({ length: pc }, () => {
        const r = rng.next();
        if (r < 0.18 && ante > 0) return Math.max(1, Math.floor(rng.next() * (ante + 2)));
        if (r < 0.40) return Math.max(1, Math.floor(rng.next() * (bb * 3)) + 1);
        return Math.floor(rng.next() * 400) + bb * 2;
      });

      let state = createInitialPokerState({
        playerCount: pc,
        smallBlind: sb,
        bigBlind: bb,
        ante,
        startingStacks: stacks,
        initialDealerSeatIndex: series % pc,
        seed: 700000 + series * 13,
      });

      for (let h = 0; h < 5; h += 1) {
        const aliveBefore = state.seats.filter((s) => s.startingHandStack > 0).length;
        if (state.history.some((e) => e.kind === 'ante' && e.actionBeat === 'all_in_shove')) {
          anteBustCount += 1;
        }
        checkStepInvariants(state, `s${series}h${h}:deal`);

        let steps = 0;
        while (state.phase === 'betting' || state.phase === 'all_in_runout') {
          if (steps > 200) {
            failures.push(`s${series}h${h}: soft-lock`);
            break;
          }
          if (state.phase === 'all_in_runout') {
            state = applyPokerAction(state, { type: 'ADVANCE_RUNOUT' });
          } else {
            const picked = pickChaoticAction(state);
            state = applyPokerAction(state, picked.action, picked.options);
            if (state.lastRejection) {
              failures.push(`s${series}h${h}: rejected ${JSON.stringify(picked.action)}: ${state.lastRejection.reason}`);
              break;
            }
          }
          steps += 1;
          checkStepInvariants(state, `s${series}h${h}:step${steps}`);
        }

        totalHands += 1;
        const aliveAfter = state.seats.filter((s) => s.stack > 0).length;
        if (aliveBefore - aliveAfter >= 2) multiElimCount += 1;

        // Audit postHandXRay confessions & headlines!
        const xray = state.postHandXRay;
        if (xray) {
          const human = state.seats.find((s) => s.isHuman);
          const humanFold = state.history.find((e) => e.actorId === human?.id && e.kind === 'fold');

          // Headline check on distinct multi-pot winners
          if (state.phase === 'hand_over' && state.sidePots.length > 1) {
            const p0 = state.sidePots[0].winnerSeatIds ?? [];
            const allSame = state.sidePots.every((p) => {
              const pw = p.winnerSeatIds ?? [];
              return pw.length === p0.length && pw.every((id, i) => id === p0[i]);
            });
            if (!allSame && state.headline.includes('Split Pot')) {
              failures.push(`s${series}h${h}: distinct multi-pot winners labeled Split Pot: ${state.headline}`);
            }
          }

          for (const c of xray.bluffConfessions) {
            totalConfessions += 1;
            if (!validateBroadcastText(c.line, MOBILE_ACTIVE_BANTER_MAX_CHARS).valid) {
              failures.push(`s${series}h${h}: invalid confession line "${c.line}"`);
            }
            if (c.line === 'Big poker swing across the felt.') {
              failures.push(`s${series}h${h}: silent fallback confession line for ${c.mascotId}/${c.kind}`);
            }

            if (c.kind === 'river_bluff' && c.fooledHuman) {
              const aggEvs = state.history.filter(
                (e) => e.street === 'river' && e.actorId === c.seatId && isAggHistory(e),
              );
              const validFoldAfter =
                Boolean(humanFold) &&
                aggEvs.some((ev) => {
                  if (humanFold!.seq <= ev.seq) return false;
                  const interveningAgg = state.history.some(
                    (e) => e.seq > ev.seq && e.seq < humanFold!.seq && isAggHistory(e),
                  );
                  return !interveningAgg;
                });
              if (!validFoldAfter) {
                failures.push(
                  `s${series}h${h}: river_bluff fooledHuman=true invalid (humanFold=${humanFold?.seq}, aggSeqs=${aggEvs.map((e) => e.seq).join(',')})`,
                );
              }
            }

            if (c.kind === 'slowplay_trap' && c.fooledHuman) {
              const passiveEvs = state.history.filter(
                (e) =>
                  e.actorId === c.seatId &&
                  (e.street === 'flop' || e.street === 'turn') &&
                  (e.kind === 'check' || e.kind === 'call'),
              );
              const firstPassiveSeq = passiveEvs[0]?.seq ?? Infinity;
              if (humanFold && humanFold.seq < firstPassiveSeq) {
                failures.push(
                  `s${series}h${h}: slowplay_trap fooledHuman=true when Human folded BEFORE trap (humanFold=${humanFold.seq}, trapSeq=${firstPassiveSeq}, committed=${human?.totalCommitted}, ante=${state.config.ante}, bb=${state.config.bigBlind})`,
                );
              }
            }

            if (c.kind === 'hero_call' && c.fooledHuman) {
              const calls = state.history.filter(
                (e) =>
                  e.actorId === c.seatId &&
                  e.street === c.street &&
                  (e.kind === 'call' || (e.kind === 'all_in' && !isAggHistory(e))),
              );
              const matchedHumanPriorAgg = calls.some((callEv) => {
                const priorAgg = [...state.history]
                  .reverse()
                  .find(
                    (e) =>
                      e.seq < callEv.seq &&
                      e.street === callEv.street &&
                      e.actorId !== c.seatId &&
                      isAggHistory(e),
                  );
                return Boolean(human && priorAgg && priorAgg.actorId === human.id);
              });
              if (!matchedHumanPriorAgg) {
                failures.push(`s${series}h${h}: hero_call fooledHuman=true without prior Human aggression`);
              }
            }

            if (c.kind === 'cooler' && xray.showdownRankings.length >= 2 && state.communityCards.length >= 3) {
              const boardEval = evaluatePokerHand(state.communityCards);
              const secondCat = xray.showdownRankings[1].score >> 20;
              if (
                (secondCat === 3 && boardEval.categoryIndex === 3) ||
                (secondCat === 7 && boardEval.categoryIndex === 7)
              ) {
                failures.push(`s${series}h${h}: false cooler on board-only cat=${secondCat}`);
              }
            }
          }
        }

        if (state.phase !== 'hand_over') break;

        // Audit WSOP/TDA Rule 34 transition
        const prevBb = state.bigBlindSeatIndex;
        const n = state.seats.length;
        let expectedNextBb = -1;
        for (let off = 1; off <= n; off += 1) {
          const cand = (prevBb + off) % n;
          if (state.seats[cand].stack > 0) {
            expectedNextBb = cand;
            break;
          }
        }
        const aliveSurvivors = state.seats.filter((s) => s.stack > 0);
        state = applyPokerAction(state, { type: 'START_NEXT_HAND' });
        totalTransitions += 1;
        if (state.bigBlindSeatIndex !== expectedNextBb || state.bigBlindSeatIndex === prevBb) {
          failures.push(
            `s${series}h${h}: Rule 34 BB rotation mismatch prevBb=${prevBb}, got=${state.bigBlindSeatIndex}, expected=${expectedNextBb}`,
          );
        }
        if (aliveSurvivors.length === 2) {
          if (state.dealerSeatIndex !== state.smallBlindSeatIndex) {
            failures.push(`s${series}h${h}: HU dealer!==SB`);
          }
          if (state.dealerSeatIndex === state.bigBlindSeatIndex) {
            failures.push(`s${series}h${h}: HU dealer===BB`);
          }
        } else if (aliveSurvivors.length >= 3) {
          const uniq = new Set([state.dealerSeatIndex, state.smallBlindSeatIndex, state.bigBlindSeatIndex]);
          if (uniq.size !== 3) {
            failures.push(`s${series}h${h}: 3P+ non-distinct D/SB/BB`);
          }
        }
      }
    }

    expect(totalHands).toBeGreaterThan(1200);
    expect(totalTransitions).toBeGreaterThan(500);
    expect(multiElimCount).toBeGreaterThan(5);
    expect(anteBustCount).toBeGreaterThan(10);
    expect(totalConfessions).toBeGreaterThan(20);
    expect(failures).toEqual([]);
  }, 120000);

  it('guards multi-way confession attribution (slowplay ante preflop fold, river 3-bet bluff vs 3P re-raise, 3P hero-call raise chain), board-only trips cooler, 4P->2P double bust Rule 34, and 5-card board flush AI valuation', () => {
    // 1) Bug A: 3P with ante=5, BB=20 -> Human is BB ($5 ante + $20 BB = $25 > $20 BB) and FOLDS PREFLOP!
    //    CPU-1 flops Full House, slowplay-checks flop, bets turn, wins -> slowplay_trap fooledHuman MUST be false!
    const slowplayAnteDeck = buildDeterministicHoldemDeck({
      playerCount: 3,
      dealerSeatIndex: 1, // D=1 (cpu-1), SB=2 (cpu-2), BB=0 (human)!
      holeCardsBySeatIndex: {
        0: [makeCard(7, 'clubs'), makeCard(2, 'diamonds')],  // Human in BB folds preflop!
        1: [makeCard(9, 'spades'), makeCard(9, 'hearts')],   // CPU-1 flops Full House 999KK!
        2: [makeCard(14, 'clubs'), makeCard(13, 'spades')],  // CPU-2 calls down with Top Pair Kings
      },
      flop: [makeCard(9, 'diamonds'), makeCard(13, 'hearts'), makeCard(13, 'diamonds')],
      turn: makeCard(4, 'clubs'),
      river: makeCard(3, 'spades'),
    });
    let sSlow = createInitialPokerState({
      playerCount: 3,
      opponents: ['vesper', 'barnaby'],
      smallBlind: 10,
      bigBlind: 20,
      ante: 5,
      startingStack: 1000,
      initialDealerSeatIndex: 1,
      presetDeck: slowplayAnteDeck,
    });
    expect(sSlow.bigBlindSeatIndex).toBe(0);
    sSlow = applyPokerAction(sSlow, { type: 'RAISE', actorId: 'cpu-1', raiseTo: 60 });
    sSlow = applyPokerAction(sSlow, { type: 'CALL', actorId: 'cpu-2' });
    sSlow = applyPokerAction(sSlow, { type: 'FOLD', actorId: 'human' }); // Human folds PREFLOP!
    sSlow = applyPokerAction(sSlow, { type: 'CHECK', actorId: 'cpu-2' });
    sSlow = applyPokerAction(sSlow, { type: 'CHECK', actorId: 'cpu-1' }, { intent: { wasSlowplayIntent: true } });
    sSlow = applyPokerAction(sSlow, { type: 'CHECK', actorId: 'cpu-2' });
    sSlow = applyPokerAction(sSlow, { type: 'BET', actorId: 'cpu-1', amount: 100 });
    sSlow = applyPokerAction(sSlow, { type: 'CALL', actorId: 'cpu-2' });
    sSlow = applyPokerAction(sSlow, { type: 'CHECK', actorId: 'cpu-2' });
    sSlow = applyPokerAction(sSlow, { type: 'CHECK', actorId: 'cpu-1' });
    const slowConf = toPokerBroadcastSnapshot(sSlow).postHandXRay!.bluffConfessions.find(
      (c) => c.kind === 'slowplay_trap',
    );
    expect(slowConf).toBeDefined();
    expect(slowConf!.fooledHuman).toBe(false);

    // 2) Bug B: 3P River — CPU-1 fires $40 air bluff, CPU-2 RE-RAISES to $160 with Kings, Human folds, CPU-1 folds!
    //    CPU-1's river_bluff MUST have fooledHuman === false (Human folded to CPU-2's nuts raise, NOT CPU-1!)
    const riverReraiseDeck = buildDeterministicHoldemDeck({
      playerCount: 3,
      dealerSeatIndex: 0,
      holeCardsBySeatIndex: {
        0: [makeCard(14, 'hearts'), makeCard(10, 'spades')],
        1: [makeCard(7, 'clubs'), makeCard(2, 'diamonds')],  // CPU-1 bluffs then folds!
        2: [makeCard(13, 'spades'), makeCard(13, 'hearts')], // CPU-2 rivered set of Kings and re-raises!
      },
      flop: [makeCard(10, 'hearts'), makeCard(6, 'diamonds'), makeCard(3, 'clubs')],
      turn: makeCard(4, 'spades'),
      river: makeCard(13, 'clubs'),
    });
    let sRev = createInitialPokerState({
      playerCount: 3,
      opponents: ['rocco', 'vesper'],
      smallBlind: 10,
      bigBlind: 20,
      startingStack: 1000,
      initialDealerSeatIndex: 0,
      presetDeck: riverReraiseDeck,
    });
    sRev = applyPokerAction(sRev, { type: 'CALL', actorId: 'human' });
    sRev = applyPokerAction(sRev, { type: 'CALL', actorId: 'cpu-1' });
    sRev = applyPokerAction(sRev, { type: 'CHECK', actorId: 'cpu-2' });
    for (let i = 0; i < 6; i += 1) {
      sRev = applyPokerAction(sRev, { type: 'CHECK', actorId: sRev.seats[sRev.activeSeatIndex!].id });
    }
    sRev = applyPokerAction(sRev, { type: 'BET', actorId: 'cpu-1', amount: 40 }, { intent: { wasBluffIntent: true } });
    sRev = applyPokerAction(sRev, { type: 'RAISE', actorId: 'cpu-2', raiseTo: 160 });
    sRev = applyPokerAction(sRev, { type: 'FOLD', actorId: 'human' });
    sRev = applyPokerAction(sRev, { type: 'FOLD', actorId: 'cpu-1' });
    const revBluff = toPokerBroadcastSnapshot(sRev).postHandXRay!.bluffConfessions.find(
      (c) => c.seatId === 'cpu-1' && c.kind === 'river_bluff',
    );
    expect(revBluff).toBeDefined();
    expect(revBluff!.fooledHuman).toBe(false);

    // 3) Bug E: 2P River 3-bet bluff shove — CPU bets $40 air, Human raises $100, CPU 3-bet shoves air, Human folds -> fooledHuman === true!
    const river3BetDeck = buildDeterministicHoldemDeck({
      playerCount: 2,
      dealerSeatIndex: 0,
      holeCardsBySeatIndex: {
        0: [makeCard(14, 'hearts'), makeCard(10, 'spades')],
        1: [makeCard(7, 'clubs'), makeCard(2, 'diamonds')],
      },
      flop: [makeCard(10, 'hearts'), makeCard(6, 'diamonds'), makeCard(3, 'clubs')],
      turn: makeCard(4, 'spades'),
      river: makeCard(13, 'clubs'),
    });
    let s3Bet = createInitialPokerState({
      playerCount: 2,
      opponents: ['rocco'],
      smallBlind: 10,
      bigBlind: 20,
      startingStack: 500,
      initialDealerSeatIndex: 0,
      presetDeck: river3BetDeck,
    });
    s3Bet = applyPokerAction(s3Bet, { type: 'CALL', actorId: 'human' });
    s3Bet = applyPokerAction(s3Bet, { type: 'CHECK', actorId: 'cpu-1' });
    for (let i = 0; i < 4; i += 1) {
      s3Bet = applyPokerAction(s3Bet, { type: 'CHECK', actorId: s3Bet.seats[s3Bet.activeSeatIndex!].id });
    }
    s3Bet = applyPokerAction(s3Bet, { type: 'BET', actorId: 'cpu-1', amount: 40 }, { intent: { wasBluffIntent: true } });
    s3Bet = applyPokerAction(s3Bet, { type: 'RAISE', actorId: 'human', raiseTo: 100 });
    s3Bet = applyPokerAction(s3Bet, { type: 'ALL_IN', actorId: 'cpu-1' }, { intent: { wasBluffIntent: true } });
    s3Bet = applyPokerAction(s3Bet, { type: 'FOLD', actorId: 'human' });
    const r3Conf = toPokerBroadcastSnapshot(s3Bet).postHandXRay!.bluffConfessions.find(
      (c) => c.seatId === 'cpu-1' && c.kind === 'river_bluff',
    );
    expect(r3Conf).toBeDefined();
    expect(r3Conf!.fooledHuman).toBe(true);

    // 4) 3P River hero_call chain: Human bets $40, CPU-1 raises $120, CPU-2 hero-calls CPU-1 and wins -> fooledHuman MUST be false!
    const hcChainDeck = buildDeterministicHoldemDeck({
      playerCount: 3,
      dealerSeatIndex: 0, // Postflop order: cpu-1, cpu-2, human
      holeCardsBySeatIndex: {
        0: [makeCard(7, 'spades'), makeCard(2, 'hearts')],  // Human bets $40 air then folds
        1: [makeCard(8, 'clubs'), makeCard(2, 'diamonds')], // CPU-1 raises $120 air
        2: [makeCard(14, 'hearts'), makeCard(10, 'spades')], // CPU-2 hero-calls CPU-1's $120 raise with Pair of Tens!
      },
      flop: [makeCard(10, 'hearts'), makeCard(6, 'diamonds'), makeCard(3, 'clubs')],
      turn: makeCard(4, 'spades'),
      river: makeCard(13, 'clubs'),
    });
    let sHcChain = createInitialPokerState({
      playerCount: 3,
      opponents: ['rocco', 'vesper'],
      smallBlind: 10,
      bigBlind: 20,
      startingStack: 1000,
      initialDealerSeatIndex: 0,
      presetDeck: hcChainDeck,
    });
    sHcChain = applyPokerAction(sHcChain, { type: 'CALL', actorId: 'human' });
    sHcChain = applyPokerAction(sHcChain, { type: 'CALL', actorId: 'cpu-1' });
    sHcChain = applyPokerAction(sHcChain, { type: 'CHECK', actorId: 'cpu-2' });
    for (let i = 0; i < 6; i += 1) {
      sHcChain = applyPokerAction(sHcChain, { type: 'CHECK', actorId: sHcChain.seats[sHcChain.activeSeatIndex!].id });
    }
    // River: CPU-1 checks, CPU-2 checks, Human bets $40, CPU-1 check-raises $120, CPU-2 hero-calls $120, Human folds!
    sHcChain = applyPokerAction(sHcChain, { type: 'CHECK', actorId: 'cpu-1' });
    sHcChain = applyPokerAction(sHcChain, { type: 'CHECK', actorId: 'cpu-2' });
    sHcChain = applyPokerAction(sHcChain, { type: 'BET', actorId: 'human', amount: 40 });
    sHcChain = applyPokerAction(sHcChain, { type: 'RAISE', actorId: 'cpu-1', raiseTo: 120 });
    sHcChain = applyPokerAction(sHcChain, { type: 'CALL', actorId: 'cpu-2' }, { intent: { wasHeroCall: true } });
    sHcChain = applyPokerAction(sHcChain, { type: 'FOLD', actorId: 'human' });
    const hcChainConf = toPokerBroadcastSnapshot(sHcChain).postHandXRay!.bluffConfessions.find(
      (c) => c.seatId === 'cpu-2' && c.kind === 'hero_call',
    );
    expect(hcChainConf).toBeDefined();
    expect(hcChainConf!.fooledHuman).toBe(false);

    // 5) Bug C: Board-only Trips 8♠ 8♥ 8♦ 10♣ 6♠ in >= 12 BB pot ($300): Hero K♠ 3♦ vs CPU A♠ 2♦ -> ZERO false cooler!
    const boardTripsCoolerDeck = buildDeterministicHoldemDeck({
      playerCount: 2,
      dealerSeatIndex: 0,
      holeCardsBySeatIndex: {
        0: [makeCard(13, 'spades'), makeCard(3, 'diamonds')],
        1: [makeCard(14, 'spades'), makeCard(2, 'diamonds')],
      },
      flop: [makeCard(8, 'spades'), makeCard(8, 'hearts'), makeCard(8, 'diamonds')],
      turn: makeCard(10, 'clubs'),
      river: makeCard(6, 'spades'),
    });
    let sCool = createInitialPokerState({
      playerCount: 2,
      opponents: ['vesper'],
      smallBlind: 10,
      bigBlind: 20,
      startingStack: 1000,
      initialDealerSeatIndex: 0,
      presetDeck: boardTripsCoolerDeck,
    });
    sCool = applyPokerAction(sCool, { type: 'RAISE', actorId: 'human', raiseTo: 150 });
    sCool = applyPokerAction(sCool, { type: 'CALL', actorId: 'cpu-1' });
    for (let i = 0; i < 6; i += 1) {
      sCool = applyPokerAction(sCool, { type: 'CHECK', actorId: sCool.seats[sCool.activeSeatIndex!].id });
    }
    expect(toPokerBroadcastSnapshot(sCool).postHandXRay!.bluffConfessions.some((c) => c.kind === 'cooler')).toBe(false);

    // 6) Bug D: 5-card Board Flush A♠ K♠ 10♠ 7♠ 5♠: holding 8♠ 3♦ (4th-nut flush; Q♠/J♠/9♠ all beat it!)
    //    Tight rock aldous facing $200 bet MUST NOT raise as a monster!
    const fiveFlushMidDeck = buildDeterministicHoldemDeck({
      playerCount: 2,
      dealerSeatIndex: 0,
      holeCardsBySeatIndex: {
        0: [makeCard(12, 'spades'), makeCard(4, 'hearts')],
        1: [makeCard(8, 'spades'), makeCard(3, 'diamonds')],
      },
      flop: [makeCard(14, 'spades'), makeCard(13, 'spades'), makeCard(10, 'spades')],
      turn: makeCard(7, 'spades'),
      river: makeCard(5, 'spades'),
    });
    let sFlushMid = createInitialPokerState({
      playerCount: 2,
      opponents: ['aldous'],
      difficulty: 'master',
      smallBlind: 10,
      bigBlind: 20,
      startingStack: 1000,
      initialDealerSeatIndex: 0,
      presetDeck: fiveFlushMidDeck,
    });
    sFlushMid = applyPokerAction(sFlushMid, { type: 'CALL', actorId: 'human' });
    sFlushMid = applyPokerAction(sFlushMid, { type: 'CHECK', actorId: 'cpu-1' });
    for (let i = 0; i < 5; i += 1) {
      sFlushMid = applyPokerAction(sFlushMid, { type: 'CHECK', actorId: sFlushMid.seats[sFlushMid.activeSeatIndex!].id });
    }
    sFlushMid = applyPokerAction(sFlushMid, { type: 'BET', actorId: 'human', amount: 200 });
    const midFlushView = toPokerCpuPublicView(sFlushMid, 1);
    for (let t = 0; t < 20; t += 1) {
      const dec = choosePokerCpuDecision(midFlushView, createSeededPhysicsRng(9500 + t));
      expect(dec.action.type).not.toBe('RAISE');
      expect(dec.action.type).not.toBe('ALL_IN');
    }

    // 7) 4P -> 2P Double Bust-Out (SB Seat 1 & BB Seat 2 BOTH bust in same all-in!):
    //    Survivors: Seat 0 (was BTN) & Seat 3 (was UTG). Clockwise from prevBB (2) -> Seat 3 MUST get BB (no skipped BB!), Seat 0 gets BTN/SB!
    const doubleBustDeck = buildDeterministicHoldemDeck({
      playerCount: 4,
      dealerSeatIndex: 0, // D=0, SB=1, BB=2, UTG=3
      holeCardsBySeatIndex: {
        0: [makeCard(14, 'spades'), makeCard(14, 'hearts')],  // BTN AA (busts SB & BB!)
        1: [makeCard(13, 'spades'), makeCard(13, 'hearts')],  // SB KK (stack 60 -> busts!)
        2: [makeCard(12, 'spades'), makeCard(12, 'hearts')],  // BB QQ (stack 60 -> busts!)
        3: [makeCard(7, 'clubs'), makeCard(2, 'diamonds')],   // UTG folds
      },
      flop: [makeCard(3, 'spades'), makeCard(8, 'hearts'), makeCard(10, 'clubs')],
      turn: makeCard(4, 'diamonds'),
      river: makeCard(9, 'spades'),
    });
    let sDb = createInitialPokerState({
      playerCount: 4,
      smallBlind: 10,
      bigBlind: 20,
      startingStacks: [500, 60, 60, 500],
      initialDealerSeatIndex: 0,
      autoRunout: true,
      presetDeck: doubleBustDeck,
    });
    sDb = applyPokerAction(sDb, { type: 'FOLD', actorId: 'cpu-3' });
    sDb = applyPokerAction(sDb, { type: 'RAISE', actorId: 'human', raiseTo: 60 });
    sDb = applyPokerAction(sDb, { type: 'CALL', actorId: 'cpu-1' });
    sDb = applyPokerAction(sDb, { type: 'CALL', actorId: 'cpu-2' });
    expect(sDb.phase).toBe('hand_over');
    expect(sDb.seats[1].eliminated).toBe(true);
    expect(sDb.seats[2].eliminated).toBe(true);
    const sDbNext = applyPokerAction(sDb, { type: 'START_NEXT_HAND' });
    expect(sDbNext.bigBlindSeatIndex).toBe(3);
    expect(sDbNext.dealerSeatIndex).toBe(0);
    expect(sDbNext.smallBlindSeatIndex).toBe(0);
    expect(sDbNext.activeSeatIndex).toBe(0);
    assertPokerCardConservation52(sDbNext);
    assertPokerChipConservation(sDbNext);
    assertVisualChipConservation(sDbNext);
  });
});
