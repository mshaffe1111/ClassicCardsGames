import {
  conjugateSubject,
  formatPossessive,
  getMascotDef,
  getRankShortLabel,
  getSuitSymbol,
} from '../../core/catalog';
import { mulberry32, type Prng } from '../../core/rng';
import type {
  Card,
  DifficultyTier,
  MascotId,
  Rank,
  RivalTemperamentState,
  Suit,
} from '../../core/types';
import {
  advanceSeedState,
  createGameRng,
  dealRoundRobinClockwise,
  physicalShuffleDeck,
} from '../cardPhysicsRng';
import { createStandardDeck } from '../go-fish/rules';
import { getPersonalityProfile } from '../personalities';

export type GinRummyMode = 'standard' | 'oklahoma';

export interface GinRummyConfig {
  mode: GinRummyMode;
  opponent: MascotId;
  difficulty: DifficultyTier;
  targetMode: 'quick' | 'standard' | 'grand'; // 50 / 100 / 150 pts
  /** Optional house rule: true restricts hand-ending to 0-deadwood Straight Gin / Big Gin (blocks 1..10 knocks). */
  straightGinOnly?: boolean;
  seed?: number;
}

export interface GinMeld {
  kind: 'set' | 'run';
  cards: Card[];
}

export interface GinMeldSolution {
  melds: GinMeld[];
  deadwood: Card[];
  deadwoodPoints: number;
}

export interface GinPlayerState {
  id: string;
  name: string;
  isHuman: boolean;
  mascotId?: MascotId;
  hand: Card[];
  score: number;
  handsWon: number;
  ginsCount: number;
  undercutsCount: number;
}

export interface GinShowdownResult {
  outcome: 'gin' | 'big_gin' | 'knock_win' | 'undercut' | 'wall_draw';
  knockerId?: string;
  winnerId?: string;
  pointsAwarded: number;
  multiplier: number;
  knockerMelds: GinMeld[];
  knockerDeadwood: Card[];
  knockerDeadwoodPts: number;
  defenderMelds: GinMeld[];
  defenderLayoffs: Card[];
  defenderDeadwood: Card[];
  defenderNetDeadwoodPts: number;
}

export interface GinEvent {
  seq: number;
  actorId: string;
  actorName: string;
  kind:
    | 'deal'
    | 'pass_upcard'
    | 'draw_stock'
    | 'draw_discard'
    | 'discard'
    | 'knock'
    | 'gin'
    | 'wall_draw';
  card?: Card;
  points?: number;
  message: string;
}

export type GinFirstUpcardPhase =
  | 'non_dealer_option'
  | 'dealer_option'
  | 'non_dealer_must_stock';

export interface GinRummyState {
  config: GinRummyConfig;
  handNumber: number;
  turnNumber: number;
  phase: 'drawing' | 'discarding' | 'hand_over' | 'match_over';
  dealerIndex?: 0 | 1;
  firstUpcardPhase?: GinFirstUpcardPhase;
  activePlayerIndex: 0 | 1;
  players: [GinPlayerState, GinPlayerState];
  stock: Card[];
  discardPile: Card[];
  openingUpcard: Card;
  knockLimit: number;      // 10 in standard; openingUpcard value (0..10) in oklahoma (Ace => 0 = Gin only!)
  scoreMultiplier: number; // 2 if oklahoma & openingUpcard is spades, else 1
  justPickedDiscardId?: string;
  publicPickedByPlayer: Record<string, Card[]>;
  showdown?: GinShowdownResult;
  history: GinEvent[];
  undosUsed: number;
  seedState: number;
  headline: string;
  detail: string;
}

export type GinRummyAction =
  | { type: 'PASS_UPCARD'; actorId: string }
  | { type: 'DRAW_STOCK'; actorId: string }
  | { type: 'DRAW_DISCARD'; actorId: string }
  | { type: 'DISCARD'; actorId: string; cardId: string }
  | {
      type: 'KNOCK_OR_GIN';
      actorId: string;
      discardCardId?: string;
      orderedHandIds?: readonly string[];
    }
  | { type: 'START_NEXT_HAND' };

/**
 * Compile-time zero-peeking CPU public view: never exposes opponent hand or stock order!
 */
export interface GinCpuPublicView {
  mode: GinRummyMode;
  difficulty: DifficultyTier;
  myPlayerId: string;
  mascotId?: MascotId;
  myHand: Card[];
  phase: GinRummyState['phase'];
  firstUpcardPhase?: GinFirstUpcardPhase;
  knockLimit: number;
  topDiscard?: Card;
  justPickedDiscardId?: string;
  stockCount: number;
  discardPileHistory: Card[];
  opponentPublicPickups: Card[];
}

export function ginDeadwoodValue(rank: Rank): number {
  if (rank === 14) return 1; // Ace is ALWAYS 1 pt in Gin Rummy!
  if (rank >= 10) return 10;
  return rank;
}

export function ginRunOrder(rank: Rank): number {
  return rank === 14 ? 1 : rank; // Ace is 1 (A-2-3), King is 13 (J-Q-K)
}

export function getGinTargetScore(targetMode: GinRummyConfig['targetMode']): number {
  switch (targetMode) {
    case 'quick':
      return 50;
    case 'grand':
      return 150;
    case 'standard':
    default:
      return 100;
  }
}

interface CandidateMask {
  mask: number;
  meld: GinMeld;
  ptsSaved: number;
}

function buildGinCandidateMelds(cards: readonly Card[]): CandidateMask[] {
  const cardPts = cards.map((c) => ginDeadwoodValue(c.rank));
  const candidates: CandidateMask[] = [];

  // 1. Candidate Sets (3 or 4 of same rank)
  const byRank = new Map<Rank, number[]>();
  cards.forEach((c, idx) => {
    const arr = byRank.get(c.rank) ?? [];
    arr.push(idx);
    byRank.set(c.rank, arr);
  });

  for (const indices of byRank.values()) {
    if (indices.length >= 3) {
      for (let i = 0; i < indices.length; i += 1) {
        for (let j = i + 1; j < indices.length; j += 1) {
          for (let k = j + 1; k < indices.length; k += 1) {
            const sub = [indices[i], indices[j], indices[k]];
            const mask = (1 << sub[0]) | (1 << sub[1]) | (1 << sub[2]);
            candidates.push({
              mask,
              meld: { kind: 'set', cards: sub.map((ix) => cards[ix]) },
              ptsSaved: sub.reduce((s, ix) => s + cardPts[ix], 0),
            });
          }
        }
      }
      if (indices.length === 4) {
        const mask =
          (1 << indices[0]) | (1 << indices[1]) | (1 << indices[2]) | (1 << indices[3]);
        candidates.push({
          mask,
          meld: { kind: 'set', cards: indices.map((ix) => cards[ix]) },
          ptsSaved: indices.reduce((s, ix) => s + cardPts[ix], 0),
        });
      }
    }
  }

  // 2. Candidate Runs (3+ consecutive same suit in ginRunOrder 1..13)
  const suits: Suit[] = ['spades', 'hearts', 'diamonds', 'clubs'];
  for (const suit of suits) {
    const suited = cards
      .map((c, idx) => ({ card: c, idx, ord: ginRunOrder(c.rank) }))
      .filter((x) => x.card.suit === suit)
      .sort((a, b) => a.ord - b.ord);

    for (let start = 0; start < suited.length; start += 1) {
      const chain = [suited[start]];
      for (let end = start + 1; end < suited.length; end += 1) {
        if (suited[end].ord === chain[chain.length - 1].ord + 1) {
          chain.push(suited[end]);
          if (chain.length >= 3) {
            const mask = chain.reduce((m, item) => m | (1 << item.idx), 0);
            candidates.push({
              mask,
              meld: { kind: 'run', cards: chain.map((item) => item.card) },
              ptsSaved: chain.reduce((s, item) => s + cardPts[item.idx], 0),
            });
          }
        } else if (suited[end].ord > chain[chain.length - 1].ord + 1) {
          break;
        }
      }
    }
  }

  return candidates;
}

/**
 * Exact optimal dynamic/backtracking meld partitioner for <= 11-card Gin Rummy hands.
 * Finds the true global minimum deadwood partition across all non-overlapping Sets & Suited Runs.
 */
export function solveOptimalGinMelds(cards: readonly Card[]): GinMeldSolution {
  const n = cards.length;
  if (n === 0) {
    return { melds: [], deadwood: [], deadwoodPoints: 0 };
  }

  const cardPts = cards.map((c) => ginDeadwoodValue(c.rank));
  const totalPts = cardPts.reduce((a, b) => a + b, 0);
  const candidates = buildGinCandidateMelds(cards);

  let bestSaved = 0;
  let bestCardCount = 0;
  let bestChosen: GinMeld[] = [];

  function dfs(idx: number, usedMask: number, saved: number, chosen: GinMeld[]): void {
    const usedCards = chosen.reduce((s, m) => s + m.cards.length, 0);
    if (saved > bestSaved || (saved === bestSaved && usedCards > bestCardCount)) {
      bestSaved = saved;
      bestCardCount = usedCards;
      bestChosen = [...chosen];
    }
    for (let i = idx; i < candidates.length; i += 1) {
      const cand = candidates[i];
      if ((usedMask & cand.mask) === 0) {
        chosen.push(cand.meld);
        dfs(i + 1, usedMask | cand.mask, saved + cand.ptsSaved, chosen);
        chosen.pop();
      }
    }
  }

  if (candidates.length > 0) {
    dfs(0, 0, 0, []);
  }

  const meldedIds = new Set<string>();
  for (const m of bestChosen) {
    for (const c of m.cards) meldedIds.add(c.id);
  }
  const deadwood = cards
    .filter((c) => !meldedIds.has(c.id))
    .sort((a, b) => ginRunOrder(a.rank) - ginRunOrder(b.rank));

  return {
    melds: bestChosen,
    deadwood,
    deadwoodPoints: totalPts - bestSaved,
  };
}

export interface SpatialGinContiguousSegment {
  startIndex: number;
  endIndex: number; // inclusive
  kind: 'run' | 'set';
  cards: Card[];
}

export interface SpatialGinMeldSolution extends GinMeldSolution {
  contiguousSegments: SpatialGinContiguousSegment[];
}

function isContiguousGinSet(slice: readonly Card[]): boolean {
  if (slice.length < 3 || slice.length > 4) return false;
  const rank = slice[0].rank;
  const suits = new Set<Suit>();
  for (const c of slice) {
    if (c.rank !== rank || suits.has(c.suit)) return false;
    suits.add(c.suit);
  }
  return true;
}

