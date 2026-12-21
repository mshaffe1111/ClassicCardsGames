import type { Card, GameId, HandednessMode, MascotId, SeatCompass6Max } from '../core/types';
import { MASCOTS_CATALOG } from '../core/catalog';
import {
  BROADCAST_PACE_MULTIPLIERS,
  CHYRON_BADGE_MAX_CHARS,
  CHYRON_DETAIL_MAX_CHARS,
  MOBILE_ACTIVE_BANTER_MAX_CHARS,
  TABLE_CAM_HOLD_THRESHOLD_MS as CANONICAL_TABLE_CAM_HOLD_THRESHOLD_MS,
  WIDE_RARE_MAX_HOLD_MS,
  type BroadcastOddsMode,
  type BroadcastPacePreset,
  type NorthStarBroadcastTelemetry,
  type PreActionThinkTier,
} from '../games/BroadcastTelemetryContract';
import { fitBroadcastText } from '../games/BroadcastTelemetryEngine';
import type {
  DirectorAtmosphereMood,
  DirectorShotPreset,
  DirectorShotRequest,
  NormalizedViewportRect,
  SplitScreenLayout,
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

/** `[BUG-RM2-07A]` Orientation & rival-count-aware Head-Turn POV yaw clamps (1:1 synced with `TableStage.ts`!): */
export const HEAD_TURN_POV_MAX_YAW_RAD = 0.48;
export const HEAD_TURN_POV_PORTRAIT_2P_MAX_YAW_RAD = 0.30;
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
    const safeLimit = clamp(maxYawRad, 0.2, HEAD_TURN_POV_MAX_YAW_RAD);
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
    const safeLimit = clamp(maxYawRad, 0.2, HEAD_TURN_POV_MAX_YAW_RAD);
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
  | 'head_turn_pov';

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
  | 'pip_react'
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
  forcePreemptProtected?: boolean;
}

/**
 * Live measurable `85/15` Broadcast Camera-Budget Telemetry:
 * Tracks exact airtime across the 4 Locked TV Control-Room Cameras so Auditor & Producer
 * can verify `primaryControlRoomPct >= 85%` (`Cam A + Cam B + Cam C`) and `wideEstablishPct <= 15%` (`Cam D`)!
 */
export interface BroadcastCameraBudgetTelemetry {
  totalTrackedMs: number;
  camAIsoMs: number;
  camBOverheadFeltMs: number;
  camCSplitOrDualMs: number;
  camDWideEstablishMs: number;
  /** Primary non-wide share `(camA + camB + camC) / total * 100` — Target: `>= 85%` in TV mode! */
  primaryControlRoomPct: number;
  /** Wide establishing share `camD / total * 100` — Target: `<= 15%` in TV mode! */
  wideEstablishPct: number;
  activeCameraId: BroadcastControlRoomCameraId;
  cutCount: number;
  preActionThinkHoldsCount: number;
  lastPreActionThinkMs: number;
}

export const TV_CONTROL_ROOM_WIDE_MAX_SHARE_PCT = 5;
export const TV_CONTROL_ROOM_WIDE_HOLD_MIN_MS = Math.min(450, WIDE_RARE_MAX_HOLD_MS);
export const TV_CONTROL_ROOM_WIDE_HOLD_MAX_MS = Math.min(600, WIDE_RARE_MAX_HOLD_MS);
export const TV_PRE_ACTION_THINK_MIN_MS = 650;
export const TV_PRE_ACTION_THINK_TANK_MIN_MS = 1800;
export const TV_PRE_ACTION_THINK_MAX_MS = 2800;
export const TV_ANTI_JUMP_CUT_MIN_HOLD_MS = 1350;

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
    opts.preset === 'overhead_set_showcase' ||
    opts.preset === 'table_showcase_overhead' ||
    opts.preset === 'showdown_overhead' ||
    opts.preset === 'macro_felt' ||
    opts.preset === 'table_cam' ||
    opts.preset === 'table_focus'
  ) {
    return 'cam_b_overhead_felt';
  }
  // Strictly Straight-On 0° Iso Cams ONLY (matches Graphics' `resolveStageCameraRole` 1:1 — zero angled/wide padding!)
  if (
    opts.preset === 'iso_actor_0deg' ||
    opts.preset === 'rival_pan_iso' ||
    opts.preset === 'close_up_rival' ||
    opts.preset === 'eyes_over_cards'
  ) {
    return 'cam_a_iso_0deg';
  }
  return 'cam_d_wide_establish';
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
  | 'gin_knock_duel'
  | 'go_fish_1v1_steal'
  | 'crazy_1v1_climax'
  | 'rival_vs_rival_ask'
  | 'hearts_qspade_faceoff'
  | 'poker_allin_showdown'
  | 'poker_reraise_clash'
  | 'poker_hero_allin_runout'
  | 'poker_river_sweat';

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
  /** Explicit normalized split-screen layout for WebGL2 scissor pass (`auto` | `side_by_side` | `stacked`). */
  splitLayout?: SplitScreenLayout;
}

export type BroadcastNormalizedScissorRect = NormalizedViewportRect;

export interface BroadcastMultiFeedRectSolution {
  /** Normalized CSS top-left `[0..1]` rect of the live WebGL2 PiP video cutout (`07`). */
  pipWindowRectNorm: BroadcastNormalizedScissorRect;
  /** Normalized CSS top-left `[0..1]` rects of the two live WebGL2 Dual Rival TV monitor cutouts (`08`/`09`). */
  dualWindowRectsNorm: readonly [BroadcastNormalizedScissorRect, BroadcastNormalizedScissorRect];
}

/**
 * Single-Source-of-Truth Normalized Viewport Rect Solver (`solveBroadcastMultiFeedRects`):
 * Guarantees `0.0px` alignment drift between Graphics' WebGL2 scissor render targets
 * (`CinemaPostPipeline.renderWithOverlayFeeds`) and `BroadcastChrome`'s antique-brass TV bezels
 * across all modern phones (`390×844`, `412×915`, `448×998`, `844×390`, `915×412`, `998×448`) & `1280×800`!
 */
export function solveBroadcastMultiFeedRects(
  orientation: BroadcastOrientation,
  viewportWidth: number,
  viewportHeight: number,
): BroadcastMultiFeedRectSolution {
  const vw = Math.max(320, Number.isFinite(viewportWidth) && viewportWidth > 0 ? viewportWidth : 412);
  const vh = Math.max(320, Number.isFinite(viewportHeight) && viewportHeight > 0 ? viewportHeight : 915);
  const isDesktop = vw >= 960 && vh >= 600;
  const isCompactLandscape = orientation === 'landscape' && !isDesktop;

  const round4 = (n: number): number => Number(Math.max(0, Math.min(1, n)).toFixed(4));

  let pipW: number;
  let pipH: number;
  let pipX: number;
  let pipY: number;
  if (isDesktop) {
    pipW = Math.max(144, Math.min(182, Math.round(vw * 0.135)));
    pipH = Math.round(pipW * 0.78);
    pipX = vw - pipW - 18;
    pipY = 62;
  } else if (isCompactLandscape) {
    pipW = Math.max(108, Math.min(144, Math.round(vw * 0.145)));
    pipH = Math.max(82, Math.min(112, Math.round(vh * 0.25)));
    pipX = vw - pipW - 12;
    pipY = 58;
  } else {
    pipW = Math.max(88, Math.min(114, Math.round(vw * 0.255)));
    pipH = Math.round(pipW * 0.88);
    pipX = vw - pipW - 10;
    pipY = 54;
  }

  let monW: number;
  let monH: number;
  let monGap: number;
  let monTop: number;
  if (isDesktop) {
    monW = Math.round(vw * 0.27);
    monH = Math.round(vh * 0.275);
    monGap = 28;
    monTop = 58;
  } else if (isCompactLandscape) {
    monW = Math.round(vw * 0.29);
    monH = Math.max(76, Math.min(92, Math.round(vh * 0.21)));
    monGap = 18;
    monTop = 38;
  } else {
    monGap = 10;
    monW = Math.floor((vw - 24 - monGap) / 2);
    monH = Math.max(134, Math.min(216, Math.round(vh * 0.225)));
    monTop = 56;
  }
  const pairWidth = monW * 2 + monGap;
  const monLeft0 = Math.max(8, Math.round((vw - pairWidth) / 2));
  const monLeft1 = monLeft0 + monW + monGap;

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
  rectNorm?: BroadcastNormalizedScissorRect;
  askBanner?: {
    askerName: string;
    questionText: string;
    subline?: string | null;
    outcomeLabel?: string | null;
    outcomeTone?: 'hit' | 'miss' | 'pending';
  } | null;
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
  rectNorm?: BroadcastNormalizedScissorRect;
}

