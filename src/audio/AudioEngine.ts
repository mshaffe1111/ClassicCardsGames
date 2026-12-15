import { getWorldDef } from '../core/catalog';
import type { AudioEventId, AudioSettings, SurfaceAudioTag, WorldId } from '../core/types';
import {
  MUSIC_TRACKS,
  SFX_VARIANTS,
  SURFACE_FOLEY_URLS,
  WORLD_AMBIENCE_URLS,
  resolveSurfaceAudioTag,
  type MusicTrackDef,
  type SurfaceFoleyMaterial,
} from './manifest';

export type SeatedCardActionKind = 'deal' | 'slide' | 'slap' | 'meld' | 'sweep';
export type SeatCompass = 'south' | 'west' | 'north' | 'east';
export type ShowdownStingerMoment =
  | 'war_tie'
  | 'gin'
  | 'undercut'
  | 'shoot_moon'
  | 'queen_spades'
  | 'hook_win'
  | 'hand_win';

export const SEAT_COMPASS_PAN: Readonly<Record<SeatCompass, number>> = {
  south: 0,
  west: -0.32,
  north: 0,
  east: 0.32,
};

export function getSeatCompassPan(seatCompass?: SeatCompass): number {
  if (!seatCompass) return 0;
  return SEAT_COMPASS_PAN[seatCompass] ?? 0;
}

export interface PlaySfxOptions {
  gain?: number;
  pitchJitter?: number;
}

export interface AudioEngineSnapshot {
  settings: AudioSettings;
  worldId: WorldId;
  unlocked: boolean;
  supported: boolean;
  currentTrack: MusicTrackDef;
  isMusicPlaying: boolean;
  isAmbiencePlaying: boolean;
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
  maxDurationSec?: number;
  trackCascade?: boolean;
}

const MASCOT_MOTIF_COOLDOWN_MS = 4500;
const INVALID_TAP_COOLDOWN_MS = 70;
const SHOWDOWN_STINGER_DEDUPE_MS = 80;
const MAX_DEAL_CASCADE_TICKS = 16;
/** Strict LRU ceiling (13.5 MB) keeping decoded Float32 PCM safely under the 14.0 MB budget. */
const MAX_BUFFER_CACHE_PCM_BYTES = Math.floor(13.5 * 1024 * 1024);

const SURFACE_ACOUSTIC_TRIM: Readonly<
  Record<SurfaceAudioTag, { readonly lowpassHz: number; readonly rateBias: number }>
> = {
  wood_plank: { lowpassHz: 7800, rateBias: 1.0 },
  linen_tablecloth: { lowpassHz: 6200, rateBias: 0.985 },
  polished_slate: { lowpassHz: 8600, rateBias: 1.025 },
  leather_inlay: { lowpassHz: 5600, rateBias: 0.975 },
  wool_felt: { lowpassHz: 4800, rateBias: 0.965 },
};

const DEFAULT_SETTINGS: AudioSettings = {
  musicVolume: 0.55,
  ambienceVolume: 0.45,
  sfxVolume: 0.85,
  ownMusicMode: false,
  currentTrackIndex: 0,
  partnerChimes: true,
};

const ORGANIC_PITCH_EVENTS = new Set<AudioEventId>([
  'card_slide',
  'card_snap',
  'card_riffle',
  'felt_tap',
  'chip_clink',
  'pond_splash',
]);