function isContiguousGinRun(slice: readonly Card[]): boolean {
  if (slice.length < 3) return false;
  const suit = slice[0].suit;
  for (const c of slice) {
    if (c.suit !== suit) return false;
  }
  const ords = slice.map((c) => ginRunOrder(c.rank));
  let isAsc = true;
  let isDesc = true;
  for (let i = 1; i < ords.length; i += 1) {
    if (ords[i] !== ords[i - 1] + 1) isAsc = false;
    if (ords[i] !== ords[i - 1] - 1) isDesc = false;
  }
  return isAsc || isDesc;
}

/**
 * Two-Pass Contiguous-First Spatial Gin Meld Solver:
 * - Pass 1 locks physically contiguous left-to-right runs (`5♠-6♠-7♠` or `7♠-6♠-5♠`) and sets (`7♠-7♥-7♦`) FIRST,
 *   guaranteeing a pivot card manually placed inside `[5♠, 6♠, 7♠]` is NEVER stolen by non-adjacent `[7♥, 7♦]`.
 * - Pass 2 runs exact min-deadwood cover across only the remaining unclaimed cards so unsorted Turn-1 deals
 *   or newly drawn 11th cards still count toward live Deadwood & Knock eligibility.
 */
export function solveSpatialFirstGinMelds(orderedCards: readonly Card[]): SpatialGinMeldSolution {
  const n = orderedCards.length;
  if (n === 0) {
    return { melds: [], deadwood: [], deadwoodPoints: 0, contiguousSegments: [] };
  }

  const cardPts = orderedCards.map((c) => ginDeadwoodValue(c.rank));
  const segByStart = new Map<number, SpatialGinContiguousSegment[]>();

  for (let start = 0; start <= n - 3; start += 1) {
    const list: SpatialGinContiguousSegment[] = [];
    for (let end = start + 2; end < n; end += 1) {
      const slice = orderedCards.slice(start, end + 1);
      if (isContiguousGinRun(slice)) {
        list.push({ startIndex: start, endIndex: end, kind: 'run', cards: slice });
      } else if (isContiguousGinSet(slice)) {
        list.push({ startIndex: start, endIndex: end, kind: 'set', cards: slice });
      }
    }
    if (list.length > 0) {
      segByStart.set(start, list);
    }
  }

  // Exact DP over contiguous segments [0..n-1]: maximize points saved, breaking ties left-to-right!
  let bestSegs: SpatialGinContiguousSegment[] = [];
  let bestSaved = -1;
  let bestCount = -1;

  function searchContiguous(
    pos: number,
    saved: number,
    count: number,
    chosen: SpatialGinContiguousSegment[],
  ): void {
    if (pos >= n) {
      if (saved > bestSaved || (saved === bestSaved && count > bestCount)) {
        bestSaved = saved;
        bestCount = count;
        bestSegs = [...chosen];
      }
      return;
    }
    // Option A (Left-to-right priority!): take a valid contiguous meld starting at `pos`
    const candidatesAtPos = segByStart.get(pos);
    if (candidatesAtPos) {
      // Prefer longer contiguous melds starting at `pos` first
      for (let idx = candidatesAtPos.length - 1; idx >= 0; idx -= 1) {
        const seg = candidatesAtPos[idx];
        let segPts = 0;
        for (let k = seg.startIndex; k <= seg.endIndex; k += 1) segPts += cardPts[k];
        chosen.push(seg);
        searchContiguous(seg.endIndex + 1, saved + segPts, count + seg.cards.length, chosen);
        chosen.pop();
      }
    }
    // Option B: leave card at `pos` unclaimed by Pass 1
    searchContiguous(pos + 1, saved, count, chosen);
  }

  searchContiguous(0, 0, 0, []);

  const claimedIndices = new Set<number>();
  for (const seg of bestSegs) {
    for (let k = seg.startIndex; k <= seg.endIndex; k += 1) {
      claimedIndices.add(k);
    }
  }

  const residualCards = orderedCards.filter((_, idx) => !claimedIndices.has(idx));
  const pass2 = solveOptimalGinMelds(residualCards);

  const combinedMelds: GinMeld[] = [
    ...bestSegs.map((seg) => ({ kind: seg.kind, cards: [...seg.cards] })),
    ...pass2.melds,
  ];

  return {
    melds: combinedMelds,
    deadwood: pass2.deadwood,
    deadwoodPoints: pass2.deadwoodPoints,
    contiguousSegments: bestSegs,
  };
}

export function countGinMeldedCards(sol: GinMeldSolution): number {
  return sol.melds.reduce((sum, m) => sum + m.cards.length, 0);
}

/**
 * Evaluates an 11-card hand (during 'discarding') to find Big Gin or the lowest-deadwood 10-card discard!
 */
export function evaluateElevenCardKnockOptions(
  hand11: readonly Card[],
  knockLimit: number,
  forbiddenDiscardId?: string,
): {
  canBigGin: boolean;
  canGin: boolean;
  canKnock: boolean;
  bestDiscardCard?: Card;
  bestAfterDiscard: GinMeldSolution;
} {
  let bestCard: Card | undefined;
  let bestSol: GinMeldSolution | undefined;

  for (const c of hand11) {
    if (c.id === forbiddenDiscardId) continue;
    const rem = hand11.filter((x) => x.id !== c.id);
    const sol = solveOptimalGinMelds(rem);
    const solMelded = countGinMeldedCards(sol);
    const bestMelded = bestSol ? countGinMeldedCards(bestSol) : -1;
    if (
      !bestSol ||
      sol.deadwoodPoints < bestSol.deadwoodPoints ||
      (sol.deadwoodPoints === bestSol.deadwoodPoints && solMelded > bestMelded) ||
      (sol.deadwoodPoints === bestSol.deadwoodPoints &&
        solMelded === bestMelded &&
        ginDeadwoodValue(c.rank) > ginDeadwoodValue(bestCard!.rank))
    ) {
      bestSol = sol;
      bestCard = c;
    }
  }

  if (hand11.length === 11) {
    const full11 = solveOptimalGinMelds(hand11);
    if (full11.deadwoodPoints === 0) {
      return {
        canBigGin: true,
        canGin: true,
        canKnock: true,
        bestDiscardCard: bestCard,
        bestAfterDiscard: full11,
      };
    }
  }

  const resolvedSol = bestSol ?? solveOptimalGinMelds(hand11);
  const canGin = resolvedSol.deadwoodPoints === 0;
  const canKnock = canGin || resolvedSol.deadwoodPoints <= knockLimit;
  return {
    canBigGin: false,
    canGin,
    canKnock,
    bestDiscardCard: bestCard,
    bestAfterDiscard: resolvedSol,
  };
}

const SUIT_BIT: Record<Suit, number> = {
  clubs: 1,
  diamonds: 2,
  hearts: 4,
  spades: 8,
};

/**
 * Exact backtracking defender layoff solver onto knocker's melds during a non-Gin knock.
 * Explores all valid layoff sequences across Sets (3->4) and Runs (low/high ends) to find
 * the provable minimum remaining deadwood points!
 */
export function computeDefenderLayoffs(
  knockerMelds: readonly GinMeld[],
  defenderDeadwood: readonly Card[],
): { laidOff: Card[]; remainingDeadwood: Card[]; remainingPoints: number } {
  const n = defenderDeadwood.length;
  if (n === 0 || knockerMelds.length === 0) {
    const rem = [...defenderDeadwood].sort((a, b) => ginRunOrder(a.rank) - ginRunOrder(b.rank));
    return {
      laidOff: [],
      remainingDeadwood: rem,
      remainingPoints: rem.reduce((s, c) => s + ginDeadwoodValue(c.rank), 0),
    };
  }

  interface WorkingMeld {
    kind: 'set' | 'run';
    rank: Rank;
    suit: Suit;
    size: number;
    suitMask: number;
    minOrd: number;
    maxOrd: number;
  }

  const melds: WorkingMeld[] = knockerMelds.map((m) => {
    const sorted = [...m.cards].sort((a, b) => ginRunOrder(a.rank) - ginRunOrder(b.rank));
    let suitMask = 0;
    for (const c of sorted) suitMask |= SUIT_BIT[c.suit];
    return {
      kind: m.kind,
      rank: sorted[0].rank,
      suit: sorted[0].suit,
      size: sorted.length,
      suitMask,
      minOrd: ginRunOrder(sorted[0].rank),
      maxOrd: ginRunOrder(sorted[sorted.length - 1].rank),
    };
  });

  const cards = [...defenderDeadwood];
  const cardPts = cards.map((c) => ginDeadwoodValue(c.rank));
  const cardOrds = cards.map((c) => ginRunOrder(c.rank));
  const totalPts = cardPts.reduce((a, b) => a + b, 0);

  // Defensive fallback only for unrealistic synthetic inputs > 20 cards (real Gin deadwood is <= 10)
  if (n > 20) {
    const pool = [...cards].sort((a, b) => ginDeadwoodValue(b.rank) - ginDeadwoodValue(a.rank));
    const laidOff: Card[] = [];
    let changed = true;
    while (changed) {
      changed = false;
      for (let i = 0; i < pool.length; i += 1) {
        const card = pool[i];
        const ord = ginRunOrder(card.rank);
        for (const wm of melds) {
          if (wm.kind === 'set') {
            if (wm.size < 4 && wm.rank === card.rank && (wm.suitMask & SUIT_BIT[card.suit]) === 0) {
              wm.size += 1;
              wm.suitMask |= SUIT_BIT[card.suit];
              laidOff.push(card);
              pool.splice(i, 1);
              changed = true;
              break;
            }
          } else if (wm.suit === card.suit) {
            if (ord === wm.minOrd - 1) {
              wm.minOrd = ord;
              laidOff.push(card);
              pool.splice(i, 1);
              changed = true;
              break;
            }
            if (ord === wm.maxOrd + 1) {
              wm.maxOrd = ord;
              laidOff.push(card);
              pool.splice(i, 1);
              changed = true;
              break;
            }
          }
        }
        if (changed) break;
      }
    }
    return {
      laidOff,
      remainingDeadwood: pool.sort((a, b) => ginRunOrder(a.rank) - ginRunOrder(b.rank)),
      remainingPoints: pool.reduce((s, c) => s + ginDeadwoodValue(c.rank), 0),
    };
  }

  const fullMask = (1 << n) - 1;
  let bestRemPts = totalPts;
  let bestLaidCount = 0;
  let bestRemMask = fullMask;
  let bestOrder: number[] = [];
  const visited = new Set<string>();
  const curOrder: number[] = [];

  const makeStateKey = (remMask: number): string => {
    let key = `${remMask}`;
    for (let m = 0; m < melds.length; m += 1) {
      const wm = melds[m];
      key += wm.kind === 'set' ? `|s${wm.size}:${wm.suitMask}` : `|r${wm.minOrd}-${wm.maxOrd}`;
    }
    return key;
  };

  const dfs = (remMask: number, remPts: number, laidCount: number): void => {
    if (remPts < bestRemPts || (remPts === bestRemPts && laidCount > bestLaidCount)) {
      bestRemPts = remPts;
      bestLaidCount = laidCount;
      bestRemMask = remMask;
      bestOrder = [...curOrder];
    }
    if (remMask === 0) return;

    const stateKey = makeStateKey(remMask);
    if (visited.has(stateKey)) return;
    visited.add(stateKey);

    for (let i = 0; i < n; i += 1) {
      if ((remMask & (1 << i)) === 0) continue;
      const card = cards[i];
      const ord = cardOrds[i];
      const bit = SUIT_BIT[card.suit];
      const nextMask = remMask ^ (1 << i);
      const nextPts = remPts - cardPts[i];

      for (let m = 0; m < melds.length; m += 1) {
        const wm = melds[m];
        if (wm.kind === 'set') {
          if (wm.size < 4 && wm.rank === card.rank && (wm.suitMask & bit) === 0) {
            wm.size += 1;
            wm.suitMask |= bit;
            curOrder.push(i);
            dfs(nextMask, nextPts, laidCount + 1);
            curOrder.pop();
            wm.suitMask ^= bit;
            wm.size -= 1;
          }
        } else if (wm.suit === card.suit) {
          if (ord === wm.minOrd - 1) {
            wm.minOrd = ord;
            curOrder.push(i);
            dfs(nextMask, nextPts, laidCount + 1);
            curOrder.pop();
            wm.minOrd = ord + 1;
          } else if (ord === wm.maxOrd + 1) {
            wm.maxOrd = ord;
            curOrder.push(i);
            dfs(nextMask, nextPts, laidCount + 1);
            curOrder.pop();
            wm.maxOrd = ord - 1;
          }
        }
      }
    }
  };

  dfs(fullMask, totalPts, 0);

  const laidOff = bestOrder.map((idx) => cards[idx]);
  const remainingDeadwood: Card[] = [];
  for (let i = 0; i < n; i += 1) {
    if ((bestRemMask & (1 << i)) !== 0) {
      remainingDeadwood.push(cards[i]);
    }
  }
  remainingDeadwood.sort((a, b) => ginRunOrder(a.rank) - ginRunOrder(b.rank));

  return {
    laidOff,
    remainingDeadwood,
    remainingPoints: bestRemPts,
  };
}

