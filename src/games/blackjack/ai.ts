import { getRankShortLabel } from '../../core/catalog';
import { mulberry32, type SeededRng } from '../../core/rng';
import type { MascotId, Rank } from '../../core/types';
import type {
  BlackjackRuleSet,
  HumanTimingDecisionSpec,
} from '../BroadcastTelemetryContract';
import {
  computeHumanTimingDecision,
  type HumanTimingBystanderInput,
} from '../BroadcastTelemetryEngine';
import { getPersonalityProfile } from '../personalities';
import {
  snapChipBetAmount,
  type BlackjackLegalActions,
  type BlackjackSplitHandTelemetry,
} from '../PokerBlackjackContract';
import {
  applyBlackjackAction,
  getBlackjackCardValue,
  toBlackjackCpuPublicView,
  type BlackjackAction,
  type BlackjackCpuPublicView,
  type BlackjackReactionMood,
  type BlackjackState,
} from './rules';

export type BlackjackBasicStrategyAction = 'HIT' | 'STAND' | 'DOUBLE' | 'SPLIT' | 'SURRENDER';

export interface BlackjackTablemateDecision {
  action: BlackjackAction;
  basicStrategyAction: BlackjackBasicStrategyAction;
  deviatedForPersonality: boolean;
  label: string;
  reason: string;
  timing: HumanTimingDecisionSpec;
  reactionMood: BlackjackReactionMood;
}

// ============================================================================
// 1. Canonical Multi-Deck Las Vegas Basic Strategy (S17 & H17, DAS & NDAS)
// ============================================================================

function toDealerValue(rank: Rank): number {
  return getBlackjackCardValue(rank); // 2..10 or 11 (Ace)
}

function isActionLegal(
  kind: BlackjackBasicStrategyAction,
  legal: BlackjackLegalActions,
): boolean {
  switch (kind) {
    case 'HIT':
      return legal.canHit;
    case 'STAND':
      return legal.canStand;
    case 'DOUBLE':
      return legal.canDouble;
    case 'SPLIT':
      return legal.canSplit;
    case 'SURRENDER':
      return legal.canSurrender;
  }
}

/**
 * Exact Las Vegas multi-deck (4–8 deck) Basic Strategy chart covering
 * Late Surrender, Pairs (DAS/NDAS), Soft Totals, and Hard Totals for both S17 and H17.
 */
