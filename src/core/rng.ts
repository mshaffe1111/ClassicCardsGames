/**
 * Deterministic 32-bit PRNG (Mulberry32) for reproducible deals, AI choices, and Daily Challenges.
 */
export interface SeededRng {
  /** Returns a float in [0, 1) */
  next(): number;
  /** Returns an integer in [0, maxExclusive - 1] */
  nextInt(maxExclusive: number): number;
  /** Returns current internal 32-bit state */
  getState(): number;
  /** Non-mutating Fisher-Yates shuffle returning a new array */
  shuffle<T>(items: readonly T[]): T[];
}

export type Prng = SeededRng;

export function mulberry32(initialSeed: number): SeededRng {
  let state = (initialSeed >>> 0) || 0x6d2b79f5;

  const next = (): number => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const nextInt = (maxExclusive: number): number => {
    if (maxExclusive <= 1) return 0;
    return Math.floor(next() * maxExclusive);
  };

  const getState = (): number => state >>> 0;

  const shuffle = <T>(items: readonly T[]): T[] => {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = nextInt(i + 1);
      const tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  };

  return { next, nextInt, getState, shuffle };
}

/**
 * FNV-1a 32-bit string hash for deriving deterministic seeds from date keys or identifiers.
 */
export function hashString(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0) || 1;
}

/**
 * Mixes a base seed with one or more integer offsets.
 */
export function deriveSeed(baseSeed: number, ...salts: number[]): number {
  let h = (baseSeed >>> 0) ^ 0x9e3779b9;
  for (const s of salts) {
    h ^= (s >>> 0) + 0x9e3779b9 + ((h << 6) >>> 0) + (h >>> 2);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
  }
  return h || 1;
}

/**
 * Fisher-Yates in-place shuffle using a SeededRng.
 */
export function shuffleInPlace<T>(items: T[], rng: SeededRng): T[] {
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = rng.nextInt(i + 1);
    const tmp = items[i];
    items[i] = items[j];
    items[j] = tmp;
  }
  return items;
}
