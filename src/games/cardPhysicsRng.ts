import type { SeededRng } from '../core/rng';
import type { Card, Rank, Suit } from '../core/types';

/**
 * Cryptographic or high-period seeded RNG interface compatible with SeededRng.
 */
export interface CardPhysicsRng extends SeededRng {
  readonly isCrypto: boolean;
}

export interface ShufflePhysicsTelemetry {
  cardCount: number;
  rifflePasses: number;
  splitCounts: number[];
  stripPackets: number;
  cutIndex: number;
  isCrypto: boolean;
}

export interface PhysicalShuffleOptions {
  rifflePasses?: number;
  withStrip?: boolean;
  withCut?: boolean;
}

export interface MultiDeckShoeOptions {
  deckCount?: number;
  penetration?: number;
}

export interface MultiDeckShoe {
  deckCount: number;
  totalCards: number;
  penetration: number;
  cutCardDepthCards: number;
  burnedCards: Card[];
  cards: Card[];
}

const STANDARD_SUITS: readonly Suit[] = ['spades', 'hearts', 'diamonds', 'clubs'];
const STANDARD_RANKS: readonly Rank[] = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];

const UINT32_RANGE = 0x100000000; // 2^32 = 4294967296
const CRYPTO_BUFFER_WORDS = 64;

let fallbackEntropyCounter = 0x9e3779b9;

function rotl32(x: number, k: number): number {
  return ((x << k) | (x >>> (32 - k))) >>> 0;
}

function splitMix32Avalanche(x: number): number {
  let z = x >>> 0;
  z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
  z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
  return (z ^ (z >>> 16)) >>> 0;
}

function hasWebCrypto(): boolean {
  return (
    typeof globalThis !== 'undefined' &&
    typeof globalThis.crypto !== 'undefined' &&
    typeof globalThis.crypto.getRandomValues === 'function'
  );
}

/**
 * Strictly unbiased integer sampling in [0, maxExclusive - 1] via rejection sampling.
 */
function sampleUnbiasedInt(nextUint32: () => number, maxExclusive: number): number {
  if (!Number.isFinite(maxExclusive)) return 0;
  const bound = Math.floor(maxExclusive);
  if (bound <= 1) return 0;
  if (bound > UINT32_RANGE) {
    // Guard against limit === 0 infinite loop if caller passes a >32-bit bound.
    const MAX_53 = 0x20000000000000; // 2^53
    if (bound <= MAX_53) {
      const limit53 = Math.floor(MAX_53 / bound) * bound;
      let u53 = (nextUint32() >>> 11) * UINT32_RANGE + nextUint32();
      while (u53 >= limit53) {
        u53 = (nextUint32() >>> 11) * UINT32_RANGE + nextUint32();
      }
      return u53 % bound;
    }
    return Math.floor((nextUint32() / UINT32_RANGE) * bound);
  }
  const limit = Math.floor(UINT32_RANGE / bound) * bound;
  let r = nextUint32();
  while (r >= limit) {
    r = nextUint32();
  }
  return r % bound;
}

function createFisherYatesShuffle(nextInt: (maxExclusive: number) => number) {
  return <T>(items: readonly T[]): T[] => {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = nextInt(i + 1);
      const tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  };
}

/**
 * Returns true iff `seed` is an explicit finite numeric seed.
 * Ensures `0` is recognized as a valid explicit seed while `undefined`, `NaN`, and `Infinity` are not.
 */
export function isExplicitSeed(seed: unknown): seed is number {
  return typeof seed === 'number' && Number.isFinite(seed);
}

/**
 * Creates a buffered cryptographic RNG backed by `crypto.getRandomValues(new Uint32Array(64))`
 * with strictly unbiased rejection sampling and a high-entropy timestamp+counter mixer fallback
 * when Web Crypto is unavailable.
 */
