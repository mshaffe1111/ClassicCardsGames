import { DECKS_CATALOG, MASCOTS_CATALOG, WORLDS_CATALOG } from './catalog';
import { deriveSeed, hashString, mulberry32 } from './rng';
import type {
  DailyChallengeRecord,
  DifficultyTier,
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

export interface DailyChallengeSpec {
  dateKey: string;
  seed: number;
  title: string;
  subtitle: string;
  config: GoFishConfig;
}

const DAILY_TITLES = [
  'Coral Reef Reckoning',
  'Morning Kitchen Blitz',
  'Moonlit Hook Duel',
  'Pullman Express Showdown',
  'Park Bench Showdown',
  'Alley Cat Gambit',
  'Iron Memory Stakes',
];

/**
 * Generates a deterministic Daily Club Challenge from a local YYYY-MM-DD key.
 */
export function getDailyChallengeForDate(dateKey: string = getLocalDateKey()): DailyChallengeSpec {
  const seed = hashString(`the-classics-daily:${dateKey}`);
  const rng = mulberry32(deriveSeed(seed, 0x51a7c3));

  const world = WORLDS_CATALOG[rng.nextInt(WORLDS_CATALOG.length)];
  const selectableDecks = DECKS_CATALOG.filter((d) => !d.isCustomPhoto);
  const deck = selectableDecks[rng.nextInt(selectableDecks.length)];

  const playerCount: 2 | 3 = rng.next() < 0.45 ? 3 : 2;
  const mascotPool = MASCOTS_CATALOG.map((m) => m.id);
  const firstIdx = rng.nextInt(mascotPool.length);
  const firstMascot: MascotId = mascotPool[firstIdx];
  const remaining = mascotPool.filter((m) => m !== firstMascot);
  const secondMascot: MascotId = remaining[rng.nextInt(remaining.length)];
  const opponents: MascotId[] = playerCount === 3 ? [firstMascot, secondMascot] : [firstMascot];

  const difficulties: DifficultyTier[] = ['club', 'club', 'master'];
  const difficulty = difficulties[rng.nextInt(difficulties.length)];

  const targetModes: TargetScoreMode[] = ['quick', 'standard'];
  const targetMode = targetModes[rng.nextInt(targetModes.length)];

  const title = DAILY_TITLES[rng.nextInt(DAILY_TITLES.length)];

  const config: GoFishConfig = {
    rulePreset: 'club',
    playerCount,
    opponents,
    difficulty,
    targetMode,
    autoPond: true,
    worldId: world.id,
    deckId: deck.id,
    jumboIndex: true,
    seed,
    isDailyChallenge: true,
  };

  const modeLabel = targetMode === 'quick' ? '150 pts' : '300 pts';
  const diffLabel = difficulty === 'master' ? 'Master' : 'Club';
  const subtitle = `${playerCount}P ${diffLabel} • ${world.name} • Target ${modeLabel}`;

  return {
    dateKey,
    seed,
    title,
    subtitle,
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
  completed: boolean;
  isToday: boolean;
  score?: number;
  accuracyPct?: number;
}

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/**
 * Builds an ordered N-day streak calendar ending on `todayKey` (default 7 days).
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
    result.push({
      dateKey: key,
      dayShort: WEEKDAY_SHORT[d.getDay()],
      dayNumber: d.getDate(),
      completed: Boolean(rec?.completed),
      isToday: key === todayKey,
      score: rec?.completed ? rec.score : undefined,
      accuracyPct: rec?.completed ? rec.accuracyPct : undefined,
    });
  }
  return result;
}