export function computeVegasBasicStrategyAction(
  hand: Pick<
    BlackjackSplitHandTelemetry,
    'cards' | 'total' | 'isSoft' | 'isFromSplit' | 'isSplitAce'
  >,
  dealerUpcardRank: Rank,
  legal: BlackjackLegalActions,
  ruleSet: BlackjackRuleSet,
  allowDoubleAfterSplit: boolean,
): BlackjackBasicStrategyAction {
  const d = toDealerValue(dealerUpcardRank); // 2..10, 11=Ace

  // Split Aces: only Resplit (if legal) or Stand
  if (hand.isSplitAce) {
    if (legal.canSplit) return 'SPLIT';
    return 'STAND';
  }

  // 1. Late Surrender (initial 2-card unsplit hand only)
  if (legal.canSurrender && hand.cards.length === 2 && !hand.isFromSplit && !hand.isSoft) {
    const isSplittablePairOfEights =
      legal.canSplit && hand.cards[0].rank === 8 && hand.cards[1].rank === 8;

    if (ruleSet === 'h17') {
      if (hand.total === 17 && d === 11) return 'SURRENDER';
      if (hand.total === 16 && (d === 9 || d === 10 || d === 11)) {
        // In H17 LS, 8-8 vs Ace always surrenders; under NDAS, 8-8 vs 10 also surrenders (-0.500 > -0.538);
        // unsplittable 8-8 surrenders vs 9/10/A.
        if (!isSplittablePairOfEights || d === 11 || (!allowDoubleAfterSplit && d === 10)) {
          return 'SURRENDER';
        }
      }
      if (hand.total === 15 && (d === 10 || d === 11)) return 'SURRENDER';
    } else {
      // S17 LS: 16 vs 9/10/A (under NDAS, 8-8 vs 10 surrenders: -0.500 beats -0.526 split;
      // under DAS, splittable 8-8 splits; unsplittable 8-8 surrenders), 15 vs 10
      if (hand.total === 16 && (d === 9 || d === 10 || d === 11)) {
        if (!isSplittablePairOfEights || (!allowDoubleAfterSplit && d === 10)) {
          return 'SURRENDER';
        }
      }
      if (hand.total === 15 && d === 10) return 'SURRENDER';
    }
  }

  // 2. Pair Splitting (when legal)
  if (legal.canSplit && hand.cards.length === 2) {
    const pairVal = getBlackjackCardValue(hand.cards[0].rank);
    switch (pairVal) {
      case 11: // A,A
        return 'SPLIT';
      case 10: // 10,10 / J,Q / K,10
        return 'STAND';
      case 9:
        if ((d >= 2 && d <= 6) || d === 8 || d === 9) return 'SPLIT';
        return 'STAND';
      case 8:
        return 'SPLIT';
      case 7:
        if (d >= 2 && d <= 7) return 'SPLIT';
        break;
      case 6:
        if (allowDoubleAfterSplit ? d >= 2 && d <= 6 : d >= 3 && d <= 6) return 'SPLIT';
        break;
      case 5:
        // Never split 5s — treat as Hard 10 below
        break;
      case 4:
        if (allowDoubleAfterSplit && (d === 5 || d === 6)) return 'SPLIT';
        break;
      case 3:
      case 2:
        if (allowDoubleAfterSplit ? d >= 2 && d <= 7 : d >= 4 && d <= 7) return 'SPLIT';
        break;
    }
  }

  // 3. Soft Totals (hand holds an active 11-valued Ace)
  if (hand.isSoft) {
    if (hand.total >= 20) return 'STAND';
    if (hand.total === 19) {
      if (ruleSet === 'h17' && d === 6 && legal.canDouble) return 'DOUBLE';
      return 'STAND';
    }
    if (hand.total === 18) {
      const doubleRange = ruleSet === 'h17' ? d >= 2 && d <= 6 : d >= 3 && d <= 6;
      if (doubleRange) {
        return legal.canDouble ? 'DOUBLE' : 'STAND';
      }
      if (d === 2 || d === 7 || d === 8) return 'STAND';
      return legal.canHit ? 'HIT' : 'STAND';
    }
    if (hand.total === 17) {
      if (d >= 3 && d <= 6 && legal.canDouble) return 'DOUBLE';
      return legal.canHit ? 'HIT' : 'STAND';
    }
    if (hand.total === 15 || hand.total === 16) {
      if (d >= 4 && d <= 6 && legal.canDouble) return 'DOUBLE';
      return legal.canHit ? 'HIT' : 'STAND';
    }
    if (hand.total === 13 || hand.total === 14) {
      if ((d === 5 || d === 6) && legal.canDouble) return 'DOUBLE';
      return legal.canHit ? 'HIT' : 'STAND';
    }
    return legal.canHit ? 'HIT' : 'STAND';
  }

  // 4. Hard Totals
  if (hand.total >= 17) return 'STAND';

  if (hand.total >= 13 && hand.total <= 16) {
    if (d >= 2 && d <= 6) return 'STAND';
    return legal.canHit ? 'HIT' : 'STAND';
  }

  if (hand.total === 12) {
    if (d >= 4 && d <= 6) return 'STAND';
    return legal.canHit ? 'HIT' : 'STAND';
  }

  if (hand.total === 11) {
    if (ruleSet === 'h17') {
      if (legal.canDouble) return 'DOUBLE';
    } else if (d <= 10 && legal.canDouble) {
      return 'DOUBLE';
    }
    return legal.canHit ? 'HIT' : 'STAND';
  }

  if (hand.total === 10) {
    if (d <= 9 && legal.canDouble) return 'DOUBLE';
    return legal.canHit ? 'HIT' : 'STAND';
  }

  if (hand.total === 9) {
    if (d >= 3 && d <= 6 && legal.canDouble) return 'DOUBLE';
    return legal.canHit ? 'HIT' : 'STAND';
  }

  return legal.canHit ? 'HIT' : 'STAND';
}

// ============================================================================
// 2. Public-Only Deterministic Seed & Entropy / Timing Helpers
// ============================================================================

function mixHashString(seed: number, str: string): number {
  let h = seed >>> 0;
  for (let i = 0; i < str.length; i += 1) {
    h = Math.imul(h ^ str.charCodeAt(i), 0x01000193) >>> 0;
  }
  return h;
}

