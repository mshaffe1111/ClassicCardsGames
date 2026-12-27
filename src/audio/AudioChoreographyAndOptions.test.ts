// @vitest-environment jsdom
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AUDIO_MANIFEST,
  CASINO_SUSPENSE_SFX_URLS,
  GRAND_SLAM_CASINO_SFX_URLS,
  MICRO_WIN_SFX_URLS,
  MUSIC_TRACKS,
  SEAT_COMPASS_PAN,
  SEAT_COMPASS_PAN_6MAX,
  NORTH_STAR_BROADCAST_SFX_URLS,
  SFX_BUS_CALIBRATION,
  SFX_VARIANTS,
  SHOWDOWN_SFX_URLS,
  STAGE13_ULTRA_SFX_URLS,
  SURFACE_FOLEY_URLS,
  TRACK_PHONE_EQ_TRIM_DB,
  VENUE_SIGNATURE_PLAYLISTS,
  VICTORY_CELEBRATION_SFX_URLS,
  WAR_ESCALATION_URLS,
  createAudioEngine,
  getAllAudioAssetUrls,
  getAllRuntimeAudioAssetUrls,
  getSeatCompassPan,
  perceptualFaderGain,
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
  gain: MockAudioParam;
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
    pauseCalls: number;
    onerror: (() => void) | null;
    triggerLoadedMetadata: (dur: number) => void;
    triggerTimeUpdate: (atSec: number) => void;
    triggerEnded: () => void;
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
    private endedListeners: Array<() => void> = [];
    private timeUpdateListeners: Array<() => void> = [];
    public pauseCalls = 0;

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
      this.pauseCalls += 1;
    }

    addEventListener(event: string, cb: () => void): void {
      if (event === 'loadedmetadata') {
        this.metadataListeners.push(cb);
      } else if (event === 'ended') {
        this.endedListeners.push(cb);
      } else if (event === 'timeupdate') {
        this.timeUpdateListeners.push(cb);
      }
    }

    triggerLoadedMetadata(dur: number): void {
      this.duration = dur;
      const list = [...this.metadataListeners];
      this.metadataListeners.length = 0;
      for (const fn of list) fn();
    }

    triggerTimeUpdate(atSec: number): void {
      this.currentTime = atSec;
      for (const fn of [...this.timeUpdateListeners]) fn();
    }

    triggerEnded(): void {
      for (const fn of [...this.endedListeners]) fn();
    }
  }

  let suspendCalls = 0;
  let resumeCalls = 0;
  let lastCtx: MockAudioContext | null = null;

  class MockAudioContext {
    public state: AudioContextState = opts?.initialState ?? 'running';
    public readonly sampleRate = sr;
    public readonly destination = {};

    constructor() {
      lastCtx = this;
    }

    get currentTime(): number {
      return currentTime;
    }

    async suspend(): Promise<void> {
      suspendCalls += 1;
      this.state = 'suspended';
    }

    async resume(): Promise<void> {
      resumeCalls += 1;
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
        gain: createMockAudioParam(0),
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
    getLifecycleStats() {
      return {
        suspendCalls,
        resumeCalls,
        ctxState: lastCtx?.state ?? null,
      };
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
  if (!fullPath.toLowerCase().endsWith('.wav')) {
    const raw = execFileSync(
      'ffmpeg',
      ['-v', 'error', '-i', fullPath, '-ar', '44100', '-ac', '2', '-f', 's16le', 'pipe:1'],
      { maxBuffer: 16 * 1024 * 1024 },
    );
    const frames = Math.floor(raw.length / 4);
    const left = new Float64Array(frames);
    const right = new Float64Array(frames);
    for (let i = 0; i < frames; i += 1) {
      const p = i * 4;
      left[i] = raw.readInt16LE(p) / 32768;
      right[i] = raw.readInt16LE(p + 2) / 32768;
    }
    return { sr: 44100, left, right };
  }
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

  it('1. Manifest & Multi-Genre Jukebox Invariants: 14 subtle real-instrument multi-genre tracks, zero casino-cheese slop, all runtime & WAV assets exist on disk', () => {
    const bannedCheeseTerms = /\b(macleod|showband|game-show|casino|airhorn|edm|dubstep)\b/i;

    expect(MUSIC_TRACKS.length).toBeGreaterThanOrEqual(12);
    const genres = new Set<string>();
    for (const track of MUSIC_TRACKS) {
      expect(track.title).not.toMatch(bannedCheeseTerms);
      expect(track.subtitle).not.toMatch(bannedCheeseTerms);
      expect(track.genre.length).toBeGreaterThan(2);
      genres.add(track.genre);
      expect(track.bpm).toBeGreaterThanOrEqual(56);
      expect(track.bpm).toBeLessThanOrEqual(110);
      expect(track.ensemble).toBeDefined();
    }
    expect(genres.size).toBeGreaterThanOrEqual(7);

    expect(resolveSurfaceAudioTag('wood_plank')).toBe('wood_plank');
    expect(resolveSurfaceAudioTag('linen_tablecloth')).toBe('linen_tablecloth');
    expect(resolveSurfaceAudioTag('stone_slate')).toBe('polished_slate');
    expect(resolveSurfaceAudioTag('polished_slate')).toBe('polished_slate');
    expect(resolveSurfaceAudioTag('leather_inlay')).toBe('leather_inlay');
    expect(resolveSurfaceAudioTag('wool_baize')).toBe('wool_felt');
    expect(resolveSurfaceAudioTag('wool_felt')).toBe('wool_felt');
    expect(resolveSurfaceAudioTag('toString', 'linen_tablecloth')).toBe('linen_tablecloth');
    expect(resolveSurfaceAudioTag(null, 'leather_inlay')).toBe('leather_inlay');

    for (const url of getAllAudioAssetUrls()) {
      const full = path.join(ROOT, url.replace(/^\.\//, 'public/'));
      expect(fs.existsSync(full), `Missing audio asset ${url}`).toBe(true);
    }
    for (const url of getAllRuntimeAudioAssetUrls()) {
      const full = path.join(ROOT, url.replace(/^\.\//, 'public/'));
      expect(fs.existsSync(full), `Missing runtime audio asset ${url}`).toBe(true);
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

    // 52-card deal caps cleanly at crisp 3-source ceiling (1 riffle + 1 directional slide + 1 settle -> <= 7–8 total active nodes!)
    await engine.playDealCascade(52, 40);
    expect(harness.sources.length).toBeGreaterThanOrEqual(3);
    expect(harness.sources.length).toBeLessThanOrEqual(4);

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

    // Skip the 11 static engine bus GainNodes (master, music, musicDuck, ambience, sfx,
    // musicBroadcastGain, ambienceBroadcastGain, sfxBroadcastGain, ambienceDuck, tensionBus, foleyRoomSendBus).
    // Stage 8 purged dead voiceBusGain, so slice(11) now holds the exact 3 cascade voice gains!
    const voiceGains = firstBatchGains.slice(11);
    expect(voiceGains.length).toBeGreaterThanOrEqual(3);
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

    // First 6 filters are static broadcast/mobile mix filters wired in ensureContext()
    // ([0..1] = 20 kHz broadcast lowpasses, [2] = 135 Hz music HPF, [3] = 2.2 kHz vocal pocket EQ,
    //  [4] = 120 Hz ambience HPF, [5] = 3.8 kHz phone-safe SFX warmth high-shelf);
    // the 3 voice filters on invalid-tap reject are warm, non-harsh lowpass filters <= 1350 Hz
    expect(harness.filters.length).toBe(9);
    for (const busFilter of harness.filters.slice(0, 2)) {
      expect(busFilter.type).toBe('lowpass');
      const busHz = busFilter.frequency.calls[0]?.value ?? busFilter.frequency.value;
      expect(busHz).toBe(20000);
    }
    const rejectFilters = harness.filters.slice(6);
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
      'hand_loss',
    ];

    for (const moment of moments) {
      const before = harness.sources.length;
      await engine.playShowdownStinger(moment);
      const created = harness.sources.slice(before);
      const minExpected = moment === 'shoot_moon' || moment === 'queen_spades' ? 2 : 3;
      expect(created.length, `Stinger ${moment} should layer >= ${minExpected} buffers`).toBeGreaterThanOrEqual(minExpected);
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

    // Real on-disk stereo PCM summation audit across all 8 stingers at full sfxVolume
    const stingerRecipes: Record<
      ShowdownStingerMoment,
      Array<{ url: string; delaySec: number; gain: number; rate: number }>
    > = {
      war_tie: [
        { url: SURFACE_FOLEY_URLS.wood_plank.slap[0], delaySec: 0, gain: 0.62, rate: 0.97 },
        { url: SURFACE_FOLEY_URLS.leather_inlay.slap[0], delaySec: 0.026, gain: 0.60, rate: 1.02 },
        { url: SFX_VARIANTS.brass_coin[0], delaySec: 0.058, gain: 0.44, rate: 1.0 },
        { url: SHOWDOWN_SFX_URLS.war_tie, delaySec: 0.095, gain: 0.72, rate: 1.0 },
      ],
      gin: [
        { url: SFX_VARIANTS.book_thump[0], delaySec: 0, gain: 0.58, rate: 1.03 },
        { url: SFX_VARIANTS.chip_clink[0], delaySec: 0.024, gain: 0.44, rate: 1.06 },
        { url: SHOWDOWN_SFX_URLS.gin, delaySec: 0.062, gain: 0.76, rate: 1.0 },
      ],
      undercut: [
        { url: SFX_VARIANTS.card_snap[0], delaySec: 0, gain: 0.58, rate: 1.08 },
        { url: SFX_VARIANTS.chip_clink[0], delaySec: 0.048, gain: 0.48, rate: 1.04 },
        { url: SHOWDOWN_SFX_URLS.undercut, delaySec: 0.082, gain: 0.74, rate: 1.0 },
      ],
      shoot_moon: [
        { url: SFX_VARIANTS.book_thump[0], delaySec: 0, gain: 0.56, rate: 0.94 },
        { url: SFX_VARIANTS.card_riffle[0], delaySec: 0.022, gain: 0.36, rate: 1.05 },
        { url: SFX_VARIANTS.cap_fanfare[0], delaySec: 0.135, gain: 0.74, rate: 1.0 },
      ],
      queen_spades: [
        { url: SURFACE_FOLEY_URLS.polished_slate.slap[0], delaySec: 0, gain: 0.66, rate: 0.94 },
        { url: SFX_VARIANTS.card_snap[0], delaySec: 0.018, gain: 0.42, rate: 0.92 },
        { url: MICRO_WIN_SFX_URLS.qspade, delaySec: 0.042, gain: 0.78, rate: 1.0 },
      ],
      hook_win: [
        { url: SFX_VARIANTS.brass_coin[0], delaySec: 0, gain: 0.54, rate: 1.0 },
        { url: SFX_VARIANTS.chip_clink[0], delaySec: 0.036, gain: 0.46, rate: 1.02 },
        { url: SFX_VARIANTS.hook_win[0], delaySec: 0.082, gain: 0.72, rate: 1.0 },
      ],
      hand_win: [
        { url: SFX_VARIANTS.felt_tap[0], delaySec: 0, gain: 0.44, rate: 1.02 },
        { url: SFX_VARIANTS.scorepad_pencil[0], delaySec: 0.032, gain: 0.46, rate: 1.0 },
        { url: SFX_VARIANTS.win_ceremony[0], delaySec: 0.090, gain: 0.78, rate: 1.0 },
      ],
      match_win: [
        { url: SFX_VARIANTS.felt_tap[0], delaySec: 0, gain: 0.44, rate: 1.02 },
        { url: SFX_VARIANTS.scorepad_pencil[0], delaySec: 0.032, gain: 0.46, rate: 1.0 },
        { url: SFX_VARIANTS.win_ceremony[0], delaySec: 0.090, gain: 0.88, rate: 1.0 },
      ],
      hand_push: [
        { url: SFX_VARIANTS.felt_tap[0], delaySec: 0, gain: 0.40, rate: 0.98 },
        { url: SFX_VARIANTS.hook_call[0], delaySec: 0.045, gain: 0.80, rate: 1.0 },
      ],
      hand_loss: [
        { url: SFX_VARIANTS.felt_tap[0], delaySec: 0, gain: 0.40, rate: 0.90 },
        { url: SFX_VARIANTS.card_slide[0], delaySec: 0.036, gain: 0.34, rate: 0.94 },
        { url: SHOWDOWN_SFX_URLS.hand_loss, delaySec: 0.080, gain: 0.76, rate: 1.0 },
      ],
      match_loss: [
        { url: SFX_VARIANTS.felt_tap[0], delaySec: 0, gain: 0.40, rate: 0.90 },
        { url: SFX_VARIANTS.card_slide[0], delaySec: 0.036, gain: 0.34, rate: 0.94 },
        { url: SHOWDOWN_SFX_URLS.hand_loss, delaySec: 0.080, gain: 0.84, rate: 0.96 },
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
  }, 20_000);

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
        if (url.includes('/music/')) {
          return Promise.resolve({
            ok: true,
            arrayBuffer: async () => harness.makeDurationBytes(92.0), // 92s replacement acoustic track!
          });
        }
        const dur = url.includes('velvet_club') ? 27.5 : 1.5; // Large 1.5s SFX buffers to stress LRU cap
        return Promise.resolve({
          ok: true,
          arrayBuffer: async () => harness.makeDurationBytes(dur),
        });
      }),
    );

    const flushAsync = async (turns = 8) => {
      for (let i = 0; i < turns; i += 1) await Promise.resolve();
    };
    const engine = createAudioEngine({ ownMusicMode: false });
    await engine.unlock();
    await flushAsync();

    // Stage 5 (#4 Mobile Never-Stopping Music): ZERO <audio> elements created (immune to mobile Chrome NotAllowedError!);
    // plays directly through unlocked WebAudio AudioBufferSourceNode & bookmarks >52s tracks accurately without %52 truncation!
    expect(harness.mediaElements.length).toBe(0);
    harness.advanceTime(74.25);
    expect(engine.getTrackBookmarkSec(0)).toBeCloseTo(74.25, 2);

    // Switch to track 1, then back to track 0 -> must resume at 74.25s, NOT 74.25 % 52 = 22.25s!
    engine.selectTrack(1);
    await flushAsync();
    engine.selectTrack(0);
    await flushAsync();
    expect(engine.getTrackBookmarkSec(0)).toBeCloseTo(74.25, 2);
    const resumedMusicSrc = [...harness.sources]
      .reverse()
      .find((s) => s.loop && (s.buffer?.duration ?? 0) > 60);
    expect(resumedMusicSrc?.startArgs[0]?.[1]).toBeCloseTo(74.25, 2);

    // Enabling Own Music Mode stops music cleanly with 0 <audio> elements and 0 music RAM leaked into bufferCache!
    engine.setOwnMusicMode(true);
    await flushAsync();
    expect(engine.getSnapshot().isMusicPlaying).toBe(false);
    expect(harness.mediaElements.length).toBe(0);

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
    // gains[0..10] = master, music, musicDuck, ambience, sfx, musicBroadcastGain, ambienceBroadcastGain, sfxBroadcastGain, ambienceDuck, tensionBus, foleyRoomSendBus
    // filters[0..5] = musicBroadcastFilter, ambienceBroadcastFilter, musicMobileHpf, musicVocalPocketEq, ambienceMobileHpf, sfxWarmthFilter
    expect(harness.gains.length).toBeGreaterThanOrEqual(11);
    expect(harness.filters.length).toBe(6);
    const busGainsBefore = harness.gains.slice(0, 11);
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

    // Regression: setting musicVolume = 0 must silence tensionBusGain (0.0000 leak even under high tension!)
    const tensionBusGain = harness.gains[9];
    engine.applySettings({ musicVolume: 0 });
    engine.setBroadcastTensionMix(0.92, 120);
    await Promise.resolve();
    expect(tensionBusGain.gain.calls.at(-1)?.value).toBe(0);
    engine.applySettings({ musicVolume: 0.7 });
    engine.setBroadcastTensionMix(0.0, 100);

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
    // Stage 5 (#6): Restrained Casino tension keeps music warm & open (>= 0.78 gain, never crushed to -8 dB / 1800 Hz mud!)
    expect(initMusicBroadcastGain.gain.value).toBeCloseTo(0.79, 2);
    // Low-sample-rate (16 kHz) Nyquist safety clamp keeps filter frequencies strictly below 8000 Hz
    expect(initMusicBroadcastFilter.frequency.value).toBeLessThan(8000);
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
    expect(getVoiceFoleyEnabled(fresh)).toBe(false);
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

  it('9. $29.99 Prestige Audio Hooks: War 1-2-3-FLIP & Royal spoils, Micro-Wins, Decoy Fiddles, Hand/Lobby Fan Scrub, Menu UI Foley, Camaraderie Chain, 6-Max Panning & Pullman Rail Pass', async () => {
    vi.useFakeTimers();
    const harness = installWebAudioHarness();
    const engine = createAudioEngine({
      musicVolume: 0.65,
      ambienceVolume: 0.55,
      sfxVolume: 0.9,
      ownMusicMode: false,
    });
    await engine.unlock();

    expect(SEAT_COMPASS_PAN_6MAX.sw).toBe(-0.44);
    expect(SEAT_COMPASS_PAN_6MAX.nw).toBe(-0.26);
    expect(SEAT_COMPASS_PAN_6MAX.ne).toBe(0.26);
    expect(SEAT_COMPASS_PAN_6MAX.se).toBe(0.44);
    expect(getSeatCompassPan('sw')).toBe(-0.44);
    expect(getSeatCompassPan('se')).toBe(0.44);

    // Anti-stale WebAudio continuous radio auto-advance smoothly crossfades Track 1 -> Track 2 before tail fade with 0 <audio> elements!
    for (let i = 0; i < 8; i += 1) await Promise.resolve();
    expect(engine.isTrackAutoAdvanceEnabled()).toBe(true);
    expect(engine.getCurrentTrack().id).toBe('track_01');
    expect(harness.mediaElements.length).toBe(0);
    await vi.advanceTimersByTimeAsync(51_000);
    for (let i = 0; i < 8; i += 1) await Promise.resolve();
    expect(engine.getCurrentTrack().id).toBe('track_02');

    // War 1-2-3-FLIP + Royal spoils ascending reveal
    const s0 = harness.sources.length;
    await engine.playWarEscalationStep(1, 1);
    await engine.playWarEscalationStep(2, 1);
    await engine.playWarEscalationStep(3, 2);
    await engine.playWarEscalationStep('flip', 2);
    await engine.playWarSpoilsRoyalReveal(0, 2, false);
    await engine.playWarSpoilsRoyalReveal(1, 2, true);
    expect(harness.sources.length).toBeGreaterThanOrEqual(s0 + 7);

    // All 6 game micro-win celebrations
    const s1 = harness.sources.length;
    for (const kind of [
      'old_maid_pair',
      'go_fish_book',
      'gin_meld_lock',
      'hearts_broken',
      'qspade',
      'crazy_eight_wild',
    ] as const) {
      await engine.playMicroWinCelebration(kind, { seatCompass: 'north', streak: 2 });
    }
    expect(harness.sources.length).toBeGreaterThanOrEqual(s1 + 6);

    // Rival decoy card-fiddle whisper (seat-panned + debounced)
    const s2 = harness.sources.length;
    await engine.playRivalDecoyFiddle('west', 'mochi');
    expect(harness.sources.length).toBe(s2 + 1);
    expect(harness.panners.at(-1)?.pan.calls.find((c) => c.method === 'setValueAtTime')?.value).toBeCloseTo(-0.32, 4);

    // Portrait thumb hand-fan scrub + Start Screen lobby fan tick + Menu UI foley
    const s3 = harness.sources.length;
    await engine.playHandFanScrub(2, 13, 0.8);
    vi.advanceTimersByTime(30);
    await engine.playLobbyFanTick(4, 6);
    await engine.playMenuUiFoley('tray_open');
    await engine.playMenuUiFoley('tray_close');
    await engine.playMenuUiFoley('toggle_snap');
    await engine.playMenuUiFoley('chip_splash');
    expect(harness.sources.length).toBeGreaterThanOrEqual(s3 + 6);

    // Stage 4 Zero-Voice Contract: camaraderie vocal chain is a strict silent no-op (0 voice sources scheduled!)
    const s4 = harness.sources.length;
    engine.playCamaraderieReactionChain([
      { mascotId: 'barnaby', mood: 'cheer', seatCompass: 'north', delayMs: 0 },
      { mascotId: 'mochi', mood: 'sly', seatCompass: 'west', delayMs: 100 },
      { mascotId: 'pip', mood: 'shock', seatCompass: 'east', delayMs: 750 },
    ]);
    await vi.advanceTimersByTimeAsync(1100);
    expect(harness.sources.length).toBe(s4);

    // Pullman Express Doppler rail pass fires when ambience active, and strictly zero-leaks in Own Music Mode
    const s5 = harness.sources.length;
    await engine.triggerPullmanRailPass({ direction: 1, intensity01: 0.7 });
    expect(harness.sources.length).toBe(s5 + 1);

    engine.setOwnMusicMode(true);
    const s6 = harness.sources.length;
    engine.setBroadcastTensionMix(0.95, 200);
    await engine.triggerPullmanRailPass({ direction: -1, intensity01: 0.9 });
    expect(harness.sources.length).toBe(s6);

    // Classic War pot-sweep (scales 2..10 cards), Won->Draw pile recycle riffle, & 2-tier player chat send
    const s7 = harness.sources.length;
    await engine.playWarPotSweep(8, 'south');
    await engine.playWarPileRecycle('north');
    await engine.playPlayerChatSend('bold');
    await engine.playPlayerChatSend('friendly');
    expect(harness.sources.length).toBeGreaterThanOrEqual(s7 + 12);

    engine.dispose();
    vi.useRealTimers();
  });

  it('10. Mobile Hardening: Sync Hot-Path SFX (<15ms), Anti-Stack Cooldowns, Non-Pumping Duck Hold & Animal Voice-Steal', async () => {
    vi.useFakeTimers();
    const harness = installWebAudioHarness();
    const engine = createAudioEngine({
      musicVolume: 0.7,
      ambienceVolume: 0.5,
      sfxVolume: 0.9,
      ownMusicMode: false,
    });
    await engine.unlock();

    // Hot-path <15ms sync trigger once cached in LRU
    await engine.play('ui_click');
    const beforeHot = harness.sources.length;
    const p = engine.play('ui_click');
    expect(harness.sources.length).toBe(beforeHot + 1);
    await p;

    // Anti-stack dedupe on rapid duplicate micro-win of same kind (<180ms):
    // 1st go_fish_book layers 4 tactile voices (2 card_slide + book_thump + rotating accent); 2nd duplicate adds 0!
    const beforeDup = harness.sources.length;
    await engine.playMicroWinCelebration('go_fish_book', { seatCompass: 'north' });
    const afterFirstBook = harness.sources.length;
    expect(afterFirstBook).toBeGreaterThanOrEqual(beforeDup + 3);
    await engine.playMicroWinCelebration('go_fish_book', { seatCompass: 'north' });
    expect(harness.sources.length).toBe(afterFirstBook);

    // Non-pumping duck hold: Stage 7 hand_win duck (0.48) stays smooth & un-yanked when a pure-foley micro-win follows!
    const duckBus = harness.gains[2];
    const duckCallsBefore = duckBus.gain.calls.length;
    await engine.playShowdownStinger('hand_win');
    harness.advanceTime(0.15);
    await engine.playMicroWinCelebration('old_maid_pair', { seatCompass: 'north' });
    const recentDuckRamps = duckBus.gain.calls
      .slice(duckCallsBefore)
      .filter((c) => c.method === 'linearRampToValueAtTime' && (c.value ?? 1) < 0.99);
    expect(recentDuckRamps.length).toBeGreaterThanOrEqual(1);
    expect(recentDuckRamps.at(-1)?.value).toBeLessThanOrEqual(0.50);

    // Consecutive card/chip foley hits alternate ±micro-pitch playbackRate (zero identical back-to-back repeats)
    const foleySrcBefore = harness.sources.length;
    await engine.play('chip_bet_single');
    await engine.play('chip_bet_single');
    const chipRates = harness.sources.slice(foleySrcBefore).map((s) => s.playbackRate.value);
    expect(chipRates.length).toBeGreaterThanOrEqual(2);
    expect(chipRates[0]).not.toBeCloseTo(chipRates[1], 4);
    expect((chipRates[0] - 1) * (chipRates[1] - 1)).toBeLessThan(0);

    // Stage 8 Permanent Zero-Voice Contract: AUDIO_MANIFEST.animalVoices is empty & playAnimalVocal fetches ZERO URLs!
    expect(Object.keys(AUDIO_MANIFEST.animalVoices)).toHaveLength(0);
    const fetchedUrls: string[] = [];
    const origFetch = globalThis.fetch;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        fetchedUrls.push(String(url));
        return (origFetch as (u: string) => Promise<Response>)(url);
      }),
    );
    const bagEngine = createAudioEngine({ sfxVolume: 0.9, ownMusicMode: true });
    await bagEngine.unlock();
    for (let i = 0; i < 3; i += 1) {
      vi.advanceTimersByTime(220);
      await bagEngine.playAnimalVocal('pip', 'shock', 'east');
    }
    expect(fetchedUrls.filter((u) => u.includes('voice_'))).toHaveLength(0);
    bagEngine.dispose();

    // Classic War pot-sweep (scales 2..10 cards), Won->Draw pile recycle riffle, & 2-tier player chat send
    const s7 = harness.sources.length;
    await engine.playWarPotSweep(8, 'south');
    await engine.playWarPileRecycle('north');
    await engine.playPlayerChatSend('bold');
    await engine.playPlayerChatSend('friendly');
    expect(harness.sources.length).toBeGreaterThanOrEqual(s7 + 12);

    engine.dispose();
    vi.useRealTimers();
  });

  it('11. Texas Holdem Poker & Casino Blackjack 10-event foley suite: manifest coverage, round-robin anti-repetition, broadcast ducking, and Own Music Mode 0.0000 leak', async () => {
    const harness = installWebAudioHarness();
    const fetchedUrls: string[] = [];
    const origFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      fetchedUrls.push(String(input));
      return {
        ok: true,
        arrayBuffer: async () => new ArrayBuffer(128),
      } as unknown as Response;
    }) as typeof fetch;

    try {
      const casinoEvents = [
        'chip_bet_single',
        'chip_stack_push',
        'chip_all_in_shove',
        'chip_pot_sweep',
        'poker_check_tap',
        'poker_hole_squeeze',
        'poker_muck_fold',
        'blackjack_shoe_slide',
        'blackjack_natural_21',
        'blackjack_dealer_bust',
      ] as const;

      const runtimeUrls = new Set(getAllRuntimeAudioAssetUrls());
      for (const ev of casinoEvents) {
        const variants = SFX_VARIANTS[ev];
        expect(variants.length, `${ev} must map to >=1 SFX asset`).toBeGreaterThanOrEqual(1);
        for (const u of variants) {
          expect(runtimeUrls.has(u), `${u} must be registered in getAllRuntimeAudioAssetUrls()`).toBe(true);
        }
      }

      const engine = createAudioEngine({
        musicVolume: 0.58,
        ambienceVolume: 0.36,
        sfxVolume: 0.52,
        ownMusicMode: false,
      });
      await engine.unlock();
      await engine.setWorld('velvet_club');

      const musicGain = harness.gains[1];
      const duckBus = harness.gains[2];
      const ambGain = harness.gains[3];
      const tensionGain = harness.gains[9];
      const beforeSrc = harness.sources.length;
      for (const ev of casinoEvents) {
        harness.advanceTime(3.0);
        await engine.play(ev);
      }
      // Trigger round-robin 2nd variants on high-frequency poker/blackjack actions
      await engine.play('chip_bet_single');
      await engine.play('poker_check_tap');
      await engine.play('blackjack_shoe_slide');
      expect(harness.sources.length).toBeGreaterThanOrEqual(beforeSrc + casinoEvents.length + 3);

      // Confirm round-robin fetched distinct _02 variants
      expect(fetchedUrls.some((u) => u.includes('chip_bet_single_02.mp3'))).toBe(true);
      expect(fetchedUrls.some((u) => u.includes('poker_check_tap_02.mp3'))).toBe(true);
      expect(fetchedUrls.some((u) => u.includes('blackjack_shoe_slide_02.mp3'))).toBe(true);

      // Confirm non-pumping Stage 3 music ducking on Natural 21 (0.36), All-In (0.72), and gentle tactile pocket on Dealer Bust (0.78)
      const duckValues = duckBus.gain.calls
        .filter((c) => c.method === 'linearRampToValueAtTime' && (c.value ?? 1) < 0.99)
        .map((c) => c.value ?? 1);
      expect(duckValues.some((v) => v <= 0.38)).toBe(true);
      expect(duckValues.some((v) => v >= 0.68 && v <= 0.75)).toBe(true);
      expect(duckValues.some((v) => v >= 0.75 && v <= 0.82)).toBe(true);

      // Confirm 6-Max Poker SeatCompass6Max stereo panning via PlaySfxOptions.seatCompass
      expect(getSeatCompassPan('west_near')).toBeCloseTo(-0.44, 2);
      expect(getSeatCompassPan('west_far')).toBeCloseTo(-0.26, 2);
      expect(getSeatCompassPan('north')).toBe(0);
      expect(getSeatCompassPan('east_far')).toBeCloseTo(0.26, 2);
      expect(getSeatCompassPan('east_near')).toBeCloseTo(0.44, 2);
      const pannersBefore = harness.panners.length;
      await engine.play('poker_check_tap', { seatCompass: 'west_near' });
      await engine.play('chip_stack_push', { seatCompass: 'east_far' });
      const newPanValues = harness.panners
        .slice(pannersBefore)
        .map((p) => p.pan.calls.at(-1)?.value ?? p.pan.value);
      expect(newPanValues).toContain(-0.44);
      expect(newPanValues).toContain(0.26);

      // Own Music Mode 0.0000 zero-leak guarantee across all 10 Poker & Blackjack cues
      engine.setOwnMusicMode(true);
      const duckCallsBeforeOwn = duckBus.gain.calls.length;
      for (const ev of casinoEvents) {
        await engine.play(ev);
      }
      expect(musicGain.gain.calls.at(-1)?.value).toBe(0);
      expect(ambGain.gain.calls.at(-1)?.value).toBe(0);
      expect(tensionGain.gain.calls.at(-1)?.value).toBe(0);
      const ownSnap = engine.getSnapshot();
      expect(ownSnap.isMusicPlaying).toBe(false);
      expect(ownSnap.isAmbiencePlaying).toBe(false);
      const ownMusicDuckLeaks = duckBus.gain.calls
        .slice(duckCallsBeforeOwn)
        .filter((c) => c.method === 'linearRampToValueAtTime' && (c.value ?? 1) < 0.99);
      expect(ownMusicDuckLeaks.length).toBe(0);

      engine.dispose();
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('12. AAA Poker & Blackjack Cinema Elevation: All-In Room-Hush, River Sweat, Dealer Peek, Flop 1..2..3 ascending micro-pitch, Shoe Hit escalation & Own Music 0.0000 leak', async () => {
    const harness = installWebAudioHarness();
    const fetchedUrls: string[] = [];
    const origFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      fetchedUrls.push(String(input));
      return {
        ok: true,
        arrayBuffer: async () => new ArrayBuffer(128),
      } as unknown as Response;
    }) as typeof fetch;

    try {
      const runtimeUrls = new Set(getAllRuntimeAudioAssetUrls());
      for (const u of Object.values(CASINO_SUSPENSE_SFX_URLS)) {
        if (u) expect(runtimeUrls.has(u), `${u} must be in getAllRuntimeAudioAssetUrls()`).toBe(true);
      }

      const engine = createAudioEngine({
        musicVolume: 0.58,
        ambienceVolume: 0.36,
        sfxVolume: 0.52,
        ownMusicMode: false,
      });
      await engine.unlock();
      await engine.setWorld('velvet_club');

      const musicGain = harness.gains[1];
      const duckBus = harness.gains[2];
      const ambGain = harness.gains[3];
      const tensionGain = harness.gains[9];

      // 1. Stage 7 Zero-Action-Music Mandate: setCasinoSuspenseMode adjusts broadcast tension gently
      // WITHOUT loading screechy violin `poker_all_in_runout.mp3` / `poker_river_sweat.mp3`!
      await engine.setCasinoSuspenseMode('poker_all_in_runout');
      expect(engine.getBroadcastMixState().tensionLevel01).toBeCloseTo(0.92, 2);
      expect(fetchedUrls.some((u) => u.includes('poker_all_in_runout.mp3'))).toBe(false);

      // 2. Sequential Flop 1..2..3: sweeps -0.24 -> 0 -> +0.24 stereo pan with ascending micro-pitch!
      const srcBeforeFlop = harness.sources.length;
      const panBeforeFlop = harness.panners.length;
      await engine.playPokerFlopCascade(160);
      const flopPans = harness.panners
        .slice(panBeforeFlop)
        .map((p) => p.pan.calls.at(-1)?.value ?? p.pan.value);
      expect(flopPans).toContain(-0.24);
      expect(flopPans).toContain(0);
      expect(flopPans).toContain(0.24);
      const flopRates = harness.sources.slice(srcBeforeFlop).map((s) => s.playbackRate.value);
      expect(Math.max(...flopRates)).toBeGreaterThan(Math.min(...flopRates) + 0.05);

      // 3. River Street Reveal (with 220ms vacuum silence drop) + zero suspense drone leaks!
      harness.advanceTime(4.0);
      await engine.setCasinoSuspenseMode('poker_river_sweat');
      expect(fetchedUrls.some((u) => u.includes('poker_river_sweat.mp3'))).toBe(false);
      await engine.playPokerStreetReveal('river', true);
      expect(engine.getBroadcastMixState().silenceDropActive).toBe(true);
      await engine.setCasinoSuspenseMode('none');
      expect(engine.getBroadcastMixState().tensionLevel01).toBe(0);

      // 4. Blackjack Dealer Peek stays silent + Escalating Shoe Hits (0..2) across 6-Max seat compass
      harness.advanceTime(2.0);
      await engine.setCasinoSuspenseMode('blackjack_dealer_peek_suspense');
      expect(fetchedUrls.some((u) => u.includes('blackjack_dealer_peek_suspense.mp3'))).toBe(false);

      const srcBeforeHits = harness.sources.length;
      await engine.playBlackjackShoeHit(0, 'west_near');
      await engine.playBlackjackShoeHit(1, 'north');
      await engine.playBlackjackShoeHit(2, 'east_near');
      const hitRates = harness.sources.slice(srcBeforeHits).map((s) => s.playbackRate.value);
      expect(hitRates.length).toBe(6); // Stage 10: 3 shoe pan-sweep slides + 3 felt-landing snaps!
      expect(hitRates[4]).toBeGreaterThan(hitRates[0] + 0.02);

      // 5. Own Music Mode 0.0000 zero-leak across ALL cinema tension/reveal APIs
      engine.setOwnMusicMode(true);
      const duckBeforeOwn = duckBus.gain.calls.length;
      await engine.setCasinoSuspenseMode('poker_all_in_runout');
      await engine.playPokerFlopCascade(150);
      await engine.playPokerStreetReveal('river', true);
      await engine.setCasinoSuspenseMode('blackjack_dealer_peek_suspense');
      await engine.playBlackjackShoeHit(1, 'west_far');
      await engine.setCasinoSuspenseMode('none');

      expect(musicGain.gain.calls.at(-1)?.value).toBe(0);
      expect(ambGain.gain.calls.at(-1)?.value).toBe(0);
      expect(tensionGain.gain.calls.at(-1)?.value).toBe(0);
      expect(engine.getBroadcastMixState().silenceDropActive).toBe(false);
      const ownDuckLeaks = duckBus.gain.calls
        .slice(duckBeforeOwn)
        .filter((c) => c.method === 'linearRampToValueAtTime' && (c.value ?? 1) < 0.99);
      expect(ownDuckLeaks.length).toBe(0);

      engine.dispose();
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('13. Grand-Slam Open-Debate Casino Suite: Stare-Down tells (incl. Sunny tail-thump), 0->180->320ms All-In drop, 0.86 squeeze snap, 0.88 chip-drag detent, Acoustic Chip Tell, Card Guard, Flash Bluff, Dealer Bust chorus & 0.0000 Own Music leak', async () => {
    vi.useFakeTimers();
    const harness = installWebAudioHarness();
    const fetchedUrls: string[] = [];
    const origFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      fetchedUrls.push(String(input));
      return {
        ok: true,
        arrayBuffer: async () => new ArrayBuffer(128),
      } as unknown as Response;
    }) as typeof fetch;

    try {
      const runtimeUrls = new Set(getAllRuntimeAudioAssetUrls());
      expect(runtimeUrls.has(GRAND_SLAM_CASINO_SFX_URLS.staredownHeartbeat)).toBe(true);
      expect(runtimeUrls.has(GRAND_SLAM_CASINO_SFX_URLS.chipAllInDetent)).toBe(true);
      expect(runtimeUrls.has(GRAND_SLAM_CASINO_SFX_URLS.pokerRabbitHunt)).toBe(true);
      for (const u of [
        ...GRAND_SLAM_CASINO_SFX_URLS.bluffTells,
        ...GRAND_SLAM_CASINO_SFX_URLS.monsterTells,
        ...GRAND_SLAM_CASINO_SFX_URLS.chipDragTicks,
      ]) {
        expect(runtimeUrls.has(u), `${u} must be registered`).toBe(true);
      }

      const engine = createAudioEngine({
        musicVolume: 0.58,
        ambienceVolume: 0.36,
        sfxVolume: 0.52,
        ownMusicMode: false,
      });
      await engine.unlock();
      await engine.setWorld('velvet_club');

      // 1. Stare-Down: Biometric heartbeat playbackRate (1.00 calm monster vs 1.08 nervous bluff), zero 52-vs-67 BPM tension_pulse flamming, Pullman ambience hush <= 0.50 & Sunny tail_thump at 480ms!
      const ambDuckGain = harness.gains[8];
      const ambDuckBeforeStare = ambDuckGain.gain.calls.length;
      const srcBeforeCalm = harness.sources.length;
      const fetchedBeforeCalm = fetchedUrls.length;
      await engine.startStareDown({ seatCompass: 'west_near', tellKind: 'calm_monster', mascotId: 'clover' });
      expect(fetchedUrls.slice(fetchedBeforeCalm).some((u) => u.includes('poker_staredown_heartbeat.mp3'))).toBe(true);
      expect(fetchedUrls.slice(fetchedBeforeCalm).some((u) => u.includes('tension_pulse.mp3'))).toBe(false);
      const stareAmbDucks = ambDuckGain.gain.calls
        .slice(ambDuckBeforeStare)
        .filter((c) => c.method === 'linearRampToValueAtTime' && (c.value ?? 1) <= 0.50);
      expect(stareAmbDucks.length).toBeGreaterThan(0);
      const calmHbRate = harness.sources.slice(srcBeforeCalm).find((s) => s.loop)?.playbackRate.value;
      expect(calmHbRate).toBeCloseTo(1.0, 2);
      vi.advanceTimersByTime(500);
      await Promise.resolve();
      await Promise.resolve();
      expect(fetchedUrls.some((u) => u.includes('tail_thump.mp3'))).toBe(true);
      engine.stopStareDown();

      const srcBeforeBluff = harness.sources.length;
      await engine.startStareDown({ seatCompass: 'east_near', tellKind: 'nervous_bluff', mascotId: 'barnaby' });
      const bluffHbRate = harness.sources.slice(srcBeforeBluff).find((s) => s.loop)?.playbackRate.value;
      expect(bluffHbRate).toBeCloseTo(1.08, 2);
      engine.stopStareDown();

      // 1B. Stage 7 Zero-Action-Music Mandate: playAllInThreeBeatDrop fires crisp physical clay chip shove ONLY
      // (ZERO action-movie string `poker_all_in_runout.mp3` & ZERO jarring radio-muffling vacuum drop!)
      const fetchedBeforeDrop = fetchedUrls.length;
      const srcBeforeDrop = harness.sources.length;
      await engine.playAllInThreeBeatDrop('east_near');
      expect(harness.sources.length).toBeGreaterThan(srcBeforeDrop);
      expect(fetchedUrls.slice(fetchedBeforeDrop).some((u) => u.includes('chip_all_in_shove.mp3'))).toBe(true);
      expect(fetchedUrls.slice(fetchedBeforeDrop).some((u) => u.includes('poker_all_in_runout.mp3'))).toBe(false);

      // 2. Continuous 3D Card Squeeze: rising grains -> exact 0.86 readability reveal snap!
      await engine.updateCardSqueezeProgress(0.25, 0.5, 'poker_hole');
      vi.advanceTimersByTime(60);
      await engine.updateCardSqueezeProgress(0.65, 0.7, 'poker_hole');
      vi.advanceTimersByTime(60);
      const beforeSnap = fetchedUrls.length;
      await engine.updateCardSqueezeProgress(0.87, 0.6, 'poker_hole');
      expect(fetchedUrls.slice(beforeSnap).some((u) => u.includes('card_snap'))).toBe(true);
      engine.endCardSqueeze();

      // 3. 3D Bet-Scrub Ladder + Explicit Caliper `isNotchSnap` + 0.88 ALL-IN Detent Lock + Mechanical Back-Off Un-Latch!
      expect(runtimeUrls.has('./audio/sfx/tell_bluff_chair_shift_02.mp3')).toBe(true);
      expect(runtimeUrls.has('./audio/sfx/tell_bluff_nervous_fidget_02.mp3')).toBe(true);
      expect(runtimeUrls.has('./audio/sfx/tell_monster_calm_breath_02.mp3')).toBe(true);
      await engine.playBetScrubTick(0.25);
      // Explicit magnetic caliper notch snap bypasses 36ms drag throttle & adds brass caliper kiss!
      const srcBeforeNotch = harness.sources.length;
      await engine.playBetScrubTick(0.33, false, undefined, true);
      expect(harness.sources.length).toBeGreaterThanOrEqual(srcBeforeNotch + 2);
      vi.advanceTimersByTime(45);
      await engine.playBetScrubTick(0.90, true);
      expect(fetchedUrls.some((u) => u.includes('chip_all_in_detent.mp3'))).toBe(true);
      // Pulling back off All-In (< 0.82) fires soft descending mechanical un-latch click (~0.78 rate)!
      const srcBeforeUnlatch = harness.sources.length;
      await engine.playBetScrubTick(0.60, false);
      const unlatchRates = harness.sources.slice(srcBeforeUnlatch).map((s) => s.playbackRate.value);
      expect(unlatchRates.some((r) => r < 0.85)).toBe(true);

      // 4. Acoustic Chip Tell (sloppy bluff adds loose stray chip ticks!) + Hand Upgrade Glint + Cut Card + 21+3 + Flash Bluff + Dealer Bust Chorus
      const srcBeforeTell = harness.sources.length;
      await engine.playChipBetWithTell('stack', 0.85, 'east_near');
      expect(harness.sources.length).toBeGreaterThanOrEqual(srcBeforeTell + 3);
      await engine.playPokerHandUpgradeGlint(2);
      await engine.playPokerRabbitHuntReveal();
      await engine.playEquitySwingTick(true);
      await engine.playBlackjackCutCardFlick();
      // Cross-API anti-double-fire guards: cut-card (400ms), dealer-bust (500ms), All-In runout (900ms), hole-squeeze during live squeeze!
      const srcBeforeCutDup = harness.sources.length;
      await engine.playBlackjackCutCardFlick();
      expect(harness.sources.length).toBe(srcBeforeCutDup);

      const srcBeforeAllInDup = harness.sources.length;
      await engine.setCasinoSuspenseMode('poker_all_in_runout');
      expect(harness.sources.length).toBe(srcBeforeAllInDup);

      await engine.updateCardSqueezeProgress(0.35, 0.5, 'poker_hole');
      const srcBeforeSqDup = harness.sources.length;
      await engine.play('poker_hole_squeeze');
      expect(harness.sources.length).toBe(srcBeforeSqDup);
      engine.endCardSqueeze();

      await engine.playBlackjackSideBetWin(10);
      // Stage 4 Zero-Voice Contract: flash bluff reveal fetches ZERO voice_* URLs!
      const before6MaxBluff = fetchedUrls.length;
      await engine.playFlashBluffReveal(5);
      vi.advanceTimersByTime(1150);
      await Promise.resolve();
      await Promise.resolve();
      const gaspFetches = fetchedUrls.slice(before6MaxBluff).filter((u) => u.includes('voice_'));
      expect(gaspFetches.length).toBe(0);
      await engine.playBlackjackDealerBustTableCelebrate([{ mascotId: 'clover', seatCompass: 'east_near' }], true);
      const srcBeforeBustDup = harness.sources.length;
      await engine.play('blackjack_dealer_bust');
      expect(harness.sources.length).toBe(srcBeforeBustDup);
      expect(fetchedUrls.some((u) => u.includes('poker_rabbit_hunt.mp3'))).toBe(true);

      // 5. Table Heat Tier & Pot Gravity Mix + Own Music Mode 0.0000 zero-leak
      engine.setTableHeatTier(3);
      engine.setPotGravityMix(24, true);
      expect(engine.getBroadcastMixState().musicTargetGain).toBeLessThan(0.90);

      engine.setOwnMusicMode(true);
      const musicGain = harness.gains[1];
      const duckBus = harness.gains[2];
      const ambGain = harness.gains[3];
      const tensionGain = harness.gains[9];
      const duckBeforeOwn = duckBus.gain.calls.length;
      await engine.playAllInThreeBeatDrop('east_near');
      await engine.startStareDown({ seatCompass: 'west_near', tellKind: 'nervous_bluff', mascotId: 'barnaby' });
      vi.advanceTimersByTime(600);
      await engine.updateCardSqueezeProgress(0.55, 0.5, 'poker_river');
      engine.setTableHeatTier(2);
      engine.setPotGravityMix(30, true);
      engine.stopStareDown();

      expect(musicGain.gain.calls.at(-1)?.value).toBe(0);
      expect(ambGain.gain.calls.at(-1)?.value).toBe(0);
      expect(tensionGain.gain.calls.at(-1)?.value).toBe(0);
      const ownLeaks = duckBus.gain.calls
        .slice(duckBeforeOwn)
        .filter((c) => c.method === 'linearRampToValueAtTime' && (c.value ?? 1) < 0.99);
      expect(ownLeaks.length).toBe(0);

      engine.dispose();
    } finally {
      globalThis.fetch = origFetch;
      vi.useRealTimers();
    }
  });

  it('14. Sprint E Real-Phone Runtime Hardening: visibility/pagehide/blur suspend-resume, spam polyphony voice stealing, perceptual faders, Mute/OwnMusic/Chimes toggles & 1400ms pre-end crossfade', async () => {
    vi.useFakeTimers();
    const harness = installWebAudioHarness({ withMediaElementSource: true });
    let hiddenFlag = false;
    const origHiddenDesc = Object.getOwnPropertyDescriptor(document, 'hidden');
    Object.defineProperty(document, 'hidden', {
      configurable: true,
      get: () => hiddenFlag,
    });

    try {
      const engine = createAudioEngine({
        musicVolume: 0.58,
        ambienceVolume: 0.36,
        sfxVolume: 0.52,
        ownMusicMode: false,
        partnerChimes: true,
      });
      await engine.unlock();
      for (let i = 0; i < 8; i += 1) await Promise.resolve();

      // 14A. Real-Phone backgrounding (`blur` + `visibilitychange(hidden)` + `pagehide`) immediately suspends
      //      AudioContext (ZERO ghost music/ambience on lock screen!) with ZERO <audio> elements, then triple
      //      foreground (`focus` + `visibilitychange(visible)` + `pageshow`) resumes ONCE without spawning a 2nd music deck!
      expect(harness.mediaElements.length).toBe(0);
      expect(engine.getSnapshot().isMusicPlaying).toBe(true);
      const sourcesBeforeHide = harness.sources.length;

      hiddenFlag = true;
      window.dispatchEvent(new Event('blur'));
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('pagehide'));
      for (let i = 0; i < 4; i += 1) await Promise.resolve();
      expect(harness.getLifecycleStats().suspendCalls).toBe(1);
      expect(harness.getLifecycleStats().ctxState).toBe('suspended');

      // Rapid triple foreground events must NOT double-start 2 music nodes!
      hiddenFlag = false;
      window.dispatchEvent(new Event('focus'));
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('pageshow'));
      for (let i = 0; i < 8; i += 1) await Promise.resolve();
      expect(harness.mediaElements.length).toBe(0);
      expect(harness.getLifecycleStats().ctxState).toBe('running');
      expect(harness.sources.length).toBe(sourcesBeforeHide);
      expect(engine.getSnapshot().isMusicPlaying).toBe(true);

      // 14B. WebAudio continuous radio crossfade advances cleanly ONCE from track_01 -> track_02 before tail fade with 0 <audio> calls!
      await vi.advanceTimersByTimeAsync(51_000);
      for (let i = 0; i < 8; i += 1) await Promise.resolve();
      expect(harness.mediaElements.length).toBe(0);
      expect(engine.getSnapshot().currentTrack.id).toBe(MUSIC_TRACKS[1].id);

      // 14C. Rapid-tap mobile spam protection: spamming 12 rapid card/chip taps steals oldest voices
      //      (same-event cap <= 3, global cap <= 10, mascot chimes <= 1, animal voices <= 2) with zero clipping!
      const srcBeforeSpam = harness.sources.length;
      for (let i = 0; i < 8; i += 1) {
        harness.advanceTime(0.005);
        await engine.play('card_snap');
      }
      for (let i = 0; i < 6; i += 1) {
        harness.advanceTime(0.005);
        await engine.play('chip_bet_single');
      }
      const spamSources = harness.sources.slice(srcBeforeSpam);
      const stolenSpamSources = spamSources.filter((s) => s.stopArgs.length > 0);
      // 8 card_snap (>3) + 6 chip_bet_single (>3) = at least 8 voice-steal stop() calls cleanly enforced!
      expect(stolenSpamSources.length).toBeGreaterThanOrEqual(8);

      // Rapid mascot chime calls enforce <= 1 simultaneous chime
      const chimeSrcBefore = harness.sources.length;
      await engine.playMascotChime('vesper', 'west');
      vi.advanceTimersByTime(4600);
      await engine.playMascotChime('peacock', 'east');
      const stoppedChimes = harness.sources.slice(chimeSrcBefore).filter((s) => s.stopArgs.length > 0);
      expect(stoppedChimes.length).toBeGreaterThanOrEqual(1);

      // 14D. Perceptual power-curve volume faders (0% === exact silence, 10-30% smooth usable taper)
      expect(perceptualFaderGain(0)).toBe(0);
      expect(perceptualFaderGain(0.0005)).toBe(0);
      expect(perceptualFaderGain(0.1)).toBeGreaterThan(0.02);
      expect(perceptualFaderGain(0.1)).toBeLessThan(0.04);
      expect(perceptualFaderGain(0.2)).toBeGreaterThan(perceptualFaderGain(0.1));
      expect(perceptualFaderGain(0.2)).toBeLessThan(0.10);
      expect(perceptualFaderGain(0.3)).toBeLessThan(0.18);
      expect(perceptualFaderGain(1)).toBe(1);

      const musicGain = harness.gains[1];
      const ambGain = harness.gains[3];
      const sfxGain = harness.gains[4];
      engine.applySettings({ musicVolume: 0, ambienceVolume: 0, sfxVolume: 0 });
      expect(musicGain.gain.calls.at(-1)?.value).toBe(0);
      expect(ambGain.gain.calls.at(-1)?.value).toBe(0);
      expect(sfxGain.gain.calls.at(-1)?.value).toBe(0);

      engine.applySettings({ musicVolume: 0.2, ambienceVolume: 0.2, sfxVolume: 0.2 });
      expect(musicGain.gain.calls.at(-1)?.value).toBeCloseTo(perceptualFaderGain(0.2), 3);
      expect(ambGain.gain.calls.at(-1)?.value).toBeCloseTo(perceptualFaderGain(0.2) * 0.78, 3);
      expect(sfxGain.gain.calls.at(-1)?.value).toBeCloseTo(perceptualFaderGain(0.2) * SFX_BUS_CALIBRATION, 3);
      expect(SFX_BUS_CALIBRATION).toBeLessThanOrEqual(0.22);

      // 14E. Edge-case permutation: Own Music -> Chimes Off -> Mute -> Chimes On -> Unmute -> Own Music Off
      //      never leaks music during Own Music Mode AND restores BOTH music & ambience cleanly afterward!
      engine.applySettings({ musicVolume: 0.58, ambienceVolume: 0.36, sfxVolume: 0.52 });
      engine.setOwnMusicMode(true);
      expect(musicGain.gain.calls.at(-1)?.value).toBe(0);
      expect(ambGain.gain.calls.at(-1)?.value).toBe(0);
      engine.applySettings({ partnerChimes: false });
      engine.setMasterMuted(true);
      engine.applySettings({ partnerChimes: true });
      engine.setMasterMuted(false);
      // Still in Own Music Mode: leak MUST remain strictly 0.0000!
      expect(musicGain.gain.calls.at(-1)?.value).toBe(0);
      expect(ambGain.gain.calls.at(-1)?.value).toBe(0);
      expect(engine.getSnapshot().isMusicPlaying).toBe(false);
      expect(engine.getSnapshot().isAmbiencePlaying).toBe(false);

      // Exiting Own Music Mode cleanly restores both music & venue ambience!
      engine.setOwnMusicMode(false);
      await vi.advanceTimersByTimeAsync(20);
      expect(musicGain.gain.calls.at(-1)?.value).toBeCloseTo(perceptualFaderGain(0.58), 3);
      expect(ambGain.gain.calls.at(-1)?.value).toBeCloseTo(perceptualFaderGain(0.36) * 0.78, 3);
      expect(engine.getSnapshot().isMusicPlaying).toBe(true);
      expect(engine.getSnapshot().isAmbiencePlaying).toBe(true);

      engine.dispose();
    } finally {
      if (origHiddenDesc) {
        Object.defineProperty(document, 'hidden', origHiddenDesc);
      }
      vi.useRealTimers();
    }
  });

  it('15. North Star Sweep 0 Contract: full-bandwidth runtime EQ, zero-GC live VO RMS lip-sync/waveform by mascotId & seatId, discrete BPM heartbeat, 200ms pre-reveal silence drop, broadcast stingers, studio crowd toggle & universal Win/Loss/Push ceremonies', async () => {
    vi.useFakeTimers();
    try {
      const harness = installWebAudioHarness({ sampleRate: 48000 });
      const fetchedUrls: string[] = [];
      vi.stubGlobal(
        'fetch',
        vi.fn((url: string) => {
          fetchedUrls.push(String(url));
          return Promise.resolve({
            ok: true,
            arrayBuffer: async () => harness.makeDurationBytes(0.65),
          });
        }),
      );

      const engine = createAudioEngine({
        ownMusicMode: false,
        musicVolume: 0.62,
        ambienceVolume: 0.4,
        sfxVolume: 0.72,
        partnerChimes: true,
      });
      await engine.unlock();

      // 15A. Full-bandwidth un-choked runtime bus filters (no more 135 Hz bass chop or -4.2 dB @ 3.8 kHz muffle!)
      const musicHpf = harness.filters[2];
      const ambHpf = harness.filters[4];
      const sfxWarmth = harness.filters[5];
      expect(musicHpf.type).toBe('highpass');
      expect(ambHpf.type).toBe('highpass');
      expect(sfxWarmth.type).toBe('highshelf');
      expect(musicHpf.frequency.value).toBeLessThanOrEqual(55);
      expect(ambHpf.frequency.value).toBeLessThanOrEqual(55);
      expect(sfxWarmth.frequency.value).toBeGreaterThanOrEqual(9000);
      expect(sfxWarmth.gain.value).toBeGreaterThanOrEqual(-1.5);

      // 15B. Stage 8 Permanent Zero-Voice DSP Purge: playAnimalVocal is a silent no-op & allocates 0 voice DSP nodes!
      expect(engine.getActiveVocalEnvelope()).toBe(0);
      await engine.playAnimalVocal('vesper', 'smug', 'north');
      harness.advanceTime(0.18);
      expect(engine.getActiveVocalEnvelope('vesper')).toBe(0);
      expect(engine.getActiveVocalEnvelope('north')).toBe(0);
      expect(fetchedUrls.some((u) => u.includes('voice_'))).toBe(false);

      // 15C. Discrete acoustic BPM-synced heartbeat scheduler (zero chipmunk pitch-warping, 0.0000 Own Music leak!)
      const srcBeforeHb = harness.sources.length;
      engine.setBroadcastTensionMix(0.92, 180, 140);
      await vi.advanceTimersByTimeAsync(1100);
      const hbSources = harness.sources.slice(srcBeforeHb);
      expect(hbSources.length).toBeGreaterThanOrEqual(2);
      // PlaybackRate stays near natural 1.0 (not chipmunk 140/66 = 2.12x!)
      expect(hbSources[0].playbackRate.value).toBeLessThan(1.15);

      // Own Music Mode immediately kills BPM heartbeat & keeps 0.0000 leak
      engine.setOwnMusicMode(true);
      const srcDuringOwnMusic = harness.sources.length;
      engine.setTensionHeartbeatBpm(148, 'poker_allin');
      await vi.advanceTimersByTimeAsync(1000);
      expect(harness.sources.length).toBe(srcDuringOwnMusic);
      engine.setOwnMusicMode(false);
      engine.setTensionHeartbeatBpm(null);

      // 15D. 200ms pre-reveal silence drop dips music/ambience broadcast bus & rebounds cleanly
      const musicBroadcastGain = harness.gains[5];
      engine.triggerPreRevealSilenceDrop(200);
      const dipCall = musicBroadcastGain.gain.calls.at(-1);
      expect(dipCall?.value).toBeLessThanOrEqual(0.05);
      await vi.advanceTimersByTimeAsync(240);
      const reboundCall = musicBroadcastGain.gain.calls.at(-1);
      expect(reboundCall?.value).toBeGreaterThan(0.35);

      // 15E. Broadcast split-screen stingers & studio crowd toggle
      const srcBeforeBroadcast = harness.sources.length;
      await engine.playBroadcastSplitScreenStinger('poker_allin');
      await engine.playBroadcastCrowdReaction('gasp', 0.85);
      expect(harness.sources.length).toBeGreaterThan(srcBeforeBroadcast);

      engine.setStudioCrowdEnabled(false);
      expect(engine.isStudioCrowdEnabled()).toBe(false);
      const srcCrowdOff = harness.sources.length;
      await engine.playBroadcastCrowdReaction('applause', 1.0);
      expect(harness.sources.length).toBe(srcCrowdOff);
      // Verify studioCrowdEnabled=false hydrates automatically on a fresh AudioEngine boot before Settings is opened!
      const rebooted = createAudioEngine({ sfxVolume: 0.8, partnerChimes: true });
      expect(rebooted.isStudioCrowdEnabled()).toBe(false);
      rebooted.dispose();
      engine.setStudioCrowdEnabled(true);
      expect(engine.isStudioCrowdEnabled()).toBe(true);
      // Stage 4 decoupling: Studio Crowd remains independently active even when partnerChimes is OFF!
      const crowdWithChimesOff = createAudioEngine({ sfxVolume: 0.8, partnerChimes: false });
      expect(crowdWithChimesOff.isStudioCrowdEnabled()).toBe(true);
      crowdWithChimesOff.dispose();

      // 15F. Universal Win / Loss / Push / Match ceremonies (push NEVER fires hand_loss!)
      fetchedUrls.length = 0;
      await engine.playHandOutcomeSting('push_hand');
      expect(fetchedUrls.some((u) => u.includes('hand_loss'))).toBe(false);
      expect(fetchedUrls.some((u) => u.includes('hand_push') || u.includes('hook_call'))).toBe(true);

      vi.advanceTimersByTime(300);
      fetchedUrls.length = 0;
      await engine.playHandOutcomeSting('win_match');
      expect(fetchedUrls.some((u) => u.includes('win_ceremony'))).toBe(true);

      vi.advanceTimersByTime(300);
      fetchedUrls.length = 0;
      await engine.playShowdownStinger('match_loss');
      expect(fetchedUrls.some((u) => u.includes('hand_loss'))).toBe(true);

      engine.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it('16. North Star Broadcast Manifest 1-to-1 Disk Integrity & Go Fish Ask Stinger Wiring', async () => {
    const allRuntimeUrls = new Set(getAllRuntimeAudioAssetUrls());
    const nsUrls = Object.values(NORTH_STAR_BROADCAST_SFX_URLS);
    expect(nsUrls.length).toBe(16);

    const audioRoot = path.resolve(process.cwd(), 'public');
    for (const u of nsUrls) {
      expect(allRuntimeUrls.has(u)).toBe(true);
      const diskPath = path.join(audioRoot, u.replace(/^\.\//, ''));
      expect(fs.existsSync(diskPath)).toBe(true);
      expect(fs.statSync(diskPath).size).toBeGreaterThan(2048);
    }

    // Zero orphaned or missing files between getAllRuntimeAudioAssetUrls() and public/audio/**
    const diskRel = new Set<string>();
    const walk = (dir: string): void => {
      for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, ent.name);
        if (ent.isDirectory()) walk(full);
        else diskRel.add('./' + path.relative(audioRoot, full).split(path.sep).join('/'));
      }
    };
    walk(path.join(audioRoot, 'audio'));
    const missing = [...allRuntimeUrls].filter((u) => !diskRel.has(u));
    const orphans = [...diskRel].filter((u) => !allRuntimeUrls.has(u));
    expect(missing).toEqual([]);
    expect(orphans).toEqual([]);

    // Verify gofish_ask resolves cleanly to quiet physical felt_tap (ZERO legacy action brass/ask sting!)
    const harness = installWebAudioHarness({ sampleRate: 48000 });
    const fetched: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        fetched.push(String(url));
        return Promise.resolve({
          ok: true,
          arrayBuffer: async () => harness.makeDurationBytes(0.55),
        });
      }),
    );
    const engine = createAudioEngine({ sfxVolume: 0.8, ownMusicMode: false });
    await engine.unlock();
    await engine.playBroadcastSplitScreenStinger('gofish_ask');
    expect(fetched.some((u) => u.includes('felt_tap'))).toBe(true);
    expect(fetched.some((u) => u.includes('tv_ask_sting.mp3'))).toBe(false);
    engine.dispose();
  });

  it('17. Phase-2 Spoken Character Calls, Voice Chatter (Full/Sparse/Off), 0-deg Iso vs Overhead Mix, Zero-Clone & Single-Speaker Hardening', async () => {
    vi.useFakeTimers();
    try {
      const harness = installWebAudioHarness({ sampleRate: 48000 });
      const fetched: string[] = [];
      vi.stubGlobal(
        'fetch',
        vi.fn((url: string) => {
          fetched.push(String(url));
          return Promise.resolve({
            ok: true,
            arrayBuffer: async () => harness.makeDurationBytes(0.85),
          });
        }),
      );
      localStorage.removeItem('the_classics_voice_chatter_v1');

      const engine = createAudioEngine({ sfxVolume: 0.85, musicVolume: 0.5, ownMusicMode: false });
      await engine.unlock();

      // 17A. Stage 8 Permanent Zero-Voice Contract: playSpokenCall & playAnimalVocal are strict silent no-ops!
      fetched.length = 0;
      await engine.playSpokenCall('barnaby', 'raise', 'west');
      await engine.playSpokenCall('vesper', 'gofish_fish', 'north');
      await engine.playAnimalVocal('bramwell', 'cheer', 'east');
      expect(fetched.some((u) => u.includes('voice_'))).toBe(false);
      expect(fetched.length).toBe(0);

      // 0-deg Iso-Cam & Overhead Felt still adjust camera perspective mix cleanly without loading any voice!
      fetched.length = 0;
      engine.setCameraPerspectiveMix('iso_0deg', {
        seatOrId: 'north',
        mascotId: 'vesper',
        thinkingTier: 'tank',
        preActionThinkMs: 2100,
      });
      await Promise.resolve();
      expect(engine.getCameraAudioPerspective()).toBe('iso_0deg');
      expect(fetched.some((u) => u.includes('voice_'))).toBe(false);

      engine.setCameraPerspectiveMix('overhead_felt', { transitionMs: 90 });
      expect(engine.getCameraAudioPerspective()).toBe('overhead_felt');
      expect(engine.getBroadcastMixState().sfxTargetGain).toBeGreaterThan(1.0);

      // 17C. Disk & Manifest Permanent Zero-Voice Anti-Regression: ZERO voice_*.mp3 files on disk or in manifest!
      const sfxDir = path.resolve(process.cwd(), 'public', 'audio', 'sfx');
      const voiceFiles = fs.readdirSync(sfxDir).filter((f) => f.startsWith('voice_'));
      expect(voiceFiles).toHaveLength(0);
      expect(getAllRuntimeAudioAssetUrls().some((u) => u.includes('voice_'))).toBe(false);

      engine.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it('18. Stage 8 Bus Hygiene: dead Stage-4 voice DSP nodes purged, calibrated SFX bus, gentle music ducking & tensionBus suspense Own-Music zero-leak', async () => {
    vi.useFakeTimers();
    try {
      const harness = installWebAudioHarness({ sampleRate: 48000 });
      const fetched: string[] = [];
      vi.stubGlobal(
        'fetch',
        vi.fn((url: string) => {
          fetched.push(String(url));
          return Promise.resolve({
            ok: true,
            arrayBuffer: async () => harness.makeDurationBytes(0.9),
          });
        }),
      );

      const engine = createAudioEngine({
        musicVolume: 0.58,
        ambienceVolume: 0.36,
        sfxVolume: 0.52,
        ownMusicMode: false,
        partnerChimes: true,
      });
      await engine.unlock();

      // 18A. Stage 8 Zero-Voice DSP Purge: sfxGain calibrated cleanly at gains[4] with ZERO dead voiceBus/analyser nodes!
      const sfxGain = harness.gains[4];
      const duckBus = harness.gains[2];
      const sfxDefaultVal = sfxGain.gain.calls.at(-1)?.value ?? 0;
      expect(sfxDefaultVal).toBeCloseTo(perceptualFaderGain(0.52) * SFX_BUS_CALIBRATION, 4);
      expect(harness.gains.length).toBeLessThanOrEqual(13);

      // 18B. Stage 4 Zero-Voice: playAnimalVocal is no-op (zero ducking, zero fetches) & mascot chime plays cleanly!
      fetched.length = 0;
      await engine.playAnimalVocal('vesper', 'smug', 'north');
      expect(fetched).toHaveLength(0);
      expect(engine.getActiveVocalEnvelope('vesper')).toBe(0);

      vi.advanceTimersByTime(800);
      await engine.playMascotChime('vesper', 'north');
      expect(fetched.some((u) => u.includes('mascot_vesper'))).toBe(true);
      const chimeDuckVals = duckBus.gain.calls
        .filter((c) => c.method === 'linearRampToValueAtTime' && (c.value ?? 1) < 0.99)
        .map((c) => c.value ?? 1);
      if (chimeDuckVals.length > 0) {
        expect(Math.min(...chimeDuckVals)).toBeGreaterThanOrEqual(0.60);
      }

      // 18C. Zero-Voice envelope stays strictly 0 regardless of sfxVolume
      engine.applySettings({ sfxVolume: 0.15 });
      await engine.playAnimalVocal('barnaby', 'cheer', 'west');
      harness.advanceTime(0.15);
      expect(engine.getActiveVocalEnvelope('barnaby')).toBe(0);

      // 18D. Musical suspense stems strictly skip playback & keep 0.0000 leak in Own Music Mode
      engine.applySettings({ sfxVolume: 0.52 });
      engine.setOwnMusicMode(true);
      fetched.length = 0;
      await engine.setCasinoSuspenseMode('poker_all_in_runout');
      await engine.setCasinoSuspenseMode('poker_river_sweat');
      await engine.setCasinoSuspenseMode('blackjack_dealer_peek_suspense');
      expect(fetched.some((u) => u.includes('poker_all_in_runout') || u.includes('poker_river_sweat'))).toBe(false);
      expect(harness.gains[9].gain.calls.at(-1)?.value).toBe(0);

      // 18E. iso_0deg no longer aggressively cuts music to 0.86 (stays >= 0.94 when neutral!)
      await engine.setCasinoSuspenseMode('none');
      engine.setOwnMusicMode(false);
      engine.setCameraPerspectiveMix('iso_0deg', { transitionMs: 100 });
      expect(engine.getBroadcastMixState().musicTargetGain).toBeGreaterThanOrEqual(0.94);

      engine.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it('19. Stage 4 4-Network Live-TV Broadcast Packaging Suite, Style Routing, Fight-Night War Bell, Alternating Victory Fanfares & Venue-Signature Track Pairing', async () => {
    vi.useFakeTimers();
    try {
      const harness = installWebAudioHarness({ sampleRate: 48000 });
      const fetched: string[] = [];
      vi.stubGlobal(
        'fetch',
        vi.fn((url: string) => {
          fetched.push(String(url));
          return Promise.resolve({
            ok: true,
            arrayBuffer: async () => harness.makeDurationBytes(1.2),
          });
        }),
      );

      const engine = createAudioEngine({ sfxVolume: 0.8, musicVolume: 0.58, ownMusicMode: false });
      await engine.unlock();

      // 19A. Stage 7 Zero-Action-Music Mandate: playBroadcastChannelIdent is permanently silenced (ZERO brass bumpers!)
      fetched.length = 0;
      engine.setBroadcastStyle('championship_wsop');
      await engine.playBroadcastChannelIdent();
      engine.setBroadcastStyle('grand_slam_invitational');
      await engine.playBroadcastChannelIdent();
      engine.setBroadcastStyle('late_night_cinema');
      await engine.playBroadcastChannelIdent();
      expect(fetched).toHaveLength(0);

      // 19B. Stage 12 physical duel flip on war_clash + silent wipes/replays/risers + crisp lower-third tick
      fetched.length = 0;
      await engine.playBroadcastSplitScreenStinger('war_clash');
      expect(fetched.some((u) => u.includes('war_flip_impact.mp3'))).toBe(true);
      expect(fetched.some((u) => u.includes('tv_fight_bell_clash.mp3'))).toBe(false);

      // Stage 5 (#1 Kill Light-Flash Wipe Sound): playBroadcastWipe() is a clean silent no-op!
      await engine.playBroadcastWipe();
      expect(fetched.some((u) => u.includes('tv_broadcast_wipe.mp3'))).toBe(false);

      await engine.playBroadcastLowerThirdTick();
      expect(fetched.some((u) => u.includes('tv_lower_third_tick.mp3'))).toBe(true);

      fetched.length = 0;
      await engine.playBroadcastDramaMoment('instant_replay_worthy');
      await engine.playBroadcastDramaticRiser();
      expect(fetched).toHaveLength(0);

      // Dramatic riser strictly skips in Own Music Mode (0.0000 leak!)
      engine.setOwnMusicMode(true);
      vi.advanceTimersByTime(700);
      fetched.length = 0;
      await engine.playBroadcastDramaticRiser();
      expect(fetched.some((u) => u.includes('tv_dramatic_riser.mp3'))).toBe(false);

      // 19C. 3-take rotating victory fanfares (win_ceremony -> win_ceremony_02 -> win_ceremony_03) + venue-signature track pairing
      engine.setOwnMusicMode(false);
      engine.setBroadcastStyle('championship_wsop');
      fetched.length = 0;
      await engine.playShowdownStinger('hand_win');
      vi.advanceTimersByTime(500);
      await engine.playShowdownStinger('hand_win');
      vi.advanceTimersByTime(500);
      await engine.playShowdownStinger('hand_win');
      expect(fetched.some((u) => u.includes('win_ceremony.mp3'))).toBe(true);
      expect(fetched.some((u) => u.includes('win_ceremony_02.mp3'))).toBe(true);
      expect(fetched.some((u) => u.includes('win_ceremony_03.mp3'))).toBe(true);

      expect(engine.getVenueSignatureTrackIndex('park_bench')).toBe(8);
      expect(engine.getVenueSignatureTrackIndex('velvet_club')).toBe(1);
      expect(engine.getVenueSignatureTrackIndex('aquarium_slate')).toBe(2);
      expect(engine.getVenueSignatureTrackIndex('conservatory_hearth')).toBe(4);
      expect(engine.getVenueSignatureTrackIndex('pullman_express')).toBe(10);
      expect(engine.selectVenueSignatureTrack('velvet_club').id).toBe('track_02');
      expect(engine.selectVenueSignatureTrack('park_bench').id).toBe('track_09');

      // 19D. Eclectic All-Genre Anti-Repeat Rotation: NO two consecutive tracks share the same genre family!
      for (let i = 0; i < MUSIC_TRACKS.length; i += 1) {
        const nextIdx = engine.pickNextCrossGenreTrackIndex(i);
        expect(nextIdx).not.toBe(i);
        expect(engine.getTrackGenreFamily(nextIdx)).not.toBe(engine.getTrackGenreFamily(i));
      }

      // 19E. Stage 8 Single Canonical Broadcast Style ('championship_wsop') normalizes legacy style arguments cleanly!
      engine.setBroadcastStyle('late_night_cinema');
      expect(engine.getBroadcastStyle()).toBe('championship_wsop');
      vi.advanceTimersByTime(200);
      await engine.playBroadcastWipe('late_night_cinema');
      vi.advanceTimersByTime(200);
      await engine.playBroadcastLowerThirdTick('grand_slam_invitational');
      fetched.length = 0;
      await engine.playBroadcastInstantReplaySting('upset_alert');
      expect(fetched).toHaveLength(0);

      // 19F. Auto 6-Venue 6-Genre switching inside setWorld() respects manual user pinning AND Own Music Mode!
      const venueEngine = createAudioEngine();
      await venueEngine.unlock();
      await venueEngine.setWorld('aquarium_slate');
      expect(venueEngine.getCurrentTrack().id).toBe('track_03'); // '80s Yacht Rock
      await venueEngine.setWorld('park_bench');
      expect(venueEngine.getCurrentTrack().id).toBe('track_09'); // '60s Oldies
      await venueEngine.setWorld('velvet_club');
      expect(venueEngine.getCurrentTrack().id).toBe('track_02'); // Smooth R&B
      await venueEngine.setWorld('conservatory_hearth');
      expect(venueEngine.getCurrentTrack().id).toBe('track_05'); // Slow Rock
      await venueEngine.setWorld('pullman_express');
      expect(venueEngine.getCurrentTrack().id).toBe('track_11'); // Elevator Lounge
      // Manual station pin must override subsequent room switches
      venueEngine.selectTrack(3); // '80s New Wave
      await venueEngine.setWorld('park_bench');
      expect(venueEngine.getCurrentTrack().id).toBe('track_04');
      venueEngine.dispose();

      // 19G. Stage 7 Zero-Action-Music victory routing: ALL styles rotate strictly across warm cozy `win_ceremony*`!
      const styleWinEngine = createAudioEngine();
      await styleWinEngine.unlock();
      fetched.length = 0;
      styleWinEngine.setBroadcastStyle('grand_slam_invitational');
      await styleWinEngine.playShowdownStinger('match_win');
      expect(fetched.some((u) => u.includes('win_ceremony'))).toBe(true);
      expect(fetched.some((u) => u.includes('tv_match_point_crest.mp3'))).toBe(false);

      vi.advanceTimersByTime(500);
      fetched.length = 0;
      styleWinEngine.setBroadcastStyle('late_night_cinema');
      await styleWinEngine.playShowdownStinger('hand_win');
      expect(fetched.some((u) => u.includes('win_ceremony'))).toBe(true);
      expect(fetched.some((u) => u.includes('tv_bumper_noir.mp3'))).toBe(false);

      styleWinEngine.setTableHeatTier(2);
      styleWinEngine.setOwnMusicMode(true);
      styleWinEngine.setTableHeatTier(3);
      expect(styleWinEngine.getSettings().ownMusicMode).toBe(true);
      styleWinEngine.dispose();

      // 19H. ALL 14/14 eclectic genres covered in VENUE_SIGNATURE_PLAYLISTS + revisit rotation + Balatro major-scale combo escalator!
      const coveredIndices = new Set<number>();
      for (const list of Object.values(VENUE_SIGNATURE_PLAYLISTS)) {
        for (const idx of list) coveredIndices.add(idx);
      }
      expect(coveredIndices.size).toBe(MUSIC_TRACKS.length);

      const rotEngine = createAudioEngine();
      await rotEngine.unlock();
      await rotEngine.setWorld('aquarium_slate');
      expect(rotEngine.getCurrentTrack().id).toBe('track_03'); // '80s Yacht Rock (visit 1)
      await rotEngine.setWorld('park_bench');
      expect(rotEngine.getCurrentTrack().id).toBe('track_09'); // '60s Oldies (visit 1)
      await rotEngine.setWorld('aquarium_slate');
      expect(rotEngine.getCurrentTrack().id).toBe('track_04'); // '80s New Wave (visit 2!)
      await rotEngine.setWorld('park_bench');
      expect(rotEngine.getCurrentTrack().id).toBe('track_08'); // Classic Rock (visit 2!)
      await rotEngine.setWorld('velvet_club');
      expect(rotEngine.getCurrentTrack().id).toBe('track_02'); // Smooth R&B (visit 1)
      await rotEngine.setWorld('pullman_express');
      expect(rotEngine.getCurrentTrack().id).toBe('track_11'); // Elevator Lounge (visit 1)
      await rotEngine.setWorld('velvet_club');
      expect(rotEngine.getCurrentTrack().id).toBe('track_13'); // Funk Groove (visit 2!)

      // Stage 7 Zero-Action-Music Mandate: each old_maid_pair fires 2 crisp physical card snaps ONLY (ZERO cartoon chimes!)
      for (let i = 0; i < 8; i += 1) await Promise.resolve();
      const prevSrcLen = harness.sources.length;
      await rotEngine.playMicroWinCelebration('old_maid_pair');
      vi.advanceTimersByTime(300);
      await rotEngine.playMicroWinCelebration('old_maid_pair');
      vi.advanceTimersByTime(300);
      await rotEngine.playMicroWinCelebration('old_maid_pair');
      const nonLoopSources = harness.sources.slice(prevSrcLen).filter((s) => !s.loop);
      expect(nonLoopSources.length).toBe(9); // 3 pairs × (2 cardstock snaps + 1 alternating old_maid_pair_lift/_02)
      rotEngine.dispose();

      engine.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it('20. Stage 5 Producer Fixes (#1 Silent Wipe, #4 Never-Stopping WebAudio Continuous Radio & Station Switcher, #6 Go Fish Endgame Music Purity, #11 Multi-Take Varied Action Foley)', async () => {
    vi.useFakeTimers();
    try {
      const harness = installWebAudioHarness({ sampleRate: 48000 });
      const fetched: string[] = [];
      vi.stubGlobal(
        'fetch',
        vi.fn((url: string) => {
          const u = String(url);
          fetched.push(u);
          const dur = u.includes('/music/') ? 39.0 : 0.9;
          return Promise.resolve({
            ok: true,
            arrayBuffer: async () => harness.makeDurationBytes(dur),
          });
        }),
      );

      const engine = createAudioEngine({
        musicVolume: 0.58,
        ambienceVolume: 0.36,
        sfxVolume: 0.52,
        ownMusicMode: false,
      });
      await engine.unlock();
      for (let i = 0; i < 8; i += 1) await Promise.resolve();

      // 20A (#1): Light-flash broadcast wipe is permanently silent across all 4 styles
      fetched.length = 0;
      const srcBeforeWipe = harness.sources.length;
      await engine.playBroadcastWipe('championship_wsop');
      await engine.playBroadcastWipe('studio_showtime');
      await engine.playBroadcastWipe('late_night_cinema');
      expect(fetched).toHaveLength(0);
      expect(harness.sources.length).toBe(srcBeforeWipe);

      // 20B (#4): Continuous WebAudio radio deck (0 <audio> elements!) + Mobile UI Station Switcher contract
      expect(harness.mediaElements.length).toBe(0);
      expect(engine.getTrackList()).toHaveLength(14);
      const snap0 = engine.getSnapshot();
      expect(snap0.tracks).toHaveLength(14);
      expect(snap0.currentTrackIndex).toBe(0);
      expect(snap0.musicLoopMode).toBe('radio');
      expect(engine.getMusicLoopMode()).toBe('radio');

      // 'loop_one' (and 'loop' alias) stays on track_01 via seamless self-overlap crossfades past 120s (0 network fetches, 0 <audio>!)
      engine.setMusicLoopMode('loop');
      expect(engine.getMusicLoopMode()).toBe('loop_one');
      expect(engine.getSnapshot().musicLoopMode).toBe('loop_one');
      fetched.length = 0;
      await vi.advanceTimersByTimeAsync(120_000);
      for (let i = 0; i < 8; i += 1) await Promise.resolve();
      expect(engine.getCurrentTrack().id).toBe('track_01');
      expect(fetched).toHaveLength(0);
      expect(harness.mediaElements.length).toBe(0);

      // Switching back to 'radio' plays full continuous track then crossfades seamlessly cross-genre into track_02!
      engine.setMusicLoopMode('radio');
      expect(engine.getMusicLoopMode()).toBe('radio');
      await vi.advanceTimersByTimeAsync(38_000);
      for (let i = 0; i < 8; i += 1) await Promise.resolve();
      expect(engine.getCurrentTrack().id).toBe('track_02'); // Seamless crossfade into Smooth R&B!
      expect(harness.mediaElements.length).toBe(0);

      // 20C (#6): Casual parlor games (Go Fish, War, Old Maid, Crazy 8s, Hearts, Gin Rummy) stay 100% open & glitch-free!
      engine.setActiveGame('poker_holdem');
      engine.setBroadcastTensionMix(0.95, 180, 150);
      expect(engine.getBroadcastMixState().musicLowpassHz).toBeGreaterThanOrEqual(8500);
      expect(engine.getBroadcastMixState().musicTargetGain).toBeGreaterThanOrEqual(0.78);

      // Switching into Go Fish immediately clears lingering Poker tension, drone & heartbeat!
      fetched.length = 0;
      engine.setActiveGame('go_fish');
      expect(engine.getActiveGame()).toBe('go_fish');
      const srcBeforeGoFishTension = harness.sources.length;
      engine.setBroadcastTensionMix(0.98, 120, 155);
      engine.setTensionHeartbeatBpm(148, 'old_maid_final');
      await vi.advanceTimersByTimeAsync(2500);
      expect(engine.getBroadcastMixState().musicLowpassHz).toBe(20000);
      expect(engine.getBroadcastMixState().musicTargetGain).toBeCloseTo(1.0, 2);
      expect(fetched.some((u) => u.includes('tension_pulse'))).toBe(false);
      expect(fetched.some((u) => u.includes('poker_staredown_heartbeat'))).toBe(false);
      expect(harness.sources.length).toBe(srcBeforeGoFishTension);

      // 20D (Stage 8 Flagship Elevation): Go Fish 4-Card Book Slam pairs gather slides + cedar_book_thump + subtle warm guitar Book chime!
      fetched.length = 0;
      await engine.playMicroWinCelebration('go_fish_book', { seatCompass: 'north' });
      vi.advanceTimersByTime(300);
      await engine.playMicroWinCelebration('go_fish_book', { seatCompass: 'north' });
      expect(fetched.some((u) => u.includes('card_slide'))).toBe(true);
      expect(fetched.some((u) => u.includes('cedar_book_thump'))).toBe(true);
      expect(fetched.some((u) => u.includes('go_fish_book_flourish.mp3'))).toBe(true);
      expect(fetched.some((u) => u.includes('go_fish_book_flourish_02.mp3'))).toBe(true);

      fetched.length = 0;
      await engine.playMicroWinCelebration('old_maid_pair', { seatCompass: 'west' });
      vi.advanceTimersByTime(300);
      await engine.playMicroWinCelebration('old_maid_pair', { seatCompass: 'east' });
      expect(fetched.some((u) => u.includes('card_snap'))).toBe(true);
      expect(fetched.some((u) => u.includes('old_maid_pair_lift.mp3'))).toBe(true);
      expect(fetched.some((u) => u.includes('old_maid_pair_lift_02.mp3'))).toBe(true);

      fetched.length = 0;
      const srcBeforeWild = harness.sources.length;
      await engine.playMicroWinCelebration('crazy_eight_wild', { seatCompass: 'north' });
      expect(harness.sources.length).toBeGreaterThanOrEqual(srcBeforeWild + 2);
      expect(fetched.some((u) => u.includes('crazy_eight_wild_swagger'))).toBe(true);

      fetched.length = 0;
      const srcBeforeMeldLock = harness.sources.length;
      await engine.playMicroWinCelebration('gin_meld_lock', { seatCompass: 'east' });
      expect(harness.sources.length).toBeGreaterThanOrEqual(srcBeforeMeldLock + 2);
      expect(fetched.some((u) => u.includes('gin_meld_glint'))).toBe(false);

      fetched.length = 0;
      await engine.playPokerBetAction('check', 'west');
      await engine.playPokerBetAction('call', 'north');
      await engine.playPokerBetAction('raise', 'east');
      await engine.playPokerBetAction('all_in', 'south');
      await engine.playPokerBetAction('fold', 'west');
      expect(fetched.some((u) => u.includes('poker_check_tap'))).toBe(true);
      expect(fetched.some((u) => u.includes('chip_bet_single'))).toBe(true);
      expect(fetched.some((u) => u.includes('chip_stack_push'))).toBe(true);
      expect(fetched.some((u) => u.includes('chip_all_in_shove'))).toBe(true);
      expect(fetched.some((u) => u.includes('poker_muck_fold'))).toBe(true);

      const srcBeforeGin = harness.sources.length;
      await engine.playGinMeldCountTick(0, false, 'north');
      vi.advanceTimersByTime(80);
      await engine.playGinMeldCountTick(1, true, 'north');
      // Pure physical count ticks (2 ticks, zero cartoon chime overlay!)
      expect(harness.sources.length).toBeGreaterThanOrEqual(srcBeforeGin + 2);

      fetched.length = 0;
      await engine.playWarSplitRevealSting(false, true, 'north');
      expect(fetched.some((u) => u.includes('war_flip_impact.mp3'))).toBe(true);
      expect(fetched.some((u) => u.includes('war_royal_shimmer.mp3'))).toBe(false);

      fetched.length = 0;
      await engine.playCareerCoinTally(0, false);
      vi.advanceTimersByTime(80);
      await engine.playCareerCoinTally(1, true);
      expect(fetched.some((u) => u.includes('career_coin_tally.mp3'))).toBe(true);

      // 20E (C2 Peak Polyphony & Zero Self-Stealing): playPokerFlopCascade (5 layers) & go_fish_book (3 tactile layers)
      // must NEVER steal their own scheduled earlier beats (no early <=30ms voice-steal stop), AND playDealCascade(52) stays <= 6 sources!
      const enginePoly = createAudioEngine({ sfxVolume: 0.85, ownMusicMode: true });
      const flopStartIdx = harness.sources.length;
      await enginePoly.playPokerFlopCascade(140, 'wool_baize', true);
      const flopSources = harness.sources.slice(flopStartIdx);
      expect(flopSources.length).toBe(5);
      // Burn card schedules maxDurationSec (0.115s); none of the 3 Flop cards + felt anchor may be stolen early!
      expect(flopSources.slice(1).filter((s) => s.stopArgs.length > 0).length).toBe(0);

      const bookEngine = createAudioEngine({ sfxVolume: 0.85, ownMusicMode: true });
      const bookStartIdx = harness.sources.length;
      await bookEngine.playMicroWinCelebration('go_fish_book', { seatCompass: 'north' });
      const bookSources = harness.sources.slice(bookStartIdx);
      expect(bookSources.length).toBe(4);
      expect(bookSources.filter((s) => s.stopArgs.length > 0).length).toBe(0);

      const dealStartIdx = harness.sources.length;
      await bookEngine.playDealCascade(52, 40);
      expect(harness.sources.length - dealStartIdx).toBeLessThanOrEqual(6);

      // 20F (Stage 5 C3 Limit-Push): track_10 live parlor station + rotating Loss takes (piano <-> nylon guitar) + unified transient voice trimming!
      expect(MUSIC_TRACKS[9].genre).toMatch(/Neo-Soul|String Notturno/i);
      fetched.length = 0;
      await bookEngine.playShowdownStinger('hand_loss');
      vi.advanceTimersByTime(300);
      await bookEngine.playShowdownStinger('hand_loss');
      expect(fetched.some((u) => u.includes('hand_loss_cadence.mp3'))).toBe(true);
      expect(fetched.some((u) => u.includes('hand_loss_cadence_02.mp3'))).toBe(true);

      bookEngine.dispose();
      enginePoly.dispose();

      // Own Music Mode 0.0000 leak holds across all Stage 5 hooks!
      engine.setOwnMusicMode(true);
      expect(harness.gains[1].gain.calls.at(-1)?.value).toBe(0);
      expect(harness.gains[3].gain.calls.at(-1)?.value).toBe(0);
      expect(harness.gains[9].gain.calls.at(-1)?.value).toBe(0);

      engine.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it('21. Stage 5 C4 — 5-Pillar Superstar Audio Wave (Clutch Mode -4 dB / 2.4 kHz + Snap, Hot Streak 1.5x/2x/3x Escalation, Silent Physical Table-Emotes, Zero Voices & 0.0000 Own Music Leak)', async () => {
    vi.useFakeTimers();
    try {
      const harness = installWebAudioHarness({ sampleRate: 48000 });
      const fetched: string[] = [];
      vi.stubGlobal(
        'fetch',
        vi.fn(async (url: string) => {
          fetched.push(String(url));
          return {
            ok: true,
            arrayBuffer: async () => harness.makeDurationBytes(1.2),
          };
        }),
      );

      const engine = createAudioEngine({
        musicVolume: 0.72,
        ambienceVolume: 0.48,
        sfxVolume: 0.85,
        ownMusicMode: false,
      });
      await engine.unlock();
      await engine.setWorld('velvet_club');
      engine.setActiveGame('poker_holdem');

      // Producer Audio Mandate: setClutchMode(1.0) gently focuses Casino music WITHOUT looping `tension_pulse.mp3` effect-drone!
      fetched.length = 0;
      engine.setClutchMode(1.0);
      await vi.advanceTimersByTimeAsync(120);
      const clutchMix = engine.getBroadcastMixState();
      expect(clutchMix.musicLowpassHz).toBe(2400);
      expect(clutchMix.musicTargetGain).toBeLessThanOrEqual(0.66);
      expect(clutchMix.musicTargetGain).toBeGreaterThanOrEqual(0.58);
      expect(fetched.some((u) => u.includes('tension_pulse.mp3'))).toBe(false);

      // playClutchCardSnap fires crisp real acoustic bass-weighted deciding snap!
      fetched.length = 0;
      await engine.playClutchCardSnap();
      expect(fetched.some((u) => u.includes('clutch_card_snap.mp3'))).toBe(true);

      // Releasing Clutch Mode (or switching games) immediately restores open 20 kHz / 1.0 music!
      engine.setClutchMode(0);
      expect(engine.getBroadcastMixState().musicLowpassHz).toBe(20000);
      expect(engine.getBroadcastMixState().musicTargetGain).toBeCloseTo(1.0, 2);

      // Producer Audio Mandate: Casual parlor games (Go Fish / Old Maid) NEVER muffle music or spawn `tension_pulse.mp3`!
      engine.setActiveGame('old_maid');
      const beforeCasualClutch = harness.sources.length;
      engine.setClutchMode(0.92);
      await vi.advanceTimersByTimeAsync(120);
      expect(engine.getBroadcastMixState().musicLowpassHz).toBe(20000);
      expect(harness.sources.length).toBe(beforeCasualClutch);
      expect(fetched.some((u) => u.includes('tension_pulse.mp3'))).toBe(false);
      engine.setClutchMode(0);
      expect(engine.getBroadcastMixState().musicLowpassHz).toBe(20000);

      // Pillar 3 (Stage 7 Zero-Action-Music): playHotStreakFanfare uses crisp weighty clay chips ONLY (ZERO brass blast!)
      // Escalates subtly across 1.5x (1.00) -> 2x (1.03) -> 3x (1.06 chip_all_in_shove)!
      fetched.length = 0;
      const before15 = harness.sources.length;
      await engine.playHotStreakFanfare(1.5);
      const rate15 = harness.sources.slice(before15).at(-1)?.playbackRate.value ?? 0;

      vi.advanceTimersByTime(320);
      const before20 = harness.sources.length;
      await engine.playHotStreakFanfare(2.0);
      const rate20 = harness.sources.slice(before20).at(-1)?.playbackRate.value ?? 0;

      vi.advanceTimersByTime(320);
      const before30 = harness.sources.length;
      await engine.playHotStreakFanfare(3.0);
      const rate30 = harness.sources.slice(before30).at(-1)?.playbackRate.value ?? 0;

      expect(fetched.some((u) => u.includes('hot_streak_fanfare.mp3'))).toBe(false);
      expect(fetched.some((u) => u.includes('chip_stack_push.mp3'))).toBe(true);
      expect(fetched.some((u) => u.includes('chip_all_in_shove.mp3'))).toBe(true);
      expect(rate15).toBeCloseTo(1.0, 2);
      expect(rate20).toBeGreaterThan(rate15);
      expect(rate30).toBeGreaterThan(rate20);

      // Beat-2 Anti-Collision Guard: calling playHotStreakFanfare right after playHandOutcomeSting('win_hand')
      // schedules Hot Streak behind Beat 1 (>= +0.55s) so two brass ceremonies NEVER crash at 0ms!
      vi.advanceTimersByTime(400);
      await engine.playHandOutcomeSting('win_hand');
      const beforeBeat2 = harness.sources.length;
      await engine.playHotStreakFanfare(2.0);
      const beat2Sources = harness.sources.slice(beforeBeat2);
      expect(beat2Sources.length).toBeGreaterThan(0);
      expect(beat2Sources.at(-1)?.startArgs[0]?.[0] ?? 0).toBeGreaterThanOrEqual(0.55);

      // Zero-Zombie Slot Lock: rapid 4-room setWorld switches stop superseded fading ambiences immediately!
      await engine.setWorld('park_bench');
      await engine.setWorld('reef');
      await engine.setWorld('pullman_express');
      await engine.setWorld('kitchen_morning');
      const activeLoopingUnstopped = harness.sources.filter((s) => s.loop && s.stopArgs.length === 0);
      expect(activeLoopingUnstopped.length).toBeLessThanOrEqual(4);

      // Pillar 4: Silent physical player table-emote foley (tap_felt, tip_hat, bluff_stare, chip_riffle) — ZERO voices!
      fetched.length = 0;
      await engine.playPlayerTableEmoteFoley('tap_felt');
      vi.advanceTimersByTime(360);
      await engine.playPlayerTableEmoteFoley('tip_hat');
      vi.advanceTimersByTime(360);
      await engine.playPlayerTableEmoteFoley('bluff_stare');
      vi.advanceTimersByTime(360);
      await engine.playPlayerTableEmoteFoley('chip_riffle');
      expect(fetched.some((u) => u.includes('poker_check_tap'))).toBe(true);
      expect(fetched.some((u) => u.includes('emote_tip_hat.mp3'))).toBe(true);
      expect(fetched.some((u) => u.includes('emote_bluff_stare.mp3'))).toBe(true);
      expect(fetched.some((u) => u.includes('chip_riffle.mp3'))).toBe(true);
      expect(fetched.some((u) => u.includes('voice_'))).toBe(false);

      // Own Music Mode 0.0000 leak holds even under active Clutch Mode + Hot Streak!
      engine.setOwnMusicMode(true);
      engine.setClutchMode(1.0);
      expect(harness.gains[1].gain.calls.at(-1)?.value).toBe(0);
      expect(harness.gains[3].gain.calls.at(-1)?.value).toBe(0);
      expect(harness.gains[9].gain.calls.at(-1)?.value).toBe(0);

      engine.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it('22. Stage 6 — Gameplay Clarity & Acoustic Storytelling (playRivalThinkFidget non-robotic rotation, playGoFishBeat Ask/Hit/Pond-Plop, Zero Voices & 0.0000 Own Music Leak)', async () => {
    vi.useFakeTimers();
    try {
      const harness = installWebAudioHarness({ sampleRate: 48000 });
      const fetched: string[] = [];
      vi.stubGlobal(
        'fetch',
        vi.fn(async (url: string) => {
          fetched.push(String(url));
          return {
            ok: true,
            arrayBuffer: async () => harness.makeDurationBytes(1.2),
          };
        }),
      );
      const engine = createAudioEngine({
        musicVolume: 0.72,
        ambienceVolume: 0.48,
        sfxVolume: 0.85,
        ownMusicMode: false,
      });
      await engine.unlock();
      await engine.setWorld('kitchen_morning');
      engine.setActiveGame('go_fish');

      // 1. playRivalThinkFidget: warm organic rotation across non-repeating tabletop fidgets + 1,350ms anti-spam cooldown!
      fetched.length = 0;
      await engine.playRivalThinkFidget('west', 'barnaby');
      const countAfterFirst = fetched.length;
      // Cooldown (< 1350ms) suppresses rapid spam cleanly
      vi.advanceTimersByTime(400);
      await engine.playRivalThinkFidget('east', 'vesper');
      expect(fetched.length).toBe(countAfterFirst);

      // Subsequent thinking pauses rotate organically through distinct textures (card fan, chair shift, felt brush)
      vi.advanceTimersByTime(1450);
      await engine.playRivalThinkFidget('north', 'bramwell');
      vi.advanceTimersByTime(1450);
      await engine.playRivalThinkFidget('east', 'vesper');
      expect(fetched.some((u) => u.includes('card_fiddle_whisper_01.mp3'))).toBe(true);
      expect(fetched.some((u) => u.includes('card_fiddle_whisper_02.mp3'))).toBe(true);
      expect(fetched.some((u) => u.includes('tell_bluff_chair_shift.mp3'))).toBe(true);

      // Casino mode swaps in subtle ceramic chip thumb-roll cleanly!
      engine.setActiveGame('poker_holdem');
      fetched.length = 0;
      vi.advanceTimersByTime(1500);
      await engine.playRivalThinkFidget('west', 'barnaby', { isCasino: true });
      vi.advanceTimersByTime(1500);
      await engine.playRivalThinkFidget('north', 'vesper', { isCasino: true });
      vi.advanceTimersByTime(1500);
      await engine.playRivalThinkFidget('east', 'bramwell', { isCasino: true });
      vi.advanceTimersByTime(1500);
      await engine.playRivalThinkFidget('west', 'barnaby', { isCasino: true });
      expect(fetched.some((u) => u.includes('chip_drag_tick'))).toBe(true);

      // 2. playGoFishBeat('ask' | 'hit' | 'go_fish'): Stage 8 dry wooden Ask knock, spatial 1-3 card Hit glides, crisp Pond draw + plop!
      engine.setActiveGame('go_fish');
      fetched.length = 0;
      await engine.playBroadcastSplitScreenStinger('gofish_ask');
      expect(fetched.some((u) => u.includes('tv_ask_sting.mp3'))).toBe(false);
      await engine.playGoFishBeat('ask', 'west');
      expect(fetched.some((u) => u.includes('gofish_ask_knock.mp3'))).toBe(true);

      const beforeHit2 = harness.sources.length;
      await engine.playGoFishBeat('hit', 'north', 3);
      const hit2Sources = harness.sources.slice(beforeHit2);
      expect(fetched.some((u) => u.includes('gofish_catch_chime.mp3'))).toBe(false);
      // 3 directional staggered physical card glides + 1 crisp gather snap (ZERO mandolin/harp jingle!)
      expect(hit2Sources.length).toBeGreaterThanOrEqual(4);

      await engine.playGoFishBeat('go_fish', 'east');
      expect(fetched.some((u) => u.includes('card_slide'))).toBe(true);
      expect(fetched.some((u) => u.includes('pond_splash_'))).toBe(true);

      // Permanent Zero-Voice & Own-Music 0.0000 leak lock!
      expect(fetched.some((u) => u.includes('voice_'))).toBe(false);
      engine.setOwnMusicMode(true);
      await engine.playGoFishBeat('ask', 'west');
      expect(harness.gains[1].gain.calls.at(-1)?.value).toBe(0);
      expect(harness.gains[3].gain.calls.at(-1)?.value).toBe(0);
      expect(harness.gains[9].gain.calls.at(-1)?.value).toBe(0);

      engine.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it('23. Stage 6 [BUG-S6-C1-08] — Global Hardware AudioBufferSourceNode Ceiling (<= 8 Peak Even Under 30-Cue Burst + Single Poker Heartbeat Lock)', async () => {
    vi.useFakeTimers();
    try {
      const harness = installWebAudioHarness({ sampleRate: 48000 });
      let liveHardwareNodes = 0;
      let peakHardwareNodes = 0;
      const origCtor = (globalThis as Record<string, unknown>).AudioContext as new () => AudioContext;
      // Wrap createBufferSource so every node supports addEventListener('ended') exactly like real Chromium WebAudio!
      class HardwareCountingAudioContext extends origCtor {
        override createBufferSource(): AudioBufferSourceNode {
          const src = super.createBufferSource() as unknown as MockSourceRecord & {
            addEventListener?: (type: string, fn: () => void) => void;
            _endedFns?: Array<() => void>;
          };
          const endedFns: Array<() => void> = [];
          src._endedFns = endedFns;
          src.addEventListener = (type: string, fn: () => void) => {
            if (type === 'ended') endedFns.push(fn);
          };
          const origStart = src.start.bind(src);
          let counted = false;
          src.start = (...args: number[]) => {
            if (!counted) {
              counted = true;
              liveHardwareNodes += 1;
              if (liveHardwareNodes > peakHardwareNodes) peakHardwareNodes = liveHardwareNodes;
            }
            origStart(...args);
          };
          return src as unknown as AudioBufferSourceNode;
        }
      }
      vi.stubGlobal('AudioContext', HardwareCountingAudioContext);
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => ({
          ok: true,
          arrayBuffer: async () => harness.makeDurationBytes(0.6),
        })),
      );

      const engine = createAudioEngine({
        musicVolume: 0.65,
        ambienceVolume: 0.45,
        sfxVolume: 0.85,
        ownMusicMode: false,
      });
      await engine.unlock();
      await engine.setWorld('conservatory_hearth');
      engine.setActiveGame('old_maid');

      // Simulate an extreme 30-cue simultaneous burst (deal cascade + snaps + slides + pair lift + channel ident)
      // WITHOUT Chromium firing async 'ended' callbacks yet!
      await Promise.all([
        engine.playDealCascade(13, 40),
        engine.playMicroWinCelebration('old_maid_pair'),
        engine.playBroadcastChannelIdent('sports_network_live'),
        engine.playBroadcastLowerThirdTick(),
        ...Array.from({ length: 16 }, () => engine.play('card_snap')),
        ...Array.from({ length: 10 }, () => engine.play('card_slide')),
      ]);

      // Mathematical proof: total live started-not-yet-ended hardware BufferSources NEVER exceed 8!
      expect(peakHardwareNodes).toBeLessThanOrEqual(8);

      // Single-heartbeat exclusivity: starting staredown stops discrete tension heartbeat cleanly!
      engine.setActiveGame('poker_holdem');
      engine.setTensionHeartbeatBpm(104, 'poker_allin');
      await engine.startStareDown({ seatCompass: 'north', tellKind: 'calm_monster' });
      expect(peakHardwareNodes).toBeLessThanOrEqual(8);

      engine.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it('24. Stage 7 Zero-Action-Music Permanent Regression Gate: zero banned action/brass/thriller URLs fetched across gameplay + 14/14 cozy non-rock radio metadata', async () => {
    vi.useFakeTimers();
    try {
      const harness = installWebAudioHarness({ sampleRate: 48000 });
      const fetched: string[] = [];
      vi.stubGlobal(
        'fetch',
        vi.fn(async (url: string) => {
          fetched.push(String(url));
          return {
            ok: true,
            arrayBuffer: async () => harness.makeDurationBytes(0.9),
          };
        }),
      );

      // 1. All 14/14 radio tracks use cozy parlor genres (ZERO rock/action/big-band/funk-slap station labels!)
      expect(MUSIC_TRACKS).toHaveLength(14);
      for (const t of MUSIC_TRACKS) {
        expect(`${t.title} ${t.genre}`).not.toMatch(/Rock|Big-Band|Slap Funk|Surf|Action/i);
      }

      const engine = createAudioEngine({
        musicVolume: 0.65,
        ambienceVolume: 0.45,
        sfxVolume: 0.85,
        ownMusicMode: false,
      });
      await engine.unlock();
      await engine.setWorld('aquarium_slate');
      engine.setActiveGame('poker_holdem');

      fetched.length = 0;
      await engine.playBroadcastChannelIdent('championship_wsop');
      await engine.playBroadcastChannelIdent('grand_slam_invitational');
      await engine.playBroadcastChannelIdent('late_night_cinema');
      await engine.playBroadcastDramaticRiser(1700);
      await engine.playBroadcastDramaMoment('instant_replay_worthy');
      await engine.playBroadcastInstantReplaySting('upset_alert');
      await engine.playBroadcastWipe('championship_wsop');
      await engine.playBroadcastSplitScreenStinger('poker_allin');
      vi.advanceTimersByTime(220);
      await engine.playBroadcastSplitScreenStinger('war_clash');
      vi.advanceTimersByTime(220);
      await engine.playBroadcastSplitScreenStinger('old_maid_final');
      vi.advanceTimersByTime(220);
      await engine.playBroadcastSplitScreenStinger('gofish_ask');
      await engine.setCasinoSuspenseMode('poker_all_in_runout');
      await engine.setCasinoSuspenseMode('poker_river_sweat');
      await engine.setCasinoSuspenseMode('blackjack_dealer_peek_suspense');
      await engine.playAllInThreeBeatDrop('north');
      await engine.playHotStreakFanfare(3.0);
      await engine.playMicroWinCelebration('go_fish_book', { seatCompass: 'north' });
      await engine.playMicroWinCelebration('old_maid_pair', { seatCompass: 'west' });
      await engine.playMicroWinCelebration('crazy_eight_wild', { seatCompass: 'east' });
      await engine.playMicroWinCelebration('hearts_broken', { seatCompass: 'north' });
      await engine.playMicroWinCelebration('qspade', { seatCompass: 'north' });
      await engine.playMicroWinCelebration('gin_meld_lock', { seatCompass: 'south' });
      await engine.playShowdownStinger('war_tie');
      await engine.playShowdownStinger('shoot_moon');
      await engine.playShowdownStinger('queen_spades');
      engine.setBroadcastStyle('grand_slam_invitational');
      await engine.playShowdownStinger('match_win');
      vi.advanceTimersByTime(350);
      engine.setBroadcastStyle('late_night_cinema');
      await engine.playShowdownStinger('hand_win');
      engine.setClutchMode(1.0);

      const bannedActionUrls = [
        'tv_broadcast_intro_brass.mp3',
        'tv_bumper_prestige.mp3',
        'tv_bumper_noir.mp3',
        'tv_dramatic_riser.mp3',
        'tv_instant_replay_sting.mp3',
        'tv_splitscreen_slam.mp3',
        'tv_splitscreen_slam_02.mp3',
        'tv_match_point_crest.mp3',
        'tv_ask_sting.mp3',
        'tv_broadcast_wipe.mp3',
        'poker_all_in_runout.mp3',
        'poker_river_sweat.mp3',
        'blackjack_dealer_peek_suspense.mp3',
        'hot_streak_fanfare.mp3',
        'cap_fanfare.mp3',
        'tension_pulse.mp3',
      ];
      for (const banned of bannedActionUrls) {
        expect(
          fetched.some((u) => u.includes(banned)),
          `Stage 7 Zero-Action-Music violation: ${banned} must NEVER be fetched during live gameplay`,
        ).toBe(false);
      }

      engine.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it('25. Stage 7 Round 2 Runtime Audio Bugs: [S7-AUD-09] Dead-Zone Tail Bookmark Wrap, [S7-AUD-10] Own Music Mode Immediate Fading-Slot Flush & [S7-AUD-12] Unmute/Mid-Fetch-Blur Music Recovery', async () => {
    vi.useFakeTimers();
    try {
      const harness = installWebAudioHarness({ sampleRate: 48000 });
      vi.stubGlobal(
        'fetch',
        vi.fn(async (url: string) => ({
          ok: true,
          arrayBuffer: async () => harness.makeDurationBytes(String(url).includes('/music/') ? 48.0 : 4.0),
        })),
      );

      const engine = createAudioEngine({
        musicVolume: 0.65,
        ambienceVolume: 0.45,
        sfxVolume: 0.85,
        ownMusicMode: false,
      });
      await engine.unlock();
      for (let i = 0; i < 8; i += 1) await Promise.resolve();

      // [S7-AUD-09]: Returning to a venue whose saved bookmark was inside the final 6.5s fade-out tail
      // MUST wrap cleanly back to 0 (loopStart), NEVER resuming into fade-out silence!
      (engine as unknown as { trackOffsetsSec: Map<number, number> }).trackOffsetsSec.set(2, 45.2);
      const srcBeforeTailWrap = harness.sources.length;
      await engine.setWorld('aquarium_slate'); // track_03 (idx 2)
      for (let i = 0; i < 8; i += 1) await Promise.resolve();
      const resumedTrackSrc = harness.sources.slice(srcBeforeTailWrap).find((s) => s.loop);
      expect(resumedTrackSrc).toBeDefined();
      const resumedOffset = resumedTrackSrc?.startArgs[0]?.[1] ?? 99;
      expect(resumedOffset).toBeLessThan(1.0);

      // [S7-AUD-10]: Turning Own Music Mode ON mid-crossfade immediately stops outgoing fading music/ambience slots!
      await engine.setWorld('park_bench'); // starts crossfade from track_03 -> track_09 & ambience fade-out
      for (let i = 0; i < 8; i += 1) await Promise.resolve();
      const fadingBeforeOwn = (
        engine as unknown as { activeFadingSlots: Map<string, unknown> }
      ).activeFadingSlots.size;
      expect(fadingBeforeOwn).toBeGreaterThanOrEqual(1);
      engine.setOwnMusicMode(true);
      const fadingAfterOwn = (
        engine as unknown as { activeFadingSlots: Map<string, unknown> }
      ).activeFadingSlots.size;
      expect(fadingAfterOwn).toBe(0);
      expect(harness.gains[1].gain.calls.at(-1)?.value).toBe(0);
      expect(harness.gains[3].gain.calls.at(-1)?.value).toBe(0);

      // [S7-AUD-12]: Unmuting after unlocking while muted starts WebAudio continuous music cleanly!
      const mutedEngine = createAudioEngine({
        musicVolume: 0.65,
        ambienceVolume: 0.45,
        sfxVolume: 0.85,
        ownMusicMode: false,
      });
      mutedEngine.setMasterMuted(true);
      await mutedEngine.unlock();
      mutedEngine.setMusicPaused(true);
      mutedEngine.setMusicPaused(false);
      // Force activeMusic null as if booted/unlocked muted without an active track
      (mutedEngine as unknown as { activeMusic: unknown }).activeMusic = null;
      const beforeUnmute = harness.sources.length;
      mutedEngine.setMasterMuted(false);
      for (let i = 0; i < 10; i += 1) await Promise.resolve();
      expect(harness.sources.length).toBeGreaterThan(beforeUnmute);
      expect(mutedEngine.getSnapshot().isMusicPlaying).toBe(true);

      mutedEngine.dispose();
      engine.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it('26. Stage 7 Round 2 [S7-AUD-13]: Concurrent startStareDown() & setTensionHeartbeatBpm() NEVER double-fire at 0ms or orphan looping heartbeat sources', async () => {
    vi.useFakeTimers();
    try {
      const harness = installWebAudioHarness({ sampleRate: 48000 });
      const pendingHb: { resolve?: (v: ArrayBuffer) => void } = {};
      vi.stubGlobal(
        'fetch',
        vi.fn(async (url: string) => {
          if (String(url).includes('poker_staredown_heartbeat')) {
            return {
              ok: true,
              arrayBuffer: () =>
                new Promise<ArrayBuffer>((resolve) => {
                  pendingHb.resolve = resolve;
                }),
            };
          }
          return {
            ok: true,
            arrayBuffer: async () => harness.makeDurationBytes(String(url).includes('/music/') ? 48.0 : 4.0),
          };
        }),
      );

      const engine = createAudioEngine({
        musicVolume: 0.65,
        ambienceVolume: 0.45,
        sfxVolume: 0.85,
        ownMusicMode: false,
      });
      await engine.unlock();
      engine.setActiveGame('poker_holdem');
      for (let i = 0; i < 6; i += 1) await Promise.resolve();

      // Fire TWO concurrent startStareDown() calls while heartbeat buffer fetch is still in flight!
      const beforeStare = harness.sources.length;
      const p1 = engine.startStareDown({ seatCompass: 'north', tellKind: 'neutral' });
      const p2 = engine.startStareDown({ seatCompass: 'north', tellKind: 'neutral' });
      for (let i = 0; i < 4; i += 1) await Promise.resolve();
      expect(pendingHb.resolve).toBeDefined();
      pendingHb.resolve?.(harness.makeDurationBytes(3.0));
      await Promise.all([p1, p2]);

      // Exactly ONE looping heartbeat source may start (never two at 0ms, never an orphaned infinite loop!)
      const stareSources = harness.sources.slice(beforeStare).filter((s) => s.loop);
      expect(stareSources.length).toBe(1);
      engine.stopStareDown(80);
      vi.advanceTimersByTime(150);

      // Now test rapid setTensionHeartbeatBpm bounce (`108 -> null -> 110`) — at most 1 pulse within 320ms!
      const beforeBpm = harness.sources.length;
      engine.setTensionHeartbeatBpm(108, 'poker_allin');
      engine.setTensionHeartbeatBpm(null);
      engine.setTensionHeartbeatBpm(110, 'poker_allin');
      for (let i = 0; i < 8; i += 1) await Promise.resolve();
      const bpmSources = harness.sources.slice(beforeBpm).filter((s) => !s.loop);
      expect(bpmSources.length).toBeLessThanOrEqual(1);

      engine.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it('27. Stage 8 Flagship Hold\'em + Go Fish Audio Elevations & Zero-Voice DSP Purge', async () => {
    vi.useFakeTimers();
    try {
      const harness = installWebAudioHarness({ sampleRate: 48000 });
      const fetched: string[] = [];
      vi.stubGlobal(
        'fetch',
        vi.fn(async (url: string) => {
          fetched.push(String(url));
          return { ok: true, arrayBuffer: async () => harness.makeDurationBytes(0.9) };
        }),
      );

      const engine = createAudioEngine({ musicVolume: 0.58, ambienceVolume: 0.36, sfxVolume: 0.85, ownMusicMode: false });
      await engine.unlock();

      // 27A. Hold'em Showdown win plays ceramic chip_pot_sweep (NOT scorepad_pencil!), while non-Hold'em uses scorepad_pencil!
      engine.setActiveGame('poker_holdem');
      fetched.length = 0;
      await engine.playShowdownStinger('hand_win');
      expect(fetched.some((u) => u.includes('chip_pot_sweep.mp3'))).toBe(true);
      expect(fetched.some((u) => u.includes('scorepad_pencil.mp3'))).toBe(false);
      expect(fetched.some((u) => u.includes('win_ceremony'))).toBe(true);

      vi.advanceTimersByTime(300);
      engine.setActiveGame('go_fish');
      fetched.length = 0;
      await engine.playShowdownStinger('hand_win');
      expect(fetched.some((u) => u.includes('scorepad_pencil.mp3'))).toBe(true);
      expect(fetched.some((u) => u.includes('chip_pot_sweep.mp3'))).toBe(false);

      // 27B. Hold'em playChipBetWithTell routes through tactile ceramic detent + All-In shove + scatter settle + bluff wobble!
      engine.setActiveGame('poker_holdem');
      fetched.length = 0;
      await engine.playChipBetWithTell('all_in', 0.85, 'west');
      expect(fetched.some((u) => u.includes('chip_all_in_detent.mp3'))).toBe(true);
      expect(fetched.some((u) => u.includes('chip_all_in_shove.mp3'))).toBe(true);
      expect(fetched.some((u) => u.includes('chip_splash.mp3'))).toBe(true);
      expect(fetched.some((u) => u.includes('chip_drag_tick_'))).toBe(true);

      // 27C. Hold'em hole-card corner peel plays silky linen poker_hole_squeeze.mp3 once on drag initiation + snap at 0.86!
      fetched.length = 0;
      await engine.updateCardSqueezeProgress(0.14, 0.5, 'poker_hole');
      expect(fetched.some((u) => u.includes('poker_hole_squeeze.mp3'))).toBe(true);
      vi.advanceTimersByTime(60);
      await engine.updateCardSqueezeProgress(0.45, 0.6, 'poker_hole');
      expect(fetched.some((u) => u.includes('peel_tick'))).toBe(true);
      await engine.updateCardSqueezeProgress(0.90, 0.8, 'poker_hole');
      expect(fetched.some((u) => u.includes('card_snap'))).toBe(true);
      engine.endCardSqueeze();

      // 27D. Calm All-In River street reveal pairs vacuum breath + linen slide lead-in + River slap/snap (ZERO action music!)
      fetched.length = 0;
      await engine.playPokerStreetReveal('river', true);
      expect(fetched.some((u) => u.includes('card_slide'))).toBe(true);
      expect(fetched.some((u) => u.includes('card_snap'))).toBe(true);
      expect(fetched.some((u) => u.includes('poker_river_sweat'))).toBe(false);

      // 27E. Single canonical TV style literal ('championship_wsop') + zero dead Stage-4 voice DSP nodes
      expect(engine.getBroadcastStyle()).toBe('championship_wsop');
      engine.setBroadcastStyle('studio_showtime');
      expect(engine.getBroadcastStyle()).toBe('championship_wsop');

      engine.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it('28. Stage 9 Physical Card/Chip Storytelling: Stereo Pan-Sweep, Bet-Ratio Scaling, Rival-to-Rival Glide, Pond-Lift Order, 1-by-1 Showdown Flips, Hero Hand Upgrade & 250ms Pre-Climax Drop', async () => {
    vi.useFakeTimers();
    try {
      const harness = installWebAudioHarness({ sampleRate: 48000 });
      const fetched: string[] = [];
      vi.stubGlobal(
        'fetch',
        vi.fn(async (url: string) => {
          fetched.push(String(url));
          return { ok: true, arrayBuffer: async () => harness.makeDurationBytes(0.9) };
        }),
      );

      const engine = createAudioEngine({ musicVolume: 0.58, ambienceVolume: 0.36, sfxVolume: 0.85, ownMusicMode: false });
      await engine.unlock();

      // 28A. Hold'em Monitor-to-Pot Chip Launch pan-sweeps west (-0.32) -> center pot (0) and scales with betRatioPot
      fetched.length = 0;
      const pannerStartA = harness.panners.length;
      await engine.playPokerBetAction('raise', 'west', { betRatioPot: 1.25 });
      expect(fetched.some((u) => u.includes('chip_stack_push.mp3'))).toBe(true);
      expect(fetched.some((u) => u.includes('chip_clink'))).toBe(true);
      expect(fetched.some((u) => u.includes('chip_splash.mp3'))).toBe(true);
      const raisePanners = harness.panners.slice(pannerStartA);
      const sweptToPot = raisePanners.some(
        (p) =>
          p.pan.calls.some((c) => c.method === 'setValueAtTime' && Math.abs((c.value ?? 0) - -0.32) < 0.02) &&
          p.pan.calls.some((c) => c.method === 'linearRampToValueAtTime' && Math.abs(c.value ?? 99) < 0.01),
      );
      expect(sweptToPot).toBe(true);

      // Fold sweeps face-down muck cards east (+0.32) -> center (0)
      const pannerStartFold = harness.panners.length;
      await engine.playPokerBetAction('fold', 'east');
      const foldSwept = harness.panners
        .slice(pannerStartFold)
        .some(
          (p) =>
            p.pan.calls.some((c) => c.method === 'setValueAtTime' && Math.abs((c.value ?? 0) - 0.32) < 0.02) &&
            p.pan.calls.some((c) => c.method === 'linearRampToValueAtTime' && Math.abs(c.value ?? 99) < 0.01),
        );
      expect(foldSwept).toBe(true);

      // 28B. Go Fish Rival-to-Rival Hit sweeps stereo pan west (-0.32) -> east (+0.32) + gather snap at east
      vi.advanceTimersByTime(300);
      const pannerStartHit = harness.panners.length;
      await engine.playGoFishBeat('hit', 'west', 2, 'east');
      const hitPanners = harness.panners.slice(pannerStartHit);
      const rivalToRivalSweep = hitPanners.some(
        (p) =>
          p.pan.calls.some((c) => c.method === 'setValueAtTime' && Math.abs((c.value ?? 0) - -0.32) < 0.02) &&
          p.pan.calls.some((c) => c.method === 'linearRampToValueAtTime' && Math.abs((c.value ?? 0) - 0.32) < 0.02),
      );
      expect(rivalToRivalSweep).toBe(true);

      // 28C. Go Fish Pond-Lift Order Fix: center pond_splash FIRST (t=0, pan=0) -> linen card_slide sweeping 0 -> east (+42ms)
      vi.advanceTimersByTime(300);
      const pondEngine = createAudioEngine({ musicVolume: 0.58, ambienceVolume: 0.36, sfxVolume: 0.85, ownMusicMode: true });
      await pondEngine.unlock();
      fetched.length = 0;
      const srcStartPond = harness.sources.length;
      const pannerStartPond = harness.panners.length;
      await pondEngine.playGoFishBeat('go_fish', 'east', 1);
      const pondIdx = fetched.findIndex((u) => u.includes('pond_splash'));
      const slideIdx = fetched.findIndex((u) => u.includes('card_slide'));
      expect(pondIdx).toBeGreaterThanOrEqual(0);
      expect(slideIdx).toBeGreaterThan(pondIdx);
      const pondSources = harness.sources.slice(srcStartPond);
      expect(pondSources.length).toBe(2);
      expect(pondSources[1].startArgs[0][0]).toBeGreaterThan(pondSources[0].startArgs[0][0] + 0.03);
      const pondSlideSwept = harness.panners
        .slice(pannerStartPond)
        .some(
          (p) =>
            p.pan.calls.some((c) => c.method === 'setValueAtTime' && Math.abs(c.value ?? 99) < 0.01) &&
            p.pan.calls.some((c) => c.method === 'linearRampToValueAtTime' && Math.abs((c.value ?? 0) - 0.32) < 0.02),
        );
      expect(pondSlideSwept).toBe(true);
      pondEngine.dispose();

      // 28D. 1-by-1 Hold'em Showdown Card-Flip Cadence: 2-card snap with ascending pitch across seats
      const srcStartFlip0 = harness.sources.length;
      await engine.playShowdownCardFlip(0, 3, { seatCompass: 'west' });
      const flip0Sources = harness.sources.slice(srcStartFlip0);
      expect(flip0Sources.length).toBe(2);
      expect(flip0Sources[1].startArgs[0][0]).toBeGreaterThan(flip0Sources[0].startArgs[0][0] + 0.06);
      const srcStartFlip2 = harness.sources.length;
      await engine.playShowdownCardFlip(2, 3, { seatCompass: 'east', isWinner: true });
      const flip2Sources = harness.sources.slice(srcStartFlip2);
      expect(flip2Sources.length).toBe(2);
      expect(flip2Sources[0].playbackRate.value).toBeGreaterThan(flip0Sources[0].playbackRate.value);

      // 28E. Hero Hold'em Hand-Upgrade subtle organic acoustic glint (poker_hand_upgrade.mp3, debounced)
      fetched.length = 0;
      await engine.playHoldemHandUpgrade('two_pair');
      expect(fetched.some((u) => u.includes('poker_hand_upgrade.mp3'))).toBe(true);
      const srcAfterUpgrade = harness.sources.length;
      await engine.playHoldemHandUpgrade('trips'); // debounced within 240ms
      expect(harness.sources.length).toBe(srcAfterUpgrade);
      vi.advanceTimersByTime(300);
      await engine.playHoldemHandUpgrade('monster');
      expect(harness.sources.length).toBeGreaterThan(srcAfterUpgrade);

      // 28F. 250ms Pre-Climax Silence Drop works cleanly AND stays Own-Music-Mode safe (0.0000 leak!)
      engine.triggerPreClimaxSilenceDrop(250);
      expect(engine.getBroadcastMixState().silenceDropActive).toBe(true);
      vi.advanceTimersByTime(260);
      expect(engine.getBroadcastMixState().silenceDropActive).toBe(false);

      engine.setOwnMusicMode(true);
      engine.triggerPreClimaxSilenceDrop(250);
      expect(engine.getBroadcastMixState().silenceDropActive).toBe(false);
      expect(engine.getBroadcastMixState().musicTargetGain).toBe(0);

      engine.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it('29. Stage 10 Gin Rummy & Casino Blackjack Storytelling: Draw Discrimination, Meld Glint, Knock/Layoff, Shoe-to-Box Pan-Sweep, Zero-Action Dealer Peek, Double Peel & 5-Way Deduped Outcomes', async () => {
    vi.useFakeTimers();
    try {
      const harness = installWebAudioHarness({ sampleRate: 48000 });
      const fetched: string[] = [];
      vi.stubGlobal(
        'fetch',
        vi.fn(async (url: string) => {
          fetched.push(String(url));
          return { ok: true, arrayBuffer: async () => harness.makeDurationBytes(0.9) };
        }),
      );

      const engine = createAudioEngine({ musicVolume: 0.58, ambienceVolume: 0.36, sfxVolume: 0.85, ownMusicMode: false });
      await engine.unlock();

      // 29A. Gin Rummy Draw Discrimination: Discard Snatch (+0.12 -> west) vs Blind Stock Pull (-0.14 -> east)
      const pStartDiscard = harness.panners.length;
      await engine.playGinDrawAction('discard_snatch', 'west');
      expect(
        harness.panners.slice(pStartDiscard).some(
          (p) =>
            p.pan.calls.some((c) => c.method === 'setValueAtTime' && Math.abs((c.value ?? 0) - 0.12) < 0.02) &&
            p.pan.calls.some((c) => c.method === 'linearRampToValueAtTime' && Math.abs((c.value ?? 0) - -0.32) < 0.02),
        ),
      ).toBe(true);

      const pStartStock = harness.panners.length;
      await engine.playGinDrawAction('stock_pull', 'east');
      expect(
        harness.panners.slice(pStartStock).some(
          (p) =>
            p.pan.calls.some((c) => c.method === 'setValueAtTime' && Math.abs((c.value ?? 0) - -0.14) < 0.02) &&
            p.pan.calls.some((c) => c.method === 'linearRampToValueAtTime' && Math.abs((c.value ?? 0) - 0.32) < 0.02),
        ),
      ).toBe(true);

      // 29B. Gin Meld Complete (rotates gin_meld_glint & gin_meld_glint_02, debounced 240ms) + Knock Rap + Layoff Flight + Count Tick
      fetched.length = 0;
      await engine.playGinMeldComplete('meld', 'south');
      expect(fetched.some((u) => u.includes('gin_meld_glint'))).toBe(true);
      const srcAfterMeld = harness.sources.length;
      await engine.playGinMeldComplete('knock_ready', 'south'); // debounced within 240ms
      expect(harness.sources.length).toBe(srcAfterMeld);
      vi.advanceTimersByTime(300);
      await engine.playGinMeldComplete('gin_ready', 'south');
      expect(fetched.some((u) => u.includes('gin_meld_glint_02.mp3'))).toBe(true);

      fetched.length = 0;
      await engine.playGinKnockRap(true, 'north');
      expect(engine.getBroadcastMixState().silenceDropActive).toBe(true);
      expect(fetched.some((u) => u.includes('poker_check_tap'))).toBe(true);
      expect(fetched.some((u) => u.includes('cedar_book_thump'))).toBe(true);
      vi.advanceTimersByTime(260);

      const pStartLayoff = harness.panners.length;
      await engine.playGinLayoffFlight(0, 2, 'west', 'east');
      expect(
        harness.panners.slice(pStartLayoff).some(
          (p) =>
            p.pan.calls.some((c) => c.method === 'setValueAtTime' && Math.abs((c.value ?? 0) - -0.32) < 0.02) &&
            p.pan.calls.some((c) => c.method === 'linearRampToValueAtTime' && Math.abs((c.value ?? 0) - 0.32) < 0.02),
        ),
      ).toBe(true);

      const srcStartTick = harness.sources.length;
      await engine.playGinMeldCountTick(2, true, 'north');
      expect(harness.sources.length - srcStartTick).toBe(2);

      // 29C. Blackjack Shoe-to-Box Pan-Sweep (+0.34 -> west -0.32) + +138ms felt-landing snap
      fetched.length = 0;
      const srcStartShoe = harness.sources.length;
      const pStartShoe = harness.panners.length;
      await engine.playBlackjackShoeHit(1, 'west');
      expect(fetched.some((u) => u.includes('blackjack_shoe_slide'))).toBe(true);
      const shoeSources = harness.sources.slice(srcStartShoe);
      expect(shoeSources.length).toBe(2);
      expect(shoeSources[1].startArgs[0][0]).toBeGreaterThan(shoeSources[0].startArgs[0][0] + 0.10);
      expect(
        harness.panners.slice(pStartShoe).some(
          (p) =>
            p.pan.calls.some((c) => c.method === 'setValueAtTime' && Math.abs((c.value ?? 0) - 0.34) < 0.02) &&
            p.pan.calls.some((c) => c.method === 'linearRampToValueAtTime' && Math.abs((c.value ?? 0) - -0.32) < 0.02),
        ),
      ).toBe(true);

      // 29D. Blackjack Dealer Peek uses pure physical foley (ZERO blackjack_dealer_peek_suspense.mp3 action music!)
      fetched.length = 0;
      await engine.playBlackjackDealerPeek('peek_lift', 'north');
      expect(fetched.some((u) => u.includes('poker_hole_squeeze.mp3'))).toBe(true);
      expect(fetched.some((u) => u.includes('blackjack_dealer_peek_suspense'))).toBe(false);
      expect(engine.getBroadcastMixState().silenceDropActive).toBe(true);
      vi.advanceTimersByTime(260);
      await engine.playBlackjackDealerPeek('hole_flip', 'north');

      // 29E. Double-Down Corner Peel unlocks poker_hole_squeeze.mp3 + Split divergent L/R pan-sweep + Double 250ms drop
      const bjFresh = createAudioEngine({ musicVolume: 0.58, ambienceVolume: 0.36, sfxVolume: 0.85, ownMusicMode: false });
      await bjFresh.unlock();
      fetched.length = 0;
      await bjFresh.updateCardSqueezeProgress(0.16, 0.5, 'blackjack_double');
      expect(fetched.some((u) => u.includes('poker_hole_squeeze.mp3'))).toBe(true);
      bjFresh.endCardSqueeze();

      const pStartSplit = harness.panners.length;
      await bjFresh.playBlackjackAction('split', 'south');
      const splitPanners = harness.panners.slice(pStartSplit);
      expect(splitPanners.some((p) => p.pan.calls.some((c) => c.method === 'linearRampToValueAtTime' && (c.value ?? 0) < -0.1))).toBe(true);
      expect(splitPanners.some((p) => p.pan.calls.some((c) => c.method === 'linearRampToValueAtTime' && (c.value ?? 0) > 0.1))).toBe(true);

      await bjFresh.playBlackjackAction('double', 'east');
      expect(bjFresh.getBroadcastMixState().silenceDropActive).toBe(true);
      vi.advanceTimersByTime(260);

      // 29F. Unmistakable 5-Way Blackjack Outcomes + Ceramic Chips (NO scorepad_pencil!) + Zero Dealer-Bust Double-Fire!
      bjFresh.setActiveGame('blackjack');
      fetched.length = 0;
      await bjFresh.playHandOutcomeSting('win_hand');
      expect(fetched.some((u) => u.includes('chip_pot_sweep.mp3'))).toBe(true);
      expect(fetched.some((u) => u.includes('scorepad_pencil'))).toBe(false);

      vi.advanceTimersByTime(300);
      fetched.length = 0;
      const srcBeforeBust = harness.sources.length;
      await bjFresh.playHandOutcomeSting('win_hand', { isDealerBust: true });
      expect(fetched.some((u) => u.includes('blackjack_dealer_bust.mp3'))).toBe(true);
      const srcAfterBust = harness.sources.length;
      await bjFresh.playBlackjackDealerBustTableCelebrate(); // deduped within 650ms!
      expect(harness.sources.length).toBe(srcAfterBust);
      expect(srcAfterBust).toBeGreaterThan(srcBeforeBust);

      vi.advanceTimersByTime(700);
      fetched.length = 0;
      await bjFresh.playHandOutcomeSting('win_hand', { isNatural21: true });
      expect(fetched.some((u) => u.includes('blackjack_natural_21.mp3'))).toBe(true);

      vi.advanceTimersByTime(300);
      fetched.length = 0;
      await bjFresh.playHandOutcomeSting('push_hand');
      expect(fetched.some((u) => u.includes('hand_push_cadence.mp3'))).toBe(true);

      // [S10-AUD-ALPHA-02] Mechanical 240ms anti-stack dedupe on chip_pot_sweep (zero 1ms double-rake in 4P Blackjack!)
      vi.advanceTimersByTime(400);
      const srcBeforeSweep = harness.sources.length;
      await bjFresh.play('chip_pot_sweep');
      const srcAfterFirstSweep = harness.sources.length;
      expect(srcAfterFirstSweep).toBeGreaterThan(srcBeforeSweep);
      await bjFresh.play('chip_pot_sweep'); // suppressed within 240ms!
      expect(harness.sources.length).toBe(srcAfterFirstSweep);

      bjFresh.dispose();
      engine.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it('30. Stage 10 Extension: Flop 3-Card Hand-Upgrade Delay (275ms vs 140ms Turn), Calibrated Card-Club Menu UI Foley & Human South Gin Draw Discrimination', async () => {
    vi.useFakeTimers();
    try {
      const harness = installWebAudioHarness({ sampleRate: 48000 });
      const fetched: string[] = [];
      vi.stubGlobal(
        'fetch',
        vi.fn(async (url: string) => {
          fetched.push(String(url));
          return { ok: true, arrayBuffer: async () => harness.makeDurationBytes(0.9) };
        }),
      );
      const engine = createAudioEngine({
        musicVolume: 0.58,
        ambienceVolume: 0.36,
        sfxVolume: 0.85,
        ownMusicMode: false,
      });
      await engine.unlock();

      // 30A. Hold'em Flop 3-card cascade waits 275ms (clearing Flop Card #3 at 240ms) while Turn stays at 140ms!
      harness.advanceTime(9.0);
      const tFlop = harness.getTime();
      const srcBeforeFlop = harness.sources.length;
      await engine.playHoldemHandUpgrade('pair', { street: 'flop' });
      const flopSrc = harness.sources.slice(srcBeforeFlop).filter((s) => !s.loop).at(-1);
      expect(flopSrc).toBeDefined();
      expect(flopSrc!.startArgs[0][0]).toBeGreaterThanOrEqual(tFlop + 0.26);
      expect(flopSrc!.startArgs[0][0]).toBeLessThanOrEqual(tFlop + 0.30);

      vi.advanceTimersByTime(300);
      harness.advanceTime(2.0);
      const tTurn = harness.getTime();
      const srcBeforeTurn = harness.sources.length;
      await engine.playHoldemHandUpgrade('two_pair', { street: 'turn' });
      const turnSrc = harness.sources.slice(srcBeforeTurn).filter((s) => !s.loop).at(-1);
      expect(turnSrc).toBeDefined();
      expect(turnSrc!.startArgs[0][0]).toBeGreaterThanOrEqual(tTurn + 0.12);
      expect(turnSrc!.startArgs[0][0]).toBeLessThanOrEqual(tTurn + 0.17);

      // 30B. Calibrated Card-Club Menu UI Foley (tray_open/tray_close pan motion + toggle_snap + chip_splash >= 0.54)
      fetched.length = 0;
      const pBeforeMenu = harness.panners.length;
      const gBeforeMenu = harness.gains.length;
      await engine.playMenuUiFoley('tray_open');
      await engine.playMenuUiFoley('tray_close');
      await engine.playMenuUiFoley('toggle_snap');
      await engine.playMenuUiFoley('chip_splash');
      expect(fetched.some((u) => u.includes('ui_tray_open.mp3'))).toBe(true);
      expect(fetched.some((u) => u.includes('ui_tray_close.mp3'))).toBe(true);
      expect(fetched.some((u) => u.includes('ui_toggle_snap.mp3'))).toBe(true);
      expect(fetched.some((u) => u.includes('chip_splash.mp3'))).toBe(true);
      const menuPanners = harness.panners.slice(pBeforeMenu);
      expect(menuPanners.some((p) => p.pan.calls.some((c) => c.method === 'setValueAtTime' && Math.abs((c.value ?? 0) - -0.05) < 0.01))).toBe(true);
      expect(menuPanners.some((p) => p.pan.calls.some((c) => c.method === 'setValueAtTime' && Math.abs((c.value ?? 0) - 0.04) < 0.01))).toBe(true);
      const menuGains = harness.gains.slice(gBeforeMenu).map((g) => g.gain.value);
      expect(menuGains.filter((v) => v >= 0.53 && v <= 0.60).length).toBeGreaterThanOrEqual(4);

      // [S10X-AUD-UI-01/02] Mechanical 90ms per-kind anti-stack dedupe kills 2x/3x 0ms menu double-fires
      // (Venues/Decks/Rivals/Camera/Escape) while allowing crisp deliberate taps >= 100ms apart!
      vi.advanceTimersByTime(110);
      const srcBeforeTripleSnap = harness.sources.length;
      await Promise.all([
        engine.playMenuUiFoley('toggle_snap'),
        engine.playMenuUiFoley('toggle_snap'),
        engine.playMenuUiFoley('toggle_snap'),
      ]);
      expect(harness.sources.length - srcBeforeTripleSnap).toBe(1);
      await Promise.all([
        engine.playMenuUiFoley('tray_close'),
        engine.playMenuUiFoley('tray_close'),
      ]);
      expect(harness.sources.length - srcBeforeTripleSnap).toBe(2);
      vi.advanceTimersByTime(100);
      await engine.playMenuUiFoley('toggle_snap');
      expect(harness.sources.length - srcBeforeTripleSnap).toBe(3);

      // 30C. Human South Gin Draw Discrimination ('discard_snatch' +0.12->0 + snap vs 'stock_pull' -0.14->0 muted 8.6kHz)
      const pBeforeHumanGin = harness.panners.length;
      const srcBeforeHumanGin = harness.sources.length;
      await engine.playGinDrawAction('discard_snatch', 'south');
      expect(harness.sources.length - srcBeforeHumanGin).toBe(2);
      expect(
        harness.panners.slice(pBeforeHumanGin).some(
          (p) =>
            p.pan.calls.some((c) => c.method === 'setValueAtTime' && Math.abs((c.value ?? 0) - 0.12) < 0.01) &&
            p.pan.calls.some((c) => c.method === 'linearRampToValueAtTime' && Math.abs((c.value ?? 0) - 0) < 0.01),
        ),
      ).toBe(true);

      const pBeforeHumanStock = harness.panners.length;
      const fBeforeHumanStock = harness.filters.length;
      await engine.playGinDrawAction('stock_pull', 'south');
      expect(
        harness.panners.slice(pBeforeHumanStock).some(
          (p) =>
            p.pan.calls.some((c) => c.method === 'setValueAtTime' && Math.abs((c.value ?? 0) - -0.14) < 0.01) &&
            p.pan.calls.some((c) => c.method === 'linearRampToValueAtTime' && Math.abs((c.value ?? 0) - 0) < 0.01),
        ),
      ).toBe(true);
      expect(harness.filters.slice(fBeforeHumanStock).some((f) => f.frequency.value <= 8700)).toBe(true);

      engine.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it('31. Stage 11 Hearts & Crazy Eights Storytelling: Reconnected Hero Stings, Shoot Moon Climax, Directional Pass-3, Weighted Trick Sweep, Crazy Eights 5 Verbs, Last-Card Alert & 0.0000 Own Music Leak', async () => {
    vi.useFakeTimers();
    try {
      const harness = installWebAudioHarness({ sampleRate: 48000 });
      const fetched: string[] = [];
      vi.stubGlobal(
        'fetch',
        vi.fn(async (url: string) => {
          fetched.push(String(url));
          return { ok: true, arrayBuffer: async () => harness.makeDurationBytes(0.9) };
        }),
      );
      const engine = createAudioEngine({
        musicVolume: 0.58,
        ambienceVolume: 0.36,
        sfxVolume: 0.82,
        ownMusicMode: false,
      });
      await engine.unlock();
      engine.setActiveGame('hearts');

      // 31A. Reconnected Stage 11 Hero Stings: hearts_broken, qspade (with 180ms pre-shock silence drop), rotating crazy_eight_wild, and elevated shoot_moon!
      fetched.length = 0;
      await engine.playMicroWinCelebration('hearts_broken', { seatCompass: 'west' });
      expect(fetched.some((u) => u.includes('hearts_broken_sting.mp3'))).toBe(true);

      vi.advanceTimersByTime(300);
      fetched.length = 0;
      await engine.playMicroWinCelebration('qspade', { seatCompass: 'east' });
      expect(fetched.some((u) => u.includes('qspade_shock.mp3'))).toBe(true);
      expect(engine.getBroadcastMixState().silenceDropActive).toBe(true);
      vi.advanceTimersByTime(260);
      expect(engine.getBroadcastMixState().silenceDropActive).toBe(false);

      fetched.length = 0;
      await engine.playShowdownStinger('shoot_moon');
      expect(fetched.some((u) => u.includes('cedar_book_thump.wav'))).toBe(true);
      expect(fetched.some((u) => u.includes('card_riffle_01.mp3'))).toBe(true);
      expect(fetched.some((u) => u.includes('win_ceremony'))).toBe(true);
      expect(fetched.some((u) => u.includes('cap_fanfare.mp3'))).toBe(false);
      vi.advanceTimersByTime(300);

      // Rotating crazy_eight_wild alternates between swagger & swagger_02
      engine.setActiveGame('crazy_eights');
      fetched.length = 0;
      await engine.playCrazyEightsAction('wild_slam', 'north');
      vi.advanceTimersByTime(220);
      await engine.playCrazyEightsAction('wild_slam', 'west');
      expect(fetched.some((u) => u.includes('crazy_eight_wild_swagger.mp3'))).toBe(true);
      expect(fetched.some((u) => u.includes('crazy_eight_wild_swagger_02.mp3'))).toBe(true);

      // 31B. Hearts Pass-3 Directional Stereo Sweeps ('left' -> -0.36 + arrival whisper/tuck = 5 layers, 'right' -> +0.36, 'hold' calm double tap)
      const pBeforePassLeft = harness.panners.length;
      const srcBeforePassLeft = harness.sources.length;
      await engine.playHeartsPassExchange('left');
      expect(harness.sources.length - srcBeforePassLeft).toBe(5);
      expect(
        harness.panners.slice(pBeforePassLeft).some(
          (p) => p.pan.calls.some((c) => c.method === 'linearRampToValueAtTime' && Math.abs((c.value ?? 0) - -0.36) < 0.01),
        ),
      ).toBe(true);

      vi.advanceTimersByTime(300);
      const pBeforePassRight = harness.panners.length;
      await engine.playHeartsPassExchange('right');
      expect(
        harness.panners.slice(pBeforePassRight).some(
          (p) => p.pan.calls.some((c) => c.method === 'linearRampToValueAtTime' && Math.abs((c.value ?? 0) - 0.36) < 0.01),
        ),
      ).toBe(true);

      vi.advanceTimersByTime(300);
      const srcBeforeHold = harness.sources.length;
      await engine.playHeartsPassExchange('hold');
      expect(harness.sources.length - srcBeforeHold).toBe(2);

      // 31C. Hearts Trick Sweep (clean 0-pt 2-layer vs weighted penalty 3-layer with book_thump center -> winner)
      const pBeforeClean = harness.panners.length;
      const srcBeforeClean = harness.sources.length;
      await engine.playHeartsTrickSweep('west', 0);
      expect(harness.sources.length - srcBeforeClean).toBe(2);
      expect(
        harness.panners.slice(pBeforeClean).some(
          (p) =>
            p.pan.calls.some((c) => c.method === 'setValueAtTime' && Math.abs(c.value ?? 99) < 0.01) &&
            p.pan.calls.some((c) => c.method === 'linearRampToValueAtTime' && Math.abs((c.value ?? 0) - -0.32) < 0.01),
        ),
      ).toBe(true);

      vi.advanceTimersByTime(220);
      const tPenalty = harness.getTime();
      const srcBeforePenalty = harness.sources.length;
      await engine.playHeartsTrickSweep('east', 13);
      const penaltySources = harness.sources.slice(srcBeforePenalty).filter((s) => !s.loop);
      expect(penaltySources.length).toBe(3);
      expect(penaltySources.some((s) => s.startArgs[0][0] >= tPenalty + 0.135)).toBe(true);

      // 31D. Crazy Eights remaining verbs: play_match, suit_declared (loupe_chime), stock_draw (-0.14->seat 8.6kHz), stock_recycle (riffle)
      const srcBeforeMatch = harness.sources.length;
      await engine.playCrazyEightsAction('play_match', 'south');
      expect(harness.sources.length - srcBeforeMatch).toBe(2);

      fetched.length = 0;
      await engine.playCrazyEightsAction('suit_declared', 'north');
      expect(fetched.some((u) => u.includes('loupe_chime.mp3'))).toBe(true);

      // [S11-AUD-ALPHA-01] Regression lock: wild_slam firing 2ms after suit_declared staggers swagger by +240ms (zero 6ms clash!)
      vi.advanceTimersByTime(5);
      const tPostSuit = harness.getTime();
      const srcBeforeStagger = harness.sources.length;
      await engine.playCrazyEightsAction('wild_slam', 'south');
      const staggerSrc = harness.sources.slice(srcBeforeStagger).filter((s) => !s.loop);
      expect(staggerSrc.length).toBe(1);
      expect(staggerSrc[0].startArgs[0][0]).toBeGreaterThanOrEqual(tPostSuit + 0.22);

      const pBeforeC8Draw = harness.panners.length;
      const fBeforeC8Draw = harness.filters.length;
      await engine.playCrazyEightsAction('stock_draw', 'east');
      expect(
        harness.panners.slice(pBeforeC8Draw).some(
          (p) =>
            p.pan.calls.some((c) => c.method === 'setValueAtTime' && Math.abs((c.value ?? 0) - -0.14) < 0.01) &&
            p.pan.calls.some((c) => c.method === 'linearRampToValueAtTime' && Math.abs((c.value ?? 0) - 0.32) < 0.01),
        ),
      ).toBe(true);
      expect(harness.filters.slice(fBeforeC8Draw).some((f) => f.frequency.value <= 8700)).toBe(true);

      const srcBeforeRecycle = harness.sources.length;
      const tRecycle = harness.getTime();
      await engine.playCrazyEightsAction('stock_recycle');
      const recycleSources = harness.sources.slice(srcBeforeRecycle).filter((s) => !s.loop);
      expect(recycleSources.length).toBe(3);
      expect(recycleSources.some((s) => s.startArgs[0][0] >= tRecycle + 0.30)).toBe(true);

      // 31E. Zero-Action-Music Last-Card / Moon-Watch Alert (1200ms anti-spam cooldown + Own Music Mode 0.0000 leak!)
      engine.setOwnMusicMode(true);
      fetched.length = 0;
      const srcBeforeAlert = harness.sources.length;
      await engine.playLastCardAlert('west');
      await engine.playLastCardAlert('west'); // deduped inside 1200ms window!
      expect(harness.sources.length - srcBeforeAlert).toBe(3);
      expect(fetched.some((u) => u.includes('brass_coin.mp3'))).toBe(true);
      expect(fetched.some((u) => u.includes('/music/'))).toBe(false);
      expect(fetched.some((u) => u.includes('tension_pulse'))).toBe(false);

      vi.advanceTimersByTime(1250);
      await engine.playLastCardAlert('east');
      expect(harness.sources.length - srcBeforeAlert).toBe(6);

      engine.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it('32. Stage 11 Round 2: Hearts Full-Arc <180ms Anti-Collision & Shoot-Moon Dedupe + Crazy Eights Action Club (+2/+4/+6 Draw Stack, Reverse Spin, Skip Tap & Triple-Beat Alert Stagger)', async () => {
    vi.useFakeTimers();
    try {
      const harness = installWebAudioHarness({ sampleRate: 48000 });
      const fetched: string[] = [];
      vi.stubGlobal(
        'fetch',
        vi.fn(async (url: string) => {
          fetched.push(String(url));
          return { ok: true, arrayBuffer: async () => harness.makeDurationBytes(0.9) };
        }),
      );
      const engine = createAudioEngine({
        musicVolume: 0.58,
        ambienceVolume: 0.36,
        sfxVolume: 0.82,
        ownMusicMode: false,
      });
      await engine.unlock();
      engine.setActiveGame('hearts');

      // 32A. Hearts Anti-Collision #1: Q♠ breaks Hearts on same card -> qspade owns shock beat, hearts_broken suppresses colliding sting!
      fetched.length = 0;
      await engine.playMicroWinCelebration('qspade', { seatCompass: 'east' });
      expect(fetched.some((u) => u.includes('qspade_shock.mp3'))).toBe(true);
      fetched.length = 0;
      const srcBeforeHbSuppressed = harness.sources.length;
      await engine.playMicroWinCelebration('hearts_broken', { seatCompass: 'east' });
      expect(fetched.some((u) => u.includes('hearts_broken_sting.mp3'))).toBe(false);
      expect(harness.sources.length - srcBeforeHbSuppressed).toBe(1); // clean card snap only!

      // 32B. Hearts Anti-Collision #2: Moon Watch alert firing right after Q♠ staggers cleanly by +320ms (zero <180ms clash!)
      const tMoonAlert = harness.getTime();
      const srcBeforeMoonAlert = harness.sources.length;
      await engine.playLastCardAlert('west');
      const moonAlertSources = harness.sources.slice(srcBeforeMoonAlert).filter((s) => !s.loop);
      expect(moonAlertSources.length).toBe(3);
      expect(moonAlertSources[0].startArgs[0][0]).toBeGreaterThanOrEqual(tMoonAlert + 0.30);

      // 32C. Hearts Anti-Collision #3: If hearts_broken fires first and Q♠ fires 40ms later, Q♠ staggers +220ms!
      vi.advanceTimersByTime(1500);
      await engine.playMicroWinCelebration('hearts_broken', { seatCompass: 'west' });
      vi.advanceTimersByTime(40);
      const tQAfterHb = harness.getTime();
      const srcBeforeQAfterHb = harness.sources.length;
      await engine.playMicroWinCelebration('qspade', { seatCompass: 'north' });
      const qAfterSources = harness.sources.slice(srcBeforeQAfterHb).filter((s) => !s.loop);
      expect(qAfterSources.length).toBe(2);
      expect(qAfterSources[0].startArgs[0][0]).toBeGreaterThanOrEqual(tQAfterHb + 0.20);

      // 32D. Shoot the Moon -> Round-End win_hand outcome dedupes cleanly within 2200ms (zero double win_ceremony!)
      vi.advanceTimersByTime(500);
      const srcBeforeMoon = harness.sources.length;
      await engine.playShowdownStinger('shoot_moon');
      const srcAfterMoon = harness.sources.length;
      expect(srcAfterMoon).toBeGreaterThan(srcBeforeMoon);
      vi.advanceTimersByTime(400);
      await engine.playHandOutcomeSting('win_hand');
      expect(harness.sources.length).toBe(srcAfterMoon); // deduped cleanly!
      for (let i = 0; i < 6; i += 1) await Promise.resolve();

      // 32E. Crazy Eights Action Club: +2 -> +4 -> +6 ascending pitch escalation on draw_stack!
      engine.setActiveGame('crazy_eights');
      const getMaxRate = async (stackCount: number) => {
        const idx = harness.sources.length;
        await engine.playCrazyEightsAction('draw_stack', 'north', { stackCount });
        const added = harness.sources.slice(idx).filter((s) => !s.loop);
        expect(added.length).toBe(3);
        return Math.max(...added.map((s) => s.playbackRate.value));
      };
      const ratePlus2 = await getMaxRate(2);
      const ratePlus4 = await getMaxRate(4);
      const ratePlus6 = await getMaxRate(6);
      expect(ratePlus4).toBeGreaterThan(ratePlus2 + 0.08);
      expect(ratePlus6).toBeGreaterThan(ratePlus4 + 0.08);

      // 32F. Crazy Eights Action Club: reverse_spin (counter-panned sweep) & skip_tap (dry knuckle double-tap)
      const pBeforeRev = harness.panners.length;
      const srcBeforeRev = harness.sources.length;
      await engine.playCrazyEightsAction('reverse_spin', 'east');
      expect(harness.sources.length - srcBeforeRev).toBe(3);
      expect(
        harness.panners.slice(pBeforeRev).some(
          (p) => p.pan.calls.some((c) => c.method === 'linearRampToValueAtTime'),
        ),
      ).toBe(true);

      fetched.length = 0;
      const srcBeforeSkip = harness.sources.length;
      await engine.playCrazyEightsAction('skip_tap', 'west');
      expect(harness.sources.length - srcBeforeSkip).toBe(2);
      expect(fetched.some((u) => u.includes('poker_check_tap'))).toBe(true);

      // 32G. Crazy Eights Triple-Beat Anti-Collision: suit_declared -> wild_slam (+240ms) -> 1 CARD! alert (+320ms) + 0.0000 Own Music leak!
      vi.advanceTimersByTime(1500);
      engine.setOwnMusicMode(true);
      fetched.length = 0;
      const tTriple = harness.getTime();
      await engine.playCrazyEightsAction('suit_declared', 'south');
      const srcBeforeWild3 = harness.sources.length;
      await engine.playCrazyEightsAction('wild_slam', 'south');
      const wild3 = harness.sources.slice(srcBeforeWild3).filter((s) => !s.loop);
      expect(wild3[0].startArgs[0][0]).toBeGreaterThanOrEqual(tTriple + 0.22);
      const srcBeforeLast3 = harness.sources.length;
      await engine.playLastCardAlert('south');
      const last3 = harness.sources.slice(srcBeforeLast3).filter((s) => !s.loop);
      expect(last3[0].startArgs[0][0]).toBeGreaterThanOrEqual(tTriple + 0.30);
      expect(fetched.some((u) => u.includes('/music/'))).toBe(false);

      // 32H. Stage 11 R2 Live Alpha Catch (`[S11R2-AUD-ALPHA-01]`): `wool_felt` slide fires ONE crisp `card_slide`
      // + ONE damped wool-felt `felt_tap` cushion settle (ZERO 12ms double `card_slide` flam on Hearts Pass-3 clicks!).
      const woolSlideEngine = createAudioEngine({ sfxVolume: 0.85, ownMusicMode: true });
      await woolSlideEngine.unlock();
      fetched.length = 0;
      const srcBeforeWoolSlide = harness.sources.length;
      await woolSlideEngine.playSeatedCardAction('slide', 'south', 'wool_felt');
      const woolSlideSources = harness.sources.slice(srcBeforeWoolSlide).filter((s) => !s.loop);
      expect(woolSlideSources.length).toBe(2);
      const woolCardSlideUrls = fetched.filter((u) => u.includes('card_slide_'));
      const woolFeltTapUrls = fetched.filter((u) => u.includes('felt_tap_'));
      expect(woolCardSlideUrls.length).toBe(1);
      expect(woolFeltTapUrls.length).toBe(1);
      woolSlideEngine.dispose();

      engine.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it('33. Stage 12 Old Maid (2-4P) & Classic War (2P: Classic/Blitz/Tactical) Full Acoustic Arcs + S12-PRE-06 171-Asset Dead-Stem Prune Lock', async () => {
    vi.useFakeTimers();
    try {
      const harness = installWebAudioHarness({ sampleRate: 48000 });
      const fetched: string[] = [];
      vi.stubGlobal(
        'fetch',
        vi.fn(async (url: string) => {
          fetched.push(String(url));
          return { ok: true, arrayBuffer: async () => harness.makeDurationBytes(0.85) };
        }),
      );

      // 33A. S12-PRE-06 Prune Lock + Stage 13 Chunk 1 Additions: 176 runtime assets, ZERO dead banned suspense stems in manifest or on disk!
      const runtimeUrls = getAllRuntimeAudioAssetUrls();
      expect(TRACK_PHONE_EQ_TRIM_DB.length).toBe(14);
      const rawPhoneLufs = [-19.9, -20.6, -19.5, -20.6, -18.9, -20.7, -19.0, -20.3, -20.5, -20.9, -20.7, -20.7, -21.1, -19.0];
      const effPhoneLufs = rawPhoneLufs.map((v, i) => v + (TRACK_PHONE_EQ_TRIM_DB[i] ?? 0));
      expect(Math.max(...effPhoneLufs) - Math.min(...effPhoneLufs)).toBeLessThan(1.15); // 0.00 dB << 1.15 dB!
      expect(runtimeUrls.length).toBe(178);
      for (const pruned of [
        'poker_river_sweat.mp3',
        'poker_all_in_runout.mp3',
        'blackjack_dealer_peek_suspense.mp3',
        'tv_dramatic_riser.mp3',
        'tension_pulse.mp3',
      ]) {
        expect(runtimeUrls.some((u) => u.includes(pruned)), `${pruned} must stay pruned`).toBe(false);
      }

      const engine = createAudioEngine({
        musicVolume: 0.58,
        ambienceVolume: 0.36,
        sfxVolume: 0.84,
        ownMusicMode: false,
      });
      await engine.unlock();
      engine.setActiveGame('old_maid');

      // 33B. Old Maid Pair Lay alternates old_maid_pair_lift & _02; SAFE ✓ exit dedupes trailing pair_lay!
      fetched.length = 0;
      await engine.playOldMaidBeat('pair_lay', 'west');
      vi.advanceTimersByTime(260);
      await engine.playOldMaidBeat('pair_lay', 'east');
      expect(fetched.some((u) => u.includes('old_maid_pair_lift.mp3'))).toBe(true);
      expect(fetched.some((u) => u.includes('old_maid_pair_lift_02.mp3'))).toBe(true);

      vi.advanceTimersByTime(500);
      fetched.length = 0;
      const srcBeforeSafe = harness.sources.length;
      await engine.playOldMaidBeat('safe_exit', 'north');
      const srcAfterSafe = harness.sources.length;
      expect(srcAfterSafe - srcBeforeSafe).toBe(3);
      expect(fetched.some((u) => u.includes('brass_coin.mp3'))).toBe(true);
      // Trailing pair_lay within 420ms is suppressed cleanly so final pair does not clash with SAFE ✓ exit!
      await engine.playOldMaidBeat('pair_lay', 'north');
      expect(harness.sources.length).toBe(srcAfterSafe);

      // 33C. Old Maid Q♠ mid-hand pluck shock & Plate 06 Final-2 3-layer tactile entry + Donor Pluck 140ms hover anti-smear!
      vi.advanceTimersByTime(500);
      fetched.length = 0;
      await engine.playOldMaidBeat('queen_caught', 'south');
      expect(fetched.some((u) => u.includes('qspade_shock.mp3'))).toBe(true);

      vi.advanceTimersByTime(650);
      const final2Engine = createAudioEngine({ sfxVolume: 0.84, ownMusicMode: true });
      await final2Engine.unlock();
      fetched.length = 0;
      const srcBeforeFinal2 = harness.sources.length;
      await final2Engine.playOldMaidBeat('final_two_enter');
      expect(harness.sources.length - srcBeforeFinal2).toBe(3);
      expect(fetched.some((u) => u.includes('cedar_book_thump.wav'))).toBe(true);
      expect(fetched.some((u) => u.includes('card_fiddle_whisper_02.mp3'))).toBe(true);
      expect(fetched.some((u) => u.includes('brass_coin.mp3'))).toBe(true);
      final2Engine.dispose();

      vi.advanceTimersByTime(400);
      await engine.playOldMaidBeat('donor_pluck', 'west');
      const countSfx = () => harness.sources.filter((s) => !s.loop).length;
      const srcAfterPluck = countSfx();
      vi.advanceTimersByTime(50);
      await engine.playHandFanScrub(1, 5, 0.8); // suppressed inside 140ms post-pluck anti-smear guard!
      expect(countSfx()).toBe(srcAfterPluck);
      vi.advanceTimersByTime(110);
      await engine.playHandFanScrub(2, 5, 0.8); // allowed cleanly after 140ms!
      expect(countSfx()).toBe(srcAfterPluck + 1);

      // 33D. Classic War: War #1 -> war_tie_clash; Depth >= 2 -> tv_fight_bell_clash + war_tie_clash; Tactical Pick; Blitz urgency; War Near Miss decoupled from Old Maid!
      engine.setActiveGame('classic_war');
      vi.advanceTimersByTime(400);
      fetched.length = 0;
      await engine.playWarAction('war_tie_depth', { warDepth: 1 });
      expect(fetched.some((u) => u.includes('war_tie_clash.mp3'))).toBe(true);
      expect(fetched.some((u) => u.includes('tv_fight_bell_clash.mp3'))).toBe(false);

      vi.advanceTimersByTime(300);
      fetched.length = 0;
      const srcBeforeWar2 = harness.sources.filter((s) => !s.loop).length;
      await engine.playWarAction('war_tie_depth', { warDepth: 2 });
      expect(fetched.some((u) => u.includes('tv_fight_bell_clash.mp3'))).toBe(true);
      expect(harness.sources.filter((s) => !s.loop).length - srcBeforeWar2).toBe(4); // twin slaps + bell + pitched war_tie_clash!

      vi.advanceTimersByTime(300);
      const tacticalEngine = createAudioEngine({ sfxVolume: 0.84, ownMusicMode: true });
      await tacticalEngine.unlock();
      tacticalEngine.setActiveGame('classic_war');
      fetched.length = 0;
      const srcBeforeTactical = harness.sources.filter((s) => !s.loop).length;
      await tacticalEngine.playWarAction('tactical_pick', { seatCompass: 'south' });
      expect(harness.sources.filter((s) => !s.loop).length - srcBeforeTactical).toBe(2);
      expect(fetched.some((u) => u.includes('poker_check_tap.mp3'))).toBe(true);
      expect(fetched.some((u) => u.includes('card_slide'))).toBe(true);
      tacticalEngine.dispose();

      fetched.length = 0;
      await engine.playWarAction('war_near_miss', { seatCompass: 'south' });
      expect(fetched.some((u) => u.includes('clutch_card_snap.mp3'))).toBe(true);
      expect(fetched.some((u) => u.includes('old_maid_pair_lift'))).toBe(false);

      // 33E. South vs North 2P War Spoils Differentiation (North softer lowpass <= 8000 Hz) + Royal Shimmer + Own Music Mode 0.0000 leak!
      const fBeforeSouth = harness.filters.length;
      await engine.playWarPotSweep(8, 'south');
      const southMinLp = Math.min(...harness.filters.slice(fBeforeSouth).map((f) => f.frequency.value));
      const fBeforeNorth = harness.filters.length;
      await engine.playWarPotSweep(8, 'north');
      const northMinLp = Math.min(...harness.filters.slice(fBeforeNorth).map((f) => f.frequency.value));
      expect(northMinLp).toBeLessThanOrEqual(8000);
      expect(southMinLp).toBeGreaterThan(northMinLp);

      fetched.length = 0;
      await engine.playWarSpoilsRoyalReveal(0, 2, true);
      expect(fetched.some((u) => u.includes('war_royal_shimmer.mp3'))).toBe(true);

      const blitzEngine = createAudioEngine({ sfxVolume: 0.84, ownMusicMode: true });
      await blitzEngine.unlock();
      fetched.length = 0;
      const srcBeforeBlitz = harness.sources.filter((s) => !s.loop).length;
      await blitzEngine.playWarAction('blitz_final_stretch', { roundsRemaining: 2 });
      expect(harness.sources.filter((s) => !s.loop).length - srcBeforeBlitz).toBe(3);
      expect(fetched.some((u) => u.includes('brass_coin.mp3'))).toBe(true);
      expect(fetched.some((u) => u.includes('/music/'))).toBe(false);
      blitzEngine.dispose();

      // 33F. Regression lock for Stage 12 Alpha catches (`[S12-AUD-ALPHA-01/02]`):
      // Even when 6 hardware nodes are already active (music + ambience + 4 meld/slide foley nodes),
      // `playOldMaidBeat('pair_lay')` schedules `old_maid_pair_lift` FIRST so slot #7 ALWAYS plays the hero pair lift
      // (never starved by trailing snaps!) while keeping `liveSet.size <= 7`, and a 2-card `playWarPotSweep(2, 'south')`
      // uses 3 lean layers so an immediate next flip keeps both `slap` + `card_snap`!
      const stressEngine = createAudioEngine({ sfxVolume: 0.84, ownMusicMode: true });
      await stressEngine.unlock();
      stressEngine.setActiveGame('old_maid');
      const liveSet = (stressEngine as unknown as { liveHardwareSourceNodes: Set<AudioBufferSourceNode> }).liveHardwareSourceNodes;
      for (let i = 0; i < 6; i += 1) liveSet.add({} as AudioBufferSourceNode);
      const srcBeforeStressPair = harness.sources.filter((s) => !s.loop).length;
      await stressEngine.playOldMaidBeat('pair_lay', 'south');
      const pairSpawned = harness.sources.filter((s) => !s.loop).slice(srcBeforeStressPair);
      expect(pairSpawned.length).toBeGreaterThanOrEqual(1); // Claimed slot #7 for hero `old_maid_pair_lift`!
      expect(pairSpawned[0]?.startArgs?.[0]?.[0]).toBeGreaterThanOrEqual(0.06); // delaySec = 0.068s (`liftUrl` scheduled FIRST before `card_snap` at 0ms!)
      expect(liveSet.size).toBeLessThanOrEqual(7);

      const warSweepEngine = createAudioEngine({ sfxVolume: 0.84, ownMusicMode: true });
      await warSweepEngine.unlock();
      warSweepEngine.setActiveGame('classic_war');
      const srcBefore2CardSweep = harness.sources.filter((s) => !s.loop).length;
      await warSweepEngine.playWarPotSweep(2, 'south');
      expect(harness.sources.filter((s) => !s.loop).length - srcBefore2CardSweep).toBe(3);
      const srcBeforeWarFlip = harness.sources.filter((s) => !s.loop).length;
      await warSweepEngine.playSeatedCardAction('slap', 'south');
      expect(harness.sources.filter((s) => !s.loop).length - srcBeforeWarFlip).toBe(2);
      warSweepEngine.dispose();
      stressEngine.dispose();

      engine.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it('34. Stage 13 Ultra Chunk 1: Tripod Clutch Hush (-5.5 dB / 200ms + 2.6s Auto-Release) & Deciding-Card Impact, 6-State Physical Tell Foley (>= 1400ms Cooldown), Boss Crown Victory & Go Fish Endgame Anti-Splotch', async () => {
    vi.useFakeTimers();
    try {
      const harness = installWebAudioHarness({ sampleRate: 48000 });
      const fetched: string[] = [];
      vi.stubGlobal(
        'fetch',
        vi.fn(async (url: string) => {
          fetched.push(String(url));
          return { ok: true, arrayBuffer: async () => harness.makeDurationBytes(0.85) };
        }),
      );

      // 34A. All 5 new Stage 13 zero-vocal acoustic assets exist on disk and in runtime manifest!
      const runtimeUrls = getAllRuntimeAudioAssetUrls();
      expect(TRACK_PHONE_EQ_TRIM_DB.length).toBe(14);
      const rawPhoneLufs = [-19.9, -20.6, -19.5, -20.6, -18.9, -20.7, -19.0, -20.3, -20.5, -20.9, -20.7, -20.7, -21.1, -19.0];
      const effPhoneLufs = rawPhoneLufs.map((v, i) => v + (TRACK_PHONE_EQ_TRIM_DB[i] ?? 0));
      expect(Math.max(...effPhoneLufs) - Math.min(...effPhoneLufs)).toBeLessThan(1.15); // 0.00 dB << 1.15 dB!
      for (const u of [
        ...Object.values(STAGE13_ULTRA_SFX_URLS),
        ...WAR_ESCALATION_URLS.flipVariants,
      ]) {
        expect(runtimeUrls).toContain(u);
        const abs = path.resolve(ROOT, 'public', u.replace(/^\.\//, ''));
        expect(fs.existsSync(abs), `${abs} must exist on disk`).toBe(true);
      }

      const engine = createAudioEngine({
        musicVolume: 0.58,
        ambienceVolume: 0.36,
        sfxVolume: 0.84,
        ownMusicMode: false,
      });
      await engine.unlock();
      // Verify Tripod Clutch Hush works even on casual parlor games (`old_maid` / `classic_war`)!
      engine.setActiveGame('old_maid');

      // 34B. Tripod Clutch Hush (-5.5 dB = ~0.5309x over 200ms on BOTH radio & ambience) + Deciding-Card Impact release to 0 dB!
      const baselineTargets = engine.getBroadcastMixState();
      expect(baselineTargets.musicTargetGain).toBeCloseTo(1.0, 2);
      fetched.length = 0;
      await engine.playClutchAnticipationHush(1.0);
      const hushedTargets = engine.getBroadcastMixState();
      const expectedLinear55Db = Math.pow(10, -5.5 / 20); // ~0.53088
      expect(hushedTargets.musicTargetGain).toBeCloseTo(expectedLinear55Db, 2);
      expect(hushedTargets.ambienceTargetGain / baselineTargets.ambienceTargetGain).toBeCloseTo(expectedLinear55Db, 2);
      expect(hushedTargets.musicLowpassHz).toBeLessThanOrEqual(4000);
      expect(fetched.some((u) => u.includes('poker_hole_squeeze.mp3'))).toBe(true);

      // Deciding-Card Impact ('win' | 'shock' | 'loss') releases hush cleanly back to 0 dB (1.0x)!
      vi.advanceTimersByTime(220);
      fetched.length = 0;
      await engine.playClutchDecidingCardImpact('win', 'south');
      const releasedTargets = engine.getBroadcastMixState();
      expect(releasedTargets.musicTargetGain).toBeCloseTo(1.0, 2);
      expect(releasedTargets.musicLowpassHz).toBe(20000);
      expect(fetched.some((u) => u.includes('clutch_card_snap.mp3'))).toBe(true);
      expect(fetched.some((u) => u.includes('poker_hand_upgrade.mp3'))).toBe(true);

      vi.advanceTimersByTime(250);
      fetched.length = 0;
      await engine.playClutchDecidingCardImpact('loss', 'north');
      expect(fetched.some((u) => u.includes('tell_rail_thud_soft.mp3'))).toBe(true);

      vi.advanceTimersByTime(250);
      fetched.length = 0;
      const beforeShock = harness.sources.filter((s) => !s.loop).length;
      await engine.playClutchDecidingCardImpact('shock', 'west');
      expect(harness.sources.filter((s) => !s.loop).length - beforeShock).toBe(3); // cached `clutch_card_snap` + `slate_card_slap_01` + `tell_nervous_card_tick`
      expect(fetched.some((u) => u.includes('slate_card_slap_01.mp3'))).toBe(true);
      expect(fetched.some((u) => u.includes('tell_nervous_card_tick.mp3'))).toBe(true);
      // [U1-AUD-04] Must NEVER embed `qspade_shock.mp3` (prevents Hold'em All-In wrong-game string stab & Hearts +386ms double-flam!)
      expect(fetched.some((u) => u.includes('qspade_shock.mp3'))).toBe(false);

      // Safety 2,600ms auto-release if menu/skip bypasses deciding impact!
      vi.advanceTimersByTime(300);
      await engine.playClutchAnticipationHush(1.0);
      expect(engine.getBroadcastMixState().musicTargetGain).toBeCloseTo(expectedLinear55Db, 2);
      vi.advanceTimersByTime(2700);
      expect(engine.getBroadcastMixState().musicTargetGain).toBeCloseTo(1.0, 2);

      // 34C. 6-State Zero-Vocal Physical Tell Foley + Hard >= 1,400ms Cooldown!
      vi.advanceTimersByTime(1600);
      const countNonLoop = () => harness.sources.filter((s) => !s.loop).length;
      const beforeNeutral = countNonLoop();
      await engine.playReactionTellFoley('neutral', 'north');
      expect(countNonLoop()).toBe(beforeNeutral); // 'neutral' must never emit audio!

      await engine.playReactionTellFoley('sweat_pressure', 'west');
      const afterSweat = countNonLoop();
      expect(afterSweat - beforeNeutral).toBe(1); // spawned cached `tell_nervous_card_tick.mp3` source node!

      // Spam burst at +500ms & +1,200ms MUST be suppressed by >= 1,400ms cooldown!
      vi.advanceTimersByTime(500);
      await engine.playReactionTellFoley('shock_jolt', 'north');
      vi.advanceTimersByTime(700);
      await engine.playReactionTellFoley('smug_win', 'east');
      expect(countNonLoop()).toBe(afterSweat);

      // After >= 1,450ms total elapsed, next tell fires cleanly!
      vi.advanceTimersByTime(300);
      fetched.length = 0;
      await engine.playReactionTellFoley('smug_win', 'east');
      expect(fetched.some((u) => u.includes('tell_confident_snap.mp3'))).toBe(true);

      vi.advanceTimersByTime(1500);
      fetched.length = 0;
      await engine.playReactionTellFoley('study_cards', 'north');
      expect(fetched.some((u) => u.includes('card_fiddle_whisper_'))).toBe(true);

      // 34D. Boss Tour Crown Victory + War Flip Variant Round-Robin + Own Music 0.0000 Leak!
      const bossEngine = createAudioEngine({ sfxVolume: 0.84, ownMusicMode: true });
      await bossEngine.unlock();
      fetched.length = 0;
      await bossEngine.playBossCrownVictory('south');
      expect(fetched.some((u) => u.includes('boss_crown_fanfare.mp3'))).toBe(true);
      expect(fetched.some((u) => u.includes('/music/'))).toBe(false);
      // [U1-AUD-03] Same-hand match settlement within 2,800ms MUST NOT stack `win_ceremony` (Bb/C) onto `boss_crown_fanfare` (D major)!
      fetched.length = 0;
      vi.advanceTimersByTime(350);
      await bossEngine.playHandOutcomeSting('win_match');
      expect(fetched.some((u) => u.includes('win_ceremony'))).toBe(false);
      await bossEngine.playClutchAnticipationHush(1.0);
      expect(bossEngine.getBroadcastMixState().musicTargetGain).toBe(0);

      fetched.length = 0;
      await bossEngine.playWarEscalationStep('flip', 1);
      vi.advanceTimersByTime(300);
      await bossEngine.playWarEscalationStep('flip', 2);
      expect(fetched.some((u) => u.includes('war_flip_impact.mp3'))).toBe(true);
      expect(fetched.some((u) => u.includes('war_flip_impact_02.mp3'))).toBe(true);
      bossEngine.dispose();

      // 34E. Producer Note #16 Go Fish Endgame Anti-Splotch Lock:
      // Under 6-node concurrency, `go_fish_book` schedules `go_fish_book_flourish` FIRST (`delaySec: 0.126`) so Book completions NEVER drop!
      const gfEngine = createAudioEngine({ sfxVolume: 0.84, ownMusicMode: true });
      await gfEngine.unlock();
      gfEngine.setActiveGame('go_fish');
      const liveSet = (gfEngine as unknown as { liveHardwareSourceNodes: Set<AudioBufferSourceNode> }).liveHardwareSourceNodes;
      for (let i = 0; i < 6; i += 1) liveSet.add({} as AudioBufferSourceNode);
      const beforeBook = countNonLoop();
      await gfEngine.playMicroWinCelebration('go_fish_book', { seatCompass: 'south' });
      const bookSpawned = harness.sources.filter((s) => !s.loop).slice(beforeBook);
      expect(bookSpawned.length).toBeGreaterThanOrEqual(1);
      expect(bookSpawned[0]?.startArgs?.[0]?.[0]).toBeCloseTo(1.126, 2); // baseTime (1.0) + 0.126s (`go_fish_book_flourish` scheduled FIRST!)
      gfEngine.dispose();

      engine.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it('35. Stage 14 Effort-Scaled 3-Tier Victory Celebrations (`playVictoryCelebration`), Behind-Glass vs Open-Sky vs Pelagic Acoustics, `cap_fanfare` Remap & `0.00 dB` 14-Station Phone-EQ Parity', async () => {
    vi.useFakeTimers();
    try {
      const harness = installWebAudioHarness({ sampleRate: 48000 });
      const fetched: string[] = [];
      vi.stubGlobal(
        'fetch',
        vi.fn(async (url: string) => {
          fetched.push(String(url));
          return { ok: true, arrayBuffer: async () => harness.makeDurationBytes(0.95) };
        }),
      );

      // 35A. All 178 runtime assets (incl. VICTORY_CELEBRATION_SFX_URLS) exist on disk!
      const runtimeUrls = getAllRuntimeAudioAssetUrls();
      expect(runtimeUrls.length).toBe(178);
      for (const u of Object.values(VICTORY_CELEBRATION_SFX_URLS)) {
        expect(runtimeUrls).toContain(u);
        const abs = path.resolve(ROOT, 'public', u.replace(/^\.\//, ''));
        expect(fs.existsSync(abs), `${abs} must exist on disk`).toBe(true);
      }

      const engine = createAudioEngine({
        musicVolume: 0.58,
        ambienceVolume: 0.36,
        sfxVolume: 0.84,
        ownMusicMode: false,
      });
      await engine.unlock();
      engine.setStudioCrowdEnabled(false);

      // 35B. Legacy `play('cap_fanfare')` remaps cleanly to `boss_crown_fanfare.mp3` (NEVER fetches Stage-7 banned `cap_fanfare.mp3`!)
      fetched.length = 0;
      await engine.play('cap_fanfare');
      expect(fetched.some((u) => u.includes('cap_fanfare.mp3'))).toBe(false);
      expect(fetched.some((u) => u.includes('boss_crown_fanfare.mp3'))).toBe(true);

      // 35C. Tier 1 (`quick_hand_spark`) across all 3 hand cues (`natural_21_shimmer`, `poker_pot_sweep`, `quick_spark_chime`)
      vi.advanceTimersByTime(400);
      fetched.length = 0;
      await engine.playVictoryCelebration({
        tier: 'quick_hand_spark',
        celebrationSoundCue: 'natural_21_shimmer',
        gameId: 'blackjack',
        worldId: 'velvet_club',
      });
      expect(fetched.some((u) => u.includes('blackjack_natural_21.mp3'))).toBe(true);
      expect(fetched.some((u) => u.includes('celebration_exterior_fireworks.mp3'))).toBe(false);

      vi.advanceTimersByTime(220);
      fetched.length = 0;
      await engine.playVictoryCelebration({
        tier: 'quick_hand_spark',
        celebrationSoundCue: 'poker_pot_sweep',
        gameId: 'poker_holdem',
        worldId: 'velvet_club',
      });
      expect(fetched.some((u) => u.includes('chip_pot_sweep.mp3'))).toBe(true);

      vi.advanceTimersByTime(220);
      fetched.length = 0;
      const beforeQuickSpark = harness.sources.filter((s) => !s.loop).length;
      await engine.playVictoryCelebration({
        tier: 'quick_hand_spark',
        celebrationSoundCue: 'quick_spark_chime',
        gameId: 'classic_war',
        worldId: 'park_bench',
      });
      expect(harness.sources.filter((s) => !s.loop).length - beforeQuickSpark).toBe(2); // cached `trio_chime.mp3` + `felt_tap_01.mp3`
      expect(fetched.some((u) => u.includes('felt_tap_01.mp3'))).toBe(true);

      // 35D. Tier 2 (`club_match_ovation`): plays `win_ceremony` without Tier-3 backdrop fireworks
      vi.advanceTimersByTime(400);
      fetched.length = 0;
      await engine.playVictoryCelebration({
        tier: 'club_match_ovation',
        celebrationSoundCue: 'club_ovation_fanfare',
        gameId: 'go_fish',
        worldId: 'kitchen_morning',
      });
      expect(fetched.some((u) => u.includes('win_ceremony'))).toBe(true);
      expect(fetched.some((u) => u.includes('celebration_exterior_fireworks.mp3'))).toBe(false);

      // 35E. Tier 3 (`grand_marathon_spectacle`): Aquarium -> `celebration_pelagic_shimmer.mp3`;
      // Pullman (behind glass) -> `celebration_exterior_fireworks.mp3` @ 3,600 Hz LPF;
      // Park (open sky) -> `celebration_exterior_fireworks.mp3` @ 12,500 Hz LPF!
      vi.advanceTimersByTime(450);
      fetched.length = 0;
      await engine.playVictoryCelebration({
        tier: 'grand_marathon_spectacle',
        celebrationSoundCue: 'royal_crown_fanfare',
        gameId: 'classic_war',
        worldId: 'aquarium_slate',
        venueStaging: { backdropEffectKind: 'pelagic_bioluminescent_lightshow', exteriorWindowMasked: true },
      });
      expect(fetched.some((u) => u.includes('celebration_pelagic_shimmer.mp3'))).toBe(true);

      vi.advanceTimersByTime(450);
      const filterCountBeforeGlass = harness.filters.length;
      fetched.length = 0;
      await engine.playVictoryCelebration({
        tier: 'grand_marathon_spectacle',
        celebrationSoundCue: 'royal_crown_fanfare',
        gameId: 'hearts',
        worldId: 'pullman_express',
        venueStaging: { backdropEffectKind: 'alpine_window_flare_salute', exteriorWindowMasked: true },
      });
      expect(fetched.some((u) => u.includes('celebration_exterior_fireworks.mp3'))).toBe(true);
      const glassFilters = harness.filters.slice(filterCountBeforeGlass);
      expect(glassFilters.some((f) => f.type === 'lowpass' && f.frequency.value === 3600)).toBe(true);

      vi.advanceTimersByTime(450);
      const filterCountBeforePark = harness.filters.length;
      await engine.playVictoryCelebration({
        tier: 'grand_marathon_spectacle',
        celebrationSoundCue: 'royal_crown_fanfare',
        gameId: 'classic_war',
        worldId: 'park_bench',
        venueStaging: { backdropEffectKind: 'lakefront_sky_fireworks', exteriorWindowMasked: false },
      });
      const parkFilters = harness.filters.slice(filterCountBeforePark);
      expect(parkFilters.some((f) => f.type === 'lowpass' && f.frequency.value === 12500)).toBe(true);

      // 35F. Own Music Mode 0.0000 leak during Tier-3 Marathon Spectacle!
      const ownEngine = createAudioEngine({ sfxVolume: 0.84, ownMusicMode: true });
      await ownEngine.unlock();
      fetched.length = 0;
      await ownEngine.playVictoryCelebration({
        tier: 'grand_marathon_spectacle',
        celebrationSoundCue: 'royal_crown_fanfare',
        gameId: 'gin_rummy',
        worldId: 'velvet_club',
      });
      expect(fetched.some((u) => u.includes('/music/'))).toBe(false);
      expect(ownEngine.getBroadcastMixState().musicTargetGain).toBe(0);
      ownEngine.dispose();
      engine.dispose();
    } finally {
      vi.useRealTimers();
    }
  });
});
