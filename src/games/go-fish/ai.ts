import {
  getMascotDef,
  getRankPluralLabel,
  getRankShortLabel,
  getRankWithArticle,
} from '../../core/catalog';
import type { SeededRng } from '../../core/rng';
import type {
  CpuMemory,
  CpuPublicPlayerView,
  CpuPublicView,
  DifficultyTier,
  GameState,
  GoFishAction,
  Meld,
  MoveHint,
  Rank,
  RivalTemperamentState,
} from '../../core/types';
import { getCapableRanks, getCardPointValue, getDistinctRanksInHand } from './rules';
import { getPersonalityProfile, isRoyaltyRank } from '../personalities';

export interface AskCandidate {
  targetId: string;
  targetName: string;
  rank: Rank;
  hitProb: number;
  expectedPoints: number;
  hookExpectedPoints: number;
  shouldCallHook: boolean;
  reason: string;
}

/**
 * Strips all hidden opponent Card[] hands and RackTell.isBluff before exposing state to CPU AI.
 */
export function toCpuPublicView(
  state: GameState,
  myPlayerId: string,
  minHistorySeq: number = 0,
): CpuPublicView {
  const me = state.players.find((p) => p.id === myPlayerId);
  if (!me) {
    throw new Error(`Player ${myPlayerId} not found in GameState`);
  }

  const players: CpuPublicPlayerView[] = state.players.map((p) => ({
    id: p.id,
    name: p.name,
    isHuman: p.isHuman,
    mascotId: p.mascotId,
    handCount: p.hand.length,
    score: p.score,
    breakdown: { ...p.breakdown },
    meldsCount: p.meldsCount,
    capsCount: p.capsCount,
  }));

  const safeTell = state.activeTell
    ? {
        playerId: state.activeTell.playerId,
        kind: state.activeTell.kind,
        slotIndices: [...state.activeTell.slotIndices],
        hintCaption: state.activeTell.hintCaption,
        turnNumber: state.activeTell.turnNumber,
      }
    : undefined;

  const historySlice =
    minHistorySeq > 0
      ? state.history.filter((h) => h.seq > minHistorySeq)
      : state.history;

  return {
    config: { ...state.config, opponents: [...state.config.opponents] },
    handNumber: state.handNumber,
    turnNumber: state.turnNumber,
    phase: state.phase,
    myPlayerId,
    myHand: [...me.hand],
    players,
    pondCount: state.pond.length,
    melds: state.melds.map((m) => ({
      ...m,
      cards: [...m.cards],
    })),
    lastAskedRank: state.lastAskedRank,
    lastAskedTargetId: state.lastAskedTargetId,
    activeTell: safeTell,
    recentHistory: historySlice.map((h) => {
      const isHiddenDraw =
        (h.kind === 'fish_draw' || h.kind === 'refill') && h.actorId !== myPlayerId;
      const count = h.cardsCount ?? 1;
      return {
        ...h,
        rank: isHiddenDraw ? undefined : h.rank,
        cardsMoved: isHiddenDraw ? undefined : h.cardsMoved?.map((c) => ({ ...c })),
        message: isHiddenDraw
          ? `${h.actorName} drew ${count} card${count > 1 ? 's' : ''} from the Pond`
          : h.message,
        replaySnapshot: {
          pondCount: h.replaySnapshot.pondCount,
          scores: { ...h.replaySnapshot.scores },
          handSizes: { ...h.replaySnapshot.handSizes },
          meldsTotal: h.replaySnapshot.meldsTotal,
        },
      };
    }),
  };
}

function buildInitialRemainingByRank(): Record<Rank, number> {
  return {
    2: 4,
    3: 4,
    4: 4,
    5: 4,
    6: 4,
    7: 4,
    8: 4,
    9: 4,
    10: 4,
    11: 4,
    12: 4,
    13: 4,
    14: 4,
  };
}

export function createCpuMemory(
  ownerId: string,
  difficulty: DifficultyTier,
  handNumber: number = 1,
): CpuMemory {
  return {
    ownerId,
    difficulty,
    handNumber,
    certainRanks: {},
    eliminatedRanks: {},
    drawsSinceElimination: {},
    remainingByRank: buildInitialRemainingByRank(),
    lastSeenSeq: 0,
    recentTellTurns: {},
  };
}

export function cloneCpuMemory(memory: CpuMemory): CpuMemory {
  const certainRanks: CpuMemory['certainRanks'] = {};
  for (const [pid, rankMap] of Object.entries(memory.certainRanks)) {
    certainRanks[pid] = {};
    for (const [r, belief] of Object.entries(rankMap)) {
      if (belief) {
        certainRanks[pid][Number(r) as Rank] = { ...belief };
      }
    }
  }

  const eliminatedRanks: CpuMemory['eliminatedRanks'] = {};
  for (const [pid, rankMap] of Object.entries(memory.eliminatedRanks)) {
    eliminatedRanks[pid] = { ...rankMap };
  }

  const drawsSinceElimination: NonNullable<CpuMemory['drawsSinceElimination']> = {};
  for (const [pid, rankMap] of Object.entries(memory.drawsSinceElimination ?? {})) {
    drawsSinceElimination[pid] = { ...rankMap };
  }

  return {
    ownerId: memory.ownerId,
    difficulty: memory.difficulty,
    handNumber: memory.handNumber,
    certainRanks,
    eliminatedRanks,
    drawsSinceElimination,
    remainingByRank: { ...memory.remainingByRank },
    lastSeenSeq: memory.lastSeenSeq,
    recentTellTurns: { ...memory.recentTellTurns },
  };
}

