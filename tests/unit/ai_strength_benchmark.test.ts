import { describe, it, expect } from 'vitest';
import { createInitialGameState, applyGoFishAction } from '../../src/games/go-fish/rules';
import { chooseCpuAction, createCpuMemory, toCpuPublicView, updateCpuMemory } from '../../src/games/go-fish/ai';
import { mulberry32 } from '../../src/core/rng';
import type { GoFishConfig, DifficultyTier } from '../../src/core/types';

function simMatch(seed: number, diff0: DifficultyTier, diff1: DifficultyTier) {
  const cfg: GoFishConfig = {
    rulePreset: 'club',
    playerCount: 2,
    opponents: ['mochi'],
    difficulty: diff1,
    targetMode: 'standard',
    autoPond: true,
    worldId: 'reef',
    deckId: 'classic_crisp',
    jumboIndex: true,
    seed,
  };
  let state = createInitialGameState(cfg);
  const rng = mulberry32(seed + 99);
  const mems: Record<string, ReturnType<typeof createCpuMemory>> = {
    human: createCpuMemory('human', diff0, 1),
    'cpu-1': createCpuMemory('cpu-1', diff1, 1),
  };
  let steps = 0;
  while (state.phase !== 'hand_over' && state.phase !== 'match_over' && steps < 400) {
    steps += 1;
    const actor = state.players[state.activePlayerIndex];
    const view = toCpuPublicView(state, actor.id);
    mems[actor.id] = updateCpuMemory(mems[actor.id], view, rng);
    const action = chooseCpuAction(view, mems[actor.id], rng);
    state = applyGoFishAction(state, action, rng);
  }
  return { p0: state.players[0].score, p1: state.players[1].score };
}

describe('AI Strength Benchmark', () => {
  it('Club and Master decisively outperform Relaxed over 40 hands', () => {
    let clubWins = 0, masterWins = 0, clubMargin = 0, masterMargin = 0;
    for (let s = 1; s <= 40; s += 1) {
      const r1 = simMatch(1000 + s, 'relaxed', 'club');
      if (r1.p1 > r1.p0) clubWins += 1;
      clubMargin += r1.p1 - r1.p0;
      const r2 = simMatch(2000 + s, 'relaxed', 'master');
      if (r2.p1 > r2.p0) masterWins += 1;
      masterMargin += r2.p1 - r2.p0;
    }
    console.log(`[AI BENCH] Club vs Relaxed: ${clubWins}/40 wins (avg margin ${(clubMargin / 40).toFixed(1)} pts)`);
    console.log(`[AI BENCH] Master vs Relaxed: ${masterWins}/40 wins (avg margin ${(masterMargin / 40).toFixed(1)} pts)`);
    expect(clubWins).toBeGreaterThanOrEqual(24);
    expect(masterWins).toBeGreaterThanOrEqual(25);
  });
});
