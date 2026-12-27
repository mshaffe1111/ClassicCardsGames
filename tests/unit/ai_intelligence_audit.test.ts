// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../../src/core/rng';
import type { Card, GameId, MascotId, Rank, Suit } from '../../src/core/types';
import { getDailyChallengeForDate, DAILY_GAME_ROTATION } from '../../src/core/daily';
import {
  DECKS_CATALOG,
  GAMES_CATALOG,
  MASCOTS_CATALOG,
  WORLDS_CATALOG,
} from '../../src/core/catalog';
import { shiftDateKey } from '../../src/core/daily';
import {
  createDefaultSaveState,
  evaluateSaveUnlocks,
  recordUniversalHandMilestones,
  recordUniversalMatchCompletion,
  writeSaveState,
} from '../../src/storage/saveStore';
import {
  buildPostHandBroadcastSummary,
  computePublicBroadcastChyron,
} from '../../src/games/BroadcastTelemetryEngine';
import { MultiGameController } from '../../src/games/MultiGameController';
import {
  assertWarCardConservation52,
  type WarState,
} from '../../src/games/classic-war';
import {
  buildPokerTableActionQuip,
  buildShowdownTurningPointCallback,
  getBystanderChimeInToPlayerChat,
  getPlayerChatCategories,
  getRivalReplyToPlayerChat,
  MOBILE_ACTIVE_BANTER_MAX_CHARS,
  ParlorBanterEngine,
  PLAYER_CHAT_CATEGORIES,
  type PlayerChatCategoryId,
} from '../../src/ui/ParlorBanterEngine';
import type { ShowdownCallbackKind } from '../../src/games/BroadcastTelemetryContract';
import {
  applyBlackjackAction,
  chooseBlackjackTablemateAction,
  createBlackjackState,
  evaluateBlackjackHand,
  toBlackjackCpuPublicView,
} from '../../src/games/blackjack';
import {
  applyCrazyEightsAction,
  chooseCrazyEightsCpuAction,
  createInitialCrazyEightsState,
  toCrazyEightsCpuPublicView,
} from '../../src/games/crazy-eights';
import {
  applyGinRummyAction,
  chooseGinCpuAction,
  createInitialGinRummyState,
  evaluateElevenCardKnockOptions,
  solveOptimalGinMelds,
  toGinCpuPublicView,
  type GinCpuPublicView,
} from '../../src/games/gin-rummy';
import {
  applyGoFishAction,
  chooseCpuAction as chooseGoFishCpuAction,
  createCpuMemory,
  createInitialGameState as createGoFishState,
  toCpuPublicView as toGoFishCpuView,
  updateCpuMemory,
} from '../../src/games/go-fish';
import {
  QUEEN_OF_SPADES_ID,
  applyHeartsAction,
  chooseCpuPassThree,
  chooseHeartsCpuPlay,
  createInitialHeartsState,
  getLegalHeartsCards,
  toHeartsCpuPublicView,
} from '../../src/games/hearts';
import {
  applyPokerAction,
  buildConfessionLine,
  choosePokerCpuDecision,
  createInitialPokerState,
  getPokerLegalActions,
  toPokerBroadcastSnapshot,
  toPokerCpuPublicView,
  type PokerState,
} from '../../src/games/poker-holdem';
import {
  applyOldMaidAction,
  computeOldMaidHint,
  createInitialOldMaidState,
  type OldMaidState,
} from '../../src/games/old-maid';

function card(suit: Suit, rank: Rank): Card {
  return { id: `${suit}-${rank}`, suit, rank };
}