export interface BroadcastDualMonitorsState {
  active: boolean;
  gameId: GameId;
  promptTitle: string;
  promptSubtitle?: string | null;
  networkLabel?: string | null;
  tickerText?: string | null;
  feeds: readonly [BroadcastDualMonitorFeedItem, BroadcastDualMonitorFeedItem];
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
  /** Shallow-DOF background bokeh request on tight straight-on 0° rival cuts (`05`/`07`). */
  shallowDofBokeh?: boolean;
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
    hitstopMs: 115,
    followThroughMinMs: 1280,
    supportsCrossTableSocial: false,
    tensionBaseline01: 0.22,
    rivalCloseUpBlendMs: 320,
    rivalCloseUpHoldMs: 1180,
    chainedGlideBlendMs: 520,
    feltTrackBlendMs: 420,
    feltTrackHoldMs: 850,
    trackEveryPlayToFelt: false,
    macroShowcaseBlendMs: 420,
    macroShowcaseHoldMs: 2400,
    reactionCutawayBlendMs: 210,
    reactionCutawayHoldMs: 780,
    tensionClimaxLevel: 0.92,
  },
  hearts: {
    gameId: 'hearts',
    showVibe: 'Televised 4-Player WSOP Championship',
    showCode: 'HEARTS_WSOP',
    motionSignature: 'wsop_dread',
    preferredRoutineShot: 'rail_diagonal',
    microWinPreset: 'macro_felt',
    hitstopMs: 145,
    followThroughMinMs: 1320,
    supportsCrossTableSocial: true,
    tensionBaseline01: 0.28,
    rivalCloseUpBlendMs: 270,
    rivalCloseUpHoldMs: 1240,
    chainedGlideBlendMs: 330,
    feltTrackBlendMs: 240,
    feltTrackHoldMs: 520,
    trackEveryPlayToFelt: false,
    macroShowcaseBlendMs: 220,
    macroShowcaseHoldMs: 1380,
    reactionCutawayBlendMs: 210,
    reactionCutawayHoldMs: 760,
    tensionClimaxLevel: 0.94,
  },
  old_maid: {
    gameId: 'old_maid',
    showVibe: 'Intimate Psychological Face-Off',
    showCode: 'OLDMAID_NOIR',
    motionSignature: 'noir_tension',
    preferredRoutineShot: 'eyes_over_cards',
    microWinPreset: 'table_showcase_overhead',
    hitstopMs: 90,
    followThroughMinMs: 1450,
    supportsCrossTableSocial: true,
    tensionBaseline01: 0.34,
    rivalCloseUpBlendMs: 340,
    rivalCloseUpHoldMs: 1480,
    chainedGlideBlendMs: 400,
    feltTrackBlendMs: 260,
    feltTrackHoldMs: 580,
    trackEveryPlayToFelt: false,
    macroShowcaseBlendMs: 420,
    macroShowcaseHoldMs: 1480,
    reactionCutawayBlendMs: 240,
    reactionCutawayHoldMs: 800,
    tensionClimaxLevel: 0.85,
  },
  go_fish: {
    gameId: 'go_fish',
    showVibe: 'Expressive Social Parlor Show',
    showCode: 'GOFISH_HEIST',
    motionSignature: 'parlor_heist',
    preferredRoutineShot: 'cross_table_two_shot',
    microWinPreset: 'table_showcase_overhead',
    hitstopMs: 100,
    followThroughMinMs: 1580,
    supportsCrossTableSocial: true,
    tensionBaseline01: 0.16,
    rivalCloseUpBlendMs: 280,
    rivalCloseUpHoldMs: 1200,
    chainedGlideBlendMs: 340,
    feltTrackBlendMs: 240,
    feltTrackHoldMs: 640,
    trackEveryPlayToFelt: false,
    macroShowcaseBlendMs: 450,
    macroShowcaseHoldMs: 1620,
    reactionCutawayBlendMs: 220,
    reactionCutawayHoldMs: 740,
    tensionClimaxLevel: 0.78,
  },
  gin_rummy: {
    gameId: 'gin_rummy',
    showVibe: 'High-Stakes 1v1 Chess Match',
    showCode: 'GIN_CHESS',
    motionSignature: 'chess_caliper',
    preferredRoutineShot: 'eyes_over_cards',
    microWinPreset: 'macro_felt',
    hitstopMs: 130,
    followThroughMinMs: 1520,
    supportsCrossTableSocial: false,
    tensionBaseline01: 0.30,
    rivalCloseUpBlendMs: 380,
    rivalCloseUpHoldMs: 1420,
    chainedGlideBlendMs: 660,
    feltTrackBlendMs: 270,
    feltTrackHoldMs: 680,
    trackEveryPlayToFelt: false,
    macroShowcaseBlendMs: 280,
    macroShowcaseHoldMs: 1520,
    reactionCutawayBlendMs: 240,
    reactionCutawayHoldMs: 780,
    tensionClimaxLevel: 0.88,
  },
  crazy_eights: {
    gameId: 'crazy_eights',
    showVibe: 'Punchy Arcade-Parlor Swagger',
    showCode: 'CRAZY_SWAG',
    motionSignature: 'arcade_swagger',
    preferredRoutineShot: 'eyes_over_cards',
    microWinPreset: 'dramatic_low',
    hitstopMs: 105,
    followThroughMinMs: 1260,
    supportsCrossTableSocial: true,
    tensionBaseline01: 0.20,
    rivalCloseUpBlendMs: 230,
    rivalCloseUpHoldMs: 980,
    chainedGlideBlendMs: 420,
    feltTrackBlendMs: 200,
    feltTrackHoldMs: 480,
    trackEveryPlayToFelt: false,
    macroShowcaseBlendMs: 240,
    macroShowcaseHoldMs: 1320,
    reactionCutawayBlendMs: 190,
    reactionCutawayHoldMs: 680,
    tensionClimaxLevel: 0.82,
  },
  poker_holdem: {
    gameId: 'poker_holdem',
    showVibe: 'Televised WSOP / Triton Poker Championship',
    showCode: 'HOLDEM_WSOP',
    motionSignature: 'holdem_wsop',
    preferredRoutineShot: 'rail_diagonal',
    microWinPreset: 'table_showcase_overhead',
    hitstopMs: 140,
    followThroughMinMs: 1750,
    supportsCrossTableSocial: true,
    tensionBaseline01: 0.30,
    rivalCloseUpBlendMs: 420,
    rivalCloseUpHoldMs: 1100,
    chainedGlideBlendMs: 480,
    feltTrackBlendMs: 280,
    feltTrackHoldMs: 760,
    trackEveryPlayToFelt: false,
    macroShowcaseBlendMs: 0,
    macroShowcaseHoldMs: 1850,
    reactionCutawayBlendMs: 220,
    reactionCutawayHoldMs: 820,
    tensionClimaxLevel: 0.98,
  },
  blackjack: {
    gameId: 'blackjack',
    showVibe: 'Intimate Monte Carlo High-Roller Salon',
    showCode: 'BLACKJACK_VIP',
    motionSignature: 'blackjack_vip',
    preferredRoutineShot: 'steady_hero',
    microWinPreset: 'table_showcase_overhead',
    hitstopMs: 130,
    followThroughMinMs: 1680,
    supportsCrossTableSocial: false,
    tensionBaseline01: 0.26,
    rivalCloseUpBlendMs: 420,
    rivalCloseUpHoldMs: 1850,
    chainedGlideBlendMs: 480,
    feltTrackBlendMs: 260,
    feltTrackHoldMs: 720,
    trackEveryPlayToFelt: false,
    macroShowcaseBlendMs: 0,
    macroShowcaseHoldMs: 1800,
    reactionCutawayBlendMs: 210,
    reactionCutawayHoldMs: 780,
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
export const TV_RIVAL_PAN_MIN_HOLD_MS = 1_600;
/** Minimum protected hold on automatic Overhead Set/Pair/Book/Meld/War showcases so cards read clearly. */
export const TV_OVERHEAD_SET_MIN_HOLD_MS = 1_750;
/** Generous breathing hold for true 3D Split-Screen presentation moments. */
export const TV_SPLIT_SCREEN_HOLD_MS = 2_400;
/** Cooldown between routine Split-Screen moments so Split-Screen feels special (never wallpaper!). */
export const TV_SPLIT_SCREEN_COOLDOWN_MS = 9_000;
/** Number of calm human turns a resting player angle (`player_ots` / `side_duel_angle`) holds before rotating. */
export const TV_PLAYER_ANGLE_PERSIST_TURNS = 2;
export const PORTRAIT_RIVAL_MIN_HOLD_MS = TV_RIVAL_PAN_MIN_HOLD_MS;
export const PORTRAIT_RIVAL_MIN_HOLD_CINEMA_MS = 1_400;
export const REACTION_CUTAWAY_MIN_HOLD_MS = 750;
export const REACTION_CUTAWAY_MAX_HOLD_MS = 1_050;
export const REACTION_ROUTINE_COOLDOWN_MS = 1_100;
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

export const BANTER_MIN_HOLD_BEFORE_REPLACE_MS = 2_600;
export const NORMAL_PACE_HUMAN_CADENCE_SCALE = 1.55;
export const CPU_CARD_LAND_READ_MIN_MS = 900;
export const CPU_CARD_LAND_READ_MAX_MS = 1_200;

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
}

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
 * Enforces the Zero-Duplicate PiP Reaction Cam Law (`07`):
 * Hides PiP (`null`) whenever only 1 rival exists OR candidate matches main focus seat/mascot!
 */