export function createCryptoRng(): CardPhysicsRng {
  const buffer = new Uint32Array(CRYPTO_BUFFER_WORDS);
  let cursor = buffer.length;
  let usingCrypto = hasWebCrypto();

  // High-entropy fallback state initialized lazily only if crypto is unavailable or fails.
  let fallbackState: Uint32Array | null = null;

  const ensureFallbackState = (): Uint32Array => {
    if (fallbackState) return fallbackState;
    const nowMs = Date.now();
    const perfMicros =
      typeof globalThis !== 'undefined' &&
      typeof globalThis.performance !== 'undefined' &&
      typeof globalThis.performance.now === 'function'
        ? Math.floor(globalThis.performance.now() * 1000)
        : 0;
    fallbackEntropyCounter = (fallbackEntropyCounter + 0x9e3779b9) >>> 0;
    let mix = splitMix32Avalanche(
      ((nowMs >>> 0) ^ Math.floor(nowMs / UINT32_RANGE) ^ (perfMicros >>> 0) ^ fallbackEntropyCounter) >>> 0,
    );
    const state = new Uint32Array(4);
    for (let i = 0; i < 4; i += 1) {
      const mathRandWord = Math.floor(Math.random() * UINT32_RANGE) >>> 0;
      mix = (mix + 0x9e3779b9) >>> 0;
      state[i] = splitMix32Avalanche((mix ^ mathRandWord) >>> 0);
    }
    if ((state[0] | state[1] | state[2] | state[3]) === 0) {
      state[0] = 0x9e3779b9;
    }
    fallbackState = state;
    return state;
  };

  const refillFallback = (): void => {
    const state = ensureFallbackState();
    fallbackEntropyCounter = (fallbackEntropyCounter + 0x9e3779b9) >>> 0;
    state[0] = (state[0] ^ splitMix32Avalanche((Date.now() ^ fallbackEntropyCounter) >>> 0)) >>> 0;
    if ((state[0] | state[1] | state[2] | state[3]) === 0) {
      state[0] = 0x9e3779b9;
    }
    for (let i = 0; i < buffer.length; i += 1) {
      const result = Math.imul(rotl32(Math.imul(state[1], 5) >>> 0, 7), 9) >>> 0;
      const t = (state[1] << 9) >>> 0;
      state[2] = (state[2] ^ state[0]) >>> 0;
      state[3] = (state[3] ^ state[1]) >>> 0;
      state[1] = (state[1] ^ state[2]) >>> 0;
      state[0] = (state[0] ^ state[3]) >>> 0;
      state[2] = (state[2] ^ t) >>> 0;
      state[3] = rotl32(state[3], 11);
      buffer[i] = result;
    }
  };

  const refill = (): void => {
    if (usingCrypto && hasWebCrypto()) {
      try {
        globalThis.crypto.getRandomValues(buffer);
        cursor = 0;
        return;
      } catch {
        // Fall through to timestamp+counter entropy mixer if crypto fails unexpectedly.
      }
    }
    usingCrypto = false;
    refillFallback();
    cursor = 0;
  };

  const nextUint32 = (): number => {
    if (cursor >= buffer.length) {
      refill();
    }
    const word = buffer[cursor];
    cursor += 1;
    return word;
  };

  const next = (): number => nextUint32() / UINT32_RANGE;
  const nextInt = (maxExclusive: number): number => sampleUnbiasedInt(nextUint32, maxExclusive);
  const getState = (): number => nextUint32();
  const shuffle = createFisherYatesShuffle(nextInt);

  return {
    get isCrypto(): boolean {
      return usingCrypto;
    },
    next,
    nextInt,
    getState,
    shuffle,
  };
}

/**
 * Creates a deterministic 128-bit xoshiro128** RNG seeded via SplitMix32 from `(seed >>> 0)`
 * and all provided `salts`. Guarantees distinct states for `seed = 0` and `seed = 0x6d2b79f5`.
 */
