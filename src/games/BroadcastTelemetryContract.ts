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

/** Canonical physical settle beat (ms) after Human lays a card before the next AI begins thinking (Normal ~620ms). */
export const POST_HUMAN_LAYDOWN_SETTLE_MS = 620;

/** Minimum card flight floor (ms) even when the player taps to hasten an AI turn. */
export const TAP_TO_HASTEN_FLIGHT_FLOOR_MS = 260;

/** Canonical face-up spoils reveal fan duration (ms) on Classic War resolution before sweeping. */
export const WAR_SPOILS_REVEAL_DURATION_MS = 1550;

/** Pace multipliers for Fast/Snappy (0.55×), Normal/Broadcast (1.00×), and Relaxed/Cinema (1.35×). */
export const BROADCAST_PACE_MULTIPLIERS = {
  snappy: 0.55,
  broadcast: 1.00,
  cinema: 1.35,
} as const;

// ---------------------------------------------------------------------------
// Core Broadcast Modes, Phases & Priorities
// ---------------------------------------------------------------------------

export type BroadcastPacePreset = 'snappy' | 'broadcast' | 'cinema';

/** Human-friendly 3-step pace profile aliases ('fast' = snappy, 'normal' = broadcast, 'relaxed' = cinema). */
export type BroadcastPaceProfile = 'fast' | 'normal' | 'relaxed';

export type BroadcastPaceInput = BroadcastPacePreset | BroadcastPaceProfile;

export function normalizeBroadcastPacePreset(
  pace: BroadcastPaceInput | undefined,
): BroadcastPacePreset {
  if (pace === 'fast' || pace === 'snappy') return 'snappy';
  if (pace === 'relaxed' || pace === 'cinema') return 'cinema';
  return 'broadcast';
}

export function toBroadcastPaceProfile(
  pace: BroadcastPaceInput | undefined,
): BroadcastPaceProfile {
  const norm = normalizeBroadcastPacePreset(pace);
  if (norm === 'snappy') return 'fast';
  if (norm === 'cinema') return 'relaxed';
  return 'normal';
}

export type RivalThinkingPhase = 'idle' | 'scanning_hand' | 'considering_card' | 'committing';

/** Signature per-animal physical thinking gesture (100% public-only — never leaks hidden cards/bluffs!). */
export type RivalThinkingGestureKind =
  | 'quick_tap'
  | 'slow_scan'
  | 'decoy_slide'
  | 'nervous_shuffle'
  | 'confident_poise';

export interface BystanderWatchTarget {
  seatId: string;
  eventKind: 'card_landed' | 'speaking' | 'human_turn';
}

/** Session-persistent rivalry story arc emitted when table drama escalates across turns/hands. */
export type TableRivalryArcKind =
  | 'war_hot_streak'
  | 'war_double_war'
  | 'war_lead_flip'
  | 'hearts_repeat_queen'
  | 'hearts_queen_stalking'
  | 'hearts_moon_broken'
  | 'hearts_jack_snag'
  | 'old_maid_tell_read'
  | 'old_maid_final_standoff'
  | 'go_fish_grudge_steal'
  | 'go_fish_cap_steal'
  | 'go_fish_caught_on_line'
  | 'go_fish_hook_busted'
  | 'crazy_draw_stack'
  | 'gin_undercut'
  | 'gin_clean_sweep'
  | 'gin_discard_snatch'
  | 'poker_three_bet_war'
  | 'poker_bluff_feud'
  | 'poker_chip_leader_bounty'
  | 'poker_all_in_clash'
  | 'blackjack_hot_streak'
  | 'blackjack_dealer_bust_streak'
  | 'blackjack_split_surge';

export interface TableRivalryArc {
  kind: TableRivalryArcKind;
  actorId: string;
  targetId?: string;
  count: number;
  /** Concise <= 40 char zero-ellipsis label for TV ticker/commentary. */
  label: string;
}

/** Maximum characters for session rivalry arc labels (zero ellipsis). */
export const RIVALRY_ARC_LABEL_MAX_CHARS = 40;

// ---------------------------------------------------------------------------
// Cards-Are-The-Star Micro-Victories, War Choreography & Table Camaraderie
// ---------------------------------------------------------------------------

export type WarChoreographyStage = 'laying_stakes' | 'champion_flip' | 'spoils_reveal';

export interface WarChoreographyState {
  stage: WarChoreographyStage;
  burnTotal: number;
  humanBurnCards: Card[];
  cpuBurnCards: Card[];
  winnerId?: string;
  capturedCards?: Card[];
  highlightRoyals?: Card[];
  revealDurationMs?: number;
  /** Nesting depth of the active/resolved War (1 = War, 2+ = Double/Triple War!). */
  warDepth?: number;
  /** Total cards contested in this War pot. */
  potTotal?: number;
  /** True when nested War depth >= 2 (Double War escalation!). */
  isDoubleWar?: boolean;
}

export type MicroVictoryBeat =
  | {
      id: string;
      kind: 'go_fish_book';
      winnerId: string;
      rank: Rank;
      cards: Card[];
      durationMs: number;
    }
  | {
      id: string;
      kind: 'old_maid_pair';
      winnerId: string;
      pairRank?: Rank;
      cards: Card[];
      durationMs: number;
    }
  | {
      id: string;
      kind: 'hearts_qspade' | 'hearts_broken';
      actorId: string;
      victimId?: string;
      cards: Card[];
      durationMs: number;
    }
  | {
      id: string;
      kind: 'gin_meld_formed';
      actorId: string;
      cards: Card[];
      meldKind: 'set' | 'run';
      durationMs: number;
    }
  | {
      id: string;
      kind: 'wild_eight_slam';
      actorId: string;
      targetSeatId?: string;
      declaredSuit: Suit;
      card: Card;
      durationMs: number;
    }
  | {
      id: string;
      kind: 'war_royal_clash' | 'war_near_miss';
      winnerId: string;
      actorId: string;
      humanCard: Card;
      cpuCard: Card;
      streakCount?: number;
      durationMs: number;
    };

