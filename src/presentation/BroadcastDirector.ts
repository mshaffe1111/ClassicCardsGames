import type { GameId, HandednessMode, MascotId } from '../core/types';
import {
  BROADCAST_PACE_MULTIPLIERS,
  CHYRON_BADGE_MAX_CHARS,
  CHYRON_DETAIL_MAX_CHARS,
  MOBILE_ACTIVE_BANTER_MAX_CHARS,
  TABLE_CAM_HOLD_THRESHOLD_MS as CANONICAL_TABLE_CAM_HOLD_THRESHOLD_MS,
  type BroadcastOddsMode,
  type BroadcastPacePreset,
} from '../games/BroadcastTelemetryContract';
import { fitBroadcastText } from '../games/BroadcastTelemetryEngine';
import type {
  DirectorAtmosphereMood,
  DirectorShotPreset,
  DirectorShotRequest,
} from '../scene/DirectorVisualContract';
import type {
  AnimalVocalMood,
  AtmosphereAmbienceMood,
  MicroTactileTickKind,
  SeatCompass,
} from '../audio';

export type CameraIntensityMode = 'cinema' | 'balanced' | 'steady';
export type { BroadcastOddsMode, BroadcastPacePreset };
export type BroadcastOrientation = 'portrait' | 'landscape';

export type CameraTier = 0 | 1 | 2;
export type BroadcastCutawayKind =
  | 'eyes_over_cards'
  | 'macro_felt'
  | 'whip_pan_chain'
  | 'table_cam';

export type BanterPriority = 'P0' | 'P1' | 'P2';
export type TableCamMode = 'off' | 'momentary_peek' | 'locked';

export const TABLE_CAM_HOLD_THRESHOLD_MS = CANONICAL_TABLE_CAM_HOLD_THRESHOLD_MS;
export const TIER2_CUTAWAY_COOLDOWN_MS = 15_000;
export const PORTRAIT_RIVAL_MIN_HOLD_MS = 520;
export const PORTRAIT_RIVAL_MIN_HOLD_CINEMA_MS = 420;
export const BANTER_SEAT_COOLDOWN_MS = 6_000;
export const BANTER_AMBIENT_TURN_STRIDE = 3;
export const BANTER_EXCHANGE_AIR_POCKET_MS = 850;
export const BANTER_MAX_MOBILE_CHARS = MOBILE_ACTIVE_BANTER_MAX_CHARS;
export const CHYRON_MAX_BADGE_CHARS = CHYRON_BADGE_MAX_CHARS;
export const CHYRON_MAX_DETAIL_CHARS = CHYRON_DETAIL_MAX_CHARS;
export const BEAT_WATCHDOG_GRACE_MS = 2_200;
export const BEAT_WATCHDOG_RESUME_BUFFER_MS = 600;
export const TEMPO_LATENCY_MIN_MS = 400;
export const TEMPO_LATENCY_MAX_MS = 4_000;
export const TEMPO_LATENCY_NEUTRAL_MS = 1_600;

export const BANTER_DWELL_BOUNDS_MS: Readonly<
  Record<BanterPriority, { readonly min: number; readonly defaultMs: number; readonly max: number }>
> = {
  P0: { min: 2200, defaultMs: 2500, max: 2800 },
  P1: { min: 1600, defaultMs: 1850, max: 2100 },
  P2: { min: 1200, defaultMs: 1400, max: 1600 },
};

export const PACE_PRESET_MULTIPLIERS: Readonly<Record<BroadcastPacePreset, number>> =
  BROADCAST_PACE_MULTIPLIERS;

export interface BroadcastUserPreferences {
  cameraIntensity: CameraIntensityMode;
  oddsMode: BroadcastOddsMode;
  pacePreset: BroadcastPacePreset;
  handedness: HandednessMode;
}

export const DEFAULT_BROADCAST_PREFERENCES: Readonly<BroadcastUserPreferences> = {
  cameraIntensity: 'balanced',
  oddsMode: 'broadcast',
  pacePreset: 'broadcast',
  handedness: 'right',
};

export interface BroadcastAudioBridge {
  setBroadcastTensionMix?(tension01: number, durationMs?: number): void;
  triggerPreRevealSilenceDrop?(silenceMs?: number): void;
  setTableCamAudioMorph?(active: boolean): void;
  playAnimalVocal?(mascotId: MascotId, mood: AnimalVocalMood, seatCompass?: SeatCompass): void | Promise<void>;
  playMicroTactileTick?(kind: MicroTactileTickKind): void | Promise<void>;
  syncAtmosphereAmbience?(mood: AtmosphereAmbienceMood): void;
}

export interface BroadcastCameraRequest {
  tier: CameraTier;
  priority?: BanterPriority;
  cutawayKind?: BroadcastCutawayKind;
  focusSeatOrId?: string;
  seatCompass?: SeatCompass;
  leanDirection?: -1 | 0 | 1;
  leanDeg?: number;
  holdMs?: number;
  blendMs?: number;
}

export interface BroadcastCameraDecision {
  accepted: boolean;
  reason:
    | 'applied'
    | 'steady_mode_suppressed'
    | 'tier2_cooldown_active'
    | 'table_cam_locked'
    | 'yielded_to_player';
  tier: CameraTier;
  cutawayKind: BroadcastCutawayKind | null;
  directorOwned: boolean;
  shotRequest: DirectorShotRequest | null;
  leanDeg: number;
  cooldownRemainingMs: number;
}

export interface BroadcastCameraState {
  tier: CameraTier;
  cutawayKind: BroadcastCutawayKind | null;
  directorOwned: boolean;
  focusSeatOrId: string | null;
  leanDeg: number;
  activeUntilMs: number;
  lastTier2AtMs: number;
  shotRequest: DirectorShotRequest | null;
  lastYieldAtMs: number;
}

export interface TableCamSnapshot {
  mode: TableCamMode;
  active: boolean;
  isLocked: boolean;
  tallyLabel: '' | '● OVERHEAD' | '● LOCKED';
  feltTacticalBloom: number;
  orientation: BroadcastOrientation;
  viewportWidth: number;
  viewportHeight: number;
}

export interface BanterCandidate {
  seatId: string;
  mascotId: MascotId;
  speakerName: string;
  /** Optional short archetype badge shown beside speaker name (NEVER appended to dialogue text!). */
  speakerBadge?: string | null;
  text: string;
  priority: BanterPriority;
  emphasisWord?: string;
  dwellMs?: number;
  tone?: 'neutral' | 'positive' | 'warning';
  vocalMood?: AnimalVocalMood;
  seatCompass?: SeatCompass;
}

export interface ActiveBanterItem {
  id: number;
  seatId: string;
  mascotId: MascotId;
  speakerName: string;
  speakerBadge?: string | null;
  text: string;
  emphasisWord: string | null;
  priority: BanterPriority;
  tone: 'neutral' | 'positive' | 'warning';
  startedAtMs: number;
  expiresAtMs: number;
  vocalMood?: AnimalVocalMood;
  seatCompass?: SeatCompass;
}

export interface BanterEnqueueResult {
  accepted: boolean;
  preempted: boolean;
  reason:
    | 'displayed'
    | 'seat_cooldown'
    | 'ambient_silence_budget'
    | 'active_line_protected'
    | 'empty_text';
  item: ActiveBanterItem | null;
}

export interface BroadcastChyronState {
  badge: string;
  detail: string;
  tone: 'gold' | 'crimson' | 'emerald' | 'neutral';
  priority: BanterPriority;
  startedAtMs: number;
  expiresAtMs: number;
  /** True for deep odds/outs/equity analytical readouts shown ONLY in `'analyst'` oddsMode. */
  analystOnly?: boolean;
  /** True for live probability/odds readouts suppressed in `'pure_felt'` oddsMode. */
  isOdds?: boolean;
}

export interface XRayTurningPoint {
  turnNumber: number;
  beforeWinPct: number;
  afterWinPct: number;
  actorName: string;
  actorMascotId?: MascotId;
  summary: string;
}

export interface XRayBluffConfession {
  mascotId: MascotId;
  speakerName: string;
  wasBluff: boolean;
  caption: string;
}

export interface XRayReplayStep {
  turnNumber: number;
  label: string;
  winPct: number;
  isTurningPoint?: boolean;
  revealedHands?: readonly BroadcastShowdownRevealedHand[];
  tableSnapshot?: unknown;
}

export interface BroadcastShowdownStanding {
  name: string;
  score: number;
  deltaText?: string;
  isWinner?: boolean;
}