export function createSeededPhysicsRng(seed: number, ...salts: number[]): CardPhysicsRng {
  let sm = seed >>> 0;
  for (let i = 0; i < salts.length; i += 1) {
    const salt = salts[i] >>> 0;
    const mixedPrev = splitMix32Avalanche((sm + 0x9e3779b9) >>> 0);
    const mixedSalt = splitMix32Avalanche((salt + Math.imul(i + 1, 0x85ebca6b)) >>> 0);
    sm = splitMix32Avalanche((mixedPrev ^ rotl32(mixedSalt, 1)) >>> 0);
  }

  const s = new Uint32Array(4);
  for (let i = 0; i < 4; i += 1) {
    sm = (sm + 0x9e3779b9) >>> 0;
    s[i] = splitMix32Avalanche(sm);
  }
  if ((s[0] | s[1] | s[2] | s[3]) === 0) {
    s[0] = 0x9e3779b9;
  }

  const nextUint32 = (): number => {
    const result = Math.imul(rotl32(Math.imul(s[1], 5) >>> 0, 7), 9) >>> 0;
    const t = (s[1] << 9) >>> 0;

    s[2] = (s[2] ^ s[0]) >>> 0;
    s[3] = (s[3] ^ s[1]) >>> 0;
    s[1] = (s[1] ^ s[2]) >>> 0;
    s[0] = (s[0] ^ s[3]) >>> 0;

    s[2] = (s[2] ^ t) >>> 0;
    s[3] = rotl32(s[3], 11);

    return result;
  };

  const next = (): number => nextUint32() / UINT32_RANGE;
  const nextInt = (maxExclusive: number): number => sampleUnbiasedInt(nextUint32, maxExclusive);
  const getState = (): number => ((s[0] ^ s[1] ^ s[2] ^ s[3]) >>> 0) || 1;
  const shuffle = createFisherYatesShuffle(nextInt);

  return {
    isCrypto: false,
    next,
    nextInt,
    getState,
    shuffle,
  };
}

/**
 * Returns a deterministic xoshiro128** RNG when an explicit finite seed is provided,
 * otherwise returns a fresh cryptographic RNG.
 */
export function createGameRng(seed: number | undefined, ...salts: number[]): CardPhysicsRng {
  if (isExplicitSeed(seed)) {
    return createSeededPhysicsRng(seed, ...salts);
  }
  return createCryptoRng();
}

/**
 * Advances per-hand seed state cleanly across multi-hand matches.
 * Unseeded live games draw fresh cryptographic entropy; seeded games advance via SplitMix32 avalanche.
 */
export function advanceSeedState(
  currentSeedState: number,
  explicitConfigSeed: number | undefined,
  salt = 0x9e3779b9,
): number {
  if (!isExplicitSeed(explicitConfigSeed)) {
    return createCryptoRng().getState();
  }
  let z = ((currentSeedState >>> 0) + (salt >>> 0) + 0x9e3779b9) >>> 0;
  z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
  z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
  return ((z ^ (z >>> 16)) >>> 0) || 1;
}

function sampleBinomialHalf(n: number, rng: CardPhysicsRng | SeededRng): number {
  let k = 0;
  for (let i = 0; i < n; i += 1) {
    k += rng.nextInt(2);
  }
  return k;
}

/**
 * Performs a physically modeled casino shuffle with exact Uniform(S_n) output:
 * 1. Table Wash (unbiased Fisher-Yates)
 * 2. Bayer-Diaconis Gilbert-Shannon-Reeds (GSR) binomial dovetail riffle passes
 * 3. Overhand strip peel (3–4 reversed packets)
 * 4. Clamped binomial deck cut
 */
