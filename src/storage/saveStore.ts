import { ACHIEVEMENTS_CATALOG, COLLECTOR_UNLOCKS_CATALOG } from '../core/catalog';
import { computeDailyStreak, getLocalDateKey } from '../core/daily';
import type {
  AudioSettings,
  DailyChallengeRecord,
  GameId,
  GameState,
  PostHandAnalysis,
  SaveState,
} from '../core/types';

export const SAVE_STORAGE_KEY = 'the_classics_save_v1';

let memoryFallbackSave: SaveState | null = null;

export function createDefaultSaveState(): SaveState {
  return {
    schemaVersion: 1,
    profile: {
      playerName: 'You',
      handedness: 'right',
      cameraMode: 'seated',
      qualityTier: 'auto',
      jumboIndex: true,
      autoPond: true,
    },
    audio: {
      musicVolume: 0.55,
      ambienceVolume: 0.45,
      sfxVolume: 0.85,
      ownMusicMode: false,
      currentTrackIndex: 0,
    },
    stats: {
      gamesPlayed: 0,
      gamesWon: 0,
      triosLaid: 0,
      booksLaid: 0,
      capsScored: 0,
      hooksAttempted: 0,
      hooksWon: 0,
      cleanOuts: 0,
      bestHandScore: 0,
      bestAccuracyPct: 0,
      winStreak: 0,
      bestWinStreak: 0,
      gamesWonByGame: {},
    },
    unlockedAchievementIds: [],
    unlockedCollectorIds: [],
    dailyHistory: {},
    dailyStreak: 0,
  };
}

function clamp01(val: unknown, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(0, Math.min(1, val));
}

function nonNegInt(val: unknown, fallback: number = 0): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(0, Math.floor(val));
}

