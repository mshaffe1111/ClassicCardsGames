import {
  conjugateSubject,
  formatPossessive,
  getMascotDef,
  getRankShortLabel,
  getSuitSymbol,
} from '../../core/catalog';
import { mulberry32, type Prng } from '../../core/rng';
import type { Card, DifficultyTier, MascotId, Rank, Suit } from '../../core/types';
import { createStandardDeck } from '../go-fish/rules';
import { getPersonalityProfile } from '../personalities';

export type GinRummyMode = 'standard' | 'oklahoma';

export interface GinRummyConfig {
  mode: GinRummyMode;
  opponent: MascotId;
  difficulty: DifficultyTier;
  targetMode: 'quick' | 'standard' | 'grand'; // 50 / 100 / 150 pts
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
  kind: 'deal' | 'draw_stock' | 'draw_discard' | 'discard' | 'knock' | 'gin' | 'wall_draw';
  card?: Card;
  points?: number;
  message: string;
}

export interface GinRummyState {
  config: GinRummyConfig;
  handNumber: number;
  turnNumber: number;
  phase: 'drawing' | 'discarding' | 'hand_over' | 'match_over';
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
    case 'standard':
      return 100;
    case 'grand':
      return 150;
  }
}

interface CandidateMask {
  mask: number;
  meld: GinMeld;
  ptsSaved: number;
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
      // All 3-card subsets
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
        const mask = (1 << indices[0]) | (1 << indices[1]) | (1 << indices[2]) | (1 << indices[3]);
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
  if (hand11.length === 11) {
    const full11 = solveOptimalGinMelds(hand11);
    if (full11.deadwoodPoints === 0) {
      return {
        canBigGin: true,
        canGin: true,
        canKnock: true,
        bestAfterDiscard: full11,
      };
    }
  }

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

/**
 * Computes legal defender layoffs onto knocker's melds during a non-Gin knock!
 */
export function computeDefenderLayoffs(
  knockerMelds: readonly GinMeld[],
  defenderDeadwood: readonly Card[],
): { laidOff: Card[]; remainingDeadwood: Card[]; remainingPoints: number } {
  const workingMelds = knockerMelds.map((m) => ({
    kind: m.kind,
    cards: [...m.cards].sort((a, b) => ginRunOrder(a.rank) - ginRunOrder(b.rank)),
  }));
  const pool = [...defenderDeadwood].sort(
    (a, b) => ginDeadwoodValue(b.rank) - ginDeadwoodValue(a.rank),
  );
  const laidOff: Card[] = [];

  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i < pool.length; i += 1) {
      const card = pool[i];
      let attached = false;
      for (const m of workingMelds) {
        if (m.kind === 'set') {
          if (m.cards.length < 4 && m.cards[0].rank === card.rank) {
            m.cards.push(card);
            attached = true;
            break;
          }
        } else {
          // Run: check suit & contiguous low or high extension
          if (m.cards[0].suit === card.suit) {
            const minOrd = ginRunOrder(m.cards[0].rank);
            const maxOrd = ginRunOrder(m.cards[m.cards.length - 1].rank);
            const ord = ginRunOrder(card.rank);
            if (ord === minOrd - 1) {
              m.cards.unshift(card);
              attached = true;
              break;
            }
            if (ord === maxOrd + 1) {
              m.cards.push(card);
              attached = true;
              break;
            }
          }
        }
      }
      if (attached) {
        laidOff.push(card);
        pool.splice(i, 1);
        changed = true;
        break;
      }
    }
  }

  const remainingPoints = pool.reduce((s, c) => s + ginDeadwoodValue(c.rank), 0);
  return {
    laidOff,
    remainingDeadwood: pool,
    remainingPoints,
  };
}

