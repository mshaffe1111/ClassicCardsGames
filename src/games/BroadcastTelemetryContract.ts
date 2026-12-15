import type { Card, GameId, MascotId, Rank, Suit } from '../core/types';
import type { DirectorGameplayBeat, SeatCompass } from './adapter';

/**
 * Canonical Mobile-First Broadcast Presentation Contract (Phase 0).
 *
 * Pure zero-DOM contract consumed by `src/presentation/**`, `src/main.ts`, and `src/games/**`.
 * Defines all mobile ergonomics thresholds, copy length budgets (ZERO ellipsis truncation),
 * timing ceilings, telemetry payloads, Poker/Blackjack math results, and the sequencer seam.
 */

// ---------------------------------------------------------------------------
// Locked Canonical Mobile Constants
// ---------------------------------------------------------------------------

/** Hold duration (ms) to trigger temporary overhead Table-Cam peek on touch devices. */
export const TABLE_CAM_HOLD_THRESHOLD_MS = 220;

/** Normalized peel/squeeze progress [0..1] required to commit a War card flip. */
export const WAR_PEEL_COMMIT_THRESHOLD = 0.70;

/** Upward/outward pull distance (px) required to pluck a blind card in Old Maid. */
export const OLD_MAID_PULL_PLUCK_PX = 36;

/** Press-and-hold duration (ms) to splay a pile or trick stack for inspection. */
export const PILE_SPLAY_HOLD_MS = 180;

/** Safe horizontal inset (px) from viewport edges to avoid OS back-gesture collisions. */
export const EDGE_SWIPE_SAFE_INSET_PX = 22;

/** Maximum characters for active mobile table banter slips (zero ellipsis). */
export const MOBILE_ACTIVE_BANTER_MAX_CHARS = 52;

/** Maximum characters for mobile broadcast chyron badge text (zero ellipsis). */
export const CHYRON_BADGE_MAX_CHARS = 14;

/** Maximum characters for mobile broadcast chyron detail text (zero ellipsis). */
export const CHYRON_DETAIL_MAX_CHARS = 28;

/** Maximum characters for ephemeral felt ghost slip labels (zero ellipsis). */
export const GHOST_SLIP_LABEL_MAX_CHARS = 22;

/** Canonical lifetime (ms) for ephemeral felt ghost slips. */
export const GHOST_SLIP_TTL_MS = 1400;

/** Maximum characters for post-hand turning-point headline (zero ellipsis). */
export const TURNING_POINT_HEADLINE_MAX_CHARS = 36;

/** Maximum characters for post-hand turning-point subline (zero ellipsis). */
export const TURNING_POINT_SUBLINE_MAX_CHARS = 52;

/** Hard ceiling (ms) for 5 consecutive routine AI actions in 6-Max under Broadcast pace. */
export const SIX_MAX_ROUTINE_WAVE_CEILING_MS = 3500;

/** Pace multipliers for Snappy, Broadcast, and Cinema broadcast presentation speeds. */
export const BROADCAST_PACE_MULTIPLIERS = {
  snappy: 0.60,
  broadcast: 1.00,
  cinema: 1.35,
} as const;

// ---------------------------------------------------------------------------
// Core Broadcast Modes, Phases & Priorities
// ---------------------------------------------------------------------------

export type BroadcastPacePreset = 'snappy' | 'broadcast' | 'cinema';

export type BroadcastOddsMode = 'broadcast' | 'analyst' | 'pure_felt';

export type DirectorBeatPhase = 'pre_reveal' | 'resolve' | 'post_reveal';

export type BroadcastPriorityTier = 'P0' | 'P1' | 'P2';

export type BroadcastChyronTone = 'gold' | 'crimson' | 'emerald' | 'slate';

export interface MobileBroadcastChyron {
  id: string;
  priority: BroadcastPriorityTier;
  /** Strictly <= CHYRON_BADGE_MAX_CHARS (14), zero ellipsis. */
  badge: string;
  /** Strictly <= CHYRON_DETAIL_MAX_CHARS (28), zero ellipsis. */
  detail?: string;
  tone: BroadcastChyronTone;
  ttlMs: number;
  analystOnly?: boolean;
}

// ---------------------------------------------------------------------------
// Omniscient Post-Hand Turning-Point Replay Telemetry
// ---------------------------------------------------------------------------

