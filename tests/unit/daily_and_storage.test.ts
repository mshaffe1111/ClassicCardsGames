// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
        currentTrackIndex: 6,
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
        'trim_parlor_gold',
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
});