export interface DefenderShowdownSolution {
  defenderMelds: GinMeld[];
  defenderLayoffs: Card[];
  defenderDeadwood: Card[];
  defenderNetDeadwoodPts: number;
}

/**
 * Provably optimal joint defender showdown solver: searches ALL valid disjoint meld partitions of
 * `defenderHand` jointly with exact `computeDefenderLayoffs` of leftover cards onto `knockerMelds`,
 * finding the true global minimum `defenderNetDeadwoodPts`!
 */
export function solveOptimalDefenderShowdown(
  knockerMelds: readonly GinMeld[],
  defenderHand: readonly Card[],
): DefenderShowdownSolution {
  const n = defenderHand.length;
  if (n === 0) {
    return {
      defenderMelds: [],
      defenderLayoffs: [],
      defenderDeadwood: [],
      defenderNetDeadwoodPts: 0,
    };
  }

  const candidates = buildGinCandidateMelds(defenderHand);
  const fullMask = (1 << n) - 1;
  const layoffCache = new Map<number, ReturnType<typeof computeDefenderLayoffs>>();

  const getLayoff = (leftoverMask: number) => {
    const cached = layoffCache.get(leftoverMask);
    if (cached) return cached;
    const leftover: Card[] = [];
    for (let i = 0; i < n; i += 1) {
      if ((leftoverMask & (1 << i)) !== 0) leftover.push(defenderHand[i]);
    }
    const res = computeDefenderLayoffs(knockerMelds, leftover);
    layoffCache.set(leftoverMask, res);
    return res;
  };

  let bestNetPts = Infinity;
  let bestRemCount = Infinity;
  let bestMeldCards = -1;
  let bestMelds: GinMeld[] = [];
  let bestLayoffs: Card[] = [];
  let bestDeadwood: Card[] = [];

  const dfs = (idx: number, usedMask: number, chosen: GinMeld[]): void => {
    const leftoverMask = fullMask ^ usedMask;
    const layoff = getLayoff(leftoverMask);
    const remCount = layoff.remainingDeadwood.length;
    const meldCards = chosen.reduce((s, m) => s + m.cards.length, 0);

    if (
      layoff.remainingPoints < bestNetPts ||
      (layoff.remainingPoints === bestNetPts && remCount < bestRemCount) ||
      (layoff.remainingPoints === bestNetPts &&
        remCount === bestRemCount &&
        meldCards > bestMeldCards)
    ) {
      bestNetPts = layoff.remainingPoints;
      bestRemCount = remCount;
      bestMeldCards = meldCards;
      bestMelds = [...chosen];
      bestLayoffs = layoff.laidOff;
      bestDeadwood = layoff.remainingDeadwood;
    }

    for (let i = idx; i < candidates.length; i += 1) {
      const cand = candidates[i];
      if ((usedMask & cand.mask) === 0) {
        chosen.push(cand.meld);
        dfs(i + 1, usedMask | cand.mask, chosen);
        chosen.pop();
      }
    }
  };

  dfs(0, 0, []);

  return {
    defenderMelds: bestMelds,
    defenderLayoffs: bestLayoffs,
    defenderDeadwood: bestDeadwood,
    defenderNetDeadwoodPts: bestNetPts,
  };
}

function dealGinHand(
  config: GinRummyConfig,
  existingPlayers: [GinPlayerState, GinPlayerState] | null,
  handNumber: number,
  humanName: string,
  dealerIndex: 0 | 1 = 1,
): GinRummyState {
  const starter: 0 | 1 = dealerIndex === 0 ? 1 : 0;
  const rng = createGameRng(config.seed, handNumber, 0x91a700);
  const deck = physicalShuffleDeck(createStandardDeck(), rng);
  const { hands, remainingStock } = dealRoundRobinClockwise(deck, 2, 10, starter);
  const mascot = getMascotDef(config.opponent);

  const players: [GinPlayerState, GinPlayerState] = existingPlayers
    ? [
        { ...existingPlayers[0], hand: hands[0] },
        { ...existingPlayers[1], hand: hands[1] },
      ]
    : [
        {
          id: 'human',
          name: humanName,
          isHuman: true,
          hand: hands[0],
          score: 0,
          handsWon: 0,
          ginsCount: 0,
          undercutsCount: 0,
        },
        {
          id: 'cpu-1',
          name: mascot.name,
          isHuman: false,
          mascotId: config.opponent,
          hand: hands[1],
          score: 0,
          handsWon: 0,
          ginsCount: 0,
          undercutsCount: 0,
        },
      ];

  const stock = [...remainingStock];
  const openingUpcard = stock.pop()!;

  // Oklahoma Gin ALWAYS derives knockLimit from the opening upcard (Ace = 0 Gin Only, 2..10 = face value, J/Q/K = 10;
  // Spades double hand points!) — never let a leftover `straightGinOnly` toggle from Standard Gin override Oklahoma!
  const effectiveStraightGinOnly = config.mode !== 'oklahoma' && Boolean(config.straightGinOnly);
  const resolvedConfig: GinRummyConfig =
    config.mode === 'oklahoma' && config.straightGinOnly
      ? { ...config, straightGinOnly: false }
      : config;
  const knockLimit = effectiveStraightGinOnly
    ? 0
    : config.mode === 'oklahoma'
      ? openingUpcard.rank === 14
        ? 0
        : ginDeadwoodValue(openingUpcard.rank)
      : 10;
  const scoreMultiplier = config.mode === 'oklahoma' && openingUpcard.suit === 'spades' ? 2 : 1;

  const upLabel = `${getRankShortLabel(openingUpcard.rank)}${getSuitSymbol(openingUpcard.suit)}`;
  const okNote = effectiveStraightGinOnly
    ? ` • Straight Gin Only (0 DW)${scoreMultiplier === 2 ? ' • 2× SPADES!' : ''}`
    : config.mode === 'oklahoma'
      ? `${knockLimit === 0 ? ' • Oklahoma GIN ONLY (0 DW)' : ` • Oklahoma Knock ≤ ${knockLimit}`}${scoreMultiplier === 2 ? ' • 2× SPADES!' : ''}`
      : ' • Knock ≤ 10';

  return {
    config: resolvedConfig,
    handNumber,
    turnNumber: 1,
    phase: 'drawing',
    dealerIndex,
    firstUpcardPhase: 'non_dealer_option',
    activePlayerIndex: starter,
    players,
    stock,
    discardPile: [openingUpcard],
    openingUpcard,
    knockLimit,
    scoreMultiplier,
    publicPickedByPlayer: { human: [], 'cpu-1': [] },
    history: [
      {
        seq: 1,
        actorId: players[starter].id,
        actorName: players[starter].name,
        kind: 'deal',
        card: openingUpcard,
        message: `Hand ${handNumber}: Upcard ${upLabel}${okNote}.`,
      },
    ],
    undosUsed: 0,
    seedState: advanceSeedState(rng.getState(), config.seed, (handNumber ^ 0x91a700) >>> 0),
    headline: `${players[starter].name} — Take ${upLabel} or Pass`,
    detail: `10 cards dealt${okNote}. First option on ${upLabel}: take it or pass to ${players[dealerIndex].name}.`,
  };
}

export function createInitialGinRummyState(
  config: GinRummyConfig,
  humanName = 'You',
): GinRummyState {
  // Hand 1: CPU at seat 1 deals so Human at seat 0 is non-dealer and acts first!
  return dealGinHand(config, null, 1, humanName, 1);
}

export function toGinCpuPublicView(state: GinRummyState, myPlayerId: string): GinCpuPublicView {
  const me = state.players.find((p) => p.id === myPlayerId)!;
  const opp = state.players.find((p) => p.id !== myPlayerId)!;
  return {
    mode: state.config.mode,
    difficulty: state.config.difficulty,
    myPlayerId,
    mascotId: me.mascotId,
    myHand: me.hand.map((c) => ({ ...c })),
    phase: state.phase,
    firstUpcardPhase: state.firstUpcardPhase,
    knockLimit: state.knockLimit,
    topDiscard: state.discardPile[state.discardPile.length - 1]
      ? { ...state.discardPile[state.discardPile.length - 1] }
      : undefined,
    justPickedDiscardId: state.justPickedDiscardId,
    stockCount: state.stock.length,
    discardPileHistory: state.discardPile.map((c) => ({ ...c })),
    opponentPublicPickups: (state.publicPickedByPlayer[opp.id] ?? []).map((c) => ({ ...c })),
  };
}

