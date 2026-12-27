import type {
  ActiveBossChallengeSpec,
  Card,
  GameId,
  MascotId,
  Rank,
  RivalEmotionalReactionId,
  RivalEmotionalReactionSpec,
  SeatCompass6Max,
  Suit,
} from '../core/types';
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

/** Canonical lifetime (ms) for ephemeral felt ghost slips (Stage 3: 2.5x calmer TV read window). */
export const GHOST_SLIP_TTL_MS = 2400;

/** Maximum characters for post-hand turning-point headline (zero ellipsis). */
export const TURNING_POINT_HEADLINE_MAX_CHARS = 36;

/** Maximum characters for post-hand turning-point subline (zero ellipsis). */
export const TURNING_POINT_SUBLINE_MAX_CHARS = 52;

/**
 * Pre-action thinking (`thinkMs`) overlapped-wave ceiling (ms) for 5 consecutive routine AI
 * decisions in 6-Max under Stage 3 Broadcast pace (Beat 1/2 anticipation only — post-action
 * comprehension dwell Beat 4 is governed separately by `BROADCAST_TURN_COMPREHENSION_MIN_MS = 1650..2400ms`).
 */
export const SIX_MAX_ROUTINE_WAVE_CEILING_MS = 9500;

/** Canonical physical settle beat (ms) after Human lays a card before the next AI begins thinking (Broadcast 1.00×). */
export const POST_HUMAN_LAYDOWN_SETTLE_MS = 1250;

/** Minimum card flight floor (ms) even when the player taps to hasten an AI turn. */
export const TAP_TO_HASTEN_FLIGHT_FLOOR_MS = 260;

/** Canonical face-up spoils reveal fan duration (ms) on Classic War resolution before sweeping. */
export const WAR_SPOILS_REVEAL_DURATION_MS = 2250;

/** Pace multipliers for Fast/Snappy (0.42× opt-in), Normal/Broadcast (1.00× default), and Relaxed/Cinema (1.35×). */
export const BROADCAST_PACE_MULTIPLIERS = {
  snappy: 0.42,
  broadcast: 1.00,
  cinema: 1.35,
} as const;

/**
 * Stage 3 4-Beat TV Acting Rhythm pace multipliers (`Broadcast [Default]` 1.00×, `Relaxed` 1.25×, `Fast` 0.42× opt-in).
 * Applied to Beat 2 pre-action think pauses and Beat 4 post-action holds across all 8 games.
 */
export const TABLE_PACE_MULTIPLIERS = {
  fast: 0.42,
  broadcast: 1.00,
  relaxed: 1.30,
} as const;

/** Human-readable Table Pace setting exposed in UI (defaults to `'broadcast'`). */
export type TablePaceSetting = 'relaxed' | 'broadcast' | 'fast';

export const DEFAULT_TABLE_PACE: TablePaceSetting = 'broadcast';

export function getTablePaceMultiplier(
  pace: TablePaceSetting | BroadcastPacePreset | BroadcastPaceProfile | undefined | null,
): number {
  const norm = normalizeTablePace(pace);
  return TABLE_PACE_MULTIPLIERS[norm];
}

/** Goldilocks human think pause bounds at Broadcast (1.00×) pace (ms — Clubhouse Games / PokerStars UX benchmark): `520–880ms` routine, `780–1,150ms` medium, `1,100–1,550ms` tank decisions. */
export const PRE_ACTION_THINK_ROUTINE_MIN_MS = 520;
export const PRE_ACTION_THINK_ROUTINE_MAX_MS = 880;
export const PRE_ACTION_THINK_MEDIUM_MIN_MS = 780;
export const PRE_ACTION_THINK_MEDIUM_MAX_MS = 1150;
export const PRE_ACTION_THINK_TANK_MIN_MS = 1100;
export const PRE_ACTION_THINK_TANK_MAX_MS = 1550;

/** Stage 4/6 hard character cap for crisp zero-word-salad Action Statement headlines. */
export const ACTION_STATEMENT_MAX_CHARS = 38;

/** Stage 6 Sticky Stage minimum calm hold window (ms) between voluntary angle shifts. */
export const STICKY_STAGE_MIN_HOLD_MS = 6500;

/** Beat 4 crisp post-action read/reaction stillness bounds at Broadcast (1.00×) pace (ms — 3.5–4 w/s human reading speed). */
export const POST_ACTION_HOLD_MIN_MS = 950;
export const POST_ACTION_HOLD_MAX_MS = 1350;

/** Minimum post-action hold (ms) on crisp routine Fold / Check / Stand actions at Broadcast (1.00×) pace (Stage 9 Asymmetric Tempo: 720–850ms). */
export const PASSIVE_ACTION_HOLD_MIN_MS = 720;

/** Hard ceiling for brief `wide_rare` cold-open establishing cuts so Broadcast stays >= 95% Up-Close Multi-Cam / Above-Table + PiP (`<= 5%` wide, `0%` mid-hand). */
export const WIDE_RARE_MAX_HOLD_MS = 750;

/** Goldilocks comprehension dwell floor (ms) after each rival action under default Broadcast pace (`950–1,350ms`). */
export const BROADCAST_TURN_COMPREHENSION_MIN_MS = 950;
export const BROADCAST_TURN_COMPREHENSION_MAX_MS = 1350;

/** Minimum per-card reveal/hit dwell (ms) for Casino Blackjack Dealer hole-flip and draws under Broadcast pace. */
export const BLACKJACK_DEALER_CARD_STEP_MS = 980;

/** Minimum CPU-to-CPU Go Fish Beat-2 dwell (ms) under Broadcast pace so Asker -> Target 2-beat exchanges complete cleanly in ~2.5s total. */
export const GO_FISH_CPU_ASK_DWELL_MS = 1020;

/** Minimum per-rival step dwell (ms) while player is spectating (folded Hold'em or cleared Old Maid). */
export const SPECTATOR_TURN_BEAT_MS = 1050;

export function normalizeTablePace(
  pace: TablePaceSetting | BroadcastPacePreset | BroadcastPaceProfile | undefined | null,
): TablePaceSetting {
  if (pace === 'fast' || pace === 'snappy') return 'fast';
  if (pace === 'relaxed' || pace === 'cinema') return 'relaxed';
  return 'broadcast';
}

export function tablePaceToBroadcastPreset(pace: TablePaceSetting): BroadcastPacePreset {
  if (pace === 'fast') return 'snappy';
  if (pace === 'relaxed') return 'cinema';
  return 'broadcast';
}