export function physicalShuffleDeckWithTelemetry<T>(
  cards: readonly T[],
  rng: CardPhysicsRng | SeededRng,
  options?: PhysicalShuffleOptions,
): { cards: T[]; telemetry: ShufflePhysicsTelemetry } {
  const n = cards.length;

  if (n <= 1) {
    return {
      cards: [...cards],
      telemetry: {
        cardCount: n,
        rifflePasses: 0,
        splitCounts: [],
        stripPackets: 0,
        cutIndex: 0,
        isCrypto: 'isCrypto' in rng ? Boolean(rng.isCrypto) : false,
      },
    };
  }

  // Step 1 — Table Wash (Unbiased Fisher-Yates)
  let deck = [...cards];
  for (let i = n - 1; i > 0; i -= 1) {
    const j = rng.nextInt(i + 1);
    const tmp = deck[i];
    deck[i] = deck[j];
    deck[j] = tmp;
  }

  // Step 2 — Bayer-Diaconis GSR Binomial Dovetail Riffle Passes
  const defaultRiffles = n >= 10 ? 7 : n >= 4 ? 3 : 0;
  const rifflePasses =
    options?.rifflePasses !== undefined && Number.isFinite(options.rifflePasses)
      ? Math.max(0, Math.floor(options.rifflePasses))
      : defaultRiffles;

  const splitCounts: number[] = [];
  for (let pass = 0; pass < rifflePasses; pass += 1) {
    const k = sampleBinomialHalf(n, rng);
    splitCounts.push(k);

    const nextDeck = new Array<T>(n);
    let leftIdx = 0;
    let rightIdx = k;
    let leftRem = k;
    let rightRem = n - k;
    let outIdx = 0;

    while (leftRem > 0 && rightRem > 0) {
      if (rng.nextInt(leftRem + rightRem) < leftRem) {
        nextDeck[outIdx] = deck[leftIdx];
        leftIdx += 1;
        leftRem -= 1;
      } else {
        nextDeck[outIdx] = deck[rightIdx];
        rightIdx += 1;
        rightRem -= 1;
      }
      outIdx += 1;
    }

    while (leftRem > 0) {
      nextDeck[outIdx] = deck[leftIdx];
      leftIdx += 1;
      leftRem -= 1;
      outIdx += 1;
    }

    while (rightRem > 0) {
      nextDeck[outIdx] = deck[rightIdx];
      rightIdx += 1;
      rightRem -= 1;
      outIdx += 1;
    }

    deck = nextDeck;
  }

  // Step 3 — Overhand Strip Peel (3–4 packets peeled from top and stacked in reversed packet order)
  let stripPackets = 0;
  if (options?.withStrip !== false && n >= 12) {
    const targetPackets = 3 + rng.nextInt(2);
    const minPacketSize = Math.max(2, Math.floor(n / 5));
    const maxPacketSize = Math.max(3, Math.floor(n / 3));
    const packets: T[][] = [];
    let remaining = n;

    for (let p = 0; p < targetPackets - 1; p += 1) {
      const packetsAfter = targetPackets - 1 - p;
      const minAllowed = Math.max(minPacketSize, remaining - packetsAfter * maxPacketSize);
      const maxAllowed = Math.min(maxPacketSize, remaining - packetsAfter * minPacketSize);
      const low = Math.min(minAllowed, maxAllowed);
      const high = maxAllowed;
      const peelSize =
        high <= low
          ? high
          : low + rng.nextInt(high - low + 1);
      const start = remaining - peelSize;
      packets.push(deck.slice(start, remaining));
      remaining = start;
    }
    packets.push(deck.slice(0, remaining));

    const stripped: T[] = [];
    for (let p = 0; p < packets.length; p += 1) {
      const packet = packets[p];
      for (let i = 0; i < packet.length; i += 1) {
        stripped.push(packet[i]);
      }
    }
    deck = stripped;
    stripPackets = packets.length;
  }

  // Step 4 — Random Binomial Deck Cut
  let cutIndex = 0;
  if (options?.withCut !== false && n >= 2) {
    const minCut = Math.max(1, Math.floor(0.2 * n));
    const maxCut = Math.min(n - 1, Math.ceil(0.8 * n));
    const rawCut = sampleBinomialHalf(n, rng);
    cutIndex = Math.max(minCut, Math.min(maxCut, rawCut));
    deck = [...deck.slice(cutIndex), ...deck.slice(0, cutIndex)];
  }

  return {
    cards: deck,
    telemetry: {
      cardCount: n,
      rifflePasses,
      splitCounts,
      stripPackets,
      cutIndex,
      isCrypto: 'isCrypto' in rng ? Boolean(rng.isCrypto) : false,
    },
  };
}

