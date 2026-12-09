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
      return { windowTurns: 3, forgetProb: 0.35 };
    case 'club':
      // Sharp, genuinely competitive club rival: crisp 7-turn public memory with zero sloppy forgetting
      return { windowTurns: 7, forgetProb: 0 };
    case 'master':
    default:
      return { windowTurns: 9999, forgetProb: 0 };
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
      ? Math.max(5, memProfile.clubMemoryWindow)
      : baseMemParams.windowTurns;
  const forgetProb =
    next.difficulty === 'club' && memProfile
      ? Math.min(0.06, memProfile.clubForgetProb)
      : baseMemParams.forgetProb;

  for (const ev of view.recentHistory) {
    if (ev.seq <= next.lastSeenSeq) continue;
    next.lastSeenSeq = ev.seq;

    const shouldForget = rng ? rng.next() < forgetProb : false;

    if (ev.kind === 'ask_hit' && ev.rank && ev.targetId) {
      if (!shouldForget) {
        next.certainRanks[ev.actorId] ??= {};
        next.certainRanks[ev.actorId][ev.rank] = {
          rank: ev.rank,
          turnObserved: ev.turnNumber,
          confidence: 0.95,
        };
        if (next.eliminatedRanks[ev.actorId]) {
          delete next.eliminatedRanks[ev.actorId][ev.rank];
        }
        if (next.drawsSinceElimination?.[ev.actorId]) {
          delete next.drawsSinceElimination[ev.actorId][ev.rank];
        }
        next.eliminatedRanks[ev.targetId] ??= {};
        next.eliminatedRanks[ev.targetId][ev.rank] = ev.turnNumber;
        next.drawsSinceElimination ??= {};
        next.drawsSinceElimination[ev.targetId] ??= {};
        next.drawsSinceElimination[ev.targetId][ev.rank] = 0;
        if (next.certainRanks[ev.targetId]) {
          delete next.certainRanks[ev.targetId][ev.rank];
        }
      }
    } else if (ev.kind === 'ask_miss' && ev.rank && ev.targetId) {
      if (!shouldForget) {
        next.certainRanks[ev.actorId] ??= {};
        next.certainRanks[ev.actorId][ev.rank] = {
          rank: ev.rank,
          turnObserved: ev.turnNumber,
          confidence: 0.92,
        };
        if (next.eliminatedRanks[ev.actorId]) {
          delete next.eliminatedRanks[ev.actorId][ev.rank];
        }
        if (next.drawsSinceElimination?.[ev.actorId]) {
          delete next.drawsSinceElimination[ev.actorId][ev.rank];
        }
        next.eliminatedRanks[ev.targetId] ??= {};
        next.eliminatedRanks[ev.targetId][ev.rank] = ev.turnNumber;
        next.drawsSinceElimination ??= {};
        next.drawsSinceElimination[ev.targetId] ??= {};
        next.drawsSinceElimination[ev.targetId][ev.rank] = 0;
        if (next.certainRanks[ev.targetId]) {
          delete next.certainRanks[ev.targetId][ev.rank];
        }
      }
    } else if (ev.kind === 'fish_draw' || ev.kind === 'refill') {
      // Keep positive turnObserved intact so cutoffTurn pruning NEVER deletes recent eliminations!
      // Instead, track exact hidden cards drawn since elimination in drawsSinceElimination.
      const elimMap = next.eliminatedRanks[ev.actorId];
      if (elimMap) {
        const drawnCnt = Math.max(1, ev.cardsCount ?? 1);
        if (ev.kind === 'refill' && drawnCnt >= 4) {
          next.eliminatedRanks[ev.actorId] = {};
          if (next.drawsSinceElimination) {
            next.drawsSinceElimination[ev.actorId] = {};
          }
        } else {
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
      }
    } else if (ev.kind === 'fished_wish' && ev.rank) {
      if (!shouldForget) {
        next.certainRanks[ev.actorId] ??= {};
        next.certainRanks[ev.actorId][ev.rank] = {
          rank: ev.rank,
          turnObserved: ev.turnNumber,
          confidence: 0.98,
        };
      }
    } else if (ev.kind === 'trio_meld' || ev.kind === 'book_meld' || ev.kind === 'cap_fourth') {
      if (ev.rank) {
        for (const pid of Object.keys(next.certainRanks)) {
          delete next.certainRanks[pid]?.[ev.rank];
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
  for (const pid of Object.keys(next.eliminatedRanks)) {
    const map = next.eliminatedRanks[pid];
    for (const rankKey of Object.keys(map)) {
      const r = Number(rankKey) as Rank;
      const turn = map[r];
      if (turn === undefined || Math.abs(turn) < cutoffTurn) {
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
    const unknownOfRank = Math.max(0, 4 - myCount - meldedCount);

    for (const target of opponents) {
      let hitProb = 0;
      let reason = '';

      if (unknownOfRank === 0) {
        hitProb = 0;
        reason = `All 4 ${getRankPluralLabel(rank)} are already accounted for.`;
      } else {
        const certain = memory.certainRanks[target.id]?.[rank];
        const eliminatedTurn = memory.eliminatedRanks[target.id]?.[rank];
        const rawDrawsSince = memory.drawsSinceElimination?.[target.id]?.[rank];
        const drawsSince =
          rawDrawsSince !== undefined
            ? rawDrawsSince
            : eliminatedTurn !== undefined && eliminatedTurn < 0
              ? 1
              : 0;

        if (certain && memory.difficulty !== 'relaxed') {
          hitProb = Math.min(0.98, 0.80 + 0.18 * certain.confidence);
          reason = `${target.name} recently revealed holding ${getRankPluralLabel(rank)}.`;
        } else if (certain && memory.difficulty === 'relaxed') {
          hitProb = 0.74;
          reason = `${target.name} recently asked for ${getRankPluralLabel(rank)}.`;
        } else if (eliminatedTurn !== undefined && drawsSince === 0) {
          // Strict elimination: target had zero of this rank and has NOT drawn from the Pond since!
          hitProb = 0.01;
          reason = `${target.name} just confirmed holding zero ${getRankPluralLabel(rank)}.`;
        } else {
          // Exact hypergeometric over Pond + non-strictly-eliminated opponent hands
          let poolSize = view.pondCount;
          for (const opp of opponents) {
            const oppElim = memory.eliminatedRanks[opp.id]?.[rank];
            const oppDraws =
              memory.drawsSinceElimination?.[opp.id]?.[rank] ??
              (oppElim !== undefined && oppElim < 0 ? 1 : 0);
            if (oppElim === undefined) {
              poolSize += opp.handCount;
            } else if (oppDraws > 0) {
              poolSize += Math.min(opp.handCount, oppDraws);
            }
          }
          if (eliminatedTurn !== undefined && drawsSince > 0) {
            // Softened elimination: target missed before, then drew `drawsSince` card(s) from Pond -> realistic small draw-hit chance
            hitProb = hypergeometricHitProb(
              Math.max(drawsSince, poolSize),
              unknownOfRank,
              Math.min(target.handCount, drawsSince),
            );
            hitProb = Math.max(0.02, Math.min(0.32, hitProb));
          } else {
            hitProb = hypergeometricHitProb(
              Math.max(target.handCount, poolSize),
              unknownOfRank,
              target.handCount,
            );
          }
          // Exact full-certainty endgame deduction when Pond is empty and only this opponent can hold the unknown card(s)!
          if (view.pondCount === 0 && poolSize <= target.handCount && unknownOfRank > 0) {
            hitProb = 0.99;
          } else if (
            memory.difficulty !== 'relaxed' &&
            memory.recentTellTurns[target.id] !== undefined &&
            view.turnNumber - memory.recentTellTurns[target.id] <= 2
          ) {
            hitProb = Math.min(0.92, hitProb + 0.06);
          }
          hitProb = Math.max(0.02, Math.min(0.99, hitProb));
          reason =
            myCount >= 2
              ? `Completes a ${isClub ? 'Trio' : 'pair'} of ${getRankPluralLabel(rank)} (${Math.round(hitProb * 100)}% est. hit).`
              : `${Math.round(hitProb * 100)}% public odds ${target.name} holds ${getRankWithArticle(rank)}.`;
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

      // Human-realism anti-nag lock: never re-ask the exact same (target, rank) right after missing when holding other choices,
      // unless that target publicly revealed holding `rank` since our miss!
      if (!isKnownTargetHold && (myRanks.length > 1 || opponents.length > 1)) {
        const recentOwnMiss = lastThreeOwnAsks.find(
          (ev) => ev.kind === 'ask_miss' && ev.targetId === target.id && ev.rank === rank,
        );
        if (recentOwnMiss) {
          const drawsSinceMiss = memory.drawsSinceElimination?.[target.id]?.[rank] ?? 0;
          if (drawsSinceMiss < 3) {
            expectedPoints -= drawsSinceMiss === 0 ? 45 : 32;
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

      let baseThreshold = 0.59;
      if (memory.difficulty === 'master') baseThreshold = 0.55;
      else if (memory.difficulty === 'club') baseThreshold = 0.59;
      else baseThreshold = 0.99;

      const mascotBias = myMascot?.hookThresholdBias ?? 0;
      const appetiteShift = profile ? (0.5 - profile.gambleAppetite) * 0.11 : 0;
      const shouldCallHook =
        isClub &&
        memory.difficulty !== 'relaxed' &&
        hitProb >= Math.max(0.51, Math.min(0.76, baseThreshold + mascotBias + appetiteShift));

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
): GoFishAction {
  if (view.phase === 'awaiting_pond_tap') {
    return { type: 'DRAW_POND', actorId: view.myPlayerId };
  }

  const candidates = evaluatePublicAskCandidates(view, memory);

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
    if (view.pondCount > 0) {
      return { type: 'DRAW_POND', actorId: view.myPlayerId };
    }
    const fallbackTarget = view.players.find((p) => p.id !== view.myPlayerId);
    const fallbackRank = view.myHand[0]?.rank ?? 14;
    return {
      type: 'ASK',
      actorId: view.myPlayerId,
      targetId: fallbackTarget?.id ?? 'human',
      rank: fallbackRank,
      callHook: false,
    };
  }

  const me = view.players.find((p) => p.id === view.myPlayerId);
  const profile = getPersonalityProfile(me?.mascotId);

  let chosen = candidates[0];
  if (memory.difficulty === 'relaxed' && candidates.length > 1) {
    const pool = candidates.slice(0, Math.min(3, candidates.length));
    chosen = pool[rng.nextInt(pool.length)];
  } else if (memory.difficulty === 'club' && candidates.length > 1) {
    const spread = Math.abs(candidates[0].expectedPoints - candidates[1].expectedPoints);
    const varyChance = profile?.id === 'mochi' ? 0.12 : profile?.id === 'rocco' ? 0.09 : 0.04;
    const maxSpread = profile?.id === 'mochi' ? 2.4 : 1.5;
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
 * Rebuilds Master public-info memory for a given player up to `state.history` for move grading.
 */
export function buildMasterPublicMemoryForState(state: GameState, playerId: string): CpuMemory {
  const view = toCpuPublicView(state, playerId);
  return updateCpuMemory(createCpuMemory(playerId, 'master', state.handNumber), view);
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
