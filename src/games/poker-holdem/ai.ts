import type { SeededRng } from '../../core/rng';
import type {
  Card,
  DifficultyTier,
  MascotId,
  RivalTemperamentState,
  SeatCompass6Max,
} from '../../core/types';
import type {
  BroadcastPacePreset,
  HumanTimingDecisionSpec,
} from '../BroadcastTelemetryContract';
import {
  computeHumanTimingDecision,
  computePokerPotOddsAndOuts,
  evaluatePokerHand,
  type HumanTimingBystanderInput,
} from '../BroadcastTelemetryEngine';
import { createGameRng } from '../cardPhysicsRng';
import { getPersonalityProfile, type PokerArchetype } from '../personalities';
import { snapChipBetAmount, type PokerStreet } from '../PokerBlackjackContract';
import {
  clockwiseOffsetLeftOfButton,
  getPokerLegalActions,
  type PokerAction,
  type PokerActionIntentMeta,
  type PokerEventKind,
  type PokerLegalActions,
  type PokerState,
} from './rules';

// ============================================================================
// Compile-Time Strict Zero-Peeking Public View
// ============================================================================

export interface PokerCpuPublicSeatView {
  id: string;
  seatIndex: number;
  compass: SeatCompass6Max;
  name: string;
  isHuman: boolean;
  mascotId?: MascotId;
  stack: number;
  streetBet: number;
  totalCommitted: number;
  folded: boolean;
  allIn: boolean;
  eliminated: boolean;
  hasActedThisStreet: boolean;
  /** Only the card count (0 or 2) — NEVER opponent Card[]! */
  holeCardCount: number;
  lastActionKind?: PokerEventKind;
  lastActionAmount?: number;
}

export interface PokerCpuPublicHistoryEntry {
  seq: number;
  street: PokerStreet;
  actorId: string;
  kind: PokerEventKind;
  amountChips?: number;
  raiseToChips?: number;
  potAfterChips: number;
}

/**
 * Compile-time strict fair AI view for Texas Hold'em:
 * - Contains ONLY `myHoleCards` (the acting seat's own 2 cards) and public `communityCards`.
 * - NEVER exposes any opponent's `holeCards`, `deck`, `burned`, or internal bluff metadata!
 */
export interface PokerCpuPublicView {
  handNumber: number;
  street: PokerStreet;
  difficulty: DifficultyTier;
  pacePreset: BroadcastPacePreset;
  smallBlind: number;
  bigBlind: number;
  ante: number;
  mySeatId: string;
  mySeatIndex: number;
  myMascotId?: MascotId;
  myHoleCards: [Card, Card];
  communityCards: Card[];
  potChips: number;
  currentBet: number;
  minRaiseIncrement: number;
  streetRaiseCount: number;
  dealerSeatIndex: number;
  smallBlindSeatIndex: number;
  bigBlindSeatIndex: number;
  seats: PokerCpuPublicSeatView[];
  legalActions: PokerLegalActions;
  publicHistory: PokerCpuPublicHistoryEntry[];
  humanTempoEmaMs: number;
  consecutiveAiActions: number;
  seedState: number;
}

export interface PokerCpuDecision {
  action: PokerAction;
  timing: HumanTimingDecisionSpec;
  intent: Required<PokerActionIntentMeta> & { decisionEntropy: number };
  reasonTag: string;
}

// ============================================================================
// 10-Animal Poker Archetype Strategy Profiles
// ============================================================================

export interface PokerArchetypeStrategyParams {
  archetype: PokerArchetype;
  /** Minimum Chen score to voluntarily enter an unopened pot (lower = looser VPIP). */
  preflopOpenChen: number;
  /** Extra Chen threshold needed to call a raise (lower = looser caller). */
  preflopCallRaiseShift: number;
  /** Minimum Chen score to 3-bet / raise preflop for value. */
  preflopRaiseChen: number;
  /** Bonus Chen points added per Broadway card (J/Q/K/A) — signature for Glimmer (broadway_hunter). */
  broadwayBonus: number;
  /** 0..1 tendency to raise/bet vs check/call when holding playable equity. */
  aggression: number;
  /** 0..1 frequency of pure/semi bluffs on favorable spots. */
  bluffFreq: number;
  /** 0..1 frequency of slow-playing flop/turn monsters (sets/straights/flushes+). */
  slowplayProb: number;
  /** Extra looseness subtracted from required pot-odds equity when calling postflop (+ = station, - = nit). */
  callLooseness: number;
  /** Preferred bet/raise sizing fraction of pot. */
  betSizePotFrac: number;
  /** Big-stack aggression boost multiplier (signature for Hank / big_stack_bully). */
  bigStackPressure: number;
  /** 0..1 adherence to strict pot-odds & draw-equity math (signature for Hector / pot_odds_pro). */
  potOddsDiscipline: number;
  /** 0..1 dynamic adaptation to observed public aggression/passivity (signature for Camille / adaptive_exploiter). */
  exploitAdaptability: number;
}

