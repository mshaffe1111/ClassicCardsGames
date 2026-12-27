import type { Card, GameId, MascotId, SeatCompass6Max, Suit, WorldId } from '../core/types';
import type { VictoryCelebrationPlan } from '../core/victoryCelebrations';
import type { BystanderWatchTarget, CardFlightEndpoint } from '../games/adapter';

/** Locked Mobile-First Touch & Broadcast Ergonomics Constants (Canonical across Graphics, Gameplay & Presentation Pods). */
export const TABLE_CAM_HOLD_THRESHOLD_MS = 220;
export const WAR_PEEL_COMMIT_THRESHOLD = 0.70;
export const OLD_MAID_PULL_PLUCK_PX = 36;
export const PILE_SPLAY_HOLD_MS = 180;
export const MIN_TOUCH_TARGET_PX = 48;

export const DIRECTOR_GAMEPLAY_BEAT_TYPES = [
  'rival_draw',
  'rival_play',
  'old_maid_hover_tell',
  'big_score_or_book',
  'caught_old_maid',
  'hearts_queen_drop',
  'gin_knock',
  'undercut',
  'shoot_the_moon',
  'hand_showdown_start',
  'hand_deal_shuffle',
  'match_win',
  'match_bust',
] as const;

export type DirectorGameplayBeatType = (typeof DIRECTOR_GAMEPLAY_BEAT_TYPES)[number];

export const DIRECTOR_SHOT_PRESETS = [
  'establishing',
  'seated',
  'close_up_rival',
  'showdown_overhead',
  'table_focus',
  'dramatic_low',
  'orbit',
  'eyes_over_cards',
  'table_cam',
  'macro_felt',
  'cold_open',
  'whip_pan_chain',
  'rail_left',
  'rail_right',
  'table_showcase_overhead',
  'cross_table_cam',
  'classic_seated',
  // Producer Showrunner 6-Camera Live TV Switcher Presets (WSOP / Triton 30-Degree Rule + True WebGL2 3D Split-Screen!)
  'player_ots',
  'side_duel_angle',
  'rival_pan_iso',
  'overhead_set_showcase',
  'master_establishing',
  'split_screen_duel',
  // Phase 2 Stage 2.0 Locked 4-Camera TV Control-Room Presets (95/5 Up-Close Multi-Cam / Steep Above-Table / Head-Turn POV!)
  'iso_actor_0deg',
  'overhead_felt_action',
  'head_turn_pov',
  // Stage 3 Max-Push 8-Cam Broadcast Additions (WSOP Low Table-Rail Pot Skim & Tight Macro Card Reveal!)
  'table_rail_pot_cam',
  'macro_card_reveal_cam',
  // Stage 5 AAA Playtest & Broadcast Camera Deck (Low Chip-Rail Macro, Card-Laydown Overhead, War 4th-Card Split, Brief Establisher, Calm Tell Close-Up, Plate 19 WSOP Rail Hole-Cam!)
  'chip_rail_macro',
  'card_laydown_overhead',
  'war_4th_card_split',
  'room_establisher_brief',
  'calm_tell_closeup',
  'wsop_rail_holecam',
] as const;

export type Stage5ShotPreset =
  | 'chip_rail_macro'
  | 'card_laydown_overhead'
  | 'war_4th_card_split'
  | 'room_establisher_brief'
  | 'calm_tell_closeup'
  | 'wsop_rail_holecam';

export type RivalTemperamentState = 'calm' | 'tilted' | 'ice_cold';
export type RivalVisualTellKind = 'ear_perk' | 'shell_duck' | 'hue_shift' | 'slow_fan' | 'sweat_spike';
export type PlayerTableEmoteId = 'tap_felt' | 'tip_hat' | 'bluff_stare' | 'chip_riffle';
export type StageArrivalHighlightTone = 'gold' | 'crimson' | 'wild' | 'cool';
export type StageImpactJuiceKind =
  | 'book'
  | 'pair'
  | 'hearts_queen'
  | 'wild_eight'
  | 'war_clash'
  | 'pot_sweep'
  | 'go_fish_hit'
  | 'go_fish_pond'
  | 'win_hand';

export type DirectorShotPreset = (typeof DIRECTOR_SHOT_PRESETS)[number];

/** Canonical 4-Camera TV Control-Room Role (shared 1:1 with BroadcastCameraBudgetTelemetry >= 85% A/B/C, <= 15% D). */
export type StageCameraRole =
  | 'cam_a_iso_0deg'
  | 'cam_b_overhead_felt'
  | 'cam_c_split_or_dual'
  | 'cam_d_wide_establish';

/** Primary Stage 2.0 TV Camera Presets for the 4 locked cameras. */
export type StageCameraPreset =
  | 'iso_actor_0deg'
  | 'overhead_felt_action'
  | 'split_screen_duel'
  | 'master_establishing'
  | 'table_rail_pot_cam'
  | 'macro_card_reveal_cam'
  | Stage5ShotPreset;

export interface StageCameraViewportOptics {
  readonly fov: number;
  readonly position: readonly [number, number, number];
  readonly target: readonly [number, number, number];
  readonly pitchDegRange: readonly [number, number];
  readonly bokehStrength01: number;
  readonly subjectWidthFrac: number;
}

export interface StageCameraRigSpec {
  readonly preset: StageCameraPreset;
  readonly role: StageCameraRole;
  readonly blendMs: number;
  readonly portrait: StageCameraViewportOptics;
  readonly mobile_landscape: StageCameraViewportOptics;
  readonly desktop: StageCameraViewportOptics;
}

/**
 * Single Source of Truth for Phase 2 Stage 2.0 Locked TV Control-Room Cameras:
 * - Cam A (`iso_actor_0deg`): Straight-On 0° Active-Rival Iso w/ shallow-DOF bokeh (`60–70%` width Portrait, `~45%` Landscape/Desktop).
 * - Cam B (`overhead_felt_action`): Crisp Overhead PBR Felt strictly within `48°–62°` pitch (pairs cleanly w/ `~96×96` 0° Brass PiP).
 */
export const STAGE_2_CAMERA_RIG_CONTRACT: Readonly<{
  iso_actor_0deg: StageCameraRigSpec;
  overhead_felt_action: StageCameraRigSpec;
}> = {
  iso_actor_0deg: {
    preset: 'iso_actor_0deg',
    role: 'cam_a_iso_0deg',
    blendMs: 0,
    portrait: {
      fov: 33,
      position: [0.0, 0.56, 1.34],
      target: [0.0, 0.22, -0.44],
      pitchDegRange: [6, 20],
      bokehStrength01: 0.62,
      subjectWidthFrac: 0.66,
    },
    mobile_landscape: {
      fov: 29,
      position: [0.0, 0.55, 1.38],
      target: [0.0, 0.22, -0.44],
      pitchDegRange: [6, 20],
      bokehStrength01: 0.58,
      subjectWidthFrac: 0.45,
    },
    desktop: {
      fov: 28,
      position: [0.0, 0.56, 1.42],
      target: [0.0, 0.23, -0.44],
      pitchDegRange: [6, 20],
      bokehStrength01: 0.56,
      subjectWidthFrac: 0.45,
    },
  },
  overhead_felt_action: {
    preset: 'overhead_felt_action',
    role: 'cam_b_overhead_felt',
    blendMs: 0,
    portrait: {
      // Stage 5 C4 (`[BUG-C3-P0-14]` Velvet Noir 4P Old Maid side-pair chop FIX):
      // `visibleHalfW = 0.250m` (`pitch = 65.4 deg` in `[60, 68]`!) keeps 100% of `±0.203m` side pairs (outer edge `0.229m`)
      // >= 38px clear inside 448x998 Portrait while keeping `±0.174m` pucks & felt tight!
      fov: 42,
      position: [0.0, 1.34, 0.62],
      target: [0.0, 0.02, 0.015],
      pitchDegRange: [60, 68],
      bokehStrength01: 0.0,
      subjectWidthFrac: 0.94,
    },
    mobile_landscape: {
      // Stage 13 [U1-CAM-01 / U1-CAM-02]: Closer 68-75% viewport-width table framing on 915x412 Landscape (pitch = 60.9 deg in [60, 68]!)
      fov: 37.0,
      position: [0.0, 0.72, 0.36],
      target: [0.0, 0.02, -0.03],
      pitchDegRange: [60, 68],
      bokehStrength01: 0.0,
      subjectWidthFrac: 0.94,
    },
    desktop: {
      fov: 37.0,
      position: [0.0, 0.88, 0.44],
      target: [0.0, 0.02, -0.02],
      pitchDegRange: [60, 68],
      bokehStrength01: 0.0,
      subjectWidthFrac: 0.92,
    },
  },
};