function splitMix32(x: number): number {
  let z = (x + 0x9e3779b9) >>> 0;
  z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
  z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
  return ((z ^ (z >>> 16)) >>> 0) || 1;
}

function hashPublicViewSeed(view: BlackjackCpuPublicView): number {
  let h =
    ((view.handNumber * 0x9e3779b1) ^
      (view.activeHandIndex * 0x85ebca6b) ^
      (view.visibleFaceUpCardsCount * 0xc2b2ae35)) >>>
    0;
  h = mixHashString(h, view.seatId);
  h = mixHashString(h, view.mascotId);
  if (view.dealerUpcard) {
    h = mixHashString(h, view.dealerUpcard.id);
  }
  if (view.activeHand) {
    h = Math.imul(h ^ (view.activeHand.total * 17 + view.activeHand.cards.length * 7), 0xc2b2ae35) >>> 0;
    for (const card of view.activeHand.cards) {
      h = mixHashString(h, card.id);
    }
  }
  return splitMix32(h);
}

function estimateBlackjackDecisionEntropy(
  hand: BlackjackSplitHandTelemetry,
  dealerUpcardRank: Rank,
  chosen: BlackjackBasicStrategyAction,
  legal: BlackjackLegalActions,
): { entropy: number; isForcedOrTrivial: boolean; isMonsterHand: boolean } {
  const d = toDealerValue(dealerUpcardRank);

  if (hand.isSplitAce && !legal.canSplit) {
    return { entropy: 0.08, isForcedOrTrivial: true, isMonsterHand: hand.total >= 20 };
  }
  if (!hand.isSoft && hand.total >= 19) {
    return { entropy: 0.10, isForcedOrTrivial: true, isMonsterHand: true };
  }
  if (!hand.isSoft && hand.total <= 8) {
    return { entropy: 0.12, isForcedOrTrivial: true, isMonsterHand: false };
  }
  if (hand.isSoft && hand.total >= 20) {
    return { entropy: 0.10, isForcedOrTrivial: true, isMonsterHand: true };
  }

  // High-tension casino spots
  if (chosen === 'SURRENDER') {
    return { entropy: 0.86, isForcedOrTrivial: false, isMonsterHand: false };
  }
  if (chosen === 'DOUBLE' || chosen === 'SPLIT') {
    return { entropy: 0.78, isForcedOrTrivial: false, isMonsterHand: hand.total === 11 };
  }
  if (!hand.isSoft && (hand.total === 15 || hand.total === 16) && d >= 7) {
    return { entropy: 0.84, isForcedOrTrivial: false, isMonsterHand: false };
  }
  if (!hand.isSoft && hand.total === 12 && (d === 2 || d === 3 || d === 4)) {
    return { entropy: 0.64, isForcedOrTrivial: false, isMonsterHand: false };
  }
  if (hand.isSoft && hand.total === 18) {
    return { entropy: 0.68, isForcedOrTrivial: false, isMonsterHand: false };
  }

  return { entropy: 0.42, isForcedOrTrivial: false, isMonsterHand: hand.total === 18 };
}

function computeDecisionMood(
  hand: BlackjackSplitHandTelemetry,
  dealerUpcardRank: Rank,
  chosen: BlackjackBasicStrategyAction,
  mascotId: MascotId,
): BlackjackReactionMood {
  const d = toDealerValue(dealerUpcardRank);
  const isSlick = mascotId === 'vesper' || mascotId === 'peacock' || mascotId === 'chameleon';

  if (chosen === 'SURRENDER') return 'groan';
  if (chosen === 'DOUBLE' || chosen === 'SPLIT') return isSlick ? 'smug' : 'cheer';
  if (hand.total >= 20) return isSlick ? 'smug' : 'cheer';
  if (!hand.isSoft && hand.total >= 12 && hand.total <= 16 && d >= 7) return 'sweat';
  return 'neutral';
}

function formatDecisionLabel(
  chosen: BlackjackBasicStrategyAction,
  hand: BlackjackSplitHandTelemetry,
): string {
  switch (chosen) {
    case 'HIT':
      return 'Hit';
    case 'STAND':
      return `Stand ${hand.total}`;
    case 'DOUBLE':
      return 'Double Down';
    case 'SPLIT':
      return `Split ${getRankShortLabel(hand.cards[0].rank)}s`;
    case 'SURRENDER':
      return 'Surrender';
  }
}