export function broadcastPresetToTablePace(preset: BroadcastPacePreset): TablePaceSetting {
  if (preset === 'snappy') return 'fast';
  if (preset === 'cinema') return 'relaxed';
  return 'broadcast';
}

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
  /** Stage 5 #13: True while 4th-card War resolution & face-up spoils hold on felt awaiting player tap-to-collect! */
  awaitingSpoilsCollect?: boolean;
  heroFourthCard?: Card;
  rivalFourthCard?: Card;
  spoilsCards?: Card[];
}

/** Stage 5 #13 — Classic War 4th-Card Split Reveal + Face-Up Spoils Tap-to-Collect Payload. */
export interface WarFourthCardRevealSpec {
  seq: number;
  heroCard: Card;
  rivalCard: Card;
  spoilsCards: Card[];
  spoilsCount: number;
  winnerId: string;
  winnerName: string;
  warDepth: number;
  awaitingSpoilsCollect: boolean;
  collectCtaLabel: string;
}

/** Stage 5 #12 — Physical Card-Laydown Overhead Reveal Beat across all 8 games. */
export type LaydownRevealBeatKind =
  | 'old_maid_pair'
  | 'go_fish_book'
  | 'gin_melds'
  | 'hearts_penalties'
  | 'crazy8_leftovers'
  | 'poker_winning_5'
  | 'blackjack_21'
  | 'war_fourth_card';

export interface ResultCardPointTick {
  cardId: string;
  label: string;
  points: number;
}

export interface LaydownRevealBeatSpec {
  seq: number;
  kind: LaydownRevealBeatKind;
  actorSeatId: string;
  actorName: string;
  cards: Card[];
  secondaryCards?: Card[];
  headline: string;
  sublabel?: string;
  pointTicks?: ResultCardPointTick[];
  dwellMs: number;
  requestOverheadCam: boolean;
}

/** Stage 5 #15 — Match Podium Standing entry for end-of-match celebration across all 8 games. */
export interface ResultPodiumStanding {
  rank: number;
  seatId: string;
  name: string;
  mascotId?: MascotId;
  scoreText: string;
  isHuman: boolean;
  isWinner: boolean;
}

/** Stage 5 #7 — Unified Hero participation state separating calm active-play vs dramatic spectate/showdown camera language. */
export type HeroParticipationState =
  | 'active'
  | 'spectating_folded'
  | 'spectating_allin'
  | 'spectating_cleared';

/** Stage 5 C4 Pillar 1 — Unified Clutch Drama telemetry driving room dim, golden felt spotlight, slow-mo card flip & chip sweep. */
export type ClutchDramaReason =
  | 'all_in'
  | 'river_sweat'
  | 'bj_double'
  | 'bj_high_stakes'
  | 'hearts_moon'
  | 'hearts_qspade'
  | 'war_fourth'
  | 'gin_knock'
  | 'old_maid_final2'
  | 'crazy_last_card'
  | 'gofish_deciding_book'
  | 'match_point';

