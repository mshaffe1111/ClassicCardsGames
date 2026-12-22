import { getWorldDef } from '../core/catalog';
import type {
  AudioEventId,
  AudioSettings,
  MascotId,
  SeatCompass6Max,
  SurfaceAudioTag,
  WorldId,
} from '../core/types';
import {
  BROADCAST_MICRO_FOLEY_URLS,
  CAREER_PROGRESSION_SFX_URLS,
  CASINO_SUSPENSE_SFX_URLS,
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
  SUPERSTAR_WAVE_SFX_URLS,
  SURFACE_FOLEY_URLS,
  VENUE_DEFAULT_TRACK_INDEX,
  VENUE_SIGNATURE_PLAYLISTS,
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
export type PlayerTableEmoteId = 'tap_felt' | 'tip_hat' | 'bluff_stare' | 'chip_riffle';
export type GoFishBeatKind = 'ask' | 'hit' | 'go_fish';
export interface RivalThinkFidgetOptions {
  isCasino?: boolean;
  intensity01?: number;
}
export type PlayerChatSendTone = 'friendly' | 'tease' | 'bold' | 'neutral';
export type SeatCompass = 'south' | 'west' | 'north' | 'east';
export type SixMaxSeatCompass = 'south' | 'sw' | 'nw' | 'north' | 'ne' | 'se';
export type AnySeatCompass = SeatCompass | SixMaxSeatCompass | SeatCompass6Max;
export type CasinoSuspenseMode = 'none' | CasinoSuspenseCueId;
export type StareDownTellKind = 'nervous_bluff' | 'calm_monster' | 'neutral';
export type CardSqueezeAudioKind = 'poker_hole' | 'poker_river' | 'blackjack_double';
export type TableHeatTier = 0 | 1 | 2 | 3;
export type BroadcastTensionMode =
  | 'poker_allin'
  | 'old_maid_final'
  | 'hearts_qspade'
  | 'war_clash'
  | 'neutral';
export type BroadcastSplitScreenKind =
  | 'poker_allin'
  | 'old_maid_final'
  | 'war_clash'
  | 'gofish_ask'
  | 'camera_cut'
  | 'match_point';
export type BroadcastAudioStyle =
  | 'sports_network_live'
  | 'high_stakes_noir'
  | 'championship_split_duel'
  | 'tabletop_overhead_tactical'
  | 'game_show_primetime'
  | 'championship_wsop'
  | 'grand_slam_invitational'
  | 'studio_showtime'
  | 'late_night_cinema';
export type BroadcastDramaMomentKind =
  | 'heater_streak'
  | 'trap_sprung'
  | 'comeback_surge'
  | 'upset_alert'
  | 'match_point'
  | 'instant_replay_worthy';
export type BroadcastCrowdReactionKind = 'murmur' | 'gasp' | 'applause';
export type VoiceChatterLevel = 'full' | 'sparse' | 'off';
export type CameraAudioPerspective =
  | 'iso_0deg'
  | 'overhead_felt'
  | 'split_multi'
  | 'wide_establish';
export interface CameraPerspectiveMixOptions {
  seatOrId?: string | null;
  mascotId?: MascotId | null;
  transitionMs?: number;
  thinkingTier?: 'routine' | 'medium' | 'tank';
  preActionThinkMs?: number;
}
export type SpokenCallIntent =
  | AnimalVocalMood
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
export type HandOutcomeAudioKind =
  | 'win_hand'
  | 'loss_hand'
  | 'push_hand'
  | 'win_match'
  | 'loss_match'
  | 'win'
  | 'loss'
  | 'push'
  | 'bust'
  | 'match_win'
  | 'match_loss';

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
  | 'war_tie'
  | 'gin'
  | 'undercut'
  | 'shoot_moon'
  | 'queen_spades'
  | 'hook_win'
  | 'hand_win'
  | 'hand_loss'
  | 'hand_push'
  | 'match_win'
  | 'match_loss';

export interface MicroWinCelebrationOptions {
  seatCompass?: AnySeatCompass;
  streak?: number;
}

export interface CamaraderieReactionItem {
  mascotId: MascotId;
  mood: AnimalVocalMood;
  seatCompass?: AnySeatCompass;
  delayMs?: number;
}

export interface PullmanRailPassOptions {
  direction?: -1 | 1;
  intensity01?: number;
}

export interface AtmosphereAmbienceMood {
  rainIntensity?: number;
  hearthFlare?: number;
  causticPulse?: number;
  sunbeamWarmth?: number;
}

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

export const SEAT_COMPASS_PAN: Readonly<Record<SeatCompass, number>> = {
  south: 0,
  west: -0.32,
  north: 0,
  east: 0.32,
};

/** 6-Max Poker-ready stereo seat compass map extending canonical 4-seat values cleanly. */
export const SEAT_COMPASS_PAN_6MAX: Readonly<Record<AnySeatCompass, number>> = {
  south: 0,
  west: -0.32,
  north: 0,
  east: 0.32,
  sw: -0.44,
  nw: -0.26,
  ne: 0.26,
  se: 0.44,
  west_near: -0.44,
  west_far: -0.26,
  east_far: 0.26,
  east_near: 0.44,
};

export function getSeatCompassPan(seatCompass?: AnySeatCompass): number {
  if (!seatCompass) return 0;
  return SEAT_COMPASS_PAN_6MAX[seatCompass] ?? 0;
}

export interface PlaySfxOptions {
  gain?: number;
  pitchJitter?: number;
  seatCompass?: AnySeatCompass;
  pan?: number;
}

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
  source?: AudioBufferSourceNode;
  mediaEl?: HTMLAudioElement;
  mediaNode?: MediaElementAudioSourceNode;
  fadeGain: GainNode;
  startedAtCtxTime: number;
  startOffsetSec: number;
  durationSec: number;
  loopSpanSec?: number;
}

interface ActiveAmbienceNode {
  worldId: WorldId;
  cacheKey: string;
  source: AudioBufferSourceNode;
  fadeGain: GainNode;
}

interface ActiveCascadeVoice {
  source: AudioBufferSourceNode;
  gainNode: GainNode;
  startTime: number;
  initialGain: number;
}

interface ScheduledLayerSpec {
  buffer: AudioBuffer;
  delaySec?: number;
  gain?: number;
  playbackRate?: number;
  pan?: number;
  alwaysCreatePanner?: boolean;
  lowpassHz?: number;
  highpassHz?: number;
  presenceBoostDb?: number;
  sendToRoomTail?: boolean;
  maxDurationSec?: number;
  trackCascade?: boolean;
  trackMascotChime?: boolean;
  trackAnimalSeatKey?: string;
  routeToTensionBus?: boolean;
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
/** Strict LRU ceiling (13.5 MB) keeping decoded Float32 PCM safely under the 14.0 MB budget. */
const MAX_BUFFER_CACHE_PCM_BYTES = Math.floor(13.5 * 1024 * 1024);
/**
 * Stage 3 Real-Hardware Mobile Phone Speaker Calibration paired with perceptual power taper (`v^1.5`):
 * - Decoupled `SFX_BUS_CALIBRATION` (`0.195`, -7.45 dB vs Release B `0.46`) keeps card snaps,
 *   ceramic chips, UI clicks, mascot chimes, and stingers tucked warmly inside the studio mix!
 * - Independent `VOICE_BUS_CALIBRATION` (`0.48`) keeps decoupled spoken character voices crisp,
 *   intimate, and conversational on Pixel/iPhone speakers without forcing SFX to blast alongside them!
 */
export const SFX_BUS_CALIBRATION = 0.215;
export const VOICE_BUS_CALIBRATION = 0.48;
export const AMBIENCE_BUS_CALIBRATION = 0.78;

/**
 * Perceptual power-curve volume fader taper (`v^1.5` with hard `<= 0.001 -> 0` silence floor).
 * Ensures 0% is absolute silence and 10-30% glides smoothly on mobile speakers without sudden jumps.
 */
export function perceptualFaderGain(volume01: number): number {
  const clamped = Number.isFinite(volume01) ? Math.min(1, Math.max(0, volume01)) : 0;
  if (clamped <= 0.001) return 0;
  return Math.pow(clamped, 1.5);
}
/** Acoustic camera-switch gains (-3 dB close-mic SFX, +3 dB overhead room bed). */
const TABLE_CAM_SFX_GAIN = 0.7079;
const TABLE_CAM_AMBIENCE_BOOST = 1.4125;
/** LAME MP3 encoder delay / tail padding trim for gapless decoded loop playback. */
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
  // Differentiate physical tables via genuine cedar/linen/slate/leather/baize recordings,
  // preserving full commercial high-frequency air (12.5-16 kHz) instead of choking cards to 3.2 kHz!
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
  'card_slide',
  'card_snap',
  'card_riffle',
  'felt_tap',
  'chip_clink',
  'pond_splash',
  'chip_bet_single',
  'chip_stack_push',
  'chip_all_in_shove',
  'chip_pot_sweep',
  'poker_check_tap',
  'poker_hole_squeeze',
  'poker_muck_fold',
  'blackjack_shoe_slide',
  'blackjack_dealer_bust',
  'brass_coin',
  'chip_riffle',
  'book_thump',
  'hoof_tap',
  'tail_thump',
]);

