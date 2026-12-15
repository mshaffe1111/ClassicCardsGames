// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ANIMAL_VOCAL_MOODS,
  ANIMAL_VOICE_FOLEY_URLS,
  BROADCAST_MICRO_FOLEY_URLS,
  MASCOT_CHIME_URLS,
  MUSIC_TRACKS,
  WORLD_AMBIENCE_URLS,
  createAudioEngine,
  getAllAudioAssetUrls,
  getAllRuntimeAudioAssetUrls,
  type MicroTactileTickKind,
  type SeatCompass,
} from '../../src/audio';
import type { GameId, MascotId } from '../../src/core/types';
import { BROADCAST_PACE_MULTIPLIERS } from '../../src/games/BroadcastTelemetryContract';
import { fitBroadcastText } from '../../src/games/BroadcastTelemetryEngine';
import { MultiGameController, type ClubTableConfig } from '../../src/games/MultiGameController';
import {
  buildBroadcastGameBug,
  ensureCompleteBanterSentence,
  resolveDirectorBeatDispatchPlan,
} from '../../src/main';
import {
  createDefaultSaveState,
  getHouseRules,
  migrateSaveState,
  updateHouseRules,
  type GameplayOptions,
  type HouseRulesOptions,
} from '../../src/storage/saveStore';
import {
  renderParlorFolioModal,
  renderParlorTableChrome,
  renderPostHandParchmentLedger,
  renderPregameSetupModal,
  renderStartScreenHub,
  syncLiveCameraProjectionChrome,
} from '../../src/ui';
import {
  BANTER_AMBIENT_TURN_STRIDE,
  BANTER_EXCHANGE_AIR_POCKET_MS,
  BANTER_MAX_MOBILE_CHARS,
  BANTER_SEAT_COOLDOWN_MS,
  BEAT_WATCHDOG_GRACE_MS,
  BEAT_WATCHDOG_RESUME_BUFFER_MS,
  BeatLeaseWatchdog,
  BroadcastBanterQueue,
  BroadcastChrome,
  CHYRON_MAX_BADGE_CHARS,
  CHYRON_MAX_DETAIL_CHARS,
  HumanTempoTracker,
  PACE_PRESET_MULTIPLIERS,
  PORTRAIT_RIVAL_MIN_HOLD_CINEMA_MS,
  PORTRAIT_RIVAL_MIN_HOLD_MS,
  TABLE_CAM_HOLD_THRESHOLD_MS,
  TIER2_CUTAWAY_COOLDOWN_MS,
  TableCamController,
  clampChyronBadge,
  clampChyronDetail,
  createBroadcastDirector,
  enforceMobileBanterLength,
  isChyronAllowedForOddsMode,
  pickEmphasisWord,
  renderBroadcastChromeMarkup,
  renderEmphasisTextHtml,
} from '../../src/presentation';

const ROOT = path.resolve(__dirname, '../..');
const ALL_10_MASCOTS: readonly MascotId[] = [
  'mochi',
  'barnaby',
  'vesper',
  'pip',
  'aldous',
  'bramwell',
  'rocco',
  'clover',
  'peacock',
  'chameleon',
];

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
      param.value = v;
      param.calls.push({ method: 'setValueAtTime', value: v, time: t });
      return param;
    },
    linearRampToValueAtTime(v: number, t: number) {
      param.value = v;
      param.calls.push({ method: 'linearRampToValueAtTime', value: v, time: t });
      return param;
    },
    setTargetAtTime(v: number, t: number, _tau: number) {
      param.value = v;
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

function installWebAudioTestHarness() {
  const sources: Array<{
    buffer: AudioBuffer | null;
    playbackRate: { value: number };
    startArgs: number[][];
    stopArgs: Array<number | undefined>;
    onended: (() => void) | null;
    connect: (d: unknown) => unknown;
    disconnect: () => void;
    start: (...args: number[]) => void;
    stop: (when?: number) => void;
  }> = [];
  const gains: Array<{
    gain: MockAudioParam;
    connect: (d: unknown) => unknown;
    disconnect: () => void;
  }> = [];
  const panners: Array<{
    pan: MockAudioParam;
    connect: (d: unknown) => unknown;
    disconnect: () => void;
  }> = [];
  const filters: Array<{
    type: BiquadFilterType;
    frequency: MockAudioParam;
    Q: { value: number };
    connect: (d: unknown) => unknown;
    disconnect: () => void;
  }> = [];
  const mediaElements: Array<{ src: string; paused: boolean }> = [];
  const fetchedUrls: string[] = [];

  let currentTime = 1.0;

  class MockAudioElement {
    public src = '';
    public preload = 'auto';
    public loop = false;
    public crossOrigin: string | null = null;
    public currentTime = 0;
    public duration = 64.0;
    public paused = true;
    public onerror: (() => void) | null = null;
    constructor() {
      mediaElements.push(this);
    }
    async play() {
      this.paused = false;
    }
    pause() {
      this.paused = true;
    }
    removeAttribute(attr: string) {
      if (attr === 'src') this.src = '';
    }
    load() {
      // No-op
    }
    addEventListener() {
      // No-op
    }
  }

  class MockAudioContext {
    public state: AudioContextState = 'running';
    public readonly sampleRate = 48000;
    public readonly destination = {};
    get currentTime() {
      return currentTime;
    }
    async resume() {
      this.state = 'running';
    }
    async close() {
      this.state = 'closed';
    }
    createGain() {
      const node = {
        gain: createMockAudioParam(1.0),
        connect: (d: unknown) => d,
        disconnect: () => undefined,
      };
      gains.push(node);
      return node;
    }
    createBufferSource() {
      const node = {
        buffer: null as AudioBuffer | null,
        loop: false,
        playbackRate: { value: 1.0 },
        startArgs: [] as number[][],
        stopArgs: [] as Array<number | undefined>,
        onended: null as (() => void) | null,
        connect: (d: unknown) => d,
        disconnect: () => undefined,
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
    createStereoPanner() {
      const node = {
        pan: createMockAudioParam(0),
        connect: (d: unknown) => d,
        disconnect: () => undefined,
      };
      panners.push(node);
      return node;
    }
    createBiquadFilter() {
      const node = {
        type: 'lowpass' as BiquadFilterType,
        frequency: createMockAudioParam(20000),
        Q: { value: 0.707 },
        connect: (d: unknown) => d,
        disconnect: () => undefined,
      };
      filters.push(node);
      return node;
    }
    createMediaElementSource() {
      return {
        connect: (d: unknown) => d,
        disconnect: () => undefined,
      };
    }
    async decodeAudioData(): Promise<AudioBuffer> {
      const length = Math.round(0.45 * 48000);
      return {
        sampleRate: 48000,
        length,
        duration: 0.45,
        numberOfChannels: 2,
        getChannelData: () => new Float32Array(1),
        copyFromChannel: () => undefined,
        copyToChannel: () => undefined,
      } as unknown as AudioBuffer;
    }
  }

  vi.stubGlobal('AudioContext', MockAudioContext);
  (window as unknown as Record<string, unknown>).AudioContext = MockAudioContext;
  vi.stubGlobal('Audio', MockAudioElement);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      fetchedUrls.push(String(url));
      return {
        ok: true,
        arrayBuffer: async () => new ArrayBuffer(16),
      };
    }),
  );

  return {
    sources,
    gains,
    panners,
    filters,
    mediaElements,
    fetchedUrls,
    advanceTime(sec: number) {
      currentTime += sec;
    },
  };
}

function parseWavMetrics(fullPath: string): {
  riff: string;
  wave: string;
  sampleRate: number;
  channels: number;
  rmsDb: number;
  peakDb: number;
} {
  const buf = fs.readFileSync(fullPath);
  const riff = buf.subarray(0, 4).toString('ascii');
  const wave = buf.subarray(8, 12).toString('ascii');
  let offset = 12;
  let sampleRate = 0;
  let channels = 0;
  let sumSq = 0;
  let count = 0;
  let peak = 0;

  while (offset + 8 <= buf.length) {
    const id = buf.toString('ascii', offset, offset + 4);
    const size = buf.readUInt32LE(offset + 4);
    const body = offset + 8;
    if (id === 'fmt ') {
      channels = buf.readUInt16LE(body + 2);
      sampleRate = buf.readUInt32LE(body + 4);
    } else if (id === 'data') {
      const samples = Math.floor(size / 2);
      for (let i = 0; i < samples; i += 1) {
        const v = buf.readInt16LE(body + i * 2) / 32768;
        sumSq += v * v;
        peak = Math.max(peak, Math.abs(v));
        count += 1;
      }
    }
    offset = body + size + (size % 2);
  }
  const rms = Math.sqrt(sumSq / Math.max(1, count));
  return {
    riff,
    wave,
    sampleRate,
    channels,
    rmsDb: 20 * Math.log10(Math.max(rms, 1e-12)),
    peakDb: 20 * Math.log10(Math.max(peak, 1e-12)),
  };
}