export function resolveStageCameraRole(
  preset: DirectorShotPreset | null | undefined,
  opts?: { hasDualMonitors?: boolean },
): StageCameraRole {
  if (opts?.hasDualMonitors || preset === 'split_screen_duel') {
    return 'cam_c_split_or_dual';
  }
  switch (preset) {
    case 'iso_actor_0deg':
    case 'rival_pan_iso':
    case 'close_up_rival':
    case 'eyes_over_cards':
    case 'head_turn_pov':
    case 'calm_tell_closeup':
    case 'wsop_rail_holecam':
      return 'cam_a_iso_0deg';
    case 'overhead_felt_action':
    case 'overhead_set_showcase':
    case 'table_showcase_overhead':
    case 'showdown_overhead':
    case 'table_cam':
    case 'macro_felt':
    case 'table_focus':
    case 'table_rail_pot_cam':
    case 'macro_card_reveal_cam':
    case 'chip_rail_macro':
    case 'card_laydown_overhead':
    case 'war_4th_card_split':
      return 'cam_b_overhead_felt';
    case 'room_establisher_brief':
    default:
      return 'cam_d_wide_establish';
  }
}

export type DirectorExpressionKey =
  | 'idle'
  | 'blink'
  | 'gaze_hand'
  | 'gaze_table'
  | 'tell_signature'
  | 'sweat_pressure'
  | 'study_cards'
  | 'smug_win'
  | 'busted_groan'
  | 'shock_jolt';

export type DirectorActionKey =
  | 'reach_draw'
  | 'toss_play'
  | 'poker_peek'
  | 'poker_check'
  | 'poker_bet'
  | 'poker_fold'
  | 'tense_clutch'
  | 'win_cheer';

export type DirectorGazeTarget = 'player' | 'hand' | 'table' | 'pot';

export type RivalThinkingPhase = 'idle' | 'scanning_hand' | 'considering_card' | 'committing';

export type PokerSeatKey =
  | SeatCompass6Max
  | 'west'
  | 'north_west'
  | 'north_east'
  | 'east';

export interface DirectorGameplayBeat {
  type?: DirectorGameplayBeatType;
  /** Convenience alias for `type` (accepted by Director API callers). */
  beat?: DirectorGameplayBeatType;
  actorSeatOrId?: string;
  /** Convenience alias for `actorSeatOrId`. */
  actorSeat?: string;
  targetSeatOrId?: string;
  /** Convenience alias for `targetSeatOrId`. */
  targetSeat?: string;
  mascotId?: MascotId;
  intensity?: number;
  durationMs?: number;
  isQueenCard?: boolean;
  slotNormX?: number;
  allowCameraCue?: boolean;
  meta?: Record<string, unknown>;
}

export type SplitScreenMode = 'rival_vs_felt' | 'rival_vs_rival';

export type SplitScreenLayout = 'auto' | 'side_by_side' | 'stacked' | 'diagonal' | 'triptych';