// ============================================================================
// 3. Fair Zero-Peeking Tablemate Action Selector
// ============================================================================

/**
 * Selects a legal Blackjack action strictly from `BlackjackCpuPublicView` (ZERO peeking at
 * dealer hole card or shoe order), blending canonical Vegas Basic Strategy with each mascot's
 * `blackjackGreed` & `difficulty`, plus `computeHumanTimingDecision` cadence.
 */
export function chooseBlackjackTablemateAction(
  view: BlackjackCpuPublicView,
  rng?: SeededRng,
): BlackjackTablemateDecision {
  const hand = view.activeHand;
  const upcard = view.dealerUpcard;
  if (!hand || !upcard) {
    throw new Error(
      `Cannot choose Blackjack tablemate action for ${view.seatId}: missing active hand or dealer upcard`,
    );
  }

  const localRng = rng ?? mulberry32(hashPublicViewSeed(view));
  const profile = getPersonalityProfile(view.mascotId);
  const greed = profile?.blackjackGreed ?? 0.5;
  const d = toDealerValue(upcard.rank);

  const basic = computeVegasBasicStrategyAction(
    hand,
    upcard.rank,
    view.legalActions,
    view.ruleSet,
    view.allowDoubleAfterSplit,
  );

  let chosen: BlackjackBasicStrategyAction = basic;
  let reason = `Vegas ${view.ruleSet.toUpperCase()} Basic Strategy vs Dealer ${getRankShortLabel(upcard.rank)}`;

  // Personality modulation on genuine borderline casino spots (Master stays pure Vegas Basic Strategy)
  if (view.difficulty !== 'master' && !hand.isSplitAce) {
    const devScale = view.difficulty === 'relaxed' ? 1.0 : 0.52;
    const roll = localRng.next();

    if (greed >= 0.72) {
      // Greedy / Showboat gamblers (Gus 0.86, Jinx 0.92, Beau 0.80):
      const aggProb = (greed - 0.55) * devScale;
      const isPairOfEights =
        hand.cards.length === 2 && hand.cards[0].rank === 8 && hand.cards[1].rank === 8;
      if (basic === 'SURRENDER' && roll < aggProb + 0.25) {
        if (!hand.isSoft && hand.total >= 17 && view.legalActions.canStand) {
          chosen = 'STAND';
          reason = `${view.myName} refuses to surrender and stands pat on ${hand.total}`;
        } else if (isPairOfEights && view.legalActions.canSplit) {
          chosen = 'SPLIT';
          reason = `${view.myName} refuses to surrender and splits 8s`;
        } else if (view.legalActions.canHit) {
          chosen = 'HIT';
          reason = `${view.myName} refuses to surrender and fights the draw`;
        }
      } else if (
        !hand.isSoft &&
        hand.total === 9 &&
        d === 2 &&
        basic !== 'DOUBLE' &&
        view.legalActions.canDouble &&
        roll < aggProb
      ) {
        chosen = 'DOUBLE';
        reason = `${view.myName} presses an aggressive double on 9 vs 2`;
      } else if (
        hand.isSoft &&
        (hand.total === 17 || hand.total === 18) &&
        d === 2 &&
        basic !== 'DOUBLE' &&
        view.legalActions.canDouble &&
        roll < aggProb
      ) {
        chosen = 'DOUBLE';
        reason = `${view.myName} showboats a soft double against Dealer 2`;
      } else if (
        !hand.isSoft &&
        hand.total === 11 &&
        d === 11 &&
        view.ruleSet === 's17' &&
        basic !== 'DOUBLE' &&
        view.legalActions.canDouble &&
        roll < aggProb
      ) {
        chosen = 'DOUBLE';
        reason = `${view.myName} doubles 11 into an Ace on pure grit`;
      } else if (
        !hand.isSoft &&
        hand.total === 12 &&
        d === 4 &&
        basic !== 'SPLIT' &&
        view.legalActions.canHit &&
        roll < aggProb * 0.7
      ) {
        chosen = 'HIT';
        reason = `${view.myName} takes a gut-feel hit on 12 vs 4`;
      }
    } else if (greed <= 0.42) {
      // Ultra-cautious / tight rocks (Shelldon 0.16, Hector 0.38, Hank 0.42):
      const cautProb = (0.55 - greed) * devScale;
      if (
        !hand.isSoft &&
        hand.total === 16 &&
        (d === 7 || d === 8) &&
        basic !== 'SPLIT' &&
        view.legalActions.canStand &&
        roll < cautProb * 0.85
      ) {
        chosen = 'STAND';
        reason = `${view.myName} plays tight and refuses to bust 16`;
      } else if (
        !hand.isSoft &&
        hand.total === 15 &&
        d === 9 &&
        view.legalActions.canSurrender &&
        roll < cautProb
      ) {
        chosen = 'SURRENDER';
        reason = `${view.myName} protects the stack with an early bailout`;
      } else if (
        basic === 'DOUBLE' &&
        ((hand.isSoft && hand.total === 18 && d === 3) || (!hand.isSoft && hand.total === 9 && d === 3)) &&
        roll < cautProb
      ) {
        chosen = hand.isSoft && hand.total === 18 ? 'STAND' : 'HIT';
        reason = `${view.myName} skips a borderline double to protect chips`;
      } else if (
        !hand.isSoft &&
        hand.total === 12 &&
        (d === 2 || d === 3) &&
        basic !== 'SPLIT' &&
        view.legalActions.canStand &&
        roll < cautProb * 0.65
      ) {
        chosen = 'STAND';
        reason = `${view.myName} stands cautiously on 12 vs ${d}`;
      }
    }
  }

  // Final hard legality guard
  if (!isActionLegal(chosen, view.legalActions)) {
    if (isActionLegal(basic, view.legalActions)) {
      chosen = basic;
    } else if (view.legalActions.canStand) {
      chosen = 'STAND';
    } else if (view.legalActions.canHit) {
      chosen = 'HIT';
    } else {
      chosen = 'STAND';
    }
  }

  const deviatedForPersonality = chosen !== basic;
  const { entropy, isForcedOrTrivial, isMonsterHand } = estimateBlackjackDecisionEntropy(
    hand,
    upcard.rank,
    chosen,
    view.legalActions,
  );

  const bystanders: HumanTimingBystanderInput[] = view.tableSeats
    .filter((s) => !s.isHuman && s.seatId !== view.seatId && s.mascotId !== undefined)
    .map((s) => ({
      seatId: s.seatId,
      mascotId: s.mascotId!,
      role: 'table',
    }));

  const timing = computeHumanTimingDecision({
    mascotId: view.mascotId,
    difficulty: view.difficulty,
    decisionEntropy: entropy,
    pacePreset: view.pacePreset,
    isForcedOrTrivial,
    isMonsterHand,
    isBluff: false,
    rngSeed: hashPublicViewSeed(view),
    bystanders,
    dramaticContext: chosen === 'DOUBLE' || chosen === 'SPLIT' ? 'big_pot' : 'routine',
  });

  const action: BlackjackAction = { type: chosen, actorId: view.seatId };
  const label = formatDecisionLabel(chosen, hand);
  const reactionMood = computeDecisionMood(hand, upcard.rank, chosen, view.mascotId);

  return {
    action,
    basicStrategyAction: basic,
    deviatedForPersonality,
    label,
    reason,
    timing,
    reactionMood,
  };
}

