import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../../src/core/rng';
import type { Card, GameState, GoFishConfig, Rank } from '../../src/core/types';
import {
  GoFishSession,
  applyGoFishAction,
  assertScoreReconciliation,
  createInitialGameState,
  getCapableRanks,
  getClassicTargetBooks,
} from '../../src/games/go-fish';

function makeClassicConfig(overrides: Partial<GoFishConfig> = {}): GoFishConfig {
  return {
    rulePreset: 'classic',
    playerCount: 2,
    opponents: ['barnaby'],
    difficulty: 'club',
    targetMode: 'quick',
    autoPond: true,
    worldId: 'catcafe',
    deckId: 'classic_crisp',
    jumboIndex: true,
    seed: 401,
    ...overrides,
  };
}

function card(suit: Card['suit'], rank: Rank): Card {
  return { id: `${suit}-${rank}`, suit, rank };
}

function playClassicMatchToEnd(config: GoFishConfig, maxSteps = 5000): GameState {
  const session = new GoFishSession(config, 'ClassicTester');
  const rng = mulberry32((config.seed ?? 1) ^ 0x13572468);
  let steps = 0;

  while (session.getState().phase !== 'match_over' && steps < maxSteps) {
    steps += 1;
    const state = session.getState();
    assertScoreReconciliation(state.players);
    expect(state.activeTell).toBeUndefined();
    for (const m of state.melds) {
      expect(m.kind).toBe('book');
      expect(m.cards).toHaveLength(4);
    }
    for (const p of state.players) {
      expect(p.breakdown.cap4th).toBe(0);
      expect(p.breakdown.cleanOut).toBe(0);
      expect(p.breakdown.hookWagers).toBe(0);
    }

    if (state.phase === 'hand_over') {
      session.startNextHand();
      continue;
    }

    if (session.isHumanTurn()) {
      const human = state.players[0];
      const targetId = session.getDefaultTargetId();
      expect(targetId).toBeDefined();
      const rank = human.hand[rng.nextInt(human.hand.length)].rank;
      session.ask(targetId!, rank, false);
    } else if (session.isCpuTurn()) {
      session.stepCpuTurn();
    } else {
      throw new Error(`Classic stall in phase=${state.phase}`);
    }
  }

  expect(session.getState().phase).toBe('match_over');
  return session.getState();
}

