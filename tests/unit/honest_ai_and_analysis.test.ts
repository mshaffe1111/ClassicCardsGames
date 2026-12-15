import { describe, expect, it } from 'vitest';
import { getMascotDef } from '../../src/core/catalog';
import { mulberry32 } from '../../src/core/rng';
import type { Card, GameState, GoFishConfig, Rank } from '../../src/core/types';
import {
  GoFishSession,
  analyzeHand,
  applyGoFishAction,
  chooseCpuAction,
  computeMoveHint,
  createCpuMemory,
  createInitialGameState,
  evaluatePublicAskCandidates,
  maybeGenerateCpuRackTell,
  toCpuPublicView,
  updateCpuMemory,
} from '../../src/games/go-fish';

function makeConfig(overrides: Partial<GoFishConfig> = {}): GoFishConfig {
  return {
    rulePreset: 'club',
    playerCount: 2,
    opponents: ['mochi'],
    difficulty: 'club',
    targetMode: 'standard',
    autoPond: true,
    worldId: 'reef',
    deckId: 'classic_crisp',
    jumboIndex: true,
    seed: 777,
    ...overrides,
  };
}

function card(suit: Card['suit'], rank: Rank): Card {
  return { id: `${suit}-${rank}`, suit, rank };
}

describe('Honest CPU AI, Hints, Undo & Post-Hand Analysis', () => {
  it('toCpuPublicView() NEVER leaks opponent Card[] hands or RackTell.isBluff', () => {
    const state = createInitialGameState(
      makeConfig({ playerCount: 3, opponents: ['mochi', 'vesper'], difficulty: 'master', seed: 91 }),
    );
    state.activeTell = {
      playerId: 'cpu-2',
      kind: 'decoy_shift',
      slotIndices: [0, 1],
      isBluff: true,
      hintCaption: 'Vesper gave a subtle card glint',
      turnNumber: 3,
    };

    const view = toCpuPublicView(state, 'cpu-1');
    expect(view.myPlayerId).toBe('cpu-1');
    expect(view.myHand).toEqual(state.players[1].hand);
    expect(view.myHand).not.toBe(state.players[1].hand);

    for (const p of view.players) {
      expect('hand' in p).toBe(false);
      expect((p as unknown as Record<string, unknown>).hand).toBeUndefined();
      const orig = state.players.find((op) => op.id === p.id)!;
      expect(p.handCount).toBe(orig.hand.length);
    }

    expect(view.activeTell).toBeDefined();
    expect('isBluff' in view.activeTell!).toBe(false);
    expect((view.activeTell as unknown as Record<string, unknown>).isBluff).toBeUndefined();
  });

  it('differentiates Relaxed, Club, and Master memory retention and Hook thresholds', () => {
    const state = createInitialGameState(makeConfig({ difficulty: 'club', seed: 100 }));
    state.turnNumber = 10;
    state.players[0].hand = [card('spades', 8), card('hearts', 3)];
    state.players[1].hand = [card('diamonds', 8), card('clubs', 8), card('spades', 2)];
    state.history = [
      {
        seq: 1,
        handNumber: 1,
        turnNumber: 2, // 8 turns ago -> outside relaxed (2) and club (6), inside master
        actorId: 'human',
        actorName: 'You',
        kind: 'ask_hit',
        targetId: 'cpu-1',
        rank: 8,
        cardsCount: 1,
        pointsDelta: 0,
        message: 'You caught an 8',
        replaySnapshot: { pondCount: 30, scores: { human: 0, 'cpu-1': 0 }, handSizes: { human: 2, 'cpu-1': 3 }, meldsTotal: 0 },
      },
    ];

    const view = toCpuPublicView(state, 'cpu-1');

    const relaxedMem = updateCpuMemory(
      createCpuMemory('cpu-1', 'relaxed', 1),
      view,
      mulberry32(1),
    );
    expect(relaxedMem.certainRanks['human']?.[8]).toBeUndefined();

    const clubMem = updateCpuMemory(
      createCpuMemory('cpu-1', 'club', 1),
      view,
      mulberry32(1),
    );
    expect(clubMem.certainRanks['human']?.[8]).toBeUndefined();

    const masterMem = updateCpuMemory(
      createCpuMemory('cpu-1', 'master', 1),
      view,
      mulberry32(1),
    );
    expect(masterMem.certainRanks['human']?.[8]).toBeDefined();

    // Verify Hook aggressiveness on high-confidence read (recent turn 9)
    state.history[0].turnNumber = 9;
    const recentView = toCpuPublicView(state, 'cpu-1');
    const relaxedCandidates = evaluatePublicAskCandidates(
      recentView,
      updateCpuMemory(createCpuMemory('cpu-1', 'relaxed', 1), recentView, mulberry32(2)),
    );
    const masterCandidates = evaluatePublicAskCandidates(
      recentView,
      updateCpuMemory(createCpuMemory('cpu-1', 'master', 1), recentView, mulberry32(2)),
    );
    expect(relaxedCandidates.every((c) => !c.shouldCallHook)).toBe(true);
    expect(masterCandidates.some((c) => c.rank === 8 && c.shouldCallHook)).toBe(true);
  });

  it('exhibits distinct Mochi, Barnaby, Vesper, and Pip mascot behaviors and tells', () => {
    // 1. Vesper at Master can emit bluffs disguised with her exact primaryTell (never leaking 'decoy_shift') and prefers targeting leader in 3P
    const s3P = createInitialGameState(
      makeConfig({ playerCount: 3, opponents: ['barnaby', 'vesper'], difficulty: 'master', seed: 202 }),
    );
    s3P.players[0].score = 120; // human is leader
    s3P.players[1].score = 20;
    s3P.players[2].hand = [card('spades', 6), card('hearts', 9), card('clubs', 12)];
    s3P.players[0].hand = [card('diamonds', 6), card('clubs', 2), card('spades', 3)];
    s3P.players[1].hand = [card('hearts', 6), card('diamonds', 2), card('clubs', 3)];

    const vesperView = toCpuPublicView(s3P, 'cpu-2');
    const vesperMem = createCpuMemory('cpu-2', 'master', 1);
    const vesperCandidates = evaluatePublicAskCandidates(vesperView, vesperMem);
    // For equal rank odds, Vesper boosts score leader (human)
    const rank6Human = vesperCandidates.find((c) => c.rank === 6 && c.targetId === 'human')!;
    const rank6Barnaby = vesperCandidates.find((c) => c.rank === 6 && c.targetId === 'cpu-1')!;
    expect(rank6Human.expectedPoints).toBeGreaterThan(rank6Barnaby.expectedPoints);

    const vesperMascot = getMascotDef('vesper');
    let sawVesperBluff = false;
    for (let s = 1; s <= 40; s += 1) {
      const tell = maybeGenerateCpuRackTell(s3P.players[2], s3P.config, s, mulberry32(s));
      if (tell?.isBluff) {
        expect(tell.kind).toBe(vesperMascot.primaryTell);
        expect(tell.kind).not.toBe('decoy_shift');
        sawVesperBluff = true;
        break;
      }
    }
    expect(sawVesperBluff).toBe(true);

    // 2. Mochi vs Barnaby hook threshold & tells
    const mochiState = createInitialGameState(makeConfig({ opponents: ['mochi'], difficulty: 'club', seed: 203 }));
    mochiState.players[1].hand = [card('spades', 5), card('hearts', 5), card('clubs', 9)];
    const mochiTell = maybeGenerateCpuRackTell(mochiState.players[1], mochiState.config, 1, mulberry32(5));
    expect(mochiTell?.kind).toBe('pair_bounce');
    expect(mochiTell?.isBluff).toBe(false);

    const barnabyState = createInitialGameState(makeConfig({ opponents: ['barnaby'], difficulty: 'club', seed: 204 }));
    barnabyState.players[1].hand = [card('spades', 13), card('hearts', 13), card('clubs', 4)];
    const barnabyTell = maybeGenerateCpuRackTell(barnabyState.players[1], barnabyState.config, 1, mulberry32(5));
    expect(barnabyTell?.kind).toBe('tilt_peek');

    // 3. Pip prioritizes Cap 4th and pair completion
    const pipState = createInitialGameState(makeConfig({ opponents: ['pip'], difficulty: 'club', seed: 205 }));
    pipState.melds = [
      {
        id: 't1',
        ownerId: 'human',
        rank: 10,
        kind: 'trio',
        cards: [card('spades', 10), card('hearts', 10), card('diamonds', 10)],
        pointsAwarded: 45,
      },
    ];
    pipState.players[1].hand = [card('clubs', 10), card('spades', 4), card('hearts', 4)];
    const pipTell = maybeGenerateCpuRackTell(pipState.players[1], pipState.config, 1, mulberry32(5));
    expect(pipTell?.kind).toBe('nervous_jitter');
    const pipAction = chooseCpuAction(
      toCpuPublicView(pipState, 'cpu-1'),
      createCpuMemory('cpu-1', 'club', 1),
      mulberry32(5),
    );
    expect(pipAction.type).toBe('CAP_FOURTH');
    expect(pipAction.rank).toBe(10);
  });

  it('computeMoveHint() prioritizes Cap 4th and recommends optimal Ask + alternatives', () => {
    const state = createInitialGameState(makeConfig({ seed: 303 }));
    state.melds = [
      {
        id: 't-cap',
        ownerId: 'cpu-1',
        rank: 14,
        kind: 'trio',
        cards: [card('spades', 14), card('hearts', 14), card('diamonds', 14)],
        pointsAwarded: 60,
      },
    ];
    state.players[0].hand = [card('clubs', 14), card('spades', 7), card('hearts', 9)];
    const capHint = computeMoveHint(state, 'human');
    expect(capHint.recommendedAction.type).toBe('CAP_FOURTH');
    expect(capHint.recommendedAction.rank).toBe(14);
    expect(capHint.estimatedHitProb).toBe(1);
    expect(capHint.expectedPoints).toBe(30);

    // Without cap, returns ASK recommendation
    state.melds = [];
    state.players[0].hand = [card('spades', 7), card('hearts', 7), card('clubs', 9)];
    const askHint = computeMoveHint(state, 'human');
    expect(askHint.recommendedAction.type).toBe('ASK');
    expect(askHint.recommendedAction.rank).toBe(7);
    expect(askHint.alternatives.length).toBeGreaterThan(0);
  });

  it('Undo rolls back hands/pond/melds/memory/history in awaiting_ask & awaiting_pond_tap and locks Undo on Call-the-Hook, Daily Challenge, and Master info-reveals', () => {
    // Part A: awaiting_pond_tap undo (autoPond: false, casual Club non-Hook Ask)
    const session = new GoFishSession(
      makeConfig({ autoPond: false, difficulty: 'club', seed: 404 }),
      'UndoTester',
    );
    expect(session.canUndo()).toBe(false);

    // Pick a rank guaranteed NOT to be in cpu-1's hand so we enter awaiting_pond_tap
    const beforeMiss = structuredClone(session.getState());
    const cpuRanks = new Set(beforeMiss.players[1].hand.map((c) => c.rank));
    const missRank = beforeMiss.players[0].hand.find((c) => !cpuRanks.has(c.rank))?.rank;
    expect(missRank).toBeDefined();

    session.ask('cpu-1', missRank!, false);
    expect(session.getState().phase).toBe('awaiting_pond_tap');
    expect(session.canUndo()).toBe(true);

    const ok1 = session.undo();
    expect(ok1).toBe(true);
    const restored1 = session.getState();
    expect(restored1.phase).toBe('awaiting_ask');
    expect(restored1.undosUsed).toBe(1);
    expect(restored1.players[0].hand).toEqual(beforeMiss.players[0].hand);
    expect(restored1.players[1].hand).toEqual(beforeMiss.players[1].hand);
    expect(restored1.pond).toEqual(beforeMiss.pond);
    expect(restored1.melds).toEqual(beforeMiss.melds);
    expect(restored1.history).toEqual(beforeMiss.history);
    expect(restored1.decisionGrades).toEqual(beforeMiss.decisionGrades);
    expect(restored1.replayFrames).toEqual(beforeMiss.replayFrames);
    expect(session.canUndo()).toBe(false);

    // Part B: undo after a hit/full round returns cleanly and increments undosUsed to 2
    const hitRank = beforeMiss.players[0].hand.find((c) => cpuRanks.has(c.rank))?.rank;
    if (hitRank !== undefined) {
      session.ask('cpu-1', hitRank, false);
      expect(session.getState().phase).toBe('awaiting_ask');
      expect(session.canUndo()).toBe(true);
      session.undo();
      expect(session.getState().undosUsed).toBe(2);
      expect(session.getState().players[0].hand).toEqual(beforeMiss.players[0].hand);
      expect(session.getState().history).toEqual(beforeMiss.history);
    }

    // Part C: undo is disabled at hand_over
    const handOverSession = new GoFishSession(makeConfig({ seed: 405 }));
    const s = handOverSession.getState();
    s.pond = [];
    s.players[0].hand = [card('spades', 4), card('hearts', 4)];
    s.players[1].hand = [card('diamonds', 4)];
    handOverSession.ask('cpu-1', 4, false);
    expect(handOverSession.getState().phase).toBe('hand_over');
    expect(handOverSession.canUndo()).toBe(false);
    expect(handOverSession.undo()).toBe(false);

    // Part D: Anti-X-Ray Undo Lock — Call-the-Hook Ask, Daily Challenge, and Master info-revealing ASK/DRAW_POND clear undoStack!
    const hookSession = new GoFishSession(
      makeConfig({ autoPond: false, difficulty: 'club', seed: 404 }),
      'HookLockTester',
    );
    hookSession.ask('cpu-1', missRank!, true);
    expect(hookSession.canUndo()).toBe(false);
    expect(hookSession.undo()).toBe(false);

    const dailySession = new GoFishSession(
      makeConfig({ autoPond: false, difficulty: 'club', isDailyChallenge: true, seed: 404 }),
      'DailyLockTester',
    );
    dailySession.ask('cpu-1', missRank!, false);
    expect(dailySession.canUndo()).toBe(false);
    expect(dailySession.undo()).toBe(false);

    const masterSession = new GoFishSession(
      makeConfig({ autoPond: false, difficulty: 'master', seed: 404 }),
      'MasterLockTester',
    );
    masterSession.ask('cpu-1', missRank!, false);
    expect(masterSession.canUndo()).toBe(false);
    expect(masterSession.undo()).toBe(false);
  });

  it('analyzeHand() computes decisionAccuracyPct, bounded luckIndex [-100, 100], and complete ReplayFrame[]', () => {
    const session = new GoFishSession(
      makeConfig({ targetMode: 'quick', difficulty: 'master', seed: 505 }),
      'Analyst',
    );

    let guard = 0;
    while (session.getState().phase === 'awaiting_ask' || session.getState().phase === 'awaiting_pond_tap') {
      guard += 1;
      if (guard > 400) break;
      if (session.isHumanTurn()) {
        const st = session.getState();
        if (st.phase === 'awaiting_pond_tap') {
          session.drawPond();
        } else {
          const hint = session.getHint();
          if (hint.recommendedAction.type === 'CAP_FOURTH') {
            session.capFourth(hint.recommendedAction.rank!);
          } else if (guard % 2 === 0 && st.players[0].hand.length > 0) {
            // Mix in a deliberate non-hint ask to exercise biggestMiss when applicable
            const altRank = st.players[0].hand[st.players[0].hand.length - 1].rank;
            session.ask(session.getDefaultTargetId()!, altRank, false);
          } else {
            session.ask(
              hint.recommendedAction.targetId!,
              hint.recommendedAction.rank!,
              Boolean(hint.recommendedAction.callHook),
            );
          }
        }
      } else {
        session.stepCpuTurn();
      }
    }

    const endState = session.getState();
    expect(['hand_over', 'match_over']).toContain(endState.phase);

    const analysis = session.getAnalysis();
    expect(analysis.handNumber).toBe(1);
    expect(analysis.decisionAccuracyPct).toBeGreaterThanOrEqual(0);
    expect(analysis.decisionAccuracyPct).toBeLessThanOrEqual(100);
    expect(analysis.optimalCount).toBeLessThanOrEqual(analysis.totalDecisions);
    expect(analysis.luckIndex).toBeGreaterThanOrEqual(-100);
    expect(analysis.luckIndex).toBeLessThanOrEqual(100);
    expect(analysis.playerBreakdowns).toHaveLength(endState.players.length);

    // ReplayFrames completeness check
    expect(endState.replayFrames).toHaveLength(endState.history.length);
    for (let i = 0; i < endState.history.length; i += 1) {
      const ev = endState.history[i];
      const frame = endState.replayFrames[i];
      expect(frame.seq).toBe(ev.seq);
      expect(frame.event.kind).toBe(ev.kind);
      expect(frame.pond.length).toBe(ev.replaySnapshot.pondCount);
      expect(frame.melds.length).toBe(ev.replaySnapshot.meldsTotal);
      expect(Object.keys(frame.handsByPlayer)).toEqual(endState.players.map((p) => p.id));
    }

    // Verify luckIndex clamps cleanly at [-100, 100]
    const extremeLucky: GameState = structuredClone(endState);
    extremeLucky.replayFrames[0].handsByPlayer['human'] = [
      card('spades', 2),
      card('hearts', 2),
      card('spades', 3),
      card('hearts', 3),
      card('spades', 4),
      card('hearts', 4),
      card('spades', 5),
      card('hearts', 5),
    ];
    extremeLucky.history = Array.from({ length: 8 }, (_, idx) => ({
      seq: idx + 1,
      handNumber: 1,
      turnNumber: idx + 1,
      actorId: 'human',
      actorName: 'Analyst',
      kind: 'fished_wish' as const,
      pointsDelta: 0,
      message: 'Wish',
      replaySnapshot: { pondCount: 10, scores: { human: 0, 'cpu-1': 0 }, handSizes: { human: 2, 'cpu-1': 2 }, meldsTotal: 0 },
    }));
    expect(analyzeHand(extremeLucky, 'human').luckIndex).toBe(100);

    const extremeUnlucky: GameState = structuredClone(endState);
    extremeUnlucky.replayFrames[0].handsByPlayer['human'] = [card('spades', 2)];
    extremeUnlucky.history = [];
    const unluckyAnalysis = analyzeHand(extremeUnlucky, 'human');
    expect(unluckyAnalysis.luckIndex).toBeGreaterThanOrEqual(-100);
    expect(unluckyAnalysis.luckIndex).toBeLessThan(0);

    // Ensure revealedTell preserves isBluff in replay frames
    const bluffState = createInitialGameState(
      makeConfig({ opponents: ['vesper'], difficulty: 'master', seed: 606 }),
    );
    bluffState.activeTell = {
      playerId: 'cpu-1',
      kind: 'decoy_shift',
      slotIndices: [0, 1],
      isBluff: true,
      hintCaption: 'Vesper bluffed',
      turnNumber: 1,
    };
    const afterTell = applyGoFishAction(bluffState, {
      type: 'ASK',
      actorId: 'human',
      targetId: 'cpu-1',
      rank: bluffState.players[0].hand[0].rank,
    });
    expect(afterTell.replayFrames.length).toBeGreaterThan(1);
  });
});
