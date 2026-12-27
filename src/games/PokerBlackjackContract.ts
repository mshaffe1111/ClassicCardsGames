import type { Card, MascotId, PokerStareDownTellType, SeatCompass6Max } from '../core/types';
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
  /** Monotonic shoe index (`1, 2, 3...`), incremented on every between-hand reshuffle. */
  shoeNumber?: number;
}

export type RivalHandPose = 'classic_fan' | 'poker_cup' | 'table_rest';

export type BlackjackTablemateCompass =
  | 'west'
  | 'east'
  | 'west_near'
  | 'east_near'
  | 'west_far'
  | 'east_far';

export interface BlackjackSplitHandSceneState {
  handIndex: number; // 0..3
  betChips: number;
  cards: Card[];
  doubleDownCardId?: string;
  isActive?: boolean;
}

/** Stage 3 P0 #2: Face-up felt hand payload for West/East Blackjack tablemates (1:1 compatible with `DirectorVisualContract.BlackjackTablemateHandVisual`). */
export interface BlackjackTablemateSingleHandSceneState {
  handIndex: number;
  cards: Card[];
  betChips: number;
  total: number;
  isSoft: boolean;
  status: BlackjackHandStatus;
  isActive: boolean;
  doubleDownCardId?: string;
}

export interface BlackjackTablemateHandSceneState {
  seatId: string;
  name: string;
  mascotId: MascotId;
  compass: BlackjackTablemateCompass;
  /** Active/primary felt cards face-up for direct 3D felt rendering (`BlackjackTablemateHandVisual.cards`). */
  cards: Array<Card & { faceUp?: boolean }>;
  totalLabel?: string;
  status?: string;
  /** Stage 10 additive: active total wagered chips on this tablemate's felt box(es). */
  betChips?: number;
  bankrollChips: number;
  isActive: boolean;
  hands: BlackjackTablemateSingleHandSceneState[];
}

export interface PokerBlackjackPayoutVisualEvent {
  seq: number;
  handIndex?: number;
  amount?: number;
  isBlackjack3To2?: boolean;
  seat?: SeatCompass6Max;
  ratio?: '3:2' | '6:5' | '1:1' | 'push' | 'loss';
  netChips?: number;
}

export interface PokerStareDownSceneState {
  targetSeatId?: string;
  targetCompass?: SeatCompass6Max;
  mascotId?: MascotId;
  tellType: PokerStareDownTellType;
  durationMs?: number;
}

export interface RiverSweatSceneState {
  card: Card;
  faceUp: boolean;
  squeezeProgress: number;
}

export interface BlackjackDoubleSqueezeSceneState {
  handIndex: number;
  cardId: string;
  progress01: number;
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
  /** Mid-hand live Best-5 card IDs across Hero hole cards + community board for subtle gold rim cue. */
  liveBestFiveCardIds?: string[];
  /** Exact 5 winning card IDs at Hold'em Showdown (+18mm gold lift + non-winner dim). */
  winningFiveCardIds?: string[];
  /** Surviving rivals' 2 hole cards physically flipped face-up right in front of their 6-Max seats at Showdown / All-In Runout. */
  revealedRivalHoleCards?: Partial<Record<SeatCompass6Max, Array<Card & { faceUp?: boolean }>>>;
  /** Folded/mucked rival seats whose 2 face-down cards flick into the center muck bay. */
  muckedRivalSeats?: SeatCompass6Max[];
  /** Winning seat key at Hold'em Showdown (drives curved 3D clay pot sweep across the baize). */
  potWinnerSeat?: SeatCompass6Max | null;
  /** Active All-In seats (triggers dramatic multi-column cascading clay chip splash). */
  pokerAllInSeats?: SeatCompass6Max[];
  /** Interactive 3D "Sweat the River" peel card during All-In runout. */
  riverSweatCard?: RiverSweatSceneState | null;
  /** 1-Tap Rabbit Hunt un-dealt Turn/River ethereal ghost-flip cards after an early fold. */
  rabbitHuntCards?: Card[];
  /** Casino Royale Stare-Down physical rival tell performance cue. */
  pokerStareDown?: PokerStareDownSceneState | null;
  /** Venue Table Heat tier (0=Cool, 1=Warm, 2=Hot, 3=Molten). */
  tableHeatTier?: 0 | 1 | 2 | 3;
  blackjackShoe?: BlackjackShoeSceneState;
  blackjackDealerCards?: Array<{ card: Card; faceUp: boolean }>;
  /** Stage 3 P0 #2: Explicit North Dealer hand pose (`'table_rest'` or `'dealing'`) so dealer NEVER grips invisible air! */
  dealerHandPose?: RivalHandPose;
  blackjackSplitHands?: BlackjackSplitHandSceneState[];
  /** Stage 3 P0 #2: ALL West/East Blackjack tablemates' face-up felt cards rendered directly beside their bet chips! */
  blackjackTablemateHands?: BlackjackTablemateHandSceneState[];
  /** Interactive sideways 90-deg Blackjack Double-Down face-down peel state. */
  blackjackDoubleSqueeze?: BlackjackDoubleSqueezeSceneState | null;
  blackjackInsuranceActive?: boolean;
  /** Monotonic Blackjack payout event driving physical 3D Dealer-to-Player chip cascades. */
  blackjackPayoutEvent?: PokerBlackjackPayoutVisualEvent | null;
  /** Stage 10 monotonic sequence counter for Blackjack Push chip tap-backs. */
  blackjackPushSeq?: number;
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