export function resolveZeroDuplicatePipFeed(params: {
  candidate: Omit<BroadcastPipFeedState, 'active'> | null | undefined;
  mainSeatId?: string | null;
  mainMascotId?: MascotId | null;
  activeRivalCount?: number;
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
  return {
    ...params.candidate,
    active: true,
    mainSeatId: mainSeat,
    mainMascotId: mainMascot,
  };
}

/**
 * Enforces the Zero-Duplicate Dual Rival TV Monitors Law (`08`/`09`):
 * Deduplicates strictly by BOTH `seatId` AND `mascotId`, returning `null` unless 2 distinct rivals exist!
 */
export function resolveZeroDuplicateDualMonitors(
  feeds: readonly BroadcastDualMonitorFeedItem[] | null | undefined,
): readonly [BroadcastDualMonitorFeedItem, BroadcastDualMonitorFeedItem] | null {
  if (!feeds || feeds.length < 2) return null;
  const unique: BroadcastDualMonitorFeedItem[] = [];
  for (const item of feeds) {
    if (!isDistinctNonHumanRivalId(item.seatId)) continue;
    const collides = unique.some(
      (prev) => !areDistinctCharacters(prev.seatId, prev.mascotId, item.seatId, item.mascotId),
    );
    if (!collides) {
      unique.push({ ...item });
    }
    if (unique.length === 2) break;
  }
  return unique.length === 2 ? [unique[0], unique[1]] : null;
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
  private budgetActiveCamId: BroadcastControlRoomCameraId = 'cam_d_wide_establish';
  private budgetCamAMs = 0;
  private budgetCamBMs = 0;
  private budgetCamCMs = 0;
  private budgetCamDMs = 0;
  private budgetCutCount = 0;
  private budgetPreActionThinkHolds = 0;
  private budgetLastPreActionThinkMs = 0;
  private budgetWideUsedThisHand = false;
  private lastControlRoomBeatSeq = -1;
  private lastKnownActiveRivalCount = 2;
  private activeControlRoomThinkUntilMs = 0;
  private activeControlRoomThinkSeatId: string | null = null;
  private controlRoomIsoVariantCount = 0;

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
    // [Classic Mode Cleanliness] When user toggles Classic (`steady`), retire TV Multi-Feed overlays
    // (Dual Monitors, PiP Reaction Cam, Split-Screen) so the unobstructed 3D table + Classic Switcher Strip take over!
    if (this.prefs.cameraIntensity === 'steady') {
      this.dualMonitors = null;
      this.pipFeed = null;
      this.activeSplitScreen = null;
      this.lastGoFishPipFocusKey = '';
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
    const maxYawRad = resolveHeadTurnPovMaxYawRad(tc.orientation, effRivals);
    const pov = this.headTurnPov.glanceAt(target, nowMs, opts?.focusSeatOrId ?? null, maxYawRad);
    const isCenterTarget = target === 'felt_center' || target === 'hero_hand';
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
    if (
      nowMs !== undefined &&
      this.camera.directorOwned &&
      this.camera.activeUntilMs > 0 &&
      nowMs >= this.camera.activeUntilMs
    ) {
      if (
        this.activeViewMode === 'tv_broadcast' &&
        this.prefs.cameraIntensity !== 'steady' &&
        (this.camera.cutawayKind === 'overhead_felt_action' ||
          this.camera.cutawayKind === 'iso_actor_0deg' ||
          this.camera.cutawayKind === 'split_screen_duel' ||
          this.camera.cutawayKind === 'overhead_set_showcase' ||
          this.camera.cutawayKind === 'table_showcase_overhead' ||
          (this.camera.cutawayKind === 'close_up_rival' &&
            this.camera.shotRequest?.cameraLanguage === 'tv_control_room_cut'))
      ) {
        // [95/5 Zero-Flat-Full-Table Remake] NEVER drop back to `cutawayKind: null` (wide flat table!) when a
        // Phase-2 Control-Room shot expires in TV Broadcast mode — settle cleanly onto Steep Above-Table Overhead!
        const settleShot: BroadcastDirectorShotRequest = {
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
          cutawayKind: 'overhead_felt_action',
          directorOwned: true,
          focusSeatOrId: null,
          leanDeg: 0,
          activeUntilMs: 0,
          shotRequest: settleShot,
        };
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
      case 'table_showcase_overhead':
      case 'macro_felt':
      case 'table_cam':
        return 'CAM_4_OVERHEAD_SET';
      case 'side_duel_angle':
        return 'CAM_5_SIDE_DUEL';
      case 'player_ots':
        return 'CAM_2_PLAYER_OTS';
      case 'iso_actor_0deg':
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
      forceRotate?: boolean;
      preferredAngle?: 'player_ots' | 'side_duel_angle' | 'master_establishing' | 'iso_actor_0deg' | 'overhead_felt_action';
      blendMs?: number;
    },
    nowMs: number,
  ): BroadcastCameraDecision {
    // [rs_14_360_bj_rebet.png] The instant Blackjack returns to player_turn, immediately retire any lingering
    // `DEALER PEEK` chyron & peek lens glow so Hit/Stand/Double 2× never share screen with stale peek copy!
    if (req.gameId === 'blackjack') {
      this.clearDealerPeekOverlays();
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
    // [BUG-PLAY-SPLIT-01 P0] NEVER hold non-All-In-Runout `split_screen_duel` (like `poker_reraise_clash`
    // `RE-RAISE WAR!`) over Hero's active decision turn! Preempt immediately so Flop cards & `[Fold][Call][Raise]` stay live!
    if (this.activeSplitScreen?.active && !this.isHeroCommittedRunoutSplit()) {
      this.activeSplitScreen = null;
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
    // [95/5 Zero-Flat-Full-Table Remake + BUG-P2-G2-01 + BUG-RM4-05]:
    // - ALL 2P 1v1 Heads-Up games (`resolvedRivalCount <= 1`: Gin Rummy, Classic War, 2P Hold'em, 2P Old Maid, 2P Go Fish)
    //   across Portrait, Landscape & Desktop: Straight-On `0°` North rival Hero shot (`iso_actor_0deg`, `focusSeatOrId: 'north'`,
    //   `shallowDofBokeh: false`) matching `01b`/`02b`/`03c` — NEVER hide the lone opponent on an empty overhead carpet!
    // - ALL 3P–6P multi-seat tables (`resolvedRivalCount >= 2` across Portrait, Landscape & Desktop): Steep Above-Table
    //   Overhead (`overhead_felt_action`, `steepTableOnlyOverhead: true`) + live `0°` brass PiP reaction cam(s)
    //   (all 5 River board cards clear, ZERO awkward flat multi-animal bench row!).
    const useSingleRival0degHeroTurn = resolvedRivalCount <= 1;

    let chosen: 'player_ots' | 'side_duel_angle' | 'master_establishing' | 'iso_actor_0deg' | 'overhead_felt_action';
    if (req.preferredAngle) {
      chosen = req.preferredAngle;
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
        ? useSingleRival0degHeroTurn && !req.preferredAngle
          ? { shallowDofBokeh: false, bokehStrength01: 0 }
          : { shallowDofBokeh: true, bokehStrength01: 0.62 }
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

    const requestedMode: SplitScreenMode = req.splitMode ?? 'rival_vs_felt';
    const dedup = resolveZeroDuplicateSplitMode({
      requestedMode,
      primarySeatOrId: req.focusSeatOrId,
      primaryMascotId: req.primaryMascotId,
      secondarySeatOrId: req.secondaryFocusSeatOrId,
      secondaryMascotId: req.secondaryMascotId,
      activeRivalCount: req.activeRivalCount,
    });
    const mode: SplitScreenMode = dedup.mode;
    const isPokerHeroSweat =
      req.reason === 'poker_hero_allin_runout' ||
      req.reason === 'poker_river_sweat' ||
      (req.gameId === 'poker_holdem' && req.reason === 'poker_allin_showdown');
    if (mode === 'rival_vs_felt') {
      const eligibleTwoLeft =
        isPokerHeroSweat ||
        dedup.downgradedFromDuplicate ||
        (req.activeRivalCount === undefined
          ? req.gameId === 'classic_war' || req.gameId === 'gin_rummy'
          : req.activeRivalCount <= 1);
      // If caller explicitly passed identical seat/mascot for non-climax rival_vs_rival on 3+ rival table,
      // reject non-climax asks while cleanly allowing P0 climaxes to fall back to Rival vs. Hero Cards/Felt!
      if (!eligibleTwoLeft || (dedup.downgradedFromDuplicate && req.priority !== 'P0' && !isPokerHeroSweat)) {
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

    const isReraiseSkirmish = req.reason === 'poker_reraise_clash';
    const isInteractiveRiverSweat =
      req.reason === 'poker_river_sweat' && Boolean(req.sweatCueText);
    const baseHold = isReraiseSkirmish
      ? clamp(req.durationMs ?? 1500, 1150, 1750)
      : isInteractiveRiverSweat
        ? clamp(req.durationMs ?? 12000, 3200, 12000)
        : clamp(req.durationMs ?? TV_SPLIT_SCREEN_HOLD_MS, 2000, 3000);
    const holdMs = Math.round(
      clamp(
        baseHold * PACE_PRESET_MULTIPLIERS[this.prefs.pacePreset],
        isReraiseSkirmish ? 1050 : 1450,
        isReraiseSkirmish ? 1850 : isInteractiveRiverSweat ? 12000 : 3400,
      ),
    );
    const primarySeat = dedup.primarySeatOrId;
    const secondarySeat = dedup.secondarySeatOrId ?? undefined;
    // [BUG-PLAY-SPLIT-01 + q34_02 P0] NEVER force narrow `206px` vertical `side_by_side` razor strips on Portrait!
    // Leave `splitLayout` undefined (`'auto'`) across BOTH `rival_vs_rival` AND `rival_vs_felt` so Portrait (`vh > vw`)
    // ALWAYS stacks crisp top-over-bottom full-face panes (`stacked`) and Landscape/Desktop (`vw >= vh`) lays out
    // left-vs-right (`side_by_side`), synced 1:1 with WebGL2 across live Portrait <-> Landscape viewport rotations!
    const splitLayout: 'side_by_side' | 'stacked' | undefined = undefined;
    const shotRequest: BroadcastDirectorShotRequest = {
      preset: 'split_screen_duel',
      splitMode: mode,
      ...(splitLayout ? { splitLayout } : {}),
      focusSeatOrId: primarySeat,
      ...(secondarySeat ? { secondaryFocusSeatOrId: secondarySeat } : {}),
      yawOffsetRad: 0,
      cameraLanguage: 'tv_control_room_cut',
      shallowDofBokeh: true,
      blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
      holdMs,
    };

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

    // [BUG-VS1-01] Never allow bare unlabeled split-screens: derive a crisp TV headline/subheadline fallback per reason!
    const defaultHeadlineByReason: Record<SplitScreenDuelReason, { headline: string; subHeadline?: string }> = {
      poker_allin_showdown: { headline: 'ALL-IN', subHeadline: 'HEAD-TO-HEAD SHOWDOWN' },
      poker_hero_allin_runout: { headline: 'ALL-IN', subHeadline: 'HEAD-TO-HEAD RUNOUT' },
      poker_reraise_clash: { headline: 'RE-RAISE WAR', subHeadline: 'HEAD-TO-HEAD' },
      poker_river_sweat: { headline: 'RIVER SWEAT', subHeadline: 'FINAL CARD' },
      old_maid_final_two: { headline: 'FINAL DRAW', subHeadline: 'MATCH OR MAID!' },
      war_tie_duel: { headline: 'WAR CLASH', subHeadline: 'ROYAL SHOWDOWN' },
      gin_knock_duel: { headline: 'GIN SHOWDOWN', subHeadline: 'KNOCK & LAYOFFS' },
      go_fish_1v1_steal: { headline: 'HEAD-TO-HEAD', subHeadline: 'GO FISH STEAL' },
      crazy_1v1_climax: { headline: 'FINAL CARD', subHeadline: 'HEAD-TO-HEAD' },
      rival_vs_rival_ask: { headline: 'HEAD-TO-HEAD', subHeadline: 'RIVAL CLASH' },
      hearts_qspade_faceoff: { headline: 'Q♠ SHOWDOWN', subHeadline: 'HEARTS DANGER' },
    };
    const fallbackBanner = defaultHeadlineByReason[req.reason];
    const resolvedHeadline = req.headline?.trim() || fallbackBanner.headline;
    const resolvedSubHeadline = req.subHeadline?.trim() || (req.primaryName ? fallbackBanner.subHeadline ?? null : null);

    this.lastSplitScreenAtMs = nowMs;
    this.lastPortraitFocusSeatId = null;
    this.pipFeed = null;
    this.dualMonitors = null;
    this.protectedShotUntilMs = Math.max(this.protectedShotUntilMs, nowMs + holdMs);
    this.protectedMicroWinUntilMs = Math.max(this.protectedMicroWinUntilMs, nowMs + holdMs);
    this.activeSplitScreen = {
      active: true,
      mode,
      reason: req.reason,
      primarySeatOrId: primarySeat,
      secondarySeatOrId: secondarySeat ?? null,
      primaryMascotId: req.primaryMascotId ?? null,
      secondaryMascotId: mode === 'rival_vs_rival' ? (req.secondaryMascotId ?? null) : null,
      ...(req.gameId ? { gameId: req.gameId } : {}),
      headline: resolvedHeadline,
      subHeadline: resolvedSubHeadline,
      equityLabel: req.equityLabel ?? null,
      primaryTag: req.primaryTag ?? null,
      secondaryTag: req.secondaryTag ?? null,
      sweatCueText: req.sweatCueText ?? null,
      primaryName: req.primaryName ?? null,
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
      ...(splitLayout ? { splitLayout } : {}),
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
    if (this.getRemainingProtectedShotMs(nowMs) > 0) return false;
    if (nowMs < this.activeControlRoomThinkUntilMs) return false;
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

    // Tier 0: rock-steady Master Table reset (preserves classic_seated in steady mode!)
    if (req.tier === 0) {
      const isClassicSteady = this.prefs.cameraIntensity === 'steady';
      const shotRequest: DirectorShotRequest = isClassicSteady
        ? {
            preset: 'classic_seated',
            blendMs: req.blendMs ?? 280,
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
    const shotRequest: BroadcastDirectorShotRequest = {
      preset: 'rival_pan_iso',
      focusSeatOrId: req.focusSeatOrId,
      yawOffsetRad: 0,
      cameraLanguage: 'tv_control_room_cut',
      shallowDofBokeh: true,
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
      cutawayKind: 'rival_pan_iso',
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
      cutawayKind: 'rival_pan_iso',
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
    const isSideCornerSeat =
      req.seatCompass === 'west' ||
      req.seatCompass === 'east' ||
      req.seatCompass === 'west_near' ||
      req.seatCompass === 'west_far' ||
      req.seatCompass === 'east_near' ||
      req.seatCompass === 'east_far';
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

    // [04b Horseshoe Law + Gameplay live_05/live_06 Catch]:
    // 1. In Landscape/Desktop 6-Max Poker (`!isPortraitVp`), ALL 5 rivals + the full table are ALREADY symmetrically
    //    visible (`04b`). Never swing off-axis onto Shelldon/Hank/Gus/Cleo on betting/raise turns (which slices
    //    Glimmer in half & dumps 90% of the table off-screen!). Only Stare-Down or `forcePreemptProtected` Winner
    //    Ceremonies leave the dead-level horseshoe (All-In uses dedicated `split_screen_duel`!).
    // 2. In Portrait 6-Max Poker, never bury the entire table/board under a full-frame corner-seat torso (`east_near`
    //    Shelldon) on routine/raise turns — keep the table visible unless Stare-Down or `forcePreemptProtected`!
    if (
      req.gameId === 'poker_holdem' &&
      !req.forcePreemptProtected &&
      !this.stareDown?.active &&
      (!isPortraitVp || isSideCornerSeat)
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
        ? 'overhead_set_showcase'
        : isRoutineTrack || isWarRoyalOrNearMiss
          ? 'table_focus'
          : 'macro_felt';
    const cutawayKind: BroadcastCutawayKind =
      resolvedPreset === 'overhead_set_showcase' ? 'overhead_set_showcase' : 'macro_felt';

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
    const blendMs = TV_PROGRAM_BUS_HARD_CUT_MS;
    const shotRequest: BroadcastDirectorShotRequest = {
      preset: 'overhead_set_showcase',
      ...(req.focusSeatOrId ? { focusSeatOrId: req.focusSeatOrId } : {}),
      blendMs,
      holdMs,
    };

    this.activeSplitScreen = null;
    this.lastPortraitFocusSeatId = null;
    this.protectedShotUntilMs = Math.max(this.protectedShotUntilMs, nowMs + holdMs);
    this.protectedMicroWinUntilMs = Math.max(this.protectedMicroWinUntilMs, nowMs + holdMs);
    this.lastMicroWinReason = req.reason;
    this.lastMicroWinAtMs = nowMs;
    this.recordContinuityCut('overhead_set_showcase', blendMs, nowMs);
    this.camera = {
      ...this.camera,
      tier: 2,
      cutawayKind: 'overhead_set_showcase',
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
    const resolvedKind: BroadcastCutawayKind = isTwoPlayerDuel ? 'side_duel_angle' : 'rival_pan_iso';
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
      shallowDofBokeh: !isTwoPlayerDuel,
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

    // When two distinct non-human rivals interact cross-table (4P Go Fish Ask / Hearts face-off) and split-screen
    // cooldown is open, elevate cleanly into true WSOP `rival_vs_rival` 3D Split-Screen!
    if (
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
      req.reason === 'poker_reraise_clash';
    const isPokerBluffCaught = req.reason === 'poker_bluff_caught';
    const isPokerSplitPot = req.reason === 'poker_split_pot';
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
      // [BUG-PLAY-01 & BUG-P2-CLIP-05] Keep Dealer Peek cleanly on Cam B Overhead Felt (`overhead_felt_action`,
      // `gazePivotOnly: true`, `<= 950ms`) so Hector's ears NEVER clip off-screen mid-deal and Hero's + Dealer's
      // cards remain 100% legible for `[Hit][Stand][Double]`!
      this.audioBridge?.setCasinoSuspenseMode?.('blackjack_dealer_peek_suspense');
      const peekHoldMs = Math.min(950, Math.max(700, Math.round(totalHoldMs * 0.45)));
      const peekShot: BroadcastDirectorShotRequest = {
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
        shotRequest: peekShot,
      };
      this.accumulateCameraBudget(nowMs);
      decision = {
        accepted: true,
        reason: 'applied',
        tier: 1,
        cutawayKind: 'overhead_felt_action',
        directorOwned: true,
        shotRequest: peekShot,
        leanDeg: 0,
        cooldownRemainingMs: 0,
      };
    } else if (isPokerBluffCaught && (req.focusSeatOrId || isDistinctNonHumanRivalId(req.victimId))) {
      decision = this.requestReactionCutaway(
        {
          focusSeatOrId: req.focusSeatOrId ?? req.victimId ?? 'north',
          seatCompass: req.seatCompass,
          emotion: 'shock',
          priority: 'P0',
          gameId: 'poker_holdem',
          holdMs: Math.min(920, Math.max(760, Math.round(totalHoldMs * 0.5))),
        },
        nowMs,
      );
    } else if (isBlackjackDealerBust) {
      // Gameplay + Skeptic `b80bf3d8` 400ms Zero-Lock Cheer Law: wide `master_establishing` pull frames ALL
      // cheering tablemates + parallel payout arcs simultaneously, capping lock at 400ms so fast players can tap Rebet immediately!
      const bustHoldMs = Math.round(clamp(req.durationMs ?? 1250, 1050, 1650) * paceMul);
      decision = this.requestCameraShot(
        {
          tier: 2,
          priority: 'P0',
          cutawayKind: 'master_establishing',
          holdMs: bustHoldMs,
          blendMs: 360,
        },
        nowMs,
      );
      if (decision.accepted) {
        this.protectedMicroWinUntilMs = Math.max(this.protectedMicroWinUntilMs, nowMs + 400);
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
    } else if (isWildEight) {
      decision = this.requestFeltShowcaseFocus(
        {
          kind: 'dramatic_clash',
          durationMs: Math.max(1500, totalHoldMs),
          blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
          focusSeatOrId: req.focusSeatOrId,
        },
        nowMs,
      );
      if (decision.accepted && decision.shotRequest) {
        // Dead-level `0°` kinetic zoom punch on Wild-8 (zero crooked diagonal yaw skew!).
        decision.shotRequest.pitchOffsetRad = 0;
        decision.shotRequest.yawOffsetRad = 0;
        decision.shotRequest.zoomFactor = 1.09;
        decision.shotRequest.cameraLanguage = 'tv_control_room_cut';
        decision.shotRequest.blendMs = TV_PROGRAM_BUS_HARD_CUT_MS;
        this.protectedMicroWinUntilMs = Math.max(this.protectedMicroWinUntilMs, nowMs + totalHoldMs);
      }
    } else {
      const fovBoost = tier >= 3 ? -1 : 0;
      const requestedFov = isQSpade
        ? Math.max(33, 34 + fovBoost)
        : req.reason === 'hearts_broken'
          ? 36
          : isWarRoyal
            ? isPortrait
              ? 44
              : 38
            : undefined;
      decision = this.requestMacroCardShowcase(
        {
          reason: req.reason,
          gameId: req.gameId,
          durationMs: totalHoldMs,
          blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
          fov: requestedFov,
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
    // [BUG-RM1-03 95/5 Budget Lock] Do NOT reset `budgetWideUsedThisHand` on Hand 2+!
    // Hand 1 gets at most ONE <= 600ms opening establish; Hand 2+ opens directly on Steep Above-Table / 0° Iso (`>= 98%` Primary!).
    this.budgetWideUsedThisHand = true;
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
    if (Number.isFinite(this.budgetLastSampleAtMs) && nowMs > this.budgetLastSampleAtMs) {
      // Cap single-step delta at 5s so backgrounded browser tabs never skew airtime ratios.
      const deltaMs = Math.min(5000, nowMs - this.budgetLastSampleAtMs);
      // [BUG-RM3-12] Track 95/5 TV Control-Room budget ONLY while in `tv_broadcast` (never pollute `camDWideEstablishMs`
      // with intentional `head_turn_pov`, `overhead`, or `classic_seated` mode airtime!).
      if (this.prefs.cameraIntensity !== 'steady' && this.activeViewMode === 'tv_broadcast') {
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
    }
    if (Number.isFinite(this.budgetLastSampleAtMs) && currentCamId !== this.budgetActiveCamId) {
      this.budgetCutCount += 1;
    }
    this.budgetActiveCamId = currentCamId;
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
    return {
      totalTrackedMs: Math.round(total),
      camAIsoMs: Math.round(this.budgetCamAMs),
      camBOverheadFeltMs: Math.round(this.budgetCamBMs),
      camCSplitOrDualMs: Math.round(this.budgetCamCMs),
      camDWideEstablishMs: Math.round(this.budgetCamDMs),
      primaryControlRoomPct,
      wideEstablishPct,
      activeCameraId,
      cutCount: this.budgetCutCount,
      preActionThinkHoldsCount: this.budgetPreActionThinkHolds,
      lastPreActionThinkMs: Math.round(this.budgetLastPreActionThinkMs),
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
    // [BUG-PLAY-SPLIT-01 P0] Preempt non-All-In-Runout `split_screen_duel` (like `RE-RAISE WAR!`) immediately on Hero turn!
    if (req.isHeroDecision && this.activeSplitScreen?.active && !this.isHeroCommittedRunoutSplit()) {
      this.activeSplitScreen = null;
      this.protectedShotUntilMs = 0;
      this.protectedMicroWinUntilMs = 0;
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

    // Full-Remake `95/5` Anti-Flat-Full-Table Law: NEVER linger on wide flat full-table rows (`<= 5%` wide, `0%` mid-hand,
    // and `0%` wide in Blackjack so Dealer Iso / Steep Overhead stays locked!)
    // Redirect `wide_rare` straight to Cam B Steep Above-Table Overhead + live `0°` PiP!
    let effectiveKind: BroadcastControlRoomBeatKind = req.kind;
    if (
      effectiveKind === 'wide_rare' &&
      (req.gameId === 'blackjack' ||
        this.budgetWideUsedThisHand ||
        currentBudget.totalTrackedMs >= 3500 ||
        (currentBudget.totalTrackedMs > 0 &&
          currentBudget.wideEstablishPct >= TV_CONTROL_ROOM_WIDE_MAX_SHARE_PCT - 1))
    ) {
      effectiveKind = 'overhead_felt';
    }

    // [BUG-RM1-08] 4P Blackjack: NEVER cut main camera sideways onto empty-handed side tablemates (Cleo/Glimmer)
    // dumping the felt & Dealer cards off-screen! Keep main cam anchored on Steep Above-Table Felt (`overhead_felt`)
    // with the acting tablemate in live `0°` PiP; ONLY Dealer (`north`/`dealer`) gets main-cam `iso_actor_0deg`!
    const isDealerSeat =
      req.actorCompass === 'north' ||
      /dealer|^north$/i.test(String(req.actorSeatId ?? '').trim());
    if (req.gameId === 'blackjack' && effectiveKind === 'iso_actor_0deg' && !isDealerSeat) {
      effectiveKind = 'overhead_felt';
    }

    const ctrlRivalCount = req.activeRivalCount ?? this.lastKnownActiveRivalCount;
    // [BUG-RM4-05] ALL 2P 1v1 Heads-Up games (`ctrlRivalCount <= 1`: Gin Rummy, Classic War, 2P Hold'em, 2P Old Maid, 2P Go Fish)
    // across Portrait, Landscape & Desktop route Hero turns to Straight-On `0°` `iso_actor_0deg` (`focusSeatOrId: 'north'`, `02b`/`03c`)!
    // ALL 3P–6P multi-seat tables (`ctrlRivalCount >= 2`) route strictly to Steep Above-Table Overhead + live `0°` PiP!
    const useSingleRival0degHeroTurn = Boolean(req.isHeroDecision) && ctrlRivalCount <= 1;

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

    if (effectiveKind === 'iso_actor_0deg' && isDistinctNonHumanRivalId(req.actorSeatId)) {
      const rawThinkMs =
        typeof req.preActionThinkMs === 'number' && Number.isFinite(req.preActionThinkMs)
          ? clamp(req.preActionThinkMs, 0, TV_PRE_ACTION_THINK_MAX_MS * 1.4)
          : req.thinkingTier === 'routine'
            ? 320
            : TV_PRE_ACTION_THINK_MIN_MS;
      const defaultPostMs =
        req.thinkingTier === 'routine' ? 620 : req.thinkingTier === 'medium' ? 840 : 1020;
      const rawPostMs =
        typeof req.postActionHoldMs === 'number' && Number.isFinite(req.postActionHoldMs)
          ? clamp(req.postActionHoldMs, 480, 2200)
          : defaultPostMs;
      // [BUG-PLAY-TIMING-01] Keep routine Checks/Calls snappy (~850-1,000ms) instead of piling 1.4-4s delays
      // into a 65-second Hold'em slog, while preserving full `1.35s-2.4s` theatrical holds on medium/tank raises!
      const tierMinHoldMs =
        req.thinkingTier === 'routine'
          ? 850
          : req.thinkingTier === 'medium'
            ? 1120
            : TV_ANTI_JUMP_CUT_MIN_HOLD_MS;
      const totalHoldMs = Math.round(
        Math.max(tierMinHoldMs, rawThinkMs + rawPostMs * paceScale),
      );
      const focusSeatId = req.actorSeatId!.trim();
      this.controlRoomIsoVariantCount += 1;
      // Richer Up-Close Multi-Cam Variety: alternate tight waist-up `iso_actor_0deg` with ultra-intimate
      // `close_up_rival` on high-tension `'tank'` thinks (or every 3rd multi-seat CPU beat), keeping 100% `0°`!
      const useTightCloseUp =
        req.thinkingTier === 'tank' && this.controlRoomIsoVariantCount % 2 === 0;
      const isoPreset: 'iso_actor_0deg' | 'close_up_rival' = useTightCloseUp
        ? 'close_up_rival'
        : 'iso_actor_0deg';
      const shotRequest: BroadcastDirectorShotRequest = {
        preset: isoPreset,
        focusSeatOrId: focusSeatId,
        yawOffsetRad: 0,
        cameraLanguage: 'tv_control_room_cut',
        shallowDofBokeh: true,
        bokehStrength01: useTightCloseUp ? 0.72 : 0.62,
        thinkingHoldMs: Math.round(rawThinkMs),
        blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
        holdMs: totalHoldMs,
      };
      this.activeSplitScreen = null;
      this.dualMonitors = null;
      const isoPipSeatId = isDistinctNonHumanRivalId(req.reactionSeatId)
        ? req.reactionSeatId!.trim()
        : null;
      const isoPipMascot = isoPipSeatId ? (req.reactionMascotId ?? null) : null;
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
      const hasSecondRival =
        isDistinctNonHumanRivalId(req.reactionSeatId) &&
        req.reactionSeatId!.trim().toLowerCase() !== req.actorSeatId!.trim().toLowerCase();
      return this.requestSplitScreenDuel(
        {
          gameId: req.gameId,
          reason:
            req.gameId === 'old_maid'
              ? 'old_maid_final_two'
              : req.gameId === 'classic_war'
                ? 'war_tie_duel'
                : 'poker_allin_showdown',
          splitMode: hasSecondRival ? 'rival_vs_rival' : 'rival_vs_felt',
          focusSeatOrId: req.actorSeatId!.trim(),
          secondaryFocusSeatOrId: hasSecondRival ? req.reactionSeatId!.trim() : undefined,
          primaryMascotId: req.actorMascotId ?? undefined,
          secondaryMascotId: hasSecondRival ? (req.reactionMascotId ?? undefined) : undefined,
          durationMs: Math.max(1800, req.postActionHoldMs ?? 2400),
          forcePreemptProtected: req.forcePreemptProtected,
        },
        nowMs,
      );
    }

    if (effectiveKind === 'wide_rare') {
      this.activeControlRoomThinkUntilMs = 0;
      this.activeControlRoomThinkSeatId = null;
      const holdMs = Math.round(
        clamp(req.postActionHoldMs ?? 1450, TV_CONTROL_ROOM_WIDE_HOLD_MIN_MS, TV_CONTROL_ROOM_WIDE_HOLD_MAX_MS),
      );
      this.budgetWideUsedThisHand = true;
      const shotRequest: BroadcastDirectorShotRequest = {
        preset: 'master_establishing',
        yawOffsetRad: 0,
        cameraLanguage: 'tv_control_room_cut',
        blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
        holdMs,
      };
      this.activeSplitScreen = null;
      this.pipFeed = null;
      this.dualMonitors = null;
      this.camera = {
        ...this.camera,
        tier: 1,
        cutawayKind: 'master_establishing',
        directorOwned: true,
        focusSeatOrId: null,
        leanDeg: 0,
        activeUntilMs: nowMs + holdMs,
        shotRequest,
      };
      this.accumulateCameraBudget(nowMs);
      this.audioBridge?.setCameraPerspectiveMix?.('wide_establish', {
        seatOrId: null,
        mascotId: null,
        transitionMs: 60,
      });
      return {
        accepted: true,
        reason: 'applied',
        tier: 1,
        cutawayKind: 'master_establishing',
        directorOwned: true,
        shotRequest,
        leanDeg: 0,
        cooldownRemainingMs: 0,
      };
    }

    // Default / `overhead_felt` / `pip_react` -> Cam B TRUE Steep Above-Table Overhead (`58°–68°` table-only felt,
    // ZERO flat background row of animals!) + Live `~96×96` `0°` Brass PiP across BOTH Portrait AND Landscape/Desktop!
    this.activeControlRoomThinkUntilMs = 0;
    this.activeControlRoomThinkSeatId = null;
    const holdMs = req.isHeroDecision
      ? 0
      : Math.round(clamp(req.postActionHoldMs ?? 1600, TV_ANTI_JUMP_CUT_MIN_HOLD_MS, 3200) * paceScale);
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
    // [Full-Remake Steep Above-Table + PiP Law]:
    // Because Steep Above-Table `overhead_felt_action` (`steepTableOnlyOverhead: true`) frames pure tabletop/cards/chips
    // with ZERO seated background animals in the main pass, mounting a crisp straight-on `0°` Brass PiP reaction cam works
    // cleanly across Portrait, Landscape, AND Desktop with ZERO duplicate characters on screen!
    if (
      pipSeatId &&
      pipMascot &&
      pipName &&
      (req.activeRivalCount ?? this.lastKnownActiveRivalCount) >= 2
    ) {
      this.setPipReactionFeed(
        {
          seatId: pipSeatId,
          mascotId: pipMascot,
          name: pipName,
          statusLabel: req.reactionStatusLabel ?? 'WATCHING',
          mainSeatId: 'felt_overhead',
          mainMascotId: null,
          heartRateBpm: req.reactionHeartRateBpm ?? null,
        },
        {
          mainSeatId: 'felt_overhead',
          mainMascotId: null,
          activeRivalCount: req.activeRivalCount ?? this.lastKnownActiveRivalCount,
        },
      );
    } else if (effectiveKind === 'overhead_felt') {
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
    if (!this.camera.directorOwned) return 0;
    // [R6 P1 #1 + R7 r7_01 Rescue] Routine non-Stare-Down `rival_pan_iso` AND ANY 2-face `rival_vs_rival`
    // Split-Screen (`RE-RAISE WAR!` / uncalled AI shove) MUST yield in `0ms` the instant action reaches Hero
    // (`player_ots`) so `[Fold][Call][Raise]` NEVER floats over Glimmer's cards while Hero's hole cards are off-screen!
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
      this.chyron && this.chyron.gameId === 'blackjack' && /dealer\s+peek/i.test(this.chyron.badge),
    );
    const hadDealerIso = Boolean(
      this.camera.directorOwned &&
        this.camera.cutawayKind === 'rival_pan_iso' &&
        (this.camera.focusSeatOrId === 'dealer' || this.camera.focusSeatOrId === 'north'),
    );
    if (hadPeekChyron) {
      this.chyron = null;
      if (this.opticalPulse?.kind === 'gin_caliper_lock') {
        this.opticalPulse = null;
      }
      this.audioBridge?.setCasinoSuspenseMode?.('none');
    }
    // [BUG-PLAY-01] Immediately release Dealer Peek hold & zoom lock the millisecond Blackjack moves into Hero's turn!
    if (hadPeekChyron || hadDealerIso) {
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
    this.budgetPreActionThinkHolds = 0;
    this.budgetLastPreActionThinkMs = 0;
    this.budgetWideUsedThisHand = false;
    this.lastControlRoomBeatSeq = -1;
    this.lastKnownActiveRivalCount = 2;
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
    return this.tableCam.setOrientation(orientation, viewport);
  }

  // --- Banter & Chyron Orchestration ---

  private emitBanterVocalOnce(item: ActiveBanterItem | null): void {
    if (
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

  // --- On-Table Showdown & 1-Tap X-Ray Turning Point State ---

  public setShowdownState(state: BroadcastShowdownState | null): void {
    if (!state) {
      this.showdown = null;
      return;
    }
    // [BUG-MARATHON-01 & BUG-MARATHON-02] Immediately clear active PiP, Dual Monitors, and stale street
    // chyrons (`THE TURN · 4th Street live`) on settled hand/Showdown so PiP NEVER covers `Dealer 20` / `Dealer Soft 21`
    // and stale betting street banners NEVER linger over hand settlement!
    if (state.active) {
      this.pipFeed = null;
      this.dualMonitors = null;
      if (
        this.chyron &&
        (state.gameId === 'poker_holdem' ||
          state.gameId === 'blackjack' ||
          this.chyron.priority !== 'P0')
      ) {
        this.chyron = null;
      }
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
    if (this.opticalPulse && nowMs >= this.opticalPulse.expiresAtMs) {
      this.opticalPulse = null;
    }
    if (this.stareDown && nowMs >= this.stareDown.expiresAtMs) {
      this.stareDown = null;
      this.audioBridge?.stopStareDown?.();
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
      splitScreen:
        this.camera.directorOwned &&
        this.camera.cutawayKind === 'split_screen_duel' &&
        this.activeSplitScreen
          ? { ...this.activeSplitScreen }
          : null,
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
      pipFeed: (() => {
        if (
          !this.pipFeed ||
          !this.pipFeed.active ||
          this.showdown?.active ||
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
        );
        return {
          ...this.pipFeed,
          rectNorm: this.pipFeed.rectNorm ?? multiRects.pipWindowRectNorm,
        };
      })(),
      dualMonitors: (() => {
        if (
          !this.dualMonitors ||
          !this.dualMonitors.active ||
          this.showdown?.active ||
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
        );
        return {
          ...this.dualMonitors,
          feeds: [
            {
              ...this.dualMonitors.feeds[0],
              rectNorm: this.dualMonitors.feeds[0].rectNorm ?? multiRects.dualWindowRectsNorm[0],
            },
            {
              ...this.dualMonitors.feeds[1],
              rectNorm: this.dualMonitors.feeds[1].rectNorm ?? multiRects.dualWindowRectsNorm[1],
            },
          ] as const,
        };
      })(),
      cameraBudget: this.getCameraBudgetTelemetry(nowMs),
      cameraViewMode: this.activeViewMode,
      headTurnPov: this.activeViewMode === 'head_turn_pov' ? this.headTurnPov.getState() : null,
    };
  }

  /**
   * North Star `07`: Live WebGL2 `~96×96` PiP Reaction Cam Controller (`setPipReactionFeed`).
   * Enforces the Hard Zero-Duplicate Character Law: returns `null` (hiding PiP cleanly) whenever
   * `activeRivalCount <= 1` OR the watching rival matches the main focused seat/mascot!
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
    this.pipFeed = resolveZeroDuplicatePipFeed({
      candidate,
      mainSeatId: opts?.mainSeatId ?? this.camera.focusSeatOrId,
      mainMascotId: opts?.mainMascotId,
      activeRivalCount: opts?.activeRivalCount,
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
    const uniquePair = resolveZeroDuplicateDualMonitors(spec.feeds);
    if (!uniquePair) {
      this.dualMonitors = null;
      return null;
    }
    this.dualMonitors = {
      active: true,
      gameId: spec.gameId,
      promptTitle: spec.promptTitle,
      promptSubtitle: spec.promptSubtitle ?? null,
      networkLabel:
        spec.networkLabel ??
        (spec.gameId === 'go_fish' ? 'GFTV' : spec.gameId === 'old_maid' ? 'OMTV' : 'CPC TV'),
      tickerText: spec.tickerText ?? null,
      feeds: uniquePair,
    };
    return {
      ...this.dualMonitors,
      feeds: [{ ...this.dualMonitors.feeds[0] }, { ...this.dualMonitors.feeds[1] }],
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
    },
    nowMs = 0,
  ): BroadcastCameraDecision | null {
    if (!telemetry) {
      this.pipFeed = null;
      this.dualMonitors = null;
      this.audioBridge?.setTensionHeartbeatBpm?.(null);
      return null;
    }
    if (typeof telemetry.peakHeartRateBpm === 'number' && Number.isFinite(telemetry.peakHeartRateBpm)) {
      this.audioBridge?.setTensionHeartbeatBpm?.(telemetry.peakHeartRateBpm);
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
          const bioIdx = rec.actorSeatId
            ? (telemetry.rivalBiometrics ?? []).findIndex((b) => b.seatId === rec.actorSeatId)
            : -1;
          const totalR = (telemetry.rivalBiometrics ?? []).length;
          const inferredTarget: HeadTurnPovTargetKind =
            totalR <= 1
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
          return this.requestHeadTurnPovGlance(inferredTarget, nowMs, {
            focusSeatOrId: rec.actorSeatId ?? null,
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
      if (gfMon.mode === 'dual_target_select' && gfMon.rivals.length >= 2) {
        this.pipFeed = null;
        this.lastGoFishPipFocusKey = '';
        const firstTargetableIdx = gfMon.rivals.findIndex((r) => r.handCount > 0);
        const explicitSelected = opts?.selectedTargetSeatId?.trim() || null;
        const preservedSelected =
          !explicitSelected && this.dualMonitors?.active
            ? this.dualMonitors.feeds.find((f) => f.isSelected && f.isTargetable)?.seatId ?? null
            : null;
        const activeTargetSeatId =
          (explicitSelected && gfMon.rivals.some((r) => r.seatId === explicitSelected && r.handCount > 0)
            ? explicitSelected
            : null) ??
          (preservedSelected && gfMon.rivals.some((r) => r.seatId === preservedSelected && r.handCount > 0)
            ? preservedSelected
            : null) ??
          (firstTargetableIdx >= 0 ? gfMon.rivals[firstTargetableIdx].seatId : null);
        const formatRankPluralUpper = (rank: number): string => {
          if (rank === 14 || rank === 1) return 'ACES';
          if (rank === 13) return 'KINGS';
          if (rank === 12) return 'QUEENS';
          if (rank === 11) return 'JACKS';
          return `${rank}s`;
        };
        this.setDualMonitorFeeds({
          gameId: 'go_fish',
          promptTitle: gfMon.askBannerText || 'CHOOSE YOUR TARGET',
          promptSubtitle: 'GO FISH CHAMPIONSHIP',
          networkLabel: 'GFTV',
          tickerText: gfMon.espnCommentaryTicker || telemetry.espnTickerLine,
          feeds: gfMon.rivals.map((rv) => ({
            seatId: rv.seatId,
            mascotId: rv.mascotId,
            name: rv.name,
            subtitle: rv.title,
            statLine: `${rv.handCount} CARDS · ${rv.booksCompleted} BOOKS`,
            memoryClue:
              rv.lastSoughtRank !== undefined
                ? `LAST SOUGHT: ${formatRankPluralUpper(rv.lastSoughtRank)} · ${rv.suspicionMeter}`
                : `METER: ${rv.suspicionMeter}`,
            askButtonLabel: `ASK ${rv.name.toUpperCase()}`,
            isTargetable: rv.handCount > 0,
            isSelected: rv.handCount > 0 && rv.seatId === activeTargetSeatId,
          })),
        });
      } else if (gfMon.mode === 'tight_pip_ask') {
        this.dualMonitors = null;
        const watcher = gfMon.rivals.find((r) => r.isWatchingPip);
        // [VS1-FINAL-03 / p8_03b] Resolve the actual speaking/addressed rival for straight-on `0°` main camera focus:
        // - Rival asks Hero/Rival -> focus `gfMon.askerId` (e.g. Cleo, NEVER an empty 3P center window!)
        // - Hero asks Rival -> focus `gfMon.targetId` (e.g. Gus while Cleo watches in PiP!)
        const mainFocusSeatId = isDistinctNonHumanRivalId(gfMon.askerId)
          ? gfMon.askerId!.trim()
          : isDistinctNonHumanRivalId(gfMon.targetId)
            ? gfMon.targetId!.trim()
            : gfMon.rivals.find((r) => !r.isWatchingPip)?.seatId ?? null;
        const mainFocusIdx = mainFocusSeatId
          ? gfMon.rivals.findIndex((r) => r.seatId === mainFocusSeatId)
          : -1;
        const mainFocusRival = mainFocusIdx >= 0 ? gfMon.rivals[mainFocusIdx] : undefined;
        if (watcher) {
          const askBeatOutcome = gfMon.activeAskBeat?.outcome;
          const outcomeLabel =
            askBeatOutcome === 'gave_cards'
              ? `GAVE ${Math.max(1, gfMon.activeAskBeat?.count ?? 1)}×`
              : askBeatOutcome === 'go_fish'
                ? 'GO FISH!'
                : null;
          const outcomeTone: 'hit' | 'miss' | 'pending' =
            askBeatOutcome === 'gave_cards'
              ? 'hit'
              : askBeatOutcome === 'go_fish'
                ? 'miss'
                : 'pending';
          this.setPipReactionFeed(
            {
              seatId: watcher.seatId,
              mascotId: watcher.mascotId,
              name: watcher.name,
              statusLabel: `WATCHING · ${watcher.handCount}c`,
              mainSeatId: mainFocusSeatId ?? this.camera.focusSeatOrId ?? 'north',
              mainMascotId: mainFocusRival?.mascotId ?? null,
              heartRateBpm: watcher.heartRateBpm,
              askBanner:
                gfMon.askBannerText && gfMon.askerName
                  ? {
                      askerName: gfMon.askerName,
                      questionText: gfMon.askBannerText,
                      subline: gfMon.espnCommentaryTicker || null,
                      outcomeLabel,
                      outcomeTone,
                    }
                  : null,
            },
            {
              mainSeatId: mainFocusSeatId ?? this.camera.focusSeatOrId,
              mainMascotId: mainFocusRival?.mascotId ?? null,
              activeRivalCount: opts?.activeRivalCount ?? gfMon.rivals.length,
            },
          );
        } else {
          this.pipFeed = null;
        }
        const isHeroTapPondGoFish =
          gfMon.activeAskBeat?.outcome === 'go_fish' && !isDistinctNonHumanRivalId(gfMon.askerId);
        if (isHeroTapPondGoFish && mainFocusSeatId && mainFocusRival) {
          // [BUG-PLAY-GF-01] When Hero is told `"GO FISH!"` and must tap the Ocean/Draw Pond,
          // cut main camera to Steep Above-Table `overhead_felt_action` (`steepTableOnlyOverhead: true`) FIRST,
          // then attach live `0°` PiP + `"GO FISH!"` waveform askBanner so `requestControlRoomBeat` never overwrites it!
          const pondFocusKey = `pond|${gfMon.activeAskBeat?.seq ?? ''}|${mainFocusSeatId}`;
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
                actorSeatId: mainFocusSeatId,
                actorMascotId: mainFocusRival.mascotId,
                reactionSeatId: mainFocusSeatId,
                reactionMascotId: mainFocusRival.mascotId,
                reactionName: mainFocusRival.name,
                reactionStatusLabel: 'GO FISH!',
                reactionHeartRateBpm: mainFocusRival.heartRateBpm,
                isHeroDecision: true,
                activeRivalCount: opts?.activeRivalCount ?? gfMon.rivals.length,
                forcePreemptProtected: true,
              },
              nowMs,
            );
          }
          this.setPipReactionFeed(
            {
              seatId: mainFocusSeatId,
              mascotId: mainFocusRival.mascotId,
              name: mainFocusRival.name,
              statusLabel: 'GO FISH!',
              mainSeatId: 'felt_overhead',
              mainMascotId: null,
              heartRateBpm: mainFocusRival.heartRateBpm,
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
        if (mainFocusSeatId && isDistinctNonHumanRivalId(mainFocusSeatId)) {
          const askFocusKey = `${gfMon.activeAskBeat?.seq ?? ''}|${mainFocusSeatId}|${gfMon.soughtRank ?? ''}`;
          const needsCameraCut =
            askFocusKey !== this.lastGoFishPipFocusKey ||
            !this.camera.directorOwned ||
            this.camera.cutawayKind !== 'rival_pan_iso' ||
            this.camera.focusSeatOrId !== mainFocusSeatId;
          if (needsCameraCut) {
            this.lastGoFishPipFocusKey = askFocusKey;
            const inferredCompass: BroadcastSeatCompass =
              gfMon.rivals.length === 2
                ? mainFocusIdx === 0
                  ? 'west'
                  : 'east'
                : mainFocusIdx === 0
                  ? 'west'
                  : mainFocusIdx === 2
                    ? 'east'
                    : 'north';
            return this.requestRivalBroadcastFocus(
              {
                gameId: 'go_fish',
                focusSeatOrId: mainFocusSeatId,
                seatCompass: inferredCompass,
                isDramatic: true,
                forcePreemptProtected: true,
                holdMs: Math.max(2200, gfMon.cpuAskDwellMs || 2400),
              },
              nowMs,
            );
          }
        }
        // Plate 07 Tight+PiP Ask owns the camera cleanly across frames — do NOT fall through to Step 4 `pip_react`!
        return null;
      } else {
        this.pipFeed = null;
        this.dualMonitors = null;
        this.lastGoFishPipFocusKey = '';
      }
    } else {
      // [BUG-NS-SWEEP1-BCAST-03] Clear Dual Monitors outside Go Fish; keep Cam B Overhead PiP alive when
      // Phase-2 `recommendedCameraBeat` drives a live reaction PiP!
      this.dualMonitors = null;
      this.lastGoFishPipFocusKey = '';
      if (!telemetry.recommendedCameraBeat) {
        this.pipFeed = null;
      }
    }

    // 4. Phase-2 4-Beat Straight-On `0°` Multi-Camera Control Room (`recommendedCameraBeat` across ALL 8 games):
    // Respect player manual seat cue overrides (`manualFocusSeat`) AND Old Maid Hero donor-pluck flow
    // (owned by Section 9 `eyes_over_cards` with manual-cue guard — `[BUG-032]` Test 13!).
    const recBeat = telemetry.recommendedCameraBeat;
    const isOldMaidHeroDonorBeat =
      recBeat?.reason === 'old_maid_hero_pluck_donor_iso' ||
      (opts?.gameId === 'old_maid' && opts?.isHumanTurn === true && recBeat?.kind === 'iso_actor_0deg');
    const canPreemptReraiseSplitForHero = Boolean(
      opts?.isHumanTurn === true && this.activeSplitScreen?.active && !this.isHeroCommittedRunoutSplit(),
    );
    if (
      recBeat &&
      !opts?.manualFocusSeat &&
      !isOldMaidHeroDonorBeat &&
      (!this.activeSplitScreen?.active || canPreemptReraiseSplitForHero) &&
      !this.dualMonitors?.active
    ) {
      const biometrics = telemetry.rivalBiometrics ?? [];
      const actorBio = recBeat.actorSeatId
        ? biometrics.find((b) => b.seatId === recBeat.actorSeatId)
        : undefined;
      const explicitReactionSeatId = isDistinctNonHumanRivalId(recBeat.reactionSeatId)
        ? recBeat.reactionSeatId!.trim()
        : null;
      const reactionBio = explicitReactionSeatId
        ? biometrics.find((b) => b.seatId === explicitReactionSeatId)
        : undefined;
      // [BUG-P2-S21-01 & BUG-P2-G1-01 Root-Cause Fix]
      // 1. NEVER pair a fallback `inferredReactionBio.seatId` (e.g. Gus) with an unverified `recBeat.reactionName` (e.g. Sunny)!
      // 2. On Wide/Landscape/3P Hero Turns, downgrade CPU `iso_actor_0deg` -> `overhead_felt` so Hero's cards stay playable;
      //    on Portrait Hero Turns with a North seat (`!isWide && activeRivals !== 2`), `requestControlRoomBeat`'s
      //    `usePortrait02bHeroTurn` branch routes cleanly to `iso_actor_0deg` (`focusSeatOrId: 'north'`) matching `02b_TARGET`!
      const syncRivalCount = opts?.activeRivalCount ?? this.lastKnownActiveRivalCount;
      // [BUG-RM4-05] Keep 2P 1v1 Heads-Up (`syncRivalCount <= 1`) on Straight-On `0°` `iso_actor_0deg` across ALL
      // viewports (Portrait/Landscape/Desktop `02b`/`03c`); downgrade 3P–6P Hero turns (`syncRivalCount >= 2`) to Steep Overhead + PiP!
      const effectiveRecKind: BroadcastControlRoomBeatKind =
        opts?.isHumanTurn === true &&
        recBeat.kind === 'iso_actor_0deg' &&
        syncRivalCount >= 2
          ? 'overhead_felt'
          : recBeat.kind;
      const isBlackjackPreDealBetting =
        opts?.gameId === 'blackjack' && /betting|pre_deal|wager/i.test(String(recBeat.reason ?? ''));
      const inferredReactionBio =
        !isBlackjackPreDealBetting &&
        !explicitReactionSeatId &&
        (effectiveRecKind === 'overhead_felt' || effectiveRecKind === 'pip_react')
          ? actorBio ?? biometrics[0]
          : undefined;
      const resolvedReactionSeatId = isBlackjackPreDealBetting
        ? null
        : explicitReactionSeatId ?? inferredReactionBio?.seatId ?? null;
      const resolvedReactionMascot = explicitReactionSeatId
        ? (recBeat.reactionMascotId ?? reactionBio?.mascotId ?? null)
        : (inferredReactionBio?.mascotId ?? null);
      const resolvedReactionName = explicitReactionSeatId
        ? (recBeat.reactionName ?? resolveMascotDisplayName(resolvedReactionMascot))
        : resolveMascotDisplayName(resolvedReactionMascot);
      const resolvedReactionBpm =
        resolvedReactionSeatId && typeof telemetry.heartRateBpmBySeat?.[resolvedReactionSeatId] === 'number'
          ? telemetry.heartRateBpmBySeat[resolvedReactionSeatId]
          : (reactionBio ?? inferredReactionBio)?.heartRateBpm ?? null;
      return this.requestControlRoomBeat(
        {
          kind: effectiveRecKind,
          gameId: opts?.gameId,
          actorSeatId: recBeat.actorSeatId ?? null,
          actorMascotId: actorBio?.mascotId ?? null,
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
            (effectiveRecKind === 'overhead_felt' && !isDistinctNonHumanRivalId(recBeat.actorSeatId)),
        },
        nowMs,
      );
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
      durationMs?: number;
    },
    nowMs: number,
  ): BroadcastCameraDecision {
    this.lastPortraitFocusSeatId = null;
    this.pipFeed = null;
    this.dualMonitors = null;
    this.activeSplitScreen = null;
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

    // [Gameplay rmq10_c5_02 Showdown Winner Lock]: Hold the winning rival's Straight-On `0°` Iso
    // (`holdMs: 0`, `activeUntilMs: 0`) for the ENTIRE Showdown until `[Deal Next Hand]` so a 2.4s timer
    // NEVER expires back onto a folded North rival (`Glimmer`) while `GUS WINS $1,040` is on screen!
    if (
      !req.isHeroWinner &&
      !req.isPushOrSplit &&
      !req.preferTableShowcase &&
      isDistinctNonHumanRivalId(req.winnerSeatOrId)
    ) {
      const winnerId = req.winnerSeatOrId!.trim();
      const shotRequest: BroadcastDirectorShotRequest = {
        preset: 'iso_actor_0deg',
        focusSeatOrId: winnerId,
        yawOffsetRad: 0,
        cameraLanguage: 'tv_control_room_cut',
        shallowDofBokeh: true,
        bokehStrength01: 0.55,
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

    const showcaseShot: BroadcastDirectorShotRequest = {
      preset: 'overhead_felt_action',
      yawOffsetRad: 0,
      cameraLanguage: 'tv_control_room_cut',
      steepTableOnlyOverhead: true,
      shallowDofBokeh: false,
      bokehStrength01: 0,
      blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
      holdMs: 0,
      ...(isDistinctNonHumanRivalId(req.winnerSeatOrId)
        ? { focusSeatOrId: req.winnerSeatOrId!.trim() }
        : {}),
    };
    this.camera = {
      ...this.camera,
      tier: 2,
      cutawayKind: 'overhead_felt_action',
      directorOwned: true,
      focusSeatOrId: isDistinctNonHumanRivalId(req.winnerSeatOrId) ? req.winnerSeatOrId!.trim() : null,
      leanDeg: 0,
      activeUntilMs: 0,
      shotRequest: showcaseShot,
    };
    this.recordContinuityCut('overhead_felt_action', TV_PROGRAM_BUS_HARD_CUT_MS, nowMs);
    this.accumulateCameraBudget(nowMs);
    return {
      accepted: true,
      reason: 'applied',
      tier: 2,
      cutawayKind: 'overhead_felt_action',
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
  audioBridge?: BroadcastAudioBridge | null;
  onBeatLeaseExpired?: (beatId: string) => void;
}): BroadcastDirector {
  return new BroadcastDirector(opts);
}