function getMemoryParams(difficulty: DifficultyTier): { windowTurns: number; forgetProb: number } {
  switch (difficulty) {
    case 'relaxed':
      return { windowTurns: 2, forgetProb: 0.42 };
    case 'club':
      // Human-like club player: bounded recall with modest forgetting
      return { windowTurns: 5, forgetProb: 0.08 };
    case 'master':
    default:
      // Disciplined honest card-counter: 10-turn recall with minimal slip
      return { windowTurns: 10, forgetProb: 0.02 };
  }
}

/**
 * Updates honest CpuMemory solely from public history events and visible melds/tells.
 */
export function updateCpuMemory(
  memory: CpuMemory,
  view: CpuPublicView,
  rng?: SeededRng,
): CpuMemory {
  const next =
    view.handNumber !== memory.handNumber
      ? createCpuMemory(memory.ownerId, memory.difficulty, view.handNumber)
      : cloneCpuMemory(memory);

  // Sync remainingByRank from public table melds
  const meldedCounts: Record<Rank, number> = {
    2: 0,
    3: 0,
    4: 0,
    5: 0,
    6: 0,
    7: 0,
    8: 0,
    9: 0,
    10: 0,
    11: 0,
    12: 0,
    13: 0,
    14: 0,
  };
  for (const meld of view.melds) {
    meldedCounts[meld.rank] = (meldedCounts[meld.rank] ?? 0) + meld.cards.length;
  }
  for (const rankKey of Object.keys(next.remainingByRank)) {
    const r = Number(rankKey) as Rank;
    next.remainingByRank[r] = Math.max(0, 4 - (meldedCounts[r] ?? 0));
  }

  const meForMem = view.players.find((p) => p.id === view.myPlayerId);
  const memProfile = getPersonalityProfile(meForMem?.mascotId);
  const baseMemParams = getMemoryParams(next.difficulty);
  const windowTurns =
    next.difficulty === 'club' && memProfile
      ? Math.max(3, Math.min(7, memProfile.clubMemoryWindow))
      : baseMemParams.windowTurns;
  const forgetProb =
    next.difficulty === 'club' && memProfile
      ? Math.max(0.04, Math.min(0.25, memProfile.clubForgetProb))
      : baseMemParams.forgetProb;

  for (const ev of view.recentHistory) {
    if (ev.seq <= next.lastSeenSeq) continue;
    next.lastSeenSeq = ev.seq;

    if (ev.kind === 'ask_hit' && ev.rank && ev.targetId) {
      // Always apply public belief invalidations BEFORE rolling shouldForget!
      if (next.certainRanks[ev.targetId]) {
        delete next.certainRanks[ev.targetId][ev.rank];
      }
      next.eliminatedRanks[ev.targetId] ??= {};
      next.eliminatedRanks[ev.targetId][ev.rank] = ev.turnNumber;
      next.drawsSinceElimination ??= {};
      next.drawsSinceElimination[ev.targetId] ??= {};
      next.drawsSinceElimination[ev.targetId][ev.rank] = 0;

      if (next.eliminatedRanks[ev.actorId]) {
        delete next.eliminatedRanks[ev.actorId][ev.rank];
      }
      if (next.drawsSinceElimination?.[ev.actorId]) {
        delete next.drawsSinceElimination[ev.actorId][ev.rank];
      }

      if (ev.replaySnapshot.handSizes[ev.targetId] === 0) {
        next.certainRanks[ev.targetId] = {};
      }
      const shouldForget = rng ? rng.next() < forgetProb : false;
      if (!shouldForget) {
        next.certainRanks[ev.actorId] ??= {};
        next.certainRanks[ev.actorId][ev.rank] = {
          rank: ev.rank,
          turnObserved: ev.turnNumber,
          confidence: 0.95,
        };
      }
    } else if (ev.kind === 'ask_miss' && ev.rank && ev.targetId) {
      // Always apply public belief invalidations BEFORE rolling shouldForget!
      if (next.certainRanks[ev.targetId]) {
        delete next.certainRanks[ev.targetId][ev.rank];
      }
      next.eliminatedRanks[ev.targetId] ??= {};
      next.eliminatedRanks[ev.targetId][ev.rank] = ev.turnNumber;
      next.drawsSinceElimination ??= {};
      next.drawsSinceElimination[ev.targetId] ??= {};
      next.drawsSinceElimination[ev.targetId][ev.rank] = 0;

      if (next.eliminatedRanks[ev.actorId]) {
        delete next.eliminatedRanks[ev.actorId][ev.rank];
      }
      if (next.drawsSinceElimination?.[ev.actorId]) {
        delete next.drawsSinceElimination[ev.actorId][ev.rank];
      }

      const shouldForget = rng ? rng.next() < forgetProb : false;
      if (!shouldForget) {
        next.certainRanks[ev.actorId] ??= {};
        next.certainRanks[ev.actorId][ev.rank] = {
          rank: ev.rank,
          turnObserved: ev.turnNumber,
          confidence: 0.92,
        };
      }
    } else if (ev.kind === 'fish_draw' || ev.kind === 'refill') {
      const drawnCnt = Math.max(1, ev.cardsCount ?? 1);
      if (ev.kind === 'refill') {
        // Hand reached 0 cards before refilling, so prior held-rank beliefs are completely invalidated!
        next.certainRanks[ev.actorId] = {};
      }
      const elimMap = next.eliminatedRanks[ev.actorId];
      if (elimMap) {
        next.drawsSinceElimination ??= {};
        next.drawsSinceElimination[ev.actorId] ??= {};
        const drawMap = next.drawsSinceElimination[ev.actorId];
        for (const rk of Object.keys(elimMap)) {
          const r = Number(rk) as Rank;
          if (elimMap[r] !== undefined) {
            drawMap[r] = (drawMap[r] ?? 0) + drawnCnt;
          }
        }
      }
    } else if (ev.kind === 'fished_wish' && ev.rank) {
      // Always invalidate elimination BEFORE rolling shouldForget!
      if (next.eliminatedRanks[ev.actorId]) {
        delete next.eliminatedRanks[ev.actorId][ev.rank];
      }
      if (next.drawsSinceElimination?.[ev.actorId]) {
        delete next.drawsSinceElimination[ev.actorId][ev.rank];
      }
      const shouldForget = rng ? rng.next() < forgetProb : false;
      if (!shouldForget) {
        next.certainRanks[ev.actorId] ??= {};
        next.certainRanks[ev.actorId][ev.rank] = {
          rank: ev.rank,
          turnObserved: ev.turnNumber,
          confidence: 0.98,
        };
      }
    } else if (ev.kind === 'trio_meld') {
      // Only clear the melder's belief — another player may still hold the 4th card!
      if (ev.replaySnapshot.handSizes[ev.actorId] === 0) {
        next.certainRanks[ev.actorId] = {};
      } else if (ev.rank && next.certainRanks[ev.actorId]) {
        delete next.certainRanks[ev.actorId][ev.rank];
      }
    } else if (ev.kind === 'book_meld' || ev.kind === 'cap_fourth') {
      if (ev.replaySnapshot.handSizes[ev.actorId] === 0) {
        next.certainRanks[ev.actorId] = {};
      }
      if (ev.rank) {
        for (const pid of Object.keys(next.certainRanks)) {
          delete next.certainRanks[pid]?.[ev.rank];
        }
        for (const pid of Object.keys(next.eliminatedRanks)) {
          delete next.eliminatedRanks[pid]?.[ev.rank];
          delete next.drawsSinceElimination?.[pid]?.[ev.rank];
        }
      }
    }
  }

  if (view.activeTell) {
    next.recentTellTurns[view.activeTell.playerId] = view.activeTell.turnNumber;
  }

  // Prune beliefs outside difficulty memory window
  const cutoffTurn = view.turnNumber - windowTurns;
  for (const pid of Object.keys(next.certainRanks)) {
    const map = next.certainRanks[pid];
    for (const rankKey of Object.keys(map)) {
      const r = Number(rankKey) as Rank;
      const b = map[r];
      if (!b || b.turnObserved < cutoffTurn) {
        delete map[r];
      }
    }
  }
  const zeroDrawCutoff = view.turnNumber - Math.max(windowTurns + 4, 10);
  for (const pid of Object.keys(next.eliminatedRanks)) {
    const map = next.eliminatedRanks[pid];
    for (const rankKey of Object.keys(map)) {
      const r = Number(rankKey) as Rank;
      const turn = map[r];
      const drawsSince =
        next.drawsSinceElimination?.[pid]?.[r] ??
        (turn !== undefined && turn < 0 ? 1 : 0);
      const effectiveCutoff = drawsSince === 0 ? zeroDrawCutoff : cutoffTurn;
      if (turn === undefined || Math.abs(turn) < effectiveCutoff) {
        delete map[r];
        delete next.drawsSinceElimination?.[pid]?.[r];
      }
    }
  }

  return next;
}