export interface PostHandTurningPoint {
  seq: number;
  /** Strictly <= TURNING_POINT_HEADLINE_MAX_CHARS (36), zero ellipsis. */
  headline: string;
  /** Strictly <= TURNING_POINT_SUBLINE_MAX_CHARS (52), zero ellipsis. */
  subline: string;
  actorId: string;
  victimId?: string;
  spotlightCards: Card[];
  /** Magnitude of win-probability swing at the turning point (0..100). */
  swingPct: number;
}

export interface PostHandTurnTableSnapshot {
  humanHand: Card[];
  rivalHands: Record<string, Card[]>;
  discardTop?: Card | null;
  meldsBySeat?: Record<string, Card[][]>;
}

export interface PostHandMeldGroups {
  melds: Card[][];
  deadwood: Card[];
  layoffs?: Card[];
}

export interface PostHandWinProbPoint {
  step: number;
  /** Bounded 0..100 human win probability at this step. */
  humanWinPct: number;
  isTurningPoint?: boolean;
  label?: string;
  /** Optional omniscient per-turn table snapshot so X-Ray scrubbing genuinely rewinds hands & felt. */
  tableSnapshot?: PostHandTurnTableSnapshot;
}

export interface PostHandBluffConfession {
  mascotId: MascotId;
  actorName: string;
  turn: number;
  line: string;
}

export interface PostHandBroadcastSummary {
  gameId: GameId;
  handNumber: number;
  turningPoint: PostHandTurningPoint;
  winProbCurve: PostHandWinProbPoint[];
  revealedHands: Record<string, Card[]>;
  /** Optional meld-grouped showdown hands (e.g. Gin Rummy melds, deadwood & layoffs per seat). */
  meldGroupsBySeat?: Record<string, PostHandMeldGroups>;
  bluffConfessions: PostHandBluffConfession[];
}

// ---------------------------------------------------------------------------
// Per-Game Tactile Broadcast Beat Payloads
// ---------------------------------------------------------------------------

export interface WarSpoilsRevealState {
  winnerId: string;
  winnerName: string;
  winnerCompass: 'south' | 'north';
  spoilsCount: number;
  burnedCardsRevealed: Card[];
  capturedRoyals: Card[];
  stolenFromLoserRoyals: Card[];
  warDepth: number;
}

export type FeltGhostSlipKind =
  | 'gin_upcard_take'
  | 'gin_stock_draw'
  | 'gofish_handover'
  | 'gofish_pond_refill'
  | 'oldmaid_pair_flash'
  | 'hearts_trick_win'
  | 'crazy_eights_draw';

/** Secret-draw ghost slip kinds whose visibleCards MUST always be stripped to []. */
export const SECRET_GHOST_SLIP_KINDS: readonly FeltGhostSlipKind[] = [
  'gin_stock_draw',
  'gofish_pond_refill',
  'crazy_eights_draw',
] as const;

export interface FeltGhostSlipSpec {
  id: string;
  kind: FeltGhostSlipKind;
  actorId: string;
  fromSeat: SeatCompass | 'pond' | 'discard';
  toSeat: SeatCompass | 'table';
  visibleCards: Card[];
  faceDownCount: number;
  /** Strictly <= GHOST_SLIP_LABEL_MAX_CHARS (22), zero ellipsis. */
  label: string;
  ttlMs: number;
  createdAtMs?: number;
  expiresAtMs?: number;
}

export interface GoFishHandoverBeat {
  askerId: string;
  askerName: string;
  targetId: string;
  targetName: string;
  rank: Rank;
  cards: Card[];
  staggerMs: number;
  wasHookArmed: boolean;
  caughtOnTheLine: boolean;
}

export interface GinShowdownSequence {
  knockerId: string;
  knockerName: string;
  defenderId: string;
  defenderName: string;
  outcome: 'gin' | 'big_gin' | 'knock_win' | 'undercut';
  knockerMelds: Card[][];
  knockerDeadwood: Card[];
  knockerDwPts: number;
  defenderMelds: Card[][];
  defenderLayoffs: Array<{ card: Card; targetMeldIndex: number }>;
  defenderRemainingDeadwood: Card[];
  defenderFinalDwPts: number;
  netPointsAwarded: number;
}

export interface LastCompletedTrick {
  trickNumber: number;
  leaderId: string;
  winnerId: string;
  winnerName: string;
  winnerCompass: SeatCompass;
  hasQueenOfSpades: boolean;
  hasJackOfDiamonds: boolean;
  pointsInTrick: number;
  cards: Array<{
    seatId: string;
    playerName: string;
    compass: SeatCompass;
    card: Card;
    isWinner: boolean;
  }>;
}

