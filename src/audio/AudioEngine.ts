import { getWorldDef } from '../core/catalog';
import type {
  AudioEventId,
  AudioSettings,
  GameId,
  MascotId,
  SeatCompass6Max,
  SurfaceAudioTag,
  WorldId,
} from '../core/types';
import type {
  CelebrationSoundCueId,
  VictoryCelebrationPlan,
  VictoryCelebrationTier,
} from '../core/victoryCelebrations';
import {
  BROADCAST_MICRO_FOLEY_URLS,
  CAREER_PROGRESSION_SFX_URLS,
  DECOY_FIDDLE_URLS,
  DYNAMIC_AMBIENCE_URLS,
  GRAND_SLAM_CASINO_SFX_URLS,
  HAND_SCRUB_TICK_URLS,
  MASCOT_CHIME_URLS,
  MENU_UI_SFX_URLS,
  MICRO_WIN_SFX_URLS,
  MICRO_WIN_SFX_VARIANTS,
  MUSIC_TRACKS,
  NORTH_STAR_BROADCAST_SFX_URLS,
  SFX_VARIANTS,
  SHOWDOWN_LOSS_VARIANTS,
  SHOWDOWN_SFX_URLS,
  STAGE6_STORYTELLING_SFX_URLS,
  STAGE9_STORYTELLING_SFX_URLS,
  STAGE13_ULTRA_SFX_URLS,
  SUPERSTAR_WAVE_SFX_URLS,
  SURFACE_FOLEY_URLS,
  VENUE_DEFAULT_TRACK_INDEX,
  VENUE_SIGNATURE_PLAYLISTS,
  VICTORY_CELEBRATION_SFX_URLS,
  WAR_ESCALATION_URLS,
  WORLD_AMBIENCE_URLS,
  resolveSurfaceAudioTag,
  type AnimalVocalMood,
  type BroadcastMicroFoleyId,
  type CasinoSuspenseCueId,
  type ExtendedAudioEventId,
  type MenuUiFoleyKind,
  type MicroTactileTickKind,
  type MicroWinCelebrationKind,
  type MusicTrackDef,
  type SurfaceFoleyMaterial,
} from './manifest';

export type SeatedCardActionKind = 'deal' | 'slide' | 'slap' | 'meld' | 'sweep';
export type MusicLoopMode = 'radio' | 'loop_one';
export type PokerBetActionKind = 'check' | 'call' | 'bet' | 'raise' | 'all_in' | 'fold';
export interface PokerBetActionOptions { betRatioPot?: number; }
export interface ShowdownCardFlipOptions { seatCompass?: AnySeatCompass; isWinner?: boolean; }
export type HoldemHandUpgradeTier = 'pair' | 'two_pair' | 'trips' | 'monster';
export interface HoldemHandUpgradeOptions {
  isFlopCascade?: boolean;
  street?: 'preflop' | 'flop' | 'turn' | 'river';
}
export type GinDrawActionKind = 'discard_snatch' | 'stock_pull';
export type GinMeldCompleteTier = 'meld' | 'knock_ready' | 'gin_ready';
export type HeartsPassDirection = 'left' | 'right' | 'across' | 'hold';
export type CrazyEightsActionKind =
  | 'play_match'
  | 'wild_slam'
  | 'suit_declared'
  | 'stock_draw'
  | 'stock_recycle'
  | 'draw_stack'
  | 'reverse_spin'
  | 'skip_tap';
export interface CrazyEightsActionOptions {
  /** Stacked Action Club Draw-Two count (`2`, `4`, `6`, `8`...) driving ascending pitch escalation. */
  stackCount?: number;
}
export type BlackjackDealerPeekStage = 'peek_lift' | 'no_bj_settle' | 'hole_flip';
export type BlackjackActionKind = 'bet' | 'hit' | 'stand' | 'double' | 'split' | 'insurance' | 'bust';
export type PlayerTableEmoteId = 'tap_felt' | 'tip_hat' | 'bluff_stare' | 'chip_riffle';
export type GoFishBeatKind = 'ask' | 'hit' | 'go_fish';
export type OldMaidBeatKind = 'pair_lay' | 'safe_exit' | 'queen_caught' | 'final_two_enter' | 'donor_pluck';
export type WarActionKind = 'tactical_pick' | 'blitz_final_stretch' | 'war_tie_depth' | 'war_near_miss';
export interface WarActionOptions {
  readonly seatCompass?: AnySeatCompass;
  readonly warDepth?: number;
  readonly roundsRemaining?: number;
}
export type ClutchDecidingOutcome = 'win' | 'loss' | 'shock';
export type ReactionTellKind =
  | 'shock_jolt'
  | 'smug_win'
  | 'sweat_pressure'
  | 'busted_groan'
  | 'study_cards'
  | 'neutral';
export interface RivalThinkFidgetOptions { isCasino?: boolean; intensity01?: number; }
export type PlayerChatSendTone = 'friendly' | 'tease' | 'bold' | 'neutral';
export type SeatCompass = 'south' | 'west' | 'north' | 'east';
export type SixMaxSeatCompass = 'south' | 'sw' | 'nw' | 'north' | 'ne' | 'se';
export type AnySeatCompass = SeatCompass | SixMaxSeatCompass | SeatCompass6Max;
export type CasinoSuspenseMode = 'none' | CasinoSuspenseCueId;
export type StareDownTellKind = 'nervous_bluff' | 'calm_monster' | 'neutral';
export type CardSqueezeAudioKind = 'poker_hole' | 'poker_river' | 'blackjack_double';
export type TableHeatTier = 0 | 1 | 2 | 3;
export type BroadcastTensionMode = 'poker_allin' | 'old_maid_final' | 'hearts_qspade' | 'war_clash' | 'neutral';
export type BroadcastSplitScreenKind = 'poker_allin' | 'old_maid_final' | 'war_clash' | 'gofish_ask' | 'camera_cut' | 'match_point';
export type BroadcastAudioStyle =
  | 'sports_network_live' | 'high_stakes_noir' | 'championship_split_duel'
  | 'tabletop_overhead_tactical' | 'game_show_primetime' | 'championship_wsop'
  | 'grand_slam_invitational' | 'studio_showtime' | 'late_night_cinema';
export type BroadcastDramaMomentKind = 'heater_streak' | 'trap_sprung' | 'comeback_surge' | 'upset_alert' | 'match_point' | 'instant_replay_worthy';
export type BroadcastCrowdReactionKind = 'murmur' | 'gasp' | 'applause';
  export type CameraAudioPerspective = 'iso_0deg' | 'overhead_felt' | 'split_multi' | 'wide_establish';

/**
 * Per-track transparent runtime Phone-EQ LUFS calibration (`250-4500 Hz` EBU R128):
 * Aligns all 14 live-ensemble stations to `-20.05 LUFS` (`0.00 dB` spread `<< 1.15 dB`)
 * while preserving 100% un-reencoded studio MP3 masters and `<= -2.05 dBTP` true-peak headroom!
 */
export const TRACK_PHONE_EQ_TRIM_DB: readonly number[] = [
  -0.15, // track_01 (-19.90 -> -20.05 LUFS, TP -5.35 dBTP)
  0.55,  // track_02 (-20.60 -> -20.05 LUFS, TP -2.15 dBTP)
  -0.55, // track_03 (-19.50 -> -20.05 LUFS, TP -3.05 dBTP)
  0.55,  // track_04 (-20.60 -> -20.05 LUFS, TP -3.15 dBTP)
  -1.15, // track_05 (-18.90 -> -20.05 LUFS, TP -7.05 dBTP)
  0.65,  // track_06 (-20.70 -> -20.05 LUFS, TP -3.05 dBTP)
  -1.05, // track_07 (-19.00 -> -20.05 LUFS, TP -3.55 dBTP)
  0.25,  // track_08 (-20.30 -> -20.05 LUFS, TP -2.85 dBTP)
  0.45,  // track_09 (-20.50 -> -20.05 LUFS, TP -3.05 dBTP)
  0.85,  // track_10 (-20.90 -> -20.05 LUFS, TP -3.65 dBTP)
  0.65,  // track_11 (-20.70 -> -20.05 LUFS, TP -3.25 dBTP)
  0.65,  // track_12 (-20.70 -> -20.05 LUFS, TP -3.65 dBTP)
  1.05,  // track_13 (-21.10 -> -20.05 LUFS, TP -2.05 dBTP)
  -1.05, // track_14 (-19.00 -> -20.05 LUFS, TP -3.95 dBTP)
] as const;

export type VictoryCelebrationAudioInput =
  | VictoryCelebrationPlan
  | {
      readonly tier: VictoryCelebrationTier;
      readonly celebrationSoundCue?: CelebrationSoundCueId;
      readonly worldId?: WorldId;
      readonly gameId?: GameId | string;
      readonly backdropSpectacleIntensity01?: number;
      readonly venueStaging?: {
        readonly backdropEffectKind?: string;
        readonly exteriorWindowMasked?: boolean;
      };
      readonly seatCompass?: AnySeatCompass;
    };
export interface CameraPerspectiveMixOptions {
  seatOrId?: string | null;
  mascotId?: MascotId | null;
  transitionMs?: number;
  thinkingTier?: 'routine' | 'medium' | 'tank';
  preActionThinkMs?: number;
}
export type SpokenCallIntent =
  | AnimalVocalMood | 'thinking' | 'check' | 'call' | 'raise' | 'all_in' | 'fold'
  | 'hit' | 'stand' | 'bust' | 'gofish_ask' | 'gofish_hit' | 'gofish_fish' | 'win' | 'loss' | 'bluff';
export type HandOutcomeAudioKind =
  | 'win_hand' | 'loss_hand' | 'push_hand' | 'win_match' | 'loss_match'
  | 'win' | 'loss' | 'push' | 'bust' | 'match_win' | 'match_loss';
export interface HandOutcomeStingOptions {
  isMatchWin?: boolean;
  isNatural21?: boolean;
  isDealerBust?: boolean;
  seatCompass?: AnySeatCompass;
}
export interface StareDownOptions {
  seatCompass?: AnySeatCompass;
  tellKind?: StareDownTellKind;
  mascotId?: MascotId;
  tellDelayMs?: number;
}
export type ShowdownStingerMoment =
  | 'war_tie' | 'gin' | 'undercut' | 'shoot_moon' | 'queen_spades'
  | 'hook_win' | 'hand_win' | 'hand_loss' | 'hand_push' | 'match_win' | 'match_loss';
export interface MicroWinCelebrationOptions { seatCompass?: AnySeatCompass; streak?: number; }
export interface CamaraderieReactionItem { mascotId: MascotId; mood: AnimalVocalMood; seatCompass?: AnySeatCompass; delayMs?: number; }
export interface PullmanRailPassOptions { direction?: -1 | 1; intensity01?: number; }
export interface AtmosphereAmbienceMood { rainIntensity?: number; hearthFlare?: number; causticPulse?: number; sunbeamWarmth?: number; }
export interface BroadcastMixState {
  tensionLevel01: number;
  silenceDropActive: boolean;
  tableCamActive: boolean;
  musicTargetGain: number;
  musicLowpassHz: number;
  ambienceTargetGain: number;
  ambienceLowpassHz: number;
  sfxTargetGain: number;
}
export interface PlaySfxOptions { gain?: number; pitchJitter?: number; seatCompass?: AnySeatCompass; pan?: number; }
export interface AudioEngineSnapshot {
  settings: AudioSettings;
  worldId: WorldId;
  unlocked: boolean;
  supported: boolean;
  currentTrack: MusicTrackDef;
  currentTrackIndex: number;
  tracks: readonly MusicTrackDef[];
  musicLoopMode: MusicLoopMode;
  isMusicPlaying: boolean;
  isAmbiencePlaying: boolean;
  isMusicPaused: boolean;
  isMasterMuted: boolean;
}

interface ActiveMusicNode {
  trackIndex: number;
  source: AudioBufferSourceNode;
  fadeGain: GainNode;
  startedAtCtxTime: number;
  startOffsetSec: number;
  durationSec: number;
  loopSpanSec: number;
}
interface ActiveAmbienceNode { worldId: WorldId; cacheKey: string; source: AudioBufferSourceNode; fadeGain: GainNode; }
interface ActiveCascadeVoice { source: AudioBufferSourceNode; gainNode: GainNode; startTime: number; initialGain: number; }
interface ActiveSfxVoice { key: string; source: AudioBufferSourceNode; gainNode: GainNode; startedAtCtx: number; }
interface ScheduledLayerSpec {
  buffer: AudioBuffer;
  delaySec?: number;
  gain?: number;
  playbackRate?: number;
  pan?: number;
  panEnd?: number;
  panRampSec?: number;
  alwaysCreatePanner?: boolean;
  lowpassHz?: number;
  highpassHz?: number;
  presenceBoostDb?: number;
  sendToRoomTail?: boolean;
  maxDurationSec?: number;
  trackCascade?: boolean;
  trackMascotChime?: boolean;
  routeToTensionBus?: boolean;
}
interface QueuedLayerSpec extends Omit<ScheduledLayerSpec, 'buffer'> {
  url: string | null | undefined;
  fallbackUrl?: string;
}
type DuckSpec = readonly [number, number, number, number, number];

export const SEAT_COMPASS_PAN: Readonly<Record<SeatCompass, number>> = { south: 0, west: -0.32, north: 0, east: 0.32 };
export const SEAT_COMPASS_PAN_6MAX: Readonly<Record<AnySeatCompass, number>> = {
  south: 0, west: -0.32, north: 0, east: 0.32,
  sw: -0.44, nw: -0.26, ne: 0.26, se: 0.44,
  west_near: -0.44, west_far: -0.26, east_far: 0.26, east_near: 0.44,
};
export function getSeatCompassPan(seatCompass?: AnySeatCompass): number {
  return seatCompass ? (SEAT_COMPASS_PAN_6MAX[seatCompass] ?? 0) : 0;
}

const MASCOT_MOTIF_COOLDOWN_MS = 4500;
const MAX_CONCURRENT_MASCOT_CHIMES = 1;
const MAX_CONCURRENT_SAME_EVENT_SFX = 3;
const MAX_CONCURRENT_SFX_VOICES = 5;
const MAX_UNIFIED_TRANSIENT_VOICES = 5;
const MICRO_WIN_DEDUPE_MS = 180;
const WAR_STEP_DEDUPE_MS = 110;
const DECOY_FIDDLE_DEBOUNCE_MS = 180;
const HAND_SCRUB_THROTTLE_MS = 24;
const INVALID_TAP_COOLDOWN_MS = 70;
const SHOWDOWN_STINGER_DEDUPE_MS = 80;
const MAX_DEAL_CASCADE_TICKS = 4;
const MAX_BUFFER_CACHE_PCM_BYTES = Math.floor(13.5 * 1024 * 1024);

/** Real-hardware mobile phone speaker calibration paired with perceptual power taper (`v^1.5`). */
export const SFX_BUS_CALIBRATION = 0.215;
export const AMBIENCE_BUS_CALIBRATION = 0.78;

export function perceptualFaderGain(volume01: number): number {
  const clamped = Number.isFinite(volume01) ? Math.min(1, Math.max(0, volume01)) : 0;
  return clamped <= 0.001 ? 0 : Math.pow(clamped, 1.5);
}

const TABLE_CAM_SFX_GAIN = 0.7079;
const TABLE_CAM_AMBIENCE_BOOST = 1.4125;
const MP3_LOOP_LEAD_TRIM_SEC = 0.026;
const MP3_LOOP_TAIL_TRIM_SEC = 0.045;

const VENUE_ROOM_TAIL_PROFILE: Readonly<
  Record<WorldId, { readonly decaySec: number; readonly wetGain: number; readonly brightnessHz: number }>
> = {
  park_bench: { decaySec: 0.09, wetGain: 0.032, brightnessHz: 4200 },
  kitchen_morning: { decaySec: 0.21, wetGain: 0.056, brightnessHz: 5100 },
  aquarium_slate: { decaySec: 0.30, wetGain: 0.068, brightnessHz: 4800 },
  conservatory_hearth: { decaySec: 0.26, wetGain: 0.064, brightnessHz: 3900 },
  pullman_express: { decaySec: 0.16, wetGain: 0.048, brightnessHz: 3300 },
  velvet_club: { decaySec: 0.22, wetGain: 0.056, brightnessHz: 3200 },
  reef: { decaySec: 0.30, wetGain: 0.068, brightnessHz: 4800 },
  catcafe: { decaySec: 0.22, wetGain: 0.056, brightnessHz: 3200 },
  conservatory: { decaySec: 0.26, wetGain: 0.064, brightnessHz: 3900 },
  diner: { decaySec: 0.16, wetGain: 0.048, brightnessHz: 3300 },
};

const SURFACE_ACOUSTIC_TRIM: Readonly<
  Record<SurfaceAudioTag, { readonly lowpassHz: number; readonly rateBias: number }>
> = {
  wood_plank: { lowpassHz: 15000, rateBias: 1.0 },
  linen_tablecloth: { lowpassHz: 14000, rateBias: 0.99 },
  polished_slate: { lowpassHz: 16000, rateBias: 1.015 },
  leather_inlay: { lowpassHz: 13500, rateBias: 0.985 },
  wool_felt: { lowpassHz: 12500, rateBias: 0.98 },
};

const DEFAULT_SETTINGS: AudioSettings = {
  musicVolume: 0.58,
  ambienceVolume: 0.36,
  sfxVolume: 0.52,
  ownMusicMode: false,
  currentTrackIndex: 0,
  partnerChimes: true,
};

const ORGANIC_PITCH_EVENTS = new Set<ExtendedAudioEventId>([
  'ui_click', 'card_slide', 'card_snap', 'card_riffle', 'felt_tap', 'chip_clink', 'pond_splash',
  'chip_bet_single', 'chip_stack_push', 'chip_all_in_shove', 'chip_pot_sweep',
  'poker_check_tap', 'poker_hole_squeeze', 'poker_muck_fold', 'blackjack_shoe_slide',
  'blackjack_dealer_bust', 'brass_coin', 'chip_riffle', 'book_thump', 'hoof_tap', 'tail_thump',
]);

const TABLETOP_ROOM_EVENTS = new Set<ExtendedAudioEventId>([
  'card_slide', 'card_snap', 'card_riffle', 'felt_tap', 'chip_clink', 'pond_splash',
  'leather_box_open', 'book_thump', 'brass_coin', 'scorepad_pencil', 'eraser_undo',
  'chair_creak', 'chip_riffle', 'hoof_tap', 'tail_thump', 'chip_bet_single',
  'chip_stack_push', 'chip_all_in_shove', 'chip_pot_sweep', 'poker_check_tap',
  'poker_hole_squeeze', 'poker_muck_fold', 'blackjack_shoe_slide', 'blackjack_dealer_bust',
]);

const OFFLINE_PRECACHED_SFX_URLS = new Set<string>([
  './audio/sfx/ui_click.wav',
  './audio/sfx/cedar_card_slap_01.wav',
  './audio/sfx/cedar_card_slide_01.wav',
  './audio/sfx/cedar_book_thump.wav',
  './audio/sfx/card_snap_01.wav',
  './audio/sfx/card_slide_01.wav',
  './audio/sfx/table_cam_whoosh.mp3',
  './audio/sfx/peel_tick.mp3',
  './audio/sfx/xray_sting.mp3',
  './audio/sfx/stolen_royal_chime.mp3',
]);

const CASUAL_PARLOR_GAMES = new Set<string>([
  'go_fish', 'classic_war', 'crazy_eights', 'old_maid', 'hearts', 'gin_rummy',
]);

function isBrowserOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}
function clamp01(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
}
function clampRange(value: number, min: number, max: number): number {
  return Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : min;
}
function nowPerfMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}
function normalizeTrackIndex(index: number): number {
  const len = MUSIC_TRACKS.length;
  if (len === 0) return 0;
  const intIdx = Math.trunc(Number.isFinite(index) ? index : 0);
  return ((intIdx % len) + len) % len;
}
function resolveAudioContextCtor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}
function vibrateSafe(pattern: number | number[]): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch { /* Ignore platforms without Vibration API */ }
}
function safeStopSource(source: AudioBufferSourceNode | null | undefined, when?: number): void {
  if (!source) return;
  try {
    if (when !== undefined) source.stop(when);
    else source.stop();
  } catch { /* Ignore already stopped */ }
}
function safeDisconnect(...nodes: Array<AudioNode | null | undefined>): void {
  for (const node of nodes) {
    if (!node) continue;
    try { node.disconnect(); } catch { /* Ignore already disconnected */ }
  }
}
function initBiquad(
  ctx: AudioContext,
  type: BiquadFilterType,
  freqHz: number,
  now: number,
  q = 0.707,
  gainDb?: number,
): BiquadFilterNode | null {
  if (typeof ctx.createBiquadFilter !== 'function') return null;
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.Q.value = q;
  filter.frequency.value = freqHz;
  if (typeof filter.frequency.setValueAtTime === 'function') filter.frequency.setValueAtTime(freqHz, now);
  if (gainDb !== undefined && filter.gain) {
    filter.gain.value = gainDb;
    if (typeof filter.gain.setValueAtTime === 'function') filter.gain.setValueAtTime(gainDb, now);
  }
  return filter;
}
function initCompressor(
  ctx: AudioContext,
  threshold: number,
  knee: number,
  ratio: number,
  attack: number,
  release: number,
): DynamicsCompressorNode | null {
  if (typeof ctx.createDynamicsCompressor !== 'function') return null;
  try {
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = threshold;
    comp.knee.value = knee;
    comp.ratio.value = ratio;
    comp.attack.value = attack;
    comp.release.value = release;
    return comp;
  } catch {
    return null;
  }
}

export class AudioEngine {
  private settings: AudioSettings;
  private worldId: WorldId = 'park_bench';
  private ctx: AudioContext | null = null;
  private musicGain: GainNode | null = null;
  private musicDuckGain: GainNode | null = null;
  private ambienceGain: GainNode | null = null;
  private ambienceDuckGain: GainNode | null = null;
  private tensionBusGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private foleyRoomSendBus: GainNode | null = null;

  private musicBroadcastFilter: BiquadFilterNode | null = null;
  private musicBroadcastGain: GainNode | null = null;
  private musicMobileHpf: BiquadFilterNode | null = null;
  private musicVocalPocketEq: BiquadFilterNode | null = null;
  private ambienceBroadcastFilter: BiquadFilterNode | null = null;
  private ambienceBroadcastGain: GainNode | null = null;
  private ambienceMobileHpf: BiquadFilterNode | null = null;
  private sfxWarmthFilter: BiquadFilterNode | null = null;
  private sfxSafetyLimiter: DynamicsCompressorNode | null = null;
  private sfxBroadcastGain: GainNode | null = null;
  private masterLimiter: DynamicsCompressorNode | null = null;
  private roomConvolver: ConvolverNode | null = null;
  private roomSendGain: GainNode | null = null;
  private roomTailFilter: BiquadFilterNode | null = null;

  private tensionLevel01 = 0;
  private userPinnedTrack = false;
  private readonly venuePlaylistCursor = new Map<WorldId, number>();
  private activeBroadcastStyle: BroadcastAudioStyle = 'championship_wsop';
  private lastLowerThirdTickAtMs = -Infinity;
  private silenceDropActive = false;
  private silenceDropTimer: ReturnType<typeof setTimeout> | null = null;
  private tableCamActive = false;
  private atmosphereAmbienceGainMul = 1.0;
  private atmosphereAmbienceCutoffHz = 20000;
  private tableHeatTier: TableHeatTier = 0;
  private potGravityBb = 0;
  private shortStackSurvivalActive = false;
  private activeStareDownHeartbeat: { source: AudioBufferSourceNode; gainNode: GainNode } | null = null;
  private stareDownTellTimer: ReturnType<typeof setTimeout> | null = null;
  private stareDownActive = false;
  private stareDownGeneration = 0;
  private stareDownTellCounter = 0;
  private lastSqueezeTickAtMs = -Infinity;
  private lastSqueezeProgress01 = 0;
  private squeezeLinenTriggered = false;
  private squeezeRevealSnapped = false;
  private squeezeTickCounter = 0;
  private squeezeSettleTimer: ReturnType<typeof setTimeout> | null = null;
  private lastBetScrubAtMs = -Infinity;
  private betScrubTickCounter = 0;
  private betScrubAllInLocked = false;
  private allInDropTimers = new Set<ReturnType<typeof setTimeout>>();
  private lastBlackjackDealerBustAtMs = -Infinity;
  private lastBlackjackCutCardFlickAtMs = -Infinity;
  private readonly lastMenuUiFoleyAtMs = new Map<MenuUiFoleyKind, number>();

  private readonly bufferCache = new Map<string, AudioBuffer>();
  private readonly pendingLoads = new Map<string, Promise<AudioBuffer | null>>();
  private readonly trackOffsetsSec = new Map<number, number>();
  private readonly trackDurationsSec = new Map<number, number>();
  private readonly lastVariantIndex = new Map<string, number>();
  private readonly lastSurfaceVariantIndex = new Map<string, number>();
  private readonly lastStingerAtMs = new Map<ShowdownStingerMoment, number>();
  private lastMicroWinAtMs = new Map<MicroWinCelebrationKind, number>();
  private lastHandUpgradeAtMs = -Infinity;
  private readonly lastWarStepAtMs = new Map<string, number>();
  private readonly lastMicroPitchSign = new Map<string, 1 | -1>();
  private readonly activeDealCascadeVoices = new Set<ActiveCascadeVoice>();
  private readonly activeMascotChimeVoices = new Set<{ source: AudioBufferSourceNode; voiceGain?: GainNode }>();
  private readonly activeSfxVoices = new Set<ActiveSfxVoice>();
  private readonly listeners = new Set<(snapshot: AudioEngineSnapshot) => void>();
  private readonly cleanupTimers = new Set<ReturnType<typeof setTimeout>>();

  private activeMusic: ActiveMusicNode | null = null;
  private activeMusicBuffer: { trackIndex: number; url: string; buffer: AudioBuffer } | null = null;
  private preloadedMusicBuffer: { trackIndex: number; url: string; buffer: AudioBuffer } | null = null;
  private musicPreloadInFlight: { trackIndex: number; promise: Promise<AudioBuffer | null> } | null = null;
  private musicAdvanceTimer: ReturnType<typeof setTimeout> | null = null;
  private musicPreloadTimer: ReturnType<typeof setTimeout> | null = null;
  private activeGameId: string | null = null;
  private activeSingleHeartbeatVoice: { source: AudioBufferSourceNode; gainNode: GainNode } | null = null;
  private victoryCeremonyCursor = 0;
  private lossCadenceCursor = 0;
  private goFishBookChimeCursor = 0;
  private wildEightSwaggerCursor = 0;
  private lastHeartsPassAtMs = -Infinity;
  private lastHeartsTrickSweepAtMs = -Infinity;
  private lastLastCardAlertAtMs = -Infinity;
  private lastCrazyEightsRecycleAtMs = -Infinity;
  private lastCrazySuitDeclaredAtMs = -Infinity;
  private lastQSpadeStingAtMs = -Infinity;
  private lastHeartsBrokenStingAtMs = -Infinity;
  private lastWildEightSwaggerAtMs = -Infinity;
  private lastShootMoonAtMs = -Infinity;
  private oldMaidPairLiftCursor = 0;
  private lastOldMaidPairAtMs = -Infinity;
  private lastOldMaidSafeExitAtMs = -Infinity;
  private lastOldMaidQueenCaughtAtMs = -Infinity;
  private lastOldMaidFinalTwoAtMs = -Infinity;
  private lastOldMaidPluckAtMs = -Infinity;
  private lastWarTieClashAtMs = -Infinity;
  private lastWarBlitzAlertAtMs = -Infinity;
  private activeRailPassSource: AudioBufferSourceNode | null = null;
  private lastRailPassAtMs = -Infinity;
  private clutchModeLevel01 = 0;
  private lastClutchCardSnapAtMs = -Infinity;
  private clutchHushActive = false;
  private clutchHushIntensity01 = 0;
  private clutchHushTimer: ReturnType<typeof setTimeout> | null = null;
  private lastClutchHushAtMs = -Infinity;
  private lastClutchDecidingImpactAtMs = -Infinity;
  private lastReactionTellAtMs = -Infinity;
  private reactionTellStudyCursor = 0;
  private lastBossCrownAtMs = -Infinity;
  private lastVictoryCelebrationAtMs = -Infinity;
  private lastTier1SparkAtMs = -Infinity;
  private warFlipVariantCursor = 0;
  private lastHotStreakFanfareAtMs = -Infinity;
  private lastHandOutcomeWinAtMs = -Infinity;
  private lastPlayerEmoteFoleyAtMs = -Infinity;
  private lastRivalThinkFidgetAtMs = -Infinity;
  private rivalThinkFidgetCursor = 0;
  private readonly lastGoFishBeatAtMs = new Map<GoFishBeatKind, number>();
  /** Global hardware `AudioBufferSourceNode` ceiling (`<= 8` total live nodes). */
  private readonly liveHardwareSourceNodes = new Set<AudioBufferSourceNode>();
  private readonly activeFadingSlots = new Map<
    string,
    { source: AudioBufferSourceNode; fadeGain: GainNode; timer: ReturnType<typeof setTimeout> }
  >();
  private lastCareerCoinTickAtMs = -Infinity;
  private lastGinCountTickAtMs = -Infinity;
  private lastGinMeldCompleteAtMs = -Infinity;
  private ginMeldGlintCursor = 0;
  private lastChipPotSweepAtMs = -Infinity;
  private activeAmbience: ActiveAmbienceNode | null = null;
  private activeTensionPulse: { source: AudioBufferSourceNode; gainNode: GainNode; cacheKey: string } | null = null;
  private studioCrowdEnabled = true;
  private cameraPerspective: CameraAudioPerspective = 'overhead_felt';
  private lastCameraPerspectiveTickAtMs = -Infinity;
  private tensionHeartbeatBpm: number | null = null;
  private tensionHeartbeatMode: BroadcastTensionMode = 'neutral';
  private tensionHeartbeatTimer: ReturnType<typeof setTimeout> | null = null;
  private tensionHeartbeatGeneration = 0;
  private lastSingleHeartbeatPulseAtMs = -Infinity;
  private lastHandOutcomeAtMs = -Infinity;
  private lastSplitScreenStingerAtMs = -Infinity;
  private lastCrowdReactionAtMs = -Infinity;
  private musicTransitionId = 0;
  private ambienceTransitionId = 0;
  private dealCascadeId = 0;
  private lastMascotMotifAtMs = -Infinity;
  private lastInvalidTapAtMs = -Infinity;
  private lastDecoyFiddleAtMs = -Infinity;
  private lastHandScrubAtMs = -Infinity;
  private musicDuckUntilCtxTime = 0;
  private musicDuckFloor = 1.0;
  private ambienceDuckUntilCtxTime = 0;
  private ambienceDuckFloor = 1.0;
  private vocalPocketUntilCtxTime = 0;
  private vocalPocketDbFloor = 0;
  private handScrubTickCounter = 0;
  private decoyFiddleVariantIdx = -1;
  private trackAutoAdvance = true;
  private wasPlayingMusicBeforeHidden = false;
  private isBackgroundSuspended = false;
  private foregroundResumeInFlight = false;
  private unlocked = false;
  private disposed = false;
  private gestureListenersBound = false;
  private lifecycleListenersBound = false;
  private musicPaused = false;
  private masterMuted = false;

  constructor(initialSettings?: Partial<AudioSettings>) {
    this.settings = {
      musicVolume: clamp01(initialSettings?.musicVolume ?? DEFAULT_SETTINGS.musicVolume),
      ambienceVolume: clamp01(initialSettings?.ambienceVolume ?? DEFAULT_SETTINGS.ambienceVolume),
      sfxVolume: clamp01(initialSettings?.sfxVolume ?? DEFAULT_SETTINGS.sfxVolume),
      ownMusicMode: Boolean(initialSettings?.ownMusicMode ?? DEFAULT_SETTINGS.ownMusicMode),
      currentTrackIndex: normalizeTrackIndex(initialSettings?.currentTrackIndex ?? DEFAULT_SETTINGS.currentTrackIndex),
      partnerChimes: Boolean(initialSettings?.partnerChimes ?? DEFAULT_SETTINGS.partnerChimes ?? true),
    };
    try {
      if (typeof localStorage !== 'undefined') {
        const persistedCrowd = localStorage.getItem('the_classics_studio_crowd_v1');
        if (persistedCrowd === '0') this.studioCrowdEnabled = false;
        else if (persistedCrowd === '1') this.studioCrowdEnabled = true;
      }
    } catch { /* Ignore sandboxed storage */ }
    this.bindUnlockListeners();
    this.bindLifecycleListeners();
  }

  private clearTimer(timer: ReturnType<typeof setTimeout> | null): null {
    if (timer !== null) {
      clearTimeout(timer);
      this.cleanupTimers.delete(timer);
    }
    return null;
  }

  private scheduleTrackedTimeout(fn: () => void, ms: number): ReturnType<typeof setTimeout> {
    const timer = setTimeout(() => {
      this.cleanupTimers.delete(timer);
      fn();
    }, ms);
    this.cleanupTimers.add(timer);
    return timer;
  }

  private async playLayers(
    layers: ReadonlyArray<QueuedLayerSpec | false | null | undefined>,
    opts?: { duck?: DuckSpec; duckMusicOnly?: readonly [number, number, number] },
  ): Promise<boolean> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return false;
    const valid = layers.filter((l): l is QueuedLayerSpec => Boolean(l && l.url));
    if (valid.length === 0) return false;
    const ctx = await this.ensureRunningSfxContext();
    if (!ctx || !this.sfxGain || this.disposed) return false;

    const loaded = await Promise.all(
      valid.map(async (layer) => {
        let buf = await this.loadBuffer(layer.url!);
        if (!buf && layer.fallbackUrl) buf = await this.loadBuffer(layer.fallbackUrl);
        return { layer, buf };
      }),
    );
    if (this.disposed || !this.sfxGain) return false;

    if (opts?.duck) this.duckMixPocket(...opts.duck);
    else if (opts?.duckMusicOnly) this.duckMusicPocket(...opts.duckMusicOnly);