/**
 * Fair zero-peeking insurance / even-money selector for AI tablemates.
 * Authentic Vegas Pit Rule: Even Money is offered ONLY on 3:2 tables (strictly forbidden on 6:5).
 * Master Basic Strategy always declines Insurance & Even Money; cautious non-master mascots
 * may take Even Money on 3:2 Natural 21.
 */
export function chooseBlackjackTablemateInsurance(
  view: BlackjackCpuPublicView,
  rng?: SeededRng,
): BlackjackAction {
  const localRng = rng ?? mulberry32(hashPublicViewSeed(view));
  const profile = getPersonalityProfile(view.mascotId);
  const greed = profile?.blackjackGreed ?? 0.5;

  if (view.payoutRatio === '3:2' && view.legalActions.canTakeEvenMoney) {
    if (view.difficulty !== 'master' && greed <= 0.35 && localRng.next() < 0.7) {
      return { type: 'TAKE_EVEN_MONEY', actorId: view.seatId };
    }
  }

  return { type: 'DECLINE_INSURANCE', actorId: view.seatId };
}

/**
 * Computes a personality-modulated casino chip bet snapped cleanly to $1/$5/$25/$100/$500.
 */
export function chooseBlackjackTablemateBet(
  mascotId: MascotId,
  bankrollChips: number,
  minBet: number,
  maxBet: number,
  defaultBet = 10,
  rng?: SeededRng,
): number {
  if (!Number.isFinite(bankrollChips) || !Number.isFinite(minBet)) return 0;
  const lo = Math.max(1, Math.floor(minBet));
  const wholeBankroll = Math.floor(bankrollChips);
  if (wholeBankroll < lo) return 0;
  const profile = getPersonalityProfile(mascotId);
  const greed = profile?.blackjackGreed ?? 0.5;
  const jitter = rng ? (rng.next() - 0.5) * 0.35 : 0;
  const safeMaxBet = Number.isFinite(maxBet) ? Math.floor(maxBet) : wholeBankroll;
  const ceiling = Math.min(Math.max(lo, safeMaxBet), wholeBankroll);
  const safeDefaultBet = Number.isFinite(defaultBet) ? defaultBet : lo;
  const raw = Math.max(
    lo,
    Math.min(ceiling, Math.round(safeDefaultBet * (0.75 + greed * 1.15 + jitter))),
  );
  return snapChipBetAmount(raw, lo, ceiling);
}