const ARCHETYPE_PARAMS: Readonly<Record<PokerArchetype, PokerArchetypeStrategyParams>> = {
  // Shelldon (aldous) — Ultra-tight defensive rock
  tight_rock: {
    archetype: 'tight_rock',
    preflopOpenChen: 7.8,
    preflopCallRaiseShift: 1.4,
    preflopRaiseChen: 10.5,
    broadwayBonus: 0.0,
    aggression: 0.34,
    bluffFreq: 0.03,
    slowplayProb: 0.10,
    callLooseness: -0.09,
    betSizePotFrac: 0.58,
    bigStackPressure: 0.04,
    potOddsDiscipline: 0.85,
    exploitAdaptability: 0.15,
  },
  // Gus (barnaby) — Sloppy loose calling station
  calling_station: {
    archetype: 'calling_station',
    preflopOpenChen: 0.8,
    preflopCallRaiseShift: -0.8,
    preflopRaiseChen: 9.5,
    broadwayBonus: 0.4,
    aggression: 0.30,
    bluffFreq: 0.09,
    slowplayProb: 0.08,
    callLooseness: 0.24,
    betSizePotFrac: 0.72,
    bigStackPressure: 0.08,
    potOddsDiscipline: 0.20,
    exploitAdaptability: 0.08,
  },
  // Jinx (rocco) — Hyperactive maniac chaos trickster
  maniac_trickster: {
    archetype: 'maniac_trickster',
    preflopOpenChen: 0.6,
    preflopCallRaiseShift: -0.5,
    preflopRaiseChen: 3.6,
    broadwayBonus: 0.3,
    aggression: 0.88,
    bluffFreq: 0.35,
    slowplayProb: 0.10,
    callLooseness: 0.15,
    betSizePotFrac: 1.05,
    bigStackPressure: 0.16,
    potOddsDiscipline: 0.28,
    exploitAdaptability: 0.25,
  },
  // Cleo (vesper) — Patient slow-playing trap shark
  trapping_shark: {
    archetype: 'trapping_shark',
    preflopOpenChen: 6.0,
    preflopCallRaiseShift: 0.6,
    preflopRaiseChen: 8.4,
    broadwayBonus: 0.1,
    aggression: 0.62,
    bluffFreq: 0.16,
    slowplayProb: 0.62,
    callLooseness: 0.02,
    betSizePotFrac: 0.68,
    bigStackPressure: 0.10,
    potOddsDiscipline: 0.82,
    exploitAdaptability: 0.55,
  },
  // Hank (mochi) — Immovable big-stack bully
  big_stack_bully: {
    archetype: 'big_stack_bully',
    preflopOpenChen: 4.5,
    preflopCallRaiseShift: 0.2,
    preflopRaiseChen: 6.6,
    broadwayBonus: 0.2,
    aggression: 0.74,
    bluffFreq: 0.20,
    slowplayProb: 0.14,
    callLooseness: 0.08,
    betSizePotFrac: 0.82,
    bigStackPressure: 0.32,
    potOddsDiscipline: 0.56,
    exploitAdaptability: 0.22,
  },
  // Glimmer (pip) — Shiny Broadway / Royalty card hunter
  broadway_hunter: {
    archetype: 'broadway_hunter',
    preflopOpenChen: 6.2,
    preflopCallRaiseShift: 0.4,
    preflopRaiseChen: 8.0,
    broadwayBonus: 2.8,
    aggression: 0.58,
    bluffFreq: 0.15,
    slowplayProb: 0.18,
    callLooseness: 0.05,
    betSizePotFrac: 0.70,
    bigStackPressure: 0.08,
    potOddsDiscipline: 0.58,
    exploitAdaptability: 0.25,
  },
  // Hector (bramwell) — Iron-memory pot-odds grandmaster
  pot_odds_pro: {
    archetype: 'pot_odds_pro',
    preflopOpenChen: 6.4,
    preflopCallRaiseShift: 0.8,
    preflopRaiseChen: 8.6,
    broadwayBonus: 0.0,
    aggression: 0.56,
    bluffFreq: 0.08,
    slowplayProb: 0.22,
    callLooseness: -0.02,
    betSizePotFrac: 0.64,
    bigStackPressure: 0.06,
    potOddsDiscipline: 0.96,
    exploitAdaptability: 0.42,
  },
  // Sunny (clover) — Friendly honest recreational player
  honest_recreational: {
    archetype: 'honest_recreational',
    preflopOpenChen: 3.8,
    preflopCallRaiseShift: 0.2,
    preflopRaiseChen: 8.5,
    broadwayBonus: 0.5,
    aggression: 0.42,
    bluffFreq: 0.04,
    slowplayProb: 0.04,
    callLooseness: 0.11,
    betSizePotFrac: 0.56,
    bigStackPressure: 0.02,
    potOddsDiscipline: 0.44,
    exploitAdaptability: 0.05,
  },
  // Beau (peacock) — Theatrical high-stakes showboat bluffer
  flashy_bluffer: {
    archetype: 'flashy_bluffer',
    preflopOpenChen: 3.9,
    preflopCallRaiseShift: 0.1,
    preflopRaiseChen: 6.2,
    broadwayBonus: 1.0,
    aggression: 0.78,
    bluffFreq: 0.34,
    slowplayProb: 0.24,
    callLooseness: 0.06,
    betSizePotFrac: 0.98,
    bigStackPressure: 0.14,
    potOddsDiscipline: 0.50,
    exploitAdaptability: 0.35,
  },
  // Camille (chameleon) — Adaptive exploitative tempo chameleon
  adaptive_exploiter: {
    archetype: 'adaptive_exploiter',
    preflopOpenChen: 5.3,
    preflopCallRaiseShift: 0.5,
    preflopRaiseChen: 7.6,
    broadwayBonus: 0.2,
    aggression: 0.64,
    bluffFreq: 0.22,
    slowplayProb: 0.36,
    callLooseness: 0.02,
    betSizePotFrac: 0.72,
    bigStackPressure: 0.12,
    potOddsDiscipline: 0.86,
    exploitAdaptability: 0.94,
  },
};

export function getPokerArchetypeParams(mascotId?: MascotId): PokerArchetypeStrategyParams {
  const profile = getPersonalityProfile(mascotId);
  const archetype: PokerArchetype = profile?.pokerArchetype ?? 'pot_odds_pro';
  return ARCHETYPE_PARAMS[archetype];
}

// ============================================================================
// Public View Projection (Zero Hidden-Card Leaks!)
// ============================================================================

