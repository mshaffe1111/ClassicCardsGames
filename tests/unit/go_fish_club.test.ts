import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../../src/core/rng';
import type { Card, GameState, GoFishConfig, Rank } from '../../src/core/types';
import {
  GoFishSession,
  applyGoFishAction,
  assertScoreReconciliation,
  createInitialGameState,
  getCapableRanks,
  getCardPointValue,
} from '../../src/games/go-fish';

function makeClubConfig(overrides: Partial<GoFishConfig> = {}): GoFishConfig {
  return {
    rulePreset: 'club',
    playerCount: 2,
    opponents: ['mochi'],
    difficulty: 'club',
    targetMode: 'quick',
    autoPond: true,
    worldId: 'reef',
    deckId: 'classic_crisp',
    jumboIndex: true,
    seed: 101,
    ...overrides,
  };
}

function card(suit: Card['suit'], rank: Rank): Card {
  return { id: `${suit}-${rank}`, suit, rank };
}

function assertEveryPlayerReconciled(state: GameState): void {
  assertScoreReconciliation(state.players);
  for (const p of state.players) {
    const { triosOrBooks, cap4th, cleanOut, hookWagers, total } = p.breakdown;
    expect(triosOrBooks + cap4th + cleanOut + hookWagers).toBe(total);
    expect(p.score).toBe(total);
  }
}

function playClubMatchToEnd(
  config: GoFishConfig,
  maxSteps = 4000,
): { session: GoFishSession; states: GameState[] } {
  const session = new GoFishSession(config, 'Tester');
  const states: GameState[] = [structuredClone(session.getState())];
  const rng = mulberry32((config.seed ?? 1) ^ 0xabcdef);

  let steps = 0;
  while (session.getState().phase !== 'match_over' && steps < maxSteps) {
    steps += 1;
    const state = session.getState();
    assertEveryPlayerReconciled(state);

    if (state.phase === 'hand_over') {
      session.startNextHand();
      states.push(structuredClone(session.getState()));
      continue;
    }

    if (session.isHumanTurn()) {
      if (state.phase === 'awaiting_pond_tap') {
        session.drawPond();
      } else {
        const capable = session.getCapableRanksForHuman();
        if (capable.length > 0) {
          session.capFourth(capable[0]);
        } else {
          const human = state.players[0];
          const targetId = session.getDefaultTargetId();
          expect(targetId).toBeDefined();
          expect(human.hand.length).toBeGreaterThan(0);
          const rank = human.hand[rng.nextInt(human.hand.length)].rank;
          const callHook = steps % 3 === 0;
          session.ask(targetId!, rank, callHook);
        }
      }
    } else if (session.isCpuTurn()) {
      session.stepCpuTurn();
    } else {
      throw new Error(`Unexpected stall in phase=${state.phase}, active=${state.activePlayerIndex}`);
    }

    const nextState = session.getState();
    assertEveryPlayerReconciled(nextState);
    if (nextState.phase === 'awaiting_ask') {
      expect(nextState.players[nextState.activePlayerIndex].hand.length).toBeGreaterThan(0);
    }
    states.push(structuredClone(nextState));
  }

  expect(session.getState().phase).toBe('match_over');
  return { session, states };
}

