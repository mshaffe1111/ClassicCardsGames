import { getRankPluralLabel } from '../../core/catalog';
import type {
  DecisionGrade,
  GameState,
  GoFishAction,
  PostHandAnalysis,
  Rank,
} from '../../core/types';
import {
  buildPublicMemoryForState,
  evaluatePublicAskCandidates,
  toCpuPublicView,
} from './ai';

/**
 * Grades a human ASK action against the public-info solver calibrated to the table's difficulty tier.
 */
export function gradeHumanAskDecision(
  stateBeforeAsk: GameState,
  action: GoFishAction,
): DecisionGrade {
  const difficulty = stateBeforeAsk.config.difficulty;
  const view = toCpuPublicView(stateBeforeAsk, action.actorId);
  const memory = buildPublicMemoryForState(stateBeforeAsk, action.actorId, difficulty);
  const candidates = evaluatePublicAskCandidates(view, memory);

  const chosen = candidates.find(
    (c) => c.targetId === action.targetId && c.rank === action.rank,
  );
  const optimal = candidates[0];

  const isClub = stateBeforeAsk.config.rulePreset === 'club';
  const chosenEvRaw = chosen
    ? isClub && action.callHook
      ? chosen.hookExpectedPoints
      : chosen.expectedPoints
    : 0;
  const optimalEvRaw = optimal
    ? isClub && optimal.shouldCallHook
      ? optimal.hookExpectedPoints
      : optimal.expectedPoints
    : chosenEvRaw;

  const chosenEv = Number(chosenEvRaw.toFixed(2));
  const optimalEv = Number(optimalEvRaw.toFixed(2));
  const wasOptimal = chosenEv >= optimalEv - 0.5;

  const optimalAction: GoFishAction = optimal
    ? {
        type: 'ASK',
        actorId: action.actorId,
        targetId: optimal.targetId,
        rank: optimal.rank,
        callHook: isClub ? optimal.shouldCallHook : false,
      }
    : { ...action };

  const chosenLabel = action.rank ? getRankPluralLabel(action.rank) : '?';
  const optimalLabel = optimal ? getRankPluralLabel(optimal.rank) : chosenLabel;
  const sameAskTargetAndRank =
    Boolean(chosen && optimal) &&
    chosen!.targetId === optimal!.targetId &&
    chosen!.rank === optimal!.rank;
  let note: string;
  if (wasOptimal) {
    note = `Sharp read! Asking ${chosen?.targetName ?? 'rival'} for ${chosenLabel}${
      isClub && action.callHook ? ' with Hook ×2' : ''
    } was the top table play.`;
  } else if (sameAskTargetAndRank) {
    if (isClub && action.callHook && !optimal?.shouldCallHook) {
      note = `Right ask (${chosenLabel}) — skipping Hook ×2 here avoids the -20 miss risk.`;
    } else if (isClub && !action.callHook && optimal?.shouldCallHook) {
      note = `Right ask (${chosenLabel}) — arming Hook ×2 had strong +20 upside here!`;
    } else {
      note = `Right ask (${chosenLabel}) — table odds were close on this read.`;
    }
  } else {
    note = `Stronger odds asking ${optimal?.targetName ?? 'rival'} for ${optimalLabel}${
      isClub && optimal?.shouldCallHook ? ' with Hook ×2' : ''
    }.`;
  }

  return {
    turnNumber: stateBeforeAsk.turnNumber,
    chosenAction: { ...action },
    optimalAction,
    chosenEv,
    optimalEv,
    chosenHitProb: Number((chosen?.hitProb ?? 0.3).toFixed(3)),
    wasOptimal,
    note,
  };
}

function determineWinnerId(state: GameState): string {
  const isClub = state.config.rulePreset === 'club';
  if (state.phase === 'match_over') {
    const sorted = [...state.players].sort((a, b) =>
      isClub
        ? b.score - a.score || b.meldsCount + b.capsCount - (a.meldsCount + a.capsCount)
        : b.meldsCount - a.meldsCount || b.score - a.score,
    );
    return sorted[0]?.id ?? 'human';
  }

  const handEarned = new Map<string, number>();
  for (const p of state.players) handEarned.set(p.id, 0);

  for (const ev of state.history) {
    if (ev.kind === 'hook_loss' && ev.targetId) {
      handEarned.set(ev.targetId, (handEarned.get(ev.targetId) ?? 0) + ev.pointsDelta);
    } else if (ev.pointsDelta > 0) {
      handEarned.set(ev.actorId, (handEarned.get(ev.actorId) ?? 0) + ev.pointsDelta);
    }
  }

  const sorted = [...state.players].sort((a, b) => {
    const diff = (handEarned.get(b.id) ?? 0) - (handEarned.get(a.id) ?? 0);
    if (diff !== 0) return diff;
    return isClub ? b.score - a.score : b.meldsCount - a.meldsCount;
  });

  return sorted[0]?.id ?? 'human';
}