export function toPokerCpuPublicView(
  state: PokerState,
  seatIndex?: number,
): PokerCpuPublicView {
  const resolvedIdx = seatIndex ?? state.activeSeatIndex ?? 0;
  const me = state.seats[resolvedIdx];
  if (!me || me.holeCards.length !== 2) {
    throw new Error(`Cannot build PokerCpuPublicView for seat index ${resolvedIdx} without 2 hole cards.`);
  }

  return {
    handNumber: state.handNumber,
    street: state.street,
    difficulty: state.config.difficulty,
    pacePreset: state.config.pacePreset,
    smallBlind: state.config.smallBlind,
    bigBlind: state.config.bigBlind,
    ante: state.config.ante,
    mySeatId: me.id,
    mySeatIndex: me.seatIndex,
    myMascotId: me.mascotId,
    myHoleCards: [{ ...me.holeCards[0] }, { ...me.holeCards[1] }],
    communityCards: state.communityCards.map((c) => ({ ...c })),
    potChips: state.potChips,
    currentBet: state.currentBet,
    minRaiseIncrement: state.minRaiseIncrement,
    streetRaiseCount: state.streetRaiseCount,
    dealerSeatIndex: state.dealerSeatIndex,
    smallBlindSeatIndex: state.smallBlindSeatIndex,
    bigBlindSeatIndex: state.bigBlindSeatIndex,
    seats: state.seats.map((s) => ({
      id: s.id,
      seatIndex: s.seatIndex,
      compass: s.compass,
      name: s.name,
      isHuman: s.isHuman,
      mascotId: s.mascotId,
      stack: s.stack,
      streetBet: s.streetBet,
      totalCommitted: s.totalCommitted,
      folded: s.folded,
      allIn: s.allIn,
      eliminated: s.eliminated,
      hasActedThisStreet: s.hasActedThisStreet,
      holeCardCount: s.holeCards.length,
      lastActionKind: s.lastAction?.kind,
      lastActionAmount: s.lastAction?.amountChips,
    })),
    legalActions: getPokerLegalActions(state, resolvedIdx),
    publicHistory: state.history.map((e) => ({
      seq: e.seq,
      street: e.street,
      actorId: e.actorId,
      kind: e.kind,
      ...(e.amountChips !== undefined ? { amountChips: e.amountChips } : {}),
      ...(e.raiseToChips !== undefined ? { raiseToChips: e.raiseToChips } : {}),
      potAfterChips: e.potAfterChips,
    })),
    humanTempoEmaMs: state.humanTempoEmaMs,
    consecutiveAiActions: state.consecutiveAiActions,
    seedState: state.seedState,
  };
}

// ============================================================================
// Hand Strength Evaluators (Strictly Own Hole Cards + Public Board)
// ============================================================================

/**
 * Exact Bill Chen Preflop Starting Hand Formula (range ~[-1.5 .. 20]).
 */
export function computeChenPreflopScore(cardA: Card, cardB: Card): number {
  const high = Math.max(cardA.rank, cardB.rank);
  const low = Math.min(cardA.rank, cardB.rank);
  const suited = cardA.suit === cardB.suit;

  let score =
    high === 14 ? 10 : high === 13 ? 8 : high === 12 ? 7 : high === 11 ? 6 : high / 2;

  if (high === low) {
    score = Math.max(5, score * 2);
  } else {
    if (suited) score += 2;
    const gap = high - low - 1;
    if (gap === 1) score -= 1;
    else if (gap === 2) score -= 2;
    else if (gap === 3) score -= 4;
    else if (gap >= 4) score -= 5;
    // Straight potential bonus for connected / 1-gap hands below Queen-high
    if (gap <= 1 && high < 12) score += 1;
  }

  return Math.round(score * 2) / 2;
}

function computePositionScore01(view: PokerCpuPublicView): number {
  const seatCount = view.seats.length;
  if (seatCount <= 2) {
    // Heads-Up: Button has position postflop (1.0), BB is out of position (0.25)
    return view.mySeatIndex === view.dealerSeatIndex ? 1.0 : 0.25;
  }
  const offsetFromLeftOfBtn = clockwiseOffsetLeftOfButton(
    view.mySeatIndex,
    view.dealerSeatIndex,
    seatCount,
  );
  // 0 = SB (earliest postflop), seatCount - 1 = Button (latest = best position!)
  return offsetFromLeftOfBtn / Math.max(1, seatCount - 1);
}

interface PostflopEvaluation {
  madeStrength01: number;
  drawEquity01: number;
  effectiveStrength01: number;
  isMonster: boolean;
  isBluffCatcher: boolean;
  categoryIndex: number;
  potOddsPct: number;
  totalOuts: number;
}

