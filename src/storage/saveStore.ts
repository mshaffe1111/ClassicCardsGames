import { MUSIC_TRACKS } from '../audio/manifest';
import {
  BEGINNER_QUICK_START_BY_GAME,
  QUICK_START_STORAGE_KEY,
  getBeginnerQuickStartCard,
  hasSeenBeginnerQuickStartInStorage,
  recordBeginnerQuickStartSeenInStorage,
  type BeginnerQuickStartCard,
} from '../core/beginnerQuickStart';
import {
  ACHIEVEMENTS_CATALOG,
  BEGINNER_QUICK_START_GUIDES,
  COLLECTOR_UNLOCKS_CATALOG,
  getBeginnerQuickStartGuide,
  getMascotDef,
  getWorldDef,
  resolveWorldId,
} from '../core/catalog';
import {
  advanceOffTableRivalLedgers,
  createInitialClubBankLedger,
  describeUniversalTableStakes,
  ensureTableReadyStacks,
  evaluateBuyInAffordability,
  getClubBankVaultSummary,
  getManualRepaymentPresets,
  getRivalDebtLeaderboard,
  issueAutomaticBankMarker,
  normalizeClubBankLedger,
  repayClubBankManual,
  resolveUniversalTableBuyIn,
  sweepWinningsToClubBank,
  syncHumanCashWithCareerBankroll,
  type BuyInAffordabilityPreview,
  type ClubBankAccount,
  type ClubBankActorId,
  type ClubBankLeaderboardEntry,
  type ClubBankLedgerState,
  type ClubBankMarkerReceipt,
  type ClubBankRepaymentReceipt,
  type ClubBankVaultSummary,
  type ClubCreditStandingId,
  type ManualRepaymentPreset,
  type StakesTierInput,
  type UniversalTableStakesSpec,
} from '../core/clubBankLedger';
import { computeDailyStreak, getLocalDateKey } from '../core/daily';
import type {
  ActiveBossChallengeSpec,
  AudioSettings,
  BeginnerQuickStartGuide,
  BossMatchInfoSpec,
  BossTourChallengeLaunchConfig,
  CameraMode,
  CameraViewMode,
  CanonicalWorldId,
  CareerSnapshot,
  ClubCareerState,
  ClubTourStopDef,
  ClubTourStopStatus,
  DailyChallengeRecord,
  DeckId,
  DifficultyTier,
  GameCareerRecord,
  GameId,
  GameState,
  HandednessMode,
  MascotId,
  PokerStareDownTellType,
  PostHandAnalysis,
  RivalCareerRecord,
  RivalReadDossierEntry,
  SaveState,
  TargetScoreMode,
  WorldId,
} from '../core/types';
import {
  CLUB_CELEBRATION_VAULT_CATALOG,
  createInitialCelebrationVaultState,
  equipCelebrationStyle,
  getCelebrationStyleDef,
  normalizeCelebrationVaultState,
  purchaseCelebrationStyle,
  resolveVictoryCelebrationPlan,
  syncCelebrationUnlocksWithCareer,
  type CelebrationStyleDef,
  type CelebrationStyleId,
  type CelebrationVaultState,
  type PurchaseCelebrationResult,
  type VictoryCelebrationPlan,
  type VictoryCelebrationTier,
} from '../core/victoryCelebrations';

export {
  BEGINNER_QUICK_START_BY_GAME,
  BEGINNER_QUICK_START_GUIDES,
  CLUB_CELEBRATION_VAULT_CATALOG,
  describeUniversalTableStakes,
  getBeginnerQuickStartCard,
  getBeginnerQuickStartGuide,
  getCelebrationStyleDef,
  getManualRepaymentPresets,
  getRivalDebtLeaderboard,
  hasSeenBeginnerQuickStartInStorage,
  recordBeginnerQuickStartSeenInStorage,
  resolveUniversalTableBuyIn,
  resolveVictoryCelebrationPlan,
  type BeginnerQuickStartCard,
  type BeginnerQuickStartGuide,
  type BuyInAffordabilityPreview,
  type CelebrationStyleDef,
  type CelebrationStyleId,
  type CelebrationVaultState,
  type ClubBankAccount,
  type ClubBankActorId,
  type ClubBankLeaderboardEntry,
  type ClubBankLedgerState,
  type ClubBankMarkerReceipt,
  type ClubBankRepaymentReceipt,
  type ClubBankVaultSummary,
  type ClubCreditStandingId,
  type ManualRepaymentPreset,
  type PurchaseCelebrationResult,
  type StakesTierInput,
  type UniversalTableStakesSpec,
  type VictoryCelebrationPlan,
  type VictoryCelebrationTier,
};
import {
  broadcastPresetToTablePace,
  normalizeBroadcastStyleId,
  normalizeTablePace,
  tablePaceToBroadcastPreset,
  type BroadcastOddsMode,
  type BroadcastPacePreset,
  type BroadcastStyleId,
  type TablePaceSetting,
  type TelevisedBroadcastStyleId,
} from '../games/BroadcastTelemetryContract';

export const SAVE_STORAGE_KEY = 'the_classics_save_v1';

export const DEFAULT_CLUB_BANKROLL = 1000;
export const DAILY_HOUSE_RELOAD_AMOUNT = 500;
export const DAILY_HOUSE_RELOAD_FLOOR = 1000;

export const CLUB_TOUR_STOPS: readonly ClubTourStopDef[] = [
  {
    index: 0,
    worldId: 'park_bench',
    title: 'Park Bench Amateur',
    subtitle: 'Riverside tables & friendly wagers',
    minEarnings: 0,
  },
  {
    index: 1,
    worldId: 'kitchen_morning',
    title: 'Morning Kitchen Regular',
    subtitle: 'Coffee-pot stakes & house rules',
    minEarnings: 1500,
  },
  {
    index: 2,
    worldId: 'aquarium_slate',
    title: 'Aquarium Circuit',
    subtitle: 'Deep-glass lounge circuit tables',
    minEarnings: 4000,
  },
  {
    index: 3,
    worldId: 'conservatory_hearth',
    title: 'Glass Conservatory Classic',
    subtitle: 'Fireside tournament regulars',
    minEarnings: 9000,
  },
  {
    index: 4,
    worldId: 'pullman_express',
    title: 'Pullman Invitational',
    subtitle: 'Private lounge-car championship play',
    minEarnings: 18000,
  },
  {
    index: 5,
    worldId: 'velvet_club',
    title: 'Velvet Club High-Roller',
    subtitle: 'Penthouse skyline championship tier',
    minEarnings: 35000,
  },
] as const;

const ALL_TEN_MASCOTS_CAREER: readonly MascotId[] = [
  'barnaby',
  'vesper',
  'bramwell',
  'clover',
  'mochi',
  'pip',
  'aldous',
  'rocco',
  'peacock',
  'chameleon',
] as const;

export function resolveCareerTierIndex(lifetimeEarnings: number): number {
  const safe = Number.isFinite(lifetimeEarnings) ? Math.max(0, lifetimeEarnings) : 0;
  let tier = 0;
  for (const stop of CLUB_TOUR_STOPS) {
    if (safe >= stop.minEarnings) {
      tier = stop.index;
    }
  }
  return tier;
}

export const VENUE_BOSS_BY_WORLD: Readonly<
  Record<CanonicalWorldId, { mascotId: MascotId; title: string }>
> = {
  park_bench: { mascotId: 'barnaby', title: 'Park Bench Boss · Gus' },
  kitchen_morning: { mascotId: 'mochi', title: 'Kitchen Regular Boss · Hank' },
  aquarium_slate: { mascotId: 'aldous', title: 'Aquarium Circuit Boss · Shelldon' },
  conservatory_hearth: { mascotId: 'bramwell', title: 'Conservatory Boss · Hector' },
  pullman_express: { mascotId: 'rocco', title: 'Pullman Express Boss · Rocco' },
  velvet_club: { mascotId: 'vesper', title: 'Velvet High-Roller Boss · Cleo' },
} as const;

/** First-time Boss Crown Bounty (`+$250..+$1,500`) scaled across the 6-Room Club Circuit stops (`1..6`). */
export const VENUE_BOSS_CROWN_BOUNTY_BY_WORLD: Readonly<Record<CanonicalWorldId, number>> = {
  park_bench: 250,
  kitchen_morning: 400,
  aquarium_slate: 600,
  conservatory_hearth: 850,
  pullman_express: 1150,
  velvet_club: 1500,
} as const;

/** Canonical signature Boss Tour match setup per room (`Park -> Kitchen -> Aquarium -> Conservatory -> Pullman -> Velvet`). */
export const VENUE_BOSS_SIGNATURE_MATCH_BY_WORLD: Readonly<
  Record<
    CanonicalWorldId,
    {
      gameId: GameId;
      variantId: string;
      playerCount: 2 | 3 | 4;
      opponents: readonly MascotId[];
      difficulty: DifficultyTier;
      targetMode: TargetScoreMode;
    }
  >
> = {
  park_bench: {
    gameId: 'go_fish',
    variantId: 'classic',
    playerCount: 2,
    opponents: ['barnaby'],
    difficulty: 'relaxed',
    targetMode: 'quick',
  },
  kitchen_morning: {
    gameId: 'crazy_eights',
    variantId: 'classic',
    playerCount: 2,
    opponents: ['mochi'],
    difficulty: 'club',
    targetMode: 'quick',
  },
  aquarium_slate: {
    gameId: 'hearts',
    variantId: 'classic_100',
    playerCount: 4,
    opponents: ['aldous', 'barnaby', 'clover'],
    difficulty: 'club',
    targetMode: 'quick',
  },
  conservatory_hearth: {
    gameId: 'gin_rummy',
    variantId: 'classic_100',
    playerCount: 2,
    opponents: ['bramwell'],
    difficulty: 'club',
    targetMode: 'quick',
  },
  pullman_express: {
    gameId: 'old_maid',
    variantId: 'tell_hunter',
    playerCount: 3,
    opponents: ['rocco', 'pip'],
    difficulty: 'club',
    targetMode: 'quick',
  },
  velvet_club: {
    gameId: 'poker_holdem',
    variantId: 'nlhe_cash',
    playerCount: 4,
    opponents: ['vesper', 'bramwell', 'peacock'],
    difficulty: 'master',
    targetMode: 'standard',
  },
} as const;

export function buildBossTourChallengeConfigForWorld(
  worldId: WorldId,
  defeatedVenueBosses: readonly CanonicalWorldId[] = [],
): BossTourChallengeLaunchConfig {
  const roomId = resolveWorldId(worldId);
  const stopIdx = Math.max(
    0,
    CLUB_TOUR_STOPS.findIndex((s) => s.worldId === roomId),
  );
  const stop = CLUB_TOUR_STOPS[stopIdx];
  const boss = VENUE_BOSS_BY_WORLD[roomId];
  const sig = VENUE_BOSS_SIGNATURE_MATCH_BY_WORLD[roomId];
  const mascotDef = getMascotDef(boss.mascotId);
  const worldDef = getWorldDef(roomId);
  return {
    stopIndex: stop.index,
    stopNumber: stop.index + 1,
    roomId,
    worldId: roomId,
    roomTitle: worldDef?.name ?? stop.title,
    bossMascotId: boss.mascotId,
    bossName: mascotDef.name,
    bossTitle: boss.title,
    signatureGameId: sig.gameId,
    gameId: sig.gameId,
    variantId: sig.variantId,
    playerCount: sig.playerCount,
    opponents: [...sig.opponents],
    difficulty: sig.difficulty,
    targetMode: sig.targetMode,
    crownBountyDollars: VENUE_BOSS_CROWN_BOUNTY_BY_WORLD[roomId],
    alreadyCrowned: defeatedVenueBosses.includes(roomId),
  };
}

/**
 * Returns the pre-populated 1-tap launch config for Mobile UI's `"👑 Challenge Room Boss"` button:
 * selects the first uncrowned room in the 6-Stop Tour (`Park -> Kitchen -> Aquarium -> Conservatory -> Pullman -> Velvet`),
 * or the requested `overrideWorldId`, or Velvet High-Roller rematch once all 6 crowns are earned.
 */
export function getNextBossTourChallengeConfig(
  save?: SaveState | null,
  overrideWorldId?: WorldId | null,
): BossTourChallengeLaunchConfig {
  const resolvedSave = save ? migrateSaveState(save) : loadSaveState();
  const career = normalizeCareerState(resolvedSave.career, resolvedSave.stats);
  const defeated = career.defeatedVenueBosses;
  if (overrideWorldId) {
    return buildBossTourChallengeConfigForWorld(overrideWorldId, defeated);
  }
  const nextUncrowned =
    CLUB_TOUR_STOPS.find((s) => !defeated.includes(s.worldId)) ??
    CLUB_TOUR_STOPS[CLUB_TOUR_STOPS.length - 1];
  return buildBossTourChallengeConfigForWorld(nextUncrowned.worldId, defeated);
}

/**
 * Evaluates whether a live match (`worldId` + `opponents`) pits the player against that room's reigning Boss mascot.
 * Returns `null` when the room's Boss is not seated in `opponents`.
 */
export function resolveActiveBossChallenge(params: {
  gameId?: GameId;
  worldId: WorldId;
  opponents: readonly MascotId[];
  save?: SaveState | null;
  justDefeatedBoss?: boolean;
  alreadyCrownedOverride?: boolean;
}): { activeBossChallenge: ActiveBossChallengeSpec; bossMatchInfo: BossMatchInfoSpec } | null {
  // Casino Blackjack seats are fellow tablemates vs the House Dealer — NEVER a Boss Challenge!
  if (params.gameId === 'blackjack') {
    return null;
  }
  const roomId = resolveWorldId(params.worldId);
  const boss = VENUE_BOSS_BY_WORLD[roomId];
  if (!boss || !params.opponents.includes(boss.mascotId)) {
    return null;
  }
  const resolvedSave = params.save ? migrateSaveState(params.save) : loadSaveState();
  const career = normalizeCareerState(resolvedSave.career, resolvedSave.stats);
  const stopIdx = Math.max(
    0,
    CLUB_TOUR_STOPS.findIndex((s) => s.worldId === roomId),
  );
  const stop = CLUB_TOUR_STOPS[stopIdx];
  const nextStop = stopIdx + 1 < CLUB_TOUR_STOPS.length ? CLUB_TOUR_STOPS[stopIdx + 1] : null;
  const worldDef = getWorldDef(roomId);
  const mascotDef = getMascotDef(boss.mascotId);
  const roomTitle = worldDef?.name ?? stop.title;
  const alreadyCrowned =
    params.alreadyCrownedOverride !== undefined
      ? params.alreadyCrownedOverride
      : career.defeatedVenueBosses.includes(roomId);
  const justDefeated = Boolean(params.justDefeatedBoss);
  const crownBountyDollars = VENUE_BOSS_CROWN_BOUNTY_BY_WORLD[roomId];
  const unlockedNextRoomTitle = justDefeated && nextStop ? (getWorldDef(nextStop.worldId)?.name ?? nextStop.title) : null;
  const activeBossChallenge: ActiveBossChallengeSpec = {
    roomId,
    roomTitle,
    bossMascotId: boss.mascotId,
    bossName: mascotDef.name,
    bossTitle: boss.title,
    stopIndex: stop.index,
    stopNumber: stop.index + 1,
    crownBountyDollars,
    alreadyCrowned,
    justDefeatedBoss: justDefeated,
    unlockedNextRoomId: justDefeated && nextStop ? nextStop.worldId : null,
    unlockedNextRoomTitle,
  };
  const bossMatchInfo: BossMatchInfoSpec = {
    isBossMatch: true,
    worldId: roomId,
    roomLabel: roomTitle,
    bossMascotId: boss.mascotId,
    bossName: mascotDef.name,
    bossTitle: boss.title,
    stopIndex: stop.index,
    crownBountyDollars,
    alreadyDefeated: alreadyCrowned,
    justDefeatedBoss: justDefeated,
    ...(unlockedNextRoomTitle ? { unlockedNextRoomLabel: unlockedNextRoomTitle } : {}),
  };
  return { activeBossChallenge, bossMatchInfo };
}

const VALID_CANONICAL_WORLDS_FOR_SAVE = new Set<CanonicalWorldId>([
  'park_bench',
  'kitchen_morning',
  'aquarium_slate',
  'conservatory_hearth',
  'pullman_express',
  'velvet_club',
]);

export function resolveHotStreakMultiplier(hotStreakCount: number): number {
  const safe = Number.isFinite(hotStreakCount) ? Math.max(0, Math.floor(hotStreakCount)) : 0;
  if (safe >= 4) return 3;
  if (safe === 3) return 2;
  if (safe === 2) return 1.5;
  return 1;
}

const roundSaveChips = (val: number): number => Math.round(val * 100) / 100;

