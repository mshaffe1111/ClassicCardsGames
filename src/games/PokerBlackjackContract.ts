import type { Card, MascotId, SeatCompass6Max } from '../core/types';
import type {
  BlackjackDealerBustResult,
  BlackjackRuleSet,
  HumanTimingDecisionSpec,
  PokerHandCategory,
  PokerPotOddsAndOutsResult,
} from './BroadcastTelemetryContract';

/**
 * Pure zero-DOM canonical contract for 6-Max No-Limit Texas Hold'em & Casino Blackjack.
 * Structurally aligns 1:1 with `PokerBlackjackVisualState` in `src/scene/DirectorVisualContract.ts`
 * and `CHIP_DENOMINATIONS` in `src/scene/props/PokerBlackjackPropsRig.ts` with ZERO Three.js / DOM imports.
 */

export const POKER_CHIP_DENOMINATIONS = [1, 5, 25, 100, 500] as const;
export type PokerChipDenomination = (typeof POKER_CHIP_DENOMINATIONS)[number];

/** Canonical 6-Max seat layout mapping matching `TableRegistry.ts` & `PokerBlackjackPropsRig.ts`. */
export const POKER_SEAT_COMPASS_6MAX: Readonly<
  Record<2 | 3 | 4 | 5 | 6, readonly SeatCompass6Max[]>
> = {
  2: ['south', 'north'],
  3: ['south', 'west_near', 'east_near'],
  4: ['south', 'west_near', 'north', 'east_near'],
  5: ['south', 'west_near', 'west_far', 'east_far', 'east_near'],
  6: ['south', 'west_near', 'west_far', 'north', 'east_far', 'east_near'],
};

export function resolveSeatCompass6Max(
  seatIndex: number,
  playerCount: 2 | 3 | 4 | 5 | 6,
): SeatCompass6Max {
  const layout = POKER_SEAT_COMPASS_6MAX[playerCount];
  if (seatIndex <= 0) return 'south';
  return layout[Math.min(seatIndex, layout.length - 1)] ?? 'north';
}

/**
 * Snaps a physical chip-stack drag amount cleanly to casino denominations ($1/$5/$25/$100/$500),
 * bounded strictly within [minBet, maxBet] and snapping cleanly to exact all-in when at/near maxBet.
 */
export function snapChipBetAmount(
  rawChips: number,
  minBet: number,
  maxBet: number,
): number {
  const lo = Math.max(0, Math.floor(Number.isFinite(minBet) ? minBet : 0));
  const hi = Math.max(lo, Math.floor(Number.isFinite(maxBet) ? maxBet : lo));
  if (!Number.isFinite(rawChips) || rawChips <= lo) return lo;
  if (rawChips >= hi) return hi;

  let step: PokerChipDenomination = 1;
  if (rawChips >= 1500) step = 500;
  else if (rawChips >= 400) step = 100;
  else if (rawChips >= 100) step = 25;
  else if (rawChips >= 20) step = 5;

  const snapped = Math.round(rawChips / step) * step;
  if (hi - snapped <= Math.floor(step * 0.5)) return hi;
  return Math.max(lo, Math.min(hi, snapped));
}

// ---------------------------------------------------------------------------
// Scene-Bridge Visual State (1:1 structural match to DirectorVisualContract.ts)
// ---------------------------------------------------------------------------

export interface BlackjackShoeSceneState {
  totalCards: number;
  remainingCards: number;
  cutCardDepthCards: number;
  dealerPeekingHoleCard: boolean;
}

export interface BlackjackSplitHandSceneState {
  handIndex: number; // 0..3
  betChips: number;
  cards: Card[];
  doubleDownCardId?: string;
  isActive?: boolean;
}

export interface PokerBlackjackSceneVisualBridge {
  mode: 'inactive' | 'poker' | 'blackjack';
  dealerSeat?: SeatCompass6Max;
  smallBlindSeat?: SeatCompass6Max;
  bigBlindSeat?: SeatCompass6Max;
  pokerPotChips?: number;
  pokerSidePots?: number[];
  seatBetChips?: Partial<Record<SeatCompass6Max, number>>;
  seatStackChips?: Partial<Record<SeatCompass6Max, number>>;
  communityCards?: Card[];
  pokerHoleCards?: Array<Card & { faceUp?: boolean }>;
  holeCardSqueeze?: Record<string, number>;
  blackjackShoe?: BlackjackShoeSceneState;
  blackjackDealerCards?: Array<{ card: Card; faceUp: boolean }>;
  blackjackSplitHands?: BlackjackSplitHandSceneState[];
  blackjackInsuranceActive?: boolean;
}