export type GinDrawCoachKind = 'upcard_meld_upgrade' | 'late_stock_trim' | 'draw_stock';

export interface GinDrawEvaluation {
  kind: GinDrawCoachKind;
  recommendDiscardPile: boolean;
  currentDeadwood: number;
  currentMeldedCardCount: number;
  currentMeldCount: number;
  bestDiscardPickupDeadwood: number;
  bestDiscardPickupMeldedCardCount: number;
  bestDiscardPickupMeldCount: number;
  bestDiscardCard?: Card;
  liveMeldOuts: string[];
  coachTitle: string;
  recommendedLabel: string;
  reason: string;
}

const ALL_GIN_SUITS: readonly Suit[] = ['clubs', 'diamonds', 'hearts', 'spades'];
const ALL_GIN_RANKS_IN_RUN_ORDER: readonly Rank[] = [14, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];

export function computeGinLiveMeldOuts(
  hand: readonly Card[],
  unavailableIds?: ReadonlySet<string>,
): string[] {
  const blocked = new Set<string>(hand.map((c) => c.id));
  if (unavailableIds) {
    for (const id of unavailableIds) blocked.add(id);
  }
  const curSol = solveOptimalGinMelds(hand);
  const curMelded = countGinMeldedCards(curSol);
  const deadwood = curSol.deadwood;

  // Identify exact 2-card unmelded pairs & 2-card same-suit sequences (adjacent or 1-gap inside run)
  const pairRanks = new Set<Rank>();
  const rankCounts = new Map<Rank, number>();
  for (const c of deadwood) {
    const next = (rankCounts.get(c.rank) ?? 0) + 1;
    rankCounts.set(c.rank, next);
    if (next >= 2) pairRanks.add(c.rank);
  }

  const sequenceTargetIds = new Set<string>();
  for (const suit of ALL_GIN_SUITS) {
    const ords = deadwood
      .filter((c) => c.suit === suit)
      .map((c) => ginRunOrder(c.rank))
      .sort((a, b) => a - b);
    for (let i = 0; i < ords.length; i += 1) {
      for (let j = i + 1; j < ords.length; j += 1) {
        const diff = ords[j] - ords[i];
        if (diff === 1) {
          if (ords[i] - 1 >= 1) {
            const rPrev = ALL_GIN_RANKS_IN_RUN_ORDER[ords[i] - 2];
            sequenceTargetIds.add(`${suit}-${rPrev}`);
          }
          if (ords[j] + 1 <= 13) {
            const rNext = ALL_GIN_RANKS_IN_RUN_ORDER[ords[j]];
            sequenceTargetIds.add(`${suit}-${rNext}`);
          }
        } else if (diff === 2) {
          const rMid = ALL_GIN_RANKS_IN_RUN_ORDER[ords[i]];
          sequenceTargetIds.add(`${suit}-${rMid}`);
        }
      }
    }
  }

  const primaryOuts: string[] = [];
  const extensionOuts: string[] = [];

  for (const rank of ALL_GIN_RANKS_IN_RUN_ORDER) {
    for (const suit of ALL_GIN_SUITS) {
      const id = `${suit}-${rank}`;
      if (blocked.has(id)) continue;
      const cand: Card = { id, suit, rank };
      const badge = `${getRankShortLabel(rank)}${getSuitSymbol(suit)}`;
      const isDirectPairOrSeqOut = pairRanks.has(rank) || sequenceTargetIds.has(id);
      const nextSol = solveOptimalGinMelds([...hand, cand]);
      const nextMelded = countGinMeldedCards(nextSol);
      if (isDirectPairOrSeqOut && nextMelded > curMelded) {
        primaryOuts.push(badge);
      } else if (nextMelded >= curMelded + 2) {
        primaryOuts.push(badge);
      } else if (nextMelded > curMelded) {
        extensionOuts.push(badge);
      }
    }
  }

  return [...primaryOuts, ...extensionOuts].slice(0, 8);
}

export function evaluateGinDrawDecision(
  hand10: readonly Card[],
  topDiscard: Card | undefined,
  knockLimit: number,
  stockCount: number,
  unavailableIds?: ReadonlySet<string>,
  effectiveKnockMax = knockLimit,
): GinDrawEvaluation {
  const blocked = new Set<string>(hand10.map((c) => c.id));
  if (topDiscard) blocked.add(topDiscard.id);
  if (unavailableIds) {
    for (const id of unavailableIds) blocked.add(id);
  }
  const currentSol = solveOptimalGinMelds(hand10);
  const currentDeadwood = currentSol.deadwoodPoints;
  const currentMeldedCardCount = countGinMeldedCards(currentSol);
  const currentMeldCount = currentSol.melds.length;
  const liveMeldOuts = computeGinLiveMeldOuts(hand10, blocked);
  const hasHighCard = currentSol.deadwood.some((c) => ginDeadwoodValue(c.rank) >= 8);
  const giveAwayClause = hasHighCard
    ? 'without giving away a high card'
    : 'without revealing your hand shape';

  if (!topDiscard) {
    const outsClause =
      liveMeldOuts.length > 0
        ? `to chase live meld outs (${liveMeldOuts.join(', ')}) `
        : 'to build fresh pairs and suited runs ';
    return {
      kind: 'draw_stock',
      recommendDiscardPile: false,
      currentDeadwood,
      currentMeldedCardCount,
      currentMeldCount,
      bestDiscardPickupDeadwood: currentDeadwood,
      bestDiscardPickupMeldedCardCount: currentMeldedCardCount,
      bestDiscardPickupMeldCount: currentMeldCount,
      liveMeldOuts,
      coachTitle: 'Gin Rummy Coach • Draw from Stock',
      recommendedLabel: 'Draw from Stock',
      reason: `Draw from Stock ${outsClause}${giveAwayClause}.`,
    };
  }

  const upcardBadge = `${getRankShortLabel(topDiscard.rank)}${getSuitSymbol(topDiscard.suit)}`;
  const withDiscard = [...hand10, topDiscard];
  const eval11 = evaluateElevenCardKnockOptions(withDiscard, knockLimit, topDiscard.id);
  const bestAfter = eval11.bestAfterDiscard;
  const bestDiscardPickupDeadwood = bestAfter.deadwoodPoints;
  const bestDiscardPickupMeldedCardCount = countGinMeldedCards(bestAfter);
  const bestDiscardPickupMeldCount = bestAfter.melds.length;
  const discardBadge = eval11.bestDiscardCard
    ? `${getRankShortLabel(eval11.bestDiscardCard.rank)}${getSuitSymbol(eval11.bestDiscardCard.suit)}`
    : 'deadwood';

  const knockCap = Math.min(knockLimit, effectiveKnockMax);
  const strictlyIncreasesMeldedCards =
    bestDiscardPickupMeldedCardCount > currentMeldedCardCount;
  // Never recommend picking up a useless card merely because deadwood was already <= knockLimit!
  const unlocksImmediateKnockOrGin =
    eval11.canBigGin ||
    (eval11.canGin && currentDeadwood > 0) ||
    (bestDiscardPickupDeadwood <= knockCap && bestDiscardPickupDeadwood < currentDeadwood);

  if (strictlyIncreasesMeldedCards || unlocksImmediateKnockOrGin) {
    let reason: string;
    if (strictlyIncreasesMeldedCards && unlocksImmediateKnockOrGin) {
      reason =
        bestDiscardPickupDeadwood === 0
          ? `Take ${upcardBadge} from the Discard Pile — it expands your melded cards (${currentMeldedCardCount} → ${bestDiscardPickupMeldedCardCount}) and unlocks GIN!`
          : `Take ${upcardBadge} from the Discard Pile — it expands your melded cards (${currentMeldedCardCount} → ${bestDiscardPickupMeldedCardCount}) and unlocks an immediate ${bestDiscardPickupDeadwood}-pt Knock!`;
    } else if (strictlyIncreasesMeldedCards) {
      reason = `Take ${upcardBadge} from the Discard Pile — it immediately upgrades your melds (${currentMeldedCardCount} → ${bestDiscardPickupMeldedCardCount} melded cards, cutting deadwood to ${bestDiscardPickupDeadwood} pts)!`;
    } else {
      reason =
        bestDiscardPickupDeadwood === 0
          ? `Take ${upcardBadge} from the Discard Pile — shedding ${discardBadge} immediately completes a 0-pt GIN!`
          : `Take ${upcardBadge} from the Discard Pile — shedding ${discardBadge} immediately drops deadwood to ${bestDiscardPickupDeadwood} pts (≤${knockLimit} Knock limit)!`;
    }

    return {
      kind: 'upcard_meld_upgrade',
      recommendDiscardPile: true,
      currentDeadwood,
      currentMeldedCardCount,
      currentMeldCount,
      bestDiscardPickupDeadwood,
      bestDiscardPickupMeldedCardCount,
      bestDiscardPickupMeldCount,
      bestDiscardCard: eval11.bestDiscardCard,
      liveMeldOuts,
      coachTitle: 'Gin Rummy Coach • Upcard Meld Upgrade',
      recommendedLabel: `Take ${upcardBadge} from Discard`,
      reason,
    };
  }

  const upcardValue = ginDeadwoodValue(topDiscard.rank);
  const deadwoodCut = currentDeadwood - bestDiscardPickupDeadwood;
  if (stockCount <= 10 && upcardValue <= 3 && deadwoodCut >= 7) {
    return {
      kind: 'late_stock_trim',
      recommendDiscardPile: true,
      currentDeadwood,
      currentMeldedCardCount,
      currentMeldCount,
      bestDiscardPickupDeadwood,
      bestDiscardPickupMeldedCardCount,
      bestDiscardPickupMeldCount,
      bestDiscardCard: eval11.bestDiscardCard,
      liveMeldOuts,
      coachTitle: 'Gin Rummy Coach • Late-Stock Deadwood Trim',
      recommendedLabel: `Take ${upcardBadge} (Deadwood Trim)`,
      reason: `${upcardBadge} forms no new meld, yet with only ${stockCount} Stock cards left, taking ${upcardBadge} to shed ${discardBadge} trims deadwood by ${deadwoodCut} pts (${currentDeadwood} → ${bestDiscardPickupDeadwood} pts) for late-hand defense.`,
    };
  }

  const outsClause =
    liveMeldOuts.length > 0
      ? `draw from Stock to chase live meld outs (${liveMeldOuts.join(', ')}) ${giveAwayClause}.`
      : `draw from Stock to chase fresh pairs and suited runs ${giveAwayClause}.`;

  return {
    kind: 'draw_stock',
    recommendDiscardPile: false,
    currentDeadwood,
    currentMeldedCardCount,
    currentMeldCount,
    bestDiscardPickupDeadwood,
    bestDiscardPickupMeldedCardCount,
    bestDiscardPickupMeldCount,
    bestDiscardCard: eval11.bestDiscardCard,
    liveMeldOuts,
    coachTitle: 'Gin Rummy Coach • Draw from Stock',
    recommendedLabel: 'Draw from Stock',
    reason: `${upcardBadge} forms no meld with your hand — ${outsClause}`,
  };
}

