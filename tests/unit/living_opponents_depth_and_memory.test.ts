// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../../src/core/rng';
import type { Card, MascotId, Rank } from '../../src/core/types';
import { MultiGameController, type ClubTableConfig } from '../../src/games/MultiGameController';
import {
  applyCrazyEightsAction,
  chooseCrazyEightsCpuAction,
  createInitialCrazyEightsState,
  toCrazyEightsCpuPublicView,
} from '../../src/games/crazy-eights';
import {
  chooseGinCpuAction,
  createInitialGinRummyState,
  toGinCpuPublicView,
} from '../../src/games/gin-rummy';
import {
  chooseCpuAction,
  createCpuMemory,
  toCpuPublicView,
  updateCpuMemory,
} from '../../src/games/go-fish/ai';
import {
  applyGoFishAction,
  createInitialGameState,
  getAskableRanks,
  getCapableRanks,
  getDistinctRanksInHand,
} from '../../src/games/go-fish/rules';
import { renderParlorTableChrome } from '../../src/ui/ParlorTableChrome';

function makeCfg(overrides: Partial<ClubTableConfig> = {}): ClubTableConfig {
  return {
    gameId: 'go_fish',
    variantId: 'club',
    playerCount: 2,
    opponents: ['barnaby'],
    difficulty: 'club',
    targetMode: 'standard',
    worldId: 'park_bench',
    deckId: 'hoyle_heritage',
    jumboIndex: true,
    autoPond: true,
    seed: 4242,
    ...overrides,
  };
}