export interface BroadcastShowdownRevealedHand {
  seatName: string;
  mascotId?: MascotId;
  cards: readonly string[];
  meldGroups?: readonly (readonly string[])[];
  layoffs?: readonly string[];
  deadwood?: readonly string[];
  deadwoodPts?: number;
}

export interface BroadcastShowdownGinBreakdown {
  outcome: string;
  knockerLabel: string;
  defenderLabel: string;
  layoffsLabel?: string;
}

export interface BroadcastShowdownState {
  active: boolean;
  winnerLabel: string;
  scoreSummary: string;
  canDealNextHand: boolean;
  xrayOpen: boolean;
  turningPoint: XRayTurningPoint | null;
  bluffConfessions: readonly XRayBluffConfession[];
  replaySteps: readonly XRayReplayStep[];
  selectedReplayIndex: number;
  isMatchOver?: boolean;
  showMatchActions?: boolean;
  fourColorSuits?: boolean;
  standings?: readonly BroadcastShowdownStanding[];
  revealedHands?: readonly BroadcastShowdownRevealedHand[];
  ginBreakdown?: BroadcastShowdownGinBreakdown | null;
  newlyUnlockedTitles?: readonly string[];
}

export interface BroadcastGameBugState {
  gameId: GameId;
  primaryText: string;
  secondaryText?: string;
  alertText?: string;
  isPulse?: boolean;
  isReady?: boolean;
  meterPct?: number;
  focusVignette?: boolean;
  hasTacticalChip?: boolean;
}

export interface BroadcastChromeState {
  orientation: BroadcastOrientation;
  handedness: HandednessMode;
  oddsMode: BroadcastOddsMode;
  tableCam: TableCamSnapshot;
  chyron: BroadcastChyronState | null;
  banter: ActiveBanterItem | null;
  showdown: BroadcastShowdownState | null;
  gameBug?: BroadcastGameBugState | null;
}

export interface VisibilityDocumentLike {
  readonly visibilityState: DocumentVisibilityState;
  addEventListener(type: 'visibilitychange', listener: () => void): void;
  removeEventListener(type: 'visibilitychange', listener: () => void): void;
}

