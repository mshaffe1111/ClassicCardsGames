import {
  DECKS_CATALOG,
  GAMES_CATALOG,
  MASCOTS_CATALOG,
  WORLDS_CATALOG,
  getGameDef,
} from './catalog';
import { deriveSeed, hashString, mulberry32 } from './rng';
import type {
  CanonicalDeckId,
  CanonicalWorldId,
  DailyChallengeRecord,
  DifficultyTier,
  GameId,
  GoFishConfig,
  MascotId,
  TargetScoreMode,
} from './types';

/**
 * Formats a Date into local calendar YYYY-MM-DD.
 */
export function getLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Parses a YYYY-MM-DD key into a local midnight Date and shifts by deltaDays.
 */
export function shiftDateKey(dateKey: string, deltaDays: number): string {
  const parts = dateKey.split('-').map((n) => Number(n));
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return getLocalDateKey();
  }
  const d = new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0, 0);
  d.setDate(d.getDate() + deltaDays);
  return getLocalDateKey(d);
}

/** Canonical 8-game deterministic daily rotation order (every 8 consecutive days covers all 8 card games). */
export const DAILY_GAME_ROTATION: readonly GameId[] = [
  'go_fish',
  'classic_war',
  'crazy_eights',
  'old_maid',
  'gin_rummy',
  'hearts',
  'poker_holdem',
  'blackjack',
];

export interface DailyTableLaunchConfig {
  gameId: GameId;
  variantId: string;
  playerCount: 2 | 3 | 4;
  opponents: MascotId[];
  difficulty: DifficultyTier;
  targetMode: TargetScoreMode;
  worldId: CanonicalWorldId;
  deckId: CanonicalDeckId;
  seed: number;
  isDailyChallenge: true;
  houseRules?: {
    warTieBurnCount?: 3 | 1;
    heartsPassing?: 'standard' | 'none';
    heartsQueenBreaks?: boolean;
    crazyEightsDrawLimit?: 'unlimited' | 'draw_1';
    ginStraightOnly?: boolean;
  };
}

export interface DailyChallengeSpec {
  dateKey: string;
  seed: number;
  gameId: GameId;
  gameTitle: string;
  variantId: string;
  variantLabel: string;
  twistBadge: string;
  playerCount: 2 | 3 | 4;
  opponents: MascotId[];
  difficulty: DifficultyTier;
  targetMode: TargetScoreMode;
  worldId: CanonicalWorldId;
  deckId: CanonicalDeckId;
  title: string;
  /** Always explicitly names the featured game, seat count, variant/difficulty & venue. */
  subtitle: string;
  /** Canonical universal launch config for `onDealGame(spec.tableConfig)` across all 8 card games. */
  tableConfig: DailyTableLaunchConfig;
  /** Legacy compatibility projection (also stamped with `gameId` & `variantId` for smooth handoff). */
  config: GoFishConfig & { gameId: GameId; variantId: string };
}

interface DailyGameVariantFlavor {
  id: string;
  label: string;
  twistBadge: string;
  titles: readonly string[];
}

interface DailyGameFlavor {
  variants: readonly DailyGameVariantFlavor[];
  playerCounts: readonly (2 | 3 | 4)[];
  targetModes: readonly TargetScoreMode[];
}

