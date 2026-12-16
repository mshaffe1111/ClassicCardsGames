import type { SeededRng } from '../../core/rng';
import {
  choosePokerCpuDecision,
  toPokerCpuPublicView,
  type PokerCpuDecision,
  type PokerCpuDecisionOptions,
} from './ai';
import { applyPokerAction, type PokerState } from './rules';

export * from './rules';
export * from './ai';

/**
 * Executes one fair, zero-peeking CPU decision for the currently active seat.
 * Returns the updated immutable `PokerState` alongside the chosen `PokerCpuDecision`.
 */
export function stepPokerCpuTurn(
  state: PokerState,
  rng?: SeededRng,
  options?: PokerCpuDecisionOptions,
): { state: PokerState; decision: PokerCpuDecision } {
  if (state.phase !== 'betting' || state.activeSeatIndex === null) {
    throw new Error(`stepPokerCpuTurn called outside active betting turn (phase=${state.phase}).`);
  }
  const view = toPokerCpuPublicView(state, state.activeSeatIndex);
  const decision = choosePokerCpuDecision(view, rng, options);
  const next = applyPokerAction(state, decision.action, {
    timing: decision.timing,
    intent: {
      wasBluffIntent: decision.intent.wasBluffIntent,
      wasSlowplayIntent: decision.intent.wasSlowplayIntent,
      wasHeroCall: decision.intent.wasHeroCall,
    },
  });
  return { state: next, decision };
}

/**
 * Steps through any remaining `all_in_runout` streets cleanly to showdown settlement.
 */
export function stepPokerRunoutToShowdown(state: PokerState): PokerState {
  let cur = state;
  let guard = 0;
  while (cur.phase === 'all_in_runout' && guard < 5) {
    cur = applyPokerAction(cur, { type: 'ADVANCE_RUNOUT' });
    guard += 1;
  }
  return cur;
}
