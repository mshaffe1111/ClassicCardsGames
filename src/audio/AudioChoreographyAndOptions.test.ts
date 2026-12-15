// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AUDIO_MANIFEST,
  MUSIC_TRACKS,
  SEAT_COMPASS_PAN,
  SFX_VARIANTS,
  SURFACE_FOLEY_URLS,
  createAudioEngine,
  getAllAudioAssetUrls,
  getSeatCompassPan,
  resolveSurfaceAudioTag,
  type SeatCompass,
  type SeatedCardActionKind,
  type ShowdownStingerMoment,
  type SurfaceFoleyMaterial,
} from './index';
import type { SaveState } from '../core/types';
import { getDailyChallengeForDate } from '../core/daily';
import { createInitialGameState } from '../games/go-fish';
import {
  DEFAULT_BROADCAST_PREFERENCES,
  DEFAULT_GAMEPLAY_OPTIONS,
  GAME_PACE_MULTIPLIERS,
  SAVE_STORAGE_KEY,
  createDefaultSaveState,
  evaluateSaveUnlocks,
  gamePaceToPacePreset,
  getBroadcastPreferences,
  getCameraIntensity,
  getFourColorSuitMode,
  getGamePace,
  getGamePaceMultiplier,
  getGameplayOptions,
  getHandedness,
  getHighlightLegalMoves,
  getOddsMode,
  getPacePreset,
  getPreferredSortMode,
  getVenueColdOpensEnabled,
  getVoiceFoleyEnabled,
  loadSaveState,
  migrateSaveState,
  pacePresetToGamePace,
  recordDailyChallengeCompletion,
  recordHandCompletion,
  recordUniversalMatchCompletion,
  scaleMsByGamePace,
  updateBroadcastPreferences,
  updateGameplayOptions,
  updateSaveProfile,
  writeSaveState,
} from '../storage/saveStore';

const ROOT = path.resolve(__dirname, '../..');

interface MockParamCall {
  method: string;
  value?: number;
  time?: number;
}

interface MockAudioParam {
  value: number;
  calls: MockParamCall[];
  setValueAtTime: (v: number, t: number) => MockAudioParam;
  linearRampToValueAtTime: (v: number, t: number) => MockAudioParam;
  setTargetAtTime: (v: number, t: number, tau: number) => MockAudioParam;
  cancelScheduledValues: (t: number) => MockAudioParam;
}

function createMockAudioParam(initialValue: number): MockAudioParam {
  const param: MockAudioParam = {
    value: initialValue,
    calls: [],
    setValueAtTime(v: number, t: number) {
      param.calls.push({ method: 'setValueAtTime', value: v, time: t });
      return param;
    },
    linearRampToValueAtTime(v: number, t: number) {
      param.calls.push({ method: 'linearRampToValueAtTime', value: v, time: t });
      return param;
    },
    setTargetAtTime(v: number, t: number, _tau: number) {
      param.calls.push({ method: 'setTargetAtTime', value: v, time: t });
      return param;
    },
    cancelScheduledValues(t: number) {
      param.calls.push({ method: 'cancelScheduledValues', time: t });
      return param;
    },
  };
  return param;
}

interface MockSourceRecord {
  buffer: AudioBuffer | null;
  loop: boolean;
  playbackRate: { value: number };
  startArgs: number[][];
  stopArgs: Array<number | undefined>;
  disconnected: boolean;
  onended: (() => void) | null;
  connect: (dest: unknown) => unknown;
  disconnect: () => void;
  start: (...args: number[]) => void;
  stop: (when?: number) => void;
}

interface MockGainRecord {
  gain: MockAudioParam;
  disconnected: boolean;
  connect: (dest: unknown) => unknown;
  disconnect: () => void;
}

interface MockPannerRecord {
  pan: MockAudioParam;
  connect: (dest: unknown) => unknown;
  disconnect: () => void;
}

interface MockFilterRecord {
  type: BiquadFilterType;
  frequency: MockAudioParam;
  Q: { value: number };
  connect: (dest: unknown) => unknown;
  disconnect: () => void;
}