const OFFLINE_PRECACHED_SFX_URLS = new Set<string>([
  './audio/sfx/ui_click.wav',
  './audio/sfx/leather_box_open.wav',
  './audio/sfx/brass_coin.wav',
  './audio/sfx/scorepad_pencil.wav',
  './audio/sfx/loupe_chime.wav',
  './audio/sfx/cedar_card_slap_01.wav',
  './audio/sfx/cedar_card_slide_01.wav',
  './audio/sfx/cedar_book_thump.wav',
  './audio/sfx/card_snap_01.wav',
  './audio/sfx/card_slide_01.wav',
  './audio/sfx/mascot_barnaby.wav',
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
  private sfxGain: GainNode | null = null;

  private readonly bufferCache = new Map<string, AudioBuffer>();
  private readonly pendingLoads = new Map<string, Promise<AudioBuffer | null>>();
  private readonly trackOffsetsSec = new Map<number, number>();
  private readonly trackDurationsSec = new Map<number, number>();
  private readonly lastVariantIndex = new Map<AudioEventId, number>();
  private readonly lastSurfaceVariantIndex = new Map<string, number>();
  private readonly lastStingerAtMs = new Map<ShowdownStingerMoment, number>();
  private readonly activeDealCascadeVoices = new Set<ActiveCascadeVoice>();
  private readonly activeMascotChimeVoices = new Set<{
    source: AudioBufferSourceNode;
    voiceGain?: GainNode;
  }>();
  private readonly listeners = new Set<(snapshot: AudioEngineSnapshot) => void>();
  private readonly cleanupTimers = new Set<ReturnType<typeof setTimeout>>();

  private activeMusic: ActiveMusicNode | null = null;
  private activeAmbience: ActiveAmbienceNode | null = null;
  private musicTransitionId = 0;
  private ambienceTransitionId = 0;
  private dealCascadeId = 0;
  private lastMascotMotifAtMs = -Infinity;
  private lastInvalidTapAtMs = -Infinity;
  private unlocked = false;
  private disposed = false;
  private gestureListenersBound = false;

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
    this.bindUnlockListeners();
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
      if (predicate(key)) {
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
      isMusicPlaying: this.activeMusic !== null && !this.settings.ownMusicMode,
      isAmbiencePlaying: this.activeAmbience !== null && !this.settings.ownMusicMode,
    };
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
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      this.unlocked = ctx.state === 'running';
    } catch {
      this.unlocked = false;
    }

    if (this.unlocked) {
      this.unbindUnlockListeners();
      this.syncBusGains(true);
      if (!this.settings.ownMusicMode) {
        if (!this.activeMusic) {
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
      this.settings.currentTrackIndex = normalizeTrackIndex(partial.currentTrackIndex);
    }
    if (partial.partnerChimes !== undefined) {
      this.settings.partnerChimes = Boolean(partial.partnerChimes);
      if (!this.settings.partnerChimes) {
        this.stopActiveMascotChimes();
      }
    }
    if (partial.ownMusicMode !== undefined && partial.ownMusicMode !== prevOwnMusic) {
      this.setOwnMusicMode(partial.ownMusicMode);
    } else {
      this.syncBusGains(false);
    }

    if (this.settings.currentTrackIndex !== prevTrack && !this.settings.ownMusicMode) {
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
      this.syncBusGains(true);
      this.stopMusicImmediate();
      this.stopAmbienceImmediate();
      this.evictBuffersMatching((k) => k.includes('/music/') || k.includes('/ambience/'));
    } else {
      this.syncBusGains(true);
      if (this.unlocked) {
        void this.startMusicTrack(this.settings.currentTrackIndex, 240);
        void this.startWorldAmbience(this.worldId, 500);
      }
    }

    this.notify();
  }

  public async setWorld(worldId: WorldId): Promise<void> {
    if (this.disposed) return;
    const changed = this.worldId !== worldId;
    this.worldId = worldId;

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

  public selectTrack(index: number): MusicTrackDef {
    const nextIndex = normalizeTrackIndex(index);
    if (nextIndex !== this.settings.currentTrackIndex) {
      this.saveCurrentMusicBookmark();
      this.settings.currentTrackIndex = nextIndex;
    }

    if (!this.settings.ownMusicMode && this.unlocked) {
      void this.startMusicTrack(nextIndex, 220);
    }

    this.notify();
    return this.getCurrentTrack();
  }

  public async play(eventId: AudioEventId, options?: PlaySfxOptions): Promise<void> {
    if (this.disposed) return;
    if (this.settings.sfxVolume <= 0.001) return;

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

    const variants = SFX_VARIANTS[eventId];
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

    const source = ctx.createBufferSource();
    source.buffer = buffer;

    const defaultJitter = ORGANIC_PITCH_EVENTS.has(eventId) ? 0.025 : 0;
    const jitter = options?.pitchJitter ?? defaultJitter;
    if (jitter > 0) {
      source.playbackRate.value = 1 + (Math.random() * 2 - 1) * jitter;
    }

    const playGainVal = clamp01(options?.gain ?? 1.0);
    let voiceGain: GainNode | undefined;
    if (playGainVal < 0.999) {
      voiceGain = ctx.createGain();
      voiceGain.gain.setValueAtTime(playGainVal, ctx.currentTime);
      source.connect(voiceGain);
      voiceGain.connect(this.sfxGain);
    } else {
      source.connect(this.sfxGain);
    }

    const mascotVoiceHandle = isMascotMotif ? { source, voiceGain } : null;
    if (mascotVoiceHandle) {
      this.activeMascotChimeVoices.add(mascotVoiceHandle);
    }

    source.onended = () => {
      if (mascotVoiceHandle) {
        this.activeMascotChimeVoices.delete(mascotVoiceHandle);
      }
      try {
        source.disconnect();
      } catch {
        // Ignore already-disconnected source
      }
      try {
        voiceGain?.disconnect();
      } catch {
        // Ignore already-disconnected gain
      }
    };
    source.start(0);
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
        gain: 0.92,
        playbackRate: trim.rateBias * (1 + (Math.random() * 2 - 1) * 0.032),
        lowpassHz: trim.lowpassHz,
      });
    }

    if (paperBuf && paperUrl !== surfaceUrl) {
      // Micro-stagger (+7ms) separates card paper crispness from table body resonance
      this.scheduleLayeredBuffer(ctx, now, {
        buffer: paperBuf,
        delaySec: 0.007,
        gain: action === 'slap' ? 0.36 : 0.32,
        playbackRate: 1 + (Math.random() * 2 - 1) * 0.038,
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
    seatCompass?: SeatCompass,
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
            lowpassHz: 6800,
          });
        }
        if (slideBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: slideBuf,
            delaySec: 0.018,
            gain: 0.68,
            playbackRate: trim.rateBias * (1.03 + jitter()),
            pan: seatPan,
            alwaysCreatePanner: true,
            lowpassHz: trim.lowpassHz,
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
            gain: 0.84,
            playbackRate: trim.rateBias * (1.0 + jitter()),
            pan: seatPan,
            alwaysCreatePanner: true,
            lowpassHz: trim.lowpassHz,
          });
        }
        if (paperBuf) {
          const sameAsset = paperUrl === surfaceUrl;
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: paperBuf,
            delaySec: sameAsset ? 0.014 : 0.008,
            gain: sameAsset ? 0.24 : 0.32,
            playbackRate: (sameAsset ? 1.07 : 1.02) + jitter(),
            pan: seatPan,
            alwaysCreatePanner: true,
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
            gain: 0.90,
            playbackRate: trim.rateBias * (1.0 + jitter()),
            pan: seatPan,
            alwaysCreatePanner: true,
            lowpassHz: trim.lowpassHz,
          });
        }
        if (paperBuf && paperUrl !== surfaceUrl) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: paperBuf,
            delaySec: 0.007,
            gain: 0.36,
            playbackRate: 1.01 + jitter(),
            pan: seatPan,
            alwaysCreatePanner: true,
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
            gain: 0.70,
            playbackRate: trim.rateBias * (0.98 + jitter()),
            pan: seatPan,
            alwaysCreatePanner: true,
            lowpassHz: trim.lowpassHz,
          });
        }
        if (thumpBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: thumpBuf,
            delaySec: 0.046,
            gain: 0.56,
            playbackRate: trim.rateBias * (1.03 + jitter() * 0.5),
            pan: seatPan,
            alwaysCreatePanner: true,
            lowpassHz: Math.min(4600, trim.lowpassHz),
          });
        }
        if (snapBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: snapBuf,
            delaySec: 0.090,
            gain: 0.34,
            playbackRate: 1.06 + jitter(),
            pan: seatPan,
            alwaysCreatePanner: true,
          });
        }
        return;
      }

      case 'sweep': {
        const slideUrl = this.pickSurfaceVariantUrl(`${surface}:sweep_slide`, bank.slide);
        const paperSlideUrl = this.pickVariantUrl('card_slide', SFX_VARIANTS.card_slide);
        const settleTapUrl = this.pickVariantUrl('felt_tap', SFX_VARIANTS.felt_tap);
        const [slideBuf, paperSlideBuf, settleTapBuf] = await Promise.all([
          this.loadBuffer(slideUrl),
          this.loadBuffer(paperSlideUrl),
          this.loadBuffer(settleTapUrl),
        ]);
        if (this.disposed || !this.sfxGain) return;
        const now = ctx.currentTime;
        if (slideBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: slideBuf,
            gain: 0.72,
            playbackRate: trim.rateBias * (0.95 + jitter()),
            pan: seatPan,
            alwaysCreatePanner: true,
            lowpassHz: trim.lowpassHz,
          });
        }
        if (paperSlideBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: paperSlideBuf,
            delaySec: 0.056,
            gain: 0.50,
            playbackRate: 1.05 + jitter(),
            pan: seatPan,
            alwaysCreatePanner: true,
            lowpassHz: 6000,
          });
        }
        if (settleTapBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: settleTapBuf,
            delaySec: 0.122,
            gain: 0.40,
            playbackRate: 0.93 + jitter() * 0.5,
            pan: seatPan,
            alwaysCreatePanner: true,
            lowpassHz: 3600,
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
    const snapUrl = this.pickVariantUrl('card_snap', SFX_VARIANTS.card_snap);
    const slideUrls = Array.from(new Set([...bank.slide, ...SFX_VARIANTS.card_slide]));
    const settleSlapUrl = this.pickSurfaceVariantUrl(`${surface}:cascade_settle`, bank.slap);

    const [riffleBuf, snapBuf, settleBuf, ...loadedSlides] = await Promise.all([
      requestedCount >= 5 ? this.loadBuffer(riffleUrl) : Promise.resolve(null),
      this.loadBuffer(snapUrl),
      this.loadBuffer(settleSlapUrl),
      ...slideUrls.map((u) => this.loadBuffer(u)),
    ]);

    if (this.disposed || !this.sfxGain || cascadeToken !== this.dealCascadeId) return;

    const slidePool = loadedSlides.filter((b): b is AudioBuffer => b !== null);
    const now = ctx.currentTime;
    const leadInSec = riffleBuf ? 0.085 : 0;

    if (riffleBuf) {
      this.scheduleLayeredBuffer(ctx, now, {
        buffer: riffleBuf,
        gain: 0.34,
        playbackRate: 1.06,
        lowpassHz: 5400,
        maxDurationSec: 0.34,
        trackCascade: true,
      });
    }

    const compassCycle: readonly SeatCompass[] = ['south', 'west', 'north', 'east'];
    for (let i = 0; i < ticks; i += 1) {
      const delaySec = leadInSec + i * stepSec;
      const frac = ticks > 1 ? i / (ticks - 1) : 1;
      const isLast = i === ticks - 1;
      const seatPan = getSeatCompassPan(compassCycle[i % compassCycle.length]) * 0.82;
      // Gentle MobilityWare-inspired upward harmonic pitch contour without shrillness
      const harmonicLift = 0.96 + 0.011 * Math.min(i, 10) + (Math.random() * 2 - 1) * 0.01;
      const slideBuf = slidePool.length > 0 ? slidePool[i % slidePool.length] : snapBuf;

      if (slideBuf) {
        this.scheduleLayeredBuffer(ctx, now, {
          buffer: slideBuf,
          delaySec,
          gain: isLast ? 0.56 : 0.48 - 0.10 * frac,
          playbackRate: trim.rateBias * harmonicLift,
          pan: seatPan,
          lowpassHz: trim.lowpassHz,
          maxDurationSec: 0.19,
          trackCascade: true,
        });
      }

      if (snapBuf && (i === 0 || isLast || i % 2 === 0)) {
        this.scheduleLayeredBuffer(ctx, now, {
          buffer: snapBuf,
          delaySec: delaySec + 0.005,
          gain: isLast ? 0.30 : 0.19,
          playbackRate: 1.04 + 0.008 * Math.min(i, 10),
          pan: seatPan,
          lowpassHz: 6200,
          maxDurationSec: 0.12,
          trackCascade: true,
        });
      }

      if (isLast && settleBuf) {
        this.scheduleLayeredBuffer(ctx, now, {
          buffer: settleBuf,
          delaySec: delaySec + 0.022,
          gain: 0.44,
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
        const [slapL, slapR, coinBuf, pizzicatoBuf] = await Promise.all([
          this.loadBuffer(SURFACE_FOLEY_URLS.wood_plank.slap[0]),
          this.loadBuffer(SURFACE_FOLEY_URLS.leather_inlay.slap[0]),
          this.loadBuffer(SFX_VARIANTS.brass_coin[0]),
          this.loadBuffer(SFX_VARIANTS.mascot_bramwell[0]),
        ]);
        if (this.disposed || !this.sfxGain) return;
        const now = ctx.currentTime;
        this.duckMusicPocket(0.70, 0.72, 0.36);
        if (slapL) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: slapL,
            gain: 0.62,
            playbackRate: 0.96,
            pan: -0.28,
          });
        }
        if (slapR) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: slapR,
            delaySec: 0.026,
            gain: 0.60,
            playbackRate: 1.02,
            pan: 0.28,
          });
        }
        if (coinBuf) {
          // Tuned to 434.2 Hz (exact 3:2 fifth above pizzicato 289.5 Hz root -> 3:4:6 open quartal/quintal chord)
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: coinBuf,
            delaySec: 0.058,
            gain: 0.46,
            playbackRate: 0.8287,
            lowpassHz: 4200,
          });
        }
        if (pizzicatoBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: pizzicatoBuf,
            delaySec: 0.112,
            gain: 0.68,
            playbackRate: 0.8909, // 217.4 Hz + 289.5 Hz low cello/viola pizzicato fourth
            lowpassHz: 3200,
          });
        }
        return;
      }

      case 'gin': {
        const [thumpBuf, chipBuf, harpBuf, loupeBuf] = await Promise.all([
          this.loadBuffer(SFX_VARIANTS.book_thump[0]),
          this.loadBuffer(this.pickVariantUrl('chip_clink', SFX_VARIANTS.chip_clink)),
          this.loadBuffer(SFX_VARIANTS.mascot_vesper[0]),
          this.loadBuffer(SFX_VARIANTS.loupe_chime[0]),
        ]);
        if (this.disposed || !this.sfxGain) return;
        const now = ctx.currentTime;
        this.duckMusicPocket(0.64, 0.88, 0.40);
        if (thumpBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: thumpBuf,
            gain: 0.60,
            playbackRate: 1.04,
            pan: -0.10,
            lowpassHz: 4200,
          });
        }
        if (chipBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: chipBuf,
            delaySec: 0.022,
            gain: 0.44,
            playbackRate: 1.08, // crisp antique meld clasp snick
            pan: 0.16,
            lowpassHz: 5000,
          });
        }
        if (harpBuf) {
          // 283 Hz + 377 Hz (F#4) matching loupe_chime's exact 377 Hz -> 562 Hz (C#5) fifth
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: harpBuf,
            delaySec: 0.072,
            gain: 0.66,
            playbackRate: 0.997,
            pan: -0.10,
            lowpassHz: 4600,
          });
        }
        if (loupeBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: loupeBuf,
            delaySec: 0.190,
            gain: 0.48,
            playbackRate: 1.0,
            pan: 0.12,
            lowpassHz: 4200,
          });
        }
        return;
      }

      case 'undercut': {
        const [snapBuf, chipBuf, lowPizzBuf, highPizzBuf] = await Promise.all([
          this.loadBuffer(this.pickVariantUrl('card_snap', SFX_VARIANTS.card_snap)),
          this.loadBuffer(this.pickVariantUrl('chip_clink', SFX_VARIANTS.chip_clink)),
          this.loadBuffer(SFX_VARIANTS.mascot_bramwell[0]),
          this.loadBuffer(SFX_VARIANTS.mascot_rocco[0]),
        ]);
        if (this.disposed || !this.sfxGain) return;
        const now = ctx.currentTime;
        this.duckMusicPocket(0.65, 0.84, 0.38);
        if (snapBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: snapBuf,
            gain: 0.58,
            playbackRate: 1.10,
            pan: -0.22,
          });
        }
        if (chipBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: chipBuf,
            delaySec: 0.056,
            gain: 0.48,
            playbackRate: 1.04,
            pan: 0.22,
          });
        }
        if (lowPizzBuf) {
          // Beat 1: B3 (248 Hz) + E4 (330 Hz) cello/viola pizzicato pivot
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: lowPizzBuf,
            delaySec: 0.085,
            gain: 0.60,
            playbackRate: 1.015,
            pan: -0.14,
            lowpassHz: 4200,
            maxDurationSec: 0.36,
          });
        }
        if (highPizzBuf) {
          // Beat 2: pivots cleanly off shared E4 (331 Hz) up to A4 (439 Hz) nimble counter-turn
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: highPizzBuf,
            delaySec: 0.195,
            gain: 0.58,
            playbackRate: 1.0,
            pan: 0.14,
            lowpassHz: 4600,
          });
        }
        return;
      }

      case 'shoot_moon': {
        const [thumpBuf, riffleBuf, lowPizzBuf, midPizzBuf, warmCadenceBuf] = await Promise.all([
          this.loadBuffer(SFX_VARIANTS.book_thump[0]),
          this.loadBuffer(SFX_VARIANTS.card_riffle[0]),
          this.loadBuffer(SFX_VARIANTS.mascot_bramwell[0]),
          this.loadBuffer(SFX_VARIANTS.mascot_rocco[0]),
          this.loadBuffer(SFX_VARIANTS.win_ceremony[0]),
        ]);
        if (this.disposed || !this.sfxGain) return;
        const now = ctx.currentTime;
        this.duckMusicPocket(0.58, 1.18, 0.46);
        if (thumpBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: thumpBuf,
            gain: 0.58,
            playbackRate: 0.90,
            lowpassHz: 3800,
          });
        }
        if (riffleBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: riffleBuf,
            delaySec: 0.018,
            gain: 0.36,
            playbackRate: 1.05,
            lowpassHz: 4800,
            maxDurationSec: 0.32,
          });
        }
        if (lowPizzBuf) {
          // Step 1: 250 Hz (B3) + 333 Hz (E4) aligned strictly to win_ceremony's 250 Hz / 499 Hz B root
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: lowPizzBuf,
            delaySec: 0.095,
            gain: 0.52,
            playbackRate: 1.024,
            pan: -0.20,
            lowpassHz: 4000,
            maxDurationSec: 0.36,
          });
        }
        if (midPizzBuf) {
          // Step 2: 339 Hz + 450 Hz (A4) aligned strictly to win_ceremony's 451 Hz A4
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: midPizzBuf,
            delaySec: 0.215,
            gain: 0.54,
            playbackRate: 1.025,
            pan: 0.18,
            lowpassHz: 4400,
            maxDurationSec: 0.38,
          });
        }
        if (warmCadenceBuf) {
          // Step 3: Warm acoustic chamber cadence (250 Hz B3 -> 451 Hz A4 -> 499 Hz B4 -> 559 Hz C#5)
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: warmCadenceBuf,
            delaySec: 0.335,
            gain: 0.50,
            playbackRate: 1.0,
            lowpassHz: 3400,
          });
        }
        return;
      }

      case 'queen_spades': {
        const [slateSlapBuf, woodwindBuf, lowCelloBuf] = await Promise.all([
          this.loadBuffer(SURFACE_FOLEY_URLS.polished_slate.slap[0]),
          this.loadBuffer(SFX_VARIANTS.mascot_pip[0]),
          this.loadBuffer(SFX_VARIANTS.mascot_bramwell[0]),
        ]);
        if (this.disposed || !this.sfxGain) return;
        const now = ctx.currentTime;
        this.duckMusicPocket(0.66, 0.80, 0.36);
        if (slateSlapBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: slateSlapBuf,
            gain: 0.70,
            playbackRate: 0.92,
            lowpassHz: 5000,
          });
        }
        if (woodwindBuf) {
          // Descending muted chamber woodwind fourth: 320 Hz (Eb4) -> 238.8 Hz (Bb3)
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: woodwindBuf,
            delaySec: 0.045,
            gain: 0.52,
            playbackRate: 0.891,
            pan: 0.12,
            lowpassHz: 2500,
          });
        }
        if (lowCelloBuf) {
          // Lands on exact shared 238.6 Hz (Bb3) + dark 179 Hz (F3) low cello pizzicato drop
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: lowCelloBuf,
            delaySec: 0.125,
            gain: 0.68,
            playbackRate: 0.734,
            pan: -0.12,
            lowpassHz: 2200,
          });
        }
        return;
      }

      case 'hook_win': {
        const [coinBuf, chipBuf, pizzPickupBuf, warmHookBuf] = await Promise.all([
          this.loadBuffer(SFX_VARIANTS.brass_coin[0]),
          this.loadBuffer(this.pickVariantUrl('chip_clink', SFX_VARIANTS.chip_clink)),
          this.loadBuffer(SFX_VARIANTS.mascot_rocco[0]),
          this.loadBuffer(SFX_VARIANTS.hook_win[0]),
        ]);
        if (this.disposed || !this.sfxGain) return;
        const now = ctx.currentTime;
        this.duckMusicPocket(0.64, 0.85, 0.38);
        if (coinBuf) {
          // C5 (524 Hz) coin strike matching hook_win's F4 - A4 - C5 (526 Hz) harmonic center
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: coinBuf,
            gain: 0.56,
            playbackRate: 1.0,
            pan: -0.18,
            lowpassHz: 5000,
          });
        }
        if (chipBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: chipBuf,
            delaySec: 0.036,
            gain: 0.48,
            playbackRate: 1.02,
            pan: 0.20,
          });
        }
        if (pizzPickupBuf) {
          // Tuned strictly to 445 Hz (A4) major third of hook_win (F4 356 Hz / A4 445 Hz / C5 526 Hz)
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: pizzPickupBuf,
            delaySec: 0.078,
            gain: 0.44,
            playbackRate: 1.0137,
            pan: -0.08,
            lowpassHz: 4400,
            maxDurationSec: 0.30,
          });
        }
        if (warmHookBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: warmHookBuf,
            delaySec: 0.115,
            gain: 0.52,
            playbackRate: 1.0,
            lowpassHz: 3300,
          });
        }
        return;
      }

      case 'hand_win': {
        const [tapBuf, pencilBuf, pickupBuf, ceremonyBuf] = await Promise.all([
          this.loadBuffer(SFX_VARIANTS.felt_tap[0]),
          this.loadBuffer(SFX_VARIANTS.scorepad_pencil[0]),
          this.loadBuffer(SFX_VARIANTS.mascot_rocco[0]),
          this.loadBuffer(SFX_VARIANTS.win_ceremony[0]),
        ]);
        if (this.disposed || !this.sfxGain) return;
        const now = ctx.currentTime;
        this.duckMusicPocket(0.64, 0.92, 0.42);
        if (tapBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: tapBuf,
            gain: 0.44,
            playbackRate: 1.02,
            pan: -0.12,
            lowpassHz: 4000,
          });
        }
        if (pencilBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: pencilBuf,
            delaySec: 0.032,
            gain: 0.48,
            playbackRate: 1.0,
            pan: 0.16,
            lowpassHz: 5600,
          });
        }
        if (pickupBuf) {
          // 450 Hz (A4) acoustic pizzicato pickup aligned strictly with win_ceremony's 451 Hz A4
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: pickupBuf,
            delaySec: 0.090,
            gain: 0.44,
            playbackRate: 1.025,
            pan: -0.08,
            lowpassHz: 4300,
            maxDurationSec: 0.32,
          });
        }
        if (ceremonyBuf) {
          this.scheduleLayeredBuffer(ctx, now, {
            buffer: ceremonyBuf,
            delaySec: 0.145,
            gain: 0.52,
            playbackRate: 1.0,
            lowpassHz: 3400,
          });
        }
        return;
      }
    }
  }

  public async preloadCore(): Promise<void> {
    if (this.disposed) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    // Preload ONLY lightweight short SFX + active world ambience (music streams via <audio> in 0 MB PCM!)
    const offline = isBrowserOffline();
    const ambUrl = offline ? './audio/ambience/park_bench.wav' : WORLD_AMBIENCE_URLS[this.worldId];
    const urls = offline
      ? Array.from(OFFLINE_PRECACHED_SFX_URLS)
      : [
          ...SFX_VARIANTS.ui_click,
          ...SFX_VARIANTS.card_slide,
          ...SFX_VARIANTS.card_snap,
          ...SFX_VARIANTS.felt_tap,
          ...SFX_VARIANTS.book_thump,
        ].filter((u): u is string => Boolean(u));

    await Promise.all([
      ...urls.map((url) => this.loadBuffer(url)),
      ambUrl ? this.loadCompressedOrWavBuffer(ambUrl) : Promise.resolve(null),
    ]);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.cancelDealCascade();
    this.stopActiveMascotChimes();
    this.disposed = true;
    this.saveCurrentMusicBookmark();
    this.unbindUnlockListeners();
    this.stopMusicImmediate();
    this.stopAmbienceImmediate();

    for (const timer of this.cleanupTimers) {
      clearTimeout(timer);
    }
    this.cleanupTimers.clear();
    this.listeners.clear();
    this.bufferCache.clear();
    this.pendingLoads.clear();
    this.trackDurationsSec.clear();
    this.lastStingerAtMs.clear();
    this.lastSurfaceVariantIndex.clear();

    if (this.ctx) {
      const ctx = this.ctx;
      this.ctx = null;
      this.musicGain = null;
      this.musicDuckGain = null;
      this.ambienceGain = null;
      this.sfxGain = null;
      void ctx.close().catch(() => undefined);
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.disposed) return null;
    if (this.ctx) return this.ctx;

    const Ctor = resolveAudioContextCtor();
    if (!Ctor) return null;

    try {
      const ctx = new Ctor();
      const master = ctx.createGain();
      const music = ctx.createGain();
      const musicDuck = ctx.createGain();
      const ambience = ctx.createGain();
      const sfx = ctx.createGain();

      master.gain.value = 1.0;
      musicDuck.gain.value = 1.0;
      master.gain.setValueAtTime(1.0, ctx.currentTime);
      musicDuck.gain.setValueAtTime(1.0, ctx.currentTime);
      music.connect(musicDuck);
      musicDuck.connect(master);
      ambience.connect(master);
      sfx.connect(master);
      master.connect(ctx.destination);

      this.ctx = ctx;
      this.musicGain = music;
      this.musicDuckGain = musicDuck;
      this.ambienceGain = ambience;
      this.sfxGain = sfx;
      this.unlocked = ctx.state === 'running';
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
      if (!this.settings.ownMusicMode) {
        if (!this.activeMusic) {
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

  private duckMusicPocket(duckRatio: number, holdSec: number, releaseSec: number): void {
    if (this.disposed || this.settings.ownMusicMode || !this.ctx || !this.musicDuckGain) return;
    if (this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const safeRatio = clampRange(duckRatio, 0.25, 1.0);
    const g = this.musicDuckGain.gain as AudioParam & {
      cancelAndHoldAtTime?: (cancelTime: number) => AudioParam;
    };
    try {
      if (
        typeof g.cancelScheduledValues === 'function' &&
        typeof g.setValueAtTime === 'function' &&
        typeof g.linearRampToValueAtTime === 'function'
      ) {
        const held = clampRange(g.value, 0.25, 1.0);
        if (typeof g.cancelAndHoldAtTime === 'function') {
          g.cancelAndHoldAtTime(now);
        } else {
          g.cancelScheduledValues(now);
          g.setValueAtTime(held, now);
        }
        g.linearRampToValueAtTime(safeRatio, now + 0.025);
        g.setValueAtTime(safeRatio, now + Math.max(0.05, holdSec));
        g.linearRampToValueAtTime(1.0, now + Math.max(0.05, holdSec) + Math.max(0.08, releaseSec));
      }
    } catch {
      // Ignore partial AudioParam mock implementations
    }
  }

  private scheduleLayeredBuffer(
    ctx: AudioContext,
    baseTime: number,
    spec: ScheduledLayerSpec,
  ): void {
    if (this.disposed || !this.sfxGain) return;

    const startTime = Math.max(ctx.currentTime, baseTime + Math.max(0, spec.delaySec ?? 0));
    const source = ctx.createBufferSource();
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
      spec.maxDurationSec > 0.025 &&
      typeof voiceGain.gain.setValueAtTime === 'function' &&
      typeof voiceGain.gain.linearRampToValueAtTime === 'function'
    ) {
      const fadeStart = startTime + Math.max(0.008, spec.maxDurationSec - 0.018);
      voiceGain.gain.setValueAtTime(gainVal, fadeStart);
      voiceGain.gain.linearRampToValueAtTime(0.0001, startTime + spec.maxDurationSec);
      voiceGain.gain.setValueAtTime(0, startTime + spec.maxDurationSec + 0.002);
    }

    tail.connect(voiceGain);
    voiceGain.connect(this.sfxGain);

    let cascadeHandle: ActiveCascadeVoice | null = null;
    if (spec.trackCascade) {
      cascadeHandle = { source, gainNode: voiceGain, startTime, initialGain: gainVal };
      this.activeDealCascadeVoices.add(cascadeHandle);
    }

    source.onended = () => {
      if (cascadeHandle) {
        this.activeDealCascadeVoices.delete(cascadeHandle);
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
    const targetMusic = this.settings.ownMusicMode ? 0 : this.settings.musicVolume;
    const targetAmbience = this.settings.ownMusicMode ? 0 : this.settings.ambienceVolume;
    const targetSfx = this.settings.sfxVolume;

    if (immediate) {
      this.musicGain.gain.cancelScheduledValues(now);
      this.ambienceGain.gain.cancelScheduledValues(now);
      this.sfxGain.gain.cancelScheduledValues(now);
      this.musicGain.gain.setValueAtTime(targetMusic, now);
      this.ambienceGain.gain.setValueAtTime(targetAmbience, now);
      this.sfxGain.gain.setValueAtTime(targetSfx, now);
    } else {
      this.musicGain.gain.setTargetAtTime(targetMusic, now, 0.04);
      this.ambienceGain.gain.setTargetAtTime(targetAmbience, now, 0.04);
      this.sfxGain.gain.setTargetAtTime(targetSfx, now, 0.02);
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
    if (url.includes('mascot_')) return './audio/sfx/mascot_barnaby.wav';
    if (url.includes('coin') || url.includes('clink') || url.includes('hook_')) return './audio/sfx/brass_coin.wav';
    if (url.includes('pencil') || url.includes('eraser')) return './audio/sfx/scorepad_pencil.wav';
    if (url.includes('chime') || url.includes('ceremony')) return './audio/sfx/loupe_chime.wav';
    return './audio/sfx/ui_click.wav';
  }

  private pickVariantUrl(eventId: AudioEventId, variants: readonly string[]): string {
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
    if (this.disposed) return null;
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

  private async loadCompressedOrWavBuffer(wavUrl: string): Promise<{ buffer: AudioBuffer; key: string } | null> {
    if (isBrowserOffline()) {
      const safeMp3 = wavUrl.includes('/music/')
        ? './audio/music/track_01.mp3'
        : './audio/ambience/park_bench.mp3';
      const offlineBuf = await this.loadBuffer(safeMp3);
      return offlineBuf ? { buffer: offlineBuf, key: safeMp3 } : null;
    }
    const mp3Url = wavUrl.replace(/\.wav$/i, '.mp3');
    if (mp3Url !== wavUrl) {
      const mp3Buf = await this.loadBuffer(mp3Url);
      if (mp3Buf) return { buffer: mp3Buf, key: mp3Url };
    }
    const wavBuf = await this.loadBuffer(wavUrl);
    return wavBuf ? { buffer: wavBuf, key: wavUrl } : null;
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

  private async startMusicTrack(trackIndex: number, fadeMs: number): Promise<void> {
    const idx = normalizeTrackIndex(trackIndex);
    const track = MUSIC_TRACKS[idx];
    if (!track || this.settings.ownMusicMode || this.disposed) return;

    const ctx = this.ensureContext();
    if (!ctx || !this.musicGain || ctx.state !== 'running') return;

    const transitionId = ++this.musicTransitionId;

    // Stream acoustic chamber music tracks via HTMLAudioElement + MediaElementAudioSourceNode (0 MB decoded AudioBuffer RAM!)
    if (typeof Audio !== 'undefined' && typeof ctx.createMediaElementSource === 'function') {
      const offline = isBrowserOffline();
      const mp3Url = offline ? './audio/music/track_01.mp3' : track.url.replace(/\.wav$/i, '.mp3');
      const mediaEl = new Audio();
      mediaEl.preload = 'auto';
      mediaEl.loop = true;
      mediaEl.crossOrigin = 'anonymous';
      mediaEl.src = mp3Url;

      let switchedFallback = false;
      mediaEl.onerror = () => {
        if (
          this.disposed ||
          this.settings.ownMusicMode ||
          transitionId !== this.musicTransitionId ||
          (this.activeMusic && this.activeMusic.mediaEl !== mediaEl)
        ) {
          return;
        }
        if (!offline && !switchedFallback && mediaEl.src !== track.url) {
          switchedFallback = true;
          mediaEl.src = track.url;
          void mediaEl.play().catch(() => undefined);
        }
      };

      if (this.activeMusic) {
        this.saveCurrentMusicBookmark();
        this.fadeOutActiveMusic(this.activeMusic, fadeMs);
        this.activeMusic = null;
      }
      // Ensure zero stale music buffers remain in bufferCache
      this.evictBuffersMatching((k) => k.includes('/music/'));

      const savedOffset = this.trackOffsetsSec.get(idx) ?? 0;
      const knownDur = this.trackDurationsSec.get(idx);
      const durEstimate = knownDur && knownDur > 0 ? knownDur : track.durationHintSec || 52;
      const initialOffset =
        knownDur && knownDur > 0
          ? savedOffset % knownDur
          : durEstimate > 0 && savedOffset < durEstimate
            ? savedOffset
            : 0;

      const now = ctx.currentTime;
      const fadeSec = Math.max(0.02, fadeMs / 1000);
      const fadeGain = ctx.createGain();
      fadeGain.gain.value = 0;
      fadeGain.gain.setValueAtTime(0, now);
      fadeGain.gain.linearRampToValueAtTime(1, now + fadeSec);
      fadeGain.connect(this.musicGain);

      const mediaNode = ctx.createMediaElementSource(mediaEl);
      mediaNode.connect(fadeGain);

      mediaEl.addEventListener(
        'loadedmetadata',
        () => {
          if (
            this.disposed ||
            this.settings.ownMusicMode ||
            !this.activeMusic ||
            this.activeMusic.mediaEl !== mediaEl
          ) {
            return;
          }
          if (Number.isFinite(mediaEl.duration) && mediaEl.duration > 0) {
            this.trackDurationsSec.set(idx, mediaEl.duration);
            const targetOffset = savedOffset > 0 ? savedOffset % mediaEl.duration : 0;
            this.activeMusic.durationSec = mediaEl.duration;
            this.activeMusic.startOffsetSec = targetOffset;
            if (targetOffset > 0) {
              try {
                mediaEl.currentTime = targetOffset;
              } catch {
                // Ignore seek before ready
              }
            }
          }
        },
        { once: true },
      );

      this.activeMusic = {
        trackIndex: idx,
        mediaEl,
        mediaNode,
        fadeGain,
        startedAtCtxTime: now,
        startOffsetSec: initialOffset,
        durationSec: durEstimate,
      };
      void mediaEl.play().catch(() => undefined);
      this.notify();
      return;
    }

    // Fallback when MediaElementAudioSourceNode is unavailable (e.g. headless test mocks): evict inactive tracks!
    const loaded = await this.loadCompressedOrWavBuffer(track.url);
    if (
      !loaded ||
      this.disposed ||
      this.settings.ownMusicMode ||
      transitionId !== this.musicTransitionId
    ) {
      if (loaded) {
        this.bufferCache.delete(loaded.key);
      }
      return;
    }
    this.evictBuffersMatching((k) => k.includes('/music/') && k !== loaded.key);
    const { buffer } = loaded;
    if (buffer.duration > 0) {
      this.trackDurationsSec.set(idx, buffer.duration);
    }

    if (this.activeMusic) {
      this.saveCurrentMusicBookmark();
      this.fadeOutActiveMusic(this.activeMusic, fadeMs);
      this.activeMusic = null;
    }

    const savedOffset = this.trackOffsetsSec.get(idx) ?? 0;
    const safeOffset = buffer.duration > 0 ? savedOffset % buffer.duration : 0;
    const now = ctx.currentTime;
    const fadeSec = Math.max(0.02, fadeMs / 1000);

    const fadeGain = ctx.createGain();
    fadeGain.gain.setValueAtTime(0, now);
    fadeGain.gain.linearRampToValueAtTime(1, now + fadeSec);
    fadeGain.connect(this.musicGain);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(fadeGain);
    source.start(now, safeOffset);

    this.activeMusic = {
      trackIndex: idx,
      source,
      fadeGain,
      startedAtCtxTime: now,
      startOffsetSec: safeOffset,
      durationSec: buffer.duration,
    };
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
      this.fadeOutAndStop(this.activeAmbience.source, this.activeAmbience.fadeGain, fadeMs);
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
    source.connect(fadeGain);
    source.start(now, 0);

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
      this.fadeOutAndStop(node.source, node.fadeGain, fadeMs);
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

  private fadeOutAndStop(
    source: AudioBufferSourceNode,
    fadeGain: GainNode,
    fadeMs: number
  ): void {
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
      try {
        source.stop();
        source.disconnect();
        fadeGain.disconnect();
      } catch {
        // Ignore already stopped
      }
    }, fadeMs + 30);
    this.cleanupTimers.add(timer);
  }

  private stopActiveMascotChimes(): void {
    if (this.activeMascotChimeVoices.size === 0) return;
    const voices = Array.from(this.activeMascotChimeVoices);
    this.activeMascotChimeVoices.clear();
    for (const voice of voices) {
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