function relaxedUpcardDirectlyFormsMeld(hand: readonly Card[], upcard: Card): boolean {
  let sameRank = 0;
  const suitOrds = new Set<number>();
  for (const c of hand) {
    if (c.rank === upcard.rank) sameRank += 1;
    if (c.suit === upcard.suit) suitOrds.add(ginRunOrder(c.rank));
  }
  if (sameRank >= 2) return true;
  const ord = ginRunOrder(upcard.rank);
  if (suitOrds.has(ord - 2) && suitOrds.has(ord - 1)) return true;
  if (suitOrds.has(ord - 1) && suitOrds.has(ord + 1)) return true;
  if (suitOrds.has(ord + 1) && suitOrds.has(ord + 2)) return true;
  return false;
}

function countLiveDeadwoodConnections(
  deadwood: readonly Card[],
  blockedIds: ReadonlySet<string>,
): number {
  let score = 0;
  const rankCounts = new Map<Rank, number>();
  for (const c of deadwood) {
    rankCounts.set(c.rank, (rankCounts.get(c.rank) ?? 0) + 1);
  }
  for (const [rank, cnt] of rankCounts.entries()) {
    if (cnt === 2) {
      let liveOuts = 0;
      for (const s of ALL_GIN_SUITS) {
        if (!blockedIds.has(`${s}-${rank}`)) liveOuts += 1;
      }
      score += liveOuts * 4;
    }
  }
  for (const suit of ALL_GIN_SUITS) {
    const ords = deadwood
      .filter((c) => c.suit === suit)
      .map((c) => ginRunOrder(c.rank))
      .sort((a, b) => a - b);
    for (let i = 0; i < ords.length; i += 1) {
      for (let j = i + 1; j < ords.length; j += 1) {
        const diff = ords[j] - ords[i];
        if (diff === 1) {
          let outs = 0;
          if (ords[i] - 1 >= 1) {
            const rPrev = ALL_GIN_RANKS_IN_RUN_ORDER[ords[i] - 2];
            if (!blockedIds.has(`${suit}-${rPrev}`)) outs += 1;
          }
          if (ords[j] + 1 <= 13) {
            const rNext = ALL_GIN_RANKS_IN_RUN_ORDER[ords[j]];
            if (!blockedIds.has(`${suit}-${rNext}`)) outs += 1;
          }
          score += outs * 4;
        } else if (diff === 2) {
          const rMid = ALL_GIN_RANKS_IN_RUN_ORDER[ords[i]];
          if (!blockedIds.has(`${suit}-${rMid}`)) score += 3;
        }
      }
    }
  }
  return score;
}