function evaluatePostflopContext(view: PokerCpuPublicView): PostflopEvaluation {
  const hole = view.myHoleCards;
  const board = view.communityCards;
  const made = evaluatePokerHand([...hole, ...board]);
  const boardOnly = evaluatePokerHand(board);
  const potOdds = computePokerPotOddsAndOuts(
    hole,
    board,
    view.potChips,
    view.legalActions.toCallChips,
  );

  const maxBoardRank = board.reduce<number>((mx, c) => (c.rank > mx ? c.rank : mx), 2);
  const sortedBoardRanks = [...board].map((c) => c.rank).sort((a, b) => b - a);
  const secondBoardRank = sortedBoardRanks[1] ?? maxBoardRank;
  const isPocketPair = hole[0].rank === hole[1].rank;
  const highHole = Math.max(hole[0].rank, hole[1].rank);
  const lowHole = Math.min(hole[0].rank, hole[1].rank);
  const boardRankCounts: Record<number, number> = {};
  for (const c of board) boardRankCounts[c.rank] = (boardRankCounts[c.rank] ?? 0) + 1;

  let madeStrength01 = 0.12;
  const cat = made.categoryIndex;

  if (cat === 8) {
    // Straight Flush: verify Hero actually improves upon a board-only Straight Flush / Royal Flush
    madeStrength01 = made.score > boardOnly.score ? 0.99 : 0.58;
  } else if (cat === 7) {
    // Four of a Kind: distinguish Hero-made Quads vs board-only Quads (including 4-card Turn quad boards)
    const quadRank = (made.score >> 16) & 0x0f;
    const heroInQuads = hole[0].rank === quadRank || hole[1].rank === quadRank;
    if (heroInQuads && made.score > boardOnly.score) {
      madeStrength01 = 0.98;
    } else if (board.length >= 5 && made.score <= boardOnly.score) {
      madeStrength01 = 0.48; // Pure board quads + board kicker
    } else {
      const nutKickerRank = quadRank === 14 ? 13 : 14;
      const secondKickerRank = quadRank >= 13 ? 12 : 13;
      madeStrength01 =
        highHole === nutKickerRank
          ? 0.88
          : highHole === secondKickerRank
            ? 0.68
            : 0.45 + (highHole / 14) * 0.18;
    }
  } else if (cat === 6) {
    madeStrength01 = made.score > boardOnly.score ? 0.94 : 0.56; // Full House
  } else if (cat === 5) {
    // Flush: verify Hero's suited card actually plays in the best 5-card flush (beats 5-card board flush!)
    const suitCounts: Record<string, number> = {};
    for (const c of [...hole, ...board]) suitCounts[c.suit] = (suitCounts[c.suit] ?? 0) + 1;
    const flushSuit = Object.entries(suitCounts).find(([, n]) => n >= 5)?.[0];
    const heroFlushHigh = hole
      .filter((c) => c.suit === flushSuit)
      .reduce<number>((mx, c) => (c.rank > mx ? c.rank : mx), 0);
    const heroPlaysInFlush = heroFlushHigh > 0 && made.score > boardOnly.score;
    if (heroPlaysInFlush) {
      const boardFlushRanks = new Set<number>(
        board.filter((c) => c.suit === flushSuit).map((c) => c.rank),
      );
      let higherUnseenFlushCards = 0;
      for (let r = heroFlushHigh + 1; r <= 14; r += 1) {
        if (!boardFlushRanks.has(r)) higherUnseenFlushCards += 1;
      }
      if (boardFlushRanks.size >= 5) {
        // 5-card board flush: rank strictly by unseen higher flush cards (0 = nut flush, 3+ = weak kicker)
        madeStrength01 =
          higherUnseenFlushCards === 0
            ? 0.94
            : higherUnseenFlushCards === 1
              ? 0.80
              : higherUnseenFlushCards === 2
                ? 0.68
                : Math.max(0.51, 0.64 - (higherUnseenFlushCards - 2) * 0.045);
      } else if (boardFlushRanks.size === 4) {
        // 4-card board flush: single-card flush strength scales tightly with unseen higher flush cards
        madeStrength01 =
          higherUnseenFlushCards === 0
            ? 0.94
            : higherUnseenFlushCards === 1
              ? 0.85
              : higherUnseenFlushCards === 2
                ? 0.77
                : Math.max(0.56, 0.72 - (higherUnseenFlushCards - 2) * 0.035);
      } else {
        madeStrength01 = 0.80 + (heroFlushHigh / 14) * 0.13;
      }
    } else {
      madeStrength01 = 0.46;
    }
  } else if (cat === 4) {
    madeStrength01 = made.score > boardOnly.score ? 0.78 + (((made.score >> 16) & 0x0f) / 14) * 0.08 : 0.48;
  } else if (cat === 3) {
    // Trips / Set
    const tripsRank = (made.score >> 16) & 0x0f;
    const heroInTrips = hole[0].rank === tripsRank || hole[1].rank === tripsRank;
    madeStrength01 = isPocketPair && hole[0].rank === tripsRank ? 0.83 : heroInTrips ? 0.74 : 0.30;
  } else if (cat === 2) {
    const holeMatchedCount = hole.filter((h) => (boardRankCounts[h.rank] ?? 0) >= 1).length;
    if (holeMatchedCount === 2) {
      madeStrength01 = 0.72; // True two pair using both hole cards
    } else if (isPocketPair && hole[0].rank > maxBoardRank) {
      madeStrength01 = 0.68; // Overpair on a paired board
    } else if (holeMatchedCount === 1 || isPocketPair) {
      madeStrength01 = 0.58; // One hole card paired + board pair
    } else {
      madeStrength01 = 0.24; // Playing two pairs on the board
    }
  } else if (cat === 1) {
    const pairRank = (made.score >> 16) & 0x0f;
    const boardAlreadyPaired = boardOnly.categoryIndex >= 1;
    if (isPocketPair && hole[0].rank === pairRank) {
      if (pairRank > maxBoardRank) madeStrength01 = 0.64 + ((pairRank - maxBoardRank) / 14) * 0.05;
      else if (pairRank > secondBoardRank) madeStrength01 = 0.48;
      else madeStrength01 = 0.34;
    } else if (!boardAlreadyPaired && (hole[0].rank === pairRank || hole[1].rank === pairRank)) {
      const kicker = hole[0].rank === pairRank ? hole[1].rank : hole[0].rank;
      if (pairRank === maxBoardRank) {
        madeStrength01 = kicker >= 11 ? 0.60 : 0.50; // Top pair
      } else if (pairRank >= secondBoardRank) {
        madeStrength01 = 0.42; // Middle pair
      } else {
        madeStrength01 = 0.30; // Bottom pair
      }
    } else {
      // Board pair only (hero didn't connect)
      madeStrength01 = 0.14 + (highHole / 14) * 0.08;
    }
  } else {
    // High card
    madeStrength01 = 0.07 + (highHole / 14) * 0.09 + (lowHole / 14) * 0.03;
  }

  // Public community-board danger awareness (100% public board cards — ZERO hidden peeking!):
  // Discount non-flush hands on 4-flush boards and non-straight hands on 4-straight boards
  // so rivals stop value-betting or calling big Turn/River bets with naked One Pair on scary runouts!
  let boardDangerDiscount = 0;
  if (board.length >= 4) {
    const boardSuitCounts: Record<string, number> = {};
    const boardUniqueRanks = new Set<number>();
    for (const c of board) {
      boardSuitCounts[c.suit] = (boardSuitCounts[c.suit] ?? 0) + 1;
      boardUniqueRanks.add(c.rank);
    }
    const maxBoardSuit = Math.max(0, ...Object.values(boardSuitCounts));
    const sortedUnique = [...boardUniqueRanks].sort((a, b) => a - b);
    const wheelSeq = boardUniqueRanks.has(14) ? [1, ...sortedUnique] : sortedUnique;
    let maxStraightWindow4 = 1;
    for (let i = 0; i < wheelSeq.length; i += 1) {
      let cnt = 0;
      for (let j = i; j < wheelSeq.length; j += 1) {
        if (wheelSeq[j] - wheelSeq[i] <= 4) cnt += 1;
      }
      if (cnt > maxStraightWindow4) maxStraightWindow4 = cnt;
    }
    if (maxBoardSuit >= 4 && cat < 5) {
      boardDangerDiscount += cat <= 2 ? 0.22 : 0.14;
    }
    if (maxStraightWindow4 >= 4 && cat < 4) {
      boardDangerDiscount += cat <= 2 ? 0.16 : 0.08;
    }
  }

  // Discount slightly in multi-way pots
  const activeOpponents = view.seats.filter(
    (s) => s.id !== view.mySeatId && !s.eliminated && !s.folded,
  ).length;
  const multiWayPenalty = Math.max(0, activeOpponents - 1) * 0.045;
  const adjustedMade = Math.max(
    0.04,
    Math.min(
      0.99,
      madeStrength01 - (cat <= 2 ? multiWayPenalty : multiWayPenalty * 0.35) - boardDangerDiscount,
    ),
  );

  const drawEquity01 =
    view.street === 'river' ? 0 : Math.min(0.55, potOdds.flopToRiverPct / 100);

  const effectiveStrength01 = Math.max(
    adjustedMade,
    Math.min(0.92, adjustedMade * 0.65 + drawEquity01 * 0.90),
  );

  return {
    madeStrength01: adjustedMade,
    drawEquity01,
    effectiveStrength01,
    isMonster: cat >= 3 && adjustedMade >= 0.72,
    isBluffCatcher: cat === 1 && adjustedMade >= 0.38,
    categoryIndex: cat,
    potOddsPct: potOdds.potOddsPct,
    totalOuts: potOdds.totalOuts,
  };
}

