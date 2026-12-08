// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MUSIC_TRACKS } from '../../src/audio/manifest';
import {
  getCrestFallbackDataUri,
  lookupCachedAssetUrl,
  resolveOfflineSafeImgSrc,
} from '../../src/pwa/offlineImages';
import { getCurrentBuildId } from '../../src/pwa/updater';
import {
  START_SCREEN_BLADES,
  renderStartBladeEmblemSvg,
  renderStartScreenHub,
} from '../../src/ui/StartScreenHub';
import {
  buildStreakCalendar,
  computeDailyStreak,
  getDailyChallengeForDate,
  getLocalDateKey,
  shiftDateKey,
} from '../../src/core/daily';
import type { GameState, PostHandAnalysis } from '../../src/core/types';
import { createInitialGameState } from '../../src/games/go-fish';
import {
  deleteCustomPhoto,
  loadCustomPhoto,
  saveCustomPhotoDataUrl,
  uploadAndStoreCustomPhoto,
} from '../../src/storage/photoStore';
import {
  SAVE_STORAGE_KEY,
  createDefaultSaveState,
  evaluateSaveUnlocks,
  loadSaveState,
  migrateSaveState,
  recordDailyChallengeCompletion,
  recordHandCompletion,
  writeSaveState,
} from '../../src/storage/saveStore';

function installLocalStorageMock(): Storage {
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
      backing.set(key, String(value));
    },
  };
  vi.stubGlobal('localStorage', storage);
  return storage;
}

