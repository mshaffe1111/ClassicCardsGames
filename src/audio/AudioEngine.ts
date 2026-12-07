import { getWorldDef } from '../core/catalog';
import type { AudioEventId, AudioSettings, SurfaceAudioTag, WorldId } from '../core/types';
import {
  MUSIC_TRACKS,
  SFX_VARIANTS,
  SURFACE_FOLEY_URLS,
  WORLD_AMBIENCE_URLS,
  type MusicTrackDef,
} from './manifest';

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

const MASCOT_MOTIF_COOLDOWN_MS = 8000;

const DEFAULT_SETTINGS: AudioSettings = {
  musicVolume: 0.55,
  ambienceVolume: 0.45,
  sfxVolume: 0.85,
  ownMusicMode: false,
  currentTrackIndex: 0,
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
  './audio/sfx/eraser_undo.wav',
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
  private worldId: WorldId = 'reef';
  private ctx: AudioContext | null = null;
  private musicGain: GainNode | null = null;
  private ambienceGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;

  private readonly bufferCache = new Map<string, AudioBuffer>();
  private readonly pendingLoads = new Map<string, Promise<AudioBuffer | null>>();
  private readonly trackOffsetsSec = new Map<number, number>();
  private readonly lastVariantIndex = new Map<AudioEventId, number>();
  private readonly listeners = new Set<(snapshot: AudioEngineSnapshot) => void>();
  private readonly cleanupTimers = new Set<ReturnType<typeof setTimeout>>();

  private activeMusic: ActiveMusicNode | null = null;
  private activeAmbience: ActiveAmbienceNode | null = null;
  private musicTransitionId = 0;
  private ambienceTransitionId = 0;
  private lastMascotMotifAtMs = -Infinity;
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

    if (eventId.startsWith('mascot_')) {
      const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (nowMs - this.lastMascotMotifAtMs < MASCOT_MOTIF_COOLDOWN_MS) {
        return;
      }
      this.lastMascotMotifAtMs = nowMs;
    }

    const variants = SFX_VARIANTS[eventId];
    if (!variants || variants.length === 0) return;

    const ctx = this.ensureContext();
    if (!ctx) return;

    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
        const resumedState = (ctx as AudioContext).state;
        this.unlocked = resumedState === 'running';
      } catch {
        return;
      }
    }
    if ((ctx as AudioContext).state !== 'running' || !this.sfxGain) return;

    const url = this.pickVariantUrl(eventId, variants);
    const buffer = await this.loadBuffer(url);
    if (!buffer || this.disposed || !this.sfxGain) return;

    const source = ctx.createBufferSource();
    source.buffer = buffer;

    const defaultJitter = ORGANIC_PITCH_EVENTS.has(eventId) ? 0.025 : 0;
    const jitter = options?.pitchJitter ?? defaultJitter;
    if (jitter > 0) {
      source.playbackRate.value = 1 + (Math.random() * 2 - 1) * jitter;
    }

    const playGainVal = clamp01(options?.gain ?? 1.0);
    if (playGainVal < 0.999) {
      const voiceGain = ctx.createGain();
      voiceGain.gain.setValueAtTime(playGainVal, ctx.currentTime);
      source.connect(voiceGain);
      voiceGain.connect(this.sfxGain);
    } else {
      source.connect(this.sfxGain);
    }

    source.onended = () => {
      try {
        source.disconnect();
      } catch {
        // Ignore already-disconnected source
      }
    };
    source.start(0);
  }

  /**
   * 2-Layer Material-Aware Card Foley: pairs dry paper cardstock friction/snap transient
   * with the active table's physical surface resonance (`wood_plank`, `linen_tablecloth`,
   * `polished_slate`, `leather_inlay`, or `wool_felt`).
   */
  public async playSurfaceCardFoley(
    action: 'slap' | 'slide',
    explicitSurface?: SurfaceAudioTag,
  ): Promise<void> {
    if (this.disposed || this.settings.sfxVolume <= 0.001) return;
    const surface = explicitSurface ?? getWorldDef(this.worldId).audioSurfaceTag;
    const bank = SURFACE_FOLEY_URLS[surface] ?? SURFACE_FOLEY_URLS.wood_plank;
    const list = action === 'slap' ? bank.slap : bank.slide;
    const surfaceUrl = list[Math.floor(Math.random() * list.length)];
    const paperEvent: AudioEventId = action === 'slap' ? 'card_snap' : 'card_slide';
    const paperUrl = this.pickVariantUrl(paperEvent, SFX_VARIANTS[paperEvent]);

    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
        this.unlocked = (ctx as AudioContext).state === 'running';
      } catch {
        return;
      }
    }
    if ((ctx as AudioContext).state !== 'running' || !this.sfxGain) return;

    const [surfaceBuf, paperBuf] = await Promise.all([
      this.loadBuffer(surfaceUrl),
      this.loadBuffer(paperUrl),
    ]);
    if (this.disposed || !this.sfxGain) return;

    const now = ctx.currentTime;
    if (surfaceBuf) {
      const surfaceSrc = ctx.createBufferSource();
      surfaceSrc.buffer = surfaceBuf;
      surfaceSrc.playbackRate.value = 1 + (Math.random() * 2 - 1) * 0.032;
      surfaceSrc.connect(this.sfxGain);
      surfaceSrc.onended = () => {
        try {
          surfaceSrc.disconnect();
        } catch {
          // Ignore
        }
      };
      surfaceSrc.start(now);
    }

    if (paperBuf && paperUrl !== surfaceUrl) {
      const paperSrc = ctx.createBufferSource();
      const paperGain = ctx.createGain();
      paperGain.gain.setValueAtTime(action === 'slap' ? 0.36 : 0.32, now);
      paperSrc.buffer = paperBuf;
      paperSrc.playbackRate.value = 1 + (Math.random() * 2 - 1) * 0.038;
      paperSrc.connect(paperGain);
      paperGain.connect(this.sfxGain);
      paperSrc.onended = () => {
        try {
          paperSrc.disconnect();
          paperGain.disconnect();
        } catch {
          // Ignore
        }
      };
      // Micro-stagger (+7ms) separates card paper crispness from table body resonance
      paperSrc.start(now + 0.007);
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

    if (this.ctx) {
      const ctx = this.ctx;
      this.ctx = null;
      this.musicGain = null;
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
      const ambience = ctx.createGain();
      const sfx = ctx.createGain();

      master.gain.setValueAtTime(1.0, ctx.currentTime);
      music.connect(master);
      ambience.connect(master);
      sfx.connect(master);
      master.connect(ctx.destination);

      this.ctx = ctx;
      this.musicGain = music;
      this.ambienceGain = ambience;
      this.sfxGain = sfx;
      this.unlocked = ctx.state === 'running';
      this.syncBusGains(true);
      return ctx;
    } catch {
      return null;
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
    if (cached) return cached;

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
          this.bufferCache.set(url, decoded);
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

    // Stream long 52s music tracks via HTMLAudioElement + MediaElementAudioSourceNode (0 MB decoded AudioBuffer RAM!)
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
      const durHint = track.durationHintSec || 52;
      const safeOffset = durHint > 0 ? savedOffset % durHint : 0;

      const now = ctx.currentTime;
      const fadeSec = Math.max(0.02, fadeMs / 1000);
      const fadeGain = ctx.createGain();
      fadeGain.gain.setValueAtTime(0, now);
      fadeGain.gain.linearRampToValueAtTime(1, now + fadeSec);
      fadeGain.connect(this.musicGain);

      const mediaNode = ctx.createMediaElementSource(mediaEl);
      mediaNode.connect(fadeGain);

      mediaEl.addEventListener(
        'loadedmetadata',
        () => {
          if (safeOffset > 0 && Number.isFinite(mediaEl.duration) && mediaEl.duration > 0) {
            try {
              mediaEl.currentTime = safeOffset % mediaEl.duration;
            } catch {
              // Ignore seek before ready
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
        startOffsetSec: safeOffset,
        durationSec: durHint,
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
      return;
    }
    this.evictBuffersMatching((k) => k.includes('/music/') && k !== loaded.key);
    const { buffer } = loaded;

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
      return;
    }

    // Evict all inactive world ambience AudioBuffers so Web Audio PCM stays strictly <= 14 MB!
    this.evictBuffersMatching((k) => k.includes('/ambience/') && k !== loaded.key);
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
        node.fadeGain.gain.cancelScheduledValues(now);
        node.fadeGain.gain.setValueAtTime(node.fadeGain.gain.value, now);
        node.fadeGain.gain.linearRampToValueAtTime(0, now + fadeSec);
      } catch {
        // Ignore
      }
    }
    const timer = setTimeout(() => {
      this.cleanupTimers.delete(timer);
      try {
        node.mediaEl?.pause();
        if (node.mediaEl) node.mediaEl.src = '';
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
      fadeGain.gain.cancelScheduledValues(now);
      fadeGain.gain.setValueAtTime(fadeGain.gain.value, now);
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

  private stopMusicImmediate(): void {
    if (!this.activeMusic) return;
    const { source, mediaEl, mediaNode, fadeGain } = this.activeMusic;
    this.activeMusic = null;
    try {
      source?.stop();
      source?.disconnect();
      mediaEl?.pause();
      if (mediaEl) mediaEl.src = '';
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
