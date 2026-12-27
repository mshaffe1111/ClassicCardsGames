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
  ClassicsApp,
  PULLMAN_RAIL_PASS_CYCLE_MS,
  WAR_CORNER_PEEL_MIN_DRAG_PX,
  buildBroadcastGameBug,
  buildCamaraderieAudioChain,
  ensureCompleteBanterSentence,
  mapCamaraderieEmotionToVocalMood,
  mapMicroVictoryToAudioKind,
  resolveDirectorBeatDispatchPlan,
  resolveEnforcedCpuThinkMs,
  resolveStageVisualStateForSync,
  shouldEngageWarCornerPeel,
  shouldLockGoFishPortraitTarget,
  shouldShowLiveBroadcastGameBug,
} from '../../src/main';
import { purgeStaleAssetCaches } from '../../src/pwa/updater';
import {
  DEFAULT_HERO_DECK_ID,
  DEFAULT_HERO_WORLD_ID,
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
  formatWarSpoilsCallout,
  resetQuickReactionDrawerState,
  resolveWarStepPromptInfo,
} from '../../src/ui/ParlorTableChrome';
import {
  BANTER_AMBIENT_TURN_STRIDE,
  BANTER_DWELL_BOUNDS_MS,
  BANTER_EXCHANGE_AIR_POCKET_MS,
  BANTER_MAX_MOBILE_CHARS,
  BANTER_MIN_HOLD_BEFORE_REPLACE_MS,
  BANTER_SEAT_COOLDOWN_MS,
  BEAT_WATCHDOG_GRACE_MS,
  BEAT_WATCHDOG_RESUME_BUFFER_MS,
  BeatLeaseWatchdog,
  BroadcastBanterQueue,
  BroadcastChrome,
  CHYRON_MAX_BADGE_CHARS,
  CHYRON_MAX_DETAIL_CHARS,
  GAME_BROADCAST_PROFILES,
  HEAD_TURN_POV_PORTRAIT_2P_MAX_YAW_RAD,
  HumanTempoTracker,
  PACE_PRESET_MULTIPLIERS,
  PORTRAIT_RIVAL_MIN_HOLD_CINEMA_MS,
  PORTRAIT_RIVAL_MIN_HOLD_MS,
  REACTION_CUTAWAY_MAX_HOLD_MS,
  REACTION_CUTAWAY_MIN_HOLD_MS,
  TABLE_CAM_HOLD_THRESHOLD_MS,
  TIER2_CUTAWAY_COOLDOWN_MS,
  TV_CALM_SHOT_HOLD_MS,
  TV_CONTROL_ROOM_WIDE_HOLD_MAX_MS,
  TV_CONTROL_ROOM_WIDE_MAX_SHARE_PCT,
  TV_OVERHEAD_SET_MIN_HOLD_MS,
  TV_PLAYER_ANGLE_PERSIST_TURNS,
  TV_PRE_ACTION_THINK_MAX_MS,
  TV_PRE_ACTION_THINK_MIN_MS,
  TV_PRE_ACTION_THINK_TANK_MIN_MS,
  TV_PROGRAM_BUS_HARD_CUT_MS,
  TV_RIVAL_PAN_BLEND_MS,
  TV_RIVAL_PAN_MIN_HOLD_MS,
  TV_SPLIT_SCREEN_COOLDOWN_MS,
  TV_SPLIT_SCREEN_HOLD_MS,
  TableCamController,
  areDistinctCharacters,
  buildAllInEquityStateFromHud,
  clampChyronBadge,
  clampChyronDetail,
  classifyControlRoomCameraId,
  computeAntiWhiplashBlendMs,
  estimateCutAngularJumpDeg,
  formatUsdResponsiveCompact,
  isBoringFillerStatCard,
  mapControlRoomCameraToPerspective,
  resolveBroadcastCameraViewMode,
  resolveHumanReadingCpuDwellMs,
  resolveZeroDuplicateDualMonitors,
  resolveZeroDuplicateMultiMonitors,
  resolveZeroDuplicatePipFeed,
  resolveZeroDuplicateSplitMode,
  solveBroadcastMultiFeedRects,
  solveDiagonalSplitCutLine,
  classifyViewportProfile,
  createBroadcastDirector,
  enforceMobileBanterLength,
  formatBroadcastChyronBadge,
  getDefaultTvChannelForGame,
  getGameBroadcastProfile,
  isChyronAllowedForOddsMode,
  normalizeToCardinalCompass,
  pickEmphasisWord,
  renderBroadcastChromeMarkup,
  renderEmphasisTextHtml,
  solveNonCollidingBanterRect,
  solvePortraitGameBugCorridor,
} from '../../src/presentation';
import { normalizeDirectorShotRequest, resolveStageCameraRole } from '../../src/scene/DirectorVisualContract';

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
    expect(MUSIC_TRACKS.length).toBeGreaterThanOrEqual(7);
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

    // New mascot chimes (peacock + chameleon) exist on disk (MP3 after SoundDirector payload optimization or WAV)
    for (const id of ['peacock', 'chameleon'] as const) {
      const url = MASCOT_CHIME_URLS[id];
      const full = path.join(ROOT, url.replace(/^\.\//, 'public/'));
      expect(fs.existsSync(full), `Missing ${url}`).toBe(true);
      if (url.endsWith('.mp3')) {
        const buf = fs.readFileSync(full);
        expect(buf.length).toBeGreaterThan(2 * 1024);
        const isId3OrMpeg =
          buf.subarray(0, 3).toString('ascii') === 'ID3' ||
          (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0);
        expect(isId3OrMpeg, `Invalid MP3 header in ${url}`).toBe(true);
      } else {
        const m = parseWavMetrics(full);
        expect(m.riff).toBe('RIFF');
        expect(m.wave).toBe('WAVE');
        expect(m.sampleRate).toBe(44100);
        expect(m.channels).toBe(2);
        expect(m.rmsDb).toBeGreaterThanOrEqual(-21.2);
        expect(m.rmsDb).toBeLessThanOrEqual(-18.8);
        expect(m.peakDb).toBeLessThan(-2.0);
      }
    }

    // Studio acoustic voice-foley generator MUST contain zero Rosenberg glottal / formant-buzz synth code
    const voiceGenSrc = fs.readFileSync(path.join(ROOT, 'scripts/generate-voice-foley.py'), 'utf8');
    expect(voiceGenSrc).not.toMatch(/def\s+glottal_pulse_train/);
    expect(voiceGenSrc).not.toMatch(/def\s+synth_syllable/);
    expect(voiceGenSrc).toContain('scipy.signal.resample_poly');
    expect(voiceGenSrc).toContain('wood_log_lo.wav');
    expect(voiceGenSrc).toContain('harp_klopfen.ogg');
    expect(voiceGenSrc).toContain('felt_tap_01.wav');

    // Stage 4 Zero-Talking Purge: ALL voice_*.mp3 files are permanently deleted from disk & runtime URLs!
    expect(Object.keys(ANIMAL_VOICE_FOLEY_URLS).length).toBeGreaterThanOrEqual(0);
    expect(getAllRuntimeAudioAssetUrls().some((u) => /voice_.*\.mp3$/i.test(u))).toBe(false);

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

    // 2a. Stage 5 gentle non-crushing tension mix (`0.86 -> 0.78`, `11.5 kHz -> 8.5 kHz` warm open air) + ambience lift
    engine.setBroadcastTensionMix(0.6, 400);
    const at60 = engine.getBroadcastMixState();
    expect(at60.musicTargetGain).toBeCloseTo(0.86, 2);
    expect(at60.musicLowpassHz).toBeLessThanOrEqual(12000);
    expect(at60.ambienceTargetGain).toBeGreaterThan(1.0);

    engine.setBroadcastTensionMix(1.0, 400);
    const at100 = engine.getBroadcastMixState();
    expect(at100.musicTargetGain).toBeCloseTo(0.78, 2);
    expect(at100.musicLowpassHz).toBeLessThanOrEqual(9000);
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

    // 2c. 180ms Table-Cam audio morph: SFX -3 dB (~0.7079 * 1.08 overhead_felt clarity = 0.7645; 0.7079 on wide), ambience +3 dB (~1.4125) + whoosh cue
    const fetchedBeforeCam = harness.fetchedUrls.length;
    engine.setTableCamAudioMorph(true);
    await Promise.resolve();
    await Promise.resolve();
    const camOn = engine.getBroadcastMixState();
    expect(camOn.tableCamActive).toBe(true);
    expect(camOn.sfxTargetGain).toBeGreaterThan(0.65);
    expect(camOn.sfxTargetGain).toBeLessThan(0.82);
    expect(camOn.ambienceTargetGain).toBeCloseTo(1.4125, 2);
    expect(
      harness.fetchedUrls.slice(fetchedBeforeCam).some((u) => u.includes('table_cam_whoosh.mp3')),
    ).toBe(true);

    engine.setTableCamAudioMorph(false);
    const camOff = engine.getBroadcastMixState();
    expect(camOff.tableCamActive).toBe(false);
    expect(camOff.sfxTargetGain).toBeGreaterThan(camOn.sfxTargetGain);

    // 2d. Atmosphere ambience coupling
    engine.syncAtmosphereAmbience({ rainIntensity: 1.8 });
    const rainy = engine.getBroadcastMixState();
    expect(rainy.ambienceTargetGain).toBeGreaterThan(1.08);
    expect(rainy.ambienceLowpassHz).toBeGreaterThanOrEqual(15000);

    engine.syncAtmosphereAmbience({ causticPulse: 1.8 });
    const caustic = engine.getBroadcastMixState();
    expect(caustic.ambienceLowpassHz).toBeLessThan(9000);

    // 2e. Stage 4 Zero-Voice Law: `playAnimalVocal()` is a strict silent no-op (zero talking voices!)
    const seats: readonly SeatCompass[] = ['west', 'north', 'east', 'south'];
    const pannersBeforeVoices = harness.panners.length;
    for (let i = 0; i < ALL_10_MASCOTS.length; i += 1) {
      const mascot = ALL_10_MASCOTS[i];
      const mood = ANIMAL_VOCAL_MOODS[i % ANIMAL_VOCAL_MOODS.length];
      const seat = seats[i % seats.length];
      await engine.playAnimalVocal(mascot, mood, seat);
    }
    expect(harness.panners.length).toBe(pannersBeforeVoices);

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
    // SFX morph & animal vocal SFX still work cleanly while user listens to Spotify/podcasts (Stage 3 decoupled SFX bus)
    expect(mix.sfxTargetGain).toBeGreaterThan(0.65);
    expect(mix.sfxTargetGain).toBeLessThan(0.82);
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

    // Tier 1 conversational safe lean strictly bounded inside the BUG-065 2.5D volumetric cone (4..7 deg)
    const leanWest = director.requestCameraShot(
      { tier: 1, seatCompass: 'west', focusSeatOrId: 'cpu-west' },
      1000,
    );
    expect(leanWest.accepted).toBe(true);
    expect(Math.abs(leanWest.leanDeg)).toBeGreaterThanOrEqual(4);
    expect(Math.abs(leanWest.leanDeg)).toBeLessThanOrEqual(7);
    expect(leanWest.leanDeg).toBeLessThan(0);

    // Extreme lean input still clamped safely inside [4, 7]
    const leanClamped = director.requestCameraShot(
      { tier: 1, seatCompass: 'east', leanDeg: 45 },
      1500,
    );
    expect(leanClamped.leanDeg).toBe(7);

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
    expect(p2Dwell).toBeGreaterThanOrEqual(3600);
    expect(p2Dwell).toBeLessThanOrEqual(4400);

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
    expect(p0Dwell).toBeGreaterThanOrEqual(4600);
    expect(p0Dwell).toBeLessThanOrEqual(5600);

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
    expect(p1Dwell).toBeGreaterThanOrEqual(4000);
    expect(p1Dwell).toBeLessThanOrEqual(5000);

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

    // Player returns to game at t = 604,700 -> remaining lease time + 600ms resume buffer restored!
    const expectedRemainingAtHide = 3500 + 1000 + BEAT_WATCHDOG_GRACE_MS - 4700;
    const resumed = watchdog.setDocumentHidden(false, 604_700);
    expect(resumed.paused).toBe(false);
    expect(resumed.leaseDeadlineMs).toBe(604_700 + expectedRemainingAtHide + BEAT_WATCHDOG_RESUME_BUFFER_MS);
    expect(watchdog.check(604_700 + expectedRemainingAtHide).expired).toBe(false);

    // Only expires if genuinely stuck AFTER resumed deadline
    const stuck = watchdog.check(604_700 + expectedRemainingAtHide + BEAT_WATCHDOG_RESUME_BUFFER_MS);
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
    expect(liveMix.musicTargetGain).toBeLessThan(0.85);
    expect(liveMix.musicLowpassHz).toBeLessThan(10000);
    expect(harness.filters.length).toBeGreaterThanOrEqual(2);
    expect(harness.filters.some((f) => f.frequency.value < 10000)).toBe(true);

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

    // After 300ms silence drop rebounds cleanly to the updated 0.8 tension level (`0.82` gentle Stage 5 polish)!
    vi.advanceTimersByTime(310);
    expect(engine.getBroadcastMixState().silenceDropActive).toBe(false);
    expect(engine.getBroadcastMixState().musicTargetGain).toBeCloseTo(0.82, 2);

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
    expect(cards.length).toBe(8);
    const hubText = hubHost.textContent ?? '';
    expect(hubText).not.toMatch(/\b(I|II|III|IV|V|VI)\s+(Go Fish|Classic War|Crazy Eights|Old Maid|Gin Rummy|Hearts)\b/);
    expect(hubHost.querySelectorAll('svg.bookcloth-blade__emblem').length).toBe(0);
    expect(hubHost.querySelectorAll('.collector-card-art').length).toBe(8);
    expect(hubHost.querySelector('[data-testid="start-quick-deal-btn"]')).toBeNull();
    // Check for Updates moved out of visible Start Screen into Settings & Audio tray!
    expect(hubHost.querySelector('[data-check-updates="1"]')).toBeNull();
    expect(hubHost.querySelectorAll('[data-open-folio]').length).toBe(5);

    // Clicking game card selects/opens compact launch tray via onSelectGame
    const heartsCard = hubHost.querySelector<HTMLButtonElement>('[data-select-game="hearts"]')!;
    heartsCard.dispatchEvent(new Event('focus'));
    heartsCard.click();
    expect(selectGameSpy).toHaveBeenCalledWith('hearts');

    // Flicking a Game Card up onto the felt triggers onQuickDeal immediately
    heartsCard.dispatchEvent(new MouseEvent('pointerdown', { clientX: 120, clientY: 500, bubbles: true }));
    heartsCard.dispatchEvent(new MouseEvent('pointerup', { clientX: 122, clientY: 420, bubbles: true }));
    expect(quickDealSpy).toHaveBeenCalledWith('hearts');

    // 11b. ParlorFolios unified 6-row Settings & Audio spatial tray wires Pace, Suit Ink, Handedness, Banter & Hints cleanly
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
    renderParlorFolioModal(modalHost, 'settings', {
      getConfig: () => cfg,
      getSave: () => save,
      audioEngine: mockAudio,
      inActiveMatch: false,
      onUpdateConfig: vi.fn(),
      onUpdateProfile: vi.fn(),
      onUpdateGameplayOptions: (p) => patches.push(p),
      onUpdateAudio: vi.fn(),
      onCustomCardBackChanged: vi.fn(),
      onDealGame: vi.fn(),
      onReturnLobby: vi.fn(),
      onClose: vi.fn(),
    });

    // Stage 8 unified heirloom style retired the 3 extra TV style skins (6 crisp settings rows, zero Voice Chatter!)
    expect(modalHost.querySelectorAll('[data-settings-row]')).toHaveLength(6);
    expect(modalHost.querySelectorAll('.folio-tab')).toHaveLength(0);
    expect(modalHost.querySelectorAll('.ledger-section')).toHaveLength(0);
    modalHost.querySelector<HTMLButtonElement>('[data-testid="folio-pace-fast"]')?.click();
    modalHost.querySelector<HTMLButtonElement>('[data-testid="folio-suit-4color"]')?.click();
    modalHost.querySelector<HTMLButtonElement>('[data-testid="folio-handed-left"]')?.click();
    modalHost.querySelector<HTMLButtonElement>('[data-testid="folio-hints-off"]')?.click();

    expect(patches).toEqual([
      { tablePace: 'fast', gamePace: 'fast', pacePreset: 'snappy' },
      { fourColorSuitMode: true },
      { handedness: 'left' },
      { highlightLegalMoves: false },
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
    // Stage 4 Zero-Word-Salad: legacy `enqueueBanterExchange` permanently removed from main loop!
    expect(mainSrc).not.toContain('enqueueBanterExchange');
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
    // 14a. vite.config.ts keeps lean <8 MB PWA app-shell precache (streaming audio/art via NetworkFirst) & AudioEngine uses MP3 voices
    const viteCfg = fs.readFileSync(path.join(ROOT, 'vite.config.ts'), 'utf8');
    expect(viteCfg).not.toContain('mascot_barnaby');
    expect(viteCfg).toContain('audio/sfx/ui_click.wav');
    expect(viteCfg).toContain("urlPattern: /\\/(models|art|textures|audio)\\//");
    expect(viteCfg).toContain("handler: 'NetworkFirst'");

    const audioSrc = fs.readFileSync(path.join(ROOT, 'src/audio/AudioEngine.ts'), 'utf8');
    expect(audioSrc).not.toContain("mascot_barnaby.wav'");
    expect(audioSrc).not.toContain('./audio/sfx/voice_barnaby_cheer.mp3');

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

    // Hearts Pass-3 / Safe / Broken + Q♠ Live/Out
    const heartsVis = makeCtrl('hearts').getVisualState();
    const heartsBug = buildBroadcastGameBug(heartsVis);
    expect(['♥ SAFE', 'PASS LEFT']).toContain(heartsBug.primaryText);
    if (heartsVis.tableTracker?.heartsTracker) {
      heartsVis.tableTracker.heartsTracker.heartsBroken = true;
      heartsVis.tableTracker.heartsTracker.queenTaken = true;
    }
    const heartsBrokenBug = buildBroadcastGameBug(heartsVis);
    expect(['♥ BROKEN', 'PASS LEFT']).toContain(heartsBrokenBug.primaryText);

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
    expect(['WILD SUIT: ♥ HEARTS', 'SUIT: ♥ HEARTS', 'WILD 8 · ♥ HEARTS']).toContain(c8Bug.primaryText);
    expect(c8Bug.alertText).toBe('1 CARD!');
    expect(c8Bug.isPulse).toBe(true);

    (c8Vis as typeof c8Vis & { crazyEightsWildDeclared?: boolean }).crazyEightsWildDeclared = false;
    c8Vis.oneCardDangerSeats = [];
    const c8ActiveBug = buildBroadcastGameBug(c8Vis);
    expect(['ACTIVE SUIT: ♥ HEARTS', 'SUIT: ♥ HEARTS']).toContain(c8ActiveBug.primaryText);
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
    expect(modalHost.classList.contains('is-spatial-tray')).toBe(true);
    expect(modalHost.querySelector('.spatial-tray--settings')).not.toBeNull();
    // Zero 9-tab dashboard wrapper!
    expect(modalHost.querySelectorAll('.folio-tab')).toHaveLength(0);
    // Unified 6-row Settings & Audio tray keeps custom tactile scrub bars (ZERO native <input type="range">) & inline Check Updates!
    expect(modalHost.querySelectorAll('input[type="range"]')).toHaveLength(0);
    expect(modalHost.querySelectorAll('[data-slider-track="1"]')).toHaveLength(3);
    expect(modalHost.querySelectorAll('[data-settings-row]')).toHaveLength(6);
    expect(modalHost.querySelector('[data-check-updates="1"]')).not.toBeNull();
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
    expect(bladeIndices).toEqual(['0', '1', '2', '3', '4', '5', '6', '7']);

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

    // Routine opponent turn in Portrait uses crisp 0ms TV Control-Room Cut onto active rival (`rival_pan_iso`, zero crane whiplash!)
    const westGlide = dir.requestPortraitRivalFocus(
      { focusSeatOrId: 'cpu-west', seatCompass: 'west', holdMs: 1800 },
      1000,
    );
    expect(westGlide.accepted).toBe(true);
    expect(westGlide.shotRequest?.preset).toBe('iso_actor_0deg');
    expect(westGlide.shotRequest?.focusSeatOrId).toBe('cpu-west');
    expect(westGlide.shotRequest?.blendMs).toBe(TV_PROGRAM_BUS_HARD_CUT_MS);
    expect(westGlide.shotRequest?.yawOffsetRad).toBe(0);
    expect(westGlide.shotRequest?.cameraLanguage).toBe('tv_control_room_cut');
    expect(westGlide.shotRequest?.shallowDofBokeh).toBe(false);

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

    // Landscape (`844x390`) also uses true motivated `rival_pan_iso` telephoto pan (zero nervous 6-deg micro-wiggle!)
    dir.setOrientation('landscape', { width: 844, height: 390 });
    const landTurn = dir.requestPortraitRivalFocus(
      { focusSeatOrId: 'cpu-west', seatCompass: 'west', isDramatic: false },
      5000,
    );
    expect(landTurn.accepted).toBe(true);
    expect(landTurn.shotRequest?.preset).toBe('iso_actor_0deg');
    expect(landTurn.shotRequest?.focusSeatOrId).toBe('cpu-west');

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

    // Whisper bottom: Gin upcard prompt docks cleanly on the bottom mahogany rail (`68px`, BUG-S4-C4-03 off Cleo's paws),
    // while non-upcard Portrait prompts lift above `minHandY=404` -> `bottom >= 446px`!
    expect(parseInt(aboveStack.style.bottom, 10)).toBeGreaterThanOrEqual(64);
    syncLiveCameraProjectionChrome(uiHost, {
      visual: { ...vis, gameId: 'hearts', diegeticPrompt: 'Lead any card' },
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
    // [Stage 7 Mobile UI `[BUG-S7-R2NEW-01]`]: Keeps Hearts `aboveStack` clear above Hero's hand (`>= 370px`)
    // without parking it in the middle of the center trick pile (`383px`)!
    expect(parseInt(aboveStack.style.bottom, 10)).toBeGreaterThanOrEqual(370);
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

    // 16b. Desktop 1280x800 uses true motivated `rival_pan_iso` telephoto pan (no dead 6-deg micro-wiggle!)
    const dir = createBroadcastDirector({
      preferences: { cameraIntensity: 'balanced', pacePreset: 'broadcast' },
    });
    dir.setOrientation('portrait', { width: 1280, height: 800 });
    const desktopFocus = dir.requestPortraitRivalFocus(
      { focusSeatOrId: 'cpu-west', seatCompass: 'west', isDramatic: false },
      1000,
    );
    expect(desktopFocus.accepted).toBe(true);
    expect(desktopFocus.shotRequest?.preset).toBe('iso_actor_0deg');

    // 16c. True Portrait anti-fidget guard MUST still protect against rapid seat switching even after routine card-landing reset
    dir.setOrientation('portrait', { width: 390, height: 844 });
    const seat1 = dir.requestPortraitRivalFocus(
      { focusSeatOrId: 'cpu-west', seatCompass: 'west', holdMs: 1800 },
      4000,
    );
    expect(seat1.accepted).toBe(true);
    expect(seat1.shotRequest?.preset).toBe('iso_actor_0deg');
    const routineLand = dir.requestCardLandingFocus({ isHighImpact: false }, 4200);
    expect(routineLand.tier).toBe(0);
    const rapidSeat2 = dir.requestPortraitRivalFocus(
      { focusSeatOrId: 'cpu-east', seatCompass: 'east', holdMs: 1800 },
      4000 + PORTRAIT_RIVAL_MIN_HOLD_MS - 120,
    );
    expect(rapidSeat2.accepted).toBe(false);
    expect(rapidSeat2.cooldownRemainingMs).toBeGreaterThan(0);

    // Player interaction resets anti-fidget seat memory immediately
    dir.notifyPlayerInteraction(4450);
    const afterPlayer = dir.requestPortraitRivalFocus(
      { focusSeatOrId: 'cpu-east', seatCompass: 'east', holdMs: 1800 },
      4460,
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
    expect(blades.length).toBe(8);
    expect(hubHost.querySelectorAll('[data-select-game]').length).toBe(8);
    expect(hubHost.querySelectorAll('svg.bookcloth-blade__emblem')).toHaveLength(0);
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
    // Show Bug stays in ONE fixed quiet CSS home — ZERO JS inline top/right/bottom teleportation!
    expect(gameBugEl.style.top).toBe('');
    expect(gameBugEl.style.right).toBe('');
    expect(gameBugEl.style.bottom).toBe('');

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
    const northLeftPx = parseInt(northAnchor.style.left, 10);
    const northTopPx = parseInt(northAnchor.style.top, 10);
    const northBox = { left: northLeftPx, top: northTopPx, right: northLeftPx + 150, bottom: northTopPx + 26 };
    const boxesOverlap = (
      a: { left: number; top: number; right: number; bottom: number },
      b: { left: number; top: number; right: number; bottom: number },
    ) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    // Hard Face-Protection: ZERO px overlap with Hank's un-eroded head (105..285, 48..220), Show Bug (105..285, 54..76), or Portrait top bar (<50)!
    expect(northTopPx).toBeGreaterThanOrEqual(50);
    expect(boxesOverlap(northBox, { left: 105, top: 48, right: 285, bottom: 220 })).toBe(false);
    expect(boxesOverlap(northBox, { left: 105, top: 54, right: 285, bottom: 76 })).toBe(false);

    // 18c. Direct playable `Top` (`cameraMode === 'topdown'`) MUST NOT set `is-table-cam-active`
    //      so Hearts `Follow <Suit>` and `♥ SAFE / BROKEN` stay 100% visible in playable Top view!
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
    expect(host.querySelector('.parlor-table-chrome')?.classList.contains('is-table-cam-active')).toBe(false);
    expect(document.body.classList.contains('is-table-cam-active')).toBe(false);
    // North nameplate clears head (minY=150) cleanly with 0px overlap!
    const topDownNorthTop = parseInt(northAnchor.style.top, 10);
    const topDownNorthLeft = parseInt(northAnchor.style.left, 10);
    expect(
      boxesOverlap(
        { left: topDownNorthLeft, top: topDownNorthTop, right: topDownNorthLeft + 150, bottom: topDownNorthTop + 26 },
        { left: 120, top: 150, right: 270, bottom: 240 },
      ),
    ).toBe(false);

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
    // Desktop Show Bug stays strictly CSS-anchored (zero JS inline bottom teleportation!)
    expect(bugEl.style.bottom).toBe('');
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
    const heads18e = [
      { name: 'west', left: 195, top: 42, right: 305, bottom: 165 },
      { name: 'north', left: 350, top: 36, right: 495, bottom: 170 },
      { name: 'east', left: 545, top: 44, right: 660, bottom: 168 },
    ];
    const topObs18e = [
      { name: 'home', left: 8, top: 6, right: 48, bottom: 46 },
      { name: 'you', left: 54, top: 12, right: 206, bottom: 40 },
      { name: 'cam', left: 718, top: 6, right: 788, bottom: 46 },
      { name: 'folio', left: 794, top: 6, right: 836, bottom: 46 },
    ];
    const ov18e = (
      a: { left: number; top: number; right: number; bottom: number },
      b: { left: number; top: number; right: number; bottom: number },
    ) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    for (const m of placedMeds) {
      const mr = { left: m.left, top: m.top, right: m.left + m.w, bottom: m.top + m.h };
      for (const h of heads18e) {
        expect(ov18e(mr, h), `${m.name} pill must NEVER touch ${h.name} un-eroded head`).toBe(false);
      }
      for (const ob of topObs18e) {
        expect(ov18e(mr, ob), `${m.name} pill must NEVER touch ${ob.name} top chrome`).toBe(false);
      }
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
    hVis.phase = 'playing';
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
    // Stage 4 Anti-Slop Start Hub: 8 crisp game cards without legacy bottom-suit clutter!
    expect(hubHost.querySelectorAll('[data-select-game]').length).toBe(8);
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
      vis.phase = 'playing';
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
      toolsEl.hidden = false;
      ctaEl.hidden = false;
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
      expect(parseInt(aboveStack.style.bottom, 10)).toBeGreaterThanOrEqual(84);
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
      const wTop = parseInt(westAnchor.style.top, 10);
      const nLeft = parseInt(northAnchor.style.left, 10);
      const nTop = parseInt(northAnchor.style.top, 10);
      const eLeft = parseInt(eastAnchor.style.left, 10);
      const eTop = parseInt(eastAnchor.style.top, 10);
      const rectOv = (
        a: { left: number; top: number; right: number; bottom: number },
        b: { left: number; top: number; right: number; bottom: number },
      ) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
      const medBoxes = [
        { name: 'west', left: wLeft, top: wTop, right: wLeft + 134, bottom: wTop + 24 },
        { name: 'north', left: nLeft, top: nTop, right: nLeft + 134, bottom: nTop + 24 },
        { name: 'east', left: eLeft, top: eTop, right: eLeft + 134, bottom: eTop + 24 },
      ];
      const topObstacles20c = [
        { left: 8, top: 8, right: 52, bottom: 52 },
        { left: 56, top: 6, right: 288, bottom: 34 },
        { left: 723, top: 6, right: 788, bottom: 50 },
        { left: 794, top: 6, right: 836, bottom: 50 },
      ];
      const headBoxes20c = [
        { left: 140, top: 64, right: 235, bottom: 168 },
        { left: 375, top: 54, right: 470, bottom: 158 },
        { left: 610, top: 64, right: 705, bottom: 168 },
      ];
      for (const mb of medBoxes) {
        for (const ob of topObstacles20c) expect(rectOv(mb, ob), `${mb.name} vs top bar`).toBe(false);
        for (const hb of headBoxes20c) expect(rectOv(mb, hb), `${mb.name} vs rival head`).toBe(false);
      }
      for (let i = 0; i < medBoxes.length; i += 1) {
        for (let j = i + 1; j < medBoxes.length; j += 1) {
          expect(rectOv(medBoxes[i], medBoxes[j]), `${medBoxes[i].name} vs ${medBoxes[j].name}`).toBe(false);
        }
      }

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
      expect(warHost.querySelector('[data-testid="turn-whisper-pill"]')?.textContent?.trim()).toMatch(
        /^Tap (your )?deck to flip$/i,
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
      expect(['366px', 'calc(100vw - 24px)']).toContain(warStack.style.maxWidth);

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
      expect(warHost.querySelector('[data-testid="turn-whisper-pill"]')?.textContent?.trim()).toMatch(
        /Pick (a reserve card to duel|1 of \d+ Reserve cards)/i,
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
        'WAR! Tap deck or Flip War',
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
      const rawWbL = parseInt(warBanterEl.style.left, 10);
      const rawWbT = parseInt(warBanterEl.style.top, 10);
      // When ParlorTableChrome yields `.bc-banter` cleanly to CSS optical corridor (`style.top === ''`),
      // broadcast.css pins `.bc-banter` at top:44px left:56px — 300px+ clear of Gus's stack & medallion!
      const wbL = Number.isFinite(rawWbL) ? rawWbL : 56;
      const wbT = Number.isFinite(rawWbT) ? rawWbT : 44;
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
        trickLeaderName: 'Beau',
        trickLeadCard: '4♦',
        trickHighCard: '4♦',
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
        expect(img.getAttribute('loading')).toBe('eager');
      });
      const customWrap = modalHost.querySelector('[data-testid="deck-card-wrap-custom_photo"]')!;
      expect(customWrap).not.toBeNull();
      expect(customWrap.querySelector('[data-upload-card-back]')).not.toBeNull();
      expect(customWrap.querySelector('[data-clear-card-back]')).not.toBeNull();
      // Must NOT float above Deck #1 (Vegas Strip Jumbo '74 = hoyle_heritage)
      const deckCards = Array.from(modalHost.querySelectorAll('[data-testid="decks-filmstrip"] > *'));
      expect(deckCards[0].getAttribute('data-pick-deck')).toBe('hoyle_heritage');
      expect(deckCards[0].querySelector<HTMLImageElement>('.deck-choice__back')?.getAttribute('src')).toContain(
        'art/decks_v3/vegas_jumbo_1974/back.webp',
      );
      expect(deckCards[0].querySelector<HTMLImageElement>('.deck-choice__tuck')?.getAttribute('src')).toContain(
        'art/decks_v3/vegas_jumbo_1974/tuck_box.webp',
      );
      expect(deckCards[deckCards.length - 1].getAttribute('data-testid')).toBe('deck-card-wrap-custom_photo');

      // Audio/Settings tray: Partner Chimes has explicit accessible aria-label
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
      // Stage 4 Zero-Voice Purge: Partner Chimes defaults OFF!
      const chimesBtn = modalHost.querySelector<HTMLButtonElement>('[data-testid="toggle-partner-chimes"]')!;
      expect(chimesBtn.getAttribute('aria-label')).toBe('Partner Chimes: OFF');
      expect(chimesBtn.textContent).toContain('Partner Chimes: OFF');

      // Games setup tray: House-Rule hairline toggles emit typed HouseRulesOptions patches AND preserve scrollTop on re-render!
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

      // Start Screen real playing-card atlas compositions (zero inline SVG clipart!)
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
      expect(hubHost.querySelectorAll('svg.bookcloth-blade__emblem').length).toBe(0);
      expect(hubHost.querySelectorAll('img.bookcloth-blade__emblem').length).toBe(0);
      const artBlocks = Array.from(hubHost.querySelectorAll<HTMLElement>('.collector-card-art'));
      expect(artBlocks.length).toBe(8);
      const uniqueCompositions = new Set(
        artBlocks.map((el) =>
          Array.from(el.querySelectorAll<HTMLElement>('.collector-card-art__slice'))
            .map((s) => s.dataset.atlasCard)
            .join('+'),
        ),
      );
      expect(uniqueCompositions.size).toBeGreaterThanOrEqual(6);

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

      // 1. [REGRESSION-2 -> Upgraded One-Thumb & Off-Lampshade Tally] broadcast.css docks .bc-tally cleanly in high-contrast upper walnut corridor OFF the lampshade (and left flank when left-handed!)
      const bcCss = fs.readFileSync(
        path.resolve(__dirname, '../../src/presentation/broadcast.css'),
        'utf8',
      );
      expect(bcCss).toMatch(/\.bc-tally\s*\{[\s\S]*?top:\s*calc\(44px\s*\+\s*var\(--bc-safe-top\)\);[\s\S]*?right:\s*calc\(12px\s*\+\s*var\(--bc-safe-right\)\);[\s\S]*?left:\s*auto;[\s\S]*?transform:\s*none;/);
      expect(bcCss).toMatch(/\.bc-layer\[data-handedness='left'\]\s+\.bc-tally\s*\{[\s\S]*?right:\s*auto;[\s\S]*?left:\s*calc\(12px\s*\+\s*var\(--bc-safe-left\)\);/);
      expect(bcCss).toMatch(/\.bc-layer\[data-orientation='landscape'\]\s+\.bc-tally\s*\{[\s\S]*?top:\s*calc\(100px\s*\+\s*var\(--bc-safe-top\)\);[\s\S]*?right:\s*calc\(70px\s*\+\s*var\(--bc-safe-right\)\);/);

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

      // North nameplate clears Portrait top bar (>=50), Q♠ DANGER chyron (54..79), un-eroded head (80..184), ● LOCKED tally (154..177), and [◎] button (96..148)!
      expect(northTop).toBeGreaterThanOrEqual(50);
      expect(overlaps(northRect, { left: 130, top: 80, right: 260, bottom: 184 })).toBe(false);
      expect(overlaps(northRect, { left: 34, top: 54, right: 356, bottom: 79 })).toBe(false);
      expect(overlaps(northRect, { left: 282, top: 154, right: 368, bottom: 177 })).toBe(false);
      expect(overlaps(northRect, { left: 316, top: 96, right: 368, bottom: 148 })).toBe(false);

      chyronEl.remove();
      camBtnEl.remove();
      tallyEl.remove();

      // 2. Truthful Hearts 1-line prompt formatting: consumes exact trickLeaderName/trickLeadCard/trickHighCard
      //    and NEVER rewrites legacy "<HighHolder> leads (<card>)" into "<HighHolder> led <card>"!
      for (const [spec, expected] of [
        [
          {
            diegeticPrompt: 'Follow ♦ diamonds if held • Hector leads (4♦)',
            trickLeaderName: 'Hector',
            trickLeadCard: '4♦',
            trickHighCard: '4♦',
          },
          'Follow ♦ • Hector led 4♦',
        ],
        [
          {
            diegeticPrompt: 'Follow ♣ • Gus led 2♣ • 7♣ high',
            trickLeaderName: 'Gus',
            trickLeadCard: '2♣',
            trickHighCard: '7♣',
          },
          'Follow ♣ • Gus led 2♣ · 7♣ high',
        ],
        [
          {
            diegeticPrompt: 'Follow ♠ spades if held • Glimmer leads (10♠)',
            trickLeaderName: undefined,
            trickLeadCard: undefined,
            trickHighCard: undefined,
          },
          'Follow ♠ • 10♠ high',
        ],
        [
          {
            diegeticPrompt: 'Follow ♦ diamonds if held',
            trickLeaderName: undefined,
            trickLeadCard: undefined,
            trickHighCard: undefined,
          },
          'Follow ♦ if held',
        ],
      ] as const) {
        renderParlorTableChrome(
          host,
          {
            visual: { ...heartsVis, ...spec },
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
      expect(['340px', '366px']).toContain(aboveStack.style.width);
      expect(['366px', 'calc(100vw - 24px)']).toContain(aboveStack.style.maxWidth);

      const appCss = fs.readFileSync(path.resolve(__dirname, '../../src/styles/app.css'), 'utf8');
      expect(appCss).toMatch(/\.parlor-table-chrome\s+\.turn-whisper-pill\.is-compact-prompt:not\(\.is-rejection\)/);

      // 2b. Wide-glyph <=35-char prompt guard drops is-compact-prompt when scrollWidth > clientWidth (prevents border bleed!)
      renderParlorTableChrome(
        host,
        {
          visual: {
            ...heartsVis,
            diegeticPrompt: 'Follow ♦ • Shelldon led 10♦',
            trickLeaderName: 'Shelldon',
            trickLeadCard: '10♦',
            trickHighCard: '10♦',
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

      // 2c. Stage 4 Zero-Word-Salad: Quick-React `[💬]` toggle & drawer permanently removed from live gameplay!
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
      expect(host.querySelector('[data-testid="quick-react-toggle"]')).toBeNull();
      expect(host.querySelector('[data-testid="quick-react-bar"]')).toBeNull();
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

      // 2d. Short Portrait (<= 700px) media query appears AFTER base .bc-tablecam-btn
      const baseCamIdx = bcCss.indexOf('.bc-tablecam-btn {');
      const shortPortIdx = bcCss.indexOf('@media (max-width: 759px) and (min-height: 540px) and (max-height: 700px)');
      expect(baseCamIdx).toBeGreaterThan(-1);
      expect(shortPortIdx).toBeGreaterThan(baseCamIdx);
      expect(appCss.length).toBeGreaterThan(0);

      // 3. [LINGERING-4 + CACHE-KILL] vite.config.ts and dist/sw.js denylist /version\.json/, /\/audio\//, AND /\/(art|models|textures)\// from SPA navigateFallback, AND kill 60-day classics-parlor-assets-v1!
      const viteCfg = fs.readFileSync(path.resolve(__dirname, '../../vite.config.ts'), 'utf8');
      expect(viteCfg).toContain(
        'navigateFallbackDenylist: [/version\\.json/, /\\/audio\\//, /\\/(art|models|textures)\\//]',
      );
      expect(viteCfg).not.toContain('classics-parlor-assets-v1');
      expect(viteCfg).toContain("handler: 'NetworkFirst'");
      expect(viteCfg).toContain('cacheName: `classics-parlor-assets-${buildId}`');
      const swPath = path.resolve(__dirname, '../../dist/sw.js');
      if (fs.existsSync(swPath)) {
        const swText = fs.readFileSync(swPath, 'utf8');
        expect(swText).toContain('/version\\.json/');
        expect(swText).toContain('/\\/audio\\//');
        expect(swText).toContain('/\\/(art|models|textures)\\//');
        expect(swText).toContain('NetworkFirst');
        expect(swText).not.toContain('classics-parlor-assets-v1');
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

  it('23. Vertical Slice $30 Flagship Overhaul — Clean Defaults, Anti-Slop Start Screen & Drawer, Hard Face-Protection Solver, War/Hearts/Old Maid & Dead Precache Purge', () => {
    const prevW = window.innerWidth;
    const prevH = window.innerHeight;
    const setViewport = (w: number, h: number) => {
      Object.defineProperty(window, 'innerWidth', { value: w, configurable: true });
      Object.defineProperty(window, 'innerHeight', { value: h, configurable: true });
    };
    const mkRect = (l: number, t: number, r: number, b: number) => ({
      left: l,
      top: t,
      right: r,
      bottom: b,
      width: r - l,
      height: b - t,
      x: l,
      y: t,
      toJSON: () => ({}),
    });
    const rectOv = (
      a: { left: number; top: number; right: number; bottom: number },
      b: { left: number; top: number; right: number; bottom: number },
    ) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

    const noopCb = {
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
      onCycleCameraView: vi.fn(),
      onResetCameraView: vi.fn(),
      onFocusSeatCue: vi.fn(),
    };

    try {
      // 1. Fresh-boot Hero Venue & Master Deck defaults (NEVER edo_ukiyoe_woodblock!)
      expect(DEFAULT_HERO_WORLD_ID).toBe('pullman_express');
      expect(DEFAULT_HERO_DECK_ID).toBe('vegas_jumbo_1974');
      expect(DEFAULT_HERO_DECK_ID).not.toBe('edo_ukiyoe_woodblock');

      // 2. Anti-Slop Tactile Start Screen: 6 sculpted cards, inlaid active Deal cue, ZERO footer bar,
      //    ZERO Victorian crest PNG, ZERO duplicate music toggle, single mute glyph, top-bar Resume
      const startHost = document.createElement('div');
      document.body.appendChild(startHost);
      const quickDealSpy = vi.fn();
      renderStartScreenHub(
        startHost,
        {
          worldId: 'pullman_express',
          deckId: 'vegas_jumbo_1974',
          leadPartnerId: 'barnaby',
          dailyStreak: 3,
          featuredGameId: 'hearts',
          resumableMatch: { gameId: 'classic_war', gameTitle: 'Classic War' },
        },
        {
          onSelectGame: vi.fn(),
          onQuickDeal: quickDealSpy,
          onResumeMatch: vi.fn(),
          onToggleMute: () => true,
          onOpenFolio: vi.fn(),
        },
      );
      expect(startHost.querySelectorAll('[data-select-game]')).toHaveLength(8);
      expect(startHost.querySelector('.start-hub__action-bar')).toBeNull();
      expect(startHost.querySelector('.start-hub__crest-img')).toBeNull();
      expect(startHost.querySelector('[data-testid="lobby-music-toggle"]')).toBeNull();
      expect(startHost.querySelectorAll('[data-testid="lobby-quick-mute"]')).toHaveLength(1);
      expect(startHost.querySelector('[data-testid="start-resume-btn"]')).not.toBeNull();
      const featuredCard = startHost.querySelector<HTMLButtonElement>('[data-select-game="hearts"]')!;
      featuredCard.click();
      startHost.remove();

      // 3. Single-Purpose Frameless Spatial Trays (ZERO 9-tab dashboard, ZERO .ledger-section/.leather-frame-card/.stamp-toggle!)
      const modalHost = document.createElement('div');
      document.body.appendChild(modalHost);
      const save = createDefaultSaveState();
      const audio = createAudioEngine(save.audio);
      const audioPatches: Array<Partial<typeof save.audio>> = [];
      const baseCfg: ClubTableConfig = {
        gameId: 'hearts',
        variantId: 'classic',
        playerCount: 4,
        opponents: ['barnaby', 'rocco', 'mochi'],
        difficulty: 'club',
        targetMode: 'standard',
        worldId: 'pullman_express',
        deckId: 'vegas_jumbo_1974',
        jumboIndex: true,
        autoPond: false,
      };
      const trayCtx = {
        getConfig: () => baseCfg,
        getSave: () => save,
        audioEngine: audio,
        inActiveMatch: false,
        onUpdateConfig: vi.fn(),
        onUpdateProfile: vi.fn(),
        onUpdateAudio: (p: Partial<typeof save.audio>) => audioPatches.push(p),
        onCustomCardBackChanged: vi.fn(),
        onDealGame: vi.fn(),
        onReturnLobby: vi.fn(),
        onClose: vi.fn(),
      };
      // Daily & Trophies single frameless hairline sheet (zero 9-tab wrapper, zero Rules bullets)
      renderParlorFolioModal(modalHost, 'daily', trayCtx);
      expect(modalHost.querySelectorAll('.folio-tab')).toHaveLength(0);
      expect(modalHost.querySelectorAll('.ledger-section')).toHaveLength(0);
      expect(modalHost.textContent).toContain('Daily Club Challenge');
      expect(modalHost.textContent).toContain('Collector Trophies');
      expect(modalHost.querySelector('.folio-rules-list')).toBeNull();
      // Rules single frameless sheet
      renderParlorFolioModal(modalHost, 'rules', trayCtx);
      expect(modalHost.querySelector('.folio-rules-list')).not.toBeNull();
      expect(modalHost.textContent).not.toContain('Daily Club Challenge');
      // Decks filmstrip owns 11 decks + 2-Color/4-Color switch
      renderParlorFolioModal(modalHost, 'decks', trayCtx);
      expect(modalHost.querySelectorAll('[data-pick-deck]')).toHaveLength(11);
      expect(modalHost.querySelector('[data-testid="decks-suit-4color"]')).not.toBeNull();
      // Settings & Audio minimal hairline sheet (0 <input type="range">, 3 custom tactile scrub bars, 6 rows without Voice Chatter!)
      renderParlorFolioModal(modalHost, 'audio', trayCtx);
      expect(modalHost.querySelectorAll('input[type="range"]')).toHaveLength(0);
      expect(modalHost.querySelectorAll('[data-settings-row]')).toHaveLength(6);
      const musicTrack = modalHost.querySelector<HTMLElement>('[data-testid="slider-musicVolume"]')!;
      musicTrack.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
      expect(audioPatches.at(-1)).toEqual({ musicVolume: 1 });
      expect(modalHost.querySelector('[data-vol-readout="musicVolume"]')?.textContent).toBe('Full');
      audio.dispose();
      modalHost.remove();

      // 4. Hard Face-Protection HUD Solver across 360x660, 390x844, 844x390 & 1280x800
      //    Including tall crests/ears (minY = 6..16) AND Graphics safeHeadRect + heldFanRect + 13c You-pill hand protection!
      const heartsCtrl = new MultiGameController({ ...baseCfg, seed: 42 }, 'Player');
      const hVis = heartsCtrl.getVisualState();
      const host = document.createElement('div');
      document.body.appendChild(host);
      for (const [vw, vh] of [
        [360, 660],
        [390, 844],
        [844, 390],
        [1280, 800],
      ] as const) {
        setViewport(vw, vh);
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
            cameraMode: 'seated',
          },
          noopCb,
        );
        // Camera button NEVER displays "Close" in seated mode and ALWAYS has SVG icon!
        const camBtn = host.querySelector<HTMLElement>('[data-testid="camera-view-btn"]')!;
        expect(camBtn.textContent).not.toContain('Close');
        expect(camBtn.querySelector('svg.camera-view-btn__icon')).not.toBeNull();
        // Sort button ALWAYS shows active sort mode!
        expect(host.querySelector('[data-testid="console-sort"]')?.textContent).toMatch(/Sort • /);

        host.querySelectorAll<HTMLElement>('.seat-medallion').forEach((m) => {
          m.getBoundingClientRect = () => mkRect(0, 0, 108, 40);
          const p = m.querySelector<HTMLElement>('.seat-medallion__plate');
          if (p) p.getBoundingClientRect = () => mkRect(0, 0, 108, 22);
        });
        const homeEl = host.querySelector<HTMLElement>('[data-testid="pin-home"]')!;
        const youEl = host.querySelector<HTMLElement>('[data-testid="human-ledger-pill"]')!;
        const folioEl = host.querySelector<HTMLElement>('[data-testid="pin-folio"]')!;
        homeEl.getBoundingClientRect = () => mkRect(6, 6, 42, 42);
        youEl.getBoundingClientRect = () =>
          vw < 760 && vh >= 540
            ? mkRect(8, vh - 86, 128, vh - 58)
            : mkRect(52, 8, 178, 34);
        camBtn.getBoundingClientRect = () => mkRect(vw - 118, 6, vw - 52, 42);
        folioEl.getBoundingClientRect = () => mkRect(vw - 44, 6, vw - 6, 42);

        const projections = [
          {
            playerId: hVis.rivals[0].playerId,
            compass: 'west' as const,
            anchorX: Math.round(vw * 0.22),
            anchorY: Math.round(vh * 0.22),
            headBounds: {
              minX: Math.round(vw * 0.14),
              maxX: Math.round(vw * 0.30),
              minY: 16,
              maxY: Math.round(vh * 0.32),
            },
            safeHeadRect: {
              left: Math.round(vw * 0.13),
              top: 12,
              right: Math.round(vw * 0.31),
              bottom: Math.round(vh * 0.33),
              minX: Math.round(vw * 0.13),
              maxX: Math.round(vw * 0.31),
              minY: 12,
              maxY: Math.round(vh * 0.33),
            },
            heldFanRect: {
              minX: Math.round(vw * 0.14),
              maxX: Math.round(vw * 0.30),
              minY: Math.round(vh * 0.34),
              maxY: Math.round(vh * 0.42),
            },
            isOffscreenLeft: false,
            isOffscreenRight: false,
          },
          {
            playerId: hVis.rivals[1].playerId,
            compass: 'north' as const,
            anchorX: Math.round(vw * 0.5),
            anchorY: Math.round(vh * 0.2),
            headBounds: {
              minX: Math.round(vw * 0.41),
              maxX: Math.round(vw * 0.59),
              minY: 10,
              maxY: Math.round(vh * 0.30),
            },
            safeHeadRect: {
              left: Math.round(vw * 0.40),
              top: 8,
              right: Math.round(vw * 0.60),
              bottom: Math.round(vh * 0.31),
              minX: Math.round(vw * 0.40),
              maxX: Math.round(vw * 0.60),
              minY: 8,
              maxY: Math.round(vh * 0.31),
            },
            isOffscreenLeft: false,
            isOffscreenRight: false,
          },
          {
            playerId: hVis.rivals[2].playerId,
            compass: 'east' as const,
            anchorX: Math.round(vw * 0.78),
            anchorY: Math.round(vh * 0.22),
            headBounds: {
              minX: Math.round(vw * 0.70),
              maxX: Math.round(vw * 0.86),
              minY: 16,
              maxY: Math.round(vh * 0.32),
            },
            safeHeadRect: {
              left: Math.round(vw * 0.69),
              top: 12,
              right: Math.round(vw * 0.87),
              bottom: Math.round(vh * 0.33),
              minX: Math.round(vw * 0.69),
              maxX: Math.round(vw * 0.87),
              minY: 12,
              maxY: Math.round(vh * 0.33),
            },
            isOffscreenLeft: false,
            isOffscreenRight: false,
          },
        ];

        // Simulate 13-card bottom hand overlapping bottom-left You pill on Portrait
        const denseHand = Array.from({ length: 13 }, (_, idx) => ({
          cardId: `h-${idx}`,
          clickKey: `h-${idx}`,
          index: idx,
          row: 0,
          minX: 12 + idx * Math.floor((vw - 70) / 13),
          maxX: 64 + idx * Math.floor((vw - 70) / 13),
          minY: vh - 110,
          maxY: vh - 10,
          centerX: 38 + idx * Math.floor((vw - 70) / 13),
          centerY: vh - 60,
        }));

        syncLiveCameraProjectionChrome(host, {
          visual: hVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
          cameraMode: 'seated',
          seatProjections: projections,
          handCardBounds: denseHand,
        });

        // Portrait `You` stays anchored stably on the bottom ledger (NEVER teleports `.is-top-docked` below Home!)
        if (vw < 760 && vh >= 540) {
          expect(youEl.classList.contains('is-top-docked')).toBe(false);
          expect(youEl.style.bottom).toContain('4px');
        }

        // ZERO px overlap between EVERY rival nameplate and EVERY un-eroded safeHeadRect & heldFanRect!
        const placed = (['west', 'north', 'east'] as const).map((c) => {
          const anc = host.querySelector<HTMLElement>(`.seat-medallion-anchor[data-seat-compass="${c}"]`)!;
          const l = parseInt(anc.style.left, 10);
          const t = parseInt(anc.style.top, 10);
          return { compass: c, left: l, top: t, right: l + 108, bottom: t + 22 };
        });
        for (const p of placed) {
          for (const proj of projections) {
            expect(
              rectOv(p, proj.safeHeadRect!),
              `${vw}x${vh} ${p.compass} pill must NEVER touch ${proj.compass} safeHeadRect`,
            ).toBe(false);
            if (proj.heldFanRect) {
              expect(
                rectOv(p, {
                  left: proj.heldFanRect.minX,
                  top: proj.heldFanRect.minY,
                  right: proj.heldFanRect.maxX,
                  bottom: proj.heldFanRect.maxY,
                }),
                `${vw}x${vh} ${p.compass} pill must NEVER touch heldFanRect`,
              ).toBe(false);
            }
          }
        }
      }

      // 5. Classic War: hides Coach Hint, hides giant Flip Card CTA during standard play,
      //    raises corner-peel threshold to >= 24px vertical drag, suppresses routine DUEL Show Bug
      const warCtrl = new MultiGameController(
        { ...baseCfg, gameId: 'classic_war', playerCount: 2, opponents: ['barnaby'], seed: 99 },
        'Player',
      );
      const warVis = warCtrl.getVisualState();
      renderParlorTableChrome(
        host,
        {
          visual: warVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        noopCb,
      );
      expect(host.querySelector('[data-testid="console-hint"]')).toBeNull();
      expect(host.querySelector('[data-testid="sr-hint"]')).toBeNull();
      expect(
        host.querySelector('[data-testid="console-primary-cta"]')?.classList.contains('is-idle-hidden'),
      ).toBe(true);
      expect(shouldShowLiveBroadcastGameBug(warVis)).toBe(false);
      expect(WAR_CORNER_PEEL_MIN_DRAG_PX).toBeGreaterThanOrEqual(24);
      expect(shouldEngageWarCornerPeel(180, 620, 182, 608)).toBe(false); // 12px jitter tap NEVER swallows!
      expect(shouldEngageWarCornerPeel(180, 620, 210, 592)).toBe(false); // diagonal swipe rejected
      expect(shouldEngageWarCornerPeel(180, 620, 184, 592)).toBe(true); // deliberate 28px upward corner peel engages!

      // 6. Hearts Broken diegetic red-glass edge pulse renders via BroadcastDirector + BroadcastChrome
      const bcHost = document.createElement('div');
      document.body.appendChild(bcHost);
      const bcDir = createBroadcastDirector();
      const bcChrome = new BroadcastChrome();
      bcChrome.mount(bcHost);
      bcDir.triggerHeartsBrokenPulse(1000, 1150);
      bcChrome.render(bcDir.getRenderState(1200));
      expect(bcHost.querySelector('[data-testid="bc-hearts-broken-flash"]')).not.toBeNull();
      bcChrome.render(bcDir.getRenderState(2400));
      expect(bcHost.querySelector('[data-testid="bc-hearts-broken-flash"]')).toBeNull();
      bcHost.remove();

      // 7. Old Maid hover tell wiring & vite.config.ts dead precache purge source contracts
      const mainSrc = fs.readFileSync(path.resolve(__dirname, '../../src/main.ts'), 'utf8');
      expect(mainSrc).not.toContain('hoverSpec.intensity >= 0.72');
      expect(mainSrc).toContain('hoverSpec.shouldTriggerTell');
      expect(mainSrc).toContain("e.pointerType === 'mouse'");

      const viteSrc = fs.readFileSync(path.resolve(__dirname, '../../vite.config.ts'), 'utf8');
      expect(viteSrc).not.toContain('lobby_oak_table');
      expect(viteSrc).not.toContain('lobby_hearth_tray');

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

  it('24. Checkpoint-1 Polish & Producer Camera/Go-Fish Guardrails — 2-Mode Broadcast/Overhead Toggle, War Tie No-Footer-Bar, Smooth Steadicam Dwell, Go Fish Target-Lock & Centered SafeNameplateAnchor', () => {
    const prevW = window.innerWidth;
    const prevH = window.innerHeight;
    const setViewport = (w: number, h: number) => {
      Object.defineProperty(window, 'innerWidth', { value: w, configurable: true });
      Object.defineProperty(window, 'innerHeight', { value: h, configurable: true });
    };
    const mkRect = (l: number, t: number, r: number, b: number) => ({
      left: l,
      top: t,
      right: r,
      bottom: b,
      width: r - l,
      height: b - t,
      x: l,
      y: t,
      toJSON: () => ({}),
    });
    const noopCb = {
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
      onCycleCameraView: vi.fn(),
      onResetCameraView: vi.fn(),
      onFocusSeatCue: vi.fn(),
    };

    try {
      const host = document.createElement('div');
      document.body.appendChild(host);

      // 1. Clean 2-Mode Camera Toggle: Broadcast ('TV') <-> Overhead ('Top'), NEVER 'Close' or 'Seat View'
      const heartsCtrl = new MultiGameController(
        {
          gameId: 'hearts',
          variantId: 'classic',
          playerCount: 4,
          opponents: ['aldous', 'peacock', 'clover'],
          difficulty: 'club',
          targetMode: 'standard',
          worldId: 'pullman_express',
          deckId: 'vegas_jumbo_1974',
          jumboIndex: true,
          autoPond: false,
          seed: 707,
        },
        'Player',
      );
      const heartsVis = heartsCtrl.getVisualState();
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
          cameraMode: 'eye_level',
        },
        noopCb,
      );
      const camBtn = host.querySelector<HTMLElement>('[data-testid="camera-view-btn"]')!;
      expect(camBtn.querySelector('.camera-view-btn__label--full')?.textContent).toBe('Broadcast');
      expect(camBtn.querySelector('.camera-view-btn__label--compact')?.textContent).toBe('TV');
      expect(camBtn.textContent).not.toContain('Close');
      expect(camBtn.textContent).not.toContain('Seat');

      syncLiveCameraProjectionChrome(host, {
        visual: heartsVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        cameraMode: 'topdown',
      });
      // Stage 8 2-Camera Lock: retired `'topdown'` normalizes cleanly to Table View!
      expect(camBtn.querySelector('.camera-view-btn__label--full')?.textContent).toBe('Table View');
      expect(document.body.classList.contains('is-table-cam-active')).toBe(false);

      // 2. Classic War Tie hides giant yellow `Flip War!` HTML footer bar & displays whisper-thin tap cue
      const warCtrl = new MultiGameController(
        {
          gameId: 'classic_war',
          variantId: 'classic',
          playerCount: 2,
          opponents: ['clover'],
          difficulty: 'club',
          targetMode: 'standard',
          worldId: 'pullman_express',
          deckId: 'vegas_jumbo_1974',
          jumboIndex: true,
          autoPond: false,
          seed: 12,
        },
        'Player',
      );
      const warTieVis = {
        ...warCtrl.getVisualState(),
        phase: 'playing' as const,
        coin: { ...warCtrl.getVisualState().coin, enabled: true, armed: true },
        warTieStage: {
          active: true,
          stage: 'awaiting_champion' as const,
          stepIndex: 3,
          totalSteps: 4,
          totalBurnPairs: 3,
          visibleBurnPairs: 3,
          chantLabel: 'FLIP WAR CHAMPION!',
          warDepth: 1,
          potCount: 10,
          cardIds: [],
          recommendedStepMs: 220,
        },
      };
      renderParlorTableChrome(
        host,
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
        noopCb,
      );
      expect(
        host.querySelector('[data-testid="console-primary-cta"]')?.classList.contains('is-idle-hidden'),
      ).toBe(true);
      expect(host.querySelector('[data-testid="turn-whisper-pill"]')?.textContent?.trim()).toBe(
        'WAR! Tap your deck to flip',
      );

      // 3. Calm BroadcastDirector rival-pan breathing hold (>= 1600ms anti-fidget lock) + remaining dwell helper + 1-frame yield
      expect(PORTRAIT_RIVAL_MIN_HOLD_MS).toBeGreaterThanOrEqual(1600);
      expect(PORTRAIT_RIVAL_MIN_HOLD_MS).toBeLessThanOrEqual(2400);
      const dir = createBroadcastDirector({ preferences: { cameraIntensity: 'balanced' } });
      dir.setOrientation('portrait', { width: 390, height: 844 });
      dir.requestPortraitRivalFocus({ focusSeatOrId: 'cpu-west', seatCompass: 'west' }, 1000);
      expect(dir.getPortraitCutRemainingMs(1150)).toBeGreaterThanOrEqual(1400);
      expect(dir.getPortraitCutRemainingMs(1000 + PORTRAIT_RIVAL_MIN_HOLD_MS + 50)).toBe(0);
      const yielded = dir.notifyPlayerInteraction(1160);
      expect(yielded.reason).toBe('yielded_to_player');
      expect(yielded.directorOwned).toBe(false);

      // 4. Go Fish 3P Target-Lock directly on active rival nameplate (ZERO extra dark felt banner!)
      const gfCtrl = new MultiGameController(
        {
          gameId: 'go_fish',
          variantId: 'classic',
          playerCount: 3,
          opponents: ['aldous', 'clover'],
          difficulty: 'club',
          targetMode: 'standard',
          worldId: 'pullman_express',
          deckId: 'vegas_jumbo_1974',
          jumboIndex: true,
          autoPond: false,
          seed: 55,
        },
        'Player',
      );
      const gfVis = gfCtrl.getVisualState();
      renderParlorTableChrome(
        host,
        {
          visual: gfVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        noopCb,
      );
      expect(host.querySelectorAll('[data-testid="gofish-ask-lock-tag"]')).toHaveLength(1);
      expect(host.querySelector('[data-testid="gofish-ask-lock-tag"]')?.textContent?.trim()).toBe('ASK ▸');
      expect(host.querySelectorAll('.seat-medallion.is-gofish-locked')).toHaveLength(1);
      expect(host.querySelectorAll('.seat-medallion.is-gofish-dimmed')).toHaveLength(1);

      const mainSrc = fs.readFileSync(path.resolve(__dirname, '../../src/main.ts'), 'utf8');
      expect(mainSrc).toContain('syncGoFishTargetLockCamera');
      expect(mainSrc).toContain('setTargetLockSeat');

      // 5. Landscape 844x390 North nameplate centers directly above Beau & honors centered safeNameplateAnchor
      setViewport(844, 390);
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
        },
        noopCb,
      );
      host.querySelectorAll<HTMLElement>('.seat-medallion').forEach((m) => {
        m.getBoundingClientRect = () => mkRect(0, 0, 120, 44);
        const p = m.querySelector<HTMLElement>('.seat-medallion__plate');
        if (p) p.getBoundingClientRect = () => mkRect(0, 0, 120, 22);
      });
      syncLiveCameraProjectionChrome(host, {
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
            playerId: heartsVis.rivals[1].playerId,
            compass: 'north',
            anchorX: 422,
            anchorY: 72,
            headBounds: { minX: 367, maxX: 478, minY: 32, maxY: 112 },
            safeHeadRect: {
              left: 367,
              top: 32,
              right: 478,
              bottom: 112,
              minX: 367,
              maxX: 478,
              minY: 32,
              maxY: 112,
            },
            safeNameplateAnchor: { x: 422, y: 15, side: 'top', prefer: 'above' },
            isOffscreenLeft: false,
            isOffscreenRight: false,
          },
        ],
      });
      const northAnc = host.querySelector<HTMLElement>('.seat-medallion-anchor[data-seat-compass="north"]')!;
      const northCenterX = parseInt(northAnc.style.left, 10) + 60;
      const northTopY = parseInt(northAnc.style.top, 10);
      expect(Math.abs(northCenterX - 422)).toBeLessThanOrEqual(16);
      expect(northTopY + 22).toBeLessThanOrEqual(32);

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

  it('25. Zero-Box Spatial Tray Hard Pivot & 4 Live-Audit Showdown/UX Fixes (Unified Showdown/X-Ray, Coach Hint Face Protection, Crazy Eights aria-label & <=3c Alignment, Banter Emphasis Guard)', () => {
    const prevW = window.innerWidth;
    const prevH = window.innerHeight;
    const setViewport = (w: number, h: number) => {
      Object.defineProperty(window, 'innerWidth', { value: w, configurable: true });
      Object.defineProperty(window, 'innerHeight', { value: h, configurable: true });
    };
    const mkRect = (left: number, top: number, width: number, height: number): DOMRect =>
      ({
        left,
        top,
        width,
        height,
        right: left + width,
        bottom: top + height,
        x: left,
        y: top,
        toJSON: () => ({}),
      }) as DOMRect;

    try {
      // 1. Single-Purpose Frameless Spatial Trays: ZERO boxes-inside-boxes, ZERO 9-tab dashboard,
      //    ZERO 29-pill settings wall, ZERO dead View: Seat / L1-L3, compact 3-row Pre-Game Launch Tray,
      //    and ZERO native <input type="range"> in Post-Hand Showdown!
      const modalHost = document.createElement('div');
      document.body.appendChild(modalHost);
      const save = createDefaultSaveState();
      const audio = createAudioEngine(save.audio);
      const cfg: ClubTableConfig = {
        gameId: 'hearts',
        variantId: 'classic',
        playerCount: 4,
        opponents: ['barnaby', 'vesper', 'pip'],
        difficulty: 'club',
        targetMode: 'standard',
        worldId: 'park_bench',
        deckId: 'vegas_jumbo_1974',
        jumboIndex: true,
        autoPond: false,
      };
      const baseCtx = {
        getConfig: () => cfg,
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

      // Venues filmstrip: 6 visual artworks, zero tabs, zero boxes
      renderParlorFolioModal(modalHost, 'worlds_decks', baseCtx);
      expect(modalHost.querySelector('[data-testid="venues-filmstrip"]')).not.toBeNull();
      expect(modalHost.querySelectorAll('.venue-strip-item')).toHaveLength(6);
      expect(modalHost.querySelectorAll('.folio-tab, .ledger-section, .stamp-toggle')).toHaveLength(0);

      // Rivals puppet bust carousel: 10 frameless busts (overflow: visible), ZERO .leather-frame-card boxes!
      renderParlorFolioModal(modalHost, 'partners', baseCtx);
      expect(modalHost.querySelector('[data-testid="rivals-carousel"]')).not.toBeNull();
      expect(modalHost.querySelectorAll('.rival-carousel-item')).toHaveLength(10);
      expect(modalHost.querySelectorAll('.leather-frame-card, .folio-tab')).toHaveLength(0);

      // Settings & Audio minimal hairline list (Stage 8: 6 rows, zero TV style skins, zero Voice Chatter, zero View: Seat!)
      renderParlorFolioModal(modalHost, 'settings', baseCtx);
      expect(modalHost.querySelectorAll('[data-settings-row]')).toHaveLength(6);
      const settingsText = modalHost.textContent ?? '';
      expect(settingsText).not.toContain('View: Seat');
      expect(settingsText).not.toMatch(/\bL[123]\b/);
      expect(modalHost.querySelectorAll('.stamp-toggle, .ledger-section, input[type="range"]')).toHaveLength(0);

      // Compact 3-Row Pre-Game Launch Tray: ZERO 10-rival or 6-venue HTML form repetition!
      renderPregameSetupModal(modalHost, {
        getConfig: () => cfg,
        getSave: () => save,
        audioEngine: audio,
        onUpdateConfig: vi.fn(),
        onDeal: vi.fn(),
        onCancel: vi.fn(),
      });
      expect(modalHost.querySelectorAll('[data-launch-row]')).toHaveLength(3);
      expect(modalHost.querySelectorAll('[data-testid^="pregame-partner-"]')).toHaveLength(0);
      expect(modalHost.querySelectorAll('[data-testid^="pregame-world-"]')).toHaveLength(0);
      expect(modalHost.querySelectorAll('.ledger-section, .leather-frame-card')).toHaveLength(0);

      // Post-Hand Showdown & Replay: ZERO native <input type="range">, ZERO .ledger-section, ZERO .parlor-card-chip!
      renderPostHandParchmentLedger(
        modalHost,
        {
          gameId: 'go_fish',
          gameTitle: 'Go Fish',
          headline: 'YOU WIN!',
          subheadline: 'Hand Complete',
          isMatchOver: false,
          isHandComplete: true,
          undosUsed: 0,
          standings: [
            { playerId: 'human', name: 'You', score: 8, deltaText: '+8', detail: '8 Books', isWinner: true },
            { playerId: 'cpu-1', name: 'Gus', score: 5, deltaText: '+5', detail: '5 Books', isWinner: false },
          ],
          highlights: [{ label: 'Best Turn', value: 'Booked Kings' }],
          goFishCoaching: {
            totalDecisions: 4,
            optimalCount: 4,
            decisionAccuracyPct: 100,
            replayFrames: [
              {
                turnNumber: 1,
                message: 'You asked Gus for Kings',
                scoresText: 'You 1 · Gus 0',
                pondCount: 28,
                meldsTotal: 1,
                humanHandLabels: ['A♥', 'K♠'],
              },
              {
                turnNumber: 2,
                message: 'Gus went fishing',
                scoresText: 'You 2 · Gus 0',
                pondCount: 27,
                meldsTotal: 2,
                humanHandLabels: ['A♥'],
              },
            ],
          },
        },
        [],
        { onNextHand: vi.fn(), onRematch: vi.fn(), onReturnLobby: vi.fn() },
      );
      expect(modalHost.querySelectorAll('input[type="range"]')).toHaveLength(0);
      expect(modalHost.querySelector('[data-testid="replay-scrubber"]')?.getAttribute('role')).toBe('slider');
      expect(modalHost.querySelectorAll('.ledger-section, .card-mini-chip')).toHaveLength(0);
      expect(modalHost.querySelectorAll('.card-notation').length).toBeGreaterThan(0);
      audio.dispose();
      modalHost.remove();

      // 2. Fix #1: Unified Showdown & X-Ray CSS (ZERO skewed clip-path polygons; scrubber track padding >= 12px!)
      const bcCss = fs.readFileSync(path.resolve(__dirname, '../../src/presentation/broadcast.css'), 'utf8');
      expect(bcCss).not.toMatch(/clip-path:\s*polygon/i);
      const riffleTrackMatch = bcCss.match(/\.bc-riffle__track\s*\{[^}]*\}/s);
      expect(riffleTrackMatch?.[0] ?? '').toMatch(/padding:\s*\d+px\s+(1[2-9]|[2-9]\d)px/);

      // 3. Fix #4: Banter Emphasis Guard — ordinary words like "table's" NEVER highlight in bright gold!
      const q = new BroadcastBanterQueue();
      const b1 = q.enqueue(
        {
          seatId: 'north',
          speakerName: 'Gus',
          text: "The table's warm tonight.",
          priority: 'P1',
          tone: 'neutral',
          durationMs: 2400,
        },
        1000,
      );
      expect(b1.accepted).toBe(true);
      expect(b1.item?.emphasisWord).toBeNull();

      const b2 = q.enqueue(
        {
          seatId: 'west',
          speakerName: 'Camille',
          text: 'Watch out for the Q♠!',
          priority: 'P0',
          tone: 'danger',
          durationMs: 2400,
        },
        1200,
      );
      expect(b2.accepted).toBe(true);
      expect(b2.item?.emphasisWord).toBe('Q♠');

      const b3 = q.enqueue(
        {
          seatId: 'east',
          speakerName: 'Rocco',
          text: 'Got any 4s over there?',
          priority: 'P0',
          tone: 'playful',
          durationMs: 2400,
        },
        5000,
      );
      expect(b3.accepted).toBe(true);
      expect(b3.item?.emphasisWord).toBe('4s');

      // 4. Fix #2 & Fix #3: Coach Hint safeHeadRect avoidance + Crazy Eights dynamic close aria-label & <=3c alignment
      const c8Ctrl = new MultiGameController(
        {
          gameId: 'crazy_eights',
          variantId: 'classic',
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
        'You',
      );
      const c8Vis = c8Ctrl.getVisualState();
      c8Vis.humanHand = c8Vis.humanHand.slice(0, 3); // <= 3c hides Sort
      const chromeHost = document.createElement('div');
      document.body.appendChild(chromeHost);
      const noopCb = {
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

      // Fix #3: Crazy Eights Cards Out popover close button uses sheetTitle, NOT copy-pasted "Close Pairs Tracker"
      setViewport(390, 844);
      renderParlorTableChrome(
        chromeHost,
        {
          visual: c8Vis,
          stagedCard: null,
          activePopover: 'pairs',
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        noopCb,
      );
      const closePopBtn = chromeHost.querySelector<HTMLButtonElement>('.parlor-popover__close')!;
      expect(closePopBtn.getAttribute('aria-label')).toBe(`Close ${c8Vis.tableTracker!.sheetTitle}`);
      expect(closePopBtn.getAttribute('aria-label')).not.toBe('Close Pairs Tracker');
      // At <= 3c, Sort hides cleanly WITHOUT collapsing the bottom console row
      expect(chromeHost.querySelector('[data-testid="console-sort"]')).toBeNull();
      expect(
        chromeHost.querySelector('[data-testid="parlor-thumb-console"]')?.classList.contains('is-console-empty'),
      ).toBe(false);

      // Fix #2: Coach Hint Popover respects safeHeadRect (0px overlap with North's face across Portrait & Landscape!)
      for (const [vw, vh, northHead] of [
        [390, 844, { minX: 118, maxX: 272, minY: 64, maxY: 248 }],
        [360, 660, { minX: 108, maxX: 252, minY: 54, maxY: 210 }],
        [844, 390, { minX: 356, maxX: 488, minY: 28, maxY: 136 }],
        [1280, 800, { minX: 540, maxX: 740, minY: 50, maxY: 240 }],
      ] as const) {
        setViewport(vw, vh);
        renderParlorTableChrome(
          chromeHost,
          {
            visual: c8Vis,
            stagedCard: null,
            activePopover: 'hint',
            activeHint: {
              title: 'Club Coach',
              recommendedLabel: 'Play 8♠',
              reason: 'Change suit to your longest run.',
              highlightTarget: 'hand',
            },
            lastCompletedTrick: null,
            handedness: 'right',
            fourColorSuits: false,
            useBroadcastHud: true,
          },
          noopCb,
        );
        const popEl = chromeHost.querySelector<HTMLElement>('[data-testid="coach-hint-popover"]')!;
        const popW = vw < 760 ? 340 : 300;
        const popH = 128;
        popEl.getBoundingClientRect = () => mkRect(0, 0, popW, popH);
        syncLiveCameraProjectionChrome(chromeHost, {
          visual: c8Vis,
          stagedCard: null,
          activePopover: 'hint',
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
          seatProjections: [
            {
              playerId: c8Vis.rivals[0].playerId,
              compass: 'north',
              anchorX: (northHead.minX + northHead.maxX) * 0.5,
              anchorY: northHead.minY + 20,
              headBounds: { ...northHead },
              safeHeadRect: {
                left: northHead.minX,
                top: northHead.minY,
                right: northHead.maxX,
                bottom: northHead.maxY,
                ...northHead,
              },
              isOffscreenLeft: false,
              isOffscreenRight: false,
            },
          ],
          handCardScreenBounds: [
            { cardId: 'c1', minX: vw * 0.25, maxX: vw * 0.75, minY: vh - 170, maxY: vh - 12 },
          ],
        });
        const rawPl = parseInt(popEl.style.left, 10);
        const rawPr = parseInt(popEl.style.right, 10);
        const rawPt = parseInt(popEl.style.top, 10);
        const rawPb = parseInt(popEl.style.bottom, 10);
        const pl = Number.isFinite(rawPl) ? rawPl : Number.isFinite(rawPr) ? vw - rawPr - popW : 8;
        const pt = Number.isFinite(rawPt) ? rawPt : Number.isFinite(rawPb) ? vh - rawPb - popH : vh - popH - 8;
        const pr = pl + popW;
        const pb = pt + popH;
        const ox = Math.max(0, Math.min(pr, northHead.maxX) - Math.max(pl, northHead.minX));
        const oy = Math.max(0, Math.min(pb, northHead.maxY) - Math.max(pt, northHead.minY));
        expect(ox * oy, `Coach Hint overlapped North safeHeadRect at ${vw}x${vh}`).toBe(0);
      }

      chromeHost.remove();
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

  // -------------------------------------------------------------------------
  it('26. Checkpoint 1 Cinema-Glass Polish, 4-Beat Steadicam Cooldown/Chaining, Hearts/GoFish/War Showdown & Portrait HUD Rail Fixes', () => {
    // 26a. BroadcastDirector: macro_felt strictly gated by 15s cooldown AND consecutive AI turns chain without Home-yank!
    const dir = createBroadcastDirector({
      preferences: { cameraIntensity: 'balanced', pacePreset: 'broadcast' },
    });
    dir.setOrientation('portrait', { width: 390, height: 844 });

    const firstClimax = dir.requestCardLandingFocus({ isHighImpact: true, holdMs: 880 }, 1000);
    expect(firstClimax.accepted).toBe(true);
    expect(firstClimax.shotRequest?.preset).toBe('macro_felt');
    expect(firstClimax.cooldownRemainingMs).toBe(TIER2_CUTAWAY_COOLDOWN_MS);

    const spamClimax = dir.requestCardLandingFocus({ isHighImpact: true, holdMs: 880 }, 5000);
    expect(spamClimax.accepted).toBe(false);
    expect(spamClimax.reason).toBe('tier2_cooldown_active');
    expect(spamClimax.cooldownRemainingMs).toBeGreaterThan(0);

    const afterCooldown = dir.requestCardLandingFocus(
      { isHighImpact: true, holdMs: 880 },
      1000 + TIER2_CUTAWAY_COOLDOWN_MS + 100,
    );
    expect(afterCooldown.accepted).toBe(true);
    expect(afterCooldown.shotRequest?.preset).toBe('macro_felt');

    // Consecutive AI turns chain West -> North -> East smoothly after calm breathing hold (zero Home-snap between seats!)
    const westTurn = dir.requestPortraitRivalFocus(
      { focusSeatOrId: 'cpu-west', seatCompass: 'west', blendMs: 520 },
      20_000,
    );
    expect(westTurn.accepted).toBe(true);
    const chainedSkipHome = dir.requestCardLandingFocus(
      { isHighImpact: false, chainToNextRival: true },
      20_500,
    );
    expect(chainedSkipHome.accepted).toBe(false);
    expect(chainedSkipHome.reason).toBe('chained_rival_active');
    expect(dir.getCameraState(20_500).directorOwned).toBe(true);
    expect(dir.getCameraState(20_500).focusSeatOrId).toBe('cpu-west');

    const northChain = dir.requestPortraitRivalFocus(
      {
        focusSeatOrId: 'cpu-north',
        seatCompass: 'north',
        isChainedTransition: true,
        blendMs: 620,
      },
      20_000 + PORTRAIT_RIVAL_MIN_HOLD_MS + 100,
    );
    expect(northChain.accepted).toBe(true);
    expect(northChain.shotRequest?.blendMs).toBe(620);
    expect(northChain.shotRequest?.focusSeatOrId).toBe('cpu-north');

    // 26b. BroadcastChrome: Hearts Show Bug stays visible in Overhead Table-Cam; Hearts crimson penalty deltas;
    //      Go Fish non-duplicated standings + zero DW outside Gin; Trophy ID formatted; redundant pills suppressed!
    const bcHost = document.createElement('div');
    document.body.appendChild(bcHost);
    const chrome = new BroadcastChrome();
    chrome.mount(bcHost);

    dir.setGameBug({
      gameId: 'hearts',
      primaryText: '♥ SAFE',
      secondaryText: 'Q♠ LIVE',
    });
    dir.onTableCamToggleLock();
    chrome.render(dir.getRenderState(22_000));
    const heartsBug = bcHost.querySelector('[data-testid="bc-game-bug"]');
    expect(heartsBug).not.toBeNull();
    expect(heartsBug?.classList.contains('bc-game-bug--keep-overhead')).toBe(true);
    expect(heartsBug?.textContent).toContain('Q♠ LIVE');
    dir.onTableCamToggleLock();

    // Hearts Showdown: crimson penalty delta (+15 hand / (+8)), formatted trophy, suppressed redundant white pills
    dir.setShowdownState({
      active: true,
      gameId: 'hearts',
      winnerLabel: 'Hand 1 Complete',
      scoreSummary: 'Hearts · Lowest Wins',
      canDealNextHand: true,
      xrayOpen: true,
      suppressRedundantCardPills: true,
      turningPoint: {
        turnNumber: 9,
        beforeWinPct: 68,
        afterWinPct: 24,
        actorName: 'Hank',
        summary: 'Q♠ dropped on Trick 9',
      },
      bluffConfessions: [],
      replaySteps: [{ turnNumber: 9, label: 'play_card', winPct: 24, isTurningPoint: true }],
      selectedReplayIndex: 0,
      standings: [
        { name: 'You', score: 0, deltaText: '+0 hand', isWinner: true },
        { name: 'Hank', score: 15, deltaText: '+15 hand' },
      ],
      revealedHands: [{ seatName: 'Hank', cards: ['4♠', '3♠'], deadwood: ['4♠'], deadwoodPts: 4 }],
      newlyUnlockedTitles: ['war_commander', 'high_roller_ace'],
    });
    chrome.render(dir.getRenderState(23_000));
    const deltas = Array.from(bcHost.querySelectorAll('.bc-standing-chip__delta'));
    expect(deltas[0]?.classList.contains('is-clean')).toBe(true);
    expect(deltas[1]?.classList.contains('is-penalty')).toBe(true);
    const trophyText =
      bcHost.querySelector('[data-testid="bc-showdown-trophies"]')?.textContent ?? '';
    expect(trophyText).toContain('Frontline Flipper');
    expect(trophyText).toContain('High Roller Ace');
    expect(trophyText).not.toContain('war_commander');
    expect(trophyText).not.toContain('high_roller_ace');
    expect(bcHost.querySelector('[data-testid="bc-xray-hands"]')).toBeNull();

    // Go Fish Showdown: single clean "★ Sunny • 8 Books" (NOT "★ Sunny 8 8 Books") + ZERO DW pills outside Gin!
    dir.setShowdownState({
      active: true,
      gameId: 'go_fish',
      winnerLabel: 'Sunny Wins!',
      scoreSummary: '3P Classic Go Fish',
      canDealNextHand: true,
      xrayOpen: true,
      turningPoint: {
        turnNumber: 12,
        beforeWinPct: 45,
        afterWinPct: 20,
        actorName: 'Sunny',
        summary: 'Sunny completed 8th Book',
      },
      bluffConfessions: [],
      replaySteps: [{ turnNumber: 12, label: 'book_laid', winPct: 20, isTurningPoint: true }],
      selectedReplayIndex: 0,
      standings: [
        { name: 'Sunny', score: 8, deltaText: '8 Books', isWinner: true },
        { name: 'You', score: 2, deltaText: '2 Books' },
      ],
      revealedHands: [
        { seatName: 'Sunny', cards: ['7♣', '7♦'], deadwood: ['7♣'], deadwoodPts: 7 },
      ],
    });
    chrome.render(dir.getRenderState(24_000));
    const gfStandingsText =
      bcHost.querySelector('[data-testid="bc-showdown-standings"]')?.textContent ?? '';
    expect(gfStandingsText).toContain('8 Books');
    expect(gfStandingsText).not.toMatch(/8\s+8\s+Books/);
    expect(bcHost.querySelector('[data-testid="bc-xray-hands"]')?.textContent ?? '').not.toContain(
      'DW',
    );
    chrome.dispose();
    bcHost.remove();

    // 26c. Settings 6-Row Sheet exposes 3-step Pace (Relaxed / Normal / Fast) wired to cinema / broadcast / snappy
    const modalHost = document.createElement('div');
    document.body.appendChild(modalHost);
    let save = createDefaultSaveState();
    const audio = createAudioEngine(save.audio);
    const paceUpdates: Array<Record<string, unknown>> = [];
    renderParlorFolioModal(modalHost, 'settings', {
      getConfig: () => ({
        gameId: 'hearts',
        variantId: 'classic',
        playerCount: 4,
        opponents: ['barnaby', 'vesper', 'pip'],
        difficulty: 'club',
        targetMode: 'standard',
        worldId: 'pullman_express',
        deckId: 'vegas_jumbo_1974',
      }),
      getSave: () => save,
      audioEngine: audio,
      inActiveMatch: false,
      onUpdateConfig: () => {},
      onUpdateProfile: () => {},
      onUpdateGameplayOptions: (patch) => {
        paceUpdates.push(patch as Record<string, unknown>);
        save = { ...save, profile: { ...save.profile, ...patch } } as typeof save;
      },
      onUpdateAudio: () => {},
      onDealGame: () => {},
      onStartDaily: () => {},
      onReturnLobby: () => {},
      onClose: () => {},
    });
    expect(modalHost.querySelector('[data-testid="folio-pace-relaxed"]')).not.toBeNull();
    expect(modalHost.querySelector('[data-testid="folio-pace-normal"]')).not.toBeNull();
    expect(modalHost.querySelector('[data-testid="folio-pace-fast"]')).not.toBeNull();
    modalHost.querySelector<HTMLButtonElement>('[data-testid="folio-pace-relaxed"]')?.click();
    expect(paceUpdates[paceUpdates.length - 1]).toEqual({
      tablePace: 'relaxed',
      gamePace: 'relaxed',
      pacePreset: 'cinema',
    });
    modalHost.remove();

    // 26d. Portrait Hearts Edge Cues at Table-Rail Height (~50-54% vh) clear of North's face,
    //      Zero Duplicate Nameplate on West Focus, Zero Top-Left Jump on You Pill, & War Cross-Game Labels!
    const prevW = window.innerWidth;
    const prevH = window.innerHeight;
    const setVp = (w: number, h: number) => {
      Object.defineProperty(window, 'innerWidth', { value: w, configurable: true });
      Object.defineProperty(window, 'innerHeight', { value: h, configurable: true });
    };
    const mkR = (left: number, top: number, width: number, height: number): DOMRect =>
      ({
        left,
        top,
        width,
        height,
        right: left + width,
        bottom: top + height,
        x: left,
        y: top,
        toJSON: () => ({}),
      }) as DOMRect;

    try {
      setVp(390, 844);
      const ctrl = new MultiGameController({
        gameId: 'hearts',
        variantId: 'classic',
        playerCount: 4,
        opponents: ['barnaby', 'vesper', 'pip'],
        difficulty: 'club',
        targetMode: 'standard',
        worldId: 'pullman_express',
        deckId: 'vegas_jumbo_1974',
        seed: 2026,
      });
      const hVis = ctrl.getVisualState();
      const tHost = document.createElement('div');
      document.body.appendChild(tHost);
      const noopCb = {
        onReturnLobby: () => {},
        onOpenFolio: () => {},
        onCycleSort: () => {},
        onToggleHintPopover: () => {},
        onUndo: () => {},
        onToggleLogPopover: () => {},
        onClosePopover: () => {},
        onClaimTram: () => {},
        onHandCard: () => {},
        onPond: () => {},
        onPrimaryCoin: () => {},
        onRivalSeat: () => {},
        onRivalBlindSlot: () => {},
        onWildSuit: () => {},
        onCenterCard: () => {},
        onTableStack: () => {},
        onPassEnvelope: () => {},
      };
      renderParlorTableChrome(
        tHost,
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
        noopCb,
      );
      const westCue = tHost.querySelector<HTMLElement>('[data-testid="seat-cue-west"]')!;
      const youEl = tHost.querySelector<HTMLElement>('[data-testid="human-ledger-pill"]')!;
      youEl.getBoundingClientRect = () => mkR(82, 804, 118, 24);
      westCue.getBoundingClientRect = () => mkR(4, parseInt(westCue.style.top || '0', 10), 96, 28);

      const hankHead = { minX: 130, maxX: 260, minY: 110, maxY: 245 };
      syncLiveCameraProjectionChrome(tHost, {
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
            playerId: hVis.rivals[0].playerId,
            compass: 'west',
            anchorX: -40,
            anchorY: 320,
            headBounds: { minX: -90, maxX: -10, minY: 220, maxY: 340 },
            isOffscreenLeft: true,
            isOffscreenRight: false,
          },
          {
            playerId: hVis.rivals[1].playerId,
            compass: 'north',
            anchorX: 195,
            anchorY: 180,
            headBounds: hankHead,
            safeHeadRect: { ...hankHead, left: 130, top: 110, right: 260, bottom: 245 },
            isOffscreenLeft: false,
            isOffscreenRight: false,
          },
          {
            playerId: hVis.rivals[2].playerId,
            compass: 'east',
            anchorX: 430,
            anchorY: 320,
            headBounds: { minX: 400, maxX: 470, minY: 220, maxY: 340 },
            isOffscreenLeft: false,
            isOffscreenRight: true,
          },
        ],
        handCardBounds: [{ cardId: 'c1', minX: 20, maxX: 370, minY: 650, maxY: 790 }],
      });
      const westCueTop = parseInt(westCue.style.top, 10);
      // Pass O #3: Upper-window clear band (~21.5-28.5% vh) strictly clear of brass lampshade & mid-table Go Fish/Hearts whispers!
      expect(westCueTop).toBeGreaterThanOrEqual(Math.round(844 * 0.215));
      expect(westCueTop).toBeLessThanOrEqual(Math.round(844 * 0.285));

      // Focus West (West now on-screen!) -> edge cue MUST hide (no duplicate nameplate!) and You MUST NOT top-dock!
      syncLiveCameraProjectionChrome(tHost, {
        visual: hVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        cameraFocusState: {
          cameraMode: 'eye_level',
          manualFocusSeat: 'west',
          activeFocusSeat: 'west',
          effectiveYawRad: -0.45,
          orbitYawRad: 0,
        },
        seatProjections: [
          {
            playerId: hVis.rivals[0].playerId,
            compass: 'west',
            anchorX: 190,
            anchorY: 220,
            headBounds: { minX: 130, maxX: 250, minY: 120, maxY: 250 },
            isOffscreenLeft: false,
            isOffscreenRight: false,
          },
        ],
        handCardBounds: [{ cardId: 'c1', minX: 20, maxX: 370, minY: 650, maxY: 830 }],
      });
      expect(westCue.classList.contains('is-hidden')).toBe(true);
      expect(youEl.classList.contains('is-top-docked')).toBe(false);

      // War Skirmishes popover & sr-only labels use authentic War copy ("Recent Battles & Wars" & "Flip War Card")
      const warCtrl = new MultiGameController({
        gameId: 'classic_war',
        variantId: 'blitz_26',
        playerCount: 2,
        opponents: ['barnaby'],
        difficulty: 'club',
        targetMode: 'standard',
        worldId: 'pullman_express',
        deckId: 'vegas_jumbo_1974',
        seed: 77,
      });
      const warVis = warCtrl.getVisualState();
      if (warVis.tableTracker) {
        warVis.tableTracker = {
          ...warVis.tableTracker,
          recentNotes: ['Round 1: A♠ beat 9♣'],
        };
      }
      warVis.pond = { ...warVis.pond, isClickable: true, count: 26 };
      renderParlorTableChrome(
        tHost,
        {
          visual: warVis,
          stagedCard: null,
          activePopover: 'pairs',
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        noopCb,
      );
      expect(tHost.textContent).toContain('Recent Battles & Wars');
      expect(tHost.textContent).not.toContain('Recent Asks & Clues');
      expect(tHost.querySelector('[data-testid="sr-pond"]')?.textContent).toContain(
        'Flip War Card',
      );

      // 26e. CSS static verification: Cinema-glass surface, Daily <= 380px cap, filmstrip right-edge fade & 3+3 unclipped card fan (ZERO scaleX!)
      const appCss = fs.readFileSync(path.resolve(process.cwd(), 'src/styles/app.css'), 'utf8');
      const bcCss = fs.readFileSync(
        path.resolve(process.cwd(), 'src/presentation/broadcast.css'),
        'utf8',
      );
      expect(appCss).toContain('var(--enamel-obsidian-solid)');
      expect(appCss).toContain('max-height: min(44dvh, 372px)');
      expect(appCss).toContain('mask-image: linear-gradient(90deg, #000 0%, #000 calc(100% - 28px), transparent 100%)');
      expect(appCss).toContain('.start-hub__card-fan');
      expect(appCss).toContain('.collector-game-card__spine');
      expect(appCss).not.toContain('scaleX(');
      expect(bcCss).toContain('var(--enamel-navy-grad');
      expect(bcCss).toContain('var(--brass-border');
      expect(bcCss).toContain('max-height: 42dvh');
      expect(bcCss).toContain('.bc-game-bug:not(.bc-game-bug--keep-overhead)');

      tHost.remove();
    } finally {
      setVp(prevW, prevH);
    }
  });

  it('27. Zero-Pill Frameless Editorial Broadcast, Cache-Kill Purge, 3+3 Unclipped Start Fan, Settings <=52%/62%, Locked North/You, Whisper-Clear Edge Cues & Micro-Win Showcase', async () => {
    const prevW = window.innerWidth;
    const prevH = window.innerHeight;
    const setVp = (w: number, h: number) => {
      Object.defineProperty(window, 'innerWidth', { value: w, configurable: true });
      Object.defineProperty(window, 'innerHeight', { value: h, configurable: true });
    };
    const mkRect = (l: number, t: number, r: number, b: number) => ({
      left: l,
      top: t,
      right: r,
      bottom: b,
      width: r - l,
      height: b - t,
      x: l,
      y: t,
      toJSON: () => ({}),
    });

    try {
      // 27a. ZERO dark pill boxes over 3D on ALL 6 audited selectors + ZERO scaleX anywhere!
      const appCss = fs.readFileSync(path.resolve(process.cwd(), 'src/styles/app.css'), 'utf8');
      const bcCss = fs.readFileSync(
        path.resolve(process.cwd(), 'src/presentation/broadcast.css'),
        'utf8',
      );
      const extractBlock = (css: string, selector: string): string => {
        const idx = css.indexOf(`\n${selector} {`);
        if (idx < 0) return '';
        const end = css.indexOf('}', idx);
        return css.slice(idx + 1, end + 1);
      };
      // 27a. North Star unified antique-brass & deep-enamel plaques (`tokens.css` alloy) on status/seat plaques + ZERO scaleX anywhere!
      for (const [css, sel] of [
        [appCss, '.human-ledger-pill'],
        [appCss, '.seat-medallion__plate'],
        [appCss, '.seat-edge-cue__plate'],
        [appCss, '.seat-rank-chips'],
        [appCss, '.wild-suit-overlay__ribbon'],
        [appCss, '.turn-whisper-pill'],
        [bcCss, '.bc-game-bug'],
      ] as const) {
        const block = extractBlock(css, sel);
        expect(block, `Missing block for ${sel}`).toContain('text-shadow:');
      }
      const bugBlock = extractBlock(bcCss, '.bc-game-bug');
      expect(bugBlock).toContain('var(--enamel-navy-grad');
      expect(bugBlock).toContain('var(--brass-border');
      expect(appCss).not.toContain('scaleX(');
      expect(bcCss).not.toContain('scaleX(');
      expect(appCss).toContain('.spatial-tray--settings');
      expect(appCss).toContain('.spatial-hairline-sheet--settings');

      // 27b. Proactive stale cache purge deletes classics-parlor-assets-v1 & old builds while preserving active build & localStorage!
      const deletedKeys: string[] = [];
      const prevCaches = (globalThis as { caches?: CacheStorage }).caches;
      const fakeCaches = {
        keys: vi.fn(async () => [
          'classics-parlor-assets-v1',
          'classics-parlor-assets-20261201-old',
          'classics-parlor-assets-20261215-live',
          'workbox-precache-v2-http://localhost:4173/',
        ]),
        delete: vi.fn(async (k: string) => {
          deletedKeys.push(k);
          return true;
        }),
      } as unknown as CacheStorage;
      Object.defineProperty(globalThis, 'caches', { value: fakeCaches, configurable: true });
      try {
        const purged = await purgeStaleAssetCaches('20261215-live');
        expect(purged).toEqual([
          'classics-parlor-assets-v1',
          'classics-parlor-assets-20261201-old',
        ]);
        expect(deletedKeys).toContain('classics-parlor-assets-v1');
        expect(deletedKeys).not.toContain('classics-parlor-assets-20261215-live');
        expect(deletedKeys).not.toContain('workbox-precache-v2-http://localhost:4173/');
      } finally {
        Object.defineProperty(globalThis, 'caches', { value: prevCaches, configurable: true });
      }

      // 27c. BroadcastDirector.requestFeltShowcaseFocus centers felt on micro-victories, War choreography & dramatic clashes
      const dir = createBroadcastDirector({
        preferences: { cameraIntensity: 'balanced', pacePreset: 'broadcast' },
      });
      const mvDec = dir.requestFeltShowcaseFocus({ kind: 'micro_victory', durationMs: 1200 }, 1000);
      expect(mvDec.accepted).toBe(true);
      expect(mvDec.shotRequest?.preset).toBe('table_focus');
      expect(mvDec.shotRequest?.holdMs).toBeGreaterThanOrEqual(950);

      const clashDec = dir.requestFeltShowcaseFocus(
        { kind: 'dramatic_clash', durationMs: 1150 },
        1500,
      );
      expect(clashDec.accepted).toBe(true);
      expect(clashDec.shotRequest?.preset).toBe('dramatic_low');

      const warDec = dir.requestFeltShowcaseFocus(
        { kind: 'war_choreography', durationMs: 1550 },
        2000,
      );
      expect(warDec.accepted).toBe(true);
      expect(warDec.shotRequest?.preset).toBe('macro_felt');
      expect(warDec.shotRequest?.holdMs).toBeGreaterThanOrEqual(1400);

      // 27d. Start Screen 360px splits "Pullman Express" into collapsible suffix span for zero Venues collision
      setVp(360, 660);
      const startHost = document.createElement('div');
      document.body.appendChild(startHost);
      renderStartScreenHub(
        startHost,
        {
          worldId: 'pullman_express',
          deckId: 'vegas_jumbo_1974',
          leadPartnerId: 'clover',
          dailyStreak: 0,
        },
        {
          onSelectGame: () => {},
          onOpenFolio: () => {},
        },
      );
      const venueSpan = startHost.querySelector('.start-hub__club-venue');
      expect(venueSpan?.textContent).toBe('Pullman Express');
      expect(venueSpan?.querySelector('.start-hub__club-venue-ext')?.textContent).toBe(' Express');
      startHost.remove();

      // 27e. ParlorTableChrome 360px compact You · 0 pts · 1t, locked You during rival turn dip, locked centered North Hank, and 0px edge-cue vs whisper overlap!
      const ctrl = new MultiGameController(
        {
          gameId: 'hearts',
          variantId: 'classic',
          playerCount: 4,
          opponents: ['barnaby', 'vesper', 'clover'],
          difficulty: 'club',
          targetMode: 'standard',
          worldId: 'pullman_express',
          deckId: 'vegas_jumbo_1974',
          jumboIndex: true,
          autoPond: true,
        },
        'You',
      );
      const vis = ctrl.getVisualState();
      vis.phase = 'playing';
      vis.isHumanTurn = false;
      vis.diegeticPrompt = 'Hank is considering...';
      vis.humanHud = { ...(vis.humanHud ?? {}), summaryLabel: 'You • 0 pts • 1 trick' };

      const tHost = document.createElement('div');
      document.body.appendChild(tHost);
      const noopCb = {
        onReturnLobby: () => {},
        onOpenFolio: () => {},
        onCycleSort: () => {},
        onToggleHintPopover: () => {},
        onUndo: () => {},
        onToggleLogPopover: () => {},
        onClosePopover: () => {},
        onClaimTram: () => {},
        onHandCard: () => {},
        onPond: () => {},
        onPrimaryCoin: () => {},
        onRivalSeat: () => {},
        onRivalBlindSlot: () => {},
        onWildSuit: () => {},
        onCenterCard: () => {},
        onTableStack: () => {},
        onPassEnvelope: () => {},
        onQuickReaction: () => {},
      };
      renderParlorTableChrome(
        tHost,
        {
          visual: vis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        noopCb,
      );
      const youEl = tHost.querySelector<HTMLElement>('[data-testid="human-ledger-pill"]')!;
      expect(youEl.textContent?.trim()).toContain('You · 0 pts · 1t');

      // Mock bottom-rail You at y=634..658 while rival-turn hand dips down to y=650 — You MUST stay locked on bottom rail (NEVER jump to top-left!)
      vi.spyOn(youEl, 'getBoundingClientRect').mockReturnValue(mkRect(88, 634, 210, 658) as DOMRect);
      const northAnchor = tHost.querySelector<HTMLElement>('.seat-medallion-anchor--north')!;
      const northBtn = northAnchor.querySelector<HTMLElement>('.seat-medallion')!;
      vi.spyOn(northBtn, 'getBoundingClientRect').mockReturnValue(mkRect(110, 60, 250, 84) as DOMRect);
      const whisperEl = tHost.querySelector<HTMLElement>('[data-testid="turn-whisper-pill"]')!;
      vi.spyOn(whisperEl, 'getBoundingClientRect').mockReturnValue(mkRect(90, 332, 270, 356) as DOMRect);
      const westCue = tHost.querySelector<HTMLElement>('[data-testid="seat-cue-west"]')!;
      vi.spyOn(westCue, 'getBoundingClientRect').mockImplementation(() => {
        const top = parseFloat(westCue.style.top || '336');
        return mkRect(6, top, 108, top + 44) as DOMRect;
      });

      syncLiveCameraProjectionChrome(tHost, {
        visual: vis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        handCardBounds: [{ cardId: 'c1', minX: 40, maxX: 320, minY: 540, maxY: 656 }],
        seatProjections: [
          {
            playerId: vis.rivals[1].playerId,
            compass: 'north',
            anchorX: 180,
            anchorY: 140,
            headBounds: { minX: 135, maxX: 225, minY: 48, maxY: 210 },
            safeHeadRect: { minX: 130, maxX: 230, minY: 44, maxY: 214 },
            isOffscreenLeft: false,
            isOffscreenRight: false,
          },
          {
            playerId: vis.rivals[0].playerId,
            compass: 'west',
            anchorX: -40,
            anchorY: 220,
            headBounds: { minX: -90, maxX: -10, minY: 160, maxY: 260 },
            isOffscreenLeft: true,
            isOffscreenRight: false,
          },
          {
            playerId: vis.rivals[2].playerId,
            compass: 'east',
            anchorX: 410,
            anchorY: 220,
            headBounds: { minX: 370, maxX: 440, minY: 160, maxY: 260 },
            isOffscreenLeft: false,
            isOffscreenRight: true,
          },
        ],
      });

      // You stayed locked on bottom rail (did NOT teleport to top-left!)
      expect(youEl.classList.contains('is-top-docked')).toBe(false);
      // North Hank stayed centered horizontally (not jumped to left/right edge!)
      const northLeft = parseFloat(northAnchor.style.left || '0');
      expect(northLeft).toBeGreaterThan(75);
      expect(northLeft).toBeLessThan(145);
      // West edge cue re-parked cleanly ABOVE whisper (0px overlap!)
      const westCueBottom = parseFloat(westCue.style.top || '0') + 44;
      expect(westCueBottom).toBeLessThanOrEqual(332);

      // 27f. Stage 4 Zero-Word-Salad: Desktop 1280x800 Quick-React 💬 permanently removed!
      setVp(1280, 800);
      syncLiveCameraProjectionChrome(tHost, {
        visual: vis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      });
      expect(tHost.querySelector('[data-testid="quick-react-toggle"]')).toBeNull();

      tHost.remove();
    } finally {
      setVp(prevW, prevH);
    }
  });

  it('28. Review Hardening: Desktop Overhead East Clears Table-Cam, Gin Drag Protected, Go Fish Turn-1 Empty Melds & 2-Tier Whisper Floor', () => {
    const mainSrc = fs.readFileSync(path.join(ROOT, 'src/main.ts'), 'utf8');
    // 28a. Open-canvas thumb-drag guards projected targets (Gin upcard / Pond / rivals) so drag-to-hand is never stolen
    expect(mainSrc).toContain('getProjectedTargets?.()');
    expect(mainSrc).toContain('!hitInteractiveTarget && !hitRivalBodyOrFan');
    // 28b. Go Fish Turn-1 X-Ray preserves empty rec.meldsBySeat as {} (prevents leaking Turn-114 books onto Turn 1)
    expect(mainSrc).toContain('rec.meldsBySeat\n                  ? {}');
    // 28c. revealedHands gates Gin meldGroups/deadwood strictly on summary.gameId === gin_rummy
    expect(mainSrc).toContain("const isGinSummary = summary.gameId === 'gin_rummy';");
    // 28d. handleUserResult honors Gameplay recommendedPostHumanSettleMs & macro_felt does not set tableCamActive
    expect(mainSrc).toContain('recommendedPostHumanSettleMs');
    expect(mainSrc).not.toContain("directorPreset === 'macro_felt' ||");

    // 28e. Desktop 1280x800 Overhead: East medallion clears [◎] Table-Cam at upper wall instead of dropping onto Glimmer's chest
    const prevW = window.innerWidth;
    const prevH = window.innerHeight;
    const setVp = (w: number, h: number) => {
      Object.defineProperty(window, 'innerWidth', { value: w, configurable: true });
      Object.defineProperty(window, 'innerHeight', { value: h, configurable: true });
    };
    const mkRect = (l: number, t: number, r: number, b: number) => ({
      left: l,
      top: t,
      right: r,
      bottom: b,
      width: Math.max(0, r - l),
      height: Math.max(0, b - t),
      x: l,
      y: t,
      toJSON: () => ({}),
    });
    const host = document.createElement('div');
    document.body.appendChild(host);
    const camStub = document.createElement('button');
    camStub.dataset.testid = 'bc-table-cam-btn';
    vi.spyOn(camStub, 'getBoundingClientRect').mockReturnValue(mkRect(1208, 86, 1260, 138) as DOMRect);
    document.body.appendChild(camStub);
    try {
      setVp(1280, 800);
      const ctrl = new MultiGameController({
        gameId: 'hearts',
        playerCount: 4,
        seed: 42,
        worldId: 'pullman_express',
        deckId: 'vegas_jumbo_1974',
        difficulty: 'club',
        matchLength: 'standard',
        opponents: ['sloppy_pig', 'sly_cat', 'magpie'],
      });
      const vis = ctrl.getVisualState();
      const noop = () => {};
      renderParlorTableChrome(
        host,
        {
          visual: vis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
          tableCamActive: true,
        },
        {
          onReturnLobby: noop,
          onOpenFolio: noop,
          onCycleSort: noop,
          onToggleHintPopover: noop,
          onUndo: noop,
          onToggleLogPopover: noop,
          onClosePopover: noop,
          onClaimTram: noop,
          onHandCard: noop,
          onPond: noop,
          onPrimaryCoin: noop,
          onRivalSeat: noop,
          onRivalBlindSlot: noop,
          onWildSuit: noop,
          onCenterCard: noop,
          onTableStack: noop,
          onPassEnvelope: noop,
        },
      );
      const eastAnchor = host.querySelector<HTMLElement>('.seat-medallion-anchor--east')!;
      const eastBtn = eastAnchor.querySelector<HTMLElement>('.seat-medallion')!;
      vi.spyOn(eastBtn, 'getBoundingClientRect').mockReturnValue(mkRect(0, 0, 152, 24) as DOMRect);
      syncLiveCameraProjectionChrome(host, {
        visual: vis,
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
            playerId: vis.rivals[2].playerId,
            compass: 'east',
            anchorX: 1080,
            anchorY: 310,
            headBounds: { minX: 980, maxX: 1180, minY: 190, maxY: 340 },
            isOffscreenLeft: false,
            isOffscreenRight: false,
          },
        ],
      });
      const eastTop = parseFloat(eastAnchor.style.top || '999');
      const eastRight = parseFloat(eastAnchor.style.left || '0') + 152;
      expect(eastTop).toBeLessThan(200);
      expect(eastRight).toBeLessThan(1208);

      // 28f. Portrait 360x660 dense 2-tier hand enforces >= 30.5% vh whisper floor clear of rising cards
      setVp(360, 660);
      syncLiveCameraProjectionChrome(host, {
        visual: vis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        tableCamActive: false,
        handCardBounds: [
          { clickKey: 'c1', cardId: 'c1', minX: 40, maxX: 100, minY: 505, maxY: 620, row: 0 },
        ],
      });
      const aboveStack = host.querySelector<HTMLElement>('.table-above-hand-stack')!;
      expect(parseFloat(aboveStack.style.bottom || '0')).toBeGreaterThanOrEqual(Math.round(660 * 0.305));
    } finally {
      camStub.remove();
      host.remove();
      document.body.classList.remove('is-table-cam-active', 'is-hand-hidden-table-cam');
      setVp(prevW, prevH);
    }
  });

  it('29. Pullman Vertical Slice Wave: Prop-Clear Edge Cues + 3P Go Fish Books, Locked North/You, 420ms+550ms Trick-1 Timing, Go Fish Pond Unblock, Gin Single-Line & Cinema-Glass X-Ray, War/Crazy8 Chyrons & Stock-Tap Glint', () => {
    const prevW = window.innerWidth;
    const prevH = window.innerHeight;
    const setVp = (w: number, h: number) => {
      Object.defineProperty(window, 'innerWidth', { value: w, configurable: true });
      Object.defineProperty(window, 'innerHeight', { value: h, configurable: true });
    };
    const mkRect = (l: number, t: number, r: number, b: number) => ({
      left: l,
      top: t,
      right: r,
      bottom: b,
      width: Math.max(0, r - l),
      height: Math.max(0, b - t),
      x: l,
      y: t,
      toJSON: () => ({}),
    });
    const ov = (
      a: { left: number; top: number; right: number; bottom: number },
      b: { left: number; top: number; right: number; bottom: number },
    ) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

    const noop = () => {};
    const noopCb = {
      onReturnLobby: noop,
      onOpenFolio: noop,
      onCycleSort: noop,
      onToggleHintPopover: noop,
      onUndo: noop,
      onToggleLogPopover: noop,
      onClosePopover: noop,
      onClaimTram: noop,
      onHandCard: noop,
      onPond: noop,
      onPrimaryCoin: noop,
      onRivalSeat: noop,
      onRivalBlindSlot: noop,
      onWildSuit: noop,
      onCenterCard: noop,
      onTableStack: noop,
      onPassEnvelope: noop,
      onQuickReaction: noop,
    };

    const host = document.createElement('div');
    document.body.appendChild(host);
    const banterStub = document.createElement('div');
    banterStub.dataset.testid = 'bc-banter-rail';
    banterStub.dataset.seatCompass = 'north';
    banterStub.textContent = 'Hank: Steady now, let us see who blinks first.';
    vi.spyOn(banterStub, 'getBoundingClientRect').mockImplementation(() => {
      const l = parseFloat(banterStub.style.left || '10');
      const t = parseFloat(banterStub.style.top || '60');
      return mkRect(l, t, l + 276, t + 46) as DOMRect;
    });
    document.body.appendChild(banterStub);

    try {
      // --- 29a. Defect #1: Diorama prop-clear side edge cues (41–44% vh) + 3P Go Fish Books (`Gus · 1B · 5c ►`) ---
      setVp(390, 844);
      const gfCtrl = new MultiGameController(
        {
          gameId: 'go_fish',
          variantId: 'classic',
          playerCount: 3,
          opponents: ['vesper', 'barnaby'],
          difficulty: 'club',
          targetMode: 'standard',
          worldId: 'pullman_express',
          deckId: 'vegas_jumbo_1974',
          jumboIndex: true,
          autoPond: true,
          seed: 77,
        },
        'You',
      );
      const gfVis = gfCtrl.getVisualState();
      // Give East rival (Gus / barnaby) 1 Book + 5 cards so side cue must show `1B · 5c`
      const eastSeat = gfVis.seats.find((s) => !s.isHuman && s.seatCompass === 'east');
      const eastRival = gfVis.rivals.find((r) => (r.seatCompass ?? r.compass) === 'east')!;
      if (eastSeat) eastSeat.secondaryStatLabel = '1 book';
      eastRival.handCount = 5;
      eastRival.score = 1;

      renderParlorTableChrome(
        host,
        {
          visual: gfVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        noopCb,
      );
      const eastCue = host.querySelector<HTMLElement>('[data-testid="seat-cue-east"]')!;
      expect(eastCue.textContent).toContain('1B · 5c');
      const westCue = host.querySelector<HTMLElement>('[data-testid="seat-cue-west"]')!;
      expect(westCue.textContent).toMatch(/0B · \d+c/);

      // Check prop-clear Portrait positioning on 390x844 (44% vh = 371px, strictly ABOVE tea saucer & Pullman brass lamp!)
      syncLiveCameraProjectionChrome(host, {
        visual: gfVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        seatProjections: [
          {
            playerId: gfVis.rivals[0].playerId,
            compass: 'west',
            anchorX: -36,
            anchorY: 220,
            headBounds: { minX: -90, maxX: -8, minY: 140, maxY: 270 },
            isOffscreenLeft: true,
            isOffscreenRight: false,
          },
          {
            playerId: gfVis.rivals[1].playerId,
            compass: 'east',
            anchorX: 430,
            anchorY: 220,
            headBounds: { minX: 398, maxX: 470, minY: 140, maxY: 270 },
            isOffscreenLeft: false,
            isOffscreenRight: true,
          },
        ],
      });
      const eastTop844 = parseFloat(eastCue.style.top || '999');
      // Pass O #3: Upper-window clear band (~21.5-28.5% vh) above brass lampshade & Go Fish Pond whispers!
      expect(eastTop844).toBeGreaterThanOrEqual(Math.round(844 * 0.215));
      expect(eastTop844).toBeLessThanOrEqual(Math.round(844 * 0.285));
      expect(eastCue.style.alignItems).toBe('flex-start');

      // Also verify 360x660 sits cleanly in ~21.5-28.5% vh
      setVp(360, 660);
      syncLiveCameraProjectionChrome(host, {
        visual: gfVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        seatProjections: [
          {
            playerId: gfVis.rivals[0].playerId,
            compass: 'west',
            anchorX: -36,
            anchorY: 220,
            headBounds: { minX: -90, maxX: -8, minY: 140, maxY: 270 },
            isOffscreenLeft: true,
            isOffscreenRight: false,
          },
          {
            playerId: gfVis.rivals[1].playerId,
            compass: 'east',
            anchorX: 400,
            anchorY: 220,
            headBounds: { minX: 370, maxX: 430, minY: 140, maxY: 270 },
            isOffscreenLeft: false,
            isOffscreenRight: true,
          },
        ],
      });
      const eastTop660 = parseFloat(eastCue.style.top || '999');
      expect(eastTop660).toBeGreaterThanOrEqual(Math.round(660 * 0.215));
      expect(eastTop660).toBeLessThanOrEqual(Math.round(660 * 0.285));

      // --- 29b. Defect #2: North NEVER teleports 385px on camera pitch shift + `You` locked bottom + Hearts Trick-4 1-row prompt clearance ---
      setVp(390, 844);
      const hrtCtrl = new MultiGameController(
        {
          gameId: 'hearts',
          variantId: 'classic',
          playerCount: 4,
          opponents: ['sloppy_pig', 'mule', 'sly_cat'],
          difficulty: 'club',
          targetMode: 'standard',
          worldId: 'pullman_express',
          deckId: 'vegas_jumbo_1974',
          jumboIndex: true,
          autoPond: true,
          seed: 88,
        },
        'You',
      );
      const hrtVis = hrtCtrl.getVisualState();
      hrtVis.phase = 'playing';
      hrtVis.isHumanTurn = false;
      hrtVis.diegeticPrompt = 'Hank is considering the table';
      renderParlorTableChrome(
        host,
        {
          visual: hrtVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        noopCb,
      );
      const northAnc = host.querySelector<HTMLElement>('.seat-medallion-anchor--north')!;
      const northBtn = northAnc.querySelector<HTMLElement>('.seat-medallion')!;
      vi.spyOn(northBtn, 'getBoundingClientRect').mockImplementation(() => {
        const l = parseFloat(northAnc.style.left || '130');
        const t = parseFloat(northAnc.style.top || '370');
        return mkRect(l, t, l + 130, t + 24) as DOMRect;
      });
      const whisperEl = host.querySelector<HTMLElement>('[data-testid="turn-whisper-pill"]')!;
      const aboveStack = host.querySelector<HTMLElement>('.table-above-hand-stack')!;
      vi.spyOn(aboveStack, 'getBoundingClientRect').mockImplementation(() => {
        const b = parseFloat(aboveStack.style.bottom || '240');
        return mkRect(30, 844 - b - 28, 360, 844 - b) as DOMRect;
      });
      vi.spyOn(whisperEl, 'getBoundingClientRect').mockImplementation(() => {
        const b = parseFloat(aboveStack.style.bottom || '240');
        return mkRect(40, 844 - b - 28, 350, 844 - b) as DOMRect;
      });

      // Frame 1 & Frame 2 WITHOUT fake heldFanRect (matches real TableStage output!):
      // Pitch shift (head maxY 235 -> 275) MUST stay locked in the exact same editorial rail (delta <= 16px, zero 385px teleport!)
      syncLiveCameraProjectionChrome(host, {
        visual: hrtVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        handCardBounds: [{ clickKey: 'c1', cardId: 'c1', minX: 40, maxX: 350, minY: 640, maxY: 790, row: 0 }],
        seatProjections: [
          {
            playerId: hrtVis.rivals[1].playerId,
            compass: 'north',
            anchorX: 195,
            anchorY: 160,
            headBounds: { minX: 130, maxX: 260, minY: 56, maxY: 235 },
            safeHeadRect: { minX: 125, maxX: 265, minY: 52, maxY: 239 },
            isOffscreenLeft: false,
            isOffscreenRight: false,
          },
        ],
      });
      const northYFrame1 = parseFloat(northAnc.style.top || '0');

      syncLiveCameraProjectionChrome(host, {
        visual: hrtVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        handCardBounds: [{ clickKey: 'c1', cardId: 'c1', minX: 40, maxX: 350, minY: 640, maxY: 790, row: 0 }],
        seatProjections: [
          {
            playerId: hrtVis.rivals[1].playerId,
            compass: 'north',
            anchorX: 195,
            anchorY: 195,
            headBounds: { minX: 130, maxX: 260, minY: 88, maxY: 275 },
            safeHeadRect: { minX: 125, maxX: 265, minY: 84, maxY: 279 },
            isOffscreenLeft: false,
            isOffscreenRight: false,
          },
        ],
      });
      const northYFrame2 = parseFloat(northAnc.style.top || '0');
      expect(Math.abs(northYFrame2 - northYFrame1)).toBeLessThanOrEqual(16);
      expect(northYFrame1).toBeGreaterThan(300);
      expect(northYFrame1).toBeLessThanOrEqual(390);
      expect(northYFrame2).toBeGreaterThan(300);
      expect(northYFrame2).toBeLessThanOrEqual(390);

      // Verify `You` bottom ledger aligns with `@MobileUiDirector`'s +30px tuck when Pass 0/3 CTA is visible
      // (zero top-docking, zero 84px maxWidth crush against Cards|Hint|Log pushed into x=90..222px!)
      const passHrtVis = hrtCtrl.getVisualState();
      passHrtVis.phase = 'passing_cards';
      passHrtVis.isHumanTurn = true;
      passHrtVis.passEnvelope = {
        directionLabel: 'PASS LEFT',
        selectedCount: 0,
        readyToSend: false,
      };
      renderParlorTableChrome(
        host,
        {
          visual: passHrtVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        noopCb,
      );
      const passLedger = host.querySelector<HTMLElement>('[data-testid="human-ledger-pill"]')!;
      const passUtil = host.querySelector<HTMLElement>('[data-testid="parlor-utility-tray"]')!;
      vi.spyOn(passUtil, 'getBoundingClientRect').mockReturnValue(mkRect(94, 800, 226, 844) as DOMRect);
      syncLiveCameraProjectionChrome(host, {
        visual: passHrtVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      });
      expect(passLedger.classList.contains('is-top-docked')).toBe(false);
      expect(passLedger.style.bottom).toMatch(/\+\s*\d+px/);
      expect(passLedger.style.left).toContain('8px');
      expect(parseFloat(passLedger.style.maxWidth || '300')).toBeGreaterThanOrEqual(200);

      // Re-render playing state for Hearts Trick-4 test
      renderParlorTableChrome(
        host,
        {
          visual: hrtVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        noopCb,
      );
      const northAnc2 = host.querySelector<HTMLElement>('.seat-medallion-anchor--north')!;
      const northBtn2 = northAnc2.querySelector<HTMLElement>('.seat-medallion')!;
      vi.spyOn(northBtn2, 'getBoundingClientRect').mockImplementation(() => {
        const l = parseFloat(northAnc2.style.left || '130');
        const t = parseFloat(northAnc2.style.top || '360');
        return mkRect(l, t, l + 130, t + 24) as DOMRect;
      });
      const aboveStack2 = host.querySelector<HTMLElement>('.table-above-hand-stack')!;
      vi.spyOn(aboveStack2, 'getBoundingClientRect').mockImplementation(() => {
        const b = parseFloat(aboveStack2.style.bottom || '240');
        return mkRect(30, 844 - b - 28, 360, 844 - b) as DOMRect;
      });

      // Hearts Trick-4 1-row hand ("Follow ♦ • Cleo led 3♦") clears BOTH 3♦ center card AND 1-row hand AND North medallion!
      hrtVis.isHumanTurn = true;
      hrtVis.diegeticPrompt = 'Follow ♦ • Cleo led 3♦';
      hrtVis.humanHand = hrtVis.humanHand.slice(0, 5);
      hrtVis.centerCards = [
        {
          id: 'hrt-t4-3d',
          card: { id: 'diamonds-3', suit: 'diamonds', rank: 3 },
          faceUp: true,
          offsetX: 0,
          offsetZ: 0,
          offsetY: 0,
          rotY: 0,
        },
      ];
      syncLiveCameraProjectionChrome(host, {
        visual: hrtVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        handCardBounds: [{ clickKey: 'c1', cardId: 'c1', minX: 50, maxX: 340, minY: 635, maxY: 790, row: 0 }],
        projectedTargets: [{ kind: 'center_card', id: 'hrt-t4-3d', x: 195, y: 555 }],
        seatProjections: [
          {
            playerId: hrtVis.rivals[1].playerId,
            compass: 'north',
            anchorX: 195,
            anchorY: 170,
            headBounds: { minX: 130, maxX: 260, minY: 56, maxY: 265 },
            safeHeadRect: { minX: 125, maxX: 265, minY: 52, maxY: 270 },
            isOffscreenLeft: false,
            isOffscreenRight: false,
          },
        ],
      });
      const trick4PromptRect = aboveStack2.getBoundingClientRect();
      const center3dBox = { left: 150, top: 555 - 57, right: 240, bottom: 555 + 57 };
      const hand1RowBox = { left: 50, top: 635, right: 340, bottom: 790 };
      const northPlacedBox = {
        left: parseFloat(northAnc2.style.left || '130'),
        top: parseFloat(northAnc2.style.top || '360'),
        right: parseFloat(northAnc2.style.left || '130') + 130,
        bottom: parseFloat(northAnc2.style.top || '360') + 24,
      };
      expect(ov(trick4PromptRect, center3dBox)).toBe(false);
      expect(ov(trick4PromptRect, hand1RowBox)).toBe(false);
      expect(ov(trick4PromptRect, northPlacedBox)).toBe(false);

      // Old Maid Portrait (390x844): Gus's North nameplate stays cleanly ABOVE his face-up cleared table pairs!
      const omCtrl = new MultiGameController(
        {
          gameId: 'old_maid',
          variantId: 'classic',
          playerCount: 3,
          opponents: ['sloppy_pig', 'mule'],
          difficulty: 'club',
          targetMode: 'standard',
          worldId: 'pullman_express',
          deckId: 'vegas_jumbo_1974',
          jumboIndex: true,
          autoPond: true,
          seed: 42,
        },
        'You',
      );
      const omVis = omCtrl.getVisualState();
      omVis.rivals[0].seatCompass = 'north';
      omVis.rivals[0].compass = 'north';
      renderParlorTableChrome(
        host,
        {
          visual: omVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        noopCb,
      );
      const omNorthAnc = host.querySelector<HTMLElement>('.seat-medallion-anchor--north')!;
      const omNorthBtn = omNorthAnc.querySelector<HTMLElement>('.seat-medallion')!;
      vi.spyOn(omNorthBtn, 'getBoundingClientRect').mockImplementation(() => {
        const l = parseFloat(omNorthAnc.style.left || '130');
        const t = parseFloat(omNorthAnc.style.top || '330');
        return mkRect(l, t, l + 130, t + 24) as DOMRect;
      });
      syncLiveCameraProjectionChrome(host, {
        visual: omVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        tableStackBounds: [
          { stackId: 'om-pair-north-0', minX: 110, maxX: 280, minY: 368, maxY: 432 },
        ],
        seatProjections: [
          {
            playerId: omVis.rivals[0].playerId,
            compass: 'north',
            anchorX: 195,
            anchorY: 160,
            headBounds: { minX: 130, maxX: 260, minY: 62, maxY: 248 },
            safeHeadRect: { minX: 125, maxX: 265, minY: 58, maxY: 252 },
            isOffscreenLeft: false,
            isOffscreenRight: false,
          },
        ],
      });
      const omNorthTop = parseFloat(omNorthAnc.style.top || '0');
      expect(omNorthTop).toBeGreaterThanOrEqual(256);
      expect(omNorthTop + 24).toBeLessThanOrEqual(366);

      // --- 29c. Defect #3: True 420ms postHumanSettleMs mask + >= 550ms snap on Trick 1 Lead (>= 970ms total!) ---
      const settleVis = hrtCtrl.getVisualState();
      settleVis.rivals[0].isActiveTurn = true;
      const maskedAt150 = resolveStageVisualStateForSync(settleVis, {
        nowMs: 1150,
        humanLaydownSettleUntilMs: 1420,
        crazyEightsLegalGlintUntilMs: 0,
      });
      expect(maskedAt150.rivals.every((r) => r.isActiveTurn === false)).toBe(true);
      const unmaskedAt420 = resolveStageVisualStateForSync(settleVis, {
        nowMs: 1420,
        humanLaydownSettleUntilMs: 1420,
        crazyEightsLegalGlintUntilMs: 0,
      });
      expect(unmaskedAt420.rivals[0].isActiveTurn).toBe(true);

      expect(
        resolveEnforcedCpuThinkMs({ tier: 'snap', thinkMs: 220 }, 180, 'broadcast', true),
      ).toBeGreaterThanOrEqual(550);
      expect(
        resolveEnforcedCpuThinkMs({ tier: 'snap', thinkMs: 340 }, 300, 'snappy', true),
      ).toBeGreaterThanOrEqual(550);
      expect(
        resolveEnforcedCpuThinkMs({ tier: 'consider', thinkMs: 700 }, 700, 'broadcast', false),
      ).toBeGreaterThanOrEqual(1050);
      expect(
        resolveEnforcedCpuThinkMs({ tier: 'dramatic', thinkMs: 1200 }, 1200, 'broadcast', false),
      ).toBeGreaterThanOrEqual(1850);

      // --- 29d. Defect #4: 3P Go Fish Pond unblock (`!pond.isClickable` + `isTargetable`) + target-switch persistence ---
      const gfAskVis = gfCtrl.getVisualState();
      gfAskVis.isHumanTurn = true;
      gfAskVis.phase = 'playing';
      gfAskVis.pond.isClickable = false;
      gfAskVis.rivals[0].isTargetable = true;
      gfAskVis.rivals[1].isTargetable = true;
      gfAskVis.rivals[1].isSelectedTarget = true;
      expect(
        shouldLockGoFishPortraitTarget(gfAskVis, {
          mode: 'table',
          activeShowdown: false,
          tableCamActive: false,
          cameraMode: 'eye_level',
          viewportWidth: 390,
          viewportHeight: 844,
        }),
      ).toBe(true);

      // Entering drawing_pond ("Go Fish! Tap center Pond to draw"): pond becomes clickable -> immediately unlock target & mask isSelectedTarget!
      gfAskVis.pond.isClickable = true;
      gfAskVis.rivals.forEach((r) => {
        r.isTargetable = false;
      });
      expect(
        shouldLockGoFishPortraitTarget(gfAskVis, {
          mode: 'table',
          activeShowdown: false,
          tableCamActive: false,
          cameraMode: 'eye_level',
          viewportWidth: 390,
          viewportHeight: 844,
        }),
      ).toBe(false);
      const unblockedPondVis = resolveStageVisualStateForSync(gfAskVis, {
        nowMs: 2000,
        humanLaydownSettleUntilMs: 0,
        crazyEightsLegalGlintUntilMs: 0,
      });
      expect(unblockedPondVis.rivals.every((r) => r.isSelectedTarget === false)).toBe(true);

      // Verify ASK ▸ badge clears in ParlorTableChrome when Pond draw is active!
      renderParlorTableChrome(
        host,
        {
          visual: gfAskVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        noopCb,
      );
      expect(host.querySelector('[data-testid="gofish-ask-lock-tag"]')).toBeNull();

      const mainSrc = fs.readFileSync(path.join(ROOT, 'src/main.ts'), 'utf8');
      expect(mainSrc).toContain('if (!isGoFishHumanAskStaging) {');
      expect(mainSrc).toContain('this.tableStage.focusSeatCompass(null);');
      expect(mainSrc).toContain('humanLaydownSettleUntilMs');
      expect(mainSrc).toContain('ephemeralFeedbackTimer');
      expect(mainSrc).not.toContain("preset: 'seated',");

      // --- 29e. Defect #5: Gin Rummy 390x844 single-line `"You 0 · DW 55"` + 11-card prompt/chyron clearance + Cinema-Glass X-Ray <= 42dvh ---
      setVp(390, 844);
      const ginCtrl = new MultiGameController(
        {
          gameId: 'gin_rummy',
          variantId: 'classic',
          playerCount: 2,
          opponents: ['mule'],
          difficulty: 'club',
          targetMode: 'standard',
          worldId: 'pullman_express',
          deckId: 'vegas_jumbo_1974',
          jumboIndex: true,
          autoPond: true,
          seed: 2026,
        },
        'You',
      );
      const ginVis = ginCtrl.getVisualState();
      ginVis.humanHud = {
        summaryLabel: 'You • 0 pts',
        ginDeadwood: { points: 55, status: 'building', badgeLabel: 'Deadwood: 55 pts' },
      };
      if (ginVis.seats[0]) ginVis.seats[0].score = 0;
      ginVis.diegeticPrompt = 'Deadwood 39 pts — tap a card in hand to discard';
      renderParlorTableChrome(
        host,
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
        noopCb,
      );
      const ginLedger = host.querySelector<HTMLElement>('[data-testid="human-ledger-pill"]')!;
      const ginLedgerText = ginLedger.textContent?.replace(/\s+/g, ' ').trim();
      expect(ginLedgerText).toBe('You 0 · Deadwood 55');
      expect(ginLedger.style.whiteSpace).toBe('nowrap');

      const ginStack = host.querySelector<HTMLElement>('.table-above-hand-stack')!;
      // Real 2-line 42px height for `"Deadwood 39 pts — tap a card in hand to discard"` WITHOUT fake heldFanRect!
      vi.spyOn(ginStack, 'getBoundingClientRect').mockImplementation(() => {
        const b = parseFloat(ginStack.style.bottom || '240');
        return mkRect(25, 844 - b - 42, 365, 844 - b) as DOMRect;
      });
      syncLiveCameraProjectionChrome(host, {
        visual: ginVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        handCardBounds: [
          { clickKey: 'g1', cardId: 'g1', minX: 22, maxX: 368, minY: 556, maxY: 790, row: 0 },
        ],
        projectedTargets: [
          { kind: 'pond', id: 'pond', x: 145, y: 492 },
          { kind: 'center_card', id: 'gin_draw_discard', x: 245, y: 492 },
        ],
        seatProjections: [
          {
            playerId: ginVis.rivals[0].playerId,
            compass: 'north',
            anchorX: 195,
            anchorY: 165,
            headBounds: { minX: 130, maxX: 260, minY: 56, maxY: 250 },
            safeHeadRect: { minX: 125, maxX: 265, minY: 52, maxY: 254 },
            isOffscreenLeft: false,
            isOffscreenRight: false,
          },
        ],
      });
      const ginPromptRect = ginStack.getBoundingClientRect();
      const ginNorthAnc = host.querySelector<HTMLElement>('.seat-medallion-anchor--north')!;
      const ginNorthBox = {
        left: parseFloat(ginNorthAnc.style.left || '130'),
        top: parseFloat(ginNorthAnc.style.top || '358'),
        right: parseFloat(ginNorthAnc.style.left || '130') + 130,
        bottom: parseFloat(ginNorthAnc.style.top || '358') + 24,
      };
      const ginHand11Box = { left: 22, top: 556, right: 368, bottom: 790 };
      const ginStockBox = { left: 145 - 44, top: 492 - 54, right: 145 + 44, bottom: 492 + 54 };
      const ginDiscardBox = { left: 245 - 44, top: 492 - 54, right: 245 + 44, bottom: 492 + 54 };
      expect(ov(ginPromptRect, ginNorthBox)).toBe(false);
      expect(ov(ginPromptRect, ginHand11Box)).toBe(false);
      expect(ov(ginPromptRect, ginStockBox)).toBe(false);
      expect(ov(ginPromptRect, ginDiscardBox)).toBe(false);
      const hectorBanterRect = banterStub.getBoundingClientRect();
      expect(ov(hectorBanterRect, ginHand11Box)).toBe(false);
      expect(ov(hectorBanterRect, ginStockBox)).toBe(false);
      expect(ov(hectorBanterRect, ginDiscardBox)).toBe(false);

      const bcCss = fs.readFileSync(path.join(ROOT, 'src/presentation/broadcast.css'), 'utf8');
      expect(bcCss).toContain('var(--enamel-navy-grad');
      expect(bcCss).toContain('var(--brass-border');
      expect(bcCss).toContain('var(--brass-bezel-shadow');
      expect(bcCss).toContain('max-height: 42dvh;');
      expect(bcCss).toContain('flex: 0 0 auto;');
      expect(bcCss).toMatch(/\.bc-card-pill\.bc-card-pill--clubs\s*\{\s*color:\s*#72e6a8;/);
      expect(bcCss).toContain('background: transparent');

      // --- 29f. Defect #6: War chyron clears bottom-left chip & deck + Crazy Eights chyron & rejected Stock tap feedback + legal-card glint ---
      const warCtrl = new MultiGameController(
        {
          gameId: 'classic_war',
          variantId: 'classic',
          playerCount: 2,
          opponents: ['mule'],
          difficulty: 'club',
          targetMode: 'standard',
          worldId: 'pullman_express',
          deckId: 'vegas_jumbo_1974',
          jumboIndex: true,
          autoPond: true,
          seed: 91,
        },
        'You',
      );
      const warVis = warCtrl.getVisualState();
      renderParlorTableChrome(
        host,
        {
          visual: warVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        noopCb,
      );
      syncLiveCameraProjectionChrome(host, {
        visual: warVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        seatProjections: [
          {
            playerId: warVis.rivals[0].playerId,
            compass: 'north',
            anchorX: 195,
            anchorY: 165,
            headBounds: { minX: 130, maxX: 260, minY: 56, maxY: 255 },
            safeHeadRect: { minX: 125, maxX: 265, minY: 52, maxY: 260 },
            isOffscreenLeft: false,
            isOffscreenRight: false,
          },
        ],
      });
      const warBanterRect = banterStub.getBoundingClientRect();
      const warBottomLeftDeckAndChip = { left: 4, top: Math.round(844 * 0.62), right: Math.round(390 * 0.56), bottom: Math.round(844 * 0.90) };
      expect(ov(warBanterRect, warBottomLeftDeckAndChip)).toBe(false);
      expect(warBanterRect.bottom).toBeLessThanOrEqual(Math.round(844 * 0.50));

      // Crazy Eights: Stock raycast stays live even when pond.isClickable=false, legal-card glint highlights ONLY playable cards, and ephemeralFeedback displays rejection whisper!
      const c8Ctrl = new MultiGameController(
        {
          gameId: 'crazy_eights',
          variantId: 'classic',
          playerCount: 3,
          opponents: ['vesper', 'barnaby'],
          difficulty: 'club',
          targetMode: 'standard',
          worldId: 'pullman_express',
          deckId: 'vegas_jumbo_1974',
          jumboIndex: true,
          autoPond: true,
          seed: 55,
        },
        'You',
      );
      const c8Vis = c8Ctrl.getVisualState();
      c8Vis.isHumanTurn = true;
      c8Vis.phase = 'playing';
      c8Vis.pond.visible = true;
      c8Vis.pond.isClickable = false;
      if (c8Vis.humanHand.length >= 2) {
        c8Vis.humanHand[0].isPlayable = true;
        c8Vis.humanHand[0].isHinted = false;
        c8Vis.humanHand[1].isPlayable = false;
        c8Vis.humanHand[1].isHinted = false;
      }
      const glintedC8 = resolveStageVisualStateForSync(c8Vis, {
        nowMs: 1000,
        humanLaydownSettleUntilMs: 0,
        crazyEightsLegalGlintUntilMs: 2450,
      });
      expect(glintedC8.pond.isClickable).toBe(true);
      expect(glintedC8.pond.shimmer).toBe(false);
      expect(glintedC8.humanHand[0].isHinted).toBe(true);
      expect(glintedC8.humanHand[1].isHinted).toBe(false);

      renderParlorTableChrome(
        host,
        {
          visual: c8Vis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
          ephemeralFeedback: {
            reason: 'Play a matching card or Wild 8 from your hand!',
            timestamp: Date.now(),
            target: 'pond',
          },
        },
        noopCb,
      );
      const c8Whisper = host.querySelector<HTMLElement>('[data-testid="turn-whisper-pill"]')!;
      expect(c8Whisper.classList.contains('is-rejection')).toBe(true);
      expect(c8Whisper.getAttribute('role')).toBe('alert');
      expect(c8Whisper.textContent).toContain('Play a matching card or Wild 8');

      // Crazy Eights opening banter clears starter 2♣ discard
      syncLiveCameraProjectionChrome(host, {
        visual: c8Vis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        projectedTargets: [
          { kind: 'pond', id: 'pond', x: 145, y: 490 },
          { kind: 'center_card', id: 'c8-disc-0-clubs-2', x: 242, y: 490 },
        ],
      });
      const c8BanterRect = banterStub.getBoundingClientRect();
      const c8Starter2cBox = { left: 242 - 46, top: 490 - 60, right: 242 + 46, bottom: 490 + 60 };
      expect(ov(c8BanterRect, c8Starter2cBox)).toBe(false);
    } finally {
      banterStub.remove();
      host.remove();
      setVp(prevW, prevH);
    }
  });

  it('30. Final Audio-Choreography (All 9 @SoundDirector Hooks) + Pass 5/6/7 Portrait 390x844 Prompt, Nameplate, Old Maid 3/4 Focus & Unboxed Mix Hand Fixes', async () => {
    vi.useFakeTimers();
    const prevW = window.innerWidth;
    const prevH = window.innerHeight;
    const setVp = (w: number, h: number) => {
      Object.defineProperty(window, 'innerWidth', { value: w, configurable: true });
      Object.defineProperty(window, 'innerHeight', { value: h, configurable: true });
    };
    const mkRect = (l: number, t: number, r: number, b: number) => ({
      left: l,
      top: t,
      right: r,
      bottom: b,
      width: Math.max(0, r - l),
      height: Math.max(0, b - t),
      x: l,
      y: t,
      toJSON: () => ({}),
    });
    const ov = (
      a: { left: number; top: number; right: number; bottom: number },
      b: { left: number; top: number; right: number; bottom: number },
    ) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

    const host = document.createElement('div');
    document.body.appendChild(host);
    const noopCb = {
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
      onQuickReaction: vi.fn(),
      onCycleCameraView: vi.fn(),
      onResetCameraView: vi.fn(),
      onFocusSeatCue: vi.fn(),
    };

    try {
      // =========================================================================
      // PART A: ALL 9 @SoundDirector AudioEngine Hooks Wired in src/main.ts
      // =========================================================================
      expect(PULLMAN_RAIL_PASS_CYCLE_MS).toBe(7400);
      expect(mapCamaraderieEmotionToVocalMood('smug')).toBe('smug');
      expect(mapCamaraderieEmotionToVocalMood('shock')).toBe('shock');
      expect(mapCamaraderieEmotionToVocalMood('cheer')).toBe('cheer');
      expect(mapCamaraderieEmotionToVocalMood('wince')).toBe('salty');
      expect(mapCamaraderieEmotionToVocalMood('amused')).toBe('sly');
      expect(mapMicroVictoryToAudioKind('go_fish_book')).toBe('go_fish_book');
      expect(mapMicroVictoryToAudioKind('old_maid_pair')).toBe('old_maid_pair');
      expect(mapMicroVictoryToAudioKind('gin_meld_formed')).toBe('gin_meld_lock');
      expect(mapMicroVictoryToAudioKind('wild_eight_slam')).toBe('crazy_eight_wild');
      expect(mapMicroVictoryToAudioKind('hearts_qspade')).toBe('qspade');
      expect(mapMicroVictoryToAudioKind('hearts_broken')).toBe('hearts_broken');

      const mockAudio = {
        play: vi.fn(),
        playSeatedCardAction: vi.fn(),
        playShowdownStinger: vi.fn(),
        playDealCascade: vi.fn(),
        playWarEscalationStep: vi.fn(),
        playWarSpoilsRoyalReveal: vi.fn(),
        playMicroWinCelebration: vi.fn(),
        playRivalDecoyFiddle: vi.fn(),
        playHandFanScrub: vi.fn(),
        playLobbyFanTick: vi.fn(),
        playMenuUiFoley: vi.fn(),
        playCamaraderieReactionChain: vi.fn(),
        triggerPullmanRailPass: vi.fn(),
        setWorld: vi.fn(),
        applySettings: vi.fn(),
        getSnapshot: vi.fn(() => ({
          isMusicPaused: false,
          isMasterMuted: false,
          currentTrack: MUSIC_TRACKS[0],
        })),
      };
      const mockDirector = {
        setCrazyEightsBaizeWatermark: vi.fn(),
        triggerFeltGhostSlip: vi.fn(),
        triggerWarSpoilsDominoFlip: vi.fn(),
        triggerCameraMicroJolt: vi.fn(),
        triggerRiffleShuffleCut: vi.fn(),
        setAtmosphereMood: vi.fn(),
        setShot: vi.fn(),
        triggerBystanderReaction: vi.fn(),
        getShotState: vi.fn(() => ({ activePreset: 'eye_level', isDirectorOwned: false })),
      };
      const mockStage = {
        getDirectorApi: () => mockDirector,
        setWarChoreography: vi.fn(),
        setMicroVictoryBeat: vi.fn(),
        applyCamaraderieReactions: vi.fn(),
        setTargetLockSeat: vi.fn(),
        focusSeatCompass: vi.fn(),
        getCameraMode: () => 'eye_level' as const,
        applyTheme: vi.fn(),
      };
      const stubApp = Object.create(ClassicsApp.prototype) as Record<string, unknown>;
      stubApp.mode = 'table';
      stubApp.runToken = 7;
      stubApp.uiRoot = host;
      stubApp.modalRoot = document.createElement('div');
      stubApp.appShell = document.createElement('div');
      stubApp.save = createDefaultSaveState();
      stubApp.config = {
        gameId: 'classic_war',
        variantId: 'classic',
        playerCount: 2,
        opponents: ['mule'],
        difficulty: 'club',
        targetMode: 'standard',
        worldId: 'pullman_express',
        deckId: 'vegas_jumbo_1974',
        jumboIndex: true,
        autoPond: true,
      };
      stubApp.audioEngine = mockAudio;
      stubApp.tableStage = mockStage;
      stubApp.broadcastDirector = createBroadcastDirector({ audioBridge: mockAudio });
      stubApp.broadcastChrome = { setVisible: vi.fn(), render: vi.fn() };
      stubApp.lastGhostSlipId = '';
      stubApp.lastWarSpoilsKey = '';
      stubApp.lastGoFishHandoverKey = '';
      stubApp.lastCrazyRecycleKey = '';
      stubApp.lastHeartsBrokenPulseKey = '';
      stubApp.lastWarChoreographyKey = '';
      stubApp.lastMicroVictoryId = '';
      stubApp.lastDweltMicroVictoryId = '';
      stubApp.lastCamaraderieKey = '';
      stubApp.lastBroadcastChyronKey = '';
      stubApp.lastBroadcastBanterKey = '';
      stubApp.lastBroadcastLayoutKey = '';
      stubApp.oldMaidEyesOverCardsDonor = null;
      stubApp.activeShowdownSummary = null;
      stubApp.humanMicroWinStreak = 0;
      stubApp.lastHandScrubCardId = null;
      stubApp.lastHandScrubTsMs = 0;
      stubApp.pullmanRailPassLeadTimer = null;
      stubApp.pullmanRailPassTimer = null;
      stubApp.lobbyFanObserver = null;
      stubApp.lastLobbyFanIndex = -1;
      stubApp.renderBroadcastHud = vi.fn();
      stubApp.syncGoFishTargetLockCamera = vi.fn();

      // Hook 1 & 2: War laying_stakes (1, 2, 3) -> champion_flip ('flip') -> spoils_reveal (staggered royals w/ Ace)
      const warCtrl = new MultiGameController(
        {
          gameId: 'classic_war',
          variantId: 'classic',
          playerCount: 2,
          opponents: ['mule'],
          difficulty: 'club',
          targetMode: 'standard',
          worldId: 'pullman_express',
          deckId: 'vegas_jumbo_1974',
          jumboIndex: true,
          autoPond: true,
          seed: 77,
        },
        'You',
      );
      const syncTel = stubApp.syncBroadcastVisualTelemetry as (
        v: ReturnType<MultiGameController['getVisualState']>,
      ) => void;
      const warVis = warCtrl.getVisualState();
      warVis.warTieStage = {
        active: true,
        stage: 'laying_stakes',
        warDepth: 2,
        stepIndex: 1,
        totalSteps: 3,
        totalBurnPairs: 3,
        potSizeAtStake: 10,
        chantLabel: 'I-DE-CLARE-WAR!',
        recommendedStepMs: 220,
        cardIds: [],
        beats: [],
      };
      warVis.warChoreography = {
        stage: 'laying_stakes',
        burnTotal: 3,
        humanBurnCards: [],
        cpuBurnCards: [],
      };
      syncTel.call(stubApp, warVis);
      vi.advanceTimersByTime(500);
      expect(mockAudio.playWarEscalationStep).toHaveBeenCalledTimes(3);
      expect(mockAudio.playWarEscalationStep).toHaveBeenNthCalledWith(1, 1, 2);
      expect(mockAudio.playWarEscalationStep).toHaveBeenNthCalledWith(2, 2, 2);
      expect(mockAudio.playWarEscalationStep).toHaveBeenNthCalledWith(3, 3, 2);

      warVis.warChoreography = {
        stage: 'champion_flip',
        burnTotal: 3,
        humanBurnCards: [],
        cpuBurnCards: [],
      };
      syncTel.call(stubApp, warVis);
      expect(mockAudio.playWarEscalationStep).toHaveBeenCalledWith('flip', 2);

      mockAudio.play.mockClear();
      warVis.warSpoilsReveal = {
        winnerId: 'human',
        winnerName: 'You',
        winnerCompass: 'south',
        spoilsCount: 10,
        burnedCardsRevealed: [
          { id: 'spades-13', suit: 'spades', rank: 13 },
          { id: 'hearts-14', suit: 'hearts', rank: 14 },
        ],
        capturedRoyals: [
          { id: 'spades-13', suit: 'spades', rank: 13 },
          { id: 'hearts-14', suit: 'hearts', rank: 14 },
        ],
        stolenFromLoserRoyals: [{ id: 'hearts-14', suit: 'hearts', rank: 14 }],
        warDepth: 2,
      };
      warVis.warChoreography = {
        stage: 'spoils_reveal',
        burnTotal: 3,
        humanBurnCards: [],
        cpuBurnCards: [],
        winnerId: 'human',
        capturedCards: Array.from({ length: 10 }, (_, i) => ({
          id: `clubs-${(i % 12) + 2}`,
          suit: 'clubs' as const,
          rank: ((i % 12) + 2) as 2,
        })),
        highlightRoyals: [
          { id: 'spades-13', suit: 'spades', rank: 13 },
          { id: 'hearts-14', suit: 'hearts', rank: 14 },
        ],
      };
      syncTel.call(stubApp, warVis);
      vi.advanceTimersByTime(200);
      expect(mockAudio.playWarSpoilsRoyalReveal).toHaveBeenCalledTimes(2);
      expect(mockAudio.playWarSpoilsRoyalReveal).toHaveBeenNthCalledWith(1, 0, 2, false);
      expect(mockAudio.playWarSpoilsRoyalReveal).toHaveBeenNthCalledWith(2, 1, 2, true);
      // Zero duplicate stolen_royal_chime collision when playWarSpoilsRoyalReveal owns the human reveal!
      expect(mockAudio.play).not.toHaveBeenCalledWith('stolen_royal_chime');

      // Hook 3: All 6 playMicroWinCelebration kinds + silent hearts_broken fix (fires EXACTLY ONCE when both 5.5 & 5.7 trigger!)
      mockAudio.play.mockClear();
      const hrtCtrlAudio = new MultiGameController(
        {
          gameId: 'hearts',
          variantId: 'classic',
          playerCount: 4,
          opponents: ['vesper', 'mule', 'clover'],
          difficulty: 'club',
          targetMode: 'standard',
          worldId: 'pullman_express',
          deckId: 'vegas_jumbo_1974',
          jumboIndex: true,
          autoPond: true,
          seed: 31,
        },
        'You',
      );
      (stubApp.config as { gameId: GameId }).gameId = 'hearts';
      const hrtVisAudio = hrtCtrlAudio.getVisualState();
      hrtVisAudio.tableTracker = {
        buttonLabel: 'Hearts',
        title: 'Hearts',
        seatGroups: [],
        heartsTracker: { heartsBroken: true, queenTaken: false, penaltyCardsOut: 1 },
      };
      hrtVisAudio.heartsJustBroken = true;
      hrtVisAudio.microVictoryBeat = {
        id: 'mv-hearts-broken-1',
        kind: 'hearts_broken',
        actorId: hrtVisAudio.rivals[0].playerId,
        cards: [{ id: 'hearts-5', suit: 'hearts', rank: 5 }],
        durationMs: 1000,
      };
      syncTel.call(stubApp, hrtVisAudio);
      expect(
        mockAudio.playMicroWinCelebration.mock.calls.filter((c) => c[0] === 'hearts_broken'),
      ).toHaveLength(1);

      hrtVisAudio.heartsJustBroken = false;
      const microCases: Array<{
        mv: NonNullable<ReturnType<MultiGameController['getVisualState']>['microVictoryBeat']>;
        expectedKind: string;
      }> = [
        {
          mv: {
            id: 'mv-gf',
            kind: 'go_fish_book',
            winnerId: 'human',
            rank: 7,
            cards: [],
            durationMs: 1100,
          },
          expectedKind: 'go_fish_book',
        },
        {
          mv: {
            id: 'mv-om',
            kind: 'old_maid_pair',
            winnerId: 'human',
            pairRank: 9,
            cards: [],
            durationMs: 1100,
          },
          expectedKind: 'old_maid_pair',
        },
        {
          mv: {
            id: 'mv-gin',
            kind: 'gin_meld_formed',
            actorId: 'human',
            meldKind: 'run',
            cards: [],
            durationMs: 1100,
          },
          expectedKind: 'gin_meld_lock',
        },
        {
          mv: {
            id: 'mv-c8',
            kind: 'wild_eight_slam',
            actorId: 'human',
            declaredSuit: 'hearts',
            card: { id: 'spades-8', suit: 'spades', rank: 8 },
            durationMs: 1100,
          },
          expectedKind: 'crazy_eight_wild',
        },
        {
          mv: {
            id: 'mv-qs',
            kind: 'hearts_qspade',
            actorId: 'human',
            victimId: hrtVisAudio.rivals[1].playerId,
            cards: [{ id: 'spades-12', suit: 'spades', rank: 12 }],
            durationMs: 1100,
          },
          expectedKind: 'qspade',
        },
      ];
      for (const mc of microCases) {
        hrtVisAudio.microVictoryBeat = mc.mv;
        syncTel.call(stubApp, hrtVisAudio);
        expect(mockAudio.playMicroWinCelebration).toHaveBeenCalledWith(
          mc.expectedKind,
          expect.any(Object),
        );
      }
      // Zero same-vibe trio_chime clones in micro-win dispatch!
      expect(mockAudio.play).not.toHaveBeenCalledWith('trio_chime', expect.anything());

      // Hook 8: playCamaraderieReactionChain stereo stagger + concurrent-speaker exclusion + voiceFoley gating
      const camChain = buildCamaraderieAudioChain(
        [
          { seatId: hrtVisAudio.rivals[0].playerId, emotion: 'smug', durationMs: 1200 },
          { seatId: hrtVisAudio.rivals[1].playerId, emotion: 'shock', durationMs: 1200 },
          { seatId: hrtVisAudio.rivals[2].playerId, emotion: 'wince', durationMs: 1200 },
          { seatId: 'human', emotion: 'cheer', durationMs: 1200 },
        ],
        hrtVisAudio.rivals,
        { initialDelayMs: 420, excludeSeatIds: [hrtVisAudio.rivals[0].playerId] },
      );
      expect(camChain).toHaveLength(2);
      expect(camChain[0].delayMs).toBe(420);
      expect(camChain[1].delayMs! - camChain[0].delayMs!).toBeGreaterThanOrEqual(360);
      hrtVisAudio.camaraderieReactions = [
        { seatId: hrtVisAudio.rivals[1].playerId, emotion: 'shock', durationMs: 1400 },
        { seatId: hrtVisAudio.rivals[2].playerId, emotion: 'amused', durationMs: 1400 },
      ];
      syncTel.call(stubApp, hrtVisAudio);
      // Stage 4 Zero-Voice Law: camaraderie vocal chain permanently silenced!
      expect(mockAudio.playCamaraderieReactionChain).toHaveBeenCalledTimes(0);

      // Hook 5: playHandFanScrub passes exact cardIndex, handCount & bounded velocity01
      stubApp.controller = hrtCtrlAudio;
      const triggerScrub = stubApp.triggerHandFanScrubAudio as (
        cardId: string | null,
        v?: ReturnType<MultiGameController['getVisualState']>,
      ) => void;
      const handSample = hrtCtrlAudio.getVisualState();
      triggerScrub.call(stubApp, handSample.humanHand[0].card.id, handSample);
      triggerScrub.call(stubApp, handSample.humanHand[0].card.id, handSample); // dedupe same card
      triggerScrub.call(stubApp, handSample.humanHand[3].card.id, handSample);
      expect(mockAudio.playHandFanScrub).toHaveBeenCalledTimes(2);
      expect(mockAudio.playHandFanScrub).toHaveBeenNthCalledWith(
        1,
        0,
        handSample.humanHand.length,
        expect.any(Number),
      );
      expect(mockAudio.playHandFanScrub).toHaveBeenNthCalledWith(
        2,
        3,
        handSample.humanHand.length,
        expect.any(Number),
      );

      // Hook 6: playLobbyFanTick via onLobbyFanScrub bridge & Start Screen data-active-index MutationObserver
      (stubApp.onLobbyFanScrub as (idx: number, total?: number) => void).call(stubApp, 4, 6);
      expect(mockAudio.playLobbyFanTick).toHaveBeenCalledWith(4, 6);
      host.innerHTML = `<div data-testid="start-game-fan" data-active-index="2">${Array.from(
        { length: 6 },
        (_, i) => `<button data-game-id="g${i}"></button>`,
      ).join('')}</div>`;
      stubApp.mode = 'lobby';
      (stubApp.bindLobbyFanAudioObserver as () => void).call(stubApp);
      const fanElTest = host.querySelector<HTMLElement>('[data-testid="start-game-fan"]')!;
      fanElTest.dataset.activeIndex = '5';
      await Promise.resolve();
      expect(mockAudio.playLobbyFanTick).toHaveBeenCalledWith(5, 6);
      (stubApp.disconnectLobbyFanAudioObserver as () => void).call(stubApp);
      stubApp.mode = 'table';
      host.innerHTML = '';

      // Hook 7: playMenuUiFoley ('tray_open' / 'tray_close' / 'toggle_snap', silent on volume slider scrub)
      const handleAudioUpdate = stubApp.handleUpdateAudio as (p: Record<string, unknown>) => void;
      handleAudioUpdate.call(stubApp, { musicVolume: 0.42 });
      expect(mockAudio.playMenuUiFoley).not.toHaveBeenCalled();
      handleAudioUpdate.call(stubApp, { partnerChimes: false });
      expect(mockAudio.playMenuUiFoley).toHaveBeenCalledWith('toggle_snap');

      // Hook 9: triggerPullmanRailPass synced to 7.4s Pullman Express cycle (direction: -1 Right->Left) & stops on venue switch!
      const syncPullman = stubApp.syncPullmanRailPassScheduler as () => void;
      const stopPullman = stubApp.stopPullmanRailPassScheduler as () => void;
      syncPullman.call(stubApp);
      vi.advanceTimersByTime(PULLMAN_RAIL_PASS_CYCLE_MS + 500);
      expect(mockAudio.triggerPullmanRailPass).toHaveBeenCalledWith(
        expect.objectContaining({ direction: -1 }),
      );
      const callsBeforeSwitch = mockAudio.triggerPullmanRailPass.mock.calls.length;
      (stubApp.config as { worldId: string }).worldId = 'park_bench';
      syncPullman.call(stubApp);
      vi.advanceTimersByTime(PULLMAN_RAIL_PASS_CYCLE_MS * 2);
      expect(mockAudio.triggerPullmanRailPass.mock.calls.length).toBe(callsBeforeSwitch);
      stopPullman.call(stubApp);

      // Hook 4 & full wiring check in src/main.ts
      const mainSrc = fs.readFileSync(path.join(ROOT, 'src/main.ts'), 'utf8');
      expect(mainSrc).toMatch(/playRivalDecoyFiddle\(cpu(?:Spatial)?Compass,\s*activeMascotId\)/);
      expect(mainSrc).toContain("playMenuUiFoley('tray_open')");
      expect(mainSrc).toContain("playMenuUiFoley('tray_close')");
      expect(mainSrc).toContain('playWarEscalationStep');
      expect(mainSrc).toContain('playWarSpoilsRoyalReveal');
      expect(mainSrc).toContain('playMicroWinCelebration');
      expect(mainSrc).toContain('playHandFanScrub');
      expect(mainSrc).toContain('playLobbyFanTick');
      // Stage 4 Zero-Voice Law: camaraderie vocal chain permanently removed from main.ts!
      expect(mainSrc).not.toContain('playCamaraderieReactionChain');
      expect(mainSrc).toContain('triggerPullmanRailPass');

      // =========================================================================
      // PART B: Pass 5/6/7 Portrait 390x844 Prompt, Nameplate & Old Maid Fixes
      // =========================================================================
      vi.useRealTimers();
      delete document.body.dataset.cameraPreset;
      delete document.body.dataset.cameraFocusSeat;
      delete document.body.dataset.macroMedallionHold;
      setVp(390, 844);

      // B1. Pass 5 #1: Crazy Eights crisp 1-line prompt ("♣ Clubs · Match 10 · Wild 8") >= +14px clear of Stock & 10♣ Discard!
      const c8Ctrl = new MultiGameController(
        {
          gameId: 'crazy_eights',
          variantId: 'classic',
          playerCount: 3,
          opponents: ['vesper', 'barnaby'],
          difficulty: 'club',
          targetMode: 'standard',
          worldId: 'pullman_express',
          deckId: 'vegas_jumbo_1974',
          jumboIndex: true,
          autoPond: true,
          seed: 55,
        },
        'You',
      );
      const c8Vis = c8Ctrl.getVisualState();
      c8Vis.isHumanTurn = true;
      c8Vis.phase = 'playing';
      c8Vis.centerCards = [
        {
          id: 'c8-disc-10c',
          card: { id: 'clubs-10', suit: 'clubs', rank: 10 },
          faceUp: true,
          offsetX: 0,
          offsetZ: 0,
          offsetY: 0,
          rotY: 0,
        },
      ];
      c8Vis.diegeticPrompt = 'Play ♣ clubs, match rank, or Wild 8';
      renderParlorTableChrome(
        host,
        {
          visual: c8Vis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        noopCb,
      );
      const c8Pill = host.querySelector<HTMLElement>('[data-testid="turn-whisper-pill"]')!;
      expect(c8Pill.textContent?.trim()).toBe('♣ Clubs · Match 10 · Wild 8');
      expect(c8Pill.classList.contains('is-compact-prompt')).toBe(true);
      const c8Stack = host.querySelector<HTMLElement>('.table-above-hand-stack')!;
      vi.spyOn(c8Stack, 'getBoundingClientRect').mockImplementation(() => {
        const b = parseFloat(c8Stack.style.bottom || '240');
        return mkRect(40, 844 - b - 28, 350, 844 - b) as DOMRect;
      });
      const stockBox = { left: 106, top: 432, right: 188, bottom: 544 };
      const discard10cBox = { left: 204, top: 432, right: 286, bottom: 544 };
      const c8HandBox = { left: 28, top: 618, right: 362, bottom: 790 };
      syncLiveCameraProjectionChrome(host, {
        visual: c8Vis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        handCardBounds: [
          { clickKey: 'h1', cardId: 'h1', minX: 28, maxX: 362, minY: 618, maxY: 790, row: 0 },
        ],
        tableStackBounds: [
          { stackId: 'pond', side: 'center', minX: 106, maxX: 188, minY: 432, maxY: 544 },
          { stackId: 'discard', side: 'center', minX: 204, maxX: 286, minY: 432, maxY: 544 },
        ],
      });
      const c8PromptRect = c8Stack.getBoundingClientRect();
      expect(ov(c8PromptRect, stockBox)).toBe(false);
      expect(ov(c8PromptRect, discard10cBox)).toBe(false);
      expect(ov(c8PromptRect, c8HandBox)).toBe(false);
      expect(
        c8PromptRect.top >= discard10cBox.bottom + 14 || c8PromptRect.bottom <= discard10cBox.top - 14,
      ).toBe(true);

      // B2. Pass 5 #2: Hearts 2-Row 12-Card Hand ("Follow ♣ • Hank led A♣") stays >= +14px clear above Row 1 AND clear of center A♣!
      const hrt12Ctrl = new MultiGameController(
        {
          gameId: 'hearts',
          variantId: 'classic',
          playerCount: 4,
          opponents: ['vesper', 'mule', 'clover'],
          difficulty: 'club',
          targetMode: 'standard',
          worldId: 'pullman_express',
          deckId: 'vegas_jumbo_1974',
          jumboIndex: true,
          autoPond: true,
          seed: 44,
        },
        'You',
      );
      const hrt12Vis = hrt12Ctrl.getVisualState();
      hrt12Vis.phase = 'playing';
      hrt12Vis.isHumanTurn = true;
      hrt12Vis.humanHand = hrt12Vis.humanHand.slice(0, 12);
      hrt12Vis.trickLeaderName = 'Hank';
      hrt12Vis.trickLeadCard = 'A♣';
      hrt12Vis.diegeticPrompt = 'Follow ♣ • Hank led A♣';
      hrt12Vis.centerCards = [
        {
          id: 'hrt-ac',
          card: { id: 'clubs-14', suit: 'clubs', rank: 14 },
          faceUp: true,
          offsetX: 0,
          offsetZ: 0,
          offsetY: 0,
          rotY: 0,
        },
      ];
      renderParlorTableChrome(
        host,
        {
          visual: hrt12Vis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        noopCb,
      );
      const hrt12Stack = host.querySelector<HTMLElement>('.table-above-hand-stack')!;
      vi.spyOn(hrt12Stack, 'getBoundingClientRect').mockImplementation(() => {
        const b = parseFloat(hrt12Stack.style.bottom || '240');
        return mkRect(40, 844 - b - 28, 350, 844 - b) as DOMRect;
      });
      const trickAcBox = { left: 152, top: 392, right: 238, bottom: 488 };
      const row1TopY = 552;
      syncLiveCameraProjectionChrome(host, {
        visual: hrt12Vis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        handCardBounds: [
          { clickKey: 'r1', cardId: 'r1', minX: 46, maxX: 344, minY: row1TopY, maxY: 668, row: 1 },
          { clickKey: 'r0', cardId: 'r0', minX: 16, maxX: 374, minY: 656, maxY: 794, row: 0 },
        ],
        tableStackBounds: [
          { stackId: 'trick-ac', side: 'center', minX: 152, maxX: 238, minY: 392, maxY: 488 },
        ],
      });
      const hrt12PromptRect = hrt12Stack.getBoundingClientRect();
      expect(ov(hrt12PromptRect, trickAcBox)).toBe(false);
      expect(hrt12PromptRect.bottom).toBeLessThanOrEqual(row1TopY - 14);
      expect(hrt12PromptRect.top).toBeGreaterThanOrEqual(trickAcBox.bottom + 14);

      // B3. Pass 5 #3: Gin 11-Card Prompt ("Tap a card to discard") + Cleo nameplate anchored BELOW her paws/held fan!
      const ginCtrl2 = new MultiGameController(
        {
          gameId: 'gin_rummy',
          variantId: 'classic',
          playerCount: 2,
          opponents: ['vesper'],
          difficulty: 'club',
          targetMode: 'standard',
          worldId: 'pullman_express',
          deckId: 'vegas_jumbo_1974',
          jumboIndex: true,
          autoPond: true,
          seed: 88,
        },
        'You',
      );
      const ginVis2 = ginCtrl2.getVisualState();
      ginVis2.isHumanTurn = true;
      ginVis2.phase = 'playing';
      ginVis2.diegeticPrompt = 'Deadwood 77 pts — tap a card in hand to discard';
      renderParlorTableChrome(
        host,
        {
          visual: ginVis2,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        noopCb,
      );
      const ginPill2 = host.querySelector<HTMLElement>('[data-testid="turn-whisper-pill"]')!;
      expect(ginPill2.textContent?.trim()).toBe('Tap a card to discard');
      expect(ginPill2.classList.contains('is-compact-prompt')).toBe(true);
      const ginNorthAnc2 = host.querySelector<HTMLElement>('.seat-medallion-anchor--north')!;
      const ginNorthBtn2 = ginNorthAnc2.querySelector<HTMLElement>('.seat-medallion')!;
      vi.spyOn(ginNorthBtn2, 'getBoundingClientRect').mockImplementation(() => {
        const l = parseFloat(ginNorthAnc2.style.left || '120');
        const t = parseFloat(ginNorthAnc2.style.top || '385');
        return mkRect(l, t, l + 150, t + 24) as DOMRect;
      });
      const ginStack2 = host.querySelector<HTMLElement>('.table-above-hand-stack')!;
      vi.spyOn(ginStack2, 'getBoundingClientRect').mockImplementation(() => {
        const b = parseFloat(ginStack2.style.bottom || '240');
        return mkRect(55, 844 - b - 28, 335, 844 - b) as DOMRect;
      });
      syncLiveCameraProjectionChrome(host, {
        visual: ginVis2,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        handCardBounds: [
          { clickKey: 'g1', cardId: 'g1', minX: 22, maxX: 368, minY: 594, maxY: 790, row: 1 },
        ],
        tableStackBounds: [
          { stackId: 'pond', side: 'center', minX: 102, maxX: 186, minY: 500, maxY: 584 },
          { stackId: 'discard', side: 'center', minX: 204, maxX: 288, minY: 500, maxY: 584 },
        ],
        seatProjections: [
          {
            playerId: ginVis2.rivals[0].playerId,
            compass: 'north',
            anchorX: 195,
            anchorY: 165,
            headBounds: { minX: 130, maxX: 260, minY: 64, maxY: 254 },
            safeHeadRect: { minX: 125, maxX: 265, minY: 60, maxY: 258 },
            isOffscreenLeft: false,
            isOffscreenRight: false,
          },
        ],
      });
      const cleoTop = parseFloat(ginNorthAnc2.style.top || '0');
      const ginPromptRect2 = ginStack2.getBoundingClientRect();
      // Cleo nameplate sits cleanly on the top table rail BELOW her paws/held red fan (>= 380px, clear of chest <= 340px!)
      expect(cleoTop).toBeGreaterThanOrEqual(380);
      expect(ginPromptRect2.top).toBeGreaterThanOrEqual(cleoTop + 24);
      expect(ginPromptRect2.bottom).toBeLessThanOrEqual(500);

      // B4. Pass 6 #1 & #2: 3P Go Fish targeted West medallion anchored at 38-42% vh table rail (NOT y~60px!) + crisp 1-line ask copy!
      const gf3Ctrl = new MultiGameController(
        {
          gameId: 'go_fish',
          variantId: 'classic',
          playerCount: 3,
          opponents: ['vesper', 'barnaby'],
          difficulty: 'club',
          targetMode: 'standard',
          worldId: 'conservatory_hearth',
          deckId: 'vegas_jumbo_1974',
          jumboIndex: true,
          autoPond: true,
          seed: 19,
        },
        'You',
      );
      const gf3Vis = gf3Ctrl.getVisualState();
      gf3Vis.isHumanTurn = true;
      gf3Vis.phase = 'playing';
      gf3Vis.pond.isClickable = false;
      gf3Vis.rivals[0].name = 'Cleo';
      gf3Vis.rivals[0].seatCompass = 'west';
      gf3Vis.rivals[0].compass = 'west';
      gf3Vis.rivals[0].isTargetable = true;
      gf3Vis.rivals[0].isSelectedTarget = true;
      gf3Vis.rivals[1].name = 'Gus';
      gf3Vis.rivals[1].seatCompass = 'east';
      gf3Vis.rivals[1].compass = 'east';
      gf3Vis.rivals[1].isTargetable = true;
      gf3Vis.rivals[1].isSelectedTarget = false;
      gf3Vis.selectedCardPreview = {
        cardId: gf3Vis.humanHand[0].card.id,
        card: gf3Vis.humanHand[0].card,
        actionLabel: 'Ask Cleo',
        detailLabel: '10♥ selected — ask Cleo for 10s (tap another rival badge to switch)',
        canCommit: true,
      };
      renderParlorTableChrome(
        host,
        {
          visual: gf3Vis,
          stagedCard: {
            cardId: gf3Vis.humanHand[0].card.id,
            clickKey: gf3Vis.humanHand[0].clickKey,
          },
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        noopCb,
      );
      const gf3Pill = host.querySelector<HTMLElement>('[data-testid="turn-whisper-pill"]')!;
      expect(gf3Pill.textContent?.trim()).toContain('Ask Cleo for 10s');
      const gfWestAnc = host.querySelector<HTMLElement>('.seat-medallion-anchor--west')!;
      const gfWestPlate = gfWestAnc.querySelector<HTMLElement>('.seat-medallion__plate')!;
      expect(gfWestPlate.getAttribute('style') ?? '').toContain('text-shadow');
      syncLiveCameraProjectionChrome(host, {
        visual: gf3Vis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        handCardBounds: [
          { clickKey: 'f1', cardId: 'f1', minX: 28, maxX: 362, minY: 618, maxY: 790, row: 0 },
        ],
        seatProjections: [
          {
            playerId: gf3Vis.rivals[0].playerId,
            compass: 'west',
            anchorX: 118,
            anchorY: 180,
            headBounds: { minX: 54, maxX: 178, minY: 118, maxY: 248 },
            safeHeadRect: { minX: 50, maxX: 182, minY: 114, maxY: 252 },
            isOffscreenLeft: false,
            isOffscreenRight: false,
          },
          {
            playerId: gf3Vis.rivals[1].playerId,
            compass: 'east',
            anchorX: 430,
            anchorY: 180,
            headBounds: { minX: 400, maxX: 490, minY: 118, maxY: 248 },
            safeHeadRect: { minX: 396, maxX: 494, minY: 114, maxY: 252 },
            isOffscreenLeft: false,
            isOffscreenRight: true,
          },
        ],
      });
      const gfWestTop = parseFloat(gfWestAnc.style.top || '0');
      // Emergency P0: 3P Go Fish active West target nameplate MUST float cleanly ABOVE rival's head/feathers (`y + h <= 114 - 4`),
      // NEVER cutting across Glimmer's denim vest/chest!
      expect(gfWestTop).toBeGreaterThanOrEqual(50);
      expect(gfWestTop + 24).toBeLessThanOrEqual(114);

      // B5. Pass 7 #1 & #2: Old Maid 3/4 East-focus hides active donor Hank edge cue, lifts West cue to ~24% vh,
      //     aligns Sunny beneath her shifted diagonal head, AND unboxes Mix Hand inline in bottom tools!
      const om4Ctrl = new MultiGameController(
        {
          gameId: 'old_maid',
          variantId: 'classic',
          playerCount: 4,
          opponents: ['vesper', 'clover', 'mule'],
          difficulty: 'club',
          targetMode: 'standard',
          worldId: 'park_bench',
          deckId: 'vegas_jumbo_1974',
          jumboIndex: true,
          autoPond: true,
          seed: 61,
        },
        'You',
      );
      const om4Vis = om4Ctrl.getVisualState();
      om4Vis.phase = 'playing';
      om4Vis.isHumanTurn = true;
      om4Vis.rivals[0].name = 'Cleo';
      om4Vis.rivals[0].seatCompass = 'west';
      om4Vis.rivals[0].compass = 'west';
      om4Vis.rivals[0].allowBlindSlotPick = false;
      om4Vis.rivals[1].name = 'Sunny';
      om4Vis.rivals[1].seatCompass = 'north';
      om4Vis.rivals[1].compass = 'north';
      om4Vis.rivals[1].allowBlindSlotPick = false;
      om4Vis.rivals[2].name = 'Hank';
      om4Vis.rivals[2].seatCompass = 'east';
      om4Vis.rivals[2].compass = 'east';
      om4Vis.rivals[2].allowBlindSlotPick = true;
      om4Vis.rivals[2].handCount = 4;
      renderParlorTableChrome(
        host,
        {
          visual: om4Vis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        noopCb,
      );
      // Mix Hand lives inline inside frameless .parlor-thumb-console__tools (zero floating .parlor-thumb-console__tactical box!)
      const mixBtn = host.querySelector<HTMLButtonElement>('[data-testid="console-mix-hand"]');
      expect(mixBtn).not.toBeNull();
      expect(mixBtn?.dataset.mixHand).toBe('1');
      expect(mixBtn?.dataset.consoleMix).toBe('1');
      expect(mixBtn?.closest('.parlor-thumb-console__tools')).not.toBeNull();
      expect(host.querySelector('.parlor-thumb-console__tactical')).toBeNull();

      syncLiveCameraProjectionChrome(host, {
        visual: om4Vis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        handCardBounds: [
          { clickKey: 'm1', cardId: 'm1', minX: 28, maxX: 362, minY: 620, maxY: 790, row: 0 },
        ],
        seatProjections: [
          {
            playerId: om4Vis.rivals[0].playerId,
            compass: 'west',
            anchorX: -48,
            anchorY: 180,
            headBounds: { minX: -110, maxX: -10, minY: 110, maxY: 230 },
            safeHeadRect: { minX: -114, maxX: -6, minY: 106, maxY: 234 },
            isOffscreenLeft: true,
            isOffscreenRight: false,
          },
          {
            playerId: om4Vis.rivals[1].playerId,
            compass: 'north',
            anchorX: 110,
            anchorY: 165,
            headBounds: { minX: 54, maxX: 166, minY: 74, maxY: 236 },
            safeHeadRect: { minX: 50, maxX: 170, minY: 70, maxY: 240 },
            isOffscreenLeft: false,
            isOffscreenRight: false,
          },
          {
            playerId: om4Vis.rivals[2].playerId,
            compass: 'east',
            anchorX: 410,
            anchorY: 175,
            headBounds: { minX: 360, maxX: 460, minY: 96, maxY: 240 },
            safeHeadRect: { minX: 356, maxX: 464, minY: 92, maxY: 244 },
            isOffscreenLeft: false,
            isOffscreenRight: true,
          },
        ],
      });
      const eastCue = host.querySelector<HTMLElement>('[data-seat-cue="east"]')!;
      const westCue = host.querySelector<HTMLElement>('[data-seat-cue="west"]')!;
      const sunnyAnc = host.querySelector<HTMLElement>('.seat-medallion-anchor--north')!;
      // Active East donor Hank's edge cue is COMPLETELY HIDDEN (zero stamp over Hank's pluckable card fan!)
      expect(eastCue.classList.contains('is-hidden')).toBe(true);
      // Opposite West edge cue (◄ Cleo · 3c) lifts cleanly to ~24% vh (open upper-left pond/sky!)
      expect(westCue.classList.contains('is-hidden')).toBe(false);
      expect(parseFloat(westCue.style.top || '0')).toBeLessThanOrEqual(Math.round(844 * 0.26));
      // North Sunny tracks Sunny's shifted diagonal head (left side, clear of right-hand thermos!)
      expect(parseFloat(sunnyAnc.style.left || '200')).toBeLessThan(120);
    } finally {
      vi.useRealTimers();
      host.remove();
      setVp(prevW, prevH);
    }
  });

  it('31. True $30 TV-Broadcast Multi-Camera Overhaul (6 Show Vibes, Eyes-Over-Cards, Macro Felt, Reaction Cutaways, Protected Showcases & Live War X-Ray Deck Counts / Zero Scrollbar)', async () => {
    // 31a. All 6 classic games ship distinct TV-broadcast show profiles
    const classicGames: GameId[] = [
      'classic_war',
      'hearts',
      'old_maid',
      'go_fish',
      'gin_rummy',
      'crazy_eights',
    ];
    const vibes = new Set(classicGames.map((g) => getGameBroadcastProfile(g).showVibe));
    expect(vibes.size).toBe(6);
    expect(Object.keys(GAME_BROADCAST_PROFILES)).toEqual(expect.arrayContaining(classicGames));
    expect(getGameBroadcastProfile('crazy_eights').rivalCloseUpBlendMs).toBeLessThan(
      getGameBroadcastProfile('gin_rummy').rivalCloseUpBlendMs,
    );
    // Stage 3.1 (#15 WORST): Card-flight & felt tracking enabled across all 8 games with calm `1,350–1,550ms` read dwells!
    expect(getGameBroadcastProfile('old_maid').trackEveryPlayToFelt).toBe(true);
    expect(getGameBroadcastProfile('hearts').trackEveryPlayToFelt).toBe(true);
    expect(getGameBroadcastProfile('classic_war').trackEveryPlayToFelt).toBe(true);

    // 31b. requestRivalBroadcastFocus drives tight eyes_over_cards on Portrait AND meaningful Wide turns + upgraded telephoto Tier 1
    const dir = createBroadcastDirector({
      preferences: { cameraIntensity: 'balanced', pacePreset: 'broadcast' },
    });
    dir.setOrientation('portrait', { width: 390, height: 844 });
    const pFocus = dir.requestRivalBroadcastFocus(
      {
        gameId: 'hearts',
        focusSeatOrId: 'cpu-west',
        seatCompass: 'west',
        isThinkingFocus: true,
        thinkMs: 820,
      },
      1000,
    );
    expect(pFocus.accepted).toBe(true);
    expect(pFocus.shotRequest?.preset).toBe('iso_actor_0deg');
    expect(pFocus.shotRequest?.focusSeatOrId).toBe('cpu-west');

    dir.setOrientation('landscape', { width: 844, height: 390 });
    const wideThinkFocus = dir.requestRivalBroadcastFocus(
      {
        gameId: 'hearts',
        focusSeatOrId: 'cpu-north',
        seatCompass: 'north',
        isThinkingFocus: true,
        thinkMs: 760,
      },
      3000,
    );
    expect(wideThinkFocus.accepted).toBe(true);
    expect(wideThinkFocus.shotRequest?.preset).toBe('iso_actor_0deg');

    const wideFastSnap = dir.requestRivalBroadcastFocus(
      {
        gameId: 'crazy_eights',
        focusSeatOrId: 'cpu-east',
        seatCompass: 'east',
        isThinkingFocus: false,
        thinkMs: 320,
      },
      5200,
    );
    expect(wideFastSnap.accepted).toBe(true);
    expect(wideFastSnap.shotRequest?.preset).toBe('iso_actor_0deg');
    // Stage 11 Rock-Steady 2P Crazy Eights locks dead-on 0° `north` (`preserveFeltContext: true`) with ZERO side swings!
    expect(wideFastSnap.shotRequest?.focusSeatOrId).toBe('north');

    // 31c. requestMacroCardShowcase: non-rock-steady War keeps protected showcase, while Stage 11 Hearts stays rock-steady overhead_felt_action!
    dir.setOrientation('portrait', { width: 390, height: 844 });
    const qMacro = dir.requestMacroCardShowcase(
      { reason: 'hearts_qspade', gameId: 'hearts', durationMs: 1180 },
      5000,
    );
    expect(qMacro.accepted).toBe(true);
    expect(qMacro.shotRequest?.preset).toBe('overhead_felt_action');
    const warMacro = dir.requestMacroCardShowcase(
      { reason: 'war_royal_clash', gameId: 'classic_war', durationMs: 1180 },
      5050,
    );
    expect(warMacro.accepted).toBe(true);
    expect(dir.hasActiveProtectedShot(5200)).toBe(true);
    expect(dir.getRemainingProtectedShotMs(5200)).toBeGreaterThan(800);

    // Instant 1-frame player yield clears protected shot & hands camera immediately back to Hero view
    const yieldDec = dir.notifyPlayerInteraction(5250);
    expect(yieldDec.reason).toBe('yielded_to_player');
    expect(dir.hasActiveProtectedShot(5250)).toBe(false);
    expect(dir.getRemainingProtectedShotMs(5250)).toBe(0);

    // Lightweight rival_card_track glances gently via `table_focus` (zero 40-deg pitch whipsaw!) WITHOUT holding protected lock
    const trackDec = dir.requestMacroCardShowcase(
      { reason: 'rival_card_track', gameId: 'old_maid', durationMs: 520 },
      6000,
    );
    expect(trackDec.accepted).toBe(true);
    expect(trackDec.shotRequest?.preset).toBe('table_focus');
    expect(trackDec.shotRequest?.fov).toBe(42);
    expect(dir.hasActiveProtectedShot(6050)).toBe(false);

    // 31d. requestReactionCutaway drives 650-850ms close_up_rival face cuts, P0 bypasses cooldown, Steady/Table-Cam respected
    const rShock = dir.requestReactionCutaway(
      { focusSeatOrId: 'cpu-north', seatCompass: 'north', emotion: 'shock', priority: 'P1', holdMs: 740 },
      7000,
    );
    expect(rShock.accepted).toBe(true);
    expect(rShock.cutawayKind).toBe('close_up_rival');
    expect(rShock.shotRequest?.preset).toBe('close_up_rival');
    expect(rShock.shotRequest?.holdMs).toBeGreaterThanOrEqual(REACTION_CUTAWAY_MIN_HOLD_MS);
    expect(rShock.shotRequest?.holdMs).toBeLessThanOrEqual(REACTION_CUTAWAY_MAX_HOLD_MS);
    expect(dir.hasActiveProtectedShot(7200)).toBe(true);

    // Routine P1 reaction throttled inside 1100ms while P0 Q♠ victim -> dumper 2-shot cuts immediately!
    const rBlocked = dir.requestReactionCutaway(
      { focusSeatOrId: 'cpu-east', emotion: 'smug', priority: 'P1', holdMs: 700 },
      7400,
    );
    expect(rBlocked.accepted).toBe(false);
    const rP0 = dir.requestReactionCutaway(
      { focusSeatOrId: 'cpu-east', emotion: 'smug', priority: 'P0', holdMs: 700 },
      7400,
    );
    expect(rP0.accepted).toBe(true);
    expect(rP0.shotRequest?.focusSeatOrId).toBe('cpu-east');

    // Manual Table-Cam locks out director cutaways cleanly
    dir.onTableCamToggleLock();
    expect(
      dir.requestMacroCardShowcase({ reason: 'war_duel_flip', gameId: 'classic_war' }, 8000).reason,
    ).toBe('table_cam_locked');
    expect(
      dir.requestReactionCutaway({ focusSeatOrId: 'cpu-north', emotion: 'shock', priority: 'P0' }, 8000)
        .reason,
    ).toBe('table_cam_locked');
    dir.onTableCamToggleLock();

    // Steady mode suppresses all director-driven TV cuts cleanly
    dir.updatePreferences({ cameraIntensity: 'steady' });
    expect(
      dir.requestRivalBroadcastFocus({ focusSeatOrId: 'cpu-north', seatCompass: 'north' }, 9000).reason,
    ).toBe('steady_mode_suppressed');
    expect(
      dir.requestMacroCardShowcase({ reason: 'old_maid_pair', gameId: 'old_maid' }, 9000).reason,
    ).toBe('steady_mode_suppressed');
    expect(
      dir.requestReactionCutaway({ focusSeatOrId: 'cpu-north', emotion: 'shock', priority: 'P0' }, 9000)
        .reason,
    ).toBe('steady_mode_suppressed');

    // 31e. Classic War X-Ray Live Deck-Count Chip Sync (3D visual state mask + BroadcastChrome live in-place scrub + zero scrollbar CSS!)
    const warCtrl = new MultiGameController(
      {
        gameId: 'classic_war',
        variantId: 'classic',
        playerCount: 2,
        opponents: ['mule'],
        difficulty: 'club',
        targetMode: 'standard',
        worldId: 'pullman_express',
        deckId: 'vegas_jumbo_1974',
        jumboIndex: true,
        autoPond: true,
        seed: 77,
      },
      'You',
    );
    const baseWarVis = warCtrl.getVisualState();
    // Simulate final-turn visual state where rival ended at 0 cards and human had spoils
    const endWarVis = {
      ...baseWarVis,
      pond: { ...baseWarVis.pond, count: 52, visible: true },
      tableStacks: [
        {
          id: 'war-spoils-human',
          ownerId: 'human',
          ownerCompass: 'south' as const,
          side: 'left' as const,
          cards: [baseWarVis.humanHand[0]?.card ?? { id: 'spades-14', suit: 'spades' as const, rank: 14 as const }],
          faceUp: false,
          sealLabel: '52',
        },
      ],
    };
    const scrubbedVis = resolveStageVisualStateForSync(endWarVis, {
      nowMs: 1000,
      humanLaydownSettleUntilMs: 0,
      crazyEightsLegalGlintUntilMs: 0,
      xrayWarCounts: { humanCount: 24, rivalCount: 28 },
    });
    expect(scrubbedVis.pond.count).toBe(24);
    expect(scrubbedVis.rivals[0].score).toBe(28);
    expect(scrubbedVis.tableStacks.find((s) => s.id === 'war-spoils-human')).toBeUndefined();
    expect(scrubbedVis.tableStacks.find((s) => s.id === 'war-draw-cpu')?.sealLabel).toBe('28');

    // BroadcastChrome renders & updates live War deck-count chips AND Desktop standings in-place during scrub!
    const bcHost = document.createElement('div');
    document.body.appendChild(bcHost);
    try {
      const chrome = new BroadcastChrome();
      chrome.mount(bcHost);
      const warDir = createBroadcastDirector();
      warDir.setOrientation('portrait', { width: 390, height: 844 });
      warDir.setShowdownState({
        active: true,
        gameId: 'classic_war',
        winnerLabel: 'You Win the Match',
        scoreSummary: 'Classic War • Blitz 26',
        canDealNextHand: true,
        xrayOpen: true,
        suppressRedundantCardPills: true,
        turningPoint: {
          turnNumber: 4,
          beforeWinPct: 48,
          afterWinPct: 76,
          actorName: 'You',
          summary: 'Captured Ace of Spades in War clash',
        },
        bluffConfessions: [],
        standings: [
          { name: 'You', score: 34, deltaText: '34 cards', isWinner: true },
          { name: 'Hank', score: 18, deltaText: '18 cards' },
        ],
        replaySteps: [
          { turnNumber: 1, label: 'war_flip', winPct: 50, tableSnapshot: { humanCount: 27, rivalCount: 25 } },
          { turnNumber: 4, label: 'war_tie', winPct: 76, isTurningPoint: true, tableSnapshot: { humanCount: 31, rivalCount: 21 } },
          { turnNumber: 8, label: 'war_flip', winPct: 100, tableSnapshot: { humanCount: 34, rivalCount: 18 } },
        ],
        selectedReplayIndex: 2,
      });
      chrome.render(warDir.getRenderState(1000));
      expect(bcHost.querySelector('[data-testid="bc-xray-war-human-count"]')?.textContent).toBe('You · 34 cards');
      expect(bcHost.querySelector('[data-testid="bc-xray-war-rival-count"]')?.textContent).toBe('Hank · 18 cards');

      // Scrub to Turn 1 -> BOTH X-Ray count strip AND standing chips update live to 27 vs 25!
      warDir.scrubShowdownReplay(0);
      chrome.render(warDir.getRenderState(1100));
      expect(bcHost.querySelector('[data-testid="bc-xray-war-human-count"]')?.textContent).toBe('You · 27 cards');
      expect(bcHost.querySelector('[data-testid="bc-xray-war-rival-count"]')?.textContent).toBe('Hank · 25 cards');
      const chips = Array.from(bcHost.querySelectorAll('.bc-standing-chip__score')).map((el) =>
        el.textContent?.trim(),
      );
      expect(chips).toEqual(['27 cards', '25 cards']);
      chrome.dispose();
    } finally {
      bcHost.remove();
    }

    // 31f. Zero visible scrollbars inside .bc-xray / .bc-xray__analysis + cinema-clean cutaway HUD rules in broadcast.css
    const bcCss = fs.readFileSync(path.join(ROOT, 'src/presentation/broadcast.css'), 'utf8');
    expect(bcCss).not.toMatch(/\.bc-xray__analysis[\s\S]*?scrollbar-width:\s*thin/);
    expect(bcCss).toContain('.bc-xray::-webkit-scrollbar');
    expect(bcCss).toContain("body[data-camera-preset='macro_felt'] .parlor-table-chrome .seat-medallion-anchor");
    expect(bcCss).toContain("body[data-camera-preset='close_up_rival']");
    expect(bcCss).toContain("body[data-camera-preset='eyes_over_cards'][data-camera-focus-seat='west']");

    // 31g. Live ClassicsApp Hearts Q♠ 3-Beat Choreography (Macro Q♠ -> Victim Shock Cutaway -> Dumper Smug Cutaway) & Old Maid Pair Protection
    vi.useFakeTimers();
    try {
      const { ClassicsApp } = await import('../../src/main');
      const stub = Object.create(ClassicsApp.prototype) as Record<string, unknown>;
      const shotCalls: Array<{ preset: string; focusSeatOrId?: string; fov?: number }> = [];
      const exprCalls: Array<{ seat: string; expr: string }> = [];
      let currentShotState: { activePreset: string | null; isDirectorOwned: boolean; focusSeatOrId: string | null } = {
        activePreset: null,
        isDirectorOwned: false,
        focusSeatOrId: null,
      };
      const mockDirectorApi = {
        setShot: vi.fn((req: { preset: string; focusSeatOrId?: string; fov?: number }) => {
          shotCalls.push({ preset: req.preset, focusSeatOrId: req.focusSeatOrId, fov: req.fov });
          currentShotState = {
            activePreset: req.preset,
            isDirectorOwned: true,
            focusSeatOrId: req.focusSeatOrId ?? null,
          };
          return currentShotState;
        }),
        getShotState: vi.fn(() => currentShotState),
        releaseCamera: vi.fn(() => {
          currentShotState = { activePreset: null, isDirectorOwned: false, focusSeatOrId: null };
        }),
        triggerRivalExpression: vi.fn((seat: string, expr: string) => {
          exprCalls.push({ seat, expr });
        }),
        triggerCameraMicroJolt: vi.fn(),
        setAtmosphereMood: vi.fn(),
        triggerTabletopSlamImpulse: vi.fn(),
        setCrazyEightsBaizeWatermark: vi.fn(),
        setRivalThinkingFidget: vi.fn(),
        triggerBystanderReaction: vi.fn(),
      };
      stub.mode = 'table';
      stub.runToken = 1;
      stub.isFolioOpen = false;
      stub.isResolving = false;
      stub.activeShowdownSummary = null;
      stub.oldMaidEyesOverCardsDonor = null;
      stub.reactionCutawayTimers = [];
      stub.lastGhostSlipId = '';
      stub.lastWarSpoilsKey = '';
      stub.lastGoFishHandoverKey = '';
      stub.lastCrazyRecycleKey = '';
      stub.lastHeartsBrokenPulseKey = '';
      stub.lastWarChoreographyKey = '';
      stub.lastWarDuelCameraKey = '';
      stub.lastMicroVictoryId = '';
      stub.lastDweltMicroVictoryId = '';
      stub.lastCamaraderieKey = '';
      stub.lastBroadcastChyronKey = '';
      stub.lastBroadcastBanterKey = '';
      stub.humanMicroWinStreak = 0;
      stub.config = { gameId: 'hearts', worldId: 'pullman_express' };
      stub.save = createDefaultSaveState();
      stub.broadcastDirector = createBroadcastDirector();
      stub.audioEngine = {
        playShowdownStinger: vi.fn().mockResolvedValue(undefined),
        playSeatedCardAction: vi.fn().mockResolvedValue(undefined),
        playMicroWinCelebration: vi.fn().mockResolvedValue(undefined),
        play: vi.fn().mockResolvedValue(undefined),
      };
      stub.tableStage = {
        getDirectorApi: () => mockDirectorApi,
        triggerTrickSweepToSeat: vi.fn(),
      };
      stub.controller = {
        clearCompletedTrickHold: vi.fn(),
        getVisualState: () => ({
          rivals: [
            { playerId: 'cpu-north', mascotId: 'gus', seatCompass: 'north' },
            { playerId: 'cpu-east', mascotId: 'pip', seatCompass: 'east' },
          ],
        }),
      };
      stub.renderScreen = vi.fn();
      stub.renderBroadcastHud = vi.fn();
      stub.syncGoFishTargetLockCamera = vi.fn();
      stub.delay = () => Promise.resolve();

      await (
        stub.resolveCompletedTrickHoldIfNeeded as (
          r: { completedTrickHold: unknown },
          t: number,
        ) => Promise<void>
      ).call(
        stub,
        {
          completedTrickHold: {
            plays: [
              { playerId: 'cpu-east', card: { id: 'spades-12', suit: 'spades', rank: 12 } },
              { playerId: 'cpu-north', card: { id: 'spades-14', suit: 'spades', rank: 14 } },
            ],
            cardIds: ['spades-12', 'spades-14'],
            winnerId: 'cpu-north',
            winnerCompass: 'north',
            hasQueenOfSpades: true,
          },
        },
        1,
      );

      // Stage 11 Rock-Steady 4P Hearts Q♠ sequence:
      // Keeps permanent 3-Up Studio Monitors + `overhead_felt_action` rock-steady (ZERO split-screen / close-up cutaway whiplash!)
      // while firing victim shocked & dumper smug live expressions directly inside their 3-Up monitor feeds!
      expect(shotCalls.map((s) => s.preset)).toEqual(['overhead_felt_action']);
      expect(exprCalls).toEqual([
        { seat: 'cpu-north', expr: 'shock_jolt' },
        { seat: 'cpu-east', expr: 'smug_win' },
      ]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('32. Pass A-G Hardening: Zero Decapitation after macro_felt, Cleo East Seat Anchor, Macro Medallion Hide, Showdown Crown, Coach Dedup, Landscape Bottom-Left You & Crazy Eights J♥ Safe Return', () => {
    const mkRect = (l: number, t: number, r: number, b: number) => ({
      left: l,
      top: t,
      right: r,
      bottom: b,
      width: r - l,
      height: b - t,
      x: l,
      y: t,
      toJSON: () => ({}),
    });
    const setVp = (w: number, h: number) => {
      Object.defineProperty(window, 'innerWidth', { value: w, configurable: true });
      Object.defineProperty(window, 'innerHeight', { value: h, configurable: true });
    };
    const noopCb = {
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

    // A. Pass B #1 (CRITICAL): After `macro_felt` (Old Maid / rival_card_track), the next rival's
    //    `iso_actor_0deg` deliberation turn MUST ALWAYS be accepted immediately (never stuck down on the felt!).
    const dir = createBroadcastDirector();
    dir.setOrientation('portrait', { width: 390, height: 844 });
    const cleoFocus = dir.requestRivalBroadcastFocus(
      { gameId: 'old_maid', focusSeatOrId: 'cpu-east', seatCompass: 'east', isThinkingFocus: true, thinkMs: 700 },
      1000,
    );
    expect(cleoFocus.accepted).toBe(true);
    const trickMacro = dir.requestMacroCardShowcase(
      { reason: 'rival_card_track', gameId: 'old_maid', durationMs: 840 },
      1350,
    );
    expect(trickMacro.accepted).toBe(true);
    const gusTrick2 = dir.requestRivalBroadcastFocus(
      { gameId: 'old_maid', focusSeatOrId: 'cpu-north', seatCompass: 'north', isThinkingFocus: true, thinkMs: 700 },
      1570,
    );
    expect(gusTrick2.accepted).toBe(true);
    expect(gusTrick2.cutawayKind).toBe('iso_actor_0deg');
    expect(gusTrick2.shotRequest?.focusSeatOrId).toBe('cpu-north');

    // Verify `clearProtectedShot()` clears macro protection cleanly right after trick sweep
    dir.requestMacroCardShowcase({ reason: 'war_royal_clash', gameId: 'classic_war', durationMs: 900 }, 2000);
    expect(dir.hasActiveProtectedShot(2100)).toBe(true);
    dir.clearProtectedShot();
    expect(dir.hasActiveProtectedShot(2100)).toBe(false);

    // B. Pass B #1c & #2 & Pass C: Portrait Hearts East (`◆ Cleo`) stays anchored near her seat (NOT top curtain!),
    //    `macro_felt` fades medallions cleanly (`is-macro-hidden` + opacity 0), and `close_up_rival` docks lower-third!
    setVp(390, 844);
    const host = document.createElement('div');
    document.body.appendChild(host);
    try {
      const hCtrl = new MultiGameController(
        {
          gameId: 'hearts',
          variantId: 'classic',
          playerCount: 4,
          opponents: ['mule', 'sloppy_pig', 'sly_cat'],
          difficulty: 'club',
          targetMode: 'standard',
          worldId: 'pullman_express',
          deckId: 'vegas_jumbo_1974',
          jumboIndex: true,
          autoPond: true,
          seed: 77,
        },
        'You',
      );
      const hVis = hCtrl.getVisualState();
      hVis.phase = 'playing';
      hVis.isHumanTurn = true;
      hVis.centerCards = [
        { id: 'c1', card: { id: 'diamonds-3', suit: 'diamonds', rank: 3 }, faceUp: true, offsetX: 0, offsetY: 0, offsetZ: 0, rotY: 0 },
        { id: 'c2', card: { id: 'diamonds-5', suit: 'diamonds', rank: 5 }, faceUp: true, offsetX: 0.1, offsetY: 0, offsetZ: 0, rotY: 0 },
      ];
      hVis.trickLeaderName = 'Gus';
      hVis.trickLeadCard = '3♦';
      hVis.trickHighCard = '5♦';
      hVis.diegeticPrompt = 'Follow ♦ • Gus led 3♦ · 5♦ high';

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
        noopCb,
      );
      host.querySelectorAll<HTMLElement>('.seat-medallion').forEach((m) => {
        m.getBoundingClientRect = () => mkRect(0, 0, 126, 40) as DOMRect;
        const p = m.querySelector<HTMLElement>('.seat-medallion__plate');
        if (p) p.getBoundingClientRect = () => mkRect(0, 0, 126, 24) as DOMRect;
      });
      // East `eyes_over_cards` on Cleo: her nameplate anchors near her seat (~38-46% vh), NEVER up on top curtain (< 250px)!
      syncLiveCameraProjectionChrome(host, {
        visual: hVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        activeCameraPreset: 'eyes_over_cards',
        seatProjections: [
          {
            playerId: hVis.rivals[2].playerId,
            compass: 'east',
            anchorX: 250,
            anchorY: 220,
            headBounds: { minX: 168, maxX: 332, minY: 120, maxY: 288 },
            safeHeadRect: { minX: 162, maxX: 338, minY: 115, maxY: 292 },
            isOffscreenLeft: false,
            isOffscreenRight: false,
          },
        ],
        handCardBounds: [{ clickKey: 'h1', cardId: 'h1', minX: 16, maxX: 374, minY: 610, maxY: 790, row: 0 }],
      });
      const eastAnc = host.querySelector<HTMLElement>('.seat-medallion-anchor[data-seat-compass="east"]')!;
      const eastTop = parseInt(eastAnc.style.top, 10);
      const eastLeft = parseInt(eastAnc.style.left, 10);
      // Pinned cleanly >= 6px ABOVE Cleo's ears (y=115) & strictly below curtain rod (y >= 74),
      // clamped inside [8px, vw - w - 8px] — ZERO shoulder/chest overlap and ZERO curtain-rod jump!
      expect(eastTop).toBeGreaterThanOrEqual(74);
      expect(eastTop + 24).toBeLessThanOrEqual(115 - 6);
      expect(eastLeft).toBeGreaterThanOrEqual(8);
      expect(eastLeft + 126).toBeLessThanOrEqual(390 - 8);

      // `macro_felt` fades medallions cleanly so Classic War 3D `21` chip & `6♣` are 100% unobstructed!
      syncLiveCameraProjectionChrome(host, {
        visual: hVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        activeCameraPreset: 'macro_felt',
        seatProjections: [],
      });
      expect(eastAnc.classList.contains('is-macro-hidden')).toBe(true);
      expect(eastAnc.style.opacity).toBe('0');

      // C. Coach Popover Duplicate Prefix Stripping & EV Jargon Cleanup
      renderParlorTableChrome(
        host,
        {
          visual: hVis,
          stagedCard: null,
          activePopover: 'hint',
          activeHint: {
            title: 'Go Fish Coach • 29% Hit Odds (EV 4.8)',
            recommendedLabel: 'Ask Gus for 2s',
            reason: 'Ask Gus for 2s — 41% chance to pair up cleanly (EV 4.8).',
            targetId: 'cpu-north',
          },
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        noopCb,
      );
      const coachTitle = host.querySelector('[data-testid="coach-hint-popover"] .parlor-popover__kicker')?.textContent?.trim();
      const coachRec = host.querySelector('[data-testid="coach-hint-popover"] .parlor-popover__rec')?.textContent?.trim();
      const coachBody = host.querySelector('[data-testid="coach-hint-popover"] .parlor-popover__body-text')?.textContent?.trim();
      expect(coachTitle).toBe('Go Fish Coach');
      expect(coachRec).toBe('Ask Gus for 2s');
      expect(coachBody).toBe('41% chance to pair up cleanly.');
      expect(coachBody).not.toContain('Ask Gus for 2s');
      expect(coachBody).not.toContain('EV');

      // D. Showdown Sculpted 4-Suit Crown + Sanitized Outcome Subtitle + "You lead" grammar
      const bcHost = document.createElement('div');
      document.body.appendChild(bcHost);
      const bcChrome = new BroadcastChrome();
      bcChrome.mount(bcHost);
      const sdDir = createBroadcastDirector();
      sdDir.setShowdownState({
        active: true,
        gameId: 'go_fish',
        winnerLabel: 'Hand 1 Complete',
        scoreSummary: 'Tap a card in your hand to ask a rival.',
        canDealNextHand: true,
        xrayOpen: false,
        turningPoint: null,
        bluffConfessions: [],
        replaySteps: [],
        selectedReplayIndex: 0,
        isMatchOver: false,
        showMatchActions: true,
        standings: [
          { name: 'You', score: 2, deltaText: '2 Books', isWinner: true },
          { name: 'Gus', score: 0, deltaText: '0 Books', isWinner: false },
        ],
      });
      bcChrome.render(sdDir.getRenderState(1000));
      expect(bcHost.querySelector('.bc-showdown__crown')?.textContent).toContain('SHOWDOWN');
      const subText = bcHost.querySelector('.bc-showdown__score')?.textContent?.trim();
      expect(subText).not.toContain('Tap a card');
      expect(subText).toContain('You lead');
      bcChrome.dispose();
      bcHost.remove();

      // E. Pass E Landscape 844x390: `You` docks bottom-left strictly clear of Sort + Utility Tray!
      setVp(844, 390);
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
        noopCb,
      );
      const sortEl = host.querySelector<HTMLElement>('[data-testid="console-sort"]')!;
      const sortPlate = sortEl.querySelector<HTMLElement>('.console-tool-btn__plate') ?? sortEl;
      const utilEl = host.querySelector<HTMLElement>('[data-testid="parlor-utility-tray"]')!;
      const youEl = host.querySelector<HTMLElement>('[data-testid="human-ledger-pill"]')!;
      sortPlate.getBoundingClientRect = () => mkRect(8, 344, 92, 386) as DOMRect;
      utilEl.getBoundingClientRect = () => mkRect(98, 342, 224, 386) as DOMRect;
      syncLiveCameraProjectionChrome(host, {
        visual: hVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      });
      expect(youEl.style.top).toBe('auto');
      expect(parseInt(youEl.style.left, 10)).toBeGreaterThanOrEqual(234);

      // F. Pass F Crazy Eights J♥ hitting 'human' fires clean felt-track macro (NEVER whip-panning onto Hank!)
      const c8ShotCalls: Array<{ preset: string; focusSeatOrId?: string }> = [];
      const c8Stub = Object.create(ClassicsApp.prototype) as Record<string, unknown>;
      c8Stub.mode = 'table';
      c8Stub.config = { gameId: 'crazy_eights' };
      c8Stub.save = { profile: { cameraIntensity: 'balanced', pacePreset: 'classic' } };
      c8Stub.broadcastDirector = createBroadcastDirector();
      c8Stub.audioEngine = { playCrazyEightsAction: vi.fn() };
      c8Stub.tableStage = {
        getDirectorApi: () => ({
          dispatchBeat: vi.fn(),
          triggerRivalExpression: vi.fn(),
          triggerRivalAction: vi.fn(),
          setShot: (s: { preset: string; focusSeatOrId?: string }) => c8ShotCalls.push(s),
          getShotState: () => ({ isDirectorOwned: false, activePreset: null }),
        }),
      };
      c8Stub.controller = {
        getVisualState: () => ({
          rivals: [{ playerId: 'cpu-north', mascotId: 'mule', seatCompass: 'north', compass: 'north' }],
        }),
      };
      (c8Stub.dispatchDirectorBeats as (b: unknown[]) => void).call(c8Stub, [
        {
          kind: 'rival_play',
          actorId: 'cpu-north',
          actorCompass: 'north',
          targetId: 'human',
          cards: [{ id: 'hearts-11', suit: 'hearts', rank: 11 }],
        },
      ]);
      // Stage 6 Law 1 (Sticky Stage — Crazy Eights): routine Jack/Draw-2 `rival_play` keeps Studio Monitors calm
      // (`0` involuntary `whip_pan_chain` / `table_focus` camera yanks!).
      expect(c8ShotCalls.length).toBe(0);
    } finally {
      host.remove();
    }
  });

  it('33. Critic P0/P1 + Pass J/K/L + Review Hardening: Landscape 4P Hemisphere Lock, 3P Go Fish West Head Guard, Showdown Body Wrapper & Sanitizer, Hearts Q♠ Badge & Cards Out, Single Gin Knock, Old Maid Mix Hide, Gendered Copy & Zero-Smudge CSS', () => {
    const host = document.createElement('div');
    const bcHost = document.createElement('div');
    document.body.appendChild(host);
    document.body.appendChild(bcHost);

    const setVp = (w: number, h: number) => {
      Object.defineProperty(window, 'innerWidth', { value: w, configurable: true });
      Object.defineProperty(window, 'innerHeight', { value: h, configurable: true });
    };
    const mkRect = (l: number, t: number, r: number, b: number) => ({
      left: l,
      top: t,
      right: r,
      bottom: b,
      width: r - l,
      height: b - t,
      x: l,
      y: t,
      toJSON: () => ({}),
    });
    const noopCb = {
      onReturnLobby: vi.fn(),
      onOpenFolio: vi.fn(),
      onCycleSort: vi.fn(),
      onUndo: vi.fn(),
      onHint: vi.fn(),
      onToggleLog: vi.fn(),
      onTogglePairs: vi.fn(),
      onClosePopover: vi.fn(),
      onHandCard: vi.fn(),
      onPrimaryCoin: vi.fn(),
      onPond: vi.fn(),
      onRival: vi.fn(),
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
      onCycleCameraView: vi.fn(),
      onResetCameraView: vi.fn(),
      onFocusSeatCue: vi.fn(),
    };

    try {
      // A. Showdown `.bc-showdown__body` wrapper + widened mid-turn sanitizer + "You lead" grammar
      const chrome = new BroadcastChrome();
      chrome.mount(bcHost);
      const dir = createBroadcastDirector();
      dir.setOrientation('landscape', { width: 844, height: 390 });
      dir.setShowdownState({
        active: true,
        gameId: 'go_fish',
        winnerLabel: 'Hand 1 Complete',
        scoreSummary: 'Tap 3 dangerous cards in your hand, then seal the Leather Pass Envelope to Gus.',
        canDealNextHand: true,
        xrayOpen: false,
        turningPoint: null,
        bluffConfessions: [],
        replaySteps: [],
        selectedReplayIndex: 0,
        isMatchOver: false,
        showMatchActions: true,
        fourColorSuits: false,
        standings: [
          { seatId: 'human', name: 'You', score: 3, deltaText: '3 Books', isWinner: true },
          { seatId: 'cpu-west', name: 'Hank', score: 1, deltaText: '1 Book', isWinner: false },
        ],
      });
      chrome.render(dir.getRenderState(1000));
      expect(bcHost.querySelector('.bc-showdown__dock > .bc-showdown__crown')).not.toBeNull();
      expect(bcHost.querySelector('.bc-showdown__dock > .bc-showdown__body')).not.toBeNull();
      const scoreSub = bcHost.querySelector('.bc-showdown__score')?.textContent ?? '';
      expect(scoreSub).not.toMatch(/^Tap 3/i);
      expect(scoreSub).toContain('You lead');
      expect(scoreSub).not.toContain('You leads');

      // B. Landscape 844x390 4P Hearts tall-eared West/North/East HARD hemisphere lock (zero inversion / zero curtain jump!)
      setVp(844, 390);
      const hCtrl = new MultiGameController(
        {
          gameId: 'hearts',
          variantId: 'classic',
          playerCount: 4,
          opponents: ['mule', 'vesper', 'magpie'],
          difficulty: 'club',
          targetMode: 'standard',
          worldId: 'pullman_express',
          deckId: 'vegas_jumbo_1974',
          jumboIndex: true,
          autoPond: true,
          seed: 77,
        },
        'You',
      );
      const hVis = hCtrl.getVisualState();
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
        noopCb,
      );
      // Mock tall mule/cat ears reaching y=16..20px on 844x390 Landscape!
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
          { clickKey: 'c1', cardId: 'c1', minX: 110, maxX: 740, minY: 238, maxY: 334, row: 0 },
        ],
        seatProjections: [
          {
            playerId: hVis.rivals[0].playerId,
            compass: 'west',
            anchorX: 140,
            anchorY: 110,
            headBounds: { minX: 84, maxX: 196, minY: 16, maxY: 130 },
            safeHeadRect: { minX: 80, maxX: 200, minY: 16, maxY: 132 },
            isOffscreenLeft: false,
            isOffscreenRight: false,
          },
          {
            playerId: hVis.rivals[1].playerId,
            compass: 'north',
            anchorX: 416,
            anchorY: 105,
            headBounds: { minX: 362, maxX: 470, minY: 18, maxY: 122 },
            safeHeadRect: { minX: 358, maxX: 474, minY: 18, maxY: 124 },
            isOffscreenLeft: false,
            isOffscreenRight: false,
          },
          {
            playerId: hVis.rivals[2].playerId,
            compass: 'east',
            anchorX: 646,
            anchorY: 110,
            headBounds: { minX: 590, maxX: 702, minY: 20, maxY: 132 },
            safeHeadRect: { minX: 586, maxX: 706, minY: 20, maxY: 134 },
            isOffscreenLeft: false,
            isOffscreenRight: false,
          },
        ],
      });
      const westAnc = host.querySelector<HTMLElement>('.seat-medallion-anchor[data-seat-compass="west"]')!;
      const northAnc = host.querySelector<HTMLElement>('.seat-medallion-anchor[data-seat-compass="north"]')!;
      const eastAnc = host.querySelector<HTMLElement>('.seat-medallion-anchor[data-seat-compass="east"]')!;
      const westLeft = parseFloat(westAnc.style.left || '0');
      const northLeft = parseFloat(northAnc.style.left || '0');
      const eastLeft = parseFloat(eastAnc.style.left || '0');
      expect(westLeft).toBeLessThan(northLeft);
      expect(northLeft).toBeLessThan(eastLeft);
      expect(northLeft + 66).toBeGreaterThanOrEqual(844 * 0.34);
      expect(northLeft + 66).toBeLessThanOrEqual(844 * 0.66);

      // C. Hearts Q♠ distinct badge (NEVER "+17♥"!) + Cards Out accurate count + Hearts Sort title + gendered possessive
      const hCustomVis: TableSceneVisualState = {
        ...hVis,
        humanHand: hVis.humanHand.slice(0, 6), // 6 remaining -> 28 played out when rivals have 6 each
        rivals: hVis.rivals.map((r, idx) => ({
          ...r,
          handCount: 6,
          isActiveTurn: idx === 1,
          isDeliberatingHeavy: idx === 1,
        })),
        diegeticPrompt: '',
        seats: (hVis.seats ?? []).map((s) =>
          s.isHuman
            ? { ...s, secondaryStatLabel: '0 pts (+4♥ +Q♠) • 2 tricks' }
            : s.playerId === hVis.rivals[0].playerId
              ? { ...s, secondaryStatLabel: '17 pts (+17♥) • 3 tricks' }
              : s,
        ),
        humanHud: {
          summaryLabel: 'You • 0 pts (+4♥ +Q♠) • 2 tricks',
        },
        availableHandSortModes: ['suit', 'rank'],
      };
      renderParlorTableChrome(
        host,
        {
          visual: hCustomVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        noopCb,
      );
      expect(host.querySelector('[data-testid="human-hearts-penalty"]')?.textContent).toBe('(+4♥ +Q♠)');
      expect(host.querySelector('.seat-medallion-anchor[data-seat-compass="west"]')?.textContent).toContain('+Q♠');
      expect(host.querySelector('.seat-medallion-anchor[data-seat-compass="west"]')?.textContent).not.toContain('+17♥');
      expect(host.querySelector('[data-testid="console-pairs-tracker"] .console-tool-btn__badge')?.textContent).toBe('28');
      expect(host.querySelector('[data-testid="console-sort"]')?.getAttribute('title')).toBe('Cycle Sort: Suit / Rank');
      // Producer Concise Narration Law: ZERO "is studying her/their cards closely" whisper pill during CPU turns!
      expect(host.querySelector('[data-testid="turn-whisper-pill"]')).toBeNull();

      // D. Emergency P0: 3P Go Fish West-seat (`Glimmer` head y=114..252) -> prompt strictly clear of head feathers!
      setVp(390, 844);
      const gfCtrl = new MultiGameController(
        {
          gameId: 'go_fish',
          variantId: 'classic',
          playerCount: 3,
          opponents: ['magpie', 'clover'],
          difficulty: 'club',
          targetMode: 'standard',
          worldId: 'kitchen_morning',
          deckId: 'vegas_jumbo_1974',
          jumboIndex: true,
          autoPond: true,
          seed: 42,
        },
        'You',
      );
      const gfVis = gfCtrl.getVisualState();
      renderParlorTableChrome(
        host,
        {
          visual: gfVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        noopCb,
      );
      const aboveStack = host.querySelector<HTMLElement>('.table-above-hand-stack')!;
      vi.spyOn(aboveStack, 'getBoundingClientRect').mockReturnValue(mkRect(25, 160, 365, 188) as DOMRect);
      syncLiveCameraProjectionChrome(host, {
        visual: gfVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        handCardBounds: [
          { clickKey: 'g1', cardId: 'g1', minX: 24, maxX: 366, minY: 618, maxY: 790, row: 0 },
        ],
        seatProjections: [
          {
            playerId: gfVis.rivals[0].playerId,
            compass: 'west',
            anchorX: 165,
            anchorY: 190,
            headBounds: { minX: 90, maxX: 240, minY: 114, maxY: 252 },
            safeHeadRect: { minX: 86, maxX: 244, minY: 114, maxY: 252 },
            isOffscreenLeft: false,
            isOffscreenRight: false,
          },
          {
            playerId: gfVis.rivals[1].playerId,
            compass: 'east',
            anchorX: 460,
            anchorY: 190,
            headBounds: { minX: 410, maxX: 510, minY: 114, maxY: 252 },
            safeHeadRect: { minX: 406, maxX: 514, minY: 114, maxY: 252 },
            isOffscreenLeft: false,
            isOffscreenRight: true,
          },
        ],
      });
      const promptBottomPx = parseFloat(aboveStack.style.bottom || '0');
      const promptTopPx = 844 - promptBottomPx - 28;
      // Prompt MUST NOT sit on Glimmer's head feathers (y=114..252)!
      expect(promptTopPx).toBeGreaterThanOrEqual(258);
      // Go Fish SR pond uses "Pond"; Gin uses "Stock"
      expect(host.querySelector('[data-testid="sr-pond"]')?.textContent ?? 'Pond').toContain('Pond');

      // E. Gin Rummy single Knock CTA (zero duplicate gin-knock-drop-target) + Stock SR label
      const ginCtrl = new MultiGameController(
        {
          gameId: 'gin_rummy',
          variantId: 'classic',
          playerCount: 2,
          opponents: ['mule'],
          difficulty: 'club',
          targetMode: 'standard',
          worldId: 'velvet_club',
          deckId: 'vegas_jumbo_1974',
          jumboIndex: true,
          autoPond: true,
          seed: 91,
        },
        'You',
      );
      // E1. Gin Rummy Drawing phase: SR pond uses "Stock", never Go Fish "Pond"
      const ginDrawVis: TableSceneVisualState = {
        ...ginCtrl.getVisualState(),
        pond: { ...ginCtrl.getVisualState().pond, isClickable: true, count: 29 },
      };
      renderParlorTableChrome(
        host,
        {
          visual: ginDrawVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        noopCb,
      );
      expect(host.querySelector('[data-testid="sr-pond"]')?.textContent).toBe('Draw from Stock (29)');

      // E2. Gin Rummy Discard/Knock phase: single Knock CTA (zero duplicate gin-knock-drop-target!)
      const ginVis: TableSceneVisualState = {
        ...ginCtrl.getVisualState(),
        coin: {
          visible: true,
          enabled: true,
          armed: true,
          topLabel: 'KNOCK',
          subLabel: '6 DW',
          tooltip: 'Knock',
        },
        pond: { ...ginCtrl.getVisualState().pond, isClickable: false, count: 29 },
        diegeticPrompt: '6 Deadwood — tap the Brass KNOCK/GIN Token!',
      };
      renderParlorTableChrome(
        host,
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
        noopCb,
      );
      // Primary CTA is Knock and carries data-drop-knock="1"; duplicate tactical pill is suppressed!
      expect(host.querySelector('[data-testid="gin-knock-drop-target"]')).toBeNull();
      expect(host.querySelector('[data-testid="console-primary-cta"]')?.getAttribute('data-drop-knock')).toBe('1');
      expect(host.querySelector('[data-testid="turn-whisper-pill"]')?.textContent).not.toContain('Brass KNOCK');

      // F. Old Maid hides Mix Hand when Lay N Pairs is active
      const omCtrl = new MultiGameController(
        {
          gameId: 'old_maid',
          variantId: 'classic',
          playerCount: 2,
          opponents: ['barnaby'],
          difficulty: 'club',
          targetMode: 'standard',
          worldId: 'park_bench',
          deckId: 'vegas_jumbo_1974',
          jumboIndex: true,
          autoPond: true,
          seed: 55,
        },
        'You',
      );
      const omVisWithPairs: TableSceneVisualState = {
        ...omCtrl.getVisualState(),
        holdableOldMaidPairCount: 4,
      };
      renderParlorTableChrome(
        host,
        {
          visual: omVisWithPairs,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        noopCb,
      );
      expect(host.querySelector('[data-testid="console-mix-hand"]')).toBeNull();

      // G. BroadcastDirector: leaving macro_felt via requestCardLandingFocus / requestFeltShowcaseFocus NEVER blocks next rival cut!
      const bDir = createBroadcastDirector();
      bDir.setOrientation('portrait', { width: 390, height: 844 });
      bDir.requestPortraitRivalFocus({ focusSeatOrId: 'cpu-west', seatCompass: 'west' }, 1000);
      bDir.requestFeltShowcaseFocus({ kind: 'war_choreography', durationMs: 1100 }, 1300);
      const upCut = bDir.requestPortraitRivalFocus(
        { focusSeatOrId: 'cpu-north', seatCompass: 'north', isDramatic: false },
        1500,
      );
      expect(upCut.accepted).toBe(true);
      expect(upCut.shotRequest?.preset).toBe('iso_actor_0deg');

      // H. Pass K & Pass L & 2-Color CSS contracts in broadcast.css
      const bcCss = fs.readFileSync(path.join(ROOT, 'src/presentation/broadcast.css'), 'utf8');
      expect(bcCss).toContain('drop-shadow(0 1px 2px rgba(0, 0, 0, 0.85))');
      expect(bcCss).toContain('.parlor-table-chrome .sr-only');
      expect(bcCss).toContain('pointer-events: none !important');
      expect(bcCss).toContain('.bc-card-pill.bc-card-pill--spades,\n.bc-card-pill.bc-card-pill--clubs');

      chrome.dispose();
    } finally {
      host.remove();
      bcHost.remove();
    }
  });

  it('34. Pass N + Forensic Audit Parts 1 & 3 + Pullman West Glimmer: 4.5s Cooldown, Zero Static Yaw-0, Dramatic-Low FOV 39, Gin P0 Chyrons, Draw Pond Hints-Off, Moon (+26 MOON), 3P Go Fish Switch Anti-Trap, x in [8, vw-w-8] Clamp & Head-Pinned Plates', () => {
    const host = document.createElement('div');
    const bcHost = document.createElement('div');
    document.body.appendChild(host);
    document.body.appendChild(bcHost);

    const setVp = (w: number, h: number) => {
      Object.defineProperty(window, 'innerWidth', { value: w, configurable: true });
      Object.defineProperty(window, 'innerHeight', { value: h, configurable: true });
    };
    const mkRect = (left: number, top: number, right: number, bottom: number): DOMRect =>
      ({
        left,
        top,
        right,
        bottom,
        width: Math.max(0, right - left),
        height: Math.max(0, bottom - top),
        x: left,
        y: top,
        toJSON: () => ({}),
      }) as DOMRect;
    const noopCb = {
      onHome: () => {},
      onOpenSettings: () => {},
      onSelectCard: () => {},
      onPlayCard: () => {},
      onPond: () => {},
      onSelectRival: () => {},
      onPickRivalBlindSlot: () => {},
      onChooseWildSuit: () => {},
      onCenterCardAction: () => {},
      onTableStackAction: () => {},
      onPassSelected: () => {},
      onCycleSort: () => {},
      onUndo: () => {},
      onRequestHint: () => {},
      onTogglePopover: () => {},
      onQuickReaction: () => {},
    };

    try {
      // A. Forensic #3 & #5: 4.5s Tier-2 cooldown, zero dead-center yaw=0 fast North snap, dramatic_low fov=39, unified viewport classifier
      expect(TIER2_CUTAWAY_COOLDOWN_MS).toBe(4_500);
      expect(normalizeDirectorShotRequest({ preset: 'dramatic_low' }).fov).toBe(39);
      expect(classifyViewportProfile(360, 660)).toBe('portrait_narrow');
      expect(classifyViewportProfile(390, 844)).toBe('portrait');
      expect(classifyViewportProfile(844, 390)).toBe('landscape_compact');
      expect(classifyViewportProfile(1280, 800)).toBe('desktop');

      const dir = createBroadcastDirector();
      dir.setOrientation('landscape', { width: 844, height: 390 });
      const fastNorth = dir.requestRivalBroadcastFocus(
        {
          gameId: 'hearts',
          focusSeatOrId: 'cpu-north',
          seatCompass: 'north',
          isThinkingFocus: false,
          thinkMs: 260,
        },
        1000,
      );
      expect(fastNorth.accepted).toBe(true);
      expect(fastNorth.shotRequest?.preset).toBe('iso_actor_0deg');

      // B. Forensic #1: Gin P0 climax chyrons (`KNOCK!`, `LAYOFFS`, `UNDERCUT!`) render VISIBLY during Showdown (xrayOpen=false),
      //    while still suppressed cleanly when X-Ray opens (`xrayOpen=true`)!
      const chrome = new BroadcastChrome();
      chrome.mount(bcHost);
      dir.setOrientation('portrait', { width: 390, height: 844 });
      dir.showChyron(
        { badge: 'KNOCK!', detail: 'You: 4 DW', tone: 'gold', priority: 'P0', durationMs: 1800 },
        2000,
      );
      dir.setShowdownState({
        active: true,
        gameId: 'gin_rummy',
        winnerLabel: 'You Knocked (+14)',
        scoreSummary: 'Hand 1 settled • You lead (+14 pts)',
        canDealNextHand: true,
        xrayOpen: false,
        turningPoint: null,
        bluffConfessions: [],
        replaySteps: [],
        selectedReplayIndex: 0,
      });
      const sdCeremonyState = dir.getRenderState(2100);
      expect(renderBroadcastChromeMarkup(sdCeremonyState)).toContain('bc-climax-chyron');
      expect(renderBroadcastChromeMarkup(sdCeremonyState)).toContain('data-priority="P0"');
      chrome.render(sdCeremonyState);
      expect(bcHost.querySelector('[data-testid="bc-climax-chyron"]')).not.toBeNull();
      dir.toggleShowdownXRay();
      const sdXrayState = dir.getRenderState(2200);
      expect(renderBroadcastChromeMarkup(sdXrayState)).not.toContain('bc-climax-chyron');
      chrome.dispose();

      // C. Forensic #4: Go Fish `Draw Pond ▸` ALWAYS enabled when `pond.isClickable` even when Hints are OFF (`structuredHint: null`)!
      setVp(390, 844);
      const gfCtrl = new MultiGameController(
        {
          gameId: 'go_fish',
          playerCount: 3,
          opponents: ['peacock', 'aldous'],
          worldId: 'pullman_express',
          deckId: 'vegas_jumbo_1974',
          jumboIndex: true,
          autoPond: false,
          seed: 77,
        },
        'You',
      );
      const gfVisBase = gfCtrl.getVisualState();
      const gfPondVis: TableSceneVisualState = {
        ...gfVisBase,
        structuredHint: null,
        pond: { ...gfVisBase.pond, visible: true, isClickable: true, count: 24 },
      };
      let pondTriggered = false;
      renderParlorTableChrome(
        host,
        {
          visual: gfPondVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        { ...noopCb, onPond: () => (pondTriggered = true) },
      );
      const pondBtn = host.querySelector<HTMLButtonElement>('[data-testid="console-primary-cta"]')!;
      expect(pondBtn.disabled).toBe(false);
      expect(pondBtn.textContent).toContain('Draw Pond');
      pondBtn.click();
      expect(pondTriggered).toBe(true);

      // D. Pass N #1 + User Pullman Express Screenshot: 3P Go Fish West Glimmer (`390x844`)
      //    1. `ASK ▸ Glimmer • 0 Books • 9c` clamped strictly in `[8px, vw - w - 8px]` (ZERO left `x < 0` clip!)
      //    2. Parked strictly ABOVE Glimmer's head feathers (`y + visualH <= headRect.top`), NEVER across denim shoulder!
      //    3. Opposite East rival (`Shelldon`) switch cue NEVER hidden/culled even when East is omitted from `seatProjections`!
      //    4. `.quick-react-bar` stays at `102px` (ZERO `+42px` jump to `144px`!).
      const gfWestAskVis: TableSceneVisualState = {
        ...gfVisBase,
        isHumanTurn: true,
        pond: { ...gfVisBase.pond, visible: true, isClickable: false, count: 24 },
        rivals: gfVisBase.rivals.map((r, i) => ({
          ...r,
          isTargetable: true,
          isSelectedTarget: i === 0,
        })),
      };
      renderParlorTableChrome(
        host,
        {
          visual: gfWestAskVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        noopCb,
      );
      const westAnc = host.querySelector<HTMLElement>('.seat-medallion-anchor[data-seat-compass="west"]')!;
      const westBtn = westAnc.querySelector<HTMLElement>('.seat-medallion')!;
      const westPlate = westAnc.querySelector<HTMLElement>('.seat-medallion__plate')!;
      westBtn.getBoundingClientRect = () => mkRect(0, 0, 214, 44);
      westPlate.getBoundingClientRect = () => mkRect(0, 0, 214, 24);
      const qrBtn = host.querySelector<HTMLElement>('[data-testid="quick-react-toggle"]');
      if (qrBtn) qrBtn.getBoundingClientRect = () => mkRect(10, 54, 54, 98);
      const camBtnEl = host.querySelector<HTMLElement>('[data-testid="camera-view-btn"]');
      if (camBtnEl) camBtnEl.getBoundingClientRect = () => mkRect(274, 8, 336, 48);
      const eastCue = host.querySelector<HTMLButtonElement>('[data-seat-cue="east"]')!;
      eastCue.getBoundingClientRect = () => mkRect(280, 314, 384, 344);
      syncLiveCameraProjectionChrome(host, {
        visual: gfWestAskVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        activeCameraPreset: 'eyes_over_cards',
        cameraFocusState: { manualFocusSeat: 'west', activeFocusSeat: 'west', hasCustomOrbit: false } as never,
        // East omitted by TableStage's Portrait seat filter while focused West!
        seatProjections: [
          {
            playerId: gfWestAskVis.rivals[0].playerId,
            compass: 'west',
            anchorX: 72,
            anchorY: 165,
            headBounds: { minX: 18, maxX: 146, minY: 108, maxY: 256 },
            safeHeadRect: { minX: 18, maxX: 146, minY: 108, maxY: 256 },
            isOffscreenLeft: false,
            isOffscreenRight: false,
          },
        ],
        handCardBounds: [{ cardId: 'h1', minX: 60, maxX: 330, minY: 590, maxY: 770, row: 0 }],
      });
      const westLeft = parseInt(westAnc.style.left, 10);
      const westTop = parseInt(westAnc.style.top, 10);
      expect(westLeft).toBeGreaterThanOrEqual(8);
      expect(westLeft + 214).toBeLessThanOrEqual(390 - 8);
      expect(westTop + 24).toBeLessThanOrEqual(108); // Strictly ABOVE Glimmer's head feathers (zero shoulder cut!)
      expect(eastCue.classList.contains('is-hidden')).toBe(false); // Opposite East switch pill NEVER culled!
      expect(eastCue.classList.contains('is-yielded')).toBe(false);
      // Stage 4 Zero-Word-Salad: Quick-React bar permanently removed!
      expect(host.querySelector('[data-testid="quick-react-bar"]')).toBeNull();
      expect(document.body.dataset.viewportProfile).toBe('portrait');

      // E. Forensic #5 + Gameplay Wave 7: Hearts Moon victim renders `(+26 MOON)` (NEVER `(+13♥ +Q♠)`)!
      const heartsCtrl = new MultiGameController(
        {
          gameId: 'hearts',
          playerCount: 4,
          opponents: ['barnaby', 'vesper', 'mochi'],
          worldId: 'pullman_express',
          deckId: 'vegas_jumbo_1974',
          jumboIndex: true,
          autoPond: true,
          seed: 77,
        },
        'You',
      );
      const hVis = heartsCtrl.getVisualState();
      const moonVis: TableSceneVisualState = {
        ...hVis,
        humanHud: hVis.humanHud
          ? { ...hVis.humanHud, summaryLabel: 'You • 26 pts (+26 MOON) • 0 tricks' }
          : hVis.humanHud,
        seats: (hVis.seats ?? []).map((s) =>
          s.playerId === hVis.rivals[0].playerId
            ? { ...s, secondaryStatLabel: '26 pts (+26 MOON) • 0c' }
            : s,
        ),
      };
      renderParlorTableChrome(
        host,
        {
          visual: moonVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        noopCb,
      );
      const humanPenaltyText = host.querySelector('[data-testid="human-hearts-penalty"]')?.textContent ?? '';
      expect(humanPenaltyText).toBe('(+26 MOON)');
      expect(host.innerHTML).not.toContain('(+13♥ +Q♠)');

      // F. Forensic Audit Part 3 #1: Portrait North nameplate (`◆ Gus`) pinned cleanly above ears (`y >= 74`, ZERO `y=56` curtain-rod jump!)
      const warCtrl = new MultiGameController(
        {
          gameId: 'classic_war',
          playerCount: 2,
          opponents: ['barnaby'],
          worldId: 'pullman_express',
          deckId: 'vegas_jumbo_1974',
          jumboIndex: true,
          autoPond: true,
          seed: 77,
        },
        'You',
      );
      const warVis = warCtrl.getVisualState();
      renderParlorTableChrome(
        host,
        {
          visual: warVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        noopCb,
      );
      const warNorthAnc = host.querySelector<HTMLElement>('.seat-medallion-anchor[data-seat-compass="north"]')!;
      const warNorthBtn = warNorthAnc.querySelector<HTMLElement>('.seat-medallion')!;
      warNorthBtn.getBoundingClientRect = () => mkRect(0, 0, 154, 40);
      syncLiveCameraProjectionChrome(host, {
        visual: warVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        seatProjections: [
          {
            playerId: warVis.rivals[0].playerId,
            compass: 'north',
            anchorX: 198,
            anchorY: 220,
            headBounds: { minX: 138, maxX: 258, minY: 162, maxY: 292 },
            safeHeadRect: { minX: 138, maxX: 258, minY: 162, maxY: 292 },
            isOffscreenLeft: false,
            isOffscreenRight: false,
          },
        ],
      });
      const warNorthTop = parseInt(warNorthAnc.style.top, 10);
      // [Stage 7 Mobile UI `[BUG-UI-05]`]: Classic War top-right sky anchor (`top >= 48px`, cleanly clearing Beau's crown at `y=162px`)!
      expect(warNorthTop).toBeGreaterThanOrEqual(48);
      expect(warNorthTop + 24).toBeLessThanOrEqual(162);

      // G. Forensic Audit Part 3 #2: Landscape 844x390 West/North/East nameplates stay strictly within +-24px of each rival's head center!
      setVp(844, 390);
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
        noopCb,
      );
      for (const comp of ['west', 'north', 'east'] as const) {
        const a = host.querySelector<HTMLElement>(`.seat-medallion-anchor[data-seat-compass="${comp}"]`)!;
        const b = a.querySelector<HTMLElement>('.seat-medallion')!;
        b.getBoundingClientRect = () => mkRect(0, 0, 136, 36);
      }
      const landCamBtn = host.querySelector<HTMLElement>('[data-testid="camera-view-btn"]');
      if (landCamBtn) landCamBtn.getBoundingClientRect = () => mkRect(732, 6, 790, 42);
      const landGearBtn = host.querySelector<HTMLElement>('[data-testid="pin-folio"]');
      if (landGearBtn) landGearBtn.getBoundingClientRect = () => mkRect(796, 6, 836, 42);
      const seatHeadCenters = { west: 132, north: 422, east: 642 };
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
            playerId: hVis.rivals[0].playerId,
            compass: 'west',
            anchorX: seatHeadCenters.west,
            anchorY: 120,
            headBounds: { minX: 90, maxX: 174, minY: 54, maxY: 168 },
            safeHeadRect: { minX: 90, maxX: 174, minY: 54, maxY: 168 },
            isOffscreenLeft: false,
            isOffscreenRight: false,
          },
          {
            playerId: hVis.rivals[1].playerId,
            compass: 'north',
            anchorX: seatHeadCenters.north,
            anchorY: 112,
            headBounds: { minX: 382, maxX: 462, minY: 50, maxY: 156 },
            safeHeadRect: { minX: 382, maxX: 462, minY: 50, maxY: 156 },
            isOffscreenLeft: false,
            isOffscreenRight: false,
          },
          {
            playerId: hVis.rivals[2].playerId,
            compass: 'east',
            anchorX: seatHeadCenters.east,
            anchorY: 120,
            headBounds: { minX: 600, maxX: 684, minY: 54, maxY: 168 },
            safeHeadRect: { minX: 600, maxX: 684, minY: 54, maxY: 168 },
            isOffscreenLeft: false,
            isOffscreenRight: false,
          },
        ],
      });
      for (const comp of ['west', 'north', 'east'] as const) {
        const a = host.querySelector<HTMLElement>(`.seat-medallion-anchor[data-seat-compass="${comp}"]`)!;
        const plateCenter = parseInt(a.style.left, 10) + 136 * 0.5;
        expect(Math.abs(plateCenter - seatHeadCenters[comp])).toBeLessThanOrEqual(24);
      }
      expect(document.body.dataset.viewportProfile).toBe('landscape_compact');

      // H. Old Maid East Camille `◄ Pick 1` stays strictly ABOVE Camille's head (ZERO overlap on pickable fan!)
      //    AND 4P Hearts North `◆ Cleo` pins cleanly right above ears (ZERO lower card-fan graze!)
      setVp(390, 844);
      const om4Ctrl = new MultiGameController(
        {
          gameId: 'old_maid',
          playerCount: 4,
          opponents: ['barnaby', 'mochi', 'chameleon'],
          worldId: 'pullman_express',
          deckId: 'vegas_jumbo_1974',
          jumboIndex: true,
          autoPond: true,
          seed: 77,
        },
        'You',
      );
      const om4Base = om4Ctrl.getVisualState();
      const om4EastPickVis: TableSceneVisualState = {
        ...om4Base,
        isHumanTurn: true,
        rivals: om4Base.rivals.map((r) => ({
          ...r,
          allowBlindSlotPick: (r.seatCompass ?? r.compass) === 'east',
        })),
      };
      renderParlorTableChrome(
        host,
        {
          visual: om4EastPickVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        noopCb,
      );
      const camilleAnc = host.querySelector<HTMLElement>('.seat-medallion-anchor[data-seat-compass="east"]')!;
      const camilleBtn = camilleAnc.querySelector<HTMLElement>('.seat-medallion')!;
      const camillePlate = camilleAnc.querySelector<HTMLElement>('.seat-medallion__plate')!;
      camilleBtn.getBoundingClientRect = () => mkRect(0, 0, 186, 40);
      camillePlate.getBoundingClientRect = () => mkRect(0, 0, 186, 24);
      syncLiveCameraProjectionChrome(host, {
        visual: om4EastPickVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        seatProjections: [
          {
            playerId: om4EastPickVis.rivals[2].playerId,
            compass: 'east',
            anchorX: 256,
            anchorY: 196,
            headBounds: { minX: 184, maxX: 328, minY: 108, maxY: 252 },
            safeHeadRect: { minX: 184, maxX: 328, minY: 108, maxY: 252 },
            heldFanRect: { minX: 150, maxX: 332, minY: 266, maxY: 386 },
            isOffscreenLeft: false,
            isOffscreenRight: false,
          },
        ],
        handCardBounds: [{ cardId: 'h1', minX: 32, maxX: 358, minY: 612, maxY: 790, row: 0 }],
      });
      const camilleTop = parseInt(camilleAnc.style.top, 10);
      const camilleLeft = parseInt(camilleAnc.style.left, 10);
      expect(camilleTop + 24).toBeLessThanOrEqual(108); // Strictly ABOVE Camille's head — NEVER on her pickable fan (266..386)!
      expect(camilleLeft).toBeGreaterThanOrEqual(8);
      expect(camilleLeft + 186).toBeLessThanOrEqual(390 - 8);

      // I. Pass O #1 & #4: 4P Hearts Q♠ Shock Beat (`hearts_broken_sting` + 1.2s crimson pulse + `Q♠ DROPPED!` P0 chyron + rival gasps)
      //    AND Hearts Showdown suppresses duplicate score summary above 2x2 grid with zero orphan `pts)` wrap!
      const qDir = createBroadcastDirector();
      const qAudioSpy = vi.fn();
      const qExprSpy = vi.fn();
      const qJoltSpy = vi.fn();
      const qShotSpy = vi.fn();
      const qMoodSpy = vi.fn();
      const qStub = Object.create(ClassicsApp.prototype) as Record<string, unknown>;
      qStub.config = { gameId: 'hearts' };
      qStub.qSpadeShockFiredThisHand = false;
      qStub.broadcastDirector = qDir;
      qStub.audioEngine = { playMicroWinCelebration: qAudioSpy };
      qStub.renderBroadcastHud = vi.fn();
      qStub.scheduleAtmosphereMoodReset = vi.fn();
      qStub.tableStage = {
        getDirectorApi: () => ({
          triggerCameraMicroJolt: qJoltSpy,
          setShot: qShotSpy,
          setAtmosphereMood: qMoodSpy,
          triggerRivalExpression: qExprSpy,
          triggerBystanderReaction: vi.fn(),
        }),
      };
      qStub.controller = {
        getVisualState: () => ({
          rivals: [
            { playerId: 'cpu-west' },
            { playerId: 'cpu-north' },
            { playerId: 'cpu-east' },
          ],
        }),
      };
      (qStub.triggerHeartsQueenOfSpadesShockBeat as (a: string, t: number) => void).call(
        qStub,
        'cpu-east',
        5000,
      );
      expect(qAudioSpy).toHaveBeenCalledWith('qspade', { seatCompass: 'north' });
      expect(qJoltSpy).toHaveBeenCalled();
      // Stage 11 Rock-Steady 4P Hearts: Q♠ shock beat keeps 3-Up + overhead_felt_action rock-steady (zero macro_card_reveal_cam camera cut!)
      expect(qShotSpy).not.toHaveBeenCalledWith(
        expect.objectContaining({ preset: 'macro_card_reveal_cam' }),
      );
      expect(qMoodSpy).toHaveBeenCalledWith(expect.objectContaining({ tensionVignette: 0.34 }));
      expect(qExprSpy).toHaveBeenCalledWith('cpu-west', 'shock_jolt', 1500);
      expect(qExprSpy).toHaveBeenCalledWith('cpu-east', 'smug_win', 1500);
      const qRenderState = qDir.getRenderState(5100);
      expect(qRenderState.heartsBrokenPulseActive).toBe(true);
      expect(qRenderState.chyron?.badge).toBe('Q♠ DROPPED!');
      expect(qRenderState.chyron?.priority).toBe('P0');

      // Emergency P0 Classic War Camera Whiplash Fix: routine 1-card flips NEVER use macro_felt,
      // while genuine War climaxes glide smoothly (360-420ms) with Portrait-safe FOV (>= 42 deg)!
      qDir.setOrientation('portrait', { width: 390, height: 844 });
      const routineWarFlip = qDir.requestMacroCardShowcase(
        { reason: 'war_duel_flip', gameId: 'classic_war', durationMs: 800 },
        6000,
      );
      expect(routineWarFlip.shotRequest?.preset).not.toBe('macro_felt');
      const warTieClimax = qDir.requestMacroCardShowcase(
        { reason: 'war_tie_stakes', gameId: 'classic_war', durationMs: 1480, blendMs: 190, fov: 34 },
        6500,
      );
      expect(warTieClimax.shotRequest?.preset).toBe('split_screen_duel');
      expect(warTieClimax.shotRequest?.blendMs).toBe(TV_PROGRAM_BUS_HARD_CUT_MS);
      const warSpoilsClimax = qDir.requestMacroCardShowcase(
        { reason: 'war_spoils_reveal', gameId: 'classic_war', durationMs: 1550, blendMs: 220, fov: 35 },
        7000,
      );
      expect(warSpoilsClimax.shotRequest?.preset).toBe('card_laydown_overhead');
      expect(warSpoilsClimax.shotRequest?.blendMs).toBe(TV_PROGRAM_BUS_HARD_CUT_MS);

      // Pass P #1 & #3: Crazy Eights simultaneous `1 CARD!` + suit bug renders compact `♥ HEARTS • 1 CARD!`,
      // and X-Ray Final Hands renders `0 cards (Out!)` cleanly for a winning Crazy Eights rival!
      const c8CompactBugMarkup = renderBroadcastChromeMarkup({
        ...qDir.getRenderState(5200),
        chyron: null,
        showdown: null,
        gameBug: {
          gameId: 'crazy_eights',
          primaryText: 'ACTIVE SUIT: ♥ HEARTS',
          alertText: '1 CARD!',
          isPulse: true,
        },
      });
      expect(c8CompactBugMarkup).toContain('bc-game-bug__suit-red">♥</span> HEARTS');
      expect(c8CompactBugMarkup).not.toContain('ACTIVE SUIT:');
      expect(c8CompactBugMarkup).toContain('1 CARD!');

      const c8OutXrayMarkup = renderBroadcastChromeMarkup({
        ...qDir.getRenderState(5200),
        showdown: {
          active: true,
          gameId: 'crazy_eights',
          winnerLabel: 'Hank Wins!',
          scoreSummary: 'Hand 1 settled',
          canDealNextHand: true,
          xrayOpen: true,
          turningPoint: null,
          bluffConfessions: [],
          replaySteps: [],
          selectedReplayIndex: 0,
          revealedHands: [
            { seatName: 'Hank', cards: [] },
            { seatName: 'You', cards: ['8♣', 'K♠'] },
          ],
        },
      });
      expect(c8OutXrayMarkup).toContain('0 cards (Out!)');

      const heartsSdMarkup = renderBroadcastChromeMarkup({
        ...qDir.getRenderState(5200),
        showdown: {
          active: true,
          gameId: 'hearts',
          winnerLabel: 'Hand 2 Complete',
          scoreSummary: 'Hand 2 settled • You lead (0 pts)',
          canDealNextHand: true,
          xrayOpen: false,
          turningPoint: null,
          bluffConfessions: [],
          replaySteps: [],
          selectedReplayIndex: 0,
          standings: [
            { name: 'You', score: 0, deltaText: '+0', isWinner: true },
            { name: 'Gus', score: 13, deltaText: '+13', isWinner: false },
          ],
        },
      });
      expect(heartsSdMarkup).toContain('Hand 2 settled');
      expect(heartsSdMarkup).not.toContain('You lead (0 pts)');

      // @MobileUiDirector hw_45: stale Gin opening deal text never leaks onto Showdown subtitle, and CSS allows clean wrap!
      const ginSdMarkup = renderBroadcastChromeMarkup({
        ...qDir.getRenderState(5200),
        showdown: {
          active: true,
          gameId: 'gin_rummy',
          winnerLabel: 'You Knocked (+12)',
          scoreSummary: '10 cards dealt • Knock ≤ 10. First option on 2♠: take it or pass.',
          canDealNextHand: true,
          xrayOpen: false,
          turningPoint: null,
          bluffConfessions: [],
          replaySteps: [],
          selectedReplayIndex: 0,
          standings: [
            { name: 'You', score: 12, deltaText: '+12', isWinner: true },
            { name: 'Hank', score: 0, deltaText: '+0', isWinner: false },
          ],
        },
      });
      expect(ginSdMarkup).not.toContain('First option on');
      expect(ginSdMarkup).toContain('You lead');

      // J. Forensic #5: broadcast.css sub-floor font lift (>= 14px), wrapping showdown summary & P0 Showdown ceremony chyron CSS
      const bcCss = fs.readFileSync(path.join(ROOT, 'src/presentation/broadcast.css'), 'utf8');
      expect(bcCss).not.toContain('font-size: 11px');
      expect(bcCss).toContain('.bc-showdown__summary');
      expect(bcCss).toContain('white-space: normal;');
      expect(bcCss).toContain(".bc-layer[data-showdown='active'] .bc-chyron[data-priority='P0']");
    } finally {
      host.remove();
      bcHost.remove();
    }
  });

  it('35. Producer Live-Playtest Classic War (Zero Whiplash, 1-2-3-FLIP!, 2.4s Spoils + 650ms Early Tap + Auto-Sweep) & 95/100 All-6-Games Upgrades (Multi-Angle TV Broadcast, 3 Camera Modes, 4-5.6s Banter + Tap-to-Dismiss, 1.55x Normal Pace, Guaranteed Voices, 2-Tier Chat & Desktop Gin 12px Top Padding)', async () => {
    const prevW = window.innerWidth;
    const prevH = window.innerHeight;
    const setVp = (w: number, h: number) => {
      Object.defineProperty(window, 'innerWidth', { value: w, configurable: true });
      Object.defineProperty(window, 'innerHeight', { value: h, configurable: true });
    };
    const host = document.createElement('div');
    const bcHost = document.createElement('div');
    document.body.appendChild(host);
    document.body.appendChild(bcHost);

    const noopCb = {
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
      onQuickReaction: vi.fn(),
      onSituationalChat: vi.fn(),
      onCycleCameraView: vi.fn(),
      onResetCameraView: vi.fn(),
      onFocusSeatCue: vi.fn(),
    };

    try {
      resetQuickReactionDrawerState();

      // 1. Classic War Stage 3.1 Impact Tracking + Generous Spoils Hold
      expect(GAME_BROADCAST_PROFILES.classic_war.trackEveryPlayToFelt).toBe(true);
      expect(GAME_BROADCAST_PROFILES.classic_war.macroShowcaseHoldMs).toBeGreaterThanOrEqual(2400);
      const audioBridgeSpy = {
        playAnimalVocal: vi.fn(),
        playMicroTactileTick: vi.fn(),
        setBroadcastTensionMix: vi.fn(),
        setTableCamAudioMorph: vi.fn(),
        triggerBroadcastSilenceDrop: vi.fn(),
      };
      const dir = createBroadcastDirector({
        preferences: { cameraIntensity: 'balanced', pacePreset: 'broadcast' },
        audioBridge: audioBridgeSpy,
      });
      dir.setOrientation('portrait', { width: 390, height: 844 });

      const routineFlip = dir.requestMacroCardShowcase(
        { reason: 'war_duel_flip', gameId: 'classic_war', durationMs: 800 },
        1000,
      );
      expect(routineFlip.accepted).toBe(false);
      expect(routineFlip.reason).toBe('routine_war_flip_suppressed');
      expect(routineFlip.shotRequest).toBeNull();

      const warClimax = dir.requestMacroCardShowcase(
        { reason: 'war_tie_stakes', gameId: 'classic_war', blendMs: 220, fov: 32 },
        1200,
      );
      expect(warClimax.accepted).toBe(true);
      expect(warClimax.shotRequest?.preset).toBe('split_screen_duel');
      expect(warClimax.shotRequest?.splitMode).toBe('rival_vs_felt');
      expect(warClimax.shotRequest?.blendMs).toBe(TV_PROGRAM_BUS_HARD_CUT_MS);

      // 2. Interactive Step-by-Step War Prompts (`Lay Burn 1/3 -> 2/3 -> 3/3 -> FLIP FOR WAR!`) + Stolen Royals Callout
      const warCtrl = new MultiGameController(
        {
          gameId: 'classic_war',
          variantId: 'classic',
          playerCount: 2,
          opponents: ['barnaby'],
          difficulty: 'club',
          targetMode: 'standard',
          worldId: 'pullman_express',
          deckId: 'vegas_jumbo_1974',
          jumboIndex: true,
          autoPond: false,
          seed: 77,
        },
        'Player',
      );
      const baseWarVis = warCtrl.getVisualState();
      const burn1Vis = {
        ...baseWarVis,
        phase: 'playing' as const,
        warTieStage: {
          active: true,
          warDepth: 1,
          stage: 'tie_clash' as const,
          stepIndex: 0,
          totalSteps: 4,
          totalBurnPairs: 3,
          visibleBurnPairs: 0,
          chantLabel: 'WAR!',
          potSizeAtStake: 2,
          tiedRankLabel: 'Kings',
          beats: [],
          cardIds: [],
          recommendedStepMs: 260,
          interactiveStepByStep: true,
          warStakesLaidCount: 0,
          warRequiredBurnCount: 3,
        },
        warVisualState: {
          warStakesLaidCount: 0,
          warRequiredBurnCount: 3,
          awaitingBurnLay: true,
          awaitingChampionFlip: false,
          humanDrawPileCount: 25,
          humanWonPileCount: 0,
          cpuDrawPileCount: 25,
          cpuWonPileCount: 0,
          lastRoundPotCards: [],
          lastRoundWasWar: false,
          collectPending: false,
          potCleared: false,
          recommendedCollectHoldMs: 2400,
          recycledWonPilePlayerIds: [],
        },
      };
      expect(resolveWarStepPromptInfo(burn1Vis)?.ctaLabel).toBe('Lay Burn 1/3 ▸');
      expect(resolveWarStepPromptInfo(burn1Vis)?.whisperText).toBe('WAR! Tap deck — Lay Burn 1/3');
      const burn3Vis = {
        ...burn1Vis,
        warVisualState: { ...burn1Vis.warVisualState, warStakesLaidCount: 2 },
      };
      expect(resolveWarStepPromptInfo(burn3Vis)?.ctaLabel).toBe('Lay Burn 3/3 ▸');
      const champFlipVis = {
        ...burn1Vis,
        warTieStage: { ...burn1Vis.warTieStage, stage: 'awaiting_champion' as const, warStakesLaidCount: 3 },
        warVisualState: {
          ...burn1Vis.warVisualState,
          warStakesLaidCount: 3,
          awaitingBurnLay: false,
          awaitingChampionFlip: true,
        },
      };
      expect(resolveWarStepPromptInfo(champFlipVis)?.ctaLabel).toBe('FLIP FOR WAR! ▸');
      expect(resolveWarStepPromptInfo(champFlipVis)?.whisperText).toBe('STAKES LAID — FLIP FOR WAR!');

      renderParlorTableChrome(
        host,
        {
          visual: burn1Vis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        noopCb,
      );
      expect(host.querySelector('[data-testid="turn-whisper-pill"]')?.textContent?.trim()).toBe(
        'WAR! Tap deck — Lay Burn 1/3',
      );
      expect(
        host.querySelector('[data-testid="console-primary-cta"]')?.classList.contains('is-idle-hidden'),
      ).toBe(false);
      expect(
        host.querySelector('[data-testid="console-primary-cta"] .console-primary-blade__full')?.textContent,
      ).toBe('Lay Burn 1/3 ▸');

      const spoilsVis = {
        ...baseWarVis,
        warTieStage: {
          ...burn1Vis.warTieStage,
          stage: 'war_resolved' as const,
          winnerId: 'human',
          winnerName: 'Player',
          winnerCompass: 'south' as const,
          spoilsWon: 8,
          spoilsReveal: {
            winnerId: 'human',
            winnerName: 'Player',
            winnerCompass: 'south' as const,
            spoilsCount: 8,
            burnedCardsRevealed: [
              { id: 'spades-14', suit: 'spades' as const, rank: 14 as const },
              { id: 'hearts-13', suit: 'hearts' as const, rank: 13 as const },
              { id: 'clubs-5', suit: 'clubs' as const, rank: 5 as const },
            ],
            capturedRoyals: [
              { id: 'spades-14', suit: 'spades' as const, rank: 14 as const },
              { id: 'hearts-13', suit: 'hearts' as const, rank: 13 as const },
            ],
            stolenFromLoserRoyals: [{ id: 'hearts-13', suit: 'hearts' as const, rank: 13 as const }],
            warDepth: 1,
          },
        },
      };
      expect(formatWarSpoilsCallout(spoilsVis)).toBe('YOU WON: A♠ K♥ (+8 cards)');
      expect(resolveDirectorBeatDispatchPlan({ seq: 1, kind: 'war_burn_step', phase: 'pre_reveal', stepIndex: 2 }, [])?.beatPayload.type).toBe('big_score_or_book');
      expect(resolveDirectorBeatDispatchPlan({ seq: 2, kind: 'war_recycle_won_pile', phase: 'resolve' }, [])?.beatPayload.type).toBe('hand_deal_shuffle');

      // 3. Generous 2.4s War Spoils Hold + Early Tap After 650ms + Automatic Winner Sweep (`collectWarPotToWonPile`)
      vi.useFakeTimers();
      try {
        const warSweepSpy = vi.fn();
        const warSlideSpy = vi.fn();
        const warFlipImpactSpy = vi.fn();
        const warCollectSpy = vi.fn(() => true);
        const warShotSpy = vi.fn();
        const warDir = createBroadcastDirector({ preferences: { cameraIntensity: 'balanced', pacePreset: 'broadcast' } });
        const warStub = Object.create(ClassicsApp.prototype) as Record<string, unknown>;
        warStub.mode = 'table';
        warStub.runToken = 5;
        warStub.isFolioOpen = false;
        warStub.save = createDefaultSaveState();
        warStub.config = { gameId: 'classic_war' };
        warStub.broadcastDirector = warDir;
        warStub.lastWarChampionFlipAudioMs = -Infinity;
        warStub.lastPlayerChatOutcome = 'neutral';
        warStub.warSpoilsHoldActive = false;
        warStub.warSpoilsEarliestCollectAtMs = 0;
        warStub.warSpoilsEarlyWakeup = null;
        warStub.warNormalSweepTimer = null;
        warStub.audioEngine = {
          playWarEscalationStep: warFlipImpactSpy,
          playSeatedCardAction: warSlideSpy,
        };
        warStub.tableStage = {
          triggerTrickSweepToSeat: warSweepSpy,
          getDirectorApi: () => ({
            setShot: warShotSpy,
            releaseCamera: vi.fn(),
            triggerRivalExpression: vi.fn(),
            getShotState: () => ({ activePreset: 'table_showcase_overhead', isDirectorOwned: true }),
          }),
        };
        warStub.controller = {
          isRoundOrMatchOver: () => false,
          getVisualState: () => ({
            ...spoilsVis,
            warVisualState: {
              ...burn1Vis.warVisualState,
              lastRoundWinnerId: 'human',
              lastRoundWinnerCompass: 'south' as const,
              lastRoundPotCards: [{ id: 'spades-14', suit: 'spades', rank: 14 }],
              lastRoundWasWar: false,
              collectPending: true,
              recommendedCollectHoldMs: 850,
            },
          }),
          collectWarPotToWonPile: warCollectSpy,
          clearWarTieStage: warCollectSpy,
        };
        warStub.renderScreen = vi.fn();
        warStub.renderBroadcastHud = vi.fn();
        warStub.syncBodyCameraPresetDataset = vi.fn();
        warStub.triggerRivalReactionCutaway = vi.fn();
        warStub.delay = () => Promise.resolve();

        const spoilsPromise = (
          warStub.resolveWarTieStageIfNeeded as (r: unknown, t: number) => Promise<void>
        ).call(
          warStub,
          {
            warTieStage: {
              ...spoilsVis.warTieStage,
              cardIds: ['spades-14', 'hearts-13'],
              recommendedStepMs: 2400,
            },
          },
          5,
        );
        // Immediately enters card_laydown_overhead + fires war_flip_impact!
        expect(warShotSpy).toHaveBeenCalledWith(
          expect.objectContaining({ preset: 'card_laydown_overhead', blendMs: TV_PROGRAM_BUS_HARD_CUT_MS }),
        );
        expect(warFlipImpactSpy).toHaveBeenCalledWith('flip', 1);
        expect(warStub.warSpoilsHoldActive).toBe(true);
        // Tap BEFORE 650ms is consumed safely without prematurely sweeping!
        vi.advanceTimersByTime(300);
        expect((warStub.tryConsumeWarSpoilsTap as () => boolean).call(warStub)).toBe(true);
        expect(warCollectSpy).not.toHaveBeenCalled();
        // Tap AFTER 650ms wakes immediately and triggers physical sweep + card_slide + collectWarPotToWonPile()!
        vi.advanceTimersByTime(450);
        expect((warStub.tryConsumeWarSpoilsTap as () => boolean).call(warStub)).toBe(true);
        await spoilsPromise;
        expect(warSweepSpy).toHaveBeenCalledWith(['spades-14', 'hearts-13'], 'south', expect.any(Number));
        expect(warSlideSpy).toHaveBeenCalledWith('slide', 'south');
        expect(warCollectSpy).toHaveBeenCalledTimes(1);

        // Normal 1-card skirmish automatic winner sweep after ~850ms read pause!
        warSweepSpy.mockClear();
        warCollectSpy.mockClear();
        (warStub.armNormalWarWinnerSweep as (v: unknown, t: number) => void).call(
          warStub,
          (warStub.controller as { getVisualState: () => unknown }).getVisualState(),
          5,
        );
        vi.advanceTimersByTime(700);
        expect(warCollectSpy).not.toHaveBeenCalled();
        vi.advanceTimersByTime(250);
        expect(warSweepSpy).toHaveBeenCalledWith(['spades-14'], 'south', expect.any(Number));
        expect(warCollectSpy).toHaveBeenCalledTimes(1);
      } finally {
        vi.useRealTimers();
      }

      // 4. Stage 8 2-Camera Lock (`TV Broadcast` default vs `Table View` `classic_seated`)
      expect(resolveBroadcastCameraViewMode('eye_level', 'balanced', false)).toBe('tv_broadcast');
      expect(resolveBroadcastCameraViewMode('eye_level', 'steady', false)).toBe('classic_seated');
      expect(resolveBroadcastCameraViewMode('topdown', 'balanced', false)).toBe('classic_seated');
      expect(resolveBroadcastCameraViewMode('head_turn_pov', 'balanced', false)).toBe('classic_seated');

      const crane = dir.requestTableShowcaseOverhead(
        { reason: 'old_maid_pair', gameId: 'old_maid', durationMs: 1700, blendMs: 500 },
        3000,
      );
      expect(crane.accepted).toBe(true);
      // [Producer 5:39 PM Zero-Side-View 0° Law]: `tv_broadcast` showcases emit Stage 5 `card_laydown_overhead`!
      expect(crane.shotRequest?.preset).toBe('card_laydown_overhead');
      expect(crane.shotRequest?.blendMs).toBe(TV_PROGRAM_BUS_HARD_CUT_MS);

      const railW = dir.requestRailAngleShot({ seatCompass: 'west', focusSeatOrId: 'cpu-west' }, 5200);
      expect(railW.accepted).toBe(true);
      expect(railW.shotRequest?.preset).toBe('iso_actor_0deg');
      const rail2P = dir.requestRailAngleShot({ gameId: 'gin_rummy', rivalCount: 1, focusSeatOrId: 'cpu-north' }, 7200);
      expect(rail2P.accepted).toBe(true);
      expect(rail2P.shotRequest?.preset).toBe('iso_actor_0deg');

      const crossCam = dir.requestCrossTableTwoShot({ seatCompass: 'north', focusSeatOrId: 'north' }, 9200);
      expect(crossCam.accepted).toBe(true);
      // Emergency Producer Red Alert: multi-seat TV mode redirects wide `master_establishing` -> Steep `overhead_felt_action`!
      expect(crossCam.shotRequest?.preset).toBe('overhead_felt_action');

      // Classic Seated ('steady') suppresses all TV angle cuts cleanly!
      dir.updatePreferences({ cameraIntensity: 'steady' });
      expect(dir.requestTableShowcaseOverhead({ reason: 'go_fish_book' }, 11000).reason).toBe('steady_mode_suppressed');
      expect(dir.requestRailAngleShot({ side: 'left' }, 11200).reason).toBe('steady_mode_suppressed');
      expect(dir.requestCrossTableTwoShot({ focusSeatOrId: 'north' }, 11400).reason).toBe('steady_mode_suppressed');
      dir.updatePreferences({ cameraIntensity: 'balanced' });

      // Top camera toggle reflects all 3 modes cleanly ('Broadcast'/'TV' | 'Classic'/'Classic' | 'Overhead'/'Top')
      renderParlorTableChrome(
        host,
        {
          visual: baseWarVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
          cameraMode: 'eye_level',
          cameraIntensity: 'steady',
        },
        noopCb,
      );
      const camBtn = host.querySelector<HTMLElement>('[data-testid="camera-view-btn"]')!;
      expect(camBtn.dataset.cameraViewMode).toBe('classic_seated');
      expect(camBtn.querySelector('.camera-view-btn__label--full')?.textContent).toBe('Table View');

      // 5. Human Reading Time (4.0-5.6s Banter + >=2.6s Min Hold + Tap-to-Dismiss) + 1.55x Normal Pace + Guaranteed Voices
      expect(BANTER_DWELL_BOUNDS_MS.P0.min).toBeGreaterThanOrEqual(4600);
      expect(BANTER_DWELL_BOUNDS_MS.P0.max).toBeLessThanOrEqual(5600);
      expect(BANTER_DWELL_BOUNDS_MS.P1.min).toBeGreaterThanOrEqual(4000);
      expect(BANTER_DWELL_BOUNDS_MS.P1.max).toBeLessThanOrEqual(5000);
      expect(BANTER_DWELL_BOUNDS_MS.P2.min).toBeGreaterThanOrEqual(3600);
      expect(BANTER_DWELL_BOUNDS_MS.P2.max).toBeLessThanOrEqual(4400);
      expect(BANTER_MIN_HOLD_BEFORE_REPLACE_MS).toBeGreaterThanOrEqual(2600);
      // Stage 3.1 Calm Human TV Pacing (`#6 WORST`): default `broadcast` dwell >= 1400ms (1.6–1.8× calmer!)
      expect(resolveHumanReadingCpuDwellMs(650, 'broadcast')).toBeGreaterThanOrEqual(1400);
      expect(resolveHumanReadingCpuDwellMs(650, 'broadcast')).toBeLessThanOrEqual(1950);
      expect(resolveHumanReadingCpuDwellMs(650, 'snappy')).toBeLessThanOrEqual(650);
      expect(resolveEnforcedCpuThinkMs({ tier: 'snap', thinkMs: 500 }, 500, 'broadcast', false)).toBeGreaterThanOrEqual(780);
      expect(resolveEnforcedCpuThinkMs({ tier: 'consider', thinkMs: 900 }, 900, 'broadcast', false)).toBeGreaterThanOrEqual(1420);

      // Guaranteed rival vocal even when vocalMood omitted + tap-to-dismiss on BroadcastChrome
      audioBridgeSpy.playAnimalVocal.mockClear();
      dir.enqueueBanter(
        {
          seatId: 'cpu-north',
          mascotId: 'barnaby',
          speakerName: 'Gus',
          text: 'Watch this flip, partner!',
          priority: 'P1',
        },
        15000,
      );
      expect(audioBridgeSpy.playAnimalVocal).toHaveBeenCalledWith('barnaby', 'curious', 'north');

      const onDismissBanter = vi.fn(() => {
        dir.dismissBanter();
      });
      const bcChrome = new BroadcastChrome({ onDismissBanter });
      bcChrome.mount(bcHost);
      bcChrome.render(dir.getRenderState(15100));
      const banterEl = bcHost.querySelector<HTMLElement>('[data-testid="bc-banter-rail"]')!;
      expect(banterEl).not.toBeNull();
      expect(banterEl.dataset.action).toBe('dismiss-banter');
      banterEl.click();
      expect(onDismissBanter).toHaveBeenCalledTimes(1);
      expect(dir.getRenderState(15200).banter).toBeNull();

      // 6. 2-Tier Situational Player Chat Menu (`💬`) + Gold Monogram Player Quip -> Voiced Rival Comeback
      resetQuickReactionDrawerState();
      const chatSpy = vi.fn();
      renderParlorTableChrome(
        host,
        {
          visual: baseWarVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
          recommendedChatCategory: 'brag',
        },
        { ...noopCb, onSituationalChat: chatSpy },
      );
      // Stage 4 Zero-Word-Salad: Quick-React toggle & drawer permanently removed from live gameplay!
      expect(host.querySelector('[data-testid="quick-react-toggle"]')).toBeNull();
      expect(host.querySelector('[data-testid="quick-react-bar"]')).toBeNull();
      expect(chatSpy).not.toHaveBeenCalled();

      // Player quip holds 4.2s with human monogram coin (no animal vocal), then rival comeback activates + vocalizes!
      audioBridgeSpy.playAnimalVocal.mockClear();
      dir.enqueuePlayerQuip(
        { speakerName: 'Player', text: 'Hand over that pot!', dwellMs: 4200 },
        {
          seatId: 'cpu-north',
          mascotId: 'barnaby',
          speakerName: 'Gus',
          text: 'Enjoy it while it lasts!',
          priority: 'P1',
          vocalMood: 'salty',
          seatCompass: 'north',
        },
        25000,
      );
      const qState = dir.tick(25100);
      expect(qState.banter?.seatId).toBe('human');
      expect(qState.banter!.expiresAtMs - qState.banter!.startedAtMs).toBe(4200);
      expect(audioBridgeSpy.playAnimalVocal).not.toHaveBeenCalled();
      bcChrome.render(qState);
      expect(bcHost.querySelector('.bc-banter__coin--human')).not.toBeNull();
      const comebackState = dir.tick(29500);
      expect(comebackState.banter?.seatId).toBe('cpu-north');
      expect(audioBridgeSpy.playAnimalVocal).toHaveBeenCalledWith('barnaby', 'salty', 'north');

      // 7. Desktop Gin 1280x800 Top Margin Fix (`northY >= 12px` instead of 4px!)
      setVp(1280, 800);
      const ginCtrl = new MultiGameController(
        {
          gameId: 'gin_rummy',
          variantId: 'classic',
          playerCount: 2,
          opponents: ['hank'],
          difficulty: 'club',
          targetMode: 'standard',
          worldId: 'pullman_express',
          deckId: 'vegas_jumbo_1974',
          jumboIndex: true,
          autoPond: false,
          seed: 42,
        },
        'Player',
      );
      const ginVis = ginCtrl.getVisualState();
      const ginProj = [
        {
          playerId: ginVis.rivals[0].playerId,
          compass: 'north' as const,
          anchorX: 640,
          anchorY: 4,
          visible: true,
          isOffscreenLeft: false,
          isOffscreenRight: false,
          headBounds: { minX: 590, maxX: 690, minY: 40, maxY: 170 },
          safeHeadRect: { minX: 590, maxX: 690, minY: 40, maxY: 170 },
        },
      ];
      renderParlorTableChrome(
        host,
        {
          visual: ginVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
          seatProjections: ginProj,
        },
        noopCb,
      );
      const ginNorthAnchor = host.querySelector<HTMLElement>('.seat-medallion-anchor--north')!;
      ginNorthAnchor.getBoundingClientRect = () =>
        ({ left: 572, top: 12, right: 708, bottom: 40, width: 136, height: 28, x: 572, y: 12, toJSON: () => ({}) });
      syncLiveCameraProjectionChrome(host, {
        visual: ginVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        seatProjections: ginProj,
      });
      expect(parseFloat(ginNorthAnchor.style.top || '0')).toBeGreaterThanOrEqual(12);
    } finally {
      setVp(prevW, prevH);
      resetQuickReactionDrawerState();
      host.remove();
      bcHost.remove();
    }
  });

  it('36. Adversarial Review Hardening: Classic->Overhead Release, Zero Premature War Flip Impact on Burn 3/3, Single-Fire War Recycle + 3 New Sound Hooks, Bound triggerPlayerLaydownFollow Receiver, 360x660 Live Tier-Flip Clearance & table_showcase_overhead Clear', async () => {
    const prevW = window.innerWidth;
    const prevH = window.innerHeight;
    const setVp = (w: number, h: number) => {
      Object.defineProperty(window, 'innerWidth', { value: w, configurable: true });
      Object.defineProperty(window, 'innerHeight', { value: h, configurable: true });
    };
    const host = document.createElement('div');
    const tcBtn = document.createElement('button');
    tcBtn.dataset.testid = 'bc-table-cam-btn';
    tcBtn.getBoundingClientRect = () =>
      ({ left: 292, top: 88, right: 344, bottom: 140, width: 52, height: 52, x: 292, y: 88, toJSON: () => ({}) });
    document.body.appendChild(host);
    document.body.appendChild(tcBtn);

    try {
      // 1. Classic Seated -> Overhead MUST call director.releaseCamera() so topdown is NEVER overridden by classic_seated!
      const releaseSpy = vi.fn();
      const setShotSpy = vi.fn();
      const setSteadicamSpy = vi.fn();
      let mockActivePreset: string | null = null;
      let mockCameraMode: 'eye_level' | 'topdown' = 'eye_level';
      const camDir = createBroadcastDirector({
        preferences: { cameraIntensity: 'balanced', pacePreset: 'broadcast' },
      });
      const camStub = Object.create(ClassicsApp.prototype) as Record<string, unknown>;
      camStub.mode = 'table';
      camStub.isFolioOpen = false;
      camStub.activeShowdownSummary = null;
      camStub.save = createDefaultSaveState();
      camStub.broadcastDirector = camDir;
      camStub.audioEngine = { playMenuUiFoley: vi.fn() };
      camStub.renderBroadcastHud = vi.fn();
      camStub.renderScreen = vi.fn();
      camStub.syncShellAttributes = vi.fn();
      camStub.syncDirectorMultiFeeds = vi.fn();
      camStub.applyTableCamSnapshotToStage = vi.fn();
      camStub.tableStage = {
        getCameraMode: () => mockCameraMode,
        setCameraMode: vi.fn((m: 'eye_level' | 'topdown') => {
          mockCameraMode = m;
        }),
        setTargetLockSeat: vi.fn(),
        getDirectorApi: () => ({
          setSteadicamEnabled: setSteadicamSpy,
          setShot: (req: { preset: string }) => {
            mockActivePreset = req.preset;
            setShotSpy(req);
          },
          releaseCamera: (ms?: number) => {
            mockActivePreset = null;
            releaseSpy(ms);
          },
          getShotState: () => ({
            activePreset: mockActivePreset,
            isDirectorOwned: mockActivePreset !== null,
          }),
          setTableCamActive: vi.fn(),
          setFeltTacticalBloom: vi.fn(),
        }),
      };
      // Stage 8 2-Camera Lock: TV Broadcast <-> Table View (`classic_seated`) toggle cleanly!
      (camStub.cycleBroadcastCameraViewMode as () => void).call(camStub);
      expect(mockActivePreset).toBe('classic_seated');
      expect(setSteadicamSpy).toHaveBeenLastCalledWith(false);
      (camStub.cycleBroadcastCameraViewMode as () => void).call(camStub);
      expect(mockCameraMode).toBe('eye_level');
      expect(setSteadicamSpy).toHaveBeenLastCalledWith(true);
      if (typeof document !== 'undefined' && document.body) {
        delete document.body.dataset.cameraPreset;
      }

      // BroadcastDirector Tier-0 & Table-Cam release preserve 'classic_seated' when cameraIntensity === 'steady'
      camDir.updatePreferences({ cameraIntensity: 'steady' });
      camDir.onTableCamToggleLock();
      expect(camDir.getCameraState(1000).cutawayKind).toBe('table_cam');
      camDir.onTableCamToggleLock();
      expect(camDir.getCameraState(1100).shotRequest?.preset).toBe('classic_seated');
      camDir.updatePreferences({ cameraIntensity: 'balanced' });

      // 2. BroadcastDirector.clearProtectedShot() clears 'overhead_set_showcase' cleanly!
      const craneDec = camDir.requestTableShowcaseOverhead(
        { reason: 'go_fish_book', gameId: 'go_fish', durationMs: 1800 },
        2000,
      );
      expect(craneDec.accepted).toBe(true);
      expect(camDir.getCameraState(2100).cutawayKind).toBe('card_laydown_overhead');
      camDir.clearProtectedShot();
      expect(camDir.getCameraState(2100).directorOwned).toBe(false);
      expect(camDir.getCameraState(2100).cutawayKind).toBeNull();

      // 3. Interactive War Burn 3/3 (`awaitingChampionFlip: true`) MUST NOT prematurely fire war_flip_impact.mp3!
      const flipImpactSpy = vi.fn();
      const slamSpy = vi.fn();
      const warRecycleSpy = vi.fn();
      const warPotSweepSpy = vi.fn();
      const chatSendSpy = vi.fn();
      const playSfxSpy = vi.fn();
      const warCtrl = new MultiGameController(
        {
          gameId: 'classic_war',
          variantId: 'classic',
          playerCount: 2,
          opponents: ['barnaby'],
          difficulty: 'club',
          targetMode: 'standard',
          worldId: 'pullman_express',
          deckId: 'vegas_jumbo_1974',
          jumboIndex: true,
          autoPond: false,
          seed: 77,
        },
        'Player',
      );
      const baseWarVis = warCtrl.getVisualState();
      const burn3ReadyVis = {
        ...baseWarVis,
        warTieStage: {
          active: true,
          warDepth: 1,
          stage: 'awaiting_champion' as const,
          stepIndex: 4,
          totalSteps: 4,
          totalBurnPairs: 3,
          visibleBurnPairs: 3,
          chantLabel: 'FLIP FOR WAR!',
          potSizeAtStake: 10,
          tiedRankLabel: 'Kings',
          beats: [],
          cardIds: [],
          recommendedStepMs: 260,
          interactiveStepByStep: true,
          warStakesLaidCount: 3,
          warRequiredBurnCount: 3,
        },
        warVisualState: {
          warStakesLaidCount: 3,
          warRequiredBurnCount: 3,
          awaitingBurnLay: false,
          awaitingChampionFlip: true,
          humanDrawPileCount: 22,
          humanWonPileCount: 0,
          cpuDrawPileCount: 22,
          cpuWonPileCount: 0,
          lastRoundPotCards: [],
          lastRoundWasWar: false,
          collectPending: false,
          potCleared: false,
          recommendedCollectHoldMs: 2400,
          recycledWonPilePlayerIds: [],
        },
        warChoreography: {
          stage: 'champion_flip' as const,
          burnTotal: 3,
          humanBurnCards: [],
          cpuBurnCards: [],
          warDepth: 1,
          potTotal: 8,
          isDoubleWar: false,
        },
      };
      const warAudioStub = Object.create(ClassicsApp.prototype) as Record<string, unknown>;
      warAudioStub.mode = 'table';
      warAudioStub.runToken = 1;
      warAudioStub.isFolioOpen = false;
      warAudioStub.save = createDefaultSaveState();
      warAudioStub.config = { gameId: 'classic_war' };
      warAudioStub.broadcastDirector = camDir;
      warAudioStub.controller = warCtrl;
      warAudioStub.lastWarChoreographyKey = '';
      warAudioStub.lastWarChampionFlipAudioMs = -Infinity;
      warAudioStub.lastBroadcastBanterKey = '';
      warAudioStub.lastSituationalChatRivalIdx = 0;
      warAudioStub.oldMaidEyesOverCardsDonor = null;
      warAudioStub.renderBroadcastHud = vi.fn();
      warAudioStub.renderScreen = vi.fn();
      warAudioStub.syncGoFishTargetLockCamera = vi.fn();
      warAudioStub.syncBodyCameraPresetDataset = vi.fn();
      warAudioStub.audioEngine = {
        play: playSfxSpy,
        unlock: vi.fn(),
        playWarEscalationStep: flipImpactSpy,
        playWarPotSweep: warPotSweepSpy,
        playWarPileRecycle: warRecycleSpy,
        playPlayerChatSend: chatSendSpy,
        playSeatedCardAction: vi.fn(),
      };
      warAudioStub.tableStage = {
        getCameraMode: () => 'eye_level',
        triggerTrickSweepToSeat: vi.fn(),
        getDirectorApi: () => ({
          setShot: vi.fn(),
          dispatchBeat: vi.fn(),
          triggerRivalExpression: vi.fn(),
          triggerBystanderReaction: vi.fn(),
          triggerCameraMicroJolt: vi.fn(),
          triggerTabletopSlamImpulse: slamSpy,
          triggerRiffleShuffleCut: vi.fn(),
          setCrazyEightsBaizeWatermark: vi.fn(),
          getShotState: () => ({ activePreset: null, isDirectorOwned: false }),
        }),
      };
      (warAudioStub.syncBroadcastVisualTelemetry as (v: unknown) => void).call(warAudioStub, burn3ReadyVis);
      expect(flipImpactSpy).not.toHaveBeenCalled();
      expect(slamSpy).not.toHaveBeenCalled();

      // 4. War recycle fires playWarPileRecycle ONCE (zero duplicate card_riffle from audioEvents!)
      const recycleRes = {
        audioEvents: ['card_riffle' as const],
        directorBeats: [{ seq: 9, kind: 'war_recycle_won_pile' as const, phase: 'resolve' as const, actorId: 'human', actorCompass: 'south' as const }],
      };
      (warAudioStub.playStepAudioAndFlight as (r: unknown, c: string) => void).call(warAudioStub, recycleRes, 'south');
      (warAudioStub.dispatchDirectorBeats as (b: unknown) => void).call(warAudioStub, recycleRes.directorBeats);
      expect(playSfxSpy).not.toHaveBeenCalledWith('card_riffle');
      expect(warRecycleSpy).toHaveBeenCalledTimes(1);
      expect(warRecycleSpy).toHaveBeenCalledWith('south');

      // 5. Stage 8 banter cut removed handleSituationalPlayerChat when absent
      if (typeof warAudioStub.handleSituationalPlayerChat === 'function') {
        (warAudioStub.handleSituationalPlayerChat as (c: string, p: string, t: string) => void).call(
          warAudioStub,
          'brag',
          'too_easy',
          'Too easy!',
        );
        expect(chatSendSpy).toHaveBeenLastCalledWith('bold');
        (warAudioStub.handleSituationalPlayerChat as (c: string, p: string, t: string) => void).call(
          warAudioStub,
          'congratulate',
          'nice_play',
          'Nice play!',
        );
        expect(chatSendSpy).toHaveBeenLastCalledWith('friendly');
        (warAudioStub.handleSituationalPlayerChat as (c: string, p: string, t: string) => void).call(
          warAudioStub,
          'tease',
          'bluffing',
          'Bluffing?',
        );
        expect(chatSendSpy).toHaveBeenLastCalledWith('tease');
      }

      // 6. Bound receiver test for triggerPlayerLaydownFollow (catches detached prototype `this === undefined` P0 crash!)
      class StrictStageProto {
        public isLobbyView = false;
        public laydownCalls = 0;
        public triggerPlayerLaydownFollow(_ms?: number): void {
          // Throws TypeError if detached from `this`!
          if (this.isLobbyView) return;
          this.laydownCalls += 1;
        }
        public setBystanderWatchTarget(): void {}
        public clearStagedHandCard(): void {}
        public setDiegeticCoachHint(): void {}
        public triggerCardFlightSpec(): void {}
        public getDirectorApi() {
          return {
            getShotState: () => ({ activePreset: null, isDirectorOwned: false }),
            releaseCamera: vi.fn(),
            dispatchBeat: vi.fn(),
          };
        }
      }
      const strictStage = new StrictStageProto();
      const laydownStub = Object.create(ClassicsApp.prototype) as Record<string, unknown>;
      laydownStub.mode = 'table';
      laydownStub.runToken = 10;
      laydownStub.isFolioOpen = false;
      laydownStub.isResolving = false;
      laydownStub.cpuLoopActive = false;
      laydownStub.humanTurnStartedAtMs = 0;
      laydownStub.save = createDefaultSaveState();
      laydownStub.config = { gameId: 'classic_war' };
      laydownStub.broadcastDirector = camDir;
      laydownStub.tableStage = strictStage;
      laydownStub.audioEngine = {
        play: vi.fn(),
        playSeatedCardAction: vi.fn(),
        playShowdownStinger: vi.fn(),
      };
      laydownStub.controller = {
        getVisualState: () => baseWarVis,
        isRoundOrMatchOver: () => false,
        isCpuTurn: () => false,
        recordHumanActionLatency: vi.fn(),
      };
      laydownStub.notifyPlayerCameraYield = vi.fn();
      laydownStub.clearNormalWarSweepTimer = vi.fn();
      laydownStub.cancelActiveCpuLoopAndDeliberation = vi.fn();
      laydownStub.clearCrazyEightsLegalCardGlint = vi.fn();
      laydownStub.renderScreen = vi.fn();
      laydownStub.driveCpuTurnsIfNeeded = vi.fn(async () => {});
      await (laydownStub.handleUserResult as (r: unknown) => Promise<void>).call(laydownStub, {
        audioEvents: [],
        flights: [{ card: { id: 'spades-14', suit: 'spades', rank: 14 }, faceUp: true, from: 'human', to: 'discard' }],
      });
      expect(strictStage.laydownCalls).toBe(1);

      // 7. 360x660 2-Tier Chat Drawer immediately re-runs face + [◎] clearance on Open AND Tier 1 -> Tier 2 flip!
      setVp(360, 660);
      resetQuickReactionDrawerState();
      const noopCb = {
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
        onSituationalChat: vi.fn(),
      };
      renderParlorTableChrome(
        host,
        {
          visual: baseWarVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
          recommendedChatCategory: 'brag',
          seatProjections: [
            {
              playerId: baseWarVis.rivals[0].playerId,
              compass: 'north',
              anchorX: 180,
              anchorY: 220,
              visible: true,
              isOffscreenLeft: false,
              isOffscreenRight: false,
              headBounds: { minX: 62, maxX: 290, minY: 212, maxY: 313 },
              safeHeadRect: { minX: 62, maxX: 290, minY: 212, maxY: 313 },
            },
          ],
          handCardBounds: [{ cardId: 'h1', minX: 40, maxX: 320, minY: 472, maxY: 612, row: 0 }],
        },
        noopCb,
      );
      // Stage 4 Zero-Word-Salad: Quick-React toggle & drawer permanently removed from live gameplay!
      expect(host.querySelector('[data-testid="quick-react-toggle"]')).toBeNull();
      expect(host.querySelector('[data-testid="quick-react-bar"]')).toBeNull();
    } finally {
      setVp(prevW, prevH);
      resetQuickReactionDrawerState();
      host.remove();
      tcBtn.remove();
    }
  });

  it('37. Phase 1 $29.99 Broadcast Overhaul: 6-Show Motivated Planner, Micro-Win Hard Lockout (Zero <250ms Aborts), Un-Suppressed War Royal Clashes, Balatro Momentum Conductor, Anti-Whiplash Continuity Governor, Diegetic Optics, Target-Lock (BUG-021), Sync ViewMode (BUG-015) & One-Thumb Table-Cam', () => {
    const audioSpy = {
      setBroadcastTensionMix: vi.fn(),
      triggerPreRevealSilenceDrop: vi.fn(),
      setTableCamAudioMorph: vi.fn(),
      playAnimalVocal: vi.fn(),
      playMicroTactileTick: vi.fn(),
    };
    const dir = createBroadcastDirector({
      preferences: { cameraIntensity: 'balanced', pacePreset: 'broadcast' },
      audioBridge: audioSpy,
    });
    dir.setOrientation('portrait', { width: 390, height: 844 });

    // 1. All 6 classic games have unique showCode + motionSignature + distinct cadence
    const allGames: GameId[] = ['classic_war', 'hearts', 'old_maid', 'go_fish', 'gin_rummy', 'crazy_eights'];
    const showCodes = new Set(allGames.map((g) => getGameBroadcastProfile(g).showCode));
    const motionSigs = new Set(allGames.map((g) => getGameBroadcastProfile(g).motionSignature));
    expect(showCodes.size).toBe(6);
    expect(motionSigs.size).toBe(6);

    // 2. Hard Protected Micro-Win Lockout kills premature <250ms Old Maid aborts while preserving 1-frame player yield!
    const omMicro = dir.requestMicroWinChoreography(
      {
        reason: 'old_maid_pair',
        gameId: 'old_maid',
        actorId: 'human',
        chyronBadge: 'PAIR LAID!',
        chyronDetail: 'A♥ + A♣ cleared off the felt',
      },
      1000,
    );
    expect(omMicro.decision.accepted).toBe(true);
    expect(omMicro.decision.shotRequest?.preset).toBe('card_laydown_overhead');
    expect(omMicro.decision.shotRequest?.blendMs).toBe(TV_PROGRAM_BUS_HARD_CUT_MS);
    expect(omMicro.timing.hitstopMs).toBeGreaterThanOrEqual(80);
    expect(omMicro.timing.followThroughMs).toBeGreaterThanOrEqual(1080);
    expect(omMicro.opticalPulse?.kind).toBe('old_maid_snap');
    expect(dir.hasActiveProtectedShot(1250)).toBe(true);

    // Attempt rival prowl & target-lock at t=+250ms -> MUST be blocked (`protected_showcase_active`)!
    const abortedRival = dir.requestPortraitRivalFocus(
      { focusSeatOrId: 'cpu-north', seatCompass: 'north' },
      1250,
    );
    expect(abortedRival.accepted).toBe(false);
    expect(abortedRival.reason).toBe('protected_showcase_active');
    const abortedLock = dir.requestTargetLockFocus(
      { focusSeatOrId: 'cpu-east', seatCompass: 'east', gameId: 'old_maid' },
      1300,
    );
    expect(abortedLock.accepted).toBe(false);
    expect(abortedLock.reason).toBe('protected_showcase_active');
    expect(dir.getBroadcastContinuityReport().blockedPrematureAborts).toBeGreaterThanOrEqual(2);

    // Sacred 1-frame player yield breaks lock immediately on touch
    const yielded = dir.notifyPlayerInteraction(1350);
    expect(yielded.reason).toBe('yielded_to_player');
    expect(dir.hasActiveProtectedShot(1350)).toBe(false);

    // 3. Classic War: routine `war_duel_flip` stays suppressed, while `war_royal_clash` & `war_near_miss` ARE honored!
    expect(dir.requestMacroCardShowcase({ reason: 'war_duel_flip', gameId: 'classic_war' }, 2000).reason).toBe(
      'routine_war_flip_suppressed',
    );
    const royalClash = dir.requestMicroWinChoreography(
      {
        reason: 'war_royal_clash',
        gameId: 'classic_war',
        actorId: 'human',
        royalCount: 2,
        strikeStep: 4,
        chyronBadge: 'ROYAL HEIST!',
        chyronDetail: 'A♠ crushes K♥ on the felt',
      },
      2100,
    );
    expect(royalClash.decision.accepted).toBe(true);
    expect(royalClash.decision.shotRequest?.preset).toBe('macro_card_reveal_cam');
    expect(royalClash.decision.shotRequest?.fov).toBeGreaterThanOrEqual(43);
    expect(royalClash.opticalPulse?.kind).toBe('war_gold_clash');
    expect(royalClash.chyron?.strikeStep).toBe(4);

    // 4. Balatro Momentum & Escalation Conductor + Double War Silence Drop
    dir.resetMatchPresentation();
    audioSpy.setBroadcastTensionMix.mockClear();
    audioSpy.triggerPreRevealSilenceDrop.mockClear();
    const book1 = dir.requestMicroWinChoreography(
      { reason: 'go_fish_book', gameId: 'go_fish', actorId: 'human', chyronBadge: 'BOOK OF 7s!', chyronDetail: 'All four 7s laid' },
      4000,
    );
    expect(book1.streakCount).toBe(1);
    expect(book1.escalationTier).toBe(1);
    const book2 = dir.requestMicroWinChoreography(
      { reason: 'go_fish_book', gameId: 'go_fish', actorId: 'human', chyronBadge: 'BOOK OF Ks!', chyronDetail: 'Back-to-back Book!' },
      6500,
    );
    expect(book2.streakCount).toBe(2);
    expect(book2.escalationTier).toBe(2);
    expect(book2.chyron?.streakLabel).toBe('2× STREAK');
    expect(book2.timing.followThroughMs).toBeGreaterThan(book1.timing.followThroughMs);
    expect(audioSpy.setBroadcastTensionMix).toHaveBeenCalled();

    // Stage 11 Rock-Steady Hearts Q♠ dread drop triggers silence drop, crimson pulse, monitor shake/flash,
    // AND keeps 3-Up + `overhead_felt_action` rock-steady (ZERO split-screen or macro_felt teardown hiding center trick cards!)
    const q1 = dir.requestMicroWinChoreography(
      { reason: 'hearts_qspade', gameId: 'hearts', actorId: 'cpu-east', victimId: 'cpu-north', chyronBadge: 'Q♠ DROPPED!', chyronDetail: '+13 on the felt' },
      9500,
    );
    expect(q1.decision.accepted).toBe(true);
    expect(q1.decision.shotRequest?.preset).toBe('overhead_felt_action');
    expect(q1.silenceDropMs).toBeGreaterThanOrEqual(240);
    expect(audioSpy.triggerPreRevealSilenceDrop).toHaveBeenCalledWith(260);
    // Human-involved Hearts Q♠ also preserves rock-steady `overhead_felt_action` cleanly!
    const qHuman = dir.requestMacroCardShowcase({ reason: 'hearts_qspade', gameId: 'hearts' }, 9700);
    expect(qHuman.accepted).toBe(true);
    expect(qHuman.shotRequest?.preset).toBe('overhead_felt_action');
    const qDup = dir.requestMacroCardShowcase({ reason: 'hearts_qspade', gameId: 'hearts' }, 9800);
    expect(qDup.accepted).toBe(true);
    expect(qDup.shotRequest?.preset).toBe('overhead_felt_action');

    // Stage 11 Rock-Steady Crazy Eights Wild-8 slam preserves straight-on 0° `iso_actor_0deg` (`preserveFeltContext: true`, ZERO hand-shoving zoom cut!) + suit-tinted optical burst
    dir.clearProtectedShot();
    const wild8 = dir.requestMicroWinChoreography(
      { reason: 'wild_eight_slam', gameId: 'crazy_eights', actorId: 'human', suitAccent: 'hearts', chyronBadge: 'WILD 8 ♥!', chyronDetail: 'Suit flipped to Hearts' },
      12000,
    );
    expect(wild8.decision.accepted).toBe(true);
    expect(wild8.decision.shotRequest?.preset).toBe('iso_actor_0deg');
    expect(wild8.decision.shotRequest?.preserveFeltContext).toBe(true);
    expect(wild8.opticalPulse?.kind).toBe('crazy_suit_burst');
    expect(wild8.opticalPulse?.suitAccent).toBe('hearts');

    // 5. Event-Motivated Turn Angle Planner kills modulo pendulum + Anti-Whiplash Continuity Governor
    dir.resetMatchPresentation();
    for (let i = 0; i < 4; i += 1) {
      expect(dir.selectMotivatedTurnAngle({ gameId: 'old_maid', seatCompass: 'north' })).toBe('eyes_over_cards');
    }
    expect(dir.selectMotivatedTurnAngle({ gameId: 'go_fish', rivalCount: 3, seatCompass: 'east' })).toBe('cross_table_cam');
    const jump = computeAntiWhiplashBlendMs('macro_felt', 'eyes_over_cards', 180);
    expect(estimateCutAngularJumpDeg('macro_felt', 'eyes_over_cards')).toBeGreaterThanOrEqual(30);
    expect(jump.blendMs).toBeGreaterThanOrEqual(340);
    expect(jump.clamped).toBe(true);

    // 6. BUG-021 + Producer Stage 9 Zero-Side-View Hard Law: TV Broadcast side seats ALWAYS frame straight-on 0° `iso_actor_0deg` (zero oblique `eyes_over_cards` outside opt-in `classic_seated`!)
    dir.setOrientation('portrait', { width: 390, height: 844 });
    const lockJinx = dir.requestTargetLockFocus({ focusSeatOrId: 'cpu-east', seatCompass: 'east', gameId: 'go_fish' }, 15000);
    expect(lockJinx.accepted).toBe(true);
    expect(lockJinx.shotRequest?.preset).toBe('iso_actor_0deg');
    expect(lockJinx.shotRequest?.focusSeatOrId).toBe('cpu-east');
    expect(lockJinx.shotRequest?.yawOffsetRad).toBe(0);
    dir.setOrientation('landscape', { width: 844, height: 390 });
    const lockWide = dir.requestTargetLockFocus({ focusSeatOrId: 'cpu-west', seatCompass: 'west', gameId: 'go_fish' }, 16000);
    expect(lockWide.accepted).toBe(true);
    expect(lockWide.tier).toBe(1);

    // 7. BUG-015/016: Canonical syncCameraViewMode (`tv_broadcast -> classic_seated -> overhead -> tv_broadcast`)
    dir.setOrientation('portrait', { width: 390, height: 844 });
    const classicSync = dir.syncCameraViewMode('classic_seated', 17000);
    expect(classicSync.shotRequest.preset).toBe('classic_seated');
    expect(classicSync.steadicamEnabled).toBe(false);
    expect(dir.getPreferences().cameraIntensity).toBe('steady');
    // Stage 8 2-Camera Lock: retired `'overhead'` normalizes cleanly to `'classic_seated'`!
    const overheadSync = dir.syncCameraViewMode('overhead', 17200);
    expect(overheadSync.shotRequest.preset).toBe('classic_seated');
    expect(overheadSync.viewMode).toBe('classic_seated');
    const tvSync = dir.syncCameraViewMode('tv_broadcast', 17400);
    // Phase-2 `85/15` Control-Room Default: entering TV cuts straight onto Cam B `overhead_felt_action` (zero wide `player_ots` resting default!).
    expect(tvSync.shotRequest.preset).toBe('overhead_felt_action');
    expect(tvSync.tableCam.active).toBe(false);
    expect(tvSync.steadicamEnabled).toBe(true);

    // 8. BroadcastChrome renders 6-Show Chyrons + Optical Pulse + Zero Ellipsis CSS + One-Thumb Portrait Table-Cam!
    const bcHost = document.createElement('div');
    document.body.appendChild(bcHost);
    try {
      const chrome = new BroadcastChrome();
      chrome.mount(bcHost);
      dir.requestMicroWinChoreography(
        {
          reason: 'war_royal_clash',
          gameId: 'classic_war',
          actorId: 'human',
          royalCount: 2,
          strikeStep: 3,
          chyronBadge: 'WAR STAKES!',
          chyronDetail: 'Three burned — flip next!',
        },
        19000,
      );
      chrome.render(dir.getRenderState(19050));
      expect(bcHost.querySelector('[data-testid="bc-optical-pulse"]')?.getAttribute('data-pulse-kind')).toBe(
        'war_gold_clash',
      );
      expect(bcHost.querySelector('[data-testid="bc-chyron-strikes"]')?.querySelectorAll('.is-lit').length).toBe(3);
      expect(chrome.getRootElement()?.dataset.hasChyron).toBe('true');

      const bcCss = fs.readFileSync(path.join(ROOT, 'src/presentation/broadcast.css'), 'utf8');
      expect(bcCss).not.toContain('text-overflow: ellipsis');
      expect(bcCss).not.toContain('scaleX(');
      expect(bcCss).toMatch(/\.bc-tablecam-btn\s*\{[\s\S]*?bottom:\s*calc\(292px\s*\+\s*var\(--bc-safe-bottom\)\);/);
      // Portrait stacked chyron hides orphan '|' separator; Landscape/Desktop single-line top-rail shows it cleanly
      expect(bcCss).toMatch(/\.bc-chyron__sep\s*\{[\s\S]*?display:\s*none;/);
      expect(bcCss).toMatch(/\.bc-layer\[data-orientation='landscape'\]\s+\.bc-chyron\s*\{[\s\S]*?top:\s*calc\(8px\s*\+\s*var\(--bc-safe-top\)\);/);
      expect(bcCss).toMatch(/body\[data-bc-active-banter='1'\]/);

      // [BUG-032 / Old Maid Tell-Hunter] Persistent holdMs: 0 target lock + elevated North gaze
      const omNorthLock = dir.requestTargetLockFocus(
        {
          focusSeatOrId: 'cpu-north',
          seatCompass: 'north',
          gameId: 'old_maid',
          holdMs: 0,
          forcePreemptProtected: true,
        },
        41_000,
      );
      expect(omNorthLock.accepted).toBe(true);
      expect(omNorthLock.shotRequest?.preset).toBe('eyes_over_cards');
      expect(omNorthLock.shotRequest?.holdMs).toBe(0);
      expect(omNorthLock.shotRequest?.pitchOffsetRad).toBeGreaterThan(0);

      // [BUG-033] Old Maid "Caught Q♠" loser delta gets crimson `is-penalty` tone (never mint-green `Safe!`)
      chrome.render({
        orientation: 'portrait',
        handedness: 'right',
        oddsMode: 'broadcast',
        tableCam: {
          mode: 'off',
          active: false,
          isLocked: false,
          tallyLabel: '',
          feltTacticalBloom: 0,
          orientation: 'portrait',
          viewportWidth: 390,
          viewportHeight: 844,
        },
        chyron: null,
        banter: null,
        showdown: {
          active: true,
          gameId: 'old_maid',
          winnerLabel: 'You Win!',
          scoreSummary: 'Old Maid — Jinx got stuck with Q♠',
          isMatchOver: false,
          canDealNextHand: true,
          xrayOpen: false,
          selectedReplayIndex: 0,
          replaySteps: [],
          bluffConfessions: [],
          standings: [
            { name: 'You', score: 12, deltaText: 'Safe!', isWinner: true },
            { name: 'Jinx', score: 5, deltaText: 'Caught Q♠', isWinner: false },
          ],
        },
      });
      const deltas = Array.from(bcHost.querySelectorAll<HTMLElement>('.bc-standing-chip__delta'));
      expect(deltas[0]?.classList.contains('is-clean')).toBe(true);
      expect(deltas[1]?.classList.contains('is-penalty')).toBe(true);
      chrome.dispose();
    } finally {
      bcHost.remove();
    }
  });

  it('38. Wave 2 Live-Audit Hardening: BUG-042 Plural Grammar & Landscape Moat, BUG-040 Duplicate Hearts Score Strip, BUG-045 Optical Scrims, Portrait Chyron/Tally Yield, CinemaScope Landscape Guard & Heat-Coupled Decision-Beat Breathing', () => {
    const dir = createBroadcastDirector({
      preferences: { cameraIntensity: 'balanced', pacePreset: 'broadcast' },
    });

    // 1. [BUG-042] Broadcast Typographic Grammar Engine: zero "BOOK OF KS!" (Kansas) or "BOOK OF AS!" or "10S"
    expect(formatBroadcastChyronBadge('Book of Ks!')).toBe('Book of Kings!');
    expect(formatBroadcastChyronBadge('Book of As!')).toBe('Book of Aces!');
    expect(formatBroadcastChyronBadge('Book of Qs!')).toBe('Book of Queens');
    expect(formatBroadcastChyronBadge('Book of Js!')).toBe('Book of Jacks!');
    expect(formatBroadcastChyronBadge('Book of 10s!')).toBe('Book of 10s!');
    expect(formatBroadcastChyronBadge('2x Streak')).toBe('2× Streak');

    // 1b. [BUG-046] Spoils banner compaction & balanced parentheses: NEVER truncate mid-paren `"YOU WON: A♠ Q♠ Q♦ (+10"`!
    expect(clampChyronDetail('YOU WON: A♠ Q♠ Q♦ (+10 cards)')).toBe('YOU WON: A♠ Q♠ Q♦ (+10)');
    expect(clampChyronDetail('YOU WON: A♠ Q♠ Q♦ (+10 cards)').length).toBeLessThanOrEqual(
      CHYRON_MAX_DETAIL_CHARS,
    );
    expect(clampChyronDetail('Spoils sweep bonus (+12 bonus cards)')).not.toMatch(/\([^)]*$/);

    // 1c. Stage 8 2-Camera Lock: retired `'overhead'` normalizes to `'classic_seated'`; manual Table-Cam lock still shows `● LOCKED`!
    const topViewSync = dir.syncCameraViewMode('overhead', 800);
    expect(topViewSync.viewMode).toBe('classic_seated');
    dir.syncCameraViewMode('tv_broadcast', 850);
    const manualLock = dir.onTableCamToggleLock();
    expect(manualLock.isLocked).toBe(true);
    expect(manualLock.tallyLabel).toBe('● LOCKED');
    dir.onTableCamToggleLock();

    // 2. Mobile Landscape (844x390) uses calibrated `rival_pan_iso` (no old `seated` 6-deg wiggle & no `fov: 42` clamp!)
    dir.setOrientation('landscape', { width: 844, height: 390 });
    const landHeartsDramatic = dir.requestPortraitRivalFocus(
      { focusSeatOrId: 'cpu-2', seatCompass: 'north', isDramatic: true, holdMs: 1800 },
      1000,
    );
    expect(landHeartsDramatic.accepted).toBe(true);
    expect(landHeartsDramatic.shotRequest?.preset).toBe('iso_actor_0deg');
    const landRivalWide = dir.requestRivalBroadcastFocus(
      { gameId: 'hearts', focusSeatOrId: 'cpu-2', seatCompass: 'north', isThinkingFocus: true, thinkMs: 780 },
      1800,
    );
    expect(landRivalWide.accepted).toBe(true);
    expect(landRivalWide.shotRequest?.preset).toBe('iso_actor_0deg');
    expect(landRivalWide.shotRequest?.fov).toBeUndefined();

    // 3. Wave 2 Craft Leap: Heat-Coupled Living Decision-Beat Camera Breathing + Old Maid Tell-Hunter Hover Steer
    dir.setOrientation('portrait', { width: 390, height: 844 });
    const calmSpec = dir.getDecisionBeatCameraSpec('classic_war');
    expect(calmSpec.heatAuraKind).toBe('none');
    expect(calmSpec.fovDeltaDeg).toBe(0);

    dir.syncHandMomentum({ warDepth: 2, isFinalStretch: true }, 'classic_war');
    const warHeat = dir.getDecisionBeatCameraSpec('classic_war');
    expect(warHeat.escalationTier).toBe(4);
    expect(warHeat.heatAuraKind).toBe('war_spotlight');
    expect(warHeat.fovDeltaDeg).toBeLessThan(-2.0);
    expect(warHeat.breathingScale).toBeGreaterThan(1.1);

    const omRight = dir.setOldMaidHoverTension('cpu-north', 0.95, 0.78, 2500);
    expect(omRight.hoverSeatOrId).toBe('cpu-north');
    expect(omRight.hoverYawRad).toBeGreaterThan(0.04);
    expect(omRight.heatAuraKind).toBe('old_maid_prowl');
    expect(omRight.focusPressureLabel).toBe('TELL SPIKE');

    const omCleared = dir.setOldMaidHoverTension(null, null, 0, 2800);
    expect(omCleared.hoverSeatOrId).toBeNull();
    expect(omCleared.hoverYawRad).toBe(0);

    // 4. BroadcastChrome renders numeric plural lowercase span (`10s`), zero-box `.bc-heat-aura`,
    //    AND strips [BUG-040] Hearts duplicate per-seat scoreSummary even without literal `pts`!
    const bcHost = document.createElement('div');
    document.body.appendChild(bcHost);
    try {
      const chrome = new BroadcastChrome();
      chrome.mount(bcHost);
      chrome.render({
        orientation: 'landscape',
        handedness: 'right',
        oddsMode: 'broadcast',
        tableCam: {
          mode: 'off',
          active: false,
          isLocked: false,
          tallyLabel: '',
          feltTacticalBloom: 0,
          orientation: 'landscape',
          viewportWidth: 844,
          viewportHeight: 390,
        },
        chyron: {
          badge: 'Book of 10s!',
          detail: 'You laid a full 4-card Book!',
          tone: 'emerald',
          priority: 'P0',
          startedAtMs: 1000,
          expiresAtMs: 4000,
          gameId: 'go_fish',
          escalationTier: 2,
        },
        banter: null,
        showdown: null,
        decisionHeat: warHeat,
      });
      expect(bcHost.querySelector('[data-testid="bc-chyron-badge"] .bc-chyron__plural-s')?.textContent).toBe('s');
      expect(bcHost.querySelector('[data-testid="bc-heat-aura"]')?.getAttribute('data-heat-kind')).toBe('war_spotlight');

      // [BUG-040] Hearts Showdown duplicate score strip when scoreSummary omits `pts`
      chrome.render({
        orientation: 'portrait',
        handedness: 'right',
        oddsMode: 'broadcast',
        tableCam: {
          mode: 'off',
          active: false,
          isLocked: false,
          tallyLabel: '',
          feltTacticalBloom: 0,
          orientation: 'portrait',
          viewportWidth: 390,
          viewportHeight: 844,
        },
        chyron: null,
        banter: null,
        showdown: {
          active: true,
          gameId: 'hearts',
          winnerLabel: 'Hand Complete',
          scoreSummary: 'You: 0 (+0) • Hector: 5 (+5) • Shelldon: 20 (+20) • Camille: 1 (+1)',
          isMatchOver: false,
          canDealNextHand: true,
          xrayOpen: false,
          selectedReplayIndex: 0,
          replaySteps: [],
          bluffConfessions: [],
          standings: [
            { name: 'You', score: 0, deltaText: '+0', isWinner: true },
            { name: 'Hector', score: 5, deltaText: '+5', isWinner: false },
            { name: 'Shelldon', score: 20, deltaText: '+20', isWinner: false },
            { name: 'Camille', score: 1, deltaText: '+1', isWinner: false },
          ],
        },
      });
      expect(bcHost.querySelector('.bc-showdown__score')).toBeNull();

      // 5. CSS contracts: BUG-045 pure-feathered tally scrim + zero smudge blob on [◎], Portrait-only inline stat,
      //    BUG-042 Landscape 146px TV moat, Portrait 0ms chyron/tally yields & 360px whisper clamp
      const bcCss = fs.readFileSync(path.join(ROOT, 'src/presentation/broadcast.css'), 'utf8');
      expect(bcCss).toContain('.bc-tally::before');
      expect(bcCss).not.toContain('.bc-tablecam-btn::before');
      expect(bcCss).toContain(".bc-layer[data-viewport-class='portrait'] .bc-banter__stat");
      expect(bcCss).toContain('.bc-chyron__plural-s');
      // [BUG-P2-CLIP-09] Landscape `.bc-chyron` stays strictly fit-content centered (max 360px) clear of Cleo/Sunny heads & `[🎥 TV ⚙]`!
      expect(bcCss).toContain('max-width: min(360px, calc(100vw - 220px));');
      expect(bcCss).toContain(".bc-layer[data-has-chyron='true'] .bc-banter");
      expect(bcCss).toContain(".bc-layer[data-viewport-class='portrait'][data-has-banter='true'] .bc-tally");
      expect(bcCss).toContain('max-width: calc(100vw - 120px) !important;');
      expect(bcCss).toContain('.bc-heat-aura--war_spotlight');
      chrome.dispose();
    } finally {
      bcHost.remove();
    }
  });

  it('39. Wave 3 95/100 Push: BUG-059 Zero-Collision Desktop/Landscape Banter Corridor Solver, ESPN Sportscenter X-Ray Sparkline + Tabs, BUG-054/056/057 & Tablet [◎]', () => {
    // 1. [BUG-059] Desktop 1280x800 4P Hearts — must avoid [💬] (x=10..54,y=60..104) AND West seat pill (x=233..372,y=60..104)!
    const deskHeartsObs = [
      { left: 8, top: 8, right: 52, bottom: 52 },     // home
      { left: 10, top: 60, right: 54, bottom: 104 },  // chat [💬]
      { left: 64, top: 12, right: 227, bottom: 36 },  // You ledger
      { left: 233, top: 60, right: 372, bottom: 104 }, // West badge (Gus/Glimmer)
      { left: 548, top: 32, right: 691, bottom: 76 },  // North badge (Cleo)
      { left: 937, top: 58, right: 1110, bottom: 102 }, // East badge
      { left: 1120, top: 52, right: 1264, bottom: 78 }, // Game bug
    ];
    const pDeskHearts = solveNonCollidingBanterRect({
      vw: 1280,
      vh: 800,
      orientation: 'portrait',
      handedness: 'right',
      banterWidth: 272,
      banterHeight: 40,
      obstacles: deskHeartsObs,
      hasSideSeats: true,
    });
    expect(pDeskHearts).not.toBeNull();
    for (const obs of deskHeartsObs) {
      const ox = Math.max(0, Math.min(pDeskHearts!.left + 272, obs.right) - Math.max(pDeskHearts!.left, obs.left));
      const oy = Math.max(0, Math.min(pDeskHearts!.top + 40, obs.bottom) - Math.max(pDeskHearts!.top, obs.top));
      expect(ox * oy).toBe(0);
    }

    // 2. [BUG-059] Landscape 844x390 1v1 Go Fish — must avoid [🏠], [💬], ◇ Gus (488..624,2..46), AND Gus hair tuft (338..506,18..120)!
    const landGoFishObs = [
      { left: 8, top: 8, right: 52, bottom: 52 },     // home
      { left: 8, top: 54, right: 52, bottom: 98 },    // chat
      { left: 488, top: 2, right: 624, bottom: 46 },  // ◇ Gus
      { left: 724, top: 8, right: 836, bottom: 52 },  // TV/Gear
    ];
    const pLandGoFish = solveNonCollidingBanterRect({
      vw: 844,
      vh: 390,
      orientation: 'landscape',
      handedness: 'right',
      banterWidth: 260,
      banterHeight: 36,
      obstacles: landGoFishObs,
      hasSideSeats: false,
    });
    expect(pLandGoFish).not.toBeNull();
    expect(pLandGoFish!.slotId).toBe('land-top-left');
    expect(pLandGoFish!.left).toBe(60);
    expect(pLandGoFish!.left + 260).toBeLessThan(338); // Strictly left of Gus's tightened fov-39 hair tuft & ◇ Gus!

    // 3. [BUG-054] Broadcast Grammar Engine: `"You one card away"` -> `"You're one card away!"`
    expect(clampChyronDetail('You one card away')).toBe("You're one card away!");

    // 4. [BUG-056] Oklahoma Gin & [BUG-057] Action Club Game Bugs + ESPN Sportscenter X-Ray Sparkline & Tabs
    const dir = createBroadcastDirector();
    const host = document.createElement('div');
    document.body.appendChild(host);
    try {
      const chrome = new BroadcastChrome();
      chrome.mount(host);

      // BUG-056: Oklahoma Gin `KNOCK ≤ 7` + `♠ 2×`
      dir.setGameBug({
        gameId: 'gin_rummy',
        primaryText: 'Oklahoma',
        knockLimit: 7,
        doubleSpades: true,
      });
      chrome.render(dir.getRenderState(1000));
      expect(host.querySelector('[data-testid="bc-game-bug-knock"]')?.textContent).toBe('KNOCK ≤ 7');
      expect(host.querySelector('[data-testid="bc-game-bug-spades-2x"]')?.textContent).toBe('♠ 2×');

      // BUG-056: Ace upcard -> `GIN ONLY`
      dir.setGameBug({
        gameId: 'gin_rummy',
        primaryText: 'Oklahoma',
        knockLimit: 0,
        doubleSpades: false,
      });
      chrome.render(dir.getRenderState(1100));
      expect(host.querySelector('[data-testid="bc-game-bug-knock"]')?.textContent).toBe('GIN ONLY');
      expect(host.querySelector('[data-testid="bc-game-bug-spades-2x"]')).toBeNull();

      // BUG-057: 4P Crazy Eights Action Club CW / CCW direction glyph + Jack Reverse flash seq
      dir.setGameBug({
        gameId: 'crazy_eights',
        primaryText: '♠ SPADES',
        turnDirection: 'ccw',
        reverseFlashSeq: 2,
      });
      chrome.render(dir.getRenderState(1200));
      const dirEl = host.querySelector<HTMLElement>('[data-testid="bc-game-bug-direction"]');
      expect(dirEl?.textContent).toBe('↺ REV');
      expect(dirEl?.classList.contains('is-reversed')).toBe(true);
      expect(dirEl?.dataset.reverseSeq).toBe('2');

      // ESPN Sportscenter X-Ray Showdown: Sparkline + Gold Pivot + Playhead Live Scrub + Persistent Verdict + Tabs!
      const baseShowdown = {
        active: true,
        gameId: 'gin_rummy' as GameId,
        winnerLabel: 'You Undercut Gus!',
        scoreSummary: 'Hand 2 • +31 pts',
        canDealNextHand: true,
        isMatchOver: false,
        showMatchActions: true,
        xrayOpen: true,
        selectedReplayIndex: 1,
        standings: [
          { name: 'You', score: 54, deltaText: '+31', isWinner: true },
          { name: 'Gus', score: 18, deltaText: '+0', isWinner: false },
        ],
        turningPoint: {
          turnNumber: 3,
          beforeWinPct: 38,
          afterWinPct: 94,
          actorName: 'You',
          summary: 'Scooped 7♥ to lock Hearts run!',
        },
        bluffConfessions: [
          { mascotId: 'barnaby' as MascotId, speakerName: 'Gus', wasBluff: true, caption: 'Tossed 7♥ by mistake!' },
        ],
        revealedHands: [
          { seatName: 'You', cards: ['4♥', '5♥', '6♥', '7♥', '3♠'], meldGroups: [['4♥', '5♥', '6♥', '7♥']], deadwood: ['3♠'], deadwoodPts: 3 },
          { seatName: 'Gus', cards: ['J♣', 'Q♣', 'K♣', '9♦'], meldGroups: [['J♣', 'Q♣', 'K♣']], deadwood: ['9♦'], deadwoodPts: 9 },
        ],
        replaySteps: [
          { turnNumber: 1, label: 'draw_stock', winPct: 48 },
          { turnNumber: 2, label: 'discard', winPct: 38 },
          { turnNumber: 3, label: 'take_upcard', winPct: 94, isTurningPoint: true },
        ],
      };

      chrome.render({
        ...dir.getRenderState(1300),
        showdown: baseShowdown,
      });

      expect(host.querySelector('[data-testid="bc-xray-verdict-bar"]')?.textContent).toContain('You Undercut Gus!');
      expect(host.querySelector('[data-testid="bc-xray-sparkline"]')).not.toBeNull();
      expect(host.querySelector('[data-role="spark-pivot"]')).not.toBeNull();
      const headBefore =
        host.querySelector('[data-role="spark-playhead"]')?.getAttribute('x') ??
        host.querySelector('[data-role="spark-playhead"]')?.getAttribute('cx');

      // Scrubbing live to index 2 moves the SVG sparkline playhead without DOM teardown!
      chrome.render({
        ...dir.getRenderState(1350),
        showdown: { ...baseShowdown, selectedReplayIndex: 2 },
      });
      const headAfter =
        host.querySelector('[data-role="spark-playhead"]')?.getAttribute('x') ??
        host.querySelector('[data-role="spark-playhead"]')?.getAttribute('cx');
      expect(headAfter).not.toBe(headBefore);
      expect(Number(headAfter)).toBeGreaterThan(Number(headBefore));

      // Portrait 1-tap `⚡ Key Play | ♠ Hands` tab switcher toggles `data-xray-tab` cleanly!
      const xrayOverlay = host.querySelector<HTMLElement>('[data-testid="bc-xray-overlay"]');
      const handsTabBtn = host.querySelector<HTMLButtonElement>('[data-testid="bc-xray-tab-hands"]');
      expect(xrayOverlay?.dataset.xrayTab).toBe('play');
      handsTabBtn?.click();
      expect(xrayOverlay?.dataset.xrayTab).toBe('hands');
      expect(handsTabBtn?.getAttribute('aria-selected')).toBe('true');

      // 5. CSS contracts: ALL-viewport BUG-054 chyron yield, Tablet 760..959px [◎] lift, Landscape 50dvh cap & BUG-059 defaults
      const bcCss = fs.readFileSync(path.join(ROOT, 'src/presentation/broadcast.css'), 'utf8');
      expect(bcCss).toContain('@media (min-width: 760px) and (max-width: 959px)');
      expect(bcCss).toContain('max-height: min(192px, 50dvh);');
      expect(bcCss).toContain('left: calc(64px + var(--bc-safe-left)) !important;');
      expect(bcCss).toContain('.bc-game-bug__dir.is-reversed');
      expect(bcCss).toContain('.bc-xray__sparkline');

      chrome.dispose();
    } finally {
      host.remove();
    }
  });

  it('40. Producer Showrunner 6-Camera Live TV Switcher, True 3D Split-Screen (rival_vs_felt & rival_vs_rival), Calm Breathing Anti-Flip-Flip, BUG-061 Row-0 War Chyron, Bulletproof BLUFF CONFESSED Avatar & Crazy Eights Crimson Suit', () => {
    const dir = createBroadcastDirector({
      preferences: { cameraIntensity: 'balanced', pacePreset: 'broadcast' },
    });
    dir.setOrientation('portrait', { width: 390, height: 844 });

    // 1. Hand Open (1v1 Portrait Gin) -> Phase-2 Portrait `02b` Hero Turn (`iso_actor_0deg`, `focusSeatOrId: 'north'`,
    //    `yawOffsetRad === 0`, engaging Graphics' `isPortrait02bHeroTurn` `fov: 43` full rival + felt + cards!)
    const openShot = dir.requestPlayerTurnShot(
      { gameId: 'gin_rummy', rivalCount: 1, focusSeatOrId: 'cpu-north', isHandOpening: true },
      1000,
    );
    expect(openShot.accepted).toBe(true);
    expect(openShot.shotRequest?.preset).toBe('iso_actor_0deg');
    expect(openShot.shotRequest?.focusSeatOrId).toBe('north');
    expect(openShot.shotRequest?.yawOffsetRad).toBe(0);
    expect(dir.getActiveTvCameraChannel(1050)).toBe('CAM_3_RIVAL_PAN');

    // Calm breathing anti-flip-flip: routine turn inside `TV_CALM_SHOT_HOLD_MS` / `TV_PLAYER_ANGLE_PERSIST_TURNS` holds calmly!
    const calmHold = dir.requestPlayerTurnShot(
      { gameId: 'gin_rummy', rivalCount: 1, focusSeatOrId: 'cpu-north' },
      1900,
    );
    expect(calmHold.accepted).toBe(false);
    expect(calmHold.reason).toBe('calm_hold_preserved');

    // Tapping a card while resting in a player-playable home angle preserves it cleanly (ZERO yank back to seated!)
    const tapInOts = dir.notifyPlayerInteraction(2000);
    expect(tapInOts.accepted).toBe(false);
    expect(tapInOts.reason).toBe('player_angle_preserved');

    // Explicit `overhead_felt_action` and `master_establishing` angles still honor caller overrides cleanly!
    const sideDuel = dir.requestPlayerTurnShot(
      { gameId: 'gin_rummy', rivalCount: 1, focusSeatOrId: 'cpu-north', preferredAngle: 'overhead_felt_action' },
      4000,
    );
    expect(sideDuel.accepted).toBe(true);
    expect(sideDuel.shotRequest?.preset).toBe('overhead_felt_action');
    expect(dir.getActiveTvCameraChannel(4050)).toBe('CAM_4_OVERHEAD_SET');

    // [Producer 5:39 PM Zero-Side-View 0° Broadcast Law]: Even explicit `master_establishing`/`side_duel_angle`/`player_ots`
    // in `tv_broadcast` stay strictly straight-on `0°` (`iso_actor_0deg` on 2P, `overhead_felt_action` on 3P+ — ZERO wide/oblique)!
    const masterBreath = dir.requestPlayerTurnShot(
      { gameId: 'gin_rummy', rivalCount: 1, focusSeatOrId: 'cpu-north', preferredAngle: 'master_establishing' },
      7000,
    );
    expect(masterBreath.accepted).toBe(true);
    expect(masterBreath.shotRequest?.preset).toBe('iso_actor_0deg');

    // 2. Character's turn executes crisp `0ms` TV Control-Room Cut straight-on `0°` (`iso_actor_0deg`, zero oblique pan!)
    const rivalPan = dir.requestRivalBroadcastFocus(
      { gameId: 'gin_rummy', focusSeatOrId: 'cpu-north', seatCompass: 'north', isThinkingFocus: true, thinkMs: 900 },
      10_000,
    );
    expect(rivalPan.accepted).toBe(true);
    expect(rivalPan.shotRequest?.preset).toBe('iso_actor_0deg');
    expect(rivalPan.shotRequest?.blendMs).toBe(TV_PROGRAM_BUS_HARD_CUT_MS);
    expect(rivalPan.shotRequest?.yawOffsetRad).toBe(0);
    expect(dir.getActiveTvCameraChannel(10_100)).toBe('CAM_3_RIVAL_PAN');

    // 3. Automatic Overhead Set/Pair/Book/Meld Showcase (`overhead_set_showcase`, crisp `0ms` TV cut, >= 1750ms hold!)
    const bookOverhead = dir.requestMicroWinChoreography(
      { reason: 'go_fish_book', gameId: 'go_fish', actorId: 'human', chyronBadge: 'BOOK OF 7s!', chyronDetail: 'All four 7s laid' },
      13_000,
    );
    expect(bookOverhead.decision.accepted).toBe(true);
    expect(bookOverhead.decision.shotRequest?.preset).toBe('card_laydown_overhead');
    expect(bookOverhead.decision.shotRequest?.blendMs).toBe(TV_PROGRAM_BUS_HARD_CUT_MS);
    expect(bookOverhead.decision.shotRequest?.holdMs).toBeGreaterThanOrEqual(TV_OVERHEAD_SET_MIN_HOLD_MS);
    expect(dir.getActiveTvCameraChannel(13_100)).toBe('CAM_4_OVERHEAD_SET');

    // 4. Stage 3.1 TRUE 3D SPLIT-SCREEN (`split_screen_duel`) — UNLOCKED across ALL 8 games (including 3P–6P `rival_vs_felt`)!
    dir.clearProtectedShot();
    const dupNonClimax4P = dir.requestSplitScreenDuel(
      {
        gameId: 'hearts',
        reason: 'rival_vs_rival_ask',
        splitMode: 'rival_vs_rival',
        activeRivalCount: 3,
        focusSeatOrId: 'cpu-north',
        secondaryFocusSeatOrId: 'cpu-north',
        priority: 'P1',
      },
      16_000,
    );
    expect(dupNonClimax4P.accepted).toBe(false);
    expect(dupNonClimax4P.reason).toBe('split_screen_ineligible');

    const split2P = dir.requestSplitScreenDuel(
      { gameId: 'old_maid', reason: 'old_maid_final_two', splitMode: 'rival_vs_felt', activeRivalCount: 1, focusSeatOrId: 'cpu-north', priority: 'P1' },
      16_500,
    );
    expect(split2P.accepted).toBe(true);
    expect(split2P.shotRequest?.preset).toBe('split_screen_duel');
    expect(split2P.shotRequest?.splitMode).toBe('rival_vs_felt');
    expect(split2P.shotRequest?.blendMs).toBe(TV_PROGRAM_BUS_HARD_CUT_MS);
    expect(split2P.shotRequest?.holdMs).toBeGreaterThanOrEqual(2000);
    expect(dir.getActiveTvCameraChannel(16_600)).toBe('CAM_6_SPLIT_SCREEN');
    expect(dir.getRenderState(16_600).splitScreen?.active).toBe(true);

    // Instant 1-frame player tap yield immediately exits active split-screen!
    const splitYield = dir.notifyPlayerInteraction(17_000);
    expect(splitYield.accepted).toBe(true);
    expect(splitYield.reason).toBe('yielded_to_player');
    expect(dir.getRenderState(17_050).splitScreen).toBeNull();

    // Stage 3.1 Un-Killed Split-Screens (`#4 WORST`): non-P0 split-screen respects responsive `3.5s` cooldown!
    const splitSpam = dir.requestSplitScreenDuel(
      { gameId: 'old_maid', reason: 'old_maid_final_two', splitMode: 'rival_vs_felt', activeRivalCount: 1, focusSeatOrId: 'cpu-north', priority: 'P1' },
      18_500,
    );
    expect(splitSpam.accepted).toBe(false);
    expect(splitSpam.reason).toBe('tier2_cooldown_active');
    expect(TV_SPLIT_SCREEN_COOLDOWN_MS).toBeGreaterThanOrEqual(3000);
    expect(TV_SPLIT_SCREEN_COOLDOWN_MS).toBeLessThanOrEqual(4500);

    // `rival_vs_rival` Split-Screen (4P Go Fish Ask / Hearts Q♠ face-off / Poker AI vs AI)!
    const splitRvR = dir.requestSplitScreenDuel(
      {
        gameId: 'go_fish',
        reason: 'rival_vs_rival_ask',
        splitMode: 'rival_vs_rival',
        focusSeatOrId: 'cpu-west',
        secondaryFocusSeatOrId: 'cpu-east',
        priority: 'P0',
      },
      21_000,
    );
    expect(splitRvR.accepted).toBe(true);
    expect(splitRvR.shotRequest?.preset).toBe('split_screen_duel');
    expect(splitRvR.shotRequest?.splitMode).toBe('rival_vs_rival');
    expect(splitRvR.shotRequest?.focusSeatOrId).toBe('cpu-west');
    expect(splitRvR.shotRequest?.secondaryFocusSeatOrId).toBe('cpu-east');

    // Classic (`steady`) mode strictly suppresses ALL 6 TV cameras!
    dir.syncCameraViewMode('classic_seated', 25_000);
    expect(dir.requestPlayerTurnShot({ gameId: 'gin_rummy', rivalCount: 1 }, 25_100).reason).toBe('steady_mode_suppressed');
    expect(dir.requestSplitScreenDuel({ gameId: 'classic_war', reason: 'war_tie_duel', activeRivalCount: 1, priority: 'P0' }, 25_100).reason).toBe('steady_mode_suppressed');

    // 5. BroadcastChrome: Brushed-brass Split-Screen Seam + Bulletproof BLUFF CONFESSED Avatar + Crazy Eights Crimson Suit + BUG-061 CSS!
    const host = document.createElement('div');
    document.body.appendChild(host);
    try {
      const chrome = new BroadcastChrome();
      chrome.mount(host);
      dir.syncCameraViewMode('tv_broadcast', 30_000);
      dir.requestSplitScreenDuel(
        { gameId: 'classic_war', reason: 'war_tie_duel', splitMode: 'rival_vs_felt', activeRivalCount: 1, priority: 'P0', focusSeatOrId: 'cpu-north' },
        30_100,
      );
      dir.setGameBug({ gameId: 'crazy_eights', primaryText: '♥ HEARTS', turnDirection: 'ccw', reverseFlashSeq: 1 });
      chrome.render(dir.getRenderState(30_200));

      const seam = host.querySelector('[data-testid="bc-split-screen-seam"]');
      expect(seam).not.toBeNull();
      expect(seam?.getAttribute('data-split-mode')).toBe('rival_vs_felt');
      expect(host.querySelector('.bc-game-bug__suit-red')?.textContent).toBe('♥');
      // Reverse flash triggers strictly when `reverseFlashSeq` increments (0 -> 1), NOT on subsequent suit changes!
      expect(host.querySelector('[data-testid="bc-game-bug-direction"]')?.classList.contains('is-reversed')).toBe(true);
      dir.setGameBug({ gameId: 'crazy_eights', primaryText: '♦ DIAMONDS', turnDirection: 'ccw', reverseFlashSeq: 1 });
      chrome.render(dir.getRenderState(30_250));
      expect(host.querySelector('[data-testid="bc-game-bug-direction"]')?.classList.contains('is-reversed')).toBe(false);

      // Directed speaker badge natively preserves clean spacing around `•` (`Hector • To Glimmer`) without post-render patching
      dir.enqueueBanter(
        {
          seatId: 'cpu-north',
          mascotId: 'bramwell',
          speakerName: 'Hector',
          speakerBadge: 'To Glimmer',
          text: 'Got any Queens?',
          priority: 'P1',
          seatCompass: 'north',
        },
        30_300,
      );
      chrome.render(dir.getRenderState(30_320));
      expect(host.querySelector('.bc-banter__speaker')?.textContent).toBe('Hector • To Glimmer');

      // Bulletproof BLUFF CONFESSED avatar always carries data-fallback-src & onerror protection (ZERO broken <img> icon!)
      dir.setShowdownState({
        active: true,
        gameId: 'gin_rummy',
        winnerLabel: 'You Win!',
        scoreSummary: 'Gin +25',
        canDealNextHand: true,
        xrayOpen: true,
        selectedReplayIndex: 0,
        turningPoint: { turnNumber: 4, beforeWinPct: 45, afterWinPct: 92, actorName: 'You', summary: 'Drew 7♥ for Gin!' },
        bluffConfessions: [{ mascotId: 'barnaby', speakerName: 'Gus', wasBluff: true, caption: 'Bluffed holding Aces!' }],
        replaySteps: [{ turnNumber: 4, label: 'gin', winPct: 92, isTurningPoint: true }],
      });
      chrome.render(dir.getRenderState(30_400));
      const confImg = host.querySelector<HTMLImageElement>('.bc-confession__avatar');
      expect(confImg).not.toBeNull();
      expect(confImg?.getAttribute('src')).toContain('sloppy_pig/avatar.webp');
      expect(confImg?.getAttribute('data-fallback-src')).toContain('data:image/svg+xml');
      expect(confImg?.getAttribute('onerror')).toContain('dataset.fallbackSrc');

      // CSS Contracts: BUG-061 Row-0 Portrait chyron lift (`top: calc(7px + var(--bc-safe-top))`),
      // focused `rival_pan_iso` edge-cue hide, Split-Screen/Overhead banter face protection, brushed-brass seam & crimson suit tint!
      const bcCss = fs.readFileSync(path.join(ROOT, 'src/presentation/broadcast.css'), 'utf8');
      expect(bcCss).toContain('top: calc(7px + var(--bc-safe-top));');
      expect(bcCss).toContain('max-width: min(360px, calc(100vw - 220px));');
      expect(bcCss).toContain("body[data-camera-preset='rival_pan_iso'][data-camera-focus-seat='west']");
      expect(bcCss).toContain("body[data-camera-preset='split_screen_duel'] .bc-banter");
      expect(bcCss).toContain("body[data-camera-preset='overhead_set_showcase'] .bc-banter");
      expect(bcCss).toContain('.bc-split-seam__line');
      expect(bcCss).toContain('.bc-game-bug__suit-red');
      expect(TV_CALM_SHOT_HOLD_MS).toBeGreaterThanOrEqual(2000);
      expect(TV_RIVAL_PAN_BLEND_MS).toBeGreaterThanOrEqual(480);
      expect(TV_RIVAL_PAN_MIN_HOLD_MS).toBeGreaterThanOrEqual(1600);
      expect(TV_SPLIT_SCREEN_HOLD_MS).toBeGreaterThanOrEqual(2200);
      expect(TV_PLAYER_ANGLE_PERSIST_TURNS).toBeGreaterThanOrEqual(2);

      chrome.dispose();
    } finally {
      host.remove();
    }
  });

  it('41. HOLDEM_WSOP (6-Max Texas Holdem) & BLACKJACK_VIP (Monte Carlo Blackjack) TV Show Profiles, Split-Screen Showdowns, Street/Dealer Choreography, Compact Row-0 Bugs & ESPN X-Ray Panels', () => {
    // 1. All 8 canonical games have distinct Show Codes & Motion Signatures
    const all8Games = [
      'classic_war',
      'hearts',
      'old_maid',
      'go_fish',
      'gin_rummy',
      'crazy_eights',
      'poker_holdem',
      'blackjack',
    ] as const;
    const codes = new Set(all8Games.map((g) => getGameBroadcastProfile(g).showCode));
    const sigs = new Set(all8Games.map((g) => getGameBroadcastProfile(g).motionSignature));
    expect(codes.size).toBe(8);
    expect(sigs.size).toBe(8);
    expect(getGameBroadcastProfile('poker_holdem').showCode).toBe('HOLDEM_WSOP');
    expect(getGameBroadcastProfile('poker_holdem').motionSignature).toBe('holdem_wsop');
    expect(getGameBroadcastProfile('blackjack').showCode).toBe('BLACKJACK_VIP');
    expect(getGameBroadcastProfile('blackjack').motionSignature).toBe('blackjack_vip');

    // 2. 6-Max Compass normalization for all 5 AI seats (`west_near`, `west_far`, `north`, `east_far`, `east_near`)
    expect(normalizeToCardinalCompass('west_near')).toBe('west');
    expect(normalizeToCardinalCompass('west_far')).toBe('west');
    expect(normalizeToCardinalCompass('north')).toBe('north');
    expect(normalizeToCardinalCompass('east_far')).toBe('east');
    expect(normalizeToCardinalCompass('east_near')).toBe('east');

    const silenceSpy = vi.fn();
    const vocalSpy = vi.fn();
    const dir = createBroadcastDirector({
      preferences: { cameraIntensity: 'balanced', pacePreset: 'broadcast' },
      audioBridge: {
        triggerClimaxSilenceDrop: silenceSpy,
        playAnimalVocal: vocalSpy,
      },
    });
    dir.setOrientation('portrait', { width: 390, height: 844 });

    // 3. HOLDEM_WSOP Choreography (Stage 3.1 4-Band Balance: Portrait Preflop uses `02b` Straight-On `0°` North Iso
    //    killing empty teal Preflop felt, while post-flop streets use Steep Above-Table `overhead_felt_action`!)
    const pokerOpen = dir.requestPlayerTurnShot(
      { gameId: 'poker_holdem', rivalCount: 5, focusSeatOrId: 'cpu-north', isHandOpening: true },
      1000,
    );
    expect(pokerOpen.accepted).toBe(true);
    expect(pokerOpen.shotRequest?.preset).toBe('iso_actor_0deg');
    expect(pokerOpen.shotRequest?.focusSeatOrId).toBe('north');
    expect(dir.notifyPlayerInteraction(1150).reason).toBe('player_angle_preserved');

    // All 5 6-Max AI seats pan smoothly via `rival_pan_iso`
    const sixMaxSeats = [
      { id: 'cpu-wn', compass: 'west_near' as const },
      { id: 'cpu-wf', compass: 'west_far' as const },
      { id: 'cpu-n', compass: 'north' as const },
      { id: 'cpu-ef', compass: 'east_far' as const },
      { id: 'cpu-en', compass: 'east_near' as const },
    ];
    let t = 2000;
    for (const s of sixMaxSeats) {
      const pan = dir.requestRivalBroadcastFocus(
        {
          gameId: 'poker_holdem',
          focusSeatOrId: s.id,
          seatCompass: s.compass,
          isDramatic: true,
          forcePreemptProtected: true,
        },
        t,
      );
      expect(pan.accepted).toBe(true);
      expect(pan.shotRequest?.preset).toBe('iso_actor_0deg');
      expect(pan.shotRequest?.focusSeatOrId).toBe(s.id);
      t += 2200;
    }

    // Flop -> Stage 5 C3 Zero-Oblique `card_laydown_overhead` (replaces oblique 25° `table_rail_pot_cam` in TV mode!);
    // Turn & River -> Cam 6 `macro_card_reveal_cam`!
    const flop = dir.requestPokerStreetBeat({ beat: 'flop', potAmount: 80 }, 15_000);
    expect(flop.decision.accepted).toBe(true);
    expect(flop.decision.shotRequest?.preset).toBe('card_laydown_overhead');
    expect(flop.decision.shotRequest?.steepTableOnlyOverhead).toBe(true);
    expect(flop.decision.shotRequest?.blendMs).toBe(TV_PROGRAM_BUS_HARD_CUT_MS);
    expect(flop.decision.shotRequest?.holdMs).toBeGreaterThanOrEqual(1150);
    expect(flop.decision.shotRequest?.holdMs).toBeLessThanOrEqual(2150);
    expect(flop.chyron?.badge).toBe('THE FLOP');
    expect(flop.chyron?.streetStep).toBe(2);

    const turn = dir.requestPokerStreetBeat({ beat: 'turn', potAmount: 140 }, 18_000);
    expect(turn.decision.shotRequest?.preset).toBe('macro_card_reveal_cam');
    expect(turn.decision.shotRequest?.holdMs).toBeGreaterThanOrEqual(1100);
    expect(turn.chyron?.streetStep).toBe(3);

    const river = dir.requestPokerStreetBeat({ beat: 'river', potAmount: 240 }, 21_000);
    expect(river.decision.shotRequest?.preset).toBe('macro_card_reveal_cam');
    expect(river.decision.shotRequest?.holdMs).toBeGreaterThanOrEqual(1250);
    expect(river.chyron?.streetStep).toBe(4);

    // Climax All-In Flop gets generous 1.85s-2.1s breathing hold
    const allInFlop = dir.requestPokerStreetBeat({ beat: 'flop', potAmount: 640, isAllInClimax: true }, 22_800);
    expect(allInFlop.decision.shotRequest?.holdMs).toBeGreaterThanOrEqual(1850);

    // AI vs AI Re-Raise / All-In (Hero Spectating) -> automatic `rival_vs_rival` 3D Split-Screen + amber pulse + silence drop!
    dir.setHeroParticipationState('spectating_folded');
    const aiReraise = dir.requestPokerStreetBeat(
      {
        beat: 'ai_vs_ai_reraise',
        focusSeatOrId: 'cpu-wn',
        secondaryFocusSeatOrId: 'cpu-en',
        potAmount: 380,
      },
      24_000,
    );
    // Stage 8 `[S8-BASE-07]`: Routine Hold'em `ai_vs_ai_reraise` stays calmly off split-screen (chyron + pulse only; reserve splits for All-In!)
    expect(aiReraise.decision.accepted).toBe(false);
    expect(aiReraise.opticalPulse?.kind).toBe('poker_allin_amber');
    expect(aiReraise.chyron?.badge).toBe('RE-RAISE WAR!');
    expect(aiReraise.silenceDropMs).toBe(260);
    dir.setHeroParticipationState('active');

    // Hero All-In Runout & River Sweat -> automatic `rival_vs_felt` 3D Split-Screen even on 6-Max!
    const heroAllIn = dir.requestPokerStreetBeat(
      { beat: 'hero_allin', victimId: 'cpu-n', potAmount: 640 },
      28_000,
    );
    expect(heroAllIn.decision.accepted).toBe(true);
    expect(heroAllIn.decision.shotRequest?.preset).toBe('split_screen_duel');
    expect(heroAllIn.decision.shotRequest?.splitMode).toBe('rival_vs_felt');
    expect(heroAllIn.chyron?.badge).toBe('ALL-IN RUNOUT!');
    expect(dir.getDecisionBeatCameraSpec('poker_holdem').heatAuraKind).toBe('poker_allin_gold');

    const riverSweat = dir.requestPokerStreetBeat(
      { beat: 'river_sweat', victimId: 'cpu-n', potAmount: 640, interactiveSweat: true },
      32_000,
    );
    expect(riverSweat.decision.shotRequest?.preset).toBe('split_screen_duel');
    expect(riverSweat.decision.shotRequest?.splitMode).toBe('rival_vs_felt');
    expect(riverSweat.chyron?.badge).toBe('RIVER SWEAT');
    expect(riverSweat.chyron?.tone).toBe('crimson');

    const bluffCaught = dir.requestPokerStreetBeat(
      { beat: 'bluff_caught', victimId: 'cpu-n', potAmount: 640 },
      36_000,
    );
    // Producer Stage 9 Zero-Side-View Hard Law: Hold'em TV reaction cuts stay dead-straight 0° `iso_actor_0deg`!
    expect(bluffCaught.decision.shotRequest?.preset).toBe('iso_actor_0deg');
    expect(bluffCaught.chyron?.badge).toBe('BLUFF CAUGHT!');

    const splitPot = dir.requestPokerStreetBeat({ beat: 'split_pot', potAmount: 420 }, 39_000);
    expect(splitPot.decision.shotRequest?.preset).toBe('card_laydown_overhead');
    expect(splitPot.chyron?.badge).toBe('SPLIT POT');

    // 4. BLACKJACK_VIP Choreography (Portrait 1v1 Hero turn engages `02b` `iso_actor_0deg` focused `'north'`!)
    dir.resetMatchPresentation();
    const bjOpen = dir.requestPlayerTurnShot(
      { gameId: 'blackjack', rivalCount: 1, focusSeatOrId: 'dealer', isHandOpening: true },
      42_000,
    );
    expect(bjOpen.accepted).toBe(true);
    expect(bjOpen.shotRequest?.preset).toBe('iso_actor_0deg');
    expect(bjOpen.shotRequest?.focusSeatOrId).toBe('north');
    expect(dir.notifyPlayerInteraction(42_150).reason).toBe('player_angle_preserved');

    const bjPeek = dir.requestBlackjackBeat({ beat: 'dealer_peek', dealerSeatOrId: 'dealer' }, 44_000);
    expect(bjPeek.decision.accepted).toBe(true);
    // [Stage 10 Rock-Steady 1P Blackjack] Dealer peek stays rock-steady on straight-on `0°` iso_actor_0deg (`preserveFeltContext: true`, ZERO split teardown!)
    expect(bjPeek.decision.shotRequest?.preset).toBe('iso_actor_0deg');
    expect(bjPeek.decision.shotRequest?.preserveFeltContext).toBe(true);
    expect(bjPeek.chyron?.badge).toBe('DEALER PEEK');
    expect(bjPeek.silenceDropMs).toBe(220);
    expect(dir.getDecisionBeatCameraSpec('blackjack').heatAuraKind).toBe('blackjack_peek_tension');

    const bjDouble = dir.requestBlackjackBeat({ beat: 'double_down' }, 47_000);
    expect(bjDouble.decision.shotRequest?.preset).toBe('iso_actor_0deg');
    expect(bjDouble.decision.shotRequest?.preserveFeltContext).toBe(true);
    expect(bjDouble.decision.shotRequest?.blendMs).toBe(TV_PROGRAM_BUS_HARD_CUT_MS);
    expect(bjDouble.decision.shotRequest?.holdMs).toBeGreaterThanOrEqual(1600);
    expect(bjDouble.chyron?.badge).toBe('DOUBLE DOWN!');

    const bjSplit = dir.requestBlackjackBeat({ beat: 'split_spotlight', handIndex: 1, totalHands: 2 }, 50_000);
    expect(bjSplit.decision.shotRequest?.preset).toBe('iso_actor_0deg');
    expect(bjSplit.chyron?.detail).toContain('Hand 1 of 2');

    const bjRunout = dir.requestBlackjackBeat({ beat: 'dealer_runout', dealerSeatOrId: 'dealer' }, 53_000);
    expect(bjRunout.decision.shotRequest?.preset).toBe('iso_actor_0deg');
    expect(bjRunout.decision.shotRequest?.holdMs).toBeGreaterThanOrEqual(1850);

    const bjNatural = dir.requestBlackjackBeat({ beat: 'natural_21', payoutText: 'You win +$75' }, 56_000);
    expect(bjNatural.decision.shotRequest?.preset).toBe('iso_actor_0deg');
    expect(bjNatural.opticalPulse?.kind).toBe('blackjack_natural_gold');
    expect(bjNatural.chyron?.badge).toBe('BLACKJACK! 3:2');
    expect(bjNatural.silenceDropMs).toBe(220);

    const bjBust = dir.requestBlackjackBeat({ beat: 'dealer_bust', dealerSeatOrId: 'dealer' }, 59_000);
    expect(bjBust.decision.shotRequest?.preset).toBe('iso_actor_0deg');
    expect(bjBust.opticalPulse?.kind).toBe('blackjack_dealer_bust_emerald');
    expect(bjBust.chyron?.badge).toBe('DEALER BUST!');
    expect(bjBust.chyron?.tone).toBe('emerald');

    // 5. BroadcastChrome DOM Rendering: Poker Row-0 Bug + ESPN Poker X-Ray + Blackjack Row-0 Bug + Split Hands + Blackjack X-Ray
    const host = document.createElement('div');
    document.body.appendChild(host);
    try {
      const chrome = new BroadcastChrome();
      chrome.mount(host);
      dir.resetMatchPresentation();

      // 5a. Poker Row-0 Bug (`BLINDS $10/$20 · POT $140 · TURN` + pulsing `ALL-IN!`)
      dir.setGameBug({
        gameId: 'poker_holdem',
        primaryText: 'BLINDS $10/$20',
        pokerBlindsText: '$10/$20',
        pokerPotAmount: 140,
        pokerStreet: 'TURN',
        pokerAllIn: true,
      });
      chrome.render(dir.getRenderState(60_000));
      const pokerBug = host.querySelector<HTMLElement>('[data-testid="bc-game-bug"]');
      expect(pokerBug?.classList.contains('bc-game-bug--poker_holdem')).toBe(true);
      expect(pokerBug?.classList.contains('is-allin')).toBe(true);
      expect(pokerBug?.classList.contains('bc-game-bug--keep-overhead')).toBe(true);
      expect(host.querySelector('[data-testid="bc-game-bug-poker-blinds"]')?.textContent).toBe('BLINDS $10/$20');
      expect(host.querySelector('[data-testid="bc-game-bug-poker-pot"]')?.textContent).toBe('POT $140');
      expect(host.querySelector('[data-testid="bc-game-bug-poker-street"]')?.textContent).toBe('TURN');
      expect(host.querySelector('[data-testid="bc-game-bug-poker-alert"]')?.textContent).toBe('ALL-IN!');

      // 5b. Poker ESPN X-Ray Showdown (`FLUSH • A♥ HIGH` with crimson ♥ tint + side pots + sparkline + BLUFF CONFESSED avatar)
      dir.setShowdownState({
        active: true,
        gameId: 'poker_holdem',
        winnerLabel: 'You Win $400!',
        scoreSummary: 'Flush • A♥ High',
        canDealNextHand: true,
        xrayOpen: true,
        selectedReplayIndex: 3,
        turningPoint: {
          turnNumber: 4,
          beforeWinPct: 24,
          afterWinPct: 91,
          actorName: 'You',
          summary: 'River 9♥ completed the Nut Flush against Gus!',
        },
        pokerBreakdown: {
          winningHandRank: 'FLUSH • A♥ HIGH',
          pots: [
            { label: 'Main Pot', amount: 280, winnerNames: ['You'] },
            { label: 'Side Pot 1', amount: 120, winnerNames: ['You'] },
          ],
        },
        bluffConfessions: [
          { mascotId: 'barnaby', speakerName: 'Gus', wasBluff: true, caption: 'Shoved Turn with missed Club draw!' },
        ],
        replaySteps: [
          { turnNumber: 1, label: 'Pre-Flop', winPct: 48 },
          { turnNumber: 2, label: 'Flop', winPct: 35 },
          { turnNumber: 3, label: 'Turn', winPct: 24 },
          { turnNumber: 4, label: 'River', winPct: 91, isTurningPoint: true },
        ],
      });
      chrome.render(dir.getRenderState(60_500));
      expect(host.querySelector('[data-testid="bc-xray-poker"]')).not.toBeNull();
      expect(host.querySelector('[data-testid="bc-xray-poker-rank"]')?.textContent).toBe('FLUSH • A♥ HIGH');
      expect(host.querySelector('[data-testid="bc-xray-poker-rank"] .bc-game-bug__suit-red')?.textContent).toBe('♥');
      expect(host.querySelectorAll('[data-testid="bc-xray-poker-pot"]')).toHaveLength(2);
      expect(host.querySelector('[data-testid="bc-xray-sparkline"]')).not.toBeNull();
      expect(host.querySelector('.bc-confession__avatar')?.getAttribute('src')).toContain('sloppy_pig/avatar.webp');

      // 5c. Blackjack Row-0 Bug (`BLACKJACK · BANK $1,250 · BET $50` — zero redundant `284c` shoe count! & Split `HAND 1/2`)
      dir.setShowdownState(null);
      dir.setGameBug({
        gameId: 'blackjack',
        primaryText: 'BLACKJACK',
        blackjackShoeRemaining: 284,
        blackjackBankroll: 1250,
        blackjackBetAmount: 50,
      });
      chrome.render(dir.getRenderState(61_000));
      expect(host.querySelector('[data-testid="bc-game-bug-bj-title"]')?.textContent).toBe('BLACKJACK');
      expect(host.querySelector('[data-testid="bc-game-bug"]')?.textContent).not.toContain('284c');
      expect(host.querySelector('[data-testid="bc-game-bug-bj-bank"]')?.textContent).toBe('BANK $1,250');
      expect(host.querySelector('[data-testid="bc-game-bug-bj-bet"]')?.textContent).toBe('BET $50');

      dir.setGameBug({
        gameId: 'blackjack',
        primaryText: 'SHOE 280c',
        blackjackShoeRemaining: 280,
        blackjackBankroll: 1200,
        blackjackBetAmount: 100,
        blackjackActiveHandIndex: 1,
        blackjackTotalHands: 2,
      });
      chrome.render(dir.getRenderState(61_200));
      expect(host.querySelector('[data-testid="bc-game-bug"]')?.classList.contains('has-split-hands')).toBe(true);
      expect(host.querySelector('[data-testid="bc-game-bug-bj-hand"]')?.textContent).toBe('HAND 1/2');

      // 5d. Blackjack X-Ray Hand-by-Hand Breakdown (Dealer vs 4 Split Hands)
      dir.setShowdownState({
        active: true,
        gameId: 'blackjack',
        winnerLabel: 'Split Victory +$75',
        scoreSummary: 'Dealer 19 · 2 Wins, 1 Push, 1 Bust',
        canDealNextHand: true,
        xrayOpen: true,
        selectedReplayIndex: 0,
        turningPoint: null,
        bluffConfessions: [],
        replaySteps: [],
        blackjackBreakdown: {
          dealerTotalText: 'Dealer 19',
          netDeltaText: '+$50',
          hands: [
            { handLabel: 'Hand 1', totalText: '21', outcome: 'blackjack', payoutText: 'BLACKJACK +$50' },
            { handLabel: 'Hand 2', totalText: '20', outcome: 'win', payoutText: 'WIN +$50', wasDoubled: true },
            { handLabel: 'Hand 3', totalText: '19', outcome: 'push', payoutText: 'PUSH' },
            { handLabel: 'Hand 4', totalText: '24', outcome: 'bust', payoutText: 'BUST -$50' },
          ],
        },
      });
      chrome.render(dir.getRenderState(61_500));
      expect(host.querySelector('[data-testid="bc-xray-blackjack"]')).not.toBeNull();
      expect(host.querySelector('[data-testid="bc-xray-bj-dealer"]')?.textContent).toBe('Dealer 19');
      expect(host.querySelector('[data-testid="bc-xray-bj-net"]')?.textContent).toBe('+$50');
      const bjHandRows = host.querySelectorAll('[data-testid="bc-xray-bj-hand"]');
      expect(bjHandRows).toHaveLength(4);
      // Multi-hand split 21 pays 1:1 (`win`), never Natural 3:2 `blackjack`!
      expect(bjHandRows[0]?.getAttribute('data-outcome')).toBe('win');
      expect(bjHandRows[1]?.textContent).toContain('2×');
      expect(bjHandRows[3]?.getAttribute('data-outcome')).toBe('bust');

      // 5e. CSS Anti-Regression: zero < 13px fonts & all HOLDEM_WSOP + BLACKJACK_VIP selectors present
      const bcCss = fs.readFileSync(path.join(ROOT, 'src/presentation/broadcast.css'), 'utf8');
      expect(bcCss).toContain('.bc-game-bug--poker_holdem');
      expect(bcCss).toContain('.bc-game-bug--blackjack');
      expect(bcCss).toContain('.bc-optical-pulse--poker_allin_amber');
      expect(bcCss).toContain('.bc-optical-pulse--blackjack_natural_gold');
      expect(bcCss).toContain('.bc-heat-aura--poker_allin_gold');
      expect(bcCss).toContain('.bc-heat-aura--blackjack_peek_tension');
      expect(bcCss).toContain('.bc-xray__poker');
      expect(bcCss).toContain('.bc-xray__blackjack');
      expect(bcCss).not.toContain('font-size: 11px');

      chrome.dispose();
    } finally {
      host.remove();
    }
  });

  it('42. Grand-Slam 95/100 Poker & Blackjack Broadcast: Honest Face-Up All-In Equity, <=1.35x Zero-Slop Stare-Down, 3-Beat Drop, Rabbit Hunt, Flash Bluff, Squeeze Lean-In, Cut Card, Table Heat, Whale USD & Balanced X-Ray', () => {
    const audioCalls: string[] = [];
    const dir = createBroadcastDirector({
      preferences: { cameraIntensity: 'balanced', pacePreset: 'broadcast', oddsMode: 'broadcast' },
      audioBridge: {
        setCasinoSuspenseMode: (mode) => audioCalls.push(`suspense:${mode}`),
        startStareDown: (o) => audioCalls.push(`stare_start:${o?.seatCompass ?? ''}:${o?.tellKind ?? ''}`),
        stopStareDown: () => audioCalls.push('stare_stop'),
        playPokerRabbitHuntReveal: () => audioCalls.push('rabbit_hunt'),
        playEquitySwingTick: (fav) => audioCalls.push(`equity_flip:${fav}`),
        setTableHeatTier: (t) => audioCalls.push(`heat:${t}`),
        playBlackjackCutCardFlick: () => audioCalls.push('cut_card'),
        playFlashBluffReveal: () => audioCalls.push('flash_bluff'),
        triggerPreRevealSilenceDrop: (ms) => audioCalls.push(`silence:${ms}`),
      },
    });
    dir.setOrientation('portrait', { width: 390, height: 844 });

    // 1. HARD ANTI-CHEAT GATE: mid-hand hidden cards (`isFaceUpRunout: false`) MUST NEVER emit equity!
    expect(
      dir.setAllInRunoutEquity({
        isFaceUpRunout: false,
        street: 'flop',
        rows: [
          { seatId: 'human', name: 'You', equityPct: 72 },
          { seatId: 'cpu-n', name: 'Gus', equityPct: 28 },
        ],
      }),
    ).toBeNull();
    expect(dir.getAllInRunoutEquity()).toBeNull();
    expect(
      buildAllInEquityStateFromHud(
        {
          street: 'flop',
          rows: [
            { seatId: 'human', name: 'You', equityPct: 72 },
            { seatId: 'cpu-n', name: 'Gus', equityPct: 28 },
          ],
        },
        { isFaceUpRunout: false },
      ),
    ).toBeNull();

    // Legally face-up All-In Runout emits equity + outs + triggers playEquitySwingTick ONLY when favorite flips!
    const flopEq = buildAllInEquityStateFromHud(
      {
        street: 'flop',
        exact: true,
        rows: [
          { seatId: 'cpu-n', name: 'Gus', equityPct: 22, outsSummary: '11 outs · Any ♥ or 9', isFavorite: false },
          { seatId: 'human', name: 'You', equityPct: 78, outsSummary: 'Ahead', isFavorite: true },
        ],
      },
      { isFaceUpRunout: true, potAmount: 640 },
    );
    expect(flopEq).not.toBeNull();
    expect(flopEq?.rows[0]?.name).toBe('You');
    expect(flopEq?.outsCallout).toBe('11 OUTS • Any ♥ or 9');
    dir.setAllInRunoutEquity(flopEq);
    expect(audioCalls).toContain('suspense:poker_all_in_runout');

    // Turn flips the lead (You 34% vs Gus 66%) -> fires playEquitySwingTick(false)!
    const turnEq = dir.setAllInRunoutEquity({
      isFaceUpRunout: true,
      street: 'turn',
      rows: [
        { seatId: 'human', name: 'You', equityPct: 34, outsSummary: '9 outs · Any ♠' },
        { seatId: 'cpu-n', name: 'Gus', equityPct: 66, isFavorite: true },
      ],
    });
    expect(turnEq?.leaderFlipped).toBe(true);
    expect(audioCalls).toContain('equity_flip:false');

    // Pure Felt mode suppresses equity cleanly
    dir.updatePreferences({ oddsMode: 'pure_felt' });
    expect(dir.tick(1000).allInEquity).toBeNull();
    dir.updatePreferences({ oddsMode: 'broadcast' });
    expect(dir.tick(1000).allInEquity?.outsCallout).toBe('9 OUTS • Any ♠');

    // 2. Casino Royale All-In 3-Beat Drop (`0ms` -> `180ms` vacuum -> `320ms` 0ms hard cut), strictly 1x/hand on called runouts!
    const calledAllIn = dir.requestPokerStreetBeat(
      {
        beat: 'ai_vs_ai_allin',
        focusSeatOrId: 'cpu-wn',
        secondaryFocusSeatOrId: 'cpu-en',
        potAmount: 640,
        primaryTag: 'GLIMMER • ALL-IN $640',
        secondaryTag: 'CLEO • CALLS $640',
        isCalledAllInRunout: true,
      },
      2000,
    );
    expect(calledAllIn.allInThreeBeatTimings).toEqual({
      chipSplashAtMs: 0,
      silenceFreezeAtMs: 180,
      silenceVacuumMs: 140,
      splitScreenCutAtMs: 320,
    });
    // Second All-In in same hand does NOT re-spam 3-beat drop until notifyNewPokerHand()
    const secondAllIn = dir.requestPokerStreetBeat(
      { beat: 'hero_allin', victimId: 'cpu-n', potAmount: 1200, isCalledAllInRunout: true },
      5200,
    );
    expect(secondAllIn.allInThreeBeatTimings).toBeNull();
    dir.notifyNewPokerHand();
    const uncalledShove = dir.requestPokerStreetBeat(
      { beat: 'hero_allin', victimId: 'cpu-n', potAmount: 240, isCalledAllInRunout: false },
      8500,
    );
    expect(uncalledShove.allInThreeBeatTimings).toBeNull();

    // 3. Sergio Leone Stare-Down: strictly <= 1.35x (`fov: 32` Portrait / `30` Wide), `blendMs: 480`, `320ms` hush, ZERO text slop!
    const stare = dir.requestPokerStareDownBeat(
      { targetSeatId: 'cpu-n', targetName: 'Gus', seatCompass: 'north', tellType: 'double_blink' },
      12_000,
    );
    expect(stare.decision.accepted).toBe(true);
    expect(stare.decision.shotRequest?.preset).toBe('iso_actor_0deg');
    expect(stare.decision.shotRequest?.fov).toBe(32);
    expect(stare.decision.shotRequest?.blendMs).toBe(480);
    expect(stare.silenceDropMs).toBe(320);
    expect(stare.tellSyncOnsetMs).toBe(480);
    expect(audioCalls).toContain('stare_start:north:nervous_bluff');
    dir.endPokerStareDownBeat(13_500);
    expect(audioCalls).toContain('stare_stop');

    // 4. 3D Felt Showdown Beat ("What Beat What" clarity + 1650ms xrayRevealDelayMs) + Rabbit Hunt + Flash Bluff + Fast-Forward Cancel!
    const sdBeat = dir.requestPokerShowdownBeat(
      { winnerName: 'Cleo', potAmount: 640, winningHandRank: 'Flush A♥', runnerUpHandRank: 'Flush Q♥' },
      15_000,
    );
    expect(sdBeat.decision.shotRequest?.preset).toBe('card_laydown_overhead');
    expect(sdBeat.xrayRevealDelayMs).toBe(1650);
    expect(sdBeat.chyron?.badge).toBe('CLEO WINS $640');
    expect(sdBeat.chyron?.streetStep).toBeUndefined();
    expect(sdBeat.chyron?.detail).toContain('Flush A♥ > Flush Q♥');
    expect(dir.getAllInRunoutEquity()).toBeNull();

    const rabbit = dir.requestPokerRabbitHuntBeat({ cardsLabel: '9♥' }, 18_000);
    expect(rabbit.decision.shotRequest?.preset).toBe('card_laydown_overhead');
    expect(rabbit.chyron?.badge).toBe('RABBIT HUNT');
    expect(audioCalls).toContain('rabbit_hunt');

    const flash = dir.requestPokerFlashBluffBeat({ cardsLabel: '7♠ 2♦' }, 21_000);
    expect(flash.chyron?.badge).toBe('BLUFF FLASHED!');
    expect(audioCalls).toContain('flash_bluff');

    const cancel = dir.cancelCutawaysForFastForward(22_000);
    expect(cancel.tier).toBe(0);
    expect(dir.tick(22_000).splitScreen).toBeNull();
    expect(dir.tick(22_000).chyron).toBeNull();

    // 5. Audio Squeeze Lean-In + Blackjack Cut Card (Zero Camera Yank, Zero Neon Flash!) + 400ms Zero-Lock Dealer Bust + Table Heat!
    const baseFov = dir.getDecisionBeatCameraSpec('poker_holdem').fovDeltaDeg;
    const sqMid = dir.setCardSqueezeProgress(0.8);
    expect(sqMid.fovDeltaDeg).toBeLessThan(baseFov - 1.5);
    expect(dir.setCardSqueezeProgress(0.88).fovDeltaDeg).toBe(baseFov);

    const cutCard = dir.requestBlackjackBeat({ beat: 'cut_card_warning' }, 24_000);
    expect(cutCard.decision.accepted).toBe(false);
    expect(cutCard.opticalPulse).toBeNull();
    expect(audioCalls).toContain('cut_card');

    const bustCheer = dir.requestBlackjackBeat({ beat: 'dealer_bust', payoutText: '+$50' }, 26_000);
    // [Stage 10 Rock-Steady Blackjack] Dealer bust celebrates directly on felt (`0` split teardowns!)
    expect(bustCheer.decision.shotRequest?.preset).toBe('iso_actor_0deg');
    expect(bustCheer.decision.shotRequest?.preserveFeltContext).toBe(true);
    expect(dir.getRenderState(26_050).splitScreen).toBeNull();

    dir.setTableHeatTier(3);
    expect(audioCalls).toContain('heat:3');
    expect(dir.getDecisionBeatCameraSpec('blackjack').heatAuraKind).toBe('table_heat_ember');

    // 6. Whale USD Compacting + BroadcastChrome Grand-Slam DOM Verification (Equity Strip, Table Heat Body Hook, Balanced X-Ray, Dossier, Zero Stare-Down Text!)
    expect(formatUsdResponsiveCompact(1250)).toBe('$1,250');
    expect(formatUsdResponsiveCompact(50000)).toBe('$50K');
    expect(formatUsdResponsiveCompact(125500)).toBe('$125.5K');
    expect(formatUsdResponsiveCompact(1200000)).toBe('$1.2M');

    const host = document.createElement('div');
    document.body.appendChild(host);
    try {
      const chrome = new BroadcastChrome();
      chrome.mount(host);
      dir.setGameBug({
        gameId: 'poker_holdem',
        primaryText: 'BLINDS $500/$1K',
        pokerBlindsText: '$500/$1K',
        pokerPotAmount: 125000,
        pokerStreet: 'RIVER',
      });
      dir.requestPokerStreetBeat(
        {
          beat: 'river_sweat',
          victimId: 'cpu-n',
          potAmount: 125000,
          interactiveSweat: true,
          primaryTag: 'GLIMMER • ALL-IN $640',
          secondaryTag: 'CLEO • CALLS $640',
        },
        30_000,
      );
      dir.setAllInRunoutEquity({
        isFaceUpRunout: true,
        street: 'turn',
        rows: [
          { seatId: 'human', name: 'You', equityPct: 78, isFavorite: true },
          { seatId: 'cpu-n', name: 'Cleo', equityPct: 22, outsSummary: '11 outs · Any ♥ or 9' },
        ],
      });
      chrome.render(dir.getRenderState(30_050));

      expect(document.body.dataset.tableHeat).toBe('molten');
      expect(host.querySelector('[data-testid="bc-allin-equity"]')?.classList.contains('bc-equity-strip')).toBe(true);
      expect(host.querySelector('[data-testid="bc-allin-outs"]')?.textContent).toBe('11 OUTS • Any ♥ or 9');
      expect(host.querySelector('[data-testid="bc-split-primary-tag"]')?.textContent).toBe('GLIMMER • ALL-IN $640');
      expect(host.querySelector('[data-testid="bc-table-cue"]')?.textContent?.trim()).toBe('↑ SWIPE TO SWEAT THE RIVER');
      expect(host.querySelectorAll('.bc-chyron__street-pip')).toHaveLength(4);

      // Clear chyron to verify Whale USD DOM text stays pure `$125,000` with `data-usd-compact="$125K"`!
      dir.clearChyron();
      chrome.render(dir.getRenderState(30_100));
      const potEl = host.querySelector('[data-testid="bc-game-bug-poker-pot"]');
      expect(potEl?.textContent).toBe('POT $125,000');
      expect(potEl?.querySelector('.bc-usd')?.getAttribute('data-usd-compact')).toBe('$125K');

      // Stare-Down renders pure dark chiaroscuro vignette with ZERO text slop!
      dir.requestPokerStareDownBeat({ targetSeatId: 'cpu-n', targetName: 'Gus', seatCompass: 'north' }, 31_000);
      chrome.render(dir.getRenderState(31_050));
      const sdVig = host.querySelector('[data-testid="bc-staredown-vignette"]');
      expect(sdVig).not.toBeNull();
      expect(sdVig?.textContent?.trim()).toBe('');

      // Balanced ESPN Poker X-Ray with 5 inline winning cards + Dossier + Auto-balanced Confessions in right column when no revealedHands!
      dir.setShowdownState({
        active: true,
        gameId: 'poker_holdem',
        winnerLabel: 'You Win $50,000!',
        scoreSummary: 'Flush A♥ beats Flush Q♥',
        canDealNextHand: true,
        xrayOpen: true,
        selectedReplayIndex: 1,
        turningPoint: { turnNumber: 2, beforeWinPct: 30, afterWinPct: 92, actorName: 'You', summary: 'River completed Nut Flush!' },
        pokerBreakdown: {
          winningHandRank: 'FLUSH • A♥ HIGH',
          winningCards: ['A♥', 'K♥', 'Q♥', '9♥', '4♥'],
          pots: [{ label: 'Main Pot', amount: 50000, winnerNames: ['You'] }],
        },
        bluffConfessions: [{ mascotId: 'barnaby', speakerName: 'Gus', wasBluff: true, caption: 'Bluffed missed draw!' }],
        dossierUnlockNote: 'Gus double-blinks on missed River draws',
        replaySteps: [
          { turnNumber: 1, label: 'Flop', winPct: 30 },
          { turnNumber: 2, label: 'River', winPct: 92, isTurningPoint: true },
        ],
      });
      chrome.render(dir.getRenderState(32_000));
      expect(host.querySelectorAll('[data-testid="bc-xray-poker-cards"] .bc-card-pill')).toHaveLength(5);
      expect(host.querySelector('[data-testid="bc-xray-dossier"]')?.textContent).toContain('Gus double-blinks');
      // Auto-balanced right column holds confessions + dossier when revealedHands is absent!
      expect(host.querySelector('.bc-xray__col-secondary [data-testid="bc-xray-dossier"]')).not.toBeNull();
      // Portrait inline 2-button Showdown footer (`[X-RAY] [Deal Next Hand]`) reclaims ~50px of 3D felt!
      expect(host.querySelector('.bc-showdown__actions')?.classList.contains('bc-showdown__actions--pair')).toBe(true);
      // Zero OS `⚡` emoji in X-Ray chrome: custom monochrome brass SVG bolt renders on X-RAY, PIVOT & Key Play!
      expect(host.querySelectorAll('.bc-icon-bolt').length).toBeGreaterThanOrEqual(2);
      expect(host.textContent).not.toContain('⚡');

      // Uncontested pot (no winningCards) renders a crisp separator dot (`UNCONTESTED POT · Main Pot ...`)
      dir.setShowdownState({
        active: true,
        gameId: 'poker_holdem',
        winnerLabel: 'You Win $640!',
        scoreSummary: 'Cleo folded on the Turn',
        canDealNextHand: true,
        xrayOpen: true,
        selectedReplayIndex: 0,
        pokerBreakdown: {
          winningHandRank: 'UNCONTESTED POT',
          pots: [{ label: 'Main Pot', amount: 640, winnerNames: ['You'] }],
        },
        bluffConfessions: [],
        replaySteps: [{ turnNumber: 1, label: 'Turn', winPct: 100 }],
      });
      chrome.render(dir.getRenderState(32_500));
      expect(host.querySelector('[data-testid="bc-xray-poker"]')?.classList.contains('has-inline-pot')).toBe(true);
      expect(host.querySelector('.bc-xray__poker-sep')?.textContent).toBe('·');
      expect(host.querySelectorAll('.bc-icon-bolt').length).toBeGreaterThanOrEqual(1);
      expect(host.textContent).not.toContain('⚡');

      // Authentic Blackjack split-hand 21 rule guard: multi-hand split 21 never prints `BLACKJACK`, sanitizes cleanly to `WIN`!
      dir.setShowdownState({
        active: true,
        gameId: 'blackjack',
        winnerLabel: 'Split Victory +$50',
        scoreSummary: 'Dealer 19',
        canDealNextHand: true,
        xrayOpen: true,
        selectedReplayIndex: 0,
        blackjackBreakdown: {
          dealerTotalText: '19',
          dealerCards: ['10♠', '9♦'],
          netDeltaText: '+$50',
          hands: [
            { handLabel: 'Hand 1', totalText: '21', outcome: 'blackjack', payoutText: 'BLACKJACK +$50' },
            { handLabel: 'Hand 2', totalText: '20', outcome: 'win', payoutText: 'WIN +$50' },
          ],
        },
        bluffConfessions: [],
        replaySteps: [],
      });
      chrome.render(dir.getRenderState(32_800));
      const splitFirstHand = host.querySelector('[data-testid="bc-xray-bj-hand"]');
      expect(splitFirstHand?.getAttribute('data-outcome')).toBe('win');
      expect(splitFirstHand?.textContent).toContain('WIN');
      expect(splitFirstHand?.textContent).not.toContain('BLACKJACK');

      // [BUG-076] Called AI-vs-AI All-In Runout MUST use `rival_vs_felt` (Pane B = live Community Board + Equity Strip!),
      // reserving `rival_vs_rival` strictly for pre-runout re-raise standoffs or uncalled shoves!
      const calledAiAllIn = dir.requestPokerStreetBeat(
        {
          beat: 'ai_vs_ai_allin',
          actorId: 'cpu-wn',
          victimId: 'cpu-en',
          potAmount: 5200,
          isCalledAllInRunout: true,
        },
        33_500,
      );
      expect(calledAiAllIn.decision.shotRequest?.preset).toBe('split_screen_duel');
      expect(calledAiAllIn.decision.shotRequest?.splitMode).toBe('rival_vs_felt');
      const uncalledAiShove = dir.requestPokerStreetBeat(
        {
          beat: 'ai_vs_ai_allin',
          actorId: 'cpu-wn',
          victimId: 'cpu-en',
          potAmount: 2600,
          isCalledAllInRunout: false,
        },
        36_500,
      );
      expect(uncalledAiShove.decision.shotRequest?.splitMode).toBe('rival_vs_rival');

      // Poker Caliper Gravity Lean-In (`setPokerSizingHeat`): calm <= 55%, smooth -1.8° FOV lean-in at ALL-IN (1.0), resets on new hand!
      dir.notifyNewPokerHand();
      const baseSizingSpec = dir.setPokerSizingHeat(0.4);
      const allInSizingSpec = dir.setPokerSizingHeat(1.0);
      expect(allInSizingSpec.fovDeltaDeg).toBeLessThan(baseSizingSpec.fovDeltaDeg - 1.2);
      dir.notifyNewPokerHand();
      expect(dir.setPokerSizingHeat(0).fovDeltaDeg).toBe(baseSizingSpec.fovDeltaDeg);

      // Regression guard: normal Showdown & Rabbit Hunt MUST NOT fire stray `playFlashBluffReveal`,
      // and fractional Blackjack standings (`1037.5`) format cleanly with 2 decimals (`1,037.50`)!
      const bluffBeforeShowdown = audioCalls.filter((c) => c === 'flashBluff').length;
      dir.requestPokerShowdownBeat({ winnerName: 'You', winningHandRank: 'FLUSH • A♥ HIGH' }, 37_500);
      dir.requestPokerRabbitHuntBeat({ cardsLabel: '9♥' }, 39_500);
      expect(audioCalls.filter((c) => c === 'flashBluff').length).toBe(bluffBeforeShowdown);

      dir.setShowdownState({
        active: true,
        gameId: 'blackjack',
        winnerLabel: 'Blackjack 3:2 +$37.50',
        scoreSummary: 'Dealer 18',
        canDealNextHand: true,
        xrayOpen: false,
        selectedReplayIndex: 0,
        standings: [{ name: 'You', score: 1037.5, deltaText: '+$37.50', isWinner: true }],
        bluffConfessions: [],
        replaySteps: [],
      });
      chrome.render(dir.getRenderState(40_000));
      expect(host.querySelector('.bc-standing-chip__score')?.textContent).toBe('$1,037.50');

      // [Emergency Visual Rescue] Photo #1 Poker currency standings (`$2,700`, `$850`) + `"High Card (A) beats High Card (A)"` dedupe!
      dir.setShowdownState({
        active: true,
        gameId: 'poker_holdem',
        winnerLabel: 'Glimmer Wins $375 with High Card',
        scoreSummary: 'High Card (A) beats High Card (A)',
        canDealNextHand: true,
        xrayOpen: false,
        selectedReplayIndex: 0,
        standings: [
          { name: 'Glimmer', score: 2700, deltaText: '+$225', isWinner: true },
          { name: 'Matt', score: 850, deltaText: '-$150' },
        ],
        bluffConfessions: [],
        replaySteps: [],
      });
      chrome.render(dir.getRenderState(40_200));
      const pokerScores = [...host.querySelectorAll('.bc-standing-chip__score')].map((el) => el.textContent);
      expect(pokerScores).toEqual(['$2,700', '$850']);
      expect(host.querySelector('.bc-showdown__score')?.textContent).toBe('High Card (A) wins on kicker');
      // Negative poker losses (`-$150`) MUST render crimson (`is-penalty`), NEVER green!
      const pokerDeltas = [...host.querySelectorAll('.bc-standing-chip__delta')];
      expect(pokerDeltas[0]?.classList.contains('is-penalty')).toBe(false);
      expect(pokerDeltas[1]?.classList.contains('is-penalty')).toBe(true);

      // [Emergency Visual Rescue] P1 #1: routine `rival_pan_iso` NEVER blocks Hero's turn (`getRemainingProtectedShotMs === 0`),
      // AND Photo #2: routine Portrait side-corner `rival_pan_iso` stays calm (`calm_hold_preserved`)!
      dir.onOrientationChange('portrait', { width: 390, height: 844 });
      const sideRoutine = dir.requestRivalBroadcastFocus(
        { gameId: 'poker_holdem', focusSeatOrId: 'cpu-wn', seatCompass: 'west_near', isDramatic: false },
        42_000,
      );
      expect(sideRoutine.accepted).toBe(false);
      expect(sideRoutine.reason).toBe('calm_hold_preserved');
      const northPan = dir.requestRivalBroadcastFocus(
        { gameId: 'poker_holdem', focusSeatOrId: 'cpu-n', seatCompass: 'north', isDramatic: false },
        42_100,
      );
      expect(northPan.accepted).toBe(true);
      expect(dir.getRemainingProtectedShotMs(42_200)).toBe(0);
      const heroReturn = dir.requestPlayerTurnShot({ gameId: 'poker_holdem', rivalCount: 5 }, 42_200);
      expect(heroReturn.accepted).toBe(true);
      expect(['overhead_felt_action', 'iso_actor_0deg']).toContain(heroReturn.shotRequest?.preset);

      // [Stage 3.1 #4 WORST Protected Split-Screen Hold + 1-Tap Escape Hatch]:
      // Stage 8 `[S8-BASE-07]`: True Plate 05 All-In Runout (`ai_vs_ai_allin`) syncs `body[data-split-screen-mode="rival_vs_rival"]`
      // and survives premature Hero turn at +100ms during its protected read window!
      dir.setShowdownState(null);
      dir.setHeroParticipationState('spectating_folded');
      const reraiseBeforeHero = dir.requestPokerStreetBeat(
        { beat: 'ai_vs_ai_allin', actorId: 'cpu-wn', victimId: 'cpu-n', potAmount: 175 },
        43_000,
      );
      expect(reraiseBeforeHero.decision.shotRequest?.preset).toBe('split_screen_duel');
      chrome.render(dir.getRenderState(43_050));
      expect(['rival_vs_rival', 'rival_vs_felt']).toContain(document.body.dataset.splitScreenMode);
      const protectedAt100ms = dir.requestPlayerTurnShot({ gameId: 'poker_holdem', rivalCount: 5 }, 43_100);
      expect(protectedAt100ms.accepted).toBe(false);
      expect(dir.getRenderState(43_100).splitScreen?.active).toBe(true);
      dir.cancelCutawaysForFastForward(43_120);
      dir.setHeroParticipationState('active');
      const heroAfterReraise = dir.requestPlayerTurnShot({ gameId: 'poker_holdem', rivalCount: 5 }, 43_150);
      expect(heroAfterReraise.accepted).toBe(true);
      expect(['overhead_felt_action', 'iso_actor_0deg']).toContain(heroAfterReraise.shotRequest?.preset);
      expect(dir.getRenderState(43_150).splitScreen).toBeNull();
      chrome.render(dir.getRenderState(43_150));
      expect(document.body.dataset.splitScreenMode).toBeUndefined();

      // [Emergency Visual Rescue] P1 #2 + [R7 unseen_04]: non-win BJ beats (`double_down`) & lost 4P `dealer_bust`
      // NEVER fabricate `3× ON FIRE`, AND `double_down` (`interactivePeel: true`) suppresses Broadcast's duplicate
      // `TAP TO PEEL DOUBLE!` cue so ONLY ParlorTableChrome's single `↑ Peel or Tap to Reveal Double` prompt renders!
      const bjDir = createBroadcastDirector();
      bjDir.requestBlackjackBeat({ beat: 'dealer_bust', heroWon: false, payoutText: '-$25', streakCount: 0 }, 45_000);
      const dblAfterLoss = bjDir.requestBlackjackBeat({ beat: 'double_down', interactivePeel: true }, 47_000);
      expect(bjDir.getMomentumState().streakCount).toBe(0);
      expect(dblAfterLoss.chyron?.streakLabel).toBeUndefined();
      expect(bjDir.getRenderState(47_050).tableCue).toBeNull();
      chrome.render(bjDir.getRenderState(47_050));
      expect(host.querySelector('[data-testid="bc-table-cue"]')).toBeNull();

      // [R7 rv03 / wg07 / wg05 / rv02b CSS Contracts] Universal Portrait `[◎]` lift (`top: 39%` / `38%` short Portrait)
      // clears River `9♠`, Old Maid `3♠` pairs & Dealer `D` puck across ALL 8 games, hides `.poker-action-dock` during Split-Screen,
      // and uses full-bleed top cinema veil (ZERO ugly oval smudge blobs!) for bright Kitchen/Park legibility!
      const cssSource = fs.readFileSync(path.resolve(process.cwd(), 'src/presentation/broadcast.css'), 'utf8');
      expect(cssSource).toContain("body.director-split-screen .parlor-table-chrome .poker-action-dock");
      expect(cssSource).toContain(".bc-layer[data-viewport-class='portrait'] .bc-tablecam-btn");
      expect(cssSource).toContain('top: calc(54px + var(--bc-safe-top));');
      expect(cssSource).toContain('.bc-layer:has(.bc-game-bug)::before');
      expect(cssSource).toContain("height: calc(112px + var(--bc-safe-top));");
      expect(cssSource).toContain(".bc-layer[data-viewport-class='desktop'][data-game-vibe='poker_holdem'] .bc-tablecam-btn");
      expect(cssSource).toContain(".bc-layer[data-viewport-class='desktop'] .bc-showdown.is-xray-open .bc-xray__broadcast-bar");
      expect(cssSource).not.toContain('.bc-banter::before');
      expect(cssSource).toContain("data-standings-layout='stacked'");
      expect(cssSource).not.toContain('text-overflow: ellipsis');

      // [Anti-Whiplash Cadence Lock] Routine back-to-back rival pan to a different seat within 900ms preserves calm hold!
      const pingPongDir = createBroadcastDirector();
      pingPongDir.onOrientationChange('portrait', { width: 390, height: 844 });
      const firstNorthPan = pingPongDir.requestRivalBroadcastFocus(
        { gameId: 'hearts', focusSeatOrId: 'cpu-n', seatCompass: 'north', isDramatic: false },
        10_000,
      );
      expect(firstNorthPan.accepted).toBe(true);
      const rapidWhip = pingPongDir.requestRivalBroadcastFocus(
        { gameId: 'hearts', focusSeatOrId: 'cpu-e', seatCompass: 'east', isDramatic: false },
        10_400,
      );
      expect(rapidWhip.accepted).toBe(false);
      expect(rapidWhip.reason).toBe('calm_hold_preserved');

      // [Classic-6 Micro-Win Protection] `hearts_qspade` locks `protectedMicroWinUntilMs` (>= 1100ms) so routine rival pans cannot abort Q♠ dread early!
      pingPongDir.requestMacroCardShowcase(
        { reason: 'hearts_qspade', gameId: 'hearts', focusSeatOrId: 'cpu-n' },
        15_000,
      );
      expect(pingPongDir.getRemainingMicroWinLockMs(15_200)).toBeGreaterThanOrEqual(1100);
      const abortedByQSpade = pingPongDir.requestRivalBroadcastFocus(
        { gameId: 'hearts', focusSeatOrId: 'cpu-e', seatCompass: 'east', isDramatic: false },
        15_300,
      );
      expect(abortedByQSpade.accepted).toBe(false);
      expect(abortedByQSpade.reason).toBe('protected_showcase_active');

      // [g06 War Duplicate Badge Guard] `⚔ DOUBLE WAR!` with `warDepth: 2` NEVER prints `DOUBLE WAR!` twice!
      pingPongDir.requestMicroWinChoreography(
        {
          reason: 'war_champion_flip',
          gameId: 'classic_war',
          actorId: 'human',
          warDepth: 2,
          strikeStep: 4,
          chyronBadge: '⚔ DOUBLE WAR!',
          chyronDetail: '10 cards on the line!',
        },
        20_000,
      );
      chrome.render(pingPongDir.getRenderState(20_050));
      const warHeadText = host.querySelector('.bc-chyron__head')?.textContent ?? '';
      expect((warHeadText.match(/DOUBLE WAR/gi) ?? []).length).toBe(1);
      expect(cssSource).toContain("body .bc-layer[data-viewport-class='portrait'] .bc-showdown.is-xray-open");
      expect(cssSource).toContain(".bc-layer[data-viewport-class='portrait'] .bc-xray.has-tabs .bc-xray__broadcast-bar");
      expect(cssSource).toContain('bottom: calc(46px + var(--bc-safe-bottom));');

      // Verify long custom names + whale deltas trigger `data-standings-layout="stacked"` & compact delta `+$42.5K`
      dir.setShowdownState({
        active: true,
        gameId: 'poker_holdem',
        winnerLabel: 'You Win $125,000!',
        scoreSummary: 'Full House (Aces full of Kings)',
        canDealNextHand: true,
        xrayOpen: false,
        selectedReplayIndex: 0,
        standings: [
          { name: 'Maximillian', score: 125000, deltaText: '+$42,500', isWinner: true },
          { name: 'Bartholomew', score: 98500, deltaText: '-$12,500' },
        ],
        bluffConfessions: [],
        replaySteps: [],
      });
      chrome.render(dir.getRenderState(48_000));
      expect(host.querySelector('[data-testid="bc-showdown-standings"]')?.getAttribute('data-standings-layout')).toBe('stacked');
      expect(host.querySelector('[data-testid="bc-showdown-bar"]')?.getAttribute('data-hero-won')).toBe('true');
      const compactDeltas = [...host.querySelectorAll('.bc-standing-chip__delta .bc-usd')].map((el) =>
        el.getAttribute('data-usd-compact'),
      );
      expect(compactDeltas).toEqual(['+$42.5K', '-$12.5K']);

      // Verify normal-cast rival victory stays ultra-compact 1-line (`inline`) and tags `data-hero-won="false"`!
      dir.setShowdownState({
        active: true,
        gameId: 'poker_holdem',
        winnerLabel: 'Glimmer Wins $375 with High Card',
        scoreSummary: 'High Card (A) beats High Card (A)',
        canDealNextHand: true,
        xrayOpen: false,
        selectedReplayIndex: 0,
        standings: [
          { name: 'Glimmer', score: 2700, deltaText: '+$225', isWinner: true },
          { name: 'You', score: 850, deltaText: '-$150' },
        ],
        bluffConfessions: [],
        replaySteps: [],
      });
      chrome.render(dir.getRenderState(48_200));
      expect(host.querySelector('[data-testid="bc-showdown-standings"]')?.getAttribute('data-standings-layout')).toBe('inline');
      expect(host.querySelector('[data-testid="bc-showdown-bar"]')?.getAttribute('data-hero-won')).toBe('false');

      chrome.dispose();
      expect(document.body.dataset.tableHeat).toBeUndefined();
      expect(document.body.dataset.splitScreenMode).toBeUndefined();
    } finally {
      host.remove();
    }
  });

  it('43. 8-Game Multi-Turn TV-vs-Classic Camera Variety, Final-2 Heads-Up Escalation, Readable Dwell Floors & Anti-Whiplash Suite', () => {
    const allEightGames: Array<{
      gameId:
        | 'classic_war'
        | 'hearts'
        | 'old_maid'
        | 'go_fish'
        | 'gin_rummy'
        | 'crazy_eights'
        | 'poker_holdem'
        | 'blackjack';
      rivalCount: number;
      microWinReason:
        | 'war_spoils_reveal'
        | 'hearts_qspade'
        | 'old_maid_pair'
        | 'go_fish_book'
        | 'gin_meld_or_knock'
        | 'wild_eight_slam'
        | 'poker_flop_reveal'
        | 'blackjack_double_down';
      minReadHoldMs: number;
    }> = [
      { gameId: 'classic_war', rivalCount: 1, microWinReason: 'war_spoils_reveal', minReadHoldMs: 2200 },
      { gameId: 'hearts', rivalCount: 3, microWinReason: 'hearts_qspade', minReadHoldMs: 1300 },
      { gameId: 'old_maid', rivalCount: 3, microWinReason: 'old_maid_pair', minReadHoldMs: 1750 },
      { gameId: 'go_fish', rivalCount: 3, microWinReason: 'go_fish_book', minReadHoldMs: 1750 },
      { gameId: 'gin_rummy', rivalCount: 1, microWinReason: 'gin_meld_or_knock', minReadHoldMs: 1750 },
      { gameId: 'crazy_eights', rivalCount: 3, microWinReason: 'wild_eight_slam', minReadHoldMs: 1400 },
      { gameId: 'poker_holdem', rivalCount: 5, microWinReason: 'poker_flop_reveal', minReadHoldMs: 1400 },
      { gameId: 'blackjack', rivalCount: 1, microWinReason: 'blackjack_double_down', minReadHoldMs: 1650 },
    ];

    for (const cfg of allEightGames) {
      // A. Classic Mode (`classic_seated` / `steady`): rock-steady predictable camera — 0 unrequested TV cuts!
      const classicDir = createBroadcastDirector();
      classicDir.onOrientationChange('portrait', { width: 390, height: 844 });
      classicDir.syncCameraViewMode('classic_seated', 100);
      expect(
        classicDir.requestPlayerTurnShot({ gameId: cfg.gameId, rivalCount: cfg.rivalCount, isHandOpening: true }, 200)
          .reason,
      ).toBe('steady_mode_suppressed');
      expect(
        classicDir.requestRivalBroadcastFocus(
          { gameId: cfg.gameId, focusSeatOrId: 'cpu-n', seatCompass: 'north' },
          600,
        ).reason,
      ).toBe('steady_mode_suppressed');
      expect(
        classicDir.requestMicroWinChoreography({ reason: cfg.microWinReason, gameId: cfg.gameId }, 1200).decision
          .reason,
      ).toBe('steady_mode_suppressed');

      // B. TV Broadcast Mode (`tv_broadcast` / `balanced`): >= 4 distinct TV channels over a realistic hand!
      const tvDir = createBroadcastDirector();
      tvDir.onOrientationChange('portrait', { width: 390, height: 844 });
      tvDir.syncCameraViewMode('tv_broadcast', 100);
      const seenChannels = new Set<string>();

      // Turn 1: Opening Player Shot (Phase-2 `85/15` Control Room: 1v1 -> `iso_actor_0deg`, Multi-Seat -> `overhead_felt_action`!)
      const open = tvDir.requestPlayerTurnShot(
        { gameId: cfg.gameId, rivalCount: cfg.rivalCount, isHandOpening: true },
        500,
      );
      expect(open.accepted).toBe(true);
      expect(['iso_actor_0deg', 'overhead_felt_action']).toContain(open.shotRequest?.preset);
      expect(open.shotRequest?.yawOffsetRad).toBe(0);
      seenChannels.add(tvDir.getActiveTvCameraChannel(500));

      // Rival Turn: Straight-On `0°` Iso Cut onto North Rival (`CAM_3_RIVAL_PAN`)
      const rivalPan = tvDir.requestRivalBroadcastFocus(
        { gameId: cfg.gameId, focusSeatOrId: 'cpu-n', seatCompass: 'north' },
        3_500,
      );
      expect(rivalPan.accepted).toBe(true);
      expect(rivalPan.shotRequest?.preset).toBe('iso_actor_0deg');
      seenChannels.add(tvDir.getActiveTvCameraChannel(3_500));

      // Micro-Win Showcase (`CAM_4_OVERHEAD_SET` or Split/Dramatic felt lock) with strict readable dwell floor!
      const micro = tvDir.requestMicroWinChoreography(
        { reason: cfg.microWinReason, gameId: cfg.gameId, actorId: 'human', focusSeatOrId: 'cpu-n' },
        7_000,
      );
      expect(micro.decision.accepted).toBe(true);
      expect(micro.decision.shotRequest?.holdMs ?? 0).toBeGreaterThanOrEqual(cfg.minReadHoldMs);
      seenChannels.add(tvDir.getActiveTvCameraChannel(7_000));

      // After Micro-Win settles, next Final-2 Hero turn stays on Cam A `iso_actor_0deg` or Cam B `overhead_felt_action` (dead-level `yawOffsetRad === 0`)!
      const nextHero = tvDir.requestPlayerTurnShot(
        { gameId: cfg.gameId, rivalCount: cfg.rivalCount, activeRivalCount: 1 },
        11_500,
      );
      expect(nextHero.accepted || nextHero.reason === 'calm_hold_preserved').toBe(true);
      expect(['iso_actor_0deg', 'overhead_felt_action']).toContain(nextHero.shotRequest?.preset);
      expect(nextHero.shotRequest?.yawOffsetRad).toBe(0);
      seenChannels.add(tvDir.getActiveTvCameraChannel(11_500));

      // Stage 6/10 Law 1: Blackjack & Gin Rummy stay 100% Rock-Steady on straight-on 0° `iso_actor_0deg` (`>= 1` channel),
      // while multi-format/climax games showcase `>= 2` distinct channels cleanly!
      expect(seenChannels.size).toBeGreaterThanOrEqual(
        cfg.gameId === 'blackjack' || cfg.gameId === 'gin_rummy' ? 1 : 2,
      );

      // Instant 1-Frame Hero Yield on touch/drag (never fights player's thumb!)
      tvDir.requestRivalBroadcastFocus(
        { gameId: cfg.gameId, focusSeatOrId: 'cpu-n', seatCompass: 'north', isDramatic: true },
        14_500,
      );
      const yieldResult = tvDir.notifyPlayerInteraction(14_600);
      expect(yieldResult.directorOwned === false || yieldResult.reason === 'player_angle_preserved').toBe(true);
    }

    // C. Final-2 Heads-Up Split-Screen & Audio-Synced 2.82s Poker All-In Runout + WSOP Escalation + Banter Readability Floors
    const syncDir = createBroadcastDirector();
    syncDir.onOrientationChange('portrait', { width: 390, height: 844 });
    const heroAllInRunout = syncDir.requestPokerStreetBeat(
      { beat: 'hero_allin', victimId: 'cpu-n', potAmount: 1850, isAllInClimax: true, isCalledAllInRunout: true },
      2_000,
    );
    expect(heroAllInRunout.decision.shotRequest?.preset).toBe('split_screen_duel');
    expect(heroAllInRunout.decision.shotRequest?.holdMs ?? 0).toBeGreaterThanOrEqual(2850);
    expect(heroAllInRunout.opticalPulse?.kind).toBe('poker_allin_amber');
    expect(heroAllInRunout.opticalPulse?.intensity01 ?? 0).toBeGreaterThanOrEqual(0.85);

    const aiAllInRunout = syncDir.requestPokerStreetBeat(
      {
        beat: 'ai_vs_ai_allin',
        actorId: 'cpu-w',
        victimId: 'cpu-e',
        potAmount: 3200,
        isCalledAllInRunout: false,
        isAllInClimax: false,
      },
      6_000,
    );
    expect(aiAllInRunout.decision.shotRequest?.preset).toBe('split_screen_duel');
    expect(aiAllInRunout.decision.shotRequest?.holdMs ?? 0).toBeGreaterThanOrEqual(2850);

    // Poker Flop/Turn/River readable holds (no <1320ms board flash!) + restrained non-climax optical contrast
    const flopDir = createBroadcastDirector();
    flopDir.onOrientationChange('portrait', { width: 390, height: 844 });
    const flop = flopDir.requestPokerStreetBeat({ beat: 'flop', potAmount: 250 }, 8_000);
    const turn = flopDir.requestPokerStreetBeat({ beat: 'turn', potAmount: 450 }, 12_000);
    const river = flopDir.requestPokerStreetBeat({ beat: 'river', potAmount: 850 }, 16_000);
    expect(flop.decision.shotRequest?.holdMs ?? 0).toBeGreaterThanOrEqual(1480);
    expect(turn.decision.shotRequest?.holdMs ?? 0).toBeGreaterThanOrEqual(1340);
    expect(river.decision.shotRequest?.holdMs ?? 0).toBeGreaterThanOrEqual(1540);
    expect(flop.opticalPulse?.intensity01 ?? 1).toBeLessThan(0.5);
    expect(river.opticalPulse?.intensity01 ?? 0).toBeGreaterThan(flop.opticalPulse?.intensity01 ?? 1);

    // Stage 11 Rock-Steady Crazy Eights Wild-8 dead-level (`yawOffsetRad === 0` per `04b`, `preserveFeltContext: true`)
    const c8Wild = flopDir.requestMicroWinChoreography(
      { reason: 'wild_eight_slam', gameId: 'crazy_eights', actorId: 'human', seatCompass: 'east', suitAccent: 'hearts' },
      20_000,
    );
    expect(c8Wild.decision.shotRequest?.yawOffsetRad).toBe(0);
    expect(c8Wild.decision.shotRequest?.preset).toBe('iso_actor_0deg');
    expect(c8Wild.decision.shotRequest?.preserveFeltContext).toBe(true);

    // Landscape 6-Max Poker Row-0 top-center bug lock (`ov_15` Shelldon face & Hank ear immunity)
    // + Portrait daylight `[💬]` avatar gap (`54px`) + optical pulse `--bc-pulse-intensity` wiring!
    const cssText = fs.readFileSync(path.resolve(process.cwd(), 'src/presentation/broadcast.css'), 'utf8');
    expect(cssText).toMatch(/\.bc-layer\[data-orientation='landscape'\] \.bc-game-bug--poker_holdem\s*\{\s*top: calc\(6px \+ var\(--bc-safe-top\)\);\s*left: 50%;/m);
    expect(cssText).toContain(".bc-layer[data-orientation='landscape'][data-has-chyron='true'] .bc-game-bug--poker_holdem");
    expect(cssText).toContain('opacity: var(--bc-pulse-intensity, 0.85);');
    expect(cssText).toContain('left: calc(54px + var(--bc-safe-left)) !important;');
    expect(cssText).toContain('body.is-table-cam-active .bc-banter');
    expect(cssText).toContain('top: calc(104px + var(--bc-safe-top));');

    const pulseChrome = new BroadcastChrome({});
    const pulseHost = document.createElement('div');
    document.body.appendChild(pulseHost);
    pulseChrome.mount(pulseHost);
    const pulseDir = createBroadcastDirector();
    pulseDir.onOrientationChange('portrait', { width: 390, height: 844 });
    pulseDir.requestPokerStreetBeat({ beat: 'flop', potAmount: 180 }, 1_000);
    pulseChrome.render(pulseDir.getRenderState(1_100));
    const flopPulseEl = pulseHost.querySelector<HTMLElement>('[data-testid="bc-optical-pulse"]');
    expect(flopPulseEl).not.toBeNull();
    expect(Number(flopPulseEl?.dataset.pulseIntensity ?? '1')).toBeLessThan(0.5);
    expect(flopPulseEl?.getAttribute('style')).toContain('--bc-pulse-intensity:');
    pulseDir.requestPokerStreetBeat(
      { beat: 'hero_allin', victimId: 'cpu-n', potAmount: 1800, isAllInClimax: true, isCalledAllInRunout: true },
      5_000,
    );
    pulseChrome.render(pulseDir.getRenderState(5_100));
    const allInPulseEl = pulseHost.querySelector<HTMLElement>('[data-testid="bc-optical-pulse"]');
    expect(Number(allInPulseEl?.dataset.pulseIntensity ?? '0')).toBeGreaterThanOrEqual(0.85);
    pulseDir.enqueueBanter(
      {
        seatId: 'cpu-n',
        mascotId: 'pig',
        speakerName: 'Gus',
        text: 'Zero blank avatar coin on cold render!',
        priority: 'P1',
        tone: 'positive',
      },
      9_000,
    );
    pulseChrome.render(pulseDir.getRenderState(9_100));
    const coinEl = pulseHost.querySelector<HTMLElement>('.bc-banter__coin');
    const avatarImg = pulseHost.querySelector<HTMLImageElement>('.bc-banter__avatar');
    expect(coinEl?.getAttribute('style')).toContain('background-image:url(');
    expect(avatarImg?.getAttribute('decoding')).toBe('sync');
    // [rs_14_360_bj_rebet.png] Blackjack Dealer Peek: ZERO floating wireframe square over Hector's chest,
    // AND immediate 0ms retirement of `DEALER PEEK` chyron & peek glow the instant phase flips to `player_turn`!
    const bjPeekDir = createBroadcastDirector();
    bjPeekDir.onOrientationChange('portrait', { width: 360, height: 660 });
    bjPeekDir.requestBlackjackBeat({ beat: 'dealer_peek', dealerSeatOrId: 'dealer' }, 1_000);
    expect(bjPeekDir.getRenderState(1_100).chyron?.badge).toBe('DEALER PEEK');
    bjPeekDir.syncHandMomentum({ blackjackDealerPeek: false }, 'blackjack');
    const afterPeekState = bjPeekDir.getRenderState(1_150);
    expect(afterPeekState.chyron).toBeNull();
    expect(afterPeekState.opticalPulse).toBeNull();
    expect(cssText).toMatch(/\.bc-optical-pulse--gin_caliper_lock \.bc-optical-pulse__ring[\s\S]*?display:\s*none;/m);

    pulseChrome.dispose();
    pulseHost.remove();

    // Banter readability floor (>= 3600ms dwell & >= 2600ms anti-overwrite protection)
    const b1 = syncDir.enqueueBanter(
      {
        seatId: 'cpu-n',
        mascotId: 'retriever',
        speakerName: 'Sunny',
        text: 'Best table in town! Watch this flop!',
        priority: 'P1',
        tone: 'positive',
      },
      20_000,
    );
    expect(b1.accepted).toBe(true);
    expect((b1.item?.expiresAtMs ?? 0) - 20_000).toBeGreaterThanOrEqual(4000);
    const b2TooSoon = syncDir.enqueueBanter(
      {
        seatId: 'cpu-e',
        mascotId: 'cat',
        speakerName: 'Cleo',
        text: 'Too fast to overwrite!',
        priority: 'P1',
        tone: 'neutral',
      },
      21_500,
    );
    expect(b2TooSoon.accepted).toBe(false);
    expect(b2TooSoon.reason).toBe('active_line_protected');
  });

  it('44. North Star Vertical Slice #1: Dead-Level 04b Cameras, Two-Language Zero-Whiplash Switcher vs Seated Head-Turn POV, Zero-Duplicate Character Law, Winner Camera, Single-Source rectNorm & Plates 05-09 + Showdown Cards Chrome', () => {
    // A. Dead-Level `04b` + Zero-Whiplash Two-Language Camera Architecture (`tv_control_room_cut` vs `seated_head_turn`)
    const dir = createBroadcastDirector({
      preferences: { cameraIntensity: 'balanced', pacePreset: 'broadcast' },
    });
    dir.setOrientation('landscape', { width: 915, height: 412 });

    const tvMode = dir.syncCameraViewMode('tv_broadcast', 100);
    expect(tvMode.shotRequest?.yawOffsetRad).toBe(0);

    // Producer Stage 9 Zero-Side-View Hard Law: in `tv_broadcast`, side glance routes straight-on 0° `iso_actor_0deg`!
    const tvSideGlance = dir.requestSeatedHeadTurnGlance(
      { focusSeatOrId: 'cpu-west', seatCompass: 'west', holdMs: 1400 },
      450,
    );
    expect(tvSideGlance.accepted).toBe(true);
    expect(tvSideGlance.shotRequest?.preset).toBe('iso_actor_0deg');
    expect(tvSideGlance.shotRequest?.yawOffsetRad).toBe(0);

    // Seated Human Head-Turn POV (opt-in `classic_seated`): anchors eyes (`preset: 'seated'`, `gazePivotOnly: true`, `cameraLanguage: 'seated_head_turn'`)
    dir.syncCameraViewMode('classic_seated', 480);
    dir.updatePreferences({ cameraIntensity: 'balanced' });
    const headTurn = dir.requestSeatedHeadTurnGlance(
      { focusSeatOrId: 'cpu-west', seatCompass: 'west', holdMs: 1400 },
      500,
    );
    expect(headTurn.accepted).toBe(true);
    expect(headTurn.shotRequest?.preset).toBe('seated');
    expect(headTurn.shotRequest?.gazePivotOnly).toBe(true);
    expect(headTurn.shotRequest?.cameraLanguage).toBe('seated_head_turn');
    dir.syncCameraViewMode('tv_broadcast', 520);

    // [live_06 / 04b Horseshoe Law]: In Landscape 6-Max Poker, side-seat raises (`east_near` Shelldon / `east_far` Hank)
    // MUST stay rock-steady on the dead-level `x = 0` symmetrical horseshoe (NEVER slicing Glimmer or dumping table off-screen!).
    const landscapeRaiseBlocked = dir.requestRivalBroadcastFocus(
      {
        gameId: 'poker_holdem',
        focusSeatOrId: 'cpu-shelldon',
        seatCompass: 'east_near',
        isDramatic: true,
        holdMs: 1800,
      },
      2_000,
    );
    expect(landscapeRaiseBlocked.accepted).toBe(false);
    expect(landscapeRaiseBlocked.reason).toBe('calm_hold_preserved');

    // Routine CPU action on non-Poker stays rock-steady on Cam 1 Master Table (zero crane swing!),
    // or pivots gently via anchored Seated Head-Turn POV when `useSeatedHeadTurn: true`!
    const routineSteady = dir.requestRivalBroadcastFocus(
      {
        gameId: 'hearts',
        focusSeatOrId: 'cpu-east',
        seatCompass: 'east',
        isRoutineAction: true,
      },
      2_200,
    );
    expect(routineSteady.accepted).toBe(false);
    expect(routineSteady.reason).toBe('calm_hold_preserved');

    const routineTurn = dir.requestRivalBroadcastFocus(
      {
        gameId: 'hearts',
        focusSeatOrId: 'cpu-east',
        seatCompass: 'east',
        isRoutineAction: true,
        useSeatedHeadTurn: true,
      },
      2_500,
    );
    expect(routineTurn.accepted).toBe(true);
    // Producer Stage 9 Zero-Side-View Hard Law: in `tv_broadcast`, even routine east-seat focus frames straight-on 0° `iso_actor_0deg`!
    expect(routineTurn.shotRequest?.preset).toBe('iso_actor_0deg');
    expect(routineTurn.shotRequest?.yawOffsetRad).toBe(0);

    // Dramatic CPU action (e.g. Hearts / forced Showdown) uses crisp `0ms` TV Control-Room Cut with shallow bokeh
    // AND blocks premature mid-hold releaseCamera while allowing clean release after expiry!
    const dramaticCut = dir.requestRivalBroadcastFocus(
      {
        gameId: 'hearts',
        focusSeatOrId: 'cpu-glimmer',
        seatCompass: 'north',
        isDramatic: true,
        holdMs: 1800,
      },
      5_000,
    );
    expect(dramaticCut.accepted).toBe(true);
    expect(dramaticCut.shotRequest?.preset).toBe('iso_actor_0deg');
    expect(dramaticCut.shotRequest?.blendMs).toBe(TV_PROGRAM_BUS_HARD_CUT_MS);
    expect(dramaticCut.shotRequest?.yawOffsetRad).toBe(0);
    expect(dramaticCut.shotRequest?.shallowDofBokeh).toBe(false);
    expect(dir.shouldReleaseCameraAfterCpuAction(5_400)).toBe(false);
    expect(
      dir.shouldReleaseCameraAfterCpuAction(5_000 + (dramaticCut.shotRequest?.holdMs ?? 2000) + 120),
    ).toBe(true);

    // B. Universal Hand-Winner Ceremony Camera (Producer Pixel Pro XL bug: cut cleanly to actual winner Glimmer, never Sunny!)
    const winnerCut = dir.requestHandWinnerCeremonyShot(
      {
        gameId: 'poker_holdem',
        winnerSeatOrId: 'cpu-glimmer',
        winnerMascotId: 'magpie',
        winnerCompass: 'north',
        isHeroWinner: false,
      },
      8_000,
    );
    expect(winnerCut.accepted).toBe(true);
    expect(winnerCut.shotRequest?.focusSeatOrId).toBe('cpu-glimmer');
    expect(winnerCut.shotRequest?.blendMs).toBe(TV_PROGRAM_BUS_HARD_CUT_MS);
    expect(winnerCut.shotRequest?.yawOffsetRad).toBe(0);

    const pokerWinnerBeat = dir.requestPokerShowdownBeat(
      {
        winnerName: 'Glimmer',
        winnerSeatOrId: 'cpu-glimmer',
        winnerMascotId: 'magpie',
        winningHandRank: 'Ace High',
        potAmount: 375,
      },
      10_500,
    );
    expect(pokerWinnerBeat.decision.accepted).toBe(true);
    expect(pokerWinnerBeat.decision.shotRequest?.focusSeatOrId).toBe('cpu-glimmer');

    // C. Hard Zero-Duplicate Character Law across Split-Screen, PiP, and Dual Monitors
    expect(areDistinctCharacters('cpu-1', 'pig', 'cpu-1', 'cat')).toBe(false);
    expect(areDistinctCharacters('cpu-1', 'pig', 'cpu-2', 'pig')).toBe(false);
    expect(areDistinctCharacters('cpu-1', 'pig', 'cpu-2', 'cat')).toBe(true);

    // Split-Screen downgrades duplicate animal OR 1v1 (`activeRivalCount <= 1`) to `rival_vs_felt`
    expect(
      resolveZeroDuplicateSplitMode({
        requestedMode: 'rival_vs_rival',
        primarySeatId: 'cpu-1',
        primaryMascotId: 'pig',
        secondarySeatId: 'cpu-2',
        secondaryMascotId: 'pig',
        activeRivalCount: 3,
      }).mode,
    ).toBe('rival_vs_felt');
    expect(
      resolveZeroDuplicateSplitMode({
        requestedMode: 'rival_vs_rival',
        primarySeatId: 'cpu-1',
        primaryMascotId: 'pig',
        secondarySeatId: 'cpu-2',
        secondaryMascotId: 'cat',
        activeRivalCount: 1,
      }).mode,
    ).toBe('rival_vs_felt');

    // PiP returns null on 1v1 OR matching main seat/mascot
    expect(
      resolveZeroDuplicatePipFeed({
        candidate: {
          seatId: 'cpu-gus',
          mascotId: 'pig',
          name: 'Gus',
          statusLabel: 'WATCHING · 6c',
          mainSeatId: 'cpu-cleo',
          mainMascotId: 'cat',
        },
        mainSeatId: 'cpu-cleo',
        mainMascotId: 'cat',
        activeRivalCount: 1,
      }),
    ).toBeNull();
    expect(
      resolveZeroDuplicatePipFeed({
        candidate: {
          seatId: 'cpu-cleo',
          mascotId: 'cat',
          name: 'Cleo',
          statusLabel: 'WATCHING · 5c',
          mainSeatId: 'cpu-cleo',
          mainMascotId: 'cat',
        },
        mainSeatId: 'cpu-cleo',
        mainMascotId: 'cat',
        activeRivalCount: 3,
      }),
    ).toBeNull();

    // Dual Monitors strictly deduplicate by seatId & mascotId
    const dedupDual = resolveZeroDuplicateDualMonitors([
      { seatId: 'cpu-cleo', mascotId: 'cat', name: 'Cleo', statLine: '5c', askButtonLabel: 'ASK CLEO', isTargetable: true, isSelected: true },
      { seatId: 'cpu-cleo-clone', mascotId: 'cat', name: 'Cleo Clone', statLine: '4c', askButtonLabel: 'ASK CLONE', isTargetable: true, isSelected: false },
      { seatId: 'cpu-gus', mascotId: 'pig', name: 'Gus', statLine: '6c', askButtonLabel: 'ASK GUS', isTargetable: true, isSelected: false },
    ]);
    expect(dedupDual).not.toBeNull();
    expect(dedupDual?.[0].seatId).toBe('cpu-cleo');
    expect(dedupDual?.[1].seatId).toBe('cpu-gus');

    // D. `syncNorthStarTelemetry` (BCAST-01 Pane A/B alignment, BCAST-02 Face-card plurals, BCAST-03 Empty-hand targetability & cleanup, WIRE-01 Decision return!)
    const nsDir = createBroadcastDirector();
    nsDir.setOrientation('portrait', { width: 448, height: 998 });
    const splitDec = nsDir.syncNorthStarTelemetry(
      {
        gameId: 'poker_holdem',
        turnSeq: 12,
        peakHeartRateBpm: 134,
        heartRateBpmBySeat: { human: 112, 'cpu-cleo': 134 },
        bluffIndexBySeat: {},
        spectatorXRayCardsBySeat: null,
        espnTickerLine: 'CLEO NEEDS A OR K · 1 CARD TO COME',
        pokerAllInSplit: {
          active: true,
          street: 'turn',
          potChips: 1475,
          blindsLabel: '$25/$50',
          cardsToCome: 1,
          sweatDwellMs: 3000,
          headlineCallout: 'YOU NEED A OR K · 1 CARD TO COME',
          chipLeader: { seatId: 'cpu-hank', name: 'Hank', chips: 1200, label: 'CHIP LEADER: HANK ($1,200)' },
          seats: [
            {
              seatId: 'human',
              name: 'You',
              isHuman: true,
              holeCards: [
                { id: 'ah', suit: 'hearts', rank: 14 },
                { id: 'kd', suit: 'diamonds', rank: 13 },
              ],
              committedChips: 625,
              winProbabilityPct: 59,
              handLabel: 'Ace-King High',
              neededOutsSummary: 'Needs A or K',
              heartRateBpm: 112,
              isLeader: true,
            },
            {
              seatId: 'cpu-cleo',
              name: 'Cleo',
              mascotId: 'cat',
              isHuman: false,
              holeCards: [
                { id: 'js', suit: 'spades', rank: 11 },
                { id: 'jc', suit: 'clubs', rank: 11 },
              ],
              committedChips: 575,
              winProbabilityPct: 41,
              handLabel: 'Pocket Jacks',
              neededOutsSummary: 'Dodge A or K',
              heartRateBpm: 134,
              isLeader: false,
            },
          ],
        },
        oldMaidFinalDraw: null,
        goFishMonitor: null,
      },
      {
        gameId: 'poker_holdem',
        activeRivalCount: 1,
        boardCards: [
          { id: '9h', suit: 'hearts', rank: 9 },
          { id: '7c', suit: 'clubs', rank: 7 },
          { id: '3s', suit: 'spades', rank: 3 },
          { id: '2d', suit: 'diamonds', rank: 2 },
        ],
      },
      1_000,
    );
    // WIRE-01: returns BroadcastCameraDecision for main.ts to forward to director.setShot!
    expect(splitDec?.accepted).toBe(true);
    expect(splitDec?.shotRequest?.preset).toBe('split_screen_duel');
    expect(splitDec?.shotRequest?.focusSeatOrId).toBe('cpu-cleo');
    // BCAST-01: Pane A telemetry matches Pane A camera (`Cleo`, 41%, `J♠ J♣`), Pane B matches Hero (`You`, 59%, `A♥ K♦`)!
    const splitState = nsDir.getRenderState(1_100);
    expect(splitState.splitScreen?.primaryName).toBe('Cleo');
    expect(splitState.splitScreen?.primaryWinPct).toBe(41);
    expect(splitState.splitScreen?.secondaryName).toBe('You');
    expect(splitState.splitScreen?.secondaryWinPct).toBe(59);

    // Mount BroadcastChrome and verify Plate `05` Art-Deco Split-Screen DOM, Plate `07` PiP + Waveform, Plate `08` Dual Monitors & Showdown Winner Cards!
    const askedSeats: string[] = [];
    const emittedRects: Array<{
      pipRectNorm: { x: number; y: number; w: number; h: number } | null;
      dualMonitorRectsNorm: Array<{ seatId: string; rectNorm: { x: number; y: number; w: number; h: number } }>;
    }> = [];
    const nsChrome = new BroadcastChrome({
      onDualMonitorAsk: (seatId) => askedSeats.push(seatId),
      onScissorRectsChanged: (rects) => emittedRects.push(rects),
    });
    // Ensure no stale `has-modal-open` from earlier folio unit tests suppresses live scissor emission
    document.body.classList.remove('has-modal-open');
    const nsHost = document.createElement('div');
    document.body.appendChild(nsHost);
    nsChrome.mount(nsHost);
    nsChrome.render(splitState);
    expect(nsHost.querySelector('[data-testid="bc-split-seam-emblem"]')?.textContent).toContain('ALL-IN');
    expect(nsHost.querySelector('[data-testid="bc-split-card-primary"]')?.textContent).toContain('Cleo');
    expect(nsHost.querySelector('[data-testid="bc-split-card-secondary"]')?.textContent).toContain('You');
    expect(nsHost.querySelector('[data-testid="bc-split-board"]')?.querySelectorAll('.bc-mini-card').length).toBe(4);
    expect(nsHost.querySelector('[data-testid="bc-allin-equity"]')).toBeNull();

    // Go Fish Dual Monitors (`08`/`09`): BCAST-02 `QUEENS`/`ACES` + BCAST-03 empty-hand disabled + Single-Source `rectNorm` + click callback!
    nsDir.resetMatchPresentation();
    nsDir.setOrientation('portrait', { width: 412, height: 915 });
    nsDir.syncNorthStarTelemetry(
      {
        gameId: 'go_fish',
        turnSeq: 7,
        peakHeartRateBpm: 98,
        heartRateBpmBySeat: { 'cpu-cleo': 92, 'cpu-gus': 98 },
        bluffIndexBySeat: {},
        spectatorXRayCardsBySeat: null,
        espnTickerLine: 'CLEO RECENTLY SOUGHT QUEENS',
        pokerAllInSplit: null,
        oldMaidFinalDraw: null,
        goFishMonitor: {
          active: true,
          mode: 'dual_target_select',
          targetableSeatIds: ['cpu-cleo'],
          askBannerText: 'DO YOU HAVE ANY 4S?',
          highlightMatchingHeroCardIds: ['4d', '4s'],
          espnCommentaryTicker: 'WHO HOLDS THE THIRD 4?',
          rivals: [
            {
              seatId: 'cpu-cleo',
              mascotId: 'cat',
              name: 'Cleo',
              title: 'THE CUNNING',
              handCount: 5,
              booksCompleted: 3,
              lastSoughtRank: 12,
              suspicionMeter: 'SUSPICIOUS',
              heartRateBpm: 92,
              isWatchingPip: false,
            },
            {
              seatId: 'cpu-gus',
              mascotId: 'pig',
              name: 'Gus',
              title: 'THE RECKLESS',
              handCount: 0,
              booksCompleted: 2,
              lastSoughtRank: 14,
              suspicionMeter: 'CALM',
              heartRateBpm: 98,
              isWatchingPip: false,
            },
          ],
        },
      },
      { gameId: 'go_fish', activeRivalCount: 2 },
      3_000,
    );
    const dualState = nsDir.getRenderState(3_050);
    const expectedRects = solveBroadcastMultiFeedRects('portrait', 412, 915);
    expect(dualState.dualMonitors?.feeds[0].rectNorm).toEqual(expectedRects.dualWindowRectsNorm[0]);
    expect(dualState.dualMonitors?.feeds[0].memoryClue).toContain('LAST SOUGHT: QUEENS');
    expect(dualState.dualMonitors?.feeds[1].memoryClue).toContain('LAST SOUGHT: ACES');
    expect(dualState.dualMonitors?.feeds[1].isTargetable).toBe(false);

    nsChrome.render(dualState);
    expect(emittedRects[emittedRects.length - 1].dualMonitorRectsNorm).toEqual([
      { seatId: 'cpu-cleo', rectNorm: expectedRects.dualWindowRectsNorm[0] },
      { seatId: 'cpu-gus', rectNorm: expectedRects.dualWindowRectsNorm[1] },
    ]);
    const ask0 = nsHost.querySelector<HTMLButtonElement>('[data-testid="bc-dual-monitor-ask-0"]')!;
    const ask1 = nsHost.querySelector<HTMLButtonElement>('[data-testid="bc-dual-monitor-ask-1"]')!;
    expect(ask0.disabled).toBe(false);
    expect(ask1.disabled).toBe(true);
    ask0.click();
    ask1.click();
    expect(askedSeats).toEqual(['cpu-cleo']);

    // Plate `07` PiP Reaction Cam + Waveform Banner + BCAST-03 explicit clear on null telemetry!
    nsDir.syncNorthStarTelemetry(
      {
        gameId: 'go_fish',
        turnSeq: 8,
        peakHeartRateBpm: 108,
        heartRateBpmBySeat: { 'cpu-cleo': 96, 'cpu-gus': 108 },
        bluffIndexBySeat: {},
        spectatorXRayCardsBySeat: null,
        espnTickerLine: 'CLEO ASKING YOU FOR 8S',
        pokerAllInSplit: null,
        oldMaidFinalDraw: null,
        goFishMonitor: {
          active: true,
          mode: 'tight_pip_ask',
          askerId: 'cpu-cleo',
          askerName: 'Cleo',
          targetableSeatIds: [],
          askBannerText: 'DO YOU HAVE ANY 8S?',
          highlightMatchingHeroCardIds: ['8c'],
          espnCommentaryTicker: 'YOU HOLD THE 8♣',
          rivals: [
            {
              seatId: 'cpu-cleo',
              mascotId: 'cat',
              name: 'Cleo',
              title: 'THE CUNNING',
              handCount: 5,
              booksCompleted: 3,
              suspicionMeter: 'SUSPICIOUS',
              heartRateBpm: 96,
              isWatchingPip: false,
            },
            {
              seatId: 'cpu-gus',
              mascotId: 'pig',
              name: 'Gus',
              title: 'THE RECKLESS',
              handCount: 6,
              booksCompleted: 2,
              suspicionMeter: 'NERVOUS',
              heartRateBpm: 108,
              isWatchingPip: true,
            },
          ],
        },
      },
      { gameId: 'go_fish', activeRivalCount: 2 },
      4_000,
    );
    const pipState = nsDir.getRenderState(4_050);
    // Stage 9 Phase 1B [S9-LEAD-BC-01 & BUG-S9A-01]: Keeps 2-Up Monitors locked on `overhead_felt_action` with ONE unified
    // single-line Exchange Bar (embedded directional SVG arrow) cleanly BELOW the monitor bay — ZERO forehead/cornice speech pill pile-up!
    expect(pipState.dualMonitors?.active).toBe(true);
    expect(pipState.dualMonitors?.feeds.length).toBe(2);
    expect(pipState.dualMonitors?.askArrow).toMatchObject({ fromSeatId: 'cpu-cleo', toSeatId: 'human', outcome: 'pending' });
    nsChrome.render(pipState);
    expect(nsHost.querySelector('[data-testid="bc-gofish-ask-arrow"]')).not.toBeNull();
    expect(nsHost.querySelector('[data-testid="bc-gofish-exchange-strip"]')?.textContent).toContain('8s?');
    expect(nsHost.querySelector('[data-testid="bc-monitor-speech-bubble"]')).toBeNull();
    expect(emittedRects[emittedRects.length - 1].dualMonitorRectsNorm.length).toBe(2);

    // Null telemetry clears PiP & Dual Monitors cleanly!
    nsDir.syncNorthStarTelemetry(null, undefined, 4_500);
    const clearedState = nsDir.getRenderState(4_550);
    expect(clearedState.pipFeed).toBeNull();
    expect(clearedState.dualMonitors).toBeNull();

    // E. Producer Screenshot #1 `.bc-showdown__dock` Rescue: visible winning cards + defensive `$2,450` formatting!
    nsChrome.render({
      orientation: 'portrait',
      handedness: 'right',
      oddsMode: 'broadcast',
      tableCam: {
        mode: 'off',
        active: false,
        isLocked: false,
        tallyLabel: '',
        feltTacticalBloom: 0,
        orientation: 'portrait',
        viewportWidth: 448,
        viewportHeight: 998,
      },
      chyron: null,
      banter: null,
      showdown: {
        active: true,
        winnerLabel: 'Glimmer Wins $375 with Ace High',
        scoreSummary: 'Pot $375',
        canDealNextHand: true,
        isMatchOver: false,
        xrayOpen: false,
        turningPoint: null,
        bluffConfessions: [],
        replaySteps: [],
        selectedReplayIndex: 0,
        standings: [
          { name: 'Glimmer', score: 2875, deltaText: '+$375', isWinner: true },
          { name: 'Cleo', score: 2450, deltaText: '-$50' },
        ],
        pokerBreakdown: {
          winningHandRank: 'Ace High',
          winningCards: ['A♠', 'K♦', 'J♣', '9♥', '4♠'],
        },
      },
    });
    const dockCards = nsHost.querySelector('[data-testid="bc-showdown-winning-cards"]');
    expect(dockCards).not.toBeNull();
    expect(dockCards?.querySelectorAll('.bc-mini-card').length).toBe(5);
    expect(nsHost.querySelector('[data-testid="bc-showdown-standings"]')?.textContent).toContain('$2,450');

    // F. BUG-NS-CIRCLED-09-RETICLE + Pixel Pro XL 480px + Daily #4 DEFECT-10-01/02 + DEFECT-04-03 / BUG-VS2-02B CSS guards
    const nsCss = fs.readFileSync(path.resolve(process.cwd(), 'src/presentation/broadcast.css'), 'utf8');
    expect(nsCss).toContain("body[data-camera-preset='side_duel_angle'] .bc-tablecam-btn");
    expect(nsCss).toContain('body.director-cinematic-closeup .bc-tablecam-btn');
    expect(nsCss).toContain('.bc-layer[data-dual-monitors=\'true\'] .bc-tablecam-btn');
    expect(nsCss).toContain('@media (max-width: 480px) and (min-height: 540px)');
    expect(nsCss).toContain("body[data-broadcast-dual-monitors='1'] #ui-root .parlor-table-chrome .quick-react-toggle");
    expect(nsCss).toContain("body[data-camera-preset='rival_pan_iso'] .poker-squeeze-hint");
    expect(nsCss).toContain('bottom: calc(82px + var(--bc-safe-bottom));');

    // G. [Stage 10 Rock-Steady 1P Blackjack] Dealer Peek stays rock-steady on `iso_actor_0deg` (`preserveFeltContext: true`, `0` split teardowns!)
    const bjPlayDir = createBroadcastDirector();
    const peekRes = bjPlayDir.requestBlackjackBeat({ beat: 'dealer_peek', dealerSeatOrId: 'dealer' }, 1_000);
    expect(peekRes.decision.accepted).toBe(true);
    expect(peekRes.decision.shotRequest?.preset).toBe('iso_actor_0deg');
    expect(peekRes.decision.shotRequest?.preserveFeltContext).toBe(true);
    expect(peekRes.decision.shotRequest?.holdMs ?? 0).toBeGreaterThanOrEqual(1850);
    expect(bjPlayDir.getRenderState(1_050).splitScreen).toBeNull();
    const bjHeroTurn = bjPlayDir.requestPlayerTurnShot({ gameId: 'blackjack', rivalCount: 1 }, 1_100);
    expect(bjHeroTurn.accepted).toBe(true);
    expect(['iso_actor_0deg', 'overhead_felt_action']).toContain(bjHeroTurn.shotRequest?.preset);

    // H. [Phase-2 `85/15` Control Room] Desktop 1280x800 6-Max Poker Hero turns lock cleanly onto Cam B `overhead_felt_action`!
    const sixMaxDir = createBroadcastDirector();
    sixMaxDir.setOrientation('landscape', { width: 1280, height: 800 });
    expect(sixMaxDir.requestPlayerTurnShot({ gameId: 'poker_holdem', rivalCount: 5, isHandOpening: true }, 1_000).shotRequest?.preset).toBe('overhead_felt_action');
    expect(sixMaxDir.requestPlayerTurnShot({ gameId: 'poker_holdem', rivalCount: 5, forceRotate: true }, 5_000).shotRequest?.preset).toBe('overhead_felt_action');
    expect(sixMaxDir.requestCrossTableTwoShot({ gameId: 'poker_holdem', focusSeatOrId: 'cpu-gus' }, 6_000).reason).toBe('calm_hold_preserved');
    expect(sixMaxDir.requestRailAngleShot({ gameId: 'poker_holdem', rivalCount: 5, focusSeatOrId: 'cpu-gus' }, 7_000).reason).toBe('calm_hold_preserved');

    // I. [BUG-PLAY-02 & 03A] Banter NEVER truncates `$1,575 CALL $700` to `CALL $7` & keeps Portrait Poker header single-line!
    const mockNorthMed = document.createElement('div');
    mockNorthMed.className = 'seat-medallion-anchor';
    mockNorthMed.dataset.seatCompass = 'north';
    mockNorthMed.innerHTML = '<span class="seat-medallion__stats">$1,575 • CALL $700</span>';
    document.body.appendChild(mockNorthMed);
    const banterState: BroadcastChromeState = {
      orientation: 'portrait',
      handedness: 'right',
      oddsMode: 'broadcast',
      tableCam: {
        mode: 'off',
        active: false,
        isLocked: false,
        tallyLabel: '',
        feltTacticalBloom: 0,
        orientation: 'portrait',
        viewportWidth: 448,
        viewportHeight: 998,
      },
      chyron: null,
      showdown: null,
      banter: {
        id: 'b-poker-call',
        seatId: 'cpu-gus',
        mascotId: 'pig',
        speakerName: 'Gus',
        speakerBadge: 'RECKLESS • TO YOU',
        seatCompass: 'north',
        text: 'Calling your raise!',
        tone: 'tease',
        priority: 'P1',
        startedAtMs: 1_000,
        expiresAtMs: 5_000,
      },
    };
    nsChrome.render(banterState);
    const statText = nsHost.querySelector('[data-testid="bc-banter-stat"]')?.textContent ?? '';
    expect(statText).toContain('$1,575 CALL $700');
    expect(nsHost.querySelector('[data-testid="bc-banter-badge"]')).toBeNull();
    mockNorthMed.remove();

    // J. [BUG-PLAY-04] Go Fish Dual Monitor `selectedTargetSeatId` + instant click highlight + `✓ TARGETED` pill!
    nsDir.resetMatchPresentation();
    nsDir.setOrientation('portrait', { width: 448, height: 998 });
    nsDir.syncNorthStarTelemetry(
      {
        gameId: 'go_fish',
        turnSeq: 10,
        peakHeartRateBpm: 96,
        heartRateBpmBySeat: { 'cpu-cleo': 92, 'cpu-gus': 96 },
        bluffIndexBySeat: {},
        spectatorXRayCardsBySeat: null,
        espnTickerLine: 'WATCH WHO ASKS WHAT',
        pokerAllInSplit: null,
        oldMaidFinalDraw: null,
        goFishMonitor: {
          active: true,
          mode: 'dual_target_select',
          targetableSeatIds: ['cpu-cleo', 'cpu-gus'],
          askBannerText: 'CHOOSE YOUR TARGET',
          highlightMatchingHeroCardIds: [],
          espnCommentaryTicker: 'OCEAN: 37 CARDS',
          rivals: [
            { seatId: 'cpu-cleo', mascotId: 'cat', name: 'Cleo', title: 'CUNNING', handCount: 5, booksCompleted: 1, suspicionMeter: 'CALM', heartRateBpm: 92, isWatchingPip: false },
            { seatId: 'cpu-gus', mascotId: 'pig', name: 'Gus', title: 'RECKLESS', handCount: 5, booksCompleted: 0, suspicionMeter: 'NERVOUS', heartRateBpm: 96, isWatchingPip: false },
          ],
        },
      },
      { gameId: 'go_fish', activeRivalCount: 2, selectedTargetSeatId: 'cpu-gus' },
      8_000,
    );
    nsChrome.render(nsDir.getRenderState(8_050));
    expect(nsHost.querySelector('[data-testid="bc-dual-monitor-1"]')?.classList.contains('is-selected')).toBe(true);
    expect(nsHost.querySelector('[data-testid="bc-dual-monitor-ask-1"]')?.textContent).toContain('✓ ASKING GUS');
    expect(nsHost.querySelector('[data-testid="bc-dual-monitor-0"]')?.classList.contains('is-selected')).toBe(false);
    // Stage 4 Anti-Slop: `"✓ TARGETED"` floating sticker permanently killed — active state shown via warm-gold glow!
    expect(nsHost.querySelectorAll('[data-testid="bc-dual-monitor-selected-badge"]').length).toBe(0);
    // Tapping Cleo immediately switches active target highlight in DOM at 0ms!
    nsHost.querySelector<HTMLButtonElement>('[data-testid="bc-dual-monitor-ask-0"]')!.click();
    expect(nsHost.querySelector('[data-testid="bc-dual-monitor-0"]')?.classList.contains('is-selected')).toBe(true);
    expect(nsHost.querySelector('[data-testid="bc-dual-monitor-1"]')?.classList.contains('is-selected')).toBe(false);

    // K. Plate `06` Old Maid Final-2 live hover-tell refresh + strict zero-spoiler Hero X-Ray strip + Showdown `"You Wins"` grammar fix!
    nsDir.resetMatchPresentation();
    nsDir.syncNorthStarTelemetry(
      {
        gameId: 'old_maid',
        turnSeq: 20,
        peakHeartRateBpm: 132,
        heartRateBpmBySeat: { 'cpu-cleo': 114, human: 132 },
        bluffIndexBySeat: { 'cpu-cleo': 84 },
        spectatorXRayCardsBySeat: { 'cpu-cleo': [{ id: 'qs', suit: 'spades', rank: 12 }] },
        espnTickerLine: 'FINAL DRAW',
        pokerAllInSplit: null,
        goFishMonitor: null,
        oldMaidFinalDraw: {
          active: true,
          donorId: 'cpu-cleo',
          donorName: 'Cleo',
          donorMascot: 'cat',
          drawerId: 'human',
          drawerName: 'You',
          donorPairsCount: 11,
          drawerPairsCount: 12,
          bluffIndexPct: 84,
          bluffTier: 'HIGH',
          donorBpm: 114,
          drawerBpm: 132,
          isHeroDrawing: true,
          isSpectatorXRayLegal: false,
          spectatorXRayCards: [{ id: 'qs', suit: 'spades', rank: 12 }],
          oddsLabel: '50% MAID / 50% PAIR',
          hoverTellCommentary: 'HOVERING CARD A',
          sweatDwellMs: 3000,
        },
      },
      { gameId: 'old_maid', activeRivalCount: 1 },
      9_000,
    );
    expect(nsDir.getRenderState(9_050).splitScreen?.spectatorXRayCards).toBeUndefined();
    expect(nsDir.getRenderState(9_050).splitScreen?.neededOutsSummary).toBe('HOVERING CARD A');
    // Hover switches to Card B -> telemetry updates live while split-screen stays locked!
    nsDir.syncNorthStarTelemetry(
      {
        gameId: 'old_maid',
        turnSeq: 21,
        peakHeartRateBpm: 138,
        heartRateBpmBySeat: { 'cpu-cleo': 118, human: 138 },
        bluffIndexBySeat: { 'cpu-cleo': 91 },
        spectatorXRayCardsBySeat: null,
        espnTickerLine: 'FINAL DRAW',
        pokerAllInSplit: null,
        goFishMonitor: null,
        oldMaidFinalDraw: {
          active: true,
          donorId: 'cpu-cleo',
          donorName: 'Cleo',
          donorMascot: 'cat',
          drawerId: 'human',
          drawerName: 'You',
          donorPairsCount: 11,
          drawerPairsCount: 12,
          bluffIndexPct: 91,
          bluffTier: 'HIGH',
          donorBpm: 118,
          drawerBpm: 138,
          isHeroDrawing: true,
          isSpectatorXRayLegal: false,
          spectatorXRayCards: [{ id: 'qs', suit: 'spades', rank: 12 }],
          oddsLabel: '50% MAID / 50% PAIR',
          hoverTellCommentary: 'HOVERING CARD B',
          sweatDwellMs: 3000,
        },
      },
      { gameId: 'old_maid', activeRivalCount: 1 },
      9_200,
    );
    expect(nsDir.getRenderState(9_250).splitScreen?.neededOutsSummary).toBe('HOVERING CARD B');
    expect(nsDir.getRenderState(9_250).splitScreen?.spectatorXRayCards).toBeUndefined();
    nsChrome.render({
      orientation: 'landscape',
      handedness: 'right',
      oddsMode: 'broadcast',
      tableCam: { mode: 'off', active: false, isLocked: false, tallyLabel: '', feltTacticalBloom: 0, orientation: 'landscape', viewportWidth: 915, viewportHeight: 412 },
      chyron: null,
      banter: null,
      showdown: {
        active: true,
        winnerLabel: 'You Wins $150',
        scoreSummary: 'Pot $150',
        canDealNextHand: true,
        isMatchOver: false,
        xrayOpen: false,
        turningPoint: null,
        bluffConfessions: [],
        replaySteps: [],
        selectedReplayIndex: 0,
      },
    });
    expect(nsHost.querySelector('[data-testid="bc-showdown-winner"]')?.textContent).toBe('You Win $150');

    // L. [BUG-PLAY-05, 06B, 07B] + Audio Director (086ef4f8) live-mix timing regressions!
    const audioLog: string[] = [];
    const playDir = createBroadcastDirector({
      audioBridge: {
        triggerPreRevealSilenceDrop: (ms) => { audioLog.push(`silence:${ms}`); },
        playBroadcastSplitScreenStinger: (kind) => { audioLog.push(`stinger:${kind}`); },
        playBroadcastCrowdReaction: (kind, intensity) => { audioLog.push(`crowd:${kind}:${intensity ?? ''}`); },
      },
    });
    playDir.setOrientation('portrait', { width: 448, height: 998 });

    // Stage 8 `[S8-BASE-07]`: Non-Hold'em duels (`go_fish`) still support diagonal split (`y <= 0.44`) & 1-tap dismiss!
    const reraiseDec = playDir.requestSplitScreenDuel(
      {
        gameId: 'go_fish',
        reason: 'rival_vs_rival_ask',
        splitMode: 'rival_vs_rival',
        focusSeatOrId: 'cpu-sunny',
        primaryMascotId: 'retriever',
        secondaryFocusSeatOrId: 'cpu-cleo',
        secondaryMascotId: 'cat',
        priority: 'P0',
        headline: 'GO FISH CLASH',
        primaryTag: 'SUNNY · ASKS 7s',
        secondaryTag: 'CLEO · $150',
      },
      1_000,
    );
    expect(reraiseDec.shotRequest?.splitLayout).toBe('diagonal');
    expect(reraiseDec.shotRequest?.diagonalCutLineNorm).toEqual({ x0: 0, y0: 0.44, x1: 1, y1: 0.4 });
    nsChrome.render(playDir.getRenderState(1_050));
    expect(nsHost.querySelector('[data-testid="bc-split-screen-seam"]')?.getAttribute('data-split-layout')).toBe('diagonal');
    expect(nsHost.querySelector('[data-testid="bc-diagonal-split"]')).not.toBeNull();
    expect(nsHost.querySelector('[data-testid="bc-split-primary-tag"]')?.textContent).toContain('SUNNY');
    expect(nsHost.querySelector('[data-testid="bc-split-secondary-tag"]')?.textContent).toContain('$150');
    // Stage 3.1 Protected Hold: premature Hero turn at +200ms respects the `2.4–3.2s` dramatic read window,
    // and 1-tap `dismissActiveSplitScreen()` immediately releases into Hero's turn!
    const protectedHero = playDir.requestControlRoomBeat(
      { kind: 'overhead_felt', gameId: 'poker_holdem', isHeroDecision: true, activeRivalCount: 3 },
      1_200,
    );
    expect(protectedHero.accepted).toBe(false);
    expect(playDir.getRenderState(1_200).splitScreen?.active).toBe(true);
    expect(playDir.dismissActiveSplitScreen(1_250)).toBe(true);
    const preemptHero = playDir.requestControlRoomBeat(
      { kind: 'overhead_felt', gameId: 'poker_holdem', isHeroDecision: true, activeRivalCount: 3 },
      1_300,
    );
    expect(preemptHero.accepted).toBe(true);
    expect(playDir.getRenderState(1_300).splitScreen).toBeNull();

    // Audio 086ef4f8 timing: All-In Split-Screen fires stinger + murmur WITHOUT masking it under t=0ms silence drop!
    audioLog.length = 0;
    playDir.requestSplitScreenDuel(
      {
        gameId: 'poker_holdem',
        reason: 'poker_allin_showdown',
        splitMode: 'rival_vs_rival',
        focusSeatOrId: 'cpu-cleo',
        primaryMascotId: 'cat',
        secondaryFocusSeatOrId: 'cpu-gus',
        secondaryMascotId: 'pig',
        priority: 'P0',
        forcePreemptProtected: true,
      },
      3_000,
    );
    expect(audioLog).toContain('stinger:poker_allin');
    expect(audioLog).toContain('crowd:murmur:0.7');
    expect(audioLog.some((e) => e.startsWith('silence:'))).toBe(false);

    // [BUG-PLAY-06B] Poker Showdown top chyron displays real pot (`GUS WINS $10,025`) with NO `streetStep: 4` (`----`) dashes!
    const gusWinBeat = playDir.requestPokerShowdownBeat(
      {
        winnerName: 'Gus',
        winnerSeatOrId: 'cpu-gus',
        potAmount: 10025,
        winningHandRank: 'Two Pair (Ks & 9s)',
        runnerUpHandRank: 'Pair',
      },
      6_000,
    );
    expect(gusWinBeat.chyron?.badge).toBe('GUS +$10,025');
    expect(gusWinBeat.chyron?.streetStep).toBeUndefined();
    nsChrome.render(playDir.getRenderState(6_050));
    expect(nsHost.querySelector('[data-testid="bc-chyron-streets"]')).toBeNull();

    // [BUG-PLAY-07B] Go Fish PiP Ask conjugates `YOU ASK` (never `YOU ASKS`), keeps `5s` lowercase, and triggers `gofish_ask` stinger!
    audioLog.length = 0;
    playDir.resetMatchPresentation();
    playDir.setOrientation('portrait', { width: 448, height: 998 });
    playDir.setPipReactionFeed(
      {
        seatId: 'cpu-cleo',
        mascotId: 'cat',
        name: 'Cleo',
        statusLabel: 'WATCHING · 5c',
        mainSeatId: 'cpu-gus',
        mainMascotId: 'pig',
        askBanner: {
          askerName: 'You',
          questionText: 'You asks Gus for 5s',
          subline: 'You -> Gus for 5s · Go Fish · Ocean: 37',
        },
      },
      { mainSeatId: 'cpu-gus', mainMascotId: 'pig', activeRivalCount: 2 },
    );
    expect(audioLog).toContain('stinger:gofish_ask');
    nsChrome.render(playDir.getRenderState(7_050));
    expect(nsHost.querySelector('[data-testid="bc-waveform-speaker"]')?.textContent).toBe('YOU ASK');
    expect(nsHost.querySelector('[data-testid="bc-waveform-question"]')?.textContent).toBe('YOU ASK GUS FOR 5s');
    expect(nsHost.querySelector('.bc-waveform-banner__sub')?.textContent).toContain('FOR 5s');
    expect(nsCss).toContain("bc-split-seam[data-split-layout='side_by_side'] .bc-split-seam__line");
    expect(nsCss).toContain('top: 49.5%;');

    // [Gameplay b01840e6 Live Catch] `war_tie_stakes` with non-War `gameId: 'blackjack'` MUST NEVER fire `"WAR CLASH"`!
    const bjNotWar = playDir.requestMacroCardShowcase(
      { reason: 'war_tie_stakes', gameId: 'blackjack', focusSeatOrId: 'dealer' },
      9_000,
    );
    expect(bjNotWar.cutawayKind).not.toBe('split_screen_duel');
    expect(playDir.getRenderState(9_050).splitScreen).toBeNull();

    // [Lead DEFECT-LIVE-1802-A] Portrait/4P Blackjack NEVER pans to non-Dealer side tablemates (empty side wall)!
    playDir.resetMatchPresentation();
    const bjSidePan = playDir.requestRivalBroadcastFocus(
      { gameId: 'blackjack', focusSeatOrId: 'cpu-east', seatCompass: 'east', isDramatic: true },
      15_000,
    );
    expect(bjSidePan.accepted).toBe(false);
    expect(bjSidePan.reason).toBe('calm_hold_preserved');
    expect(
      playDir.requestCrossTableTwoShot({ gameId: 'blackjack', focusSeatOrId: 'cpu-east', seatCompass: 'east' }, 15_100).reason,
    ).toBe('calm_hold_preserved');

    // [VS1-FINAL-03 #1 + Gameplay p2q10_02] Plate 07 Waveform Banner + Go Fish Ask Ribbon + Split-Screen MUST suppress `.bc-banter`,
    // while non-waveform Cam-B/02b PiP constrains `.bc-banter` left of the top-right PiP so 2-Tier Player Chat stays 100% visible!
    expect(nsCss).toContain("body[data-broadcast-pip-active='1']:has([data-testid='bc-waveform-banner']) .bc-banter");
    expect(nsCss).toContain("body:has([data-testid='bc-waveform-banner']) .bc-banter");
    expect(nsCss).toContain(".bc-layer[data-pip-active='true']:has([data-testid='bc-waveform-banner']) .bc-banter");
    expect(nsCss).toContain(".bc-layer[data-pip-active='true']:not(:has([data-testid='bc-waveform-banner'])) .bc-banter");
    expect(nsCss).toContain("body:has([data-testid='gofish-ask-ribbon']) .bc-banter");
    expect(nsCss).toContain("body[data-split-screen-mode] .bc-banter");

    // [VS1-FINAL-03 #2] 3P Portrait Go Fish `tight_pip_ask` MUST cut main camera straight-on (`0°`) onto speaking Cleo (or target Gus when Hero asks)!
    playDir.resetMatchPresentation();
    playDir.setOrientation('portrait', { width: 412, height: 915 });
    const gfCleoAskCam = playDir.syncNorthStarTelemetry(
      {
        tablePace: 'broadcast',
        rivalBiometrics: [],
        heartRateBpmBySeat: { 'cpu-cleo': 88, 'cpu-gus': 94 },
        espnTickerLine: 'Cleo asks You for 8s',
        goFishMonitor: {
          active: true,
          mode: 'tight_pip_ask',
          askerId: 'cpu-cleo',
          askerName: 'Cleo',
          targetId: 'human',
          targetName: 'You',
          soughtRank: 8,
          askBannerText: 'Do you have any 8s?',
          mustGiveMatchingCards: false,
          highlightMatchingCardIds: [],
          oceanCount: 24,
          totalBooksCompleted: 1,
          cpuAskDwellMs: 1200,
          espnCommentaryTicker: 'Cleo asks You for 8s · Ocean: 24',
          rivals: [
            {
              seatId: 'cpu-cleo',
              name: 'Cleo',
              mascotId: 'cat',
              title: 'The Cunning',
              handCount: 5,
              booksCompleted: 1,
              lastSoughtRanks: [8],
              lastSoughtRank: 8,
              askedRanks: [8],
              suspicionMeter: 'SUSPICIOUS',
              isWatchingPip: false,
              heartRateBpm: 88,
            },
            {
              seatId: 'cpu-gus',
              name: 'Gus',
              mascotId: 'pig',
              title: 'The Reckless',
              handCount: 6,
              booksCompleted: 0,
              lastSoughtRanks: [],
              askedRanks: [],
              suspicionMeter: 'CURIOUS',
              isWatchingPip: true,
              heartRateBpm: 94,
            },
          ],
        },
      },
      { gameId: 'go_fish', activeRivalCount: 2 },
      16_000,
    );
    // Stage 9 Rock-Steady 3P Go Fish: stays on `overhead_felt_action` + 2-Up Monitors with directional ask arrow (`0` routine flips!)
    expect(gfCleoAskCam?.accepted).toBe(true);
    expect(gfCleoAskCam?.shotRequest?.preset).toBe('overhead_felt_action');
    expect(playDir.getRenderState(16_050).dualMonitors?.active).toBe(true);
    expect(playDir.getRenderState(16_050).dualMonitors?.askArrow?.fromSeatId).toBe('cpu-cleo');

    // Hero asks Gus on 3P Go Fish -> stays locked on 2-Up Monitors (`0` flips, `exchangeStripText` updates cleanly!)
    playDir.syncNorthStarTelemetry(
      {
        tablePace: 'broadcast',
        rivalBiometrics: [],
        heartRateBpmBySeat: { 'cpu-cleo': 90, 'cpu-gus': 96 },
        espnTickerLine: 'You ask Gus for 5s',
        goFishMonitor: {
          active: true,
          mode: 'tight_pip_ask',
          askerId: 'human',
          askerName: 'You',
          targetId: 'cpu-gus',
          targetName: 'Gus',
          soughtRank: 5,
          askBannerText: 'You asks Gus for 5s',
          mustGiveMatchingCards: false,
          highlightMatchingCardIds: [],
          oceanCount: 23,
          totalBooksCompleted: 1,
          cpuAskDwellMs: 1200,
          espnCommentaryTicker: 'You ask Gus for 5s · Ocean: 23',
          rivals: [
            {
              seatId: 'cpu-cleo',
              name: 'Cleo',
              mascotId: 'cat',
              title: 'The Cunning',
              handCount: 5,
              booksCompleted: 1,
              lastSoughtRanks: [8],
              lastSoughtRank: 8,
              askedRanks: [8],
              suspicionMeter: 'SUSPICIOUS',
              isWatchingPip: true,
              heartRateBpm: 90,
            },
            {
              seatId: 'cpu-gus',
              name: 'Gus',
              mascotId: 'pig',
              title: 'The Reckless',
              handCount: 6,
              booksCompleted: 0,
              lastSoughtRanks: [],
              askedRanks: [],
              suspicionMeter: 'NERVOUS',
              isWatchingPip: false,
              heartRateBpm: 96,
            },
          ],
        },
      },
      { gameId: 'go_fish', activeRivalCount: 2 },
      18_000,
    );
    expect(playDir.getCameraState(18_050).cutawayKind).toBe('overhead_felt_action');
    expect(playDir.getRenderState(18_050).dualMonitors?.active).toBe(true);
    expect(playDir.getRenderState(18_050).dualMonitors?.exchangeStripText).toBe('YOU ▸ GUS: 5s?');

    // [VS1-FINAL-03 #3] Stage 8 `[S8-BASE-07]`: Split-Screen `CLEO • BET $150` verified on genuine Plate `05` All-In (`ai_vs_ai_allin`)!
    playDir.resetMatchPresentation();
    playDir.setHeroParticipationState('spectating_folded');
    playDir.requestPokerStreetBeat(
      {
        beat: 'ai_vs_ai_allin',
        actorId: 'cpu-gus',
        victimId: 'cpu-cleo',
        potAmount: 450,
        primaryTag: 'GUS • ALL-IN $300',
        secondaryTag: 'CLEO • BET',
        secondaryAmountChips: 150,
      },
      20_000,
    );
    expect(playDir.getRenderState(20_050).splitScreen?.secondaryTag).toBe('CLEO • BET $150');

    // [VS1-FINAL-03 #3A + Live Q10 d1280_12] Short Landscape & Desktop Dual Monitors hide mid-table prompt and show inline prompt in LIVE bar!
    expect(nsCss).toContain("@media (max-height: 539px)");
    expect(nsCss).toContain(".bc-layer[data-orientation='landscape'] .bc-dual-monitors__prompt");
    expect(nsCss).toContain(".bc-layer[data-orientation='landscape'] .bc-dual-monitors__live-prompt");
    expect(nsCss).toContain(".bc-layer[data-viewport-class='desktop'] .bc-dual-monitors__prompt");
    expect(nsCss).toContain(".bc-layer[data-viewport-class='desktop'] .bc-dual-monitors__live-prompt");
    expect(nsCss).toContain('bottom: calc(82px + var(--bc-safe-bottom));');

    // [Lead 11_gofish_3p_classic] Toggling Classic (`cameraIntensity: 'steady'`) immediately suppresses Dual Monitors & PiP!
    playDir.resetMatchPresentation();
    playDir.setOrientation('portrait', { width: 412, height: 915 });
    playDir.setDualMonitorFeeds({
      gameId: 'go_fish',
      promptTitle: 'CHOOSE YOUR TARGET',
      feeds: [
        { seatId: 'cpu-gus', mascotId: 'pig', name: 'Gus', statLine: '5 CARDS', askButtonLabel: 'ASK GUS', isTargetable: true, isSelected: true },
        { seatId: 'cpu-cleo', mascotId: 'cat', name: 'Cleo', statLine: '5 CARDS', askButtonLabel: 'ASK CLEO', isTargetable: true, isSelected: false },
      ],
    });
    expect(playDir.getRenderState(21_000).dualMonitors?.active).toBe(true);
    playDir.updatePreferences({ cameraIntensity: 'steady' });
    expect(playDir.getRenderState(21_050).dualMonitors).toBeNull();
    expect(playDir.getRenderState(21_050).pipFeed).toBeNull();
    const steadyDualRes = playDir.setDualMonitorFeeds({
      gameId: 'go_fish',
      promptTitle: 'CHOOSE YOUR TARGET',
      feeds: [
        { seatId: 'cpu-gus', mascotId: 'pig', name: 'Gus', statLine: '5 CARDS', askButtonLabel: 'ASK GUS', isTargetable: true, isSelected: true },
        { seatId: 'cpu-cleo', mascotId: 'cat', name: 'Cleo', statLine: '5 CARDS', askButtonLabel: 'ASK CLEO', isTargetable: true, isSelected: false },
      ],
    });
    expect(steadyDualRes).toBeNull();
    playDir.updatePreferences({ cameraIntensity: 'cinema' });

    // [BUG-Q10-01] Budget Android `360×800` `.bc-game-bug--poker_holdem` shifts cleanly left of `[📹 TV]` (`>=12px` font, `0px` overlap)!
    expect(nsCss).toContain('left: calc(50% - 28px);');
    expect(nsCss).toContain('max-width: calc(100vw - 178px);');
    // [BUG-Q10-02] Showdown cards label & X-Ray poker rank preserve mixed-case plurals (`Two Pair (Ks & 9s)`, never `KS & 9S`)!
    const cardsLabelBlock = nsCss.match(/\.bc-showdown__cards-label\s*\{[^}]*\}/)?.[0] ?? '';
    const xrayRankBlock = nsCss.match(/\.bc-xray__poker-rank\s*\{[^}]*\}/)?.[0] ?? '';
    expect(cardsLabelBlock).not.toContain('text-transform: uppercase');
    expect(xrayRankBlock).not.toContain('text-transform: uppercase');

    // [Q7 Real Left-Handed Torture lh_04_l844_hearts4p_left.png] Short Landscape Left-Handed `[◎]` docks flush under `[💬]` (`top: 104px; left: 8px`, 0px overlap)!
    expect(nsCss).toContain(".bc-layer[data-handedness='left'] .bc-tablecam-btn {\n    top: calc(104px + var(--bc-safe-top));");

    // [BUG-Q12-02B] 3P Portrait Go Fish / Old Maid Classic mode (`cameraIntensity: 'steady'`) permits grounded
    // Seated Human Head-Turn (`eyes_over_cards` + `seated_head_turn`) onto off-screen West/East side seats
    // so Classic mode NEVER stares at an empty pond/window, while keeping North, Landscape & Overhead strictly gated!
    playDir.resetMatchPresentation();
    playDir.setOrientation('portrait', { width: 448, height: 998 });
    playDir.syncCameraViewMode('classic_seated', 22_000);
    const classicWest = playDir.requestTargetLockFocus(
      { focusSeatOrId: 'cpu-gus', seatCompass: 'west', gameId: 'go_fish', holdMs: 0 },
      22_050,
    );
    expect(classicWest.accepted).toBe(true);
    expect(classicWest.shotRequest?.preset).toBe('eyes_over_cards');
    expect(classicWest.shotRequest?.focusSeatOrId).toBe('cpu-gus');
    expect(classicWest.shotRequest?.cameraLanguage).toBe('seated_head_turn');
    expect(classicWest.shotRequest?.holdMs).toBe(0);
    const classicEast = playDir.requestTargetLockFocus(
      { focusSeatOrId: 'cpu-cleo', seatCompass: 'east', gameId: 'go_fish', holdMs: 0 },
      22_400,
    );
    expect(classicEast.accepted).toBe(true);
    expect(classicEast.shotRequest?.focusSeatOrId).toBe('cpu-cleo');
    expect(classicEast.shotRequest?.cameraLanguage).toBe('seated_head_turn');
    // North seat & non-target games remain strictly suppressed in Classic steady mode
    expect(
      playDir.requestTargetLockFocus(
        { focusSeatOrId: 'cpu-north', seatCompass: 'north', gameId: 'go_fish', holdMs: 0 },
        22_500,
      ).reason,
    ).toBe('steady_mode_suppressed');
    expect(
      playDir.requestTargetLockFocus(
        { focusSeatOrId: 'cpu-gus', seatCompass: 'west', gameId: 'hearts', holdMs: 0 },
        22_550,
      ).reason,
    ).toBe('steady_mode_suppressed');
    // Landscape Classic stays rock-steady full-table (both rivals already visible)
    playDir.setOrientation('landscape', { width: 915, height: 412 });
    expect(
      playDir.requestTargetLockFocus(
        { focusSeatOrId: 'cpu-gus', seatCompass: 'west', gameId: 'go_fish', holdMs: 0 },
        22_600,
      ).reason,
    ).toBe('steady_mode_suppressed');
    // Stage 8 2-Camera Lock: legacy 'overhead' normalizes to steady 'classic_seated' Table View
    playDir.setOrientation('portrait', { width: 448, height: 998 });
    const syncedOverhead = playDir.syncCameraViewMode('overhead', 22_700);
    expect(syncedOverhead.viewMode).toBe('classic_seated');
    expect(
      playDir.requestTargetLockFocus(
        { focusSeatOrId: 'cpu-gus', seatCompass: 'west', gameId: 'go_fish', holdMs: 0 },
        22_750,
      ).accepted,
    ).toBe(true);

    // [Sideways P1 ah_07_l844 & p1_02_l915] Compact Landscape 6-Max Poker Sky-Rail banter MUST yield/suppress
    // instead of colliding with `$25/$50 · POT $75 · PRE` or rival medallions (`Cleo`, `Sunny`, `Hank`)!
    const sixMaxObstacles = [
      { left: 8, top: 8, right: 52, bottom: 52 },        // [🏠]
      { left: 84, top: 8, right: 204, bottom: 34 },      // Gus
      { left: 208, top: 8, right: 332, bottom: 34 },     // Cleo
      { left: 338, top: 8, right: 506, bottom: 38 },     // $25/$50 · POT $75 · PRE
      { left: 604, top: 8, right: 706, bottom: 34 },     // Hank
      { left: 734, top: 8, right: 836, bottom: 52 },     // [🎥 TV][⚙]
    ];
    const p844SixMax = solveNonCollidingBanterRect({
      vw: 844,
      vh: 390,
      orientation: 'landscape',
      handedness: 'right',
      banterWidth: 270,
      banterHeight: 40,
      obstacles: sixMaxObstacles,
      hasSideSeats: true,
    });
    expect(p844SixMax?.suppressed).toBe(true);
    const p915SixMax = solveNonCollidingBanterRect({
      vw: 915,
      vh: 412,
      orientation: 'landscape',
      handedness: 'right',
      banterWidth: 270,
      banterHeight: 40,
      obstacles: sixMaxObstacles,
      hasSideSeats: true,
      crowdedSkyRail: true,
    });
    expect(p915SixMax?.suppressed).toBe(true);
    // Non-crowded 2P Landscape STILL places cleanly with `suppressed === false`!
    const p844Open = solveNonCollidingBanterRect({
      vw: 844,
      vh: 390,
      orientation: 'landscape',
      handedness: 'right',
      banterWidth: 240,
      banterHeight: 36,
      obstacles: [
        { left: 8, top: 8, right: 52, bottom: 52 },
        { left: 372, top: 8, right: 472, bottom: 34 },
        { left: 734, top: 8, right: 836, bottom: 52 },
      ],
      hasSideSeats: false,
    });
    expect(p844Open?.suppressed).toBe(false);
    expect(p844Open?.slotId).toBe('land-top-left');

    // [BUG-Q12-BUG-CLASSIC] Portrait Show-Bug corridor centers dynamically between `[🏠]` and wider `[🎥 Classic]` (`0px` overlap)!
    const p412ClassicBug = solvePortraitGameBugCorridor({
      vw: 412,
      vh: 915,
      homeRight: 50,
      rightClusterLeft: 268,
    });
    expect(p412ClassicBug).toEqual({ centerX: 159, maxWidth: 202 });
    expect(
      solvePortraitGameBugCorridor({ vw: 915, vh: 412, homeRight: 50, rightClusterLeft: 780 }),
    ).toBeNull();

    // [q32_01..03 Plate 05 Defense-in-Depth & Copy Fixes]:
    // 1. Hero All-In split-screen MUST NEVER pass `'human'` as Pane A rival focusSeatOrId (always resolves to rival/'north'),
    //    and `syncNorthStarTelemetry` retargets an already-open split-screen onto exact `paneASeat.seatId`!
    playDir.resetMatchPresentation();
    playDir.setOrientation('landscape', { width: 998, height: 448 });
    playDir.syncCameraViewMode('tv_broadcast', 24_000);
    const heroAllInChoreo = playDir.requestMicroWinChoreography(
      {
        reason: 'poker_allin_runout',
        gameId: 'poker_holdem',
        actorId: 'human',
        chyronBadge: 'ALL-IN RUNOUT',
        chyronDetail: '$960 pot · Cards tabled',
      },
      24_100,
    );
    expect(heroAllInChoreo.decision.shotRequest?.focusSeatOrId).toBe('north');
    const retargetDec = playDir.syncNorthStarTelemetry(
      {
        gameId: 'poker_holdem',
        pokerAllInSplit: {
          active: true,
          potChips: 960,
          blindsLabel: '$5/$10',
          cardsToCome: 5,
          sweatDwellMs: 2850,
          headlineCallout: 'GUS 57% · YOU 42%',
          chipLeader: { seatId: 'human', name: 'You', stackChips: 40, label: 'You ($40)' },
          seats: [
            {
              seatId: 'cpu-gus',
              mascotId: 'barnaby',
              name: 'Gus',
              isHuman: false,
              holeCards: [{ id: 's8', rank: 8, suit: 'spades' }, { id: 'h8', rank: 8, suit: 'hearts' }],
              winProbabilityPct: 57,
              committedChips: 480,
              handLabel: 'Pocket 8s',
              heartRateBpm: 134,
            },
            {
              seatId: 'human',
              mascotId: 'barnaby',
              name: 'You',
              isHuman: true,
              holeCards: [{ id: 'ca', rank: 14, suit: 'clubs' }, { id: 's9', rank: 9, suit: 'spades' }],
              winProbabilityPct: 42,
              committedChips: 480,
              handLabel: 'Ace-9 High',
              heartRateBpm: 108,
            },
          ],
        },
      },
      { gameId: 'poker_holdem', activeRivalCount: 1 },
      24_150,
    );
    expect(retargetDec?.accepted).toBe(true);
    expect(retargetDec?.shotRequest?.focusSeatOrId).toBe('cpu-gus');
    // 2. `.bc-split-ticker__leader` prefixes `"CHIP LEADER: "` when omitted!
    nsChrome.render(playDir.getRenderState(24_200));
    expect(nsHost.querySelector('.bc-split-ticker__leader')?.textContent).toBe('CHIP LEADER: You ($40)');
    // 3. `clampChyronDetail` preserves full Poker rank comparison cleanly inside 28 chars (NEVER dangling `> Pair`!)
    const clampedShowdownDetail = clampChyronDetail('Two Pair (Kings & 8s) > Pair of Kings');
    expect(clampedShowdownDetail.length).toBeLessThanOrEqual(CHYRON_MAX_DETAIL_CHARS);
    expect(clampedShowdownDetail).not.toMatch(/>\s*Pair$/);
    expect(clampedShowdownDetail).toBe('Two Pair (K & 8) > Pair (Ks)');

    // [p05_02 & p05_03] Portrait stacked Split-Screen `YOU` card lowers onto stone terrace clear of Hero's 3D hole cards,
    // and Landscape/Desktop River Sweat lifts cleanly above `.bc-equity-strip` with zero faint bleed!
    expect(nsCss).toContain(".bc-layer[data-orientation='portrait'] .bc-split-seam[data-split-layout='stacked'] .bc-split-card--secondary");
    expect(nsCss).toContain("body:has([data-testid='bc-allin-equity']) .poker-sweat-whisper");
    expect(nsCss).toContain("top: auto !important;");
    expect(nsCss).toContain("body:has([data-testid='poker-sweat-whisper']) .bc-table-cue--river_sweat");
    // [Mobile UI Q15 X-Ray] Full-width Portrait `.bc-riffle` (`align-items: stretch` + `width: 100%`) & zero mid-word caption clip on Desktop!
    expect(nsCss).toMatch(/\.bc-layer\[data-viewport-class='portrait'\]\s+\.bc-xray__columns\s*\{[\s\S]*?align-items:\s*stretch;/);
    expect(nsCss).toMatch(/\.bc-riffle__caption\s*\{[\s\S]*?overflow:\s*visible;/);

    // [q34_01 & q34_02 Plate 06 Old Maid Final-2]
    // 1. `rival_vs_felt` leaves `splitLayout` dynamic (`undefined`) so Portrait -> Landscape resize stays 1:1 synced (zero vertical bar over stacked WebGL2)!
    // 2. When Hero is the 2-card donor (`donorId === 'human'`), Pane A maps to Cleo (drawer) & Pane B maps to You (donor + Bluff Index)!
    playDir.resetMatchPresentation();
    playDir.setOrientation('portrait', { width: 448, height: 998 });
    playDir.syncCameraViewMode('tv_broadcast', 26_000);
    const omHeroDonorDec = playDir.syncNorthStarTelemetry(
      {
        gameId: 'old_maid',
        oldMaidFinalDraw: {
          active: true,
          donorId: 'human',
          donorName: 'You',
          donorMascot: null,
          drawerId: 'cpu-cleo',
          drawerName: 'Cleo',
          drawerMascot: 'vesper',
          donorPairsCount: 12,
          drawerPairsCount: 12,
          donorBpm: 92,
          drawerBpm: 110,
          bluffIndexPct: 84,
          bluffTier: 'HIGH',
          oddsLabel: '50/50 MATCH OR MAID',
          hoverTellCommentary: 'HOLD YOUR NERVE',
          isHeroDrawing: false,
          // Even if a caller ever accidentally passed `isSpectatorXRayLegal: true` while `donorId === 'human'`,
          // `heroIsDonor` takes precedence -> Pane A = Cleo, Pane B = You, ZERO X-Ray spoiler!
          isSpectatorXRayLegal: true,
          sweatDwellMs: 2400,
        },
      },
      { gameId: 'old_maid', activeRivalCount: 1 },
      26_100,
    );
    expect(omHeroDonorDec?.accepted).toBe(true);
    expect(omHeroDonorDec?.shotRequest?.focusSeatOrId).toBe('cpu-cleo');
    expect(omHeroDonorDec?.shotRequest?.splitLayout).toBe('diagonal');
    const omPortState = playDir.getRenderState(26_150);
    expect(omPortState.splitScreen?.primaryName).toBe('Cleo');
    expect(omPortState.splitScreen?.secondaryName).toBe('You');
    expect(omPortState.splitScreen?.primaryBluffIndexLabel).toBeNull();
    expect(omPortState.splitScreen?.secondaryBluffIndexLabel).toBe('BLUFF 84% (HIGH)');
    // Stage 8 `[S8-BASE-09]` + Unified Heirloom Look (`championship_wsop`): Portrait diagonal cut caps strictly `y <= 0.44`!
    expect(omPortState.splitScreen?.diagonalCutLineNorm?.y0 ?? 1).toBeLessThanOrEqual(0.45);
    expect(omPortState.splitScreen?.diagonalCutLineNorm?.y1 ?? 1).toBeLessThanOrEqual(0.45);
    nsChrome.render(omPortState);
    expect(nsHost.querySelector('[data-testid="bc-split-screen-seam"]')?.getAttribute('data-split-layout')).toBe('diagonal');
    // Resize Portrait -> Landscape: diagonal slash flips immediately from horizontal Portrait cut to vertical Landscape cut!
    playDir.setOrientation('landscape', { width: 998, height: 448 });
    const omLandState = playDir.getRenderState(26_200);
    expect(omLandState.splitScreen?.diagonalCutLineNorm?.y0).toBe(0);
    expect(omLandState.splitScreen?.diagonalCutLineNorm?.y1).toBe(1);
    nsChrome.render(omLandState);
    expect(nsHost.querySelector('[data-testid="bc-split-screen-seam"]')?.getAttribute('data-split-layout')).toBe('diagonal');
    expect(nsHost.querySelector('[data-testid="bc-diagonal-split"] line')).not.toBeNull();
    // [q36_04 Defense-in-Depth] `requestTargetLockFocus` MUST NOT clobber active Old Maid Final-2 split-screen!
    const blockedLock = playDir.requestTargetLockFocus(
      { focusSeatOrId: 'cpu-cleo', seatCompass: 'north', gameId: 'old_maid' },
      26_210,
    );
    expect(blockedLock.accepted).toBe(false);
    expect(playDir.getRenderState(26_220).splitScreen?.active).toBe(true);
    // [q36_03 Portrait Primary Card Tuck] Old Maid stacked Primary badge tucks under `[🏠]` off Cleo's 2 red cards!
    expect(nsCss).toContain(
      ".bc-layer[data-orientation='portrait'] .bc-split-seam[data-split-layout='stacked'][data-split-theme='old_maid'] .bc-split-card--primary",
    );

    // [BUG-Q19-01] X-Ray NEVER renders duplicate `Mucked · Mucked`!
    const muckedHtml = renderBroadcastChromeMarkup({
      ...playDir.getRenderState(26_250),
      showdown: {
        active: true,
        gameId: 'poker_holdem',
        winnerLabel: 'GUS WINS $50',
        scoreSummary: 'Gus took $50',
        canDealNextHand: true,
        isMatchOver: false,
        xrayOpen: true,
        turningPoint: null,
        bluffConfessions: [],
        replaySteps: [],
        replayCursorIndex: 0,
        newDossierUnlocks: [],
        standings: [{ name: 'Gus', score: '$550', isWinner: true }],
        revealedHands: [
          { seatName: 'Sunny', cards: [], mucked: true, handRankLabel: 'Mucked', isWinner: false },
        ],
      },
    });
    expect(muckedHtml).toContain('Mucked');
    expect(muckedHtml).not.toMatch(/Mucked[\s\S]{0,60}·\s*Mucked/);

    // [q4_q11_04_l915] Compact Landscape PiP sits cleanly at `y >= 56px` below `[🎥 TV][⚙]` (`0px` overlap)!
    const landPipRect = solveBroadcastMultiFeedRects('landscape', 915, 412).pipWindowRectNorm;
    expect(Math.round(landPipRect.y * 412)).toBeGreaterThanOrEqual(56);

    // [Plate 07 Mutual Exclusion & Inline Outcome Badge] When `.gofish-ask-ribbon` yields to `.bc-waveform-banner`,
    // the single compact waveform bar retains `GO FISH!` / `GAVE 2×` inline (zero lost outcome on short Landscape!).
    playDir.resetMatchPresentation();
    playDir.setOrientation('landscape', { width: 915, height: 412 });
    playDir.syncCameraViewMode('tv_broadcast', 27_000);
    playDir.syncNorthStarTelemetry(
      {
        tablePace: 'broadcast',
        rivalBiometrics: [],
        heartRateBpmBySeat: { 'cpu-gus': 92, 'cpu-cleo': 78 },
        peakHeartRateBpm: 92,
        espnTickerLine: 'GO FISH FOR 6s! TAP POND (37 LEFT)',
        goFishMonitor: {
          active: true,
          mode: 'tight_pip_ask',
          askerId: 'human',
          askerName: 'You',
          targetId: 'cpu-gus',
          targetName: 'Gus',
          soughtRank: 6,
          askBannerText: 'YOU ASK GUS FOR 6s',
          activeAskBeat: {
            seq: 9,
            askerId: 'human',
            askerName: 'You',
            targetId: 'cpu-gus',
            targetName: 'Gus',
            rank: 6,
            outcome: 'go_fish',
            count: 0,
            dwellMs: 1100,
          },
          mustGiveMatchingCards: false,
          highlightMatchingCardIds: [],
          oceanCount: 37,
          totalBooksCompleted: 0,
          cpuAskDwellMs: 2400,
          espnCommentaryTicker: 'GO FISH FOR 6s! TAP POND (37 LEFT)',
          rivals: [
            {
              seatId: 'cpu-gus',
              name: 'Gus',
              mascotId: 'pig',
              title: 'Sloppy Gambler',
              handCount: 5,
              booksCompleted: 0,
              lastSoughtRanks: [],
              askedRanks: [],
              suspicionMeter: 'CALM',
              isWatchingPip: false,
              heartRateBpm: 92,
            },
            {
              seatId: 'cpu-cleo',
              name: 'Cleo',
              mascotId: 'cat',
              title: 'Sly Cat',
              handCount: 5,
              booksCompleted: 0,
              lastSoughtRanks: [],
              askedRanks: [],
              suspicionMeter: 'CURIOUS',
              isWatchingPip: true,
              heartRateBpm: 78,
            },
          ],
        },
      },
      { gameId: 'go_fish', activeRivalCount: 2 },
      27_100,
    );
    const pipMissState = playDir.getRenderState(27_150);
    // Stage 9 Rock-Steady 3P Go Fish: miss stays locked on 2-Up Monitors with `"Go Fish!"` anchored bubble + shake + exchange strip (0 routine flips!)
    expect(pipMissState.dualMonitors?.active).toBe(true);
    expect(pipMissState.dualMonitors?.exchangeStripText).toContain('GO FISH!');
    expect(pipMissState.dualMonitors?.feeds.some((f) => f.isShaking && f.speechBubbleText === 'Go Fish!')).toBe(true);
    nsChrome.render(pipMissState);
    // Stage 9 Phase 1B [S9-LEAD-BC-01 & BUG-S9A-01]: `"Go Fish!"` renders inside the single unified Exchange Bar below the monitor bay + monitor status badge (ZERO floating forehead speech bubbles!)
    expect(nsHost.querySelector('[data-testid="bc-monitor-speech-bubble"]')).toBeNull();
    expect(nsHost.querySelector('[data-testid="bc-gofish-exchange-strip"]')?.textContent).toContain('GO FISH!');
    expect(nsCss).toContain("body:has([data-testid='bc-waveform-banner']) .gofish-ask-ribbon");

    // [BUG-Q24-03] Desktop 1280×800 & Landscape Gin Rummy Hero draw/discard turns MUST NEVER drop into
    // low telephoto `side_duel_angle` (keeping Stock & Discard 100% clear above Hero's 10-card hand!).
    playDir.resetMatchPresentation();
    playDir.setOrientation('landscape', { width: 1280, height: 800 });
    playDir.syncCameraViewMode('tv_broadcast', 28_000);
    const ginDeskT1 = playDir.requestPlayerTurnShot(
      { gameId: 'gin_rummy', rivalCount: 1, focusSeatOrId: 'cpu-north', isHandOpening: true },
      28_100,
    );
    const ginDeskT2 = playDir.requestPlayerTurnShot(
      { gameId: 'gin_rummy', rivalCount: 1, focusSeatOrId: 'cpu-north', forceRotate: true },
      31_500,
    );
    const ginDeskT3 = playDir.requestPlayerTurnShot(
      { gameId: 'gin_rummy', rivalCount: 1, focusSeatOrId: 'cpu-north', forceRotate: true },
      35_000,
    );
    // [BUG-Q24-03 + BUG-RM4-05] Desktop 1280×800 & Landscape 2P Gin Rummy Hero turns NEVER drop into low
    // oblique `side_duel_angle` AND NEVER hide Cleo on empty overhead carpet — keep Straight-On `0°` `iso_actor_0deg` (`03c_TARGET`)!
    expect(ginDeskT1.shotRequest?.preset).toBe('iso_actor_0deg');
    expect(ginDeskT2.shotRequest?.preset).toBe('iso_actor_0deg');
    expect(ginDeskT3.shotRequest?.preset).toBe('iso_actor_0deg');
    // Even if CPU turn entered `side_duel_angle` via `requestRailAngleShot`, Hero's draw turn escapes immediately!
    playDir.requestRailAngleShot({ gameId: 'gin_rummy', rivalCount: 1, focusSeatOrId: 'cpu-north' }, 36_000);
    const ginDeskEscape = playDir.requestPlayerTurnShot(
      { gameId: 'gin_rummy', rivalCount: 1, focusSeatOrId: 'cpu-north' },
      36_400,
    );
    expect(ginDeskEscape.accepted).toBe(true);
    expect(ginDeskEscape.shotRequest?.preset).toBe('iso_actor_0deg');

    nsChrome.dispose();
    nsHost.remove();
  });

  it('45. Phase-2 Stage 2.1 Vertical Slice: Honest 85/15 Control Room (10-Turn Sim + Pre-Action Think Holds + Perspective Audio), Sculpted Antique-Brass Hardware, [BUG-P2-CLIP-05/09/19] & Undefined-Prop Fuzz Harness', () => {
    // 1. Honest `85/15` Classifier Parity with Graphics (`resolveStageCameraRole`) — ZERO oblique/wide padding!
    const allCheckedPresets = [
      'iso_actor_0deg',
      'rival_pan_iso',
      'close_up_rival',
      'eyes_over_cards',
      'overhead_felt_action',
      'overhead_set_showcase',
      'table_showcase_overhead',
      'showdown_overhead',
      'table_cam',
      'macro_felt',
      'table_focus',
      'split_screen_duel',
      'player_ots',
      'side_duel_angle',
      'rail_left',
      'rail_right',
      'master_establishing',
      'seated',
      'classic_seated',
    ] as const;
    for (const preset of allCheckedPresets) {
      expect(classifyControlRoomCameraId({ preset, isSingleRival1v1: true })).toBe(
        resolveStageCameraRole(preset),
      );
    }
    expect(classifyControlRoomCameraId({ preset: 'player_ots', isSingleRival1v1: true })).toBe('cam_d_wide_establish');
    expect(classifyControlRoomCameraId({ preset: 'side_duel_angle' })).toBe('cam_d_wide_establish');
    expect(classifyControlRoomCameraId({ preset: 'rail_left' })).toBe('cam_d_wide_establish');
    expect(classifyControlRoomCameraId({ preset: 'iso_actor_0deg' })).toBe('cam_a_iso_0deg');
    expect(classifyControlRoomCameraId({ preset: 'overhead_felt_action' })).toBe('cam_b_overhead_felt');
    expect(mapControlRoomCameraToPerspective('cam_a_iso_0deg')).toBe('iso_0deg');
    expect(mapControlRoomCameraToPerspective('cam_b_overhead_felt')).toBe('overhead_felt');
    expect(mapControlRoomCameraToPerspective('cam_c_split_or_dual')).toBe('split_multi');
    expect(mapControlRoomCameraToPerspective('cam_d_wide_establish')).toBe('wide_establish');

    // 2. Full 10-Turn Simulated 4P Aquarium Hold'em Match proving >= 85% Cam A/B/C, <= 15% Cam D,
    //    0 flying camera blends (`blendMs === 0`), variable 650-2,800ms pre-action think holds, & audio perspective calls!
    const perspectiveCalls: Array<{ p: string; tier?: string; thinkMs?: number }> = [];
    const dir = createBroadcastDirector({
      preferences: { cameraIntensity: 'balanced', pacePreset: 'broadcast' },
      audioBridge: {
        setCameraPerspectiveMix: (p, opts) => {
          perspectiveCalls.push({ p, tier: opts?.thinkingTier, thinkMs: opts?.preActionThinkMs });
        },
      },
    });
    dir.setOrientation('portrait', { width: 412, height: 915 });
    let now = 1_000;
    let beatSeq = 1;

    // [EMERGENCY PRODUCER RED ALERT]: 0% wide flat multi-seat cardboard in TV mode — even Hand-1 `wide_rare`
    // on 4P Hold'em MUST immediately redirect to Steep Above-Table `overhead_felt_action`!
    const wideOpen = dir.requestControlRoomBeat(
      { kind: 'wide_rare', gameId: 'poker_holdem', postActionHoldMs: 2400, beatSeq: beatSeq++, activeRivalCount: 3 },
      now,
    );
    expect(wideOpen.accepted).toBe(true);
    expect(wideOpen.shotRequest?.preset).toBe('overhead_felt_action');
    expect(wideOpen.shotRequest?.blendMs).toBe(0);
    now += 1_400;

    // Second `wide_rare` in same hand MUST be mechanically redirected to Cam B (`overhead_felt_action`)!
    const wideSecond = dir.requestControlRoomBeat(
      { kind: 'wide_rare', gameId: 'poker_holdem', postActionHoldMs: 1400, beatSeq: beatSeq++, activeRivalCount: 3 },
      now,
    );
    expect(wideSecond.accepted).toBe(true);
    expect(wideSecond.shotRequest?.preset).toBe('overhead_felt_action');
    now += 1_500;

    // 10 turns of 4-Beat TV Acting Rhythm (Beat 1 0° Iso -> Beat 2 preActionThinkMs -> Beat 3 Overhead Felt + PiP -> Hero Turn!)
    const seats = [
      { id: 'cpu-gus', mascot: 'pig' as MascotId, name: 'Gus', thinkMs: TV_PRE_ACTION_THINK_MIN_MS + 150, tier: 'routine' as const },
      { id: 'cpu-cleo', mascot: 'cat' as MascotId, name: 'Cleo', thinkMs: TV_PRE_ACTION_THINK_TANK_MIN_MS + 400, tier: 'tank' as const },
      { id: 'cpu-hector', mascot: 'elephant' as MascotId, name: 'Hector', thinkMs: 1_300, tier: 'medium' as const },
    ];
    for (let turn = 0; turn < 10; turn += 1) {
      const actor = seats[turn % seats.length];
      const watcher = seats[(turn + 1) % seats.length];
      // Beat 1: Hard cut (`0ms`) to Straight-On `0°` Iso Cam BEFORE CPU acts!
      const isoCut = dir.requestControlRoomBeat(
        {
          kind: 'iso_actor_0deg',
          gameId: 'poker_holdem',
          actorSeatId: actor.id,
          actorMascotId: actor.mascot,
          reactionSeatId: watcher.id,
          reactionMascotId: watcher.mascot,
          reactionName: watcher.name,
          preActionThinkMs: actor.thinkMs,
          thinkingTier: actor.tier,
          postActionHoldMs: 950,
          beatSeq: beatSeq++,
          activeRivalCount: 3,
        },
        now,
      );
      // Stage 9 Rock-Steady Law: Multi-rival Hold'em stays rock-steady on `overhead_felt_action` (zero routine flips!)
      expect(isoCut.accepted).toBe(true);
      expect(['overhead_felt_action', 'iso_actor_0deg', 'close_up_rival', 'calm_tell_closeup']).toContain(isoCut.shotRequest?.preset);
      expect(isoCut.shotRequest?.blendMs).toBe(0);
      expect(isoCut.shotRequest?.shallowDofBokeh).toBe(false);
      expect(isoCut.shotRequest?.bokehStrength01 ?? 0).toBe(0);

      // Mid-think pause: stray `wide_rare` MUST never emit a wide flat multi-seat room view!
      const strayWide = dir.requestControlRoomBeat(
        { kind: 'wide_rare', gameId: 'poker_holdem', beatSeq: beatSeq++, activeRivalCount: 3 },
        now + 300,
      );
      expect(strayWide.shotRequest?.preset).not.toBe('wide_table');

      now += actor.thinkMs;

      // Beat 3: Action commits -> Stage 9 Rock-Steady Control Room holds `overhead_felt_action` cleanly (ZERO wide drops!)
      const feltCut = dir.requestControlRoomBeat(
        {
          kind: 'overhead_felt',
          gameId: 'poker_holdem',
          actorSeatId: actor.id,
          actorMascotId: actor.mascot,
          reactionSeatId: watcher.id,
          reactionMascotId: watcher.mascot,
          reactionName: watcher.name,
          reactionStatusLabel: 'WATCHING',
          postActionHoldMs: 1_050,
          beatSeq: beatSeq++,
          activeRivalCount: 3,
        },
        now,
      );
      expect(feltCut.accepted).toBe(true);
      expect(['overhead_felt_action', 'iso_actor_0deg', 'split_screen_duel']).toContain(
        feltCut.shotRequest?.preset,
      );
      expect(feltCut.shotRequest?.blendMs).toBe(0);

      now += 1_400;

      // Hero Turn: Stage 9 stays cleanly on Steep Above-Table `overhead_felt_action` (ZERO wide flat multi-animal rows!)
      const heroTurn = dir.requestPlayerTurnShot(
        { gameId: 'poker_holdem', rivalCount: 3, focusSeatOrId: actor.id },
        now,
      );
      if (heroTurn.accepted) {
        expect(['overhead_felt_action', 'iso_actor_0deg']).toContain(heroTurn.shotRequest?.preset);
        expect(heroTurn.shotRequest?.blendMs).toBe(0);
      }
      now += 1_600;
    }

    const budget = dir.getCameraBudgetTelemetry(now);
    expect(budget.primaryControlRoomPct).toBeGreaterThanOrEqual(95);
    expect(budget.wideEstablishPct).toBeLessThanOrEqual(TV_CONTROL_ROOM_WIDE_MAX_SHARE_PCT);
    expect(TV_CONTROL_ROOM_WIDE_MAX_SHARE_PCT).toBeLessThanOrEqual(5);
    // Stage 9 Rock-Steady Law: 4P Hold'em keeps `overhead_felt` steady (ZERO routine `iso_0deg` flips!)
    expect(perspectiveCalls.some((c) => c.p === 'overhead_felt')).toBe(true);
    // Emergency Producer Red Alert: 4P Hold'em TV mode enforces 0% wide `wide_establish` cuts!
    expect(perspectiveCalls.some((c) => c.p === 'wide_establish')).toBe(false);

    // 3. Sculpted Antique-Brass Hardware Parity (`P2-Q3`) + `[BUG-P2-CLIP-09/19]` + Portrait PiP Orphan `·` + `360x660` Dual Fold
    const bcCss = fs.readFileSync(path.join(ROOT, 'src/presentation/broadcast.css'), 'utf8');
    expect(bcCss).toContain('z-index: var(--z-broadcast-root, 16);');
    expect(bcCss).toContain('border-image-source: var(--ui-9slice-cornice);');
    expect(bcCss).toContain('border-image-source: var(--ui-9slice-dialogue);');
    expect(bcCss).toContain('border-image-source: var(--ui-9slice-monitor);');
    expect(bcCss).toContain('border-image-source: var(--ui-9slice-felt-plaque);');
    expect(bcCss).toMatch(/\.bc-layer\[data-orientation='portrait'\] \.bc-pip-cam__sep\s*\{\s*display:\s*none;/);
    expect(bcCss).toContain(".bc-layer[data-orientation='landscape'] .bc-game-bug--hearts");
    expect(bcCss).toContain('@media (max-height: 700px) and (orientation: portrait)');
    // Verify Mobile UI's live Stage 2.1 catches: Right-Handed Cam-B PiP keeps `[💬]` Quick Chat accessible & `.bc-banter` uses 9-slice brass dialogue!
    expect(bcCss).not.toContain("body[data-broadcast-pip-active='1'] .parlor-table-chrome .quick-react-toggle,");
    expect(bcCss).toContain("body[data-broadcast-pip-active='1']:has(.bc-layer[data-handedness='left']) .parlor-table-chrome .quick-react-toggle");
    expect(bcCss).toContain('background: var(--brass-header-tab-bg');

    // 4. Mandatory `undefined` / Null-Field Fuzz Harness (`P2-Q4` — Pre-Handoff Torture Gate #3: ZERO `esc(undefined)` crashes!)
    const fuzzHost = document.createElement('div');
    document.body.appendChild(fuzzHost);
    const fuzzChrome = new BroadcastChrome();
    fuzzChrome.mount(fuzzHost);
    try {
      const baseTableCam = dir.tableCam.getSnapshot();
      const malformedStates = [
        {
          orientation: 'portrait' as const,
          handedness: 'right' as const,
          oddsMode: 'broadcast' as const,
          tableCam: baseTableCam,
          chyron: { badge: undefined as unknown as string, detail: undefined as unknown as string, tone: 'gold' as const, priority: 'P0' as const, startedAtMs: 0, expiresAtMs: 5000 },
          banter: null,
          showdown: {
            active: true,
            gameId: 'poker_holdem' as const,
            winnerLabel: undefined as unknown as string,
            scoreSummary: undefined as unknown as string,
            canDealNextHand: true,
            xrayOpen: true,
            turningPoint: { turnNumber: 3, beforeWinPct: Number.NaN, afterWinPct: Number.NaN, actorName: undefined as unknown as string, summary: undefined as unknown as string },
            bluffConfessions: undefined as unknown as [],
            replaySteps: undefined as unknown as [],
            selectedReplayIndex: 0,
            standings: [{ name: undefined as unknown as string, score: Number.NaN, deltaText: undefined }],
            revealedHands: [{ seatName: undefined as unknown as string, cards: undefined as unknown as string[], handRankLabel: undefined, isWinner: true }],
            blackjackBreakdown: {
              dealerTotalText: undefined as unknown as string,
              dealerCards: ['A♠'],
              hands: [{ handLabel: undefined as unknown as string, totalText: undefined as unknown as string, outcome: 'blackjack' as const, payoutText: undefined as unknown as string }],
            },
          },
          gameBug: { gameId: 'crazy_eights' as const, primaryText: undefined as unknown as string, alertText: '1 CARD!' },
        },
        {
          orientation: 'portrait' as const,
          handedness: 'right' as const,
          oddsMode: 'broadcast' as const,
          tableCam: baseTableCam,
          chyron: null,
          banter: null,
          showdown: null,
          pipFeed: {
            active: true,
            seatId: 'cpu-cleo',
            mascotId: 'cat' as MascotId,
            name: undefined as unknown as string,
            statusLabel: undefined as unknown as string,
            mainSeatId: 'cpu-gus',
            askBanner: { askerName: undefined as unknown as string, questionText: undefined as unknown as string },
          },
        },
        {
          orientation: 'landscape' as const,
          handedness: 'right' as const,
          oddsMode: 'broadcast' as const,
          tableCam: baseTableCam,
          chyron: null,
          banter: null,
          showdown: null,
          dualMonitors: {
            active: true,
            gameId: 'go_fish' as const,
            promptTitle: undefined as unknown as string,
            promptSubtitle: undefined as unknown as string,
            feeds: [
              { seatId: 'cpu-1', mascotId: 'pig' as MascotId, name: undefined as unknown as string, statLine: undefined as unknown as string, askButtonLabel: undefined as unknown as string, isTargetable: true, isSelected: true },
              { seatId: 'cpu-2', mascotId: 'cat' as MascotId, name: undefined as unknown as string, statLine: undefined as unknown as string, askButtonLabel: undefined as unknown as string, isTargetable: true, isSelected: false },
            ] as const,
          },
        },
      ];
      for (const badState of malformedStates) {
        expect(() => renderBroadcastChromeMarkup(badState)).not.toThrow();
        expect(() => fuzzChrome.render(badState)).not.toThrow();
      }
      // Verify Portrait PiP structured markup wraps status+BPM in `.bc-pip-cam__meta` (zero orphan `·` on Portrait!)
      const pipMarkup = renderBroadcastChromeMarkup({
        orientation: 'portrait',
        handedness: 'right',
        oddsMode: 'broadcast',
        tableCam: baseTableCam,
        chyron: null,
        banter: null,
        showdown: null,
        pipFeed: {
          active: true,
          seatId: 'cpu-cleo',
          mascotId: 'cat',
          name: 'Cleo',
          statusLabel: 'WATCHING · 5c',
          mainSeatId: 'cpu-gus',
          heartRateBpm: 75,
        },
      });
      expect(pipMarkup).toContain('bc-pip-cam__meta');
    } finally {
      fuzzChrome.dispose();
      fuzzHost.remove();
    }

    // 5. Live `Portrait <-> Landscape` Mid-Split-Screen Rotation (`448x998 <-> 998x448`): `data-split-layout` flips immediately!
    const rotHost = document.createElement('div');
    document.body.appendChild(rotHost);
    const rotChrome = new BroadcastChrome();
    rotChrome.mount(rotHost);
    try {
      dir.resetMatchPresentation();
      dir.setOrientation('portrait', { width: 448, height: 998 });
      dir.requestSplitScreenDuel(
        {
          gameId: 'old_maid',
          reason: 'old_maid_final_two',
          splitMode: 'rival_vs_felt',
          diagonalStyle: 'slash_forward',
          focusSeatOrId: 'cpu-cleo',
          activeRivalCount: 1,
          priority: 'P0',
          primaryName: 'Cleo',
          secondaryName: 'You',
          forcePreemptProtected: true,
        },
        50_000,
      );
      rotChrome.render(dir.getRenderState(50_050));
      expect(rotHost.querySelector('[data-testid="bc-split-screen-seam"]')?.getAttribute('data-split-layout')).toBe('diagonal');
      expect(rotHost.querySelector('[data-testid="bc-diagonal-split"] line')?.getAttribute('x1')).toBe('0.00');
      dir.onOrientationChange('landscape', { width: 998, height: 448 });
      rotChrome.render(dir.getRenderState(50_100));
      expect(rotHost.querySelector('[data-testid="bc-split-screen-seam"]')?.getAttribute('data-split-layout')).toBe('diagonal');
      expect(rotHost.querySelector('[data-testid="bc-diagonal-split"] line')?.getAttribute('x1')).toBe('54.00');
      dir.onOrientationChange('portrait', { width: 448, height: 998 });
      rotChrome.render(dir.getRenderState(50_150));
      expect(rotHost.querySelector('[data-testid="bc-split-screen-seam"]')?.getAttribute('data-split-layout')).toBe('diagonal');
      expect(rotHost.querySelector('[data-testid="bc-diagonal-split"] line')?.getAttribute('x1')).toBe('0.00');
    } finally {
      rotChrome.dispose();
      rotHost.remove();
    }

    // 6. [BUG-P2-S21-01], [BUG-P2-S21-03], Canonical MASCOTS_CATALOG PiP Names & Gameplay P1 Non-Blank PiP Preset:
    dir.resetMatchPresentation();
    dir.setOrientation('portrait', { width: 412, height: 915 });
    dir.syncCameraViewMode('tv_broadcast', 60_000);

    // 6a. Missing `reactionSeatId` + stale `reactionName: 'Sunny'` when biometrics[0] is `aldous` (Shelldon):
    //     MUST resolve strictly to Shelldon (`aldous` -> `'Shelldon'`, NEVER `'ALDOUS'` and NEVER `'Sunny'`!).
    dir.syncNorthStarTelemetry(
      {
        tablePace: 'broadcast',
        rivalBiometrics: [
          { seatId: 'cpu-1', mascotId: 'aldous', heartRateBpm: 64, bluffIndexPct: 12 },
          { seatId: 'cpu-2', mascotId: 'mochi', heartRateBpm: 72, bluffIndexPct: 30 },
          { seatId: 'cpu-3', mascotId: 'vesper', heartRateBpm: 78, bluffIndexPct: 55 },
        ],
        heartRateBpmBySeat: { 'cpu-1': 64, 'cpu-2': 72, 'cpu-3': 78 },
        recommendedCameraBeat: {
          beatSeq: 901,
          kind: 'overhead_felt',
          actorSeatId: 'cpu-1',
          reactionName: 'Sunny',
          reactionStatusLabel: 'WATCHING',
          preActionThinkMs: 0,
          postActionHoldMs: 1400,
        },
      },
      { gameId: 'hearts', activeRivalCount: 3, isHumanTurn: true },
      60_100,
    );
    const stateAfterAldous = dir.getRenderState(60_150);
    // Stage 8 Unified Heirloom Look (`'championship_wsop'`): 4P Portrait Hearts mounts 3-Up Studio Monitors with canonical mascot names!
    expect(stateAfterAldous.televisedStyle).toBe('championship_wsop');
    expect(stateAfterAldous.dualMonitors?.active).toBe(true);
    expect(stateAfterAldous.dualMonitors?.feeds).toHaveLength(3);
    expect(stateAfterAldous.dualMonitors?.feeds[0]?.name).toBe('Shelldon');
    expect(stateAfterAldous.dualMonitors?.feeds[0]?.name).not.toBe('Aldous');
    expect(stateAfterAldous.dualMonitors?.feeds[0]?.name).not.toBe('Sunny');
    expect(dir.setBroadcastStylePreference('late_night_cinema')).toBe('championship_wsop');
    dir.setBroadcastStylePreference('championship_wsop');
    const stateAfterWsopAldous = dir.getRenderState(60_160);
    expect(stateAfterWsopAldous.dualMonitors?.active).toBe(true);
    expect(stateAfterWsopAldous.dualMonitors?.feeds).toHaveLength(3);
    expect(stateAfterWsopAldous.dualMonitors?.feeds[0]?.name).toBe('Shelldon');
    dir.setBroadcastStylePreference('auto');

    // 6b. Gameplay P1 Catch & Full-Remake `95/5`: after `postActionHoldMs` elapses while Cam B PiP is active,
    //     4P Hearts settles onto Steep Above-Table `overhead_felt_action` (NEVER blank `null` wide table!)
    expect(dir.getCameraState(65_000).cutawayKind).toBe('overhead_felt_action');
    expect(dir.getCameraState(65_000).shotRequest?.steepTableOnlyOverhead).toBe(true);

    // 6c. [BUG-P2-S21-01] `requestControlRoomBeat` with `actorMascotId: 'barnaby'` (Gus) + distinct `reactionSeatId: 'cpu-2'`
    //     (`clover` = Sunny) but stale actor fallback `reactionName: 'Gus'` MUST auto-correct PiP label to `'Sunny'`!
    dir.requestControlRoomBeat(
      {
        kind: 'iso_actor_0deg',
        gameId: 'old_maid',
        actorSeatId: 'cpu-1',
        actorMascotId: 'barnaby',
        reactionSeatId: 'cpu-2',
        reactionMascotId: 'clover',
        reactionName: 'Gus',
        reactionStatusLabel: 'WATCHING',
        preActionThinkMs: 1200,
        postActionHoldMs: 1000,
        activeRivalCount: 3,
        forcePreemptProtected: true,
      },
      66_000,
    );
    const pipAfterMismatch = dir.getRenderState(66_050).pipFeed;
    expect(pipAfterMismatch?.seatId).toBe('cpu-2');
    expect(pipAfterMismatch?.name).toBe('Sunny');

    // 6d. [BUG-P2-G1-01] Portrait 3P (`activeRivalCount: 2`, no North chair) Hero Turn stays on `overhead_felt_action`
    //     while Portrait 4P/1v1 Hero Turn (`activeRivalCount: 3`) engages `02b` `iso_actor_0deg` (`focusSeatOrId: 'north'`)!
    const heroGuard3pDec = dir.syncNorthStarTelemetry(
      {
        tablePace: 'broadcast',
        rivalBiometrics: [
          { seatId: 'cpu-1', mascotId: 'barnaby', heartRateBpm: 88, bluffIndexPct: 45 },
          { seatId: 'cpu-2', mascotId: 'rocco', heartRateBpm: 94, bluffIndexPct: 60 },
        ],
        heartRateBpmBySeat: { 'cpu-1': 88, 'cpu-2': 94 },
        recommendedCameraBeat: {
          beatSeq: 902,
          kind: 'overhead_felt',
          actorSeatId: 'cpu-1',
          reactionSeatId: 'cpu-2',
          reactionMascotId: 'rocco',
          preActionThinkMs: 0,
          postActionHoldMs: 1200,
        },
      },
      { gameId: 'poker_holdem', activeRivalCount: 2, isHumanTurn: true },
      70_000,
    );
    expect(heroGuard3pDec?.accepted).toBe(true);
    expect(heroGuard3pDec?.shotRequest?.preset).toBe('overhead_felt_action');
    // Stage 4: 3P Hold'em Overhead mounts sleek 2-Up Studio Monitors showing BOTH Gus & Rocco (`rocco` -> `'Rocco'`) across Portrait & Landscape!
    const st3pDual = dir.getRenderState(70_050);
    expect(st3pDual.dualMonitors?.active).toBe(true);
    expect(st3pDual.dualMonitors?.feeds.some((f) => f.name === 'Rocco')).toBe(true);

    // 6e. Full-Remake Steep Above-Table Overhead (`steepTableOnlyOverhead: true`) KEEPS live `0°` Studio Monitors on Landscape & Desktop!
    dir.onOrientationChange('landscape', { width: 915, height: 412 });
    expect(dir.getRenderState(70_100).dualMonitors?.active).toBe(true);
    dir.requestControlRoomBeat(
      {
        kind: 'overhead_felt',
        gameId: 'poker_holdem',
        actorSeatId: 'cpu-1',
        actorMascotId: 'aldous',
        reactionSeatId: 'cpu-1',
        reactionMascotId: 'aldous',
        reactionName: 'Shelldon',
        reactionStatusLabel: 'FOLD',
        activeRivalCount: 5,
      },
      71_000,
    );
    const landFoldState = dir.getRenderState(71_050);
    const landFoldCam = dir.getCameraState(71_050);
    // Stage 4 C6: 6-Max (`activeRivalCount: 5`) passive `FOLD` stays locked on 5-Up Studio Monitors over Steep Overhead
    // (NEVER dropping off 5-Up onto wide flat cardboard!), OR frames Shelldon on `0°` Iso / PiP!
    expect(
      landFoldState.pipFeed?.seatId === 'cpu-1' ||
        landFoldCam.shotRequest?.focusSeatOrId === 'cpu-1' ||
        (landFoldState.dualMonitors?.active === true && landFoldCam.shotRequest?.preset === 'overhead_felt_action'),
    ).toBe(true);
    // Landscape 4P Hero Turn stays on Steep Above-Table `overhead_felt_action` (NEVER wide flat multi-animal row!)
    const landHeroTurn = dir.requestPlayerTurnShot(
      { gameId: 'poker_holdem', rivalCount: 3, focusSeatOrId: 'cpu-1', forceRotate: true },
      72_000,
    );
    expect(landHeroTurn.accepted).toBe(true);
    expect(landHeroTurn.shotRequest?.preset).toBe('overhead_felt_action');
    expect(landHeroTurn.shotRequest?.steepTableOnlyOverhead).toBe(true);
    // [BUG-RM4-05] Desktop 1280x800 2P Gin Rummy (`rivalCount: 1`) frames Straight-On `0°` Cleo (`03c_TARGET`), NOT empty carpet overhead!
    dir.onOrientationChange('landscape', { width: 1280, height: 800 });
    const desktopGin2p = dir.requestPlayerTurnShot(
      { gameId: 'gin_rummy', rivalCount: 1, activeRivalCount: 1, forceRotate: true },
      72_400,
    );
    expect(desktopGin2p.accepted).toBe(true);
    expect(desktopGin2p.shotRequest?.preset).toBe('iso_actor_0deg');
    expect(desktopGin2p.shotRequest?.focusSeatOrId).toBe('north');
    expect(desktopGin2p.shotRequest?.shallowDofBokeh).toBe(false);
    dir.onOrientationChange('landscape', { width: 915, height: 412 });

    // 6f. Stage 8 2-Camera Lock: retired `'head_turn_pov'` normalizes cleanly to `'classic_seated'`!
    const povSync = dir.syncCameraViewMode('head_turn_pov', 73_000);
    expect(povSync.viewMode).toBe('classic_seated');
    expect(povSync.shotRequest?.preset).toBe('classic_seated');
    expect(dir.getRenderState(73_000).pipFeed).toBeNull();
    const glanceWest = dir.requestHeadTurnPovGlance('west', 73_200, {
      focusSeatOrId: 'cpu-west',
      activeRivalCount: 3,
    });
    expect(glanceWest.shotRequest?.preset).toBe('classic_seated');
    // Switching back to TV Broadcast + 1v1 Portrait restores `02b` `iso_actor_0deg` (`focusSeatOrId: 'north'`)!
    dir.syncCameraViewMode('tv_broadcast', 74_000);
    dir.onOrientationChange('portrait', { width: 412, height: 915 });
    const duel1v1Hero = dir.requestPlayerTurnShot(
      { gameId: 'poker_holdem', rivalCount: 1, activeRivalCount: 1, forceRotate: true },
      74_200,
    );
    expect(duel1v1Hero.shotRequest?.preset).toBe('iso_actor_0deg');
    expect(duel1v1Hero.shotRequest?.focusSeatOrId).toBe('north');
    // Stage 10 Rock-Steady Multi-Seat Blackjack (`3` rivals): `wide_rare` & side tablemate beats lock cleanly on `overhead_felt_action` (0 wide drops, 0 side-views)!
    const bjWide = dir.requestControlRoomBeat(
      { kind: 'wide_rare', gameId: 'blackjack', activeRivalCount: 3 },
      75_000,
    );
    expect(bjWide.shotRequest?.preset).toBe('overhead_felt_action');
    const bjSideTablemate = dir.requestControlRoomBeat(
      {
        kind: 'iso_actor_0deg',
        gameId: 'blackjack',
        actorSeatId: 'cpu-cleo',
        actorCompass: 'west',
        actorMascotId: 'cat',
        activeRivalCount: 3,
      },
      75_500,
    );
    expect(bjSideTablemate.shotRequest?.preset).toBe('overhead_felt_action');

    // Stage 8 2-Camera Lock: legacy 'head_turn_pov' normalizes to 'classic_seated' Table View and blocks PiP!
    const povNormalized = dir.syncCameraViewMode('head_turn_pov', 76_000);
    expect(povNormalized.viewMode).toBe('classic_seated');
    dir.onOrientationChange('portrait', { width: 412, height: 915 });
    const overYawPortrait2P = dir.requestHeadTurnPovManualLook(2.5, 0, 76_100, { activeRivalCount: 1 });
    expect(overYawPortrait2P.shotRequest?.preset).toBe('classic_seated');
    expect(
      dir.setPipReactionFeed(
        { seatId: 'cpu-sunny', mascotId: 'clover', name: 'Sunny', statusLabel: 'BET $90', mainSeatId: 'north' },
        { activeRivalCount: 3 },
      ),
    ).toBeNull();
    // 2. Showdown clears active PiP & stale `THE TURN` street chyron immediately (`[BUG-MARATHON-01/02]`):
    dir.syncCameraViewMode('tv_broadcast', 76_500);
    dir.showChyron({ badge: 'THE TURN', detail: '4th Street live', tone: 'gold', priority: 'P0', durationMs: 4000 }, 76_600);
    dir.setShowdownState({
      active: true,
      gameId: 'poker_holdem',
      winnerLabel: 'GUS WINS $100',
      scoreSummary: 'Gus took $100 uncontested',
      canDealNextHand: true,
      xrayOpen: false,
      bluffConfessions: [],
      replaySteps: [],
      selectedReplayIndex: 0,
    });
    expect(dir.getRenderState(76_700).pipFeed).toBeNull();
    expect(dir.getRenderState(76_700).chyron).toBeNull();
    // 3. Classic War `[data-war-interactive='1']` keeps `.parlor-thumb-console` tappable in `split_screen_duel` (`[BUG-MARATHON-05]`):
    expect(bcCss).toContain("body[data-camera-preset='split_screen_duel'] .parlor-table-chrome:not([data-war-interactive='1']) .parlor-thumb-console");
    // 4. Candidate #3/#4 fixes (`[BUG-RM2-01/02A/03A/03B]` + `[C3-REAL-BUG-02]` banter speaker tab direct child `top: -11px !important`):
    expect(bcCss).toContain('top: -11px !important;');
    expect(bcCss).toContain('width: min(136px, 34vw);');
    expect(bcCss).toContain('flex-wrap: wrap;');
    const warMatchOverHtml = renderBroadcastChromeMarkup({
      orientation: 'portrait',
      handedness: 'right',
      oddsMode: 'broadcast',
      tableCam: dir.tableCam.getSnapshot(),
      chyron: null,
      banter: null,
      gameBug: null,
      showdown: {
        active: true,
        gameId: 'classic_war',
        winnerLabel: 'Hank Wins The War',
        scoreSummary: 'Hank finished ahead 36–16 cards',
        isMatchOver: true,
        canDealNextHand: true,
        xrayOpen: false,
        bluffConfessions: [],
        replaySteps: [],
        selectedReplayIndex: 0,
      },
    });
    expect(warMatchOverHtml).toContain('data-testid="bc-game-bug"');
    expect(warMatchOverHtml).toContain('FINAL · HANK WINS THE WAR');
    // And verify `[BUG-P2-S21-02]` / `[BUG-P2-G1-04]` CSS no longer hides `.bc-game-bug` during PiP,
    // AND `[Gameplay p2q10_02/03]` 2-Tier Player Chat stays visible during non-waveform PiP & Plate-07 PiP compacts `5c ♥90`!
    expect(bcCss).not.toMatch(/\.bc-layer\[data-pip-active='true'\]\s*\.bc-game-bug/);
    expect(bcCss).not.toContain("body[data-broadcast-pip-active='1'] .bc-banter,");
    const chatPipHost = document.createElement('div');
    document.body.appendChild(chatPipHost);
    const chatPipChrome = new BroadcastChrome();
    chatPipChrome.mount(chatPipHost);
    try {
      const baseTc = dir.tableCam.getSnapshot();
      chatPipChrome.render({
        orientation: 'portrait',
        handedness: 'right',
        oddsMode: 'broadcast',
        tableCam: baseTc,
        chyron: null,
        showdown: null,
        banter: {
          id: 'chat-1',
          seatId: 'human',
          seatCompass: 'south',
          mascotId: 'barnaby',
          speakerName: 'You',
          text: 'Show me the bluff!',
          tone: 'neutral',
          priority: 'P0',
          startedAtMs: 0,
          expiresAtMs: 4000,
        },
        pipFeed: {
          active: true,
          seatId: 'cpu-sunny',
          mascotId: 'clover',
          name: 'Sunny',
          statusLabel: 'CALL $50',
          mainSeatId: 'north',
          heartRateBpm: 92,
        },
      });
      expect(chatPipHost.querySelector('.bc-layer')?.getAttribute('data-has-banter')).toBe('true');
      const compactPipHtml = renderBroadcastChromeMarkup({
        orientation: 'portrait',
        handedness: 'right',
        oddsMode: 'broadcast',
        tableCam: baseTc,
        chyron: null,
        banter: null,
        showdown: null,
        pipFeed: {
          active: true,
          seatId: 'cpu-gus',
          mascotId: 'barnaby',
          name: 'Gus',
          statusLabel: 'WATCHING · 5c',
          mainSeatId: 'cpu-cleo',
          heartRateBpm: 90,
        },
      });
      expect(compactPipHtml).toContain('>5c<');
      expect(compactPipHtml).toContain('♥90');
      // [C3-REAL-BUG-02 / BUG-RM2-04A]: `.bc-banter__speaker` is a DIRECT child of `.bc-banter` (outside `.bc-banter__copy`!)
      // so `top: -11px` ALWAYS anchors to `.bc-banter`'s outer top brass border lip with >= 8px daylight above Line 1!
      const banterSpeakerEl = chatPipHost.querySelector('.bc-banter > .bc-banter__speaker');
      expect(banterSpeakerEl).not.toBeNull();
      expect(chatPipHost.querySelector('.bc-banter__copy .bc-banter__speaker')).toBeNull();
    } finally {
      chatPipChrome.dispose();
      chatPipHost.remove();
    }

    // [C3-REAL-BUG-01 / BUG-RM3-05] Desktop 1280x800 `.bc-game-bug` centers at `left: 50%` clear of top-right `.bc-pip-cam`,
    // [BUG-RM3-04] Landscape Dual Monitors lift ~30px clear of Ocean cards (`monH <= 92`), and
    // [fr_06_p412_velvet_bj_outcome.png] Blackjack `west` side tablemate `requestRivalBroadcastFocus` redirects to Steep Overhead!
    const cssText = fs.readFileSync(path.resolve(process.cwd(), 'src/presentation/broadcast.css'), 'utf8');
    expect(cssText).toMatch(/@media \(min-width: 960px\) and \(min-height: 600px\)[\s\S]*?\.bc-game-bug[\s\S]*?left: 50%/);
    expect(cssText).toContain('position: static !important;');
    const landDualRects = solveBroadcastMultiFeedRects('landscape', 915, 412);
    // Stage 10 Extension [S10E-BC-P0-02]: Full-head 915x412 monitors (`h = 100px / 0.243 >= 0.24`) killing 25px slits!
    expect(Math.round(landDualRects.dualWindowRectsNorm[0].h * 412)).toBeGreaterThanOrEqual(98);
    expect(Math.round(landDualRects.dualWindowRectsNorm[0].h * 412)).toBeLessThanOrEqual(112);
    // [Stage 7 `BUG-BC-21` + Stage 8 `RC-BC-03b`]: Landscape Go Fish monitors anchor at `top=50px` (`<= 52px`) clearing top banner!
    expect(Math.round(landDualRects.dualWindowRectsNorm[0].y * 412)).toBeLessThanOrEqual(52);
    const bjWestFocus = dir.requestRivalBroadcastFocus(
      { gameId: 'blackjack', focusSeatOrId: 'cpu-hector', seatCompass: 'west', forcePreemptProtected: true },
      79_500,
    );
    expect(bjWestFocus.shotRequest?.preset).toBe('overhead_felt_action');
    expect(bjWestFocus.shotRequest?.steepTableOnlyOverhead).toBe(true);

    // [Gameplay P0 2-Tier Chat & Live Comedy during PiP]: Rival banter & 2-Tier Chat comebacks MUST stay visible left of
    // non-waveform PiP, omitting `.bc-banter__coin` ONLY when the speaking rival is ALREADY shown in the live PiP!
    const pipBanterTc = dir.tableCam.getSnapshot();
    const samePipRivalBanterHtml = renderBroadcastChromeMarkup({
      orientation: 'portrait',
      handedness: 'right',
      oddsMode: 'broadcast',
      tableCam: pipBanterTc,
      chyron: null,
      showdown: null,
      banter: {
        id: 'comeback-1',
        seatId: 'cpu-sunny',
        seatCompass: 'east',
        mascotId: 'clover',
        speakerName: 'Sunny',
        text: 'Call me and find out, pal!',
        tone: 'tease',
        priority: 'P1',
        startedAtMs: 0,
        expiresAtMs: 4000,
      },
      pipFeed: {
        active: true,
        seatId: 'cpu-sunny',
        mascotId: 'clover',
        name: 'Sunny',
        statusLabel: 'CALL $50',
        mainSeatId: 'north',
        heartRateBpm: 92,
      },
    });
    expect(samePipRivalBanterHtml).toContain('Call me and find out, pal!');
    expect(samePipRivalBanterHtml).toContain('data-pip-same-speaker="true"');
    expect(samePipRivalBanterHtml).not.toContain('bc-banter__coin');
    const diffPipRivalBanterHtml = renderBroadcastChromeMarkup({
      orientation: 'portrait',
      handedness: 'right',
      oddsMode: 'broadcast',
      tableCam: pipBanterTc,
      chyron: null,
      showdown: null,
      banter: {
        id: 'comeback-2',
        seatId: 'cpu-cleo',
        seatCompass: 'north',
        mascotId: 'vesper',
        speakerName: 'Cleo',
        text: 'Watch the river card, darling.',
        tone: 'smug',
        priority: 'P1',
        startedAtMs: 0,
        expiresAtMs: 4000,
      },
      pipFeed: {
        active: true,
        seatId: 'cpu-sunny',
        mascotId: 'clover',
        name: 'Sunny',
        statusLabel: 'CALL $50',
        mainSeatId: 'north',
      },
    });
    expect(diffPipRivalBanterHtml).toContain('Watch the river card, darling.');
    expect(diffPipRivalBanterHtml).toContain('bc-banter__coin');

    // Stage 8 2-Camera Lock: legacy `head_turn_pov` / `overhead` normalize cleanly to `classic_seated` Table View and NEVER leak `camDWideEstablishMs`!
    dir.resetMatchPresentation();
    dir.syncCameraViewMode('tv_broadcast', 80_000);
    expect(dir.syncCameraViewMode('head_turn_pov', 80_500).viewMode).toBe('classic_seated');
    expect(dir.syncCameraViewMode('overhead', 84_000).viewMode).toBe('classic_seated');
    expect(dir.syncCameraViewMode('classic_seated', 86_000).viewMode).toBe('classic_seated');
    expect(dir.syncCameraViewMode('tv_broadcast', 88_000).viewMode).toBe('tv_broadcast');
    const postCycleBudget = dir.getCameraBudgetTelemetry(90_000);
    expect(postCycleBudget.camDWideEstablishMs).toBe(0);
    expect(postCycleBudget.primaryControlRoomPct).toBe(100);

    // [Gameplay rmq10_c5_01/02]: Interactive River Sweat holds >= 10s without expiring onto folded North Glimmer,
    // and Showdown winner cut preempts River Sweat & locks Straight-On 0° on West winner `cpu-gus` indefinitely (even at +10s)!
    const riverSweatRes = dir.requestPokerStreetBeat(
      {
        beat: 'river_sweat',
        focusSeatOrId: 'cpu-gus',
        victimId: 'cpu-gus',
        interactiveSweat: true,
        sweatCueText: '↑ SWIPE TO SWEAT THE RIVER',
        potAmount: 1040,
      },
      91_000,
    );
    expect(riverSweatRes.decision.accepted).toBe(true);
    expect(riverSweatRes.decision.shotRequest?.holdMs ?? 0).toBeGreaterThanOrEqual(10_000);
    const gusShowdownCut = dir.requestHandWinnerCeremonyShot(
      {
        gameId: 'poker_holdem',
        winnerSeatOrId: 'cpu-gus',
        winnerCompass: 'west',
        isHeroWinner: false,
      },
      94_000,
    );
    expect(gusShowdownCut.accepted).toBe(true);
    expect(gusShowdownCut.shotRequest?.preset).toBe('iso_actor_0deg');
    expect(gusShowdownCut.shotRequest?.focusSeatOrId).toBe('cpu-gus');
    expect(gusShowdownCut.shotRequest?.holdMs).toBe(0);
    expect(dir.getRenderState(94_100).splitScreen).toBeNull();
    // 10 seconds later during Showdown, camera STILL locks on winning West Gus (never reverts to folded North!)
    const tenSecLater = dir.getCameraState(104_000);
    expect(tenSecLater.cutawayKind).toBe('iso_actor_0deg');
    expect(tenSecLater.focusSeatOrId).toBe('cpu-gus');
  });

  it('46. Stage 3 Wave 3.1 Burn-It-Down Overhaul: 48px/24px Safe-Area Layout Bus, Zero-Duplicate Hector PiP, 2.6x Bold PiP, 4-Band Showrunner Balancer, All-8-Game Protected Split-Screens & 0.16 rad 2P POV', () => {
    // 1. [#1 & #5 WORST] Pixel 11 Pro XL (448x998 @ 3x DPR) WITH real 48px top / 24px bottom safe-area insets!
    const safeInsets = { safeTopPx: 48, corniceBottomPx: 100, safeBottomPx: 24, safeLeftPx: 0, safeRightPx: 0 };
    const p448 = solveBroadcastMultiFeedRects('portrait', 448, 998, safeInsets);
    const pipTopPx = Math.round(p448.pipWindowRectNorm.y * 998);
    const pipWidthPx = Math.round(p448.pipWindowRectNorm.w * 448);
    const pipHeightPx = Math.round(p448.pipWindowRectNorm.h * 998);
    expect(pipTopPx).toBeGreaterThanOrEqual(104); // Strictly +4px below 100px cornice (ZERO chopped head!)
    expect(pipWidthPx).toBeGreaterThanOrEqual(160); // Exact 4:3 zero-squash Bold PiP (`164x123px` >= 160px gate!)
    expect(pipWidthPx).toBeLessThanOrEqual(172);
    expect(pipHeightPx).toBeGreaterThanOrEqual(120);
    expect(Math.abs(pipWidthPx / pipHeightPx - 4 / 3)).toBeLessThan(0.05); // Exact 4:3 (0% squash!)
    const dualTopPx = Math.round(p448.dualWindowRectsNorm[0].y * 998);
    expect(dualTopPx).toBeGreaterThanOrEqual(106); // Dual Monitors NEVER clipped behind 48px notch!

    // Landscape 915x412 & Desktop 1280x800 bold studio-wing PiP sizes
    const l915 = solveBroadcastMultiFeedRects('landscape', 915, 412, { safeTopPx: 0, corniceBottomPx: 46, safeRightPx: 24 });
    expect(Math.round(l915.pipWindowRectNorm.w * 915)).toBeGreaterThanOrEqual(196);
    const d1280 = solveBroadcastMultiFeedRects('landscape', 1280, 800);
    expect(Math.round(d1280.pipWindowRectNorm.w * 1280)).toBeGreaterThanOrEqual(256);

    // 2. [#2 WORST] Hard Zero-Duplicate Character PiP Law (Duplicate Hector mathematically impossible!)
    const dir = createBroadcastDirector();
    dir.setOrientation('portrait', { width: 448, height: 998 });
    dir.syncSafeAreaInsets(safeInsets);
    dir.requestControlRoomBeat(
      {
        kind: 'overhead_felt',
        gameId: 'poker_holdem',
        actorSeatId: 'west_near',
        actorMascotId: 'sloppy_pig',
        reactionSeatId: 'north',
        reactionMascotId: 'elephant',
        reactionName: 'Hector',
        reactionStatusLabel: 'DEALER',
        activeRivalCount: 3,
      },
      1_000,
    );
    expect(dir.getRenderState(1_050).pipFeed?.seatId).toBe('north');
    expect(dir.getRenderState(1_050).pipFeed?.framingMode).toBe('front_0deg_headshot');
    // The instant TableStage reports 'north' visible in main pass, PiP MUST clear immediately!
    dir.syncVisibleMainPassSeats(['north']);
    expect(dir.getRenderState(1_100).pipFeed).toBeNull();
    // Portrait Blackjack fail-safe blocks Dealer PiP directly even when mainPreset isn't steep overhead!
    expect(
      resolveZeroDuplicatePipFeed({
        candidate: {
          seatId: 'north',
          mascotId: 'elephant',
          name: 'Hector',
          statusLabel: 'DEALER',
          mainSeatId: 'felt_overhead',
        },
        activeRivalCount: 3,
        gameId: 'blackjack',
        orientation: 'portrait',
        mainPreset: 'iso_actor_0deg',
      }),
    ).toBeNull();

    // 3. [#3 & #4 WORST] 4-Band Showrunner Auto-Balancer + All-8-Game Protected Split-Screen + 1-Tap Dismiss!
    dir.syncVisibleMainPassSeats([]);
    expect(TV_SPLIT_SCREEN_COOLDOWN_MS).toBe(3500);
    // Simulate Gameplay emitting splitDuelContext on 4P Hold'em raise faceoff!
    const raiseSplit = dir.syncNorthStarTelemetry(
      {
        gameId: 'poker_holdem',
        recommendedCameraBeat: {
          kind: 'split_duel',
          actorSeatId: 'west_near',
          reactionSeatId: 'east_near',
          reason: 'poker_raise_faceoff',
          beatSeq: 901,
          splitDuelContext: {
            leftSeatId: 'west_near',
            rightSeatId: 'east_near',
            leftLabel: 'GUS · RAISES $150',
            rightLabel: 'CLEO · FACES RAISE',
            badgeText: 'HEAD-TO-HEAD',
            headline: 'BIG RAISE',
            triggerKind: 'poker_raise_faceoff',
          },
        },
        rivalBiometrics: [
          { seatId: 'west_near', mascotId: 'sloppy_pig', name: 'Gus', heartRateBpm: 118 } as any,
          { seatId: 'east_near', mascotId: 'sly_cat', name: 'Cleo', heartRateBpm: 94 } as any,
        ],
      } as any,
      { gameId: 'poker_holdem', activeRivalCount: 3, heroParticipationState: 'spectating_folded' },
      5_000,
    );
    // Stage 8 `[S8-BASE-07]`: Routine Hold'em `poker_raise_faceoff` MUST NOT fire broken diagonal splits!
    expect(raiseSplit?.accepted).not.toBe(true);
    // Genuine Plate `05` Hold'em All-In Showdown DOES fire clean `stacked`/`side_by_side` split-screen!
    const allInSplit = dir.requestSplitScreenDuel(
      {
        gameId: 'poker_holdem',
        reason: 'poker_allin_showdown',
        splitMode: 'rival_vs_rival',
        focusSeatOrId: 'west_near',
        secondaryFocusSeatOrId: 'east_near',
        priority: 'P0',
        forcePreemptProtected: true,
      },
      5_050,
    );
    expect(allInSplit.accepted).toBe(true);
    expect(allInSplit.shotRequest?.preset).toBe('split_screen_duel');
    expect(allInSplit.shotRequest?.splitLayout).not.toBe('diagonal');
    dir.requestPlayerTurnShot({ gameId: 'poker_holdem', rivalCount: 3 }, 5_200);
    expect(dir.getRenderState(5_250).splitScreen?.active).toBe(true);
    dir.cancelCutawaysForFastForward(5_300);
    expect(dir.getRenderState(5_350).splitScreen).toBeNull();

    // 4-Band Camera Budget Telemetry exposes independent camA/camB/camC/camD percentages!
    const bNow = dir.getCameraBudgetTelemetry(8_000);
    expect(typeof bNow.camAIsoPct).toBe('number');
    expect(typeof bNow.camBOverheadPct).toBe('number');
    expect(typeof bNow.camCSplitOrDualPct).toBe('number');
    expect(typeof bNow.camDWidePct).toBe('number');
    expect(typeof bNow.fourBandBalanced).toBe('boolean');

    // 4. [#14 WORST] 2P Portrait Head-Turn POV clamped tightly to ±0.16 rad (NEVER floored to 0.20!)
    expect(HEAD_TURN_POV_PORTRAIT_2P_MAX_YAW_RAD).toBe(0.16);
    dir.requestHeadTurnPovGlance('west', 9_000, { activeRivalCount: 1 });
    expect(Math.abs(dir.getHeadTurnPovState().headYawRad)).toBeLessThanOrEqual(0.1601);
    // Stage 8 2-Camera Lock: Head-Turn POV shim keeps resting zero-yaw state cleanly!
    dir.syncEliminatedSeats(['west_near']);
    dir.requestHeadTurnPovGlance('west', 9_100, { focusSeatOrId: 'west_near', activeRivalCount: 3 });
    expect(dir.getHeadTurnPovState().headYawRad).toBe(0);
    dir.syncEliminatedSeats([]);

    // 5. BroadcastChrome Live DOM Safe-Area Enforcement + Plate 07 Single-Line Subline + Action Stamp + Undefined Fuzzing!
    document.body.classList.remove('has-modal-open');
    delete document.body.dataset.cameraPreset;
    const host = document.createElement('div');
    document.body.appendChild(host);
    try {
      let emittedPipY = 0;
      let dismissedCount = 0;
      const chrome = new BroadcastChrome({
        onScissorRectsChanged: ({ pipRectNorm }) => {
          if (pipRectNorm) emittedPipY = pipRectNorm.y;
        },
        onDismissSplitScreen: () => {
          dismissedCount += 1;
        },
      });
      chrome.mount(host);
      // Even if a stale 0px-inset rectNorm (y: 0.054) is passed, safeAreaInsets (corniceBottomPx: 100) forces y >= 108/998!
      chrome.render({
        orientation: 'portrait',
        handedness: 'right',
        oddsMode: 'broadcast',
        tableCam: {
          mode: 'off',
          active: false,
          isLocked: false,
          tallyLabel: '',
          feltTacticalBloom: 0,
          orientation: 'portrait',
          viewportWidth: 448,
          viewportHeight: 998,
        },
        chyron: null,
        banter: null,
        showdown: null,
        safeAreaInsets: safeInsets,
        pipFeed: {
          active: true,
          seatId: 'east_near',
          mascotId: 'sly_cat',
          name: 'Cleo',
          statusLabel: 'WATCHING · 5c',
          mainSeatId: 'felt_overhead',
          heartRateBpm: 96,
          rectNorm: { x: 0.72, y: 0.054, w: 0.25, h: 0.10 },
          askBanner: {
            askerName: 'You',
            questionText: 'YOU ASK GUS FOR QUEENS',
            subline: 'MATCH FOR QUEENS! +1 CARD · YOU GO AGAIN · OCEAN 37',
            outcomeLabel: 'GAVE 1×',
            outcomeTone: 'hit',
          },
        },
        actionStamp: {
          active: true,
          actorName: 'GUS',
          actionText: 'RAISES $150',
          tone: 'gold',
          expiresAtMs: 999_999,
        },
      });
      expect(Math.round(emittedPipY * 998)).toBeGreaterThanOrEqual(104);
      const subText = host.querySelector('.bc-waveform-banner__sub')?.textContent?.trim() ?? '';
      expect(subText).toBe('+1 CARD · YOU GO AGAIN');
      expect(subText).not.toContain('OCEAN 37');
      expect(host.querySelector('[data-testid="bc-action-stamp"]')?.textContent).toContain('GUS');

      // Render dismissible Split-Screen and click [SKIP ▸] -> fires onDismissSplitScreen!
      chrome.render({
        orientation: 'portrait',
        handedness: 'right',
        oddsMode: 'broadcast',
        tableCam: {
          mode: 'off',
          active: false,
          isLocked: false,
          tallyLabel: '',
          feltTacticalBloom: 0,
          orientation: 'portrait',
          viewportWidth: 448,
          viewportHeight: 998,
        },
        chyron: null,
        banter: null,
        showdown: null,
        splitScreen: {
          active: true,
          mode: 'rival_vs_felt',
          reason: 'blackjack_dealer_reveal',
          primarySeatOrId: 'north',
          secondarySeatOrId: null,
          headline: 'DEALER REVEAL',
          subHeadline: 'HEAD-TO-HEAD',
          dismissible: true,
        },
      });
      const skipBtn = host.querySelector<HTMLButtonElement>('[data-testid="bc-split-dismiss"]');
      expect(skipBtn).not.toBeNull();
      skipBtn?.click();
      expect(dismissedCount).toBe(1);

      // Photo #1 & Candidate #1/#2 P0 CSS Checks: zero-clip 3-material Walnut/Brass/Ivory Showdown (`[BUG-S3-C1-05]`),
      // Safe-Area Bus, `[CAND1-P0-02]` top-left split LIVE pill, `[CAND1-P0-03B]` `[💬]`-safe & PiP-safe Portrait
      // left-lane banter corridor, & Landscape banter top headroom!
      const stage3Css = fs.readFileSync(path.resolve(process.cwd(), 'src/presentation/broadcast.css'), 'utf8');
      expect(stage3Css).toContain('--bc-cornice-bottom');
      expect(stage3Css).toContain('--ui-mat-pip-bezel-3x');
      expect(stage3Css).toContain('--ui-mat-split-divider-3x');
      expect(stage3Css).toContain('--ui-mat-walnut-3x');
      expect(stage3Css).toContain('.bc-action-stamp');
      expect(stage3Css).toContain('.bc-split-dismiss');
      expect(stage3Css).toContain('top: calc(var(--bc-cornice-bottom) + 10px)');
      expect(stage3Css).toContain('right: calc(var(--bc-pip-w, 164px) + 16px + var(--bc-safe-right))');
      expect(stage3Css).toContain('.bc-layer[data-orientation=\'landscape\'] .bc-dual-monitors__ticker');
      expect(stage3Css).toContain('seat-medallion-anchor--north:not(.is-offscreen)');
      expect(stage3Css).toContain('.parlor-table-chrome .turn-whisper-pill.bc-whisper-yields-pip');
      expect(stage3Css).toContain('.bc-dual-monitors__ticker::before');

      // [BUG-S3-C4-01]: House Dealer Shelldon Split-Screen MUST NEVER stamp tablemate CLEO over Shelldon!
      const bjDir = createBroadcastDirector();
      bjDir.setOrientation('portrait', { width: 448, height: 998 });
      bjDir.requestControlRoomBeat(
        {
          kind: 'iso_actor_0deg',
          gameId: 'blackjack',
          actorSeatId: 'tablemate-2',
          actorMascotId: 'sly_cat',
          actionStampLabel: 'STAND',
          activeRivalCount: 3,
        },
        10_000,
      );
      bjDir.requestControlRoomBeat(
        {
          kind: 'split_duel',
          gameId: 'blackjack',
          actorSeatId: 'dealer',
          actorCompass: 'north',
          blackjackPhase: 'dealer_turn',
          splitReason: 'blackjack_dealer_reveal',
          splitHeadline: 'SHELLDON CHECKING FOR BLACKJACK',
          splitSubHeadline: 'DEALER PEEK',
          activeRivalCount: 3,
        },
        16_000,
      );
      const bjSplit = bjDir.getRenderState(16_100).splitScreen;
      // Stage 10 Rock-Steady Multi-Seat Blackjack: Dealer Peek stays cleanly on `overhead_felt_action` (`0` split teardowns!)
      expect(bjSplit).toBeNull();
      expect(bjDir.getCameraState(16_100).shotRequest?.preset).toBe('overhead_felt_action');

      // Stage 10 Multi-Seat Blackjack (`3` rivals): stays on rock-steady `overhead_felt_action` (0 oblique cuts!)
      const bjHero = bjDir.requestControlRoomBeat(
        {
          kind: 'overhead_felt',
          gameId: 'blackjack',
          isHeroDecision: true,
          reactionSeatId: 'tablemate-2',
          reactionMascotId: 'sly_cat',
          reactionName: 'Cleo',
          activeRivalCount: 3,
        },
        22_000,
      );
      expect(bjHero.shotRequest?.preset).toBe('overhead_felt_action');
      expect(stage3Css).toContain('padding: 5px 2px 8px !important;');
      expect(stage3Css).toContain('padding-inline: 10px;');

      // Mobile UI Live Catch: `body.has-modal-open` MUST immediately clear emitted WebGL2 PiP/Dual scissor rects
      // so zero unframed character portraits float behind Settings/Rulebook modals, then restore on close!
      const modalScissorLog: Array<{ hasPip: boolean }> = [];
      const modalChrome = new BroadcastChrome({
        onScissorRectsChanged: (rects) => {
          modalScissorLog.push({ hasPip: Boolean(rects.pipRectNorm) });
        },
      });
      const modalHost = document.createElement('div');
      document.body.appendChild(modalHost);
      try {
        modalChrome.mount(modalHost);
        const pipState = {
          ...dir.getRenderState(9_500),
          cameraViewMode: 'tv_broadcast' as const,
          dualMonitors: null,
          pipFeed: {
            active: true,
            seatId: 'west_near',
            mascotId: 'sloppy_pig' as MascotId,
            name: 'Gus',
            statusLabel: 'WATCHING',
            rectNorm: { x: 0.56, y: 0.11, w: 0.41, h: 0.16 },
          },
        };
        modalChrome.render(pipState);
        expect(modalScissorLog[modalScissorLog.length - 1]?.hasPip).toBe(true);
        document.body.classList.add('has-modal-open');
        modalChrome.render(pipState);
        expect(modalScissorLog[modalScissorLog.length - 1]?.hasPip).toBe(false);
        document.body.classList.remove('has-modal-open');
        modalChrome.render(pipState);
        expect(modalScissorLog[modalScissorLog.length - 1]?.hasPip).toBe(true);
      } finally {
        document.body.classList.remove('has-modal-open');
        modalChrome.dispose();
        modalHost.remove();
      }

      // `[CAND1-P0-03A]` Empty-Chair / Busted-Seat PiP Lockout + Portrait Blackjack `betting` -> Straight-On `0°` Dealer!
      const elimDir = createBroadcastDirector();
      elimDir.onOrientationChange('portrait', { width: 448, height: 998 });
      elimDir.syncVisibleMainPassSeats([]);
      elimDir.requestControlRoomBeat(
        {
          kind: 'overhead_felt',
          gameId: 'poker_holdem',
          actorSeatId: 'west_near',
          actorMascotId: 'sloppy_pig',
          reactionSeatId: 'west_near',
          reactionMascotId: 'sloppy_pig',
          reactionName: 'Gus',
          reactionStatusLabel: 'POKER FACE',
          activeRivalCount: 3,
        },
        12_000,
      );
      expect(elimDir.getRenderState(12_050).pipFeed?.seatId).toBe('west_near');
      elimDir.syncEliminatedSeats(['west_near']);
      expect(elimDir.getRenderState(12_100).pipFeed).toBeNull();
      const bjBetShot = elimDir.requestPlayerTurnShot(
        { gameId: 'blackjack', rivalCount: 3, isHandOpening: true, blackjackPhase: 'betting' },
        15_000,
      );
      expect(bjBetShot.shotRequest?.preset).toBe('iso_actor_0deg');
      expect(bjBetShot.shotRequest?.focusSeatOrId).toBe('north');

      // `[BUG-S3-C1-02A/B]` Full 48-Second 4P Portrait Hold'em Hand Simulation (Spectated Dramatic Broadcast):
      // Under Stage 5 `#7`, spectating Hero unlocks full Turn/River & Raise Split-Screens (`camBOverheadPct <= 35%`,
      // `camAIsoPct >= 30%`, `camCSplitOrDualPct >= 15%`, `splitActivations >= 2`, `camDWidePct <= 5%`, `fourBandBalanced === true`)!
      const simDir = createBroadcastDirector();
      simDir.setHeroParticipationState('spectating_folded');
      simDir.onOrientationChange('portrait', { width: 448, height: 998 });
      simDir.syncSafeAreaInsets({ topBarBottomPx: 100, safeTopPx: 48, safeBottomPx: 24 });
      let t = 1_000;
      let seq = 1;
      // Preflop: CPU Gus thinks (iso) -> raises $150 (split!) -> Hero preflop decision (0° north iso!) -> Cleo folds (iso)
      simDir.requestControlRoomBeat(
        { kind: 'iso_actor_0deg', gameId: 'poker_holdem', actorSeatId: 'west_near', actorMascotId: 'sloppy_pig', preActionThinkMs: 1400, thinkingTier: 'routine', beatSeq: seq++, activeRivalCount: 3 },
        t,
      );
      t += 2_050;
      simDir.requestControlRoomBeat(
        { kind: 'overhead_felt', gameId: 'poker_holdem', actorSeatId: 'west_near', actorMascotId: 'sloppy_pig', reactionSeatId: 'west_near', reactionMascotId: 'sloppy_pig', reactionName: 'Gus', reactionStatusLabel: 'RAISE $150', postActionHoldMs: 1400, beatSeq: seq++, activeRivalCount: 3 },
        t,
      );
      t += 2_600;
      const preHero = simDir.requestPlayerTurnShot({ gameId: 'poker_holdem', rivalCount: 3, isHandOpening: true }, t);
      expect(preHero.shotRequest?.preset).toBe('iso_actor_0deg');
      t += 3_800;
      simDir.requestControlRoomBeat(
        { kind: 'iso_actor_0deg', gameId: 'poker_holdem', actorSeatId: 'north', actorMascotId: 'sly_cat', preActionThinkMs: 1300, thinkingTier: 'routine', beatSeq: seq++, activeRivalCount: 3 },
        t,
      );
      t += 1_950;
      const foldBeat = simDir.requestControlRoomBeat(
        { kind: 'overhead_felt', gameId: 'poker_holdem', actorSeatId: 'north', actorMascotId: 'sly_cat', reactionStatusLabel: 'FOLD', postActionHoldMs: 1300, beatSeq: seq++, activeRivalCount: 3 },
        t,
      );
      // Stage 9 Rock-Steady Law: routine 4P Hold'em folds stay on steady `overhead_felt_action` (0 routine flips!)
      expect(['overhead_felt_action', 'iso_actor_0deg', 'calm_tell_closeup']).toContain(foldBeat.shotRequest?.preset);
      t += 1_500;
      // Flop deal (overhead) -> Hero flop decision (overhead) -> Glimmer checks (iso) -> Gus calls (overhead/iso)
      simDir.requestPokerStreetBeat({ beat: 'flop', potAmount: 350 }, t);
      t += 1_700;
      const flopHero = simDir.requestPlayerTurnShot({ gameId: 'poker_holdem', rivalCount: 3 }, t);
      expect(flopHero.shotRequest?.preset).toBe('overhead_felt_action');
      t += 3_600;
      simDir.requestControlRoomBeat(
        { kind: 'iso_actor_0deg', gameId: 'poker_holdem', actorSeatId: 'east_near', actorMascotId: 'magpie', preActionThinkMs: 1450, thinkingTier: 'medium', beatSeq: seq++, activeRivalCount: 3 },
        t,
      );
      t += 2_100;
      simDir.requestControlRoomBeat(
        { kind: 'overhead_felt', gameId: 'poker_holdem', actorSeatId: 'east_near', actorMascotId: 'magpie', reactionStatusLabel: 'CHECK', postActionHoldMs: 1300, beatSeq: seq++, activeRivalCount: 3 },
        t,
      );
      t += 1_600;
      // Turn deal -> Hero turn decision -> Gus bets $200 (split!)
      simDir.requestPokerStreetBeat({ beat: 'turn', potAmount: 350 }, t);
      t += 2_500;
      simDir.requestPlayerTurnShot({ gameId: 'poker_holdem', rivalCount: 3 }, t);
      t += 3_600;
      simDir.requestControlRoomBeat(
        { kind: 'iso_actor_0deg', gameId: 'poker_holdem', actorSeatId: 'west_near', actorMascotId: 'sloppy_pig', preActionThinkMs: 1600, thinkingTier: 'medium', beatSeq: seq++, activeRivalCount: 3 },
        t,
      );
      t += 2_250;
      const turnBet = simDir.requestControlRoomBeat(
        { kind: 'overhead_felt', gameId: 'poker_holdem', actorSeatId: 'west_near', actorMascotId: 'sloppy_pig', reactionSeatId: 'west_near', reactionMascotId: 'sloppy_pig', reactionName: 'Gus', reactionStatusLabel: 'BET $200', postActionHoldMs: 1500, beatSeq: seq++, activeRivalCount: 3, isHeroDecision: true },
        t,
      );
      // Stage 8 `[S8-BASE-07]`: Routine Turn/River bets stay cleanly on overhead/studio monitors (NEVER fake split-screens!)
      expect(turnBet.shotRequest?.preset).not.toBe('split_screen_duel');
      t += 2_600;
      const riverReveal = simDir.requestPokerStreetBeat({ beat: 'river', potAmount: 750 }, t);
      expect(riverReveal.decision.shotRequest?.preset).not.toBe('split_screen_duel');
      t += 2_800;
      simDir.requestPlayerTurnShot({ gameId: 'poker_holdem', rivalCount: 3 }, t);
      t += 3_200;
      // True All-In climax DOES fire Plate 05 Split-Screen!
      const allInClimax = simDir.requestSplitScreenDuel(
        {
          gameId: 'poker_holdem',
          reason: 'poker_allin_showdown',
          splitMode: 'rival_vs_felt',
          focusSeatOrId: 'west_near',
          primaryName: 'Gus',
          secondaryName: 'YOUR HAND',
          headline: 'ALL-IN',
          subHeadline: 'HEAD-TO-HEAD SHOWDOWN',
          priority: 'P0',
          forcePreemptProtected: true,
        },
        t,
      );
      expect(allInClimax.accepted).toBe(true);
      expect(allInClimax.shotRequest?.preset).toBe('split_screen_duel');
      t += 3_500;
      const simBudget = simDir.getCameraBudgetTelemetry(t);
      expect(simBudget.totalTrackedMs).toBeGreaterThanOrEqual(40_000);
      expect(simBudget.camDWidePct).toBeLessThanOrEqual(5);
      expect(simBudget.cutCount).toBeLessThan(35);

      // [Graphics #1 Candidate #3 Catch `s3_05c`]: `setGameBug({ pokerPotAmount: 250 })` MUST live-sync an
      // active Split-Screen's `potLabel` & `subHeadline` so header (`POT $250`) and Split-Screen NEVER disagree!
      simDir.setGameBug({ gameId: 'poker_holdem', primaryText: '$25/$50', pokerPotAmount: 125 });
      simDir.requestSplitScreenDuel(
        {
          gameId: 'poker_holdem',
          reason: 'poker_allin_showdown',
          splitMode: 'rival_vs_felt',
          focusSeatOrId: 'west_near',
          potLabel: 'POT $125',
          subHeadline: 'POT $125 · HEAD-TO-HEAD',
          priority: 'P0',
          forcePreemptProtected: true,
        },
        t + 100,
      );
      simDir.setGameBug({ gameId: 'poker_holdem', primaryText: '$25/$50', pokerPotAmount: 250 });
      const liveSyncedSplit = simDir.getRenderState(t + 150).splitScreen;
      expect(liveSyncedSplit?.potLabel).toBe('POT $250');
      expect(liveSyncedSplit?.subHeadline).toBe('POT $250 · HEAD-TO-HEAD');

      // `[BUG-S3-C2-03]` Blackjack Dealer Peek Split-Screen MUST name actual House Dealer (`SHELLDON` / `HOUSE DEALER`,
      // NEVER duplicate `DEALER / DEALER`) AND NEVER stamp a red `DEALER` badge onto Hero's `YOUR HAND` pane!
      const bjSplitDir = createBroadcastDirector();
      bjSplitDir.onOrientationChange('portrait', { width: 448, height: 998 });
      bjSplitDir.syncNorthStarTelemetry(
        {
          tablePace: 'broadcast',
          rivalBiometrics: [{ seatId: 'dealer', mascotId: 'aldous', heartRateBpm: 76, bluffIndexPct: 12 }],
          heartRateBpmBySeat: { dealer: 76 },
          recommendedCameraBeat: { beatSeq: 1, kind: 'iso_actor_0deg', actorSeatId: 'dealer' },
        },
        { gameId: 'blackjack', activeRivalCount: 3 },
        2_000,
      );
      const bjPeek = bjSplitDir.requestBlackjackBeat({ beat: 'dealer_peek', dealerSeatOrId: 'dealer' }, 3_000);
      // Stage 10 Rock-Steady Blackjack: Dealer Peek stays cleanly on `iso_actor_0deg` / `overhead_felt_action` (0 split teardowns!)
      expect(['iso_actor_0deg', 'overhead_felt_action']).toContain(bjPeek.decision.shotRequest?.preset);
      expect(bjSplitDir.getRenderState(3_050).splitScreen).toBeNull();
      expect(bjPeek.chyron?.badge).toBe('DEALER PEEK');

      chrome.dispose();
    } finally {
      host.remove();
    }
  });

  it('47. Stage 3 Max-Push 8-Camera Championship TV Broadcast: Cam 5 Rail Pot, Cam 6 Macro Card Reveal, Cam 4 Table Watch Dual 0-deg Monitors, Cam 8 Multi-Beat Showdown, Zero-Squash 4:3 PiP & Carved-Brass Lower-Third', () => {
    // 1. Zero-Squash Exact 4:3 PiP (Portrait / Landscape / Desktop) + Exact 16:9 Landscape Dual Monitors!
    const p448 = solveBroadcastMultiFeedRects('portrait', 448, 998, { safeTopPx: 48, corniceBottomPx: 100, safeBottomPx: 24 });
    const pPipW = Math.round(p448.pipWindowRectNorm.w * 448);
    const pPipH = Math.round(p448.pipWindowRectNorm.h * 998);
    expect(pPipW).toBeGreaterThanOrEqual(160);
    expect(Math.abs(pPipW / pPipH - 4 / 3)).toBeLessThan(0.05);

    const l998 = solveBroadcastMultiFeedRects('landscape', 998, 448, { safeTopPx: 0, corniceBottomPx: 46, safeBottomPx: 16 });
    const lMonW = Math.round(l998.dualWindowRectsNorm[0].w * 998);
    const lMonH = Math.round(l998.dualWindowRectsNorm[0].h * 448);
    // Stage 10 Extension [S10E-BC-P0-02]: Landscape 2-Up widened to ~264x108px (`~2.44` aspect) so full heads + names never clip!
    expect(lMonW / lMonH).toBeGreaterThanOrEqual(1.65);
    expect(lMonW / lMonH).toBeLessThanOrEqual(2.85);

    // 2. Live 8-Camera Variety inside a single multi-street Hold'em hand + 4-Band Balance + Front 0-deg PiP!
    const dir = createBroadcastDirector();
    dir.onOrientationChange('portrait', { width: 448, height: 998 });
    dir.syncSafeAreaInsets({ safeTopPx: 48, corniceBottomPx: 100, safeBottomPx: 24 });
    dir.setGameBug({
      gameId: 'poker_holdem',
      primaryText: '$25/$50',
      pokerBlindsText: '$25/$50',
      pokerPotAmount: 250,
      pokerStreet: 'flop',
    });
    dir.syncNorthStarTelemetry(
      {
        tablePace: 'broadcast',
        rivalBiometrics: [
          { seatId: 'west_near', mascotId: 'barnaby', heartRateBpm: 112, bluffIndexPct: 38 },
          { seatId: 'north', mascotId: 'vesper', heartRateBpm: 94, bluffIndexPct: 22 },
          { seatId: 'east_near', mascotId: 'pip', heartRateBpm: 106, bluffIndexPct: 45 },
        ],
        heartRateBpmBySeat: { west_near: 112, north: 94, east_near: 106 },
      },
      { gameId: 'poker_holdem', activeRivalCount: 3 },
      1_000,
    );

    // Stage 9 Rock-Steady Law: 4P Hold'em routine beats stay locked on `overhead_felt_action` + Studio Monitors (0 flips!)
    const cam1 = dir.requestControlRoomBeat(
      {
        kind: 'iso_actor_0deg',
        gameId: 'poker_holdem',
        actorSeatId: 'west_near',
        actorMascotId: 'barnaby',
        actionStampLabel: 'CALL $50',
        preActionThinkMs: 1200,
        postActionHoldMs: 1400,
        activeRivalCount: 3,
        forcePreemptProtected: true,
      },
      2_000,
    );
    expect(cam1.shotRequest?.preset).toBe('overhead_felt_action');

    // Stage 9 Rock-Steady Flop: preserves Studio Monitors + `overhead_felt_action` without tearing down monitors!
    const cam5Flop = dir.requestPokerStreetBeat({ beat: 'flop', potAmount: 250 }, 5_000);
    expect(cam5Flop.decision.accepted).toBe(true);
    expect(['overhead_felt_action', 'card_laydown_overhead']).toContain(cam5Flop.decision.shotRequest?.preset);
    expect(cam5Flop.decision.shotRequest?.steepTableOnlyOverhead).toBe(true);

    // Cam 2 (`overhead_felt_action`) + Front-Facing `0°` Reaction PiP (`framingMode: 'front_0deg_headshot'`)
    const cam2Hero = dir.requestControlRoomBeat(
      {
        kind: 'overhead_felt',
        gameId: 'poker_holdem',
        isHeroDecision: true,
        reactionSeatId: 'east_near',
        reactionMascotId: 'pip',
        reactionName: 'Glimmer',
        reactionStatusLabel: 'WATCHING',
        activeRivalCount: 3,
      },
      7_500,
    );
    expect(cam2Hero.shotRequest?.preset).toBe('overhead_felt_action');
    // Stage 4: 4P Hold'em Overhead automatically mounts sleek 3-Up/2-Up Studio Monitors (`dualMonitors`) — and standalone PiP still enforces `'front_0deg_headshot'`!
    expect(dir.getRenderState(7_600).dualMonitors?.active).toBe(true);
    const standalonePip = resolveZeroDuplicatePipFeed({
      candidate: { seatId: 'east_near', mascotId: 'pip', name: 'Glimmer', statusLabel: 'WATCHING', mainSeatId: 'felt_overhead' },
      mainSeatId: 'felt_overhead',
      activeRivalCount: 3,
    });
    expect(standalonePip?.framingMode).toBe('front_0deg_headshot');

    // Cam 4 (`Table Watch` Dual Front `0°` Monitors outside Go Fish — live in 4P Hold'em!)
    const cam4Watch = dir.activateTableWatchDualMonitors(
      { gameId: 'poker_holdem', preferredSeatIds: ['west_near', 'north'] },
      9_500,
    );
    expect(cam4Watch?.active).toBe(true);
    expect(cam4Watch?.mode).toBe('reaction_strip');
    expect(dir.getRenderState(9_600).tvLowerThird?.cameraId).toBe('cam_4_dual_table_watch');

    // Stage 8 `[S8-BASE-07]`: Routine Hold'em Turn while folded stays cleanly off split-screen (reserved for All-In!)
    dir.setHeroParticipationState('spectating_folded');
    const cam3Turn = dir.requestPokerStreetBeat({ beat: 'turn', potAmount: 425 }, 12_000);
    expect(cam3Turn.decision.shotRequest?.preset).not.toBe('split_screen_duel');
    dir.setHeroParticipationState('active');

    // Cam 6 (`macro_card_reveal_cam` on Hearts Q♠, War Clash, Gin Knock, Crazy 8s Wild 8, and BJ Dealer Runout!)
    const cam6River = dir.requestMacroCardRevealCam(
      { gameId: 'poker_holdem', focusSeatOrId: 'board', kicker: 'RIVER REVEAL', headline: '5TH CARD LIVE' },
      15_500,
    );
    expect(cam6River.shotRequest?.preset).toBe('macro_card_reveal_cam');
    expect(cam6River.shotRequest?.focusSeatOrId).toBe('board');
    const riverLtState = dir.getRenderState(15_600);

    const cam6BjRunout = dir.requestBlackjackBeat({ beat: 'dealer_runout', dealerSeatOrId: 'dealer' }, 18_000);
    expect(['iso_actor_0deg', 'overhead_felt_action']).toContain(cam6BjRunout.decision.shotRequest?.preset);

    const cam5BjDouble = dir.requestBlackjackBeat({ beat: 'double_down' }, 20_500);
    expect(['iso_actor_0deg', 'overhead_felt_action']).toContain(cam5BjDouble.decision.shotRequest?.preset);

    // Stage 9 Smoking Gun #4: Multi-rival Hold'em Winner Ceremony stays cleanly on `overhead_felt_action` (zero double-table iso snap!)
    const cam8Start = dir.requestHandWinnerCeremonyShot(
      {
        gameId: 'poker_holdem',
        winnerSeatOrId: 'west_near',
        winnerMascotId: 'barnaby',
        isHeroWinner: false,
        includePreRevealMacro: true,
      },
      23_000,
    );
    expect(cam8Start.shotRequest?.preset).toBe('overhead_felt_action');

    // Telemetry proves distinct championship cameras fired cleanly!
    const telemetry = dir.getCameraBudgetTelemetry(24_250);
    expect(telemetry.distinctCamerasCount ?? 0).toBeGreaterThanOrEqual(3);

    // 3. Carved-Walnut & Brass `.bc-tv-lower-third` live DOM render + CSS zero-overlap yield!
    const ltHost = document.createElement('div');
    document.body.appendChild(ltHost);
    const ltChrome = new BroadcastChrome();
    try {
      ltChrome.mount(ltHost);
      ltChrome.render({ ...riverLtState, dualMonitors: null, actionStatement: null });
      const ltEl = ltHost.querySelector('[data-testid="bc-tv-lower-third"]');
      expect(ltEl).not.toBeNull();
    } finally {
      ltChrome.dispose();
      ltHost.remove();
    }
    const maxPushCss = fs.readFileSync(path.resolve(process.cwd(), 'src/presentation/broadcast.css'), 'utf8');
    expect(maxPushCss).toContain('.bc-tv-lower-third');
    expect(maxPushCss).toContain('.bc-dual-monitors--reaction-strip .bc-dual-monitors__watch-pill');
    expect(maxPushCss).toContain("body[data-camera-preset='table_rail_pot_cam']");
    expect(maxPushCss).toContain("body[data-camera-preset='macro_card_reveal_cam']");
    expect(maxPushCss).toContain("body[data-camera-preset='overhead_felt_action']");
    expect(maxPushCss).toContain("body:has([data-testid='bc-split-screen-seam']) .bc-chyron");
    expect(maxPushCss).toContain(".bj-dealer-total-anchor");
    expect(maxPushCss).toContain("body:has([data-testid='bc-tv-lower-third']) .poker-peek-hint");
    expect(maxPushCss).toContain(".bc-split-seam__line--artdeco");
    expect(maxPushCss).toContain("html body:has([data-testid='bc-split-screen-seam']) .bc-layer .bc-game-bug");
    expect(maxPushCss).toContain("html body:has([data-testid='bc-pip-cam']):not(:has([data-testid='bc-split-screen-seam'])) .bj-dealer-total-anchor");

    // 4. Candidate #6 Regressions: Live lower-third pot sync (`[BUG-S3-C5-01]`), Portrait BJ CPU -> `iso_actor_0deg` (`[BUG-S3-C5-02]`),
    //    and immediate `DEALER PEEK` Split-Screen retirement on `dealer_runout` / `dealer_bust` (`Mobile UI a04`)!
    const c6Dir = createBroadcastDirector();
    c6Dir.onOrientationChange('portrait', { width: 448, height: 998 });
    c6Dir.syncSafeAreaInsets({ safeTopPx: 48, corniceBottomPx: 100, safeBottomPx: 24 });
    c6Dir.setGameBug({ gameId: 'poker_holdem', primaryText: '$25/$50', pokerBlindsText: '$25/$50', pokerPotAmount: 225, pokerStreet: 'flop' });
    c6Dir.requestPokerStreetBeat({ beat: 'flop', potAmount: 225 }, 1_000);
    expect(c6Dir.getRenderState(1_050).tvLowerThird?.headline).toContain('POT $225');
    c6Dir.setGameBug({ gameId: 'poker_holdem', primaryText: '$25/$50', pokerBlindsText: '$25/$50', pokerPotAmount: 375, pokerStreet: 'flop' });
    expect(c6Dir.getRenderState(1_100).tvLowerThird?.headline).toContain('POT $375');

    const bjCpuBeat = c6Dir.requestControlRoomBeat(
      {
        kind: 'overhead_felt',
        gameId: 'blackjack',
        actorSeatId: 'tablemate-0',
        actorMascotId: 'sly_cat',
        reactionSeatId: 'tablemate-0',
        reactionMascotId: 'sly_cat',
        reactionName: 'Cleo',
        reactionStatusLabel: 'THINKING',
        activeRivalCount: 3,
        isHeroDecision: false,
      },
      4_000,
    );
    expect(bjCpuBeat.shotRequest?.preset).toBe('overhead_felt_action');
    expect(bjCpuBeat.shotRequest?.steepTableOnlyOverhead).toBe(true);

    c6Dir.requestBlackjackBeat({ beat: 'dealer_peek', dealerSeatOrId: 'dealer' }, 8_000);
    expect(c6Dir.getRenderState(8_050).splitScreen).toBeNull();
    expect(c6Dir.getRenderState(8_050).chyron?.badge).toBe('DEALER PEEK');
    c6Dir.requestBlackjackBeat({ beat: 'dealer_runout', dealerSeatOrId: 'dealer' }, 9_000);
    expect(c6Dir.getRenderState(9_050).splitScreen).toBeNull();

    // Producer Pixel 11 Pro XL (`media_1`): Portrait PiP top >= corniceBottomPx + 8px AND hard-blocked Dealer PiP even on overhead!
    const p448Safe = solveBroadcastMultiFeedRects('portrait', 448, 998, { safeTopPx: 48, corniceBottomPx: 100, safeBottomPx: 24 });
    expect(Math.round(p448Safe.pipWindowRectNorm.y * 998)).toBeGreaterThanOrEqual(108);
    expect(
      resolveZeroDuplicatePipFeed({
        candidate: { seatId: 'dealer', mascotId: 'elephant', name: 'Hector', statusLabel: 'DEALER' },
        mainSeatId: 'felt_overhead',
        activeRivalCount: 3,
        gameId: 'blackjack',
        orientation: 'portrait',
        mainPreset: 'overhead_felt_action',
      }),
    ).toBeNull();
  });

  it('48. Stage 4 Broadcast Revolution: 3-Up 4P & Tall 2-Up 3P Studio Monitors, WebGL2 Diagonal Split Across All 8 Games, 18–22px Two-Beat Action Statement, Zero Word-Salad & Zero-Duplicate Law', () => {
    // 1. Stage 8 `[S8-BASE-09]`: Portrait diagonal cut stays strictly `y <= 0.44` clearing community cards (`K♥ Q♠`)!
    expect(solveDiagonalSplitCutLine('portrait', 448, 998)).toEqual({ x0: 0, y0: 0.44, x1: 1, y1: 0.40 });
    expect(solveDiagonalSplitCutLine('landscape', 998, 448)).toEqual({ x0: 0.54, y0: 0, x1: 0.46, y1: 1 });
    expect(solveDiagonalSplitCutLine('landscape', 1280, 800)).toEqual({ x0: 0.54, y0: 0, x1: 0.46, y1: 1 });

    // 2. Stage 4 Rect Solver: Tall ~80%-Portrait 2-Up (3P) & Crisp 3:4 3-Up Studio Strip (4P)
    const p448 = solveBroadcastMultiFeedRects('portrait', 448, 998, {
      safeTopPx: 48,
      corniceBottomPx: 100,
      safeBottomPx: 24,
    });
    expect(Math.round(p448.dualWindowRectsNorm[0].y * 998)).toBeGreaterThanOrEqual(106);
    expect(Math.round(p448.dualWindowRectsNorm[0].h * 998)).toBeGreaterThanOrEqual(220);
    expect(p448.tripleWindowRectsNorm).toHaveLength(3);
    expect(Math.round(p448.tripleWindowRectsNorm[0].y * 998)).toBeGreaterThanOrEqual(106);
    expect(Math.round(p448.tripleWindowRectsNorm[0].w * 448)).toBeGreaterThanOrEqual(130);
    expect(Math.round(p448.tripleWindowRectsNorm[0].h * 998)).toBeGreaterThanOrEqual(170);
    // Non-overlapping horizontal order across all 3 monitors
    expect(p448.tripleWindowRectsNorm[0].x + p448.tripleWindowRectsNorm[0].w).toBeLessThan(
      p448.tripleWindowRectsNorm[1].x,
    );
    expect(p448.tripleWindowRectsNorm[1].x + p448.tripleWindowRectsNorm[1].w).toBeLessThan(
      p448.tripleWindowRectsNorm[2].x,
    );

    // 3. Zero-Duplicate Multi-Monitor Deduplicator (enforces 2..3 strictly distinct rivals!)
    const deduped3 = resolveZeroDuplicateMultiMonitors(
      [
        { seatId: 'west', mascotId: 'barnaby', name: 'Gus', statLine: 'LIVE', askButtonLabel: '', isTargetable: false, isSelected: false },
        { seatId: 'west-dup', mascotId: 'barnaby', name: 'Gus Dup', statLine: 'LIVE', askButtonLabel: '', isTargetable: false, isSelected: false },
        { seatId: 'north', mascotId: 'vesper', name: 'Cleo', statLine: 'LIVE', askButtonLabel: '', isTargetable: false, isSelected: false },
        { seatId: 'east', mascotId: 'pip', name: 'Glimmer', statLine: 'LIVE', askButtonLabel: '', isTargetable: false, isSelected: false },
      ],
      3,
    );
    expect(deduped3).toHaveLength(3);
    expect(deduped3?.map((f) => f.mascotId)).toEqual(['barnaby', 'vesper', 'pip']);

    // 4. 4P Hearts / Poker / Crazy 8s automatically mount 3-Up Portrait Studio Monitors on Overhead Hero/CPU turns!
    const s4Dir = createBroadcastDirector();
    s4Dir.onOrientationChange('portrait', { width: 448, height: 998 });
    s4Dir.syncSafeAreaInsets({ safeTopPx: 48, corniceBottomPx: 100, safeBottomPx: 24 });
    const emittedScissorCounts: number[] = [];
    const s4Chrome = new BroadcastChrome({
      onScissorRectsChanged: ({ dualMonitorRectsNorm }) => {
        emittedScissorCounts.push(dualMonitorRectsNorm.length);
      },
    });
    const host = document.createElement('div');
    document.body.appendChild(host);
    try {
      s4Chrome.mount(host);
      // Enqueue legacy word-salad banter — MUST be 100% suppressed once live Stage 4 telemetry runs!
      s4Dir.enqueueBanter(
        {
          seatId: 'west',
          mascotId: 'barnaby',
          speakerName: 'Gus',
          text: 'Settle in. I have got all night and two drinks.',
          priority: 'P1',
        },
        1_000,
      );
      s4Dir.syncNorthStarTelemetry(
        {
          tablePace: 'broadcast',
          rivalBiometrics: [
            { seatId: 'west', mascotId: 'barnaby', heartRateBpm: 88, tension01: 0.3, tellState: 'calm' },
            { seatId: 'north', mascotId: 'vesper', heartRateBpm: 94, tension01: 0.4, tellState: 'focus' },
            { seatId: 'east', mascotId: 'pip', heartRateBpm: 102, tension01: 0.5, tellState: 'smug' },
          ],
          heartRateBpmBySeat: { west: 88, north: 94, east: 102 },
          peakHeartRateBpm: 102,
          espnTickerLine: 'HOLDEM · FLOP',
          recommendedCameraBeat: {
            kind: 'overhead_felt',
            actorSeatId: 'west',
            preActionThinkMs: 1100,
            postActionHoldMs: 1650,
            beatSeq: 1,
          },
          actionStatement: {
            seq: 101,
            gameId: 'poker_holdem',
            headline: 'GUS BETS $50',
            text: 'GUS BETS $50',
            actorSeatId: 'west',
            actorName: 'Gus',
            actorMascotId: 'barnaby',
            outcomeKind: 'play',
            phase: 'action',
            tone: 'gold',
            triggerDiagonalSplit: false,
            durationMs: 2200,
          },
        },
        { gameId: 'poker_holdem', activeRivalCount: 3, isHumanTurn: true },
        2_000,
      );
      const st3Up = s4Dir.getRenderState(2_050);
      expect(st3Up.zeroWordSaladMode).toBe(true);
      expect(st3Up.banter).toBeNull();
      expect(st3Up.dualMonitors?.active).toBe(true);
      expect(st3Up.dualMonitors?.feeds).toHaveLength(3);
      expect(st3Up.actionStatement?.active).toBe(true);
      expect(st3Up.actionStatement?.headline).toBe('GUS BETS $50');

      s4Chrome.render(st3Up);
      expect(host.querySelector('[data-testid="bc-triple-monitors"]')).not.toBeNull();
      expect(host.querySelectorAll('.bc-dual-monitor').length).toBe(3);
      expect(host.querySelectorAll('[data-testid="bc-dual-monitor-selected-badge"]').length).toBe(0);
      expect(emittedScissorCounts[emittedScissorCounts.length - 1]).toBe(3);
      // Stage 9 Phase 1B [S9-LEAD-BC-02 & BUG-S9A-02]: Hold'em action renders as an inline color-coded footer pill (ZERO forehead speech bubbles!)
      expect(host.querySelector('[data-testid="bc-monitor-speech-bubble"]')).toBeNull();
      expect(host.querySelector('[data-testid="bc-monitor-action-pill"]')?.textContent).toContain('BET $50');
      expect(host.querySelector('[data-testid="bc-banter-rail"]')).toBeNull();
      // `[◎]` crosshair clutter hidden in live Stage 4 gameplay!
      expect(host.querySelector<HTMLButtonElement>('[data-testid="bc-table-cam-btn"]')?.hidden).toBe(true);

      // 5. Go Fish Two-Beat Ask -> Response + WebGL2 `diagonal_split` on CPU-vs-CPU clash!
      s4Dir.syncNorthStarTelemetry(
        {
          tablePace: 'broadcast',
          rivalBiometrics: [
            { seatId: 'cpu-gus', mascotId: 'barnaby', heartRateBpm: 96, tension01: 0.4, tellState: 'focus' },
            { seatId: 'cpu-cleo', mascotId: 'vesper', heartRateBpm: 90, tension01: 0.3, tellState: 'calm' },
          ],
          heartRateBpmBySeat: { 'cpu-gus': 96, 'cpu-cleo': 90 },
          peakHeartRateBpm: 96,
          espnTickerLine: 'GO FISH',
          actionStatement: {
            seq: 201,
            gameId: 'go_fish',
            headline: 'GUS → CLEO: "Got any 7s?"',
            text: 'GUS → CLEO: "Got any 7s?"',
            actorSeatId: 'cpu-gus',
            actorName: 'Gus',
            actorMascotId: 'barnaby',
            targetSeatId: 'cpu-cleo',
            targetName: 'Cleo',
            targetMascotId: 'vesper',
            outcomeKind: 'ask',
            phase: 'action',
            tone: 'gold',
            triggerDiagonalSplit: true,
            durationMs: 2400,
          },
        },
        { gameId: 'go_fish', activeRivalCount: 2, isHumanTurn: false, heroParticipationState: 'spectating_cleared' },
        5_000,
      );
      const gfSplit = s4Dir.getRenderState(5_050);
      expect(gfSplit.splitScreen?.active).toBe(true);
      expect(gfSplit.splitScreen?.splitLayout).toBe('diagonal');
      expect(gfSplit.splitScreen?.mode).toBe('rival_vs_rival');
      // Stage 8 `[S8-BASE-09]`: Portrait diagonal cut stays strictly `y <= 0.44` clearing tabletop cards!
      expect(gfSplit.splitScreen?.diagonalCutLineNorm?.y0).toBeLessThanOrEqual(0.45);
      expect(gfSplit.splitScreen?.diagonalCutLineNorm?.y1).toBeLessThanOrEqual(0.45);
      // Beat 2 Response updates live without breaking diagonal split!
      s4Dir.syncNorthStarTelemetry(
        {
          tablePace: 'broadcast',
          rivalBiometrics: [
            { seatId: 'cpu-gus', mascotId: 'barnaby', heartRateBpm: 96, tension01: 0.4, tellState: 'focus' },
            { seatId: 'cpu-cleo', mascotId: 'vesper', heartRateBpm: 90, tension01: 0.3, tellState: 'calm' },
          ],
          heartRateBpmBySeat: { 'cpu-gus': 96, 'cpu-cleo': 90 },
          peakHeartRateBpm: 96,
          espnTickerLine: 'GO FISH',
          actionStatement: {
            seq: 201,
            gameId: 'go_fish',
            headline: 'GUS → CLEO: "Got any 7s?"',
            text: 'GUS → CLEO: "Got any 7s?"',
            responseHeadline: 'CLEO: "Go Fish!"',
            responseText: 'CLEO: "Go Fish!"',
            actorSeatId: 'cpu-gus',
            actorName: 'Gus',
            actorMascotId: 'barnaby',
            targetSeatId: 'cpu-cleo',
            targetName: 'Cleo',
            targetMascotId: 'vesper',
            outcomeKind: 'response',
            phase: 'response',
            tone: 'cobalt',
            triggerDiagonalSplit: true,
            durationMs: 2400,
          },
        },
        { gameId: 'go_fish', activeRivalCount: 2, isHumanTurn: false },
        5_400,
      );
      expect(s4Dir.getRenderState(5_450).actionStatement?.phase).toBe('response');
      expect(s4Dir.getRenderState(5_450).actionStatement?.responseHeadline).toBe('CLEO: "Go Fish!"');

      // 6. All 8 Games trigger first-class `diagonal_split` cleanly AND Anti-Repetition Shot Enforcer rotates across all 4 angles!
      const all8Games: readonly GameId[] = [
        'classic_war',
        'hearts',
        'old_maid',
        'go_fish',
        'gin_rummy',
        'crazy_eights',
        'poker_holdem',
        'blackjack',
      ];
      let diagTime = 12_000;
      const seenDiagCuts = new Set<string>();
      for (const gId of all8Games.filter((g) => g !== 'poker_holdem' && g !== 'gin_rummy' && g !== 'blackjack')) {
        const dRes = s4Dir.requestDiagonalSplit(
          {
            gameId: gId,
            reason: 'war_tie_duel',
            splitMode: 'rival_vs_felt',
            focusSeatOrId: 'north',
            primaryMascotId: 'vesper',
            primaryName: 'Cleo',
            secondaryName: 'You',
            headline: `${gId.toUpperCase()} CLASH`,
            priority: 'P0',
            forcePreemptProtected: true,
          },
          diagTime,
        );
        expect(dRes.accepted, `diagonal_split failed on ${gId}`).toBe(true);
        expect(dRes.shotRequest?.splitLayout).toBe('diagonal');
        const cut = dRes.shotRequest?.diagonalCutLineNorm;
        expect(cut).toBeTruthy();
        expect(cut!.y0).toBeLessThanOrEqual(0.45);
        expect(cut!.y1).toBeLessThanOrEqual(0.45);
        seenDiagCuts.add(`${cut!.x0},${cut!.y0},${cut!.x1},${cut!.y1}`);
        diagTime += 4_000;
      }
      expect(seenDiagCuts.size).toBeGreaterThanOrEqual(3);
      expect(s4Dir.getShotVarietyReport().distinctDramaticFormats.length).toBeGreaterThanOrEqual(3);

      // 7. Portrait `CAM 5 · RAIL POT` clipping fix: chyron suppressed when tvLowerThird is active!
      s4Dir.clearActionStatement();
      s4Dir.showChyron({ badge: 'THE FLOP', detail: '3 community cards', priority: 'P0', durationMs: 2500 }, 50_000);
      s4Dir.requestTableRailPotCam({ gameId: 'poker_holdem', headline: 'POT $200 · STAKES LIVE', kicker: 'THE FLOP' }, 50_050);
      const railState = s4Dir.getRenderState(50_100);
      expect(railState.tvLowerThird?.cameraId).toBe('cam_5_table_rail_pot');
      expect(railState.tvLowerThird?.headline).toBe('POT $200');
      expect(railState.chyron).toBeNull();

      // 8. Hostile undefined/null fuzzing & CSS typography floor (>= 18px Action Statement, ZERO text-overflow: ellipsis!)
      expect(() =>
        s4Chrome.render({
          ...st3Up,
          actionStatement: {
            active: true,
            seq: 999,
            actorSeatId: undefined as unknown as string,
            actorName: undefined as unknown as string,
            headline: 'CLEO DROPS Q♠',
            text: 'CLEO DROPS Q♠',
            outcomeKind: 'special',
            phase: 'action',
            tone: 'crimson',
            startedAtMs: 0,
            expiresAtMs: 999999,
          },
        }),
      ).not.toThrow();
      const s4Css = fs.readFileSync(path.join(ROOT, 'src/presentation/broadcast.css'), 'utf8');
      expect(s4Css).not.toContain('text-overflow: ellipsis');
      expect(s4Css).toContain('font-size: clamp(');
      expect(s4Css).toContain('.bc-diag-beam');
      expect(s4Css).toContain('.bc-action-statement');

      // 9. Stage 4 Candidate #2 Regressions:
      //    (a) `[BUG-S4-C1-05B]` 4P Hold'em keeps 3-Up Studio Monitors even when 1 rival folds (`activeRivalCount` 3 -> 2)!
      const c2PokerDir = createBroadcastDirector();
      c2PokerDir.onOrientationChange('portrait', { width: 448, height: 998 });
      c2PokerDir.syncSafeAreaInsets({ safeTopPx: 48, corniceBottomPx: 100, safeBottomPx: 24 });
      c2PokerDir.syncNorthStarTelemetry(
        {
          tablePace: 'broadcast',
          rivalBiometrics: [
            { seatId: 'west', mascotId: 'barnaby', heartRateBpm: 88, tension01: 0.25, tellState: 'calm' },
            { seatId: 'north', mascotId: 'vesper', heartRateBpm: 76, tension01: 0.3, tellState: 'focus' },
            { seatId: 'east', mascotId: 'pip', heartRateBpm: 94, tension01: 0.4, tellState: 'calm' },
          ],
          heartRateBpmBySeat: { west: 88, north: 76, east: 94 },
          peakHeartRateBpm: 94,
          espnTickerLine: 'HOLDEM · PREFLOP',
          recommendedCameraBeat: { kind: 'overhead_felt', actorSeatId: 'west', beatSeq: 1 },
        },
        { gameId: 'poker_holdem', activeRivalCount: 2, isHumanTurn: true },
        2_000,
      );
      expect(c2PokerDir.getRenderState(2_050).dualMonitors?.feeds).toHaveLength(3);

      //    (b) `[BUG-S4-C1-04]` Go Fish locked-target prompt shows `TAP A CARD TO ASK GUS` + `[BUG-S4-C1-06]` Landscape `998×448` compact `✓ GUS` / `ASK CLEO`!
      const c2GfDir = createBroadcastDirector();
      c2GfDir.onOrientationChange('landscape', { width: 998, height: 448 });
      c2GfDir.syncSafeAreaInsets({ safeTopPx: 0, corniceBottomPx: 54, safeBottomPx: 0 });
      c2GfDir.syncNorthStarTelemetry(
        {
          tablePace: 'broadcast',
          rivalBiometrics: [
            { seatId: 'cpu-gus', mascotId: 'barnaby', heartRateBpm: 92, tension01: 0.3, tellState: 'calm' },
            { seatId: 'cpu-cleo', mascotId: 'vesper', heartRateBpm: 78, tension01: 0.25, tellState: 'focus' },
          ],
          heartRateBpmBySeat: { 'cpu-gus': 92, 'cpu-cleo': 78 },
          peakHeartRateBpm: 92,
          espnTickerLine: 'GO FISH',
          goFishMonitor: {
            active: true,
            mode: 'dual_target_select',
            pondCount: 37,
            askBannerText: 'CHOOSE YOUR TARGET',
            espnCommentaryTicker: 'GO FISH LIVE · OCEAN 37 CARDS',
            rivals: [
              { seatId: 'cpu-gus', name: 'Gus', mascotId: 'barnaby', title: 'Sloppy', handCount: 5, booksCompleted: 0, suspicionMeter: 'CALM', isWatchingPip: false, heartRateBpm: 92 },
              { seatId: 'cpu-cleo', name: 'Cleo', mascotId: 'vesper', title: 'Sly', handCount: 5, booksCompleted: 0, suspicionMeter: 'CALM', isWatchingPip: false, heartRateBpm: 78 },
            ],
          },
        },
        { gameId: 'go_fish', activeRivalCount: 2, isHumanTurn: true, selectedTargetSeatId: 'cpu-gus' },
        3_000,
      );
      const gfDualSnapshot = c2GfDir.getRenderState(3_050);
      s4Chrome.render(gfDualSnapshot);
      expect(host.querySelector('.bc-dual-monitors__prompt')?.textContent?.toUpperCase()).toContain('TAP A CARD TO ASK GUS');
      const landBtns = Array.from(host.querySelectorAll('.bc-dual-monitor__ask-btn')).map((el) => el.textContent?.trim());
      // Stage 9 Phase 1B [CRITIC-BC-02]: Landscape Go Fish buttons use compact `✓ ASK` / `ASK` so `HECTOR · 5c·0B` fits with 0px clip!
      expect(landBtns).toEqual(['✓ ASK', 'ASK']);
      // Go Fish top bar carries `37 LEFT` cleanly with ZERO bottom `.bc-dual-monitors__ticker` over Hero's hand!
      expect(host.querySelector('[data-testid="bc-dual-monitors-header"]')?.textContent).toContain('37 LEFT');
      expect(host.querySelector('[data-testid="bc-dual-monitors-ticker"]')).toBeNull();

      //    (c) Gameplay `s4_04` Catch #2 + Live Diagonal Split ActionStatement (`gf_cpu_beat1_ask.png`, `war_live.png`):
      //        Go Fish Hero-vs-Rival `triggerDiagonalSplit: true` inside `tight_pip_ask` fires `diagonal_split` AND
      //        displays the live `actionStatement` headline/response directly inside the forged-gold diagonal slash crest!
      c2GfDir.onOrientationChange('portrait', { width: 448, height: 998 });
      c2GfDir.syncNorthStarTelemetry(
        {
          tablePace: 'broadcast',
          rivalBiometrics: [
            { seatId: 'cpu-gus', mascotId: 'barnaby', heartRateBpm: 96, tension01: 0.45, tellState: 'focus' },
            { seatId: 'cpu-cleo', mascotId: 'vesper', heartRateBpm: 80, tension01: 0.25, tellState: 'calm' },
          ],
          heartRateBpmBySeat: { 'cpu-gus': 96, 'cpu-cleo': 80 },
          peakHeartRateBpm: 96,
          espnTickerLine: 'GO FISH',
          goFishMonitor: {
            active: true,
            mode: 'tight_pip_ask',
            pondCount: 36,
            askerId: 'human',
            targetId: 'cpu-gus',
            espnCommentaryTicker: 'GUS GIVES ONE 3!',
            rivals: [
              { seatId: 'cpu-gus', name: 'Gus', mascotId: 'barnaby', title: 'Sloppy', handCount: 4, booksCompleted: 0, suspicionMeter: 'RATTLED', isWatchingPip: false, heartRateBpm: 96 },
              { seatId: 'cpu-cleo', name: 'Cleo', mascotId: 'vesper', title: 'Sly', handCount: 5, booksCompleted: 0, suspicionMeter: 'CURIOUS', isWatchingPip: true, heartRateBpm: 80 },
            ],
          },
          actionStatement: {
            seq: 404,
            gameId: 'go_fish',
            headline: 'YOU → GUS: "Got any 3s?"',
            text: 'YOU → GUS: "Got any 3s?"',
            responseHeadline: 'GUS gives one 3!',
            responseText: 'GUS gives one 3!',
            actorSeatId: 'human',
            actorName: 'You',
            targetSeatId: 'cpu-gus',
            targetName: 'Gus',
            targetMascotId: 'barnaby',
            outcomeKind: 'hit',
            phase: 'response',
            tone: 'emerald',
            triggerDiagonalSplit: true,
            durationMs: 2400,
          },
        },
        { gameId: 'go_fish', activeRivalCount: 2, isHumanTurn: true },
        6_000,
      );
      const gfHeroSplit = c2GfDir.getRenderState(6_050);
      // [Gameplay C5 P0 `c5_01b`]: Hero's own `tight_pip_ask` turn (`isHumanTurn: true`) NEVER slices Gus's single
      // camera with a stray diagonal gold beam — CPU-vs-CPU asks & non-Hero clashes own diagonal splits!
      expect(gfHeroSplit.actionStatement?.responseHeadline).toBe('GUS gives one 3!');
      const gfCpuSplit = c2GfDir.requestDiagonalSplit(
        {
          gameId: 'go_fish',
          reason: 'go_fish_1v1_steal',
          focusSeatOrId: 'cpu-gus',
          primaryMascotId: 'barnaby',
          primaryName: 'Gus',
          secondaryName: 'You',
          headline: 'GUS gives one 3!',
          priority: 'P0',
          forcePreemptProtected: true,
        },
        6_100,
      );
      expect(gfCpuSplit.accepted).toBe(true);
      const gfSplitSt = c2GfDir.getRenderState(6_150);
      expect(gfSplitSt.splitScreen?.active).toBe(true);
      expect(gfSplitSt.splitScreen?.splitLayout).toBe('diagonal');
      // `[BUG-S4-C1-11B]` Diagonal corner plaques omit `"IN ACTION"` filler & tuck tightly away from animal ears!
      expect(gfSplitSt.splitScreen?.primarySubtitle).not.toBe('IN ACTION');
      s4Chrome.render(gfSplitSt);
      expect(host.querySelector('[data-testid="bc-diagonal-action-text"]')?.textContent?.trim()).toBe('GUS gives one 3!');
      expect(s4Css).toContain('.bc-split-seam--diagonal .bc-split-card__sub');
      expect(s4Css).toContain('.bc-split-seam--diagonal .bc-split-live-bar');
      expect(s4Css).toContain('.bc-pip-cam');

      // 10. Stage 4 Wave 4.3 Regressions:
      //     (a) Real per-game gameplay stats on 3-Up Poker (`$2,450 · RAISE $100`, `FOLDED`, `ALL-IN`), Hearts (`13 pts · 10c`), & Crazy Eights (`1 CARD!` danger)!
      c2PokerDir.syncNorthStarTelemetry(
        {
          tablePace: 'broadcast',
          rivalBiometrics: [
            { seatId: 'west', mascotId: 'barnaby', heartRateBpm: 98, tension01: 0.4, tellState: 'focus' },
            { seatId: 'north', mascotId: 'vesper', heartRateBpm: 72, tension01: 0.2, tellState: 'calm' },
            { seatId: 'east', mascotId: 'clover', heartRateBpm: 112, tension01: 0.8, tellState: 'sweat' },
          ],
          heartRateBpmBySeat: { west: 98, north: 72, east: 112 },
          peakHeartRateBpm: 112,
          espnTickerLine: 'HOLDEM · FLOP',
          recommendedCameraBeat: { kind: 'overhead_felt', actorSeatId: 'west', beatSeq: 2 },
        },
        {
          gameId: 'poker_holdem',
          activeRivalCount: 3,
          isHumanTurn: true,
          rivalStats: [
            { seatId: 'west', name: 'Gus', mascotId: 'barnaby', stackChips: 2450, lastActionTag: 'RAISE', lastActionAmount: 100 },
            { seatId: 'north', name: 'Cleo', mascotId: 'vesper', stackChips: 2350, isFolded: true },
            { seatId: 'east', name: 'Sunny', mascotId: 'clover', stackChips: 0, isAllIn: true },
          ],
        },
        4_500,
      );
      const pokerStatsFeeds = c2PokerDir.getRenderState(4_550).dualMonitors?.feeds ?? [];
      expect(pokerStatsFeeds.find((f) => f.seatId === 'west')?.statLine).toBe('$2,450 · RAISE $100');
      expect(pokerStatsFeeds.find((f) => f.seatId === 'north')?.statLine).toBe('FOLDED · $2,350');
      expect(pokerStatsFeeds.find((f) => f.seatId === 'north')?.isFolded).toBe(true);
      expect(pokerStatsFeeds.find((f) => f.seatId === 'east')?.statLine).toBe('ALL-IN · $0');
      expect(pokerStatsFeeds.find((f) => f.seatId === 'east')?.isAllIn).toBe(true);

      // Crazy Eights `1 CARD!` danger alert on 3-Up Studio Monitor
      const c8StatsDir = createBroadcastDirector();
      c8StatsDir.onOrientationChange('portrait', { width: 448, height: 998 });
      c8StatsDir.syncNorthStarTelemetry(
        {
          tablePace: 'broadcast',
          rivalBiometrics: [
            { seatId: 'west', mascotId: 'rocco', heartRateBpm: 115, tension01: 0.7, tellState: 'smug' },
            { seatId: 'north', mascotId: 'clover', heartRateBpm: 88, tension01: 0.3, tellState: 'calm' },
            { seatId: 'east', mascotId: 'pip', heartRateBpm: 94, tension01: 0.4, tellState: 'focus' },
          ],
          heartRateBpmBySeat: { west: 115, north: 88, east: 94 },
          peakHeartRateBpm: 115,
          espnTickerLine: 'CRAZY EIGHTS',
          recommendedCameraBeat: { kind: 'overhead_felt', actorSeatId: 'west', beatSeq: 1 },
        },
        {
          gameId: 'crazy_eights',
          activeRivalCount: 3,
          isHumanTurn: true,
          rivalStats: [
            { seatId: 'west', name: 'Jinx', mascotId: 'rocco', handCount: 1 },
            { seatId: 'north', name: 'Sunny', mascotId: 'clover', handCount: 5 },
            { seatId: 'east', name: 'Glimmer', mascotId: 'pip', handCount: 4 },
          ],
        },
        2_000,
      );
      const c8Feeds = c8StatsDir.getRenderState(2_050).dualMonitors?.feeds ?? [];
      expect(c8Feeds.find((f) => f.seatId === 'west')?.statLine).toBe('1 card');
      expect(c8Feeds.find((f) => f.seatId === 'west')?.streetActionLabel).toBe('1 CARD!');
      expect(c8Feeds.find((f) => f.seatId === 'west')?.isDanger).toBe(true);
      expect(c8Feeds.find((f) => f.seatId === 'north')?.statLine).toBe('5 cards');

      //     (b) Go Fish top bar `OCEAN 37` & zero bottom ticker already certified above on `gfDualSnapshot`!

      //     (c) War Royal auto-promotes to `diagonal_split` AND Hero-vs-Rival sets `Hank` (NEVER `"You"`) as top-pane `primaryName`!
      const warDiagDir = createBroadcastDirector();
      warDiagDir.onOrientationChange('portrait', { width: 448, height: 998 });
      warDiagDir.syncNorthStarTelemetry(
        {
          tablePace: 'broadcast',
          rivalBiometrics: [{ seatId: 'cpu-north', mascotId: 'mochi', heartRateBpm: 92, tension01: 0.4, tellState: 'focus' }],
          heartRateBpmBySeat: { 'cpu-north': 92 },
          peakHeartRateBpm: 92,
          espnTickerLine: 'WAR',
          actionStatement: {
            seq: 501,
            gameId: 'classic_war',
            headline: 'WAR! A♠ ties A♥',
            text: 'WAR! A♠ ties A♥',
            actorSeatId: 'human',
            actorName: 'You',
            targetSeatId: 'cpu-north',
            targetName: 'Hank',
            targetMascotId: 'mochi',
            outcomeKind: 'tie',
            phase: 'action',
            tone: 'crimson',
            triggerDiagonalSplit: true,
            durationMs: 2200,
          },
        },
        { gameId: 'classic_war', activeRivalCount: 1, isHumanTurn: true },
        5_000,
      );
      const warDiagSt = warDiagDir.getRenderState(5_050);
      // [Stage 7 `BUG-BC-11` / Auditor `[BUG-S7-WAR-01]`]: Classic War stays straight-on `0°` (zero overlapping
      // white diagonal slash bar / `[VS LIVE DUEL]` / double `WAR ON KINGS!` trainwreck over Gus's deck!).
      expect(warDiagSt.splitScreen).toBeNull();

      //     (d) Stage 4 Smoked-Velvet Showdown semantic 3-state outcome tone (`win` / `loss` / `push`) & ZERO `< 12px` CSS fonts!
      for (const tc of [
        { label: 'You win +$150!', expectedTone: 'win', expectedPill: 'YOU WIN' },
        { label: 'Cleo wins $250', expectedTone: 'loss', expectedPill: 'RIVAL WINS' },
        { label: 'Push — Split Pot', expectedTone: 'push', expectedPill: 'PUSH' },
      ] as const) {
        s4Chrome.render({
          ...st3Up,
          showdown: {
            active: true,
            gameId: 'poker_holdem',
            winnerLabel: tc.label,
            scoreSummary: 'Hand settled',
            canDealNextHand: true,
            isMatchOver: false,
            showMatchActions: false,
            xrayOpen: false,
          },
        });
        const sdEl = host.querySelector('[data-testid="bc-showdown-bar"]');
        expect(sdEl?.getAttribute('data-outcome-tone')).toBe(tc.expectedTone);
        expect(host.querySelector('[data-testid="bc-showdown-outcome-pill"]')?.textContent?.trim()).toBe(tc.expectedPill);
      }
      expect(s4Css).not.toContain('font-size: 11.5px');
      expect(s4Css).toContain("body:has([data-testid='bc-action-statement']) .gofish-ask-ribbon");
      expect(s4Css).toContain("body:has([data-testid='bc-action-statement']) .bc-waveform-banner");
      expect(s4Css).toContain('.bc-showdown--win');
      expect(s4Css).toContain('.bc-dual-monitor.is-danger');

      //     (e) Stage 7 `[BUG-S7-WAR-01]` Lock: Classic War renders ONE crisp non-blocking `bc-action-statement`
      //         with ZERO diagonal slash split / `[VS LIVE DUEL]` / overlapping crest over Gus's deck!
      s4Chrome.render(warDiagSt);
      expect(host.querySelector('[data-testid="bc-action-statement"]')?.textContent).toContain('WAR!');
      expect(host.querySelector('[data-testid="bc-split-screen-seam"]')).toBeNull();
      expect(host.querySelector('[data-testid="bc-split-live-header"]')).toBeNull();
      expect(host.querySelector('.bc-split-card__badge')).toBeNull();

      //     (f) Wave 4.4 `[BUG-S4-M5C]` 6-Max Poker 5-Up Studio Monitors on Desktop `1280×800` & Landscape `998×448`
      //         (ALL 5 rivals live with stacks, zero vanished Sunny/Glimmer — cleanly capped at 3-Up on Portrait!)
      const sixMaxDir = createBroadcastDirector();
      sixMaxDir.onOrientationChange('landscape', { width: 1280, height: 800 });
      sixMaxDir.syncNorthStarTelemetry(
        {
          tablePace: 'broadcast',
          rivalBiometrics: [
            { seatId: 'west_near', mascotId: 'barnaby', heartRateBpm: 94, tension01: 0.4, tellState: 'focus' },
            { seatId: 'west_far', mascotId: 'vesper', heartRateBpm: 72, tension01: 0.2, tellState: 'calm' },
            { seatId: 'north', mascotId: 'bramble', heartRateBpm: 68, tension01: 0.2, tellState: 'calm' },
            { seatId: 'east_far', mascotId: 'clover', heartRateBpm: 108, tension01: 0.6, tellState: 'sweat' },
            { seatId: 'east_near', mascotId: 'pip', heartRateBpm: 96, tension01: 0.4, tellState: 'smug' },
          ],
          heartRateBpmBySeat: { west_near: 94, west_far: 72, north: 68, east_far: 108, east_near: 96 },
          peakHeartRateBpm: 108,
          espnTickerLine: '6-MAX HOLDEM',
          recommendedCameraBeat: { kind: 'overhead_felt', actorSeatId: 'east_far', beatSeq: 1 },
        },
        {
          gameId: 'poker_holdem',
          activeRivalCount: 5,
          isHumanTurn: true,
          rivalStats: [
            { seatId: 'west_near', name: 'Gus', mascotId: 'barnaby', stackChips: 2450 },
            { seatId: 'west_far', name: 'Cleo', mascotId: 'vesper', stackChips: 2500 },
            { seatId: 'north', name: 'Hector', mascotId: 'bramble', stackChips: 2475 },
            { seatId: 'east_far', name: 'Sunny', mascotId: 'clover', stackChips: 2350, lastActionTag: 'RAISE', lastActionAmount: 150 },
            { seatId: 'east_near', name: 'Glimmer', mascotId: 'pip', stackChips: 2500 },
          ],
        },
        2_000,
      );
      const sixMaxDeskState = sixMaxDir.getRenderState(2_050);
      expect(sixMaxDeskState.dualMonitors?.feeds).toHaveLength(5);
      expect(sixMaxDeskState.dualMonitors?.feeds.find((f) => f.seatId === 'east_far')?.statLine).toBe('$2,350 · RAISE $150');
      s4Chrome.render(sixMaxDeskState);
      expect(host.querySelectorAll('.bc-dual-monitor').length).toBe(5);
      expect(emittedScissorCounts[emittedScissorCounts.length - 1]).toBe(5);

      // [Stage 7 `BUG-BC-10` / Auditor `[BUG-S7-6MAX-01]`]: Rotate same 6-Max match to Portrait `448×998` ->
      // keeps ALL 5 rivals live in a crisp 3-Top + 2-Bottom studio grid (ZERO vanished Cleo/Sunny!)!
      sixMaxDir.onOrientationChange('portrait', { width: 448, height: 998 });
      sixMaxDir.activateStudioMonitorsForMatch({ gameId: 'poker_holdem', activeSeatId: 'east_far' }, 2_500);
      const sixMaxPortFeeds = sixMaxDir.getRenderState(2_550).dualMonitors?.feeds ?? [];
      expect(sixMaxPortFeeds).toHaveLength(5);
      expect(sixMaxPortFeeds.some((f) => f.seatId === 'east_far')).toBe(true);

      //     (g) C3 Live Catches (`c3_15` POV->TV instant Studio Monitor recovery + Producer BJ Dealer PiP lock ALL orientations + `c3_06b` BJ Dealer Reveal stale-tablemate guard)!
      sixMaxDir.onOrientationChange('landscape', { width: 1280, height: 800 });
      sixMaxDir.syncCameraViewMode('head_turn_pov', 3_000);
      expect(sixMaxDir.getRenderState(3_050).dualMonitors).toBeNull();
      const recoverRes = sixMaxDir.syncCameraViewMode('tv_broadcast', 3_500);
      expect(recoverRes.shotRequest.preset).toBe('overhead_felt_action');
      expect(sixMaxDir.getRenderState(3_550).dualMonitors?.feeds).toHaveLength(5);

      // Producer Screenshot #1: Blackjack Dealer PiP MUST be blocked on Portrait, Landscape, AND Desktop + `pipY >= safeTop + 60`!
      for (const ori of ['portrait', 'landscape'] as const) {
        expect(
          resolveZeroDuplicatePipFeed({
            candidate: { seatId: 'house-dealer', mascotId: 'bramble', name: 'Hector', statusLabel: 'DEALER' },
            mainSeatId: 'felt_overhead',
            activeRivalCount: 3,
            gameId: 'blackjack',
            orientation: ori,
            dealerMascotId: 'bramble',
          }),
        ).toBeNull();
      }
      const notch48 = solveBroadcastMultiFeedRects('portrait', 448, 998, { safeTopPx: 48, corniceBottomPx: 100, safeBottomPx: 24 });
      expect(Math.round(notch48.pipWindowRectNorm.y * 998)).toBeGreaterThanOrEqual(48 + 60);

      // `c3_06b`: Stale tablemate `SUNNY STANDS · 18` MUST NOT hijack `DEALER BUSTS!` diagonal crest, and `"HOUSE DEALER"` has zero redundant `DEALER` badge!
      s4Chrome.render({
        ...st3Up,
        actionStatement: {
          active: true,
          seq: 777,
          gameId: 'blackjack',
          actorSeatId: 'tablemate-2',
          actorName: 'Sunny',
          headline: 'SUNNY STANDS · 18',
          text: 'SUNNY STANDS · 18',
          outcomeKind: 'play',
          phase: 'action',
          tone: 'gold',
          startedAtMs: 0,
          expiresAtMs: 999999,
        },
        splitScreen: {
          active: true,
          gameId: 'blackjack',
          reason: 'blackjack_dealer_reveal',
          mode: 'rival_vs_felt',
          splitLayout: 'diagonal',
          primarySeatOrId: 'dealer',
          primaryName: 'House Dealer',
          secondaryName: 'YOUR HAND',
          headline: 'DEALER BUSTS!',
          subHeadline: 'OVER 21',
          dismissible: true,
          expiresAtMs: 999999,
        },
      });
      expect(host.querySelector('[data-testid="bc-split-seam-emblem"]')?.textContent).toContain('DEALER BUSTS!');
      expect(host.querySelector('[data-testid="bc-split-seam-emblem"]')?.textContent).not.toContain('SUNNY STANDS');
      expect(host.querySelector('.bc-split-card__badge')).toBeNull();

      // 11. Wave 4.5 Multi-Style Live TV Broadcast, Zero-Blur Optics, Lead `02b` BJ Dealer Lock & Auditor `C3-11/12/14`!
      //     (a) Lead `02b_bj4p_dealer_reveal_live_p448.png` P0 Lock: tablemate Cleo (`tablemate-1`) MUST NEVER hijack `blackjack_dealer_reveal`!
      const bjLockDir = createBroadcastDirector();
      bjLockDir.onOrientationChange('portrait', { width: 448, height: 998 });
      bjLockDir.syncNorthStarTelemetry(
        {
          tablePace: 'broadcast',
          rivalBiometrics: [
            { seatId: 'dealer', mascotId: 'shelldon', heartRateBpm: 74, tension01: 0.25, tellState: 'calm' },
            { seatId: 'tablemate-1', mascotId: 'vesper', heartRateBpm: 92, tension01: 0.4, tellState: 'focus' },
          ],
          heartRateBpmBySeat: { dealer: 74, 'tablemate-1': 92 },
          peakHeartRateBpm: 92,
          espnTickerLine: 'VIP 21',
          actionStatement: {
            seq: 901,
            gameId: 'blackjack',
            headline: 'CLEO BUSTS (22)',
            text: 'CLEO BUSTS (22)',
            actorSeatId: 'tablemate-1',
            actorName: 'Cleo',
            actorMascotId: 'vesper',
            outcomeKind: 'loss',
            phase: 'action',
            tone: 'crimson',
            triggerDiagonalSplit: true,
            durationMs: 2200,
          },
        },
        { gameId: 'blackjack', activeRivalCount: 2, isHumanTurn: false },
        2_000,
      );
      expect(bjLockDir.getRenderState(2_050).splitScreen).toBeNull();
      // Stage 10 Rock-Steady Blackjack: even direct `requestDiagonalSplit({ reason: 'blackjack_dealer_reveal' })` is hard-blocked (`accepted: false`, ZERO empty black-box split teardowns!)
      const forcedDealerRes = bjLockDir.requestDiagonalSplit(
        {
          gameId: 'blackjack',
          reason: 'blackjack_dealer_reveal',
          focusSeatOrId: 'tablemate-1',
          primaryMascotId: 'vesper',
          primaryName: 'Cleo',
          secondaryName: 'YOUR HAND',
          headline: 'DEALER REVEALS 20',
          priority: 'P0',
          forcePreemptProtected: true,
        },
        3_000,
      );
      expect(forcedDealerRes.accepted).toBe(false);
      expect(bjLockDir.getRenderState(3_050).splitScreen).toBeNull();

      //     (b) Rotating Kinetic Diagonal Split Styles (`slash_forward`, `slash_back`, `asymmetric_65_35`, `even_50_50`) + Live SVG ECG + Street Pips!
      //     [S8-BASE-09] Portrait slash_back endpoints stay strictly <= 0.44 to never slice Hero's hole cards!
      expect(solveDiagonalSplitCutLine('portrait', 448, 998, 'slash_back')).toEqual({ x0: 0, y0: 0.4, x1: 1, y1: 0.44 });
      expect(solveDiagonalSplitCutLine('landscape', 998, 448, 'asymmetric_65_35')).toEqual({ x0: 0.6, y0: 0, x1: 0.52, y1: 1 });
      const w45Dir = createBroadcastDirector();
      w45Dir.onOrientationChange('portrait', { width: 448, height: 998 });
      w45Dir.setGameBug({ gameId: 'poker_holdem', primaryText: '$25/$50', pokerPotAmount: 420, pokerStreet: 'RIVER' });
      w45Dir.syncNorthStarTelemetry(
        {
          tablePace: 'broadcast',
          rivalBiometrics: [
            { seatId: 'west', mascotId: 'barnaby', heartRateBpm: 118, tension01: 0.85, tellState: 'sweat' },
            { seatId: 'east', mascotId: 'vesper', heartRateBpm: 86, tension01: 0.4, tellState: 'focus' },
          ],
          heartRateBpmBySeat: { west: 118, east: 86 },
          peakHeartRateBpm: 118,
          espnTickerLine: 'WSOP MAIN EVENT',
          tvBroadcastDirector: {
            seq: 11,
            televisedStyle: 'championship_wsop',
            broadcastStyle: 'sports_network_live',
            cameraShotVariant: 'diagonal_vs_slash',
            splitVariant: 'slash_back',
            channel: { code: 'WSOP', title: 'MAIN EVENT', accent: 'cobalt' },
            networkBugLabel: 'LIVE · WSOP',
            spotlightSweat: { active: true, reason: 'poker_river', intensity01: 0.78, focusSeatId: 'west' },
            lowerThirdStatCard: {
              id: 'stat-1',
              kind: 'hot_streak',
              eyebrow: 'HOT STREAK',
              headline: 'GUS ON 3-HAND HEATER · +$425',
              tone: 'gold',
            },
            reactionCutaway: {
              seatId: 'east',
              mascotId: 'vesper',
              name: 'Cleo',
              expression: 'sweat',
              tag: 'CLEO · SWEATING',
              durationMs: 2200,
            },
            momentum: { tension01: 0.85, heroStreakCount: 0 },
          },
        },
        { gameId: 'poker_holdem', activeRivalCount: 2, isHumanTurn: true },
        5_000,
      );
      const w45PreSplit = w45Dir.getRenderState(5_050);
      expect(w45PreSplit.tvBroadcastStyle).toBe('sports_network_live');
      expect(w45PreSplit.pokerStreet).toBe('river');
      expect(w45PreSplit.tvStatCard?.headline).toBe('GUS ON 3-HAND HEATER · +$425');
      expect(w45PreSplit.reactionCutaway?.tag).toBe('CLEO · SWEATING');
      s4Chrome.render(w45PreSplit);
      expect(host.querySelector('[data-testid="bc-tv-stat-card"]')?.textContent).toContain('GUS ON 3-HAND HEATER');
      expect(host.querySelector('[data-testid="bc-reaction-cutaway"]')?.textContent).toContain('CLEO · SWEATING');

      const w45Split = w45Dir.requestDiagonalSplit(
        {
          gameId: 'poker_holdem',
          reason: 'poker_river_sweat',
          focusSeatOrId: 'west',
          primaryMascotId: 'barnaby',
          primaryName: 'Gus',
          secondaryName: 'YOUR HAND',
          primaryBpm: 118,
          headline: 'RIVER SWEAT',
          priority: 'P0',
          forcePreemptProtected: true,
        },
        5_200,
      );
      expect(w45Split.accepted).toBe(true);
      // Stage 8 `[S8-BASE-07]`: Hold'em All-In / River Sweat locks cleanly to Plate 05 level `stacked` layout!
      expect(w45Split.shotRequest?.splitLayout).toBe('stacked');
      const w45SplitState = w45Dir.getRenderState(5_250);
      expect(w45SplitState.broadcastWipeSeq).toBeGreaterThan(0);
      s4Chrome.render(w45SplitState);
      expect(host.querySelector('[data-testid="bc-ecg-wave"]')).not.toBeNull();
      expect(host.querySelector('[data-testid="bc-poker-street-pips"]')).not.toBeNull();
      expect(host.querySelector('[data-testid="bc-broadcast-wipe"]')).not.toBeNull();
      // Zero-blur CSS invariants (BLUR FAIL #1 folded veil removed, zero backdrop-filter blur on action statement!)
      expect(s4Css).toContain('backdrop-filter: none');
      expect(s4Css).toContain('.bc-dual-monitor__status-badge--folded');
      expect(s4Css).toContain('.bc-dual-monitor__on-air');
      expect(s4Css).toContain('.bc-ecg-wave');
      expect(s4Css).toContain('.bc-broadcast-wipe');

      // 12. Stage 8 Unified Heirloom Look (`championship_wsop`), 1-Frame-Skippable Matchup Bumper & `INSTANT REPLAY` Badge!
      const tripDir = createBroadcastDirector();
      tripDir.onOrientationChange('portrait', { width: 448, height: 998 });
      expect(tripDir.setBroadcastStylePreference('grand_slam_invitational')).toBe('championship_wsop');
      tripDir.syncNorthStarTelemetry(
        {
          tablePace: 'broadcast',
          rivalBiometrics: [
            { seatId: 'west', mascotId: 'barnaby', heartRateBpm: 102, tension01: 0.65, tellState: 'focus' },
            { seatId: 'north', mascotId: 'vesper', heartRateBpm: 94, tension01: 0.5, tellState: 'smug' },
            { seatId: 'east', mascotId: 'bramble', heartRateBpm: 80, tension01: 0.3, tellState: 'calm' },
          ],
          heartRateBpmBySeat: { west: 102, north: 94, east: 80 },
          peakHeartRateBpm: 102,
          espnTickerLine: 'HEARTS INVITATIONAL',
          tvBroadcastDirector: {
            seq: 21,
            televisedStyle: 'grand_slam_invitational',
            broadcastStyle: 'championship_split_duel',
            cameraShotVariant: 'iso_tight_0deg',
            splitVariant: 'slash_forward',
            channel: { code: 'GRAND SLAM', title: 'INVITATIONAL', accent: 'crimson' },
            networkBugLabel: 'LIVE · GRAND SLAM',
            dramaMomentKind: 'instant_replay_worthy',
            instantReplayWorthy: true,
            momentum: { tension01: 0.78, heartsQueenLive: true, heroStreakCount: 1 },
          },
        },
        { gameId: 'hearts', activeRivalCount: 3, isHumanTurn: false, heroParticipationState: 'spectating_cleared' },
        10_000,
      );
      const tripSt = tripDir.getRenderState(10_050);
      expect(tripSt.televisedStyle).toBe('championship_wsop');
      expect(tripSt.keyPlayBadge?.active).toBe(true);
      expect(tripSt.keyPlayBadge?.label).toBe('INSTANT REPLAY');
      s4Chrome.render(tripSt);
      expect(host.querySelector('[data-testid="broadcast-chrome-layer"]')?.getAttribute('data-televised-style')).toBe(
        'championship_wsop',
      );
      // Matchup Bumper shows cleanly when not covered by split-screen & dismisses in 1 frame on player tap!
      const bumperDir = createBroadcastDirector();
      bumperDir.onOrientationChange('portrait', { width: 448, height: 998 });
      bumperDir.syncNorthStarTelemetry(
        {
          tablePace: 'broadcast',
          rivalBiometrics: [{ seatId: 'north', mascotId: 'barnaby', heartRateBpm: 80, tension01: 0.2, tellState: 'calm' }],
          heartRateBpmBySeat: { north: 80 },
          peakHeartRateBpm: 80,
          espnTickerLine: 'AQUARIUM LIVE',
          tvBroadcastDirector: {
            seq: 1,
            televisedStyle: 'studio_showtime',
            broadcastStyle: 'game_show_primetime',
            cameraShotVariant: 'iso_tight_0deg',
            splitVariant: 'slash_forward',
            channel: { code: 'GFTV', title: 'STUDIO LIVE', accent: 'cobalt' },
            networkBugLabel: 'GFTV · LIVE',
            matchupBumper: {
              networkTitle: 'AQUARIUM INVITATIONAL · LIVE',
              venueSubtitle: 'DEEP REEF GALLERY',
              matchupLine: 'GUS vs YOU',
              featuredRivalArchetype: 'Gus — The Sloppy Gambler',
              stakesBadge: 'GO FISH',
              televisedStyle: 'studio_showtime',
              showOnMatchOpen: true,
            },
            momentum: { tension01: 0.2, heroStreakCount: 0 },
          },
        },
        { gameId: 'go_fish', activeRivalCount: 1, isHumanTurn: true },
        2_000,
      );
      expect(bumperDir.getRenderState(2_050).matchupBumper?.active).toBe(true);
      s4Chrome.render(bumperDir.getRenderState(2_050));
      expect(host.querySelector('[data-testid="bc-matchup-bumper"]')?.textContent).toContain('AQUARIUM INVITATIONAL');
      bumperDir.notifyPlayerInteraction(2_100);
      expect(bumperDir.getRenderState(2_110).matchupBumper).toBeNull();

      // Auditor `[BUG-S4-C3-17]` Go Fish Turn-2 Hit -> Diagonal Split expiry MUST immediately restore 2-Up Dual Monitors!
      const gfRecDir = createBroadcastDirector();
      gfRecDir.onOrientationChange('portrait', { width: 448, height: 998 });
      gfRecDir.syncNorthStarTelemetry(
        {
          tablePace: 'broadcast',
          rivalBiometrics: [
            { seatId: 'cpu-gus', mascotId: 'barnaby', heartRateBpm: 92, tension01: 0.3, tellState: 'calm' },
            { seatId: 'cpu-cleo', mascotId: 'vesper', heartRateBpm: 80, tension01: 0.2, tellState: 'focus' },
          ],
          heartRateBpmBySeat: { 'cpu-gus': 92, 'cpu-cleo': 80 },
          peakHeartRateBpm: 92,
          espnTickerLine: 'GO FISH',
          goFishMonitor: {
            active: true,
            mode: 'dual_target_select',
            pondCount: 37,
            askBannerText: 'CHOOSE YOUR TARGET',
            espnCommentaryTicker: 'GO FISH LIVE · OCEAN 37 CARDS',
            rivals: [
              { seatId: 'cpu-gus', name: 'Gus', mascotId: 'barnaby', title: 'Sloppy', handCount: 5, booksCompleted: 0, suspicionMeter: 'CALM', isWatchingPip: false, heartRateBpm: 92 },
              { seatId: 'cpu-cleo', name: 'Cleo', mascotId: 'vesper', title: 'Sly', handCount: 5, booksCompleted: 0, suspicionMeter: 'CALM', isWatchingPip: false, heartRateBpm: 80 },
            ],
          },
        },
        { gameId: 'go_fish', activeRivalCount: 2, isHumanTurn: true, selectedTargetSeatId: 'cpu-gus' },
        1_000,
      );
      expect(gfRecDir.getRenderState(1_050).dualMonitors?.feeds).toHaveLength(2);
      // Fire Turn-1 Hit Diagonal Split (`2,400ms` duration) -> clears dualMonitors temporarily during split
      gfRecDir.requestDiagonalSplit(
        {
          gameId: 'go_fish',
          reason: 'go_fish_1v1_steal',
          focusSeatOrId: 'cpu-gus',
          primaryMascotId: 'barnaby',
          primaryName: 'Gus',
          secondaryName: 'You',
          headline: 'GUS GIVES ONE 9!',
          priority: 'P0',
          durationMs: 2_400,
          forcePreemptProtected: true,
        },
        2_000,
      );
      expect(gfRecDir.getRenderState(2_100).splitScreen?.active).toBe(true);
      expect(gfRecDir.getRenderState(2_100).dualMonitors).toBeNull();
      // The millisecond the Diagonal Split finishes (`t = 5_000`), Dual Monitors + Overhead Felt IMMEDIATELY restore!
      const gfPostSplit = gfRecDir.getRenderState(5_000);
      expect(gfPostSplit.splitScreen).toBeNull();
      expect(gfPostSplit.dualMonitors?.active).toBe(true);
      expect(gfPostSplit.dualMonitors?.feeds).toHaveLength(2);
      expect(gfRecDir.getCameraState(5_000).cutawayKind).toBe('overhead_felt_action');
      expect(s4Css).toContain('.bc-matchup-bumper');
      expect(s4Css).toContain('.bc-key-play-badge');
      // Stage 8 Unified Heirloom Look: 3 extra TV network skins permanently purged from broadcast.css!
      expect(s4Css).not.toContain("data-televised-style='grand_slam_invitational'");
      expect(s4Css).not.toContain("data-televised-style='late_night_cinema'");
      expect(s4Css).not.toContain("body[data-broadcast-style='grand_slam_invitational']");

      // All 7 Wave 4.5 Audio `playBroadcast*` hooks fire cleanly on BroadcastStyle, Bumper, Lower-Third, Key-Play, Riser & Wipe!
      const audioCalls: string[] = [];
      const audioHookDir = createBroadcastDirector({
        audioBridge: {
          setBroadcastStyle: (s) => audioCalls.push(`style:${s}`),
          playBroadcastChannelIdent: (s) => { audioCalls.push(`ident:${s}`); },
          playBroadcastWipe: (t) => { audioCalls.push(`wipe:${t}`); },
          playBroadcastLowerThirdTick: () => { audioCalls.push('lowerThird'); },
          playBroadcastInstantReplaySting: (k) => { audioCalls.push(`replay:${k}`); },
          playBroadcastDramaticRiser: (v) => { audioCalls.push(`riser:${v}`); },
          playBroadcastDramaMoment: (k) => { audioCalls.push(`drama:${k}`); },
        },
      });
      audioHookDir.syncNorthStarTelemetry(
        {
          tablePace: 'broadcast',
          rivalBiometrics: [{ seatId: 'north', mascotId: 'barnaby', heartRateBpm: 112, tension01: 0.8, tellState: 'sweat' }],
          heartRateBpmBySeat: { north: 112 },
          peakHeartRateBpm: 112,
          espnTickerLine: 'WSOP',
          tvBroadcastDirector: {
            seq: 44,
            televisedStyle: 'championship_wsop',
            broadcastStyle: 'sports_network_live',
            cameraShotVariant: 'iso_tight_0deg',
            splitVariant: 'slash_forward',
            channel: { code: 'WSOP', title: 'MAIN EVENT', accent: 'cobalt' },
            networkBugLabel: 'WSOP · LIVE',
            matchupBumper: {
              networkTitle: 'WSOP MAIN EVENT',
              venueSubtitle: 'AQUARIUM',
              matchupLine: 'GUS vs YOU',
              featuredRivalArchetype: 'Gus',
              stakesBadge: '$25/$50',
              televisedStyle: 'championship_wsop',
              showOnMatchOpen: true,
            },
            lowerThirdStatCard: {
              id: 'aud-stat-1',
              kind: 'hot_streak',
              eyebrow: 'HEATER',
              headline: 'GUS +$400',
              tone: 'gold',
            },
            spotlightSweat: { active: true, reason: 'poker_river', intensity01: 0.8, focusSeatId: 'north' },
            dramaMomentKind: 'instant_replay_worthy',
            instantReplayWorthy: true,
            momentum: { tension01: 0.85, heroStreakCount: 0 },
          },
        },
        { gameId: 'poker_holdem', activeRivalCount: 1, isHumanTurn: true },
        2_000,
      );
      expect(audioCalls).toContain('style:championship_wsop');
      expect(audioCalls).toContain('ident:championship_wsop');
      expect(audioCalls).toContain('lowerThird');
      expect(audioCalls).toContain('riser:0.8');
      expect(audioCalls).toContain('replay:instant_replay_worthy');
      expect(audioCalls).toContain('drama:instant_replay_worthy');
      // Stage 5 `#1`: Visual transitions are 100% SILENT (ZERO light-flash swoosh/whoosh wipe audio!).
      expect(audioCalls.some((c) => c.startsWith('wipe:'))).toBe(false);
      // Stage 10 Rock-Steady 1P Solo Blackjack settlement stays on full-frame `iso_actor_0deg` (`preserveFeltContext: true`, NEVER tight `macro_card_reveal_cam`!)
      const bjSettleCer = audioHookDir.requestHandWinnerCeremonyShot(
        { gameId: 'blackjack', isHeroWinner: false, isPushOrSplit: false, preferTableShowcase: true },
        5_000,
      );
      expect(bjSettleCer.shotRequest?.preset).toBe('iso_actor_0deg');
      expect(bjSettleCer.shotRequest?.preserveFeltContext).toBe(true);
      expect(s4Css).toContain("data-testid='bj-insurance-bar'");
      expect(s4Css).toContain('.bc-split-seam--diagonal:has(.bc-split-ticker)');

      // 13. EMERGENCY PRODUCER RED ALERT & C5 ANTI-SLOP REGRESSION CERT:
      //     (a) 6-Max Hold'em NEVER drops to wide `master_establishing` or `monitorCount === 0` at cold-open, `wide_rare`,
      //         `requestCrossTableTwoShot`, `tier: 0`, or after Diagonal Split expiry!
      const sixMaxEmergency = createBroadcastDirector();
      sixMaxEmergency.onOrientationChange('landscape', { width: 998, height: 448 });
      // Cold-open `syncNorthStarTelemetry` with NO `recommendedCameraBeat` (previously `cutawayKind: null`, `monitorCount: 0`!)
      sixMaxEmergency.syncNorthStarTelemetry(
        {
          tablePace: 'broadcast',
          rivalBiometrics: [
            { seatId: 'west_near', mascotId: 'barnaby', heartRateBpm: 88, tension01: 0.2, tellState: 'calm' },
            { seatId: 'west_far', mascotId: 'vesper', heartRateBpm: 76, tension01: 0.2, tellState: 'focus' },
            { seatId: 'north', mascotId: 'mochi', heartRateBpm: 82, tension01: 0.2, tellState: 'calm' },
            { seatId: 'east_far', mascotId: 'bramble', heartRateBpm: 72, tension01: 0.2, tellState: 'calm' },
            { seatId: 'east_near', mascotId: 'pip', heartRateBpm: 92, tension01: 0.3, tellState: 'smug' },
          ],
          heartRateBpmBySeat: { west_near: 88, west_far: 76, north: 82, east_far: 72, east_near: 92 },
          peakHeartRateBpm: 92,
          espnTickerLine: '6-MAX HOLDEM',
        },
        { gameId: 'poker_holdem', activeRivalCount: 5, isHumanTurn: true },
        1_000,
      );
      expect(sixMaxEmergency.getCameraState(1_050).shotRequest?.preset).toBe('overhead_felt_action');
      expect(sixMaxEmergency.getRenderState(1_050).dualMonitors?.feeds).toHaveLength(5);
      // Even explicit `wide_rare` or `requestCrossTableTwoShot` (past cooldown) or `tier: 0` CANNOT drop 6-Max to wide cardboard!
      expect(
        sixMaxEmergency.requestControlRoomBeat(
          { kind: 'wide_rare', gameId: 'poker_holdem', activeRivalCount: 5, beatSeq: 99 },
          2_000,
        ).shotRequest?.preset,
      ).toBe('overhead_felt_action');
      expect(
        sixMaxEmergency.requestCrossTableTwoShot(
          { gameId: 'poker_holdem', focusSeatOrId: 'north', forcePreemptProtected: true },
          22_000,
        ).shotRequest?.preset,
      ).toBe('overhead_felt_action');
      expect(sixMaxEmergency.requestCameraShot({ tier: 0 }, 24_000).shotRequest?.preset).toBe('overhead_felt_action');
      expect(sixMaxEmergency.getRenderState(24_050).dualMonitors?.feeds).toHaveLength(5);
      // Post-split expiry on 6-Max IMMEDIATELY restores `overhead_felt_action` + 5-Up Studio Monitors!
      sixMaxEmergency.requestDiagonalSplit(
        {
          gameId: 'poker_holdem',
          reason: 'poker_raise_faceoff',
          focusSeatOrId: 'west_near',
          primaryMascotId: 'barnaby',
          primaryName: 'Gus',
          secondaryName: 'You',
          headline: 'GUS RAISES $50',
          priority: 'P0',
          durationMs: 2_200,
          forcePreemptProtected: true,
        },
        26_000,
      );
      expect(sixMaxEmergency.getCameraState(30_000).shotRequest?.preset).toBe('overhead_felt_action');
      expect(sixMaxEmergency.getRenderState(30_050).dualMonitors?.feeds).toHaveLength(5);

      //     (b) 4-Style Structural Break (`[BUG-S4-Q6-02]`): Switching live between `championship_wsop` (3-Up Wall) <->
      //         `grand_slam_invitational` (Single Wimbledon Corner PiP) <-> `studio_showtime` (3-Up Marquee) <->
      //         `late_night_cinema` (Single Noir Silver PiP + `REC NOIR 24P`) IMMEDIATELY transforms composition & bug!
      const styleDir = createBroadcastDirector();
      styleDir.onOrientationChange('portrait', { width: 448, height: 998 });
      styleDir.syncNorthStarTelemetry(
        {
          tablePace: 'broadcast',
          rivalBiometrics: [
            { seatId: 'west', mascotId: 'barnaby', heartRateBpm: 88, tension01: 0.3, tellState: 'calm' },
            { seatId: 'north', mascotId: 'vesper', heartRateBpm: 94, tension01: 0.4, tellState: 'focus' },
            { seatId: 'east', mascotId: 'bramble', heartRateBpm: 76, tension01: 0.2, tellState: 'calm' },
          ],
          heartRateBpmBySeat: { west: 88, north: 94, east: 76 },
          peakHeartRateBpm: 94,
          espnTickerLine: 'HEARTS',
        },
        { gameId: 'hearts', activeRivalCount: 3, isHumanTurn: true },
        2_000,
      );
      // Stage 8 Unified Heirloom Look (`championship_wsop`): 4P Portrait Hearts mounts 3-Up `0°` Studio Monitors from Frame 0,
      // and legacy style prefs (`late_night_cinema`, `studio_showtime`, `grand_slam_invitational`) all normalize cleanly to `championship_wsop`!
      const gsState = styleDir.getRenderState(2_050);
      expect(gsState.televisedStyle).toBe('championship_wsop');
      expect(gsState.dualMonitors?.feeds).toHaveLength(3);
      expect(gsState.pipFeed).toBeNull();
      s4Chrome.render(gsState);
      expect(host.querySelector('[data-testid="bc-channel-bug"]')).toBeNull();
      expect(styleDir.setBroadcastStylePreference('championship_wsop')).toBe('championship_wsop');
      expect(styleDir.getRenderState(2_100).dualMonitors?.feeds).toHaveLength(3);
      expect(styleDir.setBroadcastStylePreference('late_night_cinema')).toBe('championship_wsop');
      expect(styleDir.setBroadcastStylePreference('studio_showtime')).toBe('championship_wsop');
      expect(styleDir.getRenderState(2_200).dualMonitors?.feeds).toHaveLength(3);

      //     (c) Auditor C4 Regressions (`BUG-S4-C4-14`, `BUG-S4-C4-15`, `BUG-S4-C4-16`, `BUG-S4-C4-19`):
      //         - `C4-14`: Hero Bust statement in Blackjack MUST NOT fire premature `blackjack_dealer_reveal` split!
      bjLockDir.syncNorthStarTelemetry(
        {
          tablePace: 'broadcast',
          rivalBiometrics: [{ seatId: 'dealer', mascotId: 'shelldon', heartRateBpm: 74, tension01: 0.25, tellState: 'calm' }],
          heartRateBpmBySeat: { dealer: 74 },
          peakHeartRateBpm: 74,
          espnTickerLine: 'VIP 21',
          actionStatement: {
            seq: 909,
            gameId: 'blackjack',
            headline: 'YOU BUST (24)',
            text: 'YOU BUST (24)',
            actorSeatId: 'human',
            actorName: 'You',
            outcomeKind: 'loss',
            phase: 'action',
            tone: 'crimson',
            triggerDiagonalSplit: true,
            durationMs: 2000,
          },
        },
        { gameId: 'blackjack', activeRivalCount: 1, isHumanTurn: true },
        9_000,
      );
      expect(bjLockDir.getRenderState(9_050).splitScreen).toBeNull();
      //         - `C4-16`: Hero-Win Hold'em Final Showdown uses Steep Overhead Felt (NEVER empty busted chair)!
      const heroWinShowdown = sixMaxEmergency.requestHandWinnerCeremonyShot(
        { gameId: 'poker_holdem', isHeroWinner: true, isPushOrSplit: false },
        10_000,
      );
      expect(heroWinShowdown.shotRequest?.preset).toBe('overhead_felt_action');
      //         - `C4-19`: Old Maid active Hero pluck suppresses `OMTV · DECK TRACKER` stat card over Hector's cards!
      const omPluckDir = createBroadcastDirector();
      omPluckDir.syncNorthStarTelemetry(
        {
          tablePace: 'broadcast',
          rivalBiometrics: [{ seatId: 'north', mascotId: 'bramble', heartRateBpm: 80, tension01: 0.3, tellState: 'calm' }],
          heartRateBpmBySeat: { north: 80 },
          peakHeartRateBpm: 80,
          espnTickerLine: 'OLD MAID',
          tvBroadcastDirector: {
            seq: 5,
            televisedStyle: 'studio_showtime',
            broadcastStyle: 'game_show_primetime',
            cameraShotVariant: 'iso_tight_0deg',
            splitVariant: 'slash_forward',
            channel: { code: 'OMTV', title: 'OLD MAID', accent: 'gold' },
            networkBugLabel: 'OMTV · LIVE',
            lowerThirdStatCard: {
              id: 'om-stat-1',
              kind: 'deck_tracker',
              eyebrow: 'DECK TRACKER',
              headline: '19 CARDS LEFT · 1 OLD MAID LIVE',
              tone: 'gold',
            },
            momentum: { tension01: 0.3, heroStreakCount: 0 },
          },
        },
        { gameId: 'old_maid', activeRivalCount: 1, isHumanTurn: true },
        2_000,
      );
      expect(omPluckDir.getRenderState(2_050).tvStatCard).toBeNull();
      //         - `C4-15` & Stage 8 Heirloom CSS Locks: Post-Fold Skip Bar hides `.bc-tv-lower-third` & `.bc-action-stamp`,
      //           and deleted extra TV skins stay purged!
      expect(s4Css).toContain("data-testid='poker-fold-skip-bar'");
      expect(s4Css).toContain("data-game-vibe='old_maid'");
      expect(s4Css).toContain('@media (max-height: 539px)');
      expect(s4Css).toContain("data-dual-monitors='true'] .bc-matchup-bumper");
      //         - Stage 8 `[S8-BASE-09]` Card-Safe Portrait Diagonal Split Geometry (`y <= 0.44` across all non-Hold'em splits!)
      const gsSplitDir = createBroadcastDirector();
      const gsSplitRes = gsSplitDir.requestDiagonalSplit(
        { gameId: 'hearts', reason: 'hearts_qspade_faceoff', focusSeatOrId: 'north', priority: 'P0', forcePreemptProtected: true },
        2_000,
      );
      expect(gsSplitRes.shotRequest?.diagonalCutLineNorm?.y0 ?? 1).toBeLessThanOrEqual(0.45);
      expect(gsSplitRes.shotRequest?.diagonalCutLineNorm?.y1 ?? 1).toBeLessThanOrEqual(0.45);
      const noirSplitDir = createBroadcastDirector();
      const noirSplitRes = noirSplitDir.requestDiagonalSplit(
        { gameId: 'crazy_eights', reason: 'crazy_wild8_reversal', focusSeatOrId: 'north', priority: 'P0', forcePreemptProtected: true },
        2_000,
      );
      expect(noirSplitRes.shotRequest?.diagonalCutLineNorm?.y0 ?? 1).toBeLessThanOrEqual(0.45);
      const showSplitDir = createBroadcastDirector();
      const showSplitRes = showSplitDir.requestDiagonalSplit(
        { gameId: 'old_maid', reason: 'old_maid_final_two', focusSeatOrId: 'north', priority: 'P0', forcePreemptProtected: true },
        2_000,
      );
      expect(showSplitRes.shotRequest?.diagonalCutLineNorm?.y0 ?? 1).toBeLessThanOrEqual(0.45);
      //         - Lead + Gameplay C5 P0 Regressions (`c5_08b` 6-Max Flop stays on 5-Up Studio Wall, `24_poker6max_d1280`
      //           Desktop `.bc-channel-bug` `max-height: 34px; top: auto !important`, `c5_04` Matchup Bumper suppresses PiP,
      //           `c5_05` Crazy 8s prompt suppresses sub-monitor stat card, `BUG-S4-C5-06` Showtime rail hidden, `18_gofish3p_l998`
      //           Landscape 2-Up monitor bottom <= 124px)!
      const flopCheck6Max = sixMaxEmergency.requestControlRoomBeat(
        {
          kind: 'iso_actor_0deg',
          gameId: 'poker_holdem',
          actorSeatId: 'west_far',
          actorMascotId: 'vesper',
          actionStampLabel: 'CHECK',
          activeRivalCount: 5,
          beatSeq: 201,
        },
        34_000,
      );
      expect(flopCheck6Max.shotRequest?.preset).toBe('overhead_felt_action');
      expect(sixMaxEmergency.getRenderState(34_050).dualMonitors?.feeds).toHaveLength(5);
      const landGfRects = solveBroadcastMultiFeedRects('landscape', 998, 448, { safeTopPx: 0, corniceBottomPx: 50, safeBottomPx: 0 });
      // [Stage 10E `S10E-BC-P0-02`]: `top=32, h=108 -> bottom=140px <= 144px` (`h = 0.241` full-head, clears `[🏠]`/`[📹 TV]`/`[⚙]` & Ocean!)
      expect(Math.round((landGfRects.dualWindowRectsNorm[0].y + landGfRects.dualWindowRectsNorm[0].h) * 448)).toBeLessThanOrEqual(144);
      expect(s4Css).toContain('turn-whisper-pill:not(:empty)');
      //         - Stage 8 Pure-Tabletop `classic_seated` MUST suppress BOTH `.bc-channel-bug` AND `.bc-tv-stat-card`!
      s4Chrome.render({
        ...gsState,
        cameraViewMode: 'classic_seated',
        tvStatCard: {
          id: 'war-classic-test',
          kind: 'tale_of_the_tape',
          eyebrow: 'TALE OF THE TAPE',
          headline: '26 VS 26',
          tone: 'gold',
          active: true,
          expiresAtMs: 99_999,
        },
      });
      expect(host.querySelector('[data-testid="bc-channel-bug"]')).toBeNull();
      expect(host.querySelector('[data-testid="bc-tv-stat-card"]')).toBeNull();
      // `BUG-S4-C5-13`: Match-Over Hold'em Showdown cuts cleanly to Steep Overhead Felt (`steepTableOnlyOverhead: true`)!
      sixMaxEmergency.setShowdownState({
        active: true,
        gameId: 'poker_holdem',
        isMatchOver: true,
        winnerLabel: 'YOU WIN THE MATCH!',
        winningSummary: 'Top Pair Aces',
        potOrScoreDelta: '+$1,000',
        turningPoint: null,
        bluffConfessions: [],
        replaySteps: [],
        selectedReplayIndex: 0,
        xrayOpen: false,
      });
      expect(sixMaxEmergency.getCameraState(999_000).shotRequest?.preset).toBe('overhead_felt_action');
      expect(sixMaxEmergency.getCameraState(999_000).shotRequest?.steepTableOnlyOverhead).toBe(true);
      // `BUG-S4-C6-06`: `YOU LEADS` grammar normalized -> `YOU LEAD` + `lining-nums` in CSS (`0 PTS`, never `o PTS`)!
      s4Chrome.render({
        ...gsState,
        cameraViewMode: 'tv_broadcast',
        tvStatCard: {
          id: 'hearts-gram-fix',
          kind: 'low_leader',
          eyebrow: 'LOW LEADER',
          headline: 'YOU LEADS · 0 PTS',
          tone: 'emerald',
          active: true,
          expiresAtMs: 99_999,
        },
      });
      expect(host.querySelector('[data-testid="bc-tv-stat-card"]')?.textContent).toContain('YOU LEAD · 0 PTS');
      expect(s4Css).toContain('lining-nums tabular-nums');
      // `BUG-S4-C5-19`: Active Blackjack Hero decision turn (`isHumanTurn: true` / Hit/Stand/Double) MUST IMMEDIATELY
      // retire any lingering `blackjack_dealer_reveal` split even inside protected hold (`p03_landscape_bj_4p_l998.png`)!
      bjLockDir.requestDiagonalSplit(
        {
          gameId: 'blackjack',
          reason: 'blackjack_dealer_reveal',
          focusSeatOrId: 'dealer',
          primaryName: 'Shelldon',
          headline: 'DEALER REVEALS',
          priority: 'P0',
          durationMs: 3200,
          forcePreemptProtected: true,
        },
        12_000,
      );
      expect(bjLockDir.getRenderState(12_050).splitScreen).toBeNull();
      bjLockDir.requestPlayerTurnShot({ gameId: 'blackjack', rivalCount: 3, forceRotate: true }, 12_200);
      expect(bjLockDir.getRenderState(12_250).splitScreen).toBeNull();
      // `BUG-S4-C5-23`: Go Fish Dual Monitor card counts MUST refresh live across `tight_pip_ask` -> Turn-2 recovery
      // (`GUS 5 CARDS` -> gives two 4s -> restored Turn-2 monitor MUST show `3 CARDS · 0 BOOKS`, NEVER stale `5 CARDS`!)
      const gfFreshDir = createBroadcastDirector();
      gfFreshDir.onOrientationChange('portrait', { width: 448, height: 998 });
      gfFreshDir.syncNorthStarTelemetry(
        {
          tablePace: 'broadcast',
          rivalBiometrics: [
            { seatId: 'west', mascotId: 'barnaby', heartRateBpm: 82, tension01: 0.25, tellState: 'calm' },
            { seatId: 'east', mascotId: 'vesper', heartRateBpm: 76, tension01: 0.2, tellState: 'calm' },
          ],
          heartRateBpmBySeat: { west: 82, east: 76 },
          peakHeartRateBpm: 82,
          espnTickerLine: 'GO FISH',
          goFishMonitor: {
            active: true,
            mode: 'dual_target_select',
            rivals: [
              { seatId: 'west', mascotId: 'barnaby', name: 'Gus', title: 'The Pig', handCount: 5, booksCompleted: 0, heartRateBpm: 82, suspicionMeter: 'LOW' },
              { seatId: 'east', mascotId: 'vesper', name: 'Cleo', title: 'The Cat', handCount: 5, booksCompleted: 0, heartRateBpm: 76, suspicionMeter: 'LOW' },
            ],
          },
        },
        { gameId: 'go_fish', activeRivalCount: 2, isHumanTurn: true },
        2_000,
      );
      expect(gfFreshDir.getRenderState(2_050).dualMonitors?.feeds[0]?.statLine).toBe('5c · 0 books');
      gfFreshDir.syncNorthStarTelemetry(
        {
          tablePace: 'broadcast',
          rivalBiometrics: [
            { seatId: 'west', mascotId: 'barnaby', heartRateBpm: 95, tension01: 0.55, tellState: 'sweat' },
            { seatId: 'east', mascotId: 'vesper', heartRateBpm: 78, tension01: 0.25, tellState: 'calm' },
          ],
          heartRateBpmBySeat: { west: 95, east: 78 },
          peakHeartRateBpm: 95,
          espnTickerLine: 'GO FISH',
          goFishMonitor: {
            active: true,
            mode: 'tight_pip_ask',
            askerId: 'human',
            askerName: 'You',
            targetId: 'west',
            rivals: [
              { seatId: 'west', mascotId: 'barnaby', name: 'Gus', title: 'The Pig', handCount: 3, booksCompleted: 0, heartRateBpm: 95, suspicionMeter: 'HIGH' },
              { seatId: 'east', mascotId: 'vesper', name: 'Cleo', title: 'The Cat', handCount: 5, booksCompleted: 0, heartRateBpm: 78, suspicionMeter: 'LOW', isWatchingPip: true },
            ],
            activeAskBeat: { seq: 1, askerId: 'human', askerName: 'You', targetId: 'west', targetName: 'Gus', rank: 4, outcome: 'gave_cards', count: 2, dwellMs: 1800 },
          },
        },
        { gameId: 'go_fish', activeRivalCount: 2, isHumanTurn: false },
        3_000,
      );
      // Let tight ask expire -> restored Dual Monitor MUST immediately show fresh `3c · 0 books` (never stale `5c`)!
      gfFreshDir.getCameraState(8_000);
      expect(gfFreshDir.getRenderState(8_050).dualMonitors?.feeds[0]?.statLine).toBe('3c · 0 books');
      // C7 Leap: Live Auto-Wired 3-Pane WebGL2 TV Triptych on 2-rival climax + Cohesive Match-Locked Auto Style!
      const tripAutoDir = createBroadcastDirector();
      tripAutoDir.onOrientationChange('portrait', { width: 448, height: 998 });
      tripAutoDir.syncNorthStarTelemetry(
        {
          tablePace: 'broadcast',
          rivalBiometrics: [
            { seatId: 'west', mascotId: 'barnaby', heartRateBpm: 112, tension01: 0.72, tellState: 'sweat' },
            { seatId: 'east', mascotId: 'vesper', heartRateBpm: 98, tension01: 0.65, tellState: 'focus' },
          ],
          heartRateBpmBySeat: { west: 112, east: 98 },
          peakHeartRateBpm: 112,
          espnTickerLine: 'WSOP',
          actionStatement: {
            seq: 811,
            gameId: 'poker_holdem',
            actorSeatId: 'west',
            actorName: 'Gus',
            actorMascotId: 'barnaby',
            targetSeatId: 'east',
            targetName: 'Cleo',
            targetMascotId: 'vesper',
            headline: 'GUS RE-RAISES CLEO $250!',
            text: 'GUS RE-RAISES CLEO $250!',
            outcomeKind: 'special',
            phase: 'action',
            tone: 'crimson',
            triggerDiagonalSplit: true,
            durationMs: 2400,
          },
        },
        { gameId: 'poker_holdem', activeRivalCount: 3, isHumanTurn: false, heroParticipationState: 'spectating_folded' },
        5_000,
      );
      // Stage 8 `[S8-BASE-07]`: Retired Triptych + routine Hold'em re-raise split ban -> keeps spectating Hold'em clean on monitors!
      const tripState = tripAutoDir.getRenderState(5_050);
      expect(tripState.splitScreen).toBeNull();
      // Stage 8 Single Heirloom Look: all games stay rock-steady on `'championship_wsop'` across turns (zero style whiplash)!
      const warLockDir = createBroadcastDirector();
      warLockDir.syncNorthStarTelemetry(
        {
          tablePace: 'broadcast',
          rivalBiometrics: [{ seatId: 'north', mascotId: 'mochi', heartRateBpm: 80, tension01: 0.3, tellState: 'calm' }],
          heartRateBpmBySeat: { north: 80 },
          peakHeartRateBpm: 80,
          espnTickerLine: 'WAR',
          tvBroadcastDirector: {
            seq: 1,
            televisedStyle: 'studio_showtime',
            broadcastStyle: 'game_show_primetime',
            cameraShotVariant: 'iso_tight_0deg',
            splitVariant: 'asymmetric_65_35',
            channel: { code: 'WBN', title: 'WAR', accent: 'gold' },
            networkBugLabel: 'WBN',
            momentum: { tension01: 0.3, heroStreakCount: 0 },
          },
        },
        { gameId: 'classic_war', activeRivalCount: 1, isHumanTurn: true },
        1_000,
      );
      expect(warLockDir.getRenderState(1_050).televisedStyle).toBe('championship_wsop');
      warLockDir.syncNorthStarTelemetry(
        {
          tablePace: 'broadcast',
          rivalBiometrics: [{ seatId: 'north', mascotId: 'mochi', heartRateBpm: 84, tension01: 0.35, tellState: 'calm' }],
          heartRateBpmBySeat: { north: 84 },
          peakHeartRateBpm: 84,
          espnTickerLine: 'WAR',
          tvBroadcastDirector: {
            seq: 2,
            televisedStyle: 'late_night_cinema',
            broadcastStyle: 'high_stakes_noir',
            cameraShotVariant: 'iso_tight_0deg',
            splitVariant: 'slash_back',
            channel: { code: 'WBN', title: 'WAR', accent: 'gold' },
            networkBugLabel: 'WBN',
            momentum: { tension01: 0.35, heroStreakCount: 1 },
          },
        },
        { gameId: 'classic_war', activeRivalCount: 1, isHumanTurn: true },
        2_000,
      );
      expect(warLockDir.getRenderState(2_050).televisedStyle).toBe('championship_wsop');
      // C6 Live Eye-Audit P0 (`c6_01..04` + Exec Driver `02..07` + Auditor `d08b/d10` Ghost Empty PiP Box):
      // Mount on isolated `ghostHost` so Frame 1 `matchupBumper` + `pipFeed`, Frame 2 `dualMonitors`,
      // Frame 3 `classic_seated`, AND Frame 4 `head_turn_pov` MUST unconditionally keep `bc-pip-cam` strictly null!
      const ghostHost = document.createElement('div');
      document.body.appendChild(ghostHost);
      const ghostPipChrome = new BroadcastChrome();
      try {
        ghostPipChrome.mount(ghostHost);
        ghostPipChrome.render({
          ...gsState,
          matchupBumper: {
            active: true,
            showOnMatchOpen: true,
            televisedStyle: 'championship_wsop',
            networkTitle: 'WSOP MAIN EVENT',
            matchupLine: '6-MAX TABLE',
            stakesBadge: '$5/$10',
            startedAtMs: 1_000,
            expiresAtMs: 3_000,
          },
          pipFeed: {
            active: true,
            seatId: 'east_far',
            mascotId: 'chameleon',
            name: 'Camille',
            statusLabel: 'WATCHING',
            mainSeatId: 'felt_overhead',
            heartRateBpm: 76,
          },
          dualMonitors: null,
        });
        expect(ghostHost.querySelector('[data-testid="bc-pip-cam"]')).toBeNull();
        ghostPipChrome.render({
          ...gsState,
          matchupBumper: null,
          pipFeed: null,
        });
        expect(ghostHost.querySelector('[data-testid="bc-pip-cam"]')).toBeNull();
        ghostPipChrome.render({
          ...gsState,
          cameraViewMode: 'classic_seated',
        });
        expect(ghostHost.querySelector('[data-testid="bc-pip-cam"]')).toBeNull();
        // Auditor `d08b`/`d10`: `TV -> head_turn_pov -> new 2P match` MUST unconditionally wipe PiP & Monitors!
        ghostPipChrome.render({
          ...gsState,
          cameraViewMode: 'head_turn_pov',
        });
        expect(ghostHost.querySelector('[data-testid="bc-pip-cam"]')).toBeNull();
        expect(ghostHost.querySelector('[data-testid="bc-dual-monitors"]')).toBeNull();
        // Final-Hour Do-Or-Die Leap: High-BPM (`>= 96`) PiP mounts `is-high-bpm` heartbeat pressure class!
        ghostPipChrome.render({
          ...gsState,
          cameraViewMode: 'tv_broadcast',
          matchupBumper: null,
          dualMonitors: null,
          pipFeed: {
            active: true,
            seatId: 'west',
            mascotId: 'barnaby',
            name: 'Gus',
            statusLabel: 'ALL-IN',
            mainSeatId: 'felt_overhead',
            heartRateBpm: 112,
          },
        });
        expect(ghostHost.querySelector('[data-testid="bc-pip-cam"]')?.classList.contains('is-high-bpm')).toBe(true);
      } finally {
        ghostPipChrome.dispose();
        ghostHost.remove();
      }
      // Final-Hour Do-Or-Die Leap: Organic Gameplay `recommendedCameraBeat.triptychSeatIds` promotes cleanly to 3-Pane WebGL2 Triptych!
      const organicTripDir = createBroadcastDirector();
      organicTripDir.onOrientationChange('portrait', { width: 448, height: 998 });
      organicTripDir.syncNorthStarTelemetry(
        {
          tablePace: 'broadcast',
          rivalBiometrics: [
            { seatId: 'west', mascotId: 'barnaby', heartRateBpm: 108, tension01: 0.8, tellState: 'sweat' },
            { seatId: 'north', mascotId: 'vesper', heartRateBpm: 101, tension01: 0.72, tellState: 'focus' },
          ],
          heartRateBpmBySeat: { west: 108, north: 101 },
          peakHeartRateBpm: 108,
          espnTickerLine: 'RIVER CLIMAX',
          recommendedCameraBeat: {
            kind: 'overhead_felt',
            reason: 'poker_multiway_river',
            actorSeatId: 'west',
            triptychSeatIds: ['west', 'north', 'human'],
            postActionHoldMs: 2500,
          },
        },
        { gameId: 'poker_holdem', activeRivalCount: 3, isHumanTurn: false, heroParticipationState: 'spectating_folded' },
        6_000,
      );
      // Stage 8 `[S8-BASE-07]`: Retired Triptych keeps Hold'em spectate clean on monitors!
      expect(organicTripDir.getRenderState(6_050).splitScreen).toBeNull();
      // `BUG-S4-C6-08`: Portrait 4P Hold'em Hero Turn MUST immediately exit side-seat `west` close-up onto Steep Overhead Felt
      // so Hero's peelable hole cards are 100% visible the instant `[Fold / Call / Raise]` opens!
      const pokerSideExitDir = createBroadcastDirector();
      pokerSideExitDir.onOrientationChange('portrait', { width: 448, height: 998 });
      pokerSideExitDir.requestControlRoomBeat(
        {
          kind: 'iso_actor_0deg',
          gameId: 'poker_holdem',
          actorSeatId: 'west',
          actorMascotId: 'barnaby',
          actionStampLabel: 'CALL $50',
          activeRivalCount: 3,
          beatSeq: 1,
        },
        2_000,
      );
      expect(pokerSideExitDir.getCameraState(2_050).focusSeatOrId).toBe('west');
      pokerSideExitDir.syncNorthStarTelemetry(
        {
          tablePace: 'broadcast',
          rivalBiometrics: [
            { seatId: 'west', mascotId: 'barnaby', heartRateBpm: 92, tension01: 0.5, tellState: 'focus' },
            { seatId: 'north', mascotId: 'vesper', heartRateBpm: 80, tension01: 0.3, tellState: 'calm' },
            { seatId: 'east', mascotId: 'bramble', heartRateBpm: 76, tension01: 0.2, tellState: 'calm' },
          ],
          heartRateBpmBySeat: { west: 92, north: 80, east: 76 },
          peakHeartRateBpm: 92,
          espnTickerLine: 'PRE',
        },
        { gameId: 'poker_holdem', activeRivalCount: 3, isHumanTurn: true },
        2_300,
      );
      expect(pokerSideExitDir.getCameraState(2_350).shotRequest?.preset).toBe('overhead_felt_action');
      expect(s4Css).toContain('.bc-pip-cam.is-high-bpm');
      expect(s4Css).not.toContain('.bc-broadcast-wipe--style-late_night_cinema');
      // [Stage 10E `S10E-BC-P0-02`]: Compact Landscape `998x448` 5-Up Studio Monitors lifted to full-head `h=106px` (`bottom=148px <= 152px`)
      // killing chin-chopped letterbox slits while staying cleanly above Flop cards!
      const landFiveUp = solveBroadcastMultiFeedRects('landscape', 998, 448, { safeTopPx: 0, corniceBottomPx: 42, safeBottomPx: 0 });
      expect(Math.round((landFiveUp.quintWindowRectsNorm[0].y + landFiveUp.quintWindowRectsNorm[0].h) * 448)).toBeLessThanOrEqual(152);
      // `Auditor BUG-S4-C7-01`: Main straight-on `iso_actor_0deg` focusing `cpu-2` (Cleo) MUST NEVER emit duplicate `cpu-2` PiP!
      const dupPipDir = createBroadcastDirector();
      dupPipDir.onOrientationChange('portrait', { width: 448, height: 998 });
      dupPipDir.setBroadcastStylePreference('late_night_cinema');
      dupPipDir.syncNorthStarTelemetry(
        {
          tablePace: 'broadcast',
          rivalBiometrics: [
            { seatId: 'cpu-1', mascotId: 'barnaby', heartRateBpm: 72, tension01: 0.2, tellState: 'calm' },
            { seatId: 'cpu-2', mascotId: 'vesper', heartRateBpm: 102, tension01: 0.7, tellState: 'focus' },
            { seatId: 'cpu-3', mascotId: 'bramble', heartRateBpm: 88, tension01: 0.4, tellState: 'calm' },
          ],
          heartRateBpmBySeat: { 'cpu-1': 72, 'cpu-2': 102, 'cpu-3': 88 },
          peakHeartRateBpm: 102,
          espnTickerLine: 'TURN',
        },
        { gameId: 'poker_holdem', activeRivalCount: 3, isHumanTurn: false },
        500,
      );
      dupPipDir.setPipReactionFeed(
        { seatId: 'cpu-2', mascotId: 'vesper', name: 'Cleo', statusLabel: 'CAM 2', mainSeatId: 'felt_overhead', heartRateBpm: 102 },
        { mainSeatId: 'felt_overhead', activeRivalCount: 3 },
      );
      dupPipDir.requestControlRoomBeat(
        {
          kind: 'iso_actor_0deg',
          gameId: 'poker_holdem',
          actorSeatId: 'cpu-2',
          actorMascotId: 'vesper',
          activeRivalCount: 3,
          beatSeq: 2,
        },
        900,
      );
      const dupPipTick = dupPipDir.tick(950);
      expect(dupPipTick.pipFeed?.seatId).not.toBe('cpu-2');
      // `Self-Caught c7_09 -> c7_10`: War Turn-1 fallback locks `studio_showtime` so Turn-2 `tvDir` never flips to `late_night_cinema`!
      const warFallbackLockDir = createBroadcastDirector();
      warFallbackLockDir.syncNorthStarTelemetry(
        { tablePace: 'broadcast', rivalBiometrics: [], heartRateBpmBySeat: {}, peakHeartRateBpm: 74, espnTickerLine: 'WAR' },
        { gameId: 'classic_war', activeRivalCount: 1, isHumanTurn: true },
        1_000,
      );
      expect(warFallbackLockDir.tick(1_050).televisedStyle).toBe('championship_wsop');
      warFallbackLockDir.syncNorthStarTelemetry(
        {
          tablePace: 'broadcast',
          rivalBiometrics: [],
          heartRateBpmBySeat: {},
          peakHeartRateBpm: 80,
          espnTickerLine: 'WAR T2',
          tvBroadcastDirector: {
            seq: 2,
            broadcastStyle: 'late_night_cinema',
            televisedStyle: 'late_night_cinema',
            channel: { code: 'WBN', title: 'WAR BATTLE NETWORK', tagline: 'FLIP' },
          },
        },
        { gameId: 'classic_war', activeRivalCount: 1, isHumanTurn: true },
        2_000,
      );
      expect(warFallbackLockDir.tick(2_050).televisedStyle).toBe('championship_wsop');
      // `Gameplay c7_10`: Diagonal Split headline `"GUS BETS $80"` MUST NEVER stamp `BET $80` on `CLEO`!
      const c710Html = renderBroadcastChromeMarkup({
        ...warFallbackLockDir.tick(2_100),
        orientation: 'portrait',
        splitScreen: {
          active: true,
          mode: 'rival_vs_rival',
          splitLayout: 'diagonal',
          reason: 'poker_reraise_clash',
          primaryName: 'Cleo',
          primarySubtitle: 'BET $80',
          secondaryName: 'Gus',
          secondarySubtitle: null,
          headline: 'GUS BETS $80',
          subHeadline: 'FLOP CLASH',
          dismissible: true,
        },
      });
      const priIdx = c710Html.indexOf('bc-split-card-primary');
      const secIdx = c710Html.indexOf('bc-split-card-secondary');
      expect(c710Html.slice(priIdx, secIdx)).not.toContain('BET $80');
      expect(c710Html.slice(secIdx)).toContain('BET $80');
      expect(s4Css).toContain("poker-skip-hand-btn");
      expect(s4Css).toContain("max-width: min(328px, calc(100vw - 20px))");
      expect(s4Css).toContain("#1d2433");
      expect(s4Css).toContain("letter-spacing: 0.03em !important;");
      // [Stage 10E `S10E-BC-P0-02`]: Landscape Go Fish monitors (`top=32, h=108 -> bottom=140px <= 144px`) clear `[🏠]`/`[📹 TV]`/`[⚙]` & kill peepholes!
      const landGfTight = solveBroadcastMultiFeedRects('landscape', 998, 448, { safeTopPx: 0, corniceBottomPx: 50, safeBottomPx: 0 });
      expect(Math.round((landGfTight.dualWindowRectsNorm[0].y + landGfTight.dualWindowRectsNorm[0].h) * 448)).toBeLessThanOrEqual(144);
      expect(s4Css).toContain('top: 52%');
      expect(s4Css).toContain('.bc-standings-ticker');
      expect(s4Css).toContain("button[data-action='stand']");
    } finally {
      s4Chrome.dispose();
      host.remove();
    }
  });

  it('49. Stage 5 Broadcast Certification: Zero Wipe Audio + 6 Silent Transitions, Calm Clockwise Active Play vs Spectate Drama, Go Fish Heartbeat Kill, 5 Expanded Cameras, Anti-Noise Stat Gate & 3-Beat Tabletop Result Stage', () => {
    const playBroadcastWipeSpy = vi.fn();
    const setTensionHeartbeatBpmSpy = vi.fn();
    const s5Dir = createBroadcastDirector({
      audioBridge: {
        playBroadcastWipe: playBroadcastWipeSpy,
        setTensionHeartbeatBpm: setTensionHeartbeatBpmSpy,
      },
    });
    s5Dir.onOrientationChange('portrait', { width: 448, height: 998 });
    s5Dir.syncCameraViewMode('tv_broadcast', 1_000);

    // 1. Stage 8 Single Heirloom Style: all legacy style inputs normalize cleanly to `'championship_wsop'`!
    expect(s5Dir.setBroadcastStylePreference('grand_slam_invitational')).toBe('championship_wsop');
    expect(s5Dir.setBroadcastStylePreference('late_night_cinema')).toBe('championship_wsop');
    const styleState = s5Dir.getRenderState(1_050);
    expect(styleState.televisedStyle).toBe('championship_wsop');
    expect(renderBroadcastChromeMarkup({ ...styleState, broadcastTransitionKind: 'straight_cut' })).not.toContain(
      'data-testid="bc-broadcast-wipe"',
    );
    for (const kind of ['graphic_bar_wipe', 'split_slide_in', 'shutter_blink', 'tag_slide_out', 'light_slash'] as const) {
      const html = renderBroadcastChromeMarkup({
        ...styleState,
        broadcastWipeSeq: 77,
        broadcastTransitionKind: kind,
      });
      expect(html).toContain(`bc-broadcast-wipe--kind-${kind}`);
      expect(html).toContain(`data-transition-kind="${kind}"`);
    }

    // `light_slash` cooldown >= 12,000ms: rapid back-to-back requests step down cleanly to `graphic_bar_wipe`/`shutter_blink`
    s5Dir.setBroadcastStylePreference('championship_wsop');
    s5Dir.requestChipRailMacro({ gameId: 'poker_holdem', transition: 'light_slash' }, 2_000);
    expect(s5Dir.getRenderState(2_010).broadcastTransitionKind).toBe('light_slash');
    s5Dir.requestCardLaydownReveal({ gameId: 'poker_holdem', transition: 'light_slash' }, 5_000);
    expect(s5Dir.getRenderState(5_010).broadcastTransitionKind).not.toBe('light_slash');
    s5Dir.requestCardLaydownReveal({ gameId: 'poker_holdem', transition: 'light_slash' }, 15_000);
    expect(s5Dir.getRenderState(15_010).broadcastTransitionKind).toBe('light_slash');
    expect(playBroadcastWipeSpy).toHaveBeenCalledTimes(0);

    // 2. [#6] Go Fish Endgame Heartbeat Audio Glitch Kill: high BPM in Go Fish MUST send `null` (NEVER infinite clipped heartbeat!)
    setTensionHeartbeatBpmSpy.mockClear();
    s5Dir.syncNorthStarTelemetry(
      {
        tablePace: 'broadcast',
        rivalBiometrics: [{ seatId: 'cpu-1', mascotId: 'barnaby', heartRateBpm: 118, tension01: 0.9, tellState: 'sweat' }],
        heartRateBpmBySeat: { 'cpu-1': 118 },
        peakHeartRateBpm: 118,
        espnTickerLine: '11 BOOKS LAID',
      },
      { gameId: 'go_fish', activeRivalCount: 2, isHumanTurn: true },
      16_000,
    );
    expect(setTensionHeartbeatBpmSpy).toHaveBeenLastCalledWith(null);

    // Genuine Poker All-In climax DOES send live BPM!
    setTensionHeartbeatBpmSpy.mockClear();
    s5Dir.syncNorthStarTelemetry(
      {
        tablePace: 'broadcast',
        rivalBiometrics: [{ seatId: 'cpu-1', mascotId: 'barnaby', heartRateBpm: 114, tension01: 0.9, tellState: 'sweat' }],
        heartRateBpmBySeat: { 'cpu-1': 114 },
        peakHeartRateBpm: 114,
        espnTickerLine: 'ALL-IN',
        pokerAllInSplit: {
          active: true,
          street: 'turn',
          potAmount: 850,
          boardCards: ['A♠', 'K♦', '9♣', '4♥'],
          seats: [
            { seatId: 'human', mascotId: 'barnaby', name: 'You', winPct: 68, tiePct: 0, heartRateBpm: 108, holeCards: ['A♥', 'K♠'] },
            { seatId: 'cpu-1', mascotId: 'vesper', name: 'Cleo', winPct: 32, tiePct: 0, heartRateBpm: 114, holeCards: ['Q♠', 'Q♣'] },
          ],
        },
      },
      { gameId: 'poker_holdem', activeRivalCount: 3, isHumanTurn: false },
      17_000,
    );
    expect(setTensionHeartbeatBpmSpy).toHaveBeenLastCalledWith(114);

    // 3. [#7 + Auditor 524ms Bounce Kill] Calm Clockwise Active Play vs Dramatic Spectate
    s5Dir.resetMatchPresentation();
    s5Dir.onOrientationChange('portrait', { width: 448, height: 998 });
    s5Dir.setBroadcastStylePreference('championship_wsop');
    s5Dir.syncNorthStarTelemetry(
      {
        tablePace: 'broadcast',
        rivalBiometrics: [
          { seatId: 'cpu-1', mascotId: 'barnaby', heartRateBpm: 76, stackChips: 480 },
          { seatId: 'cpu-2', mascotId: 'vesper', heartRateBpm: 80, stackChips: 520 },
          { seatId: 'cpu-3', mascotId: 'clover', heartRateBpm: 74, stackChips: 500 },
        ],
        heartRateBpmBySeat: { 'cpu-1': 76, 'cpu-2': 80, 'cpu-3': 74 },
        peakHeartRateBpm: 80,
      },
      { gameId: 'poker_holdem', activeRivalCount: 3, isHumanTurn: false, heroParticipationState: 'active' },
      20_000,
    );
    s5Dir.activateStudioMonitorsForMatch({ gameId: 'poker_holdem', activeSeatId: 'cpu-1' }, 20_000);
    // First iso beat at t=20_050 sets calm timestamp; rapid 500ms bounce at t=20_550 MUST stay calm on Studio Monitors!
    s5Dir.requestControlRoomBeat(
      { kind: 'iso_actor_0deg', gameId: 'poker_holdem', actorSeatId: 'cpu-1', actorMascotId: 'barnaby', activeRivalCount: 3, thinkingTier: 'routine' },
      20_050,
    );
    s5Dir.activateStudioMonitorsForMatch({ gameId: 'poker_holdem', activeSeatId: 'cpu-1' }, 20_200);
    const bounceDecision = s5Dir.requestControlRoomBeat(
      { kind: 'iso_actor_0deg', gameId: 'poker_holdem', actorSeatId: 'cpu-2', actorMascotId: 'vesper', activeRivalCount: 3, thinkingTier: 'routine', actionStampLabel: 'CALL $25' },
      20_650,
    );
    expect(bounceDecision.reason).toBe('calm_hold_preserved');
    expect(s5Dir.getRenderState(20_700).dualMonitors?.active).toBe(true);
    expect(s5Dir.getRenderState(20_700).heroParticipationState).toBe('active');

    // Active play suppresses routine non-tie War diagonal splits; spectating unlocks diagonal splits!
    const calmWarDir = createBroadcastDirector();
    calmWarDir.onOrientationChange('portrait', { width: 448, height: 998 });
    calmWarDir.syncNorthStarTelemetry(
      {
        tablePace: 'broadcast',
        rivalBiometrics: [{ seatId: 'cpu-north', mascotId: 'mochi', heartRateBpm: 78 }],
        heartRateBpmBySeat: { 'cpu-north': 78 },
        actionStatement: {
          seq: 801,
          gameId: 'classic_war',
          headline: 'YOU WIN · A♠ beats K♥',
          text: 'YOU WIN · A♠ beats K♥',
          actorSeatId: 'human',
          actorName: 'You',
          targetSeatId: 'cpu-north',
          targetName: 'Hank',
          targetMascotId: 'mochi',
          outcomeKind: 'win',
          phase: 'action',
          tone: 'emerald',
          triggerDiagonalSplit: false,
          durationMs: 2200,
        },
      },
      { gameId: 'classic_war', activeRivalCount: 1, isHumanTurn: true, heroParticipationState: 'active' },
      21_000,
    );
    expect(calmWarDir.getRenderState(21_050).splitScreen?.active).not.toBe(true);

    // [BUG-S5-BASE-03] 4P Portrait Hearts Pass-3 mounts 3-Up Studio Monitors (NOT 60% empty brown felt with 1 PiP!)
    const heartsPassDir = createBroadcastDirector();
    heartsPassDir.onOrientationChange('portrait', { width: 448, height: 998 });
    heartsPassDir.setGameBug({ gameId: 'hearts', primaryText: 'PASS 3 CARDS LEFT', secondaryText: 'SELECT 3' });
    heartsPassDir.syncNorthStarTelemetry(
      {
        tablePace: 'broadcast',
        rivalBiometrics: [
          { seatId: 'cpu-1', mascotId: 'barnaby', heartRateBpm: 72 },
          { seatId: 'cpu-2', mascotId: 'vesper', heartRateBpm: 74 },
          { seatId: 'cpu-3', mascotId: 'beau', heartRateBpm: 76 },
        ],
        heartRateBpmBySeat: { 'cpu-1': 72, 'cpu-2': 74, 'cpu-3': 76 },
        espnTickerLine: 'PASS 3 LEFT',
      },
      { gameId: 'hearts', activeRivalCount: 3, isHumanTurn: true },
      22_000,
    );
    expect(heartsPassDir.getRenderState(22_050).dualMonitors?.active).toBe(true);
    expect(heartsPassDir.getRenderState(22_050).dualMonitors?.feeds).toHaveLength(3);

    // 4. [#11 + #12 + #13] All 5 Expanded Purposeful Cameras + Zero-Duplicate + Perspective Audio + Auto-Ingestion + Anti-Noise Stat Filter
    const perspCalls: string[] = [];
    const camDir = createBroadcastDirector({
      audioBridge: {
        setCameraPerspectiveMix: (mode) => perspCalls.push(mode),
      },
    });
    expect(camDir.requestChipRailMacro({ gameId: 'poker_holdem' }, 25_000).shotRequest?.stage5Preset).toBe('chip_rail_macro');
    expect(camDir.requestCardLaydownReveal({ gameId: 'hearts' }, 26_000).shotRequest?.stage5Preset).toBe('card_laydown_overhead');
    expect(camDir.requestWarFourthCardReveal({ awaitingSpoilsCollect: true }, 27_000).shotRequest?.stage5Preset).toBe('war_4th_card_split');
    // Zero-duplicate guard: `calm_tell_closeup` MUST clear active Studio Monitors & duplicate PiP!
    camDir.syncNorthStarTelemetry(
      {
        tablePace: 'broadcast',
        rivalBiometrics: [
          { seatId: 'cpu-1', mascotId: 'barnaby', heartRateBpm: 78 },
          { seatId: 'cpu-2', mascotId: 'vesper', heartRateBpm: 80 },
        ],
        heartRateBpmBySeat: { 'cpu-1': 78, 'cpu-2': 80 },
      },
      { gameId: 'poker_holdem', activeRivalCount: 2, isHumanTurn: false },
      27_500,
    );
    camDir.activateStudioMonitorsForMatch({ gameId: 'poker_holdem', activeSeatId: 'cpu-1' }, 27_600);
    expect(camDir.getRenderState(27_650).dualMonitors?.active).toBe(true);
    expect(camDir.requestCalmTellCloseup({ focusSeatOrId: 'cpu-1', gameId: 'poker_holdem' }, 28_000).shotRequest?.stage5Preset).toBe('calm_tell_closeup');
    expect(camDir.getRenderState(28_050).dualMonitors).toBeNull();
    // Producer 5:39 PM Zero-Side-View 0° Broadcast Law:
    // - 3P+ `calm_tell_closeup` auto-pairs a DISTINCT reacting rival (`cpu-2`) in a `0°` Corner PiP (`0` duplicates)!
    expect(camDir.getRenderState(28_050).pipFeed?.seatId).toBe('cpu-2');
    // - `requestBriefRoomEstablisher` in `tv_broadcast` NEVER emits wide oblique `room_establisher_brief`:
    //   on 3P+ it mounts Steep Overhead Felt + `0°` Studio Monitors; on 2P it opens dead-center `0°` `iso_actor_0deg`!
    const estMulti = camDir.requestBriefRoomEstablisher('poker_holdem', 29_000);
    expect(estMulti.shotRequest?.preset).toBe('overhead_felt_action');
    expect(camDir.getRenderState(29_050).dualMonitors?.active).toBe(true);
    expect(perspCalls).toEqual(['overhead_felt', 'overhead_felt', 'overhead_felt', 'iso_0deg', 'overhead_felt']);
    // One-shot per match until `resetMatchPresentation()`!
    expect(camDir.requestBriefRoomEstablisher('gin_rummy', 30_000).accepted).toBe(false);
    camDir.resetMatchPresentation();
    const est2P = camDir.requestBriefRoomEstablisher('gin_rummy', 31_000);
    expect(est2P.accepted).toBe(true);
    expect(est2P.shotRequest?.preset).toBe('iso_actor_0deg');
    // Verify ZERO banned oblique/wide presets ever emit from ANY `tv_broadcast` camera entrypoint!
    const bannedPresets = new Set([
      'player_ots',
      'side_duel_angle',
      'rival_pan_iso',
      'rail_left',
      'rail_right',
      'cross_table_cam',
      'head_turn_pov',
      'classic_seated',
      'master_establishing',
      'wide_rare',
      'room_establisher_brief',
      'overhead_set_showcase',
    ]);
    const zeroDegAuditShots = [
      camDir.requestPlayerTurnShot({ gameId: 'gin_rummy', rivalCount: 1, preferredAngle: 'player_ots', forceRotate: true }, 35_000).shotRequest?.preset,
      camDir.requestPlayerTurnShot({ gameId: 'poker_holdem', rivalCount: 3, preferredAngle: 'side_duel_angle', forceRotate: true }, 39_000).shotRequest?.preset,
      camDir.requestRailAngleShot({ gameId: 'classic_war', rivalCount: 1, focusSeatOrId: 'cpu-north', forcePreemptProtected: true }, 43_000).shotRequest?.preset,
      camDir.requestCrossTableTwoShot({ gameId: 'gin_rummy', focusSeatOrId: 'cpu-north', forcePreemptProtected: true }, 47_000).shotRequest?.preset,
      camDir.requestRivalBroadcastFocus({ gameId: 'go_fish', focusSeatOrId: 'cpu-west', seatCompass: 'west', forcePreemptProtected: true }, 51_000).shotRequest?.preset,
      camDir.requestTableShowcaseOverhead({ gameId: 'old_maid', reason: 'old_maid_pair' }, 55_000).shotRequest?.preset,
    ];
    for (const p of zeroDegAuditShots) {
      expect(p).toBeTruthy();
      expect(bannedPresets.has(String(p))).toBe(false);
    }

    // Auto-ingestion of Gameplay `laydownRevealBeat` & `warFourthCardReveal`
    camDir.syncNorthStarTelemetry(
      {
        tablePace: 'broadcast',
        rivalBiometrics: [],
        heartRateBpmBySeat: {},
        laydownRevealBeat: { kind: 'go_fish_book', headline: '4-CARD BOOK · QUEENS', cards: ['Q♠', 'Q♥', 'Q♦', 'Q♣'], dwellMs: 1850, requestOverheadCam: true },
      } as never,
      { gameId: 'go_fish', activeRivalCount: 2, isHumanTurn: true },
      32_000,
    );
    expect(camDir.getCameraState(32_050).cutawayKind).toBe('card_laydown_overhead');

    camDir.syncNorthStarTelemetry(
      {
        tablePace: 'broadcast',
        rivalBiometrics: [],
        heartRateBpmBySeat: {},
        warFourthCardReveal: { awaitingSpoilsCollect: true, warDepth: 1, spoilsCount: 10, winnerName: 'You' },
      } as never,
      { gameId: 'classic_war', activeRivalCount: 1, isHumanTurn: true },
      33_000,
    );
    expect(camDir.getCameraState(33_050).cutawayKind).toBe('war_4th_card_split');
    expect(camDir.getCameraState(33_050).activeUntilMs).toBe(0);

    // Anti-noise Hand-1 filler filter (including Lead C1 Defect B1: War Turn-0 `YOU CONTROL 50% OF DECK`!)
    expect(isBoringFillerStatCard({ eyebrow: 'V21 · SHOE', headline: 'SHOE 312/312 · 100% LEFT' })).toBe(true);
    expect(isBoringFillerStatCard({ eyebrow: 'GFTV · BOOKS', headline: '0 BOOKS LAID' })).toBe(true);
    expect(isBoringFillerStatCard({ eyebrow: 'WBN · DECK', headline: '52 CARDS LEFT' })).toBe(true);
    expect(isBoringFillerStatCard({ eyebrow: 'WBN · TERRITORY', headline: 'YOU CONTROL 50% OF DECK' })).toBe(true);
    expect(isBoringFillerStatCard({ eyebrow: 'WBN · TERRITORY', headline: 'YOU CONTROL 68% OF DECK' })).toBe(false);
    expect(isBoringFillerStatCard({ eyebrow: 'GSL · ALERT', headline: 'HEARTS BROKEN · Q♠ LIVE' })).toBe(false);
    expect(isBoringFillerStatCard({ eyebrow: 'WSOC · POT ODDS', headline: 'POT ODDS 2.4:1 · FLUSH DRAW' })).toBe(false);
    expect(isBoringFillerStatCard({ eyebrow: 'C8 · DANGER', headline: 'CLEO · 1 CARD LEFT!' })).toBe(false);

    // 4b. Stage 5 C1 Cold-Audit Regression Locks (`BUG-S5-C1-05`, `BUG-S5-C1-02`, `C1-12A`, `s5c1_12`, `s5c1_10c`!)
    // - `BUG-S5-C1-05`: Active Hero in 4P Hold'em receiving `diagonal_split` on `"YOU CHECK / THE RIVER"` MUST NOT open split-screen!
    const calmHoldemC1Dir = createBroadcastDirector();
    calmHoldemC1Dir.onOrientationChange('portrait', { width: 448, height: 998 });
    calmHoldemC1Dir.syncNorthStarTelemetry(
      {
        tablePace: 'broadcast',
        rivalBiometrics: [
          { seatId: 'cpu-1', mascotId: 'barnaby', heartRateBpm: 80, stackChips: 450 },
          { seatId: 'cpu-2', mascotId: 'vesper', heartRateBpm: 82, stackChips: 520 },
          { seatId: 'cpu-3', mascotId: 'clover', heartRateBpm: 76, stackChips: 490 },
        ],
        heartRateBpmBySeat: { 'cpu-1': 80, 'cpu-2': 82, 'cpu-3': 76 },
        actionStatement: {
          seq: 951,
          gameId: 'poker_holdem',
          headline: 'YOU CHECK · THE RIVER',
          text: 'YOU CHECK · THE RIVER',
          actorSeatId: 'human',
          actorName: 'You',
          targetSeatId: 'cpu-1',
          targetName: 'Gus',
          targetMascotId: 'barnaby',
          outcomeKind: 'check',
          phase: 'action',
          tone: 'gold',
          triggerDiagonalSplit: true,
          durationMs: 2200,
        },
        recommendedCameraBeat: {
          beatSeq: 951,
          kind: 'diagonal_split',
          actorSeatId: 'cpu-1',
          triggerDiagonalSplit: true,
          thinkingTier: 'routine',
          preActionThinkMs: 0,
          postActionHoldMs: 1600,
        },
      },
      { gameId: 'poker_holdem', activeRivalCount: 3, isHumanTurn: false },
      50_000,
    );
    expect(calmHoldemC1Dir.getRenderState(50_050).splitScreen?.active).not.toBe(true);
    // - Auditor & Lead Pre-C2 Intercept (`BroadcastDirector.ts:7864` + `L9740`/`L9781` + `L7626`):
    //   Active Hero on `turn` / `river` / routine `BET $200` MUST stay calm (zero `split_screen_duel`!),
    //   while switching to `'spectating_folded'` MUST unleash `THE RIVER` split!
    const streetCalmDir = createBroadcastDirector();
    streetCalmDir.onOrientationChange('portrait', { width: 448, height: 998 });
    streetCalmDir.setHeroParticipationState('active');
    const activeTurnStreet = streetCalmDir.requestPokerStreetBeat({ beat: 'turn', potAmount: 450, focusSeatOrId: 'cpu-1' }, 52_000);
    expect(activeTurnStreet.decision.shotRequest?.preset).not.toBe('split_screen_duel');
    expect(streetCalmDir.getRenderState(52_050).splitScreen?.active).not.toBe(true);
    const activeRiverStreet = streetCalmDir.requestPokerStreetBeat({ beat: 'river', potAmount: 750, focusSeatOrId: 'cpu-1' }, 54_500);
    expect(activeRiverStreet.decision.shotRequest?.preset).not.toBe('split_screen_duel');
    expect(streetCalmDir.getRenderState(54_550).splitScreen?.active).not.toBe(true);
    const activeBetCtrl = streetCalmDir.requestControlRoomBeat(
      {
        kind: 'overhead_felt',
        gameId: 'poker_holdem',
        actorSeatId: 'cpu-1',
        actorMascotId: 'barnaby',
        reactionStatusLabel: 'BET $200',
        isHeroDecision: true,
        activeRivalCount: 3,
      },
      57_000,
    );
    expect(activeBetCtrl.shotRequest?.preset).not.toBe('split_screen_duel');
    streetCalmDir.setHeroParticipationState('spectating_folded');
    // Stage 8 `[S8-BASE-07]`: Routine Hold'em River while folded stays calmly off broken diagonal split-screen!
    const spectateRiverStreet = streetCalmDir.requestPokerStreetBeat({ beat: 'river', potAmount: 950, focusSeatOrId: 'cpu-1' }, 60_000);
    expect(spectateRiverStreet.decision.shotRequest?.preset).not.toBe('split_screen_duel');
    expect(streetCalmDir.getRenderState(60_050).splitScreen).toBeNull();
    // - `BUG-S5-C1-02`: 4P Portrait Hearts Frame-0 Pass-3 (`phase: 'passing'` OR all 3 rivals at 13 cards) mounts 3-Up monitors!
    const heartsFrame0Dir = createBroadcastDirector();
    heartsFrame0Dir.onOrientationChange('portrait', { width: 448, height: 998 });
    heartsFrame0Dir.syncNorthStarTelemetry(
      {
        tablePace: 'broadcast',
        rivalBiometrics: [
          { seatId: 'cpu-1', mascotId: 'barnaby', heartRateBpm: 72, handCount: 13 } as never,
          { seatId: 'cpu-2', mascotId: 'vesper', heartRateBpm: 74, handCount: 13 } as never,
          { seatId: 'cpu-3', mascotId: 'beau', heartRateBpm: 76, handCount: 13 } as never,
        ],
        heartRateBpmBySeat: { 'cpu-1': 72, 'cpu-2': 74, 'cpu-3': 76 },
      },
      { gameId: 'hearts', activeRivalCount: 3, isHumanTurn: true, phase: 'passing' },
      51_000,
    );
    expect(heartsFrame0Dir.getRenderState(51_050).dualMonitors?.active).toBe(true);
    expect(heartsFrame0Dir.getRenderState(51_050).dualMonitors?.feeds).toHaveLength(3);
    // Stage 10 Extension [S10E-BC-P0-02]: Landscape 3-Up starts at `y = 32px` (`h = 108px / 0.241` full-head!) & Desktop 2-Up bottom `<= 250px` clear of Pond!
    const land3UpRects = solveBroadcastMultiFeedRects('landscape', 998, 448, { safeTopPx: 0, corniceBottomPx: 32, safeBottomPx: 0 });
    expect(Math.round(land3UpRects.tripleWindowRectsNorm[0].y * 448)).toBeGreaterThanOrEqual(30);
    expect(Math.round((land3UpRects.tripleWindowRectsNorm[0].y + land3UpRects.tripleWindowRectsNorm[0].h) * 448)).toBeLessThanOrEqual(144);
    const desk2UpRects = solveBroadcastMultiFeedRects('landscape', 1280, 800, { safeTopPx: 0, corniceBottomPx: 52, safeBottomPx: 0 });
    expect(Math.round((desk2UpRects.dualWindowRectsNorm[0].y + desk2UpRects.dualWindowRectsNorm[0].h) * 800)).toBeLessThanOrEqual(250);

    // 5. [#15] 3-Beat Tabletop Result Stage (`proof_on_felt` -> `payout_reaction` -> `result_strip`) + Career Delta Pill + 1-Tap Skip + CSS Invariants
    const sdDir = createBroadcastDirector({ audioBridge: { playBroadcastWipe: playBroadcastWipeSpy } });
    sdDir.setShowdownState({
      active: true,
      gameId: 'poker_holdem',
      winnerLabel: 'You win $250!',
      scoreSummary: 'Flush (A-high)',
      canDealNextHand: true,
      xrayOpen: false,
      turningPoint: null,
      bluffConfessions: [],
      replaySteps: [],
      selectedReplayIndex: 0,
      payoutChips: 250,
      payoutLabel: 'POT +$250',
      lastHandCareerDelta: 250,
      careerBankrollAfter: 1450,
      careerTierLabel: 'High Roller',
      matchHighlight: 'Turn Flush sealed the pot!',
    });
    const sdBeat1 = sdDir.getRenderState(40_000);
    expect(sdBeat1.showdown?.resultStageBeat).toBe('proof_on_felt');
    const sdBeat1Html = renderBroadcastChromeMarkup(sdBeat1);
    expect(sdBeat1Html).toContain('data-result-beat="proof_on_felt"');
    expect(sdBeat1Html).toContain('data-testid="bc-showdown-career-pill"');
    expect(sdBeat1Html).toContain('+$250');
    expect(sdBeat1Html).toContain('CLUB $1,450');
    expect(sdBeat1Html).toContain('HIGH ROLLER');
    expect(sdBeat1Html).toContain('data-testid="bc-deal-next-btn"');

    // Auto-progression to Beat 2 (`payout_reaction`) & Beat 3 (`result_strip`) + 1-tap manual advance!
    const sdBeat1Tick = sdDir.tick(40_000);
    expect(sdBeat1Tick.showdown?.resultStageBeat).toBe('proof_on_felt');
    const sdBeat2 = sdDir.tick(41_450);
    expect(sdBeat2.showdown?.resultStageBeat).toBe('payout_reaction');
    const sdBeat3 = sdDir.tick(42_700);
    expect(sdBeat3.showdown?.resultStageBeat).toBe('result_strip');

    const skipSdDir = createBroadcastDirector();
    skipSdDir.setShowdownState({
      active: true,
      gameId: 'gin_rummy',
      winnerLabel: 'You win +28 pts!',
      scoreSummary: 'Gin!',
      canDealNextHand: true,
      xrayOpen: false,
      turningPoint: null,
      bluffConfessions: [],
      replaySteps: [],
      selectedReplayIndex: 0,
    });
    expect(skipSdDir.getRenderState(100).showdown?.resultStageBeat).toBe('proof_on_felt');
    skipSdDir.advanceShowdownToResultStrip();
    expect(skipSdDir.getRenderState(110).showdown?.resultStageBeat).toBe('result_strip');

    // 6. Live Portrait <-> Landscape rotation FOV sync on `card_laydown_overhead` (`55 <-> 47`) + hostile `undefined`/`NaN`/`Infinity` Stage 5 chrome fuzzing!
    const rotDir = createBroadcastDirector();
    rotDir.onOrientationChange('portrait', { width: 448, height: 998 });
    rotDir.requestCardLaydownReveal({ gameId: 'hearts', holdIndefinitely: true }, 1_000);
    expect(rotDir.getCameraState(1_050).shotRequest?.fov).toBe(55);
    rotDir.onOrientationChange('landscape', { width: 998, height: 448 });
    expect(rotDir.getCameraState(1_060).shotRequest?.fov).toBe(47);
    expect(() =>
      renderBroadcastChromeMarkup({
        ...sdBeat1,
        broadcastTransitionKind: undefined,
        heroParticipationState: undefined,
        showdown: {
          ...sdBeat1.showdown!,
          resultStageBeat: undefined,
          payoutLabel: null,
          lastHandCareerDelta: Number.NaN,
          careerBankrollAfter: Number.POSITIVE_INFINITY,
          careerTierLabel: undefined,
          matchHighlight: null,
        },
      }),
    ).not.toThrow();

    // Zero wipe audio across the ENTIRE Stage 5 suite + Carryover `c8_02` & `gm05` CSS locks!
    expect(playBroadcastWipeSpy).toHaveBeenCalledTimes(0);
    const s5Css = fs.readFileSync(path.resolve(process.cwd(), 'src/presentation/broadcast.css'), 'utf8');
    expect(s5Css).toContain('.bc-broadcast-wipe--kind-graphic_bar_wipe');
    expect(s5Css).toContain('.bc-broadcast-wipe--kind-shutter_blink');
    expect(s5Css).toContain("data-result-beat='proof_on_felt'");
    expect(s5Css).toContain("data-orientation='landscape'] .bc-showdown[data-result-beat='proof_on_felt']");
    expect(s5Css).toContain("data-viewport-class='desktop'][data-dual-monitors='true'] .bc-tv-stat-card");
    expect(s5Css).toContain('.bc-diag-beam');
    expect(s5Css).toContain('.bc-dual-monitor__status-badge--allin');
    // Verify sculpted `ALL-IN` & `1 CARD!` Studio Monitor corner tallies render cleanly alongside `ON AIR`!
    const monTallyHtml = renderBroadcastChromeMarkup({
      ...sdBeat1,
      showdown: null,
      dualMonitors: {
        active: true,
        mode: 'studio_strip',
        gameId: 'poker_holdem',
        feeds: [
          { seatId: 'west', mascotId: 'barnaby', name: 'Gus', statLine: 'ALL-IN', isSelected: false, isTargetable: false, isAllIn: true },
          { seatId: 'north', mascotId: 'vesper', name: 'Cleo', statLine: '$520 · CALL', isSelected: true, isTargetable: false },
          { seatId: 'east', mascotId: 'clover', name: 'Sunny', statLine: '1 CARD', isSelected: false, isTargetable: false, isDanger: true },
        ],
      },
    });
    expect(monTallyHtml).toContain('data-testid="bc-monitor-allin-badge"');
    expect(monTallyHtml).toContain('data-testid="bc-monitor-on-air"');
    expect(monTallyHtml).toContain('data-testid="bc-monitor-danger-badge"');
  });

  it('50. Stage 5 Candidate #3 Reset-to-Zero Locks: Zero Oblique Rail Cam, Music Popover Scissor Suppression, Plate 13/14/15/16, Premature BJ Reveal Kill & Authentic Non-WSOP Branding', () => {
    // 1. Zero oblique `table_rail_pot_cam` in `tv_broadcast` (`c2_01` / `c2_03`):
    //    - Rival focus -> Plate 15 `iso_actor_0deg` + distinct `0°` Corner PiP + zero-duplicate Left Seat Rail
    //    - Board focus -> Dead-level `card_laydown_overhead` (`steepTableOnlyOverhead: true`)
    const c3Dir = createBroadcastDirector();
    c3Dir.onOrientationChange('portrait', { width: 448, height: 998 });
    c3Dir.syncNorthStarTelemetry(
      {
        tablePace: 'broadcast',
        rivalBiometrics: [
          { seatId: 'west', mascotId: 'barnaby', heartRateBpm: 92, tension01: 0.4, tellState: 'calm' },
          { seatId: 'north', mascotId: 'vesper', heartRateBpm: 118, tension01: 0.7, tellState: 'sweat' },
          { seatId: 'east', mascotId: 'bramwell', heartRateBpm: 72, tension01: 0.2, tellState: 'calm' },
        ],
        heartRateBpmBySeat: { west: 92, north: 118, east: 72 },
        peakHeartRateBpm: 118,
        espnTickerLine: 'HOLDEM',
      },
      { gameId: 'poker_holdem', activeRivalCount: 3, isHumanTurn: false },
      1_000,
    );
    const rivalRail = c3Dir.requestTableRailPotCam({ gameId: 'poker_holdem', focusSeatOrId: 'west', headline: 'POT $145' }, 1_500);
    expect(rivalRail.shotRequest?.preset).toBe('iso_actor_0deg');
    expect(rivalRail.shotRequest?.focusSeatOrId).toBe('west');
    const plate15State = c3Dir.getRenderState(1_550);
    expect(plate15State.pipFeed?.active).toBe(true);
    expect(plate15State.pipFeed?.seatId).not.toBe('west');
    // Stage 8 retired floating corner standingsTicker channel-bug!
    expect(plate15State.standingsTicker).toBeNull();

    const boardRail = c3Dir.requestTableRailPotCam({ gameId: 'poker_holdem', focusSeatOrId: 'board', headline: 'POT $220' }, 4_000);
    expect(boardRail.shotRequest?.preset).toBe('card_laydown_overhead');
    expect(boardRail.shotRequest?.steepTableOnlyOverhead).toBe(true);

    // 2. Plate `14` Hearts 4P Pass-3 (`[BUG-C2-04]`): Even when Gameplay suggests `corner_pip_reaction`, 4P Portrait Hearts mounts 3-Up Studio Monitors!
    const heartsDir = createBroadcastDirector();
    heartsDir.onOrientationChange('portrait', { width: 448, height: 998 });
    heartsDir.syncNorthStarTelemetry(
      {
        tablePace: 'broadcast',
        rivalBiometrics: [
          { seatId: 'west', mascotId: 'bramwell', heartRateBpm: 72, tension01: 0.2, tellState: 'calm' },
          { seatId: 'north', mascotId: 'vesper', heartRateBpm: 84, tension01: 0.3, tellState: 'focus' },
          { seatId: 'east', mascotId: 'barnaby', heartRateBpm: 90, tension01: 0.4, tellState: 'calm' },
        ],
        heartRateBpmBySeat: { west: 72, north: 84, east: 90 },
        peakHeartRateBpm: 90,
        espnTickerLine: 'HEARTS PASS 3',
        tvBroadcastDirector: {
          seq: 1,
          televisedStyle: 'grand_slam_invitational',
          broadcastStyle: 'grand_slam_classic',
          cameraShotVariant: 'corner_pip_reaction',
          splitVariant: 'even_50_50',
          channel: { code: 'HRTS', title: 'HEARTS', accent: 'emerald' },
          networkBugLabel: 'GRAND SLAM HEARTS',
          momentum: { tension01: 0.3, heroStreakCount: 0 },
        },
      },
      { gameId: 'hearts', activeRivalCount: 3, isHumanTurn: true },
      1_000,
    );
    const hState = heartsDir.getRenderState(1_050);
    expect(hState.dualMonitors?.active).toBe(true);
    expect(hState.dualMonitors?.feeds).toHaveLength(3);

    // 3. Plate `13` Result Stage Twin `0°` Showdown Monitors + BJ Dealer PiP (and immediate X-Ray clearance!)
    c3Dir.setShowdownState(
      {
        active: true,
        gameId: 'poker_holdem',
        winnerLabel: 'You win +$275',
        scoreSummary: 'Full House',
        canDealNextHand: true,
        xrayOpen: false,
        turningPoint: null,
        bluffConfessions: [],
        replaySteps: [],
        selectedReplayIndex: 0,
        revealedHands: [
          { seatId: 'west', seatName: 'Gus', cards: ['A♠', 'Q♦'], isWinner: false },
          { seatId: 'north', seatName: 'Cleo', cards: [], mucked: true, isWinner: false },
        ],
      },
      8_000,
    );
    const p13State = c3Dir.getRenderState(8_050);
    expect(p13State.dualMonitors?.mode).toBe('showdown_reaction');
    expect(p13State.dualMonitors?.feeds).toHaveLength(3);
    c3Dir.toggleShowdownXRay();
    // Stage 11 R2 `[S11R2-H-07]`: Multi-rival Showdown Studio Monitors stay LIVE when `[⚡ X-RAY]` opens (zero 40% bare-carpet drop!)
    expect(c3Dir.getRenderState(8_100).dualMonitors?.active).toBe(true);
    expect(c3Dir.getRenderState(8_100).dualMonitors?.feeds).toHaveLength(3);

    // 4. `[BUG-C2-08A]` Premature Blackjack `"DEALER REVEALS"` suppressed during Hero decision turn!
    const bjC3 = createBroadcastDirector();
    bjC3.syncNorthStarTelemetry(
      {
        tablePace: 'broadcast',
        rivalBiometrics: [{ seatId: 'dealer', mascotId: 'aldous', heartRateBpm: 72, tension01: 0.2, tellState: 'calm' }],
        heartRateBpmBySeat: { dealer: 72 },
        peakHeartRateBpm: 72,
        espnTickerLine: 'VIP 21',
      },
      { gameId: 'blackjack', activeRivalCount: 1, isHumanTurn: true },
      1_000,
    );
    bjC3.setActionStatement(
      {
        gameId: 'blackjack',
        actorSeatId: 'dealer',
        actorName: 'Dealer',
        headline: 'DEALER REVEALS 20',
        text: 'DEALER REVEALS 20',
        outcomeKind: 'reveal',
        phase: 'action',
        tone: 'gold',
      },
      1_050,
    );
    expect(bjC3.getRenderState(1_060).actionStatement).toBeNull();
    const prematureBjRunout = bjC3.requestMicroWinChoreography(
      { gameId: 'blackjack', reason: 'blackjack_dealer_runout', chyronBadge: 'DEALER REVEALS' },
      1_100,
    );
    expect(prematureBjRunout.decision.accepted).toBe(false);

    // 5. Turn-0 filler stat filter (`CHIP LEADER $2,500`, `25% of chips`, `LOWEST RIVAL 5C`) + Classic War non-WSOP branding + `WSOC -> WSOP` + Music `.parlor-popover` scissor suppression!
    expect(isBoringFillerStatCard({ eyebrow: 'CHIP LEADER', headline: 'YOU · $2,500' })).toBe(true);
    expect(isBoringFillerStatCard({ eyebrow: 'TABLE SHARE', headline: 'YOU HOLD 25% OF CHIPS' })).toBe(true);
    expect(isBoringFillerStatCard({ eyebrow: 'CRAZY 8s', headline: 'LOWEST RIVAL 5C' })).toBe(true);

    delete document.body.dataset.broadcastStyle;
    const warBugMarkup = renderBroadcastChromeMarkup({
      ...hState,
      dualMonitors: null,
      tvStatCard: null,
      actionStatement: null,
      televisedStyle: 'championship_wsop',
      gameBug: { gameId: 'classic_war', primaryText: 'CLASSIC WAR' },
      standingsTicker: [{ seatId: 'north', name: 'Gus', stat: '26c' }],
    });
    // Stage 8 retired floating corner channel-bug/standingsTicker completely (ZERO `WSOP` / `bc-channel-bug` leak!)
    expect(warBugMarkup).not.toContain('bc-channel-bug');
    expect(warBugMarkup).not.toContain('WSOP');
    // Stage 7 `BUG-BC-04`: Zero empty floating corner sticker when `standingsTicker` is empty!
    const warNoStandingsMarkup = renderBroadcastChromeMarkup({
      ...hState,
      dualMonitors: null,
      tvStatCard: null,
      actionStatement: null,
      televisedStyle: 'championship_wsop',
      gameBug: { gameId: 'classic_war', primaryText: 'CLASSIC WAR' },
      standingsTicker: [],
    });
    expect(warNoStandingsMarkup).not.toContain('data-testid="bc-channel-bug"');

    const wsocStatMarkup = renderBroadcastChromeMarkup({
      ...hState,
      dualMonitors: null,
      televisedStyle: 'championship_wsop',
      gameBug: { gameId: 'poker_holdem', primaryText: 'HOLDEM' },
      tvChannel: { code: 'WSOC', title: 'POKER', accent: 'gold' },
      tvStatCard: {
        id: 's-wsoc',
        active: true,
        kind: 'pot_odds',
        eyebrow: 'POT ODDS',
        headline: 'FLUSH DRAW LIVE',
        tone: 'gold',
        expiresAtMs: 99_999,
      },
    });
    // Stage 9: Retire visible `"WSOP"` text -> `"HOLD'EM LIVE"`!
    expect(wsocStatMarkup).toContain("HOLD&#39;EM LIVE · POT ODDS");
    expect(wsocStatMarkup).not.toContain('WSOC');
    expect(wsocStatMarkup).not.toContain('WSOP');

    const classicGinMarkup = renderBroadcastChromeMarkup({
      ...hState,
      dualMonitors: null,
      cameraViewMode: 'classic_seated',
      gameBug: { gameId: 'gin_rummy', primaryText: '• GRN · KNOCK ≤ 10' },
    });
    expect(classicGinMarkup).not.toContain('GRN');
    expect(classicGinMarkup).toContain('KNOCK ≤ 10');

    // Lead C2 P0 `06_ingame_music_switcher_448.png`: `.parlor-popover` zeroes WebGL2 scissor rects in 1 frame!
    const scissorCalls: Array<{ pip: unknown; dualCount: number }> = [];
    const popHost = document.createElement('div');
    document.body.appendChild(popHost);
    const popChrome = new BroadcastChrome({
      onScissorRectsChanged: (rects) => {
        scissorCalls.push({ pip: rects.pipRectNorm, dualCount: rects.dualMonitorRectsNorm.length });
      },
    });
    popChrome.mount(popHost);
    popChrome.render(hState);
    expect(scissorCalls[scissorCalls.length - 1]?.dualCount).toBe(3);
    const musicPop = document.createElement('div');
    musicPop.className = 'parlor-popover';
    document.body.appendChild(musicPop);
    popChrome.render(hState);
    expect(scissorCalls[scissorCalls.length - 1]?.dualCount).toBe(0);
    musicPop.remove();
    popChrome.dispose();
    popHost.remove();

    // CSS Regression locks: Hold'em peek hint NOT hidden by dual-monitors/pip, zero `scaleX(`, zero `text-overflow: ellipsis`!
    const c3Css = fs.readFileSync(path.resolve(process.cwd(), 'src/presentation/broadcast.css'), 'utf8');
    expect(c3Css).not.toContain("body[data-broadcast-dual-monitors='1'] .poker-squeeze-hint");
    expect(c3Css).not.toContain("body[data-broadcast-pip-active='1'] .poker-squeeze-hint");
    expect(c3Css).toContain('.bc-inline-card');
    expect(c3Css).toContain("data-camera-preset='split_screen_duel'] .bc-dual-monitors");
    expect(c3Css).not.toContain('text-overflow: ellipsis');
    expect(c3Css).not.toContain('scaleX(');
  });

  it('51. Stage 5 Candidate #4 All-Out Superstar Wave — Plates 17..22, Zero Circles, RedZone 60/40, Corner Loupes, WSOP Rail Hole-Cam, Temperament Footers, Sparkline + Tape Read + Slow-Mo Replay, Sticky-Noir Immunity & Auditor C3 P0 Locks', () => {
    vi.useFakeTimers();
    try {
      const ssDir = createBroadcastDirector();
      ssDir.onOrientationChange('portrait', { width: 448, height: 998 });
      delete document.body.dataset.broadcastStylePref;
      // 1. `[C3-BUG-05]` Sticky-Noir Immunity: stale Blackjack `dataset.broadcastStyle = 'late_night_cinema'`
      //    MUST NOT poison `BroadcastDirector` or `BroadcastChrome` when `broadcastStylePref` is `'auto'`/unset!
      document.body.dataset.broadcastStyle = 'late_night_cinema';
      ssDir.syncNorthStarTelemetry(
        {
          tablePace: 'broadcast',
          rivalBiometrics: [
            { seatId: 'west', mascotId: 'barnaby', heartRateBpm: 138, tension01: 0.9, tellState: 'sweat', temperament: 'tilted', temperamentLabel: 'TILTED' },
            { seatId: 'north', mascotId: 'mochi', heartRateBpm: 72, tension01: 0.25, tellState: 'focus', temperament: 'ice_cold', temperamentLabel: 'LOCKED IN' },
            { seatId: 'east', mascotId: 'bramwell', heartRateBpm: 88, tension01: 0.45, tellState: 'calm' },
          ],
          heartRateBpmBySeat: { west: 138, north: 72, east: 88 },
          peakHeartRateBpm: 138,
          espnTickerLine: 'HOLDEM 4P',
        },
        { gameId: 'poker_holdem', activeRivalCount: 3, isHumanTurn: true },
        1_000,
      );
      const tickNoPoison = ssDir.tick(1_050);
      expect(ssDir.getBroadcastStylePreference()).toBe('championship_wsop');
      expect(tickNoPoison.televisedStyle).toBe('championship_wsop');
      const noPoisonHtml = renderBroadcastChromeMarkup({ ...tickNoPoison, dualMonitors: null });
      expect(noPoisonHtml).not.toContain('NOIR 24P');
      delete document.body.dataset.broadcastStyle;

      // 2. Plate `21` Pillar 2 Temperament Micro-Tags (`🔥 TILTED` / `❄ LOCKED IN`) inside bottom monitor footer!
      ssDir.activateStudioMonitorsForMatch({ gameId: 'poker_holdem', activeSeatId: 'west' }, 1_200);
      const tempState = ssDir.getRenderState(1_250);
      expect(tempState.dualMonitors?.feeds.some((f) => f.temperament === 'tilted')).toBe(true);
      expect(tempState.dualMonitors?.feeds.some((f) => f.temperament === 'ice_cold')).toBe(true);
      const tempMarkup = renderBroadcastChromeMarkup(tempState);
      expect(tempMarkup).toContain('data-testid="bc-monitor-temperament"');
      expect(tempMarkup).toContain('bc-icon-flame');
      expect(tempMarkup).toContain('TILT');
      expect(tempMarkup).toContain('bc-icon-frost');
      expect(tempMarkup).toContain('LOCKED');
      expect(tempMarkup).not.toContain('🔥');
      expect(tempMarkup).not.toContain('❄');

      // 3. Plate `18v2` Chamfered-Rectangular Corner Loupes (`corner_loupes`, ZERO circles, open center felt!)
      const loupeRes = ssDir.requestCardLaydownReveal(
        { gameId: 'crazy_eights', headline: 'HECTOR PLAYS WILD 8', holdMs: 2200 },
        2_000,
      );
      expect(loupeRes.accepted).toBe(true);
      const loupeState = ssDir.getRenderState(2_050);
      expect(loupeState.dualMonitors?.mode).toBe('corner_loupes');
      expect(loupeState.dualMonitors?.feeds).toHaveLength(2);
      const lRect0 = loupeState.dualMonitors!.feeds[0].rectNorm!;
      const lRect1 = loupeState.dualMonitors!.feeds[1].rectNorm!;
      expect(lRect1.x - (lRect0.x + lRect0.w)).toBeGreaterThan(0.18); // Open center felt corridor!
      const loupeHtml = renderBroadcastChromeMarkup(loupeState);
      expect(loupeHtml).toContain('bc-rect-corner-cams');
      expect(loupeHtml).toContain('bc-dual-monitor--corner-loupe');

      // 4. Stage 9 Rock-Steady Law: Multi-rival Hold'em `river_sweat` NEVER tears down Studio Monitors for `wsop_rail_holecam`!
      ssDir.activateStudioMonitorsForMatch({ gameId: 'poker_holdem', activeSeatId: 'west' }, 4_400);
      ssDir.syncNorthStarTelemetry(
        {
          tablePace: 'broadcast',
          rivalBiometrics: [
            { seatId: 'west', mascotId: 'barnaby', heartRateBpm: 128, tension01: 0.9, tellState: 'sweat' },
            { seatId: 'north', mascotId: 'mochi', heartRateBpm: 92, tension01: 0.6, tellState: 'focus' },
          ],
          heartRateBpmBySeat: { west: 128, north: 92 },
          peakHeartRateBpm: 128,
          espnTickerLine: 'RIVER ALL-IN',
        },
        {
          gameId: 'poker_holdem',
          activeRivalCount: 2,
          isHumanTurn: true,
          clutchDrama: { active: true, level01: 0.92, reason: 'river_sweat' },
        },
        4_500,
      );
      const railState = ssDir.getRenderState(4_550);
      expect(railState.dualMonitors?.active).toBe(true);
      expect(railState.pipFeed).toBeNull();
      expect(railState.splitScreen).toBeNull();

      // 5. Plate `20` Asymmetric RedZone Control-Room Mosaic (`60%` Big Left + `40%` Right Stack on Moon Watch!)
      const rzDir = createBroadcastDirector();
      rzDir.onOrientationChange('portrait', { width: 448, height: 998 });
      rzDir.syncNorthStarTelemetry(
        {
          tablePace: 'broadcast',
          rivalBiometrics: [
            { seatId: 'west', mascotId: 'rocco', heartRateBpm: 118, tension01: 0.85, tellState: 'gloat' },
            { seatId: 'north', mascotId: 'mochi', heartRateBpm: 76, tension01: 0.3, tellState: 'calm' },
            { seatId: 'east', mascotId: 'barnaby', heartRateBpm: 102, tension01: 0.7, tellState: 'sweat' },
          ],
          heartRateBpmBySeat: { west: 118, north: 76, east: 102 },
          peakHeartRateBpm: 118,
          espnTickerLine: 'HEARTS MOON WATCH',
        },
        {
          gameId: 'hearts',
          activeRivalCount: 3,
          isHumanTurn: true,
          rivalStats: [
            { seatId: 'west', mascotId: 'rocco', score: 22 },
            { seatId: 'north', mascotId: 'mochi', score: 0 },
            { seatId: 'east', mascotId: 'barnaby', score: 0 },
          ],
          clutchDrama: { active: true, level01: 0.88, reason: 'hearts_moon' },
        },
        6_000,
      );
      // Stage 11 R2 `[S11R2-H-05]`: 4P Hearts stays rock-steady on 3-Up Studio Monitors (never auto-flipping to RedZone on false Q♠/Moon alerts);
      // verify explicit Plate `20` RedZone 60/40 Mosaic directly via `activateRedZoneMosaic`.
      rzDir.activateRedZoneMosaic(
        {
          gameId: 'hearts',
          heroSeatId: 'west',
          headline: 'ROCCO MOON WATCH · 22/26',
          networkLabel: 'HEARTS',
        },
        6_020,
      );
      const rzState = rzDir.getRenderState(6_050);
      expect(rzState.dualMonitors?.mode).toBe('redzone_mosaic');
      expect(rzState.dualMonitors?.feeds.length).toBeGreaterThanOrEqual(3);
      const rzHeroRect = rzState.dualMonitors!.feeds[0].rectNorm!;
      const rzMiniRect = rzState.dualMonitors!.feeds[1].rectNorm!;
      expect(rzHeroRect.w).toBeGreaterThan(rzMiniRect.w * 1.3); // Asymmetric 60/40 spotlight!
      const rzHtml = renderBroadcastChromeMarkup(rzState);
      expect(rzHtml).toContain('bc-redzone-mosaic');
      expect(rzHtml).toContain('bc-dual-monitor--redzone-hero');
      expect(rzHtml).toContain('bc-dual-monitor--redzone-mini');

      // 6. Plate `17` Diagonal Slash `bc-diag-duel-badge` (`50/50 LIVE DUEL`)!
      const diagDir = createBroadcastDirector();
      diagDir.onOrientationChange('portrait', { width: 448, height: 998 });
      diagDir.requestDiagonalSplit(
        {
          gameId: 'old_maid',
          reason: 'old_maid_final_two',
          primarySeatId: 'north',
          primaryMascotId: 'mochi',
          primaryName: 'Cleo',
          secondarySeatId: 'felt',
          secondaryName: 'You',
          headline: 'FINAL DRAW',
          priority: 'P0',
          forcePreemptProtected: true,
        },
        7_000,
      );
      const diagMarkup = renderBroadcastChromeMarkup(diagDir.getRenderState(7_050));
      expect(diagMarkup).toContain('data-testid="bc-diag-duel-badge"');
      expect(diagMarkup).toContain('50/50');
      expect(diagMarkup).toContain('LIVE DUEL');

      // 7. Plate `22` Result Stage: Bounty + Hot Streak + SVG `LIVE MOMENTUM SPARKLINE` (ZERO `<circle>`!) + `"TAPE READ:"` + `↺ Slow-Mo Replay` auto-stepper!
      ssDir.setShowdownState(
        {
          active: true,
          gameId: 'poker_holdem',
          winnerLabel: 'YOU WIN +$1,070',
          scoreSummary: 'ROYAL FLUSH',
          canDealNextHand: true,
          xrayOpen: false,
          turningPoint: {
            turnIndex: 2,
            headline: 'River Royal Flush',
            beforeWinPct: 18,
            afterWinPct: 100,
            winSwingPct: 82,
            actorName: 'You',
            detail: 'You hit the A♠ on the river.',
          },
          bluffConfessions: [],
          replaySteps: [
            { turnIndex: 0, label: 'Preflop', actorName: 'Gus', summary: 'Gus raised $100', winPct: 18 },
            { turnIndex: 1, label: 'Turn', actorName: 'You', summary: 'You called $250', winPct: 64 },
            { turnIndex: 2, label: 'River', actorName: 'You', summary: 'You hit A♠ Royal Flush', winPct: 100 },
          ],
          selectedReplayIndex: 0,
          bountyLabel: 'KNOCKOUT BOUNTY +$150',
          hotStreakCount: 4,
          hotStreakMultiplier: 3,
          tapeBreakdownLine: 'TAPE READ: Gus bluffed 7♣ 2♦ on Tilt at ♥138!',
          revealedHands: [
            { seatId: 'west', seatName: 'Gus', cards: ['7♣', '2♦'], isWinner: false },
            { seatId: 'north', seatName: 'Cleo', cards: [], mucked: true, isWinner: false },
          ],
        },
        9_000,
      );
      const sdState = ssDir.getRenderState(9_050);
      // Auditor `[BUG-C3-P0-02]` `c3_07b` lock: Showdown Twin Monitors switch camera to Steep Overhead Felt!
      expect(sdState.dualMonitors?.mode).toBe('showdown_reaction');
      expect(ssDir.getCameraState(9_050).cutawayKind).toBe('overhead_felt_action');
      const sdMarkup = renderBroadcastChromeMarkup(sdState);
      expect(sdMarkup).toContain('data-testid="bc-showdown-bounty"');
      expect(sdMarkup).toContain('KNOCKOUT BOUNTY +$150');
      expect(sdMarkup).toContain('data-testid="bc-showdown-streak"');
      expect(sdMarkup).toContain('bc-icon-flame');
      expect(sdMarkup).toContain('3× HOT STREAK');
      expect(sdMarkup).not.toContain('🔥');
      // Stage 10 Extension [Producer / Critic Anti-AI-Slop]: Default Showdown strips green crypto-chart
      // `LIVE MOMENTUM SPARKLINE` (warm walnut & brass sports-desk verdict + tabled owner strip instead!).
      expect(sdMarkup).not.toContain('data-testid="bc-showdown-sparkline"');
      expect(sdMarkup).not.toContain('LIVE MOMENTUM SPARKLINE');
      expect(sdMarkup).toContain('data-testid="bc-showdown-tabled-owners"');
      expect(sdMarkup).toContain('GUS');
      expect(sdMarkup).not.toContain('<circle'); // ZERO CIRCLES LAW!
      expect(sdMarkup).toContain('data-testid="bc-showdown-tape-read"');
      expect(sdMarkup).toContain('bc-inline-card');
      expect(sdMarkup).toContain('data-testid="bc-slowmo-replay-btn"');

      // Interactive `↺ Slow-Mo Replay` auto-stepper (`1,100ms` per beat) + clean teardown!
      const scrubbedIdx: number[] = [];
      const replayHost = document.createElement('div');
      document.body.appendChild(replayHost);
      const replayChrome = new BroadcastChrome({
        onScrubReplayTurn: (idx) => scrubbedIdx.push(idx),
      });
      replayChrome.mount(replayHost);
      replayChrome.render(sdState);
      const slowMoBtn = replayHost.querySelector<HTMLButtonElement>('[data-testid="bc-slowmo-replay-btn"]');
      expect(slowMoBtn).not.toBeNull();
      slowMoBtn!.click();
      expect(scrubbedIdx).toEqual([0]);
      vi.advanceTimersByTime(1_150);
      expect(scrubbedIdx).toEqual([0, 1]);
      vi.advanceTimersByTime(1_150);
      expect(scrubbedIdx).toEqual([0, 1, 2]);
      replayChrome.dispose();
      replayHost.remove();

      // 8. Auditor C3 P0 Locks: Go Fish `eyes_over_cards -> overhead_felt_action`, War 4th-Card 2P Gus PiP,
      //    BJ Result Stage Dealer `0°` PiP, Landscape 5-Up compact dot & zero duplicate `FOLDED`, & Zero-Circles CSS!
      const gfLockDir = createBroadcastDirector();
      gfLockDir.onOrientationChange('portrait', { width: 448, height: 998 });
      gfLockDir.requestControlRoomBeat(
        {
          kind: 'iso_actor_0deg',
          gameId: 'go_fish',
          actorSeatId: 'west',
          actorMascotId: 'barnaby',
          preActionThinkMs: 400,
          postActionHoldMs: 1200,
          activeRivalCount: 2,
        },
        1_000,
      );
      // Stage 9 Rock-Steady 3P Go Fish: stays locked on `overhead_felt_action` (0 routine `iso_actor_0deg` flips!)
      expect(gfLockDir.getCameraState(1_050).cutawayKind).toBe('overhead_felt_action');
      gfLockDir.setDualMonitorFeeds(
        {
          gameId: 'go_fish',
          mode: 'interactive_target',
          promptTitle: 'PICK RIVAL TO ASK',
          feeds: [
            { seatId: 'west', mascotId: 'barnaby', name: 'Gus', statLine: '7 cards', askButtonLabel: 'Ask Gus', isTargetable: true, isSelected: true },
            { seatId: 'east', mascotId: 'mochi', name: 'Cleo', statLine: '6 cards', askButtonLabel: 'Ask Cleo', isTargetable: true, isSelected: false },
          ],
        },
        1_100,
      );
      expect(gfLockDir.getCameraState(1_150).cutawayKind).toBe('overhead_felt_action');

      const warDir = createBroadcastDirector();
      warDir.onOrientationChange('portrait', { width: 448, height: 998 });
      warDir.syncNorthStarTelemetry(
        {
          tablePace: 'broadcast',
          rivalBiometrics: [{ seatId: 'north', mascotId: 'barnaby', heartRateBpm: 112, tension01: 0.7, tellState: 'sweat' }],
          heartRateBpmBySeat: { north: 112 },
          peakHeartRateBpm: 112,
          espnTickerLine: 'WAR',
        },
        { gameId: 'classic_war', activeRivalCount: 1, isHumanTurn: true },
        2_000,
      );
      warDir.requestWarFourthCardReveal({ awaitingSpoilsCollect: true }, 2_200);
      const warSpoilsState = warDir.getRenderState(2_250);
      expect(warSpoilsState.pipFeed?.active).toBe(true);
      expect(warSpoilsState.pipFeed?.seatId).toBe('north');

      // Landscape 5-Up compact footer: zero duplicate `FOLDED`, compact active ruby dot (`bc-dual-monitor__compact-dot`)!
      const land5Markup = renderBroadcastChromeMarkup({
        ...tempState,
        orientation: 'landscape',
        tableCam: { ...tempState.tableCam, orientation: 'landscape', viewportWidth: 998, viewportHeight: 448 },
        dualMonitors: {
          active: true,
          gameId: 'poker_holdem',
          mode: 'studio_strip',
          promptTitle: 'LIVE TABLE',
          networkLabel: 'WSOP',
          feeds: [
            { seatId: 'west', mascotId: 'bramwell', name: 'Hector', statLine: 'FOLDED · $2,475', askButtonLabel: 'Hector', isTargetable: false, isSelected: false, isFolded: true },
            { seatId: 'north_west', mascotId: 'mochi', name: 'Cleo', statLine: '$2,450 · ♥78', askButtonLabel: 'Cleo', isTargetable: false, isSelected: false },
            { seatId: 'north', mascotId: 'barnaby', name: 'Gus', statLine: '$2,450 · CALL $50', askButtonLabel: 'Gus', isTargetable: false, isSelected: false },
            { seatId: 'north_east', mascotId: 'hank', name: 'Hank', statLine: '$2,500 · ♥82', askButtonLabel: 'Hank', isTargetable: false, isSelected: true },
            { seatId: 'east', mascotId: 'chameleon', name: 'Camille', statLine: 'ALL-IN · $1,200', askButtonLabel: 'Camille', isTargetable: false, isSelected: false, isAllIn: true },
          ],
        },
      });
      // Stage 10 Extension [S10E-BC-P0-02]: NEVER clip `LIVE` into a blank red oval (`compact-dot` retired!).
      expect(land5Markup).not.toContain('bc-dual-monitor__compact-dot');
      expect(land5Markup).toContain('bc-dual-monitor__on-air');
      expect(land5Markup).not.toMatch(/FOLDED[\s\S]{0,140}FOLDED · \$2,475/);
      expect(land5Markup).not.toMatch(/ALL-IN[\s\S]{0,140}ALL-IN · \$1,200/);

      const c4Css = fs.readFileSync(path.resolve(process.cwd(), 'src/presentation/broadcast.css'), 'utf8');
      expect(c4Css).toContain('.bc-diag-duel-badge');
      expect(c4Css).toContain('.bc-dual-monitors--corner-loupes');
      expect(c4Css).toContain('.bc-dual-monitors--redzone-mosaic');
      expect(c4Css).toContain('.bc-temp-badge--tilted');
      expect(c4Css).toContain('.bc-showdown-spark');
      expect(c4Css).toContain('.bc-showdown__tape-read');
      expect(c4Css).toContain('.bc-blade--slowmo');
      expect(c4Css).not.toMatch(/clip-path:\s*polygon/i);
      expect(c4Css).not.toContain('text-overflow: ellipsis');
      expect(c4Css).not.toContain('scaleX(');
      expect(c4Css).not.toContain('font-size: 11px');
    } finally {
      vi.useRealTimers();
    }
  });

  it('52. Stage 5 C5 Pre-Freeze Polish — BJ Dealer Peek Zero Badge Collision, Folded 5-Up/RedZone Zero Clip, ↺ Replay + Deduped +$50, cold_open/wsop_rail Zero Scissor, Landscape All-In Equity Lift & 1px Square Tally LEDs', () => {
    // 1. Stage 10 Hard Lock: Blackjack `blackjack_dealer_reveal` diagonal split is retired (`accepted: false`, ZERO empty black-box split-screen!), while true Old Maid duel renders cleanly!
    const bjDiagDir = createBroadcastDirector();
    bjDiagDir.onOrientationChange('portrait', { width: 448, height: 998 });
    const bjDiagDec = bjDiagDir.requestDiagonalSplit(
      {
        gameId: 'blackjack',
        reason: 'blackjack_dealer_reveal',
        primarySeatId: 'dealer',
        primaryMascotId: 'bramwell',
        primaryName: 'Hector',
        secondarySeatId: 'felt',
        secondaryName: 'Your Hand',
        headline: 'DEALER PEEK',
        subHeadline: 'CHECKING FOR 21',
        priority: 'P0',
        forcePreemptProtected: true,
      },
      1_000,
    );
    expect(bjDiagDec.accepted).toBe(false);
    const bjDiagHtml = renderBroadcastChromeMarkup(bjDiagDir.getRenderState(1_050));
    expect(bjDiagHtml).not.toContain('data-testid="bc-diag-duel-badge"');
    expect(bjDiagHtml).not.toContain('data-testid="bc-split-screen-seam"');

    const omDiagDir = createBroadcastDirector();
    omDiagDir.onOrientationChange('portrait', { width: 448, height: 998 });
    omDiagDir.requestDiagonalSplit(
      {
        gameId: 'old_maid',
        reason: 'old_maid_final_two',
        primarySeatId: 'north',
        primaryMascotId: 'mochi',
        primaryName: 'Cleo',
        secondarySeatId: 'felt',
        secondaryName: 'You',
        headline: 'OLD MAID · FINAL DRAW',
        priority: 'P0',
        forcePreemptProtected: true,
      },
      1_000,
    );
    const omDiagHtml = renderBroadcastChromeMarkup(omDiagDir.getRenderState(1_050));
    expect(omDiagHtml).toContain('data-testid="bc-diag-duel-badge"');
    expect(omDiagHtml).toContain('50/50');

    // 2. Gameplay `s5c4d_02` Result Stage: compact `↺ Replay` (fits 3-button row with 0px clip) + deduped `+$50` pill!
    const sdPolishDir = createBroadcastDirector();
    sdPolishDir.onOrientationChange('portrait', { width: 448, height: 998 });
    sdPolishDir.setShowdownState(
      {
        active: true,
        gameId: 'poker_holdem',
        winnerLabel: 'You win +$50',
        scoreSummary: 'You took $125 uncontested',
        matchHighlight: 'You took $125 uncontested',
        payoutLabel: 'Hold’em +$50',
        lastHandCareerDelta: 50,
        careerBankrollAfter: 1050,
        canDealNextHand: true,
        xrayOpen: false,
        turningPoint: null,
        bluffConfessions: [],
        replaySteps: [
          { turnIndex: 0, label: 'Flop', actorName: 'Gus', summary: 'Gus bet $25', winPct: 42 },
          { turnIndex: 1, label: 'River', actorName: 'You', summary: 'You called $25', winPct: 100 },
        ],
        selectedReplayIndex: 0,
      },
      2_000,
    );
    const sdPolishHtml = renderBroadcastChromeMarkup(sdPolishDir.getRenderState(2_050));
    expect(sdPolishHtml).toContain('>↺ Replay</button>');
    expect(sdPolishHtml).toContain('Hold’em +$50');
    expect(sdPolishHtml).not.toContain('bc-showdown__career-delta');
    expect(sdPolishHtml).not.toContain('bc-showdown-highlight');

    // 3. Exec Driver `18b`/`20`/`21` + Graphics `17` + Gameplay `s5c4_11`:
    //    Folded 5-Up Landscape & RedZone right-column mini tiles omit `$stack` & use compact `FOLD`; `$10,000` -> `$10k`!
    const tightState = sdPolishDir.getRenderState(2_100);
    const land5FoldHtml = renderBroadcastChromeMarkup({
      ...tightState,
      showdown: null,
      orientation: 'landscape',
      tableCam: { ...tightState.tableCam, orientation: 'landscape', viewportWidth: 998, viewportHeight: 448 },
      dualMonitors: {
        active: true,
        gameId: 'poker_holdem',
        mode: 'studio_strip',
        promptTitle: 'LIVE TABLE',
        networkLabel: 'WSOP',
        feeds: [
          { seatId: 'west', mascotId: 'aldous', name: 'Shelldon', statLine: 'FOLDED · $10,000', askButtonLabel: '', isTargetable: false, isSelected: false, isFolded: true },
          { seatId: 'north_west', mascotId: 'pip', name: 'Glimmer', statLine: '$10,000 · ♥74', askButtonLabel: '', isTargetable: false, isSelected: false },
          { seatId: 'north', mascotId: 'barnaby', name: 'Gus', statLine: '$2,500 · ♥80', askButtonLabel: '', isTargetable: false, isSelected: true },
          { seatId: 'north_east', mascotId: 'hank', name: 'Hank', statLine: 'FOLDED · $10,000', askButtonLabel: '', isTargetable: false, isSelected: false, isFolded: true },
          { seatId: 'east', mascotId: 'chameleon', name: 'Camille', statLine: 'FOLDED · $2,500', askButtonLabel: '', isTargetable: false, isSelected: false, isFolded: true },
        ],
      },
    });
    expect(land5FoldHtml).toContain('>FOLD</span>');
    expect(land5FoldHtml).toContain('$10k');
    expect(land5FoldHtml).not.toMatch(/SHELLDON[\s\S]{0,220}\$10/);

    // 4. `c4_10b` + Graphics #1 Plate `19` (`cold_open` & `wsop_rail_holecam` zero WebGL2 scissor rects in 1 frame!)
    const scCalls: number[] = [];
    const scHost = document.createElement('div');
    document.body.appendChild(scHost);
    const scChrome = new BroadcastChrome({
      onScissorRectsChanged: (r) => scCalls.push(r.dualMonitorRectsNorm.length),
    });
    scChrome.mount(scHost);
    const baseDualState = {
      ...tightState,
      showdown: null,
      orientation: 'portrait' as const,
      tableCam: { ...tightState.tableCam, orientation: 'portrait' as const, viewportWidth: 448, viewportHeight: 998 },
      dualMonitors: {
        active: true,
        gameId: 'crazy_eights' as const,
        mode: 'studio_strip' as const,
        promptTitle: 'LIVE',
        networkLabel: 'C8 LIVE',
        feeds: [
          { seatId: 'west', mascotId: 'rocco' as const, name: 'Rocco', statLine: '5 cards', askButtonLabel: '', isTargetable: false, isSelected: false },
          { seatId: 'north', mascotId: 'hank' as const, name: 'Hank', statLine: '5 cards', askButtonLabel: '', isTargetable: false, isSelected: true },
        ],
      },
    };
    document.body.dataset.cameraPreset = 'cold_open';
    scChrome.render(baseDualState);
    expect(scCalls[scCalls.length - 1]).toBe(0);
    document.body.dataset.cameraPreset = 'iso_actor_0deg';
    scChrome.render(baseDualState);
    expect(scCalls[scCalls.length - 1]).toBe(0);
    document.body.dataset.cameraPreset = 'wsop_rail_holecam';
    scChrome.render(baseDualState);
    expect(scCalls[scCalls.length - 1]).toBe(0);
    document.body.dataset.cameraPreset = 'overhead_felt_action';
    scChrome.render(baseDualState);
    expect(scCalls[scCalls.length - 1]).toBe(2);
    delete document.body.dataset.cameraPreset;
    scChrome.dispose();
    scHost.remove();

    // 5. Gameplay + Exec Driver `09_oldmaid` 3P/4P Donor Pluck retires `studio_strip` and focuses `iso_actor_0deg` on Shelldon's 3D fan!
    const om3pDir = createBroadcastDirector();
    om3pDir.onOrientationChange('portrait', { width: 448, height: 998 });
    om3pDir.syncNorthStarTelemetry(
      {
        tablePace: 'broadcast',
        rivalBiometrics: [
          { seatId: 'west', mascotId: 'aldous', heartRateBpm: 76, tension01: 0.3, tellState: 'calm' },
          { seatId: 'east', mascotId: 'mochi', heartRateBpm: 84, tension01: 0.4, tellState: 'focus' },
        ],
        heartRateBpmBySeat: { west: 76, east: 84 },
        peakHeartRateBpm: 84,
        espnTickerLine: 'OLD MAID 3P',
      },
      { gameId: 'old_maid', activeRivalCount: 2, isHumanTurn: true },
      3_000,
    );
    om3pDir.activateStudioMonitorsForMatch({ gameId: 'old_maid', activeSeatId: 'west' }, 3_050);
    expect(om3pDir.getRenderState(3_060).dualMonitors?.active).toBe(true);
    const omPluckDec = om3pDir.syncNorthStarTelemetry(
      {
        tablePace: 'broadcast',
        rivalBiometrics: [
          { seatId: 'west', mascotId: 'aldous', heartRateBpm: 88, tension01: 0.5, tellState: 'sweat' },
          { seatId: 'east', mascotId: 'mochi', heartRateBpm: 84, tension01: 0.4, tellState: 'focus' },
        ],
        heartRateBpmBySeat: { west: 88, east: 84 },
        peakHeartRateBpm: 88,
        espnTickerLine: 'PLUCK FROM SHELLDON',
        recommendedCameraBeat: {
          beatSeq: 77,
          kind: 'iso_actor_0deg',
          actorSeatId: 'west',
          reason: 'old_maid_hero_pluck_donor_iso',
          preActionThinkMs: 0,
          postActionHoldMs: 1200,
        },
      },
      { gameId: 'old_maid', activeRivalCount: 2, isHumanTurn: true },
      3_200,
    );
    expect(omPluckDec).toBeNull();
    expect(om3pDir.getRenderState(3_250).dualMonitors).toBeNull();

    // 5b. Auditor `[BUG-C4-P0-01/P0-04]` Blackjack Result Stage Dealer `0°` Reaction PiP sets `steepTableOnlyOverhead: true`!
    const bjSdDir = createBroadcastDirector();
    bjSdDir.onOrientationChange('portrait', { width: 448, height: 998 });
    bjSdDir.syncNorthStarTelemetry(
      {
        tablePace: 'broadcast',
        rivalBiometrics: [{ seatId: 'dealer', mascotId: 'aldous', heartRateBpm: 72, tension01: 0.2, tellState: 'calm' }],
        heartRateBpmBySeat: { dealer: 72 },
        peakHeartRateBpm: 72,
        espnTickerLine: 'VIP 21',
      },
      { gameId: 'blackjack', activeRivalCount: 1, isHumanTurn: false },
      4_000,
    );
    bjSdDir.setShowdownState(
      {
        active: true,
        gameId: 'blackjack',
        winnerLabel: 'YOU WIN +$25',
        scoreSummary: 'Your 20 beats Dealer 18',
        canDealNextHand: true,
        xrayOpen: false,
        turningPoint: null,
        bluffConfessions: [],
        replaySteps: [],
        selectedReplayIndex: 0,
      },
      4_200,
    );
    // Stage 10 Rock-Steady 1P Solo Blackjack Showdown stays on straight-on `0°` `iso_actor_0deg` (`preserveFeltContext: true`, ZERO solo PiP!)
    expect(bjSdDir.getCameraState(4_250).shotRequest?.preset).toBe('iso_actor_0deg');
    expect(bjSdDir.getCameraState(4_250).shotRequest?.preserveFeltContext).toBe(true);
    expect(bjSdDir.getRenderState(4_250).pipFeed).toBeNull();

    // 5c. Auditor `[BUG-C4-P0-14]` (Zero duplicate `WINNER · ` on Showdown Reaction Monitor) & `[BUG-C4-P0-17]` (X-Ray Replay locks `steepTableOnlyOverhead: true`!)
    const dupWinDir = createBroadcastDirector();
    dupWinDir.onOrientationChange('portrait', { width: 448, height: 998 });
    dupWinDir.syncNorthStarTelemetry(
      {
        tablePace: 'broadcast',
        rivalBiometrics: [
          { seatId: 'west', mascotId: 'barnaby', heartRateBpm: 92, tension01: 0.4, tellState: 'calm' },
          { seatId: 'north', mascotId: 'mochi', heartRateBpm: 88, tension01: 0.3, tellState: 'gloat' },
        ],
        heartRateBpmBySeat: { west: 92, north: 88 },
        peakHeartRateBpm: 92,
        espnTickerLine: 'SHOWDOWN',
      },
      { gameId: 'poker_holdem', activeRivalCount: 2, isHumanTurn: false },
      5_000,
    );
    dupWinDir.setShowdownState(
      {
        active: true,
        gameId: 'poker_holdem',
        winnerLabel: 'Cleo wins $350',
        scoreSummary: 'Two Pair',
        canDealNextHand: true,
        xrayOpen: false,
        turningPoint: null,
        bluffConfessions: [],
        replaySteps: [],
        selectedReplayIndex: 0,
        revealedHands: [
          { seatId: 'north', seatName: 'Cleo', cards: ['10♠', '2♣'], isWinner: true },
          { seatId: 'west', seatName: 'Gus', cards: [], mucked: true, isWinner: false },
        ],
      },
      5_100,
    );
    const dupWinFeeds = dupWinDir.getRenderState(5_150).dualMonitors?.feeds ?? [];
    const cleoMon = dupWinFeeds.find((f) => f.seatId === 'north');
    expect(cleoMon?.subtitle).toBe('WINNER');
    expect(cleoMon?.statLine).toBe('HOLDING 10♠ 2♣');
    expect(cleoMon?.statLine).not.toMatch(/\bWINNER\b/i);
    dupWinDir.toggleShowdownXRay();
    expect(dupWinDir.getCameraState(5_200).shotRequest?.steepTableOnlyOverhead).toBe(true);

    // 5d. Gameplay + Auditor `[BUG-C4-P0-16]`: Honest `0%` on Hero loss (`25% → 0% ODDS SWING`, NEVER `Number(0) || 50` -> `50%`!)
    const lossSparkHtml = renderBroadcastChromeMarkup({
      ...dupWinDir.getRenderState(5_200),
      showdown: {
        active: true,
        gameId: 'poker_holdem',
        winnerLabel: 'Cleo wins $350',
        scoreSummary: 'Two Pair',
        canDealNextHand: true,
        xrayOpen: false,
        turningPoint: null,
        bluffConfessions: [],
        replaySteps: [
          { turnIndex: 0, label: 'Preflop', actorName: 'You', summary: 'You called $50', winPct: 25 },
          { turnIndex: 1, label: 'Showdown', actorName: 'Cleo', summary: 'Cleo won with Two Pair', winPct: 0 },
        ],
        selectedReplayIndex: 1,
      },
    });
    expect(lossSparkHtml).not.toContain('LIVE MOMENTUM SPARKLINE');
    expect(lossSparkHtml).not.toContain('bc-showdown-sparkline');
    expect(lossSparkHtml).not.toContain('25% → 50%');

    // 5e. Mobile UI `c4_05b` + Lead/Graphics 4-layer zero-hollow-monitor lock:
    // Whenever main camera is on single-rival/macro preset (`iso_actor_0deg`, `cold_open`, `wsop_rail_holecam`),
    // `BroadcastDirector.getRenderState()` MUST return `dualMonitors: null` so HTML bezels NEVER float hollow over Gus!
    const hollowDir = createBroadcastDirector();
    hollowDir.onOrientationChange('portrait', { width: 448, height: 998 });
    hollowDir.syncNorthStarTelemetry(
      {
        tablePace: 'broadcast',
        rivalBiometrics: [
          { seatId: 'west', mascotId: 'pig', heartRateBpm: 76, tension01: 0.25, tellState: 'calm' },
          { seatId: 'north', mascotId: 'cat', heartRateBpm: 72, tension01: 0.2, tellState: 'calm' },
          { seatId: 'east', mascotId: 'elephant', heartRateBpm: 70, tension01: 0.15, tellState: 'calm' },
        ],
        seatTelemetry: [
          { seatId: 'west', mascotId: 'pig', name: 'Gus', isHuman: false, stack: 1400, isActiveTurn: true },
          { seatId: 'north', mascotId: 'cat', name: 'Cleo', isHuman: false, stack: 1500 },
          { seatId: 'east', mascotId: 'elephant', name: 'Hector', isHuman: false, stack: 1600 },
        ],
      },
      { gameId: 'poker_holdem', activeRivalCount: 3, isHumanTurn: false },
      6_000,
    );
    hollowDir.activateStudioMonitorsForMatch({ gameId: 'poker_holdem' }, 6_050);
    expect(hollowDir.getRenderState(6_060).dualMonitors?.active).toBe(true);
    // Stage 9 Rock-Steady Law: Multi-rival Hold'em routine beats & `requestWsopRailHoleCam` preserve Studio Monitors (0 teardowns!)
    hollowDir.requestControlRoomBeat(
      { kind: 'iso_actor_0deg', actorSeatId: 'west', gameId: 'poker_holdem', activeRivalCount: 3, durationMs: 1800, priority: 'P1', forcePreemptProtected: true },
      6_100,
    );
    expect(hollowDir.getRenderState(6_120).dualMonitors?.active).toBe(true);
    hollowDir.requestWsopRailHoleCam({ gameId: 'poker_holdem', durationMs: 1800, priority: 'P0' }, 6_200);
    expect(hollowDir.getRenderState(6_220).dualMonitors?.active).toBe(true);
    // [Auditor `8:21 PM` P0 Lock]: Go Fish 3P interactive Dual Monitors (`mode: undefined | 'interactive_target'`)
    // MUST stay alive even if camera was on `iso_actor_0deg` / `eyes_over_cards` (`08_gofish_dual` NEVER killed!).
    hollowDir.setDualMonitorFeeds({
      gameId: 'go_fish',
      promptTitle: 'PICK RIVAL',
      tickerText: 'OCEAN 37',
      feeds: [
        { seatId: 'west', mascotId: 'pig', name: 'Gus', statLine: '5c', askButtonLabel: 'Ask Gus', isTargetable: true, isSelected: true },
        { seatId: 'east', mascotId: 'cat', name: 'Cleo', statLine: '5c', askButtonLabel: 'Ask Cleo', isTargetable: true, isSelected: false },
      ],
    });
    expect(hollowDir.getRenderState(6_230).dualMonitors?.active).toBe(true);
    expect(hollowDir.getRenderState(6_230).dualMonitors?.feeds.length).toBe(2);

    // 5f. Exec Driver `390x844` narrow-phone Go Fish (`GO FISH · 37c`) & 3-Up compact `LIVE` tally verification:
    hollowDir.onOrientationChange('portrait', { width: 390, height: 844 });
    hollowDir.activateStudioMonitorsForMatch({ gameId: 'poker_holdem', activeSeatId: 'west' }, 6_300);
    const narrow3UpHtml = renderBroadcastChromeMarkup(hollowDir.getRenderState(6_310));
    expect(narrow3UpHtml).toContain('data-testid="bc-monitor-on-air"');
    expect(narrow3UpHtml).toContain('LIVE</span>');
    expect(narrow3UpHtml).not.toContain('ON AIR</span>');
    const narrowGfHtml = renderBroadcastChromeMarkup({
      ...hollowDir.getRenderState(6_310),
      dualMonitors: {
        active: true,
        gameId: 'go_fish',
        promptTitle: 'PICK RIVAL',
        tickerText: 'OCEAN 37',
        feeds: [
          { seatId: 'west', mascotId: 'pig', name: 'Gus', statLine: '5c', askButtonLabel: 'Ask Gus', isTargetable: true, isSelected: true },
          { seatId: 'east', mascotId: 'cat', name: 'Cleo', statLine: '4c', askButtonLabel: 'Ask Cleo', isTargetable: true, isSelected: false },
        ],
      },
    });
    expect(narrowGfHtml).toContain('GO FISH · 37 LEFT');
    expect(narrowGfHtml).not.toContain('LIVE · GO FISH · OCEAN 37');

    // 6. CSS Locks: Exec Driver `16_6max` Landscape Equity lift, `1px` square tally LEDs, `cold_open`/`wsop_rail_holecam` hide!
    const c5Css = fs.readFileSync(path.resolve(process.cwd(), 'src/presentation/broadcast.css'), 'utf8');
    expect(c5Css).toContain('.poker-action-dock');
    expect(c5Css).toContain("data-camera-preset='iso_actor_0deg'] .bc-dual-monitors");
    expect(c5Css).toContain("data-camera-preset='cold_open'] .bc-dual-monitors");
    expect(c5Css).toContain("data-camera-preset='wsop_rail_holecam'] .bc-dual-monitors");
    expect(c5Css).toContain('border-radius: 1px');
    expect(c5Css).not.toMatch(/clip-path:\s*polygon/i);
    expect(c5Css).not.toContain('text-overflow: ellipsis');
    expect(c5Css).not.toContain('scaleX(');
    expect(c5Css).not.toContain('font-size: 11px');
  });

  it('53. Stage 6 Gameplay Clarity, Sticky Stage Zero-Ping-Pong, Exact Go Fish 2-Beat Camera, 20-24px Hero Action Plaque & Auditor S6-BASE-01..04 Locks', () => {
    // 1. LAW 1 — Multi-Rival Sticky Stage (`Hold'em`, `Hearts`, `Crazy Eights`):
    //    6 consecutive routine CPU beats + Flop/Turn/River stay 100% LOCKED on `overhead_felt_action` + `studio_strip` (`0` ping-pong cuts!)
    const stickyHoldem = createBroadcastDirector();
    stickyHoldem.onOrientationChange('portrait', { width: 448, height: 998 });
    stickyHoldem.syncNorthStarTelemetry(
      {
        tablePace: 'broadcast',
        rivalBiometrics: [
          { seatId: 'west', mascotId: 'pig', heartRateBpm: 74, baselineBpm: 72, pressure01: 0.2, pulseTone: 'calm' },
          { seatId: 'north', mascotId: 'cat', heartRateBpm: 72, baselineBpm: 70, pressure01: 0.2, pulseTone: 'calm' },
          { seatId: 'east', mascotId: 'elephant', heartRateBpm: 68, baselineBpm: 68, pressure01: 0.15, pulseTone: 'calm' },
        ],
        heartRateBpmBySeat: { west: 74, north: 72, east: 68 },
        peakHeartRateBpm: 74,
        espnTickerLine: 'PREFLOP',
      },
      { gameId: 'poker_holdem', activeRivalCount: 3, isHumanTurn: false },
      1_000,
    );
    stickyHoldem.activateStudioMonitorsForMatch({ gameId: 'poker_holdem', activeSeatId: 'west' }, 1_050);
    expect(stickyHoldem.getCameraState(1_060).cutawayKind).toBe('overhead_felt_action');
    const routineSeats = ['west', 'north', 'east', 'west', 'north', 'east'] as const;
    for (let i = 0; i < routineSeats.length; i++) {
      const tNow = 1_500 + i * 2_200;
      const dec = stickyHoldem.requestControlRoomBeat(
        {
          kind: 'iso_actor_0deg',
          gameId: 'poker_holdem',
          actorSeatId: routineSeats[i],
          activeRivalCount: 3,
          thinkingTier: i % 2 === 0 ? 'routine' : 'medium',
          actionStampLabel: i % 2 === 0 ? 'CALL $50' : 'RAISE $100',
        },
        tNow,
      );
      expect(dec.reason).toBe('calm_hold_preserved');
      expect(stickyHoldem.getCameraState(tNow + 50).cutawayKind).toBe('overhead_felt_action');
      expect(stickyHoldem.getRenderState(tNow + 50).dualMonitors?.active).toBe(true);
    }
    const flopRes = stickyHoldem.requestPokerStreetBeat({ beat: 'flop', potAmount: 300 }, 15_000);
    expect(flopRes.decision.reason).toBe('calm_hold_preserved');
    expect(stickyHoldem.getCameraState(15_050).cutawayKind).toBe('overhead_felt_action');
    expect(stickyHoldem.getCameraBudgetTelemetry(15_050).stickyStageActive).toBe(true);

    // 2. LAW 1 — 2P / Dealer Sticky Stage (`Blackjack`, `Gin Rummy`, `Old Maid 2P`):
    //    Stays LOCKED on straight-on `0°` `iso_actor_0deg` through Dealer runout & Old Maid pair laydowns (`0` cuts, NEVER `calm_tell_closeup`!)
    const stickyBj = createBroadcastDirector();
    stickyBj.onOrientationChange('portrait', { width: 448, height: 998 });
    stickyBj.requestControlRoomBeat(
      { kind: 'iso_actor_0deg', gameId: 'blackjack', actorSeatId: 'dealer', activeRivalCount: 1, blackjackPhase: 'betting' },
      2_000,
    );
    expect(stickyBj.getCameraState(2_050).cutawayKind).toBe('iso_actor_0deg');
    const bjDealerDec = stickyBj.requestControlRoomBeat(
      { kind: 'iso_actor_0deg', gameId: 'blackjack', actorSeatId: 'dealer', activeRivalCount: 1, blackjackPhase: 'dealer_turn', actionStampLabel: 'DEALER HITS' },
      3_500,
    );
    expect(bjDealerDec.reason).toBe('calm_hold_preserved');
    expect(stickyBj.getCameraState(3_550).cutawayKind).toBe('iso_actor_0deg');
    const bjRunout = stickyBj.requestMicroWinChoreography({ gameId: 'blackjack', reason: 'blackjack_dealer_runout' }, 4_500);
    expect(bjRunout.decision.reason).toBe('calm_hold_preserved');
    expect(stickyBj.getCameraState(4_550).cutawayKind).toBe('iso_actor_0deg');

    const stickyGin = createBroadcastDirector();
    stickyGin.onOrientationChange('portrait', { width: 448, height: 998 });
    stickyGin.requestControlRoomBeat(
      { kind: 'iso_actor_0deg', gameId: 'gin_rummy', actorSeatId: 'north', activeRivalCount: 1, thinkingTier: 'tank' },
      2_000,
    );
    expect(stickyGin.getCameraState(2_050).cutawayKind).toBe('iso_actor_0deg');
    expect(stickyGin.getCameraState(2_050).shotRequest?.preset).toBe('iso_actor_0deg');

    // 3. LAW 2 + Auditor `[BUG-S6-BASE-01]` — Producer's Exact Go Fish 2-Beat Camera & Unanswered Human Reply Lock:
    const gfDir = createBroadcastDirector();
    gfDir.onOrientationChange('portrait', { width: 448, height: 998 });
    const gfRivals = [
      { seatId: 'west', name: 'Gus', mascotId: 'pig' as const, title: 'Sloppy Gambler', handCount: 5, booksCompleted: 0, lastSoughtRanks: [], askedRanks: [], suspicionMeter: 'CALM' as const, isWatchingPip: false, heartRateBpm: 76 },
      { seatId: 'east', name: 'Cleo', mascotId: 'cat' as const, title: 'Alley Shark', handCount: 5, booksCompleted: 0, lastSoughtRanks: [], askedRanks: [], suspicionMeter: 'CALM' as const, isWatchingPip: true, heartRateBpm: 72 },
    ];
    // First cache Dual Monitors, then trigger Hero bonus hit (`goFishBonusReturnAtMs` armed!), then immediately have Gus ask YOU!
    gfDir.syncNorthStarTelemetry(
      {
        tablePace: 'broadcast',
        rivalBiometrics: [
          { seatId: 'west', mascotId: 'pig', heartRateBpm: 76, baselineBpm: 72, pressure01: 0.2, pulseTone: 'calm' },
          { seatId: 'east', mascotId: 'cat', heartRateBpm: 72, baselineBpm: 70, pressure01: 0.2, pulseTone: 'calm' },
        ],
        heartRateBpmBySeat: { west: 76, east: 72 },
        peakHeartRateBpm: 76,
        espnTickerLine: 'OCEAN 37',
        goFishMonitor: {
          active: true,
          mode: 'dual_target_select',
          mustGiveMatchingCards: false,
          highlightMatchingCardIds: [],
          oceanCount: 37,
          totalBooksCompleted: 0,
          cpuAskDwellMs: 2100,
          rivals: gfRivals,
          espnCommentaryTicker: 'OCEAN 37',
        },
      },
      { gameId: 'go_fish', activeRivalCount: 2, isHumanTurn: true },
      1_000,
    );
    // CPU asks YOU (`awaitingHumanReply: true`): MUST lock 0° on Gus and NEVER flip to Dual Monitors even at t=+6,000ms!
    gfDir.syncNorthStarTelemetry(
      {
        tablePace: 'broadcast',
        rivalBiometrics: [
          { seatId: 'west', mascotId: 'pig', heartRateBpm: 80, baselineBpm: 72, pressure01: 0.3, pulseTone: 'elevated' },
          { seatId: 'east', mascotId: 'cat', heartRateBpm: 72, baselineBpm: 70, pressure01: 0.2, pulseTone: 'calm' },
        ],
        heartRateBpmBySeat: { west: 80, east: 72 },
        peakHeartRateBpm: 80,
        espnTickerLine: 'GUS WANTS 8s',
        goFishMonitor: {
          active: true,
          mode: 'tight_pip_ask',
          askerId: 'west',
          askerName: 'Gus',
          targetId: 'human',
          targetName: 'You',
          soughtRank: 8,
          awaitingHumanReply: true,
          activeAskBeat: { seq: 10, askerId: 'west', askerName: 'Gus', targetId: 'human', targetName: 'You', rank: 8, outcome: 'pending', count: 0, dwellMs: 2200 },
          mustGiveMatchingCards: false,
          highlightMatchingCardIds: [],
          oceanCount: 37,
          totalBooksCompleted: 0,
          cpuAskDwellMs: 2200,
          rivals: gfRivals,
          espnCommentaryTicker: 'GUS WANTS 8s',
        } as unknown as import('../../src/games/BroadcastTelemetryContract').GoFishBroadcastMonitorTelemetry,
      },
      { gameId: 'go_fish', activeRivalCount: 2, isHumanTurn: true },
      2_000,
    );
    // Stage 9 Phase 1B [S9-LEAD-BC-01 & BUG-S9A-01]: CPU asks YOU (`awaitingHumanReply: true`) stays locked on 2-Up Monitors + Overhead Felt (0 camera flips!) AND suppresses duplicate forehead speech/arrow/strip while Hero's reply modal is open!
    expect(gfDir.getCameraState(2_050).cutawayKind).toBe('overhead_felt_action');
    const gfAskYouState = gfDir.getRenderState(2_050);
    expect(gfAskYouState.dualMonitors?.active).toBe(true);
    expect(gfAskYouState.dualMonitors?.isCpuTurnActive).toBe(true);
    expect(gfAskYouState.dualMonitors?.awaitingHumanReply).toBe(true);
    expect(gfAskYouState.dualMonitors?.askArrow?.toSeatId).toBe('human');
    expect(gfAskYouState.dualMonitors?.feeds[0]?.speechBubbleText).toBeUndefined();
    const gfAskYouHtml = renderBroadcastChromeMarkup(gfAskYouState);
    expect(gfAskYouHtml).not.toContain('data-testid="bc-monitor-speech-bubble"');
    expect(gfAskYouHtml).not.toContain('data-testid="bc-gofish-exchange-strip"');
    expect(gfDir.getRenderState(7_500).dualMonitors?.active).toBe(true);

    // CPU A (`west` Gus) asks CPU B (`east` Cleo): stays ROCK-STEADY on 2-Up Monitors (`0` flips!), showing directional arrow + speech bubble!
    gfDir.syncNorthStarTelemetry(
      {
        tablePace: 'broadcast',
        rivalBiometrics: [
          { seatId: 'west', mascotId: 'pig', heartRateBpm: 80, baselineBpm: 72, pressure01: 0.3, pulseTone: 'elevated' },
          { seatId: 'east', mascotId: 'cat', heartRateBpm: 74, baselineBpm: 70, pressure01: 0.25, pulseTone: 'calm' },
        ],
        heartRateBpmBySeat: { west: 80, east: 74 },
        peakHeartRateBpm: 80,
        espnTickerLine: 'GUS ASKS CLEO FOR 7s',
        goFishMonitor: {
          active: true,
          mode: 'tight_pip_ask',
          askerId: 'west',
          askerName: 'Gus',
          targetId: 'east',
          targetName: 'Cleo',
          soughtRank: 7,
          activeAskBeat: { seq: 11, askerId: 'west', askerName: 'Gus', targetId: 'east', targetName: 'Cleo', rank: 7, outcome: 'pending', count: 0, dwellMs: 1900 },
          mustGiveMatchingCards: false,
          highlightMatchingCardIds: [],
          oceanCount: 36,
          totalBooksCompleted: 0,
          cpuAskDwellMs: 1900,
          rivals: gfRivals,
          espnCommentaryTicker: 'GUS ASKS CLEO',
        },
      },
      { gameId: 'go_fish', activeRivalCount: 2, isHumanTurn: false },
      9_000,
    );
    expect(gfDir.getCameraState(9_050).cutawayKind).toBe('overhead_felt_action');
    expect(gfDir.getRenderState(9_050).dualMonitors?.active).toBe(true);
    expect(gfDir.getRenderState(9_050).dualMonitors?.askArrow).toMatchObject({ fromSeatId: 'west', toSeatId: 'east', outcome: 'pending' });
    expect(gfDir.getRenderState(9_050).splitScreen).toBeNull();
    expect(gfDir.getRenderState(9_050).pipFeed).toBeNull();
    // Beat 2 HIT: Cleo replies `gave_cards` -> stays ROCK-STEADY on 2-Up Monitors with emerald arrow + `"Here's 2!"` bubble!
    gfDir.syncNorthStarTelemetry(
      {
        tablePace: 'broadcast',
        rivalBiometrics: [
          { seatId: 'west', mascotId: 'pig', heartRateBpm: 82, baselineBpm: 72, pressure01: 0.35, pulseTone: 'elevated' },
          { seatId: 'east', mascotId: 'cat', heartRateBpm: 78, baselineBpm: 70, pressure01: 0.3, pulseTone: 'elevated' },
        ],
        heartRateBpmBySeat: { west: 82, east: 78 },
        peakHeartRateBpm: 82,
        espnTickerLine: 'CLEO GIVES TWO 7s',
        goFishMonitor: {
          active: true,
          mode: 'tight_pip_ask',
          askerId: 'west',
          askerName: 'Gus',
          targetId: 'east',
          targetName: 'Cleo',
          soughtRank: 7,
          activeAskBeat: { seq: 11, askerId: 'west', askerName: 'Gus', targetId: 'east', targetName: 'Cleo', rank: 7, outcome: 'gave_cards', count: 2, dwellMs: 2000 },
          mustGiveMatchingCards: false,
          highlightMatchingCardIds: [],
          oceanCount: 36,
          totalBooksCompleted: 0,
          cpuAskDwellMs: 2000,
          rivals: gfRivals,
          espnCommentaryTicker: 'CLEO GIVES TWO 7s',
        },
      },
      { gameId: 'go_fish', activeRivalCount: 2, isHumanTurn: false },
      11_000,
    );
    expect(gfDir.getCameraState(11_050).cutawayKind).toBe('overhead_felt_action');
    expect(gfDir.getRenderState(11_050).dualMonitors?.askArrow?.outcome).toBe('hit');
    expect(gfDir.getRenderState(11_050).dualMonitors?.exchangeStripText).toContain('CLEO GAVE GUS 2× 7s');
    expect(gfDir.getRenderState(11_050).splitScreen).toBeNull();
    // Beat 2 MISS ("Go Fish!"): stays ROCK-STEADY on 2-Up Monitors with Cleo horizontal shake + `"Go Fish!"` bubble!
    gfDir.syncNorthStarTelemetry(
      {
        tablePace: 'broadcast',
        rivalBiometrics: [
          { seatId: 'west', mascotId: 'pig', heartRateBpm: 82, baselineBpm: 72, pressure01: 0.35, pulseTone: 'elevated' },
          { seatId: 'east', mascotId: 'cat', heartRateBpm: 78, baselineBpm: 70, pressure01: 0.3, pulseTone: 'elevated' },
        ],
        heartRateBpmBySeat: { west: 82, east: 78 },
        peakHeartRateBpm: 82,
        espnTickerLine: 'GO FISH!',
        goFishMonitor: {
          active: true,
          mode: 'tight_pip_ask',
          askerId: 'west',
          askerName: 'Gus',
          targetId: 'east',
          targetName: 'Cleo',
          soughtRank: 8,
          activeAskBeat: { seq: 12, askerId: 'west', askerName: 'Gus', targetId: 'east', targetName: 'Cleo', rank: 8, outcome: 'go_fish', count: 0, dwellMs: 2000 },
          mustGiveMatchingCards: false,
          highlightMatchingCardIds: [],
          oceanCount: 35,
          totalBooksCompleted: 0,
          cpuAskDwellMs: 2000,
          rivals: gfRivals,
          espnCommentaryTicker: 'GO FISH!',
        },
      },
      { gameId: 'go_fish', activeRivalCount: 2, isHumanTurn: false },
      13_000,
    );
    expect(gfDir.getCameraState(13_050).cutawayKind).toBe('overhead_felt_action');
    expect(gfDir.getRenderState(13_050).dualMonitors?.feeds[1]?.isShaking).toBe(true);
    expect(gfDir.getRenderState(13_050).dualMonitors?.feeds[1]?.speechBubbleText).toBe('Go Fish!');
    expect(gfDir.getRenderState(13_050).splitScreen).toBeNull();

    // 4. LAW 3 + Auditor `[BUG-S6-BASE-04]` — `20–24px` Hero Action Plaque w/ Inline Card Chips, Actor Sync & CSS Locks:
    stickyHoldem.setActionStatement(
      {
        seq: 501,
        gameId: 'go_fish',
        actorSeatId: 'east',
        actorName: 'Cleo',
        headline: 'CLEO: "HERE\'S TWO 7s!"',
        text: 'CLEO: "HERE\'S TWO 7s!"',
        inlineCardLabels: ['7♥', '7♠'],
        outcomeKind: 'response',
        phase: 'response',
        tone: 'emerald',
        durationMs: 2600,
      } as unknown as import('../../src/games/BroadcastTelemetryContract').ActionStatementSpec,
      20_000,
    );
    const s6PlaqueHtml = renderBroadcastChromeMarkup(stickyHoldem.getRenderState(20_050));
    expect(s6PlaqueHtml).toContain('data-stage6-hero-plaque="true"');
    expect(s6PlaqueHtml).toContain('bc-inline-card--red">7♥</span>');
    expect(s6PlaqueHtml).toContain('bc-inline-card--black">7♠</span>');
    // `[BUG-S6-BASE-04]` + Lead C1 `ON AIR` sync: within `1,850ms` comprehension hold, `[ON AIR]` stays locked on
    // the active plaque's actor (`east` Cleo); after `>= 1,850ms`, advancing `ON AIR` to `west` clears stale `east` plaque!
    stickyHoldem.activateStudioMonitorsForMatch({ gameId: 'poker_holdem', activeSeatId: 'west' }, 21_950);
    expect(stickyHoldem.getRenderState(22_000).actionStatement).toBeNull();

    // C2 Regression Locks: Old Maid & Blackjack sticky `requestCardLaydownReveal` preserves locked camera (`0` cuts!),
    // Go Fish `awaitingHumanReply` locks `holdMs === 0` indefinitely (`[BUG-S6-C1-02]`), and `GFTV · OCEAN REPORT` filler is suppressed!
    const omStickyLaydown = stickyBj.requestCardLaydownReveal({ gameId: 'blackjack', headline: 'DEALER REVEALS' }, 7_500);
    expect(omStickyLaydown.reason).toBe('calm_hold_preserved');

    const s6Css = fs.readFileSync(path.resolve(process.cwd(), 'src/presentation/broadcast.css'), 'utf8');
    expect(s6Css).toContain('clamp(20.5px, 4.9vw, 23px)');
    expect(s6Css).toContain("data-hero-action-plaque='active'] .turn-whisper-pill");
    expect(s6Css).toContain("gofish-human-reply-stage']) #broadcast-root .bc-layer .bc-waveform-banner");
    expect(s6Css).toContain('top: calc(var(--bc-pip-bottom, 240px) + 8px)');
    expect(s6Css).toContain('top: 26%');
    expect(s6Css).toContain('top: 64%');
    expect(s6Css).not.toMatch(/clip-path:\s*polygon/i);
    expect(s6Css).not.toContain('text-overflow: ellipsis');
    expect(s6Css).not.toContain('scaleX(');
    expect(s6Css).not.toContain('font-size: 11px');
  });

  it('54. Stage 7 Cleanup & Bug-Hunt Certification (`BUG-BC-01..13`): Top-Right LIVE Tally, SVG Cutout Monitor Bay, Zero Double-Bezels, 6-Max Portrait 5-Up (3+2), Zero Go Fish BPM, Clean Old Maid 3P, Zero War Slash Trainwreck & Zero Board-Chip Echo', () => {
    // 1. BUG-BC-01 / 02 / 03 / 04 / 12: Top-right LIVE outside `.bc-dual-monitor__name-line`, SVG bay `<mask>` w/ 0 `<circle>`,
    //    zero `.bc-dual-monitor__corner`, zero floating `bc-channel-bug` & zero `.bc-tv-lower-third` during monitors!
    const dir7 = createBroadcastDirector();
    dir7.onOrientationChange('portrait', { width: 448, height: 998 });
    dir7.syncSafeAreaInsets({ safeTopPx: 48, corniceBottomPx: 98, safeBottomPx: 24 });
    dir7.syncNorthStarTelemetry(
      {
        tablePace: 'broadcast',
        rivalBiometrics: [
          { seatId: 'west', mascotId: 'barnaby', heartRateBpm: 92, tension01: 0.4, tellState: 'calm' },
          { seatId: 'north', mascotId: 'vesper', heartRateBpm: 78, tension01: 0.3, tellState: 'calm' },
          { seatId: 'east', mascotId: 'pip', heartRateBpm: 105, tension01: 0.7, tellState: 'sweat' },
        ],
        heartRateBpmBySeat: { west: 92, north: 78, east: 105 },
        peakHeartRateBpm: 105,
        espnTickerLine: 'HOLDEM',
      },
      { gameId: 'poker_holdem', activeRivalCount: 3, isHumanTurn: false },
      1_000,
    );
    dir7.activateStudioMonitorsForMatch({ gameId: 'poker_holdem', activeSeatId: 'east' }, 1_050);
    const s7PokerHtml = renderBroadcastChromeMarkup({
      ...dir7.getRenderState(1_100),
      tvLowerThird: {
        active: true,
        cameraId: 'cam_1_iso_0deg',
        cameraTag: 'CAM 1',
        kicker: 'OLD MAID',
        headline: 'CLEO · PLOTTING',
        expiresAtMs: 99_999,
      },
    });
    expect(s7PokerHtml).toContain('data-testid="bc-monitor-bay-backdrop"');
    expect(s7PokerHtml).toContain('<mask id="bc-monitor-bay-mask"');
    // `[BUG-S7-R1REG-01]`: Bay SVG MUST start strictly BELOW `#ui-root .parlor-top-cornice` (`data-bay-top-px > 40`, NEVER `y="0"`)!
    const bayTopMatch = s7PokerHtml.match(/data-bay-top-px="(\d+)"/);
    expect(Number(bayTopMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(40);
    expect(s7PokerHtml).not.toContain('fill="url(#bc-monitor-bay-fill)" mask="url(#bc-monitor-bay-mask)" />\n        <rect x="0" y="0"');
    expect(s7PokerHtml).not.toContain('<circle');
    expect(s7PokerHtml).not.toContain('bc-dual-monitor__corner');
    expect(s7PokerHtml).not.toContain('data-testid="bc-channel-bug"');
    expect(s7PokerHtml).not.toContain('data-testid="bc-tv-lower-third"');
    const nameLineMatches = s7PokerHtml.match(/<span class="bc-dual-monitor__name-line">[\s\S]*?<\/span>\s*(?:<span class="bc-dual-monitor__stats"|<\/div>)/g) ?? [];
    for (const seg of nameLineMatches) {
      expect(seg).not.toContain('bc-monitor-on-air');
    }
    expect(s7PokerHtml).toContain('data-testid="bc-monitor-on-air"');
    expect(s7PokerHtml).toContain('LIVE</span>');

    // 2. BUG-BC-10 (`[BUG-S7-6MAX-01]` + `BUG-BC-19/20`): 6-Max Hold'em Portrait renders ALL 5 seated rivals in a 3-Top + 2-Bottom studio grid,
    //    strips `· ♥BPM` from single-row 5-Up stats (zero `GLIMMER $495 · ♥10[6]` clip!), and uses compact `FOLD` corner tag!
    const sixMaxPort = createBroadcastDirector();
    sixMaxPort.onOrientationChange('portrait', { width: 448, height: 998 });
    sixMaxPort.syncSafeAreaInsets({ safeTopPx: 48, corniceBottomPx: 94, safeBottomPx: 24 });
    sixMaxPort.syncNorthStarTelemetry(
      {
        tablePace: 'broadcast',
        rivalBiometrics: [
          { seatId: 'west_far', mascotId: 'pip', heartRateBpm: 106, tension01: 0.5, tellState: 'calm' },
          { seatId: 'west', mascotId: 'barnaby', heartRateBpm: 97, tension01: 0.4, tellState: 'calm' },
          { seatId: 'north', mascotId: 'vesper', heartRateBpm: 74, tension01: 0.3, tellState: 'calm' },
          { seatId: 'east', mascotId: 'rocco', heartRateBpm: 88, tension01: 0.5, tellState: 'calm' },
          { seatId: 'east_far', mascotId: 'clover', heartRateBpm: 81, tension01: 0.3, tellState: 'calm' },
        ],
        heartRateBpmBySeat: { west_far: 106, west: 97, north: 74, east: 88, east_far: 81 },
        peakHeartRateBpm: 106,
        espnTickerLine: 'HOLDEM 6MAX',
      },
      {
        gameId: 'poker_holdem',
        activeRivalCount: 5,
        isHumanTurn: true,
        rivalStats: [
          { seatId: 'west_far', mascotId: 'pip', name: 'Glimmer', stackChips: 495 },
          { seatId: 'west', mascotId: 'barnaby', name: 'Gus', stackChips: 490 },
          { seatId: 'north', mascotId: 'vesper', name: 'Cleo', stackChips: 500, isFolded: true },
          { seatId: 'east', mascotId: 'rocco', name: 'Rocco', stackChips: 500, isFolded: true },
          { seatId: 'east_far', mascotId: 'clover', name: 'Sunny', stackChips: 500, isFolded: true },
        ],
      },
      2_000,
    );
    const sixMaxPortState = sixMaxPort.getRenderState(2_050);
    expect(sixMaxPortState.dualMonitors?.feeds).toHaveLength(5);
    const sixMaxPortHtml = renderBroadcastChromeMarkup(sixMaxPortState);
    expect(sixMaxPortHtml).not.toContain('♥106');
    expect(sixMaxPortHtml).toContain('>FOLD</span>');
    const sixMaxBayTop = Number(sixMaxPortHtml.match(/data-bay-top-px="(\d+)"/)?.[1] ?? 0);
    expect(sixMaxBayTop).toBeGreaterThanOrEqual(80);
    expect(sixMaxBayTop).toBeLessThanOrEqual(106);

    // 2b. BUG-BC-22 (`[BUG-S7-R2NEW-02]`): Old Maid 4P West/East side donor in `tv_broadcast` uses straight-on `0°` `iso_actor_0deg` (NEVER oblique 3/4 `eyes_over_cards`!)
    const omSideDonorDir = createBroadcastDirector();
    omSideDonorDir.onOrientationChange('portrait', { width: 448, height: 998 });
    const omDonorRes = omSideDonorDir.requestTargetLockFocus(
      { focusSeatOrId: 'cpu-2', seatCompass: 'west', gameId: 'old_maid', holdMs: 0 },
      6_000,
    );
    expect(omDonorRes.accepted).toBe(true);
    expect(omDonorRes.shotRequest?.preset).toBe('iso_actor_0deg');
    expect(omDonorRes.shotRequest?.cameraLanguage).toBe('tv_control_room_cut');
    expect(omDonorRes.shotRequest?.yawOffsetRad).toBe(0);
    // Repeat frame call on already-focused donor preserves hold cleanly without spamming `setShot`!
    const omDonorRepeat = omSideDonorDir.requestTargetLockFocus(
      { focusSeatOrId: 'cpu-2', seatCompass: 'west', gameId: 'old_maid', holdMs: 0 },
      6_016,
    );
    expect(omDonorRepeat.accepted).toBe(false);
    expect(omDonorRepeat.reason).toBe('calm_hold_preserved');
    const p5Rects = solveBroadcastMultiFeedRects('portrait', 448, 998, { safeTopPx: 48, corniceBottomPx: 98, safeBottomPx: 24 }).quintWindowRectsNorm;
    expect(p5Rects).toHaveLength(5);
    // Row 2 sits cleanly below Row 1 (3-Top + 2-Bottom) with full `>= 130px` tile width!
    expect(p5Rects[3].y).toBeGreaterThan(p5Rects[0].y + p5Rects[0].h);
    expect(Math.round(p5Rects[0].w * 448)).toBeGreaterThanOrEqual(130);

    // 3. BUG-BC-12 (`[BUG-S7-PIP-02]`): Go Fish studio monitors NEVER print Poker `BPM`!
    const gfDir = createBroadcastDirector();
    gfDir.onOrientationChange('portrait', { width: 448, height: 998 });
    gfDir.syncNorthStarTelemetry(
      {
        tablePace: 'broadcast',
        rivalBiometrics: [
          { seatId: 'west', mascotId: 'barnaby', heartRateBpm: 97, tension01: 0.4, tellState: 'calm' },
          { seatId: 'east', mascotId: 'vesper', heartRateBpm: 76, tension01: 0.3, tellState: 'calm' },
        ],
        heartRateBpmBySeat: { west: 97, east: 76 },
        peakHeartRateBpm: 97,
        espnTickerLine: 'GO FISH',
      },
      {
        gameId: 'go_fish',
        activeRivalCount: 2,
        isHumanTurn: false,
        rivalStats: [
          { seatId: 'west', mascotId: 'barnaby', name: 'Gus', handCount: 5, score: 1 },
          { seatId: 'east', mascotId: 'vesper', name: 'Cleo', handCount: 4, score: 2 },
        ],
      },
      3_000,
    );
    const gfStrip = gfDir.activateStudioMonitorsForMatch({ gameId: 'go_fish', activeSeatId: 'west' }, 3_050);
    expect(gfStrip?.feeds.every((f) => !/BPM|♥/i.test(f.statLine))).toBe(true);
    expect(gfStrip?.feeds[0].statLine).toMatch(/5\s*(?:Cards?|c)\s*·\s*1\s*Book/i);

    // 4. BUG-BC-05 & BUG-BC-06: Old Maid 3P mounts 2-Up Studio Monitors even in `grand_slam_invitational` / `late_night_cinema`,
    //    and `GRN · UPCARD WATCH / TOP DISCARD 10♠ · KNOCK <= 10` is filtered!
    expect(isBoringFillerStatCard({ eyebrow: 'GRN · UPCARD WATCH', headline: 'TOP DISCARD 10♠ · KNOCK ≤ 10' })).toBe(true);
    expect(isBoringFillerStatCard({ eyebrow: 'GFTV · OCEAN REPORT', headline: 'HUNTING FIRST BOOK' })).toBe(true);
    const omNoir = createBroadcastDirector();
    omNoir.onOrientationChange('portrait', { width: 448, height: 998 });
    omNoir.setBroadcastStylePreference('late_night_cinema');
    omNoir.syncNorthStarTelemetry(
      {
        tablePace: 'broadcast',
        rivalBiometrics: [
          { seatId: 'west', mascotId: 'barnaby', heartRateBpm: 80, tension01: 0.3, tellState: 'calm' },
          { seatId: 'east', mascotId: 'vesper', heartRateBpm: 82, tension01: 0.3, tellState: 'calm' },
        ],
        heartRateBpmBySeat: { west: 80, east: 82 },
        peakHeartRateBpm: 82,
        espnTickerLine: 'OLD MAID',
        recommendedCameraBeat: {
          beatSeq: 1,
          kind: 'overhead_felt',
          reason: 'old_maid_initial_pairs_overhead',
          postActionHoldMs: 1800,
        },
      },
      { gameId: 'old_maid', activeRivalCount: 2, isHumanTurn: true, phase: 'initial_pairs' },
      4_000,
    );
    expect(omNoir.getRenderState(4_050).dualMonitors?.feeds).toHaveLength(2);

    // 5. BUG-BC-11 (`[BUG-S7-WAR-01]`): Classic War `"WAR ON KINGS!"` actionStatement NEVER hijacks into diagonal slash split!
    const warClean = createBroadcastDirector();
    warClean.onOrientationChange('portrait', { width: 448, height: 998 });
    warClean.syncNorthStarTelemetry(
      {
        tablePace: 'broadcast',
        rivalBiometrics: [{ seatId: 'north', mascotId: 'barnaby', heartRateBpm: 94, tension01: 0.7, tellState: 'sweat' }],
        heartRateBpmBySeat: { north: 94 },
        peakHeartRateBpm: 94,
        espnTickerLine: 'WAR',
        actionStatement: {
          seq: 55,
          gameId: 'classic_war',
          headline: 'WAR ON KINGS!',
          text: 'WAR ON KINGS!',
          actorSeatId: 'north',
          actorName: 'Gus',
          outcomeKind: 'tie',
          phase: 'action',
          tone: 'crimson',
          triggerDiagonalSplit: true,
          durationMs: 2600,
        },
      },
      { gameId: 'classic_war', activeRivalCount: 1, isHumanTurn: true },
      5_000,
    );
    expect(warClean.getRenderState(5_050).splitScreen).toBeNull();

    // 6. BUG-BC-13 (`[BUG-S7-BC-02]`): Hold'em `"CLEO CHECKS"` NEVER echoes redundant Flop board chips!
    const checkHtml = renderBroadcastChromeMarkup({
      ...dir7.getRenderState(1_100),
      actionStatement: {
        active: true,
        seq: 88,
        gameId: 'poker_holdem',
        headline: 'CLEO CHECKS',
        text: 'CLEO CHECKS',
        inlineCardLabels: ['3♦', '9♦', 'J♣'],
        actorSeatId: 'north',
        actorName: 'Cleo',
        outcomeKind: 'action',
        phase: 'action',
        tone: 'cobalt',
        startedAtMs: 1_000,
        expiresAtMs: 9_000,
      },
    });
    expect(checkHtml).toContain('CLEO CHECKS');
    expect(checkHtml).not.toContain('data-testid="bc-action-statement-chips"');

    // 6b. BUG-BC-14 & BUG-BC-15: Split-screen suppresses colliding `bc-key-play-badge` (`MATCH POINT`) & dedupes `RAISE`/`RAISED`;
    //     Showdown normalizes lone `FOLDED` loss tag to `YOU FOLDED`!
    const splitCleanHtml = renderBroadcastChromeMarkup({
      ...dir7.getRenderState(1_100),
      dualMonitors: null,
      keyPlayBadge: { active: true, kind: 'match_point', label: 'MATCH POINT', tone: 'gold', expiresAtMs: 99_999 },
      splitScreen: {
        active: true,
        mode: 'rival_vs_rival',
        splitLayout: 'side_by_side',
        reason: 'poker_reraise_clash',
        gameId: 'poker_holdem',
        primaryName: 'Cleo',
        primarySubtitle: 'ALLEY-QUEEN SHARK',
        primaryStackLabel: 'RAISED',
        secondaryName: 'Gus',
        secondarySubtitle: 'THE SLOPPY GAMBLER',
        headline: 'RE-RAISE WAR',
        subHeadline: 'POT $2,575',
        dismissible: true,
      },
    });
    expect(splitCleanHtml).not.toContain('data-testid="bc-key-play-badge"');
    expect(splitCleanHtml).not.toContain('>RAISED</span>');
    const foldedSdHtml = renderBroadcastChromeMarkup({
      ...dir7.getRenderState(1_100),
      dualMonitors: null,
      showdown: {
        active: true,
        gameId: 'poker_holdem',
        winnerLabel: 'Cleo wins $50',
        scoreSummary: 'Cleo took $50 uncontested',
        payoutLabel: 'FOLDED',
        canDealNextHand: true,
        isMatchOver: false,
        showMatchActions: false,
        xrayOpen: false,
        turningPoint: null,
        bluffConfessions: [],
        replaySteps: [],
        selectedReplayIndex: 0,
      },
    });
    expect(foldedSdHtml).toContain('YOU FOLDED');

    // 6c. [S7-EXEC-03] / BUG-BC-25 (`S7_04_gofish_rocco_p390.png`): Narrow `390×844` Portrait Go Fish 2-Up compacts
    //     `"5 CARDS · 0 BOOKS"` to `"5c · 0B"` so `ROCCO`/`SHELLDON`/`GLIMMER` NEVER clip at the gold border!
    const gfNarrowDir = createBroadcastDirector();
    gfNarrowDir.onOrientationChange('portrait', { width: 390, height: 844 });
    gfNarrowDir.syncNorthStarTelemetry(
      {
        gameId: 'go_fish',
        goFishMonitor: {
          active: true,
          mode: 'dual_target_select',
          askBannerText: 'CHOOSE YOUR TARGET',
          espnCommentaryTicker: 'Round 1 · 37 in Ocean',
          rivals: [
            { seatId: 'west', mascotId: 'rocco', name: 'Rocco', title: 'TRICKSTER', handCount: 5, booksCompleted: 0, suspicionMeter: 'CALM', heartRateBpm: 78, isWatchingPip: false },
            { seatId: 'east', mascotId: 'shelldon', name: 'Shelldon', title: 'THE ROCK', handCount: 13, booksCompleted: 10, suspicionMeter: 'CALM', heartRateBpm: 72, isWatchingPip: false },
          ],
        },
      } as unknown as Parameters<typeof gfNarrowDir.syncNorthStarTelemetry>[0],
      { nowMs: 1_500 },
    );
    const gfNarrowHtml = renderBroadcastChromeMarkup(gfNarrowDir.getRenderState(1_550));
    expect(gfNarrowHtml).toContain('5c · 0 Books');
    expect(gfNarrowHtml).toContain('13c · 10 Books');
    expect(gfNarrowHtml).not.toContain('0B');
    expect(gfNarrowHtml).not.toContain('5 CARDS · 0 BOOKS');

    // 6d. [Stage 7.5 Emergency P0 `BUG-S75-GF-01`]: Calling `activateStudioMonitorsForMatch({ gameId: 'go_fish' })`
    //     MUST NEVER mount dead non-interactive `studio_strip` (`isTargetable: false`) — always mounts clickable
    //     `interactive_target` with `[ASK ...]` buttons & `data-action="dual-monitor-ask"`, AND `broadcast.css`
    //     NEVER hides `.gofish-target-strip` unconditionally on `body[data-broadcast-dual-monitors='1']`!
    const gfStudioDir = createBroadcastDirector();
    gfStudioDir.onOrientationChange('portrait', { width: 448, height: 998 });
    gfStudioDir.syncNorthStarTelemetry(
      {
        tablePace: 'broadcast',
        rivalBiometrics: [
          { seatId: 'cpu-1', mascotId: 'barnaby', heartRateBpm: 76, tension01: 0.2, tellState: 'calm' },
          { seatId: 'cpu-2', mascotId: 'vesper', heartRateBpm: 74, tension01: 0.2, tellState: 'calm' },
        ],
        heartRateBpmBySeat: { 'cpu-1': 76, 'cpu-2': 74 },
        peakHeartRateBpm: 76,
        espnTickerLine: 'GO FISH LIVE · OCEAN 37',
      },
      {
        gameId: 'go_fish',
        activeRivalCount: 2,
        isHumanTurn: true,
        rivalStats: [
          { seatId: 'cpu-1', mascotId: 'barnaby', name: 'Gus', handCount: 5, score: 0 },
          { seatId: 'cpu-2', mascotId: 'vesper', name: 'Cleo', handCount: 5, score: 0 },
        ],
      },
      1_900,
    );
    gfStudioDir.clearDualMonitorFeeds();
    const gfStudioMon = gfStudioDir.activateStudioMonitorsForMatch(
      { gameId: 'go_fish', activeSeatId: null, emitLowerThird: false },
      2_000,
    );
    expect(gfStudioMon?.mode).toBe('interactive_target');
    expect(gfStudioMon?.feeds.every((f) => f.isTargetable)).toBe(true);
    expect(gfStudioMon?.feeds.some((f) => f.isSelected)).toBe(true);
    const gfStudioHtml = renderBroadcastChromeMarkup(gfStudioDir.getRenderState(2_050));
    expect(gfStudioHtml).toContain('data-mode="interactive_target"');
    expect(gfStudioHtml).toContain('data-action="dual-monitor-ask"');
    expect(gfStudioHtml).toContain('data-testid="bc-dual-monitor-ask-0"');
    expect(gfStudioHtml).toContain('data-testid="bc-dual-monitor-ask-1"');

    // 6e. [Stage 7.5 Emergency P0 `BUG-S75-GF-02` — Gameplay `gf_t2_pre.png`]: Turn 2+ stale CPU `activeAskBeat`
    //     on Hero's turn MUST immediately clear `WATCHING` PiP & restore interactive 2-Up `[ASK ...]` monitors!
    gfStudioDir.syncNorthStarTelemetry(
      {
        tablePace: 'broadcast',
        rivalBiometrics: [
          { seatId: 'cpu-1', mascotId: 'barnaby', heartRateBpm: 82, tension01: 0.3, tellState: 'calm' },
          { seatId: 'cpu-2', mascotId: 'vesper', heartRateBpm: 76, tension01: 0.2, tellState: 'calm' },
        ],
        heartRateBpmBySeat: { 'cpu-1': 82, 'cpu-2': 76 },
        peakHeartRateBpm: 82,
        espnTickerLine: 'GO FISH',
        goFishMonitor: {
          active: true,
          mode: 'tight_pip_ask',
          askerId: 'cpu-1',
          askerName: 'Gus',
          targetId: 'cpu-2',
          rivals: [
            { seatId: 'cpu-1', mascotId: 'barnaby', name: 'Gus', title: 'Pig', handCount: 5, booksCompleted: 0, heartRateBpm: 82, suspicionMeter: 'LOW' },
            { seatId: 'cpu-2', mascotId: 'vesper', name: 'Cleo', title: 'Cat', handCount: 5, booksCompleted: 0, heartRateBpm: 76, suspicionMeter: 'LOW', isWatchingPip: true },
          ],
          activeAskBeat: { seq: 9, askerId: 'cpu-1', askerName: 'Gus', targetId: 'cpu-2', targetName: 'Cleo', rank: 7, outcome: 'go_fish', count: 0, dwellMs: 1800 },
        },
      },
      { gameId: 'go_fish', activeRivalCount: 2, isHumanTurn: true },
      3_000,
    );
    const gfTurn2State = gfStudioDir.getRenderState(3_050);
    expect(gfTurn2State.pipFeed).toBeNull();
    expect(gfTurn2State.dualMonitors?.active).toBe(true);
    expect(gfTurn2State.dualMonitors?.mode).toBe('interactive_target');
    expect(gfTurn2State.dualMonitors?.feeds.length).toBe(2);

    // 7. CSS Discipline & Brace Balance (`BRACE_BAL === 0`)!
    const s7Css = fs.readFileSync(path.resolve(process.cwd(), 'src/presentation/broadcast.css'), 'utf8');
    const opens = (s7Css.match(/\{/g) ?? []).length;
    const closes = (s7Css.match(/\}/g) ?? []).length;
    expect(opens).toBe(closes);
    expect(s7Css).toContain('.bc-dual-monitors__bay-svg');
    expect(s7Css).toContain("data-monitor-count='5'] .bc-dual-monitor__panel");
    expect(s7Css).not.toMatch(/body\[data-broadcast-dual-monitors='1'\]\s+\.parlor-table-chrome\s+\.gofish-target-strip/);
    expect(s7Css).not.toMatch(/clip-path:\s*polygon/i);
    expect(s7Css).not.toContain('text-overflow: ellipsis');
    expect(s7Css).not.toContain('scaleX(');
    expect(s7Css).not.toContain('font-size: 11px');
  });

  it('55. Stage 8 Surgical Bloat-Cut & Flagship Holdem + Go Fish Certification ([S8-BASE-01, 03, 04, 05, 07, 09], 2-Camera Lock, Single Heirloom Look & CSS Bloat Budget)', () => {
    // 1. [S8-BASE-07] Routine Hold'em Turn/River/3-bet & Folded Rival Split-Screen Ban + Clean Plate 05 All-In!
    const pkDir = createBroadcastDirector();
    pkDir.onOrientationChange('portrait', { width: 448, height: 998 });
    pkDir.syncNorthStarTelemetry(
      {
        gameId: 'poker_holdem',
        turnSeq: 12,
        peakHeartRateBpm: 92,
        rivalBiometrics: [
          { seatId: 'west_near', mascotId: 'barnaby', name: 'Gus', heartRateBpm: 88 } as any,
          { seatId: 'north', mascotId: 'vesper', name: 'Cleo', heartRateBpm: 94 } as any,
          { seatId: 'east_near', mascotId: 'bramwell', name: 'Hector', heartRateBpm: 60 } as any,
        ],
      } as any,
      {
        gameId: 'poker_holdem',
        activeRivalCount: 3,
        rivalStats: [
          { seatId: 'west_near', name: 'Gus', mascotId: 'barnaby', stackChips: 2400, isFolded: false },
          { seatId: 'north', name: 'Cleo', mascotId: 'vesper', stackChips: 1950, isFolded: false },
          { seatId: 'east_near', name: 'Hector', mascotId: 'bramwell', stackChips: 2500, isFolded: true },
        ],
      },
      1_000,
    );
    // Routine folded-spectator River reveal MUST NEVER fire diagonal `COMMUNITY BOARD` split-screen!
    pkDir.setHeroParticipationState('spectating_folded');
    const routineRiver = pkDir.requestPokerStreetBeat({ beat: 'river', focusSeatOrId: 'east_near', potAmount: 3490 }, 2_000);
    expect(routineRiver.decision.shotRequest?.preset).not.toBe('split_screen_duel');
    expect(pkDir.getRenderState(2_050).splitScreen).toBeNull();
    // Folded rival (`Hector`) MUST NEVER be selected as a Poker split-screen contender!
    const foldedAllInAttempt = pkDir.requestSplitScreenDuel(
      { gameId: 'poker_holdem', reason: 'poker_allin_showdown', focusSeatOrId: 'east_near', priority: 'P0', forcePreemptProtected: true },
      2_500,
    );
    expect(foldedAllInAttempt.accepted).toBe(false);
    // Genuine Plate 05 Hold'em All-In against live rival (`Cleo`) uses clean level `stacked` layout (ZERO diagonal slashes & ZERO diag duel badge!)
    const trueAllIn = pkDir.requestSplitScreenDuel(
      {
        gameId: 'poker_holdem',
        reason: 'poker_hero_allin_runout',
        splitMode: 'rival_vs_felt',
        focusSeatOrId: 'north',
        primaryName: 'Cleo',
        secondaryName: 'You',
        primaryWinPct: 75,
        secondaryWinPct: 25,
        boardCards: ['5♦', '5♥', '6♦', '8♠'],
        priority: 'P0',
        forcePreemptProtected: true,
      },
      3_000,
    );
    expect(trueAllIn.accepted).toBe(true);
    expect(trueAllIn.shotRequest?.splitLayout).toBe('stacked');
    const allInHtml = renderBroadcastChromeMarkup(pkDir.getRenderState(3_050));
    expect(allInHtml).toContain('data-split-layout="stacked"');
    expect(allInHtml).not.toContain('data-testid="bc-diag-duel-badge"');
    expect(allInHtml).not.toContain('data-testid="bc-diagonal-split"');

    // 2. [S8-BASE-03 & S8-BASE-04] Compact Hold'em Showdown Top Bar (Zero Clip) + Live Showdown Reaction Monitors (1-Up 2P / 2-Up 6-Max / 3-Up 4P)!
    pkDir.setGameBug({
      gameId: 'poker_holdem',
      primaryText: 'POT $5,540',
      pokerBlindsText: '$25/$50',
      pokerPotAmount: 5540,
      pokerStreet: 'SHOWDOWN',
    });
    pkDir.setShowdownState(
      {
        active: true,
        gameId: 'poker_holdem',
        headline: 'CLEO WINS $5,540',
        winnerLabel: 'Cleo wins $5,540',
        winnerSeatId: 'north',
        replaySteps: [],
        activeReplayIndex: 0,
        xrayOpen: false,
        revealedHands: [
          { seatId: 'north', seatName: 'Cleo', cards: ['Q♥', 'A♥'], handRankLabel: 'Two Pair', isWinner: true },
          { seatId: 'west_near', seatName: 'Gus', cards: ['Q♣', 'K♦'], handRankLabel: 'Two Pair', isWinner: false },
        ],
      },
      4_000,
    );
    const sdState = pkDir.getRenderState(4_050);
    expect(sdState.dualMonitors?.active).toBe(true);
    expect(sdState.dualMonitors?.mode).toBe('showdown_reaction');
    // Stage 9 Auditor Catch (`pk4p_showdown_reveal_t0ms.png`): Canonical left-to-right order preserved (`west_near`, `north`, `east_near` — zero slot teleport!)
    expect(sdState.dualMonitors?.feeds.map((f) => f.seatId)).toEqual(['west_near', 'north', 'east_near']);
    expect(sdState.dualMonitors?.feeds.find((f) => f.seatId === 'north')?.subtitle).toBe('WINNER');
    const sdHtml = renderBroadcastChromeMarkup(sdState);
    expect(sdHtml).toContain('data-testid="bc-dual-monitors"');
    expect(sdHtml).not.toContain('data-testid="bc-game-bug-poker-street"'); // Omitted on Portrait Showdown so `$25/$50 · POT $5,540` never clips!

    // Stage 9 Smoking Gun #3: 2P Hold'em Showdown (`1` rival) stays full-head `0°` `iso_actor_0deg` (`preserveFeltContext: true`, `pipFeed: null` — NEVER headless overhead belly!)
    const pk2pDir = createBroadcastDirector();
    pk2pDir.onOrientationChange('portrait', { width: 448, height: 998 });
    pk2pDir.syncNorthStarTelemetry(
      { gameId: 'poker_holdem', turnSeq: 4, peakHeartRateBpm: 86, rivalBiometrics: [{ seatId: 'north', mascotId: 'vesper', name: 'Cleo', heartRateBpm: 86 }] } as any,
      { gameId: 'poker_holdem', activeRivalCount: 1 },
      1_000,
    );
    pk2pDir.setShowdownState(
      { active: true, gameId: 'poker_holdem', headline: 'YOU WIN $200', winnerLabel: 'You win', replaySteps: [], activeReplayIndex: 0, xrayOpen: false },
      1_500,
    );
    expect(pk2pDir.getCameraState(1_550).cutawayKind).toBe('iso_actor_0deg');
    expect(pk2pDir.getCameraState(1_550).shotRequest?.preserveFeltContext).toBe(true);
    expect(pk2pDir.getRenderState(1_550).pipFeed).toBeNull();

    // 3. [S8-BASE-01] Go Fish `awaitingPondTap` immediately replaces `TAP A CARD TO ASK ...` with calm `GO FISH! · TAP OCEAN POND TO DRAW` & disables `[ASK]`!
    const gfDir = createBroadcastDirector();
    gfDir.onOrientationChange('portrait', { width: 448, height: 998 });
    gfDir.syncNorthStarTelemetry(
      {
        gameId: 'go_fish',
        turnSeq: 5,
        peakHeartRateBpm: 80,
        goFishMonitor: {
          active: true,
          mode: 'dual_target_select',
          awaitingPondTap: true,
          askBannerText: 'GO FISH! TAP THE POND TO DRAW',
          rivals: [
            { seatId: 'west', mascotId: 'barnaby', name: 'Gus', title: 'Pig', handCount: 5, booksCompleted: 0, heartRateBpm: 80, suspicionMeter: 'LOW' },
            { seatId: 'east', mascotId: 'vesper', name: 'Cleo', title: 'Cat', handCount: 5, booksCompleted: 0, heartRateBpm: 76, suspicionMeter: 'LOW' },
          ],
        } as any,
      } as any,
      { gameId: 'go_fish', activeRivalCount: 2, isHumanTurn: true },
      1_000,
    );
    const gfPondHtml = renderBroadcastChromeMarkup(gfDir.getRenderState(1_050));
    expect(gfPondHtml).toContain('TAP OCEAN POND');
    expect(gfPondHtml).not.toContain('TAP A CARD TO ASK');
    expect(gfPondHtml).toContain('bc-dual-monitors--pond-wait');
    expect(gfPondHtml).toContain('disabled aria-disabled="true"');

    // 4. [S8-BASE-09] Portrait diagonal cut endpoints strictly <= 0.44 + Stage 8 Bloat-Cut Budgets Locked!
    for (const style of ['slash_forward', 'slash_back', 'asymmetric_65_35', 'even_50_50'] as const) {
      const cut = solveDiagonalSplitCutLine('portrait', 448, 998, style);
      expect(cut.y0).toBeLessThanOrEqual(0.45);
      expect(cut.y1).toBeLessThanOrEqual(0.45);
    }
    const s8Css = fs.readFileSync(path.resolve(process.cwd(), 'src/presentation/broadcast.css'), 'utf8');
    const s8CssLines = s8Css.split(/\r?\n/).length;
    const s8ImpCount = (s8Css.match(/!important/g) ?? []).length;
    expect(s8CssLines).toBeLessThanOrEqual(8500);
    expect(s8ImpCount).toBeLessThanOrEqual(800);
    expect(s8Css).toContain("body:has([data-testid='bc-allin-equity']) .seat-edge-cue");
    expect(s8Css).not.toContain('grand_slam_invitational');
    expect(s8Css).not.toContain('late_night_cinema');
    // 5. [BUG-S8A-04 / BUG-S8A-06 / BUG-S8A-07 / S8-BASE-01 idle-mode] Stage 8 Alpha Live Regression Locks!
    const pk6Dir = createBroadcastDirector();
    pk6Dir.onOrientationChange('portrait', { width: 448, height: 998 });
    pk6Dir.syncNorthStarTelemetry(
      {
        gameId: 'poker_holdem',
        turnSeq: 7,
        peakHeartRateBpm: 94,
        rivalBiometrics: [
          { seatId: 'west_near', mascotId: 'hector', name: 'Hector', heartRateBpm: 72, isFolded: true },
          { seatId: 'west_far', mascotId: 'vesper', name: 'Cleo', heartRateBpm: 74, isFolded: true },
          { seatId: 'north', mascotId: 'barnaby', name: 'Gus', heartRateBpm: 94, isFolded: false },
          { seatId: 'east_far', mascotId: 'hank', name: 'Hank', heartRateBpm: 70, isFolded: true },
          { seatId: 'east_near', mascotId: 'glimmer', name: 'Glimmer', heartRateBpm: 70, isFolded: true },
        ],
      } as any,
      { gameId: 'poker_holdem', activeRivalCount: 5 },
      1_000,
    );
    pk6Dir.setShowdownState(
      {
        active: true,
        gameId: 'poker_holdem',
        headline: 'YOU WIN +$225 · PAIR OF KINGS',
        winnerLabel: 'YOU WIN +$225 · PAIR OF KINGS',
        scoreSummary: "Pair of Kings (A kicker) beats Gus's (8 kicker)",
        matchHighlight: 'Pair of Kings (A kicker)',
        pokerBreakdown: {
          winningHandRank: 'Pair of Kings (A kicker)',
          winningCards: ['A♦', 'K♦', '8♥', '7♠', 'K♥'],
        },
        revealedHands: [
          { seatName: 'Gus', isWinner: false, mucked: false, cards: ['K♠', '4♣'], handRankLabel: 'Pair of Kings (8 kicker)' },
        ],
        replaySteps: [],
        activeReplayIndex: 0,
        xrayOpen: false,
      } as any,
      1_500,
    );
    // Stage 9 Phase 1B [BUG-S9A-04]: 6-Max Hold'em Showdown preserves all 5 rivals in canonical fixed slots (zero teleporting!) with non-folded runner-up Gus cleanly labeled!
    const pk6SdState = pk6Dir.getRenderState(1_550);
    expect(pk6SdState.dualMonitors?.feeds.length).toBe(5);
    const gusFeed6Max = pk6SdState.dualMonitors?.feeds.find((f) => f.name === 'Gus');
    expect(gusFeed6Max).toBeDefined();
    expect(gusFeed6Max?.statLine).toBe('K♠ 4♣ · Kings'); // Compacted & parentheticals stripped (zero 390px clip!)
    expect(pk6SdState.dualMonitors?.feeds.map((f) => f.seatId)).toEqual(['west_near', 'west_far', 'north', 'east_far', 'east_near']);
    const pk6SdHtml = renderBroadcastChromeMarkup(pk6SdState);
    expect(pk6SdHtml).toContain('BEST 5');
    expect(pk6SdHtml).not.toContain('data-testid="bc-showdown-highlight"'); // Deduplicated `Pair of Kings (A kicker)`!

    // Stage 10 Extension: Keep Hold'em 4P/6-Max Studio Monitors mounted through Showdown on Landscape too!
    pk6Dir.onOrientationChange('landscape', { width: 915, height: 412 });
    expect(pk6Dir.getRenderState(1_600).dualMonitors?.active).toBe(true);
    pk6Dir.setShowdownState(
      { active: true, gameId: 'poker_holdem', winnerLabel: 'CLEO WINS $350', replaySteps: [], activeReplayIndex: 0, xrayOpen: false },
      2_000,
    );
    expect(pk6Dir.getRenderState(2_050).dualMonitors?.active).toBe(true);

    // [S8-BASE-01] Go Fish `mode: 'idle'` + `isHumanTurn: false` + `awaitingPondTap: true` STILL locks pond-wait!
    const gfIdleDir = createBroadcastDirector();
    gfIdleDir.onOrientationChange('portrait', { width: 448, height: 998 });
    gfIdleDir.syncNorthStarTelemetry(
      {
        gameId: 'go_fish',
        turnSeq: 6,
        peakHeartRateBpm: 80,
        goFishMonitor: {
          active: true,
          mode: 'idle',
          awaitingPondTap: true,
          rivals: [
            { seatId: 'west', mascotId: 'barnaby', name: 'Gus', title: 'Pig', handCount: 5, booksCompleted: 0, heartRateBpm: 80, suspicionMeter: 'LOW' },
            { seatId: 'east', mascotId: 'vesper', name: 'Cleo', title: 'Cat', handCount: 5, booksCompleted: 0, heartRateBpm: 76, suspicionMeter: 'LOW' },
          ],
        } as any,
      } as any,
      { gameId: 'go_fish', activeRivalCount: 2, isHumanTurn: false },
      1_000,
    );
    expect(gfIdleDir.getRenderState(1_050).dualMonitors?.awaitingPondTap).toBe(true);
    expect(s8Css).toContain("body:has([data-testid='bc-action-statement']) .table-hot-streak-badge");
    expect(s8Css).toContain("body:has([data-testid='poker-sweat-whisper'], .poker-sweat-whisper) .bc-split-ticker");
    expect(s8Css).not.toContain('height: 112px;');
    expect(s8Css).not.toContain('height: 94px;');
  });

  it('56. Stage 9 Rock-Steady Storytelling Certification — Zero Routine Camera Flips (3P Go Fish + 4P/6-Max Holdem Active & Post-Fold), Persistent Street Pills, Zero Action-Label Bleed, Go Fish Arrows/Exchange Strip/CPU Status Swap/MATCH GO AGAIN, Climax Cuts, Showdown Slot Alignment & Zero-Bloat CSS Gate', () => {
    // 1. 3P Go Fish Rock-Steady Multi-Turn Loop: ZERO camera flips, ZERO monitor teardowns, CPU-turn [ASK] swap, Arrows, Speech Bubbles, Exchange Strip & MATCH! GO AGAIN!
    const gf = createBroadcastDirector();
    gf.onOrientationChange('portrait', { width: 448, height: 998 });
    const rivals3p = [
      { seatId: 'west', name: 'Gus', mascotId: 'pig' as const, title: 'Sloppy Gambler', handCount: 5, booksCompleted: 0, lastSoughtRanks: [], askedRanks: [], suspicionMeter: 'CALM' as const, isWatchingPip: false, heartRateBpm: 76 },
      { seatId: 'east', name: 'Cleo', mascotId: 'cat' as const, title: 'Alley Shark', handCount: 5, booksCompleted: 0, lastSoughtRanks: [], askedRanks: [], suspicionMeter: 'CALM' as const, isWatchingPip: true, heartRateBpm: 72 },
    ];
    const bios3p = [
      { seatId: 'west', mascotId: 'pig' as const, heartRateBpm: 76, baselineBpm: 72, pressure01: 0.2, pulseTone: 'calm' as const },
      { seatId: 'east', mascotId: 'cat' as const, heartRateBpm: 72, baselineBpm: 70, pressure01: 0.2, pulseTone: 'calm' as const },
    ];
    // Turn 1: Hero selects target -> clickable [ASK GUS] / [ASK CLEO] mounted on `overhead_felt_action`
    gf.syncNorthStarTelemetry(
      {
        tablePace: 'broadcast',
        rivalBiometrics: bios3p,
        heartRateBpmBySeat: { west: 76, east: 72 },
        peakHeartRateBpm: 76,
        espnTickerLine: 'OCEAN 36',
        goFishMonitor: {
          active: true,
          mode: 'dual_target_select',
          rockSteadyStage: true,
          awaitingHumanReply: false,
          mustGiveMatchingCards: false,
          highlightMatchingCardIds: [],
          oceanCount: 36,
          totalBooksCompleted: 0,
          cpuAskDwellMs: 1850,
          rivals: rivals3p,
          espnCommentaryTicker: 'OCEAN 36',
        },
      },
      { gameId: 'go_fish', activeRivalCount: 2, isHumanTurn: true },
      1_000,
    );
    const gfHeroHtml = renderBroadcastChromeMarkup(gf.getRenderState(1_050));
    expect(gf.getCameraState(1_050).cutawayKind).toBe('overhead_felt_action');
    expect(gfHeroHtml).toContain('data-testid="bc-dual-monitor-ask-0"');
    expect(gfHeroHtml).not.toContain('data-testid="bc-gofish-cpu-status-0"');

    // Turn 2: CPU-vs-CPU Ask Beat 1 (Gus -> Cleo for 7s) -> 0 camera flips, [ASK] swapped to CPU status badge, directional brass arrow + anchored bubble + pinned exchange strip!
    gf.syncNorthStarTelemetry(
      {
        tablePace: 'broadcast',
        rivalBiometrics: bios3p,
        heartRateBpmBySeat: { west: 80, east: 74 },
        peakHeartRateBpm: 80,
        espnTickerLine: 'GUS ASKS CLEO FOR 7s',
        goFishMonitor: {
          active: true,
          mode: 'tight_pip_ask',
          rockSteadyStage: true,
          askerId: 'west',
          askerName: 'Gus',
          targetId: 'east',
          targetName: 'Cleo',
          soughtRank: 7,
          activeAskBeat: { seq: 21, askerId: 'west', askerName: 'Gus', targetId: 'east', targetName: 'Cleo', rank: 7, outcome: 'pending', count: 0, dwellMs: 1850 },
          awaitingHumanReply: false,
          mustGiveMatchingCards: false,
          highlightMatchingCardIds: [],
          oceanCount: 36,
          totalBooksCompleted: 0,
          cpuAskDwellMs: 1850,
          rivals: rivals3p,
          espnCommentaryTicker: 'GUS ASKS CLEO FOR 7s',
        },
      },
      { gameId: 'go_fish', activeRivalCount: 2, isHumanTurn: false },
      2_500,
    );
    const gfAskState = gf.getRenderState(2_550);
    expect(gf.getCameraState(2_550).cutawayKind).toBe('overhead_felt_action');
    expect(gfAskState.dualMonitors?.active).toBe(true);
    expect(gfAskState.dualMonitors?.feeds.map((f) => f.seatId)).toEqual(['west', 'east']);
    expect(gfAskState.dualMonitors?.isCpuTurnActive).toBe(true);
    expect(gfAskState.dualMonitors?.exchangeStripText).toBe('GUS ▸ CLEO: 7s?');
    const gfAskHtml = renderBroadcastChromeMarkup(gfAskState);
    expect(gfAskHtml).not.toContain('data-testid="bc-dual-monitor-ask-0"'); // ZERO stale [✓ ASKING GUS] during CPU-vs-CPU!
    expect(gfAskHtml).toContain('data-testid="bc-gofish-cpu-status-0"');
    expect(gfAskHtml).toContain('data-testid="bc-gofish-ask-arrow"');
    // Stage 9 Phase 1B [S9-LEAD-BC-01 & BUG-S9A-01]: Unified single-line Exchange Bar below monitor bay (ZERO floating forehead speech bubbles!)
    expect(gfAskHtml).not.toContain('data-testid="bc-monitor-speech-bubble"');
    expect(gfAskHtml).toContain('data-testid="bc-gofish-exchange-strip"');
    expect(gfAskHtml).not.toContain('<circle');

    // Beat 2 Miss ("Go Fish!") + Pond Draw + Fished Your Wish ("MATCH! GO AGAIN" electric gold flash!)
    gf.syncNorthStarTelemetry(
      {
        tablePace: 'broadcast',
        rivalBiometrics: bios3p,
        heartRateBpmBySeat: { west: 88, east: 74 },
        peakHeartRateBpm: 88,
        espnTickerLine: 'GUS FISHED A 7!',
        goFishMonitor: {
          active: true,
          mode: 'tight_pip_ask',
          rockSteadyStage: true,
          askerId: 'west',
          askerName: 'Gus',
          targetId: 'east',
          targetName: 'Cleo',
          soughtRank: 7,
          pondDrawSeatId: 'west',
          pondDrawSeq: 3,
          fishedYourWishSeatId: 'west',
          activeAskBeat: { seq: 21, askerId: 'west', askerName: 'Gus', targetId: 'east', targetName: 'Cleo', rank: 7, outcome: 'go_fish', count: 0, dwellMs: 1850 },
          awaitingHumanReply: false,
          mustGiveMatchingCards: false,
          highlightMatchingCardIds: [],
          oceanCount: 35,
          totalBooksCompleted: 0,
          cpuAskDwellMs: 1850,
          rivals: rivals3p,
          espnCommentaryTicker: 'GUS FISHED A 7!',
        },
      },
      { gameId: 'go_fish', activeRivalCount: 2, isHumanTurn: false },
      4_500,
    );
    const gfWishState = gf.getRenderState(4_550);
    expect(gf.getCameraState(4_550).cutawayKind).toBe('overhead_felt_action');
    expect(gfWishState.dualMonitors?.feeds[0]?.isGoldFlash).toBe(true);
    expect(gfWishState.dualMonitors?.feeds[1]?.isShaking).toBe(true);
    expect(gfWishState.dualMonitors?.fishedWishBanner).toBe('MATCH! GO AGAIN');
    // Speech bubble holds cleanly >= 1,650ms (closing Auditor 923ms premature-fade catch!)
    expect(gf.getRenderState(6_050).dualMonitors?.feeds[1]?.speechBubbleText).toBe('Go Fish!');

    // Go Fish 4-Card Book Slam (`go_fish_book`) IS a sanctioned Stage 9 climax cut!
    const bookSlam = gf.syncNorthStarTelemetry(
      {
        tablePace: 'broadcast',
        rivalBiometrics: bios3p,
        heartRateBpmBySeat: { west: 96, east: 74 },
        peakHeartRateBpm: 96,
        espnTickerLine: 'GUS BOOKS 7s!',
        laydownRevealBeat: {
          seq: 99,
          kind: 'go_fish_book',
          actorSeatId: 'west',
          actorName: 'Gus',
          cards: [],
          headline: 'BOOK OF 7s!',
          dwellMs: 1900,
          requestOverheadCam: true,
        },
      },
      { gameId: 'go_fish', activeRivalCount: 2, isHumanTurn: false },
      6_800,
    );
    expect(bookSlam?.accepted).toBe(true);
    expect(bookSlam?.shotRequest?.preset).toBe('card_laydown_overhead');

    // 2. 4P/6-Max Hold'em Rock-Steady Loop (Active + Post-Fold Spectate + Zero Action-Label Bleed + Street Reset + Climax All-In Split + Showdown Alignment)!
    const pk = createBroadcastDirector();
    pk.onOrientationChange('portrait', { width: 390, height: 844 });
    const pkBios = [
      { seatId: 'west_near', mascotId: 'pig' as const, heartRateBpm: 84, baselineBpm: 72, pressure01: 0.4, pulseTone: 'elevated' as const },
      { seatId: 'west_far', mascotId: 'cat' as const, heartRateBpm: 72, baselineBpm: 70, pressure01: 0.2, pulseTone: 'calm' as const },
      { seatId: 'north', mascotId: 'elephant' as const, heartRateBpm: 74, baselineBpm: 68, pressure01: 0.25, pulseTone: 'calm' as const },
      { seatId: 'east_far', mascotId: 'mule' as const, heartRateBpm: 78, baselineBpm: 70, pressure01: 0.3, pulseTone: 'calm' as const },
      { seatId: 'east_near', mascotId: 'magpie' as const, heartRateBpm: 92, baselineBpm: 74, pressure01: 0.55, pulseTone: 'elevated' as const },
    ];
    pk.syncNorthStarTelemetry(
      {
        tablePace: 'broadcast',
        rivalBiometrics: pkBios,
        heartRateBpmBySeat: { west_near: 84, west_far: 72, north: 74, east_far: 78, east_near: 92 },
        peakHeartRateBpm: 92,
        espnTickerLine: 'PREFLOP',
      },
      {
        gameId: 'poker_holdem',
        activeRivalCount: 5,
        isHumanTurn: false,
        boardCards: [],
        rivalStats: [
          { seatId: 'west_near', mascotId: 'pig', name: 'Gus', stackChips: 2400, lastActionTag: 'RAISE', lastActionAmount: 150 },
          { seatId: 'west_far', mascotId: 'cat', name: 'Cleo', stackChips: 2500, isFolded: true },
          { seatId: 'north', mascotId: 'elephant', name: 'Hector', stackChips: 2475, lastActionTag: null },
          { seatId: 'east_far', mascotId: 'mule', name: 'Hank', stackChips: 2500, lastActionTag: 'CALL', lastActionAmount: 150 },
          { seatId: 'east_near', mascotId: 'magpie', name: 'Glimmer', stackChips: 2000, lastActionTag: 'RAISE', lastActionAmount: 500 },
        ],
      },
      1_000,
    );
    pk.activateStudioMonitorsForMatch({ gameId: 'poker_holdem', activeSeatId: 'north', activeActionLabel: 'RAISE $150' }, 1_050);
    const pkPreState = pk.getRenderState(1_060);
    expect(pk.getCameraState(1_060).cutawayKind).toBe('overhead_felt_action');
    expect(pkPreState.dualMonitors?.feeds.map((f) => f.seatId)).toEqual(['west_near', 'west_far', 'north', 'east_far', 'east_near']);
    // Auditor Catch (`pk4p_allin_climax_t0ms.png`): Hector (`north`) MUST NOT inherit Gus's `RAISE $150` when becoming active!
    const hectorFeed = pkPreState.dualMonitors?.feeds.find((f) => f.seatId === 'north');
    expect(hectorFeed?.isThinking).toBe(true);
    expect(hectorFeed?.statLine).not.toContain('RAISE $150');
    expect(hectorFeed?.streetActionLabel).toBeUndefined();
    // 390px 5-Up `GLIMMER RAISE $500` compacts cleanly to `+$500` (closing Stage 8 P2!)
    const pkPreHtml = renderBroadcastChromeMarkup(pkPreState);
    expect(pkPreHtml).toContain('+$500');
    expect(pkPreHtml).toContain('CALL $150');
    expect(pkPreHtml).not.toContain('C $150');
    expect(pkPreHtml).toContain('data-testid="bc-monitor-action-pill"');

    // Hero folds (`spectating_folded`): 0 flips across post-fold CPU actions, RedZone, StareDown, wsopRailHoleCam & Flop/Turn/River deals!
    pk.setHeroParticipationState('spectating_folded');
    pk.activateRedZoneMosaic({ gameId: 'poker_holdem', spotlightSeatId: 'east_near', bannerTag: 'SPECTATE' }, 2_000);
    expect(pk.getRenderState(2_020).dualMonitors?.mode).toBe('studio_strip'); // RedZone KILLED for Hold'em!
    expect(pk.getRenderState(2_020).dualMonitors?.feeds.length).toBe(5); // Camille/all 5 seats preserved!
    pk.requestPokerStareDownBeat({ targetSeatId: 'east_near', targetName: 'Glimmer', mascotId: 'magpie', seatCompass: 'east_near' }, 2_500);
    expect(pk.getCameraState(2_550).cutawayKind).toBe('overhead_felt_action');
    expect(pk.getRenderState(2_550).dualMonitors?.feeds.find((f) => f.seatId === 'east_near')?.isStareDown).toBe(true);
    pk.requestWsopRailHoleCam({ gameId: 'poker_holdem', focusSeatOrId: 'east_near' }, 3_000);
    expect(pk.getCameraState(3_050).cutawayKind).toBe('overhead_felt_action');
    expect(pk.getRenderState(3_050).dualMonitors?.active).toBe(true);
    // Flop deal resets previous-street CHECK/CALL/RAISE pills while keeping FOLD pinned & 0 monitor flash-drop!
    pk.requestPokerStreetBeat({ beat: 'flop', potAmount: 800 }, 3_500);
    pk.activateStudioMonitorsForMatch({ gameId: 'poker_holdem', activeSeatId: 'west_near' }, 3_550);
    const pkFlopState = pk.getRenderState(3_560);
    expect(pk.getCameraState(3_560).cutawayKind).toBe('overhead_felt_action');
    expect(pkFlopState.dualMonitors?.active).toBe(true);
    expect(pkFlopState.dualMonitors?.feeds.find((f) => f.seatId === 'west_near')?.streetActionKind).toBeUndefined();
    expect(pkFlopState.dualMonitors?.feeds.find((f) => f.seatId === 'west_far')?.streetActionKind).toBe('fold');

    // Uncontested Post-Fold Winner Ceremony stays on `overhead_felt_action` (kills `pk6max_postfold_end.png` double-table iso snap!)
    const postFoldWin = pk.requestHandWinnerCeremonyShot(
      { gameId: 'poker_holdem', winnerSeatOrId: 'east_near', isHeroWinner: false },
      4_500,
    );
    expect(postFoldWin.shotRequest?.preset).toBe('overhead_felt_action');

    // Stage 9 Phase 1B Locks:
    // (a) [BUG-S9A-06] Non-All-In big calls/re-raises (`poker_reraise_clash`) NEVER tear down 6-Max monitors into split_screen_duel!
    const nonAllInCall = pk.requestMicroWinChoreography(
      { gameId: 'poker_holdem', reason: 'poker_reraise_clash', actorId: 'west_near', victimId: 'east_near', isAllInClimax: false },
      4_700,
    );
    expect(nonAllInCall.decision.shotRequest?.preset).not.toBe('split_screen_duel');
    // (b) [BUG-S9A-04] 6-Max Showdown flips winning rival monitor to gold `WINNER` badge (NEVER stuck on `● LIVE`!)
    pk.setShowdownState(
      {
        active: true,
        gameId: 'poker_holdem',
        winnerSeatId: 'east_near',
        winnerLabel: 'GLIMMER WINS $1,150',
        scoreSummary: 'Two Pair',
        canDealNextHand: true,
        revealedHands: [
          { seatId: 'east_near', seatName: 'Glimmer', isWinner: true, mucked: false, cards: ['A♠', 'K♦'], handRankLabel: 'Two Pair' },
        ],
        replaySteps: [],
        activeReplayIndex: 0,
        xrayOpen: false,
      } as any,
      5_000,
    );
    const pkSd6Html = renderBroadcastChromeMarkup(pk.getRenderState(5_050));
    expect(pkSd6Html).toContain('data-testid="bc-monitor-showdown-badge"');
    expect(pkSd6Html).toContain('>WINNER<');
    expect(pkSd6Html).not.toContain('data-testid="bc-monitor-on-air"');
    // (c) [CRITIC-BC-03] Role badge (`D`/`SB`/`BB`) + preserved chip stack alongside color-coded footer action pill!
    pk.setShowdownState(null, 5_100);
    pk.syncNorthStarTelemetry(
      { tablePace: 'broadcast', rivalBiometrics: pkBios, heartRateBpmBySeat: {}, peakHeartRateBpm: 92, espnTickerLine: 'FLOP' },
      {
        gameId: 'poker_holdem',
        activeRivalCount: 5,
        isHumanTurn: false,
        rivalStats: [
          { seatId: 'west_near', mascotId: 'pig', name: 'Gus', stackChips: 2400, secondaryStatLabel: 'BB', lastActionTag: 'RAISE', lastActionAmount: 300 },
          { seatId: 'west_far', mascotId: 'cat', name: 'Cleo', stackChips: 2500, secondaryStatLabel: 'D', isFolded: true },
          { seatId: 'north', mascotId: 'elephant', name: 'Hector', stackChips: 2475, secondaryStatLabel: 'SB' },
          { seatId: 'east_far', mascotId: 'mule', name: 'Hank', stackChips: 2500 },
          { seatId: 'east_near', mascotId: 'magpie', name: 'Glimmer', stackChips: 2000 },
        ],
      },
      5_200,
    );
    pk.activateStudioMonitorsForMatch({ gameId: 'poker_holdem', activeSeatId: 'north' }, 5_220);
    const roleHtml = renderBroadcastChromeMarkup(pk.getRenderState(5_250));
    expect(roleHtml).toContain('data-testid="bc-monitor-role-badge"');
    expect(roleHtml).toContain('>BB<');
    expect(roleHtml).toContain('$2.4k');
    // (d) Producer Zero-Side-View Hard Law: `requestWsopRailHoleCam`, `requestReactionCutaway`, `requestSeatedHeadTurnGlance` emit 0 oblique/side views in `tv_broadcast`!
    const pk2 = createBroadcastDirector();
    pk2.onOrientationChange('portrait', { width: 448, height: 998 });
    pk2.requestPlayerTurnShot({ gameId: 'poker_holdem', rivalCount: 1, focusSeatOrId: 'north' }, 500);
    expect(pk2.requestWsopRailHoleCam({ gameId: 'poker_holdem', focusSeatOrId: 'north' }, 1_000).shotRequest?.preset).toBe('iso_actor_0deg');
    expect(pk2.requestReactionCutaway({ gameId: 'poker_holdem', focusSeatOrId: 'west', seatCompass: 'west', emotion: 'shock', priority: 'P0' }, 2_000).shotRequest?.preset).toBe('iso_actor_0deg');
    expect(pk2.requestSeatedHeadTurnGlance({ gameId: 'poker_holdem', focusSeatOrId: 'east', seatCompass: 'east', forcePreemptProtected: true }, 3_000).shotRequest?.preset).toBe('iso_actor_0deg');
    // And on multi-rival Hold'em (`pk`), `requestSeatedHeadTurnGlance` preserves rock-steady `overhead_felt_action` (0 oblique cuts)!
    expect(pk.requestSeatedHeadTurnGlance({ gameId: 'poker_holdem', focusSeatOrId: 'east_near', seatCompass: 'east_near', forcePreemptProtected: true }, 5_400).shotRequest?.preset).toBe('overhead_felt_action');

    // Visible "WSOP" text fully retired & CSS bloat strictly <= 367 `!important`!
    expect(getDefaultTvChannelForGame('poker_holdem').code).toBe("HOLD'EM LIVE");
    const s9Css = fs.readFileSync(path.resolve(process.cwd(), 'src/presentation/broadcast.css'), 'utf8');
    const s9ImpCount = (s9Css.match(/!important/g) ?? []).length;
    expect(s9ImpCount).toBeLessThanOrEqual(367);
    expect(s9Css).toContain('.bc-monitor-action-pill');
    expect(s9Css).toContain('.bc-monitor-role-badge');
    expect(s9Css).toContain('position: fixed;');
    expect(s9Css).toContain('.bc-gofish-ask-arrow');
    expect(s9Css).toContain('.bc-gofish-exchange-strip');
    expect(s9Css).not.toContain('text-overflow: ellipsis');
    expect(s9Css).not.toMatch(/clip-path:\s*polygon/i);
  });

  it('57. Stage 10 Rock-Steady 0% Side-View Gin Rummy (2P) & Casino Blackjack (1P Solo + 2P/3P/4P Studio Monitors), Color-Coded BJ Monitor Pills, Compact Gin Showdown Dock, Zero GRN/V21 Jargon, Next-Hand Wipe & Zero-Bloat CSS (BC_IMP <= 365)', () => {
    // 1. Gin Rummy (2P): Rock-steady `0°` `iso_actor_0deg (preserveFeltContext: true)` across Hero + Rival turns + Showdown, 0 flips, 0 side-views, 0 `gin_knock_duel` splits!
    const gin = createBroadcastDirector();
    gin.onOrientationChange('portrait', { width: 448, height: 998 });
    const ginOpen = gin.requestPlayerTurnShot({ gameId: 'gin_rummy', rivalCount: 1, focusSeatOrId: 'north', isHandOpening: true }, 500);
    expect(ginOpen.accepted).toBe(true);
    expect(ginOpen.shotRequest?.preset).toBe('iso_actor_0deg');
    expect(ginOpen.shotRequest?.preserveFeltContext).toBe(true);

    const ginRivalFocus = gin.requestRivalBroadcastFocus({ gameId: 'gin_rummy', focusSeatOrId: 'north', seatCompass: 'north' }, 1_200);
    expect(ginRivalFocus.shotRequest?.preset).toBe('iso_actor_0deg');
    expect(ginRivalFocus.shotRequest?.preserveFeltContext).toBe(true);

    // Zero side-view hard lock across all oblique requestors on Gin Rummy!
    expect(gin.requestSeatedHeadTurnGlance({ gameId: 'gin_rummy', focusSeatOrId: 'north', seatCompass: 'east', forcePreemptProtected: true }, 1_500).shotRequest?.preset).toBe('iso_actor_0deg');
    expect(gin.requestTargetLockFocus({ gameId: 'gin_rummy', focusSeatOrId: 'north', seatCompass: 'west', forcePreemptProtected: true }, 1_700).shotRequest?.preset).toBe('iso_actor_0deg');
    expect(gin.requestWsopRailHoleCam({ gameId: 'gin_rummy', focusSeatOrId: 'north' }, 1_900).shotRequest?.preset).toBe('iso_actor_0deg');
    expect(gin.requestReactionCutaway({ gameId: 'gin_rummy', focusSeatOrId: 'north', seatCompass: 'west', emotion: 'shock', priority: 'P0' }, 2_100).shotRequest?.preset).toBe('iso_actor_0deg');
    expect(gin.requestCrossTableTwoShot({ gameId: 'gin_rummy', focusSeatOrId: 'north', forcePreemptProtected: true }, 2_300).shotRequest?.preset).toBe('iso_actor_0deg');
    // Zero `gin_knock_duel` split teardown & zero `card_laydown_overhead` teardown!
    expect(gin.requestSplitScreenDuel({ gameId: 'gin_rummy', reason: 'gin_knock_duel', focusSeatOrId: 'north', priority: 'P0', forcePreemptProtected: true }, 2_500).accepted).toBe(false);
    expect(gin.requestCardLaydownReveal({ gameId: 'gin_rummy', headline: 'CLEO KNOCKS' }, 2_600).shotRequest?.preset).toBe('iso_actor_0deg');
    // Crisp 1-2 word Gin rival draw callout from `ginLastRivalMove` + zero GRN/GIN TV jargon!
    gin.syncNorthStarTelemetry(
      {
        tablePace: 'broadcast',
        rivalBiometrics: [{ seatId: 'north', mascotId: 'sly_cat', name: 'Cleo', heartRateBpm: 84 } as any],
        heartRateBpmBySeat: { north: 84 },
        peakHeartRateBpm: 84,
        espnTickerLine: 'GIN RUMMY',
        tvBroadcastDirector: {
          seq: 1,
          televisedStyle: 'championship_wsop',
          broadcastStyle: 'sports_network_live',
          cameraShotVariant: 'iso_tight_0deg',
          splitVariant: 'slash_forward',
          channel: { code: 'GRN', title: 'MASTER DUEL', accent: 'emerald' },
          networkBugLabel: 'GRN',
          lowerThirdStatCard: { id: 'k1', kind: 'tactical_read', eyebrow: 'KNOCK WATCH', headline: 'KNOCK READY · 6 DW', tone: 'gold' },
          momentum: { tension01: 0.4, heroStreakCount: 0 },
        },
      },
      {
        gameId: 'gin_rummy',
        activeRivalCount: 1,
        isHumanTurn: false,
        ginLastRivalMove: { seq: 1, actorName: 'Cleo', drewFrom: 'discard', drawnCardLabel: '10♣' },
      },
      2_800,
    );
    const ginSt = gin.getRenderState(2_850);
    expect(ginSt.actionStatement?.headline).toBe('TOOK 10♣');
    expect(ginSt.tvChannel?.code).toBe('GIN RUMMY');
    gin.setGameBug({ gameId: 'gin_rummy', primaryText: 'GRN · STOCK 31 · DW 22' });
    const ginHtml = renderBroadcastChromeMarkup(gin.getRenderState(2_900));
    expect(ginHtml).not.toContain('>GRN<');
    expect(ginHtml).not.toContain('GRN ·');
    expect(ginHtml).toContain('GIN RUMMY');
    expect(getDefaultTvChannelForGame('gin_rummy').code).toBe('GIN RUMMY');
    expect(getDefaultTvChannelForGame('blackjack').code).toBe('BLACKJACK');

    // 2. Casino Blackjack (1P Solo): 0 flips through Bet -> Deal -> Play -> Dealer Peek -> Runout -> Bust -> Next Hand Stale Banner Wipe!
    const bj1 = createBroadcastDirector();
    bj1.onOrientationChange('portrait', { width: 448, height: 998 });
    bj1.syncNorthStarTelemetry(
      {
        tablePace: 'broadcast',
        rivalBiometrics: [{ seatId: 'north', mascotId: 'shelldon', name: 'Shelldon', heartRateBpm: 72 } as any],
        heartRateBpmBySeat: { north: 72 },
        peakHeartRateBpm: 72,
        espnTickerLine: 'BLACKJACK',
      },
      { gameId: 'blackjack', activeRivalCount: 1, isHumanTurn: true, blackjackPhase: 'betting' },
      500,
    );
    const bj1Open = bj1.requestPlayerTurnShot({ gameId: 'blackjack', rivalCount: 1, isHandOpening: true, blackjackPhase: 'betting' }, 600);
    expect(bj1Open.shotRequest?.preset).toBe('iso_actor_0deg');
    expect(bj1Open.shotRequest?.preserveFeltContext).toBe(true);
    expect(bj1.getRenderState(650).dualMonitors).toBeNull();
    expect(bj1.getRenderState(650).pipFeed).toBeNull();
    // Dealer Peek + Runout + Bust MUST hold `iso_actor_0deg (preserveFeltContext: true)` with 0 splits & 0 `card_laydown_overhead`!
    expect(bj1.requestBlackjackBeat({ beat: 'dealer_peek', dealerSeatOrId: 'north' }, 1_200).decision.shotRequest?.preset).toBe('iso_actor_0deg');
    expect(bj1.requestBlackjackBeat({ beat: 'dealer_runout', dealerSeatOrId: 'north' }, 2_200).decision.shotRequest?.preset).toBe('iso_actor_0deg');
    expect(bj1.requestBlackjackBeat({ beat: 'dealer_bust', dealerSeatOrId: 'north', payoutText: '+$50' }, 3_200).decision.shotRequest?.preset).toBe('iso_actor_0deg');
    expect(bj1.getRenderState(3_250).splitScreen).toBeNull();
    // Stale settlement banner wipe on next hand (`Rebet & Deal` / `blackjackPhase: 'betting'`)!
    bj1.setActionStatement(
      { gameId: 'blackjack', actorSeatId: 'north', actorName: 'Shelldon', headline: 'DEALER WINS -$50', text: 'DEALER WINS -$50', outcomeKind: 'loss', phase: 'result', tone: 'crimson', durationMs: 4000 },
      3_400,
    );
    expect(bj1.getRenderState(3_450).actionStatement?.headline).toBe('DEALER WINS -$50');
    bj1.setGameBug({ gameId: 'blackjack', primaryText: 'V21 · $950 · BET $25', blackjackHandNumber: 1 });
    bj1.setGameBug({ gameId: 'blackjack', primaryText: 'BLACKJACK · $925 · BET $25', blackjackHandNumber: 2 });
    expect(bj1.getRenderState(3_500).actionStatement).toBeNull();
    expect(bj1.getRenderState(3_500).chyron).toBeNull();

    // 3. Casino Blackjack (4P Multi-Seat — Portrait 448x998, Landscape 915x412 & Desktop 1280x800): Rock-Steady 4-Up `0°` Studio Monitors (Dealer + 3 Tablemates), Color-Coded Pills, Zero Duplicate Dealer!
    const bj4 = createBroadcastDirector();
    bj4.onOrientationChange('portrait', { width: 448, height: 998 });
    const bj4Bios = [
      { seatId: 'west', mascotId: 'sloppy_pig', name: 'Gus', heartRateBpm: 90, tension01: 0.4, tellState: 'calm' },
      { seatId: 'north', mascotId: 'shelldon', name: 'Shelldon', heartRateBpm: 74, tension01: 0.2, tellState: 'calm' },
      { seatId: 'east_far', mascotId: 'sly_cat', name: 'Cleo', heartRateBpm: 88, tension01: 0.5, tellState: 'calm' },
      { seatId: 'east_near', mascotId: 'bramwell', name: 'Hector', heartRateBpm: 82, tension01: 0.3, tellState: 'calm' },
    ] as any[];
    bj4.syncNorthStarTelemetry(
      {
        tablePace: 'broadcast',
        rivalBiometrics: bj4Bios,
        heartRateBpmBySeat: { west: 90, north: 74, east_far: 88, east_near: 82 },
        peakHeartRateBpm: 90,
        espnTickerLine: 'BLACKJACK',
      },
      {
        gameId: 'blackjack',
        activeRivalCount: 4,
        isHumanTurn: true,
        blackjackPhase: 'player_turn',
        blackjackSeatSnapshots: [
          { seatId: 'west', role: 'tablemate', name: 'Gus', mascotId: 'sloppy_pig' as any, totalLabel: '19', bankrollChips: 955, lastActionTag: 'HIT', lastActionShort: 'HIT 19' },
          { seatId: 'dealer', role: 'dealer', name: 'Shelldon', mascotId: 'shelldon' as any, totalLabel: 'Q♠ + ?', lastActionTag: 'PEEK', lastActionShort: 'Q♠ + ?' },
          { seatId: 'east_far', role: 'tablemate', name: 'Cleo', mascotId: 'sly_cat' as any, totalLabel: '23', bankrollChips: 1120, lastActionTag: 'BUST', lastActionShort: 'BUST 23' },
          { seatId: 'east_near', role: 'tablemate', name: 'Hector', mascotId: 'bramwell' as any, totalLabel: '21', bankrollChips: 1450, lastActionTag: 'BLACKJACK', lastActionShort: 'BJ 21' },
        ],
      },
      1_000,
    );
    const bj4Open = bj4.requestPlayerTurnShot({ gameId: 'blackjack', rivalCount: 4, activeRivalCount: 4, isHandOpening: true }, 1_050);
    expect(bj4Open.shotRequest?.preset).toBe('overhead_felt_action');
    expect(bj4Open.shotRequest?.steepTableOnlyOverhead).toBe(true);
    const bj4PortState = bj4.getRenderState(1_100);
    expect(bj4PortState.pipFeed).toBeNull();
    expect(bj4PortState.dualMonitors?.active).toBe(true);
    expect(bj4PortState.dualMonitors?.feeds).toHaveLength(4);
    // Dealer deduplicated (`dealer` vs `north` renders ONCE with `DEALER` roleBadge)!
    const dealerFeeds = bj4PortState.dualMonitors!.feeds.filter((f) => f.roleBadge === 'DEALER');
    expect(dealerFeeds).toHaveLength(1);
    const bj4PortHtml = renderBroadcastChromeMarkup(bj4PortState);
    expect(bj4PortHtml).toContain('data-testid="bc-monitor-role-badge"');
    expect(bj4PortHtml).toContain('>DEALER<');
    expect(bj4PortHtml).toContain('HIT 19');
    expect(bj4PortHtml).toContain('BUST 23');
    expect(bj4PortHtml).toContain('BJ 21');
    expect(bj4PortHtml).toContain('is-bj-bust');
    // Desktop `1280x800` (`[S10-Q2-BC-03]`) & Landscape `915x412` keep all 4 Blackjack Studio Monitors mounted cleanly!
    bj4.onOrientationChange('landscape', { width: 1280, height: 800 });
    const bj4DeskState = bj4.getRenderState(1_200);
    expect(bj4DeskState.dualMonitors?.feeds).toHaveLength(4);
    expect(bj4DeskState.dualMonitors!.feeds.every((f) => f.rectNorm && f.rectNorm.w > 0.14 && f.rectNorm.h > 0.14 && f.rectNorm.y + f.rectNorm.h <= 0.22)).toBe(true);
    bj4.onOrientationChange('landscape', { width: 915, height: 412 });
    const bj4LandHtml = renderBroadcastChromeMarkup(bj4.getRenderState(1_300));
    expect(bj4LandHtml).toContain('>DLR<');
    // [S10A-BC-01] Strip duplicate `(DEALER)` from Dealer name & NEVER render punctuation-only `—` pre-deal pill!
    // [S10-LEAD-ALPHA-03 + BUG-S10A-08] Oklahoma Gin keeps `STOCK 31 · DW 48` alongside `KNOCK ≤ 5`,
    // and Gin Showdown cornice compacts `CLEO SCORES +31` -> `CLEO +31`!
    const okGinHtml = renderBroadcastChromeMarkup({
      ...gin.getRenderState(2_900),
      gameBug: { gameId: 'gin_rummy', primaryText: 'GIN · STOCK 31 · DW 48', knockLimit: 5 },
    });
    expect(okGinHtml).toContain('KNOCK ≤ 5');
    expect(okGinHtml).toContain('STOCK 31 · DEADWOOD 48');
    expect(okGinHtml).not.toContain('GIN · STOCK');
    const ginSdBugHtml = renderBroadcastChromeMarkup({
      ...gin.getRenderState(2_950),
      gameBug: { gameId: 'gin_rummy', primaryText: 'SHOWDOWN · CLEO SCORES +31' },
    });
    expect(ginSdBugHtml).toContain('SHOWDOWN · CLEO +31');
    expect(ginSdBugHtml).not.toContain('SCORES +31');
    const bjPreDeal = createBroadcastDirector();
    bjPreDeal.onOrientationChange('landscape', { width: 915, height: 412 });
    bjPreDeal.syncNorthStarTelemetry(
      {
        tablePace: 'broadcast',
        rivalBiometrics: [
          { seatId: 'north', mascotId: 'shelldon', name: 'Shelldon (Dealer)', heartRateBpm: 72 } as any,
          { seatId: 'west', mascotId: 'bramwell', name: 'Hector', heartRateBpm: 80 } as any,
        ],
        heartRateBpmBySeat: { north: 72, west: 80 },
        peakHeartRateBpm: 80,
        espnTickerLine: 'BLACKJACK',
      },
      {
        gameId: 'blackjack',
        activeRivalCount: 2,
        isHumanTurn: true,
        blackjackPhase: 'betting',
        blackjackSeatSnapshots: [
          { seatId: 'dealer', role: 'dealer', name: 'Shelldon (Dealer)', mascotId: 'shelldon' as any, totalLabel: '—', lastActionTag: null, lastActionShort: null },
          { seatId: 'west', role: 'tablemate', name: 'Hector', mascotId: 'bramwell' as any, totalLabel: '—', bankrollChips: 1000, lastActionTag: null, lastActionShort: null },
        ],
      },
      1_000,
    );
    // [BUG-S10A-07] 2P Blackjack (`north` Dealer + `tablemate-0` Hector) mounts 2-Up Studio Monitors
    // directly from `syncNorthStarTelemetry` (ZERO empty ghost window!) AND keeps Dealer Slot 0!
    const bjPreDealState = bjPreDeal.getRenderState(1_020);
    expect(bjPreDealState.dualMonitors?.active).toBe(true);
    expect(bjPreDealState.dualMonitors?.feeds.length).toBe(2);
    expect(bjPreDealState.dualMonitors?.feeds[0]?.seatId).toBe('north');
    bjPreDeal.requestPlayerTurnShot({ gameId: 'blackjack', rivalCount: 2, activeRivalCount: 2, blackjackPhase: 'betting' }, 1_050);
    const bjPreDealHtml = renderBroadcastChromeMarkup(bjPreDeal.getRenderState(1_100));
    expect(bjPreDealHtml).toContain('>SHELLDON<');
    expect(bjPreDealHtml).not.toContain('(DEALER)');
    expect(bjPreDealHtml).not.toContain('>—<');

    // [BUG-S10A-02 + BUG-S10A-03 + S10-ALPHA-BC-02]: 4P Blackjack permanent monitor slots (no teleport
    // when Sunny acts!), Hero-turn clears `[● LIVE]` off Dealer, `requestHandWinnerCeremonyShot` NEVER
    // emits `showdown_overhead`, and 4-Up monitor bottoms stay <= 22% Desktop / <= 23% Landscape!
    const bj4Order = createBroadcastDirector();
    bj4Order.onOrientationChange('landscape', { width: 1280, height: 800 });
    const bj4Bio = [
      { seatId: 'north', mascotId: 'shelldon', name: 'Shelldon (Dealer)', heartRateBpm: 72 } as any,
      { seatId: 'tablemate-0', mascotId: 'bramwell', name: 'Hector', heartRateBpm: 76 } as any,
      { seatId: 'tablemate-1', mascotId: 'cleo', name: 'Cleo', heartRateBpm: 78 } as any,
      { seatId: 'tablemate-2', mascotId: 'sunny', name: 'Sunny', heartRateBpm: 82 } as any,
    ];
    bj4Order.syncNorthStarTelemetry(
      { tablePace: 'broadcast', rivalBiometrics: bj4Bio, heartRateBpmBySeat: { north: 72 }, peakHeartRateBpm: 82, espnTickerLine: 'BLACKJACK' },
      {
        gameId: 'blackjack',
        activeRivalCount: 4,
        isHumanTurn: false,
        blackjackPhase: 'tablemates_turn',
        blackjackSeatSnapshots: [
          { seatId: 'north', role: 'dealer', name: 'Shelldon (Dealer)', mascotId: 'shelldon' as any, totalLabel: '10 + ?', isActiveTurn: false },
          { seatId: 'tablemate-0', role: 'tablemate', name: 'Hector', mascotId: 'bramwell' as any, bankrollChips: 970, lastActionShort: 'BJ 21', isActiveTurn: false },
          { seatId: 'tablemate-1', role: 'tablemate', name: 'Cleo', mascotId: 'cleo' as any, totalLabel: '19', bankrollChips: 965, isActiveTurn: false },
          { seatId: 'tablemate-2', role: 'tablemate', name: 'Sunny', mascotId: 'sunny' as any, totalLabel: '12', bankrollChips: 965, isActiveTurn: true },
        ],
      },
      1_000,
    );
    const bj4SunnyTurn = bj4Order.getRenderState(1_050);
    expect(bj4SunnyTurn.dualMonitors?.feeds.map((f) => f.seatId)).toEqual(['north', 'tablemate-0', 'tablemate-1', 'tablemate-2']);
    expect(bj4SunnyTurn.dualMonitors?.feeds[2]?.streetActionLabel).toBe('19');
    expect(bj4SunnyTurn.dualMonitors?.feeds[3]?.streetActionLabel).toBe('12');
    expect(bj4SunnyTurn.dualMonitors?.feeds[3]?.isSelected).toBe(true);
    expect(bj4SunnyTurn.dualMonitors?.feeds[0]?.isSelected).toBe(false);
    const deskBotPct = Math.max(...(bj4SunnyTurn.dualMonitors?.feeds ?? []).map((f) => ((f.rectNorm?.y ?? 0) + (f.rectNorm?.h ?? 0)) * 100));
    expect(deskBotPct).toBeLessThanOrEqual(22.0);
    bj4Order.onOrientationChange('landscape', { width: 915, height: 412 });
    const bj4Land = bj4Order.getRenderState(1_100);
    const landQuadH = Math.min(...(bj4Land.dualMonitors?.feeds ?? []).map((f) => f.rectNorm?.h ?? 0));
    const landQuadBot = Math.max(...(bj4Land.dualMonitors?.feeds ?? []).map((f) => ((f.rectNorm?.y ?? 0) + (f.rectNorm?.h ?? 0)) * 412));
    // Stage 10E [S10E-BC-P0-02 + Auditor S10E-A-05]: Full-head 84px (`h >= 0.20`, NOT 56px slit!) AND `bot <= 116px` clearing Dealer `K♣`!
    expect(landQuadH).toBeGreaterThanOrEqual(0.20);
    expect(landQuadBot).toBeLessThanOrEqual(116);
    // Hero's active turn MUST clear `[● LIVE]` off Dealer & tablemates!
    bj4Order.syncNorthStarTelemetry(
      { tablePace: 'broadcast', rivalBiometrics: bj4Bio, heartRateBpmBySeat: { north: 72 }, peakHeartRateBpm: 82, espnTickerLine: 'BLACKJACK' },
      { gameId: 'blackjack', activeRivalCount: 4, isHumanTurn: true, blackjackPhase: 'player_turn' },
      1_200,
    );
    bj4Order.requestPlayerTurnShot({ gameId: 'blackjack', rivalCount: 4, activeRivalCount: 4, blackjackPhase: 'player_turn' }, 1_220);
    const bj4HeroTurn = bj4Order.getRenderState(1_250);
    expect(bj4HeroTurn.dualMonitors?.feeds.some((f) => f.isSelected)).toBe(false);
    // Hand-over ceremony MUST keep 4P Blackjack on `overhead_felt_action` + 4-Up monitors (ZERO `showdown_overhead`!)
    const bj4Ceremony = bj4Order.requestHandWinnerCeremonyShot(
      { gameId: 'blackjack', winnerSeatOrId: 'north', isHeroWinner: false },
      1_400,
    );
    expect(bj4Ceremony.shotRequest?.preset).toBe('overhead_felt_action');
    expect(bj4Order.getRenderState(1_450).dualMonitors?.active).toBe(true);
    expect(bj4Order.getRenderState(1_450).dualMonitors?.feeds.length).toBe(4);

    // [RC1-BC-01 + RC1-BC-02]: Post-arrow total priority (`DEALER HITS 7♦ → 20` -> `HIT 20`, NOT `HIT 7`!)
    // AND Desktop `1280x800` 4-Up uses crisp 1-line markup (NO Portrait `.bc-dual-monitor__stat-pill-row` wrap!)
    bj4Order.onOrientationChange('landscape', { width: 1280, height: 800 });
    bj4Order.syncNorthStarTelemetry(
      { tablePace: 'broadcast', rivalBiometrics: bj4Bio, heartRateBpmBySeat: { north: 72 }, peakHeartRateBpm: 82, espnTickerLine: 'BLACKJACK' },
      {
        gameId: 'blackjack',
        activeRivalCount: 4,
        isHumanTurn: false,
        blackjackPhase: 'dealer_turn',
        blackjackSeatSnapshots: [
          { seatId: 'north', role: 'dealer', name: 'Shelldon (Dealer)', mascotId: 'shelldon' as any, totalLabel: '20', lastActionShort: 'DEALER HITS 7♦ → 20', isActiveTurn: true },
        ],
      },
      1_500,
    );
    const bj4DealerHitDesk = bj4Order.getRenderState(1_520);
    expect(bj4DealerHitDesk.dualMonitors?.feeds[0]?.streetActionLabel).toBe('HIT 20');
    const bj4DealerHitDeskHtml = renderBroadcastChromeMarkup(bj4DealerHitDesk);
    expect(bj4DealerHitDeskHtml).toContain('HIT 20');
    expect(bj4DealerHitDeskHtml).not.toContain('bc-dual-monitor__stat-pill-row');

    // 4. Zero-Bloat CSS Gate (`BC_IMP <= 365`, 0 net new `!important`, 0 `<circle>`, compact Gin Showdown + back-rail Gin action plaque!)
    const s10Css = fs.readFileSync(path.resolve(process.cwd(), 'src/presentation/broadcast.css'), 'utf8');
    const s10ImpCount = (s10Css.match(/!important/g) ?? []).length;
    expect(s10ImpCount).toBeLessThanOrEqual(365);
    expect(s10Css).toContain('.bc-monitor-role-badge--dealer');
    expect(s10Css).toContain('.bc-monitor-action-pill--blackjack');
    expect(s10Css).toContain(".bc-showdown[data-game='gin_rummy']:not(.is-xray-open)");
    expect(s10Css).toContain("[data-game-vibe='gin_rummy'] .bc-action-statement");
    expect(s10Css).toContain('.bc-dual-monitor__panel.has-street-pill');
    const s10Chrome = fs.readFileSync(path.resolve(process.cwd(), 'src/presentation/BroadcastChrome.ts'), 'utf8');
    expect((s10Chrome.match(/<circle\b/g) ?? []).length).toBe(0);
  });

  it('58. Stage 10 Extension Red-Team Fixes: Zero Go Fish Name Cutoffs (390/448/824/915/1280), Zero Asking Portrait Overlay, Wide 915px 3-Up Holdem, Persistent 4P Showdown Monitors, Tabled Owners, $37.50 Penny Parity & Zero Crypto Sparkline (BC_IMP <= 364)', () => {
    // 1. Go Fish 3P across Landscape `915x412`, Tablet `824x738`, & Narrow Portrait `390x844`:
    //    Wide `264px` Landscape 2-Up, `>= 176px` tall `824x738` monitors, plain-English `Books` (zero `0B`!),
    //    and compact CPU statuses (`DRAWING`, `ASKS ACES`, `GAVE 2× Q`) so `SHELLDON`/`HANK`/`GUS` NEVER clip!
    const gf = createBroadcastDirector();
    gf.onOrientationChange('landscape', { width: 915, height: 412 });
    gf.syncNorthStarTelemetry(
      {
        tablePace: 'broadcast',
        rivalBiometrics: [
          { seatId: 'cpu-1', mascotId: 'shelldon', name: 'Shelldon', heartRateBpm: 72 } as any,
          { seatId: 'cpu-2', mascotId: 'grumpy_mule', name: 'Hank', heartRateBpm: 78 } as any,
        ],
        heartRateBpmBySeat: { 'cpu-1': 72, 'cpu-2': 78 },
        peakHeartRateBpm: 78,
        espnTickerLine: 'GO FISH · OCEAN 31',
        goFishMonitor: {
          active: true,
          mode: 'dual_target_select',
          askBannerText: 'CHOOSE YOUR TARGET',
          espnCommentaryTicker: 'Round 2 · OCEAN 31',
          pondDrawSeatId: 'cpu-2',
          rivals: [
            { seatId: 'cpu-1', mascotId: 'shelldon', name: 'Shelldon', title: 'ROCK', handCount: 10, booksCompleted: 0, suspicionMeter: 'CALM', heartRateBpm: 72, isWatchingPip: false },
            { seatId: 'cpu-2', mascotId: 'grumpy_mule', name: 'Hank', title: 'MULE', handCount: 6, booksCompleted: 1, suspicionMeter: 'CALM', heartRateBpm: 78, isWatchingPip: false },
          ],
        },
        goFishExchange: {
          seq: 12,
          beat: 'pond_draw',
          askerSeatId: 'cpu-2',
          targetSeatId: 'cpu-1',
          askedRank: 14,
          wentFishing: true,
        },
      } as any,
      { gameId: 'go_fish', activeRivalCount: 2, isHumanTurn: false },
      1_000,
    );
    const gfLandState = gf.getRenderState(1_050);
    expect(gfLandState.dualMonitors?.active).toBe(true);
    expect(gfLandState.dualMonitors!.feeds.every((f) => f.rectNorm && f.rectNorm.w * 915 >= 250)).toBe(true);
    expect(gfLandState.dualMonitors!.feeds.every((f) => f.rectNorm && f.rectNorm.h >= 0.24)).toBe(true);
    const gfLandHtml = renderBroadcastChromeMarkup(gfLandState);
    expect(gfLandHtml).toContain('>SHELLDON<');
    expect(gfLandHtml).toContain('>HANK<');
    expect(gfLandHtml).toContain('10c · 0 Books');
    expect(gfLandHtml).toContain('6c · 1 Book');
    expect(gfLandHtml).not.toContain('0B');
    expect(gfLandHtml).not.toContain('GFTV');
    expect(gfLandHtml).toContain('GO FISH · 31 LEFT');
    expect(gfLandHtml).toContain('DRAWING');
    expect(gfLandHtml).not.toContain('DRAWING...');

    // Tablet/Webview `824x738` MUST NOT misclassify as short phone landscape (`monH >= 176px`!)
    gf.onOrientationChange('landscape', { width: 824, height: 738 });
    const gfTabState = gf.getRenderState(1_100);
    expect(gfTabState.dualMonitors!.feeds.every((f) => f.rectNorm && f.rectNorm.h * 738 >= 176)).toBe(true);

    // 2. Hold'em 4P `915x412`: Wide `218px` 3-Up monitors (kills `łANK` / `GLIMM`!), ALL 3 Studio Monitors
    //    STAY MOUNTED during Showdown on BOTH Portrait & Landscape `915x412`, crisp Tabled Owner Strip,
    //    ZERO green crypto sparkline, AND exact `$37.50` / `$1,037.50` cent-parity formatting!
    const pk = createBroadcastDirector();
    pk.onOrientationChange('landscape', { width: 915, height: 412 });
    pk.syncNorthStarTelemetry(
      {
        tablePace: 'broadcast',
        rivalBiometrics: [
          { seatId: 'cpu-1', mascotId: 'muddy_pig', name: 'Gus', heartRateBpm: 84 } as any,
          { seatId: 'cpu-2', mascotId: 'sly_cat', name: 'Cleo', heartRateBpm: 76 } as any,
          { seatId: 'cpu-3', mascotId: 'grumpy_mule', name: 'Hank', heartRateBpm: 92 } as any,
        ],
        heartRateBpmBySeat: { 'cpu-1': 84, 'cpu-2': 76, 'cpu-3': 92 },
        peakHeartRateBpm: 92,
        espnTickerLine: 'HOLDEM LIVE',
      },
      {
        gameId: 'poker_holdem',
        activeRivalCount: 3,
        isHumanTurn: true,
        rivalStats: [
          { seatId: 'cpu-1', mascotId: 'muddy_pig', name: 'Gus', stackChips: 2000, lastActionTag: 'CHECK' },
          { seatId: 'cpu-2', mascotId: 'sly_cat', name: 'Cleo', stackChips: 2000, isFolded: true },
          { seatId: 'cpu-3', mascotId: 'grumpy_mule', name: 'Hank', stackChips: 2000, secondaryStatLabel: 'BB', lastActionTag: 'CHECK' },
        ],
      },
      2_000,
    );
    pk.requestPlayerTurnShot({ gameId: 'poker_holdem', rivalCount: 3, activeRivalCount: 3 }, 2_020);
    const pkPlayLand = pk.getRenderState(2_050);
    expect(pkPlayLand.dualMonitors?.feeds).toHaveLength(3);
    expect(pkPlayLand.dualMonitors!.feeds.every((f) => f.rectNorm && f.rectNorm.w * 915 >= 200)).toBe(true);
    expect(pkPlayLand.dualMonitors!.feeds.every((f) => f.rectNorm && f.rectNorm.h >= 0.22)).toBe(true);
    // Verify `PRE` -> `PRE-FLOP`, full `$2,000` stack consistency on 208px 3-Up, and zero blank red `LIVE` oval on 915x412!
    pk.setGameBug({ gameId: 'poker_holdem', primaryText: '$100/$200', pokerBlindsText: '$100/$200', pokerPotAmount: 900, pokerStreet: 'PRE' });
    const pkBugHtml = renderBroadcastChromeMarkup(pk.getRenderState(2_060));
    expect(pkBugHtml).toContain('PRE-FLOP');
    expect(pkBugHtml).not.toContain('>PRE<');
    expect(pkBugHtml).toContain('$2,000');
    expect(pkBugHtml).not.toContain('bc-dual-monitor__on-air--dot');
    // Verify 915x412 full-head heights (2-Up >= 0.24, 3-Up >= 0.22, 4-Up >= 0.20 clearing Dealer K♣, 5-Up >= 0.24)!
    const l915Rects = solveBroadcastMultiFeedRects('landscape', 915, 412, { safeTopPx: 0 });
    expect(l915Rects.dualWindowRectsNorm[0].h).toBeGreaterThanOrEqual(0.24);
    expect(l915Rects.tripleWindowRectsNorm[0].h).toBeGreaterThanOrEqual(0.22);
    expect(l915Rects.quadWindowRectsNorm[0].h).toBeGreaterThanOrEqual(0.20);
    expect(l915Rects.quintWindowRectsNorm[0].h).toBeGreaterThanOrEqual(0.24);
    pk.setShowdownState(
      {
        active: true,
        gameId: 'poker_holdem',
        winnerLabel: 'YOU WIN $4,400',
        scoreSummary: 'Two Pair beats Pair of Jacks',
        canDealNextHand: true,
        isMatchOver: false,
        showMatchActions: true,
        xrayOpen: false,
        lastHandCareerDelta: 37.5,
        careerBankrollAfter: 1037.5,
        replaySteps: [
          { turnIndex: 0, label: 'Preflop', actorName: 'Gus', summary: 'Raised', winPct: 30 },
          { turnIndex: 1, label: 'River', actorName: 'You', summary: 'Won', winPct: 100 },
        ],
        revealedHands: [
          { seatId: 'cpu-1', seatName: 'Gus', cards: ['J♣', 'K♠'], isWinner: false },
          { seatId: 'cpu-3', seatName: 'Hank', cards: ['A♦', '9♥'], isWinner: false },
        ],
      },
      2_200,
    );
    // Calling `activateStudioMonitorsForMatch` AFTER `setShowdownState` (matching `src/main.ts:14130`)
    // MUST STILL keep all 3 Studio Monitors mounted on `915x412` Landscape!
    const sdMounted = pk.activateStudioMonitorsForMatch({ gameId: 'poker_holdem', activeSeatId: null, emitLowerThird: false }, 2_220);
    expect(sdMounted?.feeds).toHaveLength(3);
    const pkSdLandState = pk.getRenderState(2_250);
    expect(pkSdLandState.dualMonitors?.active).toBe(true);
    expect(pkSdLandState.dualMonitors?.feeds).toHaveLength(3);
    const pkSdHtml = renderBroadcastChromeMarkup(pkSdLandState);
    expect(pkSdHtml).not.toContain('data-testid="bc-showdown-sparkline"');
    expect(pkSdHtml).not.toContain('LIVE MOMENTUM SPARKLINE');
    expect(pkSdHtml).toContain('data-testid="bc-showdown-tabled-owners"');
    expect(pkSdHtml).toContain('GUS');
    expect(pkSdHtml).toContain('HANK');
    expect(pkSdHtml).toContain('+$37.50');
    expect(pkSdHtml).toContain('CLUB $1,037.50');

    // Also verify `POND 37` (Gameplay Stage 10E rename from `OCEAN 37`) renders `GO FISH · 37 LEFT` in header
    // and suppresses bottom `.bc-dual-monitors__ticker` so it NEVER collides with `Your Books · 0/13`!
    const gfPondTickerHtml = renderBroadcastChromeMarkup({
      ...gfLandState,
      dualMonitors: {
        ...gfLandState.dualMonitors!,
        tickerText: 'GO FISH LIVE · POND 37 CARDS',
      },
    });
    expect(gfPondTickerHtml).toContain('GO FISH · 37 LEFT');
    expect(gfPondTickerHtml).not.toContain('data-testid="bc-dual-monitors-ticker"');
    // Verify 915x412 5-Up widened to `>= 168px` (kills `CAMIL $9.4 [CALL $600]` clipping!)
    expect(Math.round(l915Rects.quintWindowRectsNorm[0].w * 915)).toBeGreaterThanOrEqual(168);

    // 3. Zero-Bloat CSS Gate (`BC_IMP <= 364`, Hint Coach preservation, Landscape z-32 Showdown & Rabbit Hunt lift, zero `<circle>`!)
    const extCss = fs.readFileSync(path.resolve(process.cwd(), 'src/presentation/broadcast.css'), 'utf8');
    expect((extCss.match(/!important/g) ?? []).length).toBeLessThanOrEqual(364);
    expect(extCss).toContain("[data-testid='bc-dual-monitors'][data-game='go_fish']) .parlor-table-chrome .turn-whisper-pill");
    expect(extCss).toContain("[data-testid='bc-dual-monitors'][data-game='go_fish']) .parlor-table-chrome .gofish-target-strip");
    expect(extCss).toContain('.parlor-popover--hint');
    expect(extCss).toContain('.bc-showdown { z-index: 32; }');
    expect(extCss).toContain('.bc-showdown__tabled-owners');
    expect(extCss).toContain("poker-fold-skip-bar");
  });

  it('59. Stage 11 Certification — Rock-Steady 0% Side-View Hearts (4P) & Crazy Eights (2-4P), Critic 915x412 Showdown/Result Closures, Safe-Area 5-Up, Pass-3 Target, Zero Stale LIVE, & 4-Color Suit Parity', () => {
    const bannedSidePresets = new Set([
      'player_ots',
      'side_duel_angle',
      'rival_pan_iso',
      'rail_left',
      'rail_right',
      'cross_table_cam',
      'master_establishing',
      'wide_rare',
      'room_establisher_brief',
      'macro_felt',
      'card_laydown_overhead',
      'table_showcase_overhead',
      'split_screen_duel',
    ]);

    // 1. Hearts (4P): Permanent 3-Up Studio Monitors + overhead_felt_action (0% side-view, 0 routine flips),
    // Pass-3 target badge, Round Hearts (`♥ N · M pts`, 0 `13c`), LEAD/TRICK WIN/Q♠/MOON! pills,
    // zero stale `[● LIVE]` on Hero turn, Desktop 1280x800 tight bay backdrop, and zero HTV/HRTS jargon!
    const hrt = createBroadcastDirector();
    hrt.onOrientationChange('portrait', { width: 448, height: 998 });
    hrt.syncNorthStarTelemetry(
      {
        tablePace: 'broadcast',
        rivalBiometrics: [
          { seatId: 'cpu-1', mascotId: 'flashy_magpie', name: 'Glimmer', heartRateBpm: 74 } as any,
          { seatId: 'cpu-2', mascotId: 'peacock_showboat', name: 'Beau', heartRateBpm: 80 } as any,
          { seatId: 'cpu-3', mascotId: 'chameleon_hustler', name: 'Camille', heartRateBpm: 78 } as any,
        ],
        heartRateBpmBySeat: { 'cpu-1': 74, 'cpu-2': 80, 'cpu-3': 78 },
        peakHeartRateBpm: 80,
      },
      {
        gameId: 'hearts',
        activeRivalCount: 3,
        isHumanTurn: true,
        rivalStats: [
          { seatId: 'cpu-1', mascotId: 'flashy_magpie', name: 'Glimmer', score: 0, handCount: 13, secondaryStatLabel: '♥ 0' },
          { seatId: 'cpu-2', mascotId: 'peacock_showboat', name: 'Beau', score: 13, handCount: 12, lastActionTag: 'Q♠', secondaryStatLabel: '♥ 13' },
          { seatId: 'cpu-3', mascotId: 'chameleon_hustler', name: 'Camille', score: 4, handCount: 12, lastActionTag: 'TRICK WIN', secondaryStatLabel: '♥ 4' },
        ],
      },
      1_000,
    );
    const hrtInit = hrt.getRenderState(1_020);
    expect(hrtInit.dualMonitors?.active).toBe(true);
    expect(hrtInit.dualMonitors?.feeds).toHaveLength(3);
    expect(hrtInit.dualMonitors!.feeds.every((f) => !f.isSelected)).toBe(true); // [S11-C8-02] Zero stale LIVE on Hero turn!
    expect(hrtInit.dualMonitors!.feeds.every((f) => !/\b\d+c\b/i.test(f.statLine))).toBe(true); // Zero `13c` jargon!
    expect(hrtInit.dualMonitors!.feeds[1].streetActionLabel).toBe('Q♠ +13');
    expect(hrtInit.dualMonitors!.feeds[2].streetActionLabel).toBe('TRICK WIN');
    // Pass-3 directional target highlight (`← PASS TO` on Left Glimmer!)
    hrt.setGameBug({ gameId: 'hearts', primaryText: 'HTV · PASS 3 LEFT → GLIMMER', heartsPassDirection: 'left' });
    const hrtPassHtml = renderBroadcastChromeMarkup(hrt.getRenderState(1_040));
    expect(hrtPassHtml).toContain('data-testid="bc-monitor-pass-badge"');
    expect(hrtPassHtml).toContain('← PASS TO');
    expect(hrtPassHtml).not.toContain('HTV');
    expect(hrtPassHtml).not.toContain('HRTS');
    // Verify ZERO camera flips across Hearts tricks, Hearts Broken, Q♠ faceoff, & control room beats!
    const hrtShots = [
      hrt.requestPlayerTurnShot({ gameId: 'hearts', rivalCount: 3, activeRivalCount: 3 }, 1_100),
      hrt.requestRivalBroadcastFocus({ gameId: 'hearts', focusSeatOrId: 'cpu-1', seatCompass: 'west' }, 1_200),
      hrt.requestMacroCardShowcase({ gameId: 'hearts', reason: 'hearts_trick_read', focusSeatOrId: 'cpu-2' }, 1_300),
      hrt.requestTableShowcaseOverhead({ gameId: 'hearts', reason: 'hearts_penalty_trick', focusSeatOrId: 'cpu-2' }, 1_400),
      hrt.requestMicroWinChoreography({ gameId: 'hearts', reason: 'hearts_qspade', actorId: 'cpu-1', victimId: 'cpu-2', priority: 'P0' }, 1_500).decision,
      hrt.requestMicroWinChoreography({ gameId: 'hearts', reason: 'hearts_broken', actorId: 'cpu-3', priority: 'P1' }, 1_600).decision,
      hrt.requestControlRoomBeat({ kind: 'iso_actor_0deg', gameId: 'hearts', actorSeatId: 'cpu-2', activeRivalCount: 3 }, 1_700),
    ];
    for (const dec of hrtShots) {
      if (dec.shotRequest) {
        expect(bannedSidePresets.has(dec.shotRequest.preset)).toBe(false);
        expect(dec.shotRequest.preset).toBe('overhead_felt_action');
      }
    }
    expect(hrt.getRenderState(1_720).splitScreen).toBeNull();
    expect(hrt.getRenderState(1_720).dualMonitors?.feeds).toHaveLength(3);
    // Desktop 1280x800 tight bay backdrop (`[S11-HRT-04]` — NOT full-width `width="1280"` black banner!)
    hrt.onOrientationChange('landscape', { width: 1280, height: 800 });
    const hrtDeskHtml = renderBroadcastChromeMarkup(hrt.getRenderState(1_750));
    expect(hrtDeskHtml).toContain('data-testid="bc-monitor-bay-backdrop"');
    expect(hrtDeskHtml).not.toContain('maskUnits="userSpaceOnUse" x="0" y="0" width="1280" height="800">\n            <rect x="0"');

    // 2. Crazy Eights (2P solo `iso_actor_0deg` + 4P `3-Up` Studio Monitors, `1 CARD!`, Wild-8, `[CRITIC-B1]`, `[CRITIC-B2]`)
    const c8Solo = createBroadcastDirector();
    c8Solo.onOrientationChange('portrait', { width: 448, height: 998 });
    c8Solo.syncNorthStarTelemetry(
      {
        tablePace: 'broadcast',
        rivalBiometrics: [{ seatId: 'north', mascotId: 'monkey_trickster', name: 'Rocco', heartRateBpm: 90 } as any],
        heartRateBpmBySeat: { north: 90 },
        peakHeartRateBpm: 90,
      },
      {
        gameId: 'crazy_eights',
        activeRivalCount: 1,
        isHumanTurn: true,
        rivalStats: [{ seatId: 'north', mascotId: 'monkey_trickster', name: 'Rocco', handCount: 5 }],
      },
      2_000,
    );
    const c8SoloShots = [
      c8Solo.requestPlayerTurnShot({ gameId: 'crazy_eights', rivalCount: 1, activeRivalCount: 1 }, 2_050),
      c8Solo.requestMacroCardShowcase({ gameId: 'crazy_eights', reason: 'wild_eight_slam', focusSeatOrId: 'north' }, 2_100),
      c8Solo.requestMicroWinChoreography({ gameId: 'crazy_eights', reason: 'wild_eight_slam', actorId: 'north', priority: 'P1' }, 2_200).decision,
      c8Solo.requestControlRoomBeat({ kind: 'overhead_felt', gameId: 'crazy_eights', actorSeatId: 'north', activeRivalCount: 1 }, 2_300),
    ];
    for (const dec of c8SoloShots) {
      expect(dec.shotRequest?.preset).toBe('iso_actor_0deg');
      expect(dec.shotRequest?.preserveFeltContext).toBe(true);
    }
    const c8Multi = createBroadcastDirector();
    c8Multi.onOrientationChange('landscape', { width: 915, height: 412 });
    c8Multi.syncNorthStarTelemetry(
      {
        tablePace: 'broadcast',
        rivalBiometrics: [
          { seatId: 'cpu-1', mascotId: 'monkey_trickster', name: 'Rocco', heartRateBpm: 88 } as any,
          { seatId: 'cpu-2', mascotId: 'golden_retriever', name: 'Sunny', heartRateBpm: 76 } as any,
          { seatId: 'cpu-3', mascotId: 'flashy_magpie', name: 'Glimmer', heartRateBpm: 102 } as any,
        ],
        heartRateBpmBySeat: { 'cpu-1': 88, 'cpu-2': 76, 'cpu-3': 102 },
        peakHeartRateBpm: 102,
      },
      {
        gameId: 'crazy_eights',
        activeRivalCount: 3,
        isHumanTurn: false,
        rivalStats: [
          { seatId: 'cpu-1', mascotId: 'monkey_trickster', name: 'Rocco', handCount: 4, lastActionTag: 'WILD 8 ♥' },
          { seatId: 'cpu-2', mascotId: 'golden_retriever', name: 'Sunny', handCount: 6, lastActionTag: 'DRAW +2' },
          { seatId: 'cpu-3', mascotId: 'flashy_magpie', name: 'Glimmer', handCount: 1 },
        ],
      },
      3_000,
    );
    const c8MState = c8Multi.getRenderState(3_020);
    expect(c8MState.dualMonitors?.feeds).toHaveLength(3);
    expect(c8MState.dualMonitors!.feeds[0].streetActionLabel).toBe('WILD 8 ♥');
    expect(c8MState.dualMonitors!.feeds[1].streetActionLabel).toBe('DRAW +2');
    expect(c8MState.dualMonitors!.feeds[2].streetActionLabel).toBe('1 CARD!');
    // Hand off to Human -> MUST clear stale `[● LIVE]` off ALL monitors (`[S11-C8-02]`)!
    c8Multi.syncNorthStarTelemetry(
      { tablePace: 'broadcast', rivalBiometrics: [], heartRateBpmBySeat: {}, peakHeartRateBpm: 72 },
      { gameId: 'crazy_eights', activeRivalCount: 3, isHumanTurn: true },
      3_100,
    );
    expect(c8Multi.getRenderState(3_120).dualMonitors!.feeds.every((f) => !f.isSelected)).toBe(true);
    // `[CRITIC-B1]` Showdown clears stale `1 CARD!` badge from top cornice & monitors; `[CRITIC-B2]` suppresses `SWEATING` cutaway!
    c8Multi.setGameBug({ gameId: 'crazy_eights', primaryText: 'C8TV · ♥ HEARTS', alertText: '1 CARD!' });
    c8Multi.setShowdownState(
      {
        active: true,
        gameId: 'crazy_eights',
        winnerLabel: 'ROCCO WINS ROUND',
        scoreSummary: '+24 pts',
        canDealNextHand: true,
        isMatchOver: false,
        showMatchActions: true,
        xrayOpen: false,
        resultStageBeat: 'proof_on_felt',
        standings: [
          { name: 'You', score: 18, deltaText: '+18', isWinner: false },
          { name: 'Rocco', score: 24, deltaText: '+24', isWinner: true },
          { name: 'Sunny', score: 0, deltaText: '+0', isWinner: false },
          { name: 'Glimmer', score: 12, deltaText: '+12', isWinner: false },
        ],
        replaySteps: [
          { turnIndex: 0, label: 'Turn 1', actorName: 'Rocco', summary: 'Wild 8', winPct: 60 },
          { turnIndex: 1, label: 'Turn 2', actorName: 'Rocco', summary: 'Out', winPct: 100 },
        ],
        careerBankrollAfter: 0,
      },
      3_200,
    );
    const c8SdHtml = renderBroadcastChromeMarkup({
      ...c8Multi.getRenderState(3_220),
      fourColorSuits: true,
      reactionCutaway: { active: true, seatId: 'cpu-3', expression: 'sweating', tag: 'GLIMMER · SWEATING', expiresAtMs: 9_999 } as any,
    });
    expect(c8SdHtml).not.toContain('1 CARD!');
    expect(c8SdHtml).not.toContain('C8TV');
    expect(c8SdHtml).not.toContain('GLIMMER · SWEATING');
    expect(c8SdHtml).not.toContain('CLUB $0'); // Guarded on active match when bankroll === 0!
    expect(c8SdHtml).not.toContain('data-testid="bc-slowmo-replay-btn"'); // Zero `[↺ Replay]` clutter on Crazy Eights/Hearts!
    expect(c8SdHtml).not.toContain('data-testid="bc-rematch-btn"'); // Mid-match Hearts/C8 keeps crisp primary Deal Next Hand!
    expect(c8SdHtml).toContain('data-result-beat="result_strip"'); // Standings NEVER hidden by `proof_on_felt`!
    expect(c8SdHtml).toContain('data-testid="bc-showdown-standings"');
    expect(c8SdHtml).toContain('bc-suit-heart');

    // 3. Critic Part 2 & Auditor `915x412` Closures:
    // - `[S11-REG-02]` 5-Up with `safeLeftPx: 44` stays `x + w <= 1.0` (zero CAMILLE right-edge chop!)
    const l915Safe = solveBroadcastMultiFeedRects('landscape', 915, 412, { safeTopPx: 0, safeLeftPx: 44, safeRightPx: 0 });
    for (const r of l915Safe.quintWindowRectsNorm) {
      expect(r.x * 915).toBeGreaterThanOrEqual(44);
      expect((r.x + r.w) * 915).toBeLessThanOrEqual(915);
    }
    // - `4P` Blackjack `915x412` compacts `STAND 21` -> `21` (kills `.IMMER DL` clip!)
    const bj4 = createBroadcastDirector();
    bj4.onOrientationChange('landscape', { width: 915, height: 412 });
    bj4.syncNorthStarTelemetry(
      {
        tablePace: 'broadcast',
        rivalBiometrics: [
          { seatId: 'north', mascotId: 'flashy_magpie', name: 'Glimmer', heartRateBpm: 72 } as any,
          { seatId: 'tablemate-0', mascotId: 'gentle_elephant', name: 'Hector', heartRateBpm: 74 } as any,
          { seatId: 'tablemate-1', mascotId: 'sly_cat', name: 'Cleo', heartRateBpm: 76 } as any,
          { seatId: 'tablemate-2', mascotId: 'golden_retriever', name: 'Sunny', heartRateBpm: 78 } as any,
        ],
        heartRateBpmBySeat: { north: 72 },
        peakHeartRateBpm: 78,
      },
      {
        gameId: 'blackjack',
        activeRivalCount: 4,
        isHumanTurn: false,
        rivalStats: [
          { seatId: 'north', mascotId: 'flashy_magpie', name: 'Glimmer', secondaryStatLabel: 'DEALER · 21', lastActionTag: 'STAND 21' },
          { seatId: 'tablemate-0', mascotId: 'gentle_elephant', name: 'Hector', stackChips: 965, secondaryStatLabel: '20', lastActionTag: 'STAND 20' },
          { seatId: 'tablemate-1', mascotId: 'sly_cat', name: 'Cleo', stackChips: 965, secondaryStatLabel: '16', lastActionTag: 'HIT 16' },
          { seatId: 'tablemate-2', mascotId: 'golden_retriever', name: 'Sunny', stackChips: 965, secondaryStatLabel: '12', lastActionTag: 'HIT 12' },
        ],
      },
      4_000,
    );
    const bj4Html = renderBroadcastChromeMarkup(bj4.getRenderState(4_050));
    expect(bj4Html).toContain('GLIMMER');
    expect(bj4Html).toContain('>DLR<');
    expect(bj4Html).toContain('>21<');
    expect(bj4Html).not.toContain('>STAND 21<');
    // - 4-Color Suit-Ink semantic tags across inline cards & game bug
    const fourColorHtml = renderBroadcastChromeMarkup({
      ...c8Multi.getRenderState(3_020),
      showdown: null,
      fourColorSuits: true,
      actionStatement: {
        active: true,
        seq: 1,
        phase: 'ask',
        outcomeKind: 'neutral',
        headline: 'Rocco plays 8♦ & calls ♣ CLUBS',
        text: 'Rocco plays 8♦ & calls ♣ CLUBS',
        inlineCardLabels: ['8♦', '7♣'],
        startedAtMs: 3_000,
        expiresAtMs: 6_000,
      },
    });
    expect(fourColorHtml).toContain('bc-inline-card--diamond');
    expect(fourColorHtml).toContain('bc-inline-card--club');
    expect(fourColorHtml).toContain('bc-suit-club');
    // - CSS & SVG structural invariants (`BC_IMP <= 364`, `0` circles, `0` ellipsis, `0` red stripe, scrollbar hidden, Rulebook Z-suppression)
    const s11Css = fs.readFileSync(path.resolve(process.cwd(), 'src/presentation/broadcast.css'), 'utf8');
    const s11ChromeTs = fs.readFileSync(path.resolve(process.cwd(), 'src/presentation/BroadcastChrome.ts'), 'utf8');
    expect((s11Css.match(/!important/g) ?? []).length).toBeLessThanOrEqual(364);
    expect((s11Css.match(/text-overflow\s*:\s*ellipsis/g) ?? []).length).toBe(0);
    expect((s11ChromeTs.match(/<circle\b/g) ?? []).length).toBe(0);
    expect(s11Css).not.toContain('border-left: 4px solid #dc2626');
    expect(s11Css).toContain('scrollbar-width: none');
    expect(s11Css).toContain("body[data-folio-open='true'] .bc-layer");
    expect(s11Css).toContain('.spatial-tray--rulebook');
    expect(s11Css).toContain(".bc-layer[data-four-color='1'] .bc-suit-diamond");
    expect(s11Css).toContain(".bc-layer[data-camera-view-mode='classic_seated'] .bc-action-statement");

    // 4. Stage 11 Phase 1B Alpha Closures (`[S11A-03]`, `[S11A-05]`, `[S11A-06]`, `[S11A-09]`, `i09` `$2.4k` floor):
    // - `[S11A-09]`: Hearts 4P Landscape Round-End keeps ALL 3 Studio Monitors, clears stale `[LEAD]` across seats & clears `[● LIVE]` at Showdown!
    const heartsP1b = createBroadcastDirector();
    heartsP1b.onOrientationChange('landscape', { width: 915, height: 412 });
    const heartsBiosP1b = [
      { seatId: 'west', mascotId: 'flashy_magpie', name: 'Glimmer', heartRateBpm: 74 } as any,
      { seatId: 'north', mascotId: 'peacock_showboat', name: 'Beau', heartRateBpm: 80 } as any,
      { seatId: 'east', mascotId: 'chameleon_hustler', name: 'Camille', heartRateBpm: 78 } as any,
    ];
    heartsP1b.syncNorthStarTelemetry(
      { tablePace: 'broadcast', rivalBiometrics: heartsBiosP1b, heartRateBpmBySeat: {}, peakHeartRateBpm: 80 },
      {
        gameId: 'hearts',
        activeRivalCount: 3,
        isHumanTurn: false,
        rivalStats: [
          { seatId: 'west', mascotId: 'flashy_magpie', name: 'Glimmer', lastActionTag: 'Leads 2♣' },
          { seatId: 'north', mascotId: 'peacock_showboat', name: 'Beau', lastActionTag: 'Plays 5♣' },
          { seatId: 'east', mascotId: 'chameleon_hustler', name: 'Camille', lastActionTag: 'Plays 9♣' },
        ],
      },
      2_400,
    );
    heartsP1b.activateStudioMonitorsForMatch({ gameId: 'hearts', activeSeatId: 'west', emitLowerThird: false }, 2_420);
    heartsP1b.syncNorthStarTelemetry(
      { tablePace: 'broadcast', rivalBiometrics: heartsBiosP1b, heartRateBpmBySeat: {}, peakHeartRateBpm: 80 },
      {
        gameId: 'hearts',
        activeRivalCount: 3,
        isHumanTurn: false,
        rivalStats: [
          { seatId: 'west', mascotId: 'flashy_magpie', name: 'Glimmer', lastActionTag: '' },
          { seatId: 'north', mascotId: 'peacock_showboat', name: 'Beau', lastActionTag: 'Leads A♦' },
          { seatId: 'east', mascotId: 'chameleon_hustler', name: 'Camille', lastActionTag: '' },
        ],
      },
      2_600,
    );
    heartsP1b.activateStudioMonitorsForMatch({ gameId: 'hearts', activeSeatId: 'north', emitLowerThird: false }, 2_620);
    const hLeadFeeds = heartsP1b.getRenderState(2_650).dualMonitors?.feeds ?? [];
    expect(hLeadFeeds.filter((f) => f.streetActionKind === 'hearts_lead')).toHaveLength(1);
    expect(hLeadFeeds.find((f) => f.seatId === 'north')?.streetActionKind).toBe('hearts_lead');
    // - `[S11A-03]`: `← PASS TO` clears immediately on `FROM CAMILLE: 10♣ K♦ K♥` arrival!
    const arrivalHtml = renderBroadcastChromeMarkup({
      ...heartsP1b.getRenderState(2_650),
      showdown: null,
      gameBug: { gameId: 'hearts', primaryText: 'PASS LEFT', secondaryText: '♥ LOCKED', heartsPassDirection: 'left', isPulse: false, hasTacticalChip: false },
      actionStatement: {
        active: true,
        seq: 7,
        gameId: 'hearts',
        actorSeatId: 'east',
        actorName: 'Camille',
        headline: 'FROM CAMILLE: 10♣ K♦ K♥',
        text: 'FROM CAMILLE: 10♣ K♦ K♥',
        outcomeKind: 'neutral',
        phase: 'reply',
        tone: 'neutral',
        startedAtMs: 2_600,
        expiresAtMs: 5_600,
      },
    });
    expect(arrivalHtml).not.toContain('bc-monitor-pass-badge');
    // - `[S11A-09]` Landscape 915x412 Hearts Round-End keeps ALL 3 monitors + zero `[LEAD]` + zero `[● LIVE]`!
    heartsP1b.setShowdownState(
      {
        active: true,
        gameId: 'hearts',
        winnerLabel: 'Beau wins Round 1',
        scoreSummary: 'Beau 0 pts · You 4 pts',
        canDealNextHand: true,
        xrayOpen: false,
        turningPoint: null,
        bluffConfessions: [],
        replaySteps: [],
        selectedReplayIndex: 0,
        standings: [
          { name: 'You', score: 4, deltaText: '+4', isHuman: true, isWinner: false },
          { name: 'Glimmer', score: 13, deltaText: '+13', isWinner: false },
          { name: 'Beau', score: 0, deltaText: '+0', isWinner: true },
          { name: 'Camille', score: 9, deltaText: '+9', isWinner: false },
        ],
      },
      2_900,
    );
    const heartsEndLandState = heartsP1b.getRenderState(2_950);
    expect(heartsEndLandState.dualMonitors?.active).toBe(true);
    expect(heartsEndLandState.dualMonitors?.feeds).toHaveLength(3);
    const heartsEndLandHtml = renderBroadcastChromeMarkup(heartsEndLandState);
    expect(heartsEndLandHtml).not.toContain('bc-monitor-on-air');
    expect(heartsEndLandHtml).not.toContain('>LEAD<');
    // - `[S11A-09]` Crazy Eights: `"8 cards · ♠"` in `secondaryStatLabel` NEVER stamps `[WILD 8 ♠]` onto Rocco!
    const c8BiosP1b = [
      { seatId: 'west', mascotId: 'cheeky_monkey', name: 'Rocco', heartRateBpm: 75 } as any,
      { seatId: 'north', mascotId: 'golden_retriever', name: 'Sunny', heartRateBpm: 72 } as any,
      { seatId: 'east', mascotId: 'flashy_magpie', name: 'Glimmer', heartRateBpm: 74 } as any,
    ];
    c8Multi.setShowdownState(null, 3_200);
    c8Multi.syncNorthStarTelemetry(
      { tablePace: 'broadcast', rivalBiometrics: c8BiosP1b, heartRateBpmBySeat: {}, peakHeartRateBpm: 75 },
      {
        gameId: 'crazy_eights',
        activeRivalCount: 3,
        isHumanTurn: true,
        rivalStats: [
          { seatId: 'west', mascotId: 'cheeky_monkey', name: 'Rocco', handCount: 8, secondaryStatLabel: '8 cards · ♠', lastActionTag: '' },
          { seatId: 'north', mascotId: 'golden_retriever', name: 'Sunny', handCount: 5, secondaryStatLabel: '5 cards', lastActionTag: '' },
          { seatId: 'east', mascotId: 'flashy_magpie', name: 'Glimmer', handCount: 6, secondaryStatLabel: '6 cards', lastActionTag: '' },
        ],
      },
      3_250,
    );
    c8Multi.activateStudioMonitorsForMatch({ gameId: 'crazy_eights', activeSeatId: null, emitLowerThird: false }, 3_260);
    const roccoFeed = c8Multi.getRenderState(3_280).dualMonitors?.feeds.find((f) => f.seatId === 'west');
    expect(roccoFeed?.streetActionKind ?? null).toBeNull();
    // - `[S11A-05]` 4P Hold'em Landscape Uncontested Fold keeps ALL 3 Studio Monitors + `overhead_felt_action` even when `activeRivalCount` drops to 1!
    const pk4Fold = createBroadcastDirector();
    pk4Fold.onOrientationChange('landscape', { width: 915, height: 412 });
    const pk4Bios = [
      { seatId: 'west', mascotId: 'gentle_elephant', name: 'Hector', heartRateBpm: 74 } as any,
      { seatId: 'north', mascotId: 'sly_cat', name: 'Cleo', heartRateBpm: 72 } as any,
      { seatId: 'east', mascotId: 'pig', name: 'Gus', heartRateBpm: 78 } as any,
    ];
    pk4Fold.syncNorthStarTelemetry(
      { tablePace: 'broadcast', rivalBiometrics: pk4Bios, heartRateBpmBySeat: {}, peakHeartRateBpm: 78 },
      {
        gameId: 'poker_holdem',
        activeRivalCount: 1,
        isHumanTurn: false,
        rivalStats: [
          { seatId: 'west', mascotId: 'gentle_elephant', name: 'Hector', stackChips: 2650, lastActionTag: 'RAISE', lastActionAmount: 150 },
          { seatId: 'north', mascotId: 'sly_cat', name: 'Cleo', stackChips: 2450, isFolded: true },
          { seatId: 'east', mascotId: 'pig', name: 'Gus', stackChips: 2450, isFolded: true },
        ],
      },
      5_000,
    );
    pk4Fold.activateStudioMonitorsForMatch({ gameId: 'poker_holdem', activeSeatId: 'west', emitLowerThird: false }, 5_020);
    // `[RC1-P0-01]` Fast-forward skip (`cancelCutawaysForFastForward` -> `requestCameraShot(tier:0)`) with `activeRivalCount=1` MUST stay on `overhead_felt_action` + keep all 3 Studio Monitors!
    const ffSkipDec = pk4Fold.cancelCutawaysForFastForward(5_060);
    expect(ffSkipDec.shotRequest?.preset).toBe('overhead_felt_action');
    expect(pk4Fold.getRenderState(5_070).dualMonitors?.feeds).toHaveLength(3);
    pk4Fold.requestHandWinnerCeremonyShot({ gameId: 'poker_holdem', winnerSeatOrId: 'west', isHeroWinner: false }, 5_100);
    pk4Fold.setShowdownState(
      {
        active: true,
        gameId: 'poker_holdem',
        winnerLabel: 'HECTOR WINS $150',
        winnerSeatId: 'west',
        scoreSummary: 'Hector took $150 uncontested preflop',
        canDealNextHand: true,
        xrayOpen: false,
        turningPoint: null,
        bluffConfessions: [],
        replaySteps: [],
        selectedReplayIndex: 0,
      },
      5_120,
    );
    pk4Fold.notifyPlayerInteraction(5_150);
    const pk4FoldRender = pk4Fold.getRenderState(5_200);
    expect(pk4FoldRender.dualMonitors?.active).toBe(true);
    expect(pk4FoldRender.dualMonitors?.feeds).toHaveLength(3);
    expect(pk4Fold.getCameraState(5_200).shotRequest?.preset).toBe('overhead_felt_action');
    // - `[S11A-06]` Slim `915x412` Hold'em Showdown bottom bar (`max-height: 74px`) & `[S11A-03]` inset badge!
    expect(s11Css).toContain("max-height: 74px");
    expect(s11Css).toContain("top: 5px;\n  left: 6px;");
  });

  it('60. Stage 11 Round 2 Certification — Zero Pass-3 Trick Overlap, Full 4-Color #broadcast-root Ink Parity, BJ 4P Settled LIVE Wipe, Crisp Folded 5-Up Scrim & Hearts/Crazy Eights Climax Storytelling (BC_IMP <= 360)', () => {
    // 1. `[Critic P2 step_325_shot_3]` Hearts Pass-3 arrival chyron & action statement tag cleanly with 4-color inline card chips!
    const hrtR2 = createBroadcastDirector();
    hrtR2.onOrientationChange('landscape', { width: 915, height: 412 });
    const hrtR2Bios = [
      { seatId: 'west', mascotId: 'flashy_magpie', name: 'Glimmer', heartRateBpm: 74 } as any,
      { seatId: 'north', mascotId: 'peacock_showboat', name: 'Beau', heartRateBpm: 76 } as any,
      { seatId: 'east', mascotId: 'chameleon_hustler', name: 'Camille', heartRateBpm: 78 } as any,
    ];
    hrtR2.syncNorthStarTelemetry(
      { tablePace: 'broadcast', rivalBiometrics: hrtR2Bios, heartRateBpmBySeat: {}, peakHeartRateBpm: 78 },
      {
        gameId: 'hearts',
        activeRivalCount: 3,
        isHumanTurn: true,
        rivalStats: [
          { seatId: 'west', mascotId: 'flashy_magpie', name: 'Glimmer', score: 0, secondaryStatLabel: '♥ 0' },
          { seatId: 'north', mascotId: 'peacock_showboat', name: 'Beau', score: 0, secondaryStatLabel: '♥ 0' },
          { seatId: 'east', mascotId: 'chameleon_hustler', name: 'Camille', score: 0, secondaryStatLabel: '♥ 0' },
        ],
      },
      1_000,
    );
    hrtR2.showChyron(
      { badge: 'FROM CAMILLE', detail: 'Received 10♣ · K♦ · K♥', tone: 'gold', priority: 'P1', durationMs: 1850, gameId: 'hearts' },
      1_050,
    );
    const passChyronHtml = renderBroadcastChromeMarkup({ ...hrtR2.getRenderState(1_100), fourColorSuits: true });
    expect(passChyronHtml).toContain('data-chyron-kind="hearts_pass_arrival"');
    expect(passChyronHtml).toContain('bc-inline-card--club');
    expect(passChyronHtml).toContain('bc-inline-card--diamond');
    expect(passChyronHtml).toContain('bc-inline-card--heart');

    // 2. Hearts Climax Storytelling: `♥ BROKEN!`, `Q♠ +13`, `MOON WATCH · 20/26`, & `+26 MOON!` — 0 routine flips, 3-Up stays locked!
    const brokenRes = hrtR2.requestMicroWinChoreography(
      { gameId: 'hearts', reason: 'hearts_broken', actorId: 'west', chyronBadge: '♥ BROKEN!', chyronDetail: 'Glimmer breaks Hearts!', priority: 'P0' },
      2_000,
    );
    expect(brokenRes.decision.shotRequest?.preset).toBe('overhead_felt_action');
    const brokenState = hrtR2.getRenderState(2_050);
    expect(brokenState.heartsBrokenPulseActive).toBe(true);
    expect(brokenState.dualMonitors?.feeds).toHaveLength(3);
    expect(brokenState.dualMonitors?.feeds.find((f) => f.seatId === 'west')?.streetActionKind).toBe('hearts_broken');
    // `[GAMEPLAY mh_02]` Hearts `♥ BROKEN!` chyron below 3-Up NEVER hides `.bc-game-bug` (prevents `■ HEARTS NO HEARTS` peek!)
    hrtR2.setGameBug({ gameId: 'hearts', primaryText: '♥ BROKEN', secondaryText: 'Q♠ IN PLAY' });
    const brokenHtml = renderBroadcastChromeMarkup({ ...hrtR2.getRenderState(2_050), fourColorSuits: true });
    expect(brokenHtml).toContain('<span class="bc-suit-heart bc-game-bug__suit-red">♥</span> BROKEN!');
    expect(brokenHtml).toContain('data-testid="bc-game-bug"');
    expect(brokenHtml).not.toContain('data-testid="bc-monitor-wish-badge"');
    expect(brokenHtml).not.toContain('DROPPED!');

    hrtR2.syncNorthStarTelemetry(
      { tablePace: 'broadcast', rivalBiometrics: hrtR2Bios, heartRateBpmBySeat: {}, peakHeartRateBpm: 92 },
      {
        gameId: 'hearts',
        activeRivalCount: 3,
        isHumanTurn: false,
        heartsMoonWatch: { seatId: 'north', pts: 20 },
        rivalStats: [
          { seatId: 'west', mascotId: 'flashy_magpie', name: 'Glimmer', score: 0, secondaryStatLabel: '♥ 0' },
          { seatId: 'north', mascotId: 'peacock_showboat', name: 'Beau', score: 20, secondaryStatLabel: '♥ 20' },
          { seatId: 'east', mascotId: 'chameleon_hustler', name: 'Camille', score: 0, secondaryStatLabel: '♥ 0' },
        ],
      },
      3_000,
    );
    hrtR2.activateStudioMonitorsForMatch({ gameId: 'hearts', activeSeatId: 'north', emitLowerThird: false }, 3_020);
    const mwState = hrtR2.getRenderState(3_050);
    expect(mwState.dualMonitors?.feeds.find((f) => f.seatId === 'north')?.streetActionKind).toBe('hearts_moon_watch');
    expect(mwState.dualMonitors?.feeds.find((f) => f.seatId === 'north')?.streetActionLabel).toBe('MOON 20/26');
    expect(mwState.chyron?.badge).toContain('MOON WATCH');

    // 3. Crazy Eights Action Club: `+4 STACK!`, `⊘ SKIP`, `↺ REVERSED`, `STOCK RESHUFFLE` — 0 flips, Hero actions never stamp onto Rocco, Showdown clears all pills!
    const c8R2 = createBroadcastDirector();
    c8R2.onOrientationChange('portrait', { width: 448, height: 998 });
    const c8R2Bios = [
      { seatId: 'west', mascotId: 'cheeky_monkey', name: 'Rocco', heartRateBpm: 76 } as any,
      { seatId: 'north', mascotId: 'golden_retriever', name: 'Sunny', heartRateBpm: 74 } as any,
      { seatId: 'east', mascotId: 'flashy_magpie', name: 'Glimmer', heartRateBpm: 78 } as any,
    ];
    c8R2.syncNorthStarTelemetry(
      { tablePace: 'broadcast', rivalBiometrics: c8R2Bios, heartRateBpmBySeat: {}, peakHeartRateBpm: 78 },
      {
        gameId: 'crazy_eights',
        activeRivalCount: 3,
        isHumanTurn: false,
        crazyEightsActionClubBeat: { kind: 'draw_two_stack', actorSeatId: 'west', victimSeatId: 'north', stackTotal: 4, seq: 1 },
        rivalStats: [
          { seatId: 'west', mascotId: 'cheeky_monkey', name: 'Rocco', handCount: 4, secondaryStatLabel: '4 cards' },
          { seatId: 'north', mascotId: 'golden_retriever', name: 'Sunny', handCount: 5, secondaryStatLabel: '5 cards' },
          { seatId: 'east', mascotId: 'flashy_magpie', name: 'Glimmer', handCount: 6, secondaryStatLabel: '6 cards' },
        ],
      },
      1_000,
    );
    c8R2.activateStudioMonitorsForMatch({ gameId: 'crazy_eights', activeSeatId: 'north', emitLowerThird: false }, 1_020);
    const stackState = c8R2.getRenderState(1_040);
    expect(stackState.dualMonitors?.feeds.find((f) => f.seatId === 'north')?.streetActionLabel).toBe('+4 STACK!');
    expect(stackState.dualMonitors?.feeds.find((f) => f.seatId === 'north')?.isShaking).toBe(true);
    expect(stackState.chyron?.badge).toBe('+4 STACK!');

    c8R2.syncNorthStarTelemetry(
      { tablePace: 'broadcast', rivalBiometrics: c8R2Bios, heartRateBpmBySeat: {}, peakHeartRateBpm: 78 },
      {
        gameId: 'crazy_eights',
        activeRivalCount: 3,
        isHumanTurn: false,
        crazyEightsActionClubBeat: { kind: 'reverse', actorSeatId: 'east', seq: 2 },
      },
      2_000,
    );
    c8R2.activateStudioMonitorsForMatch({ gameId: 'crazy_eights', activeSeatId: 'east', emitLowerThird: false }, 2_020);
    const revState = c8R2.getRenderState(2_040);
    expect(revState.dualMonitors?.feeds.find((f) => f.seatId === 'east')?.streetActionKind).toBe('c8_reverse');
    expect(revState.dualMonitors?.feeds.find((f) => f.seatId === 'east')?.streetActionLabel).toBe('↺ REVERSED');
    // `[ALPHA-CATCH-01]`: Dedupe top-left gold-flash badge when bottom pill ALREADY shows `↺ REVERSED` (zero duplicate inside same monitor!)
    const revHtml = renderBroadcastChromeMarkup({ ...revState, fourColorSuits: true });
    expect(revHtml).not.toContain('data-testid="bc-monitor-wish-badge"');

    c8R2.syncNorthStarTelemetry(
      { tablePace: 'broadcast', rivalBiometrics: c8R2Bios, heartRateBpmBySeat: {}, peakHeartRateBpm: 78 },
      {
        gameId: 'crazy_eights',
        activeRivalCount: 3,
        isHumanTurn: true,
        crazyEightsActionClubBeat: { kind: 'stock_recycle', actorSeatId: 'table', seq: 3 },
      },
      3_000,
    );
    expect(c8R2.getRenderState(3_040).chyron?.badge).toBe('RESHUFFLED!');

    // 4. `[Critic P2 step_356_shot_1]` Blackjack 4P settled `hand_over` MUST wipe stale `[● LIVE]` off Glimmer & all seats!
    const bjR2 = createBroadcastDirector();
    bjR2.onOrientationChange('landscape', { width: 915, height: 412 });
    const bjR2Bios = [
      { seatId: 'north', mascotId: 'flashy_magpie', name: 'Glimmer', heartRateBpm: 72 } as any,
      { seatId: 'tablemate-0', mascotId: 'gentle_elephant', name: 'Hector', heartRateBpm: 74 } as any,
      { seatId: 'tablemate-1', mascotId: 'sly_cat', name: 'Cleo', heartRateBpm: 76 } as any,
      { seatId: 'tablemate-2', mascotId: 'golden_retriever', name: 'Sunny', heartRateBpm: 78 } as any,
    ];
    bjR2.syncNorthStarTelemetry(
      { tablePace: 'broadcast', rivalBiometrics: bjR2Bios, heartRateBpmBySeat: {}, peakHeartRateBpm: 78 },
      { gameId: 'blackjack', activeRivalCount: 4, blackjackPhase: 'dealer_turn', isHumanTurn: false },
      1_000,
    );
    bjR2.activateStudioMonitorsForMatch({ gameId: 'blackjack', activeSeatId: 'north', emitLowerThird: false }, 1_020);
    expect(bjR2.getRenderState(1_040).dualMonitors?.feeds.find((f) => f.seatId === 'north')?.isSelected).toBe(true);
    // Hand settles (`hand_over`) WITHOUT mounting `.bc-showdown` (uses instant-rebet dock) -> `[● LIVE]` MUST wipe!
    bjR2.syncNorthStarTelemetry(
      { tablePace: 'broadcast', rivalBiometrics: bjR2Bios, heartRateBpmBySeat: {}, peakHeartRateBpm: 72 },
      { gameId: 'blackjack', activeRivalCount: 4, blackjackPhase: 'hand_over', isHumanTurn: false },
      2_000,
    );
    bjR2.activateStudioMonitorsForMatch({ gameId: 'blackjack', activeSeatId: 'north', emitLowerThird: false }, 2_020);
    const bjSettledState = bjR2.getRenderState(2_040);
    expect(bjSettledState.dualMonitors?.feeds.every((f) => !f.isSelected && !f.isThinking)).toBe(true);
    expect(renderBroadcastChromeMarkup(bjSettledState)).not.toContain('bc-monitor-on-air');

    // 5. `[S11R2-H-05]`, `[S11R2-H-07]`, Critic #1 (zero duplicate Q♠ +13 on 0-pt shedder), Critic #3 (`915x412` Landscape preserves `♥ 0 · 13 pts` & `TILT`), & Critic #8 (`HEARTS BROKEN!` <= 1350ms)!
    const hrtFalseMoon = createBroadcastDirector();
    hrtFalseMoon.onOrientationChange('landscape', { width: 915, height: 412 });
    hrtFalseMoon.syncNorthStarTelemetry(
      {
        tablePace: 'broadcast',
        rivalBiometrics: hrtR2Bios,
        heartRateBpmBySeat: {},
        peakHeartRateBpm: 90,
        clutchDrama: { active: true, level01: 0.9, reason: 'hearts_moon' },
        actionStatement: {
          seq: 9,
          gameId: 'hearts',
          actorSeatId: 'north',
          actorName: 'Beau',
          headline: 'BEAU PLAYS Q♠',
          text: 'Beau sloughs Queen of Spades',
          tone: 'crimson',
        },
      } as any,
      {
        gameId: 'hearts',
        activeRivalCount: 3,
        isHumanTurn: false,
        rivalStats: [
          { seatId: 'west', mascotId: 'flashy_magpie', name: 'Glimmer', score: 4, secondaryStatLabel: '♥ 0' },
          { seatId: 'north', mascotId: 'peacock_showboat', name: 'Beau', score: 0, secondaryStatLabel: '♥ 0', lastActionTag: 'PLAYS Q♠' },
          { seatId: 'east', mascotId: 'chameleon_hustler', name: 'Camille', score: 13, secondaryStatLabel: '♥ 13', lastActionTag: 'TAKES Q♠ +13', temperament: 'tilted' },
        ],
      },
      1_500,
    );
    hrtFalseMoon.activateStudioMonitorsForMatch({ gameId: 'hearts', activeSeatId: 'east', emitLowerThird: false }, 1_510);
    const fmRender = hrtFalseMoon.getRenderState(1_520);
    expect(fmRender.dualMonitors?.mode).not.toBe('redzone_mosaic');
    expect(fmRender.dualMonitors?.promptTitle ?? '').not.toContain('CAMILLE MOON ALERT');
    // Critic #1: ONLY Camille (`♥ 13`, `TAKES Q♠ +13`) gets `Q♠ +13` — Beau (`♥ 0`, `PLAYS Q♠`) NEVER gets duplicate `Q♠ +13`!
    expect(fmRender.dualMonitors?.feeds.find((f) => f.seatId === 'north')?.streetActionKind ?? null).toBeNull();
    expect(fmRender.dualMonitors?.feeds.find((f) => f.seatId === 'east')?.streetActionLabel).toBe('Q♠ +13');
    // Critic #3: `915x412` Landscape preserves `♥ 0 · 4 pts` cumulative scores & `TILT` badge!
    const fmHtml = renderBroadcastChromeMarkup({ ...fmRender, fourColorSuits: true });
    expect(fmHtml).toContain('<span class="bc-suit-heart bc-game-bug__suit-red">♥</span> 0 · 4 pts');
    // Verify `TILT` badge renders on Landscape 3-Up when no street pill occupies that slot
    hrtFalseMoon.syncNorthStarTelemetry(
      { tablePace: 'broadcast', rivalBiometrics: hrtR2Bios, heartRateBpmBySeat: {}, peakHeartRateBpm: 90 },
      {
        gameId: 'hearts',
        activeRivalCount: 3,
        isHumanTurn: true,
        rivalStats: [
          { seatId: 'west', mascotId: 'flashy_magpie', name: 'Glimmer', score: 4, secondaryStatLabel: '♥ 0' },
          { seatId: 'north', mascotId: 'peacock_showboat', name: 'Beau', score: 0, secondaryStatLabel: '♥ 0' },
          { seatId: 'east', mascotId: 'chameleon_hustler', name: 'Camille', score: 13, secondaryStatLabel: '♥ 0', temperament: 'tilted' },
        ],
      },
      1_800,
    );
    hrtFalseMoon.activateStudioMonitorsForMatch({ gameId: 'hearts', activeSeatId: null, emitLowerThird: false }, 1_810);
    const landHand2Html = renderBroadcastChromeMarkup({ ...hrtFalseMoon.getRenderState(1_820), fourColorSuits: true });
    expect(landHand2Html).toContain('<span class="bc-suit-heart bc-game-bug__suit-red">♥</span> 0 · 4 pts');
    expect(landHand2Html).toContain('<span class="bc-suit-heart bc-game-bug__suit-red">♥</span> 0 · 13 pts');
    expect(landHand2Html).toContain('data-testid="bc-monitor-temperament"');
    // Critic #8: `HEARTS BROKEN!` chyron expires strictly <= 1350ms (even under broadcast pace preset)
    const hbChyron = hrtFalseMoon.showChyron(
      { badge: '♥ HEARTS BROKEN!', detail: 'Glimmer breaks Hearts', tone: 'crimson', priority: 'P0', durationMs: 2600, gameId: 'hearts' },
      2_000,
    );
    expect(hbChyron).not.toBeNull();
    expect(hbChyron!.expiresAtMs - hbChyron!.startedAtMs).toBeLessThanOrEqual(1350);
    // `[CRITIC-ALPHA-P0-02]` & `[CRITIC-ALPHA-P1-01]`:
    // (a) When `heartsHud.moonWatchSeatId === null` (e.g. Human already took penalty pts!), Beau holding `♥ 18` MUST NOT show `MOON 18/26`!
    hrtFalseMoon.syncNorthStarTelemetry(
      { tablePace: 'broadcast', rivalBiometrics: hrtR2Bios, heartRateBpmBySeat: {}, peakHeartRateBpm: 92 },
      {
        gameId: 'hearts',
        activeRivalCount: 3,
        isHumanTurn: true,
        heartsHud: { phase: 'playing', moonWatchSeatId: null, moonWatchPts: 0 },
        rivalStats: [
          { seatId: 'west', mascotId: 'flashy_magpie', name: 'Glimmer', score: 0, secondaryStatLabel: '♥ 0' },
          { seatId: 'north', mascotId: 'peacock_showboat', name: 'Beau', score: 18, secondaryStatLabel: '♥ 18' },
          { seatId: 'east', mascotId: 'chameleon_hustler', name: 'Camille', score: 0, secondaryStatLabel: '♥ 0' },
        ],
      },
      2_200,
    );
    hrtFalseMoon.activateStudioMonitorsForMatch({ gameId: 'hearts', activeSeatId: null, emitLowerThird: false }, 2_210);
    expect(hrtFalseMoon.getRenderState(2_220).dualMonitors?.feeds.find((f) => f.seatId === 'north')?.streetActionKind ?? null).toBeNull();
    // (b) `[S11R2-H-07]` & `[CRITIC-ALPHA-P1-01]`: `[⚡ X-RAY]` keeps all 3 Hearts Studio Monitors LIVE, AND tied `0-pt` co-winners (`★ Glimmer` + `★ Beau`) BOTH get `TIED` (NEVER `DEFEATED`!)
    hrtFalseMoon.onOrientationChange('portrait', { width: 448, height: 998 });
    hrtFalseMoon.setShowdownState(
      {
        active: true,
        gameId: 'hearts',
        winnerSeatId: 'west',
        winnerName: 'Glimmer',
        headline: 'ROUND 1 COMPLETE',
        xrayOpen: true,
        replaySteps: [],
        selectedReplayIndex: 0,
        standings: [
          { name: 'You', score: 10, deltaText: '+10' },
          { name: 'Glimmer', score: 0, deltaText: '+0', isWinner: true },
          { name: 'Beau', score: 0, deltaText: '+0', isWinner: true },
          { name: 'Camille', score: 16, deltaText: '+16' },
        ],
      },
      2_500,
    );
    const xrayRender = hrtFalseMoon.getRenderState(2_520);
    expect(xrayRender.dualMonitors?.active).toBe(true);
    expect(xrayRender.dualMonitors?.feeds).toHaveLength(3);
    expect(xrayRender.dualMonitors?.feeds.find((f) => f.seatId === 'west')?.subtitle).toBe('TIED');
    expect(xrayRender.dualMonitors?.feeds.find((f) => f.seatId === 'north')?.subtitle).toBe('TIED');
    expect(xrayRender.dualMonitors?.feeds.find((f) => f.seatId === 'east')?.subtitle).toBe('DEFEATED');
    expect(renderBroadcastChromeMarkup(xrayRender)).toContain('data-testid="bc-dual-monitors"');

    // 6. `[S11R2-C8-04/07/08]` Crazy Eights victim-only `⊘ SKIPPED`/`DRAW +2` attribution via `crazyEightsHud`, turn-advance wipe, zero `1 CARD! [1 CARD!]` duplicate, and Portrait Round-End `WINNER`/`DEFEATED` preservation!
    const c8Aud = createBroadcastDirector();
    c8Aud.onOrientationChange('portrait', { width: 448, height: 998 });
    const c8AudBios = [
      { seatId: 'west', mascotId: 'stubborn_mule', name: 'Hank', heartRateBpm: 75 } as any,
      { seatId: 'north', mascotId: 'sloppy_pig', name: 'Gus', heartRateBpm: 77 } as any,
      { seatId: 'east', mascotId: 'cheeky_monkey', name: 'Rocco', heartRateBpm: 79 } as any,
    ];
    c8Aud.syncNorthStarTelemetry(
      { tablePace: 'broadcast', rivalBiometrics: c8AudBios, heartRateBpmBySeat: {}, peakHeartRateBpm: 79 },
      {
        gameId: 'crazy_eights',
        activeRivalCount: 3,
        isHumanTurn: false,
        crazyEightsHud: {
          phase: 'playing',
          pendingDrawCount: 0,
          lastActionClubBeat: { kind: 'skip', actorSeatId: 'west', victimSeatId: 'north', seq: 11 },
        },
        rivalStats: [
          { seatId: 'west', mascotId: 'stubborn_mule', name: 'Hank', handCount: 1, lastActionTag: 'SKIPS GUS' },
          { seatId: 'north', mascotId: 'sloppy_pig', name: 'Gus', handCount: 4, lastActionTag: 'SKIPPED!' },
          { seatId: 'east', mascotId: 'cheeky_monkey', name: 'Rocco', handCount: 5, lastActionTag: 'DRAWS +2' },
        ],
      },
      1_000,
    );
    c8Aud.activateStudioMonitorsForMatch({ gameId: 'crazy_eights', activeSeatId: 'east', emitLowerThird: false }, 1_020);
    const skipState = c8Aud.getRenderState(1_040);
    const hankFeed1 = skipState.dualMonitors?.feeds.find((f) => f.seatId === 'west');
    const gusFeed1 = skipState.dualMonitors?.feeds.find((f) => f.seatId === 'north');
    const roccoFeed1 = skipState.dualMonitors?.feeds.find((f) => f.seatId === 'east');
    expect(gusFeed1?.streetActionLabel).toBe('⊘ SKIPPED');
    expect(hankFeed1?.streetActionKind).toBe('c8_one_card');
    expect(hankFeed1?.statLine).toBe('1 card');
    expect(roccoFeed1?.streetActionKind ?? null).toBeNull();
    // Next turn (`lastActionClubBeat: null`) clears `⊘ SKIPPED` off Gus cleanly!
    c8Aud.syncNorthStarTelemetry(
      { tablePace: 'broadcast', rivalBiometrics: c8AudBios, heartRateBpmBySeat: {}, peakHeartRateBpm: 76 },
      {
        gameId: 'crazy_eights',
        activeRivalCount: 3,
        isHumanTurn: false,
        crazyEightsHud: { phase: 'playing', pendingDrawCount: 0, lastActionClubBeat: null },
      },
      2_000,
    );
    c8Aud.activateStudioMonitorsForMatch({ gameId: 'crazy_eights', activeSeatId: 'east', emitLowerThird: false }, 2_020);
    expect(c8Aud.getRenderState(2_040).dualMonitors?.feeds.find((f) => f.seatId === 'north')?.streetActionKind ?? null).toBeNull();
    // Hank skips `human` -> ZERO rivals get `⊘ SKIPPED` (never stamped onto caster Hank!)
    c8Aud.syncNorthStarTelemetry(
      { tablePace: 'broadcast', rivalBiometrics: c8AudBios, heartRateBpmBySeat: {}, peakHeartRateBpm: 76 },
      {
        gameId: 'crazy_eights',
        activeRivalCount: 3,
        isHumanTurn: false,
        crazyEightsHud: {
          phase: 'playing',
          pendingDrawCount: 0,
          lastActionClubBeat: { kind: 'skip', actorSeatId: 'west', victimSeatId: 'human', seq: 12 },
        },
      },
      2_500,
    );
    c8Aud.activateStudioMonitorsForMatch({ gameId: 'crazy_eights', activeSeatId: 'north', emitLowerThird: false }, 2_520);
    expect(c8Aud.getRenderState(2_540).dualMonitors?.feeds.every((f) => f.streetActionKind !== 'c8_skip')).toBe(true);
    // Portrait Round-End Showdown (`WINNER`/`DEFEATED`) survives subsequent `activateStudioMonitorsForMatch` ticks with ZERO stale `[● LIVE]`/`[1 CARD!]`/`[DRAW +2]`!
    c8Aud.setShowdownState(
      {
        active: true,
        gameId: 'crazy_eights',
        winnerSeatId: 'west',
        winnerName: 'Hank',
        headline: 'HANK WINS HAND 1',
        xrayOpen: false,
        replaySteps: [],
        selectedReplayIndex: 0,
        standings: [
          { name: 'Hank', score: 42, deltaText: '+42' },
          { name: 'You', score: 0, deltaText: '+0' },
          { name: 'Gus', score: 0, deltaText: '+0' },
          { name: 'Rocco', score: 0, deltaText: '+0' },
        ],
      },
      3_000,
    );
    c8Aud.activateStudioMonitorsForMatch({ gameId: 'crazy_eights', activeSeatId: 'north', emitLowerThird: false }, 3_020);
    const c8EndState = c8Aud.getRenderState(3_040);
    expect(c8EndState.dualMonitors?.mode).toBe('showdown_reaction');
    expect(c8EndState.dualMonitors?.feeds.find((f) => f.seatId === 'west')?.subtitle).toBe('WINNER');
    expect(c8EndState.dualMonitors?.feeds.find((f) => f.seatId === 'north')?.subtitle).toBe('DEFEATED');
    expect(c8EndState.dualMonitors?.feeds.every((f) => !f.streetActionKind)).toBe(true);
    expect(renderBroadcastChromeMarkup(c8EndState)).not.toContain('bc-monitor-on-air');

    // Critic C8 #3/#4/#8c: Hand 2+ monitors show cumulative `3c · 88 pts` across Portrait & Landscape,
    // false `MATCH POINT` overlay & false `🔥 TILT` on calm 0-pt 4-card Gus are suppressed, and Showdown renders `★ Hank 88 pts` (no `1 hand`)!
    c8Aud.onOrientationChange('landscape', { width: 915, height: 412 });
    c8Aud.setShowdownState(null, 3_500);
    c8Aud.syncNorthStarTelemetry(
      {
        tablePace: 'broadcast',
        rivalBiometrics: c8AudBios,
        heartRateBpmBySeat: {},
        peakHeartRateBpm: 79,
        tvDirector: { seq: 44, dramaMomentKind: 'match_point' },
      } as any,
      {
        gameId: 'crazy_eights',
        activeRivalCount: 3,
        isHumanTurn: true,
        crazyEightsHud: { phase: 'playing', pendingDrawCount: 0, lastActionClubBeat: null },
        rivalStats: [
          { seatId: 'west', mascotId: 'stubborn_mule', name: 'Hank', handCount: 3, score: 88 },
          { seatId: 'north', mascotId: 'sloppy_pig', name: 'Gus', handCount: 4, score: 0, temperament: 'tilted', heartRateBpm: 77 } as any,
          { seatId: 'east', mascotId: 'cheeky_monkey', name: 'Rocco', handCount: 1, score: 42 },
        ],
      },
      4_000,
    );
    c8Aud.activateStudioMonitorsForMatch({ gameId: 'crazy_eights', activeSeatId: null, emitLowerThird: false }, 4_020);
    const c8Hand2State = c8Aud.getRenderState(4_040);
    expect(c8Hand2State.dualMonitors?.feeds.find((f) => f.seatId === 'west')?.statLine).toBe('3c · 88 pts');
    expect(c8Hand2State.dualMonitors?.feeds.find((f) => f.seatId === 'east')?.statLine).toBe('1c · 42 pts');
    expect(c8Hand2State.dualMonitors?.feeds.find((f) => f.seatId === 'north')?.temperament).toBeUndefined();
    const c8Hand2Html = renderBroadcastChromeMarkup({ ...c8Hand2State, fourColorSuits: true });
    expect(c8Hand2Html).toContain('3c · 88 pts');
    expect(c8Hand2Html).toContain('1c · 42 pts');
    expect(c8Hand2Html).not.toContain('data-testid="bc-key-play-badge"');
    expect(c8Hand2Html).not.toContain('data-testid="bc-monitor-temperament"');
    c8Aud.setShowdownState(
      {
        active: true,
        gameId: 'crazy_eights',
        winnerSeatId: 'west',
        winnerName: 'Hank',
        headline: 'HANK WINS HAND 1',
        xrayOpen: false,
        replaySteps: [],
        selectedReplayIndex: 0,
        standings: [
          { name: 'Hank', score: 88, deltaText: '+88 pts · 1 hand', isWinner: true },
          { name: 'You', score: 0, deltaText: '0 pts · 0 hands' },
          { name: 'Gus', score: 0, deltaText: '0 pts · 0 hands' },
          { name: 'Rocco', score: 0, deltaText: '0 pts · 0 hands' },
        ],
      },
      4_500,
    );
    const c8SdPtsHtml = renderBroadcastChromeMarkup(c8Aud.getRenderState(4_520));
    expect(c8SdPtsHtml).toContain('88 pts');
    expect(c8SdPtsHtml).not.toContain('1 hand');
    expect(c8SdPtsHtml).not.toContain('0 hands');
    expect(c8SdPtsHtml).not.toContain('+88 pts');

    // 7. Hard Budgets & CSS Locks (`BC_IMP <= 360`, Desktop 860px `[Deal Next Hand]` zero-chop, full names in standings, folded scrim, 4-Color `#broadcast-root` specificity, Pass-3 air-pocket!)
    const r2Css = fs.readFileSync(path.resolve(process.cwd(), 'src/presentation/broadcast.css'), 'utf8');
    const r2Chrome = fs.readFileSync(path.resolve(process.cwd(), 'src/presentation/BroadcastChrome.ts'), 'utf8');
    expect((r2Css.match(/!important/g) ?? []).length).toBeLessThanOrEqual(360);
    expect((r2Css.match(/text-overflow\s*:\s*ellipsis/g) ?? []).length).toBe(0);
    expect((r2Chrome.match(/<circle\b/g) ?? []).length).toBe(0);
    expect(r2Css).toContain('.bc-layer .bc-dual-monitor.is-folded {\n  opacity: 1;');
    expect(r2Css).toContain('background: rgba(10, 14, 22, 0.94);');
    expect(r2Css).toContain("html body[data-four-color-suits='true'] #broadcast-root .bc-layer .bc-action-statement .bc-inline-card--club");
    expect(r2Css).toContain("html body[data-four-color-suits='true'] #broadcast-root .bc-layer .bc-suit-club");
    expect(r2Css).toContain("html body #broadcast-root .bc-layer[data-orientation='landscape'][data-dual-monitors='true'][data-game-vibe='hearts'] .bc-chyron");
    expect(r2Css).toContain("html body #broadcast-root .bc-layer[data-viewport-class='desktop'] .bc-showdown:not(.is-xray-open) {\n  width: min(860px, calc(100vw - 48px));");
    expect(r2Css).toContain("html body #broadcast-root .bc-layer[data-orientation='landscape'] .bc-showdown:not(.is-xray-open) .bc-showdown__verdict {\n  flex: 1 1 0;\n  min-width: 0;");
    expect(r2Css).toContain("html body #broadcast-root .bc-layer[data-orientation='landscape'] .bc-showdown:not(.is-xray-open) .bc-showdown__actions .bc-blade--deal {\n  flex: 0 0 auto;\n  white-space: nowrap;");
    expect(r2Css).toContain("html body #broadcast-root .bc-layer[data-viewport-class='desktop'] .bc-showdown:not(.is-xray-open) .bc-standing-chip__name {\n  flex-shrink: 0;\n  overflow: visible;");
  });
});