export type BystanderReactionExpr =
  | 'glint'
  | 'smug_win'
  | 'shock_jolt'
  | 'busted_groan'
  | 'suspicious_squint'
  | 'ear_perk'
  | 'shell_retract';

export interface BystanderReactionSpec {
  seatId: string;
  mascotId: MascotId;
  expr: BystanderReactionExpr;
  delayMs: number;
  durationMs: number;
}

export interface HumanTimingDecisionSpec {
  tier: 'snap' | 'consider' | 'dramatic';
  decisionEntropy: number;
  thinkMs: number;
  overlapTailMs: number;
  /** True when a Hollywood-capable rival adds a theatrical pause; never discloses monster vs bluff. */
  isHollywooding: boolean;
  fidgetCardCount: number;
  falsePull: boolean;
  bystanderReactions: BystanderReactionSpec[];
  leaseMs: number;
  pacePreset: BroadcastPacePreset;
}

export interface OldMaidHoverTensionSpec {
  donorId: string;
  slotIndex: number;
  slotNormX: number;
  intensity: number;
  isScrubbing: boolean;
  commitPullPx: number;
}

export interface CrazyEightsStockRecycleBeat {
  recycledCount: number;
  keptTopCardId: string;
  newStockCount: number;
}

// ---------------------------------------------------------------------------
// Day-1 Poker & Blackjack Exact Math Contracts
// ---------------------------------------------------------------------------

export type PokerHandCategory =
  | 'high_card'
  | 'one_pair'
  | 'two_pair'
  | 'three_of_a_kind'
  | 'straight'
  | 'flush'
  | 'full_house'
  | 'four_of_a_kind'
  | 'straight_flush';

export type PokerDrawOutKind =
  | 'flush'
  | 'straight'
  | 'full_house_or_quads'
  | 'set_or_trips'
  | 'two_pair'
  | 'pair_or_overcards';

export interface PokerDrawOutCategory {
  kind: PokerDrawOutKind;
  label: string;
  cards: Card[];
}

export interface PokerPotOddsAndOutsResult {
  street: 'preflop' | 'flop' | 'turn' | 'river';
  currentCategory: PokerHandCategory;
  currentCategoryLabel: string;
  potChips: number;
  toCallChips: number;
  potOddsPct: number;
  potOddsRatioLabel: string;
  unseenCardCount: number;
  totalOuts: number;
  outCards: Card[];
  categories: PokerDrawOutCategory[];
  turnHitPct: number;
  riverHitPct: number;
  flopToRiverPct: number;
  isProfitableCall: boolean;
}

export interface PokerAllInEquitySeatResult {
  seatId: string;
  holeCards: [Card, Card];
  currentCategory: PokerHandCategory;
  currentCategoryLabel: string;
  winPct: number;
  tiePct: number;
  equityPct: number;
  isFavorite: boolean;
  isDrawingDead: boolean;
  outsCards: Card[];
}

export interface PokerAllInEquityResult {
  street: 'preflop' | 'flop' | 'turn' | 'river';
  exact: boolean;
  boardsEvaluated: number;
  seats: PokerAllInEquitySeatResult[];
}

export type BlackjackRuleSet = 's17' | 'h17';

export interface BlackjackDealerBustResult {
  dealerUpcardRank: Rank;
  ruleSet: BlackjackRuleSet;
  bustPct: number;
  bustPctAfterNoBlackjack: number;
  natural21RiskPct: number;
  shoePenetrationPct: number;
  cardsUntilCutCard: number;
  isNearShuffle: boolean;
}

// ---------------------------------------------------------------------------
// Presentation Sequencer Seam Interface
// ---------------------------------------------------------------------------

export type PresentationOrientation = 'portrait' | 'landscape';

export interface IPresentationSequencer {
  enqueueBeat(beat: DirectorGameplayBeat): void;
  requestWatchdogLease(ownerId: string, leaseMs: number, reason?: string): string;
  heartbeatLease(leaseToken: string, extendMs?: number): boolean;
  releaseWatchdogLease(leaseToken: string): void;
  setPacePreset(preset: BroadcastPacePreset): void;
  setOddsMode(mode: BroadcastOddsMode): void;
  onVisibilityChange(isVisible: boolean): void;
  onOrientationChange(orientation: PresentationOrientation): void;
  skipActiveDwell(): boolean;
  getActiveChyron(): MobileBroadcastChyron | null;
  getPostHandSummary(): PostHandBroadcastSummary | null;
}

// Helper type alias for convenience when referencing Suit in contracts
export type PublicVoidSuitsMap = Record<string, Suit[]>;