function hypergeometricHitProb(poolSize: number, successesInPool: number, draws: number): number {
  if (poolSize <= 0 || successesInPool <= 0 || draws <= 0) return 0;
  if (draws >= poolSize) return 1;
  if (successesInPool > poolSize) return 1;

  // P(at least 1) = 1 - P(0)
  let pZero = 1;
  for (let i = 0; i < draws; i += 1) {
    const num = poolSize - successesInPool - i;
    const den = poolSize - i;
    if (num <= 0) return 1;
    pZero *= num / den;
  }
  return Math.max(0, Math.min(1, 1 - pZero));
}

function getCapableRanksFromPublicView(view: CpuPublicView): Rank[] {
  if (view.config.rulePreset !== 'club') return [];
  const uncapped = new Set<Rank>();
  for (const m of view.melds) {
    if (m.kind === 'trio' && !m.cappedById) {
      uncapped.add(m.rank);
    }
  }
  const seen = new Set<Rank>();
  const out: Rank[] = [];
  for (const c of view.myHand) {
    if (uncapped.has(c.rank) && !seen.has(c.rank)) {
      seen.add(c.rank);
      out.push(c.rank);
    }
  }
  return out.sort((a, b) => a - b);
}

/**
 * Evaluates all legal ASK candidates using strictly public information in CpuPublicView + CpuMemory.
 */