export function chooseGinCpuAction(
  view: GinCpuPublicView,
  rng: Prng,
  temperament: RivalTemperamentState = 'calm',
): GinRummyAction {
  const profile = getPersonalityProfile(view.mascotId);
  const tempKnockShift = temperament === 'tilted' ? 2 : temperament === 'ice_cold' ? -2 : 0;
  const isTurnOneUpcardOption =
    view.firstUpcardPhase === 'non_dealer_option' || view.firstUpcardPhase === 'dealer_option';
  const declineDrawAction: GinRummyAction = isTurnOneUpcardOption
    ? { type: 'PASS_UPCARD', actorId: view.myPlayerId }
    : { type: 'DRAW_STOCK', actorId: view.myPlayerId };

  // ============================================================================
  // RELAXED DIFFICULTY: Casual human-level heuristic — ZERO 11-card DFS sweep,
  // ZERO buried-discard counting, ZERO opponent-pickup tracking.
  // ============================================================================
  if (view.difficulty === 'relaxed') {
    if (view.phase === 'drawing') {
      if (view.firstUpcardPhase === 'non_dealer_must_stock') {
        return { type: 'DRAW_STOCK', actorId: view.myPlayerId };
      }
      if (view.topDiscard && relaxedUpcardDirectlyFormsMeld(view.myHand, view.topDiscard)) {
        return { type: 'DRAW_DISCARD', actorId: view.myPlayerId };
      }
      return declineDrawAction;
    }

    // Discarding phase (Relaxed): single-pass meld check + obvious Knock/Gin guard + casual high-deadwood shed
    const singleSol = solveOptimalGinMelds(view.myHand);
    if (view.myHand.length === 11 && singleSol.deadwoodPoints === 0) {
      return { type: 'KNOCK_OR_GIN', actorId: view.myPlayerId };
    }

    const legalHand = view.myHand.filter((c) => c.id !== view.justPickedDiscardId);
    const legalDeadwood = singleSol.deadwood.filter((c) => c.id !== view.justPickedDiscardId);

    // Bug 2A (Part 1): Never let ±2.25 discard variance cause Relaxed to miss a legal Knock or Gin!
    let bestKnockCard: Card | undefined;
    let bestKnockDw = Infinity;
    for (const c of legalHand) {
      const remSol = solveOptimalGinMelds(view.myHand.filter((x) => x.id !== c.id));
      if (
        remSol.deadwoodPoints <= view.knockLimit &&
        (remSol.deadwoodPoints < bestKnockDw ||
          (remSol.deadwoodPoints === bestKnockDw &&
            bestKnockCard !== undefined &&
            ginDeadwoodValue(c.rank) > ginDeadwoodValue(bestKnockCard.rank)))
      ) {
        bestKnockDw = remSol.deadwoodPoints;
        bestKnockCard = c;
      }
    }
    if (bestKnockCard) {
      return {
        type: 'KNOCK_OR_GIN',
        actorId: view.myPlayerId,
        discardCardId: bestKnockCard.id,
      };
    }

    // Bug 2A (Part 2): When legalDeadwood is empty (e.g. justPickedDiscardId was the sole deadwood card and
    // all other 10 cards are melded), evaluate resulting deadwood across all legal discards so Relaxed trims
    // an expendable end of a 4+ card meld instead of blindly shattering a 3-card 30-pt King set!
    if (legalDeadwood.length === 0) {
      const candidates = legalHand.length > 0 ? legalHand : view.myHand;
      let bestCard = candidates[0];
      let bestDw = Infinity;
      let bestCardVal = -1;
      for (const c of candidates) {
        const remSol = solveOptimalGinMelds(view.myHand.filter((x) => x.id !== c.id));
        const val = ginDeadwoodValue(c.rank);
        if (
          remSol.deadwoodPoints < bestDw ||
          (remSol.deadwoodPoints === bestDw && val > bestCardVal)
        ) {
          bestDw = remSol.deadwoodPoints;
          bestCardVal = val;
          bestCard = c;
        }
      }
      return {
        type: 'DISCARD',
        actorId: view.myPlayerId,
        cardId: bestCard.id,
      };
    }

    let chosenCard = legalDeadwood[0];
    let bestScore = -Infinity;
    for (const c of legalDeadwood) {
      const sc = ginDeadwoodValue(c.rank) + (rng.next() - 0.5) * 4.5;
      if (sc > bestScore) {
        bestScore = sc;
        chosenCard = c;
      }
    }

    return {
      type: 'DISCARD',
      actorId: view.myPlayerId,
      cardId: chosenCard.id,
    };
  }

  // ============================================================================
  // CLUB & MASTER DIFFICULTIES (Honest zero-peeking play)
  // - Club: bounded recent-discard memory (last 5 discards), live opponent pickups,
  //   all 10 animal personalities, slight human evaluation variance.
  // - Master: full buried-discard & opponent-pickup tracking, live-out synergy,
  //   ruthless knock timing, zero random noise.
  // ============================================================================
  const isMaster = view.difficulty === 'master';
  const rememberedDiscards = isMaster
    ? view.discardPileHistory
    : view.discardPileHistory.slice(-5);

  if (view.phase === 'drawing') {
    if (view.firstUpcardPhase === 'non_dealer_must_stock') {
      return { type: 'DRAW_STOCK', actorId: view.myPlayerId };
    }
    if (view.topDiscard) {
      const unavailable = new Set<string>(view.myHand.map((c) => c.id));
      for (const d of rememberedDiscards) unavailable.add(d.id);
      for (const p of view.opponentPublicPickups) unavailable.add(p.id);
      const effectiveKnockMax = isMaster
        ? view.stockCount <= 14
          ? view.knockLimit
          : view.stockCount <= 22
            ? Math.min(view.knockLimit, 9)
            : Math.min(view.knockLimit, 7)
        : profile
          ? view.stockCount >= 12
            ? profile.ginEarlyMaxKnockDeadwood
            : profile.ginLateMaxKnockDeadwood
          : view.knockLimit;
      const drawEval = evaluateGinDrawDecision(
        view.myHand,
        view.topDiscard,
        view.knockLimit,
        view.stockCount,
        unavailable,
        Math.min(view.knockLimit, effectiveKnockMax),
      );
      if (drawEval.recommendDiscardPile) {
        // Cautious Tortoise (Shelldon / aldous on Club) refuses non-meld late-stock trims until the wall is imminent (<= 6 stock)
        if (
          !isMaster &&
          profile?.id === 'aldous' &&
          drawEval.kind === 'late_stock_trim' &&
          view.stockCount > 6
        ) {
          return declineDrawAction;
        }
        return { type: 'DRAW_DISCARD', actorId: view.myPlayerId };
      }

      // Royalty hoarder blindspot (Glimmer / Beau on Club): occasionally snatches a LIVE face-card (J/Q/K) upcard that pairs hand early
      const buriedUpcardRankCount = rememberedDiscards.filter(
        (d) => d.id !== view.topDiscard!.id && d.rank === view.topDiscard!.rank,
      ).length;
      if (
        !isMaster &&
        profile &&
        profile.faceCardAttachment >= 0.75 &&
        view.stockCount >= 16 &&
        view.topDiscard.rank >= 11 &&
        view.topDiscard.rank <= 13 &&
        buriedUpcardRankCount < 2 &&
        view.myHand.some((c) => c.rank === view.topDiscard!.rank) &&
        rng.next() < 0.32
      ) {
        return { type: 'DRAW_DISCARD', actorId: view.myPlayerId };
      }
    }
    return declineDrawAction;
  }

  // Discarding phase (11 cards in hand)
  const eval11 = evaluateElevenCardKnockOptions(
    view.myHand,
    view.knockLimit,
    view.justPickedDiscardId,
  );
  if (eval11.canBigGin) {
    return { type: 'KNOCK_OR_GIN', actorId: view.myPlayerId };
  }
  if (eval11.canGin) {
    return {
      type: 'KNOCK_OR_GIN',
      actorId: view.myPlayerId,
      discardCardId: eval11.bestDiscardCard?.id,
    };
  }
  if (eval11.canKnock) {
    const dw = eval11.bestAfterDiscard.deadwoodPoints;
    let shouldKnock: boolean;
    if (profile && !isMaster) {
      const baseThreshold =
        view.stockCount >= 12
          ? profile.ginEarlyMaxKnockDeadwood
          : profile.ginLateMaxKnockDeadwood;
      const threshold = Math.max(2, Math.min(view.knockLimit, baseThreshold + tempKnockShift));
      if (dw <= threshold) {
        // Gin-greedy Cleo (vesper) / Beau (peacock) sometimes gamble one more turn when stock is deep
        shouldKnock = !(
          (profile.id === 'vesper' || profile.id === 'peacock') &&
          view.stockCount >= 18 &&
          dw >= 4 &&
          rng.next() < 0.35
        );
      } else {
        // Above character's comfort threshold: hold back unless stock is getting dangerous (< 8 cards)
        shouldKnock = view.stockCount < 8 && rng.next() < 0.65;
      }
    } else if (isMaster) {
      // Tournament Gin Rummy EV knock curve:
      // Blitz EARLY before rival melds (high stock, <= 1 opponent pickup),
      // tighten HARD LATE or when rival scooped 2+ public discard pickups (high Undercut danger!).
      const oppPickups = view.opponentPublicPickups.length;
      const earlyBlitz = view.stockCount >= 22 && oppPickups <= 1;
      const maxSafeKnockDw = earlyBlitz
        ? 10
        : oppPickups >= 3
          ? 4
          : view.stockCount >= 14
            ? oppPickups >= 2
              ? 6
              : 8
            : oppPickups >= 2
              ? 4
              : 6;
      shouldKnock = dw <= maxSafeKnockDw;
    } else {
      // Deterministic textbook EV (Coach Hints when mascotId is undefined)
      const oppPickups = view.opponentPublicPickups.length;
      const maxCoachKnockDw =
        view.stockCount >= 22 && oppPickups <= 1
          ? 10
          : oppPickups >= 2 || view.stockCount < 12
            ? 6
            : 8;
      shouldKnock = dw <= maxCoachKnockDw;
    }
    if (shouldKnock && eval11.bestDiscardCard) {
      return {
        type: 'KNOCK_OR_GIN',
        actorId: view.myPlayerId,
        discardCardId: eval11.bestDiscardCard.id,
      };
    }
  }

  // Count rank occurrences in current 11-card hand & ONLY buried dead outs in rememberedDiscards.
  // CRITICAL: NEVER count opponentPublicPickups inside deadByRank — opponent pickups are LIVE threats!
  const handRankCounts = new Map<Rank, number>();
  for (const c of view.myHand) {
    handRankCounts.set(c.rank, (handRankCounts.get(c.rank) ?? 0) + 1);
  }
  const deadByRank = new Map<Rank, number>();
  const topLiveId = view.topDiscard?.id;
  for (const d of rememberedDiscards) {
    if (d.id === topLiveId) continue;
    deadByRank.set(d.rank, (deadByRank.get(d.rank) ?? 0) + 1);
  }
  const oppPickedRankSet = new Set<Rank>(view.opponentPublicPickups.map((p) => p.rank));
  const masterBlockedIds = new Set<string>();
  if (isMaster) {
    for (const c of view.myHand) masterBlockedIds.add(c.id);
    for (const d of view.discardPileHistory) masterBlockedIds.add(d.id);
    for (const p of view.opponentPublicPickups) masterBlockedIds.add(p.id);
  }

  const fullSol = solveOptimalGinMelds(view.myHand);
  const unmeldedIds = new Set(fullSol.deadwood.map((c) => c.id));
  const safetyScale = isMaster ? Math.max(1.25, profile?.ginDiscardSafetyWeight ?? 1.25) : (profile?.ginDiscardSafetyWeight ?? 1.0);

  // Pick discard balancing deadwood, opponent pickup safety, buried dead-out awareness, and character attachments
  let chosenCard = eval11.bestDiscardCard ?? view.myHand[0];
  let bestPenaltyScore = Infinity;

  for (const c of view.myHand) {
    if (c.id === view.justPickedDiscardId) continue;
    const rem = view.myHand.filter((x) => x.id !== c.id);
    const sol = solveOptimalGinMelds(rem);
    let risk = sol.deadwoodPoints * 10 - ginDeadwoodValue(c.rank);
    const buriedSameRank = deadByRank.get(c.rank) ?? 0;
    const oppHoldsRank = oppPickedRankSet.has(c.rank);

    let oppDirectNeighbors = 0;
    for (const oppPick of view.opponentPublicPickups) {
      if (oppPick.rank === c.rank) {
        risk += Math.round((isMaster ? 28 : 22) * safetyScale); // NEVER feed opponent's set!
        oppDirectNeighbors += 1;
      }
      if (oppPick.suit === c.suit) {
        const dist = Math.abs(ginRunOrder(oppPick.rank) - ginRunOrder(c.rank));
        if (dist === 1) {
          risk += Math.round((isMaster ? 24 : 18) * safetyScale); // Direct run-extender feed!
          oppDirectNeighbors += 1;
        } else if (dist === 2) {
          risk += Math.round((isMaster ? 14 : 11) * safetyScale); // Gutshot run feed!
        }
      }
    }
    // Multi-card opponent pickup cluster lock: NEVER feed a card touching 2+ public opponent pickups!
    if (oppDirectNeighbors >= 2) {
      risk += Math.round((isMaster ? 36 : 26) * safetyScale);
    }

    // Only treat buried ranks as dead/safe when the opponent has NOT publicly picked up that rank!
    if (!oppHoldsRank) {
      if (
        unmeldedIds.has(c.id) &&
        (handRankCounts.get(c.rank) ?? 0) === 2 &&
        buriedSameRank >= 2 &&
        (!profile || profile.pairStubbornness < 0.85 || isMaster)
      ) {
        risk -= 16;
      }
      if (buriedSameRank >= 2) {
        risk -= Math.round(6 * safetyScale);
      }
    }

    if (isMaster) {
      // Master retains live pairs & 2-way suited connectors early in the hand (worth ~2 deadwood pts when stock >= 14),
      // then tightens strictly toward raw deadwood minimization as the stock narrows!
      const connScale = view.stockCount >= 14 ? 1.65 : view.stockCount >= 8 ? 0.9 : 0.35;
      risk -= Math.round(countLiveDeadwoodConnections(sol.deadwood, masterBlockedIds) * connScale);
    }

    // Knock-imminent & late-stock heavy deadwood trim: shed safe unmelded 8-K deadwood cleanly
    // before a rival Knock buries us (especially when rival already scooped >= 2 discard pickups!).
    const knockImminent =
      view.stockCount <= 8 || (view.stockCount <= 12 && view.opponentPublicPickups.length >= 2);
    if (knockImminent && unmeldedIds.has(c.id) && ginDeadwoodValue(c.rank) >= 8 && !oppHoldsRank && oppDirectNeighbors === 0) {
      const highFaceBoost = ginDeadwoodValue(c.rank) >= 10 && view.opponentPublicPickups.length >= 2;
      risk -= isMaster ? (highFaceBoost ? 22 : 12) : (highFaceBoost ? 14 : 8);
    }

    if (profile && !isMaster && unmeldedIds.has(c.id)) {
      // Royalty pride (Glimmer / Beau): reluctant to throw away live J/Q/K early unless 2+ are already buried dead!
      if (
        profile.faceCardAttachment >= 0.65 &&
        c.rank >= 11 &&
        c.rank <= 13 &&
        view.stockCount >= 12 &&
        buriedSameRank < 2
      ) {
        risk += Math.round(profile.faceCardAttachment * 18);
      }
      // Stubborn pair protection (Hank / mochi pairStubbornness 0.88): hates breaking a held 2-card pair!
      if (
        profile.pairStubbornness >= 0.65 &&
        (handRankCounts.get(c.rank) ?? 0) === 2 &&
        (buriedSameRank < 2 || profile.pairStubbornness >= 0.85)
      ) {
        risk += Math.round(profile.pairStubbornness * 26);
      }
    }

    if (!isMaster) {
      // Slight realistic human evaluation variance on Club
      risk += (rng.next() - 0.5) * 4.0;
    }

    if (risk < bestPenaltyScore) {
      bestPenaltyScore = risk;
      chosenCard = c;
    }
  }

  return {
    type: 'DISCARD',
    actorId: view.myPlayerId,
    cardId: chosenCard.id,
  };
}