export interface ClutchDramaSpec {
  active: boolean;
  level01: number;
  reason: ClutchDramaReason;
  /** Focal seat ID (`'human'`, `'dealer'`, `'cpu-1'`, `'seat-2'`) for the Tripod Clutch Pool Spotlight. */
  spotlightSeatId?: string | null;
  decidingCardId?: string | null;
  potSweepWinnerSeatId?: string | null;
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

export type GinShowdownRevealBeatKind =
  | 'knocker_melds'
  | 'defender_melds'
  | 'layoff_flight'
  | 'deadwood_tally'
  | 'bonus_verdict';

export interface GinShowdownRevealBeat {
  stepIndex: number;
  kind: GinShowdownRevealBeatKind;
  actorId: string;
  actorName: string;
  cards: Card[];
  targetMeldIndex?: number;
  pointsDelta?: number;
  headline: string;
  sublabel?: string;
  startOffsetMs: number;
  durationMs: number;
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
  /** Stage 10 ordered step-by-step showdown reveal queue (`knocker_melds -> defender_melds -> layoff_flight -> deadwood_tally -> bonus_verdict`). */
  revealQueue?: GinShowdownRevealBeat[];
  /** Total cumulative choreography duration (ms) for `revealQueue`. */
  totalRevealDurationMs?: number;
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
  /** Phase-2 4-Beat TV Acting Rhythm tier (`'routine'` 650-950ms | `'medium'` 1100-1600ms | `'tank'` 1800-2800ms). */
  thinkingTier?: PreActionThinkTier;
  /** True when active rival is genuinely "in the tank" (`1,800–2,800ms` at Broadcast 1.00×). */
  isTankDecision?: boolean;
  /** Phase-2 Beat 2 pre-action pause (ms) BEFORE the CPU plays its card/bet. */
  preActionThinkMs?: number;
  /** Phase-2 Beat 4 calm post-action read/reaction hold (ms) AFTER play (`850–1,300ms` at Broadcast 1.00×). */
  postActionHoldMs?: number;
  /** Optional Phase-2 spoken voice cue intent (e.g. rare `'thinking'` tank line for Audio Pod). */
  spokenIntent?: SpokenCallIntent;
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
  /** Optional mascot ID so Broadcast enforces hard zero-duplicate character split-screen guards deterministically. */
  mascotId?: MascotId;
  holeCards: [Card, Card];
  currentCategory: PokerHandCategory;
  currentCategoryLabel: string;
  winPct: number;
  tiePct: number;
  equityPct: number;
  isFavorite: boolean;
  isDrawingDead: boolean;
  outsCards: Card[];
  /** Optional <= 56 char zero-ellipsis outs summary (e.g. 'CLEO NEEDS A OR K · 1 CARD TO COME'). */
  neededOutsSummary?: string;
  heartRateBpm?: number;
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

// ---------------------------------------------------------------------------
// North Star Vertical Slice #1 — Universal Ceremony, Departures & TV Telemetry (05–09)
// ---------------------------------------------------------------------------

export type HeroHandOutcomeKind = 'win' | 'loss' | 'push' | 'spectator';

export type HandOutcomeAudioCue =
  | 'win_hand'
  | 'loss_hand'
  | 'push_hand'
  | 'win_match'
  | 'loss_match';

/**
 * Universal unmistakable Win / Loss / Push / Match-Winner ceremony contract across ALL 8 games.
 * Holds visibly until the player explicitly taps Next Hand / Rebet / Continue.
 */
export interface HandOutcomeCeremonySpec {
  gameId: GameId;
  handNumber: number;
  isMatchOver: boolean;
  heroOutcome: HeroHandOutcomeKind;
  winnerId: string | null;
  /** Direct alias synced 1:1 with `winnerId` so Broadcast/UI seat lookups never mismatch. */
  winnerSeatId?: string | null;
  winnerName: string;
  winnerMascotId?: MascotId;
  /** Bold top banner headline, e.g. 'YOU WIN +$100', 'CLEO WINS $375', 'PUSH — BET RETURNED', 'YOU WIN THE MATCH!' */
  headline: string;
  /** Exact 1-line human explanation, e.g. 'Your 20 beats Dealer 18', 'Pair of Kings beats Pair of 9s'. */
  reasonLine: string;
  /** Signed numeric delta for Hero (chips, points, or cards). */
  heroDeltaValue: number;
  /** Crisp formatted delta badge, e.g. '+$100', '-$50', '+24 pts', 'PUSH', '+10 cards'. */
  heroDeltaLabel: string;
  /** Exact winning card IDs to spotlight / enlarge cleanly on felt and ceremony card tray. */
  winningCardIds: string[];
  /** Winning Card objects mirrored for UI/3D rendering without re-lookup. */
  winningCards: Card[];
  /** Distinct win-vs-loss-vs-push audio stinger cue for Audio Pod. */
  audioCue: HandOutcomeAudioCue;
  /** Always true on hand_over/match_over so ceremony never blinks straight into Deal Next Hand. */
  holdUntilPlayerTap: boolean;
  /** Stage 5 #15: Per-card point/penalty ticks for felt proof (Hearts Q♠/♥, Gin deadwood, Crazy 8s leftovers, Go Fish book). */
  perCardPointTicks?: ResultCardPointTick[];
  /** Stage 5 #3/#15: Signed Club/Casino chip payout awarded for this hand/match. */
  payoutChips?: number;
  /** Stage 5 #3/#15: Crisp payout label (e.g. 'Club Match Prize +$150', 'Hold’em +$250'). */
  payoutLabel?: string;
  /** Stage 5 #15: Single crisp match highlight tag (e.g. 'Undercut +25', 'Full House', '10-Card War'). */
  matchHighlight?: string;
  /** Stage 5 #15: Ordered 1st/2nd/3rd/4th standings for end-of-match Podium display. */
  podiumStandings?: ResultPodiumStanding[];
  /** Stage 5 #3/#15: Live Career bankroll snapshot after payout tick. */
  careerBankrollAfter?: number;
  careerTierLabel?: string;
  lastHandCareerDelta?: number;
  /** Stage 5 C4 Pillar 2: Post-hand Tape Breakdown line (max 68 chars, e.g. "TAPE READ: Gus bluffed 7♣ 2♦ on Tilt at ♥138!"). */
  tapeBreakdownLine?: string | null;
  /** Stage 5 C4 Pillar 3: Instant signature bounty tag (e.g. "KNOCKOUT BOUNTY +$150", "MEMORY SNIPE +$75"). */
  bountyLabel?: string | null;
  /** Stage 5 C4 Pillar 3: Consecutive cross-game win streak count & active payout multiplier (`1 | 1.5 | 2 | 3`). */
  hotStreakCount?: number;
  hotStreakMultiplier?: number;
  /** Stage 13 Chunk 1: Active 6-Room Boss Tour table & Crown Victory payload (`justDefeatedBoss`, `crownBountyDollars`). */
  bossChallenge?: ActiveBossChallengeSpec | null;
  crownBountyAwardedDollars?: number;
  /** Stage 14 (Chunk 2): Effort-scaled 3-tier Victory Celebration plan (`quick_hand_spark` | `club_match_ovation` | `grand_marathon_spectacle`). */
  victoryCelebration?: import('../core/victoryCelebrations').VictoryCelebrationPlan | null;
  /** Stage 14 (Chunk 2): Live Club Bank purse, 50% marker repayment sweep & cash/debt settlement receipt. */
  clubSettlement?: ClubHandSettlementSummary | null;
  /** Ergonomic alias of `clubSettlement` for Broadcast/UI consumers. */
  bankRepaymentSummary?: ClubHandSettlementSummary | null;
}

export interface ClubHandSettlementSummary {
  purseTitle: string;
  totalPotDollars: number;
  buyInDollars: number;
  netProfitBeforeRepay: number;
  repaidToBankDollars: number;
  clearedFullTab: boolean;
  debtRemainingDollars: number;
  cashAfterDollars: number;
  marathonBonusDollars: number;
  markersIssuedCount: number;
  headline: string;
  tickerLines: string[];
}

export type SeatDepartureReason = 'poker_bust_out' | 'old_maid_safe_out';

/**
 * Emitted the moment a rival busts out ($0 in Hold'em) or clears out safely (Old Maid)
 * so Graphics physically vacates their chair and UI/Audio deliver a crisp exit quip.
 */
export interface SeatDepartureEvent {
  seq: number;
  seatId: string;
  mascotId: MascotId;
  name: string;
  seatCompass: SeatCompass;
  seatCompass6Max?: SeatCompass6Max;
  reason: SeatDepartureReason;
  /** Crisp <= 52-char species-voiced exit quip, zero ellipsis. */
  quip: string;
  /** Beat hold (ms) before the chair finishes vacating (~1100ms under Broadcast pace). */
  dwellMs: number;
}

/**
 * Readable post-fold (Hold'em) or early-safe (Old Maid) spectator flow metadata.
 * Keeps rival actions readable at Broadcast pace while offering an opt-in Skip button.
 */
export interface SpectatorFlowState {
  active: boolean;
  reason: 'poker_folded' | 'old_maid_safe_out';
  canSkipToHandEnd: boolean;
  skipCtaLabel: string;
  stepDwellMs: number;
}

export type HeartRatePulseTone = 'calm' | 'elevated' | 'spiking';

/**
 * Species-authentic dynamic Heart Rate BPM telemetry per rival across ALL 8 games.
 * Driven strictly by real pot/match/board pressure + bluff-savvy reverse-tell masking
 * so savvy bluffers never leak hidden cards 1:1.
 */
export interface RivalBiometricTelemetry {
  seatId: string;
  mascotId: MascotId;
  heartRateBpm: number;
  baselineBpm: number;
  /** Normalized 0..1 tension level driving Audio heartbeat intensity and UI pulse ring. */
  pressure01: number;
  pulseTone: HeartRatePulseTone;
}

/** North Star Plate 05 — Symmetrical Art-Deco Poker All-In Head-to-Head Split-Screen Telemetry. */
export interface PokerAllInSplitSeatTelemetry {
  seatId: string;
  name: string;
  mascotId?: MascotId;
  isHuman: boolean;
  stackChips: number;
  committedChips: number;
  holeCards: [Card, Card];
  handLabel: string;
  winProbabilityPct: number;
  tieProbabilityPct: number;
  isFavorite: boolean;
  isDrawingDead: boolean;
  neededOutsSummary: string;
  heartRateBpm: number;
}

export interface PokerAllInSplitTelemetry {
  active: boolean;
  potChips: number;
  blindsLabel: string;
  streetLabel: string;
  cardsToCome: number;
  chipLeader: {
    seatId: string;
    name: string;
    stackChips: number;
    label: string;
  };
  seats: PokerAllInSplitSeatTelemetry[];
  headlineCallout: string;
  sweatDwellMs: number;
}

/** North Star Plate 06 — Old Maid World Invitational Final-2 Split-Screen & Zero-Spoiler Spectator X-Ray. */
export interface OldMaidFinalDrawTelemetry {
  active: boolean;
  isHeroDrawing: boolean;
  /** Strictly true ONLY on CPU-vs-CPU turns or post-draw instant replay; ALWAYS false when Hero is drawing! */
  isSpectatorXRayLegal: boolean;
  donorId: string;
  donorName: string;
  donorMascot?: MascotId;
  drawerId: string;
  drawerName: string;
  drawerMascot?: MascotId;
  donorPairsCount: number;
  drawerPairsCount: number;
  oddsLabel: string;
  bluffIndexPct: number;
  bluffTier: 'LOW' | 'MEDIUM' | 'HIGH';
  hoverTellCommentary: string;
  /** STRICT ZERO-SPOILER INVARIANT: ALWAYS undefined when `isHeroDrawing === true`! */
  spectatorXRayCards?: Card[];
  donorBpm: number;
  drawerBpm: number;
  sweatDwellMs: number;
}

export type GoFishSuspicionMeter = 'CALM' | 'CURIOUS' | 'SUSPICIOUS' | 'NERVOUS';

export interface GoFishActiveAskBeat {
  seq: number;
  askerId: string;
  askerName: string;
  targetId: string;
  targetName: string;
  rank: Rank;
  outcome: 'pending' | 'go_fish' | 'gave_cards';
  count: number;
  /** Stage 6 exact transferred cards for face-up flight & arrival glow on Beat 2 hits. */
  transferredCards?: Card[];
  /** Stage 6 explicit flag: true on Beat 2 miss (`outcome === 'go_fish'`). */
  wentFishing?: boolean;
  /** Calm readability dwell (ms) — >= 1,850ms under Stage 6 Broadcast pace so CPU-to-CPU asks never flash past! */
  dwellMs: number;
}

export interface GoFishRivalMonitorTelemetry {
  seatId: string;
  name: string;
  mascotId: MascotId;
  title: string;
  handCount: number;
  booksCompleted: number;
  /** Strictly public ask history (most recent first, max 3 distinct ranks; zero hidden-card peeking). */
  lastSoughtRanks: Rank[];
  lastSoughtRank?: Rank;
  /** Direct aliases for UI micro-tags (`Asked: 8` / `Last Asked: 8s`), synced 1:1 with `lastSoughtRank` / `lastSoughtRanks`. */
  lastAskedRank?: Rank;
  lastAskedLabel?: string;
  askedRanks: Rank[];
  suspicionMeter: GoFishSuspicionMeter;
  isWatchingPip: boolean;
  heartRateBpm: number;
}

export type GoFishCardTransferKind = 'give' | 'pond_draw' | 'book_slam';

/** Stage 9 physical card storytelling transfer event (Monitor->Monitor, Pond->Monitor, or Book Slam). */
export interface GoFishCardTransferEvent {
  seq: number;
  kind: GoFishCardTransferKind;
  fromSeatId: string | 'pond';
  toSeatId: string | 'table';
  rank?: Rank;
  cards: Card[];
  count: number;
  faceUp: boolean;
  durationMs: number;
}

/** Stage 9 per-seat collected Book/Trio entry for inline Hero pips & rival stacks. */
export interface GoFishCollectedBookEntry {
  id: string;
  rank: Rank;
  kind: 'book' | 'trio';
  cards: Card[];
}

export type GoFishPondRemainingAlert = 'LOW_POND' | 'LAST_CARDS' | 'POND_EMPTY';

/** North Star Plates 07–09 — Go Fish Tight+PiP Ask & Dual Straight-On Rival TV Monitors. */
export interface GoFishBroadcastMonitorTelemetry {
  active: boolean;
  mode: 'tight_pip_ask' | 'dual_target_select' | 'idle';
  /** Stage 9 Rock-Steady Stage lock: true on ALL routine 2P/3P turns so monitors stay anchored with zero flips. */
  rockSteadyStage?: boolean;
  askerId?: string;
  askerName?: string;
  targetId?: string;
  targetName?: string;
  soughtRank?: Rank;
  askBannerText?: string;
  /** Concise public summary of the latest ask/reply beat (e.g. 'Cleo asked Gus for 8s — Go Fish!'). */
  lastAskSummary?: string;
  /** Stage 9 persistent non-evaporating 1-line public exchange receipt (never wiped on idle!). */
  lastPublicAskSummary?: string;
  /** Active non-blocking ask ribbon beat (~1.0–1.2s) for rival-to-rival or rival-to-human asks. */
  activeAskBeat?: GoFishActiveAskBeat | null;
  /** Stage 9 physical card flight event (fromSeatId -> toSeatId / 'pond' -> toSeatId / book_slam). */
  cardTransferEvent?: GoFishCardTransferEvent | null;
  /** Stage 9 exact seat ID currently pulling a card from the Ocean Pond (null when no Pond draw occurred). */
  pondDrawSeatId?: string | null;
  /** Stage 9 monotonic sequence counter incremented on every Pond draw so Graphics/Audio never miss repeats. */
  pondDrawSeq?: number;
  /** Stage 9 seat ID that just fished their asked rank out of the Pond ("MATCH! GO AGAIN" electric flash). */
  fishedYourWishSeatId?: string | null;
  /** Stage 9 collected Books/Trios grouped by seatId ('human', 'cpu-1', 'cpu-2') for tactile rank pips. */
  collectedBooksBySeat?: Record<string, GoFishCollectedBookEntry[]>;
  /** Stage 9 Ocean Pond endgame alert ('LOW_POND' <= 8, 'LAST_CARDS' <= 3, 'POND_EMPTY' === 0). */
  pondRemainingAlert?: GoFishPondRemainingAlert | null;
  /** Stage 6 Law 2: True while CPU asked Hero and game is paused waiting for Hero's `[Give]`/`[Go Fish!]` tap — Broadcast MUST hold asker lock & NEVER expire back to Dual Monitors! */
  awaitingHumanReply: boolean;
  /** Stage 8 [S8-BASE-01]: True when Hero missed an ask (or must tap Pond to say "Go Fish!") — Broadcast MUST show "GO FISH! TAP POND TO DRAW" and NEVER "TAP A CARD TO ASK"! */
  awaitingPondTap?: boolean;
  /** True when Hero MUST legally hand over matching cards to a rival ask (`GIVE 8♣` active, `GO FISH!` disabled). */
  mustGiveMatchingCards: boolean;
  /** Exact Hero hand card IDs to rim-glow in gold during rival asks or Hero rank selection! */
  highlightMatchingCardIds: string[];
  oceanCount: number;
  totalBooksCompleted: number;
  cpuAskDwellMs: number;
  rivals: GoFishRivalMonitorTelemetry[];
  espnCommentaryTicker: string;
}

export interface BroadcastDwellCue {
  beatKind: string;
  dwellMs: number;
  allowPreRevealSilenceDrop: boolean;
}

/**
 * Phase-2 Straight-On 0° Multi-Camera Broadcast Shot Kinds (`95/5` TV Control-Room Grammar):
 * - `iso_actor_0deg`: Cam A — Locked straight-on 0° active-rival Iso Cam (Beat 1/2 pre-action think pause).
 * - `overhead_felt`: Cam B — Crisp Overhead Felt Cam (Beat 3/4 card/chip play, boards, tricks, melds, Hero peel).
 * - `split_duel`: Cam C — Symmetrical 0° head-to-head split-screen (Plate 05 Hold'em All-In, Plate 06 Old Maid Final-2, Double War).
 * - `pip_react`: Cam B/A + live ~96×96 0° Brass PiP reaction cam (raises, bluffs, Q♠, Go Fish hits/asks, War clashes, BJ doubles/busts, Wild-8, Gin knocks).
 * - `wide_rare`: Cam D — Brief cold-open establishing shot strictly capped `<= 750ms` (`<= 5%` total, `0%` mid-hand!).
 */
export type RecommendedCameraBeatKind =
  | 'iso_actor_0deg'
  | 'overhead_felt'
  | 'split_duel'
  | 'diagonal_split'
  | 'pip_react'
  | 'wide_rare';

/** Stage 4 Structured Action Statement outcome taxonomy (ZERO word salad across all 8 games). */
export type ActionStatementOutcomeKind =
  | 'ask'
  | 'response'
  | 'play'
  | 'bet'
  | 'win'
  | 'loss'
  | 'push'
  | 'special';

export type ActionStatementTone = 'gold' | 'emerald' | 'crimson' | 'cobalt';

export type ActionStatementPhase = 'action' | 'response' | 'result';

/** Stage 6 exact Go Fish 2-beat metadata so Broadcast locks Asker -> single clean cut to Target (ZERO bounce-back!). */
export interface GoFishExchangeBeatMeta {
  beat: 'ask' | 'reply_hit' | 'reply_miss' | 'pond_draw';
  askerSeatId: string;
  targetSeatId: string;
  askedRank: Rank;
  transferredCards: Card[];
  wentFishing: boolean;
  isAskingHuman: boolean;
}

/** Stage 6 floating felt event pop (`+1 BOOK!`, `PAIR OF 9s!`, `Q♠ +13!`, `WILD ♠`, `YOU WIN +$100`). */
export interface TableEventPopSpec {
  seq: number;
  gameId: GameId;
  label: string;
  tone: ActionStatementTone;
  seatId?: string;
  cards?: Card[];
  durationMs: number;
}

/**
 * Stage 4/6 Canonical Structured Action Statement Contract (ALL 8 Games).
 * Consumed directly by BroadcastDirector.syncNorthStarTelemetry(), BroadcastChrome's 20–24px
 * Hero Action Stage Plaque, Graphics arrival-glow (`highlightCardIds`), and Audio rhythm sync.
 */
export interface ActionStatementSpec {
  /** Monotonic sequence counter guaranteeing Broadcast catches every new action cleanly. */
  seq: number;
  gameId: GameId;
  /** Primary concise 2–6 word factual action/result callout (<= 38 chars, ZERO AI flavor essays). */
  headline: string;
  /** Synced 1:1 display text alias for BroadcastDirector/BroadcastChrome ingestion. */
  text: string;
  /** Optional Beat-2 response statement (e.g. `CLEO: "GO FISH!"` or `CLEO GIVES TWO 7s!`). */
  responseHeadline?: string;
  /** Synced 1:1 alias with `responseHeadline`. */
  responseText?: string;
  actorSeatId: string;
  actorName: string;
  actorMascotId?: MascotId | null;
  targetSeatId?: string | null;
  targetName?: string | null;
  targetMascotId?: MascotId | null;
  rankLabel?: string;
  cardLabel?: string;
  /** Stage 6 exact just-played / transferred / winning card IDs for +14mm lift & golden arrival rim glow! */
  highlightCardIds?: string[];
  /** Stage 6 inline visual card/suit chips for 20–24px Hero Action Stage Plaque (e.g. `['7♥', '7♠']`, `['Q♠']`). */
  inlineCardLabels?: string[];
  /** Stage 6 difficulty-weighted non-robotic pre-action hesitation budget (`750–1,950ms`). */
  naturalThinkMs?: number;
  /** Stage 6 calm post-action stillness hold (`1,350–1,850ms+`) before next seat begins. */
  postActionHoldMs?: number;
  /** Stage 6 Go Fish 2-Beat exchange metadata (`askerSeatId`, `targetSeatId`, `askedRank`, `transferredCards`, `wentFishing`). */
  goFishExchange?: GoFishExchangeBeatMeta;
  outcomeKind: ActionStatementOutcomeKind;
  phase: ActionStatementPhase;
  tone: ActionStatementTone;
  /** Stage 6 Sticky Stage: true ONLY on genuine showpiece climaxes (All-In, War Tie/Spoils, Old Maid Q♠/Final-2, Shoot the Moon, Gin Knock/Undercut, Hook ×2). */
  triggerDiagonalSplit: boolean;
  durationMs: number;
}

/** Stage 4 silent non-verbal facial/eye reaction telemetry (ZERO talking / ZERO voice audio!). */
export type SilentReactionExpression =
  | 'neutral'
  | 'focus'
  | 'surprise'
  | 'smug'
  | 'sweat'
  | 'flinch'
  | 'grin';

export type SilentReactionGlanceTarget =
  | 'own_hand'
  | 'table_pot'
  | 'target_rival'
  | 'player';

export interface SilentReactionTelemetry {
  seatId: string;
  mascotId?: MascotId;
  expression: SilentReactionExpression;
  glanceTarget: SilentReactionGlanceTarget;
  /** Optional physical card-hover micro-hesitation (ms) before committing a tough decision. */
  hoverMicroHesitationMs?: number;
  /** Optional rival seat ID being watched when `glanceTarget === 'target_rival'`. */
  targetSeatId?: string | null;
}

/** Semantic pre-action CPU think intensity band for Beat 2 (`650–950` / `1,100–1,600` / `1,800–2,800ms`). */
export type PreActionThinkTier = 'routine' | 'medium' | 'tank';

/** Phase-2 Spoken Character Voice cue categories aligned 1:1 with Audio Pod (`086ef4f8`) `SpokenCallIntent`. */
export type SpokenVoiceCueCategory =
  | 'thinking'
  | 'check'
  | 'call'
  | 'raise'
  | 'all_in'
  | 'fold'
  | 'hit'
  | 'stand'
  | 'bust'
  | 'gofish_ask'
  | 'gofish_hit'
  | 'gofish_fish'
  | 'win'
  | 'loss'
  | 'bluff';

/** Direct alias matching `AudioEngine.playSpokenCall(mascotId, intent, seatCompass)`. */
export type SpokenCallIntent = SpokenVoiceCueCategory;

/** Stage 3 cross-game Split-Screen (`split_duel`) duel metadata so Broadcast/Graphics frame natural 1–2×/hand split-screens across all 8 games. */
export type SplitDuelTriggerKind =
  | 'poker_all_in'
  | 'poker_big_bet'
  | 'poker_reraise_war'
  | 'poker_showdown'
  | 'blackjack_dealer_peek'
  | 'blackjack_dealer_reveal'
  | 'war_tie_clash'
  | 'war_face_clash'
  | 'go_fish_hook'
  | 'go_fish_book'
  | 'go_fish_high_ask'
  | 'old_maid_final_two'
  | 'old_maid_endgame_tell'
  | 'hearts_qspade'
  | 'hearts_broken'
  | 'hearts_moon'
  | 'gin_knock_undercut'
  | 'crazy_eights_wild8'
  | 'crazy_eights_draw_stack'
  | 'crazy_eights_last_card';

export interface SplitDuelBeatContext {
  leftSeatId: string;
  rightSeatId: string;
  leftLabel: string;
  rightLabel: string;
  badgeText: string;
  headline: string;
  triggerKind: SplitDuelTriggerKind;
}

/** Wave 4.5 — 4 Canonical Studio-Wide Televised Broadcast Styles (aligned 1:1 across Gameplay, Broadcast, Mobile UI & Audio). */
export type TelevisedBroadcastStyleId =
  | 'championship_wsop'
  | 'grand_slam_invitational'
  | 'studio_showtime'
  | 'late_night_cinema';

/** Persisted user preference allowing `'auto'` (anti-repeat hand rotation) or locking any of the 4 televised packages. */
export type BroadcastStyleId = TelevisedBroadcastStyleId | 'auto';

/** Stage 8 Locked Single Canonical TV Style (`'championship_wsop'`). Legacy IDs auto-normalize to `'championship_wsop'`. */
export function normalizeBroadcastStyleId(
  _val: unknown,
  _fallback: BroadcastStyleId = 'championship_wsop',
): BroadcastStyleId {
  return 'championship_wsop';
}

/** Wave 4.5 — 5 Non-Repetitive Primetime TV Broadcast Style Packages (rotates cleanly across hands & drama beats). */
export type TvBroadcastStyleId =
  | 'sports_network_live'
  | 'high_stakes_noir'
  | 'championship_split_duel'
  | 'tabletop_overhead_tactical'
  | 'game_show_primetime';

/** Wave 4.5 — Televised Drama Moment Classification (triggers TV wipes, Instant Replay badges & acoustic stingers!). */
export type TvDramaMomentKind =
  | 'heater_streak'
  | 'trap_sprung'
  | 'comeback_surge'
  | 'upset_alert'
  | 'match_point'
  | 'instant_replay_worthy';

/** Wave 4.5 — Hand-1 Televised Matchup Tale-of-the-Tape Bumper Payload (100% honest venue + seated cast archetypes). */
export interface TvMatchupBumperSpec {
  networkTitle: string;
  venueSubtitle: string;
  matchupLine: string;
  featuredRivalArchetype: string;
  stakesBadge: string;
  televisedStyle: TelevisedBroadcastStyleId;
  showOnMatchOpen: boolean;
}

/** Wave 4.5 — 12 Distinct Zero-Whiplash TV Control-Room Shot Variants (kills 2-shot repetition!). */
export type TvCameraShotVariant =
  | 'iso_tight_0deg'
  | 'iso_macro_eyes'
  | 'overhead_table_tactical'
  | 'table_rail_pot'
  | 'macro_card_reveal'
  | 'diagonal_vs_slash'
  | 'side_by_side_duel'
  | 'triptych_3pane'
  | 'dual_studio_monitors'
  | 'corner_pip_reaction'
  | 'reaction_cutaway'
  | 'winner_spotlight_0deg';

/** Wave 4.5 — Kinetic Split-Screen Geometry Rotator (never freezes on the exact same slash twice!). */
export type TvSplitVariant =
  | 'slash_forward'
  | 'slash_back'
  | 'asymmetric_65_35'
  | 'even_50_50';

/** Wave 4.5 — Spotlight Sweat Dimmer trigger for genuine high-drama peaks across ALL 8 games. */
export interface TvSpotlightSweatSpec {
  active: boolean;
  /** Semantic trigger (`'poker_all_in' | 'poker_river' | 'bj_stiff_vs_ten' | 'bj_dealer_peek' | 'war_tie' | 'hearts_queen_live' | 'gin_knock_zone' | 'old_maid_final' | 'go_fish_hook' | 'crazy_one_card'`). */
  reason: string;
  /** 0..1 dimmer & tension spotlight intensity. */
  intensity01: number;
  /** Seat ID to spotlight dead-center while surrounding room dims subtly. */
  focusSeatId?: string | null;
}

/** Wave 4.5 — Game-Show Reaction Cutaway card (off-actor bystander silent reaction on big swings!). */
export interface TvReactionCutawaySpec {
  seatId: string;
  mascotId?: MascotId | null;
  name: string;
  expression: SilentReactionExpression;
  /** Concise <= 24-char broadcast tag (e.g. `GUS · SWEATING`, `CLEO · PLOTTING`, `SUNNY · SHOCKED`). */
  tag: string;
  durationMs: number;
}

/** Wave 4.5 — Per-Game Prime-Time TV Channel Identity (8 distinct shows!). */
export interface TvChannelIdentity {
  code: string;
  title: string;
  accent: 'gold' | 'crimson' | 'emerald' | 'cobalt';
}

/** Wave 4.5 — Zero-Peeking ESPN/WSOP Live TV Lower-Third Stat Card (<= 36 chars, zero ellipsis, zero word salad). */
export type TvLowerThirdKind =
  | 'tale_of_the_tape'
  | 'hot_streak'
  | 'comeback_alert'
  | 'lead_change'
  | 'tactical_read'
  | 'pressure_spike'
  | 'rivalry_feud'
  | 'milestone_stat';

export interface TvLowerThirdStatCard {
  id: string;
  kind: TvLowerThirdKind;
  /** Short <= 18-char uppercase TV eyebrow (`TALE OF THE TAPE`, `COMEBACK ALERT`, `LEAD CHANGE!`, `TACTICAL READ`). */
  eyebrow: string;
  /** Crisp <= 36-char zero-ellipsis fact (`WAR TERRITORY · YOU 32–20`, `Q♠ LIVE · 4 SPADES OUT`, `GUS ON 3-HAND STREAK`). */
  headline: string;
  tone: 'gold' | 'crimson' | 'emerald' | 'cobalt';
  subjectSeatId?: string | null;
}

/** Wave 4.5 — Live Momentum & Game-Specific Chrome Metrics (drives Territory Bars, Deadwood Meters & ECG Waveforms). */
export interface TvMomentumMetrics {
  /** Smooth 0..1 live drama intensity driving SVG ECG waveforms & studio lighting. */
  tension01: number;
  /** 0..100 Hero table share (War deck %, Hold'em chip share %, Go Fish book share %). */
  heroTerritoryPct?: number;
  /** Gin Rummy Hero deadwood points & active knock limit for live Knock/Gin meter. */
  ginHeroDeadwoodPts?: number;
  ginKnockLimit?: number;
  /** Hearts broken & Q♠ live flags for crimson-break studio frame shift. */
  heartsBroken?: boolean;
  heartsQueenLive?: boolean;
  /** Crazy Eights active suit for suit-reactive studio frame accent. */
  crazyActiveSuit?: Suit;
  /** Hero consecutive wins/tricks/books/rounds streak. */
  heroStreakCount: number;
  /** Active hot rival streak if >= 2. */
  rivalHotStreak?: { seatId: string; name: string; count: number } | null;
  /** True on the exact turn table leadership flipped! */
  leadChangedThisTurn?: boolean;
}

/** Wave 4.5 — Unified Creative Live-TV Broadcast Director Spec streamed across ALL 8 games. */
export interface TvBroadcastDirectorSpec {
  seq: number;
  /** Canonical 4-package studio televised style (`championship_wsop | grand_slam_invitational | studio_showtime | late_night_cinema`). */
  televisedStyle: TelevisedBroadcastStyleId;
  broadcastStyle: TvBroadcastStyleId;
  cameraShotVariant: TvCameraShotVariant;
  splitVariant: TvSplitVariant;
  channel: TvChannelIdentity;
  /** Crisp <= 24-char TV corner network bug (`LIVE · WSOC · CAM 2`, `HIGH STAKES · LIVE`, `GFTV · STUDIO`). */
  networkBugLabel: string;
  /** Hand-1 Matchup Tale-of-the-Tape televised intro bumper tailored to active venue & seated animal archetypes. */
  matchupBumper?: TvMatchupBumperSpec | null;
  spotlightSweat?: TvSpotlightSweatSpec | null;
  reactionCutaway?: TvReactionCutawaySpec | null;
  lowerThirdStatCard?: TvLowerThirdStatCard | null;
  /** Alias of `lowerThirdStatCard` for ergonomic Broadcast/UI destructuring. */
  lowerThirdStat?: TvLowerThirdStatCard | null;
  /** Semantic live drama moment trigger for TV wipes, Instant Replay badges & stingers. */
  dramaMomentKind?: TvDramaMomentKind | null;
  /** True on genuine highlight-reel climaxes (Double War, All-In, Q♠ Dump, Gin/Undercut, Natural 21, Hook ×2, Final-2). */
  instantReplayWorthy?: boolean;
  /** Optional 3-pane seat roster when `cameraShotVariant === 'triptych_3pane'`. */
  triptychSeatIds?: [string, string, string] | null;
  momentum: TvMomentumMetrics;
}

/**
 * Stage 3 Canonical Gameplay -> Broadcast Camera & 4-Beat TV Acting Contract.
 * Consumed by `BroadcastDirector.syncNorthStarTelemetry()` + `TableCameraOrchestrator` + `AudioEngine`:
 *   Beat 1 (0ms): Hard-cut to rival's 0° Iso Cam BEFORE action commits.
 *   Beat 2 (`preActionThinkMs`): Rival visibly studies/fiddles cards before committing (`1,250–3,800ms`).
 *   Beat 3: Action commits on Overhead Felt Cam / Split-Screen Duel.
 *   Beat 4 (`postActionHoldMs`): Calm comprehension/reaction hold (`1,650–2,400ms`, `>= 1,450ms` even on Fold/Check/Stand) before next seat's Beat 1.
 */
export interface RecommendedCameraBeat {
  kind: RecommendedCameraBeatKind;
  actorSeatId?: string | null;
  reactionSeatId?: string | null;
  /** Optional display metadata enabling instant 0° Brass PiP on `overhead_felt` / `pip_react`. */
  reactionName?: string;
  reactionMascotId?: MascotId;
  reactionStatusLabel?: string;
  /** Beat 2 pre-action pause (ms) BEFORE the CPU plays its card or pushes chips. */
  preActionThinkMs: number;
  /** Beat 4 post-action read/reaction hold (ms) AFTER card/bet executes (`wide_rare` capped <= 750ms). */
  postActionHoldMs: number;
  /** True when active rival is genuinely "in the tank" (`2,600–3,800ms` at Broadcast 1.00×). */
  isTankDecision?: boolean;
  /** Monotonic beat sequence integer guaranteeing zero missed TV control-room cuts. */
  beatSeq?: number;
  /** Semantic think band (`'routine' | 'medium' | 'tank'`). */
  thinkingTier?: PreActionThinkTier;
  /** Optional spoken-voice cue hint for Audio Pod (alias synced 1:1 with `spokenIntent`). */
  spokenCueHint?: SpokenCallIntent;
  /** Exact Audio Pod `SpokenCallIntent` (`'thinking'` on rare tank beats, `'gofish_ask'`, etc.). */
  spokenIntent?: SpokenCallIntent;
  /** Concise semantic reason for audit/debug telemetry (e.g. `'poker_cpu_tank_raise'`). */
  reason?: string;
  /** Stage 3 cross-game Split-Screen context (`leftSeatId`, `rightSeatId`, badge & headline) when `kind === 'split_duel' | 'diagonal_split'`. */
  splitDuelContext?: SplitDuelBeatContext | null;
  /** Stage 4/6 flag requesting a dynamic `diagonal_split` slash cut strictly on showpiece climaxes. */
  triggerDiagonalSplit?: boolean;
  /** Stage 6 Sticky Stage minimum calm hold window (ms) discouraging routine mid-turn camera ping-pong. */
  stickyHoldMs?: number;
  /** Stage 6 explicit signal: false on routine turns (stay locked on current stage!), true ONLY on dramatic scene changes or Go Fish Asker->Target single cut. */
  allowCameraCut?: boolean;
  /** Stage 9 Rock-Steady Stage lock: true when Studio Monitors + Felt MUST stay completely steady with 0 routine flips. */
  rockSteadyStage?: boolean;
  /** Stage 6 Go Fish 2-Beat focus role so Broadcast never bounces back to Asker after cutting to Target. */
  goFishFocusRole?: 'asker' | 'target' | 'pond';
  /** Wave 4.5 Creative Live-TV style & shot directives (100% additive for Broadcast & Graphics). */
  televisedStyle?: TelevisedBroadcastStyleId;
  broadcastStyle?: TvBroadcastStyleId;
  cameraShotVariant?: TvCameraShotVariant;
  splitVariant?: TvSplitVariant;
  matchupBumper?: TvMatchupBumperSpec | null;
  spotlightSweat?: TvSpotlightSweatSpec | null;
  reactionCutaway?: TvReactionCutawaySpec | null;
  dramaMomentKind?: TvDramaMomentKind | null;
  instantReplayWorthy?: boolean;
  triptychSeatIds?: [string, string, string] | null;
}

/** Unified North Star Vertical Slice #1 + Stage 4 Zero-Word-Salad TV Broadcast Telemetry bundle streamed on `TableSceneVisualState`. */
export interface NorthStarBroadcastTelemetry {
  tablePace: TablePaceSetting;
  /** Per-rival dynamic Heart Rate BPM list (ordered by seat for Audio/UI). */
  rivalBiometrics: RivalBiometricTelemetry[];
  /** Direct seatId -> BPM map for O(1) Broadcast / UI / Audio consumption. */
  heartRateBpmBySeat: Record<string, number>;
  /** Optional seatId -> Bluff Index map (Old Maid / Poker tell telemetry). */
  bluffIndexBySeat?: Record<string, { pct: number; label: string }>;
  /** Optional seatId -> pure public-memory last sought rank (Go Fish). */
  lastSoughtRankBySeat?: Record<string, Rank>;
  /** Optional seatId -> suspicion label map (Go Fish). */
  suspicionLabelBySeat?: Record<string, GoFishSuspicionMeter>;
  /** Strictly populated ONLY on rival-vs-rival turns or post-hand replays — NEVER when Hero is drawing! */
  spectatorXRayCardsBySeat?: Record<string, Card[]>;
  /** Highest current rival BPM on the table (drives Audio synced heartbeat tension bed). */
  peakHeartRateBpm: number;
  /** Concise single-line deadpan ESPN commentary ticker across ALL 8 games (<= 96 chars, zero ellipsis). */
  espnTickerLine: string;
  pokerAllInSplit?: PokerAllInSplitTelemetry | null;
  oldMaidFinalDraw?: OldMaidFinalDrawTelemetry | null;
  goFishMonitor?: GoFishBroadcastMonitorTelemetry | null;
  activeDwellCue?: BroadcastDwellCue | null;
  /** Phase-2/Stage-4 Multi-Camera beat guidance (ALL 8 games, incl. `diagonal_split`). */
  recommendedCameraBeat?: RecommendedCameraBeat | null;
  /** Stage 4 Crisp Zero-Word-Salad Structured Action/Output Statement (ALL 8 games). */
  actionStatement?: ActionStatementSpec | null;
  /** Stage 4 Silent Non-Verbal Reaction Telemetry (eye glances, subtle expressions, micro-hesitations — ZERO voice!). */
  silentReactions?: SilentReactionTelemetry[];
  /** Wave 4.5 Creative Multi-Style Live-TV Broadcast Director Spec (5 rotating styles, Triptych, Spotlight Sweat, Cutaways, Lower-Thirds & Momentum). */
  tvBroadcastDirector?: TvBroadcastDirectorSpec | null;
  /** Stage 5 #7: Unified Hero participation state ('active' -> calm clockwise play; 'spectating_*' -> full rival splits/triptychs). */
  heroParticipationState?: HeroParticipationState;
  /** Stage 5 #12: Active physical card-laydown overhead reveal beat. */
  laydownRevealBeat?: LaydownRevealBeatSpec | null;
  /** Stage 5 #13: Active War 4th-card split reveal + face-up spoils tap-to-collect hold. */
  warFourthCardReveal?: WarFourthCardRevealSpec | null;
  /** Stage 13 Chunk 1: Canonical 6-state rival emotional reaction & gaze map (`seatId -> RivalEmotionalReactionSpec`). */
  rivalReactions?: Readonly<Record<string, RivalEmotionalReactionSpec>>;
}

export type { RivalEmotionalReactionId, RivalEmotionalReactionSpec };