export function evaluatePublicAskCandidates(
  view: CpuPublicView,
  memory: CpuMemory,
  temperament: RivalTemperamentState = 'calm',
): AskCandidate[] {
  const myRanks = getDistinctRanksInHand(view.myHand);
  const opponents = view.players.filter((p) => p.id !== view.myPlayerId && p.handCount > 0);
  if (myRanks.length === 0 || opponents.length === 0) return [];

  const me = view.players.find((p) => p.id === view.myPlayerId);
  const myMascot = me?.mascotId ? getMascotDef(me.mascotId) : undefined;
  const profile = getPersonalityProfile(me?.mascotId);
  const isClub = view.config.rulePreset === 'club';

  // Detect if any opponent stole from us in the last 4 public events (triggers grudge targeting)
  let recentStealerId: string | undefined;
  if (profile && profile.grudgeFactor >= 0.35) {
    const tail = view.recentHistory.slice(-6);
    for (let i = tail.length - 1; i >= 0; i -= 1) {
      const ev = tail[i];
      if (ev.kind === 'ask_hit' && ev.targetId === view.myPlayerId && ev.actorId !== view.myPlayerId) {
        recentStealerId = ev.actorId;
        break;
      }
    }
  }

  const countInMyHand = new Map<Rank, number>();
  for (const c of view.myHand) {
    countInMyHand.set(c.rank, (countInMyHand.get(c.rank) ?? 0) + 1);
  }

  const meldedByRank = new Map<Rank, number>();
  for (const m of view.melds) {
    meldedByRank.set(m.rank, (meldedByRank.get(m.rank) ?? 0) + m.cards.length);
  }

  const leaderScore = Math.max(...opponents.map((o) => o.score));
  const candidates: AskCandidate[] = [];

  // Track this actor's own recent missed asks so no opponent ever nags for the exact same rank 3-5x in a row!
  const myRecentAsks = view.recentHistory.filter(
    (ev) => ev.actorId === view.myPlayerId && (ev.kind === 'ask_miss' || ev.kind === 'ask_hit'),
  );
  const lastThreeOwnAsks = myRecentAsks.slice(-3);

  for (const rank of myRanks) {
    const myCount = countInMyHand.get(rank) ?? 1;
    const meldedCount = meldedByRank.get(rank) ?? 0;
    const rawUnknownOfRank = Math.max(0, 4 - myCount - meldedCount);
    // Never ask for an impossible rank where all 4 copies are already melded or held in own hand!
    if (rawUnknownOfRank === 0) continue;

    for (const target of opponents) {
      // Subtract other opponents' publicly known holdings from unknown copies in 3P+
      let otherOpponentsCertainCount = 0;
      for (const opp of opponents) {
        if (opp.id !== target.id && memory.certainRanks[opp.id]?.[rank]) {
          otherOpponentsCertainCount += 1;
        }
      }
      const unknownOfRank = Math.max(0, rawUnknownOfRank - otherOpponentsCertainCount);

      let hitProb = 0;
      let reason = '';

      const certain = memory.certainRanks[target.id]?.[rank];
      const eliminatedTurn = memory.eliminatedRanks[target.id]?.[rank];
      const rawDrawsSince = memory.drawsSinceElimination?.[target.id]?.[rank];
      const drawsSince =
        rawDrawsSince !== undefined
          ? rawDrawsSince
          : eliminatedTurn !== undefined && eliminatedTurn < 0
            ? 1
            : 0;

      if (certain && memory.difficulty === 'master') {
        hitProb = Math.min(0.98, 0.80 + 0.18 * certain.confidence);
        reason = `${target.name} recently revealed holding ${getRankPluralLabel(rank)}.`;
      } else if (certain && memory.difficulty === 'club') {
        const ageTurns = Math.max(0, view.turnNumber - certain.turnObserved);
        hitProb = Math.max(0.55, 0.92 - ageTurns * 0.06);
        reason = `${target.name} recently revealed holding ${getRankPluralLabel(rank)}.`;
      } else if (certain && memory.difficulty === 'relaxed') {
        hitProb = 0.68;
        reason = `${target.name} recently asked for ${getRankPluralLabel(rank)}.`;
      } else if (unknownOfRank === 0) {
        hitProb = 0.02;
        reason = `Other rivals already account for the remaining ${getRankPluralLabel(rank)}.`;
      } else if (eliminatedTurn !== undefined && drawsSince === 0) {
        // Strict elimination: target had zero of this rank and has NOT drawn from the Pond since!
        hitProb = 0.01;
        reason = `${target.name} just confirmed holding zero ${getRankPluralLabel(rank)}.`;
      } else {
        // Exact hypergeometric over Pond + non-strictly-eliminated opponent hands
        const targetEligible =
          eliminatedTurn === undefined
            ? target.handCount
            : Math.min(target.handCount, drawsSince);
        let otherOpponentsPool = 0;
        for (const opp of opponents) {
          if (opp.id === target.id) continue;
          const oppKnownSlot = memory.certainRanks[opp.id]?.[rank] ? 1 : 0;
          const oppUnknownCards = Math.max(0, opp.handCount - oppKnownSlot);
          const oppElim = memory.eliminatedRanks[opp.id]?.[rank];
          const oppDraws =
            memory.drawsSinceElimination?.[opp.id]?.[rank] ??
            (oppElim !== undefined && oppElim < 0 ? 1 : 0);
          if (oppElim === undefined) {
            otherOpponentsPool += oppUnknownCards;
          } else if (oppDraws > 0) {
            otherOpponentsPool += Math.min(oppUnknownCards, oppDraws);
          }
        }
        const poolSize = view.pondCount + targetEligible + otherOpponentsPool;

        if (view.pondCount === 0 && otherOpponentsPool === 0 && targetEligible > 0) {
          // Strict empty-pond endgame deduction gated cleanly by tier (OFF for relaxed!)
          if (memory.difficulty === 'master') {
            hitProb = 0.95;
          } else if (memory.difficulty === 'club') {
            hitProb = 0.74;
          } else {
            hitProb = Math.max(
              0.15,
              Math.min(0.45, hypergeometricHitProb(targetEligible + 5, unknownOfRank, targetEligible)),
            );
          }
        } else {
          if (eliminatedTurn !== undefined && drawsSince > 0) {
            // Softened elimination: target missed before, then drew `drawsSince` card(s) from Pond -> realistic small draw-hit chance
            hitProb = hypergeometricHitProb(
              Math.max(targetEligible, poolSize),
              unknownOfRank,
              targetEligible,
            );
            hitProb = Math.max(0.02, Math.min(0.32, hitProb));
          } else {
            hitProb = hypergeometricHitProb(
              Math.max(targetEligible, poolSize),
              unknownOfRank,
              targetEligible,
            );
          }
          if (
            memory.difficulty !== 'relaxed' &&
            memory.recentTellTurns[target.id] !== undefined &&
            view.turnNumber - memory.recentTellTurns[target.id] <= 2
          ) {
            hitProb = Math.min(0.92, hitProb + 0.06);
          }
          hitProb = Math.max(0.02, Math.min(0.95, hitProb));
        }
        const estPct = Math.round(hitProb * 100);
        if (isClub) {
          reason =
            myCount >= 2
              ? `Completes a Trio of ${getRankPluralLabel(rank)} (${estPct}% est. hit).`
              : `${estPct}% public odds ${target.name} holds ${getRankWithArticle(rank)}.`;
        } else if (myCount >= 3) {
          reason = `Completes a 4-card Book of ${getRankPluralLabel(rank)} (${estPct}% est. hit).`;
        } else if (myCount === 2) {
          reason = `Builds toward a 4-card Book of ${getRankPluralLabel(rank)} — you already hold two (${estPct}% est. hit).`;
        } else {
          reason = `${estPct}% public odds ${target.name} holds ${getRankWithArticle(rank)}.`;
        }
      }

      const cardPt = getCardPointValue(rank);
      const isKnownTargetHold = Boolean(memory.certainRanks[target.id]?.[rank]);
      const targetLikelyHoldsPair = isKnownTargetHold && unknownOfRank >= 2;
      let hitGain: number;
      if (isClub) {
        if (myCount >= 2) {
          // Completing a Trio immediately scores 3*cardPt + Trio bonus + extra tempo turn!
          hitGain = cardPt * 3 + 36 + (view.myHand.length === 2 ? 18 : 0);
        } else if (isKnownTargetHold) {
          // Stealing a publicly known holding denies rival Trio + grants another turn + builds our pair!
          hitGain = cardPt * 1.45 + 16 + (targetLikelyHoldsPair ? cardPt * 1.35 + 12 : 0);
        } else {
          // Blind single-card fishing scores 0 immediate points (only forms a 2-card pair)
          hitGain = cardPt * 0.72 + 7.5;
        }
      } else {
        hitGain = myCount === 3 ? 32 : myCount === 2 ? 16 : targetLikelyHoldsPair ? 14 : 6;
      }

      // Mild tie-breaker penalty if leaking a pair on a cold blind shot (stronger for stubborn pair-hoarders like Bramwell)
      const pairLeakCutoff = profile && profile.pairStubbornness >= 0.75 ? 0.28 : 0.16;
      const pairLeakCost = profile && profile.pairStubbornness >= 0.75 ? 2.6 : 1.0;
      const infoLeakPenalty =
        memory.difficulty !== 'relaxed' && myCount >= 2 && hitProb < pairLeakCutoff
          ? pairLeakCost
          : 0;

      const pondWishEv = view.pondCount > 0 ? (1 / Math.max(1, view.pondCount)) * 10 : 0;
      let expectedPoints = hitProb * hitGain + (1 - hitProb) * pondWishEv - infoLeakPenalty;

      // Short-term negative memory realism: whenever `target` recently denied `rank` ("Go Fish")
      // OR handed over ALL copies of `rank` on an `ask_hit` (whether asked by ME or ANY other seat!),
      // penalize re-asking heavily until `target` has drawn fresh cards from the Pond.
      if (!isKnownTargetHold && eliminatedTurn !== undefined) {
        if (drawsSince === 0) {
          expectedPoints -= memory.difficulty === 'relaxed' ? 24 : 58;
        } else if (drawsSince === 1 && memory.difficulty !== 'relaxed') {
          expectedPoints -= 18;
        } else if (drawsSince === 2 && memory.difficulty !== 'relaxed') {
          expectedPoints -= 8;
        }
      }

      // Human-realism anti-nag lock: never re-ask the exact same (target, rank) right after missing OR emptying
      // when holding other choices, unless that target publicly revealed holding `rank` or drew >= 3 cards since our ask!
      if (!isKnownTargetHold && (myRanks.length > 1 || opponents.length > 1)) {
        let recentOwnAsk: (typeof lastThreeOwnAsks)[number] | undefined;
        for (let idx = lastThreeOwnAsks.length - 1; idx >= 0; idx -= 1) {
          const ev = lastThreeOwnAsks[idx];
          if (
            (ev.kind === 'ask_miss' || ev.kind === 'ask_hit') &&
            ev.targetId === target.id &&
            ev.rank === rank
          ) {
            recentOwnAsk = ev;
            break;
          }
        }
        if (recentOwnAsk) {
          let targetRevealedAfter = false;
          let historyDrawsAfter = 0;
          for (let hIdx = view.recentHistory.length - 1; hIdx >= 0; hIdx -= 1) {
            const ev = view.recentHistory[hIdx];
            if (ev.seq <= recentOwnAsk.seq) break;
            if (
              ev.actorId === target.id &&
              ev.rank === rank &&
              (ev.kind === 'ask_hit' || ev.kind === 'ask_miss' || ev.kind === 'fished_wish')
            ) {
              targetRevealedAfter = true;
              break;
            }
            if (ev.actorId === target.id && (ev.kind === 'fish_draw' || ev.kind === 'refill')) {
              historyDrawsAfter += Math.max(1, ev.cardsCount ?? 1);
            }
          }
          if (!targetRevealedAfter) {
            const memDraws = memory.drawsSinceElimination?.[target.id]?.[rank];
            const drawsSinceAsk =
              memDraws !== undefined ? Math.max(memDraws, historyDrawsAfter) : historyDrawsAfter;
            if (drawsSinceAsk < 3) {
              expectedPoints -= drawsSinceAsk === 0 ? 45 : 32;
            }
          }
        }
      }

      // Distinct human personality habits & blindspots (only when mascotId is set; human Coach Hints stay pure EV)
      if (profile) {
        if (profile.id === 'vesper' && opponents.length > 1 && target.score === leaderScore) {
          expectedPoints += 2.8;
        }
        if (profile.faceCardAttachment >= 0.7 && isRoyaltyRank(rank)) {
          expectedPoints += 2.3;
        }
        if (profile.id === 'pip' && myCount >= 2) {
          expectedPoints += 2.2;
        }
        if (recentStealerId === target.id && hitProb >= 0.12) {
          expectedPoints += 3.5 * profile.grudgeFactor;
        }
        if (
          profile.openingTimidityTurns > 0 &&
          view.turnNumber <= profile.openingTimidityTurns &&
          opponents.length > 1 &&
          target.isHuman &&
          !(myCount >= 2 && hitProb >= 0.75)
        ) {
          expectedPoints -= 2.8;
        }
      }

      const hookDelta = isClub ? hitProb * 20 - (1 - hitProb) * 20 : 0;
      const hookExpectedPoints = expectedPoints + hookDelta;

      let baseThreshold = 0.78;
      if (memory.difficulty === 'master') baseThreshold = 0.68;
      else if (memory.difficulty === 'club') baseThreshold = 0.78;
      else baseThreshold = 0.99;

      const mascotBias = myMascot?.hookThresholdBias ?? 0;
      const appetiteShift = profile ? (0.5 - profile.gambleAppetite) * 0.11 : 0;
      // Pillar 2 Living Rival Psychology: tilted rivals fire Hook x2 more recklessly (-0.14 threshold);
      // ice_cold rivals lock down trap discipline (+0.12 threshold)!
      const temperamentShift =
        temperament === 'tilted' ? -0.14 : temperament === 'ice_cold' ? 0.12 : 0;
      const minClamp = memory.difficulty === 'master' ? 0.50 : 0.56;
      const maxClamp = memory.difficulty === 'master' ? 0.90 : 0.94;
      const shouldCallHook =
        isClub &&
        memory.difficulty !== 'relaxed' &&
        hitProb >=
          Math.max(
            minClamp,
            Math.min(maxClamp, baseThreshold + mascotBias + appetiteShift + temperamentShift),
          );

      candidates.push({
        targetId: target.id,
        targetName: target.name,
        rank,
        hitProb,
        expectedPoints,
        hookExpectedPoints,
        shouldCallHook,
        reason,
      });
    }
  }

  candidates.sort((a, b) => {
    const aBest = Math.max(a.expectedPoints, a.shouldCallHook ? a.hookExpectedPoints : -999);
    const bBest = Math.max(b.expectedPoints, b.shouldCallHook ? b.hookExpectedPoints : -999);
    if (Math.abs(bBest - aBest) > 0.001) return bBest - aBest;
    return b.hitProb - a.hitProb;
  });

  return candidates;
}