// ---------------------------------------------------------------------------
// 1. 6-Max No-Limit Texas Hold'em Broadcast & Gameplay Contracts
// ---------------------------------------------------------------------------

export type PokerStreet = 'preflop' | 'flop' | 'turn' | 'river' | 'showdown';

/** Maps 1:1 to stop-motion animal action keyframes & 3D chip toss/sweep choreography. */
export type PokerActionBeatKind =
  | 'cup_peek'
  | 'felt_double_tap_check'
  | 'chip_push_bet'
  | 'messy_splash_call'
  | 'all_in_shove'
  | 'two_card_muck'
  | 'showdown_table';

export interface PokerSidePotSpec {
  potIndex: number;
  label: string; // 'Main Pot', 'Side Pot 1', ...
  amount: number;
  eligibleSeatIds: string[];
  winnerSeatIds?: string[];
  oddChipSeatId?: string;
}

/**
 * Strictly honest TV All-In Runout telemetry:
 * MUST be `null` unless >= 2 non-folded players are locked into an all-in runout
 * (at most 1 non-folded player has chips behind) and hole cards are tabled!
 * Zero hidden-card odds leaks mid-hand!
 */
export interface PokerAllInRunoutTelemetry {
  street: 'preflop' | 'flop' | 'turn' | 'river';
  exact: boolean;
  boardsEvaluated: number;
  seatEquities: Record<string, number>; // 0..100 equityPct per tabled seat
  seatOuts: Record<string, Card[]>;     // live outs per tabled seat
  seatCategories: Record<string, string>;
}

export type PokerBluffConfessionKind =
  | 'river_bluff'
  | 'hero_call'
  | 'cooler'
  | 'slowplay_trap';

export interface PokerBluffConfession {
  seatId: string;
  mascotId: MascotId;
  actorName: string;
  street: PokerStreet;
  kind: PokerBluffConfessionKind;
  fooledHuman: boolean;
  line: string;
}

export interface PokerShowdownSeatRanking {
  seatId: string;
  name: string;
  holeCards: [Card, Card];
  category: PokerHandCategory;
  categoryLabel: string;
  score: number;
  wonChips: number;
  netChips: number;
}

export interface PokerXRayCurvePoint {
  step: number;
  street: PokerStreet;
  humanEquityPct: number;
  potChips: number;
  label: string;
  isTurningPoint?: boolean;
}

export interface PokerPostHandXRaySummary {
  handNumber: number;
  totalPotChips: number;
  boardCards: Card[];
  sidePots: PokerSidePotSpec[];
  winnerSeatIds: string[];
  revealedHoleCards: Record<string, [Card, Card]>;
  showdownRankings: PokerShowdownSeatRanking[];
  winProbCurve: PokerXRayCurvePoint[];
  turningPoint: {
    step: number;
    street: PokerStreet;
    actorId: string;
    headline: string;
    subline: string;
    swingPct: number;
  };
  bluffConfessions: PokerBluffConfession[];
}

export interface PokerBroadcastBeat {
  seq: number;
  handNumber: number;
  street: PokerStreet;
  actorId: string;
  actorName: string;
  actorCompass: SeatCompass6Max;
  mascotId?: MascotId;
  actionBeat: PokerActionBeatKind;
  amountChips?: number;
  potAfterChips: number;
  timing?: HumanTimingDecisionSpec;
  headline: string;
}

export interface PokerHeroGestureContract {
  heroSqueezeProgress: number; // 0..1 corner peel amount on South face-down hole cards
  canCheck: boolean;
  canFold: boolean;
  toCallChips: number;
  minRaiseToChips: number;
  maxRaiseToChips: number;
  canRaise: boolean; // false when action was NOT reopened by a short all-in!
  suggestedRaiseChips: readonly number[]; // snapped casino presets (min, 1/2 pot, pot, all-in)
}