export function computeGinHint(state: GinRummyState): {
  cardId?: string;
  recommendDiscardPile?: boolean;
  recommendPassUpcard?: boolean;
  recommendKnock?: boolean;
  drawCoachKind?: GinDrawCoachKind;
  coachTitle?: string;
  recommendedLabel?: string;
  liveMeldOuts?: string[];
  reason: string;
} {
  const human = state.players[0];
  const view = toGinCpuPublicView(state, human.id);

  if (view.phase === 'drawing') {
    const unavailable = new Set<string>(human.hand.map((c) => c.id));
    for (const d of state.discardPile) unavailable.add(d.id);
    for (const p of view.opponentPublicPickups) unavailable.add(p.id);

    if (state.firstUpcardPhase === 'non_dealer_must_stock') {
      const liveMeldOuts = computeGinLiveMeldOuts(human.hand, unavailable);
      return {
        recommendDiscardPile: false,
        drawCoachKind: 'draw_stock',
        coachTitle: 'Gin Rummy Coach • Draw from Stock',
        recommendedLabel: 'Draw from Stock',
        liveMeldOuts,
        reason:
          liveMeldOuts.length > 0
            ? `Both players passed the opening upcard — draw from Stock to chase live meld outs (${liveMeldOuts.join(', ')}).`
            : 'Both players passed the opening upcard — draw from Stock to start the hand.',
      };
    }

    const drawEval = evaluateGinDrawDecision(
      human.hand,
      view.topDiscard,
      state.knockLimit,
      state.stock.length,
      unavailable,
    );

    if (
      !drawEval.recommendDiscardPile &&
      (state.firstUpcardPhase === 'non_dealer_option' ||
        state.firstUpcardPhase === 'dealer_option')
    ) {
      const upBadge = view.topDiscard
        ? `${getRankShortLabel(view.topDiscard.rank)}${getSuitSymbol(view.topDiscard.suit)}`
        : 'the upcard';
      return {
        recommendDiscardPile: false,
        recommendPassUpcard: true,
        drawCoachKind: 'draw_stock',
        coachTitle: 'Gin Rummy Coach • Pass Opening Upcard',
        recommendedLabel: 'Pass Upcard',
        liveMeldOuts: drawEval.liveMeldOuts,
        reason: `${upBadge} forms no meld with your hand — pass the opening upcard instead of giving away your hand shape.`,
      };
    }

    return {
      recommendDiscardPile: drawEval.recommendDiscardPile,
      drawCoachKind: drawEval.kind,
      coachTitle: drawEval.coachTitle,
      recommendedLabel: drawEval.recommendedLabel,
      liveMeldOuts: drawEval.liveMeldOuts,
      reason: drawEval.reason,
    };
  }

  const act = chooseGinCpuAction({ ...view, difficulty: 'master' }, mulberry32(19));

  if (act.type === 'KNOCK_OR_GIN') {
    const c = act.discardCardId ? human.hand.find((x) => x.id === act.discardCardId) : undefined;
    return {
      cardId: c?.id,
      recommendKnock: true,
      coachTitle: 'Gin Rummy Coach • Immediate Knock / Gin',
      recommendedLabel: c
        ? `Knock / Gin (discard ${getRankShortLabel(c.rank)}${getSuitSymbol(c.suit)})`
        : 'Declare Big Gin (+31)',
      reason: c
        ? `Tap Knock / Gin (discarding ${getRankShortLabel(c.rank)}${getSuitSymbol(c.suit)}) to close the hand right now!`
        : 'BIG GIN! Tap Gin (+31) to sweep all 11 melded cards!',
    };
  }
  if (act.type === 'DISCARD') {
    const c = human.hand.find((x) => x.id === act.cardId)!;
    return {
      cardId: c.id,
      coachTitle: 'Gin Rummy Coach • Deadwood Trim',
      recommendedLabel: `Discard ${getRankShortLabel(c.rank)}${getSuitSymbol(c.suit)}`,
      reason: `Discard ${getRankShortLabel(c.rank)}${getSuitSymbol(c.suit)} to cut deadwood while keeping rival pickups starved.`,
    };
  }
  return { reason: 'Select a card to play.' };
}

