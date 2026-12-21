import { describe, expect, it } from 'vitest';
import { getDailyChallengeForDate, shiftDateKey } from '../../src/core/daily';
import type { Rank, Suit } from '../../src/core/types';
import {
  advanceSeedState,
  createCryptoRng,
  createGameRng,
  createMultiDeckShoe,
  createSeededPhysicsRng,
  dealEntireDeckClockwise,
  dealRoundRobinClockwise,
  isExplicitSeed,
  physicalShuffleDeck,
  physicalShuffleDeckWithTelemetry,
} from '../../src/games/cardPhysicsRng';
import { createInitialGameState, createStandardDeck } from '../../src/games/go-fish/rules';

const ALL_SUITS: readonly Suit[] = ['spades', 'hearts', 'diamonds', 'clubs'];
const ALL_RANKS: readonly Rank[] = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];

describe('Card Physics & Cryptographic RNG Verification Suite', () => {
  it('1. OS CSPRNG (createCryptoRng): produces distinct 52-card permutations and falls back safely when Web Crypto is missing or throws', () => {
    const deck = createStandardDeck();
    const liveRng = createCryptoRng();
    expect(liveRng.isCrypto).toBe(true);

    const seenPermutations = new Set<string>();
    for (let trial = 0; trial < 200; trial += 1) {
      const shuffled = physicalShuffleDeck(deck, createCryptoRng());
      expect(shuffled).toHaveLength(52);
      const ids = shuffled.map((c) => c.id);
      expect(new Set(ids).size).toBe(52);
      seenPermutations.add(ids.join(','));
    }
    // Across 52! space, 200 independent OS-CSPRNG shuffles must all be strictly distinct
    expect(seenPermutations.size).toBe(200);

    // Runtime fallback safety: (a) missing globalThis.crypto, (b) crypto.getRandomValues throws
    const originalCryptoDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
    try {
      Object.defineProperty(globalThis, 'crypto', {
        value: undefined,
        configurable: true,
        writable: true,
      });
      const fallbackMissing = createCryptoRng();
      expect(fallbackMissing.isCrypto).toBe(false);
      const permA = physicalShuffleDeck(deck, fallbackMissing);
      const permB = physicalShuffleDeck(deck, fallbackMissing);
      expect(permA).toHaveLength(52);
      expect(new Set(permA.map((c) => c.id)).size).toBe(52);
      expect(permA.map((c) => c.id).join(',')).not.toBe(permB.map((c) => c.id).join(','));
      for (let i = 0; i < 64; i += 1) {
        const u = fallbackMissing.next();
        expect(u).toBeGreaterThanOrEqual(0);
        expect(u).toBeLessThan(1);
        const k = fallbackMissing.nextInt(52);
        expect(Number.isInteger(k) && k >= 0 && k < 52).toBe(true);
      }

      // (b) crypto exists, but getRandomValues throws mid-flight
      Object.defineProperty(globalThis, 'crypto', {
        value: {
          getRandomValues: () => {
            throw new Error('Simulated WebCrypto entropy failure');
          },
        },
        configurable: true,
        writable: true,
      });
      const fallbackThrowing = createCryptoRng();
      const firstDraw = fallbackThrowing.nextInt(52);
      expect(fallbackThrowing.isCrypto).toBe(false);
      expect(firstDraw).toBeGreaterThanOrEqual(0);
      expect(firstDraw).toBeLessThan(52);
      const permC = physicalShuffleDeck(deck, fallbackThrowing);
      expect(new Set(permC.map((c) => c.id)).size).toBe(52);
    } finally {
      if (originalCryptoDescriptor) {
        Object.defineProperty(globalThis, 'crypto', originalCryptoDescriptor);
      }
    }
  });

  it('2. Unbiased rejection sampling: rejects top modulo-bias residue strictly and handles edge/large bounds safely', () => {
    const UINT32_RANGE = 0x100000000;
    const originalCryptoDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
    try {
      // For bound = 52: 2^32 % 52 === 48, so limit = 2^32 - 48 = 0xffffffd0.
      // Any u32 in [0xffffffd0, 0xffffffff] MUST be rejected so buckets 0..47 never receive extra mass!
      const bound52 = 52;
      const limit52 = Math.floor(UINT32_RANGE / bound52) * bound52;
      expect(UINT32_RANGE - limit52).toBe(48);

      // For bound = 3: 2^32 % 3 === 1, so limit = 2^32 - 1 = 0xffffffff.
      const limit3 = Math.floor(UINT32_RANGE / 3) * 3;
      expect(limit3).toBe(0xffffffff);

      let refillCalls = 0;
      const scriptedWords = [
        // Bound 52 probe: 4 rejected words [limit52..0xffffffff], then accepted word (52 * 10 + 37 = 557) -> 37
        limit52,
        limit52 + 1,
        limit52 + 2,
        0xffffffff,
        52 * 10 + 37,
        // Bound 3 probe: rejected word 0xffffffff, then accepted word (3 * 7 + 2 = 23) -> 2
        0xffffffff,
        23,
      ];

      Object.defineProperty(globalThis, 'crypto', {
        value: {
          getRandomValues: (arr: Uint32Array) => {
            refillCalls += 1;
            for (let i = 0; i < arr.length; i += 1) {
              arr[i] = i < scriptedWords.length ? scriptedWords[i] : (i * 17 + 1) >>> 0;
            }
            return arr;
          },
        },
        configurable: true,
        writable: true,
      });

      const mockRng = createCryptoRng();
      expect(mockRng.nextInt(52)).toBe(37);
      expect(mockRng.nextInt(3)).toBe(2);
      expect(refillCalls).toBe(1);
    } finally {
      if (originalCryptoDescriptor) {
        Object.defineProperty(globalThis, 'crypto', originalCryptoDescriptor);
      }
    }

    // Edge bounds and >32-bit bounds must never hang or return out-of-range values
    const rng = createSeededPhysicsRng(20260401);
    expect(rng.nextInt(0)).toBe(0);
    expect(rng.nextInt(-10)).toBe(0);
    expect(rng.nextInt(1)).toBe(0);
    expect(rng.nextInt(Number.NaN)).toBe(0);
    expect(rng.nextInt(Number.POSITIVE_INFINITY)).toBe(0);
    for (let i = 0; i < 100; i += 1) {
      const frac = rng.nextInt(5.9);
      expect(Number.isInteger(frac) && frac >= 0 && frac < 5).toBe(true);
      const bigBound = 0x1_0000_0005;
      const bigVal = rng.nextInt(bigBound);
      expect(Number.isInteger(bigVal) && bigVal >= 0 && bigVal < bigBound).toBe(true);
    }

    // 52,000-sample chi-squared check on nextInt(52)
    const buckets = new Array<number>(52).fill(0);
    for (let i = 0; i < 52_000; i += 1) {
      buckets[rng.nextInt(52)] += 1;
    }
    const expected = 1000;
    const chi2 = buckets.reduce((acc, obs) => acc + ((obs - expected) ** 2) / expected, 0);
    // df = 51 -> mean = 51, sd ≈ 10.1; 15..95 safely verifies uniformity without false positives
    expect(chi2).toBeGreaterThan(15);
    expect(chi2).toBeLessThan(95);
  });

  it('3. physicalShuffleDeckWithTelemetry: executes Wash -> 7x GSR riffle -> overhand strip -> clamped cut and passes 5,000-trial 52-card positional chi-squared uniformity', () => {
    const deck = createStandardDeck();
    const originalSnapshot = deck.map((c) => c.id);
    const rng = createSeededPhysicsRng(0x51a7f1e);

    // Single telemetry inspection + immutability check
    const single = physicalShuffleDeckWithTelemetry(deck, rng);
    expect(deck.map((c) => c.id)).toEqual(originalSnapshot);
    expect(single.cards).toHaveLength(52);
    expect(new Set(single.cards.map((c) => c.id)).size).toBe(52);
    expect(single.telemetry.cardCount).toBe(52);
    expect(single.telemetry.rifflePasses).toBe(7);
    expect(single.telemetry.splitCounts).toHaveLength(7);
    for (const k of single.telemetry.splitCounts) {
      expect(k).toBeGreaterThanOrEqual(0);
      expect(k).toBeLessThanOrEqual(52);
    }
    expect([3, 4]).toContain(single.telemetry.stripPackets);
    expect(single.telemetry.cutIndex).toBeGreaterThanOrEqual(Math.floor(0.2 * 52));
    expect(single.telemetry.cutIndex).toBeLessThanOrEqual(Math.ceil(0.8 * 52));
    expect(single.telemetry.isCrypto).toBe(false);

    // Small deck & options boundary checks
    expect(physicalShuffleDeckWithTelemetry([], rng).telemetry.rifflePasses).toBe(0);
    expect(physicalShuffleDeckWithTelemetry([deck[0]], rng).telemetry.rifflePasses).toBe(0);
    expect(physicalShuffleDeckWithTelemetry(deck.slice(0, 3), rng).telemetry.rifflePasses).toBe(0);
    expect(physicalShuffleDeckWithTelemetry(deck.slice(0, 6), rng).telemetry.rifflePasses).toBe(3);
    const noStripNoCut = physicalShuffleDeckWithTelemetry(deck, rng, {
      rifflePasses: 0,
      withStrip: false,
      withCut: false,
    });
    expect(noStripNoCut.telemetry.rifflePasses).toBe(0);
    expect(noStripNoCut.telemetry.stripPackets).toBe(0);
    expect(noStripNoCut.telemetry.cutIndex).toBe(0);
    expect(new Set(noStripNoCut.cards.map((c) => c.id)).size).toBe(52);

    // Strip-only & invalid/negative rifflePasses guard checks
    const stripOnly = physicalShuffleDeckWithTelemetry(deck, rng, {
      rifflePasses: -3,
      withStrip: true,
      withCut: false,
    });
    expect(stripOnly.telemetry.rifflePasses).toBe(0);
    expect([3, 4]).toContain(stripOnly.telemetry.stripPackets);
    expect(stripOnly.telemetry.cutIndex).toBe(0);
    expect(new Set(stripOnly.cards.map((c) => c.id)).size).toBe(52);
    const nanRiffles = physicalShuffleDeckWithTelemetry(deck, rng, {
      rifflePasses: Number.NaN,
    });
    expect(nanRiffles.telemetry.rifflePasses).toBe(7);

    // 5,000-trial 52-card positional chi-squared uniformity test
    const TRIALS = 5_000;
    const idToIdx = new Map<string, number>(deck.map((c, idx) => [c.id, idx]));
    const posMatrix: number[][] = Array.from({ length: 52 }, () => new Array<number>(52).fill(0));
    let splitSum = 0;
    let strip3Count = 0;
    let strip4Count = 0;

    for (let t = 0; t < TRIALS; t += 1) {
      const res = physicalShuffleDeckWithTelemetry(deck, rng);
      expect(res.telemetry.rifflePasses).toBe(7);
      expect(res.telemetry.cutIndex).toBeGreaterThanOrEqual(10);
      expect(res.telemetry.cutIndex).toBeLessThanOrEqual(42);
      if (res.telemetry.stripPackets === 3) strip3Count += 1;
      if (res.telemetry.stripPackets === 4) strip4Count += 1;
      for (const s of res.telemetry.splitCounts) splitSum += s;
      for (let pos = 0; pos < 52; pos += 1) {
        const cardIdx = idToIdx.get(res.cards[pos].id)!;
        posMatrix[cardIdx][pos] += 1;
      }
    }

    // GSR binomial splits should center tightly around 26.0, and strip packets split roughly 50/50 between 3 and 4
    const avgSplit = splitSum / (TRIALS * 7);
    expect(avgSplit).toBeGreaterThan(25.7);
    expect(avgSplit).toBeLessThan(26.3);
    expect(strip3Count).toBeGreaterThan(2200);
    expect(strip4Count).toBeGreaterThan(2200);

    const expectedPerCell = TRIALS / 52;
    let totalChi2 = 0;
    let maxCardChi2 = 0;
    for (let cardIdx = 0; cardIdx < 52; cardIdx += 1) {
      let cardChi2 = 0;
      for (let pos = 0; pos < 52; pos += 1) {
        const diff = posMatrix[cardIdx][pos] - expectedPerCell;
        cardChi2 += (diff * diff) / expectedPerCell;
      }
      totalChi2 += cardChi2;
      if (cardChi2 > maxCardChi2) maxCardChi2 = cardChi2;
    }

    // Total df = 51 * 51 = 2601 (sd ≈ 72.1); mean per-card chi2 ≈ 51
    const meanCardChi2 = totalChi2 / 52;
    expect(meanCardChi2).toBeGreaterThan(38);
    expect(meanCardChi2).toBeLessThan(65);
    expect(maxCardChi2).toBeLessThan(115);
    expect(totalChi2).toBeGreaterThan(2250);
    expect(totalChi2).toBeLessThan(2950);
  });

  it('4. dealRoundRobinClockwise & dealEntireDeckClockwise: enforce exact top-pop clockwise order and guard zero/negative/fractional inputs', () => {
    const seq = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]; // top of deck is 10 (popped first!)

    // 3 seats, 2 cards each starting at Seat 1: pop 10->s1, 9->s2, 8->s0, 7->s1, 6->s2, 5->s0
    const rr = dealRoundRobinClockwise(seq, 3, 2, 1);
    expect(rr.hands).toEqual([
      [8, 5],
      [10, 7],
      [9, 6],
    ]);
    expect(rr.remainingStock).toEqual([1, 2, 3, 4]);
    // Input array untouched
    expect(seq).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);

    // Negative startSeatIndex wraps cleanly modulo seatCount (-1 mod 3 === 2)
    const rrNeg = dealRoundRobinClockwise(seq, 3, 2, -1);
    expect(rrNeg.hands).toEqual([
      [9, 6],
      [8, 5],
      [10, 7],
    ]);

    // Fractional seatCount/cardsPerSeat floor cleanly; zero/negative/NaN seatCount return empty hands & full stock
    const rrFrac = dealRoundRobinClockwise(seq, 2.9, 3.8, 0);
    expect(rrFrac.hands).toHaveLength(2);
    expect(rrFrac.hands[0]).toEqual([10, 8, 6]);
    expect(rrFrac.hands[1]).toEqual([9, 7, 5]);
    expect(rrFrac.remainingStock).toEqual([1, 2, 3, 4]);

    for (const badSeats of [0, -2, Number.NaN, Number.POSITIVE_INFINITY]) {
      const guarded = dealRoundRobinClockwise(seq, badSeats, 3, 0);
      expect(guarded.hands).toEqual([]);
      expect(guarded.remainingStock).toEqual(seq);
      expect(dealEntireDeckClockwise(seq, badSeats, 0)).toEqual([]);
    }

    // Requesting more cards than deck size stops cleanly without undefined holes
    const exhausted = dealRoundRobinClockwise([1, 2, 3], 2, 5, 0);
    expect(exhausted.hands).toEqual([[3, 1], [2]]);
    expect(exhausted.remainingStock).toEqual([]);

    // Full 52-card deal across 4 seats & 51-card Old Maid deal across 2/3 seats
    const deck52 = createStandardDeck();
    const hands4 = dealEntireDeckClockwise(deck52, 4, 2);
    expect(hands4.map((h) => h.length)).toEqual([13, 13, 13, 13]);
    expect(hands4[2][0].id).toBe(deck52[51].id);
    expect(hands4[3][0].id).toBe(deck52[50].id);
    expect(hands4[0][0].id).toBe(deck52[49].id);
    expect(hands4[1][0].id).toBe(deck52[48].id);
    expect(new Set(hands4.flat().map((c) => c.id)).size).toBe(52);

    const deck51 = deck52.slice(0, 51);
    const hands3 = dealEntireDeckClockwise(deck51, 3.7, 1);
    expect(hands3.map((h) => h.length)).toEqual([17, 17, 17]);
    const hands2 = dealEntireDeckClockwise(deck51, 2, 1);
    expect(hands2.map((h) => h.length)).toEqual([25, 26]);
  });

  it('5. Seed handling (0 vs 0x6d2b79f5 vs NaN vs undefined) and advanceSeedState 10,000-step non-cycle proof', () => {
    expect(isExplicitSeed(0)).toBe(true);
    expect(isExplicitSeed(0x6d2b79f5)).toBe(true);
    expect(isExplicitSeed(-42)).toBe(true);
    expect(isExplicitSeed(Number.NaN)).toBe(false);
    expect(isExplicitSeed(Number.POSITIVE_INFINITY)).toBe(false);
    expect(isExplicitSeed(Number.NEGATIVE_INFINITY)).toBe(false);
    expect(isExplicitSeed(undefined)).toBe(false);

    // seed = 0 is deterministic and strictly distinct from seed = 0x6d2b79f5 and seed = 1 (both unsalted and salted)!
    const deck = createStandardDeck();
    const unsalted0 = physicalShuffleDeck(deck, createSeededPhysicsRng(0)).map((c) => c.id);
    const unsaltedMagic = physicalShuffleDeck(deck, createSeededPhysicsRng(0x6d2b79f5)).map((c) => c.id);
    expect(unsalted0).toEqual(physicalShuffleDeck(deck, createSeededPhysicsRng(0)).map((c) => c.id));
    expect(unsalted0).not.toEqual(unsaltedMagic);

    const r0a = createGameRng(0, 1);
    const r0b = createGameRng(0, 1);
    const rMagic = createGameRng(0x6d2b79f5, 1);
    const r1 = createGameRng(1, 1);

    expect(r0a.isCrypto).toBe(false);
    expect(rMagic.isCrypto).toBe(false);

    const deal0a = physicalShuffleDeck(deck, r0a).map((c) => c.id);
    const deal0b = physicalShuffleDeck(deck, r0b).map((c) => c.id);
    const dealMagic = physicalShuffleDeck(deck, rMagic).map((c) => c.id);
    const deal1 = physicalShuffleDeck(deck, r1).map((c) => c.id);

    expect(deal0a).toEqual(deal0b);
    expect(deal0a).not.toEqual(dealMagic);
    expect(deal0a).not.toEqual(deal1);
    expect(dealMagic).not.toEqual(deal1);

    // End-to-end game state verification: seed=0 vs seed=0x6d2b79f5 produce distinct reproducible deals
    const baseCfg = {
      rulePreset: 'classic' as const,
      playerCount: 2 as const,
      opponents: ['barnaby' as const],
      difficulty: 'club' as const,
      targetMode: 'quick' as const,
      autoPond: true,
      worldId: 'park_bench' as const,
      deckId: 'hoyle_heritage' as const,
      jumboIndex: true,
    };
    const stSeed0A = createInitialGameState({ ...baseCfg, seed: 0 }, 'Tester');
    const stSeed0B = createInitialGameState({ ...baseCfg, seed: 0 }, 'Tester');
    const stSeedMagic = createInitialGameState({ ...baseCfg, seed: 0x6d2b79f5 }, 'Tester');
    expect(stSeed0A.players[0].hand.map((c) => c.id)).toEqual(stSeed0B.players[0].hand.map((c) => c.id));
    expect(stSeed0A.pond.map((c) => c.id)).not.toEqual(stSeedMagic.pond.map((c) => c.id));

    // Non-explicit seeds fall back to OS CSPRNG
    expect(createGameRng(undefined).isCrypto).toBe(true);
    expect(createGameRng(Number.NaN).isCrypto).toBe(true);
    expect(createGameRng(Number.POSITIVE_INFINITY).isCrypto).toBe(true);

    // advanceSeedState non-cycle proof across 10,000 steps from seed=0, seed=1, seed=0xffffffff
    for (const startSeed of [0, 1, 0xffffffff]) {
      let cur = startSeed;
      const seen = new Set<number>();
      for (let i = 0; i < 10_000; i += 1) {
        const next = advanceSeedState(cur, startSeed, 0x9e3779b9);
        expect(next).toBeGreaterThan(0);
        expect(next).toBeLessThanOrEqual(0xffffffff);
        expect(next).not.toBe(cur);
        expect(seen.has(next), `Short cycle detected at step ${i} for seed ${startSeed}`).toBe(false);
        seen.add(next);
        cur = next;
      }
      expect(seen.size).toBe(10_000);
    }

    // Unseeded advanceSeedState draws live crypto entropy
    const liveStates = new Set<number>();
    for (let i = 0; i < 32; i += 1) {
      liveStates.add(advanceSeedState(1, undefined));
    }
    expect(liveStates.size).toBeGreaterThan(28);
  }, 20_000);

  it('6. getDailyChallengeForDate: 365-day sweep proves zero world-to-bottom-suit correlation', () => {
    const countsByWorldSuit = new Map<string, Record<Suit, number>>();
    const worldTotals = new Map<string, number>();
    const suitTotals: Record<Suit, number> = { spades: 0, hearts: 0, diamonds: 0, clubs: 0 };

    let dateKey = '2026-01-01';
    for (let day = 0; day < 365; day += 1) {
      const spec = getDailyChallengeForDate(dateKey);
      const st = createInitialGameState(spec.config, 'DailyTester');
      // Check bottom card of the dealt Pond (index 0) — never correlated with world selection!
      const bottomSuit = st.pond[0].suit;
      const worldId = spec.config.worldId;

      if (!countsByWorldSuit.has(worldId)) {
        countsByWorldSuit.set(worldId, { spades: 0, hearts: 0, diamonds: 0, clubs: 0 });
      }
      countsByWorldSuit.get(worldId)![bottomSuit] += 1;
      worldTotals.set(worldId, (worldTotals.get(worldId) ?? 0) + 1);
      suitTotals[bottomSuit] += 1;

      dateKey = shiftDateKey(dateKey, 1);
    }

    // All 6 worlds and all 4 suits appear cleanly across the year
    expect(countsByWorldSuit.size).toBe(6);
    for (const s of ALL_SUITS) {
      expect(suitTotals[s]).toBeGreaterThan(55);
      expect(suitTotals[s]).toBeLessThan(130);
    }

    // Contingency chi-squared (6 worlds x 4 suits -> df = 15): verifies world and deck bottom suit are independent
    let contingencyChi2 = 0;
    for (const [worldId, row] of countsByWorldSuit.entries()) {
      const rowTotal = worldTotals.get(worldId)!;
      expect(rowTotal).toBeGreaterThan(30);
      // Every world must experience all 4 bottom suits across the year!
      for (const suit of ALL_SUITS) {
        expect(row[suit], `${worldId} never saw bottom suit ${suit}`).toBeGreaterThan(0);
        const exp = (rowTotal * suitTotals[suit]) / 365;
        contingencyChi2 += ((row[suit] - exp) ** 2) / exp;
      }
    }
    // df = 15: p = 0.0005 critical value is ~40.0; independent RNG yields ~15
    expect(contingencyChi2).toBeLessThan(40);
  });

  it('7. createMultiDeckShoe: builds exact 6-deck (312-card) Blackjack shoe with burn card, cut-card penetration, and custom deck options', () => {
    const rng = createSeededPhysicsRng(0xb1ac4ac4);
    const shoe6 = createMultiDeckShoe(rng);

    expect(shoe6.deckCount).toBe(6);
    expect(shoe6.totalCards).toBe(312);
    expect(shoe6.penetration).toBe(0.78);
    expect(shoe6.cutCardDepthCards).toBe(Math.round(312 * (1 - 0.78)));
    expect(shoe6.burnedCards).toHaveLength(1);
    expect(shoe6.cards).toHaveLength(311);

    const all312 = [...shoe6.burnedCards, ...shoe6.cards];
    expect(all312).toHaveLength(312);
    expect(new Set(all312.map((c) => c.id)).size).toBe(312);

    const rankCounts = new Map<Rank, number>();
    const suitCounts = new Map<Suit, number>();
    for (const c of all312) {
      rankCounts.set(c.rank, (rankCounts.get(c.rank) ?? 0) + 1);
      suitCounts.set(c.suit, (suitCounts.get(c.suit) ?? 0) + 1);
    }
    for (const r of ALL_RANKS) {
      expect(rankCounts.get(r)).toBe(24);
    }
    for (const s of ALL_SUITS) {
      expect(suitCounts.get(s)).toBe(78);
    }

    // Custom 8-deck shoe & single-deck shoe checks
    const shoe8 = createMultiDeckShoe(rng, { deckCount: 8, penetration: 0.75 });
    expect(shoe8.totalCards).toBe(416);
    expect(shoe8.burnedCards).toHaveLength(1);
    expect(shoe8.cards).toHaveLength(415);
    expect(shoe8.cutCardDepthCards).toBe(104);
    expect(new Set([...shoe8.burnedCards, ...shoe8.cards].map((c) => c.id)).size).toBe(416);

    const shoe1 = createMultiDeckShoe(rng, { deckCount: 1, penetration: 0.65 });
    expect(shoe1.totalCards).toBe(52);
    expect(shoe1.burnedCards).toHaveLength(1);
    expect(shoe1.cards).toHaveLength(51);
    expect(shoe1.cards.every((c) => !c.id.startsWith('d0-'))).toBe(true);
  });
});