const formatSaveUsd = (val: number): string => {
  const safe = roundSaveChips(Number.isFinite(val) ? Math.abs(val) : 0);
  return Number.isInteger(safe)
    ? `$${safe.toLocaleString('en-US')}`
    : `$${safe.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

export function createDefaultCareerState(startingBankroll = DEFAULT_CLUB_BANKROLL): ClubCareerState {
  return {
    clubBankroll: Math.max(0, roundSaveChips(startingBankroll)),
    lifetimeEarnings: 0,
    netCareerProfit: 0,
    bestSinglePayday: 0,
    biggestPotWon: 0,
    careerTierIndex: 0,
    hotStreakCount: 0,
    hotStreakMultiplier: 1,
    defeatedVenueBosses: [],
    rivalRecords: {},
    gameRecords: {},
  };
}

function normalizeCareerState(
  rawCareer: unknown,
  stats: SaveState['stats'],
): ClubCareerState {
  const inferredBankroll =
    typeof stats.pokerBankroll === 'number' && stats.pokerBankrollInitialized
      ? Math.max(0, roundSaveChips(stats.pokerBankroll))
      : typeof stats.blackjackBankroll === 'number' && Number.isFinite(stats.blackjackBankroll)
        ? Math.max(0, roundSaveChips(stats.blackjackBankroll))
        : DEFAULT_CLUB_BANKROLL;
  const def = createDefaultCareerState(inferredBankroll);
  if (!rawCareer || typeof rawCareer !== 'object') {
    const legacyProfit = inferredBankroll - DEFAULT_CLUB_BANKROLL;
    if (legacyProfit > 0) {
      def.lifetimeEarnings = legacyProfit;
      def.netCareerProfit = legacyProfit;
      def.careerTierIndex = resolveCareerTierIndex(legacyProfit);
    }
    // Seed per-game win counts from legacy stats.gamesWonByGame for 100% seamless migration!
    if (stats.gamesWonByGame) {
      for (const gid of ALL_EIGHT_GAMES) {
        const w = nonNegInt(stats.gamesWonByGame[gid]);
        if (w > 0) {
          def.gameRecords[gid] = {
            played: w,
            wins: w,
            losses: 0,
            netChips: 0,
            bestPayday: 0,
          };
        }
      }
    }
    return def;
  }
  const rec = rawCareer as Record<string, unknown>;
  const clubBankroll =
    typeof rec.clubBankroll === 'number' && Number.isFinite(rec.clubBankroll)
      ? Math.max(0, roundSaveChips(rec.clubBankroll))
      : def.clubBankroll;
  const lifetimeEarnings =
    typeof rec.lifetimeEarnings === 'number' && Number.isFinite(rec.lifetimeEarnings)
      ? Math.max(0, roundSaveChips(rec.lifetimeEarnings))
      : 0;
  const netCareerProfit =
    typeof rec.netCareerProfit === 'number' && Number.isFinite(rec.netCareerProfit)
      ? roundSaveChips(rec.netCareerProfit)
      : 0;
  const bestSinglePayday =
    typeof rec.bestSinglePayday === 'number' && Number.isFinite(rec.bestSinglePayday)
      ? Math.max(0, roundSaveChips(rec.bestSinglePayday))
      : 0;
  const biggestPotWon = nonNegInt(rec.biggestPotWon, 0);
  let careerTierIndex = Math.max(
    resolveCareerTierIndex(lifetimeEarnings),
    Math.min(CLUB_TOUR_STOPS.length - 1, nonNegInt(rec.careerTierIndex, 0)),
  );
  const hotStreakCount = nonNegInt(rec.hotStreakCount, 0);
  const hotStreakMultiplier = resolveHotStreakMultiplier(hotStreakCount);
  const rivalRecords: ClubCareerState['rivalRecords'] = {};
  if (rec.rivalRecords && typeof rec.rivalRecords === 'object') {
    for (const [k, v] of Object.entries(rec.rivalRecords as Record<string, unknown>)) {
      if (!VALID_MASCOT_IDS_FOR_SAVE.has(k as MascotId) || !v || typeof v !== 'object') continue;
      const rv = v as Record<string, unknown>;
      rivalRecords[k as MascotId] = {
        wins: nonNegInt(rv.wins, 0),
        losses: nonNegInt(rv.losses, 0),
        netChips:
          typeof rv.netChips === 'number' && Number.isFinite(rv.netChips)
            ? roundSaveChips(rv.netChips)
            : 0,
      };
    }
  }
  const rawDefeatedVenueBosses: CanonicalWorldId[] = Array.isArray(rec.defeatedVenueBosses)
    ? Array.from(
        new Set(
          (rec.defeatedVenueBosses as unknown[])
            .filter((w): w is string => typeof w === 'string')
            .map((w) => resolveWorldId(w as WorldId))
            .filter((w): w is CanonicalWorldId => VALID_CANONICAL_WORLDS_FOR_SAVE.has(w)),
        ),
      )
    : [];
  // Stage 10 Extension dirty-save sanitization (`step_53_shot_3`):
  // 1) If rival history exists, strip pre-fix phantom crowns where the room's named Boss mascot has 0 wins.
  // 2) Compute contiguous sequential Boss prefix from Stop 0 (`Park`); promote `careerTierIndex` if sequential.
  // 3) Never allow out-of-order future crowns (`stopIdx > careerTierIndex`) to make Boss count exceed `Tour Stop X/6`!
  const hasAnyRivalHistory = Object.keys(rivalRecords).length > 0;
  let defeatedVenueBosses: CanonicalWorldId[] = hasAnyRivalHistory
    ? rawDefeatedVenueBosses.filter((w) => {
        const bossMascot = VENUE_BOSS_BY_WORLD[w]?.mascotId;
        return Boolean(bossMascot && (rivalRecords[bossMascot]?.wins ?? 0) > 0);
      })
    : rawDefeatedVenueBosses;
  const hasStartStopCrown = defeatedVenueBosses.includes(CLUB_TOUR_STOPS[0].worldId);
  if (!hasStartStopCrown && rawDefeatedVenueBosses.length > careerTierIndex + 1) {
    defeatedVenueBosses = defeatedVenueBosses.filter((w) => {
      const stopIdx = CLUB_TOUR_STOPS.findIndex((s) => s.worldId === w);
      return stopIdx >= 0 && stopIdx <= careerTierIndex;
    });
  }
  if (defeatedVenueBosses.length > careerTierIndex + 1) {
    careerTierIndex = Math.min(CLUB_TOUR_STOPS.length - 1, defeatedVenueBosses.length - 1);
  }
  const gameRecords: ClubCareerState['gameRecords'] = {};
  if (rec.gameRecords && typeof rec.gameRecords === 'object') {
    for (const gid of ALL_EIGHT_GAMES) {
      const gv = (rec.gameRecords as Record<string, unknown>)[gid];
      if (!gv || typeof gv !== 'object') continue;
      const gRec = gv as Record<string, unknown>;
      gameRecords[gid] = {
        played: nonNegInt(gRec.played, 0),
        wins: nonNegInt(gRec.wins, 0),
        losses: nonNegInt(gRec.losses, 0),
        netChips:
          typeof gRec.netChips === 'number' && Number.isFinite(gRec.netChips)
            ? roundSaveChips(gRec.netChips)
            : 0,
        bestPayday:
          typeof gRec.bestPayday === 'number' && Number.isFinite(gRec.bestPayday)
            ? Math.max(0, roundSaveChips(gRec.bestPayday))
            : 0,
      };
    }
  }
  return {
    clubBankroll,
    lifetimeEarnings,
    netCareerProfit,
    bestSinglePayday,
    biggestPotWon,
    careerTierIndex,
    hotStreakCount,
    hotStreakMultiplier,
    defeatedVenueBosses,
    ...(typeof rec.lastDailyReloadDateKey === 'string' && rec.lastDailyReloadDateKey.trim()
      ? { lastDailyReloadDateKey: rec.lastDailyReloadDateKey.trim().slice(0, 16) }
      : {}),
    ...(typeof rec.lastHandCareerDelta === 'number' && Number.isFinite(rec.lastHandCareerDelta)
      ? { lastHandCareerDelta: roundSaveChips(rec.lastHandCareerDelta) }
      : {}),
    ...(typeof rec.lastHandCareerLabel === 'string' && rec.lastHandCareerLabel.trim()
      ? { lastHandCareerLabel: rec.lastHandCareerLabel.trim().slice(0, 64) }
      : {}),
    rivalRecords,
    gameRecords,
  };
}

/** Canonical Vertical Slice Hero Defaults (clean fresh boot: Pullman Express + Vegas Strip Jumbo '74). */
export const DEFAULT_HERO_WORLD_ID: WorldId = 'pullman_express';
export const DEFAULT_HERO_DECK_ID: DeckId = 'vegas_jumbo_1974';

export type GamePace = 'relaxed' | 'normal' | 'fast';
export type GamePaceMode = GamePace;
export type PreferredSortMode = 'melds' | 'rank' | 'suit';
export type BanterFrequencyMode = 'lively' | 'balanced' | 'quiet';
export type CameraIntensityMode = 'cinema' | 'balanced' | 'steady';
export type {
  BroadcastOddsMode,
  BroadcastPacePreset,
  BroadcastStyleId,
  CameraMode,
  CameraViewMode,
  TablePaceSetting,
  TelevisedBroadcastStyleId,
};

export interface HouseRulesOptions {
  warTieBurnCount: 3 | 1;
  heartsPassing: 'standard' | 'none';
  heartsQueenBreaks: boolean;
  crazyEightsDrawLimit: 'unlimited' | 'draw_1';
  ginStraightOnly: boolean;
  blackjackDealerHitsSoft17?: boolean;
  blackjackPayout?: '3:2' | '6:5';
  blackjackLateSurrender?: boolean;
  blackjackDealerMascotId?: MascotId;
  pokerAntes?: boolean;
}

export interface BroadcastPreferences {
  cameraIntensity: CameraIntensityMode;
  /** Canonical persisted 4-mode camera view (`'tv_broadcast' | 'head_turn_pov' | 'overhead' | 'classic_seated'`). */
  cameraViewMode: CameraViewMode;
  /** Wave 4.5 persisted televised broadcast style (`'auto'` rotates all 4 packages across hands). */
  broadcastStyle: BroadcastStyleId;
  oddsMode: BroadcastOddsMode;
  pacePreset: BroadcastPacePreset;
  voiceFoleyEnabled: boolean;
  venueColdOpensEnabled: boolean;
}

export interface GameplayOptions extends BroadcastPreferences {
  handedness: HandednessMode;
  gamePace: GamePace;
  /** Canonical 3-step Table Pace (`'relaxed' | 'broadcast' | 'fast'`, default `'broadcast'`), synced 1:1 with `pacePreset` & `gamePace`. */
  tablePace: TablePaceSetting;
  highlightLegalMoves: boolean;
  fourColorSuitMode: boolean;
  preferredSortMode: PreferredSortMode;
  banterFrequency: BanterFrequencyMode;
  manualTableReplies: boolean;
}

export interface ResolvedGameplayOptions extends GameplayOptions {
  paceMultiplier: number;
}

export type ExtendedSaveProfile = SaveState['profile'] &
  GameplayOptions & {
    handsOnDefaultV2?: boolean;
    houseRules?: HouseRulesOptions;
  };

export type ExtendedSaveState = Omit<SaveState, 'profile'> & {
  profile: ExtendedSaveProfile;
};

export const GAME_PACE_MULTIPLIERS: Readonly<Record<GamePace, number>> = {
  relaxed: 1.25,
  normal: 1.0,
  fast: 0.55,
};

export const DEFAULT_HOUSE_RULES: Readonly<HouseRulesOptions> = {
  warTieBurnCount: 3,
  heartsPassing: 'standard',
  heartsQueenBreaks: false,
  crazyEightsDrawLimit: 'unlimited',
  ginStraightOnly: false,
};

export const DEFAULT_BROADCAST_PREFERENCES: Readonly<BroadcastPreferences> = {
  cameraIntensity: 'balanced',
  cameraViewMode: 'tv_broadcast',
  broadcastStyle: 'championship_wsop',
  oddsMode: 'broadcast',
  pacePreset: 'broadcast',
  // Stage 4 Zero-Voice Mandate: ALL talking/vocal foley permanently disabled!
  voiceFoleyEnabled: false,
  venueColdOpensEnabled: true,
};

export const DEFAULT_GAMEPLAY_OPTIONS: Readonly<GameplayOptions> = {
  handedness: 'right',
  gamePace: 'normal',
  tablePace: 'broadcast',
  highlightLegalMoves: true,
  fourColorSuitMode: false,
  preferredSortMode: 'melds',
  // Stage 4 Zero Word-Salad Mandate: default quiet (crisp Action Statements only, zero flavor essays!)
  banterFrequency: 'quiet',
  manualTableReplies: true,
  ...DEFAULT_BROADCAST_PREFERENCES,
};

export function gamePaceToPacePreset(pace: GamePace): BroadcastPacePreset {
  switch (pace) {
    case 'fast':
      return 'snappy';
    case 'relaxed':
      return 'cinema';
    case 'normal':
    default:
      return 'broadcast';
  }
}

export function pacePresetToGamePace(preset: BroadcastPacePreset): GamePace {
  switch (preset) {
    case 'snappy':
      return 'fast';
    case 'cinema':
      return 'relaxed';
    case 'broadcast':
    default:
      return 'normal';
  }
}

export function normalizeHandedness(
  val: unknown,
  fallback: HandednessMode = DEFAULT_GAMEPLAY_OPTIONS.handedness,
): HandednessMode {
  if (val === 'left' || val === 'right') return val;
  return fallback;
}

function parseStrictGamePace(val: unknown): GamePace | null {
  if (val === 'relaxed' || val === 'normal' || val === 'fast') return val;
  if (val === 'classic') return 'normal';
  return null;
}

function parseStrictPacePreset(val: unknown): BroadcastPacePreset | null {
  if (val === 'snappy' || val === 'broadcast' || val === 'cinema') return val;
  return null;
}

export function normalizeGamePace(
  val: unknown,
  fallback: GamePace = DEFAULT_GAMEPLAY_OPTIONS.gamePace,
): GamePace {
  return parseStrictGamePace(val) ?? fallback;
}

export function normalizeCameraIntensity(
  val: unknown,
  fallback: CameraIntensityMode = DEFAULT_BROADCAST_PREFERENCES.cameraIntensity,
): CameraIntensityMode {
  if (val === 'cinema' || val === 'balanced' || val === 'steady') return val;
  return fallback;
}

function parseStrictCameraMode(val: unknown): CameraMode | null {
  // Stage 8 2-Camera Collapse: normalize legacy 'head_turn_pov' | 'topdown' | 'seated' -> 'eye_level'.
  if (val === 'eye_level' || val === 'seated' || val === 'topdown' || val === 'head_turn_pov') {
    return 'eye_level';
  }
  return null;
}

export function normalizeCameraMode(
  val: unknown,
  fallback: CameraMode = 'eye_level',
): CameraMode {
  return parseStrictCameraMode(val) ?? (fallback === 'eye_level' ? 'eye_level' : 'eye_level');
}

export function isFeltMaxCameraView(val: unknown): boolean {
  return val === 'felt_max' || val === 'classic_seated';
}

function parseStrictCameraViewMode(val: unknown): CameraViewMode | null {
  // Stage 14 Camera Retirement: wide 'classic_seated' ('Table View') retires cleanly into 'felt_max'.
  if (val === 'tv_broadcast') return 'tv_broadcast';
  if (
    val === 'felt_max' ||
    val === 'classic_seated' ||
    val === 'head_turn_pov' ||
    val === 'overhead' ||
    val === 'topdown' ||
    val === 'seated'
  ) {
    return 'felt_max';
  }
  return null;
}

export function normalizeCameraViewMode(
  val: unknown,
  fallback: CameraViewMode = DEFAULT_BROADCAST_PREFERENCES.cameraViewMode,
): CameraViewMode {
  const strict = parseStrictCameraViewMode(val);
  if (strict) return strict;
  return isFeltMaxCameraView(fallback) ? 'felt_max' : 'tv_broadcast';
}

export function resolveCameraViewMode(
  cameraMode: string | undefined,
  cameraIntensity: CameraIntensityMode = DEFAULT_BROADCAST_PREFERENCES.cameraIntensity,
  _tableCamActive = false,
): CameraViewMode {
  if (
    cameraMode === 'topdown' ||
    cameraMode === 'head_turn_pov' ||
    cameraMode === 'seated' ||
    cameraIntensity === 'steady'
  ) {
    return 'felt_max';
  }
  return 'tv_broadcast';
}

export function cameraViewModeToProfilePatch(
  viewMode: CameraViewMode,
  prevIntensity: CameraIntensityMode = DEFAULT_BROADCAST_PREFERENCES.cameraIntensity,
): {
  cameraMode: CameraMode;
  cameraViewMode: CameraViewMode;
  cameraIntensity: CameraIntensityMode;
} {
  const norm = normalizeCameraViewMode(viewMode);
  if (norm === 'felt_max') {
    return {
      cameraMode: 'eye_level',
      cameraViewMode: 'felt_max',
      cameraIntensity: 'steady',
    };
  }
  return {
    cameraMode: 'eye_level',
    cameraViewMode: 'tv_broadcast',
    cameraIntensity: prevIntensity === 'cinema' ? 'cinema' : 'balanced',
  };
}

export function normalizeBroadcastStyle(
  val: unknown,
  fallback: BroadcastStyleId = DEFAULT_BROADCAST_PREFERENCES.broadcastStyle,
): BroadcastStyleId {
  return normalizeBroadcastStyleId(val, fallback);
}

export function normalizeOddsMode(
  val: unknown,
  fallback: BroadcastOddsMode = DEFAULT_BROADCAST_PREFERENCES.oddsMode,
): BroadcastOddsMode {
  if (val === 'broadcast' || val === 'analyst' || val === 'pure_felt') return val;
  return fallback;
}

export function normalizePacePreset(
  val: unknown,
  fallback: BroadcastPacePreset = DEFAULT_BROADCAST_PREFERENCES.pacePreset,
): BroadcastPacePreset {
  return parseStrictPacePreset(val) ?? fallback;
}

function resolveSyncedPacePair(
  rawGamePace: unknown,
  rawPacePreset: unknown,
): { gamePace: GamePace; pacePreset: BroadcastPacePreset } {
  const gp = parseStrictGamePace(rawGamePace);
  const pp = parseStrictPacePreset(rawPacePreset);

  if (pp !== null && gp === null) {
    return { gamePace: pacePresetToGamePace(pp), pacePreset: pp };
  }
  if (gp !== null && pp === null) {
    return { gamePace: gp, pacePreset: gamePaceToPacePreset(gp) };
  }
  if (gp !== null && pp !== null) {
    if (gamePaceToPacePreset(gp) === pp) {
      return { gamePace: gp, pacePreset: pp };
    }
    // If only legacy gamePace was edited away from default while pacePreset stayed default, honor gamePace
    if (pp === DEFAULT_BROADCAST_PREFERENCES.pacePreset && gp !== DEFAULT_GAMEPLAY_OPTIONS.gamePace) {
      return { gamePace: gp, pacePreset: gamePaceToPacePreset(gp) };
    }
    // Otherwise canonical Broadcast pacePreset takes precedence and keeps gamePace synchronized
    return { gamePace: pacePresetToGamePace(pp), pacePreset: pp };
  }
  return {
    gamePace: DEFAULT_GAMEPLAY_OPTIONS.gamePace,
    pacePreset: DEFAULT_BROADCAST_PREFERENCES.pacePreset,
  };
}

export function normalizePreferredSortMode(
  val: unknown,
  fallback: PreferredSortMode = DEFAULT_GAMEPLAY_OPTIONS.preferredSortMode,
): PreferredSortMode {
  if (val === 'melds' || val === 'rank' || val === 'suit') return val;
  return fallback;
}

export function normalizeBanterFrequency(
  val: unknown,
  fallback: BanterFrequencyMode = DEFAULT_GAMEPLAY_OPTIONS.banterFrequency,
): BanterFrequencyMode {
  if (val === 'lively' || val === 'balanced' || val === 'quiet') return val;
  return fallback;
}

export function normalizeHouseRules(raw?: unknown): HouseRulesOptions {
  const rec = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    warTieBurnCount: rec.warTieBurnCount === 1 ? 1 : 3,
    heartsPassing: rec.heartsPassing === 'none' ? 'none' : 'standard',
    heartsQueenBreaks:
      typeof rec.heartsQueenBreaks === 'boolean'
        ? rec.heartsQueenBreaks
        : DEFAULT_HOUSE_RULES.heartsQueenBreaks,
    crazyEightsDrawLimit: rec.crazyEightsDrawLimit === 'draw_1' ? 'draw_1' : 'unlimited',
    ginStraightOnly:
      typeof rec.ginStraightOnly === 'boolean'
        ? rec.ginStraightOnly
        : DEFAULT_HOUSE_RULES.ginStraightOnly,
    ...(typeof rec.blackjackDealerHitsSoft17 === 'boolean'
      ? { blackjackDealerHitsSoft17: rec.blackjackDealerHitsSoft17 }
      : {}),
    ...(rec.blackjackPayout === '3:2' || rec.blackjackPayout === '6:5'
      ? { blackjackPayout: rec.blackjackPayout }
      : {}),
    ...(typeof rec.blackjackLateSurrender === 'boolean'
      ? { blackjackLateSurrender: rec.blackjackLateSurrender }
      : {}),
    ...(typeof rec.blackjackDealerMascotId === 'string' &&
    VALID_MASCOT_IDS_FOR_SAVE.has(rec.blackjackDealerMascotId as MascotId)
      ? { blackjackDealerMascotId: rec.blackjackDealerMascotId as MascotId }
      : {}),
    ...(typeof rec.pokerAntes === 'boolean' ? { pokerAntes: rec.pokerAntes } : {}),
  };
}

export function normalizeBroadcastPreferences(rawProfile?: unknown): BroadcastPreferences {
  const rec =
    rawProfile && typeof rawProfile === 'object'
      ? (rawProfile as Record<string, unknown>)
      : {};
  const { pacePreset } = resolveSyncedPacePair(rec.gamePace, rec.pacePreset);
  const rawLegacyCamMode = typeof rec.cameraMode === 'string' ? rec.cameraMode : undefined;
  const isLegacyClassicCamMode =
    rawLegacyCamMode === 'head_turn_pov' ||
    rawLegacyCamMode === 'topdown' ||
    rawLegacyCamMode === 'seated';
  const explicitViewMode = parseStrictCameraViewMode(rec.cameraViewMode);
  const cameraIntensity = normalizeCameraIntensity(
    rec.cameraIntensity,
    isFeltMaxCameraView(explicitViewMode) || isLegacyClassicCamMode
      ? 'steady'
      : DEFAULT_BROADCAST_PREFERENCES.cameraIntensity,
  );
  const cameraViewMode: CameraViewMode = isLegacyClassicCamMode
    ? 'felt_max'
    : explicitViewMode ?? resolveCameraViewMode(rawLegacyCamMode ?? 'eye_level', cameraIntensity);
  return {
    cameraIntensity,
    cameraViewMode,
    broadcastStyle: normalizeBroadcastStyle(
      rec.broadcastStyle,
      DEFAULT_BROADCAST_PREFERENCES.broadcastStyle,
    ),
    oddsMode: normalizeOddsMode(rec.oddsMode, DEFAULT_BROADCAST_PREFERENCES.oddsMode),
    pacePreset,
    // Stage 4 Zero-Voice Mandate: coerce legacy saves cleanly to false (zero vocal foley!).
    voiceFoleyEnabled: false,
    venueColdOpensEnabled:
      typeof rec.venueColdOpensEnabled === 'boolean'
        ? rec.venueColdOpensEnabled
        : DEFAULT_BROADCAST_PREFERENCES.venueColdOpensEnabled,
  };
}

export function normalizeGameplayOptions(rawProfile?: unknown): GameplayOptions {
  const rec =
    rawProfile && typeof rawProfile === 'object'
      ? (rawProfile as Record<string, unknown>)
      : {};
  const rawPaceOrTable =
    rec.tablePace === 'relaxed' || rec.tablePace === 'broadcast' || rec.tablePace === 'fast'
      ? tablePaceToBroadcastPreset(rec.tablePace)
      : rec.pacePreset;
  const { gamePace, pacePreset } = resolveSyncedPacePair(rec.gamePace, rawPaceOrTable);
  const tablePace = broadcastPresetToTablePace(pacePreset);
  const broadcast = normalizeBroadcastPreferences({ ...rec, pacePreset });
  return {
    handedness: normalizeHandedness(rec.handedness, DEFAULT_GAMEPLAY_OPTIONS.handedness),
    gamePace,
    tablePace,
    highlightLegalMoves:
      typeof rec.highlightLegalMoves === 'boolean'
        ? rec.highlightLegalMoves
        : DEFAULT_GAMEPLAY_OPTIONS.highlightLegalMoves,
    fourColorSuitMode:
      typeof rec.fourColorSuitMode === 'boolean'
        ? rec.fourColorSuitMode
        : DEFAULT_GAMEPLAY_OPTIONS.fourColorSuitMode,
    preferredSortMode: normalizePreferredSortMode(
      rec.preferredSortMode,
      DEFAULT_GAMEPLAY_OPTIONS.preferredSortMode,
    ),
    banterFrequency: normalizeBanterFrequency(
      rec.banterFrequency,
      DEFAULT_GAMEPLAY_OPTIONS.banterFrequency,
    ),
    manualTableReplies:
      typeof rec.manualTableReplies === 'boolean' &&
      (rec.handsOnDefaultV2 === true || !('playerName' in rec))
        ? rec.manualTableReplies
        : DEFAULT_GAMEPLAY_OPTIONS.manualTableReplies,
    cameraIntensity: broadcast.cameraIntensity,
    cameraViewMode: broadcast.cameraViewMode,
    broadcastStyle: broadcast.broadcastStyle,
    oddsMode: broadcast.oddsMode,
    pacePreset,
    voiceFoleyEnabled: broadcast.voiceFoleyEnabled,
    venueColdOpensEnabled: broadcast.venueColdOpensEnabled,
  };
}

function extractRawProfileRecord(
  saveOrProfile?: SaveState | Partial<ExtendedSaveProfile> | null,
): unknown {
  if (!saveOrProfile || typeof saveOrProfile !== 'object') {
    return loadSaveState().profile;
  }
  const obj = saveOrProfile as Record<string, unknown>;
  const legacyOpts =
    obj.gameplayOptions && typeof obj.gameplayOptions === 'object'
      ? (obj.gameplayOptions as Record<string, unknown>)
      : obj.options && typeof obj.options === 'object'
        ? (obj.options as Record<string, unknown>)
        : null;
  if ('profile' in obj) {
    const prof =
      obj.profile && typeof obj.profile === 'object'
        ? (obj.profile as Record<string, unknown>)
        : {};
    return legacyOpts ? { ...legacyOpts, ...prof } : prof;
  }
  return legacyOpts ? { ...legacyOpts, ...obj } : saveOrProfile;
}

export function getGameplayOptions(
  saveOrProfile?: SaveState | Partial<ExtendedSaveProfile> | null,
): ResolvedGameplayOptions {
  const normalized = normalizeGameplayOptions(extractRawProfileRecord(saveOrProfile));
  return {
    ...normalized,
    paceMultiplier: GAME_PACE_MULTIPLIERS[normalized.gamePace],
  };
}

export function getHandedness(save?: SaveState | null): HandednessMode {
  return getGameplayOptions(save).handedness;
}

export function getGamePace(save?: SaveState | null): GamePace {
  return getGameplayOptions(save).gamePace;
}

export function getGamePaceMultiplier(
  paceOrSave?: GamePace | SaveState | Partial<ExtendedSaveProfile> | null,
): number {
  if (typeof paceOrSave === 'string') {
    return GAME_PACE_MULTIPLIERS[normalizeGamePace(paceOrSave)];
  }
  return getGameplayOptions(paceOrSave).paceMultiplier;
}

export function scaleMsByGamePace(
  baseMs: number,
  paceOrSave?: GamePace | SaveState | Partial<ExtendedSaveProfile> | null,
): number {
  if (!Number.isFinite(baseMs) || baseMs <= 0) return 0;
  return Math.max(0, Math.round(baseMs * getGamePaceMultiplier(paceOrSave)));
}

export function getHighlightLegalMoves(save?: SaveState | null): boolean {
  return getGameplayOptions(save).highlightLegalMoves;
}

export function getFourColorSuitMode(save?: SaveState | null): boolean {
  return getGameplayOptions(save).fourColorSuitMode;
}

export function getPreferredSortMode(save?: SaveState | null): PreferredSortMode {
  return getGameplayOptions(save).preferredSortMode;
}

export function getBanterFrequency(save?: SaveState | null): BanterFrequencyMode {
  return getGameplayOptions(save).banterFrequency;
}

export function getManualTableReplies(save?: SaveState | null): boolean {
  return getGameplayOptions(save).manualTableReplies;
}

export function getBroadcastPreferences(
  saveOrProfile?: SaveState | Partial<ExtendedSaveProfile> | null,
): BroadcastPreferences {
  return normalizeBroadcastPreferences(extractRawProfileRecord(saveOrProfile));
}

export function getCameraIntensity(save?: SaveState | null): CameraIntensityMode {
  return getBroadcastPreferences(save).cameraIntensity;
}

export function getCameraMode(_save?: SaveState | null): CameraMode {
  return 'eye_level';
}

export function getCameraViewMode(save?: SaveState | null): CameraViewMode {
  return getBroadcastPreferences(save).cameraViewMode;
}

export function updateCameraViewMode(viewMode: CameraViewMode): ExtendedSaveState {
  const current = loadSaveState();
  const patch = cameraViewModeToProfilePatch(viewMode, current.profile.cameraIntensity);
  return updateSaveProfile(patch);
}

export function getBroadcastStyle(
  save?: SaveState | Partial<ExtendedSaveProfile> | null,
): BroadcastStyleId {
  return getBroadcastPreferences(save).broadcastStyle;
}

export function setBroadcastStyle(style: BroadcastStyleId): ExtendedSaveState {
  return updateSaveProfile({ broadcastStyle: normalizeBroadcastStyle(style) });
}

export function getOddsMode(save?: SaveState | null): BroadcastOddsMode {
  return getBroadcastPreferences(save).oddsMode;
}

export function getPacePreset(save?: SaveState | null): BroadcastPacePreset {
  return getBroadcastPreferences(save).pacePreset;
}

/** Returns canonical 3-step Table Pace (`'relaxed' | 'broadcast' | 'fast'`, default `'broadcast'`). */
export function getTablePace(save?: SaveState | null): TablePaceSetting {
  return broadcastPresetToTablePace(getPacePreset(save));
}

/** Persists canonical Table Pace (`'relaxed' | 'broadcast' | 'fast'`) synced 1:1 with `pacePreset` & `gamePace`. */
export function updateTablePace(pace: TablePaceSetting): SaveState {
  const norm = normalizeTablePace(pace);
  const preset = tablePaceToBroadcastPreset(norm);
  return updateSaveProfile({ pacePreset: preset });
}

export function getVoiceFoleyEnabled(_save?: SaveState | null): boolean {
  // Stage 4 Zero-Voice Mandate: permanently false so zero vocal playback ever fires.
  return false;
}

export function getVenueColdOpensEnabled(save?: SaveState | null): boolean {
  return getBroadcastPreferences(save).venueColdOpensEnabled;
}

export function getHouseRules(
  saveOrProfile?: SaveState | Partial<ExtendedSaveProfile> | null,
): HouseRulesOptions {
  const raw = extractRawProfileRecord(saveOrProfile);
  const rec = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return normalizeHouseRules(rec.houseRules);
}

let memoryFallbackSave: ExtendedSaveState | null = null;
let writeErrorFallbackSave: ExtendedSaveState | null = null;
let writeErrorStorageRef: Storage | null = null;
let writeErrorRawSnapshot: string | null = null;

const VALID_MASCOT_IDS_FOR_SAVE = new Set<MascotId>([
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
]);

const VALID_STARE_DOWN_TELLS = new Set<PokerStareDownTellType>([
  'nervous_avert',
  'double_blink',
  'card_fidget',
  'calm_lock',
  'smug_slip',
  'hollywood_reverse_tell',
]);

function normalizeRivalReadDossier(
  raw: unknown,
): Partial<Record<MascotId, RivalReadDossierEntry[]>> {
  const out: Partial<Record<MascotId, RivalReadDossierEntry[]>> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!VALID_MASCOT_IDS_FOR_SAVE.has(k as MascotId) || !Array.isArray(v)) continue;
    const entries: RivalReadDossierEntry[] = [];
    for (const item of v) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      if (
        typeof rec.id === 'string' &&
        typeof rec.summary === 'string' &&
        typeof rec.tellType === 'string' &&
        VALID_STARE_DOWN_TELLS.has(rec.tellType as PokerStareDownTellType)
      ) {
        entries.push({
          id: rec.id.slice(0, 64),
          tellType: rec.tellType as PokerStareDownTellType,
          summary: rec.summary.trim().slice(0, 120),
          verifiedCount: Math.max(1, nonNegInt(rec.verifiedCount, 1)),
          lastSeenAt: nonNegInt(rec.lastSeenAt, Date.now()),
        });
      }
      if (entries.length >= 6) break;
    }
    if (entries.length > 0) {
      out[k as MascotId] = entries;
    }
  }
  return out;
}

export function createDefaultSaveState(): ExtendedSaveState {
  return {
    schemaVersion: 1,
    profile: {
      playerName: 'You',
      handedness: DEFAULT_GAMEPLAY_OPTIONS.handedness,
      cameraMode: 'eye_level',
      cameraViewMode: DEFAULT_BROADCAST_PREFERENCES.cameraViewMode,
      qualityTier: 'auto',
      jumboIndex: true,
      autoPond: true,
      gamePace: DEFAULT_GAMEPLAY_OPTIONS.gamePace,
      highlightLegalMoves: DEFAULT_GAMEPLAY_OPTIONS.highlightLegalMoves,
      fourColorSuitMode: DEFAULT_GAMEPLAY_OPTIONS.fourColorSuitMode,
      preferredSortMode: DEFAULT_GAMEPLAY_OPTIONS.preferredSortMode,
      banterFrequency: DEFAULT_GAMEPLAY_OPTIONS.banterFrequency,
      manualTableReplies: DEFAULT_GAMEPLAY_OPTIONS.manualTableReplies,
      cameraIntensity: DEFAULT_BROADCAST_PREFERENCES.cameraIntensity,
      broadcastStyle: DEFAULT_BROADCAST_PREFERENCES.broadcastStyle,
      oddsMode: DEFAULT_BROADCAST_PREFERENCES.oddsMode,
      pacePreset: DEFAULT_BROADCAST_PREFERENCES.pacePreset,
      tablePace: DEFAULT_GAMEPLAY_OPTIONS.tablePace,
      voiceFoleyEnabled: DEFAULT_BROADCAST_PREFERENCES.voiceFoleyEnabled,
      venueColdOpensEnabled: DEFAULT_BROADCAST_PREFERENCES.venueColdOpensEnabled,
      handsOnDefaultV2: true,
      houseRules: { ...DEFAULT_HOUSE_RULES },
    },
    audio: {
      musicVolume: 0.58,
      ambienceVolume: 0.36,
      sfxVolume: 0.52,
      ownMusicMode: false,
      currentTrackIndex: 0,
      partnerChimes: false,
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
      multiplayerWins: 0,
      doubleWarsWon: 0,
      warRoyalHeists: 0,
      crazyDrawDeflections: 0,
      crazyWildClosers: 0,
      oldMaidTellReads: 0,
      oldMaidFinalStandOffWins: 0,
      ginPureGins: 0,
      ginUndercuts: 0,
      heartsZeroHands: 0,
      heartsJackDiamonds: 0,
      heartsMoonsShot: 0,
      pokerHandsWon: 0,
      pokerMonsterHands: 0,
      pokerBluffsWon: 0,
      pokerHeroCalls: 0,
      blackjackNaturals: 0,
      blackjackSplitSweeps: 0,
      blackjackDoubleWins: 0,
      pokerBankroll: undefined,
      pokerBankrollInitialized: false,
      blackjackBankroll: 1000,
    },
    unlockedAchievementIds: [],
    unlockedCollectorIds: [],
    dailyHistory: {},
    dailyStreak: 0,
    rivalReadDossier: {},
    career: createDefaultCareerState(DEFAULT_CLUB_BANKROLL),
    clubBankLedger: createInitialClubBankLedger({ humanStartingCash: DEFAULT_CLUB_BANKROLL }),
    celebrationVault: createInitialCelebrationVaultState(),
    seenQuickStartByGame: {},
  };
}

function normalizeSeenQuickStartByGame(raw: unknown): Partial<Record<GameId, boolean>> {
  const out: Partial<Record<GameId, boolean>> = {};
  if (!raw || typeof raw !== 'object') return out;
  const rec = raw as Record<string, unknown>;
  for (const gid of ALL_EIGHT_GAMES) {
    if (rec[gid] === true) {
      out[gid] = true;
    }
  }
  return out;
}

function clamp01(val: unknown, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(0, Math.min(1, val));
}

function nonNegInt(val: unknown, fallback: number = 0): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(0, Math.floor(val));
}

export function migrateSaveState(raw: unknown, todayKey?: string): ExtendedSaveState {
  const def = createDefaultSaveState();
  if (!raw || typeof raw !== 'object') return def;

  const obj = raw as Record<string, unknown>;
  const rawProfile = (obj.profile && typeof obj.profile === 'object' ? obj.profile : {}) as Record<
    string,
    unknown
  >;
  const rawLegacyOptions = (
    obj.gameplayOptions && typeof obj.gameplayOptions === 'object'
      ? obj.gameplayOptions
      : obj.options && typeof obj.options === 'object'
        ? obj.options
        : {}
  ) as Record<string, unknown>;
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
        if (typeof rec.dateKey === 'string' && (rec.config || rec.gameId)) {
          dailyHistory[key] = {
            dateKey: rec.dateKey,
            seed: Number(rec.seed) || 1,
            gameId: rec.gameId ?? (rec.config ? 'go_fish' : undefined),
            variantId: typeof rec.variantId === 'string' ? rec.variantId : rec.config?.rulePreset,
            ...(rec.config ? { config: rec.config } : {}),
            completed: Boolean(rec.completed),
            score: nonNegInt(rec.score),
            accuracyPct: Math.max(0, Math.min(100, nonNegInt(rec.accuracyPct))),
            undosUsed: nonNegInt(rec.undosUsed),
          };
        }
      }
    }
  }

  const LEGACY_ACHIEVEMENT_MAP: Record<string, string> = {
    fourth_card_thief: 'hook_shark',
    clean_sweep: 'fished_your_wish',
  };
  const VALID_ACHIEVEMENT_IDS = new Set(ACHIEVEMENTS_CATALOG.map((a) => a.id));
  const LEGACY_COLLECTOR_MAP: Record<string, string> = {
    badge_vesper_monocle: 'badge_clever_cat',
  };
  const VALID_COLLECTOR_IDS = new Set(COLLECTOR_UNLOCKS_CATALOG.map((u) => u.id));
  const normalizeTrimAlias = (id: string): string => {
    if (id.startsWith('trim_parlor_') && id !== 'trim_parlor_gilt') return 'trim_parlor_gilt';
    return LEGACY_COLLECTOR_MAP[id] ?? id;
  };
  const unlockedCollectorIds = Array.isArray(obj.unlockedCollectorIds)
    ? Array.from(
        new Set(
          obj.unlockedCollectorIds
            .filter((x): x is string => typeof x === 'string')
            .map(normalizeTrimAlias)
            .filter((id) => VALID_COLLECTOR_IDS.has(id)),
        ),
      )
    : [];
  const rawTrimId =
    typeof rawProfile.equippedTrimId === 'string'
      ? normalizeTrimAlias(rawProfile.equippedTrimId)
      : undefined;
  const validTrimIds = new Set(
    COLLECTOR_UNLOCKS_CATALOG.filter((u) => u.kind === 'deck_trim').map((u) => u.id),
  );
  const equippedTrimId =
    rawTrimId && validTrimIds.has(rawTrimId) && unlockedCollectorIds.includes(rawTrimId)
      ? rawTrimId
      : undefined;

  const gamesWonByGame: Partial<Record<GameId, number>> = {};
  if (rawStats.gamesWonByGame && typeof rawStats.gamesWonByGame === 'object') {
    for (const gid of [
      'go_fish',
      'classic_war',
      'crazy_eights',
      'old_maid',
      'gin_rummy',
      'hearts',
      'poker_holdem',
      'blackjack',
    ] as GameId[]) {
      const val = (rawStats.gamesWonByGame as Record<string, unknown>)[gid];
      const count = nonNegInt(val);
      if (count > 0) gamesWonByGame[gid] = count;
    }
  }

  const normalizedOptions = normalizeGameplayOptions({
    ...rawLegacyOptions,
    ...rawProfile,
  });

  const rawLegacyCam = typeof rawProfile.cameraMode === 'string' ? rawProfile.cameraMode : undefined;
  const migratedCameraMode: CameraMode = 'eye_level';
  const migratedCameraViewMode: CameraViewMode =
    rawLegacyCam === 'head_turn_pov' ||
    rawLegacyCam === 'topdown' ||
    rawLegacyCam === 'seated' ||
    isFeltMaxCameraView(normalizedOptions.cameraViewMode)
      ? 'felt_max'
      : 'tv_broadcast';
  const migratedCameraIntensity: CameraIntensityMode =
    migratedCameraViewMode === 'felt_max' ? 'steady' : normalizedOptions.cameraIntensity;

  const migrated: ExtendedSaveState = {
    schemaVersion: 1,
    profile: {
      playerName,
      handedness: normalizedOptions.handedness,
      cameraMode: migratedCameraMode,
      cameraViewMode: migratedCameraViewMode,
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
      gamePace: normalizedOptions.gamePace,
      highlightLegalMoves: normalizedOptions.highlightLegalMoves,
      fourColorSuitMode: normalizedOptions.fourColorSuitMode,
      preferredSortMode: normalizedOptions.preferredSortMode,
      banterFrequency: normalizedOptions.banterFrequency,
      manualTableReplies: normalizedOptions.manualTableReplies,
      cameraIntensity: migratedCameraIntensity,
      broadcastStyle: normalizedOptions.broadcastStyle,
      oddsMode: normalizedOptions.oddsMode,
      pacePreset: normalizedOptions.pacePreset,
      tablePace: normalizedOptions.tablePace,
      voiceFoleyEnabled: normalizedOptions.voiceFoleyEnabled,
      venueColdOpensEnabled: normalizedOptions.venueColdOpensEnabled,
      handsOnDefaultV2: true,
      houseRules: normalizeHouseRules(rawProfile.houseRules ?? rawLegacyOptions.houseRules),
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
      currentTrackIndex: nonNegInt(rawAudio.currentTrackIndex, 0) % Math.max(1, MUSIC_TRACKS.length),
      partnerChimes:
        typeof rawAudio.partnerChimes === 'boolean' ? rawAudio.partnerChimes : true,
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
      multiplayerWins: nonNegInt(rawStats.multiplayerWins),
      doubleWarsWon: nonNegInt(rawStats.doubleWarsWon),
      warRoyalHeists: nonNegInt(rawStats.warRoyalHeists),
      crazyDrawDeflections: nonNegInt(rawStats.crazyDrawDeflections),
      crazyWildClosers: nonNegInt(rawStats.crazyWildClosers),
      oldMaidTellReads: nonNegInt(rawStats.oldMaidTellReads),
      oldMaidFinalStandOffWins: nonNegInt(rawStats.oldMaidFinalStandOffWins),
      ginPureGins: nonNegInt(rawStats.ginPureGins),
      ginUndercuts: nonNegInt(rawStats.ginUndercuts),
      heartsZeroHands: nonNegInt(rawStats.heartsZeroHands),
      heartsJackDiamonds: nonNegInt(rawStats.heartsJackDiamonds),
      heartsMoonsShot: nonNegInt(rawStats.heartsMoonsShot),
      pokerHandsWon: nonNegInt(rawStats.pokerHandsWon),
      pokerMonsterHands: nonNegInt(rawStats.pokerMonsterHands),
      pokerBluffsWon: nonNegInt(rawStats.pokerBluffsWon),
      pokerHeroCalls: nonNegInt(rawStats.pokerHeroCalls),
      blackjackNaturals: nonNegInt(rawStats.blackjackNaturals),
      blackjackSplitSweeps: nonNegInt(rawStats.blackjackSplitSweeps),
      blackjackDoubleWins: nonNegInt(rawStats.blackjackDoubleWins),
      pokerBankroll:
        typeof rawStats.pokerBankroll === 'number' &&
        Number.isFinite(rawStats.pokerBankroll) &&
        (rawStats.pokerBankrollInitialized === true || rawStats.pokerBankroll !== 1000)
          ? Math.max(0, roundSaveChips(rawStats.pokerBankroll))
          : undefined,
      pokerBankrollInitialized:
        rawStats.pokerBankrollInitialized === true ||
        (typeof rawStats.pokerBankroll === 'number' &&
          Number.isFinite(rawStats.pokerBankroll) &&
          rawStats.pokerBankroll !== 1000),
      blackjackBankroll:
        typeof rawStats.blackjackBankroll === 'number' && Number.isFinite(rawStats.blackjackBankroll)
          ? Math.max(0, roundSaveChips(rawStats.blackjackBankroll))
          : 1000,
    },
    unlockedAchievementIds: Array.isArray(obj.unlockedAchievementIds)
      ? Array.from(
          new Set(
            obj.unlockedAchievementIds
              .filter((x): x is string => typeof x === 'string')
              .map((id) => LEGACY_ACHIEVEMENT_MAP[id] ?? id)
              .filter((id) => VALID_ACHIEVEMENT_IDS.has(id)),
          ),
        )
      : [],
    unlockedCollectorIds,
    dailyHistory,
    dailyStreak: computeDailyStreak(dailyHistory, todayKey),
    rivalReadDossier: normalizeRivalReadDossier(obj.rivalReadDossier),
  };
  migrated.career = normalizeCareerState(obj.career, migrated.stats);
  migrated.clubBankLedger = syncHumanCashWithCareerBankroll(
    normalizeClubBankLedger(obj.clubBankLedger, migrated.career.clubBankroll),
    migrated.career.clubBankroll,
  );
  migrated.celebrationVault = syncCelebrationUnlocksWithCareer(
    normalizeCelebrationVaultState(obj.celebrationVault),
    migrated.clubBankLedger,
    migrated.career.defeatedVenueBosses.length,
  ).vault;
  migrated.seenQuickStartByGame = normalizeSeenQuickStartByGame(obj.seenQuickStartByGame);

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

function safeGetRawStorageItem(storage: Storage): string | null {
  try {
    return storage.getItem(SAVE_STORAGE_KEY);
  } catch {
    return null;
  }
}

function readExistingPersistedStateIfAny(): ExtendedSaveState | null {
  const storage = getStorage();
  if (!storage) {
    return memoryFallbackSave;
  }
  const raw = safeGetRawStorageItem(storage);
  if (
    writeErrorFallbackSave !== null &&
    writeErrorStorageRef === storage &&
    raw === writeErrorRawSnapshot
  ) {
    return writeErrorFallbackSave;
  }
  if (!raw) return null;
  try {
    return migrateSaveState(JSON.parse(raw));
  } catch {
    return null;
  }
}

const EXTENDED_OPTION_KEYS = [
  'gamePace',
  'tablePace',
  'highlightLegalMoves',
  'fourColorSuitMode',
  'preferredSortMode',
  'banterFrequency',
  'manualTableReplies',
  'cameraIntensity',
  'cameraViewMode',
  'broadcastStyle',
  'oddsMode',
  'pacePreset',
  'voiceFoleyEnabled',
  'venueColdOpensEnabled',
  'houseRules',
] as const;

/**
 * When a caller passes a strict `SaveState` (`src/core/types.ts`) whose `profile` omits
 * the extended `GameplayOptions` / `BroadcastPreferences` fields, backfill omitted keys
 * from currently persisted options so unrelated `writeSaveState(bareSave)` calls never
 * wipe user preferences.
 */
function backfillOmittedExtendedOptions(save: SaveState): unknown {
  if (!save || typeof save !== 'object') return save;
  const obj = save as unknown as Record<string, unknown>;
  const rawProfile =
    obj.profile && typeof obj.profile === 'object'
      ? (obj.profile as Record<string, unknown>)
      : {};
  const legacyOpts =
    obj.gameplayOptions && typeof obj.gameplayOptions === 'object'
      ? (obj.gameplayOptions as Record<string, unknown>)
      : obj.options && typeof obj.options === 'object'
        ? (obj.options as Record<string, unknown>)
        : {};

  const rawAudio =
    obj.audio && typeof obj.audio === 'object'
      ? (obj.audio as Record<string, unknown>)
      : {};
  const rawGamePace = rawProfile.gamePace ?? legacyOpts.gamePace;
  const rawPacePreset = rawProfile.pacePreset ?? legacyOpts.pacePreset;
  const rawTablePace = rawProfile.tablePace ?? legacyOpts.tablePace;
  const hasExplicitGamePace = rawGamePace !== undefined;
  const hasExplicitPacePreset = rawPacePreset !== undefined;
  const hasExplicitTablePace = rawTablePace !== undefined;
  const parsedGp = parseStrictGamePace(rawGamePace);
  const parsedPp = parseStrictPacePreset(rawPacePreset);
  const parsedTp: TablePaceSetting | null =
    rawTablePace === 'relaxed' || rawTablePace === 'broadcast' || rawTablePace === 'fast'
      ? rawTablePace
      : null;
  const hasConflictingPacePair =
    (parsedGp !== null && parsedPp !== null && gamePaceToPacePreset(parsedGp) !== parsedPp) ||
    (parsedTp !== null && parsedPp !== null && tablePaceToBroadcastPreset(parsedTp) !== parsedPp);
  const missingKeys = EXTENDED_OPTION_KEYS.filter(
    (k) => rawProfile[k] === undefined && legacyOpts[k] === undefined,
  );
  const missingPartnerChimes = rawAudio.partnerChimes === undefined;
  const missingDossier = obj.rivalReadDossier === undefined;
  const missingClubLedger = obj.clubBankLedger === undefined;
  const missingCelebrationVault = obj.celebrationVault === undefined;
  const missingSeenQuickStart = obj.seenQuickStartByGame === undefined;
  if (
    missingKeys.length === 0 &&
    !missingPartnerChimes &&
    !hasConflictingPacePair &&
    !missingDossier &&
    !missingClubLedger &&
    !missingCelebrationVault &&
    !missingSeenQuickStart
  ) {
    return save;
  }

  const existing = readExistingPersistedStateIfAny();
  if (!existing) return save;

  const patchedProfile: Record<string, unknown> = { ...rawProfile };
  const hasExplicitCameraMode = parseStrictCameraMode(rawProfile.cameraMode) !== null;
  for (const key of missingKeys) {
    // Do not backfill a stale pace counterpart when the caller explicitly supplied another pace field
    if (key === 'pacePreset' && (hasExplicitGamePace || hasExplicitTablePace)) continue;
    if (key === 'gamePace' && (hasExplicitPacePreset || hasExplicitTablePace)) continue;
    if (key === 'tablePace' && (hasExplicitGamePace || hasExplicitPacePreset)) continue;
    // Do not backfill a stale cameraViewMode when caller supplied an explicit cameraMode
    if (key === 'cameraViewMode' && hasExplicitCameraMode) continue;
    patchedProfile[key] = existing.profile[key];
  }
  if (hasConflictingPacePair) {
    if (parsedTp !== null && parsedTp !== existing.profile.tablePace) {
      const nextPreset = tablePaceToBroadcastPreset(parsedTp);
      patchedProfile.tablePace = parsedTp;
      patchedProfile.pacePreset = nextPreset;
      patchedProfile.gamePace = pacePresetToGamePace(nextPreset);
    } else if (parsedGp !== null && parsedGp !== existing.profile.gamePace && parsedPp === existing.profile.pacePreset) {
      const nextPreset = gamePaceToPacePreset(parsedGp);
      patchedProfile.pacePreset = nextPreset;
      patchedProfile.tablePace = broadcastPresetToTablePace(nextPreset);
    } else if (parsedPp !== null && parsedPp !== existing.profile.pacePreset && parsedGp === existing.profile.gamePace) {
      patchedProfile.gamePace = pacePresetToGamePace(parsedPp);
      patchedProfile.tablePace = broadcastPresetToTablePace(parsedPp);
    }
  }
  const patchedAudio: Record<string, unknown> = { ...rawAudio };
  if (missingPartnerChimes && typeof existing.audio.partnerChimes === 'boolean') {
    patchedAudio.partnerChimes = existing.audio.partnerChimes;
  }
  return {
    ...obj,
    ...(missingDossier && existing.rivalReadDossier
      ? { rivalReadDossier: existing.rivalReadDossier }
      : {}),
    ...(missingClubLedger && existing.clubBankLedger
      ? { clubBankLedger: existing.clubBankLedger }
      : {}),
    ...(missingCelebrationVault && existing.celebrationVault
      ? { celebrationVault: existing.celebrationVault }
      : {}),
    ...(missingSeenQuickStart && existing.seenQuickStartByGame
      ? { seenQuickStartByGame: existing.seenQuickStartByGame }
      : {}),
    profile: patchedProfile,
    audio: patchedAudio,
  };
}

export function loadSaveState(): ExtendedSaveState {
  const storage = getStorage();
  if (!storage) {
    return memoryFallbackSave ? migrateSaveState(memoryFallbackSave) : createDefaultSaveState();
  }
  const raw = safeGetRawStorageItem(storage);
  if (writeErrorFallbackSave !== null) {
    if (writeErrorStorageRef === storage && raw === writeErrorRawSnapshot) {
      return migrateSaveState(writeErrorFallbackSave);
    }
    writeErrorFallbackSave = null;
    writeErrorStorageRef = null;
    writeErrorRawSnapshot = null;
  }
  if (!raw) return createDefaultSaveState();
  try {
    const parsed = JSON.parse(raw);
    return migrateSaveState(parsed);
  } catch {
    return createDefaultSaveState();
  }
}

export function writeSaveState(save: SaveState, todayKey?: string): ExtendedSaveState {
  const normalized = migrateSaveState(backfillOmittedExtendedOptions(save), todayKey);
  memoryFallbackSave = normalized;
  const storage = getStorage();
  if (storage) {
    try {
      storage.setItem(SAVE_STORAGE_KEY, JSON.stringify(normalized));
      writeErrorFallbackSave = null;
      writeErrorStorageRef = null;
      writeErrorRawSnapshot = null;
    } catch {
      // Quota or private mode: preserve authoritative in-memory copy for this Storage session
      writeErrorFallbackSave = normalized;
      writeErrorStorageRef = storage;
      writeErrorRawSnapshot = safeGetRawStorageItem(storage);
    }
  }
  return normalized;
}

export function updateSaveProfile(patch: Partial<ExtendedSaveProfile>): ExtendedSaveState {
  const current = loadSaveState();
  const syncedPatch: Partial<ExtendedSaveProfile> = { ...patch };
  if (patch.tablePace !== undefined) {
    const nextTablePace = normalizeTablePace(patch.tablePace);
    const nextPreset = tablePaceToBroadcastPreset(nextTablePace);
    syncedPatch.tablePace = nextTablePace;
    syncedPatch.pacePreset = nextPreset;
    syncedPatch.gamePace = pacePresetToGamePace(nextPreset);
  } else if (patch.pacePreset !== undefined && patch.gamePace === undefined) {
    const nextPreset = normalizePacePreset(patch.pacePreset, current.profile.pacePreset);
    syncedPatch.pacePreset = nextPreset;
    syncedPatch.tablePace = broadcastPresetToTablePace(nextPreset);
    syncedPatch.gamePace = pacePresetToGamePace(nextPreset);
  } else if (patch.gamePace !== undefined && patch.pacePreset === undefined) {
    const nextPace = normalizeGamePace(patch.gamePace, current.profile.gamePace);
    const nextPreset = gamePaceToPacePreset(nextPace);
    syncedPatch.gamePace = nextPace;
    syncedPatch.pacePreset = nextPreset;
    syncedPatch.tablePace = broadcastPresetToTablePace(nextPreset);
  }
  if (patch.cameraViewMode !== undefined) {
    const camPatch = cameraViewModeToProfilePatch(
      patch.cameraViewMode,
      patch.cameraIntensity ?? current.profile.cameraIntensity,
    );
    syncedPatch.cameraViewMode = camPatch.cameraViewMode;
    if (patch.cameraMode === undefined) {
      syncedPatch.cameraMode = camPatch.cameraMode;
    }
    if (patch.cameraIntensity === undefined) {
      syncedPatch.cameraIntensity = camPatch.cameraIntensity;
    }
  } else if (patch.cameraMode !== undefined) {
    const rawPatchCam = patch.cameraMode;
    const isLegacySeated =
      rawPatchCam === 'head_turn_pov' || rawPatchCam === 'topdown' || rawPatchCam === 'seated';
    const nextCamMode: CameraMode = 'eye_level';
    const nextIntensity = isLegacySeated
      ? 'steady'
      : patch.cameraIntensity !== undefined
        ? normalizeCameraIntensity(patch.cameraIntensity, current.profile.cameraIntensity)
        : current.profile.cameraIntensity;
    syncedPatch.cameraMode = nextCamMode;
    syncedPatch.cameraIntensity = nextIntensity;
    syncedPatch.cameraViewMode = isLegacySeated
      ? 'felt_max'
      : resolveCameraViewMode(nextCamMode, nextIntensity);
  } else if (patch.cameraIntensity !== undefined) {
    const nextIntensity = normalizeCameraIntensity(
      patch.cameraIntensity,
      current.profile.cameraIntensity,
    );
    syncedPatch.cameraIntensity = nextIntensity;
    syncedPatch.cameraViewMode = resolveCameraViewMode(current.profile.cameraMode, nextIntensity);
  }
  return writeSaveState({
    ...current,
    profile: {
      ...current.profile,
      ...syncedPatch,
    },
  });
}

export function updateGameplayOptions(patch: Partial<GameplayOptions>): ExtendedSaveState {
  return updateSaveProfile(patch);
}

export function updateBroadcastPreferences(patch: Partial<BroadcastPreferences>): ExtendedSaveState {
  return updateSaveProfile(patch);
}

export function updateHouseRules(patch: Partial<HouseRulesOptions>): ExtendedSaveState {
  const current = loadSaveState();
  const merged = normalizeHouseRules({
    ...getHouseRules(current),
    ...patch,
  });
  return updateSaveProfile({ houseRules: merged });
}

export function updateSaveAudio(patch: Partial<AudioSettings>): ExtendedSaveState {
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
  save: ExtendedSaveState;
  newlyUnlockedAchievements: string[];
  newlyUnlockedCollectors: string[];
  /** Stage 5 Unified Career chip delta awarded on this completion (optional for backward compat). */
  careerDeltaChips?: number;
  careerBreakdownLabel?: string;
  promotedToTier?: string | null;
  careerSnapshot?: CareerSnapshot;
  /** Stage 13 Chunk 1: True when this match victory dethroned the room Boss for the first time! */
  justDefeatedBoss?: boolean;
  /** Stage 13 Chunk 1: First-time Boss Crown Bounty bonus (`$250..$1,500`) included in `careerDeltaChips`. */
  crownBountyAwardedDollars?: number;
  activeBossChallenge?: ActiveBossChallengeSpec | null;
}

export interface UniversalHandMilestones {
  /** Classic War: human won a nested Double War (warDepth >= 2). */
  warDoubleWarWon?: boolean;
  /** Classic War: human captured >= 2 buried Aces or Kings inside one War spoils pile. */
  warRoyalHeist?: boolean;
  /** Crazy Eights: human deflected a rival Draw-2 attack with another 2. */
  crazyDrawDeflected?: boolean;
  /** Crazy Eights: human won the hand by playing a Wild 8 as their final card. */
  crazyWildCloser?: boolean;
  /** Old Maid: human read a live rival tell and drew a clean matching pair. */
  oldMaidTellRead?: boolean;
  /** Old Maid: human escaped the final 2-card standoff and left the rival holding the Queen. */
  oldMaidFinalStandOffWon?: boolean;
  /** Gin Rummy: human went out with 0 deadwood (Gin or Big Gin). */
  ginPureGin?: boolean;
  /** Gin Rummy: human undercut a rival Knock for the +25 bonus. */
  ginUndercut?: boolean;
  /** Hearts: human finished a full 13-trick hand with 0 penalty points. */
  heartsZeroHand?: boolean;
  /** Hearts: human captured the Jack of Diamonds (-10) bonus card. */
  heartsJackDiamonds?: boolean;
  /** Hearts: human successfully Shot the Moon (+26 to all rivals). */
  heartsShotMoon?: boolean;
  /** Texas Hold'em: human won showdown with Full House / Quads / Straight Flush / Royal Flush. */
  pokerMonsterHand?: boolean;
  /** Texas Hold'em: human took down a pot uncontested with a bluff bet/raise. */
  pokerBluffWon?: boolean;
  /** Texas Hold'em: human called down a rival's bluff at Showdown. */
  pokerHeroCall?: boolean;
  /** Casino Blackjack: human hit a two-card Natural 21 Blackjack. */
  blackjackNatural21?: boolean;
  /** Casino Blackjack: human won a Double Down wager against the House. */
  blackjackDoubleWin?: boolean;
  /** Casino Blackjack: human split a pair and won every split hand on the same deal. */
  blackjackSplitSweep?: boolean;
  /** Classic War: human won at least one War clash during the match. */
  warClashWon?: boolean;
  /** Crazy Eights: human emptied hand cleanly for a sweep win. */
  crazyCleanSweep?: boolean;
  /** Gin Rummy: human laid down a 11-card Big Gin (0 deadwood, no layoffs). */
  ginBigGin?: boolean;
  /** Go Fish: human scored a public-memory snipe off a rival's prior ask. */
  goFishMemorySnipe?: boolean;
  /** Texas Hold'em: human won a pot that knocked out a rival stack to $0. */
  pokerKnockout?: boolean;
  /** Optional updated persistent chip bankroll after a Hold'em or Blackjack hand. */
  pokerBankrollAfter?: number;
  /** Signed single-hand Hold'em table net chips (e.g. +57 on a $500 buy-in table -> adds +57 to Club Bankroll without overwriting!). */
  pokerHandNetChips?: number;
  blackjackBankrollAfter?: number;
}

export interface UniversalMatchProgressOptions {
  /** True when the full match ended; false when recording mid-match single-hand dramatic feats. */
  isMatchOver?: boolean;
  isDailyChallenge?: boolean;
  dailyDateKey?: string;
  dailySeed?: number;
  variantId?: string;
  score?: number;
  accuracyPct?: number;
  undosUsed?: number;
  milestones?: UniversalHandMilestones;
  /** Internal flag set by `recordUniversalHandMilestones` so mid-hand feats never inflate round/streak stats. */
  isMidHandMilestoneOnly?: boolean;
  /** Stage 5 Unified Career metadata: seated rivals for H2H record tracking, difficulty, and casino chip deltas. */
  opponents?: MascotId[];
  difficulty?: DifficultyTier;
  worldId?: WorldId;
  /** True on a tie/push hand so Hot Streak holds instead of resetting to 0. */
  isPush?: boolean;
  casinoNetChips?: number;
  potWonChips?: number;
  signatureBonusLabel?: string;
  signatureBonusChips?: number;
}

const ALL_EIGHT_GAMES: readonly GameId[] = [
  'go_fish',
  'classic_war',
  'crazy_eights',
  'old_maid',
  'gin_rummy',
  'hearts',
  'poker_holdem',
  'blackjack',
];

/**
 * Evaluates and awards all 30 balanced 8-game Collector Trophies + unlocks on `save`.
 */
export function evaluateSaveUnlocks(
  save: SaveState,
  context?: {
    fishedWishThisHand?: boolean;
    wonClassicMatch?: boolean;
    wonThreePlayerMatch?: boolean;
    wonMultiplayerMatch?: boolean;
    wonSixMaxPokerMatch?: boolean;
    wonHand?: boolean;
    handScore?: number;
    accuracyPct?: number;
    completedGoFishHand?: boolean;
    milestones?: UniversalHandMilestones;
  },
): SaveProgressionOutcome {
  const next = migrateSaveState(backfillOmittedExtendedOptions(save));
  const newlyUnlockedAchievements: string[] = [];
  const newlyUnlockedCollectors: string[] = [];
  const byGame = next.stats.gamesWonByGame ?? {};
  const m = context?.milestones;

  // --- GO FISH (3) ---
  if (
    context?.completedGoFishHand ||
    (byGame.go_fish ?? 0) >= 1 ||
    next.stats.triosLaid >= 1 ||
    next.stats.booksLaid >= 1
  ) {
    grantAchievement(next, 'first_catch', newlyUnlockedAchievements, newlyUnlockedCollectors);
  }
  if (next.stats.hooksWon >= 3 || next.stats.capsScored >= 1) {
    grantAchievement(next, 'hook_shark', newlyUnlockedAchievements, newlyUnlockedCollectors);
  }
  if (context?.fishedWishThisHand || next.stats.cleanOuts >= 1) {
    grantAchievement(next, 'fished_your_wish', newlyUnlockedAchievements, newlyUnlockedCollectors);
  }

  // --- CLASSIC WAR (3) ---
  if ((byGame.classic_war ?? 0) >= 1) {
    grantAchievement(next, 'war_commander', newlyUnlockedAchievements, newlyUnlockedCollectors);
  }
  if ((next.stats.doubleWarsWon ?? 0) >= 1 || m?.warDoubleWarWon) {
    grantAchievement(next, 'war_double_survivor', newlyUnlockedAchievements, newlyUnlockedCollectors);
  }
  if ((next.stats.warRoyalHeists ?? 0) >= 1 || m?.warRoyalHeist) {
    grantAchievement(next, 'war_royal_heist', newlyUnlockedAchievements, newlyUnlockedCollectors);
  }

  // --- CRAZY EIGHTS (3) ---
  if ((byGame.crazy_eights ?? 0) >= 1) {
    grantAchievement(next, 'crazy_eight_spinner', newlyUnlockedAchievements, newlyUnlockedCollectors);
  }
  if ((next.stats.crazyDrawDeflections ?? 0) >= 1 || m?.crazyDrawDeflected) {
    grantAchievement(next, 'crazy_draw_deflector', newlyUnlockedAchievements, newlyUnlockedCollectors);
  }
  if ((next.stats.crazyWildClosers ?? 0) >= 1 || m?.crazyWildCloser) {
    grantAchievement(next, 'crazy_wild_closer', newlyUnlockedAchievements, newlyUnlockedCollectors);
  }

  // --- OLD MAID (3) ---
  if ((byGame.old_maid ?? 0) >= 1) {
    grantAchievement(next, 'old_maid_escape', newlyUnlockedAchievements, newlyUnlockedCollectors);
  }
  if ((next.stats.oldMaidTellReads ?? 0) >= 1 || m?.oldMaidTellRead) {
    grantAchievement(next, 'old_maid_tell_reader', newlyUnlockedAchievements, newlyUnlockedCollectors);
  }
  if ((next.stats.oldMaidFinalStandOffWins ?? 0) >= 1 || m?.oldMaidFinalStandOffWon) {
    grantAchievement(next, 'old_maid_final_nerve', newlyUnlockedAchievements, newlyUnlockedCollectors);
  }

  // --- GIN RUMMY (3) ---
  if ((byGame.gin_rummy ?? 0) >= 1) {
    grantAchievement(next, 'gin_architect', newlyUnlockedAchievements, newlyUnlockedCollectors);
  }
  if ((next.stats.ginPureGins ?? 0) >= 1 || m?.ginPureGin) {
    grantAchievement(next, 'gin_clean_sweep', newlyUnlockedAchievements, newlyUnlockedCollectors);
  }
  if ((next.stats.ginUndercuts ?? 0) >= 1 || m?.ginUndercut) {
    grantAchievement(next, 'gin_undercut_bandit', newlyUnlockedAchievements, newlyUnlockedCollectors);
  }

  // --- HEARTS (3) ---
  if ((byGame.hearts ?? 0) >= 1) {
    grantAchievement(next, 'hearts_strategist', newlyUnlockedAchievements, newlyUnlockedCollectors);
  }
  if (
    (next.stats.heartsJackDiamonds ?? 0) >= 1 ||
    (next.stats.heartsZeroHands ?? 0) >= 1 ||
    m?.heartsJackDiamonds ||
    m?.heartsZeroHand
  ) {
    grantAchievement(next, 'hearts_jack_hunter', newlyUnlockedAchievements, newlyUnlockedCollectors);
  }
  if ((next.stats.heartsMoonsShot ?? 0) >= 1 || m?.heartsShotMoon) {
    grantAchievement(next, 'hearts_moon_shooter', newlyUnlockedAchievements, newlyUnlockedCollectors);
  }

  // --- TEXAS HOLD'EM POKER (3) ---
  if ((next.stats.pokerMonsterHands ?? 0) >= 1 || m?.pokerMonsterHand) {
    grantAchievement(next, 'poker_monster_hand', newlyUnlockedAchievements, newlyUnlockedCollectors);
  }
  if ((next.stats.pokerBluffsWon ?? 0) >= 1 || m?.pokerBluffWon || (byGame.poker_holdem ?? 0) >= 1) {
    grantAchievement(next, 'poker_stone_bluff', newlyUnlockedAchievements, newlyUnlockedCollectors);
  }
  if ((next.stats.pokerHeroCalls ?? 0) >= 1 || m?.pokerHeroCall || context?.wonSixMaxPokerMatch) {
    grantAchievement(next, 'poker_hero_call', newlyUnlockedAchievements, newlyUnlockedCollectors);
  }

  // --- CASINO BLACKJACK (3) ---
  if ((next.stats.blackjackNaturals ?? 0) >= 1 || m?.blackjackNatural21) {
    grantAchievement(next, 'blackjack_natural_21', newlyUnlockedAchievements, newlyUnlockedCollectors);
  }
  if ((next.stats.blackjackDoubleWins ?? 0) >= 1 || m?.blackjackDoubleWin) {
    grantAchievement(next, 'blackjack_double_win', newlyUnlockedAchievements, newlyUnlockedCollectors);
  }
  if ((next.stats.blackjackSplitSweeps ?? 0) >= 1 || m?.blackjackSplitSweep) {
    grantAchievement(next, 'blackjack_split_sweep', newlyUnlockedAchievements, newlyUnlockedCollectors);
  }

  // --- CLUB & CROSS-GAME MASTERY (6) ---
  if (
    context?.wonThreePlayerMatch ||
    context?.wonMultiplayerMatch ||
    (next.stats.multiplayerWins ?? 0) >= 1 ||
    (byGame.hearts ?? 0) >= 1
  ) {
    grantAchievement(next, 'three_player_champ', newlyUnlockedAchievements, newlyUnlockedCollectors);
  }
  if (Object.values(next.dailyHistory).some((d) => d.completed)) {
    grantAchievement(next, 'daily_regular', newlyUnlockedAchievements, newlyUnlockedCollectors);
  }
  if (next.dailyStreak >= 3) {
    grantAchievement(next, 'streak_keeper', newlyUnlockedAchievements, newlyUnlockedCollectors);
  }
  if (next.stats.bestWinStreak >= 3 || next.stats.winStreak >= 3) {
    grantAchievement(next, 'hot_hand_streak', newlyUnlockedAchievements, newlyUnlockedCollectors);
  }
  const distinctGamesWon = ALL_EIGHT_GAMES.filter((gid) => (byGame[gid] ?? 0) >= 1).length;
  if (distinctGamesWon >= 3) {
    grantAchievement(next, 'six_game_tour', newlyUnlockedAchievements, newlyUnlockedCollectors);
  }
  if (distinctGamesWon >= ALL_EIGHT_GAMES.length) {
    grantAchievement(next, 'grand_slam_six', newlyUnlockedAchievements, newlyUnlockedCollectors);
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
  const next = migrateSaveState(backfillOmittedExtendedOptions(save));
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
  const saved = writeSaveState(outcome.save, todayKey);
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
      if (state.config.playerCount >= 3) {
        save.stats.multiplayerWins = (save.stats.multiplayerWins ?? 0) + 1;
      }
    } else if (analysis.winnerId !== 'draw') {
      save.stats.winStreak = 0;
    }
  }

  const outcome = evaluateSaveUnlocks(save, {
    completedGoFishHand: true,
    fishedWishThisHand,
    wonClassicMatch: humanWonMatch && state.config.rulePreset === 'classic',
    wonThreePlayerMatch: humanWonMatch && state.config.playerCount === 3,
    wonMultiplayerMatch: humanWonMatch && state.config.playerCount >= 3,
    wonHand: analysis.winnerId === humanId,
    handScore: humanScore,
    accuracyPct: analysis.totalDecisions > 0 ? analysis.decisionAccuracyPct : undefined,
  });

  const careerRes = applyCareerPayoutToSave(outcome.save, {
    gameId: 'go_fish',
    won: isMatchOver ? humanWonMatch : analysis.winnerId === humanId,
    isMatchOver,
    playerCount: state.config.playerCount,
    difficulty: state.config.difficulty,
    worldId: state.config.worldId,
    opponents: state.config.opponents,
    signatureBonusChips:
      handHooksWon > 0 ? 60 : handCleanOuts > 0 ? 50 : handBooks >= 3 ? 40 : 0,
    signatureBonusLabel:
      handHooksWon > 0
        ? 'Hook ×2 Bonus'
        : handCleanOuts > 0
          ? 'Clean-Out Bonus'
          : handBooks >= 3
            ? 'Book Run'
            : undefined,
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
        gameId: 'go_fish',
        variantId: state.config.rulePreset,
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
    careerDeltaChips: careerRes.deltaChips,
    careerBreakdownLabel: careerRes.breakdownLabel,
    promotedToTier: careerRes.promotedToTier,
    careerSnapshot: getCareerSnapshot(save),
    justDefeatedBoss: careerRes.justDefeatedBoss,
    crownBountyAwardedDollars: careerRes.crownBountyAwardedDollars,
    activeBossChallenge: careerRes.activeBossChallenge,
  };
}

function applyMilestonesToStats(
  stats: ExtendedSaveState['stats'],
  milestones?: UniversalHandMilestones,
): void {
  if (!milestones) return;
  if (milestones.warDoubleWarWon) stats.doubleWarsWon = (stats.doubleWarsWon ?? 0) + 1;
  if (milestones.warRoyalHeist) stats.warRoyalHeists = (stats.warRoyalHeists ?? 0) + 1;
  if (milestones.crazyDrawDeflected) {
    stats.crazyDrawDeflections = (stats.crazyDrawDeflections ?? 0) + 1;
  }
  if (milestones.crazyWildCloser) stats.crazyWildClosers = (stats.crazyWildClosers ?? 0) + 1;
  if (milestones.oldMaidTellRead) stats.oldMaidTellReads = (stats.oldMaidTellReads ?? 0) + 1;
  if (milestones.oldMaidFinalStandOffWon) {
    stats.oldMaidFinalStandOffWins = (stats.oldMaidFinalStandOffWins ?? 0) + 1;
  }
  if (milestones.ginPureGin) stats.ginPureGins = (stats.ginPureGins ?? 0) + 1;
  if (milestones.ginUndercut) stats.ginUndercuts = (stats.ginUndercuts ?? 0) + 1;
  if (milestones.heartsZeroHand) stats.heartsZeroHands = (stats.heartsZeroHands ?? 0) + 1;
  if (milestones.heartsJackDiamonds) stats.heartsJackDiamonds = (stats.heartsJackDiamonds ?? 0) + 1;
  if (milestones.heartsShotMoon) stats.heartsMoonsShot = (stats.heartsMoonsShot ?? 0) + 1;
  if (milestones.pokerMonsterHand) stats.pokerMonsterHands = (stats.pokerMonsterHands ?? 0) + 1;
  if (milestones.pokerBluffWon) stats.pokerBluffsWon = (stats.pokerBluffsWon ?? 0) + 1;
  if (milestones.pokerHeroCall) stats.pokerHeroCalls = (stats.pokerHeroCalls ?? 0) + 1;
  if (milestones.blackjackNatural21) stats.blackjackNaturals = (stats.blackjackNaturals ?? 0) + 1;
  if (milestones.blackjackDoubleWin) stats.blackjackDoubleWins = (stats.blackjackDoubleWins ?? 0) + 1;
  if (milestones.blackjackSplitSweep) {
    stats.blackjackSplitSweeps = (stats.blackjackSplitSweeps ?? 0) + 1;
  }
  if (
    typeof milestones.pokerBankrollAfter === 'number' &&
    Number.isFinite(milestones.pokerBankrollAfter)
  ) {
    stats.pokerBankroll = Math.max(0, roundSaveChips(milestones.pokerBankrollAfter));
    stats.pokerBankrollInitialized = true;
  }
  if (
    typeof milestones.blackjackBankrollAfter === 'number' &&
    Number.isFinite(milestones.blackjackBankrollAfter)
  ) {
    stats.blackjackBankroll = Math.max(0, roundSaveChips(milestones.blackjackBankrollAfter));
  }
}

export function updateSavedCasinoBankroll(
  gameId: 'poker_holdem' | 'blackjack',
  chips: number,
  options?: { isRebuy?: boolean; preserveCareerStats?: boolean },
): ExtendedSaveState {
  const save = loadSaveState();
  const clamped = Math.max(0, roundSaveChips(Number.isFinite(chips) ? chips : DEFAULT_CLUB_BANKROLL));
  const prevBankroll = save.career?.clubBankroll ?? save.stats.blackjackBankroll ?? DEFAULT_CLUB_BANKROLL;
  const delta = roundSaveChips(clamped - prevBankroll);
  if (gameId === 'poker_holdem') {
    save.stats.pokerBankroll = clamped;
    save.stats.pokerBankrollInitialized = true;
    save.stats.blackjackBankroll = clamped;
  } else {
    save.stats.blackjackBankroll = clamped;
    if (save.stats.pokerBankrollInitialized) {
      save.stats.pokerBankroll = clamped;
    }
  }
  const career = normalizeCareerState(save.career, save.stats);
  career.clubBankroll = clamped;
  // Stage 7 [BUG-S7-08]: Free table rebuys / bankroll snapshots MUST NEVER inflate lifetimeEarnings,
  // netCareerProfit, bestSinglePayday, or falsely promote careerTierIndex!
  if (delta !== 0 && !options?.isRebuy && !options?.preserveCareerStats) {
    career.netCareerProfit += delta;
    if (delta > 0) {
      career.lifetimeEarnings += delta;
      career.bestSinglePayday = Math.max(career.bestSinglePayday, delta);
      career.careerTierIndex = Math.max(
        career.careerTierIndex,
        resolveCareerTierIndex(career.lifetimeEarnings),
      );
    }
  }
  save.career = career;
  return writeSaveState(save);
}

export interface ComputeClassicClubPayoutInput {
  gameId: GameId;
  won: boolean;
  isMatchOver: boolean;
  playerCount?: number;
  difficulty?: DifficultyTier;
  /** Signed chip net delta for Poker / Blackjack (used directly when provided). */
  casinoNetChips?: number;
  /** Optional bonus chips for signature feats (Shoot the Moon, Gin, Undercut, Double War, Hook x2). */
  signatureBonusChips?: number;
  signatureBonusLabel?: string;
  /** Optional milestones used to infer signature bonuses automatically when explicit bonus omitted. */
  milestones?: UniversalHandMilestones;
}

export function computeClassicClubPayout(input: ComputeClassicClubPayoutInput): {
  payoutChips: number;
  breakdownLabel: string;
} {
  if (
    (input.gameId === 'poker_holdem' || input.gameId === 'blackjack') &&
    typeof input.casinoNetChips === 'number' &&
    Number.isFinite(input.casinoNetChips)
  ) {
    const net = roundSaveChips(input.casinoNetChips);
    const inferredPokerBounty =
      input.gameId === 'poker_holdem' && input.won
        ? inferSignatureBonusFromMilestones(input.milestones)
        : { chips: 0 };
    const bountyChips =
      input.gameId === 'poker_holdem' && input.won
        ? Math.max(0, Math.round(input.signatureBonusChips ?? inferredPokerBounty.chips))
        : 0;
    const bountyLabel = input.signatureBonusLabel ?? inferredPokerBounty.label;
    const total = roundSaveChips(net + bountyChips);
    const sign = total >= 0 ? '+' : '-';
    const absUsd = formatSaveUsd(total);
    const gameLabel = input.gameId === 'poker_holdem' ? 'Hold’em' : 'Blackjack';
    return {
      payoutChips: total,
      breakdownLabel:
        bountyChips > 0 && bountyLabel
          ? `${gameLabel} ${sign}${absUsd} (incl. ${bountyLabel} +$${bountyChips})`
          : total === 0
            ? `${gameLabel} Push ($0)`
            : `${gameLabel} ${sign}${absUsd}`,
    };
  }

  const players = Math.max(2, Math.min(6, input.playerCount ?? 2));
  const diffMult =
    input.difficulty === 'master' ? 1.5 : input.difficulty === 'relaxed' ? 0.85 : 1.0;
  const seatMult = 1 + (players - 2) * 0.25;
  const inferred = inferSignatureBonusFromMilestones(input.milestones);
  const sigBonus = Math.max(0, Math.round(input.signatureBonusChips ?? inferred.chips));
  const sigLabel = input.signatureBonusLabel ?? inferred.label;

  let baseChips = 0;
  if (input.won) {
    baseChips = input.isMatchOver
      ? Math.round((150 * seatMult * diffMult) / 5) * 5
      : Math.round((50 * seatMult * diffMult) / 5) * 5;
  } else if (input.isMatchOver && players >= 3) {
    // Table participation / runner-up purse on multi-rival matches so long sessions stay rewarding
    baseChips = 20;
  }

  const total = baseChips + sigBonus;
  const labelCore = input.won
    ? input.isMatchOver
      ? 'Club Match Prize'
      : 'Hand Prize'
    : baseChips > 0
      ? 'Table Purse'
      : 'No Prize';
  const breakdownLabel =
    sigBonus > 0 && sigLabel
      ? `${labelCore} + ${sigLabel} (+$${total})`
      : total > 0
        ? `${labelCore} +$${total}`
        : labelCore;
  return { payoutChips: total, breakdownLabel };
}

export interface RecordMatchCareerPayoutInput {
  gameId: GameId;
  won: boolean;
  /** True on a tie/push hand so Hot Streak holds instead of resetting to 0. */
  isPush?: boolean;
  isMatchOver?: boolean;
  playerCount?: number;
  difficulty?: DifficultyTier;
  worldId?: WorldId;
  opponents?: MascotId[];
  /** Signed casino chip net delta for Hold'em / Blackjack (or explicit classic chip override). */
  casinoNetChips?: number;
  /** Optional pot size won (updates `biggestPotWon`). */
  potWonChips?: number;
  /** Optional explicit bankroll snapshot after a Poker/BJ hand (authoritative sync). */
  bankrollAfterOverride?: number;
  signatureBonusChips?: number;
  signatureBonusLabel?: string;
  /** Optional milestones used to derive automatic signature bonuses when none explicitly passed. */
  milestones?: UniversalHandMilestones;
}

function inferSignatureBonusFromMilestones(
  milestones?: UniversalHandMilestones,
): { chips: number; label?: string } {
  if (!milestones) return { chips: 0 };
  if (milestones.pokerKnockout) return { chips: 150, label: 'Knockout Bounty' };
  if (milestones.pokerBluffWon) return { chips: 100, label: 'Bluff Master' };
  if (milestones.pokerHeroCall) return { chips: 100, label: 'Hero Call Bounty' };
  if (milestones.pokerMonsterHand) return { chips: 150, label: 'Monster Hand' };
  if (milestones.goFishMemorySnipe) return { chips: 75, label: 'Memory Snipe' };
  if (milestones.heartsShotMoon) return { chips: 250, label: 'Shot the Moon' };
  if (milestones.ginUndercut) return { chips: 150, label: 'Gin Undercut' };
  if (milestones.ginBigGin) return { chips: 150, label: 'Big Gin Bounty' };
  if (milestones.ginPureGin) return { chips: 100, label: 'Pure Gin' };
  if (milestones.warDoubleWarWon) return { chips: 120, label: 'Double War' };
  if (milestones.warRoyalHeist) return { chips: 75, label: 'Royal Spoils' };
  if (milestones.warClashWon) return { chips: 50, label: 'War Spoils' };
  if (milestones.oldMaidFinalStandOffWon) return { chips: 75, label: 'Final-2 Escape' };
  if (milestones.oldMaidTellRead) return { chips: 50, label: 'Tell-Hunter Read' };
  if (milestones.heartsZeroHand) return { chips: 60, label: 'Clean Hearts Hand' };
  if (milestones.crazyWildCloser) return { chips: 50, label: 'Wild-8 Closer' };
  if (milestones.crazyCleanSweep) return { chips: 40, label: 'Clean Sweep' };
  if (milestones.heartsJackDiamonds) return { chips: 40, label: 'Jack of Diamonds' };
  return { chips: 0 };
}

function applyCareerPayoutToSave(
  save: ExtendedSaveState,
  input: RecordMatchCareerPayoutInput,
): {
  deltaChips: number;
  breakdownLabel: string;
  promotedToTier: string | null;
  justDefeatedBoss: boolean;
  crownBountyAwardedDollars: number;
  activeBossChallenge: ActiveBossChallengeSpec | null;
  repaidToBankDollars: number;
  clearedFullBankTab: boolean;
} {
  const career = normalizeCareerState(save.career, save.stats);
  const prevBankroll = career.clubBankroll;
  const effectiveCasinoNetChips =
    typeof input.casinoNetChips === 'number' && Number.isFinite(input.casinoNetChips)
      ? input.casinoNetChips
      : (input.gameId === 'poker_holdem' || input.gameId === 'blackjack') &&
          typeof input.bankrollAfterOverride === 'number' &&
          Number.isFinite(input.bankrollAfterOverride)
        ? roundSaveChips(input.bankrollAfterOverride - prevBankroll)
        : undefined;
  const inferredSig = inferSignatureBonusFromMilestones(input.milestones);
  const sigChips = input.signatureBonusChips ?? inferredSig.chips;
  const sigLabel = input.signatureBonusLabel ?? inferredSig.label;
  const computed = computeClassicClubPayout({
    gameId: input.gameId,
    won: input.won,
    isMatchOver: input.isMatchOver ?? true,
    playerCount: input.playerCount,
    difficulty: input.difficulty,
    casinoNetChips: effectiveCasinoNetChips,
    signatureBonusChips: sigChips,
    signatureBonusLabel: sigLabel,
  });

  // Pillar 3: Cross-game Push-Your-Luck Hot Streak (1x / 1.5x / 2x / 3x — holds on push, resets on loss!)
  const isPush =
    Boolean(input.isPush) ||
    (!input.won &&
      effectiveCasinoNetChips === 0 &&
      (input.gameId === 'poker_holdem' || input.gameId === 'blackjack'));
  if (input.won) {
    career.hotStreakCount = nonNegInt(career.hotStreakCount, 0) + 1;
  } else if (!isPush) {
    career.hotStreakCount = 0;
  }
  career.hotStreakMultiplier = resolveHotStreakMultiplier(career.hotStreakCount);

  const applyStreakMult =
    input.won &&
    career.hotStreakMultiplier > 1 &&
    computed.payoutChips > 0 &&
    typeof input.bankrollAfterOverride !== 'number';
  let deltaChips = applyStreakMult
    ? roundSaveChips(computed.payoutChips * career.hotStreakMultiplier)
    : roundSaveChips(computed.payoutChips);
  let effectiveBreakdownLabel =
    applyStreakMult
      ? `${computed.breakdownLabel} · ${career.hotStreakMultiplier}× Streak`
      : computed.breakdownLabel;
  const prevTier = career.careerTierIndex;

  // Stage 10 Extension (`step_24`) + Stage 13 Chunk 1 Living 6-Room Boss Tour Crown Bounty (`+$250..+$1,500`):
  // First-time victory against a room's reigning Boss mascot in their home room unlocks the Venue Boss Crown
  // AND awards the scaled Crown Bounty bonus on full match victory (`input.isMatchOver !== false`).
  let justDefeatedBoss = false;
  let crownBountyAwardedDollars = 0;
  let activeBossChallenge: ActiveBossChallengeSpec | null = null;
  if (
    input.gameId !== 'blackjack' &&
    input.worldId &&
    input.opponents &&
    input.opponents.length > 0
  ) {
    const canonWorld = resolveWorldId(input.worldId);
    const boss = VENUE_BOSS_BY_WORLD[canonWorld];
    const beatBossSeat = Boolean(boss && input.opponents.includes(boss.mascotId));
    const wasAlreadyCrowned = career.defeatedVenueBosses.includes(canonWorld);
    if (
      input.won &&
      beatBossSeat &&
      VALID_CANONICAL_WORLDS_FOR_SAVE.has(canonWorld) &&
      !wasAlreadyCrowned
    ) {
      career.defeatedVenueBosses = [...career.defeatedVenueBosses, canonWorld];
      justDefeatedBoss = true;
      if (input.isMatchOver !== false) {
        crownBountyAwardedDollars = VENUE_BOSS_CROWN_BOUNTY_BY_WORLD[canonWorld] ?? 0;
        if (crownBountyAwardedDollars > 0) {
          deltaChips = roundSaveChips(deltaChips + crownBountyAwardedDollars);
          effectiveBreakdownLabel = `${effectiveBreakdownLabel} · 👑 Boss Crown +$${crownBountyAwardedDollars}`;
        }
      }
    }
    if (beatBossSeat) {
      save.career = career;
      activeBossChallenge =
        resolveActiveBossChallenge({
          gameId: input.gameId,
          worldId: canonWorld,
          opponents: input.opponents,
          save,
          justDefeatedBoss,
          alreadyCrownedOverride: wasAlreadyCrowned || justDefeatedBoss,
        })?.activeBossChallenge ?? null;
    }
  }

  if (typeof input.bankrollAfterOverride === 'number' && Number.isFinite(input.bankrollAfterOverride)) {
    career.clubBankroll = Math.max(0, roundSaveChips(input.bankrollAfterOverride + crownBountyAwardedDollars));
  } else {
    career.clubBankroll = Math.max(0, roundSaveChips(career.clubBankroll + deltaChips));
  }
  // Stage 11 Shared Closure (`step_147`): Never display/persist `CLUB $0` after a Hold'em preflop fold
  // while Hero still holds live Hold'em table chips (`pokerBankrollAfter > 0`), without overwriting
  // healthy `$1,000+` unified Club Bankrolls with a `$500` table buy-in stack!
  if (
    input.gameId === 'poker_holdem' &&
    career.clubBankroll <= 0 &&
    typeof input.milestones?.pokerBankrollAfter === 'number' &&
    Number.isFinite(input.milestones.pokerBankrollAfter) &&
    input.milestones.pokerBankrollAfter > 0
  ) {
    career.clubBankroll = Math.max(0, roundSaveChips(input.milestones.pokerBankrollAfter));
  }

  // Keep casino bankroll fields 1:1 synced with unified Club Bankroll!
  save.stats.blackjackBankroll = career.clubBankroll;
  if (input.gameId === 'poker_holdem' || save.stats.pokerBankrollInitialized) {
    save.stats.pokerBankroll = career.clubBankroll;
    save.stats.pokerBankrollInitialized = true;
  }

  career.netCareerProfit = roundSaveChips(career.netCareerProfit + deltaChips);
  if (deltaChips > 0) {
    career.lifetimeEarnings = roundSaveChips(career.lifetimeEarnings + deltaChips);
    career.bestSinglePayday = Math.max(career.bestSinglePayday, deltaChips);
  }
  if (typeof input.potWonChips === 'number' && Number.isFinite(input.potWonChips) && input.potWonChips > 0) {
    career.biggestPotWon = Math.max(career.biggestPotWon, Math.floor(input.potWonChips));
  }

  career.lastHandCareerDelta = deltaChips;
  career.lastHandCareerLabel = effectiveBreakdownLabel;

  const nextTier = Math.max(prevTier, resolveCareerTierIndex(career.lifetimeEarnings));
  career.careerTierIndex = nextTier;
  const promotedToTier = nextTier > prevTier ? CLUB_TOUR_STOPS[nextTier].title : null;

  // Update per-game career stats
  const prevGame = career.gameRecords[input.gameId] ?? {
    played: 0,
    wins: 0,
    losses: 0,
    netChips: 0,
    bestPayday: 0,
  };
  career.gameRecords[input.gameId] = {
    played: prevGame.played + 1,
    wins: prevGame.wins + (input.won ? 1 : 0),
    losses: prevGame.losses + (input.won || isPush ? 0 : 1),
    netChips: roundSaveChips(prevGame.netChips + deltaChips),
    bestPayday: Math.max(prevGame.bestPayday, deltaChips > 0 ? deltaChips : 0),
  };

  // Update per-rival head-to-head records across seated rivals
  const uniqueOpponents = Array.from(
    new Set((input.opponents ?? []).filter((m): m is MascotId => VALID_MASCOT_IDS_FOR_SAVE.has(m))),
  );
  if (uniqueOpponents.length > 0) {
    // Stage 12 [S12-PRE-05]: Keep 2-decimal precision (`roundSaveChips`) so Natural 21 `.50` profits stay 100% consistent.
    const shareChips = roundSaveChips(deltaChips / uniqueOpponents.length);
    for (const opp of uniqueOpponents) {
      const prevRival = career.rivalRecords[opp] ?? { wins: 0, losses: 0, netChips: 0 };
      career.rivalRecords[opp] = {
        wins: prevRival.wins + (input.won ? 1 : 0),
        losses: prevRival.losses + (input.won || isPush ? 0 : 1),
        netChips: roundSaveChips(prevRival.netChips + shareChips),
      };
    }
  }

  // Stage 14 (Chunk 2): Live Club Bank 50% Automatic Debt-Repayment Sweep + 10-Rival Financial Life!
  const activeWorld = resolveWorldId(input.worldId ?? 'park_bench');
  let ledger = syncHumanCashWithCareerBankroll(
    normalizeClubBankLedger(save.clubBankLedger, prevBankroll),
    career.clubBankroll,
  );
  let repaidToBankDollars = 0;
  let clearedFullBankTab = false;
  if (deltaChips > 0 && ledger.accounts.human.bankDebt > 0) {
    const sweepRes = sweepWinningsToClubBank(ledger, 'human', deltaChips, {
      worldId: activeWorld,
      gameId: input.gameId,
    });
    ledger = sweepRes.ledger;
    if (sweepRes.receipt && sweepRes.receipt.repaidAmount > 0) {
      repaidToBankDollars = sweepRes.receipt.repaidAmount;
      clearedFullBankTab = sweepRes.receipt.clearedFullTab;
      career.clubBankroll = Math.max(0, roundSaveChips(ledger.accounts.human.ownCash));
      save.stats.blackjackBankroll = career.clubBankroll;
      if (input.gameId === 'poker_holdem' || save.stats.pokerBankrollInitialized) {
        save.stats.pokerBankroll = career.clubBankroll;
        save.stats.pokerBankrollInitialized = true;
      }
      effectiveBreakdownLabel = clearedFullBankTab
        ? `${effectiveBreakdownLabel} · 🏦 Tab Cleared (-$${repaidToBankDollars})`
        : `${effectiveBreakdownLabel} · 🏦 Bank Sweep -$${repaidToBankDollars}`;
      career.lastHandCareerLabel = effectiveBreakdownLabel;
    }
  }
  if (input.isMatchOver !== false && uniqueOpponents.length > 0 && input.gameId !== 'blackjack') {
    const rivalBuyIn = resolveUniversalTableBuyIn(input.gameId, activeWorld, 'standard');
    if (input.won) {
      for (const opp of uniqueOpponents) {
        if (ledger.accounts[opp].ownCash < rivalBuyIn) {
          ledger = issueAutomaticBankMarker(ledger, opp, {
            requiredCash: rivalBuyIn,
            worldId: activeWorld,
            gameId: input.gameId,
            reason: 'match_buy_in_shortfall',
          }).ledger;
        }
        ledger = {
          ...ledger,
          accounts: {
            ...ledger.accounts,
            [opp]: {
              ...ledger.accounts[opp],
              ownCash: Math.max(0, roundSaveChips(ledger.accounts[opp].ownCash - rivalBuyIn)),
            },
          },
        };
        ledger = normalizeClubBankLedger(ledger, career.clubBankroll);
      }
    } else if (!isPush) {
      const topRival = uniqueOpponents[0];
      const rivalProfit = rivalBuyIn * uniqueOpponents.length;
      ledger.accounts[topRival].ownCash = roundSaveChips(
        ledger.accounts[topRival].ownCash + rivalProfit,
      );
      ledger = normalizeClubBankLedger(ledger, career.clubBankroll);
      if (ledger.accounts[topRival].bankDebt > 0) {
        ledger = sweepWinningsToClubBank(ledger, topRival, rivalProfit, {
          worldId: activeWorld,
          gameId: input.gameId,
        }).ledger;
      }
    }
    ledger = advanceOffTableRivalLedgers(ledger, ['human', ...uniqueOpponents], {
      worldId: activeWorld,
      seed: Math.max(1, save.stats.gamesPlayed * 97 + Math.round(Math.abs(deltaChips)) + 7),
    }).ledger;
  }

  save.career = career;
  save.clubBankLedger = syncHumanCashWithCareerBankroll(ledger, career.clubBankroll);
  save.celebrationVault = syncCelebrationUnlocksWithCareer(
    normalizeCelebrationVaultState(save.celebrationVault),
    save.clubBankLedger,
    career.defeatedVenueBosses.length,
  ).vault;
  return {
    deltaChips,
    breakdownLabel: effectiveBreakdownLabel,
    promotedToTier,
    justDefeatedBoss,
    crownBountyAwardedDollars,
    activeBossChallenge,
    repaidToBankDollars,
    clearedFullBankTab,
  };
}

export function getCareerSnapshot(
  save?: SaveState | null,
  todayKey: string = getLocalDateKey(),
): CareerSnapshot {
  const resolvedSave = save ? migrateSaveState(save, todayKey) : loadSaveState();
  const career = normalizeCareerState(resolvedSave.career, resolvedSave.stats);
  const tierIdx = Math.max(0, Math.min(CLUB_TOUR_STOPS.length - 1, career.careerTierIndex));
  const currentStop = CLUB_TOUR_STOPS[tierIdx];
  const nextStop = tierIdx + 1 < CLUB_TOUR_STOPS.length ? CLUB_TOUR_STOPS[tierIdx + 1] : null;
  const span = nextStop ? Math.max(1, nextStop.minEarnings - currentStop.minEarnings) : 1;
  const tierSpanProgress01 = nextStop
    ? Math.max(0, Math.min(1, (career.lifetimeEarnings - currentStop.minEarnings) / span))
    : 1;
  // Stage 12 [S12-PRE-05]: Align `tourProgress01` 1:1 with cumulative `($lifetimeEarnings / $nextTourTarget)` so
  // e.g. `($12,693 / $18,000)` shows `71%` instead of confusing tier-relative `41%`!
  const tourProgress01 = nextStop
    ? Math.max(0, Math.min(1, career.lifetimeEarnings / Math.max(1, nextStop.minEarnings)))
    : 1;

  const defeatedBossSet = new Set<CanonicalWorldId>(career.defeatedVenueBosses);
  const allTourStops: ClubTourStopStatus[] = CLUB_TOUR_STOPS.map((stop) => {
    const boss = VENUE_BOSS_BY_WORLD[stop.worldId];
    const sig = VENUE_BOSS_SIGNATURE_MATCH_BY_WORLD[stop.worldId];
    const mascotDef = getMascotDef(boss.mascotId);
    const bossDefeated = defeatedBossSet.has(stop.worldId);
    return {
      ...stop,
      unlocked: stop.index <= tierIdx || bossDefeated,
      isCurrent: stop.index === tierIdx,
      bossMascotId: boss.mascotId,
      bossName: mascotDef.name,
      bossTitle: boss.title,
      signatureGameId: sig.gameId,
      crownBountyDollars: VENUE_BOSS_CROWN_BOUNTY_BY_WORLD[stop.worldId],
      bossDefeated,
    };
  });
  const nextUncrownedStop =
    CLUB_TOUR_STOPS.find((s) => !defeatedBossSet.has(s.worldId)) ??
    CLUB_TOUR_STOPS[CLUB_TOUR_STOPS.length - 1];
  const nextBossChallenge = buildBossTourChallengeConfigForWorld(
    nextUncrownedStop.worldId,
    career.defeatedVenueBosses,
  );

  const perGameStats: GameCareerRecord[] = ALL_EIGHT_GAMES.map((gid) => {
    const rec = career.gameRecords[gid];
    const fallbackWins = resolvedSave.stats.gamesWonByGame?.[gid] ?? 0;
    const wins = Math.max(rec?.wins ?? 0, fallbackWins);
    const losses = rec?.losses ?? 0;
    return {
      gameId: gid,
      played: Math.max(rec?.played ?? 0, wins + losses),
      wins,
      losses,
      netChips: rec?.netChips ?? 0,
      bestPayday: rec?.bestPayday ?? 0,
    };
  });

  const rivalRecordMap = {} as Record<MascotId, { wins: number; losses: number; netChips: number }>;
  const rivalRecords: RivalCareerRecord[] = [];
  for (const mascotId of ALL_TEN_MASCOTS_CAREER) {
    const rec = career.rivalRecords[mascotId] ?? { wins: 0, losses: 0, netChips: 0 };
    rivalRecordMap[mascotId] = { ...rec };
    rivalRecords.push({
      rivalId: mascotId,
      wins: rec.wins,
      losses: rec.losses,
      netChips: rec.netChips,
    });
  }

  const isBusted = career.clubBankroll <= 0;
  const claimedToday = career.lastDailyReloadDateKey === todayKey;
  const canClaimDailyReload = isBusted || (!claimedToday && career.clubBankroll < DAILY_HOUSE_RELOAD_FLOOR);
  const dailyReloadAmount = isBusted
    ? DAILY_HOUSE_RELOAD_FLOOR
    : canClaimDailyReload
      ? Math.max(DAILY_HOUSE_RELOAD_AMOUNT, DAILY_HOUSE_RELOAD_FLOOR - career.clubBankroll)
      : 0;

  const syncedLedger = syncHumanCashWithCareerBankroll(
    normalizeClubBankLedger(resolvedSave.clubBankLedger, career.clubBankroll),
    career.clubBankroll,
  );
  const clubBankVault = getClubBankVaultSummary(syncedLedger, currentStop.worldId);
  const celebrationVault = syncCelebrationUnlocksWithCareer(
    normalizeCelebrationVaultState(resolvedSave.celebrationVault),
    syncedLedger,
    career.defeatedVenueBosses.length,
  ).vault;

  return {
    clubBankroll: career.clubBankroll,
    lifetimeEarnings: career.lifetimeEarnings,
    netCareerProfit: career.netCareerProfit,
    bestSinglePayday: career.bestSinglePayday,
    bestPayday: career.bestSinglePayday,
    biggestPotWon: career.biggestPotWon,
    careerTier: currentStop.title,
    tourTier: currentStop.title,
    tourIndex: tierIdx,
    tourStopName: currentStop.title,
    tourWorldId: currentStop.worldId,
    nextTourStopName: nextStop ? nextStop.title : null,
    nextTourTarget: nextStop ? nextStop.minEarnings : null,
    tourProgress01,
    currentStopMinEarnings: currentStop.minEarnings,
    tierSpanProgress01,
    allTourStops,
    perGameStats,
    rivalRecords,
    rivalRecordMap,
    canClaimDailyReload,
    dailyReloadAmount,
    hotStreakCount: career.hotStreakCount,
    hotStreakMultiplier: career.hotStreakMultiplier,
    defeatedVenueBosses: [...career.defeatedVenueBosses],
    nextBossChallenge,
    lastHandCareerDelta: career.lastHandCareerDelta,
    lastHandCareerLabel: career.lastHandCareerLabel,
    bankDebt: clubBankVault.humanAccount.bankDebt,
    netCareerWorth: clubBankVault.humanAccount.netCareerWorth,
    creditStanding: clubBankVault.humanAccount.creditStanding,
    creditBadgeLabel: clubBankVault.humanCreditSpec.badgeLabel,
    clubBankVault,
    celebrationVault,
  };
}

export function recordMatchCareerPayout(
  input: RecordMatchCareerPayoutInput,
  todayKey: string = getLocalDateKey(),
): {
  save: ExtendedSaveState;
  snapshot: CareerSnapshot;
  deltaChips: number;
  breakdownLabel: string;
  promotedToTier: string | null;
  justDefeatedBoss: boolean;
  crownBountyAwardedDollars: number;
  activeBossChallenge: ActiveBossChallengeSpec | null;
} {
  const save = loadSaveState();
  const res = applyCareerPayoutToSave(save, input);
  const saved = writeSaveState(save, todayKey);
  return {
    save: saved,
    snapshot: getCareerSnapshot(saved, todayKey),
    deltaChips: res.deltaChips,
    breakdownLabel: res.breakdownLabel,
    promotedToTier: res.promotedToTier,
    justDefeatedBoss: res.justDefeatedBoss,
    crownBountyAwardedDollars: res.crownBountyAwardedDollars,
    activeBossChallenge: res.activeBossChallenge,
  };
}

/**
 * Free Daily House Reload: restores a busted (`$0`) player to `$1,000` immediately (never soft-locked!),
 * or tops up low bankrolls (`< $1,000`) by at least `+$500` once per local calendar day.
 */
export function claimDailyHouseReload(
  todayKey: string = getLocalDateKey(),
): { save: ExtendedSaveState; snapshot: CareerSnapshot; granted: boolean; amount: number } {
  const save = loadSaveState();
  const snapBefore = getCareerSnapshot(save, todayKey);
  if (!snapBefore.canClaimDailyReload || snapBefore.dailyReloadAmount <= 0) {
    return { save, snapshot: snapBefore, granted: false, amount: 0 };
  }
  const career = normalizeCareerState(save.career, save.stats);
  const amount = snapBefore.dailyReloadAmount;
  career.clubBankroll += amount;
  career.lastDailyReloadDateKey = todayKey;
  career.lastHandCareerDelta = amount;
  career.lastHandCareerLabel = `House Reload +$${amount}`;
  save.career = career;
  save.stats.blackjackBankroll = career.clubBankroll;
  if (save.stats.pokerBankrollInitialized) {
    save.stats.pokerBankroll = career.clubBankroll;
  }
  const saved = writeSaveState(save, todayKey);
  return {
    save: saved,
    snapshot: getCareerSnapshot(saved, todayKey),
    granted: true,
    amount,
  };
}

/**
 * Records a verified post-hand Stare-Down / bluff read into `SaveState.rivalReadDossier`.
 * Merges matching `tellType` entries (incrementing `verifiedCount`) and caps each mascot at 6 notes.
 */
export function recordRivalReadDossierEntry(
  mascotId: MascotId,
  input: { tellType: PokerStareDownTellType; summary: string },
): { save: ExtendedSaveState; entry: RivalReadDossierEntry } {
  const save = loadSaveState();
  const dossier: Partial<Record<MascotId, RivalReadDossierEntry[]>> = {
    ...(save.rivalReadDossier ?? {}),
  };
  const existingList = [...(dossier[mascotId] ?? [])];
  const now = Date.now();
  const cleanSummary = input.summary.trim().slice(0, 120);
  const matchIdx = existingList.findIndex((e) => e.tellType === input.tellType);
  let entry: RivalReadDossierEntry;
  if (matchIdx >= 0) {
    const prev = existingList[matchIdx];
    entry = {
      ...prev,
      summary: cleanSummary || prev.summary,
      verifiedCount: prev.verifiedCount + 1,
      lastSeenAt: now,
    };
    existingList.splice(matchIdx, 1);
    existingList.unshift(entry);
  } else {
    entry = {
      id: `${mascotId}:${input.tellType}`,
      tellType: input.tellType,
      summary: cleanSummary,
      verifiedCount: 1,
      lastSeenAt: now,
    };
    existingList.unshift(entry);
  }
  dossier[mascotId] = existingList.slice(0, 6);
  save.rivalReadDossier = dossier;
  const saved = writeSaveState(save);
  return { save: saved, entry };
}

/**
 * Records single-hand dramatic milestones OR full match completion (including rotating 8-game Daily Challenges!)
 * across all 8 card games. Continuous-shoe Blackjack hands (`isMatchOver: false` from controller) count as
 * completed rounds against the House so Blackjack wins unlock Grand Slam and complete Blackjack Daily Challenges!
 */
export function recordUniversalMatchCompletion(
  gameId: GameId,
  humanWonMatch: boolean,
  playerCount: number = 2,
  options?: UniversalMatchProgressOptions,
): SaveProgressionOutcome {
  let save = loadSaveState();
  const isMatchOver = options?.isMatchOver ?? true;
  const isContinuousBlackjackRound = gameId === 'blackjack' && !options?.isMidHandMilestoneOnly;
  const countsAsCompletedRound = isMatchOver || isContinuousBlackjackRound;

  applyMilestonesToStats(save.stats, options?.milestones);

  if (countsAsCompletedRound) {
    save.stats.gamesPlayed += 1;
    if (humanWonMatch) {
      save.stats.gamesWon += 1;
      save.stats.winStreak += 1;
      save.stats.bestWinStreak = Math.max(save.stats.bestWinStreak, save.stats.winStreak);
      save.stats.gamesWonByGame = {
        ...save.stats.gamesWonByGame,
        [gameId]: (save.stats.gamesWonByGame?.[gameId] ?? 0) + 1,
      };
      if (playerCount >= 3) {
        save.stats.multiplayerWins = (save.stats.multiplayerWins ?? 0) + 1;
      }
    } else if (!options?.isPush) {
      // Stage 7 [BUG-S7-33]: A Push / Split Pot / Wall Draw / Deadlock Tie must NEVER wipe `winStreak`!
      save.stats.winStreak = 0;
    }
  }

  const outcome = evaluateSaveUnlocks(save, {
    completedGoFishHand: gameId === 'go_fish',
    wonThreePlayerMatch: countsAsCompletedRound && humanWonMatch && playerCount === 3,
    wonMultiplayerMatch: countsAsCompletedRound && humanWonMatch && playerCount >= 3,
    wonSixMaxPokerMatch:
      countsAsCompletedRound && humanWonMatch && gameId === 'poker_holdem' && playerCount >= 6,
    milestones: options?.milestones,
  });
  let careerRes: ReturnType<typeof applyCareerPayoutToSave> | null = null;
  if (!options?.isMidHandMilestoneOnly) {
    const resolvedCasinoNet =
      options?.casinoNetChips ??
      (gameId === 'poker_holdem' ? options?.milestones?.pokerHandNetChips : undefined);
    careerRes = applyCareerPayoutToSave(outcome.save, {
      gameId,
      won: humanWonMatch,
      isPush: options?.isPush,
      isMatchOver: countsAsCompletedRound,
      playerCount,
      difficulty: options?.difficulty,
      worldId: options?.worldId,
      opponents: options?.opponents,
      casinoNetChips: resolvedCasinoNet,
      potWonChips: options?.potWonChips,
      // Keep Blackjack bankroll synced 1:1 with table bankroll; for Hold'em, add signed hand net chips
      // to unified Club Bankroll instead of overwriting $1,000 Club Bankroll with a $500 table buy-in stack!
      bankrollAfterOverride:
        gameId === 'blackjack'
          ? options?.milestones?.blackjackBankrollAfter
          : gameId === 'poker_holdem' && resolvedCasinoNet === undefined
            ? options?.milestones?.pokerBankrollAfter
            : undefined,
      signatureBonusChips: options?.signatureBonusChips,
      signatureBonusLabel: options?.signatureBonusLabel,
      milestones: options?.milestones,
    });
  }

  save = writeSaveState(outcome.save);
  const newlyAchievements = [...outcome.newlyUnlockedAchievements];
  const newlyCollectors = [...outcome.newlyUnlockedCollectors];

  const completesDailyChallenge = Boolean(
    options?.isDailyChallenge &&
      (countsAsCompletedRound ||
        (gameId === 'poker_holdem' && humanWonMatch && !options?.isMidHandMilestoneOnly)),
  );
  if (options && completesDailyChallenge) {
    const todayKey = options.dailyDateKey ?? getLocalDateKey();
    const dailyOutcome = recordDailyChallengeCompletion(
      save,
      {
        dateKey: todayKey,
        seed: options.dailySeed ?? 1,
        gameId,
        variantId: options.variantId,
        completed: true,
        score: Math.max(0, Math.round(options.score ?? 0)),
        accuracyPct: Math.max(0, Math.min(100, Math.round(options.accuracyPct ?? 0))),
        undosUsed: Math.max(0, Math.round(options.undosUsed ?? 0)),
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
    ...(careerRes
      ? {
          careerDeltaChips: careerRes.deltaChips,
          careerBreakdownLabel: careerRes.breakdownLabel,
          promotedToTier: careerRes.promotedToTier,
          careerSnapshot: getCareerSnapshot(save),
          justDefeatedBoss: careerRes.justDefeatedBoss,
          crownBountyAwardedDollars: careerRes.crownBountyAwardedDollars,
          activeBossChallenge: careerRes.activeBossChallenge,
        }
      : {}),
  };
}

/**
 * Convenience alias for recording mid-match single-hand dramatic feats (e.g. Shoot the Moon,
 * Gin Undercut, Pure Gin, Double War, Wild-8 Closer, Old Maid 50/50 escape) without waiting
 * for the full match to end.
 */
export function recordUniversalHandMilestones(
  gameId: GameId,
  milestones: UniversalHandMilestones,
): SaveProgressionOutcome {
  return recordUniversalMatchCompletion(gameId, false, 2, {
    isMatchOver: false,
    isMidHandMilestoneOnly: true,
    milestones,
  });
}

// ============================================================================
// STAGE 14 (CHUNK 2): LIVE CLUB BANK, CELEBRATION VAULT & 15s QUICK-START API
// ============================================================================

export function getClubBankLedger(save?: SaveState | null): ClubBankLedgerState {
  const resolved = save ? migrateSaveState(save) : loadSaveState();
  const bankroll = resolved.career?.clubBankroll ?? DEFAULT_CLUB_BANKROLL;
  return syncHumanCashWithCareerBankroll(
    normalizeClubBankLedger(resolved.clubBankLedger, bankroll),
    bankroll,
  );
}

export function getClubBankVaultSnapshot(
  save?: SaveState | null,
  worldId: WorldId = 'park_bench',
): ClubBankVaultSummary {
  const ledger = getClubBankLedger(save);
  return getClubBankVaultSummary(ledger, worldId);
}

export function previewTableBuyInAffordability(
  gameId: GameId,
  worldId: WorldId,
  stakesTier: StakesTierInput = 'standard',
  save?: SaveState | null,
): BuyInAffordabilityPreview {
  const ledger = getClubBankLedger(save);
  return evaluateBuyInAffordability(ledger, 'human', gameId, worldId, stakesTier);
}

/**
 * Ensures `You` and all seated rivals hold enough cash for the table's universal buy-in,
 * automatically issuing a venue-scaled Club Bank marker (`$250..$2,500`) ONLY if short.
 * Never mutates healthy `$1,000+` bankrolls when `ownCash >= buyInPerSeat`.
 */
export function ensureClubBankTableReadyForMatch(params: {
  gameId: GameId;
  worldId: WorldId;
  stakesTier?: StakesTierInput;
  opponents?: readonly MascotId[];
}): {
  ledger: ClubBankLedgerState;
  stakes: UniversalTableStakesSpec;
  markersIssued: ClubBankMarkerReceipt[];
} {
  const save = loadSaveState();
  const uniqueOpponents = Array.from(
    new Set((params.opponents ?? []).filter((m): m is MascotId => VALID_MASCOT_IDS_FOR_SAVE.has(m))),
  );
  const stakes = describeUniversalTableStakes(
    params.gameId,
    params.worldId,
    params.stakesTier ?? 'standard',
    1 + uniqueOpponents.length,
  );
  // Hold'em seats carry their own table buy-in stacks (`livePokerHeroStack`); auto-issue upfront
  // human markers on Parlor Escrow games & Blackjack shoes (while always keeping seated AI rivals ready).
  const checkActors: ClubBankActorId[] =
    params.gameId === 'poker_holdem' ? [...uniqueOpponents] : ['human', ...uniqueOpponents];
  const currentLedger = getClubBankLedger(save);
  const ready =
    checkActors.length > 0
      ? ensureTableReadyStacks(currentLedger, checkActors, stakes.buyInPerSeat, {
          gameId: params.gameId,
          worldId: params.worldId,
        })
      : { ledger: currentLedger, markersIssued: [], tickerLines: [] };
  if (ready.markersIssued.length > 0) {
    const career = normalizeCareerState(save.career, save.stats);
    const humanMarker = ready.markersIssued.some((m) => m.actorId === 'human');
    if (humanMarker) {
      career.clubBankroll = Math.max(0, roundSaveChips(ready.ledger.accounts.human.ownCash));
      save.stats.blackjackBankroll = career.clubBankroll;
      if (params.gameId === 'poker_holdem' || save.stats.pokerBankrollInitialized) {
        save.stats.pokerBankroll = career.clubBankroll;
        save.stats.pokerBankrollInitialized = true;
      }
      save.career = career;
    }
    save.clubBankLedger = syncHumanCashWithCareerBankroll(ready.ledger, career.clubBankroll);
    writeSaveState(save);
  }
  return {
    ledger: ready.ledger,
    stakes,
    markersIssued: ready.markersIssued,
  };
}

export function applyManualBankRepayment(
  amount: number,
  worldId: WorldId = 'park_bench',
): {
  save: ExtendedSaveState;
  ledger: ClubBankLedgerState;
  receipt: ClubBankRepaymentReceipt | null;
  snapshot: CareerSnapshot;
} {
  const save = loadSaveState();
  const career = normalizeCareerState(save.career, save.stats);
  const currentLedger = getClubBankLedger(save);
  const res = repayClubBankManual(currentLedger, 'human', amount, { worldId });
  if (res.receipt && res.receipt.repaidAmount > 0) {
    career.clubBankroll = Math.max(0, roundSaveChips(res.ledger.accounts.human.ownCash));
    career.lastHandCareerDelta = -res.receipt.repaidAmount;
    career.lastHandCareerLabel = res.receipt.clearedFullTab
      ? `Club Bank Tab Cleared (-$${res.receipt.repaidAmount})`
      : `Club Bank Repayment (-$${res.receipt.repaidAmount})`;
    save.career = career;
    save.stats.blackjackBankroll = career.clubBankroll;
    if (save.stats.pokerBankrollInitialized) {
      save.stats.pokerBankroll = career.clubBankroll;
    }
    save.clubBankLedger = syncHumanCashWithCareerBankroll(res.ledger, career.clubBankroll);
    const saved = writeSaveState(save);
    return {
      save: saved,
      ledger: getClubBankLedger(saved),
      receipt: res.receipt,
      snapshot: getCareerSnapshot(saved),
    };
  }
  return {
    save,
    ledger: currentLedger,
    receipt: null,
    snapshot: getCareerSnapshot(save),
  };
}

export function getCelebrationVault(save?: SaveState | null): CelebrationVaultState {
  const resolved = save ? migrateSaveState(save) : loadSaveState();
  const ledger = getClubBankLedger(resolved);
  return syncCelebrationUnlocksWithCareer(
    normalizeCelebrationVaultState(resolved.celebrationVault),
    ledger,
    (resolved.career?.defeatedVenueBosses ?? []).length,
  ).vault;
}

export function purchaseAndSaveCelebrationStyle(
  styleId: CelebrationStyleId,
  worldId: WorldId = 'park_bench',
): PurchaseCelebrationResult & { save: ExtendedSaveState; snapshot: CareerSnapshot } {
  const save = loadSaveState();
  const career = normalizeCareerState(save.career, save.stats);
  const vault = getCelebrationVault(save);
  const ledger = getClubBankLedger(save);
  const res = purchaseCelebrationStyle(vault, ledger, styleId, {
    worldId,
    autoEquip: true,
  });
  if (!res.ok) {
    return {
      ...res,
      save,
      snapshot: getCareerSnapshot(save),
    };
  }
  career.clubBankroll = Math.max(0, roundSaveChips(res.ledger.accounts.human.ownCash));
  save.career = career;
  save.stats.blackjackBankroll = career.clubBankroll;
  if (save.stats.pokerBankrollInitialized) {
    save.stats.pokerBankroll = career.clubBankroll;
  }
  save.clubBankLedger = syncHumanCashWithCareerBankroll(res.ledger, career.clubBankroll);
  save.celebrationVault = res.vault;
  const saved = writeSaveState(save);
  return {
    ...res,
    save: saved,
    snapshot: getCareerSnapshot(saved),
  };
}

export function equipAndSaveCelebrationStyle(
  styleId: CelebrationStyleId,
): { save: ExtendedSaveState; vault: CelebrationVaultState } {
  const save = loadSaveState();
  const vault = equipCelebrationStyle(getCelebrationVault(save), styleId);
  save.celebrationVault = vault;
  const saved = writeSaveState(save);
  return {
    save: saved,
    vault: getCelebrationVault(saved),
  };
}

export function hasSeenQuickStartForGame(gameId: GameId, save?: SaveState | null): boolean {
  const resolved = save ? migrateSaveState(save) : loadSaveState();
  return Boolean(resolved.seenQuickStartByGame?.[gameId] || (!save && hasSeenBeginnerQuickStartInStorage(gameId)));
}

export function shouldShowQuickStartForGame(gameId: GameId, save?: SaveState | null): boolean {
  return !hasSeenQuickStartForGame(gameId, save);
}

export function markQuickStartSeen(gameId: GameId): ExtendedSaveState {
  recordBeginnerQuickStartSeenInStorage(gameId);
  const save = loadSaveState();
  save.seenQuickStartByGame = {
    ...(save.seenQuickStartByGame ?? {}),
    [gameId]: true,
  };
  return writeSaveState(save);
}

export function resetAllQuickStartGuides(): ExtendedSaveState {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(QUICK_START_STORAGE_KEY);
    }
  } catch {
    // Ignore storage clear errors
  }
  const save = loadSaveState();
  save.seenQuickStartByGame = {};
  return writeSaveState(save);
}

export const RESUMABLE_MATCH_STORAGE_KEY = 'the_classics_resumable_v1';

export interface ResumableMatchMeta {
  gameId: GameId;
  gameTitle: string;
  sublabel?: string;
  savedAtMs: number;
}

export function loadResumableMatchMeta(): ResumableMatchMeta | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(RESUMABLE_MATCH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ResumableMatchMeta>;
    if (!parsed || typeof parsed.gameId !== 'string' || typeof parsed.gameTitle !== 'string') {
      return null;
    }
    return {
      gameId: parsed.gameId as GameId,
      gameTitle: parsed.gameTitle,
      sublabel: typeof parsed.sublabel === 'string' ? parsed.sublabel : undefined,
      savedAtMs: typeof parsed.savedAtMs === 'number' ? parsed.savedAtMs : Date.now(),
    };
  } catch {
    return null;
  }
}

export function saveResumableMatchMeta(meta: ResumableMatchMeta): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(RESUMABLE_MATCH_STORAGE_KEY, JSON.stringify(meta));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearResumableMatchMeta(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(RESUMABLE_MATCH_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