export function migrateSaveState(raw: unknown): SaveState {
  const def = createDefaultSaveState();
  if (!raw || typeof raw !== 'object') return def;

  const obj = raw as Record<string, unknown>;
  const rawProfile = (obj.profile && typeof obj.profile === 'object' ? obj.profile : {}) as Record<
    string,
    unknown
  >;
  const rawAudio = (obj.audio && typeof obj.audio === 'object' ? obj.audio : {}) as Record<
    string,
    unknown
  >;
  const rawStats = (obj.stats && typeof obj.stats === 'object' ? obj.stats : {}) as Record<
    string,
    unknown
  >;

  const rawName = typeof rawProfile.playerName === 'string' ? rawProfile.playerName.trim() : '';
  const playerName = rawName.slice(0, 14) || def.profile.playerName;

  const dailyHistory: Record<string, DailyChallengeRecord> = {};
  if (obj.dailyHistory && typeof obj.dailyHistory === 'object') {
    for (const [key, val] of Object.entries(obj.dailyHistory as Record<string, unknown>)) {
      if (val && typeof val === 'object') {
        const rec = val as DailyChallengeRecord;
        if (typeof rec.dateKey === 'string' && rec.config) {
          dailyHistory[key] = {
            dateKey: rec.dateKey,
            seed: Number(rec.seed) || 1,
            config: rec.config,
            completed: Boolean(rec.completed),
            score: nonNegInt(rec.score),
            accuracyPct: Math.max(0, Math.min(100, nonNegInt(rec.accuracyPct))),
            undosUsed: nonNegInt(rec.undosUsed),
          };
        }
      }
    }
  }

  const unlockedCollectorIds = Array.isArray(obj.unlockedCollectorIds)
    ? Array.from(new Set(obj.unlockedCollectorIds.filter((x): x is string => typeof x === 'string')))
    : [];
  const rawTrimId =
    typeof rawProfile.equippedTrimId === 'string' ? rawProfile.equippedTrimId : undefined;
  const validTrimIds = new Set(
    COLLECTOR_UNLOCKS_CATALOG.filter((u) => u.kind === 'deck_trim').map((u) => u.id),
  );
  const equippedTrimId =
    rawTrimId && validTrimIds.has(rawTrimId) && unlockedCollectorIds.includes(rawTrimId)
      ? rawTrimId
      : undefined;

  const gamesWonByGame: Partial<Record<GameId, number>> = {};
  if (rawStats.gamesWonByGame && typeof rawStats.gamesWonByGame === 'object') {
    for (const gid of ['go_fish', 'classic_war', 'crazy_eights', 'old_maid', 'gin_rummy', 'hearts'] as GameId[]) {
      const val = (rawStats.gamesWonByGame as Record<string, unknown>)[gid];
      const count = nonNegInt(val);
      if (count > 0) gamesWonByGame[gid] = count;
    }
  }

  const migrated: SaveState = {
    schemaVersion: 1,
    profile: {
      playerName,
      handedness: rawProfile.handedness === 'left' ? 'left' : 'right',
      cameraMode: rawProfile.cameraMode === 'topdown' ? 'topdown' : 'seated',
      layoutMode:
        rawProfile.layoutMode === 'L1' ||
        rawProfile.layoutMode === 'L2' ||
        rawProfile.layoutMode === 'L3'
          ? rawProfile.layoutMode
          : undefined,
      qualityTier:
        rawProfile.qualityTier === 'high' ||
        rawProfile.qualityTier === 'balanced' ||
        rawProfile.qualityTier === 'battery'
          ? rawProfile.qualityTier
          : 'auto',
      jumboIndex:
        typeof rawProfile.jumboIndex === 'boolean' ? rawProfile.jumboIndex : def.profile.jumboIndex,
      autoPond:
        typeof rawProfile.autoPond === 'boolean' ? rawProfile.autoPond : def.profile.autoPond,
      customCardBackId:
        typeof rawProfile.customCardBackId === 'string' ? rawProfile.customCardBackId : undefined,
      customTableClothId:
        typeof rawProfile.customTableClothId === 'string'
          ? rawProfile.customTableClothId
          : undefined,
      equippedTrimId,
    },
    audio: {
      musicVolume: clamp01(rawAudio.musicVolume, def.audio.musicVolume),
      ambienceVolume: clamp01(rawAudio.ambienceVolume, def.audio.ambienceVolume),
      sfxVolume: clamp01(rawAudio.sfxVolume, def.audio.sfxVolume),
      ownMusicMode: Boolean(rawAudio.ownMusicMode),
      currentTrackIndex: nonNegInt(rawAudio.currentTrackIndex, 0) % 4,
    },
    stats: {
      gamesPlayed: nonNegInt(rawStats.gamesPlayed),
      gamesWon: nonNegInt(rawStats.gamesWon),
      triosLaid: nonNegInt(rawStats.triosLaid),
      booksLaid: nonNegInt(rawStats.booksLaid),
      capsScored: nonNegInt(rawStats.capsScored),
      hooksAttempted: nonNegInt(rawStats.hooksAttempted),
      hooksWon: nonNegInt(rawStats.hooksWon),
      cleanOuts: nonNegInt(rawStats.cleanOuts),
      bestHandScore: nonNegInt(rawStats.bestHandScore),
      bestAccuracyPct: Math.min(100, nonNegInt(rawStats.bestAccuracyPct)),
      winStreak: nonNegInt(rawStats.winStreak),
      bestWinStreak: nonNegInt(rawStats.bestWinStreak),
      gamesWonByGame,
    },
    unlockedAchievementIds: Array.isArray(obj.unlockedAchievementIds)
      ? Array.from(new Set(obj.unlockedAchievementIds.filter((x): x is string => typeof x === 'string')))
      : [],
    unlockedCollectorIds,
    dailyHistory,
    dailyStreak: computeDailyStreak(dailyHistory),
  };

  return migrated;
}