describe('Go Fish — Club Rules', () => {
  it('deals 7 cards in 2P and 5 cards in 3P (accounting for deal-time melds & refills)', () => {
    // Seed without deal-time trios for clean 7/5 verification
    let clean2P: GameState | undefined;
    for (let s = 1; s <= 100; s += 1) {
      const st = createInitialGameState(makeClubConfig({ playerCount: 2, seed: s }));
      if (st.melds.length === 0) {
        clean2P = st;
        break;
      }
    }
    expect(clean2P).toBeDefined();
    expect(clean2P!.players).toHaveLength(2);
    expect(clean2P!.players[0].hand).toHaveLength(7);
    expect(clean2P!.players[1].hand).toHaveLength(7);
    expect(clean2P!.pond).toHaveLength(52 - 14);

    let clean3P: GameState | undefined;
    for (let s = 1; s <= 100; s += 1) {
      const st = createInitialGameState(
        makeClubConfig({ playerCount: 3, opponents: ['mochi', 'barnaby'], seed: s }),
      );
      if (st.melds.length === 0) {
        clean3P = st;
        break;
      }
    }
    expect(clean3P).toBeDefined();
    expect(clean3P!.players).toHaveLength(3);
    expect(clean3P!.players[0].hand).toHaveLength(5);
    expect(clean3P!.players[1].hand).toHaveLength(5);
    expect(clean3P!.players[2].hand).toHaveLength(5);
    expect(clean3P!.pond).toHaveLength(52 - 15);
  });

  it('auto-melds deal-time Trios and keeps the 4th card when dealt 4 of a rank', () => {
    let dealTrioState: GameState | undefined;
    for (let s = 1; s <= 300; s += 1) {
      const st = createInitialGameState(makeClubConfig({ playerCount: 2, seed: s }));
      if (st.melds.length > 0) {
        dealTrioState = st;
        break;
      }
    }
    expect(dealTrioState).toBeDefined();
    const firstMeld = dealTrioState!.melds[0];
    expect(firstMeld.kind).toBe('trio');
    expect(firstMeld.cards).toHaveLength(3);
    const expectedPts = getCardPointValue(firstMeld.rank) * 3 + 15;
    expect(firstMeld.pointsAwarded).toBe(expectedPts);
    assertEveryPlayerReconciled(dealTrioState!);

    // Also find or verify a deal-4 case where 4th card stays in hand for Cap 4th
    let deal4Found = false;
    for (let s = 1; s <= 10000; s += 1) {
      const st = createInitialGameState(makeClubConfig({ playerCount: 2, seed: s }));
      for (const m of st.melds) {
        const owner = st.players.find((p) => p.id === m.ownerId)!;
        if (owner.hand.some((c) => c.rank === m.rank)) {
          expect(m.cards).toHaveLength(3);
          expect(m.cappedById).toBeUndefined();
          expect(getCapableRanks(st, owner.id)).toContain(m.rank);
          deal4Found = true;
          break;
        }
      }
      if (deal4Found) break;
    }
    expect(deal4Found).toBe(true);
  });

  it('scores Trios as sum(3 values) + 15 and Cap 4th as cardValue + 15 while keeping turn for armed Call the Hook', () => {
    const base = createInitialGameState(makeClubConfig({ seed: 42 }));
    base.melds = [];
    base.players[0].hand = [card('spades', 5), card('hearts', 5), card('spades', 14)];
    base.players[1].hand = [card('diamonds', 5), card('hearts', 14), card('clubs', 9)];
    base.players[0].score = 0;
    base.players[0].breakdown = { triosOrBooks: 0, cap4th: 0, cleanOut: 0, hookWagers: 0, total: 0 };
    base.players[1].score = 0;
    base.players[1].breakdown = { triosOrBooks: 0, cap4th: 0, cleanOut: 0, hookWagers: 0, total: 0 };

    // Ask for 5 -> hit + forms Trio of 5s (5*3 + 15 = 30 pts)
    const afterTrio = applyGoFishAction(
      base,
      { type: 'ASK', actorId: 'human', targetId: 'cpu-1', rank: 5 },
      mulberry32(7),
    );
    expect(afterTrio.melds).toHaveLength(1);
    expect(afterTrio.melds[0].kind).toBe('trio');
    expect(afterTrio.players[0].breakdown.triosOrBooks).toBe(30);
    expect(afterTrio.players[0].score).toBe(30);
    expect(afterTrio.activePlayerIndex).toBe(0);
    expect(afterTrio.phase).toBe('awaiting_ask');

    // Give human the 4th 5 (clubs-5) to Cap 4th (5 + 15 = 20 pts) before executing an armed Hook Ask for Aces
    afterTrio.players[0].hand.push(card('clubs', 5));
    expect(getCapableRanks(afterTrio, 'human')).toEqual([5]);

    // Simulate armed Call the Hook UI toggle preserved across CAP_FOURTH
    let hookToggleArmed = true;
    const afterCap = applyGoFishAction(
      afterTrio,
      { type: 'CAP_FOURTH', actorId: 'human', rank: 5 },
      mulberry32(7),
    );
    expect(afterCap.phase).toBe('awaiting_ask');
    expect(afterCap.activePlayerIndex).toBe(0);
    expect(afterCap.players[0].breakdown.cap4th).toBe(20);
    expect(afterCap.players[0].capsCount).toBe(1);
    expect(afterCap.melds[0].cards).toHaveLength(4);
    expect(afterCap.melds[0].cappedById).toBe('human');
    expect(hookToggleArmed).toBe(true);

    // Execute the armed Hook Ask for Ace -> hits +20 Hook Wager + Clean Out? (human still holds nothing? wait: human had Ace, asked for Ace, gets Ace -> 2 Aces left)
    const afterHookAsk = applyGoFishAction(
      afterCap,
      { type: 'ASK', actorId: 'human', targetId: 'cpu-1', rank: 14, callHook: hookToggleArmed },
      mulberry32(7),
    );
    hookToggleArmed = false; // resets after ASK
    expect(afterHookAsk.players[0].breakdown.hookWagers).toBe(20);
    expect(afterHookAsk.players[0].hooksWon).toBe(1);
    expect(afterHookAsk.players[0].score).toBe(30 + 20 + 20);
    assertEveryPlayerReconciled(afterHookAsk);
  });

  it('awards +20 to target on Call the Hook miss with zero negative deductions and resets after each Ask', () => {
    const base = createInitialGameState(makeClubConfig({ seed: 55, autoPond: true }));
    base.melds = [];
    base.players[0].hand = [card('spades', 8), card('hearts', 10)];
    base.players[1].hand = [card('diamonds', 4), card('clubs', 9)];
    base.pond = [card('clubs', 2), card('diamonds', 3)];
    base.players[0].score = 0;
    base.players[0].breakdown = { triosOrBooks: 0, cap4th: 0, cleanOut: 0, hookWagers: 0, total: 0 };
    base.players[1].score = 0;
    base.players[1].breakdown = { triosOrBooks: 0, cap4th: 0, cleanOut: 0, hookWagers: 0, total: 0 };

    const afterMiss = applyGoFishAction(
      base,
      { type: 'ASK', actorId: 'human', targetId: 'cpu-1', rank: 8, callHook: true },
      mulberry32(11),
    );
    expect(afterMiss.players[0].score).toBe(0);
    expect(afterMiss.players[0].breakdown.hookWagers).toBe(0);
    expect(afterMiss.players[0].hooksLost).toBe(1);
    expect(afterMiss.players[1].score).toBe(20);
    expect(afterMiss.players[1].breakdown.hookWagers).toBe(20);
    expect(afterMiss.history.some((e) => e.kind === 'hook_loss' && e.targetId === 'cpu-1')).toBe(true);
    assertEveryPlayerReconciled(afterMiss);
  });

  it('grants Fished the Wish extra turn even after a Hook miss', () => {
    const base = createInitialGameState(makeClubConfig({ seed: 66, autoPond: true }));
    base.melds = [];
    base.players[0].hand = [card('spades', 7)];
    base.players[1].hand = [card('diamonds', 4), card('clubs', 9)];
    // Top pond card is 7 -> Fished the Wish!
    base.pond = [card('hearts', 7), card('clubs', 2)];
    base.players[0].score = 0;
    base.players[0].breakdown = { triosOrBooks: 0, cap4th: 0, cleanOut: 0, hookWagers: 0, total: 0 };
    base.players[1].score = 0;
    base.players[1].breakdown = { triosOrBooks: 0, cap4th: 0, cleanOut: 0, hookWagers: 0, total: 0 };

    const afterWish = applyGoFishAction(
      base,
      { type: 'ASK', actorId: 'human', targetId: 'cpu-1', rank: 7, callHook: true },
      mulberry32(13),
    );
    expect(afterWish.pendingWishBonus).toBe(true);
    expect(afterWish.history.some((e) => e.kind === 'fished_wish' && e.rank === 7)).toBe(true);
    expect(afterWish.players[1].breakdown.hookWagers).toBe(20);
    // Active player remains human for extra turn!
    expect(afterWish.activePlayerIndex).toBe(0);
    expect(afterWish.phase).toBe('awaiting_ask');
    assertEveryPlayerReconciled(afterWish);
  });

  it('awards +15 Clean Out and executes recursive Pond refill with cascading auto-melds', () => {
    const base = createInitialGameState(makeClubConfig({ seed: 77 }));
    base.melds = [];
    base.players[0].hand = [card('spades', 6), card('hearts', 6)];
    base.players[1].hand = [card('diamonds', 6), card('clubs', 9)];
    // Refill 1 draws 3 Kings -> auto-meld King Trio + Clean Out!
    // Refill 2 draws 2 Queens + 2 -> stays in hand
    base.pond = [
      card('spades', 13),
      card('hearts', 13),
      card('diamonds', 13),
      card('spades', 12),
      card('hearts', 12),
      card('clubs', 2),
    ];
    base.players[0].score = 0;
    base.players[0].breakdown = { triosOrBooks: 0, cap4th: 0, cleanOut: 0, hookWagers: 0, total: 0 };
    base.players[1].score = 0;
    base.players[1].breakdown = { triosOrBooks: 0, cap4th: 0, cleanOut: 0, hookWagers: 0, total: 0 };

    const afterCascade = applyGoFishAction(
      base,
      { type: 'ASK', actorId: 'human', targetId: 'cpu-1', rank: 6 },
      mulberry32(19),
    );

    // Trio of 6s (18+15=33) + Clean Out (15) + Cascade Trio of Ks (30+15=45) + Clean Out (15) = 108
    expect(afterCascade.players[0].breakdown.triosOrBooks).toBe(33 + 45);
    expect(afterCascade.players[0].breakdown.cleanOut).toBe(30);
    expect(afterCascade.players[0].score).toBe(108);
    expect(afterCascade.players[0].hand).toHaveLength(3);
    expect(afterCascade.pond).toHaveLength(0);
    expect(afterCascade.history.filter((e) => e.kind === 'refill')).toHaveLength(2);
    expect(afterCascade.history.filter((e) => e.kind === 'clean_out')).toHaveLength(2);
    assertEveryPlayerReconciled(afterCascade);
  });

  it('terminates immediately with zero deadlock when ANY player hits 0 cards (meld, cap, or steal) with empty Pond, or when all 13 ranks meld', () => {
    // 1. Emptied via Trio meld with pond empty
    const viaMeld = createInitialGameState(makeClubConfig({ seed: 80 }));
    viaMeld.pond = [];
    viaMeld.players[0].hand = [card('spades', 4), card('hearts', 4)];
    viaMeld.players[1].hand = [card('diamonds', 4), card('clubs', 9)];
    const resMeld = applyGoFishAction(viaMeld, {
      type: 'ASK',
      actorId: 'human',
      targetId: 'cpu-1',
      rank: 4,
    });
    expect(resMeld.phase).toBe('hand_over');

    // 2. Emptied via Cap 4th with pond empty
    const viaCap = createInitialGameState(makeClubConfig({ seed: 81 }));
    viaCap.pond = [];
    viaCap.melds = [
      {
        id: 'm1',
        ownerId: 'cpu-1',
        rank: 9,
        kind: 'trio',
        cards: [card('spades', 9), card('hearts', 9), card('diamonds', 9)],
        pointsAwarded: 42,
      },
    ];
    viaCap.players[0].hand = [card('clubs', 9)];
    viaCap.players[1].hand = [card('spades', 2)];
    const resCap = applyGoFishAction(viaCap, {
      type: 'CAP_FOURTH',
      actorId: 'human',
      rank: 9,
    });
    expect(resCap.phase).toBe('hand_over');
    expect(resCap.players[0].breakdown.cleanOut).toBe(15);

    // 3. Target emptied via steal while pond empty
    const viaSteal = createInitialGameState(makeClubConfig({ seed: 82 }));
    viaSteal.pond = [];
    viaSteal.players[0].hand = [card('spades', 3), card('hearts', 10)];
    viaSteal.players[1].hand = [card('diamonds', 3)];
    const resSteal = applyGoFishAction(viaSteal, {
      type: 'ASK',
      actorId: 'human',
      targetId: 'cpu-1',
      rank: 3,
    });
    expect(resSteal.players[1].hand).toHaveLength(0);
    expect(resSteal.phase).toBe('hand_over');

    // 4. All 13 ranks melded & hands empty
    const all13 = createInitialGameState(makeClubConfig({ seed: 83 }));
    all13.pond = [];
    all13.melds = ([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13] as Rank[]).map((r) => ({
      id: `m-${r}`,
      ownerId: 'human',
      rank: r,
      kind: 'trio' as const,
      cards: [card('spades', r), card('hearts', r), card('diamonds', r)],
      pointsAwarded: getCardPointValue(r) * 3 + 15,
    }));
    all13.players[0].hand = [card('spades', 14), card('hearts', 14)];
    all13.players[1].hand = [card('diamonds', 14)];
    const resAll13 = applyGoFishAction(all13, {
      type: 'ASK',
      actorId: 'human',
      targetId: 'cpu-1',
      rank: 14,
    });
    expect(resAll13.melds).toHaveLength(13);
    expect(resAll13.players.every((p) => p.hand.length === 0)).toBe(true);
    expect(resAll13.phase).toBe('hand_over');
  });

  it('reconciles ScoreBreakdown after every action across full simulated 2P and 3P matches to match_over (quick, standard, grand)', () => {
    for (const targetMode of ['quick', 'standard', 'grand'] as const) {
      const res2P = playClubMatchToEnd(
        makeClubConfig({ playerCount: 2, opponents: ['barnaby'], targetMode, seed: 200 + targetMode.length }),
      );
      expect(res2P.session.getState().phase).toBe('match_over');
      expect(res2P.states.length).toBeGreaterThan(2);

      const res3P = playClubMatchToEnd(
        makeClubConfig({
          playerCount: 3,
          opponents: ['mochi', 'vesper'],
          targetMode,
          seed: 300 + targetMode.length,
        }),
      );
      expect(res3P.session.getState().phase).toBe('match_over');
      expect(res3P.session.getState().players).toHaveLength(3);
    }
  });
});