describe('8-Game Cold AI-Intelligence & Rule Edge-Case Stress Audit', () => {
  it('1. Poker Hold’em (250 hands + short-stack River Nuts): 0 folds facing $0, active River value betting, short-stack nuts shove, 0 folded pot winners', () => {
    let foldFacingZero = 0;
    let foldedPotWinners = 0;
    let riverMonsterSpots = 0;
    let riverMonsterBets = 0;

    let state = createInitialPokerState(
      {
        playerCount: 6,
        opponents: ['barnaby', 'vesper', 'bramwell', 'rocco', 'aldous'],
        difficulty: 'club',
        smallBlind: 25,
        bigBlind: 50,
        startingStack: 2500,
        seed: 8081,
      },
      'Matt',
    );

    for (let h = 0; h < 200; h += 1) {
      let guard = 0;
      while (state.phase !== 'hand_over' && state.phase !== 'match_over' && guard < 120) {
        if (state.phase === 'all_in_runout') {
          state = applyPokerAction(state, { type: 'ADVANCE_RUNOUT' });
        } else if (state.phase === 'betting' && state.activeSeatIndex !== null) {
          const seatIdx = state.activeSeatIndex;
          const legal = getPokerLegalActions(state, seatIdx);
          const view = toPokerCpuPublicView(state, seatIdx);
          const dec = choosePokerCpuDecision(view);
          if (dec.action.type === 'FOLD' && legal.canCheck) {
            foldFacingZero += 1;
          }
          if (
            state.street === 'river' &&
            legal.canCheck &&
            (legal.canRaise || legal.canAllIn) &&
            dec.timing.isMonsterHand
          ) {
            riverMonsterSpots += 1;
            if (dec.action.type === 'BET' || dec.action.type === 'RAISE' || dec.action.type === 'ALL_IN') {
              riverMonsterBets += 1;
            }
          }
          state = applyPokerAction(state, dec.action);
        }
        guard += 1;
      }

      // Verify zero folded seats ever won a pot
      for (const s of state.seats) {
        if (s.folded && s.wonChipsThisHand > 0) {
          foldedPotWinners += 1;
        }
      }

      if (state.phase === 'match_over') {
        state = createInitialPokerState(
          {
            playerCount: 6,
            opponents: ['barnaby', 'vesper', 'bramwell', 'rocco', 'aldous'],
            difficulty: 'club',
            smallBlind: 25,
            bigBlind: 50,
            startingStack: 2500,
            seed: 8081 + h * 17,
          },
          'Matt',
        );
      } else {
        // Rebuy busted seats so 6-max runs full depth
        for (const s of state.seats) {
          if (s.stack < state.config.bigBlind) {
            s.stack = 2500;
            s.eliminated = false;
          }
        }
        state = applyPokerAction(state, { type: 'START_NEXT_HAND' });
      }
    }

    expect(foldFacingZero).toBe(0);
    expect(foldedPotWinners).toBe(0);
    if (riverMonsterSpots > 0) {
      expect(riverMonsterBets / riverMonsterSpots).toBeGreaterThan(0.8);
    }

    // Deterministic Short-Stack River Nuts check: stack < minBet (`canAllIn === true`, `canRaise === false`) MUST shove, NEVER check back!
    const shortRiver: PokerState = createInitialPokerState(
      {
        playerCount: 2,
        opponents: ['vesper'],
        difficulty: 'master',
        smallBlind: 25,
        bigBlind: 50,
        startingStack: 2500,
        seed: 8099,
      },
      'Matt',
    );
    shortRiver.street = 'river';
    shortRiver.currentBet = 0;
    shortRiver.potChips = 600;
    shortRiver.activeSeatIndex = 1;
    shortRiver.communityCards = [
      card('spades', 14),
      card('spades', 13),
      card('spades', 12),
      card('diamonds', 4),
      card('clubs', 7),
    ];
    shortRiver.seats[1].holeCards = [card('spades', 11), card('spades', 10)]; // Royal Flush!
    shortRiver.seats[1].stack = 30; // < bigBlind (50) => canAllIn = true, canRaise = false!
    shortRiver.seats[1].streetBet = 0;
    shortRiver.seats[0].streetBet = 0;
    const shortLegal = getPokerLegalActions(shortRiver, 1);
    expect(shortLegal.canCheck).toBe(true);
    expect(shortLegal.canAllIn).toBe(true);
    const shortView = toPokerCpuPublicView(shortRiver, 1);
    // Force canRaise=false while canAllIn=true (short-stack/capped raise edge case): MUST shove ALL_IN, never check back the Royal Flush!
    shortView.legalActions.canRaise = false;
    const shortDec = choosePokerCpuDecision(shortView);
    expect(shortDec.action.type).toBe('ALL_IN');
  }, 20000);

  it('2. Blackjack (160 hands across S17 & H17, 4P): 0 hard-17+ hits, 0 <=11 stands, 0 soft-19+ hits, strict S17/H17 dealer rules', () => {
    let hitHard17Plus = 0;
    let standHard11OrLess = 0;
    let hitSoft19Plus = 0;
    let dealerRuleViolations = 0;

    for (const ruleSet of ['s17', 'h17'] as const) {
      let st = createBlackjackState({
        ruleSet,
        deckCount: 6,
        tablemates: ['barnaby', 'vesper', 'aldous'],
        difficulty: 'club',
        startingBankroll: 1000,
        seed: ruleSet === 's17' ? 9101 : 9102,
      });

      for (let h = 0; h < 80; h += 1) {
        if (st.humanBankrollChips < st.config.minBet) {
          st = applyBlackjackAction(st, { type: 'REBUY', actorId: 'human', amountChips: 1000 });
        }
        for (const tm of st.tablemates) {
          if (tm.bankrollChips < st.config.minBet) {
            st = applyBlackjackAction(st, { type: 'REBUY', actorId: tm.seatId, amountChips: 1000 });
          }
        }
        st = applyBlackjackAction(st, { type: 'DEAL_HAND', betChips: 25 });

        let guard = 0;
        while (st.phase !== 'hand_over' && guard < 80) {
          if (st.phase === 'dealer_peek') {
            st = applyBlackjackAction(st, { type: 'RESOLVE_DEALER_PEEK' });
          } else if (st.phase === 'insurance_offer') {
            st = applyBlackjackAction(st, {
              type: 'DECLINE_INSURANCE',
              actorId: st.activeActorId ?? 'human',
            });
          } else if (st.phase === 'player_turn') {
            st = applyBlackjackAction(st, { type: 'STAND', actorId: 'human' });
          } else if (st.phase === 'tablemate_turn' && st.activeActorId) {
            const view = toBlackjackCpuPublicView(st, st.activeActorId);
            const dec = chooseBlackjackTablemateAction(view);
            const hand = view.activeHand!;
            if (!hand.isSoft && hand.total >= 17 && dec.action.type === 'HIT') {
              hitHard17Plus += 1;
            }
            if (!hand.isSoft && hand.total <= 11 && dec.action.type === 'STAND') {
              standHard11OrLess += 1;
            }
            if (hand.isSoft && hand.total >= 19 && dec.action.type === 'HIT') {
              hitSoft19Plus += 1;
            }
            // Verify zero hardcoded wrong-total Jinx quip ("Hitting hard 16") on non-16 totals
            expect(dec.quip).not.toContain('Hitting hard 16');
            st = applyBlackjackAction(st, dec.action);
          }
          guard += 1;
        }

        // Verify strict Dealer S17 vs H17 compliance when Dealer actually drew/played
        if (st.dealerHoleRevealed && st.dealerCards.length >= 2) {
          const allPlayersDead =
            st.humanHands.every((hh) => hh.outcome === 'bust' || hh.outcome === 'surrender' || hh.outcome === 'blackjack') &&
            st.tablemates.every((tm) =>
              tm.hands.every((hh) => hh.outcome === 'bust' || hh.outcome === 'surrender' || hh.outcome === 'blackjack'),
            );
          if (!allPlayersDead) {
            const ev = evaluateBlackjackHand(st.dealerCards, false);
            if (!ev.isBust && ev.total < 17) dealerRuleViolations += 1;
            if (ruleSet === 'h17' && !ev.isBust && ev.total === 17 && ev.isSoft) {
              dealerRuleViolations += 1;
            }
            if (ruleSet === 's17' && st.dealerCards.length > 2) {
              const prevEv = evaluateBlackjackHand(st.dealerCards.slice(0, -1), false);
              if (prevEv.total >= 17) dealerRuleViolations += 1;
            }
          }
        }
        st = applyBlackjackAction(st, { type: 'START_NEXT_HAND' });
      }
    }

    expect(hitHard17Plus).toBe(0);
    expect(standHard11OrLess).toBe(0);
    expect(hitSoft19Plus).toBe(0);
    expect(dealerRuleViolations).toBe(0);
  });

  it('3. Hearts (40 Club & Master hands): 0 voluntary Q♠ takes when a legal duck exists (non-Moon)', () => {
    let voluntaryQueenTakes = 0;

    for (const difficulty of ['club', 'master'] as const) {
      let st = createInitialHeartsState({
        opponents: ['vesper', 'aldous', 'bramwell'],
        difficulty,
        mode: 'classic',
        targetMode: 'standard',
        seed: difficulty === 'club' ? 9201 : 9202,
      });

      for (let hand = 0; hand < 20; hand += 1) {
        if (st.phase === 'passing') {
          st = applyHeartsAction(st, {
            type: 'SUBMIT_PASS',
            cardIds: st.players[0].hand.slice(0, 3).map((c) => c.id),
          });
        }
        let guard = 0;
        while (st.phase === 'playing' && guard < 80) {
          const seatIdx = st.activePlayerIndex;
          const legal = getLegalHeartsCards(st, seatIdx);
          const view = toHeartsCpuPublicView(st, seatIdx);
          const pick = chooseHeartsCpuPlay(view, mulberry32(9200 + guard + hand * 31));

          // Check if Q♠ is ALREADY sitting in the current trick and CPU voluntarily overtook the trick when a duck existed!
          const queenInTrick = st.currentTrick.some((t) => t.card.id === QUEEN_OF_SPADES_ID);
          if (queenInTrick && st.currentTrick.length > 0 && !st.players[seatIdx].isHuman) {
            const leadSuit = st.currentTrick[0].card.suit;
            const currentHighLead = st.currentTrick
              .filter((t) => t.card.suit === leadSuit)
              .reduce((m, t) => Math.max(m, t.card.rank), 0);
            const hasDuck = legal.some((c) => c.suit !== leadSuit || c.rank < currentHighLead);
            const pickWinsNow = pick.suit === leadSuit && pick.rank > currentHighLead;
            // Only count if seat is NOT actively shooting the moon (already holds 0 pts or rivals already hold pts!)
            const rivalHasPts = st.players.some(
              (p, i) => i !== seatIdx && p.capturedCards.some((c) => c.suit === 'hearts' || c.id === QUEEN_OF_SPADES_ID),
            );
            if (hasDuck && pickWinsNow && rivalHasPts) {
              voluntaryQueenTakes += 1;
            }
          }

          st = applyHeartsAction(st, {
            type: 'PLAY_CARD',
            actorId: st.players[seatIdx].id,
            cardId: pick.id,
          });
          guard += 1;
        }
        if (st.phase === 'hand_over') {
          st = applyHeartsAction(st, { type: 'START_NEXT_HAND' });
        } else {
          st = createInitialHeartsState({
            opponents: ['vesper', 'aldous', 'bramwell'],
            difficulty,
            mode: 'classic',
            targetMode: 'standard',
            seed: 9250 + hand,
          });
        }
      }
    }

    expect(voluntaryQueenTakes).toBe(0);
  });

  it('4. Gin Rummy (40 Club & Master hands): 0 passed free Gin/Big-Gin opportunities & 0 pointless meld-breaking discards', () => {
    let passedFreeGin = 0;
    let brokeActiveMeldUnnecessarily = 0;

    for (const difficulty of ['club', 'master'] as const) {
      let st = createInitialGinRummyState({
        opponent: 'bramwell',
        difficulty,
        mode: 'standard',
        targetMode: 'standard',
        seed: difficulty === 'club' ? 9301 : 9302,
      });

      for (let h = 0; h < 20; h += 1) {
        let guard = 0;
        while ((st.phase === 'drawing' || st.phase === 'discarding') && guard < 120) {
          const seatIdx = st.activePlayerIndex;
          const actor = st.players[seatIdx];
          const view = toGinCpuPublicView(st, actor.id);
          const act = chooseGinCpuAction(view, mulberry32(9300 + guard + h * 19));

          if (st.phase === 'discarding' && actor.hand.length === 11) {
            const eval11 = evaluateElevenCardKnockOptions(actor.hand, st.knockLimit);
            if ((eval11.canGin || eval11.canBigGin) && act.type !== 'KNOCK_OR_GIN') {
              passedFreeGin += 1;
            }
            if (act.type === 'DISCARD') {
              const afterCards = actor.hand.filter((c) => c.id !== act.cardId);
              const chosenSol = solveOptimalGinMelds(afterCards);
              const bestPossibleMelded = Math.max(
                ...actor.hand
                  .filter((c) => c.id !== st.forbiddenDiscardCardId)
                  .map((drop) => {
                    const rem = actor.hand.filter((x) => x.id !== drop.id);
                    return solveOptimalGinMelds(rem).melds.reduce((acc, m) => acc + m.cards.length, 0);
                  }),
              );
              const chosenMelded = chosenSol.melds.reduce((acc, m) => acc + m.cards.length, 0);
              // Flag ONLY clear blunders where AI dropped >= 3 melded cards (destroyed an entire meld!)
              if (bestPossibleMelded - chosenMelded >= 3) {
                brokeActiveMeldUnnecessarily += 1;
              }
            }
          }

          st = applyGinRummyAction(st, act);
          guard += 1;
        }
        if (st.phase === 'hand_over') {
          st = applyGinRummyAction(st, { type: 'START_NEXT_HAND' });
        } else {
          st = createInitialGinRummyState({
            opponent: 'bramwell',
            difficulty,
            mode: 'standard',
            targetMode: 'standard',
            seed: 9350 + h,
          });
        }
      }
    }

    expect(passedFreeGin).toBe(0);
    expect(brokeActiveMeldUnnecessarily).toBe(0);
  }, 20_000);

  it('5. Crazy Eights (60 hands): 0 zero-held Wild-8 suit calls when holding non-8 suits & 0 missed winning last-card plays', () => {
    let calledUnheldWildSuit = 0;
    let missedWinningLastCard = 0;

    for (const difficulty of ['club', 'master'] as const) {
      let st = createInitialCrazyEightsState({
        opponents: ['rocco', 'vesper', 'mochi'],
        difficulty,
        mode: 'countdown_club',
        targetMode: 'standard',
        seed: difficulty === 'club' ? 9401 : 9402,
      });

      for (let h = 0; h < 30; h += 1) {
        let guard = 0;
        while (st.phase === 'playing' && guard < 120) {
          const seatIdx = st.activePlayerIndex;
          const actor = st.players[seatIdx];
          const view = toCrazyEightsCpuPublicView(st, actor.id);
          const act = chooseCrazyEightsCpuAction(view, mulberry32(9400 + guard + h * 17));

          if (act.type === 'PLAY_CARD' && act.chosenSuit) {
            const remNonEights = actor.hand.filter((c) => c.id !== act.cardId && c.rank !== 8);
            if (remNonEights.length > 0 && !remNonEights.some((c) => c.suit === act.chosenSuit)) {
              calledUnheldWildSuit += 1;
            }
          }
          if (actor.hand.length === 1 && act.type !== 'PLAY_CARD') {
            const c0 = actor.hand[0];
            const isLegalLast =
              st.pendingDrawCount > 0
                ? c0.rank === 2
                : c0.rank === 8 || c0.suit === st.activeSuit || c0.rank === st.discardPile[st.discardPile.length - 1].rank;
            if (isLegalLast) missedWinningLastCard += 1;
          }

          st = applyCrazyEightsAction(st, act);
          guard += 1;
        }
        if (st.phase === 'hand_over') {
          st = applyCrazyEightsAction(st, { type: 'START_NEXT_HAND' });
        } else {
          st = createInitialCrazyEightsState({
            opponents: ['rocco', 'vesper', 'mochi'],
            difficulty,
            mode: 'countdown_club',
            targetMode: 'standard',
            seed: 9450 + h,
          });
        }
      }
    }

    expect(calledUnheldWildSuit).toBe(0);
    expect(missedWinningLastCard).toBe(0);
  });

  it('6. Go Fish AI memory + Old Maid 3-of-a-kind visual highlight + Poker peek-latch sync', () => {
    // 6a. Go Fish: Hero asks Hector for 7s and misses -> next turn Hector (holding a 7!) MUST ask Hero for 7s!
    let gf = createGoFishState({
      rulePreset: 'club',
      playerCount: 2,
      opponents: ['bramwell'],
      difficulty: 'master',
      targetMode: 'standard',
      worldId: 'pullman_express',
      deckId: 'vegas_jumbo_1974',
      autoPond: true,
      jumboIndex: true,
      seed: 9501,
    });
    // Ensure Hero holds a 7 (and no 3) and Hector holds a 7 + another card
    gf.players[0].hand = [card('spades', 7), card('hearts', 4), card('clubs', 9)];
    gf.players[1].hand = [card('diamonds', 2), card('clubs', 5), card('hearts', 11)];
    gf.pond = [card('clubs', 7), card('hearts', 7), card('diamonds', 10), card('spades', 12)];
    gf.activePlayerIndex = 0;
    gf.phase = 'awaiting_ask';

    // Hero asks Hector for 7s -> Hector doesn't have 7 -> Hero draws 7♣ from Pond (Wait: make Hero draw 10♦ so turn passes!)
    gf.pond = [card('diamonds', 10), card('clubs', 7), card('hearts', 7), card('spades', 12)];
    gf = applyGoFishAction(gf, { type: 'ASK', actorId: 'human', targetId: gf.players[1].id, rank: 7 });
    // Now give Hector a 7♣ so Hector KNOWS Hero just asked for 7s!
    gf.players[1].hand.push(card('clubs', 7));
    expect(gf.activePlayerIndex).toBe(1);
    const gfView = toGoFishCpuView(gf, gf.players[1].id);
    const mem = updateCpuMemory(createCpuMemory(gf.players[1].id, 'master', gf.handNumber), gfView);
    const gfAct = chooseGoFishCpuAction(gfView, mem, mulberry32(9502));
    expect(gfAct.type).toBe('ASK');
    if (gfAct.type === 'ASK') {
      expect(gfAct.rank).toBe(7);
      expect(gfAct.targetId).toBe('human');
    }

    // 6b. Old Maid 3-of-a-kind visual highlight (`wg07` Auditor catch): holding THREE 7s highlights ONLY 2 as a pair, NOT all 3!
    const omCtrl = new MultiGameController(
      {
        gameId: 'old_maid',
        variantId: 'tell_hunter',
        playerCount: 2,
        opponents: ['barnaby'],
        difficulty: 'club',
        targetMode: 'standard',
        worldId: 'aquarium_slate',
        deckId: 'vegas_jumbo_1974',
        jumboIndex: true,
        autoPond: true,
        seed: 9503,
      },
      'Matt',
    );
    const omSt = (omCtrl as unknown as { oldMaidState: OldMaidState }).oldMaidState;
    omSt.players[0].hand = [
      card('clubs', 7),
      card('diamonds', 7),
      card('spades', 7),
      card('hearts', 4),
    ];
    const omVis = omCtrl.getVisualState();
    const sevens = omVis.humanHand.filter((h) => h.card.rank === 7);
    expect(sevens).toHaveLength(3);
    expect(sevens.filter((h) => h.hasPairMate)).toHaveLength(2);
    expect(sevens.filter((h) => h.groupKind === 'pair')).toHaveLength(2);
    expect(sevens.filter((h) => h.groupKind === 'single')).toHaveLength(1);

    // 6c. Poker face-up peek latch (`rv10` Auditor catch): after peeking >= 0.55 and releasing to 0,
    //     holeCardSqueeze stays 1 & hole cards stay faceUp so UI hides the stale peel prompt!
    const pkCtrl = new MultiGameController(
      {
        gameId: 'poker_holdem',
        variantId: 'no_limit_club',
        playerCount: 6,
        opponents: ['barnaby', 'vesper', 'bramwell', 'rocco', 'aldous'],
        difficulty: 'club',
        targetMode: 'standard',
        worldId: 'aquarium_slate',
        deckId: 'vegas_jumbo_1974',
        jumboIndex: true,
        autoPond: true,
        seed: 9504,
      },
      'Matt',
    );
    pkCtrl.pokerSetHolePeek(0.8);
    pkCtrl.pokerSetHolePeek(0); // Finger lifts to open Raise Caliper!
    const pkVis = pkCtrl.getVisualState();
    expect(pkVis.pokerHud?.holeCardSqueeze).toBeGreaterThanOrEqual(0.7);
    expect(pkVis.pokerBlackjackState?.pokerHoleCards?.every((c) => c.faceUp)).toBe(true);
    expect(pkVis.humanHand.every((h) => !h.faceDown)).toBe(true);
  });

  it('7. X-Ray Turning Points, Chyrons, Bluff Confessions, Mid-Hand Secrecy & 8-Game Trophies/Daily Consistency', () => {
    // 7a. BroadcastTelemetryEngine Chyrons & Turning Points format >= $1,000 with commas (0 raw /$\d{4,}/ leaks)
    const allInChyron = computePublicBroadcastChyron({
      gameId: 'poker_holdem',
      oddsMode: 'broadcast',
      street: 'river',
      potChips: 4250,
      isAllInRunout: true,
      sidePotCount: 2,
    });
    expect(allInChyron?.detail).toContain('$4,250');
    expect(allInChyron?.detail).not.toMatch(/\$\d{4,}/);

    const sidePotChyron = computePublicBroadcastChyron({
      gameId: 'poker_holdem',
      oddsMode: 'broadcast',
      street: 'turn',
      potChips: 10500,
      isAllInRunout: false,
      sidePotCount: 3,
    });
    expect(sidePotChyron?.detail).toContain('$10,500');
    expect(sidePotChyron?.detail).not.toMatch(/\$\d{4,}/);

    const riverChyron = computePublicBroadcastChyron({
      gameId: 'poker_holdem',
      oddsMode: 'broadcast',
      street: 'river',
      potChips: 2500,
      isAllInRunout: false,
      sidePotCount: 1,
    });
    expect(riverChyron?.detail).toContain('$2,500');
    expect(riverChyron?.detail).not.toMatch(/\$\d{4,}/);

    // 7b. Off-table mascot guard in buildPostHandBroadcastSummary + comma-formatted pot pressure subline
    const summary = buildPostHandBroadcastSummary({
      gameId: 'poker_holdem',
      handNumber: 1,
      humanId: 'human',
      winnerId: 'human',
      winnerName: 'Matt',
      players: [
        { id: 'human', name: 'Matt', isHuman: true, hand: [card('spades', 14), card('spades', 13)] },
        { id: 'seat_1', name: 'Cleo', mascotId: 'vesper', hand: [card('hearts', 12), card('clubs', 12)] },
      ],
      history: [
        {
          seq: 1,
          turn: 1,
          actorId: 'human',
          actorName: 'Matt',
          kind: 'all_in',
          pointsDelta: 3400,
          summary: 'Matt shoved all-in',
        },
      ],
      bluffEvents: [
        { mascotId: 'vesper', actorName: 'Cleo', turn: 1, wasBluff: true, fooledHuman: false },
        // Injected off-table rival (Beau is NOT at this table) MUST be filtered out!
        { mascotId: 'peacock', actorName: 'Beau', turn: 1, wasBluff: true, fooledHuman: true },
      ],
    });
    expect(summary.turningPoint.subline).toContain('$3,400');
    expect(summary.turningPoint.subline).not.toMatch(/\$\d{4,}/);
    expect(summary.bluffConfessions).toHaveLength(1);
    expect(summary.bluffConfessions[0]?.mascotId).toBe('vesper');

    // 7c. Zero AI-slop terms across all 10 mascots × 4 poker confession kinds × fooled/caught
    const bannedSlop = /\b(masterpiece|chaos merchant|pure magic|just vibes|legendary)\b/i;
    const kinds = ['river_bluff', 'hero_call', 'cooler', 'slowplay_trap'] as const;
    for (const m of MASCOTS_CATALOG) {
      for (const kind of kinds) {
        for (const fooled of [true, false]) {
          for (const seed of [0, 1]) {
            const line = buildConfessionLine(m.id as MascotId, kind, fooled, seed);
            expect(line).not.toMatch(bannedSlop);
          }
        }
      }
    }

    // 7d. Zero premature mid-hand postHandXRay leak in Hold'em
    const livePk = createInitialPokerState(
      {
        playerCount: 6,
        opponents: ['barnaby', 'vesper', 'bramwell', 'rocco', 'aldous'],
        difficulty: 'club',
        smallBlind: 25,
        bigBlind: 50,
        startingStack: 2500,
        seed: 9601,
      },
      'Matt',
    );
    const liveSnap = toPokerBroadcastSnapshot(livePk, 0);
    expect(liveSnap.postHandXRay).toBeNull();
    expect(Object.keys(liveSnap.sceneVisual.revealedRivalHoleCards ?? {})).toHaveLength(0);

    // 7e. 8-Game Trophy & Rotating 6-Classic Daily Challenge consistency
    const baseSave = createDefaultSaveState();
    const sixMaxWin = evaluateSaveUnlocks(baseSave, {
      wonMultiplayerMatch: true,
      milestones: {
        pokerMonsterHand: true,
        pokerBluffWon: true,
        pokerHeroCall: true,
        blackjackNatural21: true,
        blackjackDoubleWin: true,
        blackjackSplitSweep: true,
      },
    });
    expect(sixMaxWin.newlyUnlockedAchievements).toContain('three_player_champ');
    expect(sixMaxWin.newlyUnlockedAchievements).toContain('poker_monster_hand');
    expect(sixMaxWin.newlyUnlockedAchievements).toContain('poker_stone_bluff');
    expect(sixMaxWin.newlyUnlockedAchievements).toContain('poker_hero_call');
    expect(sixMaxWin.newlyUnlockedAchievements).toContain('blackjack_natural_21');
    expect(sixMaxWin.newlyUnlockedAchievements).toContain('blackjack_double_win');
    expect(sixMaxWin.newlyUnlockedAchievements).toContain('blackjack_split_sweep');

    const rotatedGames = new Set<string>();
    for (let day = 1; day <= DAILY_GAME_ROTATION.length; day += 1) {
      const spec = getDailyChallengeForDate(`2026-12-${String(day).padStart(2, '0')}`);
      rotatedGames.add(spec.gameId);
      expect(spec.subtitle.toLowerCase()).toContain(spec.gameTitle.toLowerCase().split(' ')[0]);
    }
    expect(rotatedGames.size).toBe(DAILY_GAME_ROTATION.length);
  });

  it('8. Producer $30 Upgrades: War 3-Burn+Flip+Spoils Sweep, 2-Tier 8-Game Chat & 2-Rival Camaraderie, and Non-Metronome Turn Pacing', () => {
    // 8a. Interactive War 3-burn + 1-flip + readable spoils reveal (>= 2650ms / 3000ms w/ buried royals) + sweep under stack
    const warCtrl = new MultiGameController(
      {
        gameId: 'classic_war',
        variantId: 'classic',
        playerCount: 2,
        opponents: ['vesper'],
        difficulty: 'club',
        targetMode: 'standard',
        worldId: 'aquarium_slate',
        deckId: 'vegas_jumbo_1974',
        jumboIndex: true,
        autoPond: true,
        seed: 9801,
      },
      'Matt',
    );
    const wst = (warCtrl as unknown as { warState: WarState }).warState;
    // Arrange a deterministic tie -> 3 burns (including a buried Ace!) -> Human wins Champion flip!
    const allCards = [
      ...wst.players[0].reserve,
      ...wst.players[0].drawDeck,
      ...wst.players[1].reserve,
      ...wst.players[1].drawDeck,
    ];
    const rank9s = allCards.filter((c) => c.rank === 9);
    const aces = allCards.filter((c) => c.rank === 14);
    const lowCards = allCards.filter((c) => c.rank < 9);
    const usedIds = new Set<string>([rank9s[0].id, rank9s[1].id, aces[0].id, aces[1].id, lowCards[0].id]);
    const rest = allCards.filter((c) => !usedIds.has(c.id));
    // Human: reserve = 9, drawDeck top-down = [burn1, burn2, burn3, champ=Ace]
    const hBurns = rest.slice(0, 3);
    const cBurns = [aces[1], ...rest.slice(3, 5)]; // CPU buries an Ace in its 3 burns!
    const hRest = rest.slice(5, 25);
    const cRest = rest.slice(25);
    wst.players[0].reserve = [rank9s[0]];
    wst.players[0].drawDeck = [...hRest, aces[0], hBurns[2], hBurns[1], hBurns[0]];
    wst.players[0].spoils = [];
    wst.players[1].reserve = [rank9s[1]];
    wst.players[1].drawDeck = [...cRest, lowCards[0], cBurns[2], cBurns[1], cBurns[0]];
    wst.players[1].spoils = [];
    assertWarCardConservation52(wst);

    const tieRes = warCtrl.handlePrimaryCoinClick();
    expect(tieRes?.warTieStage?.stage).toBe('tie_clash');
    expect(warCtrl.getVisualState().warVisualState?.awaitingBurnLay).toBe(true);

    // Tap 1, 2, 3 -> sequential burn laying with staggered Hero (0ms) -> CPU (110ms) flights!
    const b1 = warCtrl.handlePrimaryCoinClick();
    expect(b1?.warTieStage?.warStakesLaidCount).toBe(1);
    expect(b1?.flights?.[0]?.delayMs).toBe(0);
    expect(b1?.flights?.[1]?.delayMs).toBe(110);
    const b2 = warCtrl.handlePrimaryCoinClick();
    expect(b2?.warTieStage?.warStakesLaidCount).toBe(2);
    const b3 = warCtrl.handlePrimaryCoinClick();
    expect(b3?.warTieStage?.warStakesLaidCount).toBe(3);
    expect(b3?.warTieStage?.stage).toBe('awaiting_champion');
    expect(b3?.audioEvents).toContain('brass_coin');
    expect(warCtrl.getVisualState().warVisualState?.awaitingChampionFlip).toBe(true);

    // Tap 4 -> Flip Champions -> buried Ace revealed face-up + 3000ms spoils hold + clean sweep under stack!
    const flipWin = warCtrl.handlePrimaryCoinClick();
    expect(flipWin?.warTieStage?.stage).toBe('war_resolved');
    const winVis = warCtrl.getVisualState();
    expect(winVis.centerCards.every((cc) => cc.faceUp)).toBe(true);
    expect(winVis.warVisualState?.recommendedCollectHoldMs).toBe(3000);
    expect(winVis.warVisualState?.collectPending).toBe(true);
    expect(warCtrl.collectWarPotToWonPile()).toBe(true);
    expect(warCtrl.getVisualState().centerCards).toHaveLength(0);
    assertWarCardConservation52((warCtrl as unknown as { warState: WarState }).warState);

    // 8b. 2-Level Situational Chat across ALL 8 games + 0 AI-slop + 2-Rival Camaraderie Chime-In
    const allGames: GameId[] = [
      'go_fish',
      'classic_war',
      'crazy_eights',
      'old_maid',
      'gin_rummy',
      'hearts',
      'poker_holdem',
      'blackjack',
    ];
    const slopRe = /\b(masterpiece|iconic|chaos meter|chaos energy|choosing violence|awesome)\b/i;
    for (const gid of allGames) {
      const cats = getPlayerChatCategories(gid, { playerCount: 4, turnNumber: 5 });
      expect(cats).toHaveLength(5);
      for (const cat of cats) {
        expect(cat.phrases.length).toBeGreaterThanOrEqual(4);
        // First phrase in Brag must be game-tailored for every single one of the 8 games!
        if (cat.id === 'brag') {
          expect(cat.phrases[0].gameIds).toContain(gid);
        }
      }
    }
    const cats5: PlayerChatCategoryId[] = ['brag', 'congratulate', 'tease', 'groan', 'table_talk'];
    for (const m of MASCOTS_CATALOG) {
      for (const cat of PLAYER_CHAT_CATEGORIES) {
        for (const phrase of cat.phrases) {
          const reply = getRivalReplyToPlayerChat(cat.id, m.id as MascotId, phrase.gameIds?.[0] ?? 'poker_holdem', 7, {
            phraseId: phrase.id,
          });
          expect(reply.text.length).toBeLessThanOrEqual(52);
          expect(reply.text).not.toContain('...');
          expect(reply.text).not.toContain('…');
          expect(reply.text).not.toMatch(slopRe);
        }
      }
      for (const cId of cats5) {
        const chime = getBystanderChimeInToPlayerChat(cId, 'vesper', m.id as MascotId, 3);
        expect(chime.text.length).toBeLessThanOrEqual(52);
        expect(chime.text).not.toContain('...');
        expect(chime.text).not.toMatch(slopRe);
      }
    }

    // 6-Max Poker & 4P Blackjack player chat sparks BOTH primary reply AND distinct second-seat bystander chime-in!
    const pkChatCtrl = new MultiGameController(
      {
        gameId: 'poker_holdem',
        variantId: 'no_limit_club',
        playerCount: 6,
        opponents: ['barnaby', 'vesper', 'bramwell', 'rocco', 'aldous'],
        difficulty: 'club',
        targetMode: 'standard',
        worldId: 'velvet_salon',
        deckId: 'vegas_jumbo_1974',
        jumboIndex: true,
        autoPond: true,
        seed: 9802,
      },
      'Matt',
    );
    const chatRes = pkChatCtrl.triggerPlayerSituationalChat('brag', 'brag_poker_bluff_caught');
    expect(chatRes).not.toBeNull();
    expect(chatRes!.rivalReply.text.length).toBeGreaterThan(4);
    expect(chatRes!.rivalChimeIn).toBeDefined();
    expect(chatRes!.rivalChimeIn!.mascotId).not.toBe(chatRes!.rivalReply.mascotId);
    expect(chatRes!.directorBeats?.some((b) => (b.bystanderReactions?.length ?? 0) > 0)).toBe(true);

    // Blackjack loss MUST recommend 'groan' (NEVER 'congratulate' for the House!)
    const bjCtrl = new MultiGameController(
      {
        gameId: 'blackjack',
        variantId: 'vegas_3_2',
        playerCount: 4,
        opponents: ['barnaby', 'vesper', 'clover'],
        difficulty: 'club',
        targetMode: 'standard',
        worldId: 'velvet_salon',
        deckId: 'vegas_jumbo_1974',
        jumboIndex: true,
        autoPond: true,
        seed: 9803,
      },
      'Matt',
    );
    const bjState = (bjCtrl as unknown as { blackjackState: { phase: string; humanHands: Array<{ netPayoutChips?: number }>; humanInsuranceNetPayoutChips: number } }).blackjackState;
    bjState.phase = 'hand_over';
    bjState.humanHands = [{ netPayoutChips: -50 }];
    bjState.humanInsuranceNetPayoutChips = 0;
    expect(bjCtrl.getRecommendedPlayerChatCategory()).toBe('groan');

    // 8c. Humanized non-metronome CPU turn pacing across consecutive 6-Max Hold'em turns
    const dwells = new Set<number>();
    let guard = 0;
    while (guard < 25) {
      if (pkChatCtrl.isCpuTurn()) {
        const res = pkChatCtrl.stepCpuTurn();
        if (res.recommendedDwellMs) dwells.add(res.recommendedDwellMs);
      } else if (!pkChatCtrl.isRoundOrMatchOver()) {
        const v = pkChatCtrl.getVisualState();
        if (v.pokerHud?.canCheck) pkChatCtrl.pokerCheck();
        else if (v.pokerHud?.canCall) pkChatCtrl.pokerCall();
        else pkChatCtrl.pokerFold();
      } else {
        pkChatCtrl.startNextHand();
      }
      guard += 1;
    }
    expect(dwells.size).toBeGreaterThanOrEqual(4);

    // 8d. Principal Auditor (`b80bf3d8`) live Aquarium Showdown/X-Ray deciding-kicker consistency:
    // Board 8♥ 5♦ Q♥ A♠ 3♠, You 3♣ 10♣ vs Gus 3♥ 6♥ -> BOTH Showdown & X-Ray MUST pinpoint 10 kicker (NEVER A kicker)!
    const aqBoard = [
      card('hearts', 8),
      card('diamonds', 5),
      card('hearts', 12),
      card('spades', 14),
      card('spades', 3),
    ];
    const heroAq = [card('clubs', 3), card('clubs', 10), ...aqBoard];
    const gusAq = [card('hearts', 3), card('hearts', 6), ...aqBoard];
    const winDetailed = MultiGameController.formatPokerDetailedHandLabel(heroAq, gusAq);
    const loseDetailed = MultiGameController.formatPokerDetailedHandLabel(gusAq, heroAq);
    const cmpText = MultiGameController.formatPokerShowdownComparison('You', heroAq, 'Gus', gusAq);
    expect(winDetailed).toBe('Pair of 3s (10 kicker)');
    expect(loseDetailed).toBe('Pair of 3s (8 kicker)');
    expect(cmpText).toContain('Pair of 3s (10 kicker)');
    expect(cmpText).toContain('(8 kicker)');
  });

  it('9. Wave 2 8-Game AI & Copy Hardening: 0 Poker 7-2o 10BB Bluff-3Bets, 0 Short-Stack AA Folds, 0 Anatomy-Wrong Old Maid Paws & Clean Crazy Eights/Hearts Copy', () => {
    // 9a. Poker preflop AI NEVER 3-bet bluffs 7-2 offsuit facing a 10BB open raise across 50 seeds
    let trash3BetBluffs = 0;
    for (let s = 0; s < 50; s += 1) {
      const pk = createInitialPokerState(
        {
          playerCount: 6,
          opponents: ['rocco', 'peacock', 'barnaby', 'vesper', 'chameleon'],
          difficulty: 'club',
          smallBlind: 25,
          bigBlind: 50,
          startingStack: 2500,
          seed: 9900 + s,
        },
        'Matt',
      );
      pk.street = 'preflop';
      pk.currentBet = 500; // 10BB open raise!
      pk.potChips = 600;
      pk.streetRaiseCount = 1;
      pk.activeSeatIndex = 1;
      pk.seats[1].holeCards = [card('clubs', 7), card('diamonds', 2)]; // 7-2 offsuit
      pk.seats[1].streetBet = 0;
      pk.seats[1].stack = 2500;
      const view = toPokerCpuPublicView(pk, 1);
      const dec = choosePokerCpuDecision(view, mulberry32(9950 + s));
      if (dec.action.type === 'RAISE' || dec.action.type === 'ALL_IN') {
        trash3BetBluffs += 1;
      }
    }
    expect(trash3BetBluffs).toBe(0);

    // 9b. Poker final legality guard: Pocket Aces wanting CALL when canCall=false & canAllIn=true MUST shove ALL_IN (NEVER FOLD!)
    const pkAa = createInitialPokerState(
      {
        playerCount: 2,
        opponents: ['vesper'],
        difficulty: 'master',
        smallBlind: 25,
        bigBlind: 50,
        startingStack: 2500,
        seed: 9991,
      },
      'Matt',
    );
    pkAa.street = 'river';
    pkAa.currentBet = 1200;
    pkAa.potChips = 1800;
    pkAa.activeSeatIndex = 1;
    pkAa.communityCards = [
      card('spades', 14),
      card('hearts', 14),
      card('diamonds', 9),
      card('clubs', 4),
      card('spades', 2),
    ];
    pkAa.seats[1].holeCards = [card('clubs', 14), card('diamonds', 14)]; // Quad Aces!
    pkAa.seats[1].stack = 400;
    pkAa.seats[1].streetBet = 0;
    const aaView = toPokerCpuPublicView(pkAa, 1);
    aaView.legalActions.canCall = false;
    aaView.legalActions.canRaise = false;
    aaView.legalActions.canCheck = false;
    aaView.legalActions.canAllIn = true;
    const aaDec = choosePokerCpuDecision(aaView, mulberry32(101));
    expect(aaDec.action.type).toBe('ALL_IN');

    // 9c. Old Maid: ZERO species-wrong "paws" for non-pawed animals (Hank/Glimmer/Beau/Camille) + Club bluff-aware & 2-card 50/50 hints
    const om = createInitialOldMaidState(
      {
        playerCount: 2,
        opponents: ['pip'], // Glimmer the Magpie (a bird, NOT paws!)
        difficulty: 'club',
        mode: 'tell_hunter',
        targetMode: 'quick',
        seed: 9992,
      },
      'Matt',
    );
    om.activePlayerIndex = 0;
    om.players[0].hand = [card('hearts', 4)];
    om.players[1].hand = [card('clubs', 9), card('spades', 12)];
    om.donorTell = undefined;
    const hint50 = computeOldMaidHint(om);
    expect(hint50.reason).toContain('50/50');

    const omCleo = createInitialOldMaidState(
      {
        playerCount: 2,
        opponents: ['vesper'], // Savvy bluffer Cleo warns about Club bluffing!
        difficulty: 'club',
        mode: 'tell_hunter',
        targetMode: 'quick',
        seed: 9992,
      },
      'Matt',
    );
    omCleo.activePlayerIndex = 0;
    omCleo.players[0].hand = [card('hearts', 4)];
    omCleo.players[1].hand = [card('clubs', 9), card('spades', 12)];
    omCleo.donorTell = {
      donorId: omCleo.players[1].id,
      kind: 'quick_glance',
      slotIndex: 1,
      isBluff: false,
      caption: 'Cleo’s gaze flicked to card #2 for a split second.',
    };
    const hintTell = computeOldMaidHint(omCleo);
    expect(hintTell.reason).toContain('Club stakes');

    const afterPick = applyOldMaidAction(om, { type: 'PICK_SLOT', actorId: 'human', slotIndex: 0 });
    expect(afterPick.detail).not.toContain('paws');
    expect(afterPick.detail).toContain('fan');

    // 9d. Crazy Eights: capitalized suit titles + zero "Brass Suit-Compass" / "table medallion" jargon
    const c8 = createInitialCrazyEightsState(
      {
        playerCount: 2,
        opponents: ['rocco'],
        difficulty: 'club',
        mode: 'classic',
        targetMode: 'quick',
        seed: 9993,
      },
      'Matt',
    );
    expect(c8.history[0].message).toMatch(/\((Spades|Hearts|Diamonds|Clubs)\)/);
    c8.activePlayerIndex = 0;
    c8.players[0].hand = [card('hearts', 8), card('clubs', 5)];
    const afterWild = applyCrazyEightsAction(c8, { type: 'PLAY_CARD', actorId: 'human', cardId: 'hearts-8' });
    expect(afterWild.phase).toBe('choosing_wild_suit');
    expect(afterWild.headline).not.toContain('Brass Suit-Compass');
    expect(afterWild.detail).not.toContain('table medallion');
    const afterSuit = applyCrazyEightsAction(afterWild, { type: 'CHOOSE_WILD_SUIT', actorId: 'human', suit: 'spades' });
    expect(afterSuit.detail).toContain('Spades');
  });

  it('10. Wave 4 Live Coach Upgrade: Poker Value-Raise/All-In & River Fold Discipline + Plain-English Blackjack Coach', () => {
    // 10a. Hold'em Coach facing a bet with a Full House MUST recommend Raise (or All-In), NEVER passive Call!
    const pkCtrl = new MultiGameController(
      {
        gameId: 'poker_holdem',
        variantId: 'no_limit_club',
        playerCount: 2,
        opponents: ['vesper'],
        difficulty: 'club',
        targetMode: 'standard',
        worldId: 'velvet_salon',
        deckId: 'vegas_jumbo_1974',
        jumboIndex: true,
        autoPond: true,
        seed: 9995,
      },
      'Matt',
    );
    const pkSt = (pkCtrl as unknown as { pokerState: PokerState }).pokerState;
    pkSt.phase = 'betting';
    pkSt.street = 'river';
    pkSt.activeSeatIndex = 0;
    pkSt.currentBet = 200;
    pkSt.potChips = 600;
    pkSt.communityCards = [
      card('spades', 13),
      card('hearts', 13),
      card('diamonds', 9),
      card('clubs', 4),
      card('spades', 2),
    ];
    pkSt.seats[0].holeCards = [card('clubs', 13), card('spades', 9)]; // Full House (Ks full of 9s)!
    pkSt.seats[0].streetBet = 0;
    pkSt.seats[0].stack = 2500;
    pkSt.seats[0].hasActedThisStreet = false;
    pkSt.seats[1].stack = 2000;
    const raiseHint = pkCtrl.requestStructuredHint();
    expect(raiseHint.recommendedLabel).toMatch(/Raise to \$|All-In/);
    expect(raiseHint.recommendedLabel).not.toMatch(/\$\d{4,}/);

    // 10b. Hold'em Coach facing a massive overbet on the River:
    //  (i) Unpaired board with Bottom Pair -> disciplined Fold!
    //  (ii) Paired board (K-K-9-4-2) with bottom 2-6 -> NEVER mistakes board-paired two pair for All-In monster!
    //  (iii) Double-paired board (K-K-9-9-2) playing the board with 3-4 -> disciplined Fold!
    pkSt.communityCards = [
      card('spades', 13),
      card('hearts', 11),
      card('diamonds', 9),
      card('clubs', 4),
      card('spades', 2),
    ];
    pkSt.seats[0].holeCards = [card('clubs', 2), card('diamonds', 6)]; // Bottom pair of 2s on unpaired board
    pkSt.currentBet = 1800; // Steep > 42% pot odds river overbet!
    pkSt.potChips = 1900;
    const foldHint = pkCtrl.requestStructuredHint();
    expect(foldHint.recommendedLabel).toBe('Fold');
    expect(foldHint.reason).toContain('rarely wins here');
    expect(foldHint.reason).not.toContain('bluff-catcher');

    pkSt.communityCards = [
      card('spades', 13),
      card('hearts', 13),
      card('diamonds', 9),
      card('clubs', 4),
      card('spades', 2),
    ];
    const pairedBoardFoldHint = pkCtrl.requestStructuredHint();
    expect(pairedBoardFoldHint.recommendedLabel).toBe('Fold');
    expect(pairedBoardFoldHint.recommendedLabel).not.toMatch(/Raise|All-In/);

    pkSt.communityCards = [
      card('spades', 13),
      card('hearts', 13),
      card('diamonds', 9),
      card('clubs', 9),
      card('spades', 2),
    ];
    pkSt.seats[0].holeCards = [card('clubs', 3), card('diamonds', 4)]; // Purely playing the board!
    const boardOnlyFoldHint = pkCtrl.requestStructuredHint();
    expect(boardOnlyFoldHint.recommendedLabel).toBe('Fold');
    expect(boardOnlyFoldHint.recommendedLabel).not.toMatch(/Raise|All-In/);

    // 10c. Blackjack Coach uses plain-English casino coaching (zero raw "EV" jargon!) & exact Hard 17+ / Split Aces guidance
    const bjCtrl = new MultiGameController(
      {
        gameId: 'blackjack',
        variantId: 'vegas_3_2',
        playerCount: 1,
        opponents: [],
        difficulty: 'club',
        targetMode: 'standard',
        worldId: 'velvet_salon',
        deckId: 'vegas_jumbo_1974',
        jumboIndex: true,
        autoPond: true,
        seed: 9996,
      },
      'Matt',
    );
    bjCtrl.blackjackPlaceBet(25);
    bjCtrl.blackjackDeal();
    const bjSt = (bjCtrl as unknown as {
      blackjackState: {
        phase: string;
        activeActorId: string;
        activeSplitIndex: number;
        dealerCards: Card[];
        humanHands: Array<{
          cards: Card[];
          total: number;
          isSoft: boolean;
          isSplitAce: boolean;
          isFromSplit: boolean;
          status: string;
          betChips: number;
        }>;
      };
    }).blackjackState;
    bjSt.phase = 'player_turn';
    bjSt.activeActorId = 'human';
    bjSt.activeSplitIndex = 0;
    bjSt.dealerCards = [card('spades', 6), card('hearts', 10)];
    bjSt.humanHands[0].cards = [card('clubs', 6), card('diamonds', 5)];
    bjSt.humanHands[0].total = 11;
    bjSt.humanHands[0].isSoft = false;
    bjSt.humanHands[0].isSplitAce = false;
    bjSt.humanHands[0].status = 'active';
    const dblHint = bjCtrl.requestStructuredHint();
    expect(dblHint.recommendedLabel).toBe('DOUBLE');
    expect(dblHint.reason).not.toContain('EV');

    bjSt.humanHands[0].cards = [card('clubs', 10), card('diamonds', 8)];
    bjSt.humanHands[0].total = 18;
    const standHint = bjCtrl.requestStructuredHint();
    expect(standHint.recommendedLabel).toBe('STAND');
    expect(standHint.reason).toContain('Always stand on Hard 18');
  });

  it('11. Wave 5 Gin Master Knock Discipline, Go Fish Sixes Plural & Banter Factual/Anti-Slop Audit', () => {
    // 11a. Master Gin Rummy tournament knock curve:
    // Early hand (stock=26, 0 opp pickups) with 9 DW -> KNOCK aggressively!
    // Late hand (stock=10, 3 opp pickups) with 9 DW -> HOLD BACK (refuse -25 Undercut suicide)!
    // Late hand (stock=10, 3 opp pickups) with 3 DW -> KNOCK safely!
    // Use clean distinct cards leaving exactly 9 DW after discarding K♥:
    const hand9Dw: Card[] = [
      card('spades', 4), card('hearts', 4), card('diamonds', 4),
      card('clubs', 7), card('clubs', 8), card('clubs', 9), card('clubs', 10),
      card('hearts', 13), // discard K♥ -> leaves 5♠ + 2♦ + 2♥ = 9 DW
      card('spades', 5), card('diamonds', 2), card('hearts', 2),
    ];
    const earlyMasterView: GinCpuPublicView = {
      mode: 'standard',
      difficulty: 'master',
      myPlayerId: 'cpu-1',
      mascotId: 'vesper',
      myHand: hand9Dw,
      phase: 'discarding',
      knockLimit: 10,
      stockCount: 26,
      discardPileHistory: [card('spades', 11)],
      opponentPublicPickups: [],
    };
    expect(chooseGinCpuAction(earlyMasterView, mulberry32(41)).type).toBe('KNOCK_OR_GIN');

    const lateDangerMasterView: GinCpuPublicView = {
      ...earlyMasterView,
      stockCount: 10,
      opponentPublicPickups: [card('hearts', 10), card('diamonds', 10), card('spades', 9)],
    };
    expect(chooseGinCpuAction(lateDangerMasterView, mulberry32(41)).type).toBe('DISCARD');

    const hand3Dw: Card[] = [
      card('spades', 4), card('hearts', 4), card('diamonds', 4),
      card('clubs', 7), card('clubs', 8), card('clubs', 9), card('clubs', 10),
      card('hearts', 13), // discard K♥ -> leaves A♠ + A♦ + A♥? No, 3 Aces is a meld! Use A♠ (1) + 2♦ (2) + discard K♥ -> need 11 cards:
      card('clubs', 11), // extends clubs run to 5 cards (7-8-9-10-J)!
      card('spades', 14), // Ace = 1 DW
      card('diamonds', 2), // 2 = 2 DW -> total 3 DW!
    ];
    expect(
      chooseGinCpuAction({ ...lateDangerMasterView, myHand: hand3Dw }, mulberry32(41)).type,
    ).toBe('KNOCK_OR_GIN');

    // 11b. Go Fish Trio / Book of 6s pluralization via getRankPluralLabel (NEVER "Sixs"!)
    const gfSt = createGoFishState({
      mode: 'classic',
      playerCount: 2,
      opponents: ['barnaby'],
      difficulty: 'club',
      targetMode: 'standard',
      seed: 7744,
    });
    gfSt.players[0].hand = [card('spades', 6), card('hearts', 6), card('diamonds', 6), card('clubs', 2)];
    gfSt.players[1].hand = [card('clubs', 6), card('spades', 9)];
    gfSt.activePlayerIndex = 0;
    gfSt.phase = 'awaiting_ask';
    const afterSixBook = applyGoFishAction(gfSt, {
      type: 'ASK_RANK',
      actorId: 'human',
      targetId: gfSt.players[1].id,
      rank: 6,
      callHook: false,
    });
    const bookEv = afterSixBook.history.find((ev) => ev.kind === 'book_meld');
    expect(bookEv?.message).toBe('You completed a Book of 6s');
    expect(bookEv?.message).not.toContain('Sixs');

    // 11c. Banter integrity sweep: zero "pure ... magic", zero hardcoded 3:2/three-to-two/fake bust totals/upcard six/three-betting
    const engine = new ParlorBanterEngine();
    for (const m of MASCOTS_CATALOG) {
      for (let i = 0; i < 8; i += 1) {
        const nat = engine.generateExchange(
          {
            trigger: 'blackjack_natural_21',
            speakerId: `cpu-${m.id}`,
            speakerMascot: m.id,
            targetName: 'Matt',
            maxLengthMode: 'desktop',
          },
          100 + i * 17,
        );
        expect(nat.lines[0]?.text ?? '').not.toMatch(/3:2|three-to-two|pure .* magic|iconic/i);
        const bust = engine.generateExchange(
          {
            trigger: 'blackjack_table_bust',
            speakerId: `cpu-${m.id}`,
            speakerMascot: m.id,
            targetName: 'Matt',
            maxLengthMode: 'desktop',
          },
          200 + i * 19,
        );
        expect(bust.lines[0]?.text ?? '').not.toMatch(
          /twenty-two|busted by one|missed by one rank|ooh, 23|on 16/i,
        );
        const dbust = engine.generateExchange(
          {
            trigger: 'blackjack_dealer_bust',
            speakerId: `cpu-${m.id}`,
            speakerMascot: m.id,
            targetName: 'Matt',
            maxLengthMode: 'desktop',
          },
          300 + i * 23,
        );
        expect(dbust.lines[0]?.text ?? '').not.toMatch(/twenty-two|against a six/i);
        const split = engine.generateExchange(
          {
            trigger: 'blackjack_split_action',
            speakerId: `cpu-${m.id}`,
            speakerMascot: m.id,
            targetName: 'Matt',
            maxLengthMode: 'desktop',
          },
          400 + i * 29,
        );
        expect(split.lines[0]?.text ?? '').not.toMatch(/punish a six|dealer six/i);
        const raiseQuip = buildPokerTableActionQuip(m.id, 'big_raise', i);
        expect(raiseQuip).not.toMatch(/three-betting/i);
      }
    }

    // 11d. 8-Game Daily Challenge Rotation Reachability: Poker & Blackjack are live & launch cleanly!
    expect(DAILY_GAME_ROTATION).toHaveLength(8);
    expect(DAILY_GAME_ROTATION).toEqual(expect.arrayContaining(['poker_holdem', 'blackjack']));
    const eightConsecutiveSpecs = Array.from({ length: 8 }, (_, i) =>
      getDailyChallengeForDate(`2026-12-${String(10 + i).padStart(2, '0')}`),
    );
    const pokerDaily = eightConsecutiveSpecs.find((s) => s.gameId === 'poker_holdem');
    const bjDaily = eightConsecutiveSpecs.find((s) => s.gameId === 'blackjack');
    expect(pokerDaily).toBeDefined();
    expect(bjDaily).toBeDefined();
    expect(pokerDaily!.title).not.toMatch(/6-Max|Heads-Up/i);
    const dailyPokerCtrl = new MultiGameController(
      {
        ...pokerDaily!.tableConfig,
        jumboIndex: true,
        autoPond: true,
      },
      'Matt',
    );
    expect(dailyPokerCtrl.getVisualState().gameId).toBe('poker_holdem');
    const dailyBjCtrl = new MultiGameController(
      {
        ...bjDaily!.tableConfig,
        jumboIndex: true,
        autoPond: true,
      },
      'Matt',
    );
    expect(dailyBjCtrl.getVisualState().gameId).toBe('blackjack');
  });

  it('12. Wave 6: Hearts Pass-3 Spade-Guard Protection & 120 Poker/Blackjack Showdown Turning-Point Callbacks', () => {
    // 12a. Hearts Pass-3: when keeping Q♠ with 5 Spades (4 low guards), NEVER strip J♠/10♠/9♠ Spade guards!
    const guardedQueenHand: Card[] = [
      card('spades', 12), // Q♠
      card('spades', 11), // J♠ guard
      card('spades', 10), // 10♠ guard
      card('spades', 9),  // 9♠ guard
      card('spades', 2),  // 2♠ guard
      card('hearts', 8),
      card('hearts', 7),
      card('hearts', 6),
      card('diamonds', 8),
      card('diamonds', 7),
      card('clubs', 8),
      card('clubs', 7),
      card('clubs', 2),
    ];
    for (const diff of ['club', 'master'] as const) {
      for (const mascot of ['vesper', 'aldous', 'bramwell', 'mochi'] as const) {
        const passedIds = chooseCpuPassThree(
          guardedQueenHand,
          'classic',
          diff,
          mulberry32(8811),
          mascot,
        );
        const remaining = guardedQueenHand.filter((c) => !passedIds.includes(c.id));
        const keptQueen = remaining.some((c) => c.id === QUEEN_OF_SPADES_ID);
        if (keptQueen) {
          const remainingLowGuards = remaining.filter(
            (c) => c.suit === 'spades' && c.rank < 12,
          ).length;
          expect(remainingLowGuards).toBeGreaterThanOrEqual(3);
        }
      }
    }

    // 12b. All 120 new Casino Showdown Turning-Point Callbacks (10 mascots × 6 kinds × win/loss)
    const casinoKinds: readonly ShowdownCallbackKind[] = [
      'poker_bluff_catch',
      'poker_all_in_sweat',
      'poker_cooler_clash',
      'blackjack_natural_21',
      'blackjack_dealer_bust',
      'blackjack_double_sweep',
    ];
    for (const m of MASCOTS_CATALOG) {
      for (const kind of casinoKinds) {
        const winLine = buildShowdownTurningPointCallback(
          { mascotId: m.id, kind, speakerWon: true },
          11,
        );
        const lossLine = buildShowdownTurningPointCallback(
          { mascotId: m.id, kind, speakerWon: false },
          11,
        );
        for (const line of [winLine, lossLine]) {
          expect(line.length).toBeGreaterThan(8);
          expect(line.length).toBeLessThanOrEqual(MOBILE_ACTIVE_BANTER_MAX_CHARS);
          expect(line).not.toContain('...');
          expect(line).not.toMatch(/3:2|three-to-two|twenty-two|pure .* magic|iconic/i);
        }
        expect(winLine).not.toBe(lossLine);
      }
    }

    // 12c. Live Controller Wiring: Poker All-In & Cooperative Blackjack Dealer-Bust populate showdownCallback!
    const pkCtrl = new MultiGameController(
      {
        gameId: 'poker_holdem',
        variantId: 'no_limit_club',
        playerCount: 2,
        opponents: ['vesper'],
        difficulty: 'club',
        targetMode: 'standard',
        worldId: 'velvet_salon',
        deckId: 'vegas_jumbo_1974',
        jumboIndex: true,
        autoPond: true,
        seed: 55112,
      },
      'Matt',
    );
    const pkPrivate = pkCtrl as unknown as {
      pokerState: PokerState;
      resolveHandShowdownCallback: (
        speaker: { playerId: string; mascotId: MascotId; name: string },
        speakerWon: boolean,
      ) => { kind: ShowdownCallbackKind; text: string } | null;
    };
    pkPrivate.pokerState.seats[0].allIn = true;
    const pkCb = pkPrivate.resolveHandShowdownCallback(
      { playerId: 'cpu-1', mascotId: 'vesper', name: 'Cleo' },
      false,
    );
    expect(pkCb?.kind).toBe('poker_all_in_sweat');
    expect(pkCb?.text.length).toBeLessThanOrEqual(MOBILE_ACTIVE_BANTER_MAX_CHARS);

    const bjCtrl = new MultiGameController(
      {
        gameId: 'blackjack',
        variantId: 'vegas_3_2',
        playerCount: 2,
        opponents: ['clover'],
        difficulty: 'club',
        targetMode: 'standard',
        worldId: 'velvet_salon',
        deckId: 'vegas_jumbo_1974',
        jumboIndex: true,
        autoPond: true,
        seed: 55113,
      },
      'Matt',
    );
    bjCtrl.blackjackPlaceBet(25);
    bjCtrl.blackjackDeal();
    const bjPrivate = bjCtrl as unknown as {
      blackjackState: { dealerCards: Card[]; humanHands: Array<{ isNaturalBlackjack: boolean }> };
      resolveHandShowdownCallback: (
        speaker: { playerId: string; mascotId: MascotId; name: string },
        speakerWon: boolean,
      ) => { kind: ShowdownCallbackKind; text: string } | null;
    };
    bjPrivate.blackjackState.humanHands[0].isNaturalBlackjack = false;
    bjPrivate.blackjackState.dealerCards = [
      card('spades', 10),
      card('hearts', 6),
      card('clubs', 10), // Dealer bust 26!
    ];
    // Human beat the House (adversarial arg speakerWon=false -> cooperative Team Table celebrates WITH you!)
    const bjCb = bjPrivate.resolveHandShowdownCallback(
      { playerId: 'cpu-1', mascotId: 'clover', name: 'Sunny' },
      false,
    );
    expect(bjCb?.kind).toBe('blackjack_dealer_bust');
    expect(bjCb?.text).toContain('Dealer busted');
  });

  it('13. Wave 7: 365-Day Daily Title-vs-Variant Integrity, Clean Catalog Copy & Zero Banter Ellipsis', () => {
    // 13a. 365 consecutive calendar days — ZERO title-vs-variant or seat-count contradictions across all 8 games!
    const seenGames = new Set<GameId>();
    for (let i = 0; i < 365; i += 1) {
      const dateKey = shiftDateKey('2026-01-01', i);
      const spec = getDailyChallengeForDate(dateKey);
      seenGames.add(spec.gameId);
      if (spec.gameId === 'classic_war' && spec.variantId === 'tactical') {
        expect(spec.title).not.toMatch(/Blitz|26-Flip/i);
      }
      if (spec.gameId === 'classic_war' && spec.variantId === 'blitz') {
        expect(spec.title).not.toMatch(/Three-Card|Tactical|Reserve/i);
      }
      if (spec.gameId === 'crazy_eights' && spec.variantId === 'classic') {
        expect(spec.title).not.toMatch(/Draw-2|Countdown|Action/i);
      }
      if (spec.gameId === 'gin_rummy' && spec.variantId === 'standard') {
        expect(spec.title).not.toMatch(/Oklahoma/i);
      }
      if (spec.gameId === 'hearts' && spec.variantId === 'classic') {
        expect(spec.title).not.toMatch(/Diamond|Omnibus/i);
      }
      if (spec.gameId === 'poker_holdem' && spec.variantId === 'no_limit_club') {
        expect(spec.title).not.toMatch(/Turbo|Ante/i);
      }
      if (spec.gameId === 'blackjack' && spec.variantId === 'vegas_3_2') {
        expect(spec.title).not.toMatch(/Single-Deck|Pitch-Deck/i);
      }
      if (spec.gameId === 'go_fish' && spec.variantId === 'classic') {
        expect(spec.title).not.toMatch(/Trio|Hook|Cap-4th/i);
      }
      if (/Four-Seat/i.test(spec.title)) {
        expect(spec.playerCount).toBe(4);
      }
    }
    expect(seenGames.size).toBe(8);

    // 13b. Zero banned "parlor", "wax", "suit-compass", or "rival paws" copy across core catalogs!
    for (const g of GAMES_CATALOG) {
      expect(`${g.tagline} ${g.charmLabel} ${g.plannedModes.join(' ')}`).not.toMatch(
        /\bparlor\b|\bwax\b|suit-compass|rival paws/i,
      );
    }
    for (const w of WORLDS_CATALOG) {
      expect(w.name).not.toMatch(/\bparlor\b/i);
    }
    for (const m of MASCOTS_CATALOG) {
      expect(m.unlockRequirement ?? '').not.toMatch(/\bparlor\b/i);
    }
    for (const d of DECKS_CATALOG) {
      expect(d.subtitle).not.toMatch(/\bparlor\b/i);
    }
  });

  it('14. Wave 8: Blackjack & Hold’em Daily Completion + 8-Game Grand Slam Reachability & 8-Game Quick-React Scope', () => {
    // Install clean in-memory localStorage mock for SaveStore tests
    const store = new Map<string, string>();
    const memStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, String(v));
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
      clear: () => {
        store.clear();
      },
      key: (i: number) => Array.from(store.keys())[i] ?? null,
      get length() {
        return store.size;
      },
    };
    Object.defineProperty(globalThis, 'localStorage', {
      value: memStorage,
      configurable: true,
      writable: true,
    });

    // 14a. Mid-hand Blackjack milestones MUST NOT inflate gamesPlayed
    store.clear();
    const midBj = recordUniversalHandMilestones('blackjack', { blackjackNatural21: true });
    expect(midBj.save.stats.gamesPlayed).toBe(0);
    expect(midBj.newlyUnlockedAchievements).toContain('blackjack_natural_21');

    // 14b. Settled Blackjack hand (isMatchOver: false from continuous shoe!) credits gamesWonByGame['blackjack'],
    // unlocks grand_slam_six when the other 7 games are won, AND completes a Blackjack Daily Challenge!
    const almostGrandSlam = createDefaultSaveState();
    almostGrandSlam.stats.gamesWonByGame = {
      go_fish: 1,
      classic_war: 1,
      crazy_eights: 1,
      old_maid: 1,
      gin_rummy: 1,
      hearts: 1,
      poker_holdem: 1,
    };
    writeSaveState(almostGrandSlam);
    const bjDailyWin = recordUniversalMatchCompletion('blackjack', true, 3, {
      isMatchOver: false,
      isDailyChallenge: true,
      dailyDateKey: '2026-12-20',
      dailySeed: 44120,
      variantId: 'vegas_3_2',
      score: 1250,
    });
    expect(bjDailyWin.save.stats.gamesWonByGame?.blackjack).toBe(1);
    expect(bjDailyWin.save.dailyHistory['2026-12-20']?.completed).toBe(true);
    expect(bjDailyWin.newlyUnlockedAchievements).toContain('daily_regular');
    expect(bjDailyWin.newlyUnlockedAchievements).toContain('grand_slam_six');
    expect(bjDailyWin.newlyUnlockedCollectors).toContain('trim_grand_slam_gold');

    // 14c. Texas Hold'em Daily Challenge completes cleanly on a won Hold'em hand even before 6-Max bust-out!
    const pkDailyWin = recordUniversalMatchCompletion('poker_holdem', true, 4, {
      isMatchOver: false,
      isDailyChallenge: true,
      dailyDateKey: '2026-12-21',
      dailySeed: 44121,
      variantId: 'no_limit_club',
      score: 1600,
    });
    expect(pkDailyWin.save.dailyHistory['2026-12-21']?.completed).toBe(true);

    // 14d. Quick-Reaction game-scope filter across ALL 8 games (including poker_holdem & blackjack!)
    const engine = new ParlorBanterEngine();
    const qrTriggers = [
      'human_quick_react_nice_play',
      'human_quick_react_no_way',
      'human_quick_react_bluff_check',
      'human_quick_react_good_game',
    ] as const;
    for (const gameId of ['poker_holdem', 'blackjack'] as const) {
      for (const m of MASCOTS_CATALOG) {
        for (const trigger of qrTriggers) {
          const ex = engine.generateExchange(
            {
              gameId,
              trigger,
              speakerId: `cpu-${m.id}`,
              speakerMascot: m.id,
              targetName: 'Matt',
              maxLengthMode: 'mobile_active',
            },
            701,
          );
          const line = ex.lines[0]?.text ?? '';
          expect(line.length).toBeGreaterThan(4);
          expect(line).not.toMatch(/\b(go\s+fish|old\s+maid|shoot\s+the\s+moon|deadwood)\b/i);
          if (gameId === 'poker_holdem') {
            expect(line).not.toMatch(/\b(blackjack|dealer\s+bust|double\s+down|surrender)\b/i);
          } else {
            expect(line).not.toMatch(/\b(blinds?|flop|side\s+pot|hole\s+cards?)\b/i);
          }
        }
      }
    }
  });
});