function installWebAudioHarness(opts?: {
  initialState?: AudioContextState;
  sampleRate?: number;
  withMediaElementSource?: boolean;
}) {
  const sources: MockSourceRecord[] = [];
  const gains: MockGainRecord[] = [];
  const panners: MockPannerRecord[] = [];
  const filters: MockFilterRecord[] = [];
  const mediaElements: Array<{
    src: string;
    currentTime: number;
    duration: number;
    paused: boolean;
    playCalls: number;
    onerror: (() => void) | null;
    triggerLoadedMetadata: (dur: number) => void;
  }> = [];

  let currentTime = 1.0;
  const sr = opts?.sampleRate ?? 48000;

  class MockAudioElement {
    private _src = '';
    public preload = 'auto';
    public loop = false;
    public crossOrigin: string | null = null;
    public currentTime = 0;
    public duration = NaN;
    public paused = true;
    public playCalls = 0;
    public onerror: (() => void) | null = null;
    private metadataListeners: Array<() => void> = [];

    constructor() {
      mediaElements.push(this);
    }

    get src(): string {
      return this._src;
    }

    set src(val: string) {
      this._src = val;
      // Reproduce real HTML5 / Chromium behavior: setting src = '' fires async error if not guarded!
      if (val === '') {
        queueMicrotask(() => {
          this.onerror?.();
        });
      }
    }

    removeAttribute(attr: string): void {
      if (attr === 'src') {
        this._src = '';
      }
    }

    load(): void {
      // No-op in mock
    }

    async play(): Promise<void> {
      this.paused = false;
      this.playCalls += 1;
    }

    pause(): void {
      this.paused = true;
    }

    addEventListener(event: string, cb: () => void): void {
      if (event === 'loadedmetadata') {
        this.metadataListeners.push(cb);
      }
    }

    triggerLoadedMetadata(dur: number): void {
      this.duration = dur;
      const list = [...this.metadataListeners];
      this.metadataListeners.length = 0;
      for (const fn of list) fn();
    }
  }

  class MockAudioContext {
    public state: AudioContextState = opts?.initialState ?? 'running';
    public readonly sampleRate = sr;
    public readonly destination = {};

    get currentTime(): number {
      return currentTime;
    }

    async resume(): Promise<void> {
      this.state = 'running';
    }

    async close(): Promise<void> {
      this.state = 'closed';
    }

    createGain(): MockGainRecord {
      const node: MockGainRecord = {
        gain: createMockAudioParam(1.0),
        disconnected: false,
        connect: (dest) => dest,
        disconnect: () => {
          node.disconnected = true;
        },
      };
      gains.push(node);
      return node;
    }

    createBufferSource(): MockSourceRecord {
      const node: MockSourceRecord = {
        buffer: null,
        loop: false,
        playbackRate: { value: 1.0 },
        startArgs: [],
        stopArgs: [],
        disconnected: false,
        onended: null,
        connect: (dest) => dest,
        disconnect: () => {
          node.disconnected = true;
        },
        start: (...args: number[]) => {
          node.startArgs.push(args);
        },
        stop: (when?: number) => {
          node.stopArgs.push(when);
        },
      };
      sources.push(node);
      return node;
    }

    createStereoPanner(): MockPannerRecord {
      const node: MockPannerRecord = {
        pan: createMockAudioParam(0),
        connect: (dest) => dest,
        disconnect: () => undefined,
      };
      panners.push(node);
      return node;
    }

    createBiquadFilter(): MockFilterRecord {
      const node: MockFilterRecord = {
        type: 'lowpass',
        frequency: createMockAudioParam(350),
        Q: { value: 1 },
        connect: (dest) => dest,
        disconnect: () => undefined,
      };
      filters.push(node);
      return node;
    }

    async decodeAudioData(raw: ArrayBuffer): Promise<AudioBuffer> {
      const durationSec =
        raw.byteLength >= 8 ? new Float64Array(raw.slice(0, 8))[0] : 0.35;
      const length = Math.max(1, Math.round(durationSec * sr));
      return {
        sampleRate: sr,
        length,
        duration: length / sr,
        numberOfChannels: 2,
        getChannelData: () => new Float32Array(1),
        copyFromChannel: () => undefined,
        copyToChannel: () => undefined,
      } as unknown as AudioBuffer;
    }
  }

  if (opts?.withMediaElementSource !== false) {
    (MockAudioContext.prototype as unknown as Record<string, unknown>).createMediaElementSource =
      () => ({
        connect: (dest: unknown) => dest,
        disconnect: () => undefined,
      });
  }

  vi.stubGlobal('AudioContext', MockAudioContext);
  (window as unknown as Record<string, unknown>).AudioContext = MockAudioContext;
  vi.stubGlobal('Audio', MockAudioElement);

  const makeDurationBytes = (durationSec: number): ArrayBuffer => {
    const arr = new Float64Array([durationSec]);
    return arr.buffer;
  };

  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const dur = url.includes('/ambience/park_bench')
        ? 30.0
        : url.includes('/ambience/')
          ? 27.5
          : url.includes('/music/')
            ? 52.0
            : 0.42;
      return {
        ok: true,
        arrayBuffer: async () => makeDurationBytes(dur),
      };
    }),
  );

  return {
    sources,
    gains,
    panners,
    filters,
    mediaElements,
    makeDurationBytes,
    advanceTime(deltaSec: number) {
      currentTime += deltaSec;
    },
    getTime() {
      return currentTime;
    },
  };
}

function installLocalStorageMock(opts?: { throwOnSetItem?: boolean }): Storage {
  const backing = new Map<string, string>();
  const storage: Storage = {
    get length() {
      return backing.size;
    },
    clear() {
      backing.clear();
    },
    getItem(key: string) {
      return backing.has(key) ? backing.get(key)! : null;
    },
    key(index: number) {
      return Array.from(backing.keys())[index] ?? null;
    },
    removeItem(key: string) {
      backing.delete(key);
    },
    setItem(key: string, value: string) {
      if (opts?.throwOnSetItem) {
        throw new DOMException('QuotaExceededError', 'QuotaExceededError');
      }
      backing.set(key, String(value));
    },
  };
  vi.stubGlobal('localStorage', storage);
  return storage;
}

function parseStereoWavPcm(fullPath: string): { sr: number; left: Float64Array; right: Float64Array } {
  const buf = fs.readFileSync(fullPath);
  let offset = 12;
  let sr = 44100;
  let left = new Float64Array(0);
  let right = new Float64Array(0);
  while (offset + 8 <= buf.length) {
    const id = buf.toString('ascii', offset, offset + 4);
    const size = buf.readUInt32LE(offset + 4);
    const body = offset + 8;
    if (id === 'fmt ') {
      sr = buf.readUInt32LE(body + 4);
    } else if (id === 'data') {
      const frames = Math.floor(size / 4);
      left = new Float64Array(frames);
      right = new Float64Array(frames);
      for (let i = 0; i < frames; i += 1) {
        const p = body + i * 4;
        left[i] = buf.readInt16LE(p) / 32768;
        right[i] = buf.readInt16LE(p + 2) / 32768;
      }
    }
    offset = body + size + (size % 2);
  }
  return { sr, left, right };
}