export interface BeatLeaseStatus {
  active: boolean;
  beatId: string | null;
  expired: boolean;
  paused: boolean;
  leaseDeadlineMs: number;
  remainingMs: number;
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

/**
 * Enforces `oddsMode` visibility rules cleanly (`pure_felt` suppresses all live odds/analyst
 * readouts; `broadcast` suppresses `analystOnly`; `analyst` permits all telemetry).
 */
export function isChyronAllowedForOddsMode(
  chyron: Pick<BroadcastChyronState, 'analystOnly' | 'isOdds'> | null | undefined,
  oddsMode: BroadcastOddsMode,
): boolean {
  if (!chyron) return false;
  if (oddsMode === 'pure_felt') {
    return !chyron.analystOnly && !chyron.isOdds;
  }
  if (oddsMode === 'broadcast') {
    return !chyron.analystOnly;
  }
  return true;
}

/**
 * Enforces the hard `<= 52` character mobile banter ceiling cleanly on word boundaries
 * using canonical `fitBroadcastText` (zero duplicate clamping logic across pods).
 */
export function enforceMobileBanterLength(
  text: string,
  maxChars: number = BANTER_MAX_MOBILE_CHARS,
): string {
  if (Number.isFinite(maxChars) && Math.floor(maxChars) <= 0) return '';
  return fitBroadcastText(text, Number.isFinite(maxChars) ? maxChars : BANTER_MAX_MOBILE_CHARS);
}

/**
 * Enforces `<= 14` character frameless climax chyron badge budget via canonical `fitBroadcastText`.
 */
export function clampChyronBadge(
  badge: string,
  maxChars: number = CHYRON_MAX_BADGE_CHARS,
): string {
  if (Number.isFinite(maxChars) && Math.floor(maxChars) <= 0) return '';
  return fitBroadcastText(badge, Number.isFinite(maxChars) ? maxChars : CHYRON_MAX_BADGE_CHARS);
}

/**
 * Enforces `<= 28` character frameless climax chyron detail budget via canonical `fitBroadcastText`.
 */
export function clampChyronDetail(
  detail: string,
  maxChars: number = CHYRON_MAX_DETAIL_CHARS,
): string {
  if (Number.isFinite(maxChars) && Math.floor(maxChars) <= 0) return '';
  return fitBroadcastText(detail, Number.isFinite(maxChars) ? maxChars : CHYRON_MAX_DETAIL_CHARS);
}

const HIGH_IMPACT_WORDS =
  /^(Q♠|A♠|J♦|Queen|Queens|King|Kings|Ace|Aces|Gin|Undercut|Moon|Hearts|Hook|War|Bluff|Wild|Book|Trio|Sweep|Safe|Mine|Boom|Snap|Clocked|Trap|Fold|Raise|Check|Flush|Royal|Stolen)$/i;

/**
 * Picks 1 kinetic gold emphasis word from a short mobile banter line.
 * Splits cleanly across em-dashes (`—`) and en-dashes (`–`) so compound phrases
 * like `"4s—steady"` or `"up—bring"` highlight ONLY a single crisp token.
 */
export function pickEmphasisWord(text: string, explicitWord?: string): string | null {
  if (explicitWord && explicitWord.trim().length > 0) {
    const cleanExplicit = explicitWord.trim().split(/[—–]/)[0]?.trim() ?? '';
    if (cleanExplicit.length > 0 && text.toLowerCase().includes(cleanExplicit.toLowerCase())) {
      return cleanExplicit;
    }
  }
  const tokens = text.split(/[\s—–]+/).filter(Boolean);
  if (tokens.length === 0) return null;

  for (const tok of tokens) {
    const stripped = tok.replace(/^["'“”‘’(\[—–-]+|["'“”‘’)\],.!?;:—–-]+$/g, '');
    if (stripped.length >= 2 && HIGH_IMPACT_WORDS.test(stripped)) {
      return stripped;
    }
  }
  // Prefer an exclamatory or rank-like strong word (e.g. "4s", "Kings!"), else longest content token
  let best = '';
  for (let i = 0; i < tokens.length; i += 1) {
    const stripped = tokens[i].replace(/^["'“”‘’(\[—–-]+|["'“”‘’)\],.!?;:—–-]+$/g, '');
    if (stripped.length < 2) continue;
    if (/^(?:10|[2-9JQKA])s$/i.test(stripped)) {
      return stripped;
    }
    if (stripped.length < 3) continue;
    if (/[!?]$/.test(tokens[i]) && stripped.length >= 3) {
      return stripped;
    }
    if (stripped.length > best.length) {
      best = stripped;
    }
  }
  return best || null;
}

/**
 * Resolves strict mutual-exclusion between the Climax Chyron and Banter Rail on
 * compact `844x390` Landscape viewports so both NEVER occupy the felt simultaneously.
 */
export function resolveLandscapeSlotExclusion(
  orientation: BroadcastOrientation,
  chyron: BroadcastChyronState | null,
  banter: ActiveBanterItem | null,
): { chyron: BroadcastChyronState | null; banter: ActiveBanterItem | null } {
  if (orientation !== 'landscape' || !chyron || !banter) {
    return { chyron, banter };
  }
  const rank = (p: BanterPriority) => (p === 'P0' ? 3 : p === 'P1' ? 2 : 1);
  // Climax chyron wins ties in landscape so urgent score/state alerts never drop
  if (rank(chyron.priority) >= rank(banter.priority)) {
    return { chyron, banter: null };
  }
  return { chyron: null, banter };
}

// ---------------------------------------------------------------------------
// 1. Hybrid Table-Cam State Machine (Hold Momentary Peek vs Quick-Tap Lock)
// ---------------------------------------------------------------------------

export class TableCamController {
  private mode: TableCamMode = 'off';
  private orientation: BroadcastOrientation = 'portrait';
  private viewportWidth = 390;
  private viewportHeight = 844;
  private pointerActive = false;
  private pointerDownAtMs = 0;
  private wasLockedOnDown = false;
  private readonly holdThresholdMs: number;

  constructor(holdThresholdMs: number = TABLE_CAM_HOLD_THRESHOLD_MS) {
    this.holdThresholdMs = Math.max(80, holdThresholdMs);
  }

  public getSnapshot(): TableCamSnapshot {
    const active = this.mode !== 'off';
    const isLocked = this.mode === 'locked';
    return {
      mode: this.mode,
      active,
      isLocked,
      tallyLabel: this.mode === 'locked' ? '● LOCKED' : this.mode === 'momentary_peek' ? '● OVERHEAD' : '',
      feltTacticalBloom: active ? 1 : 0,
      orientation: this.orientation,
      viewportWidth: this.viewportWidth,
      viewportHeight: this.viewportHeight,
    };
  }

  public pointerDown(nowMs: number): TableCamSnapshot {
    const safeNow = Number.isFinite(nowMs) ? nowMs : 0;
    this.pointerActive = true;
    this.pointerDownAtMs = safeNow;
    this.wasLockedOnDown = this.mode === 'locked';
    if (this.mode === 'off') {
      this.mode = 'momentary_peek';
    }
    return this.getSnapshot();
  }

  public pointerUp(nowMs: number): TableCamSnapshot {
    if (!this.pointerActive) {
      return this.getSnapshot();
    }
    const safeNow = Number.isFinite(nowMs) ? nowMs : this.pointerDownAtMs;
    this.pointerActive = false;
    const heldMs = Math.max(0, safeNow - this.pointerDownAtMs);

    if (this.wasLockedOnDown) {
      // Any tap or release on an already-locked Table-Cam cleanly unlocks back to master table
      this.mode = 'off';
      this.wasLockedOnDown = false;
      return this.getSnapshot();
    }

    if (heldMs < this.holdThresholdMs) {
      // Quick tap (< 220ms) promotes momentary peek to hands-free LOCKED overhead
      this.mode = 'locked';
    } else {
      // Press-and-hold (>= 220ms) ends momentary peek cleanly when thumb lifts
      this.mode = 'off';
    }
    return this.getSnapshot();
  }

  public pointerCancel(): TableCamSnapshot {
    this.pointerActive = false;
    this.wasLockedOnDown = false;
    if (this.mode === 'momentary_peek') {
      this.mode = 'off';
    }
    return this.getSnapshot();
  }

  public toggleLock(): TableCamSnapshot {
    this.pointerActive = false;
    this.wasLockedOnDown = false;
    this.mode = this.mode === 'locked' ? 'off' : 'locked';
    return this.getSnapshot();
  }

  public release(): TableCamSnapshot {
    this.pointerActive = false;
    this.wasLockedOnDown = false;
    this.mode = 'off';
    return this.getSnapshot();
  }

  /**
   * Preserves `'locked'` Table-Cam cleanly across `Portrait <-> Landscape` rotations.
   */
  public setOrientation(
    orientation: BroadcastOrientation,
    viewport?: { width: number; height: number },
  ): TableCamSnapshot {
    this.orientation = orientation;
    if (viewport) {
      this.viewportWidth = Math.max(1, Math.round(viewport.width));
      this.viewportHeight = Math.max(1, Math.round(viewport.height));
    }
    return this.getSnapshot();
  }
}

// ---------------------------------------------------------------------------
// 2. 3-Tier Priority Banter Queue (P0 > P1 > P2, >=6s Cooldown, 850ms Air Pocket)
// ---------------------------------------------------------------------------

interface PendingExchangeReply {
  candidate: BanterCandidate;
  readyAtMs: number;
  paceScale: number;
}

export class BroadcastBanterQueue {
  private active: ActiveBanterItem | null = null;
  private pendingReply: PendingExchangeReply | null = null;
  private nextId = 1;
  private currentTurn = 0;
  private lastAmbientTurn = -Infinity;
  private readonly lastSeatSpokeAtMs = new Map<string, number>();

  public setTurnNumber(turnNumber: number): void {
    if (Number.isFinite(turnNumber) && turnNumber >= 0) {
      this.currentTurn = Math.trunc(turnNumber);
    }
  }

  public advanceTurn(): number {
    this.currentTurn += 1;
    return this.currentTurn;
  }

  public getTurnNumber(): number {
    return this.currentTurn;
  }

  public getActive(nowMs: number): ActiveBanterItem | null {
    this.tick(nowMs);
    return this.active ? { ...this.active } : null;
  }

  public hasPendingReply(): boolean {
    return this.pendingReply !== null;
  }

  public getPendingReplyReadyAtMs(): number | null {
    return this.pendingReply ? this.pendingReply.readyAtMs : null;
  }

  public getSeatCooldownRemainingMs(seatId: string, nowMs: number): number {
    const last = this.lastSeatSpokeAtMs.get(seatId);
    if (last === undefined) return 0;
    return Math.max(0, BANTER_SEAT_COOLDOWN_MS - (nowMs - last));
  }

  public tick(nowMs: number): ActiveBanterItem | null {
    if (this.active && nowMs >= this.active.expiresAtMs) {
      this.active = null;
    }
    if (!this.active && this.pendingReply && nowMs >= this.pendingReply.readyAtMs) {
      const pending = this.pendingReply;
      this.pendingReply = null;
      this.tryActivate(pending.candidate, nowMs, {
        paceScale: pending.paceScale,
        bypassAmbientBudget: true,
        isPendingExchangeReply: true,
      });
    }
    return this.active ? { ...this.active } : null;
  }

  public enqueue(
    candidate: BanterCandidate,
    nowMs: number,
    paceScale: number = 1.0,
  ): BanterEnqueueResult {
    this.tick(nowMs);
    return this.tryActivate(candidate, nowMs, { paceScale });
  }

  /**
   * 2-beat air-pocket cross-seat exchange sequencer:
   * Beat 1 (`primary`) displays cleanly -> 850ms silent air pocket -> Beat 2 (`reply`).
   */
  public enqueueExchange(
    primary: BanterCandidate,
    reply: BanterCandidate | undefined,
    nowMs: number,
    paceScale: number = 1.0,
    replyPaceScale: number = paceScale,
  ): BanterEnqueueResult {
    const first = this.enqueue(primary, nowMs, paceScale);
    if (!first.accepted || !first.item || !reply) {
      return first;
    }
    // Cross-seat reply enters after primary finishes + 850ms broadcast air-pocket gap
    this.pendingReply = {
      candidate: reply,
      readyAtMs: first.item.expiresAtMs + BANTER_EXCHANGE_AIR_POCKET_MS,
      paceScale: replyPaceScale,
    };
    return first;
  }

  public clear(): void {
    this.active = null;
    this.pendingReply = null;
  }

  public resetMatchState(): void {
    this.active = null;
    this.pendingReply = null;
    this.currentTurn = 0;
    this.lastAmbientTurn = -Infinity;
    this.lastSeatSpokeAtMs.clear();
  }

  private tryActivate(
    candidate: BanterCandidate,
    nowMs: number,
    opts?: { paceScale?: number; bypassAmbientBudget?: boolean; isPendingExchangeReply?: boolean },
  ): BanterEnqueueResult {
    const cleanText = enforceMobileBanterLength(candidate.text, BANTER_MAX_MOBILE_CHARS);
    if (!cleanText) {
      return { accepted: false, preempted: false, reason: 'empty_text', item: null };
    }

    // Hard per-seat cooldown (>= 6000ms)
    const cooldownLeft = this.getSeatCooldownRemainingMs(candidate.seatId, nowMs);
    if (cooldownLeft > 0) {
      return { accepted: false, preempted: false, reason: 'seat_cooldown', item: null };
    }

    // Routine silence budget: <= 1 ambient (P2) line per 3 turns
    if (
      candidate.priority === 'P2' &&
      !opts?.bypassAmbientBudget &&
      this.lastAmbientTurn !== -Infinity &&
      this.currentTurn - this.lastAmbientTurn < BANTER_AMBIENT_TURN_STRIDE
    ) {
      return { accepted: false, preempted: false, reason: 'ambient_silence_budget', item: null };
    }

    // Zero mid-sentence overwrite by routine plays (including during the 850ms air-pocket
    // between Beat 1 and Beat 2 of an active cross-seat exchange!):
    // ONLY a strictly higher-priority P0 climax can preempt an active P1/P2 line or armed air pocket!
    let preempted = false;
    if (this.active && nowMs < this.active.expiresAtMs) {
      const canPreempt = candidate.priority === 'P0' && this.active.priority !== 'P0';
      if (!canPreempt) {
        return { accepted: false, preempted: false, reason: 'active_line_protected', item: null };
      }
      preempted = true;
      // Clear any stale pending reply from the preempted lower-priority exchange
      this.pendingReply = null;
    } else if (this.pendingReply && !opts?.isPendingExchangeReply) {
      const canPreemptAirPocket =
        candidate.priority === 'P0' && this.pendingReply.candidate.priority !== 'P0';
      if (!canPreemptAirPocket) {
        return { accepted: false, preempted: false, reason: 'active_line_protected', item: null };
      }
      preempted = true;
      this.pendingReply = null;
    }

    const bounds = BANTER_DWELL_BOUNDS_MS[candidate.priority];
    const scaled =
      (candidate.dwellMs ?? bounds.defaultMs) * clamp(opts?.paceScale ?? 1.0, 0.75, 1.25);
    const dwellMs = Math.round(clamp(scaled, bounds.min, bounds.max));

    const cleanBadge = candidate.speakerBadge ? candidate.speakerBadge.trim().slice(0, 18) : null;
    const item: ActiveBanterItem = {
      id: this.nextId++,
      seatId: candidate.seatId,
      mascotId: candidate.mascotId,
      speakerName: candidate.speakerName,
      speakerBadge: cleanBadge || null,
      text: cleanText,
      emphasisWord: pickEmphasisWord(cleanText, candidate.emphasisWord),
      priority: candidate.priority,
      tone: candidate.tone ?? 'neutral',
      startedAtMs: nowMs,
      expiresAtMs: nowMs + dwellMs,
      vocalMood: candidate.vocalMood,
      seatCompass: candidate.seatCompass,
    };

    this.active = item;
    this.lastSeatSpokeAtMs.set(candidate.seatId, nowMs);
    if (candidate.priority === 'P2') {
      this.lastAmbientTurn = this.currentTurn;
    }
    return { accepted: true, preempted, reason: 'displayed', item: { ...item } };
  }
}

// ---------------------------------------------------------------------------
// 3. Mobile-Proof Lease-Based Beat Watchdog (Visibility-Aware Pause/Resume)
// ---------------------------------------------------------------------------

export class BeatLeaseWatchdog {
  private active = false;
  private beatId: string | null = null;
  private leaseDeadlineMs = 0;
  private paused = false;
  private pausedRemainingMs = 0;
  private expired = false;
  private readonly graceMs: number;
  private readonly onExpired?: (beatId: string) => void;

  constructor(opts?: { graceMs?: number; onExpired?: (beatId: string) => void }) {
    this.graceMs = Math.max(500, opts?.graceMs ?? BEAT_WATCHDOG_GRACE_MS);
    this.onExpired = opts?.onExpired;
  }

  public startBeat(beatId: string, plannedBeatMs: number, nowMs: number): BeatLeaseStatus {
    const duration = Math.max(0, Number.isFinite(plannedBeatMs) ? plannedBeatMs : 0);
    this.active = true;
    this.beatId = beatId;
    this.expired = false;
    this.leaseDeadlineMs = nowMs + duration + this.graceMs;
    if (this.paused) {
      this.pausedRemainingMs = duration + this.graceMs;
    }
    return this.getStatus(nowMs);
  }

  public renewHeartbeat(beatId: string, extendMs: number, nowMs: number): boolean {
    if (!this.active || this.beatId !== beatId || this.expired) return false;
    const ext = Math.max(0, Number.isFinite(extendMs) ? extendMs : 0) + this.graceMs;
    if (this.paused) {
      this.pausedRemainingMs = Math.max(this.pausedRemainingMs, ext);
    } else {
      this.leaseDeadlineMs = Math.max(this.leaseDeadlineMs, nowMs + ext);
    }
    return true;
  }

  public completeBeat(beatId?: string): void {
    if (beatId !== undefined && this.beatId !== beatId) return;
    this.active = false;
    this.beatId = null;
    this.expired = false;
    this.pausedRemainingMs = 0;
  }

  /**
   * Automatically freezes the lease countdown when mobile tabs/apps go to background
   * (`document.visibilityState === 'hidden'`) and extends cleanly upon resume.
   */
  public setDocumentHidden(hidden: boolean, nowMs: number): BeatLeaseStatus {
    const nextHidden = Boolean(hidden);
    if (nextHidden === this.paused) {
      return this.getStatus(nowMs);
    }
    if (nextHidden) {
      this.paused = true;
      if (this.active && !this.expired) {
        this.pausedRemainingMs = Math.max(0, this.leaseDeadlineMs - nowMs);
      }
    } else {
      this.paused = false;
      if (this.active && !this.expired) {
        this.leaseDeadlineMs = nowMs + this.pausedRemainingMs + BEAT_WATCHDOG_RESUME_BUFFER_MS;
      }
    }
    return this.getStatus(nowMs);
  }

  public check(nowMs: number): BeatLeaseStatus {
    if (!this.active) {
      return this.getStatus(nowMs);
    }
    if (this.paused) {
      return this.getStatus(nowMs);
    }
    if (!this.expired && nowMs >= this.leaseDeadlineMs) {
      this.expired = true;
      const expiredBeatId = this.beatId;
      this.active = false;
      if (expiredBeatId && this.onExpired) {
        this.onExpired(expiredBeatId);
      }
    }
    return this.getStatus(nowMs);
  }

  public tick(nowMs: number): BeatLeaseStatus {
    return this.check(nowMs);
  }

  public getStatus(nowMs: number): BeatLeaseStatus {
    const remainingMs = !this.active
      ? 0
      : this.paused
        ? this.pausedRemainingMs
        : Math.max(0, this.leaseDeadlineMs - nowMs);
    return {
      active: this.active,
      beatId: this.beatId,
      expired: this.expired,
      paused: this.paused,
      leaseDeadlineMs: this.leaseDeadlineMs,
      remainingMs,
    };
  }

  /**
   * Optional DOM helper for Round 2 browser mounting (keeps core class zero-DOM-coupled).
   */
  public attachDocumentVisibility(
    doc: VisibilityDocumentLike,
    clock: () => number = () => Date.now(),
  ): () => void {
    const sync = () => {
      this.setDocumentHidden(doc.visibilityState === 'hidden', clock());
    };
    sync();
    doc.addEventListener('visibilitychange', sync);
    return () => {
      doc.removeEventListener('visibilitychange', sync);
    };
  }
}

// ---------------------------------------------------------------------------
// 4. Adaptive Tempo Mirroring EMA (Human Decision Latency Tracker)
// ---------------------------------------------------------------------------

export class HumanTempoTracker {
  private emaMs: number;
  private sampleCount = 0;
  private readonly alpha: number;

  constructor(opts?: { initialEmaMs?: number; alpha?: number }) {
    this.emaMs = clamp(
      opts?.initialEmaMs ?? TEMPO_LATENCY_NEUTRAL_MS,
      TEMPO_LATENCY_MIN_MS,
      TEMPO_LATENCY_MAX_MS,
    );
    this.alpha = clamp(opts?.alpha ?? 0.25, 0.05, 0.8);
  }

  public recordDecisionLatency(latencyMs: number): number {
    if (!Number.isFinite(latencyMs) || latencyMs <= 0) {
      return this.emaMs;
    }
    const clamped = clamp(latencyMs, TEMPO_LATENCY_MIN_MS, TEMPO_LATENCY_MAX_MS);
    this.emaMs = this.alpha * clamped + (1 - this.alpha) * this.emaMs;
    this.sampleCount += 1;
    return this.emaMs;
  }

  public getEmaMs(): number {
    return this.emaMs;
  }

  public getSampleCount(): number {
    return this.sampleCount;
  }

  /**
   * Normalized [-1, +1] speed offset: -1 at fastest (400ms), 0 at neutral (1600ms), +1 at slowest (4000ms).
   */
  public getNormalizedTempoOffset(): number {
    if (this.emaMs <= TEMPO_LATENCY_NEUTRAL_MS) {
      return -(TEMPO_LATENCY_NEUTRAL_MS - this.emaMs) / (TEMPO_LATENCY_NEUTRAL_MS - TEMPO_LATENCY_MIN_MS);
    }
    return (this.emaMs - TEMPO_LATENCY_NEUTRAL_MS) / (TEMPO_LATENCY_MAX_MS - TEMPO_LATENCY_NEUTRAL_MS);
  }

  /**
   * Routine cadence scale strictly bounded to +/-15% (`[0.85, 1.15]`).
   */
  public getRoutineCadenceScale(): number {
    return clamp(1.0 + 0.15 * this.getNormalizedTempoOffset(), 0.85, 1.15);
  }

  /**
   * Camille (Chameleon) strong exploitative tempo mirror factor (`[0.82, 1.22]`).
   */
  public getCamilleMirrorFactor(): number {
    const offset = this.getNormalizedTempoOffset();
    if (offset < 0) {
      return clamp(1.0 + 0.18 * offset, 0.82, 1.0);
    }
    return clamp(1.0 + 0.22 * offset, 1.0, 1.22);
  }

  public getEffectiveCadenceScale(
    mascotId?: MascotId,
    pacePreset: BroadcastPacePreset = 'broadcast',
  ): number {
    const presetMul = PACE_PRESET_MULTIPLIERS[pacePreset] ?? 1.0;
    const mirror = mascotId === 'chameleon' ? this.getCamilleMirrorFactor() : this.getRoutineCadenceScale();
    return presetMul * mirror;
  }

  public reset(): void {
    this.emaMs = TEMPO_LATENCY_NEUTRAL_MS;
    this.sampleCount = 0;
  }
}

// ---------------------------------------------------------------------------
// 5. Unified Broadcast Control Room (`BroadcastDirector`)
// ---------------------------------------------------------------------------

function cutawayToShotPreset(kind: BroadcastCutawayKind): DirectorShotPreset {
  // Emit canonical v2.0 DirectorShotPreset values directly so Graphics Director's
  // bespoke framing & safe 2.5D yaw-cone clamps execute natively!
  switch (kind) {
    case 'eyes_over_cards':
      return 'eyes_over_cards';
    case 'macro_felt':
      return 'macro_felt';
    case 'whip_pan_chain':
      return 'whip_pan_chain';
    case 'table_cam':
      return 'table_cam';
  }
}

function compassToYawSign(compass?: SeatCompass, fallbackDir?: -1 | 0 | 1): number {
  if (fallbackDir !== undefined && fallbackDir !== 0) return fallbackDir;
  if (compass === 'west') return -1;
  if (compass === 'east') return 1;
  return 0;
}

export class BroadcastDirector {
  private prefs: BroadcastUserPreferences;
  private audioBridge: BroadcastAudioBridge | null = null;

  public readonly tableCam: TableCamController;
  public readonly banterQueue: BroadcastBanterQueue;
  public readonly watchdog: BeatLeaseWatchdog;
  public readonly tempoTracker: HumanTempoTracker;

  private camera: BroadcastCameraState = {
    tier: 0,
    cutawayKind: null,
    directorOwned: false,
    focusSeatOrId: null,
    leanDeg: 0,
    activeUntilMs: 0,
    lastTier2AtMs: -Infinity,
    shotRequest: null,
    lastYieldAtMs: -Infinity,
  };

  private chyron: BroadcastChyronState | null = null;
  private showdown: BroadcastShowdownState | null = null;
  private gameBug: BroadcastGameBugState | null = null;
  private lastTension01 = 0;
  private lastVoicedBanterId = 0;
  private voiceFoleyEnabled = true;
  private lastPortraitCutAtMs = -Infinity;
  private lastPortraitFocusSeatId: string | null = null;

  constructor(opts?: {
    preferences?: Partial<BroadcastUserPreferences>;
    audioBridge?: BroadcastAudioBridge | null;
    onBeatLeaseExpired?: (beatId: string) => void;
  }) {
    this.prefs = {
      ...DEFAULT_BROADCAST_PREFERENCES,
      ...opts?.preferences,
    };
    this.audioBridge = opts?.audioBridge ?? null;
    this.tableCam = new TableCamController(TABLE_CAM_HOLD_THRESHOLD_MS);
    this.banterQueue = new BroadcastBanterQueue();
    this.watchdog = new BeatLeaseWatchdog({
      graceMs: BEAT_WATCHDOG_GRACE_MS,
      onExpired: opts?.onBeatLeaseExpired,
    });
    this.tempoTracker = new HumanTempoTracker();
  }

  public setAudioBridge(bridge: BroadcastAudioBridge | null): void {
    this.audioBridge = bridge;
  }

  public getPreferences(): BroadcastUserPreferences {
    return { ...this.prefs };
  }

  public updatePreferences(patch: Partial<BroadcastUserPreferences>): BroadcastUserPreferences {
    if (patch.cameraIntensity) this.prefs.cameraIntensity = patch.cameraIntensity;
    if (patch.oddsMode) this.prefs.oddsMode = patch.oddsMode;
    if (patch.pacePreset) this.prefs.pacePreset = patch.pacePreset;
    if (patch.handedness) this.prefs.handedness = patch.handedness;
    return this.getPreferences();
  }

  public shouldShowLiveOdds(): boolean {
    return this.prefs.oddsMode !== 'pure_felt';
  }

  public shouldShowAnalystDetails(): boolean {
    return this.prefs.oddsMode === 'analyst';
  }

  public getCameraState(nowMs?: number): BroadcastCameraState {
    if (
      nowMs !== undefined &&
      this.camera.directorOwned &&
      this.camera.activeUntilMs > 0 &&
      nowMs >= this.camera.activeUntilMs
    ) {
      // Auto-settle back to Tier 0 Master Table once cutaway hold finishes
      this.camera = {
        ...this.camera,
        tier: 0,
        cutawayKind: null,
        directorOwned: false,
        focusSeatOrId: null,
        leanDeg: 0,
        activeUntilMs: 0,
        shotRequest: null,
      };
    }
    return {
      ...this.camera,
      shotRequest: this.camera.shotRequest ? { ...this.camera.shotRequest } : null,
    };
  }

  /**
   * 3-Tier Camera Intensity Budget:
   * - Tier 0: Rock-steady Master Table
   * - Tier 1: Subtle conversational lean (6..10 deg)
   * - Tier 2: Full cutaway (`eyes_over_cards`, `macro_felt`, `whip_pan_chain`, `table_cam`),
   *           strictly rate-limited to <= 1 full cutaway per 15s unless P0 climax.
   */
  public requestCameraShot(req: BroadcastCameraRequest, nowMs: number): BroadcastCameraDecision {
    this.getCameraState(nowMs);
    const tc = this.tableCam.getSnapshot();

    // Respect manual player Table-Cam unless the shot itself is `table_cam`
    if (tc.active && req.cutawayKind !== 'table_cam') {
      return {
        accepted: false,
        reason: 'table_cam_locked',
        tier: 2,
        cutawayKind: 'table_cam',
        directorOwned: false,
        shotRequest: null,
        leanDeg: 0,
        cooldownRemainingMs: this.getTier2CooldownRemainingMs(nowMs),
      };
    }

    // Tier 0: rock-steady Master Table reset
    if (req.tier === 0) {
      const shotRequest: DirectorShotRequest = {
        preset: 'seated',
        yawOffsetRad: 0,
        pitchOffsetRad: -0.06,
        zoomFactor: 0.94,
        blendMs: req.blendMs ?? 280,
        holdMs: 0,
      };
      this.camera = {
        ...this.camera,
        tier: 0,
        cutawayKind: null,
        directorOwned: false,
        focusSeatOrId: null,
        leanDeg: 0,
        activeUntilMs: 0,
        shotRequest,
      };
      return {
        accepted: true,
        reason: 'applied',
        tier: 0,
        cutawayKind: null,
        directorOwned: false,
        shotRequest,
        leanDeg: 0,
        cooldownRemainingMs: this.getTier2CooldownRemainingMs(nowMs),
      };
    }

    // Steady mode suppresses director-driven Tier 1 & Tier 2 cutaways (manual table_cam still allowed)
    if (this.prefs.cameraIntensity === 'steady' && req.cutawayKind !== 'table_cam') {
      return {
        accepted: false,
        reason: 'steady_mode_suppressed',
        tier: 0,
        cutawayKind: null,
        directorOwned: false,
        shotRequest: null,
        leanDeg: 0,
        cooldownRemainingMs: this.getTier2CooldownRemainingMs(nowMs),
      };
    }

    // Tier 1: Conversational subtle safe lean (strictly 6..10 deg)
    if (req.tier === 1) {
      const baseDeg = this.prefs.cameraIntensity === 'cinema' ? 9.5 : 7.0;
      const rawDeg = req.leanDeg ?? baseDeg;
      const magDeg = clamp(Math.abs(rawDeg), 6.0, 10.0);
      const inferredDir: -1 | 0 | 1 | undefined =
        req.leanDirection !== undefined
          ? req.leanDirection
          : req.leanDeg !== undefined && req.leanDeg < 0
            ? -1
            : undefined;
      const sign = compassToYawSign(req.seatCompass, inferredDir);
      const signedDeg = sign === 0 ? 0 : sign * magDeg;
      const yawRad = (signedDeg * Math.PI) / 180;
      const isNorthFocus = req.seatCompass === 'north' && sign === 0;
      const holdMs = Math.round(
        clamp(req.holdMs ?? 1200, 350, 2600) * PACE_PRESET_MULTIPLIERS[this.prefs.pacePreset],
      );
      const shotRequest: DirectorShotRequest = {
        preset: 'seated',
        focusSeatOrId: req.focusSeatOrId,
        yawOffsetRad: yawRad,
        pitchOffsetRad: isNorthFocus ? -0.075 : -0.065,
        zoomFactor: isNorthFocus ? 0.90 : 0.92,
        blendMs: req.blendMs ?? 320,
        holdMs,
      };
      this.camera = {
        ...this.camera,
        tier: 1,
        cutawayKind: null,
        directorOwned: true,
        focusSeatOrId: req.focusSeatOrId ?? null,
        leanDeg: signedDeg,
        activeUntilMs: nowMs + holdMs,
        shotRequest,
      };
      return {
        accepted: true,
        reason: 'applied',
        tier: 1,
        cutawayKind: null,
        directorOwned: true,
        shotRequest,
        leanDeg: signedDeg,
        cooldownRemainingMs: this.getTier2CooldownRemainingMs(nowMs),
      };
    }

    // Tier 2: Full Broadcast Cutaway (strictly <= 1 per 15s unless P0 climax or explicit manual table_cam)
    const cutawayKind: BroadcastCutawayKind = req.cutawayKind ?? 'macro_felt';
    const isP0Climax = req.priority === 'P0';
    const isManualTableCam = cutawayKind === 'table_cam' && tc.active;
    const cooldownLeft = this.getTier2CooldownRemainingMs(nowMs);

    if (!isP0Climax && !isManualTableCam && cooldownLeft > 0) {
      return {
        accepted: false,
        reason: 'tier2_cooldown_active',
        tier: this.camera.tier,
        cutawayKind: this.camera.cutawayKind,
        directorOwned: this.camera.directorOwned,
        shotRequest: null,
        leanDeg: this.camera.leanDeg,
        cooldownRemainingMs: cooldownLeft,
      };
    }

    const intensityHoldMul = this.prefs.cameraIntensity === 'cinema' ? 1.15 : 1.0;
    const baseHold = (req.holdMs ?? (isP0Climax ? 1850 : 1350)) * intensityHoldMul;
    const holdMs = Math.round(
      clamp(baseHold, 400, 3200) * PACE_PRESET_MULTIPLIERS[this.prefs.pacePreset],
    );
    const shotRequest: DirectorShotRequest = {
      preset: cutawayToShotPreset(cutawayKind),
      focusSeatOrId: req.focusSeatOrId,
      blendMs:
        req.blendMs ??
        (cutawayKind === 'whip_pan_chain' ? 180 : cutawayKind === 'table_cam' ? 240 : 320),
      holdMs: isManualTableCam ? 0 : holdMs,
    };
    this.camera = {
      tier: 2,
      cutawayKind,
      directorOwned: !isManualTableCam,
      focusSeatOrId: req.focusSeatOrId ?? null,
      leanDeg: 0,
      activeUntilMs: isManualTableCam ? 0 : nowMs + holdMs,
      lastTier2AtMs: isManualTableCam ? this.camera.lastTier2AtMs : nowMs,
      shotRequest,
      lastYieldAtMs: this.camera.lastYieldAtMs,
    };

    return {
      accepted: true,
      reason: 'applied',
      tier: 2,
      cutawayKind,
      directorOwned: !isManualTableCam,
      shotRequest,
      leanDeg: 0,
      cooldownRemainingMs: isManualTableCam ? this.getTier2CooldownRemainingMs(nowMs) : TIER2_CUTAWAY_COOLDOWN_MS,
    };
  }

  public getTier2CooldownRemainingMs(nowMs: number): number {
    if (!Number.isFinite(this.camera.lastTier2AtMs)) return 0;
    return Math.max(0, TIER2_CUTAWAY_COOLDOWN_MS - (nowMs - this.camera.lastTier2AtMs));
  }

  public getPortraitCutMinHoldMs(): number {
    return this.prefs.cameraIntensity === 'cinema'
      ? PORTRAIT_RIVAL_MIN_HOLD_CINEMA_MS
      : PORTRAIT_RIVAL_MIN_HOLD_MS;
  }

  /**
   * Active Portrait TV Broadcast Rival Glide vs. Landscape CinemaScope Framing:
   * - Portrait (`390x844`): actively glides onto the thinking/playing rival (`eyes_over_cards`,
   *   `blendMs: 320..420`) with anti-nausea minimum shot hold so opponents feel alive & close!
   * - Landscape (`844x390`): preserves wide side-by-side CinemaScope framing with subtler
   *   Tier 1 lateral leans (`6..10 deg`) on side rivals (full close-in only on dramatic beats).
   * - Steady mode & active manual Table-Cam cleanly suppress all director movement.
   */
  public requestPortraitRivalFocus(
    req: {
      focusSeatOrId: string;
      seatCompass: SeatCompass;
      isDramatic?: boolean;
      holdMs?: number;
      blendMs?: number;
    },
    nowMs: number,
  ): BroadcastCameraDecision {
    this.getCameraState(nowMs);
    const tc = this.tableCam.getSnapshot();

    if (tc.active) {
      return {
        accepted: false,
        reason: 'table_cam_locked',
        tier: 2,
        cutawayKind: 'table_cam',
        directorOwned: false,
        shotRequest: null,
        leanDeg: 0,
        cooldownRemainingMs: this.getTier2CooldownRemainingMs(nowMs),
      };
    }

    if (this.prefs.cameraIntensity === 'steady') {
      return {
        accepted: false,
        reason: 'steady_mode_suppressed',
        tier: 0,
        cutawayKind: null,
        directorOwned: false,
        shotRequest: null,
        leanDeg: 0,
        cooldownRemainingMs: this.getTier2CooldownRemainingMs(nowMs),
      };
    }

    // Wide CinemaScope (Mobile Landscape 844x390 OR Desktop >= 900px widescreen):
    // preserve side-by-side rivals with gentle Tier 1 lateral leans (close-in only on dramatic beats)!
    const isWideCinemaViewport =
      tc.orientation === 'landscape' ||
      (tc.viewportWidth >= 900 && tc.viewportWidth > tc.viewportHeight);
    if (isWideCinemaViewport) {
      const leanDir: -1 | 0 | 1 =
        req.seatCompass === 'west' ? -1 : req.seatCompass === 'east' ? 1 : 0;
      if (req.isDramatic) {
        return this.requestCameraShot(
          {
            tier: 2,
            priority: 'P1',
            cutawayKind: 'eyes_over_cards',
            focusSeatOrId: req.focusSeatOrId,
            seatCompass: req.seatCompass,
            blendMs: clamp(req.blendMs ?? 360, 320, 420),
            holdMs: req.holdMs ?? 1250,
          },
          nowMs,
        );
      }
      return this.requestCameraShot(
        {
          tier: 1,
          focusSeatOrId: req.focusSeatOrId,
          seatCompass: req.seatCompass,
          leanDirection: leanDir,
          blendMs: clamp(req.blendMs ?? 340, 280, 420),
          holdMs: req.holdMs ?? 1100,
        },
        nowMs,
      );
    }

    // Portrait TV Storytelling: smooth active rival close-in with anti-nausea minShotHoldMs
    // Track `lastPortraitFocusSeatId` independently of transient landing resets so fast multi-CPU waves never whiplash!
    const minHoldMs = this.getPortraitCutMinHoldMs();
    const isSwitchingSeat =
      this.lastPortraitFocusSeatId !== null &&
      this.lastPortraitFocusSeatId !== req.focusSeatOrId;
    const elapsedSinceCut = Number.isFinite(this.lastPortraitCutAtMs)
      ? Math.max(0, nowMs - this.lastPortraitCutAtMs)
      : Infinity;
    if (isSwitchingSeat && !req.isDramatic && elapsedSinceCut < minHoldMs) {
      return {
        accepted: false,
        reason: 'tier2_cooldown_active',
        tier: this.camera.tier,
        cutawayKind: this.camera.cutawayKind,
        directorOwned: this.camera.directorOwned,
        shotRequest: null,
        leanDeg: this.camera.leanDeg,
        cooldownRemainingMs: Math.ceil(minHoldMs - elapsedSinceCut),
      };
    }

    const blendMs = Math.round(
      clamp(
        req.blendMs ?? (this.prefs.cameraIntensity === 'cinema' ? 340 : 380),
        320,
        420,
      ),
    );
    const holdMs = Math.round(
      clamp(req.holdMs ?? (req.isDramatic ? 1650 : 1250), 550, 2600) *
        PACE_PRESET_MULTIPLIERS[this.prefs.pacePreset],
    );
    const shotRequest: DirectorShotRequest = {
      preset: 'eyes_over_cards',
      focusSeatOrId: req.focusSeatOrId,
      blendMs,
      holdMs,
    };

    this.lastPortraitCutAtMs = nowMs;
    this.lastPortraitFocusSeatId = req.focusSeatOrId;
    this.camera = {
      ...this.camera,
      tier: 2,
      cutawayKind: 'eyes_over_cards',
      directorOwned: true,
      focusSeatOrId: req.focusSeatOrId,
      leanDeg: 0,
      activeUntilMs: nowMs + holdMs,
      shotRequest,
    };

    return {
      accepted: true,
      reason: 'applied',
      tier: 2,
      cutawayKind: 'eyes_over_cards',
      directorOwned: true,
      shotRequest,
      leanDeg: 0,
      cooldownRemainingMs: 0,
    };
  }

  /**
   * Post-Release Card Landing Focus:
   * - High-impact clashes, steals, books, Queen drops & completed tricks punch onto `macro_felt`.
   * - Routine landings glide smoothly straight back to tight Hero Table (`tier: 0`, `directorOwned: false`)
   *   so the player sees the card land cleanly on the felt!
   */
  public requestCardLandingFocus(
    req: { isHighImpact: boolean; holdMs?: number; blendMs?: number },
    nowMs: number,
  ): BroadcastCameraDecision {
    this.getCameraState(nowMs);
    const tc = this.tableCam.getSnapshot();

    if (tc.active) {
      return {
        accepted: false,
        reason: 'table_cam_locked',
        tier: 2,
        cutawayKind: 'table_cam',
        directorOwned: false,
        shotRequest: null,
        leanDeg: 0,
        cooldownRemainingMs: this.getTier2CooldownRemainingMs(nowMs),
      };
    }

    if (this.prefs.cameraIntensity === 'steady') {
      return {
        accepted: false,
        reason: 'steady_mode_suppressed',
        tier: 0,
        cutawayKind: null,
        directorOwned: false,
        shotRequest: null,
        leanDeg: 0,
        cooldownRemainingMs: this.getTier2CooldownRemainingMs(nowMs),
      };
    }

    if (req.isHighImpact) {
      const holdMs = Math.round(
        clamp(req.holdMs ?? 860, 420, 1800) * PACE_PRESET_MULTIPLIERS[this.prefs.pacePreset],
      );
      const blendMs = Math.round(clamp(req.blendMs ?? 280, 200, 380));
      const shotRequest: DirectorShotRequest = {
        preset: 'macro_felt',
        blendMs,
        holdMs,
      };
      this.lastPortraitCutAtMs = nowMs;
      this.camera = {
        ...this.camera,
        tier: 2,
        cutawayKind: 'macro_felt',
        directorOwned: true,
        focusSeatOrId: null,
        leanDeg: 0,
        activeUntilMs: nowMs + holdMs,
        shotRequest,
      };
      return {
        accepted: true,
        reason: 'applied',
        tier: 2,
        cutawayKind: 'macro_felt',
        directorOwned: true,
        shotRequest,
        leanDeg: 0,
        cooldownRemainingMs: 0,
      };
    }

    return this.requestCameraShot({ tier: 0, blendMs: req.blendMs ?? 320 }, nowMs);
  }

  /**
   * Instant 1-frame player yield: any player tap/drag immediately cancels active
   * director-driven cutaways and hands the camera cleanly back to Master Table,
   * without corrupting an explicit player-owned locked Table-Cam view.
   */
  public notifyPlayerInteraction(nowMs: number): BroadcastCameraDecision {
    const tc = this.tableCam.getSnapshot();
    if (tc.active && !this.camera.directorOwned) {
      return {
        accepted: false,
        reason: 'table_cam_locked',
        tier: 2,
        cutawayKind: 'table_cam',
        directorOwned: false,
        shotRequest: this.camera.shotRequest ? { ...this.camera.shotRequest } : null,
        leanDeg: 0,
        cooldownRemainingMs: this.getTier2CooldownRemainingMs(nowMs),
      };
    }

    const wasDirectorOwned = this.camera.directorOwned;
    this.lastPortraitFocusSeatId = null;
    this.camera = {
      ...this.camera,
      tier: 0,
      cutawayKind: null,
      directorOwned: false,
      focusSeatOrId: null,
      leanDeg: 0,
      activeUntilMs: 0,
      shotRequest: null,
      lastYieldAtMs: nowMs,
    };
    return {
      accepted: wasDirectorOwned,
      reason: 'yielded_to_player',
      tier: 0,
      cutawayKind: null,
      directorOwned: false,
      shotRequest: null,
      leanDeg: 0,
      cooldownRemainingMs: this.getTier2CooldownRemainingMs(nowMs),
    };
  }

  // --- Hybrid Table-Cam Handlers (coupled cleanly to Camera State & Table-Cam Audio Morph) ---

  private syncCameraWithTableCam(prev: TableCamSnapshot, next: TableCamSnapshot): void {
    if (!prev.active && next.active) {
      // Player-owned Table-Cam immediately supersedes any active director cutaway
      this.camera = {
        ...this.camera,
        tier: 2,
        cutawayKind: 'table_cam',
        directorOwned: false,
        focusSeatOrId: null,
        leanDeg: 0,
        activeUntilMs: 0,
        shotRequest: { preset: 'table_cam', blendMs: 240, holdMs: 0 },
      };
      this.audioBridge?.setTableCamAudioMorph?.(true);
    } else if (prev.active && !next.active) {
      if (this.camera.cutawayKind === 'table_cam' && !this.camera.directorOwned) {
        this.camera = {
          ...this.camera,
          tier: 0,
          cutawayKind: null,
          directorOwned: false,
          focusSeatOrId: null,
          leanDeg: 0,
          activeUntilMs: 0,
          shotRequest: { preset: 'seated', blendMs: 240, holdMs: 0 },
        };
      }
      this.audioBridge?.setTableCamAudioMorph?.(false);
    }
  }

  public onTableCamPointerDown(nowMs: number): TableCamSnapshot {
    const prev = this.tableCam.getSnapshot();
    const next = this.tableCam.pointerDown(nowMs);
    this.syncCameraWithTableCam(prev, next);
    return next;
  }

  public onTableCamPointerUp(nowMs: number): TableCamSnapshot {
    const prev = this.tableCam.getSnapshot();
    const next = this.tableCam.pointerUp(nowMs);
    if (!prev.isLocked && next.isLocked) {
      void this.audioBridge?.playMicroTactileTick?.('table_cam_lock');
    }
    this.syncCameraWithTableCam(prev, next);
    return next;
  }

  public onTableCamPointerCancel(): TableCamSnapshot {
    const prev = this.tableCam.getSnapshot();
    const next = this.tableCam.pointerCancel();
    this.syncCameraWithTableCam(prev, next);
    return next;
  }

  public onTableCamToggleLock(): TableCamSnapshot {
    const prev = this.tableCam.getSnapshot();
    const next = this.tableCam.toggleLock();
    this.syncCameraWithTableCam(prev, next);
    if (next.isLocked) {
      void this.audioBridge?.playMicroTactileTick?.('table_cam_lock');
    }
    return next;
  }

  public setVoiceFoleyEnabled(enabled: boolean): void {
    this.voiceFoleyEnabled = Boolean(enabled);
  }

  public isVoiceFoleyEnabled(): boolean {
    return this.voiceFoleyEnabled;
  }

  public recordHumanLatency(latencyMs: number): number {
    return this.tempoTracker.recordDecisionLatency(latencyMs);
  }

  public setOrientation(
    orientation: BroadcastOrientation,
    viewport?: { width: number; height: number },
  ): TableCamSnapshot {
    return this.onOrientationChange(orientation, viewport);
  }

  public resetMatchPresentation(): void {
    this.chyron = null;
    this.showdown = null;
    this.gameBug = null;
    this.banterQueue.resetMatchState();
    this.watchdog.completeBeat();
    const prevTc = this.tableCam.getSnapshot();
    const nextTc = this.tableCam.release();
    this.syncCameraWithTableCam(prevTc, nextTc);
    this.lastPortraitCutAtMs = -Infinity;
    this.lastPortraitFocusSeatId = null;
    this.camera = {
      tier: 0,
      cutawayKind: null,
      directorOwned: false,
      focusSeatOrId: null,
      leanDeg: 0,
      activeUntilMs: 0,
      lastTier2AtMs: -Infinity,
      shotRequest: null,
      lastYieldAtMs: -Infinity,
    };
    this.setTension(0, 220);
  }

  public onOrientationChange(
    orientation: BroadcastOrientation,
    viewport?: { width: number; height: number },
  ): TableCamSnapshot {
    return this.tableCam.setOrientation(orientation, viewport);
  }

  // --- Banter & Chyron Orchestration ---

  private emitBanterVocalOnce(item: ActiveBanterItem | null): void {
    if (!this.voiceFoleyEnabled || !item || !item.vocalMood || item.id === this.lastVoicedBanterId) {
      return;
    }
    this.lastVoicedBanterId = item.id;
    void this.audioBridge?.playAnimalVocal?.(item.mascotId, item.vocalMood, item.seatCompass);
  }

  public enqueueBanter(candidate: BanterCandidate, nowMs: number): BanterEnqueueResult {
    const paceScale = this.tempoTracker.getEffectiveCadenceScale(
      candidate.mascotId,
      this.prefs.pacePreset,
    );
    const res = this.banterQueue.enqueue(candidate, nowMs, paceScale);
    if (res.accepted && res.item) {
      this.emitBanterVocalOnce(res.item);
    }
    return res;
  }

  public enqueueBanterExchange(
    primary: BanterCandidate,
    reply: BanterCandidate | undefined,
    nowMs: number,
  ): BanterEnqueueResult {
    const paceScale = this.tempoTracker.getEffectiveCadenceScale(
      primary.mascotId,
      this.prefs.pacePreset,
    );
    const replyPaceScale = reply
      ? this.tempoTracker.getEffectiveCadenceScale(reply.mascotId, this.prefs.pacePreset)
      : paceScale;
    const res = this.banterQueue.enqueueExchange(primary, reply, nowMs, paceScale, replyPaceScale);
    if (res.accepted && res.item) {
      this.emitBanterVocalOnce(res.item);
    }
    return res;
  }

  public showChyron(
    opts: {
      badge: string;
      detail: string;
      tone?: BroadcastChyronState['tone'];
      priority?: BanterPriority;
      durationMs?: number;
      analystOnly?: boolean;
      isOdds?: boolean;
    },
    nowMs: number,
  ): BroadcastChyronState | null {
    if (!isChyronAllowedForOddsMode(opts, this.prefs.oddsMode)) {
      return null;
    }
    const priority = opts.priority ?? 'P1';
    const badge = clampChyronBadge(opts.badge, CHYRON_MAX_BADGE_CHARS);
    const detail = clampChyronDetail(opts.detail, CHYRON_MAX_DETAIL_CHARS);
    const dur = Math.round(
      clamp(opts.durationMs ?? (priority === 'P0' ? 2600 : 1900), 900, 4200) *
        PACE_PRESET_MULTIPLIERS[this.prefs.pacePreset],
    );
    this.chyron = {
      badge,
      detail,
      tone: opts.tone ?? 'gold',
      priority,
      startedAtMs: nowMs,
      expiresAtMs: nowMs + dur,
      analystOnly: Boolean(opts.analystOnly),
      isOdds: Boolean(opts.isOdds),
    };
    return { ...this.chyron };
  }

  public clearChyron(): void {
    this.chyron = null;
  }

  // --- Tension, Silence Drop & Atmosphere Audio Sync ---

  public setTension(tension01: number, durationMs = 450): number {
    this.lastTension01 = clamp(tension01, 0, 1);
    this.audioBridge?.setBroadcastTensionMix?.(this.lastTension01, durationMs);
    return this.lastTension01;
  }

  public getTension(): number {
    return this.lastTension01;
  }

  public triggerClimaxSilenceDrop(silenceMs = 300): void {
    this.audioBridge?.triggerPreRevealSilenceDrop?.(silenceMs);
  }

  public syncAtmosphere(mood: DirectorAtmosphereMood): void {
    this.audioBridge?.syncAtmosphereAmbience?.({
      rainIntensity: mood.rainIntensity,
      hearthFlare: mood.hearthFlare,
      causticPulse: mood.causticPulse,
      sunbeamWarmth: mood.sunbeamWarmth,
    });
  }

  public setGameBug(bug: BroadcastGameBugState | null): void {
    this.gameBug = bug ? { ...bug } : null;
  }

  public getGameBug(): BroadcastGameBugState | null {
    return this.gameBug ? { ...this.gameBug } : null;
  }

  // --- On-Table Showdown & 1-Tap X-Ray Turning Point State ---

  public setShowdownState(state: BroadcastShowdownState | null): void {
    if (!state) {
      this.showdown = null;
      return;
    }
    const maxIdx = Math.max(0, state.replaySteps.length - 1);
    this.showdown = {
      ...state,
      selectedReplayIndex: Math.trunc(clamp(state.selectedReplayIndex, 0, maxIdx)),
    };
  }

  public toggleShowdownXRay(): BroadcastShowdownState | null {
    if (!this.showdown) return null;
    this.showdown = {
      ...this.showdown,
      xrayOpen: !this.showdown.xrayOpen,
    };
    return { ...this.showdown };
  }

  public scrubShowdownReplay(stepIndex: number): BroadcastShowdownState | null {
    if (!this.showdown || this.showdown.replaySteps.length === 0) return this.showdown;
    const maxIdx = this.showdown.replaySteps.length - 1;
    const clamped = Math.trunc(clamp(stepIndex, 0, maxIdx));
    if (clamped !== this.showdown.selectedReplayIndex) {
      this.showdown = {
        ...this.showdown,
        selectedReplayIndex: clamped,
      };
      void this.audioBridge?.playMicroTactileTick?.('scrub_detent');
    }
    return { ...this.showdown };
  }

  // --- Tick & Render State Snapshot ---

  public tick(nowMs: number): BroadcastChromeState {
    this.getCameraState(nowMs);
    this.watchdog.check(nowMs);
    if (this.chyron && nowMs >= this.chyron.expiresAtMs) {
      this.chyron = null;
    }
    const visibleChyron =
      this.chyron && isChyronAllowedForOddsMode(this.chyron, this.prefs.oddsMode)
        ? { ...this.chyron }
        : null;
    const rawBanter = this.banterQueue.getActive(nowMs);
    this.emitBanterVocalOnce(rawBanter);
    const tableCam = this.tableCam.getSnapshot();
    const resolved = resolveLandscapeSlotExclusion(
      tableCam.orientation,
      visibleChyron,
      rawBanter,
    );

    return {
      orientation: tableCam.orientation,
      handedness: this.prefs.handedness,
      oddsMode: this.prefs.oddsMode,
      tableCam,
      chyron: resolved.chyron,
      banter: resolved.banter,
      showdown: this.showdown
        ? {
            ...this.showdown,
            turningPoint: this.showdown.turningPoint ? { ...this.showdown.turningPoint } : null,
            bluffConfessions: this.showdown.bluffConfessions.map((c) => ({ ...c })),
            replaySteps: this.showdown.replaySteps.map((s) => ({ ...s })),
            standings: this.showdown.standings?.map((st) => ({ ...st })),
            revealedHands: this.showdown.revealedHands?.map((rh) => ({
              ...rh,
              cards: [...rh.cards],
            })),
            ginBreakdown: this.showdown.ginBreakdown ? { ...this.showdown.ginBreakdown } : null,
            newlyUnlockedTitles: this.showdown.newlyUnlockedTitles
              ? [...this.showdown.newlyUnlockedTitles]
              : undefined,
          }
        : null,
      gameBug: this.gameBug ? { ...this.gameBug } : null,
    };
  }

  public getRenderState(nowMs: number): BroadcastChromeState {
    return this.tick(nowMs);
  }
}

export function createBroadcastDirector(opts?: {
  preferences?: Partial<BroadcastUserPreferences>;
  audioBridge?: BroadcastAudioBridge | null;
  onBeatLeaseExpired?: (beatId: string) => void;
}): BroadcastDirector {
  return new BroadcastDirector(opts);
}