describe('Presentation Pod Round 1 — Broadcast Director, Chrome & Television Audio Mix', () => {
  beforeEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('1. Audio Manifest MP3 Switchover, 10-Animal Voice Kits, Mascot Chimes & Micro-Foley Disk Integrity', () => {
    // Music and ambience switched cleanly to .mp3 and every .mp3 exists on disk
    expect(MUSIC_TRACKS.length).toBe(7);
    for (const track of MUSIC_TRACKS) {
      expect(track.url.endsWith('.mp3'), `${track.id} should stream .mp3`).toBe(true);
      const mp3Full = path.join(ROOT, track.url.replace(/^\.\//, 'public/'));
      expect(fs.existsSync(mp3Full), `Missing ${track.url}`).toBe(true);
      expect(fs.statSync(mp3Full).size).toBeGreaterThan(64 * 1024);
    }

    for (const [worldId, url] of Object.entries(WORLD_AMBIENCE_URLS)) {
      expect(url.endsWith('.mp3'), `Ambience ${worldId} should use .mp3`).toBe(true);
      const mp3Full = path.join(ROOT, url.replace(/^\.\//, 'public/'));
      expect(fs.existsSync(mp3Full), `Missing ${url}`).toBe(true);
      expect(fs.statSync(mp3Full).size).toBeGreaterThan(32 * 1024);
    }

    // New mascot chimes (peacock + chameleon) exist, RIFF/WAVE 44.1 kHz stereo, < -2.0 dBFS headroom
    for (const id of ['peacock', 'chameleon'] as const) {
      const url = MASCOT_CHIME_URLS[id];
      const full = path.join(ROOT, url.replace(/^\.\//, 'public/'));
      expect(fs.existsSync(full), `Missing ${url}`).toBe(true);
      const m = parseWavMetrics(full);
      expect(m.riff).toBe('RIFF');
      expect(m.wave).toBe('WAVE');
      expect(m.sampleRate).toBe(44100);
      expect(m.channels).toBe(2);
      expect(m.rmsDb).toBeGreaterThanOrEqual(-21.2);
      expect(m.rmsDb).toBeLessThanOrEqual(-18.8);
      expect(m.peakDb).toBeLessThan(-2.0);
    }

    // Studio acoustic voice-foley generator MUST contain zero Rosenberg glottal / formant-buzz synth code
    const voiceGenSrc = fs.readFileSync(path.join(ROOT, 'scripts/generate-voice-foley.py'), 'utf8');
    expect(voiceGenSrc).not.toMatch(/def\s+glottal_pulse_train/);
    expect(voiceGenSrc).not.toMatch(/def\s+synth_syllable/);
    expect(voiceGenSrc).toContain('scipy.signal.resample_poly');
    expect(voiceGenSrc).toContain('wood_log_lo.wav');
    expect(voiceGenSrc).toContain('harp_klopfen.ogg');
    expect(voiceGenSrc).toContain('felt_tap_01.wav');

    // All 10 animals x 6 moods = 60 organic voice MP3s exist and are < 40 KB each
    let voiceCount = 0;
    for (const mascot of ALL_10_MASCOTS) {
      for (const mood of ANIMAL_VOCAL_MOODS) {
        const url = ANIMAL_VOICE_FOLEY_URLS[mascot][mood];
        const full = path.join(ROOT, url.replace(/^\.\//, 'public/'));
        expect(fs.existsSync(full), `Missing voice file ${url}`).toBe(true);
        const bytes = fs.statSync(full).size;
        expect(bytes).toBeGreaterThan(512);
        expect(bytes, `${url} exceeded 40 KB budget`).toBeLessThan(40 * 1024);
        voiceCount += 1;
      }
    }
    expect(voiceCount).toBe(60);

    // All 8 tabletop/broadcast micro-foley MP3s exist and are < 40 KB each
    const expectedMicroFoley = [
      'chair_creak',
      'chip_riffle',
      'hoof_tap',
      'tail_thump',
      'table_cam_whoosh',
      'peel_tick',
      'xray_sting',
      'stolen_royal_chime',
    ] as const;
    for (const id of expectedMicroFoley) {
      const url = BROADCAST_MICRO_FOLEY_URLS[id];
      const full = path.join(ROOT, url.replace(/^\.\//, 'public/'));
      expect(fs.existsSync(full), `Missing micro-foley ${url}`).toBe(true);
      const bytes = fs.statSync(full).size;
      expect(bytes).toBeGreaterThan(512);
      expect(bytes, `${url} exceeded 40 KB budget`).toBeLessThan(40 * 1024);
    }

    // Backward-compatible RIFF/WAVE verification URLs & complete runtime URLs all exist on disk
    for (const url of getAllAudioAssetUrls()) {
      const full = path.join(ROOT, url.replace(/^\.\//, 'public/'));
      expect(fs.existsSync(full), `Missing WAV verify asset ${url}`).toBe(true);
      const hdr = fs.readFileSync(full).subarray(0, 12);
      expect(hdr.subarray(0, 4).toString('ascii')).toBe('RIFF');
      expect(hdr.subarray(8, 12).toString('ascii')).toBe('WAVE');
    }
    for (const url of getAllRuntimeAudioAssetUrls()) {
      const full = path.join(ROOT, url.replace(/^\.\//, 'public/'));
      expect(fs.existsSync(full), `Missing runtime audio asset ${url}`).toBe(true);
    }
  });

  it('2. AudioEngine Television Mix: tension ducking (-6..-8 dB + lowpass), 300ms silence drop, 180ms Table-Cam morph, atmosphere coupling & 10-animal seat-panned vocals', async () => {
    vi.useFakeTimers();
    const harness = installWebAudioTestHarness();
    const vibrateMock = vi.fn(() => true);
    Object.defineProperty(navigator, 'vibrate', {
      value: vibrateMock,
      configurable: true,
    });

    const engine = createAudioEngine({
      musicVolume: 0.65,
      ambienceVolume: 0.5,
      sfxVolume: 0.9,
      ownMusicMode: false,
    });
    await engine.unlock();

    // 2a. Tension mix ducks music -6..-8 dB with warm lowpass and lifts ambience at >= 0.60
    engine.setBroadcastTensionMix(0.6, 400);
    const at60 = engine.getBroadcastMixState();
    expect(at60.musicTargetGain).toBeCloseTo(0.5, 2); // -6 dB
    expect(at60.musicLowpassHz).toBeLessThanOrEqual(3200);
    expect(at60.ambienceTargetGain).toBeGreaterThan(1.0);

    engine.setBroadcastTensionMix(1.0, 400);
    const at100 = engine.getBroadcastMixState();
    expect(at100.musicTargetGain).toBeCloseTo(0.4, 2); // -8 dB
    expect(at100.musicLowpassHz).toBeLessThanOrEqual(1900);
    expect(at100.ambienceTargetGain).toBeGreaterThan(1.12);

    // Returns cleanly to neutral
    engine.setBroadcastTensionMix(0.0, 300);
    const atNeutral = engine.getBroadcastMixState();
    expect(atNeutral.musicTargetGain).toBeCloseTo(1.0, 2);
    expect(atNeutral.musicLowpassHz).toBe(20000);

    // 2b. Pre-reveal vacuum silence drop (300ms) drops music & ambience near-silent, then rebounds
    engine.triggerPreRevealSilenceDrop(300);
    const duringDrop = engine.getBroadcastMixState();
    expect(duringDrop.silenceDropActive).toBe(true);
    expect(duringDrop.musicTargetGain).toBeLessThanOrEqual(0.03);
    expect(duringDrop.ambienceTargetGain).toBeLessThanOrEqual(0.04);

    vi.advanceTimersByTime(310);
    const afterDrop = engine.getBroadcastMixState();
    expect(afterDrop.silenceDropActive).toBe(false);
    expect(afterDrop.musicTargetGain).toBeCloseTo(1.0, 2);

    // 2c. 180ms Table-Cam audio morph: SFX -3 dB (~0.7079), ambience +3 dB (~1.4125) + whoosh cue
    const fetchedBeforeCam = harness.fetchedUrls.length;
    engine.setTableCamAudioMorph(true);
    await Promise.resolve();
    await Promise.resolve();
    const camOn = engine.getBroadcastMixState();
    expect(camOn.tableCamActive).toBe(true);
    expect(camOn.sfxTargetGain).toBeCloseTo(0.7079, 3);
    expect(camOn.ambienceTargetGain).toBeCloseTo(1.4125, 2);
    expect(
      harness.fetchedUrls.slice(fetchedBeforeCam).some((u) => u.includes('table_cam_whoosh.mp3')),
    ).toBe(true);

    engine.setTableCamAudioMorph(false);
    const camOff = engine.getBroadcastMixState();
    expect(camOff.tableCamActive).toBe(false);
    expect(camOff.sfxTargetGain).toBeCloseTo(1.0, 3);

    // 2d. Atmosphere ambience coupling
    engine.syncAtmosphereAmbience({ rainIntensity: 1.8 });
    const rainy = engine.getBroadcastMixState();
    expect(rainy.ambienceTargetGain).toBeGreaterThan(1.08);
    expect(rainy.ambienceLowpassHz).toBeGreaterThanOrEqual(15000);

    engine.syncAtmosphereAmbience({ causticPulse: 1.8 });
    const caustic = engine.getBroadcastMixState();
    expect(caustic.ambienceLowpassHz).toBeLessThan(9000);

    // 2e. 10-Animal seat-panned organic vocal cues
    const seats: readonly SeatCompass[] = ['west', 'north', 'east', 'south'];
    for (let i = 0; i < ALL_10_MASCOTS.length; i += 1) {
      const mascot = ALL_10_MASCOTS[i];
      const mood = ANIMAL_VOCAL_MOODS[i % ANIMAL_VOCAL_MOODS.length];
      const seat = seats[i % seats.length];
      const pannersBefore = harness.panners.length;
      await engine.playAnimalVocal(mascot, mood, seat);
      expect(harness.panners.length).toBeGreaterThan(pannersBefore);
      const expectedPan = seat === 'west' ? -0.32 : seat === 'east' ? 0.32 : 0;
      expect(harness.panners.at(-1)?.pan.value).toBeCloseTo(expectedPan, 4);
    }

    // 2f. Ultra-crisp 15-35ms micro-tactile ticks + optional Android vibration
    const tickKinds: readonly MicroTactileTickKind[] = [
      'peel_mid',
      'peel_peak',
      'scrub_detent',
      'snap_commit',
      'table_cam_lock',
    ];
    for (const kind of tickKinds) {
      const srcBefore = harness.sources.length;
      await engine.playMicroTactileTick(kind);
      expect(harness.sources.length).toBe(srcBefore + 1);
    }
    expect(vibrateMock).toHaveBeenCalledTimes(tickKinds.length);

    // Respects sfxVolume === 0 strictly (no sound, no vibration!)
    vibrateMock.mockClear();
    engine.applySettings({ sfxVolume: 0 });
    const srcMuted = harness.sources.length;
    await engine.playMicroTactileTick('peel_peak');
    await engine.playAnimalVocal('vesper', 'smug', 'north');
    expect(harness.sources.length).toBe(srcMuted);
    expect(vibrateMock).not.toHaveBeenCalled();

    expect(engine.getDecodedPcmBytes()).toBeLessThanOrEqual(13.5 * 1024 * 1024);
    engine.dispose();
  });

  it('3. AudioEngine Own Music Mode Zero-Leak across ALL new television mix methods', async () => {
    const harness = installWebAudioTestHarness();
    const engine = createAudioEngine({
      musicVolume: 0.8,
      ambienceVolume: 0.7,
      sfxVolume: 0.9,
      ownMusicMode: true,
    });
    await engine.unlock();

    engine.setBroadcastTensionMix(0.95, 300);
    engine.triggerPreRevealSilenceDrop(300);
    engine.setTableCamAudioMorph(true);
    engine.syncAtmosphereAmbience({ rainIntensity: 2.0, hearthFlare: 1.8 });
    await engine.playAnimalVocal('peacock', 'cheer', 'east');
    await engine.playMicroTactileTick('snap_commit');

    // Zero <audio> music elements created, music & ambience buses stay strictly at 0
    expect(harness.mediaElements.length).toBe(0);
    expect(engine.getSnapshot().isMusicPlaying).toBe(false);
    expect(engine.getSnapshot().isAmbiencePlaying).toBe(false);
    const mix = engine.getBroadcastMixState();
    expect(mix.musicTargetGain).toBe(0);
    expect(mix.ambienceTargetGain).toBe(0);
    expect(mix.silenceDropActive).toBe(false);
    // SFX morph & animal vocal SFX still work cleanly while user listens to Spotify/podcasts
    expect(mix.sfxTargetGain).toBeCloseTo(0.7079, 3);
    expect(harness.sources.length).toBeGreaterThanOrEqual(2);
    expect(harness.gains[1].gain.value).toBe(0); // musicGain pinned at 0
    expect(harness.gains[3].gain.value).toBe(0); // ambienceGain pinned at 0

    engine.dispose();
  });

  it('4. BroadcastDirector 3-Tier Camera Budget: 6..10 deg Tier 1, 15s Tier 2 cooldown, P0 climax bypass, Steady suppression & Instant 1-Frame Player Yield', () => {
    const director = createBroadcastDirector({
      preferences: { cameraIntensity: 'balanced', pacePreset: 'broadcast' },
    });

    // Tier 0 starts rock-steady
    expect(director.getCameraState(0).tier).toBe(0);
    expect(director.getCameraState(0).directorOwned).toBe(false);

    // Tier 1 conversational safe lean strictly bounded to 6..10 deg
    const leanWest = director.requestCameraShot(
      { tier: 1, seatCompass: 'west', focusSeatOrId: 'cpu-west' },
      1000,
    );
    expect(leanWest.accepted).toBe(true);
    expect(Math.abs(leanWest.leanDeg)).toBeGreaterThanOrEqual(6);
    expect(Math.abs(leanWest.leanDeg)).toBeLessThanOrEqual(10);
    expect(leanWest.leanDeg).toBeLessThan(0);

    // Extreme lean input still clamped safely inside [6, 10]
    const leanClamped = director.requestCameraShot(
      { tier: 1, seatCompass: 'east', leanDeg: 45 },
      1500,
    );
    expect(leanClamped.leanDeg).toBe(10);

    // Tier 2 full cutaway accepted at t = 2000 (canonical v2.0 DirectorShotPreset!)
    const cut1 = director.requestCameraShot(
      { tier: 2, priority: 'P1', cutawayKind: 'eyes_over_cards', focusSeatOrId: 'cpu-north' },
      2000,
    );
    expect(cut1.accepted).toBe(true);
    expect(cut1.cutawayKind).toBe('eyes_over_cards');
    expect(cut1.shotRequest?.preset).toBe('eyes_over_cards');

    // Non-P0 Tier 2 rejected inside 15s cooldown (e.g. +14,999ms)
    const cutBlocked = director.requestCameraShot(
      { tier: 2, priority: 'P1', cutawayKind: 'macro_felt' },
      2000 + TIER2_CUTAWAY_COOLDOWN_MS - 1,
    );
    expect(cutBlocked.accepted).toBe(false);
    expect(cutBlocked.reason).toBe('tier2_cooldown_active');
    expect(cutBlocked.cooldownRemainingMs).toBe(1);

    // P0 Climax bypasses cooldown immediately with canonical v2.0 whip_pan_chain preset!
    const cutP0 = director.requestCameraShot(
      { tier: 2, priority: 'P0', cutawayKind: 'whip_pan_chain', focusSeatOrId: 'cpu-east' },
      5000,
    );
    expect(cutP0.accepted).toBe(true);
    expect(cutP0.cutawayKind).toBe('whip_pan_chain');
    expect(cutP0.shotRequest?.preset).toBe('whip_pan_chain');
    expect(director.getCameraState(5000).directorOwned).toBe(true);

    // Instant 1-Frame Player Yield cancels cutaway immediately on the exact frame of player touch!
    const yieldRes = director.notifyPlayerInteraction(5100);
    expect(yieldRes.accepted).toBe(true);
    expect(yieldRes.reason).toBe('yielded_to_player');
    expect(yieldRes.tier).toBe(0);
    expect(yieldRes.directorOwned).toBe(false);
    expect(director.getCameraState(5100).tier).toBe(0);
    expect(director.getCameraState(5100).cutawayKind).toBeNull();

    // Non-P0 Tier 2 accepted again once 15s cooldown passes from last Tier 2 (5000 + 15000)
    const cutAfterCooldown = director.requestCameraShot(
      { tier: 2, priority: 'P1', cutawayKind: 'macro_felt' },
      5000 + TIER2_CUTAWAY_COOLDOWN_MS,
    );
    expect(cutAfterCooldown.accepted).toBe(true);

    // Steady mode suppresses Tier 1 & Tier 2 director cutaways cleanly
    director.updatePreferences({ cameraIntensity: 'steady' });
    expect(
      director.requestCameraShot({ tier: 1, seatCompass: 'west' }, 30000).reason,
    ).toBe('steady_mode_suppressed');
    expect(
      director.requestCameraShot({ tier: 2, priority: 'P0', cutawayKind: 'whip_pan_chain' }, 30000)
        .reason,
    ).toBe('steady_mode_suppressed');
  });

  it('5. Hybrid Table-Cam State Machine: >=220ms momentary peek vs <220ms tap-lock, audio morph, and Portrait <-> Landscape lock persistence', () => {
    const morphSpy = vi.fn();
    const tickSpy = vi.fn();
    const director = createBroadcastDirector({
      audioBridge: {
        setTableCamAudioMorph: morphSpy,
        playMicroTactileTick: tickSpy,
      },
    });

    expect(TABLE_CAM_HOLD_THRESHOLD_MS).toBe(220);

    // 5a. Press-and-hold (exact boundary 220ms) -> momentary peek on down, off on up
    const downHold = director.onTableCamPointerDown(1000);
    expect(downHold.mode).toBe('momentary_peek');
    expect(downHold.active).toBe(true);
    expect(downHold.tallyLabel).toBe('● OVERHEAD');
    expect(downHold.feltTacticalBloom).toBe(1);
    expect(morphSpy).toHaveBeenLastCalledWith(true);

    const upHold = director.onTableCamPointerUp(1220);
    expect(upHold.mode).toBe('off');
    expect(upHold.active).toBe(false);
    expect(upHold.tallyLabel).toBe('');
    expect(upHold.feltTacticalBloom).toBe(0);
    expect(morphSpy).toHaveBeenLastCalledWith(false);

    // 5b. Quick tap (219ms < 220ms) -> promotes to LOCKED overhead!
    director.onTableCamPointerDown(2000);
    const upTap = director.onTableCamPointerUp(2219);
    expect(upTap.mode).toBe('locked');
    expect(upTap.active).toBe(true);
    expect(upTap.isLocked).toBe(true);
    expect(upTap.tallyLabel).toBe('● LOCKED');
    expect(tickSpy).toHaveBeenCalledWith('table_cam_lock');

    // 5c. Orientation switch Portrait -> Landscape -> Portrait PRESERVES locked Table-Cam cleanly!
    const rotatedLand = director.onOrientationChange('landscape', { width: 844, height: 390 });
    expect(rotatedLand.mode).toBe('locked');
    expect(rotatedLand.isLocked).toBe(true);
    expect(rotatedLand.orientation).toBe('landscape');
    expect(rotatedLand.tallyLabel).toBe('● LOCKED');

    const rotatedPort = director.onOrientationChange('portrait', { width: 390, height: 844 });
    expect(rotatedPort.mode).toBe('locked');
    expect(rotatedPort.isLocked).toBe(true);
    expect(rotatedPort.orientation).toBe('portrait');

    // Pointer cancel while locked must NOT drop an explicit lock
    const afterCancel = director.onTableCamPointerCancel();
    expect(afterCancel.mode).toBe('locked');

    // Quick tap while locked unlocks back to off cleanly
    director.onTableCamPointerDown(3000);
    const unlocked = director.onTableCamPointerUp(3090);
    expect(unlocked.mode).toBe('off');
    expect(unlocked.active).toBe(false);
    expect(morphSpy).toHaveBeenLastCalledWith(false);

    // Direct controller check for pointerCancel during momentary_peek
    const tc = new TableCamController();
    tc.pointerDown(10);
    expect(tc.getSnapshot().mode).toBe('momentary_peek');
    expect(tc.pointerCancel().mode).toBe('off');
  });

  it('6. 3-Tier Priority Banter Queue: P0 > P1 > P2 zero-overwrite, >=6s per-seat cooldown, <=1 ambient per 3 turns, 850ms air-pocket exchange & <=52 char guard', () => {
    const queue = new BroadcastBanterQueue();
    queue.setTurnNumber(1);

    // 6a. <= 52 char mobile enforcement with ZERO ellipsis truncation (strict studio law!)
    const longLine =
      'Oh come on darling, I have been tracking that exact Queen of Spades since turn two!';
    const trimmed = enforceMobileBanterLength(longLine);
    expect(trimmed.length).toBeLessThanOrEqual(BANTER_MAX_MOBILE_CHARS);
    expect(trimmed).not.toMatch(/(\.{2,}|…)/);
    expect(enforceMobileBanterLength('Careful now... I clocked that card!')).not.toMatch(/(\.{2,}|…)/);

    const unbroken = 'A'.repeat(75);
    const trimmedUnbroken = enforceMobileBanterLength(unbroken);
    expect(trimmedUnbroken.length).toBeLessThanOrEqual(BANTER_MAX_MOBILE_CHARS);
    expect(trimmedUnbroken).not.toMatch(/(\.{2,}|…)/);

    // Canonical fitBroadcastText parity & boundary values (empty, ellipsis-only, <=0, NaN, dangling connector)
    expect(enforceMobileBanterLength(longLine)).toBe(fitBroadcastText(longLine, BANTER_MAX_MOBILE_CHARS));
    expect(clampChyronBadge('QUEEN OF SPADES ALERT')).toBe(
      fitBroadcastText('QUEEN OF SPADES ALERT', CHYRON_MAX_BADGE_CHARS),
    );
    expect(clampChyronDetail('Cleo passed the Queen to the corner seat right now')).toBe(
      fitBroadcastText('Cleo passed the Queen to the corner seat right now', CHYRON_MAX_DETAIL_CHARS),
    );
    expect(enforceMobileBanterLength('')).toBe('');
    expect(enforceMobileBanterLength('... … ...')).toBe('');
    expect(enforceMobileBanterLength('Short line', 0)).toBe('');
    expect(enforceMobileBanterLength('Short line', -4)).toBe('');
    expect(clampChyronBadge('BADGE', 0)).toBe('');
    expect(clampChyronDetail('DETAIL', -1)).toBe('');
    expect(enforceMobileBanterLength('Short line', Number.NaN)).toBe('Short line');

    // 6b. P2 ambient accepted on turn 1 with dwell in [1200, 1600]
    const p2Turn1 = queue.enqueue(
      {
        seatId: 'west',
        mascotId: 'barnaby',
        speakerName: 'Gus',
        text: 'Pass the donut, I feel lucky!',
        priority: 'P2',
      },
      1000,
    );
    expect(p2Turn1.accepted).toBe(true);
    const p2Dwell = p2Turn1.item!.expiresAtMs - p2Turn1.item!.startedAtMs;
    expect(p2Dwell).toBeGreaterThanOrEqual(1200);
    expect(p2Dwell).toBeLessThanOrEqual(1600);

    // 6c. Zero mid-sentence overwrite by routine P1/P2 while P2 is active
    const midP1 = queue.enqueue(
      {
        seatId: 'north',
        mascotId: 'vesper',
        speakerName: 'Cleo',
        text: 'Interesting draw there.',
        priority: 'P1',
      },
      1500,
    );
    expect(midP1.accepted).toBe(false);
    expect(midP1.reason).toBe('active_line_protected');

    // 6d. Strictly higher P0 climax DOES preempt lower-priority active line
    const p0Preempt = queue.enqueue(
      {
        seatId: 'north',
        mascotId: 'vesper',
        speakerName: 'Cleo',
        text: 'Queen of Spades, straight to your lap!',
        priority: 'P0',
      },
      1600,
    );
    expect(p0Preempt.accepted).toBe(true);
    expect(p0Preempt.preempted).toBe(true);
    const p0Dwell = p0Preempt.item!.expiresAtMs - p0Preempt.item!.startedAtMs;
    expect(p0Dwell).toBeGreaterThanOrEqual(2200);
    expect(p0Dwell).toBeLessThanOrEqual(2800);

    // 6e. Hard >= 6000ms per-seat cooldown
    const northTooSoon = queue.enqueue(
      {
        seatId: 'north',
        mascotId: 'vesper',
        speakerName: 'Cleo',
        text: 'Still my table.',
        priority: 'P1',
      },
      1600 + BANTER_SEAT_COOLDOWN_MS - 1,
    );
    expect(northTooSoon.accepted).toBe(false);
    expect(northTooSoon.reason).toBe('seat_cooldown');

    const northReady = queue.enqueue(
      {
        seatId: 'north',
        mascotId: 'vesper',
        speakerName: 'Cleo',
        text: 'Clean meld, darling.',
        priority: 'P1',
      },
      1600 + BANTER_SEAT_COOLDOWN_MS,
    );
    expect(northReady.accepted).toBe(true);
    const p1Dwell = northReady.item!.expiresAtMs - northReady.item!.startedAtMs;
    expect(p1Dwell).toBeGreaterThanOrEqual(1600);
    expect(p1Dwell).toBeLessThanOrEqual(2100);

    // 6f. Routine silence budget: <= 1 ambient (P2) per 3 turns
    queue.setTurnNumber(2);
    const ambTurn2 = queue.enqueue(
      {
        seatId: 'east',
        mascotId: 'clover',
        speakerName: 'Sunny',
        text: 'Ooh, great table!',
        priority: 'P2',
      },
      20_000,
    );
    expect(ambTurn2.accepted).toBe(false);
    expect(ambTurn2.reason).toBe('ambient_silence_budget');

    queue.setTurnNumber(3);
    expect(
      queue.enqueue(
        { seatId: 'east', mascotId: 'clover', speakerName: 'Sunny', text: 'Tail wagging!', priority: 'P2' },
        21_000,
      ).reason,
    ).toBe('ambient_silence_budget');

    queue.setTurnNumber(1 + BANTER_AMBIENT_TURN_STRIDE); // Turn 4 -> allowed!
    const ambTurn4 = queue.enqueue(
      { seatId: 'east', mascotId: 'clover', speakerName: 'Sunny', text: 'Best day at the park!', priority: 'P2' },
      22_000,
    );
    expect(ambTurn4.accepted).toBe(true);

    // 6g. 2-Beat Air-Pocket Cross-Seat Exchange Sequencer (primary -> 850ms silence -> reply)
    const vocalSpy = vi.fn();
    const dir = createBroadcastDirector({
      audioBridge: { playAnimalVocal: vocalSpy },
    });
    const exStart = dir.enqueueBanterExchange(
      {
        seatId: 'west',
        mascotId: 'mochi',
        speakerName: 'Hank',
        text: 'Hand over those Kings right now.',
        priority: 'P1',
        vocalMood: 'salty',
        seatCompass: 'west',
      },
      {
        seatId: 'east',
        mascotId: 'peacock',
        speakerName: 'Beau',
        text: 'Darling, patience is a virtue.',
        priority: 'P1',
        vocalMood: 'smug',
        seatCompass: 'east',
      },
      1000,
    );
    expect(exStart.accepted).toBe(true);
    expect(vocalSpy).toHaveBeenCalledTimes(1);
    const primaryEnd = exStart.item!.expiresAtMs;

    // During primary: primary stays visible
    expect(dir.tick(primaryEnd - 10).banter?.seatId).toBe('west');
    // Inside 850ms air pocket: table is cleanly silent!
    expect(dir.tick(primaryEnd).banter).toBeNull();
    expect(dir.tick(primaryEnd + BANTER_EXCHANGE_AIR_POCKET_MS - 1).banter).toBeNull();
    expect(vocalSpy).toHaveBeenCalledTimes(1);

    // At primaryEnd + 850ms: reply activates AND fires its organic vocal cue once!
    const replyState = dir.tick(primaryEnd + BANTER_EXCHANGE_AIR_POCKET_MS);
    expect(replyState.banter?.seatId).toBe('east');
    expect(replyState.banter?.mascotId).toBe('peacock');
    expect(vocalSpy).toHaveBeenCalledTimes(2);
    expect(vocalSpy).toHaveBeenLastCalledWith('peacock', 'smug', 'east');
  });

  it('7. Mobile-Proof BeatLeaseWatchdog: leaseDeadline = now + planned + 2200ms, heartbeat renewal & document.hidden pause/resume prevents false aborts', () => {
    const expiredBeats: string[] = [];
    const watchdog = new BeatLeaseWatchdog({
      onExpired: (id) => expiredBeats.push(id),
    });

    // Start beat at t = 1000, planned = 800 -> deadline = 1000 + 800 + 2200 = 4000
    const started = watchdog.startBeat('deal-01', 800, 1000);
    expect(started.leaseDeadlineMs).toBe(1000 + 800 + BEAT_WATCHDOG_GRACE_MS);
    expect(watchdog.check(3999).expired).toBe(false);

    // Heartbeat renewal extends lease smoothly
    expect(watchdog.renewHeartbeat('deal-01', 1000, 3500)).toBe(true);
    expect(watchdog.getStatus(3500).leaseDeadlineMs).toBe(3500 + 1000 + BEAT_WATCHDOG_GRACE_MS);

    // Mobile user switches to text message (document.visibilityState === 'hidden') at t = 4700 (2000ms left)
    watchdog.setDocumentHidden(true, 4700);
    // 10 minutes pass while backgrounded -> ZERO false abort!
    const whileHidden = watchdog.check(4700 + 600_000);
    expect(whileHidden.paused).toBe(true);
    expect(whileHidden.expired).toBe(false);
    expect(expiredBeats).toEqual([]);

    // Player returns to game at t = 604,700 -> remaining 2000ms + 600ms resume buffer restored!
    const resumed = watchdog.setDocumentHidden(false, 604_700);
    expect(resumed.paused).toBe(false);
    expect(resumed.leaseDeadlineMs).toBe(604_700 + 2000 + BEAT_WATCHDOG_RESUME_BUFFER_MS);
    expect(watchdog.check(604_700 + 2500).expired).toBe(false);

    // Only expires if genuinely stuck AFTER resumed deadline
    const stuck = watchdog.check(604_700 + 2000 + BEAT_WATCHDOG_RESUME_BUFFER_MS);
    expect(stuck.expired).toBe(true);
    expect(expiredBeats).toEqual(['deal-01']);

    // attachDocumentVisibility helper reacts to visibilitychange cleanly
    let hiddenFlag = false;
    const listeners = new Set<() => void>();
    const fakeDoc = {
      get visibilityState(): DocumentVisibilityState {
        return hiddenFlag ? 'hidden' : 'visible';
      },
      addEventListener: (_e: 'visibilitychange', cb: () => void) => {
        listeners.add(cb);
      },
      removeEventListener: (_e: 'visibilitychange', cb: () => void) => {
        listeners.delete(cb);
      },
    };
    let mockNow = 10_000;
    const detach = watchdog.attachDocumentVisibility(fakeDoc, () => mockNow);
    watchdog.startBeat('reveal-02', 600, mockNow);
    hiddenFlag = true;
    mockNow = 10_500;
    for (const fn of listeners) fn();
    expect(watchdog.getStatus(999_999).paused).toBe(true);
    expect(watchdog.check(999_999).expired).toBe(false);
    detach();
    expect(listeners.size).toBe(0);
  });

  it('8. Adaptive Tempo Mirroring EMA: clamps [400ms, 4000ms], scales routine +-15% and Camille 0.82x..1.22x', () => {
    const tracker = new HumanTempoTracker();
    expect(tracker.getEmaMs()).toBe(1600);
    expect(tracker.getRoutineCadenceScale()).toBeCloseTo(1.0, 4);
    expect(tracker.getCamilleMirrorFactor()).toBeCloseTo(1.0, 4);

    // Ignores malformed samples safely
    tracker.recordDecisionLatency(Number.NaN);
    tracker.recordDecisionLatency(-500);
    expect(tracker.getSampleCount()).toBe(0);

    // Fast player (clamped at 400ms floor even if 50ms clicks arrive)
    for (let i = 0; i < 40; i += 1) {
      tracker.recordDecisionLatency(50);
    }
    expect(tracker.getEmaMs()).toBeGreaterThanOrEqual(400);
    expect(tracker.getEmaMs()).toBeLessThan(410);
    expect(tracker.getRoutineCadenceScale()).toBeCloseTo(0.85, 2);
    expect(tracker.getCamilleMirrorFactor()).toBeCloseTo(0.82, 2);
    expect(tracker.getEffectiveCadenceScale('chameleon', 'broadcast')).toBeCloseTo(0.82, 2);

    // Thoughtful slow player (clamped at 4000ms ceiling even if 30s pause arrives)
    tracker.reset();
    for (let i = 0; i < 40; i += 1) {
      tracker.recordDecisionLatency(30_000);
    }
    expect(tracker.getEmaMs()).toBeLessThanOrEqual(4000);
    expect(tracker.getEmaMs()).toBeGreaterThan(3980);
    expect(tracker.getRoutineCadenceScale()).toBeCloseTo(1.15, 2);
    expect(tracker.getCamilleMirrorFactor()).toBeCloseTo(1.22, 2);
    expect(PACE_PRESET_MULTIPLIERS).toEqual(BROADCAST_PACE_MULTIPLIERS);
    expect(tracker.getEffectiveCadenceScale('vesper', 'snappy')).toBeCloseTo(
      BROADCAST_PACE_MULTIPLIERS.snappy * 1.15,
      2,
    );
  });

  it('9. Mobile-First Zero-Box BroadcastChrome: quiet idle, 52x52 Table-Cam handedness, Landscape mutual exclusion, Showdown 0ms Deal + X-Ray Turning Point & custom Thumb-Riffle Scrub', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);

    const dealSpy = vi.fn();
    const xraySpy = vi.fn();
    const scrubSpy = vi.fn();
    const camDownSpy = vi.fn();
    const camUpSpy = vi.fn();

    const director = createBroadcastDirector({
      preferences: { handedness: 'left' },
    });
    const chrome = new BroadcastChrome({
      onDealNextHand: dealSpy,
      onToggleXRay: xraySpy,
      onScrubReplayTurn: scrubSpy,
      onTableCamPointerDown: camDownSpy,
      onTableCamPointerUp: camUpSpy,
    });
    chrome.mount(host);

    // 9a. Idle table: completely quiet (zero viewfinder, zero chyron, zero banter, zero showdown)
    const idleState = director.getRenderState(1000);
    chrome.render(idleState);
    expect(host.querySelector('[data-testid="bc-table-cam-viewfinder"]')).toBeNull();
    expect(host.querySelector('[data-testid="bc-climax-chyron"]')).toBeNull();
    expect(host.querySelector('[data-testid="bc-banter-rail"]')).toBeNull();
    expect(host.querySelector('[data-testid="bc-showdown-bar"]')).toBeNull();
    expect(host.querySelector('[data-testid="bc-table-cam-btn"]')).not.toBeNull();
    expect(chrome.getRootElement()?.dataset.handedness).toBe('left');

    // 9b. Active Table-Cam renders ruby viewfinder tally & corner brackets ONLY when active
    director.onTableCamPointerDown(2000);
    director.onTableCamPointerUp(2100); // Quick tap -> LOCKED
    director.showChyron(
      {
        badge: 'QUEEN OF SPADES ALERT', // > 14 chars -> clamped strictly <= 14
        detail: 'Cleo just dropped the 13-point Queen directly onto your lap!', // > 28 chars -> clamped <= 28
        tone: 'crimson',
        priority: 'P0',
      },
      2200,
    );
    director.enqueueBanter(
      {
        seatId: 'north',
        mascotId: 'vesper',
        speakerName: 'Cleo',
        text: 'Careful <script>alert(1)</script> Queen is mine!',
        priority: 'P0',
        emphasisWord: 'Queen',
      },
      2200,
    );

    // Portrait: viewfinder + chyron + banter rail all clean, lengths enforced, XSS escaped!
    chrome.render(director.getRenderState(2250));
    expect(host.querySelector('[data-testid="bc-table-cam-tally"]')?.textContent).toContain('LOCKED');
    const badgeText = host.querySelector('[data-testid="bc-chyron-badge"]')?.textContent ?? '';
    const detailText = host.querySelector('[data-testid="bc-chyron-detail"]')?.textContent ?? '';
    expect(badgeText.length).toBeLessThanOrEqual(CHYRON_MAX_BADGE_CHARS);
    expect(detailText.length).toBeLessThanOrEqual(CHYRON_MAX_DETAIL_CHARS);
    expect(clampChyronBadge('SUPER LONG BADGE TEXT').length).toBeLessThanOrEqual(14);
    expect(clampChyronDetail('A VERY LONG DETAIL STRING OVER TWENTY EIGHT CHARS').length).toBeLessThanOrEqual(28);

    const banterRail = host.querySelector('[data-testid="bc-banter-rail"]');
    expect(banterRail).not.toBeNull();
    expect(banterRail?.querySelector('img')?.getAttribute('src')).toBe('./art/characters/sly_cat/avatar.webp');
    expect(banterRail?.querySelector('.bc-banter__emphasis')?.textContent).toBe('Queen');
    expect(banterRail?.querySelector('script')).toBeNull();
    expect(renderEmphasisTextHtml('Boom! <b>Mine</b>', 'Mine')).not.toContain('<b>');

    // 9c. Strict Mutual-Exclusion in 844x390 Landscape: NEVER both chyron and banter simultaneously!
    director.onOrientationChange('landscape', { width: 844, height: 390 });
    const landscapeState = director.getRenderState(2300);
    chrome.render(landscapeState);
    const hasChyronLand = host.querySelector('[data-testid="bc-climax-chyron"]') !== null;
    const hasBanterLand = host.querySelector('[data-testid="bc-banter-rail"]') !== null;
    expect(hasChyronLand && hasBanterLand).toBe(false);
    expect(hasChyronLand || hasBanterLand).toBe(true);

    // Even direct renderBroadcastChromeMarkup enforces landscape mutual exclusion defensively
    const rawBothHtml = renderBroadcastChromeMarkup({
      ...landscapeState,
      chyron: {
        badge: 'GIN!',
        detail: 'Zero deadwood',
        tone: 'gold',
        priority: 'P1',
        startedAtMs: 0,
        expiresAtMs: 5000,
      },
      banter: {
        id: 99,
        seatId: 'east',
        mascotId: 'peacock',
        speakerName: 'Beau',
        text: 'Magnificent finish!',
        emphasisWord: 'Magnificent',
        priority: 'P0',
        tone: 'positive',
        startedAtMs: 0,
        expiresAtMs: 5000,
      },
    });
    expect(rawBothHtml).toContain('bc-banter-rail');
    expect(rawBothHtml).not.toContain('bc-climax-chyron');

    // 9d. On-Table Showdown Bar + 1-Tap X-Ray Turning Point + Custom Thumb-Riffle Scrub (zero <input type="range">)
    director.onOrientationChange('portrait', { width: 390, height: 844 });
    director.setShowdownState({
      active: true,
      winnerLabel: 'You Win the Hand',
      scoreSummary: '+25 pts • 0 Deadwood Gin',
      canDealNextHand: true,
      xrayOpen: false,
      turningPoint: {
        turnNumber: 7,
        beforeWinPct: 78,
        afterWinPct: 26,
        actorName: 'Cleo',
        actorMascotId: 'vesper',
        summary: 'Discarding Q♠ into Cleo’s waiting run swung the hand.',
      },
      bluffConfessions: [
        {
          mascotId: 'chameleon',
          speakerName: 'Camille',
          wasBluff: true,
          caption: 'My amber cheek tell on Turn 5 was a pure decoy!',
        },
      ],
      replaySteps: [
        { turnNumber: 5, label: 'Camille decoy shift', winPct: 64 },
        { turnNumber: 6, label: 'You drew 9♥', winPct: 78 },
        { turnNumber: 7, label: 'Turning Point Q♠', winPct: 26, isTurningPoint: true },
        { turnNumber: 8, label: 'Showdown Gin', winPct: 100 },
      ],
      selectedReplayIndex: 2,
    });

    chrome.render(director.getRenderState(3000));
    const dealBtn = host.querySelector<HTMLButtonElement>('[data-testid="bc-deal-next-btn"]');
    const xrayBtn = host.querySelector<HTMLButtonElement>('[data-testid="bc-xray-toggle-btn"]');
    expect(dealBtn).not.toBeNull();
    expect(xrayBtn).not.toBeNull();
    expect(host.querySelector('[data-testid="bc-xray-overlay"]')).toBeNull();

    // Instant 0ms Deal Next Hand click fires immediately
    dealBtn?.click();
    expect(dealSpy).toHaveBeenCalledTimes(1);

    // 1-Tap X-Ray toggle reveals Win-Probability swing, bluff confession & custom riffle rail
    xrayBtn?.click();
    expect(xraySpy).toHaveBeenCalledTimes(1);
    director.toggleShowdownXRay();
    chrome.render(director.getRenderState(3050));

    expect(host.querySelector('[data-testid="bc-xray-overlay"]')).not.toBeNull();
    expect(host.querySelector('input[type="range"]')).toBeNull(); // Hard ban on native HTML range sliders!
    expect(host.querySelector('[data-testid="bc-xray-prob"]')?.textContent).toContain('78% → 26%');
    expect(host.querySelector('[data-testid="bc-xray-prob"]')?.textContent).toContain('-52%');
    expect(host.querySelector('[data-testid="bc-xray-confessions"]')?.textContent).toContain(
      'BLUFF CONFESSED',
    );

    // Custom riffle Prev/Next buttons scrub turns cleanly
    host.querySelector<HTMLButtonElement>('[data-testid="bc-riffle-prev"]')?.click();
    expect(scrubSpy).toHaveBeenLastCalledWith(1);
    host.querySelector<HTMLButtonElement>('[data-testid="bc-riffle-next"]')?.click();
    expect(scrubSpy).toHaveBeenLastCalledWith(3);

    // Real pointer drag across riffle track & Table-Cam pointerdown/pointerup (including off-target window release)
    const riffleTrack = host.querySelector<HTMLElement>('[data-testid="bc-riffle-track"]')!;
    vi.spyOn(riffleTrack, 'getBoundingClientRect').mockReturnValue({
      x: 100,
      y: 0,
      left: 100,
      top: 0,
      right: 300,
      bottom: 20,
      width: 200,
      height: 20,
      toJSON: () => ({}),
    });
    const makePointerEv = (type: string, opts: { pointerId?: number; clientX?: number } = {}) => {
      const ev = new Event(type, { bubbles: true, cancelable: true }) as PointerEvent;
      Object.defineProperty(ev, 'pointerId', { value: opts.pointerId ?? 1 });
      Object.defineProperty(ev, 'clientX', { value: opts.clientX ?? 0 });
      return ev;
    };
    riffleTrack.dispatchEvent(makePointerEv('pointerdown', { pointerId: 7, clientX: 100 }));
    expect(scrubSpy).toHaveBeenLastCalledWith(0);
    window.dispatchEvent(makePointerEv('pointermove', { pointerId: 7, clientX: 300 }));
    expect(scrubSpy).toHaveBeenLastCalledWith(3);
    window.dispatchEvent(makePointerEv('pointerup', { pointerId: 7, clientX: 300 }));

    // Table-Cam pointerdown on button + thumb-drift pointerup on window still releases cleanly!
    const camBtn = host.querySelector<HTMLButtonElement>('[data-testid="bc-table-cam-btn"]')!;
    camBtn.dispatchEvent(makePointerEv('pointerdown', { pointerId: 11 }));
    expect(camDownSpy).toHaveBeenCalledTimes(1);
    window.dispatchEvent(makePointerEv('pointerup', { pointerId: 11 }));
    expect(camUpSpy).toHaveBeenCalledTimes(1);

    // Keyboard accessibility: Enter on Table-Cam toggles lock; ArrowLeft on riffle scrubs back
    const toggleLockSpy = vi.fn();
    chrome.setCallbacks({
      onTableCamToggleLock: toggleLockSpy,
      onScrubReplayTurn: scrubSpy,
    });
    camBtn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(toggleLockSpy).toHaveBeenCalledTimes(1);
    riffleTrack.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    expect(scrubSpy).toHaveBeenLastCalledWith(1);

    chrome.dispose();
    expect(host.querySelector('[data-testid="broadcast-chrome-layer"]')).toBeNull();
  });

  it('10. Regression Suite: Audio edge cases (Own-Music transition, Silence-Drop race, 20ms micro-tick fade, MascotChime stop), Banter Air-Pocket protection, oddsMode gating, Whole-Word Emphasis & Persistent Chrome DOM', async () => {
    vi.useFakeTimers();

    // 10a. AudioEngine: tension/atmosphere set during Own Music Mode MUST apply when Own Music Mode turns off!
    const harness = installWebAudioTestHarness();
    const engine = createAudioEngine({
      musicVolume: 0.7,
      ambienceVolume: 0.6,
      sfxVolume: 0.9,
      ownMusicMode: true,
    });
    await engine.unlock();
    engine.setBroadcastTensionMix(0.95, 300);
    engine.syncAtmosphereAmbience({ causticPulse: 1.9 });
    expect(engine.getBroadcastMixState().musicTargetGain).toBe(0);

    // Turning off Own Music Mode wires broadcast mix graph & ramps filters/gains immediately!
    engine.setOwnMusicMode(false);
    const liveMix = engine.getBroadcastMixState();
    expect(liveMix.musicTargetGain).toBeLessThan(0.45);
    expect(liveMix.musicLowpassHz).toBeLessThan(2200);
    expect(harness.filters.length).toBeGreaterThanOrEqual(2);
    expect(harness.filters.some((f) => f.frequency.value < 2200)).toBe(true);

    // 10b. Silence drop MUST NOT be slowed down by a concurrent 1200ms setBroadcastTensionMix call!
    const nowBeforeDrop = 1.0;
    engine.triggerPreRevealSilenceDrop(300);
    engine.setBroadcastTensionMix(0.8, 1200);
    // Music broadcast gain (gains[5]) must ramp rapidly (<= 0.03s) to 0.02, NOT over 1.2s!
    const musicBroadcastGain = harness.gains[5];
    const lastRamp = musicBroadcastGain.gain.calls
      .filter((c) => c.method === 'linearRampToValueAtTime')
      .at(-1);
    expect(lastRamp).toBeDefined();
    expect(lastRamp!.value).toBeCloseTo(0.02, 3);
    expect(lastRamp!.time! - nowBeforeDrop).toBeLessThanOrEqual(0.04);

    // After 300ms silence drop rebounds cleanly to the updated 0.8 tension level!
    vi.advanceTimersByTime(310);
    expect(engine.getBroadcastMixState().silenceDropActive).toBe(false);
    expect(engine.getBroadcastMixState().musicTargetGain).toBeCloseTo(0.45, 2);

    // 10c. 20ms scrub_detent micro-tactile tick schedules a smooth click-free fade-out before stop()!
    const gainsBeforeTick = harness.gains.length;
    await engine.playMicroTactileTick('scrub_detent');
    const tickGain = harness.gains.slice(gainsBeforeTick).at(-1);
    expect(tickGain).toBeDefined();
    expect(
      tickGain!.gain.calls.some(
        (c) => c.method === 'linearRampToValueAtTime' && (c.value ?? 1) <= 0.001,
      ),
    ).toBe(true);

    // 10d. playMascotChime registers active voice so disabling partnerChimes stops it immediately!
    const srcBeforeChime = harness.sources.length;
    await engine.playMascotChime('peacock', 'east');
    const chimeSource = harness.sources[srcBeforeChime];
    expect(chimeSource).toBeDefined();
    engine.applySettings({ partnerChimes: false });
    expect(chimeSource.stopArgs.length).toBeGreaterThan(0);

    // 10e. syncAtmosphereAmbience({}) resets cleanly to exact neutral (gain 1.0, cutoff 20000 Hz)
    engine.setBroadcastTensionMix(0, 100);
    engine.syncAtmosphereAmbience({});
    expect(engine.getBroadcastMixState().ambienceLowpassHz).toBe(20000);
    expect(engine.getBroadcastMixState().ambienceTargetGain).toBeCloseTo(1.0, 2);
    engine.dispose();

    // 10f. Banter Air-Pocket Protection: routine P2 blocked inside 850ms gap; P0 cancels stale reply!
    const dir = createBroadcastDirector({
      preferences: { cameraIntensity: 'cinema', oddsMode: 'pure_felt', pacePreset: 'snappy' },
    });
    const ex = dir.enqueueBanterExchange(
      {
        seatId: 'west',
        mascotId: 'mochi',
        speakerName: 'Hank',
        text: 'Hand over those Aces.',
        priority: 'P1',
      },
      {
        seatId: 'east',
        mascotId: 'peacock',
        speakerName: 'Beau',
        text: 'Never in a million years!',
        priority: 'P1',
      },
      1000,
    );
    expect(ex.accepted).toBe(true);
    const gapMid = ex.item!.expiresAtMs + 200; // Inside 850ms silent air pocket
    const routineIntruder = dir.enqueueBanter(
      {
        seatId: 'north',
        mascotId: 'barnaby',
        speakerName: 'Gus',
        text: 'Anyone got snacks?',
        priority: 'P2',
      },
      gapMid,
    );
    expect(routineIntruder.accepted).toBe(false);
    expect(routineIntruder.reason).toBe('active_line_protected');
    expect(dir.banterQueue.hasPendingReply()).toBe(true);

    // P0 Climax preempts during air pocket AND clears stale reply so it never fires belatedly!
    const climaxInterrupt = dir.enqueueBanter(
      {
        seatId: 'north',
        mascotId: 'vesper',
        speakerName: 'Cleo',
        text: 'Queen of Spades dropped!',
        priority: 'P0',
      },
      gapMid + 50,
    );
    expect(climaxInterrupt.accepted).toBe(true);
    expect(climaxInterrupt.preempted).toBe(true);
    expect(dir.banterQueue.hasPendingReply()).toBe(false);
    expect(dir.tick(climaxInterrupt.item!.expiresAtMs + 1000).banter).toBeNull();

    // 10g. Table-Cam camera state cohesion: engaging Table-Cam cancels director cutaway & survives player felt touch!
    const dirCut = dir.requestCameraShot(
      { tier: 2, priority: 'P0', cutawayKind: 'whip_pan_chain', focusSeatOrId: 'cpu-east' },
      5000,
    );
    expect(dirCut.accepted).toBe(true);
    expect(dir.getCameraState(5000).directorOwned).toBe(true);

    dir.onTableCamPointerDown(5100);
    dir.onTableCamPointerUp(5180); // Quick tap -> LOCKED
    expect(dir.getCameraState(5180).cutawayKind).toBe('table_cam');
    expect(dir.getCameraState(5180).shotRequest?.preset).toBe('table_cam');
    expect(dir.getCameraState(5180).directorOwned).toBe(false);

    // Player tapping a card while Table-Cam is locked must NOT corrupt camera out of table_cam!
    const tapWhileLocked = dir.notifyPlayerInteraction(5200);
    expect(tapWhileLocked.reason).toBe('table_cam_locked');
    expect(dir.getCameraState(5200).cutawayKind).toBe('table_cam');

    // 10h. oddsMode filtering: pure_felt suppresses odds & analyst chyrons; broadcast shows standard only; analyst shows all!
    expect(
      dir.showChyron({ badge: 'POT ODDS', detail: '34% equity • 9 outs', isOdds: true }, 6000),
    ).toBeNull();
    expect(
      dir.showChyron({ badge: 'ANALYST', detail: 'Flush outs 9/46', analystOnly: true }, 6000),
    ).toBeNull();
    expect(isChyronAllowedForOddsMode({ isOdds: true }, 'pure_felt')).toBe(false);
    expect(isChyronAllowedForOddsMode({ analystOnly: true }, 'broadcast')).toBe(false);
    expect(isChyronAllowedForOddsMode({ analystOnly: true }, 'analyst')).toBe(true);

    dir.updatePreferences({ oddsMode: 'analyst' });
    expect(
      dir.showChyron({ badge: 'ANALYST', detail: 'Flush outs 9/46', analystOnly: true }, 6100),
    ).not.toBeNull();

    // 10i. renderEmphasisTextHtml matches whole words ONLY ("War" never highlights inside "Beware"!)
    const warHtml = renderEmphasisTextHtml('Beware! War is coming!', 'War');
    expect(warHtml).toBe('Beware! <strong class="bc-banter__emphasis">War</strong> is coming!');
    const queenHtml = renderEmphasisTextHtml('Watch out for Q♠ now!', 'Q♠');
    expect(queenHtml).toBe('Watch out for <strong class="bc-banter__emphasis">Q♠</strong> now!');

    // 10j. BroadcastChrome persistent DOM: Table-Cam button & riffle track keep exact element identity + focus!
    const host = document.createElement('div');
    document.body.appendChild(host);
    const scrubSpy = vi.fn();
    const camDownSpy = vi.fn();
    const chrome = new BroadcastChrome({
      onScrubReplayTurn: scrubSpy,
      onTableCamPointerDown: camDownSpy,
    });
    chrome.mount(host);
    dir.setShowdownState({
      active: true,
      winnerLabel: 'You Win',
      scoreSummary: '+25 pts',
      canDealNextHand: true,
      xrayOpen: true,
      turningPoint: {
        turnNumber: 4,
        beforeWinPct: 40,
        afterWinPct: 82,
        actorName: 'You',
        summary: 'Clean Gin!',
      },
      bluffConfessions: [],
      replaySteps: [
        { turnNumber: 1, label: 'Deal', winPct: 50 },
        { turnNumber: 2, label: 'Draw', winPct: 40 },
        { turnNumber: 3, label: 'Meld', winPct: 82, isTurningPoint: true },
      ],
      selectedReplayIndex: 1,
    });
    chrome.render(dir.getRenderState(6200));
    const camBtnBefore = host.querySelector<HTMLButtonElement>('[data-testid="bc-table-cam-btn"]')!;
    const trackBefore = host.querySelector<HTMLElement>('[data-testid="bc-riffle-track"]')!;
    trackBefore.focus();
    expect(document.activeElement).toBe(trackBefore);

    // Right-click on Table-Cam must be ignored!
    const rightClickEv = new Event('pointerdown', { bubbles: true, cancelable: true }) as PointerEvent;
    Object.defineProperty(rightClickEv, 'pointerType', { value: 'mouse' });
    Object.defineProperty(rightClickEv, 'button', { value: 2 });
    Object.defineProperty(rightClickEv, 'pointerId', { value: 99 });
    camBtnBefore.dispatchEvent(rightClickEv);
    expect(camDownSpy).not.toHaveBeenCalled();

    // Updating replay index & rendering keeps exact same Table-Cam button AND focused riffle track!
    dir.scrubShowdownReplay(2);
    chrome.render(dir.getRenderState(6250));
    expect(host.querySelector('[data-testid="bc-table-cam-btn"]')).toBe(camBtnBefore);
    expect(host.querySelector('[data-testid="bc-riffle-track"]')).toBe(trackBefore);
    expect(document.activeElement).toBe(trackBefore);
    expect(trackBefore.getAttribute('aria-valuenow')).toBe('2');

    // Home/End keyboard navigation on slider
    trackBefore.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    expect(scrubSpy).toHaveBeenLastCalledWith(0);
    trackBefore.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    expect(scrubSpy).toHaveBeenLastCalledWith(2);

    // Analyst badge visible in X-Ray overlay when oddsMode === 'analyst'
    expect(host.querySelector('[data-testid="bc-xray-analyst-tag"]')).not.toBeNull();

    chrome.dispose();
  });

  // -------------------------------------------------------------------------
  // 11. Round 2 — Living-Diorama StartScreenHub, 5 Broadcast Settings & Broadcast-Aware Table Chrome
  // -------------------------------------------------------------------------
  it('11. Round 2 Living-Diorama StartScreenHub, 5 Broadcast Settings in ParlorFolios & Broadcast-Aware ParlorTableChrome', () => {
    // 11a. Living-Diorama StartScreenHub: 6 sculpted game cards, ZERO Roman numerals, Quick Deal + Setup + Folio hooks
    const hubHost = document.createElement('div');
    document.body.appendChild(hubHost);
    const selectGameSpy = vi.fn();
    const quickDealSpy = vi.fn();
    const openFolioSpy = vi.fn();
    renderStartScreenHub(
      hubHost,
      {
        worldId: 'park_bench',
        deckId: 'hoyle_heritage',
        leadPartnerId: 'barnaby',
        dailyStreak: 4,
      },
      {
        onSelectGame: selectGameSpy,
        onQuickDeal: quickDealSpy,
        onOpenFolio: openFolioSpy,
      },
    );

    const cards = Array.from(hubHost.querySelectorAll<HTMLButtonElement>('[data-select-game]'));
    expect(cards.length).toBe(6);
    const hubText = hubHost.textContent ?? '';
    expect(hubText).not.toMatch(/\b(I|II|III|IV|V|VI)\s+(Go Fish|Classic War|Crazy Eights|Old Maid|Gin Rummy|Hearts)\b/);
    expect(hubHost.querySelectorAll('.bookcloth-blade__emblem').length).toBe(6);
    // Check for Updates moved out of visible Start Screen into Audio/Settings sheet!
    expect(hubHost.querySelector('[data-check-updates="1"]')).toBeNull();
    expect(hubHost.querySelectorAll('[data-open-folio]').length).toBe(4);

    // Quick-Deal CTA updates to hovered/focused game and invokes onQuickDeal
    const heartsCard = hubHost.querySelector<HTMLButtonElement>('[data-select-game="hearts"]')!;
    heartsCard.dispatchEvent(new Event('focus'));
    const quickDealBtn = hubHost.querySelector<HTMLButtonElement>('[data-testid="start-quick-deal-btn"]')!;
    expect(quickDealBtn.textContent).toContain('Hearts');
    quickDealBtn.click();
    expect(quickDealSpy).toHaveBeenCalledWith('hearts');

    // Clicking game card still fires onSelectGame for setup compatibility
    heartsCard.click();
    expect(selectGameSpy).toHaveBeenCalledWith('hearts');

    // 11b. ParlorFolios Audio/Settings sheet wires all 5 Broadcast Settings cleanly
    const modalHost = document.createElement('div');
    document.body.appendChild(modalHost);
    const save = createDefaultSaveState();
    const cfg: ClubTableConfig = {
      gameId: 'go_fish',
      variantId: 'classic',
      playerCount: 2,
      opponents: ['barnaby', 'vesper', 'pip'],
      difficulty: 'club',
      targetMode: 'standard',
      worldId: 'park_bench',
      deckId: 'hoyle_heritage',
      jumboIndex: false,
      autoPond: false,
    };
    const patches: Array<Partial<GameplayOptions>> = [];
    const mockAudio = createAudioEngine(save.audio);
    renderParlorFolioModal(modalHost, 'audio', {
      getConfig: () => cfg,
      getSave: () => save,
      audioEngine: mockAudio,
      inActiveMatch: false,
      onUpdateConfig: vi.fn(),
      onUpdateProfile: vi.fn(),
      onUpdateGameplayOptions: (p) => patches.push(p),
      onUpdateAudio: vi.fn(),
      onDealGame: vi.fn(),
      onReturnLobby: vi.fn(),
      onClose: vi.fn(),
    });

    modalHost.querySelector<HTMLButtonElement>('[data-testid="folio-broadcast-cam-cinema"]')?.click();
    modalHost.querySelector<HTMLButtonElement>('[data-testid="folio-broadcast-odds-analyst"]')?.click();
    modalHost.querySelector<HTMLButtonElement>('[data-testid="folio-broadcast-tempo-snappy"]')?.click();
    modalHost.querySelector<HTMLButtonElement>('[data-testid="folio-broadcast-animal-cues"]')?.click();
    modalHost.querySelector<HTMLButtonElement>('[data-testid="folio-broadcast-cold-opens"]')?.click();

    expect(patches).toEqual([
      { cameraIntensity: 'cinema' },
      { oddsMode: 'analyst' },
      { pacePreset: 'snappy' },
      { voiceFoleyEnabled: false },
      { venueColdOpensEnabled: false },
    ]);
    mockAudio.dispose();

    // 11c. ParlorTableChrome suppresses legacy colliding speech/spotlight when useBroadcastHud=true
    //      and hides whisper/quick-react when showdownActive=true
    const ctrl = new MultiGameController(cfg, 'Player');
    const vis = ctrl.getVisualState();
    vis.rivals[0].speechSlip = {
      headline: 'Got any Kings?',
      tone: 'neutral',
    };
    vis.activeSpotlightReveal = {
      id: 'spot-1',
      actorId: 'cpu-1',
      actorName: 'Gus',
      actorCompass: 'north',
      kickerLabel: 'Book of Kings!',
      cards: [],
      tone: 'book',
    };

    const chromeHost = document.createElement('div');
    document.body.appendChild(chromeHost);
    const noopHandlers = {
      onReturnLobby: vi.fn(),
      onOpenFolio: vi.fn(),
      onCycleSort: vi.fn(),
      onTogglePairsPopover: vi.fn(),
      onToggleHintPopover: vi.fn(),
      onUndo: vi.fn(),
      onToggleLogPopover: vi.fn(),
      onClosePopover: vi.fn(),
      onClaimTram: vi.fn(),
      onHandCard: vi.fn(),
      onCommitHandCard: vi.fn(),
      onPond: vi.fn(),
      onPrimaryCoin: vi.fn(),
      onRivalSeat: vi.fn(),
      onRivalBlindSlot: vi.fn(),
      onWildSuit: vi.fn(),
      onCenterCard: vi.fn(),
      onTableStack: vi.fn(),
      onPassEnvelope: vi.fn(),
      onHoldAndPass: vi.fn(),
      onLayOldMaidPairs: vi.fn(),
      onMixOldMaidHand: vi.fn(),
      onGoFishReply: vi.fn(),
      onGoFishSlamMeld: vi.fn(),
      onWarShuffleDeck: vi.fn(),
      onGinPassUpcard: vi.fn(),
    };
    renderParlorTableChrome(
      chromeHost,
      {
        visual: vis,
        stagedCard: null,
        hoverPreview: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        showdownActive: false,
      },
      noopHandlers,
    );
    expect(chromeHost.querySelector('.parlor-dialogue-stage')).toBeNull();
    expect(chromeHost.querySelector('.table-spotlight-reveal')).toBeNull();

    renderParlorTableChrome(
      chromeHost,
      {
        visual: vis,
        stagedCard: null,
        hoverPreview: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        showdownActive: true,
      },
      noopHandlers,
    );
    expect(chromeHost.querySelector('.parlor-table-chrome.is-showdown-active')).not.toBeNull();
    expect(chromeHost.querySelector('[data-testid="turn-whisper-pill"]')).toBeNull();
    expect(chromeHost.querySelector('[data-testid="quick-react-toggle"]')).toBeNull();
  });

  // -------------------------------------------------------------------------
  // 12. Round 2 — On-Table 3D Showdown Dock, Voice-Foley Toggle & Live Director Camera Cues
  // -------------------------------------------------------------------------
  it('12. Round 2 On-Table 3D Showdown Dock (standings/hands/Gin/match actions), BroadcastDirector APIs & live allowCameraCue', () => {
    const vocalSpy = vi.fn();
    const dir = createBroadcastDirector({
      audioBridge: { playAnimalVocal: vocalSpy },
    });

    // 12a. Voice foley toggle cleanly suppresses & restores animal vocals
    dir.setVoiceFoleyEnabled(false);
    expect(dir.isVoiceFoleyEnabled()).toBe(false);
    dir.enqueueBanter(
      {
        seatId: 'north',
        mascotId: 'barnaby',
        speakerName: 'Gus',
        text: 'Passing a snack over!',
        priority: 'P1',
        vocalMood: 'smug',
        seatCompass: 'north',
      },
      1000,
    );
    expect(vocalSpy).not.toHaveBeenCalled();

    dir.setVoiceFoleyEnabled(true);
    dir.enqueueBanter(
      {
        seatId: 'east',
        mascotId: 'vesper',
        speakerName: 'Cleo',
        text: 'Nice try, darling.',
        priority: 'P0',
        vocalMood: 'sly',
        seatCompass: 'east',
      },
      1500,
    );
    expect(vocalSpy).toHaveBeenCalledTimes(1);

    // 12b. recordHumanLatency + setOrientation preserves Table-Cam lock + resetMatchPresentation clears all state
    expect(dir.recordHumanLatency(950)).toBeGreaterThanOrEqual(400);
    dir.onTableCamToggleLock();
    const landscapeSnap = dir.setOrientation('landscape', { width: 844, height: 390 });
    expect(landscapeSnap.isLocked).toBe(true);
    expect(landscapeSnap.orientation).toBe('landscape');

    // 12c. Enhanced On-Table 3D Showdown Dock renders standings, trophies, X-Ray hands, Gin breakdown & match actions
    const host = document.createElement('div');
    document.body.appendChild(host);
    const rematchSpy = vi.fn();
    const lobbySpy = vi.fn();
    const chrome = new BroadcastChrome({
      onRematch: rematchSpy,
      onReturnLobby: lobbySpy,
    });
    chrome.mount(host);
    chrome.setVisible(false);
    expect(host.querySelector('[data-testid="broadcast-chrome-layer"]')?.getAttribute('data-visible')).toBe('false');
    chrome.setVisible(true);

    dir.setShowdownState({
      active: true,
      winnerLabel: 'You Knocked for Gin!',
      scoreSummary: '+34 pts • Match Complete',
      canDealNextHand: true,
      xrayOpen: true,
      isMatchOver: true,
      showMatchActions: true,
      standings: [
        { name: 'You', score: 112, deltaText: '+34', isWinner: true },
        { name: 'Cleo', score: 68, deltaText: '+0', isWinner: false },
      ],
      revealedHands: [{ seatName: 'Cleo', mascotId: 'vesper', cards: ['K♣', '9♦'] }],
      ginBreakdown: {
        outcome: 'GIN!',
        knockerLabel: 'You: 0 DW',
        defenderLabel: 'Cleo: 19 DW',
        layoffsLabel: 'None',
      },
      newlyUnlockedTitles: ['Clean Gin'],
      turningPoint: {
        turnNumber: 6,
        beforeWinPct: 48,
        afterWinPct: 96,
        actorName: 'You',
        summary: 'Snatched 7♠ to complete Gin',
      },
      bluffConfessions: [],
      replaySteps: [{ turnNumber: 6, label: 'Gin Knock', winPct: 96, isTurningPoint: true }],
      selectedReplayIndex: 0,
    });
    chrome.render(dir.getRenderState(2000));

    expect(host.querySelector('[data-testid="bc-showdown-standings"]')?.textContent).toContain('112');
    expect(host.querySelector('[data-testid="bc-showdown-trophies"]')?.textContent).toContain('Clean Gin');
    expect(host.querySelector('[data-testid="bc-xray-hands"]')?.textContent).toContain('K♣');
    expect(host.querySelector('[data-testid="bc-xray-gin"]')?.textContent).toContain('GIN!');
    expect(host.querySelector('[data-testid="bc-deal-next-btn"]')?.textContent).toContain('New Match');
    host.querySelector<HTMLButtonElement>('[data-testid="bc-deal-next-btn"]')?.click();
    host.querySelector<HTMLButtonElement>('[data-testid="bc-lobby-btn"]')?.click();
    expect(rematchSpy).toHaveBeenCalledTimes(1);
    expect(lobbySpy).toHaveBeenCalledTimes(1);

    // Mid-match hand-over shows separate Fresh button alongside Deal Next Hand
    dir.setShowdownState({
      ...dir.getRenderState(2000).showdown!,
      isMatchOver: false,
      showMatchActions: true,
    });
    chrome.render(dir.getRenderState(2050));
    expect(host.querySelector('[data-testid="bc-deal-next-btn"]')?.textContent).toContain('Deal Next Hand');
    host.querySelector<HTMLButtonElement>('[data-testid="bc-rematch-btn"]')?.click();
    expect(rematchSpy).toHaveBeenCalledTimes(2);

    dir.resetMatchPresentation();
    const afterReset = dir.getRenderState(2500);
    expect(afterReset.showdown).toBeNull();
    expect(afterReset.chyron).toBeNull();
    expect(afterReset.banter).toBeNull();
    expect(afterReset.tableCam.active).toBe(false);
    chrome.dispose();

    // 12d. resolveDirectorBeatDispatchPlan enables live camera cues & maps all Phase 0 broadcast beats
    const rivals = [{ playerId: 'cpu-1' }, { playerId: 'cpu-2' }];
    const phase0Kinds = [
      'war_tie_buildup',
      'war_spoils_reveal',
      'gofish_hook_armed',
      'gofish_caught_on_line',
      'hearts_moon_watch',
      'hearts_queen_danger',
      'gin_knock_reveal_buildup',
      'gin_layoff_cascade',
      'old_maid_hover_tension',
      'crazy_eights_one_card_alert',
      'crazy_eights_recycle',
      'poker_all_in_runout',
      'blackjack_natural_21',
    ] as const;
    for (const kind of phase0Kinds) {
      const plan = resolveDirectorBeatDispatchPlan(
        { seq: 1, kind, actorId: 'cpu-1', intensity: 'dramatic' },
        rivals,
      );
      expect(plan, `Expected valid dispatch plan for ${kind}`).not.toBeNull();
      expect(plan!.beatPayload.allowCameraCue).toBe(true);
    }

    // Keep unused GameId import clean in type check
    const _checkGameId: GameId = 'hearts';
    expect(_checkGameId).toBe('hearts');
  });

  // -------------------------------------------------------------------------
  // 13. Round 2 Review Hardening — Face-Down War Flag, Global Tally Obstacles,
  //     Capture-Phase Gesture Arbitration, Cross-Seat Exchanges, Gin 3-Beat & Single Watchdog
  // -------------------------------------------------------------------------
  it('13. Round 2 Review Hardening: Tactical vs Face-Down War chrome flag, BeatLeaseWatchdog single source of truth & Gin 3-beat / cross-seat wiring', () => {
    const noopHandlers = {
      onReturnLobby: vi.fn(),
      onOpenFolio: vi.fn(),
      onCycleSort: vi.fn(),
      onTogglePairsPopover: vi.fn(),
      onToggleHintPopover: vi.fn(),
      onUndo: vi.fn(),
      onToggleLogPopover: vi.fn(),
      onClosePopover: vi.fn(),
      onClaimTram: vi.fn(),
      onHandCard: vi.fn(),
      onCommitHandCard: vi.fn(),
      onPond: vi.fn(),
      onPrimaryCoin: vi.fn(),
      onRivalSeat: vi.fn(),
      onRivalBlindSlot: vi.fn(),
      onWildSuit: vi.fn(),
      onCenterCard: vi.fn(),
      onTableStack: vi.fn(),
      onPassEnvelope: vi.fn(),
      onHoldAndPass: vi.fn(),
      onLayOldMaidPairs: vi.fn(),
      onMixOldMaidHand: vi.fn(),
      onGoFishReply: vi.fn(),
      onGoFishSlamMeld: vi.fn(),
      onWarShuffleDeck: vi.fn(),
      onGinPassUpcard: vi.fn(),
    };

    // 13a. Classic Face-Down War sets data-face-down-war="1", Tactical 3-Card War sets data-face-down-war="0"
    const classicWarCtrl = new MultiGameController(
      {
        gameId: 'classic_war',
        variantId: 'classic',
        playerCount: 2,
        opponents: ['barnaby', 'vesper', 'pip'],
        difficulty: 'club',
        targetMode: 'standard',
        worldId: 'velvet_club',
        deckId: 'hoyle_heritage',
        jumboIndex: false,
        autoPond: false,
      },
      'Player',
    );
    const tacticalWarCtrl = new MultiGameController(
      {
        gameId: 'classic_war',
        variantId: 'tactical',
        playerCount: 2,
        opponents: ['barnaby', 'vesper', 'pip'],
        difficulty: 'club',
        targetMode: 'standard',
        worldId: 'velvet_club',
        deckId: 'hoyle_heritage',
        jumboIndex: false,
        autoPond: false,
      },
      'Player',
    );
    const host = document.createElement('div');
    document.body.appendChild(host);

    renderParlorTableChrome(
      host,
      {
        visual: classicWarCtrl.getVisualState(),
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        showdownActive: false,
      },
      noopHandlers,
    );
    expect(host.querySelector('.parlor-table-chrome')?.getAttribute('data-face-down-war')).toBe('1');

    renderParlorTableChrome(
      host,
      {
        visual: tacticalWarCtrl.getVisualState(),
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        showdownActive: false,
      },
      noopHandlers,
    );
    expect(host.querySelector('.parlor-table-chrome')?.getAttribute('data-face-down-war')).toBe('0');

    // 13b. Static wiring guards on src/main.ts:
    // - Legacy 3100ms hardcoded cpuWatchdogTimer removed in favor of BeatLeaseWatchdog
    // - Capture-phase touch gesture arbitration, War deciding cc.card.id peel, Old Maid signed [-1..+1] gaze sweep
    // - Cross-seat banter exchanges via enqueueBanterExchange & Gin Rummy 3-beat tabletop showdown in table_cam
    const mainSrc = fs.readFileSync(path.join(ROOT, 'src/main.ts'), 'utf8');
    expect(mainSrc).not.toContain('cpuWatchdogTimer');
    expect(mainSrc).not.toContain('Math.max(3100');
    expect(mainSrc).toContain('enqueueBanterExchange');
    expect(mainSrc).toContain('ginShowdownSequence');
    expect(mainSrc).toContain('{ capture: true }');
    expect(mainSrc).toContain('decidingCenterCard?.card.id');
    expect(mainSrc).toContain('(hoverSpec.slotNormX - 0.5) * 2');
  });

  // -------------------------------------------------------------------------
  // 14. Round 2.5 Pre-Critic Polish: SW Precache Budget, 6-Game Broadcast Show Bug,
  //     4-Color Vector Mini-Card Chips, Club Studio Sheet & Sculpted Collector Fan
  // -------------------------------------------------------------------------
  it('14. Round 2.5 Polish: Offline MP3 Precache, 6-Game Broadcast Show Bug, Vector Mini-Card Chips, Club Studio & Table-Cam Prompt Hide', () => {
    // 14a. vite.config.ts & AudioEngine swap 240 KB mascot_barnaby.wav -> lightweight voice + broadcast micro-foley MP3s
    const viteCfg = fs.readFileSync(path.join(ROOT, 'vite.config.ts'), 'utf8');
    expect(viteCfg).not.toContain('mascot_barnaby');
    expect(viteCfg).toContain('voice_barnaby_cheer');
    expect(viteCfg).toContain('table_cam_whoosh');
    expect(viteCfg).toContain('peel_tick');
    expect(viteCfg).toContain('xray_sting');
    expect(viteCfg).toContain('stolen_royal_chime');

    const audioSrc = fs.readFileSync(path.join(ROOT, 'src/audio/AudioEngine.ts'), 'utf8');
    expect(audioSrc).not.toContain("mascot_barnaby.wav'");
    expect(audioSrc).toContain('./audio/sfx/voice_barnaby_cheer.mp3');

    // 14b. Per-Game Broadcast Show Bug across all 6 classic games
    const makeCtrl = (gameId: GameId, variantId?: string) =>
      new MultiGameController(
        {
          gameId,
          variantId: variantId ?? (gameId === 'gin_rummy' ? 'standard' : 'classic'),
          playerCount: gameId === 'hearts' ? 4 : 2,
          opponents: ['barnaby', 'vesper', 'pip'],
          difficulty: 'club',
          targetMode: 'standard',
          worldId: 'park_bench',
          deckId: 'hoyle_heritage',
          jumboIndex: false,
          autoPond: false,
          seed: 42,
        },
        'Player',
      );

    // Classic War normal & active War tie
    const warVis = makeCtrl('classic_war').getVisualState();
    const warNormal = buildBroadcastGameBug(warVis);
    expect(warNormal.gameId).toBe('classic_war');
    expect(warNormal.primaryText).toMatch(/DUEL • R\d+/);

    warVis.warTieStage = {
      active: true,
      warDepth: 2,
      stage: 'awaiting_champion',
      stepIndex: 4,
      totalSteps: 4,
      totalBurnPairs: 3,
      visibleBurnPairs: 3,
      chantLabel: 'I-DE-CLARE-WAR!',
      potSizeAtStake: 18,
    };
    const warTieBug = buildBroadcastGameBug(warVis);
    expect(warTieBug.primaryText).toBe('⚔ WAR #2');
    expect(warTieBug.secondaryText).toBe('18 AT STAKE');
    expect(warTieBug.isPulse).toBe(true);

    // Hearts Safe/Broken + Q♠ Live/Out
    const heartsVis = makeCtrl('hearts').getVisualState();
    const heartsBug = buildBroadcastGameBug(heartsVis);
    expect(heartsBug.primaryText).toBe('♥ SAFE');
    expect(heartsBug.secondaryText).toBe('Q♠ LIVE');
    if (heartsVis.tableTracker?.heartsTracker) {
      heartsVis.tableTracker.heartsTracker.heartsBroken = true;
      heartsVis.tableTracker.heartsTracker.queenTaken = true;
    }
    const heartsBrokenBug = buildBroadcastGameBug(heartsVis);
    expect(heartsBrokenBug.primaryText).toBe('♥ BROKEN');
    expect(heartsBrokenBug.secondaryText).toBe('Q♠ OUT');

    // Old Maid pairs + eyes_over_cards focus vignette
    const omVis = makeCtrl('old_maid', 'tell_hunter').getVisualState();
    const omBug = buildBroadcastGameBug(omVis, { oldMaidEyesOverCardsActive: true });
    expect(omBug.primaryText).toBe('♠ OLD MAID');
    expect(omBug.secondaryText).toMatch(/\d+ PAIR/);
    expect(omBug.focusVignette).toBe(true);

    // Gin Rummy DW + KNOCK READY glow
    const ginVis = makeCtrl('gin_rummy').getVisualState();
    ginVis.humanHud = {
      ...(ginVis.humanHud ?? { summaryLabel: 'You • 0 pts' }),
      ginDeadwood: { points: 7, status: 'knock_ready', badgeLabel: 'DW: 7' },
    };
    const ginBug = buildBroadcastGameBug(ginVis);
    expect(ginBug.primaryText).toBe('DW 7');
    expect(ginBug.secondaryText).toBe('KNOCK READY');
    expect(ginBug.isReady).toBe(true);
    expect(ginBug.meterPct).toBeGreaterThan(70);

    // Go Fish Books indicator
    const gfVis = makeCtrl('go_fish').getVisualState();
    const gfBug = buildBroadcastGameBug(gfVis);
    expect(gfBug.primaryText).toMatch(/BOOKS \d+–\d+/);

    // Crazy Eights Wild Suit (explicitly declared via 8) + 1 CARD! alert, vs non-Wild ACTIVE SUIT
    const c8Vis = makeCtrl('crazy_eights').getVisualState();
    c8Vis.activeWildSuit = 'hearts';
    (c8Vis as typeof c8Vis & { crazyEightsWildDeclared?: boolean }).crazyEightsWildDeclared = true;
    c8Vis.oneCardDangerSeats = ['cpu-1'];
    const c8Bug = buildBroadcastGameBug(c8Vis);
    expect(c8Bug.primaryText).toBe('WILD SUIT: ♥ HEARTS');
    expect(c8Bug.alertText).toBe('1 CARD!');
    expect(c8Bug.isPulse).toBe(true);

    (c8Vis as typeof c8Vis & { crazyEightsWildDeclared?: boolean }).crazyEightsWildDeclared = false;
    c8Vis.oneCardDangerSeats = [];
    const c8ActiveBug = buildBroadcastGameBug(c8Vis);
    expect(c8ActiveBug.primaryText).toBe('ACTIVE SUIT: ♥ HEARTS');
    expect(c8ActiveBug.isPulse).toBe(false);

    // 14c. BroadcastChrome renders Per-Game Show Bug, Old Maid vignette, hides bug on Table-Cam,
    //      and renders crisp 4-color inline SVG mini-card chips in X-Ray while preserving 'K♣' textContent!
    const host = document.createElement('div');
    document.body.appendChild(host);
    const dir = createBroadcastDirector();
    const chrome = new BroadcastChrome();
    chrome.mount(host);
    dir.setGameBug(omBug);
    chrome.render(dir.getRenderState(100));
    expect(host.querySelector('[data-testid="bc-game-bug"]')?.getAttribute('data-game-vibe')).toBe('old_maid');
    expect(host.querySelector('[data-testid="bc-oldmaid-vignette"]')).not.toBeNull();

    // Engaging Table-Cam hides the show bug cleanly for pure felt inspection
    dir.onTableCamPointerDown(200);
    dir.onTableCamPointerUp(280);
    chrome.render(dir.getRenderState(300));
    expect(host.querySelector('[data-testid="bc-game-bug"]')).toBeNull();
    dir.onTableCamToggleLock();

    // X-Ray mini-card chips render inline vector SVGs with distinct 4-color suit classes
    dir.setShowdownState({
      active: true,
      winnerLabel: 'You Win',
      scoreSummary: '+25 pts',
      canDealNextHand: true,
      xrayOpen: true,
      turningPoint: {
        turnNumber: 5,
        beforeWinPct: 44,
        afterWinPct: 92,
        actorName: 'You',
        summary: 'Clean knock!',
      },
      bluffConfessions: [],
      replaySteps: [{ turnNumber: 5, label: 'Knock', winPct: 92, isTurningPoint: true }],
      selectedReplayIndex: 0,
      revealedHands: [{ seatName: 'Gus', cards: ['5♣', '5♠', 'Q♥', 'J♦'] }],
    });
    chrome.render(dir.getRenderState(400));
    const handsEl = host.querySelector('[data-testid="bc-xray-hands"]')!;
    expect(handsEl.textContent).toContain('5♣');
    expect(handsEl.textContent).toContain('5♠');
    expect(handsEl.querySelectorAll('svg.bc-card-pill__svg')).toHaveLength(4);
    expect(handsEl.querySelector('.bc-card-pill--clubs')).not.toBeNull();
    expect(handsEl.querySelector('.bc-card-pill--spades')).not.toBeNull();
    expect(handsEl.querySelector('.bc-card-pill--hearts')).not.toBeNull();
    expect(handsEl.querySelector('.bc-card-pill--diamonds')).not.toBeNull();
    chrome.dispose();

    // 14d. Club Studio Audio sheet: header renamed, 5 concise tabs, custom brass slider & Done footer button!
    const modalHost = document.createElement('div');
    document.body.appendChild(modalHost);
    const save = createDefaultSaveState();
    const audio = createAudioEngine(save.audio);
    renderParlorFolioModal(modalHost, 'audio', {
      getConfig: () => ({
        gameId: 'go_fish',
        variantId: 'classic',
        playerCount: 2,
        opponents: ['barnaby', 'vesper', 'pip'],
        difficulty: 'club',
        targetMode: 'standard',
        worldId: 'park_bench',
        deckId: 'hoyle_heritage',
        jumboIndex: false,
        autoPond: false,
      }),
      getSave: () => save,
      audioEngine: audio,
      inActiveMatch: false,
      onUpdateConfig: vi.fn(),
      onUpdateProfile: vi.fn(),
      onUpdateGameplayOptions: vi.fn(),
      onUpdateAudio: vi.fn(),
      onCustomCardBackChanged: vi.fn(),
      onDealGame: vi.fn(),
      onReturnLobby: vi.fn(),
      onClose: vi.fn(),
    });
    expect(modalHost.querySelector('.parlor-folio__title')?.textContent).toBe('The Classics • Club Studio');
    const tabLabels = Array.from(modalHost.querySelectorAll('.folio-tab')).map((el) =>
      el.textContent?.trim(),
    );
    expect(tabLabels).toEqual(['Games', 'Venues', 'Decks', 'Rivals', 'Daily', 'Audio']);
    expect(modalHost.querySelector('[data-check-updates="1"]')).not.toBeNull();
    expect(modalHost.querySelectorAll('input.folio-brass-slider')).toHaveLength(3);
    expect(modalHost.querySelector('[data-testid="folio-done-btn"]')?.textContent?.trim()).toBe('Done');
    expect(modalHost.querySelector('[data-testid="folio-deal-btn"]')).toBeNull();
    audio.dispose();

    // 14e. StartScreenHub collector cards include data-blade-index="0..5" & ParlorTableChrome sets is-table-cam-active
    const startHost = document.createElement('div');
    document.body.appendChild(startHost);
    renderStartScreenHub(
      startHost,
      { worldId: 'park_bench', deckId: 'hoyle_heritage', leadPartnerId: 'barnaby', dailyStreak: 2 },
      { onSelectGame: vi.fn(), onOpenFolio: vi.fn() },
    );
    const bladeIndices = Array.from(startHost.querySelectorAll<HTMLElement>('[data-blade-index]')).map(
      (el) => el.dataset.bladeIndex,
    );
    expect(bladeIndices).toEqual(['0', '1', '2', '3', '4', '5']);

    const tableHost = document.createElement('div');
    document.body.appendChild(tableHost);
    const tableNoopHandlers = {
      onReturnLobby: vi.fn(),
      onOpenFolio: vi.fn(),
      onCycleSort: vi.fn(),
      onTogglePairsPopover: vi.fn(),
      onToggleHintPopover: vi.fn(),
      onUndo: vi.fn(),
      onToggleLogPopover: vi.fn(),
      onClosePopover: vi.fn(),
      onClaimTram: vi.fn(),
      onHandCard: vi.fn(),
      onPond: vi.fn(),
      onPrimaryCoin: vi.fn(),
      onRivalSeat: vi.fn(),
      onRivalBlindSlot: vi.fn(),
      onWildSuit: vi.fn(),
      onCenterCard: vi.fn(),
      onTableStack: vi.fn(),
      onPassEnvelope: vi.fn(),
    };
    renderParlorTableChrome(
      tableHost,
      {
        visual: warVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        showdownActive: false,
        tableCamActive: true,
      },
      tableNoopHandlers,
    );
    expect(
      tableHost.querySelector('.parlor-table-chrome')?.classList.contains('is-table-cam-active'),
    ).toBe(true);
  });

  // -------------------------------------------------------------------------
  // 15. Round 2.5 Addenda: Active Portrait TV Camera Storytelling, Clean Banter
  //     (Zero Archetype Suffix / Zero Desktop Truncation), Sleek Medallions &
  //     Dynamic `minHandY` Clearance for Prompt Pill, Table-Cam & Banter Rail
  // -------------------------------------------------------------------------
  it('15. Round 2.5 Addenda: Active Portrait TV Camera Glides vs Landscape CinemaScope, Clean Banter & Dynamic Hand-Card Clearance', () => {
    // 15a. Active Portrait TV camera storytelling (`requestPortraitRivalFocus` + `requestCardLandingFocus`)
    const dir = createBroadcastDirector({
      preferences: { cameraIntensity: 'balanced', pacePreset: 'broadcast' },
    });
    dir.setOrientation('portrait', { width: 390, height: 844 });

    // Routine opponent turn in Portrait glides onto active rival (`eyes_over_cards`, 320..420ms)
    const westGlide = dir.requestPortraitRivalFocus(
      { focusSeatOrId: 'cpu-west', seatCompass: 'west', holdMs: 1200 },
      1000,
    );
    expect(westGlide.accepted).toBe(true);
    expect(westGlide.shotRequest?.preset).toBe('eyes_over_cards');
    expect(westGlide.shotRequest?.focusSeatOrId).toBe('cpu-west');
    expect(westGlide.shotRequest?.blendMs).toBeGreaterThanOrEqual(320);
    expect(westGlide.shotRequest?.blendMs).toBeLessThanOrEqual(420);

    // Anti-nausea minimum shot hold prevents frantic back-to-back rival switching inside 520ms
    const rapidSwitch = dir.requestPortraitRivalFocus(
      { focusSeatOrId: 'cpu-east', seatCompass: 'east', holdMs: 1200 },
      1000 + PORTRAIT_RIVAL_MIN_HOLD_MS - 120,
    );
    expect(rapidSwitch.accepted).toBe(false);
    expect(rapidSwitch.cooldownRemainingMs).toBeGreaterThan(0);

    // Once anti-nausea hold passes, next rival turn glides smoothly WITHOUT waiting 15s!
    const eastGlide = dir.requestPortraitRivalFocus(
      { focusSeatOrId: 'cpu-east', seatCompass: 'east', holdMs: 1200 },
      1000 + PORTRAIT_RIVAL_MIN_HOLD_MS + 10,
    );
    expect(eastGlide.accepted).toBe(true);
    expect(eastGlide.shotRequest?.focusSeatOrId).toBe('cpu-east');

    // Cinema mode uses slightly brisker anti-nausea hold floor
    dir.updatePreferences({ cameraIntensity: 'cinema' });
    expect(dir.getPortraitCutMinHoldMs()).toBe(PORTRAIT_RIVAL_MIN_HOLD_CINEMA_MS);
    dir.updatePreferences({ cameraIntensity: 'balanced' });

    // High-impact card landing punches onto `macro_felt`, routine landing returns cleanly to Hero Table (Tier 0)
    const highLanding = dir.requestCardLandingFocus({ isHighImpact: true, holdMs: 840 }, 2200);
    expect(highLanding.accepted).toBe(true);
    expect(highLanding.shotRequest?.preset).toBe('macro_felt');

    const routineLanding = dir.requestCardLandingFocus({ isHighImpact: false }, 3100);
    expect(routineLanding.accepted).toBe(true);
    expect(routineLanding.tier).toBe(0);
    expect(routineLanding.directorOwned).toBe(false);

    // Instant 1-frame player yield cancels active rival glide cleanly
    dir.requestPortraitRivalFocus({ focusSeatOrId: 'cpu-north', seatCompass: 'north' }, 4000);
    expect(dir.getCameraState(4000).directorOwned).toBe(true);
    const playerYield = dir.notifyPlayerInteraction(4050);
    expect(playerYield.accepted).toBe(true);
    expect(playerYield.directorOwned).toBe(false);

    // Landscape (`844x390`) preserves wide CinemaScope framing with subtle Tier 1 lean on routine turns
    dir.setOrientation('landscape', { width: 844, height: 390 });
    const landTurn = dir.requestPortraitRivalFocus(
      { focusSeatOrId: 'cpu-west', seatCompass: 'west', isDramatic: false },
      5000,
    );
    expect(landTurn.accepted).toBe(true);
    expect(landTurn.tier).toBe(1);
    expect(Math.abs(landTurn.leanDeg)).toBeGreaterThanOrEqual(6);
    expect(Math.abs(landTurn.leanDeg)).toBeLessThanOrEqual(10);

    // Steady mode suppresses all Portrait rival glides & card-landing punches
    dir.setOrientation('portrait', { width: 390, height: 844 });
    dir.updatePreferences({ cameraIntensity: 'steady' });
    expect(
      dir.requestPortraitRivalFocus({ focusSeatOrId: 'cpu-west', seatCompass: 'west' }, 6000).reason,
    ).toBe('steady_mode_suppressed');
    expect(dir.requestCardLandingFocus({ isHighImpact: true }, 6000).reason).toBe(
      'steady_mode_suppressed',
    );

    // 15b. Banter cleanliness: archetype tag renders as speaker badge, NEVER concatenated onto spoken dialogue!
    const bcHost = document.createElement('div');
    document.body.appendChild(bcHost);
    const chrome = new BroadcastChrome();
    chrome.mount(bcHost);
    dir.updatePreferences({ cameraIntensity: 'balanced' });
    dir.enqueueBanter(
      {
        seatId: 'cpu-north',
        mascotId: 'barnaby',
        speakerName: 'Gus',
        speakerBadge: 'Reckless',
        text: "Crumbs brushed—mostly! Deal 'em fast!",
        priority: 'P1',
        seatCompass: 'north',
      },
      7000,
    );
    chrome.render(dir.getRenderState(7000));
    expect(bcHost.querySelector('[data-testid="bc-banter-text"]')?.textContent).toBe(
      "Crumbs brushed—mostly! Deal 'em fast!",
    );
    expect(bcHost.querySelector('[data-testid="bc-banter-text"]')?.textContent).not.toContain(
      'Reckless',
    );
    expect(bcHost.querySelector('[data-testid="bc-banter-badge"]')?.textContent).toContain(
      'Reckless',
    );

    // Static guard on src/main.ts: NEVER concatenate slip.detail onto dialogue, ALWAYS enforce 'mobile_active',
    // and NEVER let trailing CPU card-landing timeouts hijack an active Old Maid eyes_over_cards pluck shot!
    const mainSrc = fs.readFileSync(path.join(ROOT, 'src/main.ts'), 'utf8');
    expect(mainSrc).not.toContain('`${slip.headline} — ${slip.detail}`');
    expect(mainSrc).not.toContain("setBanterViewportMode(vp.isMobileViewport ? 'mobile_active' : 'desktop')");
    expect(mainSrc).toContain("setBanterViewportMode('mobile_active')");
    expect(mainSrc).toContain('this.oldMaidEyesOverCardsDonor !== null');
    expect(mainSrc).toContain('landingStepSeq !== this.cpuStepSeq');

    // 15c. Sleek broadcast `.seat-medallion__plate`, `.camera-view-btn__plate` & dynamic `minHandY` clearance
    const ctrl = new MultiGameController(
      {
        gameId: 'gin_rummy',
        variantId: 'standard',
        playerCount: 2,
        opponents: ['barnaby', 'vesper', 'pip'],
        difficulty: 'club',
        targetMode: 'standard',
        worldId: 'conservatory_hearth',
        deckId: 'hoyle_heritage',
        jumboIndex: false,
        autoPond: false,
        seed: 7,
      },
      'Player',
    );
    const vis = ctrl.getVisualState();
    const uiHost = document.createElement('div');
    document.body.appendChild(uiHost);
    const noopHandlers = {
      onReturnLobby: vi.fn(),
      onOpenFolio: vi.fn(),
      onCycleSort: vi.fn(),
      onTogglePairsPopover: vi.fn(),
      onToggleHintPopover: vi.fn(),
      onUndo: vi.fn(),
      onToggleLogPopover: vi.fn(),
      onClosePopover: vi.fn(),
      onClaimTram: vi.fn(),
      onHandCard: vi.fn(),
      onPond: vi.fn(),
      onPrimaryCoin: vi.fn(),
      onRivalSeat: vi.fn(),
      onRivalBlindSlot: vi.fn(),
      onWildSuit: vi.fn(),
      onCenterCard: vi.fn(),
      onTableStack: vi.fn(),
      onPassEnvelope: vi.fn(),
    };

    Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 844, configurable: true });

    renderParlorTableChrome(
      uiHost,
      {
        visual: vis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        showdownActive: false,
        tableCamActive: false,
      },
      noopHandlers,
    );
    expect(uiHost.querySelector('.seat-medallion__plate')).not.toBeNull();
    expect(uiHost.querySelector('.camera-view-btn__plate')).not.toBeNull();

    // Simulate Gin overhead hand cards sitting high at y = 404..595 and verify dynamic clearance lifts whisper & Table-Cam!
    const aboveStack = uiHost.querySelector<HTMLElement>('.table-above-hand-stack')!;
    const camBtn = bcHost.querySelector<HTMLElement>('[data-testid="bc-table-cam-btn"]')!;
    const banterEl = bcHost.querySelector<HTMLElement>('[data-testid="bc-banter-rail"]')!;
    vi.spyOn(aboveStack, 'getBoundingClientRect').mockReturnValue({
      left: 10,
      top: 450,
      right: 260,
      bottom: 486,
      width: 250,
      height: 36,
      x: 10,
      y: 450,
      toJSON: () => ({}),
    });
    vi.spyOn(camBtn, 'getBoundingClientRect').mockReturnValue({
      left: 316,
      top: 430,
      right: 368,
      bottom: 482,
      width: 52,
      height: 52,
      x: 316,
      y: 430,
      toJSON: () => ({}),
    });
    vi.spyOn(banterEl, 'getBoundingClientRect').mockReturnValue({
      left: 10,
      top: 84,
      right: 320,
      bottom: 138,
      width: 310,
      height: 54,
      x: 10,
      y: 84,
      toJSON: () => ({}),
    });

    syncLiveCameraProjectionChrome(uiHost, {
      visual: vis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right',
      fourColorSuits: false,
      useBroadcastHud: true,
      showdownActive: false,
      tableCamActive: false,
      handCardBounds: [
        {
          cardId: 'clubs-2',
          clickKey: 'clubs-2',
          index: 0,
          row: 0,
          minX: 46,
          maxX: 344,
          minY: 404,
          maxY: 595,
          centerX: 195,
          centerY: 500,
        },
      ],
    });

    // Whisper bottom lifted above minHandY=404 -> bottom >= 844 - 404 + 12 = 452px!
    expect(parseInt(aboveStack.style.bottom, 10)).toBeGreaterThanOrEqual(452);
    // Table-Cam button is parked in the upper-right prop-free corridor (top-anchored, never colliding with bottom hand or won piles)
    expect(camBtn.style.bottom).toBe('');
    // Banter rail top + height strictly <= minHandY - 10 (394px) -> 0px hand-card overlap!
    expect(parseInt(banterEl.style.top, 10) + 54).toBeLessThanOrEqual(394);

    // 15f. Desktop 1280x800: bottom-docked quick-react/Hint/Log buttons MUST NOT push `.bc-banter` off the bottom edge!
    Object.defineProperty(window, 'innerWidth', { value: 1280, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true });
    const hintBtn = uiHost.querySelector<HTMLElement>('[data-testid="console-hint"]');
    if (hintBtn) {
      vi.spyOn(hintBtn, 'getBoundingClientRect').mockReturnValue({
        left: 480,
        top: 742,
        right: 540,
        bottom: 786,
        width: 60,
        height: 44,
        x: 480,
        y: 742,
        toJSON: () => ({}),
      });
    }
    syncLiveCameraProjectionChrome(uiHost, {
      visual: vis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right',
      fourColorSuits: false,
      useBroadcastHud: true,
      showdownActive: false,
      tableCamActive: false,
      handCardBounds: [
        {
          cardId: 'clubs-2',
          clickKey: 'clubs-2',
          index: 0,
          row: 0,
          minX: 200,
          maxX: 1080,
          minY: 540,
          maxY: 720,
          centerX: 640,
          centerY: 630,
        },
      ],
    });
    const desktopBanterTop = parseInt(banterEl.style.top, 10);
    expect(desktopBanterTop).toBeGreaterThanOrEqual(50);
    expect(desktopBanterTop).toBeLessThanOrEqual(200);
    expect(desktopBanterTop + 54).toBeLessThanOrEqual(530);

    chrome.dispose();
  });

  // -------------------------------------------------------------------------
  // 16. Round 2.5 Review Regressions: Desktop vs Portrait Classification,
  //     Anti-Nausea Across Landing Reset, Complete Banter Sentence Guard,
  //     10-Card X-Ray Parity, Sculpted 6-Card Fan & Dynamic Corridor/Bug Avoidance
  // -------------------------------------------------------------------------
  it('16. Round 2.5 Review Regressions: Desktop Viewport Classification, Multi-CPU Anti-Nausea, Complete Banter Guard, 10-Card X-Ray & Corridor/Bug Avoidance', () => {
    // 16a. ensureCompleteBanterSentence: handles pre-slice >52 chars ending in '!', upstream-chopped multi-sentence, and single-clause >52 chars
    expect(
      ensureCompleteBanterSentence(
        "Donut crumbs brushed off—mostly! Deal 'em fast, I'm ready to play right now!",
      ),
    ).toBe('Donut crumbs brushed off—mostly!');
    expect(
      ensureCompleteBanterSentence(
        "Donut crumbs brushed off—mostly! Deal 'em fast, I'm",
      ),
    ).toBe('Donut crumbs brushed off—mostly!');
    const singleClause = ensureCompleteBanterSentence(
      'My shiny silver pocket watch says you are bluffing across the entire sunlit wooden park table',
    );
    expect(singleClause.length).toBeLessThanOrEqual(52);
    expect(singleClause).not.toMatch(/(\.{2,}|…)/);
    expect(singleClause).toMatch(/[.!?]$/);
    expect(ensureCompleteBanterSentence('Clean draw, partner!')).toBe('Clean draw, partner!');

    // 16b. Desktop 1280x800 (even when orientation === 'portrait') MUST NOT trigger Portrait eyes_over_cards cuts
    const dir = createBroadcastDirector({
      preferences: { cameraIntensity: 'balanced', pacePreset: 'broadcast' },
    });
    dir.setOrientation('portrait', { width: 1280, height: 800 });
    const desktopFocus = dir.requestPortraitRivalFocus(
      { focusSeatOrId: 'cpu-west', seatCompass: 'west', isDramatic: false },
      1000,
    );
    expect(desktopFocus.accepted).toBe(true);
    expect(desktopFocus.tier).toBe(1);
    expect(desktopFocus.cutawayKind).toBeNull();

    // 16c. True Portrait anti-nausea guard MUST still protect against rapid seat switching even after routine card-landing reset
    dir.setOrientation('portrait', { width: 390, height: 844 });
    const seat1 = dir.requestPortraitRivalFocus(
      { focusSeatOrId: 'cpu-west', seatCompass: 'west', holdMs: 1200 },
      2000,
    );
    expect(seat1.accepted).toBe(true);
    expect(seat1.shotRequest?.preset).toBe('eyes_over_cards');
    const routineLand = dir.requestCardLandingFocus({ isHighImpact: false }, 2200);
    expect(routineLand.tier).toBe(0);
    const rapidSeat2 = dir.requestPortraitRivalFocus(
      { focusSeatOrId: 'cpu-east', seatCompass: 'east', holdMs: 1200 },
      2000 + PORTRAIT_RIVAL_MIN_HOLD_MS - 120,
    );
    expect(rapidSeat2.accepted).toBe(false);
    expect(rapidSeat2.cooldownRemainingMs).toBeGreaterThan(0);

    // Player interaction resets anti-nausea seat memory immediately
    dir.notifyPlayerInteraction(2450);
    const afterPlayer = dir.requestPortraitRivalFocus(
      { focusSeatOrId: 'cpu-east', seatCompass: 'east', holdMs: 1200 },
      2460,
    );
    expect(afterPlayer.accepted).toBe(true);
    expect(afterPlayer.shotRequest?.focusSeatOrId).toBe('cpu-east');

    // 16d. BroadcastChrome viewportClass ('portrait' vs 'landscape' vs 'desktop') & 10-card Gin Rummy X-Ray parity
    const bcHost = document.createElement('div');
    document.body.appendChild(bcHost);
    const chrome = new BroadcastChrome();
    chrome.mount(bcHost);

    dir.setOrientation('portrait', { width: 1280, height: 800 });
    dir.setShowdownState({
      active: true,
      winnerLabel: 'Gus Knocks — 20 pts',
      scoreSummary: '+20 pts',
      verdictLine: '10-card melds verified end-to-end.',
      canDealNextHand: true,
      xrayOpen: true,
      turningPoint: {
        turnNumber: 6,
        beforeWinPct: 48,
        afterWinPct: 86,
        actorName: 'Gus',
        summary: 'Clean 10-card knock.',
      },
      bluffConfessions: [],
      replaySteps: [{ turnNumber: 6, label: 'Knock', winPct: 86, isTurningPoint: true }],
      selectedReplayIndex: 0,
      revealedHands: [
        {
          seatName: 'You',
          cards: ['A♠', '2♠', '3♠', '4♥', '5♥', '6♥', '7♣', '8♣', '9♦', '10♦'],
        },
        {
          seatName: 'Gus',
          cards: [
            'K♠', 'Q♠', 'J♠', '10♠', '9♠', '8♠', '7♠', '6♠', '5♠', '4♠', '3♠', '2♠',
          ],
        },
      ],
    });
    chrome.render(dir.getRenderState(3010));
    const bcLayer = bcHost.querySelector<HTMLElement>('.bc-layer')!;
    expect(bcLayer.dataset.viewportClass).toBe('desktop');

    const handRows = bcHost.querySelectorAll<HTMLElement>('.bc-xray__hand-row');
    expect(handRows.length).toBe(2);
    // 10-card Gin hand shows ALL 10 vector card pills (zero silent drop!)
    expect(handRows[0].querySelectorAll('.bc-card-pill:not(.bc-card-pill--more)').length).toBe(10);
    expect(handRows[0].querySelector('.bc-card-pill--more')).toBeNull();
    // 12-card hand shows 11 pills + '+1' explicit overflow indicator (Cycle 3 raised max inline fit 10 -> 11)
    expect(handRows[1].querySelectorAll('.bc-card-pill:not(.bc-card-pill--more)').length).toBe(11);
    expect(handRows[1].querySelector('.bc-card-pill--more')?.textContent).toBe('+1');

    // Switch to true Portrait -> dataset.viewportClass becomes 'portrait'
    dir.setOrientation('portrait', { width: 390, height: 844 });
    chrome.render(dir.getRenderState(3020));
    expect(bcLayer.dataset.viewportClass).toBe('portrait');
    // Switch to true Landscape -> dataset.viewportClass becomes 'landscape'
    dir.setOrientation('landscape', { width: 844, height: 390 });
    chrome.render(dir.getRenderState(3030));
    expect(bcLayer.dataset.viewportClass).toBe('landscape');
    dir.setShowdownState({
      active: false,
      winnerLabel: '',
      scoreSummary: '',
      canDealNextHand: false,
      xrayOpen: false,
      turningPoint: null,
      bluffConfessions: [],
      replaySteps: [],
      selectedReplayIndex: 0,
      revealedHands: [],
    });

    // 16e. Sculpted 6-Card Collector Fan markup on StartScreenHub
    const hubHost = document.createElement('div');
    document.body.appendChild(hubHost);
    renderStartScreenHub(
      hubHost,
      {
        selectedGameId: 'hearts',
        selectedWorldId: 'park_bench',
        selectedRivalId: 'barnaby',
        dailyChallenge: {
          dayKey: '2026-12-15',
          title: 'Heartbreaker',
          subtitle: 'Dodge Q♠ on the Park Bench',
          gameId: 'hearts',
          variantId: 'standard',
          worldId: 'park_bench',
          opponents: ['barnaby', 'vesper', 'pip'],
          difficulty: 'club',
          seed: 42,
          completed: false,
          bestMargin: 0,
        },
        updateStatus: { state: 'idle', label: 'Check for Updates', buildId: '2.0.0' },
        musicMuted: false,
        sfxMuted: false,
      },
      {
        onSelectGame: vi.fn(),
        onQuickDeal: vi.fn(),
        onOpenFolio: vi.fn(),
        onCheckUpdates: vi.fn(),
        onToggleMute: vi.fn(),
      },
    );
    const blades = Array.from(hubHost.querySelectorAll<HTMLElement>('.bookcloth-blade'));
    expect(blades.length).toBe(6);
    expect(blades.every((b) => b.querySelector('.collector-game-card__top') !== null)).toBe(true);
    expect(blades.every((b) => b.querySelector('.collector-game-card__crest svg.bookcloth-blade__emblem') !== null)).toBe(true);
    expect(blades[0].style.getPropertyValue('--fan-tilt')).not.toBe('0deg');
    expect(hubHost.querySelector('[data-testid="start-update-status-label"]')?.textContent?.trim()).toBe('Check for Updates');

    // 16f. Portrait upper-mid banter corridor preference + Landscape Show Bug hand-card avoidance + Desktop 3P center-top banter
    const ctrl = new MultiGameController(
      {
        gameId: 'hearts',
        variantId: 'standard',
        playerCount: 4,
        opponents: ['barnaby', 'vesper', 'pip'],
        difficulty: 'club',
        targetMode: 'standard',
        worldId: 'park_bench',
        deckId: 'hoyle_heritage',
        jumboIndex: false,
        autoPond: false,
        seed: 19,
      },
      'Player',
    );
    const vis = ctrl.getVisualState();
    const uiHost = document.createElement('div');
    document.body.appendChild(uiHost);
    const noopHandlers = {
      onReturnLobby: vi.fn(),
      onOpenFolio: vi.fn(),
      onCycleSort: vi.fn(),
      onTogglePairsPopover: vi.fn(),
      onToggleHintPopover: vi.fn(),
      onUndo: vi.fn(),
      onToggleLogPopover: vi.fn(),
      onClosePopover: vi.fn(),
      onClaimTram: vi.fn(),
      onHandCard: vi.fn(),
      onPond: vi.fn(),
      onPrimaryCoin: vi.fn(),
      onRivalSeat: vi.fn(),
      onRivalBlindSlot: vi.fn(),
      onWildSuit: vi.fn(),
      onCenterCard: vi.fn(),
      onTableStack: vi.fn(),
      onPassEnvelope: vi.fn(),
    };

    dir.setOrientation('portrait', { width: 390, height: 844 });
    dir.setGameBug({
      gameId: 'hearts',
      primaryText: '♥ SAFE',
      secondaryText: 'Q♠ LIVE',
    });
    dir.enqueueBanter(
      {
        seatId: 'cpu-west',
        mascotId: 'barnaby',
        speakerName: 'Gus',
        text: 'Watch those corners!',
        priority: 'P1',
        seatCompass: 'west',
      },
      9000,
    );
    chrome.render(dir.getRenderState(9000));

    Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 844, configurable: true });
    renderParlorTableChrome(
      uiHost,
      {
        visual: vis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        showdownActive: false,
        tableCamActive: false,
      },
      noopHandlers,
    );
    const banterEl = bcHost.querySelector<HTMLElement>('[data-testid="bc-banter-rail"]')!;
    vi.spyOn(banterEl, 'getBoundingClientRect').mockReturnValue({
      left: 10,
      top: 50,
      right: 260,
      bottom: 104,
      width: 250,
      height: 54,
      x: 10,
      y: 50,
      toJSON: () => ({}),
    });
    syncLiveCameraProjectionChrome(uiHost, {
      visual: vis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right',
      fourColorSuits: false,
      useBroadcastHud: true,
      showdownActive: false,
      tableCamActive: false,
      handCardBounds: [
        {
          cardId: 'clubs-2',
          clickKey: 'clubs-2',
          index: 0,
          row: 0,
          minX: 20,
          maxX: 370,
          minY: 590,
          maxY: 770,
          centerX: 195,
          centerY: 680,
        },
      ],
    });
    // Portrait banter MUST stay in upper-mid broadcast corridor (<= 160px), NOT drop down near y=520!
    expect(parseInt(banterEl.style.top, 10)).toBeLessThanOrEqual(160);

    // Landscape 844x390: when bottom-right Show Bug overlaps a wide 13-card hand, it relocates to open top rail!
    Object.defineProperty(window, 'innerWidth', { value: 844, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 390, configurable: true });
    const gameBugEl = bcHost.querySelector<HTMLElement>('[data-testid="bc-game-bug"]')!;
    vi.spyOn(gameBugEl, 'getBoundingClientRect').mockReturnValue({
      left: 690,
      top: 348,
      right: 830,
      bottom: 374,
      width: 140,
      height: 26,
      x: 690,
      y: 348,
      toJSON: () => ({}),
    });
    syncLiveCameraProjectionChrome(uiHost, {
      visual: vis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right',
      fourColorSuits: false,
      useBroadcastHud: true,
      showdownActive: false,
      tableCamActive: false,
      handCardBounds: [
        {
          cardId: 'hearts-ace',
          clickKey: 'hearts-ace',
          index: 12,
          row: 0,
          minX: 660,
          maxX: 735,
          minY: 260,
          maxY: 382,
          centerX: 697,
          centerY: 321,
        },
      ],
    });
    expect(parseInt(gameBugEl.style.top, 10)).toBeGreaterThanOrEqual(50);
    expect(parseInt(gameBugEl.style.top, 10)).toBeLessThanOrEqual(64);
    expect(gameBugEl.style.right).toBe('8px');
    expect(gameBugEl.style.bottom).toBe('auto');

    // Desktop 1280x800 3P: when West & East medallions occupy top corners, banter picks open top-center sky/window (0px overlap!)
    Object.defineProperty(window, 'innerWidth', { value: 1280, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true });
    const westMedAnchor = uiHost.querySelector<HTMLElement>('.seat-medallion-anchor[data-seat-compass="west"] .seat-medallion__plate');
    const eastMedAnchor = uiHost.querySelector<HTMLElement>('.seat-medallion-anchor[data-seat-compass="east"] .seat-medallion__plate');
    if (westMedAnchor) {
      vi.spyOn(westMedAnchor, 'getBoundingClientRect').mockReturnValue({
        left: 20, top: 60, right: 260, bottom: 92, width: 240, height: 32, x: 20, y: 60, toJSON: () => ({}),
      });
    }
    if (eastMedAnchor) {
      vi.spyOn(eastMedAnchor, 'getBoundingClientRect').mockReturnValue({
        left: 980, top: 60, right: 1240, bottom: 92, width: 260, height: 32, x: 980, y: 60, toJSON: () => ({}),
      });
    }
    syncLiveCameraProjectionChrome(uiHost, {
      visual: vis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right',
      fourColorSuits: false,
      useBroadcastHud: true,
      showdownActive: false,
      tableCamActive: false,
      handCardBounds: [
        {
          cardId: 'clubs-2',
          clickKey: 'clubs-2',
          index: 0,
          row: 0,
          minX: 200,
          maxX: 1080,
          minY: 540,
          maxY: 720,
          centerX: 640,
          centerY: 630,
        },
      ],
    });
    const d3pLeft = parseInt(banterEl.style.left, 10);
    // Must clear West medallion (right=260) AND East medallion (left=980) by centering in open sky!
    expect(d3pLeft).toBeGreaterThanOrEqual(264);
    expect(d3pLeft + 250).toBeLessThanOrEqual(976);

    chrome.dispose();
  });

  it('17. Cycle 2 Critic Teardown Fixes: Arbitrated Chyron/Bug Slot, Em-Dash Emphasis, Live X-Ray Rewind, Hearts Penalties, Context-Honest Console & Clean Catalog', () => {
    // 17a. Unified top broadcast slot: active P0 Chyron cleanly suppresses Show Bug (zero FINAL SHOWDOWN vs OLD MAID collision!)
    const host = document.createElement('div');
    document.body.appendChild(host);
    const dir = createBroadcastDirector();
    const chrome = new BroadcastChrome();
    chrome.mount(host);
    dir.setOrientation('portrait', { width: 390, height: 844 });
    dir.setGameBug({
      gameId: 'old_maid',
      primaryText: '♠ OLD MAID',
      secondaryText: '23 PAIRS',
      focusVignette: true,
      hasTacticalChip: true,
    });
    chrome.render(dir.getRenderState(100));
    expect(host.querySelector('[data-testid="bc-game-bug"]')).not.toBeNull();
    expect(host.querySelector('[data-testid="bc-oldmaid-vignette"]')).not.toBeNull();

    dir.showChyron(
      {
        badge: 'FINAL SHOWDOWN',
        detail: '5 cards left • 1 Queen',
        tone: 'crimson',
        priority: 'P0',
        durationMs: 3000,
      },
      200,
    );
    chrome.render(dir.getRenderState(250));
    expect(host.querySelector('[data-testid="bc-climax-chyron"]')).not.toBeNull();
    expect(host.querySelector('[data-testid="bc-game-bug"]')).toBeNull();
    expect(host.querySelector('[data-testid="bc-oldmaid-vignette"]')).not.toBeNull();

    // Once Chyron expires, Show Bug cleanly restores!
    chrome.render(dir.getRenderState(3500));
    expect(host.querySelector('[data-testid="bc-climax-chyron"]')).toBeNull();
    expect(host.querySelector('[data-testid="bc-game-bug"]')).not.toBeNull();

    // 17b. Em-dash emphasis regex NEVER merges tokens across "—" ("4s—steady" highlights ONLY "4s"!)
    expect(pickEmphasisWord('Holding 4s—steady hand.')).toBe('4s');
    const emHtml = renderEmphasisTextHtml('Holding 4s—steady hand.');
    expect(emHtml).toContain('<strong class="bc-banter__emphasis">4s</strong>—steady');
    expect(emHtml).not.toContain('4s—steady</strong>');

    // 17c. X-Ray sorted meld-grouped cards, 2-color vs 4-color mode, Table-Cam hidden during Showdown, AND live turn-by-turn scrub rewind!
    dir.setShowdownState({
      active: true,
      winnerLabel: 'You Knocked (+18)',
      scoreSummary: 'Gin Rummy • Hand 1',
      canDealNextHand: true,
      showMatchActions: true,
      xrayOpen: true,
      fourColorSuits: false,
      turningPoint: {
        turnNumber: 4,
        beforeWinPct: 45,
        afterWinPct: 88,
        actorName: 'You',
        summary: 'Completed 3-card run',
      },
      bluffConfessions: [],
      revealedHands: [
        {
          seatName: 'You',
          cards: ['J♦', '6♣', '4♦', '7♠', '8♠', '9♠'],
          meldGroups: [['7♠', '8♠', '9♠']],
          deadwood: ['J♦', '4♦', '6♣'],
          deadwoodPts: 20,
        },
      ],
      replaySteps: [
        {
          turnNumber: 1,
          label: 'Opening draw',
          winPct: 50,
          revealedHands: [{ seatName: 'You', cards: ['2♣', 'A♠'] }],
        },
        {
          turnNumber: 4,
          label: 'Final knock',
          winPct: 88,
          isTurningPoint: true,
          revealedHands: [
            {
              seatName: 'You',
              cards: ['J♦', '6♣', '4♦', '7♠', '8♠', '9♠'],
              meldGroups: [['7♠', '8♠', '9♠']],
              deadwood: ['J♦', '4♦', '6♣'],
              deadwoodPts: 20,
            },
          ],
        },
      ],
      selectedReplayIndex: 1,
    });
    chrome.render(dir.getRenderState(4000));
    const camBtn = host.querySelector<HTMLButtonElement>('[data-testid="bc-table-cam-btn"]')!;
    expect(camBtn.hidden).toBe(true);
    const handsEl = host.querySelector<HTMLElement>('[data-testid="bc-xray-hands"]')!;
    expect(handsEl.dataset.fourColor).toBe('false');
    expect(handsEl.querySelector('[data-meld-group="1"]')).not.toBeNull();
    expect(handsEl.querySelector('[data-deadwood-group="1"]')).not.toBeNull();
    expect(handsEl.textContent).toContain('7♠');
    expect(handsEl.textContent).toContain('20 DW');
    expect(host.querySelector('[data-testid="bc-rematch-btn"]')?.textContent).toBe('New Match');

    // Scrub to Turn 1 in-place -> revealed hands rewind visibly to Turn 1 cards!
    dir.scrubShowdownReplay(0);
    chrome.render(dir.getRenderState(4050));
    expect(handsEl.dataset.stepTurn).toBe('1');
    expect(handsEl.textContent).toContain('A♠');
    expect(handsEl.textContent).toContain('2♣');
    expect(handsEl.textContent).not.toContain('9♠');
    chrome.dispose();

    // 17d. Hearts human live penalty badge + West/East edge cue counts + venue-agnostic View button + no dead Undo in Hearts!
    const ctrl = new MultiGameController(
      {
        gameId: 'hearts',
        variantId: 'classic',
        playerCount: 4,
        opponents: ['mochi', 'vesper', 'peacock'],
        difficulty: 'club',
        targetMode: 'standard',
        worldId: 'park_bench',
        deckId: 'hoyle_heritage',
        jumboIndex: false,
        autoPond: false,
        seed: 22,
      },
      'You',
    );
    const hVis = ctrl.getVisualState();
    (hVis as typeof hVis & { humanHandPenaltyPts?: number }).humanHandPenaltyPts = 13;
    hVis.phase = 'playing';
    hVis.isHumanTurn = true;
    hVis.canUndo = true;
    if (hVis.humanHud) hVis.humanHud.summaryLabel = 'You • 0 pts • 1 trick';
    const hHost = document.createElement('div');
    document.body.appendChild(hHost);
    renderParlorTableChrome(
      hHost,
      {
        visual: hVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      {
        onReturnLobby: vi.fn(),
        onOpenFolio: vi.fn(),
        onCycleSort: vi.fn(),
        onToggleHintPopover: vi.fn(),
        onUndo: vi.fn(),
        onToggleLogPopover: vi.fn(),
        onClosePopover: vi.fn(),
        onClaimTram: vi.fn(),
        onHandCard: vi.fn(),
        onPond: vi.fn(),
        onPrimaryCoin: vi.fn(),
        onRivalSeat: vi.fn(),
        onRivalBlindSlot: vi.fn(),
        onWildSuit: vi.fn(),
        onCenterCard: vi.fn(),
        onTableStack: vi.fn(),
        onPassEnvelope: vi.fn(),
      },
    );
    expect(hHost.querySelector('[data-testid="human-ledger-pill"]')?.textContent).toContain('(+13)');
    expect(hHost.querySelector('[data-testid="human-hearts-penalty"]')).not.toBeNull();
    expect(hHost.querySelector('[data-testid="seat-cue-west"]')?.textContent).toMatch(/· \d+c/);
    expect(hHost.querySelector('[data-testid="seat-cue-east"]')?.textContent).toMatch(/· \d+c/);
    // Camera button must NEVER say "Parlor" outdoors at Sunlit Park Bench!
    expect(hHost.querySelector('[data-testid="camera-view-btn"]')?.textContent).not.toContain('Parlor');
    // Hidden-info Hearts must NOT display a dead Undo button or visible disabled Play Card button!
    expect(hHost.querySelector('[data-testid="console-undo"]')).toBeNull();
    const idleCta = hHost.querySelector('[data-testid="console-primary-cta"]');
    expect(idleCta === null || idleCta.hasAttribute('hidden')).toBe(true);

    // 17e. Catalog has ZERO "Modular " dev jargon + Daily pills have ZERO stray ": ·" + Decks tab has 11 decks & 4-Color Pro toggle!
    const modalHost = document.createElement('div');
    document.body.appendChild(modalHost);
    const save = createDefaultSaveState();
    const audio = createAudioEngine(save.audio);
    const baseCfg: ClubTableConfig = {
      gameId: 'old_maid',
      variantId: 'classic',
      playerCount: 3,
      opponents: ['barnaby', 'vesper', 'pip'],
      difficulty: 'club',
      targetMode: 'standard',
      worldId: 'park_bench',
      deckId: 'hoyle_heritage',
      jumboIndex: false,
      autoPond: false,
    };
    const folioCtx = {
      getConfig: () => baseCfg,
      getSave: () => save,
      audioEngine: audio,
      inActiveMatch: false,
      onUpdateConfig: vi.fn(),
      onUpdateProfile: vi.fn(),
      onUpdateGameplayOptions: vi.fn(),
      onUpdateAudio: vi.fn(),
      onCustomCardBackChanged: vi.fn(),
      onDealGame: vi.fn(),
      onReturnLobby: vi.fn(),
      onClose: vi.fn(),
    };
    renderParlorFolioModal(modalHost, 'worlds_decks', folioCtx);
    expect(modalHost.textContent).not.toContain('Modular ');

    renderParlorFolioModal(modalHost, 'decks', folioCtx);
    expect(modalHost.querySelectorAll('[data-pick-deck]').length).toBeGreaterThanOrEqual(11);
    expect(modalHost.querySelector('[data-testid="decks-suit-4color"]')).not.toBeNull();
    modalHost.querySelector<HTMLButtonElement>('[data-testid="decks-suit-4color"]')?.click();
    expect(folioCtx.onUpdateGameplayOptions).toHaveBeenCalledWith({ fourColorSuitMode: true });

    renderParlorFolioModal(modalHost, 'rules_daily', folioCtx);
    expect(modalHost.textContent).not.toContain(': ·');

    // Audio tab Music Pause & Quick Mute controls work cleanly!
    renderParlorFolioModal(modalHost, 'audio', folioCtx);
    const muteBtn = modalHost.querySelector<HTMLButtonElement>('[data-testid="audio-quick-mute"]');
    const musicBtn = modalHost.querySelector<HTMLButtonElement>('[data-testid="audio-music-toggle"]');
    expect(muteBtn).not.toBeNull();
    expect(musicBtn).not.toBeNull();
    muteBtn?.click();
    expect(audio.isMasterMuted()).toBe(true);
    musicBtn?.click();
    expect(audio.isMusicPaused()).toBe(true);
    audio.dispose();
  });

  it('18. Cycle 2 Live Pixel-Audit Hardening: Grammar ("You take Trick #2"), Portrait North Crown Ceiling & Show-Bug Gap, Overhead Top-Rim Tuck, and Desktop Bug/Edge-Cue Clearance', () => {
    const noopHandlers = {
      onReturnLobby: vi.fn(),
      onOpenFolio: vi.fn(),
      onCycleSort: vi.fn(),
      onTogglePairsPopover: vi.fn(),
      onToggleHintPopover: vi.fn(),
      onUndo: vi.fn(),
      onToggleLogPopover: vi.fn(),
      onClosePopover: vi.fn(),
      onClaimTram: vi.fn(),
      onHandCard: vi.fn(),
      onPond: vi.fn(),
      onPrimaryCoin: vi.fn(),
      onRivalSeat: vi.fn(),
      onRivalBlindSlot: vi.fn(),
      onWildSuit: vi.fn(),
      onCenterCard: vi.fn(),
      onTableStack: vi.fn(),
      onPassEnvelope: vi.fn(),
    };

    const ctrl = new MultiGameController(
      {
        gameId: 'hearts',
        variantId: 'classic',
        playerCount: 4,
        opponents: ['mochi', 'bramwell', 'peacock'],
        difficulty: 'club',
        targetMode: 'standard',
        worldId: 'park_bench',
        deckId: 'hoyle_heritage',
        jumboIndex: false,
        autoPond: false,
        seed: 77,
      },
      'You',
    );

    // 18a. Grammar fix: "You take Trick #2" (NEVER "You takes Trick #2") vs "Beau takes Trick #3"
    const hVis = ctrl.getVisualState();
    hVis.phase = 'playing';
    hVis.completedTrickHold = {
      trickNumber: 2,
      winnerId: 'human',
      winnerName: 'You',
      winnerCompass: 'south',
      winningCard: { id: 'clubs-14', suit: 'clubs', rank: 14 },
      pointsInTrick: 0,
      plays: [],
    };
    const host = document.createElement('div');
    document.body.appendChild(host);
    renderParlorTableChrome(
      host,
      {
        visual: hVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      noopHandlers,
    );
    const whisperYou = host.querySelector('[data-testid="turn-whisper-pill"]')?.textContent?.trim() ?? '';
    expect(whisperYou).toContain('You take Trick #2');
    expect(whisperYou).not.toContain('You takes');

    hVis.completedTrickHold = {
      trickNumber: 3,
      winnerId: 'cpu-east',
      winnerName: 'Beau',
      winnerCompass: 'east',
      winningCard: { id: 'spades-12', suit: 'spades', rank: 12 },
      pointsInTrick: 13,
      plays: [],
    };
    renderParlorTableChrome(
      host,
      {
        visual: hVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      noopHandlers,
    );
    expect(host.querySelector('[data-testid="turn-whisper-pill"]')?.textContent?.trim()).toContain(
      'Beau takes Trick #3',
    );

    // 18b. Portrait North medallion stays strictly in upper crown band (<= 116px) with >= 6px gap below top Show Bug (NEVER drops onto Hank's chin!)
    const bcHost = document.createElement('div');
    document.body.appendChild(bcHost);
    const dir = createBroadcastDirector();
    const chrome = new BroadcastChrome();
    chrome.mount(bcHost);
    dir.setOrientation('portrait', { width: 390, height: 844 });
    dir.setGameBug({
      gameId: 'crazy_eights',
      primaryText: 'ACTIVE SUIT: ♠ SPADES',
      hasTacticalChip: true,
    });
    chrome.render(dir.getRenderState(500));

    Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 844, configurable: true });

    const bugEl = bcHost.querySelector<HTMLElement>('[data-testid="bc-game-bug"]')!;
    vi.spyOn(bugEl, 'getBoundingClientRect').mockReturnValue({
      left: 105,
      top: 54,
      right: 285,
      bottom: 76,
      width: 180,
      height: 22,
      x: 105,
      y: 54,
      toJSON: () => ({}),
    });
    const northBtn = host.querySelector<HTMLElement>('[data-testid="seat-medallion-north"]')!;
    const northPlate = northBtn.querySelector<HTMLElement>('.seat-medallion__plate')!;
    vi.spyOn(northBtn, 'getBoundingClientRect').mockReturnValue({
      left: 120,
      top: 84,
      right: 270,
      bottom: 128,
      width: 150,
      height: 44,
      x: 120,
      y: 84,
      toJSON: () => ({}),
    });
    vi.spyOn(northPlate, 'getBoundingClientRect').mockReturnValue({
      left: 120,
      top: 84,
      right: 270,
      bottom: 110,
      width: 150,
      height: 26,
      x: 120,
      y: 84,
      toJSON: () => ({}),
    });
    const northRivalId = hVis.rivals.find((r) => (r.seatCompass ?? r.compass) === 'north')!.playerId;
    syncLiveCameraProjectionChrome(host, {
      visual: hVis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right',
      fourColorSuits: false,
      useBroadcastHud: true,
      seatProjections: [
        {
          playerId: northRivalId,
          compass: 'north',
          anchorX: 195,
          anchorY: 160,
          // Tall mule ears extending all the way up to y=48 down to chin y=220
          headBounds: { minX: 105, maxX: 285, minY: 48, maxY: 220 },
          isOffscreenLeft: false,
          isOffscreenRight: false,
        },
      ],
    });
    const northAnchor = host.querySelector<HTMLElement>('.seat-medallion-anchor[data-seat-compass="north"]')!;
    const northTopPx = parseInt(northAnchor.style.top, 10);
    expect(northTopPx).toBeGreaterThanOrEqual(82); // >= 6px below Show Bug bottom (76px)!
    expect(northTopPx).toBeLessThanOrEqual(116); // Strictly inside upper crown band, NEVER on Hank's chin (220px)!

    // 18c. Direct `View: Overhead` (cameraMode === 'topdown') hides prompt via `is-table-cam-active` AND tucks Portrait North medallion at top rim <= 76px!
    syncLiveCameraProjectionChrome(host, {
      visual: hVis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right',
      fourColorSuits: false,
      useBroadcastHud: true,
      cameraMode: 'topdown',
      cameraFocusState: {
        activeFocusSeat: 'north',
        manualFocusSeat: null,
        effectiveYawRad: 0,
        orbitYawRad: 0,
        cameraMode: 'topdown',
      },
      seatProjections: [
        {
          playerId: northRivalId,
          compass: 'north',
          anchorX: 195,
          anchorY: 185,
          headBounds: { minX: 120, maxX: 270, minY: 150, maxY: 240 },
          isOffscreenLeft: false,
          isOffscreenRight: false,
        },
      ],
    });
    expect(host.querySelector('.parlor-table-chrome')?.classList.contains('is-table-cam-active')).toBe(true);
    expect(document.body.classList.contains('is-table-cam-active')).toBe(true);
    expect(parseInt(northAnchor.style.top, 10)).toBeLessThanOrEqual(76);

    // 18d. Desktop 1280x800: Show Bug relocates off A♥ hand cards & East edge cue clears [◎] Table-Cam button!
    Object.defineProperty(window, 'innerWidth', { value: 1280, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true });
    const camBtnEl = bcHost.querySelector<HTMLElement>('[data-testid="bc-table-cam-btn"]')!;
    vi.spyOn(camBtnEl, 'getBoundingClientRect').mockReturnValue({
      left: 1200,
      top: 74,
      right: 1252,
      bottom: 126,
      width: 52,
      height: 52,
      x: 1200,
      y: 74,
      toJSON: () => ({}),
    });
    vi.spyOn(bugEl, 'getBoundingClientRect').mockReturnValue({
      left: 1120,
      top: 710,
      right: 1262,
      bottom: 732,
      width: 142,
      height: 22,
      x: 1120,
      y: 710,
      toJSON: () => ({}),
    });
    const eastRivalId = hVis.rivals.find((r) => (r.seatCompass ?? r.compass) === 'east')!.playerId;
    syncLiveCameraProjectionChrome(host, {
      visual: hVis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right',
      fourColorSuits: false,
      useBroadcastHud: true,
      cameraMode: 'eye_level',
      seatProjections: [
        {
          playerId: eastRivalId,
          compass: 'east',
          anchorX: 1320,
          anchorY: 320,
          headBounds: { minX: 1290, maxX: 1380, minY: 220, maxY: 360 },
          isOffscreenLeft: false,
          isOffscreenRight: true,
        },
      ],
      handCardBounds: [
        {
          cardId: 'hearts-14',
          clickKey: 'hearts-14',
          index: 12,
          row: 0,
          minX: 1090,
          maxX: 1255,
          minY: 560,
          maxY: 755,
          centerX: 1172,
          centerY: 657,
        },
      ],
    });
    // Desktop Show Bug moved cleanly off A♥ into bottom-right floor corridor (bottom: 16px)
    expect(bugEl.style.bottom).toBe('16px');
    // Desktop East edge cue pushed cleanly below [◎] Table-Cam (bottom=126px -> top >= 134px!)
    const eastCue = host.querySelector<HTMLElement>('[data-testid="seat-cue-east"]')!;
    expect(parseInt(eastCue.style.top, 10)).toBeGreaterThanOrEqual(134);

    // 18e. Compact Landscape 844x390 4P Hearts: mid-screen Table-Cam (y=171..229), quick-react (y=56..100) & Show Bug (y=56..78)
    // MUST NEVER poison topBarObstacles or push North/West/East medallions onto the hand/eyes! ALL 3 lock in Row 1 sky (top + 26 <= 56)!
    Object.defineProperty(window, 'innerWidth', { value: 844, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 390, configurable: true });
    vi.spyOn(camBtnEl, 'getBoundingClientRect').mockReturnValue({
      left: 788,
      top: 171,
      right: 836,
      bottom: 229,
      width: 48,
      height: 58,
      x: 788,
      y: 171,
      toJSON: () => ({}),
    });
    vi.spyOn(bugEl, 'getBoundingClientRect').mockReturnValue({
      left: 702,
      top: 56,
      right: 836,
      bottom: 78,
      width: 134,
      height: 22,
      x: 702,
      y: 56,
      toJSON: () => ({}),
    });
    const westBtn = host.querySelector<HTMLElement>('[data-testid="seat-medallion-west"]')!;
    const westPlate = westBtn.querySelector<HTMLElement>('.seat-medallion__plate')!;
    const eastBtn = host.querySelector<HTMLElement>('[data-testid="seat-medallion-east"]')!;
    const eastPlate = eastBtn.querySelector<HTMLElement>('.seat-medallion__plate')!;
    const mockRect = (l: number, t: number, w: number, h: number) => ({
      left: l,
      top: t,
      right: l + w,
      bottom: t + h,
      width: w,
      height: h,
      x: l,
      y: t,
      toJSON: () => ({}),
    });
    const homeEl = host.querySelector<HTMLElement>('[data-testid="pin-home"]')!;
    const youLedgerEl = host.querySelector<HTMLElement>('[data-testid="human-ledger-pill"]')!;
    const camViewEl = host.querySelector<HTMLElement>('[data-testid="camera-view-btn"]')!;
    const folioEl = host.querySelector<HTMLElement>('[data-testid="pin-folio"]')!;
    const qrEl = host.querySelector<HTMLElement>('[data-testid="quick-react-toggle"]');
    vi.spyOn(homeEl, 'getBoundingClientRect').mockReturnValue(mockRect(8, 6, 40, 40));
    vi.spyOn(youLedgerEl, 'getBoundingClientRect').mockReturnValue(mockRect(54, 12, 152, 28));
    vi.spyOn(camViewEl, 'getBoundingClientRect').mockReturnValue(mockRect(718, 6, 70, 40));
    vi.spyOn(folioEl, 'getBoundingClientRect').mockReturnValue(mockRect(794, 6, 42, 40));
    if (qrEl) vi.spyOn(qrEl, 'getBoundingClientRect').mockReturnValue(mockRect(8, 56, 44, 44));
    vi.spyOn(westBtn, 'getBoundingClientRect').mockReturnValue(mockRect(0, 0, 145, 44));
    vi.spyOn(westPlate, 'getBoundingClientRect').mockReturnValue(mockRect(0, 0, 145, 26));
    vi.spyOn(northBtn, 'getBoundingClientRect').mockReturnValue(mockRect(0, 0, 152, 44));
    vi.spyOn(northPlate, 'getBoundingClientRect').mockReturnValue(mockRect(0, 0, 152, 26));
    vi.spyOn(eastBtn, 'getBoundingClientRect').mockReturnValue(mockRect(0, 0, 145, 44));
    vi.spyOn(eastPlate, 'getBoundingClientRect').mockReturnValue(mockRect(0, 0, 145, 26));
    const westRivalId = hVis.rivals.find((r) => (r.seatCompass ?? r.compass) === 'west')!.playerId;
    syncLiveCameraProjectionChrome(host, {
      visual: hVis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right',
      fourColorSuits: false,
      useBroadcastHud: true,
      cameraMode: 'eye_level',
      seatProjections: [
        {
          playerId: westRivalId,
          compass: 'west',
          anchorX: 250,
          anchorY: 110,
          headBounds: { minX: 195, maxX: 305, minY: 42, maxY: 165 },
          isOffscreenLeft: false,
          isOffscreenRight: false,
        },
        {
          playerId: northRivalId,
          compass: 'north',
          anchorX: 422,
          anchorY: 105,
          headBounds: { minX: 350, maxX: 495, minY: 36, maxY: 170 },
          isOffscreenLeft: false,
          isOffscreenRight: false,
        },
        {
          playerId: eastRivalId,
          compass: 'east',
          anchorX: 600,
          anchorY: 112,
          headBounds: { minX: 545, maxX: 660, minY: 44, maxY: 168 },
          isOffscreenLeft: false,
          isOffscreenRight: false,
        },
      ],
    });
    const westAnchor = host.querySelector<HTMLElement>('.seat-medallion-anchor[data-seat-compass="west"]')!;
    const eastAnchor = host.querySelector<HTMLElement>('.seat-medallion-anchor[data-seat-compass="east"]')!;
    const placedMeds = [
      { name: 'west', left: parseInt(westAnchor.style.left, 10), top: parseInt(westAnchor.style.top, 10), w: 145, h: 26 },
      { name: 'north', left: parseInt(northAnchor.style.left, 10), top: parseInt(northAnchor.style.top, 10), w: 152, h: 26 },
      { name: 'east', left: parseInt(eastAnchor.style.left, 10), top: parseInt(eastAnchor.style.top, 10), w: 145, h: 26 },
    ];
    for (const m of placedMeds) {
      expect(m.top + m.h, `${m.name} visual bottom must stay <= 56px in Landscape Row-1 sky`).toBeLessThanOrEqual(56);
    }
    // Strict West < North < East left-to-right compass ordering (Hector NEVER steals Hank's left lane!)
    expect(placedMeds[0].left).toBeLessThan(placedMeds[1].left);
    expect(placedMeds[1].left).toBeLessThan(placedMeds[2].left);
    // Pairwise 0px overlap across all 3 Landscape medallions!
    for (let i = 0; i < placedMeds.length; i += 1) {
      for (let j = i + 1; j < placedMeds.length; j += 1) {
        const a = placedMeds[i];
        const b = placedMeds[j];
        const ox = Math.max(0, Math.min(a.left + a.w, b.left + b.w) - Math.max(a.left, b.left));
        const oy = Math.max(0, Math.min(a.top + a.h, b.top + b.h) - Math.max(a.top, b.top));
        expect(ox * oy, `${a.name} vs ${b.name} overlap`).toBe(0);
      }
    }

    // 18f. Portrait Table-Cam hides half-clipped East side medallion (anchorX=376) so it never floats on North's sleeve!
    Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 844, configurable: true });
    syncLiveCameraProjectionChrome(host, {
      visual: hVis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right',
      fourColorSuits: false,
      useBroadcastHud: true,
      cameraMode: 'topdown',
      tableCamActive: true,
      seatProjections: [
        {
          playerId: northRivalId,
          compass: 'north',
          anchorX: 195,
          anchorY: 185,
          headBounds: { minX: 120, maxX: 270, minY: 150, maxY: 240 },
          isOffscreenLeft: false,
          isOffscreenRight: false,
        },
        {
          playerId: eastRivalId,
          compass: 'east',
          anchorX: 376,
          anchorY: 360,
          headBounds: { minX: 335, maxX: 418, minY: 280, maxY: 410 },
          isOffscreenLeft: false,
          isOffscreenRight: false,
        },
      ],
    });
    expect(eastAnchor.classList.contains('is-offscreen')).toBe(true);

    chrome.dispose();
  });

  // -------------------------------------------------------------------------
  // 19. Cycle 2 Final Polish Regressions: Portrait macro_felt Whisper Anchoring,
  //     Showdown Chyron Suppression & Desktop Collector Card Suit Framing
  // -------------------------------------------------------------------------
  it('19. Cycle 2 Final Polish: Portrait macro_felt whisper hugs minHandY clear of Q♠, Showdown suppresses Chyron off 3D melds & collector cards render dual corner suits', () => {
    // 19a. Portrait macro_felt whisper ALWAYS hugs minHandY (vh - minHandY + 10) instead of floating mid-table over Q♠!
    Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 844, configurable: true });
    const host = document.createElement('div');
    document.body.appendChild(host);
    const noopHandlers = {
      onReturnLobby: vi.fn(),
      onOpenFolio: vi.fn(),
      onCycleSort: vi.fn(),
      onTogglePairsPopover: vi.fn(),
      onToggleHintPopover: vi.fn(),
      onUndo: vi.fn(),
      onToggleLogPopover: vi.fn(),
      onClosePopover: vi.fn(),
      onClaimTram: vi.fn(),
      onHandCard: vi.fn(),
      onCommitHandCard: vi.fn(),
      onPond: vi.fn(),
      onPrimaryCoin: vi.fn(),
      onRivalSeat: vi.fn(),
      onRivalBlindSlot: vi.fn(),
      onWildSuit: vi.fn(),
      onCenterCard: vi.fn(),
      onTableStack: vi.fn(),
      onPassEnvelope: vi.fn(),
      onHoldAndPass: vi.fn(),
      onLayOldMaidPairs: vi.fn(),
      onMixOldMaidHand: vi.fn(),
      onToggleGoFishHook: vi.fn(),
      onCycleCameraMode: vi.fn(),
      onResetCameraOrbit: vi.fn(),
      onFocusSeatCue: vi.fn(),
    };
    const heartsCtrl = new MultiGameController(
      {
        gameId: 'hearts',
        variantId: 'classic',
        playerCount: 4,
        opponents: ['mule', 'elephant', 'peacock'],
        difficulty: 'club',
        targetMode: 'standard',
        worldId: 'aquarium_slate',
        deckId: 'vegas_jumbo_1974',
        jumboIndex: false,
        autoPond: false,
      },
      'You',
    );
    const hVis = heartsCtrl.getVisualState();
    hVis.completedTrickHold = {
      trickNumber: 2,
      winnerId: 'human',
      winnerName: 'You',
      winnerCompass: 'south',
      winningCard: { id: 'spades-12', suit: 'spades', rank: 12 },
      pointsInTrick: 13,
      plays: [],
    };
    renderParlorTableChrome(
      host,
      {
        visual: hVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      noopHandlers,
    );
    const aboveStack = host.querySelector<HTMLElement>('.table-above-hand-stack')!;
    // Simulate high initial CSS rect at y=460..494 (middle of table over Q♠!) while hand starts down at minHandY=590
    vi.spyOn(aboveStack, 'getBoundingClientRect').mockReturnValue({
      left: 10,
      top: 460,
      right: 306,
      bottom: 494,
      width: 296,
      height: 34,
      x: 10,
      y: 460,
      toJSON: () => ({}),
    });
    syncLiveCameraProjectionChrome(host, {
      visual: hVis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right',
      fourColorSuits: false,
      useBroadcastHud: true,
      handCardBounds: [
        {
          cardId: 'spades-14',
          clickKey: 'spades-14',
          index: 0,
          row: 0,
          minX: 20,
          maxX: 110,
          minY: 590,
          maxY: 710,
          centerX: 65,
          centerY: 650,
        },
      ],
    });
    // Bottom MUST pull cleanly down to vh - minHandY + 12 = 844 - 590 + 12 = 266px (top ~ 544px, clear of Q♠ at 450..520px!)
    expect(aboveStack.style.bottom).toBe('266px');

    // Old Maid 1-tier hand with laid human pairs reserves 54px clearance above minHandY so bottom pair piles remain unobstructed!
    const omCtrl = new MultiGameController(
      {
        gameId: 'old_maid',
        variantId: 'tell_hunter',
        playerCount: 2,
        opponents: ['monkey'],
        difficulty: 'club',
        targetMode: 'standard',
        worldId: 'kitchen_morning',
        deckId: 'vegas_jumbo_1974',
        jumboIndex: false,
        autoPond: false,
      },
      'You',
    );
    const omVis = omCtrl.getVisualState();
    omVis.humanHand = omVis.humanHand.slice(0, 2);
    omVis.tableTracker = {
      buttonLabel: 'Pairs (2)',
      modalTitle: 'Laid Pairs',
      seatGroups: [{ playerId: 'human', seatName: 'You', isHuman: true, sets: [{ label: 'Pair of 9s', cards: [] }] }],
    };
    syncLiveCameraProjectionChrome(host, {
      visual: omVis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right',
      fourColorSuits: false,
      useBroadcastHud: true,
      handCardBounds: [
        {
          cardId: 'clubs-13',
          clickKey: 'clubs-13',
          index: 0,
          row: 0,
          minX: 90,
          maxX: 190,
          minY: 605,
          maxY: 750,
          centerX: 140,
          centerY: 677,
        },
      ],
    });
    expect(aboveStack.style.bottom).toBe('275px'); // 844 - 605 + 36 = 275px

    // 19b. Active Showdown suppresses Climax Chyron in BOTH pure markup & live BroadcastChrome DOM so 3D top melds stay 100% clear!
    const bcHost = document.createElement('div');
    document.body.appendChild(bcHost);
    const dir = createBroadcastDirector();
    const chrome = new BroadcastChrome();
    chrome.mount(bcHost);
    dir.setOrientation('portrait', { width: 390, height: 844 });
    dir.showChyron(
      {
        badge: 'KNOCK!',
        detail: '+15 pts awarded',
        tone: 'gold',
        priority: 'P0',
        durationMs: 2200,
      },
      100,
    );
    dir.setShowdownState({
      active: true,
      winnerLabel: 'You Win the Hand',
      scoreSummary: '+15 pts',
      canDealNextHand: true,
      xrayOpen: true,
      turningPoint: null,
      bluffConfessions: [],
      replaySteps: [],
      selectedReplayIndex: 0,
    });
    const sdState = dir.getRenderState(200);
    expect(renderBroadcastChromeMarkup(sdState)).not.toContain('bc-climax-chyron');
    chrome.render(sdState);
    expect(bcHost.querySelector('[data-testid="bc-climax-chyron"]')).toBeNull();
    chrome.dispose();

    // 19c. Collector Game Cards include top + bottom inverted suit indices for rich Desktop collector framing
    const hubHost = document.createElement('div');
    document.body.appendChild(hubHost);
    renderStartScreenHub(
      hubHost,
      {
        worldId: 'park_bench',
        deckId: 'vegas_jumbo_1974',
        leadPartnerId: 'barnaby',
        dailyStreak: 2,
      },
      {
        onSelectGame: vi.fn(),
        onQuickDeal: vi.fn(),
        onOpenFolio: vi.fn(),
      },
    );
    expect(hubHost.querySelectorAll('.collector-game-card__suit--bottom').length).toBe(6);
  });

  it('20. Adversarial Review Regressions — Left-Handed Desktop Whisper Corridor, Portrait macro_felt Empty-Hand Apron Park, Landscape 14-Char Row-1 Medallions & Ledger Modal Z-Index Sync', () => {
    const prevW = window.innerWidth;
    const prevH = window.innerHeight;
    const setViewport = (w: number, h: number) => {
      Object.defineProperty(window, 'innerWidth', { value: w, configurable: true });
      Object.defineProperty(window, 'innerHeight', { value: h, configurable: true });
    };
    const mkRect = (left: number, top: number, right: number, bottom: number): DOMRect =>
      ({
        left,
        top,
        right,
        bottom,
        width: right - left,
        height: bottom - top,
        x: left,
        y: top,
        toJSON: () => ({}),
      }) as DOMRect;

    try {
      const heartsCtrl = new MultiGameController(
        {
          gameId: 'hearts',
          variantId: 'classic',
          playerCount: 4,
          opponents: ['mochi', 'rocco', 'clover'],
          difficulty: 'club',
          targetMode: 'standard',
          worldId: 'park_bench',
          deckId: 'vegas_jumbo_1974',
          jumboIndex: true,
          autoPond: false,
          seed: 42,
        },
        'MaximilianClub',
      );
      const vis = heartsCtrl.getVisualState();
      const host = document.createElement('div');
      document.body.appendChild(host);

      // 20a. Left-Handed Desktop 1280x800 Pass-3: CTA on left (24..176), tools on right (933..1256) -> whisper corridor stays strictly between [188..921]!
      setViewport(1280, 800);
      renderParlorTableChrome(
        host,
        {
          visual: vis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'left',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        {
          onReturnLobby: vi.fn(),
          onOpenFolio: vi.fn(),
          onCycleSort: vi.fn(),
          onToggleHintPopover: vi.fn(),
          onUndo: vi.fn(),
          onToggleLogPopover: vi.fn(),
          onClosePopover: vi.fn(),
          onClaimTram: vi.fn(),
          onHandCard: vi.fn(),
          onPond: vi.fn(),
          onPrimaryCoin: vi.fn(),
          onRivalSeat: vi.fn(),
          onRivalBlindSlot: vi.fn(),
          onWildSuit: vi.fn(),
          onCenterCard: vi.fn(),
          onTableStack: vi.fn(),
          onPassEnvelope: vi.fn(),
        },
      );
      const toolsEl = host.querySelector<HTMLElement>('.parlor-thumb-console__tools')!;
      const ctaEl = host.querySelector<HTMLElement>('[data-testid="console-primary-cta"]')!;
      toolsEl.getBoundingClientRect = () => mkRect(933, 746, 1256, 790);
      ctaEl.getBoundingClientRect = () => mkRect(24, 744, 176, 792);
      syncLiveCameraProjectionChrome(host, {
        visual: vis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'left',
        fourColorSuits: false,
        useBroadcastHud: true,
      });
      const aboveStack = host.querySelector<HTMLElement>('.table-above-hand-stack')!;
      expect(parseInt(aboveStack.style.left, 10)).toBeGreaterThanOrEqual(188);
      expect(parseInt(aboveStack.style.right, 10)).toBeGreaterThanOrEqual(359);
      expect(aboveStack.style.alignItems).toBe('center');

      // 20b. Portrait 390x844 macro_felt with hidden foreground hand (empty handCardBounds) -> parks cleanly at bottom: 84px!
      setViewport(390, 844);
      syncLiveCameraProjectionChrome(host, {
        visual: vis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        handCardBounds: [],
      });
      expect(aboveStack.style.bottom).toBe('84px');
      expect(aboveStack.style.alignItems).toBe('center');

      // 20c. Landscape 844x390 14-char Player Name (human-ledger-pill 56..288) -> West medallion clears You & Home with 0px overlap!
      setViewport(844, 390);
      const homeEl = host.querySelector<HTMLElement>('[data-testid="pin-home"]')!;
      const youEl = host.querySelector<HTMLElement>('[data-testid="human-ledger-pill"]')!;
      const camEl = host.querySelector<HTMLElement>('[data-testid="camera-view-btn"]')!;
      const folioEl = host.querySelector<HTMLElement>('[data-testid="pin-folio"]')!;
      homeEl.getBoundingClientRect = () => mkRect(8, 8, 52, 52);
      youEl.getBoundingClientRect = () => mkRect(56, 6, 288, 34);
      camEl.getBoundingClientRect = () => mkRect(723, 6, 788, 50);
      folioEl.getBoundingClientRect = () => mkRect(794, 6, 836, 50);
      host.querySelectorAll<HTMLElement>('.seat-medallion').forEach((m) => {
        m.getBoundingClientRect = () => mkRect(0, 0, 134, 44);
        const plate = m.querySelector<HTMLElement>('.seat-medallion__plate');
        if (plate) plate.getBoundingClientRect = () => mkRect(0, 0, 134, 24);
      });
      syncLiveCameraProjectionChrome(host, {
        visual: vis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        seatProjections: [
          {
            playerId: vis.rivals[0].playerId,
            compass: 'west',
            anchorX: 185,
            anchorY: 110,
            headBounds: { minX: 140, minY: 64, maxX: 235, maxY: 168 },
            isOffscreenLeft: false,
            isOffscreenRight: false,
          },
          {
            playerId: vis.rivals[1].playerId,
            compass: 'north',
            anchorX: 422,
            anchorY: 100,
            headBounds: { minX: 375, minY: 54, maxX: 470, maxY: 158 },
            isOffscreenLeft: false,
            isOffscreenRight: false,
          },
          {
            playerId: vis.rivals[2].playerId,
            compass: 'east',
            anchorX: 655,
            anchorY: 110,
            headBounds: { minX: 610, minY: 64, maxX: 705, maxY: 168 },
            isOffscreenLeft: false,
            isOffscreenRight: false,
          },
        ],
      });
      const westAnchor = host.querySelector<HTMLElement>('.seat-medallion-anchor--west')!;
      const northAnchor = host.querySelector<HTMLElement>('.seat-medallion-anchor--north')!;
      const eastAnchor = host.querySelector<HTMLElement>('.seat-medallion-anchor--east')!;
      const wLeft = parseInt(westAnchor.style.left, 10);
      const nLeft = parseInt(northAnchor.style.left, 10);
      const eLeft = parseInt(eastAnchor.style.left, 10);
      expect(wLeft).toBeGreaterThanOrEqual(294); // strictly right of 14-char human-ledger-pill (288 + 6px gap)!
      expect(nLeft).toBeGreaterThanOrEqual(wLeft + 134);
      expect(eLeft).toBeGreaterThanOrEqual(nLeft + 134);
      expect(eLeft + 134).toBeLessThanOrEqual(717); // strictly left of Table button (723 - 6px)!
      expect(parseInt(westAnchor.style.top, 10) + 24).toBeLessThanOrEqual(56);

      // 20d. Legacy renderPostHandParchmentLedger toggles body.has-modal-open cleanly on open, inspect-table & close!
      const modalHost = document.createElement('div');
      document.body.appendChild(modalHost);
      const handle = renderPostHandParchmentLedger(
        modalHost,
        {
          gameId: 'hearts',
          gameTitle: 'Hearts',
          headline: 'Hand 1 Complete',
          subheadline: 'You lead',
          isMatchOver: false,
          isHandComplete: true,
          standings: [
            {
              playerId: 'human',
              name: 'You',
              score: 0,
              deltaText: '+0',
              detail: 'Clean hand',
              isWinner: true,
            },
          ],
          highlights: [{ label: 'Lead', value: 'You' }],
          recentPlays: [],
        },
        [],
        { onNextHand: vi.fn(), onRematch: vi.fn(), onReturnLobby: vi.fn() },
      );
      expect(document.body.classList.contains('has-modal-open')).toBe(true);
      handle.toggleInspectTable();
      expect(document.body.classList.contains('has-modal-open')).toBe(false);
      handle.toggleInspectTable();
      expect(document.body.classList.contains('has-modal-open')).toBe(true);
      modalHost.querySelector<HTMLButtonElement>('[data-ledger-next]')?.click();
      expect(document.body.classList.contains('has-modal-open')).toBe(false);
    } finally {
      setViewport(prevW, prevH);
      document.body.classList.remove(
        'has-modal-open',
        'has-popover-open',
        'is-table-cam-active',
        'is-hand-hidden-table-cam',
      );
    }
  });

  it('21. Cycle 3 Hall-of-Fame Strike — All 8 Critic Presentation Fixes, Visual Deck Thumbnails, Bespoke Collector Art & House-Rule Toggles', () => {
    const prevW = window.innerWidth;
    const prevH = window.innerHeight;
    const setViewport = (w: number, h: number) => {
      Object.defineProperty(window, 'innerWidth', { value: w, configurable: true });
      Object.defineProperty(window, 'innerHeight', { value: h, configurable: true });
    };
    const mkRect = (left: number, top: number, right: number, bottom: number): DOMRect =>
      ({
        left,
        top,
        right,
        bottom,
        width: right - left,
        height: bottom - top,
        x: left,
        y: top,
        toJSON: () => ({}),
      }) as DOMRect;

    const noopTableCallbacks = {
      onReturnLobby: vi.fn(),
      onOpenFolio: vi.fn(),
      onCycleSort: vi.fn(),
      onToggleHintPopover: vi.fn(),
      onUndo: vi.fn(),
      onToggleLogPopover: vi.fn(),
      onClosePopover: vi.fn(),
      onClaimTram: vi.fn(),
      onHandCard: vi.fn(),
      onPond: vi.fn(),
      onPrimaryCoin: vi.fn(),
      onRivalSeat: vi.fn(),
      onRivalBlindSlot: vi.fn(),
      onWildSuit: vi.fn(),
      onCenterCard: vi.fn(),
      onTableStack: vi.fn(),
      onPassEnvelope: vi.fn(),
    };

    try {
      // [HIGH-1] Classic Face-Down War 390x844: crisp 1-line prompt & strictly centered above-hand stack (zero negative left!)
      setViewport(390, 844);
      const warClassicCtrl = new MultiGameController(
        {
          gameId: 'classic_war',
          variantId: 'classic_war',
          playerCount: 2,
          opponents: ['barnaby'],
          difficulty: 'club',
          targetMode: 'standard',
          worldId: 'park_bench',
          deckId: 'vegas_jumbo_1974',
          jumboIndex: true,
          autoPond: false,
          seed: 7,
        },
        'Player',
      );
      const warClassicVis = warClassicCtrl.getVisualState();
      const warHost = document.createElement('div');
      document.body.appendChild(warHost);
      renderParlorTableChrome(
        warHost,
        {
          visual: warClassicVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        noopTableCallbacks,
      );
      expect(warHost.querySelector('[data-testid="turn-whisper-pill"]')?.textContent?.trim()).toBe(
        'Tap Flip Card or Left Deck',
      );
      syncLiveCameraProjectionChrome(warHost, {
        visual: warClassicVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        handCardBounds: [],
      });
      const warStack = warHost.querySelector<HTMLElement>('.table-above-hand-stack')!;
      expect(warStack.style.left).toBe('50%');
      expect(warStack.style.transform).toBe('translateX(-50%)');
      expect(warStack.style.maxWidth).toBe('calc(100vw - 24px)');

      // [HIGH-3] Tactical 3-Card War 390x844: crisp 1-line prompt clear of lower felt medallions
      const warTacticalCtrl = new MultiGameController(
        {
          gameId: 'classic_war',
          variantId: 'tactical',
          playerCount: 2,
          opponents: ['barnaby'],
          difficulty: 'club',
          targetMode: 'standard',
          worldId: 'park_bench',
          deckId: 'vegas_jumbo_1974',
          jumboIndex: true,
          autoPond: false,
          seed: 7,
        },
        'Player',
      );
      const warTacVis = warTacticalCtrl.getVisualState();
      renderParlorTableChrome(
        warHost,
        {
          visual: warTacVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        noopTableCallbacks,
      );
      expect(warHost.querySelector('[data-testid="turn-whisper-pill"]')?.textContent?.trim()).toBe(
        'Pick a reserve card to duel',
      );

      // [HIGH-2 #2] Gin Rummy mid-hand NEVER renders Undo button (console-undo or sr-undo), even if canUndo=true
      const ginCtrl = new MultiGameController(
        {
          gameId: 'gin_rummy',
          variantId: 'classic',
          playerCount: 2,
          opponents: ['mochi'],
          difficulty: 'club',
          targetMode: 'standard',
          worldId: 'park_bench',
          deckId: 'vegas_jumbo_1974',
          jumboIndex: true,
          autoPond: false,
          seed: 19,
        },
        'Player',
      );
      const ginVis = { ...ginCtrl.getVisualState(), canUndo: true };
      const ginHost = document.createElement('div');
      document.body.appendChild(ginHost);
      renderParlorTableChrome(
        ginHost,
        {
          visual: ginVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        noopTableCallbacks,
      );
      expect(ginHost.querySelector('[data-testid="console-undo"]')).toBeNull();
      expect(ginHost.querySelector('[data-testid="sr-undo"]')).toBeNull();

      // [POLISH-5] Table-Cam hides Sort cleanly on Portrait 390x844, while playable View: Top (`cameraMode: 'topdown'`) keeps Sort visible!
      expect(ginHost.querySelector('[data-testid="console-sort"]')).not.toBeNull();
      renderParlorTableChrome(
        ginHost,
        {
          visual: ginVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
          cameraMode: 'topdown',
          tableCamActive: false,
        },
        noopTableCallbacks,
      );
      expect(ginHost.querySelector('[data-testid="console-sort"]')).not.toBeNull();
      expect(document.body.classList.contains('is-hand-hidden-table-cam')).toBe(false);
      renderParlorTableChrome(
        ginHost,
        {
          visual: ginVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
          tableCamActive: true,
          activeCameraPreset: 'macro_felt',
        },
        noopTableCallbacks,
      );
      expect(ginHost.querySelector('[data-testid="console-sort"]')).toBeNull();
      expect(document.body.classList.contains('is-hand-hidden-table-cam')).toBe(true);

      // Classic War Tie prompts compact cleanly onto 1 line too
      const warTieVis = {
        ...warTacVis,
        diegeticPrompt: 'WAR! Tap Flip War! or your face-down card',
      };
      renderParlorTableChrome(
        warHost,
        {
          visual: warTieVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        noopTableCallbacks,
      );
      expect(warHost.querySelector('[data-testid="turn-whisper-pill"]')?.textContent?.trim()).toBe(
        'WAR! Tap Flip War or Left Deck',
      );
      renderParlorTableChrome(
        warHost,
        {
          visual: { ...warTacVis, diegeticPrompt: 'WAR! Tap a Reserve Soldier or Flip War!' },
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        noopTableCallbacks,
      );
      expect(warHost.querySelector('[data-testid="turn-whisper-pill"]')?.textContent?.trim()).toBe(
        'WAR! Pick a reserve card',
      );

      // Portrait Classic War banter NEVER overlaps Gus's right-side stack or its circular counter medallion
      const warBanterEl = document.createElement('aside');
      warBanterEl.className = 'bc-banter bc-banter--gold bc-banter--p1';
      warBanterEl.setAttribute('data-testid', 'bc-banter-rail');
      warBanterEl.setAttribute('data-seat-compass', 'north');
      warBanterEl.textContent = "GUS • RECKLESS — Fresh shuffle and fresh glaze—let's roll!";
      warBanterEl.getBoundingClientRect = () => {
        const mw = parseInt(warBanterEl.style.maxWidth || '300', 10);
        const w = Math.min(300, Number.isFinite(mw) && mw > 0 ? mw : 300);
        return mkRect(0, 0, w, w < 270 ? 56 : 44);
      };
      document.body.appendChild(warBanterEl);
      syncLiveCameraProjectionChrome(warHost, {
        visual: warTacVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        seatProjections: [
          {
            playerId: warTacVis.rivals[0].playerId,
            compass: 'north',
            anchorX: 195,
            anchorY: 165,
            headBounds: { minX: 115, minY: 90, maxX: 275, maxY: 230 },
            isOffscreenLeft: false,
            isOffscreenRight: false,
          },
        ],
        handCardBounds: [
          { cardId: 'w1', minX: 40, minY: 582, maxX: 140, maxY: 750 },
          { cardId: 'w2', minX: 145, minY: 582, maxX: 245, maxY: 750 },
          { cardId: 'w3', minX: 250, minY: 582, maxX: 350, maxY: 750 },
        ],
        tableStackBounds: [
          { stackId: 'war-draw-cpu', side: 'right', minX: 292, minY: 400, maxX: 356, maxY: 460 },
        ],
      });
      const wbL = parseInt(warBanterEl.style.left, 10);
      const wbT = parseInt(warBanterEl.style.top, 10);
      const wbR = wbL + warBanterEl.getBoundingClientRect().width;
      const wbB = wbT + warBanterEl.getBoundingClientRect().height;
      // Gus's circular 23 medallion sits roughly at [286..340, 372..406], stack at [292..356, 400..460]
      const hitsWarCpuStackOrMedallion = !(wbR <= 286 || wbL >= 356 || wbB <= 372 || wbT >= 460);
      expect(hitsWarCpuStackOrMedallion).toBe(false);
      warBanterEl.remove();

      // [POLISH-7] Hearts 1-line lead prompt + Old Maid 1-card donor copy
      const heartsCtrl = new MultiGameController(
        {
          gameId: 'hearts',
          variantId: 'classic',
          playerCount: 4,
          opponents: ['barnaby', 'rocco', 'mochi'],
          difficulty: 'club',
          targetMode: 'standard',
          worldId: 'park_bench',
          deckId: 'vegas_jumbo_1974',
          jumboIndex: true,
          autoPond: false,
          seed: 42,
        },
        'Player',
      );
      const heartsVis = {
        ...heartsCtrl.getVisualState(),
        phase: 'human_turn' as const,
        diegeticPrompt: 'Follow ♦ diamonds if held • Beau leads (4♦)',
      };
      const heartsHost = document.createElement('div');
      document.body.appendChild(heartsHost);
      renderParlorTableChrome(
        heartsHost,
        {
          visual: heartsVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        noopTableCallbacks,
      );
      expect(heartsHost.querySelector('[data-testid="turn-whisper-pill"]')?.textContent?.trim()).toBe(
        'Follow ♦ • Beau led 4♦',
      );

      const omCtrl = new MultiGameController(
        {
          gameId: 'old_maid',
          variantId: 'classic',
          playerCount: 3,
          opponents: ['barnaby', 'mochi'],
          difficulty: 'club',
          targetMode: 'standard',
          worldId: 'park_bench',
          deckId: 'vegas_jumbo_1974',
          jumboIndex: true,
          autoPond: false,
          seed: 13,
        },
        'Player',
      );
      const omBase = omCtrl.getVisualState();
      const omOneCardVis = {
        ...omBase,
        phase: 'human_turn' as const,
        rivals: omBase.rivals.map((r, idx) =>
          idx === 0
            ? { ...r, name: 'Beau', handCount: 1, allowBlindSlotPick: true, isTargetable: true }
            : { ...r, allowBlindSlotPick: false, isTargetable: false },
        ),
        diegeticPrompt: "Pluck 1 card from Beau's hand",
      };
      const omHost = document.createElement('div');
      document.body.appendChild(omHost);
      renderParlorTableChrome(
        omHost,
        {
          visual: omOneCardVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        noopTableCallbacks,
      );
      expect(omHost.querySelector('[data-testid="turn-whisper-pill"]')?.textContent?.trim()).toBe(
        "Pluck Beau's last card",
      );

      // [HIGH-4 #2] Desktop 1280x800 MOON WATCH chyron vs HANK banter -> 0px collision!
      setViewport(1280, 800);
      const chyronEl = document.createElement('div');
      chyronEl.className = 'bc-chyron';
      chyronEl.setAttribute('data-testid', 'bc-climax-chyron');
      chyronEl.textContent = 'MOON WATCH • You at 14/26 clean';
      chyronEl.getBoundingClientRect = () => mkRect(435, 54, 845, 88);
      document.body.appendChild(chyronEl);

      const banterEl = document.createElement('aside');
      banterEl.className = 'bc-banter bc-banter--gold bc-banter--p1';
      banterEl.setAttribute('data-testid', 'bc-banter-rail');
      banterEl.setAttribute('data-seat-compass', 'west');
      banterEl.textContent = 'HANK • IMMOVABLE — Not moving an inch.';
      banterEl.getBoundingClientRect = () => mkRect(0, 0, 290, 56);
      document.body.appendChild(banterEl);

      syncLiveCameraProjectionChrome(heartsHost, {
        visual: heartsVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        seatProjections: [
          {
            playerId: heartsVis.rivals[0].playerId,
            compass: 'west',
            anchorX: 300,
            anchorY: 220,
            headBounds: { minX: 255, minY: 160, maxX: 355, maxY: 268 },
            isOffscreenLeft: false,
            isOffscreenRight: false,
          },
          {
            playerId: heartsVis.rivals[1].playerId,
            compass: 'north',
            anchorX: 640,
            anchorY: 160,
            headBounds: { minX: 590, minY: 105, maxX: 690, maxY: 215 },
            isOffscreenLeft: false,
            isOffscreenRight: false,
          },
          {
            playerId: heartsVis.rivals[2].playerId,
            compass: 'east',
            anchorX: 980,
            anchorY: 220,
            headBounds: { minX: 930, minY: 160, maxX: 1030, maxY: 268 },
            isOffscreenLeft: false,
            isOffscreenRight: false,
          },
        ],
      });
      const bLeft = parseInt(banterEl.style.left, 10);
      const bTop = parseInt(banterEl.style.top, 10);
      expect(Number.isFinite(bLeft)).toBe(true);
      expect(Number.isFinite(bTop)).toBe(true);
      const bRight = bLeft + 290;
      const bBottom = bTop + 56;
      const overlapsChyron = !(bRight <= 435 || bLeft >= 845 || bBottom <= 54 || bTop >= 88);
      expect(overlapsChyron).toBe(false);
      // Must stay strictly in open left or right sky corridor!
      expect(bLeft <= 340 || bLeft >= 920).toBe(true);
      chyronEl.remove();
      banterEl.remove();

      // [HIGH-4 #1] CSS check: .is-console-empty height:0 scoped strictly to Portrait, Desktop console bottom >= 12px
      const appCss = fs.readFileSync(path.join(ROOT, 'src/styles/app.css'), 'utf8');
      expect(appCss).toContain('@media (max-width: 759px) and (min-height: 540px)');
      expect(appCss).toContain('bottom: max(12px, var(--safe-bottom));');

      // [POLISH-7] Gin X-Ray fits 11-card hand with ZERO +1 overflow chip and applies .is-dense-hand
      const xrayDir = createBroadcastDirector();
      xrayDir.setOrientation('portrait', { width: 390, height: 844 });
      xrayDir.setShowdownState({
        active: true,
        winnerLabel: 'You Knock — 14 DW',
        scoreSummary: '+12 pts',
        verdictLine: '11-card Knock/Draw hand fits inline cleanly.',
        canDealNextHand: true,
        xrayOpen: true,
        turningPoint: {
          turnNumber: 3,
          beforeWinPct: 51,
          afterWinPct: 79,
          actorName: 'You',
          summary: 'You drew K♣ (11 cards)',
        },
        bluffConfessions: [],
        replaySteps: [{ turnNumber: 3, label: 'Draw', winPct: 79, isTurningPoint: true }],
        selectedReplayIndex: 0,
        revealedHands: [
          {
            seatName: 'You',
            cards: ['A♠', '2♠', '3♠', '5♥', '6♥', '7♥', '9♦', '10♦', 'J♦', '4♣', 'K♣'],
          },
        ],
      });
      const xrayMarkup = renderBroadcastChromeMarkup(xrayDir.getRenderState(3100));
      const xrayWrap = document.createElement('div');
      xrayWrap.innerHTML = xrayMarkup;
      expect(xrayWrap.querySelectorAll('.bc-card-pill').length).toBe(11);
      expect(xrayWrap.querySelector('.bc-card-pill--more')).toBeNull();
      expect(xrayWrap.querySelector('.bc-xray__hand-cards.is-dense-hand')).not.toBeNull();

      // [POLISH-6] Club Studio Decks tab: dual thumbnails on all 11 decks + custom photo tucked INSIDE Deck #11 + Partner Chimes aria-label
      setViewport(390, 844);
      const save = createDefaultSaveState();
      const modalHost = document.createElement('div');
      document.body.appendChild(modalHost);
      const onUpdateHouseRules = vi.fn();
      const baseConfig: ClubTableConfig = {
        gameId: 'hearts',
        variantId: 'classic',
        playerCount: 4,
        opponents: ['barnaby', 'rocco', 'mochi'],
        difficulty: 'club',
        targetMode: 'standard',
        worldId: 'park_bench',
        deckId: 'vegas_jumbo_1974',
        jumboIndex: true,
        autoPond: false,
        houseRules: getHouseRules(save),
      };
      const stubAudio = createAudioEngine(save.audio);

      renderParlorFolioModal(modalHost, 'decks', {
        getConfig: () => baseConfig,
        getSave: () => save,
        audioEngine: stubAudio,
        inActiveMatch: false,
        onUpdateConfig: vi.fn(),
        onUpdateProfile: vi.fn(),
        onUpdateHouseRules,
        onUpdateAudio: vi.fn(),
        onCustomCardBackChanged: vi.fn(),
        onDealGame: vi.fn(),
        onReturnLobby: vi.fn(),
        onClose: vi.fn(),
      });
      expect(modalHost.querySelectorAll('.deck-choice__tuck').length).toBe(11);
      expect(modalHost.querySelectorAll('.deck-choice__back').length).toBe(11);
      modalHost.querySelectorAll<HTMLImageElement>('.deck-choice__tuck, .deck-choice__back').forEach((img) => {
        expect(img.getAttribute('loading')).toBe('lazy');
      });
      const customWrap = modalHost.querySelector('[data-testid="deck-card-wrap-custom_photo"]')!;
      expect(customWrap).not.toBeNull();
      expect(customWrap.querySelector('[data-upload-card-back]')).not.toBeNull();
      expect(customWrap.querySelector('[data-clear-card-back]')).not.toBeNull();
      // Must NOT float above Deck #1 (Vegas Strip Jumbo '74 = hoyle_heritage)
      const deckCards = Array.from(modalHost.querySelectorAll('.parchment-grid--decks > *'));
      expect(deckCards[0].getAttribute('data-pick-deck')).toBe('hoyle_heritage');
      expect(deckCards[0].querySelector<HTMLImageElement>('.deck-choice__back')?.getAttribute('src')).toContain(
        'art/decks_v3/vegas_jumbo_1974/back.webp',
      );
      expect(deckCards[0].querySelector<HTMLImageElement>('.deck-choice__tuck')?.getAttribute('src')).toContain(
        'art/decks_v3/vegas_jumbo_1974/tuck_box.webp',
      );
      expect(deckCards[deckCards.length - 1].getAttribute('data-testid')).toBe('deck-card-wrap-custom_photo');

      // Audio tab: Partner Chimes has explicit accessible aria-label
      renderParlorFolioModal(modalHost, 'audio', {
        getConfig: () => baseConfig,
        getSave: () => save,
        audioEngine: stubAudio,
        inActiveMatch: false,
        onUpdateConfig: vi.fn(),
        onUpdateProfile: vi.fn(),
        onUpdateAudio: vi.fn(),
        onCustomCardBackChanged: vi.fn(),
        onDealGame: vi.fn(),
        onReturnLobby: vi.fn(),
        onClose: vi.fn(),
      });
      const chimesBtn = modalHost.querySelector<HTMLButtonElement>('[data-testid="toggle-partner-chimes"]')!;
      expect(chimesBtn.getAttribute('aria-label')).toBe('Partner Chimes: ON');
      expect(chimesBtn.textContent).toContain('Partner Chimes: ON');

      // Games tab: House-Rule segmented pills emit typed HouseRulesOptions patches AND preserve modal scrollTop on same-tab re-render!
      renderParlorFolioModal(modalHost, 'games', {
        getConfig: () => baseConfig,
        getSave: () => save,
        audioEngine: stubAudio,
        inActiveMatch: false,
        onUpdateConfig: vi.fn(),
        onUpdateProfile: vi.fn(),
        onUpdateHouseRules,
        onUpdateAudio: vi.fn(),
        onCustomCardBackChanged: vi.fn(),
        onDealGame: vi.fn(),
        onReturnLobby: vi.fn(),
        onClose: vi.fn(),
      });
      const folioBodyBefore = modalHost.querySelector<HTMLElement>('[data-folio-body]')!;
      folioBodyBefore.scrollTop = 320;
      modalHost.querySelector<HTMLButtonElement>('[data-testid="folio-hr-heartsPassing-none"]')?.click();
      expect(onUpdateHouseRules).toHaveBeenCalledWith({ heartsPassing: 'none' });
      expect(modalHost.querySelector<HTMLElement>('[data-folio-body]')?.scrollTop).toBe(320);
      // Switching to another tab resets scrollTop cleanly to 0
      modalHost.querySelector<HTMLButtonElement>('[data-tab="decks"]')?.click();
      expect(modalHost.querySelector<HTMLElement>('[data-folio-body]')?.scrollTop).toBe(0);

      // [CHERRY ON TOP] Start Screen bespoke parlor SVGs: 6 unique viewBox="0 0 88 88" multi-layered inline SVGs
      const hubHost = document.createElement('div');
      document.body.appendChild(hubHost);
      renderStartScreenHub(
        hubHost,
        {
          worldId: 'park_bench',
          deckId: 'vegas_jumbo_1974',
          leadPartnerId: 'barnaby',
          dailyStreak: 2,
        },
        {
          onSelectGame: vi.fn(),
          onQuickDeal: vi.fn(),
          onOpenFolio: vi.fn(),
        },
      );
      const emblems = Array.from(hubHost.querySelectorAll<SVGElement>('svg.bookcloth-blade__emblem'));
      expect(emblems.length).toBe(6);
      expect(hubHost.querySelectorAll('img.bookcloth-blade__emblem').length).toBe(0);
      const uniqueMarkup = new Set<string>();
      for (const svg of emblems) {
        expect(svg.getAttribute('viewBox')).toBe('0 0 88 88');
        expect(svg.querySelectorAll('path, circle, ellipse, rect, polygon, line').length).toBeGreaterThanOrEqual(8);
        uniqueMarkup.add(svg.innerHTML.trim());
      }
      expect(uniqueMarkup.size).toBe(6);

      // [CHERRY ON TOP] House-Rule persistence in saveStore + Pre-Game Setup toggles
      const patchedSave = updateHouseRules({
        warTieBurnCount: 1,
        heartsPassing: 'none',
        heartsQueenBreaks: true,
        crazyEightsDrawLimit: 'draw_1',
        ginStraightOnly: true,
      });
      expect(getHouseRules(patchedSave)).toEqual<HouseRulesOptions>({
        warTieBurnCount: 1,
        heartsPassing: 'none',
        heartsQueenBreaks: true,
        crazyEightsDrawLimit: 'draw_1',
        ginStraightOnly: true,
      });
      const migrated = migrateSaveState({
        ...patchedSave,
        profile: {
          ...patchedSave.profile,
          houseRules: {
            warTieBurnCount: 99,
            heartsPassing: 'bogus',
            heartsQueenBreaks: true,
            crazyEightsDrawLimit: 'draw_1',
            ginStraightOnly: false,
          },
        },
      });
      expect(getHouseRules(migrated)).toEqual<HouseRulesOptions>({
        warTieBurnCount: 3,
        heartsPassing: 'standard',
        heartsQueenBreaks: true,
        crazyEightsDrawLimit: 'draw_1',
        ginStraightOnly: false,
      });
      // Reset house rules back to defaults so subsequent tests start clean
      updateHouseRules({
        warTieBurnCount: 3,
        heartsPassing: 'standard',
        heartsQueenBreaks: false,
        crazyEightsDrawLimit: 'unlimited',
        ginStraightOnly: false,
      });

      const pregameHouseRuleUpdates: Array<Partial<HouseRulesOptions>> = [];
      renderPregameSetupModal(modalHost, {
        getConfig: () => baseConfig,
        getSave: () => save,
        audioEngine: stubAudio,
        onUpdateConfig: vi.fn(),
        onUpdateHouseRules: (patch) => pregameHouseRuleUpdates.push(patch),
        onDeal: vi.fn(),
        onCancel: vi.fn(),
      });
      modalHost.querySelector<HTMLButtonElement>('[data-testid="pregame-hr-heartsPassing-none"]')?.click();
      modalHost.querySelector<HTMLButtonElement>('[data-testid="pregame-hr-heartsQueenBreaks-true"]')?.click();
      expect(pregameHouseRuleUpdates).toEqual([{ heartsPassing: 'none' }, { heartsQueenBreaks: true }]);
    } finally {
      setViewport(prevW, prevH);
      document.body.classList.remove(
        'has-modal-open',
        'has-popover-open',
        'is-table-cam-active',
        'is-hand-hidden-table-cam',
      );
    }
  });

  it('Cycle 4 Gold Master: docks .bc-tally under Table-Cam button (0px North overlap with Q♠ DANGER), keeps Hearts lead prompts 1-line for every rival, and denylists /audio/ in SW', () => {
    const prevW = window.innerWidth;
    const prevH = window.innerHeight;
    const setViewport = (w: number, h: number) => {
      Object.defineProperty(window, 'innerWidth', { value: w, configurable: true });
      Object.defineProperty(window, 'innerHeight', { value: h, configurable: true });
    };
    const mkRect = (left: number, top: number, right: number, bottom: number): DOMRect =>
      ({
        left,
        top,
        right,
        bottom,
        width: right - left,
        height: bottom - top,
        x: left,
        y: top,
        toJSON: () => ({}),
      }) as DOMRect;

    const noopTableCallbacks = {
      onReturnLobby: vi.fn(),
      onOpenFolio: vi.fn(),
      onCycleSort: vi.fn(),
      onToggleHintPopover: vi.fn(),
      onUndo: vi.fn(),
      onToggleLogPopover: vi.fn(),
      onClosePopover: vi.fn(),
      onClaimTram: vi.fn(),
      onHandCard: vi.fn(),
      onPond: vi.fn(),
      onPrimaryCoin: vi.fn(),
      onRivalSeat: vi.fn(),
      onRivalBlindSlot: vi.fn(),
      onWildSuit: vi.fn(),
      onCenterCard: vi.fn(),
      onTableStack: vi.fn(),
      onPassEnvelope: vi.fn(),
    };

    try {
      setViewport(390, 844);

      // 1. [REGRESSION-2] broadcast.css docks .bc-tally cleanly underneath [◎] Table-Cam button on right flank (and left flank when left-handed!)
      const bcCss = fs.readFileSync(
        path.resolve(__dirname, '../../src/presentation/broadcast.css'),
        'utf8',
      );
      expect(bcCss).toMatch(/\.bc-tally\s*\{[\s\S]*?top:\s*142px;[\s\S]*?right:\s*10px;[\s\S]*?left:\s*auto;[\s\S]*?transform:\s*none;/);
      expect(bcCss).toMatch(/\.bc-layer\[data-handedness='left'\]\s+\.bc-tally\s*\{[\s\S]*?right:\s*auto;[\s\S]*?left:\s*10px;/);
      expect(bcCss).toMatch(/\.bc-layer\[data-orientation='landscape'\]\s+\.bc-tally\s*\{[\s\S]*?top:\s*calc\(50%\s*\+\s*32px\);/);

      // Portrait locked Table-Cam WITH active Q♠ DANGER chyron: 0px overlap between chyron, North nameplate, ● LOCKED tally, and [◎] button!
      const heartsCtrl = new MultiGameController(
        {
          gameId: 'hearts',
          variantId: 'classic',
          playerCount: 4,
          opponents: ['barnaby', 'vesper', 'rocco'],
          difficulty: 'club',
          targetMode: 'standard',
          worldId: 'park_bench',
          deckId: 'vegas_jumbo_1974',
          jumboIndex: true,
          autoPond: false,
          seed: 77,
        },
        'Player',
      );
      const heartsVis = {
        ...heartsCtrl.getVisualState(),
        phase: 'human_turn' as const,
        diegeticPrompt: 'Follow ♦ diamonds if held • Hector leads (4♦)',
      };
      const host = document.createElement('div');
      document.body.appendChild(host);
      renderParlorTableChrome(
        host,
        {
          visual: heartsVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
          tableCamActive: true,
          activeCameraPreset: 'macro_felt',
        },
        noopTableCallbacks,
      );

      const chyronEl = document.createElement('aside');
      chyronEl.setAttribute('data-testid', 'bc-climax-chyron');
      chyronEl.getBoundingClientRect = () => mkRect(34, 54, 356, 79);
      document.body.appendChild(chyronEl);

      const camBtnEl = document.createElement('button');
      camBtnEl.setAttribute('data-testid', 'bc-table-cam-btn');
      camBtnEl.getBoundingClientRect = () => mkRect(316, 96, 368, 148);
      document.body.appendChild(camBtnEl);

      const tallyEl = document.createElement('div');
      tallyEl.setAttribute('data-testid', 'bc-table-cam-tally');
      tallyEl.getBoundingClientRect = () => mkRect(282, 154, 368, 177);
      document.body.appendChild(tallyEl);

      const northAnchor = host.querySelector<HTMLElement>('.seat-medallion-anchor--north')!;
      const northBtn = northAnchor.querySelector<HTMLElement>('.seat-medallion')!;
      const northPlate = northAnchor.querySelector<HTMLElement>('.seat-medallion__plate')!;
      northBtn.getBoundingClientRect = () => mkRect(0, 0, 168, 44);
      northPlate.getBoundingClientRect = () => mkRect(0, 0, 168, 24);

      const northRival = heartsVis.rivals.find((r) => r.seatCompass === 'north') ?? heartsVis.rivals[1];
      syncLiveCameraProjectionChrome(host, {
        visual: heartsVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        tableCamActive: true,
        seatProjections: [
          {
            playerId: northRival.playerId,
            compass: 'north',
            anchorX: 195,
            anchorY: 132,
            headBounds: { minX: 130, minY: 80, maxX: 260, maxY: 184 },
            isOffscreenLeft: false,
            isOffscreenRight: false,
          },
        ],
        handCardBounds: [],
      });

      const northLeft = parseInt(northAnchor.style.left, 10);
      const northTop = parseInt(northAnchor.style.top, 10);
      const northRect = { left: northLeft, top: northTop, right: northLeft + 168, bottom: northTop + 24 };
      const overlaps = (a: { left: number; top: number; right: number; bottom: number }, b: { left: number; top: number; right: number; bottom: number }) =>
        a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

      // North nameplate clears Q♠ DANGER chyron (bottom 79), ● LOCKED tally (top 154), and [◎] button (left 316)!
      expect(northTop).toBeGreaterThanOrEqual(82);
      expect(northTop).toBeLessThanOrEqual(90);
      expect(overlaps(northRect, { left: 34, top: 54, right: 356, bottom: 79 })).toBe(false);
      expect(overlaps(northRect, { left: 282, top: 154, right: 368, bottom: 177 })).toBe(false);
      expect(overlaps(northRect, { left: 316, top: 96, right: 368, bottom: 148 })).toBe(false);

      chyronEl.remove();
      camBtnEl.remove();
      tallyEl.remove();

      // 2. [LINGERING-3] Hearts Portrait 1-line prompt formatting & removal of 195px left:50%+width:auto clamp
      for (const [raw, expected] of [
        ['Follow ♦ diamonds if held • Hector leads (4♦)', 'Follow ♦ • Hector led 4♦'],
        ['Follow ♠ spades if held • Glimmer leads (10♠)', 'Follow ♠ • Glimmer led 10♠'],
        ['Follow ♣ clubs if held • Barnaby leads (2♣)', 'Follow ♣ • Barnaby led 2♣'],
        ['Follow ♥ hearts if held • You lead (A♥)', 'Follow ♥ • You led A♥'],
        ['Follow ♦ • Hector leads (4♦)', 'Follow ♦ • Hector led 4♦'],
        ['Follow ♦ diamonds if held', 'Follow ♦ if held'],
      ] as const) {
        renderParlorTableChrome(
          host,
          {
            visual: { ...heartsVis, diegeticPrompt: raw },
            stagedCard: null,
            activePopover: null,
            activeHint: null,
            lastCompletedTrick: null,
            handedness: 'right',
            fourColorSuits: false,
            useBroadcastHud: true,
          },
          noopTableCallbacks,
        );
        const pill = host.querySelector<HTMLElement>('[data-testid="turn-whisper-pill"]')!;
        expect(pill.textContent?.trim()).toBe(expected);
        expect(pill.classList.contains('is-compact-prompt')).toBe(true);
      }

      // Long prompt (TRAM > 35 chars) must NOT get is-compact-prompt so it wraps safely inside 340px
      renderParlorTableChrome(
        host,
        {
          visual: {
            ...heartsVis,
            diegeticPrompt: 'Tap Brass CLAIM Coin to sweep all remaining tricks (TRAM)',
          },
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        noopTableCallbacks,
      );
      expect(
        host.querySelector('[data-testid="turn-whisper-pill"]')?.classList.contains('is-compact-prompt'),
      ).toBe(false);

      // syncLiveCameraProjectionChrome sets explicit width: min(340px, calc(100vw - 24px)) on Portrait
      syncLiveCameraProjectionChrome(host, {
        visual: heartsVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        handCardBounds: [{ cardId: 'h1', minX: 30, minY: 540, maxX: 120, maxY: 700 }],
      });
      const aboveStack = host.querySelector<HTMLElement>('.table-above-hand-stack')!;
      expect(aboveStack.style.width).toBe('340px');
      expect(aboveStack.style.maxWidth).toBe('calc(100vw - 24px)');

      const appCss = fs.readFileSync(path.resolve(__dirname, '../../src/styles/app.css'), 'utf8');
      expect(appCss).toMatch(/\.parlor-table-chrome\s+\.turn-whisper-pill\.is-compact-prompt:not\(\.is-rejection\)/);

      // 2b. Wide-glyph <=35-char prompt guard drops is-compact-prompt when scrollWidth > clientWidth (prevents border bleed!)
      renderParlorTableChrome(
        host,
        {
          visual: { ...heartsVis, diegeticPrompt: 'Follow ♦ • Shelldon leads (10♦)' },
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        noopTableCallbacks,
      );
      const widePill = host.querySelector<HTMLElement>('[data-testid="turn-whisper-pill"]')!;
      expect(widePill.textContent?.trim()).toBe('Follow ♦ • Shelldon led 10♦');
      expect(widePill.dataset.compactCandidate).toBe('1');
      Object.defineProperty(widePill, 'clientWidth', { value: 334, configurable: true });
      Object.defineProperty(widePill, 'scrollWidth', { value: 420, configurable: true });
      syncLiveCameraProjectionChrome(host, {
        visual: { ...heartsVis, diegeticPrompt: 'Follow ♦ • Shelldon leads (10♦)' },
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        handCardBounds: [{ cardId: 'h1', minX: 30, minY: 540, maxX: 120, maxY: 700 }],
      });
      expect(widePill.classList.contains('is-compact-prompt')).toBe(false);
      // Restores is-compact-prompt cleanly when it fits inside the pill width
      Object.defineProperty(widePill, 'scrollWidth', { value: 210, configurable: true });
      syncLiveCameraProjectionChrome(host, {
        visual: { ...heartsVis, diegeticPrompt: 'Follow ♦ • Shelldon leads (10♦)' },
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        handCardBounds: [{ cardId: 'h1', minX: 30, minY: 540, maxX: 120, maxY: 700 }],
      });
      expect(widePill.classList.contains('is-compact-prompt')).toBe(true);

      // 2c. Left-Handed Portrait mirrors Quick-React toggle & drawer to right flank so [◎] + ● LOCKED on left flank have 0px collision!
      renderParlorTableChrome(
        host,
        {
          visual: { ...heartsVis, phase: 'playing' },
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'left',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        { ...noopTableCallbacks, onQuickReaction: vi.fn() },
      );
      const qrLeftModeToggle = host.querySelector<HTMLElement>('[data-testid="quick-react-toggle"]')!;
      const qrLeftModeDrawer = host.querySelector<HTMLElement>('[data-testid="quick-react-bar"]')!;
      expect(qrLeftModeToggle.style.left).toBe('auto');
      expect(qrLeftModeToggle.style.right).toContain('10px');
      expect(qrLeftModeDrawer.style.left).toBe('auto');
      expect(qrLeftModeDrawer.style.right).toContain('10px');
      // Switching back to right-handed restores left flank cleanly
      syncLiveCameraProjectionChrome(host, {
        visual: { ...heartsVis, phase: 'playing' },
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      });
      expect(qrLeftModeToggle.style.right).toBe('auto');
      expect(qrLeftModeToggle.style.left).toContain('10px');

      // 2d. Short Portrait (<= 700px) media query appears AFTER base .bc-tablecam-btn, and Portrait .quick-react-bar compact 2x2 cap appears AFTER base .quick-react-bar
      const baseCamIdx = bcCss.indexOf('.bc-tablecam-btn {');
      const shortPortIdx = bcCss.indexOf('@media (max-width: 759px) and (min-height: 540px) and (max-height: 700px)');
      expect(baseCamIdx).toBeGreaterThan(-1);
      expect(shortPortIdx).toBeGreaterThan(baseCamIdx);
      const baseQrBarIdx = appCss.indexOf('.quick-react-bar {');
      const portQrBarIdx = appCss.indexOf('max-width: min(228px, calc(100vw - 132px));');
      expect(baseQrBarIdx).toBeGreaterThan(-1);
      expect(portQrBarIdx).toBeGreaterThan(baseQrBarIdx);

      // 3. [LINGERING-4] vite.config.ts and dist/sw.js denylist /\/audio\// from SPA navigateFallback
      const viteCfg = fs.readFileSync(path.resolve(__dirname, '../../vite.config.ts'), 'utf8');
      expect(viteCfg).toContain('navigateFallbackDenylist: [/version\\.json/, /\\/audio\\//]');
      const swPath = path.resolve(__dirname, '../../dist/sw.js');
      if (fs.existsSync(swPath)) {
        const swText = fs.readFileSync(swPath, 'utf8');
        expect(swText).toContain('denylist:[/version\\.json/,/\\/audio\\//]');
      }

      host.remove();
    } finally {
      setViewport(prevW, prevH);
      document.body.classList.remove(
        'has-modal-open',
        'has-popover-open',
        'is-table-cam-active',
        'is-hand-hidden-table-cam',
      );
    }
  });
});