/**
 * Selects a legal GoFishAction for the CPU strictly from CpuPublicView + CpuMemory.
 */
export function chooseCpuAction(
  view: CpuPublicView,
  memory: CpuMemory,
  rng: SeededRng,
  temperament: RivalTemperamentState = 'calm',
): GoFishAction {
  if (view.phase === 'awaiting_pond_tap') {
    return { type: 'DRAW_POND', actorId: view.myPlayerId };
  }

  const candidates = evaluatePublicAskCandidates(view, memory, temperament);

  // Check Cap 4th opportunity in Club Rules (mandatory fallback if no valid ASK target exists!)
  const capableRanks = getCapableRanksFromPublicView(view);
  if (capableRanks.length > 0) {
    const takeCap =
      candidates.length === 0 || memory.difficulty !== 'relaxed' || rng.next() < 0.7;
    if (takeCap) {
      // Pick highest value cap
      const bestCapRank = [...capableRanks].sort(
        (a, b) => getCardPointValue(b) - getCardPointValue(a),
      )[0];
      return {
        type: 'CAP_FOURTH',
        actorId: view.myPlayerId,
        rank: bestCapRank,
      };
    }
  }

  if (candidates.length === 0) {
    // Check for held 4-of-a-kind BEFORE Pond fallback so awaiting_ask never throws on an illegal DRAW_POND!
    if (view.myHand.length >= 4) {
      const rankCounts = new Map<Rank, number>();
      for (const c of view.myHand) {
        rankCounts.set(c.rank, (rankCounts.get(c.rank) ?? 0) + 1);
      }
      const quadEntry = Array.from(rankCounts.entries()).find(([, cnt]) => cnt >= 4);
      if (quadEntry) {
        return {
          type: 'SLAM_MELD',
          actorId: view.myPlayerId,
          rank: quadEntry[0],
        };
      }
    }
    if (view.pondCount > 0) {
      return { type: 'DRAW_POND', actorId: view.myPlayerId };
    }
    const fallbackTarget = view.players.find((p) => p.id !== view.myPlayerId && p.handCount > 0);
    if (fallbackTarget && view.myHand.length > 0) {
      const rankCounts = new Map<Rank, number>();
      for (const c of view.myHand) {
        rankCounts.set(c.rank, (rankCounts.get(c.rank) ?? 0) + 1);
      }
      const legalCard = view.myHand.find((c) => (rankCounts.get(c.rank) ?? 0) < 4);
      if (!legalCard) {
        return {
          type: 'SLAM_MELD',
          actorId: view.myPlayerId,
          rank: view.myHand[0].rank,
        };
      }
      return {
        type: 'ASK',
        actorId: view.myPlayerId,
        targetId: fallbackTarget.id,
        rank: legalCard.rank,
        callHook: false,
      };
    }
    return { type: 'DRAW_POND', actorId: view.myPlayerId };
  }

  const me = view.players.find((p) => p.id === view.myPlayerId);
  const profile = getPersonalityProfile(me?.mascotId);

  const isZeroDrawEliminated = (cand: AskCandidate): boolean => {
    if (memory.certainRanks[cand.targetId]?.[cand.rank]) return false;
    const elimTurn = memory.eliminatedRanks[cand.targetId]?.[cand.rank];
    if (elimTurn === undefined) return false;
    const rawDraws = memory.drawsSinceElimination?.[cand.targetId]?.[cand.rank];
    const drawsSince = rawDraws !== undefined ? rawDraws : elimTurn < 0 ? 1 : 0;
    return drawsSince === 0;
  };

  let chosen = candidates[0];
  if (memory.difficulty === 'relaxed' && candidates.length > 1) {
    const pool = candidates.slice(0, Math.min(4, candidates.length));
    chosen = pool[rng.nextInt(pool.length)];
  } else if (memory.difficulty === 'club' && candidates.length > 1) {
    // NEVER allow Club variance or Vesper's early deceptive probe to switch from a non-eliminated
    // candidates[0] onto a freshly emptied/denied (drawsSince === 0) candidates[1]!
    const canConsiderSecond =
      isZeroDrawEliminated(candidates[0]) || !isZeroDrawEliminated(candidates[1]);
    if (canConsiderSecond) {
      const spread = Math.abs(candidates[0].expectedPoints - candidates[1].expectedPoints);
      const varyChance =
        profile?.id === 'mochi'
          ? 0.12
          : profile?.id === 'barnaby'
            ? 0.11
            : profile?.id === 'rocco'
              ? 0.09
              : profile?.id === 'clover'
                ? 0.08
                : profile?.id === 'bramwell' || profile?.id === 'vesper'
                  ? 0.02
                  : 0.04;
      const maxSpread = profile?.id === 'mochi' || profile?.id === 'barnaby' ? 2.4 : 1.5;
      if (spread < maxSpread && rng.next() < varyChance) {
        chosen = candidates[1];
      } else if (
        profile?.id === 'vesper' &&
        view.turnNumber <= 5 &&
        view.pondCount > 12 &&
        candidates[0].expectedPoints < 20 &&
        candidates[1].hitProb >= 0.15 &&
        rng.next() < 0.07
      ) {
        // Vesper occasionally floats an early deceptive probe when no Trio kill-shot is on the board
        chosen = candidates[1];
      }
    }
  }

  return {
    type: 'ASK',
    actorId: view.myPlayerId,
    targetId: chosen.targetId,
    rank: chosen.rank,
    callHook: chosen.shouldCallHook,
  };
}