describe('Daily Club Challenge, SaveStore & PhotoStore', () => {
  beforeEach(() => {
    installLocalStorageMock();
    localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('derives deterministic Daily Challenge seed and config from local YYYY-MM-DD', () => {
    const a1 = getDailyChallengeForDate('2026-12-06');
    const a2 = getDailyChallengeForDate('2026-12-06');
    const b = getDailyChallengeForDate('2026-12-07');

    expect(a1).toEqual(a2);
    expect(a1.config.isDailyChallenge).toBe(true);
    expect(a1.config.rulePreset).toBe('club');
    expect(a1.config.seed).toBe(a1.seed);
    expect(a1.seed).not.toBe(b.seed);

    expect(getLocalDateKey(new Date(2026, 0, 5, 14, 0, 0))).toBe('2026-01-05');
    expect(shiftDateKey('2026-01-01', -1)).toBe('2025-12-31');
    expect(shiftDateKey('2026-02-28', 1)).toBe('2026-03-01');
  });

  it('records same-day Daily Challenge completion idempotently without double-counting streak', () => {
    const spec = getDailyChallengeForDate('2026-12-06');
    let save = createDefaultSaveState();

    const first = recordDailyChallengeCompletion(
      save,
      {
        dateKey: '2026-12-06',
        seed: spec.seed,
        config: spec.config,
        completed: true,
        score: 180,
        accuracyPct: 82,
        undosUsed: 1,
      },
      '2026-12-06',
    );
    expect(first.save.dailyStreak).toBe(1);
    expect(first.save.dailyHistory['2026-12-06'].score).toBe(180);

    // Re-completing same day with higher score keeps streak at 1 and updates best score
    const second = recordDailyChallengeCompletion(
      first.save,
      {
        dateKey: '2026-12-06',
        seed: spec.seed,
        config: spec.config,
        completed: true,
        score: 245,
        accuracyPct: 91,
        undosUsed: 0,
      },
      '2026-12-06',
    );
    expect(second.save.dailyStreak).toBe(1);
    expect(second.save.dailyHistory['2026-12-06'].score).toBe(245);
    expect(second.save.dailyHistory['2026-12-06'].accuracyPct).toBe(91);
    expect(second.save.dailyHistory['2026-12-06'].undosUsed).toBe(0);
    expect(second.save.unlockedAchievementIds).toContain('daily_regular');
    expect(second.save.unlockedAchievementIds).toContain('master_mind');
  });

  it('computes consecutive daily streaks ending today or yesterday and builds 7-day calendar', () => {
    const spec1 = getDailyChallengeForDate('2026-12-04');
    const spec2 = getDailyChallengeForDate('2026-12-05');
    const spec3 = getDailyChallengeForDate('2026-12-06');

    const history = {
      '2026-12-04': {
        dateKey: '2026-12-04',
        seed: spec1.seed,
        config: spec1.config,
        completed: true,
        score: 160,
        accuracyPct: 75,
        undosUsed: 0,
      },
      '2026-12-05': {
        dateKey: '2026-12-05',
        seed: spec2.seed,
        config: spec2.config,
        completed: true,
        score: 190,
        accuracyPct: 80,
        undosUsed: 0,
      },
    };

    // Today incomplete, yesterday + day before completed -> streak 2
    expect(computeDailyStreak(history, '2026-12-06')).toBe(2);

    // Gap day breaks streak -> 0
    expect(computeDailyStreak(history, '2026-12-07')).toBe(0);

    // Complete today -> streak 3
    const fullHistory = {
      ...history,
      '2026-12-06': {
        dateKey: '2026-12-06',
        seed: spec3.seed,
        config: spec3.config,
        completed: true,
        score: 210,
        accuracyPct: 88,
        undosUsed: 0,
      },
    };
    expect(computeDailyStreak(fullHistory, '2026-12-06')).toBe(3);

    const calendar = buildStreakCalendar(fullHistory, 7, '2026-12-06');
    expect(calendar).toHaveLength(7);
    expect(calendar[6].dateKey).toBe('2026-12-06');
    expect(calendar[6].isToday).toBe(true);
    expect(calendar[6].completed).toBe(true);
    expect(calendar[0].completed).toBe(false);
  });

  it('persists saveStore to localStorage, migrates malformed schemas safely, and unlocks achievements/collectors', () => {
    const def = loadSaveState();
    expect(def.schemaVersion).toBe(1);
    expect(def.profile.jumboIndex).toBe(true);
    expect(def.profile.autoPond).toBe(true);

    // Corrupt localStorage JSON falls back cleanly
    localStorage.setItem(SAVE_STORAGE_KEY, '{not-valid-json');
    expect(loadSaveState()).toEqual(createDefaultSaveState());

    // Partial/out-of-range schema migrates cleanly
    const migrated = migrateSaveState({
      profile: {
        playerName: '   CaptainLongName123456   ',
        handedness: 'left',
        cameraMode: 'topdown',
        qualityTier: 'battery',
        jumboIndex: false,
      },
      audio: {
        musicVolume: 5,
        ambienceVolume: -2,
        sfxVolume: 0.7,
        ownMusicMode: true,
        currentTrackIndex: MUSIC_TRACKS.length + 2,
      },
      stats: {
        gamesPlayed: -4,
        triosLaid: 12.9,
        bestAccuracyPct: 140,
      },
    });

    expect(migrated.profile.playerName).toBe('CaptainLongNam');
    expect(migrated.profile.handedness).toBe('left');
    expect(migrated.profile.cameraMode).toBe('topdown');
    expect(migrated.profile.qualityTier).toBe('battery');
    expect(migrated.profile.jumboIndex).toBe(false);
    expect(migrated.audio.musicVolume).toBe(1);
    expect(migrated.audio.ambienceVolume).toBe(0);
    expect(migrated.audio.sfxVolume).toBe(0.7);
    expect(migrated.audio.ownMusicMode).toBe(true);
    expect(migrated.audio.currentTrackIndex).toBe(2);
    expect(migrated.stats.gamesPlayed).toBe(0);
    expect(migrated.stats.triosLaid).toBe(12);
    expect(migrated.stats.bestAccuracyPct).toBe(100);

    writeSaveState(migrated);
    const reloaded = loadSaveState();
    expect(reloaded.profile.handedness).toBe('left');
    expect(reloaded.stats.triosLaid).toBe(12);

    // Verify achievement & collector unlock evaluation (including 3-day dailyHistory for streak_keeper)
    const todayKey = getLocalDateKey();
    const ydayKey = shiftDateKey(todayKey, -1);
    const twoDaysAgoKey = shiftDateKey(todayKey, -2);
    const dailySpec = getDailyChallengeForDate(todayKey);

    const unlocked = evaluateSaveUnlocks(
      {
        ...createDefaultSaveState(),
        stats: {
          ...createDefaultSaveState().stats,
          gamesPlayed: 1,
          triosLaid: 10,
          capsScored: 1,
          hooksWon: 3,
          cleanOuts: 1,
          bestHandScore: 220,
          bestAccuracyPct: 90,
        },
        dailyHistory: {
          [twoDaysAgoKey]: {
            dateKey: twoDaysAgoKey,
            seed: dailySpec.seed,
            config: dailySpec.config,
            completed: true,
            score: 150,
            accuracyPct: 80,
            undosUsed: 0,
          },
          [ydayKey]: {
            dateKey: ydayKey,
            seed: dailySpec.seed,
            config: dailySpec.config,
            completed: true,
            score: 165,
            accuracyPct: 82,
            undosUsed: 0,
          },
          [todayKey]: {
            dateKey: todayKey,
            seed: dailySpec.seed,
            config: dailySpec.config,
            completed: true,
            score: 220,
            accuracyPct: 90,
            undosUsed: 0,
          },
        },
        dailyStreak: 3,
      },
      {
        fishedWishThisHand: true,
        wonClassicMatch: true,
        wonThreePlayerMatch: true,
        handScore: 220,
        accuracyPct: 90,
      },
    );

    expect(unlocked.newlyUnlockedAchievements).toEqual(
      expect.arrayContaining([
        'first_catch',
        'trio_maestro',
        'fourth_card_thief',
        'hook_shark',
        'clean_sweep',
        'fished_your_wish',
        'master_mind',
        'classic_purist',
        'three_player_champ',
        'daily_regular',
        'streak_keeper',
        'high_roller',
      ]),
    );
    expect(unlocked.newlyUnlockedCollectors).toEqual(
      expect.arrayContaining([
        'trim_parlor_gilt',
        'badge_coral_crown',
        'trim_reef_pearl',
        'cloth_velvet_emerald',
        'badge_vesper_monocle',
        'emote_parlor_toast',
        'cloth_sunlit_brass',
      ]),
    );

    // recordHandCompletion integrates with GameState + PostHandAnalysis
    localStorage.clear();
    const state: GameState = createInitialGameState({
      rulePreset: 'club',
      playerCount: 3,
      opponents: ['mochi', 'barnaby'],
      difficulty: 'club',
      targetMode: 'quick',
      autoPond: true,
      worldId: 'reef',
      deckId: 'classic_crisp',
      jumboIndex: true,
      seed: 12,
    });
    state.phase = 'match_over';
    state.players[0].score = 210;
    state.history.push(
      {
        seq: 99,
        handNumber: 1,
        turnNumber: 5,
        actorId: 'human',
        actorName: 'You',
        kind: 'cap_fourth',
        pointsDelta: 22,
        message: 'Cap 4th',
        replaySnapshot: { pondCount: 0, scores: { human: 210 }, handSizes: { human: 0 }, meldsTotal: 5 },
      },
      {
        seq: 100,
        handNumber: 1,
        turnNumber: 5,
        actorId: 'human',
        actorName: 'You',
        kind: 'clean_out',
        pointsDelta: 15,
        message: 'Clean Out',
        replaySnapshot: { pondCount: 0, scores: { human: 210 }, handSizes: { human: 0 }, meldsTotal: 5 },
      },
    );
    const analysis: PostHandAnalysis = {
      handNumber: 1,
      winnerId: 'human',
      decisionAccuracyPct: 88,
      optimalCount: 7,
      totalDecisions: 8,
      undosUsed: 0,
      hookSummary: { attempted: 0, won: 0, netPoints: 0 },
      luckIndex: 12,
      playerBreakdowns: state.players.map((p) => ({
        playerId: p.id,
        name: p.name,
        breakdown: { ...p.breakdown },
      })),
    };
    const outcome = recordHandCompletion(state, analysis, 'human');
    expect(outcome.save.stats.gamesPlayed).toBe(1);
    expect(outcome.save.stats.gamesWon).toBe(1);
    expect(outcome.save.stats.capsScored).toBe(1);
    expect(outcome.save.stats.cleanOuts).toBe(1);
    expect(outcome.newlyUnlockedAchievements).toContain('three_player_champ');
    expect(outcome.newlyUnlockedCollectors).toContain('emote_parlor_toast');
  });

  it('photoStore gracefully uses in-memory fallback when IndexedDB is unavailable', async () => {
    vi.stubGlobal('indexedDB', undefined);

    // jsdom does not fire Image.onload/onerror without node-canvas; simulate browser error fallback on invalid bytes
    class MockImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_val: string) {
        queueMicrotask(() => {
          this.onerror?.();
        });
      }
    }
    vi.stubGlobal('Image', MockImage);

    const cardKey = await saveCustomPhotoDataUrl('card_back', 'data:image/png;base64,AAAA');
    expect(cardKey).toBe('custom_card_back');
    expect(await loadCustomPhoto('card_back')).toBe('data:image/png;base64,AAAA');
    expect(await loadCustomPhoto('custom_card_back')).toBe('data:image/png;base64,AAAA');

    const blob = new Blob(['fake-image-bytes'], { type: 'image/png' });
    const uploaded = await uploadAndStoreCustomPhoto('table_cloth', blob);
    expect(uploaded.id).toBe('custom_table_cloth');
    expect(uploaded.dataUrl.startsWith('data:')).toBe(true);
    expect(await loadCustomPhoto('table_cloth')).toBe(uploaded.dataUrl);

    await deleteCustomPhoto('card_back');
    expect(await loadCustomPhoto('card_back')).toBeUndefined();
    await deleteCustomPhoto('table_cloth');
    expect(await loadCustomPhoto('table_cloth')).toBeUndefined();
  });

  it('StartScreenHub renders 6 unique >= 7:1 high-contrast inline SVG emblems, frameless Check for Updates flow, and cold-offline CacheStorage hydration', async () => {
    const relLuminance = (hex: string): number => {
      const c = hex.replace('#', '');
      const r = parseInt(c.slice(0, 2), 16) / 255;
      const g = parseInt(c.slice(2, 4), 16) / 255;
      const b = parseInt(c.slice(4, 6), 16) / 255;
      const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
      return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
    };
    const walnutBladeLum = relLuminance('#2D1C13');

    const root = document.createElement('div');
    document.body.appendChild(root);
    const origOnLine = Object.getOwnPropertyDescriptor(Navigator.prototype, 'onLine');

    try {
      const selectedGames: string[] = [];
      renderStartScreenHub(
        root,
        {
          worldId: 'park_bench',
          deckId: 'hoyle_heritage',
          leadPartnerId: 'barnaby',
          dailyStreak: 3,
        },
        {
          onSelectGame: (gid) => selectedGames.push(gid),
          onOpenFolio: () => {},
        },
      );

      // 1. Verify 6 unique inline SVG bookbinder emblems with >= 7:1 contrast against #2d1c13 walnut blade
      const svgs = Array.from(root.querySelectorAll<SVGElement>('svg.bookcloth-blade__emblem'));
      expect(svgs).toHaveLength(6);
      expect(root.querySelectorAll('img.bookcloth-blade__emblem')).toHaveLength(0);

      const serializedSvgs = new Set(svgs.map((s) => s.innerHTML.trim()));
      expect(serializedSvgs.size).toBe(6);

      for (const blade of START_SCREEN_BLADES) {
        const markup = renderStartBladeEmblemSvg(blade.id);
        const hexMatches = markup.match(/#[0-9A-Fa-f]{6}/g) ?? [];
        const brightestLum = Math.max(...hexMatches.map(relLuminance));
        const contrast = (brightestLum + 0.05) / (walnutBladeLum + 0.05);
        expect(contrast, `${blade.id} emblem contrast >= 7:1`).toBeGreaterThanOrEqual(7.0);
      }

      // 2. Frameless Check for Updates flow: up_to_date reports inline without blind reload; offline & update_available work cleanly
      const reloadSpy = vi.fn();
      vi.stubGlobal('location', { ...window.location, reload: reloadSpy });

      const buildId = getCurrentBuildId();
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => ({
          ok: true,
          json: async () => ({ buildId, version: '2.0.0' }),
        })),
      );

      const updateBtn = root.querySelector<HTMLButtonElement>('[data-testid="start-check-updates-btn"]')!;
      const updateLbl = root.querySelector<HTMLElement>('[data-testid="start-update-status-label"]')!;
      expect(updateBtn).not.toBeNull();
      expect(updateLbl.textContent).toBe('Check for Updates');

      updateBtn.click();
      await new Promise((r) => setTimeout(r, 15));
      expect(updateBtn.dataset.updateStatus).toBe('up_to_date');
      expect(updateLbl.textContent).toBe(`Up to date • Build ${buildId}`);
      expect(reloadSpy).not.toHaveBeenCalled();

      // Offline error path
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => {
          throw new Error('offline');
        }),
      );
      updateBtn.click();
      await new Promise((r) => setTimeout(r, 15));
      expect(updateBtn.dataset.updateStatus).toBe('offline');
      expect(updateLbl.textContent).toBe(`Offline • Build ${buildId}`);
      expect(reloadSpy).not.toHaveBeenCalled();

      // 3. Cold-offline (navigator.onLine === false) crest & CacheStorage ignoreSearch hydration + empty URL boundary
      Object.defineProperty(window.navigator, 'onLine', { value: false, configurable: true });
      expect(resolveOfflineSafeImgSrc('', getCrestFallbackDataUri()).src.startsWith('data:image/svg+xml')).toBe(true);

      const cacheCalls: Array<{ url: string; ignoreSearch?: boolean }> = [];
      vi.stubGlobal('caches', {
        match: vi.fn(async (req: string, opts?: CacheQueryOptions) => {
          cacheCalls.push({ url: req, ignoreSearch: opts?.ignoreSearch });
          if (opts?.ignoreSearch && req.includes('barnaby_3d.png')) {
            return {
              ok: true,
              blob: async () => new Blob(['cached-png'], { type: 'image/png' }),
            };
          }
          return undefined;
        }),
      });

      renderStartScreenHub(
        root,
        {
          worldId: 'park_bench',
          deckId: 'hoyle_heritage',
          leadPartnerId: 'barnaby',
          dailyStreak: 1,
        },
        {
          onSelectGame: () => {},
          onOpenFolio: () => {},
        },
      );
      const offlineCrest = root.querySelector<HTMLImageElement>('.start-hub__crest-img')!;
      expect(offlineCrest.getAttribute('src')?.startsWith('data:image/svg+xml')).toBe(true);

      // Cold-offline Check for Updates short-circuits before calling fetch() -> 0 failed network requests!
      const offlineFetchSpy = vi.fn();
      vi.stubGlobal('fetch', offlineFetchSpy);
      const offlineUpdateBtn = root.querySelector<HTMLButtonElement>('[data-testid="start-check-updates-btn"]')!;
      const offlineUpdateLbl = root.querySelector<HTMLElement>('[data-testid="start-update-status-label"]')!;
      offlineUpdateBtn.click();
      await new Promise((r) => setTimeout(r, 15));
      expect(offlineFetchSpy).not.toHaveBeenCalled();
      expect(offlineUpdateBtn.dataset.updateStatus).toBe('offline');
      expect(offlineUpdateLbl.textContent).toBe(`Offline • Build ${buildId}`);

      const hydratedBarnaby = await lookupCachedAssetUrl('./art/mascots/barnaby_3d.png');
      expect(hydratedBarnaby).toBeTruthy();
      expect(cacheCalls.some((c) => c.ignoreSearch === true)).toBe(true);
    } finally {
      delete (window.navigator as { onLine?: boolean }).onLine;
      if (origOnLine) {
        Object.defineProperty(Navigator.prototype, 'onLine', origOnLine);
      }
      root.remove();
    }
  });
});