/**
 * Convenience wrapper returning only the physically shuffled deck.
 */
export function physicalShuffleDeck<T>(
  cards: readonly T[],
  rng: CardPhysicsRng | SeededRng,
  options?: PhysicalShuffleOptions,
): T[] {
  return physicalShuffleDeckWithTelemetry(cards, rng, options).cards;
}

/**
 * Deals `cardsPerSeat` cards clockwise from the top of `deck` (`working.pop()`),
 * returning each seat's hand and the remaining stock (whose top is `remainingStock[length - 1]`).
 */
export function dealRoundRobinClockwise<T>(
  deck: readonly T[],
  seatCount: number,
  cardsPerSeat: number,
  startSeatIndex = 0,
): { hands: T[][]; remainingStock: T[] } {
  const working = [...deck];
  const seats = Number.isFinite(seatCount) ? Math.floor(seatCount) : 0;
  if (seats <= 0) {
    return { hands: [], remainingStock: working };
  }

  const rounds = Number.isFinite(cardsPerSeat) ? Math.max(0, Math.floor(cardsPerSeat)) : 0;
  const hands: T[][] = Array.from({ length: seats }, () => []);
  const firstSeat = Number.isFinite(startSeatIndex)
    ? ((Math.trunc(startSeatIndex) % seats) + seats) % seats
    : 0;

  for (let round = 0; round < rounds; round += 1) {
    for (let offset = 0; offset < seats; offset += 1) {
      if (working.length === 0) {
        return { hands, remainingStock: working };
      }
      const seat = (firstSeat + offset) % seats;
      hands[seat].push(working.pop()!);
    }
  }

  return { hands, remainingStock: working };
}

/**
 * Deals the entire `deck` clockwise 1 card at a time from the top (`working.pop()`) until empty.
 */
export function dealEntireDeckClockwise<T>(
  deck: readonly T[],
  seatCount: number,
  startSeatIndex = 0,
): T[][] {
  const seats = Number.isFinite(seatCount) ? Math.floor(seatCount) : 0;
  if (seats <= 0) {
    return [];
  }

  const hands: T[][] = Array.from({ length: seats }, () => []);
  const working = [...deck];
  let seat = Number.isFinite(startSeatIndex)
    ? ((Math.trunc(startSeatIndex) % seats) + seats) % seats
    : 0;

  while (working.length > 0) {
    hands[seat].push(working.pop()!);
    seat = (seat + 1) % seats;
  }

  return hands;
}

/**
 * Builds and physically shuffles a multi-deck casino shoe (e.g. 6-deck Blackjack),
 * computes cut-card depth from penetration (default 0.78), and burns the top card cleanly.
 */
export function createMultiDeckShoe(
  rng: CardPhysicsRng | SeededRng = createCryptoRng(),
  options?: MultiDeckShoeOptions,
): MultiDeckShoe {
  const deckCount =
    options?.deckCount !== undefined && Number.isFinite(options.deckCount)
      ? Math.max(1, Math.floor(options.deckCount))
      : 6;
  const penetration =
    options?.penetration !== undefined && Number.isFinite(options.penetration)
      ? Math.max(0, Math.min(1, options.penetration))
      : 0.78;

  const rawCards: Card[] = [];
  for (let d = 0; d < deckCount; d += 1) {
    for (const suit of STANDARD_SUITS) {
      for (const rank of STANDARD_RANKS) {
        rawCards.push({
          id: deckCount > 1 ? `d${d}-${suit}-${rank}` : `${suit}-${rank}`,
          suit,
          rank,
        });
      }
    }
  }

  const totalCards = rawCards.length;
  const shuffled = physicalShuffleDeck(rawCards, rng);
  const cutCardDepthCards = Math.round(totalCards * (1 - penetration));

  const burned = shuffled.pop();
  const burnedCards = burned ? [burned] : [];

  return {
    deckCount,
    totalCards,
    penetration,
    cutCardDepthCards,
    burnedCards,
    cards: shuffled,
  };
}