const DAILY_FLAVORS: Readonly<Record<GameId, DailyGameFlavor>> = {
  go_fish: {
    variants: [
      {
        id: 'club',
        label: 'Club Trios',
        twistBadge: 'Club Trios • Hook ×2',
        titles: ['Hook & Line Stakes', 'Trio Hunter Table', 'Cap-4th Pond Showdown'],
      },
      {
        id: 'classic',
        label: '4-Card Books',
        twistBadge: 'Classic 4-Card Books',
        titles: ['Four-Card Book Hunt', 'Pond Side Classics', 'Full-Book Fishing Duel'],
      },
    ],
    playerCounts: [2, 3],
    targetModes: ['quick', 'standard'],
  },
  classic_war: {
    variants: [
      {
        id: 'blitz',
        label: 'Blitz 26',
        twistBadge: '26-Round Blitz',
        titles: ['Blitz 26 Skirmish', '26-Flip Sprint Duel', 'Blitz Royal Spoils'],
      },
      {
        id: 'tactical',
        label: '3-Card Hand',
        twistBadge: 'Tactical 3-Card Hand',
        titles: ['Three-Card Frontline', 'Tactical Reserve Duel', 'Reserve Champion Clash'],
      },
    ],
    playerCounts: [2],
    targetModes: ['quick', 'standard'],
  },
  crazy_eights: {
    variants: [
      {
        id: 'countdown_club',
        label: 'Countdown Club',
        twistBadge: 'Skip • Reverse • Draw-2',
        titles: ['Draw-2 Chain Gauntlet', 'Countdown Action Sprint', 'Wild Eight Action Table'],
      },
      {
        id: 'classic',
        label: 'Classic Shedding',
        twistBadge: 'Classic Wild Eights',
        titles: ['Wild Eight Express', 'Classic Shedding Sprint', 'Suit-Shift Showdown'],
      },
    ],
    playerCounts: [2, 3, 4],
    targetModes: ['quick', 'standard'],
  },
  old_maid: {
    variants: [
      {
        id: 'tell_hunter',
        label: 'Tell-Hunter',
        twistBadge: 'Live Rival Tells',
        titles: ['Poker-Face Pluck', 'Tell-Hunter Stakes', 'Queen’s Gambit Fan'],
      },
      {
        id: 'classic',
        label: 'Classic Odd Queen',
        twistBadge: 'Classic Odd Queen',
        titles: ['Classic Odd Queen', 'Final Two-Card Sweat', 'Blind-Fan Showdown'],
      },
    ],
    playerCounts: [2, 3, 4],
    targetModes: ['quick', 'standard'],
  },
  gin_rummy: {
    variants: [
      {
        id: 'oklahoma',
        label: 'Oklahoma Gin',
        twistBadge: 'Dynamic Knock • ×2 Spades',
        titles: ['Oklahoma Double-Spades', 'Oklahoma Knock Sprint', 'Upcard Stakes Duel'],
      },
      {
        id: 'standard',
        label: 'Standard Gin',
        twistBadge: 'Classic 10-DW Knock',
        titles: ['Deadwood Sprint', 'Undercut Ambush', 'Ten-Deadwood Showdown'],
      },
    ],
    playerCounts: [2],
    targetModes: ['quick', 'standard'],
  },
  hearts: {
    variants: [
      {
        id: 'jack_diamonds',
        label: 'Jack of Diamonds (-10)',
        twistBadge: 'J♦ -10 Bonus',
        titles: ['Diamond Heist Table', 'Jack of Diamonds Hunt', 'Four-Seat Omnibus Clash'],
      },
      {
        id: 'classic',
        label: 'Classic Pass-3',
        twistBadge: 'Classic 4-Way Pass',
        titles: ['Moonshot Special', 'Four-Seat Queen Hunt', 'Classic Pass-3 Showdown'],
      },
    ],
    playerCounts: [4],
    targetModes: ['quick', 'standard'],
  },
  poker_holdem: {
    variants: [
      {
        id: 'no_limit_club',
        label: 'No-Limit Hold’em',
        twistBadge: 'Venue Stakes • 50BB',
        titles: ['Velvet Felt Hold’em', 'No-Limit Showdown', 'Club Stakes Hold’em'],
      },
      {
        id: 'turbo_blinds',
        label: 'Turbo Blinds',
        twistBadge: 'Turbo $15/$30 + $5 Ante',
        titles: ['Turbo Blinds Showdown', 'Fast-Orbit Hold’em', 'Ante Pressure Table'],
      },
    ],
    playerCounts: [2, 3, 4],
    targetModes: ['quick', 'standard'],
  },
  blackjack: {
    variants: [
      {
        id: 'vegas_3_2',
        label: 'Classic 3:2 Vegas',
        twistBadge: '6-Deck S17 • 3:2',
        titles: ['Vegas 3:2 Shoe', 'High-Roller Twenty-One', 'Six-Deck Strip Table'],
      },
      {
        id: 'single_deck',
        label: 'Single-Deck Atlantic',
        twistBadge: 'Single-Deck • 3:2',
        titles: ['Single-Deck Challenge', 'Single-Deck Twenty-One', 'Pitch-Deck Showdown'],
      },
    ],
    playerCounts: [2, 3, 4],
    targetModes: ['quick', 'standard'],
  },
};

function parseEpochDay(dateKey: string): number {
  const parts = dateKey.split('-').map((n) => Number(n));
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return 0;
  }
  return Math.floor(Date.UTC(parts[0], parts[1] - 1, parts[2]) / 86_400_000);
}

/**
 * Generates a deterministic Daily Club Challenge from a local YYYY-MM-DD key,
 * cleanly rotating across ALL 8 card games with zero back-to-back repeats.
 */