// ============================================================================
// Legal Action Construction & Sizing Helpers
// ============================================================================

function buildLegalAggressiveAction(
  view: PokerCpuPublicView,
  desiredTotal: number,
  shoveAllIn = false,
): PokerAction {
  const legal = view.legalActions;
  const me = view.seats[view.mySeatIndex];

  if (!legal.canRaise && !legal.canBet) {
    if (legal.canAllIn) return { type: 'ALL_IN', actorId: me.id };
    if (legal.canCheck) return { type: 'CHECK', actorId: me.id };
    if (legal.canCall) return { type: 'CALL', actorId: me.id };
    return { type: 'FOLD', actorId: me.id };
  }

  if (shoveAllIn || desiredTotal >= legal.maxRaiseToChips * 0.85) {
    return { type: 'ALL_IN', actorId: me.id };
  }

  const snapped = snapChipBetAmount(
    desiredTotal,
    legal.minRaiseToChips,
    legal.maxRaiseToChips,
  );

  if (snapped >= legal.maxRaiseToChips) {
    return { type: 'ALL_IN', actorId: me.id };
  }

  if (view.currentBet === 0 && legal.canBet) {
    return { type: 'BET', actorId: me.id, amount: snapped };
  }
  return { type: 'RAISE', actorId: me.id, raiseTo: snapped };
}

function buildLegalPassiveAction(view: PokerCpuPublicView, allowFold = true): PokerAction {
  const legal = view.legalActions;
  const me = view.seats[view.mySeatIndex];
  if (legal.canCheck) return { type: 'CHECK', actorId: me.id };
  if (legal.canCall && !allowFold) return { type: 'CALL', actorId: me.id };
  return { type: 'FOLD', actorId: me.id };
}

function buildBystanders(view: PokerCpuPublicView): HumanTimingBystanderInput[] {
  const list: HumanTimingBystanderInput[] = [];
  for (const s of view.seats) {
    if (s.id !== view.mySeatId && !s.isHuman && !s.eliminated && !s.folded && s.mascotId) {
      list.push({ seatId: s.id, mascotId: s.mascotId, role: 'rival' });
    }
  }
  return list;
}

// ============================================================================
// Main Fair Decision Engine: choosePokerCpuDecision
// ============================================================================

/**
 * Pure, strictly zero-peeking 10-Animal Personality No-Limit Hold'em AI.
 * Accepts ONLY `PokerCpuPublicView` (compile-time guarantee against hidden-card peeking!)
 * and integrates `computeHumanTimingDecision` with 6-Max <= 3500ms routine wave pacing.
 */
export interface PokerCpuDecisionOptions {
  /** True when this rival is on real session AI Tilt (e.g. after Hero flashed a bluff or stacked them). */
  isTilted?: boolean;
  /** Stage 5 C4 Pillar 2: Living Rival Psychology (`tilted` = +18% looser/riskier; `ice_cold` = -15% sharper/tighter). */
  temperament?: RivalTemperamentState;
}