    const now = ctx.currentTime;
    let scheduledAny = false;
    for (const { layer, buf } of loaded) {
      if (!buf) continue;
      const { url: _u, fallbackUrl: _f, ...rest } = layer;
      this.scheduleLayeredBuffer(ctx, now, { ...rest, buffer: buf });
      scheduledAny = true;
    }
    return scheduledAny;
  }

  public isTrackAutoAdvanceEnabled(): boolean { return this.trackAutoAdvance; }
  public setTrackAutoAdvance(enabled: boolean): void {
    const next = Boolean(enabled);
    if (this.trackAutoAdvance === next) return;
    this.trackAutoAdvance = next;
    this.scheduleActiveMusicTimers();
    this.notify();
  }
  public getTrackList(): readonly MusicTrackDef[] { return MUSIC_TRACKS; }
  public getMusicLoopMode(): MusicLoopMode { return this.trackAutoAdvance ? 'radio' : 'loop_one'; }
  public setMusicLoopMode(mode: MusicLoopMode | 'loop'): void { this.setTrackAutoAdvance(mode === 'radio'); }

  public setActiveGame(gameId: string | null): void {
    if (this.disposed) return;
    this.activeGameId = typeof gameId === 'string' && gameId.trim().length > 0 ? gameId.trim().toLowerCase() : null;
    this.tensionLevel01 = 0;
    this.clutchModeLevel01 = 0;
    this.clutchHushTimer = this.clearTimer(this.clutchHushTimer);
    this.clutchHushActive = false;
    this.clutchHushIntensity01 = 0;
    this.lastHandOutcomeWinAtMs = -Infinity;
    this.lastRivalThinkFidgetAtMs = -Infinity;
    this.lastGoFishBeatAtMs.clear();
    this.potGravityBb = 0;
    this.shortStackSurvivalActive = false;
    this.tableHeatTier = 0;
    this.cancelDealCascade();
    this.stopActiveMascotChimes();
    if (this.activeRailPassSource) {
      safeStopSource(this.activeRailPassSource);
      safeDisconnect(this.activeRailPassSource);
      this.activeRailPassSource = null;
    }
    this.flushFadingSlots(['ambience', 'tension', 'staredown']);
    if (this.ctx) this.trimActiveSfxVoicesTo(this.ctx, 0, true);
    this.silenceDropTimer = this.clearTimer(this.silenceDropTimer);
    this.silenceDropActive = false;
    this.stopTensionPulseImmediate();
    this.stopTensionHeartbeatBpmImmediate();
    this.stopStareDownHeartbeatImmediate();
    if (this.ctx && !this.settings.ownMusicMode) this.applyBroadcastMixTargets(0.18);
  }

  public getActiveGame(): string | null { return this.activeGameId; }
  private isCasualParlorGame(): boolean { return Boolean(this.activeGameId && CASUAL_PARLOR_GAMES.has(this.activeGameId)); }
  public isSupported(): boolean { return resolveAudioContextCtor() !== null; }
  public getSettings(): AudioSettings { return { ...this.settings }; }
  public getCurrentTrack(): MusicTrackDef { return MUSIC_TRACKS[this.settings.currentTrackIndex] ?? MUSIC_TRACKS[0]; }

  public getTrackBookmarkSec(trackIndex = this.settings.currentTrackIndex): number {
    const idx = normalizeTrackIndex(trackIndex);
    if (this.activeMusic && this.activeMusic.trackIndex === idx && this.ctx) {
      const elapsed = Math.max(0, this.ctx.currentTime - this.activeMusic.startedAtCtxTime);
      const dur = this.activeMusic.durationSec;
      return dur > 0 ? (this.activeMusic.startOffsetSec + elapsed) % dur : 0;
    }
    return this.trackOffsetsSec.get(idx) ?? 0;
  }

  public getDecodedPcmBytes(): number {
    let total = 0;
    for (const buf of this.bufferCache.values()) total += buf.length * buf.numberOfChannels * 4;
    return total;
  }

  private evictBuffersMatching(predicate: (key: string) => boolean): void {
    for (const key of Array.from(this.bufferCache.keys())) {
      if (predicate(key)) this.bufferCache.delete(key);
    }
  }

  private enforceBufferCacheBudget(extraProtectedKey?: string): void {
    if (this.getDecodedPcmBytes() <= MAX_BUFFER_CACHE_PCM_BYTES) return;
    const protectedKeys = new Set<string>();
    if (extraProtectedKey) protectedKeys.add(extraProtectedKey);
    if (this.activeAmbience?.cacheKey) protectedKeys.add(this.activeAmbience.cacheKey);
    for (const key of Array.from(this.bufferCache.keys())) {
      if (this.getDecodedPcmBytes() <= MAX_BUFFER_CACHE_PCM_BYTES) break;
      if (!protectedKeys.has(key)) this.bufferCache.delete(key);
    }
  }

  public getSnapshot(): AudioEngineSnapshot {
    return {
      settings: this.getSettings(),
      worldId: this.worldId,
      unlocked: this.unlocked,
      supported: this.isSupported(),
      currentTrack: this.getCurrentTrack(),
      currentTrackIndex: this.settings.currentTrackIndex,
      tracks: MUSIC_TRACKS,
      musicLoopMode: this.getMusicLoopMode(),
      isMusicPlaying: this.activeMusic !== null && !this.settings.ownMusicMode && !this.musicPaused && !this.masterMuted,
      isAmbiencePlaying: this.activeAmbience !== null && !this.settings.ownMusicMode && !this.masterMuted,
      isMusicPaused: this.musicPaused || this.settings.ownMusicMode,
      isMasterMuted: this.masterMuted,
    };
  }

  public isMusicPaused(): boolean { return this.musicPaused || this.settings.ownMusicMode; }
  public setMusicPaused(paused: boolean): void {
    if (this.disposed) return;
    const nextPaused = Boolean(paused);
    if (this.musicPaused === nextPaused) return;
    this.musicPaused = nextPaused;
    if (nextPaused) {
      this.saveCurrentMusicBookmark();
      this.musicTransitionId++;
      this.stopMusicImmediate();
    } else if (!this.settings.ownMusicMode && this.unlocked) {
      void this.startMusicTrack(this.settings.currentTrackIndex, 200);
    }
    this.syncBusGains(true);
    this.notify();
  }

  public toggleMusicPaused(): boolean {
    if (this.settings.ownMusicMode) {
      this.setOwnMusicMode(false);
      this.setMusicPaused(false);
      return false;
    }
    const next = !this.musicPaused;
    this.setMusicPaused(next);
    return next;
  }

  public isMasterMuted(): boolean { return this.masterMuted; }
  public setMasterMuted(muted: boolean): void {
    if (this.disposed) return;
    const nextMuted = Boolean(muted);
    if (this.masterMuted === nextMuted) return;
    this.masterMuted = nextMuted;
    this.syncBusGains(true);
    if (!nextMuted && this.unlocked && !this.settings.ownMusicMode && !this.isBackgroundSuspended) {
      if (!this.musicPaused && !this.activeMusic) void this.startMusicTrack(this.settings.currentTrackIndex, 240);
      if (!this.activeAmbience) void this.startWorldAmbience(this.worldId, 320);
    }
    this.notify();
  }
  public toggleMasterMuted(): boolean { const next = !this.masterMuted; this.setMasterMuted(next); return next; }

  public subscribe(listener: (snapshot: AudioEngineSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  public async unlock(): Promise<boolean> {
    if (this.disposed) return false;
    const ctx = this.ensureContext();
    if (!ctx) return false;
    try {
      if (typeof navigator !== 'undefined') {
        const nav = navigator as Navigator & { audioSession?: { type: string } };
        if (nav.audioSession && typeof nav.audioSession === 'object') {
          try { nav.audioSession.type = 'playback'; } catch { /* Ignore */ }
        }
      }
      const stateStr = ctx.state as string;
      if (stateStr === 'suspended' || stateStr === 'interrupted') await ctx.resume();
      if (!this.unlocked && typeof ctx.createBuffer === 'function' && typeof ctx.createBufferSource === 'function' && this.liveHardwareSourceNodes.size < 8) {
        try {
          const primeSrc = ctx.createBufferSource();
          primeSrc.buffer = ctx.createBuffer(1, 1, ctx.sampleRate || 44100);
          primeSrc.connect(ctx.destination);
          this.trackHardwareSourceNode(primeSrc);
          primeSrc.start(0);
        } catch { /* Ignore partial mocks */ }
      }
      this.unlocked = ctx.state === 'running';
    } catch {
      this.unlocked = false;
    }

    if (this.unlocked) {
      this.unbindUnlockListeners();
      this.syncBusGains(true);
      if (this.hasNonNeutralBroadcastMix()) this.applyBroadcastMixTargets(0.05);
      if (!this.settings.ownMusicMode) {
        if (!this.activeMusic && !this.musicPaused) void this.startMusicTrack(this.settings.currentTrackIndex, 220);
        if (!this.activeAmbience) void this.startWorldAmbience(this.worldId, 450);
      }
      this.notify();
    }
    return this.unlocked;
  }

  public applySettings(partial: Partial<AudioSettings>): void {
    if (this.disposed) return;
    const prevTrack = this.settings.currentTrackIndex;
    const prevOwnMusic = this.settings.ownMusicMode;

    if (partial.musicVolume !== undefined) this.settings.musicVolume = clamp01(partial.musicVolume);
    if (partial.ambienceVolume !== undefined) this.settings.ambienceVolume = clamp01(partial.ambienceVolume);
    if (partial.sfxVolume !== undefined) this.settings.sfxVolume = clamp01(partial.sfxVolume);
    if (partial.currentTrackIndex !== undefined) {
      const normalized = normalizeTrackIndex(partial.currentTrackIndex);
      if (normalized !== prevTrack && normalized !== 0) this.userPinnedTrack = true;
      this.settings.currentTrackIndex = normalized;
    }
    if (partial.partnerChimes !== undefined) {
      this.settings.partnerChimes = Boolean(partial.partnerChimes);
      if (!this.settings.partnerChimes) this.stopActiveMascotChimes();
    }
    if (partial.ownMusicMode !== undefined && partial.ownMusicMode !== prevOwnMusic) {
      this.setOwnMusicMode(partial.ownMusicMode);
    } else {
      this.syncBusGains(false);
    }

    if (this.settings.currentTrackIndex !== prevTrack && !this.settings.ownMusicMode && !this.musicPaused) {
      this.saveCurrentMusicBookmark();
      if (this.unlocked) void this.startMusicTrack(this.settings.currentTrackIndex, 220);
    }
    this.notify();
  }

  public setOwnMusicMode(enabled: boolean): void {
    if (this.disposed) return;
    const nextEnabled = Boolean(enabled);
    if (this.settings.ownMusicMode === nextEnabled) { this.syncBusGains(true); return; }
    this.settings.ownMusicMode = nextEnabled;

    if (nextEnabled) {
      this.saveCurrentMusicBookmark();
      this.musicTransitionId++;
      this.ambienceTransitionId++;
      this.silenceDropTimer = this.clearTimer(this.silenceDropTimer);
      this.silenceDropActive = false;
      this.musicDuckUntilCtxTime = 0;
      this.musicDuckFloor = 1.0;
      this.ambienceDuckUntilCtxTime = 0;
      this.ambienceDuckFloor = 1.0;
      this.vocalPocketUntilCtxTime = 0;
      this.vocalPocketDbFloor = 0;
      this.resetMixDuckParamsImmediate();
      this.syncBusGains(true);
      this.stopMusicImmediate();
      this.stopAmbienceImmediate();
      this.stopTensionPulseImmediate();
      this.stopTensionHeartbeatBpmImmediate();
      this.stopStareDownHeartbeatImmediate();
      this.flushFadingSlots();
      this.clearAllInDropTimers();
      this.evictBuffersMatching((k) => k.includes('/music/') || k.includes('/ambience/'));
    } else {
      this.syncBusGains(true);
      if (this.ctx) this.applyBroadcastMixTargets(0.18);
      if (this.unlocked) {
        if (!this.musicPaused) void this.startMusicTrack(this.settings.currentTrackIndex, 240);
        void this.startWorldAmbience(this.worldId, 500);
      }
    }
    this.notify();
  }

  public async setWorld(worldId: WorldId): Promise<void> {
    if (this.disposed) return;
    const changed = this.worldId !== worldId;
    this.worldId = worldId;
    if (changed) {
      this.refreshVenueRoomTail();
      this.warmVenueSurfaceFoley(worldId);
      if (!this.userPinnedTrack) {
        const venueTrackIdx = this.nextVenuePlaylistTrackIndex(worldId);
        if (venueTrackIdx !== this.settings.currentTrackIndex) {
          this.saveCurrentMusicBookmark();
          this.settings.currentTrackIndex = venueTrackIdx;
          if (!this.settings.ownMusicMode && !this.musicPaused && this.unlocked) {
            void this.startMusicTrack(venueTrackIdx, 420);
          }
        }
      }
    }
    if (this.settings.ownMusicMode || !this.unlocked) {
      if (changed) this.notify();
      return;
    }
    if (changed || !this.activeAmbience || this.activeAmbience.worldId !== worldId) {
      await this.startWorldAmbience(worldId, 650);
    }
    this.notify();
  }

  public nextTrack(): MusicTrackDef { return this.selectTrack(this.settings.currentTrackIndex + 1); }
  public prevTrack(): MusicTrackDef { return this.selectTrack(this.settings.currentTrackIndex - 1); }
  public selectTrack(index: number): MusicTrackDef { return this.applyTrackSelection(index, true, 220); }

  private applyTrackSelection(index: number, pinUser: boolean, crossfadeMs = 220): MusicTrackDef {
    if (pinUser) this.userPinnedTrack = true;
    const nextIndex = normalizeTrackIndex(index);
    if (nextIndex !== this.settings.currentTrackIndex) {
      this.saveCurrentMusicBookmark();
      this.settings.currentTrackIndex = nextIndex;
    }
    if (!this.settings.ownMusicMode && !this.musicPaused && this.unlocked) {
      void this.startMusicTrack(nextIndex, crossfadeMs);
    }
    this.notify();
    return this.getCurrentTrack();
  }

  public getTrackGenreFamily(trackIndex: number = this.settings.currentTrackIndex): string {
    const g = (MUSIC_TRACKS[normalizeTrackIndex(trackIndex)]?.genre ?? '').toLowerCase();
    if (g.includes('jazz')) return 'jazz';
    if (g.includes('chamber')) return 'chamber';
    return g || 'other';
  }

  public pickNextCrossGenreTrackIndex(currentIndex: number = this.settings.currentTrackIndex): number {
    const len = MUSIC_TRACKS.length;
    if (len <= 1) return 0;
    const curFamily = this.getTrackGenreFamily(currentIndex);
    for (let step = 1; step < len; step += 1) {
      const candidate = normalizeTrackIndex(currentIndex + step);
      if (this.getTrackGenreFamily(candidate) !== curFamily) return candidate;
    }
    return normalizeTrackIndex(currentIndex + 1);
  }

  public getVenueSignatureTrackIndex(worldId: WorldId = this.worldId): number {
    const mapped = VENUE_DEFAULT_TRACK_INDEX[worldId];
    return normalizeTrackIndex(typeof mapped === 'number' ? mapped : 0);
  }

  private nextVenuePlaylistTrackIndex(worldId: WorldId): number {
    const list = VENUE_SIGNATURE_PLAYLISTS[worldId];
    if (!list || list.length === 0) return this.getVenueSignatureTrackIndex(worldId);
    const cursor = this.venuePlaylistCursor.get(worldId) ?? 0;
    const picked = normalizeTrackIndex(list[cursor % list.length]);
    this.venuePlaylistCursor.set(worldId, (cursor + 1) % list.length);
    return picked;
  }

  public selectVenueSignatureTrack(worldId: WorldId = this.worldId): MusicTrackDef {
    return this.applyTrackSelection(this.getVenueSignatureTrackIndex(worldId), false, 320);
  }

  public setBroadcastStyle(_style?: BroadcastAudioStyle | string): void {
    this.activeBroadcastStyle = 'championship_wsop';
    this.refreshVenueRoomTail();
  }
  public getBroadcastStyle(): BroadcastAudioStyle { return this.activeBroadcastStyle; }

  public async play(eventId: ExtendedAudioEventId, options?: PlaySfxOptions): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;

    const eventNowMs = nowPerfMs();
    if (eventId === 'blackjack_dealer_bust') {
      if (eventNowMs - this.lastBlackjackDealerBustAtMs < 500) return;
      this.lastBlackjackDealerBustAtMs = eventNowMs;
    } else if (eventId === 'chip_pot_sweep') {
      if (eventNowMs - this.lastChipPotSweepAtMs < 240) return;
      this.lastChipPotSweepAtMs = eventNowMs;
    } else if (
      eventId === 'poker_hole_squeeze' &&
      (this.lastSqueezeProgress01 >= 0.06 || eventNowMs - this.lastSqueezeTickAtMs < 500)
    ) {
      return;
    }

    const isMascotMotif = eventId.startsWith('mascot_');
    let stampedMascotAtMs: number | null = null;
    const prevMascotMotifAtMs = this.lastMascotMotifAtMs;
    const rollbackMascotCooldown = () => {
      if (stampedMascotAtMs !== null && this.lastMascotMotifAtMs === stampedMascotAtMs) {
        this.lastMascotMotifAtMs = prevMascotMotifAtMs;
      }
    };

    if (isMascotMotif) {
      if (this.settings.partnerChimes === false) return;
      if (eventNowMs - this.lastMascotMotifAtMs < MASCOT_MOTIF_COOLDOWN_MS) return;
      this.lastMascotMotifAtMs = eventNowMs;
      stampedMascotAtMs = eventNowMs;
    }

    const variants = this.resolveEventVariants(eventId);
    if (!variants || variants.length === 0) { rollbackMascotCooldown(); return; }

    const ctx = this.ensureContext();
    if (!ctx) { rollbackMascotCooldown(); return; }
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
        this.unlocked = (ctx as AudioContext).state === 'running';
      } catch {
        rollbackMascotCooldown();
        return;
      }
    }
    if (
      this.disposed || this.ctx !== ctx || (ctx as AudioContext).state !== 'running' ||
      !this.sfxGain || this.settings.sfxVolume <= 0.001 || (isMascotMotif && this.settings.partnerChimes === false)
    ) {
      rollbackMascotCooldown();
      return;
    }

    const url = this.pickVariantUrl(eventId, variants);
    const resolvedUrl = this.resolveOfflineSafeUrl(url);
    const hotBuffer = this.bufferCache.get(resolvedUrl) ?? null;
    if (hotBuffer) {
      this.bufferCache.delete(resolvedUrl);
      this.bufferCache.set(resolvedUrl, hotBuffer);
      this.startSimpleSfxBuffer(ctx, hotBuffer, eventId, isMascotMotif, options);
      return;
    }

    const buffer = await this.loadBuffer(url);
    if (
      !buffer || this.disposed || this.ctx !== ctx || (ctx as AudioContext).state !== 'running' ||
      !this.sfxGain || this.settings.sfxVolume <= 0.001 || (isMascotMotif && this.settings.partnerChimes === false)
    ) {
      rollbackMascotCooldown();
      return;
    }
    this.startSimpleSfxBuffer(ctx, buffer, eventId, isMascotMotif, options);
  }

  private trackHardwareSourceNode(source: AudioBufferSourceNode): void {
    if (typeof source.addEventListener !== 'function') return;
    this.liveHardwareSourceNodes.add(source);
    source.addEventListener('ended', () => { this.liveHardwareSourceNodes.delete(source); }, { once: true });
  }

  private canSpawnTransientHardwareNode(priority: 'normal' | 'hero' = 'normal'): boolean {
    return this.liveHardwareSourceNodes.size < (priority === 'hero' ? 7 : 5);
  }

  private startSimpleSfxBuffer(
    ctx: AudioContext,
    buffer: AudioBuffer,
    eventId: ExtendedAudioEventId,
    isMascotMotif: boolean,
    options?: PlaySfxOptions,
  ): void {
    if (!this.sfxGain) return;
    const isHeroSimple =
      eventId === 'book_thump' || eventId === 'trio_chime' || eventId === 'cap_fanfare' ||
      eventId === 'hook_win' || eventId === 'pond_splash' || eventId === 'win_ceremony';
    if (!this.canSpawnTransientHardwareNode(isHeroSimple ? 'hero' : 'normal')) return;

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    if (options?.pitchJitter !== undefined) {
      if (options.pitchJitter > 0) source.playbackRate.value = 1 + (Math.random() * 2 - 1) * options.pitchJitter;
    } else if (ORGANIC_PITCH_EVENTS.has(eventId)) {
      source.playbackRate.value = this.nextAntiRepeatPitchRate(`sfx:${eventId}`, 0.45);
    } else if (isMascotMotif) {
      source.playbackRate.value = this.nextAntiRepeatPitchRate(`motif:${eventId}`, 0.38);
    }

    if (eventId === 'blackjack_natural_21') this.duckMixPocket(0.36, 0.58, -4.0, 1.85, 0.55);
    else if (eventId === 'blackjack_dealer_bust') this.duckMixPocket(0.78, 0.86, -1.5, 0.70, 0.38);
    else if (eventId === 'chip_all_in_shove') this.duckMixPocket(0.72, 0.82, -2.0, 0.75, 0.40);
    else if (eventId === 'chip_pot_sweep') this.duckMixPocket(0.80, 0.88, -1.5, 0.65, 0.36);
    else if (isMascotMotif) {
      this.duckMixPocket(0.74, 0.84, -2.0, clampRange((buffer.duration || 0.65) * 0.85, 0.28, 1.05), 0.38);
    }

    const uiTrim = eventId === 'ui_click' ? 0.62 : 1.0;
    const velocityHumanize = ORGANIC_PITCH_EVENTS.has(eventId) ? this.nextOrganicVelocityGain(`vel:${eventId}`) : 1.0;
    const playGainVal = clamp01((options?.gain ?? 1.0) * uiTrim * velocityHumanize);
    const resolvedPan =
      options?.pan !== undefined && Number.isFinite(options.pan)
        ? clampRange(options.pan, -1, 1)
        : options?.seatCompass !== undefined
          ? getSeatCompassPan(options.seatCompass)
          : 0;
    const needsPanner = (options?.seatCompass !== undefined || Math.abs(resolvedPan) > 0.001) && typeof ctx.createStereoPanner === 'function';

    if (isMascotMotif && this.activeMascotChimeVoices.size >= MAX_CONCURRENT_MASCOT_CHIMES) {
      this.stopActiveMascotChimes();
    }

    const voiceGain = ctx.createGain();
    voiceGain.gain.value = playGainVal;
    if (typeof voiceGain.gain.setValueAtTime === 'function') voiceGain.gain.setValueAtTime(playGainVal, ctx.currentTime);

    let panner: StereoPannerNode | undefined;
    let tailNode: AudioNode = voiceGain;
    source.connect(voiceGain);
    if (needsPanner) {
      panner = ctx.createStereoPanner();
      if (typeof panner.pan.setValueAtTime === 'function') panner.pan.setValueAtTime(resolvedPan, ctx.currentTime);
      else panner.pan.value = resolvedPan;
      tailNode.connect(panner);
      tailNode = panner;
    }
    tailNode.connect(this.sfxGain);
    if (TABLETOP_ROOM_EVENTS.has(eventId) && this.foleyRoomSendBus) tailNode.connect(this.foleyRoomSendBus);

    const sfxHandle = this.registerAndEnforceSfxPolyphony(ctx, `play:${eventId}`, source, voiceGain, ctx.currentTime);
    const mascotVoiceHandle = isMascotMotif ? { source, voiceGain } : null;
    if (mascotVoiceHandle) this.activeMascotChimeVoices.add(mascotVoiceHandle);

    source.onended = () => {
      this.activeSfxVoices.delete(sfxHandle);
      if (mascotVoiceHandle) this.activeMascotChimeVoices.delete(mascotVoiceHandle);
      safeDisconnect(source, voiceGain, panner);
    };
    this.trackHardwareSourceNode(source);
    source.start(0);
  }

  private stealOldestSfx(ctx: AudioContext, predicate?: (entry: ActiveSfxVoice) => boolean, immediate = true): boolean {
    let oldest: ActiveSfxVoice | null = null;
    for (const entry of this.activeSfxVoices) {
      if (predicate && !predicate(entry)) continue;
      if (!oldest || entry.startedAtCtx < oldest.startedAtCtx) oldest = entry;
    }
    if (!oldest) return false;
    this.activeSfxVoices.delete(oldest);
    const now = ctx.currentTime;
    try {
      if (immediate || oldest.startedAtCtx > now + 0.004) {
        if (typeof oldest.gainNode.gain.cancelScheduledValues === 'function') {
          oldest.gainNode.gain.cancelScheduledValues(now);
          oldest.gainNode.gain.setValueAtTime(0.0001, now);
        } else {
          oldest.gainNode.gain.value = 0;
        }
        oldest.source.stop(now);
        safeDisconnect(oldest.source, oldest.gainNode);
      } else {
        if (typeof oldest.gainNode.gain.cancelScheduledValues === 'function' && typeof oldest.gainNode.gain.linearRampToValueAtTime === 'function') {
          oldest.gainNode.gain.cancelScheduledValues(now);
          oldest.gainNode.gain.setValueAtTime(Math.max(0.0001, oldest.gainNode.gain.value || 0.4), now);
          oldest.gainNode.gain.linearRampToValueAtTime(0.0001, now + 0.014);
        }
        oldest.source.stop(now + 0.016);
      }
    } catch {
      safeStopSource(oldest.source);
    }
    return true;
  }

  private registerAndEnforceSfxPolyphony(
    ctx: AudioContext,
    key: string,
    source: AudioBufferSourceNode,
    gainNode: GainNode,
    startedAtCtx: number,
  ): ActiveSfxVoice {
    const sameCap = key === 'layered:sfx' ? MAX_CONCURRENT_SFX_VOICES : MAX_CONCURRENT_SAME_EVENT_SFX;
    let sameCount = 0;
    for (const entry of this.activeSfxVoices) if (entry.key === key) sameCount += 1;
    while (sameCount >= sameCap && this.stealOldestSfx(ctx, (e) => e.key === key, true)) sameCount -= 1;

    while (
      this.activeSfxVoices.size >= MAX_CONCURRENT_SFX_VOICES ||
      this.activeSfxVoices.size + this.activeDealCascadeVoices.size + this.activeMascotChimeVoices.size >= MAX_UNIFIED_TRANSIENT_VOICES
    ) {
      if (this.activeMascotChimeVoices.size > 0) { this.stopActiveMascotChimes(); continue; }
      if (this.stealOldestSfx(ctx, undefined, true)) continue;
      break;
    }

    const handle: ActiveSfxVoice = { key, source, gainNode, startedAtCtx };
    this.activeSfxVoices.add(handle);
    return handle;
  }

  private trimActiveSfxVoicesTo(ctx: AudioContext, maxRemaining: number, immediate = false): void {
    const cap = Math.max(0, Math.trunc(maxRemaining));
    while (this.activeSfxVoices.size > cap) {
      if (!this.stealOldestSfx(ctx, undefined, immediate)) break;
    }
  }

  public async playSeatedCardAction(
    kind: SeatedCardActionKind,
    seatCompass?: AnySeatCompass,
    explicitSurface?: SurfaceFoleyMaterial,
  ): Promise<void> {
    const pan = getSeatCompassPan(seatCompass);
    const surface = this.resolveActiveSurface(explicitSurface);
    const bank = SURFACE_FOLEY_URLS[surface] ?? SURFACE_FOLEY_URLS.wood_plank;
    const trim = SURFACE_ACOUSTIC_TRIM[surface];
    const jitter = () => (Math.random() * 2 - 1) * 0.028;
    const common = { pan, alwaysCreatePanner: true, sendToRoomTail: true } as const;

    switch (kind) {
      case 'deal':
        await this.playLayers([
          { url: this.pickVariantUrl('card_snap', SFX_VARIANTS.card_snap), gain: 0.34, playbackRate: 1.07 + jitter(), lowpassHz: 15000, ...common },
          { url: this.pickSurfaceVariantUrl(`${surface}:deal_slide`, bank.slide), delaySec: 0.018, gain: 0.62, playbackRate: trim.rateBias * (1.03 + jitter()), lowpassHz: trim.lowpassHz, ...common },
        ]);
        return;
      case 'slide': {
        const surfaceUrl = this.pickSurfaceVariantUrl(`${surface}:slide`, bank.slide);
        // Stage 11 R2 Live Alpha Catch (`[S11R2-AUD-ALPHA-01]`): On `wool_felt`, `bank.slide` is already
        // `card_slide_01/02` — layering a second `card_slide` 12ms later caused a comb-filtered double-slide
        // flam on every Hearts Pass-3 click & wool-felt slide! Layer a single crisp `card_slide` + subtle
        // damped wool-felt cushion settle instead.
        if (surfaceUrl.includes('card_slide_')) {
          const feltSettleUrl = this.pickVariantUrl('felt_tap', SFX_VARIANTS.felt_tap);
          await this.playLayers([
            { url: surfaceUrl, gain: 0.64, playbackRate: trim.rateBias * (1.0 + jitter()), lowpassHz: trim.lowpassHz, ...common },
            { url: feltSettleUrl, delaySec: 0.014, gain: 0.20, playbackRate: 0.92 + jitter(), lowpassHz: 3400, ...common },
          ]);
          return;
        }
        const paperUrl = this.pickVariantUrl('card_slide', SFX_VARIANTS.card_slide);
        await this.playLayers([
          { url: surfaceUrl, gain: 0.56, playbackRate: trim.rateBias * (1.0 + jitter()), lowpassHz: trim.lowpassHz, ...common },
          { url: paperUrl, delaySec: 0.004, gain: 0.50, playbackRate: 1.01 + jitter(), lowpassHz: 15000, ...common },
        ]);
        return;
      }
      case 'slap': {
        const surfaceUrl = this.pickSurfaceVariantUrl(`${surface}:slap`, bank.slap);
        const paperUrl = this.pickVariantUrl('card_snap', SFX_VARIANTS.card_snap);
        await this.playLayers([
          { url: surfaceUrl, gain: 0.52, playbackRate: trim.rateBias * (1.0 + jitter()), lowpassHz: trim.lowpassHz, ...common },
          paperUrl !== surfaceUrl && { url: paperUrl, delaySec: 0.004, gain: 0.56, playbackRate: 1.0 + jitter(), lowpassHz: 15000, ...common },
        ]);
        return;
      }
      case 'meld':
        await this.playLayers([
          { url: this.pickSurfaceVariantUrl(`${surface}:meld_slap`, bank.slap), gain: 0.60, playbackRate: trim.rateBias * (0.98 + jitter()), lowpassHz: trim.lowpassHz, ...common },
          { url: this.pickVariantUrl('book_thump', SFX_VARIANTS.book_thump), delaySec: 0.046, gain: 0.52, playbackRate: trim.rateBias * (1.03 + jitter() * 0.5), lowpassHz: Math.min(13000, trim.lowpassHz), ...common },
          { url: this.pickVariantUrl('card_snap', SFX_VARIANTS.card_snap), delaySec: 0.090, gain: 0.30, playbackRate: 1.06 + jitter(), lowpassHz: 15000, ...common },
        ]);
        return;
      case 'sweep':
        await this.playLayers([
          { url: this.pickSurfaceVariantUrl(`${surface}:sweep_slide`, bank.slide), gain: 0.58, playbackRate: trim.rateBias * (0.94 + jitter()), lowpassHz: trim.lowpassHz, ...common },
          { url: this.pickVariantUrl('card_slide', SFX_VARIANTS.card_slide), delaySec: 0.044, gain: 0.48, playbackRate: 1.06 + jitter(), lowpassHz: 15000, ...common },
          { url: this.pickVariantUrl('card_slide', SFX_VARIANTS.card_slide), delaySec: 0.088, gain: 0.38, playbackRate: 0.98 + jitter(), lowpassHz: 14500, ...common },
          { url: this.pickVariantUrl('felt_tap', SFX_VARIANTS.felt_tap), delaySec: 0.138, gain: 0.44, playbackRate: 0.92 + jitter() * 0.5, lowpassHz: 13500, ...common },
        ]);
        return;
    }
  }

  public cancelDealCascade(): void {
    this.dealCascadeId += 1;
    if (this.activeDealCascadeVoices.size === 0) return;
    const voices = Array.from(this.activeDealCascadeVoices);
    this.activeDealCascadeVoices.clear();
    const ctx = this.ctx;
    for (const voice of voices) {
      try {
        if (ctx && ctx.state === 'running') {
          const now = ctx.currentTime;
          if (voice.startTime > now + 0.004) {
            if (typeof voice.gainNode.gain.cancelScheduledValues === 'function') {
              voice.gainNode.gain.cancelScheduledValues(now);
              voice.gainNode.gain.setValueAtTime(0, now);
            } else {
              voice.gainNode.gain.value = 0;
            }
            voice.source.stop(now);
            safeDisconnect(voice.source, voice.gainNode);
          } else {
            const g = voice.gainNode.gain as AudioParam & { cancelAndHoldAtTime?: (t: number) => AudioParam };
            if (typeof g.cancelScheduledValues === 'function' && typeof g.setValueAtTime === 'function' && typeof g.linearRampToValueAtTime === 'function') {
              const safeHeld = clampRange(g.value, 0.0001, Math.max(0.0001, voice.initialGain));
              if (typeof g.cancelAndHoldAtTime === 'function') {
                g.cancelAndHoldAtTime(now);
                if (g.value > voice.initialGain + 0.001) g.setValueAtTime(safeHeld, now);
              } else {
                g.cancelScheduledValues(now);
                g.setValueAtTime(safeHeld, now);
              }
              g.linearRampToValueAtTime(0.0001, now + 0.016);
              voice.source.stop(now + 0.018);
            } else {
              voice.source.stop();
            }
          }
        } else {
          voice.source.stop();
        }
      } catch { /* Ignore already stopped */ }
    }
  }

  public async playDealCascade(cardCount: number, intervalMs?: number): Promise<void> {
    this.cancelDealCascade();
    if (this.disposed || this.settings.sfxVolume <= 0.001 || !Number.isFinite(cardCount)) return;
    const requestedCount = Math.trunc(cardCount);
    if (requestedCount <= 0) return;

    const cascadeToken = this.dealCascadeId;
    const ticks = Math.min(requestedCount, MAX_DEAL_CASCADE_TICKS);
    const stepSec = (intervalMs !== undefined && Number.isFinite(intervalMs) ? clampRange(intervalMs, 22, 240) : ticks <= 8 ? 56 : 44) / 1000;
    const ctx = await this.ensureRunningSfxContext();
    if (!ctx || !this.sfxGain || this.disposed || cascadeToken !== this.dealCascadeId) return;

    const surface = this.resolveActiveSurface();
    const bank = SURFACE_FOLEY_URLS[surface] ?? SURFACE_FOLEY_URLS.wood_plank;
    const trim = SURFACE_ACOUSTIC_TRIM[surface];
    const snapUrls = Array.from(new Set(Array.from({ length: Math.min(3, SFX_VARIANTS.card_snap.length) }, () => this.pickVariantUrl('card_snap', SFX_VARIANTS.card_snap))));
    const slideUrls = Array.from(new Set([...bank.slide, ...SFX_VARIANTS.card_slide]));

    const [riffleBuf, settleBuf, loadedSnaps, loadedSlides] = await Promise.all([
      requestedCount >= 5 ? this.loadBuffer(this.pickVariantUrl('card_riffle', SFX_VARIANTS.card_riffle)) : Promise.resolve(null),
      this.loadBuffer(this.pickSurfaceVariantUrl(`${surface}:cascade_settle`, bank.slap)),
      Promise.all(snapUrls.map((u) => this.loadBuffer(u))),
      Promise.all(slideUrls.map((u) => this.loadBuffer(u))),
    ]);
    if (this.disposed || !this.sfxGain || cascadeToken !== this.dealCascadeId) return;

    this.stopActiveMascotChimes();
    this.trimActiveSfxVoicesTo(ctx, 0, true);

    const snapPool = loadedSnaps.filter((b): b is AudioBuffer => b !== null);
    const slidePool = loadedSlides.filter((b): b is AudioBuffer => b !== null);
    const now = ctx.currentTime;
    const leadInSec = riffleBuf ? 0.085 : 0;
    const effectiveTicks = riffleBuf ? 1 : Math.min(ticks, 2);

    if (riffleBuf) {
      this.scheduleLayeredBuffer(ctx, now, { buffer: riffleBuf, gain: 0.34, playbackRate: 1.06, lowpassHz: 15000, maxDurationSec: 0.34, trackCascade: true });
    }
    const compassCycle: readonly SeatCompass[] = ['south', 'west', 'north', 'east'];
    for (let i = 0; i < effectiveTicks; i += 1) {
      const delaySec = leadInSec + i * stepSec;
      const frac = effectiveTicks > 1 ? i / (effectiveTicks - 1) : 1;
      const isLast = i === effectiveTicks - 1;
      const seatPan = getSeatCompassPan(compassCycle[i % compassCycle.length]) * 0.82;
      const harmonicLift = 0.96 + 0.011 * Math.min(i, 10) + (Math.random() * 2 - 1) * 0.01;
      const slideBuf = slidePool.length > 0 ? slidePool[i % slidePool.length] : (snapPool[i % snapPool.length] ?? null);

      if (slideBuf) {
        this.scheduleLayeredBuffer(ctx, now, {
          buffer: slideBuf, delaySec, gain: isLast ? 0.56 : 0.48 - 0.10 * frac,
          playbackRate: trim.rateBias * harmonicLift, pan: seatPan, lowpassHz: trim.lowpassHz, maxDurationSec: 0.18, trackCascade: true,
        });
      }
      if (isLast && settleBuf) {
        this.scheduleLayeredBuffer(ctx, now, {
          buffer: settleBuf, delaySec: delaySec + 0.022, gain: 0.46, playbackRate: trim.rateBias * 0.98, pan: 0, lowpassHz: trim.lowpassHz, trackCascade: true,
        });
      }
    }
  }

  public async playInvalidTapReject(): Promise<void> {
    const nowMs = nowPerfMs();
    if (nowMs - this.lastInvalidTapAtMs < INVALID_TAP_COOLDOWN_MS) return;
    this.lastInvalidTapAtMs = nowMs;
    await this.playLayers([
      { url: SFX_VARIANTS.felt_tap[0], gain: 0.44, playbackRate: 0.92, pan: -0.05, lowpassHz: 1350, maxDurationSec: 0.14 },
      { url: SFX_VARIANTS.felt_tap[1] ?? SFX_VARIANTS.felt_tap[0], delaySec: 0.072, gain: 0.35, playbackRate: 0.78, pan: 0.05, lowpassHz: 1050, maxDurationSec: 0.16 },
      { url: SFX_VARIANTS.book_thump[0], delaySec: 0.074, gain: 0.18, playbackRate: 0.84, pan: 0, lowpassHz: 900, maxDurationSec: 0.16 },
    ]);
  }

  public async playShowdownStinger(moment: ShowdownStingerMoment): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const nowMs = nowPerfMs();
    if (nowMs - (this.lastStingerAtMs.get(moment) ?? -Infinity) < SHOWDOWN_STINGER_DEDUPE_MS) return;
    this.lastStingerAtMs.set(moment, nowMs);

    switch (moment) {
      case 'war_tie': {
        if (nowMs - this.lastWarTieClashAtMs < 180) return;
        this.lastWarTieClashAtMs = nowMs;
        await this.playLayers([
          { url: SURFACE_FOLEY_URLS.wood_plank.slap[0], gain: 0.56, playbackRate: 0.96, pan: -0.26, alwaysCreatePanner: true, sendToRoomTail: true },
          { url: SURFACE_FOLEY_URLS.leather_inlay.slap[0], delaySec: 0.022, gain: 0.54, playbackRate: 1.02, pan: 0.26, alwaysCreatePanner: true, sendToRoomTail: true },
          { url: SHOWDOWN_SFX_URLS.war_tie, delaySec: 0.036, gain: 0.72, playbackRate: 1.0, pan: 0, sendToRoomTail: true },
        ], { duck: [0.58, 0.78, -2.4, 1.05, 0.36] });
        return;
      }
      case 'gin':
        if (this.ctx && this.liveHardwareSourceNodes.size >= 5) this.trimActiveSfxVoicesTo(this.ctx, 2, false);
        await this.playLayers([
          { url: SHOWDOWN_SFX_URLS.gin, delaySec: 0.062, gain: 0.72, playbackRate: 1.0 },
          { url: SFX_VARIANTS.book_thump[0], gain: 0.50, playbackRate: 1.03, pan: -0.10, sendToRoomTail: true },
          { url: this.pickVariantUrl('chip_clink', SFX_VARIANTS.chip_clink), delaySec: 0.024, gain: 0.38, playbackRate: 1.06, pan: 0.14, sendToRoomTail: true },
        ], { duck: [0.40, 0.62, -3.8, 1.45, 0.50] });
        return;
      case 'undercut':
        if (this.ctx && this.liveHardwareSourceNodes.size >= 5) this.trimActiveSfxVoicesTo(this.ctx, 2, false);
        await this.playLayers([
          { url: SHOWDOWN_SFX_URLS.undercut, delaySec: 0.082, gain: 0.68, playbackRate: 1.0 },
          { url: this.pickVariantUrl('card_snap', SFX_VARIANTS.card_snap), gain: 0.50, playbackRate: 1.08, pan: -0.22, sendToRoomTail: true },
          { url: this.pickVariantUrl('chip_clink', SFX_VARIANTS.chip_clink), delaySec: 0.048, gain: 0.40, playbackRate: 1.04, pan: 0.22, sendToRoomTail: true },
        ], { duck: [0.42, 0.64, -3.8, 1.30, 0.48] });
        return;
      case 'shoot_moon':
        this.lastShootMoonAtMs = nowMs;
        this.lastHandOutcomeWinAtMs = nowMs;
        if (this.ctx && this.liveHardwareSourceNodes.size >= 5) this.trimActiveSfxVoicesTo(this.ctx, 2, false);
        this.triggerPreRevealSilenceDrop(220);
        await this.playLayers([
          { url: this.pickVictoryCeremonyUrl(true), delaySec: 0.115, gain: 0.82, playbackRate: 1.0 },
          { url: SFX_VARIANTS.book_thump[0], gain: 0.56, playbackRate: 0.94, sendToRoomTail: true },
          { url: SFX_VARIANTS.card_riffle[0], delaySec: 0.030, gain: 0.48, playbackRate: 1.04, maxDurationSec: 0.38, sendToRoomTail: true },
        ], { duck: [0.42, 0.64, -3.4, 2.20, 0.52] });
        if (this.isStudioCrowdEnabled()) void this.playBroadcastCrowdReaction('applause', 0.85);
        return;
      case 'queen_spades': {
        const hbJustFired = nowMs - this.lastHeartsBrokenStingAtMs < 200;
        this.lastQSpadeStingAtMs = nowMs;
        if (this.ctx && this.liveHardwareSourceNodes.size >= 6) this.trimActiveSfxVoicesTo(this.ctx, 2, false);
        this.triggerPreRevealSilenceDrop(180);
        const qBase = hbJustFired ? 0.220 : 0;
        await this.playLayers([
          { url: MICRO_WIN_SFX_URLS.qspade, delaySec: qBase + 0.026, gain: 0.74, playbackRate: 1.0 },
          { url: SURFACE_FOLEY_URLS.polished_slate.slap[0], delaySec: qBase, gain: 0.60, playbackRate: 0.94, sendToRoomTail: true },
        ], { duck: [0.56, 0.76, -2.6, 1.25, 0.42] });
        return;
      }
      case 'hook_win':
        await this.playLayers([
          { url: SFX_VARIANTS.hook_win[0], delaySec: 0.082, gain: 0.66, playbackRate: 1.0 },
          { url: SFX_VARIANTS.brass_coin[0], gain: 0.44, playbackRate: 1.0, pan: -0.18, sendToRoomTail: true },
          { url: this.pickVariantUrl('chip_clink', SFX_VARIANTS.chip_clink), delaySec: 0.036, gain: 0.40, playbackRate: 1.02, pan: 0.20, sendToRoomTail: true },
        ], { duck: [0.60, 0.78, -2.8, 1.10, 0.42] });
        return;
      case 'hand_win':
      case 'match_win': {
        const isMatch = moment === 'match_win';
        const isChipTableGame = this.activeGameId === 'poker_holdem' || this.activeGameId === 'blackjack';
        // Stage 13 `[U1-AUD-03]`: If `playBossCrownVictory()` (`boss_crown_fanfare.mp3` in D major) just fired within 2.8s,
        // NEVER blast `win_ceremony.mp3` (Bb/C major) on top of it — only allow tactile chip sweep on casino tables!
        const bossCrownOwnsFanfare = nowMs - this.lastBossCrownAtMs < 2800;
        if (bossCrownOwnsFanfare && !isChipTableGame) return;
        if (isChipTableGame) this.lastChipPotSweepAtMs = nowMs;
        if (!bossCrownOwnsFanfare && this.ctx && this.liveHardwareSourceNodes.size >= 5) {
          this.trimActiveSfxVoicesTo(this.ctx, 2, false);
        }
        // Stage 8/10 Casino Elevation: weighted ceramic chip pot-sweep replaces scorepad_pencil on Hold'em & Blackjack wins!
        await this.playLayers([
          !bossCrownOwnsFanfare && { url: this.pickVictoryCeremonyUrl(isMatch), delaySec: isChipTableGame ? 0.115 : 0.090, gain: isMatch ? 0.84 : 0.72, playbackRate: 1.0 },
          { url: SFX_VARIANTS.felt_tap[0], gain: 0.36, playbackRate: 1.02, pan: -0.12, lowpassHz: 14500, sendToRoomTail: true },
          isChipTableGame
            ? { url: SFX_VARIANTS.chip_pot_sweep[0], delaySec: 0.026, gain: 0.76, playbackRate: 1.0, pan: 0.10, sendToRoomTail: true }
            : { url: SFX_VARIANTS.scorepad_pencil[0], delaySec: 0.032, gain: 0.38, playbackRate: 1.0, pan: 0.16, lowpassHz: 15000, sendToRoomTail: true },
        ], bossCrownOwnsFanfare ? undefined : { duck: [isMatch ? 0.36 : 0.48, 0.64, -3.6, isMatch ? 2.40 : 1.95, 0.55] });
        if (isMatch && !bossCrownOwnsFanfare && this.isStudioCrowdEnabled()) void this.playBroadcastCrowdReaction('applause', 0.85);
        return;
      }
      case 'hand_push':
        await this.playLayers([
          { url: NORTH_STAR_BROADCAST_SFX_URLS.handPushCadence, fallbackUrl: SFX_VARIANTS.hook_call[0], delaySec: 0.038, gain: 0.86, playbackRate: 1.0 },
          { url: SFX_VARIANTS.felt_tap[0], gain: 0.26, playbackRate: 0.98, pan: -0.08, lowpassHz: 14500, sendToRoomTail: true },
        ], { duck: [0.56, 0.78, -2.4, 1.15, 0.42] });
        return;
      case 'hand_loss':
      case 'match_loss': {
        const isMatchLoss = moment === 'match_loss';
        const isBlackjack = this.activeGameId === 'blackjack';
        if (this.ctx && this.liveHardwareSourceNodes.size >= 5) this.trimActiveSfxVoicesTo(this.ctx, 2, false);
        const lossUrl = SHOWDOWN_LOSS_VARIANTS[this.lossCadenceCursor % SHOWDOWN_LOSS_VARIANTS.length] ?? SHOWDOWN_SFX_URLS.hand_loss;
        this.lossCadenceCursor = (this.lossCadenceCursor + 1) % SHOWDOWN_LOSS_VARIANTS.length;
        await this.playLayers([
          { url: lossUrl, delaySec: 0.080, gain: isMatchLoss ? 0.88 : 0.78, playbackRate: isMatchLoss ? 0.96 : 1.0 },
          { url: SFX_VARIANTS.felt_tap[0], gain: 0.34, playbackRate: 0.90, pan: -0.10, lowpassHz: 14000, sendToRoomTail: true },
          isBlackjack
            ? { url: SFX_VARIANTS.chip_bet_single[0], delaySec: 0.024, gain: 0.36, playbackRate: 0.92, pan: 0, panEnd: 0.16, panRampSec: 0.18, alwaysCreatePanner: true, sendToRoomTail: true }
            : { url: SFX_VARIANTS.card_slide[0], delaySec: 0.036, gain: 0.30, playbackRate: 0.94, pan: 0.14, lowpassHz: 14500, maxDurationSec: 0.24, sendToRoomTail: true },
        ], { duck: [isMatchLoss ? 0.44 : 0.56, 0.70, -3.2, isMatchLoss ? 1.75 : 1.40, 0.48] });
        if (isMatchLoss && this.isStudioCrowdEnabled()) void this.playBroadcastCrowdReaction('gasp', 0.70);
        return;
      }
    }
  }

  public async preloadCore(): Promise<void> {
    if (this.disposed) return;
    if (!this.ensureContext()) return;
    const offline = isBrowserOffline();
    const ambUrl = offline ? './audio/ambience/park_bench.mp3' : WORLD_AMBIENCE_URLS[this.worldId];
    const surfaceBank = SURFACE_FOLEY_URLS[this.resolveActiveSurface()] ?? SURFACE_FOLEY_URLS.wood_plank;
    const urls = offline
      ? Array.from(OFFLINE_PRECACHED_SFX_URLS)
      : Array.from(new Set([
          ...SFX_VARIANTS.ui_click, ...SFX_VARIANTS.card_slide, ...SFX_VARIANTS.card_snap,
          ...SFX_VARIANTS.felt_tap, ...SFX_VARIANTS.book_thump, SFX_VARIANTS.card_riffle[0],
          ...surfaceBank.slap, ...surfaceBank.slide, ...HAND_SCRUB_TICK_URLS,
          ...Object.values(MENU_UI_SFX_URLS), ...WAR_ESCALATION_URLS.burn, WAR_ESCALATION_URLS.flip,
          BROADCAST_MICRO_FOLEY_URLS.table_cam_whoosh,
        ].filter((u): u is string => Boolean(u))));

    await Promise.all([
      ...urls.map((url) => this.loadBuffer(url)),
      ambUrl ? this.loadCompressedOrWavBuffer(ambUrl) : Promise.resolve(null),
    ]);
  }

  private warmVenueSurfaceFoley(worldId: WorldId): void {
    if (this.disposed || isBrowserOffline() || !this.ctx) return;
    const bank = SURFACE_FOLEY_URLS[getWorldDef(worldId).audioSurfaceTag];
    if (!bank) return;
    for (const u of [...bank.slap, ...bank.slide]) {
      if (!this.bufferCache.has(u)) void this.loadBuffer(u);
    }
  }

  private arePartnerChimesEnabled(): boolean { return this.settings.partnerChimes !== false; }
  public getCameraAudioPerspective(): CameraAudioPerspective { return this.cameraPerspective; }

  public setCameraPerspectiveMix(perspective: CameraAudioPerspective, opts?: CameraPerspectiveMixOptions): void {
    if (this.disposed) return;
    const changed = this.cameraPerspective !== perspective;
    this.cameraPerspective = perspective;
    const rampSec = clampRange((opts?.transitionMs ?? 120) / 1000, 0.04, 0.45);
    this.ensureContext();
    this.applyBroadcastMixTargets(rampSec);
    if (changed && this.settings.sfxVolume > 0.001) {
      const nowMs = nowPerfMs();
      if (nowMs - this.lastCameraPerspectiveTickAtMs >= 680) {
        this.lastCameraPerspectiveTickAtMs = nowMs;
        if (perspective === 'iso_0deg' || perspective === 'split_multi') void this.playBroadcastCamCutClick();
        else if (perspective === 'overhead_felt') void this.playMicroTactileTick('table_cam_lock');
      }
    }
  }

  // Permanent Zero-Voice & Zero-Action-Music no-op shims retained strictly for external caller compatibility:
  public async playSpokenCall(_m: MascotId, _i: SpokenCallIntent, _s?: AnySeatCompass): Promise<void> { return; }
  public async playAnimalVocal(_m: MascotId, _mood: AnimalVocalMood, _s?: AnySeatCompass): Promise<void> { return; }
  public getActiveVocalEnvelope(_m?: MascotId | string): number { return 0; }
  public playCamaraderieReactionChain(_r: ReadonlyArray<CamaraderieReactionItem>, _g = 360): void { return; }
  public async playBroadcastChannelIdent(_s?: BroadcastAudioStyle): Promise<void> { return; }
  public async playBroadcastWipe(_t?: string): Promise<void> { return; }
  public async playBroadcastInstantReplaySting(_k?: string): Promise<void> { return; }
  public async playBroadcastDramaticRiser(_i?: number): Promise<void> { return; }
  public async playBroadcastDramaMoment(_k: BroadcastDramaMomentKind): Promise<void> { return; }

  private nextAntiRepeatPitchRate(key: string, maxSemitones = 0.45): number {
    const prevSign = this.lastMicroPitchSign.get(key) ?? (Math.random() < 0.5 ? -1 : 1);
    const sign: 1 | -1 = prevSign === 1 ? -1 : 1;
    this.lastMicroPitchSign.set(key, sign);
    const minSemi = Math.min(0.18, maxSemitones * 0.45);
    return Math.pow(2, (sign * (minSemi + Math.random() * Math.max(0.01, maxSemitones - minSemi))) / 12);
  }

  private nextOrganicVelocityGain(key: string): number {
    const prevSign = this.lastMicroPitchSign.get(key) ?? (Math.random() < 0.5 ? -1 : 1);
    const sign: 1 | -1 = prevSign === 1 ? -1 : 1;
    this.lastMicroPitchSign.set(key, sign);
    return clampRange(1 + sign * (0.022 + Math.random() * 0.033), 0.94, 1.055);
  }

  public async playMascotChime(mascotId: MascotId, seatCompass?: AnySeatCompass): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001 || !this.arePartnerChimesEnabled()) return;
    const url = MASCOT_CHIME_URLS[mascotId];
    if (!url) return;
    const nowMs = nowPerfMs();
    if (nowMs - this.lastMascotMotifAtMs < MASCOT_MOTIF_COOLDOWN_MS) return;
    const prevAt = this.lastMascotMotifAtMs;
    this.lastMascotMotifAtMs = nowMs;
    const rollback = () => { if (this.lastMascotMotifAtMs === nowMs) this.lastMascotMotifAtMs = prevAt; };

    const ctx = await this.ensureRunningSfxContext();
    if (!ctx || !this.sfxGain || this.disposed) { rollback(); return; }
    const buffer = await this.loadBuffer(url);
    if (!buffer || this.disposed || !this.sfxGain || this.settings.sfxVolume <= 0.001 || !this.arePartnerChimesEnabled()) {
      rollback();
      return;
    }
    if (this.activeMascotChimeVoices.size >= MAX_CONCURRENT_MASCOT_CHIMES) this.stopActiveMascotChimes();
    this.duckMixPocket(0.74, 0.84, -2.0, clampRange((buffer.duration || 0.65) * 0.85, 0.28, 1.05), 0.38);
    this.scheduleLayeredBuffer(ctx, ctx.currentTime, {
      buffer, gain: 0.64, playbackRate: this.nextAntiRepeatPitchRate(`chime:${mascotId}`, 0.38),
      pan: getSeatCompassPan(seatCompass), alwaysCreatePanner: Boolean(seatCompass), trackMascotChime: true,
    });
  }

  public setBroadcastTensionMix(tension01: number, durationMs = 450, heartRateBpm?: number): void {
    if (this.disposed) return;
    const rampSec = clampRange(durationMs, 40, 4000) / 1000;
    if (this.settings.ownMusicMode) {
      this.tensionLevel01 = clamp01(tension01);
      this.stopTensionPulseImmediate();
      this.stopTensionHeartbeatBpmImmediate();
      return;
    }
    if (this.isCasualParlorGame()) {
      this.tensionLevel01 = 0;
      this.stopTensionPulseImmediate();
      this.stopTensionHeartbeatBpmImmediate();
      this.ensureContext();
      this.applyBroadcastMixTargets(rampSec);
      return;
    }
    this.tensionLevel01 = clamp01(tension01);
    this.ensureContext();
    this.applyBroadcastMixTargets(rampSec);
    if (typeof heartRateBpm === 'number' && Number.isFinite(heartRateBpm) && heartRateBpm > 0 && this.tensionLevel01 >= 0.55) {
      this.setTensionHeartbeatBpm(heartRateBpm);
    } else if (this.tensionLevel01 < 0.25) {
      this.stopTensionHeartbeatBpmImmediate();
    }
    this.syncTensionPulseLayer(rampSec);
  }

  public setClutchMode(level01: number): void {
    if (this.disposed) return;
    const clamped = Number.isFinite(level01) ? clamp01(level01) : 0;
    if (this.isCasualParlorGame() || this.settings.ownMusicMode) {
      this.clutchModeLevel01 = 0;
      this.stopTensionPulseImmediate();
      this.ensureContext();
      this.applyBroadcastMixTargets(0.32);
      return;
    }
    this.clutchModeLevel01 = clamped;
    this.ensureContext();
    this.applyBroadcastMixTargets(0.32);
    this.syncTensionPulseLayer(0.32);
  }

  public async playClutchCardSnap(): Promise<void> {
    const nowMs = nowPerfMs();
    if (nowMs - this.lastClutchCardSnapAtMs < 180) return;
    this.lastClutchCardSnapAtMs = nowMs;
    await this.playLayers(
      [{ url: SUPERSTAR_WAVE_SFX_URLS.clutchCardSnap, gain: 0.94, playbackRate: 1.0, sendToRoomTail: true }],
      { duck: [0.56, 0.72, -2.8, 0.55, 0.34] },
    );
  }

  /**
   * Stage 13 Tripod Clutch Hush (`-5.5 dB` smooth `200ms` radio & ambience studio hush + close-mic linen corner tension):
   * Works across ALL 8 games (Hold'em All-In River, War 4th-card flip, Old Maid Final-2 50/50 pluck,
   * Blackjack Double-Down reveal, Hearts Q♠ dump, Gin Knock reveal). ZERO horror-synth drones, `0.0000` Own Music leak,
   * and auto-releases safely after `2,600ms` if `playClutchDecidingCardImpact` is bypassed by a menu/skip!
   */
  public async playClutchAnticipationHush(intensity01 = 1.0): Promise<void> {
    if (this.disposed) return;
    const clamped = Number.isFinite(intensity01) ? clampRange(intensity01, 0.35, 1.0) : 1.0;
    this.clutchHushTimer = this.clearTimer(this.clutchHushTimer);
    if (!this.settings.ownMusicMode) {
      this.clutchHushActive = true;
      this.clutchHushIntensity01 = clamped;
      this.ensureContext();
      this.applyBroadcastMixTargets(0.20);
      this.clutchHushTimer = this.scheduleTrackedTimeout(() => {
        this.clutchHushTimer = null;
        if (this.disposed || !this.clutchHushActive) return;
        this.clutchHushActive = false;
        this.clutchHushIntensity01 = 0;
        if (!this.settings.ownMusicMode) this.applyBroadcastMixTargets(0.34);
      }, 2600);
    } else {
      this.clutchHushActive = false;
      this.clutchHushIntensity01 = 0;
    }

    if (this.settings.sfxVolume <= 0.001) return;
    const nowMs = nowPerfMs();
    if (nowMs - this.lastClutchHushAtMs < 220) return;
    this.lastClutchHushAtMs = nowMs;

    await this.playLayers([
      {
        url: SFX_VARIANTS.poker_hole_squeeze[0],
        delaySec: 0,
        gain: 0.44 * clamped,
        playbackRate: 0.96 + 0.06 * clamped,
        highpassHz: 220,
        maxDurationSec: 0.30,
        sendToRoomTail: true,
      },
      {
        url: HAND_SCRUB_TICK_URLS[1] ?? HAND_SCRUB_TICK_URLS[0],
        delaySec: 0.068,
        gain: 0.36 * clamped,
        playbackRate: 1.02,
      },
    ]);
  }

  /**
   * Stage 13 Deciding-Card Impact & Studio Mix Release:
   * Hyper-tactile close-mic deciding card snap + outcome-matched physical payoff, releasing the `-5.5 dB`
   * Tripod Clutch Hush smoothly back to `0 dB`!
   */
  public async playClutchDecidingCardImpact(
    outcome: ClutchDecidingOutcome,
    seatCompass?: AnySeatCompass,
  ): Promise<void> {
    if (this.disposed) return;
    this.clutchHushTimer = this.clearTimer(this.clutchHushTimer);
    const wasHushed = this.clutchHushActive;
    this.clutchHushActive = false;
    this.clutchHushIntensity01 = 0;
    if (wasHushed && !this.settings.ownMusicMode) {
      this.ensureContext();
      this.applyBroadcastMixTargets(0.34);
    }

    if (this.settings.sfxVolume <= 0.001) return;
    const nowMs = nowPerfMs();
    if (nowMs - this.lastClutchDecidingImpactAtMs < 160) return;
    this.lastClutchDecidingImpactAtMs = nowMs;
    this.lastClutchCardSnapAtMs = nowMs;

    // Stage 13 `[U1-AUD-03]`: Fade any early `win_ceremony` / stinger stem cleanly in 22ms so D-major Boss Crown Horns
    // NEVER collide polytonally with Bb/C-major match outcome stingers!
    if (this.ctx && this.liveHardwareSourceNodes.size >= 3) {
      this.trimActiveSfxVoicesTo(this.ctx, 1, true);
    }

    const pan = getSeatCompassPan(seatCompass);
    const hasSeat = Boolean(seatCompass);

    if (outcome === 'win') {
      await this.playLayers([
        { url: SUPERSTAR_WAVE_SFX_URLS.clutchCardSnap, delaySec: 0, gain: 0.88, playbackRate: 1.02, pan, alwaysCreatePanner: hasSeat, sendToRoomTail: true },
        { url: STAGE9_STORYTELLING_SFX_URLS.pokerHandUpgrade, delaySec: 0.048, gain: 0.48, playbackRate: 1.03, pan: clampRange(pan * 0.4, -0.3, 0.3), alwaysCreatePanner: hasSeat },
        { url: SFX_VARIANTS.book_thump[0], delaySec: 0.018, gain: 0.46, playbackRate: 1.0, pan, alwaysCreatePanner: hasSeat, sendToRoomTail: true },
      ], { duck: [0.62, 0.76, -2.2, 0.65, 0.34] });
      return;
    }

    if (outcome === 'shock') {
      // Stage 13 `[U1-AUD-04]`: Pure physical close-mic deciding-card shock impact (`clutch_card_snap` + slate slam + nervous tick).
      // NEVER embed `qspade_shock.mp3` here: `main.ts` passes `'shock'` whenever `potSweepWinnerSeatId` is null mid-hand
      // (Hold'em All-In Flop/Turn/River, BJ Double-Down, War tie, Hearts Q♠ trick), which would play a wrong-game string stab
      // on Hold'em/BJ AND double-flam `qspade_shock.mp3` +386ms after `playMicroWinCelebration('qspade')`!
      await this.playLayers([
        { url: SUPERSTAR_WAVE_SFX_URLS.clutchCardSnap, delaySec: 0, gain: 0.86, playbackRate: 1.05, pan, alwaysCreatePanner: hasSeat, sendToRoomTail: true },
        { url: SURFACE_FOLEY_URLS.polished_slate.slap[0], delaySec: 0.016, gain: 0.54, playbackRate: 0.96, pan, alwaysCreatePanner: hasSeat, sendToRoomTail: true },
        { url: STAGE13_ULTRA_SFX_URLS.tellNervousCardTick, delaySec: 0.044, gain: 0.46, playbackRate: 1.04, pan: clampRange(pan * 0.45, -0.35, 0.35), alwaysCreatePanner: hasSeat },
      ], { duck: [0.58, 0.74, -2.4, 0.72, 0.34] });
      return;
    }

    await this.playLayers([
      { url: SUPERSTAR_WAVE_SFX_URLS.clutchCardSnap, delaySec: 0, gain: 0.76, playbackRate: 0.94, lowpassHz: 8600, pan, alwaysCreatePanner: hasSeat, sendToRoomTail: true },
      { url: STAGE13_ULTRA_SFX_URLS.tellRailThudSoft, delaySec: 0.032, gain: 0.52, playbackRate: 0.98, pan, alwaysCreatePanner: hasSeat, sendToRoomTail: true },
    ], { duck: [0.68, 0.80, -1.8, 0.55, 0.32] });
  }

  /**
   * Stage 13 Zero-Vocal Physical Tabletop Character-Tell Foley (`>= 1,400ms` hard rate-limit!):
   * Pairs 6-state HD PiP facial reactions (`sweat_pressure`, `shock_jolt`, `busted_groan`, `smug_win`, `study_cards`)
   * with subtle, unmistakable physical tabletop object foley — 100% real acoustic props, ZERO animal/human voices!
   */
  public async playReactionTellFoley(
    reaction: ReactionTellKind | string,
    seatCompass?: AnySeatCompass,
  ): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const norm = typeof reaction === 'string' ? reaction.trim().toLowerCase() : '';
    if (!norm || norm === 'neutral') return;

    const nowMs = nowPerfMs();
    if (nowMs - this.lastReactionTellAtMs < 1450) return;

    const pan = getSeatCompassPan(seatCompass);
    const hasSeat = Boolean(seatCompass);

    if (norm === 'sweat_pressure') {
      this.lastReactionTellAtMs = nowMs;
      await this.playLayers([{
        url: STAGE13_ULTRA_SFX_URLS.tellNervousCardTick,
        gain: 0.62,
        playbackRate: this.nextAntiRepeatPitchRate('tell:nervous_tick', 0.24),
        pan,
        alwaysCreatePanner: hasSeat,
        sendToRoomTail: true,
      }]);
      return;
    }

    if (norm === 'shock_jolt' || norm === 'busted_groan') {
      this.lastReactionTellAtMs = nowMs;
      await this.playLayers([{
        url: STAGE13_ULTRA_SFX_URLS.tellRailThudSoft,
        gain: norm === 'shock_jolt' ? 0.76 : 0.68,
        playbackRate: (norm === 'busted_groan' ? 0.95 : 1.02) * this.nextAntiRepeatPitchRate('tell:rail_thud', 0.18),
        presenceBoostDb: 2.2,
        pan,
        alwaysCreatePanner: hasSeat,
        sendToRoomTail: true,
      }]);
      return;
    }

    if (norm === 'smug_win') {
      this.lastReactionTellAtMs = nowMs;
      await this.playLayers([{
        url: STAGE13_ULTRA_SFX_URLS.tellConfidentSnap,
        gain: 0.64,
        playbackRate: this.nextAntiRepeatPitchRate('tell:confident_snap', 0.22),
        pan,
        alwaysCreatePanner: hasSeat,
        sendToRoomTail: true,
      }]);
      return;
    }

    if (norm === 'study_cards') {
      this.lastReactionTellAtMs = nowMs;
      const url = DECOY_FIDDLE_URLS[this.reactionTellStudyCursor % Math.max(1, DECOY_FIDDLE_URLS.length)] ?? DECOY_FIDDLE_URLS[0];
      this.reactionTellStudyCursor = (this.reactionTellStudyCursor + 1) % Math.max(1, DECOY_FIDDLE_URLS.length);
      await this.playLayers([{
        url,
        gain: 0.48,
        playbackRate: this.nextAntiRepeatPitchRate('tell:study_cards', 0.22),
        pan,
        alwaysCreatePanner: hasSeat,
        highpassHz: 300,
        sendToRoomTail: true,
      }]);
    }
  }

  /**
   * Stage 13 Boss Tour Crown Challenge & Victory Acoustic Flourish (`The Club` 6-Room Boss Tour):
   * Warm, triumphant `~1.84s` live studio French-horn/brass ensemble + concert timpani fanfare (`boss_crown_fanfare.mp3`),
   * ZERO crowd vocal cheers, `0.0000` Own Music Mode leak!
   */
  public async playBossCrownVictory(seatCompass?: AnySeatCompass): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const nowMs = nowPerfMs();
    if (nowMs - this.lastBossCrownAtMs < 350) return;
    this.lastBossCrownAtMs = nowMs;
    this.lastHandOutcomeWinAtMs = nowMs;

    // Stage 13 `[U1-AUD-03]`: Fade any early `win_ceremony` / stinger stem cleanly in 22ms so D-major Boss Crown Horns
    // NEVER collide polytonally with Bb/C-major match outcome stingers!
    if (this.ctx && this.liveHardwareSourceNodes.size >= 3) {
      this.trimActiveSfxVoicesTo(this.ctx, 1, true);
    }
    this.triggerPreRevealSilenceDrop(180);

    const pan = getSeatCompassPan(seatCompass);
    const hasSeat = Boolean(seatCompass);
    await this.playLayers([
      {
        url: STAGE13_ULTRA_SFX_URLS.bossCrownFanfare,
        delaySec: 0.032,
        gain: 0.88,
        playbackRate: 1.0,
        pan: clampRange(pan * 0.35, -0.25, 0.25),
        alwaysCreatePanner: hasSeat,
      },
      {
        url: SFX_VARIANTS.book_thump[0],
        delaySec: 0,
        gain: 0.52,
        playbackRate: 0.96,
        pan,
        alwaysCreatePanner: hasSeat,
        sendToRoomTail: true,
      },
    ], { duck: [0.38, 0.58, -3.6, 1.92, 0.52] });
  }

  /**
   * Stage 14 Effort-Scaled 3-Tier Victory Celebration Choreography (`src/core/victoryCelebrations.ts`):
   * - **Tier 1 (`quick_hand_spark`)**: Crisp, non-stacking instant felt payoff (`natural_21_shimmer`, `poker_pot_sweep`, `quick_spark_chime`) with `0ms` Rebet friction.
   * - **Tier 2 (`club_match_ovation`)**: Warm rotating `win_ceremony` ensemble + table settle + optional polite gallery applause.
   * - **Tier 3 (`grand_marathon_spectacle`)**: `180ms` pre-reveal silence drop + `boss_crown_fanfare.mp3` + venue-authentic backdrop spectacle
   *   (`celebration_pelagic_shimmer.mp3` in underwater Aquarium vs `celebration_exterior_fireworks.mp3` muffled behind window glass `3,600 Hz` indoors or open-sky `12,500 Hz` at Park Lakefront).
   * Strictly `0` banned Stage-7 action files, `0` voices, and `0.0000` Own Music Mode leak!
   */
  public async playVictoryCelebration(plan: VictoryCelebrationAudioInput): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001 || !plan) return;
    const nowMs = nowPerfMs();
    const tier = plan.tier;
    const cue = plan.celebrationSoundCue;
    const minDedupeMs = tier === 'quick_hand_spark' ? 140 : 320;
    if (nowMs - this.lastVictoryCelebrationAtMs < minDedupeMs) return;
    this.lastVictoryCelebrationAtMs = nowMs;
    this.lastHandOutcomeWinAtMs = nowMs;

    const seatCompass = 'seatCompass' in plan ? plan.seatCompass : undefined;
    const pan = getSeatCompassPan(seatCompass);
    const hasSeat = Boolean(seatCompass);

    // 1. Tier 1 (`quick_hand_spark`): non-stacking instant hand payoff (zero blocking on rapid Blackjack Rebet / Poker Next Hand)
    if (tier === 'quick_hand_spark') {
      if (this.ctx && (nowMs - this.lastTier1SparkAtMs < 950 || this.liveHardwareSourceNodes.size >= 5)) {
        this.trimActiveSfxVoicesTo(this.ctx, 1, true);
      }
      this.lastTier1SparkAtMs = nowMs;

      if (cue === 'natural_21_shimmer') {
        await this.playLayers([
          { url: SFX_VARIANTS.chip_stack_push[0], delaySec: 0, gain: 0.66, playbackRate: 1.04, pan, alwaysCreatePanner: hasSeat, sendToRoomTail: true },
          { url: SFX_VARIANTS.blackjack_natural_21[0], delaySec: 0.045, gain: 0.88, playbackRate: 1.0 },
        ], { duck: [0.42, 0.64, -3.2, 1.55, 0.44] });
        return;
      }

      if (cue === 'poker_pot_sweep' || plan.gameId === 'poker_holdem') {
        this.lastChipPotSweepAtMs = nowMs;
        await this.playLayers([
          { url: SFX_VARIANTS.chip_pot_sweep[0], delaySec: 0, gain: 0.84, playbackRate: 1.0, pan, alwaysCreatePanner: hasSeat, sendToRoomTail: true },
          { url: SFX_VARIANTS.trio_chime[0], delaySec: 0.065, gain: 0.44, playbackRate: 1.02 },
        ], { duck: [0.76, 0.86, -1.6, 0.82, 0.34] });
        return;
      }

      await this.playLayers([
        { url: SFX_VARIANTS.trio_chime[0], delaySec: 0, gain: 0.68, playbackRate: 1.0, pan: clampRange(pan * 0.35, -0.25, 0.25), alwaysCreatePanner: hasSeat },
        { url: SFX_VARIANTS.felt_tap[0], delaySec: 0.024, gain: 0.42, playbackRate: 1.04, pan, alwaysCreatePanner: hasSeat, sendToRoomTail: true },
      ], { duck: [0.80, 0.88, -1.4, 0.72, 0.32] });
      return;
    }

    // 2. Tier 3 (`grand_marathon_spectacle` / `'royal_crown_fanfare'` when marathon spectacle is active)
    if (tier === 'grand_marathon_spectacle') {
      this.lastBossCrownAtMs = nowMs;
      if (this.ctx && this.liveHardwareSourceNodes.size >= 3) {
        this.trimActiveSfxVoicesTo(this.ctx, 1, true);
      }
      this.triggerPreRevealSilenceDrop(180);

      const effWorld: WorldId = plan.worldId ?? this.worldId;
      const backdropKind = plan.venueStaging?.backdropEffectKind;
      const isPelagic =
        effWorld === 'aquarium_slate' ||
        effWorld === 'reef' ||
        backdropKind === 'pelagic_bioluminescent_lightshow';
      const behindGlass =
        plan.venueStaging?.exteriorWindowMasked !== undefined
          ? Boolean(plan.venueStaging.exteriorWindowMasked)
          : effWorld !== 'park_bench';

      const backdropUrl = isPelagic
        ? VICTORY_CELEBRATION_SFX_URLS.pelagicShimmer
        : VICTORY_CELEBRATION_SFX_URLS.exteriorFireworks;
      const backdropGain = isPelagic ? 0.72 : behindGlass ? 0.68 : 0.78;
      const backdropLpHz = isPelagic ? 14000 : behindGlass ? 3600 : 12500;

      await this.playLayers([
        {
          url: STAGE13_ULTRA_SFX_URLS.bossCrownFanfare,
          delaySec: 0.032,
          gain: 0.88,
          playbackRate: 1.0,
          pan: clampRange(pan * 0.35, -0.25, 0.25),
          alwaysCreatePanner: hasSeat,
        },
        {
          url: backdropUrl,
          delaySec: 0.34,
          gain: backdropGain,
          playbackRate: 1.0,
          lowpassHz: backdropLpHz,
        },
        {
          url: SFX_VARIANTS.book_thump[0],
          delaySec: 0,
          gain: 0.52,
          playbackRate: 0.96,
          pan,
          alwaysCreatePanner: hasSeat,
          sendToRoomTail: true,
        },
      ], { duck: [0.36, 0.54, -3.8, 2.65, 0.56] });
      if (this.isStudioCrowdEnabled()) void this.playBroadcastCrowdReaction('applause', 0.90);
      return;
    }

    // 3. Tier 2 (`club_match_ovation`): warm rotating club victory ceremony + optional royal crown accent when equipped
    if (this.ctx && this.liveHardwareSourceNodes.size >= 4) {
      this.trimActiveSfxVoicesTo(this.ctx, 1, true);
    }
    this.triggerPreRevealSilenceDrop(160);
    const useRoyalStyle = cue === 'royal_crown_fanfare';
    if (useRoyalStyle) this.lastBossCrownAtMs = nowMs;
    const fanfareUrl = useRoyalStyle
      ? STAGE13_ULTRA_SFX_URLS.bossCrownFanfare
      : this.pickVictoryCeremonyUrl(true);
    await this.playLayers([
      {
        url: fanfareUrl,
        delaySec: 0.028,
        gain: 0.86,
        playbackRate: 1.0,
        pan: clampRange(pan * 0.35, -0.25, 0.25),
        alwaysCreatePanner: hasSeat,
      },
      {
        url: SFX_VARIANTS.chip_pot_sweep[0],
        delaySec: 0,
        gain: 0.52,
        playbackRate: 1.02,
        pan,
        alwaysCreatePanner: hasSeat,
        sendToRoomTail: true,
      },
    ], { duck: [0.42, 0.62, -3.2, 1.85, 0.48] });
    if (this.isStudioCrowdEnabled()) void this.playBroadcastCrowdReaction('applause', 0.82);
  }

  public async playHotStreakFanfare(multiplier: number): Promise<void> {
    const safeMult = Number.isFinite(multiplier) ? multiplier : 1.5;
    if (safeMult < 1.25) return;
    const nowMs = nowPerfMs();
    if (nowMs - this.lastHotStreakFanfareAtMs < 260) return;
    this.lastHotStreakFanfareAtMs = nowMs;

    const tier = safeMult >= 2.75 ? 2 : safeMult >= 1.85 ? 1 : 0;
    const msSinceWin = nowMs - this.lastHandOutcomeWinAtMs;
    const delaySec = msSinceWin >= 0 && msSinceWin < 720 ? Math.max(0.18, (740 - msSinceWin) / 1000) : 0;
    await this.playLayers([{
      url: tier === 2 ? SFX_VARIANTS.chip_all_in_shove[0] : SFX_VARIANTS.chip_stack_push[0],
      delaySec, gain: tier === 2 ? 0.56 : 0.44, playbackRate: 1.0 + tier * 0.03, sendToRoomTail: true,
    }]);
  }

  public async playPlayerTableEmoteFoley(emote: PlayerTableEmoteId): Promise<void> {
    const nowMs = nowPerfMs();
    if (nowMs - this.lastPlayerEmoteFoleyAtMs < 320) return;
    this.lastPlayerEmoteFoleyAtMs = nowMs;

    const cfg: Record<PlayerTableEmoteId, { url: string; gain: number; semi: number; room: boolean; duck?: DuckSpec }> = {
      tap_felt: { url: this.pickVariantUrl('poker_check_tap', SFX_VARIANTS.poker_check_tap), gain: 0.88, semi: 0.35, room: true },
      tip_hat: { url: SUPERSTAR_WAVE_SFX_URLS.emoteTipHat, gain: 0.86, semi: 0.25, room: true },
      bluff_stare: { url: SUPERSTAR_WAVE_SFX_URLS.emoteBluffStare, gain: 0.88, semi: 0.22, room: false, duck: [0.84, 0.90, -1.5, 0.55, 0.30] },
      chip_riffle: { url: BROADCAST_MICRO_FOLEY_URLS.chip_riffle, gain: 0.88, semi: 0.30, room: true },
    };
    const item = cfg[emote];
    if (!item) return;
    await this.playLayers(
      [{ url: item.url, gain: item.gain, playbackRate: this.nextAntiRepeatPitchRate(`emote:${emote}`, item.semi), pan: 0, sendToRoomTail: item.room }],
      item.duck ? { duck: item.duck } : undefined,
    );
  }

  public setTensionHeartbeatBpm(bpm: number | null, mode: BroadcastTensionMode = 'neutral'): void {
    if (this.disposed) return;
    if (this.isCasualParlorGame() || bpm === null || !Number.isFinite(bpm) || bpm <= 0 || this.settings.ownMusicMode) {
      this.stopTensionHeartbeatBpmImmediate();
      return;
    }
    const clampedBpm = clampRange(Math.round(bpm), 54, 115);
    const wasActive = this.tensionHeartbeatBpm !== null && this.tensionHeartbeatTimer !== null;
    this.tensionHeartbeatBpm = clampedBpm;
    this.tensionHeartbeatMode = mode;
    if (!wasActive) this.fireDiscreteTensionHeartbeatTick();
  }

  private stopActiveSingleHeartbeatVoice(): void {
    if (!this.activeSingleHeartbeatVoice) return;
    const prev = this.activeSingleHeartbeatVoice;
    this.activeSingleHeartbeatVoice = null;
    safeStopSource(prev.source);
    safeDisconnect(prev.source, prev.gainNode);
  }

  private stopTensionHeartbeatBpmImmediate(): void {
    this.tensionHeartbeatGeneration += 1;
    this.tensionHeartbeatBpm = null;
    this.tensionHeartbeatMode = 'neutral';
    this.tensionHeartbeatTimer = this.clearTimer(this.tensionHeartbeatTimer);
    this.stopActiveSingleHeartbeatVoice();
  }

  private fireDiscreteTensionHeartbeatTick(): void {
    if (
      this.disposed || this.isCasualParlorGame() || this.stareDownActive ||
      this.tensionHeartbeatBpm === null || this.settings.ownMusicMode ||
      this.musicPaused || this.masterMuted || this.isBackgroundSuspended
    ) {
      this.tensionHeartbeatTimer = null;
      return;
    }
    const bpm = this.tensionHeartbeatBpm;
    const intervalMs = Math.round(clampRange(60000 / bpm, 520, 1150));
    if (!this.silenceDropActive && !this.stareDownActive && this.unlocked && this.settings.sfxVolume > 0.001) {
      void this.playSingleAcousticHeartbeatPulse(bpm, this.tensionHeartbeatMode);
    }
    this.tensionHeartbeatTimer = this.scheduleTrackedTimeout(() => {
      this.tensionHeartbeatTimer = null;
      this.fireDiscreteTensionHeartbeatTick();
    }, intervalMs);
  }

  private async playSingleAcousticHeartbeatPulse(bpm: number, mode: BroadcastTensionMode): Promise<void> {
    if (this.disposed || this.isCasualParlorGame() || this.settings.ownMusicMode || this.silenceDropActive || this.masterMuted || this.tensionHeartbeatBpm === null) return;
    if (nowPerfMs() - this.lastSingleHeartbeatPulseAtMs < 320) return;

    const pulseGen = ++this.tensionHeartbeatGeneration;
    const ctx = await this.ensureRunningSfxContext();
    if (!ctx || !this.sfxGain || this.disposed || this.silenceDropActive || this.isCasualParlorGame() || this.tensionHeartbeatBpm === null || pulseGen !== this.tensionHeartbeatGeneration) return;
    const buf = await this.loadBuffer(GRAND_SLAM_CASINO_SFX_URLS.staredownHeartbeat);
    if (!buf || this.disposed || !this.sfxGain || this.silenceDropActive || this.isCasualParlorGame() || this.stareDownActive || this.tensionHeartbeatBpm === null || pulseGen !== this.tensionHeartbeatGeneration) return;

    const postAwaitNowMs = nowPerfMs();
    if (postAwaitNowMs - this.lastSingleHeartbeatPulseAtMs < 320) return;
    this.lastSingleHeartbeatPulseAtMs = postAwaitNowMs;
    this.stopActiveSingleHeartbeatVoice();
    if (!this.canSpawnTransientHardwareNode('normal')) return;

    const intensity01 = clamp01((bpm - 64) / 52);
    const gainVal = clampRange((0.18 + 0.12 * intensity01) * (mode === 'poker_allin' ? 1.08 : 1.0), 0.16, 0.32);
    const maxDur = Math.min(0.42, Math.max(0.24, 32 / Math.max(54, bpm)));
    const now = ctx.currentTime;

    const source = ctx.createBufferSource();
    source.buffer = buf;
    source.playbackRate.value = 0.98 + 0.04 * intensity01;
    const voiceGain = ctx.createGain();
    voiceGain.gain.value = gainVal;
    if (typeof voiceGain.gain.setValueAtTime === 'function' && typeof voiceGain.gain.linearRampToValueAtTime === 'function') {
      voiceGain.gain.setValueAtTime(gainVal, now);
      voiceGain.gain.setValueAtTime(gainVal, now + Math.max(0.04, maxDur - 0.02));
      voiceGain.gain.linearRampToValueAtTime(0.0001, now + maxDur);
    }
    source.connect(voiceGain);
    voiceGain.connect(this.sfxGain);

    const handle = { source, gainNode: voiceGain };
    this.activeSingleHeartbeatVoice = handle;
    source.onended = () => {
      if (this.activeSingleHeartbeatVoice === handle) this.activeSingleHeartbeatVoice = null;
      safeDisconnect(source, voiceGain);
    };
    this.trackHardwareSourceNode(source);
    source.start(now);
    if (typeof source.stop === 'function') source.stop(now + maxDur + 0.004);
  }

  public setStudioCrowdEnabled(enabled: boolean): void {
    this.studioCrowdEnabled = Boolean(enabled);
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem('the_classics_studio_crowd_v1', this.studioCrowdEnabled ? '1' : '0');
    } catch { /* Ignore */ }
  }
  public isStudioCrowdEnabled(): boolean { return this.studioCrowdEnabled; }

  public async playBroadcastSplitScreenStinger(kind: BroadcastSplitScreenKind): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const nowMs = nowPerfMs();
    if (kind === 'gofish_ask' && (this.activeGameId === 'go_fish' || nowMs - (this.lastGoFishBeatAtMs.get('ask') ?? -Infinity) < 900)) return;
    if (nowMs - this.lastSplitScreenStingerAtMs < 180) return;
    this.lastSplitScreenStingerAtMs = nowMs;

    if (kind === 'old_maid_final') {
      await this.playOldMaidBeat('final_two_enter');
      return;
    }
    if (kind === 'war_clash') {
      const flipPool = WAR_ESCALATION_URLS.flipVariants ?? [WAR_ESCALATION_URLS.flip];
      const flipUrl = flipPool[this.warFlipVariantCursor++ % Math.max(1, flipPool.length)] ?? WAR_ESCALATION_URLS.flip;
      await this.playLayers([
        { url: flipUrl, delaySec: 0, gain: 0.68, playbackRate: 1.0, sendToRoomTail: true },
        { url: SFX_VARIANTS.book_thump[0], delaySec: 0.028, gain: 0.44, playbackRate: 1.02, sendToRoomTail: true },
      ]);
      return;
    }
    const foleyUrlByKind: Record<BroadcastSplitScreenKind, string> = {
      poker_allin: SFX_VARIANTS.chip_all_in_shove[0],
      old_maid_final: SFX_VARIANTS.felt_tap[0],
      war_clash: WAR_ESCALATION_URLS.flip,
      gofish_ask: SFX_VARIANTS.felt_tap[0],
      camera_cut: NORTH_STAR_BROADCAST_SFX_URLS.camCutClick,
      match_point: SFX_VARIANTS.felt_tap[0],
    };
    await this.playLayers([{ url: foleyUrlByKind[kind], gain: kind === 'poker_allin' ? 0.62 : 0.42, playbackRate: 1.0, sendToRoomTail: true }]);
  }

  public async playBroadcastLowerThirdTick(_styleOverride?: string): Promise<void> {
    const nowMs = nowPerfMs();
    if (nowMs - this.lastLowerThirdTickAtMs < 120) return;
    this.lastLowerThirdTickAtMs = nowMs;
    await this.playLayers([{
      url: NORTH_STAR_BROADCAST_SFX_URLS.lowerThirdTick,
      fallbackUrl: MENU_UI_SFX_URLS.toggle_snap,
      gain: 0.52,
      playbackRate: this.nextAntiRepeatPitchRate('tv:l3', 0.28) * 0.97,
      lowpassHz: 11000,
    }]);
  }

  private async playBroadcastCamCutClick(): Promise<void> {
    const played = await this.playLayers([{
      url: NORTH_STAR_BROADCAST_SFX_URLS.camCutClick,
      gain: 0.46,
      playbackRate: this.nextAntiRepeatPitchRate('tv:camcut', 0.25),
    }]);
    if (!played && !this.disposed && this.settings.sfxVolume > 0.001) {
      void this.playMicroTactileTick('table_cam_lock');
    }
  }

  public async playBroadcastCrowdReaction(kind: BroadcastCrowdReactionKind, intensity01 = 0.8): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001 || this.masterMuted || !this.isStudioCrowdEnabled()) return;
    const nowMs = nowPerfMs();
    if (nowMs - this.lastCrowdReactionAtMs < 240) return;
    this.lastCrowdReactionAtMs = nowMs;

    const urlMap: Record<BroadcastCrowdReactionKind, string> = {
      murmur: NORTH_STAR_BROADCAST_SFX_URLS.crowdMurmur,
      gasp: NORTH_STAR_BROADCAST_SFX_URLS.crowdGasp,
      applause: NORTH_STAR_BROADCAST_SFX_URLS.crowdApplause,
    };
    const ctx = await this.ensureRunningSfxContext();
    if (!ctx || !this.sfxGain || this.disposed) return;
    const buf = await this.loadBuffer(urlMap[kind]);
    if (!buf || this.disposed || !this.sfxGain) return;

    const baseGain = kind === 'murmur' ? 0.34 : kind === 'gasp' ? 0.50 : 0.52;
    const gain = clampRange(baseGain * clampRange(intensity01, 0.35, 1.15), 0.16, 0.64);
    if (kind !== 'murmur') this.duckMixPocket(0.74, 0.84, -1.8, clampRange((buf.duration || 1.1) * 0.78, 0.50, 1.35), 0.38);
    this.scheduleLayeredBuffer(ctx, ctx.currentTime, {
      buffer: buf, gain, playbackRate: this.nextAntiRepeatPitchRate(`crowd:${kind}`, 0.28), lowpassHz: 7500,
    });
  }

  public async playHandOutcomeSting(outcome: HandOutcomeAudioKind, opts?: HandOutcomeStingOptions): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const nowMs = nowPerfMs();
    if (nowMs - this.lastHandOutcomeAtMs < 240) return;
    this.lastHandOutcomeAtMs = nowMs;

    const pan = getSeatCompassPan(opts?.seatCompass);
    const hasSeat = Boolean(opts?.seatCompass);

    // 1. Blackjack Natural 21 (3:2 payout): brief pre-climax breath + ceramic stack + dedicated 3:2 celebration!
    if (opts?.isNatural21) {
      this.lastHandOutcomeWinAtMs = nowMs;
      this.triggerPreClimaxSilenceDrop(180);
      await this.playLayers([
        { url: SFX_VARIANTS.chip_stack_push[0], delaySec: 0, gain: 0.68, playbackRate: 1.04, pan, alwaysCreatePanner: hasSeat, sendToRoomTail: true },
        { url: SFX_VARIANTS.blackjack_natural_21[0], delaySec: 0.052, gain: 0.92, playbackRate: 1.0 },
      ], { duck: [0.36, 0.58, -4.0, 1.95, 0.55] });
      if (this.isStudioCrowdEnabled()) void this.playBroadcastCrowdReaction('applause', 0.92);
      return;
    }

    const isMatchWin = outcome === 'win_match' || outcome === 'match_win' || Boolean(opts?.isMatchWin);
    // 2. Blackjack Dealer Bust Win: warm ceramic sweep + studio bossa Cmaj9 resolve (deduped against table celebrate)!
    if (opts?.isDealerBust && (outcome === 'win_hand' || outcome === 'win' || isMatchWin)) {
      this.lastHandOutcomeWinAtMs = nowMs;
      if (nowMs - this.lastBlackjackDealerBustAtMs < 650) return;
      this.lastBlackjackDealerBustAtMs = nowMs;
      await this.playLayers([
        { url: SFX_VARIANTS.blackjack_dealer_bust[0], delaySec: 0, gain: 0.94, playbackRate: 1.0, pan, alwaysCreatePanner: hasSeat },
      ], { duck: [0.44, 0.64, -3.4, 1.80, 0.50] });
      if (isMatchWin && this.isStudioCrowdEnabled()) void this.playBroadcastCrowdReaction('applause', 0.85);
      return;
    }

    // 3. Standard Hand / Match Win (ceramic pot sweep on Hold'em & Blackjack; deduped after Shoot the Moon!)
    if (outcome === 'win_hand' || outcome === 'win' || isMatchWin) {
      if (!isMatchWin && nowMs - this.lastShootMoonAtMs < 2200) return;
      this.lastHandOutcomeWinAtMs = nowMs;
      await this.playShowdownStinger(isMatchWin ? 'match_win' : 'hand_win');
      return;
    }
    // 4. Push (neutral chip-return tap + smooth Rhodes resolve)
    if (outcome === 'push_hand' || outcome === 'push') {
      await this.playShowdownStinger('hand_push');
      return;
    }
    // 5. Loss / Bust (soft house rake on Blackjack + warm felt-piano loss cadence)
    const isMatchLoss = outcome === 'loss_match' || outcome === 'match_loss';
    await this.playShowdownStinger(isMatchLoss ? 'match_loss' : 'hand_loss');
    if (this.isStudioCrowdEnabled() && !isMatchLoss && outcome === 'bust') {
      void this.playBroadcastCrowdReaction('gasp', 0.72);
    }
  }

  public triggerPreRevealSilenceDrop(silenceMs = 200): void {
    if (this.disposed) return;
    this.silenceDropTimer = this.clearTimer(this.silenceDropTimer);
    if (this.settings.ownMusicMode) { this.silenceDropActive = false; return; }
    const safeSilenceMs = Math.round(clampRange(silenceMs, 140, 500));
    this.silenceDropActive = true;
    this.ensureContext();
    this.applyBroadcastMixTargets(0.024);
    this.silenceDropTimer = this.scheduleTrackedTimeout(() => {
      this.silenceDropTimer = null;
      if (this.disposed) return;
      this.silenceDropActive = false;
      if (!this.settings.ownMusicMode) this.applyBroadcastMixTargets(0.24);
    }, safeSilenceMs);
  }

  /**
   * Stage 9 Pre-Climax Silence Drop (`250ms` default): crisp breathing vacuum before
   * genuine climaxes (All-In Split-Screen, 4-Card Book Slam, Showdown). Own-Music-safe (`0.0000` leak).
   */
  public triggerPreClimaxSilenceDrop(silenceMs = 250): void {
    this.triggerPreRevealSilenceDrop(silenceMs);
  }

  public setTableCamAudioMorph(active: boolean): void {
    if (this.disposed) return;
    const nextActive = Boolean(active);
    const changed = this.tableCamActive !== nextActive;
    this.tableCamActive = nextActive;
    this.ensureContext();
    this.applyBroadcastMixTargets(0.18);
    if (changed && this.settings.sfxVolume > 0.001) void this.playTableCamWhoosh(nextActive);
  }

  public async playMicroTactileTick(kind: MicroTactileTickKind): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const specs: Record<MicroTactileTickKind, { maxDurationSec: number; highpassHz: number; playbackRate: number; gain: number; vibrate: number | number[] }> = {
      peel_mid: { maxDurationSec: 0.026, highpassHz: 950, playbackRate: 1.04, gain: 0.42, vibrate: 6 },
      peel_peak: { maxDurationSec: 0.032, highpassHz: 1150, playbackRate: 1.24, gain: 0.56, vibrate: 10 },
      scrub_detent: { maxDurationSec: 0.020, highpassHz: 1300, playbackRate: 1.35, gain: 0.38, vibrate: 4 },
      snap_commit: { maxDurationSec: 0.035, highpassHz: 750, playbackRate: 0.94, gain: 0.62, vibrate: 14 },
      table_cam_lock: { maxDurationSec: 0.030, highpassHz: 1050, playbackRate: 1.14, gain: 0.50, vibrate: [8, 18, 10] },
    };
    const spec = specs[kind];
    if (!spec) return;
    vibrateSafe(spec.vibrate);
    await this.playLayers([{
      url: BROADCAST_MICRO_FOLEY_URLS.peel_tick,
      fallbackUrl: SFX_VARIANTS.ui_click[0],
      gain: spec.gain, playbackRate: spec.playbackRate, highpassHz: spec.highpassHz, maxDurationSec: spec.maxDurationSec,
    }]);
  }

  public syncAtmosphereAmbience(mood: AtmosphereAmbienceMood): void {
    if (this.disposed) return;
    const rain = mood.rainIntensity !== undefined ? clampRange(mood.rainIntensity, 0.15, 2.4) : 1.0;
    const hearth = mood.hearthFlare !== undefined ? clampRange(mood.hearthFlare, 0.2, 2.2) : 1.0;
    const caustic = mood.causticPulse !== undefined ? clampRange(mood.causticPulse, 0.2, 2.2) : 1.0;
    const sunbeam = mood.sunbeamWarmth !== undefined ? clampRange(mood.sunbeamWarmth, 0.25, 2.0) : 1.0;

    this.atmosphereAmbienceGainMul = clampRange(
      1.0 + (rain - 1.0) * 0.14 + (hearth - 1.0) * 0.08 + (caustic - 1.0) * 0.08 + (sunbeam - 1.0) * 0.06,
      0.85, 1.32,
    );
    let targetCutoff = 20000;
    if (caustic - 1.0 > 0.05) targetCutoff = Math.min(targetCutoff, clampRange(10800 - (caustic - 1.0) * 3600, 4600, 12000));
    if (hearth - 1.0 > 0.05) targetCutoff = Math.min(targetCutoff, clampRange(13200 - (hearth - 1.0) * 3400, 5600, 14500));
    if (rain - 1.0 > 0.05) targetCutoff = Math.max(targetCutoff, Math.min(20000, 15200 + (rain - 1.0) * 3200));
    else if (rain - 1.0 < -0.05) targetCutoff = Math.min(targetCutoff, clampRange(16000 + (rain - 1.0) * 4500, 9000, 18000));
    if (sunbeam - 1.0 < -0.05) targetCutoff = Math.min(targetCutoff, clampRange(16500 + (sunbeam - 1.0) * 5000, 9500, 18500));
    this.atmosphereAmbienceCutoffHz = clampRange(targetCutoff, 3600, 20000);

    if (this.settings.ownMusicMode) return;
    this.ensureContext();
    this.applyBroadcastMixTargets(0.38);
  }

  public async playWarEscalationStep(step: 1 | 2 | 3 | 4 | 'flip', warDepth = 1): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const stepKey = `${String(step)}:${Math.trunc(warDepth)}`;
    const nowMs = nowPerfMs();
    if (nowMs - (this.lastWarStepAtMs.get(stepKey) ?? -Infinity) < WAR_STEP_DEDUPE_MS) return;
    this.lastWarStepAtMs.set(stepKey, nowMs);

    const depthRate = Math.pow(2, clampRange(Math.max(0, Math.trunc(warDepth) - 1) * 1.5, 0, 4.5) / 12);
    if (step === 'flip') {
      if (warDepth >= 2) this.triggerPreRevealSilenceDrop(180);
      const flipPool = WAR_ESCALATION_URLS.flipVariants ?? [WAR_ESCALATION_URLS.flip];
      const flipUrl = flipPool[this.warFlipVariantCursor++ % Math.max(1, flipPool.length)] ?? WAR_ESCALATION_URLS.flip;
      await this.playLayers([
        { url: flipUrl, gain: 0.88, playbackRate: clampRange(depthRate, 0.95, 1.25), sendToRoomTail: true },
        { url: this.pickVariantUrl('card_snap', SFX_VARIANTS.card_snap), delaySec: 0.004, gain: 0.44, playbackRate: 1.08, sendToRoomTail: true },
      ], { duck: [0.48, 0.68, -3.2, 0.85, 0.34] });
      return;
    }
    const burnIdx = clampRange(Math.trunc(step) - 1, 0, WAR_ESCALATION_URLS.burn.length - 1);
    const stepExtraRate = step === 4 ? Math.pow(2, 2 / 12) : 1.0;
    await this.playLayers([{
      url: WAR_ESCALATION_URLS.burn[burnIdx] ?? WAR_ESCALATION_URLS.burn[0],
      gain: 0.76 + 0.06 * burnIdx,
      playbackRate: clampRange(depthRate * stepExtraRate, 0.9, 1.35),
      pan: burnIdx === 0 ? -0.16 : burnIdx === 1 ? 0.0 : 0.16,
      alwaysCreatePanner: true,
      sendToRoomTail: true,
    }]);
  }

  public async playWarSpoilsRoyalReveal(royalIndex: number, totalRoyals = 1, isAce = false): Promise<void> {
    const safeIdx = Math.max(0, Math.trunc(royalIndex));
    const count = Math.max(1, Math.trunc(totalRoyals));
    const pan = count > 1 ? clampRange(-0.22 + (safeIdx / Math.max(1, count - 1)) * 0.44, -0.35, 0.35) : 0;
    const layers: QueuedLayerSpec[] = [];
    if (safeIdx === 0) {
      if (this.ctx && this.liveHardwareSourceNodes.size >= 6) {
        this.trimActiveSfxVoicesTo(this.ctx, 2, true);
      }
      layers.push({
        url: WAR_ESCALATION_URLS.royalShimmer,
        delaySec: 0.022,
        gain: isAce ? 0.50 : 0.42,
        playbackRate: isAce ? 1.04 : 1.0,
        pan: clampRange(pan * 0.5, -0.25, 0.25),
        alwaysCreatePanner: true,
      });
    }
    layers.push({
      url: this.pickVariantUrl('card_snap', SFX_VARIANTS.card_snap),
      gain: isAce ? 0.64 : 0.52,
      playbackRate: clampRange(0.96 + safeIdx * 0.04 + (isAce ? 0.05 : 0), 0.92, 1.18),
      pan, alwaysCreatePanner: true, sendToRoomTail: true,
    });
    await this.playLayers(layers);
  }

  /**
   * Stage 8 Go Fish Elevation:
   * `go_fish_book` pairs 2 quick gather slides + heavy warm wooden **4-Card Book Slam**
   * (`cedar_book_thump.wav`) + subtle cozy nylon-guitar Book chime (`go_fish_book_flourish` / `_02`),
   * strictly zero action music and zero harshness!
   */
  public async playMicroWinCelebration(kind: MicroWinCelebrationKind, options?: MicroWinCelebrationOptions): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const nowMs = nowPerfMs();
    if (nowMs - (this.lastMicroWinAtMs.get(kind) ?? -Infinity) < MICRO_WIN_DEDUPE_MS) return;
    this.lastMicroWinAtMs.set(kind, nowMs);

    const pan = getSeatCompassPan(options?.seatCompass);
    if (kind === 'go_fish_book') {
      // Stage 13 Producer Note #16 Anti-Splotch Fix:
      // At Go Fish endgame (Books 10-13), a multi-card `playGoFishBeat('hit')` can still hold 3-4 active nodes
      // when `go_fish_book` fires! Reclaim stale routine foley, schedule `chimeUrl` + `book_thump` FIRST so the
      // Book slam & cozy guitar flourish NEVER get dropped, and bound gather slides (`0.24s`) to release nodes fast!
      if (this.ctx && this.liveHardwareSourceNodes.size >= 5) {
        this.trimActiveSfxVoicesTo(this.ctx, 1, false);
      }
      const bookChimes = (MICRO_WIN_SFX_VARIANTS.go_fish_book ?? []).slice(0, 2);
      const chimeUrl = bookChimes[this.goFishBookChimeCursor % Math.max(1, bookChimes.length)] ?? './audio/sfx/go_fish_book_flourish.mp3';
      this.goFishBookChimeCursor = (this.goFishBookChimeCursor + 1) % Math.max(1, bookChimes.length);
      await this.playLayers([
        { url: chimeUrl, delaySec: 0.126, gain: 0.48, playbackRate: 1.0, pan: clampRange(pan * 0.4, -0.35, 0.35), alwaysCreatePanner: Boolean(options?.seatCompass) },
        { url: SFX_VARIANTS.book_thump[0], delaySec: 0.094, gain: 0.82, playbackRate: 0.98, pan, alwaysCreatePanner: Boolean(options?.seatCompass), sendToRoomTail: true },
        { url: this.pickVariantUrl('card_slide', SFX_VARIANTS.card_slide), delaySec: 0, gain: 0.56, playbackRate: 0.96, pan: clampRange(pan - 0.24, -0.6, 0.6), panEnd: pan, panRampSec: 0.11, alwaysCreatePanner: true },
        { url: this.pickVariantUrl('card_slide', SFX_VARIANTS.card_slide), delaySec: 0.042, gain: 0.60, playbackRate: 1.05, pan: clampRange(pan + 0.24, -0.6, 0.6), panEnd: pan, panRampSec: 0.11, alwaysCreatePanner: true, sendToRoomTail: true },
      ], { duck: [0.82, 0.92, -1.2, 0.72, 0.36] });
      return;
    }

    if (kind === 'old_maid_pair') {
      await this.playOldMaidBeat('pair_lay', options?.seatCompass);
      return;
    }

    if (kind === 'gin_meld_lock') {
      await this.playLayers([
        { url: this.pickVariantUrl('card_snap', SFX_VARIANTS.card_snap), delaySec: 0, gain: 0.56, playbackRate: 0.98, pan: clampRange(pan - 0.10, -0.5, 0.5), alwaysCreatePanner: true, sendToRoomTail: true },
        { url: this.pickVariantUrl('card_snap', SFX_VARIANTS.card_snap), delaySec: 0.050, gain: 0.60, playbackRate: 1.06, pan: clampRange(pan + 0.10, -0.5, 0.5), alwaysCreatePanner: true, sendToRoomTail: true },
      ]);
      return;
    }

    if (kind === 'hearts_broken') {
      // Stage 11 R2 Anti-Collision: if Q♠ just broke Hearts within 450ms, Q♠ owns the shock beat — never clash two hero stings!
      if (nowMs - this.lastQSpadeStingAtMs < 450) {
        await this.playLayers([
          { url: this.pickVariantUrl('card_snap', SFX_VARIANTS.card_snap), delaySec: 0, gain: 0.46, playbackRate: 1.04, pan, alwaysCreatePanner: Boolean(options?.seatCompass), sendToRoomTail: true },
        ]);
        return;
      }
      this.lastHeartsBrokenStingAtMs = nowMs;
      if (this.ctx && this.liveHardwareSourceNodes.size >= 6) this.trimActiveSfxVoicesTo(this.ctx, 2, false);
      await this.playLayers([
        { url: MICRO_WIN_SFX_URLS.hearts_broken, delaySec: 0.020, gain: 0.70, playbackRate: 1.0, pan: clampRange(pan * 0.45, -0.35, 0.35), alwaysCreatePanner: Boolean(options?.seatCompass) },
        { url: this.pickVariantUrl('card_snap', SFX_VARIANTS.card_snap), delaySec: 0, gain: 0.50, playbackRate: 1.04, pan, alwaysCreatePanner: Boolean(options?.seatCompass), sendToRoomTail: true },
      ], { duck: [0.66, 0.84, -2.0, 1.15, 0.38] });
      return;
    }

    if (kind === 'qspade') {
      const hbJustFired = nowMs - this.lastHeartsBrokenStingAtMs < 200;
      this.lastQSpadeStingAtMs = nowMs;
      if (this.ctx && this.liveHardwareSourceNodes.size >= 6) this.trimActiveSfxVoicesTo(this.ctx, 2, false);
      this.triggerPreRevealSilenceDrop(180);
      const qBase = hbJustFired ? 0.220 : 0;
      await this.playLayers([
        { url: MICRO_WIN_SFX_URLS.qspade, delaySec: qBase + 0.024, gain: 0.74, playbackRate: 1.0, pan: clampRange(pan * 0.45, -0.35, 0.35), alwaysCreatePanner: Boolean(options?.seatCompass) },
        { url: SURFACE_FOLEY_URLS.polished_slate.slap[0], delaySec: qBase, gain: 0.58, playbackRate: 0.93, pan, alwaysCreatePanner: Boolean(options?.seatCompass), sendToRoomTail: true },
      ], { duck: [0.56, 0.76, -2.6, 1.25, 0.42] });
      return;
    }

    if (kind === 'crazy_eight_wild') {
      const slapBank = SURFACE_FOLEY_URLS[this.resolveActiveSurface()] ?? SURFACE_FOLEY_URLS.wood_plank;
      const wildPool = MICRO_WIN_SFX_VARIANTS.crazy_eight_wild ?? [MICRO_WIN_SFX_URLS.crazy_eight_wild];
      const wildUrl = wildPool[this.wildEightSwaggerCursor % Math.max(1, wildPool.length)] ?? MICRO_WIN_SFX_URLS.crazy_eight_wild;
      this.wildEightSwaggerCursor = (this.wildEightSwaggerCursor + 1) % Math.max(1, wildPool.length);
      this.lastWildEightSwaggerAtMs = nowMs;
      if (this.ctx && this.liveHardwareSourceNodes.size >= 6) this.trimActiveSfxVoicesTo(this.ctx, 2, false);
      // [S11-AUD-ALPHA-01] If Human just locked a Wild-8 Suit (`suit_declared` loupe_chime) within 260ms,
      // stagger the jazz swagger by +240ms so Suit Lock Sparkle -> Wild-8 Swagger reads as a clean 2-beat
      // call-and-response instead of colliding at 6ms!
      const suitJustDeclared = nowMs - this.lastCrazySuitDeclaredAtMs < 260;
      const layers: QueuedLayerSpec[] = suitJustDeclared
        ? [
            { url: wildUrl, delaySec: 0.240, gain: 0.68, playbackRate: 1.0, pan: clampRange(pan * 0.45, -0.35, 0.35), alwaysCreatePanner: Boolean(options?.seatCompass) },
          ]
        : [
            { url: wildUrl, delaySec: 0.018, gain: 0.68, playbackRate: 1.0, pan: clampRange(pan * 0.45, -0.35, 0.35), alwaysCreatePanner: Boolean(options?.seatCompass) },
            { url: slapBank.slap[0], delaySec: 0, gain: 0.56, playbackRate: 1.02, pan, alwaysCreatePanner: Boolean(options?.seatCompass), sendToRoomTail: true },
          ];
      await this.playLayers(layers, { duck: [0.70, 0.86, -1.8, 1.05, 0.38] });
      return;
    }

    const slapBank = SURFACE_FOLEY_URLS[this.resolveActiveSurface()] ?? SURFACE_FOLEY_URLS.wood_plank;
    await this.playLayers([
      { url: slapBank.slap[0], gain: 0.62, playbackRate: 1.0, pan, alwaysCreatePanner: Boolean(options?.seatCompass), sendToRoomTail: true },
      { url: this.pickVariantUrl('card_snap', SFX_VARIANTS.card_snap), delaySec: 0.022, gain: 0.48, playbackRate: 1.02, pan, alwaysCreatePanner: Boolean(options?.seatCompass), sendToRoomTail: true },
    ]);
  }

  /**
   * Stage 8 Texas Hold'em Tactile Betting Foley:
   * Distinct physical signatures per verb — authentic knuckle double-tap Check, crisp single Call,
   * weighted ceramic Bet/Raise stack + edge settle, heavy All-In mechanical detent + full-stack shove
   * + ceramic scatter settle, and quiet brushed felt Fold muck.
   */
  /**
   * Stage 9 Texas Hold'em Physical Monitor-to-Pot Chip & Muck Storytelling:
   * Sweeps stereo pan cleanly from acting seat's live Studio Monitor (`seatCompass`) -> center Pot (`0`),
   * scaling weight by `opts?.betRatioPot` (`call`/small -> `bet`/`raise` -> pot/overbet -> `all_in`),
   * while Fold sweeps face-down muck cards `seatCompass -> 0`.
   */
  public async playPokerBetAction(
    action: PokerBetActionKind,
    seatCompass?: AnySeatCompass,
    opts?: PokerBetActionOptions,
  ): Promise<void> {
    const pan = getSeatCompassPan(seatCompass);
    const hasSeat = Boolean(seatCompass);
    const ratio = clampRange(
      opts?.betRatioPot ?? (action === 'all_in' ? 2.0 : action === 'raise' ? 0.85 : action === 'bet' ? 0.55 : 0.25),
      0.1,
      2.5,
    );
    switch (action) {
      case 'check':
        await this.playLayers([{
          url: this.pickVariantUrl('poker_check_tap', SFX_VARIANTS.poker_check_tap),
          gain: 0.90, playbackRate: this.nextAntiRepeatPitchRate('poker:check', 0.32), pan, alwaysCreatePanner: hasSeat, sendToRoomTail: true,
        }]);
        return;
      case 'call':
        await this.playLayers([
          {
            url: this.pickVariantUrl('chip_bet_single', SFX_VARIANTS.chip_bet_single),
            gain: clampRange(0.82 + ratio * 0.12, 0.82, 0.96),
            playbackRate: this.nextAntiRepeatPitchRate('poker:call', 0.38),
            pan, panEnd: 0, panRampSec: 0.19, alwaysCreatePanner: hasSeat, sendToRoomTail: true,
          },
          ratio >= 0.45 && {
            url: this.pickVariantUrl('chip_clink', SFX_VARIANTS.chip_clink),
            delaySec: 0.135, gain: 0.42, playbackRate: 1.03, pan: 0, alwaysCreatePanner: hasSeat, sendToRoomTail: true,
          },
        ]);
        return;
      case 'bet':
      case 'raise': {
        const isHeavyRaise = ratio >= 0.95;
        await this.playLayers([
          {
            url: SFX_VARIANTS.chip_stack_push[0],
            gain: clampRange((action === 'raise' ? 0.88 : 0.82) + ratio * 0.08, 0.82, 1.02),
            playbackRate: clampRange(this.nextAntiRepeatPitchRate('poker:raise', 0.26) - (isHeavyRaise ? 0.04 : 0), 0.92, 1.08),
            pan, panEnd: 0, panRampSec: 0.22, alwaysCreatePanner: hasSeat, sendToRoomTail: true,
          },
          {
            url: this.pickVariantUrl('chip_clink', SFX_VARIANTS.chip_clink),
            delaySec: 0.145,
            gain: clampRange((action === 'raise' ? 0.56 : 0.46) + ratio * 0.08, 0.46, 0.72),
            playbackRate: action === 'raise' ? 1.06 : 1.01,
            pan: 0, alwaysCreatePanner: hasSeat, sendToRoomTail: true,
          },
          isHeavyRaise && {
            url: MENU_UI_SFX_URLS.chip_splash,
            delaySec: 0.195, gain: 0.24, playbackRate: 0.98, pan: 0, alwaysCreatePanner: hasSeat, maxDurationSec: 0.22, sendToRoomTail: true,
          },
        ]);
        return;
      }
      case 'all_in':
        await this.playLayers([
          { url: GRAND_SLAM_CASINO_SFX_URLS.chipAllInDetent, gain: 0.68, playbackRate: 1.0, pan, alwaysCreatePanner: hasSeat, sendToRoomTail: true },
          { url: SFX_VARIANTS.chip_all_in_shove[0], delaySec: 0.052, gain: 0.98, playbackRate: 0.98, pan, panEnd: 0, panRampSec: 0.25, alwaysCreatePanner: hasSeat, sendToRoomTail: true },
          { url: MENU_UI_SFX_URLS.chip_splash, delaySec: 0.185, gain: 0.34, playbackRate: 0.96, pan: 0, alwaysCreatePanner: hasSeat, maxDurationSec: 0.28, sendToRoomTail: true },
        ], { duck: [0.70, 0.82, -2.2, 0.78, 0.38] });
        return;
      case 'fold':
        await this.playLayers([
          { url: SFX_VARIANTS.poker_muck_fold[0], gain: 0.90, playbackRate: this.nextAntiRepeatPitchRate('poker:fold', 0.28), pan, panEnd: 0, panRampSec: 0.21, alwaysCreatePanner: hasSeat, sendToRoomTail: true },
          { url: this.pickVariantUrl('card_slide', SFX_VARIANTS.card_slide), delaySec: 0.042, gain: 0.48, playbackRate: 0.92, pan: clampRange(pan * 0.6, -0.5, 0.5), panEnd: 0, panRampSec: 0.18, alwaysCreatePanner: hasSeat, lowpassHz: 9200, sendToRoomTail: true },
        ]);
        return;
    }
  }

  /**
   * Stage 9 Hold'em 1-by-1 Showdown Hole-Card Flip Cadence:
   * Crisp 2-card linen double-flip panned to each rival's live monitor bezel with subtle
   * pitch escalation per revealed seat (zero action music, zero voice).
   */
  public async playShowdownCardFlip(
    seatIndex: number,
    totalSeats = 2,
    opts?: ShowdownCardFlipOptions,
  ): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const safeIdx = Math.max(0, Math.trunc(Number.isFinite(seatIndex) ? seatIndex : 0));
    const safeTotal = Math.max(1, Math.trunc(Number.isFinite(totalSeats) ? totalSeats : 2));
    const pan = getSeatCompassPan(opts?.seatCompass);
    const hasSeat = Boolean(opts?.seatCompass);
    const stepFrac = safeTotal > 1 ? Math.min(1, safeIdx / (safeTotal - 1)) : 0;
    const baseRate = clampRange(0.96 + stepFrac * 0.11 + (opts?.isWinner ? 0.03 : 0), 0.94, 1.14);
    const baseGain = opts?.isWinner ? 0.72 : 0.62;
    await this.playLayers([
      {
        url: this.pickVariantUrl('card_snap', SFX_VARIANTS.card_snap),
        delaySec: 0, gain: baseGain, playbackRate: baseRate,
        pan, alwaysCreatePanner: hasSeat, sendToRoomTail: true,
      },
      {
        url: this.pickVariantUrl('card_snap', SFX_VARIANTS.card_snap),
        delaySec: 0.078, gain: baseGain * 1.06, playbackRate: clampRange(baseRate + 0.035, 0.94, 1.18),
        pan: clampRange(pan + 0.04, -0.65, 0.65), alwaysCreatePanner: hasSeat, sendToRoomTail: true,
      },
    ]);
  }

  /**
   * Stage 9 + Stage 10 Extension Balatro-Grade Hold'em Hero Hand-Upgrade Acoustic Glint:
   * Subtle, cozy live solo-piano harmonic breath (`poker_hand_upgrade.mp3`) when Flop/Turn/River
   * upgrades Hero's best 5-card hand (strictly zero synth, zero brass, zero action music, 0.0000 Own Music leak).
   * On 3-card Flop cascades (cards snapping at 0 / 120 / 240ms), waits 275ms so Flop Card #3 finishes
   * landing before Debussy's solo piano blooms cleanly; Turn/River single-card drops stay tight at 140ms.
   */
  public async playHoldemHandUpgrade(
    tier: HoldemHandUpgradeTier = 'pair',
    opts?: HoldemHandUpgradeOptions,
  ): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const nowMs = nowPerfMs();
    if (nowMs - this.lastHandUpgradeAtMs < 240) return;
    this.lastHandUpgradeAtMs = nowMs;

    // Ensure a 3-card Flop/Turn deal cascade NEVER crowds out Hero's Hand-Ignition breath!
    if (this.ctx && this.liveHardwareSourceNodes.size >= 6) {
      this.trimActiveSfxVoicesTo(this.ctx, 2, false);
    }

    const cfg: Record<HoldemHandUpgradeTier, { gain: number; rate: number; maxDur?: number; duck?: DuckSpec }> = {
      pair: { gain: 0.52, rate: 0.98, maxDur: 0.58 },
      two_pair: { gain: 0.60, rate: 1.02 },
      trips: { gain: 0.68, rate: 1.05, duck: [0.88, 0.52, 0, 0.44, 0.28] },
      monster: { gain: 0.76, rate: 1.08, duck: [0.84, 0.64, 0, 0.54, 0.32] },
    };
    const c = cfg[tier] ?? cfg.pair;
    const isFlopCascade = Boolean(opts?.isFlopCascade || opts?.street === 'flop');
    const delaySec = isFlopCascade ? 0.275 : 0.14;
    await this.playLayers([
      {
        url: STAGE9_STORYTELLING_SFX_URLS.pokerHandUpgrade,
        fallbackUrl: MICRO_WIN_SFX_VARIANTS.gin_meld_lock?.[0],
        delaySec,
        gain: c.gain,
        playbackRate: c.rate,
        maxDurationSec: c.maxDur,
        pan: 0,
      },
    ], c.duck ? { duck: c.duck } : undefined);
  }

  /**
   * Stage 10 Gin Rummy Draw Discrimination:
   * - `'discard_snatch'`: Brisk, bright face-up card snatch sweeping from center-right discard pile (+0.12 -> seat) + crisp snap.
   * - `'stock_pull'`: Hushed, covered blind draw sweeping from center-left stock pile (-0.14 -> seat, soft lowpass).
   */
  public async playGinDrawAction(kind: GinDrawActionKind, seatCompass?: AnySeatCompass): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const toPan = getSeatCompassPan(seatCompass);
    if (kind === 'discard_snatch') {
      await this.playLayers([
        {
          url: this.pickVariantUrl('card_slide', SFX_VARIANTS.card_slide),
          delaySec: 0, gain: 0.78,
          playbackRate: clampRange(1.06 + (Math.random() * 2 - 1) * 0.018, 1.02, 1.12),
          pan: 0.12, panEnd: toPan, panRampSec: 0.175, alwaysCreatePanner: true, sendToRoomTail: true,
        },
        {
          url: this.pickVariantUrl('card_snap', SFX_VARIANTS.card_snap),
          delaySec: 0.072, gain: 0.56, playbackRate: 1.06,
          pan: toPan, alwaysCreatePanner: true, sendToRoomTail: true,
        },
      ]);
      return;
    }
    await this.playLayers([
      {
        url: this.pickVariantUrl('card_slide', SFX_VARIANTS.card_slide),
        delaySec: 0, gain: 0.64,
        playbackRate: clampRange(0.91 + (Math.random() * 2 - 1) * 0.015, 0.87, 0.95),
        pan: -0.14, panEnd: toPan, panRampSec: 0.20, alwaysCreatePanner: true,
        lowpassHz: 8600, sendToRoomTail: true,
      },
      {
        url: SFX_VARIANTS.felt_tap[0],
        delaySec: 0.086, gain: 0.24, playbackRate: 0.94,
        pan: toPan, alwaysCreatePanner: true, lowpassHz: 7500, sendToRoomTail: true,
      },
    ]);
  }

  /**
   * Stage 10 Gin Rummy Meld-Completion & Gin-Ready Acoustic Glint:
   * Voice-cap protected cozy Debussy-piano / solo-harp harmonic sparkle (zero synth, zero action music).
   */
  public async playGinMeldComplete(
    tier: GinMeldCompleteTier = 'meld',
    seatCompass?: AnySeatCompass,
  ): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const nowMs = nowPerfMs();
    if (nowMs - this.lastGinMeldCompleteAtMs < 240) return;
    this.lastGinMeldCompleteAtMs = nowMs;

    if (this.ctx && this.liveHardwareSourceNodes.size >= 6) {
      this.trimActiveSfxVoicesTo(this.ctx, 2, false);
    }

    const pan = getSeatCompassPan(seatCompass);
    const hasSeat = Boolean(seatCompass);
    const meldPool = MICRO_WIN_SFX_VARIANTS.gin_meld_lock ?? [STAGE9_STORYTELLING_SFX_URLS.pokerHandUpgrade];
    const glintUrl = meldPool[this.ginMeldGlintCursor++ % meldPool.length] ?? STAGE9_STORYTELLING_SFX_URLS.pokerHandUpgrade;

    const cfg: Record<GinMeldCompleteTier, { gain: number; rate: number; maxDur?: number; withSnap?: boolean; duck?: DuckSpec }> = {
      meld: { gain: 0.64, rate: 1.0, maxDur: 0.74 },
      knock_ready: { gain: 0.74, rate: 1.03, withSnap: true, duck: [0.88, 0.62, 0, 0.45, 0.28] },
      gin_ready: { gain: 0.84, rate: 1.06, withSnap: true, duck: [0.84, 0.58, 0, 0.52, 0.30] },
    };
    const c = cfg[tier] ?? cfg.meld;
    const layers: Array<{
      url: string; fallbackUrl?: string; delaySec?: number; gain: number; playbackRate?: number;
      pan?: number; alwaysCreatePanner?: boolean; maxDurationSec?: number; sendToRoomTail?: boolean;
    }> = [];
    if (c.withSnap) {
      layers.push({
        url: this.pickVariantUrl('card_snap', SFX_VARIANTS.card_snap),
        delaySec: 0, gain: 0.44, playbackRate: 1.04, pan, alwaysCreatePanner: hasSeat, sendToRoomTail: true,
      });
    }
    layers.push({
      url: glintUrl,
      fallbackUrl: STAGE9_STORYTELLING_SFX_URLS.pokerHandUpgrade,
      delaySec: 0.08,
      gain: c.gain,
      playbackRate: c.rate,
      maxDurationSec: c.maxDur,
      pan,
      alwaysCreatePanner: hasSeat,
    });
    await this.playLayers(layers, c.duck ? { duck: c.duck } : undefined);
  }

  /**
   * Stage 10 Gin Rummy Crisp Wood-Table Knock Rap (with optional 240ms Pre-Climax Drop on Gin!).
   */
  public async playGinKnockRap(isGin = false, seatCompass?: AnySeatCompass): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const pan = getSeatCompassPan(seatCompass);
    const hasSeat = Boolean(seatCompass);
    if (isGin) this.triggerPreClimaxSilenceDrop(240);
    await this.playLayers([
      { url: this.pickVariantUrl('poker_check_tap', SFX_VARIANTS.poker_check_tap), delaySec: 0, gain: isGin ? 0.88 : 0.76, playbackRate: isGin ? 0.96 : 1.0, pan, alwaysCreatePanner: hasSeat, sendToRoomTail: true },
      { url: SFX_VARIANTS.book_thump[0], delaySec: 0.062, gain: isGin ? 0.84 : 0.66, playbackRate: isGin ? 0.98 : 1.02, pan, alwaysCreatePanner: hasSeat, sendToRoomTail: true },
      { url: this.pickVariantUrl('card_slide', SFX_VARIANTS.card_slide), delaySec: 0.125, gain: 0.46, playbackRate: 1.03, pan, alwaysCreatePanner: hasSeat, sendToRoomTail: true },
    ]);
  }

  /**
   * Stage 10 Gin Rummy Physical Layoff Card Flight (stereo pan-sweep Defender -> Knocker meld + tuck snap).
   */
  public async playGinLayoffFlight(
    stepIndex: number,
    totalLayoffs = 1,
    fromCompass?: AnySeatCompass,
    toCompass?: AnySeatCompass,
  ): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const safeIdx = Math.max(0, Math.trunc(Number.isFinite(stepIndex) ? stepIndex : 0));
    const safeTotal = Math.max(1, Math.trunc(Number.isFinite(totalLayoffs) ? totalLayoffs : 1));
    const frac = safeTotal > 1 ? Math.min(1, safeIdx / (safeTotal - 1)) : 0;
    const fromPan = fromCompass !== undefined ? getSeatCompassPan(fromCompass) : -0.18;
    const toPan = toCompass !== undefined ? getSeatCompassPan(toCompass) : 0.18;
    const rate = clampRange(0.98 + frac * 0.11, 0.95, 1.15);
    await this.playLayers([
      {
        url: this.pickVariantUrl('card_slide', SFX_VARIANTS.card_slide),
        delaySec: 0, gain: 0.66, playbackRate: rate,
        pan: fromPan, panEnd: toPan, panRampSec: 0.19, alwaysCreatePanner: true, sendToRoomTail: true,
      },
      {
        url: this.pickVariantUrl('card_snap', SFX_VARIANTS.card_snap),
        delaySec: 0.115, gain: 0.54, playbackRate: clampRange(rate + 0.04, 0.96, 1.20),
        pan: toPan, alwaysCreatePanner: true, sendToRoomTail: true,
      },
    ]);
  }

  /**
   * Stage 11 Hearts Pass-3 Directional Stereo Sweep:
   * Staggered 3-card outbound glide (`0 -> -0.36` Left, `0 -> +0.36` Right, `-0.08 -> +0.08` Across)
   * + soft incoming arrival tuck (`+260ms`); `'hold'` plays a calm double walnut keeper-hand tap.
   */
  public async playHeartsPassExchange(direction: HeartsPassDirection): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const nowMs = nowPerfMs();
    if (nowMs - this.lastHeartsPassAtMs < 260) return;
    this.lastHeartsPassAtMs = nowMs;

    if (direction === 'hold') {
      await this.playLayers([
        { url: SFX_VARIANTS.felt_tap[0], delaySec: 0, gain: 0.44, playbackRate: 1.0, sendToRoomTail: true },
        { url: SFX_VARIANTS.book_thump[0], delaySec: 0.072, gain: 0.36, playbackRate: 1.05, sendToRoomTail: true },
      ]);
      return;
    }

    const fromPan = direction === 'across' ? -0.08 : 0;
    const toPan = direction === 'left' ? -0.36 : direction === 'right' ? 0.36 : 0.08;
    const arriveFromPan = direction === 'left' ? 0.34 : direction === 'right' ? -0.34 : 0;
    const slidePool = SFX_VARIANTS.card_slide;
    const s0 = slidePool[0];
    const s1 = slidePool[1 % slidePool.length] ?? s0;
    const s2 = slidePool[2 % slidePool.length] ?? s0;
    await this.playLayers([
      { url: s0, delaySec: 0, gain: 0.54, playbackRate: 0.97, pan: fromPan, panEnd: toPan, panRampSec: 0.17, alwaysCreatePanner: true, sendToRoomTail: true },
      { url: s1, delaySec: 0.078, gain: 0.58, playbackRate: 1.02, pan: fromPan, panEnd: toPan, panRampSec: 0.17, alwaysCreatePanner: true, sendToRoomTail: true },
      { url: s2, delaySec: 0.156, gain: 0.62, playbackRate: 1.07, pan: fromPan, panEnd: toPan, panRampSec: 0.17, alwaysCreatePanner: true, sendToRoomTail: true },
      { url: DECOY_FIDDLE_URLS[0], delaySec: 0.255, gain: 0.36, playbackRate: 1.03, pan: arriveFromPan, panEnd: 0, panRampSec: 0.11, lowpassHz: 7600, alwaysCreatePanner: true, sendToRoomTail: true },
      { url: this.pickVariantUrl('card_snap', SFX_VARIANTS.card_snap), delaySec: 0.320, gain: 0.50, playbackRate: 0.98, pan: arriveFromPan, panEnd: 0, panRampSec: 0.12, alwaysCreatePanner: true, sendToRoomTail: true },
    ]);
  }

  /**
   * Stage 11 Hearts Trick Sweep (Center `0 -> winnerCompass`):
   * Brisk tidy slide on clean `0-pt` tricks vs. weighted felt gather + walnut settle on penalty tricks
   * (`penaltyPoints > 0`, scaling heavier when capturing the Queen of Spades `>= 13 pts`).
   */
  public async playHeartsTrickSweep(winnerCompass: AnySeatCompass, penaltyPoints = 0): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const nowMs = nowPerfMs();
    if (nowMs - this.lastHeartsTrickSweepAtMs < 180) return;
    this.lastHeartsTrickSweepAtMs = nowMs;

    const winnerPan = getSeatCompassPan(winnerCompass);
    const pts = Math.max(0, Math.trunc(Number.isFinite(penaltyPoints) ? penaltyPoints : 0));
    if (pts <= 0) {
      await this.playLayers([
        { url: this.pickVariantUrl('card_slide', SFX_VARIANTS.card_slide), delaySec: 0, gain: 0.58, playbackRate: 1.04, pan: 0, panEnd: winnerPan, panRampSec: 0.20, alwaysCreatePanner: true, sendToRoomTail: true },
        { url: this.pickVariantUrl('card_snap', SFX_VARIANTS.card_snap), delaySec: 0.115, gain: 0.44, playbackRate: 1.02, pan: winnerPan, alwaysCreatePanner: true, sendToRoomTail: true },
      ]);
      return;
    }

    const isHeavyQueen = pts >= 13;
    await this.playLayers([
      { url: this.pickVariantUrl('card_slide', SFX_VARIANTS.card_slide), delaySec: 0, gain: isHeavyQueen ? 0.68 : 0.62, playbackRate: isHeavyQueen ? 0.89 : 0.93, pan: 0, panEnd: winnerPan, panRampSec: 0.24, alwaysCreatePanner: true, sendToRoomTail: true },
      { url: this.pickVariantUrl('card_slide', SFX_VARIANTS.card_slide), delaySec: 0.068, gain: 0.50, playbackRate: 0.91, pan: 0, panEnd: winnerPan, panRampSec: 0.22, lowpassHz: 9200, alwaysCreatePanner: true, sendToRoomTail: true },
      { url: SFX_VARIANTS.book_thump[0], delaySec: 0.145, gain: isHeavyQueen ? 0.62 : 0.48, playbackRate: isHeavyQueen ? 0.92 : 0.98, pan: winnerPan, alwaysCreatePanner: true, sendToRoomTail: true },
    ]);
  }

  /**
   * Stage 11 + Round 2 Crazy Eights 8-Verb Tactile Storytelling:
   * Distinct signatures for matching play, Wild-8 swagger slam, antique-brass Suit Declared lock,
   * hushed Stock blind draw (`-0.14 -> seat`), Discard-to-Stock reshuffle riffle, AND Action Club
   * `+2 -> +4 -> +6` pitch-escalating `draw_stack`, counter-panned `reverse_spin`, and dry `skip_tap`!
   */
  public async playCrazyEightsAction(
    kind: CrazyEightsActionKind,
    seatCompass?: AnySeatCompass,
    opts?: CrazyEightsActionOptions,
  ): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const pan = getSeatCompassPan(seatCompass);
    const hasSeat = Boolean(seatCompass);
    switch (kind) {
      case 'play_match': {
        const slapBank = SURFACE_FOLEY_URLS[this.resolveActiveSurface()] ?? SURFACE_FOLEY_URLS.wood_plank;
        await this.playLayers([
          { url: slapBank.slap[0], delaySec: 0, gain: 0.56, playbackRate: this.nextAntiRepeatPitchRate('c8:match', 0.30), pan, alwaysCreatePanner: hasSeat, sendToRoomTail: true },
          { url: this.pickVariantUrl('card_snap', SFX_VARIANTS.card_snap), delaySec: 0.016, gain: 0.42, playbackRate: 1.03, pan, alwaysCreatePanner: hasSeat, sendToRoomTail: true },
        ]);
        return;
      }
      case 'wild_slam':
        await this.playMicroWinCelebration('crazy_eight_wild', { seatCompass });
        return;
      case 'suit_declared':
        this.lastCrazySuitDeclaredAtMs = nowPerfMs();
        await this.playLayers([
          { url: SFX_VARIANTS.felt_tap[0], delaySec: 0, gain: 0.42, playbackRate: 1.04, pan: clampRange(pan * 0.45, -0.32, 0.32), alwaysCreatePanner: hasSeat, sendToRoomTail: true },
          { url: SFX_VARIANTS.loupe_chime[0], delaySec: 0.022, gain: 0.58, playbackRate: 1.04, pan: clampRange(pan * 0.45, -0.32, 0.32), alwaysCreatePanner: hasSeat },
        ], { duck: [0.86, 0.94, -1.0, 0.55, 0.28] });
        return;
      case 'stock_draw':
        await this.playLayers([
          {
            url: this.pickVariantUrl('card_slide', SFX_VARIANTS.card_slide),
            delaySec: 0, gain: 0.58, playbackRate: this.nextAntiRepeatPitchRate('c8:stock', 0.22) * 0.93,
            pan: -0.14, panEnd: pan, panRampSec: 0.17, lowpassHz: 8600, alwaysCreatePanner: true, sendToRoomTail: true,
          },
        ]);
        return;
      case 'stock_recycle': {
        const nowMs = nowPerfMs();
        if (nowMs - this.lastCrazyEightsRecycleAtMs < 350) return;
        this.lastCrazyEightsRecycleAtMs = nowMs;
        await this.playLayers([
          { url: this.pickVariantUrl('card_slide', SFX_VARIANTS.card_slide), delaySec: 0, gain: 0.56, playbackRate: 0.96, pan: 0.14, panEnd: -0.14, panRampSec: 0.20, alwaysCreatePanner: true, sendToRoomTail: true },
          { url: SFX_VARIANTS.card_riffle[0], delaySec: 0.110, gain: 0.68, playbackRate: 1.0, pan: -0.14, alwaysCreatePanner: true, sendToRoomTail: true },
          { url: SFX_VARIANTS.book_thump[0], delaySec: 0.320, gain: 0.50, playbackRate: 1.02, pan: -0.14, alwaysCreatePanner: true, sendToRoomTail: true },
        ]);
        return;
      }
      case 'draw_stack': {
        // Stage 11 R2 Action Club Draw-Two Stack (+2 -> +4 -> +6 -> +8 ascending pitch escalation!)
        const rawStack = Math.max(2, Math.trunc(Number.isFinite(opts?.stackCount) ? (opts?.stackCount ?? 2) : 2));
        const tier = clampRange(Math.round(rawStack / 2) - 1, 0, 4);
        const pitchRate = clampRange(Math.pow(2, (tier * 2) / 12), 1.0, 1.42);
        const slapBank = SURFACE_FOLEY_URLS[this.resolveActiveSurface()] ?? SURFACE_FOLEY_URLS.wood_plank;
        const tickUrl =
          tier >= 2
            ? SFX_VARIANTS.brass_coin[0]
            : (GRAND_SLAM_CASINO_SFX_URLS.chipDragTicks[tier % GRAND_SLAM_CASINO_SFX_URLS.chipDragTicks.length] ?? SFX_VARIANTS.brass_coin[0]);
        await this.playLayers([
          { url: slapBank.slap[0], delaySec: 0, gain: clampRange(0.60 + tier * 0.04, 0.60, 0.76), playbackRate: pitchRate, pan, alwaysCreatePanner: hasSeat, sendToRoomTail: true },
          { url: SFX_VARIANTS.book_thump[0], delaySec: 0.018, gain: clampRange(0.46 + tier * 0.05, 0.46, 0.66), playbackRate: clampRange(0.96 + tier * 0.06, 0.96, 1.24), pan, alwaysCreatePanner: hasSeat, sendToRoomTail: true },
          { url: tickUrl, delaySec: 0.064, gain: clampRange(0.48 + tier * 0.05, 0.48, 0.68), playbackRate: pitchRate, pan: clampRange(pan * 0.55, -0.32, 0.32), alwaysCreatePanner: hasSeat, sendToRoomTail: true },
        ]);
        return;
      }
      case 'reverse_spin': {
        // Stage 11 R2 Action Club Reverse Spin: counter-panned dual-sweep + crisp card-flip snap + wooden spin stop!
        const pStart = clampRange(pan - 0.24, -0.5, 0.5);
        const pEnd = clampRange(pan + 0.24, -0.5, 0.5);
        await this.playLayers([
          { url: this.pickVariantUrl('card_slide', SFX_VARIANTS.card_slide), delaySec: 0, gain: 0.58, playbackRate: 1.08, pan: pStart, panEnd: pEnd, panRampSec: 0.14, alwaysCreatePanner: true, sendToRoomTail: true },
          { url: this.pickVariantUrl('card_snap', SFX_VARIANTS.card_snap), delaySec: 0.068, gain: 0.52, playbackRate: 1.14, pan, alwaysCreatePanner: true, sendToRoomTail: true },
          { url: SFX_VARIANTS.felt_tap[0], delaySec: 0.126, gain: 0.42, playbackRate: 1.06, pan: pEnd, alwaysCreatePanner: true, sendToRoomTail: true },
        ]);
        return;
      }
      case 'skip_tap':
        // Stage 11 R2 Action Club Skip Tap: dry referee knuckle tap + damped table halt (distinct from Reverse spin!)
        await this.playLayers([
          { url: this.pickVariantUrl('poker_check_tap', SFX_VARIANTS.poker_check_tap), delaySec: 0, gain: 0.72, playbackRate: 0.96, pan, alwaysCreatePanner: hasSeat, sendToRoomTail: true },
          { url: SFX_VARIANTS.felt_tap[1] ?? SFX_VARIANTS.felt_tap[0], delaySec: 0.088, gain: 0.52, playbackRate: 0.88, pan, lowpassHz: 6200, alwaysCreatePanner: hasSeat, sendToRoomTail: true },
        ]);
        return;
    }
  }

  /**
   * Stage 11 + Round 2 Zero-Action-Music Tactile Alert (`LAST CARD!` in Crazy Eights & `MOON WATCH` in Hearts):
   * Double walnut warning knock + delicate antique-brass detent that cuts cleanly through casual radio
   * (works identically in Own Music Mode; `1200ms` anti-spam cooldown + `>= 320ms` anti-collision stagger
   * whenever a hero sting like `qspade`, `hearts_broken`, `crazy_eight_wild`, or `suit_declared` just fired!).
   */
  /**
   * Stage 12 Old Maid (2P/3P/4P) Full Acoustic Arc:
   * Distinct signatures for alternating acoustic pair lays (`old_maid_pair_lift/_02`), `SAFE ✓` seat-exit relief,
   * mid-hand Old Maid `Q♠` blind-pluck shock, Plate `06` Final-2 `50/50` 3-layer tactile focus entry, and
   * clean blind-donor card plucks with post-pluck hover-scrub anti-smear!
   */
  public async playOldMaidBeat(kind: OldMaidBeatKind, seatCompass?: AnySeatCompass): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const nowMs = nowPerfMs();
    const pan = getSeatCompassPan(seatCompass);
    const hasSeat = Boolean(seatCompass);

    switch (kind) {
      case 'pair_lay': {
        if (nowMs - this.lastOldMaidPairAtMs < 220 || nowMs - this.lastOldMaidSafeExitAtMs < 420) return;
        this.lastOldMaidPairAtMs = nowMs;
        // Stage 12 Alpha Catch (`[S12-AUD-ALPHA-01]`): `playSurfaceCardFoley('meld')` + card flight can already occupy
        // 6 hardware nodes (2 loops + 4 transient foley); reclaim stale routine foley & schedule `old_maid_pair_lift/_02`
        // FIRST so the acoustic pair celebration NEVER starves under the 7-voice hardware budget!
        if (this.ctx && this.liveHardwareSourceNodes.size >= 6) {
          this.trimActiveSfxVoicesTo(this.ctx, 2, true);
        }
        const lifts = (MICRO_WIN_SFX_VARIANTS.old_maid_pair ?? [MICRO_WIN_SFX_URLS.old_maid_pair]).slice(0, 2);
        const liftUrl = lifts[this.oldMaidPairLiftCursor % Math.max(1, lifts.length)] ?? MICRO_WIN_SFX_URLS.old_maid_pair;
        this.oldMaidPairLiftCursor = (this.oldMaidPairLiftCursor + 1) % Math.max(1, lifts.length);
        await this.playLayers([
          { url: liftUrl, delaySec: 0.068, gain: 0.56, playbackRate: 1.0, pan: clampRange(pan * 0.45, -0.32, 0.32), alwaysCreatePanner: hasSeat },
          { url: this.pickVariantUrl('card_snap', SFX_VARIANTS.card_snap), delaySec: 0, gain: 0.54, playbackRate: 0.98, pan: clampRange(pan - 0.10, -0.5, 0.5), alwaysCreatePanner: true, sendToRoomTail: true },
          { url: this.pickVariantUrl('card_snap', SFX_VARIANTS.card_snap), delaySec: 0.048, gain: 0.58, playbackRate: 1.06, pan: clampRange(pan + 0.10, -0.5, 0.5), alwaysCreatePanner: true, sendToRoomTail: true },
        ], { duck: [0.80, 0.90, -1.4, 0.72, 0.34] });
        return;
      }
      case 'safe_exit': {
        if (nowMs - this.lastOldMaidSafeExitAtMs < 450) return;
        this.lastOldMaidSafeExitAtMs = nowMs;
        this.lastOldMaidPairAtMs = nowMs;
        if (this.ctx && this.liveHardwareSourceNodes.size >= 5) {
          this.trimActiveSfxVoicesTo(this.ctx, 2, true);
        }
        await this.playLayers([
          { url: MICRO_WIN_SFX_URLS.old_maid_pair, delaySec: 0.080, gain: 0.58, playbackRate: 1.09, pan: clampRange(pan * 0.4, -0.3, 0.3), alwaysCreatePanner: hasSeat },
          { url: SFX_VARIANTS.brass_coin[0], delaySec: 0.044, gain: 0.38, playbackRate: 1.08, pan, alwaysCreatePanner: hasSeat, sendToRoomTail: true },
          { url: this.pickVariantUrl('card_slide', SFX_VARIANTS.card_slide), delaySec: 0, gain: 0.50, playbackRate: 1.08, pan, panEnd: clampRange(pan * 0.35, -0.3, 0.3), panRampSec: 0.14, alwaysCreatePanner: true, sendToRoomTail: true },
        ], { duck: [0.74, 0.86, -1.8, 0.92, 0.38] });
        return;
      }
      case 'queen_caught': {
        if (nowMs - this.lastOldMaidQueenCaughtAtMs < 380) return;
        this.lastOldMaidQueenCaughtAtMs = nowMs;
        if (this.ctx && this.liveHardwareSourceNodes.size >= 6) {
          this.trimActiveSfxVoicesTo(this.ctx, 2, true);
        }
        this.triggerPreRevealSilenceDrop(160);
        await this.playLayers([
          { url: MICRO_WIN_SFX_URLS.qspade, delaySec: 0.024, gain: 0.70, playbackRate: 1.0, pan: clampRange(pan * 0.45, -0.35, 0.35), alwaysCreatePanner: hasSeat },
          { url: SURFACE_FOLEY_URLS.polished_slate.slap[0], delaySec: 0, gain: 0.54, playbackRate: 0.94, pan, alwaysCreatePanner: hasSeat, sendToRoomTail: true },
        ], { duck: [0.58, 0.78, -2.4, 1.15, 0.40] });
        return;
      }
      case 'final_two_enter': {
        if (nowMs - this.lastOldMaidFinalTwoAtMs < 600) return;
        this.lastOldMaidFinalTwoAtMs = nowMs;
        await this.playLayers([
          { url: SFX_VARIANTS.book_thump[0], delaySec: 0, gain: 0.58, playbackRate: 0.92, pan: 0, sendToRoomTail: true },
          { url: DECOY_FIDDLE_URLS[1] ?? DECOY_FIDDLE_URLS[0], delaySec: 0.065, gain: 0.42, playbackRate: 0.98, pan: -0.14, panEnd: 0.14, panRampSec: 0.18, alwaysCreatePanner: true, sendToRoomTail: true },
          { url: SFX_VARIANTS.brass_coin[0], delaySec: 0.125, gain: 0.38, playbackRate: 0.96, pan: 0, sendToRoomTail: true },
        ], { duck: [0.72, 0.86, -1.8, 0.85, 0.36] });
        return;
      }
      case 'donor_pluck': {
        this.lastOldMaidPluckAtMs = nowMs;
        const fromPan = hasSeat ? pan : -0.18;
        await this.playLayers([
          { url: this.pickVariantUrl('card_slide', SFX_VARIANTS.card_slide), delaySec: 0, gain: 0.58, playbackRate: 1.04 + (Math.random() * 2 - 1) * 0.025, pan: fromPan, panEnd: 0, panRampSec: 0.15, alwaysCreatePanner: true, sendToRoomTail: true },
          { url: this.pickVariantUrl('card_snap', SFX_VARIANTS.card_snap), delaySec: 0.078, gain: 0.42, playbackRate: 1.02, pan: 0, sendToRoomTail: true },
        ]);
        return;
      }
    }
  }

  /**
   * Stage 12 Classic War (Classic / Blitz 26 / Tactical War) Tactile Action Storytelling:
   * Distinct signatures for Tactical 3-card selection, Blitz 26 final-stretch urgency,
   * depth-escalating War Ties (`war_tie_clash` on War #1 -> `tv_fight_bell_clash` + pitched clash on Depth >= 2),
   * and dedicated `war_near_miss` decoupled cleanly from Old Maid pair lifts!
   */
  public async playWarAction(kind: WarActionKind, opts?: WarActionOptions): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const nowMs = nowPerfMs();
    const pan = getSeatCompassPan(opts?.seatCompass);
    const hasSeat = Boolean(opts?.seatCompass);

    switch (kind) {
      case 'tactical_pick':
        await this.playLayers([
          { url: SFX_VARIANTS.poker_check_tap[0], delaySec: 0, gain: 0.56, playbackRate: 1.08, pan, alwaysCreatePanner: hasSeat, sendToRoomTail: true },
          { url: this.pickVariantUrl('card_slide', SFX_VARIANTS.card_slide), delaySec: 0.032, gain: 0.54, playbackRate: 1.06, pan: clampRange(pan - 0.10, -0.45, 0.45), panEnd: 0, panRampSec: 0.12, alwaysCreatePanner: true, sendToRoomTail: true },
        ]);
        return;
      case 'blitz_final_stretch': {
        if (nowMs - this.lastWarBlitzAlertAtMs < 1200) return;
        this.lastWarBlitzAlertAtMs = nowMs;
        const urgencyBoost = (opts?.roundsRemaining ?? 3) <= 1 ? 1.08 : 1.02;
        await this.playLayers([
          { url: SFX_VARIANTS.book_thump[0], delaySec: 0, gain: 0.46, playbackRate: urgencyBoost, sendToRoomTail: true },
          { url: SFX_VARIANTS.book_thump[0], delaySec: 0.088, gain: 0.52, playbackRate: urgencyBoost * 1.06, sendToRoomTail: true },
          { url: SFX_VARIANTS.brass_coin[0], delaySec: 0.112, gain: 0.36, playbackRate: urgencyBoost * 1.04, sendToRoomTail: true },
        ]);
        return;
      }
      case 'war_tie_depth': {
        const depth = Math.max(1, Math.trunc(opts?.warDepth ?? 1));
        if (nowMs - this.lastWarTieClashAtMs < 180) return;
        this.lastWarTieClashAtMs = nowMs;
        if (this.ctx && this.liveHardwareSourceNodes.size >= (depth >= 2 ? 4 : 5)) {
          this.trimActiveSfxVoicesTo(this.ctx, 1, true);
        }
        if (depth >= 2) {
          this.triggerPreRevealSilenceDrop(180);
          await this.playLayers([
            { url: NORTH_STAR_BROADCAST_SFX_URLS.fightBellClash, delaySec: 0.030, gain: 0.68, playbackRate: clampRange(1.0 + (depth - 2) * 0.03, 1.0, 1.08), pan: 0, sendToRoomTail: true },
            { url: SHOWDOWN_SFX_URLS.war_tie, delaySec: 0.072, gain: 0.66, playbackRate: 1.04, pan: 0, sendToRoomTail: true },
            { url: SURFACE_FOLEY_URLS.wood_plank.slap[0], delaySec: 0, gain: 0.60, playbackRate: 0.98, pan: -0.28, alwaysCreatePanner: true, sendToRoomTail: true },
            { url: SURFACE_FOLEY_URLS.leather_inlay.slap[0], delaySec: 0.020, gain: 0.58, playbackRate: 1.04, pan: 0.28, alwaysCreatePanner: true, sendToRoomTail: true },
          ], { duck: [0.50, 0.72, -2.8, 1.20, 0.40] });
          return;
        }
        await this.playLayers([
          { url: SHOWDOWN_SFX_URLS.war_tie, delaySec: 0.036, gain: 0.72, playbackRate: 1.0, pan: 0, sendToRoomTail: true },
          { url: SURFACE_FOLEY_URLS.wood_plank.slap[0], delaySec: 0, gain: 0.56, playbackRate: 0.96, pan: -0.26, alwaysCreatePanner: true, sendToRoomTail: true },
          { url: SURFACE_FOLEY_URLS.leather_inlay.slap[0], delaySec: 0.022, gain: 0.54, playbackRate: 1.02, pan: 0.26, alwaysCreatePanner: true, sendToRoomTail: true },
        ], { duck: [0.58, 0.78, -2.4, 1.05, 0.36] });
        return;
      }
      case 'war_near_miss':
        await this.playLayers([
          { url: SUPERSTAR_WAVE_SFX_URLS.clutchCardSnap, delaySec: 0, gain: 0.62, playbackRate: 1.02, pan, alwaysCreatePanner: hasSeat, sendToRoomTail: true },
          { url: this.pickVariantUrl('felt_tap', SFX_VARIANTS.felt_tap), delaySec: 0.048, gain: 0.40, playbackRate: 0.96, pan, alwaysCreatePanner: hasSeat, sendToRoomTail: true },
        ]);
        return;
    }
  }

  public async playLastCardAlert(seatCompass?: AnySeatCompass): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const nowMs = nowPerfMs();
    if (nowMs - this.lastLastCardAlertAtMs < 1200) return;
    this.lastLastCardAlertAtMs = nowMs;

    const recentHeroDeltaMs = Math.min(
      nowMs - this.lastQSpadeStingAtMs,
      nowMs - this.lastHeartsBrokenStingAtMs,
      nowMs - this.lastWildEightSwaggerAtMs,
      nowMs - this.lastCrazySuitDeclaredAtMs,
    );
    const baseDelay = recentHeroDeltaMs < 350 ? 0.320 : 0;
    const pan = getSeatCompassPan(seatCompass);
    const hasSeat = Boolean(seatCompass);
    await this.playLayers([
      { url: SFX_VARIANTS.book_thump[0], delaySec: baseDelay, gain: 0.48, playbackRate: 1.02, pan, alwaysCreatePanner: hasSeat, sendToRoomTail: true },
      { url: SFX_VARIANTS.book_thump[0], delaySec: baseDelay + 0.095, gain: 0.52, playbackRate: 1.08, pan, alwaysCreatePanner: hasSeat, sendToRoomTail: true },
      { url: SFX_VARIANTS.brass_coin[0], delaySec: baseDelay + 0.118, gain: 0.38, playbackRate: 1.06, pan: clampRange(pan * 0.5, -0.32, 0.32), alwaysCreatePanner: hasSeat, sendToRoomTail: true },
    ]);
  }

  public async playGinMeldCountTick(stepIndex: number, isComplete = false, seatCompass?: AnySeatCompass): Promise<void> {
    const nowMs = nowPerfMs();
    if (!isComplete && nowMs - this.lastGinCountTickAtMs < 40) return;
    this.lastGinCountTickAtMs = nowMs;

    const safeIdx = Math.max(0, Math.trunc(Number.isFinite(stepIndex) ? stepIndex : 0));
    const majorSemis = [0, 2, 4, 5, 7, 9, 11, 12];
    const semis = majorSemis[Math.min(safeIdx, majorSemis.length - 1)] ?? 0;
    const pan = getSeatCompassPan(seatCompass);
    const hasSeat = Boolean(seatCompass);
    const layers: Array<{ url: string; delaySec?: number; gain: number; playbackRate: number; pan: number; alwaysCreatePanner: boolean; sendToRoomTail: boolean }> = [{
      url: HAND_SCRUB_TICK_URLS[safeIdx % HAND_SCRUB_TICK_URLS.length] ?? SFX_VARIANTS.card_snap[0],
      delaySec: 0,
      gain: isComplete ? 0.60 : 0.46,
      playbackRate: clampRange(Math.pow(2, semis / 24), 0.92, 1.42),
      pan, alwaysCreatePanner: hasSeat, sendToRoomTail: true,
    }];
    if (isComplete) {
      layers.push({
        url: SURFACE_FOLEY_URLS.wood_plank.slap[0],
        delaySec: 0.045, gain: 0.46, playbackRate: 1.02, pan, alwaysCreatePanner: hasSeat, sendToRoomTail: true,
      });
    }
    await this.playLayers(layers);
  }

  public async playWarSplitRevealSting(isTie: boolean, isRoyal = false, seatCompass?: AnySeatCompass): Promise<void> {
    if (isTie) { await this.playShowdownStinger('war_tie'); return; }
    const pan = getSeatCompassPan(seatCompass);
    const hasSeat = Boolean(seatCompass);
    await this.playLayers([
      { url: WAR_ESCALATION_URLS.flip, gain: isRoyal ? 0.80 : 0.70, playbackRate: isRoyal ? 1.05 : this.nextAntiRepeatPitchRate('war:split', 0.25), pan, alwaysCreatePanner: hasSeat },
      { url: this.pickVariantUrl('card_snap', SFX_VARIANTS.card_snap), delaySec: 0.008, gain: 0.44, playbackRate: 1.06, pan, alwaysCreatePanner: hasSeat, sendToRoomTail: true },
    ]);
  }

  public async playCareerCoinTally(stepIndex: number, isFinal = false): Promise<void> {
    const nowMs = nowPerfMs();
    if (!isFinal && nowMs - this.lastCareerCoinTickAtMs < 48) return;
    this.lastCareerCoinTickAtMs = nowMs;

    if (isFinal) {
      await this.playLayers(
        [{ url: CAREER_PROGRESSION_SFX_URLS.coinTally, fallbackUrl: SFX_VARIANTS.brass_coin[0], gain: 0.92, playbackRate: 1.0 }],
        { duck: [0.66, 0.82, -2.2, 0.85, 0.36] },
      );
      return;
    }
    const safeIdx = Math.max(0, Math.trunc(Number.isFinite(stepIndex) ? stepIndex : 0));
    const pentSemis = [0, 2, 4, 7, 9, 12];
    const rate = clampRange(Math.pow(2, (pentSemis[Math.min(safeIdx, pentSemis.length - 1)] ?? 0) / 18), 0.94, 1.38);
    const url = safeIdx % 2 === 0 ? SFX_VARIANTS.brass_coin[0] : GRAND_SLAM_CASINO_SFX_URLS.chipDragTicks[safeIdx % GRAND_SLAM_CASINO_SFX_URLS.chipDragTicks.length];
    await this.playLayers([{
      url, gain: 0.62, playbackRate: rate, pan: clampRange(((safeIdx % 5) - 2) * 0.09, -0.25, 0.25),
      alwaysCreatePanner: true, maxDurationSec: 0.16, sendToRoomTail: true,
    }]);
  }

  public async playRivalThinkFidget(seatCompass?: AnySeatCompass, _mascotId?: MascotId, opts?: RivalThinkFidgetOptions): Promise<void> {
    const nowMs = nowPerfMs();
    if (nowMs - this.lastRivalThinkFidgetAtMs < 1350) return;
    this.lastRivalThinkFidgetAtMs = nowMs;

    const isCasino = Boolean(opts?.isCasino) || this.activeGameId === 'poker_holdem' || this.activeGameId === 'blackjack';
    const chipUrl = GRAND_SLAM_CASINO_SFX_URLS.chipDragTicks[this.rivalThinkFidgetCursor % GRAND_SLAM_CASINO_SFX_URLS.chipDragTicks.length] ?? GRAND_SLAM_CASINO_SFX_URLS.chipDragTicks[0];
    const pool = isCasino
      ? [DECOY_FIDDLE_URLS[0], chipUrl, DECOY_FIDDLE_URLS[1], GRAND_SLAM_CASINO_SFX_URLS.bluffTells[2], DECOY_FIDDLE_URLS[2]]
      : [DECOY_FIDDLE_URLS[0], DECOY_FIDDLE_URLS[1], GRAND_SLAM_CASINO_SFX_URLS.bluffTells[2], DECOY_FIDDLE_URLS[2], SUPERSTAR_WAVE_SFX_URLS.emoteTipHat];
    const url = pool[this.rivalThinkFidgetCursor % pool.length] ?? DECOY_FIDDLE_URLS[0];
    this.rivalThinkFidgetCursor = (this.rivalThinkFidgetCursor + 1) % pool.length;

    const intensity = clampRange(0.84 + (opts?.intensity01 ?? 0.5) * 0.24, 0.84, 1.12);
    const isChipOrChair = url.includes('chip_drag') || url.includes('chair_shift');
    await this.playLayers([{
      url, gain: (isChipOrChair ? 0.64 : 0.86) * intensity, playbackRate: this.nextAntiRepeatPitchRate('rival:think_fidget', 0.42),
      pan: getSeatCompassPan(seatCompass), alwaysCreatePanner: true, highpassHz: 240, lowpassHz: 11500, sendToRoomTail: true,
    }]);
  }

  /**
   * Stage 9 Flagship Go Fish 3-Beat Physical Storytelling Foley (ZERO VOICES, ZERO ACTION MUSIC):
   * - `'ask'`: Crisp dry wooden double-knock (`gofish_ask_knock.mp3`) at asker's seat
   * - `'hit'`: Staggered 1–3 spatial linen card-pass glides sweeping `fromCompass -> toCompass` + gather snap at recipient
   * - `'go_fish'`: Physical Pond-lift order: `t=0ms` center (`pan=0`) dry wooden pond plop -> `t=+42ms` linen slide sweeping `0 -> drawerCompass`
   */
  public async playGoFishBeat(
    beat: GoFishBeatKind,
    seatCompass?: AnySeatCompass,
    cardCount = 1,
    toCompass?: AnySeatCompass,
  ): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const nowMs = nowPerfMs();
    if (nowMs - (this.lastGoFishBeatAtMs.get(beat) ?? -Infinity) < 180) return;
    this.lastGoFishBeatAtMs.set(beat, nowMs);

    const pan = getSeatCompassPan(seatCompass);
    const hasSeat = Boolean(seatCompass);

    if (beat === 'ask') {
      await this.playLayers([{
        url: STAGE6_STORYTELLING_SFX_URLS.goFishAskKnock,
        fallbackUrl: SURFACE_FOLEY_URLS.wool_felt.slap[0],
        gain: 0.64, playbackRate: this.nextAntiRepeatPitchRate('gofish:ask', 0.22),
        pan, alwaysCreatePanner: hasSeat, sendToRoomTail: true,
      }]);
      return;
    }

    if (beat === 'hit') {
      const safeCards = clampRange(Math.trunc(Number.isFinite(cardCount) ? cardCount : 1), 1, 3);
      const toPan = toCompass !== undefined ? getSeatCompassPan(toCompass) : 0;
      const panActive = hasSeat || Boolean(toCompass);
      const slides: QueuedLayerSpec[] = Array.from({ length: safeCards }, (_, i) => ({
        url: this.pickVariantUrl('card_slide', SFX_VARIANTS.card_slide),
        delaySec: i * 0.082,
        gain: 0.66,
        playbackRate: 0.97 + i * 0.045,
        pan,
        panEnd: toPan,
        panRampSec: 0.22,
        alwaysCreatePanner: panActive,
        maxDurationSec: 0.25,
        sendToRoomTail: i === safeCards - 1,
      }));
      slides.push({
        url: this.pickVariantUrl('card_snap', SFX_VARIANTS.card_snap),
        delaySec: (safeCards - 1) * 0.082 + 0.048,
        gain: 0.56,
        playbackRate: this.nextAntiRepeatPitchRate('gofish:hit', 0.18),
        pan: toPan,
        alwaysCreatePanner: panActive,
      });
      await this.playLayers(slides);
      return;
    }

    // Physical Pond-Lift Order (Stage 9): center Pond plop FIRST (t=0, pan=0) -> linen slide sweeping 0 -> drawerCompass (t=+42ms)!
    await this.playLayers([
      { url: this.pickVariantUrl('pond_splash', SFX_VARIANTS.pond_splash), delaySec: 0, gain: 0.50, playbackRate: this.nextAntiRepeatPitchRate('gofish:plop', 0.24), pan: 0, alwaysCreatePanner: hasSeat },
      { url: this.pickVariantUrl('card_slide', SFX_VARIANTS.card_slide), delaySec: 0.042, gain: 0.66, playbackRate: this.nextAntiRepeatPitchRate('gofish:draw', 0.22), pan: 0, panEnd: pan, panRampSec: 0.21, alwaysCreatePanner: hasSeat, sendToRoomTail: true },
    ]);
  }

  public async playRivalDecoyFiddle(seatCompass?: AnySeatCompass, _mascotId?: MascotId): Promise<void> {
    const nowMs = nowPerfMs();
    if (nowMs - this.lastDecoyFiddleAtMs < DECOY_FIDDLE_DEBOUNCE_MS) return;
    this.lastDecoyFiddleAtMs = nowMs;
    this.decoyFiddleVariantIdx = (this.decoyFiddleVariantIdx + 1) % Math.max(1, DECOY_FIDDLE_URLS.length);
    await this.playLayers([{
      url: DECOY_FIDDLE_URLS[this.decoyFiddleVariantIdx] ?? DECOY_FIDDLE_URLS[0],
      gain: 0.34, playbackRate: 1.0 + (Math.random() * 2 - 1) * 0.04,
      pan: getSeatCompassPan(seatCompass), alwaysCreatePanner: true, highpassHz: 900, lowpassHz: 14500, sendToRoomTail: true,
    }]);
  }

  public async playHandFanScrub(cardIndex: number, handCount: number, velocity01 = 0.5): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const nowMs = nowPerfMs();
    // Stage 12 `[S12-OM-04]`: Prevent Old Maid blind-fan hover ticks from smearing into a freshly committed pluck!
    if (this.activeGameId === 'old_maid' && nowMs - this.lastOldMaidPluckAtMs < 140) return;
    const minThrottleMs = this.activeGameId === 'old_maid' ? 36 : HAND_SCRUB_THROTTLE_MS;
    if (nowMs - this.lastHandScrubAtMs < minThrottleMs) return;
    this.lastHandScrubAtMs = nowMs;

    const count = Math.max(1, Math.trunc(handCount));
    const frac = count > 1 ? clampRange(Math.trunc(cardIndex), 0, count - 1) / (count - 1) : 0.5;
    const vel = clamp01(velocity01);
    const url = HAND_SCRUB_TICK_URLS[this.handScrubTickCounter++ % HAND_SCRUB_TICK_URLS.length];

    const ctx = this.ensureContext();
    if (!ctx) return;
    const playTick = (buffer: AudioBuffer) => {
      if (this.disposed || !this.sfxGain || this.settings.sfxVolume <= 0.001) return;
      this.scheduleLayeredBuffer(ctx, ctx.currentTime, {
        buffer, gain: 0.30 + 0.14 * vel, playbackRate: 0.94 + 0.24 * frac + (Math.random() * 2 - 1) * 0.015,
        pan: (frac * 2 - 1) * 0.18, alwaysCreatePanner: true, highpassHz: 1050, maxDurationSec: 0.042,
      });
    };
    const hotBuf = ctx.state === 'running' ? this.bufferCache.get(this.resolveOfflineSafeUrl(url)) ?? null : null;
    if (hotBuf) { playTick(hotBuf); return; }
    if (!(await this.ensureRunningSfxContext()) || !this.sfxGain || this.disposed) return;
    const buf = (await this.loadBuffer(url)) ?? (await this.loadBuffer(BROADCAST_MICRO_FOLEY_URLS.peel_tick));
    if (buf) playTick(buf);
  }

  public async playLobbyFanTick(cardIndex: number, totalCards = 6): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    vibrateSafe(5);
    await this.playHandFanScrub(cardIndex, Math.max(1, totalCards), 0.72);
  }

  public async playMenuUiFoley(kind: MenuUiFoleyKind): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    // Stage 10 Extension (`[S10X-AUD-UI-01/02]`): Mechanical 90ms per-kind anti-stack dedupe prevents
    // ParlorFolios.ts + main.ts dual-calling `toggle_snap` (2x-3x at 0ms on Venues/Decks/Rivals/Camera/Pace)
    // or `tray_close` (2x at 0ms on Escape) from phase-doubling (+6 dB comb-filter thump)!
    const nowMs = nowPerfMs();
    if (nowMs - (this.lastMenuUiFoleyAtMs.get(kind) ?? -Infinity) < 90) return;
    this.lastMenuUiFoleyAtMs.set(kind, nowMs);
    const url = MENU_UI_SFX_URLS[kind];
    if (!url) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const profile: Record<MenuUiFoleyKind, { gain: number; pan: number; panEnd?: number; panRampSec?: number }> = {
      tray_open: { gain: 0.56, pan: -0.05, panEnd: 0, panRampSec: 0.18 },
      tray_close: { gain: 0.54, pan: 0.04, panEnd: 0, panRampSec: 0.14 },
      toggle_snap: { gain: 0.54, pan: 0 },
      chip_splash: { gain: 0.58, pan: 0 },
    };
    const p = profile[kind] ?? profile.toggle_snap;
    const fire = (buffer: AudioBuffer) => {
      if (this.disposed || !this.sfxGain || this.settings.sfxVolume <= 0.001) return;
      this.scheduleLayeredBuffer(ctx, ctx.currentTime, {
        buffer,
        gain: p.gain,
        playbackRate: 1.0 + (Math.random() * 2 - 1) * 0.022,
        pan: p.pan,
        panEnd: p.panEnd,
        panRampSec: p.panRampSec,
        alwaysCreatePanner: p.panEnd !== undefined,
        lowpassHz: 13500,
      });
    };
    const hotBuf = ctx.state === 'running' ? this.bufferCache.get(this.resolveOfflineSafeUrl(url)) ?? null : null;
    if (hotBuf) { fire(hotBuf); return; }
    if (!(await this.ensureRunningSfxContext()) || !this.sfxGain || this.disposed) return;
    const buf = await this.loadBuffer(url);
    if (buf) fire(buf);
  }

  public async playWarPotSweep(cardCount = 2, winnerCompass?: AnySeatCompass): Promise<void> {
    const safeCount = clampRange(Math.trunc(Number.isFinite(cardCount) ? cardCount : 2), 2, 16);
    // Stage 12 Alpha Catch (`[S12-AUD-ALPHA-02]`): Keep 2-card normal War scoops lean (3 layers total: surface slide +
    // 1 paper sweep + felt settle) so immediate next-flip flushes NEVER starve `card_snap` under the 7-voice hardware cap!
    const sweepLayers = safeCount >= 8 ? 3 : safeCount >= 4 ? 2 : 1;
    const surface = this.resolveActiveSurface();
    const bank = SURFACE_FOLEY_URLS[surface] ?? SURFACE_FOLEY_URLS.wood_plank;
    const trim = SURFACE_ACOUSTIC_TRIM[surface];
    const seatPan = getSeatCompassPan(winnerCompass);
    const isRivalNorth = winnerCompass === 'north';
    const perspectiveGain = isRivalNorth ? 0.84 : 1.0;
    const perspectiveLp = isRivalNorth ? 7800 : 15000;
    const strideSec = safeCount >= 8 ? 0.038 : 0.045;

    const layers: QueuedLayerSpec[] = [
      {
        url: this.pickSurfaceVariantUrl(`${surface}:war_pot_sweep`, bank.slide),
        gain: 0.66 * perspectiveGain,
        playbackRate: trim.rateBias * (isRivalNorth ? 0.90 : 0.94),
        pan: isRivalNorth ? 0.14 : seatPan === 0 ? -0.14 : seatPan * 0.5,
        panEnd: seatPan,
        panRampSec: 0.18,
        alwaysCreatePanner: true,
        lowpassHz: Math.min(trim.lowpassHz, perspectiveLp),
        sendToRoomTail: true,
      },
      ...Array.from({ length: sweepLayers }, (_, i) => {
        const frac = sweepLayers > 1 ? i / (sweepLayers - 1) : 1;
        return {
          url: this.pickVariantUrl('card_slide', SFX_VARIANTS.card_slide),
          delaySec: 0.018 + i * strideSec,
          gain: (0.48 + 0.06 * frac) * perspectiveGain,
          playbackRate: (isRivalNorth ? 0.92 : 0.98) + 0.12 * frac + (Math.random() * 2 - 1) * 0.02,
          pan: seatPan === 0 ? (isRivalNorth ? 0.12 - 0.12 * frac : -0.12 + 0.12 * frac) : seatPan * (0.4 + 0.6 * frac),
          panEnd: seatPan,
          panRampSec: 0.14,
          alwaysCreatePanner: true,
          lowpassHz: perspectiveLp,
          sendToRoomTail: true,
        };
      }),
      {
        url: safeCount >= 6 ? this.pickVariantUrl('book_thump', SFX_VARIANTS.book_thump) : this.pickVariantUrl('felt_tap', SFX_VARIANTS.felt_tap),
        delaySec: 0.055 + sweepLayers * strideSec,
        gain: (safeCount >= 6 ? 0.58 : 0.46) * perspectiveGain,
        playbackRate: safeCount >= 6 ? (isRivalNorth ? 0.92 : 0.98) : 0.94,
        pan: seatPan,
        alwaysCreatePanner: true,
        lowpassHz: Math.min(14000, perspectiveLp),
        sendToRoomTail: true,
      },
    ];
    await this.playLayers(layers, safeCount >= 6 ? { duckMusicOnly: [0.84, 0.28, 0.22] } : undefined);
  }

  public async playWarPileRecycle(seatCompass?: AnySeatCompass): Promise<void> {
    const pan = getSeatCompassPan(seatCompass);
    await this.playLayers([
      { url: this.pickVariantUrl('card_riffle', SFX_VARIANTS.card_riffle), gain: 0.72, playbackRate: 1.0 + (Math.random() * 2 - 1) * 0.025, pan, alwaysCreatePanner: true },
      { url: this.pickVariantUrl('card_snap', SFX_VARIANTS.card_snap), delaySec: 0.255, gain: 0.36, playbackRate: 1.04, pan, alwaysCreatePanner: true },
      { url: this.pickVariantUrl('felt_tap', SFX_VARIANTS.felt_tap), delaySec: 0.335, gain: 0.46, playbackRate: 0.95, pan, alwaysCreatePanner: true, lowpassHz: 14000 },
    ]);
  }

  public async playPlayerChatSend(tone: PlayerChatSendTone = 'neutral'): Promise<void> {
    const isBrass = tone === 'bold' || tone === 'tease';
    const accentUrl = isBrass ? SFX_VARIANTS.brass_coin[0] : tone === 'friendly' ? MENU_UI_SFX_URLS.toggle_snap : BROADCAST_MICRO_FOLEY_URLS.peel_tick;
    await this.playLayers([
      { url: SFX_VARIANTS.ui_click[0], gain: 0.54, playbackRate: tone === 'bold' ? 1.08 : 1.04 },
      { url: accentUrl, delaySec: 0.020, gain: isBrass ? 0.24 : 0.42, playbackRate: tone === 'tease' ? 1.08 : tone === 'bold' ? 0.98 : 1.04, lowpassHz: isBrass ? 14000 : 15000, maxDurationSec: isBrass ? 0.14 : 0.12 },
    ], { duckMusicOnly: [0.84, 0.22, 0.20] });
  }

  public async triggerPullmanRailPass(options?: PullmanRailPassOptions): Promise<void> {
    if (this.disposed || this.settings.ownMusicMode || this.masterMuted || this.settings.ambienceVolume <= 0.001) return;
    const nowMs = nowPerfMs();
    if (this.activeRailPassSource || nowMs - this.lastRailPassAtMs < 6500) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.ambienceGain || ctx.state !== 'running') return;
    this.lastRailPassAtMs = nowMs;

    const buf = await this.loadBuffer(DYNAMIC_AMBIENCE_URLS.pullman_rail_pass);
    if (!buf || this.disposed || this.settings.ownMusicMode || this.masterMuted || !this.ambienceGain) return;
    if (this.activeRailPassSource) {
      safeStopSource(this.activeRailPassSource);
      safeDisconnect(this.activeRailPassSource);
      this.activeRailPassSource = null;
    }
    if (!this.canSpawnTransientHardwareNode('normal')) return;

    const intensity = clampRange(options?.intensity01 ?? 0.65, 0.15, 1.0);
    const dir = options?.direction === -1 ? -1 : 1;
    const now = ctx.currentTime;
    const source = ctx.createBufferSource();
    this.activeRailPassSource = source;
    this.trackHardwareSourceNode(source);
    source.buffer = buf;

    const gainNode = ctx.createGain();
    gainNode.gain.value = 0.45 * intensity;
    if (typeof gainNode.gain.setValueAtTime === 'function') gainNode.gain.setValueAtTime(0.45 * intensity, now);

    let panner: StereoPannerNode | null = null;
    if (typeof ctx.createStereoPanner === 'function') {
      panner = ctx.createStereoPanner();
      if (typeof panner.pan.setValueAtTime === 'function' && typeof panner.pan.linearRampToValueAtTime === 'function') {
        panner.pan.setValueAtTime(-0.65 * dir, now);
        panner.pan.linearRampToValueAtTime(0.65 * dir, now + Math.max(0.8, buf.duration || 2.4));
      } else {
        panner.pan.value = 0;
      }
      source.connect(panner);
      panner.connect(gainNode);
    } else {
      source.connect(gainNode);
    }
    gainNode.connect(this.ambienceGain);
    source.onended = () => {
      if (this.activeRailPassSource === source) this.activeRailPassSource = null;
      safeDisconnect(source, panner, gainNode);
    };
    source.start(now);
  }

  public async setCasinoSuspenseMode(mode: CasinoSuspenseMode, durationMs = 420): Promise<void> {
    if (this.disposed) return;
    if (mode === 'none') this.setBroadcastTensionMix(0, durationMs);
    else if (mode === 'poker_all_in_runout') this.setBroadcastTensionMix(0.92, durationMs);
    else if (mode === 'poker_river_sweat') this.setBroadcastTensionMix(0.78, Math.min(durationMs, 350));
  }

  public async playPokerFlopCascade(intervalMs = 120, explicitSurface?: SurfaceFoleyMaterial, includeBurnCard = true): Promise<void> {
    const stepSec = clampRange(Number.isFinite(intervalMs) ? intervalMs : 120, 75, 320) / 1000;
    const surface = this.resolveActiveSurface(explicitSurface);
    const bank = SURFACE_FOLEY_URLS[surface] ?? SURFACE_FOLEY_URLS.wood_plank;
    const trim = SURFACE_ACOUSTIC_TRIM[surface];
    const burnLeadSec = includeBurnCard ? 0.12 : 0;
    const pans = [-0.24, 0.0, 0.24] as const;
    const rates = [0.97, 1.015, 1.06] as const;
    const weights = [0.68, 0.76, 0.84] as const;

    const layers: Array<QueuedLayerSpec | false> = [
      includeBurnCard && {
        url: this.pickVariantUrl('card_slide', SFX_VARIANTS.card_slide),
        delaySec: 0, gain: 0.34, playbackRate: 0.94, pan: -0.28, alwaysCreatePanner: true, lowpassHz: 14000, maxDurationSec: 0.115, sendToRoomTail: true,
      },
      ...([0, 1, 2] as const).map((i) => ({
        url: this.pickVariantUrl('card_snap', SFX_VARIANTS.card_snap),
        fallbackUrl: this.pickVariantUrl('card_slide', SFX_VARIANTS.card_slide),
        delaySec: burnLeadSec + i * stepSec,
        gain: 0.64 * weights[i],
        playbackRate: rates[i] + (Math.random() * 2 - 1) * 0.006,
        pan: pans[i], alwaysCreatePanner: true, lowpassHz: 14500, sendToRoomTail: true,
      })),
      {
        url: this.pickSurfaceVariantUrl(`${surface}:flop_slap`, bank.slap),
        delaySec: burnLeadSec + 2 * stepSec + 0.014, gain: 0.42, playbackRate: trim.rateBias * 1.02, pan: 0.24, alwaysCreatePanner: true, lowpassHz: trim.lowpassHz, sendToRoomTail: true,
      },
    ];
    await this.playLayers(layers);
  }

  /**
   * Stage 8 Texas Hold'em River Elevation:
   * On All-In sweats, pairs the 220ms vacuum breath with a quiet warm tactile linen card-slide lead-in
   * before the authoritative River slap+snap lands (ZERO action music, 0.0000 Own Music Mode leak).
   */
  public async playPokerStreetReveal(street: 'turn' | 'river', isAllInSweat = false, explicitSurface?: SurfaceFoleyMaterial): Promise<void> {
    if (this.disposed) return;
    if (isAllInSweat && street === 'river') this.triggerPreRevealSilenceDrop(220);
    const surface = this.resolveActiveSurface(explicitSurface);
    const bank = SURFACE_FOLEY_URLS[surface] ?? SURFACE_FOLEY_URLS.wood_plank;
    const trim = SURFACE_ACOUSTIC_TRIM[surface];
    const delaySec = isAllInSweat && street === 'river' ? 0.22 : 0;
    const pan = street === 'river' ? 0.24 : 0.14;
    await this.playLayers([
      isAllInSweat && street === 'river' && {
        url: this.pickVariantUrl('card_slide', SFX_VARIANTS.card_slide),
        delaySec: 0.08, gain: 0.28, playbackRate: 0.90, pan: 0.12, alwaysCreatePanner: true, lowpassHz: 5500, maxDurationSec: 0.13, sendToRoomTail: true,
      },
      { url: this.pickSurfaceVariantUrl(`${surface}:${street}_slap`, bank.slap), delaySec, gain: street === 'river' ? 0.78 : 0.64, playbackRate: trim.rateBias * (street === 'river' ? 0.96 : 1.01), pan, alwaysCreatePanner: true, lowpassHz: trim.lowpassHz, sendToRoomTail: true },
      { url: this.pickVariantUrl('card_snap', SFX_VARIANTS.card_snap), delaySec: delaySec + 0.004, gain: street === 'river' ? 0.64 : 0.56, playbackRate: street === 'river' ? 1.04 : 1.02, pan, alwaysCreatePanner: true, lowpassHz: 15000, sendToRoomTail: true },
    ]);
  }

  /**
   * Stage 10 Casino Blackjack Spatial Wooden Shoe-to-Box Deal:
   * Sweeps stereo pan from Dealer's right-side wooden shoe (+0.34 -> seatCompass) + crisp felt-landing snap!
   */
  public async playBlackjackShoeHit(hitIndex = 0, seatCompass?: AnySeatCompass): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const safeIdx = Math.max(0, Math.trunc(Number.isFinite(hitIndex) ? hitIndex : 0));
    const variants = SFX_VARIANTS.blackjack_shoe_slide;
    const toPan = getSeatCompassPan(seatCompass);
    const shoeStartPan = 0.34;
    await this.playLayers([
      {
        url: variants[safeIdx % variants.length] ?? variants[0],
        delaySec: 0,
        gain: 0.88,
        playbackRate: clampRange(1.0 + Math.min(safeIdx, 4) * 0.022 + (Math.random() * 2 - 1) * 0.008, 0.96, 1.14),
        pan: shoeStartPan, panEnd: toPan, panRampSec: 0.165, alwaysCreatePanner: true, sendToRoomTail: true,
      },
      {
        url: this.pickVariantUrl('card_snap', SFX_VARIANTS.card_snap),
        delaySec: 0.138,
        gain: 0.52,
        playbackRate: clampRange(0.98 + Math.min(safeIdx, 4) * 0.02, 0.95, 1.12),
        pan: toPan, alwaysCreatePanner: true, sendToRoomTail: true,
      },
    ]);
  }

  /**
   * Stage 10 Casino Blackjack Dealer 10/Ace Hole-Card Peek & Flip Beat (Zero Action Music!):
   * Pure physical linen corner-peel (`poker_hole_squeeze.mp3`) + 250ms Own-Music-safe silence drop + crisp flip snap.
   */
  public async playBlackjackDealerPeek(
    stage: BlackjackDealerPeekStage,
    seatCompass: AnySeatCompass = 'north',
  ): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const pan = getSeatCompassPan(seatCompass);
    if (stage === 'peek_lift') {
      this.triggerPreClimaxSilenceDrop(250);
      await this.playLayers([{
        url: SFX_VARIANTS.poker_hole_squeeze[0],
        delaySec: 0, gain: 0.62, playbackRate: 0.96,
        pan, alwaysCreatePanner: true, highpassHz: 260, maxDurationSec: 0.42, sendToRoomTail: true,
      }]);
      return;
    }
    if (stage === 'no_bj_settle') {
      await this.playLayers([{
        url: SFX_VARIANTS.felt_tap[0],
        delaySec: 0, gain: 0.44, playbackRate: 0.94,
        pan, alwaysCreatePanner: true, sendToRoomTail: true,
      }]);
      return;
    }
    // 'hole_flip': dramatic Dealer face-down reveal snap
    await this.playLayers([
      { url: this.pickVariantUrl('card_slide', SFX_VARIANTS.card_slide), delaySec: 0, gain: 0.48, playbackRate: 1.02, pan, alwaysCreatePanner: true, sendToRoomTail: true },
      { url: this.pickVariantUrl('card_snap', SFX_VARIANTS.card_snap), delaySec: 0.068, gain: 0.72, playbackRate: 1.05, pan, alwaysCreatePanner: true, sendToRoomTail: true },
    ]);
  }

  /**
   * Stage 10 Casino Blackjack Tactile Seat Actions (`1P/2P/3P/4P` spatial stereo panning):
   * Distinct physical verbs for Bet, Hit tap, Stand wave, Double stack shove (+250ms breath),
   * Split divergent L/R linen slide + chip stack, Insurance rail click, and Bust muck drop.
   */
  public async playBlackjackAction(action: BlackjackActionKind, seatCompass?: AnySeatCompass): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const pan = getSeatCompassPan(seatCompass);
    const hasSeat = Boolean(seatCompass);
    switch (action) {
      case 'bet':
        await this.playLayers([
          { url: this.pickVariantUrl('chip_bet_single', SFX_VARIANTS.chip_bet_single), delaySec: 0, gain: 0.80, playbackRate: this.nextAntiRepeatPitchRate('bj:bet', 0.24), pan, panEnd: clampRange(pan * 0.45, -0.35, 0.35), panRampSec: 0.14, alwaysCreatePanner: true, sendToRoomTail: true },
          { url: this.pickVariantUrl('chip_clink', SFX_VARIANTS.chip_clink), delaySec: 0.036, gain: 0.42, playbackRate: 1.04, pan: clampRange(pan * 0.45, -0.35, 0.35), alwaysCreatePanner: hasSeat, sendToRoomTail: true },
        ]);
        return;
      case 'hit':
        await this.playLayers([
          { url: this.pickVariantUrl('felt_tap', SFX_VARIANTS.felt_tap), delaySec: 0, gain: 0.56, playbackRate: 1.05, pan, alwaysCreatePanner: hasSeat, sendToRoomTail: true },
          { url: this.pickVariantUrl('felt_tap', SFX_VARIANTS.felt_tap), delaySec: 0.072, gain: 0.46, playbackRate: 1.09, pan, alwaysCreatePanner: hasSeat, sendToRoomTail: true },
        ]);
        return;
      case 'stand':
        await this.playLayers([
          { url: this.pickVariantUrl('card_slide', SFX_VARIANTS.card_slide), delaySec: 0, gain: 0.42, playbackRate: 0.88, pan, alwaysCreatePanner: hasSeat, lowpassHz: 6500, sendToRoomTail: true },
          { url: SFX_VARIANTS.felt_tap[0], delaySec: 0.048, gain: 0.38, playbackRate: 0.94, pan, alwaysCreatePanner: hasSeat, sendToRoomTail: true },
        ]);
        return;
      case 'double':
        this.triggerPreClimaxSilenceDrop(250);
        await this.playLayers([
          { url: SFX_VARIANTS.chip_stack_push[0], delaySec: 0, gain: 0.88, playbackRate: 1.0, pan, panEnd: clampRange(pan * 0.4, -0.35, 0.35), panRampSec: 0.17, alwaysCreatePanner: true, sendToRoomTail: true },
          { url: this.pickVariantUrl('chip_clink', SFX_VARIANTS.chip_clink), delaySec: 0.046, gain: 0.48, playbackRate: 1.06, pan: clampRange(pan * 0.4, -0.35, 0.35), alwaysCreatePanner: true, sendToRoomTail: true },
        ]);
        return;
      case 'split':
        await this.playLayers([
          { url: this.pickVariantUrl('card_slide', SFX_VARIANTS.card_slide), delaySec: 0, gain: 0.64, playbackRate: 0.99, pan, panEnd: clampRange(pan - 0.18, -0.6, 0.6), panRampSec: 0.16, alwaysCreatePanner: true, sendToRoomTail: true },
          { url: this.pickVariantUrl('card_slide', SFX_VARIANTS.card_slide), delaySec: 0.052, gain: 0.64, playbackRate: 1.04, pan, panEnd: clampRange(pan + 0.18, -0.6, 0.6), panRampSec: 0.16, alwaysCreatePanner: true, sendToRoomTail: true },
          { url: this.pickVariantUrl('chip_bet_single', SFX_VARIANTS.chip_bet_single), delaySec: 0.095, gain: 0.72, playbackRate: 1.02, pan, alwaysCreatePanner: hasSeat, sendToRoomTail: true },
        ]);
        return;
      case 'insurance':
        await this.playLayers([
          { url: this.pickVariantUrl('chip_bet_single', SFX_VARIANTS.chip_bet_single), delaySec: 0, gain: 0.72, playbackRate: 1.08, pan, panEnd: 0, panRampSec: 0.15, alwaysCreatePanner: true, sendToRoomTail: true },
        ]);
        return;
      case 'bust':
        await this.playLayers([
          { url: SFX_VARIANTS.felt_tap[1] ?? SFX_VARIANTS.felt_tap[0], delaySec: 0, gain: 0.62, playbackRate: 0.84, pan, alwaysCreatePanner: hasSeat, sendToRoomTail: true },
          { url: SFX_VARIANTS.poker_muck_fold[0], delaySec: 0.056, gain: 0.56, playbackRate: 0.92, pan, panEnd: 0, panRampSec: 0.20, alwaysCreatePanner: true, lowpassHz: 7800, sendToRoomTail: true },
        ]);
        return;
    }
  }

  public async playAllInThreeBeatDrop(seatCompass?: AnySeatCompass): Promise<void> {
    if (this.disposed) return;
    this.clearAllInDropTimers();
    await this.playLayers([
      { url: GRAND_SLAM_CASINO_SFX_URLS.chipAllInDetent, gain: 0.58, pan: getSeatCompassPan(seatCompass), alwaysCreatePanner: Boolean(seatCompass), sendToRoomTail: true },
      { url: SFX_VARIANTS.chip_all_in_shove[0], delaySec: 0.044, gain: 0.94, pan: getSeatCompassPan(seatCompass), alwaysCreatePanner: Boolean(seatCompass), sendToRoomTail: true },
    ]);
  }

  public async startStareDown(options?: StareDownOptions): Promise<void> {
    if (this.disposed) return;
    this.stopStareDown(120);
    this.stopActiveSingleHeartbeatVoice();
    this.stareDownActive = true;
    const stareGen = ++this.stareDownGeneration;
    const tellKind: StareDownTellKind = options?.tellKind ?? 'neutral';
    const seatPan = getSeatCompassPan(options?.seatCompass);
    const tellDelayMs = Math.round(clampRange(options?.tellDelayMs ?? 480, 120, 1200));

    if (!this.settings.ownMusicMode) {
      this.setBroadcastTensionMix(0.92, 280);
      this.duckMixPocket(0.56, 0.46, -2.6, 4.2, 0.45);
      const ctx = this.ensureContext();
      if (ctx && ctx.state === 'running' && this.tensionBusGain && !this.musicPaused && !this.masterMuted) {
        const hbBuf = await this.loadBuffer(GRAND_SLAM_CASINO_SFX_URLS.staredownHeartbeat);
        if (hbBuf && !this.disposed && this.stareDownActive && stareGen === this.stareDownGeneration && !this.settings.ownMusicMode && !this.musicPaused && !this.masterMuted && this.ctx === ctx && this.tensionBusGain) {
          if (this.activeStareDownHeartbeat) {
            const stale = this.activeStareDownHeartbeat;
            this.activeStareDownHeartbeat = null;
            this.fadeOutAndStop(stale.source, stale.gainNode, 60, 'staredown');
          }
          const now = ctx.currentTime;
          const gainNode = ctx.createGain();
          gainNode.gain.value = 0;
          if (typeof gainNode.gain.setValueAtTime === 'function') {
            gainNode.gain.setValueAtTime(0, now);
            gainNode.gain.linearRampToValueAtTime(0.46, now + 0.18);
          } else {
            gainNode.gain.value = 0.46;
          }
          gainNode.connect(this.tensionBusGain);
          const source = ctx.createBufferSource();
          source.buffer = hbBuf;
          source.loop = true;
          source.playbackRate.value = tellKind === 'nervous_bluff' ? 1.08 : tellKind === 'calm_monster' ? 1.0 : 1.02;
          if (hbBuf.duration > 1.2) {
            source.loopStart = MP3_LOOP_LEAD_TRIM_SEC;
            source.loopEnd = Math.max(0.8, hbBuf.duration - MP3_LOOP_TAIL_TRIM_SEC);
          }
          source.connect(gainNode);
          this.trackHardwareSourceNode(source);
          source.start(now, hbBuf.duration > 1.2 ? MP3_LOOP_LEAD_TRIM_SEC : 0);
          this.activeStareDownHeartbeat = { source, gainNode };
        }
      }
    }

    if (tellKind === 'neutral' || this.settings.sfxVolume <= 0.001 || !this.arePartnerChimesEnabled()) return;
    this.stareDownTellTimer = this.scheduleTrackedTimeout(() => {
      this.stareDownTellTimer = null;
      if (this.disposed || !this.stareDownActive || this.settings.sfxVolume <= 0.001) return;
      void this.fireStareDownPhysicalTell(tellKind, options?.mascotId, seatPan);
    }, tellDelayMs);
  }

  private async fireStareDownPhysicalTell(tellKind: StareDownTellKind, mascotId: MascotId | undefined, seatPan: number): Promise<void> {
    if (!this.stareDownActive) return;
    let url: string;
    let lpHz = 14000;
    if (tellKind === 'calm_monster') {
      if (mascotId === 'clover') { url = BROADCAST_MICRO_FOLEY_URLS.tail_thump; lpHz = 1350; }
      else if (mascotId === 'mochi') { url = BROADCAST_MICRO_FOLEY_URLS.hoof_tap; lpHz = 3600; }
      else if (mascotId === 'vesper') {
        const calm = [GRAND_SLAM_CASINO_SFX_URLS.monsterTells[0], GRAND_SLAM_CASINO_SFX_URLS.monsterTells[1]];
        url = calm[this.stareDownTellCounter++ % calm.length];
        lpHz = 11500;
      } else {
        url = GRAND_SLAM_CASINO_SFX_URLS.monsterTells[this.stareDownTellCounter++ % GRAND_SLAM_CASINO_SFX_URLS.monsterTells.length];
      }
    } else {
      url = GRAND_SLAM_CASINO_SFX_URLS.bluffTells[this.stareDownTellCounter++ % GRAND_SLAM_CASINO_SFX_URLS.bluffTells.length];
    }
    const isHeavy = mascotId === 'barnaby' || mascotId === 'mochi' || mascotId === 'bramwell' || mascotId === 'aldous';
    const rate = (tellKind === 'nervous_bluff' ? (isHeavy ? 0.93 : mascotId ? 1.04 : 1.0) : 1.0) + (Math.random() * 2 - 1) * 0.02;
    await this.playLayers([{ url, gain: 0.88, playbackRate: rate, pan: seatPan, alwaysCreatePanner: true, lowpassHz: lpHz, sendToRoomTail: true }]);
  }

  public stopStareDown(releaseMs = 360): void {
    this.stareDownActive = false;
    this.stareDownGeneration += 1;
    this.stareDownTellTimer = this.clearTimer(this.stareDownTellTimer);
    if (this.activeStareDownHeartbeat) {
      const active = this.activeStareDownHeartbeat;
      this.activeStareDownHeartbeat = null;
      this.fadeOutAndStop(active.source, active.gainNode, Math.max(80, Math.round(releaseMs)), 'staredown');
    }
    if (!this.disposed) this.setBroadcastTensionMix(0, releaseMs);
  }

  public async playSunnyTailThumpTell(seatCompass?: AnySeatCompass): Promise<void> {
    if (!this.arePartnerChimesEnabled()) return;
    await this.playLayers([{
      url: BROADCAST_MICRO_FOLEY_URLS.tail_thump, gain: 0.72, playbackRate: 0.98 + (Math.random() * 2 - 1) * 0.03,
      pan: getSeatCompassPan(seatCompass), alwaysCreatePanner: true, lowpassHz: 1350, sendToRoomTail: true,
    }]);
  }

  /**
   * Stage 8 Texas Hold'em Hole-Card Peek Elevation:
   * Initiates with silky cotton-linen `poker_hole_squeeze.mp3` once per corner peel (`p >= 0.10`),
   * layers rising-pitch curl grains synced to thumb drag `0..1`, and fires a crisp reveal snap at `0.86`!
   */
  public async updateCardSqueezeProgress(progress01: number, velocity01 = 0.5, kind: CardSqueezeAudioKind = 'poker_hole'): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const p = clamp01(progress01);
    const vel = clamp01(velocity01);
    const delta = Math.abs(p - this.lastSqueezeProgress01);
    this.lastSqueezeProgress01 = p;

    if (p < 0.06) {
      this.squeezeRevealSnapped = false;
      this.squeezeLinenTriggered = false;
      return;
    }
    if (!this.settings.ownMusicMode && p >= 0.22) {
      this.duckMixPocket(clampRange(0.76 - 0.24 * p, 0.52, 0.76), 0.85, -2.0, 0.35, 0.28);
    }

    if (p >= 0.86 && !this.squeezeRevealSnapped) {
      this.squeezeRevealSnapped = true;
      vibrateSafe(10);
      await this.playLayers([{
        url: this.pickVariantUrl('card_snap', SFX_VARIANTS.card_snap),
        gain: kind === 'poker_river' ? 0.68 : 0.56,
        playbackRate: kind === 'blackjack_double' ? 1.08 : 1.04,
        lowpassHz: 15000, sendToRoomTail: true,
      }]);
      return;
    }

    if ((kind === 'poker_hole' || kind === 'poker_river' || kind === 'blackjack_double') && p >= 0.10 && !this.squeezeLinenTriggered) {
      this.squeezeLinenTriggered = true;
      this.lastSqueezeTickAtMs = nowPerfMs();
      await this.playLayers([{
        url: SFX_VARIANTS.poker_hole_squeeze[0],
        gain: 0.58,
        playbackRate: clampRange(0.94 + vel * 0.14, 0.92, 1.10),
        pan: (p - 0.5) * 0.12, alwaysCreatePanner: true, highpassHz: 260, sendToRoomTail: true,
      }]);
      return;
    }

    const nowMs = nowPerfMs();
    if (delta < 0.025 || nowMs - this.lastSqueezeTickAtMs < 46) return;
    this.lastSqueezeTickAtMs = nowMs;
    await this.playLayers([{
      url: HAND_SCRUB_TICK_URLS[this.squeezeTickCounter++ % HAND_SCRUB_TICK_URLS.length],
      gain: clampRange(0.28 + 0.42 * p + 0.14 * vel, 0.26, 0.84),
      playbackRate: clampRange(0.86 + 0.32 * p + (Math.random() * 2 - 1) * 0.015, 0.82, 1.24),
      pan: (p - 0.5) * 0.16, alwaysCreatePanner: true, highpassHz: 420, lowpassHz: 11500 + 3500 * p, sendToRoomTail: true,
    }]);
  }

  public endCardSqueeze(): void {
    const releasedAt = this.lastSqueezeProgress01;
    this.lastSqueezeProgress01 = 0;
    this.squeezeRevealSnapped = false;
    this.squeezeLinenTriggered = false;
    this.squeezeSettleTimer = this.clearTimer(this.squeezeSettleTimer);
    if (releasedAt >= 0.18 && releasedAt < 0.78 && !this.disposed && this.settings.sfxVolume > 0.001) {
      this.squeezeSettleTimer = this.scheduleTrackedTimeout(() => {
        this.squeezeSettleTimer = null;
        if (!this.disposed && this.settings.sfxVolume > 0.001) void this.play('felt_tap', { gain: 0.44 });
      }, 160);
    }
  }

  public async playBetScrubTick(fraction01: number, isAllInLock = false, seatCompass?: AnySeatCompass, isNotchSnap = false): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const f = clamp01(fraction01);
    const hitAllIn = isAllInLock || f >= 0.88;
    let didUnlatch = false;
    if (!hitAllIn && f < 0.82) { didUnlatch = this.betScrubAllInLocked; this.betScrubAllInLocked = false; }

    if (hitAllIn) {
      if (this.betScrubAllInLocked) return;
      this.betScrubAllInLocked = true;
      vibrateSafe([10, 20, 14]);
      await this.playLayers([{ url: GRAND_SLAM_CASINO_SFX_URLS.chipAllInDetent, gain: 0.94, pan: getSeatCompassPan(seatCompass), alwaysCreatePanner: Boolean(seatCompass), sendToRoomTail: true }]);
      return;
    }
    if (didUnlatch) {
      this.lastBetScrubAtMs = nowPerfMs();
      vibrateSafe(6);
      await this.playLayers([{
        url: GRAND_SLAM_CASINO_SFX_URLS.chipDragTicks[2], gain: 0.72, playbackRate: 0.78,
        pan: getSeatCompassPan(seatCompass) || (f - 0.5) * 0.14, alwaysCreatePanner: true, lowpassHz: 12000, maxDurationSec: 0.075, sendToRoomTail: true,
      }]);
      return;
    }

    const nowMs = nowPerfMs();
    if (!isNotchSnap && nowMs - this.lastBetScrubAtMs < 36) return;
    this.lastBetScrubAtMs = nowMs;
    const nearNotch = isNotchSnap || [0.25, 0.333, 0.5, 0.667, 0.75].some((n) => Math.abs(f - n) < 0.025);
    vibrateSafe(nearNotch ? 8 : 4);

    const pan = getSeatCompassPan(seatCompass) || (f - 0.5) * 0.14;
    await this.playLayers([
      {
        url: GRAND_SLAM_CASINO_SFX_URLS.chipDragTicks[this.betScrubTickCounter++ % GRAND_SLAM_CASINO_SFX_URLS.chipDragTicks.length],
        gain: clampRange((nearNotch ? 0.56 : 0.42) + 0.16 * f, 0.38, 0.68),
        playbackRate: clampRange(0.90 + 0.34 * f + (nearNotch ? 0.03 : 0) + (Math.random() * 2 - 1) * 0.012, 0.88, 1.30),
        pan, alwaysCreatePanner: true, sendToRoomTail: true,
      },
      nearNotch && {
        url: SFX_VARIANTS.brass_coin[0], delaySec: 0.004, gain: 0.18, playbackRate: clampRange(0.96 + 0.18 * f, 0.94, 1.18),
        pan, alwaysCreatePanner: true, lowpassHz: 14500, maxDurationSec: 0.055,
      },
    ]);
  }

  /**
   * Stage 8 Texas Hold'em Elevation:
   * Routes live chip transfers cleanly through tactile Bet/Raise/All-In ceramic layers
   * (`all_in` gets detent + full-stack shove + ceramic scatter settle; `stack` gets shove + edge clink),
   * PLUS layers 1–2 loose wobbling ceramic chips when `tellSloppiness01 >= 0.55`!
   */
  public async playChipBetWithTell(tier: 'single' | 'stack' | 'all_in', tellSloppiness01 = 0, seatCompass?: AnySeatCompass): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const betAction: PokerBetActionKind = tier === 'all_in' ? 'all_in' : tier === 'stack' ? 'raise' : 'call';
    await this.playPokerBetAction(betAction, seatCompass, {
      betRatioPot: tier === 'all_in' ? 2.0 : tier === 'stack' ? 0.85 : 0.25,
    });

    const slop = clamp01(tellSloppiness01);
    if (slop < 0.55) return;
    const pan = getSeatCompassPan(seatCompass);
    await this.playLayers([
      { url: GRAND_SLAM_CASINO_SFX_URLS.chipDragTicks[0], delaySec: 0.115, gain: 0.46 + 0.18 * slop, playbackRate: 1.06 + (Math.random() * 2 - 1) * 0.04, pan: clampRange(pan + 0.08, -0.65, 0.65), alwaysCreatePanner: true, sendToRoomTail: true },
      slop >= 0.72 && { url: GRAND_SLAM_CASINO_SFX_URLS.chipDragTicks[2], delaySec: 0.195, gain: 0.42 + 0.14 * slop, playbackRate: 0.96 + (Math.random() * 2 - 1) * 0.04, pan: clampRange(pan - 0.06, -0.65, 0.65), alwaysCreatePanner: true, sendToRoomTail: true },
    ]);
  }

  public async playPokerRabbitHuntReveal(): Promise<void> {
    await this.playLayers([{ url: GRAND_SLAM_CASINO_SFX_URLS.pokerRabbitHunt, gain: 0.90, pan: 0.14, alwaysCreatePanner: true, sendToRoomTail: true }]);
  }

  public async playEquitySwingTick(favoredHuman: boolean): Promise<void> {
    await this.playLayers([
      { url: GRAND_SLAM_CASINO_SFX_URLS.chipDragTicks[1], gain: 0.70, playbackRate: favoredHuman ? 1.08 : 0.94, pan: favoredHuman ? -0.06 : 0.06, alwaysCreatePanner: true },
      { url: GRAND_SLAM_CASINO_SFX_URLS.chipDragTicks[0], delaySec: 0.075, gain: 0.78, playbackRate: favoredHuman ? 1.24 : 0.84, pan: favoredHuman ? 0.08 : -0.08, alwaysCreatePanner: true },
    ]);
    if (!favoredHuman && this.isStudioCrowdEnabled()) void this.playBroadcastCrowdReaction('gasp', 0.65);
  }

  public async playBlackjackCutCardFlick(): Promise<void> {
    const nowMs = nowPerfMs();
    if (nowMs - this.lastBlackjackCutCardFlickAtMs < 400) return;
    this.lastBlackjackCutCardFlickAtMs = nowMs;
    await this.playLayers([{ url: SFX_VARIANTS.blackjack_shoe_slide[0], gain: 0.72, playbackRate: 1.15, pan: -0.18, alwaysCreatePanner: true, maxDurationSec: 0.14, sendToRoomTail: true }]);
  }

  public async playBlackjackSideBetWin(payoutMult = 5): Promise<void> {
    const lift = payoutMult >= 25 ? 1.12 : payoutMult >= 10 ? 1.06 : 1.0;
    await this.playLayers([
      { url: GRAND_SLAM_CASINO_SFX_URLS.chipAllInDetent, gain: 0.62, playbackRate: lift, pan: -0.10, alwaysCreatePanner: true, sendToRoomTail: true },
      { url: SFX_VARIANTS.brass_coin[0], delaySec: 0.055, gain: 0.46, playbackRate: lift * 1.04, pan: 0.12, alwaysCreatePanner: true, sendToRoomTail: true },
    ]);
  }

  public async playBlackjackDealerBustTableCelebrate(
    _survivors: ReadonlyArray<{ mascotId: MascotId; seatCompass?: AnySeatCompass }> = [],
    _forceCheer = false,
  ): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const nowMs = nowPerfMs();
    if (nowMs - this.lastBlackjackDealerBustAtMs < 650) return;
    this.lastBlackjackDealerBustAtMs = nowMs;
    await this.play('blackjack_dealer_bust');
  }

  public async playFlashBluffReveal(
    _reactors: number | ReadonlyArray<{ mascotId: MascotId; seatCompass?: AnySeatCompass }> = [],
  ): Promise<void> {
    await this.playLayers([
      { url: this.pickVariantUrl('card_snap', SFX_VARIANTS.card_snap), gain: 0.80, playbackRate: 1.04, pan: -0.10, alwaysCreatePanner: true, sendToRoomTail: true },
      { url: this.pickVariantUrl('card_snap', SFX_VARIANTS.card_snap), delaySec: 0.065, gain: 0.86, playbackRate: 1.11, pan: 0.10, alwaysCreatePanner: true, sendToRoomTail: true },
    ]);
  }

  public async playPokerHandUpgradeGlint(tier: 1 | 2 | 3 = 1): Promise<void> {
    const url = tier >= 3 ? WAR_ESCALATION_URLS.royalShimmer : tier === 2 ? SFX_VARIANTS.loupe_chime[0] : GRAND_SLAM_CASINO_SFX_URLS.chipDragTicks[2];
    await this.playLayers([{ url, gain: tier >= 3 ? 0.54 : tier === 2 ? 0.44 : 0.36, playbackRate: tier >= 3 ? 1.04 : tier === 2 ? 1.02 : 1.12, lowpassHz: 15000, sendToRoomTail: true }]);
  }

  public setTableHeatTier(tier: TableHeatTier): void {
    if (this.disposed) return;
    const next = clampRange(Math.trunc(tier), 0, 3) as TableHeatTier;
    if (this.tableHeatTier === next) return;
    this.tableHeatTier = next;
    if (this.settings.ownMusicMode) return;
    this.ensureContext();
    this.applyBroadcastMixTargets(0.45);
  }

  public setPotGravityMix(potBigBlinds: number, isShortStackSurvival = false): void {
    if (this.disposed) return;
    this.potGravityBb = Math.max(0, Number.isFinite(potBigBlinds) ? potBigBlinds : 0);
    this.shortStackSurvivalActive = Boolean(isShortStackSurvival);
    if (this.settings.ownMusicMode) return;
    this.ensureContext();
    this.applyBroadcastMixTargets(0.45);
  }

  private stopStareDownHeartbeatImmediate(): void {
    this.stareDownActive = false;
    this.stareDownGeneration += 1;
    this.stareDownTellTimer = this.clearTimer(this.stareDownTellTimer);
    if (!this.activeStareDownHeartbeat) return;
    const { source, gainNode } = this.activeStareDownHeartbeat;
    this.activeStareDownHeartbeat = null;
    safeStopSource(source);
    safeDisconnect(source, gainNode);
  }

  private clearAllInDropTimers(): void {
    for (const timer of this.allInDropTimers) this.clearTimer(timer);
    this.allInDropTimers.clear();
  }

  public getBroadcastMixState(): BroadcastMixState {
    return {
      tensionLevel01: this.tensionLevel01,
      silenceDropActive: this.silenceDropActive,
      tableCamActive: this.tableCamActive,
      ...this.computeBroadcastMixTargets(),
    };
  }

  public dispose(): void {
    if (this.disposed) return;
    this.cancelDealCascade();
    this.stopActiveMascotChimes();
    for (const sfx of Array.from(this.activeSfxVoices)) {
      safeStopSource(sfx.source);
      safeDisconnect(sfx.source, sfx.gainNode);
    }
    this.activeSfxVoices.clear();
    this.silenceDropTimer = this.clearTimer(this.silenceDropTimer);
    this.clutchHushTimer = this.clearTimer(this.clutchHushTimer);
    this.squeezeSettleTimer = this.clearTimer(this.squeezeSettleTimer);
    this.silenceDropActive = false;
    this.clutchHushActive = false;
    this.clutchHushIntensity01 = 0;
    this.musicDuckUntilCtxTime = 0;
    this.musicDuckFloor = 1.0;
    this.ambienceDuckUntilCtxTime = 0;
    this.ambienceDuckFloor = 1.0;
    this.vocalPocketUntilCtxTime = 0;
    this.vocalPocketDbFloor = 0;
    this.disposed = true;
    this.saveCurrentMusicBookmark();
    this.unbindUnlockListeners();
    this.unbindLifecycleListeners();
    this.stopMusicImmediate();
    this.stopAmbienceImmediate();
    this.stopTensionPulseImmediate();
    this.stopTensionHeartbeatBpmImmediate();
    this.stopStareDownHeartbeatImmediate();
    this.flushFadingSlots();
    this.clearAllInDropTimers();
    for (const timer of this.cleanupTimers) clearTimeout(timer);
    this.cleanupTimers.clear();
    this.listeners.clear();
    this.bufferCache.clear();
    this.pendingLoads.clear();
    this.trackDurationsSec.clear();
    this.lastStingerAtMs.clear();
    this.lastMicroWinAtMs.clear();
    this.lastWarStepAtMs.clear();
    this.lastSurfaceVariantIndex.clear();
    this.liveHardwareSourceNodes.clear();

    if (this.ctx) {
      const ctx = this.ctx;
      this.ctx = null;
      safeDisconnect(
        this.musicMobileHpf, this.musicVocalPocketEq, this.ambienceMobileHpf, this.sfxWarmthFilter,
        this.sfxSafetyLimiter, this.ambienceDuckGain, this.tensionBusGain, this.foleyRoomSendBus,
        this.masterLimiter, this.roomConvolver, this.roomSendGain, this.roomTailFilter,
      );
      this.musicGain = this.musicDuckGain = this.ambienceGain = this.ambienceDuckGain = null;
      this.tensionBusGain = this.sfxGain = this.foleyRoomSendBus = null;
      this.musicBroadcastGain = this.ambienceBroadcastGain = this.sfxBroadcastGain = null;
      this.musicBroadcastFilter = this.musicMobileHpf = this.musicVocalPocketEq = null;
      this.ambienceBroadcastFilter = this.ambienceMobileHpf = this.sfxWarmthFilter = this.roomTailFilter = null;
      this.sfxSafetyLimiter = this.masterLimiter = null;
      this.roomConvolver = null;
      this.roomSendGain = null;
      void ctx.close().catch(() => undefined);
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.disposed) return null;
    if (this.ctx) return this.ctx;
    const Ctor = resolveAudioContextCtor();
    if (!Ctor) return null;

    try {
      let ctx: AudioContext;
      try { ctx = new Ctor({ latencyHint: 'interactive' }); } catch { ctx = new Ctor(); }
      const now = ctx.currentTime;
      const makeGain = (val?: number): GainNode => {
        const g = ctx.createGain();
        if (val !== undefined) {
          g.gain.value = val;
          g.gain.setValueAtTime(val, now);
        }
        return g;
      };

      // Preserve exact node allocation order (gains[0..10], filters[0..5]) with ZERO dead Stage-4 voice nodes!
      const initialMix = this.computeBroadcastMixTargets();
      const maxFilterHz = Math.max(4000, Math.min(20000, Math.floor((ctx.sampleRate || 48000) * 0.48)));
      const initMusicBg = this.settings.ownMusicMode ? 1.0 : initialMix.musicTargetGain;
      const initAmbBg = this.settings.ownMusicMode ? 1.0 : initialMix.ambienceTargetGain;
      const initMusicHz = this.settings.ownMusicMode ? maxFilterHz : Math.min(maxFilterHz, initialMix.musicLowpassHz);
      const initAmbHz = this.settings.ownMusicMode ? maxFilterHz : Math.min(maxFilterHz, initialMix.ambienceLowpassHz);

      const master = makeGain(1.0);
      const music = makeGain();
      const musicDuck = makeGain(1.0);
      const ambience = makeGain();
      const sfx = makeGain();
      const musicBroadcastGain = makeGain(initMusicBg);
      const ambienceBroadcastGain = makeGain(initAmbBg);
      const sfxBroadcastGain = makeGain(initialMix.sfxTargetGain);
      const musicBroadcastFilter = initBiquad(ctx, 'lowpass', initMusicHz, now);
      const ambienceBroadcastFilter = initBiquad(ctx, 'lowpass', initAmbHz, now);
      const ambienceDuck = makeGain(1.0);
      const tensionBus = makeGain(0);
      const foleyRoomSendBus = makeGain(1.0);
      const musicMobileHpf = initBiquad(ctx, 'highpass', 48, now);
      const musicVocalPocketEq = initBiquad(ctx, 'peaking', 2200, now, 1.05, 0);
      const ambienceMobileHpf = initBiquad(ctx, 'highpass', 48, now);
      const sfxWarmthFilter = initBiquad(ctx, 'highshelf', 9500, now, 0.707, -1.2);

      const chainNodes = (nodes: Array<AudioNode | null>) => {
        let prev: AudioNode | null = null;
        for (const n of nodes) {
          if (!n) continue;
          if (prev) prev.connect(n);
          prev = n;
        }
      };

      chainNodes([music, musicDuck, musicMobileHpf, musicVocalPocketEq, musicBroadcastFilter, musicBroadcastGain, master]);
      tensionBus.connect(master);
      chainNodes([ambience, ambienceDuck, ambienceMobileHpf, ambienceBroadcastFilter, ambienceBroadcastGain, master]);

      const sfxSafetyLimiter = initCompressor(ctx, -12.0, 14.0, 8.0, 0.0015, 0.085);
      chainNodes([sfx, sfxWarmthFilter, sfxSafetyLimiter, sfxBroadcastGain, master]);

      const masterLimiter = initCompressor(ctx, -1.8, 5.0, 12.0, 0.002, 0.075);
      chainNodes([master, masterLimiter, ctx.destination]);

      let roomConvolver: ConvolverNode | null = null;
      let roomSendGain: GainNode | null = null;
      let roomTailFilter: BiquadFilterNode | null = null;
      if (typeof ctx.createConvolver === 'function' && typeof ctx.createBuffer === 'function') {
        try {
          roomConvolver = ctx.createConvolver();
          roomSendGain = ctx.createGain();
          roomTailFilter = typeof ctx.createBiquadFilter === 'function' ? ctx.createBiquadFilter() : null;
          const profile = VENUE_ROOM_TAIL_PROFILE[this.worldId] ?? VENUE_ROOM_TAIL_PROFILE.park_bench;
          roomConvolver.buffer = this.buildRoomTailImpulse(ctx, profile.decaySec);
          roomSendGain.gain.value = profile.wetGain;
          if (roomTailFilter) {
            roomTailFilter.type = 'lowpass';
            roomTailFilter.frequency.value = profile.brightnessHz;
          }
          chainNodes([foleyRoomSendBus, roomSendGain, roomTailFilter, roomConvolver]);
          roomConvolver.connect(sfxSafetyLimiter ?? sfxBroadcastGain);
        } catch {
          roomConvolver = roomSendGain = roomTailFilter = null;
        }
      }

      this.ctx = ctx;
      this.musicGain = music;
      this.musicDuckGain = musicDuck;
      this.ambienceGain = ambience;
      this.ambienceDuckGain = ambienceDuck;
      this.tensionBusGain = tensionBus;
      this.sfxGain = sfx;
      this.foleyRoomSendBus = foleyRoomSendBus;
      this.musicBroadcastFilter = musicBroadcastFilter;
      this.musicBroadcastGain = musicBroadcastGain;
      this.musicMobileHpf = musicMobileHpf;
      this.musicVocalPocketEq = musicVocalPocketEq;
      this.ambienceBroadcastFilter = ambienceBroadcastFilter;
      this.ambienceBroadcastGain = ambienceBroadcastGain;
      this.ambienceMobileHpf = ambienceMobileHpf;
      this.sfxWarmthFilter = sfxWarmthFilter;
      this.sfxSafetyLimiter = sfxSafetyLimiter;
      this.sfxBroadcastGain = sfxBroadcastGain;
      this.masterLimiter = masterLimiter;
      this.roomConvolver = roomConvolver;
      this.roomSendGain = roomSendGain;
      this.roomTailFilter = roomTailFilter;
      this.unlocked = ctx.state === 'running';
      if (typeof ctx.addEventListener === 'function') ctx.addEventListener('statechange', this.handleAudioContextStateChange);
      this.syncBusGains(true);
      return ctx;
    } catch {
      return null;
    }
  }

  private async ensureRunningSfxContext(): Promise<AudioContext | null> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return null;
    const wasUnlocked = this.unlocked;
    const ctx = this.ensureContext();
    if (!ctx) return null;
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
        this.unlocked = (ctx as AudioContext).state === 'running';
      } catch {
        return null;
      }
    }
    if (this.disposed || this.ctx !== ctx || (ctx as AudioContext).state !== 'running' || !this.sfxGain || this.settings.sfxVolume <= 0.001) return null;
    if (!wasUnlocked && this.unlocked) {
      this.unbindUnlockListeners();
      this.syncBusGains(true);
      if (this.hasNonNeutralBroadcastMix()) this.applyBroadcastMixTargets(0.05);
      if (!this.settings.ownMusicMode) {
        if (!this.activeMusic && !this.musicPaused) void this.startMusicTrack(this.settings.currentTrackIndex, 220);
        if (!this.activeAmbience) void this.startWorldAmbience(this.worldId, 450);
      }
      this.notify();
    }
    return ctx;
  }

  private resolveActiveSurface(explicitSurface?: SurfaceFoleyMaterial): SurfaceAudioTag {
    const worldSurface = getWorldDef(this.worldId).audioSurfaceTag;
    return explicitSurface ? resolveSurfaceAudioTag(explicitSurface, worldSurface) : worldSurface;
  }

  private pickFromPool(cache: Map<string, number>, key: string, variants: readonly string[], fallback: string): string {
    if (variants.length === 0) return fallback;
    if (isBrowserOffline()) {
      const precached = variants.find((u) => this.bufferCache.has(u) || OFFLINE_PRECACHED_SFX_URLS.has(u));
      return precached ?? this.resolveOfflineSafeUrl(variants[0]);
    }
    if (variants.length === 1) return variants[0];
    const lastIdx = cache.get(key) ?? -1;
    let nextIdx = Math.floor(Math.random() * variants.length);
    if (nextIdx === lastIdx) nextIdx = (nextIdx + 1) % variants.length;
    cache.set(key, nextIdx);
    return variants[nextIdx];
  }

  private pickSurfaceVariantUrl(bankKey: string, variants: readonly string[]): string {
    return this.pickFromPool(this.lastSurfaceVariantIndex, bankKey, variants, './audio/sfx/card_slide_01.wav');
  }

  private pickVariantUrl(eventId: ExtendedAudioEventId, variants: readonly string[]): string {
    return this.pickFromPool(this.lastVariantIndex, eventId, variants, './audio/sfx/ui_click.wav');
  }

  private resetMixDuckParamsImmediate(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    try {
      if (this.musicDuckGain) { this.musicDuckGain.gain.cancelScheduledValues(now); this.musicDuckGain.gain.setValueAtTime(1.0, now); }
      if (this.ambienceDuckGain) { this.ambienceDuckGain.gain.cancelScheduledValues(now); this.ambienceDuckGain.gain.setValueAtTime(1.0, now); }
      if (this.musicVocalPocketEq?.gain && typeof this.musicVocalPocketEq.gain.setValueAtTime === 'function') {
        this.musicVocalPocketEq.gain.cancelScheduledValues(now);
        this.musicVocalPocketEq.gain.setValueAtTime(0, now);
      }
    } catch { /* Ignore mock limitations */ }
  }

  private duckMixPocket(musicRatio: number, ambienceRatio: number, vocalPocketDb: number, holdSec: number, releaseSec: number): void {
    if (this.disposed || this.settings.ownMusicMode || !this.ctx || !this.musicDuckGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const safeHold = Math.max(0.05, holdSec);
    const safeRel = Math.max(0.08, releaseSec);

    const scheduleParamDuck = (param: AudioParam | undefined, targetVal: number, neutralVal: number, clampMin: number, clampMax: number, holdUntil: number, attackSec: number) => {
      if (!param) return;
      const g = param as AudioParam & { cancelAndHoldAtTime?: (t: number) => AudioParam };
      try {
        if (typeof g.cancelScheduledValues === 'function' && typeof g.setValueAtTime === 'function' && typeof g.linearRampToValueAtTime === 'function') {
          const held = clampRange(g.value, clampMin, clampMax);
          if (typeof g.cancelAndHoldAtTime === 'function') g.cancelAndHoldAtTime(now);
          else { g.cancelScheduledValues(now); g.setValueAtTime(held, now); }
          g.linearRampToValueAtTime(targetVal, now + attackSec);
          g.setValueAtTime(targetVal, holdUntil);
          g.linearRampToValueAtTime(neutralVal, holdUntil + safeRel);
        }
      } catch { /* Ignore partial mocks */ }
    };

    const reqUntil = now + safeHold;
    const safeMusic = clampRange(musicRatio, 0.18, 1.0);
    this.musicDuckFloor = now < this.musicDuckUntilCtxTime ? Math.min(safeMusic, this.musicDuckFloor) : safeMusic;
    this.musicDuckUntilCtxTime = now < this.musicDuckUntilCtxTime ? Math.max(this.musicDuckUntilCtxTime, reqUntil) : reqUntil;
    scheduleParamDuck(this.musicDuckGain.gain, this.musicDuckFloor, 1.0, 0.18, 1.0, this.musicDuckUntilCtxTime, 0.022);

    if (ambienceRatio < 0.999 && this.ambienceDuckGain) {
      const safeAmb = clampRange(ambienceRatio, 0.35, 1.0);
      this.ambienceDuckFloor = now < this.ambienceDuckUntilCtxTime ? Math.min(safeAmb, this.ambienceDuckFloor) : safeAmb;
      this.ambienceDuckUntilCtxTime = now < this.ambienceDuckUntilCtxTime ? Math.max(this.ambienceDuckUntilCtxTime, reqUntil) : reqUntil;
      scheduleParamDuck(this.ambienceDuckGain.gain, this.ambienceDuckFloor, 1.0, 0.35, 1.0, this.ambienceDuckUntilCtxTime, 0.028);
    }
    if (vocalPocketDb < -0.1 && this.musicVocalPocketEq?.gain) {
      const safeDb = clampRange(vocalPocketDb, -8.0, 0);
      this.vocalPocketDbFloor = now < this.vocalPocketUntilCtxTime ? Math.min(safeDb, this.vocalPocketDbFloor) : safeDb;
      this.vocalPocketUntilCtxTime = now < this.vocalPocketUntilCtxTime ? Math.max(this.vocalPocketUntilCtxTime, reqUntil) : reqUntil;
      scheduleParamDuck(this.musicVocalPocketEq.gain, this.vocalPocketDbFloor, 0, -8.0, 0, this.vocalPocketUntilCtxTime, 0.025);
    }
  }

  private duckMusicPocket(duckRatio: number, holdSec: number, releaseSec: number): void {
    this.duckMixPocket(duckRatio, 1.0, 0, holdSec, releaseSec);
  }

  private scheduleLayeredBuffer(ctx: AudioContext, baseTime: number, spec: ScheduledLayerSpec): void {
    if (this.disposed || !this.sfxGain) return;
    const isRoutine = Boolean(spec.trackCascade || (spec.maxDurationSec !== undefined && spec.maxDurationSec <= 0.18));
    if (!this.canSpawnTransientHardwareNode(isRoutine ? 'normal' : 'hero')) return;

    const startTime = Math.max(ctx.currentTime, baseTime + Math.max(0, spec.delaySec ?? 0));
    const source = ctx.createBufferSource();
    this.trackHardwareSourceNode(source);
    source.buffer = spec.buffer;
    source.playbackRate.value = clampRange(spec.playbackRate ?? 1.0, 0.35, 2.5);

    const intermediateNodes: AudioNode[] = [];
    let tail: AudioNode = source;
    const attach = (node: AudioNode | null) => { if (node) { tail.connect(node); tail = node; intermediateNodes.push(node); } };

    if (spec.highpassHz && spec.highpassHz > 20) attach(initBiquad(ctx, 'highpass', spec.highpassHz, startTime));
    if (spec.lowpassHz && spec.lowpassHz < 20000) attach(initBiquad(ctx, 'lowpass', spec.lowpassHz, startTime));
    if (spec.presenceBoostDb && Math.abs(spec.presenceBoostDb) > 0.1) {
      attach(initBiquad(ctx, 'peaking', 2400, startTime, 1.0, clampRange(spec.presenceBoostDb, -6, 6)));
    }

    const panVal = clampRange(spec.pan ?? 0, -1, 1);
    const hasPanSweep = spec.panEnd !== undefined && Math.abs(clampRange(spec.panEnd, -1, 1) - panVal) > 0.001;
    if ((spec.alwaysCreatePanner || Math.abs(panVal) > 0.001 || hasPanSweep) && typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      if (typeof panner.pan.setValueAtTime === 'function') panner.pan.setValueAtTime(panVal, startTime);
      else panner.pan.value = panVal;
      if (hasPanSweep && typeof panner.pan.linearRampToValueAtTime === 'function') {
        const rampDur = clampRange(spec.panRampSec ?? 0.22, 0.05, 1.2);
        panner.pan.linearRampToValueAtTime(clampRange(spec.panEnd!, -1, 1), startTime + rampDur);
      }
      attach(panner);
    }

    const voiceGain = ctx.createGain();
    const gainVal = clampRange(spec.gain ?? 1.0, 0, 1.5);
    voiceGain.gain.value = gainVal;
    if (typeof voiceGain.gain.setValueAtTime === 'function') voiceGain.gain.setValueAtTime(gainVal, startTime);
    if (spec.maxDurationSec && spec.maxDurationSec >= 0.012 && typeof voiceGain.gain.setValueAtTime === 'function' && typeof voiceGain.gain.linearRampToValueAtTime === 'function') {
      const fadeDur = Math.min(0.018, Math.max(0.004, spec.maxDurationSec * 0.35));
      voiceGain.gain.setValueAtTime(gainVal, startTime + Math.max(0.004, spec.maxDurationSec - fadeDur));
      voiceGain.gain.linearRampToValueAtTime(0.0001, startTime + spec.maxDurationSec);
      voiceGain.gain.setValueAtTime(0, startTime + spec.maxDurationSec + 0.002);
    }

    tail.connect(voiceGain);
    voiceGain.connect(spec.routeToTensionBus && this.tensionBusGain ? this.tensionBusGain : this.sfxGain);
    if (spec.sendToRoomTail && this.foleyRoomSendBus && !spec.routeToTensionBus) voiceGain.connect(this.foleyRoomSendBus);

    const cascadeHandle = spec.trackCascade ? { source, gainNode: voiceGain, startTime, initialGain: gainVal } : null;
    if (cascadeHandle) this.activeDealCascadeVoices.add(cascadeHandle);
    let mascotChimeHandle: { source: AudioBufferSourceNode; voiceGain?: GainNode } | null = null;
    if (spec.trackMascotChime) {
      this.stopActiveMascotChimes();
      mascotChimeHandle = { source, voiceGain };
      this.activeMascotChimeVoices.add(mascotChimeHandle);
    }
    const sfxHandle = !spec.trackCascade && !spec.trackMascotChime
      ? this.registerAndEnforceSfxPolyphony(ctx, 'layered:sfx', source, voiceGain, startTime)
      : null;

    source.onended = () => {
      if (sfxHandle) this.activeSfxVoices.delete(sfxHandle);
      if (cascadeHandle) this.activeDealCascadeVoices.delete(cascadeHandle);
      if (mascotChimeHandle) this.activeMascotChimeVoices.delete(mascotChimeHandle);
      safeDisconnect(source, ...intermediateNodes, voiceGain);
    };

    if (spec.maxDurationSec && spec.maxDurationSec > 0) {
      if (typeof source.stop === 'function') {
        source.start(startTime);
        source.stop(startTime + spec.maxDurationSec + 0.004);
      } else {
        source.start(startTime, 0, (spec.maxDurationSec + 0.004) * source.playbackRate.value);
      }
    } else {
      source.start(startTime);
    }
  }

  private syncBusGains(immediate: boolean): void {
    if (!this.ctx || !this.musicGain || !this.ambienceGain || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const muteMul = this.masterMuted ? 0 : 1;
    const targetMusic = (this.settings.ownMusicMode || this.musicPaused ? 0 : perceptualFaderGain(this.settings.musicVolume)) * muteMul;
    const targetAmbience = (this.settings.ownMusicMode ? 0 : perceptualFaderGain(this.settings.ambienceVolume) * AMBIENCE_BUS_CALIBRATION) * muteMul;
    const targetSfx = perceptualFaderGain(this.settings.sfxVolume) * SFX_BUS_CALIBRATION * muteMul;
    const targetTensionBus = this.silenceDropActive ? targetMusic * 0.015 : targetMusic;

    const apply = (node: GainNode | null, val: number, tau: number) => {
      if (!node) return;
      if (immediate) {
        node.gain.cancelScheduledValues(now);
        node.gain.setValueAtTime(val, now);
      } else {
        node.gain.setTargetAtTime(val, now, tau);
      }
    };
    apply(this.musicGain, targetMusic, 0.04);
    apply(this.ambienceGain, targetAmbience, 0.04);
    apply(this.sfxGain, targetSfx, 0.02);
    apply(this.tensionBusGain, targetTensionBus, 0.04);
    apply(this.foleyRoomSendBus, targetSfx, 0.02);

    if (targetMusic <= 0.001 && this.activeTensionPulse) this.stopTensionPulseImmediate();
  }

  private resolveOfflineSafeUrl(url: string): string {
    if (!isBrowserOffline() || this.bufferCache.has(url) || OFFLINE_PRECACHED_SFX_URLS.has(url)) return url;
    if (url.includes('/ambience/')) return './audio/ambience/park_bench.mp3';
    if (url.includes('/music/')) return './audio/music/track_01.mp3';
    if (url.includes('card_slide')) return './audio/sfx/card_slide_01.wav';
    if (url.includes('slide')) return './audio/sfx/cedar_card_slide_01.wav';
    if (url.includes('card_snap') || url.includes('riffle')) return './audio/sfx/card_snap_01.wav';
    if (url.includes('slap') || url.includes('felt_tap')) return './audio/sfx/cedar_card_slap_01.wav';
    if (url.includes('thump')) return './audio/sfx/cedar_book_thump.wav';
    if (url.includes('mascot_') || url.includes('coin') || url.includes('clink') || url.includes('hook_') || url.includes('chime') || url.includes('ceremony')) {
      return './audio/sfx/stolen_royal_chime.mp3';
    }
    return './audio/sfx/ui_click.wav';
  }

  private resolveEventVariants(eventId: ExtendedAudioEventId): readonly string[] | undefined {
    if (eventId === 'cap_fanfare') return [STAGE13_ULTRA_SFX_URLS.bossCrownFanfare];
    if (Object.prototype.hasOwnProperty.call(SFX_VARIANTS, eventId)) return SFX_VARIANTS[eventId as AudioEventId];
    if (eventId === 'mascot_peacock') return [MASCOT_CHIME_URLS.peacock];
    if (eventId === 'mascot_chameleon') return [MASCOT_CHIME_URLS.chameleon];
    if (Object.prototype.hasOwnProperty.call(BROADCAST_MICRO_FOLEY_URLS, eventId)) return [BROADCAST_MICRO_FOLEY_URLS[eventId as BroadcastMicroFoleyId]];
    return undefined;
  }

  private async playTableCamWhoosh(engaging: boolean): Promise<void> {
    await this.playLayers([{
      url: BROADCAST_MICRO_FOLEY_URLS.table_cam_whoosh,
      gain: engaging ? 0.46 : 0.30, playbackRate: engaging ? 1.02 : 0.90, lowpassHz: engaging ? 14500 : 11500,
    }]);
  }

  private computeBroadcastMixTargets(): {
    musicTargetGain: number;
    musicLowpassHz: number;
    ambienceTargetGain: number;
    ambienceLowpassHz: number;
    sfxTargetGain: number;
  } {
    const isCasual = this.isCasualParlorGame();
    const t = isCasual ? 0 : this.tensionLevel01;
    const tensionMusicGain = isCasual ? 1.0 : t >= 0.6 ? 0.86 - 0.08 * ((t - 0.6) / 0.4) : 1.0 - 0.14 * (t / 0.6);
    const musicLowpassHz = isCasual ? 20000 : t >= 0.6 ? 11500 - 3000 * ((t - 0.6) / 0.4) : 20000 - 8500 * Math.pow(t / 0.6, 1.25);
    const tensionAmbBoost = isCasual ? 1.0 : t >= 0.6 ? 1.04 + 0.10 * ((t - 0.6) / 0.4) : 1.0 + 0.04 * (t / 0.6);
    const potGravityFrac = !isCasual && this.potGravityBb >= 15 ? clampRange((this.potGravityBb - 15) / 25, 0, 1) : 0;
    const potGravityMusicMul = isCasual ? 1.0 : 1.0 - 0.12 * potGravityFrac - (this.shortStackSurvivalActive ? 0.08 : 0);
    const potGravityLpCap = !isCasual && (potGravityFrac > 0.01 || this.shortStackSurvivalActive)
      ? Math.round(16500 - 7000 * Math.max(potGravityFrac, this.shortStackSurvivalActive ? 0.55 : 0))
      : 20000;

    const perspectiveMusicMul = this.cameraPerspective === 'iso_0deg' ? 0.96 : this.cameraPerspective === 'split_multi' ? 0.94 : 1.0;
    const perspectiveAmbMul = this.cameraPerspective === 'iso_0deg' ? 0.88 : this.cameraPerspective === 'wide_establish' ? 1.08 : 1.0;
    const perspectiveSfxMul = this.cameraPerspective === 'overhead_felt' ? 1.02 : 1.0;
    const clutch = this.settings.ownMusicMode ? 0 : this.clutchModeLevel01;
    const clutchMusicMul = clutch > 0.02 ? 1.0 - 0.369 * clutch : 1.0;
    const clutchLpCap = clutch > 0.02 ? Math.round(20000 - (20000 - 2400) * Math.pow(clutch, 0.85)) : 20000;
    const hushActive = !this.settings.ownMusicMode && this.clutchHushActive && this.clutchHushIntensity01 > 0.01;
    const hushLinear = hushActive ? Math.pow(10, (-5.5 * clampRange(this.clutchHushIntensity01, 0.35, 1.0)) / 20) : 1.0;
    const hushMusicLpCap = hushActive ? Math.round(20000 - (20000 - 3800) * clamp01(this.clutchHushIntensity01)) : 20000;
    const hushAmbLpCap = hushActive ? Math.round(20000 - (20000 - 5400) * clamp01(this.clutchHushIntensity01)) : 20000;

    const musicTargetGain = this.settings.ownMusicMode ? 0 : this.silenceDropActive ? 0.02
      : clampRange(tensionMusicGain * potGravityMusicMul * perspectiveMusicMul * clutchMusicMul * hushLinear, hushActive ? 0.42 : 0.54, 1.0);
    const ambienceTargetGain = this.settings.ownMusicMode ? 0 : this.silenceDropActive ? 0.03
      : clampRange(tensionAmbBoost * (this.tableCamActive ? TABLE_CAM_AMBIENCE_BOOST : 1.0) * this.atmosphereAmbienceGainMul * (1.0 + this.tableHeatTier * 0.045) * perspectiveAmbMul * hushLinear, 0.32, 1.75);
    const ambienceLowpassHz = Math.min(
      hushAmbLpCap,
      this.tableCamActive
        ? Math.max(this.atmosphereAmbienceCutoffHz, 16000)
        : Math.min(20000, this.atmosphereAmbienceCutoffHz + this.tableHeatTier * 450),
    );

    return {
      musicTargetGain,
      musicLowpassHz: Math.round(clampRange(Math.min(musicLowpassHz, potGravityLpCap, clutchLpCap, hushMusicLpCap), clutch > 0.02 ? 2400 : hushActive ? 3800 : 8500, 20000)),
      ambienceTargetGain,
      ambienceLowpassHz: Math.round(clampRange(ambienceLowpassHz, 3200, 20000)),
      sfxTargetGain: clampRange((this.tableCamActive ? TABLE_CAM_SFX_GAIN : 1.0) * perspectiveSfxMul, 0.5, 1.18),
    };
  }

  private hasNonNeutralBroadcastMix(): boolean {
    return (
      this.tensionLevel01 > 0.001 || this.clutchModeLevel01 > 0.001 || this.clutchHushActive ||
      this.tableCamActive || this.cameraPerspective !== 'overhead_felt' ||
      this.silenceDropActive || this.tableHeatTier > 0 || this.potGravityBb >= 15 ||
      this.shortStackSurvivalActive || Math.abs(this.atmosphereAmbienceGainMul - 1.0) > 0.001 ||
      this.atmosphereAmbienceCutoffHz < 19999
    );
  }

  private rampParam(param: AudioParam | undefined, target: number, rampSec: number, isFrequency = false): void {
    if (!param || !this.ctx) return;
    const now = this.ctx.currentTime;
    const safeRamp = Math.max(0.015, rampSec);
    const safeTarget = isFrequency ? Math.min(target, Math.max(4000, Math.floor((this.ctx.sampleRate || 48000) * 0.48))) : target;
    const extParam = param as AudioParam & { cancelAndHoldAtTime?: (t: number) => AudioParam };
    try {
      if (typeof extParam.cancelScheduledValues === 'function' && typeof extParam.setValueAtTime === 'function' && typeof extParam.linearRampToValueAtTime === 'function') {
        const current = Number.isFinite(extParam.value) ? extParam.value : safeTarget;
        if (typeof extParam.cancelAndHoldAtTime === 'function') extParam.cancelAndHoldAtTime(now);
        else { extParam.cancelScheduledValues(now); extParam.setValueAtTime(current, now); }
        if (isFrequency && current > 0 && safeTarget > 0 && typeof extParam.exponentialRampToValueAtTime === 'function') {
          extParam.exponentialRampToValueAtTime(safeTarget, now + safeRamp);
        } else {
          extParam.linearRampToValueAtTime(safeTarget, now + safeRamp);
        }
      } else {
        param.value = safeTarget;
      }
    } catch {
      param.value = safeTarget;
    }
  }

  private applyBroadcastMixTargets(rampSec: number): void {
    if (this.disposed || !this.ctx) return;
    const targets = this.computeBroadcastMixTargets();
    this.rampParam(this.sfxBroadcastGain?.gain, targets.sfxTargetGain, rampSec, false);
    if (this.settings.ownMusicMode) return;

    const bgGainRampSec = this.silenceDropActive ? Math.min(rampSec, 0.024) : rampSec;
    this.rampParam(this.musicBroadcastGain?.gain, targets.musicTargetGain, bgGainRampSec, false);
    this.rampParam(this.musicBroadcastFilter?.frequency, targets.musicLowpassHz, rampSec, true);
    this.rampParam(this.ambienceBroadcastGain?.gain, targets.ambienceTargetGain, bgGainRampSec, false);
    this.rampParam(this.ambienceBroadcastFilter?.frequency, targets.ambienceLowpassHz, rampSec, true);
    if (this.tensionBusGain) {
      const baseMusic = (this.settings.ownMusicMode || this.musicPaused ? 0 : this.settings.musicVolume) * (this.masterMuted ? 0 : 1);
      this.rampParam(this.tensionBusGain.gain, this.silenceDropActive ? baseMusic * 0.015 : baseMusic, bgGainRampSec, false);
    }
    if (this.musicVocalPocketEq?.gain && this.ctx.currentTime >= this.vocalPocketUntilCtxTime) {
      const heatBloomDb = !this.silenceDropActive && (this.tableHeatTier >= 2 || this.tensionLevel01 >= 0.65) ? 1.2 : 0;
      this.rampParam(this.musicVocalPocketEq.gain, heatBloomDb, Math.max(0.18, rampSec), false);
    }
  }

  private pickVictoryCeremonyUrl(_isMatch: boolean): string {
    const pool = SFX_VARIANTS.win_ceremony;
    const pick = pool[this.victoryCeremonyCursor % pool.length] ?? pool[0];
    this.victoryCeremonyCursor = (this.victoryCeremonyCursor + 1) % pool.length;
    return pick;
  }

  private async loadBuffer(rawUrl: string): Promise<AudioBuffer | null> {
    if (this.disposed || !rawUrl) return null;
    const url = this.resolveOfflineSafeUrl(rawUrl);
    const cached = this.bufferCache.get(url);
    if (cached) {
      this.bufferCache.delete(url);
      this.bufferCache.set(url, cached);
      return cached;
    }
    const existing = this.pendingLoads.get(url);
    if (existing) return existing;
    const ctx = this.ensureContext();
    if (!ctx || typeof fetch !== 'function') return null;

    const loadPromise = (async (): Promise<AudioBuffer | null> => {
      try {
        const res = await fetch(url);
        if (!res.ok) return null;
        const raw = await res.arrayBuffer();
        if (this.disposed || !this.ctx) return null;
        const decoded = await this.ctx.decodeAudioData(raw);
        if (!this.disposed) {
          this.bufferCache.delete(url);
          this.bufferCache.set(url, decoded);
          this.enforceBufferCacheBudget(url);
        }
        return decoded;
      } catch {
        return null;
      } finally {
        this.pendingLoads.delete(url);
      }
    })();
    this.pendingLoads.set(url, loadPromise);
    return loadPromise;
  }

  private async loadCompressedOrWavBuffer(rawUrl: string): Promise<{ buffer: AudioBuffer; key: string } | null> {
    if (isBrowserOffline()) {
      const safeMp3 = rawUrl.includes('/music/') ? './audio/music/track_01.mp3' : './audio/ambience/park_bench.mp3';
      const offlineBuf = await this.loadBuffer(safeMp3);
      return offlineBuf ? { buffer: offlineBuf, key: safeMp3 } : null;
    }
    const mp3Url = rawUrl.replace(/\.wav$/i, '.mp3');
    const mp3Buf = await this.loadBuffer(mp3Url);
    if (mp3Buf) return { buffer: mp3Buf, key: mp3Url };
    const wavUrl = rawUrl.replace(/\.mp3$/i, '.wav');
    if (wavUrl !== mp3Url) {
      const wavBuf = await this.loadBuffer(wavUrl);
      if (wavBuf) return { buffer: wavBuf, key: wavUrl };
    }
    return null;
  }

  private saveCurrentMusicBookmark(): void {
    if (!this.activeMusic || !this.ctx) return;
    const elapsed = Math.max(0, this.ctx.currentTime - this.activeMusic.startedAtCtxTime);
    const dur = this.activeMusic.durationSec;
    this.trackOffsetsSec.set(this.activeMusic.trackIndex, dur > 0 ? (this.activeMusic.startOffsetSec + elapsed) % dur : 0);
  }

  private clearMusicTimers(): void {
    this.musicAdvanceTimer = this.clearTimer(this.musicAdvanceTimer);
    this.musicPreloadTimer = this.clearTimer(this.musicPreloadTimer);
  }

  private async fetchDecodeMusicBuffer(trackIndex: number): Promise<{ buffer: AudioBuffer; url: string } | null> {
    if (this.disposed) return null;
    const idx = normalizeTrackIndex(trackIndex);
    const track = MUSIC_TRACKS[idx];
    if (!track) return null;
    const url = isBrowserOffline() ? './audio/music/track_01.mp3' : track.url.replace(/\.wav$/i, '.mp3');

    if (this.activeMusicBuffer?.trackIndex === idx && this.activeMusicBuffer.url === url) return { buffer: this.activeMusicBuffer.buffer, url };
    if (this.preloadedMusicBuffer?.trackIndex === idx && this.preloadedMusicBuffer.url === url) return { buffer: this.preloadedMusicBuffer.buffer, url };
    if (this.musicPreloadInFlight?.trackIndex === idx) {
      const awaited = await this.musicPreloadInFlight.promise;
      return awaited ? { buffer: awaited, url } : null;
    }
    const ctx = this.ensureContext();
    if (!ctx || typeof fetch !== 'function') return null;

    const decodePromise = (async (): Promise<AudioBuffer | null> => {
      try {
        const res = await fetch(url);
        if (!res.ok) return null;
        const raw = await res.arrayBuffer();
        if (this.disposed || !this.ctx) return null;
        return await this.ctx.decodeAudioData(raw);
      } catch {
        return null;
      } finally {
        if (this.musicPreloadInFlight?.trackIndex === idx) this.musicPreloadInFlight = null;
      }
    })();
    this.musicPreloadInFlight = { trackIndex: idx, promise: decodePromise };
    const decoded = await decodePromise;
    return decoded ? { buffer: decoded, url } : null;
  }

  private scheduleActiveMusicTimers(): void {
    this.clearMusicTimers();
    if (this.disposed || this.settings.ownMusicMode || this.musicPaused || this.isBackgroundSuspended || !this.activeMusic || !this.ctx) return;

    const node = this.activeMusic;
    const idx = node.trackIndex;
    const rawDur = node.durationSec > 0 ? node.durationSec : MUSIC_TRACKS[idx]?.durationHintSec || 39;
    const loopSpan = node.loopSpanSec > 0 ? node.loopSpanSec : rawDur;
    const playedSoFarSec = node.startOffsetSec + Math.max(0, this.ctx.currentTime - node.startedAtCtxTime);
    const crossfadeLeadSec = rawDur >= 20 ? 2.4 : Math.min(1.4, rawDur * 0.2);
    const targetPlaySec = Math.max(loopSpan * 0.45, loopSpan - crossfadeLeadSec);
    const remainingSec = targetPlaySec - playedSoFarSec;
    const advanceDelayMs = Math.max(1200, Math.round((remainingSec > 0.5 ? remainingSec : Math.max(2, loopSpan - crossfadeLeadSec)) * 1000));
    const nextIdx = this.trackAutoAdvance ? this.pickNextCrossGenreTrackIndex(idx) : idx;

    if (this.trackAutoAdvance && nextIdx !== idx) {
      this.musicPreloadTimer = this.scheduleTrackedTimeout(() => {
        this.musicPreloadTimer = null;
        if (this.disposed || this.settings.ownMusicMode || this.musicPaused || this.isBackgroundSuspended || !this.trackAutoAdvance) return;
        if (this.activeMusic?.trackIndex !== idx) return;
        void this.fetchDecodeMusicBuffer(nextIdx).then((res) => {
          if (res && !this.disposed && !this.settings.ownMusicMode && this.activeMusic?.trackIndex === idx) {
            this.preloadedMusicBuffer = { trackIndex: nextIdx, url: res.url, buffer: res.buffer };
          }
        });
      }, Math.max(500, advanceDelayMs - 7000));
    }

    this.musicAdvanceTimer = this.scheduleTrackedTimeout(() => {
      this.musicAdvanceTimer = null;
      if (this.disposed || this.settings.ownMusicMode || this.musicPaused || this.isBackgroundSuspended) return;
      if (!this.activeMusic || this.activeMusic.trackIndex !== idx) return;
      const targetIdx = this.trackAutoAdvance ? this.pickNextCrossGenreTrackIndex(idx) : idx;
      this.trackOffsetsSec.set(idx, 0);
      this.trackOffsetsSec.set(targetIdx, 0);
      this.settings.currentTrackIndex = targetIdx;
      void this.startMusicTrack(targetIdx, 2400, true);
    }, advanceDelayMs);
  }

  private async startMusicTrack(trackIndex: number, fadeMs: number, forceRestart = false): Promise<void> {
    const idx = normalizeTrackIndex(trackIndex);
    const track = MUSIC_TRACKS[idx];
    if (!track || this.settings.ownMusicMode || this.musicPaused || this.disposed) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.musicGain || ctx.state !== 'running') return;

    if (!forceRestart && this.activeMusic?.trackIndex === idx) {
      this.scheduleActiveMusicTimers();
      this.notify();
      return;
    }

    const transitionId = ++this.musicTransitionId;
    this.clearMusicTimers();
    const loaded = await this.fetchDecodeMusicBuffer(idx);
    if (!loaded || this.disposed || this.settings.ownMusicMode || this.musicPaused || transitionId !== this.musicTransitionId || !this.ctx || !this.musicGain || this.ctx.state !== 'running') return;

    this.evictBuffersMatching((k) => k.includes('/music/'));
    const { buffer, url } = loaded;
    const rawDur = buffer.duration > 0 ? buffer.duration : track.durationHintSec || 39;
    this.trackDurationsSec.set(idx, rawDur);

    if (this.activeMusic) {
      if (!forceRestart) this.saveCurrentMusicBookmark();
      this.fadeOutAndStop(this.activeMusic.source, this.activeMusic.fadeGain, fadeMs, 'music');
      this.activeMusic = null;
    }
    this.activeMusicBuffer = { trackIndex: idx, url, buffer };
    if (this.preloadedMusicBuffer?.trackIndex === idx) this.preloadedMusicBuffer = null;

    const useMp3Trim = url.endsWith('.mp3') && rawDur > 2.0;
    const loopStart = useMp3Trim ? MP3_LOOP_LEAD_TRIM_SEC : 0;
    const loopEnd = useMp3Trim ? Math.max(1.0, rawDur - MP3_LOOP_TAIL_TRIM_SEC) : rawDur;
    const rawSavedOffset = forceRestart ? 0 : (this.trackOffsetsSec.get(idx) ?? 0);
    const wrappedOffset = rawDur > 0 ? rawSavedOffset % rawDur : 0;
    const safeOffset = !forceRestart && rawDur >= 10 && wrappedOffset > loopEnd - 6.5 ? 0 : wrappedOffset;
    const startOffset = useMp3Trim
      ? clampRange(safeOffset < loopStart ? loopStart : safeOffset, loopStart, Math.max(loopStart, loopEnd - 0.08))
      : clampRange(safeOffset, 0, Math.max(0, rawDur - 0.05));

    const now = this.ctx.currentTime;
    const trimDb = TRACK_PHONE_EQ_TRIM_DB[idx] ?? 0;
    const targetSlotGain = Math.pow(10, clampRange(trimDb, -1.5, 1.5) / 20);
    const fadeGain = this.ctx.createGain();
    fadeGain.gain.value = 0;
    if (typeof fadeGain.gain.setValueAtTime === 'function') {
      fadeGain.gain.setValueAtTime(0, now);
      fadeGain.gain.linearRampToValueAtTime(targetSlotGain, now + Math.max(0.02, fadeMs / 1000));
    } else {
      fadeGain.gain.value = targetSlotGain;
    }
    fadeGain.connect(this.musicGain);

    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    if (useMp3Trim) { source.loopStart = loopStart; source.loopEnd = loopEnd; }
    source.connect(fadeGain);
    this.trackHardwareSourceNode(source);
    source.start(now, startOffset);

    this.activeMusic = {
      trackIndex: idx, source, fadeGain, startedAtCtxTime: now, startOffsetSec: safeOffset,
      durationSec: rawDur, loopSpanSec: Math.max(0.1, loopEnd - loopStart),
    };
    this.scheduleActiveMusicTimers();
    this.notify();
  }

  private async startWorldAmbience(worldId: WorldId, fadeMs: number): Promise<void> {
    const url = WORLD_AMBIENCE_URLS[worldId];
    if (!url || this.settings.ownMusicMode || this.disposed) return;
    const transitionId = ++this.ambienceTransitionId;
    const loaded = await this.loadCompressedOrWavBuffer(url);
    if (!loaded || this.disposed || this.settings.ownMusicMode || transitionId !== this.ambienceTransitionId) {
      if (loaded && this.activeAmbience?.cacheKey !== loaded.key) this.bufferCache.delete(loaded.key);
      return;
    }

    this.evictBuffersMatching((k) => k.includes('/ambience/') && k !== loaded.key);
    this.enforceBufferCacheBudget(loaded.key);
    const { buffer, key } = loaded;
    const ctx = this.ctx;
    if (!ctx || !this.ambienceGain || ctx.state !== 'running') return;

    if (this.activeAmbience) {
      this.fadeOutAndStop(this.activeAmbience.source, this.activeAmbience.fadeGain, Math.min(fadeMs, 140), 'ambience');
      this.activeAmbience = null;
    }

    const now = ctx.currentTime;
    const fadeGain = ctx.createGain();
    fadeGain.gain.setValueAtTime(0, now);
    fadeGain.gain.linearRampToValueAtTime(1, now + Math.max(0.04, fadeMs / 1000));
    fadeGain.connect(this.ambienceGain);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const useMp3Trim = key.endsWith('.mp3') && buffer.duration > 2.0;
    if (useMp3Trim) {
      source.loopStart = MP3_LOOP_LEAD_TRIM_SEC;
      source.loopEnd = Math.max(1.0, buffer.duration - MP3_LOOP_TAIL_TRIM_SEC);
    }
    source.connect(fadeGain);
    this.trackHardwareSourceNode(source);
    source.start(now, useMp3Trim ? MP3_LOOP_LEAD_TRIM_SEC : 0);

    this.activeAmbience = { worldId, cacheKey: key, source, fadeGain };
    this.notify();
  }

  private flushFadingSlots(slots?: readonly string[]): void {
    const keys = slots ? Array.from(slots) : Array.from(this.activeFadingSlots.keys());
    for (const key of keys) {
      const entry = this.activeFadingSlots.get(key);
      if (!entry) continue;
      this.activeFadingSlots.delete(key);
      this.clearTimer(entry.timer);
      safeStopSource(entry.source);
      safeDisconnect(entry.source, entry.fadeGain);
      try { entry.source.buffer = null; } catch { /* Ignore */ }
    }
  }

  private fadeOutAndStop(
    source: AudioBufferSourceNode,
    fadeGain: GainNode,
    fadeMs: number,
    slot?: 'music' | 'ambience' | 'tension' | 'staredown',
  ): void {
    if (slot) this.flushFadingSlots([slot]);
    const ctx = this.ctx;
    if (!ctx) { safeStopSource(source); safeDisconnect(source, fadeGain); return; }

    const now = ctx.currentTime;
    try {
      const held = clampRange(fadeGain.gain.value, 0, 1);
      fadeGain.gain.cancelScheduledValues(now);
      fadeGain.gain.setValueAtTime(held, now);
      fadeGain.gain.linearRampToValueAtTime(0, now + Math.max(0.02, fadeMs / 1000));
    } catch { /* Ignore */ }

    const timer = this.scheduleTrackedTimeout(() => {
      if (slot && this.activeFadingSlots.get(slot)?.timer === timer) this.activeFadingSlots.delete(slot);
      safeStopSource(source);
      safeDisconnect(source, fadeGain);
      try { source.buffer = null; } catch { /* Ignore */ }
    }, fadeMs + 30);
    if (slot) this.activeFadingSlots.set(slot, { source, fadeGain, timer });
  }

  private stopActiveMascotChimes(): void {
    if (this.activeMascotChimeVoices.size === 0) return;
    const voices = Array.from(this.activeMascotChimeVoices);
    this.activeMascotChimeVoices.clear();
    for (const voice of voices) {
      for (const sfx of Array.from(this.activeSfxVoices)) if (sfx.source === voice.source) this.activeSfxVoices.delete(sfx);
      safeStopSource(voice.source);
      safeDisconnect(voice.source, voice.voiceGain);
    }
  }

  private stopMusicImmediate(): void {
    this.clearMusicTimers();
    this.flushFadingSlots(['music']);
    this.activeMusicBuffer = null;
    this.preloadedMusicBuffer = null;
    this.musicPreloadInFlight = null;
    if (!this.activeMusic) return;
    const { source, fadeGain } = this.activeMusic;
    this.activeMusic = null;
    safeStopSource(source);
    safeDisconnect(source, fadeGain);
  }

  private stopAmbienceImmediate(): void {
    this.flushFadingSlots(['ambience']);
    if (!this.activeAmbience) return;
    const { source, fadeGain } = this.activeAmbience;
    this.activeAmbience = null;
    safeStopSource(source);
    safeDisconnect(source, fadeGain);
  }

  private stopTensionPulseImmediate(): void {
    if (!this.activeTensionPulse) return;
    const { source, gainNode } = this.activeTensionPulse;
    this.activeTensionPulse = null;
    safeStopSource(source);
    safeDisconnect(source, gainNode);
  }

  private syncTensionPulseLayer(_rampSec: number): void {
    this.stopTensionPulseImmediate();
  }

  private buildRoomTailImpulse(ctx: AudioContext, decaySec: number): AudioBuffer {
    const sr = ctx.sampleRate || 44100;
    const len = Math.max(64, Math.round(clampRange(decaySec, 0.06, 0.55) * sr));
    const buf = ctx.createBuffer(2, len, sr);
    const earlyTapsMs = [4.5, 9.2, 15.8, 24.0, 35.5, 48.0];
    for (let ch = 0; ch < 2; ch += 1) {
      const data = buf.getChannelData(ch);
      for (let tIdx = 0; tIdx < earlyTapsMs.length; tIdx += 1) {
        const tapSample = Math.round(((earlyTapsMs[tIdx] + ch * 1.35) / 1000) * sr);
        if (tapSample >= 0 && tapSample < len) data[tapSample] += ((tIdx + ch) % 2 === 0 ? 1 : -1) * 0.42 * Math.pow(0.76, tIdx);
      }
      let seed = 1337 + ch * 7919;
      let lpState = 0;
      const tailStart = Math.round(0.012 * sr);
      for (let i = tailStart; i < len; i += 1) {
        seed = (seed * 16807) % 2147483647;
        lpState += 0.22 * (((seed / 2147483647) * 2 - 1) - lpState);
        data[i] += lpState * Math.pow(1 - (i - tailStart) / Math.max(1, len - tailStart), 3.2) * 0.24;
      }
    }
    return buf;
  }

  private refreshVenueRoomTail(): void {
    if (!this.ctx || !this.roomConvolver || !this.roomSendGain) return;
    const profile = VENUE_ROOM_TAIL_PROFILE[this.worldId] ?? VENUE_ROOM_TAIL_PROFILE.park_bench;
    try {
      this.roomConvolver.buffer = this.buildRoomTailImpulse(this.ctx, clampRange(profile.decaySec * 0.94, 0.14, 0.65));
      this.rampParam(this.roomSendGain.gain, clampRange(profile.wetGain, 0.04, 0.32), 0.25, false);
      if (this.roomTailFilter) this.rampParam(this.roomTailFilter.frequency, clampRange(profile.brightnessHz, 1800, 9500), 0.25, true);
    } catch { /* Ignore */ }
  }

  private readonly handleAudioContextStateChange = (): void => {
    if (this.disposed || !this.ctx) return;
    const st = this.ctx.state as string;
    if (st === 'interrupted' || st === 'suspended') { this.unlocked = false; this.bindUnlockListeners(); }
    else if (st === 'running') { this.unlocked = true; }
  };

  private readonly suspendForBackground = (): void => {
    if (this.disposed) return;
    if (!this.isBackgroundSuspended) {
      this.wasPlayingMusicBeforeHidden = Boolean((this.activeMusic || this.musicPreloadInFlight || this.unlocked) && !this.settings.ownMusicMode && !this.musicPaused && !this.masterMuted);
      this.isBackgroundSuspended = true;
    }
    this.saveCurrentMusicBookmark();
    this.clearMusicTimers();
    if (this.ctx && typeof this.ctx.suspend === 'function' && (this.ctx.state as string) === 'running') {
      void this.ctx.suspend().catch(() => undefined);
    }
  };

  private readonly resumeFromForeground = (): void => {
    if (this.disposed || (typeof document !== 'undefined' && document.hidden) || this.foregroundResumeInFlight) return;
    this.isBackgroundSuspended = false;

    const resumeMediaOnce = () => {
      if (this.disposed || (typeof document !== 'undefined' && document.hidden)) return;
      if (this.wasPlayingMusicBeforeHidden && !this.settings.ownMusicMode && !this.musicPaused && !this.masterMuted) {
        if (this.activeMusic?.source) this.scheduleActiveMusicTimers();
        else if (this.unlocked) void this.startMusicTrack(this.settings.currentTrackIndex, 240);
      }
      if (this.unlocked && !this.settings.ownMusicMode && !this.activeAmbience) {
        void this.startWorldAmbience(this.worldId, 320);
      }
    };

    if (this.ctx && ((this.ctx.state as string) === 'suspended' || (this.ctx.state as string) === 'interrupted')) {
      this.foregroundResumeInFlight = true;
      void this.ctx.resume().then(() => {
        this.unlocked = this.ctx?.state === 'running';
        if (this.unlocked) { this.syncBusGains(true); resumeMediaOnce(); }
      }).catch(() => undefined).finally(() => { this.foregroundResumeInFlight = false; });
      return;
    }
    resumeMediaOnce();
  };

  private readonly handleVisibilityChange = (): void => {
    if (this.disposed || typeof document === 'undefined') return;
    if (document.hidden) this.suspendForBackground();
    else this.resumeFromForeground();
  };
  private readonly handlePageHide = (): void => { this.suspendForBackground(); };
  private readonly handlePageShow = (): void => { this.resumeFromForeground(); };
  private readonly handleWindowBlur = (): void => { this.suspendForBackground(); };
  private readonly handleWindowFocus = (): void => { this.resumeFromForeground(); };

  private bindLifecycleListeners(): void {
    if (this.lifecycleListenersBound) return;
    this.lifecycleListenersBound = true;
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', this.handleVisibilityChange);
    if (typeof window !== 'undefined') {
      window.addEventListener('pagehide', this.handlePageHide);
      window.addEventListener('pageshow', this.handlePageShow);
      window.addEventListener('blur', this.handleWindowBlur);
      window.addEventListener('focus', this.handleWindowFocus);
    }
  }

  private unbindLifecycleListeners(): void {
    if (!this.lifecycleListenersBound) return;
    this.lifecycleListenersBound = false;
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    if (typeof window !== 'undefined') {
      window.removeEventListener('pagehide', this.handlePageHide);
      window.removeEventListener('pageshow', this.handlePageShow);
      window.removeEventListener('blur', this.handleWindowBlur);
      window.removeEventListener('focus', this.handleWindowFocus);
    }
  }

  private readonly handleFirstGesture = (): void => { void this.unlock(); };

  private bindUnlockListeners(): void {
    if (this.gestureListenersBound || typeof window === 'undefined') return;
    this.gestureListenersBound = true;
    window.addEventListener('pointerdown', this.handleFirstGesture, { passive: true });
    window.addEventListener('keydown', this.handleFirstGesture, { passive: true });
    window.addEventListener('touchstart', this.handleFirstGesture, { passive: true });
  }

  private unbindUnlockListeners(): void {
    if (!this.gestureListenersBound || typeof window === 'undefined') return;
    this.gestureListenersBound = false;
    window.removeEventListener('pointerdown', this.handleFirstGesture);
    window.removeEventListener('keydown', this.handleFirstGesture);
    window.removeEventListener('touchstart', this.handleFirstGesture);
  }

  private notify(): void {
    const snapshot = this.getSnapshot();
    for (const listener of this.listeners) {
      try { listener(snapshot); } catch { /* Isolate subscriber errors */ }
    }
  }
}

export function createAudioEngine(initialSettings?: Partial<AudioSettings>): AudioEngine {
  return new AudioEngine(initialSettings);
}
