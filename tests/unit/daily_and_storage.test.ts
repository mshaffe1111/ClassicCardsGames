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
  START_SCREEN_CARD_ATLAS_URL,
  getWarmDeckThumbCacheSize,
  renderStartCardAtlasMarkup,
  renderStartScreenHub,
  warmDeckThumbsInBackground,
} from '../../src/ui/StartScreenHub';
import {
  renderParlorFolioModal,
  renderPostHandParchmentLedger,
  renderPregameSetupModal,
} from '../../src/ui/ParlorFolios';
import {
  ACHIEVEMENTS_CATALOG,
  COLLECTOR_UNLOCKS_CATALOG,
  getMascotDef,
} from '../../src/core/catalog';
import {
  DAILY_GAME_ROTATION,
  buildStreakCalendar,
  computeDailyStreak,
  getDailyChallengeForDate,
  getLocalDateKey,
  shiftDateKey,
} from '../../src/core/daily';
import type { GameState, PostHandAnalysis } from '../../src/core/types';
import { createInitialGameState } from '../../src/games/go-fish';
import { computeMoveHint } from '../../src/games/go-fish/ai';
import { MultiGameController } from '../../src/games/MultiGameController';
import { getPlayerChatCategories, getRivalReplyToPlayerChat } from '../../src/ui/ParlorBanterEngine';
import {
  deleteCustomPhoto,
  loadCustomPhoto,
  saveCustomPhotoDataUrl,
  uploadAndStoreCustomPhoto,
} from '../../src/storage/photoStore';
import {
  SAVE_STORAGE_KEY,
  cameraViewModeToProfilePatch,
  createDefaultSaveState,
  evaluateSaveUnlocks,
  getBroadcastStyle,
  getCameraIntensity,
  getCameraMode,
  getCameraViewMode,
  loadSaveState,
  migrateSaveState,
  normalizeBroadcastStyle,
  normalizeCameraMode,
  normalizeCameraViewMode,
  recordDailyChallengeCompletion,
  recordHandCompletion,
  recordUniversalHandMilestones,
  setBroadcastStyle,
  recordUniversalMatchCompletion,
  resolveCameraViewMode,
  updateCameraViewMode,
  updateGameplayOptions,
  updateSaveProfile,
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

  it('derives deterministic 6-game rotating Daily Challenge specs from local YYYY-MM-DD with explicit game names', () => {
    const a1 = getDailyChallengeForDate('2026-12-06');
    const a2 = getDailyChallengeForDate('2026-12-06');
    const b = getDailyChallengeForDate('2026-12-07');

    expect(a1).toEqual(a2);
    expect(a1.config.isDailyChallenge).toBe(true);
    expect(a1.tableConfig.isDailyChallenge).toBe(true);
    expect(a1.config.seed).toBe(a1.seed);
    expect(a1.tableConfig.seed).toBe(a1.seed);
    expect(a1.seed).not.toBe(b.seed);
    expect(a1.gameId).not.toBe(b.gameId);

    // 8 consecutive calendar days cover all 8 games with zero repeats & explicit game names in subtitle
    const eightDays = Array.from({ length: 8 }, (_, i) =>
      getDailyChallengeForDate(shiftDateKey('2026-12-15', i)),
    );
    expect(new Set(eightDays.map((s) => s.gameId)).size).toBe(8);
    expect(eightDays.map((s) => s.gameId)).toEqual(
      expect.arrayContaining(['poker_holdem', 'blackjack']),
    );
    for (const spec of eightDays) {
      expect(DAILY_GAME_ROTATION).toContain(spec.gameId);
      expect(spec.subtitle).toContain(spec.gameTitle);
      expect(spec.tableConfig.gameId).toBe(spec.gameId);
      expect(spec.tableConfig.opponents.length).toBe(spec.playerCount - 1);
    }

    expect(getLocalDateKey(new Date(2026, 0, 5, 14, 0, 0))).toBe('2026-01-05');
    expect(shiftDateKey('2026-01-01', -1)).toBe('2025-12-31');
    expect(shiftDateKey('2026-02-28', 1)).toBe('2026-03-01');
  });

  it('records same-day Daily Challenge completion idempotently across ALL 6 games without double-counting streak', () => {
    const spec = getDailyChallengeForDate('2026-12-06');
    const save = createDefaultSaveState();

    const first = recordDailyChallengeCompletion(
      save,
      {
        dateKey: '2026-12-06',
        seed: spec.seed,
        gameId: spec.gameId,
        variantId: spec.variantId,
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
        gameId: spec.gameId,
        variantId: spec.variantId,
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

    // Non-Go-Fish Daily completion via recordUniversalMatchCompletion works cleanly too!
    const heartsDaily = recordUniversalMatchCompletion('hearts', true, 4, {
      isMatchOver: true,
      isDailyChallenge: true,
      dailyDateKey: '2026-12-07',
      dailySeed: 9988,
      variantId: 'jack_diamonds',
      score: 12,
      milestones: { heartsShotMoon: true, heartsJackDiamonds: true },
    });
    expect(heartsDaily.save.dailyHistory['2026-12-07']?.completed).toBe(true);
    expect(heartsDaily.save.dailyHistory['2026-12-07']?.gameId).toBe('hearts');
    expect(heartsDaily.newlyUnlockedAchievements).toEqual(
      expect.arrayContaining(['hearts_strategist', 'hearts_jack_hunter', 'hearts_moon_shooter', 'three_player_champ']),
    );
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

    // Verify 30 balanced trophies (3 per game × 8 games + 6 Club) & non-Victorian Collector Unlocks
    expect(ACHIEVEMENTS_CATALOG).toHaveLength(30);
    for (const gid of DAILY_GAME_ROTATION) {
      expect(ACHIEVEMENTS_CATALOG.filter((a) => a.gameId === gid)).toHaveLength(3);
    }
    expect(ACHIEVEMENTS_CATALOG.filter((a) => a.gameId === 'club')).toHaveLength(6);
    for (const u of COLLECTOR_UNLOCKS_CATALOG) {
      expect(`${u.id} ${u.name} ${u.description}`).not.toMatch(/monocle|wax-seal/i);
    }
    // Verify legacy Victorian/Go-Fish achievement & collector IDs migrate cleanly
    const legacyMigrated = migrateSaveState({
      unlockedAchievementIds: ['fourth_card_thief', 'clean_sweep', 'removed_legacy_id'],
      unlockedCollectorIds: ['badge_vesper_monocle', 'trim_parlor_gold'],
    });
    expect(legacyMigrated.unlockedAchievementIds).toEqual(
      expect.arrayContaining(['hook_shark', 'fished_your_wish']),
    );
    expect(legacyMigrated.unlockedAchievementIds).not.toContain('removed_legacy_id');
    expect(legacyMigrated.unlockedCollectorIds).toEqual(
      expect.arrayContaining(['badge_clever_cat', 'trim_parlor_gilt']),
    );

    const unlocked = evaluateSaveUnlocks(
      {
        ...createDefaultSaveState(),
        stats: {
          ...createDefaultSaveState().stats,
          gamesPlayed: 6,
          gamesWon: 6,
          bestWinStreak: 3,
          triosLaid: 10,
          capsScored: 1,
          hooksWon: 3,
          cleanOuts: 1,
          bestHandScore: 220,
          bestAccuracyPct: 90,
          gamesWonByGame: {
            go_fish: 1,
            classic_war: 1,
            crazy_eights: 1,
            old_maid: 1,
            gin_rummy: 1,
            hearts: 1,
            poker_holdem: 1,
            blackjack: 1,
          },
        },
        dailyHistory: {
          [twoDaysAgoKey]: {
            dateKey: twoDaysAgoKey,
            seed: dailySpec.seed,
            gameId: dailySpec.gameId,
            config: dailySpec.config,
            completed: true,
            score: 150,
            accuracyPct: 80,
            undosUsed: 0,
          },
          [ydayKey]: {
            dateKey: ydayKey,
            seed: dailySpec.seed,
            gameId: dailySpec.gameId,
            config: dailySpec.config,
            completed: true,
            score: 165,
            accuracyPct: 82,
            undosUsed: 0,
          },
          [todayKey]: {
            dateKey: todayKey,
            seed: dailySpec.seed,
            gameId: dailySpec.gameId,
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
        completedGoFishHand: true,
        fishedWishThisHand: true,
        wonClassicMatch: true,
        wonThreePlayerMatch: true,
        handScore: 220,
        accuracyPct: 90,
        milestones: {
          warDoubleWarWon: true,
          warRoyalHeist: true,
          crazyDrawDeflected: true,
          crazyWildCloser: true,
          oldMaidTellRead: true,
          oldMaidFinalStandOffWon: true,
          ginPureGin: true,
          ginUndercut: true,
          heartsZeroHand: true,
          heartsJackDiamonds: true,
          heartsShotMoon: true,
          pokerMonsterHand: true,
          pokerBluffWon: true,
          pokerHeroCall: true,
          blackjackNatural21: true,
          blackjackDoubleWin: true,
          blackjackSplitSweep: true,
        },
      },
    );

    expect(unlocked.newlyUnlockedAchievements).toHaveLength(30);
    expect(unlocked.newlyUnlockedCollectors).toEqual(
      expect.arrayContaining([
        'trim_parlor_gilt',
        'trim_reef_pearl',
        'cloth_velvet_emerald',
        'badge_war_shield',
        'trim_arcade_neon',
        'badge_clever_cat',
        'trim_emerald_club',
        'badge_gin_clip',
        'cloth_ocean_slate',
        'emote_moon_encore',
        'emote_parlor_toast',
        'cloth_sunlit_brass',
        'trim_grand_slam_gold',
      ]),
    );

    // Mid-match single-hand dramatic milestone helper works without waiting for match_over
    localStorage.clear();
    const midHand = recordUniversalHandMilestones('gin_rummy', { ginUndercut: true });
    expect(midHand.newlyUnlockedAchievements).toContain('gin_undercut_bandit');
    expect(midHand.newlyUnlockedCollectors).toContain('badge_gin_clip');
    expect(midHand.save.stats.gamesPlayed).toBe(0);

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

  it('StartScreenHub renders 6 unique real atlas playing-card artworks (zero inline SVG clipart), frameless Check for Updates flow, and cold-offline CacheStorage hydration', async () => {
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

      // 1. Verify 8 unique real vegas_jumbo_1974 atlas playing-card compositions + BUG-001 real <img> covers (zero CSS relative path 404s!)
      const hubSection = root.querySelector<HTMLElement>('[data-testid="start-screen-hub"]')!;
      expect(hubSection.style.getPropertyValue('--atlas-url')).toContain(START_SCREEN_CARD_ATLAS_URL);
      expect(root.querySelectorAll('svg.bookcloth-blade__emblem')).toHaveLength(0);
      expect(root.querySelectorAll('img.bookcloth-blade__emblem')).toHaveLength(0);
      const coverImgs = Array.from(root.querySelectorAll<HTMLImageElement>('img.collector-game-card__artwork'));
      expect(coverImgs).toHaveLength(8);
      expect(coverImgs.every((im) => im.getAttribute('src')?.includes('/art/game_covers/'))).toBe(true);

      const artWrappers = Array.from(root.querySelectorAll<HTMLElement>('.collector-card-art'));
      expect(artWrappers).toHaveLength(8);
      const uniqueCompositions = new Set(
        artWrappers.map((el) =>
          Array.from(el.querySelectorAll<HTMLElement>('.collector-card-art__slice'))
            .map((s) => s.dataset.atlasCard)
            .join('+'),
        ),
      );
      expect(uniqueCompositions.size).toBe(8);

      for (const blade of START_SCREEN_BLADES) {
        const markup = renderStartCardAtlasMarkup(blade);
        expect(markup).toContain('collector-card-art__slice');
        expect(blade.atlasSlices.length).toBeGreaterThanOrEqual(2);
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
      const clubMark = root.querySelector<HTMLElement>('[data-testid="start-club-mark"]');
      expect(clubMark?.textContent).toContain('THE CLASSICS');
      expect(root.querySelector('.start-hub__crest-img')).toBeNull();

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

  it('curved 6-card Start Screen fan tracks active index, left/right outer spines, thumb-scrubbing & upward flick-to-deal', () => {
    const root = document.createElement('div');
    document.body.appendChild(root);
    const selected: string[] = [];
    const quickDealt: string[] = [];

    try {
      renderStartScreenHub(
        root,
        {
          worldId: 'pullman_express',
          deckId: 'hoyle_heritage',
          leadPartnerId: 'barnaby',
          dailyStreak: 4,
          featuredGameId: 'go_fish',
        },
        {
          onSelectGame: (gid) => selected.push(gid),
          onQuickDeal: (gid) => quickDealt.push(gid),
          onOpenFolio: () => {},
        },
      );

      const fan = root.querySelector<HTMLElement>('[data-testid="start-game-fan"]')!;
      expect(fan.dataset.activeIndex).toBe('2');

      const slots = Array.from(root.querySelectorAll<HTMLElement>('[data-card-slot]'));
      expect(slots).toHaveLength(8);
      expect(slots.map((s) => s.dataset.fanSide)).toEqual([
        'left',
        'left',
        'center',
        'right',
        'right',
        'right',
        'right',
        'right',
      ]);

      // Stage 4: Every card renders crisp bright iconic tile + unified setup bar & giant Play CTA (zero pulsing beacons / floating hex pins!)
      expect(root.querySelectorAll('.s4-game-card')).toHaveLength(8);
      expect(root.querySelectorAll('.start-world-pin, .start-world-pin__pulse')).toHaveLength(0);
      expect(root.querySelector('[data-testid="start-play-cta"]')).not.toBeNull();
      expect(root.querySelector('[data-testid="start-setup-bar"]')).not.toBeNull();

      // Horizontal thumb scrub across the 8-card fan switches the active card without triggering click
      Object.defineProperty(fan, 'getBoundingClientRect', {
        value: () => ({ left: 0, right: 360, width: 360, top: 500, bottom: 650, height: 150 }),
        configurable: true,
      });

      const crazyBtn = root.querySelector<HTMLButtonElement>('[data-testid="lobby-game-crazy_eights"]')!;
      const heartsBtn = root.querySelector<HTMLButtonElement>('[data-testid="lobby-game-hearts"]')!;

      crazyBtn.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 150, clientY: 600 }));
      fan.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 330, clientY: 598 }));
      expect(fan.dataset.activeIndex).toBe('7');
      expect(slots[7].dataset.fanSide).toBe('center');
      expect(slots[2].dataset.fanSide).toBe('left');

      crazyBtn.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientX: 330, clientY: 598 }));
      // Upward flick on Hearts deals immediately via onQuickDeal — even when pointerup lands on window/canvas!
      heartsBtn.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 320, clientY: 610 }));
      window.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 322, clientY: 575 }));
      window.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientX: 322, clientY: 550 }));
      expect(quickDealt).toEqual(['hearts']);
      expect(selected).toEqual([]);
    } finally {
      root.remove();
    }
  });

  it('spatial trays render sculpted brass grabber, highlight today in Daily, and dismiss smoothly on downward swipe', async () => {
    const modalRoot = document.createElement('div');
    document.body.appendChild(modalRoot);
    let closedCount = 0;

    const fakeAudio = {
      play: vi.fn(async () => {}),
      getActiveTrack: () => MUSIC_TRACKS[0],
      getTrackIndex: () => 0,
      getTrackCount: () => MUSIC_TRACKS.length,
      isMusicPaused: () => false,
      isShuffleEnabled: () => false,
      toggleMusicPause: vi.fn(),
      toggleShuffle: vi.fn(),
      nextTrack: vi.fn(),
      prevTrack: vi.fn(),
      getSnapshot: () => ({
        settings: {
          musicVolume: 0.45,
          sfxVolume: 0.72,
          voiceVolume: 0.65,
          voiceEnabled: true,
          voiceChatter: 'lively',
          muted: false,
          currentTrackIndex: 0,
          shuffleTracks: false,
        },
        currentTrack: MUSIC_TRACKS[0],
        isMusicPaused: false,
      }),
    } as unknown as Parameters<typeof renderParlorFolioModal>[2]['audioEngine'];

    try {
      const save = createDefaultSaveState();
      renderParlorFolioModal(modalRoot, 'daily', {
        getConfig: () => ({
          gameId: 'hearts',
          variantId: 'classic',
          playerCount: 4,
          opponents: ['barnaby', 'vesper', 'clover'],
          difficulty: 'club',
          targetMode: 'classic',
          worldId: 'pullman_express',
          deckId: 'hoyle_heritage',
        }),
        getSave: () => save,
        audioEngine: fakeAudio,
        inActiveMatch: false,
        onUpdateConfig: () => {},
        onUpdateProfile: () => {},
        onUpdateAudio: () => {},
        onCustomCardBackChanged: () => {},
        onDealGame: () => {},
        onReturnLobby: () => {},
        onClose: () => {
          closedCount += 1;
        },
      });

      const grabber = modalRoot.querySelector<HTMLElement>('.spatial-tray__grabber');
      expect(grabber).not.toBeNull();
      const todayMarks = modalRoot.querySelectorAll('.daily-day-mark.is-today');
      expect(todayMarks).toHaveLength(1);

      // Gentle 14px nudge springs back without closing
      grabber!.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 180, clientY: 500 }));
      window.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 180, clientY: 514 }));
      window.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientX: 180, clientY: 514 }));
      await new Promise((r) => setTimeout(r, 180));
      expect(closedCount).toBe(0);

      // Downward drag >= 58px dismisses tray smoothly
      grabber!.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 180, clientY: 500 }));
      window.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 182, clientY: 580 }));
      window.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientX: 182, clientY: 580 }));
      await new Promise((r) => setTimeout(r, 180));
      expect(closedCount).toBe(1);
    } finally {
      modalRoot.remove();
    }
  });

  it('Rulebook shows all 6 games simultaneously, flags Playing Now without mutating config, and renders suit chips cleanly', () => {
    const modalRoot = document.createElement('div');
    document.body.appendChild(modalRoot);
    let configMutated = false;

    const fakeAudio = {
      play: vi.fn(async () => {}),
      getActiveTrack: () => MUSIC_TRACKS[0],
      getTrackIndex: () => 0,
      getTrackCount: () => MUSIC_TRACKS.length,
      isMusicPaused: () => false,
      isShuffleEnabled: () => false,
      toggleMusicPause: vi.fn(),
      toggleShuffle: vi.fn(),
      nextTrack: vi.fn(),
      prevTrack: vi.fn(),
      getSnapshot: () => ({
        settings: {
          musicVolume: 0.45,
          sfxVolume: 0.72,
          voiceVolume: 0.65,
          voiceEnabled: true,
          voiceChatter: 'lively',
          muted: false,
          currentTrackIndex: 0,
          shuffleTracks: false,
        },
        currentTrack: MUSIC_TRACKS[0],
        isMusicPaused: false,
      }),
    } as unknown as Parameters<typeof renderParlorFolioModal>[2]['audioEngine'];

    try {
      const save = createDefaultSaveState();
      renderParlorFolioModal(modalRoot, 'rules', {
        getConfig: () => ({
          gameId: 'go_fish',
          variantId: 'classic',
          playerCount: 2,
          opponents: ['barnaby'],
          difficulty: 'club',
          targetMode: 'classic',
          worldId: 'pullman_express',
          deckId: 'hoyle_heritage',
        }),
        getSave: () => save,
        audioEngine: fakeAudio,
        inActiveMatch: true,
        onUpdateConfig: () => {
          configMutated = true;
        },
        onUpdateProfile: () => {},
        onUpdateAudio: () => {},
        onCustomCardBackChanged: () => {},
        onDealGame: () => {},
        onReturnLobby: () => {},
        onClose: () => {},
      });

      const tabs = modalRoot.querySelectorAll<HTMLButtonElement>('[data-rules-game]');
      expect(tabs).toHaveLength(8);
      expect(modalRoot.textContent).toContain('Playing Now: Go Fish');
      expect(modalRoot.querySelectorAll('.rulebook-section')).toHaveLength(6);

      // Switching to Hearts renders all 6 Hearts chapters AND formats [♥] & [Q♠] as card chips without mutating active match
      modalRoot.querySelector<HTMLButtonElement>('[data-testid="rules-game-hearts"]')!.click();
      expect(configMutated).toBe(false);
      expect(modalRoot.textContent).toContain('Playing Now: Go Fish');
      expect(modalRoot.querySelector('.rulebook-hero__title')?.textContent).toBe('Hearts');
      expect(modalRoot.querySelectorAll('.rulebook-section')).toHaveLength(6);
      expect(modalRoot.querySelector('[data-testid="rulebook-body"]')?.textContent).not.toContain('[♥]');
      expect(modalRoot.querySelectorAll('.rule-card-chip').length).toBeGreaterThanOrEqual(4);
    } finally {
      modalRoot.remove();
    }
  });

  it('fixes live-play bugs: Go Fish Coach pair/book accuracy, 2-Tier Chat rolling anti-repeat & species/stage guards, War double-name log, and Peacock/Chameleon audioEvent IDs', () => {
    // 1. Audio catalog fix: peacock & chameleon map to their own chimes
    expect(getMascotDef('peacock').audioEvent).toBe('mascot_peacock');
    expect(getMascotDef('chameleon').audioEvent).toBe('mascot_chameleon');

    // 2. Go Fish Coach NEVER says "Completes a pair" when human ALREADY holds 2 or 3 cards of that rank in Classic 4-Card Books!
    const gfClassic = createInitialGameState({
      rulePreset: 'classic',
      playerCount: 2,
      opponents: ['rocco'],
      difficulty: 'club',
      targetMode: 'quick',
      autoPond: true,
      worldId: 'conservatory_hearth',
      deckId: 'hoyle_heritage',
      jumboIndex: true,
      seed: 42,
    });
    gfClassic.players[0].hand = [
      { id: 'clubs-10', suit: 'clubs', rank: 10 },
      { id: 'diamonds-10', suit: 'diamonds', rank: 10 },
    ];
    const hintPair = computeMoveHint(gfClassic, 'human');
    expect(hintPair.reason).not.toMatch(/completes a pair/i);
    expect(hintPair.reason).toMatch(/4-card book/i);

    gfClassic.players[0].hand.push({ id: 'hearts-10', suit: 'hearts', rank: 10 });
    const hintTrio = computeMoveHint(gfClassic, 'human');
    expect(hintTrio.reason).toMatch(/completes a 4-card book/i);

    // 3. 2-Tier Chat filters out "everyone" in 2P, hides "Your ears gave it away!" vs earless rivals, and NEVER repeats across 5 live calls!
    const tortoiseCats = getPlayerChatCategories('classic_war', {
      playerCount: 2,
      seatedMascots: ['aldous'],
      turnNumber: 1,
      isRoundOrMatchOver: false,
      isFaceDownWar: true,
    });
    const teasePhrases = tortoiseCats.find((c) => c.id === 'tease')!.phrases.map((p) => p.bubbleText);
    const talkPhrases = tortoiseCats.find((c) => c.id === 'table_talk')!.phrases.map((p) => p.bubbleText);
    expect(teasePhrases.join(' ')).not.toMatch(/ears/i);
    expect(talkPhrases.join(' ')).not.toMatch(/everyone/i);
    expect(talkPhrases.join(' ')).not.toMatch(/one more hand/i);

    // Opening-turn "Good luck" in Classic War NEVER triggers "One more round?" or hand-holding foot lines!
    for (let s = 0; s < 16; s += 1) {
      const r1 = getRivalReplyToPlayerChat('table_talk', 'rocco', 'classic_war', s, {
        phraseId: 'talk_gl',
        turnNumber: 1,
        isRoundOrMatchOver: false,
        isFaceDownWar: true,
      });
      expect(r1.text).not.toMatch(/one more|rematch|round two/i);
      const r2 = getRivalReplyToPlayerChat('tease', 'rocco', 'classic_war', s, {
        phraseId: 'tease_sure',
        turnNumber: 1,
        isRoundOrMatchOver: false,
        isFaceDownWar: true,
      });
      expect(r2.text).not.toMatch(/foot holds/i);
    }

    // Live MultiGameController rolling anti-repeat across 5 consecutive calls in the same category!
    const warCtrl = new MultiGameController(
      {
        gameId: 'classic_war',
        variantId: 'classic',
        playerCount: 2,
        opponents: ['rocco'],
        difficulty: 'club',
        targetMode: 'standard',
        worldId: 'conservatory_hearth',
        deckId: 'hoyle_heritage',
        jumboIndex: true,
        autoPond: true,
        seed: 777,
      },
      'You',
    );
    const liveReplies = new Set<string>();
    for (let i = 0; i < 5; i += 1) {
      const res = warCtrl.triggerPlayerSituationalChat('brag', 'brag_pot');
      expect(res).not.toBeNull();
      liveReplies.add(res!.rivalReply.text);
    }
    expect(liveReplies.size).toBe(5);

    // 4. Classic War Turn Log strips redundant "Jinx: Jinx's..." / "You: Your..." double-name prefix
    warCtrl.handlePrimaryCoinClick();
    const recent = warCtrl.getRecentPlays();
    for (const entry of recent) {
      if (entry.actorName !== 'WAR!') {
        expect(entry.summary).not.toMatch(new RegExp(`^(${entry.actorName}['’]s|Your)\\s+`, 'i'));
      }
    }
  });

  it('wires Start Screen front-page Fullscreen + Refresh controls and single-fires game tune taps without click-through', () => {
    const uiRoot = document.createElement('div');
    document.body.appendChild(uiRoot);
    let selectedCount = 0;
    let openedDeckCount = 0;
    try {
      const save = createDefaultSaveState();
      renderStartScreenHub(
        uiRoot,
        {
          selectedGameId: 'go_fish',
          worldId: 'pullman_express',
          deckId: 'vegas_jumbo_1974',
          opponents: ['barnaby'],
          playerCount: 2,
          isMuted: false,
          save,
        },
        {
          onSelectGame: () => {
            selectedCount += 1;
          },
          onOpenFolio: (tab) => {
            if (tab === 'decks') openedDeckCount += 1;
          },
        },
      );

      // Front page MUST expose both Refresh/Updates and Maximize/Fullscreen controls directly
      const refreshBtn = uiRoot.querySelector<HTMLButtonElement>('[data-testid="start-check-updates-btn"]');
      const fullBtn = uiRoot.querySelector<HTMLButtonElement>('[data-testid="start-fullscreen-btn"]');
      expect(refreshBtn).not.toBeNull();
      expect(fullBtn).not.toBeNull();

      // Clicking Fullscreen when jsdom has no requestFullscreen displays graceful inline fallback toast
      fullBtn!.click();
      const toast = uiRoot.querySelector<HTMLElement>('[data-testid="start-fullscreen-toast"]');
      expect(toast).not.toBeNull();
      expect(toast!.hidden).toBe(false);
      expect(toast!.textContent).toMatch(/Add to Home Screen/i);

      // Clicking dedicated Stage 4 Rules & Setup CTA fires onSelectGame ONCE (zero microscopic 12px corner icons!)
      expect(uiRoot.querySelector('[data-tune-game]')).toBeNull();
      const setupBtn = uiRoot.querySelector<HTMLButtonElement>('[data-testid="start-setup-btn"]');
      expect(setupBtn).not.toBeNull();
      setupBtn!.click();
      expect(selectedCount).toBe(1);

      // Clicking DECK spatial pin opens decks folio cleanly without firing onSelectGame
      const deckPin = uiRoot.querySelector<HTMLButtonElement>('[data-testid="lobby-util-decks"]');
      expect(deckPin).not.toBeNull();
      deckPin!.click();
      expect(openedDeckCount).toBe(1);
      expect(selectedCount).toBe(1);
    } finally {
      uiRoot.remove();
    }
  });

  it('implements [BUG-018] War Launch Plaque honesty, direct Rules shortcut, real <img> Deck #5..#10 face peeks, and 24-trophy Collector Cabinet', async () => {
    const { renderPregameSetupModal } = await import('../../src/ui/ParlorFolios');
    const modalRoot = document.createElement('div');
    document.body.appendChild(modalRoot);
    try {
      const save = createDefaultSaveState();
      let cfg: Parameters<typeof renderPregameSetupModal>[1]['getConfig'] extends () => infer R ? R : never = {
        gameId: 'classic_war',
        variantId: 'classic',
        playerCount: 2,
        opponents: ['barnaby'],
        difficulty: 'club',
        targetMode: 'standard',
        worldId: 'pullman_express',
        deckId: 'vegas_jumbo_1974',
        jumboIndex: true,
        autoPond: true,
        houseRules: {
          warTieBurnCount: 3,
          heartsPassing: 'standard',
          heartsQueenBreaks: true,
          crazyEightsDrawLimit: 'unlimited',
          ginStraightOnly: false,
        },
      };
      const stubAudio = {
        play: vi.fn(),
        isJukeboxPlaying: () => false,
        getCurrentTrackTitle: () => 'Sunlit Porch Fingerstyle',
        getVolumeSnapshot: () => ({ music: 0.55, ambience: 0.45, sfx: 0.85, muted: false }),
        getSnapshot: () => ({
          settings: save.audio,
          currentTrack: MUSIC_TRACKS[0],
          isMusicPaused: false,
          isMasterMuted: false,
        }),
      } as never;

      renderPregameSetupModal(modalRoot, {
        getConfig: () => cfg,
        getSave: () => save,
        audioEngine: stubAudio,
        onUpdateConfig: (patch) => {
          cfg = { ...cfg, ...patch };
        },
        onUpdateHouseRules: (patch) => {
          cfg = { ...cfg, houseRules: { ...cfg.houseRules!, ...patch } };
        },
        onUpdateProfile: () => {},
        onUpdateAudio: () => {},
        onCustomCardBackChanged: () => {},
        onDealGame: () => {},
        onReturnLobby: () => {},
        onClose: () => {},
      });

      // Pure-RNG Classic War hides placebo AI selector and shows honest RNG badge + 3-down hint
      expect(modalRoot.querySelector('[data-pregame-diff]')).toBeNull();
      expect(modalRoot.textContent).toContain('Pure Face-Down Shuffle');
      expect(modalRoot.textContent).toContain('3-down Wars');

      // Toggling Tie Burn to 1 Card updates the hint dynamically to "1-down Wars"
      modalRoot.querySelector<HTMLButtonElement>('[data-house-rule-key="warTieBurnCount"][data-house-rule-val="1"]')!.click();
      expect(modalRoot.textContent).toContain('1-down Wars');

      // Switching to Tactical 3-Card Hand restores AI Difficulty choices!
      modalRoot.querySelector<HTMLButtonElement>('[data-pregame-variant="tactical"]')!.click();
      expect(modalRoot.querySelectorAll('[data-pregame-diff]').length).toBe(3);

      // Direct Rules shortcut opens Illustrated Rulebook to Classic War with visual card diagram & ← Setup return
      modalRoot.querySelector<HTMLButtonElement>('[data-testid="pregame-rules-btn"]')!.click();
      expect(modalRoot.querySelector('.rulebook-hero__title')?.textContent).toBe('Classic War');
      expect(modalRoot.querySelector('[data-testid="rulebook-diagram-classic_war"]')).not.toBeNull();
      modalRoot.querySelector<HTMLButtonElement>('[data-testid="rules-back-to-setup"]')!.click();
      expect(modalRoot.querySelector('[data-testid="pregame-deal-btn"]')).not.toBeNull();

      // Decks tray renders eager real <img> face peeks for ALL decks (including Deck #5 pulp_comic_1962)
      renderParlorFolioModal(modalRoot, 'decks', {
        getConfig: () => cfg,
        getSave: () => save,
        audioEngine: stubAudio,
        onUpdateConfig: () => {},
        onUpdateProfile: () => {},
        onUpdateAudio: () => {},
        onCustomCardBackChanged: () => {},
        onDealGame: () => {},
        onReturnLobby: () => {},
        onClose: () => {},
      });
      const deckFaceImgs = modalRoot.querySelectorAll<HTMLImageElement>(
        '.deck-choice__face-img, .deck-choice__face-thumb',
      );
      expect(deckFaceImgs.length).toBeGreaterThanOrEqual(10);
      const pulpImg = modalRoot.querySelector('[data-deck-face="pulp_comic_1962"] img');
      const pulpFaceSource =
        pulpImg?.getAttribute('data-deck-atlas-url') ?? pulpImg?.getAttribute('src') ?? '';
      expect(pulpFaceSource).toContain('pulp_comic_1962/atlas_52_hd.webp');

      // Daily & Trophies tray renders rotating 6-game Daily Challenge + all 24 Collector Trophies
      let dealtDaily: Record<string, unknown> | undefined;
      renderParlorFolioModal(modalRoot, 'daily', {
        getConfig: () => cfg,
        getSave: () => save,
        audioEngine: stubAudio,
        onUpdateConfig: () => {},
        onUpdateProfile: () => {},
        onUpdateAudio: () => {},
        onCustomCardBackChanged: () => {},
        onDealGame: (override) => {
          dealtDaily = override as Record<string, unknown>;
        },
        onReturnLobby: () => {},
        onClose: () => {},
      });
      const todaySpec = getDailyChallengeForDate();
      expect(modalRoot.textContent).toContain(todaySpec.title);
      expect(modalRoot.textContent).toContain(todaySpec.gameTitle);
      modalRoot.querySelector<HTMLButtonElement>('[data-testid="daily-subtab-trophies"]')!.click();
      expect(modalRoot.querySelectorAll('.trophy-hairline-item')).toHaveLength(ACHIEVEMENTS_CATALOG.length);
      expect(ACHIEVEMENTS_CATALOG.length).toBe(30);
      modalRoot.querySelector<HTMLButtonElement>('[data-testid="daily-subtab-daily"]')!.click();
      modalRoot.querySelector<HTMLButtonElement>('[data-testid="start-daily-btn"]')!.click();
      expect(dealtDaily?.gameId).toBe(todaySpec.gameId);
      expect(dealtDaily?.isDailyChallenge).toBe(true);
    } finally {
      modalRoot.remove();
    }
  });

  it('implements Wave 2 craft: Trophy 1-tap game filters, [BUG-041] Rivals 4P Lead-preserving swaps, and Inline Record Deck', () => {
    const modalRoot = document.createElement('div');
    document.body.appendChild(modalRoot);
    try {
      const save = createDefaultSaveState();
      let cfg: {
        gameId: 'hearts';
        variantId: 'classic';
        playerCount: 4;
        opponents: Array<'barnaby' | 'vesper' | 'mochi' | 'rocco' | 'peacock' | 'bramwell'>;
        difficulty: 'club';
        targetMode: 'standard';
        worldId: 'pullman_express';
        deckId: 'vegas_jumbo_1974';
        jumboIndex: true;
        autoPond: true;
      } = {
        gameId: 'hearts',
        variantId: 'classic',
        playerCount: 4,
        opponents: ['barnaby', 'vesper', 'rocco'],
        difficulty: 'club',
        targetMode: 'standard',
        worldId: 'pullman_express',
        deckId: 'vegas_jumbo_1974',
        jumboIndex: true,
        autoPond: true,
      };
      const stubAudio = {
        play: vi.fn(),
        isJukeboxPlaying: () => false,
        getCurrentTrackTitle: () => 'Sunlit Porch Fingerstyle',
        getVolumeSnapshot: () => ({ music: 0.55, ambience: 0.45, sfx: 0.85, muted: false }),
        getSnapshot: () => ({
          settings: save.audio,
          currentTrack: MUSIC_TRACKS[0],
          isMusicPaused: false,
          isMasterMuted: false,
        }),
      } as never;
      const baseCtx = {
        getConfig: () => cfg,
        getSave: () => save,
        audioEngine: stubAudio,
        onUpdateConfig: (patch: Partial<typeof cfg>) => {
          cfg = { ...cfg, ...patch };
        },
        onUpdateProfile: () => {},
        onUpdateAudio: () => {},
        onCustomCardBackChanged: () => {},
        onDealGame: () => {},
        onReturnLobby: () => {},
        onClose: () => {},
      };

      // 1. Trophy Cabinet 1-tap Game Filters (30 total -> 3 per game × 8 games -> 6 Club)
      renderParlorFolioModal(modalRoot, 'trophies', baseCtx);
      expect(modalRoot.querySelectorAll('.trophy-hairline-item')).toHaveLength(30);
      modalRoot.querySelector<HTMLButtonElement>('[data-testid="trophy-filter-hearts"]')!.click();
      expect(modalRoot.querySelectorAll('.trophy-hairline-item')).toHaveLength(3);
      expect(modalRoot.textContent).toContain('Collector Trophies · Hearts');
      modalRoot.querySelector<HTMLButtonElement>('[data-testid="trophy-filter-club"]')!.click();
      expect(modalRoot.querySelectorAll('.trophy-hairline-item')).toHaveLength(6);
      modalRoot.querySelector<HTMLButtonElement>('[data-testid="trophy-filter-all"]')!.click();
      expect(modalRoot.querySelectorAll('.trophy-hairline-item')).toHaveLength(30);

      // 2. [Stage 5 #9] Explicit Numbered Seat Slots + TRUE Tap-to-Deselect (ZERO Seat-1 hijack or silent drop!)
      renderParlorFolioModal(modalRoot, 'partners', baseCtx);
      // Initially 3 slots: Seat 1=barnaby, Seat 2=vesper, Seat 3=rocco.
      expect(modalRoot.querySelectorAll('[data-testid^="seat-slot-focus-"]')).toHaveLength(3);
      // Tap seated Vesper -> TRUE DESELECT vacates Seat 2 into Empty without touching Seat 1 (barnaby) or Seat 3 (rocco)!
      modalRoot.querySelector<HTMLButtonElement>('[data-testid="partner-card-vesper"]')!.click();
      expect(modalRoot.querySelector('[data-testid="seat-slot-1"]')?.getAttribute('data-seat-empty')).toBe('1');
      expect(modalRoot.querySelector('[data-testid="seat-slot-0"]')?.getAttribute('data-seat-mascot')).toBe('barnaby');
      expect(modalRoot.querySelector('[data-testid="seat-slot-2"]')?.getAttribute('data-seat-mascot')).toBe('rocco');
      // Tap unseated Hector ('bramwell') -> fills the exact vacated Seat 2 cleanly, leaving barnaby in Seat 1!
      modalRoot.querySelector<HTMLButtonElement>('[data-testid="partner-card-bramwell"]')!.click();
      expect(cfg.opponents[0]).toBe('barnaby');
      expect(cfg.opponents[1]).toBe('bramwell');
      expect(cfg.opponents[2]).toBe('rocco');
      expect(cfg.opponents.slice(0, 3)).not.toContain('mochi');

      // 3. Inline Record Deck preserves Now Playing SR contract + paired transport header + 5-slot toggle bar (Mute, Chimes, Crowd, Radio/Loop, Own Music) + 14-station strip
      renderParlorFolioModal(modalRoot, 'audio', baseCtx);
      expect(modalRoot.querySelector('.hairline-jukebox-head')).not.toBeNull();
      expect(modalRoot.querySelector('[data-testid="jukebox-now-playing"]')?.textContent).toContain(
        `Now Playing: Record 1 of ${MUSIC_TRACKS.length} — ${MUSIC_TRACKS[0].title}`,
      );
      expect(modalRoot.querySelectorAll('.hairline-jukebox-toggles button')).toHaveLength(5);
      expect(modalRoot.querySelector('[data-testid="toggle-music-loop"]')).not.toBeNull();
      expect(modalRoot.querySelector('[data-testid="toggle-studio-crowd"]')).not.toBeNull();
      expect(modalRoot.querySelectorAll('[data-testid^="settings-track-"]').length).toBe(MUSIC_TRACKS.length);

      // 4. [BUG-051] Background deck thumbnail cache pre-warms & retains all 10 collector decks (tuck + back + atlas_52_hd)
      warmDeckThumbsInBackground(true);
      expect(getWarmDeckThumbCacheSize()).toBeGreaterThanOrEqual(30);

      // 5. [BUG-055b] Hearts Launch Plaque updates live hint when `Q♠ Breaks: On` is toggled
      cfg = { ...cfg, gameId: 'hearts', variantId: 'classic' };
      save.profile.houseRules = { ...save.profile.houseRules, heartsQueenBreaks: true };
      renderParlorFolioModal(modalRoot, 'games_setup', baseCtx);
      expect(modalRoot.querySelector('[data-testid="folio-variant-hint"]')?.textContent).toContain(
        'Q♠ also breaks Hearts',
      );

      // 6. Wave 3 craft: Compact zero-void Decks Custom Photo card + Suit Ink visual swatches
      renderParlorFolioModal(modalRoot, 'decks', baseCtx);
      expect(modalRoot.querySelector('.deck-strip-item__custom-badge')).not.toBeNull();
      expect(modalRoot.querySelectorAll('.deck-strip-item--custom .deck-strip-item__title')).toHaveLength(0);
      expect(modalRoot.querySelector('[data-testid="decks-suit-4color"] .suit-swatch--cobalt')).not.toBeNull();
      expect(modalRoot.querySelector('[data-testid="decks-suit-4color"] .suit-swatch--emerald')).not.toBeNull();
    } finally {
      modalRoot.remove();
    }
  });

  it('Phase 1 Poker & Blackjack expansion: 8-game Start Screen nudges, 6-Max & Solo-4P Launch Plaques, Illustrated Rulebooks, 30-Trophy filters & zero-box CSS contract', async () => {
    const startRoot = document.createElement('div');
    const modalRoot = document.createElement('div');
    document.body.appendChild(startRoot);
    document.body.appendChild(modalRoot);
    const quickDealt: string[] = [];

    try {
      // 1. 8-game Start Screen fan: Hold'em defaults centered (idx 3), ‹ / › nudges step cleanly without triggering quick-deal!
      renderStartScreenHub(
        startRoot,
        {
          worldId: 'pullman_express',
          deckId: 'vegas_jumbo_1974',
          leadPartnerId: 'barnaby',
          dailyStreak: 2,
          featuredGameId: 'poker_holdem',
        },
        {
          onSelectGame: () => {},
          onQuickDeal: (gid) => quickDealt.push(gid),
          onOpenFolio: () => {},
        },
      );
      const fan = startRoot.querySelector<HTMLElement>('[data-testid="start-game-fan"]')!;
      expect(fan.dataset.activeIndex).toBe('3');
      expect(startRoot.querySelectorAll('.s4-game-slot')).toHaveLength(8);
      expect(startRoot.querySelector('[data-testid="start-play-cta-label"]')?.textContent).toMatch(/Hold['’]em/);
      const nextBtn = startRoot.querySelector<HTMLButtonElement>('[data-testid="start-fan-next"]')!;
      const prevBtn = startRoot.querySelector<HTMLButtonElement>('[data-testid="start-fan-prev"]')!;
      nextBtn.click();
      expect(fan.dataset.activeIndex).toBe('4'); // blackjack
      expect(startRoot.querySelector('[data-testid="start-play-cta-label"]')?.textContent).toContain('Blackjack');
      expect(quickDealt).toHaveLength(0);
      prevBtn.click();
      prevBtn.click();
      expect(fan.dataset.activeIndex).toBe('2'); // go_fish
      expect(startRoot.querySelector('[data-testid="start-play-cta-label"]')?.textContent).toContain('Go Fish');
      expect(quickDealt).toHaveLength(0);

      // 2. Texas Hold'em Launch Plaque (2P..6P 6-Max + 3 variants) + Rulebook + 3 trophies
      const save = createDefaultSaveState();
      let cfg = {
        gameId: 'poker_holdem' as const,
        variantId: 'no_limit_club',
        playerCount: 6 as 1 | 2 | 3 | 4 | 5 | 6,
        opponents: ['barnaby', 'vesper', 'rocco', 'bramwell', 'mochi'] as ClubTableConfig['opponents'],
        difficulty: 'club' as const,
        targetMode: 'classic' as const,
        worldId: 'pullman_express' as const,
        deckId: 'vegas_jumbo_1974' as const,
      };
      const stubAudio = {
        play: () => Promise.resolve(),
        getState: () => ({
          masterVolume: 0.78,
          musicVolume: 0.56,
          sfxVolume: 0.84,
          ambienceVolume: 0.42,
          voVolume: 0.85,
          muted: false,
          currentTrackIndex: 0,
          currentTrack: MUSIC_TRACKS[0],
          isMusicPaused: false,
          isMasterMuted: false,
        }),
      } as never;
      const ctx = {
        getConfig: () => cfg,
        getSave: () => save,
        audioEngine: stubAudio,
        onUpdateConfig: (patch: Partial<ClubTableConfig>) => {
          cfg = { ...cfg, ...patch } as typeof cfg;
        },
        onUpdateProfile: () => {},
        onUpdateAudio: () => {},
        onCustomCardBackChanged: () => {},
        onDealGame: () => {},
        onReturnLobby: () => {},
        onClose: () => {},
      };

      renderParlorFolioModal(modalRoot, 'games_setup', ctx);
      expect(modalRoot.querySelectorAll('[data-pick-seats]')).toHaveLength(5); // 2P..6P
      expect(modalRoot.querySelector('[data-pick-variant="no_limit_club"]')).not.toBeNull();
      expect(modalRoot.querySelector('[data-pick-variant="turbo_blinds"]')).not.toBeNull();
      expect(modalRoot.querySelector('[data-pick-variant="heads_up_duel"]')).not.toBeNull();

      renderParlorFolioModal(modalRoot, 'rules', ctx);
      expect(modalRoot.querySelector('.rulebook-hero__title')?.textContent).toContain('Hold');
      expect(modalRoot.querySelectorAll('.rulebook-section')).toHaveLength(6);
      expect(modalRoot.querySelectorAll('.rulebook-diagram__step')).toHaveLength(3);

      renderParlorFolioModal(modalRoot, 'trophies', ctx);
      modalRoot.querySelector<HTMLButtonElement>('[data-testid="trophy-filter-poker_holdem"]')!.click();
      expect(modalRoot.querySelectorAll('.trophy-hairline-item')).toHaveLength(3);
      modalRoot.querySelector<HTMLButtonElement>('[data-testid="trophy-filter-blackjack"]')!.click();
      expect(modalRoot.querySelectorAll('.trophy-hairline-item')).toHaveLength(3);

      // 3. Casino Blackjack Launch Plaque (Solo / 2P / 3P / 4P + 3 variants) + Rulebook
      cfg = {
        ...cfg,
        gameId: 'blackjack' as unknown as typeof cfg.gameId,
        variantId: 'vegas_3_2',
        playerCount: 1,
      };
      renderParlorFolioModal(modalRoot, 'games_setup', ctx);
      const seatBtns = Array.from(modalRoot.querySelectorAll<HTMLButtonElement>('[data-pick-seats]'));
      expect(seatBtns.map((b) => b.dataset.pickSeats)).toEqual(['1', '2', '3', '4']);
      expect(seatBtns[0].textContent?.trim()).toBe('Solo');
      expect(modalRoot.querySelector('[data-pick-variant="vegas_3_2"]')).not.toBeNull();
      expect(modalRoot.querySelector('[data-pick-variant="single_deck"]')).not.toBeNull();
      expect(modalRoot.querySelector('[data-pick-variant="high_roller_6deck"]')).not.toBeNull();

      renderParlorFolioModal(modalRoot, 'rules', ctx);
      expect(modalRoot.querySelector('.rulebook-hero__title')?.textContent).toBe('Blackjack');
      expect(modalRoot.querySelectorAll('.rulebook-section')).toHaveLength(6);
      expect(modalRoot.querySelectorAll('.rulebook-diagram__step')).toHaveLength(3);

      // 4. Zero-box Poker & Blackjack CSS contract verification (zero native range inputs, zero scaleX!)
      const fs = await import('node:fs');
      const path = await import('node:path');
      const appCss = fs.readFileSync(path.resolve(process.cwd(), 'src/styles/app.css'), 'utf8');
      for (const cls of [
        '.poker-action-dock',
        '.poker-bet-drawer',
        '.poker-bet-scrub',
        '.poker-pot-pill',
        '.poker-dealer-btn',
        '.poker-squeeze-hint',
        '.bj-wager-dock',
        '.bj-action-dock',
        '.bj-chip-btn--5',
        '.bj-chip-btn--500',
        '.bj-hand-total--blackjack',
        '.bj-hand-total--active-split',
        '.poker-hand-rank-pill',
        '.poker-hand-rank-pill--monster',
        '.poker-hand-rank-pill.is-upgraded',
        '.bc-equity-strip',
        '.bc-equity-strip__pivot',
        '.poker-seat-badge',
        '.poker-seat-action-tag--allin',
        '.poker-seat-tell-tag',
        '.poker-staredown-btn',
        '.poker-fold-skip-bar',
        '.poker-skip-btn',
        '.poker-rabbit-btn',
        '.poker-sweat-whisper',
        '.bj-peel-whisper',
        '.bj-btn--rebet-deal',
        '.bj-sidebet-toggle',
        '.bj-insurance-bar',
        '.bj-dealer-bust-banner',
        '.bj-sidebet-win-burst',
        '.bj-cut-card-whisper',
        '.bj-btn--double.is-hard-eleven',
        '.poker-flash-bluff-btn',
        '.poker-rabbit-hunt-btn',
        '.poker-skip-hand-btn',
        '.seat-medallion.is-staredown-armed',
        '.seat-medallion.is-tilted',
        '.poker-showdown-vs',
        '.table-heat-badge',
        '.trophy-filter-nudge',
      ]) {
        expect(appCss).toContain(cls);
      }
      expect(appCss).not.toContain('input[type="range"]');
      expect(appCss).not.toContain('scaleX(');

      // 5. Rival Read Dossier inline caught-tell badge inside Rivals carousel (zero modal popup!)
      const saveWithTell = createDefaultSaveState() as ReturnType<typeof createDefaultSaveState> & {
        rivalReadDossier?: Record<string, Array<{ tellType: string; summary: string; verifiedCount: number }>>;
      };
      saveWithTell.rivalReadDossier = {
        barnaby: [{ tellType: 'double_blink', summary: 'Double-blinks on missed River draws', verifiedCount: 2 }],
      };
      renderParlorFolioModal(modalRoot, 'partners', {
        ...ctx,
        getSave: () => saveWithTell,
      });
      const tellBadge = modalRoot.querySelector<HTMLElement>('[data-testid="rival-tell-barnaby"]');
      expect(tellBadge).not.toBeNull();
      expect(tellBadge?.textContent).toContain('Double-blinks on missed River draws');
      expect(tellBadge?.textContent).toContain('×2');
    } finally {
      startRoot.remove();
      modalRoot.remove();
    }
  });

  it('North Star Vertical Slice #1: Showdown cash-game crimson/emerald delta colors, Winning Cards strip, Settings Table Pace (Broadcast default), tokens.css material contract & 480px mobile portrait breakpoints', async () => {
    const modalRoot = document.createElement('div');
    document.body.appendChild(modalRoot);
    const fakeAudio = {
      play: vi.fn(async () => {}),
      getActiveTrack: () => MUSIC_TRACKS[0],
      getTrackIndex: () => 0,
      getTrackCount: () => MUSIC_TRACKS.length,
      isMusicPaused: () => false,
      isShuffleEnabled: () => false,
      toggleMusicPause: vi.fn(),
      toggleShuffle: vi.fn(),
      nextTrack: vi.fn(),
      prevTrack: vi.fn(),
      getSnapshot: () => ({
        settings: {
          musicVolume: 0.45,
          sfxVolume: 0.72,
          voiceVolume: 0.65,
          voiceEnabled: true,
          voiceChatter: 'lively',
          muted: false,
          currentTrackIndex: 0,
          shuffleTracks: false,
        },
        currentTrack: MUSIC_TRACKS[0],
        isMusicPaused: false,
      }),
    } as unknown as Parameters<typeof renderParlorFolioModal>[2]['audioEngine'];

    try {
      // 1. [BUG-NS-SHOWDOWN-DELTA-COLOR] Poker Showdown colors `-$50` crimson (`.is-penalty`) and `+$375` emerald (`.is-clean`),
      //    and renders the physical Winning Cards strip (`[data-testid="showdown-winning-cards"]`)!
      renderPostHandParchmentLedger(
        modalRoot,
        {
          gameId: 'poker_holdem',
          gameTitle: "Texas Hold'em",
          isMatchOver: false,
          winnerId: 'cpu-east',
          winnerName: 'Glimmer',
          headline: 'Glimmer wins $375',
          subheadline: 'Two Pair (Kings & Nines)',
          undosUsed: 0,
          handOutcome: {
            heroOutcome: 'loss',
            winnerName: 'Glimmer',
            headline: 'GLIMMER WINS $375',
            reasonLine: 'Two Pair (Kings & Nines)',
            heroDeltaLabel: '-$50',
            winningCards: [
              { id: 'spades-13', suit: 'spades', rank: 13 },
              { id: 'hearts-13', suit: 'hearts', rank: 13 },
            ],
            holdUntilPlayerTap: true,
          },
          standings: [
            { playerId: 'cpu-east', name: 'Glimmer', score: 1375, deltaText: '+$375', detail: 'Two Pair', isWinner: true },
            { playerId: 'human', name: 'You', score: 950, deltaText: '-$50', detail: 'Folded', isWinner: false },
            { playerId: 'cpu-west', name: 'Cleo', score: 1000, deltaText: '$0', detail: 'Checked', isWinner: false },
          ],
          highlights: [{ label: 'Pot', value: '$375' }],
          recentPlays: [],
        },
        {
          onNextHand: () => {},
          onRematch: () => {},
          onReturnLobby: () => {},
          onOpenRules: () => {},
          onInspectTable: () => {},
        },
      );
      const deltas = Array.from(modalRoot.querySelectorAll<HTMLElement>('.showdown-standing-row__delta'));
      expect(deltas).toHaveLength(3);
      expect(deltas[0].classList.contains('is-clean')).toBe(true);
      expect(deltas[0].classList.contains('is-penalty')).toBe(false);
      expect(deltas[1].classList.contains('is-penalty')).toBe(true);
      expect(deltas[1].classList.contains('is-clean')).toBe(false);
      expect(deltas[2].classList.contains('is-penalty')).toBe(false);
      expect(deltas[2].classList.contains('is-clean')).toBe(false);
      expect(modalRoot.querySelectorAll('[data-testid="showdown-winning-cards"] .ceremony-mini-card')).toHaveLength(2);

      // 2. Settings exposes `Table Pace` (`Relaxed` / `Broadcast` [Default] / `Fast`) synced 1:1 with SaveStore
      const save = createDefaultSaveState();
      renderParlorFolioModal(modalRoot, 'settings', {
        getConfig: () => ({
          gameId: 'poker_holdem',
          variantId: 'nl_holdem_6max',
          playerCount: 6,
          opponents: ['barnaby', 'vesper', 'clover', 'hank', 'glimmer'],
          difficulty: 'club',
          targetMode: 'classic',
          worldId: 'aquarium_slate',
          deckId: 'hoyle_heritage',
        }),
        getSave: () => save,
        audioEngine: fakeAudio,
        inActiveMatch: false,
        onUpdateConfig: () => {},
        onUpdateProfile: () => {},
        onUpdateAudio: () => {},
        onCustomCardBackChanged: () => {},
        onDealGame: () => {},
        onReturnLobby: () => {},
        onClose: () => {},
      });
      expect(modalRoot.querySelector('[data-testid="folio-pace-relaxed"]')).not.toBeNull();
      const bcBtn = modalRoot.querySelector<HTMLButtonElement>('[data-testid="folio-pace-normal"][data-table-pace="broadcast"]');
      expect(bcBtn).not.toBeNull();
      expect(bcBtn?.textContent).toBe('Broadcast');
      expect(bcBtn?.getAttribute('aria-pressed')).toBe('true');
      expect(modalRoot.querySelector('[data-testid="folio-pace-fast"]')).not.toBeNull();

      // 3. Canonical North Star tokens.css & widened 480px Pixel Pro XL mobile portrait CSS breakpoints
      const fs = await import('node:fs');
      const path = await import('node:path');
      const tokensCss = fs.readFileSync(path.resolve(process.cwd(), 'src/styles/tokens.css'), 'utf8');
      for (const tok of ['--brass-border', '--enamel-navy-solid', '--jewel-emerald-bg', '--tv-live-red']) {
        expect(tokensCss).toContain(tok);
      }
      const appCss = fs.readFileSync(path.resolve(process.cwd(), 'src/styles/app.css'), 'utf8');
      expect(appCss).toContain('max-width: 480px');
      expect(appCss).not.toContain('max-width: 439px');
      expect(appCss).not.toContain('max-width: 440px');
    } finally {
      modalRoot.remove();
    }
  });

  it('Q28: guarantees 100% reachability of all 30 Collector Trophies across all 8 games (including 6-Max Hold’em sweep -> poker_hero_call)', () => {
    // 1. Sweeping a 6-Max Hold'em table MUST unlock poker_hero_call ("or sweep a 6-Max Hold’em table"), poker_stone_bluff, and three_player_champ
    const sixMax = recordUniversalMatchCompletion('poker_holdem', true, 6, { isMatchOver: true });
    expect(sixMax.newlyUnlockedAchievements).toEqual(
      expect.arrayContaining(['poker_hero_call', 'poker_stone_bluff', 'three_player_champ']),
    );

    // 2. Exhaustive 30/30 trophy reachability check: every catalog achievement has a live unlock trigger in evaluateSaveUnlocks
    const maxed = createDefaultSaveState();
    const today = getLocalDateKey();
    for (const offset of [-2, -1, 0]) {
      const k = shiftDateKey(today, offset);
      maxed.dailyHistory[k] = {
        dateKey: k,
        seed: 1 + offset,
        gameId: 'poker_holdem',
        completed: true,
        score: 100,
        accuracyPct: 100,
        undosUsed: 0,
      };
    }
    maxed.dailyStreak = 3;
    maxed.stats.bestWinStreak = 3;
    maxed.stats.hooksWon = 3;
    maxed.stats.cleanOuts = 1;
    maxed.stats.gamesWonByGame = {
      go_fish: 1,
      classic_war: 1,
      crazy_eights: 1,
      old_maid: 1,
      gin_rummy: 1,
      hearts: 1,
      poker_holdem: 1,
      blackjack: 1,
    };
    const res = evaluateSaveUnlocks(maxed, {
      completedGoFishHand: true,
      fishedWishThisHand: true,
      wonThreePlayerMatch: true,
      wonMultiplayerMatch: true,
      wonSixMaxPokerMatch: true,
      milestones: {
        warDoubleWarWon: true,
        warRoyalHeist: true,
        crazyDrawDeflected: true,
        crazyWildCloser: true,
        oldMaidTellRead: true,
        oldMaidFinalStandOffWon: true,
        ginPureGin: true,
        ginUndercut: true,
        heartsJackDiamonds: true,
        heartsShotMoon: true,
        pokerMonsterHand: true,
        pokerBluffWon: true,
        pokerHeroCall: true,
        blackjackNatural21: true,
        blackjackDoubleWin: true,
        blackjackSplitSweep: true,
      },
    });
    const catalogIds = ACHIEVEMENTS_CATALOG.map((a) => a.id);
    expect(catalogIds).toHaveLength(30);
    for (const id of catalogIds) {
      expect(res.save.unlockedAchievementIds, `Unreachable trophy: ${id}`).toContain(id);
    }
    const collectorIds = COLLECTOR_UNLOCKS_CATALOG.map((c) => c.id);
    expect(collectorIds.length).toBeGreaterThanOrEqual(8);
  });

  it('persists head_turn_pov as a first-class CameraMode & CameraViewMode with clean bidirectional sync and legacy migration', () => {
    const fresh = loadSaveState();
    expect(getCameraMode(fresh)).toBe('eye_level');
    expect(getCameraViewMode(fresh)).toBe('tv_broadcast');

    // 1. Direct updateCameraViewMode('head_turn_pov') persists across reload
    updateCameraViewMode('head_turn_pov');
    const reloaded = loadSaveState();
    expect(reloaded.profile.cameraMode).toBe('head_turn_pov');
    expect(reloaded.profile.cameraViewMode).toBe('head_turn_pov');
    expect(getCameraMode(reloaded)).toBe('head_turn_pov');
    expect(getCameraViewMode(reloaded)).toBe('head_turn_pov');
    expect(resolveCameraViewMode(reloaded.profile.cameraMode, reloaded.profile.cameraIntensity)).toBe('head_turn_pov');

    // 2. Switching to classic_seated -> steady + eye_level, then back to head_turn_pov restores non-steady intensity
    updateCameraViewMode('classic_seated');
    expect(getCameraViewMode()).toBe('classic_seated');
    expect(getCameraIntensity()).toBe('steady');
    expect(getCameraMode()).toBe('eye_level');

    updateSaveProfile({ cameraMode: 'head_turn_pov' });
    expect(getCameraMode()).toBe('head_turn_pov');
    expect(getCameraViewMode()).toBe('head_turn_pov');
    expect(getCameraIntensity()).toBe('balanced');

    // 3. Switching to overhead syncs cameraMode='topdown' & cameraViewMode='overhead'
    updateGameplayOptions({ cameraViewMode: 'overhead' });
    expect(getCameraMode()).toBe('topdown');
    expect(getCameraViewMode()).toBe('overhead');

    // 4. Bare profile write with cameraMode='head_turn_pov' preserves head_turn_pov without stale cameraViewMode override
    const cur = loadSaveState();
    writeSaveState({
      schemaVersion: 1,
      profile: {
        playerName: cur.profile.playerName,
        handedness: cur.profile.handedness,
        cameraMode: 'head_turn_pov',
        qualityTier: cur.profile.qualityTier,
        jumboIndex: cur.profile.jumboIndex,
        autoPond: cur.profile.autoPond,
      },
      audio: { ...cur.audio },
      stats: { ...cur.stats },
      unlockedAchievementIds: [...cur.unlockedAchievementIds],
      unlockedCollectorIds: [...cur.unlockedCollectorIds],
      dailyHistory: { ...cur.dailyHistory },
      dailyStreak: cur.dailyStreak,
    });
    expect(getCameraMode()).toBe('head_turn_pov');
    expect(getCameraViewMode()).toBe('head_turn_pov');

    // 5. Migration from cameraViewMode-only or legacy values & helpers
    expect(migrateSaveState({ profile: { cameraViewMode: 'head_turn_pov' } }).profile.cameraMode).toBe('head_turn_pov');
    expect(normalizeCameraMode('head_turn_pov')).toBe('head_turn_pov');
    expect(normalizeCameraMode('bogus')).toBe('eye_level');
    expect(normalizeCameraViewMode('head_turn_pov')).toBe('head_turn_pov');
    expect(normalizeCameraViewMode('topdown')).toBe('overhead');
    expect(cameraViewModeToProfilePatch('head_turn_pov', 'cinema')).toEqual({
      cameraMode: 'head_turn_pov',
      cameraViewMode: 'head_turn_pov',
      cameraIntensity: 'cinema',
    });

    // 6. Settings UI (`ParlorFolios`) exposes POV button, emits head_turn_pov patch on click, and shows 1-line POV subtitle
    const host = document.createElement('div');
    document.body.appendChild(host);
    try {
      const profilePatches: Array<Record<string, unknown>> = [];
      const optPatches: Array<Record<string, unknown>> = [];
      const save = {
        ...loadSaveState(),
        profile: {
          ...loadSaveState().profile,
          cameraMode: 'head_turn_pov' as const,
          cameraViewMode: 'head_turn_pov' as const,
        },
      };
      const fakeAudio = {
        play: vi.fn(async () => {}),
        getActiveTrack: () => MUSIC_TRACKS[0],
        getTrackIndex: () => 0,
        getTrackCount: () => MUSIC_TRACKS.length,
        isMusicPaused: () => false,
        isShuffleEnabled: () => false,
        toggleMusicPause: vi.fn(),
        toggleShuffle: vi.fn(),
        nextTrack: vi.fn(),
        prevTrack: vi.fn(),
        selectTrack: vi.fn(),
        getSnapshot: () => ({
          settings: {
            ...save.audio,
            currentTrackIndex: 0,
          },
          activeTrack: MUSIC_TRACKS[0],
          currentTrack: MUSIC_TRACKS[0],
          isPaused: false,
          isShuffle: false,
        }),
      } as unknown as Parameters<typeof renderParlorFolioModal>[2]['audioEngine'];
      renderParlorFolioModal(host, 'settings', {
        getConfig: () => ({
          gameId: 'poker_holdem',
          variantId: 'nl_holdem',
          playerCount: 2,
          opponents: ['barnaby'],
          difficulty: 'club',
          targetMode: 'standard',
          worldId: 'aquarium_slate',
          deckId: 'hoyle_heritage',
          jumboIndex: true,
          autoPond: true,
        }),
        getSave: () => save,
        audioEngine: fakeAudio,
        inActiveMatch: false,
        onUpdateConfig: () => {},
        onUpdateProfile: (p) => profilePatches.push(p as Record<string, unknown>),
        onUpdateAudio: () => {},
        onUpdateGameplayOptions: (p) => optPatches.push(p as Record<string, unknown>),
        onCustomCardBackChanged: () => {},
        onDealGame: () => {},
        onLaunchDailyChallenge: () => {},
        onClose: () => {},
      });
      const povBtn = host.querySelector<HTMLButtonElement>('[data-testid="folio-camera-head_turn_pov"]');
      expect(povBtn).toBeTruthy();
      expect(povBtn?.classList.contains('is-selected')).toBe(true);
      expect(povBtn?.getAttribute('aria-pressed')).toBe('true');
      expect(host.querySelector('[data-testid="folio-camera-pov-note"]')?.textContent).toContain(
        'Seated human POV',
      );
      povBtn?.click();
      expect(profilePatches[0]?.cameraMode).toBe('head_turn_pov');
      expect(profilePatches[0]?.cameraViewMode).toBe('head_turn_pov');
      // Stage 4 Anti-Slop Lock: 100% ZERO `Voices` or `Banter` controls in Settings!
      expect(host.querySelector('[data-voice-chatter]')).toBeNull();
      expect(host.querySelector('[data-settings-row="voice-chatter"]')).toBeNull();
      expect(host.querySelector('[data-pick-banter]')).toBeNull();
      expect(host.querySelector('[data-testid="folio-hints-on"]')).toBeTruthy();
      expect(optPatches[0]?.cameraViewMode).toBe('head_turn_pov');
    } finally {
      host.remove();
    }
  });

  it('persists Wave 4.5 BroadcastStyleId (default auto + 4 televised styles + invalid normalization + bare writeSaveState backfill)', () => {
    const fresh = createDefaultSaveState();
    expect(getBroadcastStyle(fresh)).toBe('auto');
    expect(normalizeBroadcastStyle('bogus_tv_theme')).toBe('auto');

    for (const style of [
      'championship_wsop',
      'grand_slam_invitational',
      'studio_showtime',
      'late_night_cinema',
      'auto',
    ] as const) {
      const saved = setBroadcastStyle(style);
      expect(saved.profile.broadcastStyle).toBe(style);
      expect(getBroadcastStyle(loadSaveState())).toBe(style);
    }

    setBroadcastStyle('studio_showtime');
    const bare = loadSaveState();
    const withoutStyle = {
      ...bare,
      profile: {
        ...bare.profile,
        broadcastStyle: undefined as unknown as typeof bare.profile.broadcastStyle,
      },
    };
    const preserved = writeSaveState(withoutStyle);
    expect(preserved.profile.broadcastStyle).toBe('studio_showtime');
  });

  it('Stage 4.7 Settings renders 5-way TV Style switcher, Genre Jukebox label, and fires 160 kbps Audio foley instead of flat ui_click', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    try {
      const save = createDefaultSaveState();
      const setBroadcastStyleSpy = vi.fn();
      const playIdentSpy = vi.fn().mockResolvedValue(undefined);
      const playWipeSpy = vi.fn().mockResolvedValue(undefined);
      const playFoleySpy = vi.fn().mockResolvedValue(undefined);
      const playUiClickSpy = vi.fn().mockResolvedValue(undefined);
      const profilePatches: Array<Record<string, unknown>> = [];
      const fakeAudio = {
        play: playUiClickSpy,
        playMenuUiFoley: playFoleySpy,
        setBroadcastStyle: setBroadcastStyleSpy,
        playBroadcastChannelIdent: playIdentSpy,
        playBroadcastWipe: playWipeSpy,
        isStudioCrowdEnabled: () => true,
        setStudioCrowdEnabled: vi.fn(),
        toggleMasterMuted: vi.fn(),
        toggleMusicPaused: vi.fn(),
        nextTrack: vi.fn(),
        prevTrack: vi.fn(),
        getSettings: () => ({ ...save.audio, currentTrackIndex: 0 }),
        getSnapshot: () => ({
          settings: { ...save.audio, currentTrackIndex: 0 },
          activeTrack: MUSIC_TRACKS[0],
          currentTrack: MUSIC_TRACKS[0],
          isMusicPaused: false,
          isMasterMuted: false,
        }),
      } as unknown as Parameters<typeof renderParlorFolioModal>[2]['audioEngine'];

      renderParlorFolioModal(host, 'settings', {
        getConfig: () => ({
          gameId: 'gin_rummy',
          variantId: 'classic',
          playerCount: 2,
          opponents: ['mochi'],
          difficulty: 'club',
          targetMode: 'standard',
          worldId: 'pullman_express',
          deckId: 'vegas_jumbo_1974',
          jumboIndex: true,
          autoPond: true,
        }),
        getSave: () => save,
        audioEngine: fakeAudio,
        inActiveMatch: false,
        onUpdateConfig: () => {},
        onUpdateProfile: (p) => profilePatches.push(p as Record<string, unknown>),
        onUpdateAudio: () => {},
        onCustomCardBackChanged: () => {},
        onDealGame: () => {},
        onReturnLobby: () => {},
        onClose: () => {},
      });

      // Genre Jukebox badge displays real track genre alongside Side 01 / N
      const genreEl = host.querySelector('[data-testid="jukebox-track-genre"]');
      expect(genreEl?.textContent).toContain(MUSIC_TRACKS[0].genre);

      // All 5 TV Broadcast Style buttons render cleanly and trigger audible channel ident + wipe + saveStore update
      const tvBtns = host.querySelectorAll<HTMLButtonElement>('[data-pick-broadcast-style]');
      expect(tvBtns).toHaveLength(5);
      const noirBtn = host.querySelector<HTMLButtonElement>('[data-pick-broadcast-style="late_night_cinema"]')!;
      noirBtn.click();
      expect(setBroadcastStyleSpy).toHaveBeenCalledWith('late_night_cinema');
      expect(playIdentSpy).toHaveBeenCalledWith('late_night_cinema');
      // [Audio 086ef4f8 Mix Catch] Never smear playBroadcastWipe at 0ms over the network ident bumper on Settings tap
      expect(playWipeSpy).not.toHaveBeenCalled();
      expect(document.body.dataset.broadcastStyle).toBe('late_night_cinema');
      expect(profilePatches.some((p) => p.broadcastStyle === 'late_night_cinema')).toBe(true);

      // Next track & toggle controls fire playMenuUiFoley('toggle_snap'), ZERO flat ui_click!
      host.querySelector<HTMLButtonElement>('[data-testid="next-record-btn"]')?.click();
      host.querySelector<HTMLButtonElement>('[data-testid="toggle-partner-chimes"]')?.click();
      expect(playFoleySpy).toHaveBeenCalledWith('toggle_snap');
      expect(playUiClickSpy).not.toHaveBeenCalledWith('ui_click');
    } finally {
      delete document.body.dataset.broadcastStyle;
      host.remove();
    }
  });

  it('Stage 5 AAA UX Lock: #2 Unified Match Setup Desk, #9 Explicit Seat 1..5 True Deselect & Randomize, #3 Club Career Folio & Start Career Pill, and #4 Settings 14-Station Strip & Radio/Loop Toggle', () => {
    const startHost = document.createElement('div');
    const modalHost = document.createElement('div');
    document.body.appendChild(startHost);
    document.body.appendChild(modalHost);

    try {
      // 1. Start Screen Hub: Career pill renders bankroll + opens 'career' tab, and first tap on any game card opens Unified Match Setup
      const openedTabs: string[] = [];
      const selectedGames: string[] = [];
      renderStartScreenHub(
        startHost,
        {
          worldId: 'aquarium_slate',
          deckId: 'vegas_jumbo_1974',
          leadPartnerId: 'barnaby',
          dailyStreak: 2,
        },
        {
          onSelectGame: (gid) => selectedGames.push(gid),
          onOpenFolio: (tab) => openedTabs.push(tab),
        },
      );
      const careerPill = startHost.querySelector<HTMLButtonElement>('[data-testid="start-career-pill"]');
      expect(careerPill).not.toBeNull();
      expect(careerPill!.textContent).toContain('$');
      careerPill!.click();
      expect(openedTabs).toContain('career');

      // First click on non-featured game card immediately invokes onSelectGame -> opens Unified Match Setup Desk
      startHost.querySelector<HTMLButtonElement>('[data-testid="lobby-game-hearts"]')!.click();
      expect(selectedGames).toContain('hearts');

      // 2. Unified Match Setup Desk (#2) + Explicit 5-Seat Slots & True Tap-to-Deselect (#9)
      const save = createDefaultSaveState();
      let cfg: ClubTableConfig = {
        gameId: 'poker_holdem',
        variantId: 'nl_holdem_6max',
        playerCount: 6,
        opponents: ['bramwell', 'vesper', 'barnaby', 'mochi', 'camille'],
        difficulty: 'club',
        targetMode: 'standard',
        worldId: 'aquarium_slate',
        deckId: 'vegas_jumbo_1974',
        jumboIndex: true,
        autoPond: true,
      };
      const selectTrackSpy = vi.fn();
      const setLoopModeSpy = vi.fn();
      let loopMode: 'radio' | 'loop_one' = 'radio';
      const fakeAudio = {
        playUiClick: vi.fn(),
        playMenuUiFoley: vi.fn(),
        playBroadcastStyleIdent: vi.fn(),
        setBroadcastStyle: vi.fn(),
        isStudioCrowdEnabled: () => true,
        setStudioCrowdEnabled: vi.fn(),
        toggleMasterMuted: vi.fn(),
        toggleMusicPaused: vi.fn(),
        nextTrack: vi.fn(),
        prevTrack: vi.fn(),
        selectTrack: selectTrackSpy,
        getTrackList: () => MUSIC_TRACKS,
        getMusicLoopMode: () => loopMode,
        setMusicLoopMode: (m: 'radio' | 'loop_one') => {
          loopMode = m;
          setLoopModeSpy(m);
        },
        getSettings: () => ({ ...save.audio, currentTrackIndex: 0 }),
        getSnapshot: () => ({
          settings: { ...save.audio, currentTrackIndex: 0 },
          currentTrack: MUSIC_TRACKS[0],
          tracks: MUSIC_TRACKS,
          musicLoopMode: loopMode,
          isMusicPaused: false,
          isMasterMuted: false,
        }),
      } as unknown as Parameters<typeof renderParlorFolioModal>[2]['audioEngine'];

      const folioCtx: Parameters<typeof renderParlorFolioModal>[2] = {
        getConfig: () => cfg,
        getSave: () => save,
        audioEngine: fakeAudio,
        inActiveMatch: false,
        onUpdateConfig: (patch) => {
          cfg = { ...cfg, ...patch };
        },
        onUpdateProfile: () => {},
        onUpdateAudio: () => {},
        onCustomCardBackChanged: () => {},
        onDealGame: () => {},
        onReturnLobby: () => {},
        onClose: () => {},
      };

      renderPregameSetupModal(modalHost, folioCtx);
      // All 5 setup choices present on one unified desk
      expect(modalHost.querySelector('[data-testid="setup-rivals-section"]')).not.toBeNull();
      expect(modalHost.querySelector('[data-testid="setup-venues-section"]')).not.toBeNull();
      expect(modalHost.querySelector('[data-testid="setup-decks-section"]')).not.toBeNull();
      expect(modalHost.querySelectorAll('[data-testid^="seat-slot-focus-"]')).toHaveLength(5);

      // Click `×` on Seat 2 (vesper) -> vacates ONLY Seat 2 while preserving all other 4 seats!
      modalHost.querySelector<HTMLButtonElement>('[data-testid="seat-slot-clear-1"]')!.click();
      expect(modalHost.querySelector('[data-testid="seat-slot-1"]')?.getAttribute('data-seat-empty')).toBe('1');
      expect(modalHost.querySelector('[data-testid="seat-slot-0"]')?.getAttribute('data-seat-mascot')).toBe('bramwell');
      expect(modalHost.querySelector('[data-testid="seat-slot-4"]')?.getAttribute('data-seat-mascot')).toBe('camille');

      // Pick unseated Rocco -> lands cleanly into vacated Seat 2!
      modalHost.querySelector<HTMLButtonElement>('[data-testid="setup-rival-rocco"]')!.click();
      expect(modalHost.querySelector('[data-testid="seat-slot-1"]')?.getAttribute('data-seat-mascot')).toBe('rocco');
      expect(cfg.opponents).toHaveLength(5);
      expect(cfg.opponents[1]).toBe('rocco');

      // Randomize keeps 5 distinct seated rivals
      modalHost.querySelector<HTMLButtonElement>('[data-testid="setup-randomize-seats"]')!.click();
      expect(new Set(cfg.opponents).size).toBe(5);

      // Location & Deck pickers update live config directly inside Unified Setup + zero-ellipsis short names!
      expect(modalHost.querySelector('[data-testid="setup-world-aquarium_slate"] .setup-venue-chip__name')?.textContent).toBe('Aquarium');
      expect(modalHost.querySelector('[data-testid="setup-world-conservatory_hearth"] .setup-venue-chip__name')?.textContent).toBe('Conservatory');
      expect(modalHost.querySelector('[data-testid="setup-world-velvet_club"] .setup-venue-chip__name')?.textContent).toBe('Velvet Club');
      modalHost.querySelector<HTMLButtonElement>('[data-testid="setup-world-pullman_express"]')!.click();
      expect(cfg.worldId).toBe('pullman_express');
      modalHost.querySelector<HTMLButtonElement>('[data-testid="setup-deck-hoyle_heritage"]')!.click();
      expect(cfg.deckId).toBe('hoyle_heritage');

      // 3. Club Career Folio (#3 + Superstar Pillar 3 Boss Trophies & 10/10 Eager Avatar Portraits!)
      save.career = {
        ...(save.career ?? ({} as NonNullable<typeof save.career>)),
        defeatedVenueBosses: ['park_bench', 'kitchen_morning'],
        hotStreakCount: 3,
        hotStreakMultiplier: 2,
      } as typeof save.career;
      renderParlorFolioModal(modalHost, 'career', folioCtx);
      expect(modalHost.querySelector('[data-testid="daily-subtab-career"]')?.classList.contains('is-selected')).toBe(true);
      expect(modalHost.querySelector('[data-testid="career-folio-panel"]')).not.toBeNull();
      expect(modalHost.querySelector('[data-testid="career-bankroll"]')?.textContent).toContain('$');
      expect(modalHost.querySelectorAll('[data-testid="career-tour-stops"] .career-tour-stop')).toHaveLength(6);
      expect(modalHost.querySelectorAll('[data-testid="career-tour-stops"] [data-boss-defeated="1"]')).toHaveLength(2);
      expect(modalHost.querySelectorAll('[data-testid^="career-game-"]')).toHaveLength(8);
      expect(modalHost.querySelectorAll('[data-testid^="career-rival-"]')).toHaveLength(10);
      const careerAvatarImgs = Array.from(modalHost.querySelectorAll<HTMLImageElement>('.career-rival-row__avatar'));
      expect(careerAvatarImgs).toHaveLength(10);
      expect(careerAvatarImgs.every((img) => img.getAttribute('loading') === 'eager')).toBe(true);

      // 4. Settings 14-Station Strip + Radio/Loop Toggle (#4)
      renderParlorFolioModal(modalHost, 'settings', folioCtx);
      modalHost.querySelector<HTMLButtonElement>('[data-testid="settings-track-3"]')!.click();
      expect(selectTrackSpy).toHaveBeenCalledWith(3);
      modalHost.querySelector<HTMLButtonElement>('[data-testid="toggle-music-loop"]')!.click();
      expect(setLoopModeSpy).toHaveBeenCalledWith('loop_one');
    } finally {
      startHost.remove();
      modalHost.remove();
    }
  });
});