const TABLETOP_ROOM_EVENTS = new Set<ExtendedAudioEventId>([
  'card_slide',
  'card_snap',
  'card_riffle',
  'felt_tap',
  'chip_clink',
  'pond_splash',
  'leather_box_open',
  'book_thump',
  'brass_coin',
  'scorepad_pencil',
  'eraser_undo',
  'chair_creak',
  'chip_riffle',
  'hoof_tap',
  'tail_thump',
  'chip_bet_single',
  'chip_stack_push',
  'chip_all_in_shove',
  'chip_pot_sweep',
  'poker_check_tap',
  'poker_hole_squeeze',
  'poker_muck_fold',
  'blackjack_shoe_slide',
  'blackjack_dealer_bust',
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

function isBrowserOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function clampRange(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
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
  const w = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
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

  // Static television broadcast mix sub-graph wired upfront in ensureContext() (zero mid-track splice clicks)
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

  private tensionLevel01 = 0;
  private userPinnedTrack = false;
  private readonly venuePlaylistCursor = new Map<WorldId, number>();
  private autoMicroWinComboStep = 0;
  private lastAutoMicroWinAtMs = -Infinity;
  private activeBroadcastStyle: BroadcastAudioStyle = 'sports_network_live';
  private splitScreenSlamCounter = 0;
  private warClashCounter = 0;
  private camCutCounter = 0;
  private lastLowerThirdTickAtMs = -Infinity;
  private lastChannelIdentAtMs = -Infinity;
  private lastReplayStingAtMs = -Infinity;
  private lastDramaticRiserAtMs = -Infinity;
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
  private stareDownTellCounter = 0;
  private lastSqueezeTickAtMs = -Infinity;
  private lastSqueezeProgress01 = 0;
  private squeezeRevealSnapped = false;
  private squeezeTickCounter = 0;
  private squeezeSettleTimer: ReturnType<typeof setTimeout> | null = null;
  private lastBetScrubAtMs = -Infinity;
  private betScrubTickCounter = 0;
  private betScrubAllInLocked = false;
  private allInDropTimers = new Set<ReturnType<typeof setTimeout>>();
  private lastBlackjackDealerBustAtMs = -Infinity;
  private lastBlackjackCutCardFlickAtMs = -Infinity;
  private lastAllInRunoutAtMs = -Infinity;

  private readonly bufferCache = new Map<string, AudioBuffer>();
  private readonly pendingLoads = new Map<string, Promise<AudioBuffer | null>>();
  private readonly trackOffsetsSec = new Map<number, number>();
  private readonly trackDurationsSec = new Map<number, number>();
  private readonly lastVariantIndex = new Map<string, number>();
  private readonly lastSurfaceVariantIndex = new Map<string, number>();
  private readonly lastStingerAtMs = new Map<ShowdownStingerMoment, number>();
  private readonly lastMicroWinAtMs = new Map<MicroWinCelebrationKind, number>();
  private readonly lastWarStepAtMs = new Map<string, number>();
  private readonly lastAnimalVocalAtMs = new Map<string, number>();
  private readonly animalVoiceBags = new Map<string, string[]>();
  private readonly lastAnimalVoiceUrl = new Map<string, string>();
  private readonly lastMicroPitchSign = new Map<string, 1 | -1>();
  private readonly activeAnimalVoices = new Map<
    string,
    { source: AudioBufferSourceNode; gainNode: GainNode; startedAtCtx: number }
  >();
  private readonly activeCamaraderieTimers = new Set<ReturnType<typeof setTimeout>>();
  private readonly activeDealCascadeVoices = new Set<ActiveCascadeVoice>();
  private readonly activeMascotChimeVoices = new Set<{
    source: AudioBufferSourceNode;
    voiceGain?: GainNode;
  }>();
  private readonly activeSfxVoices = new Set<{
    key: string;
    source: AudioBufferSourceNode;
    gainNode: GainNode;
    startedAtCtx: number;
  }>();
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
  private readonly microWinVariantCursor = new Map<MicroWinCelebrationKind, number>();
  private victoryCeremonyCursor = 0;
  private lossCadenceCursor = 0;
  private activeRailPassSource: AudioBufferSourceNode | null = null;
  private lastRailPassAtMs = -Infinity;
  private clutchModeLevel01 = 0;
  private lastClutchCardSnapAtMs = -Infinity;
  private lastHotStreakFanfareAtMs = -Infinity;
  private lastHandOutcomeWinAtMs = -Infinity;
  private lastPlayerEmoteFoleyAtMs = -Infinity;
  private lastRivalThinkFidgetAtMs = -Infinity;
  private rivalThinkFidgetCursor = 0;
  private readonly lastGoFishBeatAtMs = new Map<GoFishBeatKind, number>();
  /**
   * Stage 6 `[BUG-S6-C1-08]` Global Hardware `AudioBufferSourceNode` Ceiling (`<= 8` total!).
   * Tracks every real browser `AudioBufferSourceNode` from `start()` until Chromium's `'ended'`
   * event actually fires (including music, ambience, crossfades, tension, and just-stolen SFX)
   * so rapid 20–50 card bursts NEVER spike concurrent live DSP nodes above `8`!
   */
  private readonly liveHardwareSourceNodes = new Set<AudioBufferSourceNode>();
  private readonly activeFadingSlots = new Map<
    string,
    {
      source: AudioBufferSourceNode;
      fadeGain: GainNode;
      timer: ReturnType<typeof setTimeout>;
    }
  >();
  private lastCareerCoinTickAtMs = -Infinity;
  private lastGinCountTickAtMs = -Infinity;
  private activeAmbience: ActiveAmbienceNode | null = null;
  private activeTensionPulse: {
    source: AudioBufferSourceNode;
    gainNode: GainNode;
    cacheKey: string;
  } | null = null;
  private tensionPulseLoading = false;
  private masterLimiter: DynamicsCompressorNode | null = null;
  private animalVoiceBus: GainNode | null = null;
  private animalVoiceAnalyser: AnalyserNode | null = null;
  private voiceBusGain: GainNode | null = null;
  private voiceSafetyLimiter: DynamicsCompressorNode | null = null;
  private studioCrowdEnabled = true;
  private cameraPerspective: CameraAudioPerspective = 'overhead_felt';
  private lastCameraPerspectiveTickAtMs = -Infinity;
  private lastTableSpokenAtMs = -Infinity;
  private tensionHeartbeatBpm: number | null = null;
  private tensionHeartbeatMode: BroadcastTensionMode = 'neutral';
  private tensionHeartbeatTimer: ReturnType<typeof setTimeout> | null = null;
  private lastHandOutcomeAtMs = -Infinity;
  private lastSplitScreenStingerAtMs = -Infinity;
  private lastCrowdReactionAtMs = -Infinity;
  private roomConvolver: ConvolverNode | null = null;
  private roomSendGain: GainNode | null = null;
  private roomTailFilter: BiquadFilterNode | null = null;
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
      currentTrackIndex: normalizeTrackIndex(
        initialSettings?.currentTrackIndex ?? DEFAULT_SETTINGS.currentTrackIndex
      ),
      partnerChimes: Boolean(
        initialSettings?.partnerChimes ?? DEFAULT_SETTINGS.partnerChimes ?? true
      ),
    };
    try {
      if (typeof localStorage !== 'undefined') {
        const persistedCrowd = localStorage.getItem('the_classics_studio_crowd_v1');
        if (persistedCrowd === '0') this.studioCrowdEnabled = false;
        else if (persistedCrowd === '1') this.studioCrowdEnabled = true;
      }
    } catch {
      // Ignore storage errors in sandboxed contexts
    }
    this.bindUnlockListeners();
    this.bindLifecycleListeners();
  }

  public isTrackAutoAdvanceEnabled(): boolean {
    return this.trackAutoAdvance;
  }

  public setTrackAutoAdvance(enabled: boolean): void {
    const next = Boolean(enabled);
    if (this.trackAutoAdvance === next) return;
    this.trackAutoAdvance = next;
    if (this.activeMusic?.mediaEl) {
      this.activeMusic.mediaEl.loop = !this.trackAutoAdvance;
    }
    this.scheduleActiveMusicTimers();
    this.notify();
  }

  /**
   * Returns all 14 curated instrumental radio stations for in-game Music Switcher HUD controls.
   */
  public getTrackList(): readonly MusicTrackDef[] {
    return MUSIC_TRACKS;
  }

  /**
   * Returns active continuous radio mode: `'radio'` (seamless multi-genre crossfade rotation)
   * or `'loop_one'` (gapless infinite loop of the selected station).
   */
  public getMusicLoopMode(): MusicLoopMode {
    return this.trackAutoAdvance ? 'radio' : 'loop_one';
  }

  /**
   * Switches between seamless multi-genre `'radio'` rotation and `'loop_one'` (accepts `'loop'` alias).
   */
  public setMusicLoopMode(mode: MusicLoopMode | 'loop'): void {
    const normalized: MusicLoopMode = mode === 'radio' ? 'radio' : 'loop_one';
    this.setTrackAutoAdvance(normalized === 'radio');
  }

  /**
   * Registers the active game (`go_fish`, `classic_war`, `crazy_eights`, `old_maid`, `hearts`,
   * `gin_rummy`, `poker_holdem`, `blackjack`) and immediately resets any lingering tension mix,
   * drone pulse, or heartbeat scheduler so casual parlor games ALWAYS keep open, unmuffled music!
   */
  public setActiveGame(gameId: string | null): void {
    if (this.disposed) return;
    const normalized =
      typeof gameId === 'string' && gameId.trim().length > 0 ? gameId.trim().toLowerCase() : null;
    this.activeGameId = normalized;
    this.tensionLevel01 = 0;
    this.clutchModeLevel01 = 0;
    this.lastHandOutcomeWinAtMs = -Infinity;
    this.lastRivalThinkFidgetAtMs = -Infinity;
    this.lastGoFishBeatAtMs.clear();
    this.potGravityBb = 0;
    this.shortStackSurvivalActive = false;
    this.tableHeatTier = 0;
    this.cancelDealCascade();
    this.stopActiveMascotChimes();
    const prevRail = this.activeRailPassSource as AudioBufferSourceNode | null;
    if (prevRail) {
      try {
        prevRail.stop();
        prevRail.disconnect();
      } catch {
        // Ignore already ended
      }
      this.activeRailPassSource = null;
    }
    this.flushFadingSlots(['ambience', 'tension', 'staredown']);
    if (this.ctx) {
      this.trimActiveSfxVoicesTo(this.ctx, 0, true);
    }
    if (this.silenceDropTimer !== null) {
      clearTimeout(this.silenceDropTimer);
      this.cleanupTimers.delete(this.silenceDropTimer);
      this.silenceDropTimer = null;
    }
    this.silenceDropActive = false;
    this.stopTensionPulseImmediate();
    this.stopTensionHeartbeatBpmImmediate();
    this.stopStareDownHeartbeatImmediate();
    if (this.ctx && !this.settings.ownMusicMode) {
      this.applyBroadcastMixTargets(0.18);
    }
  }

  public setGameId(gameId: string | null): void {
    this.setActiveGame(gameId);
  }

  public getActiveGame(): string | null {
    return this.activeGameId;
  }

  private isCasualParlorGame(): boolean {
    if (!this.activeGameId) return false;
    return (
      this.activeGameId === 'go_fish' ||
      this.activeGameId === 'classic_war' ||
      this.activeGameId === 'crazy_eights' ||
      this.activeGameId === 'old_maid' ||
      this.activeGameId === 'hearts' ||
      this.activeGameId === 'gin_rummy'
    );
  }

  public isSupported(): boolean {
    return resolveAudioContextCtor() !== null;
  }

  public isUnlocked(): boolean {
    return this.unlocked;
  }

  public getSettings(): AudioSettings {
    return { ...this.settings };
  }

  public getCurrentTrack(): MusicTrackDef {
    return MUSIC_TRACKS[this.settings.currentTrackIndex] ?? MUSIC_TRACKS[0];
  }

  public getTrackBookmarkSec(trackIndex = this.settings.currentTrackIndex): number {
    const idx = normalizeTrackIndex(trackIndex);
    if (this.activeMusic && this.activeMusic.trackIndex === idx) {
      if (this.activeMusic.mediaEl) {
        const t = this.activeMusic.mediaEl.currentTime;
        if (Number.isFinite(t) && t >= 0) return t;
      }
      if (this.ctx) {
        const elapsed = Math.max(0, this.ctx.currentTime - this.activeMusic.startedAtCtxTime);
        const dur = this.activeMusic.durationSec;
        return dur > 0 ? (this.activeMusic.startOffsetSec + elapsed) % dur : 0;
      }
    }
    return this.trackOffsetsSec.get(idx) ?? 0;
  }

  /**
   * Returns total decoded Float32 PCM bytes currently resident in Web Audio `bufferCache` (strictly <= 14 MB).
   */
  public getDecodedPcmBytes(): number {
    let total = 0;
    for (const buf of this.bufferCache.values()) {
      total += buf.length * buf.numberOfChannels * 4;
    }
    return total;
  }

  private evictBuffersMatching(predicate: (key: string) => boolean): void {
    for (const key of Array.from(this.bufferCache.keys())) {
      if (typeof key === 'string' && predicate(key)) {
        this.bufferCache.delete(key);
      }
    }
  }

  private enforceBufferCacheBudget(extraProtectedKey?: string): void {
    if (this.getDecodedPcmBytes() <= MAX_BUFFER_CACHE_PCM_BYTES) return;
    const protectedKeys = new Set<string>();
    if (extraProtectedKey) protectedKeys.add(extraProtectedKey);
    if (this.activeAmbience?.cacheKey) protectedKeys.add(this.activeAmbience.cacheKey);

    for (const key of Array.from(this.bufferCache.keys())) {
      if (this.getDecodedPcmBytes() <= MAX_BUFFER_CACHE_PCM_BYTES) break;
      if (protectedKeys.has(key)) continue;
      this.bufferCache.delete(key);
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
      isMusicPlaying:
        this.activeMusic !== null &&
        !this.settings.ownMusicMode &&
        !this.musicPaused &&
        !this.masterMuted,
      isAmbiencePlaying:
        this.activeAmbience !== null && !this.settings.ownMusicMode && !this.masterMuted,
      isMusicPaused: this.musicPaused || this.settings.ownMusicMode,
      isMasterMuted: this.masterMuted,
    };
  }

  public isMusicPaused(): boolean {
    return this.musicPaused || this.settings.ownMusicMode;
  }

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

  public isMasterMuted(): boolean {
    return this.masterMuted;
  }

  public setMasterMuted(muted: boolean): void {
    if (this.disposed) return;
    const nextMuted = Boolean(muted);
    if (this.masterMuted === nextMuted) return;
    this.masterMuted = nextMuted;
    this.syncBusGains(true);
    if (!nextMuted && this.unlocked && !this.settings.ownMusicMode) {
      if (!this.musicPaused && this.activeMusic?.mediaEl?.paused && !this.isBackgroundSuspended) {
        void this.activeMusic.mediaEl.play().catch(() => undefined);
      }
      if (!this.activeAmbience && !this.isBackgroundSuspended) {
        void this.startWorldAmbience(this.worldId, 320);
      }
    }
    this.notify();
  }

  public toggleMasterMuted(): boolean {
    const next = !this.masterMuted;
    this.setMasterMuted(next);
    return next;
  }

  public subscribe(listener: (snapshot: AudioEngineSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public async unlock(): Promise<boolean> {
    if (this.disposed) return false;
    const ctx = this.ensureContext();
    if (!ctx) return false;

    try {
      // Configure iOS Safari 17+ AudioSession so physical silent toggle never mutes active gameplay
      if (typeof navigator !== 'undefined') {
        const nav = navigator as Navigator & { audioSession?: { type: string } };
        if (nav.audioSession && typeof nav.audioSession === 'object') {
          try {
            nav.audioSession.type = 'playback';
          } catch {
            // Ignore restricted browsers
          }
        }
      }
      const stateStr = ctx.state as string;
      if (stateStr === 'suspended' || stateStr === 'interrupted') {
        await ctx.resume();
      }
      // 1-sample silent iOS WebKit hardware unlock prime (run ONCE on cold unlock, never re-spawn on every click!)
      if (
        !this.unlocked &&
        typeof ctx.createBuffer === 'function' &&
        typeof ctx.createBufferSource === 'function' &&
        this.liveHardwareSourceNodes.size < 8
      ) {
        try {
          const primeBuf = ctx.createBuffer(1, 1, ctx.sampleRate || 44100);
          const primeSrc = ctx.createBufferSource();
          primeSrc.buffer = primeBuf;
          primeSrc.connect(ctx.destination);
          this.trackHardwareSourceNode(primeSrc);
          primeSrc.start(0);
        } catch {
          // Ignore partial AudioContext mocks
        }
      }
      this.unlocked = ctx.state === 'running';
    } catch {
      this.unlocked = false;
    }

    if (this.unlocked) {
      this.unbindUnlockListeners();
      this.syncBusGains(true);
      if (this.hasNonNeutralBroadcastMix()) {
        this.applyBroadcastMixTargets(0.05);
      }
      if (!this.settings.ownMusicMode) {
        if (!this.activeMusic && !this.musicPaused) {
          void this.startMusicTrack(this.settings.currentTrackIndex, 220);
        }
        if (!this.activeAmbience) {
          void this.startWorldAmbience(this.worldId, 450);
        }
      }
      this.notify();
    }
    return this.unlocked;
  }

  public applySettings(partial: Partial<AudioSettings>): void {
    if (this.disposed) return;

    const prevTrack = this.settings.currentTrackIndex;
    const prevOwnMusic = this.settings.ownMusicMode;

    if (partial.musicVolume !== undefined) {
      this.settings.musicVolume = clamp01(partial.musicVolume);
    }
    if (partial.ambienceVolume !== undefined) {
      this.settings.ambienceVolume = clamp01(partial.ambienceVolume);
    }
    if (partial.sfxVolume !== undefined) {
      this.settings.sfxVolume = clamp01(partial.sfxVolume);
    }
    if (partial.currentTrackIndex !== undefined) {
      const normalized = normalizeTrackIndex(partial.currentTrackIndex);
      if (normalized !== prevTrack && normalized !== 0) {
        this.userPinnedTrack = true;
      }
      this.settings.currentTrackIndex = normalized;
    }
    if (partial.partnerChimes !== undefined) {
      this.settings.partnerChimes = Boolean(partial.partnerChimes);
      if (!this.settings.partnerChimes) {
        this.stopActiveMascotChimes();
        this.stopActiveAnimalVoices();
        this.clearCamaraderieTimers();
      }
    }
    if (partial.ownMusicMode !== undefined && partial.ownMusicMode !== prevOwnMusic) {
      this.setOwnMusicMode(partial.ownMusicMode);
    } else {
      this.syncBusGains(false);
    }

    if (this.settings.currentTrackIndex !== prevTrack && !this.settings.ownMusicMode && !this.musicPaused) {
      this.saveCurrentMusicBookmark();
      if (this.unlocked) {
        void this.startMusicTrack(this.settings.currentTrackIndex, 220);
      }
    }

    this.notify();
  }

  public setOwnMusicMode(enabled: boolean): void {
    if (this.disposed) return;
    const nextEnabled = Boolean(enabled);
    if (this.settings.ownMusicMode === nextEnabled) {
      this.syncBusGains(true);
      return;
    }

    this.settings.ownMusicMode = nextEnabled;

    if (nextEnabled) {
      // Bookmark exact music playback offset before halting music & ambience
      this.saveCurrentMusicBookmark();
      this.musicTransitionId++;
      this.ambienceTransitionId++;
      if (this.silenceDropTimer !== null) {
        clearTimeout(this.silenceDropTimer);
        this.cleanupTimers.delete(this.silenceDropTimer);
        this.silenceDropTimer = null;
      }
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
      this.clearAllInDropTimers();
      this.evictBuffersMatching((k) => k.includes('/music/') || k.includes('/ambience/'));
    } else {
      this.syncBusGains(true);
      if (this.ctx) {
        this.applyBroadcastMixTargets(0.18);
      }
      if (this.unlocked) {
        if (!this.musicPaused) {
          void this.startMusicTrack(this.settings.currentTrackIndex, 240);
        }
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
      // Automatically pair each of the 6 rooms with its own rotating multi-genre playlist
      // (slot [0] on first visit, rotating through all 14/14 eclectic genres on subsequent revisits!)
      // unless the player explicitly pinned a favorite radio station in Settings!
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

  public nextTrack(): MusicTrackDef {
    return this.selectTrack(this.settings.currentTrackIndex + 1);
  }

  public prevTrack(): MusicTrackDef {
    return this.selectTrack(this.settings.currentTrackIndex - 1);
  }

  private applyTrackSelection(index: number, pinUser: boolean, crossfadeMs = 220): MusicTrackDef {
    if (pinUser) {
      this.userPinnedTrack = true;
    }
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

  public selectTrack(index: number): MusicTrackDef {
    return this.applyTrackSelection(index, true, 220);
  }

  /**
   * Returns the canonical genre family for any track index so cross-genre rotation
   * guarantees listeners NEVER hear two tracks from the same genre back-to-back.
   */
  public getTrackGenreFamily(trackIndex: number = this.settings.currentTrackIndex): string {
    const track = MUSIC_TRACKS[normalizeTrackIndex(trackIndex)];
    const g = (track?.genre ?? '').toLowerCase();
    if (g.includes('jazz')) return 'jazz';
    if (g.includes('chamber')) return 'chamber';
    if (g.includes('rock')) return g; // '80s yacht rock vs slow rock vs classic rock stay distinct!
    return g || 'other';
  }

  /**
   * Computes the next track index guaranteeing `getTrackGenreFamily(next) !== getTrackGenreFamily(current)`
   * so continuous playback rotates seamlessly across all eclectic genres (R&B, '80s Yacht Rock,
   * '80s New Wave, Slow Rock, Big-Band Jazz, Spanish Guitar, Classic Rock, '60s Oldies, Elevator Lounge, Funk, Chamber).
   */
  public pickNextCrossGenreTrackIndex(currentIndex: number = this.settings.currentTrackIndex): number {
    const len = MUSIC_TRACKS.length;
    if (len <= 1) return 0;
    const curFamily = this.getTrackGenreFamily(currentIndex);
    for (let step = 1; step < len; step += 1) {
      const candidate = normalizeTrackIndex(currentIndex + step);
      if (this.getTrackGenreFamily(candidate) !== curFamily) {
        return candidate;
      }
    }
    return normalizeTrackIndex(currentIndex + 1);
  }

  /**
   * Advances to a fresh genre track on hand/match rotation without repeating the current genre family.
   */
  public rotateToFreshGenreTrack(): MusicTrackDef {
    return this.applyTrackSelection(this.pickNextCrossGenreTrackIndex(this.settings.currentTrackIndex), false, 320);
  }

  /**
   * Returns the curated multi-genre signature station index for a venue (6 venues = 6 distinct genres!):
   * `kitchen_morning -> Bossa Lounge`, `park_bench -> '60s Oldies`, `aquarium_slate -> '80s Yacht Rock`,
   * `conservatory_hearth -> Slow Rock`, `pullman_express -> Elevator Lounge`, `velvet_club -> Smooth R&B`.
   */
  public getVenueSignatureTrackIndex(worldId: WorldId = this.worldId): number {
    const mapped = VENUE_DEFAULT_TRACK_INDEX[worldId];
    return normalizeTrackIndex(typeof mapped === 'number' ? mapped : 0);
  }

  /**
   * Advances through a venue's rotating multi-genre playlist so first visit plays slot [0]
   * and subsequent visits organically surface all 14/14 eclectic genres (`New Wave`, `Classic Rock`,
   * `Funk Groove`, `Big-Band Jazz`, `Spanish Guitar`, `Chamber Waltz`, `Club Jazz`, `Chamber Quartet`).
   */
  private nextVenuePlaylistTrackIndex(worldId: WorldId): number {
    const list = VENUE_SIGNATURE_PLAYLISTS[worldId];
    if (!list || list.length === 0) return this.getVenueSignatureTrackIndex(worldId);
    const cursor = this.venuePlaylistCursor.get(worldId) ?? 0;
    const picked = normalizeTrackIndex(list[cursor % list.length]);
    this.venuePlaylistCursor.set(worldId, (cursor + 1) % list.length);
    return picked;
  }

  /**
   * Switches cleanly to a venue's curated signature station when entering a new room/show.
   */
  public selectVenueSignatureTrack(worldId: WorldId = this.worldId): MusicTrackDef {
    return this.applyTrackSelection(this.getVenueSignatureTrackIndex(worldId), false, 320);
  }

  /**
   * Sets the active Live-TV Broadcast Audio Network style so bumpers, channel idents,
   * split-screen showdowns, wipes, lower-thirds, and acoustic room-tail shaping carry
   * distinct prime-time sonic identities across all 4 televised networks (`WSOP`, `Grand Slam`,
   * `Showtime`, `Late-Night Noir`).
   */
  public setBroadcastStyle(style: BroadcastAudioStyle): void {
    const changed = this.activeBroadcastStyle !== style;
    this.activeBroadcastStyle = style;
    if (changed) {
      this.refreshVenueRoomTail();
    }
  }

  public getBroadcastStyle(): BroadcastAudioStyle {
    return this.activeBroadcastStyle;
  }

  public async play(eventId: ExtendedAudioEventId, options?: PlaySfxOptions): Promise<void> {
    if (this.disposed) return;
    if (this.settings.sfxVolume <= 0.001) return;

    // Cross-API anti-double-fire guards for live casino flows (main.ts + BroadcastDirector + MultiGameController!)
    const eventNowMs = nowPerfMs();
    if (eventId === 'blackjack_dealer_bust') {
      if (eventNowMs - this.lastBlackjackDealerBustAtMs < 500) {
        return;
      }
      this.lastBlackjackDealerBustAtMs = eventNowMs;
    } else if (
      eventId === 'poker_hole_squeeze' &&
      (this.lastSqueezeProgress01 >= 0.06 || eventNowMs - this.lastSqueezeTickAtMs < 500)
    ) {
      // Suppress one-shot squeeze clip while live continuous 3D squeeze grains are actively playing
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
      if (this.settings.partnerChimes === false) {
        return;
      }
      const nowMs = nowPerfMs();
      if (nowMs - this.lastMascotMotifAtMs < MASCOT_MOTIF_COOLDOWN_MS) {
        return;
      }
      this.lastMascotMotifAtMs = nowMs;
      stampedMascotAtMs = nowMs;
    }

    const variants = this.resolveEventVariants(eventId);
    if (!variants || variants.length === 0) {
      rollbackMascotCooldown();
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx) {
      rollbackMascotCooldown();
      return;
    }

    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
        const resumedState = (ctx as AudioContext).state;
        this.unlocked = resumedState === 'running';
      } catch {
        rollbackMascotCooldown();
        return;
      }
    }
    if (
      this.disposed ||
      this.ctx !== ctx ||
      (ctx as AudioContext).state !== 'running' ||
      !this.sfxGain ||
      this.settings.sfxVolume <= 0.001
    ) {
      rollbackMascotCooldown();
      return;
    }
    if (isMascotMotif && this.settings.partnerChimes === false) {
      rollbackMascotCooldown();
      return;
    }

    const url = this.pickVariantUrl(eventId, variants);
    const resolvedUrl = this.resolveOfflineSafeUrl(url);
    // Synchronous <15ms hot path when context is running & SFX buffer is already decoded in LRU!
    const hotBuffer =
      (ctx as AudioContext).state === 'running' && this.sfxGain
        ? this.bufferCache.get(resolvedUrl) ?? null
        : null;
    if (hotBuffer) {
      this.bufferCache.delete(resolvedUrl);
      this.bufferCache.set(resolvedUrl, hotBuffer);
      this.startSimpleSfxBuffer(ctx, hotBuffer, eventId, isMascotMotif, options);
      return;
    }

    const buffer = await this.loadBuffer(url);
    if (
      !buffer ||
      this.disposed ||
      this.ctx !== ctx ||
      (ctx as AudioContext).state !== 'running' ||
      !this.sfxGain ||
      this.settings.sfxVolume <= 0.001
    ) {
      rollbackMascotCooldown();
      return;
    }
    if (isMascotMotif && this.settings.partnerChimes === false) {
      rollbackMascotCooldown();
      return;
    }

    this.startSimpleSfxBuffer(ctx, buffer, eventId, isMascotMotif, options);
  }

  private trackHardwareSourceNode(source: AudioBufferSourceNode): void {
    if (typeof source.addEventListener !== 'function') return;
    this.liveHardwareSourceNodes.add(source);
    source.addEventListener(
      'ended',
      () => {
        this.liveHardwareSourceNodes.delete(source);
      },
      { once: true },
    );
  }

  private canSpawnTransientHardwareNode(priority: 'normal' | 'hero' = 'normal'): boolean {
    // Reserve slots #7 & #8 exclusively for simultaneous DJ music crossfades + ambience switches
    // so live hardware AudioBufferSourceNode counts stay strictly <= 8 even during rapid bursts!
    const cap = priority === 'hero' ? 6 : 5;
    return this.liveHardwareSourceNodes.size < cap;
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
      eventId === 'book_thump' ||
      eventId === 'trio_chime' ||
      eventId === 'cap_fanfare' ||
      eventId === 'hook_win' ||
      eventId === 'pond_splash' ||
      eventId === 'win_ceremony';
    if (!this.canSpawnTransientHardwareNode(isHeroSimple ? 'hero' : 'normal')) return;
    const source = ctx.createBufferSource();
    source.buffer = buffer;

    if (options?.pitchJitter !== undefined) {
      if (options.pitchJitter > 0) {
        source.playbackRate.value = 1 + (Math.random() * 2 - 1) * options.pitchJitter;
      }
    } else if (ORGANIC_PITCH_EVENTS.has(eventId)) {
      // ±0.45 st alternating runtime micro-pitch variance kills long-session foley fatigue
      source.playbackRate.value = this.nextAntiRepeatPitchRate(`sfx:${eventId}`, 0.45);
    } else if (isMascotMotif) {
      source.playbackRate.value = this.nextAntiRepeatPitchRate(`motif:${eventId}`, 0.38);
    }

    // Transparent Stage 3 sidechain music/ambience pockets (zero harsh pumping; strictly zero-leak in Own Music Mode!)
    if (eventId === 'blackjack_natural_21') {
      // Rare Natural 21 (~4.8% of hands): warm -8.9 dB (0.36) pocket with smooth 550ms recovery
      this.duckMixPocket(0.36, 0.58, -4.0, 1.85, 0.55);
    } else if (eventId === 'blackjack_dealer_bust') {
      // Non-pitched tactile bust foley (~28% of hands): subtle tabletop breath without pumping music
      this.duckMixPocket(0.78, 0.86, -1.5, 0.70, 0.38);
    } else if (eventId === 'chip_all_in_shove') {
      this.duckMixPocket(0.72, 0.82, -2.0, 0.75, 0.40);
    } else if (eventId === 'chip_pot_sweep') {
      this.duckMixPocket(0.80, 0.88, -1.5, 0.65, 0.36);
    } else if (isMascotMotif) {
      const holdSec = clampRange((buffer.duration || 0.65) * 0.85, 0.28, 1.05);
      this.duckMixPocket(0.74, 0.84, -2.0, holdSec, 0.38);
    }

    const uiTrim = eventId === 'ui_click' ? 0.62 : 1.0;
    // Stage 4 organic human touch velocity nuance (±5.5% alternating micro-dynamics on card/chip foley)
    // so rapid consecutive deals, bets & checks feel played by real human hands rather than identical buffers!
    const velocityHumanize = ORGANIC_PITCH_EVENTS.has(eventId)
      ? this.nextOrganicVelocityGain(`vel:${eventId}`)
      : 1.0;
    const playGainVal = clamp01((options?.gain ?? 1.0) * uiTrim * velocityHumanize);
    const sendToRoom = TABLETOP_ROOM_EVENTS.has(eventId) && this.foleyRoomSendBus !== null;
    const resolvedPan =
      options?.pan !== undefined && Number.isFinite(options.pan)
        ? clampRange(options.pan, -1, 1)
        : options?.seatCompass !== undefined
          ? getSeatCompassPan(options.seatCompass)
          : 0;
    const needsPanner =
      (options?.seatCompass !== undefined || Math.abs(resolvedPan) > 0.001) &&
      typeof ctx.createStereoPanner === 'function';

    if (isMascotMotif && this.activeMascotChimeVoices.size >= MAX_CONCURRENT_MASCOT_CHIMES) {
      this.stopActiveMascotChimes();
    }

    const voiceGain = ctx.createGain();
    voiceGain.gain.value = playGainVal;
    if (typeof voiceGain.gain.setValueAtTime === 'function') {
      voiceGain.gain.setValueAtTime(playGainVal, ctx.currentTime);
    }
    let panner: StereoPannerNode | undefined;
    let tailNode: AudioNode = source;
    tailNode.connect(voiceGain);
    tailNode = voiceGain;
    if (needsPanner) {
      panner = ctx.createStereoPanner();
      if (typeof panner.pan.setValueAtTime === 'function') {
        panner.pan.setValueAtTime(resolvedPan, ctx.currentTime);
      } else {
        panner.pan.value = resolvedPan;
      }
      tailNode.connect(panner);
      tailNode = panner;
    }
    tailNode.connect(this.sfxGain);
    if (sendToRoom && this.foleyRoomSendBus) {
      tailNode.connect(this.foleyRoomSendBus);
    }

    const sfxHandle = this.registerAndEnforceSfxPolyphony(ctx, `play:${eventId}`, source, voiceGain, ctx.currentTime);
    const mascotVoiceHandle = isMascotMotif ? { source, voiceGain } : null;
    if (mascotVoiceHandle) {
      this.activeMascotChimeVoices.add(mascotVoiceHandle);
    }

    source.onended = () => {
      this.activeSfxVoices.delete(sfxHandle);
      if (mascotVoiceHandle) {
        this.activeMascotChimeVoices.delete(mascotVoiceHandle);
      }
      try {
        source.disconnect();
      } catch {
        // Ignore already-disconnected source
      }
      try {
        voiceGain.disconnect();
      } catch {
        // Ignore already-disconnected gain
      }
      try {
        panner?.disconnect();
      } catch {
        // Ignore already-disconnected panner
      }
    };
    this.trackHardwareSourceNode(source);
    source.start(0);
  }

  /**
   * Enforces smooth voice-stealing polyphony caps (`<= 3` concurrent per event, `<= 10` total SFX)
   * so rapid mobile tap spam can never stack +20 dB distortion onto the master bus.
   */
  private registerAndEnforceSfxPolyphony(
    ctx: AudioContext,
    key: string,
    source: AudioBufferSourceNode,
    gainNode: GainNode,
    startedAtCtx: number,
  ): { key: string; source: AudioBufferSourceNode; gainNode: GainNode; startedAtCtx: number } {
    const stealOldest = (predicate?: (entry: { key: string; startedAtCtx: number }) => boolean) => {
      let oldest: { key: string; source: AudioBufferSourceNode; gainNode: GainNode; startedAtCtx: number } | null = null;
      for (const entry of this.activeSfxVoices) {
        if (predicate && !predicate(entry)) continue;
        if (!oldest || entry.startedAtCtx < oldest.startedAtCtx) {
          oldest = entry;
        }
      }
      if (!oldest) return;
      this.activeSfxVoices.delete(oldest);
      const now = ctx.currentTime;
      try {
        if (typeof oldest.gainNode.gain.cancelScheduledValues === 'function') {
          oldest.gainNode.gain.cancelScheduledValues(now);
          oldest.gainNode.gain.setValueAtTime(0.0001, now);
        } else {
          oldest.gainNode.gain.value = 0;
        }
        // Stop immediately at `now` so stolen voices free their WebAudio DSP slot cleanly
        // without lingering as zombie activeBufferSources during rapid bursts!
        oldest.source.stop(now);
        try {
          oldest.source.disconnect();
          oldest.gainNode.disconnect();
        } catch {
          // Already disconnected
        }
      } catch {
        try {
          oldest.source.stop();
        } catch {
          // Already ended
        }
      }
    };

    // Multi-layer choreographed cues ('layered:sfx') may use up to MAX_CONCURRENT_SFX_VOICES (5)
    // without stealing their own earlier scheduled beat (e.g. Flop Card #1 or Go Fish Book slide #1!),
    // while identical single-event spam still caps tightly at MAX_CONCURRENT_SAME_EVENT_SFX (3).
    const sameCap = key === 'layered:sfx' ? MAX_CONCURRENT_SFX_VOICES : MAX_CONCURRENT_SAME_EVENT_SFX;
    let sameCount = 0;
    for (const entry of this.activeSfxVoices) {
      if (entry.key === key) sameCount += 1;
    }
    while (sameCount >= sameCap) {
      stealOldest((e) => e.key === key);
      sameCount -= 1;
    }
    // Unified transient cap (`activeSfxVoices + activeDealCascadeVoices + activeMascotChimeVoices <= 5`)
    // keeps total live WebAudio AudioBufferSourceNodes strictly <= 7–8 even during Pullman rail passes + deals!
    while (
      this.activeSfxVoices.size >= MAX_CONCURRENT_SFX_VOICES ||
      this.activeSfxVoices.size + this.activeDealCascadeVoices.size + this.activeMascotChimeVoices.size >=
        MAX_UNIFIED_TRANSIENT_VOICES
    ) {
      if (this.activeMascotChimeVoices.size > 0) {
        this.stopActiveMascotChimes();
        continue;
      }
      if (this.activeSfxVoices.size > 0) {
        stealOldest();
        continue;
      }
      break;
    }

    const handle = { key, source, gainNode, startedAtCtx };
    this.activeSfxVoices.add(handle);
    return handle;
  }

  /**
   * Trims oldest lingering transient SFX voices down to `maxRemaining` before starting a deal cascade
   * or switching games so peak concurrent AudioBufferSourceNode counts stay strictly <= 8–9 on mobile.
   */
  private trimActiveSfxVoicesTo(ctx: AudioContext, maxRemaining: number, immediate = false): void {
    const cap = Math.max(0, Math.trunc(maxRemaining));
    while (this.activeSfxVoices.size > cap) {
      let oldest: { key: string; source: AudioBufferSourceNode; gainNode: GainNode; startedAtCtx: number } | null =
        null;
      for (const entry of this.activeSfxVoices) {
        if (!oldest || entry.startedAtCtx < oldest.startedAtCtx) {
          oldest = entry;
        }
      }
      if (!oldest) break;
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
          try {
            oldest.source.disconnect();
            oldest.gainNode.disconnect();
          } catch {
            // Already disconnected
          }
        } else {
          if (
            typeof oldest.gainNode.gain.cancelScheduledValues === 'function' &&
            typeof oldest.gainNode.gain.linearRampToValueAtTime === 'function'
          ) {
            oldest.gainNode.gain.cancelScheduledValues(now);
            oldest.gainNode.gain.setValueAtTime(Math.max(0.0001, oldest.gainNode.gain.value || 0.4), now);
            oldest.gainNode.gain.linearRampToValueAtTime(0.0001, now + 0.014);
          }
          oldest.source.stop(now + 0.016);
        }
      } catch {
        try {
          oldest.source.stop();
        } catch {
          // Already ended
        }
      }
    }
  }

  /**
   * 2-Layer Material-Aware Card Foley: pairs dry paper cardstock friction/snap transient
   * with the active table's physical surface resonance (`wood_plank`, `linen_tablecloth`,
   * `polished_slate` / `stone_slate`, `leather_inlay`, or `wool_felt` / `wool_baize`).
   */
  public async playSurfaceCardFoley(
    action: 'slap' | 'slide',
    explicitSurface?: SurfaceFoleyMaterial,
  ): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const surface = this.resolveActiveSurface(explicitSurface);
    const bank = SURFACE_FOLEY_URLS[surface] ?? SURFACE_FOLEY_URLS.wood_plank;
    const list = action === 'slap' ? bank.slap : bank.slide;
    const surfaceUrl = this.pickSurfaceVariantUrl(`${surface}:${action}`, list);
    const paperEvent: AudioEventId = action === 'slap' ? 'card_snap' : 'card_slide';
    const paperUrl = this.pickVariantUrl(paperEvent, SFX_VARIANTS[paperEvent]);

    const ctx = await this.ensureRunningSfxContext();
    if (!ctx || !this.sfxGain) return;

    const [surfaceBuf, paperBuf] = await Promise.all([
      this.loadBuffer(surfaceUrl),
      this.loadBuffer(paperUrl),
    ]);
    if (this.disposed || !this.sfxGain) return;

    const now = ctx.currentTime;
    const trim = SURFACE_ACOUSTIC_TRIM[surface];
    if (surfaceBuf) {
      this.scheduleLayeredBuffer(ctx, now, {
        buffer: surfaceBuf,
        gain: 0.62,
        playbackRate: trim.rateBias * (1 + (Math.random() * 2 - 1) * 0.032),
        lowpassHz: trim.lowpassHz,
        sendToRoomTail: true,
      });
    }

    if (paperBuf && paperUrl !== surfaceUrl) {
      // Crisp linen paper transient paired with table material resonance
      this.scheduleLayeredBuffer(ctx, now, {
        buffer: paperBuf,
        delaySec: 0.004,
        gain: action === 'slap' ? 0.64 : 0.54,
        playbackRate: 1 + (Math.random() * 2 - 1) * 0.034,
        sendToRoomTail: true,
      });
    }
  }

  /**
   * Choreographed Seated Card Foley: applies natural stereo seat panning
   * (`west: -0.32`, `north: 0`, `east: +0.32`, `south: 0`) layered with the active
   * world's surface material foley (`wood_plank`, `linen_tablecloth`, `stone_slate`,
   * `leather_inlay`, `wool_baize`).
   */
  public async playSeatedCardAction(
    kind: SeatedCardActionKind,
    seatCompass?: AnySeatCompass,
    explicitSurface?: SurfaceFoleyMaterial,
  ): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;

    const seatPan = getSeatCompassPan(seatCompass);
    const surface = this.resolveActiveSurface(explicitSurface);
    const bank = SURFACE_FOLEY_URLS[surface] ?? SURFACE_FOLEY_URLS.wood_plank;
    const trim = SURFACE_ACOUSTIC_TRIM[surface];

    const ctx = await this.ensureRunningSfxContext();
    if (!ctx || !this.sfxGain) return;

    const jitter = () => (Math.random() * 2 - 1) * 0.028;

    switch (kind) {
      case 'deal': {
        const snapUrl = this.pickVariantUrl('card_snap', SFX_VARIANTS.card_snap);
        const slideUrl = this.pickSurfaceVariantUrl(`${surface}:deal_slide`, bank.slide);
        const [snapBuf, slideBuf] = await Promise.all([
          this.loadBuffer(snapUrl),
          this.loadBuffer(slideUrl),
        ]);
        if (this.disposed || !this.sfxGain) return;
        const now = ctx.currentTime;
        if (snapBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: snapBuf,
            gain: 0.34,
            playbackRate: 1.07 + jitter(),
            pan: seatPan,
            alwaysCreatePanner: true,
            lowpassHz: 15000,
            sendToRoomTail: true,
          });
        }
        if (slideBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: slideBuf,
            delaySec: 0.018,
            gain: 0.62,
            playbackRate: trim.rateBias * (1.03 + jitter()),
            pan: seatPan,
            alwaysCreatePanner: true,
            lowpassHz: trim.lowpassHz,
            sendToRoomTail: true,
          });
        }
        return;
      }

      case 'slide': {
        const surfaceUrl = this.pickSurfaceVariantUrl(`${surface}:slide`, bank.slide);
        const paperUrl = this.pickVariantUrl('card_slide', SFX_VARIANTS.card_slide);
        const [surfaceBuf, paperBuf] = await Promise.all([
          this.loadBuffer(surfaceUrl),
          this.loadBuffer(paperUrl),
        ]);
        if (this.disposed || !this.sfxGain) return;
        const now = ctx.currentTime;
        if (surfaceBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: surfaceBuf,
            gain: 0.56,
            playbackRate: trim.rateBias * (1.0 + jitter()),
            pan: seatPan,
            alwaysCreatePanner: true,
            lowpassHz: trim.lowpassHz,
            sendToRoomTail: true,
          });
        }
        if (paperBuf) {
          const sameAsset = paperUrl === surfaceUrl;
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: paperBuf,
            delaySec: sameAsset ? 0.012 : 0.004,
            gain: sameAsset ? 0.22 : 0.50,
            playbackRate: (sameAsset ? 1.05 : 1.01) + jitter(),
            pan: seatPan,
            alwaysCreatePanner: true,
            lowpassHz: 15000,
            sendToRoomTail: true,
          });
        }
        return;
      }

      case 'slap': {
        const surfaceUrl = this.pickSurfaceVariantUrl(`${surface}:slap`, bank.slap);
        const paperUrl = this.pickVariantUrl('card_snap', SFX_VARIANTS.card_snap);
        const [surfaceBuf, paperBuf] = await Promise.all([
          this.loadBuffer(surfaceUrl),
          this.loadBuffer(paperUrl),
        ]);
        if (this.disposed || !this.sfxGain) return;
        const now = ctx.currentTime;
        if (surfaceBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: surfaceBuf,
            gain: 0.52,
            playbackRate: trim.rateBias * (1.0 + jitter()),
            pan: seatPan,
            alwaysCreatePanner: true,
            lowpassHz: trim.lowpassHz,
            sendToRoomTail: true,
          });
        }
        if (paperBuf && paperUrl !== surfaceUrl) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: paperBuf,
            delaySec: 0.004,
            gain: 0.56,
            playbackRate: 1.0 + jitter(),
            pan: seatPan,
            alwaysCreatePanner: true,
            lowpassHz: 15000,
            sendToRoomTail: true,
          });
        }
        return;
      }

      case 'meld': {
        const slapUrl = this.pickSurfaceVariantUrl(`${surface}:meld_slap`, bank.slap);
        const thumpUrl = this.pickVariantUrl('book_thump', SFX_VARIANTS.book_thump);
        const snapUrl = this.pickVariantUrl('card_snap', SFX_VARIANTS.card_snap);
        const [slapBuf, thumpBuf, snapBuf] = await Promise.all([
          this.loadBuffer(slapUrl),
          this.loadBuffer(thumpUrl),
          this.loadBuffer(snapUrl),
        ]);
        if (this.disposed || !this.sfxGain) return;
        const now = ctx.currentTime;
        if (slapBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: slapBuf,
            gain: 0.60,
            playbackRate: trim.rateBias * (0.98 + jitter()),
            pan: seatPan,
            alwaysCreatePanner: true,
            lowpassHz: trim.lowpassHz,
            sendToRoomTail: true,
          });
        }
        if (thumpBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: thumpBuf,
            delaySec: 0.046,
            gain: 0.52,
            playbackRate: trim.rateBias * (1.03 + jitter() * 0.5),
            pan: seatPan,
            alwaysCreatePanner: true,
            lowpassHz: Math.min(13000, trim.lowpassHz),
            sendToRoomTail: true,
          });
        }
        if (snapBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: snapBuf,
            delaySec: 0.090,
            gain: 0.30,
            playbackRate: 1.06 + jitter(),
            pan: seatPan,
            alwaysCreatePanner: true,
            lowpassHz: 15000,
            sendToRoomTail: true,
          });
        }
        return;
      }

      case 'sweep': {
        const slideUrl = this.pickSurfaceVariantUrl(`${surface}:sweep_slide`, bank.slide);
        const paperSlideUrl = this.pickVariantUrl('card_slide', SFX_VARIANTS.card_slide);
        const secondPaperUrl = this.pickVariantUrl('card_slide', SFX_VARIANTS.card_slide);
        const settleTapUrl = this.pickVariantUrl('felt_tap', SFX_VARIANTS.felt_tap);
        const [slideBuf, paperSlideBuf, secondPaperBuf, settleTapBuf] = await Promise.all([
          this.loadBuffer(slideUrl),
          this.loadBuffer(paperSlideUrl),
          this.loadBuffer(secondPaperUrl),
          this.loadBuffer(settleTapUrl),
        ]);
        if (this.disposed || !this.sfxGain) return;
        const now = ctx.currentTime;
        if (slideBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: slideBuf,
            gain: 0.58,
            playbackRate: trim.rateBias * (0.94 + jitter()),
            pan: seatPan,
            alwaysCreatePanner: true,
            lowpassHz: trim.lowpassHz,
            sendToRoomTail: true,
          });
        }
        if (paperSlideBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: paperSlideBuf,
            delaySec: 0.044,
            gain: 0.48,
            playbackRate: 1.06 + jitter(),
            pan: seatPan,
            alwaysCreatePanner: true,
            lowpassHz: 15000,
            sendToRoomTail: true,
          });
        }
        if (secondPaperBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: secondPaperBuf,
            delaySec: 0.088,
            gain: 0.38,
            playbackRate: 0.98 + jitter(),
            pan: seatPan,
            alwaysCreatePanner: true,
            lowpassHz: 14500,
            sendToRoomTail: true,
          });
        }
        if (settleTapBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: settleTapBuf,
            delaySec: 0.138,
            gain: 0.44,
            playbackRate: 0.92 + jitter() * 0.5,
            pan: seatPan,
            alwaysCreatePanner: true,
            lowpassHz: 13500,
            sendToRoomTail: true,
          });
        }
        return;
      }
    }
  }

  /**
   * Cancels any currently scheduled or in-flight `playDealCascade` card sequence cleanly without clicks.
   */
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
            try {
              voice.source.disconnect();
              voice.gainNode.disconnect();
            } catch {
              // Ignore already-disconnected nodes
            }
          } else {
            const g = voice.gainNode.gain as AudioParam & {
              cancelAndHoldAtTime?: (cancelTime: number) => AudioParam;
            };
            if (
              typeof g.cancelScheduledValues === 'function' &&
              typeof g.setValueAtTime === 'function' &&
              typeof g.linearRampToValueAtTime === 'function'
            ) {
              const safeHeld = clampRange(
                g.value,
                0.0001,
                Math.max(0.0001, voice.initialGain),
              );
              if (typeof g.cancelAndHoldAtTime === 'function') {
                g.cancelAndHoldAtTime(now);
                if (g.value > voice.initialGain + 0.001) {
                  g.setValueAtTime(safeHeld, now);
                }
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
      } catch {
        // Ignore already-stopped scheduled sources
      }
    }
  }

  /**
   * Crisp, rhythmic staggered card-deal riffle & surface-slide cascade with automatic
   * cancellation safety if a new deal starts before the previous deal completes.
   */
  public async playDealCascade(cardCount: number, intervalMs?: number): Promise<void> {
    this.cancelDealCascade();
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    if (!Number.isFinite(cardCount)) return;

    const requestedCount = Math.trunc(cardCount);
    if (requestedCount <= 0) return;

    const cascadeToken = this.dealCascadeId;
    const ticks = Math.min(requestedCount, MAX_DEAL_CASCADE_TICKS);
    const defaultStepMs = ticks <= 8 ? 56 : 44;
    const stepSec =
      (intervalMs !== undefined && Number.isFinite(intervalMs)
        ? clampRange(intervalMs, 22, 240)
        : defaultStepMs) / 1000;

    const ctx = await this.ensureRunningSfxContext();
    if (!ctx || !this.sfxGain || this.disposed || cascadeToken !== this.dealCascadeId) return;

    const surface = this.resolveActiveSurface();
    const bank = SURFACE_FOLEY_URLS[surface] ?? SURFACE_FOLEY_URLS.wood_plank;
    const trim = SURFACE_ACOUSTIC_TRIM[surface];

    const riffleUrl = this.pickVariantUrl('card_riffle', SFX_VARIANTS.card_riffle);
    // Rotate across 3 distinct offline-safe linen card-snap takes so 16-card deals never machine-gun a single sample
    const snapUrls = Array.from(
      new Set(
        Array.from({ length: Math.min(3, SFX_VARIANTS.card_snap.length) }, () =>
          this.pickVariantUrl('card_snap', SFX_VARIANTS.card_snap),
        ),
      ),
    );
    const slideUrls = Array.from(new Set([...bank.slide, ...SFX_VARIANTS.card_slide]));
    const settleSlapUrl = this.pickSurfaceVariantUrl(`${surface}:cascade_settle`, bank.slap);

    const [riffleBuf, settleBuf, loadedSnaps, loadedSlides] = await Promise.all([
      requestedCount >= 5 ? this.loadBuffer(riffleUrl) : Promise.resolve(null),
      this.loadBuffer(settleSlapUrl),
      Promise.all(snapUrls.map((u) => this.loadBuffer(u))),
      Promise.all(slideUrls.map((u) => this.loadBuffer(u))),
    ]);

    if (this.disposed || !this.sfxGain || cascadeToken !== this.dealCascadeId) return;

    // Immediately release lingering prior-turn/UI/mascot voices before launching the <= 4-source deal cascade
    // so peak concurrent WebAudio AudioBufferSourceNodes stay mathematically <= 8–9 on mobile!
    this.stopActiveMascotChimes();
    this.trimActiveSfxVoicesTo(ctx, 0, true);

    const snapPool = loadedSnaps.filter((b): b is AudioBuffer => b !== null);
    const slidePool = loadedSlides.filter((b): b is AudioBuffer => b !== null);
    const now = ctx.currentTime;
    const leadInSec = riffleBuf ? 0.085 : 0;
    const effectiveTicks = riffleBuf ? 1 : Math.min(ticks, 2);

    if (riffleBuf) {
      this.scheduleLayeredBuffer(ctx, now, {
        buffer: riffleBuf,
        gain: 0.34,
        playbackRate: 1.06,
        lowpassHz: 15000,
        maxDurationSec: 0.34,
        trackCascade: true,
      });
    }

    const compassCycle: readonly SeatCompass[] = ['south', 'west', 'north', 'east'];
    for (let i = 0; i < effectiveTicks; i += 1) {
      const delaySec = leadInSec + i * stepSec;
      const frac = effectiveTicks > 1 ? i / (effectiveTicks - 1) : 1;
      const isLast = i === effectiveTicks - 1;
      const seatPan = getSeatCompassPan(compassCycle[i % compassCycle.length]) * 0.82;
      // Gentle MobilityWare-inspired upward harmonic pitch contour without shrillness
      const harmonicLift = 0.96 + 0.011 * Math.min(i, 10) + (Math.random() * 2 - 1) * 0.01;
      const snapBuf = snapPool.length > 0 ? snapPool[i % snapPool.length] : null;
      const slideBuf = slidePool.length > 0 ? slidePool[i % slidePool.length] : snapBuf;

      if (slideBuf) {
        this.scheduleLayeredBuffer(ctx, now, {
          buffer: slideBuf,
          delaySec,
          gain: isLast ? 0.56 : 0.48 - 0.10 * frac,
          playbackRate: trim.rateBias * harmonicLift,
          pan: seatPan,
          lowpassHz: trim.lowpassHz,
          maxDurationSec: 0.18,
          trackCascade: true,
        });
      }

      if (isLast && settleBuf) {
        this.scheduleLayeredBuffer(ctx, now, {
          buffer: settleBuf,
          delaySec: delaySec + 0.022,
          gain: 0.46,
          playbackRate: trim.rateBias * 0.98,
          pan: 0,
          lowpassHz: trim.lowpassHz,
          trackCascade: true,
        });
      }
    }
  }

  /**
   * Subtle, non-harsh muted wooden/felt double-tap rejection cue (`tup-tud`, low-passed
   * below 1.35 kHz) so invalid card taps feel immediately physical rather than broken.
   */
  public async playInvalidTapReject(): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;

    const nowMs = nowPerfMs();
    if (nowMs - this.lastInvalidTapAtMs < INVALID_TAP_COOLDOWN_MS) return;
    this.lastInvalidTapAtMs = nowMs;

    const ctx = await this.ensureRunningSfxContext();
    if (!ctx || !this.sfxGain) return;

    const tap1Url = SFX_VARIANTS.felt_tap[0];
    const tap2Url = SFX_VARIANTS.felt_tap[1] ?? SFX_VARIANTS.felt_tap[0];
    const thumpUrl = SFX_VARIANTS.book_thump[0];

    const [tap1Buf, tap2Buf, thumpBuf] = await Promise.all([
      this.loadBuffer(tap1Url),
      this.loadBuffer(tap2Url),
      this.loadBuffer(thumpUrl),
    ]);
    if (this.disposed || !this.sfxGain) return;

    const now = ctx.currentTime;
    if (tap1Buf) {
      this.scheduleLayeredBuffer(ctx, now, {
        buffer: tap1Buf,
        gain: 0.44,
        playbackRate: 0.92,
        pan: -0.05,
        lowpassHz: 1350,
        maxDurationSec: 0.14,
      });
    }
    if (tap2Buf) {
      this.scheduleLayeredBuffer(ctx, now, {
        buffer: tap2Buf,
        delaySec: 0.072,
        gain: 0.35,
        playbackRate: 0.78,
        pan: 0.05,
        lowpassHz: 1050,
        maxDurationSec: 0.16,
      });
    }
    if (thumpBuf) {
      this.scheduleLayeredBuffer(ctx, now, {
        buffer: thumpBuf,
        delaySec: 0.074,
        gain: 0.18,
        playbackRate: 0.84,
        pan: 0,
        lowpassHz: 900,
        maxDurationSec: 0.16,
      });
    }
  }

  /**
   * Choreographed Chamber & Tabletop Showdown Stingers: pairs tactile tabletop wood,
   * leather, slate, coin, clay-chip, and graphite-pencil foley with intimate acoustic
   * concert harp, cello/viola pizzicato, and pastoral woodwind chamber voicings.
   */
  public async playShowdownStinger(moment: ShowdownStingerMoment): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;

    const nowMs = nowPerfMs();
    const prevAt = this.lastStingerAtMs.get(moment) ?? -Infinity;
    if (nowMs - prevAt < SHOWDOWN_STINGER_DEDUPE_MS) return;
    this.lastStingerAtMs.set(moment, nowMs);

    const ctx = await this.ensureRunningSfxContext();
    if (!ctx || !this.sfxGain) return;

    switch (moment) {
      case 'war_tie': {
        const [slapL, slapR, coinBuf, warTieBuf] = await Promise.all([
          this.loadBuffer(SURFACE_FOLEY_URLS.wood_plank.slap[0]),
          this.loadBuffer(SURFACE_FOLEY_URLS.leather_inlay.slap[0]),
          this.loadBuffer(SFX_VARIANTS.brass_coin[0]),
          this.loadBuffer(SHOWDOWN_SFX_URLS.war_tie),
        ]);
        if (this.disposed || !this.sfxGain) return;
        const now = ctx.currentTime;
        this.duckMixPocket(0.58, 0.76, -3.0, 1.15, 0.44);
        if (slapL) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: slapL,
            gain: 0.54,
            playbackRate: 0.97,
            pan: -0.28,
            sendToRoomTail: true,
          });
        }
        if (slapR) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: slapR,
            delaySec: 0.026,
            gain: 0.52,
            playbackRate: 1.02,
            pan: 0.28,
            sendToRoomTail: true,
          });
        }
        if (coinBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: coinBuf,
            delaySec: 0.058,
            gain: 0.38,
            playbackRate: 1.0,
            sendToRoomTail: true,
          });
        }
        if (warTieBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: warTieBuf,
            delaySec: 0.095,
            gain: 0.66,
            playbackRate: 1.0,
          });
        }
        return;
      }

      case 'gin': {
        const [thumpBuf, chipBuf, ginWinBuf] = await Promise.all([
          this.loadBuffer(SFX_VARIANTS.book_thump[0]),
          this.loadBuffer(this.pickVariantUrl('chip_clink', SFX_VARIANTS.chip_clink)),
          this.loadBuffer(SHOWDOWN_SFX_URLS.gin),
        ]);
        if (this.disposed || !this.sfxGain) return;
        const now = ctx.currentTime;
        this.duckMixPocket(0.40, 0.62, -3.8, 1.45, 0.50);
        if (thumpBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: thumpBuf,
            gain: 0.50,
            playbackRate: 1.03,
            pan: -0.10,
            sendToRoomTail: true,
          });
        }
        if (chipBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: chipBuf,
            delaySec: 0.024,
            gain: 0.38,
            playbackRate: 1.06,
            pan: 0.14,
            sendToRoomTail: true,
          });
        }
        if (ginWinBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: ginWinBuf,
            delaySec: 0.062,
            gain: 0.72,
            playbackRate: 1.0,
          });
        }
        return;
      }

      case 'undercut': {
        const [snapBuf, chipBuf, twistBuf] = await Promise.all([
          this.loadBuffer(this.pickVariantUrl('card_snap', SFX_VARIANTS.card_snap)),
          this.loadBuffer(this.pickVariantUrl('chip_clink', SFX_VARIANTS.chip_clink)),
          this.loadBuffer(SHOWDOWN_SFX_URLS.undercut),
        ]);
        if (this.disposed || !this.sfxGain) return;
        const now = ctx.currentTime;
        this.duckMixPocket(0.42, 0.64, -3.8, 1.30, 0.48);
        if (snapBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: snapBuf,
            gain: 0.50,
            playbackRate: 1.08,
            pan: -0.22,
            sendToRoomTail: true,
          });
        }
        if (chipBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: chipBuf,
            delaySec: 0.048,
            gain: 0.40,
            playbackRate: 1.04,
            pan: 0.22,
            sendToRoomTail: true,
          });
        }
        if (twistBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: twistBuf,
            delaySec: 0.082,
            gain: 0.68,
            playbackRate: 1.0,
          });
        }
        return;
      }

      case 'shoot_moon': {
        const [thumpBuf, riffleBuf, fanfareBuf] = await Promise.all([
          this.loadBuffer(SFX_VARIANTS.book_thump[0]),
          this.loadBuffer(SFX_VARIANTS.card_riffle[0]),
          this.loadBuffer(SFX_VARIANTS.cap_fanfare[0]),
        ]);
        if (this.disposed || !this.sfxGain) return;
        const now = ctx.currentTime;
        this.duckMixPocket(0.38, 0.60, -4.0, 1.75, 0.54);
        if (thumpBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: thumpBuf,
            gain: 0.50,
            playbackRate: 0.94,
            sendToRoomTail: true,
          });
        }
        if (riffleBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: riffleBuf,
            delaySec: 0.022,
            gain: 0.32,
            playbackRate: 1.05,
            maxDurationSec: 0.34,
            sendToRoomTail: true,
          });
        }
        if (fanfareBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: fanfareBuf,
            delaySec: 0.135,
            gain: 0.70,
            playbackRate: 1.0,
          });
        }
        return;
      }

      case 'queen_spades': {
        const [slateSlapBuf, snapBuf, qSpadeShockBuf] = await Promise.all([
          this.loadBuffer(SURFACE_FOLEY_URLS.polished_slate.slap[0]),
          this.loadBuffer(this.pickVariantUrl('card_snap', SFX_VARIANTS.card_snap)),
          this.loadBuffer(MICRO_WIN_SFX_URLS.qspade),
        ]);
        if (this.disposed || !this.sfxGain) return;
        const now = ctx.currentTime;
        this.duckMixPocket(0.40, 0.62, -4.0, 1.35, 0.48);
        if (slateSlapBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: slateSlapBuf,
            gain: 0.54,
            playbackRate: 0.94,
            sendToRoomTail: true,
          });
        }
        if (snapBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: snapBuf,
            delaySec: 0.018,
            gain: 0.36,
            playbackRate: 0.92,
            pan: -0.12,
            sendToRoomTail: true,
          });
        }
        if (qSpadeShockBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: qSpadeShockBuf,
            delaySec: 0.042,
            gain: 0.70,
            playbackRate: 1.0,
          });
        }
        return;
      }

      case 'hook_win': {
        const [coinBuf, chipBuf, warmHookBuf] = await Promise.all([
          this.loadBuffer(SFX_VARIANTS.brass_coin[0]),
          this.loadBuffer(this.pickVariantUrl('chip_clink', SFX_VARIANTS.chip_clink)),
          this.loadBuffer(SFX_VARIANTS.hook_win[0]),
        ]);
        if (this.disposed || !this.sfxGain) return;
        const now = ctx.currentTime;
        this.duckMixPocket(0.60, 0.78, -2.8, 1.10, 0.42);
        if (coinBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: coinBuf,
            gain: 0.44,
            playbackRate: 1.0,
            pan: -0.18,
            sendToRoomTail: true,
          });
        }
        if (chipBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: chipBuf,
            delaySec: 0.036,
            gain: 0.40,
            playbackRate: 1.02,
            pan: 0.20,
            sendToRoomTail: true,
          });
        }
        if (warmHookBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: warmHookBuf,
            delaySec: 0.082,
            gain: 0.66,
            playbackRate: 1.0,
          });
        }
        return;
      }

      case 'hand_win':
      case 'match_win': {
        const isMatch = moment === 'match_win';
        const [tapBuf, pencilBuf, ceremonyBuf] = await Promise.all([
          this.loadBuffer(SFX_VARIANTS.felt_tap[0]),
          this.loadBuffer(SFX_VARIANTS.scorepad_pencil[0]),
          this.loadBuffer(this.pickVictoryCeremonyUrl(isMatch)),
        ]);
        if (this.disposed || !this.sfxGain) return;
        const now = ctx.currentTime;
        this.duckMixPocket(isMatch ? 0.36 : 0.48, 0.64, -3.6, isMatch ? 2.40 : 1.95, 0.55);
        if (tapBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: tapBuf,
            gain: 0.38,
            playbackRate: 1.02,
            pan: -0.12,
            lowpassHz: 14500,
            sendToRoomTail: true,
          });
        }
        if (pencilBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: pencilBuf,
            delaySec: 0.032,
            gain: 0.38,
            playbackRate: 1.0,
            pan: 0.16,
            lowpassHz: 15000,
            sendToRoomTail: true,
          });
        }
        if (ceremonyBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: ceremonyBuf,
            delaySec: 0.090,
            gain: isMatch ? 0.84 : 0.72,
            playbackRate: 1.0,
          });
        }
        if (isMatch && this.isStudioCrowdEnabled()) {
          void this.playBroadcastCrowdReaction('applause', 0.85);
        }
        return;
      }

      case 'hand_push': {
        const [tapBuf, pushBuf] = await Promise.all([
          this.loadBuffer(SFX_VARIANTS.felt_tap[0]),
          this.loadBuffer(NORTH_STAR_BROADCAST_SFX_URLS.handPushCadence).then(
            (b) => b ?? this.loadBuffer(SFX_VARIANTS.hook_call[0]),
          ),
        ]);
        if (this.disposed || !this.sfxGain) return;
        const now = ctx.currentTime;
        this.duckMixPocket(0.68, 0.82, -2.0, 1.05, 0.40);
        if (tapBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: tapBuf,
            gain: 0.36,
            playbackRate: 0.98,
            pan: -0.08,
            lowpassHz: 14500,
            sendToRoomTail: true,
          });
        }
        if (pushBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: pushBuf,
            delaySec: 0.045,
            gain: 0.68,
            playbackRate: 1.0,
          });
        }
        return;
      }

      case 'hand_loss':
      case 'match_loss': {
        this.autoMicroWinComboStep = 0;
        this.lastAutoMicroWinAtMs = -Infinity;
        const isMatchLoss = moment === 'match_loss';
        const lossUrl =
          SHOWDOWN_LOSS_VARIANTS[this.lossCadenceCursor % SHOWDOWN_LOSS_VARIANTS.length] ??
          SHOWDOWN_SFX_URLS.hand_loss;
        this.lossCadenceCursor = (this.lossCadenceCursor + 1) % SHOWDOWN_LOSS_VARIANTS.length;
        const [tapBuf, slideBuf, lossCadenceBuf] = await Promise.all([
          this.loadBuffer(SFX_VARIANTS.felt_tap[0]),
          this.loadBuffer(SFX_VARIANTS.card_slide[0]),
          this.loadBuffer(lossUrl),
        ]);
        if (this.disposed || !this.sfxGain) return;
        const now = ctx.currentTime;
        this.duckMixPocket(isMatchLoss ? 0.44 : 0.56, 0.70, -3.2, isMatchLoss ? 1.75 : 1.40, 0.48);
        if (tapBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: tapBuf,
            gain: 0.34,
            playbackRate: 0.90,
            pan: -0.10,
            lowpassHz: 14000,
            sendToRoomTail: true,
          });
        }
        if (slideBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: slideBuf,
            delaySec: 0.036,
            gain: 0.30,
            playbackRate: 0.94,
            pan: 0.14,
            lowpassHz: 14500,
            sendToRoomTail: true,
          });
        }
        if (lossCadenceBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: lossCadenceBuf,
            delaySec: 0.080,
            gain: isMatchLoss ? 0.88 : 0.78,
            playbackRate: isMatchLoss ? 0.96 : 1.0,
          });
        }
        if (isMatchLoss && this.isStudioCrowdEnabled()) {
          void this.playBroadcastCrowdReaction('gasp', 0.70);
        }
        return;
      }
    }
  }

  public async preloadCore(): Promise<void> {
    if (this.disposed) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    // Preload lightweight short SFX + active venue surface foley + micro-wins + active world ambience
    // (music streams via <audio> in 0 MB PCM!)
    const offline = isBrowserOffline();
    const ambUrl = offline ? './audio/ambience/park_bench.mp3' : WORLD_AMBIENCE_URLS[this.worldId];
    const activeSurface = this.resolveActiveSurface();
    const surfaceBank = SURFACE_FOLEY_URLS[activeSurface] ?? SURFACE_FOLEY_URLS.wood_plank;
    const urls = offline
      ? Array.from(OFFLINE_PRECACHED_SFX_URLS)
      : Array.from(
          new Set(
            [
              ...SFX_VARIANTS.ui_click,
              ...SFX_VARIANTS.card_slide,
              ...SFX_VARIANTS.card_snap,
              ...SFX_VARIANTS.felt_tap,
              ...SFX_VARIANTS.book_thump,
              SFX_VARIANTS.card_riffle[0],
              ...surfaceBank.slap,
              ...surfaceBank.slide,
              ...HAND_SCRUB_TICK_URLS,
              ...Object.values(MENU_UI_SFX_URLS),
              ...WAR_ESCALATION_URLS.burn,
              WAR_ESCALATION_URLS.flip,
              WAR_ESCALATION_URLS.royalShimmer,
              ...Object.values(MICRO_WIN_SFX_URLS),
              BROADCAST_MICRO_FOLEY_URLS.table_cam_whoosh,
            ].filter((u): u is string => Boolean(u)),
          ),
        );

    await Promise.all([
      ...urls.map((url) => this.loadBuffer(url)),
      ambUrl ? this.loadCompressedOrWavBuffer(ambUrl) : Promise.resolve(null),
    ]);
  }

  /**
   * Stage 4 Permanent Zero-Voice Contract: strict silent no-op (zero voice files exist or load).
   */
  public async preloadMascotVoices(_mascotIds: readonly MascotId[]): Promise<void> {
    return;
  }

  private warmVenueSurfaceFoley(worldId: WorldId): void {
    if (this.disposed || isBrowserOffline() || !this.ctx) return;
    const surface = getWorldDef(worldId).audioSurfaceTag;
    const bank = SURFACE_FOLEY_URLS[surface];
    if (!bank) return;
    for (const u of [...bank.slap, ...bank.slide]) {
      if (!this.bufferCache.has(u)) {
        void this.loadBuffer(u);
      }
    }
  }

  private arePartnerChimesEnabled(): boolean {
    return this.settings.partnerChimes !== false;
  }

  public getVoiceChatterLevel(): VoiceChatterLevel {
    return 'off';
  }

  public setVoiceChatterLevel(_level: VoiceChatterLevel): void {
    // Stage 4 Permanent Zero-Voice Contract: character voices are permanently disabled.
    this.stopActiveAnimalVoices();
  }

  public getCameraAudioPerspective(): CameraAudioPerspective {
    return this.cameraPerspective;
  }

  /**
   * Phase-2 Two-Tier Straight-On `0°` Iso-Cam vs. Overhead Felt Perspective Audio Mix:
   * - `iso_0deg`: lifts close-mic vocal bus (+1.7 dB), tucks music/room tail for intimate clarity,
   *   and fires optional Beat-2 spoken tank line when `thinkingTier === 'tank'`.
   * - `overhead_felt`: lifts tabletop linen/clay/card foley clarity (+1.2 dB) + clean cut micro-shift.
   * Strictly `0.0000` leak in Own Music Mode!
   */
  public setCameraPerspectiveMix(
    perspective: CameraAudioPerspective,
    opts?: CameraPerspectiveMixOptions,
  ): void {
    if (this.disposed) return;
    const prev = this.cameraPerspective;
    const changed = prev !== perspective;
    this.cameraPerspective = perspective;

    const rampSec = clampRange((opts?.transitionMs ?? 120) / 1000, 0.04, 0.45);
    this.ensureContext();
    this.applyBroadcastMixTargets(rampSec);

    if (this.animalVoiceBus && this.ctx) {
      const voiceGainTarget =
        perspective === 'iso_0deg'
          ? 1.22
          : perspective === 'wide_establish'
            ? 0.90
            : 1.0;
      this.rampParam(this.animalVoiceBus.gain, voiceGainTarget, rampSec, false);
    }

    // Subtle zero-fatigue perspective cut micro-shift (680ms cooldown prevents tick spam during frequent Stage 4 PiP/Split cuts!)
    if (changed && this.settings.sfxVolume > 0.001) {
      const nowMs = nowPerfMs();
      if (nowMs - this.lastCameraPerspectiveTickAtMs >= 680) {
        this.lastCameraPerspectiveTickAtMs = nowMs;
        if (perspective === 'iso_0deg' || perspective === 'split_multi') {
          void this.playBroadcastCamCutClick();
        } else if (perspective === 'overhead_felt') {
          void this.playMicroTactileTick('table_cam_lock');
        }
      }
    }
  }

  /**
   * Stage 4 Permanent Zero-Voice Contract: strict silent no-op (`0` talking/speech plays).
   */
  public async playSpokenCall(
    _mascotId: MascotId,
    _intent: SpokenCallIntent,
    _seatCompass?: AnySeatCompass,
  ): Promise<void> {
    return;
  }

  /**
   * Stage 4 Permanent Zero-Voice Contract: strict silent no-op (`0` vocal/grunt plays).
   */
  public async playAnimalVocal(
    _mascotId: MascotId,
    _mood: AnimalVocalMood,
    _seatCompass?: AnySeatCompass,
  ): Promise<void> {
    return;
  }

  /** Legacy alias — strict silent no-op under Stage 4 Permanent Zero-Voice Contract. */
  public async playAnimalVoice(
    _mascotId: MascotId,
    _mood: AnimalVocalMood,
    _seatCompass?: AnySeatCompass,
  ): Promise<void> {
    return;
  }

  /**
   * Stage 4 Permanent Zero-Voice Contract: returns `0` (zero jaw talk-bounce audio).
   */
  public getActiveVocalEnvelope(_mascotOrSeatId?: MascotId | string): number {
    return 0;
  }

  /**
   * Stage 4 Permanent Zero-Voice Contract: zeroes bands & returns `false`.
   */
  public getVoiceWaveformBands(outBands: Float32Array, _mascotOrSeatId?: MascotId | string): boolean {
    if (outBands.length > 0) outBands.fill(0);
    return false;
  }

  public getActiveSpeakingMascot(): MascotId | null {
    return null;
  }

  /**
   * Computes an alternating ±0.18..maxSemitones playbackRate jitter so back-to-back
   * character emotes and repeated card/chip hits never sound mechanically identical.
   */
  private nextAntiRepeatPitchRate(key: string, maxSemitones = 0.45): number {
    const prevSign = this.lastMicroPitchSign.get(key) ?? (Math.random() < 0.5 ? -1 : 1);
    const sign: 1 | -1 = prevSign === 1 ? -1 : 1;
    this.lastMicroPitchSign.set(key, sign);
    const minSemi = Math.min(0.18, maxSemitones * 0.45);
    const semi = sign * (minSemi + Math.random() * Math.max(0.01, maxSemitones - minSemi));
    return Math.pow(2, semi / 12);
  }

  /**
   * Computes a subtle ±5.5% alternating human touch velocity multiplier so repeated
   * card snaps, slides, chip clinks & check taps feel organic rather than mechanical.
   */
  private nextOrganicVelocityGain(key: string): number {
    const prevSign = this.lastMicroPitchSign.get(key) ?? (Math.random() < 0.5 ? -1 : 1);
    const sign: 1 | -1 = prevSign === 1 ? -1 : 1;
    this.lastMicroPitchSign.set(key, sign);
    const delta = 0.022 + Math.random() * 0.033;
    return clampRange(1 + sign * delta, 0.94, 1.055);
  }

  /**
   * Plays any of the 10 mascot chamber chimes (including `peacock` and `chameleon`)
   * with optional seat panning and partner-chime gating.
   */
  public async playMascotChime(mascotId: MascotId, seatCompass?: AnySeatCompass): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    if (!this.arePartnerChimesEnabled()) return;

    const url = MASCOT_CHIME_URLS[mascotId];
    if (!url) return;

    const nowMs = nowPerfMs();
    if (nowMs - this.lastMascotMotifAtMs < MASCOT_MOTIF_COOLDOWN_MS) return;
    // Never fire a musical mascot chime within 2.0s of an active spoken character line
    if (nowMs - this.lastTableSpokenAtMs < 2000) return;
    const prevMascotMotifAtMs = this.lastMascotMotifAtMs;
    this.lastMascotMotifAtMs = nowMs;

    const rollbackCooldown = () => {
      if (this.lastMascotMotifAtMs === nowMs) {
        this.lastMascotMotifAtMs = prevMascotMotifAtMs;
      }
    };

    const ctx = await this.ensureRunningSfxContext();
    if (!ctx || !this.sfxGain || this.disposed) {
      rollbackCooldown();
      return;
    }
    const buffer = await this.loadBuffer(url);
    if (
      !buffer ||
      this.disposed ||
      !this.sfxGain ||
      this.settings.sfxVolume <= 0.001 ||
      !this.arePartnerChimesEnabled()
    ) {
      rollbackCooldown();
      return;
    }

    if (this.activeMascotChimeVoices.size >= MAX_CONCURRENT_MASCOT_CHIMES) {
      this.stopActiveMascotChimes();
    }
    const holdSec = clampRange((buffer.duration || 0.65) * 0.85, 0.28, 1.05);
    this.duckMixPocket(0.74, 0.84, -2.0, holdSec, 0.38);
    this.scheduleLayeredBuffer(ctx, ctx.currentTime, {
      buffer,
      gain: this.activeAnimalVoices.size > 0 ? 0.28 : 0.64,
      playbackRate: this.nextAntiRepeatPitchRate(`chime:${mascotId}`, 0.38),
      pan: getSeatCompassPan(seatCompass),
      alwaysCreatePanner: Boolean(seatCompass),
      trackMascotChime: true,
    });
  }

  /**
   * Smoothly ducks chamber music (-6 to -8 dB) with a warm lowpass filter, brings up
   * close-mic room ambience focus on high broadcast tension (>= 0.60), and optionally syncs
   * discrete acoustic heartbeat scheduling to Gameplay's live `heartRateBpm` (54-162 BPM).
   * Strictly zero-leak when `ownMusicMode` is enabled.
   */
  public setBroadcastTensionMix(tension01: number, durationMs = 450, heartRateBpm?: number): void {
    if (this.disposed) return;
    const rampSec = clampRange(durationMs, 40, 4000) / 1000;
    if (this.settings.ownMusicMode) {
      this.tensionLevel01 = clamp01(tension01);
      this.stopTensionPulseImmediate();
      this.stopTensionHeartbeatBpmImmediate();
      return;
    }
    // Stage 5 (#6 Kill Go Fish Endgame Splotchy Audio): Casual parlor games NEVER muffle music,
    // NEVER layer ominous contrabass horror drones, and NEVER spam heartbeat thumps!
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

  /**
   * Stage 5 C4 Pillar 1 — CLUTCH MODE Audio:
   * Gently ducks lounge music (-4 dB / 2.4 kHz lowpass) & brings up warm bowed upright-bass
   * `tension_pulse` underneath deciding moments across all 8 games (`0.0000` leak in Own Music Mode!).
   */
  public setClutchMode(level01: number): void {
    if (this.disposed) return;
    const clamped = Number.isFinite(level01) ? clamp01(level01) : 0;
    this.clutchModeLevel01 = clamped;
    if (this.settings.ownMusicMode) {
      this.stopTensionPulseImmediate();
      return;
    }
    this.ensureContext();
    this.applyBroadcastMixTargets(0.32);
    this.syncTensionPulseLayer(0.32);
  }

  /**
   * Stage 5 C4 Pillar 1 — Bass-Weighted Deciding Card Snap:
   * Crisp <5ms heavy linen card snap + cedar thud + tight concert timpani chest anchor
   * firing right after the 240ms Clutch Mode pre-reveal silence drop (real acoustic foley, ZERO synth!).
   */
  public async playClutchCardSnap(): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const nowMs = nowPerfMs();
    if (nowMs - this.lastClutchCardSnapAtMs < 180) return;
    this.lastClutchCardSnapAtMs = nowMs;

    const ctx = await this.ensureRunningSfxContext();
    if (!ctx || !this.sfxGain || this.disposed) return;
    const buf = await this.loadBuffer(SUPERSTAR_WAVE_SFX_URLS.clutchCardSnap);
    if (!buf || this.disposed || !this.sfxGain) return;

    this.duckMixPocket(0.56, 0.72, -2.8, 0.55, 0.34);
    this.scheduleLayeredBuffer(ctx, ctx.currentTime, {
      buffer: buf,
      gain: 0.94,
      playbackRate: 1.0,
      sendToRoomTail: true,
    });
  }

  /**
   * Stage 5 C4 Pillar 3 — Hot Streak Escalating Fanfare (`1.5x -> 2x -> 3x`):
   * Real live U.S. Army Blues big-band brass & antique coin flourish ascending across
   * a pure Balatro Major triad ladder (`+0 st -> +2 st -> +4 st`) paired with weighty clay chips!
   */
  public async playHotStreakFanfare(multiplier: number): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const safeMult = Number.isFinite(multiplier) ? multiplier : 1.5;
    if (safeMult < 1.25) return;
    const nowMs = nowPerfMs();
    if (nowMs - this.lastHotStreakFanfareAtMs < 260) return;
    this.lastHotStreakFanfareAtMs = nowMs;

    const ctx = await this.ensureRunningSfxContext();
    if (!ctx || !this.sfxGain || this.disposed) return;

    const tier = safeMult >= 2.75 ? 2 : safeMult >= 1.85 ? 1 : 0;
    const semis = tier === 2 ? 4 : tier === 1 ? 2 : 0;
    const playbackRate = Math.pow(2, semis / 12);
    const chipUrl = tier === 2 ? SFX_VARIANTS.chip_all_in_shove[0] : SFX_VARIANTS.chip_stack_push[0];

    const [fanfareBuf, chipBuf] = await Promise.all([
      this.loadBuffer(SUPERSTAR_WAVE_SFX_URLS.hotStreakFanfare),
      this.loadBuffer(chipUrl),
    ]);
    if (this.disposed || !this.sfxGain) return;

    const now = ctx.currentTime;
    // Sample-accurate Beat-2 anti-collision guard: if a Hand Win ceremony JUST fired (< 720ms ago),
    // cleanly land the escalating Hot Streak brass flourish right behind Beat 1 instead of crashing at 0ms!
    const msSinceWinOutcome = nowMs - this.lastHandOutcomeWinAtMs;
    const beat2DelaySec =
      msSinceWinOutcome >= 0 && msSinceWinOutcome < 720
        ? Math.max(0.18, (740 - msSinceWinOutcome) / 1000)
        : 0;
    this.duckMixPocket(tier === 2 ? 0.48 : 0.56, 0.72, -3.0, 1.35 + beat2DelaySec, 0.44);
    if (chipBuf) {
      this.scheduleLayeredBuffer(ctx, now, {
        buffer: chipBuf,
        delaySec: beat2DelaySec,
        gain: tier === 2 ? 0.58 : 0.46,
        playbackRate: 1.0 + tier * 0.03,
        sendToRoomTail: true,
      });
    }
    if (fanfareBuf) {
      this.scheduleLayeredBuffer(ctx, now, {
        buffer: fanfareBuf,
        delaySec: beat2DelaySec + 0.028,
        gain: tier === 2 ? 0.88 : tier === 1 ? 0.82 : 0.76,
        playbackRate,
      });
    }
    if (tier === 2 && this.isStudioCrowdEnabled()) {
      void this.playBroadcastCrowdReaction('applause', 0.75);
    }
  }

  /**
   * Stage 5 C4 Pillar 4 — Silent 1-Tap Physical Player Table-Emote Foley (ZERO VOICES!):
   * - `tap_felt`: Real mahogany/cedar double wood-knuckle knock (`poker_check_tap` round-robin)
   * - `tip_hat`: Silky close-mic felt brim brush + soft wood/cuff settle (`emote_tip_hat.mp3`)
   * - `bluff_stare`: Deadpan dry live concert quartet pizzicato low bass pluck (`emote_bluff_stare.mp3`)
   * - `chip_riffle`: Authentic 14g Paulson ceramic clay chip riffle (`chip_riffle.mp3`)
   */
  public async playPlayerTableEmoteFoley(emote: PlayerTableEmoteId): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const nowMs = nowPerfMs();
    if (nowMs - this.lastPlayerEmoteFoleyAtMs < 320) return;
    this.lastPlayerEmoteFoleyAtMs = nowMs;

    const ctx = await this.ensureRunningSfxContext();
    if (!ctx || !this.sfxGain || this.disposed) return;

    let url: string;
    let gain = 0.86;
    let pitchRate = 1.0;
    let sendToRoom = true;
    switch (emote) {
      case 'tap_felt':
        url = this.pickVariantUrl('poker_check_tap', SFX_VARIANTS.poker_check_tap);
        gain = 0.88;
        pitchRate = this.nextAntiRepeatPitchRate('emote:tap_felt', 0.35);
        break;
      case 'tip_hat':
        url = SUPERSTAR_WAVE_SFX_URLS.emoteTipHat;
        gain = 0.86;
        pitchRate = this.nextAntiRepeatPitchRate('emote:tip_hat', 0.25);
        break;
      case 'bluff_stare':
        url = SUPERSTAR_WAVE_SFX_URLS.emoteBluffStare;
        gain = 0.88;
        pitchRate = this.nextAntiRepeatPitchRate('emote:bluff_stare', 0.22);
        sendToRoom = false;
        break;
      case 'chip_riffle':
        url = BROADCAST_MICRO_FOLEY_URLS.chip_riffle;
        gain = 0.88;
        pitchRate = this.nextAntiRepeatPitchRate('emote:chip_riffle', 0.30);
        break;
      default:
        return;
    }

    const buf = await this.loadBuffer(url);
    if (!buf || this.disposed || !this.sfxGain) return;
    if (emote === 'bluff_stare') {
      this.duckMixPocket(0.84, 0.90, -1.5, 0.55, 0.30);
    }
    this.scheduleLayeredBuffer(ctx, ctx.currentTime, {
      buffer: buf,
      gain,
      playbackRate: pitchRate,
      pan: 0,
      sendToRoomTail: sendToRoom,
    });
  }

  /**
   * Drives a restrained, strictly monophonic discrete acoustic heartbeat pulse scheduler
   * for high-stakes Casino climax moments (`poker_holdem`, `blackjack`; clamped <= 115 BPM
   * so it NEVER buzzes or machine-guns). Completely suppressed in casual parlor games & Own Music Mode.
   */
  public setTensionHeartbeatBpm(bpm: number | null, mode: BroadcastTensionMode = 'neutral'): void {
    if (this.disposed) return;
    if (
      this.isCasualParlorGame() ||
      bpm === null ||
      !Number.isFinite(bpm) ||
      bpm <= 0 ||
      this.settings.ownMusicMode
    ) {
      this.stopTensionHeartbeatBpmImmediate();
      return;
    }
    const clampedBpm = clampRange(Math.round(bpm), 54, 115);
    const wasActive = this.tensionHeartbeatBpm !== null && this.tensionHeartbeatTimer !== null;
    this.tensionHeartbeatBpm = clampedBpm;
    this.tensionHeartbeatMode = mode;
    if (!wasActive) {
      this.fireDiscreteTensionHeartbeatTick();
    }
  }

  private stopActiveSingleHeartbeatVoice(): void {
    if (!this.activeSingleHeartbeatVoice) return;
    const prev = this.activeSingleHeartbeatVoice;
    this.activeSingleHeartbeatVoice = null;
    try {
      prev.source.stop();
    } catch {
      // Ignore already stopped
    }
    try {
      prev.source.disconnect();
      prev.gainNode.disconnect();
    } catch {
      // Ignore already disconnected
    }
  }

  private stopTensionHeartbeatBpmImmediate(): void {
    this.tensionHeartbeatBpm = null;
    this.tensionHeartbeatMode = 'neutral';
    if (this.tensionHeartbeatTimer !== null) {
      clearTimeout(this.tensionHeartbeatTimer);
      this.cleanupTimers.delete(this.tensionHeartbeatTimer);
      this.tensionHeartbeatTimer = null;
    }
    this.stopActiveSingleHeartbeatVoice();
  }

  private fireDiscreteTensionHeartbeatTick(): void {
    if (
      this.disposed ||
      this.isCasualParlorGame() ||
      this.stareDownActive ||
      this.tensionHeartbeatBpm === null ||
      this.settings.ownMusicMode ||
      this.musicPaused ||
      this.masterMuted ||
      this.isBackgroundSuspended
    ) {
      this.tensionHeartbeatTimer = null;
      return;
    }
    const bpm = this.tensionHeartbeatBpm;
    const intervalMs = Math.round(clampRange(60000 / bpm, 520, 1150));

    if (!this.silenceDropActive && !this.stareDownActive && this.unlocked && this.settings.sfxVolume > 0.001) {
      void this.playSingleAcousticHeartbeatPulse(bpm, this.tensionHeartbeatMode);
    }

    const timer = setTimeout(() => {
      this.cleanupTimers.delete(timer);
      if (this.tensionHeartbeatTimer === timer) {
        this.tensionHeartbeatTimer = null;
      }
      this.fireDiscreteTensionHeartbeatTick();
    }, intervalMs);
    this.tensionHeartbeatTimer = timer;
    this.cleanupTimers.add(timer);
  }

  private async playSingleAcousticHeartbeatPulse(bpm: number, mode: BroadcastTensionMode): Promise<void> {
    if (
      this.disposed ||
      this.isCasualParlorGame() ||
      this.settings.ownMusicMode ||
      this.silenceDropActive ||
      this.masterMuted
    ) {
      return;
    }
    const ctx = await this.ensureRunningSfxContext();
    if (!ctx || !this.sfxGain || this.disposed || this.silenceDropActive || this.isCasualParlorGame()) return;
    const buf =
      (await this.loadBuffer(GRAND_SLAM_CASINO_SFX_URLS.staredownHeartbeat)) ??
      (await this.loadBuffer(DYNAMIC_AMBIENCE_URLS.tension_pulse));
    if (!buf || this.disposed || !this.sfxGain || this.silenceDropActive || this.isCasualParlorGame() || this.stareDownActive) return;

    // Strictly monophonic: never stack overlapping heartbeat thumps!
    this.stopActiveSingleHeartbeatVoice();
    if (!this.canSpawnTransientHardwareNode('normal')) return;

    const intensity01 = clamp01((bpm - 64) / 52);
    const modeBoost = mode === 'poker_allin' ? 1.08 : 1.0;
    const gainVal = clampRange((0.18 + 0.12 * intensity01) * modeBoost, 0.16, 0.32);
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
      if (this.activeSingleHeartbeatVoice === handle) {
        this.activeSingleHeartbeatVoice = null;
      }
      try {
        source.disconnect();
        voiceGain.disconnect();
      } catch {
        // Ignore
      }
    };
    this.trackHardwareSourceNode(source);
    source.start(now);
    if (typeof source.stop === 'function') {
      source.stop(now + maxDur + 0.004);
    }
  }

  /**
   * Toggle restrained studio audience murmurs/gasps/applause (`09` televised main-event energy).
   * Always honors `masterMuted`, `sfxVolume`, `partnerChimes`, and `ownMusicMode` zero-leak.
   */
  public setStudioCrowdEnabled(enabled: boolean): void {
    this.studioCrowdEnabled = Boolean(enabled);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('the_classics_studio_crowd_v1', this.studioCrowdEnabled ? '1' : '0');
      }
    } catch {
      // Ignore storage errors in sandboxed contexts
    }
  }

  public isStudioCrowdEnabled(): boolean {
    return this.studioCrowdEnabled;
  }

  /**
   * Deadpan ESPN / WSOP sports-network broadcast punctuation stingers for Split-Screen Showdowns
   * (`05` Poker All-In, `06` Old Maid Final-2, War Tie Clash), tight camera cuts (`07`),
   * and Go Fish ask banners. Strictly `0.0000` leak in `ownMusicMode`.
   */
  public async playBroadcastSplitScreenStinger(kind: BroadcastSplitScreenKind): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const nowMs = nowPerfMs();
    // Stage 6 Anti-Collision: During live Go Fish, `playGoFishBeat('ask')` (`gofish_ask_knock.mp3`)
    // owns Beat 1 cleanly — prevent BroadcastDirector PiP ask banners from double-firing `tv_ask_sting.mp3`!
    if (
      kind === 'gofish_ask' &&
      (this.activeGameId === 'go_fish' ||
        nowMs - (this.lastGoFishBeatAtMs.get('ask') ?? -Infinity) < 900)
    ) {
      return;
    }
    if (nowMs - this.lastSplitScreenStingerAtMs < 180) return;
    this.lastSplitScreenStingerAtMs = nowMs;

    const ctx = await this.ensureRunningSfxContext();
    if (!ctx || !this.sfxGain || this.disposed) return;

    const style = this.activeBroadcastStyle;
    const isNoir = style === 'high_stakes_noir' || style === 'late_night_cinema';
    const isPrestige =
      style === 'championship_split_duel' ||
      style === 'grand_slam_invitational' ||
      style === 'tabletop_overhead_tactical';
    const slamAlt = (this.splitScreenSlamCounter++ % 2) === 1;
    const warBell = (this.warClashCounter++ % 2) === 0;
    const camClick = (this.camCutCounter++ % 2) === 0;

    const primaryUrlByKind: Record<BroadcastSplitScreenKind, string> = {
      poker_allin:
        isNoir && slamAlt
          ? NORTH_STAR_BROADCAST_SFX_URLS.bumperNoir
          : slamAlt
            ? NORTH_STAR_BROADCAST_SFX_URLS.splitScreenSlamAlt
            : NORTH_STAR_BROADCAST_SFX_URLS.splitScreenSlam,
      old_maid_final:
        isNoir
          ? NORTH_STAR_BROADCAST_SFX_URLS.bumperNoir
          : isPrestige
            ? NORTH_STAR_BROADCAST_SFX_URLS.bumperPrestige
            : NORTH_STAR_BROADCAST_SFX_URLS.matchPointCrest,
      war_clash: warBell
        ? NORTH_STAR_BROADCAST_SFX_URLS.fightBellClash
        : SHOWDOWN_SFX_URLS.war_tie,
      gofish_ask: NORTH_STAR_BROADCAST_SFX_URLS.askSting,
      camera_cut: camClick
        ? NORTH_STAR_BROADCAST_SFX_URLS.camCutClick
        : BROADCAST_MICRO_FOLEY_URLS.table_cam_whoosh,
      match_point:
        isPrestige
          ? NORTH_STAR_BROADCAST_SFX_URLS.bumperPrestige
          : NORTH_STAR_BROADCAST_SFX_URLS.matchPointCrest,
    };
    const fallbackUrlByKind: Record<BroadcastSplitScreenKind, string> = {
      poker_allin: SHOWDOWN_SFX_URLS.war_tie,
      old_maid_final: MICRO_WIN_SFX_URLS.hearts_broken,
      war_clash: SHOWDOWN_SFX_URLS.war_tie,
      gofish_ask: BROADCAST_MICRO_FOLEY_URLS.xray_sting,
      camera_cut: BROADCAST_MICRO_FOLEY_URLS.table_cam_whoosh,
      match_point: SHOWDOWN_SFX_URLS.war_tie,
    };

    const buf =
      (await this.loadBuffer(primaryUrlByKind[kind])) ??
      (await this.loadBuffer(fallbackUrlByKind[kind]));
    if (!buf || this.disposed || !this.sfxGain) return;

    const isMajor = kind === 'poker_allin' || kind === 'old_maid_final' || kind === 'match_point' || kind === 'war_clash';
    if (isMajor) {
      this.duckMixPocket(0.44, 0.66, -3.6, clampRange((buf.duration || 1.1) * 0.88, 0.70, 1.55), 0.44);
    } else {
      this.duckMixPocket(0.74, 0.84, -1.8, clampRange((buf.duration || 0.55) * 0.82, 0.32, 0.80), 0.34);
    }
    this.scheduleLayeredBuffer(ctx, ctx.currentTime, {
      buffer: buf,
      gain: isMajor ? 0.78 : 0.64,
      playbackRate: 1.0,
    });
  }

  /**
   * 4-Network Live-TV Channel Ident & Matchup Intro Bumper (`sports_network_live` / `game_show_primetime`
   * -> blazing BugaBlue brass fanfare; `championship_split_duel` / `tabletop_overhead_tactical`
   * -> Wimbledon-style flute/harp + Debussy prestige chord; `high_stakes_noir` -> velvety Oginiland noir brass).
   * Strictly `0.0000` leak in `ownMusicMode`.
   */
  public async playBroadcastChannelIdent(styleOverride?: BroadcastAudioStyle): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const nowMs = nowPerfMs();
    if (nowMs - this.lastChannelIdentAtMs < 400) return;
    this.lastChannelIdentAtMs = nowMs;

    const ctx = await this.ensureRunningSfxContext();
    if (!ctx || !this.sfxGain || this.disposed) return;

    const style = styleOverride ?? this.activeBroadcastStyle;
    const isNoir = style === 'high_stakes_noir' || style === 'late_night_cinema';
    const isPrestige =
      style === 'championship_split_duel' ||
      style === 'grand_slam_invitational' ||
      style === 'tabletop_overhead_tactical';
    const url = isNoir
      ? NORTH_STAR_BROADCAST_SFX_URLS.bumperNoir
      : isPrestige
        ? NORTH_STAR_BROADCAST_SFX_URLS.bumperPrestige
        : NORTH_STAR_BROADCAST_SFX_URLS.broadcastIntroBrass;

    const buf =
      (await this.loadBuffer(url)) ??
      (await this.loadBuffer(NORTH_STAR_BROADCAST_SFX_URLS.splitScreenSlam));
    if (!buf || this.disposed || !this.sfxGain) return;

    this.duckMixPocket(0.42, 0.65, -3.6, clampRange((buf.duration || 1.65) * 0.88, 1.0, 2.0), 0.46);
    this.scheduleLayeredBuffer(ctx, ctx.currentTime, {
      buffer: buf,
      gain: 0.78,
      playbackRate: 1.0,
    });
  }

  /**
   * Stage 5 (#1 Kill Light-Flash Wipe Sound): Permanently silenced safe no-op!
   * Visual light-flash transitions remain crisp and silent so repeated flashes never fatigue the player.
   */
  public async playBroadcastWipe(_toneOrStyle?: string): Promise<void> {
    return;
  }

  /**
   * Subtle broadcast control-room lower-third graphic reveal micro-tick (stat tickers, rival badges, odds cards).
   * Subtly voices per active TV network style (WSOP weighty brass/wood, Grand Slam crisp ping,
   * Showtime upbeat studio click, Noir warm velvet detent).
   */
  public async playBroadcastLowerThirdTick(styleOverride?: string): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const nowMs = nowPerfMs();
    if (nowMs - this.lastLowerThirdTickAtMs < 120) return;
    this.lastLowerThirdTickAtMs = nowMs;

    const ctx = await this.ensureRunningSfxContext();
    if (!ctx || !this.sfxGain || this.disposed) return;
    const buf =
      (await this.loadBuffer(NORTH_STAR_BROADCAST_SFX_URLS.lowerThirdTick)) ??
      (await this.loadBuffer(MENU_UI_SFX_URLS.toggle_snap));
    if (!buf || this.disposed || !this.sfxGain) return;

    const styleKey = styleOverride ?? this.activeBroadcastStyle;
    const isNoir = styleKey === 'high_stakes_noir' || styleKey === 'late_night_cinema';
    const isGrandSlam =
      styleKey === 'grand_slam_invitational' ||
      styleKey === 'championship_split_duel' ||
      styleKey === 'tabletop_overhead_tactical';
    const isShowtime = styleKey === 'studio_showtime' || styleKey === 'game_show_primetime';
    const styleRate = isNoir ? 0.88 : isShowtime ? 1.12 : isGrandSlam ? 1.07 : 0.97;
    this.scheduleLayeredBuffer(ctx, ctx.currentTime, {
      buffer: buf,
      gain: isNoir ? 0.44 : 0.52,
      playbackRate: this.nextAntiRepeatPitchRate('tv:l3', 0.28) * styleRate,
      lowpassHz: isNoir ? 4400 : 11000,
    });
  }

  /**
   * Upbeat live swinging piano-trio Key-Play / Instant-Replay bumper sting.
   * Accepts optional badge kind (`match_point`, `upset_alert`, `instant_replay_worthy`, etc.)
   * to differentiate Replay vs Match Point vs Upset alerts automatically.
   */
  public async playBroadcastInstantReplaySting(kind?: string): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const nowMs = nowPerfMs();
    if (nowMs - this.lastReplayStingAtMs < 350) return;
    this.lastReplayStingAtMs = nowMs;

    const ctx = await this.ensureRunningSfxContext();
    if (!ctx || !this.sfxGain || this.disposed) return;
    const primaryUrl =
      kind === 'match_point'
        ? NORTH_STAR_BROADCAST_SFX_URLS.matchPointCrest
        : kind === 'upset_alert' || kind === 'trap_sprung'
          ? NORTH_STAR_BROADCAST_SFX_URLS.splitScreenSlamAlt
          : NORTH_STAR_BROADCAST_SFX_URLS.instantReplaySting;
    const buf =
      (await this.loadBuffer(primaryUrl)) ??
      (await this.loadBuffer(NORTH_STAR_BROADCAST_SFX_URLS.askSting));
    if (!buf || this.disposed || !this.sfxGain) return;

    this.duckMixPocket(0.56, 0.74, -2.6, clampRange((buf.duration || 1.2) * 0.85, 0.80, 1.45), 0.40);
    this.scheduleLayeredBuffer(ctx, ctx.currentTime, {
      buffer: buf,
      gain: 0.72,
      playbackRate: 1.0,
    });
  }

  /**
   * Keith-Strachan orchestral string + bass-drum crescendo riser into an optional 200ms pre-reveal vacuum drop.
   * Accepts EITHER normalized `intensity01` (`0..1.5`, e.g. `spotlightDim01`) OR `silenceDropAfterMs` (`>= 200`).
   * Strictly `0.0000` leak in `ownMusicMode` (silently skips musical orchestral bed when user listens to own music).
   */
  public async playBroadcastDramaticRiser(intensityOrSilenceDropMs?: number): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001 || this.settings.ownMusicMode) return;
    const nowMs = nowPerfMs();
    if (nowMs - this.lastDramaticRiserAtMs < 500) return;
    this.lastDramaticRiserAtMs = nowMs;

    const ctx = await this.ensureRunningSfxContext();
    if (!ctx || !this.sfxGain || this.disposed) return;
    const buf = await this.loadBuffer(NORTH_STAR_BROADCAST_SFX_URLS.dramaticRiser);
    if (!buf || this.disposed || !this.sfxGain) return;

    const isIntensity =
      typeof intensityOrSilenceDropMs === 'number' &&
      intensityOrSilenceDropMs > 0 &&
      intensityOrSilenceDropMs <= 1.5;
    const gain = isIntensity
      ? clampRange(0.58 + 0.24 * clamp01(intensityOrSilenceDropMs), 0.52, 0.84)
      : 0.74;

    this.duckMixPocket(0.40, 0.62, -4.0, clampRange((buf.duration || 2.0) * 0.92, 1.4, 2.2), 0.42);
    this.scheduleLayeredBuffer(ctx, ctx.currentTime, {
      buffer: buf,
      gain,
      playbackRate: 1.0,
    });

    if (typeof intensityOrSilenceDropMs === 'number' && intensityOrSilenceDropMs >= 200) {
      const delayMs = Math.round(clampRange(intensityOrSilenceDropMs, 400, 2400));
      const timer = setTimeout(() => {
        this.cleanupTimers.delete(timer);
        if (!this.disposed) {
          this.triggerPreRevealSilenceDrop(200);
        }
      }, delayMs);
      this.cleanupTimers.add(timer);
    }
  }

  /**
   * Direct router for Gameplay's `tvBroadcastDirector.dramaMomentKind` beats
   * (`heater_streak`, `trap_sprung`, `comeback_surge`, `upset_alert`, `match_point`, `instant_replay_worthy`).
   * Zero voices, zero MIDI, full-bandwidth live broadcast punctuation (`0.0000` Own Music leak).
   */
  public async playBroadcastDramaMoment(kind: BroadcastDramaMomentKind): Promise<void> {
    switch (kind) {
      case 'instant_replay_worthy':
        await this.playBroadcastInstantReplaySting();
        return;
      case 'match_point':
        await this.playBroadcastSplitScreenStinger('match_point');
        return;
      case 'trap_sprung':
      case 'upset_alert':
        await this.playBroadcastSplitScreenStinger('poker_allin');
        return;
      case 'heater_streak':
      case 'comeback_surge':
        await this.playBroadcastChannelIdent();
        return;
    }
  }

  private async playBroadcastCamCutClick(): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const ctx = await this.ensureRunningSfxContext();
    if (!ctx || !this.sfxGain || this.disposed) return;
    const buf = await this.loadBuffer(NORTH_STAR_BROADCAST_SFX_URLS.camCutClick);
    if (!buf || this.disposed || !this.sfxGain) {
      void this.playMicroTactileTick('table_cam_lock');
      return;
    }
    this.scheduleLayeredBuffer(ctx, ctx.currentTime, {
      buffer: buf,
      gain: 0.46,
      playbackRate: this.nextAntiRepeatPitchRate('tv:camcut', 0.25),
    });
  }

  /**
   * Restrained Wimbledon / WSOP studio crowd murmur, gasp, or brief polite applause (`09`).
   * Strictly honors `studioCrowdEnabled`, `partnerChimes`, `masterMuted`, and `ownMusicMode` zero-leak.
   */
  public async playBroadcastCrowdReaction(
    kind: BroadcastCrowdReactionKind,
    intensity01 = 0.8,
  ): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001 || this.masterMuted) return;
    if (!this.isStudioCrowdEnabled()) return;
    const nowMs = nowPerfMs();
    if (nowMs - this.lastCrowdReactionAtMs < 240) return;
    this.lastCrowdReactionAtMs = nowMs;

    const ctx = await this.ensureRunningSfxContext();
    if (!ctx || !this.sfxGain || this.disposed) return;

    const urlMap: Record<BroadcastCrowdReactionKind, string> = {
      murmur: NORTH_STAR_BROADCAST_SFX_URLS.crowdMurmur,
      gasp: NORTH_STAR_BROADCAST_SFX_URLS.crowdGasp,
      applause: NORTH_STAR_BROADCAST_SFX_URLS.crowdApplause,
    };
    const buf = await this.loadBuffer(urlMap[kind]);
    if (!buf || this.disposed || !this.sfxGain) return;

    const baseGain = kind === 'murmur' ? 0.34 : kind === 'gasp' ? 0.50 : 0.52;
    const gain = clampRange(baseGain * clampRange(intensity01, 0.35, 1.15), 0.16, 0.64);
    if (kind !== 'murmur') {
      this.duckMixPocket(0.74, 0.84, -1.8, clampRange((buf.duration || 1.1) * 0.78, 0.50, 1.35), 0.38);
    }
    this.scheduleLayeredBuffer(ctx, ctx.currentTime, {
      buffer: buf,
      gain,
      playbackRate: this.nextAntiRepeatPitchRate(`crowd:${kind}`, 0.28),
      lowpassHz: 7500,
    });
  }

  /**
   * Universal Unmistakable Win / Loss / Push / Bust Ceremony Sting across ALL 8 games.
   * Directly accepts Gameplay's `handOutcome.audioCue` (`win_hand`, `loss_hand`, `push_hand`,
   * `win_match`, `loss_match`) and short aliases (`win`, `loss`, `push`, `bust`, `match_win`, `match_loss`).
   */
  public async playHandOutcomeSting(
    outcome: HandOutcomeAudioKind,
    opts?: HandOutcomeStingOptions,
  ): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const nowMs = nowPerfMs();
    if (nowMs - this.lastHandOutcomeAtMs < 180) return;
    this.lastHandOutcomeAtMs = nowMs;

    if (opts?.isNatural21) {
      this.lastHandOutcomeWinAtMs = nowMs;
      await this.play('blackjack_natural_21');
      if (this.isStudioCrowdEnabled()) {
        void this.playBroadcastCrowdReaction('applause', 0.92);
      }
      return;
    }

    const isMatchWin = outcome === 'win_match' || outcome === 'match_win' || Boolean(opts?.isMatchWin);
    const isWin = outcome === 'win_hand' || outcome === 'win' || isMatchWin;
    const isPush = outcome === 'push_hand' || outcome === 'push';
    const isMatchLoss = outcome === 'loss_match' || outcome === 'match_loss';

    if (isWin) {
      this.lastHandOutcomeWinAtMs = nowMs;
      await this.playShowdownStinger(isMatchWin ? 'match_win' : 'hand_win');
      return;
    }

    if (isPush) {
      await this.playShowdownStinger('hand_push');
      return;
    }

    // Loss / Bust / Match Loss — unmistakable dignified minor-cadence resolution!
    await this.playShowdownStinger(isMatchLoss ? 'match_loss' : 'hand_loss');
    if (this.isStudioCrowdEnabled() && !isMatchLoss && outcome === 'bust') {
      void this.playBroadcastCrowdReaction('gasp', 0.72);
    }
  }

  /**
   * Crisp 200ms television pre-reveal vacuum silence drop: ducks chamber music,
   * room ambience, and active BPM heartbeat near-silent immediately before a climax card flip,
   * rebounding smoothly on reveal. Strictly zero-leak in `ownMusicMode`.
   */
  public triggerPreRevealSilenceDrop(silenceMs = 200): void {
    if (this.disposed) return;
    if (this.silenceDropTimer !== null) {
      clearTimeout(this.silenceDropTimer);
      this.cleanupTimers.delete(this.silenceDropTimer);
      this.silenceDropTimer = null;
    }
    if (this.settings.ownMusicMode) {
      this.silenceDropActive = false;
      return;
    }

    const safeSilenceMs = Math.round(clampRange(silenceMs, 140, 500));
    this.silenceDropActive = true;
    this.ensureContext();
    this.applyBroadcastMixTargets(0.024);

    const timer = setTimeout(() => {
      this.cleanupTimers.delete(timer);
      if (this.silenceDropTimer === timer) {
        this.silenceDropTimer = null;
      }
      if (this.disposed) return;
      this.silenceDropActive = false;
      if (!this.settings.ownMusicMode) {
        this.applyBroadcastMixTargets(0.24);
      }
    }, safeSilenceMs);
    this.silenceDropTimer = timer;
    this.cleanupTimers.add(timer);
  }

  /**
   * 180ms acoustic boom-crane camera-switch morph: pulls close-mic SFX down -3 dB,
   * opens overhead venue room ambience +3 dB, and layers a subtle boom-crane whoosh cue.
   * Preserves `ownMusicMode` zero-leak strictly (morphs SFX only when own music is active).
   */
  public setTableCamAudioMorph(active: boolean): void {
    if (this.disposed) return;
    const nextActive = Boolean(active);
    const changed = this.tableCamActive !== nextActive;
    this.tableCamActive = nextActive;

    this.ensureContext();
    this.applyBroadcastMixTargets(0.18);

    if (changed && this.settings.sfxVolume > 0.001) {
      void this.playTableCamWhoosh(nextActive);
    }
  }

  /**
   * Ultra-crisp 15-35ms iPhone-speaker-safe tactile micro-foley with optional additive
   * Android haptic vibration (`navigator.vibrate?.(...)`), strictly honoring `sfxVolume`
   * and `ownMusicMode`.
   */
  public async playMicroTactileTick(kind: MicroTactileTickKind): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;

    const specs: Record<
      MicroTactileTickKind,
      {
        maxDurationSec: number;
        highpassHz: number;
        playbackRate: number;
        gain: number;
        vibrate: number | number[];
      }
    > = {
      peel_mid: {
        maxDurationSec: 0.026,
        highpassHz: 950,
        playbackRate: 1.04,
        gain: 0.42,
        vibrate: 6,
      },
      peel_peak: {
        maxDurationSec: 0.032,
        highpassHz: 1150,
        playbackRate: 1.24,
        gain: 0.56,
        vibrate: 10,
      },
      scrub_detent: {
        maxDurationSec: 0.020,
        highpassHz: 1300,
        playbackRate: 1.35,
        gain: 0.38,
        vibrate: 4,
      },
      snap_commit: {
        maxDurationSec: 0.035,
        highpassHz: 750,
        playbackRate: 0.94,
        gain: 0.62,
        vibrate: 14,
      },
      table_cam_lock: {
        maxDurationSec: 0.030,
        highpassHz: 1050,
        playbackRate: 1.14,
        gain: 0.50,
        vibrate: [8, 18, 10],
      },
    };

    const spec = specs[kind];
    if (!spec) return;

    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(spec.vibrate);
      }
    } catch {
      // Ignore platforms restricting Vibration API
    }

    const ctx = await this.ensureRunningSfxContext();
    if (!ctx || !this.sfxGain || this.disposed) return;

    let buffer = await this.loadBuffer(BROADCAST_MICRO_FOLEY_URLS.peel_tick);
    if (!buffer) {
      buffer = await this.loadBuffer(SFX_VARIANTS.ui_click[0]);
    }
    if (!buffer || this.disposed || !this.sfxGain || this.settings.sfxVolume <= 0.001) return;

    this.scheduleLayeredBuffer(ctx, ctx.currentTime, {
      buffer,
      gain: spec.gain,
      playbackRate: spec.playbackRate,
      highpassHz: spec.highpassHz,
      maxDurationSec: spec.maxDurationSec,
    });
  }

  /**
   * Gently couples room ambience bed gain and warmth lowpass cutoff to the visual
   * venue atmosphere mood (`setAtmosphereMood`). Zero-leak when `ownMusicMode` is on.
   */
  public syncAtmosphereAmbience(mood: AtmosphereAmbienceMood): void {
    if (this.disposed) return;
    const rain = mood.rainIntensity !== undefined ? clampRange(mood.rainIntensity, 0.15, 2.4) : 1.0;
    const hearth = mood.hearthFlare !== undefined ? clampRange(mood.hearthFlare, 0.2, 2.2) : 1.0;
    const caustic = mood.causticPulse !== undefined ? clampRange(mood.causticPulse, 0.2, 2.2) : 1.0;
    const sunbeam = mood.sunbeamWarmth !== undefined ? clampRange(mood.sunbeamWarmth, 0.25, 2.0) : 1.0;

    const gainDelta =
      (rain - 1.0) * 0.14 +
      (hearth - 1.0) * 0.08 +
      (caustic - 1.0) * 0.08 +
      (sunbeam - 1.0) * 0.06;
    this.atmosphereAmbienceGainMul = clampRange(1.0 + gainDelta, 0.85, 1.32);

    // Compose simultaneous mood cues cleanly around neutral (20 kHz) without if/else hijacking:
    // underwater caustics & warm hearth flares gently darken high air, while rain/sunbeams preserve sparkle.
    const rainDelta = rain - 1.0;
    const hearthDelta = hearth - 1.0;
    const causticDelta = caustic - 1.0;
    const sunbeamDelta = sunbeam - 1.0;

    let targetCutoff = 20000;
    if (causticDelta > 0.05) {
      // Submerged pelagic warmth pulls cutoff down cleanly into 4.6..10 kHz range
      targetCutoff = Math.min(targetCutoff, clampRange(10800 - causticDelta * 3600, 4600, 12000));
    }
    if (hearthDelta > 0.05) {
      targetCutoff = Math.min(targetCutoff, clampRange(13200 - hearthDelta * 3400, 5600, 14500));
    }
    if (rainDelta > 0.05) {
      // Rain lifts high-end shimmer gently without canceling a submerged caustic filter completely
      targetCutoff = Math.max(targetCutoff, Math.min(20000, 15200 + rainDelta * 3200));
    } else if (rainDelta < -0.05) {
      targetCutoff = Math.min(targetCutoff, clampRange(16000 + rainDelta * 4500, 9000, 18000));
    }
    if (sunbeamDelta < -0.05) {
      targetCutoff = Math.min(targetCutoff, clampRange(16500 + sunbeamDelta * 5000, 9500, 18500));
    }
    this.atmosphereAmbienceCutoffHz = clampRange(targetCutoff, 3600, 20000);

    if (this.settings.ownMusicMode) {
      return;
    }
    this.ensureContext();
    this.applyBroadcastMixTargets(0.38);
  }

    // ---- $29.99 Prestige Audio Hooks (War Stakes, Micro-Wins, Decoy Whispers, Fan Scrub, Menu UI, Camaraderie, Pullman Pass) ----

  /**
   * Escalating War battle stakes: sequential `"1... 2... 3..."` burn steps (rising
   * harmonic tension + warDepth escalation on Double/Triple Wars) into dramatic `'flip'` impact.
   */
  public async playWarEscalationStep(
    step: 1 | 2 | 3 | 4 | 'flip',
    warDepth = 1,
  ): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const stepKey = `${String(step)}:${Math.trunc(warDepth)}`;
    const nowMs = nowPerfMs();
    const prevStepAt = this.lastWarStepAtMs.get(stepKey) ?? -Infinity;
    if (nowMs - prevStepAt < WAR_STEP_DEDUPE_MS) return;
    this.lastWarStepAtMs.set(stepKey, nowMs);

    const ctx = await this.ensureRunningSfxContext();
    if (!ctx || !this.sfxGain || this.disposed) return;

    const depthBoostSemis = clampRange(Math.max(0, Math.trunc(warDepth) - 1) * 1.5, 0, 4.5);
    const depthRate = Math.pow(2, depthBoostSemis / 12);

    if (step === 'flip') {
      const [flipBuf, snapBuf] = await Promise.all([
        this.loadBuffer(WAR_ESCALATION_URLS.flip),
        this.loadBuffer(this.pickVariantUrl('card_snap', SFX_VARIANTS.card_snap)),
      ]);
      if (this.disposed || !this.sfxGain) return;
      const now = ctx.currentTime;
      this.duckMixPocket(0.44, 0.65, -4.0, 0.85, 0.34);
      if (flipBuf) {
        this.scheduleLayeredBuffer(ctx, now, {
          buffer: flipBuf,
          gain: 0.88,
          playbackRate: clampRange(depthRate, 0.95, 1.25),
        });
      }
      if (snapBuf) {
        this.scheduleLayeredBuffer(ctx, now, {
          buffer: snapBuf,
          delaySec: 0.004,
          gain: 0.44,
          playbackRate: 1.08,
          sendToRoomTail: true,
        });
      }
      return;
    }

    const burnIdx = clampRange(Math.trunc(step) - 1, 0, WAR_ESCALATION_URLS.burn.length - 1);
    const burnUrl = WAR_ESCALATION_URLS.burn[burnIdx] ?? WAR_ESCALATION_URLS.burn[0];
    const burnBuf = await this.loadBuffer(burnUrl);
    if (!burnBuf || this.disposed || !this.sfxGain) return;

    const stepExtraRate = step === 4 ? Math.pow(2, 2 / 12) : 1.0;
    const pan = burnIdx === 0 ? -0.14 : burnIdx === 1 ? 0.0 : 0.14;
    this.scheduleLayeredBuffer(ctx, ctx.currentTime, {
      buffer: burnBuf,
      gain: 0.76 + 0.05 * burnIdx,
      playbackRate: clampRange(depthRate * stepExtraRate, 0.9, 1.35),
      pan,
      alwaysCreatePanner: true,
      sendToRoomTail: true,
    });
  }

  /**
   * Radiant celebratory shimmer as captured Face Cards / Aces flip face-up in War spoils,
   * ascending musically across `royalIndex` (Balatro-inspired dopamine lift).
   */
  public async playWarSpoilsRoyalReveal(
    royalIndex: number,
    totalRoyals = 1,
    isAce = false,
  ): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const ctx = await this.ensureRunningSfxContext();
    if (!ctx || !this.sfxGain || this.disposed) return;

    const [shimmerBuf, chimeBuf] = await Promise.all([
      this.loadBuffer(WAR_ESCALATION_URLS.royalShimmer),
      this.loadBuffer(BROADCAST_MICRO_FOLEY_URLS.stolen_royal_chime),
    ]);
    if (this.disposed || !this.sfxGain) return;

    const pentatonicSemis = [0, 2, 4, 7, 9, 12];
    const safeIdx = Math.max(0, Math.trunc(royalIndex));
    const semis = pentatonicSemis[Math.min(safeIdx, pentatonicSemis.length - 1)] + (isAce ? 2 : 0);
    const rate = clampRange(Math.pow(2, semis / 12), 0.9, 1.6);
    const count = Math.max(1, Math.trunc(totalRoyals));
    const pan = count > 1 ? clampRange(-0.22 + (safeIdx / Math.max(1, count - 1)) * 0.44, -0.35, 0.35) : 0;

    const now = ctx.currentTime;
    this.duckMixPocket(0.48, 0.68, -3.5, 0.95, 0.36);
    if (shimmerBuf) {
      this.scheduleLayeredBuffer(ctx, now, {
        buffer: shimmerBuf,
        gain: isAce ? 0.86 : 0.74,
        playbackRate: rate,
        pan,
        alwaysCreatePanner: true,
      });
    }
    if (chimeBuf && (isAce || safeIdx === count - 1)) {
      this.scheduleLayeredBuffer(ctx, now, {
        buffer: chimeBuf,
        delaySec: 0.055,
        gain: isAce ? 0.56 : 0.42,
        playbackRate: clampRange(rate * 1.02, 0.9, 1.65),
        pan: -pan * 0.5,
        alwaysCreatePanner: true,
      });
    }
  }

  /**
   * Game-specific micro-win celebrations (Old Maid pairs, Go Fish 4-card Books, Gin melds,
   * Hearts Broken / Q♠ dread stingers, Crazy Eights Wild-8 swagger) with optional streak lift.
   */
  public async playMicroWinCelebration(
    kind: MicroWinCelebrationKind,
    options?: MicroWinCelebrationOptions,
  ): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const variants = MICRO_WIN_SFX_VARIANTS[kind];
    let url = MICRO_WIN_SFX_URLS[kind];
    if (variants && variants.length > 0) {
      const cursor = this.microWinVariantCursor.get(kind) ?? 0;
      url = variants[cursor % variants.length] ?? url;
      this.microWinVariantCursor.set(kind, (cursor + 1) % variants.length);
    }
    if (!url) return;

    const nowMs = nowPerfMs();
    const prevAt = this.lastMicroWinAtMs.get(kind) ?? -Infinity;
    if (nowMs - prevAt < MICRO_WIN_DEDUPE_MS) return;
    this.lastMicroWinAtMs.set(kind, nowMs);

    const ctx = await this.ensureRunningSfxContext();
    if (!ctx || !this.sfxGain || this.disposed) return;

    const buf = await this.loadBuffer(url);
    if (!buf || this.disposed || !this.sfxGain) return;

    const isDread = kind === 'hearts_broken' || kind === 'qspade';
    let effectiveStreakIdx = 0;
    if (isDread) {
      this.autoMicroWinComboStep = 0;
      this.lastAutoMicroWinAtMs = -Infinity;
    } else if (typeof options?.streak === 'number' && options.streak > 1) {
      effectiveStreakIdx = clampRange(Math.trunc(options.streak - 1), 0, 3);
      this.autoMicroWinComboStep = effectiveStreakIdx + 1;
      this.lastAutoMicroWinAtMs = nowMs;
    } else {
      // Auto Balatro/Peggle harmonic combo ladder across consecutive micro-wins within 14s
      const withinCombo = nowMs - this.lastAutoMicroWinAtMs <= 14000;
      effectiveStreakIdx = withinCombo ? clampRange(this.autoMicroWinComboStep, 0, 3) : 0;
      this.autoMicroWinComboStep = clampRange(effectiveStreakIdx + 1, 1, 4);
      this.lastAutoMicroWinAtMs = nowMs;
    }
    // Pure joyful Major-scale interval ladder (Do -> Re -> Mi -> Fa = [0, +2, +4, +5] semitones, zero chromatic dissonance!)
    const MAJOR_LADDER_SEMITONES = [0, 2, 4, 5] as const;
    const pitchSemis = isDread ? 0 : MAJOR_LADDER_SEMITONES[effectiveStreakIdx] ?? 0;
    const rate = clampRange(Math.pow(2, pitchSemis / 12), 0.85, 1.35);
    const comboGainBoost = isDread ? 1.0 : 1.0 + effectiveStreakIdx * 0.035;
    const holdSec = clampRange((buf.duration || 0.95) * 0.88, isDread ? 0.95 : 0.72, 1.65);
    const pan = getSeatCompassPan(options?.seatCompass);
    const now = ctx.currentTime;

    // Stage 5 (#11 Kill 'One Action-Type Tune'): Tactile physical card-foley foundations BEFORE
    // rotating restrained acoustic accents so 13 Go Fish Books & 20 Old Maid Pairs feel physically alive!
    let accentDelaySec = 0;
    if (kind === 'go_fish_book') {
      const [slideA, slideB, thumpBuf] = await Promise.all([
        this.loadBuffer(this.pickVariantUrl('card_slide', SFX_VARIANTS.card_slide)),
        this.loadBuffer(this.pickVariantUrl('card_slide', SFX_VARIANTS.card_slide)),
        this.loadBuffer(SFX_VARIANTS.book_thump[0]),
      ]);
      if (this.disposed || !this.sfxGain) return;
      const t0 = ctx.currentTime;
      if (slideA) {
        this.scheduleLayeredBuffer(ctx, t0, {
          buffer: slideA,
          delaySec: 0,
          gain: 0.56,
          playbackRate: 0.96,
          pan: clampRange(pan - 0.14, -0.5, 0.5),
          alwaysCreatePanner: true,
          sendToRoomTail: true,
        });
      }
      if (slideB) {
        this.scheduleLayeredBuffer(ctx, t0, {
          buffer: slideB,
          delaySec: 0.042,
          gain: 0.60,
          playbackRate: 1.04,
          pan: clampRange(pan + 0.08, -0.5, 0.5),
          alwaysCreatePanner: true,
          sendToRoomTail: true,
        });
      }
      if (thumpBuf) {
        this.scheduleLayeredBuffer(ctx, t0, {
          buffer: thumpBuf,
          delaySec: 0.095,
          gain: 0.66,
          playbackRate: 1.0,
          pan,
          alwaysCreatePanner: Boolean(options?.seatCompass),
          sendToRoomTail: true,
        });
      }
      accentDelaySec = 0.098;
    } else if (kind === 'old_maid_pair') {
      const [snapA, snapB] = await Promise.all([
        this.loadBuffer(this.pickVariantUrl('card_snap', SFX_VARIANTS.card_snap)),
        this.loadBuffer(this.pickVariantUrl('card_snap', SFX_VARIANTS.card_snap)),
      ]);
      if (this.disposed || !this.sfxGain) return;
      const t0 = ctx.currentTime;
      if (snapA) {
        this.scheduleLayeredBuffer(ctx, t0, {
          buffer: snapA,
          delaySec: 0,
          gain: 0.58,
          playbackRate: 0.98,
          pan: clampRange(pan - 0.10, -0.5, 0.5),
          alwaysCreatePanner: true,
          sendToRoomTail: true,
        });
      }
      if (snapB) {
        this.scheduleLayeredBuffer(ctx, t0, {
          buffer: snapB,
          delaySec: 0.050,
          gain: 0.62,
          playbackRate: 1.07,
          pan: clampRange(pan + 0.10, -0.5, 0.5),
          alwaysCreatePanner: true,
          sendToRoomTail: true,
        });
      }
      accentDelaySec = 0.058;
    }

    this.duckMixPocket(
      isDread ? 0.54 : 0.64,
      isDread ? 0.72 : 0.80,
      isDread ? -3.0 : -2.4,
      holdSec,
      0.38,
    );
    this.scheduleLayeredBuffer(ctx, ctx.currentTime, {
      buffer: buf,
      delaySec: accentDelaySec,
      gain: (isDread ? 0.86 : 0.86) * comboGainBoost,
      playbackRate: rate,
      pan,
      alwaysCreatePanner: Boolean(options?.seatCompass),
    });
    void now;
  }

  /**
   * Stage 5 (#11 Kill 'One Action-Type Tune'): Distinct physical Poker betting foley per verb
   * (`check` dry mahogany knock, `call` single ceramic drop, `bet`/`raise` stacked ceramic shove + settle,
   * `all_in` tactile detent + heavy full-stack push, `fold` soft swept card muck).
   */
  public async playPokerBetAction(
    action: PokerBetActionKind,
    seatCompass?: AnySeatCompass,
  ): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const ctx = await this.ensureRunningSfxContext();
    if (!ctx || !this.sfxGain || this.disposed) return;

    const pan = getSeatCompassPan(seatCompass);
    const now = ctx.currentTime;

    switch (action) {
      case 'check': {
        const tapBuf = await this.loadBuffer(this.pickVariantUrl('poker_check_tap', SFX_VARIANTS.poker_check_tap));
        if (!tapBuf || this.disposed || !this.sfxGain) return;
        this.scheduleLayeredBuffer(ctx, now, {
          buffer: tapBuf,
          gain: 0.86,
          playbackRate: this.nextAntiRepeatPitchRate('poker:check', 0.35),
          pan,
          alwaysCreatePanner: Boolean(seatCompass),
          sendToRoomTail: true,
        });
        return;
      }
      case 'call': {
        const chipBuf = await this.loadBuffer(this.pickVariantUrl('chip_bet_single', SFX_VARIANTS.chip_bet_single));
        if (!chipBuf || this.disposed || !this.sfxGain) return;
        this.scheduleLayeredBuffer(ctx, now, {
          buffer: chipBuf,
          gain: 0.86,
          playbackRate: this.nextAntiRepeatPitchRate('poker:call', 0.40),
          pan,
          alwaysCreatePanner: Boolean(seatCompass),
          sendToRoomTail: true,
        });
        return;
      }
      case 'bet':
      case 'raise': {
        const [stackBuf, clinkBuf] = await Promise.all([
          this.loadBuffer(SFX_VARIANTS.chip_stack_push[0]),
          this.loadBuffer(this.pickVariantUrl('chip_clink', SFX_VARIANTS.chip_clink)),
        ]);
        if (this.disposed || !this.sfxGain) return;
        if (stackBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: stackBuf,
            gain: action === 'raise' ? 0.94 : 0.86,
            playbackRate: this.nextAntiRepeatPitchRate('poker:raise', 0.32),
            pan,
            alwaysCreatePanner: Boolean(seatCompass),
            sendToRoomTail: true,
          });
        }
        if (clinkBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: clinkBuf,
            delaySec: 0.068,
            gain: action === 'raise' ? 0.60 : 0.46,
            playbackRate: action === 'raise' ? 1.08 : 1.02,
            pan: clampRange(pan * 0.8, -0.5, 0.5),
            alwaysCreatePanner: Boolean(seatCompass),
            sendToRoomTail: true,
          });
        }
        return;
      }
      case 'all_in': {
        const [detentBuf, shoveBuf] = await Promise.all([
          this.loadBuffer(GRAND_SLAM_CASINO_SFX_URLS.chipAllInDetent),
          this.loadBuffer(SFX_VARIANTS.chip_all_in_shove[0]),
        ]);
        if (this.disposed || !this.sfxGain) return;
        this.duckMixPocket(0.70, 0.82, -2.2, 0.75, 0.38);
        if (detentBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: detentBuf,
            gain: 0.64,
            playbackRate: 1.0,
            pan,
            alwaysCreatePanner: Boolean(seatCompass),
            sendToRoomTail: true,
          });
        }
        if (shoveBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: shoveBuf,
            delaySec: 0.052,
            gain: 0.98,
            playbackRate: 0.98,
            pan,
            alwaysCreatePanner: Boolean(seatCompass),
            sendToRoomTail: true,
          });
        }
        return;
      }
      case 'fold': {
        const [muckBuf, slideBuf] = await Promise.all([
          this.loadBuffer(SFX_VARIANTS.poker_muck_fold[0]),
          this.loadBuffer(this.pickVariantUrl('card_slide', SFX_VARIANTS.card_slide)),
        ]);
        if (this.disposed || !this.sfxGain) return;
        if (muckBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: muckBuf,
            gain: 0.90,
            playbackRate: this.nextAntiRepeatPitchRate('poker:fold', 0.30),
            pan,
            alwaysCreatePanner: Boolean(seatCompass),
            sendToRoomTail: true,
          });
        }
        if (slideBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: slideBuf,
            delaySec: 0.040,
            gain: 0.50,
            playbackRate: 0.92,
            pan,
            alwaysCreatePanner: Boolean(seatCompass),
            lowpassHz: 9500,
            sendToRoomTail: true,
          });
        }
        return;
      }
    }
  }

  /**
   * Stage 5 (#11): Crisp ascending tactile Gin Rummy meld/deadwood counting tick,
   * punctuated by warm nylon-guitar `gin_meld_glint.mp3` ONLY when `isComplete === true`.
   */
  public async playGinMeldCountTick(
    stepIndex: number,
    isComplete = false,
    seatCompass?: AnySeatCompass,
  ): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const nowMs = nowPerfMs();
    if (!isComplete && nowMs - this.lastGinCountTickAtMs < 40) return;
    this.lastGinCountTickAtMs = nowMs;

    const ctx = await this.ensureRunningSfxContext();
    if (!ctx || !this.sfxGain || this.disposed) return;

    const safeIdx = Math.max(0, Math.trunc(Number.isFinite(stepIndex) ? stepIndex : 0));
    const majorSemis = [0, 2, 4, 5, 7, 9, 11, 12];
    const semis = majorSemis[Math.min(safeIdx, majorSemis.length - 1)] ?? 0;
    const tickRate = clampRange(Math.pow(2, semis / 24), 0.92, 1.42);
    const pan = getSeatCompassPan(seatCompass);
    const now = ctx.currentTime;

    const tickUrl = HAND_SCRUB_TICK_URLS[safeIdx % HAND_SCRUB_TICK_URLS.length] ?? SFX_VARIANTS.card_snap[0];
    const [tickBuf, glintBuf] = await Promise.all([
      this.loadBuffer(tickUrl),
      isComplete ? this.loadBuffer(MICRO_WIN_SFX_URLS.gin_meld_lock) : Promise.resolve(null),
    ]);
    if (this.disposed || !this.sfxGain) return;

    if (tickBuf) {
      this.scheduleLayeredBuffer(ctx, now, {
        buffer: tickBuf,
        gain: isComplete ? 0.56 : 0.44,
        playbackRate: tickRate,
        pan,
        alwaysCreatePanner: Boolean(seatCompass),
        sendToRoomTail: true,
      });
    }
    if (isComplete && glintBuf) {
      this.duckMixPocket(0.74, 0.84, -1.8, 0.65, 0.34);
      this.scheduleLayeredBuffer(ctx, now, {
        buffer: glintBuf,
        delaySec: 0.045,
        gain: 0.64,
        playbackRate: 1.0,
        pan,
        alwaysCreatePanner: Boolean(seatCompass),
      });
    }
  }

  /**
   * Stage 5 (#11): Punchy War 4th-card split-screen reveal cue differentiating standard flip,
   * Royal high-card flash, and War Tie clash without repeating one flat tune.
   */
  public async playWarSplitRevealSting(
    isTie: boolean,
    isRoyal = false,
    seatCompass?: AnySeatCompass,
  ): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    if (isTie) {
      await this.playShowdownStinger('war_tie');
      return;
    }
    const ctx = await this.ensureRunningSfxContext();
    if (!ctx || !this.sfxGain || this.disposed) return;

    const [flipBuf, snapBuf, shimmerBuf] = await Promise.all([
      this.loadBuffer(WAR_ESCALATION_URLS.flip),
      this.loadBuffer(this.pickVariantUrl('card_snap', SFX_VARIANTS.card_snap)),
      isRoyal ? this.loadBuffer(WAR_ESCALATION_URLS.royalShimmer) : Promise.resolve(null),
    ]);
    if (this.disposed || !this.sfxGain) return;
    const pan = getSeatCompassPan(seatCompass);
    const now = ctx.currentTime;

    if (flipBuf) {
      this.scheduleLayeredBuffer(ctx, now, {
        buffer: flipBuf,
        gain: isRoyal ? 0.80 : 0.70,
        playbackRate: isRoyal ? 1.05 : this.nextAntiRepeatPitchRate('war:split', 0.25),
        pan,
        alwaysCreatePanner: Boolean(seatCompass),
      });
    }
    if (snapBuf) {
      this.scheduleLayeredBuffer(ctx, now, {
        buffer: snapBuf,
        delaySec: 0.008,
        gain: 0.44,
        playbackRate: 1.06,
        pan,
        alwaysCreatePanner: Boolean(seatCompass),
        sendToRoomTail: true,
      });
    }
    if (isRoyal && shimmerBuf) {
      this.duckMixPocket(0.68, 0.80, -2.0, 0.75, 0.34);
      this.scheduleLayeredBuffer(ctx, now, {
        buffer: shimmerBuf,
        delaySec: 0.055,
        gain: 0.56,
        playbackRate: 1.0,
        pan,
        alwaysCreatePanner: Boolean(seatCompass),
      });
    }
  }

  /**
   * Stage 5 (#11): Authentic antique brass coin progression ticks (`stepIndex`) into warm
   * `career_coin_tally.mp3` completion payoff (zero arcade slot bleeps!).
   */
  public async playCareerCoinTally(stepIndex: number, isFinal = false): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const nowMs = nowPerfMs();
    if (!isFinal && nowMs - this.lastCareerCoinTickAtMs < 48) return;
    this.lastCareerCoinTickAtMs = nowMs;

    const ctx = await this.ensureRunningSfxContext();
    if (!ctx || !this.sfxGain || this.disposed) return;

    const safeIdx = Math.max(0, Math.trunc(Number.isFinite(stepIndex) ? stepIndex : 0));
    const pentSemis = [0, 2, 4, 7, 9, 12];
    const semis = pentSemis[Math.min(safeIdx, pentSemis.length - 1)] ?? 0;
    const rate = clampRange(Math.pow(2, semis / 18), 0.94, 1.38);
    const now = ctx.currentTime;

    if (isFinal) {
      const tallyBuf =
        (await this.loadBuffer(CAREER_PROGRESSION_SFX_URLS.coinTally)) ??
        (await this.loadBuffer(SFX_VARIANTS.brass_coin[0]));
      if (!tallyBuf || this.disposed || !this.sfxGain) return;
      this.duckMixPocket(0.66, 0.82, -2.2, 0.85, 0.36);
      this.scheduleLayeredBuffer(ctx, now, {
        buffer: tallyBuf,
        gain: 0.92,
        playbackRate: 1.0,
      });
      return;
    }

    const coinUrl =
      safeIdx % 2 === 0
        ? SFX_VARIANTS.brass_coin[0]
        : GRAND_SLAM_CASINO_SFX_URLS.chipDragTicks[safeIdx % GRAND_SLAM_CASINO_SFX_URLS.chipDragTicks.length];
    const tickBuf = await this.loadBuffer(coinUrl);
    if (!tickBuf || this.disposed || !this.sfxGain) return;
    this.scheduleLayeredBuffer(ctx, now, {
      buffer: tickBuf,
      gain: 0.62,
      playbackRate: rate,
      pan: clampRange(((safeIdx % 5) - 2) * 0.09, -0.25, 0.25),
      alwaysCreatePanner: true,
      maxDurationSec: 0.16,
      sendToRoomTail: true,
    });
  }

  /**
   * Stage 6 — Non-Robotic Pre-Action Human Thinking Life (ZERO VOICES!):
   * Warm, subtle seat-panned tabletop foley rotating across close-mic linen card-fan rustles,
   * velvet sleeve shift, leather chair creak, and (in Casino) occasional soft single ceramic
   * chip thumb-roll so calmer 750ms–1,950ms human hesitation pauses feel ALIVE, never frozen!
   */
  public async playRivalThinkFidget(
    seatCompass?: AnySeatCompass,
    _mascotId?: MascotId,
    opts?: RivalThinkFidgetOptions,
  ): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const nowMs = nowPerfMs();
    if (nowMs - this.lastRivalThinkFidgetAtMs < 1350) return;
    this.lastRivalThinkFidgetAtMs = nowMs;

    const ctx = await this.ensureRunningSfxContext();
    if (!ctx || !this.sfxGain || this.disposed) return;

    const isCasino =
      Boolean(opts?.isCasino) ||
      this.activeGameId === 'poker_holdem' ||
      this.activeGameId === 'blackjack';
    const casinoChipUrl =
      GRAND_SLAM_CASINO_SFX_URLS.chipDragTicks[
        this.rivalThinkFidgetCursor % GRAND_SLAM_CASINO_SFX_URLS.chipDragTicks.length
      ] ?? GRAND_SLAM_CASINO_SFX_URLS.chipDragTicks[0];
    const pool = isCasino
      ? [
          DECOY_FIDDLE_URLS[0],
          casinoChipUrl,
          DECOY_FIDDLE_URLS[1],
          GRAND_SLAM_CASINO_SFX_URLS.bluffTells[2], // tell_bluff_chair_shift.mp3
          DECOY_FIDDLE_URLS[2],
        ]
      : [
          DECOY_FIDDLE_URLS[0],
          DECOY_FIDDLE_URLS[1],
          GRAND_SLAM_CASINO_SFX_URLS.bluffTells[2], // tell_bluff_chair_shift.mp3
          DECOY_FIDDLE_URLS[2],
          SUPERSTAR_WAVE_SFX_URLS.emoteTipHat,
        ];
    const url = pool[this.rivalThinkFidgetCursor % pool.length] ?? DECOY_FIDDLE_URLS[0];
    this.rivalThinkFidgetCursor = (this.rivalThinkFidgetCursor + 1) % pool.length;

    const buf = await this.loadBuffer(url);
    if (!buf || this.disposed || !this.sfxGain) return;

    const intensity = clampRange(0.84 + (opts?.intensity01 ?? 0.5) * 0.24, 0.84, 1.12);
    const isChipOrChair = url.includes('chip_drag') || url.includes('chair_shift');
    this.scheduleLayeredBuffer(ctx, ctx.currentTime, {
      buffer: buf,
      gain: (isChipOrChair ? 0.64 : 0.86) * intensity,
      playbackRate: this.nextAntiRepeatPitchRate('rival:think_fidget', 0.42),
      pan: getSeatCompassPan(seatCompass),
      alwaysCreatePanner: true,
      highpassHz: 240,
      lowpassHz: 11500,
      sendToRoomTail: true,
    });
  }

  /**
   * Stage 6 — Unmistakable 3-Beat Go Fish Acoustic Storytelling (ZERO VOICES!):
   * - `'ask'` (Beat 1 "GOT ANY 7s?"): friendly mahogany table double-knock + warm acoustic guitar pickup
   * - `'hit'` (Beat 2A "HERE'S TWO 7s!"): sparkling live mandolin/harp catch flourish + scaled directional card glide(s)
   * - `'go_fish'` (Beat 2B "GO FISH!"): warm playful dry wooden pond-plop (zero metallic splash hiss!)
   */
  public async playGoFishBeat(
    beat: GoFishBeatKind,
    seatCompass?: AnySeatCompass,
    cardCount = 1,
  ): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const nowMs = nowPerfMs();
    const prevAt = this.lastGoFishBeatAtMs.get(beat) ?? -Infinity;
    if (nowMs - prevAt < 180) return;
    this.lastGoFishBeatAtMs.set(beat, nowMs);

    const ctx = await this.ensureRunningSfxContext();
    if (!ctx || !this.sfxGain || this.disposed) return;

    const pan = getSeatCompassPan(seatCompass);
    const now = ctx.currentTime;

    if (beat === 'ask') {
      const askBuf = await this.loadBuffer(STAGE6_STORYTELLING_SFX_URLS.goFishAskKnock);
      if (!askBuf || this.disposed || !this.sfxGain) return;
      this.duckMixPocket(0.82, 0.90, -1.4, 0.42, 0.24);
      this.scheduleLayeredBuffer(ctx, now, {
        buffer: askBuf,
        gain: 0.90,
        playbackRate: this.nextAntiRepeatPitchRate('gofish:ask', 0.28),
        pan,
        alwaysCreatePanner: Boolean(seatCompass),
        sendToRoomTail: true,
      });
      return;
    }

    if (beat === 'hit') {
      const safeCards = clampRange(Math.trunc(Number.isFinite(cardCount) ? cardCount : 1), 1, 3);
      const [catchBuf, slideBuf] = await Promise.all([
        this.loadBuffer(STAGE6_STORYTELLING_SFX_URLS.goFishCatchChime),
        this.loadBuffer(this.pickVariantUrl('card_slide', SFX_VARIANTS.card_slide)),
      ]);
      if (this.disposed || !this.sfxGain) return;
      const t0 = ctx.currentTime;
      const liftSemis = safeCards >= 3 ? 2 : safeCards === 2 ? 1 : 0;
      this.duckMixPocket(0.72, 0.84, -2.0, 0.65, 0.32);
      if (catchBuf) {
        this.scheduleLayeredBuffer(ctx, t0, {
          buffer: catchBuf,
          gain: 0.88,
          playbackRate: Math.pow(2, liftSemis / 12),
          pan,
          alwaysCreatePanner: Boolean(seatCompass),
        });
      }
      if (slideBuf) {
        const slideCount = Math.min(2, safeCards);
        for (let i = 0; i < slideCount; i += 1) {
          this.scheduleLayeredBuffer(ctx, t0, {
            buffer: slideBuf,
            delaySec: 0.068 + i * 0.082,
            gain: 0.62,
            playbackRate: 1.0 + i * 0.05,
            pan: clampRange(pan * (1 - i * 0.35), -0.5, 0.5),
            alwaysCreatePanner: Boolean(seatCompass),
            sendToRoomTail: true,
          });
        }
      }
      return;
    }

    // 'go_fish': warm playful dry wooden pond-plop rotating across pond_splash_01..02!
    const plopUrl = this.pickVariantUrl('pond_splash', SFX_VARIANTS.pond_splash);
    const plopBuf = await this.loadBuffer(plopUrl);
    if (!plopBuf || this.disposed || !this.sfxGain) return;
    this.duckMixPocket(0.78, 0.88, -1.6, 0.44, 0.26);
    this.scheduleLayeredBuffer(ctx, now, {
      buffer: plopBuf,
      gain: 0.96,
      playbackRate: this.nextAntiRepeatPitchRate('gofish:plop', 0.28),
      pan,
      alwaysCreatePanner: Boolean(seatCompass),
      sendToRoomTail: true,
    });
  }

  /**
   * Subtle dry-linen cardstock micro-rustle when an AI rival fiddles or half-pulls a decoy
   * card (`falsePull`) across the felt. Seat-panned and gently debounced.
   */
  public async playRivalDecoyFiddle(
    seatCompass?: AnySeatCompass,
    _mascotId?: MascotId,
  ): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const nowMs = nowPerfMs();
    if (nowMs - this.lastDecoyFiddleAtMs < DECOY_FIDDLE_DEBOUNCE_MS) return;
    this.lastDecoyFiddleAtMs = nowMs;

    const ctx = await this.ensureRunningSfxContext();
    if (!ctx || !this.sfxGain || this.disposed) return;

    const n = DECOY_FIDDLE_URLS.length;
    this.decoyFiddleVariantIdx = (this.decoyFiddleVariantIdx + 1) % Math.max(1, n);
    const url = DECOY_FIDDLE_URLS[this.decoyFiddleVariantIdx] ?? DECOY_FIDDLE_URLS[0];
    const buf = await this.loadBuffer(url);
    if (!buf || this.disposed || !this.sfxGain) return;

    const jitter = (Math.random() * 2 - 1) * 0.04;
    this.scheduleLayeredBuffer(ctx, ctx.currentTime, {
      buffer: buf,
      gain: 0.34,
      playbackRate: 1.0 + jitter,
      pan: getSeatCompassPan(seatCompass),
      alwaysCreatePanner: true,
      highpassHz: 900,
      lowpassHz: 14500,
      sendToRoomTail: true,
    });
  }

  /**
   * Throttled portrait-thumb hand-fan scrub cycling across 4 round-robin crisp linen ticks
   * with gentle ascending pitch arc and subtle stereo pan tracking across the player's hand.
   */
  public async playHandFanScrub(
    cardIndex: number,
    handCount: number,
    velocity01 = 0.5,
  ): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const nowMs = nowPerfMs();
    if (nowMs - this.lastHandScrubAtMs < HAND_SCRUB_THROTTLE_MS) return;
    this.lastHandScrubAtMs = nowMs;

    const count = Math.max(1, Math.trunc(handCount));
    const idx = clampRange(Math.trunc(cardIndex), 0, count - 1);
    const frac = count > 1 ? idx / (count - 1) : 0.5;
    const vel = clamp01(velocity01);

    const url = HAND_SCRUB_TICK_URLS[this.handScrubTickCounter % HAND_SCRUB_TICK_URLS.length];
    this.handScrubTickCounter += 1;

    const ctx = this.ensureContext();
    if (!ctx) return;
    const resolved = this.resolveOfflineSafeUrl(url);
    const hotBuf = ctx.state === 'running' ? this.bufferCache.get(resolved) ?? null : null;

    const playTick = (buffer: AudioBuffer) => {
      if (this.disposed || !this.sfxGain || this.settings.sfxVolume <= 0.001) return;
      this.scheduleLayeredBuffer(ctx, ctx.currentTime, {
        buffer,
        gain: 0.30 + 0.14 * vel,
        playbackRate: 0.94 + 0.24 * frac + (Math.random() * 2 - 1) * 0.015,
        pan: (frac * 2 - 1) * 0.18,
        alwaysCreatePanner: true,
        highpassHz: 1050,
        maxDurationSec: 0.042,
      });
    };

    if (hotBuf) {
      playTick(hotBuf);
      return;
    }
    const runningCtx = await this.ensureRunningSfxContext();
    if (!runningCtx || !this.sfxGain || this.disposed) return;
    const buf = (await this.loadBuffer(url)) ?? (await this.loadBuffer(BROADCAST_MICRO_FOLEY_URLS.peel_tick));
    if (buf) playTick(buf);
  }

  /**
   * Apple-Design-Award Start Screen 6-Card Game Fan hover/glide linen tick with warm rising
   * harmonic pitch contour and gentle mobile haptic tap.
   */
  public async playLobbyFanTick(cardIndex: number, totalCards = 6): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(5);
      }
    } catch {
      // Ignore platforms without Vibration API
    }
    await this.playHandFanScrub(cardIndex, Math.max(1, totalCards), 0.72);
  }

  /**
   * Tactile silk-glass Menu UI & Day-1 Poker chip splash foley (`tray_open`, `tray_close`,
   * `toggle_snap`, `chip_splash`).
   */
  public async playMenuUiFoley(kind: MenuUiFoleyKind): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const url = MENU_UI_SFX_URLS[kind];
    if (!url) return;

    const ctx = this.ensureContext();
    if (!ctx) return;
    const resolved = this.resolveOfflineSafeUrl(url);
    const hotBuf = ctx.state === 'running' ? this.bufferCache.get(resolved) ?? null : null;

    const fire = (buffer: AudioBuffer) => {
      if (this.disposed || !this.sfxGain || this.settings.sfxVolume <= 0.001) return;
      this.scheduleLayeredBuffer(ctx, ctx.currentTime, {
        buffer,
        gain: kind === 'chip_splash' ? 0.54 : 0.38,
        playbackRate: 1.0 + (Math.random() * 2 - 1) * 0.02,
        lowpassHz: 13500,
      });
    };

    if (hotBuf) {
      fire(hotBuf);
      return;
    }
    const runningCtx = await this.ensureRunningSfxContext();
    if (!runningCtx || !this.sfxGain || this.disposed) return;
    const buf = await this.loadBuffer(url);
    if (buf) fire(buf);
  }

  /**
   * Multi-card Classic War Winner Pot Sweep scaling physically with pot size (2..10+ cards):
   * layered fanned linen gather across the active table surface + grounded Won-Pile square-up thump.
   */
  public async playWarPotSweep(
    cardCount = 2,
    winnerCompass?: AnySeatCompass,
  ): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const ctx = await this.ensureRunningSfxContext();
    if (!ctx || !this.sfxGain || this.disposed) return;

    const safeCount = clampRange(Math.trunc(Number.isFinite(cardCount) ? cardCount : 2), 2, 16);
    const sweepLayers = safeCount >= 8 ? 4 : safeCount >= 4 ? 3 : 2;
    const surface = this.resolveActiveSurface();
    const bank = SURFACE_FOLEY_URLS[surface] ?? SURFACE_FOLEY_URLS.wood_plank;
    const trim = SURFACE_ACOUSTIC_TRIM[surface];
    const seatPan = getSeatCompassPan(winnerCompass);

    const surfaceSlideUrl = this.pickSurfaceVariantUrl(`${surface}:war_pot_sweep`, bank.slide);
    const paperUrls = Array.from({ length: sweepLayers }, () =>
      this.pickVariantUrl('card_slide', SFX_VARIANTS.card_slide),
    );
    const settleUrl =
      safeCount >= 6
        ? this.pickVariantUrl('book_thump', SFX_VARIANTS.book_thump)
        : this.pickVariantUrl('felt_tap', SFX_VARIANTS.felt_tap);

    const [surfaceBuf, settleBuf, ...paperBufs] = await Promise.all([
      this.loadBuffer(surfaceSlideUrl),
      this.loadBuffer(settleUrl),
      ...paperUrls.map((u) => this.loadBuffer(u)),
    ]);
    if (this.disposed || !this.sfxGain) return;

    const now = ctx.currentTime;
    if (safeCount >= 6) {
      this.duckMusicPocket(0.84, 0.28, 0.22);
    }

    if (surfaceBuf) {
      this.scheduleLayeredBuffer(ctx, now, {
        buffer: surfaceBuf,
        gain: 0.66,
        playbackRate: trim.rateBias * 0.92,
        pan: seatPan * 0.5,
        alwaysCreatePanner: true,
        lowpassHz: trim.lowpassHz,
      });
    }

    const strideSec = safeCount >= 8 ? 0.038 : 0.045;
    for (let i = 0; i < paperBufs.length; i += 1) {
      const buf = paperBufs[i];
      if (!buf) continue;
      const frac = paperBufs.length > 1 ? i / (paperBufs.length - 1) : 1;
      this.scheduleLayeredBuffer(ctx, now, {
        buffer: buf,
        delaySec: 0.018 + i * strideSec,
        gain: 0.48 + 0.06 * frac,
        playbackRate: 0.96 + 0.12 * frac + (Math.random() * 2 - 1) * 0.02,
        pan: seatPan * (0.4 + 0.6 * frac),
        alwaysCreatePanner: true,
        lowpassHz: 15000,
      });
    }

    if (settleBuf) {
      this.scheduleLayeredBuffer(ctx, now, {
        buffer: settleBuf,
        delaySec: 0.055 + sweepLayers * strideSec,
        gain: safeCount >= 6 ? 0.56 : 0.46,
        playbackRate: safeCount >= 6 ? 0.96 : 0.92,
        pan: seatPan,
        alwaysCreatePanner: true,
        lowpassHz: 14000,
      });
    }
  }

  /**
   * Tactile Classic War Won-Pile → Draw-Deck recycle shuffle: real Bicycle bridge riffle
   * followed by crisp bridge snap and grounded deck square-up tap.
   */
  public async playWarPileRecycle(seatCompass?: AnySeatCompass): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const ctx = await this.ensureRunningSfxContext();
    if (!ctx || !this.sfxGain || this.disposed) return;

    const riffleUrl = this.pickVariantUrl('card_riffle', SFX_VARIANTS.card_riffle);
    const snapUrl = this.pickVariantUrl('card_snap', SFX_VARIANTS.card_snap);
    const tapUrl = this.pickVariantUrl('felt_tap', SFX_VARIANTS.felt_tap);
    const [riffleBuf, snapBuf, tapBuf] = await Promise.all([
      this.loadBuffer(riffleUrl),
      this.loadBuffer(snapUrl),
      this.loadBuffer(tapUrl),
    ]);
    if (this.disposed || !this.sfxGain) return;

    const now = ctx.currentTime;
    const pan = getSeatCompassPan(seatCompass);
    if (riffleBuf) {
      this.scheduleLayeredBuffer(ctx, now, {
        buffer: riffleBuf,
        gain: 0.72,
        playbackRate: 1.0 + (Math.random() * 2 - 1) * 0.025,
        pan,
        alwaysCreatePanner: true,
      });
    }
    if (snapBuf) {
      this.scheduleLayeredBuffer(ctx, now, {
        buffer: snapBuf,
        delaySec: 0.255,
        gain: 0.36,
        playbackRate: 1.04,
        pan,
        alwaysCreatePanner: true,
      });
    }
    if (tapBuf) {
      this.scheduleLayeredBuffer(ctx, now, {
        buffer: tapBuf,
        delaySec: 0.335,
        gain: 0.46,
        playbackRate: 0.95,
        pan,
        alwaysCreatePanner: true,
        lowpassHz: 14000,
      });
    }
  }

  /**
   * Warm, zero-synth acoustic cue when the player sends a 2-tier table chat quip
   * ("Too easy!", "Nice play!"), giving subtle tactile confirmation right before
   * the rival's vocal comeback lands. Strictly zero-leak in Own Music Mode.
   */
  public async playPlayerChatSend(tone: PlayerChatSendTone = 'neutral'): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const ctx = await this.ensureRunningSfxContext();
    if (!ctx || !this.sfxGain || this.disposed) return;

    const accentUrl =
      tone === 'bold' || tone === 'tease'
        ? SFX_VARIANTS.brass_coin[0]
        : tone === 'friendly'
          ? MENU_UI_SFX_URLS.toggle_snap
          : BROADCAST_MICRO_FOLEY_URLS.peel_tick;

    const [detentBuf, accentBuf] = await Promise.all([
      this.loadBuffer(SFX_VARIANTS.ui_click[0]),
      this.loadBuffer(accentUrl),
    ]);
    if (this.disposed || !this.sfxGain) return;

    const now = ctx.currentTime;
    this.duckMusicPocket(0.84, 0.22, 0.20);
    if (detentBuf) {
      this.scheduleLayeredBuffer(ctx, now, {
        buffer: detentBuf,
        gain: 0.54,
        playbackRate: tone === 'bold' ? 1.08 : 1.04,
      });
    }
    if (accentBuf) {
      const isBrass = tone === 'bold' || tone === 'tease';
      this.scheduleLayeredBuffer(ctx, now, {
        buffer: accentBuf,
        delaySec: 0.020,
        gain: isBrass ? 0.24 : 0.42,
        playbackRate: tone === 'tease' ? 1.08 : tone === 'bold' ? 0.98 : 1.04,
        lowpassHz: isBrass ? 14000 : 15000,
        maxDurationSec: isBrass ? 0.14 : 0.12,
      });
    }
  }

  /**
   * Stage 4 Permanent Zero-Voice Contract: silent no-op (zero vocal chatter chains).
   */
  public playCamaraderieReactionChain(
    _reactions: ReadonlyArray<CamaraderieReactionItem>,
    _minGapMs = 360,
  ): void {
    this.clearCamaraderieTimers();
  }

  /**
   * Synced Pullman Express passing railway signal-light Doppler rail sweep (`7.4s` visual sweep).
   * Strictly gated on ambience bus & Own Music Mode (0.0000% leak in Own Music Mode!).
   */
  public async triggerPullmanRailPass(options?: PullmanRailPassOptions): Promise<void> {
    if (
      this.disposed ||
      this.settings.ownMusicMode ||
      this.masterMuted ||
      this.settings.ambienceVolume <= 0.001
    ) {
      return;
    }
    const nowMs = nowPerfMs();
    if (this.activeRailPassSource || nowMs - this.lastRailPassAtMs < 6500) {
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx || !this.ambienceGain || ctx.state !== 'running') return;
    this.lastRailPassAtMs = nowMs;

    const buf = await this.loadBuffer(DYNAMIC_AMBIENCE_URLS.pullman_rail_pass);
    if (
      !buf ||
      this.disposed ||
      this.settings.ownMusicMode ||
      this.masterMuted ||
      !this.ambienceGain
    ) {
      return;
    }

    const intensity = clampRange(options?.intensity01 ?? 0.65, 0.15, 1.0);
    const dir = options?.direction === -1 ? -1 : 1;
    const now = ctx.currentTime;
    const prevRail = this.activeRailPassSource as AudioBufferSourceNode | null;
    if (prevRail) {
      try {
        prevRail.stop();
        prevRail.disconnect();
      } catch {
        // Ignore already ended
      }
      this.activeRailPassSource = null;
    }
    if (!this.canSpawnTransientHardwareNode('normal')) return;
    const source = ctx.createBufferSource();
    this.activeRailPassSource = source;
    this.trackHardwareSourceNode(source);
    source.buffer = buf;

    const gainNode = ctx.createGain();
    gainNode.gain.value = 0.45 * intensity;
    if (typeof gainNode.gain.setValueAtTime === 'function') {
      gainNode.gain.setValueAtTime(0.45 * intensity, now);
    }

    let panner: StereoPannerNode | null = null;
    if (typeof ctx.createStereoPanner === 'function') {
      panner = ctx.createStereoPanner();
      const startPan = -0.65 * dir;
      const endPan = 0.65 * dir;
      if (
        typeof panner.pan.setValueAtTime === 'function' &&
        typeof panner.pan.linearRampToValueAtTime === 'function'
      ) {
        panner.pan.setValueAtTime(startPan, now);
        panner.pan.linearRampToValueAtTime(endPan, now + Math.max(0.8, buf.duration || 2.4));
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
      if (this.activeRailPassSource === source) {
        this.activeRailPassSource = null;
      }
      try {
        source.disconnect();
        panner?.disconnect();
        gainNode.disconnect();
      } catch {
        // Ignore
      }
    };
    source.start(now);
  }

  /**
   * WSOP / Monte Carlo Casino Suspense & Room-Hush Choreography:
   * - `poker_all_in_runout`: Drops the lounge band into a hushed velvet distance (-11 dB +
   *   warm lowpass + Strachan tension bed) and triggers the unpitched orchestral chest pulse.
   * - `poker_river_sweat`: Tighter 94 BPM River heartbeat + cardstock anticipation breath.
   * - `blackjack_dealer_peek_suspense`: Intimate close-mic dealer hole-card peek hush & breath.
   * - `none`: Releases room-hush smoothly so the live ensemble blooms back into the room.
   * Strictly preserves Own Music Mode 0.0000 music/ambience/tension zero-leak!
   */
  public async setCasinoSuspenseMode(
    mode: CasinoSuspenseMode,
    durationMs = 420,
  ): Promise<void> {
    if (this.disposed) return;

    if (mode === 'none') {
      this.setBroadcastTensionMix(0, durationMs);
      return;
    }

    if (mode === 'poker_all_in_runout') {
      this.setBroadcastTensionMix(0.92, durationMs);
      this.duckMixPocket(0.28, 1.0, -3.5, 3.5, 0.55);
    } else if (mode === 'poker_river_sweat') {
      this.setBroadcastTensionMix(0.78, Math.min(durationMs, 350));
      this.duckMixPocket(0.40, 1.0, -3.0, 2.65, 0.45);
    } else if (mode === 'blackjack_dealer_peek_suspense') {
      this.duckMixPocket(0.32, 0.62, -4.0, 1.55, 0.36);
    }

    // Musical suspense stems belong on tensionBus (0.0000 Own Music Mode leak!)
    if (this.settings.ownMusicMode || this.settings.musicVolume <= 0.001) return;
    if (mode === 'poker_all_in_runout') {
      const nowMs = nowPerfMs();
      if (nowMs - this.lastAllInRunoutAtMs < 900) {
        // Already triggered by playAllInThreeBeatDrop() or recent call — prevent 320ms out-of-phase double hit!
        return;
      }
      this.lastAllInRunoutAtMs = nowMs;
    }
    const url = CASINO_SUSPENSE_SFX_URLS[mode];
    if (!url) return;

    const ctx = await this.ensureRunningSfxContext();
    if (!ctx || !this.tensionBusGain || this.disposed || this.settings.ownMusicMode) return;
    const buf = await this.loadBuffer(url);
    if (!buf || this.disposed || !this.tensionBusGain || this.settings.ownMusicMode) return;

    this.scheduleLayeredBuffer(ctx, ctx.currentTime, {
      buffer: buf,
      gain: mode === 'blackjack_dealer_peek_suspense' ? 0.64 : 0.58,
      playbackRate: 1.0,
      lowpassHz: 14000,
      routeToTensionBus: true,
    });
  }

  /**
   * Sequential WSOP Flop `1..2..3` Micro-Pitch Cadence + Optional 120ms Burn-Card Ritual:
   * Optionally tucks a crisp face-down burn card left (`-0.28` pan) 120ms ahead (`shhh—TUCK-TUCK-THWACK!`),
   * then sweeps left -> center -> right (`-0.24 -> 0 -> +0.24`) across 3 distinct offline-safe
   * linen slides & snaps + active table surface with subtle ascending pitch (`0.97 -> 1.015 -> 1.06`).
   */
  public async playPokerFlopCascade(
    intervalMs = 120,
    explicitSurface?: SurfaceFoleyMaterial,
    includeBurnCard = true,
  ): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const ctx = await this.ensureRunningSfxContext();
    if (!ctx || !this.sfxGain || this.disposed) return;

    const stepSec = clampRange(Number.isFinite(intervalMs) ? intervalMs : 120, 75, 320) / 1000;
    const surface = this.resolveActiveSurface(explicitSurface);
    const bank = SURFACE_FOLEY_URLS[surface] ?? SURFACE_FOLEY_URLS.wood_plank;
    const trim = SURFACE_ACOUSTIC_TRIM[surface];

    const slideUrls = Array.from({ length: 3 }, () =>
      this.pickVariantUrl('card_slide', SFX_VARIANTS.card_slide),
    );
    const snapUrls = Array.from({ length: 3 }, () =>
      this.pickVariantUrl('card_snap', SFX_VARIANTS.card_snap),
    );
    const surfaceSlapUrl = this.pickSurfaceVariantUrl(`${surface}:flop_slap`, bank.slap);

    const [surfaceBuf, slides, snaps] = await Promise.all([
      this.loadBuffer(surfaceSlapUrl),
      Promise.all(slideUrls.map((u) => this.loadBuffer(u))),
      Promise.all(snapUrls.map((u) => this.loadBuffer(u))),
    ]);
    if (this.disposed || !this.sfxGain) return;

    const now = ctx.currentTime;
    const burnLeadSec = includeBurnCard ? 0.12 : 0;
    if (includeBurnCard && slides[0]) {
      // Crisp 120ms face-down WSOP dealer burn-card tuck toward left muck (-0.28 pan)
      this.scheduleLayeredBuffer(ctx, now, {
        buffer: slides[0],
        delaySec: 0,
        gain: 0.34,
        playbackRate: 0.94,
        pan: -0.28,
        alwaysCreatePanner: true,
        lowpassHz: 14000,
        maxDurationSec: 0.115,
        sendToRoomTail: true,
      });
    }
    const pans = [-0.24, 0.0, 0.24] as const;
    const rates = [0.97, 1.015, 1.06] as const;
    const weights = [0.68, 0.76, 0.84] as const;

    for (let i = 0; i < 3; i += 1) {
      const dt = burnLeadSec + i * stepSec;
      const jitter = (Math.random() * 2 - 1) * 0.006;
      const rate = rates[i] + jitter;
      const weight = weights[i];
      const pan = pans[i];

      // Crisp 1-source-per-card Flop hit (card snap with felt-slide fallback) + authoritative 3rd-card
      // table anchor = 5 total sources (<= MAX_CONCURRENT_SFX_VOICES, zero self-stealing, zero node bloat!)
      const cardBuf = snaps[i] ?? slides[i];
      if (cardBuf) {
        this.scheduleLayeredBuffer(ctx, now, {
          buffer: cardBuf,
          delaySec: dt,
          gain: 0.64 * weight,
          playbackRate: rate,
          pan,
          alwaysCreatePanner: true,
          lowpassHz: 14500,
          sendToRoomTail: true,
        });
      }
      if (surfaceBuf && i === 2) {
        // Authoritative 3rd Flop card table anchor!
        this.scheduleLayeredBuffer(ctx, now, {
          buffer: surfaceBuf,
          delaySec: dt + 0.014,
          gain: 0.42,
          playbackRate: trim.rateBias * 1.02,
          pan,
          alwaysCreatePanner: true,
          lowpassHz: trim.lowpassHz,
          sendToRoomTail: true,
        });
      }
    }
  }

  /**
   * Dramatic Poker Turn (4th Street) & River (5th Street) Board Reveal:
   * On All-In sweats, drops a crisp 220ms vacuum silence beat immediately before the weighted
   * River card lands across the felt (0.0000 Own Music Mode leak).
   */
  public async playPokerStreetReveal(
    street: 'turn' | 'river',
    isAllInSweat = false,
    explicitSurface?: SurfaceFoleyMaterial,
  ): Promise<void> {
    if (this.disposed) return;
    if (isAllInSweat && street === 'river') {
      this.triggerPreRevealSilenceDrop(220);
    }
    if (this.settings.sfxVolume <= 0.001) return;

    const ctx = await this.ensureRunningSfxContext();
    if (!ctx || !this.sfxGain || this.disposed) return;

    const surface = this.resolveActiveSurface(explicitSurface);
    const bank = SURFACE_FOLEY_URLS[surface] ?? SURFACE_FOLEY_URLS.wood_plank;
    const trim = SURFACE_ACOUSTIC_TRIM[surface];
    const [surfaceBuf, snapBuf] = await Promise.all([
      this.loadBuffer(this.pickSurfaceVariantUrl(`${surface}:${street}_slap`, bank.slap)),
      this.loadBuffer(this.pickVariantUrl('card_snap', SFX_VARIANTS.card_snap)),
    ]);
    if (this.disposed || !this.sfxGain) return;

    const now = ctx.currentTime;
    const delaySec = isAllInSweat && street === 'river' ? 0.22 : 0;
    const pan = street === 'river' ? 0.24 : 0.14;
    if (surfaceBuf) {
      this.scheduleLayeredBuffer(ctx, now, {
        buffer: surfaceBuf,
        delaySec,
        gain: street === 'river' ? 0.78 : 0.64,
        playbackRate: trim.rateBias * (street === 'river' ? 0.96 : 1.01),
        pan,
        alwaysCreatePanner: true,
        lowpassHz: trim.lowpassHz,
        sendToRoomTail: true,
      });
    }
    if (snapBuf) {
      this.scheduleLayeredBuffer(ctx, now, {
        buffer: snapBuf,
        delaySec: delaySec + 0.004,
        gain: street === 'river' ? 0.64 : 0.56,
        playbackRate: street === 'river' ? 1.04 : 1.02,
        pan,
        alwaysCreatePanner: true,
        lowpassHz: 15000,
        sendToRoomTail: true,
      });
    }
  }

  /**
   * Escalating Blackjack Dealing-Shoe Hit Choreography:
   * Alternates across both silky acrylic shoe-slide takes with gentle ascending anticipation
   * pitch (`hitIndex = 0..4`) and optional spatial seat panning.
   */
  public async playBlackjackShoeHit(
    hitIndex = 0,
    seatCompass?: AnySeatCompass,
  ): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const ctx = await this.ensureRunningSfxContext();
    if (!ctx || !this.sfxGain || this.disposed) return;

    const variants = SFX_VARIANTS.blackjack_shoe_slide;
    const safeIdx = Math.max(0, Math.trunc(Number.isFinite(hitIndex) ? hitIndex : 0));
    const url = variants[safeIdx % variants.length] ?? variants[0];
    const buf = await this.loadBuffer(url);
    if (!buf || this.disposed || !this.sfxGain) return;

    const pitchRise = 1.0 + Math.min(safeIdx, 4) * 0.024 + (Math.random() * 2 - 1) * 0.008;
    const pan = getSeatCompassPan(seatCompass);
    this.scheduleLayeredBuffer(ctx, ctx.currentTime, {
      buffer: buf,
      gain: 0.90,
      playbackRate: clampRange(pitchRise, 0.96, 1.14),
      pan,
      alwaysCreatePanner: Boolean(seatCompass),
      sendToRoomTail: true,
    });
  }

  /**
   * Sample-Accurate Casino Royale 3-Beat All-In Drop (`0ms` clay avalanche -> `180ms` dead-silent
   * music/ambience vacuum scheduled directly on `AudioContext.currentTime` while bare clay chips
   * crash -> `320ms` atomic Beat-1 upright-bass/timpani heartbeat cut with < 0.5ms hardware jitter!).
   * Strictly zero-leak in Own Music Mode (only physical clay shove plays over user's Spotify).
   */
  public async playAllInThreeBeatDrop(seatCompass?: AnySeatCompass): Promise<void> {
    if (this.disposed) return;
    this.clearAllInDropTimers();
    if (this.settings.ownMusicMode) {
      if (this.settings.sfxVolume > 0.001) {
        void this.play('chip_all_in_shove', { seatCompass });
      }
      return;
    }

    const ctx = await this.ensureRunningSfxContext();
    if (!ctx || !this.sfxGain || this.disposed) return;

    const [shoveBuf, runoutBuf] = await Promise.all([
      this.loadBuffer(SFX_VARIANTS.chip_all_in_shove[0]),
      this.loadBuffer(CASINO_SUSPENSE_SFX_URLS.poker_all_in_runout),
    ]);
    if (this.disposed || !this.sfxGain || this.ctx !== ctx) return;

    const now = ctx.currentTime;
    const tVac = now + 0.18;
    const tBeat1 = now + 0.32;
    const pan = getSeatCompassPan(seatCompass);

    // Beat 0 (0ms): Heavy clay chip avalanche across felt
    if (shoveBuf && this.settings.sfxVolume > 0.001) {
      this.scheduleLayeredBuffer(ctx, now, {
        buffer: shoveBuf,
        gain: 0.96,
        pan,
        alwaysCreatePanner: Boolean(seatCompass),
        sendToRoomTail: true,
      });
    }

    // Beat 1 (180ms -> 320ms): Sample-accurate Web Audio room vacuum while clay chips ring bare!
    const scheduleVacuumEnvelope = (param: AudioParam | undefined, floorVal: number, postVal: number) => {
      if (
        !param ||
        typeof param.setValueAtTime !== 'function' ||
        typeof param.linearRampToValueAtTime !== 'function'
      ) {
        return;
      }
      try {
        const cur = Number.isFinite(param.value) ? param.value : 1.0;
        if (typeof param.cancelScheduledValues === 'function') {
          param.cancelScheduledValues(now);
        }
        param.setValueAtTime(cur, now);
        param.setValueAtTime(cur, tVac);
        param.linearRampToValueAtTime(floorVal, tVac + 0.022);
        param.setValueAtTime(floorVal, tBeat1);
        param.linearRampToValueAtTime(postVal, tBeat1 + 0.085);
      } catch {
        // Ignore partial mock AudioParams
      }
    };

    if (!this.settings.ownMusicMode) {
      scheduleVacuumEnvelope(this.musicBroadcastGain?.gain, 0.02, 0.42);
      scheduleVacuumEnvelope(this.ambienceBroadcastGain?.gain, 0.03, 1.15);
      if (
        this.musicBroadcastFilter &&
        typeof this.musicBroadcastFilter.frequency.setValueAtTime === 'function' &&
        typeof this.musicBroadcastFilter.frequency.linearRampToValueAtTime === 'function'
      ) {
        try {
          const curHz = Number.isFinite(this.musicBroadcastFilter.frequency.value)
            ? this.musicBroadcastFilter.frequency.value
            : 20000;
          this.musicBroadcastFilter.frequency.setValueAtTime(curHz, tVac);
          this.musicBroadcastFilter.frequency.linearRampToValueAtTime(1850, tBeat1 + 0.08);
        } catch {
          // Ignore partial mocks
        }
      }
      this.tensionLevel01 = 0.92;
      this.duckMixPocket(0.28, 1.0, -3.5, 3.8, 0.55);
    }

    // Beat 2 (exact 320ms sample-clock!): 4ms-onset orchestral suspense blooms via tensionBus (0.0000 Own Music leak!)
    if (runoutBuf && !this.settings.ownMusicMode && this.settings.musicVolume > 0.001 && this.tensionBusGain) {
      this.lastAllInRunoutAtMs = nowPerfMs();
      this.scheduleLayeredBuffer(ctx, now, {
        buffer: runoutBuf,
        delaySec: 0.32,
        gain: 0.60,
        playbackRate: 1.0,
        lowpassHz: 14000,
        routeToTensionBus: true,
      });
    }

    const tSync = setTimeout(() => {
      this.allInDropTimers.delete(tSync);
      this.cleanupTimers.delete(tSync);
      if (this.disposed || this.settings.ownMusicMode || this.stareDownActive) return;
      this.syncTensionPulseLayer(0.45);
    }, 3350);
    this.allInDropTimers.add(tSync);
    this.cleanupTimers.add(tSync);
  }

  /**
   * Sergio Leone / Casino Royale "Stare-Down":
   * Ducks parlor jazz -10 dB (0.32), brings in intimate 66 BPM organic heartbeat (0.0000 leak
   * in Own Music Mode!), and fires an authentic text-free physical species tell at `tellDelayMs`
   * (default 480ms locked 1:1 to Broadcast's `blendMs: 480` telephoto eye-zoom!).
   */
  public async startStareDown(options?: StareDownOptions): Promise<void> {
    if (this.disposed) return;
    this.stopStareDown(120);
    this.stopActiveSingleHeartbeatVoice();
    this.stareDownActive = true;

    const tellKind: StareDownTellKind = options?.tellKind ?? 'neutral';
    const seatPan = getSeatCompassPan(options?.seatCompass);
    const tellDelayMs = Math.round(clampRange(options?.tellDelayMs ?? 480, 120, 1200));

    if (!this.settings.ownMusicMode) {
      this.setBroadcastTensionMix(0.92, 280);
      // Intimate cinema room-hush (-10 dB music, -6.7 dB ambience) so Pullman rail/wood never masks physical tells!
      this.duckMixPocket(0.32, 0.46, -3.5, 4.2, 0.45);
      // Start intimate 66 BPM organic heartbeat loop on tensionBusGain (strictly zero-leak in Own Music Mode!)
      const ctx = this.ensureContext();
      if (ctx && ctx.state === 'running' && this.tensionBusGain && !this.musicPaused && !this.masterMuted) {
        const hbBuf = await this.loadBuffer(GRAND_SLAM_CASINO_SFX_URLS.staredownHeartbeat);
        if (
          hbBuf &&
          !this.disposed &&
          this.stareDownActive &&
          !this.settings.ownMusicMode &&
          !this.musicPaused &&
          !this.masterMuted &&
          this.ctx === ctx &&
          this.tensionBusGain
        ) {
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
          // Biometric heartbeat rate: ice-cold steady 1.00 on calm monster vs elevated 1.08 on nervous bluff!
          source.playbackRate.value =
            tellKind === 'nervous_bluff' ? 1.08 : tellKind === 'calm_monster' ? 1.0 : 1.02;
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

    if (tellKind === 'neutral' || this.settings.sfxVolume <= 0.001 || !this.arePartnerChimesEnabled()) {
      return;
    }

    const timer = setTimeout(() => {
      this.cleanupTimers.delete(timer);
      if (this.stareDownTellTimer === timer) {
        this.stareDownTellTimer = null;
      }
      if (this.disposed || !this.stareDownActive || this.settings.sfxVolume <= 0.001) return;
      void this.fireStareDownPhysicalTell(tellKind, options?.mascotId, seatPan);
    }, tellDelayMs);
    this.stareDownTellTimer = timer;
    this.cleanupTimers.add(timer);
  }

  private async fireStareDownPhysicalTell(
    tellKind: StareDownTellKind,
    mascotId: MascotId | undefined,
    seatPan: number,
  ): Promise<void> {
    const ctx = await this.ensureRunningSfxContext();
    if (!ctx || !this.sfxGain || this.disposed || !this.stareDownActive) return;

    let url: string;
    let lpHz = 14000;
    if (tellKind === 'calm_monster') {
      if (mascotId === 'clover') {
        // Sunny (Golden Retriever) flops a monster -> authentic muffled under-chair happy tail thump!
        url = BROADCAST_MICRO_FOLEY_URLS.tail_thump;
        lpHz = 1350;
      } else if (mascotId === 'mochi') {
        // Hank (Missouri Mule) -> stubborn grounded hoof tap
        url = BROADCAST_MICRO_FOLEY_URLS.hoof_tap;
        lpHz = 3600;
      } else if (mascotId === 'vesper') {
        // Cleo (Alley Cat) -> alternates across both calm relaxed purr-breath takes
        const calmBreaths = [
          GRAND_SLAM_CASINO_SFX_URLS.monsterTells[0],
          GRAND_SLAM_CASINO_SFX_URLS.monsterTells[1],
        ];
        url = calmBreaths[this.stareDownTellCounter % calmBreaths.length];
        this.stareDownTellCounter += 1;
        lpHz = 11500;
      } else {
        const list = GRAND_SLAM_CASINO_SFX_URLS.monsterTells;
        url = list[this.stareDownTellCounter % list.length];
        this.stareDownTellCounter += 1;
      }
    } else {
      const list = GRAND_SLAM_CASINO_SFX_URLS.bluffTells;
      url = list[this.stareDownTellCounter % list.length];
      this.stareDownTellCounter += 1;
    }

    const buf = await this.loadBuffer(url);
    if (!buf || this.disposed || !this.sfxGain) return;
    const isHeavyweight =
      mascotId === 'barnaby' ||
      mascotId === 'mochi' ||
      mascotId === 'bramwell' ||
      mascotId === 'aldous';
    const speciesMassRate =
      tellKind === 'nervous_bluff'
        ? isHeavyweight
          ? 0.93
          : mascotId
            ? 1.04
            : 1.0
        : 1.0;
    this.scheduleLayeredBuffer(ctx, ctx.currentTime, {
      buffer: buf,
      gain: 0.88,
      playbackRate: speciesMassRate + (Math.random() * 2 - 1) * 0.02,
      pan: seatPan,
      alwaysCreatePanner: true,
      lowpassHz: lpHz,
      sendToRoomTail: true,
    });
  }

  public stopStareDown(releaseMs = 360): void {
    this.stareDownActive = false;
    if (this.stareDownTellTimer !== null) {
      clearTimeout(this.stareDownTellTimer);
      this.cleanupTimers.delete(this.stareDownTellTimer);
      this.stareDownTellTimer = null;
    }
    if (this.activeStareDownHeartbeat) {
      const active = this.activeStareDownHeartbeat;
      this.activeStareDownHeartbeat = null;
      this.fadeOutAndStop(active.source, active.gainNode, Math.max(80, Math.round(releaseMs)), 'staredown');
    }
    if (!this.disposed) {
      this.setBroadcastTensionMix(0, releaseMs);
    }
  }

  /**
   * Text-Free Physical Tell: muffled warm under-table Golden Retriever tail-thump when Sunny
   * (`clover`) flops Two Pair+ (`visual.rivals[i].tailThumpAudio`).
   */
  public async playSunnyTailThumpTell(seatCompass?: AnySeatCompass): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001 || !this.arePartnerChimesEnabled()) return;
    const ctx = await this.ensureRunningSfxContext();
    if (!ctx || !this.sfxGain || this.disposed) return;
    const buf = await this.loadBuffer(BROADCAST_MICRO_FOLEY_URLS.tail_thump);
    if (!buf || this.disposed || !this.sfxGain) return;
    this.scheduleLayeredBuffer(ctx, ctx.currentTime, {
      buffer: buf,
      gain: 0.72,
      playbackRate: 0.98 + (Math.random() * 2 - 1) * 0.03,
      pan: getSeatCompassPan(seatCompass),
      alwaysCreatePanner: true,
      lowpassHz: 1350,
      sendToRoomTail: true,
    });
  }

  /**
   * Continuous Progress-Modulated 3D Card-Peel (Poker Hole, River Sweat, Sideways Blackjack Double):
   * Emits rising-pitch cotton-linen curl micro-grains (`0.86 -> 1.18`) synced to thumb drag `0..1`,
   * firing a hushed crisp reveal snap at Graphics' exact `0.86` (104.5 deg) readability threshold!
   */
  public async updateCardSqueezeProgress(
    progress01: number,
    velocity01 = 0.5,
    kind: CardSqueezeAudioKind = 'poker_hole',
  ): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const p = clamp01(progress01);
    const vel = clamp01(velocity01);
    const delta = Math.abs(p - this.lastSqueezeProgress01);
    this.lastSqueezeProgress01 = p;

    if (p < 0.06) {
      this.squeezeRevealSnapped = false;
      return;
    }

    // Subtle music focus tuck proportional to curl depth (-2..-5 dB, zero leak in Own Music Mode!)
    if (!this.settings.ownMusicMode && p >= 0.22) {
      const floor = clampRange(0.76 - 0.24 * p, 0.52, 0.76);
      this.duckMixPocket(floor, 0.85, -2.0, 0.35, 0.28);
    }

    // Exact 0.86 readability peak threshold (matched 1:1 to Graphics CardInstancedPool 104.5 deg curl!)
    if (p >= 0.86 && !this.squeezeRevealSnapped) {
      this.squeezeRevealSnapped = true;
      try {
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate(10);
        }
      } catch {
        // Ignore platforms without Vibration API
      }
      const ctx = await this.ensureRunningSfxContext();
      if (!ctx || !this.sfxGain || this.disposed) return;
      const snapBuf = await this.loadBuffer(this.pickVariantUrl('card_snap', SFX_VARIANTS.card_snap));
      if (!snapBuf || this.disposed || !this.sfxGain) return;
      this.scheduleLayeredBuffer(ctx, ctx.currentTime, {
        buffer: snapBuf,
        gain: kind === 'poker_river' ? 0.68 : 0.56,
        playbackRate: kind === 'blackjack_double' ? 1.08 : 1.04,
        lowpassHz: 15000,
        sendToRoomTail: true,
      });
      return;
    }

    const nowMs = nowPerfMs();
    if (delta < 0.025 || nowMs - this.lastSqueezeTickAtMs < 46) return;
    this.lastSqueezeTickAtMs = nowMs;

    const url = HAND_SCRUB_TICK_URLS[this.squeezeTickCounter % HAND_SCRUB_TICK_URLS.length];
    this.squeezeTickCounter += 1;
    const ctx = await this.ensureRunningSfxContext();
    if (!ctx || !this.sfxGain || this.disposed) return;
    const buf = await this.loadBuffer(url);
    if (!buf || this.disposed || !this.sfxGain) return;

    this.scheduleLayeredBuffer(ctx, ctx.currentTime, {
      buffer: buf,
      gain: clampRange(0.28 + 0.42 * p + 0.14 * vel, 0.26, 0.84),
      playbackRate: clampRange(0.86 + 0.32 * p + (Math.random() * 2 - 1) * 0.015, 0.82, 1.24),
      pan: (p - 0.5) * 0.16,
      alwaysCreatePanner: true,
      highpassHz: 420,
      lowpassHz: 11500 + 3500 * p,
      sendToRoomTail: true,
    });
  }

  public endCardSqueeze(): void {
    const releasedAt = this.lastSqueezeProgress01;
    this.lastSqueezeProgress01 = 0;
    this.squeezeRevealSnapped = false;
    if (this.squeezeSettleTimer !== null) {
      clearTimeout(this.squeezeSettleTimer);
      this.cleanupTimers.delete(this.squeezeSettleTimer);
      this.squeezeSettleTimer = null;
    }
    // On release below 0.78, fire soft felt laydown thud at ~160ms matching Graphics' spring landing!
    if (releasedAt >= 0.18 && releasedAt < 0.78 && !this.disposed && this.settings.sfxVolume > 0.001) {
      const timer = setTimeout(() => {
        this.cleanupTimers.delete(timer);
        if (this.squeezeSettleTimer === timer) this.squeezeSettleTimer = null;
        if (this.disposed || this.settings.sfxVolume <= 0.001) return;
        void this.play('felt_tap', { gain: 0.44 });
      }, 160);
      this.squeezeSettleTimer = timer;
      this.cleanupTimers.add(timer);
    }
  }

  /**
   * Physical 3D Chip-Drag Clink Ladder + Brushed-Brass Caliper Notches + Mechanical ALL-IN Detent & Un-Latch:
   * - Emits ascending Paulson 14g clay edge ticks (`0.90 -> 1.24`) as the player scrubs upward.
   * - Explicit `isNotchSnap = true` (or proximity to `0.25 / 0.33 / 0.50 / 0.67 / 0.75`) fires a crisp
   *   machined clay+brass magnetic caliper detent click (bypassing drag throttle so `Min · ⅓ · ½ · Pot` never drops!).
   * - Crossing `>= 0.88` (or `isAllInLock = true`) locks `chip_all_in_detent.mp3`; backing off below `0.82`
   *   fires a soft descending mechanical un-latch click!
   */
  public async playBetScrubTick(
    fraction01: number,
    isAllInLock = false,
    seatCompass?: AnySeatCompass,
    isNotchSnap = false,
  ): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const f = clamp01(fraction01);
    const hitAllIn = isAllInLock || f >= 0.88;
    let didUnlatchAllIn = false;

    if (!hitAllIn && f < 0.82) {
      if (this.betScrubAllInLocked) {
        didUnlatchAllIn = true;
      }
      this.betScrubAllInLocked = false;
    }

    if (hitAllIn) {
      if (this.betScrubAllInLocked) return;
      this.betScrubAllInLocked = true;
      try {
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate([10, 20, 14]);
        }
      } catch {
        // Ignore
      }
      const ctx = await this.ensureRunningSfxContext();
      if (!ctx || !this.sfxGain || this.disposed) return;
      const detentBuf = await this.loadBuffer(GRAND_SLAM_CASINO_SFX_URLS.chipAllInDetent);
      if (!detentBuf || this.disposed || !this.sfxGain) return;
      this.scheduleLayeredBuffer(ctx, ctx.currentTime, {
        buffer: detentBuf,
        gain: 0.94,
        pan: getSeatCompassPan(seatCompass),
        alwaysCreatePanner: Boolean(seatCompass),
        sendToRoomTail: true,
      });
      return;
    }

    if (didUnlatchAllIn) {
      this.lastBetScrubAtMs = nowPerfMs();
      try {
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate(6);
        }
      } catch {
        // Ignore
      }
      const ctx = await this.ensureRunningSfxContext();
      if (!ctx || !this.sfxGain || this.disposed) return;
      const unlatchBuf = await this.loadBuffer(GRAND_SLAM_CASINO_SFX_URLS.chipDragTicks[2]);
      if (!unlatchBuf || this.disposed || !this.sfxGain) return;
      this.scheduleLayeredBuffer(ctx, ctx.currentTime, {
        buffer: unlatchBuf,
        gain: 0.72,
        playbackRate: 0.78,
        pan: getSeatCompassPan(seatCompass) || (f - 0.5) * 0.14,
        alwaysCreatePanner: true,
        lowpassHz: 12000,
        maxDurationSec: 0.075,
        sendToRoomTail: true,
      });
      return;
    }

    const nowMs = nowPerfMs();
    if (!isNotchSnap && nowMs - this.lastBetScrubAtMs < 36) return;
    this.lastBetScrubAtMs = nowMs;

    const nearPresetNotch =
      isNotchSnap ||
      Math.abs(f - 0.25) < 0.025 ||
      Math.abs(f - 0.333) < 0.025 ||
      Math.abs(f - 0.5) < 0.025 ||
      Math.abs(f - 0.667) < 0.025 ||
      Math.abs(f - 0.75) < 0.025;

    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(nearPresetNotch ? 8 : 4);
      }
    } catch {
      // Ignore
    }

    const ticks = GRAND_SLAM_CASINO_SFX_URLS.chipDragTicks;
    const url = ticks[this.betScrubTickCounter % ticks.length];
    this.betScrubTickCounter += 1;
    const ctx = await this.ensureRunningSfxContext();
    if (!ctx || !this.sfxGain || this.disposed) return;
    const [buf, brassBuf] = await Promise.all([
      this.loadBuffer(url),
      nearPresetNotch ? this.loadBuffer(SFX_VARIANTS.brass_coin[0]) : Promise.resolve(null),
    ]);
    if (!buf || this.disposed || !this.sfxGain) return;

    const now = ctx.currentTime;
    const pan = getSeatCompassPan(seatCompass) || (f - 0.5) * 0.14;
    this.scheduleLayeredBuffer(ctx, now, {
      buffer: buf,
      gain: clampRange((nearPresetNotch ? 0.56 : 0.42) + 0.16 * f, 0.38, 0.68),
      playbackRate: clampRange(
        0.90 + 0.34 * f + (nearPresetNotch ? 0.03 : 0) + (Math.random() * 2 - 1) * 0.012,
        0.88,
        1.30,
      ),
      pan,
      alwaysCreatePanner: true,
      sendToRoomTail: true,
    });
    if (brassBuf && nearPresetNotch) {
      // Subtle 55ms machined brushed-brass caliper notch kiss for Min · ⅓ · ½ · Pot snap!
      this.scheduleLayeredBuffer(ctx, now, {
        buffer: brassBuf,
        delaySec: 0.004,
        gain: 0.18,
        playbackRate: clampRange(0.96 + 0.18 * f, 0.94, 1.18),
        pan,
        alwaysCreatePanner: true,
        lowpassHz: 14500,
        maxDurationSec: 0.055,
      });
    }
  }

  /**
   * "The Acoustic Chip Tell" (synced 1:1 with Graphics `ChipTransferSpec.tellSloppiness01`):
   * - `0.0` (Monster / calm precision): Clean heavy unified clay column push.
   * - `>= 0.55` (Nervous bluff splash): Layers 1-2 loose stray clay chips wobbling off the stack!
   */
  public async playChipBetWithTell(
    tier: 'single' | 'stack' | 'all_in',
    tellSloppiness01 = 0,
    seatCompass?: AnySeatCompass,
  ): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const eventId: AudioEventId =
      tier === 'all_in'
        ? 'chip_all_in_shove'
        : tier === 'stack'
          ? 'chip_stack_push'
          : 'chip_bet_single';
    await this.play(eventId, { seatCompass });

    const slop = clamp01(tellSloppiness01);
    if (slop < 0.55) return;

    const ctx = await this.ensureRunningSfxContext();
    if (!ctx || !this.sfxGain || this.disposed) return;
    const [t1, t2] = await Promise.all([
      this.loadBuffer(GRAND_SLAM_CASINO_SFX_URLS.chipDragTicks[0]),
      this.loadBuffer(GRAND_SLAM_CASINO_SFX_URLS.chipDragTicks[2]),
    ]);
    if (this.disposed || !this.sfxGain) return;
    const now = ctx.currentTime;
    const pan = getSeatCompassPan(seatCompass);
    if (t1) {
      this.scheduleLayeredBuffer(ctx, now, {
        buffer: t1,
        delaySec: 0.115,
        gain: 0.46 + 0.18 * slop,
        playbackRate: 1.06 + (Math.random() * 2 - 1) * 0.04,
        pan: clampRange(pan + 0.08, -0.65, 0.65),
        alwaysCreatePanner: true,
        sendToRoomTail: true,
      });
    }
    if (t2 && slop >= 0.72) {
      this.scheduleLayeredBuffer(ctx, now, {
        buffer: t2,
        delaySec: 0.195,
        gain: 0.42 + 0.14 * slop,
        playbackRate: 0.96 + (Math.random() * 2 - 1) * 0.04,
        pan: clampRange(pan - 0.06, -0.65, 0.65),
        alwaysCreatePanner: true,
        sendToRoomTail: true,
      });
    }
  }

  /** Playful conspiratorial Rabbit Hunt card-flip cue (`poker_rabbit_hunt.mp3`). */
  public async playPokerRabbitHuntReveal(): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const ctx = await this.ensureRunningSfxContext();
    if (!ctx || !this.sfxGain || this.disposed) return;
    const buf = await this.loadBuffer(GRAND_SLAM_CASINO_SFX_URLS.pokerRabbitHunt);
    if (!buf || this.disposed || !this.sfxGain) return;
    this.scheduleLayeredBuffer(ctx, ctx.currentTime, {
      buffer: buf,
      gain: 0.90,
      pan: 0.14,
      alwaysCreatePanner: true,
      sendToRoomTail: true,
    });
  }

  /**
   * Unpitched tactile double clay/wood inflection when Turn/River flips the All-In equity leader.
   */
  public async playEquitySwingTick(favoredHuman: boolean): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const ctx = await this.ensureRunningSfxContext();
    if (!ctx || !this.sfxGain || this.disposed) return;
    const [t1, t2] = await Promise.all([
      this.loadBuffer(GRAND_SLAM_CASINO_SFX_URLS.chipDragTicks[1]),
      this.loadBuffer(GRAND_SLAM_CASINO_SFX_URLS.chipDragTicks[0]),
    ]);
    if (this.disposed || !this.sfxGain) return;
    const now = ctx.currentTime;
    if (t1) {
      this.scheduleLayeredBuffer(ctx, now, {
        buffer: t1,
        gain: 0.70,
        playbackRate: favoredHuman ? 1.08 : 0.94,
        pan: favoredHuman ? -0.06 : 0.06,
        alwaysCreatePanner: true,
      });
    }
    if (t2) {
      this.scheduleLayeredBuffer(ctx, now, {
        buffer: t2,
        delaySec: 0.075,
        gain: 0.78,
        playbackRate: favoredHuman ? 1.24 : 0.84,
        pan: favoredHuman ? 0.08 : -0.08,
        alwaysCreatePanner: true,
      });
    }
    if (!favoredHuman && this.isStudioCrowdEnabled()) {
      void this.playBroadcastCrowdReaction('gasp', 0.65);
    }
  }

  /** Crisp close-miked acrylic cut-card window flick right before the Blackjack 2-packet riffle shuffle (400ms cross-API dedupe!). */
  public async playBlackjackCutCardFlick(): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const nowMs = nowPerfMs();
    if (nowMs - this.lastBlackjackCutCardFlickAtMs < 400) return;
    this.lastBlackjackCutCardFlickAtMs = nowMs;
    const ctx = await this.ensureRunningSfxContext();
    if (!ctx || !this.sfxGain || this.disposed) return;
    const buf = await this.loadBuffer(SFX_VARIANTS.blackjack_shoe_slide[0]);
    if (!buf || this.disposed || !this.sfxGain) return;
    this.scheduleLayeredBuffer(ctx, ctx.currentTime, {
      buffer: buf,
      gain: 0.72,
      playbackRate: 1.15,
      pan: -0.18,
      alwaysCreatePanner: true,
      maxDurationSec: 0.14,
      sendToRoomTail: true,
    });
  }

  /** Unpitched tactile antique-brass & clay sparkle for Blackjack `21+3` side-bet wins (0% key clash!). */
  public async playBlackjackSideBetWin(payoutMult = 5): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const ctx = await this.ensureRunningSfxContext();
    if (!ctx || !this.sfxGain || this.disposed) return;
    const [coinBuf, chipBuf] = await Promise.all([
      this.loadBuffer(SFX_VARIANTS.brass_coin[0]),
      this.loadBuffer(GRAND_SLAM_CASINO_SFX_URLS.chipAllInDetent),
    ]);
    if (this.disposed || !this.sfxGain) return;
    const now = ctx.currentTime;
    const lift = payoutMult >= 25 ? 1.12 : payoutMult >= 10 ? 1.06 : 1.0;
    if (chipBuf) {
      this.scheduleLayeredBuffer(ctx, now, {
        buffer: chipBuf,
        gain: 0.62,
        playbackRate: lift,
        pan: -0.10,
        alwaysCreatePanner: true,
        sendToRoomTail: true,
      });
    }
    if (coinBuf) {
      this.scheduleLayeredBuffer(ctx, now, {
        buffer: coinBuf,
        delaySec: 0.055,
        gain: 0.46,
        playbackRate: lift * 1.04,
        pan: 0.12,
        alwaysCreatePanner: true,
        sendToRoomTail: true,
      });
    }
  }

  /**
   * Zero-Modal Blackjack Dealer-Bust Table Cheer:
   * Fires our 100% non-pitched `blackjack_dealer_bust.mp3` (bust slap + muck sweep + clay payout)
   * followed 220ms later by joyful staggered tablemate `cheer` voices (~38% anti-fatigue rate
   * so Hand #50 never gets repetitive; pass `forceCheer = true` for deterministic big busts!).
   */
  public async playBlackjackDealerBustTableCelebrate(
    survivors: ReadonlyArray<{ mascotId: MascotId; seatCompass?: AnySeatCompass }> = [],
    forceCheer = false,
  ): Promise<void> {
    if (this.disposed) return;
    await this.play('blackjack_dealer_bust');
    if (
      survivors.length > 0 &&
      this.arePartnerChimesEnabled() &&
      (forceCheer || Math.random() < 0.38)
    ) {
      this.playCamaraderieReactionChain(
        survivors.slice(0, 3).map((s, idx) => ({
          mascotId: s.mascotId,
          mood: 'cheer' as const,
          seatCompass: s.seatCompass,
          delayMs: 220 + idx * 380,
        })),
      );
    }
  }

  /**
   * Pitch D ("Flash the Bluff"): Cheeky crisp twin-card flash flip followed by staggered
   * table-wide `shock`/`salty` rival reactions. Accepts either an explicit rival list OR a
   * folded reactor count (BroadcastAudioBridge compatibility), switching to a snappy 220ms
   * 6-Max micro-gasp stagger when 4-5 folded rivals react simultaneously!
   */
  public async playFlashBluffReveal(
    reactors:
      | number
      | ReadonlyArray<{ mascotId: MascotId; seatCompass?: AnySeatCompass }> = [],
  ): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const ctx = await this.ensureRunningSfxContext();
    if (!ctx || !this.sfxGain || this.disposed) return;
    const [snap1, snap2] = await Promise.all([
      this.loadBuffer(this.pickVariantUrl('card_snap', SFX_VARIANTS.card_snap)),
      this.loadBuffer(this.pickVariantUrl('card_snap', SFX_VARIANTS.card_snap)),
    ]);
    if (this.disposed || !this.sfxGain) return;
    const now = ctx.currentTime;
    if (snap1) {
      this.scheduleLayeredBuffer(ctx, now, {
        buffer: snap1,
        gain: 0.80,
        playbackRate: 1.04,
        pan: -0.10,
        alwaysCreatePanner: true,
        sendToRoomTail: true,
      });
    }
    if (snap2) {
      this.scheduleLayeredBuffer(ctx, now, {
        buffer: snap2,
        delaySec: 0.065,
        gain: 0.86,
        playbackRate: 1.11,
        pan: 0.10,
        alwaysCreatePanner: true,
        sendToRoomTail: true,
      });
    }

    const defaultSixMaxCast: ReadonlyArray<{ mascotId: MascotId; seatCompass: AnySeatCompass }> = [
      { mascotId: 'barnaby', seatCompass: 'west_near' },
      { mascotId: 'vesper', seatCompass: 'west_far' },
      { mascotId: 'clover', seatCompass: 'north' },
      { mascotId: 'pip', seatCompass: 'east_far' },
      { mascotId: 'mochi', seatCompass: 'east_near' },
    ];
    const resolvedReactors: ReadonlyArray<{ mascotId: MascotId; seatCompass?: AnySeatCompass }> =
      typeof reactors === 'number'
        ? defaultSixMaxCast.slice(0, clampRange(Math.trunc(reactors), 0, 5))
        : reactors.slice(0, 5);

    if (resolvedReactors.length > 0 && this.arePartnerChimesEnabled()) {
      const isFullTable6Max = resolvedReactors.length >= 4;
      const stepMs = isFullTable6Max ? 220 : 380;
      const baseDelayMs = isFullTable6Max ? 140 : 155;
      this.playCamaraderieReactionChain(
        resolvedReactors.map((r, idx) => ({
          mascotId: r.mascotId,
          mood: idx % 2 === 0 ? ('shock' as const) : ('salty' as const),
          seatCompass: r.seatCompass,
          delayMs: baseDelayMs + idx * stepMs,
        })),
        isFullTable6Max ? 220 : 360,
      );
    }
  }

  /**
   * 100% Unpitched Antique-Brass Foil Shimmer when Poker live hand-rank upgrades on Flop/Turn/River
   * (zero competing pitched notes -> 0% polytonal key clash across all 14 jukebox tracks!).
   */
  public async playPokerHandUpgradeGlint(tier: 1 | 2 | 3 = 1): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const ctx = await this.ensureRunningSfxContext();
    if (!ctx || !this.sfxGain || this.disposed) return;
    const url =
      tier >= 3
        ? WAR_ESCALATION_URLS.royalShimmer
        : tier === 2
          ? SFX_VARIANTS.loupe_chime[0]
          : GRAND_SLAM_CASINO_SFX_URLS.chipDragTicks[2];
    const buf = await this.loadBuffer(url);
    if (!buf || this.disposed || !this.sfxGain) return;
    this.scheduleLayeredBuffer(ctx, ctx.currentTime, {
      buffer: buf,
      gain: tier >= 3 ? 0.54 : tier === 2 ? 0.44 : 0.36,
      playbackRate: tier >= 3 ? 1.04 : tier === 2 ? 1.02 : 1.12,
      lowpassHz: 15000,
      sendToRoomTail: true,
    });
  }

  /**
   * Couples live `visual.tableHeatTier` (`0=Cool .. 3=On Fire`) subtly into room ambience warmth.
   * Strictly 0.0000 leak in Own Music Mode!
   */
  public setTableHeatTier(tier: TableHeatTier): void {
    if (this.disposed) return;
    const next = clampRange(Math.trunc(tier), 0, 3) as TableHeatTier;
    if (this.tableHeatTier === next) return;
    this.tableHeatTier = next;
    if (this.settings.ownMusicMode) return;
    this.ensureContext();
    this.applyBroadcastMixTargets(0.45);
  }

  /**
   * Couples Pot-Gravity Spotlight Narrowing (`>= 15 BB`) & Short-Stack Survival (`<= 5 BB`)
   * subtly into parlor music/ambience focus (-2..-3.5 dB). Strictly 0.0000 leak in Own Music Mode!
   */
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
    if (this.stareDownTellTimer !== null) {
      clearTimeout(this.stareDownTellTimer);
      this.cleanupTimers.delete(this.stareDownTellTimer);
      this.stareDownTellTimer = null;
    }
    if (!this.activeStareDownHeartbeat) return;
    const { source, gainNode } = this.activeStareDownHeartbeat;
    this.activeStareDownHeartbeat = null;
    try {
      source.stop();
      source.disconnect();
      gainNode.disconnect();
    } catch {
      // Ignore already stopped
    }
  }

  private clearAllInDropTimers(): void {
    for (const timer of this.allInDropTimers) {
      clearTimeout(timer);
      this.cleanupTimers.delete(timer);
    }
    this.allInDropTimers.clear();
  }

  /**
   * Deterministic snapshot of the current television broadcast mix targets.
   */
  public getBroadcastMixState(): BroadcastMixState {
    const computed = this.computeBroadcastMixTargets();
    return {
      tensionLevel01: this.tensionLevel01,
      silenceDropActive: this.silenceDropActive,
      tableCamActive: this.tableCamActive,
      ...computed,
    };
  }

  public dispose(): void {
    if (this.disposed) return;
    this.cancelDealCascade();
    this.stopActiveMascotChimes();
    this.stopActiveAnimalVoices();
    for (const sfx of Array.from(this.activeSfxVoices)) {
      try {
        sfx.source.stop();
      } catch {
        // Ignore already-stopped source
      }
      try {
        sfx.source.disconnect();
        sfx.gainNode.disconnect();
      } catch {
        // Ignore
      }
    }
    this.activeSfxVoices.clear();
    this.clearCamaraderieTimers();
    if (this.silenceDropTimer !== null) {
      clearTimeout(this.silenceDropTimer);
      this.cleanupTimers.delete(this.silenceDropTimer);
      this.silenceDropTimer = null;
    }
    this.silenceDropActive = false;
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
    if (this.squeezeSettleTimer !== null) {
      clearTimeout(this.squeezeSettleTimer);
      this.cleanupTimers.delete(this.squeezeSettleTimer);
      this.squeezeSettleTimer = null;
    }

    for (const timer of this.cleanupTimers) {
      clearTimeout(timer);
    }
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
    this.lastAnimalVocalAtMs.clear();
    this.animalVoiceBags.clear();
    this.lastAnimalVoiceUrl.clear();

    if (this.ctx) {
      const ctx = this.ctx;
      this.ctx = null;
      try {
        this.musicMobileHpf?.disconnect();
        this.musicVocalPocketEq?.disconnect();
        this.ambienceMobileHpf?.disconnect();
        this.sfxWarmthFilter?.disconnect();
        this.sfxSafetyLimiter?.disconnect();
        this.ambienceDuckGain?.disconnect();
        this.tensionBusGain?.disconnect();
        this.foleyRoomSendBus?.disconnect();
        this.masterLimiter?.disconnect();
        this.roomConvolver?.disconnect();
        this.roomSendGain?.disconnect();
        this.roomTailFilter?.disconnect();
        this.animalVoiceBus?.disconnect();
        this.animalVoiceAnalyser?.disconnect();
        this.voiceBusGain?.disconnect();
        this.voiceSafetyLimiter?.disconnect();
      } catch {
        // Ignore already-disconnected nodes
      }
      this.musicGain = null;
      this.musicDuckGain = null;
      this.ambienceGain = null;
      this.ambienceDuckGain = null;
      this.tensionBusGain = null;
      this.sfxGain = null;
      this.foleyRoomSendBus = null;
      this.animalVoiceBus = null;
      this.animalVoiceAnalyser = null;
      this.voiceBusGain = null;
      this.voiceSafetyLimiter = null;
      this.musicBroadcastFilter = null;
      this.musicBroadcastGain = null;
      this.musicMobileHpf = null;
      this.musicVocalPocketEq = null;
      this.ambienceBroadcastFilter = null;
      this.ambienceBroadcastGain = null;
      this.ambienceMobileHpf = null;
      this.sfxWarmthFilter = null;
      this.sfxSafetyLimiter = null;
      this.sfxBroadcastGain = null;
      this.masterLimiter = null;
      this.roomConvolver = null;
      this.roomSendGain = null;
      this.roomTailFilter = null;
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
      try {
        ctx = new Ctor({ latencyHint: 'interactive' });
      } catch {
        ctx = new Ctor();
      }
      const now = ctx.currentTime;
      const master = ctx.createGain();
      const music = ctx.createGain();
      const musicDuck = ctx.createGain();
      const ambience = ctx.createGain();
      const sfx = ctx.createGain();

      // Static television broadcast mix nodes wired upfront at context creation
      // (zero mid-track disconnect/splice clicks on first tension ramp or Table-Cam morph)
      const musicBroadcastGain = ctx.createGain();
      const ambienceBroadcastGain = ctx.createGain();
      const sfxBroadcastGain = ctx.createGain();
      const musicBroadcastFilter =
        typeof ctx.createBiquadFilter === 'function' ? ctx.createBiquadFilter() : null;
      const ambienceBroadcastFilter =
        typeof ctx.createBiquadFilter === 'function' ? ctx.createBiquadFilter() : null;

      // Mobile-broadcast clarity & split-bus live-mix nodes (created strictly AFTER gains[0..7] & filters[0..1])
      const ambienceDuck = ctx.createGain();
      const tensionBus = ctx.createGain();
      const foleyRoomSendBus = ctx.createGain();
      const musicMobileHpf =
        typeof ctx.createBiquadFilter === 'function' ? ctx.createBiquadFilter() : null;
      const musicVocalPocketEq =
        typeof ctx.createBiquadFilter === 'function' ? ctx.createBiquadFilter() : null;
      const ambienceMobileHpf =
        typeof ctx.createBiquadFilter === 'function' ? ctx.createBiquadFilter() : null;
      const sfxWarmthFilter =
        typeof ctx.createBiquadFilter === 'function' ? ctx.createBiquadFilter() : null;

      const initialMix = this.computeBroadcastMixTargets();
      const maxFilterHz = Math.max(
        4000,
        Math.min(20000, Math.floor((ctx.sampleRate || 48000) * 0.48)),
      );
      const initMusicBroadcastGain = this.settings.ownMusicMode ? 1.0 : initialMix.musicTargetGain;
      const initAmbBroadcastGain = this.settings.ownMusicMode ? 1.0 : initialMix.ambienceTargetGain;
      const initSfxBroadcastGain = initialMix.sfxTargetGain;
      const initMusicFilterHz = this.settings.ownMusicMode
        ? maxFilterHz
        : Math.min(maxFilterHz, initialMix.musicLowpassHz);
      const initAmbFilterHz = this.settings.ownMusicMode
        ? maxFilterHz
        : Math.min(maxFilterHz, initialMix.ambienceLowpassHz);

      master.gain.value = 1.0;
      musicDuck.gain.value = 1.0;
      ambienceDuck.gain.value = 1.0;
      tensionBus.gain.value = 0;
      foleyRoomSendBus.gain.value = 1.0;
      musicBroadcastGain.gain.value = initMusicBroadcastGain;
      ambienceBroadcastGain.gain.value = initAmbBroadcastGain;
      sfxBroadcastGain.gain.value = initSfxBroadcastGain;

      master.gain.setValueAtTime(1.0, now);
      musicDuck.gain.setValueAtTime(1.0, now);
      ambienceDuck.gain.setValueAtTime(1.0, now);
      tensionBus.gain.setValueAtTime(0, now);
      foleyRoomSendBus.gain.setValueAtTime(1.0, now);
      musicBroadcastGain.gain.setValueAtTime(initMusicBroadcastGain, now);
      ambienceBroadcastGain.gain.setValueAtTime(initAmbBroadcastGain, now);
      sfxBroadcastGain.gain.setValueAtTime(initSfxBroadcastGain, now);

      if (musicBroadcastFilter) {
        musicBroadcastFilter.type = 'lowpass';
        musicBroadcastFilter.Q.value = 0.707;
        musicBroadcastFilter.frequency.value = initMusicFilterHz;
        if (typeof musicBroadcastFilter.frequency.setValueAtTime === 'function') {
          musicBroadcastFilter.frequency.setValueAtTime(initMusicFilterHz, now);
        }
      }
      if (ambienceBroadcastFilter) {
        ambienceBroadcastFilter.type = 'lowpass';
        ambienceBroadcastFilter.Q.value = 0.707;
        ambienceBroadcastFilter.frequency.value = initAmbFilterHz;
        if (typeof ambienceBroadcastFilter.frequency.setValueAtTime === 'function') {
          ambienceBroadcastFilter.frequency.setValueAtTime(initAmbFilterHz, now);
        }
      }
      if (musicMobileHpf) {
        musicMobileHpf.type = 'highpass';
        musicMobileHpf.Q.value = 0.707;
        musicMobileHpf.frequency.value = 48;
        if (typeof musicMobileHpf.frequency.setValueAtTime === 'function') {
          musicMobileHpf.frequency.setValueAtTime(48, now);
        }
      }
      if (musicVocalPocketEq) {
        musicVocalPocketEq.type = 'peaking';
        musicVocalPocketEq.Q.value = 1.05;
        musicVocalPocketEq.frequency.value = 2200;
        if (typeof musicVocalPocketEq.frequency.setValueAtTime === 'function') {
          musicVocalPocketEq.frequency.setValueAtTime(2200, now);
        }
        if (musicVocalPocketEq.gain) {
          musicVocalPocketEq.gain.value = 0;
          if (typeof musicVocalPocketEq.gain.setValueAtTime === 'function') {
            musicVocalPocketEq.gain.setValueAtTime(0, now);
          }
        }
      }
      if (ambienceMobileHpf) {
        ambienceMobileHpf.type = 'highpass';
        ambienceMobileHpf.Q.value = 0.707;
        ambienceMobileHpf.frequency.value = 48;
        if (typeof ambienceMobileHpf.frequency.setValueAtTime === 'function') {
          ambienceMobileHpf.frequency.setValueAtTime(48, now);
        }
      }
      if (sfxWarmthFilter) {
        // Gentle transparent top-air shelf (-1.2 dB above 9.5 kHz) — preserves full ceramic clay,
        // linen cardstock & brass presence while keeping extreme >10 kHz sibilance silky!
        sfxWarmthFilter.type = 'highshelf';
        sfxWarmthFilter.Q.value = 0.707;
        sfxWarmthFilter.frequency.value = 9500;
        if (typeof sfxWarmthFilter.frequency.setValueAtTime === 'function') {
          sfxWarmthFilter.frequency.setValueAtTime(9500, now);
        }
        if (sfxWarmthFilter.gain) {
          sfxWarmthFilter.gain.value = -1.2;
          if (typeof sfxWarmthFilter.gain.setValueAtTime === 'function') {
            sfxWarmthFilter.gain.setValueAtTime(-1.2, now);
          }
        }
      }

      // Music path: music -> musicDuck -> [musicMobileHpf] -> [musicVocalPocketEq] -> [musicBroadcastFilter] -> musicBroadcastGain -> master
      music.connect(musicDuck);
      let musicTail: AudioNode = musicDuck;
      if (musicMobileHpf) {
        musicTail.connect(musicMobileHpf);
        musicTail = musicMobileHpf;
      }
      if (musicVocalPocketEq) {
        musicTail.connect(musicVocalPocketEq);
        musicTail = musicVocalPocketEq;
      }
      if (musicBroadcastFilter) {
        musicTail.connect(musicBroadcastFilter);
        musicTail = musicBroadcastFilter;
      }
      musicTail.connect(musicBroadcastGain);
      musicBroadcastGain.connect(master);

      // Tension pulse path: strictly governed by musicVolume + ownMusicMode + musicPaused + masterMuted + silenceDrop!
      tensionBus.connect(master);

      // Ambience path: ambience -> ambienceDuck -> [ambienceMobileHpf] -> [ambienceBroadcastFilter] -> ambienceBroadcastGain -> master
      ambience.connect(ambienceDuck);
      let ambTail: AudioNode = ambienceDuck;
      if (ambienceMobileHpf) {
        ambTail.connect(ambienceMobileHpf);
        ambTail = ambienceMobileHpf;
      }
      if (ambienceBroadcastFilter) {
        ambTail.connect(ambienceBroadcastFilter);
        ambTail = ambienceBroadcastFilter;
      }
      ambTail.connect(ambienceBroadcastGain);
      ambienceBroadcastGain.connect(master);

      // Warm phone-safe SFX path: sfx -> [sfxWarmthFilter] -> [sfxSafetyLimiter] -> sfxBroadcastGain -> master
      let sfxTail: AudioNode = sfx;
      if (sfxWarmthFilter) {
        sfxTail.connect(sfxWarmthFilter);
        sfxTail = sfxWarmthFilter;
      }
      let sfxSafetyLimiter: DynamicsCompressorNode | null = null;
      if (typeof ctx.createDynamicsCompressor === 'function') {
        try {
          sfxSafetyLimiter = ctx.createDynamicsCompressor();
          sfxSafetyLimiter.threshold.value = -12.0;
          sfxSafetyLimiter.knee.value = 14.0;
          sfxSafetyLimiter.ratio.value = 8.0;
          sfxSafetyLimiter.attack.value = 0.0015;
          sfxSafetyLimiter.release.value = 0.085;
          sfxTail.connect(sfxSafetyLimiter);
          sfxTail = sfxSafetyLimiter;
        } catch {
          sfxSafetyLimiter = null;
        }
      }
      sfxTail.connect(sfxBroadcastGain);
      sfxBroadcastGain.connect(master);

      // Feature-detected Master Safety Limiter (mobile phone speaker anti-clipping)
      let masterLimiter: DynamicsCompressorNode | null = null;
      if (typeof ctx.createDynamicsCompressor === 'function') {
        try {
          masterLimiter = ctx.createDynamicsCompressor();
          masterLimiter.threshold.value = -1.8;
          masterLimiter.knee.value = 5.0;
          masterLimiter.ratio.value = 12.0;
          masterLimiter.attack.value = 0.002;
          masterLimiter.release.value = 0.075;
          master.connect(masterLimiter);
          masterLimiter.connect(ctx.destination);
        } catch {
          masterLimiter = null;
          master.connect(ctx.destination);
        }
      } else {
        master.connect(ctx.destination);
      }

      // Feature-detected Parallel Venue-Matched Acoustic Room-Tail Send (ONLY physical tabletop foley taps foleyRoomSendBus!)
      let roomConvolver: ConvolverNode | null = null;
      let roomSendGain: GainNode | null = null;
      let roomTailFilter: BiquadFilterNode | null = null;
      if (
        typeof ctx.createConvolver === 'function' &&
        typeof ctx.createBuffer === 'function'
      ) {
        try {
          roomConvolver = ctx.createConvolver();
          roomSendGain = ctx.createGain();
          roomTailFilter =
            typeof ctx.createBiquadFilter === 'function' ? ctx.createBiquadFilter() : null;
          const profile = VENUE_ROOM_TAIL_PROFILE[this.worldId] ?? VENUE_ROOM_TAIL_PROFILE.park_bench;
          roomConvolver.buffer = this.buildRoomTailImpulse(ctx, profile.decaySec);
          roomSendGain.gain.value = profile.wetGain;
          foleyRoomSendBus.connect(roomSendGain);
          if (roomTailFilter) {
            roomTailFilter.type = 'lowpass';
            roomTailFilter.frequency.value = profile.brightnessHz;
            roomSendGain.connect(roomTailFilter);
            roomTailFilter.connect(roomConvolver);
          } else {
            roomSendGain.connect(roomConvolver);
          }
          // Route wet room tails into sfxSafetyLimiter / sfxBroadcastGain (NEVER bypassing safety limiting straight to master!)
          roomConvolver.connect(sfxSafetyLimiter ?? sfxBroadcastGain);
        } catch {
          roomConvolver = null;
          roomSendGain = null;
          roomTailFilter = null;
        }
      }

      // Dedicated DECOUPLED Spoken Voice Bus + Pre-Fader Zero-GC Lip-Sync Analyser (wired strictly AFTER gains[0..10]!)
      // Decouples animal voices from SFX_BUS_CALIBRATION so cards/chips/UI/stingers drop -7.45 dB without burying speech!
      const voiceBusGain = ctx.createGain();
      voiceBusGain.gain.value = 0;
      voiceBusGain.gain.setValueAtTime(0, now);
      let voiceSafetyLimiter: DynamicsCompressorNode | null = null;
      if (typeof ctx.createDynamicsCompressor === 'function') {
        try {
          voiceSafetyLimiter = ctx.createDynamicsCompressor();
          voiceSafetyLimiter.threshold.value = -10.0;
          voiceSafetyLimiter.knee.value = 12.0;
          voiceSafetyLimiter.ratio.value = 4.0;
          voiceSafetyLimiter.attack.value = 0.003;
          voiceSafetyLimiter.release.value = 0.095;
          voiceBusGain.connect(voiceSafetyLimiter);
          voiceSafetyLimiter.connect(master);
        } catch {
          voiceSafetyLimiter = null;
          voiceBusGain.connect(master);
        }
      } else {
        voiceBusGain.connect(master);
      }

      let animalVoiceBus: GainNode | null = null;
      let animalVoiceAnalyser: AnalyserNode | null = null;
      if (typeof ctx.createAnalyser === 'function') {
        try {
          animalVoiceBus = ctx.createGain();
          animalVoiceBus.gain.value = 1.0;
          animalVoiceAnalyser = ctx.createAnalyser();
          animalVoiceAnalyser.fftSize = 256;
          animalVoiceAnalyser.smoothingTimeConstant = 0.65;
          animalVoiceBus.connect(animalVoiceAnalyser);
          // Connect strictly to decoupled voiceBusGain (NEVER sfx!) while keeping analyser pre-fader for jaw lip-sync!
          animalVoiceAnalyser.connect(voiceBusGain);
        } catch {
          animalVoiceBus = null;
          animalVoiceAnalyser = null;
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
      this.animalVoiceBus = animalVoiceBus;
      this.animalVoiceAnalyser = animalVoiceAnalyser;
      this.voiceBusGain = voiceBusGain;
      this.voiceSafetyLimiter = voiceSafetyLimiter;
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
      if (typeof ctx.addEventListener === 'function') {
        ctx.addEventListener('statechange', this.handleAudioContextStateChange);
      }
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
    if ((ctx as AudioContext).state !== 'running' || !this.sfxGain) return null;
    if (!wasUnlocked && this.unlocked) {
      this.unbindUnlockListeners();
      this.syncBusGains(true);
      if (this.hasNonNeutralBroadcastMix()) {
        this.applyBroadcastMixTargets(0.05);
      }
      if (!this.settings.ownMusicMode) {
        if (!this.activeMusic && !this.musicPaused) {
          void this.startMusicTrack(this.settings.currentTrackIndex, 220);
        }
        if (!this.activeAmbience) {
          void this.startWorldAmbience(this.worldId, 450);
        }
      }
      this.notify();
    }
    return ctx;
  }

  private resolveActiveSurface(explicitSurface?: SurfaceFoleyMaterial): SurfaceAudioTag {
    const worldSurface = getWorldDef(this.worldId).audioSurfaceTag;
    if (explicitSurface) {
      return resolveSurfaceAudioTag(explicitSurface, worldSurface);
    }
    return worldSurface;
  }

  private pickSurfaceVariantUrl(bankKey: string, variants: readonly string[]): string {
    if (variants.length === 0) return './audio/sfx/card_slide_01.wav';
    if (isBrowserOffline()) {
      const precached = variants.find((u) => this.bufferCache.has(u) || OFFLINE_PRECACHED_SFX_URLS.has(u));
      if (precached) return precached;
      return this.resolveOfflineSafeUrl(variants[0]);
    }
    if (variants.length === 1) return variants[0];
    const lastIdx = this.lastSurfaceVariantIndex.get(bankKey) ?? -1;
    let nextIdx = Math.floor(Math.random() * variants.length);
    if (nextIdx === lastIdx) {
      nextIdx = (nextIdx + 1) % variants.length;
    }
    this.lastSurfaceVariantIndex.set(bankKey, nextIdx);
    return variants[nextIdx];
  }

  private resetMixDuckParamsImmediate(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    try {
      if (this.musicDuckGain) {
        this.musicDuckGain.gain.cancelScheduledValues(now);
        this.musicDuckGain.gain.setValueAtTime(1.0, now);
      }
      if (this.ambienceDuckGain) {
        this.ambienceDuckGain.gain.cancelScheduledValues(now);
        this.ambienceDuckGain.gain.setValueAtTime(1.0, now);
      }
      if (this.musicVocalPocketEq?.gain && typeof this.musicVocalPocketEq.gain.setValueAtTime === 'function') {
        this.musicVocalPocketEq.gain.cancelScheduledValues(now);
        this.musicVocalPocketEq.gain.setValueAtTime(0, now);
      }
    } catch {
      // Ignore mock AudioParam limitations
    }
  }

  /**
   * Synchronized broadcast sidechain ducking: ducks music gain, room ambience gain,
   * AND carves a warm 2.2 kHz vocal/stinger EQ pocket simultaneously without pumping.
   * Strictly no-op when `ownMusicMode` is enabled (0.0000 leak).
   */
  private duckMixPocket(
    musicRatio: number,
    ambienceRatio: number,
    vocalPocketDb: number,
    holdSec: number,
    releaseSec: number,
  ): void {
    if (this.disposed || this.settings.ownMusicMode || !this.ctx || !this.musicDuckGain) return;
    if (this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const safeHold = Math.max(0.05, holdSec);
    const safeRel = Math.max(0.08, releaseSec);

    const scheduleParamDuck = (
      param: AudioParam | undefined,
      targetVal: number,
      neutralVal: number,
      clampMin: number,
      clampMax: number,
      holdUntil: number,
      attackSec: number,
    ) => {
      if (!param) return;
      const g = param as AudioParam & { cancelAndHoldAtTime?: (t: number) => AudioParam };
      try {
        if (
          typeof g.cancelScheduledValues === 'function' &&
          typeof g.setValueAtTime === 'function' &&
          typeof g.linearRampToValueAtTime === 'function'
        ) {
          const held = clampRange(g.value, clampMin, clampMax);
          if (typeof g.cancelAndHoldAtTime === 'function') {
            g.cancelAndHoldAtTime(now);
          } else {
            g.cancelScheduledValues(now);
            g.setValueAtTime(held, now);
          }
          g.linearRampToValueAtTime(targetVal, now + attackSec);
          g.setValueAtTime(targetVal, holdUntil);
          g.linearRampToValueAtTime(neutralVal, holdUntil + safeRel);
        }
      } catch {
        // Ignore partial AudioParam mocks
      }
    };

    const safeMusicRatio = clampRange(musicRatio, 0.18, 1.0);
    const reqMusicUntil = now + safeHold;
    const musicActive = now < this.musicDuckUntilCtxTime;
    const effMusicRatio = musicActive ? Math.min(safeMusicRatio, this.musicDuckFloor) : safeMusicRatio;
    const effMusicUntil = musicActive ? Math.max(this.musicDuckUntilCtxTime, reqMusicUntil) : reqMusicUntil;
    this.musicDuckFloor = effMusicRatio;
    this.musicDuckUntilCtxTime = effMusicUntil;
    scheduleParamDuck(this.musicDuckGain.gain, effMusicRatio, 1.0, 0.18, 1.0, effMusicUntil, 0.022);

    if (ambienceRatio < 0.999 && this.ambienceDuckGain) {
      const safeAmbRatio = clampRange(ambienceRatio, 0.35, 1.0);
      const reqAmbUntil = now + safeHold;
      const ambActive = now < this.ambienceDuckUntilCtxTime;
      const effAmbRatio = ambActive ? Math.min(safeAmbRatio, this.ambienceDuckFloor) : safeAmbRatio;
      const effAmbUntil = ambActive ? Math.max(this.ambienceDuckUntilCtxTime, reqAmbUntil) : reqAmbUntil;
      this.ambienceDuckFloor = effAmbRatio;
      this.ambienceDuckUntilCtxTime = effAmbUntil;
      scheduleParamDuck(this.ambienceDuckGain.gain, effAmbRatio, 1.0, 0.35, 1.0, effAmbUntil, 0.028);
    }

    if (vocalPocketDb < -0.1 && this.musicVocalPocketEq?.gain) {
      const safeDb = clampRange(vocalPocketDb, -8.0, 0);
      const reqEqUntil = now + safeHold;
      const eqActive = now < this.vocalPocketUntilCtxTime;
      const effDb = eqActive ? Math.min(safeDb, this.vocalPocketDbFloor) : safeDb;
      const effEqUntil = eqActive ? Math.max(this.vocalPocketUntilCtxTime, reqEqUntil) : reqEqUntil;
      this.vocalPocketDbFloor = effDb;
      this.vocalPocketUntilCtxTime = effEqUntil;
      scheduleParamDuck(this.musicVocalPocketEq.gain, effDb, 0, -8.0, 0, effEqUntil, 0.025);
    }
  }

  private duckMusicPocket(duckRatio: number, holdSec: number, releaseSec: number): void {
    this.duckMixPocket(duckRatio, 1.0, 0, holdSec, releaseSec);
  }

  private scheduleLayeredBuffer(
    ctx: AudioContext,
    baseTime: number,
    spec: ScheduledLayerSpec,
  ): void {
    if (this.disposed || !this.sfxGain) return;
    const isRoutineLayered = Boolean(
      spec.trackCascade || (spec.maxDurationSec !== undefined && spec.maxDurationSec <= 0.18),
    );
    if (!this.canSpawnTransientHardwareNode(isRoutineLayered ? 'normal' : 'hero')) return;

    const startTime = Math.max(ctx.currentTime, baseTime + Math.max(0, spec.delaySec ?? 0));
    const source = ctx.createBufferSource();
    this.trackHardwareSourceNode(source);
    source.buffer = spec.buffer;
    source.playbackRate.value = clampRange(spec.playbackRate ?? 1.0, 0.35, 2.5);

    const intermediateNodes: AudioNode[] = [];
    let tail: AudioNode = source;

    if (spec.highpassHz && spec.highpassHz > 20 && typeof ctx.createBiquadFilter === 'function') {
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      if (typeof hp.frequency.setValueAtTime === 'function') {
        hp.frequency.setValueAtTime(spec.highpassHz, startTime);
      } else {
        hp.frequency.value = spec.highpassHz;
      }
      hp.Q.value = 0.707;
      tail.connect(hp);
      tail = hp;
      intermediateNodes.push(hp);
    }

    if (spec.lowpassHz && spec.lowpassHz < 20000 && typeof ctx.createBiquadFilter === 'function') {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      if (typeof lp.frequency.setValueAtTime === 'function') {
        lp.frequency.setValueAtTime(spec.lowpassHz, startTime);
      } else {
        lp.frequency.value = spec.lowpassHz;
      }
      lp.Q.value = 0.707;
      tail.connect(lp);
      tail = lp;
      intermediateNodes.push(lp);
    }

    if (
      spec.presenceBoostDb &&
      Math.abs(spec.presenceBoostDb) > 0.1 &&
      typeof ctx.createBiquadFilter === 'function'
    ) {
      const pres = ctx.createBiquadFilter();
      if (pres.gain) {
        pres.type = 'peaking';
        pres.Q.value = 1.0;
        if (typeof pres.frequency.setValueAtTime === 'function') {
          pres.frequency.setValueAtTime(2400, startTime);
        } else {
          pres.frequency.value = 2400;
        }
        pres.gain.value = clampRange(spec.presenceBoostDb, -6, 6);
        tail.connect(pres);
        tail = pres;
        intermediateNodes.push(pres);
      }
    }

    const panVal = clampRange(spec.pan ?? 0, -1, 1);
    if (
      (spec.alwaysCreatePanner || Math.abs(panVal) > 0.001) &&
      typeof ctx.createStereoPanner === 'function'
    ) {
      const panner = ctx.createStereoPanner();
      if (typeof panner.pan.setValueAtTime === 'function') {
        panner.pan.setValueAtTime(panVal, startTime);
      } else {
        panner.pan.value = panVal;
      }
      tail.connect(panner);
      tail = panner;
      intermediateNodes.push(panner);
    }

    const voiceGain = ctx.createGain();
    const gainVal = clampRange(spec.gain ?? 1.0, 0, 1.5);
    voiceGain.gain.value = gainVal;
    if (typeof voiceGain.gain.setValueAtTime === 'function') {
      voiceGain.gain.setValueAtTime(gainVal, startTime);
    }

    if (
      spec.maxDurationSec &&
      spec.maxDurationSec >= 0.012 &&
      typeof voiceGain.gain.setValueAtTime === 'function' &&
      typeof voiceGain.gain.linearRampToValueAtTime === 'function'
    ) {
      // Adaptive fade length ensures even 15-25ms tactile micro-ticks fade out cleanly without mid-wave clicks!
      const fadeDur = Math.min(0.018, Math.max(0.004, spec.maxDurationSec * 0.35));
      const fadeStart = startTime + Math.max(0.004, spec.maxDurationSec - fadeDur);
      voiceGain.gain.setValueAtTime(gainVal, fadeStart);
      voiceGain.gain.linearRampToValueAtTime(0.0001, startTime + spec.maxDurationSec);
      voiceGain.gain.setValueAtTime(0, startTime + spec.maxDurationSec + 0.002);
    }

    tail.connect(voiceGain);
    if (spec.routeToTensionBus && this.tensionBusGain) {
      voiceGain.connect(this.tensionBusGain);
    } else if (spec.trackAnimalSeatKey && (this.animalVoiceBus || this.voiceBusGain)) {
      voiceGain.connect(this.animalVoiceBus ?? this.voiceBusGain!);
    } else {
      voiceGain.connect(this.sfxGain);
    }
    if (spec.sendToRoomTail && this.foleyRoomSendBus && !spec.routeToTensionBus) {
      voiceGain.connect(this.foleyRoomSendBus);
    }

    let cascadeHandle: ActiveCascadeVoice | null = null;
    if (spec.trackCascade) {
      cascadeHandle = { source, gainNode: voiceGain, startTime, initialGain: gainVal };
      this.activeDealCascadeVoices.add(cascadeHandle);
    }
    let mascotChimeHandle: { source: AudioBufferSourceNode; voiceGain?: GainNode } | null = null;
    if (spec.trackMascotChime) {
      // Strictly monophonic mascot signatures (never stack 2 overlapping character chimes!)
      this.stopActiveMascotChimes();
      mascotChimeHandle = { source, voiceGain };
      this.activeMascotChimeVoices.add(mascotChimeHandle);
    }
    let animalVoiceKey: string | null = null;
    let animalVoiceHandle: { source: AudioBufferSourceNode; gainNode: GainNode; startedAtCtx: number } | null =
      null;
    if (spec.trackAnimalSeatKey) {
      animalVoiceKey = spec.trackAnimalSeatKey;
      animalVoiceHandle = { source, gainNode: voiceGain, startedAtCtx: startTime };
      this.activeAnimalVoices.set(animalVoiceKey, animalVoiceHandle);
    }

    const sfxHandle =
      !spec.trackCascade && !spec.trackAnimalSeatKey && !spec.trackMascotChime
        ? this.registerAndEnforceSfxPolyphony(ctx, 'layered:sfx', source, voiceGain, startTime)
        : null;

    source.onended = () => {
      if (sfxHandle) {
        this.activeSfxVoices.delete(sfxHandle);
      }
      if (cascadeHandle) {
        this.activeDealCascadeVoices.delete(cascadeHandle);
      }
      if (mascotChimeHandle) {
        this.activeMascotChimeVoices.delete(mascotChimeHandle);
      }
      if (animalVoiceKey && this.activeAnimalVoices.get(animalVoiceKey) === animalVoiceHandle) {
        this.activeAnimalVoices.delete(animalVoiceKey);
      }
      try {
        source.disconnect();
      } catch {
        // Ignore
      }
      for (const node of intermediateNodes) {
        try {
          node.disconnect();
        } catch {
          // Ignore
        }
      }
      try {
        voiceGain.disconnect();
      } catch {
        // Ignore
      }
    };

    const rate = source.playbackRate.value;
    if (spec.maxDurationSec && spec.maxDurationSec > 0) {
      if (typeof source.stop === 'function') {
        // Use wall-clock AudioContext.currentTime stop() so playbackRate > 1 never truncates mid-fade!
        source.start(startTime);
        source.stop(startTime + spec.maxDurationSec + 0.004);
      } else {
        source.start(startTime, 0, (spec.maxDurationSec + 0.004) * rate);
      }
    } else {
      source.start(startTime);
    }
  }

  private syncBusGains(immediate: boolean): void {
    if (!this.ctx || !this.musicGain || !this.ambienceGain || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const muteMul = this.masterMuted ? 0 : 1;
    const musicPerceptual = perceptualFaderGain(this.settings.musicVolume);
    const ambiencePerceptual = perceptualFaderGain(this.settings.ambienceVolume);
    const sfxPerceptual = perceptualFaderGain(this.settings.sfxVolume);
    const targetMusic = (this.settings.ownMusicMode || this.musicPaused ? 0 : musicPerceptual) * muteMul;
    const targetAmbience =
      (this.settings.ownMusicMode ? 0 : ambiencePerceptual * AMBIENCE_BUS_CALIBRATION) * muteMul;
    const targetSfx = sfxPerceptual * SFX_BUS_CALIBRATION * muteMul;
    const targetVoice = sfxPerceptual * VOICE_BUS_CALIBRATION * muteMul;
    const targetTensionBus = this.silenceDropActive ? targetMusic * 0.015 : targetMusic;

    if (immediate) {
      this.musicGain.gain.cancelScheduledValues(now);
      this.ambienceGain.gain.cancelScheduledValues(now);
      this.sfxGain.gain.cancelScheduledValues(now);
      this.musicGain.gain.setValueAtTime(targetMusic, now);
      this.ambienceGain.gain.setValueAtTime(targetAmbience, now);
      this.sfxGain.gain.setValueAtTime(targetSfx, now);
      if (this.voiceBusGain) {
        this.voiceBusGain.gain.cancelScheduledValues(now);
        this.voiceBusGain.gain.setValueAtTime(targetVoice, now);
      }
      if (this.tensionBusGain) {
        this.tensionBusGain.gain.cancelScheduledValues(now);
        this.tensionBusGain.gain.setValueAtTime(targetTensionBus, now);
      }
      if (this.foleyRoomSendBus) {
        this.foleyRoomSendBus.gain.cancelScheduledValues(now);
        this.foleyRoomSendBus.gain.setValueAtTime(targetSfx, now);
      }
    } else {
      this.musicGain.gain.setTargetAtTime(targetMusic, now, 0.04);
      this.ambienceGain.gain.setTargetAtTime(targetAmbience, now, 0.04);
      this.sfxGain.gain.setTargetAtTime(targetSfx, now, 0.02);
      if (this.voiceBusGain) {
        this.voiceBusGain.gain.setTargetAtTime(targetVoice, now, 0.02);
      }
      if (this.tensionBusGain) {
        this.tensionBusGain.gain.setTargetAtTime(targetTensionBus, now, 0.04);
      }
      if (this.foleyRoomSendBus) {
        this.foleyRoomSendBus.gain.setTargetAtTime(targetSfx, now, 0.02);
      }
    }
    if (targetMusic <= 0.001 && this.activeTensionPulse) {
      this.stopTensionPulseImmediate();
    }
  }

  private resolveOfflineSafeUrl(url: string): string {
    if (!isBrowserOffline() || this.bufferCache.has(url) || OFFLINE_PRECACHED_SFX_URLS.has(url)) {
      return url;
    }
    if (url.includes('/ambience/')) return './audio/ambience/park_bench.mp3';
    if (url.includes('/music/')) return './audio/music/track_01.mp3';
    if (url.includes('card_slide')) return './audio/sfx/card_slide_01.wav';
    if (url.includes('slide')) return './audio/sfx/cedar_card_slide_01.wav';
    if (url.includes('card_snap') || url.includes('riffle')) return './audio/sfx/card_snap_01.wav';
    if (url.includes('slap') || url.includes('felt_tap')) return './audio/sfx/cedar_card_slap_01.wav';
    if (url.includes('thump')) return './audio/sfx/cedar_book_thump.wav';
    if (url.includes('mascot_')) return './audio/sfx/stolen_royal_chime.mp3';
    if (url.includes('voice_')) return './audio/sfx/ui_click.wav';
    if (url.includes('coin') || url.includes('clink') || url.includes('hook_')) return './audio/sfx/stolen_royal_chime.mp3';
    if (url.includes('pencil') || url.includes('eraser')) return './audio/sfx/ui_click.wav';
    if (url.includes('chime') || url.includes('ceremony')) return './audio/sfx/stolen_royal_chime.mp3';
    return './audio/sfx/ui_click.wav';
  }

  private resolveEventVariants(eventId: ExtendedAudioEventId): readonly string[] | undefined {
    if (Object.prototype.hasOwnProperty.call(SFX_VARIANTS, eventId)) {
      return SFX_VARIANTS[eventId as AudioEventId];
    }
    if (eventId === 'mascot_peacock') return [MASCOT_CHIME_URLS.peacock];
    if (eventId === 'mascot_chameleon') return [MASCOT_CHIME_URLS.chameleon];
    if (Object.prototype.hasOwnProperty.call(BROADCAST_MICRO_FOLEY_URLS, eventId)) {
      return [BROADCAST_MICRO_FOLEY_URLS[eventId as BroadcastMicroFoleyId]];
    }
    return undefined;
  }

  private async playTableCamWhoosh(engaging: boolean): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const ctx = await this.ensureRunningSfxContext();
    if (!ctx || !this.sfxGain || this.disposed) return;
    const buf = await this.loadBuffer(BROADCAST_MICRO_FOLEY_URLS.table_cam_whoosh);
    if (!buf || this.disposed || !this.sfxGain || this.settings.sfxVolume <= 0.001) return;
    this.scheduleLayeredBuffer(ctx, ctx.currentTime, {
      buffer: buf,
      gain: engaging ? 0.46 : 0.30,
      playbackRate: engaging ? 1.02 : 0.90,
      lowpassHz: engaging ? 14500 : 11500,
    });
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
    // Stage 5 (#6): Keep casual games 100% open & unmuffled (20 kHz, 1.0 gain),
    // and gently restrain Casino tension (never crushing music below 8500 Hz or -2.2 dB)!
    let tensionMusicGain: number;
    let musicLowpassHz: number;
    if (isCasual) {
      tensionMusicGain = 1.0;
      musicLowpassHz = 20000;
    } else if (t >= 0.6) {
      const hiFrac = (t - 0.6) / 0.4;
      tensionMusicGain = 0.86 - 0.08 * hiFrac; // 0.86 -> 0.78 (-1.3..-2.1 dB gentle polish)
      musicLowpassHz = 11500 - 3000 * hiFrac;  // 11500 -> 8500 Hz warm open air!
    } else {
      const loFrac = t / 0.6;
      tensionMusicGain = 1.0 - 0.14 * loFrac;
      musicLowpassHz = 20000 - 8500 * Math.pow(loFrac, 1.25);
    }

    const tensionAmbBoost = isCasual
      ? 1.0
      : t >= 0.6
        ? 1.04 + 0.10 * ((t - 0.6) / 0.4)
        : 1.0 + 0.04 * (t / 0.6);
    const tableCamAmbMul = this.tableCamActive ? TABLE_CAM_AMBIENCE_BOOST : 1.0;
    const tableHeatAmbMul = 1.0 + this.tableHeatTier * 0.045;
    const potGravityFrac = !isCasual && this.potGravityBb >= 15 ? clampRange((this.potGravityBb - 15) / 25, 0, 1) : 0;
    const potGravityMusicMul = isCasual
      ? 1.0
      : 1.0 - 0.12 * potGravityFrac - (this.shortStackSurvivalActive ? 0.08 : 0);
    const potGravityLpCap =
      !isCasual && (potGravityFrac > 0.01 || this.shortStackSurvivalActive)
        ? Math.round(16500 - 7000 * Math.max(potGravityFrac, this.shortStackSurvivalActive ? 0.55 : 0))
        : 20000;

    const perspectiveMusicMul =
      this.cameraPerspective === 'iso_0deg'
        ? 0.96
        : this.cameraPerspective === 'split_multi'
          ? 0.94
          : 1.0;
    const perspectiveAmbMul =
      this.cameraPerspective === 'iso_0deg'
        ? 0.88
        : this.cameraPerspective === 'wide_establish'
          ? 1.08
          : 1.0;
    const perspectiveSfxMul =
      this.cameraPerspective === 'overhead_felt' ? 1.02 : 1.0;

    const clutch = this.settings.ownMusicMode ? 0 : this.clutchModeLevel01;
    const clutchMusicMul = clutch > 0.02 ? 1.0 - 0.369 * clutch : 1.0; // smooth -4.0 dB (0.631) at level01 = 1.0
    const clutchLpCap =
      clutch > 0.02 ? Math.round(20000 - (20000 - 2400) * Math.pow(clutch, 0.85)) : 20000;

    const musicTargetGain = this.settings.ownMusicMode
      ? 0
      : this.silenceDropActive
        ? 0.02
        : clampRange(tensionMusicGain * potGravityMusicMul * perspectiveMusicMul * clutchMusicMul, 0.54, 1.0);

    const ambienceTargetGain = this.settings.ownMusicMode
      ? 0
      : this.silenceDropActive
        ? 0.03
        : clampRange(
            tensionAmbBoost *
              tableCamAmbMul *
              this.atmosphereAmbienceGainMul *
              tableHeatAmbMul *
              perspectiveAmbMul,
            0.35,
            1.75,
          );

    const ambienceLowpassHz = this.tableCamActive
      ? Math.max(this.atmosphereAmbienceCutoffHz, 16000)
      : Math.min(20000, this.atmosphereAmbienceCutoffHz + this.tableHeatTier * 450);

    const sfxTargetGain = clampRange(
      (this.tableCamActive ? TABLE_CAM_SFX_GAIN : 1.0) * perspectiveSfxMul,
      0.5,
      1.18,
    );

    const lpFloor = clutch > 0.02 ? 2400 : 8500;
    return {
      musicTargetGain,
      musicLowpassHz: Math.round(clampRange(Math.min(musicLowpassHz, potGravityLpCap, clutchLpCap), lpFloor, 20000)),
      ambienceTargetGain,
      ambienceLowpassHz: Math.round(clampRange(ambienceLowpassHz, 3200, 20000)),
      sfxTargetGain,
    };
  }

  private hasNonNeutralBroadcastMix(): boolean {
    return (
      this.tensionLevel01 > 0.001 ||
      this.tableCamActive ||
      this.cameraPerspective !== 'overhead_felt' ||
      this.silenceDropActive ||
      this.tableHeatTier > 0 ||
      this.potGravityBb >= 15 ||
      this.shortStackSurvivalActive ||
      Math.abs(this.atmosphereAmbienceGainMul - 1.0) > 0.001 ||
      this.atmosphereAmbienceCutoffHz < 19999
    );
  }

  private rampParam(
    param: AudioParam | undefined,
    target: number,
    rampSec: number,
    isFrequency = false,
  ): void {
    if (!param || !this.ctx) return;
    const now = this.ctx.currentTime;
    const safeRamp = Math.max(0.015, rampSec);
    const safeTarget = isFrequency
      ? Math.min(target, Math.max(4000, Math.floor((this.ctx.sampleRate || 48000) * 0.48)))
      : target;
    const extParam = param as AudioParam & {
      cancelAndHoldAtTime?: (cancelTime: number) => AudioParam;
    };
    try {
      if (
        typeof extParam.cancelScheduledValues === 'function' &&
        typeof extParam.setValueAtTime === 'function' &&
        typeof extParam.linearRampToValueAtTime === 'function'
      ) {
        const current = Number.isFinite(extParam.value) ? extParam.value : safeTarget;
        if (typeof extParam.cancelAndHoldAtTime === 'function') {
          extParam.cancelAndHoldAtTime(now);
        } else {
          extParam.cancelScheduledValues(now);
          extParam.setValueAtTime(current, now);
        }
        if (
          isFrequency &&
          current > 0 &&
          safeTarget > 0 &&
          typeof extParam.exponentialRampToValueAtTime === 'function'
        ) {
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

    // Always apply SFX morph (works cleanly even in Own Music Mode)
    this.rampParam(this.sfxBroadcastGain?.gain, targets.sfxTargetGain, rampSec, false);

    // Strictly zero-leak: never schedule non-zero music/ambience ramps in Own Music Mode
    if (this.settings.ownMusicMode) {
      return;
    }

    // While vacuum silence-drop is active, NEVER let a slow tension/atmosphere update delay the drop!
    const bgGainRampSec = this.silenceDropActive ? Math.min(rampSec, 0.024) : rampSec;
    this.rampParam(this.musicBroadcastGain?.gain, targets.musicTargetGain, bgGainRampSec, false);
    this.rampParam(this.musicBroadcastFilter?.frequency, targets.musicLowpassHz, rampSec, true);
    this.rampParam(this.ambienceBroadcastGain?.gain, targets.ambienceTargetGain, bgGainRampSec, false);
    this.rampParam(this.ambienceBroadcastFilter?.frequency, targets.ambienceLowpassHz, rampSec, true);
    if (this.tensionBusGain) {
      const muteMul = this.masterMuted ? 0 : 1;
      const baseMusic = (this.settings.ownMusicMode || this.musicPaused ? 0 : this.settings.musicVolume) * muteMul;
      const tensionBusTarget = this.silenceDropActive ? baseMusic * 0.015 : baseMusic;
      this.rampParam(this.tensionBusGain.gain, tensionBusTarget, bgGainRampSec, false);
    }
    // Dynamic match-heat presence bloom (+1.2 dB @ 2.2 kHz on high-stakes hands when not ducking; strictly 0 in Own Music Mode!)
    if (this.musicVocalPocketEq?.gain && this.ctx.currentTime >= this.vocalPocketUntilCtxTime) {
      const heatBloomDb =
        !this.silenceDropActive && (this.tableHeatTier >= 2 || this.tensionLevel01 >= 0.65) ? 1.2 : 0;
      this.rampParam(this.musicVocalPocketEq.gain, heatBloomDb, Math.max(0.18, rampSec), false);
    }
  }

  private pickVictoryCeremonyUrl(isMatch: boolean): string {
    const s = this.activeBroadcastStyle;
    const pool = SFX_VARIANTS.win_ceremony;
    if (s === 'grand_slam_invitational') {
      return isMatch
        ? NORTH_STAR_BROADCAST_SFX_URLS.matchPointCrest
        : pool[1] ?? pool[0];
    }
    if (s === 'late_night_cinema' || s === 'high_stakes_noir') {
      return isMatch
        ? pool[0]
        : NORTH_STAR_BROADCAST_SFX_URLS.bumperNoir;
    }
    if (s === 'studio_showtime' || s === 'game_show_primetime') {
      const showtimeOrder = [
        pool[1] ?? pool[0],
        pool[2] ?? pool[0],
        pool[0],
      ];
      const pick = showtimeOrder[this.victoryCeremonyCursor % showtimeOrder.length] ?? pool[0];
      this.victoryCeremonyCursor = (this.victoryCeremonyCursor + 1) % showtimeOrder.length;
      return pick;
    }
    const pick = pool[this.victoryCeremonyCursor % pool.length] ?? pool[0];
    this.victoryCeremonyCursor = (this.victoryCeremonyCursor + 1) % pool.length;
    return pick;
  }

  private pickVariantUrl(eventId: ExtendedAudioEventId, variants: readonly string[]): string {
    if (isBrowserOffline()) {
      const precached = variants.find((u) => this.bufferCache.has(u) || OFFLINE_PRECACHED_SFX_URLS.has(u));
      if (precached) return precached;
      return this.resolveOfflineSafeUrl(variants[0]);
    }
    if (variants.length === 1) return variants[0];
    const lastIdx = this.lastVariantIndex.get(eventId) ?? -1;
    let nextIdx = Math.floor(Math.random() * variants.length);
    if (nextIdx === lastIdx) {
      nextIdx = (nextIdx + 1) % variants.length;
    }
    this.lastVariantIndex.set(eventId, nextIdx);
    return variants[nextIdx];
  }

  private async loadBuffer(rawUrl: string): Promise<AudioBuffer | null> {
    if (this.disposed || !rawUrl) return null;
    const url = this.resolveOfflineSafeUrl(rawUrl);
    const cached = this.bufferCache.get(url);
    if (cached) {
      // Touch LRU ordering so actively used buffers stay hot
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
      const safeMp3 = rawUrl.includes('/music/')
        ? './audio/music/track_01.mp3'
        : './audio/ambience/park_bench.mp3';
      const offlineBuf = await this.loadBuffer(safeMp3);
      return offlineBuf ? { buffer: offlineBuf, key: safeMp3 } : null;
    }
    const mp3Url = rawUrl.replace(/\.wav$/i, '.mp3');
    const wavUrl = rawUrl.replace(/\.mp3$/i, '.wav');
    const mp3Buf = await this.loadBuffer(mp3Url);
    if (mp3Buf) return { buffer: mp3Buf, key: mp3Url };
    if (wavUrl !== mp3Url) {
      const wavBuf = await this.loadBuffer(wavUrl);
      if (wavBuf) return { buffer: wavBuf, key: wavUrl };
    }
    return null;
  }

  private saveCurrentMusicBookmark(): void {
    if (!this.activeMusic) return;
    if (this.activeMusic.mediaEl) {
      const t = this.activeMusic.mediaEl.currentTime;
      if (Number.isFinite(t) && t >= 0) {
        this.trackOffsetsSec.set(this.activeMusic.trackIndex, t);
        return;
      }
    }
    if (!this.ctx) return;
    const elapsed = Math.max(0, this.ctx.currentTime - this.activeMusic.startedAtCtxTime);
    const dur = this.activeMusic.durationSec;
    const offset = dur > 0 ? (this.activeMusic.startOffsetSec + elapsed) % dur : 0;
    this.trackOffsetsSec.set(this.activeMusic.trackIndex, offset);
  }

  private clearMusicTimers(): void {
    if (this.musicAdvanceTimer !== null) {
      clearTimeout(this.musicAdvanceTimer);
      this.cleanupTimers.delete(this.musicAdvanceTimer);
      this.musicAdvanceTimer = null;
    }
    if (this.musicPreloadTimer !== null) {
      clearTimeout(this.musicPreloadTimer);
      this.cleanupTimers.delete(this.musicPreloadTimer);
      this.musicPreloadTimer = null;
    }
  }

  /**
   * Decodes a music station directly for the continuous WebAudio deck WITHOUT polluting `bufferCache`.
   * Enforces strict 2-buffer RAM discipline (`activeMusicBuffer` + `preloadedMusicBuffer` max),
   * releasing older decoded `AudioBuffer` references immediately after crossfade handoff!
   */
  private async fetchDecodeMusicBuffer(trackIndex: number): Promise<{ buffer: AudioBuffer; url: string } | null> {
    if (this.disposed) return null;
    const idx = normalizeTrackIndex(trackIndex);
    const track = MUSIC_TRACKS[idx];
    if (!track) return null;

    const offline = isBrowserOffline();
    const url = offline ? './audio/music/track_01.mp3' : track.url.replace(/\.wav$/i, '.mp3');

    if (this.activeMusicBuffer && this.activeMusicBuffer.trackIndex === idx && this.activeMusicBuffer.url === url) {
      return { buffer: this.activeMusicBuffer.buffer, url };
    }
    if (this.preloadedMusicBuffer && this.preloadedMusicBuffer.trackIndex === idx && this.preloadedMusicBuffer.url === url) {
      return { buffer: this.preloadedMusicBuffer.buffer, url };
    }
    if (this.musicPreloadInFlight && this.musicPreloadInFlight.trackIndex === idx) {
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
        if (this.musicPreloadInFlight?.trackIndex === idx) {
          this.musicPreloadInFlight = null;
        }
      }
    })();

    this.musicPreloadInFlight = { trackIndex: idx, promise: decodePromise };
    const decoded = await decodePromise;
    return decoded ? { buffer: decoded, url } : null;
  }

  private scheduleActiveMusicTimers(): void {
    this.clearMusicTimers();
    if (
      this.disposed ||
      this.settings.ownMusicMode ||
      this.musicPaused ||
      this.isBackgroundSuspended ||
      !this.activeMusic ||
      !this.ctx
    ) {
      return;
    }

    const node = this.activeMusic;
    const idx = node.trackIndex;
    const rawDur = node.durationSec > 0 ? node.durationSec : MUSIC_TRACKS[idx]?.durationHintSec || 39;
    const loopSpan = node.loopSpanSec && node.loopSpanSec > 0 ? node.loopSpanSec : rawDur;
    const elapsedSec = Math.max(0, this.ctx.currentTime - node.startedAtCtxTime);
    const playedSoFarSec = node.startOffsetSec + elapsedSec;
    // Start 2.4s smooth overlapping crossfade BEFORE each track's baked 2.3s tail fade-out so music
    // NEVER dips to silence or hits a restart seam in EITHER 'radio' OR 'loop_one' mode!
    const crossfadeLeadSec = loopSpan >= 10 ? 2.6 : Math.min(0.25, loopSpan * 0.25);
    const crossfadeMs = loopSpan >= 10 ? 2400 : 220;
    const remainingSec = Math.max(loopSpan >= 10 ? 2.0 : 0.2, loopSpan - playedSoFarSec - crossfadeLeadSec);

    const isRadio = this.trackAutoAdvance;
    const nextIdx = isRadio ? this.pickNextCrossGenreTrackIndex(idx) : idx;

    // Pre-decode next station ~6.5s before crossfade in 'radio' mode (0ms fetch stutter at handoff!)
    if (isRadio) {
      const preloadLeadSec = loopSpan >= 10 ? 6.5 : 0.1;
      const preloadDelayMs = Math.max(50, Math.round((remainingSec - preloadLeadSec) * 1000));
      const preloadTimer = setTimeout(() => {
        this.cleanupTimers.delete(preloadTimer);
        if (this.musicPreloadTimer === preloadTimer) this.musicPreloadTimer = null;
        if (
          this.disposed ||
          this.settings.ownMusicMode ||
          this.musicPaused ||
          !this.trackAutoAdvance ||
          this.activeMusic !== node
        ) {
          return;
        }
        void this.fetchDecodeMusicBuffer(nextIdx).then((res) => {
          if (
            res &&
            !this.disposed &&
            !this.settings.ownMusicMode &&
            !this.musicPaused &&
            this.activeMusic === node
          ) {
            this.preloadedMusicBuffer = { trackIndex: nextIdx, url: res.url, buffer: res.buffer };
          }
        });
      }, preloadDelayMs);
      this.musicPreloadTimer = preloadTimer;
      this.cleanupTimers.add(preloadTimer);
    }

    const advanceDelayMs = Math.max(120, Math.round(remainingSec * 1000));
    const advTimer = setTimeout(() => {
      this.cleanupTimers.delete(advTimer);
      if (this.musicAdvanceTimer === advTimer) this.musicAdvanceTimer = null;
      if (
        this.disposed ||
        this.settings.ownMusicMode ||
        this.musicPaused ||
        this.isBackgroundSuspended ||
        this.activeMusic !== node
      ) {
        return;
      }
      this.trackOffsetsSec.set(idx, 0);
      if (this.trackAutoAdvance) {
        const targetIdx = this.pickNextCrossGenreTrackIndex(idx);
        this.settings.currentTrackIndex = targetIdx;
        void this.startMusicTrack(targetIdx, crossfadeMs, false);
      } else {
        // Seamless self-overlap crossfade on the SAME already-decoded buffer (0 fetches, 0 silence dip!)
        void this.startMusicTrack(idx, crossfadeMs, true);
      }
    }, advanceDelayMs);
    this.musicAdvanceTimer = advTimer;
    this.cleanupTimers.add(advTimer);
  }

  private async startMusicTrack(trackIndex: number, fadeMs: number, forceRestart = false): Promise<void> {
    const idx = normalizeTrackIndex(trackIndex);
    const track = MUSIC_TRACKS[idx];
    if (!track || this.settings.ownMusicMode || this.musicPaused || this.disposed) return;

    const ctx = this.ensureContext();
    if (!ctx || !this.musicGain || ctx.state !== 'running') return;

    // Already actively playing the exact same station on our unlocked WebAudio deck -> keep streaming seamlessly!
    if (!forceRestart && this.activeMusic && this.activeMusic.trackIndex === idx && this.activeMusic.source) {
      this.scheduleActiveMusicTimers();
      this.notify();
      return;
    }

    const transitionId = ++this.musicTransitionId;
    this.clearMusicTimers();

    // Stage 5 (#4 Mobile Never-Stopping Continuous Music):
    // Play 100% through our already-unlocked WebAudio AudioBufferSourceNode continuous deck!
    // Eliminates Android/iOS Chrome HTMLAudioElement `NotAllowedError` death at 38s, delivers 0.0ms
    // sample-accurate MP3-trimmed gapless looping (2x cycles = ~78s per station) + smooth 2.0s
    // crossfade rotation forever, while holding strictly <= 2 music buffers in RAM and 0 bytes in bufferCache!
    const loaded = await this.fetchDecodeMusicBuffer(idx);
    if (
      !loaded ||
      this.disposed ||
      this.settings.ownMusicMode ||
      this.musicPaused ||
      transitionId !== this.musicTransitionId ||
      !this.ctx ||
      !this.musicGain ||
      this.ctx.state !== 'running'
    ) {
      return;
    }

    // Ensure zero music buffers sit inside SFX `bufferCache`
    this.evictBuffersMatching((k) => k.includes('/music/'));
    const { buffer, url } = loaded;
    const rawDur = buffer.duration > 0 ? buffer.duration : track.durationHintSec || 39;
    this.trackDurationsSec.set(idx, rawDur);

    if (this.activeMusic) {
      if (!forceRestart) {
        this.saveCurrentMusicBookmark();
      }
      this.fadeOutActiveMusic(this.activeMusic, fadeMs);
      this.activeMusic = null;
    }

    // Strict 2-buffer RAM discipline: promote current track, drop any unrelated preloaded buffer!
    this.activeMusicBuffer = { trackIndex: idx, url, buffer };
    if (this.preloadedMusicBuffer && this.preloadedMusicBuffer.trackIndex === idx) {
      this.preloadedMusicBuffer = null;
    }

    const useMp3LoopTrim = url.endsWith('.mp3') && rawDur > 2.0;
    const loopStart = useMp3LoopTrim ? MP3_LOOP_LEAD_TRIM_SEC : 0;
    const loopEnd = useMp3LoopTrim ? Math.max(1.0, rawDur - MP3_LOOP_TAIL_TRIM_SEC) : rawDur;
    const loopSpanSec = Math.max(0.1, loopEnd - loopStart);

    const savedOffset = forceRestart ? 0 : (this.trackOffsetsSec.get(idx) ?? 0);
    const safeOffset = rawDur > 0 ? savedOffset % rawDur : 0;
    const startOffsetClamped = useMp3LoopTrim
      ? clampRange(safeOffset < loopStart ? loopStart : safeOffset, loopStart, Math.max(loopStart, loopEnd - 0.08))
      : clampRange(safeOffset, 0, Math.max(0, rawDur - 0.05));

    const now = this.ctx.currentTime;
    const fadeSec = Math.max(0.02, fadeMs / 1000);

    const fadeGain = this.ctx.createGain();
    fadeGain.gain.value = 0;
    if (typeof fadeGain.gain.setValueAtTime === 'function') {
      fadeGain.gain.setValueAtTime(0, now);
      fadeGain.gain.linearRampToValueAtTime(1, now + fadeSec);
    } else {
      fadeGain.gain.value = 1;
    }
    fadeGain.connect(this.musicGain);

    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    if (useMp3LoopTrim) {
      source.loopStart = loopStart;
      source.loopEnd = loopEnd;
    }
    source.connect(fadeGain);
    this.trackHardwareSourceNode(source);
    source.start(now, startOffsetClamped);

    this.activeMusic = {
      trackIndex: idx,
      source,
      fadeGain,
      startedAtCtxTime: now,
      startOffsetSec: safeOffset,
      durationSec: rawDur,
      loopSpanSec,
    };

    this.scheduleActiveMusicTimers();
    this.notify();
  }

  private async startWorldAmbience(worldId: WorldId, fadeMs: number): Promise<void> {
    const url = WORLD_AMBIENCE_URLS[worldId];
    if (!url || this.settings.ownMusicMode || this.disposed) return;

    const transitionId = ++this.ambienceTransitionId;
    const loaded = await this.loadCompressedOrWavBuffer(url);
    if (
      !loaded ||
      this.disposed ||
      this.settings.ownMusicMode ||
      transitionId !== this.ambienceTransitionId
    ) {
      if (loaded && this.activeAmbience?.cacheKey !== loaded.key) {
        this.bufferCache.delete(loaded.key);
      }
      return;
    }

    // Evict all inactive world ambience AudioBuffers so Web Audio PCM stays strictly <= 14 MB!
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
    const fadeSec = Math.max(0.04, fadeMs / 1000);

    const fadeGain = ctx.createGain();
    fadeGain.gain.setValueAtTime(0, now);
    fadeGain.gain.linearRampToValueAtTime(1, now + fadeSec);
    fadeGain.connect(this.ambienceGain);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    // Trim LAME MP3 encoder delay & tail padding for truly gapless room ambience loops
    if (key.endsWith('.mp3') && buffer.duration > 2.0) {
      source.loopStart = MP3_LOOP_LEAD_TRIM_SEC;
      source.loopEnd = Math.max(1.0, buffer.duration - MP3_LOOP_TAIL_TRIM_SEC);
    }
    source.connect(fadeGain);
    this.trackHardwareSourceNode(source);
    source.start(now, key.endsWith('.mp3') && buffer.duration > 2.0 ? MP3_LOOP_LEAD_TRIM_SEC : 0);

    this.activeAmbience = {
      worldId,
      cacheKey: key,
      source,
      fadeGain,
    };
    this.notify();
  }

  private teardownMediaElement(mediaEl?: HTMLAudioElement): void {
    if (!mediaEl) return;
    try {
      mediaEl.onerror = null;
      mediaEl.pause();
      if (typeof mediaEl.removeAttribute === 'function') {
        mediaEl.removeAttribute('src');
      } else {
        mediaEl.src = '';
      }
      if (typeof mediaEl.load === 'function') {
        mediaEl.load();
      }
    } catch {
      // Ignore media teardown errors in headless mocks
    }
  }

  private fadeOutActiveMusic(node: ActiveMusicNode, fadeMs: number): void {
    if (node.source) {
      this.fadeOutAndStop(node.source, node.fadeGain, fadeMs, 'music');
      return;
    }
    const ctx = this.ctx;
    if (ctx) {
      const now = ctx.currentTime;
      const fadeSec = Math.max(0.02, fadeMs / 1000);
      try {
        const held = clampRange(node.fadeGain.gain.value, 0, 1);
        node.fadeGain.gain.cancelScheduledValues(now);
        node.fadeGain.gain.setValueAtTime(held, now);
        node.fadeGain.gain.linearRampToValueAtTime(0, now + fadeSec);
      } catch {
        // Ignore
      }
    }
    const timer = setTimeout(() => {
      this.cleanupTimers.delete(timer);
      try {
        this.teardownMediaElement(node.mediaEl);
        node.mediaNode?.disconnect();
        node.fadeGain.disconnect();
      } catch {
        // Ignore
      }
    }, fadeMs + 30);
    this.cleanupTimers.add(timer);
  }

  private flushFadingSlots(slots?: readonly string[]): void {
    const keys = slots ? Array.from(slots) : Array.from(this.activeFadingSlots.keys());
    for (const key of keys) {
      const entry = this.activeFadingSlots.get(key);
      if (!entry) continue;
      this.activeFadingSlots.delete(key);
      clearTimeout(entry.timer);
      this.cleanupTimers.delete(entry.timer);
      try {
        entry.source.stop();
        entry.source.disconnect();
        entry.source.buffer = null;
        entry.fadeGain.disconnect();
      } catch {
        // Ignore already stopped
      }
    }
  }

  private fadeOutAndStop(
    source: AudioBufferSourceNode,
    fadeGain: GainNode,
    fadeMs: number,
    slot?: 'music' | 'ambience' | 'tension' | 'staredown',
  ): void {
    if (slot) {
      // Never stack multiple fading AudioBufferSourceNodes in the same continuous slot during rapid switches!
      this.flushFadingSlots([slot]);
    }
    const ctx = this.ctx;
    if (!ctx) {
      try {
        source.stop();
        source.disconnect();
        fadeGain.disconnect();
      } catch {
        // Ignore already stopped
      }
      return;
    }

    const now = ctx.currentTime;
    const fadeSec = Math.max(0.02, fadeMs / 1000);
    try {
      const held = clampRange(fadeGain.gain.value, 0, 1);
      fadeGain.gain.cancelScheduledValues(now);
      fadeGain.gain.setValueAtTime(held, now);
      fadeGain.gain.linearRampToValueAtTime(0, now + fadeSec);
    } catch {
      // Ignore scheduling errors
    }

    const timer = setTimeout(() => {
      this.cleanupTimers.delete(timer);
      if (slot && this.activeFadingSlots.get(slot)?.timer === timer) {
        this.activeFadingSlots.delete(slot);
      }
      try {
        source.stop();
        source.disconnect();
        source.buffer = null;
        fadeGain.disconnect();
      } catch {
        // Ignore already stopped
      }
    }, fadeMs + 30);
    this.cleanupTimers.add(timer);
    if (slot) {
      this.activeFadingSlots.set(slot, { source, fadeGain, timer });
    }
  }

  private stopActiveAnimalVoices(): void {
    if (this.activeAnimalVoices.size === 0) return;
    const entries = Array.from(this.activeAnimalVoices.values());
    this.activeAnimalVoices.clear();
    for (const v of entries) {
      try {
        v.source.stop();
      } catch {
        // Ignore
      }
      try {
        v.source.disconnect();
        v.gainNode.disconnect();
      } catch {
        // Ignore
      }
    }
  }

  private clearCamaraderieTimers(): void {
    for (const timer of this.activeCamaraderieTimers) {
      clearTimeout(timer);
      this.cleanupTimers.delete(timer);
    }
    this.activeCamaraderieTimers.clear();
  }

  private stopActiveMascotChimes(): void {
    if (this.activeMascotChimeVoices.size === 0) return;
    const voices = Array.from(this.activeMascotChimeVoices);
    this.activeMascotChimeVoices.clear();
    for (const voice of voices) {
      for (const sfx of Array.from(this.activeSfxVoices)) {
        if (sfx.source === voice.source) {
          this.activeSfxVoices.delete(sfx);
        }
      }
      try {
        voice.source.stop();
      } catch {
        // Ignore already-stopped source
      }
      try {
        voice.source.disconnect();
      } catch {
        // Ignore already-disconnected source
      }
      try {
        voice.voiceGain?.disconnect();
      } catch {
        // Ignore already-disconnected gain
      }
    }
  }

  private stopMusicImmediate(): void {
    this.clearMusicTimers();
    this.activeMusicBuffer = null;
    this.preloadedMusicBuffer = null;
    this.musicPreloadInFlight = null;
    if (!this.activeMusic) return;
    const { source, mediaEl, mediaNode, fadeGain } = this.activeMusic;
    this.activeMusic = null;
    try {
      source?.stop();
      source?.disconnect();
      this.teardownMediaElement(mediaEl);
      mediaNode?.disconnect();
      fadeGain.disconnect();
    } catch {
      // Ignore already stopped
    }
  }

  private stopAmbienceImmediate(): void {
    if (!this.activeAmbience) return;
    const { source, fadeGain } = this.activeAmbience;
    this.activeAmbience = null;
    try {
      source.stop();
      source.disconnect();
      fadeGain.disconnect();
    } catch {
      // Ignore already stopped
    }
  }

  private stopTensionPulseImmediate(): void {
    if (!this.activeTensionPulse) return;
    const { source, gainNode } = this.activeTensionPulse;
    this.activeTensionPulse = null;
    try {
      source.stop();
      source.disconnect();
      gainNode.disconnect();
    } catch {
      // Ignore already stopped
    }
  }

  private syncTensionPulseLayer(rampSec: number): void {
    const clutchActive = this.clutchModeLevel01 >= 0.25;
    if (
      this.disposed ||
      (this.isCasualParlorGame() && !clutchActive) ||
      this.settings.ownMusicMode ||
      this.musicPaused ||
      this.masterMuted ||
      this.settings.musicVolume <= 0.001 ||
      !this.unlocked
    ) {
      this.stopTensionPulseImmediate();
      return;
    }
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || !this.tensionBusGain) return;

    const t = this.isCasualParlorGame() ? 0 : this.tensionLevel01;
    // Stage 5 (#6 + Pillar 1 Clutch Mode): Casual turns NEVER play tension_pulse;
    // activates cleanly on Casino high tension (>= 0.55) OR Superstar Clutch Mode (>= 0.25), capped <= 0.24!
    if ((t < 0.55 && !clutchActive) || this.stareDownActive) {
      if (this.activeTensionPulse) {
        const active = this.activeTensionPulse;
        this.activeTensionPulse = null;
        this.fadeOutAndStop(active.source, active.gainNode, Math.max(120, Math.round(rampSec * 1000)), 'tension');
      }
      return;
    }

    const tensionGain = t >= 0.55 ? clampRange(((t - 0.55) / 0.45) * 0.22, 0.04, 0.22) : 0;
    const clutchGain = clutchActive ? clampRange(((this.clutchModeLevel01 - 0.25) / 0.75) * 0.24, 0.08, 0.24) : 0;
    const targetGain = Math.max(tensionGain, clutchGain);
    if (this.activeTensionPulse) {
      this.rampParam(this.activeTensionPulse.gainNode.gain, targetGain, rampSec, false);
      return;
    }

    if (this.tensionPulseLoading) return;
    this.tensionPulseLoading = true;
    void this.loadBuffer(DYNAMIC_AMBIENCE_URLS.tension_pulse)
      .then((buf) => {
        this.tensionPulseLoading = false;
        const stillClutch = this.clutchModeLevel01 >= 0.25;
        if (
          !buf ||
          this.disposed ||
          (this.isCasualParlorGame() && !stillClutch) ||
          this.settings.ownMusicMode ||
          this.musicPaused ||
          this.masterMuted ||
          this.settings.musicVolume <= 0.001 ||
          (this.tensionLevel01 < 0.55 && !stillClutch) ||
          this.stareDownActive ||
          this.activeTensionPulse ||
          !this.ctx ||
          !this.tensionBusGain ||
          this.ctx.state !== 'running'
        ) {
          return;
        }
        const now = this.ctx.currentTime;
        const gainNode = this.ctx.createGain();
        gainNode.gain.value = 0;
        if (typeof gainNode.gain.setValueAtTime === 'function') {
          gainNode.gain.setValueAtTime(0, now);
          gainNode.gain.linearRampToValueAtTime(targetGain, now + Math.max(0.18, rampSec));
        } else {
          gainNode.gain.value = targetGain;
        }
        gainNode.connect(this.tensionBusGain);

        if (this.liveHardwareSourceNodes.size >= 8) return;
        const source = this.ctx.createBufferSource();
        source.buffer = buf;
        source.loop = true;
        if (buf.duration > 2.0) {
          source.loopStart = MP3_LOOP_LEAD_TRIM_SEC;
          source.loopEnd = Math.max(1.0, buf.duration - MP3_LOOP_TAIL_TRIM_SEC);
        }
        source.connect(gainNode);
        this.trackHardwareSourceNode(source);
        source.start(now, buf.duration > 2.0 ? MP3_LOOP_LEAD_TRIM_SEC : 0);
        this.activeTensionPulse = {
          source,
          gainNode,
          cacheKey: DYNAMIC_AMBIENCE_URLS.tension_pulse,
        };
      })
      .catch(() => {
        this.tensionPulseLoading = false;
      });
  }

  private buildRoomTailImpulse(ctx: AudioContext, decaySec: number): AudioBuffer {
    const sr = ctx.sampleRate || 44100;
    const len = Math.max(64, Math.round(clampRange(decaySec, 0.06, 0.55) * sr));
    const buf = ctx.createBuffer(2, len, sr);
    // Warm early tabletop/room reflections (ms) + gently damped diffuse body (zero harsh white-noise hiss!)
    const earlyTapsMs = [4.5, 9.2, 15.8, 24.0, 35.5, 48.0];
    for (let ch = 0; ch < 2; ch += 1) {
      const data = buf.getChannelData(ch);
      for (let tIdx = 0; tIdx < earlyTapsMs.length; tIdx += 1) {
        const tapSample = Math.round(((earlyTapsMs[tIdx] + ch * 1.35) / 1000) * sr);
        if (tapSample >= 0 && tapSample < len) {
          const sign = (tIdx + ch) % 2 === 0 ? 1 : -1;
          data[tapSample] += sign * 0.42 * Math.pow(0.76, tIdx);
        }
      }
      let seed = 1337 + ch * 7919;
      let lpState = 0;
      const alpha = 0.22; // 1-pole acoustic air absorption damper
      const tailStart = Math.round(0.012 * sr);
      for (let i = tailStart; i < len; i += 1) {
        seed = (seed * 16807) % 2147483647;
        const rnd = (seed / 2147483647) * 2 - 1;
        lpState += alpha * (rnd - lpState);
        const frac = (i - tailStart) / Math.max(1, len - tailStart);
        const env = Math.pow(1 - frac, 3.2);
        data[i] += lpState * env * 0.24;
      }
    }
    return buf;
  }

  private refreshVenueRoomTail(): void {
    if (!this.ctx || !this.roomConvolver || !this.roomSendGain) return;
    const profile = VENUE_ROOM_TAIL_PROFILE[this.worldId] ?? VENUE_ROOM_TAIL_PROFILE.park_bench;
    // Stage 4 4-Network Live-TV Acoustic Room-Tail Personality:
    // - Noir / Late-Night Cinema: warmer velvet room dampening & shorter intimate tail
    // - Grand Slam / Championship Split: crisp open tournament acoustics & airy clarity
    // - Studio Showtime / Game Show: lively soundstage brightness
    // - Championship WSOP / Sports Live: tight punchy felt-table close-mic focus
    const st = this.activeBroadcastStyle;
    const isNoir = st === 'high_stakes_noir' || st === 'late_night_cinema';
    const isGrandSlam = st === 'grand_slam_invitational' || st === 'championship_split_duel' || st === 'tabletop_overhead_tactical';
    const isShowtime = st === 'studio_showtime' || st === 'game_show_primetime';
    const decayMul = isNoir ? 0.85 : isGrandSlam ? 1.15 : isShowtime ? 1.06 : 0.94;
    const wetMul = isNoir ? 0.90 : isGrandSlam ? 1.12 : isShowtime ? 1.08 : 1.0;
    const brightMul = isNoir ? 0.72 : isGrandSlam ? 1.18 : isShowtime ? 1.14 : 1.0;

    try {
      this.roomConvolver.buffer = this.buildRoomTailImpulse(
        this.ctx,
        clampRange(profile.decaySec * decayMul, 0.14, 0.65),
      );
      this.rampParam(this.roomSendGain.gain, clampRange(profile.wetGain * wetMul, 0.04, 0.32), 0.25, false);
      if (this.roomTailFilter) {
        this.rampParam(
          this.roomTailFilter.frequency,
          clampRange(profile.brightnessHz * brightMul, 1800, 9500),
          0.25,
          true,
        );
      }
    } catch {
      // Ignore room tail update error in restricted environments
    }
  }

  private readonly handleAudioContextStateChange = (): void => {
    if (this.disposed || !this.ctx) return;
    const stateStr = this.ctx.state as string;
    if (stateStr === 'interrupted' || stateStr === 'suspended') {
      this.unlocked = false;
      this.bindUnlockListeners();
    } else if (stateStr === 'running') {
      this.unlocked = true;
    }
  };

  private readonly suspendForBackground = (): void => {
    if (this.disposed) return;
    if (!this.isBackgroundSuspended) {
      this.wasPlayingMusicBeforeHidden = Boolean(
        this.activeMusic && !this.settings.ownMusicMode && !this.musicPaused && !this.masterMuted,
      );
      this.isBackgroundSuspended = true;
    }
    this.saveCurrentMusicBookmark();
    this.clearMusicTimers();
    if (this.activeMusic?.mediaEl && !this.activeMusic.mediaEl.paused) {
      try {
        this.activeMusic.mediaEl.pause();
      } catch {
        // Ignore
      }
    }
    // Immediately suspend AudioContext so WebAudio music, ambience, tension pulses & heartbeats NEVER play on lock screen!
    if (this.ctx && typeof this.ctx.suspend === 'function' && (this.ctx.state as string) === 'running') {
      void this.ctx.suspend().catch(() => undefined);
    }
  };

  private readonly resumeFromForeground = (): void => {
    if (this.disposed) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    if (this.foregroundResumeInFlight) return;
    this.isBackgroundSuspended = false;

    const resumeMediaOnce = () => {
      if (this.disposed || (typeof document !== 'undefined' && document.hidden)) return;
      if (
        this.wasPlayingMusicBeforeHidden &&
        !this.settings.ownMusicMode &&
        !this.musicPaused &&
        !this.masterMuted
      ) {
        if (this.activeMusic?.mediaEl && this.activeMusic.mediaEl.paused) {
          void this.activeMusic.mediaEl.play().catch(() => undefined);
        } else if (this.activeMusic?.source) {
          this.scheduleActiveMusicTimers();
        } else if (this.unlocked) {
          void this.startMusicTrack(this.settings.currentTrackIndex, 240);
        }
      }
      if (this.unlocked && !this.settings.ownMusicMode && !this.activeAmbience) {
        void this.startWorldAmbience(this.worldId, 320);
      }
    };

    if (this.ctx) {
      const st = this.ctx.state as string;
      if (st === 'suspended' || st === 'interrupted') {
        this.foregroundResumeInFlight = true;
        void this.ctx
          .resume()
          .then(() => {
            this.unlocked = this.ctx?.state === 'running';
            if (this.unlocked) {
              this.syncBusGains(true);
              resumeMediaOnce();
            }
          })
          .catch(() => undefined)
          .finally(() => {
            this.foregroundResumeInFlight = false;
          });
        return;
      }
    }
    resumeMediaOnce();
  };

  private readonly handleVisibilityChange = (): void => {
    if (this.disposed || typeof document === 'undefined') return;
    if (document.hidden) {
      this.suspendForBackground();
    } else {
      this.resumeFromForeground();
    }
  };

  private readonly handlePageHide = (): void => {
    this.suspendForBackground();
  };

  private readonly handlePageShow = (): void => {
    this.resumeFromForeground();
  };

  private readonly handleWindowBlur = (): void => {
    this.suspendForBackground();
  };

  private readonly handleWindowFocus = (): void => {
    this.resumeFromForeground();
  };

  private bindLifecycleListeners(): void {
    if (this.lifecycleListenersBound) return;
    this.lifecycleListenersBound = true;
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
    }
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
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('pagehide', this.handlePageHide);
      window.removeEventListener('pageshow', this.handlePageShow);
      window.removeEventListener('blur', this.handleWindowBlur);
      window.removeEventListener('focus', this.handleWindowFocus);
    }
  }

  private readonly handleFirstGesture = (): void => {
    void this.unlock();
  };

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
      try {
        listener(snapshot);
      } catch {
        // Isolate subscriber errors
      }
    }
  }
}

export function createAudioEngine(initialSettings?: Partial<AudioSettings>): AudioEngine {
  return new AudioEngine(initialSettings);
}