function dealGinHand(
  config: GinRummyConfig,
  existingPlayers: [GinPlayerState, GinPlayerState] | null,
  handNumber: number,
  seed: number,
  humanName: string,
): GinRummyState {
  const rng = mulberry32(seed >>> 0);
  const deck = rng.shuffle(createStandardDeck());
  const mascot = getMascotDef(config.opponent);

  const players: [GinPlayerState, GinPlayerState] = existingPlayers
    ? [
        { ...existingPlayers[0], hand: deck.slice(0, 10) },
        { ...existingPlayers[1], hand: deck.slice(10, 20) },
      ]
    : [
        {
          id: 'human',
          name: humanName,
          isHuman: true,
          hand: deck.slice(0, 10),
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
          hand: deck.slice(10, 20),
          score: 0,
          handsWon: 0,
          ginsCount: 0,
          undercutsCount: 0,
        },
      ];

  const openingUpcard = deck[20];
  const stock = deck.slice(21);

  // Oklahoma Gin: Ace upcard requires Gin (0 deadwood); Spades double hand points!
  const knockLimit =
    config.mode === 'oklahoma'
      ? openingUpcard.rank === 14
        ? 0
        : ginDeadwoodValue(openingUpcard.rank)
      : 10;
  const scoreMultiplier = config.mode === 'oklahoma' && openingUpcard.suit === 'spades' ? 2 : 1;

  const starter: 0 | 1 = handNumber % 2 === 1 ? 0 : 1;
  const upLabel = `${getRankShortLabel(openingUpcard.rank)}${getSuitSymbol(openingUpcard.suit)}`;
  const okNote =
    config.mode === 'oklahoma'
      ? ` • Oklahoma Knock ≤ ${knockLimit}${knockLimit === 0 ? ' (GIN ONLY!)' : ''}${scoreMultiplier === 2 ? ' • 2× SPADES!' : ''}`
      : ' • Knock ≤ 10';

  return {
    config,
    handNumber,
    turnNumber: 1,
    phase: 'drawing',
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
    seedState: Math.floor(rng.next() * 0xffffffff) >>> 0,
    headline: `${players[starter].name} to Draw — Stock or ${upLabel}`,
    detail: `10 cards dealt${okNote}. Draw from Stock or take ${upLabel} from Discard.`,
  };
}