/**
 * Computes a live MoveHint for the human player using the Master public-info solver.
 */
export function computeMoveHint(state: GameState, playerId: string = 'human'): MoveHint {
  const view = toCpuPublicView(state, playerId);
  const masterMem = updateCpuMemory(
    createCpuMemory(playerId, 'master', state.handNumber),
    view,
  );

  // Check Cap 4th first in Club Rules
  const capable = getCapableRanks(state, playerId);
  const askCandidates = evaluatePublicAskCandidates(view, masterMem);

  if (capable.length > 0) {
    const bestCapRank = [...capable].sort(
      (a, b) => getCardPointValue(b) - getCardPointValue(a),
    )[0];
    const capPts = getCardPointValue(bestCapRank) + 15;
    return {
      recommendedAction: {
        type: 'CAP_FOURTH',
        actorId: playerId,
        rank: bestCapRank,
      },
      estimatedHitProb: 1,
      expectedPoints: capPts,
      reason: `Lock your 4th ${getRankShortLabel(bestCapRank)} onto the table Trio for a guaranteed +${capPts} pts!`,
      alternatives: askCandidates.slice(0, 3).map((c) => ({
        rank: c.rank,
        targetId: c.targetId,
        estimatedHitProb: c.hitProb,
        expectedPoints: Number(c.expectedPoints.toFixed(1)),
      })),
    };
  }

  const top = askCandidates[0];
  if (!top) {
    return {
      recommendedAction: {
        type: 'DRAW_POND',
        actorId: playerId,
      },
      estimatedHitProb: 0,
      expectedPoints: 0,
      reason: 'Tap the Pond to draw a card.',
      alternatives: [],
    };
  }

  const hookRecommended = top.shouldCallHook;
  const bestEv = hookRecommended ? top.hookExpectedPoints : top.expectedPoints;
  const hookSuffix = hookRecommended ? ' + Call the Hook for +20 pts!' : '';

  return {
    recommendedAction: {
      type: 'ASK',
      actorId: playerId,
      targetId: top.targetId,
      rank: top.rank,
      callHook: hookRecommended,
    },
    estimatedHitProb: Number(top.hitProb.toFixed(2)),
    expectedPoints: Number(bestEv.toFixed(1)),
    reason: `Ask ${top.targetName} for ${getRankPluralLabel(top.rank)}${hookSuffix} — ${top.reason}`,
    alternatives: askCandidates.slice(1, 4).map((c) => ({
      rank: c.rank,
      targetId: c.targetId,
      estimatedHitProb: Number(c.hitProb.toFixed(2)),
      expectedPoints: Number(c.expectedPoints.toFixed(1)),
    })),
  };
}

/**
 * Rebuilds public-info memory for a given player up to `state.history` at a specified difficulty tier.
 */
export function buildPublicMemoryForState(
  state: GameState,
  playerId: string,
  difficulty: DifficultyTier = state.config.difficulty,
): CpuMemory {
  const view = toCpuPublicView(state, playerId);
  return updateCpuMemory(createCpuMemory(playerId, difficulty, state.handNumber), view);
}

/**
 * Rebuilds Master public-info memory for a given player up to `state.history` for move grading.
 */
export function buildMasterPublicMemoryForState(state: GameState, playerId: string): CpuMemory {
  return buildPublicMemoryForState(state, playerId, 'master');
}

/**
 * Helper to expose remaining melded count per rank for UI / analysis.
 */
export function countMeldedCardsByRank(melds: readonly Meld[]): Record<Rank, number> {
  const counts: Record<Rank, number> = {
    2: 0,
    3: 0,
    4: 0,
    5: 0,
    6: 0,
    7: 0,
    8: 0,
    9: 0,
    10: 0,
    11: 0,
    12: 0,
    13: 0,
    14: 0,
  };
  for (const m of melds) {
    counts[m.rank] += m.cards.length;
  }
  return counts;
}