// ============================================================================
// 4. Orchestration Helpers for Step-by-Step or Full Tablemate Waves
// ============================================================================

/**
 * Executes a single zero-peeking AI tablemate action when `state.phase === 'tablemate_turn'`.
 * Returns `null` if it is not currently a tablemate's turn.
 */
export function stepBlackjackTablemate(
  state: BlackjackState,
): { state: BlackjackState; decision: BlackjackTablemateDecision } | null {
  if (state.phase !== 'tablemate_turn' || !state.activeActorId) {
    return null;
  }
  const view = toBlackjackCpuPublicView(state, state.activeActorId);
  const decision = chooseBlackjackTablemateAction(view);
  const nextState = applyBlackjackAction(state, decision.action);
  return { state: nextState, decision };
}

/**
 * Resolves zero-peeking Insurance / Even Money decisions for all eligible AI tablemates
 * during `phase === 'insurance_offer'` BEFORE the human responds to the Dealer Ace peek.
 */
export function resolveTablemateInsuranceOffers(
  state: BlackjackState,
): { state: BlackjackState; actions: BlackjackAction[] } {
  if (state.phase !== 'insurance_offer') {
    return { state, actions: [] };
  }
  let current = state;
  const actions: BlackjackAction[] = [];

  for (const tm of state.tablemates) {
    if (current.phase !== 'insurance_offer') break;
    const liveSeat = current.tablemates.find((t) => t.seatId === tm.seatId);
    if (
      !liveSeat ||
      !liveSeat.hands[0] ||
      liveSeat.hands[0].settled ||
      liveSeat.insuranceBetChips > 0 ||
      liveSeat.insuranceDeclined
    ) {
      continue;
    }
    const view = toBlackjackCpuPublicView(current, tm.seatId);
    if (!view.legalActions.canTakeInsurance && !view.legalActions.canTakeEvenMoney) {
      continue;
    }
    const action = chooseBlackjackTablemateInsurance(view);
    current = applyBlackjackAction(current, action);
    actions.push(action);
  }

  return { state: current, actions };
}

/**
 * Runs all consecutive AI tablemate actions until `phase` leaves `'tablemate_turn'`,
 * with an explicit step ceiling preventing any possibility of infinite loops.
 */
export function resolveAllBlackjackTablemates(
  state: BlackjackState,
  maxSteps = 128,
): { state: BlackjackState; decisions: BlackjackTablemateDecision[] } {
  let current = state;
  const decisions: BlackjackTablemateDecision[] = [];
  let steps = 0;

  while (current.phase === 'tablemate_turn' && steps < maxSteps) {
    const stepped = stepBlackjackTablemate(current);
    if (!stepped) break;
    current = stepped.state;
    decisions.push(stepped.decision);
    steps += 1;
  }

  if (current.phase === 'tablemate_turn') {
    throw new Error(`Blackjack tablemate wave exceeded safety cap (${maxSteps} steps)`);
  }

  return { state: current, decisions };
}