/** Canonical normalized CSS-origin diagonal slash line (`x, y` from top-left in `[0..1]`). */
export interface DiagonalSplitCutLine {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/**
 * Canonical Stage 4 Diagonal Split-Screen slash lines aligned `0.0px` with BroadcastChrome's forged-brass SVG beam:
 *  - Portrait (`aspect < 1.0`): `(0, 0.49) -> (1, 0.41)`
 *  - Landscape / Desktop (`aspect >= 1.0`): `(0.54, 0) -> (0.46, 1)`
 */
export function getDefaultDiagonalCutLine(aspect: number): DiagonalSplitCutLine {
  if (aspect < 1.0) {
    return { x0: 0, y0: 0.49, x1: 1, y1: 0.41 };
  }
  return { x0: 0.54, y0: 0, x1: 0.46, y1: 1 };
}

/** Normalized CSS-origin viewport rect (`x, y` from top-left in `[0..1]`, matching BroadcastChrome / Mobile UI bezels 1:1). */
export interface NormalizedViewportRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Live WebGL2 scissor Picture-in-Picture reaction feed (`07` Go Fish / War / Poker bystander cam). */
export interface BroadcastPipFeedSpec {
  seatOrId: string;
  rectNorm: NormalizedViewportRect;
  label?: string;
  shallowDofBokeh?: boolean;
  /** Stage 3 Telephoto Headshot framing (`'front_0deg_headshot'` / `'headshot_telephoto'` = straight-on `0°` eyes at 38% from top) vs legacy `'bust'`. */
  framingMode?: 'front_0deg_headshot' | 'headshot_telephoto' | 'bust';
}

/** Live WebGL2 straight-on `0°` rival TV monitor scissor feed (`08`/`09` Go Fish / multi-rival target selection). */
export interface BroadcastMonitorFeedSpec {
  seatOrId: string;
  rectNorm: NormalizedViewportRect;
  label?: string;
  isSelected?: boolean;
  isTargetable?: boolean;
}

export interface ActiveMultiFeedLayoutState {
  splitLeftRect: NormalizedViewportRect | null;
  splitRightRect: NormalizedViewportRect | null;
  diagonalCutLineNorm?: DiagonalSplitCutLine | null;
  pipRect: NormalizedViewportRect | null;
  dualMonitorRects: NormalizedViewportRect[];
  activeSeatIds: string[];
  activeMascotIds: MascotId[];
}

export interface DirectorShotRequest {
  preset: DirectorShotPreset;
  focusSeatOrId?: string | PokerSeatKey;
  /** Optional shorthand alias for focusSeatOrId used by external directors */
  focusSeat?: string | PokerSeatKey;
  /** Split-screen duel layout: 'rival_vs_felt' (default, 2P climax / board) or 'rival_vs_rival' (AI vs AI face-off!). */
  splitMode?: SplitScreenMode;
  /** Explicit split orientation override: 'auto' (side_by_side Landscape/Desktop, stacked Portrait), 'side_by_side', 'stacked', or 'diagonal'. */
  splitLayout?: SplitScreenLayout;
  /** Optional normalized CSS-origin diagonal slash line (`x0,y0 -> x1,y1` in `[0..1]`) when `splitLayout === 'diagonal'`. */
  diagonalCutLineNorm?: DiagonalSplitCutLine;
  /** Optional pair of rival seats `[leftSeatOrId, rightSeatOrId]` for 3-Pane TV Triptych (`splitLayout === 'triptych'`). */
  triptychSeatIds?: [string, string];
  /** Dramatic TV Tungsten Spotlight Dimmer (`0..1`): dims outer venue `-42%` while snapping warm `3200K` spotlight onto felt + rival face! */
  spotlightDim01?: number;
  /** Secondary rival seat/id for Pane B when splitMode === 'rival_vs_rival'. */
  secondaryFocusSeatOrId?: string | PokerSeatKey;
  /** Seated Human Head-Turn POV: keep camera anchored at seated eyes and pivot lookAt cleanly left/right/down without swinging position. */
  gazePivotOnly?: boolean;
  /** True fixed-seated-eye Head-Turn POV mode (locks camera.position at human eyes; zero boom/orbit translation). */
  fixedEyeHeadTurn?: boolean;
  /** Explicit Head-Turn POV horizontal head yaw in radians (clamped to +-52 deg = +-0.908 rad). */
  headYawRad?: number;
  /** Explicit Head-Turn POV vertical head nod pitch in radians (clamped to [-0.34..+0.22] rad). */
  headPitchRad?: number;
  /** Biological subtle head-bank roll in radians (clamped strictly to +-1.2 deg = +-0.0209 rad). */
  headRollRad?: number;
  /** Keep felt/tabletop context in frame on North 1v1 / Portrait Hero turns (`iso_actor_0deg`). */
  preserveFeltContext?: boolean;
  /** Steep Above-Table table-only overhead override (hides flat background animal row via setOverheadPitchFeather(1.0)). */
  steepTableOnlyOverhead?: boolean;
  /** Shallow-DOF background bokeh emphasis for straight-on `0°` close-ups & split-screen duels. */
  shallowDofBokeh?: boolean;
  /** Explicit radial peripheral shallow-DOF bokeh strength (`0..1`; defaults to `0.62` on `iso_actor_0deg`, `0.0` on `overhead_felt_action`). */
  bokehStrength01?: number;
  /** Optional pre-action "in-the-tank" thinking hold metadata (`ms`) forwarded from 4-Beat TV Acting rhythm. */
  thinkingHoldMs?: number;
  yawOffsetRad?: number;
  pitchOffsetRad?: number;
  zoomFactor?: number;
  fov?: number;
  blendMs?: number;
  holdMs?: number;
}

export interface NormalizedDirectorShot {
  preset: DirectorShotPreset;
  focusSeatOrId: string | null;
  splitMode: SplitScreenMode;
  splitLayout: SplitScreenLayout;
  diagonalCutLineNorm: DiagonalSplitCutLine | null;
  triptychSeatIds: [string, string] | null;
  spotlightDim01: number;
  secondaryFocusSeatOrId: string | null;
  gazePivotOnly: boolean;
  fixedEyeHeadTurn: boolean;
  headYawRad: number;
  headPitchRad: number;
  headRollRad: number;
  preserveFeltContext: boolean;
  steepTableOnlyOverhead: boolean;
  shallowDofBokeh: boolean;
  bokehStrength01: number;
  thinkingHoldMs: number;
  yawOffsetRad: number;
  pitchOffsetRad: number;
  zoomFactor: number;
  fov: number | null;
  blendMs: number;
  holdMs: number;
}

export interface DirectorShotState {
  activePreset: DirectorShotPreset | null;
  isDirectorOwned: boolean;
  focusSeatOrId: string | null;
  splitMode?: SplitScreenMode;
  splitLayout?: SplitScreenLayout;
  diagonalCutLineNorm?: DiagonalSplitCutLine | null;
  triptychSeatIds?: [string, string] | null;
  spotlightDim01?: number;
  secondaryFocusSeatOrId?: string | null;
  gazePivotOnly?: boolean;
  fixedEyeHeadTurn?: boolean;
  headYawRad?: number;
  headPitchRad?: number;
  headRollRad?: number;
  preserveFeltContext?: boolean;
  steepTableOnlyOverhead?: boolean;
  shallowDofBokeh?: boolean;
  bokehStrength01?: number;
  thinkingHoldMs?: number;
  yawOffsetRad: number;
  pitchOffsetRad: number;
  zoomFactor: number;
  fov: number;
  holdUntilMs: number;
}

export interface DirectorAtmosphereMood {
  hearthFlare?: number;
  rainIntensity?: number;
  causticPulse?: number;
  spotlightFocus?: number;
  sunbeamWarmth?: number;
  tensionVignette?: number;
  durationMs?: number;
}

export interface ResolvedAtmosphereMood {
  hearthFlare: number;
  rainIntensity: number;
  causticPulse: number;
  spotlightFocus: number;
  sunbeamWarmth: number;
  tensionVignette: number;
}

export const DEFAULT_ATMOSPHERE_MOOD: Readonly<ResolvedAtmosphereMood> = {
  hearthFlare: 1.0,
  rainIntensity: 1.0,
  causticPulse: 1.0,
  spotlightFocus: 1.0,
  sunbeamWarmth: 1.0,
  tensionVignette: 0.0,
};

export interface DirectorSeatWorldAnchor {
  playerId: string;
  mascotId: MascotId;
  compass: 'north' | 'west' | 'east';
  seat6Max?: SeatCompass6Max;
  eyeWorldPos: [number, number, number];
  cardFanWorldPos: [number, number, number];
  rotY: number;
}

export interface BlackjackShoeVisualState {
  totalCards: number;
  remainingCards: number;
  cutCardDepthCards: number;
  dealerPeekingHoleCard: boolean;
  /** Monotonic Blackjack shoe counter incremented on reshuffle (clears stale sweep snapshots cleanly!). */
  shoeNumber?: number;
}

export interface BlackjackSplitHandVisual {
  handIndex: number; // 0..3
  betChips: number;
  cards: Card[];
  doubleDownCardId?: string;
  isActive?: boolean;
}

export interface ChipTransferSpec {
  from:
    | PokerSeatKey
    | 'main_pot'
    | 'pot'
    | 'dealer_tray'
    | 'house'
    | 'bj_hand_0'
    | 'bj_hand_1'
    | 'bj_hand_2'
    | 'bj_hand_3';
  to:
    | PokerSeatKey
    | 'main_pot'
    | 'pot'
    | 'dealer_tray'
    | 'house'
    | 'bj_hand_0'
    | 'bj_hand_1'
    | 'bj_hand_2'
    | 'bj_hand_3';
  amount: number;
  style?:
    | 'bet_slide'
    | 'all_in_splash'
    | 'pot_collect'
    | 'pot_sweep'
    | 'double_down'
    | 'blackjack_payout'
    | 'bj_wager'
    | 'bj_insurance'
    | 'bj_push'
    | 'bj_loss';
  /** Physical table tell sloppiness (0 = Shelldon/Hector laser-neat stack push; 1 = Gus messy bluff splash!). */
  tellSloppiness01?: number;
}

export interface BlackjackPayoutVisualEvent {
  seq: number;
  handIndex?: number;
  amount?: number;
  isBlackjack3To2?: boolean;
  /** Gameplay adapter compatibility fields (1:1 zero-glue alignment with PokerBlackjackSceneVisualBridge!) */
  seat?: PokerSeatKey;
  ratio?: '3:2' | '6:5' | '1:1' | 'push' | 'loss';
  netChips?: number;
}

export type StareDownTellType =
  | 'nervous_avert'
  | 'double_blink'
  | 'card_fidget'
  | 'calm_lock'
  | 'smug_slip'
  | 'hollywood_reverse_tell';

export interface PokerStareDownVisualState {
  targetSeatId?: string;
  targetCompass?: PokerSeatKey;
  mascotId?: MascotId;
  tellType: StareDownTellType;
  durationMs?: number;
}

export interface RiverSweatVisualState {
  card: Card;
  faceUp: boolean;
  squeezeProgress: number;
}

export interface BlackjackDoubleSqueezeVisualState {
  handIndex: number;
  cardId: string;
  progress01: number;
}

export interface ChipDragPreviewState {
  amountChips: number;
  dragProgress01: number;
  isAllIn?: boolean;
  handIndex?: number;
}

export interface SouthChipStackScreenAnchor {
  screenX: number;
  screenY: number;
  radiusPx: number;
  visible: boolean;
}

export interface BlackjackTablemateHandVisual {
  seatId: string;
  compass: 'west' | 'east' | 'west_near' | 'east_near' | 'west_far' | 'east_far';
  cards: Array<Card & { faceUp?: boolean }>;
  isActive?: boolean;
  totalLabel?: string;
  status?: string;
  /** Stage 10: Optional tablemate active chip wager rendered cleanly beneath their monitor-anchored felt card box! */
  betChips?: number;
}

/** Stage 10: Physical Gin Rummy Layoff card flight from defender hand onto knocker's matching felt meld! */
export interface GinLayoffFlightVisual {
  seq: number;
  card: Card;
  fromSeat: 'human' | 'cpu' | string;
  targetMeldIndex: number;
}

/** Stage 10: Optional additive Gin Rummy visual storytelling fields (supported on BOTH TableSceneVisualState & PokerBlackjackVisualState!). */
export interface GinRummyVisualExtras {
  ginMeldCardIds?: string[];
  ginMeldGroups?: string[][];
  ginUpcardExtendsMeld?: boolean;
  ginLayoffFlights?: GinLayoffFlightVisual[];
}

export interface PokerBlackjackVisualState {
  mode: 'inactive' | 'poker' | 'blackjack';
  dealerSeat?: PokerSeatKey;
  smallBlindSeat?: PokerSeatKey;
  bigBlindSeat?: PokerSeatKey;
  pokerPotChips?: number;
  pokerSidePots?: number[];
  seatBetChips?: Partial<Record<PokerSeatKey, number>>;
  seatStackChips?: Partial<Record<PokerSeatKey, number>>;
  communityCards?: Card[];
  /** South player's 2 Texas Hold'em hole cards rendered cleanly on the foreground felt with optional face-down 3D corner squeeze. */
  pokerHoleCards?: Array<Card & { faceUp?: boolean }>;
  holeCardSqueeze?: Record<string, number>;
  /** Current player's live Best-5 card IDs on Flop/Turn/River: subtle warm-gold micro-rim shimmer! */
  liveBestFiveCardIds?: string[];
  /** Exact 5 winning card IDs at Hold'em Showdown: physically elevates +16mm with warm gold rim halo while dimming non-winning cards! */
  winningFiveCardIds?: string[];
  /** Surviving rivals' 2 hole cards physically flipped face-up right in front of their 6-Max seats on the felt at Showdown! */
  revealedRivalHoleCards?: Partial<Record<PokerSeatKey, Array<Card & { faceUp?: boolean }>>>;
  /** Folded/mucked rival seats whose 2 face-down cards physically flick into the center muck bay! */
  muckedRivalSeats?: PokerSeatKey[];
  /** Winning seat key at Hold'em Showdown (drives curved 3D clay pot sweep across the baize into the winner's stack!). */
  potWinnerSeat?: PokerSeatKey | null;
  /** Active All-In seats (triggers dramatic multi-column cascading clay chip splash across the bet line!). */
  pokerAllInSeats?: PokerSeatKey[];
  /** Interactive 3D "Sweat the River" macro peel card during All-In runout! */
  riverSweatCard?: RiverSweatVisualState | null;
  /** 1-Tap Rabbit Hunt un-dealt Turn/River ethereal ghost-flip cards after an early fold! */
  rabbitHuntCards?: Card[];
  /** Casino Royale Stare-Down eye-read tell state (spotlight + physical rival tell performance!). */
  pokerStareDown?: PokerStareDownVisualState | null;
  /** Venue Table Heat tier (0=Cool, 1=Warm, 2=Hot, 3=On Fire): drives warm overhead lamp, hearth & gold bounce escalation! */
  tableHeatTier?: 0 | 1 | 2 | 3;
  /** Direct 3D South chip-stack forward-drag bet preview (slides live clay column + gold ALL-IN felt line glow!). */
  chipDragPreview?: ChipDragPreviewState | null;
  blackjackShoe?: BlackjackShoeVisualState;
  /** North dealer's Blackjack cards (upcard + face-down hole card with live corner peek lift). */
  blackjackDealerCards?: Array<{ card: Card; faceUp: boolean }>;
  /** West/East Blackjack tablemates' face-up hands rendered physically on the felt beside their chip wagers! */
  blackjackTablemateHands?: BlackjackTablemateHandVisual[];
  blackjackSplitHands?: BlackjackSplitHandVisual[];
  /** Interactive sideways 90-deg Blackjack Double-Down face-down peel state! */
  blackjackDoubleSqueeze?: BlackjackDoubleSqueezeVisualState | null;
  blackjackInsuranceActive?: boolean;
  /** Stage 11 (`step_92`): Active 21+3 side-bet chips (`> 0` reveals the brushed-brass 21+3 diamond + live side-bet chip cleanly beside the gold bet circle; `0` hides empty diamond!). */
  blackjackSideBet21Plus3Chips?: number;
  /** Monotonic Blackjack payout event driving physical 3D Dealer-to-Player winning clay chip flights (3:2 / 1:1 / loss rake)! */
  blackjackPayoutEvent?: BlackjackPayoutVisualEvent | null;
  /** Seats that busted out (`$0` in Poker) or cleared early (Old Maid): brief bust reaction then vacate seat cleanly! */
  departedSeatKeys?: PokerSeatKey[];
  /** Player IDs that have departed the table cleanly (vacates chair — zero frozen empty-handed mannequins!). */
  departedPlayerIds?: string[];
  /** Stage 9: Live unprojected Studio Monitor bezel felt world-position + normalized screen X for bezel-break physics & cross-monitor eye-gaze. */
  handUpgradedThisStreet?: boolean;
  /** Stage 9: Optional explicit WSOP aggressor-first Showdown reveal order matching Gameplay `revealQueue` (accepts compass or seatId). */
  showdownRevealOrder?: Array<PokerSeatKey | string>;
  /** Stage 9: Optional monotonic incremental chip-launch event (`betDeltaChips`) from acting rival monitor bezel to Pot. */
  lastChipLaunch?: {
    seq: number;
    seatId: string;
    compass?: PokerSeatKey | string;
    kind?: string;
    betDeltaChips: number;
    streetTotalChips?: number;
    potAfterChips?: number;
    splashStyle?: string;
  } | null;
  /** Stage 9: Optional monotonic fold-muck event launching 2 face-down cards from folding monitor bezel into center muck bay. */
  lastFoldMuck?: {
    seq: number;
    seatId: string;
    compass?: PokerSeatKey | string;
  } | null;
  /** Stage 9: Optional monotonic check-tap event triggering double-nod + warm felt check ripple beneath acting monitor bezel. */
  lastCheckSeat?: {
    seq: number;
    seatId: string;
    compass?: PokerSeatKey | string;
  } | null;
  /** Actionable matching Hero card IDs to rim-glow gold during Go Fish asks / target picks (`07`–`09`). */
  highlightMatchingCardIds?: string[];
  /** Stage 10: Optional monotonic Push chip tap-back sequence (or use `blackjackPayoutEvent.ratio === 'push'`)! */
  blackjackPushSeq?: number;
  /** Stage 10: Optional Gin Rummy visual storytelling fields (also read directly off TableSceneVisualState). */
  ginMeldCardIds?: string[];
  ginMeldGroups?: string[][];
  ginUpcardExtendsMeld?: boolean;
  ginLayoffFlights?: GinLayoffFlightVisual[];
}

export interface MonitorWorldAnchor {
  worldPos: [number, number, number];
  screenNormX: number;
  seatKey: string;
  playerId: string;
  mascotId?: MascotId | null;
}

export interface FeltGhostSlipSpec {
  card?: Card;
  label: string;
  worldPos?: [number, number, number];
  durationMs?: number;
}

export type LobbySpatialTargetKind = 'rival' | 'window_venue' | 'deck_tuck_box';

export interface XRayTableSnapshot {
  discardTop?: Card | null;
  meldsBySeat?: Record<string, Card[][]>;
  deadwoodBySeat?: Record<string, Card[]>;
  layoffCardIds?: string[];
  humanCount?: number;
  rivalCount?: number;
  stackCountsBySeat?: Record<string, number>;
  warClash?: {
    humanCard?: Card | null;
    cpuCard?: Card | null;
    winnerId?: string | null;
    wasWar?: boolean;
    warDepth?: number;
    burnedCards?: Card[];
    potSize?: number;
    roundNumber?: number;
  } | null;
}

export interface LobbySpatialAnchor {
  kind: LobbySpatialTargetKind;
  screenX: number;
  screenY: number;
  normX: number;
  normY: number;
  radiusPx: number;
  label: string;
}

export interface DecisionBeatLensSpec {
  fovDeltaDeg?: number;
  hoverYawRad?: number;
  breathingScale?: number;
  heatIntensity01?: number;
  oldMaidHoverTension01?: number;
  hoverSeatOrId?: string | null;
}

export interface DirectorVisualApi {
  readonly version: '2.0';
  setShot(req: DirectorShotRequest): DirectorShotState;
  /** Alias forwarding to setShot(req) for external director compatibility */
  transitionToShot?(req: DirectorShotRequest): DirectorShotState;
  releaseCamera(blendMs?: number): void;
  getShotState(): DirectorShotState;
  getSeatAnchors(): DirectorSeatWorldAnchor[];
  triggerVictorySpectacle?(plan: VictoryCelebrationPlan | null): void;
  triggerRivalExpression(
    seatOrId: string,
    expressionKey: DirectorExpressionKey,
    durationMs?: number,
  ): boolean;
  triggerRivalAction(
    seatOrId: string,
    actionKey: DirectorActionKey,
    durationMs?: number,
  ): boolean;
  setRivalGaze(seatOrId: string, target: DirectorGazeTarget | null): boolean;
  triggerOldMaidHoverTell(
    playerIdOrMascot: string,
    isQueenCard: boolean,
    intensity?: number,
    slotNormX?: number,
  ): boolean;
  dispatchBeat(beat: DirectorGameplayBeat): void;
  setAtmosphereMood(mood: DirectorAtmosphereMood): ResolvedAtmosphereMood;
  resetAtmosphereMood(): ResolvedAtmosphereMood;
  getAtmosphereMood(): ResolvedAtmosphereMood;
  syncPokerBlackjackVisuals(state: PokerBlackjackVisualState | null): void;
  triggerChipTransfer?(spec: ChipTransferSpec): void;
  triggerBlackjackDiscardSweep?(): void;
  triggerBlackjackReshuffleCeremony?(): void;
  getBlackjackShoeMouthWorldPos?(): [number, number, number];
  /** Casino Royale Stare-Down eye-read spotlight + physical rival tell performance! */
  triggerStareDown?(
    seatOrId: string,
    tellType: StareDownTellType,
    durationMs?: number,
  ): boolean;
  releaseStareDown?(): void;
  /** 1-Tap Rabbit Hunt ethereal flip of un-dealt Turn/River board cards! */
  triggerRabbitHunt?(cards: Card[]): void;
  /** Direct 3D South chip-stack forward drag preview + glowing gold ALL-IN bet line! */
  setChipDragPreview?(preview: ChipDragPreviewState | null): void;
  getSouthChipStackScreenAnchor?(): SouthChipStackScreenAnchor | null;
  setTableHeatTier?(tier: 0 | 1 | 2 | 3): void;
  /** Physical double-tap felt Check concentric warm-gold micro-ripple! */
  triggerFeltCheckTap?(normX?: number, normY?: number): void;
  /** Physical hole-card forward fold/muck flick (or rubbery free-check guard bounce-back!). */
  triggerHoleCardFoldFlick?(bounceBackFreeCheck?: boolean): void;
  triggerRiffleShuffleCut(durationMs?: number): void;
  setHoleCardSqueeze(cardId: string, amount01: number): void;
  clearHoleCardSqueezes(): void;
  // --- v2.0 Mobile-First Broadcast Cinematography & Card-Theater API ---
  setTableCamActive(active: boolean, locked?: boolean, blendMs?: number): void;
  isTableCamActive(): boolean;
  isTableCamLocked(): boolean;
  setFeltTacticalBloom(active: boolean): void;
  triggerCameraMicroJolt(px?: number, ms?: number): void;
  triggerVenueColdOpen(worldId?: WorldId, onComplete?: () => void): void;
  cancelVenueColdOpen(): void;
  setRivalTurnHandDip(active: boolean): void;
  setRivalThinkingFidget(seatOrId: string, intensity01: number, falsePull?: boolean): boolean;
  triggerBystanderReaction(
    seatOrId: string,
    expr: DirectorExpressionKey,
    delayMs?: number,
    durationMs?: number,
  ): boolean;
  triggerTabletopSlamImpulse(intensity01: number): void;
  setPileSplayInspect(stackId: string | null): void;
  triggerHeroPickupPeel(
    card: Card,
    fromEndpoint: CardFlightEndpoint | [number, number, number] | string,
    durationMs?: number,
  ): void;
  triggerWarSpoilsDominoFlip(cards: Card[], stolenRoyalIds: string[], durationMs?: number): void;
  setCrazyEightsBaizeWatermark(suit: Suit | null): void;
  /** Alias forwarding to setCrazyEightsBaizeWatermark(suit) for external director compatibility */
  setActiveWildSuit?(suit: Suit | null): void;
  triggerFeltGhostSlip(spec: FeltGhostSlipSpec): void;
  // --- v2.0 Phase 2 Second-0 Living Lobby & Spatial Tap Targets ---
  setLobbyPreviewRival(mascotId: MascotId): void;
  getLobbySpatialAnchors(): LobbySpatialAnchor[];
  onLobbySpatialTap(cb: ((kind: LobbySpatialTargetKind) => void) | null): void;
  triggerLobbyDealTransition(gameId: GameId, onComplete?: () => void): void;
  // --- Cycle 2 Polish APIs: Global 4-Color Suits, Explicit Showdown Hand Hide & Live X-Ray 3D Scrub ---
  setFourColorSuits?(enabled: boolean): void;
  setHandVisible?(visible: boolean): void;
  setXRayTableSnapshot?(snapshot: XRayTableSnapshot | null): void;
  // --- Living AI Presence, WSOP Poker-TV Steadicam & Direct Thumb-Drag Camera APIs ---
  setRivalThinkingState?(
    seatOrId: string,
    phase: RivalThinkingPhase,
    opts?: { falsePull?: boolean; candidateSlot?: number },
  ): boolean;
  /** Convenience alias consumed by ClassicsApp (`src/main.ts`) */
  setRivalThinkingPhase?(seatOrId: string, phase: RivalThinkingPhase): boolean;
  setBystanderWatchTarget?(target: BystanderWatchTarget | null): void;
  triggerPlayerLaydownFollow?(durationMs?: number): void;
  applyThumbCameraDrag?(dxPx: number, dyPx: number): void;
  releaseThumbCameraDrag?(velXPxPerSec?: number, velYPxPerSec?: number): void;
  setSteadicamEnabled?(enabled: boolean): void;
  setDecisionBeatLensOffset?(
    specOrFovDeltaDeg: DecisionBeatLensSpec | number | null,
    hoverYawRad?: number,
    breathingScale?: number,
  ): void;
  // --- North Star v2.5 Multi-Viewport TV Feeds (up to 3-Up Studio Monitors), Empty-Chair Seat Departure & VO Lip-Sync APIs ---
  setPipFeed?(spec: BroadcastPipFeedSpec | null): void;
  setDualMonitorFeeds?(feeds: BroadcastMonitorFeedSpec[] | null): void;
  /** Stage 4 alias supporting 1..3 straight-on 0-deg Studio Monitor feeds (3P Dual + 4P 3-Up!). */
  setMonitorFeeds?(feeds: BroadcastMonitorFeedSpec[] | null): void;
  getActiveMultiFeedLayout?(): ActiveMultiFeedLayoutState;
  /** Exact rival playerIds currently visible in the main camera pass (for hard Zero-Duplicate PiP law). */
  getVisibleMainPassSeatIds?(): string[];
  setSeatDeparted?(
    seatOrId: string,
    departed: boolean,
    opts?: { bustReactionMs?: number },
  ): boolean;
  setHighlightedHeroCardIds?(cardIds: string[] | null): void;
  /** Live zero-GC Audio VO RMS provider (`getActiveVocalEnvelope(mascotId) -> 0..1`) driving seamless jaw/muzzle talk bounce. */
  setVocalEnvelopeProvider?(provider: ((mascotId?: MascotId) => number) | null): void;
  setRivalVocalEnvelope?(seatOrId: string, amplitude01: number): void;
  // --- Stage 5 Candidate #4 Superstar Wave Pillars (`Plates 19–22`): Clutch Mode, Slow-Mo Flip, Pot Sweep, Rival Temperament & Table Emotes ---
  /** Pillar 1 (`Plate 21`): Smoothly dims room ambient/perimeter (-35%) while slamming warm golden overhead spotlight (+38%) & 0-deg rival rim! */
  setClutchSpotlight?(level01: number): void;
  /** Pillar 1 (`Plate 21`): Lifts deciding River / War-4th / BJ-hole card +26mm w/ golden edge rim glow for `holdMs` (default 450ms), then snaps onto felt + micro-jolt! */
  triggerSlowMoCardFlip?(cardId: string, holdMs?: number): void;
  /** Pillar 1 (`Plate 22`): Physically arcs center clay pot chip stack across baize directly toward `seatId` on Result Stage Beat 2! */
  triggerPotSweepToSeat?(seatId: string): void;
  /** Pillar 2 (`Plate 21`): Subtle 3D shader/cadence psychology cue (`tilted`: warm cheek flush + sharper breath; `ice_cold`: cool crisp rim + poised stillness). */
  setRivalTemperament?(seatId: string, state: RivalTemperamentState): void;
  /** Pillar 4 (`Plate 21`): Immediate species-authentic 3D visual reaction across all seated rivals to silent physical player table emotes! */
  triggerRivalEmoteReaction?(emote: PlayerTableEmoteId): void;
  // --- Stage 6 Gameplay Clarity, Human Tempo & Tactile $30 Fun-Factor APIs (`+0` draws!) ---
  /** Stage 6 #1: Luminous decaying golden arrival highlight rim (`1.1–1.4s`) + gentle settle lift on just-played / winning / transferred cards! */
  highlightRecentCardIds?(
    cardIds: readonly string[] | null,
    opts?: { durationMs?: number; tone?: StageArrivalHighlightTone },
  ): void;
  /** Stage 6 #2: Organic pre-action human thinking body language (onset blink, downward card-fan glance, curious head-tilt & weight shift). */
  onRivalThinkingStart?(seatOrId: string, durationMs?: number): boolean;
  /** Stage 6 #2: Smooth look-up toward target/felt & decisive micro-nod as the active rival releases their card or action. */
  onRivalActionRelease?(seatOrId: string, targetSeatOrFelt?: string | 'felt' | 'player'): boolean;
  /** Stage 6 #3: Zero-extra-draw-call felt pulse, warm spotlight swell & tactile micro-jolt for big tabletop moments. */
  triggerImpactMicroJuice?(kind: StageImpactJuiceKind, opts?: { x?: number; z?: number; intensity?: number }): void;
  // --- Stage 9 Rock-Steady Physical Storytelling & Bezel-Break APIs (`+0` draws, `+0 KB`) ---
  /** Returns live camera-unprojected felt world coordinates `[x, y, z]` right below `seatOrId`'s active Studio Monitor bezel (or null if unmounted). */
  getMonitorFeltWorldPos?(seatOrId: string): [number, number, number] | null;
  /** Fires a crisp 950ms staggered `+7mm` warm-gold Best-5 Hand-Ignition wave across upgraded board + hole cards (`+0` draws!). */
  triggerHandUpgradePulse?(cardIds: readonly string[], durationMs?: number): void;
  /** Triggers subtle double-nod check reaction + warm tactile felt double-ripple beneath the checking rival's monitor bezel. */
  triggerRivalCheckTap?(seatOrId: string): boolean;
  /** Arms the golden apex flash burst (`MATCH! GO AGAIN`) on the next Ocean Pond draw flying into `seatOrId`'s monitor! */
  triggerPondDrawWishFlash?(seatOrId: string): void;
}

declare global {
  interface Window {
    __CLASSICS_DIRECTOR__?: DirectorVisualApi;
  }
}

function clampFinite(value: number | undefined, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

export function normalizePokerSeatKey(key: PokerSeatKey): SeatCompass6Max {
  const k = typeof key === 'string' ? key.trim().toLowerCase() : '';
  switch (k) {
    case 'south':
    case 'human':
    case 'hero':
    case 'player':
    case 'you':
      return 'south';
    case 'west':
    case 'west_near':
      return 'west_near';
    case 'north_west':
    case 'northwest':
    case 'west_far':
      return 'west_far';
    case 'north_east':
    case 'northeast':
    case 'east_far':
      return 'east_far';
    case 'east':
    case 'east_near':
      return 'east_near';
    case 'north':
    case 'dealer':
    case 'house':
    case 'banker':
      return 'north';
    default:
      return key as SeatCompass6Max;
  }
}

export function clampAtmosphereMood(
  mood?: Partial<DirectorAtmosphereMood> | null,
): ResolvedAtmosphereMood {
  if (!mood) return { ...DEFAULT_ATMOSPHERE_MOOD };
  return {
    hearthFlare: clampFinite(mood.hearthFlare, DEFAULT_ATMOSPHERE_MOOD.hearthFlare, 0.2, 2.2),
    rainIntensity: clampFinite(mood.rainIntensity, DEFAULT_ATMOSPHERE_MOOD.rainIntensity, 0.15, 2.4),
    causticPulse: clampFinite(mood.causticPulse, DEFAULT_ATMOSPHERE_MOOD.causticPulse, 0.2, 2.2),
    spotlightFocus: clampFinite(mood.spotlightFocus, DEFAULT_ATMOSPHERE_MOOD.spotlightFocus, 0.35, 2.0),
    sunbeamWarmth: clampFinite(mood.sunbeamWarmth, DEFAULT_ATMOSPHERE_MOOD.sunbeamWarmth, 0.25, 2.0),
    tensionVignette: clampFinite(mood.tensionVignette, DEFAULT_ATMOSPHERE_MOOD.tensionVignette, 0.0, 1.0),
  };
}

const PRESET_DEFAULTS: Readonly<
  Record<
    DirectorShotPreset,
    { yaw: number; pitch: number; zoom: number; blendMs: number; fov?: number }
  >
> = {
  establishing: { yaw: 0.0, pitch: 0.04, zoom: 1.14, blendMs: 650 },
  seated: { yaw: 0.0, pitch: -0.06, zoom: 0.94, blendMs: 420 },
  close_up_rival: { yaw: 0.0, pitch: -0.09, zoom: 0.72, blendMs: 380 },
  showdown_overhead: { yaw: 0.0, pitch: 0.16, zoom: 1.06, blendMs: 420 },
  table_focus: { yaw: 0.0, pitch: 0.14, zoom: 0.84, blendMs: 380 },
  dramatic_low: { yaw: 0.08, pitch: -0.15, zoom: 0.82, blendMs: 460, fov: 39 },
  orbit: { yaw: 0.26, pitch: 0.02, zoom: 1.04, blendMs: 620 },
  eyes_over_cards: { yaw: 0.0, pitch: -0.04, zoom: 0.72, blendMs: 320 },
  table_cam: { yaw: 0.0, pitch: 0.34, zoom: 1.0, blendMs: 240 },
  macro_felt: { yaw: 0.0, pitch: -0.18, zoom: 0.70, blendMs: 300 },
  cold_open: { yaw: 0.0, pitch: 0.06, zoom: 1.12, blendMs: 420 },
  whip_pan_chain: { yaw: 0.19, pitch: -0.04, zoom: 0.82, blendMs: 180 },
  rail_left: { yaw: 0.0, pitch: 0.0, zoom: 1.0, blendMs: 420 },
  rail_right: { yaw: 0.0, pitch: 0.0, zoom: 1.0, blendMs: 420 },
  table_showcase_overhead: { yaw: 0.0, pitch: 0.0, zoom: 1.0, blendMs: 420 },
  cross_table_cam: { yaw: 0.0, pitch: 0.0, zoom: 1.0, blendMs: 420 },
  classic_seated: { yaw: 0.0, pitch: 0.0, zoom: 1.0, blendMs: 360 },
  // North Star Dead-Level x = 0 Primary & 6-Max Framing (zero crooked diagonal yaw skew!)
  player_ots: { yaw: 0.0, pitch: 0.0, zoom: 1.0, blendMs: 0 },
  side_duel_angle: { yaw: 0.0, pitch: 0.0, zoom: 1.0, blendMs: 0 },
  rival_pan_iso: { yaw: 0.0, pitch: 0.0, zoom: 1.0, blendMs: 480 },
  overhead_set_showcase: { yaw: 0.0, pitch: 0.0, zoom: 1.0, blendMs: 0 },
  master_establishing: { yaw: 0.0, pitch: 0.0, zoom: 1.0, blendMs: 0 },
  split_screen_duel: { yaw: 0.0, pitch: 0.0, zoom: 1.0, blendMs: 0 },
  // Phase 2 Stage 2.0 Locked TV Control-Room Presets (hard program-bus cuts, zero crane swing!) + Natural Eye-Anchored Head-Turn POV
  iso_actor_0deg: { yaw: 0.0, pitch: 0.0, zoom: 1.0, blendMs: 0 },
  overhead_felt_action: { yaw: 0.0, pitch: 0.0, zoom: 1.0, blendMs: 0 },
  head_turn_pov: { yaw: 0.0, pitch: 0.0, zoom: 1.0, blendMs: 420 },
  table_rail_pot_cam: { yaw: 0.0, pitch: 0.0, zoom: 1.0, blendMs: 0 },
  macro_card_reveal_cam: { yaw: 0.0, pitch: 0.0, zoom: 1.0, blendMs: 0 },
  // Stage 5 AAA Broadcast Presets
  chip_rail_macro: { yaw: 0.0, pitch: 0.0, zoom: 1.0, blendMs: 0 },
  card_laydown_overhead: { yaw: 0.0, pitch: 0.0, zoom: 1.0, blendMs: 0 },
  war_4th_card_split: { yaw: 0.0, pitch: 0.0, zoom: 1.0, blendMs: 0 },
  room_establisher_brief: { yaw: 0.0, pitch: 0.0, zoom: 1.0, blendMs: 0 },
  calm_tell_closeup: { yaw: 0.0, pitch: 0.0, zoom: 1.0, blendMs: 0 },
  wsop_rail_holecam: { yaw: 0.0, pitch: 0.0, zoom: 1.0, blendMs: 0 },
};

export function clampNormalizedViewportRect(rect: NormalizedViewportRect): NormalizedViewportRect {
  const x = clampFinite(rect.x, 0, 0, 0.96);
  const y = clampFinite(rect.y, 0, 0, 0.96);
  const w = clampFinite(rect.w, 0.2, 0.04, 1 - x);
  const h = clampFinite(rect.h, 0.2, 0.04, 1 - y);
  return { x, y, w, h };
}

/**
 * Hard Zero-Duplicate Character Guard across ALL concurrent WebGL2 scissor feeds
 * (`splitLeft !== splitRight`, `pip !== mainFocus`, `dual[0] !== dual[1]`, checking BOTH seatId AND mascotId!).
 */
export function deduplicateMultiFeedSeats<
  T extends { seatId: string; mascotId?: MascotId | string | null },
>(
  candidates: readonly T[],
  exclude?: readonly { seatId?: string | null; mascotId?: MascotId | string | null }[],
): T[] {
  const usedSeats = new Set<string>();
  const usedMascots = new Set<string>();
  if (exclude) {
    for (const ex of exclude) {
      if (ex.seatId) usedSeats.add(String(ex.seatId).toLowerCase());
      if (ex.mascotId) usedMascots.add(String(ex.mascotId).toLowerCase());
    }
  }
  const out: T[] = [];
  for (const item of candidates) {
    const sKey = String(item.seatId || '').toLowerCase();
    const mKey = item.mascotId ? String(item.mascotId).toLowerCase() : '';
    if (!sKey || usedSeats.has(sKey)) continue;
    if (mKey && usedMascots.has(mKey)) continue;
    usedSeats.add(sKey);
    if (mKey) usedMascots.add(mKey);
    out.push(item);
  }
  return out;
}

export function normalizeDirectorShotRequest(req: DirectorShotRequest): NormalizedDirectorShot {
  const preset: DirectorShotPreset = DIRECTOR_SHOT_PRESETS.includes(req.preset)
    ? req.preset
    : 'seated';
  const def = PRESET_DEFAULTS[preset];
  // Enforce safe 2.5D stop-motion yaw cones on whip_pan_chain (<= +-14 deg West/East, <= +-16 deg North)
  const maxYaw = preset === 'whip_pan_chain' ? 0.28 : 0.72;
  const splitLayout: SplitScreenLayout =
    req.splitLayout === 'side_by_side' ||
    req.splitLayout === 'stacked' ||
    req.splitLayout === 'diagonal' ||
    req.splitLayout === 'triptych'
      ? req.splitLayout
      : 'auto';
  const triptychSeatIds: [string, string] | null =
    Array.isArray(req.triptychSeatIds) && req.triptychSeatIds.length >= 2 && req.triptychSeatIds[0] && req.triptychSeatIds[1]
      ? [String(req.triptychSeatIds[0]), String(req.triptychSeatIds[1])]
      : null;
  const spotlightDim01 = clampFinite(req.spotlightDim01, 0, 0, 1);
  const diagonalCutLineNorm: DiagonalSplitCutLine | null =
    req.diagonalCutLineNorm &&
    typeof req.diagonalCutLineNorm.x0 === 'number' &&
    typeof req.diagonalCutLineNorm.y0 === 'number' &&
    typeof req.diagonalCutLineNorm.x1 === 'number' &&
    typeof req.diagonalCutLineNorm.y1 === 'number'
      ? {
          x0: clampFinite(req.diagonalCutLineNorm.x0, 0, 0, 1),
          y0: clampFinite(req.diagonalCutLineNorm.y0, 0.49, 0, 1),
          x1: clampFinite(req.diagonalCutLineNorm.x1, 1, 0, 1),
          y1: clampFinite(req.diagonalCutLineNorm.y1, 0.41, 0, 1),
        }
      : null;
  const shallowDofBokeh =
    preset === 'iso_actor_0deg' || preset === 'calm_tell_closeup'
      ? req.shallowDofBokeh !== false
      : Boolean(req.shallowDofBokeh);
  const defaultBokeh =
    preset === 'iso_actor_0deg' || preset === 'calm_tell_closeup'
      ? shallowDofBokeh
        ? 0.62
        : 0.0
      : preset === 'overhead_felt_action' ||
          preset === 'card_laydown_overhead' ||
          preset === 'war_4th_card_split'
        ? 0.0
        : shallowDofBokeh
          ? 0.45
          : 0.0;
  return {
    preset,
    focusSeatOrId: req.focusSeatOrId ? String(req.focusSeatOrId) : req.focusSeat ? String(req.focusSeat) : null,
    splitMode: req.splitMode === 'rival_vs_rival' ? 'rival_vs_rival' : 'rival_vs_felt',
    splitLayout,
    diagonalCutLineNorm,
    triptychSeatIds,
    spotlightDim01,
    secondaryFocusSeatOrId: req.secondaryFocusSeatOrId ? String(req.secondaryFocusSeatOrId) : null,
    gazePivotOnly: Boolean(req.gazePivotOnly || req.fixedEyeHeadTurn || preset === 'head_turn_pov'),
    fixedEyeHeadTurn: Boolean(req.fixedEyeHeadTurn || preset === 'head_turn_pov'),
    headYawRad: clampFinite(req.headYawRad, 0, -0.58, 0.58),
    headPitchRad: clampFinite(req.headPitchRad, 0, -0.34, 0.22),
    headRollRad: clampFinite(req.headRollRad, 0, -0.02095, 0.02095),
    preserveFeltContext: Boolean(req.preserveFeltContext),
    steepTableOnlyOverhead: Boolean(
      req.steepTableOnlyOverhead !== undefined
        ? req.steepTableOnlyOverhead
        : preset === 'overhead_felt_action' ||
            preset === 'card_laydown_overhead' ||
            preset === 'war_4th_card_split',
    ),
    shallowDofBokeh,
    bokehStrength01: clampFinite(req.bokehStrength01, defaultBokeh, 0.0, 1.0),
    thinkingHoldMs: Math.round(clampFinite(req.thinkingHoldMs, 0, 0, 10000)),
    yawOffsetRad: clampFinite(req.yawOffsetRad, def.yaw, -maxYaw, maxYaw),
    pitchOffsetRad: clampFinite(req.pitchOffsetRad, def.pitch, -0.24, 0.42),
    zoomFactor: clampFinite(req.zoomFactor, def.zoom, 0.62, 1.42),
    fov:
      typeof req.fov === 'number' && Number.isFinite(req.fov)
        ? Math.max(26, Math.min(72, req.fov))
        : def.fov ?? null,
    blendMs: Math.round(clampFinite(req.blendMs, def.blendMs, 0, 3000)),
    holdMs: Math.round(clampFinite(req.holdMs, 0, 0, 15000)),
  };
}

export interface DirectorBeatActionPlan {
  expression?: DirectorExpressionKey;
  expressionDurationMs?: number;
  action?: DirectorActionKey;
  actionDurationMs?: number;
  gaze?: DirectorGazeTarget;
  triggerRiffleShuffle?: boolean;
  riffleDurationMs?: number;
  mood?: DirectorAtmosphereMood;
  cameraCue?: DirectorShotRequest;
}

/**
 * Pure deterministic choreographer mapping the 13 shared DirectorGameplayBeat types
 * into synchronized visual beats (zero side effects — directly unit-testable!).
 */
export function resolveDirectorBeatPlan(beat: DirectorGameplayBeat): DirectorBeatActionPlan {
  const beatType = beat.type ?? beat.beat;
  const actorSeatOrId = beat.actorSeatOrId ?? beat.actorSeat;
  const targetSeatOrId = beat.targetSeatOrId ?? beat.targetSeat;
  const intensity = clampFinite(beat.intensity, 1.0, 0.15, 1.5);
  const dur = (base: number) =>
    typeof beat.durationMs === 'number' && Number.isFinite(beat.durationMs)
      ? Math.max(150, Math.round(beat.durationMs))
      : base;

  switch (beatType) {
    case 'rival_draw':
      return {
        action: 'reach_draw',
        actionDurationMs: dur(440),
        gaze: 'table',
      };
    case 'rival_play':
      return {
        action: 'toss_play',
        actionDurationMs: dur(440),
        gaze: 'table',
      };
    case 'old_maid_hover_tell':
      return {
        expression: beat.isQueenCard ? 'tell_signature' : 'gaze_hand',
        expressionDurationMs: dur(650),
        gaze: 'hand',
        mood: beat.isQueenCard
          ? { tensionVignette: Math.min(0.45, 0.25 * intensity), spotlightFocus: 1.15, durationMs: 900 }
          : undefined,
      };
    case 'big_score_or_book':
      return {
        expression: 'smug_win',
        expressionDurationMs: dur(1300),
        gaze: 'player',
        mood: {
          hearthFlare: 1.0 + 0.35 * intensity,
          sunbeamWarmth: 1.0 + 0.28 * intensity,
          spotlightFocus: 1.0 + 0.22 * intensity,
          causticPulse: 1.0 + 0.30 * intensity,
          durationMs: dur(1600),
        },
      };
    case 'caught_old_maid':
      return {
        expression: 'shock_jolt',
        expressionDurationMs: dur(1650),
        gaze: 'hand',
        mood: {
          tensionVignette: Math.min(0.75, 0.55 * intensity),
          spotlightFocus: 1.28,
          rainIntensity: 1.0 + 0.45 * intensity,
          durationMs: dur(1900),
        },
        cameraCue: beat.allowCameraCue
          ? {
              preset: 'close_up_rival',
              focusSeatOrId: actorSeatOrId,
              blendMs: 360,
              holdMs: dur(1500),
            }
          : undefined,
      };
    case 'hearts_queen_drop':
      return {
        expression: 'shock_jolt',
        expressionDurationMs: dur(1600),
        action: 'toss_play',
        actionDurationMs: 420,
        gaze: 'table',
        mood: {
          tensionVignette: Math.min(0.82, 0.62 * intensity),
          spotlightFocus: 1.38,
          hearthFlare: 1.45,
          rainIntensity: 1.55,
          causticPulse: 1.48,
          durationMs: dur(2100),
        },
        cameraCue: beat.allowCameraCue
          ? {
              preset: 'dramatic_low',
              focusSeatOrId: targetSeatOrId ?? actorSeatOrId,
              blendMs: 380,
              holdMs: dur(1600),
            }
          : undefined,
      };
    case 'gin_knock':
      return {
        expression: 'smug_win',
        expressionDurationMs: dur(1500),
        action: 'poker_check',
        actionDurationMs: 460,
        gaze: 'table',
        mood: {
          spotlightFocus: 1.32,
          hearthFlare: 1.32,
          sunbeamWarmth: 1.25,
          tensionVignette: 0.28,
          durationMs: dur(1800),
        },
        cameraCue: beat.allowCameraCue
          ? { preset: 'table_focus', blendMs: 360, holdMs: dur(1500) }
          : undefined,
      };
    case 'undercut':
      return {
        expression: 'busted_groan',
        expressionDurationMs: dur(1700),
        gaze: 'table',
        mood: {
          tensionVignette: 0.48,
          spotlightFocus: 1.36,
          hearthFlare: 1.50,
          durationMs: dur(2000),
        },
        cameraCue: beat.allowCameraCue
          ? {
              preset: 'close_up_rival',
              focusSeatOrId: actorSeatOrId,
              blendMs: 360,
              holdMs: dur(1600),
            }
          : undefined,
      };
    case 'shoot_the_moon':
      return {
        expression: 'shock_jolt',
        expressionDurationMs: dur(2200),
        gaze: 'player',
        mood: {
          hearthFlare: 1.75,
          causticPulse: 1.75,
          sunbeamWarmth: 1.55,
          spotlightFocus: 1.55,
          tensionVignette: 0.55,
          durationMs: dur(2600),
        },
        cameraCue: beat.allowCameraCue
          ? { preset: 'dramatic_low', blendMs: 420, holdMs: dur(2200) }
          : undefined,
      };
    case 'hand_showdown_start':
      return {
        gaze: 'table',
        mood: {
          spotlightFocus: 1.24,
          tensionVignette: 0.20,
          durationMs: dur(2400),
        },
        cameraCue: beat.allowCameraCue
          ? { preset: 'showdown_overhead', blendMs: 420, holdMs: dur(2400) }
          : undefined,
      };
    case 'hand_deal_shuffle':
      return {
        triggerRiffleShuffle: true,
        riffleDurationMs: dur(550),
        gaze: 'table',
      };
    case 'match_win':
      return {
        expression: 'smug_win',
        expressionDurationMs: dur(2400),
        gaze: 'player',
        mood: {
          hearthFlare: 1.55,
          sunbeamWarmth: 1.48,
          causticPulse: 1.45,
          spotlightFocus: 1.35,
          tensionVignette: 0.0,
          durationMs: dur(3200),
        },
      };
    case 'match_bust':
      return {
        expression: 'busted_groan',
        expressionDurationMs: dur(2400),
        gaze: 'table',
        mood: {
          hearthFlare: 0.72,
          rainIntensity: 1.65,
          spotlightFocus: 0.85,
          tensionVignette: 0.58,
          durationMs: dur(3200),
        },
      };
    default:
      return {};
  }
}