export interface PokerBroadcastSnapshot {
  handNumber: number;
  street: PokerStreet;
  potChips: number;
  sidePots: PokerSidePotSpec[];
  activeSeatId: string | null;
  activeSeatCompass: SeatCompass6Max | null;
  lastBeat: PokerBroadcastBeat | null;
  /** Populated ONLY when all-in runout is active & hole cards are tabled; strictly null mid-hand! */
  allInRunout: PokerAllInRunoutTelemetry | null;
  /** Hero's live public pot-odds & draw-outs model (strictly uses ONLY hero's own hole cards + public board!). */
  heroPotOdds: PokerPotOddsAndOutsResult | null;
  heroGesture: PokerHeroGestureContract;
  postHandXRay: PokerPostHandXRaySummary | null;
  sceneVisual: PokerBlackjackSceneVisualBridge;
}

// ---------------------------------------------------------------------------
// 2. Casino Blackjack Broadcast & Gameplay Contracts
// ---------------------------------------------------------------------------

export type BlackjackDealerPeekBeat =
  | 'none'
  | 'peeking_ace'
  | 'peeking_ten'
  | 'dealer_blackjack_reveal'
  | 'safe_continue';

export type BlackjackHandStatus =
  | 'active'
  | 'stood'
  | 'doubled'
  | 'busted'
  | 'blackjack'
  | 'surrendered'
  | 'resolved';

export type BlackjackHandOutcome =
  | 'blackjack'
  | 'win'
  | 'lose'
  | 'push'
  | 'bust'
  | 'surrender';

export type BlackjackPayoutRatio = '3:2' | '6:5';

export interface BlackjackSplitHandTelemetry {
  handIndex: 0 | 1 | 2 | 3;
  betChips: number;
  cards: Card[];
  total: number;
  isSoft: boolean;
  isNaturalBlackjack: boolean;
  isFromSplit: boolean;
  isSplitAce: boolean;
  doubleDownCardId?: string;
  status: BlackjackHandStatus;
  outcome?: BlackjackHandOutcome;
  /** Net chip delta on this hand (e.g. +15 on $10 3:2 BJ, +10 win, 0 push, -10 lose, -5 surrender). */
  netPayoutChips?: number;
}

export interface BlackjackShoeTelemetry extends BlackjackShoeSceneState {
  deckCount: 1 | 2 | 6 | 8;
  discardTrayCount: number;
  penetrationPct: number;
  cutCardReached: boolean;
  shuffleRequiredAfterHand: boolean;
}

export interface BlackjackTablemateSeatTelemetry {
  seatId: string;
  name: string;
  mascotId: MascotId;
  compass: SeatCompass6Max;
  bankrollChips: number;
  hands: BlackjackSplitHandTelemetry[];
  lastActionLabel?: string;
  reactionMood?: 'cheer' | 'groan' | 'sweat' | 'smug' | 'neutral';
}

export interface BlackjackLegalActions {
  canHit: boolean;
  canStand: boolean;
  canDouble: boolean;
  canSplit: boolean;
  canSurrender: boolean;
  canTakeInsurance: boolean;
  canTakeEvenMoney: boolean;
  insuranceCostChips: number;
}

export interface BlackjackBroadcastSnapshot {
  handNumber: number;
  ruleSet: BlackjackRuleSet;
  payoutRatio: BlackjackPayoutRatio;
  dealerPeekBeat: BlackjackDealerPeekBeat;
  dealerUpcard: Card | null;
  dealerHoleRevealed: boolean;
  dealerTotal: number | null; // null while hole card is hidden; exact total once revealed!
  dealerIsSoft: boolean;
  activeSplitIndex: 0 | 1 | 2 | 3;
  humanBankrollChips: number;
  humanHands: BlackjackSplitHandTelemetry[];
  tablemates: BlackjackTablemateSeatTelemetry[];
  shoe: BlackjackShoeTelemetry;
  dealerBustOdds: BlackjackDealerBustResult | null;
  legalActions: BlackjackLegalActions;
  insuranceBetChips: number;
  headline: string;
  detail: string;
  sceneVisual: PokerBlackjackSceneVisualBridge;
}
