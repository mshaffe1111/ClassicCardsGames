import type { Card, GameId, HandednessMode, MascotId, SeatCompass6Max } from '../core/types';
import { MASCOTS_CATALOG } from '../core/catalog';
import {
  ACTION_STATEMENT_MAX_CHARS,
  BROADCAST_PACE_MULTIPLIERS,
  CHYRON_BADGE_MAX_CHARS,
  CHYRON_DETAIL_MAX_CHARS,
  MOBILE_ACTIVE_BANTER_MAX_CHARS,
  TABLE_CAM_HOLD_THRESHOLD_MS as CANONICAL_TABLE_CAM_HOLD_THRESHOLD_MS,
  WIDE_RARE_MAX_HOLD_MS,
  type ActionStatementOutcomeKind,
  type ActionStatementPhase,
  type ActionStatementSpec,
  normalizeBroadcastStyleId,
  type ActionStatementTone,
  type BroadcastOddsMode,
  type BroadcastPacePreset,
  type BroadcastStyleId,
  type NorthStarBroadcastTelemetry,
  type PreActionThinkTier,
  type TelevisedBroadcastStyleId,
  type TvBroadcastDirectorSpec,
  type TvBroadcastStyleId,
  type TvChannelIdentity,
  type TvDramaMomentKind,
  type TvLowerThirdStatCard,
  type TvMatchupBumperSpec,
  type TvReactionCutawaySpec,
  type TvSplitVariant,
} from '../games/BroadcastTelemetryContract';
import { fitBroadcastText } from '../games/BroadcastTelemetryEngine';
import {
  getDefaultDiagonalCutLine,
  type DiagonalSplitCutLine,
  type DirectorAtmosphereMood,
  type DirectorShotPreset,
  type DirectorShotRequest,
  type NormalizedViewportRect,
  type SplitScreenLayout,
} from '../scene/DirectorVisualContract';
import type {
  AnimalVocalMood,
  AtmosphereAmbienceMood,
  MicroTactileTickKind,
  SeatCompass,
} from '../audio';

export type BroadcastSeatCompass = SeatCompass | SeatCompass6Max;

export function normalizeToCardinalCompass(compass?: BroadcastSeatCompass): SeatCompass {
  if (compass === 'west_near' || compass === 'west_far' || compass === 'west') return 'west';
  if (compass === 'east_near' || compass === 'east_far' || compass === 'east') return 'east';
  if (compass === 'south') return 'south';
  return 'north';
}

export type CameraIntensityMode = 'cinema' | 'balanced' | 'steady';
export type { BroadcastOddsMode, BroadcastPacePreset };
export type BroadcastOrientation = 'portrait' | 'landscape';

export type CameraTier = 0 | 1 | 2;
export type BroadcastCameraViewMode =
  | 'tv_broadcast'
  | 'head_turn_pov'
  | 'classic_seated'
  | 'overhead';

export function resolveBroadcastCameraViewMode(
  cameraMode: string | undefined,
  cameraIntensity: CameraIntensityMode,
  tableCamActive = false,
): BroadcastCameraViewMode {
  if (tableCamActive || cameraMode === 'topdown' || cameraMode === 'overhead') return 'overhead';
  if (cameraMode === 'head_turn_pov' || cameraMode === 'pov') return 'head_turn_pov';
  if (cameraIntensity === 'steady' || cameraMode === 'classic' || cameraMode === 'classic_seated') {
    return 'classic_seated';
  }
  return 'tv_broadcast';
}

export type HeadTurnPovTargetKind =
  | 'west'
  | 'west_near'
  | 'west_far'
  | 'north'
  | 'east_far'
  | 'east_near'
  | 'east'
  | 'felt_center'
  | 'hero_hand';

export interface HeadTurnPovState {
  readonly active: boolean;
  readonly targetKind: HeadTurnPovTargetKind;
  readonly focusSeatOrId: string | null;
  /** Seated neck yaw in radians (negative = glancing left toward West, positive = right toward East; orientation + rival-count clamped!). */
  readonly headYawRad: number;
  /** Seated neck pitch in radians (negative = nodding down toward felt/cards, positive = slight chin lift to rival's eyes). */
  readonly headPitchRad: number;
  /** Subtle vestibulo-ocular head-bank roll in radians (clamped ±0.021 rad / ±1.2° for organic human neck arc). */
  readonly headRollRad: number;
  /** Proportional biological saccade-lead ease-out turn duration in ms (`320–560ms` — zero robotic spin or abrupt snap!). */
  readonly turnDurationMs: number;
  /** Always true in POV mode: camera position stays 100% locked at seated human eye anchor (ZERO boom orbit!). */
  readonly fixedEyeAnchor: true;
  readonly updatedAtMs: number;
}

/** `[Stage 3 #14 WORST]` Orientation & rival-count-aware Head-Turn POV yaw clamps (1:1 synced with `TableStage.ts`!):
 * - Portrait 2P (`412×915`/`448×998`, half-hFOV `~0.208 rad`): `±0.16 rad` (`±9.2°`) keeps North rival & chair anchored in frame!
 * - Portrait 3P–6P: `±0.44 rad`; Wide 2P: `±0.38 rad`; Wide 3P–6P: `±0.48 rad`. */
export const HEAD_TURN_POV_MAX_YAW_RAD = 0.48;
export const HEAD_TURN_POV_PORTRAIT_2P_MAX_YAW_RAD = 0.16;
export const HEAD_TURN_POV_PORTRAIT_MULTI_MAX_YAW_RAD = 0.44;
export const HEAD_TURN_POV_LANDSCAPE_2P_MAX_YAW_RAD = 0.38;
export const HEAD_TURN_POV_MAX_PITCH_DOWN_RAD = -0.34;
export const HEAD_TURN_POV_MAX_PITCH_UP_RAD = 0.14;
export const HEAD_TURN_POV_MAX_ROLL_RAD = 0.021;

export function resolveHeadTurnPovMaxYawRad(
  orientation: BroadcastOrientation,
  activeRivalCount: number,
): number {
  const isTwoPlayer = Math.max(1, Math.round(activeRivalCount)) <= 1;
  if (orientation === 'portrait') {
    return isTwoPlayer ? HEAD_TURN_POV_PORTRAIT_2P_MAX_YAW_RAD : HEAD_TURN_POV_PORTRAIT_MULTI_MAX_YAW_RAD;
  }
  return isTwoPlayer ? HEAD_TURN_POV_LANDSCAPE_2P_MAX_YAW_RAD : HEAD_TURN_POV_MAX_YAW_RAD;
}

const HEAD_TURN_POV_POSES: Readonly<
  Record<HeadTurnPovTargetKind, { yaw: number; pitch: number; roll: number }>
> = {
  west: { yaw: -0.41, pitch: 0.045, roll: 0.015 },
  west_near: { yaw: -0.41, pitch: 0.045, roll: 0.015 },
  west_far: { yaw: -0.24, pitch: 0.04, roll: 0.010 },
  north: { yaw: 0.0, pitch: 0.055, roll: 0.0 },
  east_far: { yaw: 0.24, pitch: 0.04, roll: -0.010 },
  east_near: { yaw: 0.41, pitch: 0.045, roll: -0.015 },
  east: { yaw: 0.41, pitch: 0.045, roll: -0.015 },
  felt_center: { yaw: 0.0, pitch: -0.26, roll: 0.0 },
  hero_hand: { yaw: 0.0, pitch: -0.18, roll: 0.0 },
};

export function computeHeadTurnDurationMs(
  fromYawRad: number,
  fromPitchRad: number,
  toYawRad: number,
  toPitchRad: number,
): number {
  const delta = Math.abs(toYawRad - fromYawRad) + Math.abs(toPitchRad - fromPitchRad) * 0.75;
  return Math.round(clamp(320 + delta * 260, 320, 560));
}

export class HeadTurnPovController {
  private state: HeadTurnPovState = {
    active: false,
    targetKind: 'hero_hand',
    focusSeatOrId: null,
    headYawRad: 0,
    headPitchRad: HEAD_TURN_POV_POSES.hero_hand.pitch,
    headRollRad: 0,
    turnDurationMs: 360,
    fixedEyeAnchor: true,
    updatedAtMs: 0,
  };

  public getState(): HeadTurnPovState {
    return { ...this.state };
  }

  public setActive(active: boolean, nowMs: number): HeadTurnPovState {
    if (!active) {
      this.state = {
        ...this.state,
        active: false,
        updatedAtMs: nowMs,
      };
      return this.getState();
    }
    const rest = HEAD_TURN_POV_POSES.hero_hand;
    const dur = computeHeadTurnDurationMs(
      this.state.headYawRad,
      this.state.headPitchRad,
      rest.yaw,
      rest.pitch,
    );
    this.state = {
      active: true,
      targetKind: 'hero_hand',
      focusSeatOrId: null,
      headYawRad: rest.yaw,
      headPitchRad: rest.pitch,
      headRollRad: rest.roll,
      turnDurationMs: dur,
      fixedEyeAnchor: true,
      updatedAtMs: nowMs,
    };
    return this.getState();
  }

  public glanceAt(
    targetKind: HeadTurnPovTargetKind,
    nowMs: number,
    focusSeatOrId: string | null = null,
    maxYawRad: number = HEAD_TURN_POV_MAX_YAW_RAD,
  ): HeadTurnPovState {
    const pose = HEAD_TURN_POV_POSES[targetKind] ?? HEAD_TURN_POV_POSES.hero_hand;
    const safeLimit = clamp(maxYawRad, 0.12, HEAD_TURN_POV_MAX_YAW_RAD);
    const clampedYaw = clamp(pose.yaw, -safeLimit, safeLimit);
    const dur = computeHeadTurnDurationMs(
      this.state.headYawRad,
      this.state.headPitchRad,
      clampedYaw,
      pose.pitch,
    );
    this.state = {
      active: true,
      targetKind,
      focusSeatOrId,
      headYawRad: clampedYaw,
      headPitchRad: pose.pitch,
      headRollRad: pose.roll,
      turnDurationMs: dur,
      fixedEyeAnchor: true,
      updatedAtMs: nowMs,
    };
    return this.getState();
  }

  public applyManualLook(
    deltaYawRad: number,
    deltaPitchRad: number,
    nowMs: number,
    maxYawRad: number = HEAD_TURN_POV_MAX_YAW_RAD,
  ): HeadTurnPovState {
    const safeLimit = clamp(maxYawRad, 0.12, HEAD_TURN_POV_MAX_YAW_RAD);
    const nextYaw = clamp(
      this.state.headYawRad + (Number.isFinite(deltaYawRad) ? deltaYawRad : 0),
      -safeLimit,
      safeLimit,
    );
    const nextPitch = clamp(
      this.state.headPitchRad + (Number.isFinite(deltaPitchRad) ? deltaPitchRad : 0),
      HEAD_TURN_POV_MAX_PITCH_DOWN_RAD,
      HEAD_TURN_POV_MAX_PITCH_UP_RAD,
    );
    const nextRoll = clamp(-nextYaw * 0.028, -HEAD_TURN_POV_MAX_ROLL_RAD, HEAD_TURN_POV_MAX_ROLL_RAD);
    const inferredTarget: HeadTurnPovTargetKind =
      nextYaw <= -0.22
        ? 'west'
        : nextYaw >= 0.22
          ? 'east'
          : nextPitch <= -0.21
            ? 'felt_center'
            : nextPitch >= 0.0
              ? 'north'
              : 'hero_hand';
    this.state = {
      active: true,
      targetKind: inferredTarget,
      focusSeatOrId: null,
      headYawRad: nextYaw,
      headPitchRad: nextPitch,
      headRollRad: nextRoll,
      turnDurationMs: 140,
      fixedEyeAnchor: true,
      updatedAtMs: nowMs,
    };
    return this.getState();
  }
}

/** Stage 5 Expanded Purposeful Multi-Camera Presets (locked 1:1 with Graphics #1 `TableStage.ts` & `DirectorVisualContract.ts`). */
export type Stage5ShotPreset =
  | 'chip_rail_macro'
  | 'card_laydown_overhead'
  | 'war_4th_card_split'
  | 'room_establisher_brief'
  | 'calm_tell_closeup'
  | 'wsop_rail_holecam';

/** Stage 5 Silent, Restrained, Camera-Matched TV Transitions (Producer #1 & #10 — ZERO audio swoosh!). */
export type BroadcastTransitionKind =
  | 'straight_cut'
  | 'graphic_bar_wipe'
  | 'split_slide_in'
  | 'shutter_blink'
  | 'tag_slide_out'
  | 'light_slash';

/** Stage 5 Hero Participation Mode (Producer #7: Calm Clockwise Active Play vs Dramatic Spectate / Showdown). */
export type BroadcastHeroParticipationState =
  | 'active'
  | 'spectating_folded'
  | 'spectating_allin'
  | 'spectating_cleared'
  | 'showdown';

/** Stage 5 3-Beat Tabletop Result Stage progression (Producer #15). */
export type BroadcastResultStageBeat = 'proof_on_felt' | 'payout_reaction' | 'result_strip';

export type BroadcastCutawayKind =
  | 'eyes_over_cards'
  | 'close_up_rival'
  | 'macro_felt'
  | 'whip_pan_chain'
  | 'table_cam'
  | 'rail_left'
  | 'rail_right'
  | 'table_showcase_overhead'
  | 'cross_table_cam'
  | 'classic_seated'
  | 'player_ots'
  | 'side_duel_angle'
  | 'rival_pan_iso'
  | 'overhead_set_showcase'
  | 'master_establishing'
  | 'split_screen_duel'
  | 'iso_actor_0deg'
  | 'overhead_felt_action'
  | 'head_turn_pov'
  | 'table_rail_pot_cam'
  | 'macro_card_reveal_cam'
  | Stage5ShotPreset;

/** Canonical 8-Camera Championship TV Broadcast Channel ID (`Stage 3 Max-Push`). */
export type BroadcastEightCamId =
  | 'cam_1_iso_0deg'
  | 'cam_2_overhead_pip'
  | 'cam_3_split_screen'
  | 'cam_4_dual_table_watch'
  | 'cam_5_table_rail_pot'
  | 'cam_6_macro_card_reveal'
  | 'cam_7_head_turn_pov'
  | 'cam_8_showdown_package';

/** Sculpted Carved-Walnut & Antique-Brass ESPN/WSOP Street & Action Lower-Third Broadcast Graphic. */
export interface BroadcastTvLowerThirdState {
  active: boolean;
  cameraId: BroadcastEightCamId;
  cameraTag: string;
  kicker: string;
  headline: string;
  metaBadge?: string | null;
  tone?: 'gold' | 'emerald' | 'crimson' | 'cobalt';
  startedAtMs: number;
  expiresAtMs: number;
}

export type TvCameraChannel =
  | 'CAM_1_MASTER'
  | 'CAM_2_PLAYER_OTS'
  | 'CAM_3_RIVAL_PAN'
  | 'CAM_4_OVERHEAD_SET'
  | 'CAM_5_SIDE_DUEL'
  | 'CAM_6_SPLIT_SCREEN';

/**
 * Phase-2 4 Locked TV Control-Room Cameras (`85/15` Straight-On `0°` Multi-Camera Broadcast Law):
 * - `cam_a_iso_0deg`: Straight-On `0°` Active-Rival Iso Cam (shallow-DOF bokeh, holds across `preActionThinkMs`!).
 * - `cam_b_overhead_felt`: Crisp Overhead Felt Action Cam (`48°–62°`) + optional Live `~96×96` `0°` Brass Rival PiP.
 * - `cam_c_split_or_dual`: Symmetrical `0°` Art-Deco Split-Screen or Interactive Dual Brass Rival Monitors (`05`/`06`/`08`/`09`).
 * - `cam_d_wide_establish`: Rare Wide Table Establishing (`<= 15%` airtime, `1.2–1.8s` max intro/deal start ONLY!).
 */
export type BroadcastControlRoomCameraId =
  | 'cam_a_iso_0deg'
  | 'cam_b_overhead_felt'
  | 'cam_c_split_or_dual'
  | 'cam_d_wide_establish';

/** Two-Tier Audio Perspective Mix mapping synced 1:1 with the 4 Locked TV Control-Room Cameras. */
export type BroadcastCameraPerspective =
  | 'iso_0deg'
  | 'overhead_felt'
  | 'split_multi'
  | 'wide_establish';

export type BroadcastControlRoomBeatKind =
  | 'iso_actor_0deg'
  | 'overhead_felt'
  | 'split_duel'
  | 'diagonal_split'
  | 'pip_react'
  | 'table_rail_pot'
  | 'macro_card_reveal'
  | 'table_watch_dual'
  | 'studio_monitors'
  | 'wide_rare';

export interface BroadcastControlRoomBeatRequest {
  kind: BroadcastControlRoomBeatKind;
  gameId?: GameId;
  actorSeatId?: string | null;
  actorCompass?: BroadcastSeatCompass;
  actorMascotId?: MascotId | null;
  reactionSeatId?: string | null;
  reactionMascotId?: MascotId | null;
  reactionName?: string | null;
  reactionStatusLabel?: string | null;
  reactionHeartRateBpm?: number | null;
  /** Variable pre-action think pause (`650–950ms` routine, `1,100–1,600ms` medium, `1,800–2,800ms` tank) BEFORE CPU plays! */
  preActionThinkMs?: number;
  /** Semantic Beat-2 think intensity band (`routine` | `medium` | `tank`) forwarded to Audio perspective & spoken tank lines. */
  thinkingTier?: PreActionThinkTier;
  /** Comprehension read hold AFTER card/bet lands (`850–1,300ms`). */
  postActionHoldMs?: number;
  /** Monotonic sequence ID deduplicating repeat ticks for the same Gameplay beat. */
  beatSeq?: number;
  activeRivalCount?: number;
  /** True when Hero is actively deciding on `overhead_felt` (`holdMs: 0` steady until Hero acts). */
  isHeroDecision?: boolean;
  /** Optional Stage 3.1/Stage 4 Split-Screen metadata for universal 8-game `split_duel` / `diagonal_split` beats. */
  splitReason?: SplitScreenDuelReason;
  splitLayout?: SplitScreenLayout;
  splitHeadline?: string | null;
  splitSubHeadline?: string | null;
  splitPrimaryTag?: string | null;
  splitSecondaryTag?: string | null;
  triggerDiagonalSplit?: boolean;
  /** Optional persistent lower-third broadcast stamp (e.g. `"GUS · RAISES $150"`). */
  actionStampLabel?: string | null;
  /** Optional live Blackjack phase (`betting` | `player_turn` | `dealer_turn` | `hand_over`) for zero-duplicate & Dealer Reveal Split-Screen guards. */
  blackjackPhase?: string | null;
  forcePreemptProtected?: boolean;
}

/**
 * Live measurable Stage 3 4-Band Broadcast Camera-Budget Telemetry:
 * Enforces genuine televised camera diversity — killing `88.9%` overhead monotony AND `0.07%` vanished Split-Screens!
 * Targets: `camAIsoPct` (`35–45%`), `camBOverheadPct` (`25–35%`), `camCSplitOrDualPct` (`20–30%`), `camDWidePct` (`<= 5%`).
 */
export interface BroadcastCameraBudgetTelemetry {
  totalTrackedMs: number;
  camAIsoMs: number;
  camBOverheadFeltMs: number;
  camCSplitOrDualMs: number;
  camDWideEstablishMs: number;
  /** Primary non-wide share `(camA + camB + camC) / total * 100` — Target: `>= 95%` in TV mode! */
  primaryControlRoomPct: number;
  /** Wide establishing share `camD / total * 100` — Target: `<= 5%` in TV mode! */
  wideEstablishPct: number;
  /** Tight Straight-On `0°` Actor Close-Up share `camA / total * 100` — Target: `35–45%`. */
  camAIsoPct: number;
  /** Tight-Cropped Overhead Felt + Bold PiP share `camB / total * 100` — Target: `25–35%`. */
  camBOverheadPct: number;
  /** True Dual-Viewport Split-Screens & Dual Monitors share `camC / total * 100` — Target: `20–30%`. */
  camCSplitOrDualPct: number;
  /** Wide Establishing share `camD / total * 100` — Target: `<= 5%`. */
  camDWidePct: number;
  /** True once `>= 6s` tracked AND all 4 camera bands stay balanced (`camA >= 30%`, `camB <= 35%`, `camC >= 15%`, `camD <= 5%`). */
  fourBandBalanced: boolean;
  /** Number of Split-Screen activations in the current hand (`>= 1` target per multi-street hand!). */
  splitActivations: number;
  activeCameraId: BroadcastControlRoomCameraId;
  /** Active 8-camera championship TV channel (`cam_1_iso_0deg`..`cam_8_showdown_package`). */
  activeEightCamId?: BroadcastEightCamId;
  /** Distinct championship TV camera angles fired in the current match/hand (`>= 4–6` target!). */
  distinctCamerasUsed?: readonly BroadcastEightCamId[];
  distinctCamerasCount?: number;
  cutCount: number;
  preActionThinkHoldsCount: number;
  lastPreActionThinkMs: number;
  /** Stage 6 Law 1: Sticky Stage active state, remaining hold ms (`6,000–10,000ms`), and mid-turn routine cut counters (`0` target!). */
  stickyStageActive?: boolean;
  stickyHoldRemainingMs?: number;
  midTurnRoutineCutCount?: number;
  goFishTwoBeatTransitions?: number;
}

/** Stage 6 Law 1: Canonical sticky phase hold (`8,000ms`, right inside `6,000–10,000ms` zero-ping-pong floor). */
export const STAGE6_STICKY_STAGE_HOLD_MS = 8000;

export const TV_CONTROL_ROOM_WIDE_MAX_SHARE_PCT = 5;
export const TV_CONTROL_ROOM_WIDE_HOLD_MIN_MS = Math.min(450, WIDE_RARE_MAX_HOLD_MS);
export const TV_CONTROL_ROOM_WIDE_HOLD_MAX_MS = Math.min(600, WIDE_RARE_MAX_HOLD_MS);
/** Stage 3.1 Calm Human TV Pacing (`~1.6–1.8×` calmer default `Broadcast` cadence across all 8 games!). */
export const TV_PRE_ACTION_THINK_MIN_MS = 1250;
export const TV_PRE_ACTION_THINK_TANK_MIN_MS = 2600;
export const TV_PRE_ACTION_THINK_MAX_MS = 3800;
export const TV_ANTI_JUMP_CUT_MIN_HOLD_MS = 1650;

export function classifyControlRoomCameraId(opts: {
  preset?: DirectorShotPreset | BroadcastCutawayKind | null;
  splitActive?: boolean;
  dualMonitorsActive?: boolean;
  tableCamActive?: boolean;
  /** Retained optional for API compatibility; intentionally ignored so wide `player_ots` NEVER pads Cam A! */
  isSingleRival1v1?: boolean;
}): BroadcastControlRoomCameraId {
  if (opts.splitActive || opts.dualMonitorsActive || opts.preset === 'split_screen_duel') {
    return 'cam_c_split_or_dual';
  }
  if (
    opts.tableCamActive ||
    opts.preset === 'overhead_felt_action' ||
    opts.preset === 'macro_card_reveal_cam' ||
    opts.preset === 'chip_rail_macro' ||
    opts.preset === 'card_laydown_overhead' ||
    opts.preset === 'war_4th_card_split' ||
    opts.preset === 'overhead_set_showcase' ||
    opts.preset === 'table_showcase_overhead' ||
    opts.preset === 'showdown_overhead' ||
    opts.preset === 'macro_felt' ||
    opts.preset === 'table_cam' ||
    opts.preset === 'table_focus'
  ) {
    return 'cam_b_overhead_felt';
  }
  // Strictly Straight-On 0° Iso Cams + Low WSOP Table-Rail Pot Cam (facing rival across pot/chips!)
  if (
    opts.preset === 'iso_actor_0deg' ||
    opts.preset === 'calm_tell_closeup' ||
    opts.preset === 'table_rail_pot_cam' ||
    opts.preset === 'rival_pan_iso' ||
    opts.preset === 'close_up_rival' ||
    opts.preset === 'eyes_over_cards'
  ) {
    return 'cam_a_iso_0deg';
  }
  return 'cam_d_wide_establish';
}

/** Resolves the live shot into one of our 8 Championship TV Broadcast Channels (`Cam 1..Cam 8`). */
export function resolveEightCameraId(opts: {
  preset?: DirectorShotPreset | BroadcastCutawayKind | null;
  splitActive?: boolean;
  dualMonitorsActive?: boolean;
  showdownActive?: boolean;
  headTurnPovActive?: boolean;
}): BroadcastEightCamId {
  if (opts.showdownActive) return 'cam_8_showdown_package';
  if (opts.headTurnPovActive || opts.preset === 'head_turn_pov') return 'cam_7_head_turn_pov';
  if (opts.splitActive || opts.preset === 'split_screen_duel') return 'cam_3_split_screen';
  if (opts.dualMonitorsActive) return 'cam_4_dual_table_watch';
  if (opts.preset === 'table_rail_pot_cam' || opts.preset === 'chip_rail_macro') return 'cam_5_table_rail_pot';
  if (
    opts.preset === 'macro_card_reveal_cam' ||
    opts.preset === 'card_laydown_overhead' ||
    opts.preset === 'war_4th_card_split' ||
    opts.preset === 'macro_felt'
  ) {
    return 'cam_6_macro_card_reveal';
  }
  if (
    opts.preset === 'iso_actor_0deg' ||
    opts.preset === 'calm_tell_closeup' ||
    opts.preset === 'rival_pan_iso' ||
    opts.preset === 'close_up_rival' ||
    opts.preset === 'eyes_over_cards'
  ) {
    return 'cam_1_iso_0deg';
  }
  return 'cam_2_overhead_pip';
}

/**
 * Stage 5 Anti-Noise Stat-Card Gate (Producer #12):
 * Suppresses low-signal Hand-1 / zero-delta filler (`SHOE 312/312 · 100% LEFT`, `0 BOOKS LAID`, `ROUND 1 · 0-0`,
 * `52 CARDS LEFT`) so lower-third callouts appear ONLY when meaningful game state shifts!
 */
export function isBoringFillerStatCard(
  stat: { eyebrow?: string | null; headline?: string | null; kind?: string | null } | null | undefined,
): boolean {
  if (!stat) return true;
  const combined = `${String(stat.eyebrow ?? '')} ${String(stat.headline ?? '')}`.replace(/\s+/g, ' ').trim();
  if (!combined) return true;
  // [Lead C1 Defect B1 `08_war_living_cast_t0.png` + Stage 5 `#12`]:
  // Suppress static Hand-1 / Turn-0 equal-deck / full-shoe / zero-progress filler FIRST (before keep-list!)
  // so `"WBN · TERRITORY — YOU CONTROL 50% OF DECK"` or `"SHOE 312/312 · 100% LEFT"` NEVER slips through!
  if (
    /\b(312\s*\/\s*312|100%\s*(?:left|shoe|remaining|full)|you\s+control\s+50%|50%\s+of\s+deck|26\s*[–\-v]\s*26|26\s+vs\s+26|0\s+books?\s+laid|0\s+pairs?\s+laid|52\s+cards?\s+left|round\s+1\s*[·•-]\s*0\s*[–-]\s*0|no\s+books?\s+yet|shoe\s+fresh|0\s+pts?\s*[·•-]\s*0\s+pts?|you\s+hold\s+(?:17|20|25|33|50)%\s+of\s+(?:chips|table)|lowest\s+rival\s*[·•:\-]?\s*(?:5|7)\s*c(?:ards?)?|upcard\s+watch|top\s+discard|knock\s*(?:≤|<=)\s*10|hunting\s+first\s+book|ocean\s+report)\b/i.test(
      combined,
    ) ||
    (/\bchip\s+leader\b/i.test(combined) && /\$(?:500|1,000|2,500)\b/.test(combined)) ||
    (/\btable\s+share\b/i.test(combined) && /\b(?:17|20|25|33|50)%\b/.test(combined)) ||
    (/\bactive\s+suit\b/i.test(combined) && /\b(?:5|7)\s*c(?:ards?)?\b/i.test(combined))
  ) {
    return true;
  }
  // Keep genuine high-signal gameplay events & threshold warnings
  if (
    /\b(hearts\s+broken|1\s+card\s+left|last\s+card|knock\s+ready|wall\s+at|book\s+chase|pot\s+odds|flush\s+draw|straight\s+draw|two-tone|paired\s+board|monotone|q♠|queen\s+watch|all[- ]?in|match\s+point|streak|heater|upset|comeback|final\s+2|final\s+two|deadwood\s+(?:[0-9]|1[0-5])\b|war\s+count|territory|you\s+control|low\s+shoe|cut\s+card|blackjack|21!|bust\s+watch|3\s+of\s+4)\b/i.test(
      combined,
    )
  ) {
    return false;
  }
  return false;
}

const SPECIES_TO_CANONICAL_MASCOT_ID: Readonly<Record<string, MascotId>> = {
  pig: 'barnaby',
  cat: 'vesper',
  elephant: 'bramwell',
  dog: 'clover',
  retriever: 'clover',
  golden_retriever: 'clover',
  mule: 'mochi',
  magpie: 'pip',
  tortoise: 'aldous',
  monkey: 'rocco',
  peacock: 'peacock',
  chameleon: 'chameleon',
};

function resolveMascotDisplayName(mascotId: MascotId | string | null | undefined): string | null {
  if (!mascotId) return null;
  const key = String(mascotId).trim().toLowerCase();
  if (!key) return null;
  const canonicalId = SPECIES_TO_CANONICAL_MASCOT_ID[key] ?? key;
  const def = MASCOTS_CATALOG.find(
    (m) => m.id.toLowerCase() === canonicalId || m.name.toLowerCase() === key,
  );
  if (def) return def.name;
  return `${key.charAt(0).toUpperCase()}${key.slice(1)}`;
}

export function mapControlRoomCameraToPerspective(
  camId: BroadcastControlRoomCameraId,
): BroadcastCameraPerspective {
  switch (camId) {
    case 'cam_a_iso_0deg':
      return 'iso_0deg';
    case 'cam_b_overhead_felt':
      return 'overhead_felt';
    case 'cam_c_split_or_dual':
      return 'split_multi';
    default:
      return 'wide_establish';
  }
}

export type SplitScreenMode = 'rival_vs_felt' | 'rival_vs_rival';

export type BroadcastCameraLanguage = 'tv_control_room_cut' | 'seated_head_turn';

export type SplitScreenDuelReason =
  | 'war_tie_duel'
  | 'old_maid_final_two'
  | 'old_maid_pass_panic'
  | 'gin_knock_duel'
  | 'go_fish_1v1_steal'
  | 'crazy_1v1_climax'
  | 'crazy_wild8_reversal'
  | 'rival_vs_rival_ask'
  | 'hearts_qspade_faceoff'
  | 'hearts_broken_clash'
  | 'poker_allin_showdown'
  | 'poker_reraise_clash'
  | 'poker_raise_faceoff'
  | 'poker_hero_allin_runout'
  | 'poker_river_sweat'
  | 'blackjack_dealer_reveal';

/** Canonical Stage 4 Diagonal Split-Screen slash line aligned `0.0px` with WebGL2 & SVG beam. */
export type BroadcastDiagonalCutLineNorm = DiagonalSplitCutLine;

/** Wave 4.5 Kinetic Multi-Angle Diagonal Split Styles synced 1:1 with Gameplay `TvSplitVariant`. */
export type BroadcastDiagonalSplitStyle = TvSplitVariant;

/** Wave 4.5 Per-Game Default Prime-Time TV Show Broadcast Style (`5` distinct shows, zero clone feel!). */
export function getDefaultTvBroadcastStyleForGame(
  gameId: GameId | undefined,
  handRotationIndex = 0,
): TvBroadcastStyleId {
  const rot = Math.abs(Math.trunc(handRotationIndex)) % 3;
  switch (gameId) {
    case 'poker_holdem':
      return rot === 1 ? 'high_stakes_noir' : rot === 2 ? 'championship_split_duel' : 'sports_network_live';
    case 'blackjack':
      return rot === 1 ? 'sports_network_live' : 'high_stakes_noir';
    case 'hearts':
      return rot === 1 ? 'tabletop_overhead_tactical' : 'championship_split_duel';
    case 'gin_rummy':
      return rot === 1 ? 'high_stakes_noir' : 'championship_split_duel';
    case 'classic_war':
      return rot === 1 ? 'championship_split_duel' : 'game_show_primetime';
    case 'go_fish':
      return rot === 1 ? 'tabletop_overhead_tactical' : 'game_show_primetime';
    case 'old_maid':
      return rot === 1 ? 'game_show_primetime' : 'high_stakes_noir';
    case 'crazy_eights':
      return rot === 1 ? 'game_show_primetime' : 'tabletop_overhead_tactical';
    default:
      return 'sports_network_live';
  }
}

/** Wave 4.5 — 4 Canonical Studio-Wide Televised Broadcast Styles (`championship_wsop | grand_slam_invitational | studio_showtime | late_night_cinema`). */
export function getDefaultTelevisedStyleForGame(
  gameId: GameId | undefined,
  handRotationIndex = 0,
): TelevisedBroadcastStyleId {
  const styles: readonly TelevisedBroadcastStyleId[] = [
    'championship_wsop',
    'grand_slam_invitational',
    'studio_showtime',
    'late_night_cinema',
  ];
  const baseIdx = (() => {
    switch (gameId) {
      case 'poker_holdem':
        return 0; // championship_wsop
      case 'hearts':
      case 'gin_rummy':
        return 1; // grand_slam_invitational
      case 'go_fish':
      case 'old_maid':
      case 'crazy_eights':
      case 'classic_war':
        return 2; // studio_showtime
      case 'blackjack':
        return 3; // late_night_cinema
      default:
        return 0;
    }
  })();
  return styles[(baseIdx + Math.abs(Math.trunc(handRotationIndex))) % styles.length];
}

export interface BroadcastKeyPlayBadgeState {
  active: boolean;
  kind: TvDramaMomentKind;
  label: string;
  tone: 'gold' | 'crimson' | 'emerald' | 'cobalt';
  expiresAtMs: number;
}

export interface BroadcastMatchupBumperState extends TvMatchupBumperSpec {
  active: boolean;
  startedAtMs: number;
  expiresAtMs: number;
}

/** Wave 4.5 Per-Game Prime-Time TV Channel Identity (`8` distinct shows!). */
export function getDefaultTvChannelForGame(gameId: GameId | undefined): TvChannelIdentity {
  switch (gameId) {
    case 'poker_holdem':
      return { code: 'WSOP', title: 'MAIN EVENT', accent: 'cobalt' };
    case 'blackjack':
      return { code: 'VIP 21', title: 'HIGH LIMIT', accent: 'emerald' };
    case 'classic_war':
      return { code: 'CLASH', title: 'FIGHT NIGHT', accent: 'crimson' };
    case 'hearts':
      return { code: 'GRAND SLAM', title: 'INVITATIONAL', accent: 'crimson' };
    case 'go_fish':
      return { code: 'GFTV', title: 'STUDIO LIVE', accent: 'cobalt' };
    case 'old_maid':
      return { code: 'OMTV', title: 'SUSPENSE LIVE', accent: 'gold' };
    case 'gin_rummy':
      return { code: 'GIN TV', title: 'MASTER DUEL', accent: 'emerald' };
    case 'crazy_eights':
      return { code: 'C8 LIVE', title: 'SHOWTIME', accent: 'gold' };
    default:
      return { code: 'CPC TV', title: 'LIVE TABLE', accent: 'gold' };
  }
}

/**
 * Resolves the canonical Stage 4 / Wave 4.5 Diagonal Split-Screen slash line for Portrait vs Landscape/Desktop,
 * guaranteed `0.0px` aligned with Graphics #1's WebGL2 `diagonalCutLineNorm` composite pass:
 * - `'slash_forward'` (default): matches `getDefaultDiagonalCutLine(aspect)` (`(0,0.49)->(1,0.41)` / `(0.54,0)->(0.46,1)`)
 * - `'slash_back'`: mirrored reverse-slash angle (`(0,0.41)->(1,0.49)` / `(0.46,0)->(0.54,1)`)
 * - `'asymmetric_65_35'`: dramatic pressure-tilt split (`(0,0.55)->(1,0.47)` / `(0.60,0)->(0.52,1)`)
 * - `'even_50_50'`: balanced subtle prime-time duel cut (`(0,0.46)->(1,0.44)` / `(0.51,0)->(0.49,1)`)
 */
export function solveDiagonalSplitCutLine(
  orientation: BroadcastOrientation,
  viewportWidth?: number,
  viewportHeight?: number,
  style: BroadcastDiagonalSplitStyle = 'slash_forward',
): BroadcastDiagonalCutLineNorm {
  const hasDims =
    typeof viewportWidth === 'number' &&
    Number.isFinite(viewportWidth) &&
    viewportWidth > 0 &&
    typeof viewportHeight === 'number' &&
    Number.isFinite(viewportHeight) &&
    viewportHeight > 0;
  const aspect = hasDims
    ? viewportWidth! / viewportHeight!
    : orientation === 'portrait'
      ? 0.45
      : 1.6;
  const isPortrait = aspect < 1.0;
  if (style === 'slash_back') {
    return isPortrait ? { x0: 0, y0: 0.41, x1: 1, y1: 0.49 } : { x0: 0.46, y0: 0, x1: 0.54, y1: 1 };
  }
  if (style === 'asymmetric_65_35') {
    return isPortrait ? { x0: 0, y0: 0.55, x1: 1, y1: 0.47 } : { x0: 0.60, y0: 0, x1: 0.52, y1: 1 };
  }
  if (style === 'even_50_50') {
    return isPortrait ? { x0: 0, y0: 0.46, x1: 1, y1: 0.44 } : { x0: 0.51, y0: 0, x1: 0.49, y1: 1 };
  }
  return getDefaultDiagonalCutLine(aspect);
}

/**
 * Stage 4 Dedicated Zero-Word-Salad Action Statement Banner State (`>= 18–22px`, `0px` overlap):
 * Replaces chatty AI banter bubbles across ALL 8 games with crisp factual action/result statements
 * (e.g., Go Fish two-beat `GUS → CLEO: "Do you have any 7s?"` -> `CLEO: "Go Fish!"`).
 */
export interface BroadcastActionStatementState {
  active: boolean;
  seq: number;
  gameId?: GameId;
  actorSeatId: string;
  actorName: string;
  actorMascotId?: MascotId | null;
  targetSeatId?: string | null;
  targetName?: string | null;
  targetMascotId?: MascotId | null;
  headline: string;
  text: string;
  responseHeadline?: string | null;
  responseText?: string | null;
  rankLabel?: string | null;
  cardLabel?: string | null;
  /** Stage 6 Law 3: Explicit inline card chip labels (`['7♥', '7♠']`, `['Q♠']`) rendered directly inside the `20–24px` Hero Action Stage Plaque! */
  inlineCardLabels?: readonly string[] | null;
  highlightCardIds?: readonly string[] | null;
  goFishBeat?: 'ask' | 'reply_hit' | 'reply_miss' | 'pond_draw' | null;
  outcomeKind: ActionStatementOutcomeKind;
  phase: ActionStatementPhase;
  tone: ActionStatementTone;
  startedAtMs: number;
  expiresAtMs: number;
}

export interface BroadcastSplitScreenState {
  active: boolean;
  mode: SplitScreenMode;
  reason: SplitScreenDuelReason | null;
  primarySeatOrId: string | null;
  secondarySeatOrId: string | null;
  primaryMascotId?: MascotId | null;
  secondaryMascotId?: MascotId | null;
  gameId?: GameId;
  headline?: string | null;
  subHeadline?: string | null;
  equityLabel?: string | null;
  /** Frameless outer-seam lower-third tag for Pane A (e.g. `"GLIMMER • ALL-IN $640"`). */
  primaryTag?: string | null;
  /** Frameless outer-seam lower-third tag for Pane B (e.g. `"CLEO • CALLS $640"`). */
  secondaryTag?: string | null;
  /** Optional interactive felt prompt in Pane B (e.g. `"↑ SWIPE TO SWEAT THE RIVER"`). */
  sweatCueText?: string | null;
  /** North Star `05`/`06` Art-Deco Championship Split-Screen telemetry (strictly zero-ellipsis, mobile-ergonomic). */
  primaryName?: string | null;
  secondaryName?: string | null;
  primarySubtitle?: string | null;
  secondarySubtitle?: string | null;
  primaryCards?: readonly string[];
  secondaryCards?: readonly string[];
  primaryWinPct?: number | null;
  secondaryWinPct?: number | null;
  primaryStackLabel?: string | null;
  secondaryStackLabel?: string | null;
  primaryHandLabel?: string | null;
  secondaryHandLabel?: string | null;
  primaryBpm?: number | null;
  secondaryBpm?: number | null;
  primaryBluffIndexLabel?: string | null;
  secondaryBluffIndexLabel?: string | null;
  boardCards?: readonly string[];
  cardsToComeLabel?: string | null;
  neededOutsSummary?: string | null;
  chipLeaderLabel?: string | null;
  potLabel?: string | null;
  networkLabel?: string | null;
  /** HARD ANTI-CHEAT: populated ONLY on rival-vs-rival turns or post-hand replays — never on live Hero draws! */
  spectatorXRayCards?: readonly string[];
  /** Explicit normalized split-screen layout for WebGL2 scissor/composite pass (`auto` | `side_by_side` | `stacked` | `diagonal`). */
  splitLayout?: SplitScreenLayout;
  /** Canonical normalized CSS-origin diagonal slash endpoints when `splitLayout === 'diagonal'`. */
  diagonalCutLineNorm?: BroadcastDiagonalCutLineNorm | null;
  /** Wave 4.5 active diagonal angle variant so live Portrait <-> Landscape rotations preserve the slash geometry! */
  diagonalStyle?: BroadcastDiagonalSplitStyle;
  /** Wave 4.5 3-Pane TV Triptych seat pair `[topLeftSeatId, topRightSeatId]` synced 1:1 with Graphics `TableStage.ts`! */
  triptychSeatIds?: [string, string] | null;
  /** True when the player can tap once to dismiss a protected dramatic split-screen early. */
  dismissible?: boolean;
  /** Protected minimum hold timestamp (ms) preventing `200ms` instant wipe before the player reads the clash! */
  protectedHoldUntilMs?: number;
}

export type BroadcastNormalizedScissorRect = NormalizedViewportRect;

/**
 * Live Safe-Area Layout Bus (`Stage 3 #1 WORST` fix):
 * Carries real measured Pixel 11 Pro XL / iPhone Pro Max safe-area cutouts (`48px` top / `24px` bottom)
 * AND live `.table-topbar` bottom coordinate (`--cornice-bottom`) into BOTH WebGL2 scissor rects AND DOM chrome!
 */
export interface BroadcastSafeAreaInsets {
  /** Real `env(safe-area-inset-top)` in CSS px (`~48px` on Pixel 11 Pro XL). */
  safeTopPx?: number;
  /** Live measured bottom edge of top navigation cornice (`calc(var(--safe-top) + 52px)` -> `~100px` on 48px notch). */
  corniceBottomPx?: number;
  /** Real `env(safe-area-inset-bottom)` in CSS px (`~24px` on gesture-bar phones). */
  safeBottomPx?: number;
  /** Live measured top edge of bottom rail in CSS px (when present). */
  bottomRailHeightPx?: number;
  safeLeftPx?: number;
  safeRightPx?: number;
}

/** Persistent Lower-Third Broadcast Action Stamp so every `0°` close-up / split-screen is instantly readable. */
export interface BroadcastActionStampState {
  active: boolean;
  actorName: string;
  actionText: string;
  seatId?: string | null;
  tone?: 'gold' | 'emerald' | 'crimson' | 'neutral';
  expiresAtMs: number;
}

export interface BroadcastMultiFeedRectSolution {
  /** Normalized CSS top-left `[0..1]` rect of the live WebGL2 PiP video cutout (`07` + Stage 3 `2.6×` Bold PiP). */
  pipWindowRectNorm: BroadcastNormalizedScissorRect;
  /** Normalized CSS top-left `[0..1]` rects of the 2-Up live WebGL2 Dual Rival TV monitor cutouts (`08`/`09` & 3P Studio Deck). */
  dualWindowRectsNorm: readonly [BroadcastNormalizedScissorRect, BroadcastNormalizedScissorRect];
  /** Normalized CSS top-left `[0..1]` rects of the 3-Up live WebGL2 4P Portrait Studio Monitor Strip (`Stage 4`). */
  tripleWindowRectsNorm: readonly [
    BroadcastNormalizedScissorRect,
    BroadcastNormalizedScissorRect,
    BroadcastNormalizedScissorRect,
  ];
  /** Normalized CSS top-left `[0..1]` rects of the 4-Up live WebGL2 5P Wide-Screen Studio Monitor Strip (`BUG-S4-M5C`). */
  quadWindowRectsNorm: readonly [
    BroadcastNormalizedScissorRect,
    BroadcastNormalizedScissorRect,
    BroadcastNormalizedScissorRect,
    BroadcastNormalizedScissorRect,
  ];
  /** Normalized CSS top-left `[0..1]` rects of the 5-Up live WebGL2 6-Max Wide-Screen Studio Monitor Strip (`BUG-S4-M5C`). */
  quintWindowRectsNorm: readonly [
    BroadcastNormalizedScissorRect,
    BroadcastNormalizedScissorRect,
    BroadcastNormalizedScissorRect,
    BroadcastNormalizedScissorRect,
    BroadcastNormalizedScissorRect,
  ];
  /** Plate `18v2` (`18_broadcast_overhead_rect_loupes_TARGET.jpg`): Twin Chamfered-Rectangular Upper Corner `0°` Cams (ZERO circles!) leaving open center macro-felt corridor! */
  cornerLoupesRectsNorm: readonly [BroadcastNormalizedScissorRect, BroadcastNormalizedScissorRect];
  /** Plate `20` (`20_broadcast_redzone_control_mosaic_TARGET.jpg`): Asymmetric `60%` Big Left `ON AIR` + `40%` Right Vertical 3-Stack (`4` feeds). */
  redzoneMosaicRectsNorm: readonly [
    BroadcastNormalizedScissorRect,
    BroadcastNormalizedScissorRect,
    BroadcastNormalizedScissorRect,
    BroadcastNormalizedScissorRect,
  ];
  /** Plate `20` 3-Feed variant (`60%` Big Left `ON AIR` + `40%` Right Vertical 2-Stack for 4P / 3-rival tables). */
  redzoneMosaicThreeRectsNorm: readonly [
    BroadcastNormalizedScissorRect,
    BroadcastNormalizedScissorRect,
    BroadcastNormalizedScissorRect,
  ];
}

/**
 * Single-Source-of-Truth Normalized Viewport Rect Solver (`solveBroadcastMultiFeedRects` — Stage 4 Triple-Leap):
 * - **Live Safe-Area Anchoring:** Anchors strictly below `corniceBottomPx` (`safeTopPx + 52px` -> `106px` on `48px` notch).
 * - **Tall `~80%`-Portrait 2-Up Monitors (3P):** `208×238px` on Portrait `448×998` (`08_TARGET` hero portrait ratio, killing
 *   the bloated muddy brown lower slab while leaving a clean `y = 350..404px` lane for the `18–22px` Action Statement!).
 * - **Sleek 3-Up `3:4` Portrait Studio Strip (4P):** `138×182px` × 3 on Portrait `448×998` (`top = 106px`, `bottom = 288px`),
 *   `204×154px` × 3 on Desktop `1280×800`, and `144×96px` / `129×86px` × 3 on Landscape so ALL 3 rivals stay live!
 */
export function solveBroadcastMultiFeedRects(
  orientation: BroadcastOrientation,
  viewportWidth: number,
  viewportHeight: number,
  insets?: BroadcastSafeAreaInsets | null,
): BroadcastMultiFeedRectSolution {
  const vw = Math.max(320, Number.isFinite(viewportWidth) && viewportWidth > 0 ? viewportWidth : 448);
  const vh = Math.max(320, Number.isFinite(viewportHeight) && viewportHeight > 0 ? viewportHeight : 998);
  const isDesktop = vw >= 960 && vh >= 600;
  const isCompactLandscape = orientation === 'landscape' && !isDesktop;

  const safeTopPx = Math.max(0, Number.isFinite(insets?.safeTopPx) ? Number(insets?.safeTopPx) : 0);
  const safeRightPx = Math.max(0, Number.isFinite(insets?.safeRightPx) ? Number(insets?.safeRightPx) : 0);
  const safeLeftPx = Math.max(0, Number.isFinite(insets?.safeLeftPx) ? Number(insets?.safeLeftPx) : 0);
  const safeBottomPx = Math.max(0, Number.isFinite(insets?.safeBottomPx) ? Number(insets?.safeBottomPx) : 0);
  const explicitCornice =
    Number.isFinite(insets?.corniceBottomPx) && Number(insets?.corniceBottomPx) > 0
      ? Number(insets?.corniceBottomPx)
      : 0;
  const portraitCorniceBottom = Math.max(56 + safeTopPx, explicitCornice);
  const landscapeCorniceBottom = Math.max(50 + safeTopPx, explicitCornice);
  const desktopCorniceBottom = Math.max(58 + safeTopPx, explicitCornice);

  const round4 = (n: number): number => Number(Math.max(0, Math.min(1, n)).toFixed(4));

  let pipW: number;
  let pipH: number;
  let pipX: number;
  let pipY: number;
  if (isDesktop) {
    // Exact 4:3 zero-squash studio PiP (`264×198px` on 1280×800) matching WebGL2 `glW/glH` 1:1!
    pipW = Math.max(256, Math.min(272, Math.round(vw * 0.208)));
    pipH = Math.round(pipW * 0.75);
    pipX = Math.max(12, vw - pipW - Math.max(18, safeRightPx + 12));
    pipY = Math.min(Math.max(66 + safeTopPx, desktopCorniceBottom + 8), Math.max(66 + safeTopPx, vh - pipH - safeBottomPx - 92));
  } else if (isCompactLandscape) {
    // Exact 4:3 zero-squash studio-wing PiP (`212×159px` on 998×448; `196×147px` on 915×412)!
    pipW = Math.max(196, Math.min(216, Math.round(vw * 0.215)));
    pipH = Math.round(pipW * 0.75);
    pipX = Math.max(10, vw - pipW - Math.max(12, safeRightPx + 10));
    pipY = Math.min(Math.max(60 + safeTopPx, landscapeCorniceBottom + 10), Math.max(60 + safeTopPx, vh - pipH - safeBottomPx - 46));
  } else {
    // Exact 4:3 zero-squash High-DPI Portrait Phone PiP (`412×915` -> `160×120px`; `448×998` -> `164×123px`).
    // Producer Screenshot #1 Hard Floor: ALWAYS `pipY >= safeTopPx + 60px` AND `>= corniceBottomPx + 8px`!
    pipW =
      vw < 380
        ? Math.max(136, Math.min(152, Math.round(vw * 0.40)))
        : Math.max(160, Math.min(168, Math.round(vw * 0.366)));
    pipH = Math.round(pipW * 0.75);
    pipX = Math.max(6, vw - pipW - Math.max(6, safeRightPx + 6));
    pipY = Math.min(
      Math.max(60 + safeTopPx, portraitCorniceBottom + 8),
      Math.max(60 + safeTopPx, vh - pipH - safeBottomPx - 140),
    );
  }

  let monW: number;
  let monH: number;
  let monGap: number;
  let monTop: number;
  if (isDesktop) {
    // [Gameplay C1 `s5c1_12_gofish_d1280.png`]: Keep Desktop 2-Up Dual Monitors compact & tucked up (`top=54..60`,
    // `h=176..192 -> bottom <= 246px`, `-42px` lift!) so 100% of the center Go Fish red Pond card spread stays uncovered!
    monH = Math.max(176, Math.min(192, Math.round(vh * 0.232)));
    monW = Math.min(Math.round(vw * 0.215), Math.round(monH * 1.24));
    monGap = 24;
    monTop = Math.max(54, desktopCorniceBottom + 2);
  } else if (isCompactLandscape) {
    // [Stage 7 `BUG-BC-08` & `BUG-BC-21` — `07_gofish3p_landscape.png` & `s7_13_gofish_3p_l998.png`]:
    // `top=46, h=84 -> bottom=130px` clears `[🏠]`, `[📹 TV]`, `[⚙]` (ending at `y=44px`) with `0px` bay-SVG clip,
    // gives `+18px` daylight below the slim `24px` live-tag banner, stays `+45px` above the Ocean fan, AND delivers
    // `+48%` taller visible animal portraits paired with `<= 24px` translucent smoked-glass bottom scrim!
    monH = vh <= 420 ? 78 : 84;
    monW = Math.min(Math.round(vw * 0.27), Math.round(monH * 1.78));
    monGap = 20;
    monTop = Math.max(46, safeTopPx + 46);
  } else {
    // Stage 4 Candidate #2 Monumental Tall `~82%`-Portrait Dual Monitors (`208×262px` on 448×998, `190×238px` on 412×915):
    // Fills ~26.3% viewport height matching `08_TARGET` and closes the floor gap above the Action Statement bridge lane!
    monGap = 10;
    const availW = Math.max(280, vw - 22 - safeLeftPx - safeRightPx);
    monW = Math.floor((availW - monGap) / 2);
    monH = Math.max(158, Math.min(Math.round(vh * 0.264), Math.round(monW * 1.26)));
    monTop = Math.max(58, portraitCorniceBottom + 6);
  }
  const pairWidth = monW * 2 + monGap;
  const monLeft0 = Math.max(8 + safeLeftPx, Math.round((vw - pairWidth) / 2));
  const monLeft1 = monLeft0 + monW + monGap;

  // Stage 4 Candidate #2 Bold 3-Up Portrait Studio Strip (4P Games: Hearts 4P, Poker 4P, Crazy 8s 4P, Go Fish 4P, Old Maid 4P)
  let triW: number;
  let triH: number;
  let triGap: number;
  let triTop: number;
  if (isDesktop) {
    triGap = 18;
    triH = Math.max(166, Math.min(188, Math.round(vh * 0.222)));
    triW = Math.min(Math.round(vw * 0.165), Math.round(triH * 1.18));
    triTop = Math.max(62, desktopCorniceBottom + 6);
  } else if (isCompactLandscape) {
    // [Stage 7 `BUG-BC-09`]: Lift Landscape 3-Up height (`66 -> 78px`, `top=58 -> bottom=136px`) paired with ultra-slim
    // `<= 19px` translucent gradient scrim so rival chins/shoulders stay unclipped while clearing cornice & felt cards!
    triGap = 12;
    triH = vh <= 420 ? 72 : 78;
    triW = Math.min(Math.round(vw * 0.185), Math.round(triH * 2.02));
    triTop = Math.max(58, landscapeCorniceBottom + 8);
  } else {
    triGap = 7;
    const triAvailW = Math.max(288, vw - 18 - safeLeftPx - safeRightPx);
    triW = Math.floor((triAvailW - triGap * 2) / 3);
    // Tall `138×224px` (`top=106 -> bottom=330px`, ~22.5% vh) on 448×998: bold stop-motion close-ups + dedicated bridge lane below!
    triH = Math.max(150, Math.min(Math.round(vh * 0.236), Math.round(triW * 1.62)));
    triTop = Math.max(58, portraitCorniceBottom + 6);
  }
  const trioWidth = triW * 3 + triGap * 2;
  const triLeft0 = Math.max(6 + safeLeftPx, Math.round((vw - trioWidth) / 2));
  const triLeft1 = triLeft0 + triW + triGap;
  const triLeft2 = triLeft1 + triW + triGap;

  // Stage 4 Wave 4.4 (`BUG-S4-M5C`) Wide-Screen 4-Up (5P) & 5-Up (6-Max) Studio Monitor Strips:
  // Keeps ALL 4..5 rivals simultaneously live on Desktop `1280×800` & Landscape `998×448` / `915×412`!
  const buildRowRects = (
    count: number,
    cardW: number,
    cardH: number,
    gapPx: number,
    topPx: number,
  ): BroadcastNormalizedScissorRect[] => {
    const totalRowW = cardW * count + gapPx * (count - 1);
    const startX = Math.max(6 + safeLeftPx, Math.round((vw - totalRowW) / 2));
    return Array.from({ length: count }, (_, i) => ({
      x: round4((startX + i * (cardW + gapPx)) / vw),
      y: round4(topPx / vh),
      w: round4(cardW / vw),
      h: round4(cardH / vh),
    }));
  };
  const quadGap = isDesktop ? 16 : isCompactLandscape ? 10 : 8;
  const quadH = isDesktop
    ? Math.max(158, Math.min(176, Math.round(vh * 0.214)))
    : isCompactLandscape
      ? vh <= 420
        ? 78
        : 86
      : Math.max(96, Math.min(116, Math.round(vh * 0.114)));
  const quadW = isDesktop
    ? Math.min(232, Math.floor((vw - 120 - quadGap * 3) / 4))
    : isCompactLandscape
      ? Math.min(176, Math.floor((vw - 120 - quadGap * 3) / 4))
      : Math.floor((Math.max(288, vw - 22 - safeLeftPx - safeRightPx) - quadGap) / 2);
  const quadTop = isDesktop ? Math.max(62, desktopCorniceBottom + 6) : isCompactLandscape ? Math.max(44, safeTopPx + 44) : triTop;
  // [Stage 7 `BUG-BC-10` — `[BUG-S7-6MAX-01]`]: On Portrait phones, lay 4-Up as a clean 2-Top + 2-Bottom
  // architectural studio grid (never 4 micro-skinny strips!) so all 4 rivals have full crisp `0°` portraits!
  const quadRects =
    !isDesktop && !isCompactLandscape
      ? [
          ...buildRowRects(2, quadW, quadH, quadGap, quadTop),
          ...buildRowRects(2, quadW, quadH, quadGap, quadTop + quadH + 6),
        ]
      : buildRowRects(4, quadW, quadH, quadGap, quadTop);

  // [Stage 7 `BUG-BC-09` & `BUG-BC-10` — `06_poker6max_landscape.png` & `r1_07_holdem_6max_park.png`]:
  // - Compact Landscape 5-Up (`top=46, h=86 -> bottom=132px`) kills 46px letterbox slits while staying above Flop!
  // - Portrait 6-Max 5-Up (`3-Top + 2-Bottom` centered `138×112px` each, `bottom <= 338px`) shows ALL 5 seated
  //   rivals simultaneously (ZERO vanished Cleo & Sunny!) with full unclipped names & live portraits!
  const quintGap = isDesktop ? 12 : isCompactLandscape ? 8 : 7;
  const quintH = isDesktop
    ? Math.max(152, Math.min(168, Math.round(vh * 0.205)))
    : isCompactLandscape
      ? vh <= 420
        ? 78
        : 86
      : Math.max(96, Math.min(114, Math.round(vh * 0.114)));
  const quintW = isDesktop
    ? Math.min(216, Math.floor((vw - 108 - quintGap * 4) / 5))
    : isCompactLandscape
      ? Math.min(164, Math.floor((vw - 86 - quintGap * 4) / 5))
      : triW;
  const quintTop = isDesktop ? Math.max(62, desktopCorniceBottom + 6) : isCompactLandscape ? Math.max(46, safeTopPx + 46) : triTop;
  const quintRects =
    !isDesktop && !isCompactLandscape
      ? [
          ...buildRowRects(3, quintW, quintH, quintGap, quintTop),
          ...buildRowRects(2, quintW, quintH, quintGap, quintTop + quintH + 6),
        ]
      : buildRowRects(5, quintW, quintH, quintGap, quintTop);

  // [Plate `18v2` — `18_broadcast_overhead_rect_loupes_TARGET.jpg` — ZERO CIRCLES!]:
  // Twin Chamfered-Rectangular Antique-Brass Corner `0°` Cams pinned top-left & top-right with wide open center gap!
  const loupeW = isDesktop ? 224 : isCompactLandscape ? 172 : Math.max(132, Math.min(162, Math.round(vw * 0.352)));
  const loupeH = isDesktop ? 164 : isCompactLandscape ? (vh <= 420 ? 74 : 84) : Math.round(loupeW * 0.88);
  const loupeTop = isDesktop ? Math.max(62, desktopCorniceBottom + 6) : isCompactLandscape ? Math.max(52, landscapeCorniceBottom + 4) : Math.max(60, portraitCorniceBottom + 6);
  const loupeMarginX = isDesktop ? 26 : isCompactLandscape ? 18 + safeLeftPx : 12 + safeLeftPx;
  const loupeRightX = Math.max(loupeMarginX + loupeW + 16, vw - loupeW - (isDesktop ? 26 : isCompactLandscape ? 18 + safeRightPx : 12 + safeRightPx));
  const cornerLoupesRectsNorm: readonly [BroadcastNormalizedScissorRect, BroadcastNormalizedScissorRect] = [
    { x: round4(loupeMarginX / vw), y: round4(loupeTop / vh), w: round4(loupeW / vw), h: round4(loupeH / vh) },
    { x: round4(loupeRightX / vw), y: round4(loupeTop / vh), w: round4(loupeW / vw), h: round4(loupeH / vh) },
  ];

  // [Plate `20` — `20_broadcast_redzone_control_mosaic_TARGET.jpg` — 100% CHAMFERED RECTANGLES!]:
  // Asymmetric `60%` Big Left `ON AIR` Spotlight + `40%` Right Vertical 2- or 3-Feed Reaction Stack (pixel-aligned bottoms!).
  const rzPadX = isDesktop ? 24 : isCompactLandscape ? 16 + safeLeftPx : 10 + safeLeftPx;
  const rzGap = isDesktop ? 12 : 8;
  const rzTop = isDesktop ? Math.max(62, desktopCorniceBottom + 6) : isCompactLandscape ? Math.max(46, landscapeCorniceBottom + 4) : Math.max(60, portraitCorniceBottom + 6);
  const rzTotalW = isDesktop ? Math.min(504, Math.round(vw * 0.42)) : isCompactLandscape ? Math.min(440, Math.round(vw * 0.46)) : Math.max(296, vw - rzPadX * 2);
  const rzHeroW = Math.round((rzTotalW - rzGap) * 0.61);
  const rzSideW = rzTotalW - rzGap - rzHeroW;
  const rzHeroH = isDesktop ? 228 : isCompactLandscape ? (vh <= 420 ? 104 : 114) : Math.max(186, Math.min(232, Math.round(vh * 0.232)));
  const rzSideX = rzPadX + rzHeroW + rzGap;
  const rzSide3H = Math.floor((rzHeroH - rzGap * 2) / 3);
  const rzSide2H = Math.floor((rzHeroH - rzGap) / 2);
  const redzoneMosaicRectsNorm: readonly [
    BroadcastNormalizedScissorRect,
    BroadcastNormalizedScissorRect,
    BroadcastNormalizedScissorRect,
    BroadcastNormalizedScissorRect,
  ] = [
    { x: round4(rzPadX / vw), y: round4(rzTop / vh), w: round4(rzHeroW / vw), h: round4(rzHeroH / vh) },
    { x: round4(rzSideX / vw), y: round4(rzTop / vh), w: round4(rzSideW / vw), h: round4(rzSide3H / vh) },
    { x: round4(rzSideX / vw), y: round4((rzTop + rzSide3H + rzGap) / vh), w: round4(rzSideW / vw), h: round4(rzSide3H / vh) },
    { x: round4(rzSideX / vw), y: round4((rzTop + (rzSide3H + rzGap) * 2) / vh), w: round4(rzSideW / vw), h: round4((rzHeroH - (rzSide3H + rzGap) * 2) / vh) },
  ];
  const redzoneMosaicThreeRectsNorm: readonly [
    BroadcastNormalizedScissorRect,
    BroadcastNormalizedScissorRect,
    BroadcastNormalizedScissorRect,
  ] = [
    { x: round4(rzPadX / vw), y: round4(rzTop / vh), w: round4(rzHeroW / vw), h: round4(rzHeroH / vh) },
    { x: round4(rzSideX / vw), y: round4(rzTop / vh), w: round4(rzSideW / vw), h: round4(rzSide2H / vh) },
    { x: round4(rzSideX / vw), y: round4((rzTop + rzSide2H + rzGap) / vh), w: round4(rzSideW / vw), h: round4((rzHeroH - rzSide2H - rzGap) / vh) },
  ];

  return {
    pipWindowRectNorm: {
      x: round4(pipX / vw),
      y: round4(pipY / vh),
      w: round4(pipW / vw),
      h: round4(pipH / vh),
    },
    dualWindowRectsNorm: [
      {
        x: round4(monLeft0 / vw),
        y: round4(monTop / vh),
        w: round4(monW / vw),
        h: round4(monH / vh),
      },
      {
        x: round4(monLeft1 / vw),
        y: round4(monTop / vh),
        w: round4(monW / vw),
        h: round4(monH / vh),
      },
    ],
    tripleWindowRectsNorm: [
      {
        x: round4(triLeft0 / vw),
        y: round4(triTop / vh),
        w: round4(triW / vw),
        h: round4(triH / vh),
      },
      {
        x: round4(triLeft1 / vw),
        y: round4(triTop / vh),
        w: round4(triW / vw),
        h: round4(triH / vh),
      },
      {
        x: round4(triLeft2 / vw),
        y: round4(triTop / vh),
        w: round4(triW / vw),
        h: round4(triH / vh),
      },
    ],
    quadWindowRectsNorm: [quadRects[0], quadRects[1], quadRects[2], quadRects[3]],
    quintWindowRectsNorm: [quintRects[0], quintRects[1], quintRects[2], quintRects[3], quintRects[4]],
    cornerLoupesRectsNorm,
    redzoneMosaicRectsNorm,
    redzoneMosaicThreeRectsNorm,
  };
}

export interface BroadcastPipFeedState {
  active: boolean;
  seatId: string;
  mascotId: MascotId;
  name: string;
  statusLabel: string;
  mainSeatId: string;
  mainMascotId?: MascotId | null;
  heartRateBpm?: number | null;
  /** Synced 1:1 with Graphics' `0°` front-facing studio rig (eyes centered at ~38%, exact 4:3 zero-squash!). */
  framingMode?: 'front_0deg_headshot' | 'headshot_telephoto' | 'bust';
  /** Plate `12`/`13` Result Stage live `0°` Dealer/Rival reaction PiP (clears automatically when X-Ray opens). */
  showdownReaction?: boolean;
  /** Superstar Pillar 2 (`Plate 21`): Rival emotional state rendered cleanly inside bottom nameplate footer (`🔥 TILTED` / `❄ LOCKED IN`). */
  temperament?: 'calm' | 'tilted' | 'ice_cold';
  temperamentLabel?: string | null;
  rectNorm?: BroadcastNormalizedScissorRect;
  askBanner?: {
    askerName: string;
    questionText: string;
    subline?: string | null;
    outcomeLabel?: string | null;
    outcomeTone?: 'hit' | 'miss' | 'pending';
  } | null;
}

export interface BroadcastRivalLiveStat {
  seatId: string;
  name?: string;
  mascotId?: MascotId;
  handCount?: number;
  score?: number;
  stackChips?: number;
  betChips?: number;
  isFolded?: boolean;
  isAllIn?: boolean;
  lastActionTag?: string | null;
  lastActionAmount?: number | null;
  lastActionShort?: string | null;
  secondaryStatLabel?: string | null;
  /** Superstar Pillar 2 (`Plate 21`): Live rival psychology (`tilted` / `ice_cold`). */
  temperament?: 'calm' | 'tilted' | 'ice_cold';
  temperamentLabel?: string | null;
}

export interface BroadcastDualMonitorFeedItem {
  seatId: string;
  mascotId: MascotId;
  name: string;
  subtitle?: string | null;
  statLine: string;
  memoryClue?: string | null;
  askButtonLabel: string;
  isTargetable: boolean;
  isSelected: boolean;
  isFolded?: boolean;
  isAllIn?: boolean;
  isDanger?: boolean;
  /** Superstar Pillar 2 (`Plate 21`): Rival emotional badge tucked strictly inside the bottom nameplate footer! */
  temperament?: 'calm' | 'tilted' | 'ice_cold';
  temperamentLabel?: string | null;
  rectNorm?: BroadcastNormalizedScissorRect;
}

export interface BroadcastDualMonitorsState {
  active: boolean;
  gameId: GameId;
  /** `'interactive_target'` (Go Fish `08`/`09`), `'reaction_strip'`, `'studio_strip'`, `'showdown_reaction'` (Plate `13`), `'corner_loupes'` (Plate `18v2` chamfered rects), or `'redzone_mosaic'` (Plate `20` asymmetric `60/40` spotlight!). */
  mode?: 'interactive_target' | 'reaction_strip' | 'studio_strip' | 'showdown_reaction' | 'corner_loupes' | 'redzone_mosaic';
  promptTitle: string;
  promptSubtitle?: string | null;
  networkLabel?: string | null;
  tickerText?: string | null;
  /** 2 (3P Dual) or 3 (4P 3-Up) strictly distinct straight-on `0°` live rival feeds! */
  feeds: readonly BroadcastDualMonitorFeedItem[];
}

export interface BroadcastAllInEquityRow {
  seatId: string;
  name: string;
  mascotId?: MascotId;
  compass?: BroadcastSeatCompass;
  equityPct: number;
  handLabel?: string;
  outsCount?: number;
  outsSummary?: string;
  isFavorite?: boolean;
  cards?: readonly string[];
  stackLabel?: string;
  heartRateBpm?: number;
  subtitle?: string;
}

export interface BroadcastAllInEquityState {
  /** HARD ANTI-CHEAT LOCK: MUST be `true` (legally face-up All-In Runout only — NEVER mid-hand!). */
  isFaceUpRunout: boolean;
  street: 'preflop' | 'flop' | 'turn' | 'river';
  exact?: boolean;
  potAmount?: number;
  blindsLabel?: string;
  boardCards?: readonly string[];
  cardsToCome?: 0 | 1 | 2;
  neededOutsSummary?: string | null;
  chipLeaderLabel?: string | null;
  rows: readonly BroadcastAllInEquityRow[];
  /** Explicit split-pot tie slice `[0..100]` for the center brass equity segment (`--eq-tie`). */
  tiePct?: number;
  /** Highlighted live outs callout (e.g. `"11 OUTS • Any ♥ or 9"` / `"DRAWING DEAD"`). */
  outsCallout?: string | null;
  /** Matchup drama tone driving tug-of-war equity bar visual grading. */
  dramaTone?: 'dominant' | 'coin_flip' | 'locked';
  /** Previous primary % so CSS animates & flashes live Turn/River probability swings. */
  prevPrimaryPct?: number;
  /** True when the mathematical favorite flipped on this street update. */
  leaderFlipped?: boolean;
  /** Monotonic sequence bumped on every street/probability update. */
  pulseSeq?: number;
}

export type BroadcastTableHeatTier = 0 | 1 | 2 | 3;

export interface BroadcastStareDownState {
  active: boolean;
  targetSeatId: string;
  targetName: string;
  mascotId?: MascotId;
  seatCompass: BroadcastSeatCompass;
  tellType?: string;
  startedAtMs: number;
  expiresAtMs: number;
}

export interface BroadcastTableCueState {
  kind: 'river_sweat' | 'blackjack_double_peel';
  label: string;
  startedAtMs: number;
}

export interface BroadcastDossierUnlockNote {
  mascotId?: MascotId;
  speakerName?: string;
  note: string;
}

export type BroadcastDirectorShotRequest = DirectorShotRequest & {
  /** Stage 5 extended preset tag forwarded verbatim alongside `preset` (1:1 locked with Graphics #1's `DIRECTOR_SHOT_PRESETS`). */
  stage5Preset?: Stage5ShotPreset;
  splitMode?: SplitScreenMode;
  secondaryFocusSeatOrId?: string;
  /** Explicit zero-whiplash camera language: crisp TV control-room cut vs anchored seated eye-point head turn. */
  cameraLanguage?: BroadcastCameraLanguage;
  /** Seated Human Head-Turn POV: anchor camera position at seated eyes and pivot lookAt only (zero crane fly!). */
  gazePivotOnly?: boolean;
  /** Full biological fixed-eye Head-Turn POV telemetry (`headYawRad`, `headPitchRad`, `headRollRad`, `turnDurationMs`). */
  headTurnPov?: HeadTurnPovState;
  /** True on Steep Above-Table Overhead (`58°–68°` table-only felt, ZERO flat background row of animals -> unlocks Landscape/Desktop PiP!). */
  steepTableOnlyOverhead?: boolean;
  /** Zero-blur sharp broadcast optics (`false` keeps rooms & monitors razor-crisp on 3× DPR phones!). */
  shallowDofBokeh?: boolean;
  /** Wave 4.5 TV Spotlight Sweat background dimmer intensity (`0..1`) for climax beats (`All-In`, `War`, `Q♠`, `BJ Reveal`). */
  spotlightDim01?: number;
  /** Wave 4.5 active prime-time TV broadcast style forwarded to camera/scene lighting. */
  broadcastStyle?: TvBroadcastStyleId;
  /** Wave 4.5 3-Pane TV Triptych seat pair `[leftSeat, rightSeat]` when `splitLayout === 'triptych'`. */
  triptychSeatIds?: [string, string];
  /** Explicit normalized WebGL2 scissor layout for split_screen_duel. */
  splitLayout?: SplitScreenLayout;
};

export type MacroShowcaseReason =
  | 'war_duel_flip'
  | 'war_royal_clash'
  | 'war_near_miss'
  | 'war_tie_stakes'
  | 'war_champion_flip'
  | 'war_spoils_reveal'
  | 'hearts_qspade'
  | 'hearts_broken'
  | 'hearts_moon_threat'
  | 'hearts_trick_read'
  | 'hearts_penalty_trick'
  | 'old_maid_pair'
  | 'go_fish_book'
  | 'go_fish_pond'
  | 'gin_meld_or_knock'
  | 'wild_eight_slam'
  | 'crazy_draw_four'
  | 'rival_card_track'
  | 'poker_flop_reveal'
  | 'poker_turn_reveal'
  | 'poker_river_reveal'
  | 'poker_allin_runout'
  | 'poker_river_sweat'
  | 'poker_reraise_clash'
  | 'poker_bluff_caught'
  | 'poker_split_pot'
  | 'poker_showdown_felt'
  | 'poker_rabbit_hunt'
  | 'blackjack_dealer_peek_suspense'
  | 'blackjack_double_down'
  | 'blackjack_split_spotlight'
  | 'blackjack_dealer_runout'
  | 'blackjack_natural_21'
  | 'blackjack_dealer_bust';

export type ReactionCutawayEmotion = 'shock' | 'smug' | 'salty';

export type BroadcastShowMotionSignature =
  | 'ringside_duel'
  | 'wsop_dread'
  | 'noir_tension'
  | 'parlor_heist'
  | 'chess_caliper'
  | 'arcade_swagger'
  | 'holdem_wsop'
  | 'blackjack_vip';

export type BroadcastOpticalPulseKind =
  | 'hearts_dread'
  | 'war_gold_clash'
  | 'gofish_book_glint'
  | 'old_maid_snap'
  | 'gin_caliper_lock'
  | 'crazy_suit_burst'
  | 'poker_allin_amber'
  | 'blackjack_natural_gold'
  | 'blackjack_dealer_bust_emerald';

export type BroadcastSuitAccent = 'spades' | 'hearts' | 'diamonds' | 'clubs';

export type EscalationTier = 0 | 1 | 2 | 3 | 4;

export interface BroadcastOpticalPulseState {
  kind: BroadcastOpticalPulseKind;
  seq: number;
  intensity01: number;
  escalationTier: EscalationTier;
  suitAccent?: BroadcastSuitAccent;
  startedAtMs: number;
  expiresAtMs: number;
}

export interface BroadcastMomentumState {
  streakCount: number;
  lastScorerId: string | null;
  escalationTier: EscalationTier;
  warDepth: number;
  oneCardDanger: boolean;
  moonStalking: boolean;
  ginLowDeadwood: boolean;
  pokerAllIn?: boolean;
  pokerStreet?: 'preflop' | 'flop' | 'turn' | 'river' | 'showdown' | null;
  blackjackDealerPeek?: boolean;
  blackjackNatural?: boolean;
  tableHeatTier?: BroadcastTableHeatTier;
  heatLabel: string | null;
  tension01: number;
}

export interface HandMomentumSignals {
  warDepth?: number;
  oneCardDanger?: boolean;
  moonStalking?: boolean;
  ginLowDeadwood?: boolean;
  pokerAllIn?: boolean;
  pokerStreet?: 'preflop' | 'flop' | 'turn' | 'river' | 'showdown';
  blackjackDealerPeek?: boolean;
  blackjackNatural?: boolean;
  tableHeatTier?: BroadcastTableHeatTier;
  isFinalStretch?: boolean;
}

export interface BroadcastTurnContext {
  gameId?: GameId;
  seatCompass?: BroadcastSeatCompass;
  focusSeatOrId?: string;
  isDramatic?: boolean;
  hasCrossTableSocial?: boolean;
  isFreshTrickLead?: boolean;
  isSuitReversal?: boolean;
  rivalCount?: number;
  turnIndex?: number;
}

export interface MicroWinChoreographyRequest {
  reason: MacroShowcaseReason;
  gameId: GameId;
  actorId?: string;
  victimId?: string;
  seatCompass?: BroadcastSeatCompass;
  focusSeatOrId?: string;
  durationMs?: number;
  warDepth?: number;
  royalCount?: number;
  streakCount?: number;
  suitAccent?: BroadcastSuitAccent;
  strikeStep?: 1 | 2 | 3 | 4;
  streetStep?: 1 | 2 | 3 | 4;
  splitHeadline?: string;
  splitEquityLabel?: string;
  splitPrimaryTag?: string;
  splitSecondaryTag?: string;
  splitSweatCueText?: string;
  isAllInClimax?: boolean;
  chyronBadge?: string;
  chyronDetail?: string;
}

export type PokerStreetBeatKind =
  | 'flop'
  | 'turn'
  | 'river'
  | 'big_3bet'
  | 'hero_allin'
  | 'ai_vs_ai_allin'
  | 'ai_vs_ai_reraise'
  | 'river_sweat'
  | 'bluff_caught'
  | 'split_pot';

export interface PokerStreetBeatRequest {
  beat: PokerStreetBeatKind;
  actorId?: string;
  victimId?: string;
  focusSeatOrId?: string;
  secondaryFocusSeatOrId?: string;
  potAmount?: number;
  equityLabel?: string;
  primaryTag?: string;
  secondaryTag?: string;
  /** Optional chip amount for `primaryTag` (auto-appended as `$150` if `primaryTag` lacks a dollar amount). */
  primaryAmountChips?: number;
  /** Optional chip amount for `secondaryTag` (auto-appended as `$150` if `secondaryTag` lacks a dollar amount). */
  secondaryAmountChips?: number;
  /** True on called face-up All-In Runout (unlocks 1x/hand Casino Royale 3-Beat Drop: 0ms splash -> 620ms vacuum -> 880ms Split-Screen). */
  isCalledAllInRunout?: boolean;
  /** True on face-up All-In runout streets (uses generous `1.85s-2.1s` hold instead of snappy routine `1.18s-1.38s`). */
  isAllInClimax?: boolean;
  /** True during interactive River Sweat to display `"↑ SWIPE TO SWEAT THE RIVER"` over Pane B. */
  interactiveSweat?: boolean;
  sweatCueText?: string;
  chyronBadge?: string;
  chyronDetail?: string;
  durationMs?: number;
}

export interface PokerStareDownBeatRequest {
  targetSeatId: string;
  targetName?: string;
  mascotId?: MascotId;
  seatCompass?: BroadcastSeatCompass;
  tellType?: string;
  durationMs?: number;
}

export interface PokerStareDownBeatResult {
  decision: BroadcastCameraDecision;
  stareDown: BroadcastStareDownState | null;
  atmosphereMood: DirectorAtmosphereMood;
  silenceDropMs: number;
  /** Exact ms at which telephoto push-in settles on the rival's eyes (`480ms` synced 1:1 with Audio!). */
  tellSyncOnsetMs: number;
}

export interface PokerRabbitHuntBeatRequest {
  cardsLabel?: string;
  detailText?: string;
  durationMs?: number;
}

export interface PokerRabbitHuntBeatResult {
  decision: BroadcastCameraDecision;
  chyron: BroadcastChyronState | null;
  opticalPulse: BroadcastOpticalPulseState | null;
  holdMs: number;
}

export interface PokerShowdownBeatRequest {
  winningHandRank?: string;
  /** Best losing non-folded showdown hand (e.g. `"Flush, Q♥ High"`) for instant 0.2s "What Beat What" clarity! */
  runnerUpHandRank?: string;
  winnerName?: string;
  /** Exact winning seat/playerId so the camera cuts to the ACTUAL winner (never staring at a losing rival!). */
  winnerSeatOrId?: string;
  winnerMascotId?: MascotId;
  runnerUpSeatOrId?: string;
  runnerUpMascotId?: MascotId;
  potAmount?: number;
  isSplitPot?: boolean;
  revealedRivalCount?: number;
  durationMs?: number;
}

export interface PokerShowdownBeatResult {
  decision: BroadcastCameraDecision;
  chyron: BroadcastChyronState | null;
  opticalPulse: BroadcastOpticalPulseState | null;
  /** Exact 3D felt showdown staging timeline before ESPN X-Ray glides in (zero instant modal slam!). */
  holeFlipStartMs: number;
  winningFiveGlowStartMs: number;
  potSweepStartMs: number;
  xrayRevealDelayMs: number;
}

export type BlackjackBeatKind =
  | 'dealer_peek'
  | 'double_down'
  | 'split_spotlight'
  | 'dealer_runout'
  | 'natural_21'
  | 'dealer_bust'
  | 'cut_card_warning'
  | 'shoe_reshuffle';

export interface BlackjackBeatRequest {
  beat: BlackjackBeatKind;
  dealerSeatOrId?: string;
  handIndex?: number;
  totalHands?: number;
  payoutText?: string;
  /** True when the sideways Double-Down card waits face-down for player tap/peel (`"TAP TO PEEL DOUBLE!"`). */
  heroWon?: boolean;
  streakCount?: number;
  interactivePeel?: boolean;
  peelCueText?: string;
  chyronBadge?: string;
  chyronDetail?: string;
  durationMs?: number;
}

export interface MicroWinChoreographyResult {
  decision: BroadcastCameraDecision;
  timing: {
    anticipationMs: number;
    hitstopMs: number;
    followThroughMs: number;
    totalHoldMs: number;
  };
  escalationTier: EscalationTier;
  streakCount: number;
  microJoltPx: number;
  slamImpulse01: number;
  silenceDropMs: number;
  opticalPulse: BroadcastOpticalPulseState | null;
  chyron: BroadcastChyronState | null;
  reactionFollowUpDelayMs: number | null;
  /** Idea B (*Casino Royale* All-In 3-Beat Drop — Audio-synced, called All-In Runouts 1x/hand max!):
   *  `0ms` 12-chip avalanche -> `620ms` dead-silent room vacuum & narrowing spotlight (`260ms`) -> `880ms` 0ms hard cut! */
  allInThreeBeatTimings?: {
    chipSplashAtMs: number;
    silenceFreezeAtMs: number;
    silenceVacuumMs: number;
    splitScreenCutAtMs: number;
  } | null;
}

export interface BroadcastContinuityReport {
  totalCuts: number;
  blockedPrematureAborts: number;
  opposingRailPrevented: number;
  whiplashClampedCount: number;
  averageCutIntervalMs: number;
  maxAngularJumpDeg: number;
  lastCutKind: BroadcastCutawayKind | null;
  lastCutAtMs: number;
}

export interface GameBroadcastShowProfile {
  readonly gameId: GameId;
  readonly showVibe: string;
  readonly showCode: string;
  readonly motionSignature: BroadcastShowMotionSignature;
  readonly preferredRoutineShot: 'eyes_over_cards' | 'rail_diagonal' | 'cross_table_two_shot' | 'steady_hero';
  readonly microWinPreset: 'table_showcase_overhead' | 'macro_felt' | 'dramatic_low' | 'table_focus';
  readonly hitstopMs: number;
  readonly followThroughMinMs: number;
  readonly supportsCrossTableSocial: boolean;
  readonly tensionBaseline01: number;
  readonly rivalCloseUpBlendMs: number;
  readonly rivalCloseUpHoldMs: number;
  readonly chainedGlideBlendMs: number;
  readonly feltTrackBlendMs: number;
  readonly feltTrackHoldMs: number;
  readonly trackEveryPlayToFelt: boolean;
  readonly macroShowcaseBlendMs: number;
  readonly macroShowcaseHoldMs: number;
  readonly reactionCutawayBlendMs: number;
  readonly reactionCutawayHoldMs: number;
  readonly tensionClimaxLevel: number;
}

export const GAME_BROADCAST_PROFILES: Readonly<Record<string, GameBroadcastShowProfile>> = {
  classic_war: {
    gameId: 'classic_war',
    showVibe: 'High-Stakes Boxing / Poker Duel',
    showCode: 'WAR_RING',
    motionSignature: 'ringside_duel',
    preferredRoutineShot: 'steady_hero',
    microWinPreset: 'table_showcase_overhead',
    hitstopMs: 175,
    followThroughMinMs: 2150,
    supportsCrossTableSocial: false,
    tensionBaseline01: 0.22,
    rivalCloseUpBlendMs: 320,
    rivalCloseUpHoldMs: 1950,
    chainedGlideBlendMs: 520,
    feltTrackBlendMs: 420,
    feltTrackHoldMs: 1550,
    trackEveryPlayToFelt: true,
    macroShowcaseBlendMs: 420,
    macroShowcaseHoldMs: 2800,
    reactionCutawayBlendMs: 210,
    reactionCutawayHoldMs: 1450,
    tensionClimaxLevel: 0.92,
  },
  hearts: {
    gameId: 'hearts',
    showVibe: 'Televised 4-Player WSOP Championship',
    showCode: 'HEARTS_WSOP',
    motionSignature: 'wsop_dread',
    preferredRoutineShot: 'rail_diagonal',
    microWinPreset: 'macro_felt',
    hitstopMs: 205,
    followThroughMinMs: 2100,
    supportsCrossTableSocial: true,
    tensionBaseline01: 0.28,
    rivalCloseUpBlendMs: 270,
    rivalCloseUpHoldMs: 1950,
    chainedGlideBlendMs: 330,
    feltTrackBlendMs: 240,
    feltTrackHoldMs: 1550,
    trackEveryPlayToFelt: true,
    macroShowcaseBlendMs: 220,
    macroShowcaseHoldMs: 2400,
    reactionCutawayBlendMs: 210,
    reactionCutawayHoldMs: 1450,
    tensionClimaxLevel: 0.94,
  },
  old_maid: {
    gameId: 'old_maid',
    showVibe: 'Intimate Psychological Face-Off',
    showCode: 'OLDMAID_NOIR',
    motionSignature: 'noir_tension',
    preferredRoutineShot: 'eyes_over_cards',
    microWinPreset: 'table_showcase_overhead',
    hitstopMs: 155,
    followThroughMinMs: 2250,
    supportsCrossTableSocial: true,
    tensionBaseline01: 0.34,
    rivalCloseUpBlendMs: 340,
    rivalCloseUpHoldMs: 2200,
    chainedGlideBlendMs: 400,
    feltTrackBlendMs: 260,
    feltTrackHoldMs: 1450,
    trackEveryPlayToFelt: true,
    macroShowcaseBlendMs: 420,
    macroShowcaseHoldMs: 2450,
    reactionCutawayBlendMs: 240,
    reactionCutawayHoldMs: 1550,
    tensionClimaxLevel: 0.85,
  },
  go_fish: {
    gameId: 'go_fish',
    showVibe: 'Expressive Social Parlor Show',
    showCode: 'GOFISH_HEIST',
    motionSignature: 'parlor_heist',
    preferredRoutineShot: 'cross_table_two_shot',
    microWinPreset: 'table_showcase_overhead',
    hitstopMs: 165,
    followThroughMinMs: 2350,
    supportsCrossTableSocial: true,
    tensionBaseline01: 0.16,
    rivalCloseUpBlendMs: 280,
    rivalCloseUpHoldMs: 1950,
    chainedGlideBlendMs: 340,
    feltTrackBlendMs: 240,
    feltTrackHoldMs: 1450,
    trackEveryPlayToFelt: true,
    macroShowcaseBlendMs: 450,
    macroShowcaseHoldMs: 2550,
    reactionCutawayBlendMs: 220,
    reactionCutawayHoldMs: 1450,
    tensionClimaxLevel: 0.78,
  },
  gin_rummy: {
    gameId: 'gin_rummy',
    showVibe: 'High-Stakes 1v1 Chess Match',
    showCode: 'GIN_CHESS',
    motionSignature: 'chess_caliper',
    preferredRoutineShot: 'eyes_over_cards',
    microWinPreset: 'macro_felt',
    hitstopMs: 185,
    followThroughMinMs: 2250,
    supportsCrossTableSocial: false,
    tensionBaseline01: 0.30,
    rivalCloseUpBlendMs: 380,
    rivalCloseUpHoldMs: 2150,
    chainedGlideBlendMs: 660,
    feltTrackBlendMs: 270,
    feltTrackHoldMs: 1500,
    trackEveryPlayToFelt: true,
    macroShowcaseBlendMs: 280,
    macroShowcaseHoldMs: 2450,
    reactionCutawayBlendMs: 240,
    reactionCutawayHoldMs: 1450,
    tensionClimaxLevel: 0.88,
  },
  crazy_eights: {
    gameId: 'crazy_eights',
    showVibe: 'Punchy Arcade-Parlor Swagger',
    showCode: 'CRAZY_SWAG',
    motionSignature: 'arcade_swagger',
    preferredRoutineShot: 'eyes_over_cards',
    microWinPreset: 'dramatic_low',
    hitstopMs: 165,
    followThroughMinMs: 1950,
    supportsCrossTableSocial: true,
    tensionBaseline01: 0.20,
    rivalCloseUpBlendMs: 230,
    rivalCloseUpHoldMs: 1750,
    chainedGlideBlendMs: 420,
    feltTrackBlendMs: 200,
    feltTrackHoldMs: 1350,
    trackEveryPlayToFelt: true,
    macroShowcaseBlendMs: 240,
    macroShowcaseHoldMs: 2250,
    reactionCutawayBlendMs: 190,
    reactionCutawayHoldMs: 1350,
    tensionClimaxLevel: 0.82,
  },
  poker_holdem: {
    gameId: 'poker_holdem',
    showVibe: 'Televised WSOP / Triton Poker Championship',
    showCode: 'HOLDEM_WSOP',
    motionSignature: 'holdem_wsop',
    preferredRoutineShot: 'rail_diagonal',
    microWinPreset: 'table_showcase_overhead',
    hitstopMs: 200,
    followThroughMinMs: 2450,
    supportsCrossTableSocial: true,
    tensionBaseline01: 0.30,
    rivalCloseUpBlendMs: 420,
    rivalCloseUpHoldMs: 2050,
    chainedGlideBlendMs: 480,
    feltTrackBlendMs: 280,
    feltTrackHoldMs: 1550,
    trackEveryPlayToFelt: true,
    macroShowcaseBlendMs: 0,
    macroShowcaseHoldMs: 2700,
    reactionCutawayBlendMs: 220,
    reactionCutawayHoldMs: 1500,
    tensionClimaxLevel: 0.98,
  },
  blackjack: {
    gameId: 'blackjack',
    showVibe: 'Intimate Monte Carlo High-Roller Salon',
    showCode: 'BLACKJACK_VIP',
    motionSignature: 'blackjack_vip',
    preferredRoutineShot: 'steady_hero',
    microWinPreset: 'table_showcase_overhead',
    hitstopMs: 190,
    followThroughMinMs: 2400,
    supportsCrossTableSocial: false,
    tensionBaseline01: 0.26,
    rivalCloseUpBlendMs: 420,
    rivalCloseUpHoldMs: 2350,
    chainedGlideBlendMs: 480,
    feltTrackBlendMs: 260,
    feltTrackHoldMs: 1550,
    trackEveryPlayToFelt: true,
    macroShowcaseBlendMs: 0,
    macroShowcaseHoldMs: 2650,
    reactionCutawayBlendMs: 210,
    reactionCutawayHoldMs: 1450,
    tensionClimaxLevel: 0.92,
  },
};

export type ViewportProfile = 'portrait_narrow' | 'portrait' | 'landscape_compact' | 'desktop';

/**
 * Single canonical viewport profile classifier shared across BroadcastDirector,
 * ParlorTableChrome, and ClassicsApp (`body[data-viewport-profile]`).
 */
export function classifyViewportProfile(width: number, height: number): ViewportProfile {
  const w = Number.isFinite(width) && width > 0 ? width : 0;
  const h = Number.isFinite(height) && height > 0 ? height : 0;
  if (h > 0 && h < 540 && w > h) return 'landscape_compact';
  if (w > 0 && w <= 375 && h >= 540) return 'portrait_narrow';
  if (w > 0 && w < 760 && h >= 540) return 'portrait';
  return 'desktop';
}

export function getGameBroadcastProfile(gameId?: GameId): GameBroadcastShowProfile {
  if (gameId && GAME_BROADCAST_PROFILES[gameId]) {
    return GAME_BROADCAST_PROFILES[gameId];
  }
  return GAME_BROADCAST_PROFILES.hearts;
}

export type BanterPriority = 'P0' | 'P1' | 'P2';
export type TableCamMode = 'off' | 'momentary_peek' | 'locked';

export const TABLE_CAM_HOLD_THRESHOLD_MS = CANONICAL_TABLE_CAM_HOLD_THRESHOLD_MS;
export const TIER2_CUTAWAY_COOLDOWN_MS = 4_500;
/** Intentional TV Program Bus hard cut (`0ms` atomic frame-0 snap between distinct rigs). */
export const TV_PROGRAM_BUS_HARD_CUT_MS = 0;
/** Smooth motivated pan duration when panning across the table to an active rival's turn. */
export const TV_RIVAL_PAN_BLEND_MS = 520;
/** Calm breathing hold so player angles (OTS / Side Duel / Master) stay put across turns (zero flip-flip-flip!). */
export const TV_CALM_SHOT_HOLD_MS = 2_200;
/** Minimum hold on a rival pan before switching to another routine rival (anti-fidget lock). */
export const TV_RIVAL_PAN_MIN_HOLD_MS = 1_850;
/** Minimum protected hold on automatic Overhead Set/Pair/Book/Meld/War showcases so cards read clearly. */
export const TV_OVERHEAD_SET_MIN_HOLD_MS = 2_150;
/** Generous breathing hold for true 3D Split-Screen presentation moments (`2.4s–3.2s`). */
export const TV_SPLIT_SCREEN_HOLD_MS = 2_800;
/** Stage 3.1 Split-Screen cooldown (`3.5s` routine, `0ms` climax — un-kills vanished Split-Screens!). */
export const TV_SPLIT_SCREEN_COOLDOWN_MS = 3_500;
/** Number of calm human turns a resting player angle (`player_ots` / `side_duel_angle`) holds before rotating. */
export const TV_PLAYER_ANGLE_PERSIST_TURNS = 2;
export const PORTRAIT_RIVAL_MIN_HOLD_MS = TV_RIVAL_PAN_MIN_HOLD_MS;
export const PORTRAIT_RIVAL_MIN_HOLD_CINEMA_MS = 1_900;
export const REACTION_CUTAWAY_MIN_HOLD_MS = 1_250;
export const REACTION_CUTAWAY_MAX_HOLD_MS = 1_650;
export const REACTION_ROUTINE_COOLDOWN_MS = 1_100;
export const BANTER_SEAT_COOLDOWN_MS = 6_000;
export const BANTER_AMBIENT_TURN_STRIDE = 3;
export const BANTER_EXCHANGE_AIR_POCKET_MS = 850;
export const BANTER_MAX_MOBILE_CHARS = MOBILE_ACTIVE_BANTER_MAX_CHARS;
export const CHYRON_MAX_BADGE_CHARS = CHYRON_BADGE_MAX_CHARS;
export const CHYRON_MAX_DETAIL_CHARS = CHYRON_DETAIL_MAX_CHARS;
export const BEAT_WATCHDOG_GRACE_MS = 2_600;
export const BEAT_WATCHDOG_RESUME_BUFFER_MS = 600;
export const TEMPO_LATENCY_MIN_MS = 400;
export const TEMPO_LATENCY_MAX_MS = 4_000;
export const TEMPO_LATENCY_NEUTRAL_MS = 1_600;

export const BANTER_MIN_HOLD_BEFORE_REPLACE_MS = 3_000;
export const NORMAL_PACE_HUMAN_CADENCE_SCALE = 1.65;
export const CPU_CARD_LAND_READ_MIN_MS = 1_450;
export const CPU_CARD_LAND_READ_MAX_MS = 1_950;

export const BANTER_DWELL_BOUNDS_MS: Readonly<
  Record<BanterPriority, { readonly min: number; readonly defaultMs: number; readonly max: number }>
> = {
  P0: { min: 4600, defaultMs: 5000, max: 5600 },
  P1: { min: 4000, defaultMs: 4400, max: 5000 },
  P2: { min: 3600, defaultMs: 3900, max: 4400 },
};

export const PACE_PRESET_MULTIPLIERS: Readonly<Record<BroadcastPacePreset, number>> =
  BROADCAST_PACE_MULTIPLIERS;

/**
 * Computes human-readable post-card-land dwell on Normal (`broadcast` ~1.55x -> 900-1200ms)
 * and Relaxed (`cinema` ~1.85x -> 1150-1550ms) while keeping Fast (`snappy`) crisp!
 */
export function resolveHumanReadingCpuDwellMs(
  rawDwellMs: number,
  pacePreset: BroadcastPacePreset,
  opts?: { hasMicroVictory?: boolean; microVictoryDurationMs?: number },
): number {
  const safeRaw = Number.isFinite(rawDwellMs) && rawDwellMs > 0 ? rawDwellMs : 720;
  if (pacePreset === 'snappy') {
    const fastBase = Math.max(260, Math.round(safeRaw * PACE_PRESET_MULTIPLIERS.snappy));
    if (opts?.hasMicroVictory) {
      return Math.max(
        fastBase,
        Math.max(760, Math.min(1250, Math.round((opts.microVictoryDurationMs ?? 1100) * 0.78))),
      );
    }
    return fastBase;
  }
  const cadenceMul = pacePreset === 'cinema' ? 1.85 : NORMAL_PACE_HUMAN_CADENCE_SCALE;
  const minReadMs = pacePreset === 'cinema' ? 1150 : CPU_CARD_LAND_READ_MIN_MS;
  const maxReadMs = pacePreset === 'cinema' ? 1550 : CPU_CARD_LAND_READ_MAX_MS;
  const baseRead = clamp(Math.round(safeRaw * cadenceMul), minReadMs, maxReadMs);
  if (opts?.hasMicroVictory) {
    return Math.max(baseRead, Math.max(1200, Math.min(1950, opts.microVictoryDurationMs ?? 1450)));
  }
  return baseRead;
}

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
  /** Grand-Slam casino suspense loop (ducks jazz -11dB + chest-timpani heartbeat on All-In / River Sweat / BJ Peek). */
  setCasinoSuspenseMode?(
    mode: 'poker_all_in_runout' | 'poker_river_sweat' | 'blackjack_dealer_peek_suspense' | 'none',
    durationMs?: number,
  ): void | Promise<void>;
  /** Grand-Slam Sergio Leone Stare-Down audio hush + subtle physical micro-tell at 360-480ms push-in lock! */
  startStareDown?(opts?: {
    seatCompass?: SeatCompass;
    tellKind?: 'nervous_bluff' | 'calm_monster' | 'neutral';
    mascotId?: MascotId;
  }): void | Promise<void>;
  stopStareDown?(releaseMs?: number): void;
  playPokerFlopCascade?(intervalMs?: number): void | Promise<void>;
  playPokerStreetReveal?(street: 'turn' | 'river', isAllInSweat?: boolean): void | Promise<void>;
  playPokerRabbitHuntReveal?(): void | Promise<void>;
  playBlackjackShoeHit?(hitIndex?: number, seatCompass?: SeatCompass): void | Promise<void>;
  /** Crisp unpitched double clay/wood inflection when Turn/River flips the All-In equity leader! */
  playEquitySwingTick?(favoredHuman: boolean): void | Promise<void>;
  /** Subtly warms/energizes room mix on hot streaks / big pots (0.0000 Own Music leak!). */
  setTableHeatTier?(tier: BroadcastTableHeatTier): void;
  /** Pot-Gravity mix tuck when pot crosses 15xBB (tucks parlor chatter -2.5..-3.8 dB). */
  setPotGravityMix?(potBigBlinds: number): void;
  playBlackjackCutCardFlick?(): void | Promise<void>;
  playFlashBluffReveal?(reactorCount?: number): void | Promise<void>;
  /** North Star TV sports-brass split-screen & Go Fish ask stinger (`05`/`06`/`07`/War Tie). */
  playBroadcastSplitScreenStinger?(
    kind: 'poker_allin' | 'old_maid_final' | 'war_clash' | 'gofish_ask',
  ): void | Promise<void>;
  /** BPM-coupled tension heartbeat synced to live Gameplay heartRateBpm telemetry. */
  setTensionHeartbeatBpm?(bpm: number | null): void;
  /** Subtle toggleable studio crowd gasp/applause/murmur on major broadcast swings. */
  playBroadcastCrowdReaction?(kind: 'gasp' | 'applause' | 'murmur', intensity01?: number): void | Promise<void>;
  /** Phase-2 Two-Tier `0°` Iso-Cam vs. Overhead Felt Perspective Audio Mix + Beat-2 thinking tank lines. */
  setCameraPerspectiveMix?(
    perspective: BroadcastCameraPerspective,
    opts?: {
      seatOrId?: string | null;
      mascotId?: MascotId | null;
      transitionMs?: number;
      thinkingTier?: PreActionThinkTier;
      preActionThinkMs?: number;
    },
  ): void;
  /** Wave 4.5 4-Network Commercial Live-TV Broadcast Audio Hooks (Audio `086ef4f8` + Lead `TableCameraOrchestrator.ts:369` 1:1 contract). */
  setBroadcastStyle?(style: TelevisedBroadcastStyleId | TvBroadcastStyleId): void;
  playBroadcastChannelIdent?(styleOverride?: TelevisedBroadcastStyleId | TvBroadcastStyleId): void | Promise<void>;
  playBroadcastWipe?(tone?: string): void | Promise<void>;
  playBroadcastLowerThirdTick?(): void | Promise<void>;
  playBroadcastInstantReplaySting?(kind?: string): void | Promise<void>;
  playBroadcastDramaticRiser?(intensityOrSilenceDropMs?: number): void | Promise<void>;
  playBroadcastDramaMoment?(kind: TvDramaMomentKind): void | Promise<void>;
}

export type BroadcastDirectorAudioBridge = BroadcastAudioBridge;

const CANONICAL_STUDIO_SEAT_ORDER: readonly string[] = [
  'west',
  'west_near',
  'west_far',
  'cpu-west',
  'cpu-1',
  'north',
  'dealer',
  'cpu-north',
  'cpu-2',
  'east',
  'east_far',
  'east_near',
  'cpu-east',
  'cpu-3',
];

export interface BroadcastCameraRequest {
  tier: CameraTier;
  priority?: BanterPriority;
  cutawayKind?: BroadcastCutawayKind;
  focusSeatOrId?: string;
  seatCompass?: BroadcastSeatCompass;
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
    | 'yielded_to_player'
    | 'player_angle_preserved'
    | 'calm_hold_preserved'
    | 'sticky_stage_preserved'
    | 'split_screen_ineligible'
    | 'chained_rival_active'
    | 'routine_war_flip_suppressed'
    | 'protected_showcase_active';
  tier: CameraTier;
  cutawayKind: BroadcastCutawayKind | null;
  directorOwned: boolean;
  shotRequest: BroadcastDirectorShotRequest | null;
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
  shotRequest: BroadcastDirectorShotRequest | null;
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
  seatCompass?: BroadcastSeatCompass;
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
  seatCompass?: BroadcastSeatCompass;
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
  /** Active game show identity for 6-Show editorial typography & motion signatures. */
  gameId?: GameId;
  /** Balatro escalation tier (0 = standard, 1..4 = escalating sheen, spring punch & streak flourish). */
  escalationTier?: EscalationTier;
  /** Compact zero-ellipsis streak/heat flourish tag (e.g. `2× STREAK`, `DOUBLE WAR`). */
  streakLabel?: string;
  /** Optional suit accent for Wild-8 reversals or Q♠ dread drops. */
  suitAccent?: BroadcastSuitAccent;
  /** Ringside Classic War 1-2-3-FLIP! progress pip indicator. */
  strikeStep?: 1 | 2 | 3 | 4;
  /** Televised WSOP Texas Hold'em 4-street progress indicator (1=Pre, 2=Flop, 3=Turn, 4=River). */
  streetStep?: 1 | 2 | 3 | 4;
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
  seatId?: string;
  seatName: string;
  mascotId?: MascotId;
  cards: readonly string[];
  meldGroups?: readonly (readonly string[])[];
  layoffs?: readonly string[];
  deadwood?: readonly string[];
  deadwoodPts?: number;
  /** Optional Hold'em Showdown hand rank label (e.g. `"Two Pair, Aces & Tens"`). */
  handRankLabel?: string;
  /** True when a beaten seat legally mucked at Showdown instead of tabling cards. */
  mucked?: boolean;
  /** True for the pot winner row(s) at Hold'em Showdown. */
  isWinner?: boolean;
}

export interface BroadcastShowdownGinBreakdown {
  outcome: string;
  knockerLabel: string;
  defenderLabel: string;
  layoffsLabel?: string;
}

export interface BroadcastShowdownPokerPot {
  label: string;
  amount: number;
  winnerNames: readonly string[];
}

export interface BroadcastShowdownPokerBreakdown {
  winningHandRank: string;
  winningCards?: readonly string[];
  boardCards?: readonly string[];
  pots?: readonly BroadcastShowdownPokerPot[];
  isSplitPot?: boolean;
}

export interface BroadcastShowdownBlackjackHand {
  handLabel: string;
  totalText: string;
  outcome: 'blackjack' | 'win' | 'push' | 'lose' | 'bust' | 'surrender';
  payoutText: string;
  wasDoubled?: boolean;
}

export interface BroadcastShowdownBlackjackBreakdown {
  dealerTotalText: string;
  dealerCards?: readonly string[];
  hands: readonly BroadcastShowdownBlackjackHand[];
  netDeltaText?: string;
}

export interface BroadcastShowdownState {
  active: boolean;
  gameId?: GameId;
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
  /** Suppress redundant HTML card-chip rows in X-Ray when the 3D table already splays all cards face-up. */
  suppressRedundantCardPills?: boolean;
  standings?: readonly BroadcastShowdownStanding[];
  revealedHands?: readonly BroadcastShowdownRevealedHand[];
  ginBreakdown?: BroadcastShowdownGinBreakdown | null;
  pokerBreakdown?: BroadcastShowdownPokerBreakdown | null;
  blackjackBreakdown?: BroadcastShowdownBlackjackBreakdown | null;
  /** Post-hand verified Rival Read Dossier unlock note (e.g. `"Gus double-blinks on missed River draws"`). */
  dossierUnlockNote?: string | BroadcastDossierUnlockNote | null;
  newlyUnlockedTitles?: readonly string[];
  /** Stage 5 3-Beat Tabletop Result Stage (`proof_on_felt` -> `payout_reaction` -> `result_strip`). */
  resultStageBeat?: BroadcastResultStageBeat;
  payoutChips?: number | null;
  payoutLabel?: string | null;
  careerBankrollAfter?: number | null;
  lastHandCareerDelta?: number | null;
  careerTierLabel?: string | null;
  matchHighlight?: string | null;
  winnerSeatId?: string | null;
  winningCardIds?: readonly string[];
  /** Superstar Pillar 2 (`Plate 22`): Insider `"TAPE READ: Gus bluffed 7♣ 2♦ on Tilt at ♥138!"` breakdown line. */
  tapeBreakdownLine?: string | null;
  /** Superstar Pillar 3 (`Plate 22`): Gleaming brass bounty callout (`"KNOCKOUT BOUNTY +$150"`, `"NATURAL 21 BONUS"`). */
  bountyLabel?: string | null;
  hotStreakCount?: number;
  hotStreakMultiplier?: number;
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
  /** `[BUG-056]` Persistent Oklahoma Gin knock ceiling (`0` = `GIN ONLY`, `1..10` = `KNOCK ≤ N`). */
  knockLimit?: number | null;
  /** `[BUG-056]` True when Oklahoma Gin upcard was a Spade (`♠ 2×` double-value hand). */
  doubleSpades?: boolean;
  /** `[BUG-057]` Live 4P Crazy Eights: Action Club turn direction (`↻` CW vs `↺` CCW). */
  turnDirection?: 'cw' | 'ccw';
  /** `[BUG-057]` Monotonic sequence counter bumped on Jack Reverse to trigger directional flash! */
  reverseFlashSeq?: number;
  /** Texas Hold'em structured Row-0 telemetry (`BLINDS $10/$20 · POT $140 · TURN`). */
  pokerBlindsText?: string;
  pokerPotAmount?: number;
  pokerStreet?: 'PRE' | 'FLOP' | 'TURN' | 'RIVER' | 'SHOWDOWN';
  pokerAllIn?: boolean;
  /** Casino Blackjack structured Row-0 telemetry (`SHOE 284c · BANK $1,250 · BET $50` / `HAND 1/2`). */
  blackjackShoeRemaining?: number;
  blackjackBankroll?: number;
  blackjackBetAmount?: number;
  blackjackActiveHandIndex?: number;
  blackjackTotalHands?: number;
}

export type BroadcastHeatAuraKind =
  | 'none'
  | 'war_spotlight'
  | 'hearts_dread'
  | 'old_maid_prowl'
  | 'gofish_glint'
  | 'gin_focus'
  | 'crazy_heat'
  | 'poker_allin_gold'
  | 'blackjack_peek_tension'
  | 'table_heat_ember';

export interface DecisionBeatCameraSpec {
  escalationTier: EscalationTier;
  /** Subtle hero FOV tightening during tense decision beats (`0` calm -> `-3.2°` climax heat). */
  fovDeltaDeg: number;
  /** Steadicam organic breathing multiplier (`0.8` calm -> `1.35` climax heat). */
  breathingScale: number;
  /** Gentle horizontal hover yaw steering during Old Maid Tell-Hunter fan inspection (`±0.06 rad`). */
  hoverYawRad: number;
  hoverSeatOrId: string | null;
  oldMaidHoverTension01: number;
  heatAuraKind: BroadcastHeatAuraKind;
  heatIntensity01: number;
  focusPressureLabel: string | null;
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
  /** True during the brief diegetic crimson edge-pulse when Hearts break. */
  heartsBrokenPulseActive?: boolean;
  heartsBrokenPulseSeq?: number;
  /** Active per-game diegetic optical lens pulse (War gold clash, Go Fish glint, Gin caliper, Crazy 8 suit burst, etc.). */
  opticalPulse?: BroadcastOpticalPulseState | null;
  /** Live Balatro-style hand momentum / escalation state. */
  momentum?: BroadcastMomentumState;
  /** Heat-coupled living decision-beat camera breathing & peripheral optical aura spec. */
  decisionHeat?: DecisionBeatCameraSpec;
  /** Active true WebGL2 3D Split-Screen presentation state (drives razor-thin brushed-brass divider seam). */
  splitScreen?: BroadcastSplitScreenState | null;
  /** Honest face-up All-In Runout live equity & outs telemetry (strictly null whenever any hole card is hidden!). */
  allInEquity?: BroadcastAllInEquityState | null;
  /** Active Sergio Leone / Casino Royale Stare-Down room-dim state (ZERO cheat/bluff text!). */
  stareDown?: BroadcastStareDownState | null;
  /** Active tactile felt prompt cue (`"↑ SWIPE TO SWEAT THE RIVER"` / `"TAP TO PEEL DOUBLE!"`). */
  tableCue?: BroadcastTableCueState | null;
  /** Synchronized `0 | 1 | 2 | 3` Table Heat streak tier (drives `body[data-table-heat]` + salon ember aura!). */
  tableHeatTier?: BroadcastTableHeatTier;
  /** North Star `07`: Live WebGL2 `~96×96` PiP reaction cam bezel state (null when hidden or <= 1 rival). */
  pipFeed?: BroadcastPipFeedState | null;
  /** North Star `08`/`09`: Interactive Dual Straight-On (`0°`) Rival TV Monitors state (strictly 2 distinct rivals). */
  dualMonitors?: BroadcastDualMonitorsState | null;
  /** Phase-2 `95/5` Locked TV Control-Room Camera Budget Telemetry (`>= 95%` Cam A/B/C vs `<= 5%` Cam D). */
  cameraBudget?: BroadcastCameraBudgetTelemetry;
  /** Active camera view mode (`tv_broadcast` | `head_turn_pov` | `classic_seated` | `overhead`). */
  cameraViewMode?: BroadcastCameraViewMode;
  /** Live Seated Human Head-Turn POV pose telemetry when `cameraViewMode === 'head_turn_pov'`. */
  headTurnPov?: HeadTurnPovState | null;
  /** Live Safe-Area Layout Bus insets (`48px` top / `24px` bottom Pixel 11 Pro XL + `--cornice-bottom`). */
  safeAreaInsets?: BroadcastSafeAreaInsets;
  /** Persistent Lower-Third Broadcast Action Stamp so every `0°` Close-Up & Split-Screen is unmistakable. */
  actionStamp?: BroadcastActionStampState | null;
  /** Sculpted Carved-Walnut & Antique-Brass ESPN/WSOP 8-Camera Street & Action Lower-Third Package. */
  tvLowerThird?: BroadcastTvLowerThirdState | null;
  /** Stage 4 Large (`18–22px`) Dedicated Zero-Overlap Factual Action Statement Banner (ZERO word salad!). */
  actionStatement?: BroadcastActionStatementState | null;
  /** True in Stage 4 live gameplay: suppresses legacy AI flavor banter cards completely. */
  zeroWordSaladMode?: boolean;
  /** Wave 4.5 Active Prime-Time TV Broadcast Style (`5` distinct visual show packages). */
  tvBroadcastStyle?: TvBroadcastStyleId;
  /** Wave 4.5 Canonical 4-Package Studio Televised Broadcast Style (`championship_wsop | grand_slam_invitational | studio_showtime | late_night_cinema`). */
  televisedStyle?: TelevisedBroadcastStyleId;
  /** Wave 4.5 Active 8-Game Network Theme synced 1:1 with Mobile UI `--s4-net-*` tokens. */
  tvNetworkTheme?: GameId | null;
  /** Wave 4.5 Active TV Channel Identity (`WSOP`, `VIP 21`, `CLASH`, `GFTV`, `OMTV`, `GRAND SLAM`, `GIN TV`, `C8 LIVE`). */
  tvChannel?: TvChannelIdentity | null;
  /** Wave 4.5 Skippable Hand-1 Matchup Tale-of-the-Tape Bumper (`1,550ms`, instant 1-frame tap dismiss!). */
  matchupBumper?: BroadcastMatchupBumperState | null;
  /** Wave 4.5 Live `INSTANT REPLAY` / `KEY PLAY` / `MATCH POINT` Drama Stamp. */
  keyPlayBadge?: BroadcastKeyPlayBadgeState | null;
  /** Wave 4.5 Live ESPN/WSOP Lower-Third Stat Card (`<= 36` chars, zero overlap with cards or action statements!). */
  tvStatCard?: (TvLowerThirdStatCard & { active: boolean; expiresAtMs: number }) | null;
  /** Wave 4.5 Off-Actor Bystander Silent Reaction Cutaway Tag (`GUS · SWEATING`, `CLEO · PLOTTING`). */
  reactionCutaway?: (TvReactionCutawaySpec & { active: boolean; expiresAtMs: number }) | null;
  /** Stage 5 Silent Camera-Matched Broadcast Transition sequence & kind (Producer #1 & #10 — ZERO audio swoosh!). */
  broadcastWipeSeq?: number;
  broadcastWipeTone?: 'gold' | 'crimson' | 'emerald' | 'cobalt';
  broadcastTransitionKind?: BroadcastTransitionKind;
  /** Stage 5 Hero Participation Mode (`active` = calm clockwise play; `spectating_*`/`showdown` = full TV drama). */
  heroParticipationState?: BroadcastHeroParticipationState;
  /** Wave 4.5 Active Poker Street for crisp WSOP `PRE • FLOP • TURN • RIVER` progress pips. */
  pokerStreet?: 'preflop' | 'flop' | 'turn' | 'river' | 'showdown' | null;
  /** Wave 4.5 Part 3 (`W45-Q3` / Exec Driver P1): Compact Wimbledon/Noir Live Standings Scorebug
   *  listing off-monitor active rivals when `Grand Slam` or `Noir` switches 3P/4P into Single Corner `0°` PiP! */
  standingsTicker?: readonly {
    seatId: string;
    name: string;
    stat: string;
    isFolded?: boolean;
    isDanger?: boolean;
  }[] | null;
  /** Live straight-on main camera focus seatId (`null` when Steep Overhead Felt) for `[BUG-S4-C7-01]` DOM hard-lock! */
  mainCameraFocusSeatId?: string | null;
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
 * Formats an exact outs callout cleanly for ESPN / PokerGO All-In Runout graphics
 * (e.g. `"11 OUTS • Any ♥ or 9"` or `"DRAWING DEAD"`).
 */
function normalizeAllInOutsCallout(rawSummary: string | undefined, outsCount?: number): string | null {
  const cleaned = (rawSummary ?? '').replace(/\s+/g, ' ').trim();
  if (cleaned) {
    if (/^ahead$/i.test(cleaned)) return null;
    if (/drawing\s+dead/i.test(cleaned)) return 'DRAWING DEAD';
    const m = cleaned.match(/^(\d+)\s+outs?\s*(?:[·•:-]\s*(.+))?$/i);
    if (m) {
      const cnt = m[1];
      const detail = m[2]?.trim();
      return detail ? `${cnt} OUTS • ${detail}` : `${cnt} OUTS`;
    }
    return cleaned.slice(0, 32);
  }
  if (typeof outsCount === 'number' && Number.isFinite(outsCount)) {
    if (outsCount <= 0) return 'DRAWING DEAD';
    return `${Math.round(outsCount)} ${Math.round(outsCount) === 1 ? 'OUT' : 'OUTS'}`;
  }
  return null;
}

/**
 * Zero-glue adapter converting Gameplay's locked `PokerAllInEquityHud` (`visual.pokerHud.allInEquity`)
 * into `BroadcastAllInEquityState`. Strictly returns `null` whenever `isFaceUpRunout !== true` or
 * fewer than 2 active rows are present (100% honest zero-peeking guarantee!).
 */
export function buildAllInEquityStateFromHud(
  hud:
    | {
        street: 'preflop' | 'flop' | 'turn' | 'river';
        exact?: boolean;
        rows: ReadonlyArray<{
          seatId: string;
          name: string;
          mascotId?: MascotId;
          compass?: BroadcastSeatCompass;
          equityPct: number;
          handLabel?: string;
          outCards?: readonly unknown[];
          outsSummary?: string;
          isFavorite?: boolean;
          heartRateBpm?: number;
          cards?: readonly string[];
        }>;
        boardCards?: readonly string[];
        cardsToCome?: number;
        chipLeaderLabel?: string;
      }
    | null
    | undefined,
  opts: { isFaceUpRunout: boolean; potAmount?: number },
): BroadcastAllInEquityState | null {
  if (!opts.isFaceUpRunout || !hud || !Array.isArray(hud.rows) || hud.rows.length < 2) {
    return null;
  }
  const normalizedRows: BroadcastAllInEquityRow[] = hud.rows
    .map((r) => ({
      seatId: r.seatId,
      name: (r.name || r.seatId || 'Player').trim(),
      ...(r.mascotId ? { mascotId: r.mascotId } : {}),
      ...(r.compass ? { compass: r.compass } : {}),
      equityPct: Math.round(clamp(r.equityPct, 0, 100)),
      ...(r.handLabel ? { handLabel: r.handLabel } : {}),
      ...(Array.isArray(r.outCards) ? { outsCount: r.outCards.length } : {}),
      ...(r.outsSummary ? { outsSummary: r.outsSummary } : {}),
      isFavorite: Boolean(r.isFavorite),
      ...(typeof r.heartRateBpm === 'number' && Number.isFinite(r.heartRateBpm)
        ? { heartRateBpm: Math.round(r.heartRateBpm) }
        : {}),
      ...(Array.isArray(r.cards) && r.cards.length > 0 ? { cards: [...r.cards] } : {}),
    }))
    .slice(0, 6);

  if (normalizedRows.length < 2) return null;

  // Put Hero ('human' / 'south') on the left when Hero is involved; otherwise sort highest equity first.
  const heroIdx = normalizedRows.findIndex(
    (r) => r.seatId === 'human' || r.compass === 'south' || /^you$/i.test(r.name),
  );
  let ordered: BroadcastAllInEquityRow[];
  if (heroIdx >= 0) {
    const hero = normalizedRows[heroIdx];
    const others = normalizedRows
      .filter((_, idx) => idx !== heroIdx)
      .sort((a, b) => b.equityPct - a.equityPct);
    ordered = [hero, ...others];
  } else {
    ordered = [...normalizedRows].sort((a, b) => b.equityPct - a.equityPct);
  }

  const a = ordered[0];
  const b = ordered[1];
  const underdog = a.equityPct <= b.equityPct ? a : b;
  const maxPct = Math.max(a.equityPct, b.equityPct);
  const minPct = Math.min(a.equityPct, b.equityPct);

  const dramaTone: BroadcastAllInEquityState['dramaTone'] =
    maxPct >= 99 || minPct <= 0
      ? 'locked'
      : Math.abs(a.equityPct - b.equityPct) <= 10
        ? 'coin_flip'
        : 'dominant';

  const outsCallout =
    dramaTone === 'locked'
      ? 'DRAWING DEAD'
      : normalizeAllInOutsCallout(underdog.outsSummary, underdog.outsCount) ??
        normalizeAllInOutsCallout(a.outsSummary, a.outsCount) ??
        (dramaTone === 'coin_flip' ? 'COIN FLIP' : null);

  const sumTopTwo = a.equityPct + b.equityPct;
  const tiePct = ordered.length === 2 && sumTopTwo < 100 ? Math.max(0, 100 - sumTopTwo) : 0;

  return {
    isFaceUpRunout: true,
    street: hud.street,
    exact: hud.exact ?? true,
    ...(typeof opts.potAmount === 'number' && Number.isFinite(opts.potAmount) && opts.potAmount > 0
      ? { potAmount: Math.round(opts.potAmount) }
      : {}),
    rows: ordered,
    tiePct,
    outsCallout,
    dramaTone,
    ...(Array.isArray(hud.boardCards) && hud.boardCards.length > 0
      ? { boardCards: [...hud.boardCards] }
      : {}),
    ...(typeof hud.cardsToCome === 'number' && Number.isFinite(hud.cardsToCome)
      ? { cardsToCome: Math.max(0, Math.min(2, Math.trunc(hud.cardsToCome))) as 0 | 1 | 2 }
      : {}),
    ...(hud.chipLeaderLabel ? { chipLeaderLabel: hud.chipLeaderLabel } : {}),
  };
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
  text: string | null | undefined,
  maxChars: number = BANTER_MAX_MOBILE_CHARS,
): string {
  if (Number.isFinite(maxChars) && Math.floor(maxChars) <= 0) return '';
  return fitBroadcastText(String(text ?? ''), Number.isFinite(maxChars) ? maxChars : BANTER_MAX_MOBILE_CHARS);
}

/**
 * Enforces `<= 14` character frameless climax chyron badge budget via canonical `fitBroadcastText`.
 */
export function clampChyronBadge(
  badge: string | null | undefined,
  maxChars: number = CHYRON_MAX_BADGE_CHARS,
): string {
  if (Number.isFinite(maxChars) && Math.floor(maxChars) <= 0) return '';
  return fitBroadcastText(String(badge ?? ''), Number.isFinite(maxChars) ? maxChars : CHYRON_MAX_BADGE_CHARS);
}

/**
 * Enforces `<= 28` character frameless climax chyron detail budget via canonical `fitBroadcastText`.
 * `[BUG-046]` Compacts verbose parenthetical card units (`(+10 cards)` -> `(+10)`) BEFORE clamping
 * and guarantees ZERO unclosed mid-parenthesis cutoffs (`"(+10"` -> `"(+10)"` or clean strip)!
 */
export function clampChyronDetail(
  detail: string | null | undefined,
  maxChars: number = CHYRON_MAX_DETAIL_CHARS,
): string {
  const budget = Number.isFinite(maxChars) ? Math.floor(maxChars) : CHYRON_MAX_DETAIL_CHARS;
  if (budget <= 0) return '';
  let candidate = String(detail ?? '')
    .trim()
    // `[BUG-054]` Defensive broadcast grammar polish (never ship `"You one card away"`!)
    .replace(/\bYou\s+one\s+card\s+away!?/i, "You're one card away!");
  if (candidate.length > budget) {
    // Compact `(+10 cards)` / `(+4 pts)` -> `(+10)` / `(+4)` so spoils totals stay 100% readable inside 28 chars!
    candidate = candidate.replace(/\(([+-]?\d+)\s+(?:cards?|pts?)\)/gi, '($1)');
  }
  if (candidate.length > budget && /\s*(?:>|beats)\s+/i.test(candidate)) {
    // [q32_03] Preserve full Poker rank identity on head-to-head comparisons (`Two Pair (Kings & 8s) > Pair of Kings` ->
    // `Two Pair (K & 8) > Pair (Ks)`, <= 28 chars) instead of slicing mid-phrase to a dangling `> Pair`!
    const compactFace = (s: string): string =>
      s
        .replace(/\bAces\b/gi, 'As')
        .replace(/\bKings\b/gi, 'Ks')
        .replace(/\bQueens\b/gi, 'Qs')
        .replace(/\bJacks\b/gi, 'Js');
    const compactSingleFace = (s: string): string =>
      s
        .replace(/\bAces?\b/gi, 'A')
        .replace(/\bKings?\b/gi, 'K')
        .replace(/\bQueens?\b/gi, 'Q')
        .replace(/\bJacks?\b/gi, 'J')
        .replace(/\b(10|[2-9])s\b/gi, '$1');
    let pokerComp = candidate
      .replace(/\bbeats\s+(?:your\s+)?/gi, '> ')
      .replace(/\bPair\s+of\s+([A-Za-z0-9]+)/gi, (_m, r: string) => `Pair (${compactFace(r)})`);
    if (pokerComp.length > budget) {
      pokerComp = pokerComp.replace(/\(([^)]+)\)/g, (_m, inner: string) =>
        inner.includes('&') ? `(${compactSingleFace(inner)})` : `(${compactFace(inner)})`,
      );
    }
    if (pokerComp.length > budget) {
      pokerComp = pokerComp.replace(/\(([^)]+)\)/g, (_m, inner: string) => `(${compactSingleFace(inner)})`);
    }
    if (pokerComp.length <= budget) {
      candidate = pokerComp;
    } else {
      // Never leave a dangling broken RHS (`> Pair`, `> Two`, `> Three`); drop the comparison cleanly to keep the winning hand intact!
      const lhsOnly = candidate.split(/\s*(?:>|beats)\s+/i)[0]?.trim() ?? candidate;
      if (lhsOnly.length >= 6) {
        candidate = lhsOnly;
      }
    }
  }
  let fitted = fitBroadcastText(candidate, budget);
  const openCount = (fitted.match(/\(/g) ?? []).length;
  const closeCount = (fitted.match(/\)/g) ?? []).length;
  if (openCount > closeCount) {
    const lastOpen = fitted.lastIndexOf('(');
    const tail = fitted.slice(lastOpen);
    if (/^\([+-]?\d+$/.test(tail) && fitted.length + 1 <= budget) {
      fitted = `${fitted})`;
    } else if (/^\([+-]?\d+$/.test(tail) && lastOpen > 0) {
      // Fit closed numeric parens cleanly by trimming 1 trailing char before '(' if needed
      fitted = `${fitted.slice(0, lastOpen).trimEnd()} ${tail})`;
      if (fitted.length > budget) {
        fitted = fitted.slice(0, lastOpen).trimEnd();
      }
    } else {
      fitted = fitted.slice(0, lastOpen).trimEnd();
    }
  }
  return fitted;
}

const HIGH_IMPACT_WORDS =
  /^(?:(?:10|[2-9JQKA])[♠♥♦♣]|(?:10|[2-9JQKA])s|Queen|Queens|King|Kings|Jack|Jacks|Ace|Aces|Spades|Hearts|Diamonds|Clubs|Gin|Knock|Knocked|Undercut|Moon|Hook|War|Bluff|Wild|Book|Books|Trio|Trios|Meld|Melds|Deadwood|Sweep|Flush|Royal|Fold|Raise|Check|All-In|Snap|Stolen)$/i;

/**
 * Picks at most 1 kinetic gold emphasis token from a short mobile banter line.
 * Only highlights genuine card notations (`Q♠`, `10♥`), plural ranks (`4s`, `8s`),
 * or authentic card-game terms — NEVER random mid-sentence filler words like `"table's"`.
 * Splits cleanly across em-dashes (`—`) and en-dashes (`–`) so compound phrases
 * like `"4s—steady"` highlight ONLY a single crisp token.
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

  // Pass 1: Exact card symbols (`Q♠`, `2♣`, `10♥`) or plural ranks (`4s`, `8s`, `10s`)
  for (const tok of tokens) {
    const stripped = tok.replace(/^["'“”‘’(\[—–-]+|["'“”‘’)\],.!?;:—–-]+$/g, '');
    if (/^(?:10|[2-9JQKA])[♠♥♦♣]$/i.test(stripped) || /^(?:10|[2-9JQKA])s$/i.test(stripped)) {
      return stripped;
    }
  }

  // Pass 2: Authentic card ranks, suits, and card-game terms ONLY (zero arbitrary longest-word fallback!)
  for (const tok of tokens) {
    const stripped = tok.replace(/^["'“”‘’(\[—–-]+|["'“”‘’)\],.!?;:—–-]+$/g, '');
    if (stripped.length >= 2 && HIGH_IMPACT_WORDS.test(stripped)) {
      return stripped;
    }
  }

  return null;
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
  private suppressTallyForTopMode = false;
  private readonly holdThresholdMs: number;

  constructor(holdThresholdMs: number = TABLE_CAM_HOLD_THRESHOLD_MS) {
    this.holdThresholdMs = Math.max(80, holdThresholdMs);
  }

  public getSnapshot(): TableCamSnapshot {
    const active = this.mode !== 'off';
    const isLocked = this.mode === 'locked';
    const tallyLabel: TableCamSnapshot['tallyLabel'] =
      this.mode === 'locked'
        ? this.suppressTallyForTopMode
          ? ''
          : '● LOCKED'
        : this.mode === 'momentary_peek'
          ? '● OVERHEAD'
          : '';
    return {
      mode: this.mode,
      active,
      isLocked,
      tallyLabel,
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
    this.suppressTallyForTopMode = false;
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
    this.suppressTallyForTopMode = false;
    this.mode = this.mode === 'locked' ? 'off' : 'locked';
    return this.getSnapshot();
  }

  /**
   * `[BUG-047]` Activates unified Overhead mode from the top-bar `Top` view cycle WITHOUT
   * flashing the red `[◎]` Table-Cam `● LOCKED` viewfinder tally!
   */
  public lockForTopViewMode(): TableCamSnapshot {
    this.pointerActive = false;
    this.wasLockedOnDown = false;
    this.mode = 'locked';
    this.suppressTallyForTopMode = true;
    return this.getSnapshot();
  }

  public release(): TableCamSnapshot {
    this.pointerActive = false;
    this.wasLockedOnDown = false;
    this.suppressTallyForTopMode = false;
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

  /** Allows players to tap-to-dismiss the active banter line cleanly without locking out follow-ups. */
  public dismissActive(): boolean {
    if (!this.active) return false;
    this.active = null;
    if (this.pendingReply) {
      this.pendingReply = { ...this.pendingReply, readyAtMs: 0 };
    }
    return true;
  }

  /**
   * Displays the human player's own 2-tier table quip cleanly (`4.2s` default) and optionally
   * queues an in-character rival comeback after a short conversational beat.
   */
  public enqueuePlayerQuip(
    quip: {
      speakerName: string;
      text: string;
      tone?: 'neutral' | 'positive' | 'warning';
      dwellMs?: number;
      mascotId?: MascotId;
    },
    rivalReply: BanterCandidate | undefined,
    nowMs: number,
    replyPaceScale: number = 1.0,
  ): BanterEnqueueResult {
    this.tick(nowMs);
    const cleanText = enforceMobileBanterLength(quip.text, BANTER_MAX_MOBILE_CHARS);
    if (!cleanText) {
      return { accepted: false, preempted: false, reason: 'empty_text', item: null };
    }
    const wasActive = this.active !== null;
    const dwellMs = Math.round(clamp(quip.dwellMs ?? 4200, 2600, 5600));
    const item: ActiveBanterItem = {
      id: this.nextId++,
      seatId: 'human',
      mascotId: quip.mascotId ?? 'barnaby',
      speakerName: quip.speakerName.trim() || 'You',
      speakerBadge: null,
      text: cleanText,
      emphasisWord: pickEmphasisWord(cleanText),
      priority: 'P0',
      tone: quip.tone ?? 'positive',
      startedAtMs: nowMs,
      expiresAtMs: nowMs + dwellMs,
      vocalMood: undefined,
      seatCompass: 'south',
    };
    this.active = item;
    if (rivalReply) {
      // Hold player's quip cleanly for its full dwell (default 4.2s, or immediate if tapped to dismiss),
      // then fire the rival's voiced comeback right after a short 250ms conversational beat!
      this.pendingReply = {
        candidate: rivalReply,
        readyAtMs: nowMs + dwellMs + 250,
        paceScale: replyPaceScale,
      };
    } else {
      this.pendingReply = null;
    }
    return { accepted: true, preempted: wasActive, reason: 'displayed', item: { ...item } };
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

    // Hard per-seat cooldown (>= 6000ms) for rival seats (player quip replies bypass when queued explicitly)
    const cooldownLeft =
      opts?.isPendingExchangeReply || candidate.seatId === 'human'
        ? 0
        : this.getSeatCooldownRemainingMs(candidate.seatId, nowMs);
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

    // Zero premature mid-sentence overwrite:
    // - Urgent P0 climax can preempt a lower-priority P1/P2 line immediately (and preempt an armed non-P0 air pocket).
    // - Every displayed line is otherwise protected for at least `BANTER_MIN_HOLD_BEFORE_REPLACE_MS` (2,600ms)
    //   so humans always have time to read before a newer P0 or P1 (over P2) can replace it!
    let preempted = false;
    if (this.active && nowMs < this.active.expiresAtMs) {
      const elapsedMs = Math.max(0, nowMs - this.active.startedAtMs);
      const canPreemptImmediate = candidate.priority === 'P0' && this.active.priority !== 'P0';
      const canReplaceAfterMinHold =
        elapsedMs >= BANTER_MIN_HOLD_BEFORE_REPLACE_MS &&
        (candidate.priority === 'P0' ||
          (candidate.priority === 'P1' && this.active.priority === 'P2'));
      if (!canPreemptImmediate && !canReplaceAfterMinHold) {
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
    const resolvedVocalMood: AnimalVocalMood | undefined =
      candidate.seatId === 'human'
        ? undefined
        : candidate.vocalMood ??
          (candidate.tone === 'warning'
            ? 'salty'
            : candidate.tone === 'positive'
              ? 'cheer'
              : 'curious');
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
      vocalMood: resolvedVocalMood,
      seatCompass: candidate.seatCompass,
    };

    this.active = item;
    if (candidate.seatId !== 'human') {
      this.lastSeatSpokeAtMs.set(candidate.seatId, nowMs);
    }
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
  // Emit canonical v2.0 + Producer Showrunner 6-Camera DirectorShotPreset values natively!
  switch (kind) {
    case 'eyes_over_cards':
      return 'eyes_over_cards';
    case 'close_up_rival':
      return 'close_up_rival';
    case 'macro_felt':
      return 'macro_felt';
    case 'whip_pan_chain':
      return 'whip_pan_chain';
    case 'table_cam':
      return 'table_cam';
    case 'rail_left':
      return 'rail_left';
    case 'rail_right':
      return 'rail_right';
    case 'table_showcase_overhead':
      return 'table_showcase_overhead';
    case 'cross_table_cam':
      return 'cross_table_cam';
    case 'classic_seated':
      return 'classic_seated';
    case 'player_ots':
      return 'player_ots';
    case 'side_duel_angle':
      return 'side_duel_angle';
    case 'rival_pan_iso':
      return 'rival_pan_iso';
    case 'overhead_set_showcase':
      return 'overhead_set_showcase';
    case 'master_establishing':
      return 'master_establishing';
    case 'split_screen_duel':
      return 'split_screen_duel';
    case 'iso_actor_0deg':
      return 'iso_actor_0deg';
    case 'overhead_felt_action':
      return 'overhead_felt_action';
    case 'head_turn_pov':
      return 'head_turn_pov';
    case 'table_rail_pot_cam':
      return 'table_rail_pot_cam' as DirectorShotPreset;
    case 'macro_card_reveal_cam':
      return 'macro_card_reveal_cam' as DirectorShotPreset;
    case 'chip_rail_macro':
      return 'chip_rail_macro' as DirectorShotPreset;
    case 'card_laydown_overhead':
      return 'card_laydown_overhead' as DirectorShotPreset;
    case 'war_4th_card_split':
      return 'war_4th_card_split' as DirectorShotPreset;
    case 'room_establisher_brief':
      return 'room_establisher_brief' as DirectorShotPreset;
    case 'calm_tell_closeup':
      return 'calm_tell_closeup' as DirectorShotPreset;
    case 'wsop_rail_holecam':
      return 'wsop_rail_holecam' as DirectorShotPreset;
    default:
      return 'overhead_felt_action';
  }
}

function isPlayerPlayableHomeAngle(kind: BroadcastCutawayKind | null): boolean {
  return (
    kind === 'player_ots' ||
    kind === 'side_duel_angle' ||
    kind === 'master_establishing' ||
    kind === 'classic_seated' ||
    kind === 'iso_actor_0deg' ||
    kind === 'overhead_felt_action' ||
    kind === 'head_turn_pov'
  );
}

function isDistinctNonHumanRivalId(seatId: string | null | undefined): boolean {
  if (!seatId) return false;
  const low = seatId.trim().toLowerCase();
  return low.length > 0 && low !== 'human' && low !== 'south';
}

function normalizeIdentityKey(id: string | null | undefined): string {
  return (id ?? '').trim().toLowerCase();
}

function formatCardChipCompact(card: Card): string {
  const rankMap: Record<number, string> = {
    14: 'A',
    13: 'K',
    12: 'Q',
    11: 'J',
  };
  const suitMap: Record<Card['suit'], string> = {
    spades: '♠',
    hearts: '♥',
    diamonds: '♦',
    clubs: '♣',
  };
  return `${rankMap[card.rank] ?? String(card.rank)}${suitMap[card.suit] ?? ''}`;
}

/**
 * HARD ZERO-DUPLICATE CHARACTER LAW:
 * Verifies two broadcast feed slots depict strictly distinct seats AND strictly distinct animal mascots
 * so the same animal NEVER renders twice across Split-Screen, PiP, or Dual Rival Monitors!
 */
export function areDistinctCharacters(
  aSeatId: string | null | undefined,
  aMascotId: MascotId | string | null | undefined,
  bSeatId: string | null | undefined,
  bMascotId: MascotId | string | null | undefined,
): boolean {
  const aSeat = normalizeIdentityKey(aSeatId);
  const bSeat = normalizeIdentityKey(bSeatId);
  if (!aSeat || !bSeat || aSeat === bSeat) return false;
  const aMascot = normalizeIdentityKey(aMascotId);
  const bMascot = normalizeIdentityKey(bMascotId);
  if (aMascot && bMascot && aMascot === bMascot) return false;
  // Also prevent seatId === other mascotId alias collisions (e.g. 'gus' vs 'gus'!).
  if (aMascot && aMascot === bSeat) return false;
  if (bMascot && bMascot === aSeat) return false;
  return true;
}

/**
 * Enforces the Zero-Duplicate Split-Screen Law:
 * - `rival_vs_rival` is permitted ONLY when `activeRivalCount` allows 2+ rivals AND left/right pass
 *   `areDistinctCharacters` (distinct non-human seatIds AND distinct mascotIds).
 * - On Hero vs. 1 Rival (`1v1`) or any duplicate character collision, deterministically falls back
 *   to `'rival_vs_felt'` (Rival vs. Hero Cards/Felt Board) — NEVER cloning an animal!
 */
export function resolveZeroDuplicateSplitMode(params: {
  requestedMode: SplitScreenMode;
  primarySeatOrId?: string | null;
  primaryMascotId?: MascotId | null;
  secondarySeatOrId?: string | null;
  secondaryMascotId?: MascotId | null;
  activeRivalCount?: number;
}): {
  mode: SplitScreenMode;
  primarySeatOrId: string;
  secondarySeatOrId: string | null;
  downgradedFromDuplicate: boolean;
} {
  const rawPrimary = (params.primarySeatOrId ?? 'north').trim() || 'north';
  const primary = isDistinctNonHumanRivalId(rawPrimary) ? rawPrimary : 'north';
  if (params.requestedMode !== 'rival_vs_rival') {
    return {
      mode: 'rival_vs_felt',
      primarySeatOrId: primary,
      secondarySeatOrId: null,
      downgradedFromDuplicate: false,
    };
  }
  const hasRoomForTwoRivals =
    params.activeRivalCount === undefined || params.activeRivalCount >= 2;
  const distinctTwoRivals =
    hasRoomForTwoRivals &&
    isDistinctNonHumanRivalId(primary) &&
    isDistinctNonHumanRivalId(params.secondarySeatOrId) &&
    areDistinctCharacters(
      primary,
      params.primaryMascotId,
      params.secondarySeatOrId,
      params.secondaryMascotId,
    );
  if (!distinctTwoRivals) {
    return {
      mode: 'rival_vs_felt',
      primarySeatOrId: isDistinctNonHumanRivalId(primary) ? primary : 'north',
      secondarySeatOrId: null,
      downgradedFromDuplicate: true,
    };
  }
  return {
    mode: 'rival_vs_rival',
    primarySeatOrId: primary,
    secondarySeatOrId: params.secondarySeatOrId!.trim(),
    downgradedFromDuplicate: false,
  };
}

/**
 * Enforces the Stage 3 Hard Zero-Duplicate PiP Reaction Cam Law (`#2 WORST`):
 * Hides PiP (`null`) whenever:
 * 1. `activeRivalCount <= 1` (1v1 already fills the main frame),
 * 2. Candidate matches `mainSeatId` / `mainMascotId`,
 * 3. Candidate matches ANY live character rendered in the main camera (`visibleMainPassSeatIds` / `visibleMainPassMascotIds`!), OR
 * 4. Portrait Blackjack Dealer fail-safe: NEVER stamps Dealer PiP on top of Dealer already framed in Portrait main pass!
 */
export function resolveZeroDuplicatePipFeed(params: {
  candidate: Omit<BroadcastPipFeedState, 'active'> | null | undefined;
  mainSeatId?: string | null;
  mainMascotId?: MascotId | null;
  activeRivalCount?: number;
  visibleMainPassSeatIds?: readonly string[];
  visibleMainPassMascotIds?: readonly MascotId[];
  eliminatedSeatIds?: readonly string[];
  gameId?: GameId;
  orientation?: BroadcastOrientation;
  mainPreset?: DirectorShotPreset | BroadcastCutawayKind | null;
  /** Optional known House Dealer mascotId (double-locks Portrait BJ against aliased duplicate Dealer PiP). */
  dealerMascotId?: MascotId | null;
  /** Only true if Graphics explicitly confirms House Dealer is feathered out of the main camera pass. */
  dealerFeatheredOut?: boolean;
}): BroadcastPipFeedState | null {
  if (!params.candidate) return null;
  if (typeof params.activeRivalCount === 'number' && params.activeRivalCount <= 1) {
    return null;
  }
  const mainSeat = (params.mainSeatId ?? params.candidate.mainSeatId ?? '').trim();
  const mainMascot = params.mainMascotId ?? params.candidate.mainMascotId ?? null;
  if (
    !isDistinctNonHumanRivalId(params.candidate.seatId) ||
    !areDistinctCharacters(params.candidate.seatId, params.candidate.mascotId, mainSeat, mainMascot)
  ) {
    return null;
  }
  const candSeatNorm = params.candidate.seatId.trim().toLowerCase();
  // [CAND1-P0-03A] NEVER open a PiP camera on a busted/eliminated/vacated seat (empty wooden chair)!
  const eliminatedSeats = params.eliminatedSeatIds ?? [];
  for (let i = 0; i < eliminatedSeats.length; i += 1) {
    const eSeat = String(eliminatedSeats[i] ?? '').trim().toLowerCase();
    if (eSeat && eSeat === candSeatNorm) {
      return null;
    }
  }
  if (/\b(busted|eliminated|out|vacated)\b/i.test(String(params.candidate.statusLabel ?? ''))) {
    return null;
  }
  const candMascotNorm = params.candidate.mascotId ? String(params.candidate.mascotId).trim().toLowerCase() : '';
  const visibleSeats = params.visibleMainPassSeatIds ?? [];
  for (let i = 0; i < visibleSeats.length; i += 1) {
    const vSeat = String(visibleSeats[i] ?? '').trim().toLowerCase();
    if (!vSeat) continue;
    if (
      vSeat === candSeatNorm ||
      ((vSeat === 'north' || vSeat === 'dealer') && (candSeatNorm === 'north' || candSeatNorm === 'dealer'))
    ) {
      return null;
    }
  }
  const visibleMascots = params.visibleMainPassMascotIds ?? [];
  for (let i = 0; i < visibleMascots.length; i += 1) {
    const vMascot = String(visibleMascots[i] ?? '').trim().toLowerCase();
    if (vMascot && candMascotNorm && vMascot === candMascotNorm) {
      return null;
    }
  }
  // Producer Screenshot #1 Universal Blackjack Dealer Hard Double-Lock (ALL Orientations — Portrait, Landscape & Desktop):
  // House Dealer (`north`/`dealer`/Dealer badge/Dealer name/matching `dealerMascotId`) is ALWAYS framed in the main
  // pass — NEVER open a duplicate Dealer PiP unless Graphics explicitly confirms `dealerFeatheredOut === true`!
  const dealerMascotNorm = params.dealerMascotId ? String(params.dealerMascotId).trim().toLowerCase() : '';
  const isCandidateDealer =
    candSeatNorm === 'north' ||
    candSeatNorm === 'dealer' ||
    /dealer/i.test(candSeatNorm) ||
    /\bdealer\b/i.test(String(params.candidate.statusLabel ?? '')) ||
    /\bdealer\b/i.test(String(params.candidate.name ?? '')) ||
    Boolean(dealerMascotNorm && candMascotNorm && candMascotNorm === dealerMascotNorm);
  if (
    params.gameId === 'blackjack' &&
    isCandidateDealer &&
    params.dealerFeatheredOut !== true
  ) {
    return null;
  }
  return {
    ...params.candidate,
    active: true,
    mainSeatId: mainSeat,
    mainMascotId: mainMascot,
    framingMode: params.candidate.framingMode ?? 'front_0deg_headshot',
  };
}

/**
 * Enforces the Zero-Duplicate Multi-Monitor Law (`Stage 4` 2-Up 3P & 3-Up 4P Studio Monitors):
 * Deduplicates strictly by BOTH `seatId` AND `mascotId`, returning `null` unless at least 2 distinct rivals exist!
 */
export function resolveZeroDuplicateMultiMonitors(
  feeds: readonly BroadcastDualMonitorFeedItem[] | null | undefined,
  maxCount: 2 | 3 | 4 | 5 = 3,
): readonly BroadcastDualMonitorFeedItem[] | null {
  if (!feeds || feeds.length < 2) return null;
  const limit = Math.max(2, Math.min(5, maxCount));
  const unique: BroadcastDualMonitorFeedItem[] = [];
  for (const item of feeds) {
    if (!isDistinctNonHumanRivalId(item.seatId)) continue;
    const collides = unique.some(
      (prev) => !areDistinctCharacters(prev.seatId, prev.mascotId, item.seatId, item.mascotId),
    );
    if (!collides) {
      unique.push({ ...item });
    }
    if (unique.length >= limit) break;
  }
  return unique.length >= 2 ? unique : null;
}

/**
 * Enforces the Zero-Duplicate Dual Rival TV Monitors Law (`08`/`09`):
 * Deduplicates strictly by BOTH `seatId` AND `mascotId`, returning `null` unless 2 distinct rivals exist!
 */
export function resolveZeroDuplicateDualMonitors(
  feeds: readonly BroadcastDualMonitorFeedItem[] | null | undefined,
): readonly [BroadcastDualMonitorFeedItem, BroadcastDualMonitorFeedItem] | null {
  const unique = resolveZeroDuplicateMultiMonitors(feeds, 2);
  return unique && unique.length >= 2 ? [unique[0], unique[1]] : null;
}

function compassToYawSign(compass?: BroadcastSeatCompass, fallbackDir?: -1 | 0 | 1): number {
  if (fallbackDir !== undefined && fallbackDir !== 0) return fallbackDir;
  const c = normalizeToCardinalCompass(compass);
  if (c === 'west') return -1;
  if (c === 'east') return 1;
  return 0;
}

const SHOT_ANGULAR_PROFILE: Readonly<Record<string, { readonly pitch: number; readonly yaw: number }>> = {
  none: { pitch: 30, yaw: 0 },
  classic_seated: { pitch: 30, yaw: 0 },
  head_turn_pov: { pitch: 22, yaw: 0 },
  // Producer North Star `04b` Dead-Level Law: ALL primary Hero, 6-Max, Iso & Felt cameras sit strictly at `yaw: 0` (`x = 0`)!
  master_establishing: { pitch: 34, yaw: 0 },
  player_ots: { pitch: 26, yaw: 0 },
  side_duel_angle: { pitch: 20, yaw: 0 },
  rival_pan_iso: { pitch: 16, yaw: 0 },
  iso_actor_0deg: { pitch: 15, yaw: 0 },
  table_rail_pot_cam: { pitch: 12, yaw: 0 },
  macro_card_reveal_cam: { pitch: 44, yaw: 0 },
  overhead_set_showcase: { pitch: 45, yaw: 0 },
  overhead_felt_action: { pitch: 54, yaw: 0 },
  split_screen_duel: { pitch: 34, yaw: 0 },
  eyes_over_cards: { pitch: 20, yaw: 0 },
  close_up_rival: { pitch: 14, yaw: 0 },
  macro_felt: { pitch: 52, yaw: 0 },
  table_showcase_overhead: { pitch: 50, yaw: 0 },
  table_cam: { pitch: 64, yaw: 0 },
  rail_left: { pitch: 20, yaw: 0 },
  rail_right: { pitch: 20, yaw: 0 },
  cross_table_cam: { pitch: 24, yaw: 0 },
  whip_pan_chain: { pitch: 20, yaw: 0 },
};

export function estimateCutAngularJumpDeg(
  prevKind: BroadcastCutawayKind | null,
  nextKind: BroadcastCutawayKind | null,
): number {
  const a = SHOT_ANGULAR_PROFILE[prevKind ?? 'none'] ?? SHOT_ANGULAR_PROFILE.none;
  const b = SHOT_ANGULAR_PROFILE[nextKind ?? 'none'] ?? SHOT_ANGULAR_PROFILE.none;
  return Math.round(Math.hypot(b.pitch - a.pitch, b.yaw - a.yaw));
}

export function computeAntiWhiplashBlendMs(
  prevKind: BroadcastCutawayKind | null,
  nextKind: BroadcastCutawayKind | null,
  requestedBlendMs: number,
): { blendMs: number; angularJumpDeg: number; clamped: boolean } {
  const angularJumpDeg = estimateCutAngularJumpDeg(prevKind, nextKind);
  // Intentional TV Program Bus hard cut (`0ms` atomic Frame-0 snap between distinct cameras) has ZERO motion blur/whiplash!
  if (Number.isFinite(requestedBlendMs) && requestedBlendMs <= 0) {
    return { blendMs: 0, angularJumpDeg, clamped: false };
  }
  let minSafeBlendMs = 180;
  if (angularJumpDeg >= 30) {
    minSafeBlendMs = 340;
  } else if (angularJumpDeg >= 20) {
    minSafeBlendMs = 280;
  } else if (angularJumpDeg >= 12) {
    minSafeBlendMs = 230;
  }
  const safeReq = Number.isFinite(requestedBlendMs) ? Math.round(requestedBlendMs) : minSafeBlendMs;
  const blendMs = Math.max(minSafeBlendMs, safeReq);
  return { blendMs, angularJumpDeg, clamped: blendMs > safeReq };
}

function createInitialMomentumState(): BroadcastMomentumState {
  return {
    streakCount: 0,
    lastScorerId: null,
    escalationTier: 0,
    warDepth: 0,
    oneCardDanger: false,
    moonStalking: false,
    ginLowDeadwood: false,
    pokerAllIn: false,
    pokerStreet: null,
    blackjackDealerPeek: false,
    blackjackNatural: false,
    tableHeatTier: 0,
    heatLabel: null,
    tension01: 0,
  };
}

export class BroadcastDirector {
  private prefs: BroadcastUserPreferences;
  private audioBridge: BroadcastDirectorAudioBridge | null = null;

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
  private heartsBrokenPulseUntilMs = 0;
  private heartsBrokenPulseSeq = 0;
  private opticalPulse: BroadcastOpticalPulseState | null = null;
  private opticalPulseSeq = 0;
  private momentum: BroadcastMomentumState = createInitialMomentumState();
  private lastMomentumGameId: GameId | undefined = undefined;
  private oldMaidHoverSeatId: string | null = null;
  private oldMaidHoverNormX = 0.5;
  private oldMaidHoverTension01 = 0;
  private cardSqueezeProgress01 = 0;
  private pokerSizingHeat01 = 0;
  private pokerThreeBeatUsedThisHand = false;
  private lastTension01 = 0;
  private lastVoicedBanterId = 0;
  private voiceFoleyEnabled = true;
  private lastPortraitCutAtMs = -Infinity;
  private lastPortraitFocusSeatId: string | null = null;
  private lastGoFishPipFocusKey = '';
  private lastReactionCutAtMs = -Infinity;
  private protectedShotUntilMs = 0;
  private protectedMicroWinUntilMs = 0;
  private lastMicroWinReason: MacroShowcaseReason | null = null;
  private lastMicroWinAtMs = -Infinity;
  private railSideToggle: 'left' | 'right' = 'left';
  private tvRivalTurnCounter = 0;
  private turnsSinceLastRail = 0;
  private lastShotKind: BroadcastCutawayKind | null = null;
  private lastShotAtMs = -Infinity;
  private lastSplitScreenAtMs = -Infinity;
  private activeSplitScreen: BroadcastSplitScreenState | null = null;
  private pipFeed: BroadcastPipFeedState | null = null;
  private lastPipAskStingerKey = '';
  private dualMonitors: BroadcastDualMonitorsState | null = null;
  private allInEquity: BroadcastAllInEquityState | null = null;
  private allInEquityPulseSeq = 0;
  private stareDown: BroadcastStareDownState | null = null;
  private tableCue: BroadcastTableCueState | null = null;
  private playerTurnCycleIndex = 0;
  private playerAngleTurnsHeld = 0;
  private lastPlayerAngleChangeAtMs = -Infinity;
  private continuityTotalCuts = 0;
  private continuityBlockedAborts = 0;
  private continuityOpposingRailPrevented = 0;
  private continuityWhiplashClamped = 0;
  private continuityIntervalSumMs = 0;
  private continuityIntervalSamples = 0;
  private continuityMaxAngularJumpDeg = 0;
  // Phase-2 `95/5` Locked TV Control-Room Camera-Budget Telemetry, Pre-Action Think-Hold & Head-Turn POV State
  private activeViewMode: BroadcastCameraViewMode = 'tv_broadcast';
  public readonly headTurnPov = new HeadTurnPovController();
  private budgetLastSampleAtMs = -Infinity;
  private budgetActiveCamId: BroadcastControlRoomCameraId = 'cam_a_iso_0deg';
  private budgetCamAMs = 0;
  private budgetCamBMs = 0;
  private budgetCamCMs = 0;
  private budgetCamDMs = 0;
  private budgetCutCount = 0;
  private budgetSplitActivations = 0;
  private budgetPreActionThinkHolds = 0;
  private budgetLastPreActionThinkMs = 0;
  private budgetWideUsedThisHand = false;
  private lastControlRoomBeatSeq = -1;
  private lastKnownActiveRivalCount = 2;
  private lastActiveContenderSeatId: string | null = null;
  private lastActiveContenderMascotId: MascotId | null = null;
  private lastSeatTelemetryById: Record<
    string,
    {
      mascotId: MascotId;
      name: string;
      heartRateBpm: number | null;
      bluffIndexPct: number | null;
      handCount?: number | null;
      score?: number | null;
      stackChips?: number | null;
      betChips?: number | null;
      isFolded?: boolean;
      isAllIn?: boolean;
      lastActionTag?: string | null;
      lastActionAmount?: number | null;
      lastActionShort?: string | null;
      secondaryStatLabel?: string | null;
      temperament?: 'calm' | 'tilted' | 'ice_cold';
      temperamentLabel?: string | null;
    }
  > = {};
  private activeControlRoomThinkUntilMs = 0;
  private activeControlRoomThinkSeatId: string | null = null;
  private controlRoomIsoVariantCount = 0;
  /** Stage 3.1 Live Safe-Area Layout Bus (`#1 WORST`) + Main-Pass Visibility (`#2 WORST`) + 4-Band Balancer (`#3/#4 WORST`). */
  private safeAreaInsets: BroadcastSafeAreaInsets = {};
  private visibleMainPassSeatIds: string[] = [];
  private visibleMainPassMascotIds: MascotId[] = [];
  private eliminatedSeatIds: string[] = [];
  // Wave 4.5 Creative Multi-Style Live TV Broadcast Director State
  private activeTvDirectorSpec: TvBroadcastDirectorSpec | null = null;
  private broadcastStylePref: BroadcastStyleId = 'auto';
  private activeTelevisedStyle: TelevisedBroadcastStyleId = 'championship_wsop';
  private lockedAutoMatchStyleGameId: GameId | null = null;
  private lockedAutoMatchStyle: TelevisedBroadcastStyleId | null = null;
  private lastObservedDomBroadcastStyle: string =
    typeof document !== 'undefined' && document.body
      ? (document.body.dataset.broadcastStylePref ?? '').trim()
      : '';
  private activeTvStyle: TvBroadcastStyleId = 'sports_network_live';
  private activeTvChannel: TvChannelIdentity | null = null;
  private activeMatchupBumper: BroadcastMatchupBumperState | null = null;
  private lastMatchupBumperKey = '';
  private activeKeyPlayBadge: BroadcastKeyPlayBadgeState | null = null;
  private lastKeyPlaySeq = -1;
  private lastGoFishInteractiveMonitors: BroadcastDualMonitorsState | null = null;
  private goFishBonusReturnAtMs = 0;
  private lastGoFishBonusReturnSeq = -1;
  /** [Auditor `BUG-S6-BASE-01`]: Hard lock preventing `goFishBonusReturnAtMs` from stomping an unanswered CPU->Hero ask! */
  private isGoFishAwaitingHumanReply = false;
  private activeTvStatCard: (TvLowerThirdStatCard & { active: boolean; expiresAtMs: number }) | null = null;
  private activeReactionCutaway: (TvReactionCutawaySpec & { active: boolean; expiresAtMs: number }) | null = null;
  private activeSpotlightDim01 = 0;
  private broadcastWipeSeq = 0;
  private broadcastWipeTone: 'gold' | 'crimson' | 'emerald' | 'cobalt' = 'gold';
  private broadcastTransitionKind: BroadcastTransitionKind = 'straight_cut';
  private lastLightSlashAtMs = -999_999;
  private heroParticipationState: BroadcastHeroParticipationState = 'active';
  private isBlackjackHeroTurnNow = false;
  private spectateTriptychToggle = 0;
  private lastActivePlayLayoutSwitchAtMs = -999_999;
  private calmMonitorConsecutiveBeats = 0;
  /** Stage 6 Law 1 & Law 2: Sticky Stage (`8,000ms` calm phase hold, `0` routine ping-pong cuts) + Exact Go Fish 2-Beat Asker->Target State. */
  private stickyStageLockedUntilMs = 0;
  private stickyStageKind: 'studio_monitors_overhead' | 'iso_0deg_locked' | null = null;
  private midTurnRoutineCutCount = 0;
  private goFishTwoBeatTransitions = 0;
  private lastGoFishTwoBeatState: {
    seq: number;
    askerId: string;
    targetId: string;
    phase: 'asker' | 'target';
    seatId: string;
  } | null = null;
  private lastBiometricRivals: ReadonlyArray<{ seatId: string; mascotId?: MascotId | null; heartRateBpm?: number }> = [];
  private briefRoomEstablisherUsedThisMatch = false;
  private lastLaydownRevealKey = '';
  private lastWarFourthCardKey = '';
  private lastEspnTickerLine = '';
  private lastTelemetryPhase = '';
  private showdownBeatStartedAtMs = 0;
  private showdownManualSkippedToStrip = false;
  private lastTvDirectorSeq = -1;
  private lastTvStatCardId = '';
  private lastAudioBroadcastStyle: string = '';
  private lastSpotlightRiserSeq = -1;
  private handStyleRotationIndex = 0;
  // Wave 4.5 Live Anti-Repetition Shot-Variety Enforcer: guarantees NO two consecutive dramatic clashes repeat the exact same slash!
  private lastDiagonalSplitStyle: BroadcastDiagonalSplitStyle | null = null;
  private diagonalAntiRepeatCursor = 0;
  private antiRepeatRotationsTriggered = 0;
  private distinctDramaticStylesUsed = new Set<string>();
  private splitScreenProtectedHoldUntilMs = 0;
  private consecutiveOverheadBeats = 0;
  private activeActionStamp: BroadcastActionStampState | null = null;
  private tvLowerThird: BroadcastTvLowerThirdState | null = null;
  private budgetDistinctEightCams = new Set<BroadcastEightCamId>();
  private pendingShowdownVictoryCut: {
    switchAtMs: number;
    winnerSeatId: string;
    gameId: GameId;
  } | null = null;
  private lastCpuActionCamVariant: 'iso' | 'rail' = 'iso';
  private lastKnownGameId: GameId | undefined = undefined;
  /** Stage 4 Dedicated Zero-Word-Salad Action Statement State Machine & Live Silence Lock. */
  private activeActionStatement: BroadcastActionStatementState | null = null;
  private lastActionStatementSeq = -1;
  private lastDiagonalTriggerSeq = -1;
  private localActionStatementSeq = 90000;
  private zeroWordSaladMode = false;

  constructor(opts?: {
    preferences?: Partial<BroadcastUserPreferences>;
    audioBridge?: BroadcastDirectorAudioBridge | null;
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

  public setAudioBridge(bridge: BroadcastDirectorAudioBridge | null): void {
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
    // [Classic Mode Cleanliness] When user toggles Classic (`steady`), retire TV Multi-Feed overlays
    // (Dual Monitors, PiP Reaction Cam, Split-Screen) so the unobstructed 3D table + Classic Switcher Strip take over!
    if (this.prefs.cameraIntensity === 'steady') {
      this.dualMonitors = null;
      this.pipFeed = null;
      this.activeSplitScreen = null;
      this.lastGoFishPipFocusKey = '';
      this.isGoFishAwaitingHumanReply = false;
      this.lastGoFishTwoBeatState = null;
    }
    return this.getPreferences();
  }

  public shouldShowLiveOdds(): boolean {
    return this.prefs.oddsMode !== 'pure_felt';
  }

  public shouldShowAnalystDetails(): boolean {
    return this.prefs.oddsMode === 'analyst';
  }

  public getCameraViewMode(): BroadcastCameraViewMode {
    return this.activeViewMode;
  }

  public getHeadTurnPovState(): HeadTurnPovState {
    return this.headTurnPov.getState();
  }

  /**
   * Stage 3.1 Live Safe-Area Layout Bus (`#1 WORST`):
   * Syncs live measured Pixel 11 Pro XL / iPhone safe-area insets & `--cornice-bottom` directly into
   * `solveBroadcastMultiFeedRects` so PiP, Dual Monitors, and Split-Screens NEVER render behind the top bar!
   */
  public syncSafeAreaInsets(insets: BroadcastSafeAreaInsets | null | undefined): BroadcastSafeAreaInsets {
    const clean = (v: unknown): number | undefined =>
      typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v) : undefined;
    this.safeAreaInsets = {
      safeTopPx: clean(insets?.safeTopPx),
      corniceBottomPx: clean(insets?.corniceBottomPx),
      safeBottomPx: clean(insets?.safeBottomPx),
      bottomRailHeightPx: clean(insets?.bottomRailHeightPx),
      safeLeftPx: clean(insets?.safeLeftPx),
      safeRightPx: clean(insets?.safeRightPx),
    };
    return { ...this.safeAreaInsets };
  }

  public getSafeAreaInsets(): BroadcastSafeAreaInsets {
    return { ...this.safeAreaInsets };
  }

  /**
   * Stage 3.1 Hard Zero-Duplicate Character PiP Law (`#2 WORST`):
   * Consumes `TableStage.getVisibleMainPassSeatIds()` live and immediately clears any PiP matching a character
   * already rendered in the main camera (making Duplicate Hector in Portrait Blackjack mathematically impossible!).
   */
  public syncVisibleMainPassSeats(
    seats: readonly (string | { seatId?: string | null; mascotId?: MascotId | null })[] | null | undefined,
  ): void {
    const nextSeatIds: string[] = [];
    const nextMascots: MascotId[] = [];
    if (Array.isArray(seats)) {
      for (const entry of seats) {
        if (typeof entry === 'string') {
          const s = entry.trim();
          if (s) nextSeatIds.push(s);
        } else if (entry && typeof entry === 'object') {
          const s = typeof entry.seatId === 'string' ? entry.seatId.trim() : '';
          if (s) nextSeatIds.push(s);
          if (entry.mascotId) nextMascots.push(entry.mascotId);
        }
      }
    }
    this.visibleMainPassSeatIds = nextSeatIds;
    this.visibleMainPassMascotIds = nextMascots;
    if (this.pipFeed?.active) {
      const tc = this.tableCam.getSnapshot();
      const revalidated = resolveZeroDuplicatePipFeed({
        candidate: this.pipFeed,
        mainSeatId: this.pipFeed.mainSeatId,
        mainMascotId: this.pipFeed.mainMascotId,
        activeRivalCount: this.lastKnownActiveRivalCount,
        visibleMainPassSeatIds: this.visibleMainPassSeatIds,
        visibleMainPassMascotIds: this.visibleMainPassMascotIds,
        gameId: this.lastKnownGameId,
        orientation: tc.orientation,
        mainPreset: this.camera.cutawayKind,
      });
      if (!revalidated) {
        this.pipFeed = null;
      }
    }
  }

  public getVisibleMainPassSeatIds(): readonly string[] {
    return [...this.visibleMainPassSeatIds];
  }

  /**
   * `[CAND1-P0-03A]` Hard Empty-Chair PiP Lockout:
   * Syncs busted/departed/eliminated seat IDs and immediately clears any PiP pointing at an empty chair!
   */
  public syncEliminatedSeats(seatIds: readonly string[] | null | undefined): void {
    const clean = Array.isArray(seatIds)
      ? seatIds.map((s) => String(s ?? '').trim()).filter(Boolean)
      : [];
    this.eliminatedSeatIds = clean;
    if (this.pipFeed?.active) {
      const tc = this.tableCam.getSnapshot();
      const revalidated = resolveZeroDuplicatePipFeed({
        candidate: this.pipFeed,
        mainSeatId: this.pipFeed.mainSeatId,
        mainMascotId: this.pipFeed.mainMascotId,
        activeRivalCount: this.lastKnownActiveRivalCount,
        visibleMainPassSeatIds: this.visibleMainPassSeatIds,
        visibleMainPassMascotIds: this.visibleMainPassMascotIds,
        eliminatedSeatIds: this.eliminatedSeatIds,
        gameId: this.lastKnownGameId,
        orientation: tc.orientation,
        mainPreset: this.camera.cutawayKind,
      });
      if (!revalidated) {
        this.pipFeed = null;
      }
    }
  }

  /**
   * Stage 3.1 1-Tap Split-Screen Dismiss (`#4 WORST`):
   * Lets a player tap once to dismiss a protected dramatic Split-Screen early so Split-Screens stay visible
   * for `2.4–3.2s` by default WITHOUT ever trapping the player's thumb!
   */
  public dismissActiveSplitScreen(nowMs: number = performance.now()): boolean {
    if (!this.activeSplitScreen?.active || this.isHeroCommittedRunoutSplit()) {
      return false;
    }
    this.activeSplitScreen = null;
    this.splitScreenProtectedHoldUntilMs = 0;
    this.protectedShotUntilMs = 0;
    this.protectedMicroWinUntilMs = 0;
    if (this.camera.cutawayKind === 'split_screen_duel') {
      this.camera = {
        ...this.camera,
        activeUntilMs: nowMs,
      };
    }
    return true;
  }

  /**
   * Unconditionally clears any active Split-Screen / Triptych duel (called by `main.ts:4395` on active
   * Blackjack Hero decision turns so `[BUG-S4-C5-19]` NEVER traps `Hit / Stand / Double` inside a split!).
   */
  public clearSplitScreenDuel(nowMs: number = performance.now()): boolean {
    const hadSplit = Boolean(this.activeSplitScreen?.active || this.camera.cutawayKind === 'split_screen_duel');
    this.activeSplitScreen = null;
    this.splitScreenProtectedHoldUntilMs = 0;
    this.protectedShotUntilMs = 0;
    this.protectedMicroWinUntilMs = 0;
    if (this.camera.cutawayKind === 'split_screen_duel') {
      this.camera = {
        ...this.camera,
        activeUntilMs: nowMs,
      };
    }
    return hadSplit;
  }

  /** Sets a crisp persistent Lower-Third Broadcast Action Stamp so every camera cut is self-explanatory. */
  public setActionStamp(
    spec: {
      actorName: string;
      actionText: string;
      seatId?: string | null;
      tone?: 'gold' | 'emerald' | 'crimson' | 'neutral';
      durationMs?: number;
    } | null,
    nowMs: number = performance.now(),
  ): void {
    if (!spec || !spec.actorName.trim() || !spec.actionText.trim()) {
      this.activeActionStamp = null;
      return;
    }
    const dur = clamp(spec.durationMs ?? 2400, 1400, 4500);
    this.activeActionStamp = {
      active: true,
      actorName: spec.actorName.trim().toUpperCase(),
      actionText: spec.actionText.trim().toUpperCase(),
      seatId: spec.seatId ?? null,
      tone: spec.tone ?? 'gold',
      expiresAtMs: nowMs + dur,
    };
  }

  /**
   * Stage 4 Zero-Word-Salad Mode toggle: suppresses all legacy AI flavor banter cards & spoken vocals
   * during live gameplay in favor of crisp factual `18–22px` Action Statements (`setActionStatement`).
   */
  public setZeroWordSaladMode(enabled: boolean): void {
    this.zeroWordSaladMode = Boolean(enabled);
    if (this.zeroWordSaladMode) {
      this.banterQueue.dismissActive();
    }
  }

  public isZeroWordSaladMode(): boolean {
    return this.zeroWordSaladMode;
  }

  /**
   * Stage 4 Dedicated Zero-Word-Salad Action Statement Controller (`setActionStatement`):
   * Drives the large (`18–22px` bold, `>= 10:1` contrast, `0px` card/face overlap) broadcast statement banner
   * across ALL 8 games — supporting two-beat Go Fish Ask -> Response (`"Do you have any 7s?"` -> `"Go Fish!"`),
   * Poker raises/streets, Blackjack reveals, Hearts Q♠, Crazy Eights Wild-8, Old Maid draws, Gin knocks, and War!
   */
  public setActionStatement(
    spec:
      | ActionStatementSpec
      | (Omit<BroadcastActionStatementState, 'active' | 'startedAtMs' | 'expiresAtMs' | 'seq'> & {
          seq?: number;
          durationMs?: number;
        })
      | null,
    nowMs: number = performance.now(),
  ): BroadcastActionStatementState | null {
    if (!spec) {
      this.activeActionStatement = null;
      return null;
    }
    const rawHeadline = String(spec.headline || spec.text || '').replace(/\s+/g, ' ').trim();
    if (!rawHeadline) {
      this.activeActionStatement = null;
      return null;
    }
    // [Auditor `[BUG-C2-08A]` `c2_12c_bj_active_p448.png`]: NEVER display premature `"DEALER REVEALS"` / `"DEALER PEEK"`
    // banner over Hero's active Blackjack `[Hit | Stand | Double | Surrender]` turn!
    const stmtGame = spec.gameId ?? this.lastKnownGameId;
    if (
      stmtGame === 'blackjack' &&
      this.isBlackjackHeroTurnNow &&
      /\bdealer\s+(?:reveals?|peek|flips?)\b/i.test(rawHeadline)
    ) {
      return this.activeActionStatement ? { ...this.activeActionStatement } : null;
    }
    const headline = fitBroadcastText(rawHeadline, ACTION_STATEMENT_MAX_CHARS);
    const rawText = String(spec.text || spec.headline || '').replace(/\s+/g, ' ').trim();
    const text = fitBroadcastText(rawText || headline, ACTION_STATEMENT_MAX_CHARS);
    const rawRespHead = spec.responseHeadline ? String(spec.responseHeadline).replace(/\s+/g, ' ').trim() : '';
    const rawRespText = spec.responseText ? String(spec.responseText).replace(/\s+/g, ' ').trim() : '';
    const responseHeadline = rawRespHead ? fitBroadcastText(rawRespHead, ACTION_STATEMENT_MAX_CHARS) : null;
    const responseText = rawRespText
      ? fitBroadcastText(rawRespText, ACTION_STATEMENT_MAX_CHARS)
      : responseHeadline;
    const paceMul = PACE_PRESET_MULTIPLIERS[this.prefs.pacePreset];
    const specExt = spec as unknown as {
      durationMs?: number;
      postActionHoldMs?: number;
      inlineCardLabels?: readonly string[];
      highlightCardIds?: readonly string[];
      goFishExchange?: {
        beat?: 'ask' | 'reply_hit' | 'reply_miss' | 'pond_draw';
        transferredCards?: readonly { rank?: number | string; suit?: string }[];
      } | null;
    };
    const baseDur =
      typeof specExt.durationMs === 'number' && Number.isFinite(specExt.durationMs)
        ? Number(specExt.durationMs)
        : 2600;
    const postHoldHint =
      typeof specExt.postActionHoldMs === 'number' && Number.isFinite(specExt.postActionHoldMs)
        ? Number(specExt.postActionHoldMs) + 950
        : 0;
    const minStage6CalmDur = spec.outcomeKind === 'ask' || spec.outcomeKind === 'response' ? 2400 : 2600;
    const dur = Math.round(
      clamp(Math.max(baseDur, postHoldHint, minStage6CalmDur), 2000, 5400) * Math.max(0.75, paceMul),
    );
    const seq =
      typeof spec.seq === 'number' && Number.isFinite(spec.seq)
        ? Math.trunc(spec.seq)
        : ++this.localActionStatementSeq;
    const actorName = String(spec.actorName || spec.actorSeatId || 'TABLE').trim();
    // ZERO-LEAK DEFENSE-IN-DEPTH: ONLY derive visible inline card chips from `goFishExchange.transferredCards`
    // on a legally public face-up `reply_hit` transfer — NEVER on `pond_draw`, `reply_miss`, or `ask`!
    const derivedTransferCards =
      specExt.goFishExchange?.beat === 'reply_hit' &&
      Array.isArray(specExt.goFishExchange?.transferredCards)
        ? specExt.goFishExchange!.transferredCards!
            .map((c) => {
              if (!c || c.rank === undefined || !c.suit) return '';
              const rStr =
                c.rank === 14 || c.rank === 1
                  ? 'A'
                  : c.rank === 13
                    ? 'K'
                    : c.rank === 12
                      ? 'Q'
                      : c.rank === 11
                        ? 'J'
                        : String(c.rank);
              const sStr =
                c.suit === 'spades' || c.suit === '♠'
                  ? '♠'
                  : c.suit === 'hearts' || c.suit === '♥'
                    ? '♥'
                    : c.suit === 'diamonds' || c.suit === '♦'
                      ? '♦'
                      : c.suit === 'clubs' || c.suit === '♣'
                        ? '♣'
                        : '';
              return sStr ? `${rStr}${sStr}` : '';
            })
            .filter(Boolean)
        : [];
    const inlineCardLabels =
      Array.isArray(specExt.inlineCardLabels) && specExt.inlineCardLabels.length > 0
        ? specExt.inlineCardLabels.map((s) => String(s).trim()).filter(Boolean).slice(0, 5)
        : derivedTransferCards.length > 0
          ? derivedTransferCards.slice(0, 4)
          : null;
    const highlightCardIds =
      Array.isArray(specExt.highlightCardIds) && specExt.highlightCardIds.length > 0
        ? specExt.highlightCardIds.map((s) => String(s).trim()).filter(Boolean)
        : null;
    this.banterQueue.dismissActive();
    // [Stage 6 Law 3 — ONE Unmistakable 20–24px Hero Action Stage Plaque]:
    // Suppress competing tiny `10–13px` background chyrons, lower-thirds & stat cards when the Hero Plaque speaks!
    this.tvLowerThird = null;
    this.activeTvStatCard = null;
    if (this.chyron && this.chyron.priority !== 'P0') {
      this.chyron = null;
    }
    this.activeActionStatement = {
      active: true,
      seq,
      ...(spec.gameId ? { gameId: spec.gameId } : this.lastKnownGameId ? { gameId: this.lastKnownGameId } : {}),
      actorSeatId: String(spec.actorSeatId || 'table').trim(),
      actorName,
      actorMascotId: spec.actorMascotId ?? null,
      targetSeatId: spec.targetSeatId ?? null,
      targetName: spec.targetName ? String(spec.targetName).trim() : null,
      targetMascotId: spec.targetMascotId ?? null,
      headline,
      text,
      responseHeadline,
      responseText,
      rankLabel: spec.rankLabel ? String(spec.rankLabel).trim() : null,
      cardLabel: spec.cardLabel ? String(spec.cardLabel).trim() : null,
      inlineCardLabels,
      highlightCardIds,
      goFishBeat: specExt.goFishExchange?.beat ?? null,
      outcomeKind: spec.outcomeKind ?? 'play',
      phase: spec.phase ?? 'action',
      tone: spec.tone ?? 'gold',
      startedAtMs: nowMs,
      expiresAtMs: nowMs + dur,
    };
    return { ...this.activeActionStatement };
  }

  public clearActionStatement(): void {
    this.activeActionStatement = null;
  }

  /**
   * First-Class Seated Human Head-Turn POV Glance (`requestHeadTurnPovGlance`):
   * Keeps camera position strictly anchored in the player's seated chair (`fixedEyeAnchor: true`,
   * `gazePivotOnly: true`) and smoothly turns only head `yaw`/`pitch`/`roll` toward the active
   * rival, center felt, or Hero's hand using biological saccade-lead timing (`320–560ms`) —
   * ZERO clunky camera orbit rotations or jump cuts!
   */
  public requestHeadTurnPovGlance(
    target: HeadTurnPovTargetKind,
    nowMs: number,
    opts?: { focusSeatOrId?: string | null; activeRivalCount?: number },
  ): BroadcastCameraDecision {
    this.activeViewMode = 'head_turn_pov';
    this.activeSplitScreen = null;
    this.pipFeed = null;
    this.dualMonitors = null;
    const tc = this.tableCam.getSnapshot();
    const effRivals =
      typeof opts?.activeRivalCount === 'number' && opts.activeRivalCount > 0
        ? opts.activeRivalCount
        : this.lastKnownActiveRivalCount;
    // [Graphics #2 `s3_06_head_turn_pov_p448.png` Catch]: NEVER aim Head-Turn POV at an eliminated/vacated empty chair!
    let safeTarget: HeadTurnPovTargetKind = target;
    let safeFocusSeat: string | null = opts?.focusSeatOrId ?? null;
    if (
      safeFocusSeat &&
      this.eliminatedSeatIds.some(
        (e) => String(e ?? '').trim().toLowerCase() === safeFocusSeat!.trim().toLowerCase(),
      )
    ) {
      safeFocusSeat = null;
      safeTarget = 'north';
    }
    const maxYawRad = resolveHeadTurnPovMaxYawRad(tc.orientation, effRivals);
    const pov = this.headTurnPov.glanceAt(safeTarget, nowMs, safeFocusSeat, maxYawRad);
    const isCenterTarget = safeTarget === 'felt_center' || safeTarget === 'hero_hand';
    const preset: DirectorShotPreset = 'head_turn_pov';
    const shotRequest: BroadcastDirectorShotRequest = {
      preset,
      ...(pov.focusSeatOrId && !isCenterTarget ? { focusSeatOrId: pov.focusSeatOrId } : {}),
      fixedEyeHeadTurn: true,
      gazePivotOnly: true,
      headYawRad: pov.headYawRad,
      headPitchRad: pov.headPitchRad,
      headRollRad: pov.headRollRad,
      yawOffsetRad: pov.headYawRad,
      pitchOffsetRad: pov.headPitchRad,
      cameraLanguage: 'seated_head_turn',
      headTurnPov: pov,
      shallowDofBokeh: false,
      bokehStrength01: 0,
      blendMs: pov.turnDurationMs,
      holdMs: 0,
    };
    this.camera = {
      ...this.camera,
      tier: isCenterTarget ? 0 : 1,
      cutawayKind: 'head_turn_pov',
      directorOwned: !isCenterTarget,
      focusSeatOrId: pov.focusSeatOrId,
      leanDeg: Math.round((pov.headYawRad * 180) / Math.PI),
      activeUntilMs: 0,
      shotRequest,
    };
    this.recordContinuityCut('head_turn_pov', pov.turnDurationMs, nowMs);
    this.accumulateCameraBudget(nowMs);
    return {
      accepted: true,
      reason: 'applied',
      tier: this.camera.tier,
      cutawayKind: 'head_turn_pov',
      directorOwned: this.camera.directorOwned,
      shotRequest,
      leanDeg: this.camera.leanDeg,
      cooldownRemainingMs: 0,
    };
  }

  /**
   * Smooth in-place Seated Human Head-Turn POV manual drag look (`±51.5°` clamped yaw, ZERO room orbiting!).
   */
  public requestHeadTurnPovManualLook(
    deltaYawRad: number,
    deltaPitchRad: number,
    nowMs: number,
    opts?: { activeRivalCount?: number },
  ): BroadcastCameraDecision {
    this.activeViewMode = 'head_turn_pov';
    const tc = this.tableCam.getSnapshot();
    const effRivals =
      typeof opts?.activeRivalCount === 'number' && opts.activeRivalCount > 0
        ? opts.activeRivalCount
        : this.lastKnownActiveRivalCount;
    const maxYawRad = resolveHeadTurnPovMaxYawRad(tc.orientation, effRivals);
    const pov = this.headTurnPov.applyManualLook(deltaYawRad, deltaPitchRad, nowMs, maxYawRad);
    const shotRequest: BroadcastDirectorShotRequest = {
      preset: 'head_turn_pov',
      fixedEyeHeadTurn: true,
      gazePivotOnly: true,
      headYawRad: pov.headYawRad,
      headPitchRad: pov.headPitchRad,
      headRollRad: pov.headRollRad,
      yawOffsetRad: pov.headYawRad,
      pitchOffsetRad: pov.headPitchRad,
      cameraLanguage: 'seated_head_turn',
      headTurnPov: pov,
      shallowDofBokeh: false,
      bokehStrength01: 0,
      blendMs: pov.turnDurationMs,
      holdMs: 0,
    };
    this.camera = {
      ...this.camera,
      tier: 0,
      cutawayKind: 'head_turn_pov',
      directorOwned: false,
      focusSeatOrId: null,
      leanDeg: Math.round((pov.headYawRad * 180) / Math.PI),
      activeUntilMs: 0,
      shotRequest,
    };
    return {
      accepted: true,
      reason: 'applied',
      tier: 0,
      cutawayKind: 'head_turn_pov',
      directorOwned: false,
      shotRequest,
      leanDeg: this.camera.leanDeg,
      cooldownRemainingMs: 0,
    };
  }

  public getCameraState(nowMs?: number): BroadcastCameraState {
    // Cam 8 Multi-Beat Championship Showdown Package: auto-advance from Beat 1 (`macro_card_reveal_cam`)
    // straight into Beat 2 (`iso_actor_0deg` Winner Front `0°` Victory Reaction) cleanly via `main.ts:4920`!
    if (
      nowMs !== undefined &&
      this.pendingShowdownVictoryCut &&
      nowMs >= this.pendingShowdownVictoryCut.switchAtMs
    ) {
      const pending = this.pendingShowdownVictoryCut;
      this.pendingShowdownVictoryCut = null;
      const victoryShot: BroadcastDirectorShotRequest = {
        preset: 'iso_actor_0deg',
        focusSeatOrId: pending.winnerSeatId,
        yawOffsetRad: 0,
        cameraLanguage: 'tv_control_room_cut',
        shallowDofBokeh: false,
        bokehStrength01: 0,
        blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
        holdMs: 0,
      };
      this.lastPortraitCutAtMs = nowMs;
      this.lastPortraitFocusSeatId = pending.winnerSeatId;
      this.camera = {
        ...this.camera,
        tier: 2,
        cutawayKind: 'iso_actor_0deg',
        directorOwned: true,
        focusSeatOrId: pending.winnerSeatId,
        leanDeg: 0,
        activeUntilMs: 0,
        shotRequest: victoryShot,
      };
      this.recordContinuityCut('iso_actor_0deg', TV_PROGRAM_BUS_HARD_CUT_MS, nowMs);
      this.budgetDistinctEightCams.add('cam_8_showdown_package');
      this.budgetDistinctEightCams.add('cam_1_iso_0deg');
      return {
        ...this.camera,
        shotRequest: { ...victoryShot },
      };
    }
    if (
      nowMs !== undefined &&
      this.camera.directorOwned &&
      this.camera.activeUntilMs > 0 &&
      nowMs >= this.camera.activeUntilMs &&
      !(this.isGoFishAwaitingHumanReply && this.camera.cutawayKind === 'iso_actor_0deg')
    ) {
      if (
        this.activeViewMode === 'tv_broadcast' &&
        this.prefs.cameraIntensity !== 'steady' &&
        this.camera.cutawayKind !== null
      ) {
        // [Stage 3.1 `95/5` + Zero-Wide-Drop Law] NEVER drop back to `cutawayKind: null` (wide flat table!)
        // when ANY cutaway expires in `tv_broadcast` mode! Settle cleanly onto `iso_actor_0deg` (for 1v1 /
        // saturated overhead) or Steep Above-Table `overhead_felt_action`!
        const settleTotal =
          this.budgetCamAMs + this.budgetCamBMs + this.budgetCamCMs + this.budgetCamDMs;
        const settleOverheadPct = settleTotal > 0 ? (this.budgetCamBMs / settleTotal) * 100 : 0;
        const settleIsoPct = settleTotal > 0 ? (this.budgetCamAMs / settleTotal) * 100 : 0;
        const isSixMaxPoker =
          this.lastKnownGameId === 'poker_holdem' && this.lastKnownActiveRivalCount >= 4;
        const settleToIso =
          isSixMaxPoker || (this.lastKnownGameId === 'go_fish' && this.lastKnownActiveRivalCount >= 2)
            ? false
            : this.lastKnownActiveRivalCount <= 1 ||
              (this.lastKnownActiveRivalCount !== 2 &&
                settleTotal >= 4000 &&
                (settleOverheadPct > 24 || settleIsoPct < 35));
        const settleShot: BroadcastDirectorShotRequest = settleToIso
          ? {
              preset: 'iso_actor_0deg',
              focusSeatOrId: 'north',
              yawOffsetRad: 0,
              cameraLanguage: 'tv_control_room_cut',
              shallowDofBokeh: false,
              bokehStrength01: 0,
              blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
              holdMs: 0,
            }
          : {
              preset: 'overhead_felt_action',
              yawOffsetRad: 0,
              cameraLanguage: 'tv_control_room_cut',
              steepTableOnlyOverhead: true,
              shallowDofBokeh: false,
              bokehStrength01: 0,
              blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
              holdMs: 0,
            };
        this.activeSplitScreen = null;
        this.playerAngleTurnsHeld = 0;
        this.camera = {
          ...this.camera,
          tier: 1,
          cutawayKind: settleToIso ? 'iso_actor_0deg' : 'overhead_felt_action',
          directorOwned: true,
          focusSeatOrId: settleToIso ? 'north' : null,
          leanDeg: 0,
          activeUntilMs: 0,
          shotRequest: settleShot,
        };
        // [Auditor `BUG-S4-C3-17` Turn-2 Go Fish Recovery]: When a Go Fish / Poker Diagonal Split expires onto
        // Overhead Felt in a 3P/4P match, IMMEDIATELY restore the straight-on `0°` Dual/Studio Monitors so
        // Go Fish NEVER drops into a crooked side-chair angle on Hero's bonus turn!
        if (
          !settleToIso &&
          !this.showdown?.active &&
          (!this.dualMonitors?.active ||
            (this.lastKnownGameId === 'go_fish' && this.dualMonitors.mode !== 'interactive_target')) &&
          !this.isGoFishAwaitingHumanReply &&
          this.lastKnownActiveRivalCount >= 2
        ) {
          if (this.lastKnownGameId === 'go_fish' && this.lastGoFishInteractiveMonitors) {
            // [Gameplay C5 `c5_01c` + Stage 7.5 Lead `L4708`]: Refresh card counts from live telemetry so restored
            // interactive Dual Monitors NEVER show stale Turn-1 counts or downgrade into `studio_strip`!
            this.dualMonitors = {
              ...this.lastGoFishInteractiveMonitors,
              active: true,
              mode: 'interactive_target',
              feeds: this.lastGoFishInteractiveMonitors.feeds.map((f) => {
                const live = this.lastSeatTelemetryById[f.seatId.trim().toLowerCase()];
                if (live && typeof live.handCount === 'number' && Number.isFinite(live.handCount)) {
                  const freshCnt = Math.max(0, Math.round(live.handCount));
                  const refreshedStat = /^\d+c\b/i.test(f.statLine)
                    ? f.statLine.replace(/^\d+c\b/i, `${freshCnt}c`)
                    : /\d+\s*CARDS?/i.test(f.statLine)
                      ? f.statLine.replace(/\d+\s*CARDS?/i, `${freshCnt} ${freshCnt === 1 ? 'CARD' : 'CARDS'}`)
                      : `${freshCnt}c`;
                  return { ...f, statLine: refreshedStat, isTargetable: freshCnt > 0 };
                }
                return { ...f };
              }),
            };
            this.pipFeed = null;
          } else if (this.lastKnownGameId === 'poker_holdem') {
            if (this.shouldUseSinglePipOverStudioWall('poker_holdem', this.lastKnownActiveRivalCount)) {
              this.dualMonitors = null;
              this.mountStyleAwareSingleCornerPip('poker_holdem', this.lastKnownActiveRivalCount, null);
            } else {
              this.activateStudioMonitorsForMatch({ gameId: 'poker_holdem', emitLowerThird: false }, nowMs);
            }
          } else if (
            this.lastKnownGameId === 'hearts' ||
            this.lastKnownGameId === 'crazy_eights'
          ) {
            this.activateStudioMonitorsForMatch({ gameId: this.lastKnownGameId, emitLowerThird: false }, nowMs);
          }
        }
      } else {
        // Auto-settle back to Tier 0 Master Table once legacy cutaway hold finishes
        this.activeSplitScreen = null;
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
    }
    return {
      ...this.camera,
      shotRequest: this.camera.shotRequest ? { ...this.camera.shotRequest } : null,
    };
  }

  /**
   * Maps the live director camera preset into the 6 canonical Producer Showrunner TV channels:
   * - `CAM_1_MASTER`       (`master_establishing` / `cross_table_cam` / seated master)
   * - `CAM_2_PLAYER_OTS`   (`player_ots` Over-The-Shoulder Player Turn)
   * - `CAM_3_RIVAL_PAN`    (`rival_pan_iso` / `eyes_over_cards` / `close_up_rival` / side-seat rail)
   * - `CAM_4_OVERHEAD_SET` (`overhead_set_showcase` / `table_showcase_overhead` / `macro_felt` / `table_cam`)
   * - `CAM_5_SIDE_DUEL`    (`side_duel_angle` 2-Player diagonal rail duel)
   * - `CAM_6_SPLIT_SCREEN` (`split_screen_duel` True WebGL2 Dual-Viewport 3D Split-Screen)
   */
  public getActiveTvCameraChannel(nowMs?: number): TvCameraChannel {
    const cam = this.getCameraState(nowMs);
    const preset = cam.shotRequest?.preset ?? cam.cutawayKind;
    switch (preset) {
      case 'split_screen_duel':
        return 'CAM_6_SPLIT_SCREEN';
      case 'overhead_felt_action':
      case 'overhead_set_showcase':
      case 'card_laydown_overhead':
      case 'chip_rail_macro':
      case 'table_showcase_overhead':
      case 'macro_felt':
      case 'table_cam':
        return 'CAM_4_OVERHEAD_SET';
      case 'side_duel_angle':
        return 'CAM_5_SIDE_DUEL';
      case 'player_ots':
        return 'CAM_2_PLAYER_OTS';
      case 'iso_actor_0deg':
      case 'calm_tell_closeup':
      case 'rival_pan_iso':
      case 'eyes_over_cards':
      case 'close_up_rival':
      case 'rail_left':
      case 'rail_right':
      case 'whip_pan_chain':
        return 'CAM_3_RIVAL_PAN';
      default:
        return 'CAM_1_MASTER';
    }
  }

  public getSplitScreenCooldownRemainingMs(nowMs: number): number {
    if (!Number.isFinite(this.lastSplitScreenAtMs)) return 0;
    return Math.max(0, Math.ceil(TV_SPLIT_SCREEN_COOLDOWN_MS - (nowMs - this.lastSplitScreenAtMs)));
  }

  private isHeroCommittedRunoutSplit(): boolean {
    if (!this.activeSplitScreen?.active) return false;
    const reason = this.activeSplitScreen.reason;
    // Only lock auto-runouts where Hero has zero remaining button/deck taps (`war_tie_duel` requires Hero
    // to interactively tap the deck for burns/champion flip, so Hero turn MUST release the split seam `[BUG-RM2-01]`!).
    return (
      reason === 'poker_allin_showdown' ||
      reason === 'poker_hero_allin_runout' ||
      reason === 'old_maid_final_two'
    );
  }

  /**
   * Producer Showrunner Player-Turn Shot Selector (`player_ots` / `side_duel_angle` / `master_establishing`):
   * - On YOUR turn in TV mode, selects Over-The-Shoulder (`player_ots`), 2-Player Side Duel (`side_duel_angle`),
   *   or Broadcast Master (`master_establishing`) with rock-steady `holdMs: 0` while you think.
   * - Anti-`flip-flip-flip` Breathing Law: holds a calm resting player angle across `TV_PLAYER_ANGLE_PERSIST_TURNS`
   *   turns (or `TV_CALM_SHOT_HOLD_MS` = `2.2s`) instead of frantically flipping on every single draw!
   */
  public requestPlayerTurnShot(
    req: {
      gameId?: GameId;
      rivalCount?: number;
      /** Live count of remaining non-eliminated / non-folded rivals (`<= 1` unlocks Final-2 Heads-Up `side_duel_angle`!). */
      activeRivalCount?: number;
      focusSeatOrId?: string;
      isHandOpening?: boolean;
      blackjackPhase?: string;
      forceRotate?: boolean;
      preferredAngle?: 'player_ots' | 'side_duel_angle' | 'master_establishing' | 'iso_actor_0deg' | 'overhead_felt_action';
      blendMs?: number;
    },
    nowMs: number,
  ): BroadcastCameraDecision {
    // [rs_14_360_bj_rebet.png] The instant Blackjack returns to player_turn, immediately retire any lingering
    // `DEALER PEEK` chyron & peek lens glow so Hit/Stand/Double 2× never share screen with stale peek copy!
    if (req.gameId === 'blackjack') {
      this.isBlackjackHeroTurnNow = true;
      this.clearDealerPeekOverlays();
    } else if (req.gameId) {
      this.isBlackjackHeroTurnNow = false;
    }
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
    // [Stage 3.1 #4 WORST Un-Kill Split-Screens + Auditor `BUG-S4-C5-19`]:
    // NEVER trap Hero's active Blackjack decision turn (`Hit / Stand / Double / Surrender`) inside a stale
    // `DEALER REVEALS` split-screen! For Blackjack Hero turns, unconditionally retire `activeSplitScreen`
    // immediately; for other games, hold through `splitScreenProtectedHoldUntilMs` (`2.4–3.2s` dramatic read window).
    if (
      this.activeSplitScreen?.active &&
      !this.isHeroCommittedRunoutSplit() &&
      (req.gameId === 'blackjack' || nowMs >= this.splitScreenProtectedHoldUntilMs)
    ) {
      this.activeSplitScreen = null;
      this.splitScreenProtectedHoldUntilMs = 0;
      this.protectedShotUntilMs = 0;
      this.protectedMicroWinUntilMs = 0;
      // [Exec Driver C2 `18`]: Never leave stale `preset: 'split_screen_duel'` on `this.camera.shotRequest` after split clears!
      if (this.camera.cutawayKind === 'split_screen_duel' || this.camera.shotRequest?.preset === 'split_screen_duel') {
        const cleanPreset: DirectorShotPreset =
          (req.activeRivalCount ?? req.rivalCount ?? this.lastKnownActiveRivalCount) >= 2 && req.gameId !== 'blackjack'
            ? 'overhead_felt_action'
            : 'iso_actor_0deg';
        this.camera = {
          ...this.camera,
          cutawayKind: cleanPreset,
          shotRequest: {
            preset: cleanPreset,
            ...(cleanPreset === 'overhead_felt_action' ? { steepTableOnlyOverhead: true } : { focusSeatOrId: 'north' }),
            yawOffsetRad: 0,
            cameraLanguage: 'tv_control_room_cut',
            shallowDofBokeh: false,
            bokehStrength01: 0,
            blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
            holdMs: 0,
          },
        };
      }
    }
    // [Auditor `BUG-S4-C6-08` P0 — `b03_camera_cycle_overhead_p448.png`]:
    // On Portrait Hold'em Hero decision turns (`Fold / Call / Raise`), NEVER let a lingering side-seat rival
    // close-up (`west` / `east` / `cpu-1` / `cpu-3`, which suppresses Portrait foreground hole cards!) block
    // `requestPlayerTurnShot` behind `protectedRemMs > 0`!
    const isStuckOnPortraitSideSeatPoker = Boolean(
      req.gameId === 'poker_holdem' &&
        !this.activeSplitScreen?.active &&
        (this.camera.cutawayKind === 'close_up_rival' ||
          this.camera.cutawayKind === 'rival_pan_iso' ||
          (this.camera.cutawayKind === 'iso_actor_0deg' &&
            Boolean(this.camera.focusSeatOrId) &&
            !/^(north|dealer)$/i.test(this.camera.focusSeatOrId!.trim()))),
    );
    if (isStuckOnPortraitSideSeatPoker) {
      this.protectedShotUntilMs = 0;
      this.protectedMicroWinUntilMs = 0;
    }
    const protectedRemMs = this.getRemainingProtectedShotMs(nowMs);
    if (protectedRemMs > 0) {
      this.continuityBlockedAborts += 1;
      return {
        accepted: false,
        reason: 'protected_showcase_active',
        tier: this.camera.tier,
        cutawayKind: this.camera.cutawayKind,
        directorOwned: this.camera.directorOwned,
        shotRequest: null,
        leanDeg: this.camera.leanDeg,
        cooldownRemainingMs: protectedRemMs,
      };
    }

    if (this.activeViewMode === 'head_turn_pov') {
      return this.requestHeadTurnPovGlance('hero_hand', nowMs);
    }

    const isWideViewport =
      tc.orientation === 'landscape' ||
      (tc.viewportWidth >= 900 && tc.viewportWidth > tc.viewportHeight);
    const effectiveRivals =
      typeof req.activeRivalCount === 'number'
        ? req.activeRivalCount
        : typeof req.rivalCount === 'number'
          ? req.rivalCount
          : undefined;
    if (typeof effectiveRivals === 'number' && Number.isFinite(effectiveRivals)) {
      this.lastKnownActiveRivalCount = Math.max(0, Math.round(effectiveRivals));
    }
    const resolvedRivalCount = effectiveRivals ?? this.lastKnownActiveRivalCount;
    // [95/5 Zero-Flat-Full-Table Remake + Stage 3.1 4-Band Balance (`camB <= 35%`)]:
    // - ALL 2P 1v1 Heads-Up games (`resolvedRivalCount <= 1`), Portrait Blackjack `betting` / hand-opening,
    //   Portrait Hold'em Preflop (ZERO community cards on the felt yet — frame North rival + Hero hole cards like `02b`!),
    //   and Portrait overhead-saturated (`camB > 32%`) Hero turns route to Straight-On `0°` North Iso (`shallowDofBokeh: false`)!
    // - Post-flop 3P–6P multi-seat Hero turns (`flop/turn/river`) and Landscape multi-seat Hero turns stay on Steep Overhead + Bold PiP!
    const currentBudgetForHero = this.getCameraBudgetTelemetry(nowMs);
    const hasLiveStudioDeckRivals =
      resolvedRivalCount >= 2 &&
      req.gameId !== 'blackjack' &&
      this.countAvailableStudioMonitorRivals(req.gameId) >= 2;
    const isPortraitPreflopHoldem =
      !isWideViewport &&
      resolvedRivalCount !== 2 &&
      !hasLiveStudioDeckRivals &&
      req.gameId === 'poker_holdem' &&
      (!this.momentum.pokerStreet || this.momentum.pokerStreet === 'preflop');
    const isPortraitOverheadSaturatedHero =
      !isWideViewport &&
      resolvedRivalCount !== 2 &&
      !hasLiveStudioDeckRivals &&
      req.gameId !== 'go_fish' &&
      currentBudgetForHero.totalTrackedMs >= 9000 &&
      currentBudgetForHero.camBOverheadPct > 22;
    const useSingleRival0degHeroTurn =
      resolvedRivalCount <= 1 ||
      (req.gameId === 'blackjack' &&
        (req.blackjackPhase === 'betting' || !isWideViewport)) ||
      isPortraitPreflopHoldem ||
      isPortraitOverheadSaturatedHero;

    let chosen: 'player_ots' | 'side_duel_angle' | 'master_establishing' | 'iso_actor_0deg' | 'overhead_felt_action';
    // [Producer 5:39 PM Zero-Side-View 0° Broadcast Law]:
    // In `tv_broadcast`, NEVER emit oblique `player_ots`, `side_duel_angle`, or wide flat `master_establishing` —
    // keep every Hero turn strictly on straight-on `0°` `iso_actor_0deg` (2P/Portrait BJ) or Steep `overhead_felt_action`
    // + `0°` Studio Monitors / `0°` PiP (`3P–6P`)!
    const isObliqueOrWidePreferred =
      req.preferredAngle === 'master_establishing' ||
      req.preferredAngle === 'side_duel_angle' ||
      req.preferredAngle === 'player_ots';
    const requestedPreferred =
      isObliqueOrWidePreferred && this.activeViewMode === 'tv_broadcast'
        ? resolvedRivalCount <= 1 || (req.gameId === 'blackjack' && !isWideViewport)
          ? 'iso_actor_0deg'
          : 'overhead_felt_action'
        : req.preferredAngle;
    if (requestedPreferred) {
      chosen = requestedPreferred;
    } else if (useSingleRival0degHeroTurn) {
      chosen = 'iso_actor_0deg';
    } else {
      chosen = 'overhead_felt_action';
    }

    const disallowedWideGinSideDuel =
      isWideViewport &&
      req.gameId === 'gin_rummy' &&
      this.camera.cutawayKind === 'side_duel_angle';

    const currentlyInSamePlayerAngle =
      this.camera.directorOwned &&
      this.camera.activeUntilMs === 0 &&
      this.playerAngleTurnsHeld > 0 &&
      this.camera.cutawayKind === chosen &&
      !disallowedWideGinSideDuel;
    const sinceLastPlayerChange = Number.isFinite(this.lastPlayerAngleChangeAtMs)
      ? Math.max(0, nowMs - this.lastPlayerAngleChangeAtMs)
      : Infinity;
    if (
      currentlyInSamePlayerAngle &&
      !req.forceRotate &&
      !req.preferredAngle &&
      !req.isHandOpening &&
      (this.playerAngleTurnsHeld < TV_PLAYER_ANGLE_PERSIST_TURNS ||
        sinceLastPlayerChange < TV_CALM_SHOT_HOLD_MS)
    ) {
      this.playerAngleTurnsHeld += 1;
      return {
        accepted: false,
        reason: 'calm_hold_preserved',
        tier: this.camera.tier,
        cutawayKind: this.camera.cutawayKind,
        directorOwned: true,
        shotRequest: this.camera.shotRequest ? { ...this.camera.shotRequest } : null,
        leanDeg: this.camera.leanDeg,
        cooldownRemainingMs: Math.max(0, Math.ceil(TV_CALM_SHOT_HOLD_MS - sinceLastPlayerChange)),
      };
    }
    this.playerTurnCycleIndex += 1;

    // Producer North Star `04b` / Phase-2 Dead-Level `x = 0` Law: ZERO lateral yaw skew (`yawOffsetRad = 0`)!
    const yawOffsetRad = 0;

    const rawBlendMs =
      req.blendMs !== undefined
        ? Math.round(clamp(req.blendMs, 0, 700))
        : TV_PROGRAM_BUS_HARD_CUT_MS;
    const blendMs = this.applyAntiWhiplashBlend(chosen, rawBlendMs, nowMs);
    const resolvedFocus =
      chosen === 'iso_actor_0deg'
        ? (useSingleRival0degHeroTurn && !req.preferredAngle ? 'north' : (req.focusSeatOrId ?? 'north'))
        : chosen === 'overhead_felt_action'
          ? undefined
          : req.focusSeatOrId;
    const shotRequest: BroadcastDirectorShotRequest = {
      preset: chosen,
      ...(resolvedFocus ? { focusSeatOrId: resolvedFocus } : {}),
      yawOffsetRad,
      cameraLanguage: 'tv_control_room_cut',
      ...(chosen === 'iso_actor_0deg'
        ? { shallowDofBokeh: false, bokehStrength01: 0 }
        : chosen === 'overhead_felt_action'
          ? { shallowDofBokeh: false, bokehStrength01: 0, steepTableOnlyOverhead: true }
          : {}),
      blendMs,
      holdMs: 0,
    };

    this.activeSplitScreen = null;
    this.playerAngleTurnsHeld = 1;
    this.lastPlayerAngleChangeAtMs = nowMs;
    this.lastPortraitFocusSeatId = chosen === 'iso_actor_0deg' ? (resolvedFocus ?? null) : null;
    if (
      chosen === 'overhead_felt_action' &&
      resolvedRivalCount >= 2 &&
      req.gameId &&
      req.gameId !== 'blackjack' &&
      this.dualMonitors?.mode !== 'interactive_target'
    ) {
      if (this.shouldUseSinglePipOverStudioWall(req.gameId, resolvedRivalCount)) {
        this.dualMonitors = null;
        this.mountStyleAwareSingleCornerPip(req.gameId, resolvedRivalCount, req.focusSeatOrId ?? null);
      } else {
        const studioDeck = this.activateStudioMonitorsForMatch(
          {
            gameId: req.gameId,
            activeSeatId: null,
            maxFeeds: Math.min(5, Math.max(2, resolvedRivalCount)) as 2 | 3 | 4 | 5,
          },
          nowMs,
        );
        if (studioDeck) {
          this.pipFeed = null;
        }
      }
    }
    this.camera = {
      ...this.camera,
      tier: 1,
      cutawayKind: chosen,
      directorOwned: true,
      focusSeatOrId: resolvedFocus ?? null,
      leanDeg: 0,
      activeUntilMs: 0,
      shotRequest,
    };
    const nextCamId = this.accumulateCameraBudget(nowMs);
    this.audioBridge?.setCameraPerspectiveMix?.(mapControlRoomCameraToPerspective(nextCamId), {
      seatOrId: resolvedFocus ?? null,
      transitionMs: 50,
    });

    return {
      accepted: true,
      reason: 'applied',
      tier: 1,
      cutawayKind: chosen,
      directorOwned: true,
      shotRequest,
      leanDeg: 0,
      cooldownRemainingMs: 0,
    };
  }

  /**
   * Producer Showrunner TRUE WEBGL2 3D SPLIT-SCREEN (`split_screen_duel`):
   * - `rival_vs_felt`: 2-player matches OR when down to the final 2 players (`activeRivalCount <= 1`) —
   *   Portrait Top 46% Rival Iso / Bottom 54% Steep Felt Duel; Landscape & Desktop Left 50% / Right 50%!
   * - `rival_vs_rival`: Two distinct non-human rivals head-to-head (4P Go Fish rival-to-rival ask,
   *   Hearts Q♠ dumper vs victim, upcoming Texas Hold'em AI-vs-AI all-in showdowns!).
   * - Crisp `0ms` TV Program Bus cut + `2.2s–2.8s` protected breathing hold + `9s` cooldown on non-P0 beats!
   */
  public requestSplitScreenDuel(
    req: {
      gameId?: GameId;
      reason: SplitScreenDuelReason;
      splitMode?: SplitScreenMode;
      /** Stage 4 default: `'diagonal'` (true WebGL2 angled duel slash aligned `0.0px` with forged-brass SVG beam!). */
      splitLayout?: SplitScreenLayout;
      /** Wave 4.5 diagonal angle style (`'slash_forward' | 'slash_back' | 'asymmetric_65_35' | 'even_50_50'`). */
      diagonalStyle?: BroadcastDiagonalSplitStyle;
      /** Wave 4.5 3-Pane TV Triptych seat pair `[leftSeatId, rightSeatId]` when `splitLayout === 'triptych'`. */
      triptychSeatIds?: [string, string] | null;
      focusSeatOrId?: string;
      primaryMascotId?: MascotId | null;
      secondaryFocusSeatOrId?: string;
      secondaryMascotId?: MascotId | null;
      activeRivalCount?: number;
      priority?: BanterPriority;
      durationMs?: number;
      headline?: string;
      subHeadline?: string;
      equityLabel?: string;
      primaryTag?: string;
      secondaryTag?: string;
      sweatCueText?: string;
      primaryName?: string;
      secondaryName?: string;
      primarySubtitle?: string;
      secondarySubtitle?: string;
      primaryCards?: readonly string[];
      secondaryCards?: readonly string[];
      primaryWinPct?: number;
      secondaryWinPct?: number;
      primaryStackLabel?: string;
      secondaryStackLabel?: string;
      primaryHandLabel?: string;
      secondaryHandLabel?: string;
      primaryBpm?: number;
      secondaryBpm?: number;
      primaryBluffIndexLabel?: string;
      secondaryBluffIndexLabel?: string;
      boardCards?: readonly string[];
      cardsToComeLabel?: string;
      neededOutsSummary?: string;
      chipLeaderLabel?: string;
      potLabel?: string;
      networkLabel?: string;
      spectatorXRayCards?: readonly string[];
      isPostHandReplay?: boolean;
      forcePreemptProtected?: boolean;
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

    // [Lead `02b_bj4p_dealer_reveal_live_p448.png` P0 Lock]:
    // Whenever `reason === 'blackjack_dealer_reveal'`, STRICTLY bind the top/left pane to the actual House Dealer
    // (`'dealer'` / `'north'`), NEVER allowing a side tablemate (`tablemate-1` = Cleo) to hijack the Dealer Reveal camera!
    const isBjDealerReveal = req.reason === 'blackjack_dealer_reveal';
    const reqPrimaryIsDealer = /^(dealer|north)$/i.test(String(req.focusSeatOrId ?? '').trim());
    const cachedDealerMeta = this.lastSeatTelemetryById['dealer'] ?? this.lastSeatTelemetryById['north'];
    const lockedFocusSeat =
      isBjDealerReveal && !reqPrimaryIsDealer
        ? this.lastSeatTelemetryById['dealer']
          ? 'dealer'
          : 'north'
        : req.focusSeatOrId;
    const lockedPrimaryMascotId =
      isBjDealerReveal && !reqPrimaryIsDealer
        ? (cachedDealerMeta?.mascotId ?? req.primaryMascotId)
        : req.primaryMascotId;
    const lockedPrimaryName =
      isBjDealerReveal && !reqPrimaryIsDealer
        ? (cachedDealerMeta?.name ?? 'House Dealer')
        : req.primaryName;

    const requestedMode: SplitScreenMode = isBjDealerReveal ? 'rival_vs_felt' : (req.splitMode ?? 'rival_vs_felt');
    const dedup = resolveZeroDuplicateSplitMode({
      requestedMode,
      primarySeatOrId: lockedFocusSeat,
      primaryMascotId: lockedPrimaryMascotId,
      secondarySeatOrId: isBjDealerReveal ? undefined : req.secondaryFocusSeatOrId,
      secondaryMascotId: isBjDealerReveal ? null : req.secondaryMascotId,
      activeRivalCount: req.activeRivalCount,
    });
    const mode: SplitScreenMode = dedup.mode;
    const isPokerHeroSweat =
      req.reason === 'poker_hero_allin_runout' ||
      req.reason === 'poker_river_sweat' ||
      (req.gameId === 'poker_holdem' && req.reason === 'poker_allin_showdown');
    if (mode === 'rival_vs_felt') {
      // [Stage 3.1 #4 WORST — Un-Kill Split-Screens Across ALL 8 Games]:
      // Allow genuine `rival_vs_felt` Split-Screens across ALL 8 games (including 3P–6P Blackjack Dealer Reveal,
      // Hold'em Raise/3-Bet Faceoffs, War Clashes, Old Maid Pass/Final-4, Hearts Q♠/Broken, Crazy Wild-8, Gin Knock!)
      // — ONLY reject non-climax calls that explicitly duplicated the same rival in `rival_vs_rival`!
      if (dedup.downgradedFromDuplicate && req.priority !== 'P0' && !isPokerHeroSweat) {
        return {
          accepted: false,
          reason: 'split_screen_ineligible',
          tier: this.camera.tier,
          cutawayKind: this.camera.cutawayKind,
          directorOwned: this.camera.directorOwned,
          shotRequest: null,
          leanDeg: this.camera.leanDeg,
          cooldownRemainingMs: 0,
        };
      }
    }

    if (this.activeViewMode === 'head_turn_pov') {
      this.activeSplitScreen = null;
      return this.requestHeadTurnPovGlance('north', nowMs, {
        focusSeatOrId: req.focusSeatOrId ?? null,
      });
    }

    const isP0 = req.priority === 'P0';
    const cooldownRemMs = this.getSplitScreenCooldownRemainingMs(nowMs);
    if (!isP0 && cooldownRemMs > 0) {
      return {
        accepted: false,
        reason: 'tier2_cooldown_active',
        tier: this.camera.tier,
        cutawayKind: this.camera.cutawayKind,
        directorOwned: this.camera.directorOwned,
        shotRequest: null,
        leanDeg: this.camera.leanDeg,
        cooldownRemainingMs: cooldownRemMs,
      };
    }

    const microRemMs = this.getRemainingMicroWinLockMs(nowMs);
    if (!req.forcePreemptProtected && !isP0 && microRemMs > 0) {
      this.continuityBlockedAborts += 1;
      return {
        accepted: false,
        reason: 'protected_showcase_active',
        tier: this.camera.tier,
        cutawayKind: this.camera.cutawayKind,
        directorOwned: this.camera.directorOwned,
        shotRequest: null,
        leanDeg: this.camera.leanDeg,
        cooldownRemainingMs: microRemMs,
      };
    }

    const isReraiseSkirmish =
      req.reason === 'poker_reraise_clash' || req.reason === 'poker_raise_faceoff';
    const isInteractiveRiverSweat =
      req.reason === 'poker_river_sweat' && Boolean(req.sweatCueText);
    const baseHold = isReraiseSkirmish
      ? clamp(req.durationMs ?? 2500, 2200, 3000)
      : isInteractiveRiverSweat
        ? clamp(req.durationMs ?? 12000, 3200, 12000)
        : clamp(req.durationMs ?? TV_SPLIT_SCREEN_HOLD_MS, 2400, 3400);
    const styleProfileForSplit = this.getTelevisedStyleRhythmProfile();
    const holdMs = Math.round(
      clamp(
        baseHold * PACE_PRESET_MULTIPLIERS[this.prefs.pacePreset] * styleProfileForSplit.holdMul,
        isReraiseSkirmish ? 2000 : 2200,
        isInteractiveRiverSweat ? 12000 : 4200,
      ),
    );
    const primarySeat = dedup.primarySeatOrId;
    const secondarySeat = dedup.secondarySeatOrId ?? undefined;
    // Stage 4 + Wave 4.5 Signature Per-Style Broadcast Split Geometry:
    // Each of the 4 Televised Styles opens with its own distinct architectural split composition:
    //   - `championship_wsop`: full kinetic 4-angle rotation (`slash_forward` -> `slash_back` -> `asymmetric_65_35` -> `even_50_50`)
    //   - `grand_slam_invitational`: editorial balanced `even_50_50` Wimbledon court framing
    //   - `studio_showtime`: star-spotlight `asymmetric_65_35` prime-time framing
    //   - `late_night_cinema`: dramatic reverse-noir `slash_back` silver framing + chiaroscuro spotlight boost
    const resolvedSplitLayout: SplitScreenLayout = req.splitLayout ?? 'diagonal';
    const resolvedDiagonalStyle: BroadcastDiagonalSplitStyle = (() => {
      if (req.diagonalStyle) return req.diagonalStyle;
      const requested = this.activeTvDirectorSpec?.splitVariant ?? null;
      if (requested && requested !== this.lastDiagonalSplitStyle) {
        return requested;
      }
      const styleCycleByShow: Record<TelevisedBroadcastStyleId, readonly BroadcastDiagonalSplitStyle[]> = {
        championship_wsop: ['slash_forward', 'slash_back', 'asymmetric_65_35', 'even_50_50'],
        grand_slam_invitational: ['even_50_50', 'slash_forward', 'slash_back', 'asymmetric_65_35'],
        studio_showtime: ['asymmetric_65_35', 'slash_forward', 'even_50_50', 'slash_back'],
        late_night_cinema: ['slash_back', 'even_50_50', 'asymmetric_65_35', 'slash_forward'],
      };
      const cycle = styleCycleByShow[this.activeTelevisedStyle] ?? styleCycleByShow.championship_wsop;
      let next = cycle[this.diagonalAntiRepeatCursor % cycle.length];
      this.diagonalAntiRepeatCursor += 1;
      if (next === this.lastDiagonalSplitStyle) {
        next = cycle[this.diagonalAntiRepeatCursor % cycle.length];
        this.diagonalAntiRepeatCursor += 1;
        this.antiRepeatRotationsTriggered += 1;
      }
      return next;
    })();
    if (resolvedSplitLayout === 'diagonal') {
      this.lastDiagonalSplitStyle = resolvedDiagonalStyle;
      this.distinctDramaticStylesUsed.add(`diag:${resolvedDiagonalStyle}`);
    } else if (resolvedSplitLayout === 'triptych') {
      this.distinctDramaticStylesUsed.add('triptych_3pane');
    } else {
      this.distinctDramaticStylesUsed.add(`split:${resolvedSplitLayout}`);
    }
    const diagonalCutLineNorm: BroadcastDiagonalCutLineNorm | undefined =
      resolvedSplitLayout === 'diagonal'
        ? solveDiagonalSplitCutLine(tc.orientation, tc.viewportWidth, tc.viewportHeight, resolvedDiagonalStyle)
        : undefined;
    const styleRhythm = this.getTelevisedStyleRhythmProfile();
    const spotlightDim01 = clamp(
      Math.max(this.activeSpotlightDim01, isP0 ? 0.68 : 0.36) + styleRhythm.spotlightBoost,
      0,
      0.92,
    );
    const resolvedTriptychPair: [string, string] | undefined =
      resolvedSplitLayout === 'triptych'
        ? req.triptychSeatIds &&
            req.triptychSeatIds.length >= 2 &&
            isDistinctNonHumanRivalId(req.triptychSeatIds[0]) &&
            isDistinctNonHumanRivalId(req.triptychSeatIds[1]) &&
            req.triptychSeatIds[0].trim().toLowerCase() !== req.triptychSeatIds[1].trim().toLowerCase()
          ? [req.triptychSeatIds[0].trim(), req.triptychSeatIds[1].trim()]
          : secondarySeat && primarySeat.toLowerCase() !== secondarySeat.toLowerCase()
            ? [primarySeat, secondarySeat]
            : undefined
        : undefined;
    const shotRequest: BroadcastDirectorShotRequest = {
      preset: 'split_screen_duel',
      splitMode: mode,
      splitLayout: resolvedTriptychPair ? 'triptych' : resolvedSplitLayout,
      ...(resolvedTriptychPair ? { triptychSeatIds: resolvedTriptychPair } : {}),
      ...(diagonalCutLineNorm && !resolvedTriptychPair ? { diagonalCutLineNorm } : {}),
      focusSeatOrId: primarySeat,
      ...(secondarySeat ? { secondaryFocusSeatOrId: secondarySeat } : {}),
      yawOffsetRad: 0,
      cameraLanguage: 'tv_control_room_cut',
      shallowDofBokeh: false,
      bokehStrength01: 0,
      spotlightDim01,
      broadcastStyle: this.activeTvStyle,
      blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
      holdMs,
    };
    // [Stage 5 #1 + #10]: ZERO audio swoosh on visual transitions! Select a restrained, camera-matched silent transition:
    // rare P0 climaxes (`allin`, `war_tie`, `qspade`, `old_maid_final`) may fire throttled `light_slash` (>= 12s cooldown);
    // Noir uses `shutter_blink`; standard splits use clean `split_slide_in`!
    const splitTransitionTone: 'gold' | 'crimson' | 'emerald' | 'cobalt' =
      req.reason === 'war_tie_duel' ||
      req.reason === 'hearts_qspade_faceoff' ||
      req.reason === 'hearts_broken_clash' ||
      req.reason === 'poker_allin_showdown' ||
      req.reason === 'poker_hero_allin_runout'
        ? 'crimson'
        : req.reason === 'blackjack_dealer_reveal' || req.reason === 'gin_knock_duel'
          ? 'emerald'
          : req.reason === 'go_fish_1v1_steal' || req.reason === 'rival_vs_rival_ask' || req.reason === 'old_maid_final_two'
            ? 'cobalt'
            : 'gold';
    const isRareClimaxSlash =
      isP0 &&
      (req.reason === 'poker_allin_showdown' ||
        req.reason === 'poker_hero_allin_runout' ||
        req.reason === 'war_tie_duel' ||
        req.reason === 'hearts_qspade_faceoff' ||
        req.reason === 'old_maid_final_two');
    const chosenSplitTransition: BroadcastTransitionKind = isRareClimaxSlash
      ? 'light_slash'
      : this.activeTelevisedStyle === 'late_night_cinema'
        ? 'shutter_blink'
        : 'split_slide_in';
    this.triggerSilentTransition(chosenSplitTransition, splitTransitionTone, nowMs);
    if (
      isP0 &&
      (req.reason === 'poker_allin_showdown' ||
        req.reason === 'poker_hero_allin_runout' ||
        req.reason === 'poker_river_sweat' ||
        req.reason === 'old_maid_final_two')
    ) {
      void this.audioBridge?.playBroadcastDramaticRiser?.(1700);
    }

    // Fire immediate sports-brass stinger + tucked studio murmur on marquee P0 Split-Screens (`05`/`06`/War Tie).
    // (Audio 086ef4f8 catch: do NOT fire `triggerPreRevealSilenceDrop(200)` at t=0ms on top of the brass slam —
    // reserve silence-drop strictly for 200ms BEFORE the River flip / Final Maid draw reveal!)
    if (isP0) {
      if (
        req.reason === 'poker_allin_showdown' ||
        req.reason === 'poker_hero_allin_runout' ||
        req.reason === 'poker_river_sweat'
      ) {
        void this.audioBridge?.playBroadcastSplitScreenStinger?.('poker_allin');
        void this.audioBridge?.playBroadcastCrowdReaction?.('murmur', 0.7);
      } else if (req.reason === 'old_maid_final_two') {
        void this.audioBridge?.playBroadcastSplitScreenStinger?.('old_maid_final');
        void this.audioBridge?.playBroadcastCrowdReaction?.('murmur', 0.7);
      } else if (req.reason === 'war_tie_duel') {
        void this.audioBridge?.playBroadcastSplitScreenStinger?.('war_clash');
      }
    }

    // HARD ANTI-CHEAT: Spectator X-Ray cards are ONLY allowed on rival-vs-rival turns or post-hand replays!
    const safeSpectatorXRay =
      (mode === 'rival_vs_rival' || req.isPostHandReplay) && req.spectatorXRayCards?.length
        ? [...req.spectatorXRayCards]
        : undefined;

    // [BUG-VS1-01 + Stage 3.1 All-8-Game Split-Screen Playbook]: crisp TV headline/subheadline fallback per reason!
    const defaultHeadlineByReason: Record<SplitScreenDuelReason, { headline: string; subHeadline?: string }> = {
      poker_allin_showdown: { headline: 'ALL-IN', subHeadline: 'HEAD-TO-HEAD SHOWDOWN' },
      poker_hero_allin_runout: { headline: 'ALL-IN', subHeadline: 'HEAD-TO-HEAD RUNOUT' },
      poker_reraise_clash: { headline: 'RE-RAISE WAR', subHeadline: 'HEAD-TO-HEAD' },
      poker_raise_faceoff: { headline: 'BIG RAISE', subHeadline: 'HEAD-TO-HEAD FACEOFF' },
      poker_river_sweat: { headline: 'RIVER SWEAT', subHeadline: 'FINAL CARD' },
      old_maid_final_two: { headline: 'FINAL DRAW', subHeadline: 'MATCH OR MAID!' },
      old_maid_pass_panic: { headline: 'OLD MAID PASS', subHeadline: 'DON’T FLINCH' },
      war_tie_duel: { headline: 'WAR CLASH', subHeadline: '1-2-3 FLIP SHOWDOWN' },
      gin_knock_duel: { headline: 'GIN SHOWDOWN', subHeadline: 'KNOCK & DEADWOOD' },
      go_fish_1v1_steal: { headline: 'HEAD-TO-HEAD', subHeadline: 'GO FISH STEAL' },
      crazy_1v1_climax: { headline: 'FINAL CARD', subHeadline: 'HEAD-TO-HEAD' },
      crazy_wild8_reversal: { headline: 'WILD 8!', subHeadline: 'SUIT REVERSAL' },
      rival_vs_rival_ask: { headline: 'HEAD-TO-HEAD', subHeadline: 'RIVAL CLASH' },
      hearts_qspade_faceoff: { headline: 'Q♠ SHOWDOWN', subHeadline: 'HEARTS DANGER' },
      hearts_broken_clash: { headline: 'HEARTS BROKEN', subHeadline: 'BLOOD IN THE WATER' },
      blackjack_dealer_reveal: { headline: 'DEALER REVEAL', subHeadline: 'HEAD-TO-HEAD' },
    };
    const fallbackBanner = defaultHeadlineByReason[req.reason];
    const resolvedHeadline = req.headline?.trim() || fallbackBanner.headline;
    const resolvedSubHeadline = req.subHeadline?.trim() || (fallbackBanner.subHeadline ?? null);

    this.lastSplitScreenAtMs = nowMs;
    this.budgetSplitActivations += 1;
    this.lastPortraitFocusSeatId = null;
    this.pipFeed = null;
    this.dualMonitors = null;
    this.consecutiveOverheadBeats = 0;
    const protectedFloorMs = Math.min(holdMs, isInteractiveRiverSweat ? 3200 : 2400);
    this.splitScreenProtectedHoldUntilMs = nowMs + protectedFloorMs;
    this.protectedShotUntilMs = Math.max(this.protectedShotUntilMs, nowMs + holdMs);
    this.protectedMicroWinUntilMs = Math.max(this.protectedMicroWinUntilMs, nowMs + holdMs);
    const isCommittedRunout =
      req.reason === 'poker_hero_allin_runout' ||
      req.reason === 'poker_river_sweat' ||
      req.reason === 'poker_allin_showdown';
    this.activeSplitScreen = {
      active: true,
      mode,
      reason: req.reason,
      primarySeatOrId: primarySeat,
      secondarySeatOrId: secondarySeat ?? null,
      primaryMascotId: lockedPrimaryMascotId ?? null,
      secondaryMascotId: mode === 'rival_vs_rival' ? (req.secondaryMascotId ?? null) : null,
      ...(req.gameId ? { gameId: req.gameId } : {}),
      headline: resolvedHeadline,
      subHeadline: resolvedSubHeadline,
      equityLabel: req.equityLabel ?? null,
      primaryTag: req.primaryTag ?? null,
      secondaryTag: req.secondaryTag ?? null,
      sweatCueText: req.sweatCueText ?? null,
      primaryName: lockedPrimaryName ?? null,
      secondaryName: req.secondaryName ?? null,
      primarySubtitle: req.primarySubtitle ?? null,
      secondarySubtitle: req.secondarySubtitle ?? null,
      ...(req.primaryCards ? { primaryCards: [...req.primaryCards] } : {}),
      ...(req.secondaryCards ? { secondaryCards: [...req.secondaryCards] } : {}),
      primaryWinPct: req.primaryWinPct ?? null,
      secondaryWinPct: req.secondaryWinPct ?? null,
      primaryStackLabel: req.primaryStackLabel ?? null,
      secondaryStackLabel: req.secondaryStackLabel ?? null,
      primaryHandLabel: req.primaryHandLabel ?? null,
      secondaryHandLabel: req.secondaryHandLabel ?? null,
      primaryBpm: req.primaryBpm ?? null,
      secondaryBpm: req.secondaryBpm ?? null,
      primaryBluffIndexLabel: req.primaryBluffIndexLabel ?? null,
      secondaryBluffIndexLabel: req.secondaryBluffIndexLabel ?? null,
      ...(req.boardCards ? { boardCards: [...req.boardCards] } : {}),
      cardsToComeLabel: req.cardsToComeLabel ?? null,
      neededOutsSummary: req.neededOutsSummary ?? null,
      chipLeaderLabel: req.chipLeaderLabel ?? null,
      potLabel: req.potLabel ?? null,
      networkLabel:
        req.networkLabel ??
        (req.gameId === 'old_maid' ? 'OMTV' : req.gameId === 'go_fish' ? 'GFTV' : 'CPC TV'),
      ...(safeSpectatorXRay ? { spectatorXRayCards: safeSpectatorXRay } : {}),
      splitLayout: resolvedTriptychPair ? 'triptych' : resolvedSplitLayout,
      ...(resolvedTriptychPair ? { triptychSeatIds: resolvedTriptychPair } : {}),
      ...(diagonalCutLineNorm && !resolvedTriptychPair
        ? { diagonalCutLineNorm, diagonalStyle: resolvedDiagonalStyle }
        : {}),
      dismissible: !isCommittedRunout,
      protectedHoldUntilMs: this.splitScreenProtectedHoldUntilMs,
    };
    this.recordContinuityCut('split_screen_duel', TV_PROGRAM_BUS_HARD_CUT_MS, nowMs);
    this.camera = {
      ...this.camera,
      tier: 2,
      cutawayKind: 'split_screen_duel',
      directorOwned: true,
      focusSeatOrId: primarySeat,
      leanDeg: 0,
      activeUntilMs: nowMs + holdMs,
      lastTier2AtMs: nowMs,
      shotRequest,
    };
    this.accumulateCameraBudget(nowMs);
    this.audioBridge?.setCameraPerspectiveMix?.('split_multi', {
      seatOrId: primarySeat,
      mascotId: req.primaryMascotId ?? null,
      transitionMs: 40,
    });

    return {
      accepted: true,
      reason: 'applied',
      tier: 2,
      cutawayKind: 'split_screen_duel',
      directorOwned: true,
      shotRequest,
      leanDeg: 0,
      cooldownRemainingMs: TV_SPLIT_SCREEN_COOLDOWN_MS,
    };
  }

  /**
   * Stage 4 First-Class Diagonal Split-Screen Convenience Trigger (`requestDiagonalSplit`):
   * Fires a true WebGL2 full-res MSAA HDR diagonal split-screen across ALL 8 games (2P–4P) with dynamic
   * `diagonalCutLineNorm` aligned `0.0px` to `BroadcastChrome`'s sculpted gold/steel diagonal slash beam!
   */
  public requestDiagonalSplit(
    req: Omit<Parameters<BroadcastDirector['requestSplitScreenDuel']>[0], 'splitLayout'>,
    nowMs: number,
  ): BroadcastCameraDecision {
    return this.requestSplitScreenDuel(
      {
        ...req,
        splitLayout: 'diagonal',
      },
      nowMs,
    );
  }

  /**
   * Wave 4.5 First-Class 3-Pane WebGL2 TV Triptych (`requestTriptychShowdown`):
   * Top-Left Rival A `0°` + Top-Right Rival B `0°` + Bottom Full-Width Overhead Felt, synced `0.0px`
   * with Graphics #1's `TableStage.ts` `'triptych'` multi-pass renderer and BroadcastChrome's forged-gold T-bar!
   */
  public requestTriptychShowdown(
    req: Omit<Parameters<BroadcastDirector['requestSplitScreenDuel']>[0], 'splitLayout' | 'splitMode'> & {
      triptychSeatIds: [string, string];
    },
    nowMs: number,
  ): BroadcastCameraDecision {
    this.triggerSilentTransition('split_slide_in', 'gold', nowMs);
    return this.requestSplitScreenDuel(
      {
        ...req,
        splitMode: 'rival_vs_rival',
        splitLayout: 'triptych',
        focusSeatOrId: req.triptychSeatIds[0],
        secondaryFocusSeatOrId: req.triptychSeatIds[1],
        triptychSeatIds: req.triptychSeatIds,
      },
      nowMs,
    );
  }

  /**
   * Wave 4.5 Anti-Repetition Structural Style Switch:
   * - `grand_slam_invitational` (Wimbledon Prestige) & `late_night_cinema` (Anamorphic Noir) break away from
   *   the 3-box monitor wall on 2P–4P tables (`activeRivalCount <= 3`) -> framing Steep Overhead Felt / `0°` Iso
   *   with ONE large styled Corner `0°` PiP so the upper architectural room breathes!
   * - 5P/6-Max Hold'em (`activeRivalCount >= 4`) ALWAYS retains 4-Up/5-Up (Wide) or 3-Up (Portrait) Studio Monitors
   *   so 6-Max NEVER drops to wide flat 5-cardboard cutouts!
   */
  /**
   * [Auditor `[BUG-C2-04]` + Plate `14_broadcast_4p_hearts_3up_TARGET.jpg`]:
   * Returns `true` when 4P Portrait Hearts (Pass-3 OR Live Tricks) or Hearts Pass-3 on ANY orientation/venue
   * requires Plate `14` 3-Up `0°` Studio Monitors (`HECTOR | CLEO ● ON AIR | GUS`) from Frame 0 — overriding BOTH
   * `grand_slam_invitational` single-PiP preference AND Gameplay `corner_pip_reaction` shot hints!
   */
  private isHeartsPlate14StudioWallRequired(
    gameId: GameId | undefined,
    activeRivalCount: number,
  ): boolean {
    if (gameId !== 'hearts' || activeRivalCount < 3) return false;
    if (this.broadcastStylePref === 'late_night_cinema') return false;
    const tcNow = this.tableCam.getSnapshot();
    if (tcNow.orientation === 'portrait') {
      return true;
    }
    const heartsSeatsCached = Object.entries(this.lastSeatTelemetryById)
      .filter(([k]) => isDistinctNonHumanRivalId(k) && k !== 'dealer')
      .map(([, v]) => v);
    const allHeartsRivalsFull13Hand =
      heartsSeatsCached.length >= 3 &&
      heartsSeatsCached.slice(0, 3).every((s) => typeof s.handCount === 'number' && s.handCount === 13);
    const hasLiveDomPassDock =
      typeof document !== 'undefined' &&
      Boolean(
        document.querySelector(
          '[data-testid="sr-pass-confirm"], .hearts-pass-dock, .pass-confirm-btn, [data-action="confirm-pass"]',
        ),
      );
    return (
      /pass|passing/i.test(this.lastTelemetryPhase) ||
      allHeartsRivalsFull13Hand ||
      hasLiveDomPassDock ||
      /pass\s*3|select\s+3|passing/i.test(String(this.gameBug?.primaryText ?? '')) ||
      /pass\s*3|select\s+3|passing/i.test(String(this.gameBug?.secondaryText ?? '')) ||
      /pass\s*3|select\s+3|passing/i.test(String(this.lastEspnTickerLine ?? ''))
    );
  }

  private shouldUseSinglePipOverStudioWall(
    gameId: GameId | undefined,
    activeRivalCount: number,
  ): boolean {
    if (!gameId || gameId === 'go_fish') return false;
    if (gameId === 'poker_holdem' && activeRivalCount >= 4) return false;
    // [Auditor `[BUG-C2-04]` + Plate `14_broadcast_4p_hearts_3up_TARGET.jpg`]:
    // 4P Portrait Hearts (`GRAND SLAM HEARTS`) & Pass-3 ALWAYS run 3-Up `0°` Studio Monitors from Frame 0!
    if (this.isHeartsPlate14StudioWallRequired(gameId, activeRivalCount)) {
      return false;
    }
    // [Stage 7 `BUG-BC-05` — `lead_hunt/05_old_maid_3p.png`]: Multi-rival Old Maid (`activeRivalCount >= 2`)
    // MUST ALWAYS use 2-Up/3-Up Studio Monitors on overhead felt across ALL TV styles (`grand_slam` / `noir` / `showtime` / `wsop`)
    // so Turn-0 `"Lay N matching pairs first"` NEVER collapses to an empty blurry carpet with `monCount === 0`!
    if (gameId === 'old_maid' && activeRivalCount >= 2) {
      return false;
    }
    return (
      activeRivalCount <= 3 &&
      (this.activeTelevisedStyle === 'grand_slam_invitational' ||
        this.activeTelevisedStyle === 'late_night_cinema')
    );
  }

  /**
   * [Auditor P0 `BUG-S4-C7-01` `d03g_poker_showdown_or_runout.png`]:
   * Computes the live Frame-0 main-pass exclusion set (combining `visibleMainPassSeatIds` AND active straight-on
   * `this.camera.focusSeatOrId` + its resolved `mascotId`) so `BroadcastDirector` NEVER emits a duplicate PiP
   * for a rival currently framed straight-on in the main viewport (which TableStage suppresses -> empty hollow box!).
   */
  private resolveLiveMainPassExclusions(): {
    seatIds: string[];
    mascotIds: MascotId[];
    effectiveMainSeatId: string;
    effectiveMainMascotId: MascotId | null;
  } {
    const seatIds = [...this.visibleMainPassSeatIds];
    const mascotIds = [...this.visibleMainPassMascotIds];
    const isTableOnlyOverhead = Boolean(
      this.camera.shotRequest?.steepTableOnlyOverhead ||
        this.camera.cutawayKind === 'overhead_felt_action' ||
        this.camera.cutawayKind === 'macro_card_reveal_cam' ||
        this.camera.cutawayKind === 'card_laydown_overhead' ||
        this.camera.cutawayKind === 'war_4th_card_split',
    );
    const liveFocusSeat =
      !isTableOnlyOverhead && isDistinctNonHumanRivalId(this.camera.focusSeatOrId)
        ? this.camera.focusSeatOrId!.trim()
        : null;
    let effectiveMainMascotId: MascotId | null = mascotIds[0] ?? null;
    if (liveFocusSeat) {
      if (!seatIds.some((s) => s.trim().toLowerCase() === liveFocusSeat.toLowerCase())) {
        seatIds.push(liveFocusSeat);
      }
      const focusMeta = this.resolveContenderTelemetryMeta(liveFocusSeat);
      if (focusMeta.mascotId) {
        effectiveMainMascotId = focusMeta.mascotId;
        if (!mascotIds.includes(focusMeta.mascotId)) {
          mascotIds.push(focusMeta.mascotId);
        }
      }
    }
    return {
      seatIds,
      mascotIds,
      effectiveMainSeatId: liveFocusSeat ?? seatIds[0] ?? 'felt_overhead',
      effectiveMainMascotId,
    };
  }

  private mountStyleAwareSingleCornerPip(
    gameId: GameId | undefined,
    activeRivalCount: number,
    preferredSeatId?: string | null,
  ): boolean {
    if (
      activeRivalCount < 2 ||
      this.showdown?.active ||
      this.activeSplitScreen?.active ||
      this.activeViewMode !== 'tv_broadcast'
    ) {
      return false;
    }
    const elimSet = new Set(this.eliminatedSeatIds.map((e) => e.trim().toLowerCase()));
    const mainExcl = this.resolveLiveMainPassExclusions();
    const excludedSeats = new Set(mainExcl.seatIds.map((s) => s.trim().toLowerCase()));
    const excludedMascots = new Set(mainExcl.mascotIds.map((m) => String(m).trim().toLowerCase()));
    const pickEntry = (rawKey?: string | null) => {
      const k = String(rawKey ?? '').trim().toLowerCase();
      if (!k || elimSet.has(k) || excludedSeats.has(k) || !isDistinctNonHumanRivalId(k)) return null;
      if (gameId === 'blackjack' && (k === 'dealer' || k === 'north')) return null;
      const entry = this.lastSeatTelemetryById[k];
      if (!entry) return null;
      if (entry.mascotId && excludedMascots.has(String(entry.mascotId).trim().toLowerCase())) return null;
      return { seatId: k, entry };
    };
    const chosen =
      pickEntry(preferredSeatId) ??
      pickEntry(this.lastActiveContenderSeatId) ??
      CANONICAL_STUDIO_SEAT_ORDER.map((k) => pickEntry(k)).find(Boolean) ??
      Object.keys(this.lastSeatTelemetryById)
        .map((k) => pickEntry(k))
        .find(Boolean) ??
      null;
    if (!chosen) return false;
    const mounted = this.setPipReactionFeed(
      {
        seatId: chosen.seatId,
        mascotId: chosen.entry.mascotId,
        name: chosen.entry.name,
        statusLabel:
          this.activeTelevisedStyle === 'late_night_cinema'
            ? 'CAM 2 · NOIR'
            : this.activeTelevisedStyle === 'grand_slam_invitational'
              ? 'COURT CAM'
              : 'WATCHING',
        mainSeatId: mainExcl.effectiveMainSeatId,
        mainMascotId: mainExcl.effectiveMainMascotId,
        heartRateBpm: chosen.entry.heartRateBpm ?? null,
        framingMode: 'front_0deg_headshot',
        ...(chosen.entry.temperament && chosen.entry.temperament !== 'calm'
          ? { temperament: chosen.entry.temperament }
          : {}),
        ...(chosen.entry.temperamentLabel ? { temperamentLabel: chosen.entry.temperamentLabel } : {}),
      },
      {
        mainSeatId: mainExcl.effectiveMainSeatId,
        mainMascotId: mainExcl.effectiveMainMascotId,
        activeRivalCount,
      },
    );
    return Boolean(mounted);
  }

  public setBroadcastStylePreference(style: BroadcastStyleId): TelevisedBroadcastStyleId {
    this.broadcastStylePref = normalizeBroadcastStyleId(style, 'auto');
    if (this.broadcastStylePref !== 'auto') {
      this.activeTelevisedStyle = this.broadcastStylePref;
    } else {
      this.activeTelevisedStyle = getDefaultTelevisedStyleForGame(
        this.gameBug?.gameId ?? this.lastKnownGameId,
        this.handStyleRotationIndex,
      );
    }
    const styleTone: 'gold' | 'crimson' | 'emerald' | 'cobalt' =
      this.activeTelevisedStyle === 'grand_slam_invitational'
        ? 'emerald'
        : this.activeTelevisedStyle === 'championship_wsop'
          ? 'cobalt'
          : 'gold';
    this.triggerSilentTransition(
      this.activeTelevisedStyle === 'late_night_cinema' ? 'shutter_blink' : 'graphic_bar_wipe',
      styleTone,
      Date.now(),
    );
    this.syncAudioBroadcastStyle(this.activeTelevisedStyle);
    // Live Instant Composition Transform (ZERO placebo style switch!): immediately swap between 3-Up Studio Wall
    // (`championship_wsop` / `studio_showtime`) and Single Styled Corner `0°` PiP (`grand_slam_invitational` / `late_night_cinema`)!
    const liveGameId = this.gameBug?.gameId ?? this.lastKnownGameId;
    if (
      liveGameId &&
      liveGameId !== 'go_fish' &&
      liveGameId !== 'blackjack' &&
      this.activeViewMode === 'tv_broadcast' &&
      this.prefs.cameraIntensity !== 'steady' &&
      !this.showdown?.active &&
      !this.activeSplitScreen?.active &&
      this.lastKnownActiveRivalCount >= 2 &&
      this.countAvailableStudioMonitorRivals(liveGameId) >= 2
    ) {
      if (this.shouldUseSinglePipOverStudioWall(liveGameId, this.lastKnownActiveRivalCount)) {
        if (this.dualMonitors?.mode === 'studio_strip' || this.dualMonitors?.mode === 'reaction_strip') {
          this.dualMonitors = null;
        }
        this.mountStyleAwareSingleCornerPip(liveGameId, this.lastKnownActiveRivalCount);
      } else if (!this.dualMonitors?.active) {
        const mounted = this.activateStudioMonitorsForMatch(
          { gameId: liveGameId, emitLowerThird: false },
          Date.now(),
        );
        if (mounted) {
          this.pipFeed = null;
        }
      }
    }
    return this.activeTelevisedStyle;
  }

  private syncAudioBroadcastStyle(style: TelevisedBroadcastStyleId | TvBroadcastStyleId): void {
    if (style && style !== this.lastAudioBroadcastStyle) {
      this.lastAudioBroadcastStyle = style;
      this.audioBridge?.setBroadcastStyle?.(style);
    }
  }

  public getBroadcastStylePreference(): BroadcastStyleId {
    return this.broadcastStylePref;
  }

  /** Wave 4.5 Per-Style Camera Rhythm & Lighting Multiplier (makes all 4 TV Styles FEEL like distinct broadcasts!). */
  private getTelevisedStyleRhythmProfile(): {
    holdMul: number;
    spotlightBoost: number;
    preferSingleFeedIso: boolean;
  } {
    switch (this.activeTelevisedStyle) {
      case 'grand_slam_invitational':
        return { holdMul: 1.18, spotlightBoost: 0.05, preferSingleFeedIso: true };
      case 'studio_showtime':
        return { holdMul: 0.9, spotlightBoost: 0.08, preferSingleFeedIso: false };
      case 'late_night_cinema':
        return { holdMul: 1.25, spotlightBoost: 0.18, preferSingleFeedIso: true };
      case 'championship_wsop':
      default:
        return { holdMul: 1.0, spotlightBoost: 0.0, preferSingleFeedIso: false };
    }
  }

  public dismissMatchupBumper(): void {
    this.activeMatchupBumper = null;
  }

  public getShotVarietyReport(): {
    distinctDramaticFormats: string[];
    antiRepeatRotations: number;
    lastDiagonalStyle: BroadcastDiagonalSplitStyle | null;
    activeTelevisedStyle: TelevisedBroadcastStyleId;
  } {
    return {
      distinctDramaticFormats: Array.from(this.distinctDramaticStylesUsed),
      antiRepeatRotations: this.antiRepeatRotationsTriggered,
      lastDiagonalStyle: this.lastDiagonalSplitStyle,
      activeTelevisedStyle: this.activeTelevisedStyle,
    };
  }

  /**
   * Language (b) — Seated Human Head-Turn POV (`requestSeatedHeadTurnGlance`):
   * Keeps camera position 100% anchored at seated player's eyes (`x = 0`, `gazePivotOnly: true`)
   * and gently pivots gaze left/right/down to look at the speaking or acting rival — ZERO crane swinging!
   */
  public requestSeatedHeadTurnGlance(
    req: {
      focusSeatOrId?: string;
      seatCompass: BroadcastSeatCompass;
      holdMs?: number;
      blendMs?: number;
    },
    nowMs: number,
  ): BroadcastCameraDecision {
    return this.requestCameraShot(
      {
        tier: 1,
        focusSeatOrId: req.focusSeatOrId,
        seatCompass: req.seatCompass,
        blendMs: req.blendMs ?? 280,
        holdMs: req.holdMs ?? 1250,
      },
      nowMs,
    );
  }

  /**
   * Prevents `src/main.ts` from yanking `releaseCamera(380)` mid-beat while a motivated
   * TV Control-Room Seat Iso cut (`>= 1400ms`), Split-Screen, or micro-win showcase is still holding!
   */
  public shouldReleaseCameraAfterCpuAction(nowMs: number): boolean {
    if (nowMs < this.activeControlRoomThinkUntilMs) return false;
    if (this.activeSplitScreen?.active && nowMs < this.splitScreenProtectedHoldUntilMs) return false;
    const timedCutawayExpired =
      this.camera.directorOwned &&
      this.camera.activeUntilMs > 0 &&
      nowMs >= this.camera.activeUntilMs;
    if (timedCutawayExpired) {
      this.getCameraState(nowMs);
      return true;
    }
    if (this.getRemainingProtectedShotMs(nowMs) > 0) return false;
    if (this.camera.directorOwned && isPlayerPlayableHomeAngle(this.camera.cutawayKind)) return false;
    if (this.camera.directorOwned && this.camera.activeUntilMs > nowMs) return false;
    // Hold has expired (or no director shot owns the camera): settle internal camera state and permit clean release!
    this.getCameraState(nowMs);
    return true;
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
    if (this.activeViewMode === 'head_turn_pov' && req.cutawayKind !== 'table_cam') {
      const povTarget: HeadTurnPovTargetKind =
        req.tier === 0
          ? 'hero_hand'
          : req.seatCompass && req.seatCompass !== 'south'
            ? req.seatCompass
            : 'felt_center';
      return this.requestHeadTurnPovGlance(povTarget, nowMs, {
        focusSeatOrId: req.focusSeatOrId ?? null,
      });
    }

    // Tier 0: rock-steady Master Table reset (preserves classic_seated in steady mode!
    // Emergency Producer Red Alert: on 5P/6-Max Hold'em in TV mode, NEVER drop to wide `seated` cardboard row!)
    if (req.tier === 0) {
      const isClassicSteady = this.prefs.cameraIntensity === 'steady';
      const protectSixMaxOverhead =
        !isClassicSteady &&
        this.activeViewMode === 'tv_broadcast' &&
        this.lastKnownGameId === 'poker_holdem' &&
        this.lastKnownActiveRivalCount >= 3;
      const shotRequest: DirectorShotRequest = isClassicSteady
        ? {
            preset: 'classic_seated',
            blendMs: req.blendMs ?? 280,
            holdMs: 0,
          }
        : protectSixMaxOverhead
          ? {
              preset: 'overhead_felt_action',
              yawOffsetRad: 0,
              steepTableOnlyOverhead: true,
              shallowDofBokeh: false,
              bokehStrength01: 0,
              blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
              holdMs: 0,
            }
          : {
              preset: 'seated',
              yawOffsetRad: 0,
              pitchOffsetRad: -0.06,
              zoomFactor: 0.94,
              blendMs: req.blendMs ?? 280,
              holdMs: 0,
            };
      this.camera = {
        ...this.camera,
        tier: protectSixMaxOverhead ? 1 : 0,
        cutawayKind: protectSixMaxOverhead ? 'overhead_felt_action' : null,
        directorOwned: protectSixMaxOverhead,
        focusSeatOrId: null,
        leanDeg: 0,
        activeUntilMs: 0,
        shotRequest,
      };
      if (protectSixMaxOverhead && !this.showdown?.active && !this.activeSplitScreen?.active) {
        this.activateStudioMonitorsForMatch({ gameId: 'poker_holdem', emitLowerThird: false }, nowMs);
      }
      return {
        accepted: true,
        reason: 'applied',
        tier: protectSixMaxOverhead ? 1 : 0,
        cutawayKind: protectSixMaxOverhead ? 'overhead_felt_action' : null,
        directorOwned: protectSixMaxOverhead,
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

    // Tier 1: Conversational subtle safe lean strictly inside the 2.5D volumetric cone (`4..7 deg`, BUG-065)
    if (req.tier === 1) {
      const baseDeg = this.prefs.cameraIntensity === 'cinema' ? 6.5 : 5.0;
      const rawDeg = req.leanDeg ?? baseDeg;
      const magDeg = clamp(Math.abs(rawDeg), 4.0, 7.0);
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
      const shotRequest: BroadcastDirectorShotRequest = {
        preset: 'seated',
        focusSeatOrId: req.focusSeatOrId,
        yawOffsetRad: yawRad,
        pitchOffsetRad: isNorthFocus ? -0.075 : -0.065,
        zoomFactor: isNorthFocus ? 0.86 : 0.88,
        fov: this.prefs.cameraIntensity === 'cinema' ? 37 : 38.5,
        cameraLanguage: 'seated_head_turn',
        gazePivotOnly: true,
        blendMs: req.blendMs ?? 280,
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

  public getPortraitCutRemainingMs(nowMs: number): number {
    if (!Number.isFinite(this.lastPortraitCutAtMs)) return 0;
    const elapsed = Math.max(0, nowMs - this.lastPortraitCutAtMs);
    return Math.max(0, Math.ceil(this.getPortraitCutMinHoldMs() - elapsed));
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
      seatCompass: BroadcastSeatCompass;
      isDramatic?: boolean;
      isChainedTransition?: boolean;
      forcePreemptProtected?: boolean;
      holdMs?: number;
      blendMs?: number;
      fov?: number;
    },
    nowMs: number,
  ): BroadcastCameraDecision {
    this.getCameraState(nowMs);
    if (this.activeViewMode === 'head_turn_pov') {
      const target: HeadTurnPovTargetKind =
        req.seatCompass && req.seatCompass !== 'south' ? req.seatCompass : 'north';
      return this.requestHeadTurnPovGlance(target, nowMs, { focusSeatOrId: req.focusSeatOrId });
    }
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

    const microRemMs = this.getRemainingMicroWinLockMs(nowMs);
    if (!req.forcePreemptProtected && microRemMs > 0) {
      this.continuityBlockedAborts += 1;
      return {
        accepted: false,
        reason: 'protected_showcase_active',
        tier: this.camera.tier,
        cutawayKind: this.camera.cutawayKind,
        directorOwned: this.camera.directorOwned,
        shotRequest: null,
        leanDeg: this.camera.leanDeg,
        cooldownRemainingMs: microRemMs,
      };
    }

    // Producer Showrunner Active Rival Pan (`rival_pan_iso`) across ALL viewports (Portrait, Landscape & Desktop):
    // Kills the old 6-deg micro-wiggle & static webcam drift; smoothly pans (`480–580ms`) onto the active rival
    // while enforcing a calm `TV_RIVAL_PAN_MIN_HOLD_MS` (`>= 1.6s`) anti-fidget hold!
    const minHoldMs = this.getPortraitCutMinHoldMs();
    const currentlyOnFeltOrReaction =
      this.camera.cutawayKind === 'macro_felt' ||
      this.camera.cutawayKind === 'close_up_rival' ||
      this.camera.cutawayKind === 'table_showcase_overhead' ||
      this.camera.cutawayKind === 'overhead_set_showcase' ||
      this.camera.cutawayKind === 'card_laydown_overhead' ||
      this.camera.cutawayKind === 'chip_rail_macro' ||
      this.camera.cutawayKind === 'war_4th_card_split' ||
      this.camera.cutawayKind === 'calm_tell_closeup' ||
      this.camera.cutawayKind === 'split_screen_duel';
    const isSwitchingSeat =
      !currentlyOnFeltOrReaction &&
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

    // Multi-Camera TV Control-Room Switcher Law:
    // Switch cleanly via crisp 0ms TV cuts (`TV_PROGRAM_BUS_HARD_CUT_MS`) to a locked straight-on `0°` Seat Iso Cam
    // (`yawOffsetRad: 0`, `shallowDofBokeh: true`) holding >= 1400ms — ZERO cross-table camera crane swinging!
    // (Honors explicit positive `req.blendMs` ONLY when caller specifically requests a telephoto lean-in like Stare-Down 480ms.)
    const rawBlendMs =
      typeof req.blendMs === 'number' && Number.isFinite(req.blendMs) && req.blendMs > 0
        ? Math.round(clamp(req.blendMs, 0, 720))
        : TV_PROGRAM_BUS_HARD_CUT_MS;
    const blendMs = this.applyAntiWhiplashBlend('rival_pan_iso', rawBlendMs, nowMs);
    const holdMs = Math.round(
      clamp(
        req.holdMs ?? (req.isDramatic ? 2200 : 1850),
        Math.max(1400, TV_RIVAL_PAN_MIN_HOLD_MS),
        3200,
      ) * PACE_PRESET_MULTIPLIERS[this.prefs.pacePreset],
    );
    const resolvedFov =
      typeof req.fov === 'number' && Number.isFinite(req.fov)
        ? clamp(req.fov, 28, 44)
        : undefined;
    const resolvedRivalPreset: DirectorShotPreset =
      this.activeViewMode === 'tv_broadcast' ? 'iso_actor_0deg' : 'rival_pan_iso';
    const resolvedRivalKind: BroadcastCutawayKind =
      this.activeViewMode === 'tv_broadcast' ? 'iso_actor_0deg' : 'rival_pan_iso';
    const shotRequest: BroadcastDirectorShotRequest = {
      preset: resolvedRivalPreset,
      focusSeatOrId: req.focusSeatOrId,
      yawOffsetRad: 0,
      cameraLanguage: 'tv_control_room_cut',
      shallowDofBokeh: false,
      bokehStrength01: 0,
      ...(resolvedFov !== undefined ? { fov: resolvedFov } : {}),
      blendMs,
      holdMs,
    };

    this.activeSplitScreen = null;
    this.lastPortraitCutAtMs = nowMs;
    this.lastPortraitFocusSeatId = req.focusSeatOrId;
    this.camera = {
      ...this.camera,
      tier: 2,
      cutawayKind: resolvedRivalKind,
      directorOwned: true,
      focusSeatOrId: req.focusSeatOrId,
      leanDeg: 0,
      activeUntilMs: nowMs + holdMs,
      shotRequest,
    };
    this.accumulateCameraBudget(nowMs);

    return {
      accepted: true,
      reason: 'applied',
      tier: 2,
      cutawayKind: resolvedRivalKind,
      directorOwned: true,
      shotRequest,
      leanDeg: 0,
      cooldownRemainingMs: 0,
    };
  }

  /**
   * Producer Showrunner Active Rival Turn Pan (`requestRivalBroadcastFocus`):
   * Smoothly pans (`blendMs: 520–580`) into Graphics' true telephoto `rival_pan_iso`
   * across Portrait (`390x844`), Landscape (`844x390`), and Desktop (`1280x800`) —
   * zero awkward 6-degree Tier-1 side wiggles and zero old `fov: 42` wide-camera overrides!
   */
  public requestRivalBroadcastFocus(
    req: {
      gameId?: GameId;
      focusSeatOrId: string;
      seatCompass: BroadcastSeatCompass;
      isDramatic?: boolean;
      isThinkingFocus?: boolean;
      /** Routine quick fold/check/call: stay rock-steady on Cam 1 Master Table or anchor Seated Head-Turn POV! */
      isRoutineAction?: boolean;
      /** When true on routine actions, gently pivot gaze from fixed seated eyes (`gazePivotOnly: true`) instead of cutting. */
      useSeatedHeadTurn?: boolean;
      isChainedTransition?: boolean;
      forcePreemptProtected?: boolean;
      thinkMs?: number;
      holdMs?: number;
      blendMs?: number;
      fov?: number;
    },
    nowMs: number,
  ): BroadcastCameraDecision {
    this.getCameraState(nowMs);
    if (this.activeViewMode === 'head_turn_pov') {
      const target: HeadTurnPovTargetKind =
        req.seatCompass && req.seatCompass !== 'south' ? req.seatCompass : 'north';
      return this.requestHeadTurnPovGlance(target, nowMs, { focusSeatOrId: req.focusSeatOrId });
    }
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
    const microRemMs = this.getRemainingMicroWinLockMs(nowMs);
    if (!req.forcePreemptProtected && microRemMs > 0) {
      this.continuityBlockedAborts += 1;
      return {
        accepted: false,
        reason: 'protected_showcase_active',
        tier: this.camera.tier,
        cutawayKind: this.camera.cutawayKind,
        directorOwned: this.camera.directorOwned,
        shotRequest: null,
        leanDeg: this.camera.leanDeg,
        cooldownRemainingMs: microRemMs,
      };
    }

    // [Photo #2 Guard] Legacy routine Portrait side-corner `rival_pan_iso` stays calm (TV control-room
    // seats use `requestControlRoomBeat` straight-on `0°` Iso instead of oblique side pans!).
    const isPortraitBroadcastFocusVp =
      tc.orientation === 'portrait' || (tc.viewportWidth > 0 && tc.viewportWidth < 760);
    const isSideCornerPokerFocus =
      req.gameId === 'poker_holdem' &&
      !req.isDramatic &&
      (req.seatCompass === 'west_near' ||
        req.seatCompass === 'east_near' ||
        req.seatCompass === 'west_far' ||
        req.seatCompass === 'east_far');
    if (isPortraitBroadcastFocusVp && isSideCornerPokerFocus) {
      return {
        accepted: false,
        reason: 'calm_hold_preserved',
        tier: this.camera.tier,
        cutawayKind: this.camera.cutawayKind,
        directorOwned: this.camera.directorOwned,
        shotRequest: null,
        leanDeg: this.camera.leanDeg,
        cooldownRemainingMs: 0,
      };
    }

    // [BUG-RM1-08 / fr_06_p412_velvet_bj_outcome.png] 3P/4P Blackjack side tablemates (`west`/`east`, e.g. Hector/Gus):
    // NEVER swing main cam sideways toward an empty off-table wall even when `forcePreemptProtected` is true!
    // Non-forced calls preserve calm hold (below); forced calls redirect cleanly to Steep Above-Table Felt (`overhead_felt_action`).
    const isBlackjackDealerSeat =
      req.seatCompass === 'north' ||
      /dealer|^north$/i.test(String(req.focusSeatOrId ?? '').trim());
    if (req.gameId === 'blackjack' && req.forcePreemptProtected && !isBlackjackDealerSeat) {
      return this.requestControlRoomBeat(
        {
          kind: 'overhead_felt',
          gameId: 'blackjack',
          actorSeatId: req.focusSeatOrId,
          actorCompass: req.seatCompass,
          forcePreemptProtected: true,
        },
        nowMs,
      );
    }

    const profile = getGameBroadcastProfile(req.gameId);
    const tcNow = this.tableCam.getSnapshot();
    const isPortraitVp =
      tcNow.orientation === 'portrait' || (tcNow.viewportWidth > 0 && tcNow.viewportWidth < 760);
    // [Lead DEFECT-LIVE-1802-A] In Portrait/4P Blackjack, side tablemates sit off-frame — NEVER pan off Dealer + Table
    // onto an empty side carpet/wall when a non-Dealer tablemate acts! Only Dealer (`north` / `'dealer'`) may be focused.
    if (
      req.gameId === 'blackjack' &&
      !req.forcePreemptProtected &&
      req.seatCompass !== 'north' &&
      req.focusSeatOrId !== 'dealer'
    ) {
      return {
        accepted: false,
        reason: 'calm_hold_preserved',
        tier: this.camera.tier,
        cutawayKind: this.camera.cutawayKind,
        directorOwned: this.camera.directorOwned,
        shotRequest: null,
        leanDeg: 0,
        cooldownRemainingMs: 0,
      };
    }

    // [Stage 3.1 #3 WORST — Kill 89% Overhead Monotony on Portrait 6-Max Poker]:
    // On Landscape/Desktop 6-Max Poker (`!isPortraitVp`), all 5 rivals + felt stay cleanly framed (`04b` horseshoe);
    // on Portrait (`isPortraitVp`), EVERY acting seat (including West/East `west_near`/`east_near`) gets crisp
    // Straight-On `0°` Close-Ups so Portrait Poker feels like televised WSOP instead of an overhead drone!
    if (
      req.gameId === 'poker_holdem' &&
      !req.forcePreemptProtected &&
      !this.stareDown?.active &&
      !isPortraitVp
    ) {
      return {
        accepted: false,
        reason: 'calm_hold_preserved',
        tier: this.camera.tier,
        cutawayKind: this.camera.cutawayKind,
        directorOwned: this.camera.directorOwned,
        shotRequest: null,
        leanDeg: 0,
        cooldownRemainingMs: 0,
      };
    }
    // [Anti-Whiplash Cadence Lock] Never whip the camera back-and-forth between different seats on routine
    // non-dramatic plays within 900ms — preserve a calm readable hold instead of ping-pong cuts
    // (still allows fresh-trick `isThinkingFocus` cuts up from felt/overhead so the next leader's head is never chopped!).
    if (
      !req.isDramatic &&
      !req.isThinkingFocus &&
      !req.forcePreemptProtected &&
      !this.stareDown?.active &&
      this.lastPortraitFocusSeatId &&
      this.lastPortraitFocusSeatId !== req.focusSeatOrId &&
      nowMs - this.lastPortraitCutAtMs < 900
    ) {
      return {
        accepted: false,
        reason: 'calm_hold_preserved',
        tier: this.camera.tier,
        cutawayKind: this.camera.cutawayKind,
        directorOwned: this.camera.directorOwned,
        shotRequest: null,
        leanDeg: 0,
        cooldownRemainingMs: Math.max(0, 900 - (nowMs - this.lastPortraitCutAtMs)),
      };
    }

    // Routine quick folds/checks/calls: NEVER sling the camera across the room!
    // Stay rock-steady on Cam 1 Dead-Level Master Table (or use anchored Seated Head-Turn POV if requested).
    if (req.isRoutineAction && !req.isDramatic && !this.stareDown?.active) {
      if (req.useSeatedHeadTurn) {
        return this.requestSeatedHeadTurnGlance(
          {
            focusSeatOrId: req.focusSeatOrId,
            seatCompass: req.seatCompass,
            holdMs: Math.max(1000, req.holdMs ?? 1200),
            blendMs: 280,
          },
          nowMs,
        );
      }
      return {
        accepted: false,
        reason: 'calm_hold_preserved',
        tier: this.camera.tier,
        cutawayKind: this.camera.cutawayKind,
        directorOwned: this.camera.directorOwned,
        shotRequest: null,
        leanDeg: 0,
        cooldownRemainingMs: 0,
      };
    }

    // Crisp TV Control-Room Cut (`0ms`) onto locked straight-on `0°` Seat Iso Cam (`rival_pan_iso`)
    // instead of swinging a crane across the room (`520ms` pan)! Honors explicit positive `req.blendMs` (e.g. Stare-Down 480ms).
    const desiredBlend =
      typeof req.blendMs === 'number' && Number.isFinite(req.blendMs) && req.blendMs > 0
        ? Math.round(clamp(req.blendMs, 0, 720))
        : TV_PROGRAM_BUS_HARD_CUT_MS;
    const isPokerRoutine = req.gameId === 'poker_holdem' && !req.isDramatic;
    const desiredHold =
      req.holdMs ??
      (isPokerRoutine
        ? Math.max(1450, Math.min(1850, profile.rivalCloseUpHoldMs))
        : Math.max(TV_RIVAL_PAN_MIN_HOLD_MS, profile.rivalCloseUpHoldMs, Math.min(2400, (req.thinkMs ?? 920) + 850)));

    return this.requestPortraitRivalFocus(
      {
        focusSeatOrId: req.focusSeatOrId,
        seatCompass: req.seatCompass,
        isDramatic: req.isDramatic,
        isChainedTransition: req.isChainedTransition,
        forcePreemptProtected: req.forcePreemptProtected,
        blendMs: desiredBlend,
        holdMs: desiredHold,
        ...(req.fov !== undefined ? { fov: req.fov } : {}),
      },
      nowMs,
    );
  }

  /**
   * Low-Angle Macro Card-Showdown Camera (`requestMacroCardShowcase`):
   * Always drives Graphics' calibrated low-angle `macro_felt` optics (~26.7-29.3 deg pitch,
   * `fov 34-36 deg`) so War clashes/ties/spoils, Old Maid Pairs, Go Fish Books/Pond swoops,
   * Hearts Q♠/Breaks/Trick reads, Gin Melds/Knocks, Wild-8 slams, and Rival-to-Felt landing
   * tracks make the cards the unmistakable star of the screen!
   */
  public requestMacroCardShowcase(
    req: {
      reason: MacroShowcaseReason;
      gameId?: GameId;
      durationMs?: number;
      blendMs?: number;
      fov?: number;
      focusSeatOrId?: string;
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

    // Producer Live-Playtest Classic War Zero-Whiplash Fix:
    // Routine 1-card War flips (`war_duel_flip`) perform ZERO camera dive!
    if (req.reason === 'war_duel_flip') {
      return {
        accepted: false,
        reason: 'routine_war_flip_suppressed',
        tier: 0,
        cutawayKind: null,
        directorOwned: false,
        shotRequest: null,
        leanDeg: 0,
        cooldownRemainingMs: this.getTier2CooldownRemainingMs(nowMs),
      };
    }
    if (this.activeViewMode === 'head_turn_pov') {
      return this.requestHeadTurnPovGlance('felt_center', nowMs, {
        focusSeatOrId: req.focusSeatOrId ?? null,
      });
    }

    // Producer Showrunner TRUE 3D SPLIT-SCREEN strictly on Classic War Tie Stakes / Champion Flips!
    // [Gameplay b01840e6 Live Catch]: NEVER allow `war_tie_stakes` to fire `"WAR CLASH"` inside Casino Blackjack or other games!
    if (
      (req.reason === 'war_tie_stakes' || req.reason === 'war_champion_flip') &&
      (!req.gameId || req.gameId === 'classic_war')
    ) {
      return this.requestSplitScreenDuel(
        {
          gameId: req.gameId ?? 'classic_war',
          reason: 'war_tie_duel',
          splitMode: 'rival_vs_felt',
          focusSeatOrId: req.focusSeatOrId ?? 'north',
          activeRivalCount: 1,
          priority: 'P0',
          durationMs: Math.max(TV_SPLIT_SCREEN_HOLD_MS, req.durationMs ?? TV_SPLIT_SCREEN_HOLD_MS),
          forcePreemptProtected: true,
        },
        nowMs,
      );
    }

    if (req.reason === 'poker_allin_runout' || req.reason === 'poker_river_sweat') {
      return this.requestSplitScreenDuel(
        {
          gameId: req.gameId ?? 'poker_holdem',
          reason: req.reason === 'poker_river_sweat' ? 'poker_river_sweat' : 'poker_hero_allin_runout',
          splitMode: 'rival_vs_felt',
          focusSeatOrId: req.focusSeatOrId ?? 'north',
          activeRivalCount: 1,
          priority: 'P0',
          durationMs: Math.max(2550, req.durationMs ?? 2650),
          forcePreemptProtected: true,
        },
        nowMs,
      );
    }

    if (req.reason === 'blackjack_dealer_peek_suspense') {
      // [BUG-P2-CLIP-05] NEVER slam into an extreme closeup clipping Hector's ears mid-deal!
      // Frame the Blackjack felt cleanly on Cam B (`overhead_felt_action`, `<= 950ms`, `gazePivotOnly: true`)
      // so shoe-to-felt cards + Dealer's 10/Ace upcard stay 100% legible without hiding Hero's hand.
      const peekHoldMs = Math.min(950, Math.max(650, req.durationMs ?? 900));
      const shotRequest: BroadcastDirectorShotRequest = {
        preset: 'overhead_felt_action',
        focusSeatOrId: req.focusSeatOrId ?? 'dealer',
        yawOffsetRad: 0,
        gazePivotOnly: true,
        cameraLanguage: 'tv_control_room_cut',
        shallowDofBokeh: false,
        bokehStrength01: 0,
        blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
        holdMs: peekHoldMs,
      };
      this.activeSplitScreen = null;
      this.camera = {
        ...this.camera,
        tier: 1,
        cutawayKind: 'overhead_felt_action',
        directorOwned: true,
        focusSeatOrId: req.focusSeatOrId ?? 'dealer',
        leanDeg: 0,
        activeUntilMs: nowMs + peekHoldMs,
        shotRequest,
      };
      this.accumulateCameraBudget(nowMs);
      return {
        accepted: true,
        reason: 'applied',
        tier: 1,
        cutawayKind: 'overhead_felt_action',
        directorOwned: true,
        shotRequest,
        leanDeg: 0,
        cooldownRemainingMs: 0,
      };
    }

    // Automatic Overhead Set / Pair / Book / Meld / War Spoils / Hearts Trick / Poker Community Streets / Blackjack Reveals:
    if (
      req.reason === 'old_maid_pair' ||
      req.reason === 'go_fish_book' ||
      req.reason === 'gin_meld_or_knock' ||
      req.reason === 'war_spoils_reveal' ||
      req.reason === 'hearts_penalty_trick' ||
      req.reason === 'poker_flop_reveal' ||
      req.reason === 'poker_turn_reveal' ||
      req.reason === 'poker_river_reveal' ||
      req.reason === 'poker_split_pot' ||
      req.reason === 'blackjack_double_down' ||
      req.reason === 'blackjack_split_spotlight' ||
      req.reason === 'blackjack_dealer_runout' ||
      req.reason === 'blackjack_natural_21' ||
      req.reason === 'blackjack_dealer_bust'
    ) {
      return this.requestTableShowcaseOverhead(
        {
          reason: req.reason,
          gameId: req.gameId,
          durationMs: req.durationMs,
          focusSeatOrId: req.focusSeatOrId,
        },
        nowMs,
      );
    }

    // Deduplicate fighting Q♠ / Hearts Broken back-to-back camera calls inside 600ms
    if (
      (req.reason === 'hearts_qspade' || req.reason === 'hearts_broken') &&
      this.lastMicroWinReason === req.reason &&
      nowMs - this.lastMicroWinAtMs < 600 &&
      this.camera.directorOwned &&
      this.camera.shotRequest
    ) {
      return {
        accepted: true,
        reason: 'applied',
        tier: this.camera.tier,
        cutawayKind: this.camera.cutawayKind,
        directorOwned: true,
        shotRequest: { ...this.camera.shotRequest },
        leanDeg: 0,
        cooldownRemainingMs: this.getTier2CooldownRemainingMs(nowMs),
      };
    }

    const profile = getGameBroadcastProfile(req.gameId);
    const isRoutineTrack = req.reason === 'rival_card_track';
    const isLightTrack = isRoutineTrack || req.reason === 'go_fish_pond';
    const isWarRoyalOrNearMiss =
      req.reason === 'war_royal_clash' || req.reason === 'war_near_miss';
    const isUltraTightClimax =
      req.reason === 'hearts_qspade' || req.reason === 'hearts_moon_threat';
    const defaultHold = isWarRoyalOrNearMiss
      ? req.reason === 'war_royal_clash'
        ? 1650
        : 1350
      : isLightTrack
        ? profile.feltTrackHoldMs
        : req.reason === 'hearts_trick_read'
          ? 1200
          : Math.max(1550, profile.macroShowcaseHoldMs);
    const minHold = isLightTrack ? 520 : req.reason === 'hearts_trick_read' ? 960 : 1200;
    const maxHold = isLightTrack ? 1100 : 2400;
    const holdMs = Math.round(
      clamp((req.durationMs ?? defaultHold) * PACE_PRESET_MULTIPLIERS[this.prefs.pacePreset], minHold, maxHold),
    );
    // Crisp TV Program Bus hard cut (`0ms`) onto felt/board camera (zero nervous crab-walk swoops!)
    const blendMs = isLightTrack ? 260 : TV_PROGRAM_BUS_HARD_CUT_MS;
    const isPortraitViewport =
      tc.orientation === 'portrait' || (tc.viewportWidth > 0 && tc.viewportWidth < 760);
    const resolvedFov = isWarRoyalOrNearMiss
      ? Math.round(
          clamp(
            typeof req.fov === 'number' && Number.isFinite(req.fov)
              ? req.fov
              : isPortraitViewport
                ? 44
                : 39,
            isPortraitViewport ? 43 : 36,
            48,
          ),
        )
      : typeof req.fov === 'number' && Number.isFinite(req.fov)
        ? clamp(req.fov, 32, 48)
        : isUltraTightClimax
          ? 34
          : isRoutineTrack
            ? 42
            : isLightTrack
              ? 38
              : undefined;
    const resolvedPreset: DirectorShotRequest['preset'] =
      req.reason === 'hearts_trick_read'
        ? this.activeViewMode === 'tv_broadcast'
          ? ('card_laydown_overhead' as DirectorShotPreset)
          : 'overhead_set_showcase'
        : isRoutineTrack || isWarRoyalOrNearMiss
          ? 'table_focus'
          : 'macro_felt';
    const cutawayKind: BroadcastCutawayKind =
      resolvedPreset === 'overhead_set_showcase'
        ? 'overhead_set_showcase'
        : resolvedPreset === ('card_laydown_overhead' as DirectorShotPreset)
          ? 'card_laydown_overhead'
          : 'macro_felt';

    const shotRequest: BroadcastDirectorShotRequest = {
      preset: resolvedPreset,
      ...(req.focusSeatOrId ? { focusSeatOrId: req.focusSeatOrId } : {}),
      ...(resolvedFov !== undefined ? { fov: resolvedFov } : {}),
      blendMs,
      holdMs,
    };

    this.activeSplitScreen = null;
    this.lastPortraitFocusSeatId = null;
    if (!isLightTrack) {
      this.protectedShotUntilMs = Math.max(this.protectedShotUntilMs, nowMs + holdMs);
      if (req.reason !== 'hearts_trick_read') {
        this.protectedMicroWinUntilMs = Math.max(this.protectedMicroWinUntilMs, nowMs + holdMs);
      }
      this.lastMicroWinReason = req.reason;
      this.lastMicroWinAtMs = nowMs;
    }
    this.recordContinuityCut(cutawayKind, blendMs, nowMs);
    this.camera = {
      ...this.camera,
      tier: 2,
      cutawayKind,
      directorOwned: true,
      focusSeatOrId: req.focusSeatOrId ?? null,
      leanDeg: 0,
      activeUntilMs: nowMs + holdMs,
      shotRequest,
    };

    return {
      accepted: true,
      reason: 'applied',
      tier: 2,
      cutawayKind,
      directorOwned: true,
      shotRequest,
      leanDeg: 0,
      cooldownRemainingMs: this.getTier2CooldownRemainingMs(nowMs),
    };
  }

  // -------------------------------------------------------------------------
  // Multi-Angle TV Broadcast Choreography Across All 6 Games:
  //   1. `requestTableShowcaseOverhead` — Automatic above-table crane on big card events!
  //   2. `requestRailAngleShot`         — Rotating diagonal 3/4 `rail_left` / `rail_right` angles!
  //   3. `requestCrossTableTwoShot`     — 3P/4P cross-table social two-shot during banter/asks!
  //   4. `requestClassicSeatedView`     — Calm rock-steady Classic Seated player view!
  // -------------------------------------------------------------------------

  public requestTableShowcaseOverhead(
    req: {
      reason: MacroShowcaseReason;
      gameId?: GameId;
      durationMs?: number;
      blendMs?: number;
      focusSeatOrId?: string;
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

    const isWarSpoils = req.reason === 'war_spoils_reveal';
    if (this.activeViewMode === 'head_turn_pov') {
      return this.requestHeadTurnPovGlance('felt_center', nowMs, {
        focusSeatOrId: req.focusSeatOrId ?? null,
      });
    }
    const isCasinoQuickOverhead =
      req.reason === 'poker_flop_reveal' ||
      req.reason === 'poker_turn_reveal' ||
      req.reason === 'poker_river_reveal' ||
      req.reason === 'poker_split_pot' ||
      req.reason === 'poker_showdown_felt' ||
      req.reason === 'poker_rabbit_hunt' ||
      req.reason === 'blackjack_double_down' ||
      req.reason === 'blackjack_split_spotlight' ||
      req.reason === 'blackjack_dealer_runout' ||
      req.reason === 'blackjack_natural_21' ||
      req.reason === 'blackjack_dealer_bust';
    const isSnappyRoutinePokerStreet =
      (req.reason === 'poker_flop_reveal' ||
        req.reason === 'poker_turn_reveal' ||
        req.reason === 'poker_river_reveal') &&
      (req.durationMs === undefined || req.durationMs < 1550);
    const defaultOverheadMs = isWarSpoils
      ? 2400
      : req.reason === 'poker_showdown_felt'
        ? 1650
        : req.reason === 'poker_rabbit_hunt'
          ? 1850
          : req.reason === 'poker_flop_reveal'
            ? 1520
            : req.reason === 'poker_turn_reveal'
              ? 1360
              : req.reason === 'poker_river_reveal'
                ? 1580
                : req.reason === 'blackjack_double_down' || req.reason === 'blackjack_split_spotlight'
                  ? 1680
                  : req.reason === 'blackjack_natural_21'
                    ? 1780
                    : req.reason === 'blackjack_dealer_runout'
                      ? 1850
                      : 1950;
    const minOverheadMs =
      req.reason === 'poker_showdown_felt'
        ? 1450
        : isSnappyRoutinePokerStreet
          ? 1260
          : isCasinoQuickOverhead
            ? 1400
            : TV_OVERHEAD_SET_MIN_HOLD_MS;
    const rawHold = clamp(
      req.durationMs ?? defaultOverheadMs,
      minOverheadMs,
      isWarSpoils ? 2600 : 2550,
    );
    const holdMs = Math.round(
      clamp(
        rawHold * PACE_PRESET_MULTIPLIERS[this.prefs.pacePreset],
        isWarSpoils ? 1650 : req.reason === 'poker_showdown_felt' ? 1400 : isSnappyRoutinePokerStreet ? 920 : 1200,
        3200,
      ),
    );
    // Crisp TV Program Bus hard cut (`0ms`) directly to steep Overhead Set/Pair/Book/Meld/War Showcase!
    // [Producer 5:39 PM Zero-Side-View 0° Broadcast Law]: Emit clean Stage 5 `card_laydown_overhead` in `tv_broadcast`!
    const blendMs = TV_PROGRAM_BUS_HARD_CUT_MS;
    const isTvShowcase = this.activeViewMode === 'tv_broadcast';
    const resolvedShowcasePreset: DirectorShotPreset = isTvShowcase
      ? ('card_laydown_overhead' as DirectorShotPreset)
      : 'overhead_set_showcase';
    const resolvedShowcaseKind: BroadcastCutawayKind = isTvShowcase
      ? 'card_laydown_overhead'
      : 'overhead_set_showcase';
    const shotRequest: BroadcastDirectorShotRequest = {
      preset: resolvedShowcasePreset,
      ...(isTvShowcase ? { stage5Preset: 'card_laydown_overhead' as const, steepTableOnlyOverhead: true } : {}),
      ...(req.focusSeatOrId ? { focusSeatOrId: req.focusSeatOrId } : {}),
      yawOffsetRad: 0,
      cameraLanguage: 'tv_control_room_cut',
      shallowDofBokeh: false,
      bokehStrength01: 0,
      blendMs,
      holdMs,
    };

    this.activeSplitScreen = null;
    this.lastPortraitFocusSeatId = null;
    this.protectedShotUntilMs = Math.max(this.protectedShotUntilMs, nowMs + holdMs);
    this.protectedMicroWinUntilMs = Math.max(this.protectedMicroWinUntilMs, nowMs + holdMs);
    this.lastMicroWinReason = req.reason;
    this.lastMicroWinAtMs = nowMs;
    this.recordContinuityCut(resolvedShowcaseKind, blendMs, nowMs);
    this.camera = {
      ...this.camera,
      tier: 2,
      cutawayKind: resolvedShowcaseKind,
      directorOwned: true,
      focusSeatOrId: req.focusSeatOrId ?? null,
      leanDeg: 0,
      activeUntilMs: nowMs + holdMs,
      shotRequest,
    };

    return {
      accepted: true,
      reason: 'applied',
      tier: 2,
      cutawayKind: 'overhead_set_showcase',
      directorOwned: true,
      shotRequest,
      leanDeg: 0,
      cooldownRemainingMs: this.getTier2CooldownRemainingMs(nowMs),
    };
  }

  public requestRailAngleShot(
    req: {
      side?: 'left' | 'right' | 'auto';
      focusSeatOrId?: string;
      seatCompass?: BroadcastSeatCompass;
      gameId?: GameId;
      rivalCount?: number;
      holdMs?: number;
      blendMs?: number;
      forcePreemptProtected?: boolean;
    },
    nowMs: number,
  ): BroadcastCameraDecision {
    this.getCameraState(nowMs);
    if (this.activeViewMode === 'head_turn_pov') {
      const target: HeadTurnPovTargetKind =
        req.seatCompass && req.seatCompass !== 'south' ? req.seatCompass : 'north';
      return this.requestHeadTurnPovGlance(target, nowMs, {
        focusSeatOrId: req.focusSeatOrId ?? null,
      });
    }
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
    const microRemMs = this.getRemainingMicroWinLockMs(nowMs);
    if (!req.forcePreemptProtected && microRemMs > 0) {
      this.continuityBlockedAborts += 1;
      return {
        accepted: false,
        reason: 'protected_showcase_active',
        tier: this.camera.tier,
        cutawayKind: this.camera.cutawayKind,
        directorOwned: this.camera.directorOwned,
        shotRequest: null,
        leanDeg: this.camera.leanDeg,
        cooldownRemainingMs: microRemMs,
      };
    }

    const isPortraitVp =
      tc.orientation === 'portrait' || (tc.viewportWidth > 0 && tc.viewportWidth < 760);
    if (
      (req.gameId === 'poker_holdem' && !isPortraitVp && !req.forcePreemptProtected) ||
      (req.gameId === 'blackjack' && !req.forcePreemptProtected && req.seatCompass !== 'north' && req.focusSeatOrId !== 'dealer')
    ) {
      return {
        accepted: false,
        reason: 'calm_hold_preserved',
        tier: this.camera.tier,
        cutawayKind: this.camera.cutawayKind,
        directorOwned: this.camera.directorOwned,
        shotRequest: null,
        leanDeg: 0,
        cooldownRemainingMs: 0,
      };
    }

    const isTwoPlayerDuel =
      req.gameId === 'classic_war' ||
      req.gameId === 'gin_rummy' ||
      (typeof req.rivalCount === 'number' && req.rivalCount <= 1);
    // [Producer 5:39 PM Zero-Side-View 0° Broadcast Law]:
    // Ban oblique `side_duel_angle` & `rival_pan_iso` in `tv_broadcast` — cut straight-on `0°` (`iso_actor_0deg`)!
    const resolvedKind: BroadcastCutawayKind =
      this.activeViewMode === 'tv_broadcast'
        ? 'iso_actor_0deg'
        : isTwoPlayerDuel
          ? 'side_duel_angle'
          : 'rival_pan_iso';
    const rawBlendMs =
      typeof req.blendMs === 'number' && Number.isFinite(req.blendMs) && req.blendMs > 0
        ? Math.round(clamp(req.blendMs, 0, 680))
        : TV_PROGRAM_BUS_HARD_CUT_MS;
    const blendMs = this.applyAntiWhiplashBlend(resolvedKind, rawBlendMs, nowMs);
    const holdMs = Math.round(
      clamp(req.holdMs ?? (isTwoPlayerDuel ? 2200 : 1850), TV_RIVAL_PAN_MIN_HOLD_MS, 3200) *
        PACE_PRESET_MULTIPLIERS[this.prefs.pacePreset],
    );
    // Producer North Star `04b` Dead-Level Law: ZERO crooked ±0.12 rad diagonal rail yaw!
    const shotRequest: BroadcastDirectorShotRequest = {
      preset: resolvedKind,
      ...(req.focusSeatOrId ? { focusSeatOrId: req.focusSeatOrId } : {}),
      yawOffsetRad: 0,
      cameraLanguage: 'tv_control_room_cut',
      shallowDofBokeh: false,
      bokehStrength01: 0,
      blendMs,
      holdMs,
    };

    this.activeSplitScreen = null;
    this.turnsSinceLastRail = 0;
    this.lastPortraitCutAtMs = nowMs;
    this.lastPortraitFocusSeatId = req.focusSeatOrId ?? null;
    this.camera = {
      ...this.camera,
      tier: 1,
      cutawayKind: resolvedKind,
      directorOwned: true,
      focusSeatOrId: req.focusSeatOrId ?? null,
      leanDeg: 0,
      activeUntilMs: nowMs + holdMs,
      shotRequest,
    };

    return {
      accepted: true,
      reason: 'applied',
      tier: 1,
      cutawayKind: resolvedKind,
      directorOwned: true,
      shotRequest,
      leanDeg: 0,
      cooldownRemainingMs: this.getTier2CooldownRemainingMs(nowMs),
    };
  }

  public requestCrossTableTwoShot(
    req: {
      focusSeatOrId?: string;
      secondaryFocusSeatOrId?: string;
      seatCompass?: BroadcastSeatCompass;
      gameId?: GameId;
      holdMs?: number;
      blendMs?: number;
      forcePreemptProtected?: boolean;
    },
    nowMs: number,
  ): BroadcastCameraDecision {
    this.getCameraState(nowMs);
    if (this.activeViewMode === 'head_turn_pov') {
      const target: HeadTurnPovTargetKind =
        req.seatCompass && req.seatCompass !== 'south' ? req.seatCompass : 'north';
      return this.requestHeadTurnPovGlance(target, nowMs, {
        focusSeatOrId: req.focusSeatOrId ?? null,
      });
    }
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
    const microRemMs = this.getRemainingMicroWinLockMs(nowMs);
    if (!req.forcePreemptProtected && microRemMs > 0) {
      this.continuityBlockedAborts += 1;
      return {
        accepted: false,
        reason: 'protected_showcase_active',
        tier: this.camera.tier,
        cutawayKind: this.camera.cutawayKind,
        directorOwned: this.camera.directorOwned,
        shotRequest: null,
        leanDeg: this.camera.leanDeg,
        cooldownRemainingMs: microRemMs,
      };
    }

    const isPortraitVp =
      tc.orientation === 'portrait' || (tc.viewportWidth > 0 && tc.viewportWidth < 760);
    if (
      (req.gameId === 'poker_holdem' && !isPortraitVp && !req.forcePreemptProtected) ||
      (req.gameId === 'blackjack' && !req.forcePreemptProtected && req.seatCompass !== 'north' && req.focusSeatOrId !== 'dealer')
    ) {
      return {
        accepted: false,
        reason: 'calm_hold_preserved',
        tier: this.camera.tier,
        cutawayKind: this.camera.cutawayKind,
        directorOwned: this.camera.directorOwned,
        shotRequest: null,
        leanDeg: 0,
        cooldownRemainingMs: 0,
      };
    }

    // When two distinct non-human rivals interact cross-table (Go Fish Ask->Respond OR Spectating Hearts/Poker face-off)
    // and split-screen cooldown is open, elevate cleanly into true WSOP `rival_vs_rival` 0° Split-Screen!
    if (
      (this.heroParticipationState !== 'active' || req.gameId === 'go_fish') &&
      isDistinctNonHumanRivalId(req.focusSeatOrId) &&
      isDistinctNonHumanRivalId(req.secondaryFocusSeatOrId) &&
      req.focusSeatOrId!.trim().toLowerCase() !== req.secondaryFocusSeatOrId!.trim().toLowerCase() &&
      this.getSplitScreenCooldownRemainingMs(nowMs) === 0
    ) {
      return this.requestSplitScreenDuel(
        {
          gameId: req.gameId,
          reason: 'rival_vs_rival_ask',
          splitMode: 'rival_vs_rival',
          focusSeatOrId: req.focusSeatOrId,
          secondaryFocusSeatOrId: req.secondaryFocusSeatOrId,
          priority: 'P1',
          durationMs: Math.max(2200, req.holdMs ?? 2400),
          forcePreemptProtected: req.forcePreemptProtected,
        },
        nowMs,
      );
    }

    // [Producer 5:39 PM Zero-Side-View 0° Broadcast Law — 0% Wide/Oblique in `tv_broadcast`]:
    // Ban `master_establishing` unconditionally in `tv_broadcast` across BOTH 2P and 3P–6P tables!
    if (this.activeViewMode === 'tv_broadcast') {
      const useOverheadWall =
        this.lastKnownActiveRivalCount >= 2 || req.gameId === 'poker_holdem';
      const resolvedFocus = req.focusSeatOrId ?? req.seatCompass ?? 'north';
      const zeroDegShot: BroadcastDirectorShotRequest = useOverheadWall
        ? {
            preset: 'overhead_felt_action',
            yawOffsetRad: 0,
            cameraLanguage: 'tv_control_room_cut',
            steepTableOnlyOverhead: true,
            shallowDofBokeh: false,
            bokehStrength01: 0,
            blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
            holdMs: 0,
          }
        : {
            preset: 'iso_actor_0deg',
            focusSeatOrId: resolvedFocus,
            yawOffsetRad: 0,
            cameraLanguage: 'tv_control_room_cut',
            shallowDofBokeh: false,
            bokehStrength01: 0,
            blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
            holdMs: 0,
          };
      this.activeSplitScreen = null;
      this.camera = {
        ...this.camera,
        tier: 1,
        cutawayKind: useOverheadWall ? 'overhead_felt_action' : 'iso_actor_0deg',
        directorOwned: true,
        focusSeatOrId: useOverheadWall ? null : resolvedFocus,
        leanDeg: 0,
        activeUntilMs: 0,
        shotRequest: zeroDegShot,
      };
      if (useOverheadWall) {
        const targetGameId = req.gameId ?? this.lastKnownGameId;
        if (targetGameId && targetGameId !== 'go_fish' && targetGameId !== 'blackjack') {
          if (this.shouldUseSinglePipOverStudioWall(targetGameId, this.lastKnownActiveRivalCount)) {
            this.dualMonitors = null;
            this.mountStyleAwareSingleCornerPip(targetGameId, this.lastKnownActiveRivalCount, req.focusSeatOrId);
          } else {
            const mounted = this.activateStudioMonitorsForMatch(
              { gameId: targetGameId, emitLowerThird: false },
              nowMs,
            );
            if (mounted) this.pipFeed = null;
          }
        }
      } else {
        this.dualMonitors = null;
        this.pipFeed = null;
      }
      this.accumulateCameraBudget(nowMs);
      return {
        accepted: true,
        reason: 'applied',
        tier: 1,
        cutawayKind: useOverheadWall ? 'overhead_felt_action' : 'iso_actor_0deg',
        directorOwned: true,
        shotRequest: zeroDegShot,
        leanDeg: 0,
        cooldownRemainingMs: this.getTier2CooldownRemainingMs(nowMs),
      };
    }

    const rawBlendMs =
      typeof req.blendMs === 'number' && Number.isFinite(req.blendMs) && req.blendMs > 0
        ? Math.round(clamp(req.blendMs, 0, 680))
        : TV_PROGRAM_BUS_HARD_CUT_MS;
    const blendMs = this.applyAntiWhiplashBlend('master_establishing', rawBlendMs, nowMs);
    const holdMs = Math.round(
      clamp(req.holdMs ?? TV_CALM_SHOT_HOLD_MS, 1600, 3200) * PACE_PRESET_MULTIPLIERS[this.prefs.pacePreset],
    );
    const focus = req.focusSeatOrId ?? req.seatCompass ?? 'north';
    const shotRequest: BroadcastDirectorShotRequest = {
      preset: 'master_establishing',
      focusSeatOrId: focus,
      yawOffsetRad: 0,
      cameraLanguage: 'tv_control_room_cut',
      blendMs,
      holdMs,
    };

    this.activeSplitScreen = null;
    this.lastPortraitCutAtMs = nowMs;
    this.lastPortraitFocusSeatId = focus;
    this.camera = {
      ...this.camera,
      tier: 2,
      cutawayKind: 'master_establishing',
      directorOwned: true,
      focusSeatOrId: focus,
      leanDeg: 0,
      activeUntilMs: nowMs + holdMs,
      shotRequest,
    };

    return {
      accepted: true,
      reason: 'applied',
      tier: 2,
      cutawayKind: 'master_establishing',
      directorOwned: true,
      shotRequest,
      leanDeg: 0,
      cooldownRemainingMs: this.getTier2CooldownRemainingMs(nowMs),
    };
  }

  /**
   * Event-Motivated 6-Show Broadcast Angle Planner (Kills Blind `turn % 2` Modulo Pendulum!):
   * - Respects each game's unique television show grammar (`GAME_BROADCAST_PROFILES`).
   * - Prevents back-to-back opposing `rail_left -> rail_right` whiplash across consecutive turns.
   * - Keeps `old_maid` intimate (`eyes_over_cards`), `go_fish` social (`cross_table_cam`),
   *   `gin_rummy` calm & unhurried, `hearts` trick-motivated, and `crazy_eights` punchy on suit flips.
   */
  public selectMotivatedTurnAngle(
    ctx?: BroadcastTurnContext,
  ): 'eyes_over_cards' | 'rail_left' | 'rail_right' | 'cross_table_cam' {
    this.tvRivalTurnCounter += 1;
    this.turnsSinceLastRail += 1;

    const gameId = ctx?.gameId;
    const prevWasRail = this.lastShotKind === 'rail_left' || this.lastShotKind === 'rail_right';

    if (ctx?.hasCrossTableSocial) {
      return 'cross_table_cam';
    }
    if (ctx?.isDramatic || this.momentum.oneCardDanger || this.momentum.moonStalking) {
      return 'eyes_over_cards';
    }

    // Per-game motivated TV director grammar (zero generic modulo toggling!)
    if (gameId === 'old_maid') {
      // Noir psychological thriller: stay intimate on the active rival, never pendulum-swing rails!
      return 'eyes_over_cards';
    }
    if (gameId === 'go_fish') {
      if ((ctx?.rivalCount ?? 0) >= 2 && this.tvRivalTurnCounter % 2 === 1) {
        return 'cross_table_cam';
      }
      return 'eyes_over_cards';
    }
    if (gameId === 'classic_war') {
      // Ringside boxing duel stays rock-steady centered on the active rival
      return 'eyes_over_cards';
    }
    if (gameId === 'gin_rummy') {
      // Calm chess thriller: only vary to a diagonal rail every 4+ turns, never opposing back-to-back!
      if (!prevWasRail && this.turnsSinceLastRail >= 4) {
        return this.pickSafeRailAngle(ctx?.seatCompass);
      }
      return 'eyes_over_cards';
    }
    if (gameId === 'crazy_eights') {
      // Arcade swagger: punch onto a diagonal rail on suit reversals or every 3rd turn
      if (!prevWasRail && (ctx?.isSuitReversal || this.turnsSinceLastRail >= 3)) {
        return this.pickSafeRailAngle(ctx?.seatCompass);
      }
      return 'eyes_over_cards';
    }
    if (gameId === 'hearts') {
      // WSOP Championship: diagonal rail on fresh trick leads or adjacent side-seat sweeps, never opposing rail whiplash
      if (!prevWasRail && (ctx?.isFreshTrickLead || this.turnsSinceLastRail >= 3)) {
        return this.pickSafeRailAngle(ctx?.seatCompass);
      }
      return 'eyes_over_cards';
    }
    if (gameId === 'poker_holdem') {
      // HOLDEM_WSOP 6-Max: calm motivated ISO pan onto acting seat (west_near/west_far/north/east_far/east_near),
      // occasional safe diagonal rail on big raises without opposing whiplash!
      if (!prevWasRail && ctx?.isDramatic && this.turnsSinceLastRail >= 3) {
        return this.pickSafeRailAngle(ctx?.seatCompass);
      }
      return 'eyes_over_cards';
    }
    if (gameId === 'blackjack') {
      // BLACKJACK_VIP: intimate Monte Carlo focus strictly locked on the North House Dealer!
      return 'eyes_over_cards';
    }

    // Legacy fallback when caller omits gameId: still prevents opposing rail whiplash!
    if (prevWasRail) {
      this.continuityOpposingRailPrevented += 1;
      return 'eyes_over_cards';
    }
    if (this.turnsSinceLastRail >= 3) {
      return this.pickSafeRailAngle(ctx?.seatCompass);
    }
    return 'eyes_over_cards';
  }

  private pickSafeRailAngle(seatCompass?: BroadcastSeatCompass): 'rail_left' | 'rail_right' | 'eyes_over_cards' {
    let desired: 'rail_left' | 'rail_right';
    const cardinal = seatCompass ? normalizeToCardinalCompass(seatCompass) : undefined;
    if (cardinal === 'west') {
      desired = 'rail_right';
    } else if (cardinal === 'east') {
      desired = 'rail_left';
    } else {
      desired = this.railSideToggle === 'left' ? 'rail_left' : 'rail_right';
      this.railSideToggle = this.railSideToggle === 'left' ? 'right' : 'left';
    }
    if (
      (this.lastShotKind === 'rail_left' && desired === 'rail_right') ||
      (this.lastShotKind === 'rail_right' && desired === 'rail_left')
    ) {
      this.continuityOpposingRailPrevented += 1;
      return 'eyes_over_cards';
    }
    this.turnsSinceLastRail = 0;
    return desired;
  }

  /**
   * Backward-compatible alias routing directly through the Event-Motivated 6-Show Planner.
   */
  public nextTvBroadcastTurnAngleKind(
    opts?: BroadcastTurnContext,
  ): 'eyes_over_cards' | 'rail_left' | 'rail_right' | 'cross_table_cam' {
    return this.selectMotivatedTurnAngle(opts);
  }

  /**
   * 3P/4P Portrait Target-Lock Camera (`BUG-021` Fix — Go Fish `Sunny <-> Jinx` & Old Maid Donor Lock):
   * - Portrait (`390x844` / `360x660`): rapidly swings onto the player's selected side rival with
   *   Portrait-safe `fov: 45` so 100% of their face, ears & held fan sit cleanly inside the 390px frame!
   * - Wide (`844x390` / Desktop): preserves full ensemble framing with a subtle directional Tier-1 lean.
   * - Strictly respects active protected micro-win showcases (`old_maid_pair` / `go_fish_book`) so a
   *   target-lock NEVER kills a celebration in `<250ms`!
   */
  public requestTargetLockFocus(
    req: {
      focusSeatOrId: string;
      seatCompass: BroadcastSeatCompass;
      gameId?: GameId;
      holdMs?: number;
      blendMs?: number;
      forcePreemptProtected?: boolean;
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
    const cardinalTarget = normalizeToCardinalCompass(req.seatCompass);
    const isWide =
      tc.orientation === 'landscape' ||
      (tc.viewportWidth >= 900 && tc.viewportWidth > tc.viewportHeight);
    const isSideSeat = cardinalTarget === 'west' || cardinalTarget === 'east';
    // [BUG-Q12-02B] In 3P Portrait Go Fish / Old Maid Classic mode (`cameraIntensity === 'steady'`),
    // Dual Monitors are OFF so a dead-ahead `0°` Portrait lens stares at an empty window/pond while
    // West/East rivals sit off-frame. Allow a calm Seated Human Head-Turn (`eyes_over_cards` +
    // `seated_head_turn`) onto West/East side seats while keeping ALL North seats, ALL Landscape/Desktop
    // views, and ALL TV cutaways strictly `steady_mode_suppressed`!
    const isClassicPortraitSideHeadTurn =
      this.prefs.cameraIntensity === 'steady' &&
      !isWide &&
      isSideSeat &&
      (req.gameId === 'go_fish' || req.gameId === 'old_maid');
    if (this.prefs.cameraIntensity === 'steady' && !isClassicPortraitSideHeadTurn) {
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
    const microRemMs = this.getRemainingMicroWinLockMs(nowMs);
    if (this.activeViewMode === 'head_turn_pov') {
      const target: HeadTurnPovTargetKind =
        req.seatCompass && req.seatCompass !== 'south' ? req.seatCompass : 'north';
      return this.requestHeadTurnPovGlance(target, nowMs, {
        focusSeatOrId: req.focusSeatOrId ?? null,
      });
    }
    if (!req.forcePreemptProtected && microRemMs > 0) {
      this.continuityBlockedAborts += 1;
      return {
        accepted: false,
        reason: 'protected_showcase_active',
        tier: this.camera.tier,
        cutawayKind: this.camera.cutawayKind,
        directorOwned: this.camera.directorOwned,
        shotRequest: null,
        leanDeg: this.camera.leanDeg,
        cooldownRemainingMs: microRemMs,
      };
    }
    // [q36_04 Defense-in-Depth] Never let `requestTargetLockFocus` overwrite an active Old Maid Final-2
    // split-screen duel with single-camera `eyes_over_cards` (causing HTML split seam to slice Cleo's nose!).
    if (!req.forcePreemptProtected && this.activeSplitScreen?.active && this.activeSplitScreen.gameId === 'old_maid') {
      return {
        accepted: false,
        reason: 'protected_showcase_active',
        tier: this.camera.tier,
        cutawayKind: this.camera.cutawayKind,
        directorOwned: this.camera.directorOwned,
        shotRequest: null,
        leanDeg: this.camera.leanDeg,
        cooldownRemainingMs: Math.max(0, this.camera.activeUntilMs - nowMs),
      };
    }

    if (isWide) {
      const leanDir: -1 | 0 | 1 =
        cardinalTarget === 'west' ? -1 : cardinalTarget === 'east' ? 1 : 0;
      return this.requestCameraShot(
        {
          tier: 1,
          focusSeatOrId: req.focusSeatOrId,
          seatCompass: req.seatCompass,
          leanDirection: leanDir,
          leanDeg: cardinalTarget === 'north' ? 5 : 7,
          blendMs: clamp(req.blendMs ?? 280, 220, 380),
          holdMs: req.holdMs ?? 1800,
        },
        nowMs,
      );
    }

    // [Stage 7 `BUG-BC-22` — Auditor `[BUG-S7-R2NEW-02]` `v19_oldmaid_pairs_laid.png` Zero-Side-View 0° Law]:
    // In `tv_broadcast`, NEVER cut an Old Maid West/East side donor into oblique 3/4 `eyes_over_cards` (which shows
    // a broken left-chopped table & dangling legs behind Hero's fan)! Frame the pluckable side donor dead-on `0°`
    // via `iso_actor_0deg` (`TableStage.wantMainIsoStudioFront` renders Cleo straight across with clickable fan!).
    const useStraightOnOldMaidTvDonor = Boolean(
      this.activeViewMode === 'tv_broadcast' &&
        !isClassicPortraitSideHeadTurn &&
        req.gameId === 'old_maid' &&
        isSideSeat,
    );
    if (useStraightOnOldMaidTvDonor) {
      if (
        this.camera.cutawayKind === 'iso_actor_0deg' &&
        this.camera.focusSeatOrId === req.focusSeatOrId &&
        this.camera.directorOwned
      ) {
        return {
          accepted: false,
          reason: 'calm_hold_preserved',
          tier: this.camera.tier,
          cutawayKind: 'iso_actor_0deg',
          directorOwned: true,
          shotRequest: null,
          leanDeg: 0,
          cooldownRemainingMs: 0,
        };
      }
      const isoDonorShot: BroadcastDirectorShotRequest = {
        preset: 'iso_actor_0deg',
        focusSeatOrId: req.focusSeatOrId,
        yawOffsetRad: 0,
        cameraLanguage: 'tv_control_room_cut',
        shallowDofBokeh: false,
        bokehStrength01: 0,
        blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
        holdMs: 0,
      };
      this.activeSplitScreen = null;
      this.dualMonitors = null;
      this.pipFeed = null;
      this.lastPortraitCutAtMs = nowMs;
      this.lastPortraitFocusSeatId = req.focusSeatOrId;
      this.camera = {
        ...this.camera,
        tier: 1,
        cutawayKind: 'iso_actor_0deg',
        directorOwned: true,
        focusSeatOrId: req.focusSeatOrId,
        leanDeg: 0,
        activeUntilMs: 0,
        shotRequest: isoDonorShot,
      };
      return {
        accepted: true,
        reason: 'applied',
        tier: 1,
        cutawayKind: 'iso_actor_0deg',
        directorOwned: true,
        shotRequest: isoDonorShot,
        leanDeg: 0,
        cooldownRemainingMs: 0,
      };
    }

    const isOldMaidNorthDonor = req.gameId === 'old_maid' && cardinalTarget === 'north';
    const rawBlendMs = Math.round(clamp(req.blendMs ?? (isClassicPortraitSideHeadTurn ? 260 : 280), 220, 380));
    const blendMs = this.applyAntiWhiplashBlend('eyes_over_cards', rawBlendMs, nowMs);
    const persistentHold = req.holdMs === 0 || isClassicPortraitSideHeadTurn;
    const holdMs = persistentHold
      ? 0
      : Math.round(
          clamp(req.holdMs ?? 2200, 900, 4200) * PACE_PRESET_MULTIPLIERS[this.prefs.pacePreset],
        );
    // Pixel-locked to Graphics (`TableStage.ts` preserveFeltContext Portrait side-seat optics: anchorX * 0.74, fov 46)!
    // Old Maid North donor gets a gentle upward gaze tilt so player's own hand never occludes the donor's pluckable fan!
    const shotRequest: BroadcastDirectorShotRequest = {
      preset: 'eyes_over_cards',
      focusSeatOrId: req.focusSeatOrId,
      cameraLanguage: 'seated_head_turn',
      ...(isSideSeat
        ? {}
        : isOldMaidNorthDonor
          ? { fov: 40, pitchOffsetRad: 0.055 }
          : { fov: 42 }),
      blendMs,
      holdMs,
    };

    this.activeSplitScreen = null;
    this.lastPortraitCutAtMs = nowMs;
    this.lastPortraitFocusSeatId = req.focusSeatOrId;
    this.camera = {
      ...this.camera,
      tier: 2,
      cutawayKind: 'eyes_over_cards',
      directorOwned: true,
      focusSeatOrId: req.focusSeatOrId,
      leanDeg: 0,
      activeUntilMs: persistentHold ? 0 : nowMs + holdMs,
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
   * Canonical Camera View Mode Synchronizer (`BUG-015/016` Fix — Top-Bar `TV -> Classic -> Overhead`):
   * Keeps `cameraIntensity`, `tableCam`, and the authoritative 3D `DirectorShotRequest` 100% locked
   * in sync so cycling top-bar view modes ALWAYS moves the live 3D camera!
   */
  public syncCameraViewMode(
    viewMode: BroadcastCameraViewMode | 'classic',
    nowMs: number,
  ): {
    viewMode: BroadcastCameraViewMode;
    tableCam: TableCamSnapshot;
    shotRequest: BroadcastDirectorShotRequest;
    steadicamEnabled: boolean;
  } {
    const normalizedMode: BroadcastCameraViewMode =
      viewMode === 'classic' ? 'classic_seated' : viewMode;
    this.activeViewMode = normalizedMode;

    if (normalizedMode === 'overhead') {
      this.headTurnPov.setActive(false, nowMs);
      this.activeSplitScreen = null;
      const prev = this.tableCam.getSnapshot();
      const next = this.tableCam.lockForTopViewMode();
      this.syncCameraWithTableCam(prev, next);
      const shotRequest: BroadcastDirectorShotRequest = {
        preset: 'table_cam',
        steepTableOnlyOverhead: true,
        blendMs: 260,
        holdMs: 0,
      };
      this.recordContinuityCut('table_cam', 260, nowMs);
      this.accumulateCameraBudget(nowMs);
      return {
        viewMode: 'overhead',
        tableCam: next,
        shotRequest,
        steadicamEnabled: false,
      };
    }

    const prevTc = this.tableCam.getSnapshot();
    const releasedTc = prevTc.active ? this.tableCam.release() : prevTc;

    if (normalizedMode === 'head_turn_pov') {
      this.activeSplitScreen = null;
      this.pipFeed = null;
      this.dualMonitors = null;
      this.lastGoFishPipFocusKey = '';
      this.isGoFishAwaitingHumanReply = false;
      this.lastGoFishTwoBeatState = null;
      this.protectedShotUntilMs = 0;
      this.protectedMicroWinUntilMs = 0;
      this.syncCameraWithTableCam(prevTc, releasedTc);
      if (this.prefs.cameraIntensity === 'steady') {
        this.prefs.cameraIntensity = 'balanced';
      }
      const pov = this.headTurnPov.setActive(true, nowMs);
      const shotRequest: BroadcastDirectorShotRequest = {
        preset: 'head_turn_pov',
        fixedEyeHeadTurn: true,
        gazePivotOnly: true,
        headYawRad: pov.headYawRad,
        headPitchRad: pov.headPitchRad,
        headRollRad: pov.headRollRad,
        yawOffsetRad: pov.headYawRad,
        pitchOffsetRad: pov.headPitchRad,
        cameraLanguage: 'seated_head_turn',
        headTurnPov: pov,
        shallowDofBokeh: false,
        bokehStrength01: 0,
        blendMs: pov.turnDurationMs,
        holdMs: 0,
      };
      this.camera = {
        ...this.camera,
        tier: 0,
        cutawayKind: 'head_turn_pov',
        directorOwned: false,
        focusSeatOrId: null,
        leanDeg: 0,
        activeUntilMs: 0,
        shotRequest,
      };
      this.recordContinuityCut('head_turn_pov', pov.turnDurationMs, nowMs);
      this.accumulateCameraBudget(nowMs);
      return {
        viewMode: 'head_turn_pov',
        tableCam: releasedTc,
        shotRequest,
        steadicamEnabled: false,
      };
    }

    this.headTurnPov.setActive(false, nowMs);

    if (normalizedMode === 'classic_seated') {
      this.activeSplitScreen = null;
      this.pipFeed = null;
      this.dualMonitors = null;
      this.prefs.cameraIntensity = 'steady';
      this.protectedShotUntilMs = 0;
      this.protectedMicroWinUntilMs = 0;
      this.syncCameraWithTableCam(prevTc, releasedTc);
      const shotRequest: BroadcastDirectorShotRequest = {
        preset: 'classic_seated',
        blendMs: 300,
        holdMs: 0,
      };
      this.camera = {
        ...this.camera,
        tier: 0,
        cutawayKind: 'classic_seated',
        directorOwned: false,
        focusSeatOrId: null,
        leanDeg: 0,
        activeUntilMs: 0,
        shotRequest,
      };
      this.recordContinuityCut('classic_seated', 300, nowMs);
      this.accumulateCameraBudget(nowMs);
      return {
        viewMode: 'classic_seated',
        tableCam: releasedTc,
        shotRequest,
        steadicamEnabled: false,
      };
    }

    if (this.prefs.cameraIntensity === 'steady') {
      this.prefs.cameraIntensity = 'balanced';
    }
    this.activeSplitScreen = null;
    this.syncCameraWithTableCam(prevTc, releasedTc);
    // Full-Remake `95/5` Zero-Flat-Full-Table Default: entering TV Broadcast cuts straight onto crisp Steep
    // Above-Table Overhead (`overhead_felt_action`, `steepTableOnlyOverhead: true`, `blendMs: 0`, `yawOffsetRad: 0`)!
    const shotRequest: BroadcastDirectorShotRequest = {
      preset: 'overhead_felt_action',
      yawOffsetRad: 0,
      cameraLanguage: 'tv_control_room_cut',
      steepTableOnlyOverhead: true,
      shallowDofBokeh: false,
      bokehStrength01: 0,
      blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
      holdMs: 0,
    };
    this.playerAngleTurnsHeld = 1;
    this.lastPlayerAngleChangeAtMs = nowMs;
    this.camera = {
      ...this.camera,
      tier: 1,
      cutawayKind: 'overhead_felt_action',
      directorOwned: true,
      focusSeatOrId: null,
      leanDeg: 0,
      activeUntilMs: 0,
      shotRequest,
    };
    this.recordContinuityCut('overhead_felt_action', TV_PROGRAM_BUS_HARD_CUT_MS, nowMs);
    // [C3 Live Catch `c3_15_poker_4p_tv_recover_d1280.png`]: Returning from Head-Turn POV / Classic into TV Broadcast
    // during any 3P+ multi-rival match MUST immediately restore our 2-Up / 3-Up / 4-Up / 5-Up Studio Monitors!
    if (
      this.lastKnownGameId &&
      this.lastKnownGameId !== 'blackjack' &&
      this.lastKnownGameId !== 'go_fish' &&
      this.countAvailableStudioMonitorRivals(this.lastKnownGameId) >= 2
    ) {
      if (this.shouldUseSinglePipOverStudioWall(this.lastKnownGameId, this.lastKnownActiveRivalCount)) {
        this.dualMonitors = null;
        this.mountStyleAwareSingleCornerPip(this.lastKnownGameId, this.lastKnownActiveRivalCount);
      } else {
        this.activateStudioMonitorsForMatch(
          {
            gameId: this.lastKnownGameId,
            emitLowerThird: false,
          },
          nowMs,
        );
      }
    }
    // [BUG-RM3-12] Returning from POV / Overhead / Classic into TV Broadcast MUST NOT credit non-TV dwell time
    // into `camDWideEstablishMs` — reset active budget bucket cleanly to `cam_b_overhead_felt` at `nowMs`!
    this.budgetActiveCamId = 'cam_b_overhead_felt';
    this.budgetLastSampleAtMs = nowMs;
    this.accumulateCameraBudget(nowMs);
    this.audioBridge?.setCameraPerspectiveMix?.('overhead_felt', {
      seatOrId: null,
      mascotId: null,
      transitionMs: 50,
    });
    return {
      viewMode: 'tv_broadcast',
      tableCam: releasedTc,
      shotRequest,
      steadicamEnabled: true,
    };
  }

  /**
   * Unified 6-Show Micro-Win Choreography Conductor (Sakurai Anticipation -> Hitstop -> Follow-Through
   * + Balatro Streak Escalation + Per-Game Bespoke Camera Preset + Diegetic Optical Lens Pulse):
   * Replaces generic one-size-fits-all `table_showcase_overhead` with bespoke TV-highlight direction
   * across War, Hearts, Old Maid, Go Fish, Gin Rummy & Crazy Eights — with hard protected lockouts!
   */
  public requestMicroWinChoreography(
    req: MicroWinChoreographyRequest,
    nowMs: number,
  ): MicroWinChoreographyResult {
    const profile = getGameBroadcastProfile(req.gameId);
    const tc = this.tableCam.getSnapshot();
    const isPortrait = tc.orientation === 'portrait' || (tc.viewportWidth > 0 && tc.viewportWidth < 760);

    // 1. Update Balatro momentum & compute Escalation Tier (1..4)
    // [R6 P1 #2 Rescue] Never increment Hero's win streak on non-win beats (Double Down, Split, Peek, Runout,
    // Poker streets, Split Pot) or on 4P `dealer_bust` unless an explicit positive win streak was confirmed!
    const isNonWinBeat =
      req.reason === 'blackjack_dealer_peek_suspense' ||
      req.reason === 'blackjack_double_down' ||
      req.reason === 'blackjack_split_spotlight' ||
      req.reason === 'blackjack_dealer_runout' ||
      req.reason === 'poker_flop_reveal' ||
      req.reason === 'poker_turn_reveal' ||
      req.reason === 'poker_river_reveal' ||
      req.reason === 'poker_allin_runout' ||
      req.reason === 'poker_river_sweat' ||
      req.reason === 'poker_reraise_clash' ||
      req.reason === 'poker_split_pot' ||
      req.reason === 'rival_card_track' ||
      req.reason === 'go_fish_pond';
    const isUnverifiedDealerBust =
      req.reason === 'blackjack_dealer_bust' &&
      !(typeof req.streakCount === 'number' && req.streakCount > 0);
    if (req.streakCount === 0) {
      this.momentum.streakCount = 0;
      this.momentum.heatLabel = this.computeMomentumHeatLabel();
    }
    const mom =
      isNonWinBeat || isUnverifiedDealerBust
        ? this.getMomentumState()
        : this.recordMicroWinMomentum(
            req.actorId ?? 'human',
            req.reason,
            {
              warDepth: req.warDepth,
              royalCount: req.royalCount,
              explicitStreak: req.streakCount,
            },
            nowMs,
          );
    const tier: EscalationTier =
      mom.escalationTier > 0
        ? mom.escalationTier
        : req.reason === 'poker_allin_runout' || req.reason === 'poker_river_sweat' || req.reason === 'poker_reraise_clash'
          ? 3
          : 1;
    const paceMul = PACE_PRESET_MULTIPLIERS[this.prefs.pacePreset];

    // 2. Sakurai Timing Curve (Anticipation -> Hitstop -> Follow-Through scaled by game & streak)
    const tierFollowBonusMs = tier >= 3 ? 340 : tier === 2 ? 180 : 0;
    const isWarSpoils = req.reason === 'war_spoils_reveal';
    const isQSpade = req.reason === 'hearts_qspade';
    const isGinClimax = req.reason === 'gin_meld_or_knock';
    const isWildEight = req.reason === 'wild_eight_slam' || req.reason === 'crazy_draw_four';
    const isOldMaidPair = req.reason === 'old_maid_pair';
    const isGoFishBook = req.reason === 'go_fish_book';
    const isWarRoyal = req.reason === 'war_royal_clash' || req.reason === 'war_near_miss';
    const isPokerCommunity =
      req.reason === 'poker_flop_reveal' ||
      req.reason === 'poker_turn_reveal' ||
      req.reason === 'poker_river_reveal';
    const isPokerAllInOrSweat =
      req.reason === 'poker_allin_runout' ||
      req.reason === 'poker_river_sweat' ||
      (req.reason === 'poker_reraise_clash' && this.heroParticipationState !== 'active');
    const isPokerBluffCaught = req.reason === 'poker_bluff_caught';
    const isPokerSplitPot = req.reason === 'poker_split_pot';
    // [Auditor `[BUG-C2-08A]` `c2_12c_bj_active_p448.png`]: NEVER fire premature `"DEALER REVEALS"` runout camera/chyron
    // while Hero is still actively deciding `[Hit | Stand | Double | Surrender]` in Blackjack!
    if (req.reason === 'blackjack_dealer_runout' && this.isBlackjackHeroTurnNow) {
      return {
        decision: this.makeRejectedCameraDecision('steady_mode_suppressed'),
        timing: { anticipationMs: 0, hitstopMs: 0, followThroughMs: 0, totalHoldMs: 0 },
        escalationTier: 0,
        streakCount: this.momentum.streakCount,
        microJoltPx: 0,
        slamImpulse01: 0,
        silenceDropMs: 0,
        opticalPulse: null,
        chyron: null,
        reactionFollowUpDelayMs: null,
        allInThreeBeatTimings: null,
      };
    }

    const isBlackjackPeek = req.reason === 'blackjack_dealer_peek_suspense';
    const isBlackjackNatural = req.reason === 'blackjack_natural_21';
    const isBlackjackOverhead =
      req.reason === 'blackjack_double_down' ||
      req.reason === 'blackjack_split_spotlight' ||
      req.reason === 'blackjack_dealer_runout';
    const isBlackjackDealerBust = req.reason === 'blackjack_dealer_bust';

    const anticipationMs =
      isQSpade || req.reason === 'war_champion_flip' || isPokerAllInOrSweat || isBlackjackPeek
        ? 140
        : isGinClimax || isBlackjackNatural
          ? 120
          : 80;
    const hitstopMs = Math.round(profile.hitstopMs + (tier >= 3 ? 35 : tier === 2 ? 15 : 0));
    const isPokerClimax = Boolean(req.isAllInClimax || this.momentum.pokerAllIn || this.allInEquity?.isFaceUpRunout);
    const defaultReasonFollowMs = isWarSpoils
      ? 2450
      : req.reason === 'poker_flop_reveal'
        ? isPokerClimax
          ? 1950
          : 1520
        : req.reason === 'poker_turn_reveal'
          ? isPokerClimax
            ? 1850
            : 1360
          : req.reason === 'poker_river_reveal'
            ? isPokerClimax
              ? 2100
              : 1580
            : isPokerAllInOrSweat
              ? req.reason === 'poker_allin_runout'
                ? 2850
                : 2650
              : isBlackjackPeek
                ? 1650
                : isBlackjackNatural
                  ? 1880
                  : req.reason === 'blackjack_double_down' || req.reason === 'blackjack_split_spotlight'
                    ? 1720
                    : req.reason === 'blackjack_dealer_runout'
                      ? 1980
                      : profile.followThroughMinMs;
    const baseFollowMs = req.durationMs ?? defaultReasonFollowMs;
    const followThroughMs = Math.round(
      clamp(
        (baseFollowMs + tierFollowBonusMs) * paceMul,
        isWarSpoils ? 1600 : isPokerAllInOrSweat ? 2200 : 1080,
        isWarSpoils ? 3400 : isPokerAllInOrSweat ? 3000 : 2500,
      ),
    );
    const totalHoldMs = Math.max(followThroughMs, hitstopMs + followThroughMs);

    // 3. Bespoke Per-Game Camera Cutaway Selection (Producer 6-Camera Live TV Switcher + True 3D Split-Screen!):
    // [Gameplay b01840e6 Live Catch]: Guard `war_tie_duel` ("WAR CLASH") strictly to `classic_war` (never Blackjack/Poker!).
    const isWarTieOrChamp =
      (req.reason === 'war_tie_stakes' || req.reason === 'war_champion_flip') &&
      (!req.gameId || req.gameId === 'classic_war');
    const hasTwoDistinctRivals =
      isDistinctNonHumanRivalId(req.actorId) &&
      isDistinctNonHumanRivalId(req.victimId) &&
      req.actorId!.trim().toLowerCase() !== req.victimId!.trim().toLowerCase();
    const isRivalVsRivalQSpade = isQSpade && hasTwoDistinctRivals;
    // [BUG-076] Called ALL-IN RUNOUTS (`poker_allin_runout` with `isAllInClimax !== false` & `poker_river_sweat`)
    // MUST ALWAYS use `rival_vs_felt` so Pane A frames the key rival's face & Pane B ALWAYS shows the live 5-card
    // Community Board + flush-seam ESPN Equity Strip! Reserve `rival_vs_rival` strictly for pre-runout standoffs
    // (`poker_reraise_clash` or uncalled shoves with `isAllInClimax === false`).
    const isPokerRivalVsRival =
      isPokerAllInOrSweat &&
      hasTwoDistinctRivals &&
      (req.reason === 'poker_reraise_clash' ||
        (req.reason === 'poker_allin_runout' && req.isAllInClimax === false));

    let decision: BroadcastCameraDecision;
    if (isWarTieOrChamp) {
      decision = this.requestSplitScreenDuel(
        {
          gameId: req.gameId,
          reason: 'war_tie_duel',
          splitMode: 'rival_vs_felt',
          focusSeatOrId: req.focusSeatOrId ?? 'north',
          activeRivalCount: 1,
          priority: 'P0',
          durationMs: Math.max(TV_SPLIT_SCREEN_HOLD_MS, totalHoldMs),
          forcePreemptProtected: true,
        },
        nowMs,
      );
    } else if (isRivalVsRivalQSpade) {
      decision = this.requestSplitScreenDuel(
        {
          gameId: req.gameId,
          reason: 'hearts_qspade_faceoff',
          splitMode: 'rival_vs_rival',
          focusSeatOrId: req.actorId,
          secondaryFocusSeatOrId: req.victimId,
          priority: 'P0',
          durationMs: Math.max(2200, totalHoldMs),
          forcePreemptProtected: true,
        },
        nowMs,
      );
    } else if (isPokerRivalVsRival) {
      decision = this.requestSplitScreenDuel(
        {
          gameId: 'poker_holdem',
          reason: req.reason === 'poker_reraise_clash' ? 'poker_reraise_clash' : 'poker_allin_showdown',
          splitMode: 'rival_vs_rival',
          focusSeatOrId: req.actorId,
          secondaryFocusSeatOrId: req.victimId,
          priority: 'P0',
          durationMs: Math.max(
            req.reason === 'poker_allin_runout' ? 2850 : TV_SPLIT_SCREEN_HOLD_MS,
            Math.min(2950, totalHoldMs),
          ),
          headline: req.splitHeadline ?? (req.reason === 'poker_reraise_clash' ? '3-BET WAR' : 'ALL-IN'),
          equityLabel: req.splitEquityLabel,
          primaryTag: req.splitPrimaryTag,
          secondaryTag: req.splitSecondaryTag,
          forcePreemptProtected: true,
        },
        nowMs,
      );
    } else if (isPokerAllInOrSweat) {
      // Synced 1:1 with Audio Director `086ef4f8`'s rebuilt `poker_all_in_runout.mp3` (`2.82s` orchestral timpani heartbeat!)
      decision = this.requestSplitScreenDuel(
        {
          gameId: 'poker_holdem',
          reason: req.reason === 'poker_river_sweat' ? 'poker_river_sweat' : 'poker_hero_allin_runout',
          splitMode: 'rival_vs_felt',
          focusSeatOrId:
            (isDistinctNonHumanRivalId(req.focusSeatOrId) ? req.focusSeatOrId : null) ??
            (isDistinctNonHumanRivalId(req.victimId) ? req.victimId : null) ??
            (isDistinctNonHumanRivalId(req.actorId) ? req.actorId : null) ??
            'north',
          activeRivalCount: 1,
          priority: 'P0',
          durationMs:
            req.reason === 'poker_river_sweat' && req.splitSweatCueText
              ? clamp(req.durationMs ?? 12000, 3200, 12000)
              : Math.max(req.reason === 'poker_allin_runout' ? 2850 : 2550, Math.min(2950, totalHoldMs)),
          headline: req.splitHeadline ?? (req.reason === 'poker_river_sweat' ? 'RIVER SWEAT' : 'ALL-IN'),
          equityLabel: req.splitEquityLabel,
          primaryTag: req.splitPrimaryTag,
          secondaryTag: req.splitSecondaryTag,
          sweatCueText: req.splitSweatCueText,
          forcePreemptProtected: true,
        },
        nowMs,
      );
    } else if (isBlackjackPeek) {
      // [Stage 3.1 #4/#7 WORST + BUG-S3-C2-03 + BUG-S3-C4-01]: Dealer hole-card peek cuts to a crisp Top/Bottom `0°`
      // Dealer-vs-Felt Split-Screen naming the ACTUAL House Dealer (`SHELLDON`/`HECTOR` — NEVER a tablemate like Cleo!).
      this.audioBridge?.setCasinoSuspenseMode?.('blackjack_dealer_peek_suspense');
      const dealerHint = `${req.splitHeadline ?? ''} ${req.splitPrimaryTag ?? ''} ${req.chyronBadge ?? ''} ${req.chyronDetail ?? ''}`.trim();
      const dealerMeta = this.resolveContenderTelemetryMeta(
        req.focusSeatOrId ?? 'dealer',
        undefined,
        dealerHint,
      );
      const dealerResolvedName = dealerMeta.name || 'HOUSE DEALER';
      const betLabel =
        typeof this.gameBug?.blackjackBetAmount === 'number' && this.gameBug.blackjackBetAmount > 0
          ? `BET $${Math.round(this.gameBug.blackjackBetAmount).toLocaleString('en-US')}`
          : null;
      decision = this.requestSplitScreenDuel(
        {
          gameId: 'blackjack',
          reason: 'blackjack_dealer_reveal',
          splitMode: 'rival_vs_felt',
          focusSeatOrId: req.focusSeatOrId ?? 'north',
          primaryMascotId: dealerMeta.mascotId ?? undefined,
          primaryName: dealerResolvedName,
          primarySubtitle: dealerMeta.subtitle ?? 'HOUSE DEALER',
          primaryStackLabel: 'CHECKING FOR 21',
          primaryBpm: dealerMeta.heartRateBpm ?? undefined,
          secondaryName: 'YOUR HAND',
          secondarySubtitle: betLabel ?? 'PLAYER BOX',
          potLabel: betLabel ?? undefined,
          priority: 'P0',
          durationMs: Math.max(1850, Math.min(2100, totalHoldMs)),
          headline: req.splitHeadline ?? 'DEALER PEEK',
          subHeadline: 'HOLE-CARD CHECK',
          primaryTag: req.splitPrimaryTag ?? `${dealerResolvedName.toUpperCase()} • CHECKING`,
          secondaryTag: req.splitSecondaryTag ?? 'YOUR HAND',
          forcePreemptProtected: true,
        },
        nowMs,
      );
    } else if (isPokerBluffCaught && (req.focusSeatOrId || isDistinctNonHumanRivalId(req.victimId))) {
      decision = this.requestReactionCutaway(
        {
          focusSeatOrId: req.focusSeatOrId ?? req.victimId ?? 'north',
          seatCompass: req.seatCompass,
          emotion: 'shock',
          priority: 'P0',
          gameId: 'poker_holdem',
          holdMs: Math.min(1650, Math.max(1250, Math.round(totalHoldMs * 0.65))),
        },
        nowMs,
      );
    } else if (isBlackjackDealerBust) {
      // [Stage 3.1 #4/#7 WORST + BUG-S3-C2-03 + BUG-S3-C4-01]: Replace legacy wide `master_establishing` pull with a bold `0°`
      // Dealer-Bust Split-Screen naming the actual House Dealer (NEVER falling back to a side tablemate!).
      const dealerBustHint = `${req.splitHeadline ?? ''} ${req.splitPrimaryTag ?? ''} ${req.chyronBadge ?? ''} ${req.chyronDetail ?? ''}`.trim();
      const dealerMeta = this.resolveContenderTelemetryMeta(
        req.focusSeatOrId ?? 'dealer',
        undefined,
        dealerBustHint,
      );
      const dealerResolvedName = dealerMeta.name || 'HOUSE DEALER';
      decision = this.requestSplitScreenDuel(
        {
          gameId: 'blackjack',
          reason: 'blackjack_dealer_reveal',
          splitMode: 'rival_vs_felt',
          focusSeatOrId: req.focusSeatOrId ?? 'north',
          primaryMascotId: dealerMeta.mascotId ?? undefined,
          primaryName: dealerResolvedName,
          primarySubtitle: dealerMeta.subtitle ?? 'HOUSE DEALER',
          primaryStackLabel: 'OVER 21 · BUST!',
          primaryBpm: dealerMeta.heartRateBpm ?? undefined,
          secondaryName: 'YOUR HAND',
          secondarySubtitle: 'TABLE WINNER',
          priority: 'P0',
          durationMs: Math.round(clamp(req.durationMs ?? 2600, 2400, 3200) * paceMul),
          headline: req.splitHeadline ?? 'DEALER BUSTS!',
          subHeadline: 'TABLE PAYS OUT',
          primaryTag: req.splitPrimaryTag ?? `${dealerResolvedName.toUpperCase()} • BUST!`,
          secondaryTag: req.splitSecondaryTag ?? 'WINNER!',
          forcePreemptProtected: true,
        },
        nowMs,
      );
    } else if (
      this.heroParticipationState !== 'active' &&
      (req.reason === 'poker_river_reveal' || req.reason === 'poker_turn_reveal') &&
      (req.reason === 'poker_turn_reveal' || this.budgetSplitActivations < 4) &&
      (req.reason === 'poker_river_reveal' ||
        this.budgetSplitActivations === 0 ||
        this.getSplitScreenCooldownRemainingMs(nowMs) === 0) &&
      (() => {
        const cand =
          (isDistinctNonHumanRivalId(req.focusSeatOrId) ? req.focusSeatOrId!.trim() : null) ??
          this.lastActiveContenderSeatId;
        if (!cand) return false;
        const isElim = this.eliminatedSeatIds.some((e) => e.toLowerCase() === cand.toLowerCase());
        if (isElim) return false;
        if (req.reason === 'poker_river_reveal') return true;
        const b = this.getCameraBudgetTelemetry(nowMs);
        return this.budgetSplitActivations === 0 || b.camBOverheadPct >= 24;
      })()
    ) {
      // [Stage 3.1 #3/#4 WORST — Organic Multi-Street Hold'em Split-Screens with Live Plate 05 Telemetry]:
      const contenderSeat =
        (isDistinctNonHumanRivalId(req.focusSeatOrId) ? req.focusSeatOrId!.trim() : null) ??
        this.lastActiveContenderSeatId!;
      const contenderMeta = this.resolveContenderTelemetryMeta(
        contenderSeat,
        this.lastActiveContenderMascotId,
      );
      const contenderName = contenderMeta.name || contenderSeat.toUpperCase();
      const isRiver = req.reason === 'poker_river_reveal';
      const livePotLabel =
        typeof this.gameBug?.pokerPotAmount === 'number' && this.gameBug.pokerPotAmount > 0
          ? `POT $${Math.round(this.gameBug.pokerPotAmount).toLocaleString('en-US')}`
          : req.chyronDetail?.trim() || null;
      decision = this.requestSplitScreenDuel(
        {
          gameId: 'poker_holdem',
          reason: isRiver ? 'poker_river_sweat' : 'poker_raise_faceoff',
          splitMode: 'rival_vs_felt',
          focusSeatOrId: contenderSeat,
          primaryMascotId: contenderMeta.mascotId ?? undefined,
          primaryName: contenderName,
          primarySubtitle: contenderMeta.subtitle ?? undefined,
          primaryStackLabel: livePotLabel ?? (isRiver ? 'RIVER DECISION' : 'TURN ACTION'),
          primaryBpm: contenderMeta.heartRateBpm ?? undefined,
          primaryBluffIndexLabel: contenderMeta.bluffIndexLabel ?? undefined,
          secondaryName: 'COMMUNITY BOARD',
          secondarySubtitle: isRiver ? '5TH & FINAL CARD' : '4TH STREET',
          potLabel: livePotLabel ?? undefined,
          cardsToComeLabel: isRiver ? 'FINAL STREET' : '1 CARD TO COME',
          priority: 'P0',
          durationMs: isRiver ? 2650 : 2500,
          headline: isRiver ? 'THE RIVER' : 'THE TURN',
          subHeadline: isRiver ? 'FINAL CARD · SHOWDOWN AHEAD' : '4TH STREET · PRESSURE MOUNTS',
          primaryTag: `${contenderName.toUpperCase()} • ${isRiver ? 'RIVER SWEAT' : 'IN THE HAND'}`,
          secondaryTag: livePotLabel ?? (isRiver ? '5TH STREET LIVE' : '4TH STREET LIVE'),
          forcePreemptProtected: true,
        },
        nowMs,
      );
    } else if (
      this.heroParticipationState === 'active' &&
      !req.isAllInClimax &&
      !isPokerClimax &&
      ((req.gameId === 'poker_holdem' &&
        (req.reason === 'poker_flop_reveal' ||
          req.reason === 'poker_turn_reveal' ||
          req.reason === 'poker_river_reveal') &&
        this.dualMonitors?.active &&
        this.camera.cutawayKind === 'overhead_felt_action') ||
        (req.gameId === 'blackjack' &&
          (req.reason === 'blackjack_dealer_runout' || req.reason === 'blackjack_double_down') &&
          this.camera.cutawayKind === 'iso_actor_0deg' &&
          this.camera.directorOwned) ||
        (((req.gameId === 'hearts' && req.reason === 'hearts_broken') ||
          (req.gameId === 'crazy_eights' && isWildEight)) &&
          this.dualMonitors?.active &&
          this.camera.cutawayKind === 'overhead_felt_action'))
    ) {
      // [Stage 6 Law 1 — Sticky Stage Zero-Ping-Pong]: Keep Hold'em Studio Monitors, Blackjack 0° Dealer,
      // and Hearts/Crazy Eights 3-Up Studio Monitors 100% STILL on routine board reveals & dealer flips!
      if (nowMs > 0) {
        this.stickyStageLockedUntilMs = Math.max(this.stickyStageLockedUntilMs, nowMs + STAGE6_STICKY_STAGE_HOLD_MS);
      }
      decision = {
        accepted: true,
        reason: 'calm_hold_preserved',
        tier: this.camera.tier,
        cutawayKind: this.camera.cutawayKind,
        directorOwned: this.camera.directorOwned,
        shotRequest: this.camera.shotRequest,
        leanDeg: 0,
        cooldownRemainingMs: 0,
      };
    } else if (
      req.reason === 'poker_flop_reveal' ||
      req.reason === 'blackjack_double_down'
    ) {
      // Cam 5 (`table_rail_pot_cam`): Low WSOP/ESPN table-rail hero lens skimming across clay chips & Flop/Double!
      const isFlop = req.reason === 'poker_flop_reveal';
      const livePotStr =
        typeof this.gameBug?.pokerPotAmount === 'number' && this.gameBug.pokerPotAmount > 0
          ? `POT $${Math.round(this.gameBug.pokerPotAmount).toLocaleString('en-US')}`
          : null;
      decision = this.requestTableRailPotCam(
        {
          gameId: req.gameId,
          focusSeatOrId: isFlop ? 'board' : 'dealer',
          durationMs: isFlop
            ? isPokerClimax
              ? Math.round(clamp(baseFollowMs, 1850, 2200))
              : Math.round(clamp(baseFollowMs, 1320, 1520))
            : Math.round(clamp(baseFollowMs, 1650, 2050)),
          kicker: isFlop ? 'THE FLOP · 3 CARDS' : 'DOUBLE DOWN · 2×',
          headline: isFlop
            ? (livePotStr ? `${livePotStr} · COMMUNITY BOARD` : 'COMMUNITY BOARD LIVE')
            : (req.chyronDetail?.trim() || 'ONE CARD FOR DOUBLE STAKES'),
          metaBadge: isFlop ? 'CAM 5 · RAIL' : '2× STAKES',
          tone: 'gold',
        },
        nowMs,
      );
    } else if (
      (req.reason === 'blackjack_dealer_runout' && !this.isBlackjackHeroTurnNow) ||
      req.reason === 'poker_river_reveal' ||
      req.reason === 'poker_turn_reveal' ||
      isWarRoyal ||
      isQSpade ||
      req.reason === 'hearts_broken' ||
      isGinClimax ||
      isWildEight
    ) {
      // Cam 6 (`macro_card_reveal_cam`): Tight dramatic card-flip / board-impact macro close-up across ALL 8 games!
      const macroTarget: string =
        req.reason === 'poker_river_reveal' || req.reason === 'poker_turn_reveal'
          ? 'board'
          : req.reason === 'blackjack_dealer_runout'
            ? 'dealer'
            : isWarRoyal
              ? 'war'
              : 'discard';
      const macroKicker =
        req.reason === 'poker_river_reveal'
          ? 'RIVER CARD · FINAL STREET'
          : req.reason === 'poker_turn_reveal'
            ? 'TURN CARD · 4TH STREET'
            : req.reason === 'blackjack_dealer_runout'
              ? 'DEALER REVEALS'
              : isWarRoyal
                ? 'WAR BATTLE CLASH'
                : isQSpade
                  ? 'QUEEN OF SPADES!'
                  : req.reason === 'hearts_broken'
                    ? 'HEARTS BROKEN'
                    : isGinClimax
                      ? 'GIN LAYDOWN'
                      : 'WILD 8 REVERSAL';
      const macroHeadline =
        req.chyronDetail?.trim() ||
        req.chyronBadge?.trim() ||
        (req.reason === 'poker_river_reveal'
          ? '5TH & FINAL CARD ON THE FELT'
          : req.reason === 'blackjack_dealer_runout'
            ? 'HOLE CARD FLIP & RUNOUT'
            : isWarRoyal
              ? '3 BURNS · HIGH STAKES FLIP'
              : 'DECISIVE CARD REVEAL');
      decision = this.requestMacroCardRevealCam(
        {
          gameId: req.gameId,
          focusSeatOrId: macroTarget,
          durationMs: Math.round(clamp(baseFollowMs, 1300, 2050)),
          fov: isQSpade
            ? 34
            : isWarRoyal
              ? isPortrait
                ? 43
                : 36
              : isPortrait && macroTarget === 'board'
                ? 52
                : undefined,
          zoomFactor: isWildEight ? 1.09 : undefined,
          kicker: macroKicker,
          headline: macroHeadline,
          metaBadge: isQSpade ? '+13 PTS' : undefined,
          tone:
            isQSpade || req.reason === 'hearts_broken' || isWarRoyal
              ? 'crimson'
              : isGinClimax
                ? 'emerald'
                : 'gold',
        },
        nowMs,
      );
      if (isWildEight && decision.accepted) {
        this.protectedMicroWinUntilMs = Math.max(this.protectedMicroWinUntilMs, nowMs + totalHoldMs);
      }
    } else if (
      isOldMaidPair ||
      isGoFishBook ||
      isGinClimax ||
      isWarSpoils ||
      req.reason === 'hearts_penalty_trick' ||
      isPokerCommunity ||
      isPokerSplitPot ||
      isBlackjackNatural ||
      isBlackjackOverhead
    ) {
      const targetOverheadMs = isPokerCommunity
        ? isPokerClimax
          ? clamp(baseFollowMs, 1750, 2200)
          : clamp(baseFollowMs, 1320, 1720)
        : isBlackjackNatural
          ? clamp(baseFollowMs, 1750, 2050)
          : isBlackjackOverhead
            ? clamp(baseFollowMs, 1650, 2050)
            : Math.max(TV_OVERHEAD_SET_MIN_HOLD_MS, totalHoldMs);
      decision = this.requestTableShowcaseOverhead(
        {
          reason: req.reason,
          gameId: req.gameId,
          durationMs: targetOverheadMs,
          blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
          focusSeatOrId: req.focusSeatOrId,
        },
        nowMs,
      );
    } else {
      decision = this.requestMacroCardShowcase(
        {
          reason: req.reason,
          gameId: req.gameId,
          durationMs: totalHoldMs,
          blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
          focusSeatOrId: req.focusSeatOrId,
        },
        nowMs,
      );
      if (decision.accepted && req.reason !== 'rival_card_track' && req.reason !== 'go_fish_pond') {
        this.protectedMicroWinUntilMs = Math.max(this.protectedMicroWinUntilMs, nowMs + totalHoldMs);
      }
    }

    // 4. Diegetic Per-Game Optical Lens Pulse (Zero-Box Full-Bleed Broadcast Drama across all 8 TV shows!)
    // WSOP Escalation Contrast: keep routine limped Flop/Turn beats restrained (`0.34–0.42`) so real All-In
    // Runouts, River Sweats & Re-Raise Wars explode at `0.88–1.00` instead of crying wolf every street!
    const isRoutinePokerStreet = isPokerCommunity && !isPokerClimax;
    const opticalKind: BroadcastOpticalPulseKind =
      req.reason === 'hearts_qspade' || req.reason === 'hearts_broken' || req.reason === 'hearts_moon_threat'
        ? 'hearts_dread'
        : isRoutinePokerStreet
          ? 'gin_caliper_lock'
          : isPokerAllInOrSweat || isPokerBluffCaught || isPokerCommunity || isPokerSplitPot
            ? 'poker_allin_amber'
            : isBlackjackNatural
              ? 'blackjack_natural_gold'
              : req.reason === 'blackjack_dealer_bust'
                ? 'blackjack_dealer_bust_emerald'
                : req.reason === 'go_fish_book' || req.reason === 'go_fish_pond'
                  ? 'gofish_book_glint'
                  : req.reason === 'old_maid_pair'
                    ? 'old_maid_snap'
                    : req.reason === 'gin_meld_or_knock' || isBlackjackPeek || isBlackjackOverhead
                      ? 'gin_caliper_lock'
                      : isWildEight
                        ? 'crazy_suit_burst'
                        : 'war_gold_clash';
    const opticalIntensity = isRoutinePokerStreet
      ? req.reason === 'poker_river_reveal'
        ? 0.52
        : req.reason === 'poker_turn_reveal'
          ? 0.4
          : 0.34
      : isBlackjackPeek
        ? 0.42
        : isPokerAllInOrSweat
          ? clamp(0.84 + tier * 0.05, 0.85, 1.0)
          : clamp(0.62 + tier * 0.1, 0.5, 1.0);
    const opticalPulse = this.triggerOpticalPulse(
      {
        kind: opticalKind,
        intensity01: opticalIntensity,
        escalationTier: tier,
        suitAccent: req.suitAccent,
        durationMs: isBlackjackPeek
          ? 900
          : Math.min(1400, Math.max(820, Math.round(totalHoldMs * 0.72))),
      },
      nowMs,
    );
    if (opticalKind === 'hearts_dread') {
      this.triggerHeartsBrokenPulse(nowMs, 1200);
    }

    // 5. Audio Tension Mix & Pre-Reveal Silence Drop on High-Stakes Climaxes
    const silenceDropMs =
      isQSpade ||
      isPokerAllInOrSweat ||
      (req.reason === 'war_champion_flip' && (req.warDepth ?? 1) >= 2) ||
      (isGinClimax && tier >= 2)
        ? 260
        : isBlackjackPeek || isBlackjackNatural || (req.reason === 'poker_river_reveal' && isPokerClimax)
          ? 220
          : req.reason === 'poker_river_reveal'
            ? 140
            : 0;
    if (silenceDropMs > 0) {
      this.triggerClimaxSilenceDrop(silenceDropMs);
    }

    // 6. Optional 8-Show Escalated Broadcast Chyron
    let chyron: BroadcastChyronState | null = null;
    if (req.chyronBadge) {
      const tone: BroadcastChyronState['tone'] =
        opticalKind === 'hearts_dread' || req.reason === 'poker_river_sweat'
          ? 'crimson'
          : opticalKind === 'gofish_book_glint' || opticalKind === 'blackjack_dealer_bust_emerald'
            ? 'emerald'
            : 'gold';
      // Avoid echoing redundant poker/blackjack heat labels (`RIVER SWEAT` after `THE RIVER`, `NATURAL 21!` after `BLACKJACK! 3:2`),
      // and NEVER flash fake `2× STREAK` / `3× ON FIRE` on non-win beats (`DOUBLE DOWN!`, `SPLIT HANDS`, `DEALER PEEK`, etc.)!
      const rawHeat = isNonWinBeat || isUnverifiedDealerBust ? null : mom.heatLabel;
      const isRedundantCasinoHeat =
        (req.gameId === 'poker_holdem' || req.gameId === 'blackjack') &&
        rawHeat !== null &&
        !/^(?:\d+×|TABLE HEAT)/i.test(rawHeat);
      chyron = this.showChyron(
        {
          badge: req.chyronBadge,
          detail: req.chyronDetail ?? '',
          tone,
          priority: 'P0',
          durationMs: isBlackjackPeek
            ? 1150
            : Math.max(1950, Math.min(2800, totalHoldMs + 600)),
          gameId: req.gameId,
          escalationTier: tier,
          streakLabel: isRedundantCasinoHeat ? undefined : (rawHeat ?? undefined),
          suitAccent: req.suitAccent,
          strikeStep: req.strikeStep,
          streetStep: req.streetStep,
        },
        nowMs,
      );
    }

    const microJoltPx = Number(
      clamp(
        (isQSpade ? 5.2 : isWarRoyal || isWildEight ? 4.0 : isGinClimax ? 3.8 : 3.2) + tier * 0.45,
        2.5,
        6.5,
      ).toFixed(1),
    );
    const slamImpulse01 = Number(
      clamp((isQSpade || req.reason === 'war_champion_flip' ? 0.88 : 0.65) + tier * 0.06, 0.45, 1.0).toFixed(2),
    );
    const reactionFollowUpDelayMs =
      req.victimId && req.victimId !== 'human' ? Math.round(Math.min(780, Math.max(460, followThroughMs * 0.48))) : null;

    const allowThreeBeatDrop =
      (req.reason === 'poker_allin_runout' || req.reason === 'poker_river_sweat') &&
      Boolean(req.isAllInClimax) &&
      !this.pokerThreeBeatUsedThisHand;
    if (allowThreeBeatDrop) {
      this.pokerThreeBeatUsedThisHand = true;
    }
    const allInThreeBeatTimings = allowThreeBeatDrop
      ? {
          chipSplashAtMs: 0,
          silenceFreezeAtMs: 180,
          silenceVacuumMs: 140,
          splitScreenCutAtMs: 320,
        }
      : null;

    return {
      decision,
      timing: {
        anticipationMs,
        hitstopMs,
        followThroughMs,
        totalHoldMs,
      },
      escalationTier: tier,
      streakCount: mom.streakCount,
      microJoltPx,
      slamImpulse01,
      silenceDropMs,
      opticalPulse,
      chyron,
      reactionFollowUpDelayMs,
      allInThreeBeatTimings,
    };
  }

  /**
   * Dedicated `HOLDEM_WSOP` Showrunner Entrypoint (`requestPokerStreetBeat`):
   * Single typed trigger for Flop/Turn/River `overhead_set_showcase` (`1.6s-2.0s`),
   * AI-vs-AI Re-Raise/All-In `rival_vs_rival` 3D Split-Screen, Hero All-In / River Sweat
   * `rival_vs_felt` 3D Split-Screen, `BLUFF CAUGHT!`, and `SPLIT POT` chyrons!
   */
  public requestPokerStreetBeat(
    req: PokerStreetBeatRequest,
    nowMs: number,
  ): MicroWinChoreographyResult {
    const appendAmountToTag = (tag: string | undefined, amountChips: number | undefined): string | undefined => {
      if (!tag) return undefined;
      const trimmed = tag.trim();
      if (!trimmed || trimmed.includes('$')) return trimmed;
      if (typeof amountChips === 'number' && Number.isFinite(amountChips) && amountChips > 0) {
        return `${trimmed} $${Math.round(amountChips).toLocaleString('en-US')}`;
      }
      return trimmed;
    };
    const resolvedPrimaryTag = appendAmountToTag(req.primaryTag, req.primaryAmountChips);
    const resolvedSecondaryTag = appendAmountToTag(req.secondaryTag, req.secondaryAmountChips);
    const potSuffix =
      typeof req.potAmount === 'number' && Number.isFinite(req.potAmount) && req.potAmount > 0
        ? `Pot $${Math.round(req.potAmount).toLocaleString('en-US')}`
        : '';
    switch (req.beat) {
      case 'flop': {
        this.syncHandMomentum({ pokerStreet: 'flop' }, 'poker_holdem');
        const isClimax = Boolean(req.isAllInClimax || this.momentum.pokerAllIn || this.allInEquity?.isFaceUpRunout);
        return this.requestMicroWinChoreography(
          {
            reason: 'poker_flop_reveal',
            gameId: 'poker_holdem',
            focusSeatOrId: req.focusSeatOrId,
            durationMs: req.durationMs ?? (isClimax ? 2050 : 1520),
            isAllInClimax: isClimax,
            streetStep: 2,
            chyronBadge: req.chyronBadge ?? 'THE FLOP',
            chyronDetail: req.chyronDetail ?? (potSuffix || '3 community cards'),
          },
          nowMs,
        );
      }
      case 'turn': {
        this.syncHandMomentum({ pokerStreet: 'turn' }, 'poker_holdem');
        const isClimax = Boolean(req.isAllInClimax || this.momentum.pokerAllIn || this.allInEquity?.isFaceUpRunout);
        return this.requestMicroWinChoreography(
          {
            reason: 'poker_turn_reveal',
            gameId: 'poker_holdem',
            focusSeatOrId: req.focusSeatOrId,
            durationMs: req.durationMs ?? (isClimax ? 1850 : 1360),
            isAllInClimax: isClimax,
            streetStep: 3,
            chyronBadge: req.chyronBadge ?? 'THE TURN',
            chyronDetail: req.chyronDetail ?? (potSuffix || '4th Street live'),
          },
          nowMs,
        );
      }
      case 'river': {
        this.syncHandMomentum({ pokerStreet: 'river' }, 'poker_holdem');
        const isClimax = Boolean(req.isAllInClimax || this.momentum.pokerAllIn || this.allInEquity?.isFaceUpRunout);
        return this.requestMicroWinChoreography(
          {
            reason: 'poker_river_reveal',
            gameId: 'poker_holdem',
            focusSeatOrId: req.focusSeatOrId,
            durationMs: req.durationMs ?? (isClimax ? 2100 : 1580),
            isAllInClimax: isClimax,
            streetStep: 4,
            chyronBadge: req.chyronBadge ?? 'THE RIVER',
            chyronDetail: req.chyronDetail ?? (potSuffix || '5th & final card'),
          },
          nowMs,
        );
      }
      case 'big_3bet': {
        const primary = req.focusSeatOrId ?? req.actorId ?? 'north';
        const secondary = req.secondaryFocusSeatOrId ?? req.victimId;
        const isTwoRivals =
          isDistinctNonHumanRivalId(primary) &&
          isDistinctNonHumanRivalId(secondary) &&
          primary.trim().toLowerCase() !== secondary!.trim().toLowerCase();
        return this.requestMicroWinChoreography(
          {
            reason: 'poker_reraise_clash',
            gameId: 'poker_holdem',
            actorId: isTwoRivals ? primary : 'human',
            victimId: isTwoRivals ? secondary : primary,
            focusSeatOrId: primary,
            durationMs: req.durationMs ?? 2450,
            splitHeadline: '3-BET!',
            splitEquityLabel: req.equityLabel ?? (potSuffix || undefined),
            splitPrimaryTag: resolvedPrimaryTag,
            splitSecondaryTag: resolvedSecondaryTag,
            chyronBadge: req.chyronBadge ?? '3-BET!',
            chyronDetail: req.chyronDetail ?? (potSuffix || 'Raising the stakes'),
          },
          nowMs,
        );
      }
      case 'ai_vs_ai_allin':
      case 'ai_vs_ai_reraise': {
        this.syncHandMomentum({ pokerAllIn: req.beat === 'ai_vs_ai_allin' }, 'poker_holdem');
        const primary = req.focusSeatOrId ?? req.actorId ?? 'west_near';
        const secondary = req.secondaryFocusSeatOrId ?? req.victimId ?? 'east_near';
        return this.requestMicroWinChoreography(
          {
            reason: req.beat === 'ai_vs_ai_reraise' ? 'poker_reraise_clash' : 'poker_allin_runout',
            gameId: 'poker_holdem',
            actorId: primary,
            victimId: secondary,
            focusSeatOrId: primary,
            durationMs: req.durationMs ?? (req.beat === 'ai_vs_ai_allin' ? 2850 : 2550),
            splitHeadline: req.beat === 'ai_vs_ai_reraise' ? '3-BET WAR' : 'ALL-IN',
            splitEquityLabel: req.equityLabel ?? (potSuffix || undefined),
            splitPrimaryTag: resolvedPrimaryTag,
            splitSecondaryTag: resolvedSecondaryTag,
            isAllInClimax: req.beat === 'ai_vs_ai_allin' ? (req.isCalledAllInRunout ?? true) : false,
            chyronBadge:
              req.chyronBadge ?? (req.beat === 'ai_vs_ai_reraise' ? 'RE-RAISE WAR!' : 'ALL-IN RUNOUT!'),
            chyronDetail: req.chyronDetail ?? potSuffix,
          },
          nowMs,
        );
      }
      case 'hero_allin':
      case 'river_sweat': {
        const isSweat = req.beat === 'river_sweat';
        this.syncHandMomentum(
          {
            pokerAllIn: req.beat === 'hero_allin',
            pokerStreet: isSweat ? 'river' : undefined,
          },
          'poker_holdem',
        );
        this.audioBridge?.setCasinoSuspenseMode?.(
          isSweat ? 'poker_river_sweat' : 'poker_all_in_runout',
        );
        const sweatCue =
          isSweat && req.interactiveSweat
            ? (req.sweatCueText ?? '↑ SWIPE TO SWEAT THE RIVER')
            : undefined;
        if (sweatCue) {
          this.tableCue = { kind: 'river_sweat', label: sweatCue, startedAtMs: nowMs };
        }
        return this.requestMicroWinChoreography(
          {
            reason: isSweat ? 'poker_river_sweat' : 'poker_allin_runout',
            gameId: 'poker_holdem',
            actorId: 'human',
            victimId: req.victimId ?? req.focusSeatOrId ?? 'north',
            focusSeatOrId: req.focusSeatOrId ?? req.victimId ?? 'north',
            durationMs: req.durationMs ?? (isSweat ? (req.interactiveSweat ? 12000 : 2700) : 2850),
            streetStep: isSweat ? 4 : undefined,
            splitHeadline: isSweat ? 'RIVER SWEAT' : 'ALL-IN',
            splitEquityLabel: req.equityLabel ?? (potSuffix || undefined),
            splitPrimaryTag: resolvedPrimaryTag,
            splitSecondaryTag: resolvedSecondaryTag,
            splitSweatCueText: sweatCue,
            isAllInClimax: req.isCalledAllInRunout ?? true,
            chyronBadge: req.chyronBadge ?? (isSweat ? 'RIVER SWEAT' : 'ALL-IN RUNOUT!'),
            chyronDetail: req.chyronDetail ?? potSuffix,
          },
          nowMs,
        );
      }
      case 'bluff_caught':
        return this.requestMicroWinChoreography(
          {
            reason: 'poker_bluff_caught',
            gameId: 'poker_holdem',
            actorId: req.actorId ?? 'human',
            victimId: req.victimId ?? req.focusSeatOrId ?? 'north',
            focusSeatOrId: req.focusSeatOrId ?? req.victimId ?? 'north',
            durationMs: req.durationMs ?? 1750,
            chyronBadge: req.chyronBadge ?? 'BLUFF CAUGHT!',
            chyronDetail: req.chyronDetail ?? potSuffix,
          },
          nowMs,
        );
      case 'split_pot':
        return this.requestMicroWinChoreography(
          {
            reason: 'poker_split_pot',
            gameId: 'poker_holdem',
            durationMs: req.durationMs ?? 1850,
            chyronBadge: req.chyronBadge ?? 'SPLIT POT',
            chyronDetail: req.chyronDetail ?? potSuffix,
          },
          nowMs,
        );
    }
  }

  /**
   * 3D Felt Showdown Choreography Beat (`requestPokerShowdownBeat`):
   * Holds a true `2.0s-2.4s` unobstructed `overhead_set_showcase` so surviving rivals flip hole cards
   * in WSOP aggressor-first order -> winning 5 cards elevate + glow gold -> 3D clay pot sweeps across
   * the felt BEFORE gliding in the ESPN X-Ray panel (ZERO instant modal slam!).
   */
  public requestPokerShowdownBeat(
    req: PokerShowdownBeatRequest,
    nowMs: number,
  ): PokerShowdownBeatResult {
    this.allInEquity = null;
    this.activeSplitScreen = null;
    this.tableCue = null;
    this.stareDown = null;
    this.audioBridge?.setCasinoSuspenseMode?.('none');
    this.syncHandMomentum({ pokerStreet: 'showdown', pokerAllIn: false }, 'poker_holdem');

    // Synced to Graphics' snappy Stage 2 flips (190ms) + 5-card lift (180ms) + curved 18-chip pot sweep (500ms) = ~1250ms felt theater -> 1650ms X-Ray glide!
    const rawDuration = clamp(req.durationMs ?? 1650, 1450, 2400);
    const paceMul = PACE_PRESET_MULTIPLIERS[this.prefs.pacePreset];
    const xrayRevealDelayMs = Math.round(clamp(rawDuration * paceMul, 1150, 2600));

    // Clear any stale losing-rival focus before cutting to the actual Showdown winner / board!
    this.lastPortraitFocusSeatId = null;
    const winnerFocusSeat =
      !req.isSplitPot && isDistinctNonHumanRivalId(req.winnerSeatOrId)
        ? req.winnerSeatOrId!.trim()
        : undefined;

    const decision = this.requestTableShowcaseOverhead(
      {
        reason: 'poker_showdown_felt',
        gameId: 'poker_holdem',
        durationMs: rawDuration,
        blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
        ...(winnerFocusSeat ? { focusSeatOrId: winnerFocusSeat } : {}),
      },
      nowMs,
    );

    const opticalPulse = this.triggerOpticalPulse(
      {
        kind: 'poker_allin_amber',
        intensity01: 0.88,
        escalationTier: 3,
        durationMs: Math.min(1200, Math.round(xrayRevealDelayMs * 0.65)),
      },
      nowMs,
    );

    const potCompact =
      typeof req.potAmount === 'number' && Number.isFinite(req.potAmount) && req.potAmount > 0
        ? `$${Math.round(req.potAmount).toLocaleString('en-US')}`
        : '';
    const isHeroWinner = Boolean(req.winnerName && /^you$/i.test(req.winnerName.trim()));
    // [BUG-PLAY-06B] Surface the actual pot won cleanly inside `CHYRON_MAX_BADGE_CHARS` (14 chars) so big pots
    // (`$10,025`) NEVER get truncated off the badge, and OMIT `streetStep: 4` so 4 golden bars never read as `----`!
    const rawWinnerUpper = req.winnerName?.trim().toUpperCase() ?? '';
    const fullWinBadge = isHeroWinner
      ? potCompact
        ? `YOU WIN ${potCompact}`
        : 'YOU WIN'
      : potCompact
        ? `${rawWinnerUpper} WINS ${potCompact}`
        : `${rawWinnerUpper} WINS`;
    const compactPotBadge = potCompact ? `${rawWinnerUpper} +${potCompact}` : fullWinBadge;
    const winnerBadge = req.isSplitPot
      ? potCompact && `SPLIT ${potCompact}`.length <= CHYRON_MAX_BADGE_CHARS
        ? `SPLIT ${potCompact}`
        : 'SPLIT POT'
      : rawWinnerUpper
        ? fullWinBadge.length <= CHYRON_MAX_BADGE_CHARS
          ? fullWinBadge
          : compactPotBadge.length <= CHYRON_MAX_BADGE_CHARS
            ? compactPotBadge
            : isHeroWinner
              ? 'YOU WIN'
              : `${rawWinnerUpper} WINS`
        : 'SHOWDOWN';
    const badgeIncludesPot = Boolean(potCompact && winnerBadge.includes(potCompact));
    const sameRankShowdown = Boolean(
      req.winningHandRank &&
        req.runnerUpHandRank &&
        req.winningHandRank.trim().toLowerCase() === req.runnerUpHandRank.trim().toLowerCase(),
    );
    const handVsHand =
      req.winningHandRank && req.runnerUpHandRank
        ? sameRankShowdown
          ? `${req.winningHandRank} (kicker)`
          : `${req.winningHandRank} > ${req.runnerUpHandRank}`
        : req.winningHandRank || '';
    const detail =
      !badgeIncludesPot && potCompact && handVsHand
        ? `+${potCompact} · ${handVsHand}`
        : handVsHand || (potCompact ? `Pot ${potCompact}` : 'Cards on the felt');
    const chyron = this.showChyron(
      {
        badge: winnerBadge,
        detail,
        tone: 'gold',
        priority: 'P0',
        durationMs: xrayRevealDelayMs,
        gameId: 'poker_holdem',
        escalationTier: 3,
      },
      nowMs,
    );

    // Millisecond-locked to Graphics Stage 2 snappy timings (flips 190ms, 5-card lift +16mm @ 420ms, curved clay pot sweep @ 760ms -> settles ~1250ms)!
    const holeFlipStartMs = Math.round(90 * Math.min(1.15, paceMul));
    const winningFiveGlowStartMs = Math.round(clamp(xrayRevealDelayMs * 0.26, 360, 560));
    const potSweepStartMs = Math.round(clamp(xrayRevealDelayMs * 0.48, 680, 980));

    return {
      decision,
      chyron,
      opticalPulse,
      holeFlipStartMs,
      winningFiveGlowStartMs,
      potSweepStartMs,
      xrayRevealDelayMs,
    };
  }

  /**
   * HOME RUN #1 — Sergio Leone / Casino Royale "Stare-Down" Beat (`requestPokerStareDownBeat`):
   * Locks tight telephoto `rival_pan_iso` capped strictly at `<= 1.35×` (`fov: 32` Portrait / `30` Wide —
   * zero blurry upscale!), `blendMs: 480` frame-locked to Audio's physical micro-tell onset, `320ms` room
   * hush, chiaroscuro spotlight dim, and ZERO AI text slop telling the player whether it's a bluff!
   */
  public requestPokerStareDownBeat(
    req: PokerStareDownBeatRequest,
    nowMs: number,
  ): PokerStareDownBeatResult {
    const tc = this.tableCam.getSnapshot();
    const isPortrait = tc.orientation === 'portrait' || (tc.viewportWidth > 0 && tc.viewportWidth < 760);
    // Critic guardrail: cap zoom strictly <= 1.35x (`43/32 = 1.34x` Portrait, `40/30 = 1.33x` Wide)
    const stareFov = isPortrait ? 32 : 30;
    const holdMs = Math.round(clamp(req.durationMs ?? 2400, 1400, 4200));
    const compass: BroadcastSeatCompass = req.seatCompass ?? 'north';

    const decision = this.requestRivalBroadcastFocus(
      {
        gameId: 'poker_holdem',
        focusSeatOrId: req.targetSeatId,
        seatCompass: compass,
        isDramatic: true,
        forcePreemptProtected: true,
        blendMs: 480,
        holdMs,
        fov: stareFov,
      },
      nowMs,
    );

    const silenceDropMs = 320;
    this.triggerClimaxSilenceDrop(silenceDropMs);
    this.setTension(0.92, 280);
    const rawTell = (req.tellType ?? '').toLowerCase();
    const audioTellKind: 'nervous_bluff' | 'calm_monster' | 'neutral' =
      rawTell === 'nervous_bluff' ||
      rawTell === 'nervous_avert' ||
      rawTell === 'double_blink' ||
      rawTell === 'card_fidget'
        ? 'nervous_bluff'
        : rawTell === 'calm_monster' ||
            rawTell === 'calm_lock' ||
            rawTell === 'smug_slip' ||
            rawTell === 'hollywood_reverse_tell'
          ? 'calm_monster'
          : 'neutral';
    this.audioBridge?.startStareDown?.({
      seatCompass: normalizeToCardinalCompass(compass),
      tellKind: audioTellKind,
      mascotId: req.mascotId,
    });

    const atmosphereMood: DirectorAtmosphereMood = {
      spotlightFocus: 1.28,
      tensionVignette: 0.24,
      hearthFlare: 1.05,
      durationMs: 420,
    };
    this.syncAtmosphere(atmosphereMood);

    this.stareDown = {
      active: true,
      targetSeatId: req.targetSeatId,
      targetName: (req.targetName || req.targetSeatId).trim(),
      ...(req.mascotId ? { mascotId: req.mascotId } : {}),
      seatCompass: compass,
      ...(req.tellType ? { tellType: req.tellType } : {}),
      startedAtMs: nowMs,
      expiresAtMs: nowMs + holdMs,
    };

    return {
      decision,
      stareDown: { ...this.stareDown },
      atmosphereMood,
      silenceDropMs,
      tellSyncOnsetMs: 480,
    };
  }

  public endPokerStareDownBeat(nowMs: number): void {
    if (!this.stareDown) return;
    this.stareDown = null;
    this.audioBridge?.stopStareDown?.();
    this.setTension(Math.min(this.lastTension01, 0.42), 340);
    this.syncAtmosphere({ spotlightFocus: 1.0, tensionVignette: 0.0, hearthFlare: 1.0, durationMs: 320 });
    if (this.camera.directorOwned && this.camera.cutawayKind === 'rival_pan_iso') {
      this.camera = {
        ...this.camera,
        activeUntilMs: Math.min(this.camera.activeUntilMs, nowMs),
      };
    }
  }

  /**
   * 1-Tap `🐇 Rabbit Hunt` Post-Fold Board Peek (`requestPokerRabbitHuntBeat`):
   * Brief `1.85s` `overhead_set_showcase` flipping un-dealt Turn/River cards (`540ms` Graphics flight + `1.31s` read)
   * with wry table chyron (`RABBIT HUNT • 9♥ WAS COMING!`) and zero chip impact.
   */
  public requestPokerRabbitHuntBeat(
    req: PokerRabbitHuntBeatRequest,
    nowMs: number,
  ): PokerRabbitHuntBeatResult {
    const holdMs = Math.round(
      clamp(req.durationMs ?? 1850, 1500, 2200) * PACE_PRESET_MULTIPLIERS[this.prefs.pacePreset],
    );
    const decision = this.requestTableShowcaseOverhead(
      {
        reason: 'poker_rabbit_hunt',
        gameId: 'poker_holdem',
        durationMs: holdMs,
        blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
      },
      nowMs,
    );
    const opticalPulse = this.triggerOpticalPulse(
      {
        kind: 'poker_allin_amber',
        intensity01: 0.62,
        escalationTier: 2,
        durationMs: Math.min(1050, Math.round(holdMs * 0.6)),
      },
      nowMs,
    );
    void this.audioBridge?.playPokerRabbitHuntReveal?.();
    const detail =
      req.detailText ||
      (req.cardsLabel ? `${req.cardsLabel} WAS COMING!` : 'Un-dealt board revealed');
    const chyron = this.showChyron(
      {
        badge: 'RABBIT HUNT',
        detail,
        tone: 'gold',
        priority: 'P0',
        durationMs: holdMs,
        gameId: 'poker_holdem',
        escalationTier: 2,
      },
      nowMs,
    );
    return { decision, chyron, opticalPulse, holdMs };
  }

  /**
   * Instant `⏩ Skip to Next Hand` Cutaway Cancel (`cancelCutawaysForFastForward`):
   * Zero-latency cancel when a folded 6-Max player fast-forwards to the next hand!
   */
  public cancelCutawaysForFastForward(nowMs: number): BroadcastCameraDecision {
    this.activeSplitScreen = null;
    this.pipFeed = null;
    this.allInEquity = null;
    this.stareDown = null;
    this.tableCue = null;
    this.chyron = null;
    this.protectedShotUntilMs = 0;
    this.protectedMicroWinUntilMs = 0;
    this.audioBridge?.stopStareDown?.();
    this.audioBridge?.setCasinoSuspenseMode?.('none');
    return this.requestCameraShot({ tier: 0, blendMs: 0 }, nowMs);
  }

  public setTableHeatTier(tier: BroadcastTableHeatTier): BroadcastMomentumState {
    return this.syncHandMomentum({ tableHeatTier: tier }, this.gameBug?.gameId ?? this.lastMomentumGameId);
  }

  public setTableCue(cue: Omit<BroadcastTableCueState, 'startedAtMs'> | null, nowMs = 0): void {
    this.tableCue = cue ? { ...cue, startedAtMs: nowMs } : null;
  }

  public clearTableCue(): void {
    this.tableCue = null;
  }

  /**
   * Audio's cross-discipline pitch: subtle `~3cm` camera lean-in (`0 -> -2.4 deg` FOV) coupled smoothly
   * to interactive 3D card squeeze (`0.0 -> 0.86`), snapping cleanly back on reveal (`>= 0.86` or `0`)!
   */
  public setCardSqueezeProgress(progress01: number): DecisionBeatCameraSpec {
    const clean = Number.isFinite(progress01) ? clamp(progress01, 0, 1) : 0;
    this.cardSqueezeProgress01 = clean >= 0.86 ? 0 : clean;
    return this.getDecisionBeatCameraSpec(this.gameBug?.gameId ?? this.lastMomentumGameId);
  }

  /**
   * Unasked-for Poker Caliper Gravity Lean-In (`setPokerSizingHeat`):
   * Keeps routine bets (`<= 55%` of stack) rock-steady (`0°`), then smoothly leans the camera
   * `0 -> -1.8°` FOV forward as the player drags the open-felt brass caliper toward ALL-IN (`1.0`),
   * resetting cleanly to `0` on commit/cancel or new hand!
   */
  public setPokerSizingHeat(ratio01: number): DecisionBeatCameraSpec {
    const clean = Number.isFinite(ratio01) ? clamp(ratio01, 0, 1) : 0;
    this.pokerSizingHeat01 = clean;
    return this.getDecisionBeatCameraSpec(this.gameBug?.gameId ?? this.lastMomentumGameId);
  }

  /**
   * Critic Pitch D (`Flash the Bluff`): 1-tap post-fold hole-card flash (e.g. showing `7♠ 2♦` after
   * winning uncontested) -> crisp `1.15s` felt spotlight + rival shock reaction cutaway!
   */
  public requestPokerFlashBluffBeat(
    req: { cardsLabel?: string; victimSeatOrId?: string; durationMs?: number },
    nowMs: number,
  ): { decision: BroadcastCameraDecision; chyron: BroadcastChyronState | null; reactionFollowUpDelayMs: number } {
    const holdMs = Math.round(clamp(req.durationMs ?? 1150, 900, 1500) * PACE_PRESET_MULTIPLIERS[this.prefs.pacePreset]);
    void this.audioBridge?.playFlashBluffReveal?.();
    const decision = this.requestTableShowcaseOverhead(
      {
        reason: 'poker_rabbit_hunt',
        gameId: 'poker_holdem',
        durationMs: holdMs,
        blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
      },
      nowMs,
    );
    const chyron = this.showChyron(
      {
        badge: 'BLUFF FLASHED!',
        detail: req.cardsLabel ? `Showed ${req.cardsLabel}` : 'Pure air — and they folded!',
        tone: 'crimson',
        priority: 'P0',
        durationMs: holdMs + 450,
        gameId: 'poker_holdem',
        escalationTier: 2,
      },
      nowMs,
    );
    return { decision, chyron, reactionFollowUpDelayMs: Math.round(holdMs * 0.68) };
  }

  public notifyNewPokerHand(): void {
    this.pokerThreeBeatUsedThisHand = false;
    this.cardSqueezeProgress01 = 0;
    this.pokerSizingHeat01 = 0;
    this.pendingShowdownVictoryCut = null;
    this.tvLowerThird = null;
    this.lastCpuActionCamVariant = 'iso';
    // [BUG-RM1-03 95/5 Budget Lock] Do NOT reset `budgetWideUsedThisHand` on Hand 2+!
    // Hand 1 gets at most ONE <= 600ms opening establish; Hand 2+ opens directly on Steep Above-Table / 0° Iso (`>= 98%` Primary!).
    this.budgetWideUsedThisHand = true;
  }

  private resolveContenderTelemetryMeta(
    seatId: string | null | undefined,
    fallbackMascotId?: MascotId | null,
    hintText?: string | null,
  ): {
    mascotId: MascotId | null;
    name: string;
    subtitle: string | null;
    heartRateBpm: number | null;
    bluffIndexLabel: string | null;
  } {
    const key = String(seatId ?? '').trim().toLowerCase();
    const isDealerLookup = key === 'dealer' || key === 'north';
    const cached =
      (key ? this.lastSeatTelemetryById[key] : undefined) ??
      (isDealerLookup ? this.lastSeatTelemetryById['dealer'] ?? this.lastSeatTelemetryById['north'] : undefined) ??
      (isDealerLookup
        ? Object.entries(this.lastSeatTelemetryById).find(([k]) => /^dealer$|^north$/i.test(k))?.[1]
        : undefined);
    // [BUG-S3-C4-01]: Extract actual House Dealer / contender mascot from headline/tag hint (e.g.
    // "SHELLDON CHECKING FOR BLACKJACK" -> `tortoise` / `SHELLDON`) — NEVER fall back to
    // `lastActiveContenderMascotId` on dealer lookups (which stamped tablemate `CLEO` over Shelldon!).
    const hintMatch = (() => {
      const h = String(hintText ?? '').trim();
      if (!h) return null;
      const castPatterns: Array<[RegExp, MascotId, string]> = [
        [/\bshelldon\b/i, 'tortoise' as MascotId, 'SHELLDON'],
        [/\bhector\b/i, 'elephant' as MascotId, 'HECTOR'],
        [/\bgus\b/i, 'sloppy_pig' as MascotId, 'GUS'],
        [/\bcleo\b/i, 'sly_cat' as MascotId, 'CLEO'],
        [/\bsunny\b/i, 'golden_retriever' as MascotId, 'SUNNY'],
        [/\bhank\b/i, 'mule' as MascotId, 'HANK'],
        [/\bglimmer\b/i, 'magpie' as MascotId, 'GLIMMER'],
        [/\brocco\b/i, 'monkey' as MascotId, 'ROCCO'],
        [/\bbeau\b/i, 'peacock' as MascotId, 'BEAU'],
        [/\bvesper\b/i, 'chameleon' as MascotId, 'VESPER'],
      ];
      for (const [re, mId, display] of castPatterns) {
        if (re.test(h)) return { mascotId: mId, name: display };
      }
      return null;
    })();
    const mascotId =
      hintMatch?.mascotId ??
      cached?.mascotId ??
      fallbackMascotId ??
      null;
    const rawKeyFallback =
      key && key !== 'dealer' && key !== 'north' ? key.toUpperCase() : '';
    const name =
      hintMatch?.name ??
      cached?.name ??
      resolveMascotDisplayName(mascotId) ??
      rawKeyFallback;
    const subtitleMap: Record<string, string> = {
      barnaby: 'THE SLOPPY GAMBLER',
      pig: 'THE SLOPPY GAMBLER',
      sloppy_pig: 'THE SLOPPY GAMBLER',
      vesper: 'ALLEY-QUEEN SHARK',
      cat: 'ALLEY-QUEEN SHARK',
      sly_cat: 'ALLEY-QUEEN SHARK',
      bramwell: 'MEMORY SHARK',
      elephant: 'MEMORY SHARK',
      clover: 'OPEN BOOK',
      retriever: 'OPEN BOOK',
      golden_retriever: 'OPEN BOOK',
      mochi: 'BIG-STACK BULLY',
      mule: 'BIG-STACK BULLY',
      pip: 'ROYAL HOARDER',
      magpie: 'ROYAL HOARDER',
      aldous: 'THE ROCK',
      tortoise: 'THE ROCK',
      rocco: 'CHAOS TRICKSTER',
      monkey: 'CHAOS TRICKSTER',
      peacock: 'THE SHOWBOAT',
      chameleon: 'THE CHAMELEON',
    };
    const mKey = String(mascotId ?? '').trim().toLowerCase();
    const subtitle = (mKey && subtitleMap[mKey]) || null;
    const bluffPct = cached?.bluffIndexPct ?? null;
    const bluffIndexLabel =
      typeof bluffPct === 'number' && Number.isFinite(bluffPct)
        ? `BLUFF INDEX: ${Math.max(5, Math.min(99, Math.round(bluffPct)))}%`
        : null;
    return {
      mascotId,
      name,
      subtitle,
      heartRateBpm: cached?.heartRateBpm ?? null,
      bluffIndexLabel,
    };
  }

  private resolveCurrentEightCameraId(): BroadcastEightCamId {
    return resolveEightCameraId({
      preset: this.camera.shotRequest?.preset ?? this.camera.cutawayKind,
      splitActive: Boolean(this.activeSplitScreen?.active),
      dualMonitorsActive: Boolean(this.dualMonitors?.active),
      showdownActive: Boolean(this.showdown?.active),
      headTurnPovActive: this.activeViewMode === 'head_turn_pov',
    });
  }

  public setTvLowerThird(
    spec: Omit<BroadcastTvLowerThirdState, 'active' | 'startedAtMs' | 'expiresAtMs'> & {
      durationMs?: number;
    },
    nowMs: number,
  ): BroadcastTvLowerThirdState | null {
    if (this.prefs.cameraIntensity === 'steady' || this.activeViewMode === 'head_turn_pov') {
      this.tvLowerThird = null;
      return null;
    }
    const paceMul = PACE_PRESET_MULTIPLIERS[this.prefs.pacePreset];
    const dur = Math.round(clamp(spec.durationMs ?? 2150, 1100, 4200) * paceMul);
    this.tvLowerThird = {
      active: true,
      cameraId: spec.cameraId,
      cameraTag: spec.cameraTag.trim().toUpperCase(),
      kicker: spec.kicker.trim().toUpperCase(),
      headline: spec.headline.trim(),
      metaBadge: spec.metaBadge?.trim() || null,
      tone: spec.tone ?? 'gold',
      startedAtMs: nowMs,
      expiresAtMs: nowMs + dur,
    };
    return { ...this.tvLowerThird };
  }

  /**
   * Cam 5 (`table_rail_pot_cam` — Low WSOP/ESPN Edge-of-Table Chip-Pot Lens):
   * Skims low across milled 3D clay chips & Flop/Turn/River toward the active rival/North, paired
   * with our carved-walnut & forged-brass TV Broadcast Lower-Third!
   */
  public requestTableRailPotCam(
    req: {
      gameId?: GameId;
      focusSeatOrId?: string | null;
      durationMs?: number;
      kicker?: string;
      headline?: string;
      metaBadge?: string | null;
      tone?: 'gold' | 'emerald' | 'crimson' | 'cobalt';
    },
    nowMs: number,
  ): BroadcastCameraDecision {
    if (this.activeViewMode === 'head_turn_pov') {
      return this.requestHeadTurnPovGlance('felt_center', nowMs);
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
        cooldownRemainingMs: 0,
      };
    }
    const paceMul = PACE_PRESET_MULTIPLIERS[this.prefs.pacePreset];
    const holdMs = Math.round(clamp(req.durationMs ?? 1950, 1350, 2900) * paceMul);
    const focus = (req.focusSeatOrId ?? 'board').trim() || 'board';
    const tcRail = this.tableCam.getSnapshot();
    const isPortraitRail =
      tcRail.orientation === 'portrait' || (tcRail.viewportWidth > 0 && tcRail.viewportWidth < 760);
    // [Stage 5 C3 Zero-Oblique `0°` Law — Kills `c2_01_holdem4p_active_p448.png` crooked 25° table & `c2_03` hollow PiP]:
    // NEVER emit oblique `table_rail_pot_cam` (`25°–35°` yaw skew) in `tv_broadcast`!
    // - Rival focus -> Plate `15` Full-Frame Seated `0°` (`iso_actor_0deg`) + distinct-rival `0°` Corner PiP!
    // - Board/Dealer focus -> Dead-level `x = 0` `card_laydown_overhead` (`steepTableOnlyOverhead: true`) keeping Studio Monitors live!
    const isNonSeatTableTarget = /^(?:board|felt|table|discard|stock|pot|war|dealer|center|community|deck)$/i.test(focus);
    const usePlate15SeatedIso =
      this.activeViewMode === 'tv_broadcast' &&
      !isNonSeatTableTarget &&
      isDistinctNonHumanRivalId(focus) &&
      req.gameId !== 'blackjack';
    const resolvedRailPreset: DirectorShotPreset =
      this.activeViewMode === 'tv_broadcast'
        ? usePlate15SeatedIso
          ? 'iso_actor_0deg'
          : ('card_laydown_overhead' as DirectorShotPreset)
        : ('table_rail_pot_cam' as DirectorShotPreset);
    const resolvedRailKind: BroadcastCutawayKind =
      resolvedRailPreset === 'iso_actor_0deg'
        ? 'iso_actor_0deg'
        : resolvedRailPreset === 'card_laydown_overhead'
          ? 'card_laydown_overhead'
          : 'table_rail_pot_cam';
    const shotRequest: BroadcastDirectorShotRequest = {
      preset: resolvedRailPreset,
      ...(resolvedRailPreset === 'card_laydown_overhead'
        ? {
            stage5Preset: 'card_laydown_overhead' as const,
            steepTableOnlyOverhead: true,
            fov: isPortraitRail ? 52 : 46,
          }
        : { focusSeatOrId: focus }),
      yawOffsetRad: 0,
      cameraLanguage: 'tv_control_room_cut',
      shallowDofBokeh: false,
      bokehStrength01: 0,
      broadcastStyle: this.activeTvStyle,
      blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
      holdMs,
    };
    this.activeSplitScreen = null;
    const targetGameId = req.gameId ?? this.lastKnownGameId;
    if (usePlate15SeatedIso) {
      this.dualMonitors = null;
      this.pipFeed = null;
      if (this.lastKnownActiveRivalCount >= 2) {
        const focusMeta = this.resolveContenderTelemetryMeta(focus, null);
        const focusMascotLow = String(focusMeta.mascotId ?? '').trim().toLowerCase();
        const watcher = this.lastBiometricRivals.find((b) => {
          const sid = String(b.seatId ?? '').trim();
          if (!isDistinctNonHumanRivalId(sid) || sid.toLowerCase() === focus.toLowerCase()) return false;
          if (this.eliminatedSeatIds.some((e) => e.toLowerCase() === sid.toLowerCase())) return false;
          const mLow = String(b.mascotId ?? '').trim().toLowerCase();
          return !(focusMascotLow && mLow && mLow === focusMascotLow);
        });
        if (watcher && watcher.mascotId) {
          const watcherMeta = this.resolveContenderTelemetryMeta(watcher.seatId, watcher.mascotId);
          this.setPipReactionFeed(
            {
              seatId: watcher.seatId,
              mascotId: watcher.mascotId,
              name: watcherMeta.name,
              statusLabel: targetGameId === 'poker_holdem' ? 'FACING BET' : 'WATCHING',
              mainSeatId: focus,
              mainMascotId: focusMeta.mascotId ?? null,
              heartRateBpm: watcher.heartRateBpm ?? watcherMeta.heartRateBpm ?? null,
            },
            { activeRivalCount: this.lastKnownActiveRivalCount },
          );
        }
      }
    } else if (
      resolvedRailPreset === 'card_laydown_overhead' &&
      targetGameId &&
      targetGameId !== 'blackjack' &&
      targetGameId !== 'classic_war' &&
      targetGameId !== 'gin_rummy' &&
      this.lastKnownActiveRivalCount >= 2 &&
      this.countAvailableStudioMonitorRivals(targetGameId) >= 2
    ) {
      if (this.shouldUseSinglePipOverStudioWall(targetGameId, this.lastKnownActiveRivalCount)) {
        // [Auditor `[BUG-C3-P0-02]` `c3_06` Flop Empty-Floor Guard]: NEVER leave 3P+ overhead with 0 rivals!
        this.dualMonitors = null;
        this.mountStyleAwareSingleCornerPip(targetGameId, this.lastKnownActiveRivalCount, null);
      } else {
        this.pipFeed = null;
        this.activateStudioMonitorsForMatch(
          {
            gameId: targetGameId,
            activeSeatId: isDistinctNonHumanRivalId(focus) ? focus : null,
            emitLowerThird: false,
          },
          nowMs,
        );
      }
    } else {
      this.dualMonitors = null;
      this.pipFeed = null;
    }
    this.consecutiveOverheadBeats = 0;
    this.camera = {
      ...this.camera,
      tier: 1,
      cutawayKind: resolvedRailKind,
      directorOwned: true,
      focusSeatOrId: usePlate15SeatedIso ? focus : null,
      leanDeg: 0,
      activeUntilMs: nowMs + holdMs,
      shotRequest,
    };
    if (req.kicker || req.headline) {
      const compactRailHeadline = fitBroadcastText(
        (req.headline ?? 'POT LIVE').replace(/\s*·\s*STAKES LIVE/i, '').trim(),
        22,
      );
      this.setTvLowerThird(
        {
          cameraId: usePlate15SeatedIso ? 'cam_1_iso_0deg' : 'cam_5_table_rail_pot',
          cameraTag: usePlate15SeatedIso ? 'CAM 1 · 0° SEAT' : 'CAM 5 · OVERHEAD POT',
          kicker: fitBroadcastText(req.kicker ?? 'TABLE LIVE', 20),
          headline: compactRailHeadline,
          metaBadge: req.metaBadge ?? null,
          tone: req.tone ?? 'gold',
          durationMs: holdMs,
        },
        nowMs,
      );
    }
    this.recordContinuityCut(resolvedRailKind, TV_PROGRAM_BUS_HARD_CUT_MS, nowMs);
    this.budgetDistinctEightCams.add(usePlate15SeatedIso ? 'cam_1_iso_0deg' : 'cam_5_table_rail_pot');
    this.accumulateCameraBudget(nowMs);
    this.audioBridge?.setCameraPerspectiveMix?.(usePlate15SeatedIso ? 'iso_0deg' : 'overhead_felt', {
      seatOrId: usePlate15SeatedIso ? focus : null,
      transitionMs: 60,
    });
    return {
      accepted: true,
      reason: 'applied',
      tier: 1,
      cutawayKind: resolvedRailKind,
      directorOwned: true,
      shotRequest,
      leanDeg: 0,
      cooldownRemainingMs: 0,
    };
  }

  /**
   * Cam 6 (`macro_card_reveal_cam` — Dramatic Tight Card-Flip Close-Up):
   * Fills the frame with the River flip, Blackjack Dealer hole-card reveal, War 3-burn clash,
   * Gin knock spread, Hearts `Q♠` slam, or Crazy 8s Wild-8 reversal!
   */
  public requestMacroCardRevealCam(
    req: {
      gameId?: GameId;
      focusSeatOrId?: string | null;
      durationMs?: number;
      fov?: number;
      zoomFactor?: number;
      kicker?: string;
      headline?: string;
      metaBadge?: string | null;
      tone?: 'gold' | 'emerald' | 'crimson' | 'cobalt';
    },
    nowMs: number,
  ): BroadcastCameraDecision {
    if (this.activeViewMode === 'head_turn_pov') {
      return this.requestHeadTurnPovGlance('felt_center', nowMs);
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
        cooldownRemainingMs: 0,
      };
    }
    const paceMul = PACE_PRESET_MULTIPLIERS[this.prefs.pacePreset];
    const holdMs = Math.round(clamp(req.durationMs ?? 1750, 1200, 2600) * paceMul);
    const focus = (req.focusSeatOrId ?? 'board').trim() || 'board';
    const shotRequest: BroadcastDirectorShotRequest = {
      preset: 'macro_card_reveal_cam' as DirectorShotPreset,
      focusSeatOrId: focus,
      yawOffsetRad: 0,
      pitchOffsetRad: 0,
      ...(typeof req.fov === 'number' ? { fov: req.fov } : {}),
      ...(typeof req.zoomFactor === 'number' ? { zoomFactor: req.zoomFactor } : {}),
      cameraLanguage: 'tv_control_room_cut',
      shallowDofBokeh: false,
      bokehStrength01: 0,
      blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
      holdMs,
    };
    this.activeSplitScreen = null;
    const macroGameId = req.gameId ?? this.lastKnownGameId;
    if (
      macroGameId &&
      macroGameId !== 'blackjack' &&
      macroGameId !== 'classic_war' &&
      macroGameId !== 'gin_rummy' &&
      this.lastKnownActiveRivalCount >= 2 &&
      this.countAvailableStudioMonitorRivals(macroGameId) >= 2
    ) {
      // [Auditor `[BUG-C3-P0-02]` + Superstar Plate `18v2`]: Keep twin chamfered corner `0°` cams alive over Turn/River/Board macro!
      this.pipFeed = null;
      this.activateCornerLoupesLaydown(
        {
          gameId: macroGameId,
          headline: req.headline ?? 'CARD REVEAL',
        },
        nowMs,
      );
    } else {
      this.dualMonitors = null;
      this.pipFeed = null;
    }
    this.camera = {
      ...this.camera,
      tier: 2,
      cutawayKind: 'macro_card_reveal_cam',
      directorOwned: true,
      focusSeatOrId: focus,
      leanDeg: 0,
      activeUntilMs: nowMs + holdMs,
      shotRequest,
    };
    if (req.kicker || req.headline) {
      this.setTvLowerThird(
        {
          cameraId: 'cam_6_macro_card_reveal',
          cameraTag: 'CAM 6 · CARD REVEAL',
          kicker: req.kicker ?? 'MACRO REVEAL',
          headline: req.headline ?? 'CARDS ON THE FELT',
          metaBadge: req.metaBadge ?? null,
          tone: req.tone ?? 'gold',
          durationMs: holdMs,
        },
        nowMs,
      );
    }
    this.recordContinuityCut('macro_card_reveal_cam', TV_PROGRAM_BUS_HARD_CUT_MS, nowMs);
    this.budgetDistinctEightCams.add('cam_6_macro_card_reveal');
    this.accumulateCameraBudget(nowMs);
    this.audioBridge?.setCameraPerspectiveMix?.('overhead_felt', { transitionMs: 50 });
    return {
      accepted: true,
      reason: 'applied',
      tier: 2,
      cutawayKind: 'macro_card_reveal_cam',
      directorOwned: true,
      shotRequest,
      leanDeg: 0,
      cooldownRemainingMs: 0,
    };
  }

  private countAvailableStudioMonitorRivals(gameId?: GameId): number {
    const elimSet = new Set(this.eliminatedSeatIds.map((e) => e.trim().toLowerCase()));
    const seenMascots = new Set<string>();
    for (const [k, entry] of Object.entries(this.lastSeatTelemetryById)) {
      if (!k || elimSet.has(k) || !isDistinctNonHumanRivalId(k)) continue;
      if (k === 'dealer' && gameId === 'blackjack' && this.lastSeatTelemetryById['north']) continue;
      const mKey = String(entry.mascotId).toLowerCase();
      if (!seenMascots.has(mKey)) {
        seenMascots.add(mKey);
      }
    }
    return seenMascots.size;
  }

  /**
   * Stage 4 Studio Multi-Monitor Deck (`activateStudioMonitorsForMatch`):
   * Mounts sleek tall `~80%`-portrait straight-on `0°` Studio Monitors above Steep Overhead Felt across
   * ALL 3P (`2-Up`) and 4P+ (`3-Up`) games (*Hearts, Poker, Crazy Eights, Old Maid, Go Fish, Blackjack*)
   * so rivals are NEVER hidden behind an empty table void! Highlights the active seat cleanly with warm-gold
   * glow (ZERO `"✓ TARGETED"` stickers, ZERO muddy brown wood slabs, ZERO duplicate characters!).
   */
  public activateStudioMonitorsForMatch(
    req: {
      gameId: GameId;
      activeSeatId?: string | null;
      activeActionLabel?: string | null;
      preferredSeatIds?: readonly (string | null | undefined)[];
      maxFeeds?: 2 | 3 | 4 | 5;
      emitLowerThird?: boolean;
    },
    nowMs: number,
  ): BroadcastDualMonitorsState | null {
    if (
      this.prefs.cameraIntensity === 'steady' ||
      this.activeViewMode !== 'tv_broadcast' ||
      this.showdown?.active ||
      this.activeSplitScreen?.active
    ) {
      return null;
    }
    if (this.dualMonitors?.active && this.dualMonitors.mode === 'interactive_target') {
      return this.dualMonitors;
    }
    // [Stage 7 `BUG-BC-10` — Auditor `[BUG-S7-6MAX-01]` `r1_07_holdem_6max_park.png`]:
    // Show ALL seated non-eliminated rivals (up to 5-Up in 6-Max!) on BOTH Portrait (`3-Top + 2-Bottom` studio grid)
    // AND Landscape/Desktop (`5-Up` strip) so Cleo & Sunny NEVER vanish off a 6-Max table!
    const seatedNonElimCount = this.countAvailableStudioMonitorRivals(req.gameId);
    const desiredCount = Math.max(seatedNonElimCount, req.maxFeeds ?? this.lastKnownActiveRivalCount);
    const maxCount: 2 | 3 | 4 | 5 =
      desiredCount >= 5 ? 5 : desiredCount === 4 ? 4 : desiredCount === 3 ? 3 : 2;
    const elimSet = new Set(this.eliminatedSeatIds.map((e) => e.trim().toLowerCase()));
    const activeKey = String(req.activeSeatId ?? '').trim().toLowerCase();
    // [Auditor `BUG-S6-BASE-04` + Lead `02_holdem`/`05_oldmaid` Actor/Statement Sync Lock]:
    // Never light up next-seat `[ON AIR]` while a stale previous rival's plaque sits beneath it after its 1,850ms comprehension hold!
    if (
      activeKey &&
      this.activeActionStatement?.active &&
      nowMs > 0 &&
      nowMs - this.activeActionStatement.startedAtMs >= 1850
    ) {
      const stmtActorLow = String(this.activeActionStatement.actorSeatId ?? '').trim().toLowerCase();
      const stmtTargetLow = String(this.activeActionStatement.targetSeatId ?? '').trim().toLowerCase();
      if (stmtActorLow && stmtActorLow !== 'table' && stmtActorLow !== activeKey && stmtTargetLow !== activeKey) {
        this.activeActionStatement = null;
      }
    }
    const activeActionClean = req.activeActionLabel
      ? fitBroadcastText(req.activeActionLabel.replace(/\s+/g, ' ').trim().toUpperCase(), 20)
      : '';
    const candidates: BroadcastDualMonitorFeedItem[] = [];
    const seenMascots = new Set<string>();
    const addByKey = (rawKey: string | null | undefined) => {
      if (candidates.length >= maxCount) return;
      const k = String(rawKey ?? '').trim().toLowerCase();
      if (!k || elimSet.has(k) || !isDistinctNonHumanRivalId(k)) return;
      if (k === 'dealer' && req.gameId === 'blackjack' && this.lastSeatTelemetryById['north']) return;
      const entry = this.lastSeatTelemetryById[k];
      if (!entry) return;
      const mKey = String(entry.mascotId).toLowerCase();
      if (seenMascots.has(mKey)) return;
      seenMascots.add(mKey);
      const isActiveSeat = Boolean(
        !entry.isFolded && activeKey && (k === activeKey || (activeKey === 'dealer' && k === 'north')),
      );
      const fmtUsd = (chips: number): string => `$${Math.max(0, Math.round(chips)).toLocaleString('en-US')}`;
      const actionTagClean = entry.lastActionTag ? String(entry.lastActionTag).trim().toUpperCase() : '';
      const actionAmtText =
        typeof entry.lastActionAmount === 'number' && entry.lastActionAmount > 0
          ? ` ${fmtUsd(entry.lastActionAmount)}`
          : '';
      const isDanger =
        (req.gameId === 'crazy_eights' || req.gameId === 'old_maid') && entry.handCount === 1;
      let gameStatLine = '';
      if (req.gameId === 'poker_holdem') {
        const hasStack = typeof entry.stackChips === 'number' && Number.isFinite(entry.stackChips);
        const stackStr = hasStack ? fmtUsd(entry.stackChips!) : '';
        if (entry.isFolded) {
          gameStatLine = stackStr ? `FOLDED · ${stackStr}` : 'FOLDED';
        } else if (entry.isAllIn) {
          gameStatLine = stackStr ? `ALL-IN · ${stackStr}` : 'ALL-IN';
        } else if (isActiveSeat && activeActionClean) {
          gameStatLine = stackStr ? `${stackStr} · ${activeActionClean}` : activeActionClean;
        } else if (actionTagClean && !/^IDLE|WAIT/i.test(actionTagClean)) {
          const actCompact = `${actionTagClean}${/^(RAISE|BET|CALL)$/.test(actionTagClean) ? actionAmtText : ''}`;
          gameStatLine = stackStr ? `${stackStr} · ${actCompact}` : actCompact;
        } else if (stackStr) {
          gameStatLine = entry.heartRateBpm ? `${stackStr} · ♥${entry.heartRateBpm}` : stackStr;
        }
      } else if (req.gameId === 'hearts') {
        const hasScore = typeof entry.score === 'number' && Number.isFinite(entry.score);
        const hasCards = typeof entry.handCount === 'number' && Number.isFinite(entry.handCount);
        if (hasScore && hasCards) {
          gameStatLine = `${Math.round(entry.score!)} pts · ${Math.max(0, Math.round(entry.handCount!))}c`;
        } else if (hasScore) {
          gameStatLine = `${Math.round(entry.score!)} pts`;
        } else if (hasCards) {
          gameStatLine = `${Math.max(0, Math.round(entry.handCount!))} cards`;
        }
      } else if (req.gameId === 'crazy_eights' || req.gameId === 'old_maid') {
        const hasCards = typeof entry.handCount === 'number' && Number.isFinite(entry.handCount);
        if (hasCards) {
          const cnt = Math.max(0, Math.round(entry.handCount!));
          if (cnt === 0 && req.gameId === 'old_maid') {
            gameStatLine = 'SAFE OUT';
          } else if (cnt === 1) {
            gameStatLine = '1 CARD!';
          } else {
            gameStatLine = `${cnt} cards`;
          }
        }
      } else if (req.gameId === 'go_fish') {
        // [Stage 7 `BUG-BC-12` — Auditor `[BUG-S7-PIP-02]` `r1_09_gofish_3p_reply_pip.png`]:
        // Casual Go Fish monitors MUST show card & book counts — NEVER Poker `♥ 97 BPM`!
        const hasCards = typeof entry.handCount === 'number' && Number.isFinite(entry.handCount);
        const hasBooks = typeof entry.score === 'number' && Number.isFinite(entry.score);
        if (hasCards && hasBooks) {
          const cnt = Math.max(0, Math.round(entry.handCount!));
          const bks = Math.max(0, Math.round(entry.score!));
          gameStatLine = `${cnt}c · ${bks} ${bks === 1 ? 'book' : 'books'}`;
        } else if (hasCards) {
          gameStatLine = `${Math.max(0, Math.round(entry.handCount!))} cards`;
        } else if (hasBooks) {
          const bks = Math.max(0, Math.round(entry.score!));
          gameStatLine = `${bks} ${bks === 1 ? 'book' : 'books'}`;
        } else {
          gameStatLine = 'FISHING';
        }
      } else if (req.gameId === 'blackjack') {
        const sec = entry.secondaryStatLabel ? String(entry.secondaryStatLabel).trim() : '';
        const hasStack = typeof entry.stackChips === 'number' && Number.isFinite(entry.stackChips);
        if (sec && hasStack) {
          gameStatLine = `${sec} · ${fmtUsd(entry.stackChips!)}`;
        } else if (sec) {
          gameStatLine = sec;
        } else if (hasStack) {
          gameStatLine = fmtUsd(entry.stackChips!);
        }
      }
      const statLine = gameStatLine
        ? fitBroadcastText(gameStatLine, 22)
        : isActiveSeat && activeActionClean
          ? activeActionClean
          : req.gameId !== 'go_fish' && entry.heartRateBpm
            ? `♥ ${entry.heartRateBpm} BPM`
            : 'LIVE';
      const isGoFishStudioCall = req.gameId === 'go_fish';
      const isGoFishRivalTargetable = isGoFishStudioCall ? entry.handCount !== 0 : false;
      candidates.push({
        seatId: k,
        mascotId: entry.mascotId,
        name: entry.name,
        statLine,
        askButtonLabel: isGoFishStudioCall ? `ASK ${entry.name.toUpperCase()}` : '',
        isTargetable: isGoFishRivalTargetable,
        isSelected: isActiveSeat,
        isFolded: Boolean(entry.isFolded),
        isAllIn: Boolean(entry.isAllIn),
        isDanger,
        ...(entry.temperament && entry.temperament !== 'calm' ? { temperament: entry.temperament } : {}),
        ...(entry.temperamentLabel ? { temperamentLabel: entry.temperamentLabel } : {}),
      });
    };
    for (const s of req.preferredSeatIds ?? []) {
      addByKey(s);
    }
    if (activeKey) {
      addByKey(activeKey);
    }
    // Canonical left-to-right table seat order (west -> north -> east) for stable non-jumping monitor positions!
    for (const k of CANONICAL_STUDIO_SEAT_ORDER) {
      if (candidates.length >= maxCount) break;
      if (this.lastSeatTelemetryById[k]) addByKey(k);
    }
    for (const k of Object.keys(this.lastSeatTelemetryById)) {
      if (candidates.length >= maxCount) break;
      addByKey(k);
    }
    if (candidates.length < 2) return null;
    // [C4 Live Catch `c4_02` / `c4_03`]: Keep chosen monitors in rock-steady canonical left-to-right table order
    // (`west -> north -> east`) so Folded Camille NEVER jumps from Slot 5 into Slot 1 on POV exit or rotation!
    const seatOrderIdx = (seatId: string): number => {
      const i = CANONICAL_STUDIO_SEAT_ORDER.indexOf(seatId.trim().toLowerCase());
      return i >= 0 ? i : 99;
    };
    candidates.sort((a, b) => seatOrderIdx(a.seatId) - seatOrderIdx(b.seatId));
    // [Stage 7.5 Emergency P0 `BUG-S75-GF-01`]: NEVER mount Go Fish monitors as dead non-interactive `studio_strip`
    // (`isTargetable: false`, zero `[ASK]` buttons)! Preserve the selected rival target & always keep Go Fish monitors
    // in `'interactive_target'` mode so players can tap ANY rival face or `[ASK]` button in default TV Broadcast!
    if (req.gameId === 'go_fish') {
      const prevSelSeatLow = (
        this.dualMonitors?.feeds.find((f) => f.isSelected && f.isTargetable)?.seatId ??
        this.lastGoFishInteractiveMonitors?.feeds.find((f) => f.isSelected && f.isTargetable)?.seatId ??
        ''
      )
        .trim()
        .toLowerCase();
      const firstTargetableGf = candidates.find((c) => c.isTargetable) ?? candidates[0];
      const chosenGfSeatLow =
        prevSelSeatLow && candidates.some((c) => c.seatId.trim().toLowerCase() === prevSelSeatLow && c.isTargetable)
          ? prevSelSeatLow
          : (firstTargetableGf?.seatId ?? '').trim().toLowerCase();
      const tcGfStudio = this.tableCam.getSnapshot();
      const compactNarrowGf = tcGfStudio.orientation === 'portrait' && ((tcGfStudio.viewportWidth || 448) <= 420 || candidates.length >= 3);
      for (const c of candidates) {
        c.isSelected = Boolean(c.isTargetable && c.seatId.trim().toLowerCase() === chosenGfSeatLow);
        if (compactNarrowGf && c.statLine) {
          c.statLine = c.statLine.replace(/^(\d+)c\s*·\s*(\d+)\s*books?$/i, '$1c · $2B');
        }
      }
      const mountedGf = this.setDualMonitorFeeds({
        gameId: 'go_fish',
        mode: 'interactive_target',
        promptTitle: 'CHOOSE YOUR TARGET',
        promptSubtitle: 'GO FISH CHAMPIONSHIP',
        networkLabel: 'GFTV',
        tickerText: this.lastGoFishInteractiveMonitors?.tickerText ?? this.lastEspnTickerLine ?? null,
        feeds: candidates,
      });
      if (mountedGf) {
        this.lastGoFishInteractiveMonitors = {
          ...mountedGf,
          feeds: mountedGf.feeds.map((f) => ({ ...f })),
        };
        this.budgetDistinctEightCams.add('cam_4_dual_table_watch');
      }
      return mountedGf;
    }
    const mounted = this.setDualMonitorFeeds({
      gameId: req.gameId,
      mode: 'studio_strip',
      promptTitle: '',
      networkLabel: req.gameId === 'old_maid' ? 'OMTV' : 'CPC TV',
      feeds: candidates,
    });
    if (mounted) {
      this.budgetDistinctEightCams.add('cam_4_dual_table_watch');
      if (req.emitLowerThird) {
        this.setTvLowerThird(
          {
            cameraId: 'cam_4_dual_table_watch',
            cameraTag: candidates.length >= 3 ? 'CAM 4 · 3-UP STUDIO' : 'CAM 4 · TABLE WATCH',
            kicker: 'LIVE MULTI-CAM',
            headline: candidates.map((c) => c.name.toUpperCase()).join(' · '),
            tone: 'gold',
            durationMs: 2200,
          },
          nowMs,
        );
      }
    }
    return mounted;
  }

  /**
   * Cam 4 Expanded (`Table Watch` Dual/3-Up Front-Facing `0°` Rival TV Monitors across 3P/4P games!):
   * Mounts non-blocking twin/triple `0°` reaction monitors (`mode: 'reaction_strip'`) over Overhead Felt during
   * multi-rival CPU beats in Hold'em, Hearts, Crazy Eights, and Old Maid so forward-facing rivals
   * react live simultaneously! Clears automatically on Split-Screen / Showdown.
   */
  public activateTableWatchDualMonitors(
    req: {
      gameId: GameId;
      preferredSeatIds?: readonly (string | null | undefined)[];
      kicker?: string;
      headline?: string;
      maxFeeds?: 2 | 3;
    },
    nowMs: number,
  ): BroadcastDualMonitorsState | null {
    if (
      this.prefs.cameraIntensity === 'steady' ||
      this.activeViewMode !== 'tv_broadcast' ||
      this.showdown?.active ||
      this.activeSplitScreen?.active
    ) {
      return null;
    }
    if (req.gameId === 'go_fish') {
      return this.activateStudioMonitorsForMatch(
        {
          gameId: 'go_fish',
          preferredSeatIds: req.preferredSeatIds,
          maxFeeds: req.maxFeeds,
          emitLowerThird: false,
        },
        nowMs,
      );
    }
    const maxCount: 2 | 3 = req.maxFeeds ?? (this.lastKnownActiveRivalCount >= 3 ? 3 : 2);
    const elimSet = new Set(this.eliminatedSeatIds.map((e) => e.trim().toLowerCase()));
    const candidates: BroadcastDualMonitorFeedItem[] = [];
    const seenMascots = new Set<string>();
    const addByKey = (rawKey: string | null | undefined) => {
      if (candidates.length >= maxCount) return;
      const k = String(rawKey ?? '').trim().toLowerCase();
      if (!k || elimSet.has(k) || !isDistinctNonHumanRivalId(k)) return;
      if (k === 'dealer' && req.gameId === 'blackjack') return;
      const entry = this.lastSeatTelemetryById[k];
      if (!entry) return;
      const mKey = String(entry.mascotId).toLowerCase();
      if (seenMascots.has(mKey)) return;
      seenMascots.add(mKey);
      candidates.push({
        seatId: k,
        mascotId: entry.mascotId,
        name: entry.name,
        statLine: entry.heartRateBpm ? `♥ ${entry.heartRateBpm} BPM · LIVE` : 'WATCHING LIVE',
        askButtonLabel: '',
        isTargetable: false,
        isSelected: false,
      });
    };
    for (const s of req.preferredSeatIds ?? []) {
      addByKey(s);
    }
    for (const k of Object.keys(this.lastSeatTelemetryById)) {
      if (candidates.length >= maxCount) break;
      addByKey(k);
    }
    if (candidates.length < 2) return null;
    // [C4 Live Catch `c4_02` / `c4_03`]: Keep chosen monitors in rock-steady canonical left-to-right table order
    // (`west -> north -> east`) so Folded Camille NEVER jumps from Slot 5 into Slot 1 on POV exit or rotation!
    const seatOrderIdx = (seatId: string): number => {
      const i = CANONICAL_STUDIO_SEAT_ORDER.indexOf(seatId.trim().toLowerCase());
      return i >= 0 ? i : 99;
    };
    candidates.sort((a, b) => seatOrderIdx(a.seatId) - seatOrderIdx(b.seatId));
    const mounted = this.setDualMonitorFeeds({
      gameId: req.gameId,
      mode: 'reaction_strip',
      promptTitle: 'TABLE WATCH',
      networkLabel: 'CPC TV',
      feeds: candidates,
    });
    if (mounted) {
      this.budgetDistinctEightCams.add('cam_4_dual_table_watch');
      this.setTvLowerThird(
        {
          cameraId: 'cam_4_dual_table_watch',
          cameraTag: 'CAM 4 · TABLE WATCH',
          kicker: req.kicker ?? 'DUAL 0° REACTION CAM',
          headline: req.headline ?? `${candidates[0].name} & ${candidates[1].name} LIVE`,
          metaBadge: '2 FEEDS',
          tone: 'cobalt',
          durationMs: 2200,
        },
        nowMs,
      );
    }
    return mounted;
  }

  private resolveCurrentControlRoomCameraId(): BroadcastControlRoomCameraId {
    if (this.activeViewMode === 'overhead') {
      return 'cam_b_overhead_felt';
    }
    const tc = this.tableCam.getSnapshot();
    const preset = this.camera.shotRequest?.preset ?? this.camera.cutawayKind;
    return classifyControlRoomCameraId({
      preset,
      splitActive: Boolean(this.activeSplitScreen?.active),
      dualMonitorsActive: Boolean(this.dualMonitors?.active),
      tableCamActive: tc.active,
      isSingleRival1v1: this.lastKnownActiveRivalCount <= 1,
    });
  }

  private accumulateCameraBudget(nowMs: number): BroadcastControlRoomCameraId {
    const currentCamId = this.resolveCurrentControlRoomCameraId();
    if (!Number.isFinite(nowMs)) return currentCamId;
    const hasLiveShotState = Boolean(
      this.camera.directorOwned ||
        this.camera.cutawayKind !== null ||
        this.activeSplitScreen?.active ||
        this.dualMonitors?.active,
    );
    // [Lead Candidate #3 Catch (`BroadcastDirector.ts:7311-7340`)]: Gate BOTH airtime billing AND `budgetCutCount`
    // strictly on `shouldBillActiveSample` so Lobby / Showdown-idle / released `null` frames NEVER stall on a prior
    // `budgetActiveCamId` (which previously caused `151s` runaway billing and `cutCount=1679`!).
    const shouldBillActiveSample =
      this.prefs.cameraIntensity !== 'steady' &&
      this.activeViewMode === 'tv_broadcast' &&
      hasLiveShotState &&
      !this.showdown?.active;
    if (shouldBillActiveSample && Number.isFinite(this.budgetLastSampleAtMs) && nowMs > this.budgetLastSampleAtMs) {
      // Cap single-step delta at 5s so backgrounded browser tabs never skew airtime ratios.
      const deltaMs = Math.min(5000, nowMs - this.budgetLastSampleAtMs);
      switch (this.budgetActiveCamId) {
        case 'cam_a_iso_0deg':
          this.budgetCamAMs += deltaMs;
          break;
        case 'cam_b_overhead_felt':
          this.budgetCamBMs += deltaMs;
          break;
        case 'cam_c_split_or_dual':
          this.budgetCamCMs += deltaMs;
          break;
        default:
          this.budgetCamDMs += deltaMs;
          break;
      }
    }
    if (shouldBillActiveSample) {
      if (Number.isFinite(this.budgetLastSampleAtMs) && currentCamId !== this.budgetActiveCamId) {
        this.budgetCutCount += 1;
      }
      this.budgetActiveCamId = currentCamId;
      this.budgetDistinctEightCams.add(this.resolveCurrentEightCameraId());
    }
    this.budgetLastSampleAtMs = nowMs;
    return currentCamId;
  }

  public getCameraBudgetTelemetry(nowMs?: number): BroadcastCameraBudgetTelemetry {
    const activeCameraId =
      nowMs !== undefined ? this.accumulateCameraBudget(nowMs) : this.resolveCurrentControlRoomCameraId();
    const total = this.budgetCamAMs + this.budgetCamBMs + this.budgetCamCMs + this.budgetCamDMs;
    const primaryMs = this.budgetCamAMs + this.budgetCamBMs + this.budgetCamCMs;
    const primaryControlRoomPct =
      total > 0 ? Math.round((primaryMs / total) * 1000) / 10 : activeCameraId === 'cam_d_wide_establish' ? 0 : 100;
    const wideEstablishPct =
      total > 0 ? Math.round((this.budgetCamDMs / total) * 1000) / 10 : activeCameraId === 'cam_d_wide_establish' ? 100 : 0;
    const camAIsoPct =
      total > 0 ? Math.round((this.budgetCamAMs / total) * 1000) / 10 : activeCameraId === 'cam_a_iso_0deg' ? 100 : 0;
    const camBOverheadPct =
      total > 0
        ? Math.round((this.budgetCamBMs / total) * 1000) / 10
        : activeCameraId === 'cam_b_overhead_felt'
          ? 100
          : 0;
    const camCSplitOrDualPct =
      total > 0
        ? Math.round((this.budgetCamCMs / total) * 1000) / 10
        : activeCameraId === 'cam_c_split_or_dual'
          ? 100
          : 0;
    const camDWidePct = wideEstablishPct;
    const fourBandBalanced =
      total >= 6000
        ? camAIsoPct >= 30 && camBOverheadPct <= 35 && camCSplitOrDualPct >= 15 && camDWidePct <= 5
        : camDWidePct <= 5;
    const distinctCamerasUsed = Array.from(this.budgetDistinctEightCams);
    return {
      totalTrackedMs: Math.round(total),
      camAIsoMs: Math.round(this.budgetCamAMs),
      camBOverheadFeltMs: Math.round(this.budgetCamBMs),
      camCSplitOrDualMs: Math.round(this.budgetCamCMs),
      camDWideEstablishMs: Math.round(this.budgetCamDMs),
      primaryControlRoomPct,
      wideEstablishPct,
      camAIsoPct,
      camBOverheadPct,
      camCSplitOrDualPct,
      camDWidePct,
      fourBandBalanced,
      splitActivations: this.budgetSplitActivations,
      activeCameraId,
      activeEightCamId: this.resolveCurrentEightCameraId(),
      distinctCamerasUsed,
      distinctCamerasCount: distinctCamerasUsed.length,
      cutCount: this.budgetCutCount,
      preActionThinkHoldsCount: this.budgetPreActionThinkHolds,
      lastPreActionThinkMs: Math.round(this.budgetLastPreActionThinkMs),
      stickyStageActive:
        this.heroParticipationState === 'active' &&
        this.stickyStageKind !== null &&
        (nowMs === undefined || nowMs < this.stickyStageLockedUntilMs),
      stickyHoldRemainingMs:
        nowMs !== undefined ? Math.max(0, Math.round(this.stickyStageLockedUntilMs - nowMs)) : 0,
      midTurnRoutineCutCount: this.midTurnRoutineCutCount,
      goFishTwoBeatTransitions: this.goFishTwoBeatTransitions,
    };
  }

  /**
   * Phase-2 4-Beat Straight-On `0°` Multi-Camera TV Control Room Switcher (`requestControlRoomBeat`):
   * - ZERO camera-on-a-stick flying swings (hard `0ms` TV control-room cuts between 4 locked cameras).
   * - `iso_actor_0deg` (Cam A): Cuts to Straight-On `0°` Active-Rival Iso BEFORE CPU plays, protecting the
   *   full `preActionThinkMs` (`650–2,800ms`) + `postActionHoldMs` so rivals visibly think before acting!
   * - `overhead_felt` / `pip_react` (Cam B): Crisp Overhead Felt Action Cam (`48°–62°`) + Live `~96×96` `0°` Brass PiP.
   * - `split_duel` (Cam C): Symmetrical `0°` Art-Deco Split-Screen / Dual Monitors.
   * - `wide_rare` (Cam D): Hard-capped `1.2–1.8s` intro/deal context ONLY, mechanically redirected to Cam B
   *   whenever wide airtime reaches `>= 14%` (guaranteeing `>= 85%` Cam A/B/C vs `<= 15%` Cam D!).
   */
  public requestControlRoomBeat(
    req: BroadcastControlRoomBeatRequest,
    nowMs: number,
  ): BroadcastCameraDecision {
    this.getCameraState(nowMs);
    this.accumulateCameraBudget(nowMs);
    if (req.gameId) {
      this.lastKnownGameId = req.gameId;
    }
    if (typeof req.activeRivalCount === 'number' && Number.isFinite(req.activeRivalCount)) {
      this.lastKnownActiveRivalCount = Math.max(0, Math.round(req.activeRivalCount));
    }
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
        cooldownRemainingMs: 0,
      };
    }
    if (typeof req.beatSeq === 'number' && req.beatSeq >= 0 && req.beatSeq === this.lastControlRoomBeatSeq) {
      return {
        accepted: false,
        reason: 'calm_hold_preserved',
        tier: this.camera.tier,
        cutawayKind: this.camera.cutawayKind,
        directorOwned: this.camera.directorOwned,
        shotRequest: this.camera.shotRequest ? { ...this.camera.shotRequest } : null,
        leanDeg: 0,
        cooldownRemainingMs: Math.max(0, this.camera.activeUntilMs - nowMs),
      };
    }
    // [Stage 3.1 #4 WORST Un-Kill Split-Screens]: Protect active dramatic Split-Screen through its
    // `splitScreenProtectedHoldUntilMs` (`2.4–3.2s` read window, 1-tap dismissible via `dismissActiveSplitScreen()`),
    // then clear cleanly on Hero turn once the dramatic hold finishes!
    if (
      req.isHeroDecision &&
      this.activeSplitScreen?.active &&
      !this.isHeroCommittedRunoutSplit() &&
      nowMs >= this.splitScreenProtectedHoldUntilMs
    ) {
      this.activeSplitScreen = null;
      this.splitScreenProtectedHoldUntilMs = 0;
      this.protectedShotUntilMs = 0;
      this.protectedMicroWinUntilMs = 0;
      if (this.camera.cutawayKind === 'split_screen_duel' || this.camera.shotRequest?.preset === 'split_screen_duel') {
        const cleanPreset: DirectorShotPreset =
          (req.activeRivalCount ?? this.lastKnownActiveRivalCount) >= 2 && req.gameId !== 'blackjack'
            ? 'overhead_felt_action'
            : 'iso_actor_0deg';
        this.camera = {
          ...this.camera,
          cutawayKind: cleanPreset,
          shotRequest: {
            preset: cleanPreset,
            ...(cleanPreset === 'overhead_felt_action' ? { steepTableOnlyOverhead: true } : { focusSeatOrId: 'north' }),
            yawOffsetRad: 0,
            cameraLanguage: 'tv_control_room_cut',
            shallowDofBokeh: false,
            bokehStrength01: 0,
            blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
            holdMs: 0,
          },
        };
      }
    }
    const microRemMs = this.getRemainingMicroWinLockMs(nowMs);
    if (!req.forcePreemptProtected && microRemMs > 0) {
      this.continuityBlockedAborts += 1;
      return {
        accepted: false,
        reason: 'protected_showcase_active',
        tier: this.camera.tier,
        cutawayKind: this.camera.cutawayKind,
        directorOwned: this.camera.directorOwned,
        shotRequest: null,
        leanDeg: 0,
        cooldownRemainingMs: microRemMs,
      };
    }
    // Protect active Beat 2 pre-action think pause from stray `wide_rare` or same-seat duplicate `iso_actor_0deg`,
    // while ALWAYS permitting Beat 3 action commits (`overhead_felt` / `pip_react` / `split_duel`) AND a brand-new
    // rival seat's Beat 1 `iso_actor_0deg` so zero motivated turns are ever delayed!
    const thinkRemMs = Math.max(0, this.activeControlRoomThinkUntilMs - nowMs);
    if (!req.forcePreemptProtected && thinkRemMs > 0) {
      const sameThinkingSeat =
        Boolean(this.activeControlRoomThinkSeatId) &&
        req.actorSeatId?.trim() === this.activeControlRoomThinkSeatId;
      if (req.kind === 'wide_rare' || (req.kind === 'iso_actor_0deg' && sameThinkingSeat)) {
        return {
          accepted: false,
          reason: 'calm_hold_preserved',
          tier: this.camera.tier,
          cutawayKind: this.camera.cutawayKind,
          directorOwned: this.camera.directorOwned,
          shotRequest: this.camera.shotRequest ? { ...this.camera.shotRequest } : null,
          leanDeg: 0,
          cooldownRemainingMs: thinkRemMs,
        };
      }
    }

    if (typeof req.beatSeq === 'number' && req.beatSeq >= 0) {
      this.lastControlRoomBeatSeq = req.beatSeq;
    }

    if (this.activeViewMode === 'head_turn_pov') {
      // Natural Seated Human Head-Turn POV: smoothly turn neck toward active rival, nod down to felt, or rest on Hero hand!
      if (req.isHeroDecision) {
        return this.requestHeadTurnPovGlance('hero_hand', nowMs);
      }
      if (req.kind === 'overhead_felt' || req.kind === 'wide_rare') {
        return this.requestHeadTurnPovGlance('felt_center', nowMs);
      }
      const seatCompassTarget: HeadTurnPovTargetKind =
        req.actorCompass && req.actorCompass !== 'south' ? req.actorCompass : 'north';
      return this.requestHeadTurnPovGlance(seatCompassTarget, nowMs, {
        focusSeatOrId: req.actorSeatId ?? null,
      });
    }

    const paceScale = PACE_PRESET_MULTIPLIERS[this.prefs.pacePreset];
    const currentBudget = this.getCameraBudgetTelemetry(nowMs);

    // Full-Remake `95/5` + Stage 4 Anti-Flat-Full-Table Law: NEVER linger on wide flat full-table rows (`<= 5%` wide,
    // `0%` mid-hand!) and route `'diagonal_split'` / `triggerDiagonalSplit` cleanly to first-class WebGL2 diagonal split!
    let effectiveKind: BroadcastControlRoomBeatKind = req.triggerDiagonalSplit ? 'diagonal_split' : req.kind;
    const requestedDiagonalSplit = effectiveKind === 'diagonal_split' || req.splitLayout === 'diagonal';
    if (effectiveKind === 'diagonal_split') {
      effectiveKind = 'split_duel';
    }
    // [EMERGENCY PRODUCER RED ALERT — 0% WIDE 5-CARDBOARD-CUTOUT SHOTS IN TV MODE FOREVER]:
    // Ban `wide_rare` (`master_establishing`) UNCONDITIONALLY on ALL multi-rival tables (`>= 2` rivals) and
    // ALL `poker_holdem` / `blackjack` matches in `tv_broadcast` mode (NOT even a 1-second cold-open!).
    const wideBannedMultiSeat =
      this.activeViewMode === 'tv_broadcast' &&
      ((req.activeRivalCount ?? this.lastKnownActiveRivalCount) >= 2 ||
        req.gameId === 'poker_holdem' ||
        req.gameId === 'blackjack');
    if (
      effectiveKind === 'wide_rare' &&
      (wideBannedMultiSeat ||
        this.budgetWideUsedThisHand ||
        currentBudget.totalTrackedMs >= 3500 ||
        (currentBudget.totalTrackedMs > 0 &&
          currentBudget.wideEstablishPct >= TV_CONTROL_ROOM_WIDE_MAX_SHARE_PCT - 1))
    ) {
      effectiveKind = 'overhead_felt';
    }

    // [BUG-RM1-08 + Auditor `[BUG-S6-C1-04]` Portrait Blackjack Sticky Lock]:
    // On Blackjack, NEVER cut main camera onto side tablemates OR pop `HECTOR ♥88` PiP cutaways while Dealer
    // `iso_actor_0deg` is already locked — stay rock-solid 0° on Dealer + Felt (`0` mid-hand cuts!).
    const isDealerSeat =
      req.actorCompass === 'north' ||
      /dealer|^north$/i.test(String(req.actorSeatId ?? '').trim());
    if (
      req.gameId === 'blackjack' &&
      !req.forcePreemptProtected &&
      this.camera.cutawayKind === 'iso_actor_0deg' &&
      this.camera.directorOwned &&
      !this.activeSplitScreen?.active &&
      effectiveKind !== 'split_duel'
    ) {
      this.pipFeed = null;
      this.stickyStageKind = 'iso_0deg_locked';
      if (nowMs > 0) this.stickyStageLockedUntilMs = Math.max(this.stickyStageLockedUntilMs, nowMs + STAGE6_STICKY_STAGE_HOLD_MS);
      return {
        accepted: true,
        reason: 'calm_hold_preserved',
        tier: this.camera.tier,
        cutawayKind: this.camera.cutawayKind,
        directorOwned: this.camera.directorOwned,
        shotRequest: this.camera.shotRequest ? { ...this.camera.shotRequest } : null,
        leanDeg: 0,
        cooldownRemainingMs: 0,
      };
    }
    if (req.gameId === 'blackjack' && effectiveKind === 'iso_actor_0deg' && !isDealerSeat) {
      effectiveKind = 'overhead_felt';
    }

    // [Stage 3.1 #3 & #4 WORST — 4-Band Televised Showrunner State Machine]:
    // 1. Blackjack Dealer Turn / Reveal ALWAYS cuts to a dramatic Top/Bottom `0°` Dealer-vs-Felt Split-Screen!
    // 2. Track active non-eliminated contender for Turn/River Split-Screens.
    // 3. Kill empty-felt overhead snaps on passive CPU Folds/Checks/Stands (`-> iso_actor_0deg` with action stamp!).
    // 4. Promote CPU aggressive commits (`RAISE`/`BET`/`ALL-IN`/`WILD`/`KNOCK`) AND budget-starved rival beats
    //    into `split_duel` (`camC`, `20–30%` target), and hold `camB <= 35%` (`overheadSaturated > 28%` / `>= 1` streak)!
    const isWideCtrlViewport =
      tc.orientation === 'landscape' ||
      (tc.viewportWidth >= 900 && tc.viewportWidth > tc.viewportHeight);
    const hasActorSeatForPromote = isDistinctNonHumanRivalId(req.actorSeatId);
    if (
      hasActorSeatForPromote &&
      !this.eliminatedSeatIds.some((e) => e.toLowerCase() === req.actorSeatId!.trim().toLowerCase())
    ) {
      this.lastActiveContenderSeatId = req.actorSeatId!.trim();
      if (req.actorMascotId) {
        this.lastActiveContenderMascotId = req.actorMascotId;
      }
    }
    const canPromoteActorMainCam =
      hasActorSeatForPromote && !(req.gameId === 'blackjack' && !isDealerSeat);
    const actionSignalText = `${req.actionStampLabel ?? ''} ${req.reactionStatusLabel ?? ''}`.trim();
    const isAggressiveCommit =
      req.gameId !== 'blackjack' &&
      /\b(raise|re-?raise|3-?bet|bet|all[- ]?in|shove|wild|knock|gin|steal|war|bust|double)\b|q♠/i.test(
        actionSignalText,
      );
    const isPassiveNoBoardCommit =
      /\b(fold|muck|check|pass|stand|stay|skip)\b/i.test(actionSignalText);
    const splitCooldownReady = this.getSplitScreenCooldownRemainingMs(nowMs) === 0;
    const isBlackjackDealerRevealBeat =
      req.gameId === 'blackjack' &&
      isDealerSeat &&
      !req.isHeroDecision &&
      (req.blackjackPhase === 'dealer_turn' ||
        /dealer.*(reveal|hit|turn|flip|peek)/i.test(String(req.actionStampLabel ?? '')));
    // [Gameplay + Lead C5 P0 `c5_08b_park_poker6max_flop_l998.png`]:
    // On 5P/6-Max Hold'em (`activeRivalCount >= 4`) in TV mode, NEVER let routine CPU beats (`CHECK`/`CALL`/`FOLD`/
    // routine `BET`/`RAISE`) drop out of the 5-Up Studio Monitor Wall onto full-screen `iso_actor_0deg` (which exposes
    // all 5 sliced cardboard cutouts at screen edges!). Keep 5P/6-Max routine beats on Steep Overhead + 5-Up Studio
    // Monitors (`● ON AIR` spotlighting the acting rival!) and reserve full-screen cuts ONLY for climax Splits/Triptychs!
    const ctrlRivalCountEarly = req.activeRivalCount ?? this.lastKnownActiveRivalCount;
    const isHeroSpectatingInCtrl = this.heroParticipationState !== 'active';
    const isPhysicalCtrlDuelException =
      isBlackjackDealerRevealBeat ||
      /\bALL[- ]?IN\b/i.test(actionSignalText) ||
      req.splitReason === 'poker_allin_showdown' ||
      req.splitReason === 'poker_hero_allin_runout' ||
      req.splitReason === 'old_maid_final_two' ||
      req.splitReason === 'war_tie_duel';
    const isClimaxUnthrottledSplitEarly =
      isPhysicalCtrlDuelException ||
      (isHeroSpectatingInCtrl && (requestedDiagonalSplit || Boolean(req.forcePreemptProtected)));
    // [Stage 6 Law 1 — STICKY STAGE / ZERO-PING-PONG CAMERA LAW]:
    // During active human play (`!isHeroSpectatingInCtrl`), once multi-rival games (`Hold'em`, `Hearts`, `Crazy Eights`)
    // are on Studio Monitors (`2-Up/3-Up/5-Up`) + Overhead Felt, stay 100% LOCKED across ALL routine plays — NEVER jumping
    // `Overhead -> Iso -> Rail -> Macro -> Overhead` mid-turn! Active rival highlights cleanly via bold golden `ON AIR` frame!
    const isStage6ClimaxBreak =
      (isPhysicalCtrlDuelException && !isBlackjackDealerRevealBeat) ||
      Boolean(req.forcePreemptProtected) ||
      req.splitReason === 'hearts_qspade_faceoff' ||
      req.splitReason === 'gin_knock_duel';
    const isAlreadyOnStudioWall = Boolean(
      this.dualMonitors?.active &&
        this.dualMonitors.mode === 'studio_strip' &&
        this.camera.cutawayKind === 'overhead_felt_action',
    );
    const lockMultiRivalStickyStage =
      !isHeroSpectatingInCtrl &&
      this.activeViewMode === 'tv_broadcast' &&
      ctrlRivalCountEarly >= 2 &&
      req.gameId !== 'blackjack' &&
      req.gameId !== 'go_fish' &&
      req.gameId !== 'old_maid' &&
      !isStage6ClimaxBreak &&
      isAlreadyOnStudioWall;
    const allowPlate15SixMaxIso = Boolean(
      isHeroSpectatingInCtrl &&
        !req.isHeroDecision &&
        canPromoteActorMainCam &&
        (isAggressiveCommit || req.thinkingTier === 'tank') &&
        this.calmMonitorConsecutiveBeats >= 1,
    );
    const lockSixMaxStudioWall =
      lockMultiRivalStickyStage ||
      (req.gameId === 'poker_holdem' &&
        ctrlRivalCountEarly >= 2 &&
        !isHeroSpectatingInCtrl &&
        !req.forcePreemptProtected &&
        (isWideCtrlViewport || Boolean(req.isHeroDecision)) &&
        this.activeViewMode === 'tv_broadcast' &&
        !isClimaxUnthrottledSplitEarly) ||
      (req.gameId === 'poker_holdem' &&
        ctrlRivalCountEarly >= 4 &&
        this.activeViewMode === 'tv_broadcast' &&
        !isClimaxUnthrottledSplitEarly &&
        !allowPlate15SixMaxIso);
    if (lockSixMaxStudioWall && (effectiveKind === 'iso_actor_0deg' || effectiveKind === 'pip_react')) {
      effectiveKind = 'overhead_felt';
    } else if (allowPlate15SixMaxIso && (effectiveKind === 'overhead_felt' || effectiveKind === 'pip_react')) {
      effectiveKind = 'iso_actor_0deg';
    }
    if (isBlackjackDealerRevealBeat) {
      // [Stage 6 Law 1 — Zero Blackjack Dealer Ping-Pong]: Keep active Blackjack locked calmly on straight-on `0°`
      // Dealer (`iso_actor_0deg`) through hole-flip & draws (`0` bounce cuts!) unless an explicit split duel is forced!
      const forceBjSplit =
        Boolean(req.forcePreemptProtected) ||
        req.kind === 'split_duel' ||
        req.kind === 'diagonal_split' ||
        Boolean(req.triggerDiagonalSplit);
      effectiveKind = forceBjSplit && splitCooldownReady ? 'split_duel' : 'iso_actor_0deg';
    } else if (
      isHeroSpectatingInCtrl &&
      !lockSixMaxStudioWall &&
      req.isHeroDecision &&
      canPromoteActorMainCam &&
      (effectiveKind === 'overhead_felt' || effectiveKind === 'pip_react') &&
      isAggressiveCommit &&
      splitCooldownReady &&
      currentBudget.camCSplitOrDualPct < 24 &&
      this.budgetSplitActivations < 4
    ) {
      // Spectating dramatic rival Raise/Bet -> crisp dismissible `rival_vs_felt` Split-Screen!
      effectiveKind = 'split_duel';
    } else if (
      isHeroSpectatingInCtrl &&
      !lockSixMaxStudioWall &&
      !req.isHeroDecision &&
      canPromoteActorMainCam &&
      (effectiveKind === 'overhead_felt' || effectiveKind === 'pip_react' || effectiveKind === 'iso_actor_0deg')
    ) {
      const isExplicitPreActionThinkIso =
        effectiveKind === 'iso_actor_0deg' &&
        typeof req.preActionThinkMs === 'number' &&
        req.preActionThinkMs > 0;
      const needsSplitVariety =
        !isExplicitPreActionThinkIso &&
        splitCooldownReady &&
        this.budgetSplitActivations < 4 &&
        (isAggressiveCommit ||
          (currentBudget.totalTrackedMs >= 3000 &&
            currentBudget.camCSplitOrDualPct < 18 &&
            (req.thinkingTier === 'tank' ||
              req.thinkingTier === 'medium' ||
              this.budgetSplitActivations === 0 ||
              this.consecutiveOverheadBeats >= 1)));
      const passiveStayOnFace =
        (effectiveKind === 'overhead_felt' || effectiveKind === 'pip_react') &&
        isPassiveNoBoardCommit &&
        (!isWideCtrlViewport || currentBudget.camBOverheadPct > 28);
      const overheadSaturated =
        (currentBudget.totalTrackedMs >= 4000 && currentBudget.camBOverheadPct > 21) ||
        this.consecutiveOverheadBeats >= 1;
      if (passiveStayOnFace) {
        effectiveKind = 'iso_actor_0deg';
      } else if (needsSplitVariety && currentBudget.camCSplitOrDualPct < 24) {
        effectiveKind = 'split_duel';
      } else if ((effectiveKind === 'overhead_felt' || effectiveKind === 'pip_react') && (overheadSaturated || isAggressiveCommit)) {
        effectiveKind = 'iso_actor_0deg';
      }
    }
    // [Stage 6 Law 1 — 2P / Dealer Sticky `0°` Lock]:
    // On 2-player & Dealer tables (`Blackjack`, `Gin Rummy`, `Classic War`, `2P Old Maid`), stay 100% LOCKED on
    // straight-on `0°` `iso_actor_0deg` through routine play — NEVER bounce to `overhead_felt` / `table_rail_pot` / `macro_card_reveal`!
    const isTwoPlayerOrDealerTable =
      !isHeroSpectatingInCtrl &&
      !isStage6ClimaxBreak &&
      this.activeViewMode === 'tv_broadcast' &&
      (ctrlRivalCountEarly <= 1 ||
        req.gameId === 'blackjack' ||
        req.gameId === 'gin_rummy' ||
        req.gameId === 'classic_war');
    if (
      isTwoPlayerOrDealerTable &&
      (effectiveKind === 'overhead_felt' ||
        effectiveKind === 'pip_react' ||
        effectiveKind === 'table_rail_pot' ||
        effectiveKind === 'macro_card_reveal')
    ) {
      effectiveKind = 'iso_actor_0deg';
      this.stickyStageKind = 'iso_0deg_locked';
      if (nowMs > 0) this.stickyStageLockedUntilMs = Math.max(this.stickyStageLockedUntilMs, nowMs + STAGE6_STICKY_STAGE_HOLD_MS);
    }
    // [Stage 6 Law 1 — Multi-Rival Zero-Cut Sticky Preservation]:
    // If multi-rival Studio Monitors + Overhead Felt are ALREADY mounted on routine active play, keep the camera
    // 100% STILL (`0` cuts!) and simply glide the golden `ON AIR` highlight onto the acting rival!
    if (
      lockMultiRivalStickyStage &&
      effectiveKind === 'overhead_felt' &&
      this.camera.cutawayKind === 'overhead_felt_action' &&
      this.dualMonitors?.active &&
      this.dualMonitors.mode === 'studio_strip'
    ) {
      this.stickyStageKind = 'studio_monitors_overhead';
      if (nowMs > 0) this.stickyStageLockedUntilMs = Math.max(this.stickyStageLockedUntilMs, nowMs + STAGE6_STICKY_STAGE_HOLD_MS);
      this.calmMonitorConsecutiveBeats += 1;
      if (req.gameId) {
        this.activateStudioMonitorsForMatch(
          {
            gameId: req.gameId,
            activeSeatId: isDistinctNonHumanRivalId(req.actorSeatId) ? req.actorSeatId : null,
            activeActionLabel: req.actionStampLabel ?? null,
            emitLowerThird: false,
          },
          nowMs,
        );
      }
      return {
        accepted: true,
        reason: 'calm_hold_preserved',
        tier: this.camera.tier,
        cutawayKind: this.camera.cutawayKind,
        directorOwned: this.camera.directorOwned,
        shotRequest: this.camera.shotRequest,
        leanDeg: 0,
        cooldownRemainingMs: 0,
      };
    }

    // [Stage 3.1 Seed-Independent 4-Band Guard + Stage 5 `#7` Active-Hero Calm Lock]:
    // 1. While Hero is actively playing (`!isHeroSpectatingInCtrl`), NEVER let routine mid-hand `split_duel` /
    //    `diagonal_split` fire unless it is a true physical duel exception (BJ Dealer Reveal, ALL-IN, Old Maid Final-2, War Tie)!
    // 2. When spectating, cap non-climax splits once `camC >= 27%` or `splitActivations >= 4` so 4-band balance holds!
    const isClimaxUnthrottledSplit =
      isPhysicalCtrlDuelException ||
      (isHeroSpectatingInCtrl && (requestedDiagonalSplit || Boolean(req.forcePreemptProtected)));
    if (effectiveKind === 'split_duel' && !isHeroSpectatingInCtrl && !isPhysicalCtrlDuelException) {
      const hasMonitors =
        ctrlRivalCountEarly >= 2 &&
        req.gameId !== 'blackjack' &&
        this.countAvailableStudioMonitorRivals(req.gameId) >= 2;
      effectiveKind = hasMonitors ? 'overhead_felt' : canPromoteActorMainCam ? 'iso_actor_0deg' : 'overhead_felt';
    } else if (
      effectiveKind === 'split_duel' &&
      !isClimaxUnthrottledSplit &&
      (currentBudget.camCSplitOrDualPct >= 27 || this.budgetSplitActivations >= 4)
    ) {
      effectiveKind = canPromoteActorMainCam ? 'iso_actor_0deg' : 'overhead_felt';
    }

    const ctrlRivalCount = req.activeRivalCount ?? this.lastKnownActiveRivalCount;
    const hasLiveStudioDeckInCtrl =
      ctrlRivalCount >= 2 &&
      req.gameId !== 'blackjack' &&
      this.countAvailableStudioMonitorRivals(req.gameId) >= 2;
    const isBlackjackPortraitIsoTurn =
      req.gameId === 'blackjack' &&
      !isBlackjackDealerRevealBeat &&
      (!isWideCtrlViewport || req.blackjackPhase === 'betting');
    const isPortraitPreflopHoldemCtrl =
      !isWideCtrlViewport &&
      ctrlRivalCount !== 2 &&
      !hasLiveStudioDeckInCtrl &&
      req.gameId === 'poker_holdem' &&
      (!this.momentum.pokerStreet || this.momentum.pokerStreet === 'preflop');
    const isPortraitOverheadSaturatedCtrl =
      !isWideCtrlViewport &&
      ctrlRivalCount !== 2 &&
      !hasLiveStudioDeckInCtrl &&
      req.gameId !== 'go_fish' &&
      currentBudget.totalTrackedMs >= 9000 &&
      currentBudget.camBOverheadPct > 22;
    const useSingleRival0degHeroTurn =
      isBlackjackPortraitIsoTurn ||
      (Boolean(req.isHeroDecision) &&
        (ctrlRivalCount <= 1 ||
          isPortraitPreflopHoldemCtrl ||
          isPortraitOverheadSaturatedCtrl));

    if (
      useSingleRival0degHeroTurn &&
      (effectiveKind === 'overhead_felt' || effectiveKind === 'iso_actor_0deg' || effectiveKind === 'pip_react')
    ) {
      // [BUG-P2-G1-01] Portrait Hero Decision Turn -> `iso_actor_0deg` (`focusSeatOrId: 'north'`), engaging Graphics'
      // `isPortrait02bHeroTurn` (`TableStage.ts:1366-1391`, `preserveFeltContext: true`, `fov: 43`) so North rival's
      // full face/ears + venue window/lanterns + table + Hero's curled hole cards all frame like `02b_TARGET`!
      this.activeControlRoomThinkUntilMs = 0;
      this.activeControlRoomThinkSeatId = null;
      this.activeSplitScreen = null;
      const shotRequest: BroadcastDirectorShotRequest = {
        preset: 'iso_actor_0deg',
        focusSeatOrId: 'north',
        yawOffsetRad: 0,
        cameraLanguage: 'tv_control_room_cut',
        shallowDofBokeh: false,
        bokehStrength01: 0,
        blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
        holdMs: 0,
      };
      const hasExplicitRx = isDistinctNonHumanRivalId(req.reactionSeatId);
      const isNorthRx =
        req.actorCompass === 'north' &&
        hasExplicitRx &&
        req.reactionSeatId!.trim() === req.actorSeatId?.trim();
      const pipSeatId =
        !isNorthRx && hasExplicitRx
          ? req.reactionSeatId!.trim()
          : !isNorthRx && req.actorCompass !== 'north' && isDistinctNonHumanRivalId(req.actorSeatId)
            ? req.actorSeatId!.trim()
            : null;
      const rxMatchesActor =
        hasExplicitRx &&
        isDistinctNonHumanRivalId(req.actorSeatId) &&
        req.reactionSeatId!.trim().toLowerCase() === req.actorSeatId!.trim().toLowerCase();
      const pipMascot = hasExplicitRx
        ? (req.reactionMascotId ?? (rxMatchesActor ? (req.actorMascotId ?? null) : null))
        : (req.actorMascotId ?? null);
      const canonicalPipName = resolveMascotDisplayName(pipMascot);
      const pipName = hasExplicitRx
        ? (req.reactionName &&
            (!canonicalPipName ||
              !req.actorMascotId ||
              pipMascot === req.actorMascotId ||
              req.reactionName.trim().toLowerCase() !==
                (resolveMascotDisplayName(req.actorMascotId) ?? '').toLowerCase())
            ? req.reactionName
            : canonicalPipName)
        : canonicalPipName;
      if (pipSeatId && pipMascot && pipName && ctrlRivalCount >= 2) {
        this.setPipReactionFeed(
          {
            seatId: pipSeatId,
            mascotId: pipMascot,
            name: pipName,
            statusLabel: req.reactionStatusLabel ?? 'WATCHING',
            mainSeatId: 'north',
            mainMascotId: null,
            heartRateBpm: req.reactionHeartRateBpm ?? null,
          },
          {
            mainSeatId: 'north',
            mainMascotId: null,
            activeRivalCount: ctrlRivalCount,
          },
        );
      } else {
        this.pipFeed = null;
      }
      this.camera = {
        ...this.camera,
        tier: 1,
        cutawayKind: 'iso_actor_0deg',
        directorOwned: true,
        focusSeatOrId: 'north',
        leanDeg: 0,
        activeUntilMs: 0,
        shotRequest,
      };
      this.accumulateCameraBudget(nowMs);
      this.audioBridge?.setCameraPerspectiveMix?.('overhead_felt', {
        seatOrId: pipSeatId,
        mascotId: pipMascot,
        transitionMs: 50,
      });
      return {
        accepted: true,
        reason: 'applied',
        tier: 1,
        cutawayKind: 'iso_actor_0deg',
        directorOwned: true,
        shotRequest,
        leanDeg: 0,
        cooldownRemainingMs: 0,
      };
    }

    // Explicit Cam 5 (`table_rail_pot`), Cam 6 (`macro_card_reveal`), or Cam 4 (`table_watch_dual`) direct beats:
    if (effectiveKind === 'table_rail_pot') {
      const potTxt =
        typeof this.gameBug?.pokerPotAmount === 'number' && this.gameBug.pokerPotAmount > 0
          ? `POT $${Math.round(this.gameBug.pokerPotAmount).toLocaleString('en-US')}`
          : null;
      return this.requestTableRailPotCam(
        {
          gameId: req.gameId,
          focusSeatOrId: req.actorSeatId ?? 'board',
          durationMs: req.postActionHoldMs ?? 1950,
          kicker: req.actionStampLabel?.trim() || 'TABLE RAIL LIVE',
          headline: potTxt ?? 'STAKES ON THE FELT',
          tone: 'gold',
        },
        nowMs,
      );
    }
    if (effectiveKind === 'macro_card_reveal') {
      return this.requestMacroCardRevealCam(
        {
          gameId: req.gameId,
          focusSeatOrId: req.actorSeatId ?? 'board',
          durationMs: req.postActionHoldMs ?? 1750,
          kicker: req.actionStampLabel?.trim() || 'CARD REVEAL',
          headline: req.reactionStatusLabel?.trim() || 'DECISIVE CARD ON THE FELT',
          tone: 'gold',
        },
        nowMs,
      );
    }

    if (effectiveKind === 'iso_actor_0deg' && isDistinctNonHumanRivalId(req.actorSeatId)) {
      // [Stage 6 Law 1]: On 2P/Dealer tables already locked on straight-on `0°` `iso_actor_0deg`, keep the camera
      // 100% STILL without re-cutting or firing noisy lower-thirds!
      if (
        isTwoPlayerOrDealerTable &&
        this.camera.cutawayKind === 'iso_actor_0deg' &&
        this.camera.directorOwned &&
        !this.activeSplitScreen?.active &&
        !this.dualMonitors?.active
      ) {
        this.stickyStageKind = 'iso_0deg_locked';
        if (nowMs > 0) this.stickyStageLockedUntilMs = Math.max(this.stickyStageLockedUntilMs, nowMs + STAGE6_STICKY_STAGE_HOLD_MS);
        return {
          accepted: true,
          reason: 'calm_hold_preserved',
          tier: this.camera.tier,
          cutawayKind: this.camera.cutawayKind,
          directorOwned: this.camera.directorOwned,
          shotRequest: this.camera.shotRequest,
          leanDeg: 0,
          cooldownRemainingMs: 0,
        };
      }
      // [Stage 6 Law 1]: On active multi-rival play, keep Studio Monitors locked (`8,000ms` sticky stage, ZERO beat cap!)
      const sinceLastActiveSwitchMs =
        nowMs > 0 && this.lastActivePlayLayoutSwitchAtMs > -900_000
          ? nowMs - this.lastActivePlayLayoutSwitchAtMs
          : Number.POSITIVE_INFINITY;
      const sinceLastShotMs =
        nowMs > 0 && this.lastShotAtMs > 0 ? nowMs - this.lastShotAtMs : Number.POSITIVE_INFINITY;
      if (
        this.heroParticipationState === 'active' &&
        !req.isHeroDecision &&
        req.gameId &&
        req.gameId !== 'blackjack' &&
        req.gameId !== 'go_fish' &&
        !isStage6ClimaxBreak &&
        this.dualMonitors?.active &&
        this.dualMonitors.feeds.length >= 2 &&
        this.dualMonitors.mode !== 'interactive_target' &&
        (lockMultiRivalStickyStage || sinceLastActiveSwitchMs < STAGE6_STICKY_STAGE_HOLD_MS || sinceLastShotMs < STAGE6_STICKY_STAGE_HOLD_MS)
      ) {
        this.stickyStageKind = 'studio_monitors_overhead';
        if (nowMs > 0) this.stickyStageLockedUntilMs = Math.max(this.stickyStageLockedUntilMs, nowMs + STAGE6_STICKY_STAGE_HOLD_MS);
        this.calmMonitorConsecutiveBeats += 1;
        this.activateStudioMonitorsForMatch(
          {
            gameId: req.gameId,
            activeSeatId: req.actorSeatId,
            activeActionLabel: req.actionStampLabel ?? null,
            emitLowerThird: false,
          },
          nowMs,
        );
        return {
          accepted: true,
          reason: 'calm_hold_preserved',
          tier: this.camera.tier,
          cutawayKind: this.camera.cutawayKind,
          directorOwned: this.camera.directorOwned,
          shotRequest: this.camera.shotRequest,
          leanDeg: 0,
          cooldownRemainingMs: 0,
        };
      }
      this.calmMonitorConsecutiveBeats = 0;
      if (nowMs > 0) {
        this.lastActivePlayLayoutSwitchAtMs = nowMs;
      }
      const rawThinkMs =
        req.kind !== 'iso_actor_0deg'
          ? 0
          : typeof req.preActionThinkMs === 'number' && Number.isFinite(req.preActionThinkMs)
            ? clamp(req.preActionThinkMs, 0, TV_PRE_ACTION_THINK_MAX_MS * 1.4)
            : req.thinkingTier === 'routine'
              ? 1250
              : req.thinkingTier === 'medium'
                ? 1900
                : TV_PRE_ACTION_THINK_TANK_MIN_MS;
      const defaultPostMs =
        req.thinkingTier === 'routine' ? 1450 : req.thinkingTier === 'medium' ? 1750 : 2100;
      const rawPostMs =
        typeof req.postActionHoldMs === 'number' && Number.isFinite(req.postActionHoldMs)
          ? clamp(req.postActionHoldMs, 1100, 3200)
          : defaultPostMs;
      // [Stage 3.1 #6 WORST Calm Human TV Pacing (`1.6–1.8×` calmer default `Broadcast`)]:
      // Give players real unhurried time to read who acted, watch the expression, and hear the full audio sting!
      const tierMinHoldMs =
        req.thinkingTier === 'routine'
          ? 1650
          : req.thinkingTier === 'medium'
            ? 2150
            : 2650;
      const totalHoldMs = Math.round(
        Math.max(tierMinHoldMs * paceScale, (rawThinkMs + rawPostMs) * paceScale),
      );
      const focusSeatId = req.actorSeatId!.trim();
      const actorMeta = this.resolveContenderTelemetryMeta(focusSeatId, req.actorMascotId);
      const actorLabelName =
        actorMeta.name || resolveMascotDisplayName(req.actorMascotId) || focusSeatId.toUpperCase();
      // [Stage 6 Law 1]: Only jump to `table_rail_pot_cam` when Hero is SPECTATING (NEVER hijack active routine raises!)
      if (
        isHeroSpectatingInCtrl &&
        !req.isHeroDecision &&
        isAggressiveCommit &&
        req.gameId !== 'blackjack' &&
        this.lastCpuActionCamVariant === 'iso'
      ) {
        this.lastCpuActionCamVariant = 'rail';
        const potLabel =
          typeof this.gameBug?.pokerPotAmount === 'number' && this.gameBug.pokerPotAmount > 0
            ? `POT $${Math.round(this.gameBug.pokerPotAmount).toLocaleString('en-US')}`
            : null;
        return this.requestTableRailPotCam(
          {
            gameId: req.gameId,
            focusSeatOrId: tc.orientation === 'portrait' ? 'board' : focusSeatId,
            durationMs: Math.min(2400, totalHoldMs),
            kicker: `${actorLabelName} · ${req.actionStampLabel?.trim() || 'PRESSES POT'}`,
            headline: potLabel ? `${potLabel} · STAKES LIVE` : `${actorLabelName} PRESSES`,
            metaBadge: actorMeta.heartRateBpm ? `♥ ${actorMeta.heartRateBpm} BPM` : null,
            tone: req.thinkingTier === 'tank' ? 'crimson' : 'gold',
          },
          nowMs,
        );
      }
      this.lastCpuActionCamVariant = 'iso';
      this.consecutiveOverheadBeats = 0;
      this.controlRoomIsoVariantCount += 1;
      if (req.actionStampLabel?.trim()) {
        this.setActionStamp(
          {
            actorName: actorLabelName,
            actionText: req.actionStampLabel.trim(),
            seatId: focusSeatId,
            tone: req.thinkingTier === 'tank' ? 'crimson' : 'gold',
            durationMs: Math.max(1800, totalHoldMs),
          },
          nowMs,
        );
        // [Stage 6 Law 3]: Suppress noisy `12px` `CAM 1 · LIVE ISO` lower-third whenever Hero Action Stage Plaque is live!
        if (!req.isHeroDecision && !this.activeActionStatement?.active) {
          this.setTvLowerThird(
            {
              cameraId: 'cam_1_iso_0deg',
              cameraTag: 'CAM 1 · LIVE ISO',
              kicker: actorMeta.subtitle ?? 'AT THE TABLE',
              headline: `${actorLabelName} · ${req.actionStampLabel.trim().toUpperCase()}`,
              metaBadge: actorMeta.heartRateBpm ? `♥ ${actorMeta.heartRateBpm} BPM` : null,
              tone: req.thinkingTier === 'tank' ? 'crimson' : 'gold',
              durationMs: Math.max(1800, totalHoldMs),
            },
            nowMs,
          );
        }
      }
      // [Stage 6 Law 1 + Auditor `BUG-S6-BASE-02` `s6b_06_gin.png`]:
      // NEVER zoom into `calm_tell_closeup` during active human play (hides Hero's 10-card Gin hand & causes Crazy 8s
      // mid-turn thrashing)! Reserve `calm_tell_closeup` strictly for high-tension spectating tank moments!
      const useTightTellCloseup =
        isHeroSpectatingInCtrl &&
        !req.isHeroDecision &&
        req.gameId !== 'blackjack' &&
        req.gameId !== 'gin_rummy' &&
        req.thinkingTier === 'tank';
      const isoPreset: DirectorShotPreset = useTightTellCloseup
        ? ('calm_tell_closeup' as DirectorShotPreset)
        : 'iso_actor_0deg';
      const isoStyleProfile = this.getTelevisedStyleRhythmProfile();
      const isoSpotlightDim = clamp(this.activeSpotlightDim01 + isoStyleProfile.spotlightBoost, 0, 0.92);
      const shotRequest: BroadcastDirectorShotRequest = {
        preset: isoPreset,
        ...(useTightTellCloseup ? { stage5Preset: 'calm_tell_closeup' as const } : {}),
        focusSeatOrId: focusSeatId,
        yawOffsetRad: 0,
        cameraLanguage: 'tv_control_room_cut',
        shallowDofBokeh: false,
        bokehStrength01: 0,
        ...(isoSpotlightDim > 0 ? { spotlightDim01: isoSpotlightDim } : {}),
        broadcastStyle: this.activeTvStyle,
        thinkingHoldMs: Math.round(rawThinkMs),
        blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
        holdMs: Math.round(totalHoldMs * isoStyleProfile.holdMul),
      };
      this.activeSplitScreen = null;
      this.dualMonitors = null;
      const isoRivalCount = req.activeRivalCount ?? this.lastKnownActiveRivalCount;
      let isoPipSeatId = isDistinctNonHumanRivalId(req.reactionSeatId)
        ? req.reactionSeatId!.trim()
        : null;
      let isoPipMascot = isoPipSeatId ? (req.reactionMascotId ?? null) : null;
      if (
        (!isoPipSeatId || isoPipSeatId.toLowerCase() === focusSeatId.toLowerCase()) &&
        isoRivalCount >= 2 &&
        req.gameId !== 'blackjack'
      ) {
        const focusMascotLower = String(req.actorMascotId ?? actorMeta.mascotId ?? '').trim().toLowerCase();
        const distinctWatcher = this.lastBiometricRivals.find((b) => {
          const sid = String(b.seatId ?? '').trim();
          if (!isDistinctNonHumanRivalId(sid)) return false;
          if (sid.toLowerCase() === focusSeatId.toLowerCase()) return false;
          if (this.eliminatedSeatIds.some((e) => e.toLowerCase() === sid.toLowerCase())) return false;
          const mLow = String(b.mascotId ?? '').trim().toLowerCase();
          if (focusMascotLower && mLow && mLow === focusMascotLower) return false;
          return true;
        });
        if (distinctWatcher) {
          isoPipSeatId = distinctWatcher.seatId.trim();
          isoPipMascot = distinctWatcher.mascotId ?? null;
        }
      }
      // [BUG-P2-S21-01 Guard] If caller passed `actorRivalMeta.name` as fallback for a DIFFERENT `reactionSeatId`,
      // derive the PiP label strictly from `reactionMascotId` so caption & 3D WebGL2 animal NEVER mismatch!
      const actorDisplayName = resolveMascotDisplayName(req.actorMascotId);
      const reactionDisplayName = resolveMascotDisplayName(isoPipMascot);
      const isoPipName =
        isoPipSeatId &&
        isoPipMascot &&
        req.actorMascotId &&
        isoPipMascot !== req.actorMascotId &&
        req.reactionName &&
        actorDisplayName &&
        req.reactionName.trim().toLowerCase() === actorDisplayName.toLowerCase()
          ? reactionDisplayName
          : (req.reactionName ?? reactionDisplayName);
      if (
        req.gameId !== 'blackjack' &&
        isoPipSeatId &&
        isoPipMascot &&
        isoPipName &&
        (req.activeRivalCount ?? this.lastKnownActiveRivalCount) >= 2
      ) {
        this.setPipReactionFeed(
          {
            seatId: isoPipSeatId,
            mascotId: isoPipMascot,
            name: isoPipName,
            statusLabel: req.reactionStatusLabel ?? 'WATCHING',
            mainSeatId: focusSeatId,
            mainMascotId: req.actorMascotId ?? null,
            heartRateBpm: req.reactionHeartRateBpm ?? null,
          },
          {
            mainSeatId: focusSeatId,
            mainMascotId: req.actorMascotId ?? null,
            activeRivalCount: req.activeRivalCount ?? this.lastKnownActiveRivalCount,
          },
        );
      } else {
        this.pipFeed = null;
      }
      if (rawThinkMs >= 400) {
        this.budgetPreActionThinkHolds += 1;
        this.budgetLastPreActionThinkMs = rawThinkMs;
      }
      // Protect the full pre-action think pause in `activeControlRoomThinkUntilMs` (without blocking Beat 3 commits
      // or a subsequent rival's fresh Beat 1 `iso_actor_0deg`!).
      this.activeControlRoomThinkUntilMs = rawThinkMs > 0 ? nowMs + Math.round(rawThinkMs) : 0;
      this.activeControlRoomThinkSeatId = rawThinkMs > 0 ? focusSeatId : null;
      this.lastPortraitCutAtMs = nowMs;
      this.lastPortraitFocusSeatId = focusSeatId;
      this.camera = {
        ...this.camera,
        tier: 1,
        cutawayKind: 'iso_actor_0deg',
        directorOwned: true,
        focusSeatOrId: focusSeatId,
        leanDeg: 0,
        activeUntilMs: nowMs + totalHoldMs,
        shotRequest,
      };
      this.accumulateCameraBudget(nowMs);
      this.audioBridge?.setCameraPerspectiveMix?.('iso_0deg', {
        seatOrId: focusSeatId,
        mascotId: req.actorMascotId ?? null,
        transitionMs: 50,
        thinkingTier:
          req.thinkingTier ??
          (rawThinkMs >= TV_PRE_ACTION_THINK_TANK_MIN_MS
            ? 'tank'
            : rawThinkMs >= 1100
              ? 'medium'
              : 'routine'),
        preActionThinkMs: Math.round(rawThinkMs),
      });
      return {
        accepted: true,
        reason: 'applied',
        tier: 1,
        cutawayKind: 'iso_actor_0deg',
        directorOwned: true,
        shotRequest,
        leanDeg: 0,
        cooldownRemainingMs: 0,
      };
    }

    if (effectiveKind === 'split_duel' && isDistinctNonHumanRivalId(req.actorSeatId)) {
      this.activeControlRoomThinkUntilMs = 0;
      this.activeControlRoomThinkSeatId = null;
      this.consecutiveOverheadBeats = 0;
      const hasSecondRival =
        !req.isHeroDecision &&
        isDistinctNonHumanRivalId(req.reactionSeatId) &&
        req.reactionSeatId!.trim().toLowerCase() !== req.actorSeatId!.trim().toLowerCase() &&
        req.gameId !== 'blackjack';
      const defaultSplitReason: SplitScreenDuelReason =
        req.splitReason ??
        (req.gameId === 'blackjack'
          ? 'blackjack_dealer_reveal'
          : req.gameId === 'old_maid'
            ? 'old_maid_final_two'
            : req.gameId === 'classic_war'
              ? 'war_tie_duel'
              : req.gameId === 'hearts'
                ? 'hearts_qspade_faceoff'
                : req.gameId === 'crazy_eights'
                  ? 'crazy_wild8_reversal'
                  : req.gameId === 'gin_rummy'
                    ? 'gin_knock_duel'
                    : req.gameId === 'go_fish'
                      ? hasSecondRival
                        ? 'rival_vs_rival_ask'
                        : 'go_fish_1v1_steal'
                      : hasSecondRival
                        ? 'poker_reraise_clash'
                        : 'poker_raise_faceoff');
      const splitHintPrimary = `${req.splitHeadline ?? ''} ${req.splitPrimaryTag ?? ''}`.trim();
      const primaryMeta = this.resolveContenderTelemetryMeta(
        req.actorSeatId!.trim(),
        req.actorMascotId,
        splitHintPrimary,
      );
      const actorDisplay =
        primaryMeta.name ||
        (isDealerSeat ? 'HOUSE DEALER' : req.actorSeatId!.trim().toUpperCase());
      const secondaryMeta = hasSecondRival
        ? this.resolveContenderTelemetryMeta(
            req.reactionSeatId!.trim(),
            req.reactionMascotId,
            req.splitSecondaryTag ?? req.reactionName ?? null,
          )
        : null;
      const reactionDisplay = hasSecondRival
        ? (req.reactionName ?? secondaryMeta?.name ?? req.reactionSeatId!.trim().toUpperCase())
        : 'YOUR HAND';
      const livePotLabel =
        typeof this.gameBug?.pokerPotAmount === 'number' && this.gameBug.pokerPotAmount > 0
          ? `POT $${Math.round(this.gameBug.pokerPotAmount).toLocaleString('en-US')}`
          : typeof this.gameBug?.blackjackBetAmount === 'number' && this.gameBug.blackjackBetAmount > 0
            ? `BET $${Math.round(this.gameBug.blackjackBetAmount).toLocaleString('en-US')}`
            : null;
      const actionLine = (req.actionStampLabel?.trim() || req.reactionStatusLabel?.trim() || '').toUpperCase();
      const primaryActionStack =
        actionLine && !/^(WATCHING|THINKING|POKER FACE|LIVE|IN ACTION|POT\s+\$[\d,]+)$/i.test(actionLine)
          ? actionLine
          : isAggressiveCommit
            ? 'RAISE'
            : undefined;
      const promoteCtrlTriptych = Boolean(
      hasSecondRival &&
        !req.splitLayout &&
        (this.activeTelevisedStyle === 'championship_wsop' || this.activeTelevisedStyle === 'studio_showtime') &&
        (defaultSplitReason === 'poker_reraise_clash' ||
          defaultSplitReason === 'poker_allin_showdown' ||
          defaultSplitReason === 'hearts_qspade_faceoff' ||
          defaultSplitReason === 'crazy_wild8_reversal'),
    );
    return this.requestSplitScreenDuel(
        {
          gameId: req.gameId,
          reason: defaultSplitReason,
          splitMode: hasSecondRival ? 'rival_vs_rival' : 'rival_vs_felt',
          splitLayout: promoteCtrlTriptych ? 'triptych' : (req.splitLayout ?? 'diagonal'),
          ...(promoteCtrlTriptych && hasSecondRival
            ? { triptychSeatIds: [req.actorSeatId!.trim(), req.reactionSeatId!.trim()] as [string, string] }
            : {}),
          focusSeatOrId: req.actorSeatId!.trim(),
          secondaryFocusSeatOrId: hasSecondRival ? req.reactionSeatId!.trim() : undefined,
          primaryMascotId: primaryMeta.mascotId ?? req.actorMascotId ?? undefined,
          secondaryMascotId: hasSecondRival ? (secondaryMeta?.mascotId ?? req.reactionMascotId ?? undefined) : undefined,
          primaryName: actorDisplay,
          primarySubtitle: primaryMeta.subtitle ?? undefined,
          primaryStackLabel: primaryActionStack,
          primaryBpm: primaryMeta.heartRateBpm ?? undefined,
          primaryBluffIndexLabel: primaryMeta.bluffIndexLabel ?? undefined,
          secondaryName: reactionDisplay,
          secondarySubtitle: hasSecondRival ? (secondaryMeta?.subtitle ?? undefined) : 'ACTION ON YOU',
          secondaryBpm: hasSecondRival ? (secondaryMeta?.heartRateBpm ?? req.reactionHeartRateBpm ?? undefined) : undefined,
          secondaryBluffIndexLabel: hasSecondRival ? (secondaryMeta?.bluffIndexLabel ?? undefined) : undefined,
          potLabel: livePotLabel ?? undefined,
          headline:
            req.splitHeadline ??
            (isAggressiveCommit && !req.splitReason
              ? /ALL[- ]?IN/i.test(actionLine)
                ? 'ALL-IN'
                : 'RAISE ACTION'
              : undefined),
          subHeadline: req.splitSubHeadline ?? (livePotLabel ? `${livePotLabel} · HEAD-TO-HEAD` : undefined),
          primaryTag:
            req.splitPrimaryTag ??
            (primaryActionStack ? `${actorDisplay.toUpperCase()} • ${primaryActionStack}` : `${actorDisplay.toUpperCase()} • LIVE`),
          secondaryTag:
            req.splitSecondaryTag ??
            (hasSecondRival ? `${reactionDisplay.toUpperCase()} • ${req.reactionStatusLabel ?? 'WATCHING'}` : 'YOUR TURN NEXT'),
          priority:
            req.gameId === 'blackjack' || req.thinkingTier === 'tank' || req.forcePreemptProtected
              ? 'P0'
              : 'P1',
          durationMs: Math.max(2400, req.postActionHoldMs ?? TV_SPLIT_SCREEN_HOLD_MS),
          forcePreemptProtected: req.forcePreemptProtected,
        },
        nowMs,
      );
    }

    if (effectiveKind === 'wide_rare') {
      // [Producer 5:39 PM Zero-Side-View 0° Broadcast Law]:
      // NEVER emit wide `master_establishing` in `tv_broadcast`! Route `wide_rare` cleanly onto Steep `overhead_felt_action`
      // + `0°` Studio Monitors (`>= 2` rivals) or straight-on `0°` `iso_actor_0deg` (`2P`), keeping `0%` oblique side seats!
      this.activeControlRoomThinkUntilMs = 0;
      this.activeControlRoomThinkSeatId = null;
      const holdMs = Math.round(
        clamp(req.postActionHoldMs ?? 1450, TV_CONTROL_ROOM_WIDE_HOLD_MIN_MS, TV_CONTROL_ROOM_WIDE_HOLD_MAX_MS),
      );
      this.budgetWideUsedThisHand = true;
      const useOverheadWall =
        this.activeViewMode === 'tv_broadcast' &&
        (ctrlRivalCount >= 2 || req.gameId === 'poker_holdem');
      const useZeroDegIso = this.activeViewMode === 'tv_broadcast' && !useOverheadWall;
      const resolvedWidePreset: DirectorShotPreset = useOverheadWall
        ? 'overhead_felt_action'
        : useZeroDegIso
          ? 'iso_actor_0deg'
          : 'master_establishing';
      const resolvedWideKind: BroadcastCutawayKind = useOverheadWall
        ? 'overhead_felt_action'
        : useZeroDegIso
          ? 'iso_actor_0deg'
          : 'master_establishing';
      const shotRequest: BroadcastDirectorShotRequest = {
        preset: resolvedWidePreset,
        ...(useZeroDegIso ? { focusSeatOrId: 'north' } : {}),
        ...(useOverheadWall ? { steepTableOnlyOverhead: true } : {}),
        yawOffsetRad: 0,
        cameraLanguage: 'tv_control_room_cut',
        shallowDofBokeh: false,
        bokehStrength01: 0,
        blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
        holdMs,
      };
      this.activeSplitScreen = null;
      this.pipFeed = null;
      if (useOverheadWall && req.gameId && req.gameId !== 'blackjack') {
        this.activateStudioMonitorsForMatch({ gameId: req.gameId, emitLowerThird: false }, nowMs);
      } else {
        this.dualMonitors = null;
      }
      this.camera = {
        ...this.camera,
        tier: 1,
        cutawayKind: resolvedWideKind,
        directorOwned: true,
        focusSeatOrId: useZeroDegIso ? 'north' : null,
        leanDeg: 0,
        activeUntilMs: nowMs + holdMs,
        shotRequest,
      };
      this.accumulateCameraBudget(nowMs);
      this.audioBridge?.setCameraPerspectiveMix?.(
        useOverheadWall ? 'overhead_felt' : useZeroDegIso ? 'iso_0deg' : 'wide_establish',
        {
          seatOrId: useZeroDegIso ? 'north' : null,
          mascotId: null,
          transitionMs: 60,
        },
      );
      return {
        accepted: true,
        reason: 'applied',
        tier: 1,
        cutawayKind: resolvedWideKind,
        directorOwned: true,
        shotRequest,
        leanDeg: 0,
        cooldownRemainingMs: 0,
      };
    }

    // Default / `overhead_felt` / `pip_react` -> Cam B TRUE Steep Above-Table Overhead (`58°–68°` table-only felt,
    // ZERO flat background row of animals!) + Bold `2.6×` `0°` Brass PiP (`#5 WORST`) with Hard Zero-Duplicate Law (`#2 WORST`)!
    this.activeControlRoomThinkUntilMs = 0;
    this.activeControlRoomThinkSeatId = null;
    this.consecutiveOverheadBeats += 1;
    const holdMs = req.isHeroDecision
      ? 0
      : Math.round(clamp(req.postActionHoldMs ?? 1750, TV_ANTI_JUMP_CUT_MIN_HOLD_MS, 3400) * paceScale);
    const shotRequest: BroadcastDirectorShotRequest = {
      preset: 'overhead_felt_action',
      yawOffsetRad: 0,
      cameraLanguage: 'tv_control_room_cut',
      steepTableOnlyOverhead: true,
      shallowDofBokeh: false,
      bokehStrength01: 0.0,
      blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
      holdMs,
    };
    this.activeSplitScreen = null;
    // [BUG-P2-S21-01 Guard] Strictly lock `pipSeatId`, `pipMascot`, and `pipName` to the SAME rival!
    const hasExplicitReactionSeat = isDistinctNonHumanRivalId(req.reactionSeatId);
    const hasDistinctActorSeat = isDistinctNonHumanRivalId(req.actorSeatId);
    const reactionMatchesActor =
      hasExplicitReactionSeat &&
      hasDistinctActorSeat &&
      req.reactionSeatId!.trim().toLowerCase() === req.actorSeatId!.trim().toLowerCase();
    const pipSeatId = hasExplicitReactionSeat
      ? req.reactionSeatId!.trim()
      : hasDistinctActorSeat
        ? req.actorSeatId!.trim()
        : null;
    const pipMascot = hasExplicitReactionSeat
      ? (req.reactionMascotId ?? (reactionMatchesActor ? (req.actorMascotId ?? null) : null))
      : hasDistinctActorSeat
        ? (req.actorMascotId ?? null)
        : null;
    const canonicalPipName = resolveMascotDisplayName(pipMascot);
    const pipName = hasExplicitReactionSeat
      ? (req.reactionName &&
          (!canonicalPipName ||
            !req.actorMascotId ||
            pipMascot === req.actorMascotId ||
            req.reactionName.trim().toLowerCase() !==
              (resolveMascotDisplayName(req.actorMascotId) ?? '').toLowerCase())
          ? req.reactionName
          : canonicalPipName)
      : canonicalPipName;
    // [Stage 3.1 #2 WORST Hard Zero-Duplicate Character PiP Law]:
    // Abolish blind `'felt_overhead'` guessing! Always check `this.visibleMainPassSeatIds` AND block
    // Portrait Blackjack Dealer PiP during dealer_turn/hand_over/betting or whenever Dealer is visible in main pass!
    const isPortraitBjDealerSuppressed =
      req.gameId === 'blackjack' &&
      tc.orientation === 'portrait' &&
      (req.blackjackPhase === 'dealer_turn' ||
        req.blackjackPhase === 'hand_over' ||
        req.blackjackPhase === 'betting' ||
        this.visibleMainPassSeatIds.some((s) => /^(north|dealer)$/i.test(s.trim())));
    // Stage 4 Majority (`>= 80%`) Straight-On `0°` Studio Multi-Monitors (2-Up for 3P, 3-Up for 4P+) across ALL
    // multi-rival games (Poker, Hearts, Crazy 8s, Old Maid, non-interactive Go Fish, Landscape/Desktop BJ)!
    // Eliminates the 60–80% empty table desert where 2 of 3 rivals disappeared completely!
    const tvShotVariant = this.activeTvDirectorSpec?.cameraShotVariant;
    const activeRivalTotal = req.activeRivalCount ?? this.lastKnownActiveRivalCount;
    const isForcedHeartsPlate14 = this.isHeartsPlate14StudioWallRequired(req.gameId, activeRivalTotal);
    const isForcedOldMaidWall = req.gameId === 'old_maid' && activeRivalTotal >= 2;
    const tvPrefersSingleFeedShowcase =
      !isForcedHeartsPlate14 &&
      !isForcedOldMaidWall &&
      (tvShotVariant === 'iso_tight_0deg' ||
        tvShotVariant === 'iso_macro_eyes' ||
        tvShotVariant === 'corner_pip_reaction' ||
        tvShotVariant === 'reaction_cutaway');
    const stylePrefersSinglePip = this.shouldUseSinglePipOverStudioWall(req.gameId, activeRivalTotal);
    const wantsStage4StudioMonitors =
      req.gameId &&
      req.gameId !== 'go_fish' &&
      !(req.gameId === 'blackjack' && (req.blackjackPhase === 'betting' || tc.orientation === 'portrait')) &&
      !(stylePrefersSinglePip && effectiveKind !== 'studio_monitors' && effectiveKind !== 'table_watch_dual') &&
      !(tvPrefersSingleFeedShowcase && effectiveKind !== 'studio_monitors' && effectiveKind !== 'table_watch_dual') &&
      activeRivalTotal >= 2 &&
      this.countAvailableStudioMonitorRivals(req.gameId) >= 2 &&
      (effectiveKind === 'studio_monitors' ||
        effectiveKind === 'table_watch_dual' ||
        effectiveKind === 'overhead_felt' ||
        effectiveKind === 'pip_react');
    if (wantsStage4StudioMonitors) {
      const mountedStudio = this.activateStudioMonitorsForMatch(
        {
          gameId: req.gameId!,
          activeSeatId: !req.isHeroDecision ? (req.actorSeatId ?? null) : null,
          activeActionLabel: !req.isHeroDecision ? (req.actionStampLabel ?? req.reactionStatusLabel ?? null) : null,
          preferredSeatIds: [req.actorSeatId, req.reactionSeatId],
          maxFeeds: Math.min(5, Math.max(2, activeRivalTotal)) as 2 | 3 | 4 | 5,
          emitLowerThird: effectiveKind === 'table_watch_dual',
        },
        nowMs,
      );
      if (mountedStudio) {
        this.pipFeed = null;
      }
    } else if (
      stylePrefersSinglePip &&
      (this.dualMonitors?.mode === 'studio_strip' || this.dualMonitors?.mode === 'reaction_strip')
    ) {
      this.dualMonitors = null;
    } else if (this.dualMonitors?.mode === 'reaction_strip' && req.isHeroDecision) {
      this.dualMonitors = null;
    }

    const fallbackHoldemPipEntry =
      !pipSeatId &&
      (req.gameId === 'poker_holdem' || stylePrefersSinglePip) &&
      (req.activeRivalCount ?? this.lastKnownActiveRivalCount) >= 2
        ? Object.entries(this.lastSeatTelemetryById).find(
            ([k]) =>
              isDistinctNonHumanRivalId(k) &&
              !this.eliminatedSeatIds.some((e) => e.trim().toLowerCase() === k),
          )
        : undefined;
    const resolvedPipSeatId = pipSeatId ?? fallbackHoldemPipEntry?.[0] ?? null;
    const resolvedPipMascot = pipMascot ?? fallbackHoldemPipEntry?.[1]?.mascotId ?? null;
    const resolvedPipName = pipName ?? fallbackHoldemPipEntry?.[1]?.name ?? null;
    const resolvedPipBpm =
      req.reactionHeartRateBpm ?? fallbackHoldemPipEntry?.[1]?.heartRateBpm ?? null;

    if (
      !this.dualMonitors?.active &&
      !isPortraitBjDealerSuppressed &&
      resolvedPipSeatId &&
      resolvedPipMascot &&
      resolvedPipName &&
      (req.activeRivalCount ?? this.lastKnownActiveRivalCount) >= 2
    ) {
      this.setPipReactionFeed(
        {
          seatId: resolvedPipSeatId,
          mascotId: resolvedPipMascot,
          name: resolvedPipName,
          statusLabel: req.reactionStatusLabel ?? 'WATCHING',
          mainSeatId: this.visibleMainPassSeatIds[0] ?? 'felt_overhead',
          mainMascotId: this.visibleMainPassMascotIds[0] ?? null,
          heartRateBpm: resolvedPipBpm,
          framingMode: 'front_0deg_headshot',
        },
        {
          mainSeatId: this.visibleMainPassSeatIds[0] ?? 'felt_overhead',
          mainMascotId: this.visibleMainPassMascotIds[0] ?? null,
          activeRivalCount: req.activeRivalCount ?? this.lastKnownActiveRivalCount,
        },
      );
    } else if (effectiveKind === 'overhead_felt' || isPortraitBjDealerSuppressed || this.dualMonitors?.active) {
      this.pipFeed = null;
    }
    this.camera = {
      ...this.camera,
      tier: 1,
      cutawayKind: 'overhead_felt_action',
      directorOwned: true,
      focusSeatOrId: isDistinctNonHumanRivalId(req.actorSeatId) ? req.actorSeatId!.trim() : null,
      leanDeg: 0,
      activeUntilMs: holdMs > 0 ? nowMs + holdMs : 0,
      shotRequest,
    };
    this.accumulateCameraBudget(nowMs);
    this.audioBridge?.setCameraPerspectiveMix?.('overhead_felt', {
      seatOrId: pipSeatId,
      mascotId: pipMascot,
      transitionMs: 50,
    });
    return {
      accepted: true,
      reason: 'applied',
      tier: 1,
      cutawayKind: 'overhead_felt_action',
      directorOwned: true,
      shotRequest,
      leanDeg: 0,
      cooldownRemainingMs: 0,
    };
  }

  /**
   * Honest Live All-In Runout Equity & Outs Setter (`setAllInRunoutEquity`):
   * HARD ANTI-CHEAT GATE: refuses and clears state unless `state.isFaceUpRunout === true` AND at least
   * 2 contenders are present (zero mid-hand cheating / zero hidden-card leaks EVER!).
   */
  public setAllInRunoutEquity(
    state: BroadcastAllInEquityState | null,
  ): BroadcastAllInEquityState | null {
    if (!state || state.isFaceUpRunout !== true || !Array.isArray(state.rows) || state.rows.length < 2) {
      if (this.allInEquity) {
        this.audioBridge?.setCasinoSuspenseMode?.('none');
      }
      this.allInEquity = null;
      return null;
    }
    const cleanRows: BroadcastAllInEquityRow[] = state.rows.slice(0, 6).map((r) => ({
      seatId: r.seatId,
      name: (r.name || r.seatId || 'Player').trim(),
      ...(r.mascotId ? { mascotId: r.mascotId } : {}),
      ...(r.compass ? { compass: r.compass } : {}),
      equityPct: Math.round(clamp(r.equityPct, 0, 100)),
      ...(r.handLabel ? { handLabel: r.handLabel } : {}),
      ...(typeof r.outsCount === 'number' && Number.isFinite(r.outsCount)
        ? { outsCount: Math.max(0, Math.round(r.outsCount)) }
        : {}),
      ...(r.outsSummary ? { outsSummary: r.outsSummary } : {}),
      ...(r.isFavorite !== undefined ? { isFavorite: Boolean(r.isFavorite) } : {}),
    }));
    const a = cleanRows[0];
    const b = cleanRows[1];
    const maxPct = Math.max(a.equityPct, b.equityPct);
    const minPct = Math.min(a.equityPct, b.equityPct);
    const dramaTone: BroadcastAllInEquityState['dramaTone'] =
      state.dramaTone ??
      (maxPct >= 99 || minPct <= 0
        ? 'locked'
        : Math.abs(a.equityPct - b.equityPct) <= 10
          ? 'coin_flip'
          : 'dominant');
    const underdog = a.equityPct <= b.equityPct ? a : b;
    const outsCallout =
      state.outsCallout !== undefined
        ? state.outsCallout
        : dramaTone === 'locked'
          ? 'DRAWING DEAD'
          : normalizeAllInOutsCallout(underdog.outsSummary, underdog.outsCount) ??
            normalizeAllInOutsCallout(a.outsSummary, a.outsCount) ??
            (dramaTone === 'coin_flip' ? 'COIN FLIP' : null);

    const prevPrimaryPct = this.allInEquity?.rows[0]?.equityPct;
    const prevSecondaryPct = this.allInEquity?.rows[1]?.equityPct;
    const leaderFlipped = Boolean(
      prevPrimaryPct !== undefined &&
        prevSecondaryPct !== undefined &&
        ((prevPrimaryPct < prevSecondaryPct && a.equityPct > b.equityPct) ||
          (prevPrimaryPct > prevSecondaryPct && a.equityPct < b.equityPct)),
    );
    this.allInEquityPulseSeq += 1;
    if (leaderFlipped) {
      const heroRow = cleanRows.find(
        (r) => r.seatId === 'human' || r.compass === 'south' || /^you$/i.test(r.name),
      );
      const favoredHuman = heroRow ? heroRow.equityPct >= maxPct : a.equityPct >= b.equityPct;
      if (this.audioBridge?.playEquitySwingTick) {
        void this.audioBridge.playEquitySwingTick(favoredHuman);
      } else {
        void this.audioBridge?.playMicroTactileTick?.('scrub_detent');
      }
    }
    void this.audioBridge?.setCasinoSuspenseMode?.('poker_all_in_runout');

    const sumTopTwo = a.equityPct + b.equityPct;
    const tiePct =
      typeof state.tiePct === 'number' && Number.isFinite(state.tiePct)
        ? Math.round(clamp(state.tiePct, 0, 100))
        : cleanRows.length === 2 && sumTopTwo < 100
          ? Math.max(0, 100 - sumTopTwo)
          : 0;

    this.allInEquity = {
      isFaceUpRunout: true,
      street: state.street,
      exact: state.exact ?? true,
      ...(typeof state.potAmount === 'number' && Number.isFinite(state.potAmount) && state.potAmount > 0
        ? { potAmount: Math.round(state.potAmount) }
        : {}),
      rows: cleanRows,
      tiePct,
      outsCallout,
      dramaTone,
      ...(prevPrimaryPct !== undefined ? { prevPrimaryPct } : {}),
      leaderFlipped,
      pulseSeq: this.allInEquityPulseSeq,
    };
    return this.getAllInRunoutEquity();
  }

  public clearAllInRunoutEquity(): void {
    if (this.allInEquity) {
      this.audioBridge?.setCasinoSuspenseMode?.('none');
    }
    this.allInEquity = null;
  }

  public getAllInRunoutEquity(): BroadcastAllInEquityState | null {
    if (!this.allInEquity || !this.allInEquity.isFaceUpRunout) return null;
    return {
      ...this.allInEquity,
      rows: this.allInEquity.rows.map((r) => ({ ...r })),
    };
  }

  /**
   * Dedicated `BLACKJACK_VIP` Showrunner Entrypoint (`requestBlackjackBeat`):
   * Single typed trigger for Dealer Hole-Card Peek Suspense (`rival_pan_iso` on North House Dealer),
   * Sideways Double-Down Flip / Split Spotlight / Dealer Runout (`overhead_set_showcase`, `1.6s-2.0s`),
   * Champagne-Gold `BLACKJACK! 3:2` Natural 21 burst, and `DEALER BUST!` celebration!
   */
  public requestBlackjackBeat(
    req: BlackjackBeatRequest,
    nowMs: number,
  ): MicroWinChoreographyResult {
    const dealerId = req.dealerSeatOrId ?? 'north';
    switch (req.beat) {
      case 'dealer_peek':
        this.syncHandMomentum({ blackjackDealerPeek: true }, 'blackjack');
        return this.requestMicroWinChoreography(
          {
            reason: 'blackjack_dealer_peek_suspense',
            gameId: 'blackjack',
            actorId: dealerId,
            focusSeatOrId: dealerId,
            seatCompass: 'north',
            durationMs: req.durationMs ?? 1650,
            chyronBadge: req.chyronBadge ?? 'DEALER PEEK',
            chyronDetail: req.chyronDetail ?? 'Checking hole card…',
          },
          nowMs,
        );
      case 'double_down':
        // [R7 unseen_04] ParlorTableChrome renders the single canonical `↑ Peel or Tap to Reveal Double`
        // felt prompt right above the hand-total pill — suppress Broadcast's duplicate `TAP TO PEEL DOUBLE!` cue!
        this.tableCue = null;
        return this.requestMicroWinChoreography(
          {
            reason: 'blackjack_double_down',
            gameId: 'blackjack',
            actorId: 'human',
            durationMs: req.durationMs ?? 1720,
            chyronBadge: req.chyronBadge ?? 'DOUBLE DOWN!',
            chyronDetail: req.chyronDetail ?? 'One sideways card for 2×',
          },
          nowMs,
        );
      case 'split_spotlight': {
        const splitLabel =
          req.handIndex && req.totalHands ? `Hand ${req.handIndex} of ${req.totalHands}` : 'Split Hands Live';
        return this.requestMicroWinChoreography(
          {
            reason: 'blackjack_split_spotlight',
            gameId: 'blackjack',
            actorId: 'human',
            durationMs: req.durationMs ?? 1680,
            chyronBadge: req.chyronBadge ?? 'SPLIT HANDS',
            chyronDetail: req.chyronDetail ?? splitLabel,
          },
          nowMs,
        );
      }
      case 'dealer_runout':
        this.isBlackjackHeroTurnNow = false;
        this.clearDealerPeekOverlays();
        this.syncHandMomentum({ blackjackDealerPeek: false }, 'blackjack');
        return this.requestMicroWinChoreography(
          {
            reason: 'blackjack_dealer_runout',
            gameId: 'blackjack',
            actorId: dealerId,
            focusSeatOrId: dealerId,
            durationMs: req.durationMs ?? 1950,
            chyronBadge: req.chyronBadge,
            chyronDetail: req.chyronDetail,
          },
          nowMs,
        );
      case 'natural_21':
        this.clearDealerPeekOverlays();
        this.syncHandMomentum({ blackjackNatural: true, blackjackDealerPeek: false }, 'blackjack');
        return this.requestMicroWinChoreography(
          {
            reason: 'blackjack_natural_21',
            gameId: 'blackjack',
            actorId: 'human',
            durationMs: req.durationMs ?? 1850,
            chyronBadge: req.chyronBadge ?? 'BLACKJACK! 3:2',
            chyronDetail: req.chyronDetail ?? req.payoutText ?? 'Natural 21!',
          },
          nowMs,
        );
      case 'dealer_bust': {
        this.clearDealerPeekOverlays();
        this.syncHandMomentum({ blackjackDealerPeek: false }, 'blackjack');
        const heroLostOnBust =
          req.heroWon === false ||
          req.streakCount === 0 ||
          Boolean(req.payoutText && /-\$/i.test(req.payoutText));
        if (heroLostOnBust) {
          this.momentum.streakCount = 0;
          this.momentum.heatLabel = this.computeMomentumHeatLabel();
        }
        return this.requestMicroWinChoreography(
          {
            reason: 'blackjack_dealer_bust',
            gameId: 'blackjack',
            actorId: heroLostOnBust ? dealerId : 'human',
            victimId: dealerId,
            streakCount: heroLostOnBust ? 0 : req.streakCount,
            durationMs: req.durationMs ?? 1250,
            chyronBadge: heroLostOnBust ? undefined : (req.chyronBadge ?? 'DEALER BUST!'),
            chyronDetail: heroLostOnBust ? undefined : (req.chyronDetail ?? req.payoutText ?? 'House goes over 21!'),
          },
          nowMs,
        );
      }
      case 'cut_card_warning': {
        void this.audioBridge?.playBlackjackCutCardFlick?.();
        // Graphics + Skeptic `b80bf3d8` Upgrade: physical crimson cut card inside acrylic shoe + audio flick — ZERO neon HUD flash, ZERO camera yank!
        const chyron = this.showChyron(
          {
            badge: req.chyronBadge ?? 'CUT CARD',
            detail: req.chyronDetail ?? 'Final hand before reshuffle',
            tone: 'gold',
            priority: 'P1',
            durationMs: req.durationMs ?? 1500,
            gameId: 'blackjack',
            escalationTier: 0,
          },
          nowMs,
        );
        return {
          decision: {
            accepted: false,
            reason: 'calm_hold_preserved',
            tier: this.camera.tier,
            cutawayKind: this.camera.cutawayKind,
            directorOwned: this.camera.directorOwned,
            shotRequest: null,
            leanDeg: this.camera.leanDeg,
            cooldownRemainingMs: 0,
          },
          timing: { anticipationMs: 40, hitstopMs: 0, followThroughMs: 400, totalHoldMs: 400 },
          escalationTier: this.momentum.escalationTier,
          streakCount: this.momentum.streakCount,
          microJoltPx: 0,
          slamImpulse01: 0,
          silenceDropMs: 0,
          opticalPulse: null,
          chyron,
          reactionFollowUpDelayMs: null,
          allInThreeBeatTimings: null,
        };
      }
      case 'shoe_reshuffle':
        return this.requestMicroWinChoreography(
          {
            reason: 'blackjack_dealer_runout',
            gameId: 'blackjack',
            actorId: dealerId,
            focusSeatOrId: dealerId,
            durationMs: req.durationMs ?? 1450,
            chyronBadge: req.chyronBadge ?? 'FRESH SHOE',
            chyronDetail: req.chyronDetail ?? 'Two-packet riffle shuffle',
          },
          nowMs,
        );
    }
  }

  /**
   * Direct Face Reaction Cutaway (`requestReactionCutaway`):
   * Fires a crisp `650-850ms` `close_up_rival` (`fov 34 deg Portrait / 33 deg Wide`) straight
   * onto a hurt or thrilled rival's face (`shock` / `smug` / `salty`) when a big play lands
   * (stealing an Ace in War, dumping Q♠, catching 2+ cards in Go Fish, catching the Old Maid,
   * Undercutting in Gin) before moving to the next turn!
   */
  public requestReactionCutaway(
    req: {
      focusSeatOrId: string;
      seatCompass?: BroadcastSeatCompass;
      emotion: ReactionCutawayEmotion;
      priority?: BanterPriority;
      gameId?: GameId;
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

    if (this.activeViewMode === 'head_turn_pov') {
      const target: HeadTurnPovTargetKind =
        req.seatCompass && req.seatCompass !== 'south' ? req.seatCompass : 'north';
      return this.requestHeadTurnPovGlance(target, nowMs, {
        focusSeatOrId: req.focusSeatOrId ?? null,
      });
    }

    const isP0 = req.priority === 'P0';
    const sinceLastReaction = Number.isFinite(this.lastReactionCutAtMs)
      ? Math.max(0, nowMs - this.lastReactionCutAtMs)
      : Infinity;
    if (!isP0 && sinceLastReaction < REACTION_ROUTINE_COOLDOWN_MS) {
      return {
        accepted: false,
        reason: 'tier2_cooldown_active',
        tier: this.camera.tier,
        cutawayKind: this.camera.cutawayKind,
        directorOwned: this.camera.directorOwned,
        shotRequest: null,
        leanDeg: this.camera.leanDeg,
        cooldownRemainingMs: Math.ceil(REACTION_ROUTINE_COOLDOWN_MS - sinceLastReaction),
      };
    }

    // [BUG-RM1-08] 3P/4P Blackjack side tablemates NEVER trigger off-table side reaction close-ups; stay on Steep Overhead!
    if (
      req.gameId === 'blackjack' &&
      !/dealer|^north$/i.test(String(req.focusSeatOrId ?? '').trim())
    ) {
      return this.requestControlRoomBeat(
        {
          kind: 'overhead_felt',
          gameId: 'blackjack',
          actorSeatId: req.focusSeatOrId,
          forcePreemptProtected: false,
        },
        nowMs,
      );
    }

    const profile = getGameBroadcastProfile(req.gameId);
    const baseHold = clamp(
      req.holdMs ?? profile.reactionCutawayHoldMs,
      REACTION_CUTAWAY_MIN_HOLD_MS,
      REACTION_CUTAWAY_MAX_HOLD_MS,
    );
    const holdMs = Math.round(
      clamp(
        baseHold * PACE_PRESET_MULTIPLIERS[this.prefs.pacePreset],
        REACTION_CUTAWAY_MIN_HOLD_MS,
        REACTION_CUTAWAY_MAX_HOLD_MS + 100,
      ),
    );
    const blendMs = TV_PROGRAM_BUS_HARD_CUT_MS;
    const shotRequest: BroadcastDirectorShotRequest = {
      preset: 'close_up_rival',
      focusSeatOrId: req.focusSeatOrId,
      blendMs,
      holdMs,
    };

    this.activeSplitScreen = null;
    this.lastReactionCutAtMs = nowMs;
    this.lastPortraitFocusSeatId = null;
    this.protectedShotUntilMs = Math.max(this.protectedShotUntilMs, nowMs + holdMs);
    this.camera = {
      ...this.camera,
      tier: 2,
      cutawayKind: 'close_up_rival',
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
      cutawayKind: 'close_up_rival',
      directorOwned: true,
      shotRequest,
      leanDeg: 0,
      cooldownRemainingMs: 0,
    };
  }

  private getRemainingMicroWinLockMs(nowMs: number): number {
    if (!this.camera.directorOwned) return 0;
    const lockUntil = Math.min(this.protectedMicroWinUntilMs, this.camera.activeUntilMs);
    return Math.max(0, Math.ceil(lockUntil - nowMs));
  }

  private applyAntiWhiplashBlend(
    nextKind: BroadcastCutawayKind | null,
    requestedBlendMs: number,
    nowMs: number,
  ): number {
    const res = computeAntiWhiplashBlendMs(this.lastShotKind, nextKind, requestedBlendMs);
    if (res.clamped) {
      this.continuityWhiplashClamped += 1;
    }
    if (res.angularJumpDeg > this.continuityMaxAngularJumpDeg) {
      this.continuityMaxAngularJumpDeg = res.angularJumpDeg;
    }
    this.recordContinuityCut(nextKind, res.blendMs, nowMs);
    return res.blendMs;
  }

  private recordContinuityCut(
    nextKind: BroadcastCutawayKind | null,
    _blendMs: number,
    nowMs: number,
  ): void {
    if (Number.isFinite(this.lastShotAtMs) && nowMs >= this.lastShotAtMs) {
      this.continuityIntervalSumMs += nowMs - this.lastShotAtMs;
      this.continuityIntervalSamples += 1;
    }
    this.continuityTotalCuts += 1;
    this.lastShotKind = nextKind;
    this.lastShotAtMs = nowMs;
  }

  public getBroadcastContinuityReport(): BroadcastContinuityReport {
    return {
      totalCuts: this.continuityTotalCuts,
      blockedPrematureAborts: this.continuityBlockedAborts,
      opposingRailPrevented: this.continuityOpposingRailPrevented,
      whiplashClampedCount: this.continuityWhiplashClamped,
      averageCutIntervalMs:
        this.continuityIntervalSamples > 0
          ? Math.round(this.continuityIntervalSumMs / this.continuityIntervalSamples)
          : 0,
      maxAngularJumpDeg: this.continuityMaxAngularJumpDeg,
      lastCutKind: this.lastShotKind,
      lastCutAtMs: this.lastShotAtMs,
    };
  }

  // --- Balatro Momentum & Escalation Conductor + Diegetic Optical Pulse ---

  public getMomentumState(): BroadcastMomentumState {
    return { ...this.momentum };
  }

  public syncHandMomentum(
    signals: HandMomentumSignals,
    gameId?: GameId,
  ): BroadcastMomentumState {
    if (gameId) {
      this.lastMomentumGameId = gameId;
    }
    if (typeof signals.warDepth === 'number' && Number.isFinite(signals.warDepth)) {
      this.momentum.warDepth = Math.max(0, Math.trunc(signals.warDepth));
    }
    if (signals.oneCardDanger !== undefined) {
      this.momentum.oneCardDanger = Boolean(signals.oneCardDanger);
    }
    if (signals.moonStalking !== undefined) {
      this.momentum.moonStalking = Boolean(signals.moonStalking);
    }
    if (signals.ginLowDeadwood !== undefined) {
      this.momentum.ginLowDeadwood = Boolean(signals.ginLowDeadwood);
    }
    if (signals.pokerAllIn !== undefined) {
      this.momentum.pokerAllIn = Boolean(signals.pokerAllIn);
    }
    if (signals.pokerStreet !== undefined) {
      this.momentum.pokerStreet = signals.pokerStreet;
    }
    if (signals.blackjackDealerPeek !== undefined) {
      const nextPeek = Boolean(signals.blackjackDealerPeek);
      this.momentum.blackjackDealerPeek = nextPeek;
      if (!nextPeek) {
        this.clearDealerPeekOverlays();
      }
    }
    if (signals.blackjackNatural !== undefined) {
      this.momentum.blackjackNatural = Boolean(signals.blackjackNatural);
    }
    if (signals.tableHeatTier !== undefined) {
      const clampedHeat = Math.round(clamp(signals.tableHeatTier, 0, 3)) as BroadcastTableHeatTier;
      this.momentum.tableHeatTier = clampedHeat;
      this.audioBridge?.setTableHeatTier?.(clampedHeat);
      if (clampedHeat >= 2) {
        this.syncAtmosphere({
          hearthFlare: clampedHeat === 3 ? 1.45 : 1.25,
          sunbeamWarmth: clampedHeat === 3 ? 1.32 : 1.15,
          durationMs: 420,
        });
      }
    }
    const profile = getGameBroadcastProfile(gameId);
    let score = this.momentum.streakCount >= 4 ? 4 : this.momentum.streakCount >= 3 ? 3 : this.momentum.streakCount >= 2 ? 2 : this.momentum.streakCount === 1 ? 1 : 0;
    if (this.momentum.warDepth >= 2 || this.momentum.pokerAllIn) score = Math.max(score, 4);
    else if (this.momentum.warDepth === 1 || this.momentum.pokerStreet === 'river' || (this.momentum.tableHeatTier ?? 0) >= 3) score = Math.max(score, 3);
    else if (this.momentum.pokerStreet === 'turn' || this.momentum.blackjackDealerPeek || (this.momentum.tableHeatTier ?? 0) >= 2) score = Math.max(score, 2);
    if (this.momentum.moonStalking || this.momentum.blackjackNatural) score = Math.max(score, 3);
    if (this.momentum.oneCardDanger || this.momentum.ginLowDeadwood) score = Math.max(score, 2);
    if (signals.isFinalStretch) score = Math.max(score, 2);
    this.momentum.escalationTier = clamp(score, 0, 4) as EscalationTier;
    this.momentum.heatLabel = this.computeMomentumHeatLabel();
    const targetTension = clamp(
      profile.tensionBaseline01 +
        this.momentum.escalationTier * 0.16 +
        (this.momentum.moonStalking ? 0.14 : 0) +
        (this.momentum.warDepth >= 2 || this.momentum.pokerAllIn ? 0.24 : 0) +
        (this.momentum.blackjackDealerPeek ? 0.18 : 0),
      0,
      profile.tensionClimaxLevel,
    );
    this.momentum.tension01 = Number(targetTension.toFixed(2));
    this.setTension(this.momentum.tension01, 420);
    return this.getMomentumState();
  }

  public recordMicroWinMomentum(
    actorId: string,
    reason: MacroShowcaseReason,
    opts?: { warDepth?: number; royalCount?: number; explicitStreak?: number },
    _nowMs?: number,
  ): BroadcastMomentumState {
    if (typeof opts?.explicitStreak === 'number' && Number.isFinite(opts.explicitStreak)) {
      this.momentum.streakCount = Math.max(0, Math.min(6, Math.trunc(opts.explicitStreak)));
      this.momentum.lastScorerId = this.momentum.streakCount > 0 ? actorId : null;
    } else if (this.momentum.lastScorerId === actorId) {
      this.momentum.streakCount = Math.min(6, this.momentum.streakCount + 1);
    } else {
      this.momentum.lastScorerId = actorId;
      this.momentum.streakCount = 1;
    }
    if (typeof opts?.warDepth === 'number' && Number.isFinite(opts.warDepth)) {
      this.momentum.warDepth = Math.max(this.momentum.warDepth, Math.trunc(opts.warDepth));
    }
    let tierScore =
      this.momentum.streakCount >= 4
        ? 4
        : this.momentum.streakCount === 3
          ? 3
          : this.momentum.streakCount === 2
            ? 2
            : 1;
    if (
      reason === 'hearts_qspade' ||
      reason === 'hearts_moon_threat' ||
      reason === 'poker_allin_runout' ||
      reason === 'poker_river_sweat' ||
      reason === 'poker_reraise_clash' ||
      reason === 'blackjack_natural_21' ||
      (opts?.warDepth ?? 0) >= 2 ||
      (opts?.royalCount ?? 0) >= 2
    ) {
      tierScore = Math.max(tierScore, 3);
    }
    if (reason === 'poker_allin_runout' || ((opts?.warDepth ?? 0) >= 2 && (opts?.royalCount ?? 0) >= 2)) {
      tierScore = 4;
    }
    this.momentum.escalationTier = clamp(tierScore, 1, 4) as EscalationTier;
    this.momentum.heatLabel = this.computeMomentumHeatLabel();
    const targetTension = clamp(0.24 + this.momentum.escalationTier * 0.17, 0.2, 0.94);
    this.momentum.tension01 = Number(targetTension.toFixed(2));
    this.setTension(this.momentum.tension01, 380);
    return this.getMomentumState();
  }

  private computeMomentumHeatLabel(): string | null {
    if (this.momentum.pokerAllIn) return 'ALL-IN RUNOUT';
    if (this.momentum.blackjackNatural) return 'NATURAL 21!';
    if (this.momentum.blackjackDealerPeek) return 'DEALER PEEK';
    if ((this.momentum.tableHeatTier ?? 0) >= 3) return 'TABLE HEAT';
    if (this.momentum.pokerStreet === 'river') return 'RIVER SWEAT';
    if (this.momentum.warDepth >= 2) return 'DOUBLE WAR!';
    if (this.momentum.moonStalking) return 'MOON WATCH';
    if (this.momentum.streakCount >= 4) return `${this.momentum.streakCount}× UNSTOPPABLE`;
    if (this.momentum.streakCount === 3) return '3× ON FIRE';
    if (this.momentum.streakCount === 2) return '2× STREAK';
    if (this.momentum.oneCardDanger) return 'FINAL CARD';
    if (this.momentum.ginLowDeadwood) return 'KNOCK ZONE';
    return null;
  }

  /**
   * Old Maid Tell-Hunter Hover Steering:
   * Tracks thumb/pointer slide across a rival's pluckable fan (`slotNormX ∈ [0, 1]`)
   * and feeds subtle horizontal yaw steer (`±3.5°`) + tell-tension lens tightening into
   * `getDecisionBeatCameraSpec()`, automatically clearing when `donorId === null`.
   */
  public setOldMaidHoverTension(
    donorId: string | null,
    slotNormX: number | null,
    tension01: number,
    _nowMs?: number,
  ): DecisionBeatCameraSpec {
    if (!donorId) {
      this.oldMaidHoverSeatId = null;
      this.oldMaidHoverNormX = 0.5;
      this.oldMaidHoverTension01 = 0;
    } else {
      this.oldMaidHoverSeatId = donorId;
      this.oldMaidHoverNormX = clamp(slotNormX ?? 0.5, 0, 1);
      this.oldMaidHoverTension01 = clamp(tension01, 0, 1);
      this.lastMomentumGameId = 'old_maid';
      if (this.oldMaidHoverTension01 >= 0.55) {
        this.setTension(Math.max(this.lastTension01, clamp(0.45 + this.oldMaidHoverTension01 * 0.35, 0.45, 0.85)), 240);
      }
    }
    return this.getDecisionBeatCameraSpec('old_maid');
  }

  /**
   * Heat-Coupled Living Decision-Beat Camera & Peripheral Aura Spec:
   * Translates live `BroadcastMomentumConductor` heat (`escalationTier 0..4`, `warDepth`,
   * `oneCardDanger`, `moonStalking`, `ginLowDeadwood`, `oldMaidHoverTension01`) into
   * smooth FOV tightening, breathing presence, and zero-box per-game peripheral light grading!
   */
  public getDecisionBeatCameraSpec(gameId?: GameId): DecisionBeatCameraSpec {
    const resolvedGame = gameId ?? this.gameBug?.gameId ?? this.lastMomentumGameId;
    const isSteady = this.prefs.cameraIntensity === 'steady';
    const tier = this.momentum.escalationTier;
    const hoverT = this.oldMaidHoverTension01;
    const effectiveHeat = Math.max(tier / 4, hoverT * 0.85);

    const squeezeLeanDeg = this.cardSqueezeProgress01 > 0.02 ? (this.cardSqueezeProgress01 / 0.86) * 2.4 : 0;
    const sizingLeanDeg =
      this.pokerSizingHeat01 > 0.55 ? ((this.pokerSizingHeat01 - 0.55) / 0.45) * 1.8 : 0;
    const fovDeltaDeg = isSteady
      ? 0
      : Number(
          clamp(
            -(tier * 0.72 + squeezeLeanDeg + sizingLeanDeg + (hoverT >= 0.55 ? (hoverT - 0.4) * 2.2 : 0) + (this.momentum.warDepth >= 2 ? 0.6 : 0)),
            -4.2,
            0,
          ).toFixed(2),
        );
    const breathingScale = isSteady
      ? 0
      : Number(clamp(0.82 + tier * 0.12 + hoverT * 0.18, 0.82, 1.38).toFixed(2));
    const hoverYawRad =
      !isSteady && this.oldMaidHoverSeatId
        ? Number((((this.oldMaidHoverNormX - 0.5) * 2) * 0.061).toFixed(4))
        : 0;

    let heatAuraKind: BroadcastHeatAuraKind = 'none';
    const heatTier = this.momentum.tableHeatTier ?? 0;
    if (
      effectiveHeat >= 0.45 ||
      tier >= 2 ||
      hoverT >= 0.5 ||
      this.momentum.pokerAllIn ||
      this.momentum.blackjackDealerPeek ||
      heatTier >= 2
    ) {
      if (this.momentum.pokerAllIn) {
        heatAuraKind = 'poker_allin_gold';
      } else if (this.momentum.blackjackDealerPeek) {
        heatAuraKind = 'blackjack_peek_tension';
      } else if (heatTier >= 2 && (resolvedGame === 'blackjack' || resolvedGame === 'poker_holdem')) {
        heatAuraKind = 'table_heat_ember';
      } else if (resolvedGame === 'poker_holdem') {
        heatAuraKind = 'poker_allin_gold';
      } else if (resolvedGame === 'blackjack') {
        heatAuraKind = 'blackjack_peek_tension';
      } else if (resolvedGame === 'hearts' || this.momentum.moonStalking) {
        heatAuraKind = 'hearts_dread';
      } else if (resolvedGame === 'old_maid' || hoverT >= 0.5) {
        heatAuraKind = 'old_maid_prowl';
      } else if (resolvedGame === 'go_fish') {
        heatAuraKind = 'gofish_glint';
      } else if (resolvedGame === 'gin_rummy' || this.momentum.ginLowDeadwood) {
        heatAuraKind = 'gin_focus';
      } else if (resolvedGame === 'crazy_eights' || this.momentum.oneCardDanger) {
        heatAuraKind = 'crazy_heat';
      } else {
        heatAuraKind = 'war_spotlight';
      }
    }

    const heatIntensity01 =
      heatAuraKind === 'none'
        ? 0
        : Number(clamp(0.28 + tier * 0.16 + hoverT * 0.22, 0.25, 0.95).toFixed(2));

    const focusPressureLabel =
      hoverT >= 0.65
        ? 'TELL SPIKE'
        : this.momentum.heatLabel;

    return {
      escalationTier: tier,
      fovDeltaDeg,
      breathingScale,
      hoverYawRad,
      hoverSeatOrId: this.oldMaidHoverSeatId,
      oldMaidHoverTension01: Number(hoverT.toFixed(2)),
      heatAuraKind,
      heatIntensity01,
      focusPressureLabel,
    };
  }

  public triggerOpticalPulse(
    opts: {
      kind: BroadcastOpticalPulseKind;
      intensity01?: number;
      escalationTier?: EscalationTier;
      suitAccent?: BroadcastSuitAccent;
      durationMs?: number;
    },
    nowMs: number,
  ): BroadcastOpticalPulseState {
    this.opticalPulseSeq += 1;
    const dur = Math.round(clamp(opts.durationMs ?? 1050, 480, 2000));
    this.opticalPulse = {
      kind: opts.kind,
      seq: this.opticalPulseSeq,
      intensity01: clamp(opts.intensity01 ?? 0.85, 0.2, 1.0),
      escalationTier: opts.escalationTier ?? this.momentum.escalationTier,
      suitAccent: opts.suitAccent,
      startedAtMs: nowMs,
      expiresAtMs: nowMs + dur,
    };
    return { ...this.opticalPulse };
  }

  public getRemainingProtectedShotMs(nowMs: number): number {
    this.getCameraState(nowMs);
    // [Stage 3.1 #4 WORST Un-Kill Split-Screens]: Honor active Split-Screen's `splitScreenProtectedHoldUntilMs`
    // (`2.4–3.2s` dramatic read window, 1-tap dismissible via `dismissActiveSplitScreen()`) BEFORE legacy R6
    // `rival_vs_rival` instant-yield runs — killing the `24ms` Split-Screen erasure bug!
    if (this.activeSplitScreen?.active && nowMs < this.splitScreenProtectedHoldUntilMs) {
      return Math.max(0, Math.ceil(this.splitScreenProtectedHoldUntilMs - nowMs));
    }
    if (!this.camera.directorOwned) return 0;
    // Once the protected Split-Screen read window expires (or player taps `[SKIP ▸]`), routine non-Stare-Down
    // `rival_pan_iso` AND `rival_vs_rival` yield cleanly in `0ms` so Hero's turn is never blocked!
    if (
      (this.camera.cutawayKind === 'rival_pan_iso' && !this.stareDown?.active) ||
      (this.camera.cutawayKind === 'split_screen_duel' &&
        (this.activeSplitScreen?.reason === 'poker_reraise_clash' ||
          this.activeSplitScreen?.mode === 'rival_vs_rival'))
    ) {
      return 0;
    }
    const activeUntil = Math.min(
      Math.max(this.protectedShotUntilMs, this.protectedMicroWinUntilMs),
      this.camera.activeUntilMs,
    );
    return Math.max(0, Math.ceil(activeUntil - nowMs));
  }

  public hasActiveProtectedShot(nowMs: number): boolean {
    return this.getRemainingProtectedShotMs(nowMs) > 0;
  }

  public clearProtectedShot(): void {
    this.protectedShotUntilMs = 0;
    this.protectedMicroWinUntilMs = 0;
    if (
      this.camera.cutawayKind === 'macro_felt' ||
      this.camera.cutawayKind === 'close_up_rival' ||
      this.camera.cutawayKind === 'table_showcase_overhead' ||
      this.camera.cutawayKind === 'overhead_set_showcase' ||
      this.camera.cutawayKind === 'card_laydown_overhead' ||
      this.camera.cutawayKind === 'chip_rail_macro' ||
      this.camera.cutawayKind === 'war_4th_card_split' ||
      this.camera.cutawayKind === 'calm_tell_closeup' ||
      this.camera.cutawayKind === 'split_screen_duel'
    ) {
      this.activeSplitScreen = null;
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
      this.lastPortraitFocusSeatId = null;
    }
  }

  /**
   * Post-Release Card Landing Focus (4-Beat Poker-TV Steadicam):
   * - True P0 climaxes (War Tie 4th-card flip, Broken Hearts / Q♠ drop, Gin Knock, Showdown)
   *   lean gently onto `macro_felt`, strictly gated by hard `TIER2_CUTAWAY_COOLDOWN_MS` (15s)!
   * - Consecutive AI turns (`chainToNextRival: true`) NEVER yank back to Home between seats;
   *   they hold composed framing until the next rival glide smoothly chains West -> North -> East!
   * - Returning control to Human or finishing a trick glides calmly back to Hero Table (`tier: 0`).
   */
  public requestCardLandingFocus(
    req: { isHighImpact: boolean; holdMs?: number; blendMs?: number; chainToNextRival?: boolean },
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

    if (this.activeViewMode === 'head_turn_pov') {
      return this.requestHeadTurnPovGlance('felt_center', nowMs);
    }

    if (req.isHighImpact) {
      const cooldownLeft = this.getTier2CooldownRemainingMs(nowMs);
      if (cooldownLeft > 0) {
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
      const holdMs = Math.round(
        clamp(req.holdMs ?? 860, 420, 1800) * PACE_PRESET_MULTIPLIERS[this.prefs.pacePreset],
      );
      const blendMs = Math.round(clamp(req.blendMs ?? 320, 220, 480));
      const shotRequest: DirectorShotRequest = {
        preset: 'macro_felt',
        blendMs,
        holdMs,
      };
      // Leaving rival framing for the tabletop felt: clear `lastPortraitFocusSeatId` without
      // stamping `lastPortraitCutAtMs`, so the next rival's deliberation cuts cleanly UP to `eyes_over_cards`.
      this.lastPortraitFocusSeatId = null;
      this.camera = {
        ...this.camera,
        tier: 2,
        cutawayKind: 'macro_felt',
        directorOwned: true,
        focusSeatOrId: null,
        leanDeg: 0,
        activeUntilMs: nowMs + holdMs,
        lastTier2AtMs: nowMs,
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
        cooldownRemainingMs: TIER2_CUTAWAY_COOLDOWN_MS,
      };
    }

    if (req.chainToNextRival) {
      return {
        accepted: false,
        reason: 'chained_rival_active',
        tier: this.camera.tier,
        cutawayKind: this.camera.cutawayKind,
        directorOwned: this.camera.directorOwned,
        shotRequest: null,
        leanDeg: this.camera.leanDeg,
        cooldownRemainingMs: this.getTier2CooldownRemainingMs(nowMs),
      };
    }

    return this.requestCameraShot({ tier: 0, blendMs: req.blendMs ?? 360 }, nowMs);
  }

  /**
   * Micro-Win & War Choreography Felt Showcase Camera:
   * Smoothly centers the camera on the felt (`table_focus` / `macro_felt` / low felt-skimming
   * `dramatic_low`) for `0.95–1.65s` so Pairs, Books, Gin Melds, Wild-8 slams, Q♠ drops, and
   * War 1-2-3 / Spoils Reveal fans stay dead-center and legible before any rival turn sweeps off.
   */
  public requestFeltShowcaseFocus(
    req: {
      kind: 'micro_victory' | 'war_choreography' | 'dramatic_clash';
      durationMs?: number;
      blendMs?: number;
      focusSeatOrId?: string;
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

    if (this.activeViewMode === 'head_turn_pov') {
      return this.requestHeadTurnPovGlance('felt_center', nowMs, {
        focusSeatOrId: req.focusSeatOrId ?? null,
      });
    }

    const isWarChoreo = req.kind === 'war_choreography';
    const isPortraitViewport =
      tc.orientation === 'portrait' || (tc.viewportWidth > 0 && tc.viewportWidth < 760);
    const preset: DirectorShotRequest['preset'] =
      req.kind === 'dramatic_clash'
        ? 'dramatic_low'
        : isWarChoreo
          ? 'macro_felt'
          : 'table_focus';
    const rawHold = clamp(
      req.durationMs ?? (isWarChoreo ? 2400 : 1120),
      950,
      isWarChoreo ? 2600 : 1650,
    );
    const holdMs = Math.round(
      clamp(rawHold * PACE_PRESET_MULTIPLIERS[this.prefs.pacePreset], 880, isWarChoreo ? 3200 : 1850),
    );
    const blendMs = isWarChoreo
      ? Math.round(clamp(req.blendMs ?? 420, 400, 450))
      : Math.round(clamp(req.blendMs ?? 300, 200, 440));
    const shotRequest: DirectorShotRequest = {
      preset,
      focusSeatOrId: req.focusSeatOrId,
      ...(preset === 'dramatic_low'
        ? { fov: 39 }
        : isWarChoreo
          ? { fov: isPortraitViewport ? 46 : 42 }
          : {}),
      blendMs,
      holdMs,
    };

    // Leaving rival framing for felt showcase: clear `lastPortraitFocusSeatId` without stamping
    // `lastPortraitCutAtMs`, so the next rival turn cuts cleanly UP without decapitation!
    this.lastPortraitFocusSeatId = null;
    this.protectedShotUntilMs = Math.max(this.protectedShotUntilMs, nowMs + holdMs);
    this.camera = {
      ...this.camera,
      tier: 2,
      cutawayKind: 'macro_felt',
      directorOwned: true,
      focusSeatOrId: req.focusSeatOrId ?? null,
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
      cooldownRemainingMs: this.getTier2CooldownRemainingMs(nowMs),
    };
  }

  /**
   * Instant 1-frame player yield: any player tap/drag immediately cancels active
   * director-driven cutaways and hands the camera cleanly back to Master Table,
   * without corrupting an explicit player-owned locked Table-Cam view.
   */
  /**
   * Immediately retires any lingering Blackjack `DEALER PEEK` chyron & peek optical glow the millisecond
   * Blackjack moves out of `dealer_peek` into `player_turn` (`Hit / Stand / Double 2× / Surrender` live).
   */
  private clearDealerPeekOverlays(): void {
    const hadPeekChyron = Boolean(
      this.chyron &&
        this.chyron.gameId === 'blackjack' &&
        /dealer\s+(?:peek|reveals?)/i.test(this.chyron.badge),
    );
    const hadPrematureRevealStmt = Boolean(
      this.activeActionStatement?.active &&
        (this.activeActionStatement.gameId === 'blackjack' || this.lastKnownGameId === 'blackjack') &&
        /\bdealer\s+(?:peek|reveals?)\b/i.test(
          `${this.activeActionStatement.headline} ${this.activeActionStatement.text}`,
        ),
    );
    const hadPrematureRevealLowerThird = Boolean(
      this.tvLowerThird?.active &&
        /\bdealer\s+(?:peek|reveals?)\b/i.test(`${this.tvLowerThird.kicker} ${this.tvLowerThird.headline}`),
    );
    if (hadPrematureRevealStmt) {
      this.activeActionStatement = null;
    }
    if (hadPrematureRevealLowerThird) {
      this.tvLowerThird = null;
    }
    const hadPeekSplit = Boolean(
      this.activeSplitScreen?.active &&
        this.activeSplitScreen.gameId === 'blackjack' &&
        (/dealer\s+peek/i.test(this.activeSplitScreen.headline ?? '') ||
          /checking\s+for\s+21/i.test(this.activeSplitScreen.primaryStackLabel ?? '')),
    );
    const hadDealerIso = Boolean(
      this.camera.directorOwned &&
        this.camera.cutawayKind === 'rival_pan_iso' &&
        (this.camera.focusSeatOrId === 'dealer' || this.camera.focusSeatOrId === 'north'),
    );
    if (hadPeekSplit) {
      this.activeSplitScreen = null;
      this.splitScreenProtectedHoldUntilMs = 0;
    }
    if (hadPeekChyron) {
      this.chyron = null;
      if (this.opticalPulse?.kind === 'gin_caliper_lock') {
        this.opticalPulse = null;
      }
      this.audioBridge?.setCasinoSuspenseMode?.('none');
    }
    // [BUG-PLAY-01 + Mobile UI a04] Immediately release Dealer Peek split, hold & zoom lock the millisecond
    // Blackjack moves into Hero's turn, Dealer Runout, or Dealer Bust!
    if (hadPeekChyron || hadPeekSplit || hadDealerIso) {
      this.protectedMicroWinUntilMs = 0;
      this.protectedShotUntilMs = 0;
      if (hadDealerIso) {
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
    }
  }

  public notifyPlayerInteraction(nowMs: number): BroadcastCameraDecision {
    this.clearDealerPeekOverlays();
    // Instant 1-frame dismissal of Hand-1 Matchup Bumper & Lower-Third Stat Card so neither ever crowds a card tap!
    this.activeMatchupBumper = null;
    this.activeTvStatCard = null;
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

    // Preserve rock-steady player-playable home angles (`player_ots`, `side_duel_angle`,
    // `master_establishing`, `classic_seated`, `overhead_felt_action`, and permanent `02b` Hero `iso_actor_0deg`
    // where `activeUntilMs === 0`) when tapping/dragging foreground cards!
    // Immediately yield any timed cutaway (`activeUntilMs > 0` CPU `iso_actor_0deg`, `split_screen_duel`,
    // `rival_pan_iso`, `overhead_set_showcase`, `close_up_rival`, etc.)!
    const isPermanentHomeShot =
      isPlayerPlayableHomeAngle(this.camera.cutawayKind) &&
      (this.camera.cutawayKind !== 'iso_actor_0deg' || this.camera.activeUntilMs === 0);
    if (this.camera.directorOwned && isPermanentHomeShot) {
      return {
        accepted: false,
        reason: 'player_angle_preserved',
        tier: this.camera.tier,
        cutawayKind: this.camera.cutawayKind,
        directorOwned: true,
        shotRequest: this.camera.shotRequest ? { ...this.camera.shotRequest } : null,
        leanDeg: this.camera.leanDeg,
        cooldownRemainingMs: this.getTier2CooldownRemainingMs(nowMs),
      };
    }

    const wasDirectorOwned = this.camera.directorOwned;
    this.activeSplitScreen = null;
    this.tableCue = null;
    this.tvLowerThird = null;
    if (this.dualMonitors?.mode === 'reaction_strip') {
      this.dualMonitors = null;
    }
    if (this.stareDown) {
      this.stareDown = null;
      this.audioBridge?.stopStareDown?.();
    }
    this.lastPortraitFocusSeatId = null;
    this.protectedShotUntilMs = 0;
    this.protectedMicroWinUntilMs = 0;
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
      this.activeSplitScreen = null;
      this.protectedShotUntilMs = 0;
      this.protectedMicroWinUntilMs = 0;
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
        const returnPreset: DirectorShotPreset =
          this.prefs.cameraIntensity === 'steady' ? 'classic_seated' : 'seated';
        this.camera = {
          ...this.camera,
          tier: 0,
          cutawayKind: null,
          directorOwned: false,
          focusSeatOrId: null,
          leanDeg: 0,
          activeUntilMs: 0,
          shotRequest: { preset: returnPreset, blendMs: 240, holdMs: 0 },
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
    this.heartsBrokenPulseUntilMs = 0;
    this.opticalPulse = null;
    this.momentum = createInitialMomentumState();
    this.lastMomentumGameId = undefined;
    this.oldMaidHoverSeatId = null;
    this.oldMaidHoverNormX = 0.5;
    this.oldMaidHoverTension01 = 0;
    this.cardSqueezeProgress01 = 0;
    this.pokerSizingHeat01 = 0;
    this.eliminatedSeatIds = [];
    this.lastActiveContenderSeatId = null;
    this.lastActiveContenderMascotId = null;
    this.lastSeatTelemetryById = {};
    this.lockedAutoMatchStyleGameId = null;
    this.lockedAutoMatchStyle = null;
    this.heroParticipationState = 'active';
    this.briefRoomEstablisherUsedThisMatch = false;
    this.showdownBeatStartedAtMs = 0;
    this.showdownManualSkippedToStrip = false;
    this.lastLaydownRevealKey = '';
    this.lastWarFourthCardKey = '';
    this.lastEspnTickerLine = '';
    this.lastTelemetryPhase = '';
    this.lastLightSlashAtMs = -999_999;
    this.lastActivePlayLayoutSwitchAtMs = -999_999;
    this.pokerThreeBeatUsedThisHand = false;
    this.banterQueue.resetMatchState();
    this.watchdog.completeBeat();
    const prevTc = this.tableCam.getSnapshot();
    const nextTc = this.tableCam.release();
    this.syncCameraWithTableCam(prevTc, nextTc);
    this.lastPortraitCutAtMs = -Infinity;
    this.lastPortraitFocusSeatId = null;
    this.lastGoFishPipFocusKey = '';
    this.lastReactionCutAtMs = -Infinity;
    this.protectedShotUntilMs = 0;
    this.protectedMicroWinUntilMs = 0;
    this.lastMicroWinReason = null;
    this.lastMicroWinAtMs = -Infinity;
    this.tvRivalTurnCounter = 0;
    this.turnsSinceLastRail = 0;
    this.railSideToggle = 'left';
    this.lastShotKind = null;
    this.lastShotAtMs = -Infinity;
    this.lastSplitScreenAtMs = -Infinity;
    this.activeSplitScreen = null;
    this.pipFeed = null;
    this.dualMonitors = null;
    this.lastGoFishInteractiveMonitors = null;
    this.goFishBonusReturnAtMs = 0;
    this.lastGoFishBonusReturnSeq = -1;
    this.isGoFishAwaitingHumanReply = false;
    this.lastGoFishTwoBeatState = null;
    this.stickyStageKind = null;
    this.stickyStageLockedUntilMs = 0;
    this.midTurnRoutineCutCount = 0;
    this.goFishTwoBeatTransitions = 0;
    this.activeMatchupBumper = null;
    this.lastMatchupBumperKey = '';
    this.activeKeyPlayBadge = null;
    this.activeTvStatCard = null;
    this.activeReactionCutaway = null;
    this.allInEquity = null;
    this.allInEquityPulseSeq = 0;
    this.stareDown = null;
    this.tableCue = null;
    this.audioBridge?.stopStareDown?.();
    this.audioBridge?.setCasinoSuspenseMode?.('none');
    this.playerTurnCycleIndex = 0;
    this.playerAngleTurnsHeld = 0;
    this.lastPlayerAngleChangeAtMs = -Infinity;
    this.continuityTotalCuts = 0;
    this.continuityBlockedAborts = 0;
    this.continuityOpposingRailPrevented = 0;
    this.continuityWhiplashClamped = 0;
    this.continuityIntervalSumMs = 0;
    this.continuityIntervalSamples = 0;
    this.continuityMaxAngularJumpDeg = 0;
    this.budgetLastSampleAtMs = -Infinity;
    this.budgetActiveCamId =
      this.activeViewMode === 'tv_broadcast' || this.activeViewMode === 'overhead'
        ? 'cam_b_overhead_felt'
        : 'cam_d_wide_establish';
    this.budgetCamAMs = 0;
    this.budgetCamBMs = 0;
    this.budgetCamCMs = 0;
    this.budgetCamDMs = 0;
    this.budgetCutCount = 0;
    this.budgetSplitActivations = 0;
    this.budgetPreActionThinkHolds = 0;
    this.budgetLastPreActionThinkMs = 0;
    this.budgetWideUsedThisHand = false;
    this.budgetDistinctEightCams.clear();
    this.tvLowerThird = null;
    this.pendingShowdownVictoryCut = null;
    this.lastCpuActionCamVariant = 'iso';
    this.activeActionStatement = null;
    this.lastActionStatementSeq = -1;
    this.lastDiagonalTriggerSeq = -1;
    this.lastControlRoomBeatSeq = -1;
    this.broadcastTransitionKind = 'straight_cut';
    this.lastLightSlashAtMs = -999_999;
    this.heroParticipationState = 'active';
    this.lastActivePlayLayoutSwitchAtMs = -999_999;
    this.briefRoomEstablisherUsedThisMatch = false;
    this.lastLaydownRevealKey = '';
    this.lastWarFourthCardKey = '';
    this.showdownBeatStartedAtMs = 0;
    this.showdownManualSkippedToStrip = false;
    this.lastKnownActiveRivalCount = 2;
    this.lastActiveContenderSeatId = null;
    this.lastActiveContenderMascotId = null;
    this.activeControlRoomThinkUntilMs = 0;
    this.activeControlRoomThinkSeatId = null;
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
    const snap = this.tableCam.setOrientation(orientation, viewport);
    const isPortraitNow =
      snap.orientation === 'portrait' || (snap.viewportWidth > 0 && snap.viewportWidth < 760);
    // Keep active Stage 5 `card_laydown_overhead` & Showdown overhead FOV synced 1:1 on live Portrait <-> Landscape rotation!
    if (this.camera.shotRequest) {
      if (this.camera.cutawayKind === 'card_laydown_overhead') {
        const nextFov = isPortraitNow ? 55 : 47;
        if (this.camera.shotRequest.fov !== nextFov) {
          this.camera = {
            ...this.camera,
            shotRequest: { ...this.camera.shotRequest, fov: nextFov },
          };
        }
      } else if (this.showdown?.active && this.camera.cutawayKind === 'overhead_felt_action') {
        const nextFov = isPortraitNow ? 56 : 48;
        if (this.camera.shotRequest.fov !== nextFov) {
          this.camera = {
            ...this.camera,
            shotRequest: { ...this.camera.shotRequest, fov: nextFov },
          };
        }
      }
    }
    // Re-solve 3-Up Portrait <-> 4-Up/5-Up Wide Studio Monitor count immediately on live rotation
    // (ONLY when not currently on a single-rival `iso_actor_0deg` / `calm_tell_closeup` / `wsop_rail_holecam` shot!).
    if (
      this.dualMonitors?.active &&
      this.dualMonitors.mode !== 'interactive_target' &&
      this.camera.cutawayKind !== 'iso_actor_0deg' &&
      this.camera.cutawayKind !== 'calm_tell_closeup' &&
      this.camera.cutawayKind !== 'wsop_rail_holecam' &&
      this.lastKnownGameId &&
      !this.showdown?.active &&
      !this.activeSplitScreen?.active
    ) {
      const activeFeed = this.dualMonitors.feeds.find((f) => f.isSelected);
      this.activateStudioMonitorsForMatch(
        {
          gameId: this.lastKnownGameId,
          activeSeatId: activeFeed?.seatId ?? null,
          emitLowerThird: false,
        },
        0,
      );
    }
    return snap;
  }

  // --- Banter & Chyron Orchestration ---

  private emitBanterVocalOnce(item: ActiveBanterItem | null): void {
    if (
      this.zeroWordSaladMode ||
      !this.voiceFoleyEnabled ||
      !item ||
      item.seatId === 'human' ||
      item.id === this.lastVoicedBanterId
    ) {
      return;
    }
    const mood: AnimalVocalMood =
      item.vocalMood ??
      (item.tone === 'warning' ? 'salty' : item.tone === 'positive' ? 'cheer' : 'curious');
    this.lastVoicedBanterId = item.id;
    void this.audioBridge?.playAnimalVocal?.(
      item.mascotId,
      mood,
      normalizeToCardinalCompass(item.seatCompass),
    );
  }

  public dismissBanter(): boolean {
    return this.banterQueue.dismissActive();
  }

  public enqueuePlayerQuip(
    quip: {
      speakerName: string;
      text: string;
      tone?: 'neutral' | 'positive' | 'warning';
      dwellMs?: number;
      mascotId?: MascotId;
    },
    rivalReply: BanterCandidate | undefined,
    nowMs: number,
  ): BanterEnqueueResult {
    const replyPaceScale = rivalReply
      ? this.tempoTracker.getEffectiveCadenceScale(rivalReply.mascotId, this.prefs.pacePreset)
      : 1.0;
    return this.banterQueue.enqueuePlayerQuip(quip, rivalReply, nowMs, replyPaceScale);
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
      gameId?: GameId;
      escalationTier?: EscalationTier;
      streakLabel?: string;
      suitAccent?: BroadcastSuitAccent;
      strikeStep?: 1 | 2 | 3 | 4;
      streetStep?: 1 | 2 | 3 | 4;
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
    const resolvedGameId = opts.gameId ?? this.gameBug?.gameId;
    const resolvedTier = opts.escalationTier ?? this.momentum.escalationTier;
    this.chyron = {
      badge,
      detail,
      tone: opts.tone ?? 'gold',
      priority,
      startedAtMs: nowMs,
      expiresAtMs: nowMs + dur,
      analystOnly: Boolean(opts.analystOnly),
      isOdds: Boolean(opts.isOdds),
      ...(resolvedGameId ? { gameId: resolvedGameId } : {}),
      escalationTier: resolvedTier,
      ...(opts.streakLabel ? { streakLabel: clampChyronBadge(opts.streakLabel, 14) } : {}),
      ...(opts.suitAccent ? { suitAccent: opts.suitAccent } : {}),
      ...(opts.strikeStep ? { strikeStep: opts.strikeStep } : {}),
      ...(opts.streetStep ? { streetStep: opts.streetStep } : {}),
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
    // [Graphics #1 Candidate #3 Catch (`s3_05c`)]: Keep active Split-Screen `potLabel`, `subHeadline`, and
    // `secondarySubtitle` 1:1 live-synced with `gameBug.pokerPotAmount` so top header (`POT $250`) and
    // Split-Screen (`● LIVE · POT $250` / `POT $250 · HEAD-TO-HEAD`) NEVER disagree!
    if (
      this.activeSplitScreen?.active &&
      this.gameBug?.gameId === 'poker_holdem' &&
      typeof this.gameBug.pokerPotAmount === 'number' &&
      this.gameBug.pokerPotAmount > 0
    ) {
      const livePot = `POT $${Math.round(this.gameBug.pokerPotAmount).toLocaleString('en-US')}`;
      const replaceStalePot = (s: string | null | undefined): string | null =>
        s ? s.replace(/\bPOT\s+\$[\d,]+/gi, livePot) : (s ?? null);
      this.activeSplitScreen = {
        ...this.activeSplitScreen,
        potLabel: livePot,
        subHeadline: replaceStalePot(this.activeSplitScreen.subHeadline),
        primaryStackLabel: replaceStalePot(this.activeSplitScreen.primaryStackLabel),
        secondarySubtitle: replaceStalePot(this.activeSplitScreen.secondarySubtitle),
      };
    }
    // [BUG-S3-C5-01]: Keep active `.bc-tv-lower-third` live-synced with `pokerPotAmount` too so
    // top cornice (`POT $375`) and lower-third (`POT $375 · STAKES LIVE`) NEVER disagree!
    if (
      this.tvLowerThird?.active &&
      this.gameBug?.gameId === 'poker_holdem' &&
      typeof this.gameBug.pokerPotAmount === 'number' &&
      this.gameBug.pokerPotAmount > 0
    ) {
      const livePot = `POT $${Math.round(this.gameBug.pokerPotAmount).toLocaleString('en-US')}`;
      this.tvLowerThird = {
        ...this.tvLowerThird,
        headline: this.tvLowerThird.headline.replace(/\bPOT\s+\$[\d,]+/gi, livePot),
        kicker: this.tvLowerThird.kicker.replace(/\bPOT\s+\$[\d,]+/gi, livePot),
      };
    }
    if (
      this.activeActionStatement?.active &&
      this.gameBug?.gameId === 'poker_holdem' &&
      typeof this.gameBug.pokerPotAmount === 'number' &&
      this.gameBug.pokerPotAmount > 0
    ) {
      const livePot = `POT $${Math.round(this.gameBug.pokerPotAmount).toLocaleString('en-US')}`;
      this.activeActionStatement = {
        ...this.activeActionStatement,
        headline: this.activeActionStatement.headline.replace(/\bPOT\s+\$[\d,]+/gi, livePot),
        text: this.activeActionStatement.text.replace(/\bPOT\s+\$[\d,]+/gi, livePot),
      };
    }
  }

  public getGameBug(): BroadcastGameBugState | null {
    return this.gameBug ? { ...this.gameBug } : null;
  }

  /** Fires a diegetic crimson edge-pulse + table glass flash when Hearts break. */
  public triggerHeartsBrokenPulse(nowMs: number, durationMs = 1150): number {
    this.heartsBrokenPulseSeq += 1;
    this.heartsBrokenPulseUntilMs = nowMs + Math.max(500, durationMs);
    return this.heartsBrokenPulseSeq;
  }

  /**
   * Stage 5 Silent, Camera-Matched TV Transition Trigger (Producer #1 & #10):
   * - ZERO audio wipe/swoosh sound ever fired!
   * - `'straight_cut'` emits no visual graphic (pure TV control-room cut).
   * - `'light_slash'` is hard-throttled (`>= 12,000ms` cooldown) and automatically steps down
   *   to restrained `'graphic_bar_wipe'` / `'shutter_blink'` if called again within cooldown.
   */
  public triggerSilentTransition(
    kind: BroadcastTransitionKind,
    tone: 'gold' | 'crimson' | 'emerald' | 'cobalt' = 'gold',
    nowMs = 0,
  ): BroadcastTransitionKind {
    if (kind === 'straight_cut') {
      this.broadcastTransitionKind = 'straight_cut';
      return 'straight_cut';
    }
    let resolvedKind: BroadcastTransitionKind = kind;
    if (kind === 'light_slash') {
      const effectiveNow = nowMs > 0 ? nowMs : Date.now();
      if (effectiveNow - this.lastLightSlashAtMs < 12_000) {
        resolvedKind =
          this.activeTelevisedStyle === 'late_night_cinema' ? 'shutter_blink' : 'graphic_bar_wipe';
      } else {
        this.lastLightSlashAtMs = effectiveNow;
      }
    }
    this.broadcastTransitionKind = resolvedKind;
    this.broadcastWipeTone = tone;
    this.broadcastWipeSeq += 1;
    return resolvedKind;
  }

  public getHeroParticipationState(): BroadcastHeroParticipationState {
    return this.heroParticipationState;
  }

  public setHeroParticipationState(state: BroadcastHeroParticipationState): void {
    this.heroParticipationState = state;
  }

  private makeRejectedCameraDecision(
    reason: BroadcastCameraDecision['reason'],
  ): BroadcastCameraDecision {
    return {
      accepted: false,
      reason,
      tier: this.camera.tier,
      cutawayKind: this.camera.cutawayKind,
      directorOwned: this.camera.directorOwned,
      shotRequest: this.camera.shotRequest,
      leanDeg: this.camera.leanDeg,
      cooldownRemainingMs: 0,
    };
  }

  /**
   * Stage 5 Expanded Camera #1 (`#11/#15`): Low *High Stakes Poker* Chip-Rail Macro Angle
   * skimming across Hero's cards & chip stacks toward the center pot (pot pushes, big raises, Beat-2 payout).
   */
  public requestChipRailMacro(
    req: {
      gameId?: GameId;
      focusSeatOrId?: string | null;
      holdMs?: number;
      transition?: BroadcastTransitionKind;
    },
    nowMs = 0,
  ): BroadcastCameraDecision {
    if (this.activeViewMode !== 'tv_broadcast' || this.prefs.cameraIntensity === 'steady') {
      return this.makeRejectedCameraDecision('steady_mode_suppressed');
    }
    const holdMs = Math.round(clamp(req.holdMs ?? 1700, 1000, 2800));
    const shotRequest: BroadcastDirectorShotRequest = {
      preset: 'chip_rail_macro' as DirectorShotPreset,
      stage5Preset: 'chip_rail_macro',
      ...(req.focusSeatOrId ? { focusSeatOrId: req.focusSeatOrId } : {}),
      yawOffsetRad: 0,
      cameraLanguage: 'tv_control_room_cut',
      shallowDofBokeh: false,
      bokehStrength01: 0,
      broadcastStyle: this.activeTvStyle,
      blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
      holdMs,
    };
    this.activeSplitScreen = null;
    this.triggerSilentTransition(req.transition ?? 'straight_cut', 'gold', nowMs);
    this.camera = {
      ...this.camera,
      tier: 1,
      cutawayKind: 'chip_rail_macro',
      directorOwned: true,
      focusSeatOrId: req.focusSeatOrId ?? null,
      leanDeg: 0,
      activeUntilMs: nowMs > 0 ? nowMs + holdMs : 0,
      shotRequest,
    };
    this.budgetDistinctEightCams.add('cam_5_table_rail_pot');
    this.accumulateCameraBudget(nowMs);
    this.audioBridge?.setCameraPerspectiveMix?.('overhead_felt', { transitionMs: 70 });
    return {
      accepted: true,
      reason: 'applied',
      tier: 1,
      cutawayKind: 'chip_rail_macro',
      directorOwned: true,
      shotRequest,
      leanDeg: 0,
      cooldownRemainingMs: 0,
    };
  }

  /**
   * Stage 5 Expanded Camera #2 (`#12/#15`): Dedicated Above-Table Card-Laydown Overhead Reveal
   * framing 100% of Old Maid pairs, Go Fish 4-card books, Gin melds, Poker boards & Beat-1 Showdown proof uncovered!
   */
  public requestCardLaydownReveal(
    req: {
      gameId?: GameId;
      headline?: string | null;
      holdMs?: number;
      holdIndefinitely?: boolean;
      transition?: BroadcastTransitionKind;
    },
    nowMs = 0,
  ): BroadcastCameraDecision {
    if (this.activeViewMode !== 'tv_broadcast' || this.prefs.cameraIntensity === 'steady') {
      return this.makeRejectedCameraDecision('steady_mode_suppressed');
    }
    // [Stage 6 Law 1 — Auditor `[BUG-S6-C1-04/06]` & Exec Driver Old Maid 0-Cut Lock]:
    // When Old Maid or Blackjack is ALREADY locked on Sticky Stage (`iso_actor_0deg` or `overhead_felt_action` + `studio_strip`),
    // NEVER bounce away to `card_laydown_overhead` / `corner_loupes` on routine pair lays or dealer flips (`0` cuts!).
    if (
      !this.showdown?.active &&
      !req.holdIndefinitely &&
      (req.gameId === 'old_maid' || req.gameId === 'blackjack') &&
      (this.camera.cutawayKind === 'iso_actor_0deg' ||
        (this.camera.cutawayKind === 'overhead_felt_action' && Boolean(this.dualMonitors?.active)))
    ) {
      return {
        accepted: true,
        reason: 'calm_hold_preserved',
        tier: this.camera.tier,
        cutawayKind: this.camera.cutawayKind,
        directorOwned: this.camera.directorOwned,
        shotRequest: this.camera.shotRequest ? { ...this.camera.shotRequest } : null,
        leanDeg: 0,
        cooldownRemainingMs: 0,
      };
    }
    const tc = this.tableCam.getSnapshot();
    const isPortrait = tc.orientation === 'portrait' || (tc.viewportWidth > 0 && tc.viewportWidth < 760);
    const holdMs = req.holdIndefinitely ? 0 : Math.round(clamp(req.holdMs ?? 1950, 1200, 3600));
    const shotRequest: BroadcastDirectorShotRequest = {
      preset: 'card_laydown_overhead' as DirectorShotPreset,
      stage5Preset: 'card_laydown_overhead',
      yawOffsetRad: 0,
      cameraLanguage: 'tv_control_room_cut',
      steepTableOnlyOverhead: true,
      fov: isPortrait ? 55 : 47,
      shallowDofBokeh: false,
      bokehStrength01: 0,
      broadcastStyle: this.activeTvStyle,
      blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
      holdMs,
    };
    this.activeSplitScreen = null;
    // [Plate `18v2` — `18_broadcast_overhead_rect_loupes_TARGET.jpg` — ZERO CIRCLES!]:
    // During mid-hand card laydowns (`gin_rummy` Knock/Meld, `go_fish` 4-Card Book, `crazy_eights` Wild-8 chain,
    // `old_maid` pair laydown), frame the macro felt cleanly between Twin Chamfered-Rectangular Corner `0°` Cams!
    if (
      !this.showdown?.active &&
      req.gameId &&
      (req.gameId === 'gin_rummy' || req.gameId === 'go_fish' || req.gameId === 'crazy_eights' || req.gameId === 'old_maid')
    ) {
      this.activateCornerLoupesLaydown({ gameId: req.gameId, headline: req.headline ?? null }, nowMs);
    }
    this.triggerSilentTransition(req.transition ?? 'straight_cut', 'emerald', nowMs);
    this.camera = {
      ...this.camera,
      tier: 2,
      cutawayKind: 'card_laydown_overhead',
      directorOwned: true,
      focusSeatOrId: null,
      leanDeg: 0,
      activeUntilMs: req.holdIndefinitely || nowMs <= 0 ? 0 : nowMs + holdMs,
      shotRequest,
    };
    this.budgetDistinctEightCams.add('cam_6_macro_card_reveal');
    this.accumulateCameraBudget(nowMs);
    this.audioBridge?.setCameraPerspectiveMix?.('overhead_felt', { transitionMs: 60 });
    return {
      accepted: true,
      reason: 'applied',
      tier: 2,
      cutawayKind: 'card_laydown_overhead',
      directorOwned: true,
      shotRequest,
      leanDeg: 0,
      cooldownRemainingMs: 0,
    };
  }

  /**
   * Superstar Wave Plate `18v2` (`18_broadcast_overhead_rect_loupes_TARGET.jpg` — ZERO CIRCLES!):
   * Mounts Twin Chamfered-Rectangular Antique-Brass Corner `0°` Cams pinned top-left & top-right with an open
   * center sky/rail gap directly above the Macro Overhead felt during Gin Knocks, Go Fish Books & Wild-8 chains!
   */
  public activateCornerLoupesLaydown(
    req: {
      gameId: GameId;
      activeSeatId?: string | null;
      headline?: string | null;
    },
    nowMs = 0,
  ): BroadcastDualMonitorsState | null {
    if (
      this.prefs.cameraIntensity === 'steady' ||
      this.activeViewMode !== 'tv_broadcast' ||
      this.activeSplitScreen?.active
    ) {
      return null;
    }
    const elimSet = new Set(this.eliminatedSeatIds.map((e) => e.trim().toLowerCase()));
    const seenMascots = new Set<string>();
    const feeds: BroadcastDualMonitorFeedItem[] = [];
    const activeLow = String(req.activeSeatId ?? '').trim().toLowerCase();
    const order = [
      ...(activeLow ? [activeLow] : []),
      ...CANONICAL_STUDIO_SEAT_ORDER,
      ...Object.keys(this.lastSeatTelemetryById),
    ];
    for (const rawKey of order) {
      if (feeds.length >= 2) break;
      const k = rawKey.trim().toLowerCase();
      if (!k || k === 'dealer' || elimSet.has(k) || !isDistinctNonHumanRivalId(k)) continue;
      const entry = this.lastSeatTelemetryById[k];
      if (!entry?.mascotId || seenMascots.has(entry.mascotId)) continue;
      seenMascots.add(entry.mascotId);
      const isActor = Boolean(activeLow && k === activeLow);
      const statLine =
        isActor && req.headline
          ? fitBroadcastText(req.headline, 18)
          : typeof entry.handCount === 'number'
            ? `${Math.max(0, Math.round(entry.handCount))} cards`
            : typeof entry.score === 'number'
              ? `${Math.round(entry.score)} pts`
              : entry.heartRateBpm
                ? `♥${entry.heartRateBpm}`
                : 'WATCHING';
      feeds.push({
        seatId: k,
        mascotId: entry.mascotId,
        name: entry.name || resolveMascotDisplayName(entry.mascotId) || k.toUpperCase(),
        statLine,
        askButtonLabel: '',
        isTargetable: false,
        isSelected: isActor,
        isFolded: Boolean(entry.isFolded),
        ...(entry.temperament && entry.temperament !== 'calm' ? { temperament: entry.temperament } : {}),
        ...(entry.temperamentLabel ? { temperamentLabel: entry.temperamentLabel } : {}),
      });
    }
    if (feeds.length < 2) return null;
    this.pipFeed = null;
    const mounted = this.setDualMonitorFeeds({
      gameId: req.gameId,
      mode: 'corner_loupes',
      promptTitle: req.headline ? fitBroadcastText(req.headline.toUpperCase(), 32) : '',
      networkLabel: this.activeTvChannel?.code ?? 'LIVE',
      feeds,
    });
    if (mounted) {
      this.budgetDistinctEightCams.add('cam_4_dual_table_watch');
      if (nowMs > 0) this.accumulateCameraBudget(nowMs);
    }
    return mounted;
  }

  /**
   * Superstar Wave Plate `20` (`20_broadcast_redzone_control_mosaic_TARGET.jpg` — 100% CHAMFERED RECTANGLES!):
   * Asymmetric RedZone Control-Room Mosaic (`60%` large left crimson-rimmed `ON AIR` spotlight `0°` cam + `40%`
   * right vertical 2- or 3-feed mini reaction stack) for Hearts Shoot-the-Moon Watch, Folded Poker Spectate & Hot Streaks!
   */
  public activateRedZoneMosaic(
    req: {
      gameId: GameId;
      spotlightSeatId?: string | null;
      spotlightTag?: string | null;
      bannerTag?: string | null;
    },
    nowMs = 0,
  ): BroadcastDualMonitorsState | null {
    if (
      this.prefs.cameraIntensity === 'steady' ||
      this.activeViewMode !== 'tv_broadcast' ||
      this.showdown?.active ||
      this.activeSplitScreen?.active
    ) {
      return null;
    }
    if (req.gameId === 'go_fish') {
      return this.activateStudioMonitorsForMatch({ gameId: 'go_fish', emitLowerThird: false }, nowMs);
    }
    const elimSet = new Set(this.eliminatedSeatIds.map((e) => e.trim().toLowerCase()));
    const seenMascots = new Set<string>();
    const feeds: BroadcastDualMonitorFeedItem[] = [];
    const spotLow = String(req.spotlightSeatId ?? '').trim().toLowerCase();
    const order = [
      ...(spotLow ? [spotLow] : []),
      ...CANONICAL_STUDIO_SEAT_ORDER,
      ...Object.keys(this.lastSeatTelemetryById),
    ];
    for (const rawKey of order) {
      if (feeds.length >= 4) break;
      const k = rawKey.trim().toLowerCase();
      if (!k || k === 'dealer' || elimSet.has(k) || !isDistinctNonHumanRivalId(k)) continue;
      const entry = this.lastSeatTelemetryById[k];
      if (!entry?.mascotId || seenMascots.has(entry.mascotId)) continue;
      seenMascots.add(entry.mascotId);
      const isSpot = feeds.length === 0;
      const statLine = isSpot && req.spotlightTag
        ? fitBroadcastText(req.spotlightTag.toUpperCase(), 22)
        : req.gameId === 'poker_holdem' && typeof entry.stackChips === 'number'
          ? `$${Math.round(entry.stackChips).toLocaleString('en-US')}`
          : req.gameId === 'hearts' && typeof entry.score === 'number'
            ? `${Math.round(entry.score)} PTS`
            : typeof entry.handCount === 'number'
              ? `${Math.max(0, Math.round(entry.handCount))}c`
              : entry.heartRateBpm
                ? `♥${entry.heartRateBpm}`
                : 'LIVE';
      feeds.push({
        seatId: k,
        mascotId: entry.mascotId,
        name: entry.name || resolveMascotDisplayName(entry.mascotId) || k.toUpperCase(),
        subtitle: isSpot ? (req.bannerTag ? fitBroadcastText(req.bannerTag.toUpperCase(), 14) : 'ON AIR') : null,
        statLine,
        askButtonLabel: '',
        isTargetable: false,
        isSelected: isSpot,
        isFolded: Boolean(entry.isFolded && !isSpot),
        isAllIn: Boolean(entry.isAllIn),
        ...(entry.temperament && entry.temperament !== 'calm' ? { temperament: entry.temperament } : {}),
        ...(entry.temperamentLabel ? { temperamentLabel: entry.temperamentLabel } : {}),
      });
    }
    if (feeds.length < 3) return null;
    this.pipFeed = null;
    const mounted = this.setDualMonitorFeeds({
      gameId: req.gameId,
      mode: 'redzone_mosaic',
      promptTitle: req.bannerTag ? fitBroadcastText(req.bannerTag.toUpperCase(), 28) : 'REDZONE LIVE',
      networkLabel: this.activeTvChannel?.code ?? 'LIVE',
      feeds,
    });
    if (mounted) {
      this.budgetDistinctEightCams.add('cam_4_dual_table_watch');
      if (nowMs > 0) this.accumulateCameraBudget(nowMs);
    }
    return mounted;
  }

  /**
   * Superstar Wave Plate `19` (`19_broadcast_wsop_rail_holecam_TARGET.jpg`):
   * Ultra-Low WSOP Rail-Level / Hole-Cam (`0` monitor boxes!) skimming past giant foreground curled hole cards
   * & towering clay chips dead-on `0°` toward the rim-lit active rival on River shoves, All-In calls & BJ Doubles!
   */
  public requestWsopRailHoleCam(
    req: {
      gameId?: GameId;
      focusSeatOrId?: string | null;
      actionHeadline?: string | null;
      oddsTag?: string | null;
      holdMs?: number;
      transition?: BroadcastTransitionKind;
    },
    nowMs = 0,
  ): BroadcastCameraDecision {
    if (this.activeViewMode !== 'tv_broadcast' || this.prefs.cameraIntensity === 'steady') {
      return this.makeRejectedCameraDecision('steady_mode_suppressed');
    }
    const paceMul = PACE_PRESET_MULTIPLIERS[this.prefs.pacePreset];
    const holdMs = Math.round(clamp(req.holdMs ?? 2400, 1500, 3800) * paceMul);
    const focus = isDistinctNonHumanRivalId(req.focusSeatOrId) ? req.focusSeatOrId!.trim() : 'north';
    const shotRequest: BroadcastDirectorShotRequest = {
      preset: 'wsop_rail_holecam' as DirectorShotPreset,
      stage5Preset: 'wsop_rail_holecam',
      focusSeatOrId: focus,
      yawOffsetRad: 0,
      cameraLanguage: 'tv_control_room_cut',
      shallowDofBokeh: false,
      bokehStrength01: 0,
      spotlightDim01: 0.35,
      broadcastStyle: this.activeTvStyle,
      blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
      holdMs,
    };
    // Plate `19` Zero-Monitor-Box Law: clear ALL PiP, Monitor walls & Split seams for pure cinematic focus!
    this.activeSplitScreen = null;
    this.dualMonitors = null;
    this.pipFeed = null;
    this.triggerSilentTransition(req.transition ?? 'shutter_blink', 'crimson', nowMs);
    this.camera = {
      ...this.camera,
      tier: 2,
      cutawayKind: 'wsop_rail_holecam',
      directorOwned: true,
      focusSeatOrId: focus,
      leanDeg: 0,
      activeUntilMs: nowMs > 0 ? nowMs + holdMs : 0,
      shotRequest,
    };
    if (req.actionHeadline) {
      const combinedStmt = req.oddsTag ? `${req.actionHeadline} · ${req.oddsTag}` : req.actionHeadline;
      this.setActionStatement(
        {
          gameId: req.gameId ?? this.lastKnownGameId ?? 'poker_holdem',
          actorSeatId: focus,
          actorName: this.resolveContenderTelemetryMeta(focus).name,
          headline: combinedStmt,
          text: combinedStmt,
          outcomeKind: 'bet',
          phase: 'action',
          tone: 'crimson',
          durationMs: holdMs,
        },
        nowMs,
      );
    }
    this.recordContinuityCut('wsop_rail_holecam', TV_PROGRAM_BUS_HARD_CUT_MS, nowMs);
    this.budgetDistinctEightCams.add('cam_5_table_rail_pot');
    this.accumulateCameraBudget(nowMs);
    this.audioBridge?.setCameraPerspectiveMix?.('iso_0deg', { seatOrId: focus, transitionMs: 60 });
    return {
      accepted: true,
      reason: 'applied',
      tier: 2,
      cutawayKind: 'wsop_rail_holecam',
      directorOwned: true,
      shotRequest,
      leanDeg: 0,
      cooldownRemainingMs: 0,
    };
  }

  /**
   * Stage 5 Expanded Camera #3 (`#13`): Unobstructed War 4th-Card Split Reveal + Face-Up Spoils
   * holding cleanly while `awaitingSpoilsCollect` waits for the player's tap-to-collect!
   */
  public requestWarFourthCardReveal(
    req: {
      awaitingSpoilsCollect?: boolean;
      holdMs?: number;
      transition?: BroadcastTransitionKind;
    },
    nowMs = 0,
  ): BroadcastCameraDecision {
    if (this.activeViewMode !== 'tv_broadcast' || this.prefs.cameraIntensity === 'steady') {
      return this.makeRejectedCameraDecision('steady_mode_suppressed');
    }
    const holdIndef = Boolean(req.awaitingSpoilsCollect);
    const holdMs = holdIndef ? 0 : Math.round(clamp(req.holdMs ?? 2400, 1400, 3800));
    const shotRequest: BroadcastDirectorShotRequest = {
      preset: 'war_4th_card_split' as DirectorShotPreset,
      stage5Preset: 'war_4th_card_split',
      yawOffsetRad: 0,
      cameraLanguage: 'tv_control_room_cut',
      steepTableOnlyOverhead: true,
      shallowDofBokeh: false,
      bokehStrength01: 0,
      broadcastStyle: this.activeTvStyle,
      blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
      holdMs,
    };
    this.activeSplitScreen = null;
    this.dualMonitors = null;
    // [Plate `16_broadcast_2p_war_4th_card_split_TARGET.jpg`]: Pair Graphics' tuned unobstructed 4th-Card + Spoils
    // overhead camera with a live `0°` Rival Reaction PiP above the cards so the opponent stays visibly reacting!
    const warRivalEntry = Object.entries(this.lastSeatTelemetryById).find(
      ([k]) => isDistinctNonHumanRivalId(k) && k !== 'dealer',
    );
    if (warRivalEntry && warRivalEntry[1]?.mascotId) {
      const [warSeatId, warMeta] = warRivalEntry;
      this.pipFeed = {
        active: true,
        seatId: warSeatId,
        mascotId: warMeta.mascotId,
        name: warMeta.name || resolveMascotDisplayName(warMeta.mascotId) || 'Rival',
        statusLabel: holdIndef ? 'SPOILS LIVE' : '4TH-CARD WAR',
        mainSeatId: 'felt_overhead',
        mainMascotId: null,
        heartRateBpm: warMeta.heartRateBpm ?? null,
        framingMode: 'front_0deg_headshot',
      };
    }
    this.triggerSilentTransition(req.transition ?? 'split_slide_in', 'crimson', nowMs);
    this.camera = {
      ...this.camera,
      tier: 2,
      cutawayKind: 'war_4th_card_split',
      directorOwned: true,
      focusSeatOrId: null,
      leanDeg: 0,
      activeUntilMs: holdIndef || nowMs <= 0 ? 0 : nowMs + holdMs,
      shotRequest,
    };
    this.budgetDistinctEightCams.add('cam_6_macro_card_reveal');
    this.accumulateCameraBudget(nowMs);
    this.audioBridge?.setCameraPerspectiveMix?.('overhead_felt', { transitionMs: 60 });
    return {
      accepted: true,
      reason: 'applied',
      tier: 2,
      cutawayKind: 'war_4th_card_split',
      directorOwned: true,
      shotRequest,
      leanDeg: 0,
      cooldownRemainingMs: 0,
    };
  }

  /**
   * Stage 5 Expanded Camera #4 (`#11` + Producer `5:39 PM` Zero-Side-View `0°` Broadcast Mandate):
   * Match-Open Establisher in `tv_broadcast` NEVER emits wide flat oblique side-seat rows!
   * - On 3P–6P tables (`activeRivalCount >= 2` & non-Blackjack): opens on Steep Overhead Felt + `0°` Studio Monitor Wall!
   * - On 2P tables (or Blackjack): opens dead-center straight-on `0°` `iso_actor_0deg` framing North rival + venue!
   */
  public requestBriefRoomEstablisher(gameId?: GameId, nowMs = 0): BroadcastCameraDecision {
    if (
      this.activeViewMode !== 'tv_broadcast' ||
      this.prefs.cameraIntensity === 'steady' ||
      this.briefRoomEstablisherUsedThisMatch
    ) {
      return this.makeRejectedCameraDecision('tier2_cooldown_active');
    }
    this.briefRoomEstablisherUsedThisMatch = true;
    const holdMs = 1450;
    const useMultiMonitorWall =
      this.lastKnownActiveRivalCount >= 2 &&
      gameId !== 'blackjack' &&
      gameId !== 'gin_rummy' &&
      gameId !== 'classic_war';
    const resolvedPreset: DirectorShotPreset = useMultiMonitorWall
      ? 'overhead_felt_action'
      : 'iso_actor_0deg';
    const resolvedKind: BroadcastCutawayKind = useMultiMonitorWall
      ? 'overhead_felt_action'
      : 'iso_actor_0deg';
    const shotRequest: BroadcastDirectorShotRequest = {
      preset: resolvedPreset,
      ...(useMultiMonitorWall ? { steepTableOnlyOverhead: true } : { focusSeatOrId: 'north' }),
      yawOffsetRad: 0,
      cameraLanguage: 'tv_control_room_cut',
      shallowDofBokeh: false,
      bokehStrength01: 0,
      broadcastStyle: this.activeTvStyle,
      blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
      holdMs,
    };
    this.activeSplitScreen = null;
    this.pipFeed = null;
    if (useMultiMonitorWall && gameId) {
      this.activateStudioMonitorsForMatch({ gameId, emitLowerThird: false }, nowMs);
    } else {
      this.dualMonitors = null;
    }
    this.triggerSilentTransition('graphic_bar_wipe', 'gold', nowMs);
    this.camera = {
      ...this.camera,
      tier: 1,
      cutawayKind: resolvedKind,
      directorOwned: true,
      focusSeatOrId: useMultiMonitorWall ? null : 'north',
      leanDeg: 0,
      activeUntilMs: nowMs > 0 ? nowMs + holdMs : 0,
      shotRequest,
    };
    this.accumulateCameraBudget(nowMs);
    this.audioBridge?.setCameraPerspectiveMix?.(
      useMultiMonitorWall ? 'overhead_felt' : 'iso_0deg',
      { seatOrId: useMultiMonitorWall ? null : 'north', transitionMs: 80 },
    );
    return {
      accepted: true,
      reason: 'applied',
      tier: 1,
      cutawayKind: resolvedKind,
      directorOwned: true,
      shotRequest,
      leanDeg: 0,
      cooldownRemainingMs: 0,
    };
  }

  /**
   * Stage 5 Expanded Camera #5 (`#11/#14` + Producer `5:39 PM` Straight-On `0°` Multi-Window Variety):
   * Restrained Tight `0°` Calm Tell Close-Up showcasing Graphics #1's organic head tilts/nods/turns,
   * card/table eye gaze & smooth eyelid blinks — and on 3P+ tables optionally auto-pairing a DISTINCT
   * reacting rival in a `0°` Corner PiP (`0` duplicates)!
   */
  public requestCalmTellCloseup(
    req: {
      focusSeatOrId: string;
      gameId?: GameId;
      holdMs?: number;
      transition?: BroadcastTransitionKind;
      reactionPipSeatId?: string | null;
    },
    nowMs = 0,
  ): BroadcastCameraDecision {
    if (
      this.activeViewMode !== 'tv_broadcast' ||
      this.prefs.cameraIntensity === 'steady' ||
      !isDistinctNonHumanRivalId(req.focusSeatOrId)
    ) {
      return this.makeRejectedCameraDecision('steady_mode_suppressed');
    }
    const seat = req.focusSeatOrId.trim();
    const holdMs = Math.round(clamp(req.holdMs ?? 2100, 1300, 3200));
    const shotRequest: BroadcastDirectorShotRequest = {
      preset: 'calm_tell_closeup' as DirectorShotPreset,
      stage5Preset: 'calm_tell_closeup',
      focusSeatOrId: seat,
      yawOffsetRad: 0,
      cameraLanguage: 'tv_control_room_cut',
      shallowDofBokeh: false,
      bokehStrength01: 0,
      broadcastStyle: this.activeTvStyle,
      blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
      holdMs,
    };
    // Hard Zero-Duplicate Character Law: straight-on `calm_tell_closeup` NEVER shows the same rival in Studio Monitors or PiP!
    this.activeSplitScreen = null;
    this.dualMonitors = null;
    if (this.pipFeed?.active && this.pipFeed.seatId.trim().toLowerCase() === seat.toLowerCase()) {
      this.pipFeed = null;
    }
    // On 3P+ tables, optionally attach a DISTINCT reacting rival in a `0°` Corner PiP (2-camera straight-on `0°` pairing!)
    const mainMeta = this.resolveContenderTelemetryMeta(seat, null);
    const mainMascotLow = String(mainMeta.mascotId ?? '').trim().toLowerCase();
    const preferredPipId = isDistinctNonHumanRivalId(req.reactionPipSeatId)
      ? req.reactionPipSeatId!.trim()
      : null;
    if (this.lastKnownActiveRivalCount >= 2 && req.gameId !== 'blackjack') {
      const pipBio =
        (preferredPipId && preferredPipId.toLowerCase() !== seat.toLowerCase()
          ? this.lastBiometricRivals.find((b) => String(b.seatId ?? '').trim().toLowerCase() === preferredPipId.toLowerCase())
          : undefined) ??
        this.lastBiometricRivals.find((b) => {
          const sid = String(b.seatId ?? '').trim();
          if (!isDistinctNonHumanRivalId(sid) || sid.toLowerCase() === seat.toLowerCase()) return false;
          if (this.eliminatedSeatIds.some((e) => e.toLowerCase() === sid.toLowerCase())) return false;
          const mLow = String(b.mascotId ?? '').trim().toLowerCase();
          if (mainMascotLow && mLow && mLow === mainMascotLow) return false;
          return true;
        });
      if (pipBio && isDistinctNonHumanRivalId(pipBio.seatId)) {
        const pipMeta = this.resolveContenderTelemetryMeta(pipBio.seatId.trim(), pipBio.mascotId ?? null);
        const resolvedPipMascot = pipBio.mascotId ?? pipMeta.mascotId ?? null;
        if (resolvedPipMascot) {
          this.setPipReactionFeed(
            {
              seatId: pipBio.seatId.trim(),
              mascotId: resolvedPipMascot,
              name: pipMeta.name || pipBio.seatId.trim().toUpperCase(),
              statusLabel: 'WATCHING',
              mainSeatId: seat,
              mainMascotId: mainMeta.mascotId ?? null,
              heartRateBpm: pipBio.heartRateBpm ?? null,
            },
            {
              mainSeatId: seat,
              mainMascotId: mainMeta.mascotId ?? null,
              activeRivalCount: this.lastKnownActiveRivalCount,
            },
          );
        }
      }
    }
    this.triggerSilentTransition(req.transition ?? 'shutter_blink', 'gold', nowMs);
    this.camera = {
      ...this.camera,
      tier: 1,
      cutawayKind: 'calm_tell_closeup',
      directorOwned: true,
      focusSeatOrId: seat,
      leanDeg: 0,
      activeUntilMs: nowMs > 0 ? nowMs + holdMs : 0,
      shotRequest,
    };
    this.budgetDistinctEightCams.add('cam_1_iso_0deg');
    this.accumulateCameraBudget(nowMs);
    this.audioBridge?.setCameraPerspectiveMix?.('iso_0deg', { seatOrId: seat, transitionMs: 70 });
    return {
      accepted: true,
      reason: 'applied',
      tier: 1,
      cutawayKind: 'calm_tell_closeup',
      directorOwned: true,
      shotRequest,
      leanDeg: 0,
      cooldownRemainingMs: 0,
    };
  }

  /** Immediately advances a 3-Beat Tabletop Result Stage to Beat 3 (`result_strip`) on player tap. */
  public advanceShowdownToResultStrip(): BroadcastShowdownState | null {
    this.showdownManualSkippedToStrip = true;
    if (!this.showdown) return null;
    this.showdown = {
      ...this.showdown,
      resultStageBeat: 'result_strip',
    };
    return { ...this.showdown };
  }

  // --- On-Table Showdown & 1-Tap X-Ray Turning Point State ---

  public setShowdownState(state: BroadcastShowdownState | null, nowMs?: number): void {
    if (!state) {
      this.showdown = null;
      this.showdownBeatStartedAtMs = 0;
      this.showdownManualSkippedToStrip = false;
      if (this.heroParticipationState === 'showdown') {
        this.heroParticipationState = 'active';
      }
      return;
    }
    const isFreshShowdownOpen = Boolean(state.active && !this.showdown?.active);
    // [BUG-MARATHON-01 & BUG-MARATHON-02] Immediately clear active PiP, Dual Monitors, and stale street
    // chyrons (`THE TURN · 4th Street live`) on settled hand/Showdown so PiP NEVER covers `Dealer 20` / `Dealer Soft 21`
    // and stale betting street banners NEVER linger over hand settlement!
    if (state.active) {
      this.heroParticipationState = 'showdown';
      this.pipFeed = null;
      this.dualMonitors = null;
      this.activeActionStatement = null;
      this.audioBridge?.setTensionHeartbeatBpm?.(null);
      // [Mobile UI Live Catch `hw_04_bj_midhand_448.png`]: Always retire active Split-Screen when hand settlement /
      // Showdown opens so `YOUR HAND / BET $25` NEVER overlaps Blackjack `BLACKJACK! +$37.50` or `Rebet $25 & Deal ▸`!
      this.activeSplitScreen = null;
      this.splitScreenProtectedHoldUntilMs = 0;
      if (
        this.chyron &&
        (state.gameId === 'poker_holdem' ||
          state.gameId === 'blackjack' ||
          this.chyron.priority !== 'P0')
      ) {
        this.chyron = null;
      }
      if (isFreshShowdownOpen) {
        this.showdownBeatStartedAtMs =
          typeof nowMs === 'number' && Number.isFinite(nowMs) && nowMs > 0 ? nowMs : 0;
        this.showdownManualSkippedToStrip = false;
        this.triggerSilentTransition('shutter_blink', 'gold', this.showdownBeatStartedAtMs);
      }
      // [Plate `13_result_stage_0deg_broadcast_TARGET.jpg` + Plate `12`]:
      // Keep live `0°` Rival Reaction Monitors (top 2 rivals with `DEFEATED`/`WINNER`/`FOLDED` + holding cards!)
      // OR Blackjack Dealer `0°` Reaction PiP alive above the golden-haloed winning felt during Beat 1/2 Result Stage!
      // Automatically suppresses whenever `state.xrayOpen === true` or outside `tv_broadcast`.
      if (!state.xrayOpen && this.activeViewMode === 'tv_broadcast') {
        const showdownGameId = state.gameId ?? this.lastKnownGameId;
        if (showdownGameId === 'blackjack') {
          const dealerEntry =
            this.lastSeatTelemetryById['dealer'] ??
            this.lastSeatTelemetryById['north'] ??
            Object.entries(this.lastSeatTelemetryById).find(([k]) => isDistinctNonHumanRivalId(k))?.[1];
          if (dealerEntry?.mascotId) {
            const rawDealerTotal = String(state.blackjackBreakdown?.dealerTotalText ?? '').trim();
            const dealerStatus = /bust/i.test(rawDealerTotal)
              ? 'DEALER BUST'
              : rawDealerTotal
                ? fitBroadcastText(rawDealerTotal.toUpperCase(), 16)
                : /you\s+win|blackjack/i.test(state.winnerLabel ?? '')
                  ? 'DEFEATED'
                  : 'HOUSE WINS';
            this.pipFeed = {
              active: true,
              seatId: 'dealer',
              mascotId: dealerEntry.mascotId,
              name: dealerEntry.name || resolveMascotDisplayName(dealerEntry.mascotId) || 'Dealer',
              statusLabel: dealerStatus,
              mainSeatId: 'felt_overhead',
              mainMascotId: null,
              heartRateBpm: dealerEntry.heartRateBpm ?? null,
              framingMode: 'front_0deg_headshot',
              showdownReaction: true,
            };
            // [Auditor `[BUG-C4-P0-01/P0-04]` `c3_12d`]: Ensure camera reports `steepTableOnlyOverhead: true` on BJ
            // Result Stage so `livePipFeedNow` permits Dealer `0°` Reaction PiP above the winning blackjack hand!
            const bjSdShot: BroadcastDirectorShotRequest = {
              preset: 'overhead_felt_action',
              yawOffsetRad: 0,
              cameraLanguage: 'tv_control_room_cut',
              steepTableOnlyOverhead: true,
              shallowDofBokeh: false,
              bokehStrength01: 0,
              blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
              holdMs: 0,
            };
            this.camera = {
              ...this.camera,
              tier: 1,
              cutawayKind: 'overhead_felt_action',
              directorOwned: true,
              focusSeatOrId: null,
              leanDeg: 0,
              activeUntilMs: 0,
              shotRequest: bjSdShot,
            };
          }
        } else if (
          showdownGameId &&
          showdownGameId !== 'classic_war' &&
          showdownGameId !== 'gin_rummy' &&
          this.countAvailableStudioMonitorRivals(showdownGameId) >= 2
        ) {
          const seenM = new Set<string>();
          const seenS = new Set<string>();
          const reactionFeeds: BroadcastDualMonitorFeedItem[] = [];
          const orderKeys = [
            ...CANONICAL_STUDIO_SEAT_ORDER,
            ...Object.keys(this.lastSeatTelemetryById).filter((k) => !CANONICAL_STUDIO_SEAT_ORDER.includes(k)),
          ];
          const revealedBySeat = new Map<string, { isWinner?: boolean; mucked?: boolean; cards?: readonly string[]; handRankLabel?: string }>();
          for (const rh of state.revealedHands ?? []) {
            const k = String(rh.seatId ?? rh.seatName ?? '').trim().toLowerCase();
            if (k) revealedBySeat.set(k, rh);
            const n = String(rh.seatName ?? '').trim().toLowerCase();
            if (n) revealedBySeat.set(n, rh);
          }
          for (const rawKey of orderKeys) {
            if (reactionFeeds.length >= 2) break;
            const k = rawKey.trim().toLowerCase();
            if (!k || k === 'dealer' || seenS.has(k) || !isDistinctNonHumanRivalId(k)) continue;
            const entry = this.lastSeatTelemetryById[k];
            if (!entry?.mascotId || seenM.has(entry.mascotId)) continue;
            seenS.add(k);
            seenM.add(entry.mascotId);
            const displayName = entry.name || resolveMascotDisplayName(entry.mascotId) || k.toUpperCase();
            const rev = revealedBySeat.get(k) ?? revealedBySeat.get(displayName.toLowerCase());
            const isSeatWinner = Boolean(
              rev?.isWinner ||
                (state.winnerLabel && new RegExp(`\\b${displayName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(state.winnerLabel)),
            );
            const isSeatFolded = Boolean(entry.isFolded || rev?.mucked);
            const holdingCards =
              rev && !rev.mucked && Array.isArray(rev.cards) && rev.cards.length > 0
                ? rev.cards.slice(0, 2).join(' ')
                : '';
            const extraSub = String(entry.secondaryStatLabel ?? '').trim();
            // [Auditor `[BUG-C4-P0-14]` `p03_holdem_beat3_sparkline.png`]: Row 1 badge ALREADY shows `WINNER` / `FOLDED` / `DEFEATED` —
            // NEVER repeat `"WINNER · "`, `"FOLDED"`, or `"DEFEATED"` in Row 2 `statLine`!
            const statusStat = isSeatWinner
              ? holdingCards
                ? rev?.handRankLabel
                  ? `${holdingCards} · ${rev.handRankLabel}`
                  : `HOLDING ${holdingCards}`
                : rev?.handRankLabel || ''
              : isSeatFolded
                ? extraSub && /out\s+on/i.test(extraSub)
                  ? extraSub
                  : ''
                : holdingCards
                  ? `HOLDING ${holdingCards}`
                  : extraSub;
            reactionFeeds.push({
              seatId: k,
              mascotId: entry.mascotId,
              name: displayName,
              subtitle: isSeatWinner ? 'WINNER' : isSeatFolded ? 'FOLDED' : 'DEFEATED',
              statLine: fitBroadcastText(statusStat, 24),
              askButtonLabel: displayName,
              isTargetable: false,
              isSelected: isSeatWinner,
              isFolded: isSeatFolded && !isSeatWinner,
            });
          }
          if (reactionFeeds.length === 2) {
            this.dualMonitors = {
              active: true,
              gameId: showdownGameId,
              mode: 'showdown_reaction',
              promptTitle: 'SHOWDOWN REACTIONS',
              networkLabel: this.activeTvChannel?.code ?? 'LIVE',
              feeds: reactionFeeds,
            };
            // [Auditor `[BUG-C3-P0-02]` `c3_07b` + Plate `13`]: Switch camera off `iso_actor_0deg` onto Steep Overhead
            // Felt so winning cards sit centered beneath the Twin `0°` Reaction Monitors and `data-camera-preset` never hides them!
            const sdOverheadShot: BroadcastDirectorShotRequest = {
              preset: 'overhead_felt_action',
              yawOffsetRad: 0,
              cameraLanguage: 'tv_control_room_cut',
              steepTableOnlyOverhead: true,
              shallowDofBokeh: false,
              bokehStrength01: 0,
              blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
              holdMs: 0,
            };
            this.camera = {
              ...this.camera,
              tier: 1,
              cutawayKind: 'overhead_felt_action',
              directorOwned: true,
              focusSeatOrId: null,
              leanDeg: 0,
              activeUntilMs: 0,
              shotRequest: sdOverheadShot,
            };
          }
        }
      }
      // [Exec Driver `18`]: Ensure `shotRequest.preset` is NEVER stuck on `'split_screen_duel'` when Showdown opens!
      if (this.camera.cutawayKind === 'split_screen_duel' || this.camera.shotRequest?.preset === 'split_screen_duel') {
        this.camera = {
          ...this.camera,
          cutawayKind: 'overhead_felt_action',
          shotRequest: {
            preset: 'overhead_felt_action',
            steepTableOnlyOverhead: true,
            yawOffsetRad: 0,
            cameraLanguage: 'tv_control_room_cut',
            shallowDofBokeh: false,
            bokehStrength01: 0,
            blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
            holdMs: 0,
          },
        };
      }
      // [Auditor `BUG-S4-C5-13` + Stage 5 `#15` Beat-1 Proof-on-Felt]:
      // Cut straight to Steep Above-Table Proof (`card_laydown_overhead` for Stage 5 / `overhead_felt_action` compat)
      // leaving 100% of winning tabletop cards & board uncovered — NEVER an empty busted rival chair backrest!
      const isHeroOrMatchEndShowdown = Boolean(
        state.isMatchOver ||
          /\b(you\s+win|match\s+victory|winner:\s*you|split\s+pot|push|blackjack|win\s+the\s+table)\b/i.test(
            state.winnerLabel ?? '',
          ),
      );
      if (
        (state.gameId === 'poker_holdem' || state.gameId === 'blackjack') &&
        isHeroOrMatchEndShowdown &&
        this.activeViewMode === 'tv_broadcast' &&
        this.prefs.cameraIntensity !== 'steady'
      ) {
        this.pendingShowdownVictoryCut = null;
        const tcSd = this.tableCam.getSnapshot();
        const isPortraitSd =
          tcSd.orientation === 'portrait' || (tcSd.viewportWidth > 0 && tcSd.viewportWidth < 760);
        const showdownOverheadShot: BroadcastDirectorShotRequest = {
          preset: 'overhead_felt_action',
          focusSeatOrId: undefined,
          steepTableOnlyOverhead: true,
          // [Gameplay C6 `edge_01b_poker_spectator_showdown_p448.png`]: Use wide `56°` FOV on Portrait so all
          // 5 Hold'em community cards (`7♦..J♦`) fit 100% edge-to-edge without left/right clipping!
          fov: isPortraitSd ? 56 : 48,
          blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
          holdMs: 0,
        };
        this.camera = {
          ...this.camera,
          tier: 2,
          cutawayKind: 'overhead_felt_action',
          directorOwned: true,
          focusSeatOrId: null,
          leanDeg: 0,
          // `activeUntilMs: 0` holds Steep Overhead Felt indefinitely through Showdown (NEVER expires to `settleToIso` onto an empty busted chair!)
          activeUntilMs: 0,
          shotRequest: showdownOverheadShot,
        };
      } else if (
        isFreshShowdownOpen &&
        isHeroOrMatchEndShowdown &&
        this.activeViewMode === 'tv_broadcast' &&
        this.prefs.cameraIntensity !== 'steady' &&
        state.gameId !== 'classic_war'
      ) {
        // Non-casino games (Go Fish / Gin / Hearts / Crazy Eights / Old Maid): Beat-1 Above-Table Proof on Felt!
        this.requestCardLaydownReveal(
          { gameId: state.gameId, holdIndefinitely: true, transition: 'straight_cut' },
          this.showdownBeatStartedAtMs,
        );
      }
    }
    const maxIdx = Math.max(0, state.replaySteps.length - 1);
    const resolvedResultBeat: BroadcastResultStageBeat =
      state.resultStageBeat ??
      (this.showdownManualSkippedToStrip
        ? 'result_strip'
        : isFreshShowdownOpen
          ? 'proof_on_felt'
          : (this.showdown?.resultStageBeat ?? 'result_strip'));
    this.showdown = {
      ...state,
      resultStageBeat: resolvedResultBeat,
      selectedReplayIndex: Math.trunc(clamp(state.selectedReplayIndex, 0, maxIdx)),
    };
  }

  public toggleShowdownXRay(): BroadcastShowdownState | null {
    if (!this.showdown) return null;
    const nextXRayOpen = !this.showdown.xrayOpen;
    this.showdown = {
      ...this.showdown,
      xrayOpen: nextXRayOpen,
    };
    // [Auditor `[BUG-C4-P0-17]` `p04_holdem_slowmo_replay.png`]: When `↺ Replay` / `X-Ray` opens, lock camera on
    // `overhead_felt_action` (`steepTableOnlyOverhead: true`) so a seated rival's face is NEVER sliced at the nose behind the top bar!
    if (nextXRayOpen && this.activeViewMode === 'tv_broadcast' && this.prefs.cameraIntensity !== 'steady') {
      const xrayOverheadShot: BroadcastDirectorShotRequest = {
        preset: 'overhead_felt_action',
        yawOffsetRad: 0,
        cameraLanguage: 'tv_control_room_cut',
        steepTableOnlyOverhead: true,
        shallowDofBokeh: false,
        bokehStrength01: 0,
        blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
        holdMs: 0,
      };
      this.camera = {
        ...this.camera,
        tier: 2,
        cutawayKind: 'overhead_felt_action',
        directorOwned: true,
        focusSeatOrId: null,
        leanDeg: 0,
        activeUntilMs: 0,
        shotRequest: xrayOverheadShot,
      };
    }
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
    // Live Settings Sync (`c5_04..06` + `[C3-BUG-05]` Sticky-Noir Fix):
    // Read ONLY `dataset.broadcastStylePref` (explicit user Settings choice written by `ParlorFolios.ts:132`),
    // NEVER `dataset.broadcastStyle` (which `ParlorTableChrome.ts:4958` overwrites with per-game resolved style
    // like Blackjack's `late_night_cinema`, previously poisoning War/Crazy 8s/6-Max Hold'em into permanent Noir!).
    if (typeof document !== 'undefined' && document.body) {
      const domPrefNow = (document.body.dataset.broadcastStylePref ?? '').trim();
      if (domPrefNow && domPrefNow !== this.lastObservedDomBroadcastStyle) {
        this.lastObservedDomBroadcastStyle = domPrefNow;
        if (
          domPrefNow === 'auto' ||
          domPrefNow === 'championship_wsop' ||
          domPrefNow === 'grand_slam_invitational' ||
          domPrefNow === 'studio_showtime' ||
          domPrefNow === 'late_night_cinema'
        ) {
          this.setBroadcastStylePreference(domPrefNow);
        }
      }
    }
    this.getCameraState(nowMs);
    this.watchdog.check(nowMs);
    if (this.chyron && nowMs >= this.chyron.expiresAtMs) {
      this.chyron = null;
    }
    if (this.opticalPulse && nowMs >= this.opticalPulse.expiresAtMs) {
      this.opticalPulse = null;
    }
    if (this.stareDown && nowMs >= this.stareDown.expiresAtMs) {
      this.stareDown = null;
      this.audioBridge?.stopStareDown?.();
    }
    if (this.activeActionStatement && nowMs >= this.activeActionStatement.expiresAtMs) {
      this.activeActionStatement = null;
    }
    // [Stage 5 `#15` 3-Beat Tabletop Result Stage Auto-Progression]:
    // Beat 1 (`proof_on_felt`, 0..1350ms) -> Beat 2 (`payout_reaction`, 1350..2550ms) -> Beat 3 (`result_strip`, >= 2550ms).
    if (this.showdown?.active && !this.showdownManualSkippedToStrip) {
      if (this.showdownBeatStartedAtMs === 0 && nowMs > 0) {
        this.showdownBeatStartedAtMs = nowMs;
      }
      if (this.showdownBeatStartedAtMs > 0 && nowMs >= this.showdownBeatStartedAtMs) {
        const elapsedSd = nowMs - this.showdownBeatStartedAtMs;
        const nextBeat: BroadcastResultStageBeat =
          elapsedSd >= 2550 ? 'result_strip' : elapsedSd >= 1350 ? 'payout_reaction' : 'proof_on_felt';
        if (this.showdown.resultStageBeat !== nextBeat) {
          this.showdown = {
            ...this.showdown,
            resultStageBeat: nextBeat,
          };
          if (
            nextBeat === 'payout_reaction' &&
            !this.showdown.isMatchOver &&
            this.activeViewMode === 'tv_broadcast' &&
            this.prefs.cameraIntensity !== 'steady'
          ) {
            const keepPlate13ReactionStage = Boolean(
              this.dualMonitors?.mode === 'showdown_reaction' || this.pipFeed?.showdownReaction,
            );
            if (
              !keepPlate13ReactionStage &&
              (this.showdown.gameId === 'poker_holdem' || this.showdown.gameId === 'blackjack') &&
              typeof this.showdown.payoutChips === 'number' &&
              this.showdown.payoutChips > 0
            ) {
              this.requestChipRailMacro(
                { gameId: this.showdown.gameId, holdMs: 1200, transition: 'straight_cut' },
                nowMs,
              );
            } else if (
              !keepPlate13ReactionStage &&
              this.showdown.winnerSeatId &&
              isDistinctNonHumanRivalId(this.showdown.winnerSeatId) &&
              this.showdown.gameId !== 'poker_holdem' &&
              this.showdown.gameId !== 'blackjack'
            ) {
              this.requestCalmTellCloseup(
                { focusSeatOrId: this.showdown.winnerSeatId, gameId: this.showdown.gameId, holdMs: 1200, transition: 'straight_cut' },
                nowMs,
              );
            }
          }
        }
      }
    }
    // [Gameplay C7 P1 `c7_01c_aquarium_gofish_turn2_monitors_p448.png`]:
    // On Hero's Go Fish bonus turn (`gave_cards` + `isHumanTurn`), no CPU beat fires at `t=+2450ms` to expire
    // the tight Iso + waveform ask banner. Auto-restore interactive Dual Monitors + Steep Overhead Felt cleanly
    // right on `tick(nowMs)` so Hero immediately sees both targets for their bonus ask!
    if (
      this.goFishBonusReturnAtMs > 0 &&
      nowMs >= this.goFishBonusReturnAtMs &&
      this.lastKnownGameId === 'go_fish' &&
      !this.isGoFishAwaitingHumanReply &&
      this.lastTelemetryPhase !== 'awaiting_human_reply' &&
      !this.showdown?.active &&
      !this.activeSplitScreen?.active &&
      this.activeViewMode === 'tv_broadcast'
    ) {
      this.goFishBonusReturnAtMs = 0;
      this.pipFeed = null;
      this.lastPipAskStingerKey = '';
      if (this.lastGoFishInteractiveMonitors) {
        this.dualMonitors = {
          ...this.lastGoFishInteractiveMonitors,
          active: true,
          feeds: this.lastGoFishInteractiveMonitors.feeds.map((f) => ({ ...f })),
        };
      }
      if (this.camera.cutawayKind !== 'overhead_felt_action') {
        const gfReturnOverhead: BroadcastDirectorShotRequest = {
          preset: 'overhead_felt_action',
          yawOffsetRad: 0,
          cameraLanguage: 'tv_control_room_cut',
          steepTableOnlyOverhead: true,
          shallowDofBokeh: false,
          bokehStrength01: 0,
          blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
          holdMs: 0,
        };
        this.camera = {
          ...this.camera,
          tier: 1,
          cutawayKind: 'overhead_felt_action',
          directorOwned: true,
          focusSeatOrId: null,
          leanDeg: 0,
          activeUntilMs: 0,
          shotRequest: gfReturnOverhead,
        };
      }
    }
    const activeTvLowerThirdNow =
      this.tvLowerThird &&
      this.tvLowerThird.active &&
      nowMs < this.tvLowerThird.expiresAtMs &&
      !this.showdown?.active &&
      !this.activeSplitScreen?.active
        ? { ...this.tvLowerThird }
        : null;
    const activeActionStatementNow =
      this.activeActionStatement &&
      this.activeActionStatement.active &&
      nowMs < this.activeActionStatement.expiresAtMs &&
      !this.showdown?.active
        ? { ...this.activeActionStatement }
        : null;
    // Stage 4 Single-Banner Law + Portrait `CAM 5 · RAIL POT` Clip Fix (`c7_09`):
    // Suppress competing `.bc-chyron` whenever crisp Action Statement or `cam_5_table_rail_pot` Lower-Third is mounted!
    const railPotLowerThirdActive = activeTvLowerThirdNow?.cameraId === 'cam_5_table_rail_pot';
    const visibleChyron =
      this.chyron &&
      !activeActionStatementNow &&
      !railPotLowerThirdActive &&
      isChyronAllowedForOddsMode(this.chyron, this.prefs.oddsMode)
        ? { ...this.chyron }
        : null;
    // Stage 4 Zero-Word-Salad Law: suppress legacy AI flavor banter cards whenever live zero-word-salad mode
    // or crisp Stage 4 Action Statement is active!
    const suppressLiveBanter = Boolean(this.zeroWordSaladMode || activeActionStatementNow);
    const rawBanter = suppressLiveBanter ? null : this.banterQueue.getActive(nowMs);
    this.emitBanterVocalOnce(rawBanter);
    const tableCam = this.tableCam.getSnapshot();
    const resolved = resolveLandscapeSlotExclusion(
      tableCam.orientation,
      visibleChyron,
      rawBanter,
    );
    const liveSplitScreen: BroadcastSplitScreenState | null = (() => {
      if (
        !this.camera.directorOwned ||
        this.camera.cutawayKind !== 'split_screen_duel' ||
        !this.activeSplitScreen
      ) {
        return null;
      }
      if (this.activeSplitScreen.splitLayout === 'diagonal') {
        const dynamicCut = solveDiagonalSplitCutLine(
          tableCam.orientation,
          tableCam.viewportWidth,
          tableCam.viewportHeight,
          this.activeSplitScreen.diagonalStyle ?? 'slash_forward',
        );
        if (this.camera.shotRequest) {
          this.camera.shotRequest = {
            ...this.camera.shotRequest,
            splitLayout: 'diagonal',
            diagonalCutLineNorm: dynamicCut,
          };
        }
        return {
          ...this.activeSplitScreen,
          diagonalCutLineNorm: dynamicCut,
        };
      }
      return { ...this.activeSplitScreen };
    })();

    const livePipFeedNow: BroadcastPipFeedState | null = (() => {
      const allowShowdownPip = Boolean(
        this.showdown?.active && !this.showdown.xrayOpen && this.pipFeed?.showdownReaction,
      );
      if (
        !this.pipFeed ||
        !this.pipFeed.active ||
        (this.showdown?.active && !allowShowdownPip) ||
        tableCam.active ||
        this.activeSplitScreen?.active ||
        this.dualMonitors?.active ||
        this.activeViewMode === 'head_turn_pov' ||
        this.activeViewMode === 'classic_seated'
      ) {
        return null;
      }
      // [Plate `12`/`13` Blackjack Dealer & Plate `16` War 4th-Card / Spoils Reaction PiP]:
      // When main cam is Steep Overhead Felt (`steepTableOnlyOverhead: true`), Dealer / 2P War rival is NOT in the
      // main pass — allow `showdownReaction` & `war_4th_card_split` live `0°` PiP cleanly even on 2P tables (`activeRivalCount === 1`)!
      const allowWarSpoilsPip = Boolean(
        this.camera.cutawayKind === 'war_4th_card_split' && this.pipFeed?.active,
      );
      if ((allowShowdownPip || allowWarSpoilsPip) && this.camera.shotRequest?.steepTableOnlyOverhead) {
        const multiRectsSd = solveBroadcastMultiFeedRects(
          tableCam.orientation,
          tableCam.viewportWidth,
          tableCam.viewportHeight,
          this.safeAreaInsets,
        );
        return {
          ...this.pipFeed,
          rectNorm: multiRectsSd.pipWindowRectNorm,
        };
      }
      // [Stage 3.1 #2 WORST + CAND1-P0-03A + Auditor P0 `BUG-S4-C7-01` Live Zero-Duplicate Re-Validation]:
      // ALWAYS cross-check against live Frame-0 `this.camera.focusSeatOrId` + `visibleMainPassSeatIds`!
      // If the main camera just cut straight-on onto the PiP rival (`CLEO` in `d03g`), immediately swap
      // the PiP to a DIFFERENT active rival OR clear `this.pipFeed = null` (ZERO empty hollow PiP frames!).
      const mainExcl = this.resolveLiveMainPassExclusions();
      const effectiveMainSeat =
        mainExcl.effectiveMainSeatId !== 'felt_overhead'
          ? mainExcl.effectiveMainSeatId
          : this.pipFeed.mainSeatId;
      const effectiveMainMascot = mainExcl.effectiveMainMascotId ?? this.pipFeed.mainMascotId;
      let validated = resolveZeroDuplicatePipFeed({
        candidate: this.pipFeed,
        mainSeatId: effectiveMainSeat,
        mainMascotId: effectiveMainMascot,
        activeRivalCount: this.lastKnownActiveRivalCount,
        visibleMainPassSeatIds: mainExcl.seatIds,
        visibleMainPassMascotIds: mainExcl.mascotIds,
        eliminatedSeatIds: this.eliminatedSeatIds,
        gameId: this.lastKnownGameId,
        orientation: tableCam.orientation,
        dealerMascotId: this.lastSeatTelemetryById['dealer']?.mascotId ?? null,
        mainPreset: this.camera.cutawayKind,
      });
      if (!validated) {
        this.pipFeed = null;
        if (
          this.shouldUseSinglePipOverStudioWall(this.lastKnownGameId, this.lastKnownActiveRivalCount) &&
          this.mountStyleAwareSingleCornerPip(this.lastKnownGameId, this.lastKnownActiveRivalCount, null) &&
          this.pipFeed
        ) {
          validated = resolveZeroDuplicatePipFeed({
            candidate: this.pipFeed,
            mainSeatId: effectiveMainSeat,
            mainMascotId: effectiveMainMascot,
            activeRivalCount: this.lastKnownActiveRivalCount,
            visibleMainPassSeatIds: mainExcl.seatIds,
            visibleMainPassMascotIds: mainExcl.mascotIds,
            eliminatedSeatIds: this.eliminatedSeatIds,
            gameId: this.lastKnownGameId,
            orientation: tableCam.orientation,
            dealerMascotId: this.lastSeatTelemetryById['dealer']?.mascotId ?? null,
            mainPreset: this.camera.cutawayKind,
          });
        }
        if (!validated) return null;
      }
      const multiRects = solveBroadcastMultiFeedRects(
        tableCam.orientation,
        tableCam.viewportWidth,
        tableCam.viewportHeight,
        this.safeAreaInsets,
      );
      return {
        ...validated,
        rectNorm: multiRects.pipWindowRectNorm,
      };
    })();
    const liveDualMonitorsNow: BroadcastDualMonitorsState | null = (() => {
      const allowShowdownDual = Boolean(
        this.showdown?.active &&
          !this.showdown.xrayOpen &&
          this.dualMonitors?.mode === 'showdown_reaction',
      );
      const liveCamPreset = this.camera.shotRequest?.preset ?? this.camera.cutawayKind;
      const allowInteractiveGoFishDual = Boolean(
        this.dualMonitors?.active &&
          (this.dualMonitors.mode === 'interactive_target' ||
            (this.dualMonitors.gameId === 'go_fish' && !this.dualMonitors.mode)),
      );
      const presetBlocksDual =
        !allowShowdownDual &&
        !allowInteractiveGoFishDual &&
        (liveCamPreset === 'iso_actor_0deg' ||
          liveCamPreset === 'calm_tell_closeup' ||
          liveCamPreset === 'cold_open' ||
          liveCamPreset === 'wsop_rail_holecam' ||
          liveCamPreset === 'table_rail_pot_cam' ||
          liveCamPreset === 'chip_rail_macro');
      if (
        !this.dualMonitors ||
        !this.dualMonitors.active ||
        (this.showdown?.active && !allowShowdownDual) ||
        presetBlocksDual ||
        tableCam.active ||
        this.activeSplitScreen?.active ||
        this.activeViewMode === 'head_turn_pov' ||
        this.activeViewMode === 'classic_seated'
      ) {
        return null;
      }
      const multiRects = solveBroadcastMultiFeedRects(
        tableCam.orientation,
        tableCam.viewportWidth,
        tableCam.viewportHeight,
        this.safeAreaInsets,
      );
      const feedCountNow = Math.min(5, this.dualMonitors.feeds.length);
      const targetRects =
        this.dualMonitors.mode === 'corner_loupes'
          ? multiRects.cornerLoupesRectsNorm
          : this.dualMonitors.mode === 'redzone_mosaic'
            ? feedCountNow <= 3
              ? multiRects.redzoneMosaicThreeRectsNorm
              : multiRects.redzoneMosaicRectsNorm
            : feedCountNow >= 5
              ? multiRects.quintWindowRectsNorm
              : feedCountNow === 4
                ? multiRects.quadWindowRectsNorm
                : feedCountNow === 3
                  ? multiRects.tripleWindowRectsNorm
                  : multiRects.dualWindowRectsNorm;
      return {
        ...this.dualMonitors,
        feeds: this.dualMonitors.feeds.slice(0, 5).map((feed, idx) => ({
          ...feed,
          rectNorm:
            this.dualMonitors?.mode === 'corner_loupes' || this.dualMonitors?.mode === 'redzone_mosaic'
              ? (targetRects[idx] ?? targetRects[targetRects.length - 1])
              : (feed.rectNorm ?? targetRects[idx] ?? targetRects[targetRects.length - 1]),
        })),
      };
    })();
    const liveStandingsTickerNow = (() => {
      if (
        liveDualMonitorsNow?.active ||
        !livePipFeedNow?.active ||
        this.activeViewMode !== 'tv_broadcast' ||
        this.showdown?.active ||
        liveSplitScreen
      ) {
        return null;
      }
      const gameIdNow = this.gameBug?.gameId ?? this.lastKnownGameId ?? null;
      if (gameIdNow === 'blackjack' || gameIdNow === 'classic_war' || gameIdNow === 'gin_rummy') {
        return null;
      }
      const pipSeatNorm = livePipFeedNow.seatId.trim().toLowerCase();
      const pipMascotNorm = livePipFeedNow.mascotId;
      // [Plate `15_broadcast_6p_poker_0deg_seated_plus_pip_TARGET.jpg`]: Exclude BOTH the Top-Right Corner PiP rival
      // AND the Full-Frame `0°` Main-Cam rival so the Compact Left Seat Rail lists ONLY the remaining off-camera rivals!
      const mainExclTicker = this.resolveLiveMainPassExclusions();
      const mainSeatNormTicker =
        mainExclTicker.effectiveMainSeatId && mainExclTicker.effectiveMainSeatId !== 'felt_overhead'
          ? mainExclTicker.effectiveMainSeatId.trim().toLowerCase()
          : '';
      const seenMascots = new Set<string>(
        [pipMascotNorm, mainExclTicker.effectiveMainMascotId].filter((x): x is MascotId => Boolean(x)),
      );
      const seenSeats = new Set<string>([pipSeatNorm, ...(mainSeatNormTicker ? [mainSeatNormTicker] : [])]);
      const rows: Array<{
        seatId: string;
        name: string;
        stat: string;
        isFolded?: boolean;
        isDanger?: boolean;
      }> = [];
      const candidateKeys = [
        ...CANONICAL_STUDIO_SEAT_ORDER,
        ...Object.keys(this.lastSeatTelemetryById).filter((k) => !CANONICAL_STUDIO_SEAT_ORDER.includes(k)),
      ];
      const maxRows = tableCam.orientation === 'landscape' && tableCam.viewportHeight <= 520 ? 2 : 3;
      for (const rawKey of candidateKeys) {
        if (rows.length >= maxRows) break;
        const k = rawKey.trim().toLowerCase();
        if (!k || k === 'dealer' || seenSeats.has(k) || !isDistinctNonHumanRivalId(k)) continue;
        if (this.eliminatedSeatIds.some((e) => e.trim().toLowerCase() === k)) continue;
        const entry = this.lastSeatTelemetryById[k];
        if (!entry || (entry.mascotId && seenMascots.has(entry.mascotId))) continue;
        seenSeats.add(k);
        if (entry.mascotId) seenMascots.add(entry.mascotId);
        const shortName = String(entry.name || k).trim().split(/\s+/)[0].toUpperCase().slice(0, 9);
        let stat = '';
        let isDanger = false;
        if (entry.isFolded) {
          stat = 'FOLD';
        } else if (gameIdNow === 'poker_holdem') {
          const stackStr =
            typeof entry.stackChips === 'number' && Number.isFinite(entry.stackChips)
              ? `$${Math.round(entry.stackChips).toLocaleString('en-US')}`
              : '';
          if (entry.isAllIn) {
            stat = stackStr ? `${stackStr} · ALL-IN` : 'ALL-IN';
            isDanger = true;
          } else {
            stat = stackStr || (typeof entry.heartRateBpm === 'number' ? `♥${entry.heartRateBpm}` : 'LIVE');
          }
        } else if (gameIdNow === 'hearts') {
          const ptsPart = typeof entry.score === 'number' && Number.isFinite(entry.score) ? `${Math.round(entry.score)} pts` : '';
          const cardsPart = typeof entry.handCount === 'number' && Number.isFinite(entry.handCount) ? `${Math.round(entry.handCount)}c` : '';
          stat = [ptsPart, cardsPart].filter(Boolean).join(' · ') || 'LIVE';
          isDanger = typeof entry.score === 'number' && entry.score >= 75;
        } else {
          const hc = typeof entry.handCount === 'number' && Number.isFinite(entry.handCount) ? Math.round(entry.handCount) : null;
          if (hc !== null) {
            stat = hc === 1 ? '1 CARD!' : `${hc}c`;
            isDanger = hc <= 2;
          } else if (typeof entry.score === 'number' && Number.isFinite(entry.score)) {
            stat = `${Math.round(entry.score)} pts`;
          } else if (typeof entry.heartRateBpm === 'number' && Number.isFinite(entry.heartRateBpm)) {
            stat = `♥${Math.round(entry.heartRateBpm)}`;
          } else {
            stat = 'LIVE';
          }
        }
        rows.push({
          seatId: k,
          name: shortName,
          stat,
          isFolded: Boolean(entry.isFolded),
          isDanger,
        });
      }
      return rows.length > 0 ? rows : null;
    })();

    const liveMatchupBumperNow =
      this.activeMatchupBumper &&
      this.activeMatchupBumper.active &&
      nowMs < this.activeMatchupBumper.expiresAtMs &&
      !this.showdown?.active &&
      !liveSplitScreen
        ? { ...this.activeMatchupBumper }
        : null;
    // [Gameplay C1 `s5c1_10c_hearts_p448.png`]: Suppress `pipFeed` at the Director source while `matchupBumper`
    // is live so WebGL2 NEVER renders a cropped top-right animal chin peeking out behind `CONSERVATORY OPEN`!
    const effectivePipFeedNow = liveMatchupBumperNow ? null : livePipFeedNow;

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
            pokerBreakdown: this.showdown.pokerBreakdown
              ? {
                  ...this.showdown.pokerBreakdown,
                  winningCards: this.showdown.pokerBreakdown.winningCards
                    ? [...this.showdown.pokerBreakdown.winningCards]
                    : undefined,
                  boardCards: this.showdown.pokerBreakdown.boardCards
                    ? [...this.showdown.pokerBreakdown.boardCards]
                    : undefined,
                  pots: this.showdown.pokerBreakdown.pots?.map((p) => ({
                    ...p,
                    winnerNames: [...p.winnerNames],
                  })),
                }
              : null,
            blackjackBreakdown: this.showdown.blackjackBreakdown
              ? {
                  ...this.showdown.blackjackBreakdown,
                  dealerCards: this.showdown.blackjackBreakdown.dealerCards
                    ? [...this.showdown.blackjackBreakdown.dealerCards]
                    : undefined,
                  hands: this.showdown.blackjackBreakdown.hands.map((h) => ({ ...h })),
                }
              : null,
            dossierUnlockNote:
              this.showdown.dossierUnlockNote && typeof this.showdown.dossierUnlockNote === 'object'
                ? { ...this.showdown.dossierUnlockNote }
                : this.showdown.dossierUnlockNote ?? null,
            newlyUnlockedTitles: this.showdown.newlyUnlockedTitles
              ? [...this.showdown.newlyUnlockedTitles]
              : undefined,
          }
        : null,
      gameBug: this.gameBug ? { ...this.gameBug } : null,
      heartsBrokenPulseActive: nowMs < this.heartsBrokenPulseUntilMs,
      heartsBrokenPulseSeq: this.heartsBrokenPulseSeq,
      opticalPulse: this.opticalPulse ? { ...this.opticalPulse } : null,
      momentum: this.getMomentumState(),
      decisionHeat: this.getDecisionBeatCameraSpec(this.gameBug?.gameId),
      splitScreen: liveSplitScreen,
      allInEquity:
        this.prefs.oddsMode !== 'pure_felt' &&
        this.allInEquity &&
        this.allInEquity.isFaceUpRunout &&
        !this.showdown?.active
          ? {
              ...this.allInEquity,
              rows: this.allInEquity.rows.map((r) => ({ ...r })),
            }
          : null,
      stareDown: this.stareDown && !this.showdown?.active ? { ...this.stareDown } : null,
      tableCue: this.tableCue && !this.showdown?.active ? { ...this.tableCue } : null,
      tableHeatTier: this.momentum.tableHeatTier ?? 0,
      pipFeed: effectivePipFeedNow,
      mainCameraFocusSeatId: (() => {
        const mExcl = this.resolveLiveMainPassExclusions();
        return mExcl.effectiveMainSeatId !== 'felt_overhead' ? mExcl.effectiveMainSeatId : null;
      })(),
      dualMonitors: liveDualMonitorsNow,
      cameraBudget: this.getCameraBudgetTelemetry(nowMs),
      cameraViewMode: this.activeViewMode,
      headTurnPov: this.activeViewMode === 'head_turn_pov' ? this.headTurnPov.getState() : null,
      safeAreaInsets: { ...this.safeAreaInsets },
      actionStamp:
        this.activeActionStamp &&
        this.activeActionStamp.active &&
        nowMs < this.activeActionStamp.expiresAtMs &&
        !this.showdown?.active
          ? { ...this.activeActionStamp }
          : null,
      tvLowerThird: activeTvLowerThirdNow,
      actionStatement: activeActionStatementNow,
      zeroWordSaladMode: this.zeroWordSaladMode,
      tvBroadcastStyle: this.activeTvStyle,
      televisedStyle: this.activeTelevisedStyle,
      tvNetworkTheme: this.gameBug?.gameId ?? this.lastKnownGameId ?? null,
      tvChannel: this.activeTvChannel ?? getDefaultTvChannelForGame(this.gameBug?.gameId ?? this.lastKnownGameId),
      matchupBumper: liveMatchupBumperNow,
      keyPlayBadge:
        this.activeKeyPlayBadge &&
        this.activeKeyPlayBadge.active &&
        nowMs < this.activeKeyPlayBadge.expiresAtMs &&
        !this.showdown?.active
          ? { ...this.activeKeyPlayBadge }
          : null,
      tvStatCard:
        this.activeTvStatCard &&
        this.activeTvStatCard.active &&
        nowMs < this.activeTvStatCard.expiresAtMs &&
        !this.showdown?.active &&
        !liveSplitScreen &&
        !activeActionStatementNow
          ? { ...this.activeTvStatCard }
          : null,
      reactionCutaway:
        this.activeReactionCutaway &&
        this.activeReactionCutaway.active &&
        nowMs < this.activeReactionCutaway.expiresAtMs &&
        !this.showdown?.active &&
        !liveSplitScreen
          ? { ...this.activeReactionCutaway }
          : null,
      broadcastWipeSeq: this.broadcastWipeSeq,
      broadcastWipeTone: this.broadcastWipeTone,
      broadcastTransitionKind: this.broadcastTransitionKind,
      heroParticipationState: this.heroParticipationState,
      pokerStreet: (() => {
        const raw = this.gameBug?.pokerStreet ?? this.momentum.pokerStreet ?? null;
        if (!raw) return null;
        const norm = String(raw).trim().toLowerCase();
        if (norm === 'pre' || norm === 'preflop') return 'preflop';
        if (norm === 'flop' || norm === 'turn' || norm === 'river' || norm === 'showdown') return norm;
        return null;
      })(),
      standingsTicker: liveStandingsTickerNow,
    };
  }

  /**
   * Stage 3.1 Bold `2.6×` Live WebGL2 PiP Reaction Cam Controller (`setPipReactionFeed`):
   * Enforces the Hard Zero-Duplicate Character Law against BOTH `mainSeatId` AND live `visibleMainPassSeatIds`!
   */
  public setPipReactionFeed(
    candidate: Omit<BroadcastPipFeedState, 'active'> | null,
    opts?: { mainSeatId?: string | null; mainMascotId?: MascotId | null; activeRivalCount?: number },
  ): BroadcastPipFeedState | null {
    // [rm_07 Head-Turn POV / BUG-MARATHON-01] NEVER mount a PiP box in Head-Turn POV, Classic Seated, Steady, or Showdown!
    if (
      this.prefs.cameraIntensity === 'steady' ||
      this.activeViewMode === 'head_turn_pov' ||
      this.activeViewMode === 'classic_seated' ||
      this.showdown?.active
    ) {
      this.pipFeed = null;
      this.lastPipAskStingerKey = '';
      return null;
    }
    const tc = this.tableCam.getSnapshot();
    const hasExplicitMainSeat = Boolean(opts?.mainSeatId && opts.mainSeatId.trim());
    const mainExcl = hasExplicitMainSeat
      ? {
          seatIds: [...this.visibleMainPassSeatIds],
          mascotIds: [...this.visibleMainPassMascotIds],
          effectiveMainSeatId: opts!.mainSeatId!.trim(),
          effectiveMainMascotId: opts?.mainMascotId ?? null,
        }
      : this.resolveLiveMainPassExclusions();
    const resolvedMainSeat =
      mainExcl.effectiveMainSeatId !== 'felt_overhead'
        ? mainExcl.effectiveMainSeatId
        : (opts?.mainSeatId ?? this.camera.focusSeatOrId);
    const resolvedMainMascot = mainExcl.effectiveMainMascotId ?? opts?.mainMascotId;
    this.pipFeed = resolveZeroDuplicatePipFeed({
      candidate,
      mainSeatId: resolvedMainSeat,
      mainMascotId: resolvedMainMascot,
      activeRivalCount: opts?.activeRivalCount,
      visibleMainPassSeatIds: mainExcl.seatIds,
      visibleMainPassMascotIds: mainExcl.mascotIds,
      eliminatedSeatIds: this.eliminatedSeatIds,
      gameId: this.lastKnownGameId,
      orientation: tc.orientation,
      dealerMascotId: this.lastSeatTelemetryById['dealer']?.mascotId ?? null,
      mainPreset: this.camera.cutawayKind,
    });
    const askKey = this.pipFeed?.askBanner
      ? `${this.pipFeed.askBanner.askerName}|${this.pipFeed.askBanner.questionText}`
      : '';
    if (askKey && askKey !== this.lastPipAskStingerKey) {
      this.lastPipAskStingerKey = askKey;
      void this.audioBridge?.playBroadcastSplitScreenStinger?.('gofish_ask');
    } else if (!askKey) {
      this.lastPipAskStingerKey = '';
    }
    return this.pipFeed ? { ...this.pipFeed } : null;
  }

  public clearPipReactionFeed(): void {
    this.pipFeed = null;
    this.lastPipAskStingerKey = '';
  }

  /**
   * North Star `08`/`09`: Interactive Dual Straight-On (`0°`) Rival TV Monitors Controller.
   * Deduplicates strictly by BOTH `seatId` AND `mascotId` (`dual[0] !== dual[1]`), returning `null`
   * unless at least 2 distinct non-human rivals are available!
   */
  public setDualMonitorFeeds(
    spec: Omit<BroadcastDualMonitorsState, 'active' | 'feeds'> & {
      feeds: readonly BroadcastDualMonitorFeedItem[];
    } | null,
  ): BroadcastDualMonitorsState | null {
    if (!spec || this.prefs.cameraIntensity === 'steady') {
      this.dualMonitors = null;
      return null;
    }
    const uniqueFeeds = resolveZeroDuplicateMultiMonitors(spec.feeds, 5);
    if (!uniqueFeeds || uniqueFeeds.length < 2) {
      this.dualMonitors = null;
      return null;
    }
    this.dualMonitors = {
      active: true,
      gameId: spec.gameId,
      ...(spec.mode ? { mode: spec.mode } : {}),
      promptTitle: spec.promptTitle,
      promptSubtitle: spec.promptSubtitle ?? null,
      networkLabel:
        spec.networkLabel ??
        (spec.gameId === 'go_fish' ? 'GFTV' : spec.gameId === 'old_maid' ? 'OMTV' : 'CPC TV'),
      tickerText: spec.tickerText ?? null,
      feeds: uniqueFeeds,
    };
    // [Lead C3 P0 `11_gofish3p_aquarium_448.png`]: Whenever Go Fish interactive Dual Monitors or Multi-Up Studio
    // Monitors (`studio_strip` / `redzone_mosaic` / `corner_loupes`) mount in TV mode, ensure the main camera is
    // strictly Steep Overhead Felt (`steepTableOnlyOverhead: true`) so `iso_actor_0deg` NEVER hides scissor heads!
    if (
      this.activeViewMode === 'tv_broadcast' &&
      !this.showdown?.active &&
      !this.activeSplitScreen?.active &&
      (spec.gameId === 'go_fish' ||
        spec.mode === 'redzone_mosaic' ||
        spec.mode === 'corner_loupes' ||
        spec.mode === 'studio_strip' ||
        spec.mode === 'reaction_strip') &&
      (!this.camera.shotRequest?.steepTableOnlyOverhead ||
        this.camera.cutawayKind === 'iso_actor_0deg' ||
        this.camera.cutawayKind === 'calm_tell_closeup' ||
        this.camera.cutawayKind === 'eyes_over_cards')
    ) {
      const overheadMultiShot: BroadcastDirectorShotRequest = {
        preset: spec.mode === 'corner_loupes' ? ('card_laydown_overhead' as DirectorShotPreset) : 'overhead_felt_action',
        ...(spec.mode === 'corner_loupes' ? { stage5Preset: 'card_laydown_overhead' as const } : {}),
        steepTableOnlyOverhead: true,
        yawOffsetRad: 0,
        cameraLanguage: 'tv_control_room_cut',
        shallowDofBokeh: false,
        bokehStrength01: 0,
        broadcastStyle: this.activeTvStyle,
        blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
        holdMs: 0,
      };
      this.camera = {
        ...this.camera,
        tier: 1,
        cutawayKind: spec.mode === 'corner_loupes' ? 'card_laydown_overhead' : 'overhead_felt_action',
        directorOwned: true,
        focusSeatOrId: null,
        leanDeg: 0,
        shotRequest: overheadMultiShot,
      };
    }
    return {
      ...this.dualMonitors,
      feeds: this.dualMonitors.feeds.map((f) => ({ ...f })),
    };
  }

  public clearDualMonitorFeeds(): void {
    this.dualMonitors = null;
  }

  /**
   * Zero-Glue North Star Vertical Slice Telemetry Ingestion (`syncNorthStarTelemetry`):
   * Streams Gameplay's live `NorthStarBroadcastTelemetry` directly into Broadcast's
   * `05` Poker All-In Split-Screen, `06` Old Maid Final-2 Split-Screen, `07` PiP Reaction Cam,
   * `08`/`09` Go Fish Dual Rival Monitors, and Audio BPM heartbeat!
   */
  public syncNorthStarTelemetry(
    telemetry: NorthStarBroadcastTelemetry | null | undefined,
    opts?: {
      gameId?: GameId;
      activeRivalCount?: number;
      boardCards?: readonly Card[];
      /** Live selected rival target seatId (Go Fish Dual Monitors `BUG-PLAY-04` active highlight). */
      selectedTargetSeatId?: string | null;
      /** Active player manual seat override (`◄ Cleo`); when set, automated control-room beats yield! */
      manualFocusSeat?: string | null;
      /** True when Hero currently holds turn priority. */
      isHumanTurn?: boolean;
      /** Live per-rival gameplay stats (stacks, card counts, scores, fold/all-in tags) for Stage 4 Studio Monitor footers. */
      rivalStats?: readonly BroadcastRivalLiveStat[];
      /** Optional live gameplay phase (`'pass' | 'passing' | 'playing' | 'betting' | 'showdown'`) for Frame-0 layout sync (`[BUG-S5-C1-02]`). */
      phase?: string | null;
      /** Stage 5 Hero participation override (`active` = calm clockwise play; `spectating_*` = dramatic rival splits/triptychs!). */
      heroParticipationState?: BroadcastHeroParticipationState;
      isHeroSpectating?: boolean;
      heroFolded?: boolean;
      /** Superstar Wave Pillar 1 (`src/main.ts:10091`): live clutch drama trigger for Plate 19 (`wsop_rail_holecam`) & Plate 20 (`redzone_mosaic`). */
      clutchDrama?: {
        active: boolean;
        level01: number;
        reason: 'all_in' | 'river_sweat' | 'bj_double' | 'hearts_moon' | 'war_fourth' | 'gin_knock' | 'old_maid_final2' | 'match_point';
        decidingCardId?: string | null;
        potSweepWinnerSeatId?: string | null;
      } | null;
    },
    nowMs = 0,
  ): BroadcastCameraDecision | null {
    if (!telemetry) {
      this.pipFeed = null;
      this.dualMonitors = null;
      this.audioBridge?.setTensionHeartbeatBpm?.(null);
      return null;
    }
    // Stage 4 Live Zero-Word-Salad Lock: every live game tick driven by Gameplay telemetry suppresses legacy AI
    // flavor banter bubbles & voice foley in favor of crisp factual `18–22px` Action Statements!
    this.zeroWordSaladMode = true;
    this.banterQueue.dismissActive();
    if (opts?.gameId) {
      this.lastKnownGameId = opts.gameId;
    }
    if (typeof telemetry.espnTickerLine === 'string') {
      this.lastEspnTickerLine = telemetry.espnTickerLine;
    }
    if (typeof opts?.phase === 'string') {
      this.lastTelemetryPhase = opts.phase;
    }
    // [Stage 5 #7 Calm Active-Play vs Dramatic Spectate/Showdown]: Resolve Hero participation state cleanly every tick!
    const telExt = telemetry as NorthStarBroadcastTelemetry & {
      heroParticipationState?: BroadcastHeroParticipationState | 'spectating_folded' | 'spectating_allin' | 'spectating_cleared';
      laydownRevealBeat?: {
        kind?: string;
        headline?: string | null;
        dwellMs?: number;
        requestOverheadCam?: boolean;
        cards?: readonly unknown[];
      } | null;
      warFourthCardReveal?: {
        awaitingSpoilsCollect?: boolean;
        warDepth?: number;
        spoilsCount?: number;
        winnerName?: string | null;
      } | null;
      clutchDrama?: {
        active: boolean;
        level01: number;
        reason: 'all_in' | 'river_sweat' | 'bj_double' | 'hearts_moon' | 'war_fourth' | 'gin_knock' | 'old_maid_final2' | 'match_point';
        decidingCardId?: string | null;
        potSweepWinnerSeatId?: string | null;
      } | null;
    };
    this.isBlackjackHeroTurnNow = Boolean(opts?.gameId === 'blackjack' && opts?.isHumanTurn === true);
    if (this.isBlackjackHeroTurnNow) {
      this.clearDealerPeekOverlays();
    }
    const explicitParticipation = opts?.heroParticipationState ?? telExt.heroParticipationState ?? null;
    this.heroParticipationState = this.showdown?.active
      ? 'showdown'
      : explicitParticipation
        ? explicitParticipation
        : opts?.heroFolded || opts?.isHeroSpectating
          ? 'spectating_folded'
          : telemetry.pokerAllInSplit?.active
            ? 'spectating_allin'
            : 'active';
    const isHeroSpectatingNow = this.heroParticipationState !== 'active';

    // [Auditor Stage 5 #6 Root-Cause Kill]: NEVER blast infinite clipped heartbeat SFX loops during everyday
    // Go Fish endgame (10-13 books) or routine non-climax turns! Gate `setTensionHeartbeatBpm` strictly to
    // genuine high-tension climax duels (`poker_holdem` all-in/river sweat/staredown/`>=104 BPM`, `old_maid` Final-2,
    // `classic_war` tie clash, `hearts` Q♠/Moon climax, or active P0 split-screen)!
    const gameForBpm = opts?.gameId ?? this.lastKnownGameId;
    const isHeartbeatClimaxGame =
      gameForBpm === 'poker_holdem' ||
      gameForBpm === 'old_maid' ||
      gameForBpm === 'classic_war' ||
      gameForBpm === 'hearts';
    const isGenuineClimaxHeartbeat = Boolean(
      isHeartbeatClimaxGame &&
        !this.showdown?.active &&
        (telemetry.pokerAllInSplit?.active ||
          telemetry.oldMaidFinalDraw?.active ||
          Boolean(this.stareDown?.active) ||
          Boolean(this.activeSplitScreen?.active) ||
          (gameForBpm === 'poker_holdem' &&
            typeof telemetry.peakHeartRateBpm === 'number' &&
            telemetry.peakHeartRateBpm >= 104)),
    );
    if (
      isGenuineClimaxHeartbeat &&
      typeof telemetry.peakHeartRateBpm === 'number' &&
      Number.isFinite(telemetry.peakHeartRateBpm)
    ) {
      this.audioBridge?.setTensionHeartbeatBpm?.(telemetry.peakHeartRateBpm);
    } else {
      this.audioBridge?.setTensionHeartbeatBpm?.(null);
    }

    // [Stage 5 #13 + Auditor `[BUG-S5-C1-08A/B]` + Exec Driver #2]:
    // Auto-ingest Gameplay's War 4th-Card Split & Face-Up Spoils Reveal (holds cleanly until tap-to-collect!)
    // AND clear redundant lower-third chyrons & forehead action statements while `[war-spoils-collect-bar]` owns the beat!
    if (
      opts?.gameId === 'classic_war' &&
      telExt.warFourthCardReveal &&
      !opts?.manualFocusSeat &&
      !this.showdown?.active
    ) {
      const wf = telExt.warFourthCardReveal;
      if (wf.awaitingSpoilsCollect) {
        this.chyron = null;
        this.tvLowerThird = null;
        this.activeActionStatement = null;
      }
      const wfKey = `${wf.warDepth ?? 1}|${wf.spoilsCount ?? 0}|${wf.awaitingSpoilsCollect ? 1 : 0}|${wf.winnerName ?? ''}`;
      if (wfKey !== this.lastWarFourthCardKey || (wf.awaitingSpoilsCollect && this.camera.cutawayKind !== 'war_4th_card_split')) {
        this.lastWarFourthCardKey = wfKey;
        return this.requestWarFourthCardReveal(
          {
            awaitingSpoilsCollect: Boolean(wf.awaitingSpoilsCollect),
            holdMs: 2400,
            transition: 'split_slide_in',
          },
          nowMs,
        );
      }
    } else if (!telExt.warFourthCardReveal && this.lastWarFourthCardKey) {
      this.lastWarFourthCardKey = '';
      if (this.camera.cutawayKind === 'war_4th_card_split') {
        this.triggerSilentTransition('tag_slide_out', 'gold', nowMs);
      }
    }

    // [Stage 5 #12]: Auto-ingest Gameplay's Physical Card-Laydown Above-Table Overhead Reveal
    // (Old Maid matching pairs, Go Fish 4-card books, Gin melds, Hearts penalties, Crazy 8s leftovers, Poker winning 5!)
    if (
      telExt.laydownRevealBeat &&
      telExt.laydownRevealBeat.requestOverheadCam !== false &&
      !opts?.manualFocusSeat &&
      !this.showdown?.active
    ) {
      const lr = telExt.laydownRevealBeat;
      const lrKey = `${opts?.gameId ?? ''}|${lr.kind ?? ''}|${lr.headline ?? ''}|${lr.cards?.length ?? 0}`;
      if (lrKey !== this.lastLaydownRevealKey) {
        this.lastLaydownRevealKey = lrKey;
        const isStickyPreservedLaydown =
          !isHeroSpectatingNow &&
          (lr.kind === 'old_maid_pair' ||
            lr.kind === 'hearts_penalties' ||
            lr.kind === 'crazy8_leftovers' ||
            lr.kind === 'poker_winning_5' ||
            (this.dualMonitors?.active && this.camera.cutawayKind === 'overhead_felt_action'));
        if (isStickyPreservedLaydown) {
          // [Stage 6 Law 1 — Kill Old Maid 6-Cut Ping-Pong & Routine Laydown Jumps]:
          // Keep camera LOCKED calmly on current stage and announce cleanly via the ONE `22–24px` Hero Action Plaque!
          if (lr.headline && !telemetry.actionStatement) {
            this.setActionStatement(
              {
                gameId: opts?.gameId,
                actorSeatId: 'table',
                actorName: 'TABLE',
                headline: lr.headline,
                text: lr.headline,
                outcomeKind: 'special',
                phase: 'action',
                tone: 'gold',
                durationMs: Math.max(2400, lr.dwellMs ?? 2400),
              },
              nowMs,
            );
          }
        } else {
          return this.requestCardLaydownReveal(
            {
              gameId: opts?.gameId,
              headline: lr.headline ?? null,
              holdMs: lr.dwellMs ?? 2100,
              transition: 'straight_cut',
            },
            nowMs,
          );
        }
      }
    } else if (!telExt.laydownRevealBeat && this.lastLaydownRevealKey) {
      this.lastLaydownRevealKey = '';
    }

    // Ingest Stage 4 Canonical Action Statement (`telemetry.actionStatement`) for all 8 games (including 2-beat Go Fish!)
    const incomingStmt = telemetry.actionStatement ?? null;
    if (incomingStmt && (incomingStmt.headline || incomingStmt.text)) {
      const sameSeqDifferentPhase =
        incomingStmt.seq === this.lastActionStatementSeq &&
        this.activeActionStatement &&
        (this.activeActionStatement.phase !== incomingStmt.phase ||
          this.activeActionStatement.responseHeadline !== (incomingStmt.responseHeadline ?? null) ||
          this.activeActionStatement.headline !== incomingStmt.headline);
      if (incomingStmt.seq !== this.lastActionStatementSeq || sameSeqDifferentPhase) {
        this.lastActionStatementSeq = incomingStmt.seq;
        this.setActionStatement(incomingStmt, nowMs);
      }
    }

    // Always ingest `rivalBiometrics` -> `lastSeatTelemetryById` + `eliminatedSeatIds` up front so
    // Cam 4 Table Watch, Split-Screen dealer lookups (`[BUG-S3-C4-01]`), and PiP always have fresh
    // mascot/name/BPM metadata even before a `recommendedCameraBeat` fires!
    const allTelemetryBiometrics = telemetry.rivalBiometrics ?? [];
    if (allTelemetryBiometrics.length > 0) {
      this.lastBiometricRivals = allTelemetryBiometrics.map((b) => ({
        seatId: b.seatId,
        mascotId: b.mascotId ?? null,
        heartRateBpm: b.heartRateBpm,
      }));
    }
    const isBioEliminatedTop = (b: unknown): boolean => {
      if (!b || typeof b !== 'object') return false;
      const rec = b as Record<string, unknown>;
      if (rec.isEliminated === true || rec.isDeparted === true || rec.isBusted === true || rec.eliminated === true) {
        return true;
      }
      if (opts?.gameId === 'poker_holdem') {
        const stack =
          typeof rec.chips === 'number'
            ? rec.chips
            : typeof rec.stack === 'number'
              ? rec.stack
              : null;
        if (stack !== null && stack <= 0) return true;
      }
      return false;
    };
    if (allTelemetryBiometrics.length > 0) {
      const elimTop = allTelemetryBiometrics.filter(isBioEliminatedTop).map((b) => b.seatId);
      if (elimTop.length > 0) {
        this.eliminatedSeatIds = Array.from(new Set([...this.eliminatedSeatIds, ...elimTop]));
      }
      for (const b of allTelemetryBiometrics) {
        if (isBioEliminatedTop(b) || !isDistinctNonHumanRivalId(b.seatId)) continue;
        const bRec = b as unknown as Record<string, unknown>;
        const rawName = typeof bRec.name === 'string' && bRec.name.trim() ? bRec.name.trim() : null;
        const rawBluff =
          typeof bRec.bluffIndexPct === 'number' && Number.isFinite(bRec.bluffIndexPct)
            ? Math.round(bRec.bluffIndexPct)
            : typeof bRec.bluffIndex === 'number' && Number.isFinite(bRec.bluffIndex)
              ? Math.round(bRec.bluffIndex)
              : null;
        const seatKeyNorm = b.seatId.trim().toLowerCase();
        const prevEntry = this.lastSeatTelemetryById[seatKeyNorm];
        const seatCacheEntry = {
          ...(prevEntry ?? {}),
          mascotId: b.mascotId,
          name: rawName ?? resolveMascotDisplayName(b.mascotId) ?? b.seatId.trim().toUpperCase(),
          heartRateBpm:
            typeof b.heartRateBpm === 'number' && Number.isFinite(b.heartRateBpm)
              ? Math.round(b.heartRateBpm)
              : null,
          bluffIndexPct: rawBluff,
          ...(typeof bRec.handCount === 'number' ? { handCount: bRec.handCount } : {}),
          ...(typeof bRec.score === 'number' ? { score: bRec.score } : {}),
          ...(typeof bRec.stackChips === 'number'
            ? { stackChips: bRec.stackChips }
            : typeof bRec.chips === 'number'
              ? { stackChips: bRec.chips }
              : {}),
          ...(typeof bRec.betChips === 'number' ? { betChips: bRec.betChips } : {}),
          ...(typeof bRec.isFolded === 'boolean' ? { isFolded: bRec.isFolded } : {}),
          ...(typeof bRec.isAllIn === 'boolean' ? { isAllIn: bRec.isAllIn } : {}),
          ...(typeof bRec.lastActionTag === 'string' ? { lastActionTag: bRec.lastActionTag } : {}),
          ...(typeof bRec.lastActionAmount === 'number' ? { lastActionAmount: bRec.lastActionAmount } : {}),
          ...(typeof bRec.secondaryStatLabel === 'string' ? { secondaryStatLabel: bRec.secondaryStatLabel } : {}),
          ...(bRec.temperament === 'tilted' || bRec.temperament === 'ice_cold' || bRec.temperament === 'calm'
            ? { temperament: bRec.temperament as 'calm' | 'tilted' | 'ice_cold' }
            : {}),
          ...(typeof bRec.temperamentLabel === 'string'
            ? { temperamentLabel: bRec.temperamentLabel }
            : bRec.temperament === 'tilted'
              ? { temperamentLabel: 'TILTED' }
              : bRec.temperament === 'ice_cold'
                ? { temperamentLabel: 'LOCKED IN' }
                : {}),
        };
        this.lastSeatTelemetryById[seatKeyNorm] = seatCacheEntry;
        if (seatKeyNorm === 'dealer' || seatKeyNorm === 'north' || bRec.isDealer === true) {
          this.lastSeatTelemetryById['dealer'] = seatCacheEntry;
          this.lastSeatTelemetryById['north'] = seatCacheEntry;
        }
      }
    }
    if (Array.isArray(opts?.rivalStats) && opts.rivalStats.length > 0) {
      for (const rs of opts.rivalStats) {
        if (!rs || !isDistinctNonHumanRivalId(rs.seatId)) continue;
        const sk = rs.seatId.trim().toLowerCase();
        const prev = this.lastSeatTelemetryById[sk];
        const resolvedMascot = rs.mascotId ?? prev?.mascotId;
        if (!resolvedMascot) continue;
        const merged = {
          ...(prev ?? { heartRateBpm: null, bluffIndexPct: null }),
          mascotId: resolvedMascot,
          name: (rs.name && rs.name.trim()) || prev?.name || resolveMascotDisplayName(resolvedMascot) || rs.seatId.toUpperCase(),
          handCount: typeof rs.handCount === 'number' ? rs.handCount : prev?.handCount ?? null,
          score: typeof rs.score === 'number' ? rs.score : prev?.score ?? null,
          stackChips: typeof rs.stackChips === 'number' ? rs.stackChips : prev?.stackChips ?? null,
          betChips: typeof rs.betChips === 'number' ? rs.betChips : prev?.betChips ?? null,
          isFolded: typeof rs.isFolded === 'boolean' ? rs.isFolded : Boolean(prev?.isFolded),
          isAllIn: typeof rs.isAllIn === 'boolean' ? rs.isAllIn : Boolean(prev?.isAllIn),
          lastActionTag: rs.lastActionTag !== undefined ? rs.lastActionTag : prev?.lastActionTag ?? null,
          lastActionAmount: rs.lastActionAmount !== undefined ? rs.lastActionAmount : prev?.lastActionAmount ?? null,
          lastActionShort: rs.lastActionShort !== undefined ? rs.lastActionShort : prev?.lastActionShort ?? null,
          secondaryStatLabel: rs.secondaryStatLabel !== undefined ? rs.secondaryStatLabel : prev?.secondaryStatLabel ?? null,
          temperament: rs.temperament !== undefined ? rs.temperament : prev?.temperament,
          temperamentLabel:
            rs.temperamentLabel !== undefined
              ? rs.temperamentLabel
              : rs.temperament === 'tilted'
                ? 'TILTED'
                : rs.temperament === 'ice_cold'
                  ? 'LOCKED IN'
                  : rs.temperament === 'calm'
                    ? null
                    : prev?.temperamentLabel ?? null,
        };
        this.lastSeatTelemetryById[sk] = merged;
        if (sk === 'dealer' || sk === 'north') {
          this.lastSeatTelemetryById['dealer'] = merged;
          this.lastSeatTelemetryById['north'] = merged;
        }
      }
    }
    // Wave 4.5 Live Multi-Style TV Broadcast Director Consumption (`tvBroadcastDirector` across ALL 8 games):
    // Rotates between 5 distinct prime-time TV show styles, ingests ESPN Lower-Third stat cards, bystander
    // reaction cutaways, and TV Spotlight Sweat dimmers — breaking static monitor-wall repetition!
    const tvDir = telemetry.tvBroadcastDirector;
    if (tvDir) {
      this.activeTvDirectorSpec = tvDir;
      this.activeTvStyle = tvDir.broadcastStyle ?? getDefaultTvBroadcastStyleForGame(opts?.gameId, this.handStyleRotationIndex);
      // [Live Audit `h01 -> h02` War Mid-Hand Style Whiplash Fix]:
      // Lock the `'auto'` televised network style per match/game so Turn 1 (`Showtime` Ruby/Gold) NEVER
      // abruptly whiplash-flips into `Noir 24P` Pitch Black on Flip #2 of the SAME match! Explicit Settings
      // choices (`broadcastStylePref !== 'auto'`) and match resets always switch immediately!
      if (this.broadcastStylePref !== 'auto') {
        this.activeTelevisedStyle = this.broadcastStylePref;
      } else {
        const gameForLock = opts?.gameId ?? this.lastKnownGameId ?? null;
        if (gameForLock && this.lockedAutoMatchStyleGameId === gameForLock && this.lockedAutoMatchStyle) {
          this.activeTelevisedStyle = this.lockedAutoMatchStyle;
        } else {
          const chosenStyle =
            tvDir.televisedStyle ?? getDefaultTelevisedStyleForGame(opts?.gameId, this.handStyleRotationIndex);
          this.activeTelevisedStyle = chosenStyle;
          if (gameForLock) {
            this.lockedAutoMatchStyleGameId = gameForLock;
            this.lockedAutoMatchStyle = chosenStyle;
          }
        }
      }
      this.syncAudioBroadcastStyle(this.activeTelevisedStyle);
      this.activeTvChannel = tvDir.channel ?? getDefaultTvChannelForGame(opts?.gameId);
      this.activeSpotlightDim01 =
        tvDir.spotlightSweat?.active && typeof tvDir.spotlightSweat.intensity01 === 'number'
          ? clamp(tvDir.spotlightSweat.intensity01, 0, 0.85)
          : 0;
      if (this.activeSpotlightDim01 >= 0.65 && tvDir.seq !== this.lastSpotlightRiserSeq) {
        this.lastSpotlightRiserSeq = tvDir.seq;
        void this.audioBridge?.playBroadcastDramaticRiser?.(this.activeSpotlightDim01);
      }
      const incomingStat = tvDir.lowerThirdStatCard ?? tvDir.lowerThirdStat ?? null;
      const isGoFishOceanFillerStat = Boolean(
        incomingStat &&
          (opts?.gameId === 'go_fish' ||
            /HUNTING FIRST BOOK|OCEAN REPORT/i.test(`${incomingStat.eyebrow ?? ''} ${incomingStat.headline ?? ''}`)),
      );
      // [Stage 6 Law 3 — Kill Book-Reading Tiny Stat Cards + Exec Driver `01b` `GFTV · OCEAN REPORT`]:
      // Suppress competing `12px` `.bc-tv-stat-card` during active play whenever a crisp `20–24px` Hero Action Plaque
      // is live, on Go Fish / Old Maid active play, during Studio Monitors, or on filler stats!
      if (
        (opts?.gameId === 'old_maid' && opts?.isHumanTurn) ||
        (opts?.gameId === 'go_fish' && !isHeroSpectatingNow) ||
        isGoFishOceanFillerStat ||
        this.activeActionStatement?.active ||
        (!isHeroSpectatingNow && this.dualMonitors?.active) ||
        isBoringFillerStatCard(incomingStat)
      ) {
        if (
          (opts?.gameId === 'old_maid' && opts?.isHumanTurn) ||
          (opts?.gameId === 'go_fish' && !isHeroSpectatingNow) ||
          isGoFishOceanFillerStat ||
          this.activeActionStatement?.active
        ) {
          this.activeTvStatCard = null;
        }
      } else if (incomingStat && incomingStat.id !== this.lastTvStatCardId) {
        this.lastTvStatCardId = incomingStat.id;
        this.activeTvStatCard = {
          ...incomingStat,
          active: true,
          expiresAtMs: nowMs + 3600,
        };
        void this.audioBridge?.playBroadcastLowerThirdTick?.();
      }
      if (tvDir.matchupBumper?.showOnMatchOpen) {
        const bKey = `${opts?.gameId ?? ''}|${tvDir.matchupBumper.networkTitle}|${tvDir.matchupBumper.matchupLine}`;
        if (bKey !== this.lastMatchupBumperKey) {
          this.lastMatchupBumperKey = bKey;
          this.activeMatchupBumper = {
            ...tvDir.matchupBumper,
            active: true,
            startedAtMs: nowMs,
            expiresAtMs: nowMs + 1550,
          };
          void this.audioBridge?.playBroadcastChannelIdent?.(this.activeTelevisedStyle);
        }
      }
      if ((tvDir.instantReplayWorthy || tvDir.dramaMomentKind) && tvDir.seq !== this.lastKeyPlaySeq) {
        this.lastKeyPlaySeq = tvDir.seq;
        const kind: TvDramaMomentKind = tvDir.dramaMomentKind ?? 'instant_replay_worthy';
        const labelMap: Record<TvDramaMomentKind, { label: string; tone: 'gold' | 'crimson' | 'emerald' | 'cobalt' }> = {
          instant_replay_worthy: { label: 'INSTANT REPLAY', tone: 'gold' },
          match_point: { label: 'MATCH POINT', tone: 'crimson' },
          upset_alert: { label: 'UPSET ALERT', tone: 'crimson' },
          heater_streak: { label: 'ON A HEATER', tone: 'gold' },
          trap_sprung: { label: 'TRAP SPRUNG', tone: 'cobalt' },
          comeback_surge: { label: 'COMEBACK SURGE', tone: 'emerald' },
        };
        const meta = labelMap[kind] ?? { label: 'KEY PLAY', tone: 'gold' };
        this.activeKeyPlayBadge = {
          active: true,
          kind,
          label: meta.label,
          tone: meta.tone,
          expiresAtMs: nowMs + 2600,
        };
        // [Stage 5 #1 + #10]: Silent, restrained transition (ZERO `playBroadcastWipe` swoosh audio!)
        this.triggerSilentTransition(
          kind === 'match_point' || kind === 'upset_alert' ? 'light_slash' : 'graphic_bar_wipe',
          meta.tone,
          nowMs,
        );
        if (tvDir.instantReplayWorthy || kind === 'instant_replay_worthy') {
          void this.audioBridge?.playBroadcastInstantReplaySting?.(kind);
        }
        void this.audioBridge?.playBroadcastDramaMoment?.(kind);
      }
      if (tvDir.reactionCutaway && tvDir.seq !== this.lastTvDirectorSeq) {
        this.activeReactionCutaway = {
          ...tvDir.reactionCutaway,
          active: true,
          expiresAtMs: nowMs + clamp(tvDir.reactionCutaway.durationMs || 2200, 1400, 3200),
        };
      }
      // [Stage 5 #7 + Auditor P0 `[BUG-S5-C1-05]`]: STRICT calm active-play gate!
      // NEVER fire 3-Pane TV Triptych while Hero is actively in the hand (`!isHeroSpectatingNow`) — unleash ONLY
      // when Hero is spectating (`spectating_folded` / `spectating_allin` / `spectating_cleared`)!
      const wantsLiveTriptych =
        tvDir.cameraShotVariant === 'triptych_3pane' &&
        tvDir.seq !== this.lastTvDirectorSeq &&
        !this.showdown?.active &&
        !opts?.manualFocusSeat &&
        opts?.gameId !== 'blackjack' &&
        isHeroSpectatingNow;
      if (tvDir.seq !== this.lastTvDirectorSeq) {
        this.lastTvDirectorSeq = tvDir.seq;
      }
      if (wantsLiveTriptych) {
        const rawTripSeats = (tvDir.triptychSeatIds ?? []).filter((s) => isDistinctNonHumanRivalId(s));
        const uniqueTrip: string[] = [];
        for (const s of rawTripSeats) {
          const clean = s.trim();
          if (!uniqueTrip.some((u) => u.toLowerCase() === clean.toLowerCase())) {
            uniqueTrip.push(clean);
          }
          if (uniqueTrip.length >= 2) break;
        }
        if (uniqueTrip.length >= 2) {
          const mA = this.resolveContenderTelemetryMeta(uniqueTrip[0]);
          const mB = this.resolveContenderTelemetryMeta(uniqueTrip[1]);
          return this.requestTriptychShowdown(
            {
              gameId: opts?.gameId,
              reason:
                opts?.gameId === 'hearts'
                  ? 'hearts_qspade_faceoff'
                  : opts?.gameId === 'go_fish'
                    ? 'rival_vs_rival_ask'
                    : 'poker_reraise_clash',
              triptychSeatIds: [uniqueTrip[0], uniqueTrip[1]],
              primaryMascotId: mA.mascotId ?? null,
              secondaryMascotId: mB.mascotId ?? null,
              primaryName: mA.name,
              secondaryName: mB.name,
              primaryBpm: mA.heartRateBpm ?? undefined,
              secondaryBpm: mB.heartRateBpm ?? undefined,
              headline: tvDir.lowerThirdStatCard?.headline ?? tvDir.channel?.title ?? '3-WAY SHOWDOWN',
              subHeadline: tvDir.channel?.code ? `${tvDir.channel.code} · TRIPTYCH` : '3-PANE LIVE',
              activeRivalCount: opts?.activeRivalCount ?? this.lastKnownActiveRivalCount,
              priority: 'P0',
              durationMs: 2500,
              forcePreemptProtected: true,
            },
            nowMs,
          );
        }
      }
    } else if (opts?.gameId) {
      if (this.lastKnownGameId !== opts.gameId) {
        this.handStyleRotationIndex = 0;
      }
      this.activeTvStyle = getDefaultTvBroadcastStyleForGame(opts.gameId, this.handStyleRotationIndex);
      // [Self-Caught C7 `c7_09 -> c7_10` War Mid-Match Style Flip Fix]:
      // Lock the `'auto'` match style here too so a Turn-1 fallback tick (`Showtime`) is NEVER overwritten
      // by a Turn-2 round rotator (`Noir 24P`) mid-match!
      if (this.broadcastStylePref !== 'auto') {
        this.activeTelevisedStyle = this.broadcastStylePref;
      } else if (this.lockedAutoMatchStyleGameId === opts.gameId && this.lockedAutoMatchStyle) {
        this.activeTelevisedStyle = this.lockedAutoMatchStyle;
      } else {
        const chosenFallbackStyle = getDefaultTelevisedStyleForGame(opts.gameId, this.handStyleRotationIndex);
        this.activeTelevisedStyle = chosenFallbackStyle;
        this.lockedAutoMatchStyleGameId = opts.gameId;
        this.lockedAutoMatchStyle = chosenFallbackStyle;
      }
      this.syncAudioBroadcastStyle(this.activeTelevisedStyle);
      this.activeTvChannel = getDefaultTvChannelForGame(opts.gameId);
      this.activeSpotlightDim01 = 0;
    }

    // [Superstar Plate `20` RedZone Control-Room Mosaic]: Organically activate Asymmetric `60%` Big Left `ON AIR`
    // + `40%` Right Stack on Hearts Shoot-the-Moon Watch, Rival Hot Streaks (`>= 2`), or Portrait Folded Poker Spectate
    // EVEN on Frame 0 before `studio_strip` has mounted!
    const rzGameId = opts?.gameId ?? this.dualMonitors?.gameId ?? this.lastKnownGameId;
    const liveClutchForMosaic = opts?.clutchDrama ?? telExt.clutchDrama ?? null;
    if (
      rzGameId &&
      rzGameId !== 'blackjack' &&
      rzGameId !== 'classic_war' &&
      rzGameId !== 'gin_rummy' &&
      this.activeViewMode === 'tv_broadcast' &&
      this.prefs.cameraIntensity !== 'steady' &&
      !this.showdown?.active &&
      !this.activeSplitScreen?.active &&
      !opts?.manualFocusSeat &&
      this.countAvailableStudioMonitorRivals(rzGameId) >= 3
    ) {
      const heartsMoonSeatTop =
        rzGameId === 'hearts'
          ? Object.entries(this.lastSeatTelemetryById).find(
              ([k, v]) => isDistinctNonHumanRivalId(k) && typeof v.score === 'number' && v.score >= 12,
            )?.[0] ?? null
          : null;
      const clutchIsMoonTop = Boolean(liveClutchForMosaic?.active && liveClutchForMosaic.reason === 'hearts_moon');
      const hotStreakRivalTop =
        (telemetry as unknown as { rivalHotStreak?: { seatId?: string; count?: number } | null }).rivalHotStreak ?? null;
      const tcMosaicTop = this.tableCam.getSnapshot();
      // [Stage 6 Law 1]: Keep RedZone Mosaic strictly for Hearts Shoot-the-Moon Alert & Folded Poker Spectate
      // (NEVER flip monitor geometry back and forth mid-hand on routine `2×` streaks!).
      const wantsRedZoneNow =
        Boolean(heartsMoonSeatTop || clutchIsMoonTop) ||
        (this.heroParticipationState === 'spectating_folded' &&
          rzGameId === 'poker_holdem' &&
          tcMosaicTop.orientation === 'portrait');
      if (wantsRedZoneNow) {
        const stmtActorTop =
          telemetry.actionStatement && isDistinctNonHumanRivalId(telemetry.actionStatement.actorSeatId)
            ? telemetry.actionStatement.actorSeatId.trim()
            : null;
        const spotSeatTop =
          heartsMoonSeatTop ??
          hotStreakRivalTop?.seatId ??
          stmtActorTop ??
          (isDistinctNonHumanRivalId(telemetry.recommendedCameraBeat?.actorSeatId)
            ? telemetry.recommendedCameraBeat!.actorSeatId!.trim()
            : null) ??
          this.dualMonitors?.feeds.find((f) => f.isSelected)?.seatId ??
          null;
        const rzTagTop =
          heartsMoonSeatTop || clutchIsMoonTop
            ? 'MOON ALERT!'
            : hotStreakRivalTop?.count
              ? `${hotStreakRivalTop.count}× STREAK!`
              : 'SPECTATE LIVE';
        this.activateRedZoneMosaic(
          {
            gameId: rzGameId,
            spotlightSeatId: spotSeatTop,
            spotlightTag: rzTagTop,
            bannerTag: rzTagTop,
          },
          nowMs,
        );
      }
    }

    // Live 0ms Studio Monitor Stat Sync + 6-Max Portrait Dynamic Active-Actor Swap (`Mobile UI 1000% Push`):
    // Whenever 2-Up/3-Up/5-Up studio monitors are mounted, immediately refresh live per-game stats AND prioritize
    // whoever just acted (`actionStatement.actorSeatId` / `recommendedCameraBeat.actorSeatId` / last raiser) so
    // Seats 4–5 (`Hank`/`Camille`) rotate visibly into Portrait's 3-Up strip with an `ON AIR` tally spotlight!
    if (
      this.dualMonitors?.active &&
      this.dualMonitors.mode === 'studio_strip' &&
      this.camera.cutawayKind !== 'iso_actor_0deg' &&
      this.camera.cutawayKind !== 'calm_tell_closeup' &&
      this.camera.cutawayKind !== 'wsop_rail_holecam' &&
      !this.showdown?.active &&
      !this.activeSplitScreen?.active
    ) {
      const liveStudioGameId = opts?.gameId ?? this.dualMonitors.gameId;
      const stmtActorLive =
        telemetry.actionStatement && isDistinctNonHumanRivalId(telemetry.actionStatement.actorSeatId)
          ? telemetry.actionStatement.actorSeatId.trim()
          : null;
      const latestRaiserSeat = Array.isArray(opts?.rivalStats)
        ? opts!.rivalStats.find(
            (rs) =>
              isDistinctNonHumanRivalId(rs.seatId) &&
              !rs.isFolded &&
              Boolean(rs.isAllIn || /^(RAISE|BET|ALL-IN)$/i.test(String(rs.lastActionTag ?? '').trim())),
          )?.seatId ?? null
        : null;
      const liveActiveSeat =
        stmtActorLive ??
        (isDistinctNonHumanRivalId(telemetry.recommendedCameraBeat?.actorSeatId)
          ? telemetry.recommendedCameraBeat!.actorSeatId!.trim()
          : null) ??
        latestRaiserSeat ??
        this.dualMonitors.feeds.find((f) => f.isSelected)?.seatId ??
        null;
      this.activateStudioMonitorsForMatch(
        {
          gameId: liveStudioGameId,
          activeSeatId: liveActiveSeat,
          emitLowerThird: false,
        },
        nowMs,
      );
    }

    // [Stage 6 Law 1]: Keep Plate `19` WSOP Rail Hole-Cam strictly for true P0 climaxes (`all_in` / `bj_double` /
    // high-tension `river_sweat` `level01 >= 0.85`), NEVER pulling off Sticky Studio Monitors on routine River checks!
    const liveClutchForRail = opts?.clutchDrama ?? telExt.clutchDrama ?? null;
    if (
      liveClutchForRail?.active &&
      (liveClutchForRail.reason === 'all_in' ||
        liveClutchForRail.reason === 'bj_double' ||
        (liveClutchForRail.reason === 'river_sweat' && (liveClutchForRail.level01 ?? 0) >= 0.85)) &&
      opts?.isHumanTurn &&
      !this.showdown?.active &&
      !this.activeSplitScreen?.active &&
      !opts?.manualFocusSeat &&
      this.activeViewMode === 'tv_broadcast' &&
      this.camera.cutawayKind !== 'wsop_rail_holecam'
    ) {
      const clutchActor =
        (isDistinctNonHumanRivalId(telemetry.recommendedCameraBeat?.actorSeatId)
          ? telemetry.recommendedCameraBeat!.actorSeatId!
          : null) ??
        this.lastActiveContenderSeatId ??
        'north';
      return this.requestWsopRailHoleCam(
        {
          gameId: opts?.gameId ?? this.lastKnownGameId,
          focusSeatOrId: clutchActor,
          actionHeadline: telemetry.actionStatement?.headline ?? null,
          holdMs: 2400,
        },
        nowMs,
      );
    }

      // Classic Mode (`steady`) or First-Person `head_turn_pov`: suppress TV Split-Screen, PiP & Dual Monitors!
      if (this.prefs.cameraIntensity === 'steady' || this.activeViewMode === 'head_turn_pov') {
        this.pipFeed = null;
        this.dualMonitors = null;
        this.activeSplitScreen = null;
        this.lastGoFishPipFocusKey = '';
        if (this.activeViewMode === 'head_turn_pov' && telemetry.recommendedCameraBeat) {
          const rec = telemetry.recommendedCameraBeat;
          if (opts?.isHumanTurn) {
            return this.requestHeadTurnPovGlance('hero_hand', nowMs);
          }
          if (rec.kind === 'overhead_felt' || rec.kind === 'wide_rare') {
            return this.requestHeadTurnPovGlance('felt_center', nowMs);
          }
          const allBios = telemetry.rivalBiometrics ?? [];
          const elimSet = new Set(
            this.eliminatedSeatIds.map((e) => String(e ?? '').trim().toLowerCase()).filter(Boolean),
          );
          const activeBios = allBios.filter(
            (b) => !elimSet.has(String(b.seatId ?? '').trim().toLowerCase()),
          );
          const lookupBios = activeBios.length > 0 ? activeBios : allBios;
          const actorKey = String(rec.actorSeatId ?? '').trim().toLowerCase();
          const bioIdx = actorKey
            ? lookupBios.findIndex((b) => String(b.seatId ?? '').trim().toLowerCase() === actorKey)
            : -1;
          const totalR = lookupBios.length;
          // [Graphics #2 `s3_06_head_turn_pov_p448.png`]: If actorSeatId isn't seated or is eliminated, look at
          // an active/north seat (or felt) rather than blindly staring at an empty West wooden chair!
          const inferredTarget: HeadTurnPovTargetKind =
            bioIdx < 0 || totalR <= 1
              ? 'north'
              : totalR === 2
                ? bioIdx === 0
                  ? 'west'
                  : 'east'
                : bioIdx === 0
                  ? 'west'
                  : bioIdx === totalR - 1
                    ? 'east'
                    : 'north';
          const safeFocusId =
            bioIdx >= 0 ? lookupBios[bioIdx].seatId : (lookupBios[0]?.seatId ?? null);
          return this.requestHeadTurnPovGlance(inferredTarget, nowMs, {
            focusSeatOrId: safeFocusId,
          });
        }
        return null;
      }

    // 1. Plate 05: Poker All-In Head-to-Head Art-Deco Split-Screen enrichment
    const pokerSplit = telemetry.pokerAllInSplit;
    if (pokerSplit && pokerSplit.active && pokerSplit.seats.length >= 2) {
      this.pipFeed = null;
      this.dualMonitors = null;
      const a = pokerSplit.seats[0];
      const b = pokerSplit.seats[1];
      const boardChips = (opts?.boardCards ?? []).map(formatCardChipCompact);
      const cardsToComeLabel =
        pokerSplit.cardsToCome === 2
          ? 'TURN & RIVER TO COME'
          : pokerSplit.cardsToCome === 1
            ? 'RIVER TO COME'
            : 'BOARD COMPLETE';
      const hasHuman = a.isHuman || b.isHuman;
      const requestedMode: SplitScreenMode = hasHuman ? 'rival_vs_felt' : 'rival_vs_rival';
      // [BUG-NS-SWEEP1-BCAST-01] Align Pane A camera (`focusSeatOrId`) 1:1 with Pane A telemetry (`primary*`)
      // and Pane B (`secondary*`) with Hero (on `rival_vs_felt`) or Rival B (on `rival_vs_rival`)!
      const paneASeat = hasHuman ? (a.isHuman ? b : a) : a;
      const paneBSeat = hasHuman ? (a.isHuman ? a : b) : b;
      const secondaryRival = hasHuman ? undefined : paneBSeat;
      const potText = `POT $${Math.round(pokerSplit.potChips).toLocaleString('en-US')}${pokerSplit.blindsLabel ? ` · ${pokerSplit.blindsLabel}` : ''}`;
      if (!this.activeSplitScreen?.active) {
        return this.requestSplitScreenDuel(
          {
            gameId: 'poker_holdem',
            reason: hasHuman ? 'poker_hero_allin_runout' : 'poker_allin_showdown',
            splitMode: requestedMode,
            focusSeatOrId: paneASeat.seatId,
            primaryMascotId: paneASeat.mascotId ?? null,
            secondaryFocusSeatOrId: secondaryRival?.seatId,
            secondaryMascotId: secondaryRival?.mascotId ?? null,
            activeRivalCount: opts?.activeRivalCount,
            priority: 'P0',
            durationMs: Math.max(2850, pokerSplit.sweatDwellMs || 2850),
            headline: 'ALL-IN',
            subHeadline: 'HEAD-TO-HEAD SHOWDOWN',
            primaryName: paneASeat.name,
            secondaryName: paneBSeat.name,
            primaryCards: paneASeat.holeCards.map(formatCardChipCompact),
            secondaryCards: paneBSeat.holeCards.map(formatCardChipCompact),
            primaryWinPct: Math.round(paneASeat.winProbabilityPct),
            secondaryWinPct: Math.round(paneBSeat.winProbabilityPct),
            primaryStackLabel: `$${Math.round(paneASeat.committedChips).toLocaleString('en-US')} ALL-IN`,
            secondaryStackLabel: `$${Math.round(paneBSeat.committedChips).toLocaleString('en-US')} ALL-IN`,
            primaryHandLabel: paneASeat.handLabel,
            secondaryHandLabel: paneBSeat.handLabel,
            primaryBpm: paneASeat.heartRateBpm,
            secondaryBpm: paneBSeat.heartRateBpm,
            boardCards: boardChips,
            cardsToComeLabel,
            neededOutsSummary:
              pokerSplit.headlineCallout || paneASeat.neededOutsSummary || paneBSeat.neededOutsSummary,
            chipLeaderLabel: pokerSplit.chipLeader?.label,
            potLabel: potText,
            networkLabel: 'CPC TV',
            forcePreemptProtected: true,
          },
          nowMs,
        );
      } else if (this.activeSplitScreen) {
        const needsSeatRetarget =
          isDistinctNonHumanRivalId(paneASeat.seatId) &&
          this.activeSplitScreen.primarySeatOrId !== paneASeat.seatId;
        const nextPrimarySeat = needsSeatRetarget
          ? paneASeat.seatId
          : this.activeSplitScreen.primarySeatOrId;
        this.activeSplitScreen = {
          ...this.activeSplitScreen,
          primarySeatOrId: nextPrimarySeat,
          primaryMascotId: paneASeat.mascotId ?? this.activeSplitScreen.primaryMascotId ?? null,
          headline: 'ALL-IN',
          subHeadline: 'HEAD-TO-HEAD SHOWDOWN',
          primaryName: paneASeat.name,
          secondaryName: paneBSeat.name,
          primaryCards: paneASeat.holeCards.map(formatCardChipCompact),
          secondaryCards: paneBSeat.holeCards.map(formatCardChipCompact),
          primaryWinPct: Math.round(paneASeat.winProbabilityPct),
          secondaryWinPct: Math.round(paneBSeat.winProbabilityPct),
          primaryStackLabel: `$${Math.round(paneASeat.committedChips).toLocaleString('en-US')} ALL-IN`,
          secondaryStackLabel: `$${Math.round(paneBSeat.committedChips).toLocaleString('en-US')} ALL-IN`,
          primaryHandLabel: paneASeat.handLabel,
          secondaryHandLabel: paneBSeat.handLabel,
          primaryBpm: paneASeat.heartRateBpm,
          secondaryBpm: paneBSeat.heartRateBpm,
          boardCards: boardChips,
          cardsToComeLabel,
          neededOutsSummary:
            pokerSplit.headlineCallout || paneASeat.neededOutsSummary || paneBSeat.neededOutsSummary,
          chipLeaderLabel: pokerSplit.chipLeader?.label,
          potLabel: potText,
          networkLabel: 'CPC TV',
        };
        if (needsSeatRetarget && this.camera.cutawayKind === 'split_screen_duel' && this.camera.shotRequest) {
          const updatedShot: BroadcastDirectorShotRequest = {
            ...this.camera.shotRequest,
            focusSeatOrId: paneASeat.seatId,
            blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
          };
          this.camera = {
            ...this.camera,
            focusSeatOrId: paneASeat.seatId,
            shotRequest: updatedShot,
          };
          return {
            accepted: true,
            reason: 'applied',
            tier: 2,
            cutawayKind: 'split_screen_duel',
            directorOwned: true,
            shotRequest: updatedShot,
            leanDeg: 0,
            cooldownRemainingMs: 0,
          };
        }
      }
      return null;
    }

    // 2. Plate 06: Old Maid Final-2 Match Point Split-Screen (zero-spoiler Spectator X-Ray!)
    const omFinal = telemetry.oldMaidFinalDraw;
    if (omFinal && omFinal.active) {
      this.pipFeed = null;
      this.dualMonitors = null;
      // [q34_01 & q36 P1] Evaluate `heroIsDonor` FIRST so even if `isSpectatorXRayLegal` is ever true
      // when Hero is the 2-card donor (`donorId === 'human'`), `isCpuVsCpu` stays strictly false and
      // Pane A maps to the rival drawer while Pane B maps to Hero (`YOU` NEVER stamps over Cleo/Gus)!
      const heroIsDonor = !isDistinctNonHumanRivalId(omFinal.donorId);
      const isCpuVsCpu =
        !omFinal.isHeroDrawing &&
        !heroIsDonor &&
        isDistinctNonHumanRivalId(omFinal.drawerId) &&
        omFinal.isSpectatorXRayLegal;
      const paneASeatId = heroIsDonor ? omFinal.drawerId : omFinal.donorId;
      const paneAMascot = heroIsDonor ? (omFinal.drawerMascot ?? null) : (omFinal.donorMascot ?? null);
      const paneAName = heroIsDonor ? omFinal.drawerName : omFinal.donorName;
      const paneAPairs = heroIsDonor ? omFinal.drawerPairsCount : omFinal.donorPairsCount;
      const paneABpm = heroIsDonor ? omFinal.drawerBpm : omFinal.donorBpm;
      const paneBName = heroIsDonor ? omFinal.donorName : omFinal.drawerName;
      const paneBPairs = heroIsDonor ? omFinal.donorPairsCount : omFinal.drawerPairsCount;
      const paneBBpm = heroIsDonor ? omFinal.donorBpm : omFinal.drawerBpm;
      const bluffLabel: string | undefined =
        typeof omFinal.bluffIndexPct === 'number' &&
        Number.isFinite(omFinal.bluffIndexPct) &&
        omFinal.bluffTier
          ? `BLUFF ${Math.round(omFinal.bluffIndexPct)}% (${omFinal.bluffTier})`
          : undefined;
      const primaryBluffLabel: string | undefined = heroIsDonor ? undefined : bluffLabel;
      const secondaryBluffLabel: string | undefined = heroIsDonor ? bluffLabel : undefined;
      const safeXRay =
        isCpuVsCpu && omFinal.spectatorXRayCards?.length
          ? omFinal.spectatorXRayCards.map(formatCardChipCompact)
          : undefined;
      if (!this.activeSplitScreen?.active) {
        return this.requestSplitScreenDuel(
          {
            gameId: 'old_maid',
            reason: 'old_maid_final_two',
            splitMode: isCpuVsCpu ? 'rival_vs_rival' : 'rival_vs_felt',
            focusSeatOrId: paneASeatId,
            primaryMascotId: paneAMascot,
            secondaryFocusSeatOrId: isCpuVsCpu ? omFinal.drawerId : undefined,
            secondaryMascotId: isCpuVsCpu ? (omFinal.drawerMascot ?? null) : null,
            activeRivalCount: opts?.activeRivalCount,
            priority: 'P0',
            durationMs: Math.max(2400, omFinal.sweatDwellMs || 2400),
            headline: 'FINAL DRAW',
            subHeadline: 'MATCH OR MAID!',
            primaryName: paneAName,
            secondaryName: paneBName,
            primaryStackLabel: `${paneAPairs} PAIRS`,
            secondaryStackLabel: `${paneBPairs} PAIRS`,
            primaryBpm: paneABpm,
            secondaryBpm: paneBBpm,
            primaryBluffIndexLabel: primaryBluffLabel,
            secondaryBluffIndexLabel: secondaryBluffLabel,
            neededOutsSummary: omFinal.hoverTellCommentary || omFinal.oddsLabel || undefined,
            networkLabel: 'OMTV',
            spectatorXRayCards: safeXRay,
            forcePreemptProtected: true,
          },
          nowMs,
        );
      } else if (this.activeSplitScreen) {
        // Live hover-tell / BPM / Bluff Index / zero-spoiler X-Ray refresh as finger glides between Card A & Card B!
        const needsSeatRetarget =
          isDistinctNonHumanRivalId(paneASeatId) &&
          this.activeSplitScreen.primarySeatOrId !== paneASeatId;
        this.activeSplitScreen = {
          ...this.activeSplitScreen,
          primarySeatOrId: needsSeatRetarget ? paneASeatId : this.activeSplitScreen.primarySeatOrId,
          primaryMascotId: paneAMascot ?? this.activeSplitScreen.primaryMascotId ?? null,
          headline: 'FINAL DRAW',
          subHeadline: 'MATCH OR MAID!',
          primaryName: paneAName,
          secondaryName: paneBName,
          primaryStackLabel: `${paneAPairs} PAIRS`,
          secondaryStackLabel: `${paneBPairs} PAIRS`,
          primaryBpm: paneABpm,
          secondaryBpm: paneBBpm,
          primaryBluffIndexLabel: primaryBluffLabel ?? null,
          secondaryBluffIndexLabel: secondaryBluffLabel ?? null,
          neededOutsSummary: omFinal.hoverTellCommentary || omFinal.oddsLabel || null,
          networkLabel: 'OMTV',
          spectatorXRayCards: safeXRay,
        };
        if (needsSeatRetarget && this.camera.cutawayKind === 'split_screen_duel' && this.camera.shotRequest) {
          const updatedShot: BroadcastDirectorShotRequest = {
            ...this.camera.shotRequest,
            focusSeatOrId: paneASeatId,
            blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
          };
          this.camera = {
            ...this.camera,
            focusSeatOrId: paneASeatId,
            shotRequest: updatedShot,
          };
          return {
            accepted: true,
            reason: 'applied',
            tier: 2,
            cutawayKind: 'split_screen_duel',
            directorOwned: true,
            shotRequest: updatedShot,
            leanDeg: 0,
            cooldownRemainingMs: 0,
          };
        }
      }
      return null;
    }

    // 3. Plates 07–09: Go Fish Live PiP Reaction Cam & Dual Straight-On Rival TV Monitors
    const gfMon = telemetry.goFishMonitor;
    if (gfMon && gfMon.active) {
      // [Auditor `BUG-S4-C5-23` P0 — `gp02_gofish_beat_t1800ms.png`]: Always sync live `rv.handCount` & `rv.booksCompleted`
      // on EVERY Go Fish tick (both `dual_target_select` AND `tight_pip_ask`!) into `lastSeatTelemetryById` AND
      // cached `lastGoFishInteractiveMonitors` so recovered Turn-2 Dual Monitors NEVER show stale `5 CARDS` after a hit!
      // [Stage 7 `[S7-EXEC-03]` / `BUG-BC-25` — `S7_04_gofish_rocco_p390.png`]: Keep Portrait Go Fish 2-Up/3-Up stat
      // lines compact (`5c · 0B` on narrow `<= 420px` phones or 3-Up; `5c · 0 books` on wide Portrait; full words on
      // Desktop vertical stack) so `ROCCO`/`SHELLDON`/`GLIMMER`/`HECTOR` NEVER clip `'S'` off `BOOKS` at the gold frame!
      const formatGfStatLine = (cards: number, books: number): string => {
        const c = Math.max(0, Math.round(cards));
        const b = Math.max(0, Math.round(books));
        const tcSnap = this.tableCam.getSnapshot();
        if (tcSnap.orientation === 'portrait') {
          const vpW = tcSnap.viewportWidth || 448;
          if (vpW <= 420 || gfMon.rivals.length >= 3) {
            return `${c}c · ${b}B`;
          }
          return `${c}c · ${b} ${b === 1 ? 'book' : 'books'}`;
        }
        return `${c} ${c === 1 ? 'CARD' : 'CARDS'} · ${b} ${b === 1 ? 'BOOK' : 'BOOKS'}`;
      };
      for (const rv of gfMon.rivals) {
        if (!isDistinctNonHumanRivalId(rv.seatId)) continue;
        const sk = rv.seatId.trim().toLowerCase();
        const prev = this.lastSeatTelemetryById[sk];
        this.lastSeatTelemetryById[sk] = {
          ...(prev ?? { bluffIndexPct: null }),
          mascotId: rv.mascotId,
          name: rv.name,
          heartRateBpm: typeof rv.heartRateBpm === 'number' ? Math.round(rv.heartRateBpm) : (prev?.heartRateBpm ?? null),
          handCount: typeof rv.handCount === 'number' && Number.isFinite(rv.handCount) ? Math.max(0, Math.round(rv.handCount)) : prev?.handCount ?? null,
          score: typeof rv.booksCompleted === 'number' && Number.isFinite(rv.booksCompleted) ? Math.max(0, Math.round(rv.booksCompleted)) : prev?.score ?? null,
        };
      }
      if (this.lastGoFishInteractiveMonitors) {
        this.lastGoFishInteractiveMonitors = {
          ...this.lastGoFishInteractiveMonitors,
          feeds: this.lastGoFishInteractiveMonitors.feeds.map((f) => {
            const rv = gfMon.rivals.find((r) => r.seatId.trim().toLowerCase() === f.seatId.trim().toLowerCase());
            if (!rv) return f;
            return {
              ...f,
              statLine: formatGfStatLine(rv.handCount, rv.booksCompleted),
              isTargetable: rv.handCount > 0,
            };
          }),
        };
      }
      const gfAwaitingHumanReplyFlag = Boolean(
        (gfMon as unknown as { awaitingHumanReply?: boolean }).awaitingHumanReply,
      );
      if (gfAwaitingHumanReplyFlag) {
        this.isGoFishAwaitingHumanReply = true;
        this.goFishBonusReturnAtMs = 0;
      }
      // [Stage 7.5 Emergency P0 `BUG-S75-GF-02` — Gameplay `gf_t2_pre.png`]:
      // On Turn 2+ when Hero is ready to pick a target (`opts?.isHumanTurn === true && !gfAwaitingHumanReplyFlag`)
      // and >=2 rivals hold cards, NEVER stay stranded on a stale CPU `tight_pip_ask` + `WATCHING` PiP or `idle`
      // (`mons: []`) — immediately clear PiP and restore interactive 2-Up/3-Up `[ASK ...]` monitors!
      const gfTargetableRivalCount = gfMon.rivals.filter((r) => r.handCount > 0).length;
      const staleCpuBeatOnHeroTurn = Boolean(
        gfMon.mode === 'tight_pip_ask' &&
          opts?.isHumanTurn === true &&
          !gfAwaitingHumanReplyFlag &&
          gfTargetableRivalCount >= 2 &&
          Boolean(gfMon.activeAskBeat?.askerId) &&
          isDistinctNonHumanRivalId(gfMon.activeAskBeat?.askerId),
      );
      const idleHeroMultiRivalGoFish = Boolean(
        gfMon.mode === 'idle' &&
          opts?.isHumanTurn === true &&
          !gfAwaitingHumanReplyFlag &&
          gfTargetableRivalCount >= 2,
      );
      if (
        (gfMon.mode === 'dual_target_select' || staleCpuBeatOnHeroTurn || idleHeroMultiRivalGoFish) &&
        gfMon.rivals.length >= 2 &&
        !gfAwaitingHumanReplyFlag
      ) {
        this.pipFeed = null;
        this.lastGoFishPipFocusKey = '';
        const firstTargetableIdx = gfMon.rivals.findIndex((r) => r.handCount > 0);
        const explicitSelected = opts?.selectedTargetSeatId?.trim() || null;
        const explicitSelectedLow = explicitSelected?.toLowerCase() ?? null;
        const preservedSelected =
          !explicitSelected
            ? this.dualMonitors?.feeds.find((f) => f.isSelected && f.isTargetable)?.seatId ??
              this.lastGoFishInteractiveMonitors?.feeds.find((f) => f.isSelected && f.isTargetable)?.seatId ??
              null
            : null;
        const preservedSelectedLow = preservedSelected?.trim().toLowerCase() ?? null;
        const explicitMatch = explicitSelectedLow
          ? gfMon.rivals.find((r) => r.seatId.trim().toLowerCase() === explicitSelectedLow && r.handCount > 0)?.seatId ?? null
          : null;
        const preservedMatch = preservedSelectedLow
          ? gfMon.rivals.find((r) => r.seatId.trim().toLowerCase() === preservedSelectedLow && r.handCount > 0)?.seatId ?? null
          : null;
        const activeTargetSeatId =
          explicitMatch ??
          preservedMatch ??
          (firstTargetableIdx >= 0 ? gfMon.rivals[firstTargetableIdx].seatId : null);
        const formatRankPluralUpper = (rank: number): string => {
          if (rank === 14 || rank === 1) return 'ACES';
          if (rank === 13) return 'KINGS';
          if (rank === 12) return 'QUEENS';
          if (rank === 11) return 'JACKS';
          return `${rank}s`;
        };
        const wasGfDualActive = Boolean(
          this.dualMonitors?.active && this.dualMonitors.mode === 'interactive_target',
        );
        const mountedGfDual = this.setDualMonitorFeeds({
          gameId: 'go_fish',
          mode: 'interactive_target',
          promptTitle: gfMon.askBannerText || 'CHOOSE YOUR TARGET',
          promptSubtitle: 'GO FISH CHAMPIONSHIP',
          networkLabel: 'GFTV',
          tickerText: gfMon.espnCommentaryTicker || telemetry.espnTickerLine,
          feeds: gfMon.rivals.map((rv) => ({
            seatId: rv.seatId,
            mascotId: rv.mascotId,
            name: rv.name,
            subtitle: rv.title,
            statLine: formatGfStatLine(rv.handCount, rv.booksCompleted),
            memoryClue:
              rv.lastSoughtRank !== undefined
                ? `LAST SOUGHT: ${formatRankPluralUpper(rv.lastSoughtRank)} · ${rv.suspicionMeter}`
                : `METER: ${rv.suspicionMeter}`,
            askButtonLabel: `ASK ${rv.name.toUpperCase()}`,
            isTargetable: rv.handCount > 0,
            isSelected: rv.handCount > 0 && rv.seatId === activeTargetSeatId,
          })),
        });
        if (mountedGfDual) {
          this.goFishBonusReturnAtMs = 0;
          this.isGoFishAwaitingHumanReply = false;
          this.lastGoFishTwoBeatState = null;
          this.lastGoFishInteractiveMonitors = {
            ...mountedGfDual,
            feeds: mountedGfDual.feeds.map((f) => ({ ...f })),
          };
          // [Auditor `BUG-S4-C3-17` + `[BUG-S6-C1-01]` Go Fish Turn-0 Guarantee]: Whenever Go Fish freshly mounts
          // `dual_target_select` (`!wasGfDualActive`) OR main pass isn't on `overhead_felt_action`, ALWAYS emit
          // Steep Overhead Felt (`overhead_felt_action`) so `TableStage` immediately exits `classic_seated`/`eyes_over_cards`!
          if (!this.activeSplitScreen?.active && (!wasGfDualActive || this.camera.cutawayKind !== 'overhead_felt_action')) {
            const gfOverheadShot: BroadcastDirectorShotRequest = {
              preset: 'overhead_felt_action',
              yawOffsetRad: 0,
              cameraLanguage: 'tv_control_room_cut',
              steepTableOnlyOverhead: true,
              shallowDofBokeh: false,
              bokehStrength01: 0,
              blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
              holdMs: 0,
            };
            this.camera = {
              ...this.camera,
              tier: 1,
              cutawayKind: 'overhead_felt_action',
              directorOwned: true,
              focusSeatOrId: null,
              leanDeg: 0,
              activeUntilMs: 0,
              shotRequest: gfOverheadShot,
            };
            return {
              accepted: true,
              reason: 'applied',
              tier: 1,
              cutawayKind: 'overhead_felt_action',
              directorOwned: true,
              shotRequest: gfOverheadShot,
              leanDeg: 0,
              cooldownRemainingMs: 0,
            };
          }
        }
      } else if (gfMon.mode === 'tight_pip_ask') {
        // [Stage 6 Law 2 — PRODUCER'S EXACT GO FISH 2-BEAT CAMERA (ZERO BOUNCE-BACK!)]:
        // 1) CPU asks YOU -> Lock straight-on `0°` `iso_actor_0deg` on Asking CPU (`askerId`) and HOLD completely STILL
        //    through Hero's `[Hand Over Two 7s]` / `[Say "Go Fish!"]` reply (`0` extra cuts!).
        // 2) CPU A asks CPU B -> Beat 1 (`ask`/`pending`): lock straight-on `0°` on CPU A (`askerId`).
        //    Beat 2 (`reply_hit`/`reply_miss`/`pond_draw` or `gave_cards`/`go_fish`): EXACTLY ONE single clean cut
        //    to straight-on `0°` on CPU B (`targetId`) and HOLD through card transfer or `GO FISH!` draw —
        //    ZERO bounce-back to CPU A, ZERO diagonal split, ZERO cluttered side PiP!
        const askBeat = gfMon.activeAskBeat;
        const gfExchange =
          (incomingStmt as unknown as {
            goFishExchange?: {
              beat?: 'ask' | 'reply_hit' | 'reply_miss' | 'pond_draw';
              askerSeatId?: string;
              targetSeatId?: string;
              askedRank?: number;
              transferredCards?: readonly { rank?: number | string; suit?: string }[];
              wentFishing?: boolean;
              isAskingHuman?: boolean;
            } | null;
          })?.goFishExchange ?? null;
        const rawAskerId = (gfExchange?.askerSeatId || askBeat?.askerId || gfMon.askerId || '').trim();
        const rawTargetId = (gfExchange?.targetSeatId || askBeat?.targetId || gfMon.targetId || '').trim();
        const askerIsCpu = isDistinctNonHumanRivalId(rawAskerId);
        const targetIsCpu = isDistinctNonHumanRivalId(rawTargetId);
        const isCpuVsCpuAsk = Boolean(
          askerIsCpu && targetIsCpu && rawAskerId.toLowerCase() !== rawTargetId.toLowerCase(),
        );
        const isCpuAskingHero = Boolean(
          gfAwaitingHumanReplyFlag ||
            (askerIsCpu &&
              (rawTargetId.toLowerCase() === 'human' || Boolean(gfExchange?.isAskingHuman))),
        );
        const isBeat2Miss = Boolean(
          gfExchange
            ? gfExchange.beat === 'reply_miss'
            : askBeat?.outcome === 'go_fish',
        );
        const isBeat2Hit = Boolean(
          gfExchange
            ? gfExchange.beat === 'reply_hit'
            : askBeat?.outcome === 'gave_cards',
        );
        const isBeat2Reply = Boolean(
          isBeat2Miss || isBeat2Hit || gfExchange?.beat === 'pond_draw',
        );
        const rankNum = gfExchange?.askedRank ?? askBeat?.rank ?? gfMon.soughtRank ?? null;
        const formatRankPluralGf = (r: number | null): string => {
          if (r === 14 || r === 1) return 'Aces';
          if (r === 13) return 'Kings';
          if (r === 12) return 'Queens';
          if (r === 11) return 'Jacks';
          return r ? `${r}s` : 'cards';
        };
        const formatCountWordGf = (n: number): string => {
          if (n === 1) return 'one';
          if (n === 2) return 'two';
          if (n === 3) return 'three';
          return String(Math.max(1, n));
        };
        if (askBeat && !incomingStmt) {
          const rankTxt = formatRankPluralGf(rankNum);
          const cnt = Math.max(1, gfExchange?.transferredCards?.length || askBeat.count || 1);
          const isResponse = askBeat.outcome === 'go_fish' || askBeat.outcome === 'gave_cards';
          const askTargetDisplay = isCpuAskingHero ? 'YOU' : askBeat.targetName;
          const askLine = isCpuAskingHero
            ? `${askBeat.askerName}: "Do you have any ${rankTxt}?"`
            : `${askTargetDisplay}, do you have any ${rankTxt}?`;
          const respText =
            askBeat.outcome === 'go_fish'
              ? `${askTargetDisplay}: "Go Fish!"`
              : askBeat.outcome === 'gave_cards'
                ? `${askTargetDisplay}: "Here's ${formatCountWordGf(cnt)} ${rankTxt}!"`
                : null;
          this.setActionStatement(
            {
              seq: 70000 + askBeat.seq * 2 + (isResponse ? 1 : 0),
              gameId: 'go_fish',
              actorSeatId: askBeat.askerId,
              actorName: askBeat.askerName,
              targetSeatId: askBeat.targetId,
              targetName: askTargetDisplay,
              headline: respText ?? askLine,
              text: respText ?? askLine,
              responseHeadline: respText,
              responseText: respText,
              outcomeKind: isResponse ? 'response' : 'ask',
              phase: isResponse ? 'response' : 'action',
              tone: askBeat.outcome === 'gave_cards' ? 'emerald' : askBeat.outcome === 'go_fish' ? 'cobalt' : 'gold',
              durationMs: Math.max(2400, askBeat.dwellMs || 2400),
            },
            nowMs,
          );
        }
        this.dualMonitors = null;
        this.activeSplitScreen = null;
        // [Auditor `BUG-S6-BASE-01`]: Track `isGoFishAwaitingHumanReply` and cancel `goFishBonusReturnAtMs` immediately
        // whenever ANY CPU ask (`CPU -> Hero` or `CPU A -> CPU B`) is live so Dual Monitors NEVER stomp Gus's question!
        this.isGoFishAwaitingHumanReply = Boolean(isCpuAskingHero && !isBeat2Reply);
        if (isCpuAskingHero || isCpuVsCpuAsk) {
          this.goFishBonusReturnAtMs = 0;
        } else if (
          askBeat?.outcome === 'gave_cards' &&
          opts?.isHumanTurn === true &&
          askBeat.seq !== this.lastGoFishBonusReturnSeq
        ) {
          this.lastGoFishBonusReturnSeq = askBeat.seq;
          this.goFishBonusReturnAtMs = nowMs + 2650;
        } else if (askBeat?.outcome !== 'gave_cards' || !opts?.isHumanTurn) {
          this.goFishBonusReturnAtMs = 0;
        }
        const inferGfCompass = (seatId: string): BroadcastSeatCompass => {
          const idx = gfMon.rivals.findIndex((r) => r.seatId === seatId);
          return gfMon.rivals.length === 2
            ? idx === 0
              ? 'west'
              : 'east'
            : idx === 0
              ? 'west'
              : idx === 2
                ? 'east'
                : 'north';
        };
        // Case 1: Hero asked CPU and got told `"GO FISH!"` -> single clean cut to Overhead Felt + Target PiP so Hero taps Ocean!
        const isHeroTapPondGoFish =
          (askBeat?.outcome === 'go_fish' || gfExchange?.beat === 'reply_miss' || gfExchange?.beat === 'pond_draw') &&
          !askerIsCpu &&
          targetIsCpu;
        if (isHeroTapPondGoFish && rawTargetId) {
          const targetRival = gfMon.rivals.find((r) => r.seatId === rawTargetId);
          if (targetRival) {
            const pondFocusKey = `pond|${askBeat?.seq ?? incomingStmt?.seq ?? ''}|${rawTargetId}`;
            let pondDecision: BroadcastCameraDecision | null = null;
            if (
              pondFocusKey !== this.lastGoFishPipFocusKey ||
              this.camera.cutawayKind !== 'overhead_felt_action'
            ) {
              this.lastGoFishPipFocusKey = pondFocusKey;
              pondDecision = this.requestControlRoomBeat(
                {
                  kind: 'overhead_felt',
                  gameId: 'go_fish',
                  actorSeatId: rawTargetId,
                  actorMascotId: targetRival.mascotId,
                  reactionSeatId: rawTargetId,
                  reactionMascotId: targetRival.mascotId,
                  reactionName: targetRival.name,
                  reactionStatusLabel: 'GO FISH!',
                  reactionHeartRateBpm: targetRival.heartRateBpm,
                  isHeroDecision: true,
                  activeRivalCount: opts?.activeRivalCount ?? gfMon.rivals.length,
                  forcePreemptProtected: true,
                },
                nowMs,
              );
            }
            this.setPipReactionFeed(
              {
                seatId: rawTargetId,
                mascotId: targetRival.mascotId,
                name: targetRival.name,
                statusLabel: 'GO FISH!',
                mainSeatId: 'felt_overhead',
                mainMascotId: null,
                heartRateBpm: targetRival.heartRateBpm,
                askBanner:
                  gfMon.askBannerText && gfMon.askerName
                    ? {
                        askerName: gfMon.askerName,
                        questionText: gfMon.askBannerText,
                        subline: gfMon.espnCommentaryTicker || null,
                        outcomeLabel: 'GO FISH!',
                        outcomeTone: 'miss',
                      }
                    : null,
              },
              {
                mainSeatId: 'felt_overhead',
                mainMascotId: null,
                activeRivalCount: opts?.activeRivalCount ?? gfMon.rivals.length,
              },
            );
            return pondDecision;
          }
        }
        // Case 2: CPU asks YOU OR CPU A asks CPU B -> Exact 2-Beat Straight-On `0°` Focus (ZERO bounce-back, ZERO side PiP clutter!)
        const exchangeSeq = askBeat?.seq ?? incomingStmt?.seq ?? 0;
        let mainFocusSeatId: string | null = null;
        let nextPhase: 'asker' | 'target' = 'asker';
        if (isCpuAskingHero) {
          // Lock 100% STILL on Asking CPU through both ask AND Hero's reply!
          mainFocusSeatId = rawAskerId;
          nextPhase = 'asker';
        } else if (isCpuVsCpuAsk) {
          // Producer's Exact Go Fish Flow (ZERO Confusing Back-and-Forth Camera Flipping!):
          // - Beat 1 (`ask`/`pending`): Lock `0°` on Asker (`"Camille, do you have any 8s?"`).
          // - Beat 2 MISS (`reply_miss` / `"Go Fish!"`): ONE clean cut to Target (`Camille`) -> `"Go Fish."` -> moves on!
          // - Beat 2 HIT (`reply_hit` / card passed over): STAY LOCKED on Asker (`Gus`) while the card flies over —
          //   ZERO flip to Camille and right back to Gus on the bonus turn!
          const alreadyLockedOnTarget =
            this.lastGoFishTwoBeatState !== null &&
            this.lastGoFishTwoBeatState.phase === 'target' &&
            this.lastGoFishTwoBeatState.askerId.toLowerCase() === rawAskerId.toLowerCase() &&
            this.lastGoFishTwoBeatState.targetId.toLowerCase() === rawTargetId.toLowerCase() &&
            (this.lastGoFishTwoBeatState.seq === exchangeSeq ||
              (!isBeat2Reply && exchangeSeq <= this.lastGoFishTwoBeatState.seq));
          if (isBeat2Miss || (alreadyLockedOnTarget && !isBeat2Hit)) {
            mainFocusSeatId = rawTargetId;
            nextPhase = 'target';
          } else {
            mainFocusSeatId = rawAskerId;
            nextPhase = 'asker';
          }
        } else if (targetIsCpu) {
          mainFocusSeatId = rawTargetId;
          nextPhase = 'target';
        } else {
          mainFocusSeatId = gfMon.rivals[0]?.seatId ?? null;
          nextPhase = 'asker';
        }
        // Keep full-frame straight-on `0°` character clean during CPU-vs-CPU 2-Beat, unanswered Human Reply, AND Beat-2
        // replies (`YOU: "GO FISH!"` — killing `s6_02c`/`s6_01d_2` 1-beat flash Hank/Cleo PiP!). Preserve Plate `07`
        // watcher PiP when explicitly requested with `isWatchingPip` + `askBannerText` outside those!
        const watcherPlate07 = !isCpuVsCpuAsk && !gfAwaitingHumanReplyFlag && !isBeat2Reply && gfMon.askBannerText
          ? gfMon.rivals.find((r) => r.isWatchingPip && r.seatId !== mainFocusSeatId)
          : undefined;
        if (watcherPlate07 && mainFocusSeatId) {
          const mainRival07 = gfMon.rivals.find((r) => r.seatId === mainFocusSeatId);
          this.setPipReactionFeed(
            {
              seatId: watcherPlate07.seatId,
              mascotId: watcherPlate07.mascotId,
              name: watcherPlate07.name,
              statusLabel: `WATCHING · ${watcherPlate07.handCount}c`,
              mainSeatId: mainFocusSeatId,
              mainMascotId: mainRival07?.mascotId ?? null,
              heartRateBpm: watcherPlate07.heartRateBpm,
              askBanner: gfMon.askerName
                ? {
                    askerName: gfMon.askerName,
                    questionText: gfMon.askBannerText!,
                    subline: gfMon.espnCommentaryTicker || null,
                    outcomeLabel: null,
                    outcomeTone: 'pending',
                  }
                : null,
            },
            {
              mainSeatId: mainFocusSeatId,
              mainMascotId: mainRival07?.mascotId ?? null,
              activeRivalCount: opts?.activeRivalCount ?? gfMon.rivals.length,
            },
          );
        } else {
          this.pipFeed = null;
        }
        if (mainFocusSeatId && isDistinctNonHumanRivalId(mainFocusSeatId)) {
          const askFocusKey = `gf2b|${nextPhase}|${mainFocusSeatId}`;
          const prevSeatLower = String(this.camera.focusSeatOrId ?? '').trim().toLowerCase();
          const alreadyFramedOnTarget =
            this.camera.directorOwned &&
            this.camera.cutawayKind === 'iso_actor_0deg' &&
            prevSeatLower === mainFocusSeatId.trim().toLowerCase();
          if (isCpuVsCpuAsk) {
            const seatChanged =
              !this.lastGoFishTwoBeatState ||
              this.lastGoFishTwoBeatState.seatId.toLowerCase() !== mainFocusSeatId.toLowerCase();
            if (seatChanged && nextPhase === 'target') {
              this.goFishTwoBeatTransitions += 1;
            }
            this.lastGoFishTwoBeatState = {
              seq: exchangeSeq,
              askerId: rawAskerId,
              targetId: rawTargetId,
              phase: nextPhase,
              seatId: mainFocusSeatId,
            };
          }
          // [Auditor `[BUG-S6-C1-02]`]: While awaiting Hero's Go Fish reply (`isGoFishAwaitingHumanReply`), lock
          // straight-on `0°` focus INDEFINITELY (`holdMs: 0`, `activeUntilMs: 0`) so `TableStage` NEVER expires Gus/Cleo
          // back to wide angled legs/chair at `t=+3.2s` before Hero taps `[Hand Over]` / `[Say "Go Fish!"]`!
          const gfHoldMs = this.isGoFishAwaitingHumanReply ? 0 : Math.max(2600, gfMon.cpuAskDwellMs || 2600);
          if (alreadyFramedOnTarget) {
            this.camera = {
              ...this.camera,
              activeUntilMs: gfHoldMs === 0 ? 0 : Math.max(this.camera.activeUntilMs, nowMs + gfHoldMs),
              shotRequest: this.camera.shotRequest ? { ...this.camera.shotRequest, holdMs: gfHoldMs } : null,
            };
          }
          if (!alreadyFramedOnTarget || askFocusKey !== this.lastGoFishPipFocusKey) {
            this.lastGoFishPipFocusKey = askFocusKey;
            if (!alreadyFramedOnTarget) {
              const gfFocusDec = this.requestRivalBroadcastFocus(
                {
                  gameId: 'go_fish',
                  focusSeatOrId: mainFocusSeatId,
                  seatCompass: inferGfCompass(mainFocusSeatId),
                  isDramatic: true,
                  forcePreemptProtected: true,
                  holdMs: gfHoldMs === 0 ? 12_000 : gfHoldMs,
                },
                nowMs,
              );
              if (gfHoldMs === 0 && gfFocusDec.accepted && gfFocusDec.shotRequest) {
                gfFocusDec.shotRequest = { ...gfFocusDec.shotRequest, holdMs: 0 };
                this.camera = {
                  ...this.camera,
                  activeUntilMs: 0,
                  shotRequest: { ...gfFocusDec.shotRequest },
                };
              }
              return gfFocusDec;
            }
          }
        }
        return null;
      } else {
        this.pipFeed = null;
        this.dualMonitors = null;
        this.lastGoFishPipFocusKey = '';
      }
    } else {
      // [Stage 4] Preserve active 2-Up/3-Up `'studio_strip'` monitors across non-Go-Fish 3P/4P games while clearing
      // Go Fish `'interactive_target'` monitors outside Go Fish!
      if (this.dualMonitors?.mode === 'interactive_target') {
        this.dualMonitors = null;
      }
      this.lastGoFishPipFocusKey = '';
      this.isGoFishAwaitingHumanReply = false;
      this.lastGoFishTwoBeatState = null;
      if (!telemetry.recommendedCameraBeat) {
        this.pipFeed = null;
      }
    }

    // 3b. [Stage 5 #7 Calm Clockwise Active-Play vs Dramatic Spectate/Showdown]:
    // While Hero is actively playing (`heroParticipationState === 'active'`), BAN frantic mid-turn diagonal splits
    // and auto-promoted routine clashes (War regular flips, Poker routine raises, Gin discards, Go Fish asks) —
    // keep the table calm & clockwise! Unleash full Diagonal Splits & 3-Pane Triptychs when Hero is SPECTATING
    // (`spectating_folded` / `spectating_allin` / `spectating_cleared`) OR on true physical duel exceptions
    // (War Tie Clash, Blackjack Dealer Reveal after Hero stands, Called All-In Runout, Old Maid Final-2)!
    const stmtGameForDiag = incomingStmt?.gameId ?? opts?.gameId;
    const stmtHeadlineText = String(incomingStmt?.headline ?? incomingStmt?.text ?? '').trim();
    const isPhysicalDuelExceptionStmt = Boolean(
      (stmtGameForDiag === 'classic_war' && /\b(war\b|tie\b|4th\s+card|fourth\s+card)/i.test(stmtHeadlineText)) ||
        (stmtGameForDiag === 'blackjack' && !opts?.isHumanTurn && /\bdealer\b/i.test(stmtHeadlineText)) ||
        (stmtGameForDiag === 'old_maid' && Boolean(telemetry.oldMaidFinalDraw?.active)) ||
        Boolean(telemetry.pokerAllInSplit?.active),
    );
    // [Auditor P0 `[BUG-S5-C1-05]`]: STRICT calm active-play default! NEVER allow mid-hand `diagonal_vs_slash`
    // when Hero is active (`!isHeroSpectatingNow`) unless it is a true physical duel exception (War tie/4th card,
    // Blackjack Dealer reveal after Hero stands, Old Maid Final-2, or Poker Called All-In runout)!
    const allowDiagonalSplitFromStmt = Boolean(
      incomingStmt &&
        incomingStmt.triggerDiagonalSplit &&
        (isHeroSpectatingNow || isPhysicalDuelExceptionStmt),
    );
    const isAutoPromoted2PClimax = Boolean(
      isHeroSpectatingNow &&
        incomingStmt &&
        !incomingStmt.triggerDiagonalSplit &&
        incomingStmt.seq !== this.lastDiagonalTriggerSeq &&
        this.getSplitScreenCooldownRemainingMs(nowMs) === 0 &&
        ((stmtGameForDiag === 'classic_war' &&
          (incomingStmt.outcomeKind === 'special' ||
            /\b(war\b|tie\b|streak)/i.test(stmtHeadlineText))) ||
          (stmtGameForDiag === 'gin_rummy' &&
            (incomingStmt.outcomeKind === 'special' ||
              /\b(knocks?|gin!|undercut)/i.test(stmtHeadlineText)))),
    );
    if (
      incomingStmt &&
      (allowDiagonalSplitFromStmt || isAutoPromoted2PClimax) &&
      incomingStmt.seq !== this.lastDiagonalTriggerSeq &&
      !opts?.manualFocusSeat &&
      !this.showdown?.active
    ) {
      const stmtActor = isDistinctNonHumanRivalId(incomingStmt.actorSeatId)
        ? incomingStmt.actorSeatId.trim()
        : null;
      const stmtTarget = isDistinctNonHumanRivalId(incomingStmt.targetSeatId)
        ? String(incomingStmt.targetSeatId ?? '').trim()
        : null;
      const hasTwoRivals = Boolean(
        stmtActor && stmtTarget && stmtActor.toLowerCase() !== stmtTarget.toLowerCase(),
      );
      const primaryFocus = stmtActor ?? stmtTarget ?? this.lastActiveContenderSeatId;
      const gId = incomingStmt.gameId ?? opts?.gameId;
      // [Lead `02b_bj4p_dealer_reveal_live_p448.png` + `BUG-S4-C4-14` + Auditor `BUG-S4-C5-19` P0 Lock]:
      // In Blackjack, NEVER let a non-dealer tablemate (`tablemate-1` = Cleo), a premature Hero bust/hit/double,
      // OR ANY statement arriving while Hero's live decision turn (`isHumanTurn === true`: Hit/Stand/Double/Surrender)
      // is active fire `blackjack_dealer_reveal` diagonal split!
      const isNonDealerBjStatement =
        gId === 'blackjack' &&
        (opts?.isHumanTurn === true ||
          ((incomingStmt.actorSeatId === 'human' ||
            Boolean(primaryFocus && !/^(dealer|north)$/i.test(primaryFocus.trim()))) &&
            !/\bdealer\b/i.test(String(incomingStmt.headline || incomingStmt.text || ''))));
      // [Stage 7 `BUG-BC-11` — Auditor `[BUG-S7-WAR-01]` `r1_17_war_2p.png`]:
      // Classic War 2P ALREADY frames Gus + both live War cards straight-on at `0°` — NEVER hijack `"WAR ON KINGS!"`
      // into a diagonal slash split-screen that stamps a white slash bar, `[VS LIVE DUEL]` over Gus's deck, & a second crest!
      if (primaryFocus && isDistinctNonHumanRivalId(primaryFocus) && !isNonDealerBjStatement && gId !== 'classic_war') {
        this.lastDiagonalTriggerSeq = incomingStmt.seq;
        const primaryComesFromTarget = !stmtActor && Boolean(stmtTarget && primaryFocus === stmtTarget);
        const primaryMeta = this.resolveContenderTelemetryMeta(
          primaryFocus,
          primaryComesFromTarget ? incomingStmt.targetMascotId : incomingStmt.actorMascotId,
        );
        const secondaryMeta = hasTwoRivals
          ? this.resolveContenderTelemetryMeta(stmtTarget!, incomingStmt.targetMascotId)
          : null;
        const inferredReason: SplitScreenDuelReason =
          gId === 'blackjack'
            ? 'blackjack_dealer_reveal'
            : gId === 'hearts'
              ? 'hearts_qspade_faceoff'
              : gId === 'crazy_eights'
                ? 'crazy_wild8_reversal'
                : gId === 'gin_rummy'
                  ? 'gin_knock_duel'
                  : gId === 'old_maid'
                    ? 'old_maid_pass_panic'
                    : gId === 'go_fish'
                      ? hasTwoRivals
                        ? 'rival_vs_rival_ask'
                        : 'go_fish_1v1_steal'
                      : hasTwoRivals
                        ? 'poker_reraise_clash'
                        : 'poker_raise_faceoff';
        const resolvedPrimaryName = primaryComesFromTarget
          ? incomingStmt.targetName || primaryMeta.name
          : stmtActor
            ? incomingStmt.actorName || primaryMeta.name
            : primaryMeta.name;
        // [C7 Broadcast Craft Leap — Live Auto-Wired 3-Pane WebGL2 TV Triptych]:
        // Whenever two distinct rivals collide head-to-head on a P0 multi-rival climax in `WSOP` or `Showtime`,
        // promote cleanly to Graphics #1's 0.0px-locked 3-Pane TV Triptych (Top-Left Rival A 0° | Top-Right Rival B 0° |
        // Bottom Full-Width Overhead Felt) framed by BroadcastChrome's forged-gold T-bar!
        const shouldPromoteToLiveTriptych = Boolean(
          hasTwoRivals &&
            stmtActor &&
            stmtTarget &&
            (this.activeTelevisedStyle === 'championship_wsop' || this.activeTelevisedStyle === 'studio_showtime') &&
            (inferredReason === 'poker_reraise_clash' ||
              inferredReason === 'hearts_qspade_faceoff' ||
              inferredReason === 'crazy_wild8_reversal'),
        );
        if (shouldPromoteToLiveTriptych && stmtActor && stmtTarget) {
          return this.requestTriptychShowdown(
            {
              gameId: gId,
              reason: inferredReason,
              triptychSeatIds: [stmtActor, stmtTarget],
              primaryMascotId:
                primaryMeta.mascotId ??
                (primaryComesFromTarget ? incomingStmt.targetMascotId : incomingStmt.actorMascotId) ??
                null,
              secondaryMascotId: secondaryMeta?.mascotId ?? incomingStmt.targetMascotId ?? null,
              primaryName: resolvedPrimaryName,
              secondaryName: incomingStmt.targetName || secondaryMeta?.name || stmtTarget,
              primaryBpm: primaryMeta.heartRateBpm ?? undefined,
              secondaryBpm: secondaryMeta?.heartRateBpm ?? undefined,
              headline: incomingStmt.headline,
              subHeadline: incomingStmt.responseHeadline ?? undefined,
              activeRivalCount: opts?.activeRivalCount ?? this.lastKnownActiveRivalCount,
              priority: 'P0',
              durationMs: Math.max(2400, incomingStmt.durationMs || 2400),
              forcePreemptProtected: true,
            },
            nowMs,
          );
        }
        return this.requestDiagonalSplit(
          {
            gameId: gId,
            reason: inferredReason,
            splitMode: hasTwoRivals ? 'rival_vs_rival' : 'rival_vs_felt',
            focusSeatOrId: primaryFocus,
            primaryMascotId:
              primaryMeta.mascotId ??
              (primaryComesFromTarget ? incomingStmt.targetMascotId : incomingStmt.actorMascotId) ??
              null,
            secondaryFocusSeatOrId: hasTwoRivals ? stmtTarget! : undefined,
            secondaryMascotId: hasTwoRivals ? (secondaryMeta?.mascotId ?? incomingStmt.targetMascotId ?? null) : null,
            primaryName: resolvedPrimaryName,
            secondaryName: hasTwoRivals ? (incomingStmt.targetName || secondaryMeta?.name || stmtTarget!) : 'YOUR HAND',
            primaryBpm: primaryMeta.heartRateBpm ?? undefined,
            secondaryBpm: secondaryMeta?.heartRateBpm ?? undefined,
            headline: incomingStmt.headline,
            subHeadline: incomingStmt.responseHeadline ?? undefined,
            activeRivalCount: opts?.activeRivalCount ?? this.lastKnownActiveRivalCount,
            priority: 'P0',
            durationMs: Math.max(isAutoPromoted2PClimax ? 1950 : 2200, incomingStmt.durationMs || 2200),
            forcePreemptProtected: true,
          },
          nowMs,
        );
      }
    }

    // 4. Phase-2 4-Beat Straight-On `0°` Multi-Camera Control Room (`recommendedCameraBeat` across ALL 8 games):
    // Respect player manual seat cue overrides (`manualFocusSeat`) AND Old Maid Hero donor-pluck flow
    // (owned by Section 9 `eyes_over_cards` with manual-cue guard — `[BUG-032]` Test 13!).
    const recBeat = telemetry.recommendedCameraBeat;
    const isOldMaidOpeningPairsPhase = Boolean(
      opts?.gameId === 'old_maid' && /pair|initial|opening|deal/i.test(String(opts?.phase ?? '')),
    );
    const isOldMaidHeroDonorBeat =
      recBeat?.reason === 'old_maid_hero_pluck_donor_iso' ||
      (opts?.gameId === 'old_maid' &&
        !isOldMaidOpeningPairsPhase &&
        opts?.isHumanTurn === true &&
        recBeat?.kind === 'iso_actor_0deg');
    // [Gameplay + Exec Driver C4 `09_oldmaid` 3P/4P Empty-Felt Pluck Fix + `[BUG-032]` Preservation]:
    // When Hero must pluck 1 card from a seated rival's 3D fan (`Shelldon`), immediately retire opening Pair-Lay
    // `dualMonitors` (`studio_strip`) and yield cleanly so `main.ts` Section 9 (`eyes_over_cards`) frames Shelldon's
    // clickable 3D fan dead-center `0°` without double-firing `setShot`!
    if (
      isOldMaidHeroDonorBeat &&
      !opts?.manualFocusSeat &&
      this.activeViewMode === 'tv_broadcast' &&
      !this.showdown?.active &&
      !this.activeSplitScreen?.active
    ) {
      this.dualMonitors = null;
      return null;
    }
    // [Auditor `BUG-S4-C5-19` P0 — `p03_landscape_bj_4p_l998.png`]:
    // When Hero's live Blackjack decision turn (`Hit / Stand / Double / Surrender`) is active, ALWAYS immediately
    // retire any lingering `split_screen_duel` AND emit a fresh non-split `shotRequest` on Frame 0 so `TableStage.ts`
    // IMMEDIATELY exits WebGL2 `split_screen_duel` (zero diagonal white slash over `BLACKJACK · $975`, zero clipped `10♥`, zero `[SKIP ▸]`!)
    if (
      opts?.gameId === 'blackjack' &&
      opts?.isHumanTurn === true &&
      (this.activeSplitScreen?.active || this.camera.cutawayKind === 'split_screen_duel')
    ) {
      this.activeSplitScreen = null;
      this.splitScreenProtectedHoldUntilMs = 0;
      this.protectedShotUntilMs = 0;
      this.protectedMicroWinUntilMs = 0;
      const tcBjNow = this.tableCam.getSnapshot();
      const isWideBjNow =
        tcBjNow.orientation === 'landscape' ||
        (tcBjNow.viewportWidth >= 900 && tcBjNow.viewportWidth > tcBjNow.viewportHeight);
      const bjExitShot: BroadcastDirectorShotRequest = isWideBjNow
        ? {
            preset: 'overhead_felt_action',
            yawOffsetRad: 0,
            cameraLanguage: 'tv_control_room_cut',
            steepTableOnlyOverhead: true,
            shallowDofBokeh: false,
            bokehStrength01: 0,
            blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
            holdMs: 0,
          }
        : {
            preset: 'iso_actor_0deg',
            focusSeatOrId: 'north',
            yawOffsetRad: 0,
            cameraLanguage: 'tv_control_room_cut',
            shallowDofBokeh: false,
            bokehStrength01: 0,
            blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
            holdMs: 0,
          };
      this.camera = {
        ...this.camera,
        tier: 1,
        cutawayKind: isWideBjNow ? 'overhead_felt_action' : 'iso_actor_0deg',
        directorOwned: true,
        focusSeatOrId: isWideBjNow ? null : 'north',
        leanDeg: 0,
        activeUntilMs: 0,
        shotRequest: bjExitShot,
      };
      return {
        accepted: true,
        reason: 'applied',
        tier: 1,
        cutawayKind: this.camera.cutawayKind,
        directorOwned: true,
        shotRequest: bjExitShot,
        leanDeg: 0,
        cooldownRemainingMs: 0,
      };
    }
    // [Auditor `BUG-S4-C6-08` P0 — `b03_camera_cycle_overhead_p448.png`]:
    // On Hold'em Hero decision turns (`isHumanTurn === true` — `[Fold / Call / Raise]` live!), NEVER leave the
    // camera parked on a side-seat rival (`west`/`east`/`cpu-1`/`cpu-3` / `close_up_rival`), which hides 100% of
    // Hero's peelable hole cards on Portrait! Immediately cut to Steep Overhead Felt + Studio Monitors (or North Iso for 1v1)!
    const isPokerHeroStuckSideSeat = Boolean(
      opts?.gameId === 'poker_holdem' &&
        opts?.isHumanTurn === true &&
        this.activeViewMode === 'tv_broadcast' &&
        !this.activeSplitScreen?.active &&
        !this.showdown?.active &&
        (this.camera.cutawayKind === 'close_up_rival' ||
          this.camera.cutawayKind === 'rival_pan_iso' ||
          (this.camera.cutawayKind === 'iso_actor_0deg' &&
            Boolean(this.camera.focusSeatOrId) &&
            !/^(north|dealer)$/i.test(this.camera.focusSeatOrId!.trim()))),
    );
    if (isPokerHeroStuckSideSeat) {
      const rivalCntPoker = opts?.activeRivalCount ?? this.lastKnownActiveRivalCount;
      const useOverheadPoker = rivalCntPoker >= 2;
      if (useOverheadPoker && !this.shouldUseSinglePipOverStudioWall('poker_holdem', rivalCntPoker)) {
        this.activateStudioMonitorsForMatch({ gameId: 'poker_holdem', emitLowerThird: false }, nowMs);
      }
      const pokerHeroShot: BroadcastDirectorShotRequest = useOverheadPoker
        ? {
            preset: 'overhead_felt_action',
            yawOffsetRad: 0,
            cameraLanguage: 'tv_control_room_cut',
            steepTableOnlyOverhead: true,
            shallowDofBokeh: false,
            bokehStrength01: 0,
            blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
            holdMs: 0,
          }
        : {
            preset: 'iso_actor_0deg',
            focusSeatOrId: 'north',
            yawOffsetRad: 0,
            cameraLanguage: 'tv_control_room_cut',
            shallowDofBokeh: false,
            bokehStrength01: 0,
            blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
            holdMs: 0,
          };
      this.protectedShotUntilMs = 0;
      this.camera = {
        ...this.camera,
        tier: 1,
        cutawayKind: useOverheadPoker ? 'overhead_felt_action' : 'iso_actor_0deg',
        directorOwned: true,
        focusSeatOrId: useOverheadPoker ? null : 'north',
        leanDeg: 0,
        activeUntilMs: 0,
        shotRequest: pokerHeroShot,
      };
      return {
        accepted: true,
        reason: 'applied',
        tier: 1,
        cutawayKind: this.camera.cutawayKind,
        directorOwned: true,
        shotRequest: pokerHeroShot,
        leanDeg: 0,
        cooldownRemainingMs: 0,
      };
    }
    const canPreemptReraiseSplitForHero = Boolean(
      opts?.isHumanTurn === true &&
        this.activeSplitScreen?.active &&
        !this.isHeroCommittedRunoutSplit() &&
        (opts?.gameId === 'blackjack' || nowMs >= this.splitScreenProtectedHoldUntilMs),
    );
    if (
      recBeat &&
      !opts?.manualFocusSeat &&
      !isOldMaidHeroDonorBeat &&
      (!this.activeSplitScreen?.active || canPreemptReraiseSplitForHero) &&
      this.dualMonitors?.mode !== 'interactive_target'
    ) {
      const biometrics = telemetry.rivalBiometrics ?? [];
      // [CAND1-P0-03A] Filter busted/vacated/eliminated seats out of PiP candidates so we NEVER open PiP on an empty chair!
      const isBioEliminated = (b: unknown): boolean => {
        if (!b || typeof b !== 'object') return false;
        const rec = b as Record<string, unknown>;
        if (rec.isEliminated === true || rec.isDeparted === true || rec.isBusted === true || rec.eliminated === true) {
          return true;
        }
        if (opts?.gameId === 'poker_holdem') {
          const stack =
            typeof rec.chips === 'number'
              ? rec.chips
              : typeof rec.stack === 'number'
                ? rec.stack
                : null;
          if (stack !== null && stack <= 0) return true;
        }
        return false;
      };
      const eliminatedFromTelemetry = biometrics.filter(isBioEliminated).map((b) => b.seatId);
      if (eliminatedFromTelemetry.length > 0) {
        this.eliminatedSeatIds = Array.from(new Set([...this.eliminatedSeatIds, ...eliminatedFromTelemetry]));
      }
      const seatedBiometrics = biometrics.filter((b) => !isBioEliminated(b));
      for (const b of seatedBiometrics) {
        if (!isDistinctNonHumanRivalId(b.seatId)) continue;
        const bRec = b as unknown as Record<string, unknown>;
        const rawName = typeof bRec.name === 'string' && bRec.name.trim() ? bRec.name.trim() : null;
        const rawBluff =
          typeof bRec.bluffIndexPct === 'number' && Number.isFinite(bRec.bluffIndexPct)
            ? Math.round(bRec.bluffIndexPct)
            : typeof bRec.bluffIndex === 'number' && Number.isFinite(bRec.bluffIndex)
              ? Math.round(bRec.bluffIndex)
              : null;
        const seatKeyNorm = b.seatId.trim().toLowerCase();
        const prevStep4 = this.lastSeatTelemetryById[seatKeyNorm];
        const seatCacheEntry = {
          ...(prevStep4 ?? {}),
          mascotId: b.mascotId,
          name: rawName ?? prevStep4?.name ?? resolveMascotDisplayName(b.mascotId) ?? b.seatId.trim().toUpperCase(),
          heartRateBpm: typeof b.heartRateBpm === 'number' && Number.isFinite(b.heartRateBpm) ? Math.round(b.heartRateBpm) : null,
          bluffIndexPct: rawBluff,
        };
        this.lastSeatTelemetryById[seatKeyNorm] = seatCacheEntry;
        if (seatKeyNorm === 'dealer' || seatKeyNorm === 'north' || bRec.isDealer === true) {
          this.lastSeatTelemetryById['dealer'] = seatCacheEntry;
          this.lastSeatTelemetryById['north'] = seatCacheEntry;
        }
      }
      if (seatedBiometrics.length > 0) {
        const preferredContender =
          (recBeat.actorSeatId
            ? seatedBiometrics.find((b) => b.seatId === recBeat.actorSeatId)
            : undefined) ?? seatedBiometrics[0];
        if (preferredContender && isDistinctNonHumanRivalId(preferredContender.seatId)) {
          this.lastActiveContenderSeatId = preferredContender.seatId.trim();
          this.lastActiveContenderMascotId = preferredContender.mascotId;
        }
      }
      const actorBio = recBeat.actorSeatId
        ? biometrics.find((b) => b.seatId === recBeat.actorSeatId)
        : undefined;
      const rawExplicitReactionSeatId = isDistinctNonHumanRivalId(recBeat.reactionSeatId)
        ? recBeat.reactionSeatId!.trim()
        : null;
      const rawReactionBio = rawExplicitReactionSeatId
        ? biometrics.find((b) => b.seatId === rawExplicitReactionSeatId)
        : undefined;
      const explicitReactionEliminated = Boolean(
        rawExplicitReactionSeatId &&
          (this.eliminatedSeatIds.some((e) => e.toLowerCase() === rawExplicitReactionSeatId.toLowerCase()) ||
            isBioEliminated(rawReactionBio)),
      );
      const explicitReactionSeatId = explicitReactionEliminated ? null : rawExplicitReactionSeatId;
      const reactionBio = explicitReactionSeatId ? rawReactionBio : undefined;
      // [BUG-P2-S21-01 & BUG-P2-G1-01 Root-Cause Fix]
      // 1. NEVER pair a fallback `inferredReactionBio.seatId` (e.g. Gus) with an unverified `recBeat.reactionName` (e.g. Sunny)!
      // 2. On Wide/Landscape/3P Hero Turns, downgrade CPU `iso_actor_0deg` -> `overhead_felt` so Hero's cards stay playable;
      //    on Portrait Hero Turns with a North seat (`!isWide && activeRivals !== 2`), `requestControlRoomBeat`'s
      //    `usePortrait02bHeroTurn` branch routes cleanly to `iso_actor_0deg` (`focusSeatOrId: 'north'`) matching `02b_TARGET`!
      const syncRivalCount = opts?.activeRivalCount ?? this.lastKnownActiveRivalCount;
      const syncTc = this.tableCam.getSnapshot();
      const syncIsWide =
        syncTc.orientation === 'landscape' ||
        (syncTc.viewportWidth >= 900 && syncTc.viewportWidth > syncTc.viewportHeight);
      const isBlackjackPreDealBetting =
        opts?.gameId === 'blackjack' && /betting|pre_deal|wager/i.test(String(recBeat.reason ?? ''));
      const isPortraitBlackjackHeroSync = !syncIsWide && opts?.gameId === 'blackjack';
      const hasLiveStudioRivalsSync =
        syncRivalCount >= 2 &&
        opts?.gameId !== 'blackjack' &&
        seatedBiometrics.length >= 2;
      const isPortraitPreflopHoldemSync =
        !syncIsWide &&
        syncRivalCount !== 2 &&
        !hasLiveStudioRivalsSync &&
        opts?.gameId === 'poker_holdem' &&
        (!this.momentum.pokerStreet || this.momentum.pokerStreet === 'preflop');
      const syncBudget = this.getCameraBudgetTelemetry(nowMs);
      const isPortraitOverheadSaturatedSync =
        !syncIsWide &&
        syncRivalCount !== 2 &&
        !hasLiveStudioRivalsSync &&
        opts?.gameId !== 'go_fish' &&
        syncBudget.totalTrackedMs >= 4500 &&
        syncBudget.camBOverheadPct > 26;
      const isBjHumanDecisionBlockSplit = opts?.gameId === 'blackjack' && opts?.isHumanTurn === true;
      // [Stage 5 #7 + Auditor P0 `[BUG-S5-C1-05]` Calm Clockwise Active-Play Guard]:
      // NEVER let a routine mid-hand `recommendedCameraBeat` (`split_duel` / `diagonal_split`, e.g. `YOU CHECK / THE RIVER`)
      // hijack an active Hero hand (`!isHeroSpectatingNow`) into `diagonal_vs_slash`! Step down to calm clockwise
      // `overhead_felt` (3P–6P Studio Monitors) or steady `iso_actor_0deg` (2P), preserving ONLY true physical duel exceptions!
      const recReasonLower = String(recBeat.reason ?? '').toLowerCase();
      const isRecBeatPhysicalDuelException = Boolean(
        telemetry.pokerAllInSplit?.active ||
          telemetry.oldMaidFinalDraw?.active ||
          recReasonLower.includes('war_tie') ||
          recReasonLower.includes('double_war') ||
          recReasonLower.includes('war_fourth') ||
          recReasonLower.includes('4th_card') ||
          recReasonLower.includes('fourth_card') ||
          recReasonLower.includes('blackjack_dealer') ||
          recReasonLower.includes('all_in') ||
          recReasonLower.includes('allin') ||
          recReasonLower.includes('old_maid_final') ||
          (opts?.gameId === 'blackjack' && !opts?.isHumanTurn),
      );
      const suppressMidHandActiveSplit = Boolean(
        !isHeroSpectatingNow &&
          !isRecBeatPhysicalDuelException &&
          (recBeat.kind === 'diagonal_split' || recBeat.kind === 'split_duel' || recBeat.triggerDiagonalSplit),
      );
      const effectiveRecKind: BroadcastControlRoomBeatKind =
        suppressMidHandActiveSplit
          ? syncRivalCount >= 2
            ? 'overhead_felt'
            : 'iso_actor_0deg'
          : !isBjHumanDecisionBlockSplit && (recBeat.kind === 'diagonal_split' || recBeat.triggerDiagonalSplit)
            ? 'diagonal_split'
            : isBjHumanDecisionBlockSplit && (recBeat.kind === 'diagonal_split' || recBeat.kind === 'split_duel')
              ? 'iso_actor_0deg'
              : opts?.isHumanTurn === true &&
                  recBeat.kind === 'iso_actor_0deg' &&
                  syncRivalCount >= 2 &&
                  !isBlackjackPreDealBetting &&
                  !isPortraitBlackjackHeroSync &&
                  !isPortraitPreflopHoldemSync &&
                  !isPortraitOverheadSaturatedSync
                ? 'overhead_felt'
                : recBeat.kind;
      const calmGuardedRecKind: BroadcastControlRoomBeatKind = effectiveRecKind;
      // 2) [Stage 6 Law 1 — STICKY STAGE / ZERO-PING-PONG CAMERA LAW]:
      //    Honor Gameplay's `stickyHoldMs` / `allowCameraCut === false` AND hold multi-rival Studio Monitors
      //    (`2-Up/3-Up/5-Up` + Overhead Felt) OR 2P/Dealer straight-on `0°` (`iso_actor_0deg`) 100% LOCKED across ALL
      //    routine turns (`6,000–10,000ms` floor, ZERO beat cap!) — ONLY cutting on true Stage 6 climaxes!
      const recBeatStage6 = recBeat as unknown as { stickyHoldMs?: number; allowCameraCut?: boolean };
      if (typeof recBeatStage6.stickyHoldMs === 'number' && recBeatStage6.stickyHoldMs >= 4000 && nowMs > 0) {
        this.stickyStageLockedUntilMs = Math.max(this.stickyStageLockedUntilMs, nowMs + recBeatStage6.stickyHoldMs);
      }
      const isStickyRoutineMultiHold = Boolean(
        !isHeroSpectatingNow &&
          !isRecBeatPhysicalDuelException &&
          this.dualMonitors?.active &&
          this.dualMonitors.mode === 'studio_strip' &&
          this.camera.cutawayKind === 'overhead_felt_action' &&
          (recBeatStage6.allowCameraCut === false ||
            calmGuardedRecKind === 'iso_actor_0deg' ||
            calmGuardedRecKind === 'overhead_felt' ||
            calmGuardedRecKind === 'pip_react'),
      );
      if (isStickyRoutineMultiHold) {
        this.stickyStageKind = 'studio_monitors_overhead';
        if (nowMs > 0) {
          this.stickyStageLockedUntilMs = Math.max(this.stickyStageLockedUntilMs, nowMs + STAGE6_STICKY_STAGE_HOLD_MS);
        }
        this.calmMonitorConsecutiveBeats += 1;
        if (opts?.gameId && isDistinctNonHumanRivalId(recBeat.actorSeatId)) {
          // [Lead C1 Catch (`02_holdem`/`05_oldmaid`) + Auditor `BUG-S6-C1-03B` `ON AIR` Sync]:
          // During the `1,850ms` comprehension hold of an active rival's Hero Action Plaque (`GUS CALLS $25` /
          // `CAMILLE PLAYS Q♠`), keep `[ON AIR]` locked on THAT plaque's actor rather than jumping ahead to next-seat `recBeat`!
          const activeStmtForOnAir =
            this.activeActionStatement?.active &&
            isDistinctNonHumanRivalId(this.activeActionStatement.actorSeatId) &&
            (nowMs <= 0 || nowMs - this.activeActionStatement.startedAtMs < 1850)
              ? this.activeActionStatement.actorSeatId.trim()
              : null;
          const onAirMatchesFeed = Boolean(
            activeStmtForOnAir &&
              this.dualMonitors?.feeds.some(
                (f) => f.seatId.trim().toLowerCase() === activeStmtForOnAir.toLowerCase(),
              ),
          );
          this.activateStudioMonitorsForMatch(
            {
              gameId: opts.gameId,
              activeSeatId: onAirMatchesFeed ? activeStmtForOnAir : recBeat.actorSeatId,
              activeActionLabel: onAirMatchesFeed ? null : (recBeat.reactionStatusLabel ?? null),
              emitLowerThird: false,
            },
            nowMs,
          );
        }
        return null;
      }
      const isStickyRoutine2PHold = Boolean(
        !isHeroSpectatingNow &&
          !isRecBeatPhysicalDuelException &&
          (syncRivalCount <= 1 ||
            opts?.gameId === 'blackjack' ||
            opts?.gameId === 'gin_rummy' ||
            opts?.gameId === 'classic_war') &&
          this.camera.cutawayKind === 'iso_actor_0deg' &&
          this.camera.directorOwned &&
          !this.dualMonitors?.active &&
          (recBeatStage6.allowCameraCut === false ||
            calmGuardedRecKind === 'iso_actor_0deg' ||
            calmGuardedRecKind === 'overhead_felt' ||
            calmGuardedRecKind === 'pip_react'),
      );
      if (isStickyRoutine2PHold) {
        this.stickyStageKind = 'iso_0deg_locked';
        if (nowMs > 0) {
          this.stickyStageLockedUntilMs = Math.max(this.stickyStageLockedUntilMs, nowMs + STAGE6_STICKY_STAGE_HOLD_MS);
        }
        return null;
      }
      if (calmGuardedRecKind !== 'overhead_felt') {
        this.calmMonitorConsecutiveBeats = 0;
      }
      if (calmGuardedRecKind !== 'overhead_felt' && this.camera.cutawayKind === 'overhead_felt_action') {
        this.lastActivePlayLayoutSwitchAtMs = nowMs;
      }
      const splitCtx = recBeat.splitDuelContext ?? null;
      // [Final-Hour Do-Or-Die Leap — Organic Gameplay `triptychSeatIds` Consumption across ALL 8 Games]:
      // Stage 5 `#7`: Fire 3-Pane TV Triptych ONLY when Hero is SPECTATING (never disrupting calm Hero active play)!
      const incomingTriptychRaw =
        recBeat.triptychSeatIds ??
        (tvDir?.cameraShotVariant === 'triptych_3pane' ? tvDir.triptychSeatIds : null) ??
        null;
      // [Stage 5 C3 `[BUG-C2-14]`]: When Hero is SPECTATING (`spectating_folded` / `spectating_allin`) on a 3P+ table,
      // organically promote alternating 2-rival clashes into 3-Pane `0°` TV Triptychs even if `tvDir` didn't explicitly
      // request `triptych_3pane` AND across all 4 TV styles!
      const activeNonEliminatedRivalsForTrip = seatedBiometrics
        .filter((b) => !isBioEliminated(b) && isDistinctNonHumanRivalId(b.seatId))
        .map((b) => b.seatId.trim());
      const autoSpectateTriptychSeats =
        isHeroSpectatingNow &&
        !incomingTriptychRaw &&
        activeNonEliminatedRivalsForTrip.length >= 2 &&
        (recBeat.kind === 'split_duel' || recBeat.kind === 'diagonal_split' || recBeat.triggerDiagonalSplit) &&
        this.spectateTriptychToggle++ % 2 === 1
          ? activeNonEliminatedRivalsForTrip.slice(0, 2)
          : null;
      const resolvedTriptychRaw = incomingTriptychRaw ?? autoSpectateTriptychSeats;
      if (
        !isBjHumanDecisionBlockSplit &&
        !this.showdown?.active &&
        !opts?.isHumanTurn &&
        isHeroSpectatingNow &&
        Array.isArray(resolvedTriptychRaw) &&
        resolvedTriptychRaw.length >= 2 &&
        this.getSplitScreenCooldownRemainingMs(nowMs) === 0
      ) {
        const distinctRivals: string[] = [];
        for (const rawId of resolvedTriptychRaw) {
          if (!isDistinctNonHumanRivalId(rawId)) continue;
          const trimmed = rawId.trim();
          if (!distinctRivals.some((s) => s.toLowerCase() === trimmed.toLowerCase())) {
            distinctRivals.push(trimmed);
          }
          if (distinctRivals.length === 2) break;
        }
        if (distinctRivals.length === 2) {
          const leftMeta = this.resolveContenderTelemetryMeta(distinctRivals[0], null);
          const rightMeta = this.resolveContenderTelemetryMeta(distinctRivals[1], null);
          const tripHeadline =
            splitCtx?.headline ||
            incomingStmt?.headline ||
            `${leftMeta.name.toUpperCase()} VS ${rightMeta.name.toUpperCase()}`;
          return this.requestTriptychShowdown(
            {
              gameId: opts?.gameId,
              reason:
                opts?.gameId === 'hearts'
                  ? 'hearts_qspade_faceoff'
                  : opts?.gameId === 'crazy_eights'
                    ? 'crazy_wild8_reversal'
                    : opts?.gameId === 'old_maid'
                      ? 'old_maid_final_two'
                      : opts?.gameId === 'go_fish'
                        ? 'rival_vs_rival_ask'
                        : 'poker_reraise_clash',
              triptychSeatIds: [distinctRivals[0], distinctRivals[1]],
              primaryMascotId: leftMeta.mascotId ?? null,
              secondaryMascotId: rightMeta.mascotId ?? null,
              primaryName: leftMeta.name,
              secondaryName: rightMeta.name,
              primaryBpm: leftMeta.heartRateBpm ?? undefined,
              secondaryBpm: rightMeta.heartRateBpm ?? undefined,
              headline: tripHeadline,
              subHeadline: splitCtx?.badgeText || incomingStmt?.responseHeadline || '3-CAM LIVE TRIPTYCH',
              activeRivalCount: opts?.activeRivalCount ?? this.lastKnownActiveRivalCount,
              priority: 'P0',
              durationMs: Math.max(2400, recBeat.postActionHoldMs ?? 2500),
              forcePreemptProtected: true,
            },
            nowMs,
          );
        }
      }
      const mappedSplitReason: SplitScreenDuelReason | undefined = (() => {
        const rawKey = String(splitCtx?.triggerKind ?? recBeat.reason ?? '').trim().toLowerCase();
        if (!rawKey) return undefined;
        if (rawKey.includes('blackjack_dealer')) return 'blackjack_dealer_reveal';
        if (rawKey.includes('poker_raise')) return 'poker_raise_faceoff';
        if (rawKey.includes('poker_showdown') || rawKey.includes('all_in') || rawKey.includes('allin')) {
          return 'poker_allin_showdown';
        }
        if (rawKey.includes('crazy_wild8')) return 'crazy_wild8_reversal';
        if (rawKey.includes('hearts_broken')) return 'hearts_broken_clash';
        if (rawKey.includes('hearts_qspade') || rawKey.includes('queen_spade')) return 'hearts_qspade_faceoff';
        if (rawKey.includes('old_maid_pass')) return 'old_maid_pass_panic';
        if (rawKey.includes('old_maid_final')) return 'old_maid_final_two';
        if (rawKey.includes('war_tie') || rawKey.includes('war_face')) return 'war_tie_duel';
        if (rawKey.includes('gin_knock')) return 'gin_knock_duel';
        if (rawKey.includes('go_fish')) return 'go_fish_1v1_steal';
        return undefined;
      })();
      const splitLeftSeat =
        splitCtx?.leftSeatId && isDistinctNonHumanRivalId(splitCtx.leftSeatId)
          ? splitCtx.leftSeatId.trim()
          : null;
      const splitRightSeat =
        splitCtx?.rightSeatId && isDistinctNonHumanRivalId(splitCtx.rightSeatId)
          ? splitCtx.rightSeatId.trim()
          : null;
      const inferredReactionBio =
        !isBlackjackPreDealBetting &&
        opts?.gameId !== 'blackjack' &&
        !explicitReactionSeatId &&
        (effectiveRecKind === 'overhead_felt' || effectiveRecKind === 'pip_react')
          ? (actorBio && !isBioEliminated(actorBio) ? actorBio : seatedBiometrics[0])
          : undefined;
      const resolvedReactionSeatId = isBlackjackPreDealBetting
        ? null
        : explicitReactionSeatId ??
          (effectiveRecKind === 'split_duel' || effectiveRecKind === 'diagonal_split' ? splitRightSeat : null) ??
          inferredReactionBio?.seatId ??
          null;
      const resolvedReactionBio = resolvedReactionSeatId
        ? biometrics.find((b) => b.seatId === resolvedReactionSeatId)
        : undefined;
      const resolvedReactionMascot = explicitReactionSeatId
        ? (recBeat.reactionMascotId ?? reactionBio?.mascotId ?? null)
        : (resolvedReactionBio?.mascotId ?? inferredReactionBio?.mascotId ?? null);
      const resolvedReactionName = explicitReactionSeatId
        ? (recBeat.reactionName ?? resolveMascotDisplayName(resolvedReactionMascot))
        : resolveMascotDisplayName(resolvedReactionMascot);
      const resolvedReactionBpm =
        resolvedReactionSeatId && typeof telemetry.heartRateBpmBySeat?.[resolvedReactionSeatId] === 'number'
          ? telemetry.heartRateBpmBySeat[resolvedReactionSeatId]
          : (reactionBio ?? resolvedReactionBio ?? inferredReactionBio)?.heartRateBpm ?? null;
      const resolvedActorSeat = recBeat.actorSeatId ?? splitLeftSeat ?? null;
      const resolvedActorBio = resolvedActorSeat
        ? biometrics.find((b) => b.seatId === resolvedActorSeat)
        : undefined;
      const allowRecBeatDiag = Boolean(
        calmGuardedRecKind === 'diagonal_split' ||
          (recBeat.triggerDiagonalSplit && (isHeroSpectatingNow || isRecBeatPhysicalDuelException)),
      );
      return this.requestControlRoomBeat(
        {
          kind: calmGuardedRecKind,
          gameId: opts?.gameId,
          actorSeatId: resolvedActorSeat,
          actorMascotId: (actorBio ?? resolvedActorBio)?.mascotId ?? null,
          reactionSeatId: resolvedReactionSeatId,
          reactionMascotId: resolvedReactionMascot,
          reactionName: resolvedReactionName,
          reactionStatusLabel: recBeat.reactionStatusLabel ?? 'WATCHING',
          reactionHeartRateBpm: resolvedReactionBpm,
          preActionThinkMs: recBeat.preActionThinkMs,
          thinkingTier: recBeat.thinkingTier,
          postActionHoldMs: recBeat.postActionHoldMs,
          beatSeq: recBeat.beatSeq,
          activeRivalCount: opts?.activeRivalCount ?? biometrics.length,
          isHeroDecision:
            opts?.isHumanTurn === true ||
            (calmGuardedRecKind === 'overhead_felt' && !isDistinctNonHumanRivalId(resolvedActorSeat)),
          splitReason: mappedSplitReason,
          splitLayout: allowRecBeatDiag ? 'diagonal' : undefined,
          triggerDiagonalSplit: allowRecBeatDiag,
          // Keep punchy drama title (`RE-RAISE WAR` / `BIG RAISE`) on top & `POT $... · HEAD-TO-HEAD` as subtitle!
          splitHeadline:
            splitCtx?.headline && /^POT\s+\$/i.test(splitCtx.headline.trim()) && splitCtx.badgeText?.trim()
              ? splitCtx.badgeText.trim()
              : (splitCtx?.headline ?? null),
          splitSubHeadline:
            splitCtx?.headline && /^POT\s+\$/i.test(splitCtx.headline.trim()) && splitCtx.badgeText?.trim()
              ? splitCtx.headline.trim()
              : (splitCtx?.badgeText ?? null),
          splitPrimaryTag: splitCtx?.leftLabel ?? null,
          splitSecondaryTag: splitCtx?.rightLabel ?? null,
          blackjackPhase:
            opts?.gameId === 'blackjack'
              ? isBlackjackPreDealBetting
                ? 'betting'
                : /dealer_reveal|dealer_turn|dealer_hit/i.test(String(recBeat.reason ?? ''))
                  ? 'dealer_turn'
                  : undefined
              : undefined,
        },
        nowMs,
      );
    }
    // Stage 4 + Emergency Producer Red Alert Studio Monitor Deck & 0% Wide Cardboard Guarantee:
    // - On 5P/6-Max Hold'em (and ALL multi-rival Hold'em/Hearts/Crazy 8s/Old Maid in `tv_broadcast` mode),
    //   NEVER linger on wide `master_establishing` / `seated` / `null` with `monitorCount === 0`!
    // - Immediately promote wide/unset camera to Steep Overhead Felt AND mount 5-Up/3-Up Studio Monitors
    //   (or Single Styled Corner `0°` PiP for `grand_slam_invitational` / `late_night_cinema` on `<= 3` rivals!).
    const fallbackRivalTotal = opts?.activeRivalCount ?? allTelemetryBiometrics.length;
    const isUnsafeWideMultiSeatCamera =
      this.camera.cutawayKind === null ||
      this.camera.cutawayKind === 'master_establishing' ||
      this.camera.shotRequest?.preset === 'seated' ||
      (opts?.gameId === 'poker_holdem' &&
        fallbackRivalTotal >= 4 &&
        this.camera.cutawayKind === 'iso_actor_0deg' &&
        Boolean(opts.isHumanTurn));
    if (
      opts?.gameId &&
      opts.gameId !== 'go_fish' &&
      opts.gameId !== 'blackjack' &&
      !this.showdown?.active &&
      !this.activeSplitScreen?.active &&
      this.activeViewMode === 'tv_broadcast' &&
      fallbackRivalTotal >= 2 &&
      this.countAvailableStudioMonitorRivals(opts.gameId) >= 2 &&
      (this.camera.cutawayKind === 'overhead_felt_action' || isUnsafeWideMultiSeatCamera)
    ) {
      let forcedOverheadShotToReturn: BroadcastDirectorShotRequest | null = null;
      if (isUnsafeWideMultiSeatCamera) {
        const forceOverheadShot: BroadcastDirectorShotRequest = {
          preset: 'overhead_felt_action',
          yawOffsetRad: 0,
          cameraLanguage: 'tv_control_room_cut',
          steepTableOnlyOverhead: true,
          shallowDofBokeh: false,
          bokehStrength01: 0,
          blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
          holdMs: 0,
        };
        forcedOverheadShotToReturn = forceOverheadShot;
        this.camera = {
          ...this.camera,
          tier: 1,
          cutawayKind: 'overhead_felt_action',
          directorOwned: true,
          focusSeatOrId: null,
          leanDeg: 0,
          activeUntilMs: 0,
          shotRequest: forceOverheadShot,
        };
      }
      // [Graphics #1 `[P0-C1-OM-EMPTY]` `live_s6_09_oldmaid_3p_p448.png`]: Always mount 2-Up/3-Up Studio Monitors
      // on multi-rival Old Maid `overhead_felt_action` (including `"Lay 5 matching pairs first"`!) so the top band is NEVER empty!
      if (opts.gameId !== 'old_maid' && this.shouldUseSinglePipOverStudioWall(opts.gameId, fallbackRivalTotal)) {
        if (this.dualMonitors?.mode === 'studio_strip' || this.dualMonitors?.mode === 'reaction_strip') {
          this.dualMonitors = null;
        }
        if (!this.pipFeed?.active) {
          this.mountStyleAwareSingleCornerPip(
            opts.gameId,
            fallbackRivalTotal,
            opts.isHumanTurn ? null : (this.camera.focusSeatOrId ?? null),
          );
        }
      } else if (!this.dualMonitors?.active) {
        const studioMounted = this.activateStudioMonitorsForMatch(
          {
            gameId: opts.gameId,
            activeSeatId: opts.isHumanTurn ? null : (this.camera.focusSeatOrId ?? null),
            maxFeeds: Math.min(5, Math.max(2, fallbackRivalTotal)) as 2 | 3 | 4 | 5,
          },
          nowMs,
        );
        if (studioMounted) {
          this.pipFeed = null;
        }
      }
      // [Exec Driver P0 `GM_15_poker_allin_park_l998.png`]: Return `forcedOverheadShotToReturn` so `main.ts` ACTUALLY
      // invokes `director.setShot(overhead_felt_action)` instead of leaving 5 hollow monitor bezels over wide 6-Max!
      if (forcedOverheadShotToReturn) {
        return {
          accepted: true,
          reason: 'applied',
          tier: 1,
          cutawayKind: 'overhead_felt_action',
          directorOwned: true,
          shotRequest: forcedOverheadShotToReturn,
          leanDeg: 0,
          cooldownRemainingMs: 0,
        };
      }
    }
    return null;
  }

  /**
   * Universal Hand-Winner Ceremony Camera Cut (`requestHandWinnerCeremonyShot` — ALL 8 GAMES):
   * Guarantees the camera NEVER stays parked on a random losing rival (e.g. staring at Sunny while
   * off-screen Glimmer wins $375!).
   * - Rival won: crisp `0ms` TV Control-Room Cut onto the ACTUAL winning seat (`rival_pan_iso`, `yawOffsetRad: 0`,
   *   `shallowDofBokeh: true`) — or symmetrical `05` Split-Screen if head-to-head with a distinct runner-up rival!
   * - Hero won / Push / Split Pot: dead-level `x = 0` `overhead_set_showcase` framing Hero's winning cards & pot!
   */
  public requestHandWinnerCeremonyShot(
    req: {
      gameId: GameId;
      winnerSeatOrId?: string | null;
      winnerMascotId?: MascotId | null;
      winnerCompass?: BroadcastSeatCompass;
      isHeroWinner?: boolean;
      isPushOrSplit?: boolean;
      preferTableShowcase?: boolean;
      includePreRevealMacro?: boolean;
      durationMs?: number;
    },
    nowMs: number,
  ): BroadcastCameraDecision {
    this.lastPortraitFocusSeatId = null;
    this.pipFeed = null;
    this.dualMonitors = null;
    this.activeSplitScreen = null;
    this.tvLowerThird = null;
    this.pendingShowdownVictoryCut = null;
    this.protectedShotUntilMs = 0;
    this.protectedMicroWinUntilMs = 0;
    this.activeControlRoomThinkUntilMs = 0;
    this.activeControlRoomThinkSeatId = null;
    this.lastPortraitCutAtMs = -Infinity;
    if (this.activeViewMode === 'head_turn_pov') {
      const winnerTarget: HeadTurnPovTargetKind =
        !req.isHeroWinner && !req.isPushOrSplit && req.winnerCompass && req.winnerCompass !== 'south'
          ? req.winnerCompass
          : 'felt_center';
      return this.requestHeadTurnPovGlance(winnerTarget, nowMs, {
        focusSeatOrId: isDistinctNonHumanRivalId(req.winnerSeatOrId) ? req.winnerSeatOrId!.trim() : null,
      });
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
        cooldownRemainingMs: 0,
      };
    }

    // Cam 8 Multi-Beat Championship Showdown Package:
    // - Rival Win w/ `includePreRevealMacro`: Beat 1 (`1,050ms` `macro_card_reveal_cam` decisive board) -> auto-advances
    //   via `getCameraState(nowMs)` + `main.ts:4920` directly to Beat 2 (`iso_actor_0deg` Winner Front `0°` Reaction)!
    // - Rival Win (default): Hold winning rival's Straight-On `0°` Iso (`holdMs: 0`) for the entire Showdown!
    const winnerIsEliminated = Boolean(
      req.winnerSeatOrId &&
        this.eliminatedSeatIds.some(
          (e) => e.trim().toLowerCase() === req.winnerSeatOrId!.trim().toLowerCase(),
        ),
    );
    if (
      !req.isHeroWinner &&
      !req.isPushOrSplit &&
      !req.preferTableShowcase &&
      !winnerIsEliminated &&
      isDistinctNonHumanRivalId(req.winnerSeatOrId)
    ) {
      const winnerId = req.winnerSeatOrId!.trim();
      this.budgetDistinctEightCams.add('cam_8_showdown_package');
      if (req.includePreRevealMacro) {
        const macroFocus = req.gameId === 'classic_war' ? 'war' : req.gameId === 'blackjack' ? 'dealer' : 'board';
        const beat1Shot: BroadcastDirectorShotRequest = {
          preset: 'macro_card_reveal_cam' as DirectorShotPreset,
          focusSeatOrId: macroFocus,
          yawOffsetRad: 0,
          cameraLanguage: 'tv_control_room_cut',
          shallowDofBokeh: false,
          bokehStrength01: 0,
          blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
          holdMs: 1050,
        };
        this.pendingShowdownVictoryCut = {
          switchAtMs: nowMs + 1050,
          winnerSeatId: winnerId,
          gameId: req.gameId,
        };
        this.camera = {
          ...this.camera,
          tier: 2,
          cutawayKind: 'macro_card_reveal_cam',
          directorOwned: true,
          focusSeatOrId: macroFocus,
          leanDeg: 0,
          activeUntilMs: 0,
          shotRequest: beat1Shot,
        };
        this.recordContinuityCut('macro_card_reveal_cam', TV_PROGRAM_BUS_HARD_CUT_MS, nowMs);
        this.budgetDistinctEightCams.add('cam_6_macro_card_reveal');
        this.accumulateCameraBudget(nowMs);
        return {
          accepted: true,
          reason: 'applied',
          tier: 2,
          cutawayKind: 'macro_card_reveal_cam',
          directorOwned: true,
          shotRequest: beat1Shot,
          leanDeg: 0,
          cooldownRemainingMs: 0,
        };
      }
      const shotRequest: BroadcastDirectorShotRequest = {
        preset: 'iso_actor_0deg',
        focusSeatOrId: winnerId,
        yawOffsetRad: 0,
        cameraLanguage: 'tv_control_room_cut',
        shallowDofBokeh: false,
        bokehStrength01: 0,
        blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
        holdMs: 0,
      };
      this.lastPortraitCutAtMs = nowMs;
      this.lastPortraitFocusSeatId = winnerId;
      this.camera = {
        ...this.camera,
        tier: 2,
        cutawayKind: 'iso_actor_0deg',
        directorOwned: true,
        focusSeatOrId: winnerId,
        leanDeg: 0,
        activeUntilMs: 0,
        shotRequest,
      };
      this.recordContinuityCut('iso_actor_0deg', TV_PROGRAM_BUS_HARD_CUT_MS, nowMs);
      this.accumulateCameraBudget(nowMs);
      return {
        accepted: true,
        reason: 'applied',
        tier: 2,
        cutawayKind: 'iso_actor_0deg',
        directorOwned: true,
        shotRequest,
        leanDeg: 0,
        cooldownRemainingMs: 0,
      };
    }

    // [Gameplay C4 P0 `c4_03b_velvet_bj_settle_p448.png` + Auditor `BUG-S4-C4-16`]:
    // On Blackjack settlement AND Hero-Win / Bust-Out Poker Final Showdowns, NEVER frame an empty busted chair
    // slat or crop Hero's cards — frame FULL Steep Overhead Felt showing the board, winning cards & chip pot!
    if (req.gameId === 'blackjack' || (req.gameId === 'poker_holdem' && (req.isHeroWinner || winnerIsEliminated))) {
      const bjSettleShot: BroadcastDirectorShotRequest = {
        preset: 'overhead_felt_action',
        yawOffsetRad: 0,
        cameraLanguage: 'tv_control_room_cut',
        steepTableOnlyOverhead: true,
        shallowDofBokeh: false,
        bokehStrength01: 0,
        blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
        holdMs: 0,
      };
      this.camera = {
        ...this.camera,
        tier: 2,
        cutawayKind: 'overhead_felt_action',
        directorOwned: true,
        focusSeatOrId: null,
        leanDeg: 0,
        activeUntilMs: 0,
        shotRequest: bjSettleShot,
      };
      this.budgetDistinctEightCams.add('cam_8_showdown_package');
      this.recordContinuityCut('overhead_felt_action', TV_PROGRAM_BUS_HARD_CUT_MS, nowMs);
      this.accumulateCameraBudget(nowMs);
      return {
        accepted: true,
        reason: 'applied',
        tier: 2,
        cutawayKind: 'overhead_felt_action',
        directorOwned: true,
        shotRequest: bjSettleShot,
        leanDeg: 0,
        cooldownRemainingMs: 0,
      };
    }

    // Hero Win / Push / Table Showcase -> Cam 6/8 Tight Macro Card-Reveal framing Hero's winning cards & pot!
    const macroShowcaseFocus =
      req.gameId === 'classic_war'
        ? 'war'
        : req.gameId === 'gin_rummy' || req.gameId === 'hearts' || req.gameId === 'crazy_eights'
          ? 'discard'
          : 'board';
    const showcaseShot: BroadcastDirectorShotRequest = {
      preset: 'macro_card_reveal_cam' as DirectorShotPreset,
      focusSeatOrId: isDistinctNonHumanRivalId(req.winnerSeatOrId)
        ? req.winnerSeatOrId!.trim()
        : macroShowcaseFocus,
      yawOffsetRad: 0,
      cameraLanguage: 'tv_control_room_cut',
      shallowDofBokeh: false,
      bokehStrength01: 0,
      blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
      holdMs: 0,
    };
    this.camera = {
      ...this.camera,
      tier: 2,
      cutawayKind: 'macro_card_reveal_cam',
      directorOwned: true,
      focusSeatOrId: showcaseShot.focusSeatOrId ?? null,
      leanDeg: 0,
      activeUntilMs: 0,
      shotRequest: showcaseShot,
    };
    this.budgetDistinctEightCams.add('cam_8_showdown_package');
    this.budgetDistinctEightCams.add('cam_6_macro_card_reveal');
    this.recordContinuityCut('macro_card_reveal_cam', TV_PROGRAM_BUS_HARD_CUT_MS, nowMs);
    this.accumulateCameraBudget(nowMs);
    return {
      accepted: true,
      reason: 'applied',
      tier: 2,
      cutawayKind: 'macro_card_reveal_cam',
      directorOwned: true,
      shotRequest: showcaseShot,
      leanDeg: 0,
      cooldownRemainingMs: 0,
    };
  }

  public getRenderState(nowMs: number): BroadcastChromeState {
    return this.tick(nowMs);
  }
}

export function createBroadcastDirector(opts?: {
  preferences?: Partial<BroadcastUserPreferences>;
  audioBridge?: BroadcastDirectorAudioBridge | null;
  onBeatLeaseExpired?: (beatId: string) => void;
}): BroadcastDirector {
  return new BroadcastDirector(opts);
}