describe('Go Fish — Classic Traditional Rules', () => {
  it('melds ONLY 4-card Books and leaves 3-of-a-kind in hand', () => {
    const state = createInitialGameState(makeClassicConfig({ seed: 505 }));
    state.melds = [];
    state.players[0].hand = [card('spades', 9), card('hearts', 9)];
    state.players[1].hand = [card('diamonds', 9), card('clubs', 9), card('spades', 2)];
    state.players[0].meldsCount = 0;
    state.players[0].score = 0;
    state.players[0].breakdown = { triosOrBooks: 0, cap4th: 0, cleanOut: 0, hookWagers: 0, total: 0 };

    // Steal 2 cards -> 4 of a kind -> Book!
    const after4 = applyGoFishAction(state, {
      type: 'ASK',
      actorId: 'human',
      targetId: 'cpu-1',
      rank: 9,
    });
    expect(after4.melds).toHaveLength(1);
    expect(after4.melds[0].kind).toBe('book');
    expect(after4.melds[0].cards).toHaveLength(4);
    expect(after4.players[0].meldsCount).toBe(1);
    expect(after4.players[0].breakdown.cleanOut).toBe(0);
    expect(after4.players[0].breakdown.triosOrBooks).toBe(1);
    expect(after4.players[0].score).toBe(1);
    assertScoreReconciliation(after4.players);

    // 3 of a kind must NOT meld
    const state3 = createInitialGameState(makeClassicConfig({ seed: 506 }));
    state3.melds = [];
    state3.players[0].hand = [card('spades', 7), card('hearts', 7)];
    state3.players[1].hand = [card('diamonds', 7), card('clubs', 4)];
    const after3 = applyGoFishAction(state3, {
      type: 'ASK',
      actorId: 'human',
      targetId: 'cpu-1',
      rank: 7,
    });
    expect(after3.melds).toHaveLength(0);
    expect(after3.players[0].hand.filter((c) => c.rank === 7)).toHaveLength(3);
  });

  it('disables Cap 4th, Clean Out, Call the Hook, and Rack Tells completely', () => {
    const state = createInitialGameState(makeClassicConfig({ seed: 510 }));
    state.players[0].hand = [card('spades', 6), card('hearts', 6), card('diamonds', 6)];
    state.players[1].hand = [card('clubs', 2), card('diamonds', 3)];
    state.pond = [card('spades', 4)];

    expect(getCapableRanks(state, 'human')).toEqual([]);
    expect(() =>
      applyGoFishAction(state, { type: 'CAP_FOURTH', actorId: 'human', rank: 6 }),
    ).toThrow();

    // Passing callHook: true in Classic has zero wager effect on miss
    const afterMiss = applyGoFishAction(
      state,
      { type: 'ASK', actorId: 'human', targetId: 'cpu-1', rank: 6, callHook: true },
      mulberry32(99),
    );
    expect(afterMiss.players[0].breakdown.hookWagers).toBe(0);
    expect(afterMiss.players[1].breakdown.hookWagers).toBe(0);
    expect(afterMiss.activeTell).toBeUndefined();
  });

  it('grants Fished the Wish extra turn in Classic Traditional', () => {
    const state = createInitialGameState(makeClassicConfig({ seed: 520 }));
    state.players[0].hand = [card('spades', 11), card('hearts', 5)];
    state.players[1].hand = [card('diamonds', 3)];
    state.pond = [card('clubs', 11), card('spades', 8)];

    const afterWish = applyGoFishAction(
      state,
      { type: 'ASK', actorId: 'human', targetId: 'cpu-1', rank: 11 },
      mulberry32(15),
    );
    expect(afterWish.pendingWishBonus).toBe(true);
    expect(afterWish.history.some((e) => e.kind === 'fished_wish' && e.rank === 11)).toBe(true);
    expect(afterWish.activePlayerIndex).toBe(0);
    expect(afterWish.phase).toBe('awaiting_ask');
  });

  it('triggers sudden-death tiebreak hand in quick mode when tied after Hand 1, and hits 15/25 Book targets cleanly', () => {
    expect(getClassicTargetBooks('quick')).toBe(1);
    expect(getClassicTargetBooks('standard')).toBe(15);
    expect(getClassicTargetBooks('grand')).toBe(25);

    // Force tie after Hand 1 in quick mode -> must enter hand_over, NOT match_over
    const tiedState = createInitialGameState(makeClassicConfig({ targetMode: 'quick', seed: 530 }));
    tiedState.pond = [];
    tiedState.players[0].meldsCount = 6;
    tiedState.players[0].score = 6;
    tiedState.players[0].breakdown = { triosOrBooks: 6, cap4th: 0, cleanOut: 0, hookWagers: 0, total: 6 };
    tiedState.players[1].meldsCount = 7;
    tiedState.players[1].score = 7;
    tiedState.players[1].breakdown = { triosOrBooks: 7, cap4th: 0, cleanOut: 0, hookWagers: 0, total: 7 };
    tiedState.players[0].hand = [card('spades', 14), card('hearts', 14), card('diamonds', 14)];
    tiedState.players[1].hand = [card('clubs', 14)];

    const resTied = applyGoFishAction(tiedState, {
      type: 'ASK',
      actorId: 'human',
      targetId: 'cpu-1',
      rank: 14,
    });
    expect(resTied.players[0].meldsCount).toBe(7);
    expect(resTied.players[1].meldsCount).toBe(7);
    expect(resTied.phase).toBe('hand_over');

    // Full end-to-end Classic matches for quick (2P), standard (15 Books, 3P), grand (25 Books, 2P)
    const quickEnd = playClassicMatchToEnd(makeClassicConfig({ targetMode: 'quick', seed: 601 }));
    expect(quickEnd.handNumber).toBeGreaterThanOrEqual(1);

    const standardEnd = playClassicMatchToEnd(
      makeClassicConfig({
        playerCount: 3,
        opponents: ['mochi', 'pip'],
        targetMode: 'standard',
        seed: 602,
      }),
    );
    expect(Math.max(...standardEnd.players.map((p) => p.meldsCount))).toBeGreaterThanOrEqual(15);

    const grandEnd = playClassicMatchToEnd(makeClassicConfig({ targetMode: 'grand', seed: 603 }));
    expect(Math.max(...grandEnd.players.map((p) => p.meldsCount))).toBeGreaterThanOrEqual(25);
  });
});