export type CamaraderieEmotion = 'smug' | 'shock' | 'amused' | 'wince' | 'cheer';

export interface CamaraderieReaction {
  seatId: string;
  emotion: CamaraderieEmotion;
  lookAtSeatId?: string;
  lookAtFelt?: boolean;
  durationMs: number;
}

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

export interface PostHandWarClashSnapshot {
  /** Player's opposing face-up clash card for this turn. */
  humanCard: Card;
  /** Rival's opposing face-up clash card for this turn. */
  cpuCard: Card;
  /** Winner ID of this duel/war ('human' | rivalId), or undefined during an active War tie. */
  winnerId?: string;
  /** True when this step entered or resolved a War tie-breaker. */
  wasWar: boolean;
  /** Nesting depth of War tie (0 = standard duel, 1 = single War, 2+ = multi-War). */
  warDepth: number;
  /** Burned / staked War cards contested in the pot on this step. */
  burnedCards: Array<{ ownerId: string; card: Card; faceUp: boolean }>;
  /** Total cards contested in this duel/war pot. */
  potSize: number;
  /** Exact round number (e.g. 1..26 in Blitz-26). */
  roundNumber: number;
}

export interface PostHandTurnTableSnapshot {
  humanHand: Card[];
  rivalHands: Record<string, Card[]>;
  discardTop?: Card | null;
  meldsBySeat?: Record<string, Card[][]>;
  /** Exact per-seat deadwood cards at showdown (strictly excluding laid-off cards). */
  deadwoodBySeat?: Record<string, Card[]>;
  /** Card IDs laid off by the defender onto the knocker's melds (Gin Rummy showdown). */
  layoffCardIds?: string[];
  /** Exact per-turn player total stack/deck count (e.g. Classic War / Blitz-26 left deck count). */
  humanCount?: number;
  /** Exact per-turn primary rival total stack/deck count (e.g. Classic War / Blitz-26 rival deck count). */
  rivalCount?: number;
  /** Per-seat total stack/deck counts at this turn (`human`, `cpu-1`, ...). */
  stackCountsBySeat?: Record<string, number>;
  /** Full War duel/tie state on this turn: BOTH opposing clash cards + any War burn spoils. */
  warClash?: PostHandWarClashSnapshot;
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

export type ShowdownCallbackKind =
  | 'hearts_queen_trap'
  | 'hearts_moon_drama'
  | 'war_royal_spoils'
  | 'gin_undercut'
  | 'gin_clean_sweep'
  | 'old_maid_bluff_trap'
  | 'old_maid_razor_dodge'
  | 'go_fish_hook_swing'
  | 'go_fish_cap_steal'
  | 'crazy_eights_wild_trap'
  | 'crazy_eights_draw2_stack'
  | 'poker_bluff_catch'
  | 'poker_all_in_sweat'
  | 'poker_cooler_clash'
  | 'blackjack_natural_21'
  | 'blackjack_dealer_bust'
  | 'blackjack_double_sweep'
  | 'session_streak_payback';

export interface PostHandShowdownCallback {
  speakerId: string;
  speakerName: string;
  speakerMascot: MascotId;
  kind: ShowdownCallbackKind;
  /** Strictly <= 52 chars, single-line, zero ellipsis — references THAT hand's specific turning point. */
  text: string;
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
  /** Optional session-memory turning-point rival callback referencing the exact defining play of this hand. */
  showdownCallback?: PostHandShowdownCallback;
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
  /** Human-friendly pace alias ('fast' | 'normal' | 'relaxed'). */
  paceProfile?: BroadcastPaceProfile;
  /** Phase boundaries inside `thinkMs` (0–45% scanning_hand, 45–85% considering_card, 85–100% committing). */
  thinkingPhaseSchedule?: {
    scanningHandEndMs: number;
    consideringCardEndMs: number;
    committingStartMs: number;
  };
  /** Recommended physical settle beat (350–480ms) after Human lays a card before next AI starts thinking. */
  postHumanSettleMs?: number;
  /** Signature per-animal physical thinking gesture derived strictly from public state & personality. */
  thinkingGestureKind?: RivalThinkingGestureKind;
}

export type OldMaidHoverTellKind = 'honest_nervous' | 'bluff_decoy' | 'calm';

export interface OldMaidHoverTensionSpec {
  donorId: string;
  slotIndex: number;
  slotNormX: number;
  intensity: number;
  isScrubbing: boolean;
  commitPullPx: number;
  /** True iff the hovered slot currently holds the lone unpairable Queen (internal telemetry — never branch visible UI directly on this!). */
  isActualQueenSlot?: boolean;
  /** Fair per-turn tell trigger honoring personality tellEmitProb & bluffChance across all hand sizes 2..13+. */
  shouldTriggerTell?: boolean;
  /** Categorization of this hover beat ('honest_nervous' | 'bluff_decoy' | 'calm'); both triggered kinds share identical intensity! */
  tellKind?: OldMaidHoverTellKind;
  /** Display name of hovered donor seat for live TELL READ chyrons. */
  donorName?: string;
  /** Bespoke species-voiced physical tell caption when `shouldTriggerTell` fires (honest OR bluff — zero cheat leak!). */
  caption?: string;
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