function getStorage(): Storage | null {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function loadSaveState(): SaveState {
  const storage = getStorage();
  if (!storage) {
    return memoryFallbackSave ? migrateSaveState(memoryFallbackSave) : createDefaultSaveState();
  }
  try {
    const raw = storage.getItem(SAVE_STORAGE_KEY);
    if (!raw) return createDefaultSaveState();
    const parsed = JSON.parse(raw);
    return migrateSaveState(parsed);
  } catch {
    return createDefaultSaveState();
  }
}

export function writeSaveState(save: SaveState): SaveState {
  const normalized = migrateSaveState(save);
  memoryFallbackSave = normalized;
  const storage = getStorage();
  if (storage) {
    try {
      storage.setItem(SAVE_STORAGE_KEY, JSON.stringify(normalized));
    } catch {
      // Quota or private mode: keep in-memory copy
    }
  }
  return normalized;
}

export function updateSaveProfile(patch: Partial<SaveState['profile']>): SaveState {
  const current = loadSaveState();
  return writeSaveState({
    ...current,
    profile: {
      ...current.profile,
      ...patch,
    },
  });
}

export function updateSaveAudio(patch: Partial<AudioSettings>): SaveState {
  const current = loadSaveState();
  return writeSaveState({
    ...current,
    audio: {
      ...current.audio,
      ...patch,
    },
  });
}

function grantAchievement(
  save: SaveState,
  achievementId: string,
  newlyAchievements: string[],
  newlyCollectors: string[],
): void {
  if (!save.unlockedAchievementIds.includes(achievementId)) {
    save.unlockedAchievementIds.push(achievementId);
    newlyAchievements.push(achievementId);
  }
  const def = ACHIEVEMENTS_CATALOG.find((a) => a.id === achievementId);
  if (def?.rewardUnlockId && !save.unlockedCollectorIds.includes(def.rewardUnlockId)) {
    save.unlockedCollectorIds.push(def.rewardUnlockId);
    newlyCollectors.push(def.rewardUnlockId);
  }
}

export interface SaveProgressionOutcome {
  save: SaveState;
  newlyUnlockedAchievements: string[];
  newlyUnlockedCollectors: string[];
}

/**
 * Evaluates and awards achievements + collector unlocks on `save` based on cumulative stats and latest context.
 */
export function evaluateSaveUnlocks(
  save: SaveState,
  context?: {
    fishedWishThisHand?: boolean;
    wonClassicMatch?: boolean;
    wonThreePlayerMatch?: boolean;
    handScore?: number;
    accuracyPct?: number;
  },
): SaveProgressionOutcome {
  const next = migrateSaveState(save);
  const newlyUnlockedAchievements: string[] = [];
  const newlyUnlockedCollectors: string[] = [];

  if (next.stats.gamesPlayed >= 1 || next.stats.triosLaid >= 1 || next.stats.booksLaid >= 1) {
    grantAchievement(next, 'first_catch', newlyUnlockedAchievements, newlyUnlockedCollectors);
  }
  if (next.stats.triosLaid >= 10) {
    grantAchievement(next, 'trio_maestro', newlyUnlockedAchievements, newlyUnlockedCollectors);
  }
  if (next.stats.capsScored >= 1) {
    grantAchievement(next, 'fourth_card_thief', newlyUnlockedAchievements, newlyUnlockedCollectors);
  }
  if (next.stats.hooksWon >= 3) {
    grantAchievement(next, 'hook_shark', newlyUnlockedAchievements, newlyUnlockedCollectors);
  }
  if (next.stats.cleanOuts >= 1) {
    grantAchievement(next, 'clean_sweep', newlyUnlockedAchievements, newlyUnlockedCollectors);
  }
  if (context?.fishedWishThisHand) {
    grantAchievement(next, 'fished_your_wish', newlyUnlockedAchievements, newlyUnlockedCollectors);
  }
  if ((context?.accuracyPct ?? next.stats.bestAccuracyPct) >= 85 && (context?.handScore ?? 1) >= 0) {
    if (next.stats.gamesPlayed >= 1 || context?.accuracyPct !== undefined) {
      grantAchievement(next, 'master_mind', newlyUnlockedAchievements, newlyUnlockedCollectors);
    }
  }
  if (context?.wonClassicMatch) {
    grantAchievement(next, 'classic_purist', newlyUnlockedAchievements, newlyUnlockedCollectors);
  }
  if (context?.wonThreePlayerMatch) {
    grantAchievement(next, 'three_player_champ', newlyUnlockedAchievements, newlyUnlockedCollectors);
  }
  if (Object.values(next.dailyHistory).some((d) => d.completed)) {
    grantAchievement(next, 'daily_regular', newlyUnlockedAchievements, newlyUnlockedCollectors);
  }
  if (next.dailyStreak >= 3) {
    grantAchievement(next, 'streak_keeper', newlyUnlockedAchievements, newlyUnlockedCollectors);
  }
  if ((context?.handScore ?? next.stats.bestHandScore) >= 200) {
    grantAchievement(next, 'high_roller', newlyUnlockedAchievements, newlyUnlockedCollectors);
  }
  const byGame = next.stats.gamesWonByGame ?? {};
  if ((byGame.classic_war ?? 0) >= 1) {
    grantAchievement(next, 'war_commander', newlyUnlockedAchievements, newlyUnlockedCollectors);
  }
  if ((byGame.crazy_eights ?? 0) >= 1) {
    grantAchievement(next, 'crazy_eight_spinner', newlyUnlockedAchievements, newlyUnlockedCollectors);
  }
  if ((byGame.old_maid ?? 0) >= 1) {
    grantAchievement(next, 'old_maid_escape', newlyUnlockedAchievements, newlyUnlockedCollectors);
  }
  if ((byGame.gin_rummy ?? 0) >= 1) {
    grantAchievement(next, 'gin_architect', newlyUnlockedAchievements, newlyUnlockedCollectors);
  }
  if ((byGame.hearts ?? 0) >= 1) {
    grantAchievement(next, 'hearts_strategist', newlyUnlockedAchievements, newlyUnlockedCollectors);
  }

  return {
    save: next,
    newlyUnlockedAchievements,
    newlyUnlockedCollectors,
  };
}

/**
 * Idempotently records a Daily Challenge completion for `dateKey` without double-counting streak.
 */
export function recordDailyChallengeCompletion(
  save: SaveState,
  record: DailyChallengeRecord,
  todayKey: string = record.dateKey,
): SaveProgressionOutcome {
  const next = migrateSaveState(save);
  const existing = next.dailyHistory[record.dateKey];

  if (existing && existing.completed) {
    const improvedScore = record.score > existing.score;
    next.dailyHistory[record.dateKey] = {
      ...existing,
      completed: true,
      score: Math.max(existing.score, record.score),
      accuracyPct: Math.max(existing.accuracyPct, record.accuracyPct),
      undosUsed: improvedScore ? record.undosUsed : Math.min(existing.undosUsed, record.undosUsed),
    };
  } else {
    next.dailyHistory[record.dateKey] = {
      ...record,
      completed: true,
    };
  }

  next.dailyStreak = computeDailyStreak(next.dailyHistory, todayKey);

  const outcome = evaluateSaveUnlocks(next, {
    handScore: record.score,
    accuracyPct: record.accuracyPct,
  });
  const saved = writeSaveState(outcome.save);
  return { ...outcome, save: saved };
}

/**
 * Persists stats, achievements, collector unlocks, and optional Daily Challenge progress after a hand/match ends.
 */
export function recordHandCompletion(
  state: GameState,
  analysis: PostHandAnalysis,
  humanId: string = 'human',
): SaveProgressionOutcome {
  let save = loadSaveState();

  const human = state.players.find((p) => p.id === humanId);
  let handTrios = 0;
  let handBooks = 0;
  let handCaps = 0;
  let handHooksAttempted = 0;
  let handHooksWon = 0;
  let handCleanOuts = 0;
  let fishedWishThisHand = false;

  for (const ev of state.history) {
    if (ev.actorId !== humanId) continue;
    if (ev.kind === 'trio_meld') handTrios += 1;
    else if (ev.kind === 'book_meld') handBooks += 1;
    else if (ev.kind === 'cap_fourth') handCaps += 1;
    else if (ev.kind === 'clean_out') handCleanOuts += 1;
    else if (ev.kind === 'fished_wish') fishedWishThisHand = true;
    else if (ev.kind === 'hook_win') {
      handHooksAttempted += 1;
      handHooksWon += 1;
    } else if (ev.kind === 'hook_loss') {
      handHooksAttempted += 1;
    }
  }

  save.stats.triosLaid += handTrios;
  save.stats.booksLaid += handBooks;
  save.stats.capsScored += handCaps;
  save.stats.hooksAttempted += handHooksAttempted;
  save.stats.hooksWon += handHooksWon;
  save.stats.cleanOuts += handCleanOuts;

  const humanScore = human?.score ?? 0;
  save.stats.bestHandScore = Math.max(save.stats.bestHandScore, humanScore);
  if (analysis.totalDecisions > 0) {
    save.stats.bestAccuracyPct = Math.max(
      save.stats.bestAccuracyPct,
      analysis.decisionAccuracyPct,
    );
  }

  const isMatchOver = state.phase === 'match_over';
  const humanWonMatch = isMatchOver && analysis.winnerId === humanId;

  if (isMatchOver) {
    save.stats.gamesPlayed += 1;
    if (humanWonMatch) {
      save.stats.gamesWon += 1;
      save.stats.winStreak += 1;
      save.stats.bestWinStreak = Math.max(save.stats.bestWinStreak, save.stats.winStreak);
      save.stats.gamesWonByGame = {
        ...save.stats.gamesWonByGame,
        go_fish: (save.stats.gamesWonByGame?.go_fish ?? 0) + 1,
      };
    } else {
      save.stats.winStreak = 0;
    }
  }

  const outcome = evaluateSaveUnlocks(save, {
    fishedWishThisHand,
    wonClassicMatch: humanWonMatch && state.config.rulePreset === 'classic',
    wonThreePlayerMatch: humanWonMatch && state.config.playerCount === 3,
    handScore: humanScore,
    accuracyPct: analysis.totalDecisions > 0 ? analysis.decisionAccuracyPct : undefined,
  });

  save = writeSaveState(outcome.save);
  const newlyAchievements = [...outcome.newlyUnlockedAchievements];
  const newlyCollectors = [...outcome.newlyUnlockedCollectors];

  if (isMatchOver && state.config.isDailyChallenge) {
    const todayKey = getLocalDateKey();
    const dailyOutcome = recordDailyChallengeCompletion(
      save,
      {
        dateKey: todayKey,
        seed: state.config.seed ?? 1,
        config: state.config,
        completed: true,
        score: humanScore,
        accuracyPct: analysis.decisionAccuracyPct,
        undosUsed: analysis.undosUsed,
      },
      todayKey,
    );
    save = dailyOutcome.save;
    for (const a of dailyOutcome.newlyUnlockedAchievements) {
      if (!newlyAchievements.includes(a)) newlyAchievements.push(a);
    }
    for (const c of dailyOutcome.newlyUnlockedCollectors) {
      if (!newlyCollectors.includes(c)) newlyCollectors.push(c);
    }
  }

  return {
    save,
    newlyUnlockedAchievements: newlyAchievements,
    newlyUnlockedCollectors: newlyCollectors,
  };
}

/**
 * Records match completion for non-Go-Fish parlor games (Classic War, Crazy Eights, Old Maid, Gin Rummy, Hearts).
 */
export function recordUniversalMatchCompletion(
  gameId: GameId,
  humanWonMatch: boolean,
  playerCount: number = 2,
): SaveProgressionOutcome {
  const save = loadSaveState();
  save.stats.gamesPlayed += 1;
  if (humanWonMatch) {
    save.stats.gamesWon += 1;
    save.stats.winStreak += 1;
    save.stats.bestWinStreak = Math.max(save.stats.bestWinStreak, save.stats.winStreak);
    save.stats.gamesWonByGame = {
      ...save.stats.gamesWonByGame,
      [gameId]: (save.stats.gamesWonByGame?.[gameId] ?? 0) + 1,
    };
  } else {
    save.stats.winStreak = 0;
  }

  const outcome = evaluateSaveUnlocks(save, {
    wonThreePlayerMatch: humanWonMatch && playerCount === 3,
  });
  const saved = writeSaveState(outcome.save);
  return {
    save: saved,
    newlyUnlockedAchievements: outcome.newlyUnlockedAchievements,
    newlyUnlockedCollectors: outcome.newlyUnlockedCollectors,
  };
}
