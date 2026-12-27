import type {
  Card,
  GameId,
  HandednessMode,
  MascotId,
  RivalActiveVisualTell,
  RivalEmotionalReactionId,
  RivalEmotionalReactionSpec,
  SeatCompass6Max,
} from '../core/types';
import { MASCOTS_CATALOG } from '../core/catalog';
import {
  formatSeatBankStatusPill,
  getBroadcastDebtStoryline,
  type BroadcastDebtStoryline,
  type ClubBankActorId,
  type ClubBankLedgerState,
  type LiveMidMatchPurseTension,
} from '../core/clubBankLedger';
import {
  resolveVictoryCelebrationPlan,
  type VictoryCelebrationPlan,
} from '../core/victoryCelebrations';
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
  type ActionStatementTone,
  type BroadcastOddsMode,
  type BroadcastPacePreset,
  type BroadcastStyleId,
  type ClutchDramaReason,
  type ClutchDramaSpec,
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
  // Stage 8 2-Camera Lock (`TV Broadcast` default vs `Table View` `classic_seated`):
  if (
    tableCamActive ||
    cameraIntensity === 'steady' ||
    cameraMode === 'classic' ||
    cameraMode === 'classic_seated' ||
    cameraMode === 'head_turn_pov' ||
    cameraMode === 'pov' ||
    cameraMode === 'topdown' ||
    cameraMode === 'overhead'
  ) {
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
  readonly headYawRad: number;
  readonly headPitchRad: number;
  readonly headRollRad: number;
  readonly turnDurationMs: number;
  readonly fixedEyeAnchor: true;
  readonly updatedAtMs: number;
}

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
  return orientation === 'portrait'
    ? isTwoPlayer
      ? HEAD_TURN_POV_PORTRAIT_2P_MAX_YAW_RAD
      : HEAD_TURN_POV_PORTRAIT_MULTI_MAX_YAW_RAD
    : isTwoPlayer
      ? HEAD_TURN_POV_LANDSCAPE_2P_MAX_YAW_RAD
      : HEAD_TURN_POV_MAX_YAW_RAD;
}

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
  private readonly rest: HeadTurnPovState = {
    active: false,
    targetKind: 'hero_hand',
    focusSeatOrId: null,
    headYawRad: 0,
    headPitchRad: -0.18,
    headRollRad: 0,
    turnDurationMs: 360,
    fixedEyeAnchor: true,
    updatedAtMs: 0,
  };
  public getState(): HeadTurnPovState { return { ...this.rest }; }
  public setActive(_active: boolean, nowMs: number): HeadTurnPovState { return { ...this.rest, updatedAtMs: nowMs }; }
  public glanceAt(_targetKind: HeadTurnPovTargetKind, nowMs: number): HeadTurnPovState { return { ...this.rest, updatedAtMs: nowMs }; }
  public applyManualLook(_dy: number, _dp: number, nowMs: number): HeadTurnPovState { return { ...this.rest, updatedAtMs: nowMs }; }
}

export type Stage5ShotPreset =
  | 'chip_rail_macro'
  | 'card_laydown_overhead'
  | 'war_4th_card_split'
  | 'room_establisher_brief'
  | 'calm_tell_closeup'
  | 'wsop_rail_holecam';

export type BroadcastTransitionKind =
  | 'straight_cut'
  | 'graphic_bar_wipe'
  | 'split_slide_in'
  | 'shutter_blink'
  | 'tag_slide_out'
  | 'light_slash';

export type BroadcastHeroParticipationState =
  | 'active'
  | 'spectating_folded'
  | 'spectating_allin'
  | 'spectating_cleared'
  | 'showdown';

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

export type BroadcastEightCamId =
  | 'cam_1_iso_0deg'
  | 'cam_2_overhead_pip'
  | 'cam_3_split_screen'
  | 'cam_4_dual_table_watch'
  | 'cam_5_table_rail_pot'
  | 'cam_6_macro_card_reveal'
  | 'cam_7_head_turn_pov'
  | 'cam_8_showdown_package';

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

export type BroadcastControlRoomCameraId =
  | 'cam_a_iso_0deg'
  | 'cam_b_overhead_felt'
  | 'cam_c_split_or_dual'
  | 'cam_d_wide_establish';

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
  preActionThinkMs?: number;
  thinkingTier?: PreActionThinkTier;
  postActionHoldMs?: number;
  beatSeq?: number;
  activeRivalCount?: number;
  isHeroDecision?: boolean;
  splitReason?: SplitScreenDuelReason;
  splitLayout?: SplitScreenLayout;
  splitHeadline?: string | null;
  splitSubHeadline?: string | null;
  splitPrimaryTag?: string | null;
  splitSecondaryTag?: string | null;
  triggerDiagonalSplit?: boolean;
  actionStampLabel?: string | null;
  blackjackPhase?: string | null;
  forcePreemptProtected?: boolean;
}

export interface BroadcastCameraBudgetTelemetry {
  totalTrackedMs: number;
  camAIsoMs: number;
  camBOverheadFeltMs: number;
  camCSplitOrDualMs: number;
  camDWideEstablishMs: number;
  primaryControlRoomPct: number;
  wideEstablishPct: number;
  camAIsoPct: number;
  camBOverheadPct: number;
  camCSplitOrDualPct: number;
  camDWidePct: number;
  fourBandBalanced: boolean;
  splitActivations: number;
  activeCameraId: BroadcastControlRoomCameraId;
  activeEightCamId?: BroadcastEightCamId;
  distinctCamerasUsed?: readonly BroadcastEightCamId[];
  distinctCamerasCount?: number;
  cutCount: number;
  preActionThinkHoldsCount: number;
  lastPreActionThinkMs: number;
  stickyStageActive?: boolean;
  stickyHoldRemainingMs?: number;
  midTurnRoutineCutCount?: number;
  goFishTwoBeatTransitions?: number;
  monitorsTeardownCount?: number;
  routineCameraFlipCount?: number;
}

export const STAGE6_STICKY_STAGE_HOLD_MS = 8000;

export const TV_CONTROL_ROOM_WIDE_MAX_SHARE_PCT = 5;
export const TV_CONTROL_ROOM_WIDE_HOLD_MIN_MS = Math.min(450, WIDE_RARE_MAX_HOLD_MS);
export const TV_CONTROL_ROOM_WIDE_HOLD_MAX_MS = Math.min(600, WIDE_RARE_MAX_HOLD_MS);
export const TV_PRE_ACTION_THINK_MIN_MS = 1250;
export const TV_PRE_ACTION_THINK_TANK_MIN_MS = 2600;
export const TV_PRE_ACTION_THINK_MAX_MS = 3800;
export const TV_ANTI_JUMP_CUT_MIN_HOLD_MS = 1650;

export function classifyControlRoomCameraId(opts: {
  preset?: DirectorShotPreset | BroadcastCutawayKind | null;
  splitActive?: boolean;
  dualMonitorsActive?: boolean;
  tableCamActive?: boolean;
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

export function isBoringFillerStatCard(
  stat: { eyebrow?: string | null; headline?: string | null; kind?: string | null } | null | undefined,
): boolean {
  if (!stat) return true;
  const combined = `${String(stat.eyebrow ?? '')} ${String(stat.headline ?? '')}`.replace(/\s+/g, ' ').trim();
  if (!combined) return true;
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

export type BroadcastDiagonalCutLineNorm = DiagonalSplitCutLine;

export type BroadcastDiagonalSplitStyle = TvSplitVariant;

export function getDefaultTvBroadcastStyleForGame(
  _gameId: GameId | undefined,
  _handRotationIndex = 0,
): TvBroadcastStyleId {
  return 'sports_network_live';
}

export function getDefaultTelevisedStyleForGame(
  _gameId: GameId | undefined,
  _handRotationIndex = 0,
): TelevisedBroadcastStyleId {
  return 'championship_wsop';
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

export function getDefaultTvChannelForGame(gameId: GameId | undefined): TvChannelIdentity {
  switch (gameId) {
    case 'poker_holdem':
      return { code: "HOLD'EM LIVE", title: 'MAIN TABLE', accent: 'cobalt' };
    case 'blackjack':
      return { code: 'BLACKJACK', title: 'HIGH LIMIT', accent: 'emerald' };
    case 'classic_war':
      return { code: 'CLASH', title: 'FIGHT NIGHT', accent: 'crimson' };
    case 'hearts':
      return { code: 'HEARTS', title: 'CHAMPIONSHIP', accent: 'crimson' };
    case 'go_fish':
      return { code: 'GO FISH', title: 'STUDIO LIVE', accent: 'cobalt' };
    case 'old_maid':
      return { code: 'OLD MAID', title: 'SUSPENSE LIVE', accent: 'gold' };
    case 'gin_rummy':
      return { code: 'GIN RUMMY', title: 'MASTER DUEL', accent: 'emerald' };
    case 'crazy_eights':
      return { code: 'CRAZY EIGHTS', title: 'SHOWTIME', accent: 'gold' };
    default:
      return { code: 'THE CLASSICS', title: 'LIVE TABLE', accent: 'gold' };
  }
}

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
  // Stage 8 `[S8-BASE-09]`: Cap ALL Portrait diagonal split endpoints strictly `y <= 0.44` so community/tabletop cards never get sliced!
  if (style === 'slash_back') {
    return isPortrait ? { x0: 0, y0: 0.40, x1: 1, y1: 0.44 } : { x0: 0.46, y0: 0, x1: 0.54, y1: 1 };
  }
  if (style === 'asymmetric_65_35') {
    return isPortrait ? { x0: 0, y0: 0.44, x1: 1, y1: 0.40 } : { x0: 0.60, y0: 0, x1: 0.52, y1: 1 };
  }
  if (style === 'even_50_50') {
    return isPortrait ? { x0: 0, y0: 0.43, x1: 1, y1: 0.43 } : { x0: 0.51, y0: 0, x1: 0.49, y1: 1 };
  }
  if (isPortrait) {
    return { x0: 0, y0: 0.44, x1: 1, y1: 0.40 };
  }
  return getDefaultDiagonalCutLine(aspect);
}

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
  primaryTag?: string | null;
  secondaryTag?: string | null;
  sweatCueText?: string | null;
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
  spectatorXRayCards?: readonly string[];
  splitLayout?: SplitScreenLayout;
  diagonalCutLineNorm?: BroadcastDiagonalCutLineNorm | null;
  diagonalStyle?: BroadcastDiagonalSplitStyle;
  triptychSeatIds?: [string, string] | null;
  dismissible?: boolean;
  protectedHoldUntilMs?: number;
}

export type BroadcastNormalizedScissorRect = NormalizedViewportRect;

export interface BroadcastSafeAreaInsets {
  safeTopPx?: number;
  corniceBottomPx?: number;
  safeBottomPx?: number;
  bottomRailHeightPx?: number;
  safeLeftPx?: number;
  safeRightPx?: number;
}

export interface BroadcastActionStampState {
  active: boolean;
  actorName: string;
  actionText: string;
  seatId?: string | null;
  tone?: 'gold' | 'emerald' | 'crimson' | 'neutral';
  expiresAtMs: number;
}

export interface BroadcastMultiFeedRectSolution {
  pipWindowRectNorm: BroadcastNormalizedScissorRect;
  dualWindowRectsNorm: readonly [BroadcastNormalizedScissorRect, BroadcastNormalizedScissorRect];
  tripleWindowRectsNorm: readonly [
    BroadcastNormalizedScissorRect,
    BroadcastNormalizedScissorRect,
    BroadcastNormalizedScissorRect,
  ];
  quadWindowRectsNorm: readonly [
    BroadcastNormalizedScissorRect,
    BroadcastNormalizedScissorRect,
    BroadcastNormalizedScissorRect,
    BroadcastNormalizedScissorRect,
  ];
  quintWindowRectsNorm: readonly [
    BroadcastNormalizedScissorRect,
    BroadcastNormalizedScissorRect,
    BroadcastNormalizedScissorRect,
    BroadcastNormalizedScissorRect,
    BroadcastNormalizedScissorRect,
  ];
  cornerLoupesRectsNorm: readonly [BroadcastNormalizedScissorRect, BroadcastNormalizedScissorRect];
  redzoneMosaicRectsNorm: readonly [
    BroadcastNormalizedScissorRect,
    BroadcastNormalizedScissorRect,
    BroadcastNormalizedScissorRect,
    BroadcastNormalizedScissorRect,
  ];
  redzoneMosaicThreeRectsNorm: readonly [
    BroadcastNormalizedScissorRect,
    BroadcastNormalizedScissorRect,
    BroadcastNormalizedScissorRect,
  ];
}

export function solveBroadcastMultiFeedRects(
  orientation: BroadcastOrientation,
  viewportWidth: number,
  viewportHeight: number,
  insets?: BroadcastSafeAreaInsets | null,
): BroadcastMultiFeedRectSolution {
  const vw = Math.max(320, Number.isFinite(viewportWidth) && viewportWidth > 0 ? viewportWidth : 448);
  const vh = Math.max(320, Number.isFinite(viewportHeight) && viewportHeight > 0 ? viewportHeight : 998);
  const isDesktop = vw >= 960 && vh >= 600;
  // Stage 10 Extension (`824x738` tablet/webview fix): ONLY short phone landscape (`vh < 540`) uses
  // compact strip monitors; tall `vh >= 540` webviews get spacious full-height monitors (zero footer slice!).
  const isCompactLandscape = orientation === 'landscape' && vh < 540;
  const isTabletWebview = !isDesktop && !isCompactLandscape && vw >= 620 && vh >= 540;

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
    pipW = Math.max(256, Math.min(272, Math.round(vw * 0.208)));
    pipH = Math.round(pipW * 0.75);
    pipX = Math.max(12, vw - pipW - Math.max(18, safeRightPx + 12));
    pipY = Math.min(Math.max(66 + safeTopPx, desktopCorniceBottom + 8), Math.max(66 + safeTopPx, vh - pipH - safeBottomPx - 92));
  } else if (isCompactLandscape) {
    pipW = Math.max(196, Math.min(216, Math.round(vw * 0.215)));
    pipH = Math.round(pipW * 0.75);
    pipX = Math.max(10, vw - pipW - Math.max(12, safeRightPx + 10));
    pipY = Math.min(Math.max(60 + safeTopPx, landscapeCorniceBottom + 10), Math.max(60 + safeTopPx, vh - pipH - safeBottomPx - 46));
  } else {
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
    monH = Math.max(154, Math.min(168, Math.round(vh * 0.205)));
    monW = Math.min(Math.round(vw * 0.23), Math.round(monH * 1.34));
    monGap = 20;
    monTop = Math.max(52, desktopCorniceBottom);
  } else if (isTabletWebview) {
    monGap = 14;
    monW = Math.min(340, Math.floor((vw - 36 - monGap) / 2));
    monH = Math.max(176, Math.min(206, Math.round(vh * 0.26)));
    monTop = Math.max(54, desktopCorniceBottom + 2);
  } else if (isCompactLandscape) {
    // Stage 10E + Stage 13 Chunk 1: Full-head 915x412 2-Up monitors (`h = 100px / 0.243 >= 0.24`,
    // `top = 28 -> bot = 128px`, tucked +4px higher to expand vertical tabletop felt room!)
    monH = vh <= 420 ? 100 : 108;
    monGap = 14;
    monW = Math.min(254, Math.floor((vw - 168 - safeLeftPx - safeRightPx - monGap) / 2));
    monTop = safeTopPx > 0 ? Math.max(32 + safeTopPx, Math.min(landscapeCorniceBottom + 2, 40 + safeTopPx)) : 28;
  } else {
    monGap = 10;
    const availW = Math.max(280, vw - 22 - safeLeftPx - safeRightPx);
    monW = Math.floor((availW - monGap) / 2);
    monH = Math.max(158, Math.min(Math.round(vh * 0.264), Math.round(monW * 1.26)));
    monTop = Math.max(58, portraitCorniceBottom + 6);
  }
  const pairWidth = monW * 2 + monGap;
  const monLeft0 = Math.max(
    8 + safeLeftPx,
    Math.min(vw - 8 - safeRightPx - pairWidth, Math.round((vw - pairWidth) / 2)),
  );
  const monLeft1 = monLeft0 + monW + monGap;

  let triW: number;
  let triH: number;
  let triGap: number;
  let triTop: number;
  if (isDesktop) {
    triGap = 16;
    triH = Math.max(148, Math.min(164, Math.round(vh * 0.198)));
    triW = Math.min(Math.round(vw * 0.19), Math.round(triH * 1.32));
    triTop = Math.max(52, desktopCorniceBottom);
  } else if (isTabletWebview) {
    triGap = 12;
    triW = Math.min(244, Math.floor((vw - 36 - triGap * 2) / 3));
    triH = Math.max(166, Math.min(194, Math.round(vh * 0.245)));
    triTop = Math.max(56, desktopCorniceBottom + 4);
  } else if (isCompactLandscape) {
    // Stage 11 + Stage 13 Chunk 1: Full-head `91px` (`hNorm = 0.2209 >= 0.22`, `915x412 top = 27 -> bot = 118px`,
    // `998x448 top = 30 -> bot = 128px`) freeing extra vertical tabletop scale below centered 22px Landscape cornice!
    triGap = 10;
    triH = vh <= 420 ? 91 : 98;
    triW = Math.min(202, Math.floor((vw - 160 - safeLeftPx - safeRightPx - triGap * 2) / 3));
    triTop =
      safeTopPx > 0
        ? Math.max(30 + safeTopPx, Math.min(landscapeCorniceBottom + 2, 38 + safeTopPx))
        : vh <= 420
          ? 27
          : 30;
  } else {
    triGap = 7;
    const triAvailW = Math.max(288, vw - 18 - safeLeftPx - safeRightPx);
    triW = Math.floor((triAvailW - triGap * 2) / 3);
    triH = Math.max(150, Math.min(Math.round(vh * 0.236), Math.round(triW * 1.62)));
    triTop = Math.max(58, portraitCorniceBottom + 6);
  }
  const trioWidth = triW * 3 + triGap * 2;
  const triLeft0 = Math.max(
    6 + safeLeftPx,
    Math.min(vw - 6 - safeRightPx - trioWidth, Math.round((vw - trioWidth) / 2)),
  );
  const triLeft1 = triLeft0 + triW + triGap;
  const triLeft2 = triLeft1 + triW + triGap;

  const buildRowRects = (
    count: number,
    cardW: number,
    cardH: number,
    gapPx: number,
    topPx: number,
  ): BroadcastNormalizedScissorRect[] => {
    const availRowW = Math.max(120, vw - 12 - safeLeftPx - safeRightPx);
    const clampedW = Math.min(cardW, Math.floor((availRowW - gapPx * (count - 1)) / count));
    const totalRowW = clampedW * count + gapPx * (count - 1);
    const centeredX = Math.round((vw - totalRowW) / 2);
    const startX = Math.max(6 + safeLeftPx, Math.min(vw - 6 - safeRightPx - totalRowW, centeredX));
    return Array.from({ length: count }, (_, i) => ({
      x: round4((startX + i * (clampedW + gapPx)) / vw),
      y: round4(topPx / vh),
      w: round4(clampedW / vw),
      h: round4(cardH / vh),
    }));
  };
  const quadGap = isDesktop ? 16 : isTabletWebview ? 10 : isCompactLandscape ? 6 : 8;
  // Stage 10E/12 [S10E-BC-P0-02 + S12-PRE-04B]: Desktop & Tablet (`824x738`) BOTH get a crisp 1x4 top row
  // (`124-128px` tall, full heads & shoulders — kills the crushed `2x2` `824x738` eye-chop slits!);
  // `915x412` stays balanced at `84px` (`top=31 -> bot=115px`, zero chop on Dealer card!).
  const quadH = isDesktop
    ? Math.max(112, Math.min(114, Math.round(vh * 0.142)))
    : isTabletWebview
      ? Math.max(122, Math.min(134, Math.round(vh * 0.174)))
      : isCompactLandscape
        ? vh <= 420
          ? 83
          : 92
        : Math.max(96, Math.min(116, Math.round(vh * 0.114)));
  const quadW = isDesktop
    ? Math.min(232, Math.floor((vw - 120 - quadGap * 3) / 4))
    : isTabletWebview
      ? Math.min(192, Math.floor((vw - 32 - safeLeftPx - safeRightPx - quadGap * 3) / 4))
      : isCompactLandscape
        ? Math.min(154, Math.floor((vw - 164 - safeLeftPx - safeRightPx - quadGap * 3) / 4))
        : Math.floor((Math.max(288, vw - 22 - safeLeftPx - safeRightPx) - quadGap) / 2);
  const quadTop = isDesktop
    ? Math.max(50, desktopCorniceBottom)
    : isTabletWebview
      ? Math.max(52, portraitCorniceBottom)
      : isCompactLandscape
        ? safeTopPx > 0
          ? Math.max(28 + safeTopPx, Math.min(landscapeCorniceBottom + 2, 36 + safeTopPx))
          : vh <= 420
            ? 23
            : 27
        : triTop;
  const quadRects =
    !isDesktop && !isTabletWebview && !isCompactLandscape
      ? [
          ...buildRowRects(2, quadW, quadH, quadGap, quadTop),
          ...buildRowRects(2, quadW, quadH, quadGap, quadTop + quadH + 6),
        ]
      : buildRowRects(4, quadW, quadH, quadGap, quadTop);

  const quintGap = isDesktop ? 12 : isTabletWebview ? 8 : isCompactLandscape ? 6 : 7;
  const quintH = isDesktop
    ? Math.max(140, Math.min(154, Math.round(vh * 0.19)))
    : isTabletWebview
      ? Math.max(120, Math.min(136, Math.round(vh * 0.176)))
      : isCompactLandscape
        ? vh <= 420
          ? 99
          : 104
        : Math.max(88, Math.min(100, Math.round(vh * 0.1)));
  const quintW = isDesktop
    ? Math.min(216, Math.floor((vw - 108 - quintGap * 4) / 5))
    : isTabletWebview
      ? Math.min(156, Math.floor((vw - 24 - safeLeftPx - safeRightPx - quintGap * 4) / 5))
      : isCompactLandscape
        ? Math.min(170, Math.floor((vw - 24 - safeLeftPx - safeRightPx - quintGap * 4) / 5))
        : triW;
  const quintTop = isDesktop
    ? Math.max(52, desktopCorniceBottom)
    : isTabletWebview
      ? Math.max(52, portraitCorniceBottom)
      : isCompactLandscape
        ? safeTopPx > 0
          ? Math.max(32 + safeTopPx, Math.min(landscapeCorniceBottom + 2, 40 + safeTopPx))
          : 30
        : triTop;
  const quintRects =
    !isDesktop && !isTabletWebview && !isCompactLandscape
      ? [
          ...buildRowRects(3, quintW, quintH, quintGap, quintTop),
          ...buildRowRects(2, quintW, quintH, quintGap, quintTop + quintH + 4),
        ]
      : buildRowRects(5, quintW, quintH, quintGap, quintTop);

  const loupeW = isDesktop ? 224 : isCompactLandscape ? 172 : Math.max(132, Math.min(162, Math.round(vw * 0.352)));
  const loupeH = isDesktop ? 164 : isCompactLandscape ? (vh <= 420 ? 74 : 84) : Math.round(loupeW * 0.88);
  const loupeTop = isDesktop ? Math.max(62, desktopCorniceBottom + 6) : isCompactLandscape ? Math.max(52, landscapeCorniceBottom + 4) : Math.max(60, portraitCorniceBottom + 6);
  const loupeMarginX = isDesktop ? 26 : isCompactLandscape ? 18 + safeLeftPx : 12 + safeLeftPx;
  const loupeRightX = Math.max(loupeMarginX + loupeW + 16, vw - loupeW - (isDesktop ? 26 : isCompactLandscape ? 18 + safeRightPx : 12 + safeRightPx));
  const cornerLoupesRectsNorm: readonly [BroadcastNormalizedScissorRect, BroadcastNormalizedScissorRect] = [
    { x: round4(loupeMarginX / vw), y: round4(loupeTop / vh), w: round4(loupeW / vw), h: round4(loupeH / vh) },
    { x: round4(loupeRightX / vw), y: round4(loupeTop / vh), w: round4(loupeW / vw), h: round4(loupeH / vh) },
  ];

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

export type BroadcastMonitorReactionEmotion =
  | 'shock_jolt'
  | 'smug_win'
  | 'sweat_pressure'
  | 'busted_groan'
  | 'study_cards';

export interface BroadcastPipFeedState {
  active: boolean;
  seatId: string;
  mascotId: MascotId;
  name: string;
  statusLabel: string;
  mainSeatId: string;
  mainMascotId?: MascotId | null;
  heartRateBpm?: number | null;
  framingMode?: 'front_0deg_headshot' | 'headshot_telephoto' | 'bust';
  showdownReaction?: boolean;
  temperament?: 'calm' | 'tilted' | 'ice_cold';
  temperamentLabel?: string | null;
  reactionEmotion?: BroadcastMonitorReactionEmotion | null;
  reactionIntensity01?: number;
  reactionLabel?: string | null;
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
  streetLastAction?: string | null;
  secondaryStatLabel?: string | null;
  temperament?: 'calm' | 'tilted' | 'ice_cold';
  temperamentLabel?: string | null;
  activeVisualTell?: RivalActiveVisualTell | null;
  emotionalReaction?: RivalEmotionalReactionSpec | null;
}

export type BroadcastMonitorStreetActionKind =
  | 'check'
  | 'call'
  | 'bet'
  | 'raise'
  | 'all_in'
  | 'fold'
  | 'hit'
  | 'stand'
  | 'double'
  | 'split'
  | 'bust'
  | 'blackjack'
  | 'dealer'
  | 'win'
  | 'push'
  | 'lose'
  | 'hearts_lead'
  | 'hearts_trick_win'
  | 'hearts_broken'
  | 'hearts_qspade'
  | 'hearts_moon_watch'
  | 'hearts_moon'
  | 'c8_one_card'
  | 'c8_wild'
  | 'c8_draw'
  | 'c8_skip'
  | 'c8_reverse'
  | 'om_donor'
  | 'om_tell_read'
  | 'om_pair'
  | 'om_old_maid'
  | 'om_safe';

export interface BroadcastGoFishAskArrowState {
  fromSeatId: string;
  toSeatId: string;
  rankLabel?: string | null;
  outcome: 'pending' | 'hit' | 'miss';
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
  isThinking?: boolean;
  isSpeaking?: boolean;
  isShaking?: boolean;
  isGoldFlash?: boolean;
  isStareDown?: boolean;
  streetActionKind?: BroadcastMonitorStreetActionKind | null;
  streetActionLabel?: string | null;
  roleBadge?: 'D' | 'SB' | 'BB' | 'DEALER' | null;
  speechBubbleText?: string | null;
  speechBubbleTone?: 'gold' | 'emerald' | 'cobalt' | 'crimson' | 'slate';
  temperament?: 'calm' | 'tilted' | 'ice_cold';
  temperamentLabel?: string | null;
  reactionEmotion?: BroadcastMonitorReactionEmotion | null;
  reactionIntensity01?: number;
  reactionLabel?: string | null;
  rectNorm?: BroadcastNormalizedScissorRect;
}

export interface BroadcastDualMonitorsState {
  active: boolean;
  gameId: GameId;
  mode?: 'interactive_target' | 'reaction_strip' | 'studio_strip' | 'showdown_reaction' | 'corner_loupes' | 'redzone_mosaic';
  promptTitle: string;
  promptSubtitle?: string | null;
  networkLabel?: string | null;
  tickerText?: string | null;
  awaitingPondTap?: boolean;
  awaitingHumanReply?: boolean;
  isCpuTurnActive?: boolean;
  activeThinkingSeatId?: string | null;
  exchangeStripText?: string | null;
  exchangeStripTone?: 'gold' | 'emerald' | 'cobalt';
  fishedWishBanner?: string | null;
  askArrow?: BroadcastGoFishAskArrowState | null;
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
  tiePct?: number;
  outsCallout?: string | null;
  outsOwnerRole?: 'hero' | 'rival' | 'neutral';
  outsOwnerName?: string | null;
  dramaTone?: 'dominant' | 'coin_flip' | 'locked';
  prevPrimaryPct?: number;
  leaderFlipped?: boolean;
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
  stage5Preset?: Stage5ShotPreset;
  splitMode?: SplitScreenMode;
  secondaryFocusSeatOrId?: string;
  cameraLanguage?: BroadcastCameraLanguage;
  gazePivotOnly?: boolean;
  headTurnPov?: HeadTurnPovState;
  steepTableOnlyOverhead?: boolean;
  shallowDofBokeh?: boolean;
  spotlightDim01?: number;
  backdropSpectacleIntensity01?: number;
  broadcastStyle?: TvBroadcastStyleId;
  triptychSeatIds?: [string, string];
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
  primaryAmountChips?: number;
  secondaryAmountChips?: number;
  isCalledAllInRunout?: boolean;
  isAllInClimax?: boolean;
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
  runnerUpHandRank?: string;
  winnerName?: string;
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
    showVibe: 'Televised 4-Player Championship Hearts',
    showCode: 'HEARTS_LIVE',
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
    showCode: 'OLD_MAID_LIVE',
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
export const TV_PROGRAM_BUS_HARD_CUT_MS = 0;
export const TV_RIVAL_PAN_BLEND_MS = 520;
export const TV_CALM_SHOT_HOLD_MS = 2_200;
export const TV_RIVAL_PAN_MIN_HOLD_MS = 1_850;
export const TV_OVERHEAD_SET_MIN_HOLD_MS = 2_150;
export const TV_SPLIT_SCREEN_HOLD_MS = 2_800;
export const TV_SPLIT_SCREEN_COOLDOWN_MS = 3_500;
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
  setCasinoSuspenseMode?(
    mode: 'poker_all_in_runout' | 'poker_river_sweat' | 'blackjack_dealer_peek_suspense' | 'none',
    durationMs?: number,
  ): void | Promise<void>;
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
  playEquitySwingTick?(favoredHuman: boolean): void | Promise<void>;
  setTableHeatTier?(tier: BroadcastTableHeatTier): void;
  setPotGravityMix?(potBigBlinds: number): void;
  playBlackjackCutCardFlick?(): void | Promise<void>;
  playFlashBluffReveal?(reactorCount?: number): void | Promise<void>;
  playBroadcastSplitScreenStinger?(
    kind: 'poker_allin' | 'old_maid_final' | 'war_clash' | 'gofish_ask',
  ): void | Promise<void>;
  setTensionHeartbeatBpm?(bpm: number | null): void;
  playBroadcastCrowdReaction?(kind: 'gasp' | 'applause' | 'murmur', intensity01?: number): void | Promise<void>;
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
  setBroadcastStyle?(style: TelevisedBroadcastStyleId | TvBroadcastStyleId): void;
  playBroadcastChannelIdent?(styleOverride?: TelevisedBroadcastStyleId | TvBroadcastStyleId): void | Promise<void>;
  playBroadcastWipe?(tone?: string): void | Promise<void>;
  playBroadcastLowerThirdTick?(): void | Promise<void>;
  playBroadcastInstantReplaySting?(kind?: string): void | Promise<void>;
  playBroadcastDramaticRiser?(intensityOrSilenceDropMs?: number): void | Promise<void>;
  playBroadcastDramaMoment?(kind: TvDramaMomentKind): void | Promise<void>;
  playClutchAnticipationHush?(gameId: GameId, intensity01?: number): void | Promise<void>;
  playClutchDecidingCardImpact?(gameId: GameId, heroWon: boolean): void | Promise<void>;
  playReactionTellFoley?(mascotId: MascotId, emotion: BroadcastMonitorReactionEmotion): void | Promise<void>;
  playBossCrownVictory?(venueId?: string): void | Promise<void>;
}

/** Stage 13 Clutch & Reaction Foley Bridge Extensions. */
export type BroadcastStage13ClutchAudioHooks = Pick<
  BroadcastAudioBridge,
  | 'playClutchAnticipationHush'
  | 'playClutchDecidingCardImpact'
  | 'playReactionTellFoley'
  | 'playBossCrownVictory'
>;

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
  'tablemate-0',
  'tablemate-1',
  'tablemate-2',
  'tablemate-3',
  'east',
  'east_far',
  'east_near',
  'cpu-east',
  'cpu-3',
  'cpu-4',
  'cpu-5',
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
  analystOnly?: boolean;
  isOdds?: boolean;
  gameId?: GameId;
  escalationTier?: EscalationTier;
  streakLabel?: string;
  suitAccent?: BroadcastSuitAccent;
  strikeStep?: 1 | 2 | 3 | 4;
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
  handRankLabel?: string;
  mucked?: boolean;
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
  suppressRedundantCardPills?: boolean;
  standings?: readonly BroadcastShowdownStanding[];
  revealedHands?: readonly BroadcastShowdownRevealedHand[];
  ginBreakdown?: BroadcastShowdownGinBreakdown | null;
  pokerBreakdown?: BroadcastShowdownPokerBreakdown | null;
  blackjackBreakdown?: BroadcastShowdownBlackjackBreakdown | null;
  dossierUnlockNote?: string | BroadcastDossierUnlockNote | null;
  newlyUnlockedTitles?: readonly string[];
  resultStageBeat?: BroadcastResultStageBeat;
  payoutChips?: number | null;
  payoutLabel?: string | null;
  careerBankrollAfter?: number | null;
  lastHandCareerDelta?: number | null;
  careerTierLabel?: string | null;
  matchHighlight?: string | null;
  winnerSeatId?: string | null;
  winningCardIds?: readonly string[];
  tapeBreakdownLine?: string | null;
  bountyLabel?: string | null;
  hotStreakCount?: number;
  hotStreakMultiplier?: number;
  oldMaidMode?: 'classic' | 'tell_hunter' | null;
  victoryCelebration?: VictoryCelebrationPlan | null;
  clubSettlementHeadline?: string | null;
}

export interface BroadcastFeltMaxTickerSeat {
  seatId: string;
  mascotId?: MascotId;
  name: string;
  statText: string;
  actionOrMemoryText?: string | null;
  bankStatusText?: string | null;
  isActiveTurn?: boolean;
  isTargetable?: boolean;
  isSelectedTarget?: boolean;
  isFolded?: boolean;
  isDanger?: boolean;
}

export interface BroadcastFeltMaxTickerState {
  active: boolean;
  gameId: GameId;
  modeBadge: string;
  promptOrPurseText?: string | null;
  seats: readonly BroadcastFeltMaxTickerSeat[];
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
  knockLimit?: number | null;
  doubleSpades?: boolean;
  turnDirection?: 'cw' | 'ccw';
  reverseFlashSeq?: number;
  pokerBlindsText?: string;
  pokerPotAmount?: number;
  pokerStreet?: 'PRE' | 'FLOP' | 'TURN' | 'RIVER' | 'SHOWDOWN';
  pokerAllIn?: boolean;
  blackjackShoeRemaining?: number;
  blackjackBankroll?: number;
  blackjackBetAmount?: number;
  blackjackActiveHandIndex?: number;
  blackjackTotalHands?: number;
  blackjackHandNumber?: number;
  heartsPassDirection?: 'left' | 'right' | 'across' | 'hold' | null;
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
  fovDeltaDeg: number;
  breathingScale: number;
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
  fourColorSuits?: boolean;
  tableCam: TableCamSnapshot;
  chyron: BroadcastChyronState | null;
  banter: ActiveBanterItem | null;
  showdown: BroadcastShowdownState | null;
  gameBug?: BroadcastGameBugState | null;
  heartsBrokenPulseActive?: boolean;
  heartsBrokenPulseSeq?: number;
  opticalPulse?: BroadcastOpticalPulseState | null;
  momentum?: BroadcastMomentumState;
  decisionHeat?: DecisionBeatCameraSpec;
  splitScreen?: BroadcastSplitScreenState | null;
  allInEquity?: BroadcastAllInEquityState | null;
  stareDown?: BroadcastStareDownState | null;
  tableCue?: BroadcastTableCueState | null;
  tableHeatTier?: BroadcastTableHeatTier;
  pipFeed?: BroadcastPipFeedState | null;
  dualMonitors?: BroadcastDualMonitorsState | null;
  cameraBudget?: BroadcastCameraBudgetTelemetry;
  cameraViewMode?: BroadcastCameraViewMode;
  headTurnPov?: HeadTurnPovState | null;
  safeAreaInsets?: BroadcastSafeAreaInsets;
  actionStamp?: BroadcastActionStampState | null;
  tvLowerThird?: BroadcastTvLowerThirdState | null;
  actionStatement?: BroadcastActionStatementState | null;
  zeroWordSaladMode?: boolean;
  tvBroadcastStyle?: TvBroadcastStyleId;
  televisedStyle?: TelevisedBroadcastStyleId;
  tvNetworkTheme?: GameId | null;
  tvChannel?: TvChannelIdentity | null;
  matchupBumper?: BroadcastMatchupBumperState | null;
  keyPlayBadge?: BroadcastKeyPlayBadgeState | null;
  tvStatCard?: (TvLowerThirdStatCard & { active: boolean; expiresAtMs: number }) | null;
  reactionCutaway?: (TvReactionCutawaySpec & { active: boolean; expiresAtMs: number }) | null;
  broadcastWipeSeq?: number;
  broadcastWipeTone?: 'gold' | 'crimson' | 'emerald' | 'cobalt';
  broadcastTransitionKind?: BroadcastTransitionKind;
  heroParticipationState?: BroadcastHeroParticipationState;
  pokerStreet?: 'preflop' | 'flop' | 'turn' | 'river' | 'showdown' | null;
  standingsTicker?: readonly {
    seatId: string;
    name: string;
    stat: string;
    isFolded?: boolean;
    isDanger?: boolean;
  }[] | null;
  mainCameraFocusSeatId?: string | null;
  clutchSpotlightLevel01?: number;
  clutchReason?: ClutchDramaReason | null;
  clutchSpotlightSeatId?: string | null;
  oldMaidMode?: 'classic' | 'tell_hunter' | null;
  feltMaxTicker?: BroadcastFeltMaxTickerState | null;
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
    return cleaned.slice(0, 56);
  }
  if (typeof outsCount === 'number' && Number.isFinite(outsCount)) {
    if (outsCount <= 0) return 'DRAWING DEAD';
    return `${Math.round(outsCount)} ${Math.round(outsCount) === 1 ? 'OUT' : 'OUTS'}`;
  }
  return null;
}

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

  const underdogOuts = normalizeAllInOutsCallout(underdog.outsSummary, underdog.outsCount);
  const heroOutsFallback = normalizeAllInOutsCallout(a.outsSummary, a.outsCount);
  const outsCallout =
    dramaTone === 'locked'
      ? 'DRAWING DEAD'
      : underdogOuts ??
        heroOutsFallback ??
        (dramaTone === 'coin_flip' ? 'COIN FLIP' : null);
  const outsOwnerDoc =
    dramaTone === 'locked' || !outsCallout || outsCallout === 'COIN FLIP'
      ? { role: 'neutral' as const, name: null }
      : underdogOuts
        ? heroIdx >= 0 && underdog === a
          ? { role: 'hero' as const, name: 'YOU' }
          : { role: 'rival' as const, name: underdog.name.trim().toUpperCase() }
        : heroIdx >= 0 && heroOutsFallback
          ? { role: 'hero' as const, name: 'YOU' }
          : { role: 'neutral' as const, name: null };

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
    outsOwnerRole: outsOwnerDoc.role,
    outsOwnerName: outsOwnerDoc.name,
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

export function enforceMobileBanterLength(
  text: string | null | undefined,
  maxChars: number = BANTER_MAX_MOBILE_CHARS,
): string {
  if (Number.isFinite(maxChars) && Math.floor(maxChars) <= 0) return '';
  return fitBroadcastText(String(text ?? ''), Number.isFinite(maxChars) ? maxChars : BANTER_MAX_MOBILE_CHARS);
}

export function clampChyronBadge(
  badge: string | null | undefined,
  maxChars: number = CHYRON_MAX_BADGE_CHARS,
): string {
  if (Number.isFinite(maxChars) && Math.floor(maxChars) <= 0) return '';
  return fitBroadcastText(String(badge ?? ''), Number.isFinite(maxChars) ? maxChars : CHYRON_MAX_BADGE_CHARS);
}

export function clampChyronDetail(
  detail: string | null | undefined,
  maxChars: number = CHYRON_MAX_DETAIL_CHARS,
): string {
  const budget = Number.isFinite(maxChars) ? Math.floor(maxChars) : CHYRON_MAX_DETAIL_CHARS;
  if (budget <= 0) return '';
  let candidate = String(detail ?? '')
    .trim()
    .replace(/\bYou\s+one\s+card\s+away!?/i, "You're one card away!");
  if (candidate.length > budget) {
    candidate = candidate.replace(/\(([+-]?\d+)\s+(?:cards?|pts?)\)/gi, '($1)');
  }
  if (candidate.length > budget && /\s*(?:>|beats)\s+/i.test(candidate)) {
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
    if (/^(?:10|[2-9JQKA])[♠♥♦♣]$/i.test(stripped) || /^(?:10|[2-9JQKA])s$/i.test(stripped)) {
      return stripped;
    }
  }

  for (const tok of tokens) {
    const stripped = tok.replace(/^["'“”‘’(\[—–-]+|["'“”‘’)\],.!?;:—–-]+$/g, '');
    if (stripped.length >= 2 && HIGH_IMPACT_WORDS.test(stripped)) {
      return stripped;
    }
  }

  return null;
}

export function resolveLandscapeSlotExclusion(
  orientation: BroadcastOrientation,
  chyron: BroadcastChyronState | null,
  banter: ActiveBanterItem | null,
): { chyron: BroadcastChyronState | null; banter: ActiveBanterItem | null } {
  if (orientation !== 'landscape' || !chyron || !banter) {
    return { chyron, banter };
  }
  const rank = (p: BanterPriority) => (p === 'P0' ? 3 : p === 'P1' ? 2 : 1);
  if (rank(chyron.priority) >= rank(banter.priority)) {
    return { chyron, banter: null };
  }
  return { chyron: null, banter };
}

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
      this.mode = 'off';
      this.wasLockedOnDown = false;
      return this.getSnapshot();
    }

    if (heldMs < this.holdThresholdMs) {
      this.mode = 'locked';
    } else {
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

  public dismissActive(): boolean {
    if (!this.active) return false;
    this.active = null;
    if (this.pendingReply) {
      this.pendingReply = { ...this.pendingReply, readyAtMs: 0 };
    }
    return true;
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

    const cooldownLeft =
      opts?.isPendingExchangeReply || candidate.seatId === 'human'
        ? 0
        : this.getSeatCooldownRemainingMs(candidate.seatId, nowMs);
    if (cooldownLeft > 0) {
      return { accepted: false, preempted: false, reason: 'seat_cooldown', item: null };
    }

    if (
      candidate.priority === 'P2' &&
      !opts?.bypassAmbientBudget &&
      this.lastAmbientTurn !== -Infinity &&
      this.currentTurn - this.lastAmbientTurn < BANTER_AMBIENT_TURN_STRIDE
    ) {
      return { accepted: false, preempted: false, reason: 'ambient_silence_budget', item: null };
    }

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

  public getNormalizedTempoOffset(): number {
    if (this.emaMs <= TEMPO_LATENCY_NEUTRAL_MS) {
      return -(TEMPO_LATENCY_NEUTRAL_MS - this.emaMs) / (TEMPO_LATENCY_NEUTRAL_MS - TEMPO_LATENCY_MIN_MS);
    }
    return (this.emaMs - TEMPO_LATENCY_NEUTRAL_MS) / (TEMPO_LATENCY_MAX_MS - TEMPO_LATENCY_NEUTRAL_MS);
  }

  public getRoutineCadenceScale(): number {
    return clamp(1.0 + 0.15 * this.getNormalizedTempoOffset(), 0.85, 1.15);
  }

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

function cutawayToShotPreset(kind: BroadcastCutawayKind): DirectorShotPreset {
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
  if (aMascot && aMascot === bSeat) return false;
  if (bMascot && bMascot === aSeat) return false;
  return true;
}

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
  dealerMascotId?: MascotId | null;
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
      pulseTone?: 'calm' | 'elevated' | 'spiking';
      pressure01?: number | null;
    }
  > = {};
  private lastDebtStorylineKey = '';
  private lastPurseTensionKey = '';
  private lastLivePurseSnippet: string | null = null;
  private seatBankPillsBySeat: Record<
    string,
    { compactPill: string; namedPill?: string; ownCash?: number; bankDebt?: number; creditStanding?: string }
  > = {};
  private lastSelectedFeltMaxTargetId: string | null = null;
  private activeControlRoomThinkUntilMs = 0;
  private activeControlRoomThinkSeatId: string | null = null;
  private controlRoomIsoVariantCount = 0;
  private safeAreaInsets: BroadcastSafeAreaInsets = {};
  private visibleMainPassSeatIds: string[] = [];
  private visibleMainPassMascotIds: MascotId[] = [];
  private eliminatedSeatIds: string[] = [];
  private activeTvDirectorSpec: TvBroadcastDirectorSpec | null = null;
  private broadcastStylePref: BroadcastStyleId = 'championship_wsop';
  private activeTelevisedStyle: TelevisedBroadcastStyleId = 'championship_wsop';
  private activeTvStyle: TvBroadcastStyleId = 'sports_network_live';
  private activeTvChannel: TvChannelIdentity | null = null;
  private activeMatchupBumper: BroadcastMatchupBumperState | null = null;
  private lastMatchupBumperKey = '';
  private activeKeyPlayBadge: BroadcastKeyPlayBadgeState | null = null;
  private lastKeyPlaySeq = -1;
  private lastGoFishInteractiveMonitors: BroadcastDualMonitorsState | null = null;
  private goFishBonusReturnAtMs = 0;
  private lastGoFishBonusReturnSeq = -1;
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
  private lastActivePlayLayoutSwitchAtMs = -999_999;
  private calmMonitorConsecutiveBeats = 0;
  private stickyStageLockedUntilMs = 0;
  private stickyStageKind: 'studio_monitors_overhead' | 'iso_0deg_locked' | null = null;
  private midTurnRoutineCutCount = 0;
  private goFishTwoBeatTransitions = 0;
  private monitorsTeardownCount = 0;
  private routineCameraFlipCount = 0;
  private lastPokerBoardCount = 0;
  private lastPokerStreetKey = 'preflop';
  private streetActionBySeat: Record<string, { kind: BroadcastMonitorStreetActionKind; label: string }> = {};
  private lastBlackjackHandNumber = 0;
  private lastBlackjackPhase = '';
  private lastHeartsPhase = '';
  private lastCrazyEightsPhase = '';
  private lastActionClubBeatSeq = -1;
  private lastActionClubSeatRole: { kind: 'c8_draw' | 'c8_skip' | 'c8_reverse'; seatId: string; seq: number } | null = null;
  private lastMoonWatchKey = '';
  private lastHeartsHudSeen = false;
  private lastHeartsMoonWatchSeatId: string | null = null;
  private lastHeartsMoonWatchPts = 0;
  private lastOldMaidDonorSeatId: string | null = null;
  private lastOldMaidPhase = '';
  private lastOldMaidEventSeq = -1;
  private lastOldMaidSafeSeatIds = new Set<string>();
  private lastOldMaidLoserSeatId: string | null = null;
  private lastOldMaidMode: 'classic' | 'tell_hunter' | null = null;
  private activeClutchDrama: (ClutchDramaSpec & { updatedAtMs: number }) | null = null;
  private monitorReactionBySeat: Record<
    string,
    {
      emotion: BroadcastMonitorReactionEmotion;
      intensity01: number;
      label: string | null;
      expiresAtMs: number;
    }
  > = {};
  private lastGinRivalMoveSeq = -1;
  private activeMonitorSpeech: {
    seatId: string;
    text: string;
    tone: 'gold' | 'emerald' | 'cobalt' | 'crimson' | 'slate';
    expiresAtMs: number;
  } | null = null;
  private activeMonitorShake: { seatId: string; expiresAtMs: number } | null = null;
  private activeMonitorGoldFlash: { seatId: string; banner: string; expiresAtMs: number } | null = null;
  private lastGoFishExchangeStrip: { text: string; tone: 'gold' | 'emerald' | 'cobalt' } | null = null;
  private lastGoFishAskArrow: (BroadcastGoFishAskArrowState & { expiresAtMs: number }) | null = null;
  private lastGoFishWishKey = '';
  private lastGoFishPondDrawWindow: { key: string; expiresAtMs: number } | null = null;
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

  public getPreferences(): BroadcastUserPreferences {
    return { ...this.prefs };
  }

  public updatePreferences(patch: Partial<BroadcastUserPreferences>): BroadcastUserPreferences {
    if (patch.cameraIntensity) this.prefs.cameraIntensity = patch.cameraIntensity;
    if (patch.oddsMode) this.prefs.oddsMode = patch.oddsMode;
    if (patch.pacePreset) this.prefs.pacePreset = patch.pacePreset;
    if (patch.handedness) this.prefs.handedness = patch.handedness;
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

  public getCameraViewMode(): BroadcastCameraViewMode {
    return this.activeViewMode;
  }

  public getHeadTurnPovState(): HeadTurnPovState {
    return this.headTurnPov.getState();
  }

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

  private isSeatEliminated(seatId: string | null | undefined, gameId?: GameId | null): boolean {
    const clean = String(seatId ?? '').trim().toLowerCase();
    if (!clean || clean === 'human' || clean === 'south') return false;
    if (this.eliminatedSeatIds.some((e) => e.trim().toLowerCase() === clean)) {
      return true;
    }
    const g = gameId ?? this.lastKnownGameId;
    if (g === 'poker_holdem') {
      const entry = this.lastSeatTelemetryById[clean];
      if (
        entry &&
        typeof entry.stackChips === 'number' &&
        entry.stackChips <= 0 &&
        !entry.isAllIn &&
        (typeof entry.betChips !== 'number' || entry.betChips <= 0)
      ) {
        return true;
      }
    }
    return false;
  }

  private resolveLiveNonEliminatedRivalSeatId(
    preferredSeatId?: string | null,
    fallbackDefault = 'north',
    gameId?: GameId | null,
  ): string {
    if (
      preferredSeatId &&
      isDistinctNonHumanRivalId(preferredSeatId) &&
      !this.isSeatEliminated(preferredSeatId, gameId)
    ) {
      return preferredSeatId.trim();
    }
    if (
      !this.isSeatEliminated('north', gameId) &&
      (this.lastSeatTelemetryById['north'] || this.eliminatedSeatIds.length === 0)
    ) {
      return 'north';
    }
    for (const sid of CANONICAL_STUDIO_SEAT_ORDER) {
      const low = sid.trim().toLowerCase();
      if (
        isDistinctNonHumanRivalId(low) &&
        this.lastSeatTelemetryById[low] &&
        !this.isSeatEliminated(low, gameId)
      ) {
        return low;
      }
    }
    for (const [k, ent] of Object.entries(this.lastSeatTelemetryById)) {
      if (ent && isDistinctNonHumanRivalId(k) && !this.isSeatEliminated(k, gameId)) {
        return k;
      }
    }
    for (const b of this.lastBiometricRivals) {
      if (isDistinctNonHumanRivalId(b.seatId) && !this.isSeatEliminated(b.seatId, gameId)) {
        return b.seatId.trim();
      }
    }
    return fallbackDefault;
  }

  private isRockSteadyMultiHoldem(gameId?: GameId | null, explicitRivalCount?: number): boolean {
    const g = gameId ?? this.lastKnownGameId;
    if (g !== 'poker_holdem' || this.activeViewMode !== 'tv_broadcast' || this.prefs.cameraIntensity === 'steady') {
      return false;
    }
    if (typeof explicitRivalCount === 'number' && Number.isFinite(explicitRivalCount)) {
      return explicitRivalCount >= 2;
    }
    if (this.dualMonitors?.active && this.dualMonitors.gameId === 'poker_holdem') {
      return true;
    }
    return this.countAvailableStudioMonitorRivals('poker_holdem') >= 2;
  }

  private isRockSteadyMultiGoFish(gameId?: GameId | null, explicitRivalCount?: number): boolean {
    const g = gameId ?? this.lastKnownGameId;
    if (g !== 'go_fish' || this.activeViewMode !== 'tv_broadcast' || this.prefs.cameraIntensity === 'steady') {
      return false;
    }
    if (typeof explicitRivalCount === 'number' && Number.isFinite(explicitRivalCount)) {
      return explicitRivalCount >= 2;
    }
    if (this.dualMonitors?.active && this.dualMonitors.gameId === 'go_fish') {
      return true;
    }
    return this.countAvailableStudioMonitorRivals('go_fish') >= 2;
  }

  private isRockSteadyMultiBlackjack(gameId?: GameId | null, explicitRivalCount?: number): boolean {
    const g = gameId ?? this.lastKnownGameId;
    if (g !== 'blackjack' || this.activeViewMode !== 'tv_broadcast' || this.prefs.cameraIntensity === 'steady') {
      return false;
    }
    if (typeof explicitRivalCount === 'number' && Number.isFinite(explicitRivalCount)) {
      return explicitRivalCount >= 2;
    }
    if (this.dualMonitors?.active && this.dualMonitors.gameId === 'blackjack') {
      return true;
    }
    return this.countAvailableStudioMonitorRivals('blackjack') >= 2;
  }

  private isRockSteadySoloBlackjack(gameId?: GameId | null, explicitRivalCount?: number): boolean {
    const g = gameId ?? this.lastKnownGameId;
    if (g !== 'blackjack' || this.activeViewMode !== 'tv_broadcast' || this.prefs.cameraIntensity === 'steady') {
      return false;
    }
    return !this.isRockSteadyMultiBlackjack(g, explicitRivalCount);
  }

  private isRockSteadyGinRummy(gameId?: GameId | null): boolean {
    const g = gameId ?? this.lastKnownGameId;
    return g === 'gin_rummy' && this.activeViewMode === 'tv_broadcast' && this.prefs.cameraIntensity !== 'steady';
  }

  private isRockSteadyHearts(gameId?: GameId | null, explicitRivalCount?: number): boolean {
    const g = gameId ?? this.lastKnownGameId;
    if (g !== 'hearts' || this.activeViewMode !== 'tv_broadcast' || this.prefs.cameraIntensity === 'steady') {
      return false;
    }
    if (typeof explicitRivalCount === 'number' && Number.isFinite(explicitRivalCount)) {
      return explicitRivalCount >= 2;
    }
    if (this.dualMonitors?.active && this.dualMonitors.gameId === 'hearts') {
      return true;
    }
    return this.countAvailableStudioMonitorRivals('hearts') >= 2 || this.lastKnownActiveRivalCount >= 2;
  }

  private isRockSteadyMultiCrazyEights(gameId?: GameId | null, explicitRivalCount?: number): boolean {
    const g = gameId ?? this.lastKnownGameId;
    if (g !== 'crazy_eights' || this.activeViewMode !== 'tv_broadcast' || this.prefs.cameraIntensity === 'steady') {
      return false;
    }
    if (typeof explicitRivalCount === 'number' && Number.isFinite(explicitRivalCount)) {
      return explicitRivalCount >= 2;
    }
    if (this.dualMonitors?.active && this.dualMonitors.gameId === 'crazy_eights') {
      return true;
    }
    return this.countAvailableStudioMonitorRivals('crazy_eights') >= 2;
  }

  private isRockSteadySoloCrazyEights(gameId?: GameId | null, explicitRivalCount?: number): boolean {
    const g = gameId ?? this.lastKnownGameId;
    if (g !== 'crazy_eights' || this.activeViewMode !== 'tv_broadcast' || this.prefs.cameraIntensity === 'steady') {
      return false;
    }
    return !this.isRockSteadyMultiCrazyEights(g, explicitRivalCount);
  }

  private isRockSteadyMultiOldMaid(gameId?: GameId | null, explicitRivalCount?: number): boolean {
    const g = gameId ?? this.lastKnownGameId;
    if (g !== 'old_maid' || this.activeViewMode !== 'tv_broadcast' || this.prefs.cameraIntensity === 'steady') {
      return false;
    }
    if (typeof explicitRivalCount === 'number' && Number.isFinite(explicitRivalCount)) {
      return explicitRivalCount >= 2;
    }
    if (this.dualMonitors?.active && this.dualMonitors.gameId === 'old_maid') {
      return true;
    }
    return this.countAvailableStudioMonitorRivals('old_maid') >= 2;
  }

  private isRockSteadySoloOldMaid(gameId?: GameId | null, explicitRivalCount?: number): boolean {
    const g = gameId ?? this.lastKnownGameId;
    if (g !== 'old_maid' || this.activeViewMode !== 'tv_broadcast' || this.prefs.cameraIntensity === 'steady') {
      return false;
    }
    return !this.isRockSteadyMultiOldMaid(g, explicitRivalCount);
  }

  private isRockSteadyClassicWar(gameId?: GameId | null): boolean {
    const g = gameId ?? this.lastKnownGameId;
    return g === 'classic_war' && this.activeViewMode === 'tv_broadcast' && this.prefs.cameraIntensity !== 'steady';
  }

  private isRockSteadyAnyMulti(gameId?: GameId | null, explicitRivalCount?: number): boolean {
    return (
      this.isRockSteadyMultiHoldem(gameId, explicitRivalCount) ||
      this.isRockSteadyMultiGoFish(gameId, explicitRivalCount) ||
      this.isRockSteadyMultiBlackjack(gameId, explicitRivalCount) ||
      this.isRockSteadyHearts(gameId, explicitRivalCount) ||
      this.isRockSteadyMultiCrazyEights(gameId, explicitRivalCount) ||
      this.isRockSteadyMultiOldMaid(gameId, explicitRivalCount)
    );
  }

  private isRockSteadySoloZeroDeg(gameId?: GameId | null, explicitRivalCount?: number): boolean {
    return (
      this.isRockSteadyGinRummy(gameId) ||
      this.isRockSteadySoloBlackjack(gameId, explicitRivalCount) ||
      this.isRockSteadySoloCrazyEights(gameId, explicitRivalCount) ||
      this.isRockSteadySoloOldMaid(gameId, explicitRivalCount) ||
      this.isRockSteadyClassicWar(gameId)
    );
  }

  private clearPreviousHandOutcomeState(): void {
    this.chyron = null;
    this.streetActionBySeat = {};
    this.lastBlackjackHandNumber = 0;
    this.lastBlackjackPhase = '';
    this.lastHeartsPhase = '';
    this.lastCrazyEightsPhase = '';
    this.lastActionClubBeatSeq = -1;
    this.lastActionClubSeatRole = null;
    this.lastMoonWatchKey = '';
    this.lastHeartsHudSeen = false;
    this.lastHeartsMoonWatchSeatId = null;
    this.lastHeartsMoonWatchPts = 0;
    this.lastOldMaidDonorSeatId = null;
    this.lastOldMaidPhase = '';
    this.lastOldMaidEventSeq = -1;
    this.lastOldMaidSafeSeatIds.clear();
    this.lastOldMaidLoserSeatId = null;
    this.activeClutchDrama = null;
    this.monitorReactionBySeat = {};
    this.lastHeartsMoonWatchPts = 0;
    this.lastGinRivalMoveSeq = -1;
    this.activeMonitorSpeech = null;
    this.activeMonitorShake = null;
    this.activeMonitorGoldFlash = null;
    for (const entry of Object.values(this.lastSeatTelemetryById)) {
      if (!entry) continue;
      entry.lastActionTag = null;
      entry.lastActionAmount = null;
      entry.lastActionShort = null;
      entry.isFolded = false;
      entry.isAllIn = false;
    }
    if (this.activeActionStatement?.active) {
      const h = `${this.activeActionStatement.headline ?? ''} ${this.activeActionStatement.text ?? ''}`;
      if (
        this.activeActionStatement.outcomeKind === 'win' ||
        this.activeActionStatement.outcomeKind === 'loss' ||
        /\b(?:wins?|busts?|push|loses?|dealer\s+wins|blackjack\s+3:2|hand\s+over|settled|surrender)\b/i.test(h)
      ) {
        this.activeActionStatement = null;
      }
    }
  }

  private parseBlackjackSeatAction(
    rawAction: string | null | undefined,
    opts?: {
      totalLabel?: string | null;
      outcome?: string | null;
      netPayoutChips?: number | null;
      isDealer?: boolean;
    },
  ): { kind: BroadcastMonitorStreetActionKind; label: string } | null {
    const cleanTotal = String(opts?.totalLabel ?? '').replace(/\s+/g, ' ').trim();
    const hasMeaningfulTotal = /[0-9a-z]/i.test(cleanTotal);
    const safeTotal = hasMeaningfulTotal ? cleanTotal : '';
    const numMatch = safeTotal.match(/\b(\d{1,2})\b/);
    const totalNum = numMatch ? numMatch[1] : '';
    const outRaw = String(opts?.outcome ?? '').replace(/\s+/g, ' ').trim();
    const txt = String(rawAction ?? '').replace(/\s+/g, ' ').trim();
    const combined = `${outRaw} ${txt}`.trim();
    const fmtDelta = (n: number | null | undefined, sign: '+' | '-'): string =>
      typeof n === 'number' && Number.isFinite(n) && Math.abs(n) > 0
        ? `${sign}$${Math.round(Math.abs(n)).toLocaleString('en-US')}`
        : '';
    const amtMatch = combined.match(/([+-]?)\s*\$[\d,]+/);
    if (!combined && !safeTotal) return null;
    if (/\b(?:bj\s*21|blackjack|natural\s*21)\b/i.test(combined)) {
      return { kind: 'blackjack', label: 'BJ 21' };
    }
    const arrowTotalNum = combined.match(/(?:→|->)\s*(?:soft\s*)?(\d{1,2})\b/i)?.[1] ?? '';
    if (/\bbust(?:s|ed)?\b/i.test(combined)) {
      const bNum = arrowTotalNum || combined.match(/\bbust(?:s|ed)?\s+(\d{2})\b/i)?.[1] || totalNum;
      return { kind: 'bust', label: bNum ? `BUST ${bNum}` : 'BUST' };
    }
    if (/\bwin(?:s|ner)?\b/i.test(outRaw || txt) && !/\bdealer\s+wins?\b/i.test(combined)) {
      const plus = fmtDelta(opts?.netPayoutChips, '+') || (amtMatch ? `+${amtMatch[0].replace(/^[+-]\s*/, '')}` : '');
      return { kind: 'win', label: plus ? `WIN ${plus}` : 'WIN' };
    }
    if (/\bpush(?:ed)?\b|\btie(?:d)?\b/i.test(combined)) {
      return { kind: 'push', label: 'PUSH' };
    }
    if (/\bsurrender(?:s|ed)?\b/i.test(combined)) {
      return { kind: 'lose', label: 'SURR' };
    }
    if (/\blos(?:e|es|t|s)\b/i.test(outRaw || txt)) {
      const minus = fmtDelta(opts?.netPayoutChips, '-') || (amtMatch ? `-${amtMatch[0].replace(/^[+-]\s*/, '')}` : '');
      return { kind: 'lose', label: minus ? `LOSE ${minus}` : 'LOSE' };
    }
    if (/\bdouble(?:s|d)?\b|2×|2x/i.test(txt)) {
      const dNum = arrowTotalNum || totalNum || txt.match(/\b(\d{1,2})\b/)?.[1] || '';
      return { kind: 'double', label: dNum ? `2× ${dNum}` : 'DOUBLE' };
    }
    if (/\bsplit(?:s)?\b/i.test(txt)) {
      return { kind: 'split', label: 'SPLIT' };
    }
    if (/\bstand(?:s|ing)?\b|\bstay(?:s)?\b/i.test(txt)) {
      const sNum = arrowTotalNum || totalNum || txt.match(/\b(\d{1,2})\b/)?.[1] || '';
      return { kind: 'stand', label: sNum ? `STAND ${sNum}` : 'STAND' };
    }
    if (/\bhit(?:s|ting)?\b|\bdraws?\b/i.test(txt)) {
      const hNum = arrowTotalNum || totalNum || txt.match(/\b(\d{1,2})\b/)?.[1] || '';
      return { kind: 'hit', label: hNum ? `HIT ${hNum}` : 'HIT' };
    }
    if (opts?.isDealer) {
      if (/\bdealer\s+wins?\b/i.test(combined)) {
        return { kind: 'dealer', label: totalNum ? `DEALER ${totalNum}` : 'DEALER WIN' };
      }
      if (/\b(?:peek|reveal|flip|no\s*21|check)\b/i.test(txt)) {
        return { kind: 'dealer', label: safeTotal ? fitBroadcastText(`DEALER ${safeTotal}`, 14) : 'PEEK' };
      }
      if (totalNum) {
        return { kind: 'dealer', label: `DEALER ${totalNum}` };
      }
      if (safeTotal && safeTotal !== '?') {
        return { kind: 'dealer', label: fitBroadcastText(safeTotal.toUpperCase(), 14) };
      }
    }
    // Stage 10 Phase 1B [Critic step_96/98]: Show each seated tablemate's live hand total (`12`, `19`,
    // `Soft 17`) right from opening deal so players can read every rival's total at a glance!
    if (safeTotal && /\d/.test(safeTotal) && !/^\s*\$/.test(safeTotal)) {
      return { kind: 'stand', label: fitBroadcastText(safeTotal.toUpperCase(), 12) };
    }
    return null;
  }

  private resetStreetActionResidueForNewStreet(): void {
    const kept: Record<string, { kind: BroadcastMonitorStreetActionKind; label: string }> = {};
    for (const [seatKey, val] of Object.entries(this.streetActionBySeat)) {
      if (val.kind === 'fold' || val.kind === 'all_in') {
        kept[seatKey] = val;
      }
    }
    this.streetActionBySeat = kept;
    for (const entry of Object.values(this.lastSeatTelemetryById)) {
      if (!entry) continue;
      if (!entry.isFolded && !entry.isAllIn) {
        entry.lastActionTag = null;
        entry.lastActionAmount = null;
        entry.lastActionShort = null;
      }
    }
  }

  private parsePokerStreetAction(
    rawAction: string | null | undefined,
    amount?: number | null,
    isFolded?: boolean,
    isAllIn?: boolean,
  ): { kind: BroadcastMonitorStreetActionKind; label: string } | null {
    const fmtAmt = (n: number | null | undefined): string =>
      typeof n === 'number' && Number.isFinite(n) && n > 0 ? `$${Math.round(n).toLocaleString('en-US')}` : '';
    if (isFolded) return { kind: 'fold', label: 'FOLD' };
    if (isAllIn) {
      const a = fmtAmt(amount);
      return { kind: 'all_in', label: a ? `ALL-IN ${a}` : 'ALL-IN' };
    }
    const txt = String(rawAction ?? '').replace(/\s+/g, ' ').trim();
    if (!txt || /^(?:idle|wait|thinking|posted|blind|sb|bb)$/i.test(txt)) return null;
    const amtMatch = txt.match(/\$[\d,]+/);
    const amtStr = amtMatch ? amtMatch[0] : fmtAmt(amount);
    if (/\bfold(?:s|ed)?\b|\bmuck/i.test(txt)) return { kind: 'fold', label: 'FOLD' };
    if (/\ball[- ]?in\b|\bshove/i.test(txt)) return { kind: 'all_in', label: amtStr ? `ALL-IN ${amtStr}` : 'ALL-IN' };
    if (/\b(?:re-?raise|3-?bet|raise(?:s|d)?)\b/i.test(txt)) {
      return { kind: 'raise', label: amtStr ? `RAISE ${amtStr}` : 'RAISE' };
    }
    if (/\bbet(?:s|ted)?\b/i.test(txt)) {
      return { kind: 'bet', label: amtStr ? `BET ${amtStr}` : 'BET' };
    }
    if (/\bcall(?:s|ed)?\b/i.test(txt)) {
      return { kind: 'call', label: amtStr ? `CALL ${amtStr}` : 'CALL' };
    }
    if (/\bcheck(?:s|ed)?\b/i.test(txt)) return { kind: 'check', label: 'CHECK' };
    return null;
  }

  private buildConciseMonitorSpeech(
    rawHeadline: string,
    gameId?: GameId,
    toneHint?: 'gold' | 'emerald' | 'cobalt' | 'crimson' | 'slate',
  ): { text: string; tone: 'gold' | 'emerald' | 'cobalt' | 'crimson' | 'slate' } | null {
    const clean = String(rawHeadline || '').replace(/\s+/g, ' ').trim();
    if (!clean) return null;
    if (gameId === 'poker_holdem' || gameId === 'blackjack') {
      // Stage 9/10: Suppress floating Hold'em & Blackjack speech bubbles completely —
      // color-coded footer action pills + gold spotlight + card/chip flights + Hero Action Plaque tell the full story cleanly!
      return null;
    }
    if (gameId === 'go_fish') {
      if (/match!?\s*go\s*again|fished\s+wish/i.test(clean)) return { text: 'Match! Again!', tone: 'gold' };
      if (/go\s*fish/i.test(clean)) return { text: 'Go Fish!', tone: 'cobalt' };
      const giveCnt = clean.match(/\b(one|two|three|1|2|3)\b/i);
      if (/gives?|here'?s|hands?\s+over/i.test(clean)) {
        const numWord = giveCnt ? giveCnt[1].toLowerCase() : '1';
        const n = numWord === 'one' ? '1' : numWord === 'two' ? '2' : numWord === 'three' ? '3' : numWord;
        return { text: `Here's ${n}!`, tone: 'emerald' };
      }
      const askRankMatch = clean.match(/\b(aces|kings|queens|jacks|10s|[2-9]s|ace|king|queen|jack|10|[2-9])\b\??$/i);
      if (askRankMatch) {
        const r = askRankMatch[1];
        const plural = /s$/i.test(r) ? r : /^(ace|king|queen|jack)$/i.test(r) ? `${r}s` : `${r}s`;
        return { text: `${plural}?`, tone: toneHint ?? 'gold' };
      }
    }
    const words = clean.split(' ').slice(0, 3).join(' ');
    return words ? { text: fitBroadcastText(words, 18), tone: toneHint ?? 'gold' } : null;
  }

  public setZeroWordSaladMode(enabled: boolean): void {
    this.zeroWordSaladMode = Boolean(enabled);
    if (this.zeroWordSaladMode) {
      this.banterQueue.dismissActive();
    }
  }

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
    const stmtGame = spec.gameId ?? this.lastKnownGameId;
    if (
      stmtGame === 'blackjack' &&
      this.isBlackjackHeroTurnNow &&
      /\bdealer\s+(?:reveals?|peek|flips?)\b/i.test(rawHeadline)
    ) {
      return this.activeActionStatement ? { ...this.activeActionStatement } : null;
    }
    // Stage 12 `[S12-WAR-03]`: Replace misleading directional `YOU ▸ HANK` arrows in Classic War
    // with simultaneous language (`WAR BURN X/3` / `YOU vs HANK`)!
    const sanitizeWarDirectional = (s: string): string =>
      stmtGame === 'classic_war'
        ? s
            .replace(/\bYOU\s*(?:▸|->|→)\s*([A-Z][A-Z0-9 .'-]{1,16})\s*(?:[·•/|:-]\s*)?/gi, (_m, rName: string) =>
              /\b(?:BURN|WAR|STAKE|POT)\b/i.test(s) ? '' : `YOU vs ${rName.trim()} · `,
            )
            .replace(/^\s*[·•/|-]\s*/, '')
            .trim() || s
        : s;
    const headline = fitBroadcastText(sanitizeWarDirectional(rawHeadline), ACTION_STATEMENT_MAX_CHARS);
    const rawText = sanitizeWarDirectional(String(spec.text || spec.headline || '').replace(/\s+/g, ' ').trim());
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

  private makeFeltMaxOverheadShot(blendMs = 260): BroadcastDirectorShotRequest {
    const tc = this.tableCam.getSnapshot();
    const isCompactLand =
      tc.orientation === 'landscape' && tc.viewportHeight > 0 && tc.viewportHeight <= 540;
    return {
      preset: 'overhead_felt_action',
      yawOffsetRad: 0,
      steepTableOnlyOverhead: true,
      shallowDofBokeh: false,
      bokehStrength01: 0,
      fov: isCompactLand ? 32 : tc.orientation === 'landscape' ? 34 : 42,
      blendMs,
      holdMs: 0,
    };
  }

  public requestHeadTurnPovGlance(
    _target: HeadTurnPovTargetKind,
    nowMs: number,
    _opts?: { focusSeatOrId?: string | null; activeRivalCount?: number },
  ): BroadcastCameraDecision {
    const synced = this.syncCameraViewMode('classic_seated', nowMs);
    return this.makeAcceptedCameraDecision(1, 'overhead_felt_action', synced.shotRequest, true);
  }

  public requestHeadTurnPovManualLook(
    _deltaYawRad: number,
    _deltaPitchRad: number,
    nowMs: number,
    _opts?: { activeRivalCount?: number },
  ): BroadcastCameraDecision {
    return this.requestHeadTurnPovGlance('hero_hand', nowMs);
  }

  public getCameraState(nowMs?: number): BroadcastCameraState {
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
      this.camera = { ...this.camera, tier: 2, cutawayKind: 'iso_actor_0deg', directorOwned: true, focusSeatOrId: pending.winnerSeatId, leanDeg: 0, activeUntilMs: 0, shotRequest: victoryShot };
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
        const settleTotal =
          this.budgetCamAMs + this.budgetCamBMs + this.budgetCamCMs + this.budgetCamDMs;
        const settleOverheadPct = settleTotal > 0 ? (this.budgetCamBMs / settleTotal) * 100 : 0;
        const settleIsoPct = settleTotal > 0 ? (this.budgetCamAMs / settleTotal) * 100 : 0;
        const seatedMonitorRivalsNow = Math.max(
          this.countAvailableStudioMonitorRivals(this.lastKnownGameId),
          this.lastKnownActiveRivalCount,
        );
        const isMultiRivalRockSteadySettle =
          (this.lastKnownGameId === 'poker_holdem' ||
            this.lastKnownGameId === 'go_fish' ||
            this.lastKnownGameId === 'hearts' ||
            this.lastKnownGameId === 'crazy_eights' ||
            this.lastKnownGameId === 'blackjack') &&
          seatedMonitorRivalsNow >= 2;
        const settleToIso =
          isMultiRivalRockSteadySettle
            ? false
            : seatedMonitorRivalsNow <= 1 ||
              (seatedMonitorRivalsNow !== 2 &&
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
          : this.makeTvShot('overhead_felt_action', { steepTableOnlyOverhead: true });
        this.activeSplitScreen = null;
        this.playerAngleTurnsHeld = 0;
        this.camera = { ...this.camera, tier: 1, cutawayKind: settleToIso ? 'iso_actor_0deg' : 'overhead_felt_action', directorOwned: true, focusSeatOrId: settleToIso ? 'north' : null, leanDeg: 0, activeUntilMs: 0, shotRequest: settleShot };
        if (
          !settleToIso &&
          !this.showdown?.active &&
          (!this.dualMonitors?.active ||
            (this.lastKnownGameId === 'go_fish' && this.dualMonitors.mode !== 'interactive_target')) &&
          !this.isGoFishAwaitingHumanReply &&
          this.lastKnownActiveRivalCount >= 2
        ) {
          if (this.lastKnownGameId === 'go_fish' && this.lastGoFishInteractiveMonitors) {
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
            this.activateStudioMonitorsForMatch({ gameId: 'poker_holdem', emitLowerThird: false }, nowMs);
          } else if (
            this.lastKnownGameId === 'hearts' ||
            this.lastKnownGameId === 'crazy_eights' ||
            this.lastKnownGameId === 'old_maid'
          ) {
            this.activateStudioMonitorsForMatch({ gameId: this.lastKnownGameId, emitLowerThird: false }, nowMs);
          }
        }
      } else {
        this.activeSplitScreen = null;
        this.camera = { ...this.camera, tier: 0, cutawayKind: null, directorOwned: false, focusSeatOrId: null, leanDeg: 0, activeUntilMs: 0, shotRequest: null };
      }
    }
    const clutchSpot01 = this.getActiveClutchSpotlightLevel(nowMs);
    const enrichedShot = this.camera.shotRequest
      ? {
          ...this.camera.shotRequest,
          ...(clutchSpot01 > 0
            ? {
                spotlightDim01: Math.max(
                  typeof this.camera.shotRequest.spotlightDim01 === 'number'
                    ? this.camera.shotRequest.spotlightDim01
                    : 0,
                  clutchSpot01,
                ),
              }
            : {}),
        }
      : null;
    return {
      ...this.camera,
      shotRequest: enrichedShot,
    };
  }

  /**
   * Stage 13 Chunk 1 Tripod Clutch Beat Orchestrator (`0..1`, ZERO camera flips / ZERO side-views):
   * Returns calibrated pool-spotlight intensity `[0..0.95]` on true climax beats across all 8 games
   * so `main.ts`, `TableStage`, `AudioEngine`, and `BroadcastChrome` breathe inside the locked tripod frame.
   */
  public getActiveClutchSpotlightLevel(nowMs?: number): number {
    if (
      this.showdown?.active ||
      this.prefs.cameraIntensity === 'steady' ||
      this.activeViewMode === 'classic_seated'
    ) {
      return 0;
    }
    let level = 0;
    if (this.activeClutchDrama?.active && typeof this.activeClutchDrama.level01 === 'number') {
      const freshEnough =
        nowMs === undefined ||
        this.activeClutchDrama.updatedAtMs <= 0 ||
        nowMs - this.activeClutchDrama.updatedAtMs <= 14_000;
      if (freshEnough) {
        level = Math.max(level, clamp(this.activeClutchDrama.level01, 0, 0.95));
      }
    }
    if (this.allInEquity?.isFaceUpRunout) {
      level = Math.max(level, 0.88);
    }
    if (this.tableCue?.kind === 'river_sweat' || this.tableCue?.kind === 'blackjack_double_peel') {
      level = Math.max(level, 0.78);
    }
    if (this.activeSplitScreen?.active) {
      const sr = String(this.activeSplitScreen.reason ?? '');
      if (/allin|all_in|river_sweat|old_maid_final|war_tie|gin_knock/i.test(sr)) {
        level = Math.max(level, 0.84);
      }
    }
    if (this.lastKnownGameId === 'hearts' && this.lastHeartsMoonWatchPts >= 22) {
      level = Math.max(level, 0.82);
    }
    if (this.activeSpotlightDim01 > 0) {
      level = Math.max(level, clamp(this.activeSpotlightDim01, 0, 0.88));
    }
    return level >= 0.15 ? Math.round(clamp(level, 0, 0.95) * 1000) / 1000 : 0;
  }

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
    return (
      reason === 'poker_allin_showdown' ||
      reason === 'poker_hero_allin_runout' ||
      reason === 'old_maid_final_two'
    );
  }

  public requestPlayerTurnShot(
    req: {
      gameId?: GameId;
      rivalCount?: number;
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
    const explicitRc = req.activeRivalCount ?? req.rivalCount;
    if (typeof explicitRc === 'number' && Number.isFinite(explicitRc) && explicitRc > 0) {
      this.lastKnownActiveRivalCount = Math.max(1, Math.round(explicitRc));
    }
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
      return { accepted: false, reason: 'steady_mode_suppressed', tier: 0, cutawayKind: null, directorOwned: false, shotRequest: null, leanDeg: 0, cooldownRemainingMs: this.getTier2CooldownRemainingMs(nowMs) };
    }
    if (req.gameId === 'blackjack' && req.blackjackPhase === 'betting') {
      this.clearPreviousHandOutcomeState();
    }
    if (
      this.activeSplitScreen?.active &&
      !this.isHeroCommittedRunoutSplit() &&
      (req.gameId === 'blackjack' || req.gameId === 'gin_rummy' || nowMs >= this.splitScreenProtectedHoldUntilMs)
    ) {
      this.activeSplitScreen = null;
      this.splitScreenProtectedHoldUntilMs = 0;
      this.protectedShotUntilMs = 0;
      this.protectedMicroWinUntilMs = 0;
      if (this.camera.cutawayKind === 'split_screen_duel' || this.camera.shotRequest?.preset === 'split_screen_duel') {
        const cleanRivals = req.activeRivalCount ?? req.rivalCount ?? this.lastKnownActiveRivalCount;
        const cleanPreset: DirectorShotPreset =
          cleanRivals >= 2 && (req.gameId !== 'blackjack' || this.countAvailableStudioMonitorRivals('blackjack') >= 2)
            ? 'overhead_felt_action'
            : 'iso_actor_0deg';
        const needsFeltCtx =
          req.gameId === 'gin_rummy' || req.gameId === 'blackjack' || req.gameId === 'crazy_eights';
        this.camera = {
          ...this.camera,
          cutawayKind: cleanPreset,
          shotRequest: {
            preset: cleanPreset,
            ...(cleanPreset === 'overhead_felt_action'
              ? { steepTableOnlyOverhead: true }
              : {
                  focusSeatOrId: this.resolveLiveNonEliminatedRivalSeatId(
                    this.camera.focusSeatOrId,
                    'north',
                    req.gameId,
                  ),
                  ...(needsFeltCtx ? { preserveFeltContext: true } : {}),
                }),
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
    const isStuckOnPortraitSideSeatPoker = Boolean(
      req.gameId === 'poker_holdem' &&
        !this.activeSplitScreen?.active &&
        (this.camera.cutawayKind === 'close_up_rival' ||
          this.camera.cutawayKind === 'rival_pan_iso' ||
          (this.camera.cutawayKind === 'iso_actor_0deg' &&
            Boolean(this.camera.focusSeatOrId) &&
            (this.isSeatEliminated(this.camera.focusSeatOrId, 'poker_holdem') ||
              (!/^(north|dealer)$/i.test(this.camera.focusSeatOrId!.trim()) &&
                (this.countAvailableStudioMonitorRivals('poker_holdem') >= 2 ||
                  !this.isSeatEliminated('north', 'poker_holdem')))))),
    );
    if (isStuckOnPortraitSideSeatPoker) {
      this.protectedShotUntilMs = 0;
      this.protectedMicroWinUntilMs = 0;
    }
    const protectedRemMs = this.getRemainingProtectedShotMs(nowMs);
    if (protectedRemMs > 0) {
      this.continuityBlockedAborts += 1;
      return this.makeRejectedCameraDecision('protected_showcase_active', protectedRemMs, null);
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
    const currentBudgetForHero = this.getCameraBudgetTelemetry(nowMs);
    const hasLiveStudioDeckRivals =
      resolvedRivalCount >= 2 &&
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
      req.gameId !== 'poker_holdem' &&
      req.gameId !== 'gin_rummy' &&
      req.gameId !== 'blackjack' &&
      req.gameId !== 'hearts' &&
      req.gameId !== 'crazy_eights' &&
      currentBudgetForHero.totalTrackedMs >= 9000 &&
      currentBudgetForHero.camBOverheadPct > 22;
    const isMultiSeatBlackjackHero =
      req.gameId === 'blackjack' && resolvedRivalCount >= 2 && hasLiveStudioDeckRivals;
    const useSingleRival0degHeroTurn =
      resolvedRivalCount <= 1 ||
      req.gameId === 'gin_rummy' ||
      (req.gameId === 'blackjack' && !isMultiSeatBlackjackHero) ||
      isPortraitPreflopHoldem ||
      isPortraitOverheadSaturatedHero;

    let chosen: 'player_ots' | 'side_duel_angle' | 'master_establishing' | 'iso_actor_0deg' | 'overhead_felt_action';
    const isObliqueOrWidePreferred =
      req.preferredAngle === 'master_establishing' ||
      req.preferredAngle === 'side_duel_angle' ||
      req.preferredAngle === 'player_ots';
    const requestedPreferred =
      isObliqueOrWidePreferred && this.activeViewMode === 'tv_broadcast'
        ? resolvedRivalCount <= 1 || req.gameId === 'gin_rummy' || (req.gameId === 'blackjack' && !isMultiSeatBlackjackHero)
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
      // Stage 10/11 [BUG-S10A-02 + S11-C8-02]: Even on calm-hold reuse, Hero's turn MUST clear stale
      // `[● LIVE]` highlight & gold border off ALL studio-strip rivals (BJ, Hold'em, Hearts, Crazy Eights)!
      if (
        this.dualMonitors?.active &&
        this.dualMonitors.mode === 'studio_strip' &&
        req.gameId !== 'go_fish'
      ) {
        this.dualMonitors = {
          ...this.dualMonitors,
          activeThinkingSeatId: null,
          feeds: this.dualMonitors.feeds.map((f) => ({
            ...f,
            isSelected: false,
            isThinking: false,
          })),
        };
      }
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

    const yawOffsetRad = 0;

    const rawBlendMs =
      req.blendMs !== undefined
        ? Math.round(clamp(req.blendMs, 0, 700))
        : TV_PROGRAM_BUS_HARD_CUT_MS;
    const blendMs = this.applyAntiWhiplashBlend(chosen, rawBlendMs, nowMs);
    const fallbackHeroIsoFocus = this.resolveLiveNonEliminatedRivalSeatId(
      null,
      'north',
      req.gameId,
    );
    const resolvedFocus =
      chosen === 'iso_actor_0deg'
        ? useSingleRival0degHeroTurn && !req.preferredAngle
          ? fallbackHeroIsoFocus
          : this.resolveLiveNonEliminatedRivalSeatId(req.focusSeatOrId, fallbackHeroIsoFocus, req.gameId)
        : chosen === 'overhead_felt_action'
          ? undefined
          : req.focusSeatOrId;
    if (
      chosen === 'overhead_felt_action' &&
      this.activeViewMode === 'tv_broadcast' &&
      req.gameId === 'poker_holdem' &&
      !this.dualMonitors?.active &&
      !this.activeSplitScreen?.active &&
      !this.showdown?.active &&
      this.countAvailableStudioMonitorRivals('poker_holdem') >= 2
    ) {
      this.activateStudioMonitorsForMatch({ gameId: 'poker_holdem', emitLowerThird: false }, nowMs);
    }
    const preserveHeroFelt =
      req.gameId === 'gin_rummy' || req.gameId === 'blackjack' || req.gameId === 'crazy_eights';
    const shotRequest: BroadcastDirectorShotRequest = {
      preset: chosen,
      ...(resolvedFocus ? { focusSeatOrId: resolvedFocus } : {}),
      yawOffsetRad,
      cameraLanguage: 'tv_control_room_cut',
      ...(chosen === 'iso_actor_0deg'
        ? {
            shallowDofBokeh: false,
            bokehStrength01: 0,
            ...(preserveHeroFelt ? { preserveFeltContext: true } : {}),
          }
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
      this.dualMonitors?.mode !== 'interactive_target'
    ) {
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
    } else if (
      chosen === 'iso_actor_0deg' &&
      (req.gameId === 'gin_rummy' || req.gameId === 'blackjack' || req.gameId === 'crazy_eights')
    ) {
      this.dualMonitors = null;
      this.pipFeed = null;
    }
    this.camera = { ...this.camera, tier: 1, cutawayKind: chosen, directorOwned: true, focusSeatOrId: resolvedFocus ?? null, leanDeg: 0, activeUntilMs: 0, shotRequest: shotRequest };
    const nextCamId = this.accumulateCameraBudget(nowMs);
    this.audioBridge?.setCameraPerspectiveMix?.(mapControlRoomCameraToPerspective(nextCamId), {
      seatOrId: resolvedFocus ?? null,
      transitionMs: 50,
    });

    return this.makeAcceptedCameraDecision(1, chosen, shotRequest);
  }

  public requestSplitScreenDuel(
    req: {
      gameId?: GameId;
      reason: SplitScreenDuelReason;
      splitMode?: SplitScreenMode;
      splitLayout?: SplitScreenLayout;
      diagonalStyle?: BroadcastDiagonalSplitStyle;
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
      return { accepted: false, reason: 'steady_mode_suppressed', tier: 0, cutawayKind: null, directorOwned: false, shotRequest: null, leanDeg: 0, cooldownRemainingMs: this.getTier2CooldownRemainingMs(nowMs) };
    }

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

    const isPokerRoutineNonAllInSplit = Boolean(
      req.gameId === 'poker_holdem' &&
        req.reason !== 'poker_allin_showdown' &&
        req.reason !== 'poker_hero_allin_runout' &&
        req.reason !== 'poker_river_sweat',
    );
    const primaryFocusKey = String(lockedFocusSeat ?? '').trim().toLowerCase();
    const isPokerFoldedContender = Boolean(
      req.gameId === 'poker_holdem' &&
        primaryFocusKey &&
        this.lastSeatTelemetryById[primaryFocusKey]?.isFolded === true,
    );
    const isStage10RockSteadyBlockedSplit = Boolean(
      this.activeViewMode === 'tv_broadcast' &&
        (req.reason === 'blackjack_dealer_reveal' ||
          req.gameId === 'blackjack' ||
          req.reason === 'gin_knock_duel' ||
          req.gameId === 'gin_rummy' ||
          req.reason === 'war_tie_duel' ||
          req.gameId === 'classic_war' ||
          (req.gameId === 'old_maid' && req.reason !== 'old_maid_final_two')),
    );
    if (isPokerRoutineNonAllInSplit || isPokerFoldedContender || isStage10RockSteadyBlockedSplit) {
      return this.makeRejectedCameraDecision('split_screen_ineligible', 0, null);
    }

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
      if (dedup.downgradedFromDuplicate && req.priority !== 'P0' && !isPokerHeroSweat) {
        return this.makeRejectedCameraDecision('split_screen_ineligible', 0, null);
      }
    }

    const isP0 = req.priority === 'P0';
    const cooldownRemMs = this.getSplitScreenCooldownRemainingMs(nowMs);
    if (!isP0 && cooldownRemMs > 0) {
      return this.makeRejectedCameraDecision('tier2_cooldown_active', cooldownRemMs, null);
    }

    const microRemMs = this.getRemainingMicroWinLockMs(nowMs);
    if (!req.forcePreemptProtected && !isP0 && microRemMs > 0) {
      this.continuityBlockedAborts += 1;
      return this.makeRejectedCameraDecision('protected_showcase_active', microRemMs, null);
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
    const resolvedSplitLayout: SplitScreenLayout =
      req.gameId === 'poker_holdem'
        ? tc.orientation === 'portrait'
          ? 'stacked'
          : 'side_by_side'
        : (req.splitLayout ?? 'diagonal');
    const resolvedDiagonalStyle: BroadcastDiagonalSplitStyle = (() => {
      if (req.diagonalStyle) return req.diagonalStyle;
      const requested = this.activeTvDirectorSpec?.splitVariant ?? null;
      if (requested && requested !== this.lastDiagonalSplitStyle) return requested;
      const cycle: readonly BroadcastDiagonalSplitStyle[] = ['slash_forward', 'slash_back', 'asymmetric_65_35', 'even_50_50'];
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
    } else {
      this.distinctDramaticStylesUsed.add(`split:${resolvedSplitLayout}`);
    }
    const diagonalCutLineNorm: BroadcastDiagonalCutLineNorm | undefined =
      resolvedSplitLayout === 'diagonal'
        ? solveDiagonalSplitCutLine(tc.orientation, tc.viewportWidth, tc.viewportHeight, resolvedDiagonalStyle)
        : undefined;
    const spotlightDim01 = clamp(Math.max(this.activeSpotlightDim01, isP0 ? 0.68 : 0.36), 0, 0.92);
    const shotRequest: BroadcastDirectorShotRequest = {
      preset: 'split_screen_duel',
      splitMode: mode,
      splitLayout: resolvedSplitLayout,
      ...(diagonalCutLineNorm ? { diagonalCutLineNorm } : {}),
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

    const safeSpectatorXRay =
      (mode === 'rival_vs_rival' || req.isPostHandReplay) && req.spectatorXRayCards?.length
        ? [...req.spectatorXRayCards]
        : undefined;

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
        (req.gameId === 'old_maid' ? 'OLD MAID' : req.gameId === 'go_fish' ? 'GO FISH' : req.gameId === 'classic_war' ? 'CLASSIC WAR' : 'THE CLASSICS'),
      ...(safeSpectatorXRay ? { spectatorXRayCards: safeSpectatorXRay } : {}),
      splitLayout: resolvedSplitLayout,
      ...(diagonalCutLineNorm ? { diagonalCutLineNorm, diagonalStyle: resolvedDiagonalStyle } : {}),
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

  public setBroadcastStylePreference(_style: BroadcastStyleId): TelevisedBroadcastStyleId {
    this.broadcastStylePref = 'championship_wsop';
    this.activeTelevisedStyle = 'championship_wsop';
    this.activeTvStyle = 'sports_network_live';
    this.syncAudioBroadcastStyle('championship_wsop');
    return 'championship_wsop';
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

  private getTelevisedStyleRhythmProfile(): {
    holdMul: number;
    spotlightBoost: number;
    preferSingleFeedIso: boolean;
  } {
    return { holdMul: 1.0, spotlightBoost: 0.0, preferSingleFeedIso: false };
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

  public requestSeatedHeadTurnGlance(
    req: {
      gameId?: GameId;
      focusSeatOrId?: string;
      seatCompass: BroadcastSeatCompass;
      holdMs?: number;
      blendMs?: number;
      forcePreemptProtected?: boolean;
    },
    nowMs: number,
  ): BroadcastCameraDecision {
    // Producer Stage 9/10 Hard Law: ZERO side-view / seated head-turn glances in `tv_broadcast`!
    // Multi-rival Hold'em/Go Fish/Blackjack stay locked on Studio Monitors + `overhead_felt_action`; 2P/1P stay straight-on 0° `iso_actor_0deg`.
    if (this.activeViewMode === 'tv_broadcast' && this.prefs.cameraIntensity !== 'steady') {
      const targetGame = req.gameId ?? this.lastKnownGameId;
      if (this.isRockSteadyAnyMulti(targetGame)) {
        const steadyShot =
          this.camera.shotRequest && this.camera.cutawayKind === 'overhead_felt_action'
            ? { ...this.camera.shotRequest }
            : this.makeTvShot('overhead_felt_action', { steepTableOnlyOverhead: true });
        return this.makeAcceptedCameraDecision(
          this.camera.tier,
          'overhead_felt_action',
          steadyShot,
          true,
          'calm_hold_preserved',
          0,
        );
      }
      const preserveCtx =
        targetGame === 'gin_rummy' ||
        targetGame === 'blackjack' ||
        targetGame === 'crazy_eights' ||
        targetGame === 'old_maid' ||
        targetGame === 'classic_war';
      const focus = preserveCtx
        ? 'north'
        : isDistinctNonHumanRivalId(req.focusSeatOrId)
          ? req.focusSeatOrId!.trim()
          : 'north';
      const isoZeroShot: BroadcastDirectorShotRequest = {
        preset: 'iso_actor_0deg',
        focusSeatOrId: focus,
        ...(preserveCtx ? { preserveFeltContext: true } : {}),
        yawOffsetRad: 0,
        cameraLanguage: 'tv_control_room_cut',
        shallowDofBokeh: false,
        bokehStrength01: 0,
        blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
        holdMs: 0,
      };
      this.camera = { ...this.camera, tier: 1, cutawayKind: 'iso_actor_0deg', directorOwned: true, focusSeatOrId: focus, leanDeg: 0, activeUntilMs: 0, shotRequest: isoZeroShot };
      return this.makeAcceptedCameraDecision(1, 'iso_actor_0deg', isoZeroShot);
    }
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
    this.getCameraState(nowMs);
    return true;
  }

  public requestCameraShot(req: BroadcastCameraRequest, nowMs: number): BroadcastCameraDecision {
    this.getCameraState(nowMs);
    const tc = this.tableCam.getSnapshot();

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

    if (req.tier === 0) {
      const isClassicSteady = this.prefs.cameraIntensity === 'steady';
      // Stage 11 RC2 [RC1-P0-01]: NEVER drop 4P/6-Max Hold'em (or multi-rival Hearts/C8/GoFish/BJ)
      // to `preset: 'seated'` (`cutawayKind: null`) when rivals fold down to `activeRivalCount <= 2`!
      const seatedMonitorCountTier0 = Math.max(
        this.countAvailableStudioMonitorRivals(this.lastKnownGameId),
        this.lastKnownActiveRivalCount,
      );
      const protectMultiRivalOverhead =
        !isClassicSteady &&
        this.activeViewMode === 'tv_broadcast' &&
        (this.lastKnownGameId === 'poker_holdem' ||
          this.lastKnownGameId === 'hearts' ||
          this.lastKnownGameId === 'crazy_eights' ||
          this.lastKnownGameId === 'go_fish' ||
          this.lastKnownGameId === 'old_maid' ||
          this.lastKnownGameId === 'blackjack') &&
        seatedMonitorCountTier0 >= 2;
      const shotRequest: DirectorShotRequest = isClassicSteady
        ? this.makeFeltMaxOverheadShot(req.blendMs ?? 260)
        : protectMultiRivalOverhead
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
      const keepOverheadOwned = Boolean(isClassicSteady || protectMultiRivalOverhead);
      this.camera = {
        ...this.camera,
        tier: keepOverheadOwned ? 1 : 0,
        cutawayKind: keepOverheadOwned ? 'overhead_felt_action' : null,
        directorOwned: keepOverheadOwned,
        focusSeatOrId: null,
        leanDeg: 0,
        activeUntilMs: 0,
        shotRequest: shotRequest,
      };
      if (protectMultiRivalOverhead && this.lastKnownGameId && !this.activeSplitScreen?.active) {
        this.activateStudioMonitorsForMatch({ gameId: this.lastKnownGameId, emitLowerThird: false }, nowMs);
      }
      return {
        accepted: true,
        reason: 'applied',
        tier: protectMultiRivalOverhead ? 1 : 0,
        cutawayKind: protectMultiRivalOverhead ? 'overhead_felt_action' : null,
        directorOwned: protectMultiRivalOverhead,
        shotRequest,
        leanDeg: 0,
        cooldownRemainingMs: this.getTier2CooldownRemainingMs(nowMs),
      };
    }

    if (this.prefs.cameraIntensity === 'steady' && req.cutawayKind !== 'table_cam') {
      return { accepted: false, reason: 'steady_mode_suppressed', tier: 0, cutawayKind: null, directorOwned: false, shotRequest: null, leanDeg: 0, cooldownRemainingMs: this.getTier2CooldownRemainingMs(nowMs) };
    }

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

    const cutawayKind: BroadcastCutawayKind = req.cutawayKind ?? 'macro_felt';
    const isP0Climax = req.priority === 'P0';
    const isManualTableCam = cutawayKind === 'table_cam' && tc.active;
    const cooldownLeft = this.getTier2CooldownRemainingMs(nowMs);

    if (!isP0Climax && !isManualTableCam && cooldownLeft > 0) {
      return this.makeRejectedCameraDecision('tier2_cooldown_active', cooldownLeft, null);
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
      return { accepted: false, reason: 'steady_mode_suppressed', tier: 0, cutawayKind: null, directorOwned: false, shotRequest: null, leanDeg: 0, cooldownRemainingMs: this.getTier2CooldownRemainingMs(nowMs) };
    }

    // Stage 12 Producer P0: ZERO per-card camera zoom/pan bounce in Rock-Steady Multi (`3P/4P` Old Maid/Hearts/C8/Hold'em/BJ/GoFish)
    // or Rock-Steady Solo (`2P` Old Maid/Classic War/Gin/BJ/C8)!
    if (this.activeViewMode === 'tv_broadcast' && !this.showdown?.active) {
      if (this.isRockSteadyAnyMulti(this.lastKnownGameId)) {
        const steadyMulti =
          this.camera.cutawayKind === 'overhead_felt_action' && this.camera.shotRequest
            ? { ...this.camera.shotRequest }
            : this.makeTvShot('overhead_felt_action', { steepTableOnlyOverhead: true });
        return this.makeAcceptedCameraDecision(1, 'overhead_felt_action', steadyMulti, true, 'calm_hold_preserved', 0);
      }
      if (this.isRockSteadySoloZeroDeg(this.lastKnownGameId)) {
        const steadySolo: BroadcastDirectorShotRequest = {
          preset: 'iso_actor_0deg',
          focusSeatOrId: 'north',
          preserveFeltContext: true,
          yawOffsetRad: 0,
          cameraLanguage: 'tv_control_room_cut',
          shallowDofBokeh: false,
          bokehStrength01: 0,
          blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
          holdMs: 0,
        };
        this.camera = { ...this.camera, tier: 1, cutawayKind: 'iso_actor_0deg', directorOwned: true, focusSeatOrId: 'north', leanDeg: 0, activeUntilMs: 0, shotRequest: steadySolo };
        return this.makeAcceptedCameraDecision(1, 'iso_actor_0deg', steadySolo, true, 'calm_hold_preserved', 0);
      }
    }

    const microRemMs = this.getRemainingMicroWinLockMs(nowMs);
    if (!req.forcePreemptProtected && microRemMs > 0) {
      this.continuityBlockedAborts += 1;
      return this.makeRejectedCameraDecision('protected_showcase_active', microRemMs, null);
    }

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
      return this.makeRejectedCameraDecision('tier2_cooldown_active', Math.ceil(minHoldMs - elapsedSinceCut), null);
    }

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
    const preservePortraitFelt =
      this.activeViewMode === 'tv_broadcast' &&
      (this.lastKnownGameId === 'gin_rummy' || this.lastKnownGameId === 'blackjack');
    const shotRequest: BroadcastDirectorShotRequest = {
      preset: resolvedRivalPreset,
      focusSeatOrId: preservePortraitFelt ? 'north' : req.focusSeatOrId,
      ...(preservePortraitFelt ? { preserveFeltContext: true } : {}),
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
    this.camera = { ...this.camera, tier: 2, cutawayKind: resolvedRivalKind, directorOwned: true, focusSeatOrId: req.focusSeatOrId, leanDeg: 0, activeUntilMs: nowMs + holdMs, shotRequest: shotRequest };
    this.accumulateCameraBudget(nowMs);

    return this.makeAcceptedCameraDecision(2, resolvedRivalKind, shotRequest);
  }

  public requestRivalBroadcastFocus(
    req: {
      gameId?: GameId;
      focusSeatOrId: string;
      seatCompass: BroadcastSeatCompass;
      isDramatic?: boolean;
      isThinkingFocus?: boolean;
      isRoutineAction?: boolean;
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
      return { accepted: false, reason: 'steady_mode_suppressed', tier: 0, cutawayKind: null, directorOwned: false, shotRequest: null, leanDeg: 0, cooldownRemainingMs: this.getTier2CooldownRemainingMs(nowMs) };
    }
    const microRemMs = this.getRemainingMicroWinLockMs(nowMs);
    if (!req.forcePreemptProtected && microRemMs > 0) {
      this.continuityBlockedAborts += 1;
      return this.makeRejectedCameraDecision('protected_showcase_active', microRemMs, null);
    }

    if (
      this.activeViewMode === 'tv_broadcast' &&
      !this.showdown?.active &&
      !this.activeSplitScreen?.active &&
      this.dualMonitors?.active &&
      this.isRockSteadyAnyMulti(req.gameId)
    ) {
      const targetMultiGame = req.gameId ?? this.lastKnownGameId;
      if (
        (targetMultiGame === 'poker_holdem' ||
          targetMultiGame === 'blackjack' ||
          targetMultiGame === 'hearts' ||
          targetMultiGame === 'crazy_eights' ||
          targetMultiGame === 'old_maid') &&
        isDistinctNonHumanRivalId(req.focusSeatOrId)
      ) {
        this.activateStudioMonitorsForMatch(
          {
            gameId: targetMultiGame,
            activeSeatId: req.focusSeatOrId,
            emitLowerThird: false,
          },
          nowMs,
        );
      }
      return this.makeAcceptedCameraDecision(
        this.camera.tier,
        this.camera.cutawayKind,
        this.camera.shotRequest ? { ...this.camera.shotRequest } : null,
        this.camera.directorOwned,
        'calm_hold_preserved',
        0,
      );
    }
    if (
      this.activeViewMode === 'tv_broadcast' &&
      !this.showdown?.active &&
      !this.activeSplitScreen?.active &&
      this.isRockSteadySoloZeroDeg(req.gameId)
    ) {
      if (
        req.gameId === 'blackjack' &&
        !req.forcePreemptProtected &&
        req.seatCompass !== 'north' &&
        req.focusSeatOrId !== 'dealer'
      ) {
        return this.makeRejectedCameraDecision('calm_hold_preserved', 0, null);
      }
      this.dualMonitors = null;
      this.pipFeed = null;
      if (this.camera.cutawayKind === 'iso_actor_0deg' && this.camera.directorOwned && this.camera.shotRequest?.preserveFeltContext) {
        return this.makeAcceptedCameraDecision(
          this.camera.tier,
          'iso_actor_0deg',
          { ...this.camera.shotRequest },
          true,
          'calm_hold_preserved',
          0,
        );
      }
      const soloIsoShot: BroadcastDirectorShotRequest = {
        preset: 'iso_actor_0deg',
        focusSeatOrId: 'north',
        preserveFeltContext: true,
        yawOffsetRad: 0,
        cameraLanguage: 'tv_control_room_cut',
        shallowDofBokeh: false,
        bokehStrength01: 0,
        blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
        holdMs: 0,
      };
      this.camera = { ...this.camera, tier: 1, cutawayKind: 'iso_actor_0deg', directorOwned: true, focusSeatOrId: 'north', leanDeg: 0, activeUntilMs: 0, shotRequest: soloIsoShot };
      this.accumulateCameraBudget(nowMs);
      return this.makeAcceptedCameraDecision(1, 'iso_actor_0deg', soloIsoShot);
    }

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
      return this.makeRejectedCameraDecision('calm_hold_preserved', 0, null);
    }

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
      return { accepted: false, reason: 'steady_mode_suppressed', tier: 0, cutawayKind: null, directorOwned: false, shotRequest: null, leanDeg: 0, cooldownRemainingMs: this.getTier2CooldownRemainingMs(nowMs) };
    }

    if (req.reason === 'war_duel_flip') {
      return { accepted: false, reason: 'routine_war_flip_suppressed', tier: 0, cutawayKind: null, directorOwned: false, shotRequest: null, leanDeg: 0, cooldownRemainingMs: this.getTier2CooldownRemainingMs(nowMs) };
    }

    // Stage 11/12 Producer P0 Rock-Steady Lock: NEVER cut away into `macro_felt`, `split_screen_duel`,
    // `card_laydown_overhead`, or `table_showcase_overhead` on routine tricks, flips, plucks, or pairs!
    const macroTargetGame = req.gameId ?? this.lastKnownGameId;
    if (
      this.activeViewMode === 'tv_broadcast' &&
      !this.showdown?.active &&
      (this.isRockSteadyHearts(macroTargetGame) ||
        this.isRockSteadyMultiCrazyEights(macroTargetGame) ||
        this.isRockSteadyMultiOldMaid(macroTargetGame))
    ) {
      if (!this.dualMonitors?.active && macroTargetGame) {
        this.activateStudioMonitorsForMatch(
          { gameId: macroTargetGame, activeSeatId: req.focusSeatOrId ?? null, emitLowerThird: false },
          nowMs,
        );
      }
      const steadyMacroShot =
        this.camera.cutawayKind === 'overhead_felt_action' && this.camera.shotRequest
          ? { ...this.camera.shotRequest }
          : this.makeTvShot('overhead_felt_action', { steepTableOnlyOverhead: true });
      let heartsMwHold = 0;
      if (req.reason === 'hearts_qspade' || req.reason === 'hearts_moon_threat' || req.reason === 'hearts_broken') {
        heartsMwHold = Math.round(clamp((req.durationMs ?? 1550) * PACE_PRESET_MULTIPLIERS[this.prefs.pacePreset], 1250, 2400));
        this.protectedMicroWinUntilMs = Math.max(this.protectedMicroWinUntilMs, nowMs + heartsMwHold);
        this.protectedShotUntilMs = Math.max(this.protectedShotUntilMs, nowMs + heartsMwHold);
      }
      this.activeSplitScreen = null;
      this.pipFeed = null;
      this.camera = {
        ...this.camera,
        tier: 1,
        cutawayKind: 'overhead_felt_action',
        directorOwned: true,
        focusSeatOrId: null,
        leanDeg: 0,
        activeUntilMs: heartsMwHold > 0 ? nowMs + heartsMwHold : 0,
        shotRequest: steadyMacroShot,
      };
      return this.makeAcceptedCameraDecision(1, 'overhead_felt_action', steadyMacroShot, true, 'calm_hold_preserved', 0);
    }
    if (
      this.activeViewMode === 'tv_broadcast' &&
      !this.showdown?.active &&
      (this.isRockSteadySoloCrazyEights(macroTargetGame) ||
        this.isRockSteadySoloOldMaid(macroTargetGame) ||
        this.isRockSteadyClassicWar(macroTargetGame))
    ) {
      this.dualMonitors = null;
      this.pipFeed = null;
      this.activeSplitScreen = null;
      const steadySoloIso: BroadcastDirectorShotRequest = {
        preset: 'iso_actor_0deg',
        focusSeatOrId: 'north',
        preserveFeltContext: true,
        yawOffsetRad: 0,
        cameraLanguage: 'tv_control_room_cut',
        shallowDofBokeh: false,
        bokehStrength01: 0,
        blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
        holdMs: 0,
      };
      this.camera = { ...this.camera, tier: 1, cutawayKind: 'iso_actor_0deg', directorOwned: true, focusSeatOrId: 'north', leanDeg: 0, activeUntilMs: 0, shotRequest: steadySoloIso };
      return this.makeAcceptedCameraDecision(1, 'iso_actor_0deg', steadySoloIso, true, 'calm_hold_preserved', 0);
    }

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
      this.camera = { ...this.camera, tier: 1, cutawayKind: 'overhead_felt_action', directorOwned: true, focusSeatOrId: req.focusSeatOrId ?? 'dealer', leanDeg: 0, activeUntilMs: nowMs + peekHoldMs, shotRequest: shotRequest };
      this.accumulateCameraBudget(nowMs);
      return this.makeAcceptedCameraDecision(1, 'overhead_felt_action', shotRequest);
    }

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
      return { accepted: false, reason: 'steady_mode_suppressed', tier: 0, cutawayKind: null, directorOwned: false, shotRequest: null, leanDeg: 0, cooldownRemainingMs: this.getTier2CooldownRemainingMs(nowMs) };
    }

    const showcaseTargetGame = req.gameId ?? this.lastKnownGameId;
    if (
      this.activeViewMode === 'tv_broadcast' &&
      !this.showdown?.active &&
      (this.isRockSteadyHearts(showcaseTargetGame) ||
        this.isRockSteadyMultiCrazyEights(showcaseTargetGame) ||
        this.isRockSteadyMultiOldMaid(showcaseTargetGame))
    ) {
      if (!this.dualMonitors?.active && showcaseTargetGame) {
        this.activateStudioMonitorsForMatch(
          { gameId: showcaseTargetGame, activeSeatId: req.focusSeatOrId ?? null, emitLowerThird: false },
          nowMs,
        );
      }
      const steadyOvShot =
        this.camera.cutawayKind === 'overhead_felt_action' && this.camera.shotRequest
          ? { ...this.camera.shotRequest }
          : this.makeTvShot('overhead_felt_action', { steepTableOnlyOverhead: true });
      this.activeSplitScreen = null;
      this.pipFeed = null;
      this.camera = { ...this.camera, tier: 1, cutawayKind: 'overhead_felt_action', directorOwned: true, focusSeatOrId: null, leanDeg: 0, activeUntilMs: 0, shotRequest: steadyOvShot };
      return this.makeAcceptedCameraDecision(1, 'overhead_felt_action', steadyOvShot, true, 'calm_hold_preserved', 0);
    }
    if (
      this.activeViewMode === 'tv_broadcast' &&
      !this.showdown?.active &&
      (this.isRockSteadySoloCrazyEights(showcaseTargetGame) ||
        this.isRockSteadySoloOldMaid(showcaseTargetGame) ||
        this.isRockSteadyClassicWar(showcaseTargetGame))
    ) {
      this.dualMonitors = null;
      this.pipFeed = null;
      this.activeSplitScreen = null;
      const steadySoloShot: BroadcastDirectorShotRequest = {
        preset: 'iso_actor_0deg',
        focusSeatOrId: 'north',
        preserveFeltContext: true,
        yawOffsetRad: 0,
        cameraLanguage: 'tv_control_room_cut',
        shallowDofBokeh: false,
        bokehStrength01: 0,
        blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
        holdMs: 0,
      };
      this.camera = { ...this.camera, tier: 1, cutawayKind: 'iso_actor_0deg', directorOwned: true, focusSeatOrId: 'north', leanDeg: 0, activeUntilMs: 0, shotRequest: steadySoloShot };
      return this.makeAcceptedCameraDecision(1, 'iso_actor_0deg', steadySoloShot, true, 'calm_hold_preserved', 0);
    }

    const isWarSpoils = req.reason === 'war_spoils_reveal';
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
    this.camera = { ...this.camera, tier: 2, cutawayKind: resolvedShowcaseKind, directorOwned: true, focusSeatOrId: req.focusSeatOrId ?? null, leanDeg: 0, activeUntilMs: nowMs + holdMs, shotRequest: shotRequest };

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
      return { accepted: false, reason: 'steady_mode_suppressed', tier: 0, cutawayKind: null, directorOwned: false, shotRequest: null, leanDeg: 0, cooldownRemainingMs: this.getTier2CooldownRemainingMs(nowMs) };
    }
    const microRemMs = this.getRemainingMicroWinLockMs(nowMs);
    if (!req.forcePreemptProtected && microRemMs > 0) {
      this.continuityBlockedAborts += 1;
      return this.makeRejectedCameraDecision('protected_showcase_active', microRemMs, null);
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
    this.camera = { ...this.camera, tier: 1, cutawayKind: resolvedKind, directorOwned: true, focusSeatOrId: req.focusSeatOrId ?? null, leanDeg: 0, activeUntilMs: nowMs + holdMs, shotRequest: shotRequest };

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
      return { accepted: false, reason: 'steady_mode_suppressed', tier: 0, cutawayKind: null, directorOwned: false, shotRequest: null, leanDeg: 0, cooldownRemainingMs: this.getTier2CooldownRemainingMs(nowMs) };
    }
    const microRemMs = this.getRemainingMicroWinLockMs(nowMs);
    if (!req.forcePreemptProtected && microRemMs > 0) {
      this.continuityBlockedAborts += 1;
      return this.makeRejectedCameraDecision('protected_showcase_active', microRemMs, null);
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

    if (
      !this.isRockSteadyAnyMulti(req.gameId) &&
      !this.isRockSteadySoloZeroDeg(req.gameId) &&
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

    if (this.activeViewMode === 'tv_broadcast') {
      const targetGameId = req.gameId ?? this.lastKnownGameId;
      const useOverheadWall =
        targetGameId !== 'gin_rummy' &&
        (this.lastKnownActiveRivalCount >= 2 || targetGameId === 'poker_holdem');
      const preserveTwoShotFelt = targetGameId === 'gin_rummy' || targetGameId === 'blackjack';
      const resolvedFocus = preserveTwoShotFelt ? 'north' : (req.focusSeatOrId ?? req.seatCompass ?? 'north');
      const zeroDegShot: BroadcastDirectorShotRequest = useOverheadWall
        ? this.makeTvShot('overhead_felt_action', { steepTableOnlyOverhead: true })
        : {
            preset: 'iso_actor_0deg',
            focusSeatOrId: resolvedFocus,
            ...(preserveTwoShotFelt ? { preserveFeltContext: true } : {}),
            yawOffsetRad: 0,
            cameraLanguage: 'tv_control_room_cut',
            shallowDofBokeh: false,
            bokehStrength01: 0,
            blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
            holdMs: 0,
          };
      this.activeSplitScreen = null;
      this.camera = { ...this.camera, tier: 1, cutawayKind: useOverheadWall ? 'overhead_felt_action' : 'iso_actor_0deg', directorOwned: true, focusSeatOrId: useOverheadWall ? null : resolvedFocus, leanDeg: 0, activeUntilMs: 0, shotRequest: zeroDegShot };
      if (useOverheadWall) {
        if (targetGameId && targetGameId !== 'go_fish') {
          const mounted = this.activateStudioMonitorsForMatch(
            { gameId: targetGameId, emitLowerThird: false },
            nowMs,
          );
          if (mounted) this.pipFeed = null;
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
    this.camera = { ...this.camera, tier: 2, cutawayKind: 'master_establishing', directorOwned: true, focusSeatOrId: focus, leanDeg: 0, activeUntilMs: nowMs + holdMs, shotRequest: shotRequest };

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

    if (gameId === 'old_maid') {
      return 'eyes_over_cards';
    }
    if (gameId === 'go_fish') {
      if ((ctx?.rivalCount ?? 0) >= 2 && this.tvRivalTurnCounter % 2 === 1) {
        return 'cross_table_cam';
      }
      return 'eyes_over_cards';
    }
    if (gameId === 'classic_war') {
      return 'eyes_over_cards';
    }
    if (gameId === 'gin_rummy') {
      if (!prevWasRail && this.turnsSinceLastRail >= 4) {
        return this.pickSafeRailAngle(ctx?.seatCompass);
      }
      return 'eyes_over_cards';
    }
    if (gameId === 'crazy_eights') {
      if (!prevWasRail && (ctx?.isSuitReversal || this.turnsSinceLastRail >= 3)) {
        return this.pickSafeRailAngle(ctx?.seatCompass);
      }
      return 'eyes_over_cards';
    }
    if (gameId === 'hearts') {
      if (!prevWasRail && (ctx?.isFreshTrickLead || this.turnsSinceLastRail >= 3)) {
        return this.pickSafeRailAngle(ctx?.seatCompass);
      }
      return 'eyes_over_cards';
    }
    if (gameId === 'poker_holdem') {
      if (!prevWasRail && ctx?.isDramatic && this.turnsSinceLastRail >= 3) {
        return this.pickSafeRailAngle(ctx?.seatCompass);
      }
      return 'eyes_over_cards';
    }
    if (gameId === 'blackjack') {
      return 'eyes_over_cards';
    }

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
    const isClassicPortraitSideHeadTurn =
      this.prefs.cameraIntensity === 'steady' &&
      !isWide &&
      isSideSeat &&
      (req.gameId === 'go_fish' || req.gameId === 'old_maid');
    if (this.prefs.cameraIntensity === 'steady' && !isClassicPortraitSideHeadTurn) {
      return { accepted: false, reason: 'steady_mode_suppressed', tier: 0, cutawayKind: null, directorOwned: false, shotRequest: null, leanDeg: 0, cooldownRemainingMs: this.getTier2CooldownRemainingMs(nowMs) };
    }
    if (isClassicPortraitSideHeadTurn) {
      // Stage 14 `🂡 Felt Max`: selecting a side rival in `classic_seated` updates the top brass Live Match & Memory Ticker
      // target lock while holding the giant-card full-screen `overhead_felt_action` camera 100% rock-steady (0 oblique swings!).
      this.lastSelectedFeltMaxTargetId = req.focusSeatOrId;
      const feltMaxTargetShot = this.makeFeltMaxOverheadShot(0);
      this.camera = {
        ...this.camera,
        tier: 1,
        cutawayKind: 'overhead_felt_action',
        directorOwned: true,
        focusSeatOrId: req.focusSeatOrId,
        leanDeg: 0,
        activeUntilMs: 0,
        shotRequest: feltMaxTargetShot,
      };
      return this.makeAcceptedCameraDecision(1, 'overhead_felt_action', feltMaxTargetShot, true);
    }
    const microRemMs = this.getRemainingMicroWinLockMs(nowMs);
    if (!req.forcePreemptProtected && microRemMs > 0) {
      this.continuityBlockedAborts += 1;
      return this.makeRejectedCameraDecision('protected_showcase_active', microRemMs, null);
    }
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

    // Producer Stage 9/10 Hard Law: ZERO side-view / angled cameras in `tv_broadcast`!
    // Side-view glances (`eyes_over_cards` / `leanDeg`) belong strictly to opt-in `classic_seated` (`Table View`).
    const isTvZeroSideViewLock = Boolean(
      this.activeViewMode === 'tv_broadcast' &&
        !isClassicPortraitSideHeadTurn &&
        (req.gameId === 'poker_holdem' ||
          req.gameId === 'go_fish' ||
          req.gameId === 'gin_rummy' ||
          req.gameId === 'blackjack' ||
          req.gameId === 'hearts' ||
          req.gameId === 'crazy_eights' ||
          req.gameId === 'old_maid' ||
          req.gameId === 'classic_war' ||
          isSideSeat),
    );
    if (isTvZeroSideViewLock) {
      if (this.isRockSteadyAnyMulti(req.gameId)) {
        const targetMultiId = req.gameId ?? this.lastKnownGameId ?? 'poker_holdem';
        if (!this.dualMonitors?.active || targetMultiId === 'old_maid') {
          this.activateStudioMonitorsForMatch(
            {
              gameId: targetMultiId,
              activeSeatId: targetMultiId === 'old_maid' ? this.lastOldMaidDonorSeatId : req.focusSeatOrId,
              emitLowerThird: false,
            },
            nowMs,
          );
        }
        const steadyShot =
          this.camera.shotRequest && this.camera.cutawayKind === 'overhead_felt_action'
            ? { ...this.camera.shotRequest }
            : this.makeTvShot('overhead_felt_action', { steepTableOnlyOverhead: true });
        return this.makeAcceptedCameraDecision(
          this.camera.tier,
          'overhead_felt_action',
          steadyShot,
          true,
          'calm_hold_preserved',
          0,
        );
      }
      if (this.isRockSteadySoloZeroDeg(req.gameId)) {
        if (
          !req.forcePreemptProtected &&
          this.camera.cutawayKind === 'iso_actor_0deg' &&
          this.camera.directorOwned &&
          this.camera.focusSeatOrId === 'north' &&
          this.camera.shotRequest?.preserveFeltContext === true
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
        this.dualMonitors = null;
        this.pipFeed = null;
        const soloIsoShot: BroadcastDirectorShotRequest = {
          preset: 'iso_actor_0deg',
          focusSeatOrId: 'north',
          preserveFeltContext: true,
          yawOffsetRad: 0,
          cameraLanguage: 'tv_control_room_cut',
          shallowDofBokeh: false,
          bokehStrength01: 0,
          blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
          holdMs: 0,
        };
        this.camera = { ...this.camera, tier: 1, cutawayKind: 'iso_actor_0deg', directorOwned: true, focusSeatOrId: 'north', leanDeg: 0, activeUntilMs: 0, shotRequest: soloIsoShot };
        return this.makeAcceptedCameraDecision(1, 'iso_actor_0deg', soloIsoShot);
      }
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
      const isoZeroShot: BroadcastDirectorShotRequest = {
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
      this.lastPortraitCutAtMs = nowMs;
      this.lastPortraitFocusSeatId = req.focusSeatOrId;
      this.camera = { ...this.camera, tier: 1, cutawayKind: 'iso_actor_0deg', directorOwned: true, focusSeatOrId: req.focusSeatOrId, leanDeg: 0, activeUntilMs: 0, shotRequest: isoZeroShot };
      return this.makeAcceptedCameraDecision(1, 'iso_actor_0deg', isoZeroShot);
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
    this.camera = { ...this.camera, tier: 2, cutawayKind: 'eyes_over_cards', directorOwned: true, focusSeatOrId: req.focusSeatOrId, leanDeg: 0, activeUntilMs: persistentHold ? 0 : nowMs + holdMs, shotRequest: shotRequest };

    return this.makeAcceptedCameraDecision(2, 'eyes_over_cards', shotRequest);
  }

  public syncCameraViewMode(
    viewMode: BroadcastCameraViewMode | 'classic',
    nowMs: number,
  ): {
    viewMode: BroadcastCameraViewMode;
    tableCam: TableCamSnapshot;
    shotRequest: BroadcastDirectorShotRequest;
    steadicamEnabled: boolean;
  } {
    // Stage 8 2-Camera Lock (`TV Broadcast` default vs `Table View` `classic_seated`):
    const normalizedMode: BroadcastCameraViewMode =
      viewMode === 'tv_broadcast' ? 'tv_broadcast' : 'classic_seated';
    this.activeViewMode = normalizedMode;
    const prevTc = this.tableCam.getSnapshot();
    const releasedTc = prevTc.active ? this.tableCam.release() : prevTc;
    this.headTurnPov.setActive(false, nowMs);

    if (normalizedMode === 'classic_seated') {
      // Stage 14 `🂡 Felt Max`: Retire ugly wide multi-seat `Table View` (`classic_seated`) 2.5D room shot ->
      // route `classic_seated` directly to Full-Screen Giant-Card Steep Overhead Felt + Compact Top Brass Live Match & Memory Ticker!
      this.activeSplitScreen = null;
      this.pipFeed = null;
      this.dualMonitors = null;
      this.prefs.cameraIntensity = 'steady';
      this.protectedShotUntilMs = 0;
      this.protectedMicroWinUntilMs = 0;
      this.syncCameraWithTableCam(prevTc, releasedTc);
      const shotRequest = this.makeFeltMaxOverheadShot(300);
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
      this.recordContinuityCut('overhead_felt_action', 300, nowMs);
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
    const shotRequest: BroadcastDirectorShotRequest = this.makeTvShot('overhead_felt_action', { steepTableOnlyOverhead: true });
    this.playerAngleTurnsHeld = 1;
    this.lastPlayerAngleChangeAtMs = nowMs;
    this.camera = { ...this.camera, tier: 1, cutawayKind: 'overhead_felt_action', directorOwned: true, focusSeatOrId: null, leanDeg: 0, activeUntilMs: 0, shotRequest: shotRequest };
    this.recordContinuityCut('overhead_felt_action', TV_PROGRAM_BUS_HARD_CUT_MS, nowMs);
    if (
      this.lastKnownGameId &&
      this.lastKnownGameId !== 'blackjack' &&
      this.lastKnownGameId !== 'go_fish' &&
      this.countAvailableStudioMonitorRivals(this.lastKnownGameId) >= 2
    ) {
      this.activateStudioMonitorsForMatch(
        {
          gameId: this.lastKnownGameId,
          emitLowerThird: false,
        },
        nowMs,
      );
    }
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

  public requestMicroWinChoreography(
    req: MicroWinChoreographyRequest,
    nowMs: number,
  ): MicroWinChoreographyResult {
    const profile = getGameBroadcastProfile(req.gameId);
    const tc = this.tableCam.getSnapshot();
    const isPortrait = tc.orientation === 'portrait' || (tc.viewportWidth > 0 && tc.viewportWidth < 760);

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
      (req.reason === 'poker_reraise_clash' &&
        this.heroParticipationState !== 'active' &&
        !this.isRockSteadyMultiHoldem('poker_holdem'));
    const isPokerBluffCaught = req.reason === 'poker_bluff_caught';
    const isPokerSplitPot = req.reason === 'poker_split_pot';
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

    const isWarTieOrChamp =
      (req.reason === 'war_tie_stakes' || req.reason === 'war_champion_flip') &&
      (!req.gameId || req.gameId === 'classic_war');
    const hasTwoDistinctRivals =
      isDistinctNonHumanRivalId(req.actorId) &&
      isDistinctNonHumanRivalId(req.victimId) &&
      req.actorId!.trim().toLowerCase() !== req.victimId!.trim().toLowerCase();
    const isRivalVsRivalQSpade = isQSpade && hasTwoDistinctRivals;
    // Stage 9 Phase 1B [BUG-S9A-06]: Non-All-In big calls/re-raises (`poker_reraise_clash`, or `isAllInClimax === false`)
    // NEVER tear down multi-rival Hold'em Studio Monitors into `split_screen_duel`!
    const isMultiHoldemNonAllInBlocked = Boolean(
      this.isRockSteadyMultiHoldem(req.gameId) &&
        (req.reason === 'poker_reraise_clash' ||
          req.reason === 'poker_river_sweat' ||
          (req.reason === 'poker_allin_runout' && req.isAllInClimax === false)),
    );
    const isPokerRivalVsRival =
      !isMultiHoldemNonAllInBlocked &&
      isPokerAllInOrSweat &&
      hasTwoDistinctRivals &&
      (req.reason === 'poker_reraise_clash' ||
        (req.reason === 'poker_allin_runout' && req.isAllInClimax === false));

    let decision: BroadcastCameraDecision;
    if (isMultiHoldemNonAllInBlocked) {
      if (!this.dualMonitors?.active) {
        this.activateStudioMonitorsForMatch(
          { gameId: 'poker_holdem', activeSeatId: req.actorId ?? req.focusSeatOrId ?? null, emitLowerThird: false },
          nowMs,
        );
      }
      decision = this.makeAcceptedCameraDecision(
        this.camera.tier,
        this.camera.cutawayKind,
        this.camera.shotRequest ? { ...this.camera.shotRequest } : null,
        this.camera.directorOwned,
        'calm_hold_preserved',
        0,
      );
    } else if (isWarTieOrChamp) {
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
      // Stage 11 Rock-Steady 4P Hearts: Keep 3-Up Studio Monitors + Overhead Felt rock-steady (ZERO split-screen teardown
      // hiding center trick cards!), dramatizing Q♠ with monitor shake on victim + gold flash on dropper + crisp chyron!
      if (this.isRockSteadyHearts('hearts')) {
        if (req.victimId && isDistinctNonHumanRivalId(req.victimId)) {
          const vicKey = req.victimId.trim().toLowerCase();
          const vicEntry = this.lastSeatTelemetryById[vicKey];
          const vicSecM = String(vicEntry?.secondaryStatLabel ?? '').match(/(?:round|rnd|♥)\s*[:=]?\s*(\d+)/i);
          const vicPts = vicSecM ? Number(vicSecM[1]) : null;
          // Critic #1 [P0]: ONLY stamp `Q♠ +13` on the seat that ACTUALLY captured/absorbed Q♠ (never a 0-pt shedder!).
          if (vicPts === null || vicPts >= 13) {
            for (const otherK of Object.keys(this.streetActionBySeat)) {
              if (this.streetActionBySeat[otherK]?.kind === 'hearts_qspade') {
                delete this.streetActionBySeat[otherK];
              }
            }
            this.activeMonitorShake = { seatId: vicKey, expiresAtMs: nowMs + 1450 };
            this.streetActionBySeat[vicKey] = { kind: 'hearts_qspade', label: 'Q♠ +13' };
          }
        }
        if (req.actorId && isDistinctNonHumanRivalId(req.actorId)) {
          this.activeMonitorGoldFlash = {
            seatId: req.actorId.trim().toLowerCase(),
            banner: 'Q♠ DROPPED!',
            expiresAtMs: nowMs + 1450,
          };
        }
        this.activateStudioMonitorsForMatch(
          { gameId: 'hearts', activeSeatId: req.actorId ?? req.focusSeatOrId ?? null, emitLowerThird: false },
          nowMs,
        );
        const heartsSteadyShot =
          this.camera.cutawayKind === 'overhead_felt_action' && this.camera.shotRequest
            ? { ...this.camera.shotRequest, holdMs: Math.max(this.camera.shotRequest.holdMs ?? 0, Math.round(totalHoldMs)) }
            : this.makeTvShot('overhead_felt_action', { steepTableOnlyOverhead: true, holdMs: Math.round(totalHoldMs) });
        this.protectedMicroWinUntilMs = Math.max(this.protectedMicroWinUntilMs, nowMs + totalHoldMs);
        this.activeSplitScreen = null;
        this.pipFeed = null;
        this.camera = { ...this.camera, tier: 1, cutawayKind: 'overhead_felt_action', directorOwned: true, focusSeatOrId: null, leanDeg: 0, activeUntilMs: 0, shotRequest: heartsSteadyShot };
        decision = this.makeAcceptedCameraDecision(1, 'overhead_felt_action', heartsSteadyShot, true, 'calm_hold_preserved', 0);
      } else {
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
      }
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
      // Stage 10 Rock-Steady Blackjack: Keep audio suspense, ZERO diagonal/split teardown!
      this.audioBridge?.setCasinoSuspenseMode?.('blackjack_dealer_peek_suspense');
      if (this.isRockSteadyMultiBlackjack('blackjack')) {
        this.activateStudioMonitorsForMatch(
          { gameId: 'blackjack', activeSeatId: 'north', emitLowerThird: false },
          nowMs,
        );
        const bjMultiShot =
          this.camera.cutawayKind === 'overhead_felt_action' && this.camera.shotRequest
            ? { ...this.camera.shotRequest }
            : this.makeTvShot('overhead_felt_action', { steepTableOnlyOverhead: true });
        this.camera = { ...this.camera, tier: 1, cutawayKind: 'overhead_felt_action', directorOwned: true, focusSeatOrId: null, leanDeg: 0, activeUntilMs: 0, shotRequest: bjMultiShot };
        decision = this.makeAcceptedCameraDecision(1, 'overhead_felt_action', bjMultiShot, true, 'calm_hold_preserved', 0);
      } else {
        this.dualMonitors = null;
        this.pipFeed = null;
        const bjSoloShot: BroadcastDirectorShotRequest = {
          preset: 'iso_actor_0deg',
          focusSeatOrId: 'north',
          preserveFeltContext: true,
          yawOffsetRad: 0,
          cameraLanguage: 'tv_control_room_cut',
          shallowDofBokeh: false,
          bokehStrength01: 0,
          blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
          holdMs: 0,
        };
        this.camera = { ...this.camera, tier: 1, cutawayKind: 'iso_actor_0deg', directorOwned: true, focusSeatOrId: 'north', leanDeg: 0, activeUntilMs: 0, shotRequest: { ...bjSoloShot, holdMs: 0 } };
        decision = this.makeAcceptedCameraDecision(1, 'iso_actor_0deg', { ...bjSoloShot, holdMs: Math.max(1850, Math.round(totalHoldMs)) }, true, 'calm_hold_preserved', 0);
      }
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
      // Stage 10 Rock-Steady Blackjack: Celebrate Dealer Bust directly on felt (`0` split teardowns!)
      this.streetActionBySeat['north'] = { kind: 'bust', label: 'BUST' };
      this.streetActionBySeat['dealer'] = { kind: 'bust', label: 'BUST' };
      if (this.isRockSteadyMultiBlackjack('blackjack')) {
        this.activateStudioMonitorsForMatch(
          { gameId: 'blackjack', activeSeatId: 'north', emitLowerThird: false },
          nowMs,
        );
        const bjBustShot =
          this.camera.cutawayKind === 'overhead_felt_action' && this.camera.shotRequest
            ? { ...this.camera.shotRequest }
            : this.makeTvShot('overhead_felt_action', { steepTableOnlyOverhead: true });
        this.camera = { ...this.camera, tier: 1, cutawayKind: 'overhead_felt_action', directorOwned: true, focusSeatOrId: null, leanDeg: 0, activeUntilMs: 0, shotRequest: bjBustShot };
        decision = this.makeAcceptedCameraDecision(1, 'overhead_felt_action', bjBustShot, true, 'calm_hold_preserved', 0);
      } else {
        this.dualMonitors = null;
        this.pipFeed = null;
        const bjSoloBustShot: BroadcastDirectorShotRequest = {
          preset: 'iso_actor_0deg',
          focusSeatOrId: 'north',
          preserveFeltContext: true,
          yawOffsetRad: 0,
          cameraLanguage: 'tv_control_room_cut',
          shallowDofBokeh: false,
          bokehStrength01: 0,
          blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
          holdMs: 0,
        };
        this.camera = { ...this.camera, tier: 1, cutawayKind: 'iso_actor_0deg', directorOwned: true, focusSeatOrId: 'north', leanDeg: 0, activeUntilMs: 0, shotRequest: { ...bjSoloBustShot, holdMs: 0 } };
        decision = this.makeAcceptedCameraDecision(1, 'iso_actor_0deg', { ...bjSoloBustShot, holdMs: Math.round(clamp(req.durationMs ?? 2600, 2400, 3200) * paceMul) }, true, 'calm_hold_preserved', 0);
      }
    } else if (
      !req.isAllInClimax &&
      !isPokerClimax &&
      ((req.gameId === 'poker_holdem' &&
        (req.reason === 'poker_flop_reveal' ||
          req.reason === 'poker_turn_reveal' ||
          req.reason === 'poker_river_reveal' ||
          req.reason === 'poker_reraise_clash') &&
        this.isRockSteadyMultiHoldem('poker_holdem')) ||
        (req.gameId === 'poker_holdem' &&
          (req.reason === 'poker_flop_reveal' ||
            req.reason === 'poker_turn_reveal' ||
            req.reason === 'poker_river_reveal') &&
          this.dualMonitors?.active &&
          this.camera.cutawayKind === 'overhead_felt_action') ||
        (req.gameId === 'blackjack' && this.activeViewMode === 'tv_broadcast') ||
        (req.gameId === 'gin_rummy' && this.activeViewMode === 'tv_broadcast') ||
        (req.gameId === 'hearts' && this.activeViewMode === 'tv_broadcast') ||
        (req.gameId === 'crazy_eights' && this.activeViewMode === 'tv_broadcast'))
    ) {
      if (nowMs > 0) {
        this.stickyStageLockedUntilMs = Math.max(this.stickyStageLockedUntilMs, nowMs + STAGE6_STICKY_STAGE_HOLD_MS);
      }
      if (req.gameId === 'poker_holdem' && this.isRockSteadyMultiHoldem('poker_holdem') && !this.dualMonitors?.active) {
        this.activateStudioMonitorsForMatch({ gameId: 'poker_holdem', emitLowerThird: false }, nowMs);
      } else if (req.gameId === 'blackjack' && this.isRockSteadyMultiBlackjack('blackjack')) {
        this.activateStudioMonitorsForMatch(
          { gameId: 'blackjack', activeSeatId: req.focusSeatOrId ?? null, emitLowerThird: false },
          nowMs,
        );
      } else if (
        (req.gameId === 'hearts' && this.isRockSteadyHearts('hearts')) ||
        (req.gameId === 'crazy_eights' && this.isRockSteadyMultiCrazyEights('crazy_eights'))
      ) {
        if (req.gameId === 'hearts') {
          if (req.reason === 'hearts_broken') {
            this.heartsBrokenPulseUntilMs = Math.max(this.heartsBrokenPulseUntilMs, nowMs + 1300);
            this.heartsBrokenPulseSeq += 1;
            if (req.actorId && isDistinctNonHumanRivalId(req.actorId)) {
              const bk = req.actorId.trim().toLowerCase();
              this.activeMonitorGoldFlash = { seatId: bk, banner: '♥ BROKEN!', expiresAtMs: nowMs + 1300 };
              this.streetActionBySeat[bk] = { kind: 'hearts_broken', label: '♥ BROKEN!' };
            }
          } else if (isQSpade) {
            if (req.victimId && isDistinctNonHumanRivalId(req.victimId)) {
              const vk = req.victimId.trim().toLowerCase();
              const vEntry = this.lastSeatTelemetryById[vk];
              const vSecM = String(vEntry?.secondaryStatLabel ?? '').match(/(?:round|rnd|♥)\s*[:=]?\s*(\d+)/i);
              const vPts = vSecM ? Number(vSecM[1]) : null;
              if (vPts === null || vPts >= 13) {
                for (const otherK of Object.keys(this.streetActionBySeat)) {
                  if (this.streetActionBySeat[otherK]?.kind === 'hearts_qspade') {
                    delete this.streetActionBySeat[otherK];
                  }
                }
                this.activeMonitorShake = { seatId: vk, expiresAtMs: nowMs + 1450 };
                this.streetActionBySeat[vk] = { kind: 'hearts_qspade', label: 'Q♠ +13' };
              }
            }
            if (req.actorId && isDistinctNonHumanRivalId(req.actorId)) {
              this.activeMonitorGoldFlash = {
                seatId: req.actorId.trim().toLowerCase(),
                banner: 'Q♠ DROPPED!',
                expiresAtMs: nowMs + 1300,
              };
            }
          } else if (req.reason === 'hearts_moon_threat') {
            if (req.actorId && isDistinctNonHumanRivalId(req.actorId)) {
              const mk = req.actorId.trim().toLowerCase();
              const isFullMoon = /\+26|shoot|claim/i.test(`${req.chyronBadge ?? ''} ${req.chyronDetail ?? ''}`);
              this.activeMonitorGoldFlash = {
                seatId: mk,
                banner: isFullMoon ? '+26 MOON!' : 'MOON WATCH!',
                expiresAtMs: nowMs + 1750,
              };
              this.streetActionBySeat[mk] = isFullMoon
                ? { kind: 'hearts_moon', label: '+26 MOON!' }
                : { kind: 'hearts_moon_watch', label: 'MOON WATCH' };
            }
          }
        }
        this.activateStudioMonitorsForMatch(
          { gameId: req.gameId, activeSeatId: req.actorId ?? req.focusSeatOrId ?? null, emitLowerThird: false },
          nowMs,
        );
        if (this.camera.cutawayKind !== 'overhead_felt_action') {
          const steadyOv = this.makeTvShot('overhead_felt_action', { steepTableOnlyOverhead: true });
          this.pipFeed = null;
          this.camera = { ...this.camera, tier: 1, cutawayKind: 'overhead_felt_action', directorOwned: true, focusSeatOrId: null, leanDeg: 0, activeUntilMs: 0, shotRequest: steadyOv };
        }
      } else if (
        (req.gameId === 'gin_rummy' ||
          this.isRockSteadySoloBlackjack(req.gameId) ||
          this.isRockSteadySoloCrazyEights(req.gameId)) &&
        this.camera.cutawayKind !== 'iso_actor_0deg'
      ) {
        this.dualMonitors = null;
        this.pipFeed = null;
        const steadyIso: BroadcastDirectorShotRequest = {
          preset: 'iso_actor_0deg',
          focusSeatOrId: 'north',
          preserveFeltContext: true,
          yawOffsetRad: 0,
          cameraLanguage: 'tv_control_room_cut',
          shallowDofBokeh: false,
          bokehStrength01: 0,
          blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
          holdMs: 0,
        };
        this.camera = { ...this.camera, tier: 1, cutawayKind: 'iso_actor_0deg', directorOwned: true, focusSeatOrId: 'north', leanDeg: 0, activeUntilMs: 0, shotRequest: steadyIso };
      }
      const preservedShotReq = this.camera.shotRequest
        ? {
            ...this.camera.shotRequest,
            ...(req.gameId === 'blackjack' ||
            req.gameId === 'gin_rummy' ||
            req.gameId === 'hearts' ||
            req.gameId === 'crazy_eights'
              ? { holdMs: Math.max(this.camera.shotRequest.holdMs ?? 0, Math.round(totalHoldMs)) }
              : {}),
          }
        : null;
      if (req.gameId === 'hearts' || req.gameId === 'crazy_eights') {
        this.protectedMicroWinUntilMs = Math.max(this.protectedMicroWinUntilMs, nowMs + totalHoldMs);
      }
      decision = {
        accepted: true,
        reason: 'calm_hold_preserved',
        tier: this.camera.tier,
        cutawayKind: this.camera.cutawayKind,
        directorOwned: this.camera.directorOwned,
        shotRequest: preservedShotReq,
        leanDeg: 0,
        cooldownRemainingMs: 0,
      };
    } else if (
      req.reason === 'poker_flop_reveal' ||
      req.reason === 'blackjack_double_down'
    ) {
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
      const isHeartsRockSteadyClimax = Boolean(
        this.isRockSteadyHearts(req.gameId) &&
          (req.reason === 'hearts_broken' || isQSpade || req.reason === 'hearts_moon_threat'),
      );
      if (isHeartsRockSteadyClimax) {
        if (req.reason === 'hearts_broken') {
          this.heartsBrokenPulseUntilMs = Math.max(this.heartsBrokenPulseUntilMs, nowMs + 1300);
          this.heartsBrokenPulseSeq += 1;
          if (req.actorId && isDistinctNonHumanRivalId(req.actorId)) {
            const bk = req.actorId.trim().toLowerCase();
            this.activeMonitorGoldFlash = { seatId: bk, banner: '♥ BROKEN!', expiresAtMs: nowMs + 1300 };
            this.streetActionBySeat[bk] = { kind: 'hearts_broken', label: '♥ BROKEN!' };
          }
        } else if (isQSpade) {
          if (req.victimId && isDistinctNonHumanRivalId(req.victimId)) {
            const vk = req.victimId.trim().toLowerCase();
            const vEntry = this.lastSeatTelemetryById[vk];
            const vSecM = String(vEntry?.secondaryStatLabel ?? '').match(/(?:round|rnd|♥)\s*[:=]?\s*(\d+)/i);
            const vPts = vSecM ? Number(vSecM[1]) : null;
            if (vPts === null || vPts >= 13) {
              for (const otherK of Object.keys(this.streetActionBySeat)) {
                if (this.streetActionBySeat[otherK]?.kind === 'hearts_qspade') {
                  delete this.streetActionBySeat[otherK];
                }
              }
              this.activeMonitorShake = { seatId: vk, expiresAtMs: nowMs + 1450 };
              this.streetActionBySeat[vk] = { kind: 'hearts_qspade', label: 'Q♠ +13' };
            }
          }
          if (req.actorId && isDistinctNonHumanRivalId(req.actorId)) {
            this.activeMonitorGoldFlash = {
              seatId: req.actorId.trim().toLowerCase(),
              banner: 'Q♠ DROPPED!',
              expiresAtMs: nowMs + 1300,
            };
          }
        } else if (req.reason === 'hearts_moon_threat') {
          if (req.actorId && isDistinctNonHumanRivalId(req.actorId)) {
            const mk = req.actorId.trim().toLowerCase();
            const isFullMoon = /\+26|shoot|claim/i.test(`${req.chyronBadge ?? ''} ${req.chyronDetail ?? ''}`);
            this.activeMonitorGoldFlash = {
              seatId: mk,
              banner: isFullMoon ? '+26 MOON!' : 'MOON WATCH!',
              expiresAtMs: nowMs + 1750,
            };
            this.streetActionBySeat[mk] = isFullMoon
              ? { kind: 'hearts_moon', label: '+26 MOON!' }
              : { kind: 'hearts_moon_watch', label: 'MOON WATCH' };
          }
        }
        this.activateStudioMonitorsForMatch(
          { gameId: 'hearts', activeSeatId: req.actorId ?? req.focusSeatOrId ?? null, emitLowerThird: false },
          nowMs,
        );
      }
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

    let chyron: BroadcastChyronState | null = null;
    if (req.chyronBadge) {
      const tone: BroadcastChyronState['tone'] =
        opticalKind === 'hearts_dread' || req.reason === 'poker_river_sweat'
          ? 'crimson'
          : opticalKind === 'gofish_book_glint' || opticalKind === 'blackjack_dealer_bust_emerald'
            ? 'emerald'
            : 'gold';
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

    const rawDuration = clamp(req.durationMs ?? 1650, 1450, 2400);
    const paceMul = PACE_PRESET_MULTIPLIERS[this.prefs.pacePreset];
    const xrayRevealDelayMs = Math.round(clamp(rawDuration * paceMul, 1150, 2600));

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

  public requestPokerStareDownBeat(
    req: PokerStareDownBeatRequest,
    nowMs: number,
  ): PokerStareDownBeatResult {
    const tc = this.tableCam.getSnapshot();
    const isPortrait = tc.orientation === 'portrait' || (tc.viewportWidth > 0 && tc.viewportWidth < 760);
    const stareFov = isPortrait ? 32 : 30;
    const holdMs = Math.round(clamp(req.durationMs ?? 2400, 1400, 4200));
    const compass: BroadcastSeatCompass = req.seatCompass ?? 'north';

    const decision = this.isRockSteadyMultiHoldem('poker_holdem')
      ? this.makeAcceptedCameraDecision(
          this.camera.tier,
          this.camera.cutawayKind,
          this.camera.shotRequest ? { ...this.camera.shotRequest } : null,
          this.camera.directorOwned,
          'calm_hold_preserved',
          0,
        )
      : this.requestRivalBroadcastFocus(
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
    if (this.isRockSteadyMultiHoldem('poker_holdem')) {
      this.activateStudioMonitorsForMatch(
        { gameId: 'poker_holdem', activeSeatId: req.targetSeatId, emitLowerThird: false },
        nowMs,
      );
    }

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
    if (this.dualMonitors && this.dualMonitors.active) {
      return this.requestCameraShot({ tier: 0, blendMs: 0 }, nowMs);
    }
    return this.requestCameraShot({ tier: 0, blendMs: 0 }, nowMs);
  }

  public setTableHeatTier(tier: BroadcastTableHeatTier): BroadcastMomentumState {
    return this.syncHandMomentum({ tableHeatTier: tier }, this.gameBug?.gameId ?? this.lastMomentumGameId);
  }

  public setCardSqueezeProgress(progress01: number): DecisionBeatCameraSpec {
    const clean = Number.isFinite(progress01) ? clamp(progress01, 0, 1) : 0;
    this.cardSqueezeProgress01 = clean >= 0.86 ? 0 : clean;
    return this.getDecisionBeatCameraSpec(this.gameBug?.gameId ?? this.lastMomentumGameId);
  }

  public setPokerSizingHeat(ratio01: number): DecisionBeatCameraSpec {
    const clean = Number.isFinite(ratio01) ? clamp(ratio01, 0, 1) : 0;
    this.pokerSizingHeat01 = clean;
    return this.getDecisionBeatCameraSpec(this.gameBug?.gameId ?? this.lastMomentumGameId);
  }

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
    if (this.prefs.cameraIntensity === 'steady') {
      return { accepted: false, reason: 'steady_mode_suppressed', tier: 0, cutawayKind: null, directorOwned: false, shotRequest: null, leanDeg: 0, cooldownRemainingMs: 0 };
    }
    const railTargetGame = req.gameId ?? this.lastKnownGameId;
    if (
      this.activeViewMode === 'tv_broadcast' &&
      (railTargetGame === 'blackjack' || railTargetGame === 'gin_rummy') &&
      (this.isRockSteadyMultiBlackjack(railTargetGame) || this.isRockSteadySoloZeroDeg(railTargetGame))
    ) {
      return this.makeAcceptedCameraDecision(
        this.camera.tier,
        this.camera.cutawayKind,
        this.camera.shotRequest ? { ...this.camera.shotRequest } : null,
        this.camera.directorOwned,
        'calm_hold_preserved',
        0,
      );
    }
    const paceMul = PACE_PRESET_MULTIPLIERS[this.prefs.pacePreset];
    const holdMs = Math.round(clamp(req.durationMs ?? 1950, 1350, 2900) * paceMul);
    const focus = (req.focusSeatOrId ?? 'board').trim() || 'board';
    const tcRail = this.tableCam.getSnapshot();
    const isPortraitRail =
      tcRail.orientation === 'portrait' || (tcRail.viewportWidth > 0 && tcRail.viewportWidth < 760);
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
      this.pipFeed = null;
      this.activateStudioMonitorsForMatch(
        {
          gameId: targetGameId,
          activeSeatId: isDistinctNonHumanRivalId(focus) ? focus : null,
          emitLowerThird: false,
        },
        nowMs,
      );
    } else {
      this.dualMonitors = null;
      this.pipFeed = null;
    }
    this.consecutiveOverheadBeats = 0;
    this.camera = { ...this.camera, tier: 1, cutawayKind: resolvedRailKind, directorOwned: true, focusSeatOrId: usePlate15SeatedIso ? focus : null, leanDeg: 0, activeUntilMs: nowMs + holdMs, shotRequest: shotRequest };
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
    return this.makeAcceptedCameraDecision(1, resolvedRailKind, shotRequest);
  }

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
    if (this.prefs.cameraIntensity === 'steady') {
      return { accepted: false, reason: 'steady_mode_suppressed', tier: 0, cutawayKind: null, directorOwned: false, shotRequest: null, leanDeg: 0, cooldownRemainingMs: 0 };
    }
    const railTargetGame = req.gameId ?? this.lastKnownGameId;
    if (
      this.activeViewMode === 'tv_broadcast' &&
      (railTargetGame === 'blackjack' || railTargetGame === 'gin_rummy') &&
      (this.isRockSteadyMultiBlackjack(railTargetGame) || this.isRockSteadySoloZeroDeg(railTargetGame))
    ) {
      return this.makeAcceptedCameraDecision(
        this.camera.tier,
        this.camera.cutawayKind,
        this.camera.shotRequest ? { ...this.camera.shotRequest } : null,
        this.camera.directorOwned,
        'calm_hold_preserved',
        0,
      );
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
    this.camera = { ...this.camera, tier: 2, cutawayKind: 'macro_card_reveal_cam', directorOwned: true, focusSeatOrId: focus, leanDeg: 0, activeUntilMs: nowMs + holdMs, shotRequest: shotRequest };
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
    return this.makeAcceptedCameraDecision(2, 'macro_card_reveal_cam', shotRequest);
  }

  private countAvailableStudioMonitorRivals(gameId?: GameId): number {
    const elimSet = new Set(this.eliminatedSeatIds.map((e) => e.trim().toLowerCase()));
    const seenMascots = new Set<string>();
      for (const [k, entry] of Object.entries(this.lastSeatTelemetryById)) {
      if (!k || elimSet.has(k) || !isDistinctNonHumanRivalId(k) || this.isSeatEliminated(k, gameId)) continue;
      if (k === 'dealer' && gameId === 'blackjack' && this.lastSeatTelemetryById['north']) continue;
      const mKey = String(entry.mascotId).toLowerCase();
      if (!seenMascots.has(mKey)) {
        seenMascots.add(mKey);
      }
    }
    return seenMascots.size;
  }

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
    const allowShowdownStudioMount = Boolean(
      this.showdown?.active &&
        (req.gameId === 'poker_holdem' ||
          req.gameId === 'blackjack' ||
          req.gameId === 'hearts' ||
          req.gameId === 'crazy_eights' ||
          req.gameId === 'go_fish'),
    );
    if (
      this.prefs.cameraIntensity === 'steady' ||
      this.activeViewMode !== 'tv_broadcast' ||
      (this.showdown?.active && !allowShowdownStudioMount) ||
      this.activeSplitScreen?.active
    ) {
      return null;
    }
    if (this.dualMonitors?.active && this.dualMonitors.mode === 'interactive_target') {
      return this.dualMonitors;
    }
    // Stage 11 R2 `[S11R2-C8-07]`: Once Round-End Showdown mounts `showdown_reaction` (`WINNER`/`DEFEATED` + standings pts),
    // subsequent `activateStudioMonitorsForMatch` sync ticks MUST NOT clobber it back into live `studio_strip`!
    if (
      this.showdown?.active &&
      this.dualMonitors?.active &&
      this.dualMonitors.mode === 'showdown_reaction' &&
      this.dualMonitors.gameId === req.gameId &&
      this.dualMonitors.feeds.length >= 2
    ) {
      return this.dualMonitors;
    }
    const seatedNonElimCount = this.countAvailableStudioMonitorRivals(req.gameId);
    const desiredCount = Math.max(seatedNonElimCount, req.maxFeeds ?? this.lastKnownActiveRivalCount);
    const maxCount: 2 | 3 | 4 | 5 =
      desiredCount >= 5 ? 5 : desiredCount === 4 ? 4 : desiredCount === 3 ? 3 : 2;
    const elimSet = new Set(this.eliminatedSeatIds.map((e) => e.trim().toLowerCase()));
    const activeKey =
      req.gameId === 'old_maid' && this.lastOldMaidDonorSeatId
        ? this.lastOldMaidDonorSeatId
        : String(req.activeSeatId ?? '').trim().toLowerCase();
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
      // Stage 11 Round 2 [Critic step_356_shot_1 + S11R2-C8-07]: Never show stale `[● LIVE]` or danger badges on settled Blackjack/Hearts/Crazy Eights (`hand_over` / `match_over` / `betting`) or Showdown!
      const isBjSettledPhase =
        req.gameId === 'blackjack' &&
        (this.lastBlackjackPhase === 'hand_over' ||
          this.lastBlackjackPhase === 'betting' ||
          this.lastBlackjackPhase === 'settled' ||
          Boolean(this.showdown?.active));
      const isC8SettledPhase =
        req.gameId === 'crazy_eights' &&
        (this.lastCrazyEightsPhase === 'hand_over' ||
          this.lastCrazyEightsPhase === 'match_over' ||
          this.lastTelemetryPhase === 'hand_over' ||
          this.lastTelemetryPhase === 'match_over' ||
          Boolean(this.showdown?.active));
      const isHeartsSettledPhase =
        req.gameId === 'hearts' &&
        (this.lastHeartsPhase === 'hand_over' ||
          this.lastHeartsPhase === 'match_over' ||
          this.lastTelemetryPhase === 'hand_over' ||
          this.lastTelemetryPhase === 'match_over' ||
          Boolean(this.showdown?.active));
      const isRoundSettledPhase = isBjSettledPhase || isC8SettledPhase || isHeartsSettledPhase || Boolean(this.showdown?.active);
      const isActiveSeat = Boolean(
        !isRoundSettledPhase &&
          !entry.isFolded &&
          activeKey &&
          (k === activeKey || (activeKey === 'dealer' && k === 'north')),
      );
      const fmtUsd = (chips: number): string => `$${Math.max(0, Math.round(chips)).toLocaleString('en-US')}`;
      const actionTagClean = entry.lastActionTag ? String(entry.lastActionTag).trim().toUpperCase() : '';
      const actionAmtText =
        typeof entry.lastActionAmount === 'number' && entry.lastActionAmount > 0
          ? ` ${fmtUsd(entry.lastActionAmount)}`
          : '';
      const isDanger =
        ((req.gameId === 'crazy_eights' && !isC8SettledPhase) || req.gameId === 'old_maid') && entry.handCount === 1;
      let gameStatLine = '';
      if (req.gameId === 'poker_holdem') {
        const hasStack = typeof entry.stackChips === 'number' && Number.isFinite(entry.stackChips);
        const stackStr = hasStack ? fmtUsd(entry.stackChips!) : '';
        // Stage 9 Auditor Catch (`pk4p_allin_climax_t0ms.png`): NEVER copy global `activeActionClean` onto `isActiveSeat`!
        // Each Hold'em monitor footer MUST strictly render THAT specific seat's own `streetActionBySeat[k]` / `entry.lastActionTag`.
        const ownPersisted = this.streetActionBySeat[k] ?? null;
        if (entry.isFolded) {
          gameStatLine = stackStr ? `FOLDED · ${stackStr}` : 'FOLDED';
        } else if (entry.isAllIn) {
          gameStatLine = stackStr ? `ALL-IN · ${stackStr}` : 'ALL-IN';
        } else if (actionTagClean && !/^IDLE|WAIT/i.test(actionTagClean)) {
          const actCompact = `${actionTagClean}${/^(RAISE|BET|CALL)$/.test(actionTagClean) ? actionAmtText : ''}`;
          gameStatLine = stackStr ? `${stackStr} · ${actCompact}` : actCompact;
        } else if (ownPersisted && ownPersisted.kind !== 'fold') {
          gameStatLine = stackStr ? `${stackStr} · ${ownPersisted.label}` : ownPersisted.label;
        } else if (stackStr) {
          gameStatLine = entry.heartRateBpm ? `${stackStr} · ♥${entry.heartRateBpm}` : stackStr;
        }
      } else if (req.gameId === 'hearts') {
        const hasScore = typeof entry.score === 'number' && Number.isFinite(entry.score);
        const secRaw = String(entry.secondaryStatLabel ?? '').trim();
        const roundPtsMatch =
          secRaw.match(/(?:round|rnd|♥)\s*[:=]?\s*(\d+)/i) ??
          actionTagClean.match(/♥\s*(\d+)/i);
        const roundHearts = roundPtsMatch ? Math.max(0, Number(roundPtsMatch[1])) : null;
        if (roundHearts !== null && hasScore) {
          gameStatLine = `♥ ${roundHearts} · ${Math.round(entry.score!)} pts`;
        } else if (hasScore) {
          gameStatLine = `♥ ${Math.round(entry.score!)} pts`;
        } else {
          gameStatLine = '♥ 0 pts';
        }
      } else if (req.gameId === 'crazy_eights' || req.gameId === 'old_maid') {
        const hasCards = typeof entry.handCount === 'number' && Number.isFinite(entry.handCount);
        const c8Score =
          req.gameId === 'crazy_eights' && typeof entry.score === 'number' && Number.isFinite(entry.score)
            ? Math.max(0, Math.round(entry.score))
            : 0;
        if (hasCards) {
          const cnt = Math.max(0, Math.round(entry.handCount!));
          if (cnt === 0 && req.gameId === 'old_maid') {
            gameStatLine = 'SAFE ✓';
          } else if (cnt === 0 && req.gameId === 'crazy_eights') {
            gameStatLine = isC8SettledPhase
              ? c8Score > 0
                ? `WINNER · ${c8Score} pts`
                : 'WINNER'
              : c8Score > 0
                ? `OUT! · ${c8Score} pts`
                : 'OUT!';
          } else if (cnt === 1 && req.gameId === 'crazy_eights') {
            // Stage 11 R2 `[S11R2-C8-07]` & Critic C8 #3: Show cumulative match score (`1c · 88 pts`) when > 0,
            // or calm `'1 card'` beside `[1 CARD!]` badge — NEVER duplicate `HANK 1 CARD! [1 CARD!]`!
            gameStatLine = c8Score > 0 ? `1c · ${c8Score} pts` : '1 card';
          } else if (cnt === 1 && req.gameId === 'old_maid') {
            gameStatLine = '1 card';
          } else if (cnt === 1) {
            gameStatLine = '1 CARD!';
          } else {
            // Critic C8 #3 [P0]: Always surface cumulative match score (`3c · 88 pts`) in Hand 2+ across Portrait & Landscape!
            gameStatLine = c8Score > 0 ? `${cnt}c · ${c8Score} pts` : `${cnt} cards`;
          }
        }
      } else if (req.gameId === 'go_fish') {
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
        const isBjDealer = k === 'north' || k === 'dealer' || /\bdealer\b/i.test(String(entry.secondaryStatLabel ?? ''));
        const sec = entry.secondaryStatLabel ? String(entry.secondaryStatLabel).trim() : '';
        const secMeaningful = /[0-9a-z]/i.test(sec) && !/^dealer$/i.test(sec) ? sec : '';
        const hasStack = typeof entry.stackChips === 'number' && Number.isFinite(entry.stackChips);
        if (isBjDealer) {
          gameStatLine = secMeaningful;
        } else if (hasStack) {
          gameStatLine = fmtUsd(entry.stackChips!);
        } else if (secMeaningful) {
          gameStatLine = secMeaningful;
        }
      }
      const isBjDealerSeatNow =
        req.gameId === 'blackjack' &&
        (k === 'north' || k === 'dealer' || /\bdealer\b/i.test(String(entry.secondaryStatLabel ?? '')));
      const statLine = gameStatLine
        ? fitBroadcastText(gameStatLine, 22)
        : isBjDealerSeatNow
          ? ''
          : isActiveSeat && activeActionClean
            ? activeActionClean
            : req.gameId !== 'go_fish' && entry.heartRateBpm
              ? `♥ ${entry.heartRateBpm} BPM`
              : 'LIVE';
      const isGoFishStudioCall = req.gameId === 'go_fish';
      const isGoFishRivalTargetable = isGoFishStudioCall ? entry.handCount !== 0 : false;
      if (req.gameId === 'poker_holdem') {
        // Strictly parse ONLY this seat's own `entry` fields (never `activeActionClean` from another seat!).
        const parsedAction =
          this.parsePokerStreetAction(
            entry.lastActionShort || entry.lastActionTag,
            entry.lastActionAmount,
            Boolean(entry.isFolded),
            Boolean(entry.isAllIn),
          ) ?? this.streetActionBySeat[k] ?? null;
        if (parsedAction) {
          this.streetActionBySeat[k] = parsedAction;
        }
      } else if (req.gameId === 'blackjack') {
        const bjParsed =
          this.parseBlackjackSeatAction(entry.lastActionShort || entry.lastActionTag, {
            totalLabel: entry.secondaryStatLabel,
            isDealer: isBjDealerSeatNow,
          }) ??
          this.streetActionBySeat[k] ??
          (isBjDealerSeatNow ? (this.streetActionBySeat['dealer'] ?? this.streetActionBySeat['north'] ?? null) : null);
        if (bjParsed) {
          this.streetActionBySeat[k] = bjParsed;
          if (isBjDealerSeatNow) {
            this.streetActionBySeat['north'] = bjParsed;
            this.streetActionBySeat['dealer'] = bjParsed;
          }
        }
      } else if (req.gameId === 'hearts') {
        // Stage 11 R2 [S11A-09 + Storytelling]: Single-seat exclusivity for `[LEAD]` / `[TRICK WIN]` / `[♥ BROKEN!]`,
        // live Moon Watch (`MOON N/26`) & `+26 MOON!` detection, and clean Round-End Showdown wipe!
        const hRaw = `${entry.lastActionShort ?? ''} ${entry.lastActionTag ?? ''}`.trim();
        const hSecRaw = String(entry.secondaryStatLabel ?? '').trim();
        const roundPtsM = hSecRaw.match(/(?:round|rnd|♥)\s*[:=]?\s*(\d+)/i);
        const roundPtsVal = roundPtsM ? Math.max(0, Number(roundPtsM[1])) : 0;
        let hPill: { kind: BroadcastMonitorStreetActionKind; label: string } | null = null;
        if (!isHeartsSettledPhase) {
          // `[CRITIC-ALPHA-P0-02]`: NEVER guess `MOON N/26` from rival-only `lastSeatTelemetryById` (ignores Human penalty pts!).
          // Strictly require authoritative `heartsHud.moonWatchSeatId === k` (which verifies ALL 4 seats incl. Human have 0 pts)
          // or verified `roundPtsVal >= 26` full Shoot-the-Moon!
          if (roundPtsVal >= 26 || (this.lastHeartsMoonWatchSeatId === k && this.lastHeartsMoonWatchPts >= 26)) {
            hPill = { kind: 'hearts_moon', label: '+26 MOON!' };
          } else if (this.lastHeartsMoonWatchSeatId === k && this.lastHeartsMoonWatchPts >= 18) {
            hPill = { kind: 'hearts_moon_watch', label: `MOON ${Math.round(this.lastHeartsMoonWatchPts)}/26` };
          } else if (!this.lastHeartsHudSeen && /\bmoon\s*watch\b/i.test(hRaw) && roundPtsVal >= 18) {
            hPill = { kind: 'hearts_moon_watch', label: `MOON ${roundPtsVal}/26` };
          }
          if (!hPill) {
            // Critic #1 [P0]: ONLY stamp `Q♠ +13` on the seat that ACTUALLY captured/absorbed Q♠ (`roundPtsVal >= 13`),
            // NEVER on the `0 pt` shedder (`PLAYS Q♠` / `DROPS Q♠!`)!
            if (
              roundPtsVal >= 13 &&
              /q♠|queen\s+of\s+spades/i.test(hRaw) &&
              !/\b(?:plays?|drops?|sloughs?|sheds?|dumps?)\b/i.test(hRaw)
            ) {
              hPill = { kind: 'hearts_qspade', label: 'Q♠ +13' };
            } else if (/hearts?\s+broken|♥\s*broken/i.test(hRaw)) {
              hPill = { kind: 'hearts_broken', label: '♥ BROKEN!' };
            } else if (/\b(?:won\s+trick|trick\s+win|takes?\s+trick|sweeps?)\b/i.test(hRaw)) {
              hPill = { kind: 'hearts_trick_win', label: 'TRICK WIN' };
            } else if (/\b(?:leads?|2♣|lead)\b/i.test(hRaw)) {
              hPill = { kind: 'hearts_lead', label: 'LEAD' };
            }
          }
        }
        if (hPill) {
          if (
            hPill.kind === 'hearts_lead' ||
            hPill.kind === 'hearts_trick_win' ||
            hPill.kind === 'hearts_broken' ||
            hPill.kind === 'hearts_qspade'
          ) {
            for (const otherK of Object.keys(this.streetActionBySeat)) {
              if (
                otherK !== k &&
                (this.streetActionBySeat[otherK]?.kind === hPill.kind ||
                  ((hPill.kind === 'hearts_lead' ||
                    hPill.kind === 'hearts_trick_win' ||
                    hPill.kind === 'hearts_broken') &&
                    (this.streetActionBySeat[otherK]?.kind === 'hearts_lead' ||
                      this.streetActionBySeat[otherK]?.kind === 'hearts_trick_win' ||
                      this.streetActionBySeat[otherK]?.kind === 'hearts_broken')))
              ) {
                delete this.streetActionBySeat[otherK];
              }
            }
          }
          this.streetActionBySeat[k] = hPill;
        } else if (
          isHeartsSettledPhase ||
          (this.streetActionBySeat[k]?.kind === 'hearts_qspade' && roundPtsVal < 13) ||
          ((this.streetActionBySeat[k]?.kind === 'hearts_moon_watch' ||
            this.streetActionBySeat[k]?.kind === 'hearts_moon') &&
            this.lastHeartsMoonWatchSeatId !== k &&
            roundPtsVal < 26) ||
          (hRaw &&
            (this.streetActionBySeat[k]?.kind === 'hearts_lead' ||
              this.streetActionBySeat[k]?.kind === 'hearts_trick_win' ||
              this.streetActionBySeat[k]?.kind === 'hearts_broken'))
        ) {
          delete this.streetActionBySeat[k];
        }
      } else if (req.gameId === 'crazy_eights') {
        // Stage 11 R2 [S11R2-C8-04/07/08]: Victim-only `⊘ SKIPPED` & `DRAW +2`/`+4 STACK!` attribution (NEVER caster!),
        // clear stale Action Club badges immediately once turn advances, and wipe all pills on settled Round-End!
        const c8Raw = `${entry.lastActionShort ?? ''} ${entry.lastActionTag ?? ''}`.trim();
        let c8Pill: { kind: BroadcastMonitorStreetActionKind; label: string } | null = null;
        const roleMatch = this.lastActionClubSeatRole && this.lastActionClubSeatRole.seatId === k ? this.lastActionClubSeatRole : null;
        if (!isC8SettledPhase) {
          if (entry.handCount === 1) {
            c8Pill = { kind: 'c8_one_card', label: '1 CARD!' };
          } else if (roleMatch && this.streetActionBySeat[k]?.kind === roleMatch.kind) {
            c8Pill = this.streetActionBySeat[k];
          } else if (c8Raw) {
            const wildSuitMatch = c8Raw.match(
              /\bwild\s*8?\s*([♠♥♦♣])|\b8([♠♥♦♣])(?:\b|\s|$)|\b(?:wild|calls?)\s+(hearts?|diamonds?|clubs?|spades?)/i,
            );
            const isVictimDrawTag =
              !/\bplays?\b/i.test(c8Raw) &&
              (/\bdraws?\s*\+?\s*([2468])\b|\bstack\s*\+?\s*([2468])\b|\+([2468])\s*stack\b/i.test(c8Raw));
            const stackDrawMatch = isVictimDrawTag
              ? c8Raw.match(/\b(?:draws?|stack)\s*\+?\s*([2468])\b|\+([2468])\s*(?:stack|cards?)?\b/i)
              : null;
            const allowUnboundedC8Tag = !activeKey && !this.lastActionClubSeatRole;
            const otherSeatOwnsActionClubBeat = Boolean(
              this.lastActionClubSeatRole && this.lastActionClubSeatRole.seatId !== k,
            );
            if (wildSuitMatch && !otherSeatOwnsActionClubBeat && (k === activeKey || allowUnboundedC8Tag)) {
              const symMap: Record<string, string> = { heart: '♥', hearts: '♥', diamond: '♦', diamonds: '♦', club: '♣', clubs: '♣', spade: '♠', spades: '♠' };
              const sym = wildSuitMatch[1] || wildSuitMatch[2] || symMap[(wildSuitMatch[3] || '').toLowerCase()] || '';
              c8Pill = { kind: 'c8_wild', label: sym ? `WILD 8 ${sym}` : 'WILD 8' };
            } else if (
              stackDrawMatch &&
              !otherSeatOwnsActionClubBeat &&
              (roleMatch?.kind === 'c8_draw' || (!this.lastActionClubSeatRole && k === activeKey) || allowUnboundedC8Tag)
            ) {
              const stackNum = Number(stackDrawMatch[1] || stackDrawMatch[2] || '2');
              const isExplicitStack = /\bstack/i.test(c8Raw) || stackNum >= 4;
              c8Pill = {
                kind: 'c8_draw',
                label: isExplicitStack ? `+${stackNum} STACK!` : `DRAW +${stackNum}`,
              };
            } else if (
              /\bskipped\b|⊘/i.test(c8Raw) &&
              (roleMatch?.kind === 'c8_skip' ||
                (this.activeMonitorShake?.seatId === k && (nowMs <= 0 || nowMs < this.activeMonitorShake.expiresAtMs)))
            ) {
              c8Pill = { kind: 'c8_skip', label: '⊘ SKIPPED' };
            } else if (/\breverse|↺/i.test(c8Raw) && !otherSeatOwnsActionClubBeat && (roleMatch?.kind === 'c8_reverse' || k === activeKey || allowUnboundedC8Tag)) {
              c8Pill = { kind: 'c8_reverse', label: '↺ REVERSED' };
            }
          }
        }
        if (c8Pill) {
          if (c8Pill.kind !== 'c8_one_card') {
            for (const otherK of Object.keys(this.streetActionBySeat)) {
              const ok = this.streetActionBySeat[otherK]?.kind;
              if (
                otherK !== k &&
                (ok === 'c8_wild' || ok === 'c8_draw' || ok === 'c8_skip' || ok === 'c8_reverse')
              ) {
                delete this.streetActionBySeat[otherK];
              }
            }
          }
          this.streetActionBySeat[k] = c8Pill;
        } else {
          const curC8Kind = this.streetActionBySeat[k]?.kind;
          if (
            isC8SettledPhase ||
            (entry.handCount !== 1 && curC8Kind === 'c8_one_card') ||
            ((curC8Kind === 'c8_wild' ||
              curC8Kind === 'c8_draw' ||
              curC8Kind === 'c8_skip' ||
              curC8Kind === 'c8_reverse') &&
              roleMatch?.kind !== curC8Kind &&
              (!activeKey || activeKey !== k))
          ) {
            delete this.streetActionBySeat[k];
          }
        }
      } else if (req.gameId === 'old_maid') {
        const isOmSettled =
          this.lastOldMaidPhase === 'hand_over' ||
          this.lastOldMaidPhase === 'match_over' ||
          isRoundSettledPhase;
        const omRaw = `${entry.lastActionShort ?? ''} ${entry.lastActionTag ?? ''}`.trim();
        const isSafeOutSeat = typeof entry.handCount === 'number' && entry.handCount === 0;
        const isHoverSeatNow = Boolean(
          !isOmSettled &&
            this.oldMaidHoverSeatId &&
            this.oldMaidHoverSeatId.trim().toLowerCase() === k &&
            this.oldMaidHoverTension01 >= 0.25,
        );
        const isDonorSeatNow = Boolean(
          !isOmSettled &&
            !isSafeOutSeat &&
            (this.lastOldMaidDonorSeatId
              ? this.lastOldMaidDonorSeatId === k
              : /\b(?:donor|draw\s+from|pick\s+from)\b/i.test(omRaw)),
        );
        let omPill: { kind: BroadcastMonitorStreetActionKind; label: string } | null = null;
        if (isSafeOutSeat) {
          omPill = { kind: 'om_safe', label: 'SAFE ✓' };
        } else if (isOmSettled && /\bold\s*maid\b/i.test(omRaw)) {
          omPill = { kind: 'om_old_maid', label: 'OLD MAID!' };
        } else if (isHoverSeatNow) {
          omPill = { kind: 'om_tell_read', label: 'TELL READ' };
        } else if (isDonorSeatNow) {
          omPill = { kind: 'om_donor', label: '← DRAW FROM' };
        } else if (!isOmSettled && /\bpair\b|\blaid\b|\bmatched\b/i.test(omRaw)) {
          omPill = { kind: 'om_pair', label: 'PAIR!' };
        }
        if (omPill) {
          this.streetActionBySeat[k] = omPill;
        } else {
          const prevOm = this.streetActionBySeat[k]?.kind;
          if (
            prevOm === 'om_donor' ||
            prevOm === 'om_tell_read' ||
            (prevOm === 'om_pair' && k !== activeKey) ||
            (isOmSettled && prevOm !== 'om_safe' && prevOm !== 'om_old_maid')
          ) {
            delete this.streetActionBySeat[k];
          }
        }
      }
      const persistedStreetAction =
        (isRoundSettledPhase && (req.gameId === 'hearts' || req.gameId === 'crazy_eights'))
          ? null
          : req.gameId === 'poker_holdem' ||
              req.gameId === 'blackjack' ||
              req.gameId === 'hearts' ||
              req.gameId === 'crazy_eights' ||
              req.gameId === 'old_maid'
            ? (this.streetActionBySeat[k] ?? (isBjDealerSeatNow ? (this.streetActionBySeat['dealer'] ?? this.streetActionBySeat['north'] ?? null) : null))
            : null;
      const rawSecRole = String(entry.secondaryStatLabel ?? '').trim();
      const roleBadge: 'D' | 'SB' | 'BB' | 'DEALER' | null =
        req.gameId === 'blackjack' && isBjDealerSeatNow
          ? 'DEALER'
          : req.gameId === 'poker_holdem' && rawSecRole
            ? /\bBB\b|BIG\s*BLIND/i.test(rawSecRole)
              ? 'BB'
              : /\bSB\b|SMALL\s*BLIND/i.test(rawSecRole)
                ? 'SB'
                : /\b(?:DEALER|BTN|D)\b/i.test(rawSecRole)
                  ? 'D'
                  : null
            : null;
      const speechActive =
        this.activeMonitorSpeech &&
        this.activeMonitorSpeech.seatId === k &&
        (nowMs <= 0 || nowMs < this.activeMonitorSpeech.expiresAtMs)
          ? this.activeMonitorSpeech
          : null;
      const isShakingSeat = Boolean(
        this.activeMonitorShake &&
          this.activeMonitorShake.seatId === k &&
          (nowMs <= 0 || nowMs < this.activeMonitorShake.expiresAtMs),
      );
      const isGoldFlashSeat = Boolean(
        this.activeMonitorGoldFlash &&
          this.activeMonitorGoldFlash.seatId === k &&
          (nowMs <= 0 || nowMs < this.activeMonitorGoldFlash.expiresAtMs),
      );
      const isStareDownSeat = Boolean(
        this.stareDown?.active &&
          this.stareDown.targetSeatId.trim().toLowerCase() === k &&
          (nowMs <= 0 || nowMs < this.stareDown.expiresAtMs),
      );
      const isBjDealerSeat = req.gameId === 'blackjack' && (k === 'north' || k === 'dealer');
      const cleanFeedDisplayName =
        isBjDealerSeat
          ? entry.name.replace(/\s*\(dealer\)\s*/gi, '').trim() || entry.name
          : entry.name;
      const liveMonitorReaction = (() => {
        if (isRoundSettledPhase || entry.isFolded) return null;
        const explicitRx =
          this.monitorReactionBySeat[k] ??
          (isBjDealerSeat ? (this.monitorReactionBySeat['dealer'] ?? this.monitorReactionBySeat['north']) : undefined);
        if (explicitRx && (nowMs <= 0 || nowMs < explicitRx.expiresAtMs)) {
          return explicitRx;
        }
        const actKind = persistedStreetAction?.kind ?? null;
        const actLabel = persistedStreetAction?.label ?? '';
        if (actKind === 'bust') {
          return { emotion: 'busted_groan' as const, intensity01: 0.9, label: null };
        }
        if (actKind === 'hearts_qspade' || actKind === 'om_old_maid' || isShakingSeat) {
          return { emotion: 'shock_jolt' as const, intensity01: 0.92, label: null };
        }
        if (
          /\b(?:bj\s*21|blackjack)\b/i.test(actLabel) ||
          actKind === 'win' ||
          actKind === 'hearts_trick_win' ||
          actKind === 'om_pair' ||
          isGoldFlashSeat
        ) {
          return { emotion: 'smug_win' as const, intensity01: 0.85, label: null };
        }
        if (
          actKind === 'all_in' ||
          actKind === 'c8_one_card' ||
          actKind === 'hearts_moon_watch' ||
          actKind === 'hearts_moon' ||
          actKind === 'om_tell_read' ||
          isDanger ||
          entry.pulseTone === 'spiking' ||
          (typeof entry.pressure01 === 'number' && entry.pressure01 >= 0.72)
        ) {
          return { emotion: 'sweat_pressure' as const, intensity01: 0.8, label: null };
        }
        if (isActiveSeat && !entry.isFolded) {
          return { emotion: 'study_cards' as const, intensity01: 0.55, label: null };
        }
        return null;
      })();
      candidates.push({
        seatId: k,
        mascotId: entry.mascotId,
        name: cleanFeedDisplayName,
        statLine,
        askButtonLabel: isGoFishStudioCall ? `ASK ${entry.name.toUpperCase()}` : '',
        isTargetable: isGoFishRivalTargetable,
        isSelected: isActiveSeat,
        isFolded: Boolean(entry.isFolded),
        isAllIn: Boolean(entry.isAllIn),
        isDanger,
        ...(isActiveSeat && !entry.isFolded ? { isThinking: true } : {}),
        ...(speechActive ? { isSpeaking: true, speechBubbleText: speechActive.text, speechBubbleTone: speechActive.tone } : {}),
        ...(isShakingSeat ? { isShaking: true } : {}),
        ...(isGoldFlashSeat ? { isGoldFlash: true } : {}),
        ...(isStareDownSeat ? { isStareDown: true } : {}),
        ...(roleBadge ? { roleBadge } : {}),
        ...(persistedStreetAction
          ? {
              streetActionKind: persistedStreetAction.kind,
              streetActionLabel: persistedStreetAction.label,
            }
          : {}),
        ...(liveMonitorReaction
          ? {
              reactionEmotion: liveMonitorReaction.emotion,
              reactionIntensity01: liveMonitorReaction.intensity01,
              ...(!persistedStreetAction && liveMonitorReaction.label
                ? { reactionLabel: liveMonitorReaction.label }
                : {}),
            }
          : {}),
        // Critic C8 #4 [P0]: Suppress random false `🔥 TILT` on calm 0-pt Crazy Eights seats holding >= 3 cards!
        ...(entry.temperament &&
        entry.temperament !== 'calm' &&
        !(
          req.gameId === 'crazy_eights' &&
          entry.temperament === 'tilted' &&
          (entry.score ?? 0) === 0 &&
          (entry.handCount ?? 9) >= 3 &&
          (entry.heartRateBpm ?? 0) < 96
        )
          ? { temperament: entry.temperament }
          : {}),
        ...(entry.temperamentLabel &&
        !(
          req.gameId === 'crazy_eights' &&
          entry.temperament === 'tilted' &&
          (entry.score ?? 0) === 0 &&
          (entry.handCount ?? 9) >= 3 &&
          (entry.heartRateBpm ?? 0) < 96
        )
          ? { temperamentLabel: entry.temperamentLabel }
          : {}),
      });
    };
    for (const s of req.preferredSeatIds ?? []) {
      addByKey(s);
    }
    if (activeKey) {
      addByKey(activeKey);
    }
    for (const k of CANONICAL_STUDIO_SEAT_ORDER) {
      if (candidates.length >= maxCount) break;
      if (this.lastSeatTelemetryById[k]) addByKey(k);
    }
    for (const k of Object.keys(this.lastSeatTelemetryById)) {
      if (candidates.length >= maxCount) break;
      addByKey(k);
    }
    if (candidates.length < 2) return null;
    // Stage 10 Phase 1B [BUG-S10A-02]: Lock Blackjack monitors into PERMANENT seating order
    // (Dealer ALWAYS Slot 0 -> West -> Tablemate 0..3 -> East) so acting rivals NEVER teleport boxes!
    const seatOrderIdx = (seatId: string): number => {
      const low = seatId.trim().toLowerCase();
      const mapped = low === 'dealer' ? 'north' : low;
      if (req.gameId === 'blackjack') {
        const bjOrder = ['north', 'west', 'tablemate-0', 'tablemate-1', 'tablemate-2', 'tablemate-3', 'east'];
        const bi = bjOrder.indexOf(mapped);
        if (bi >= 0) return bi;
      }
      const i = CANONICAL_STUDIO_SEAT_ORDER.indexOf(mapped);
      return i >= 0 ? i : 99;
    };
    candidates.sort((a, b) => {
      const diff = seatOrderIdx(a.seatId) - seatOrderIdx(b.seatId);
      return diff !== 0 ? diff : a.seatId.localeCompare(b.seatId);
    });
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
        if (c.statLine) {
          c.statLine = c.statLine.replace(
            /^(\d+)c\s*·\s*(\d+)\s*(?:books?|B)$/i,
            (_m, cards, bks) =>
              compactNarrowGf
                ? `${cards}c · ${bks} ${Number(bks) === 1 ? 'Book' : 'Books'}`
                : `${cards} ${Number(cards) === 1 ? 'Card' : 'Cards'} · ${bks} ${Number(bks) === 1 ? 'Book' : 'Books'}`,
          );
        }
      }
      const mountedGf = this.setDualMonitorFeeds({
        gameId: 'go_fish',
        mode: 'interactive_target',
        promptTitle: 'CHOOSE YOUR TARGET',
        promptSubtitle: 'GO FISH CHAMPIONSHIP',
        networkLabel: 'GO FISH',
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
    const liveGoldFlashBanner =
      this.activeMonitorGoldFlash &&
      (nowMs <= 0 || nowMs < this.activeMonitorGoldFlash.expiresAtMs) &&
      this.activeMonitorGoldFlash.banner
        ? this.activeMonitorGoldFlash.banner
        : null;
    const mounted = this.setDualMonitorFeeds({
      gameId: req.gameId,
      mode: 'studio_strip',
      promptTitle: '',
      networkLabel: req.gameId === 'old_maid' ? 'OLD MAID' : req.gameId === 'poker_holdem' ? "HOLD'EM LIVE" : req.gameId === 'classic_war' ? 'CLASSIC WAR' : 'THE CLASSICS',
      activeThinkingSeatId: activeKey || null,
      ...(liveGoldFlashBanner ? { fishedWishBanner: liveGoldFlashBanner } : {}),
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
    const allowShowdownStudioMount = Boolean(
      this.showdown?.active &&
        (req.gameId === 'poker_holdem' ||
          req.gameId === 'blackjack' ||
          req.gameId === 'hearts' ||
          req.gameId === 'crazy_eights' ||
          req.gameId === 'go_fish'),
    );
    if (
      this.prefs.cameraIntensity === 'steady' ||
      this.activeViewMode !== 'tv_broadcast' ||
      (this.showdown?.active && !allowShowdownStudioMount) ||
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
      const isBjDealerSeat = req.gameId === 'blackjack' && (k === 'north' || k === 'dealer');
      const cleanFeedDisplayName =
        isBjDealerSeat
          ? entry.name.replace(/\s*\(dealer\)\s*/gi, '').trim() || entry.name
          : entry.name;
      candidates.push({
        seatId: k,
        mascotId: entry.mascotId,
        name: cleanFeedDisplayName,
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
    // Stage 10 Phase 1B [BUG-S10A-02]: Lock Blackjack monitors into PERMANENT seating order
    // (Dealer ALWAYS Slot 0 -> West -> Tablemate 0..3 -> East) so acting rivals NEVER teleport boxes!
    const seatOrderIdx = (seatId: string): number => {
      const low = seatId.trim().toLowerCase();
      const mapped = low === 'dealer' ? 'north' : low;
      if (req.gameId === 'blackjack') {
        const bjOrder = ['north', 'west', 'tablemate-0', 'tablemate-1', 'tablemate-2', 'tablemate-3', 'east'];
        const bi = bjOrder.indexOf(mapped);
        if (bi >= 0) return bi;
      }
      const i = CANONICAL_STUDIO_SEAT_ORDER.indexOf(mapped);
      return i >= 0 ? i : 99;
    };
    candidates.sort((a, b) => {
      const diff = seatOrderIdx(a.seatId) - seatOrderIdx(b.seatId);
      return diff !== 0 ? diff : a.seatId.localeCompare(b.seatId);
    });
    const mounted = this.setDualMonitorFeeds({
      gameId: req.gameId,
      mode: 'reaction_strip',
      promptTitle: 'TABLE WATCH',
      networkLabel: req.gameId === 'old_maid' ? 'OLD MAID' : req.gameId === 'classic_war' ? 'CLASSIC WAR' : 'THE CLASSICS',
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
    const shouldBillActiveSample =
      this.prefs.cameraIntensity !== 'steady' &&
      this.activeViewMode === 'tv_broadcast' &&
      hasLiveShotState &&
      !this.showdown?.active;
    if (shouldBillActiveSample && Number.isFinite(this.budgetLastSampleAtMs) && nowMs > this.budgetLastSampleAtMs) {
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
      monitorsTeardownCount: this.monitorsTeardownCount,
      routineCameraFlipCount: this.routineCameraFlipCount,
    };
  }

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
      return { accepted: false, reason: 'steady_mode_suppressed', tier: 0, cutawayKind: null, directorOwned: false, shotRequest: null, leanDeg: 0, cooldownRemainingMs: 0 };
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
        const bjMultiExit = this.isRockSteadyMultiBlackjack(req.gameId, req.activeRivalCount);
        const cleanPreset: DirectorShotPreset =
          (req.activeRivalCount ?? this.lastKnownActiveRivalCount) >= 2 &&
          (req.gameId !== 'blackjack' || bjMultiExit)
            ? 'overhead_felt_action'
            : 'iso_actor_0deg';
        const needsFeltCtx =
          req.gameId === 'gin_rummy' || req.gameId === 'blackjack' || req.gameId === 'crazy_eights';
        this.camera = {
          ...this.camera,
          cutawayKind: cleanPreset,
          shotRequest: {
            preset: cleanPreset,
            ...(cleanPreset === 'overhead_felt_action'
              ? { steepTableOnlyOverhead: true }
              : {
                  focusSeatOrId: this.resolveLiveNonEliminatedRivalSeatId(
                    this.camera.focusSeatOrId,
                    'north',
                    req.gameId,
                  ),
                  ...(needsFeltCtx ? { preserveFeltContext: true } : {}),
                }),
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

    const paceScale = PACE_PRESET_MULTIPLIERS[this.prefs.pacePreset];
    const currentBudget = this.getCameraBudgetTelemetry(nowMs);

    let effectiveKind: BroadcastControlRoomBeatKind = req.triggerDiagonalSplit ? 'diagonal_split' : req.kind;
    const requestedDiagonalSplit = effectiveKind === 'diagonal_split' || req.splitLayout === 'diagonal';
    if (effectiveKind === 'diagonal_split') {
      effectiveKind = 'split_duel';
    }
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

    const isDealerSeat =
      req.actorCompass === 'north' ||
      /dealer|^north$/i.test(String(req.actorSeatId ?? '').trim());
    const ctrlRivalCountInit = req.activeRivalCount ?? this.lastKnownActiveRivalCount;
    const isMultiBjInCtrl = this.isRockSteadyMultiBlackjack(req.gameId, ctrlRivalCountInit);
    if (
      req.gameId === 'blackjack' &&
      !isMultiBjInCtrl &&
      !req.forcePreemptProtected &&
      this.camera.cutawayKind === 'iso_actor_0deg' &&
      this.camera.directorOwned &&
      this.camera.shotRequest?.preserveFeltContext &&
      !this.activeSplitScreen?.active
    ) {
      this.pipFeed = null;
      this.dualMonitors = null;
      this.stickyStageKind = 'iso_0deg_locked';
      if (nowMs > 0) this.stickyStageLockedUntilMs = Math.max(this.stickyStageLockedUntilMs, nowMs + STAGE6_STICKY_STAGE_HOLD_MS);
      return this.makeAcceptedCameraDecision(this.camera.tier, this.camera.cutawayKind, this.camera.shotRequest ? { ...this.camera.shotRequest } : null, this.camera.directorOwned, 'calm_hold_preserved', 0);
    }
    if (req.gameId === 'blackjack' && effectiveKind === 'iso_actor_0deg' && (!isDealerSeat || isMultiBjInCtrl)) {
      effectiveKind = 'overhead_felt';
    }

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
    const ctrlRivalCountEarly = req.activeRivalCount ?? this.lastKnownActiveRivalCount;
    const isHeroSpectatingInCtrl = this.heroParticipationState !== 'active';
    const isPhysicalCtrlDuelException =
      (/\bALL[- ]?IN\b/i.test(actionSignalText) && req.gameId !== 'blackjack' && req.gameId !== 'gin_rummy') ||
      req.splitReason === 'poker_allin_showdown' ||
      req.splitReason === 'poker_hero_allin_runout' ||
      req.splitReason === 'old_maid_final_two' ||
      req.splitReason === 'war_tie_duel';
    const isClimaxUnthrottledSplitEarly =
      isPhysicalCtrlDuelException ||
      (isHeroSpectatingInCtrl &&
        req.gameId !== 'blackjack' &&
        req.gameId !== 'gin_rummy' &&
        req.gameId !== 'hearts' &&
        req.gameId !== 'crazy_eights' &&
        (requestedDiagonalSplit || Boolean(req.forcePreemptProtected)));
    const isStage6ClimaxBreak =
      isPhysicalCtrlDuelException ||
      (Boolean(req.forcePreemptProtected) &&
        req.gameId !== 'blackjack' &&
        req.gameId !== 'gin_rummy' &&
        req.gameId !== 'hearts' &&
        req.gameId !== 'crazy_eights');
    const isAlreadyOnStudioWall = Boolean(
      this.dualMonitors?.active &&
        this.dualMonitors.mode === 'studio_strip' &&
        this.camera.cutawayKind === 'overhead_felt_action',
    );
    const isRockSteadyHoldemCtrl =
      req.gameId === 'poker_holdem' &&
      this.activeViewMode === 'tv_broadcast' &&
      ctrlRivalCountEarly >= 2 &&
      !isPhysicalCtrlDuelException;
    const isRockSteadyGoFishCtrl =
      req.gameId === 'go_fish' &&
      this.activeViewMode === 'tv_broadcast' &&
      ctrlRivalCountEarly >= 2;
    const isRockSteadyMultiBjCtrl =
      this.isRockSteadyMultiBlackjack(req.gameId, ctrlRivalCountEarly);
    const isRockSteadyHeartsCtrl =
      this.isRockSteadyHearts(req.gameId, ctrlRivalCountEarly);
    const isRockSteadyMultiC8Ctrl =
      this.isRockSteadyMultiCrazyEights(req.gameId, ctrlRivalCountEarly);
    const isRockSteadyMultiOmCtrl =
      this.isRockSteadyMultiOldMaid(req.gameId, ctrlRivalCountEarly);
    const isRockSteadySoloC8Ctrl =
      this.isRockSteadySoloCrazyEights(req.gameId, ctrlRivalCountEarly);
    const isRockSteadySoloOmOrWarCtrl =
      this.isRockSteadySoloOldMaid(req.gameId, ctrlRivalCountEarly) ||
      this.isRockSteadyClassicWar(req.gameId);
    if (
      (isRockSteadySoloC8Ctrl || isRockSteadySoloOmOrWarCtrl) &&
      !req.forcePreemptProtected &&
      this.camera.cutawayKind === 'iso_actor_0deg' &&
      this.camera.directorOwned &&
      this.camera.shotRequest?.preserveFeltContext &&
      !this.activeSplitScreen?.active
    ) {
      this.pipFeed = null;
      this.dualMonitors = null;
      this.stickyStageKind = 'iso_0deg_locked';
      if (nowMs > 0) this.stickyStageLockedUntilMs = Math.max(this.stickyStageLockedUntilMs, nowMs + STAGE6_STICKY_STAGE_HOLD_MS);
      return this.makeAcceptedCameraDecision(this.camera.tier, this.camera.cutawayKind, this.camera.shotRequest ? { ...this.camera.shotRequest } : null, this.camera.directorOwned, 'calm_hold_preserved', 0);
    }
    const lockMultiRivalStickyStage =
      (isRockSteadyHoldemCtrl ||
        isRockSteadyGoFishCtrl ||
        isRockSteadyMultiBjCtrl ||
        isRockSteadyHeartsCtrl ||
        isRockSteadyMultiC8Ctrl ||
        isRockSteadyMultiOmCtrl ||
        (!isHeroSpectatingInCtrl &&
          this.activeViewMode === 'tv_broadcast' &&
          ctrlRivalCountEarly >= 2 &&
          req.gameId !== 'go_fish' &&
          req.gameId !== 'old_maid' &&
          !isStage6ClimaxBreak)) &&
      isAlreadyOnStudioWall;
    const allowPlate15SixMaxIso = Boolean(
      isHeroSpectatingInCtrl &&
        !isRockSteadyHoldemCtrl &&
        !isRockSteadyGoFishCtrl &&
        !isRockSteadyMultiBjCtrl &&
        !isRockSteadyHeartsCtrl &&
        !isRockSteadyMultiC8Ctrl &&
        !isRockSteadyMultiOmCtrl &&
        !req.isHeroDecision &&
        canPromoteActorMainCam &&
        (isAggressiveCommit || req.thinkingTier === 'tank') &&
        this.calmMonitorConsecutiveBeats >= 1,
    );
    const lockSixMaxStudioWall =
      lockMultiRivalStickyStage ||
      isRockSteadyHoldemCtrl ||
      isRockSteadyGoFishCtrl ||
      isRockSteadyMultiBjCtrl ||
      isRockSteadyHeartsCtrl ||
      isRockSteadyMultiC8Ctrl ||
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
    if (lockSixMaxStudioWall && (effectiveKind === 'iso_actor_0deg' || effectiveKind === 'pip_react' || effectiveKind === 'table_rail_pot' || effectiveKind === 'macro_card_reveal')) {
      effectiveKind = 'overhead_felt';
    } else if (isRockSteadyMultiBjCtrl && effectiveKind === 'split_duel') {
      effectiveKind = 'overhead_felt';
    } else if (allowPlate15SixMaxIso && (effectiveKind === 'overhead_felt' || effectiveKind === 'pip_react')) {
      effectiveKind = 'iso_actor_0deg';
    }
    if (isBlackjackDealerRevealBeat) {
      effectiveKind = isRockSteadyMultiBjCtrl ? 'overhead_felt' : 'iso_actor_0deg';
    } else if (req.gameId === 'gin_rummy' && this.activeViewMode === 'tv_broadcast') {
      effectiveKind = 'iso_actor_0deg';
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
    const isTwoPlayerOrDealerTable =
      !isHeroSpectatingInCtrl &&
      !isStage6ClimaxBreak &&
      !isRockSteadyMultiBjCtrl &&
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
      return this.makeAcceptedCameraDecision(this.camera.tier, this.camera.cutawayKind, this.camera.shotRequest, this.camera.directorOwned, 'calm_hold_preserved', 0);
    }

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
      this.countAvailableStudioMonitorRivals(req.gameId) >= 2;
    const isBlackjackPortraitIsoTurn =
      req.gameId === 'blackjack' &&
      !isRockSteadyMultiBjCtrl &&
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
      req.gameId !== 'poker_holdem' &&
      req.gameId !== 'gin_rummy' &&
      req.gameId !== 'blackjack' &&
      currentBudget.totalTrackedMs >= 9000 &&
      currentBudget.camBOverheadPct > 22;
    const useSingleRival0degHeroTurn =
      isBlackjackPortraitIsoTurn ||
      (Boolean(req.isHeroDecision) &&
        (ctrlRivalCount <= 1 ||
          req.gameId === 'gin_rummy' ||
          isPortraitPreflopHoldemCtrl ||
          isPortraitOverheadSaturatedCtrl));

    if (
      useSingleRival0degHeroTurn &&
      (effectiveKind === 'overhead_felt' || effectiveKind === 'iso_actor_0deg' || effectiveKind === 'pip_react')
    ) {
      this.activeControlRoomThinkUntilMs = 0;
      this.activeControlRoomThinkSeatId = null;
      this.activeSplitScreen = null;
      const preserveCtrlHeroFelt = req.gameId === 'gin_rummy' || req.gameId === 'blackjack';
      const shotRequest: BroadcastDirectorShotRequest = {
        preset: 'iso_actor_0deg',
        focusSeatOrId: 'north',
        ...(preserveCtrlHeroFelt ? { preserveFeltContext: true } : {}),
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
      this.camera = { ...this.camera, tier: 1, cutawayKind: 'iso_actor_0deg', directorOwned: true, focusSeatOrId: 'north', leanDeg: 0, activeUntilMs: 0, shotRequest: shotRequest };
      this.accumulateCameraBudget(nowMs);
      this.audioBridge?.setCameraPerspectiveMix?.('overhead_felt', {
        seatOrId: pipSeatId,
        mascotId: pipMascot,
        transitionMs: 50,
      });
      return this.makeAcceptedCameraDecision(1, 'iso_actor_0deg', shotRequest);
    }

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
      if (
        isTwoPlayerOrDealerTable &&
        this.camera.cutawayKind === 'iso_actor_0deg' &&
        this.camera.directorOwned &&
        !this.activeSplitScreen?.active &&
        !this.dualMonitors?.active
      ) {
        this.stickyStageKind = 'iso_0deg_locked';
        if (nowMs > 0) this.stickyStageLockedUntilMs = Math.max(this.stickyStageLockedUntilMs, nowMs + STAGE6_STICKY_STAGE_HOLD_MS);
        return this.makeAcceptedCameraDecision(this.camera.tier, this.camera.cutawayKind, this.camera.shotRequest, this.camera.directorOwned, 'calm_hold_preserved', 0);
      }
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
        return this.makeAcceptedCameraDecision(this.camera.tier, this.camera.cutawayKind, this.camera.shotRequest, this.camera.directorOwned, 'calm_hold_preserved', 0);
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
      const preserveIsoFelt = req.gameId === 'gin_rummy' || req.gameId === 'blackjack';
      const shotRequest: BroadcastDirectorShotRequest = {
        preset: isoPreset,
        ...(useTightTellCloseup ? { stage5Preset: 'calm_tell_closeup' as const } : {}),
        focusSeatOrId: preserveIsoFelt ? 'north' : focusSeatId,
        ...(preserveIsoFelt ? { preserveFeltContext: true } : {}),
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
      this.activeControlRoomThinkUntilMs = rawThinkMs > 0 ? nowMs + Math.round(rawThinkMs) : 0;
      this.activeControlRoomThinkSeatId = rawThinkMs > 0 ? focusSeatId : null;
      this.lastPortraitCutAtMs = nowMs;
      this.lastPortraitFocusSeatId = focusSeatId;
      this.camera = { ...this.camera, tier: 1, cutawayKind: 'iso_actor_0deg', directorOwned: true, focusSeatOrId: focusSeatId, leanDeg: 0, activeUntilMs: nowMs + totalHoldMs, shotRequest: shotRequest };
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
      return this.makeAcceptedCameraDecision(1, 'iso_actor_0deg', shotRequest);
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
        ...(useZeroDegIso
          ? {
              focusSeatOrId: 'north',
              ...(req.gameId === 'gin_rummy' || req.gameId === 'blackjack' ? { preserveFeltContext: true } : {}),
            }
          : {}),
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
      if (useOverheadWall && req.gameId) {
        this.activateStudioMonitorsForMatch({ gameId: req.gameId, emitLowerThird: false }, nowMs);
      } else {
        this.dualMonitors = null;
      }
      this.camera = { ...this.camera, tier: 1, cutawayKind: resolvedWideKind, directorOwned: true, focusSeatOrId: useZeroDegIso ? 'north' : null, leanDeg: 0, activeUntilMs: nowMs + holdMs, shotRequest: shotRequest };
      this.accumulateCameraBudget(nowMs);
      this.audioBridge?.setCameraPerspectiveMix?.(
        useOverheadWall ? 'overhead_felt' : useZeroDegIso ? 'iso_0deg' : 'wide_establish',
        {
          seatOrId: useZeroDegIso ? 'north' : null,
          mascotId: null,
          transitionMs: 60,
        },
      );
      return this.makeAcceptedCameraDecision(1, resolvedWideKind, shotRequest);
    }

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
    const isPortraitBjDealerSuppressed =
      req.gameId === 'blackjack' &&
      tc.orientation === 'portrait' &&
      (req.blackjackPhase === 'dealer_turn' ||
        req.blackjackPhase === 'hand_over' ||
        req.blackjackPhase === 'betting' ||
        this.visibleMainPassSeatIds.some((s) => /^(north|dealer)$/i.test(s.trim())));
    const tvShotVariant = this.activeTvDirectorSpec?.cameraShotVariant;
    const activeRivalTotal = req.activeRivalCount ?? this.lastKnownActiveRivalCount;
    const isForcedWallGame =
      (req.gameId === 'hearts' && activeRivalTotal >= 3) ||
      (req.gameId === 'old_maid' && activeRivalTotal >= 2) ||
      (req.gameId === 'poker_holdem' && activeRivalTotal >= 2) ||
      (req.gameId === 'blackjack' && activeRivalTotal >= 2);
    const tvPrefersSingleFeedShowcase =
      !isForcedWallGame &&
      (tvShotVariant === 'iso_tight_0deg' ||
        tvShotVariant === 'iso_macro_eyes' ||
        tvShotVariant === 'corner_pip_reaction' ||
        tvShotVariant === 'reaction_cutaway');
    const wantsStage4StudioMonitors =
      req.gameId &&
      req.gameId !== 'go_fish' &&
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
    } else if (this.dualMonitors?.mode === 'reaction_strip' && req.isHeroDecision) {
      this.dualMonitors = null;
    }

    const fallbackHoldemPipEntry =
      !pipSeatId &&
      req.gameId === 'poker_holdem' &&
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
    this.camera = { ...this.camera, tier: 1, cutawayKind: 'overhead_felt_action', directorOwned: true, focusSeatOrId: isDistinctNonHumanRivalId(req.actorSeatId) ? req.actorSeatId!.trim() : null, leanDeg: 0, activeUntilMs: holdMs > 0 ? nowMs + holdMs : 0, shotRequest: shotRequest };
    this.accumulateCameraBudget(nowMs);
    this.audioBridge?.setCameraPerspectiveMix?.('overhead_felt', {
      seatOrId: pipSeatId,
      mascotId: pipMascot,
      transitionMs: 50,
    });
    return this.makeAcceptedCameraDecision(1, 'overhead_felt_action', shotRequest);
  }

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
      ...(Array.isArray(r.cards) && r.cards.length > 0 ? { cards: [...r.cards] } : {}),
      ...(r.stackLabel ? { stackLabel: r.stackLabel } : {}),
      ...(typeof r.heartRateBpm === 'number' && Number.isFinite(r.heartRateBpm)
        ? { heartRateBpm: Math.round(r.heartRateBpm) }
        : {}),
      ...(r.subtitle ? { subtitle: r.subtitle } : {}),
    }));
    const a = cleanRows[0];
    const b = cleanRows[1];
    const aIsHero =
      a.seatId === 'human' || a.compass === 'south' || /^you$/i.test(a.name.trim());
    const bIsHero =
      b.seatId === 'human' || b.compass === 'south' || /^you$/i.test(b.name.trim());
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
    const computedUnderdogOuts = normalizeAllInOutsCallout(underdog.outsSummary, underdog.outsCount);
    const computedFirstOuts = normalizeAllInOutsCallout(a.outsSummary, a.outsCount);
    const outsCallout =
      state.outsCallout !== undefined
        ? state.outsCallout
        : dramaTone === 'locked'
          ? 'DRAWING DEAD'
          : computedUnderdogOuts ??
            computedFirstOuts ??
            (dramaTone === 'coin_flip' ? 'COIN FLIP' : null);
    const resolvedOutsOwnerRole: BroadcastAllInEquityState['outsOwnerRole'] =
      state.outsOwnerRole ??
      (dramaTone === 'locked' || !outsCallout || outsCallout === 'COIN FLIP'
        ? 'neutral'
        : underdog === a && aIsHero
          ? 'hero'
          : underdog === b && bIsHero
            ? 'hero'
            : aIsHero || bIsHero
              ? 'rival'
              : 'neutral');
    const resolvedOutsOwnerName: string | null =
      state.outsOwnerName !== undefined
        ? state.outsOwnerName
        : resolvedOutsOwnerRole === 'hero'
          ? 'YOU'
          : resolvedOutsOwnerRole === 'rival'
            ? underdog.name.trim().toUpperCase()
            : null;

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
      outsOwnerRole: resolvedOutsOwnerRole,
      outsOwnerName: resolvedOutsOwnerName,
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
      return { accepted: false, reason: 'steady_mode_suppressed', tier: 0, cutawayKind: null, directorOwned: false, shotRequest: null, leanDeg: 0, cooldownRemainingMs: this.getTier2CooldownRemainingMs(nowMs) };
    }

    const isP0 = req.priority === 'P0';
    const sinceLastReaction = Number.isFinite(this.lastReactionCutAtMs)
      ? Math.max(0, nowMs - this.lastReactionCutAtMs)
      : Infinity;
    if (!isP0 && sinceLastReaction < REACTION_ROUTINE_COOLDOWN_MS) {
      return this.makeRejectedCameraDecision('tier2_cooldown_active', Math.ceil(REACTION_ROUTINE_COOLDOWN_MS - sinceLastReaction), null);
    }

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
    const isSideReactionSeat =
      req.seatCompass === 'west' ||
      req.seatCompass === 'east' ||
      req.seatCompass === 'west_near' ||
      req.seatCompass === 'west_far' ||
      req.seatCompass === 'east_far' ||
      req.seatCompass === 'east_near';
    if (
      this.activeViewMode === 'tv_broadcast' &&
      (this.isRockSteadyAnyMulti(req.gameId) || this.isRockSteadySoloZeroDeg(req.gameId))
    ) {
      return this.makeAcceptedCameraDecision(
        this.camera.tier,
        this.camera.cutawayKind,
        this.camera.shotRequest ? { ...this.camera.shotRequest } : null,
        this.camera.directorOwned,
        'calm_hold_preserved',
        0,
      );
    }
    const useStraightOnReactionIso = Boolean(
      this.activeViewMode === 'tv_broadcast' &&
        (req.gameId === 'poker_holdem' || req.gameId === 'go_fish' || isSideReactionSeat),
    );
    const reactionPreset: DirectorShotPreset = useStraightOnReactionIso ? 'iso_actor_0deg' : 'close_up_rival';
    const shotRequest: BroadcastDirectorShotRequest = {
      preset: reactionPreset,
      focusSeatOrId: req.focusSeatOrId,
      ...(useStraightOnReactionIso
        ? { yawOffsetRad: 0, cameraLanguage: 'tv_control_room_cut' as const, shallowDofBokeh: false, bokehStrength01: 0 }
        : {}),
      blendMs,
      holdMs,
    };

    this.activeSplitScreen = null;
    this.lastReactionCutAtMs = nowMs;
    this.lastPortraitFocusSeatId = null;
    this.protectedShotUntilMs = Math.max(this.protectedShotUntilMs, nowMs + holdMs);
    this.camera = { ...this.camera, tier: 2, cutawayKind: reactionPreset, directorOwned: true, focusSeatOrId: req.focusSeatOrId, leanDeg: 0, activeUntilMs: nowMs + holdMs, shotRequest: shotRequest };

    return this.makeAcceptedCameraDecision(2, reactionPreset, shotRequest);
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
      if (signals.pokerStreet !== this.lastPokerStreetKey) {
        this.lastPokerStreetKey = signals.pokerStreet;
        this.resetStreetActionResidueForNewStreet();
      }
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
      if (isDistinctNonHumanRivalId(donorId)) {
        this.lastOldMaidDonorSeatId = donorId.trim().toLowerCase();
      }
      this.lastMomentumGameId = 'old_maid';
      if (this.oldMaidHoverTension01 >= 0.55) {
        this.setTension(Math.max(this.lastTension01, clamp(0.45 + this.oldMaidHoverTension01 * 0.35, 0.45, 0.85)), 240);
      }
    }
    if (this.dualMonitors?.active && this.dualMonitors.gameId === 'old_maid') {
      this.activateStudioMonitorsForMatch(
        {
          gameId: 'old_maid',
          activeSeatId: this.lastOldMaidDonorSeatId ?? donorId ?? null,
          emitLowerThird: false,
        },
        _nowMs ?? performance.now(),
      );
    }
    return this.getDecisionBeatCameraSpec('old_maid');
  }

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
    if (this.activeSplitScreen?.active && nowMs < this.splitScreenProtectedHoldUntilMs) {
      return Math.max(0, Math.ceil(this.splitScreenProtectedHoldUntilMs - nowMs));
    }
    if (!this.camera.directorOwned) return 0;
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
      this.camera = { ...this.camera, tier: 0, cutawayKind: null, directorOwned: false, focusSeatOrId: null, leanDeg: 0, activeUntilMs: 0, shotRequest: null };
      this.lastPortraitFocusSeatId = null;
    }
  }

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
      return { accepted: false, reason: 'steady_mode_suppressed', tier: 0, cutawayKind: null, directorOwned: false, shotRequest: null, leanDeg: 0, cooldownRemainingMs: this.getTier2CooldownRemainingMs(nowMs) };
    }

    // Stage 12 Producer P0: NEVER zoom/bounce camera when routine cards land on the felt in Old Maid / Classic War / Rock-Steady games!
    if (
      this.activeViewMode === 'tv_broadcast' &&
      (this.lastKnownGameId === 'old_maid' ||
        this.lastKnownGameId === 'classic_war' ||
        this.isRockSteadyAnyMulti(this.lastKnownGameId) ||
        this.isRockSteadySoloZeroDeg(this.lastKnownGameId))
    ) {
      const heldShot = this.camera.shotRequest ? { ...this.camera.shotRequest } : null;
      return this.makeAcceptedCameraDecision(
        this.camera.tier,
        this.camera.cutawayKind,
        heldShot,
        this.camera.directorOwned,
        'calm_hold_preserved',
        0,
      );
    }

    if (req.isHighImpact) {
      const cooldownLeft = this.getTier2CooldownRemainingMs(nowMs);
      if (cooldownLeft > 0) {
        return this.makeRejectedCameraDecision('tier2_cooldown_active', cooldownLeft, null);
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
      return this.makeRejectedCameraDecision('chained_rival_active', this.getTier2CooldownRemainingMs(nowMs), null);
    }

    return this.requestCameraShot({ tier: 0, blendMs: req.blendMs ?? 360 }, nowMs);
  }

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
      return { accepted: false, reason: 'steady_mode_suppressed', tier: 0, cutawayKind: null, directorOwned: false, shotRequest: null, leanDeg: 0, cooldownRemainingMs: this.getTier2CooldownRemainingMs(nowMs) };
    }

    // Stage 12 Producer P0: NEVER launch `macro_felt`/`dramatic_low`/`table_focus` crane zooms on Old Maid or Classic War!
    if (
      this.activeViewMode === 'tv_broadcast' &&
      (this.lastKnownGameId === 'old_maid' ||
        this.lastKnownGameId === 'classic_war' ||
        this.isRockSteadyAnyMulti(this.lastKnownGameId) ||
        this.isRockSteadySoloZeroDeg(this.lastKnownGameId))
    ) {
      const heldShot = this.camera.shotRequest ? { ...this.camera.shotRequest } : null;
      return this.makeAcceptedCameraDecision(
        this.camera.tier,
        this.camera.cutawayKind,
        heldShot,
        this.camera.directorOwned,
        'calm_hold_preserved',
        0,
      );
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

    this.lastPortraitFocusSeatId = null;
    this.protectedShotUntilMs = Math.max(this.protectedShotUntilMs, nowMs + holdMs);
    this.camera = { ...this.camera, tier: 2, cutawayKind: 'macro_felt', directorOwned: true, focusSeatOrId: req.focusSeatOrId ?? null, leanDeg: 0, activeUntilMs: nowMs + holdMs, shotRequest: shotRequest };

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
    if (hadPeekChyron || hadPeekSplit || hadDealerIso) {
      this.protectedMicroWinUntilMs = 0;
      this.protectedShotUntilMs = 0;
      if (hadDealerIso) {
        this.camera = { ...this.camera, tier: 0, cutawayKind: null, directorOwned: false, focusSeatOrId: null, leanDeg: 0, activeUntilMs: 0, shotRequest: null };
      }
    }
  }

  public notifyPlayerInteraction(nowMs: number): BroadcastCameraDecision {
    this.clearDealerPeekOverlays();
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

    const isPermanentHomeShot =
      (isPlayerPlayableHomeAngle(this.camera.cutawayKind) &&
        (this.camera.cutawayKind !== 'iso_actor_0deg' || this.camera.activeUntilMs === 0)) ||
      Boolean(this.showdown?.active && this.dualMonitors?.active);
    if ((this.camera.directorOwned || this.showdown?.active) && isPermanentHomeShot) {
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
        if (this.prefs.cameraIntensity === 'steady' || this.activeViewMode === 'classic_seated') {
          const feltShot = this.makeFeltMaxOverheadShot(240);
          this.camera = {
            ...this.camera,
            tier: 1,
            cutawayKind: 'overhead_felt_action',
            directorOwned: true,
            focusSeatOrId: null,
            leanDeg: 0,
            activeUntilMs: 0,
            shotRequest: feltShot,
          };
        } else {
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
    this.lastSeatTelemetryById = {};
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
    this.monitorsTeardownCount = 0;
    this.routineCameraFlipCount = 0;
    this.lastPokerBoardCount = 0;
    this.lastPokerStreetKey = 'preflop';
    this.streetActionBySeat = {};
    this.lastBlackjackHandNumber = 0;
    this.lastBlackjackPhase = '';
    this.lastHeartsPhase = '';
    this.lastCrazyEightsPhase = '';
    this.lastActionClubBeatSeq = -1;
    this.lastActionClubSeatRole = null;
    this.lastMoonWatchKey = '';
    this.lastHeartsHudSeen = false;
    this.lastHeartsMoonWatchSeatId = null;
    this.lastHeartsMoonWatchPts = 0;
    this.lastGinRivalMoveSeq = -1;
    this.activeMonitorSpeech = null;
    this.activeMonitorShake = null;
    this.activeMonitorGoldFlash = null;
    this.lastGoFishExchangeStrip = null;
    this.lastGoFishAskArrow = null;
    this.lastGoFishWishKey = '';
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
    // Stage 12 `[S12A-19]`: Rotating into short Landscape (`915x412`, `vh <= 540`) during Hero-drawing
    // Old Maid Final-2 retires the 206px-crushed `rival_vs_felt` split cleanly into full-head `iso_actor_0deg`
    // (`preserveFeltContext: true`) so Camille's head AND both clickable blind cards stay 100% intact!
    if (
      snap.orientation === 'landscape' &&
      snap.viewportHeight > 0 &&
      snap.viewportHeight <= 540 &&
      this.activeSplitScreen?.active &&
      this.activeSplitScreen.reason === 'old_maid_final_two' &&
      this.activeSplitScreen.mode === 'rival_vs_felt'
    ) {
      this.activeSplitScreen = null;
      this.splitScreenProtectedHoldUntilMs = 0;
      const steadyFinalIso: BroadcastDirectorShotRequest = {
        preset: 'iso_actor_0deg',
        focusSeatOrId: 'north',
        preserveFeltContext: true,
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
        cutawayKind: 'iso_actor_0deg',
        directorOwned: true,
        focusSeatOrId: 'north',
        leanDeg: 0,
        activeUntilMs: 0,
        shotRequest: steadyFinalIso,
      };
    }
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
    const rawBadgeClean = String(opts.badge ?? '').replace(/^♥\s*HEARTS\s+BROKEN!?$/i, '♥ BROKEN!');
    const badge = clampChyronBadge(rawBadgeClean, CHYRON_MAX_BADGE_CHARS);
    const detail = clampChyronDetail(opts.detail, CHYRON_MAX_DETAIL_CHARS);
    const resolvedGameId = opts.gameId ?? this.gameBug?.gameId;
    const isHeartsBrokenChyron =
      resolvedGameId === 'hearts' &&
      /hearts?\s+broken|♥\s*broken|breaks?\s+hearts/i.test(`${opts.badge ?? ''} ${opts.detail ?? ''}`);
    // Critic #8 [P1]: Cap `HEARTS BROKEN!` chyron strictly <= 1,350ms (bypassing broadcast pace inflation)
    // so it NEVER lingers into the next trick or crowds the player's turn prompt!
    const rawScaledDur = Math.round(
      clamp(opts.durationMs ?? (priority === 'P0' ? 2600 : 1900), 900, 4200) *
        PACE_PRESET_MULTIPLIERS[this.prefs.pacePreset],
    );
    const dur = isHeartsBrokenChyron ? Math.min(1300, rawScaledDur) : rawScaledDur;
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
    const sanitizedBug = bug
      ? {
          ...bug,
          ...(bug.primaryText
            ? {
                primaryText: bug.primaryText
                  .replace(/\bGRN\b/g, 'GIN RUMMY')
                  .replace(/\bGIN\s+TV\b/gi, 'GIN RUMMY')
                  .replace(/\bV21\b/g, 'BLACKJACK')
                  .replace(/\bVIP\s*21\b/gi, 'BLACKJACK')
                  .replace(/\b(?:HRTS|HTV)\b/g, 'HEARTS')
                  .replace(/\b(?:C8TV|C8\s+LIVE)\b/gi, 'CRAZY EIGHTS')
                  .replace(/\bGFTV\b/g, 'GO FISH'),
              }
            : {}),
        }
      : null;
    if (
      sanitizedBug?.gameId === 'blackjack' &&
      typeof sanitizedBug.blackjackHandNumber === 'number' &&
      sanitizedBug.blackjackHandNumber > 0 &&
      sanitizedBug.blackjackHandNumber !== this.lastBlackjackHandNumber
    ) {
      if (this.lastBlackjackHandNumber > 0) {
        this.clearPreviousHandOutcomeState();
      }
      this.lastBlackjackHandNumber = sanitizedBug.blackjackHandNumber;
    }
    this.gameBug = sanitizedBug;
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

  public triggerHeartsBrokenPulse(nowMs: number, durationMs = 1150): number {
    this.heartsBrokenPulseSeq += 1;
    this.heartsBrokenPulseUntilMs = nowMs + Math.max(500, durationMs);
    return this.heartsBrokenPulseSeq;
  }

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

  public setHeroParticipationState(state: BroadcastHeroParticipationState): void {
    this.heroParticipationState = state;
  }

  private makeRejectedCameraDecision(
    reason: BroadcastCameraDecision['reason'],
    cooldownRemainingMs = 0,
    shotRequest: BroadcastDirectorShotRequest | null = this.camera.shotRequest,
  ): BroadcastCameraDecision {
    return {
      accepted: false,
      reason,
      tier: this.camera.tier,
      cutawayKind: this.camera.cutawayKind,
      directorOwned: this.camera.directorOwned,
      shotRequest,
      leanDeg: this.camera.leanDeg,
      cooldownRemainingMs,
    };
  }

  private makeAcceptedCameraDecision(
    tier: CameraTier,
    cutawayKind: BroadcastCutawayKind | null,
    shotRequest: BroadcastDirectorShotRequest | null,
    directorOwned = true,
    reason: BroadcastCameraDecision['reason'] = 'applied',
    leanDeg = 0,
  ): BroadcastCameraDecision {
    return { accepted: true, reason, tier, cutawayKind, directorOwned, shotRequest, leanDeg, cooldownRemainingMs: 0 };
  }

  private makeTvShot(
    preset: DirectorShotPreset,
    overrides?: Partial<BroadcastDirectorShotRequest>,
  ): BroadcastDirectorShotRequest {
    const tc = this.tableCam.getSnapshot();
    const isDesktopNow = tc.viewportWidth >= 960 && tc.viewportHeight >= 600;
    const isCompactLandscapeNow = tc.orientation === 'landscape' && tc.viewportHeight < 540;
    const autoTightOverheadFov =
      preset === 'overhead_felt_action' && overrides?.fov === undefined
        ? isCompactLandscapeNow
          ? 33
          : isDesktopNow
            ? 35
            : undefined
        : undefined;
    const clutchSpot01 = this.getActiveClutchSpotlightLevel();
    return {
      preset,
      yawOffsetRad: 0,
      cameraLanguage: 'tv_control_room_cut',
      shallowDofBokeh: false,
      bokehStrength01: 0,
      blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
      holdMs: 0,
      ...(autoTightOverheadFov !== undefined ? { fov: autoTightOverheadFov } : {}),
      ...(clutchSpot01 > 0 ? { spotlightDim01: clutchSpot01 } : {}),
      ...overrides,
    };
  }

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
    if (
      !this.showdown?.active &&
      this.isRockSteadyMultiHoldem(req.gameId ?? this.lastKnownGameId) &&
      this.dualMonitors?.active
    ) {
      return this.makeAcceptedCameraDecision(
        this.camera.tier,
        this.camera.cutawayKind,
        this.camera.shotRequest ? { ...this.camera.shotRequest } : null,
        this.camera.directorOwned,
        'calm_hold_preserved',
        0,
      );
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
    this.camera = { ...this.camera, tier: 1, cutawayKind: 'chip_rail_macro', directorOwned: true, focusSeatOrId: req.focusSeatOrId ?? null, leanDeg: 0, activeUntilMs: nowMs > 0 ? nowMs + holdMs : 0, shotRequest: shotRequest };
    this.budgetDistinctEightCams.add('cam_5_table_rail_pot');
    this.accumulateCameraBudget(nowMs);
    this.audioBridge?.setCameraPerspectiveMix?.('overhead_felt', { transitionMs: 70 });
    return this.makeAcceptedCameraDecision(1, 'chip_rail_macro', shotRequest);
  }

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
    if (
      !this.showdown?.active &&
      !req.holdIndefinitely &&
      (req.gameId === 'old_maid' || req.gameId === 'blackjack' || req.gameId === 'gin_rummy') &&
      (this.camera.cutawayKind === 'iso_actor_0deg' ||
        (this.camera.cutawayKind === 'overhead_felt_action' && Boolean(this.dualMonitors?.active)))
    ) {
      return this.makeAcceptedCameraDecision(this.camera.tier, this.camera.cutawayKind, this.camera.shotRequest ? { ...this.camera.shotRequest } : null, this.camera.directorOwned, 'calm_hold_preserved', 0);
    }
    if (
      this.activeViewMode === 'tv_broadcast' &&
      (req.gameId === 'blackjack' || req.gameId === 'gin_rummy' || req.gameId === 'old_maid' || req.gameId === 'classic_war')
    ) {
      if (this.isRockSteadyMultiBlackjack(req.gameId) || this.isRockSteadyMultiOldMaid(req.gameId)) {
        const steadyMulti =
          this.camera.cutawayKind === 'overhead_felt_action' && this.camera.shotRequest
            ? { ...this.camera.shotRequest }
            : this.makeTvShot('overhead_felt_action', { steepTableOnlyOverhead: true });
        return this.makeAcceptedCameraDecision(1, 'overhead_felt_action', steadyMulti, true, 'calm_hold_preserved', 0);
      }
      const steadySolo: BroadcastDirectorShotRequest = {
        preset: 'iso_actor_0deg',
        focusSeatOrId: 'north',
        preserveFeltContext: true,
        yawOffsetRad: 0,
        cameraLanguage: 'tv_control_room_cut',
        shallowDofBokeh: false,
        bokehStrength01: 0,
        blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
        holdMs: 0,
      };
      this.camera = { ...this.camera, tier: 1, cutawayKind: 'iso_actor_0deg', directorOwned: true, focusSeatOrId: 'north', leanDeg: 0, activeUntilMs: 0, shotRequest: steadySolo };
      return this.makeAcceptedCameraDecision(1, 'iso_actor_0deg', steadySolo, true, 'calm_hold_preserved', 0);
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
    if (
      !this.showdown?.active &&
      req.gameId &&
      (req.gameId === 'gin_rummy' || req.gameId === 'go_fish' || req.gameId === 'crazy_eights' || req.gameId === 'old_maid')
    ) {
      this.activateCornerLoupesLaydown({ gameId: req.gameId, headline: req.headline ?? null }, nowMs);
    }
    this.triggerSilentTransition(req.transition ?? 'straight_cut', 'emerald', nowMs);
    this.camera = { ...this.camera, tier: 2, cutawayKind: 'card_laydown_overhead', directorOwned: true, focusSeatOrId: null, leanDeg: 0, activeUntilMs: req.holdIndefinitely || nowMs <= 0 ? 0 : nowMs + holdMs, shotRequest: shotRequest };
    this.budgetDistinctEightCams.add('cam_6_macro_card_reveal');
    this.accumulateCameraBudget(nowMs);
    this.audioBridge?.setCameraPerspectiveMix?.('overhead_felt', { transitionMs: 60 });
    return this.makeAcceptedCameraDecision(2, 'card_laydown_overhead', shotRequest);
  }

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
        // Critic C8 #4 [P0]: Suppress random false `🔥 TILT` on calm 0-pt Crazy Eights seats holding >= 3 cards!
        ...(entry.temperament &&
        entry.temperament !== 'calm' &&
        !(
          req.gameId === 'crazy_eights' &&
          entry.temperament === 'tilted' &&
          (entry.score ?? 0) === 0 &&
          (entry.handCount ?? 9) >= 3 &&
          (entry.heartRateBpm ?? 0) < 96
        )
          ? { temperament: entry.temperament }
          : {}),
        ...(entry.temperamentLabel &&
        !(
          req.gameId === 'crazy_eights' &&
          entry.temperament === 'tilted' &&
          (entry.score ?? 0) === 0 &&
          (entry.handCount ?? 9) >= 3 &&
          (entry.heartRateBpm ?? 0) < 96
        )
          ? { temperamentLabel: entry.temperamentLabel }
          : {}),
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

  public activateRedZoneMosaic(
    req: {
      gameId: GameId;
      spotlightSeatId?: string | null;
      spotlightTag?: string | null;
      bannerTag?: string | null;
    },
    nowMs = 0,
  ): BroadcastDualMonitorsState | null {
    const allowShowdownStudioMount = Boolean(
      this.showdown?.active &&
        (req.gameId === 'poker_holdem' ||
          req.gameId === 'blackjack' ||
          req.gameId === 'hearts' ||
          req.gameId === 'crazy_eights' ||
          req.gameId === 'go_fish'),
    );
    if (
      this.prefs.cameraIntensity === 'steady' ||
      this.activeViewMode !== 'tv_broadcast' ||
      (this.showdown?.active && !allowShowdownStudioMount) ||
      this.activeSplitScreen?.active
    ) {
      return null;
    }
    if (req.gameId === 'go_fish') {
      return this.activateStudioMonitorsForMatch({ gameId: 'go_fish', emitLowerThird: false }, nowMs);
    }
    if (req.gameId === 'poker_holdem') {
      return this.activateStudioMonitorsForMatch(
        {
          gameId: 'poker_holdem',
          activeSeatId: req.spotlightSeatId ?? null,
          emitLowerThird: false,
        },
        nowMs,
      );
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
        // Critic C8 #4 [P0]: Suppress random false `🔥 TILT` on calm 0-pt Crazy Eights seats holding >= 3 cards!
        ...(entry.temperament &&
        entry.temperament !== 'calm' &&
        !(
          req.gameId === 'crazy_eights' &&
          entry.temperament === 'tilted' &&
          (entry.score ?? 0) === 0 &&
          (entry.handCount ?? 9) >= 3 &&
          (entry.heartRateBpm ?? 0) < 96
        )
          ? { temperament: entry.temperament }
          : {}),
        ...(entry.temperamentLabel &&
        !(
          req.gameId === 'crazy_eights' &&
          entry.temperament === 'tilted' &&
          (entry.score ?? 0) === 0 &&
          (entry.handCount ?? 9) >= 3 &&
          (entry.heartRateBpm ?? 0) < 96
        )
          ? { temperamentLabel: entry.temperamentLabel }
          : {}),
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
    const railHoleGame = req.gameId ?? this.lastKnownGameId;
    if (
      !this.showdown?.active &&
      this.isRockSteadyAnyMulti(railHoleGame)
    ) {
      if (!this.dualMonitors?.active) {
        this.activateStudioMonitorsForMatch(
          {
            gameId:
              railHoleGame === 'go_fish'
                ? 'go_fish'
                : railHoleGame === 'blackjack'
                  ? 'blackjack'
                  : 'poker_holdem',
            activeSeatId: req.focusSeatOrId ?? null,
            emitLowerThird: false,
          },
          nowMs,
        );
      }
      return this.makeAcceptedCameraDecision(
        this.camera.tier,
        this.camera.cutawayKind,
        this.camera.shotRequest ? { ...this.camera.shotRequest } : null,
        this.camera.directorOwned,
        'calm_hold_preserved',
        0,
      );
    }
    const paceMul = PACE_PRESET_MULTIPLIERS[this.prefs.pacePreset];
    const holdMs = Math.round(clamp(req.holdMs ?? 2400, 1500, 3800) * paceMul);
    const preserveRailFelt = railHoleGame === 'gin_rummy' || railHoleGame === 'blackjack';
    const focus = preserveRailFelt
      ? 'north'
      : isDistinctNonHumanRivalId(req.focusSeatOrId)
        ? req.focusSeatOrId!.trim()
        : 'north';
    // Producer Stage 9/10 Hard Law: ZERO oblique `wsop_rail_holecam` side-view in `tv_broadcast`!
    // Emit dead-on 0° `iso_actor_0deg` so 2P Hold'em / Go Fish / Gin Rummy / Blackjack stay straight-on!
    const shotRequest: BroadcastDirectorShotRequest = {
      preset: 'iso_actor_0deg',
      focusSeatOrId: focus,
      ...(preserveRailFelt ? { preserveFeltContext: true } : {}),
      yawOffsetRad: 0,
      cameraLanguage: 'tv_control_room_cut',
      shallowDofBokeh: false,
      bokehStrength01: 0,
      spotlightDim01: 0.28,
      broadcastStyle: this.activeTvStyle,
      blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
      holdMs,
    };
    this.activeSplitScreen = null;
    this.dualMonitors = null;
    this.pipFeed = null;
    this.triggerSilentTransition(req.transition ?? 'shutter_blink', 'crimson', nowMs);
    this.camera = { ...this.camera, tier: 2, cutawayKind: 'iso_actor_0deg', directorOwned: true, focusSeatOrId: focus, leanDeg: 0, activeUntilMs: nowMs > 0 ? nowMs + holdMs : 0, shotRequest: shotRequest };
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
    this.recordContinuityCut('iso_actor_0deg', TV_PROGRAM_BUS_HARD_CUT_MS, nowMs);
    this.budgetDistinctEightCams.add('cam_1_iso_0deg');
    this.accumulateCameraBudget(nowMs);
    this.audioBridge?.setCameraPerspectiveMix?.('iso_0deg', { seatOrId: focus, transitionMs: 60 });
    return this.makeAcceptedCameraDecision(2, 'iso_actor_0deg', shotRequest);
  }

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
    // Stage 12 `[S12-WAR-02]`: Keep Classic War 100% rock-steady on straight-on 0° `iso_actor_0deg (preserveFeltContext: true)`
    // even during `I-DECLARE-WAR!` 4th-card reveals (zero 2.5× zoom/crane flip, zero duplicate rival PiP!).
    const holdIndef = Boolean(req.awaitingSpoilsCollect);
    const holdMs = holdIndef ? 0 : Math.round(clamp(req.holdMs ?? 2600, 1600, 4200));
    const shotRequest: BroadcastDirectorShotRequest = {
      preset: 'iso_actor_0deg',
      focusSeatOrId: 'north',
      preserveFeltContext: true,
      yawOffsetRad: 0,
      cameraLanguage: 'tv_control_room_cut',
      shallowDofBokeh: false,
      bokehStrength01: 0,
      broadcastStyle: this.activeTvStyle,
      blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
      holdMs,
    };
    this.activeSplitScreen = null;
    this.dualMonitors = null;
    this.pipFeed = null;
    this.camera = { ...this.camera, tier: 1, cutawayKind: 'iso_actor_0deg', directorOwned: true, focusSeatOrId: 'north', leanDeg: 0, activeUntilMs: 0, shotRequest: shotRequest };
    this.budgetDistinctEightCams.add('cam_1_iso_0deg');
    this.accumulateCameraBudget(nowMs);
    this.audioBridge?.setCameraPerspectiveMix?.('iso_0deg', { seatOrId: 'north', transitionMs: 60 });
    return this.makeAcceptedCameraDecision(1, 'iso_actor_0deg', shotRequest);
  }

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
      this.isRockSteadyAnyMulti(gameId) ||
      (this.lastKnownActiveRivalCount >= 2 &&
        gameId !== 'blackjack' &&
        gameId !== 'gin_rummy' &&
        gameId !== 'classic_war');
    const resolvedPreset: DirectorShotPreset = useMultiMonitorWall
      ? 'overhead_felt_action'
      : 'iso_actor_0deg';
    const resolvedKind: BroadcastCutawayKind = useMultiMonitorWall
      ? 'overhead_felt_action'
      : 'iso_actor_0deg';
    const needsEstablisherFeltCtx =
      gameId === 'gin_rummy' || gameId === 'blackjack' || gameId === 'crazy_eights';
    const shotRequest: BroadcastDirectorShotRequest = {
      preset: resolvedPreset,
      ...(useMultiMonitorWall
        ? { steepTableOnlyOverhead: true }
        : { focusSeatOrId: 'north', ...(needsEstablisherFeltCtx ? { preserveFeltContext: true } : {}) }),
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
    this.camera = { ...this.camera, tier: 1, cutawayKind: resolvedKind, directorOwned: true, focusSeatOrId: useMultiMonitorWall ? null : 'north', leanDeg: 0, activeUntilMs: nowMs > 0 ? nowMs + holdMs : 0, shotRequest: shotRequest };
    this.accumulateCameraBudget(nowMs);
    this.audioBridge?.setCameraPerspectiveMix?.(
      useMultiMonitorWall ? 'overhead_felt' : 'iso_0deg',
      { seatOrId: useMultiMonitorWall ? null : 'north', transitionMs: 80 },
    );
    return this.makeAcceptedCameraDecision(1, resolvedKind, shotRequest);
  }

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
    this.activeSplitScreen = null;
    this.dualMonitors = null;
    if (this.pipFeed?.active && this.pipFeed.seatId.trim().toLowerCase() === seat.toLowerCase()) {
      this.pipFeed = null;
    }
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
    this.camera = { ...this.camera, tier: 1, cutawayKind: 'calm_tell_closeup', directorOwned: true, focusSeatOrId: seat, leanDeg: 0, activeUntilMs: nowMs > 0 ? nowMs + holdMs : 0, shotRequest: shotRequest };
    this.budgetDistinctEightCams.add('cam_1_iso_0deg');
    this.accumulateCameraBudget(nowMs);
    this.audioBridge?.setCameraPerspectiveMix?.('iso_0deg', { seatOrId: seat, transitionMs: 70 });
    return this.makeAcceptedCameraDecision(1, 'calm_tell_closeup', shotRequest);
  }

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
      this.clearPreviousHandOutcomeState();
      this.lastPokerBoardCount = 0;
      this.lastPokerStreetKey = 'preflop';
      if (this.heroParticipationState === 'showdown') {
        this.heroParticipationState = 'active';
      }
      return;
    }
    const isFreshShowdownOpen = Boolean(state.active && !this.showdown?.active);
    const prevDualFeedsForShowdown = this.dualMonitors?.feeds ? [...this.dualMonitors.feeds] : [];
    if (state.active) {
      this.heroParticipationState = 'showdown';
      this.pipFeed = null;
      this.dualMonitors = null;
      this.activeActionStatement = null;
      this.audioBridge?.setTensionHeartbeatBpm?.(null);
      this.activeSplitScreen = null;
      this.splitScreenProtectedHoldUntilMs = 0;
      const prevOldMaidStreetActionBySeat: Record<string, BroadcastMonitorStreetActionKind> = {};
      if (state.gameId === 'old_maid') {
        for (const sk of Object.keys(this.streetActionBySeat)) {
          const skKind = this.streetActionBySeat[sk]?.kind;
          if (skKind && skKind.startsWith('om_')) {
            prevOldMaidStreetActionBySeat[sk] = skKind;
            delete this.streetActionBySeat[sk];
          }
        }
      }
      if (state.gameId === 'hearts' || state.gameId === 'crazy_eights') {
        for (const sk of Object.keys(this.streetActionBySeat)) {
          const skKind = this.streetActionBySeat[sk]?.kind;
          if (
            skKind === 'hearts_lead' ||
            skKind === 'hearts_trick_win' ||
            skKind === 'hearts_broken' ||
            skKind === 'hearts_qspade' ||
            skKind === 'hearts_moon_watch' ||
            skKind === 'hearts_moon' ||
            skKind === 'c8_one_card' ||
            skKind === 'c8_wild' ||
            skKind === 'c8_draw' ||
            skKind === 'c8_skip' ||
            skKind === 'c8_reverse'
          ) {
            delete this.streetActionBySeat[sk];
          }
        }
      }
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
      const sdTableSnap = this.tableCam.getSnapshot();
      const isShortCompactLandscapeShowdown =
        sdTableSnap.orientation === 'landscape' &&
        sdTableSnap.viewportHeight > 0 &&
        sdTableSnap.viewportHeight <= 540;
      const allowLandscapeShowdownMonitors =
        state.gameId === 'poker_holdem' ||
        state.gameId === 'blackjack' ||
        state.gameId === 'hearts' ||
        state.gameId === 'crazy_eights' ||
        state.gameId === 'old_maid' ||
        state.gameId === 'go_fish';
      // Stage 11 R2 `[S11R2-H-07]`: Keep multi-rival Studio Monitors LIVE even when `[⚡ X-RAY]` opens
      // so Hearts / Crazy Eights / Hold'em / Blackjack never drop into 40% bare carpet!
      if (
        this.activeViewMode === 'tv_broadcast' &&
        (!isShortCompactLandscapeShowdown || allowLandscapeShowdownMonitors)
      ) {
        const showdownGameId = state.gameId ?? this.lastKnownGameId;
        const isStage10SoloZeroDegShowdown =
          showdownGameId === 'gin_rummy' ||
          showdownGameId === 'classic_war' ||
          this.isRockSteadySoloOldMaid(showdownGameId) ||
          (showdownGameId === 'blackjack' && !this.isRockSteadyMultiBlackjack('blackjack'));
        if (isStage10SoloZeroDegShowdown) {
          this.pipFeed = null;
          this.dualMonitors = null;
          const soloZeroSdShot: BroadcastDirectorShotRequest = {
            preset: 'iso_actor_0deg',
            focusSeatOrId: 'north',
            preserveFeltContext: true,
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
            cutawayKind: 'iso_actor_0deg',
            directorOwned: true,
            focusSeatOrId: 'north',
            leanDeg: 0,
            activeUntilMs: 0,
            shotRequest: soloZeroSdShot,
          };
        } else if (showdownGameId) {
          const revealedBySeat = new Map<string, { seatId?: string; seatName?: string; isWinner?: boolean; mucked?: boolean; cards?: readonly string[]; handRankLabel?: string }>();
          for (const rh of state.revealedHands ?? []) {
            const k = String(rh.seatId ?? '').trim().toLowerCase();
            const n = String(rh.seatName ?? '').trim().toLowerCase();
            if (k) revealedBySeat.set(k, rh);
            if (n) revealedBySeat.set(n, rh);
          }
          const seatPool = new Map<string, { seatId: string; mascotId: MascotId; name: string; isFolded: boolean; secondaryStatLabel?: string }>();
          for (const [rawK, entry] of Object.entries(this.lastSeatTelemetryById)) {
            const k = rawK.trim().toLowerCase();
            if (!k || k === 'dealer' || !isDistinctNonHumanRivalId(k) || !entry?.mascotId) continue;
            seatPool.set(k, {
              seatId: k,
              mascotId: entry.mascotId,
              name: entry.name || resolveMascotDisplayName(entry.mascotId) || k.toUpperCase(),
              isFolded: Boolean(entry.isFolded),
              secondaryStatLabel: entry.secondaryStatLabel ?? undefined,
            });
          }
          for (const pf of prevDualFeedsForShowdown) {
            const k = String(pf.seatId ?? '').trim().toLowerCase();
            if (!k || k === 'dealer' || !isDistinctNonHumanRivalId(k) || !pf.mascotId || seatPool.has(k)) continue;
            seatPool.set(k, {
              seatId: k,
              mascotId: pf.mascotId,
              name: pf.name || resolveMascotDisplayName(pf.mascotId) || k.toUpperCase(),
              isFolded: Boolean(pf.isFolded),
            });
          }
          const winnerKey = String(state.winnerSeatId ?? '').trim().toLowerCase();
          const summaryAndWinnerText = `${state.winnerLabel ?? ''} ${state.scoreSummary ?? ''}`;
          // Stage 9/11 [BUG-S9A-04 + S11A-05 + S11A-09]: Preserve all 3/4/5 seats on multi-rival
          // Hold'em, Blackjack, Hearts, Crazy Eights, & Go Fish Showdowns across Portrait & Landscape!
          const maxSdFeeds =
            showdownGameId === 'poker_holdem' ||
            showdownGameId === 'blackjack' ||
            showdownGameId === 'hearts' ||
            showdownGameId === 'crazy_eights' ||
            showdownGameId === 'old_maid' ||
            showdownGameId === 'go_fish'
              ? seatPool.size >= 5
                ? 5
                : seatPool.size === 4
                  ? 4
                  : seatPool.size === 3
                    ? 3
                    : 2
              : 2;
          const standingWinnersCount = Array.isArray(state.standings)
            ? state.standings.filter((st) => Boolean(st?.isWinner)).length
            : 0;
          const rankedCandidates = [...seatPool.values()].map((entry) => {
            const nameLow = entry.name.trim().toLowerCase();
            const mascotNameLow = (resolveMascotDisplayName(entry.mascotId) ?? '').trim().toLowerCase();
            const rev =
              revealedBySeat.get(entry.seatId) ??
              revealedBySeat.get(nameLow) ??
              (mascotNameLow ? revealedBySeat.get(mascotNameLow) : undefined);
            const nameRegex = new RegExp(`\\b${entry.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
            const mascotRegex = mascotNameLow
              ? new RegExp(`\\b${mascotNameLow.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i')
              : null;
            const standingForCand = Array.isArray(state.standings)
              ? state.standings.find(
                  (st) =>
                    st &&
                    (String(st.name ?? '').trim().toLowerCase() === nameLow ||
                      (mascotNameLow && String(st.name ?? '').trim().toLowerCase() === mascotNameLow)),
                )
              : undefined;
            // `[CRITIC-ALPHA-P1-01]`: Honor `standingForCand?.isWinner` so tied `0-pt` co-winners in Hearts
            // (`★ Glimmer` AND `★ Beau`) BOTH get gold `TIED` / `WINNER` — NEVER `DEFEATED`!
            const isSeatWinner = Boolean(
              rev?.isWinner ||
                standingForCand?.isWinner ||
                (winnerKey &&
                  (winnerKey === entry.seatId ||
                    winnerKey === nameLow ||
                    winnerKey === String(entry.mascotId).toLowerCase())) ||
                (state.winnerLabel &&
                  (nameRegex.test(state.winnerLabel) || Boolean(mascotRegex?.test(state.winnerLabel)))),
            );
            const hasRevealedLiveHand = Boolean(
              rev && !rev.mucked && Array.isArray(rev.cards) && rev.cards.length > 0,
            );
            const namedAsRunnerUp = Boolean(!isSeatWinner && nameRegex.test(summaryAndWinnerText));
            const isSeatFolded = Boolean(!isSeatWinner && !hasRevealedLiveHand && !namedAsRunnerUp && (entry.isFolded || rev?.mucked));
            const tier = isSeatWinner
              ? 0
              : hasRevealedLiveHand || namedAsRunnerUp
                ? 1
                : !isSeatFolded
                  ? 2
                  : 3;
            const canonIdx = CANONICAL_STUDIO_SEAT_ORDER.indexOf(entry.seatId);
            return {
              entry,
              rev,
              isSeatWinner,
              isSeatFolded,
              tier,
              canonIdx: canonIdx >= 0 ? canonIdx : 99,
            };
          });
          rankedCandidates.sort((a, b) => a.tier - b.tier || a.canonIdx - b.canonIdx);
          const seenM = new Set<string>();
          const reactionFeeds: BroadcastDualMonitorFeedItem[] = [];
          for (const cand of rankedCandidates) {
            if (reactionFeeds.length >= maxSdFeeds) break;
            if (seenM.has(cand.entry.mascotId)) continue;
            seenM.add(cand.entry.mascotId);
            const { entry, rev, isSeatWinner, isSeatFolded } = cand;
            const holdingCards =
              rev && !rev.mucked && Array.isArray(rev.cards) && rev.cards.length > 0
                ? rev.cards.slice(0, 2).join(' ')
                : '';
            const rawCleanRank = String(rev?.handRankLabel ?? '')
              .replace(/\s*\([^)]*\)/g, '')
              .trim();
            const cleanRankLabel =
              maxSdFeeds >= 3
                ? rawCleanRank
                    .replace(/^Pair\s+of\s+/i, '')
                    .replace(/^Three\s+of\s+a\s+Kind$/i, 'Trips')
                    .replace(/^Four\s+of\s+a\s+Kind$/i, 'Quads')
                : rawCleanRank;
            const extraSub = String(entry.secondaryStatLabel ?? '').trim();
            const candNameLow = entry.name.trim().toLowerCase();
            const candMascotLow = (resolveMascotDisplayName(entry.mascotId) ?? '').trim().toLowerCase();
            const standingForSeat = Array.isArray(state.standings)
              ? state.standings.find(
                  (st) =>
                    st &&
                    (String(st.name ?? '').trim().toLowerCase() === candNameLow ||
                      (candMascotLow && String(st.name ?? '').trim().toLowerCase() === candMascotLow)),
                )
              : undefined;
            const rawStandingDelta = standingForSeat?.deltaText ? String(standingForSeat.deltaText).trim() : '';
            const cleanStandingDelta =
              showdownGameId === 'crazy_eights'
                ? ''
                : rawStandingDelta;
            // Auditor `[S11R2-A-03]`: On Crazy Eights Showdown monitors, print cumulative score ONCE (`54 pts`, `0 pts`)
            // — NEVER double/triple-print `0 pts · 0 hands · 0` or `+54 pts · 1 hand · 54`!
            const standingBadgeText =
              standingForSeat && showdownGameId === 'crazy_eights'
                ? typeof standingForSeat.score === 'number' && Number.isFinite(standingForSeat.score)
                  ? `${Math.round(standingForSeat.score)} pts`
                  : ''
                : standingForSeat && showdownGameId === 'hearts'
                  ? [
                      cleanStandingDelta,
                      typeof standingForSeat.score === 'number' && Number.isFinite(standingForSeat.score)
                        ? `${Math.round(standingForSeat.score)} pts`
                        : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')
                  : '';
            const statusStat = isSeatWinner
              ? standingBadgeText ||
                (holdingCards
                  ? cleanRankLabel
                    ? `${holdingCards} · ${cleanRankLabel}`
                    : `HOLDING ${holdingCards}`
                  : cleanRankLabel || '')
              : isSeatFolded
                ? extraSub && /out\s+on/i.test(extraSub)
                  ? extraSub
                  : ''
                : standingBadgeText ||
                  (holdingCards
                    ? cleanRankLabel
                      ? `${holdingCards} · ${cleanRankLabel}`
                      : `HOLDING ${holdingCards}`
                    : extraSub);
            // Stage 12 `[CRITIC-S12-P0-04 / step_69_shot_1]`: In 3P/4P Old Maid Showdown, EVERY safe rival
            // escaped (`SAFE ✓` emerald, `isSelected: true`) and ONLY the seat stuck with the Old Maid is stamped
            // `'OLD MAID!'` — NEVER stamp a `SAFE!` rival `'DEFEATED'` or show both badges simultaneously!
            const isOldMaidShowdown = showdownGameId === 'old_maid';
            const seatTelemetryForOm = this.lastSeatTelemetryById[entry.seatId];
            const prevOmKind = prevOldMaidStreetActionBySeat[entry.seatId];
            const isOldMaidLoserSeat = Boolean(
              isOldMaidShowdown &&
                (this.lastOldMaidLoserSeatId === entry.seatId ||
                  prevOmKind === 'om_old_maid' ||
                  Boolean(
                    standingForSeat &&
                      standingForSeat.isWinner === false &&
                      /old\s*maid|caught|stuck|q♠/i.test(
                        `${standingForSeat.deltaText ?? ''} ${state.winnerLabel ?? ''}`,
                      ) &&
                      !this.lastOldMaidSafeSeatIds.has(entry.seatId) &&
                      prevOmKind !== 'om_safe' &&
                      seatTelemetryForOm?.handCount !== 0,
                  )),
            );
            const isOldMaidSafeSeat = Boolean(
              isOldMaidShowdown &&
                !isOldMaidLoserSeat &&
                (this.lastOldMaidSafeSeatIds.has(entry.seatId) ||
                  prevOmKind === 'om_safe' ||
                  Boolean(standingForSeat?.isWinner) ||
                  seatTelemetryForOm?.handCount === 0 ||
                  /\bsafe\b/i.test(`${extraSub} ${standingForSeat?.deltaText ?? ''}`) ||
                  (state.winnerLabel &&
                    /\byou\b.*(?:old\s*maid|stuck|caught)/i.test(state.winnerLabel))),
            );
            const cleanOldMaidStat = isOldMaidShowdown
              ? statusStat
                  .replace(/\bsafe\s*[✓!]*\s*·?\s*/gi, '')
                  .replace(/\bold\s*maid!?\s*·?\s*/gi, '')
                  .trim()
              : statusStat;
            const isGenuineTiedPot =
              showdownGameId === 'poker_holdem'
                ? standingWinnersCount > 1 &&
                  /\b(?:split|tie|tied|chop)\b/i.test(`${state.winnerLabel ?? ''} ${summaryAndWinnerText}`)
                : standingWinnersCount > 1;
            const resolvedSubtitle = isOldMaidShowdown
              ? isOldMaidLoserSeat
                ? 'OLD MAID!'
                : isOldMaidSafeSeat
                  ? 'SAFE ✓'
                  : isSeatWinner
                    ? 'SAFE ✓'
                    : 'OLD MAID!'
              : isSeatWinner
                ? isGenuineTiedPot
                  ? 'TIED'
                  : 'WINNER'
                : isSeatFolded
                  ? 'FOLDED'
                  : 'DEFEATED';
            const resolvedSelected = isOldMaidShowdown ? isOldMaidSafeSeat || (!isOldMaidLoserSeat && isSeatWinner) : isSeatWinner;
            reactionFeeds.push({
              seatId: entry.seatId,
              mascotId: entry.mascotId,
              name: entry.name,
              subtitle: resolvedSubtitle,
              statLine: fitBroadcastText(cleanOldMaidStat, 22),
              askButtonLabel: entry.name,
              isTargetable: false,
              isSelected: resolvedSelected,
              isFolded: !isOldMaidShowdown && isSeatFolded && !isSeatWinner,
            });
          }
          if (reactionFeeds.length >= 2) {
            // Stage 9 Auditor Catch (`pk4p_showdown_reveal_t0ms.png`): Preserve canonical left-to-right seat order
            // AFTER picking finalists so Winner NEVER teleports to far-left away from their own tabled cards!
            const canonOrderIdx = (sid: string): number => {
              const i = CANONICAL_STUDIO_SEAT_ORDER.indexOf(sid.trim().toLowerCase());
              return i >= 0 ? i : 99;
            };
            reactionFeeds.sort((a, b) => canonOrderIdx(a.seatId) - canonOrderIdx(b.seatId));
            this.dualMonitors = {
              active: true,
              gameId: showdownGameId,
              mode: 'showdown_reaction',
              promptTitle: 'SHOWDOWN REACTIONS',
              networkLabel: this.activeTvChannel?.code ?? 'LIVE',
              feeds: reactionFeeds,
            };
            const sdOverheadShot: BroadcastDirectorShotRequest = this.makeTvShot('overhead_felt_action', { steepTableOnlyOverhead: true });
            this.camera = { ...this.camera, tier: 1, cutawayKind: 'overhead_felt_action', directorOwned: true, focusSeatOrId: null, leanDeg: 0, activeUntilMs: 0, shotRequest: sdOverheadShot };
          } else if (reactionFeeds.length === 1) {
            const solo = reactionFeeds[0];
            if (
              showdownGameId === 'poker_holdem' ||
              showdownGameId === 'blackjack' ||
              showdownGameId === 'crazy_eights'
            ) {
              // Stage 9/10: 2P Hold'em, 2P Gin Rummy & 1P Solo Blackjack Showdowns MUST keep full-head 0° iso_actor_0deg
              // with `preserveFeltContext: true` so full rival portrait AND laid melds/cards stay 100% visible!
              this.pipFeed = null;
              const sdSoloIsoShot: BroadcastDirectorShotRequest = {
                preset: 'iso_actor_0deg',
                focusSeatOrId: solo.seatId || 'north',
                preserveFeltContext: true,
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
                cutawayKind: 'iso_actor_0deg',
                directorOwned: true,
                focusSeatOrId: solo.seatId || 'north',
                leanDeg: 0,
                activeUntilMs: 0,
                shotRequest: sdSoloIsoShot,
              };
            } else {
              this.pipFeed = {
                active: true,
                seatId: solo.seatId,
                mascotId: solo.mascotId,
                name: solo.name,
                statusLabel: solo.subtitle || 'SHOWDOWN',
                mainSeatId: 'felt_overhead',
                mainMascotId: null,
                heartRateBpm: null,
                framingMode: 'front_0deg_headshot',
                showdownReaction: true,
              };
              const sdSoloShot: BroadcastDirectorShotRequest = this.makeTvShot('overhead_felt_action', { steepTableOnlyOverhead: true });
              this.camera = { ...this.camera, tier: 1, cutawayKind: 'overhead_felt_action', directorOwned: true, focusSeatOrId: null, leanDeg: 0, activeUntilMs: 0, shotRequest: sdSoloShot };
            }
          }
        }
      }
      if (this.camera.cutawayKind === 'split_screen_duel' || this.camera.shotRequest?.preset === 'split_screen_duel') {
        const isTwoPlayerPokerSd =
          (state.gameId ?? this.lastKnownGameId) === 'poker_holdem' &&
          this.lastKnownActiveRivalCount <= 1 &&
          this.countAvailableStudioMonitorRivals('poker_holdem') <= 1;
        this.camera = {
          ...this.camera,
          cutawayKind: isTwoPlayerPokerSd ? 'iso_actor_0deg' : 'overhead_felt_action',
          focusSeatOrId: isTwoPlayerPokerSd ? 'north' : null,
          shotRequest: isTwoPlayerPokerSd
            ? {
                preset: 'iso_actor_0deg',
                focusSeatOrId: 'north',
                preserveFeltContext: true,
                yawOffsetRad: 0,
                cameraLanguage: 'tv_control_room_cut',
                shallowDofBokeh: false,
                bokehStrength01: 0,
                blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
                holdMs: 0,
              }
            : {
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
      const isHeroOrMatchEndShowdown = Boolean(
        state.isMatchOver ||
          /\b(you\s+win|match\s+victory|winner:\s*you|split\s+pot|push|blackjack|win\s+the\s+table)\b/i.test(
            state.winnerLabel ?? '',
          ),
      );
      const isTwoPlayerHoldemShowdown = Boolean(
        (state.gameId === 'poker_holdem' || state.gameId === 'gin_rummy' || state.gameId === 'blackjack') &&
          (state.gameId === 'gin_rummy' ||
            (this.lastKnownActiveRivalCount <= 1 &&
              this.countAvailableStudioMonitorRivals(state.gameId) <= 1)),
      );
      if (
        (state.gameId === 'poker_holdem' || state.gameId === 'blackjack') &&
        isHeroOrMatchEndShowdown &&
        this.activeViewMode === 'tv_broadcast' &&
        this.prefs.cameraIntensity !== 'steady' &&
        !isTwoPlayerHoldemShowdown
      ) {
        this.pendingShowdownVictoryCut = null;
        const tcSd = this.tableCam.getSnapshot();
        const isPortraitSd =
          tcSd.orientation === 'portrait' || (tcSd.viewportWidth > 0 && tcSd.viewportWidth < 760);
        const showdownOverheadShot: BroadcastDirectorShotRequest = {
          preset: 'overhead_felt_action',
          focusSeatOrId: undefined,
          steepTableOnlyOverhead: true,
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
          activeUntilMs: 0,
          shotRequest: showdownOverheadShot,
        };
      } else if (
        isFreshShowdownOpen &&
        isHeroOrMatchEndShowdown &&
        this.activeViewMode === 'tv_broadcast' &&
        this.prefs.cameraIntensity !== 'steady' &&
        state.gameId !== 'classic_war' &&
        state.gameId !== 'old_maid' &&
        !isTwoPlayerHoldemShowdown
      ) {
        this.requestCardLaydownReveal(
          { gameId: state.gameId, holdIndefinitely: true, transition: 'straight_cut' },
          this.showdownBeatStartedAtMs,
        );
      } else if (
        (state.gameId === 'old_maid' || state.gameId === 'classic_war') &&
        this.isRockSteadySoloZeroDeg(state.gameId) &&
        this.activeViewMode === 'tv_broadcast' &&
        this.prefs.cameraIntensity !== 'steady'
      ) {
        // Stage 12 `[S12-OM-05/07]` & `[S12-WAR-02]`: Keep 2P Old Maid & Classic War Showdown straight-on 0° (never decapitate rival in `showdown_overhead`!)
        const soloSdShot: BroadcastDirectorShotRequest = {
          preset: 'iso_actor_0deg',
          focusSeatOrId: 'north',
          preserveFeltContext: true,
          yawOffsetRad: 0,
          cameraLanguage: 'tv_control_room_cut',
          shallowDofBokeh: false,
          bokehStrength01: 0,
          blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
          holdMs: 0,
        };
        this.dualMonitors = null;
        this.pipFeed = null;
        this.camera = { ...this.camera, tier: 1, cutawayKind: 'iso_actor_0deg', directorOwned: true, focusSeatOrId: 'north', leanDeg: 0, activeUntilMs: 0, shotRequest: soloSdShot };
      }
    }
    const safeReplaySteps = Array.isArray(state.replaySteps) ? state.replaySteps : [];
    const maxIdx = Math.max(0, safeReplaySteps.length - 1);
    const resolvedResultBeat: BroadcastResultStageBeat =
      state.resultStageBeat ??
      (this.showdownManualSkippedToStrip
        ? 'result_strip'
        : isFreshShowdownOpen
          ? 'proof_on_felt'
          : (this.showdown?.resultStageBeat ?? 'result_strip'));
    const rawExtCelebration = (
      state as BroadcastShowdownState & {
        clubSettlement?: { headline?: string | null } | null;
      }
    );
    const heroWonForCelebration = Boolean(
      state.active &&
        !(typeof state.lastHandCareerDelta === 'number' && state.lastHandCareerDelta < 0) &&
        (/^(?:you\s+(?:win|won|took|sweep|swept|claim|gin|undercut|escaped|avoided)|blackjack\s+3:2|gin!\s*you|victory|match\s+victory)/i.test(
          String(state.winnerLabel ?? '').trim(),
        ) ||
          (typeof state.lastHandCareerDelta === 'number' && state.lastHandCareerDelta > 0) ||
          Boolean(state.standings?.some((st) => /^you$/i.test(String(st?.name ?? '').trim()) && st.isWinner))),
    );
    const resolvedVictoryCelebration: VictoryCelebrationPlan | null =
      state.victoryCelebration !== undefined
        ? state.victoryCelebration
        : heroWonForCelebration && (state.gameId || this.lastKnownGameId)
          ? resolveVictoryCelebrationPlan({
              gameId: (state.gameId ?? this.lastKnownGameId)!,
              worldId: 'velvet_club',
              isMatchOver: Boolean(state.isMatchOver),
              elapsedSec: state.isMatchOver ? 240 : 45,
              netChipsWon:
                typeof state.lastHandCareerDelta === 'number' && state.lastHandCareerDelta > 0
                  ? state.lastHandCareerDelta
                  : (state.payoutChips ?? 0),
              isBossDethrone: /\b(?:boss|dethroned|crown)\b/i.test(
                `${state.bountyLabel ?? ''} ${state.winnerLabel ?? ''}`,
              ),
            })
          : null;
    if (
      isFreshShowdownOpen &&
      resolvedVictoryCelebration?.tier === 'grand_marathon_spectacle'
    ) {
      if (this.camera.shotRequest) {
        this.camera = {
          ...this.camera,
          shotRequest: {
            ...this.camera.shotRequest,
            spotlightDim01: resolvedVictoryCelebration.tableSpotlightIntensity01,
            backdropSpectacleIntensity01: resolvedVictoryCelebration.backdropSpectacleIntensity01,
          },
        };
      }
      void this.audioBridge?.playBossCrownVictory?.();
    }
    this.showdown = {
      ...state,
      ...(state.oldMaidMode !== undefined
        ? { oldMaidMode: state.oldMaidMode }
        : state.gameId === 'old_maid' && this.lastOldMaidMode
          ? { oldMaidMode: this.lastOldMaidMode }
          : {}),
      ...(resolvedVictoryCelebration ? { victoryCelebration: resolvedVictoryCelebration } : {}),
      ...(rawExtCelebration.clubSettlement?.headline && !state.clubSettlementHeadline
        ? { clubSettlementHeadline: rawExtCelebration.clubSettlement.headline }
        : {}),
      replaySteps: safeReplaySteps,
      resultStageBeat: resolvedResultBeat,
      selectedReplayIndex: Math.trunc(clamp(state.selectedReplayIndex ?? 0, 0, maxIdx)),
    };
  }

  public toggleShowdownXRay(): BroadcastShowdownState | null {
    if (!this.showdown) return null;
    const nextXRayOpen = !this.showdown.xrayOpen;
    this.showdown = {
      ...this.showdown,
      xrayOpen: nextXRayOpen,
    };
    if (
      nextXRayOpen &&
      this.activeViewMode === 'tv_broadcast' &&
      this.prefs.cameraIntensity !== 'steady' &&
      !this.isRockSteadySoloZeroDeg(this.showdown.gameId ?? this.lastKnownGameId)
    ) {
      const xrayOverheadShot: BroadcastDirectorShotRequest = this.makeTvShot('overhead_felt_action', { steepTableOnlyOverhead: true });
      this.camera = { ...this.camera, tier: 2, cutawayKind: 'overhead_felt_action', directorOwned: true, focusSeatOrId: null, leanDeg: 0, activeUntilMs: 0, shotRequest: xrayOverheadShot };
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
    if (this.activeMonitorSpeech && nowMs >= this.activeMonitorSpeech.expiresAtMs) {
      this.activeMonitorSpeech = null;
      if (this.dualMonitors?.active) {
        this.dualMonitors = {
          ...this.dualMonitors,
          feeds: this.dualMonitors.feeds.map((f) =>
            f.isSpeaking || f.speechBubbleText
              ? { ...f, isSpeaking: false, speechBubbleText: null }
              : f,
          ),
        };
      }
    }
    if (this.activeMonitorShake && nowMs >= this.activeMonitorShake.expiresAtMs) {
      this.activeMonitorShake = null;
      if (this.dualMonitors?.active) {
        this.dualMonitors = {
          ...this.dualMonitors,
          feeds: this.dualMonitors.feeds.map((f) => (f.isShaking ? { ...f, isShaking: false } : f)),
        };
      }
    }
    if (this.activeMonitorGoldFlash && nowMs >= this.activeMonitorGoldFlash.expiresAtMs) {
      this.activeMonitorGoldFlash = null;
      if (this.dualMonitors?.active) {
        this.dualMonitors = {
          ...this.dualMonitors,
          fishedWishBanner: null,
          feeds: this.dualMonitors.feeds.map((f) => (f.isGoldFlash ? { ...f, isGoldFlash: false } : f)),
        };
      }
    }
    if (this.lastGoFishAskArrow && nowMs >= this.lastGoFishAskArrow.expiresAtMs) {
      this.lastGoFishAskArrow = null;
      if (this.dualMonitors?.active && this.dualMonitors.askArrow) {
        this.dualMonitors = { ...this.dualMonitors, askArrow: null };
      }
    }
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
              this.showdown.gameId !== 'blackjack' &&
              this.showdown.gameId !== 'hearts' &&
              this.showdown.gameId !== 'crazy_eights' &&
              this.showdown.gameId !== 'gin_rummy' &&
              this.showdown.gameId !== 'go_fish'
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
        const gfReturnOverhead: BroadcastDirectorShotRequest = this.makeTvShot('overhead_felt_action', { steepTableOnlyOverhead: true });
        this.camera = { ...this.camera, tier: 1, cutawayKind: 'overhead_felt_action', directorOwned: true, focusSeatOrId: null, leanDeg: 0, activeUntilMs: 0, shotRequest: gfReturnOverhead };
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
    const railPotLowerThirdActive = activeTvLowerThirdNow?.cameraId === 'cam_5_table_rail_pot';
    const visibleChyron =
      this.chyron &&
      !activeActionStatementNow &&
      !railPotLowerThirdActive &&
      isChyronAllowedForOddsMode(this.chyron, this.prefs.oddsMode)
        ? { ...this.chyron }
        : null;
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
        return null;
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
      const isShortLandscapeNow =
        tableCam.orientation === 'landscape' &&
        tableCam.viewportHeight > 0 &&
        tableCam.viewportHeight <= 540;
      const isHoldemOrBjShowdownMonitors = Boolean(
        this.dualMonitors &&
          (this.dualMonitors.gameId === 'poker_holdem' ||
            this.dualMonitors.gameId === 'blackjack' ||
            this.dualMonitors.gameId === 'hearts' ||
            this.dualMonitors.gameId === 'crazy_eights' ||
            this.dualMonitors.gameId === 'old_maid' ||
            this.dualMonitors.gameId === 'go_fish') &&
          (this.dualMonitors.mode === 'showdown_reaction' || this.dualMonitors.mode === 'studio_strip'),
      );
      const allowShowdownDual = Boolean(
        this.showdown?.active &&
          (isHoldemOrBjShowdownMonitors ||
            (!this.showdown.xrayOpen && !isShortLandscapeNow && this.dualMonitors?.mode === 'showdown_reaction')),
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
        feeds: this.dualMonitors.feeds.slice(0, 5).map((feed, idx) => {
          const fk = feed.seatId.trim().toLowerCase();
          const liveRx =
            !feed.isFolded && this.monitorReactionBySeat[fk] && (nowMs <= 0 || nowMs < this.monitorReactionBySeat[fk].expiresAtMs)
              ? this.monitorReactionBySeat[fk]
              : null;
          return {
            ...feed,
            ...(liveRx && !feed.reactionEmotion
              ? {
                  reactionEmotion: liveRx.emotion,
                  reactionIntensity01: liveRx.intensity01,
                  ...(liveRx.label ? { reactionLabel: liveRx.label } : {}),
                }
              : {}),
            rectNorm: targetRects[idx] ?? targetRects[targetRects.length - 1],
          };
        }),
      };
    })();
    const liveStandingsTickerNow = null;

    const liveMatchupBumperNow =
      this.activeMatchupBumper &&
      this.activeMatchupBumper.active &&
      nowMs < this.activeMatchupBumper.expiresAtMs &&
      !this.showdown?.active &&
      !liveSplitScreen
        ? { ...this.activeMatchupBumper }
        : null;
    const effectivePipFeedNow = liveMatchupBumperNow
      ? null
      : livePipFeedNow
        ? (() => {
            const pk = livePipFeedNow.seatId.trim().toLowerCase();
            const pipRx = this.monitorReactionBySeat[pk];
            if (pipRx && nowMs < pipRx.expiresAtMs) {
              return {
                ...livePipFeedNow,
                reactionEmotion: pipRx.emotion,
                reactionIntensity01: pipRx.intensity01,
                ...(pipRx.label ? { reactionLabel: pipRx.label } : {}),
              };
            }
            return livePipFeedNow;
          })()
        : null;
    const liveClutchLevelNow = this.getActiveClutchSpotlightLevel(nowMs);
    const feltMaxTickerNow: BroadcastFeltMaxTickerState | null = (() => {
      if (this.activeViewMode !== 'classic_seated' || this.showdown?.active || tableCam.active) {
        return null;
      }
      const fmGameId = (this.gameBug?.gameId ?? this.lastKnownGameId ?? 'poker_holdem') as GameId;
      const seatsOut: BroadcastFeltMaxTickerSeat[] = [];
      const seenMascots = new Set<string>();
      const gfRef = fmGameId === 'go_fish' ? (this.dualMonitors ?? this.lastGoFishInteractiveMonitors) : null;
      if (gfRef && gfRef.gameId === 'go_fish' && gfRef.feeds.length > 0) {
        for (const f of gfRef.feeds) {
          if (!isDistinctNonHumanRivalId(f.seatId)) continue;
          const sk = f.seatId.trim().toLowerCase();
          if (this.isSeatEliminated(sk, fmGameId)) continue;
          const memMatch = String(f.memoryClue ?? '').match(/(?:LAST\s+(?:SOUGHT|ASKED)|ASKED)\s*:\s*([A-Z0-9]+)/i);
          const memTag = memMatch
            ? `Asked ${memMatch[1].replace(/^ACES$/i, 'A').replace(/^KINGS$/i, 'K').replace(/^QUEENS$/i, 'Q').replace(/^JACKS$/i, 'J').replace(/S$/i, 's')}`
            : null;
          const bankEntry = this.seatBankPillsBySeat[sk] ?? (f.mascotId ? this.seatBankPillsBySeat[String(f.mascotId).toLowerCase()] : undefined);
          const debtTag =
            bankEntry && typeof bankEntry.bankDebt === 'number' && bankEntry.bankDebt > 0
              ? `TAB $${Math.round(bankEntry.bankDebt).toLocaleString('en-US')}`
              : null;
          const isSel =
            this.lastSelectedFeltMaxTargetId
              ? this.lastSelectedFeltMaxTargetId.trim().toLowerCase() === sk
              : Boolean(f.isSelected);
          seatsOut.push({
            seatId: f.seatId,
            mascotId: f.mascotId,
            name: f.name,
            statText: f.statLine.replace(/\s*Cards\b/gi, 'c').replace(/\s*Books?\b/gi, 'B'),
            actionOrMemoryText: f.isThinking && f.askButtonLabel && !/^ASK\s+/i.test(f.askButtonLabel) ? f.askButtonLabel : memTag,
            bankStatusText: debtTag,
            isActiveTurn: Boolean(f.isThinking),
            isTargetable: Boolean(f.isTargetable),
            isSelectedTarget: Boolean(f.isTargetable && isSel),
          });
        }
      } else {
        const orderedKeys = Object.keys(this.lastSeatTelemetryById)
          .filter((k) => k !== 'dealer' && isDistinctNonHumanRivalId(k))
          .sort((a, b) => {
            const ia = CANONICAL_STUDIO_SEAT_ORDER.indexOf(a);
            const ib = CANONICAL_STUDIO_SEAT_ORDER.indexOf(b);
            return (ia >= 0 ? ia : 99) - (ib >= 0 ? ib : 99);
          });
        for (const sk of orderedKeys) {
          const entry = this.lastSeatTelemetryById[sk];
          if (!entry?.mascotId || seenMascots.has(entry.mascotId)) continue;
          if (this.isSeatEliminated(sk, entry.mascotId ? fmGameId : fmGameId)) continue;
          seenMascots.add(entry.mascotId);
          const streetAct = this.streetActionBySeat[sk];
          const statParts: string[] = [];
          if (fmGameId === 'poker_holdem' || fmGameId === 'blackjack') {
            if (fmGameId === 'blackjack' && (sk === 'north' || entry.secondaryStatLabel === 'DEALER')) {
              statParts.push(`DLR${entry.secondaryStatLabel && entry.secondaryStatLabel !== 'DEALER' ? ` · ${entry.secondaryStatLabel}` : ''}`);
            } else if (typeof entry.stackChips === 'number') {
              statParts.push(`$${Math.round(entry.stackChips).toLocaleString('en-US')}`);
            }
          } else if (fmGameId === 'hearts') {
            if (typeof entry.score === 'number') statParts.push(`${Math.round(entry.score)} pts`);
          } else if (fmGameId === 'gin_rummy' || fmGameId === 'crazy_eights') {
            if (typeof entry.handCount === 'number') statParts.push(`${Math.round(entry.handCount)}c`);
            if (typeof entry.score === 'number') statParts.push(`${Math.round(entry.score)} pts`);
          } else if (typeof entry.handCount === 'number') {
            statParts.push(`${Math.round(entry.handCount)} cards`);
          }
          const bankEntry = this.seatBankPillsBySeat[sk] ?? this.seatBankPillsBySeat[String(entry.mascotId).toLowerCase()];
          const debtTag =
            bankEntry && typeof bankEntry.bankDebt === 'number' && bankEntry.bankDebt > 0
              ? `TAB $${Math.round(bankEntry.bankDebt).toLocaleString('en-US')}`
              : null;
          seatsOut.push({
            seatId: sk,
            mascotId: entry.mascotId,
            name: entry.name,
            statText: statParts.join(' · ') || (entry.secondaryStatLabel ?? 'LIVE'),
            actionOrMemoryText: streetAct?.label ?? entry.lastActionShort ?? entry.lastActionTag ?? null,
            bankStatusText: debtTag,
            isActiveTurn: this.lastActiveContenderSeatId?.trim().toLowerCase() === sk,
            isFolded: Boolean(entry.isFolded),
            isDanger: Boolean(fmGameId === 'crazy_eights' && entry.handCount === 1),
          });
        }
      }
      return {
        active: true,
        gameId: fmGameId,
        modeBadge: 'FELT MAX',
        promptOrPurseText: this.lastLivePurseSnippet,
        seats: seatsOut.slice(0, 5),
      };
    })();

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
            bluffConfessions: (this.showdown.bluffConfessions ?? []).map((c) => ({ ...c })),
            replaySteps: (this.showdown.replaySteps ?? []).map((s) => ({ ...s })),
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
      // Stage 13 Chunk 1 (`final_step_68.png` detached `HANK · STUNNED` floor-pill KILLER):
      // Never float detached text-pill reaction crutches out on the wood floor when Studio Monitors,
      // PiP bezels, or rock-steady table views already embody the reaction directly in-bezel!
      reactionCutaway:
        this.activeReactionCutaway &&
        this.activeReactionCutaway.active &&
        nowMs < this.activeReactionCutaway.expiresAtMs &&
        !this.showdown?.active &&
        !liveSplitScreen &&
        tableCam.orientation !== 'landscape' &&
        (!this.lastKnownGameId || this.lastKnownGameId === 'poker_holdem')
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
      clutchSpotlightLevel01: liveClutchLevelNow,
      clutchReason: liveClutchLevelNow > 0 ? (this.activeClutchDrama?.reason ?? null) : null,
      clutchSpotlightSeatId: liveClutchLevelNow > 0 ? (this.activeClutchDrama?.spotlightSeatId ?? null) : null,
      oldMaidMode: this.lastOldMaidMode,
      feltMaxTicker: feltMaxTickerNow,
    };
  }

  public setPipReactionFeed(
    candidate: Omit<BroadcastPipFeedState, 'active'> | null,
    opts?: { mainSeatId?: string | null; mainMascotId?: MascotId | null; activeRivalCount?: number },
  ): BroadcastPipFeedState | null {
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
        (spec.gameId === 'go_fish'
          ? 'GO FISH'
          : spec.gameId === 'old_maid'
            ? 'OLD MAID'
            : spec.gameId === 'poker_holdem'
              ? "HOLD'EM LIVE"
              : spec.gameId === 'blackjack'
                ? 'BLACKJACK'
                : spec.gameId === 'gin_rummy'
                  ? 'GIN RUMMY'
                  : spec.gameId === 'classic_war'
                    ? 'CLASSIC WAR'
                    : 'THE CLASSICS'),
      tickerText: spec.tickerText ?? null,
      ...(spec.awaitingPondTap ? { awaitingPondTap: true } : {}),
      ...(spec.awaitingHumanReply ? { awaitingHumanReply: true } : {}),
      ...(spec.isCpuTurnActive ? { isCpuTurnActive: true } : {}),
      ...(spec.activeThinkingSeatId !== undefined ? { activeThinkingSeatId: spec.activeThinkingSeatId } : {}),
      ...(spec.exchangeStripText !== undefined ? { exchangeStripText: spec.exchangeStripText } : {}),
      ...(spec.exchangeStripTone !== undefined ? { exchangeStripTone: spec.exchangeStripTone } : {}),
      ...(spec.fishedWishBanner !== undefined ? { fishedWishBanner: spec.fishedWishBanner } : {}),
      ...(spec.askArrow !== undefined ? { askArrow: spec.askArrow } : {}),
      feeds: uniqueFeeds,
    };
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
      const overheadMultiShot: BroadcastDirectorShotRequest = this.makeTvShot(
        spec.mode === 'corner_loupes' ? ('card_laydown_overhead' as DirectorShotPreset) : 'overhead_felt_action',
        {
          ...(spec.mode === 'corner_loupes' ? { stage5Preset: 'card_laydown_overhead' as const } : {}),
          steepTableOnlyOverhead: true,
          broadcastStyle: this.activeTvStyle,
        },
      );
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

  public syncNorthStarTelemetry(
    telemetry: NorthStarBroadcastTelemetry | null | undefined,
    opts?: {
      gameId?: GameId;
      activeRivalCount?: number;
      boardCards?: readonly Card[];
      selectedTargetSeatId?: string | null;
      manualFocusSeat?: string | null;
      isHumanTurn?: boolean;
      rivalStats?: readonly BroadcastRivalLiveStat[];
      phase?: string | null;
      blackjackPhase?: string | null;
      blackjackSeatSnapshots?: readonly {
        seatId: string;
        role?: string;
        name?: string;
        mascotId?: MascotId;
        isActiveTurn?: boolean;
        totalLabel?: string;
        betChips?: number;
        bankrollChips?: number;
        lastActionTag?: string | null;
        lastActionShort?: string | null;
        outcome?: string | null;
        netPayoutChips?: number | null;
      }[] | null;
      ginLastRivalMove?: {
        seq: number;
        actorName?: string;
        drewFrom?: 'stock' | 'discard';
        drawnCardLabel?: string | null;
        discardedCardLabel?: string | null;
        actionLabel?: string;
      } | null;
      heroParticipationState?: BroadcastHeroParticipationState;
      isHeroSpectating?: boolean;
      heroFolded?: boolean;
      heartsMoonWatch?: { seatId?: string | null; pts?: number } | null;
      heartsQSpadeOnTable?: boolean;
      heartsHud?: {
        phase?: string | null;
        moonWatchSeatId?: string | null;
        moonWatchPts?: number;
        qSpadeOnTable?: boolean;
      } | null;
      crazyEightsActionClubBeat?: {
        kind: 'draw_two_stack' | 'skip' | 'reverse' | 'stock_recycle';
        actorSeatId: string;
        victimSeatId?: string | null;
        stackTotal?: number;
        seq?: number;
      } | null;
      crazyEightsHud?: {
        phase?: string | null;
        pendingDrawCount?: number;
        lastActionClubBeat?: {
          kind: 'draw_two_stack' | 'skip' | 'reverse' | 'stock_recycle';
          actorSeatId: string;
          victimSeatId?: string | null;
          stackTotal?: number;
          seq?: number;
        } | null;
      } | null;
      oldMaidHud?: {
        mode?: 'classic' | 'tell_hunter' | string | null;
        phase?: string | null;
        donorSeatId?: string | null;
        activeDonorSeatId?: string | null;
        oldMaidLoserId?: string | null;
        safeSeatIds?: readonly string[];
        oldMaidCardBadge?: string | null;
        stakesLabel?: string | null;
        topStatusLabel?: string | null;
        hoverTellState?: { tellKind?: string | null; seatId?: string | null; donorSeatId?: string | null; label?: string | null } | null;
        lastDrawnEvent?: { seq?: number; kind?: string; seatId?: string | null; drawerSeatId?: string | null; formedPair?: boolean; safeOutSeatId?: string | null } | null;
        eventSeq?: number;
        lastEvent?: { seq?: number; kind?: string; seatId?: string | null; label?: string | null } | null;
        seatSnapshots?: ReadonlyArray<{
          seatId: string;
          name?: string;
          mascotId?: MascotId;
          handCount?: number;
          pairsCount?: number;
          isSafe?: boolean;
          isSafeOut?: boolean;
          isDonor?: boolean;
          isActiveDonor?: boolean;
          isOldMaidLoser?: boolean;
          hasOldMaidRevealed?: boolean;
          lastActionTag?: string | null;
        }> | null;
        seats?: ReadonlyArray<{
          seatId: string;
          name?: string;
          mascotId?: MascotId;
          handCount?: number;
          pairsCount?: number;
          isSafe?: boolean;
          isSafeOut?: boolean;
          isDonor?: boolean;
          isActiveDonor?: boolean;
          isOldMaidLoser?: boolean;
          hasOldMaidRevealed?: boolean;
          lastActionTag?: string | null;
        }> | null;
      } | null;
      rivalReactions?: Readonly<Record<string, RivalEmotionalReactionSpec | null | undefined>> | null;
      clutchDrama?: ClutchDramaSpec | null;
    },
    nowMs = 0,
  ): BroadcastCameraDecision | null {
    if (!telemetry) {
      if (!(this.showdown?.active && this.pipFeed?.showdownReaction)) {
        this.pipFeed = null;
      }
      if (
        !(
          this.showdown?.active &&
          (this.dualMonitors?.mode === 'showdown_reaction' || this.dualMonitors?.mode === 'studio_strip')
        )
      ) {
        this.dualMonitors = null;
      }
      this.audioBridge?.setTensionHeartbeatBpm?.(null);
      return null;
    }
    this.zeroWordSaladMode = true;
    this.banterQueue.dismissActive();
    if (opts?.gameId) {
      this.lastKnownGameId = opts.gameId;
    }
    if (typeof opts?.activeRivalCount === 'number' && Number.isFinite(opts.activeRivalCount)) {
      this.lastKnownActiveRivalCount = Math.max(0, Math.round(opts.activeRivalCount));
    }
    if (typeof telemetry.espnTickerLine === 'string') {
      this.lastEspnTickerLine = telemetry.espnTickerLine;
    }
    if (typeof opts?.phase === 'string') {
      this.lastTelemetryPhase = opts.phase;
    }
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
      clutchDrama?: ClutchDramaSpec | null;
      oldMaidDonorSeatId?: string | null;
      rivalReactions?: Readonly<Record<string, RivalEmotionalReactionSpec | null | undefined>> | null;
    };
    const incomingClutch = opts?.clutchDrama ?? telExt.clutchDrama ?? null;
    if (incomingClutch && incomingClutch.active && incomingClutch.level01 > 0) {
      this.activeClutchDrama = { ...incomingClutch, updatedAtMs: nowMs };
    } else if (opts?.clutchDrama === null || telExt.clutchDrama === null) {
      this.activeClutchDrama = null;
    }
    const ingestSeatEmotion = (
      rawSeatId: string | null | undefined,
      rxSpec: { reaction?: RivalEmotionalReactionId | string | null; intensity01?: number; expiresAtMs?: number } | null | undefined,
      fallbackLabel?: string | null,
    ) => {
      if (!rawSeatId || !rxSpec || !isDistinctNonHumanRivalId(rawSeatId)) return;
      const sk = rawSeatId.trim().toLowerCase();
      const rk = String(rxSpec.reaction ?? '').trim().toLowerCase();
      if (!rk || rk === 'neutral') {
        delete this.monitorReactionBySeat[sk];
        return;
      }
      const mappedEmotion: BroadcastMonitorReactionEmotion | null =
        rk === 'shock_jolt' || rk === 'smug_win' || rk === 'sweat_pressure' || rk === 'busted_groan' || rk === 'study_cards'
          ? rk
          : null;
      if (!mappedEmotion) return;
      const defaultLabel: Record<BroadcastMonitorReactionEmotion, string | null> = {
        shock_jolt: 'RATTLED',
        smug_win: 'SMUG',
        sweat_pressure: 'SWEAT',
        busted_groan: 'GROAN',
        study_cards: null,
      };
      this.monitorReactionBySeat[sk] = {
        emotion: mappedEmotion,
        intensity01: clamp(typeof rxSpec.intensity01 === 'number' ? rxSpec.intensity01 : 0.82, 0.2, 1),
        label: fallbackLabel !== undefined ? fallbackLabel : defaultLabel[mappedEmotion],
        expiresAtMs:
          typeof rxSpec.expiresAtMs === 'number' && rxSpec.expiresAtMs > nowMs
            ? rxSpec.expiresAtMs
            : nowMs + 2400,
      };
      if (sk === 'dealer' || sk === 'north') {
        this.monitorReactionBySeat['dealer'] = this.monitorReactionBySeat[sk];
        this.monitorReactionBySeat['north'] = this.monitorReactionBySeat[sk];
      }
    };
    const rxMap = opts?.rivalReactions ?? telExt.rivalReactions ?? null;
    if (rxMap && typeof rxMap === 'object') {
      for (const [seatKey, spec] of Object.entries(rxMap)) {
        ingestSeatEmotion(seatKey, spec ?? null);
      }
    }
    this.isBlackjackHeroTurnNow = Boolean(opts?.gameId === 'blackjack' && opts?.isHumanTurn === true);
    if (this.isBlackjackHeroTurnNow) {
      this.clearDealerPeekOverlays();
    }
    if (opts?.gameId === 'blackjack' && typeof opts.blackjackPhase === 'string' && opts.blackjackPhase) {
      const nextBjPhase = opts.blackjackPhase.trim().toLowerCase();
      if (nextBjPhase === 'betting' && this.lastBlackjackPhase && this.lastBlackjackPhase !== 'betting') {
        this.clearPreviousHandOutcomeState();
      }
      this.lastBlackjackPhase = nextBjPhase;
      // Stage 11 R2 [Critic step_356_shot_1]: Immediately strip stale `[● LIVE]` / thinking rings
      // from every Blackjack 4P Studio Monitor when the hand settles (`hand_over` / `betting` / `settled`)!
      if (
        (nextBjPhase === 'hand_over' || nextBjPhase === 'betting' || nextBjPhase === 'settled') &&
        this.dualMonitors?.active &&
        this.dualMonitors.gameId === 'blackjack'
      ) {
        this.dualMonitors = {
          ...this.dualMonitors,
          activeThinkingSeatId: null,
          feeds: this.dualMonitors.feeds.map((f) =>
            f.isSelected || f.isThinking ? { ...f, isSelected: false, isThinking: false } : f,
          ),
        };
      }
    }
    if (opts?.gameId === 'hearts') {
      const nextHeartsPhase = String(opts.heartsHud?.phase ?? opts.phase ?? '').trim().toLowerCase();
      if (nextHeartsPhase) {
        if ((nextHeartsPhase === 'passing' || nextHeartsPhase === 'passing_cards') && (this.lastHeartsPhase === 'hand_over' || this.lastHeartsPhase === 'match_over')) {
          this.clearPreviousHandOutcomeState();
        }
        this.lastHeartsPhase = nextHeartsPhase;
      }
      if (nextHeartsPhase === 'hand_over' || nextHeartsPhase === 'match_over') {
        for (const sk of Object.keys(this.streetActionBySeat)) {
          if (this.streetActionBySeat[sk]?.kind.startsWith('hearts_')) {
            delete this.streetActionBySeat[sk];
          }
        }
        if (this.dualMonitors?.active && this.dualMonitors.gameId === 'hearts') {
          this.dualMonitors = {
            ...this.dualMonitors,
            activeThinkingSeatId: null,
            feeds: this.dualMonitors.feeds.map((f) => ({
              ...f,
              isSelected: this.dualMonitors?.mode === 'showdown_reaction' ? f.isSelected : false,
              isThinking: false,
              streetActionKind: null,
              streetActionLabel: null,
            })),
          };
        }
      }
    }
    const resolvedMoonWatch =
      opts?.heartsMoonWatch ??
      (opts?.heartsHud?.moonWatchSeatId
        ? { seatId: opts.heartsHud.moonWatchSeatId, pts: opts.heartsHud.moonWatchPts }
        : null);
    if (opts?.gameId === 'hearts') {
      if (opts.heartsHud !== undefined) {
        this.lastHeartsHudSeen = true;
      }
      if (resolvedMoonWatch?.seatId && (resolvedMoonWatch.pts ?? 0) >= 18 && !this.showdown?.active) {
        this.lastHeartsMoonWatchSeatId = resolvedMoonWatch.seatId.trim().toLowerCase();
        this.lastHeartsMoonWatchPts = Math.round(resolvedMoonWatch.pts ?? 18);
      } else if (opts.heartsHud !== undefined || opts.heartsMoonWatch === null) {
        this.lastHeartsMoonWatchSeatId = null;
        this.lastHeartsMoonWatchPts = 0;
        for (const sk of Object.keys(this.streetActionBySeat)) {
          const knd = this.streetActionBySeat[sk]?.kind;
          if (knd === 'hearts_moon_watch' || knd === 'hearts_moon') {
            delete this.streetActionBySeat[sk];
          }
        }
      }
    }
    if (opts?.gameId === 'hearts' && resolvedMoonWatch?.seatId && (resolvedMoonWatch.pts ?? 0) >= 18 && !this.showdown?.active) {
      const mwSeat = resolvedMoonWatch.seatId.trim().toLowerCase();
      const mwPts = Math.round(resolvedMoonWatch.pts ?? 18);
      const mwKey = `${mwSeat}:${mwPts >= 26 ? 26 : mwPts >= 22 ? 22 : 18}`;
      if (isDistinctNonHumanRivalId(mwSeat)) {
        this.streetActionBySeat[mwSeat] =
          mwPts >= 26
            ? { kind: 'hearts_moon', label: '+26 MOON!' }
            : { kind: 'hearts_moon_watch', label: `MOON ${mwPts}/26` };
      }
      if (mwKey !== this.lastMoonWatchKey) {
        this.lastMoonWatchKey = mwKey;
        const mwName =
          mwSeat === 'human'
            ? 'YOU'
            : (this.lastSeatTelemetryById[mwSeat]?.name ?? mwSeat).toUpperCase();
        if (isDistinctNonHumanRivalId(mwSeat)) {
          this.activeMonitorGoldFlash = {
            seatId: mwSeat,
            banner: mwPts >= 26 ? '+26 MOON!' : `MOON ${mwPts}/26`,
            expiresAtMs: nowMs + 1850,
          };
        }
        this.showChyron(
          {
            badge: mwPts >= 26 ? '+26 MOON!' : `MOON WATCH · ${mwPts}/26`,
            detail: mwPts >= 26 ? `${mwName} shot the moon!` : `${mwName} chasing all 26 pts`,
            tone: mwPts >= 26 ? 'gold' : 'crimson',
            priority: 'P1',
            durationMs: 2100,
            gameId: 'hearts',
          },
          nowMs,
        );
      }
    }
    if (opts?.gameId === 'crazy_eights') {
      const nextC8Phase = String(opts.crazyEightsHud?.phase ?? opts.phase ?? '').trim().toLowerCase();
      if (nextC8Phase) {
        if (nextC8Phase === 'playing' && (this.lastCrazyEightsPhase === 'hand_over' || this.lastCrazyEightsPhase === 'match_over')) {
          this.clearPreviousHandOutcomeState();
        }
        this.lastCrazyEightsPhase = nextC8Phase;
      }
      const isC8SettledNow =
        Boolean(this.showdown?.active) || nextC8Phase === 'hand_over' || nextC8Phase === 'match_over';
      if (isC8SettledNow) {
        this.lastActionClubSeatRole = null;
        for (const sk of Object.keys(this.streetActionBySeat)) {
          if (this.streetActionBySeat[sk]?.kind.startsWith('c8_')) {
            delete this.streetActionBySeat[sk];
          }
        }
        if (this.dualMonitors?.active && this.dualMonitors.gameId === 'crazy_eights') {
          this.dualMonitors = {
            ...this.dualMonitors,
            activeThinkingSeatId: null,
            feeds: this.dualMonitors.feeds.map((f) => ({
              ...f,
              isSelected: this.dualMonitors?.mode === 'showdown_reaction' ? f.isSelected : false,
              isThinking: false,
              isDanger: false,
              streetActionKind: null,
              streetActionLabel: null,
            })),
          };
        }
      } else {
        const acb = opts.crazyEightsActionClubBeat ?? opts.crazyEightsHud?.lastActionClubBeat ?? null;
        const hasExplicitC8HudBeat =
          opts.crazyEightsActionClubBeat !== undefined || opts.crazyEightsHud !== undefined;
        if (!acb) {
          if (hasExplicitC8HudBeat) {
            if (this.lastActionClubSeatRole && this.activeMonitorShake?.seatId === this.lastActionClubSeatRole.seatId) {
              this.activeMonitorShake = null;
            }
            this.lastActionClubSeatRole = null;
            const pendingDrawsNow = opts.crazyEightsHud?.pendingDrawCount ?? 0;
            for (const sk of Object.keys(this.streetActionBySeat)) {
              const skKind = this.streetActionBySeat[sk]?.kind;
              if (
                skKind === 'c8_skip' ||
                skKind === 'c8_reverse' ||
                (skKind === 'c8_draw' && pendingDrawsNow <= 0)
              ) {
                delete this.streetActionBySeat[sk];
              }
            }
          }
        } else {
          const acbSeq = typeof acb.seq === 'number' ? acb.seq : -1;
          if (acbSeq < 0 || acbSeq > this.lastActionClubBeatSeq) {
            if (acbSeq >= 0) this.lastActionClubBeatSeq = acbSeq;
            const actorLow = String(acb.actorSeatId ?? '').trim().toLowerCase();
            const victimLow = String(acb.victimSeatId ?? '').trim().toLowerCase();
            // Clear prior turn's Action Club pills before stamping the fresh beat (`[S11R2-C8-04/08]`)
            for (const sk of Object.keys(this.streetActionBySeat)) {
              const skKind = this.streetActionBySeat[sk]?.kind;
              if (skKind === 'c8_draw' || skKind === 'c8_skip' || skKind === 'c8_reverse' || skKind === 'c8_wild') {
                delete this.streetActionBySeat[sk];
              }
            }
            this.lastActionClubSeatRole = null;
            if (acb.kind === 'draw_two_stack') {
              const total = Math.max(2, Math.round(acb.stackTotal ?? 2));
              const lbl = total >= 4 ? `+${total} STACK!` : `DRAW +${total}`;
              // STRICTLY attribute to VICTIM only — NEVER fall back onto the caster (`[S11R2-C8-04/08]`)!
              if (isDistinctNonHumanRivalId(victimLow)) {
                this.streetActionBySeat[victimLow] = { kind: 'c8_draw', label: lbl };
                this.lastActionClubSeatRole = { kind: 'c8_draw', seatId: victimLow, seq: acbSeq };
                this.activeMonitorShake = { seatId: victimLow, expiresAtMs: nowMs + 1350 };
              }
              if (total >= 4) {
                this.showChyron(
                  {
                    badge: `+${total} STACK!`,
                    detail: 'Action Club draw chain escalates',
                    tone: 'crimson',
                    priority: 'P1',
                    durationMs: 1800,
                    gameId: 'crazy_eights',
                  },
                  nowMs,
                );
              }
            } else if (acb.kind === 'skip') {
              // STRICTLY attribute `⊘ SKIPPED` to VICTIM only — NEVER fall back onto the caster (`[S11R2-C8-04/08]`)!
              if (isDistinctNonHumanRivalId(victimLow)) {
                this.streetActionBySeat[victimLow] = { kind: 'c8_skip', label: '⊘ SKIPPED' };
                this.lastActionClubSeatRole = { kind: 'c8_skip', seatId: victimLow, seq: acbSeq };
                this.activeMonitorShake = { seatId: victimLow, expiresAtMs: nowMs + 1100 };
              }
            } else if (acb.kind === 'reverse') {
              if (isDistinctNonHumanRivalId(actorLow)) {
                this.streetActionBySeat[actorLow] = { kind: 'c8_reverse', label: '↺ REVERSED' };
                this.lastActionClubSeatRole = { kind: 'c8_reverse', seatId: actorLow, seq: acbSeq };
                this.activeMonitorGoldFlash = { seatId: actorLow, banner: '↺ REVERSED', expiresAtMs: nowMs + 1450 };
              }
              this.showChyron(
                {
                  badge: '↺ REVERSED',
                  detail: 'Turn order flipped!',
                  tone: 'gold',
                  priority: 'P1',
                  durationMs: 1650,
                  gameId: 'crazy_eights',
                },
                nowMs,
              );
            } else if (acb.kind === 'stock_recycle') {
              this.showChyron(
                {
                  badge: 'RESHUFFLED!',
                  detail: 'Discard pile recycled into Stock',
                  tone: 'gold',
                  priority: 'P1',
                  durationMs: 1850,
                  gameId: 'crazy_eights',
                },
                nowMs,
              );
            }
          }
        }
      }
    }
    if (opts?.gameId === 'blackjack' && Array.isArray(opts.blackjackSeatSnapshots) && opts.blackjackSeatSnapshots.length > 0) {
      for (const snap of opts.blackjackSeatSnapshots) {
        if (!snap || snap.role === 'human' || !isDistinctNonHumanRivalId(snap.seatId)) continue;
        const sk = snap.seatId.trim().toLowerCase();
        const isDealerSnap = snap.role === 'dealer' || sk === 'dealer' || sk === 'north';
        const canonKey = isDealerSnap && this.lastSeatTelemetryById['north'] ? 'north' : sk;
        const prevSnap = this.lastSeatTelemetryById[canonKey] ?? this.lastSeatTelemetryById[sk];
        const snapMascot = snap.mascotId ?? prevSnap?.mascotId;
        if (snapMascot) {
          const mergedSnap = {
            ...(prevSnap ?? { heartRateBpm: null, bluffIndexPct: null }),
            mascotId: snapMascot,
            name: (snap.name && snap.name.trim()) || prevSnap?.name || resolveMascotDisplayName(snapMascot) || canonKey.toUpperCase(),
            ...(typeof snap.bankrollChips === 'number' ? { stackChips: snap.bankrollChips } : {}),
            ...(typeof snap.betChips === 'number' ? { betChips: snap.betChips } : {}),
            ...(snap.lastActionTag !== undefined ? { lastActionTag: snap.lastActionTag } : {}),
            ...(snap.lastActionShort !== undefined ? { lastActionShort: snap.lastActionShort } : {}),
            ...(snap.totalLabel ? { secondaryStatLabel: snap.totalLabel } : {}),
          };
          this.lastSeatTelemetryById[canonKey] = mergedSnap;
          if (isDealerSnap) {
            this.lastSeatTelemetryById['north'] = mergedSnap;
            this.lastSeatTelemetryById['dealer'] = mergedSnap;
          }
        }
        const parsedSnap = this.parseBlackjackSeatAction(snap.lastActionShort || snap.lastActionTag, {
          totalLabel: snap.totalLabel,
          outcome: snap.outcome,
          netPayoutChips: snap.netPayoutChips,
          isDealer: isDealerSnap,
        });
        if (parsedSnap) {
          this.streetActionBySeat[canonKey] = parsedSnap;
          if (isDealerSnap) {
            this.streetActionBySeat['north'] = parsedSnap;
            this.streetActionBySeat['dealer'] = parsedSnap;
          }
        }
      }
    }
    if (
      opts?.gameId === 'gin_rummy' &&
      opts.ginLastRivalMove &&
      typeof opts.ginLastRivalMove.seq === 'number' &&
      opts.ginLastRivalMove.seq > this.lastGinRivalMoveSeq
    ) {
      this.lastGinRivalMoveSeq = opts.ginLastRivalMove.seq;
      const gm = opts.ginLastRivalMove;
      const crispGinCallout =
        gm.drawnCardLabel && gm.drewFrom === 'discard'
          ? `TOOK ${gm.drawnCardLabel}`
          : gm.discardedCardLabel
            ? `DISCARDED ${gm.discardedCardLabel}`
            : gm.drewFrom === 'stock'
              ? 'DREW STOCK'
              : gm.actionLabel
                ? fitBroadcastText(gm.actionLabel.toUpperCase(), 24)
                : '';
      if (crispGinCallout && !telemetry.actionStatement) {
        this.setActionStatement(
          {
            gameId: 'gin_rummy',
            actorSeatId: 'north',
            actorName: gm.actorName || this.lastSeatTelemetryById['north']?.name || 'RIVAL',
            headline: crispGinCallout,
            text: crispGinCallout,
            outcomeKind: gm.drewFrom === 'discard' ? 'special' : 'play',
            phase: 'action',
            tone: gm.drewFrom === 'discard' ? 'gold' : 'cobalt',
            durationMs: 2100,
          },
          nowMs,
        );
      }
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

    // Stage 12 + Stage 13 Chunk 1 `[S13-BACK-03 / S13-BACK-04]`: Ingest `oldMaidHud` from BOTH `opts.oldMaidHud`
    // (`src/main.ts:10531`) AND `telExt.oldMaidHud`, PLUS fallback `explicitDonor` to `telExt.oldMaidDonorSeatId` &
    // `telemetry.tvBroadcastDirector.oldMaidContext.donorSeatId`, clearing immediately whenever donor is `'human'` or opening pairs!
    const omHudRaw =
      opts?.oldMaidHud ??
      (telExt as unknown as {
        oldMaidHud?: NonNullable<NonNullable<Parameters<BroadcastDirector['syncNorthStarTelemetry']>[1]>['oldMaidHud']>;
      }).oldMaidHud;
    if (opts?.gameId === 'old_maid') {
      const rawOmMode = String(omHudRaw?.mode ?? '').trim().toLowerCase();
      const omModeHint = `${omHudRaw?.stakesLabel ?? ''} ${omHudRaw?.topStatusLabel ?? ''}`;
      if (rawOmMode === 'tell_hunter' || /tell[-\s]*hunter/i.test(omModeHint)) {
        this.lastOldMaidMode = 'tell_hunter';
      } else if (rawOmMode === 'classic') {
        this.lastOldMaidMode = 'classic';
      }
      const omPhaseNow = String(omHudRaw?.phase ?? opts?.phase ?? '').trim().toLowerCase();
      if (omPhaseNow) {
        if (
          (omPhaseNow === 'initial_pairs' || omPhaseNow === 'opening_pairs') &&
          (this.lastOldMaidPhase === 'hand_over' || this.lastOldMaidPhase === 'match_over' || this.lastOldMaidPhase === 'game_over')
        ) {
          this.clearPreviousHandOutcomeState();
        }
        this.lastOldMaidPhase = omPhaseNow;
      }
      const omDirCtx = (
        telemetry.tvBroadcastDirector as
          | { oldMaidContext?: { donorSeatId?: string | null } }
          | null
          | undefined
      )?.oldMaidContext;
      const hasDonorTelemetrySource = Boolean(
        omHudRaw ||
          telExt.oldMaidDonorSeatId !== undefined ||
          omDirCtx !== undefined,
      );
      const explicitDonor =
        omHudRaw?.donorSeatId !== undefined
          ? omHudRaw.donorSeatId
          : omHudRaw?.activeDonorSeatId !== undefined
            ? omHudRaw.activeDonorSeatId
            : telExt.oldMaidDonorSeatId !== undefined
              ? telExt.oldMaidDonorSeatId
              : omDirCtx?.donorSeatId ?? null;
      if (omPhaseNow === 'initial_pairs' || omPhaseNow === 'opening_pairs') {
        this.lastOldMaidDonorSeatId = null;
      } else if (explicitDonor && isDistinctNonHumanRivalId(explicitDonor)) {
        this.lastOldMaidDonorSeatId = explicitDonor.trim().toLowerCase();
      } else if (hasDonorTelemetrySource) {
        // When `explicitDonor` is `'human'` (CPU drawing from Hero!) or `null`, NEVER leave `← DRAW` stuck on the previous rival!
        this.lastOldMaidDonorSeatId = null;
      }
      if (omHudRaw?.oldMaidLoserId && isDistinctNonHumanRivalId(omHudRaw.oldMaidLoserId)) {
        this.lastOldMaidLoserSeatId = omHudRaw.oldMaidLoserId.trim().toLowerCase();
      } else if (omHudRaw && omHudRaw.oldMaidLoserId === null) {
        this.lastOldMaidLoserSeatId = null;
      }
      const safeSet = new Set(
        Array.isArray(omHudRaw?.safeSeatIds) ? omHudRaw!.safeSeatIds!.map((id) => String(id).trim().toLowerCase()) : [],
      );
      for (const sid of safeSet) {
        if (isDistinctNonHumanRivalId(sid)) this.lastOldMaidSafeSeatIds.add(sid);
      }
      const omSeatList = Array.isArray(omHudRaw?.seatSnapshots)
        ? omHudRaw!.seatSnapshots!
        : Array.isArray(omHudRaw?.seats)
          ? omHudRaw!.seats!
          : [];
      for (const os of omSeatList) {
        if (!os || !isDistinctNonHumanRivalId(os.seatId)) continue;
        const ok = os.seatId.trim().toLowerCase();
        if (os.isDonor || os.isActiveDonor) this.lastOldMaidDonorSeatId = ok;
        const prevOm = this.lastSeatTelemetryById[ok];
        const omMascot = os.mascotId ?? prevOm?.mascotId;
        const seatSafeNow = Boolean(os.isSafe || os.isSafeOut || os.handCount === 0 || safeSet.has(ok));
        const seatLoserNow = Boolean(
          os.isOldMaidLoser ||
            (os.hasOldMaidRevealed &&
              (omPhaseNow === 'hand_over' || omPhaseNow === 'match_over' || omPhaseNow === 'game_over')),
        );
        if (seatSafeNow) {
          this.lastOldMaidSafeSeatIds.add(ok);
          if (this.lastOldMaidLoserSeatId === ok) this.lastOldMaidLoserSeatId = null;
        } else {
          this.lastOldMaidSafeSeatIds.delete(ok);
        }
        if (seatLoserNow) {
          this.lastOldMaidLoserSeatId = ok;
          this.lastOldMaidSafeSeatIds.delete(ok);
        }
        if (omMascot) {
          this.lastSeatTelemetryById[ok] = {
            ...(prevOm ?? { heartRateBpm: null, bluffIndexPct: null }),
            mascotId: omMascot,
            name: os.name || prevOm?.name || resolveMascotDisplayName(omMascot) || ok.toUpperCase(),
            ...(typeof os.handCount === 'number' ? { handCount: seatSafeNow ? 0 : os.handCount } : seatSafeNow ? { handCount: 0 } : {}),
            ...(typeof os.pairsCount === 'number' ? { score: os.pairsCount } : {}),
            ...(os.lastActionTag !== undefined ? { lastActionTag: os.lastActionTag } : {}),
          };
        }
        if (!this.showdown?.active) {
          if (seatSafeNow) {
            this.streetActionBySeat[ok] = { kind: 'om_safe', label: 'SAFE ✓' };
          } else if (seatLoserNow) {
            this.streetActionBySeat[ok] = { kind: 'om_old_maid', label: 'OLD MAID!' };
          }
        }
      }
      if (omHudRaw?.hoverTellState?.tellKind) {
        const hoverTarget = omHudRaw.hoverTellState.donorSeatId ?? omHudRaw.hoverTellState.seatId ?? this.lastOldMaidDonorSeatId;
        if (hoverTarget && isDistinctNonHumanRivalId(hoverTarget)) {
          this.oldMaidHoverSeatId = hoverTarget.trim().toLowerCase();
          this.oldMaidHoverTension01 = Math.max(this.oldMaidHoverTension01, 0.5);
        }
      }
      const ev = omHudRaw?.lastEvent;
      const drawnEv = omHudRaw?.lastDrawnEvent;
      const evSeq =
        typeof ev?.seq === 'number'
          ? ev.seq
          : typeof drawnEv?.seq === 'number'
            ? drawnEv.seq
            : typeof omHudRaw?.eventSeq === 'number'
              ? omHudRaw.eventSeq
              : -1;
      if ((ev || drawnEv) && evSeq > this.lastOldMaidEventSeq) {
        this.lastOldMaidEventSeq = evSeq;
        const evSeatRaw = ev?.seatId ?? drawnEv?.safeOutSeatId ?? drawnEv?.drawerSeatId ?? drawnEv?.seatId ?? null;
        const evSeat = evSeatRaw && isDistinctNonHumanRivalId(evSeatRaw) ? evSeatRaw.trim().toLowerCase() : null;
        if (evSeat && (ev?.kind === 'pair' || drawnEv?.formedPair)) {
          this.streetActionBySeat[evSeat] = { kind: 'om_pair', label: 'PAIR!' };
          this.activeMonitorGoldFlash = { seatId: evSeat, banner: 'PAIR!', expiresAtMs: nowMs + 1450 };
        } else if (evSeat && (ev?.kind === 'safe_out' || Boolean(drawnEv?.safeOutSeatId))) {
          this.streetActionBySeat[evSeat] = { kind: 'om_safe', label: 'SAFE ✓' };
          this.activeMonitorGoldFlash = { seatId: evSeat, banner: 'SAFE ✓', expiresAtMs: nowMs + 1650 };
        } else if (evSeat && ev?.kind === 'old_maid_drawn' && (omPhaseNow === 'hand_over' || omPhaseNow === 'match_over' || omPhaseNow === 'game_over')) {
          this.streetActionBySeat[evSeat] = { kind: 'om_old_maid', label: 'OLD MAID!' };
          this.activeMonitorShake = { seatId: evSeat, expiresAtMs: nowMs + 1250 };
        }
      }
      // Stage 12 `[S12A-06]`: Immediately refresh live 3P/4P Old Maid Studio Monitors whenever `oldMaidHud`
      // updates donor/safe/tell badges so Rocco's gold `← DRAW FROM` spotlight mounts on Frame 0!
      if (
        this.dualMonitors?.active &&
        this.dualMonitors.gameId === 'old_maid' &&
        !this.showdown?.active &&
        !this.activeSplitScreen?.active
      ) {
        this.activateStudioMonitorsForMatch(
          {
            gameId: 'old_maid',
            activeSeatId: this.lastOldMaidDonorSeatId ?? null,
            emitLowerThird: false,
          },
          nowMs,
        );
      }
    }

    if (
      opts?.gameId === 'classic_war' &&
      telExt.warFourthCardReveal &&
      !opts?.manualFocusSeat &&
      !this.showdown?.active
    ) {
      const wf = telExt.warFourthCardReveal;
      const heroChip = wf.heroCard ? formatCardChipCompact(wf.heroCard) : '';
      const rivalChip = wf.rivalCard ? formatCardChipCompact(wf.rivalCard) : '';
      const rivalLabel = (
        wf.winnerId && wf.winnerId !== 'human' && wf.winnerName
          ? wf.winnerName
          : this.lastSeatTelemetryById['north']?.name || 'RIVAL'
      )
        .trim()
        .toUpperCase();
      const warOutcomeLine =
        wf.winnerId === 'human'
          ? `YOU WIN +${Math.max(2, Math.round(wf.spoilsCount || 10))} CARDS!`
          : `${(wf.winnerName || rivalLabel).toUpperCase()} WINS +${Math.max(2, Math.round(wf.spoilsCount || 10))}!`;
      const warHeadline =
        heroChip && rivalChip
          ? `${heroChip} vs ${rivalChip} · ${warOutcomeLine}`
          : warOutcomeLine;
      const wfKey = `${wf.seq ?? 0}|${wf.warDepth ?? 1}|${wf.spoilsCount ?? 0}|${wf.awaitingSpoilsCollect ? 1 : 0}|${heroChip}|${rivalChip}|${wf.winnerName ?? ''}`;
      if (wfKey !== this.lastWarFourthCardKey) {
        this.lastWarFourthCardKey = wfKey;
        this.chyron = null;
        this.tvLowerThird = null;
        this.setActionStatement(
          {
            gameId: 'classic_war',
            actorSeatId: wf.winnerId === 'human' ? 'human' : 'north',
            actorName: wf.winnerId === 'human' ? 'YOU' : rivalLabel,
            headline: warHeadline,
            text: warHeadline,
            inlineCardLabels: [heroChip, rivalChip].filter(Boolean),
            outcomeKind: 'special',
            phase: 'action',
            tone: wf.winnerId === 'human' ? 'emerald' : 'crimson',
            durationMs: wf.awaitingSpoilsCollect ? 5200 : 2800,
          },
          nowMs,
        );
        return this.requestWarFourthCardReveal(
          {
            awaitingSpoilsCollect: Boolean(wf.awaitingSpoilsCollect),
            holdMs: 2800,
            transition: 'straight_cut',
          },
          nowMs,
        );
      }
    } else if (!telExt.warFourthCardReveal && this.lastWarFourthCardKey) {
      this.lastWarFourthCardKey = '';
      this.pipFeed = null;
    }

    if (opts?.gameId === 'poker_holdem' && Array.isArray(opts.boardCards)) {
      const nextBoardCnt = opts.boardCards.length;
      if (nextBoardCnt !== this.lastPokerBoardCount) {
        if (nextBoardCnt === 0 && this.lastPokerBoardCount > 0) {
          this.streetActionBySeat = {};
          this.activeMonitorSpeech = null;
          this.lastPokerStreetKey = 'preflop';
        } else if (nextBoardCnt > this.lastPokerBoardCount) {
          this.lastPokerStreetKey =
            nextBoardCnt >= 5 ? 'river' : nextBoardCnt === 4 ? 'turn' : 'flop';
          this.resetStreetActionResidueForNewStreet();
        }
        this.lastPokerBoardCount = nextBoardCnt;
      }
    }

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
        const isClimaxBookSlam = lr.kind === 'go_fish_book';
        const isStickyPreservedLaydown =
          !isClimaxBookSlam &&
          (!isHeroSpectatingNow ||
            opts?.gameId === 'blackjack' ||
            opts?.gameId === 'gin_rummy' ||
            opts?.gameId === 'classic_war' ||
            opts?.gameId === 'old_maid') &&
          (lr.kind === 'old_maid_pair' ||
            lr.kind === 'war_fourth_card' ||
            lr.kind === 'hearts_penalties' ||
            lr.kind === 'crazy8_leftovers' ||
            lr.kind === 'poker_winning_5' ||
            lr.kind === 'blackjack_21' ||
            lr.kind === 'gin_melds' ||
            opts?.gameId === 'classic_war' ||
            opts?.gameId === 'old_maid' ||
            (this.dualMonitors?.active && this.camera.cutawayKind === 'overhead_felt_action'));
        if (isStickyPreservedLaydown) {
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
        const stmtGame = incomingStmt.gameId ?? opts?.gameId ?? this.lastKnownGameId;
        const stmtSeatLow = String(incomingStmt.actorSeatId ?? '').trim().toLowerCase();
        if (stmtGame === 'blackjack' && isDistinctNonHumanRivalId(stmtSeatLow)) {
          const isDealerStmt = stmtSeatLow === 'dealer' || stmtSeatLow === 'north';
          const parsedBj = this.parseBlackjackSeatAction(incomingStmt.headline || incomingStmt.text, {
            isDealer: isDealerStmt,
          });
          if (parsedBj) {
            this.streetActionBySeat[stmtSeatLow] = parsedBj;
            if (isDealerStmt) {
              this.streetActionBySeat['north'] = parsedBj;
              this.streetActionBySeat['dealer'] = parsedBj;
            }
          }
        }
        if (stmtGame === 'poker_holdem' && isDistinctNonHumanRivalId(stmtSeatLow)) {
          const parsedPoker = this.parsePokerStreetAction(incomingStmt.headline || incomingStmt.text);
          if (parsedPoker) {
            this.streetActionBySeat[stmtSeatLow] = parsedPoker;
          }
          const speech = this.buildConciseMonitorSpeech(
            incomingStmt.headline || incomingStmt.text,
            'poker_holdem',
            incomingStmt.tone,
          );
          if (speech) {
            const speechDur = Math.max(1750, incomingStmt.postActionHoldMs ?? 0, incomingStmt.durationMs ?? 0);
            this.activeMonitorSpeech = {
              seatId: stmtSeatLow,
              text: speech.text,
              tone: speech.tone,
              expiresAtMs: nowMs + clamp(speechDur, 1650, 3200),
            };
          }
        }
        // Stage 11 R2: Live Hearts & Crazy Eights statement-driven climax reactions (strictly rival-attributed!)
        if (stmtGame === 'hearts' && !this.showdown?.active && this.lastHeartsPhase !== 'hand_over' && this.lastHeartsPhase !== 'match_over') {
          const hStmtText = `${incomingStmt.headline ?? ''} ${incomingStmt.text ?? ''}`;
          const targetLow = String(incomingStmt.targetSeatId ?? '').trim().toLowerCase();
          // Critic #8 [P1]: Expire any lingering `HEARTS BROKEN!` chyron once a new non-broken play/trick statement lands!
          if (
            this.chyron &&
            this.chyron.gameId === 'hearts' &&
            /hearts?\s+broken|♥\s*broken/i.test(`${this.chyron.badge} ${this.chyron.detail}`) &&
            !/hearts?\s+broken|♥\s*broken/i.test(hStmtText) &&
            nowMs > this.chyron.startedAtMs + 650
          ) {
            this.chyron = null;
          }
          if (/hearts?\s+broken|♥\s*broken/i.test(hStmtText)) {
            this.heartsBrokenPulseUntilMs = Math.max(this.heartsBrokenPulseUntilMs, nowMs + 1300);
            this.heartsBrokenPulseSeq += 1;
            if (isDistinctNonHumanRivalId(stmtSeatLow)) {
              this.streetActionBySeat[stmtSeatLow] = { kind: 'hearts_broken', label: '♥ BROKEN!' };
              this.activeMonitorGoldFlash = { seatId: stmtSeatLow, banner: '♥ BROKEN!', expiresAtMs: nowMs + 1300 };
            }
          } else if (/q♠|queen\s+of\s+spades/i.test(hStmtText)) {
            // Critic #1 [P0]: ONLY stamp red `Q♠ +13` on the seat that ACTUALLY captured/absorbed Q♠ (never the 0-pt shedder!)
            const isQSpadeCapture = /\b(?:takes?|wins?|eats?|absorbs?|hit\s+with)\b|\+13/i.test(hStmtText);
            const vicKey = isQSpadeCapture
              ? isDistinctNonHumanRivalId(targetLow)
                ? targetLow
                : isDistinctNonHumanRivalId(stmtSeatLow)
                  ? stmtSeatLow
                  : ''
              : '';
            if (vicKey) {
              const vicEntry = this.lastSeatTelemetryById[vicKey];
              const vicSecM = String(vicEntry?.secondaryStatLabel ?? '').match(/(?:round|rnd|♥)\s*[:=]?\s*(\d+)/i);
              const vicPts = vicSecM ? Number(vicSecM[1]) : null;
              if (vicPts === null || vicPts >= 13) {
                for (const otherK of Object.keys(this.streetActionBySeat)) {
                  if (this.streetActionBySeat[otherK]?.kind === 'hearts_qspade') {
                    delete this.streetActionBySeat[otherK];
                  }
                }
                this.streetActionBySeat[vicKey] = { kind: 'hearts_qspade', label: 'Q♠ +13' };
                this.activeMonitorShake = { seatId: vicKey, expiresAtMs: nowMs + 1450 };
              }
            }
            if (!isQSpadeCapture && isDistinctNonHumanRivalId(stmtSeatLow)) {
              this.activeMonitorGoldFlash = { seatId: stmtSeatLow, banner: 'Q♠ DROPPED!', expiresAtMs: nowMs + 1300 };
            }
          } else if (/\b(?:moon\s*watch|claims?\s+all\s+tricks|\+26\s*moon|shoot(?:s|ing)?\s+the\s+moon)\b/i.test(hStmtText)) {
            const isFull = /claims?\s+all\s+tricks|\+26\s*moon|shot\s+the\s+moon/i.test(hStmtText);
            if (isDistinctNonHumanRivalId(stmtSeatLow)) {
              this.streetActionBySeat[stmtSeatLow] = isFull
                ? { kind: 'hearts_moon', label: '+26 MOON!' }
                : { kind: 'hearts_moon_watch', label: 'MOON WATCH' };
              this.activeMonitorGoldFlash = {
                seatId: stmtSeatLow,
                banner: isFull ? '+26 MOON!' : 'MOON WATCH!',
                expiresAtMs: nowMs + 1750,
              };
            }
          }
        }
        if (stmtGame === 'crazy_eights' && !this.showdown?.active && this.lastCrazyEightsPhase !== 'hand_over' && this.lastCrazyEightsPhase !== 'match_over') {
          const c8StmtText = `${incomingStmt.headline ?? ''} ${incomingStmt.text ?? ''}`;
          const targetLow = String(incomingStmt.targetSeatId ?? '').trim().toLowerCase();
          const stackM = c8StmtText.match(/\b(?:draws?|stack)\s*\+?\s*([2468])\b|\+([2468])\s*(?:stack|cards?)?\b/i);
          if (stackM) {
            const n = Number(stackM[1] || stackM[2] || '2');
            const lbl = n >= 4 || /\bstack/i.test(c8StmtText) ? `+${n} STACK!` : `DRAW +${n}`;
            // `[S11R2-C8-04/08]`: If statement says `<Caster> PLAYS 2♣`, ONLY stamp `targetLow` (victim!). If `<Victim> DRAWS +2`, stamp `stmtSeatLow` (victim!) and clear prior caster/other pills!
            const isCasterPlay = /\bplays?\b/i.test(c8StmtText);
            const affectedSeat = isDistinctNonHumanRivalId(targetLow)
              ? targetLow
              : !isCasterPlay && isDistinctNonHumanRivalId(stmtSeatLow)
                ? stmtSeatLow
                : '';
            if (affectedSeat) {
              for (const sk of Object.keys(this.streetActionBySeat)) {
                if (this.streetActionBySeat[sk]?.kind === 'c8_draw') delete this.streetActionBySeat[sk];
              }
              this.streetActionBySeat[affectedSeat] = { kind: 'c8_draw', label: lbl };
              this.lastActionClubSeatRole = { kind: 'c8_draw', seatId: affectedSeat, seq: this.lastActionClubBeatSeq };
              this.activeMonitorShake = { seatId: affectedSeat, expiresAtMs: nowMs + 1300 };
            }
          } else if (/\bskips?\b|\bskipped\b|⊘/i.test(c8StmtText)) {
            // `[S11R2-C8-04/08]`: NEVER fall back onto the caster (`stmtSeatLow`) — resolve victim strictly from `targetLow` or `SKIPS <Name>`!
            let skipSeat = isDistinctNonHumanRivalId(targetLow) ? targetLow : '';
            if (!skipSeat) {
              const skipNameM = c8StmtText.match(/\bskips?\s+([a-z]+)/i);
              if (skipNameM) {
                const nmLow = skipNameM[1].toLowerCase();
                for (const [sid, ent] of Object.entries(this.lastSeatTelemetryById)) {
                  if (isDistinctNonHumanRivalId(sid) && ent.name.trim().toLowerCase() === nmLow) {
                    skipSeat = sid;
                    break;
                  }
                }
              }
            }
            if (skipSeat) {
              for (const sk of Object.keys(this.streetActionBySeat)) {
                if (this.streetActionBySeat[sk]?.kind === 'c8_skip') delete this.streetActionBySeat[sk];
              }
              this.streetActionBySeat[skipSeat] = { kind: 'c8_skip', label: '⊘ SKIPPED' };
              this.lastActionClubSeatRole = { kind: 'c8_skip', seatId: skipSeat, seq: this.lastActionClubBeatSeq };
              this.activeMonitorShake = { seatId: skipSeat, expiresAtMs: nowMs + 1100 };
            }
          } else if (/\breverse[ds]?\b|↺/i.test(c8StmtText)) {
            if (isDistinctNonHumanRivalId(stmtSeatLow)) {
              this.streetActionBySeat[stmtSeatLow] = { kind: 'c8_reverse', label: '↺ REVERSED' };
              this.lastActionClubSeatRole = { kind: 'c8_reverse', seatId: stmtSeatLow, seq: this.lastActionClubBeatSeq };
              this.activeMonitorGoldFlash = { seatId: stmtSeatLow, banner: '↺ REVERSED', expiresAtMs: nowMs + 1400 };
            }
          } else if (/\b(?:reshuffle[ds]?|deck\s+recycled|stock\s+recycled)\b/i.test(c8StmtText)) {
            this.showChyron(
              {
                badge: 'RESHUFFLED!',
                detail: 'Discard pile recycled into Stock',
                tone: 'gold',
                priority: 'P1',
                durationMs: 1850,
                gameId: 'crazy_eights',
              },
              nowMs,
            );
          }
        }
      }
    }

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
          ...(bRec.pulseTone === 'calm' || bRec.pulseTone === 'elevated' || bRec.pulseTone === 'spiking'
            ? { pulseTone: bRec.pulseTone as 'calm' | 'elevated' | 'spiking' }
            : {}),
          ...(typeof bRec.pressure01 === 'number' && Number.isFinite(bRec.pressure01)
            ? { pressure01: bRec.pressure01 }
            : {}),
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
        if (rs.emotionalReaction) {
          ingestSeatEmotion(sk, rs.emotionalReaction);
        } else if (rs.activeVisualTell) {
          const tellToRx: Record<RivalActiveVisualTell, BroadcastMonitorReactionEmotion> = {
            ear_perk: 'smug_win',
            shell_duck: 'busted_groan',
            hue_shift: 'sweat_pressure',
            slow_fan: 'study_cards',
            sweat_spike: 'sweat_pressure',
          };
          const tellKey = rs.activeVisualTell as RivalActiveVisualTell;
          const allowSweatTell =
            tellKey !== 'sweat_spike' ||
            merged.pulseTone === 'spiking' ||
            (typeof merged.pressure01 === 'number' && merged.pressure01 >= 0.65) ||
            Boolean(rs.isAllIn) ||
            Boolean(rs.isDanger);
          if (tellKey in tellToRx && allowSweatTell) {
            ingestSeatEmotion(sk, { reaction: tellToRx[tellKey], intensity01: 0.78 });
          } else if (tellKey === 'sweat_spike' && !allowSweatTell) {
            delete this.monitorReactionBySeat[sk];
          }
        }
        if (opts?.gameId === 'poker_holdem') {
          const rawStreetAct = rs.streetLastAction ?? rs.lastActionShort ?? rs.lastActionTag ?? null;
          if (rs.isFolded) {
            this.streetActionBySeat[sk] = { kind: 'fold', label: 'FOLD' };
          } else if (rs.isAllIn) {
            const parsedAllIn = this.parsePokerStreetAction(rawStreetAct, rs.lastActionAmount, false, true);
            if (parsedAllIn) this.streetActionBySeat[sk] = parsedAllIn;
          } else if (rawStreetAct) {
            const parsedStatAct = this.parsePokerStreetAction(rawStreetAct, rs.lastActionAmount, false, false);
            if (parsedStatAct) {
              this.streetActionBySeat[sk] = parsedStatAct;
            }
          } else if (rs.streetLastAction === null || rs.lastActionTag === null) {
            const cur = this.streetActionBySeat[sk];
            if (cur && cur.kind !== 'fold' && cur.kind !== 'all_in') {
              delete this.streetActionBySeat[sk];
            }
          }
        }
        if (opts?.gameId === 'blackjack') {
          const isDealerStat = sk === 'dealer' || sk === 'north';
          const rawBjAct = rs.lastActionShort ?? rs.lastActionTag ?? null;
          const parsedBjStat = this.parseBlackjackSeatAction(rawBjAct, {
            totalLabel: rs.secondaryStatLabel,
            isDealer: isDealerStat,
          });
          if (parsedBjStat) {
            this.streetActionBySeat[sk] = parsedBjStat;
            if (isDealerStat) {
              this.streetActionBySeat['north'] = parsedBjStat;
              this.streetActionBySeat['dealer'] = parsedBjStat;
            }
          }
        }
        if (sk === 'dealer' || sk === 'north') {
          this.lastSeatTelemetryById['dealer'] = merged;
          this.lastSeatTelemetryById['north'] = merged;
        }
      }
    }
    // Stage 14 Club Bank Storylines & Live Purse Tension (`src/core/clubBankLedger.ts`):
    const clubOptsExt = (opts ?? {}) as {
      debtStoryline?: BroadcastDebtStoryline | null;
      livePurseTension?: LiveMidMatchPurseTension | null;
      clubBankLedger?: ClubBankLedgerState | null;
      seatBankPills?: Readonly<
        Record<
          string,
          { compactPill: string; namedPill?: string; ownCash?: number; bankDebt?: number; creditStanding?: string }
        >
      > | null;
    };
    const telClubExt = telemetry as unknown as typeof clubOptsExt;
    const incomingSeatBankPills = clubOptsExt.seatBankPills ?? telClubExt.seatBankPills ?? null;
    if (incomingSeatBankPills && typeof incomingSeatBankPills === 'object') {
      for (const [k, v] of Object.entries(incomingSeatBankPills)) {
        if (v && typeof v.compactPill === 'string') {
          this.seatBankPillsBySeat[k.trim().toLowerCase()] = { ...v };
        }
      }
    } else if (clubOptsExt.clubBankLedger) {
      for (const entry of Object.values(this.lastSeatTelemetryById)) {
        if (!entry?.mascotId) continue;
        const actorKey = entry.mascotId as ClubBankActorId;
        const acc = clubOptsExt.clubBankLedger.accounts?.[actorKey];
        if (acc) {
          this.seatBankPillsBySeat[String(actorKey).toLowerCase()] = {
            compactPill: formatSeatBankStatusPill(clubOptsExt.clubBankLedger, actorKey, { compact: true }),
            ownCash: acc.ownCash,
            bankDebt: acc.bankDebt,
          };
        }
      }
    }
    const incomingPurse = clubOptsExt.livePurseTension ?? telClubExt.livePurseTension ?? null;
    if (incomingPurse?.purseTitle && typeof incomingPurse.totalPrizePool === 'number') {
      this.lastLivePurseSnippet = `$${Math.round(incomingPurse.totalPrizePool).toLocaleString('en-US')} ${incomingPurse.purseTitle.toUpperCase()}`;
    }
    const incomingDebtStory =
      clubOptsExt.debtStoryline ??
      telClubExt.debtStoryline ??
      (clubOptsExt.clubBankLedger
        ? getBroadcastDebtStoryline(clubOptsExt.clubBankLedger, {
            gameId: opts?.gameId ?? this.lastKnownGameId ?? 'poker_holdem',
            seatedActors: [
              'human',
              ...Object.values(this.lastSeatTelemetryById)
                .map((e) => e?.mascotId)
                .filter((m): m is MascotId => Boolean(m)),
            ],
          })
        : null);
    if (
      incomingDebtStory &&
      incomingDebtStory.kind !== 'clean_ledgers' &&
      !this.showdown?.active &&
      !this.activeSplitScreen?.active &&
      !this.activeActionStatement?.active &&
      !this.chyron
    ) {
      const dsKey = `${opts?.gameId ?? ''}|${incomingDebtStory.kind}|${incomingDebtStory.focusActorId}|${incomingDebtStory.compactBugLabel}`;
      if (dsKey !== this.lastDebtStorylineKey) {
        this.lastDebtStorylineKey = dsKey;
        const badgeLabel =
          incomingDebtStory.kind === 'shark_on_marker'
            ? 'RARE MARKER'
            : incomingDebtStory.kind === 'tab_clear_within_reach'
              ? 'TAB BREAKER'
              : incomingDebtStory.kind === 'high_debt_alert'
                ? 'DEBT WATCH'
                : 'CLUB LEDGER';
        const rawDetail = incomingDebtStory.chyronHeadline.replace(/^[^·]+·\s*/, '').trim();
        this.showChyron(
          {
            badge: badgeLabel,
            detail: fitBroadcastText(rawDetail || incomingDebtStory.compactBugLabel, CHYRON_DETAIL_MAX_CHARS),
            tone: incomingDebtStory.kind === 'tab_clear_within_reach' ? 'emerald' : 'gold',
            priority: 'P2',
            durationMs: 2400,
            gameId: opts?.gameId ?? this.lastKnownGameId ?? undefined,
          },
          nowMs,
        );
      }
    } else if (
      incomingPurse &&
      (incomingPurse.clearsLeaderFullTab || incomingPurse.projectedDebtRepayment > 0) &&
      !this.showdown?.active &&
      !this.activeSplitScreen?.active &&
      !this.activeActionStatement?.active &&
      !this.chyron
    ) {
      const ptKey = `${incomingPurse.gameId}|${incomingPurse.projectedLeaderId}|${incomingPurse.totalPrizePool}|${incomingPurse.projectedDebtRepayment}`;
      if (ptKey !== this.lastPurseTensionKey) {
        this.lastPurseTensionKey = ptKey;
        const cleanPtDetail = incomingPurse.midMatchChyron.replace(/^[^·]+·\s*/, '').trim();
        this.showChyron(
          {
            badge: 'PURSE WATCH',
            detail: fitBroadcastText(cleanPtDetail, CHYRON_DETAIL_MAX_CHARS),
            tone: 'gold',
            priority: 'P2',
            durationMs: 2200,
            gameId: incomingPurse.gameId,
          },
          nowMs,
        );
      }
    }

    const tvDir = telemetry.tvBroadcastDirector;
    if (tvDir) {
      this.activeTvDirectorSpec = tvDir;
      this.activeTvStyle = 'sports_network_live';
      this.activeTelevisedStyle = 'championship_wsop';
      this.syncAudioBroadcastStyle('championship_wsop');
      const rawTvChan = tvDir.channel ?? getDefaultTvChannelForGame(opts?.gameId);
      const cleanChanCode = String(rawTvChan.code ?? '')
        .replace(/\bGRN\b/g, 'GIN RUMMY')
        .replace(/\bGIN\s+TV\b/gi, 'GIN RUMMY')
        .replace(/\bV21\b/g, 'BLACKJACK')
        .replace(/\bVIP\s*21\b/gi, 'BLACKJACK');
      this.activeTvChannel = { ...rawTvChan, code: cleanChanCode };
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
      if (
        (opts?.gameId === 'old_maid' && opts?.isHumanTurn) ||
        opts?.gameId === 'classic_war' ||
        (opts?.gameId === 'go_fish' && !isHeroSpectatingNow) ||
        isGoFishOceanFillerStat ||
        this.activeActionStatement?.active ||
        (!isHeroSpectatingNow && this.dualMonitors?.active) ||
        isBoringFillerStatCard(incomingStat)
      ) {
        if (
          (opts?.gameId === 'old_maid' && opts?.isHumanTurn) ||
          opts?.gameId === 'classic_war' ||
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
      // Stage 12 `[S12-PRE-02]` & `[S12-BC-WAR-02]`: NEVER emit Turn-0 `.bc-matchup-bumper` on
      // Gin Rummy, Classic War, or Old Maid (eliminates Hank forehead/ear overlap & ghost `:has([data-testid='bc-matchup-bumper'])` hiding Sunny's badge!).
      const suppressMatchupBumperForGame =
        opts?.gameId === 'gin_rummy' || opts?.gameId === 'classic_war' || opts?.gameId === 'old_maid';
      if (suppressMatchupBumperForGame) {
        this.activeMatchupBumper = null;
      } else if (tvDir.matchupBumper?.showOnMatchOpen) {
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
      // Stage 13 Chunk 1 (`final_step_68.png` detached `HANK · STUNNED` floor-pill KILLER):
      // Convert `tvDir.reactionCutaway` directly into dignified in-bezel Studio Monitor / PiP emotional rim emphasis
      // instead of floating a green text-pill crutch out on the parquet wood floor!
      if (tvDir.reactionCutaway && tvDir.seq !== this.lastTvDirectorSeq) {
        const cutSeatRaw = tvDir.reactionCutaway.seatId;
        const cutSeatLow = String(cutSeatRaw ?? '').trim().toLowerCase();
        const authSeatRx =
          rxMap && typeof rxMap === 'object'
            ? ((rxMap as Record<string, RivalEmotionalReactionSpec | undefined>)[cutSeatRaw] ??
                (rxMap as Record<string, RivalEmotionalReactionSpec | undefined>)[cutSeatLow])
            : undefined;
        const blockedByCalmAuthoritativeRx = Boolean(
          authSeatRx &&
            (!authSeatRx.reaction ||
              authSeatRx.reaction === 'neutral' ||
              authSeatRx.reaction === 'study_cards'),
        );
        const expr = tvDir.reactionCutaway.expression;
        const mappedCutawayEmotion: BroadcastMonitorReactionEmotion =
          expr === 'surprise' || expr === 'flinch'
            ? 'shock_jolt'
            : expr === 'smug' || expr === 'grin'
              ? 'smug_win'
              : expr === 'sweat'
                ? 'sweat_pressure'
                : 'study_cards';
        if (!blockedByCalmAuthoritativeRx) {
          ingestSeatEmotion(
            tvDir.reactionCutaway.seatId,
            {
              reaction: mappedCutawayEmotion,
              intensity01: 0.86,
              expiresAtMs: nowMs + clamp(tvDir.reactionCutaway.durationMs || 2200, 1400, 2800),
            },
            null,
          );
          this.activeReactionCutaway = {
            ...tvDir.reactionCutaway,
            active: true,
            expiresAtMs: nowMs + clamp(tvDir.reactionCutaway.durationMs || 2200, 1400, 2800),
          };
        }
      }
      if (this.lastKnownGameId && this.lastKnownGameId !== 'poker_holdem') {
        this.activeReactionCutaway = null;
      }
      if (tvDir.seq !== this.lastTvDirectorSeq) {
        this.lastTvDirectorSeq = tvDir.seq;
      }
    } else if (opts?.gameId) {
      this.activeTvStyle = 'sports_network_live';
      this.activeTelevisedStyle = 'championship_wsop';
      this.syncAudioBroadcastStyle('championship_wsop');
      this.activeTvChannel = getDefaultTvChannelForGame(opts.gameId);
      this.activeSpotlightDim01 = 0;
    }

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
      // Stage 11 R2 `[S11R2-H-05]`: NEVER trigger false `CAMILLE MOON ALERT!` on a `0 pt` seat when `Q♠` (+13) drops!
      // Only verify Moon Watch when ONE rival genuinely holds >= 18 round penalty pts (all others 0) and keep 4P Hearts
      // on its rock-steady 3-Up Studio Strip instead of tearing down into asymmetric RedZone Mosaic!
      const verifiedMoonShooterId = (() => {
        if (opts?.heartsMoonWatch?.seatId && (opts.heartsMoonWatch.pts ?? 0) >= 18) {
          const id = opts.heartsMoonWatch.seatId.trim().toLowerCase();
          return isDistinctNonHumanRivalId(id) ? id : null;
        }
        const rivalRoundPts: Array<{ seatId: string; pts: number }> = [];
        for (const [sk, entry] of Object.entries(this.lastSeatTelemetryById)) {
          if (!isDistinctNonHumanRivalId(sk)) continue;
          const m = String(entry.secondaryStatLabel ?? '').match(/(?:round|rnd|♥)\s*[:=]?\s*(\d+)/i);
          const pts = m ? Number(m[1]) : 0;
          if (pts > 0) rivalRoundPts.push({ seatId: sk, pts });
        }
        if (rivalRoundPts.length === 1 && rivalRoundPts[0].pts >= 18) {
          return rivalRoundPts[0].seatId;
        }
        return null;
      })();
      const clutchIsMoonTop = Boolean(
        liveClutchForMosaic?.active &&
          liveClutchForMosaic.reason === 'hearts_moon' &&
          verifiedMoonShooterId &&
          !this.isRockSteadyHearts(rzGameId),
      );
      const hotStreakRivalTop =
        (telemetry as unknown as { rivalHotStreak?: { seatId?: string; count?: number } | null }).rivalHotStreak ?? null;
      const wantsRedZoneNow = Boolean(clutchIsMoonTop);
      if (wantsRedZoneNow) {
        const spotSeatTop = verifiedMoonShooterId ?? hotStreakRivalTop?.seatId ?? null;
        const rzTagTop = clutchIsMoonTop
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
      const bjActiveSnapSeat =
        liveStudioGameId === 'blackjack' && Array.isArray(opts?.blackjackSeatSnapshots)
          ? opts!.blackjackSeatSnapshots.find(
              (s) => s && s.isActiveTurn && s.role !== 'human' && isDistinctNonHumanRivalId(s.seatId),
            )?.seatId ?? null
          : null;
      const isBjHeroTurnNoRivalLive = Boolean(
        liveStudioGameId === 'blackjack' &&
          !bjActiveSnapSeat &&
          (opts?.blackjackPhase === 'player_turn' ||
            opts?.blackjackPhase === 'betting' ||
            opts?.isHumanTurn === true),
      );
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
      const isHeroTurnNoRivalLive = Boolean(
        isBjHeroTurnNoRivalLive ||
          (opts?.isHumanTurn === true && liveStudioGameId !== 'go_fish'),
      );
      const liveActiveSeat = isHeroTurnNoRivalLive
        ? null
        : liveStudioGameId === 'blackjack' && bjActiveSnapSeat
          ? bjActiveSnapSeat
          : stmtActorLive ??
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
    } else if (
      // Stage 10/11 [BUG-S10A-07 + Cold 915x412 Ghost-Room Fix]: Guarantee ALL multi-rival rock-steady TV games
      // (Blackjack 2-4P, Hearts 4P, Crazy Eights 3-4P, Hold'em 3-6P) mount Studio Monitors + Overhead Felt immediately
      // when `syncNorthStarTelemetry` arrives on Frame 0 before `requestPlayerTurnShot`!
      opts?.gameId &&
      (opts.gameId === 'blackjack' ||
        opts.gameId === 'hearts' ||
        opts.gameId === 'crazy_eights' ||
        opts.gameId === 'old_maid' ||
        opts.gameId === 'poker_holdem') &&
      this.activeViewMode === 'tv_broadcast' &&
      this.prefs.cameraIntensity !== 'steady' &&
      !this.dualMonitors?.active &&
      !this.showdown?.active &&
      !this.activeSplitScreen?.active &&
      (opts.gameId !== 'poker_holdem' || this.eliminatedSeatIds.length > 0) &&
      this.isRockSteadyAnyMulti(opts.gameId)
    ) {
      const bjActiveSnapSeat =
        opts.gameId === 'blackjack' && Array.isArray(opts.blackjackSeatSnapshots)
          ? opts.blackjackSeatSnapshots.find(
              (s) => s && s.isActiveTurn && s.role !== 'human' && isDistinctNonHumanRivalId(s.seatId),
            )?.seatId ?? null
          : null;
      const activeColdSeat = opts.isHumanTurn
        ? null
        : bjActiveSnapSeat ??
          (telemetry.actionStatement && isDistinctNonHumanRivalId(telemetry.actionStatement.actorSeatId)
            ? telemetry.actionStatement.actorSeatId.trim()
            : null);
      const mountedRockSteadyStudio = this.activateStudioMonitorsForMatch(
        {
          gameId: opts.gameId,
          activeSeatId: activeColdSeat,
          emitLowerThird: false,
        },
        nowMs,
      );
      if (mountedRockSteadyStudio && this.camera.cutawayKind !== 'overhead_felt_action') {
        const steadyColdOverheadShot: BroadcastDirectorShotRequest = this.makeTvShot('overhead_felt_action', {
          steepTableOnlyOverhead: true,
        });
        this.pipFeed = null;
        this.camera = {
          ...this.camera,
          tier: 1,
          cutawayKind: 'overhead_felt_action',
          directorOwned: true,
          focusSeatOrId: null,
          leanDeg: 0,
          activeUntilMs: 0,
          shotRequest: steadyColdOverheadShot,
        };
      }
    }

    const liveClutchForRail = opts?.clutchDrama ?? telExt.clutchDrama ?? null;
    if (
      liveClutchForRail?.active &&
      opts?.gameId !== 'poker_holdem' &&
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

      if (this.prefs.cameraIntensity === 'steady' || this.activeViewMode !== 'tv_broadcast') {
        this.pipFeed = null;
        this.dualMonitors = null;
        this.activeSplitScreen = null;
        this.lastGoFishPipFocusKey = '';
        return null;
      }

    const pokerSplit = telemetry.pokerAllInSplit;
    if (pokerSplit && pokerSplit.active && pokerSplit.seats.length >= 2 && !this.showdown?.active) {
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
      const paneASeat = hasHuman ? (a.isHuman ? b : a) : a;
      const paneBSeat = hasHuman ? (a.isHuman ? a : b) : b;
      const secondaryRival = hasHuman ? undefined : paneBSeat;
      const potText = `POT $${Math.round(pokerSplit.potChips).toLocaleString('en-US')}${pokerSplit.blindsLabel ? ` · ${pokerSplit.blindsLabel}` : ''}`;
      const formatDisambiguatedSplitOuts = (): string | undefined => {
        const stripLeadOutsPrefix = (s: string): string =>
          s.replace(/^(?:(?:YOUR|DANGER)\s+)?OUTS(?:\s*\([^)]+\))?\s*[:•·-]\s*/i, '').trim();
        const rawRivalOuts = String(paneASeat.neededOutsSummary ?? '').trim();
        const rawHeroOuts = String(paneBSeat.neededOutsSummary ?? '').trim();
        const rawHeadOuts = String(pokerSplit.headlineCallout ?? '').trim();
        if (hasHuman) {
          if (paneBSeat.winProbabilityPct > paneASeat.winProbabilityPct && (rawRivalOuts || rawHeadOuts)) {
            const src = rawRivalOuts || rawHeadOuts;
            if (/^drawing\s+dead$/i.test(src)) return `${paneASeat.name.trim().toUpperCase()} DRAWING DEAD`;
            if (/^(?:your|danger)\s+outs/i.test(src)) return src;
            return `DANGER OUTS (${paneASeat.name.trim().toUpperCase()}): ${stripLeadOutsPrefix(src)}`;
          }
          if (paneBSeat.winProbabilityPct <= paneASeat.winProbabilityPct && (rawHeroOuts || rawHeadOuts)) {
            const src = rawHeroOuts || rawHeadOuts;
            if (/^drawing\s+dead$/i.test(src)) return 'YOUR OUTS: DRAWING DEAD';
            if (/^(?:your|danger)\s+outs/i.test(src)) return src;
            return `YOUR OUTS: ${stripLeadOutsPrefix(src)}`;
          }
        }
        return rawHeadOuts || rawRivalOuts || rawHeroOuts || undefined;
      };
      const disambiguatedSplitOuts = formatDisambiguatedSplitOuts();
      // Stage 13 `[BUG-TESTER-15.2]`: Sustain rival sweat/pressure reaction across All-In & River Peel (`step_147`)
      // so rival expression never drops back to neutral right when the deciding River peel prompt appears!
      for (const s of [paneASeat, secondaryRival]) {
        if (s && isDistinctNonHumanRivalId(s.seatId)) {
          const skAllIn = s.seatId.trim().toLowerCase();
          const allInEmo: BroadcastMonitorReactionEmotion =
            s.winProbabilityPct <= 0 ? 'busted_groan' : s.winProbabilityPct >= 88 ? 'smug_win' : 'sweat_pressure';
          this.monitorReactionBySeat[skAllIn] = {
            emotion: allInEmo,
            intensity01: 0.88,
            label: null,
            expiresAtMs: nowMs + Math.max(3600, (pokerSplit.sweatDwellMs || 2850) + 1200),
          };
        }
      }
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
            neededOutsSummary: disambiguatedSplitOuts,
            chipLeaderLabel: pokerSplit.chipLeader?.label,
            potLabel: potText,
            networkLabel: "HOLD'EM LIVE",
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
          neededOutsSummary: disambiguatedSplitOuts,
          chipLeaderLabel: pokerSplit.chipLeader?.label,
          potLabel: potText,
          networkLabel: "HOLD'EM LIVE",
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
          return this.makeAcceptedCameraDecision(2, 'split_screen_duel', updatedShot);
        }
      }
      return null;
    }

    const omFinal = telemetry.oldMaidFinalDraw;
    if (omFinal && omFinal.active) {
      const heroIsDonor = !isDistinctNonHumanRivalId(omFinal.donorId);
      const isCpuVsCpu =
        !omFinal.isHeroDrawing &&
        !heroIsDonor &&
        isDistinctNonHumanRivalId(omFinal.drawerId) &&
        omFinal.isSpectatorXRayLegal;
      const omFinalTc = this.tableCam.getSnapshot();
      const isShortLandscapeOmFinal =
        omFinalTc.orientation === 'landscape' &&
        omFinalTc.viewportHeight > 0 &&
        omFinalTc.viewportHeight <= 540;
      // Stage 12 `[S12A-19]`: On short `915x412` phone Landscape when Hero is drawing from the final rival,
      // stay 100% rock-steady `iso_actor_0deg (preserveFeltContext: true)` (ZERO broken vertical-CSS-over-horizontal-WebGL2
      // split, ZERO Camille head chop, 2/2 blind cards 100% visible & tappable!) and show a clean `50/50 · FINAL DRAW` chyron!
      if (isShortLandscapeOmFinal && !isCpuVsCpu) {
        this.pipFeed = null;
        this.dualMonitors = null;
        this.activeSplitScreen = null;
        this.splitScreenProtectedHoldUntilMs = 0;
        const steadyOmFinalIso: BroadcastDirectorShotRequest = {
          preset: 'iso_actor_0deg',
          focusSeatOrId: 'north',
          preserveFeltContext: true,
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
          cutawayKind: 'iso_actor_0deg',
          directorOwned: true,
          focusSeatOrId: 'north',
          leanDeg: 0,
          activeUntilMs: 0,
          shotRequest: steadyOmFinalIso,
        };
        return this.makeAcceptedCameraDecision(1, 'iso_actor_0deg', steadyOmFinalIso, true, 'calm_hold_preserved', 0);
      }
      this.pipFeed = null;
      this.dualMonitors = null;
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
            networkLabel: 'OLD MAID',
            spectatorXRayCards: safeXRay,
            forcePreemptProtected: true,
          },
          nowMs,
        );
      } else if (this.activeSplitScreen) {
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
          networkLabel: 'OLD MAID',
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
          return this.makeAcceptedCameraDecision(2, 'split_screen_duel', updatedShot);
        }
      }
      return null;
    }

    const gfMon = telemetry.goFishMonitor;
    if (gfMon && gfMon.active) {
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
      const gfTargetableRivalCount = gfMon.rivals.filter((r) => r.handCount > 0).length;
      const gfAwaitingPondTapFlag = Boolean(
        (gfMon as unknown as { awaitingPondTap?: boolean }).awaitingPondTap,
      );
      const staleAskBeatOnHeroSelect = Boolean(
        !gfAwaitingHumanReplyFlag &&
          !gfAwaitingPondTapFlag &&
          opts?.isHumanTurn !== false &&
          gfMon.mode === 'dual_target_select' &&
          gfTargetableRivalCount >= 1,
      );
      const staleCpuBeatOnHeroTurn = Boolean(
        staleAskBeatOnHeroSelect ||
          (gfMon.mode === 'tight_pip_ask' &&
            opts?.isHumanTurn === true &&
            !gfAwaitingHumanReplyFlag &&
            !gfAwaitingPondTapFlag &&
            gfTargetableRivalCount >= 1 &&
            Boolean(gfMon.activeAskBeat?.askerId || gfMon.askerId) &&
            isDistinctNonHumanRivalId(gfMon.activeAskBeat?.askerId || gfMon.askerId)),
      );
      const idleHeroMultiRivalGoFish = Boolean(
        gfMon.mode === 'idle' &&
          opts?.isHumanTurn === true &&
          !gfAwaitingHumanReplyFlag &&
          !gfAwaitingPondTapFlag &&
          gfTargetableRivalCount >= 1,
      );
      const gfStage9MultiRockSteady = Boolean(gfMon.rivals.length >= 2);
      if (gfStage9MultiRockSteady) {
        this.pipFeed = null;
        this.lastGoFishPipFocusKey = '';
        this.activeSplitScreen = null;
        const askBeat = gfMon.activeAskBeat ?? null;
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
        const askerIsCpu = isDistinctNonHumanRivalId(rawAskerId);
        const explicitTargetId = (gfExchange?.targetSeatId || askBeat?.targetId || gfMon.targetId || '').trim();
        const rawTargetId = explicitTargetId || (gfMon.mode === 'tight_pip_ask' && askerIsCpu ? 'human' : '');
        const rawAskerLow = rawAskerId.toLowerCase();
        const rawTargetLow = rawTargetId.toLowerCase();
        const targetIsCpu = isDistinctNonHumanRivalId(rawTargetId);
        const isCpuAskingHero = Boolean(
          gfAwaitingHumanReplyFlag ||
            (askerIsCpu && (rawTargetLow === 'human' || Boolean(gfExchange?.isAskingHuman))),
        );
        const isBeat2Miss = Boolean(
          gfExchange ? gfExchange.beat === 'reply_miss' : askBeat?.outcome === 'go_fish',
        );
        const isBeat2Hit = Boolean(
          gfExchange ? gfExchange.beat === 'reply_hit' : askBeat?.outcome === 'gave_cards',
        );
        const isBeat2Reply = Boolean(isBeat2Miss || isBeat2Hit || gfExchange?.beat === 'pond_draw');
        this.isGoFishAwaitingHumanReply = Boolean(isCpuAskingHero && !isBeat2Reply);
        this.goFishBonusReturnAtMs = 0;

        const formatRankPluralUpper = (rank: number): string => {
          if (rank === 14 || rank === 1) return 'ACES';
          if (rank === 13) return 'KINGS';
          if (rank === 12) return 'QUEENS';
          if (rank === 11) return 'JACKS';
          return `${rank}s`;
        };
        const formatRankShortGf = (rank: number | null): string => {
          if (!rank) return 'cards';
          if (rank === 14 || rank === 1) return 'Aces';
          if (rank === 13) return 'Kings';
          if (rank === 12) return 'Queens';
          if (rank === 11) return 'Jacks';
          return `${rank}s`;
        };
        const resolveGfName = (seatId: string): string => {
          const low = seatId.trim().toLowerCase();
          if (!low || low === 'human' || low === 'south') return 'YOU';
          const rv = gfMon.rivals.find((r) => r.seatId.trim().toLowerCase() === low);
          return rv ? rv.name : this.resolveContenderTelemetryMeta(seatId).name || seatId.toUpperCase();
        };

        const inferredBannerRank = (() => {
          const m = String(gfMon.askBannerText ?? '').match(/\b(aces?|kings?|queens?|jacks?|10s?|[2-9]s?)\b/i);
          if (!m) return null;
          const tok = m[1].toLowerCase().replace(/s$/, '');
          if (tok === 'ace') return 14;
          if (tok === 'king') return 13;
          if (tok === 'queen') return 12;
          if (tok === 'jack') return 11;
          const n = Number(tok);
          return Number.isFinite(n) && n >= 2 && n <= 10 ? n : null;
        })();
        const rankNum =
          gfExchange?.askedRank ?? askBeat?.rank ?? gfMon.soughtRank ?? gfMon.cardTransferEvent?.rank ?? inferredBannerRank;
        const rankTxtShort = formatRankShortGf(rankNum);
        const rankTxtUpper = rankNum ? formatRankPluralUpper(rankNum) : 'CARDS';
        const transferCnt = Math.max(
          1,
          gfMon.cardTransferEvent?.count ?? gfExchange?.transferredCards?.length ?? askBeat?.count ?? 1,
        );
        const wishSeatRaw = String(gfMon.fishedYourWishSeatId ?? '').trim();
        const wishSeatLow = wishSeatRaw.toLowerCase();
        const pondDrawSeatLow = String(gfMon.pondDrawSeatId ?? '').trim().toLowerCase();
        if (!pondDrawSeatLow || staleCpuBeatOnHeroTurn || idleHeroMultiRivalGoFish) {
          this.lastGoFishPondDrawWindow = null;
        } else {
          const pondKey = `${pondDrawSeatLow}|${gfMon.pondDrawSeq ?? askBeat?.seq ?? 0}`;
          if (!this.lastGoFishPondDrawWindow || this.lastGoFishPondDrawWindow.key !== pondKey) {
            this.lastGoFishPondDrawWindow = {
              key: pondKey,
              expiresAtMs: nowMs > 0 ? nowMs + 2200 : Number.POSITIVE_INFINITY,
            };
          }
        }
        const pondDrawWindowLive = Boolean(
          this.lastGoFishPondDrawWindow &&
            (nowMs <= 0 || nowMs < this.lastGoFishPondDrawWindow.expiresAtMs),
        );

        // Trigger "MATCH! GO AGAIN" electric gold flash when a rival fishes their asked rank from the Pond!
        if (wishSeatLow && isDistinctNonHumanRivalId(wishSeatLow)) {
          const wishKey = `${wishSeatLow}|${gfMon.pondDrawSeq ?? askBeat?.seq ?? 0}`;
          if (wishKey !== this.lastGoFishWishKey) {
            this.lastGoFishWishKey = wishKey;
            const wishName = resolveGfName(wishSeatRaw).toUpperCase();
            this.activeMonitorGoldFlash = {
              seatId: wishSeatLow,
              banner: 'MATCH! GO AGAIN',
              expiresAtMs: nowMs + 2100,
            };
            this.activeMonitorSpeech = {
              seatId: wishSeatLow,
              text: 'Match! Again!',
              tone: 'gold',
              expiresAtMs: nowMs + 2100,
            };
            this.lastGoFishExchangeStrip = {
              text: `${wishName}: MATCH! GO AGAIN!`,
              tone: 'gold',
            };
          }
        } else if (!wishSeatLow) {
          this.lastGoFishWishKey = '';
        }

        // Compute directional brass ask arrow, anchored 1-3 word monitor speech bubble (>= 1,650ms hold), and pinned exchange strip!
        const hasLiveAskBeat = Boolean(
          !staleCpuBeatOnHeroTurn &&
            !idleHeroMultiRivalGoFish &&
            (gfMon.mode === 'tight_pip_ask' || askBeat || gfExchange) &&
            rawAskerId &&
            rawTargetId,
        );
        if (staleCpuBeatOnHeroTurn || idleHeroMultiRivalGoFish) {
          this.activeMonitorSpeech = null;
          this.activeMonitorShake = null;
          this.lastGoFishAskArrow = null;
          this.lastGoFishExchangeStrip = null;
          if (
            this.activeActionStatement?.gameId === 'go_fish' &&
            isDistinctNonHumanRivalId(this.activeActionStatement.actorSeatId)
          ) {
            this.activeActionStatement = null;
          }
        }
        if (hasLiveAskBeat) {
          const askerUpper = resolveGfName(rawAskerId).toUpperCase();
          const targetUpper = isCpuAskingHero ? 'YOU' : resolveGfName(rawTargetId).toUpperCase();
          const targetSpeechName = isCpuAskingHero ? 'You' : resolveGfName(rawTargetId);
          const arrowOutcome: 'pending' | 'hit' | 'miss' = isBeat2Hit ? 'hit' : isBeat2Miss ? 'miss' : 'pending';
          const holdFloorMs = Math.max(1850, askBeat?.dwellMs ?? 0, gfMon.cpuAskDwellMs ?? 0);

          this.lastGoFishAskArrow = {
            fromSeatId: rawAskerLow,
            toSeatId: isCpuAskingHero ? 'human' : rawTargetLow,
            rankLabel: rankTxtUpper,
            outcome: arrowOutcome,
            expiresAtMs: nowMs + holdFloorMs,
          };

          if (isBeat2Miss) {
            this.lastGoFishExchangeStrip = {
              text: `${askerUpper} ▸ ${targetUpper}: GO FISH!`,
              tone: 'cobalt',
            };
            if (targetIsCpu) {
              this.activeMonitorShake = {
                seatId: rawTargetLow,
                expiresAtMs: nowMs + 950,
              };
              this.activeMonitorSpeech = {
                seatId: rawTargetLow,
                text: 'Go Fish!',
                tone: 'cobalt',
                expiresAtMs: nowMs + holdFloorMs,
              };
            } else if (askerIsCpu && pondDrawSeatLow === rawAskerLow) {
              this.activeMonitorSpeech = {
                seatId: rawAskerLow,
                text: 'Drawing...',
                tone: 'cobalt',
                expiresAtMs: nowMs + holdFloorMs,
              };
            }
          } else if (isBeat2Hit) {
            this.lastGoFishExchangeStrip = {
              text: `${targetUpper} GAVE ${askerUpper} ${transferCnt}× ${rankTxtUpper}`,
              tone: 'emerald',
            };
            if (targetIsCpu) {
              this.activeMonitorSpeech = {
                seatId: rawTargetLow,
                text: `Here's ${transferCnt}!`,
                tone: 'emerald',
                expiresAtMs: nowMs + holdFloorMs,
              };
            } else if (askerIsCpu) {
              this.activeMonitorSpeech = {
                seatId: rawAskerLow,
                text: `Got ${transferCnt}!`,
                tone: 'emerald',
                expiresAtMs: nowMs + holdFloorMs,
              };
            }
          } else {
            this.lastGoFishExchangeStrip = {
              text: `${askerUpper} ▸ ${targetUpper}: ${rankTxtUpper}?`,
              tone: 'gold',
            };
            if (askerIsCpu && !this.isGoFishAwaitingHumanReply) {
              this.activeMonitorSpeech = {
                seatId: rawAskerLow,
                text: `${targetSpeechName}, ${rankTxtShort}?`,
                tone: 'gold',
                expiresAtMs: nowMs + holdFloorMs,
              };
            } else if (this.isGoFishAwaitingHumanReply) {
              this.activeMonitorSpeech = null;
            }
          }
        } else if (gfMon.lastPublicAskSummary || gfMon.lastAskSummary) {
          const fallbackSummary = String(gfMon.lastPublicAskSummary || gfMon.lastAskSummary || '').trim();
          if (fallbackSummary && !this.lastGoFishExchangeStrip) {
            this.lastGoFishExchangeStrip = {
              text: fitBroadcastText(fallbackSummary.toUpperCase(), 42),
              tone: /go\s*fish/i.test(fallbackSummary) ? 'cobalt' : /gave|here/i.test(fallbackSummary) ? 'emerald' : 'gold',
            };
          }
        }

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

        const isHeroInteractiveSelectNow = Boolean(
          !gfAwaitingPondTapFlag &&
            !gfAwaitingHumanReplyFlag &&
            opts?.isHumanTurn !== false &&
            (!hasLiveAskBeat || staleCpuBeatOnHeroTurn) &&
            (gfMon.mode === 'dual_target_select' ||
              staleCpuBeatOnHeroTurn ||
              idleHeroMultiRivalGoFish ||
              opts?.isHumanTurn === true),
        );
        const isCpuTurnActiveGf = Boolean(!isHeroInteractiveSelectNow && !gfAwaitingPondTapFlag);
        const activeActingSeatLow = hasLiveAskBeat
          ? isBeat2Reply && targetIsCpu
            ? rawTargetLow
            : askerIsCpu
              ? rawAskerLow
              : pondDrawSeatLow || null
          : pondDrawSeatLow || null;
        const liveArrow =
          this.lastGoFishAskArrow && (nowMs <= 0 || nowMs < this.lastGoFishAskArrow.expiresAtMs)
            ? {
                fromSeatId: this.lastGoFishAskArrow.fromSeatId,
                toSeatId: this.lastGoFishAskArrow.toSeatId,
                rankLabel: this.lastGoFishAskArrow.rankLabel ?? null,
                outcome: this.lastGoFishAskArrow.outcome,
              }
            : null;
        const liveWishBanner =
          this.activeMonitorGoldFlash && (nowMs <= 0 || nowMs < this.activeMonitorGoldFlash.expiresAtMs)
            ? this.activeMonitorGoldFlash.banner
            : null;

        if (isHeroInteractiveSelectNow) {
          this.lastGoFishExchangeStrip = null;
          this.activeMonitorSpeech = null;
          this.activeMonitorShake = null;
          this.lastGoFishAskArrow = null;
          if (
            this.activeActionStatement?.gameId === 'go_fish' &&
            isDistinctNonHumanRivalId(this.activeActionStatement.actorSeatId)
          ) {
            this.activeActionStatement = null;
          }
        }
        const wasGfDualActive = Boolean(
          this.dualMonitors?.active && this.dualMonitors.gameId === 'go_fish',
        );
        const mountedGfDual = this.setDualMonitorFeeds({
          gameId: 'go_fish',
          mode: 'interactive_target',
          promptTitle: gfAwaitingPondTapFlag
            ? 'TAP OCEAN POND'
            : gfAwaitingHumanReplyFlag && rawAskerId
              ? `${resolveGfName(rawAskerId).toUpperCase()} ASKS FOR ${rankTxtUpper}`
              : gfMon.askBannerText || 'CHOOSE YOUR TARGET',
          promptSubtitle: gfAwaitingPondTapFlag || !isHeroInteractiveSelectNow ? '' : 'GO FISH CHAMPIONSHIP',
          networkLabel: 'GO FISH',
          tickerText: gfMon.espnCommentaryTicker || telemetry.espnTickerLine,
          awaitingPondTap: gfAwaitingPondTapFlag,
          awaitingHumanReply: gfAwaitingHumanReplyFlag,
          isCpuTurnActive: isCpuTurnActiveGf,
          activeThinkingSeatId: !isHeroInteractiveSelectNow ? activeActingSeatLow : null,
          exchangeStripText: this.lastGoFishExchangeStrip?.text ?? null,
          exchangeStripTone: this.lastGoFishExchangeStrip?.tone ?? 'gold',
          fishedWishBanner: liveWishBanner,
          askArrow: liveArrow,
          feeds: gfMon.rivals.map((rv) => {
            const sk = rv.seatId.trim().toLowerCase();
            const speechLive =
              this.activeMonitorSpeech &&
              this.activeMonitorSpeech.seatId === sk &&
              (nowMs <= 0 || nowMs < this.activeMonitorSpeech.expiresAtMs)
                ? this.activeMonitorSpeech
                : null;
            const shakeLive = Boolean(
              this.activeMonitorShake &&
                this.activeMonitorShake.seatId === sk &&
                (nowMs <= 0 || nowMs < this.activeMonitorShake.expiresAtMs),
            );
            const flashLive = Boolean(
              this.activeMonitorGoldFlash &&
                this.activeMonitorGoldFlash.seatId === sk &&
                (nowMs <= 0 || nowMs < this.activeMonitorGoldFlash.expiresAtMs),
            );
            const isSpotlightedCpu = Boolean(
              !isHeroInteractiveSelectNow &&
                (activeActingSeatLow === sk || (speechLive && speechLive.seatId === sk) || flashLive),
            );
            const isCurrentBeatSeat = Boolean(
              !hasLiveAskBeat || rawAskerLow === sk || rawTargetLow === sk,
            );
            const isActivePondDrawer = Boolean(
              !isHeroInteractiveSelectNow &&
                pondDrawWindowLive &&
                pondDrawSeatLow === sk &&
                (!hasLiveAskBeat || (isBeat2Miss && rawAskerLow === sk)),
            );
            const cpuRoleLabel = flashLive && isCurrentBeatSeat
              ? 'MATCH! AGAIN!'
              : shakeLive && isCurrentBeatSeat
                ? 'GO FISH!'
                : isBeat2Hit && targetIsCpu && rawTargetLow === sk
                  ? `GAVE ${transferCnt}× ${rankTxtUpper}`
                  : isBeat2Hit && askerIsCpu && rawAskerLow === sk
                    ? `GOT ${transferCnt}× ${rankTxtUpper}`
                    : isActivePondDrawer && (!rawAskerLow || rawAskerLow === sk)
                      ? 'DRAWING...'
                      : hasLiveAskBeat && askerIsCpu && rawAskerLow === sk
                        ? `ASKING · ${rankTxtUpper}?`
                        : hasLiveAskBeat && targetIsCpu && rawTargetLow === sk
                          ? 'ANSWERING...'
                          : 'WATCHING';
            return {
              seatId: rv.seatId,
              mascotId: rv.mascotId,
              name: rv.name,
              subtitle: rv.title,
              statLine: formatGfStatLine(rv.handCount, rv.booksCompleted),
              memoryClue:
                rv.lastSoughtRank !== undefined
                  ? `LAST SOUGHT: ${formatRankPluralUpper(rv.lastSoughtRank)} · ${rv.suspicionMeter}`
                  : `METER: ${rv.suspicionMeter}`,
              askButtonLabel: isCpuTurnActiveGf ? cpuRoleLabel : `ASK ${rv.name.toUpperCase()}`,
              isTargetable: isHeroInteractiveSelectNow && rv.handCount > 0,
              isSelected: isHeroInteractiveSelectNow
                ? rv.handCount > 0 && rv.seatId === activeTargetSeatId
                : isSpotlightedCpu,
              isThinking: isSpotlightedCpu,
              ...(speechLive
                ? {
                    isSpeaking: true,
                    speechBubbleText: speechLive.text,
                    speechBubbleTone: speechLive.tone,
                  }
                : {}),
              ...(shakeLive ? { isShaking: true } : {}),
              ...(flashLive ? { isGoldFlash: true } : {}),
            };
          }),
        });
        if (mountedGfDual) {
          this.lastGoFishInteractiveMonitors = {
            ...mountedGfDual,
            feeds: mountedGfDual.feeds.map((f) => ({ ...f })),
          };
          if (!wasGfDualActive || this.camera.cutawayKind !== 'overhead_felt_action') {
            const gfOverheadShot: BroadcastDirectorShotRequest = this.makeTvShot('overhead_felt_action', { steepTableOnlyOverhead: true });
            this.camera = { ...this.camera, tier: 1, cutawayKind: 'overhead_felt_action', directorOwned: true, focusSeatOrId: null, leanDeg: 0, activeUntilMs: 0, shotRequest: gfOverheadShot };
            return this.makeAcceptedCameraDecision(1, 'overhead_felt_action', gfOverheadShot);
          }
        }
        return null;
      } else if (gfMon.mode === 'tight_pip_ask') {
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
        const exchangeSeq = askBeat?.seq ?? incomingStmt?.seq ?? 0;
        let mainFocusSeatId: string | null = null;
        let nextPhase: 'asker' | 'target' = 'asker';
        if (isCpuAskingHero) {
          mainFocusSeatId = rawAskerId;
          nextPhase = 'asker';
        } else if (isCpuVsCpuAsk) {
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

    const stmtGameForDiag = incomingStmt?.gameId ?? opts?.gameId;
    const stmtHeadlineText = String(incomingStmt?.headline ?? incomingStmt?.text ?? '').trim();
    const isPhysicalDuelExceptionStmt = Boolean(
      (stmtGameForDiag === 'classic_war' && /\b(war\b|tie\b|4th\s+card|fourth\s+card)/i.test(stmtHeadlineText)) ||
        (stmtGameForDiag === 'old_maid' && Boolean(telemetry.oldMaidFinalDraw?.active)) ||
        Boolean(telemetry.pokerAllInSplit?.active),
    );
    const allowDiagonalSplitFromStmt = Boolean(
      incomingStmt &&
        incomingStmt.triggerDiagonalSplit &&
        stmtGameForDiag !== 'blackjack' &&
        stmtGameForDiag !== 'gin_rummy' &&
        (isHeroSpectatingNow || isPhysicalDuelExceptionStmt),
    );
    const isAutoPromoted2PClimax = Boolean(
      isHeroSpectatingNow &&
        incomingStmt &&
        !incomingStmt.triggerDiagonalSplit &&
        incomingStmt.seq !== this.lastDiagonalTriggerSeq &&
        this.getSplitScreenCooldownRemainingMs(nowMs) === 0 &&
        stmtGameForDiag === 'classic_war' &&
        (incomingStmt.outcomeKind === 'special' ||
          /\b(war\b|tie\b|streak)/i.test(stmtHeadlineText)),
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
      const isNonDealerBjStatement =
        gId === 'blackjack' &&
        (opts?.isHumanTurn === true ||
          ((incomingStmt.actorSeatId === 'human' ||
            Boolean(primaryFocus && !/^(dealer|north)$/i.test(primaryFocus.trim()))) &&
            !/\bdealer\b/i.test(String(incomingStmt.headline || incomingStmt.text || ''))));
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
        if (gId === 'poker_holdem') {
          // Stage 8 `[S8-BASE-07]`: Never fire diagonal splits on routine Hold'em raises/actions!
          return null;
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
        ? this.makeTvShot('overhead_felt_action', { steepTableOnlyOverhead: true })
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
      this.camera = { ...this.camera, tier: 1, cutawayKind: isWideBjNow ? 'overhead_felt_action' : 'iso_actor_0deg', directorOwned: true, focusSeatOrId: isWideBjNow ? null : 'north', leanDeg: 0, activeUntilMs: 0, shotRequest: bjExitShot };
      return this.makeAcceptedCameraDecision(1, this.camera.cutawayKind, bjExitShot);
    }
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
            (this.isSeatEliminated(this.camera.focusSeatOrId, 'poker_holdem') ||
              (!/^(north|dealer)$/i.test(this.camera.focusSeatOrId!.trim()) &&
                (this.countAvailableStudioMonitorRivals('poker_holdem') >= 2 ||
                  !this.isSeatEliminated('north', 'poker_holdem')))))),
    );
    if (isPokerHeroStuckSideSeat) {
      const studioRivalsPoker = this.countAvailableStudioMonitorRivals('poker_holdem');
      const rivalCntPoker = Math.max(opts?.activeRivalCount ?? this.lastKnownActiveRivalCount, studioRivalsPoker);
      const useOverheadPoker = rivalCntPoker >= 2;
      if (useOverheadPoker) {
        this.activateStudioMonitorsForMatch({ gameId: 'poker_holdem', emitLowerThird: false }, nowMs);
      }
      const liveSurvivingFocus = this.resolveLiveNonEliminatedRivalSeatId(
        this.camera.focusSeatOrId,
        'north',
        'poker_holdem',
      );
      const pokerHeroShot: BroadcastDirectorShotRequest = useOverheadPoker
        ? this.makeTvShot('overhead_felt_action', { steepTableOnlyOverhead: true })
        : {
            preset: 'iso_actor_0deg',
            focusSeatOrId: liveSurvivingFocus,
            yawOffsetRad: 0,
            cameraLanguage: 'tv_control_room_cut',
            shallowDofBokeh: false,
            bokehStrength01: 0,
            blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
            holdMs: 0,
          };
      this.protectedShotUntilMs = 0;
      this.camera = { ...this.camera, tier: 1, cutawayKind: useOverheadPoker ? 'overhead_felt_action' : 'iso_actor_0deg', directorOwned: true, focusSeatOrId: useOverheadPoker ? null : liveSurvivingFocus, leanDeg: 0, activeUntilMs: 0, shotRequest: pokerHeroShot };
      return this.makeAcceptedCameraDecision(1, this.camera.cutawayKind, pokerHeroShot);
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
          ...(bRec.pulseTone === 'calm' || bRec.pulseTone === 'elevated' || bRec.pulseTone === 'spiking'
            ? { pulseTone: bRec.pulseTone as 'calm' | 'elevated' | 'spiking' }
            : {}),
          ...(typeof bRec.pressure01 === 'number' && Number.isFinite(bRec.pressure01)
            ? { pressure01: bRec.pressure01 }
            : {}),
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
      const syncRivalCount = opts?.activeRivalCount ?? this.lastKnownActiveRivalCount;
      const syncTc = this.tableCam.getSnapshot();
      const syncIsWide =
        syncTc.orientation === 'landscape' ||
        (syncTc.viewportWidth >= 900 && syncTc.viewportWidth > syncTc.viewportHeight);
      const isBlackjackPreDealBetting =
        opts?.gameId === 'blackjack' &&
        (opts.blackjackPhase === 'betting' || /betting|pre_deal|wager/i.test(String(recBeat.reason ?? '')));
      const hasLiveStudioRivalsSync =
        syncRivalCount >= 2 &&
        (seatedBiometrics.length >= 2 || this.countAvailableStudioMonitorRivals(opts?.gameId) >= 2);
      const isMultiSeatBlackjackSync = Boolean(opts?.gameId === 'blackjack' && hasLiveStudioRivalsSync);
      const isPortraitBlackjackHeroSync = !syncIsWide && opts?.gameId === 'blackjack' && !isMultiSeatBlackjackSync;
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
        opts?.gameId !== 'poker_holdem' &&
        opts?.gameId !== 'gin_rummy' &&
        opts?.gameId !== 'blackjack' &&
        syncBudget.totalTrackedMs >= 4500 &&
        syncBudget.camBOverheadPct > 26;
      const isBjHumanDecisionBlockSplit = opts?.gameId === 'blackjack' && opts?.isHumanTurn === true;
      const recReasonLower = String(recBeat.reason ?? '').toLowerCase();
      const isRecBeatPhysicalDuelException = Boolean(
        telemetry.pokerAllInSplit?.active ||
          telemetry.oldMaidFinalDraw?.active ||
          recReasonLower.includes('war_tie') ||
          recReasonLower.includes('double_war') ||
          recReasonLower.includes('war_fourth') ||
          recReasonLower.includes('4th_card') ||
          recReasonLower.includes('fourth_card') ||
          recReasonLower.includes('all_in') ||
          recReasonLower.includes('allin') ||
          recReasonLower.includes('old_maid_final'),
      );
      const suppressMidHandActiveSplit = Boolean(
        ((!isHeroSpectatingNow && !isRecBeatPhysicalDuelException) ||
          opts?.gameId === 'blackjack' ||
          opts?.gameId === 'gin_rummy' ||
          opts?.gameId === 'classic_war' ||
          (opts?.gameId === 'old_maid' && !telemetry.oldMaidFinalDraw?.active)) &&
          (recBeat.kind === 'diagonal_split' || recBeat.kind === 'split_duel' || recBeat.triggerDiagonalSplit),
      );
      const effectiveRecKind: BroadcastControlRoomBeatKind =
        suppressMidHandActiveSplit
          ? syncRivalCount >= 2 && opts?.gameId !== 'gin_rummy'
            ? 'overhead_felt'
            : 'iso_actor_0deg'
          : !isBjHumanDecisionBlockSplit && (recBeat.kind === 'diagonal_split' || recBeat.triggerDiagonalSplit)
            ? 'diagonal_split'
            : isBjHumanDecisionBlockSplit && (recBeat.kind === 'diagonal_split' || recBeat.kind === 'split_duel')
              ? isMultiSeatBlackjackSync
                ? 'overhead_felt'
                : 'iso_actor_0deg'
              : opts?.isHumanTurn === true &&
                  recBeat.kind === 'iso_actor_0deg' &&
                  syncRivalCount >= 2 &&
                  opts?.gameId !== 'gin_rummy' &&
                  (!isBlackjackPreDealBetting || isMultiSeatBlackjackSync) &&
                  !isPortraitBlackjackHeroSync &&
                  !isPortraitPreflopHoldemSync &&
                  !isPortraitOverheadSaturatedSync
                ? 'overhead_felt'
                : recBeat.kind;
      const calmGuardedRecKind: BroadcastControlRoomBeatKind = effectiveRecKind;
      const recBeatStage6 = recBeat as unknown as {
        stickyHoldMs?: number;
        allowCameraCut?: boolean;
        rockSteadyStage?: boolean;
      };
      if (typeof recBeatStage6.stickyHoldMs === 'number' && recBeatStage6.stickyHoldMs >= 4000 && nowMs > 0) {
        this.stickyStageLockedUntilMs = Math.max(this.stickyStageLockedUntilMs, nowMs + recBeatStage6.stickyHoldMs);
      }
      const isRockSteadyHoldemSync = Boolean(
        ((opts?.gameId === 'poker_holdem' && !telemetry.pokerAllInSplit?.active) || isMultiSeatBlackjackSync) &&
          syncRivalCount >= 2 &&
          !isRecBeatPhysicalDuelException,
      );
      const isStickyRoutineMultiHold = Boolean(
        (isRockSteadyHoldemSync ||
          recBeatStage6.rockSteadyStage === true ||
          (!isHeroSpectatingNow && !isRecBeatPhysicalDuelException)) &&
          this.dualMonitors?.active &&
          this.dualMonitors.mode === 'studio_strip' &&
          this.camera.cutawayKind === 'overhead_felt_action' &&
          (isRockSteadyHoldemSync ||
            recBeatStage6.rockSteadyStage === true ||
            recBeatStage6.allowCameraCut === false ||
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
        (!isHeroSpectatingNow || opts?.gameId === 'blackjack' || opts?.gameId === 'gin_rummy') &&
          !isRecBeatPhysicalDuelException &&
          !isMultiSeatBlackjackSync &&
          (syncRivalCount <= 1 ||
            (opts?.gameId === 'blackjack' && !isMultiSeatBlackjackSync) ||
            opts?.gameId === 'gin_rummy' ||
            opts?.gameId === 'classic_war') &&
          this.camera.cutawayKind === 'iso_actor_0deg' &&
          this.camera.directorOwned &&
          !this.dualMonitors?.active &&
          (recBeatStage6.rockSteadyStage === true ||
            recBeatStage6.allowCameraCut === false ||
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
    const fallbackRivalTotal = opts?.activeRivalCount ?? allTelemetryBiometrics.length;
    const isUnsafeWideMultiSeatCamera =
      this.camera.cutawayKind === null ||
      this.camera.cutawayKind === 'master_establishing' ||
      this.camera.shotRequest?.preset === 'seated' ||
      ((opts?.gameId === 'poker_holdem' || opts?.gameId === 'blackjack') &&
        fallbackRivalTotal >= (opts?.gameId === 'blackjack' ? 2 : 4) &&
        this.camera.cutawayKind === 'iso_actor_0deg' &&
        (opts?.gameId === 'blackjack' || Boolean(opts.isHumanTurn)));
    if (
      opts?.gameId &&
      opts.gameId !== 'go_fish' &&
      !this.showdown?.active &&
      !this.activeSplitScreen?.active &&
      this.activeViewMode === 'tv_broadcast' &&
      fallbackRivalTotal >= 2 &&
      this.countAvailableStudioMonitorRivals(opts.gameId) >= 2 &&
      (this.camera.cutawayKind === 'overhead_felt_action' || isUnsafeWideMultiSeatCamera)
    ) {
      let forcedOverheadShotToReturn: BroadcastDirectorShotRequest | null = null;
      if (isUnsafeWideMultiSeatCamera) {
        const forceOverheadShot: BroadcastDirectorShotRequest = this.makeTvShot('overhead_felt_action', { steepTableOnlyOverhead: true });
        forcedOverheadShotToReturn = forceOverheadShot;
        this.camera = { ...this.camera, tier: 1, cutawayKind: 'overhead_felt_action', directorOwned: true, focusSeatOrId: null, leanDeg: 0, activeUntilMs: 0, shotRequest: forceOverheadShot };
      }
      if (!this.dualMonitors?.active) {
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
      if (forcedOverheadShotToReturn) {
        return this.makeAcceptedCameraDecision(1, 'overhead_felt_action', forcedOverheadShotToReturn);
      }
    }
    return null;
  }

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
    const prevDualForPokerCeremony =
      req.gameId === 'poker_holdem' && this.dualMonitors?.active ? this.dualMonitors : null;
    const isMultiRivalPokerCeremony =
      req.gameId === 'poker_holdem' &&
      (this.countAvailableStudioMonitorRivals('poker_holdem') >= 2 ||
        Boolean(prevDualForPokerCeremony));
    const isTwoPlayerPokerCeremony = req.gameId === 'poker_holdem' && !isMultiRivalPokerCeremony;
    // Stage 10 Phase 1B [BUG-S10A-03]: Blackjack & Gin Rummy MUST NEVER drop to `showdown_overhead` or
    // `macro_card_reveal_cam` on `hand_over`! 2P/3P/4P Blackjack stays locked on `overhead_felt_action` +
    // 0° Studio Monitors; 1P Solo Blackjack & 2P Gin Rummy stay locked on `iso_actor_0deg (preserveFeltContext: true)`.
    const prevDualForBjCeremony =
      req.gameId === 'blackjack' && this.dualMonitors?.active ? this.dualMonitors : null;
    const isMultiRivalBlackjackCeremony =
      req.gameId === 'blackjack' &&
      (this.isRockSteadyMultiBlackjack('blackjack') || Boolean(prevDualForBjCeremony));
    const isMultiRivalHeartsC8GoFishCeremony =
      (req.gameId === 'hearts' || req.gameId === 'crazy_eights' || req.gameId === 'go_fish') &&
      (this.countAvailableStudioMonitorRivals(req.gameId) >= 2 ||
        (this.dualMonitors?.active && this.dualMonitors.gameId === req.gameId));
    const isSoloBlackjackOrGinCeremony =
      req.gameId === 'gin_rummy' ||
      (req.gameId === 'blackjack' && !isMultiRivalBlackjackCeremony) ||
      (req.gameId === 'crazy_eights' && !isMultiRivalHeartsC8GoFishCeremony);
    this.lastPortraitFocusSeatId = null;
    this.pipFeed = null;
    if (
      !isMultiRivalPokerCeremony &&
      !isMultiRivalBlackjackCeremony &&
      !isMultiRivalHeartsC8GoFishCeremony
    ) {
      this.dualMonitors = null;
    }
    this.activeSplitScreen = null;
    this.tvLowerThird = null;
    this.pendingShowdownVictoryCut = null;
    this.protectedShotUntilMs = 0;
    this.protectedMicroWinUntilMs = 0;
    this.activeControlRoomThinkUntilMs = 0;
    this.activeControlRoomThinkSeatId = null;
    this.lastPortraitCutAtMs = -Infinity;
    if (this.prefs.cameraIntensity === 'steady') {
      return { accepted: false, reason: 'steady_mode_suppressed', tier: 0, cutawayKind: null, directorOwned: false, shotRequest: null, leanDeg: 0, cooldownRemainingMs: 0 };
    }

    if (isMultiRivalBlackjackCeremony) {
      if (!this.dualMonitors?.active) {
        this.activateStudioMonitorsForMatch(
          {
            gameId: 'blackjack',
            activeSeatId: null,
            maxFeeds: Math.min(5, Math.max(2, this.countAvailableStudioMonitorRivals('blackjack'))) as 2 | 3 | 4 | 5,
          },
          nowMs,
        );
      }
      const multiBjSettleShot: BroadcastDirectorShotRequest = this.makeTvShot('overhead_felt_action', { steepTableOnlyOverhead: true });
      this.camera = { ...this.camera, tier: 2, cutawayKind: 'overhead_felt_action', directorOwned: true, focusSeatOrId: null, leanDeg: 0, activeUntilMs: 0, shotRequest: multiBjSettleShot };
      this.budgetDistinctEightCams.add('cam_8_showdown_package');
      this.recordContinuityCut('overhead_felt_action', TV_PROGRAM_BUS_HARD_CUT_MS, nowMs);
      this.accumulateCameraBudget(nowMs);
      return this.makeAcceptedCameraDecision(2, 'overhead_felt_action', multiBjSettleShot);
    }

    if (isSoloBlackjackOrGinCeremony) {
      const steadyCeremonyIso: BroadcastDirectorShotRequest = {
        preset: 'iso_actor_0deg',
        focusSeatOrId: 'north',
        preserveFeltContext: true,
        yawOffsetRad: 0,
        cameraLanguage: 'tv_control_room_cut',
        shallowDofBokeh: false,
        bokehStrength01: 0,
        blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
        holdMs: 0,
      };
      this.lastPortraitCutAtMs = nowMs;
      this.lastPortraitFocusSeatId = 'north';
      this.camera = { ...this.camera, tier: 2, cutawayKind: 'iso_actor_0deg', directorOwned: true, focusSeatOrId: 'north', leanDeg: 0, activeUntilMs: 0, shotRequest: steadyCeremonyIso };
      this.budgetDistinctEightCams.add('cam_8_showdown_package');
      this.recordContinuityCut('iso_actor_0deg', TV_PROGRAM_BUS_HARD_CUT_MS, nowMs);
      this.accumulateCameraBudget(nowMs);
      return this.makeAcceptedCameraDecision(2, 'iso_actor_0deg', steadyCeremonyIso);
    }

    // Stage 9/11 [S11A-05 + S11A-09]: Multi-rival Hold'em, Hearts, Crazy Eights & Go Fish Showdowns MUST stay on
    // Steep Overhead Felt + Studio Monitors (zero double-table iso/wide room snap on uncontested folds or Round-End!).
    if (isMultiRivalPokerCeremony || isMultiRivalHeartsC8GoFishCeremony) {
      if (!this.dualMonitors?.active) {
        this.activateStudioMonitorsForMatch(
          {
            gameId: req.gameId,
            activeSeatId: null,
            maxFeeds: Math.min(5, Math.max(2, this.countAvailableStudioMonitorRivals(req.gameId))) as 2 | 3 | 4 | 5,
            emitLowerThird: false,
          },
          nowMs,
        );
      }
      const multiPokerSettleShot: BroadcastDirectorShotRequest = this.makeTvShot('overhead_felt_action', { steepTableOnlyOverhead: true });
      this.camera = { ...this.camera, tier: 2, cutawayKind: 'overhead_felt_action', directorOwned: true, focusSeatOrId: null, leanDeg: 0, activeUntilMs: 0, shotRequest: multiPokerSettleShot };
      this.budgetDistinctEightCams.add('cam_8_showdown_package');
      this.recordContinuityCut('overhead_felt_action', TV_PROGRAM_BUS_HARD_CUT_MS, nowMs);
      this.accumulateCameraBudget(nowMs);
      return this.makeAcceptedCameraDecision(2, 'overhead_felt_action', multiPokerSettleShot);
    }

    // Stage 9 Smoking Gun #3: 2P Hold'em Showdown MUST keep full-head 0° iso_actor_0deg (never headless overhead belly!).
    if (isTwoPlayerPokerCeremony) {
      const target2p =
        isDistinctNonHumanRivalId(req.winnerSeatOrId) ? req.winnerSeatOrId!.trim() : 'north';
      const twoPlayerPokerShot: BroadcastDirectorShotRequest = {
        preset: 'iso_actor_0deg',
        focusSeatOrId: target2p,
        preserveFeltContext: true,
        yawOffsetRad: 0,
        cameraLanguage: 'tv_control_room_cut',
        shallowDofBokeh: false,
        bokehStrength01: 0,
        blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
        holdMs: 0,
      };
      this.lastPortraitCutAtMs = nowMs;
      this.lastPortraitFocusSeatId = target2p;
      this.camera = { ...this.camera, tier: 2, cutawayKind: 'iso_actor_0deg', directorOwned: true, focusSeatOrId: target2p, leanDeg: 0, activeUntilMs: 0, shotRequest: twoPlayerPokerShot };
      this.budgetDistinctEightCams.add('cam_8_showdown_package');
      this.recordContinuityCut('iso_actor_0deg', TV_PROGRAM_BUS_HARD_CUT_MS, nowMs);
      this.accumulateCameraBudget(nowMs);
      return this.makeAcceptedCameraDecision(2, 'iso_actor_0deg', twoPlayerPokerShot);
    }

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
        this.camera = { ...this.camera, tier: 2, cutawayKind: 'macro_card_reveal_cam', directorOwned: true, focusSeatOrId: macroFocus, leanDeg: 0, activeUntilMs: 0, shotRequest: beat1Shot };
        this.recordContinuityCut('macro_card_reveal_cam', TV_PROGRAM_BUS_HARD_CUT_MS, nowMs);
        this.budgetDistinctEightCams.add('cam_6_macro_card_reveal');
        this.accumulateCameraBudget(nowMs);
        return this.makeAcceptedCameraDecision(2, 'macro_card_reveal_cam', beat1Shot);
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
      this.camera = { ...this.camera, tier: 2, cutawayKind: 'iso_actor_0deg', directorOwned: true, focusSeatOrId: winnerId, leanDeg: 0, activeUntilMs: 0, shotRequest: shotRequest };
      this.recordContinuityCut('iso_actor_0deg', TV_PROGRAM_BUS_HARD_CUT_MS, nowMs);
      this.accumulateCameraBudget(nowMs);
      return this.makeAcceptedCameraDecision(2, 'iso_actor_0deg', shotRequest);
    }

    if (
      req.gameId === 'gin_rummy' ||
      (req.gameId === 'blackjack' && !this.isRockSteadyMultiBlackjack('blackjack'))
    ) {
      const steadyVictoryIso: BroadcastDirectorShotRequest = {
        preset: 'iso_actor_0deg',
        focusSeatOrId: 'north',
        preserveFeltContext: true,
        yawOffsetRad: 0,
        cameraLanguage: 'tv_control_room_cut',
        shallowDofBokeh: false,
        bokehStrength01: 0,
        blendMs: TV_PROGRAM_BUS_HARD_CUT_MS,
        holdMs: 0,
      };
      this.camera = { ...this.camera, tier: 2, cutawayKind: 'iso_actor_0deg', directorOwned: true, focusSeatOrId: 'north', leanDeg: 0, activeUntilMs: 0, shotRequest: steadyVictoryIso };
      this.budgetDistinctEightCams.add('cam_8_showdown_package');
      this.recordContinuityCut('iso_actor_0deg', TV_PROGRAM_BUS_HARD_CUT_MS, nowMs);
      this.accumulateCameraBudget(nowMs);
      return this.makeAcceptedCameraDecision(2, 'iso_actor_0deg', steadyVictoryIso);
    }

    if (req.gameId === 'blackjack' || (req.gameId === 'poker_holdem' && (req.isHeroWinner || winnerIsEliminated))) {
      const bjSettleShot: BroadcastDirectorShotRequest = this.makeTvShot('overhead_felt_action', { steepTableOnlyOverhead: true });
      this.camera = { ...this.camera, tier: 2, cutawayKind: 'overhead_felt_action', directorOwned: true, focusSeatOrId: null, leanDeg: 0, activeUntilMs: 0, shotRequest: bjSettleShot };
      this.budgetDistinctEightCams.add('cam_8_showdown_package');
      this.recordContinuityCut('overhead_felt_action', TV_PROGRAM_BUS_HARD_CUT_MS, nowMs);
      this.accumulateCameraBudget(nowMs);
      return this.makeAcceptedCameraDecision(2, 'overhead_felt_action', bjSettleShot);
    }

    const macroShowcaseFocus =
      req.gameId === 'classic_war'
        ? 'war'
        : req.gameId === 'hearts' || req.gameId === 'crazy_eights'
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
    this.camera = { ...this.camera, tier: 2, cutawayKind: 'macro_card_reveal_cam', directorOwned: true, focusSeatOrId: showcaseShot.focusSeatOrId ?? null, leanDeg: 0, activeUntilMs: 0, shotRequest: showcaseShot };
    this.budgetDistinctEightCams.add('cam_8_showdown_package');
    this.budgetDistinctEightCams.add('cam_6_macro_card_reveal');
    this.recordContinuityCut('macro_card_reveal_cam', TV_PROGRAM_BUS_HARD_CUT_MS, nowMs);
    this.accumulateCameraBudget(nowMs);
    return this.makeAcceptedCameraDecision(2, 'macro_card_reveal_cam', showcaseShot);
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