export function getDailyChallengeForDate(dateKey: string = getLocalDateKey()): DailyChallengeSpec {
  const seed = hashString(`the-classics-daily:${dateKey}`);
  const rng = mulberry32(deriveSeed(seed, 0x51a7c3));

  const epochDay = parseEpochDay(dateKey);
  const rotationIdx = ((epochDay % DAILY_GAME_ROTATION.length) + DAILY_GAME_ROTATION.length) % DAILY_GAME_ROTATION.length;
  const gameId: GameId = DAILY_GAME_ROTATION[rotationIdx] ?? GAMES_CATALOG[0].id;
  const gameDef = getGameDef(gameId);
  const flavor = DAILY_FLAVORS[gameId];

  const world = WORLDS_CATALOG[rng.nextInt(WORLDS_CATALOG.length)];
  const selectableDecks = DECKS_CATALOG.filter((d) => !d.isCustomPhoto);
  const deck = selectableDecks[rng.nextInt(selectableDecks.length)];

  const variant = flavor.variants[rng.nextInt(flavor.variants.length)];
  const playerCount = flavor.playerCounts[rng.nextInt(flavor.playerCounts.length)];

  const mascotPool: MascotId[] = MASCOTS_CATALOG.map((m) => m.id);
  const opponents: MascotId[] = [];
  const available = [...mascotPool];
  const needed = playerCount - 1;
  for (let i = 0; i < needed && available.length > 0; i += 1) {
    const idx = rng.nextInt(available.length);
    opponents.push(available[idx]);
    available.splice(idx, 1);
  }

  const difficulties: DifficultyTier[] = ['club', 'club', 'master'];
  const difficulty = difficulties[rng.nextInt(difficulties.length)];
  const targetMode = flavor.targetModes[rng.nextInt(flavor.targetModes.length)];
  const title = variant.titles[rng.nextInt(variant.titles.length)];

  const houseRules: DailyTableLaunchConfig['houseRules'] =
    gameId === 'classic_war'
      ? { warTieBurnCount: rng.next() < 0.35 ? 1 : 3 }
      : undefined;

  const tableConfig: DailyTableLaunchConfig = {
    gameId,
    variantId: variant.id,
    playerCount,
    opponents,
    difficulty,
    targetMode,
    worldId: world.id,
    deckId: deck.id,
    seed,
    isDailyChallenge: true,
    ...(houseRules ? { houseRules } : {}),
  };

  // Legacy GoFishConfig compatibility view for callers not yet migrated to `spec.tableConfig`
  const compatPlayerCount: 2 | 3 = playerCount === 2 ? 2 : 3;
  const compatRulePreset: 'club' | 'classic' = variant.id === 'classic' ? 'classic' : 'club';
  const config: GoFishConfig & { gameId: GameId; variantId: string } = {
    gameId,
    variantId: variant.id,
    rulePreset: compatRulePreset,
    playerCount: compatPlayerCount,
    opponents: opponents.slice(0, compatPlayerCount - 1),
    difficulty,
    targetMode,
    autoPond: true,
    worldId: world.id,
    deckId: deck.id,
    jumboIndex: true,
    seed,
    isDailyChallenge: true,
  };

  const diffLabel = difficulty === 'master' ? 'Master' : 'Club';
  const isPureRngWar = gameId === 'classic_war' && variant.id !== 'tactical';
  const tierPart = isPureRngWar ? `${playerCount}P` : `${playerCount}P ${diffLabel}`;
  const subtitle = `${gameDef.title} • ${variant.label} • ${tierPart} • ${world.name}`;

  return {
    dateKey,
    seed,
    gameId,
    gameTitle: gameDef.title,
    variantId: variant.id,
    variantLabel: variant.label,
    twistBadge: variant.twistBadge,
    playerCount,
    opponents,
    difficulty,
    targetMode,
    worldId: world.id,
    deckId: deck.id,
    title,
    subtitle,
    tableConfig,
    config,
  };
}

/**
 * Computes consecutive completed daily challenge days ending at `todayKey`
 * (or `yesterdayKey` if `todayKey` is not yet completed).
 */
export function computeDailyStreak(
  dailyHistory: Record<string, DailyChallengeRecord>,
  todayKey: string = getLocalDateKey(),
): number {
  const isCompleted = (key: string): boolean => Boolean(dailyHistory[key]?.completed);

  let cursor = todayKey;
  if (!isCompleted(cursor)) {
    const yesterday = shiftDateKey(todayKey, -1);
    if (!isCompleted(yesterday)) {
      return 0;
    }
    cursor = yesterday;
  }

  let streak = 0;
  // Guard at 3650 days (~10 years) to avoid unbounded loops on malformed data
  for (let i = 0; i < 3650; i += 1) {
    if (!isCompleted(cursor)) break;
    streak += 1;
    cursor = shiftDateKey(cursor, -1);
  }
  return streak;
}

export interface StreakCalendarDay {
  dateKey: string;
  dayShort: string;
  dayNumber: number;
  gameId: GameId;
  gameTitle: string;
  completed: boolean;
  isToday: boolean;
  score?: number;
  accuracyPct?: number;
}

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/**
 * Builds an ordered N-day streak calendar ending on `todayKey` (default 7 days),
 * tagged with each day's rotating featured game!
 */
export function buildStreakCalendar(
  dailyHistory: Record<string, DailyChallengeRecord>,
  days: number = 7,
  todayKey: string = getLocalDateKey(),
): StreakCalendarDay[] {
  const result: StreakCalendarDay[] = [];
  for (let offset = -(days - 1); offset <= 0; offset += 1) {
    const key = shiftDateKey(todayKey, offset);
    const parts = key.split('-').map((n) => Number(n));
    const d = new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0, 0);
    const rec = dailyHistory[key];
    const spec = getDailyChallengeForDate(key);
    result.push({
      dateKey: key,
      dayShort: WEEKDAY_SHORT[d.getDay()],
      dayNumber: d.getDate(),
      gameId: rec?.gameId ?? spec.gameId,
      gameTitle: getGameDef(rec?.gameId ?? spec.gameId).title,
      completed: Boolean(rec?.completed),
      isToday: key === todayKey,
      score: rec?.completed ? rec.score : undefined,
      accuracyPct: rec?.completed ? rec.accuracyPct : undefined,
    });
  }
  return result;
}