export function applyGinRummyAction(
  state: GinRummyState,
  action: GinRummyAction,
): GinRummyState {
  const next = structuredClone(state);

  if (action.type === 'START_NEXT_HAND') {
    if (next.phase !== 'hand_over') return next;
    // Verbatim Gin Rummy: previous hand's winner becomes dealer; same dealer after a wall_draw!
    const prevDealer: 0 | 1 = next.dealerIndex ?? 1;
    let nextDealer: 0 | 1 = prevDealer;
    if (next.showdown && next.showdown.outcome !== 'wall_draw' && next.showdown.winnerId) {
      const wIdx = next.players.findIndex((p) => p.id === next.showdown!.winnerId);
      if (wIdx === 0 || wIdx === 1) {
        nextDealer = wIdx;
      }
    }
    return dealGinHand(
      next.config,
      next.players,
      next.handNumber + 1,
      next.players[0].name,
      nextDealer,
    );
  }

  const actorIdx = next.activePlayerIndex;
  const actor = next.players[actorIdx];
  const defender = next.players[actorIdx === 0 ? 1 : 0];
  if (!actor || actor.id !== action.actorId) return next;

  if (action.type === 'PASS_UPCARD') {
    if (next.phase !== 'drawing') return next;
    const dealerIdx: 0 | 1 = next.dealerIndex ?? 1;
    const nonDealerIdx: 0 | 1 = dealerIdx === 0 ? 1 : 0;
    const topCard = next.discardPile[next.discardPile.length - 1];
    const upLabel = topCard
      ? `${getRankShortLabel(topCard.rank)}${getSuitSymbol(topCard.suit)}`
      : 'the upcard';

    if (next.firstUpcardPhase === 'non_dealer_option') {
      next.firstUpcardPhase = 'dealer_option';
      next.activePlayerIndex = dealerIdx;
      next.history.push({
        seq: next.history.length + 1,
        actorId: actor.id,
        actorName: actor.name,
        kind: 'pass_upcard',
        card: topCard,
        message: `${conjugateSubject(actor.name, 'pass', 'passes')} the opening upcard ${upLabel}.`,
      });
      next.headline = `${next.players[dealerIdx].name} — Take ${upLabel} or Pass`;
      next.detail = `${actor.name} passed ${upLabel}. Dealer ${next.players[dealerIdx].name} may take ${upLabel} or pass.`;
      next.seedState = advanceSeedState(next.seedState, next.config.seed, (next.history.length ^ 0x9101) >>> 0);
      return next;
    }

    if (next.firstUpcardPhase === 'dealer_option') {
      next.firstUpcardPhase = 'non_dealer_must_stock';
      next.activePlayerIndex = nonDealerIdx;
      next.history.push({
        seq: next.history.length + 1,
        actorId: actor.id,
        actorName: actor.name,
        kind: 'pass_upcard',
        card: topCard,
        message: `${conjugateSubject(actor.name, 'pass', 'passes')} the opening upcard ${upLabel}.`,
      });
      next.headline = `${next.players[nonDealerIdx].name} to Draw from Stock`;
      next.detail = `Both players passed ${upLabel} — ${next.players[nonDealerIdx].name} must draw the top card from Stock.`;
      next.seedState = advanceSeedState(next.seedState, next.config.seed, (next.history.length ^ 0x9102) >>> 0);
      return next;
    }

    return next;
  }

  if (action.type === 'DRAW_STOCK') {
    if (next.phase !== 'drawing') return next;
    if (next.stock.length <= 2) {
      // Standard 2-card Gin Rummy wall draw (checked first to preserve synthetic wall-draw tests)
      next.firstUpcardPhase = undefined;
      next.phase = 'hand_over';
      next.showdown = {
        outcome: 'wall_draw',
        pointsAwarded: 0,
        multiplier: next.scoreMultiplier,
        knockerMelds: [],
        knockerDeadwood: [],
        knockerDeadwoodPts: 0,
        defenderMelds: [],
        defenderLayoffs: [],
        defenderDeadwood: [],
        defenderNetDeadwoodPts: 0,
      };
      next.headline = 'Two-Card Wall Reached — Hand Drawn';
      next.detail = 'Stock reached the final 2-card wall with no knock. Same dealer deals next hand.';
      next.history.push({
        seq: next.history.length + 1,
        actorId: actor.id,
        actorName: actor.name,
        kind: 'wall_draw',
        message: next.headline,
      });
      next.seedState = advanceSeedState(next.seedState, next.config.seed, (next.history.length ^ 0x9103) >>> 0);
      return next;
    }

    // Verbatim Turn-1 Upcard Pass Rule: must take upcard or PASS_UPCARD before drawing from Stock!
    if (
      next.firstUpcardPhase === 'non_dealer_option' ||
      next.firstUpcardPhase === 'dealer_option'
    ) {
      return next;
    }

    next.firstUpcardPhase = undefined;
    const drawn = next.stock.pop()!;
    actor.hand.push(drawn);
    next.justPickedDiscardId = undefined;
    next.phase = 'discarding';

    next.history.push({
      seq: next.history.length + 1,
      actorId: actor.id,
      actorName: actor.name,
      kind: 'draw_stock',
      card: actor.isHuman ? drawn : undefined,
      message: `${conjugateSubject(actor.name, 'draw', 'draws')} from Stock.`,
    });
    if (actor.isHuman) {
      const eval11 = evaluateElevenCardKnockOptions(actor.hand, next.knockLimit);
      next.headline = eval11.canGin
        ? `${actor.name} Can Declare GIN!`
        : eval11.canKnock
          ? `${actor.name} Can Knock (Deadwood ${eval11.bestAfterDiscard.deadwoodPoints} ≤ ${next.knockLimit}) or Discard`
          : actor.name === 'You'
            ? 'Your Discard'
            : `${actor.name} to Discard`;
      next.detail = eval11.canBigGin
        ? '0 Deadwood — Tap Big Gin!'
        : eval11.canGin
          ? '0 Deadwood — Tap Gin!'
          : eval11.canKnock
            ? `${eval11.bestAfterDiscard.deadwoodPoints} Deadwood — Tap Knock, or discard a card.`
            : 'Tap any card to discard.';
    } else {
      // Never leak hidden CPU deadwood or Knock/Gin eligibility in public headline/detail, and kill verbose narration!
      next.headline = '';
      next.detail = '';
    }
    next.seedState = advanceSeedState(next.seedState, next.config.seed, (next.history.length ^ 0x9104) >>> 0);
    return next;
  }

  if (action.type === 'DRAW_DISCARD') {
    if (next.phase !== 'drawing' || next.discardPile.length === 0) return next;
    if (next.firstUpcardPhase === 'non_dealer_must_stock') return next;
    next.firstUpcardPhase = undefined;

    const picked = next.discardPile.pop()!;
    actor.hand.push(picked);
    next.justPickedDiscardId = picked.id;
    next.publicPickedByPlayer[actor.id] = [...(next.publicPickedByPlayer[actor.id] ?? []), picked];
    next.phase = 'discarding';

    next.history.push({
      seq: next.history.length + 1,
      actorId: actor.id,
      actorName: actor.name,
      kind: 'draw_discard',
      card: picked,
      message: `${conjugateSubject(actor.name, 'take', 'takes')} ${getRankShortLabel(picked.rank)}${getSuitSymbol(picked.suit)} from Discard.`,
    });
    next.headline = `${conjugateSubject(actor.name, 'Pick Up', 'Picks Up')} ${getRankShortLabel(picked.rank)}${getSuitSymbol(picked.suit)}`;
    if (actor.isHuman) {
      const eval11 = evaluateElevenCardKnockOptions(actor.hand, next.knockLimit, picked.id);
      next.detail = eval11.canBigGin
        ? '0 Deadwood — Tap Big Gin!'
        : eval11.canGin
          ? '0 Deadwood — Tap Gin!'
          : eval11.canKnock
            ? `${eval11.bestAfterDiscard.deadwoodPoints} Deadwood — Tap Knock, or discard another card.`
            : 'Choose a different card to discard.';
    } else {
      // Never leak hidden CPU deadwood or Knock readiness in public detail!
      next.detail = '';
    }
    next.seedState = advanceSeedState(next.seedState, next.config.seed, (next.history.length ^ 0x9105) >>> 0);
    return next;
  }

  if (action.type === 'DISCARD') {
    if (next.phase !== 'discarding') return next;
    if (action.cardId === next.justPickedDiscardId) return next;
    const idx = actor.hand.findIndex((c) => c.id === action.cardId);
    if (idx < 0) return next;

    const discarded = actor.hand.splice(idx, 1)[0];
    next.discardPile.push(discarded);
    next.justPickedDiscardId = undefined;

    // Prune publicPickedByPlayer whenever actor re-discards a previously picked card!
    if (next.publicPickedByPlayer[actor.id]?.length) {
      next.publicPickedByPlayer[actor.id] = next.publicPickedByPlayer[actor.id].filter(
        (c) => c.id !== discarded.id,
      );
    }

    next.history.push({
      seq: next.history.length + 1,
      actorId: actor.id,
      actorName: actor.name,
      kind: 'discard',
      card: discarded,
      message: `${conjugateSubject(actor.name, 'discard', 'discards')} ${getRankShortLabel(discarded.rank)}${getSuitSymbol(discarded.suit)}.`,
    });

    if (next.stock.length <= 2) {
      next.phase = 'hand_over';
      next.showdown = {
        outcome: 'wall_draw',
        pointsAwarded: 0,
        multiplier: next.scoreMultiplier,
        knockerMelds: [],
        knockerDeadwood: [],
        knockerDeadwoodPts: 0,
        defenderMelds: [],
        defenderLayoffs: [],
        defenderDeadwood: [],
        defenderNetDeadwoodPts: 0,
      };
      next.headline = 'Two-Card Wall Reached — Hand Drawn';
      next.detail = 'Only 2 stock cards remain; hand ends in a scoreless wall draw.';
      next.history.push({
        seq: next.history.length + 1,
        actorId: actor.id,
        actorName: actor.name,
        kind: 'wall_draw',
        message: next.headline,
      });
      next.seedState = advanceSeedState(next.seedState, next.config.seed, (next.history.length ^ 0x9106) >>> 0);
      return next;
    }

    next.activePlayerIndex = actorIdx === 0 ? 1 : 0;
    next.turnNumber += 1;
    next.phase = 'drawing';
    const nextActor = next.players[next.activePlayerIndex];
    const lbl = `${getRankShortLabel(discarded.rank)}${getSuitSymbol(discarded.suit)}`;
    next.headline = `${conjugateSubject(actor.name, 'Discard', 'Discards')} ${lbl}`;
    next.detail = `${formatPossessive(nextActor.name)} turn: draw from Stock or take ${lbl}.`;
    next.seedState = advanceSeedState(next.seedState, next.config.seed, (next.history.length ^ 0x9107) >>> 0);
    return next;
  }

  if (action.type === 'KNOCK_OR_GIN') {
    if (next.phase !== 'discarding') return next;
    const eval11 = evaluateElevenCardKnockOptions(
      actor.hand,
      next.knockLimit,
      next.justPickedDiscardId,
    );
    // Bug 2B: Reject explicit immediate re-discard of justPickedDiscardId instead of silently substituting!
    if (
      !eval11.canBigGin &&
      action.discardCardId !== undefined &&
      next.justPickedDiscardId !== undefined &&
      action.discardCardId === next.justPickedDiscardId
    ) {
      throw new Error(
        `Illegal KNOCK_OR_GIN discard: cannot immediately re-discard ${action.discardCardId} taken from the discard pile`,
      );
    }
    if (!eval11.canKnock) return next;

    let isBigGin = false;
    let knockerSol: GinMeldSolution;
    let knockDiscarded: Card | undefined;

    // P0 Big Gin fix: whenever all 11 cards meld cleanly, ALWAYS declare Big Gin (+31)
    // even if action.discardCardId was passed (never crash on bridge cards or silently downgrade to +25!).
    if (eval11.canBigGin) {
      isBigGin = true;
      knockerSol = eval11.bestAfterDiscard;
    } else {
      const hasValidExplicitDiscard = Boolean(
        action.discardCardId &&
          action.discardCardId !== next.justPickedDiscardId &&
          actor.hand.some((c) => c.id === action.discardCardId),
      );
      const chosenId = hasValidExplicitDiscard
        ? action.discardCardId
        : eval11.bestDiscardCard?.id;
      if (!chosenId) return next;
      const candHand = actor.hand.filter((c) => c.id !== chosenId);
      const candSol = solveOptimalGinMelds(candHand);
      // If user clicked Knock without selecting a valid knock discard card, fall back to bestDiscardCard cleanly!
      const finalDiscardId =
        candSol.deadwoodPoints <= next.knockLimit ? chosenId : eval11.bestDiscardCard?.id;
      if (!finalDiscardId) return next;
      const dIdx = actor.hand.findIndex((c) => c.id === finalDiscardId);
      if (dIdx < 0) return next;
      const discarded = actor.hand.splice(dIdx, 1)[0];
      knockDiscarded = discarded;
      next.discardPile.push(discarded);
      if (next.publicPickedByPlayer[actor.id]?.length) {
        next.publicPickedByPlayer[actor.id] = next.publicPickedByPlayer[actor.id].filter(
          (c) => c.id !== discarded.id,
        );
      }
      const optimalSol = solveOptimalGinMelds(actor.hand);
      knockerSol = optimalSol;
      if (
        action.orderedHandIds &&
        action.orderedHandIds.length > 0 &&
        optimalSol.deadwoodPoints > 0
      ) {
        const byId = new Map(actor.hand.map((c) => [c.id, c]));
        const spatialOrdered: Card[] = [];
        for (const id of action.orderedHandIds) {
          const found = byId.get(id);
          if (found) {
            spatialOrdered.push(found);
            byId.delete(id);
          }
        }
        for (const rem of byId.values()) spatialOrdered.push(rem);
        const spatialSol = solveSpatialFirstGinMelds(spatialOrdered);
        // Only accept spatial arrangement when it achieves equal-or-better deadwood (NEVER worsen knock deadwood!)
        if (
          spatialSol.contiguousSegments.length > 0 &&
          spatialSol.deadwoodPoints <= optimalSol.deadwoodPoints
        ) {
          knockerSol = spatialSol;
        }
      }
    }

    const isGin = isBigGin || knockerSol.deadwoodPoints === 0;
    const mult = next.scoreMultiplier;

    let outcome: GinShowdownResult['outcome'];
    let winner: GinPlayerState;
    let pts = 0;
    let defenderMelds: GinMeld[] = [];
    let defenderLayoffs: Card[] = [];
    let defenderRemDeadwood: Card[] = [];
    let defenderNetPts = 0;

    if (isGin) {
      const defSol = solveOptimalGinMelds(defender.hand);
      defenderMelds = defSol.melds;
      defenderRemDeadwood = defSol.deadwood;
      defenderNetPts = defSol.deadwoodPoints;

      outcome = isBigGin ? 'big_gin' : 'gin';
      winner = actor;
      const ginBonus = isBigGin ? 31 : 25;
      pts = (ginBonus + defenderNetPts) * mult;
      actor.ginsCount += 1;
    } else {
      // Jointly optimize defender's own meld partition AND exact backtracking layoffs onto knockerMelds!
      const defShowdown = solveOptimalDefenderShowdown(knockerSol.melds, defender.hand);
      defenderMelds = defShowdown.defenderMelds;
      defenderLayoffs = defShowdown.defenderLayoffs;
      defenderRemDeadwood = defShowdown.defenderDeadwood;
      defenderNetPts = defShowdown.defenderNetDeadwoodPts;

      if (defenderNetPts <= knockerSol.deadwoodPoints) {
        outcome = 'undercut';
        winner = defender;
        pts = (25 + (knockerSol.deadwoodPoints - defenderNetPts)) * mult;
        defender.undercutsCount += 1;
      } else {
        outcome = 'knock_win';
        winner = actor;
        pts = (defenderNetPts - knockerSol.deadwoodPoints) * mult;
      }
    }

    winner.score += pts;
    winner.handsWon += 1;

    next.showdown = {
      outcome,
      knockerId: actor.id,
      winnerId: winner.id,
      pointsAwarded: pts,
      multiplier: mult,
      knockerMelds: knockerSol.melds,
      knockerDeadwood: knockerSol.deadwood,
      knockerDeadwoodPts: knockerSol.deadwoodPoints,
      defenderMelds,
      defenderLayoffs,
      defenderDeadwood: defenderRemDeadwood,
      defenderNetDeadwoodPts: defenderNetPts,
    };

    const target = getGinTargetScore(next.config.targetMode);
    const isMatch = winner.score >= target;
    next.phase = isMatch ? 'match_over' : 'hand_over';

    const tag =
      outcome === 'big_gin'
        ? 'BIG GIN!'
        : outcome === 'gin'
          ? 'GIN!'
          : outcome === 'undercut'
            ? `UNDERCUT BY ${defender.name.toUpperCase()}!`
            : `${conjugateSubject(actor.name, 'Knock', 'Knocks')} at ${knockerSol.deadwoodPoints}!`;

    next.headline = isMatch
      ? `${conjugateSubject(winner.name, 'Win', 'Wins')} Gin Rummy (${winner.score} pts)!`
      : `${tag} ${conjugateSubject(winner.name, 'Score', 'Scores')} +${pts} pts`;
    next.detail = `${formatPossessive(actor.name)} deadwood ${knockerSol.deadwoodPoints} vs. ${formatPossessive(defender.name)} deadwood ${defenderNetPts}${defenderLayoffs.length > 0 ? ` (${defenderLayoffs.length} laid off)` : ''}.`;

    const knockDiscardPrefix = knockDiscarded
      ? `${conjugateSubject(actor.name, 'Discard', 'Discards')} ${getRankShortLabel(knockDiscarded.rank)}${getSuitSymbol(knockDiscarded.suit)} & `
      : '';
    const headlineCore = next.headline.startsWith(`${actor.name} `)
      ? next.headline.slice(actor.name.length + 1)
      : next.headline;
    next.history.push({
      seq: next.history.length + 1,
      actorId: actor.id,
      actorName: actor.name,
      kind: isGin ? 'gin' : 'knock',
      card: knockDiscarded,
      points: pts,
      message: knockDiscardPrefix
        ? `${knockDiscardPrefix}${headlineCore} — ${next.detail}`
        : `${next.headline} — ${next.detail}`,
    });

    next.seedState = advanceSeedState(next.seedState, next.config.seed, (next.history.length ^ 0x9108) >>> 0);
    return next;
  }

  return next;
}

export function assertGinCardConservation52(state: GinRummyState): void {
  const seen = new Set<string>();
  const add = (c: Card, loc: string) => {
    if (seen.has(c.id)) throw new Error(`Duplicate Gin Rummy card ${c.id} in ${loc}`);
    seen.add(c.id);
  };
  for (const p of state.players) {
    for (const c of p.hand) add(c, p.id);
  }
  for (const c of state.stock) add(c, 'stock');
  for (const c of state.discardPile) add(c, 'discardPile');
  if (seen.size !== 52) {
    throw new Error(`Gin Rummy 52-card conservation violated: ${seen.size}`);
  }
}