export function createInitialGinRummyState(
  config: GinRummyConfig,
  humanName = 'You',
): GinRummyState {
  const seed = (config.seed ?? Date.now()) >>> 0;
  return dealGinHand(config, null, 1, seed, humanName);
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

  const strictlyIncreasesMeldedCards =
    bestDiscardPickupMeldedCardCount > currentMeldedCardCount;
  const unlocksImmediateKnockOrGin =
    eval11.canGin || eval11.canBigGin || bestDiscardPickupDeadwood <= knockLimit;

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

export function chooseGinCpuAction(view: GinCpuPublicView, rng: Prng): GinRummyAction {
  const profile = getPersonalityProfile(view.mascotId);

  if (view.phase === 'drawing') {
    if (view.topDiscard) {
      const unavailable = new Set<string>(view.myHand.map((c) => c.id));
      for (const d of view.discardPileHistory) unavailable.add(d.id);
      for (const p of view.opponentPublicPickups) unavailable.add(p.id);
      const drawEval = evaluateGinDrawDecision(
        view.myHand,
        view.topDiscard,
        view.knockLimit,
        view.stockCount,
        unavailable,
      );
      if (drawEval.recommendDiscardPile) {
        // Cautious Aldous refuses non-meld late-stock trims until the wall is imminent (<= 6 stock)
        if (
          profile?.id === 'aldous' &&
          drawEval.kind === 'late_stock_trim' &&
          view.stockCount > 6
        ) {
          return { type: 'DRAW_STOCK', actorId: view.myPlayerId };
        }
        return { type: 'DRAW_DISCARD', actorId: view.myPlayerId };
      }

      // Barnaby's royalty blindspot: occasionally snatches a face-card (J/Q/K) upcard that pairs his hand early
      if (
        profile &&
        profile.faceCardAttachment >= 0.75 &&
        view.stockCount >= 16 &&
        view.topDiscard.rank >= 11 &&
        view.topDiscard.rank <= 13 &&
        view.myHand.some((c) => c.rank === view.topDiscard!.rank) &&
        rng.next() < 0.32
      ) {
        return { type: 'DRAW_DISCARD', actorId: view.myPlayerId };
      }
    }
    return { type: 'DRAW_STOCK', actorId: view.myPlayerId };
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
    if (profile) {
      const threshold =
        view.stockCount >= 12
          ? profile.ginEarlyMaxKnockDeadwood
          : profile.ginLateMaxKnockDeadwood;
      if (dw <= threshold) {
        // Even within threshold, Gin-greedy Vesper sometimes gambles one more turn when stock is deep
        shouldKnock =
          !(profile.id === 'vesper' && view.stockCount >= 18 && dw >= 4 && rng.next() < 0.35);
      } else {
        // Above character's comfort threshold (e.g. Aldous holding 7 pts early, Vesper hunting Gin):
        // hold back unless stock is getting dangerous (< 8 cards)
        shouldKnock = view.stockCount < 8 && rng.next() < 0.65;
      }
    } else {
      // Pure textbook EV (used by Coach Hints when mascotId is undefined)
      shouldKnock =
        view.difficulty !== 'master' ||
        dw <= 6 ||
        view.stockCount < 16 ||
        rng.next() < 0.78;
    }
    if (shouldKnock && eval11.bestDiscardCard) {
      return {
        type: 'KNOCK_OR_GIN',
        actorId: view.myPlayerId,
        discardCardId: eval11.bestDiscardCard.id,
      };
    }
  }

  // Count rank occurrences in current 11-card hand & buried dead outs in discardPileHistory
  const handRankCounts = new Map<Rank, number>();
  for (const c of view.myHand) {
    handRankCounts.set(c.rank, (handRankCounts.get(c.rank) ?? 0) + 1);
  }
  const deadByRank = new Map<Rank, number>();
  const topLiveId = view.topDiscard?.id;
  for (const d of view.discardPileHistory) {
    if (d.id === topLiveId) continue;
    deadByRank.set(d.rank, (deadByRank.get(d.rank) ?? 0) + 1);
  }
  for (const p of view.opponentPublicPickups) {
    deadByRank.set(p.rank, (deadByRank.get(p.rank) ?? 0) + 1);
  }
  const fullSol = solveOptimalGinMelds(view.myHand);
  const unmeldedIds = new Set(fullSol.deadwood.map((c) => c.id));
  const safetyScale = profile?.ginDiscardSafetyWeight ?? 1.0;

  // Pick discard balancing deadwood, opponent pickup safety, dead-out awareness, and character attachments
  let chosenCard = eval11.bestDiscardCard ?? view.myHand[0];
  let bestPenaltyScore = Infinity;

  for (const c of view.myHand) {
    if (c.id === view.justPickedDiscardId) continue;
    const rem = view.myHand.filter((x) => x.id !== c.id);
    const sol = solveOptimalGinMelds(rem);
    let risk = sol.deadwoodPoints * 10 - ginDeadwoodValue(c.rank);
    const buriedSameRank = deadByRank.get(c.rank) ?? 0;
    if (view.difficulty !== 'relaxed') {
      for (const oppPick of view.opponentPublicPickups) {
        if (oppPick.rank === c.rank) risk += Math.round(18 * safetyScale); // Don't feed opponent's set!
        if (
          oppPick.suit === c.suit &&
          Math.abs(ginRunOrder(oppPick.rank) - ginRunOrder(c.rank)) <= 2
        ) {
          risk += Math.round(14 * safetyScale); // Don't feed opponent's run!
        }
      }
      // Observant opponents shed dead 2-card pairs whose remaining two cards are already buried/taken!
      if (
        unmeldedIds.has(c.id) &&
        (handRankCounts.get(c.rank) ?? 0) === 2 &&
        buriedSameRank >= 2 &&
        (!profile || profile.pairStubbornness < 0.85)
      ) {
        risk -= 16;
      }
      // Discarding a rank where >= 2 are already buried in the pile is much safer against opponent sets
      if (buriedSameRank >= 2) {
        risk -= Math.round(6 * safetyScale);
      }
    }
    if (profile && unmeldedIds.has(c.id)) {
      // Barnaby's royalty pride: reluctant to throw away live Kings/Queens early, unless 2+ are already dead!
      if (
        profile.faceCardAttachment >= 0.65 &&
        c.rank >= 11 &&
        c.rank <= 13 &&
        view.stockCount >= 12 &&
        buriedSameRank < 2
      ) {
        risk += Math.round(profile.faceCardAttachment * 18);
      }
      // Bramwell's signature blindspot (pairStubbornness 0.92): hates breaking a held 2-card pair!
      if (
        profile.pairStubbornness >= 0.65 &&
        (handRankCounts.get(c.rank) ?? 0) === 2 &&
        (buriedSameRank < 2 || profile.pairStubbornness >= 0.85)
      ) {
        risk += Math.round(profile.pairStubbornness * 26);
      }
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
    const drawEval = evaluateGinDrawDecision(
      human.hand,
      view.topDiscard,
      state.knockLimit,
      state.stock.length,
      unavailable,
    );
    return {
      recommendDiscardPile: drawEval.recommendDiscardPile,
      drawCoachKind: drawEval.kind,
      coachTitle: drawEval.coachTitle,
      recommendedLabel: drawEval.recommendedLabel,
      liveMeldOuts: drawEval.liveMeldOuts,
      reason: drawEval.reason,
    };
  }

  const act = chooseGinCpuAction(view, mulberry32(19));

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
  const rng = mulberry32(next.seedState || 1);

  if (action.type === 'START_NEXT_HAND') {
    if (next.phase !== 'hand_over') return next;
    return dealGinHand(
      next.config,
      next.players,
      next.handNumber + 1,
      (next.seedState ^ 0x27d4eb2d) >>> 0,
      next.players[0].name,
    );
  }

  const actorIdx = next.activePlayerIndex;
  const actor = next.players[actorIdx];
  const defender = next.players[actorIdx === 0 ? 1 : 0];
  if (!actor || actor.id !== action.actorId) return next;

  if (action.type === 'DRAW_STOCK') {
    if (next.phase !== 'drawing') return next;
    if (next.stock.length <= 2) {
      // Standard 2-card Gin Rummy wall draw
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
      next.detail = 'Stock reached the final 2-card wall with no knock. Deal advances cleanly.';
      next.history.push({
        seq: next.history.length + 1,
        actorId: actor.id,
        actorName: actor.name,
        kind: 'wall_draw',
        message: next.headline,
      });
      return next;
    }

    const drawn = next.stock.pop()!;
    actor.hand.push(drawn);
    next.justPickedDiscardId = undefined;
    next.phase = 'discarding';

    const eval11 = evaluateElevenCardKnockOptions(actor.hand, next.knockLimit);
    next.history.push({
      seq: next.history.length + 1,
      actorId: actor.id,
      actorName: actor.name,
      kind: 'draw_stock',
      card: actor.isHuman ? drawn : undefined,
      message: `${conjugateSubject(actor.name, 'draw', 'draws')} from Stock.`,
    });
    next.headline = eval11.canGin
      ? `${actor.name} Can Declare GIN!`
      : eval11.canKnock
        ? `${actor.name} Can Knock (Deadwood ${eval11.bestAfterDiscard.deadwoodPoints} ≤ ${next.knockLimit}) or Discard`
        : actor.name === 'You'
          ? 'Your Discard'
          : `${actor.name} to Discard`;
    next.detail = actor.isHuman
      ? `Tap any card to discard${eval11.canKnock ? ', or tap the Brass KNOCK/GIN Token!' : '.'}`
      : `${actor.name} considers their 11 cards...`;
    next.seedState = Math.floor(rng.next() * 0xffffffff) >>> 0;
    return next;
  }

  if (action.type === 'DRAW_DISCARD') {
    if (next.phase !== 'drawing' || next.discardPile.length === 0) return next;
    const picked = next.discardPile.pop()!;
    actor.hand.push(picked);
    next.justPickedDiscardId = picked.id;
    next.publicPickedByPlayer[actor.id] = [...(next.publicPickedByPlayer[actor.id] ?? []), picked];
    next.phase = 'discarding';

    const eval11 = evaluateElevenCardKnockOptions(actor.hand, next.knockLimit, picked.id);
    next.history.push({
      seq: next.history.length + 1,
      actorId: actor.id,
      actorName: actor.name,
      kind: 'draw_discard',
      card: picked,
      message: `${conjugateSubject(actor.name, 'take', 'takes')} ${getRankShortLabel(picked.rank)}${getSuitSymbol(picked.suit)} from Discard.`,
    });
    next.headline = `${conjugateSubject(actor.name, 'Pick Up', 'Picks Up')} ${getRankShortLabel(picked.rank)}${getSuitSymbol(picked.suit)}`;
    next.detail = eval11.canKnock
      ? `Knock ready (${eval11.bestAfterDiscard.deadwoodPoints} deadwood)! Tap Brass Token or discard another card.`
      : `Choose a different card to discard.`;
    next.seedState = Math.floor(rng.next() * 0xffffffff) >>> 0;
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
      next.detail = 'Only 2 stock cards remain; hand ends in a scoreless parlor draw.';
      return next;
    }

    next.activePlayerIndex = actorIdx === 0 ? 1 : 0;
    next.turnNumber += 1;
    next.phase = 'drawing';
    const nextActor = next.players[next.activePlayerIndex];
    const lbl = `${getRankShortLabel(discarded.rank)}${getSuitSymbol(discarded.suit)}`;
    next.headline = `${conjugateSubject(actor.name, 'Discard', 'Discards')} ${lbl}`;
    next.detail = `${formatPossessive(nextActor.name)} turn: draw from Stock or take ${lbl}.`;
    next.seedState = Math.floor(rng.next() * 0xffffffff) >>> 0;
    return next;
  }

  if (action.type === 'KNOCK_OR_GIN') {
    if (next.phase !== 'discarding') return next;
    const eval11 = evaluateElevenCardKnockOptions(
      actor.hand,
      next.knockLimit,
      next.justPickedDiscardId,
    );
    if (!eval11.canKnock) return next;

    let isBigGin = false;
    let knockerSol: GinMeldSolution;
    let knockDiscarded: Card | undefined;

    if (eval11.canBigGin && !action.discardCardId) {
      isBigGin = true;
      knockerSol = eval11.bestAfterDiscard;
    } else {
      const chosenId =
        action.discardCardId && action.discardCardId !== next.justPickedDiscardId
          ? action.discardCardId
          : eval11.bestDiscardCard?.id;
      if (!chosenId) return next;
      const candHand = actor.hand.filter((c) => c.id !== chosenId);
      const candSol = solveOptimalGinMelds(candHand);
      // If user clicked Knock without selecting the optimal discard card, fall back to bestDiscardCard cleanly!
      const finalDiscardId =
        candSol.deadwoodPoints <= next.knockLimit ? chosenId : eval11.bestDiscardCard!.id;
      const dIdx = actor.hand.findIndex((c) => c.id === finalDiscardId);
      const discarded = actor.hand.splice(dIdx, 1)[0];
      knockDiscarded = discarded;
      next.discardPile.push(discarded);
      const optimalSol = solveOptimalGinMelds(actor.hand);
      knockerSol = optimalSol;
      if (action.orderedHandIds && action.orderedHandIds.length > 0 && optimalSol.deadwoodPoints > 0) {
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
        if (
          spatialSol.contiguousSegments.length > 0 &&
          spatialSol.deadwoodPoints <= next.knockLimit
        ) {
          knockerSol = spatialSol;
        }
      }
    }

    const defSol = solveOptimalGinMelds(defender.hand);
    const isGin = isBigGin || knockerSol.deadwoodPoints === 0;
    const mult = next.scoreMultiplier;

    let outcome: GinShowdownResult['outcome'];
    let winner: GinPlayerState;
    let pts = 0;
    let defenderLayoffs: Card[] = [];
    let defenderRemDeadwood = defSol.deadwood;
    let defenderNetPts = defSol.deadwoodPoints;

    if (isGin) {
      outcome = isBigGin ? 'big_gin' : 'gin';
      winner = actor;
      const ginBonus = isBigGin ? 31 : 25;
      pts = (ginBonus + defenderNetPts) * mult;
      actor.ginsCount += 1;
    } else {
      const layoffRes = computeDefenderLayoffs(knockerSol.melds, defSol.deadwood);
      defenderLayoffs = layoffRes.laidOff;
      defenderRemDeadwood = layoffRes.remainingDeadwood;
      defenderNetPts = layoffRes.remainingPoints;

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
      defenderMelds: defSol.melds,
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

    next.seedState = Math.floor(rng.next() * 0xffffffff) >>> 0;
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