describe('Phase 1 Living Opponents: AI Memory Integrity, Turn Reactions & Centered Subtitles', () => {
  it('1. Go Fish AI never deletes recent eliminations after Pond draws and never repeats missed asks back-to-back when holding alternatives', () => {
    const mascots: MascotId[] = [
      'barnaby',
      'vesper',
      'mochi',
      'pip',
      'aldous',
      'bramwell',
      'rocco',
      'clover',
    ];

    let totalCpuAsks = 0;
    for (let run = 0; run < 40; run += 1) {
      const m1 = mascots[run % mascots.length];
      const m2 = mascots[(run + 3) % mascots.length];
      const seed = 900 + run * 29;
      const rng = mulberry32(seed);
      let state = createInitialGameState(
        {
          playerCount: 3,
          opponents: [m1, m2],
          difficulty: 'club',
          rulePreset: 'club',
          targetScore: 250,
          worldId: 'park_bench',
          deckId: 'hoyle_heritage',
          seed,
        },
        'You',
      );
      const memByCpu: Record<string, ReturnType<typeof createCpuMemory>> = {
        'cpu-1': createCpuMemory('cpu-1', 'club', 1),
        'cpu-2': createCpuMemory('cpu-2', 'club', 1),
      };
      const lastMissByCpu = new Map<
        string,
        { targetId: string; rank: Rank; targetDrawsAtMiss: number; missSeq: number }
      >();
      const totalDrawsByPlayer: Record<string, number> = {
        human: 0,
        'cpu-1': 0,
        'cpu-2': 0,
      };

      const recordPondDraws = (events: typeof state.history) => {
        for (const ev of events) {
          if (ev.kind === 'fish_draw' || ev.kind === 'refill') {
            totalDrawsByPlayer[ev.actorId] =
              (totalDrawsByPlayer[ev.actorId] ?? 0) + Math.max(1, ev.cardsCount ?? 1);
          }
        }
      };

      for (let step = 0; step < 90 && state.phase !== 'hand_over' && state.phase !== 'match_over'; step += 1) {
        const actor = state.players[state.activePlayerIndex];
        const prevHistLen = state.history.length;
        if (actor.isHuman) {
          if (state.phase === 'awaiting_pond_tap') {
            state = applyGoFishAction(state, { type: 'DRAW_POND', actorId: actor.id });
            recordPondDraws(state.history.slice(prevHistLen));
          } else {
            const capable = getCapableRanks(state, actor.id);
            const ranks = getAskableRanks(state, actor.id);
            const target = state.players.find((p) => !p.isHuman && p.hand.length > 0);
            if (capable.length > 0 && (!target || ranks.length === 0 || step % 3 === 0)) {
              state = applyGoFishAction(state, {
                type: 'CAP_FOURTH',
                actorId: actor.id,
                rank: capable[0],
              });
              recordPondDraws(state.history.slice(prevHistLen));
            } else {
              if (!target || ranks.length === 0) break;
              state = applyGoFishAction(state, {
                type: 'ASK',
                actorId: actor.id,
                targetId: target.id,
                rank: ranks[step % ranks.length],
              });
              recordPondDraws(state.history.slice(prevHistLen));
            }
          }
        } else {
          const pub = toCpuPublicView(state, actor.id, memByCpu[actor.id].lastSeenSeq);
          memByCpu[actor.id] = updateCpuMemory(memByCpu[actor.id], pub, rng);

          // Invariant A: eliminatedRanks turn numbers must remain strictly positive (> 0) even after Pond draws!
          for (const map of Object.values(memByCpu[actor.id].eliminatedRanks)) {
            for (const turnVal of Object.values(map)) {
              if (turnVal !== undefined) {
                expect(turnVal).toBeGreaterThan(0);
              }
            }
          }

          const fullPub = toCpuPublicView(state, actor.id);
          const act = chooseCpuAction(fullPub, memByCpu[actor.id], rng);
          if (act.type === 'ASK' && act.targetId && act.rank) {
            totalCpuAsks += 1;
            const distinctHeld = getDistinctRanksInHand(actor.hand);
            const prevMiss = lastMissByCpu.get(actor.id);
            const targetPubliclyRevealedRank = fullPub.recentHistory
              .filter((ev) => ev.seq > (prevMiss?.missSeq ?? 0))
              .some(
                (ev) =>
                  ev.actorId === act.targetId &&
                  ev.rank === act.rank &&
                  (ev.kind === 'ask_hit' || ev.kind === 'ask_miss' || ev.kind === 'fished_wish'),
              );
            if (
              prevMiss &&
              prevMiss.targetId === act.targetId &&
              prevMiss.rank === act.rank &&
              distinctHeld.length > 1 &&
              !targetPubliclyRevealedRank &&
              totalDrawsByPlayer[act.targetId] - prevMiss.targetDrawsAtMiss === 0
            ) {
              throw new Error(
                `CPU ${actor.name} (${m1}/${m2}) repeated 0-draw missed ask (${act.targetId}, rank=${act.rank}) despite holding [${distinctHeld.join(',')}]!`,
              );
            }
          }

          state = applyGoFishAction(state, act);
          const newEvs = state.history.slice(prevHistLen);
          recordPondDraws(newEvs);
          const missEv = newEvs.find((e) => e.kind === 'ask_miss');
          if (missEv && missEv.targetId && missEv.rank) {
            lastMissByCpu.set(actor.id, {
              targetId: missEv.targetId,
              rank: missEv.rank,
              targetDrawsAtMiss: totalDrawsByPlayer[missEv.targetId] ?? 0,
              missSeq: missEv.seq,
            });
          } else if (newEvs.some((e) => e.kind === 'ask_hit')) {
            lastMissByCpu.delete(actor.id);
          }
        }
      }
    }
    expect(totalCpuAsks).toBeGreaterThan(200);
  });

  it('2. Crazy Eights blocks multi-draw chaining on a single turn and prevents impulsive Wild-8 waste, while Gin Rummy CPUs shed dead 2-card pairs', () => {
    // A. Crazy Eights 1-draw-per-turn lock
    let c8 = createInitialCrazyEightsState({
      playerCount: 2,
      opponents: ['mochi'],
      difficulty: 'club',
      mode: 'standard',
      seed: 123,
    });
    c8.activePlayerIndex = 0;
    c8.phase = 'playing';
    c8.activeSuit = 'hearts';
    c8.discardPile = [{ id: 'hearts-5', suit: 'hearts', rank: 5 }];
    // Ensure top of stock (popped from end) is playable so 1st voluntary draw sets hasDrawnThisTurn = true
    c8.players[0].hand = [{ id: 'hearts-9', suit: 'hearts', rank: 9 }];
    c8.stock.push({ id: 'hearts-11', suit: 'hearts', rank: 11 });
    const stockBefore = c8.stock.length;
    c8 = applyCrazyEightsAction(c8, { type: 'DRAW', actorId: 'human' });
    expect(c8.hasDrawnThisTurn).toBe(true);
    expect(c8.stock.length).toBe(stockBefore - 1);

    // Attempting a 2nd DRAW on the exact same turn must be rejected cleanly!
    const c8SecondDraw = applyCrazyEightsAction(c8, { type: 'DRAW', actorId: 'human' });
    expect(c8SecondDraw.stock.length).toBe(stockBefore - 1);

    // B. Impulsive Mochi holding 2+ natural active-suit cards + a Wild 8 plays a natural card instead of wasting the Wild 8
    c8.activePlayerIndex = 1;
    c8.hasDrawnThisTurn = false;
    c8.players[0].hand = [
      { id: 'clubs-3', suit: 'clubs', rank: 3 },
      { id: 'clubs-4', suit: 'clubs', rank: 4 },
      { id: 'clubs-6', suit: 'clubs', rank: 6 },
      { id: 'spades-7', suit: 'spades', rank: 7 },
    ];
    c8.players[1].hand = [
      { id: 'hearts-10', suit: 'hearts', rank: 10 },
      { id: 'hearts-7', suit: 'hearts', rank: 7 },
      { id: 'spades-8', suit: 'spades', rank: 8 },
    ];
    const mochiAct = chooseCrazyEightsCpuAction(
      toCrazyEightsCpuPublicView(c8, c8.players[1].id),
      mulberry32(55),
    );
    expect(mochiAct.type).toBe('PLAY_CARD');
    if (mochiAct.type === 'PLAY_CARD') {
      expect(mochiAct.cardId).not.toBe('spades-8');
    }

    // C. Gin Rummy dead-pair awareness: Pip sheds a dead King pair when the other two Kings are buried in discard history
    const gin = createInitialGinRummyState({
      opponent: 'pip',
      difficulty: 'club',
      mode: 'standard',
      seed: 88,
    });
    gin.activePlayerIndex = 1;
    gin.phase = 'discarding';
    const pipHand: Card[] = [
      { id: 'clubs-2', suit: 'clubs', rank: 2 },
      { id: 'clubs-3', suit: 'clubs', rank: 3 },
      { id: 'clubs-4', suit: 'clubs', rank: 4 },
      { id: 'diamonds-5', suit: 'diamonds', rank: 5 },
      { id: 'diamonds-6', suit: 'diamonds', rank: 6 },
      { id: 'diamonds-7', suit: 'diamonds', rank: 7 },
      { id: 'spades-9', suit: 'spades', rank: 9 },
      { id: 'hearts-4', suit: 'hearts', rank: 4 },
      { id: 'clubs-6', suit: 'clubs', rank: 6 },
      { id: 'spades-13', suit: 'spades', rank: 13 },
      { id: 'hearts-13', suit: 'hearts', rank: 13 },
    ];
    gin.players[1].hand = pipHand;
    gin.discardPile = [
      { id: 'clubs-13', suit: 'clubs', rank: 13 },
      { id: 'diamonds-13', suit: 'diamonds', rank: 13 },
      { id: 'spades-2', suit: 'spades', rank: 2 },
    ];
    const ginAct = chooseGinCpuAction(
      toGinCpuPublicView(gin, gin.players[1].id),
      mulberry32(99),
    );
    expect(ginAct.type).toBe('DISCARD');
    if (ginAct.type === 'DISCARD') {
      expect(['spades-13', 'hearts-13']).toContain(ginAct.cardId);
    }
  });

  it('3. Fires physical character reactions even when banter is quiet, protects spoken lines against sub-second overwrites, and renders centered frameless subtitles', () => {
    // A. Physical head_shake_deny reaction fires on Go Fish miss even when banterFrequency === 'quiet'
    const gf = new MultiGameController(makeCfg({ seed: 303, opponents: ['barnaby'] }), 'You');
    gf.setBanterFrequency('quiet');
    while (gf.isCpuTurn() && !gf.isRoundOrMatchOver()) {
      gf.stepCpuTurn();
    }
    const gfSession = (
      gf as unknown as {
        goFishSession: { getState: () => import('../../src/core/types').GameState };
      }
    ).goFishSession;
    const st = gfSession.getState();
    st.activePlayerIndex = 0;
    st.phase = 'awaiting_ask';
    // Guarantee human holds rank 4 and Barnaby holds zero 4s -> guaranteed Go Fish miss!
    const barnabyFours = st.players[1].hand.filter((c) => c.rank === 4);
    st.players[1].hand = st.players[1].hand.filter((c) => c.rank !== 4);
    st.pond.push(...barnabyFours);
    if (!st.players[0].hand.some((c) => c.rank === 4)) {
      const pondFourIdx = st.pond.findIndex((c) => c.rank === 4);
      if (pondFourIdx >= 0) {
        st.players[0].hand.push(st.pond.splice(pondFourIdx, 1)[0]);
      } else {
        st.players[0].hand.push({ id: 'clubs-4', suit: 'clubs', rank: 4 });
      }
    }
    const fourCard = st.players[0].hand.find((c) => c.rank === 4)!;
    gf.handleHandCardClick(fourCard.id);
    gf.handleHandCardClick(fourCard.id);
    const afterMissVis = gf.getVisualState();
    expect(['head_shake_deny', 'surprised_jolt']).toContain(afterMissVis.rivals[0].decisionPosture);
    expect(afterMissVis.rivals[0].reactionSeq).toBeGreaterThan(1);

    // B. Classic War normal skirmish flip triggers immediate physical rival reaction
    const war = new MultiGameController(
      makeCfg({ gameId: 'classic_war', variantId: 'classic', opponents: ['vesper'], seed: 515 }),
      'You',
    );
    const warTopId = war.getVisualState().humanHand[0].card.id;
    war.handleHandCardClick(warTopId);
    const warRival = war.getVisualState().rivals[0];
    expect(['celebrate_nod', 'caught_groan', 'surprised_jolt']).toContain(warRival.decisionPosture);

    // C. Centered frameless subtitle rendering & zero off-side .seat-medallion__speech yellow box
    const lively = new MultiGameController(makeCfg({ seed: 707, opponents: ['barnaby'] }), 'You');
    lively.setBanterFrequency('lively');
    expect(lively.triggerSlowPlayNeedle()).toBe(true);
    const visWithSpeech = lively.getVisualState();
    const firstLine = visWithSpeech.rivals[0].speechSlip?.headline;
    expect(firstLine).toBeTruthy();

    // Immediate non-high-drama deliberation mutter must NOT overwrite the protected spoken line!
    lively.setCpuDeliberationState(visWithSpeech.rivals[0].playerId, 'thinking_hard', true, true);
    expect(lively.getVisualState().rivals[0].speechSlip?.headline).toBe(firstLine);

    const uiRoot = document.createElement('div');
    renderParlorTableChrome(
      uiRoot,
      {
        visual: visWithSpeech,
        stagedCard: null,
        hoverPreview: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
      },
      {
        onHome: () => {},
        onOpenFolio: () => {},
        onCycleCamera: () => {},
        onCycleSort: () => {},
        onTogglePopover: () => {},
        onUndo: () => {},
        onMixHand: () => {},
        onWarShuffle: () => {},
        onHoldAndPass: () => {},
        onToggleHook: () => {},
        onKnockDrop: () => {},
        onWildSuit: () => {},
        onPassEnvelope: () => {},
        onClaimTram: () => {},
        onLayOldMaidPairs: () => {},
        onPond: () => {},
        onCenterCard: () => {},
        onTableStack: () => {},
        onRivalSeat: () => {},
        onRivalBlindSlot: () => {},
        onHandCard: () => {},
      },
    );
    expect(uiRoot.querySelector('.seat-medallion__speech')).toBeNull();
    const stage = uiRoot.querySelector('[data-testid="parlor-dialogue-stage"]');
    expect(stage).not.toBeNull();
    const subtitle = uiRoot.querySelector('[data-testid="seat-speech-north"]');
    expect(subtitle?.textContent).toContain('Gus:');
    expect(subtitle?.textContent).toContain(firstLine!);
  });
});