describe('Wave 1 — Non-Jazz Acoustic Audio Choreography & Gameplay Options Persistence', () => {
  beforeEach(() => {
    installLocalStorageMock();
    localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('1. Manifest & Originality Invariants: zero jazz/bossa/swing/vibraphone-lounge/organ/brass framing in MUSIC_TRACKS and all surface aliases resolve cleanly', () => {
    const bannedMusicTerms =
      /\b(jazz|bossa|swing|lounge|vibra|vibraphone|rhodes|wurlitzer|hammond|organ|leslie|brass|trumpet|trombone|sax|macleod|showband|game-show|funk|casino)\b/i;

    expect(MUSIC_TRACKS.length).toBeGreaterThanOrEqual(4);
    for (const track of MUSIC_TRACKS) {
      expect(track.title).not.toMatch(bannedMusicTerms);
      expect(track.subtitle).not.toMatch(bannedMusicTerms);
      expect(track.bpm).toBeGreaterThanOrEqual(56);
      expect(track.bpm).toBeLessThanOrEqual(96);
      expect(track.ensemble).toBeDefined();
    }

    // All 5 task surface names + canonical SurfaceAudioTag names map cleanly
    expect(resolveSurfaceAudioTag('wood_plank')).toBe('wood_plank');
    expect(resolveSurfaceAudioTag('linen_tablecloth')).toBe('linen_tablecloth');
    expect(resolveSurfaceAudioTag('stone_slate')).toBe('polished_slate');
    expect(resolveSurfaceAudioTag('polished_slate')).toBe('polished_slate');
    expect(resolveSurfaceAudioTag('leather_inlay')).toBe('leather_inlay');
    expect(resolveSurfaceAudioTag('wool_baize')).toBe('wool_felt');
    expect(resolveSurfaceAudioTag('wool_felt')).toBe('wool_felt');
    // Object.prototype pollution guard
    expect(resolveSurfaceAudioTag('toString', 'linen_tablecloth')).toBe('linen_tablecloth');
    expect(resolveSurfaceAudioTag(null, 'leather_inlay')).toBe('leather_inlay');

    // Every manifest asset URL points to an existing verified RIFF/WAVE file
    for (const url of getAllAudioAssetUrls()) {
      const full = path.join(ROOT, url.replace(/^\.\//, 'public/'));
      expect(fs.existsSync(full), `Missing audio asset ${url}`).toBe(true);
    }
    expect(AUDIO_MANIFEST.surfaceFoley).toBe(SURFACE_FOLEY_URLS);
  });

  it('2. playSeatedCardAction applies exact stereo seat panning (-0.32 / 0 / +0.32 / 0) and active world surface foley across all 5 verbs x 4 seats x 5 materials', async () => {
    const harness = installWebAudioHarness();
    const engine = createAudioEngine({ sfxVolume: 0.9, ownMusicMode: true });

    expect(SEAT_COMPASS_PAN).toEqual({
      south: 0,
      west: -0.32,
      north: 0,
      east: 0.32,
    });
    expect(getSeatCompassPan()).toBe(0);

    const verbs: readonly SeatedCardActionKind[] = ['deal', 'slide', 'slap', 'meld', 'sweep'];
    const seats: readonly (SeatCompass | undefined)[] = ['south', 'west', 'north', 'east', undefined];
    const worldMaterials: ReadonlyArray<{
      worldId: 'park_bench' | 'kitchen_morning' | 'aquarium_slate' | 'pullman_express' | 'velvet_club';
      alias: SurfaceFoleyMaterial;
    }> = [
      { worldId: 'park_bench', alias: 'wood_plank' },
      { worldId: 'kitchen_morning', alias: 'linen_tablecloth' },
      { worldId: 'aquarium_slate', alias: 'stone_slate' },
      { worldId: 'pullman_express', alias: 'leather_inlay' },
      { worldId: 'velvet_club', alias: 'wool_baize' },
    ];

    for (const wm of worldMaterials) {
      await engine.setWorld(wm.worldId);
      for (const kind of verbs) {
        for (const seat of seats) {
          const panBefore = harness.panners.length;
          const srcBefore = harness.sources.length;
          await engine.playSeatedCardAction(kind, seat);
          const createdPanners = harness.panners.slice(panBefore);
          const createdSources = harness.sources.slice(srcBefore);
          expect(createdSources.length).toBeGreaterThanOrEqual(2);
          expect(createdPanners.length).toBe(createdSources.length);
          const expectedPan = getSeatCompassPan(seat);
          for (const p of createdPanners) {
            const setCall = p.pan.calls.find((c) => c.method === 'setValueAtTime');
            expect(setCall?.value).toBeCloseTo(expectedPan, 5);
          }
        }
      }
      // Explicit surface alias override works independently of active world
      const beforeAlias = harness.sources.length;
      await engine.playSeatedCardAction('slap', 'west', wm.alias);
      expect(harness.sources.length).toBeGreaterThan(beforeAlias);
    }

    engine.dispose();
  });

  it('3. playDealCascade & cancelDealCascade: uses wall-clock stop() (never truncating playbackRate > 1 fades) and cancels mid-cascade without 1.0 gain blasts', async () => {
    const harness = installWebAudioHarness();
    const engine = createAudioEngine({ sfxVolume: 0.85, ownMusicMode: true });

    // Boundary no-ops
    await engine.playDealCascade(0);
    await engine.playDealCascade(-4);
    await engine.playDealCascade(Number.NaN);
    expect(harness.sources.length).toBe(0);

    // 52-card deal caps cleanly at fatigue-free 16-tick ceiling and schedules wall-clock stop()
    await engine.playDealCascade(52, 40);
    expect(harness.sources.length).toBeGreaterThanOrEqual(17);

    // Regression check for Bug 1: NO source may pass a 3rd buffer-duration arg to start(when, offset, dur)
    for (const src of harness.sources) {
      for (const args of src.startArgs) {
        expect(args.length, 'source.start must not pass pre-playbackRate buffer duration').toBeLessThanOrEqual(2);
      }
    }

    // Regression check for Bug 2: spamming playDealCascade within 0..2ms (while voices are active/imminent)
    // must NEVER schedule a setValueAtTime(1.0) gain blast above initialGain (0.19..0.56)
    const firstBatchGains = [...harness.gains];
    const firstBatchSources = [...harness.sources];
    harness.advanceTime(0.002);

    await engine.playDealCascade(6, 50);

    let stoppedCount = 0;
    for (const src of firstBatchSources) {
      if (src.stopArgs.length > 0) stoppedCount += 1;
    }
    expect(stoppedCount).toBe(firstBatchSources.length);

    // Skip the 8 static engine bus GainNodes (master, music, musicDuck, ambience, sfx,
    // musicBroadcastGain, ambienceBroadcastGain, sfxBroadcastGain)
    const voiceGains = firstBatchGains.slice(8);
    expect(voiceGains.length).toBeGreaterThan(10);
    for (const vg of voiceGains) {
      const cancelIdx = vg.gain.calls.findIndex((c) => c.method === 'cancelScheduledValues');
      if (cancelIdx >= 0) {
        const postCancelSet = vg.gain.calls
          .slice(cancelIdx + 1)
          .find((c) => c.method === 'setValueAtTime');
        expect(postCancelSet).toBeDefined();
        expect(postCancelSet!.value!).toBeLessThanOrEqual(0.57);
      }
    }

    // Deferred-fetch race cancellation: if a new cascade or cancelDealCascade happens while fetch is in flight, zero stale sources start
    const deferredResolvers: Array<() => void> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(
        () =>
          new Promise((resolve) => {
            deferredResolvers.push(() =>
              resolve({
                ok: true,
                arrayBuffer: async () => harness.makeDurationBytes(0.3),
              }),
            );
          }),
      ),
    );
    const engineRace = createAudioEngine({ sfxVolume: 0.85, ownMusicMode: true });
    const countBeforeRace = harness.sources.length;
    const pendingCascade = engineRace.playDealCascade(8, 45);
    await Promise.resolve();
    await Promise.resolve();
    expect(deferredResolvers.length).toBeGreaterThan(0);
    engineRace.cancelDealCascade();
    for (const release of deferredResolvers) {
      release();
    }
    await pendingCascade;
    expect(harness.sources.length).toBe(countBeforeRace);

    engine.dispose();
    engineRace.dispose();
  });

  it('4. playInvalidTapReject plays muted low-passed (< 1.4 kHz) descending double-tap with 70ms debounce', async () => {
    const harness = installWebAudioHarness();
    const engine = createAudioEngine({ sfxVolume: 0.85, ownMusicMode: true });

    await engine.playInvalidTapReject();
    const firstCount = harness.sources.length;
    expect(firstCount).toBe(3);

    // First 2 filters are the static transparent 20 kHz broadcast mix lowpasses wired in ensureContext();
    // the 3 voice filters on invalid-tap reject are warm, non-harsh lowpass filters <= 1350 Hz
    expect(harness.filters.length).toBe(5);
    for (const busFilter of harness.filters.slice(0, 2)) {
      expect(busFilter.type).toBe('lowpass');
      const busHz = busFilter.frequency.calls[0]?.value ?? busFilter.frequency.value;
      expect(busHz).toBe(20000);
    }
    const rejectFilters = harness.filters.slice(2);
    expect(rejectFilters.length).toBe(3);
    for (const f of rejectFilters) {
      expect(f.type).toBe('lowpass');
      const hz = f.frequency.calls[0]?.value ?? f.frequency.value;
      expect(hz).toBeLessThanOrEqual(1350);
    }

    // Descending pitch contour (0.92 -> 0.78)
    expect(harness.sources[0].playbackRate.value).toBeCloseTo(0.92, 3);
    expect(harness.sources[1].playbackRate.value).toBeCloseTo(0.78, 3);

    // Immediate duplicate call within 70ms cooldown is debounced
    await engine.playInvalidTapReject();
    expect(harness.sources.length).toBe(firstCount);

    engine.dispose();
  });

  it('5. playShowdownStinger: all 7 high-stakes moments preserve Own Music Mode zero-leak and keep real PCM mix headroom < -1.5 dBFS even at full sfxVolume', async () => {
    const harness = installWebAudioHarness();
    const engine = createAudioEngine({
      musicVolume: 0.75,
      ambienceVolume: 0.65,
      sfxVolume: 1.0,
      ownMusicMode: true,
    });

    const moments: readonly ShowdownStingerMoment[] = [
      'war_tie',
      'gin',
      'undercut',
      'shoot_moon',
      'queen_spades',
      'hook_win',
      'hand_win',
    ];

    for (const moment of moments) {
      const before = harness.sources.length;
      await engine.playShowdownStinger(moment);
      const created = harness.sources.slice(before);
      expect(created.length, `Stinger ${moment} should layer >= 3 buffers`).toBeGreaterThanOrEqual(3);
    }

    // Own Music Mode zero-leak invariant: zero <audio> elements started, musicGain & ambienceGain pinned at 0, musicDuckGain untouched
    expect(harness.mediaElements.length).toBe(0);
    const snap = engine.getSnapshot();
    expect(snap.isMusicPlaying).toBe(false);
    expect(snap.isAmbiencePlaying).toBe(false);
    // Gains[1] = music, Gains[2] = musicDuck, Gains[3] = ambience
    const musicBus = harness.gains[1];
    const duckBus = harness.gains[2];
    const ambBus = harness.gains[3];
    expect(musicBus.gain.calls.at(-1)?.value).toBe(0);
    expect(ambBus.gain.calls.at(-1)?.value).toBe(0);
    expect(duckBus.gain.calls.filter((c) => c.method === 'linearRampToValueAtTime')).toHaveLength(0);

    // Real on-disk stereo WAV PCM summation audit across all 7 stingers at full sfxVolume
    const stingerRecipes: Record<
      ShowdownStingerMoment,
      Array<{ url: string; delaySec: number; gain: number; rate: number }>
    > = {
      war_tie: [
        { url: SURFACE_FOLEY_URLS.wood_plank.slap[0], delaySec: 0, gain: 0.62, rate: 0.96 },
        { url: SURFACE_FOLEY_URLS.leather_inlay.slap[0], delaySec: 0.026, gain: 0.60, rate: 1.02 },
        { url: SFX_VARIANTS.brass_coin[0], delaySec: 0.058, gain: 0.46, rate: 0.8287 },
        { url: SFX_VARIANTS.mascot_bramwell[0], delaySec: 0.112, gain: 0.68, rate: 0.8909 },
      ],
      gin: [
        { url: SFX_VARIANTS.book_thump[0], delaySec: 0, gain: 0.60, rate: 1.04 },
        { url: SFX_VARIANTS.chip_clink[0], delaySec: 0.022, gain: 0.44, rate: 1.08 },
        { url: SFX_VARIANTS.mascot_vesper[0], delaySec: 0.072, gain: 0.66, rate: 0.997 },
        { url: SFX_VARIANTS.loupe_chime[0], delaySec: 0.190, gain: 0.48, rate: 1.0 },
      ],
      undercut: [
        { url: SFX_VARIANTS.card_snap[0], delaySec: 0, gain: 0.58, rate: 1.10 },
        { url: SFX_VARIANTS.chip_clink[0], delaySec: 0.056, gain: 0.48, rate: 1.04 },
        { url: SFX_VARIANTS.mascot_bramwell[0], delaySec: 0.085, gain: 0.60, rate: 1.015 },
        { url: SFX_VARIANTS.mascot_rocco[0], delaySec: 0.195, gain: 0.58, rate: 1.0 },
      ],
      shoot_moon: [
        { url: SFX_VARIANTS.book_thump[0], delaySec: 0, gain: 0.58, rate: 0.90 },
        { url: SFX_VARIANTS.card_riffle[0], delaySec: 0.018, gain: 0.36, rate: 1.05 },
        { url: SFX_VARIANTS.mascot_bramwell[0], delaySec: 0.095, gain: 0.52, rate: 1.024 },
        { url: SFX_VARIANTS.mascot_rocco[0], delaySec: 0.215, gain: 0.54, rate: 1.025 },
        { url: SFX_VARIANTS.win_ceremony[0], delaySec: 0.335, gain: 0.50, rate: 1.0 },
      ],
      queen_spades: [
        { url: SURFACE_FOLEY_URLS.polished_slate.slap[0], delaySec: 0, gain: 0.70, rate: 0.92 },
        { url: SFX_VARIANTS.mascot_pip[0], delaySec: 0.045, gain: 0.52, rate: 0.891 },
        { url: SFX_VARIANTS.mascot_bramwell[0], delaySec: 0.125, gain: 0.68, rate: 0.734 },
      ],
      hook_win: [
        { url: SFX_VARIANTS.brass_coin[0], delaySec: 0, gain: 0.56, rate: 1.0 },
        { url: SFX_VARIANTS.chip_clink[0], delaySec: 0.036, gain: 0.48, rate: 1.02 },
        { url: SFX_VARIANTS.mascot_rocco[0], delaySec: 0.078, gain: 0.44, rate: 1.0137 },
        { url: SFX_VARIANTS.hook_win[0], delaySec: 0.115, gain: 0.52, rate: 1.0 },
      ],
      hand_win: [
        { url: SFX_VARIANTS.felt_tap[0], delaySec: 0, gain: 0.44, rate: 1.02 },
        { url: SFX_VARIANTS.scorepad_pencil[0], delaySec: 0.032, gain: 0.48, rate: 1.0 },
        { url: SFX_VARIANTS.mascot_rocco[0], delaySec: 0.090, gain: 0.44, rate: 1.025 },
        { url: SFX_VARIANTS.win_ceremony[0], delaySec: 0.145, gain: 0.52, rate: 1.0 },
      ],
    };

    for (const moment of moments) {
      const mixL = new Float64Array(44100 * 3);
      const mixR = new Float64Array(44100 * 3);
      for (const layer of stingerRecipes[moment]) {
        const full = path.join(ROOT, layer.url.replace(/^\.\//, 'public/'));
        const wav = parseStereoWavPcm(full);
        const outLen = Math.max(4, Math.floor(wav.left.length / layer.rate));
        const startIdx = Math.floor(layer.delaySec * 44100);
        for (let i = 0; i < outLen && startIdx + i < mixL.length; i += 1) {
          const srcIdx = Math.min(wav.left.length - 1, Math.floor(i * layer.rate));
          mixL[startIdx + i] += wav.left[srcIdx] * layer.gain;
          mixR[startIdx + i] += wav.right[srcIdx] * layer.gain;
        }
      }
      let peak = 0;
      for (let i = 0; i < mixL.length; i += 1) {
        peak = Math.max(peak, Math.abs(mixL[i]), Math.abs(mixR[i]));
      }
      expect(peak, `${moment} peak at full sfxVolume exceeded 0.84 (-1.5 dBFS)`).toBeLessThan(0.84);
    }

    engine.dispose();
  });

  it('6. Audio RAM Budget & Streaming Invariants: survives out-of-order 10x setWorld() races <= 14 MB, prevents phantom onerror reloads, and bookmarks >52s acoustic tracks', async () => {
    const harness = installWebAudioHarness({ sampleRate: 48000 });

    // Controlled deferred fetch to force out-of-order 30s ambience completion + heavy SFX caching
    const deferredAmbience = new Map<string, () => void>();
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url.includes('/ambience/') && !url.includes('velvet_club')) {
          return new Promise((resolve) => {
            deferredAmbience.set(url, () =>
              resolve({
                ok: true,
                arrayBuffer: async () => harness.makeDurationBytes(30.0), // 11.52 MB each at 48 kHz!
              }),
            );
          });
        }
        const dur = url.includes('velvet_club') ? 27.5 : 1.5; // Large 1.5s SFX buffers to stress LRU cap
        return Promise.resolve({
          ok: true,
          arrayBuffer: async () => harness.makeDurationBytes(dur),
        });
      }),
    );

    const engine = createAudioEngine({ ownMusicMode: false });
    await engine.unlock();

    // Verify <audio> music element started and >52s replacement acoustic track bookmarking works without %52 truncation!
    expect(harness.mediaElements.length).toBeGreaterThanOrEqual(1);
    const firstEl = harness.mediaElements[0];
    firstEl.triggerLoadedMetadata(92.0); // 92s replacement felt-piano / guitar chamber track!
    firstEl.currentTime = 74.25;

    // Switch to track 1, then back to track 0 -> must seek to 74.25s, NOT 74.25 % 52 = 22.25s!
    engine.selectTrack(1);
    engine.selectTrack(0);
    const resumedEl = harness.mediaElements.at(-1)!;
    resumedEl.triggerLoadedMetadata(92.0);
    expect(resumedEl.currentTime).toBeCloseTo(74.25, 3);

    // Enabling Own Music Mode tears down <audio> cleanly WITHOUT firing phantom onerror .wav fallback play()!
    const playCallsBeforeMute = resumedEl.playCalls;
    engine.setOwnMusicMode(true);
    await Promise.resolve();
    await Promise.resolve();
    expect(resumedEl.playCalls).toBe(playCallsBeforeMute);
    expect(resumedEl.paused).toBe(true);

    // Re-enable ambience & fire rapid unawaited world switches where stale 11.52 MB ambiences finish LAST
    engine.setOwnMusicMode(false);
    const p1 = engine.setWorld('park_bench');
    const p2 = engine.setWorld('kitchen_morning');
    const p3 = engine.setWorld('pullman_express');
    const pFinal = engine.setWorld('velvet_club');
    await pFinal;

    for (const release of deferredAmbience.values()) {
      release();
    }
    await Promise.all([p1, p2, p3]);

    // Trigger dozens of SFX across all surfaces & stingers to push past 14 MB if LRU were missing
    for (const mat of ['wood_plank', 'linen_tablecloth', 'stone_slate', 'leather_inlay', 'wool_baize'] as const) {
      await engine.playSeatedCardAction('meld', 'west', mat);
      await engine.playSeatedCardAction('sweep', 'east', mat);
    }
    await engine.playDealCascade(16, 30);
    await engine.playShowdownStinger('shoot_moon');
    await engine.playShowdownStinger('gin');
    await engine.playShowdownStinger('hook_win');

    expect(engine.getDecodedPcmBytes()).toBeLessThanOrEqual(14 * 1024 * 1024);
    engine.dispose();
  });

  it('7. saveStore Gameplay Options: persists all 5 options, normalizes malformed inputs, preserves options across bare SaveState writes & Private Mode quota errors', () => {
    const def = loadSaveState();
    expect(getGameplayOptions(def)).toEqual({
      ...DEFAULT_GAMEPLAY_OPTIONS,
      paceMultiplier: 1.0,
    });
    expect(GAME_PACE_MULTIPLIERS).toEqual({
      relaxed: 1.25,
      normal: 1.0,
      fast: 0.55,
    });
    expect(scaleMsByGamePace(400, 'relaxed')).toBe(500);
    expect(scaleMsByGamePace(400, 'normal')).toBe(400);
    expect(scaleMsByGamePace(400, 'fast')).toBe(220);
    expect(scaleMsByGamePace(-50, 'fast')).toBe(0);

    // Update all 5 options and verify round-trip persistence
    updateGameplayOptions({
      handedness: 'left',
      gamePace: 'fast',
      highlightLegalMoves: false,
      fourColorSuitMode: true,
      preferredSortMode: 'suit',
    });

    expect(getHandedness()).toBe('left');
    expect(getGamePace()).toBe('fast');
    expect(getGamePaceMultiplier()).toBe(0.55);
    expect(getHighlightLegalMoves()).toBe(false);
    expect(getFourColorSuitMode()).toBe(true);
    expect(getPreferredSortMode()).toBe('suit');

    // Regression check for Bug 6a: writing or evaluating a strict bare SaveState (omitting extended keys)
    // must NOT wipe the user's persisted gamePace / highlightLegalMoves / fourColorSuitMode / preferredSortMode!
    const current = loadSaveState();
    const strictBareSave: SaveState = {
      schemaVersion: 1,
      profile: {
        playerName: 'TableVeteran',
        handedness: current.profile.handedness,
        cameraMode: 'topdown',
        qualityTier: 'high',
        jumboIndex: true,
        autoPond: true,
      },
      audio: { ...current.audio },
      stats: { ...current.stats, gamesPlayed: 3 },
      unlockedAchievementIds: [...current.unlockedAchievementIds],
      unlockedCollectorIds: [...current.unlockedCollectorIds],
      dailyHistory: { ...current.dailyHistory },
      dailyStreak: current.dailyStreak,
    };

    writeSaveState(strictBareSave);
    expect(loadSaveState().profile.playerName).toBe('TableVeteran');
    expect(getGamePace()).toBe('fast');
    expect(getHighlightLegalMoves()).toBe(false);
    expect(getFourColorSuitMode()).toBe(true);
    expect(getPreferredSortMode()).toBe('suit');

    const dailySpec = getDailyChallengeForDate('2026-12-07');
    const afterDaily = recordDailyChallengeCompletion(
      strictBareSave,
      {
        dateKey: '2026-12-07',
        seed: dailySpec.seed,
        config: dailySpec.config,
        completed: true,
        score: 195,
        accuracyPct: 88,
        undosUsed: 0,
      },
      '2026-12-07',
    );
    expect(afterDaily.save.profile.gamePace).toBe('fast');
    expect(afterDaily.save.profile.fourColorSuitMode).toBe(true);
    expect(evaluateSaveUnlocks(strictBareSave).save.profile.preferredSortMode).toBe('suit');

    // Survives recordUniversalMatchCompletion & recordHandCompletion
    recordUniversalMatchCompletion('gin_rummy', true, 2);
    const gfState = createInitialGameState({
      rulePreset: 'club',
      playerCount: 2,
      opponents: ['barnaby'],
      difficulty: 'club',
      targetMode: 'quick',
      autoPond: true,
      worldId: 'park_bench',
      deckId: 'hoyle_heritage',
      jumboIndex: true,
      seed: 7,
    });
    recordHandCompletion(
      gfState,
      {
        handNumber: 1,
        winnerId: 'human',
        decisionAccuracyPct: 90,
        optimalCount: 4,
        totalDecisions: 4,
        undosUsed: 0,
        hookSummary: { attempted: 0, won: 0, netPoints: 0 },
        luckIndex: 5,
        playerBreakdowns: [],
      },
      'human',
    );
    expect(getGamePace()).toBe('fast');
    expect(getHighlightLegalMoves()).toBe(false);
    expect(getFourColorSuitMode()).toBe(true);
    expect(getPreferredSortMode()).toBe('suit');

    // Explicit reset via createDefaultSaveState() DOES reset back to defaults
    writeSaveState(createDefaultSaveState());
    expect(getGameplayOptions()).toEqual({
      ...DEFAULT_GAMEPLAY_OPTIONS,
      paceMultiplier: 1.0,
    });

    // Malformed localStorage payload normalizes safely
    localStorage.setItem(
      SAVE_STORAGE_KEY,
      JSON.stringify({
        profile: {
          handedness: 'diagonal',
          gamePace: 'turbo',
          highlightLegalMoves: 'yes',
          fourColorSuitMode: 123,
          preferredSortMode: 'alphabetical',
        },
      }),
    );
    expect(migrateSaveState(JSON.parse(localStorage.getItem(SAVE_STORAGE_KEY)!)).profile).toMatchObject(
      DEFAULT_GAMEPLAY_OPTIONS,
    );

    // Regression check for Bug 6b: Safari Private Mode / QuotaExceededError (localStorage exists, setItem throws)
    installLocalStorageMock({ throwOnSetItem: true });
    updateGameplayOptions({ handedness: 'left', gamePace: 'relaxed' });
    updateSaveProfile({ preferredSortMode: 'rank', fourColorSuitMode: true });
    expect(getHandedness()).toBe('left');
    expect(getGamePace()).toBe('relaxed');
    expect(getGamePaceMultiplier()).toBe(1.25);
    expect(getPreferredSortMode()).toBe('rank');
    expect(getFourColorSuitMode()).toBe(true);
  });

  it('8. Static Broadcast Audio Mix Graph (zero mid-track splice clicks) & Mobile-First BroadcastPreferences persistence + legacy gamePace sync', async () => {
    // 8a. Static Broadcast Mix Graph: all 8 bus gains & 2 transparent 20 kHz filters exist upfront at unlock()
    // with ZERO disconnect() splices when modulating tension, silence drop, Table-Cam morph, or atmosphere!
    const harness = installWebAudioHarness();
    const engine = createAudioEngine({
      musicVolume: 0.7,
      ambienceVolume: 0.6,
      sfxVolume: 0.85,
      ownMusicMode: false,
    });
    await engine.unlock();

    // Exact static bus topology created inside ensureContext() (before streaming fadeGains):
    // gains[0..7] = master, music, musicDuck, ambience, sfx, musicBroadcastGain, ambienceBroadcastGain, sfxBroadcastGain
    expect(harness.gains.length).toBeGreaterThanOrEqual(8);
    expect(harness.filters.length).toBe(2);
    const busGainsBefore = harness.gains.slice(0, 8);
    const filterCountAtUnlock = harness.filters.length;

    engine.setBroadcastTensionMix(0.85, 350);
    engine.triggerPreRevealSilenceDrop(280);
    engine.setTableCamAudioMorph(true);
    engine.syncAtmosphereAmbience({ rainIntensity: 1.7, causticPulse: 1.4 });
    engine.setTableCamAudioMorph(false);
    engine.setBroadcastTensionMix(0.0, 200);

    // Zero additional bus filters created and ZERO upstream bus disconnect() splices ever executed!
    expect(harness.filters.length).toBe(filterCountAtUnlock);
    for (const g of busGainsBefore) {
      expect(g.disconnected).toBe(false);
    }

    // Regression: tension cleared back to 0 during Own Music Mode must re-sync musicBroadcastGain back to 1.0 when Own Music turns off
    engine.setBroadcastTensionMix(0.9, 100);
    engine.setOwnMusicMode(true);
    engine.setBroadcastTensionMix(0.0, 100);
    engine.setOwnMusicMode(false);
    expect(engine.getBroadcastMixState().musicTargetGain).toBeCloseTo(1.0, 2);
    expect(engine.getBroadcastMixState().musicLowpassHz).toBe(20000);
    engine.dispose();

    // Regression: pre-context broadcast tension/atmosphere configured before AudioContext exists
    // must initialize directly onto static broadcast nodes when ensureContext() runs via play()!
    const preCtxHarness = installWebAudioHarness({ sampleRate: 16000 });
    const preCtxEngine = createAudioEngine({
      musicVolume: 0.7,
      ambienceVolume: 0.6,
      sfxVolume: 0.85,
      ownMusicMode: true,
    });
    preCtxEngine.setBroadcastTensionMix(0.95, 250);
    preCtxEngine.syncAtmosphereAmbience({ causticPulse: 1.8 });
    preCtxEngine.setOwnMusicMode(false);
    await preCtxEngine.play('ui_click');
    const initMusicBroadcastGain = preCtxHarness.gains[5];
    const initMusicBroadcastFilter = preCtxHarness.filters[0];
    const initAmbBroadcastFilter = preCtxHarness.filters[1];
    expect(initMusicBroadcastGain.gain.value).toBeCloseTo(0.4125, 3);
    expect(initMusicBroadcastFilter.frequency.value).toBeLessThanOrEqual(2100);
    // Low-sample-rate (16 kHz) Nyquist safety clamp keeps filter frequencies strictly below 8000 Hz
    expect(initAmbBroadcastFilter.frequency.value).toBeLessThan(8000);
    preCtxEngine.dispose();

    // 8b. BroadcastPreferences defaults, round-trip persistence & bidirectional gamePace <-> pacePreset sync
    expect(gamePaceToPacePreset('fast')).toBe('snappy');
    expect(gamePaceToPacePreset('normal')).toBe('broadcast');
    expect(gamePaceToPacePreset('relaxed')).toBe('cinema');
    expect(pacePresetToGamePace('snappy')).toBe('fast');
    expect(pacePresetToGamePace('broadcast')).toBe('normal');
    expect(pacePresetToGamePace('cinema')).toBe('relaxed');

    const fresh = loadSaveState();
    expect(getBroadcastPreferences(fresh)).toEqual(DEFAULT_BROADCAST_PREFERENCES);
    expect(getCameraIntensity(fresh)).toBe('balanced');
    expect(getOddsMode(fresh)).toBe('broadcast');
    expect(getPacePreset(fresh)).toBe('broadcast');
    expect(getVoiceFoleyEnabled(fresh)).toBe(true);
    expect(getVenueColdOpensEnabled(fresh)).toBe(true);

    // Legacy saves with ONLY gamePace synchronize pacePreset cleanly
    expect(migrateSaveState({ profile: { gamePace: 'fast' } }).profile).toMatchObject({
      gamePace: 'fast',
      pacePreset: 'snappy',
    });
    expect(migrateSaveState({ profile: { gamePace: 'relaxed' } }).profile).toMatchObject({
      gamePace: 'relaxed',
      pacePreset: 'cinema',
    });
    expect(migrateSaveState({ profile: { gamePace: 'classic' } }).profile).toMatchObject({
      gamePace: 'normal',
      pacePreset: 'broadcast',
    });

    // New saves with ONLY pacePreset synchronize gamePace cleanly
    expect(migrateSaveState({ profile: { pacePreset: 'snappy' } }).profile).toMatchObject({
      gamePace: 'fast',
      pacePreset: 'snappy',
    });
    expect(migrateSaveState({ profile: { pacePreset: 'cinema' } }).profile).toMatchObject({
      gamePace: 'relaxed',
      pacePreset: 'cinema',
    });

    // Updating BroadcastPreferences persists all 5 fields and synchronizes gamePace cleanly
    updateBroadcastPreferences({
      cameraIntensity: 'cinema',
      oddsMode: 'analyst',
      pacePreset: 'snappy',
      voiceFoleyEnabled: false,
      venueColdOpensEnabled: false,
    });
    expect(getCameraIntensity()).toBe('cinema');
    expect(getOddsMode()).toBe('analyst');
    expect(getPacePreset()).toBe('snappy');
    expect(getGamePace()).toBe('fast');
    expect(getGamePaceMultiplier()).toBe(0.55);
    expect(getVoiceFoleyEnabled()).toBe(false);
    expect(getVenueColdOpensEnabled()).toBe(false);

    // Returning pacePreset to default 'broadcast' re-syncs gamePace back to 'normal'
    updateBroadcastPreferences({ pacePreset: 'broadcast' });
    expect(getPacePreset()).toBe('broadcast');
    expect(getGamePace()).toBe('normal');

    // Legacy updateGameplayOptions({ gamePace: 'relaxed' }) re-syncs pacePreset to 'cinema'
    updateGameplayOptions({ gamePace: 'relaxed' });
    expect(getGamePace()).toBe('relaxed');
    expect(getPacePreset()).toBe('cinema');

    // Regression: mutating ONLY pacePreset = 'broadcast' OR ONLY gamePace = 'normal' on a loaded save
    // and calling writeSaveState(save) must honor the mutated field instead of reverting!
    updateBroadcastPreferences({ pacePreset: 'snappy' });
    const mutPresetSave = loadSaveState();
    mutPresetSave.profile.pacePreset = 'broadcast';
    writeSaveState(mutPresetSave);
    expect(getPacePreset()).toBe('broadcast');
    expect(getGamePace()).toBe('normal');

    updateGameplayOptions({ gamePace: 'fast' });
    const mutLegacyPaceSave = loadSaveState();
    mutLegacyPaceSave.profile.gamePace = 'normal';
    writeSaveState(mutLegacyPaceSave);
    expect(getGamePace()).toBe('normal');
    expect(getPacePreset()).toBe('broadcast');

    // Restore relaxed/cinema before strict bare SaveState preservation check
    updateGameplayOptions({ gamePace: 'relaxed' });

    // Strict bare SaveState write backfills and preserves all 5 BroadcastPreferences!
    const current = loadSaveState();
    const bareSave: SaveState = {
      schemaVersion: 1,
      profile: {
        playerName: 'BroadcastPro',
        handedness: 'right',
        cameraMode: 'eye_level',
        qualityTier: 'auto',
        jumboIndex: true,
        autoPond: true,
      },
      audio: { ...current.audio },
      stats: { ...current.stats },
      unlockedAchievementIds: [...current.unlockedAchievementIds],
      unlockedCollectorIds: [...current.unlockedCollectorIds],
      dailyHistory: { ...current.dailyHistory },
      dailyStreak: current.dailyStreak,
    };
    writeSaveState(bareSave);
    expect(getCameraIntensity()).toBe('cinema');
    expect(getOddsMode()).toBe('analyst');
    expect(getPacePreset()).toBe('cinema');
    expect(getGamePace()).toBe('relaxed');
    expect(getVoiceFoleyEnabled()).toBe(false);
    expect(getVenueColdOpensEnabled()).toBe(false);

    // Malformed BroadcastPreferences values normalize cleanly to defaults
    const malformed = migrateSaveState({
      profile: {
        cameraIntensity: 'shaky_cam',
        oddsMode: 'cheat_sheet',
        pacePreset: 'hyperspeed',
        voiceFoleyEnabled: 'loud',
        venueColdOpensEnabled: 0,
      },
    });
    expect(getBroadcastPreferences(malformed)).toEqual(DEFAULT_BROADCAST_PREFERENCES);
  });
});