export function choosePokerCpuDecision(
  view: PokerCpuPublicView,
  rng?: SeededRng,
  options?: PokerCpuDecisionOptions,
): PokerCpuDecision {
  const legal = view.legalActions;
  const me = view.seats[view.mySeatIndex];
  const localRng =
    rng ??
    createGameRng(
      (view.seedState ^
        Math.imul(view.handNumber + 1, 0x9e3779b9) ^
        Math.imul(view.publicHistory.length + 1, 0x85ebca6b) ^
        Math.imul(view.mySeatIndex + 7, 0xc2b2ae35)) >>>
        0,
    );

  const baseParams = getPokerArchetypeParams(view.myMascotId);
  const isTilted = options?.temperament === 'tilted' || Boolean(options?.isTilted);
  const isIceCold = !isTilted && options?.temperament === 'ice_cold';
  const params: PokerArchetypeStrategyParams = isTilted
    ? {
        ...baseParams,
        preflopOpenChen: Math.max(0.2, baseParams.preflopOpenChen - 1.8),
        preflopCallRaiseShift: baseParams.preflopCallRaiseShift - 0.9,
        aggression: Math.min(0.96, baseParams.aggression + 0.18),
        bluffFreq: Math.min(0.58, baseParams.bluffFreq + 0.18),
        callLooseness: Math.min(0.36, baseParams.callLooseness + 0.18),
      }
    : isIceCold
      ? {
          ...baseParams,
          preflopOpenChen: baseParams.preflopOpenChen + 0.9,
          preflopCallRaiseShift: baseParams.preflopCallRaiseShift + 0.6,
          slowplayProb: Math.min(0.65, baseParams.slowplayProb + 0.12),
          callLooseness: Math.max(-0.14, baseParams.callLooseness - 0.15),
          potOddsDiscipline: Math.min(0.98, baseParams.potOddsDiscipline + 0.15),
        }
      : baseParams;
  const posScore = computePositionScore01(view);
  const activeSeats = view.seats.filter((s) => !s.eliminated && !s.folded);
  const avgStack =
    activeSeats.reduce((sum, s) => sum + s.stack + s.totalCommitted, 0) /
    Math.max(1, activeSeats.length);
  const stackRatio = (me.stack + me.totalCommitted) / Math.max(1, avgStack);
  const bigStackBoost =
    stackRatio > 1.15 ? Math.min(0.28, (stackRatio - 1.0) * params.bigStackPressure) : 0;

  // Adaptive public-history read (strictly public actions — zero hidden info!)
  const oppAggCount = view.publicHistory.filter(
    (h) =>
      h.actorId !== me.id &&
      (h.kind === 'bet' ||
        h.kind === 'raise' ||
        (h.kind === 'all_in' && h.raiseToChips !== undefined)),
  ).length;
  const oppFoldCount = view.publicHistory.filter(
    (h) => h.actorId !== me.id && h.kind === 'fold',
  ).length;
  const tableIsPassive = oppAggCount === 0 && oppFoldCount >= 1;
  const tableIsAggressive = oppAggCount >= 2;

  const adaptBluffMod =
    params.exploitAdaptability * (tableIsPassive ? 0.14 : tableIsAggressive ? -0.06 : 0);
  const adaptTrapMod = params.exploitAdaptability * (tableIsAggressive ? 0.18 : 0);

  // Difficulty modifiers
  const isRelaxed = view.difficulty === 'relaxed';
  const isMaster = view.difficulty === 'master';
  const diffNoise = isRelaxed ? (localRng.next() - 0.5) * 2.4 : isMaster ? (localRng.next() - 0.5) * 0.6 : (localRng.next() - 0.5) * 1.2;

  let chosenAction: PokerAction = buildLegalPassiveAction(view, true);
  let wasBluffIntent = false;
  let wasSlowplayIntent = false;
  let wasHeroCall = false;
  let isMonsterHand = false;
  let decisionEntropy = 0.22;
  let isForcedOrTrivial = false;
  let reasonTag = 'routine';

  // ==========================================================================
  // PREFLOP STRATEGY
  // ==========================================================================
  if (view.street === 'preflop') {
    const [c1, c2] = view.myHoleCards;
    const rawChen = computeChenPreflopScore(c1, c2);
    const broadwayCount = (c1.rank >= 11 ? 1 : 0) + (c2.rank >= 11 ? 1 : 0);
    const effectiveChen =
      rawChen +
      broadwayCount * params.broadwayBonus * 0.65 +
      (posScore - 0.5) * (isMaster ? 1.8 : 1.2) +
      bigStackBoost * 4.0 +
      diffNoise;

    const toCallBB = legal.toCallChips / Math.max(1, view.bigBlind);
    const facingRaise = view.currentBet > view.bigBlind;
    const isShortStack = me.stack <= view.bigBlind * 10;
    isMonsterHand = rawChen >= 11.5;

    // BB Option (free check available)
    if (legal.canCheck) {
      if (
        (legal.canRaise || legal.canAllIn) &&
        effectiveChen >= params.preflopRaiseChen - (tableIsPassive ? 0.6 : 0) &&
        localRng.next() < 0.35 + params.aggression * 0.55
      ) {
        const raiseTo = view.currentBet + view.bigBlind * (2 + Math.round(params.betSizePotFrac));
        chosenAction = buildLegalAggressiveAction(view, raiseTo, isShortStack && rawChen >= 10);
        decisionEntropy = 0.42;
        reasonTag = 'preflop_bb_iso_raise';
      } else {
        chosenAction = { type: 'CHECK', actorId: me.id };
        decisionEntropy = 0.14;
        isForcedOrTrivial = true;
        reasonTag = 'preflop_bb_check';
      }
    } else {
      // Facing blinds or a preflop raise
      const raisePressure = facingRaise
        ? params.preflopCallRaiseShift + Math.min(4.5, Math.log2(Math.max(1, toCallBB)) * 1.45)
        : 0;
      const playThreshold = params.preflopOpenChen + raisePressure;
      const raiseThreshold =
        params.preflopRaiseChen + (facingRaise ? 2.0 + view.streetRaiseCount * 1.1 : 0);

      // Discount calling threshold when pot odds are tiny (e.g. completing SB or tiny min-call)
      const potOddsRatio = legal.toCallChips / Math.max(1, view.potChips + legal.toCallChips);
      const cheapCallBonus = potOddsRatio <= 0.18 ? 1.6 : potOddsRatio <= 0.28 ? 0.8 : 0;

      if (
        (legal.canRaise || (legal.canAllIn && effectiveChen >= raiseThreshold)) &&
        (effectiveChen >= raiseThreshold ||
          (!facingRaise &&
            effectiveChen >= playThreshold + 1.2 &&
            localRng.next() < params.aggression * 0.72) ||
          (facingRaise &&
            view.streetRaiseCount <= 1 &&
            rawChen >= 3.5 &&
            toCallBB <= 5.5 &&
            !isShortStack &&
            localRng.next() < (params.bluffFreq + adaptBluffMod) * (isRelaxed ? 0.25 : 0.65)))
      ) {
        const isStealOrBluff = effectiveChen < raiseThreshold - 1.5;
        wasBluffIntent = isStealOrBluff;
        const openMult = 2.2 + params.betSizePotFrac * 1.1 + (facingRaise ? 0.8 : 0);
        const desiredRaiseTo = facingRaise
          ? Math.round(view.currentBet * (2.6 + params.betSizePotFrac * 0.6))
          : Math.round(view.bigBlind * openMult);
        const shove = (isShortStack && effectiveChen >= 8.5) || (me.stack <= view.bigBlind * 8 && effectiveChen >= 7.0);
        chosenAction = buildLegalAggressiveAction(view, desiredRaiseTo, shove);
        decisionEntropy = facingRaise ? 0.68 : 0.44;
        reasonTag = isStealOrBluff ? 'preflop_bluff_raise' : 'preflop_value_raise';
      } else if (effectiveChen + cheapCallBonus >= playThreshold) {
        // Calling station / playable hand calls
        if (
          !facingRaise &&
          legal.canRaise &&
          localRng.next() < params.aggression * 0.55 &&
          params.archetype !== 'calling_station'
        ) {
          const openTo = Math.round(view.bigBlind * (2.2 + params.betSizePotFrac * 0.8));
          chosenAction = buildLegalAggressiveAction(view, openTo, false);
          decisionEntropy = 0.38;
          reasonTag = 'preflop_open_raise';
        } else {
          chosenAction = { type: 'CALL', actorId: me.id };
          decisionEntropy = facingRaise ? 0.46 : 0.24;
          reasonTag = 'preflop_call';
        }
      } else {
        chosenAction = { type: 'FOLD', actorId: me.id };
        decisionEntropy = facingRaise && rawChen >= 6 ? 0.42 : 0.12;
        isForcedOrTrivial = rawChen < 5.0;
        reasonTag = 'preflop_fold';
      }
    }
  } else {
    // ========================================================================
    // POSTFLOP STRATEGY (FLOP / TURN / RIVER)
    // ========================================================================
    const evalCtx = evaluatePostflopContext(view);
    const spr = me.stack / Math.max(1, view.potChips);
    const isRiver = view.street === 'river';
    const strength = Math.max(
      0.03,
      Math.min(0.99, evalCtx.effectiveStrength01 + (diffNoise * 0.045)),
    );
    isMonsterHand = evalCtx.isMonster;

    const effectiveBluffProb = Math.max(
      0.01,
      Math.min(
        0.55,
        (params.bluffFreq + adaptBluffMod + bigStackBoost * 0.35) *
          (isRelaxed ? 0.35 : isMaster ? 1.05 : 0.90) *
          (activeSeats.length <= 2 ? 1.15 : 0.65),
      ),
    );
    const effectiveSlowplayProb = Math.max(
      0,
      Math.min(0.75, (params.slowplayProb + adaptTrapMod) * (isRelaxed ? 0.25 : 1.0)),
    );

    if (legal.canCheck) {
      // Unopened street (no bet facing us)
      if (evalCtx.isMonster && !isRiver && localRng.next() < effectiveSlowplayProb) {
        // Slowplay trap on Flop/Turn!
        chosenAction = { type: 'CHECK', actorId: me.id };
        wasSlowplayIntent = true;
        decisionEntropy = 0.48;
        reasonTag = 'postflop_slowplay_check';
      } else if (
        (legal.canRaise || (legal.canAllIn && (evalCtx.isMonster || strength >= 0.62))) &&
        (strength >= 0.54 - params.aggression * 0.12 ||
          (spr <= 1.8 && strength >= 0.44) ||
          (!isRiver && evalCtx.drawEquity01 >= 0.28 && localRng.next() < params.aggression * 0.7))
      ) {
        // Value bet or semi-bluff!
        const isSemiBluff = evalCtx.madeStrength01 < 0.32 && evalCtx.drawEquity01 >= 0.24;
        const sizeFrac =
          params.betSizePotFrac *
          (evalCtx.isMonster && isRiver ? 1.15 : 0.85 + localRng.next() * 0.30);
        const desiredBet = Math.max(view.bigBlind, Math.round(view.potChips * sizeFrac));
        const shove = spr <= 1.15 && strength >= 0.58;
        chosenAction = buildLegalAggressiveAction(view, desiredBet, shove);
        decisionEntropy = isRiver ? 0.62 : 0.44;
        reasonTag = isSemiBluff ? 'postflop_semibluff_bet' : 'postflop_value_bet';
      } else if (
        legal.canRaise &&
        strength < 0.30 &&
        localRng.next() < effectiveBluffProb * (isRiver ? 1.15 : 0.85)
      ) {
        // Pure bluff bet!
        wasBluffIntent = true;
        const bluffFrac = params.betSizePotFrac * (isRiver ? 0.95 : 0.72);
        const desiredBet = Math.max(view.bigBlind, Math.round(view.potChips * bluffFrac));
        chosenAction = buildLegalAggressiveAction(view, desiredBet, false);
        decisionEntropy = isRiver ? 0.76 : 0.56;
        reasonTag = isRiver ? 'river_bluff_bet' : 'postflop_bluff_bet';
      } else {
        chosenAction = { type: 'CHECK', actorId: me.id };
        decisionEntropy = 0.20;
        isForcedOrTrivial = strength < 0.35 && evalCtx.drawEquity01 < 0.15;
        reasonTag = 'postflop_check';
      }
    } else {
      // Facing a live bet or raise on Flop / Turn / River
      const reqEquity01 = evalCtx.potOddsPct / 100;
      const callMargin =
        params.callLooseness -
        params.potOddsDiscipline * 0.04 +
        (spr <= 1.2 ? 0.08 : 0) +
        (isRelaxed ? 0.05 : 0);
      const effectiveCallThreshold = Math.max(0.08, reqEquity01 - callMargin);

      // Monster hand: Cleo's signature Turn/River Check-Raise Trap, value raise, or Flop slowplay call
      if (evalCtx.isMonster) {
        const checkedEarlierThisStreet = view.publicHistory.some(
          (h) => h.street === view.street && h.actorId === me.id && h.kind === 'check',
        );
        const shouldSpringCheckRaiseTrap =
          checkedEarlierThisStreet &&
          (legal.canRaise || legal.canAllIn) &&
          view.streetRaiseCount < 3 &&
          (params.archetype === 'trapping_shark' || view.street === 'turn' || isRiver);

        if (shouldSpringCheckRaiseTrap) {
          const trapRaiseTo = Math.round(
            view.currentBet * 2.6 + view.potChips * params.betSizePotFrac * 0.5,
          );
          const shove = spr <= 1.6 || trapRaiseTo >= legal.maxRaiseToChips * 0.8;
          chosenAction = buildLegalAggressiveAction(view, trapRaiseTo, shove);
          wasSlowplayIntent = true;
          decisionEntropy = 0.78;
          reasonTag = 'postflop_check_raise_trap';
        } else if (!isRiver && localRng.next() < effectiveSlowplayProb * 0.75) {
          chosenAction = { type: 'CALL', actorId: me.id };
          wasSlowplayIntent = true;
          decisionEntropy = 0.58;
          reasonTag = 'postflop_slowplay_call';
        } else if ((legal.canRaise || legal.canAllIn) && view.streetRaiseCount < 3) {
          const raiseTo = Math.round(
            view.currentBet * 2.4 + view.potChips * params.betSizePotFrac * 0.45,
          );
          const shove = spr <= 1.6 || raiseTo >= legal.maxRaiseToChips * 0.8;
          chosenAction = buildLegalAggressiveAction(view, raiseTo, shove);
          decisionEntropy = 0.72;
          reasonTag = 'postflop_monster_raise';
        } else {
          chosenAction = { type: 'CALL', actorId: me.id };
          decisionEntropy = 0.34;
          reasonTag = 'postflop_monster_call';
        }
      } else if (
        legal.canRaise &&
        view.streetRaiseCount < 2 &&
        (strength >= 0.64 + (1 - params.aggression) * 0.12 ||
          (!isRiver &&
            evalCtx.drawEquity01 >= 0.32 &&
            localRng.next() < params.aggression * 0.45) ||
          (isRiver &&
            strength < 0.28 &&
            localRng.next() < effectiveBluffProb * 0.38))
      ) {
        const isRiverBluffRaise = isRiver && strength < 0.28;
        wasBluffIntent = isRiverBluffRaise;
        const raiseTo = Math.round(
          view.currentBet * 2.3 + view.potChips * params.betSizePotFrac * 0.35,
        );
        chosenAction = buildLegalAggressiveAction(view, raiseTo, false);
        decisionEntropy = isRiver ? 0.82 : 0.64;
        reasonTag = isRiverBluffRaise ? 'river_bluff_raise' : 'postflop_value_raise';
      } else if (
        strength >= effectiveCallThreshold ||
        (!isRiver && evalCtx.drawEquity01 >= reqEquity01 * (1.02 - params.callLooseness * 0.5))
      ) {
        chosenAction = { type: 'CALL', actorId: me.id };
        const isBigBet = legal.toCallChips >= view.potChips * 0.35;
        wasHeroCall =
          isBigBet &&
          (isRiver || view.street === 'turn') &&
          evalCtx.isBluffCatcher &&
          evalCtx.madeStrength01 < 0.58;
        decisionEntropy = isBigBet ? 0.74 : 0.42;
        reasonTag = wasHeroCall ? 'postflop_hero_call' : 'postflop_call';
      } else {
        chosenAction = { type: 'FOLD', actorId: me.id };
        decisionEntropy = strength > effectiveCallThreshold - 0.10 ? 0.58 : 0.14;
        isForcedOrTrivial = strength < 0.22 && evalCtx.drawEquity01 < 0.12;
        reasonTag = 'postflop_fold';
      }
    }
  }

  // Final defensive legality guard: guarantee chosenAction obeys legalActions 100% & NEVER folds facing $0!
  if (chosenAction.type === 'FOLD' && legal.canCheck) {
    chosenAction = { type: 'CHECK', actorId: me.id };
  }
  if (chosenAction.type === 'CHECK' && !legal.canCheck) {
    chosenAction = legal.canCall
      ? { type: 'CALL', actorId: me.id }
      : { type: 'FOLD', actorId: me.id };
  } else if (chosenAction.type === 'CALL' && !legal.canCall) {
    chosenAction = legal.canAllIn
      ? { type: 'ALL_IN', actorId: me.id }
      : legal.canCheck
        ? { type: 'CHECK', actorId: me.id }
        : { type: 'FOLD', actorId: me.id };
  } else if (
    (chosenAction.type === 'BET' && !legal.canBet) ||
    (chosenAction.type === 'RAISE' && !legal.canRaise)
  ) {
    chosenAction = legal.canAllIn
      ? { type: 'ALL_IN', actorId: me.id }
      : legal.canCheck
        ? { type: 'CHECK', actorId: me.id }
        : legal.canCall
          ? { type: 'CALL', actorId: me.id }
          : { type: 'FOLD', actorId: me.id };
  } else if (chosenAction.type === 'ALL_IN' && !legal.canAllIn) {
    chosenAction = legal.canCall
      ? { type: 'CALL', actorId: me.id }
      : legal.canCheck
        ? { type: 'CHECK', actorId: me.id }
        : { type: 'FOLD', actorId: me.id };
  }

  const isDramaticAction =
    chosenAction.type === 'ALL_IN' ||
    wasHeroCall ||
    (view.street === 'river' && (chosenAction.type === 'BET' || chosenAction.type === 'RAISE'));
  const isSixMaxRoutineWave =
    view.seats.length >= 4 && !isDramaticAction && decisionEntropy <= 0.52;

  const timing = computeHumanTimingDecision({
    mascotId: view.myMascotId,
    difficulty: view.difficulty,
    decisionEntropy,
    pacePreset: view.pacePreset,
    humanTempoEmaMs: view.humanTempoEmaMs,
    isForcedOrTrivial,
    isMonsterHand,
    isBluff: wasBluffIntent,
    isSixMaxRoutineWave,
    bystanders: buildBystanders(view),
    dramaticContext: isDramaticAction
      ? wasBluffIntent
        ? 'bluff_tank'
        : 'big_pot'
      : 'routine',
    rngSeed:
      (view.seedState ^
        Math.imul(view.handNumber + 3, 0x9e3779b9) ^
        Math.imul(view.publicHistory.length + 5, 0x85ebca6b) ^
        view.mySeatIndex) >>>
      0,
  });

  return {
    action: chosenAction,
    timing,
    intent: {
      wasBluffIntent,
      wasSlowplayIntent,
      wasHeroCall,
      decisionEntropy,
    },
    reasonTag,
  };
}