/**
 * Generates PostHandAnalysis for the completed (or current) hand, including deterministic luckIndex.
 */
export function analyzeHand(state: GameState, humanId: string = 'human'): PostHandAnalysis {
  const grades = state.decisionGrades;
  const totalDecisions = grades.length;
  const optimalCount = grades.filter((g) => g.wasOptimal).length;
  const decisionAccuracyPct =
    totalDecisions > 0 ? Math.round((optimalCount / totalDecisions) * 100) : 0;

  let bestMove = grades[0];
  let biggestMiss: DecisionGrade | undefined;

  for (const g of grades) {
    if (!bestMove) {
      bestMove = g;
    } else if (g.wasOptimal && (!bestMove.wasOptimal || g.chosenEv > bestMove.chosenEv)) {
      bestMove = g;
    } else if (!bestMove.wasOptimal && g.chosenEv > bestMove.chosenEv) {
      bestMove = g;
    }

    if (!g.wasOptimal) {
      const gap = g.optimalEv - g.chosenEv;
      const curGap = biggestMiss ? biggestMiss.optimalEv - biggestMiss.chosenEv : -1;
      if (gap > curGap) {
        biggestMiss = g;
      }
    }
  }

  let attempted = 0;
  let won = 0;
  let netPoints = 0;
  let humanAskHits = 0;
  let humanPondDraws = 0;
  let humanWishDraws = 0;
  let humanPondMeldCompletes = 0;
  let humanHooksWonByOpponentMiss = 0;

  for (let i = 0; i < state.history.length; i += 1) {
    const ev = state.history[i];
    if (ev.kind === 'ask_hit' && ev.actorId === humanId) {
      humanAskHits += 1;
    }
    if (ev.kind === 'fish_draw' && ev.actorId === humanId) {
      humanPondDraws += 1;
    }
    if (ev.kind === 'hook_win' && ev.actorId === humanId) {
      attempted += 1;
      won += 1;
      netPoints += 20;
    } else if (ev.kind === 'hook_loss' && ev.actorId === humanId) {
      attempted += 1;
      netPoints -= 20;
    } else if (ev.kind === 'hook_loss' && ev.targetId === humanId) {
      humanHooksWonByOpponentMiss += 1;
      netPoints += 20;
    }

    if (ev.kind === 'fished_wish' && ev.actorId === humanId) {
      humanWishDraws += 1;
    }

    if (
      (ev.kind === 'trio_meld' || ev.kind === 'book_meld') &&
      ev.actorId === humanId &&
      i > 0
    ) {
      const prev = state.history[i - 1];
      if (
        prev.actorId === humanId &&
        (prev.kind === 'fish_draw' || prev.kind === 'fished_wish' || prev.kind === 'refill')
      ) {
        humanPondMeldCompletes += 1;
      }
    }
  }

  // Initial pairs/trios in dealt human hand from frame 0 ('deal')
  let initialHumanPairsOrTrios = 0;
  const dealFrame = state.replayFrames[0];
  const dealtHand = dealFrame?.handsByPlayer[humanId] ?? [];
  const dealtCounts = new Map<Rank, number>();
  for (const c of dealtHand) {
    dealtCounts.set(c.rank, (dealtCounts.get(c.rank) ?? 0) + 1);
  }
  for (const count of dealtCounts.values()) {
    if (count >= 2) initialHumanPairsOrTrios += 1;
  }

  const expectedInitialPairs = dealtHand.length >= 7 ? 0.85 : 0.45;
  const startingPairBonus = (initialHumanPairsOrTrios - expectedInitialPairs) * 12;
  const expectedAskHits = grades.reduce((sum, g) => sum + (g.chosenHitProb ?? 0.34), 0);
  const askHitDelta = (humanAskHits - expectedAskHits) * 24;
  const pondHitDelta = humanWishDraws * 32 + humanPondMeldCompletes * 18 - humanPondDraws * 3.5;
  const opponentMissFeed = humanHooksWonByOpponentMiss * 12;
  const luckIndex =
    totalDecisions === 0
      ? 0
      : Math.max(
          -100,
          Math.min(
            100,
            Math.round(startingPairBonus + askHitDelta + pondHitDelta + opponentMissFeed),
          ),
        );

  return {
    handNumber: state.handNumber,
    winnerId: determineWinnerId(state),
    decisionAccuracyPct,
    optimalCount,
    totalDecisions,
    undosUsed: state.undosUsed,
    bestMove,
    biggestMiss,
    hookSummary: {
      attempted,
      won,
      netPoints,
    },
    luckIndex,
    playerBreakdowns: state.players.map((p) => ({
      playerId: p.id,
      name: p.name,
      breakdown: { ...p.breakdown },
    })),
  };
}
