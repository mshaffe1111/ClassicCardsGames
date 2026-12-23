import { describe, expect, it } from 'vitest';
import { MultiGameController } from '../../src/games/MultiGameController';
import {
  ACTION_STATEMENT_MAX_CHARS,
  BROADCAST_TURN_COMPREHENSION_MIN_MS,
  GO_FISH_CPU_ASK_DWELL_MS,
  POST_ACTION_HOLD_MIN_MS,
  PRE_ACTION_THINK_ROUTINE_MIN_MS,
  STICKY_STAGE_MIN_HOLD_MS,
} from '../../src/games/BroadcastTelemetryContract';
import {
  buildBlackjackActionStatement,
  buildCrazyEightsActionStatement,
  buildGinRummyActionStatement,
  buildGoFishAskStatement,
  buildGoFishResponseStatement,
  buildHeartsActionStatement,
  buildOldMaidActionStatement,
  buildOldMaidPairLayStatement,
  buildPokerActionStatement,
  buildWarActionStatement,
} from '../../src/games/ActionStatementEngine';
import { buildRecommendedCameraBeat } from '../../src/games/BroadcastTelemetryEngine';
import type { Card, GameId } from '../../src/core/types';

function c(suit: Card['suit'], rank: Card['rank']): Card {
  return { id: `${suit[0]}-${rank}`, suit, rank };
}

function wordCount(text: string): number {
  return text
    .replace(/[▸→—·–|]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
}

describe('Stage 6 — Gameplay Clarity, Sticky Cameras, Exact Go Fish Flow, Human Tempo & Busted Showdown Seat Hold', () => {
  it('1. Law 2A: Go Fish ALWAYS pauses cleanly for human `[Give]` / `[Say "Go Fish!"]` tap (ZERO silent card-stealing, even with interactiveTableMode=false)', () => {
    const ctrl = new MultiGameController(
      {
        gameId: 'go_fish',
        variantId: 'classic',
        playerCount: 3,
        opponents: ['barnaby', 'vesper'],
        difficulty: 'club',
        seed: 60101,
        interactiveTableMode: false, // Default Quick Play!
      },
      'You',
    );
    const st = ctrl.getGoFishAnalyticsPair()!.state;
    st.activePlayerIndex = 1; // Gus's turn
    st.phase = 'awaiting_ask';
    st.players[0].hand = [c('hearts', 7), c('spades', 7), c('clubs', 4)];
    st.players[1].hand = [c('diamonds', 7)];
    st.players[2].hand = []; // Force Gus to ask Human for 7s!

    const preHumanIds = st.players[0].hand.map((x) => x.id);
    const step = ctrl.stepCpuTurn({ splitLiveBeats: true });
    expect(step).not.toBeNull();

    const vis = ctrl.getVisualState();
    // MUST pause for human tap — ZERO silent card-stealing!
    expect(vis.isHumanTurn).toBe(true);
    expect(vis.pendingGoFishReply).toBeDefined();
    expect(vis.pendingGoFishReply?.askerId).toBe('cpu-1');
    expect(vis.pendingGoFishReply?.askerMascotId).toBe('barnaby');
    expect(vis.pendingGoFishReply?.rank).toBe(7);
    expect(vis.pendingGoFishReply?.hasMatch).toBe(true);
    expect(vis.pendingGoFishReply?.matchingCount).toBe(2);
    expect(vis.pendingGoFishReply?.matchingCardIds).toEqual(['h-7', 's-7']);
    expect(vis.pendingGoFishReply?.matchingCardLabels).toEqual(['7♥', '7♠']);
    expect(vis.pendingGoFishReply?.headline).toBe('GUS: "GOT ANY 7s?"');

    // Hero cards MUST NOT be stolen before tapping!
    expect(ctrl.getGoFishAnalyticsPair()!.state.players[0].hand.map((x) => x.id)).toEqual(preHumanIds);

    // Go Fish monitor exposes `awaitingHumanReply: true` & short unclipped ticker + 0° Asker lock!
    const mon = vis.northStarTelemetry?.goFishMonitor;
    expect(mon?.awaitingHumanReply).toBe(true);
    expect(mon?.mustGiveMatchingCards).toBe(true);
    expect(mon?.highlightMatchingCardIds).toEqual(['h-7', 's-7']);
    expect(mon?.espnCommentaryTicker).toBe('GUS WANTS 7s · HAND OVER 2');
    expect(vis.northStarTelemetry?.recommendedCameraBeat?.kind).toBe('iso_actor_0deg');
    expect(vis.northStarTelemetry?.recommendedCameraBeat?.actorSeatId).toBe('cpu-1');
    expect(vis.northStarTelemetry?.recommendedCameraBeat?.goFishFocusRole).toBe('asker');

    // Now Human taps `[Hand Over 7♥ 7♠]` -> transfers cleanly with face-up flight & highlightCardIds!
    const replyRes = ctrl.handleGoFishHumanReply();
    expect(replyRes).not.toBeNull();
    expect(replyRes?.actionStatement?.headline).toBe('YOU: "HERE’S TWO 7s."');
    expect(replyRes?.actionStatement?.highlightCardIds).toEqual(['h-7', 's-7']);
    expect(replyRes?.actionStatement?.goFishExchange?.beat).toBe('reply_hit');
    expect(replyRes?.actionStatement?.goFishExchange?.transferredCards.length).toBe(2);
    expect(replyRes?.flights?.every((f) => f.faceUp === true)).toBe(true);
  });

  it('2. Law 2B: Go Fish CPU-A -> CPU-B emits exact 2-Beat metadata (Asker -> single clean Target cut, ZERO bounce-back, ZERO diagonal split ping-pong)', () => {
    const ctrl = new MultiGameController(
      {
        gameId: 'go_fish',
        variantId: 'classic',
        playerCount: 3,
        opponents: ['barnaby', 'vesper'],
        difficulty: 'club',
        seed: 60202,
      },
      'You',
    );
    const st = ctrl.getGoFishAnalyticsPair()!.state;
    st.activePlayerIndex = 1; // Gus asks Cleo!
    st.phase = 'awaiting_ask';
    st.players[0].hand = []; // Empty hero so Gus MUST target Cleo (cpu-2)
    st.players[1].hand = [c('diamonds', 9)];
    st.players[2].hand = [c('hearts', 9), c('spades', 9)];

    // Beat 1: Lock calmly on Gus (Asker) — ZERO diagonal split!
    const beat1 = ctrl.stepCpuTurn({ splitLiveBeats: true });
    const vis1 = ctrl.getVisualState();
    expect(beat1.actionStatement?.headline).toBe('GUS ▸ CLEO: "GOT ANY 9s?"');
    expect(beat1.actionStatement?.triggerDiagonalSplit).toBe(false);
    expect(beat1.actionStatement?.goFishExchange).toMatchObject({
      beat: 'ask',
      askerSeatId: 'cpu-1',
      targetSeatId: 'cpu-2',
      askedRank: 9,
      wentFishing: false,
    });
    expect(vis1.northStarTelemetry?.goFishMonitor?.activeAskBeat?.outcome).toBe('pending');
    expect(vis1.northStarTelemetry?.recommendedCameraBeat?.kind).toBe('iso_actor_0deg');
    expect(vis1.northStarTelemetry?.recommendedCameraBeat?.actorSeatId).toBe('cpu-1');
    expect(vis1.northStarTelemetry?.recommendedCameraBeat?.goFishFocusRole).toBe('asker');

    // Beat 2 HIT: STAY LOCKED on Gus (Asker) while Cleo's face-up cards pass over — ZERO back-and-forth flipping!
    const beat2 = ctrl.stepCpuTurn({ splitLiveBeats: true });
    const vis2 = ctrl.getVisualState();
    expect(beat2.actionStatement?.headline).toBe('CLEO: "HERE’S TWO 9s."');
    expect(beat2.actionStatement?.triggerDiagonalSplit).toBe(false);
    expect(beat2.actionStatement?.goFishExchange).toMatchObject({
      beat: 'reply_hit',
      askerSeatId: 'cpu-1',
      targetSeatId: 'cpu-2',
      askedRank: 9,
      wentFishing: false,
    });
    expect(beat2.actionStatement?.goFishExchange?.transferredCards.length).toBe(2);
    expect(beat2.actionStatement?.highlightCardIds).toEqual(['h-9', 's-9']);
    expect(beat2.flights?.some((f) => f.faceUp === true && f.durationMs && f.durationMs >= 520)).toBe(true);
    expect(vis2.northStarTelemetry?.goFishMonitor?.activeAskBeat?.outcome).toBe('gave_cards');
    expect(vis2.northStarTelemetry?.recommendedCameraBeat?.kind).toBe('iso_actor_0deg');
    expect(vis2.northStarTelemetry?.recommendedCameraBeat?.actorSeatId).toBe('cpu-1');
    expect(vis2.northStarTelemetry?.recommendedCameraBeat?.goFishFocusRole).toBe('asker');
  });

  it('3. Law 3 + Law 1: All 8 games emit punchy <= 7-word Hero Action Statements with inlineCardLabels, highlightCardIds & Sticky-Stage split discipline', () => {
    const samples = [
      buildGoFishAskStatement({
        seq: 1,
        actorSeatId: 'cpu-1',
        actorName: 'Gus',
        targetSeatId: 'cpu-2',
        targetName: 'Cleo',
        rank: 7,
        isAskingHuman: false,
      }),
      buildGoFishResponseStatement({
        seq: 2,
        askerSeatId: 'cpu-1',
        askerName: 'Gus',
        responderSeatId: 'cpu-2',
        responderName: 'Cleo',
        rank: 7,
        cardsGivenCount: 0,
      }),
      buildPokerActionStatement({
        seq: 3,
        actorSeatId: 'cpu-1',
        actorName: 'Gus',
        actionType: 'RAISE',
        amountChips: 60,
      }),
      buildHeartsActionStatement({
        seq: 4,
        actorSeatId: 'cpu-2',
        actorName: 'Cleo',
        card: c('clubs', 4),
        isTrickLead: true,
      }),
      buildHeartsActionStatement({
        seq: 5,
        actorSeatId: 'cpu-2',
        actorName: 'Cleo',
        card: c('spades', 12),
      }),
      buildCrazyEightsActionStatement({
        seq: 6,
        actorSeatId: 'cpu-1',
        actorName: 'Rocco',
        card: c('hearts', 8),
        declaredWildSuit: 'spades',
      }),
      buildOldMaidActionStatement({
        seq: 7,
        drawerSeatId: 'cpu-2',
        drawerName: 'Cleo',
        donorSeatId: 'cpu-1',
        donorName: 'Gus',
        pairedRank: 9,
      }),
      buildGinRummyActionStatement({
        seq: 8,
        actorSeatId: 'cpu-2',
        actorName: 'Cleo',
        actionKind: 'DRAW_DISCARD',
        card: c('diamonds', 8),
      }),
      buildBlackjackActionStatement({
        seq: 9,
        actorSeatId: 'dealer',
        actorName: 'Dealer',
        isDealer: true,
        actionKind: 'REVEAL',
        card: c('clubs', 9),
        totalLabel: '19',
      }),
      buildWarActionStatement({
        seq: 10,
        winnerSeatId: 'human',
        winnerName: 'You',
        rivalSeatId: 'cpu-1',
        rivalName: 'Gus',
        humanCard: c('hearts', 14),
        cpuCard: c('spades', 13),
      }),
      buildWarActionStatement({
        seq: 11,
        winnerSeatId: 'cpu-1',
        winnerName: 'Gus',
        rivalSeatId: 'cpu-1',
        rivalName: 'Gus',
        humanCard: c('clubs', 5),
        cpuCard: c('spades', 14),
      }),
      buildWarActionStatement({
        seq: 12,
        winnerSeatId: 'human',
        winnerName: 'You',
        rivalSeatId: 'cpu-1',
        rivalName: 'Gus',
        humanCard: c('hearts', 14),
        cpuCard: c('spades', 13),
        warSpoilsCount: 10,
      }),
      buildOldMaidPairLayStatement({
        seq: 13,
        actorSeatId: 'human',
        actorName: 'You',
        pairRanks: [4, 7, 9, 13],
      }),
      buildOldMaidPairLayStatement({
        seq: 14,
        actorSeatId: 'cpu-2',
        actorName: 'Cleo',
        pairRanks: [7],
      }),
    ];

    expect(samples[0].headline).toBe('GUS ▸ CLEO: "GOT ANY 7s?"');
    expect(samples[1].headline).toBe('CLEO: "GO FISH!"');
    expect(samples[2].headline).toBe('GUS RAISES TO $60');
    expect(samples[3].headline).toBe('CLEO LEADS 4♣');
    expect(samples[4].headline).toBe('CLEO DROPS Q♠ (+13!)');
    expect(samples[5].headline).toBe('ROCCO PLAYS 8♥ — SPADES ♠');
    expect(samples[6].headline).toBe('MATCH! PAIR OF 9s!');
    expect(samples[7].headline).toBe('CLEO TAKES 8♦');
    expect(samples[8].headline).toBe('DEALER FLIPS 9♣ → 19');
    expect(samples[9].headline).toBe('YOU WIN! A♥ > K♠');
    expect(samples[10].headline).toBe('GUS WINS! A♠ > 5♣');
    expect(samples[11].headline).toBe('YOU WIN WAR! +10 CARDS');
    expect(samples[12].headline).toBe('YOU LAY 4 PAIRS!');
    expect(samples[13].headline).toBe('CLEO LAYS PAIR OF 7s');

    for (const s of samples) {
      expect(s.headline.length, s.headline).toBeLessThanOrEqual(ACTION_STATEMENT_MAX_CHARS);
      expect(wordCount(s.headline), s.headline).toBeLessThanOrEqual(7);
      // Stage 6 C2 strict space-token lock (`<= 7` even counting punctuation symbols!) + ALL-CAPS (allowing numeric `7s`/`9s`)
      expect(s.headline.trim().split(/\s+/).length, `rawTokens:${s.headline}`).toBeLessThanOrEqual(7);
      expect(s.headline.replace(/\b\d+s\b/g, 'NUMS'), `uppercase:${s.headline}`).toBe(
        s.headline.replace(/\b\d+s\b/g, 'NUMS').toUpperCase(),
      );
      expect(s.postActionHoldMs ?? 0).toBeGreaterThanOrEqual(920);
    }

    // Sticky-Stage discipline: routine Poker raise ($60), Hearts lead, Crazy Eights wild, Old Maid pair, Gin take, BJ reveal NEVER ping-pong diagonal split!
    expect(samples[0].triggerDiagonalSplit).toBe(false);
    expect(samples[1].triggerDiagonalSplit).toBe(false);
    expect(samples[2].triggerDiagonalSplit).toBe(false);
    expect(samples[3].triggerDiagonalSplit).toBe(false);
    expect(samples[4].triggerDiagonalSplit).toBe(true); // Q♠ drop IS a showpiece climax!
    expect(samples[5].triggerDiagonalSplit).toBe(false);
    expect(samples[6].triggerDiagonalSplit).toBe(false);
    expect(samples[7].triggerDiagonalSplit).toBe(false);
    expect(samples[8].triggerDiagonalSplit).toBe(false);
    expect(samples[9].triggerDiagonalSplit).toBe(false);

    // Sticky-stage metadata on routine recommendedCameraBeat
    const routineBeat = buildRecommendedCameraBeat({
      gameId: 'poker_holdem',
      beatSeq: 1,
      isHumanTurn: false,
      activeActorSeatId: 'cpu-1',
      activeActorMascotId: 'barnaby',
      actionStatement: samples[2],
    });
    expect(routineBeat.stickyHoldMs).toBeGreaterThanOrEqual(STICKY_STAGE_MIN_HOLD_MS);
    expect(routineBeat.allowCameraCut).toBe(false);

    // [P0-C1-OM-EMPTY]: 3P Old Maid initial dealt pairs pending keeps `overhead_felt` + `old_maid_initial_pairs_overhead`
    // so 2-Up Studio Monitors stay LIVE until Hero lays pairs, then switches to `iso_actor_0deg` + `old_maid_hero_pluck_donor_iso`!
    const omInitial = new MultiGameController(
      {
        gameId: 'old_maid',
        variantId: 'tell_hunter',
        playerCount: 3,
        opponents: ['vesper', 'aldous'],
        difficulty: 'club',
        seed: 77,
      },
      'You',
    );
    if (omInitial.canLayOldMaidPairs() > 0) {
      const preLayBeat = omInitial.getVisualState().northStarTelemetry?.recommendedCameraBeat;
      expect(preLayBeat?.kind).toBe('overhead_felt');
      expect(preLayBeat?.reason).toBe('old_maid_initial_pairs_overhead');
      omInitial.handleLayOldMaidPairs();
      const postLayBeat = omInitial.getVisualState().northStarTelemetry?.recommendedCameraBeat;
      expect(postLayBeat?.kind).toBe('iso_actor_0deg');
      expect(postLayBeat?.reason).toBe('old_maid_hero_pluck_donor_iso');
    }
  });

  it('4. Law 4: Goldilocks human-readable Broadcast tempo (`[1,450, 2,600]ms` total CPU turn budget) with naturalThinkMs (`460–1,150ms`) & postActionHoldMs (`>= 920ms`)', () => {
    expect(PRE_ACTION_THINK_ROUTINE_MIN_MS).toBeGreaterThanOrEqual(480);
    expect(POST_ACTION_HOLD_MIN_MS).toBeGreaterThanOrEqual(900);
    expect(BROADCAST_TURN_COMPREHENSION_MIN_MS).toBeGreaterThanOrEqual(900);
    expect(GO_FISH_CPU_ASK_DWELL_MS).toBeGreaterThanOrEqual(950);

    const games: GameId[] = ['poker_holdem', 'gin_rummy', 'crazy_eights', 'hearts'];
    const totalTurnBudgets: number[] = [];
    const ginTurnBudgets: number[] = [];
    const naturalThinks: number[] = [];

    for (const gameId of games) {
      const ctrl = new MultiGameController(
        {
          gameId,
          playerCount: gameId === 'gin_rummy' ? 2 : gameId === 'hearts' ? 4 : 3,
          opponents: ['barnaby', 'vesper', 'aldous'].slice(0, gameId === 'gin_rummy' ? 1 : gameId === 'hearts' ? 3 : 2),
          difficulty: 'club',
          seed: 60400 + games.indexOf(gameId),
        },
        'You',
      );
      ctrl.setTablePace('broadcast');
      for (let i = 0; i < 24; i += 1) {
        const vis = ctrl.getVisualState();
        if (vis.phase === 'hand_over' || vis.phase === 'match_over') break;
        if (vis.isHumanTurn) {
          if (gameId === 'hearts' && /pass/i.test(vis.phase)) {
            vis.humanHand.slice(0, 3).forEach((hc) => ctrl.handleHandCardClick(hc.clickKey ?? hc.card.id));
            ctrl.handlePassEnvelopeClick();
          } else if (gameId === 'poker_holdem') {
            ctrl.pokerCheck() ?? ctrl.pokerCall() ?? ctrl.pokerFold(true);
          } else if (gameId === 'gin_rummy') {
            if (vis.humanHand.length < 11) ctrl.handleGinPassUpcard() ?? ctrl.handlePondClick();
            else ctrl.handleHandCardClick(vis.humanHand[0].clickKey ?? vis.humanHand[0].card.id);
          } else {
            const p = vis.humanHand.find((hc) => hc.isPlayable);
            if (p) ctrl.handleHandCardClick(p.clickKey ?? p.card.id);
            else ctrl.handlePondClick();
          }
          continue;
        }
        const preBeat = vis.northStarTelemetry?.recommendedCameraBeat;
        const step = ctrl.stepCpuTurn({ splitLiveBeats: true });
        if (step.recommendedDwellMs) {
          const preMs = preBeat?.preActionThinkMs ?? step.actionStatement?.naturalThinkMs ?? 1100;
          totalTurnBudgets.push(preMs + step.recommendedDwellMs);
          if (gameId === 'gin_rummy') {
            expect(preMs).toBeGreaterThanOrEqual(520);
            ginTurnBudgets.push(preMs + step.recommendedDwellMs);
          }
        }
        if (step.actionStatement?.naturalThinkMs) {
          naturalThinks.push(step.actionStatement.naturalThinkMs);
          expect(step.actionStatement.naturalThinkMs).toBeGreaterThanOrEqual(460);
          expect(step.actionStatement.naturalThinkMs).toBeLessThanOrEqual(1150);
          expect(step.actionStatement.postActionHoldMs ?? 0).toBeGreaterThanOrEqual(920);
        }
        if (step.completedTrickHold) ctrl.clearCompletedTrickHold();
      }
    }

    expect(totalTurnBudgets.length).toBeGreaterThanOrEqual(10);
    expect(ginTurnBudgets.length).toBeGreaterThanOrEqual(2);
    expect(Math.min(...ginTurnBudgets)).toBeGreaterThanOrEqual(1450);
    const sorted = [...totalTurnBudgets].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    expect(median).toBeGreaterThanOrEqual(1500);
    expect(median).toBeLessThanOrEqual(2800);
    // Must NOT be robotic identical metronome intervals!
    expect(new Set(totalTurnBudgets).size).toBeGreaterThanOrEqual(6);
    expect(new Set(naturalThinks).size).toBeGreaterThanOrEqual(5);
  });

  it('5. Busted Showdown Seat Hold: rival who busts to $0 at Hold’em Showdown stays visible (`seatDeparted === false`) during `hand_over`, then vacates (`seatDeparted === true`) on `startNextHand()`', () => {
    let verifiedShowdownHoldAndNextHandDepart = false;
    for (let seed = 60500; seed < 60540 && !verifiedShowdownHoldAndNextHandDepart; seed += 1) {
      const ctrl = new MultiGameController(
        {
          gameId: 'poker_holdem',
          variantId: 'no_limit',
          playerCount: 3,
          opponents: ['barnaby', 'vesper'],
          difficulty: 'club',
          seed,
        },
        'You',
      );
      for (let h = 0; h < 6 && !verifiedShowdownHoldAndNextHandDepart; h += 1) {
        for (let step = 0; step < 50; step += 1) {
          const v = ctrl.getVisualState();
          if (v.phase === 'hand_over' || v.phase === 'match_over') break;
          if (ctrl.isCpuTurn()) ctrl.stepCpuTurn();
          else if (v.pokerHud?.canAllIn) ctrl.pokerAllIn();
          else if (v.pokerHud?.canCall) ctrl.pokerCall();
          else if (v.pokerHud?.canCheck) ctrl.pokerCheck();
          else break;
        }
        const endVis = ctrl.getVisualState();
        const bustedRival = endVis.rivals.find((r) => (r.stackChips ?? 0) <= 0);
        const stillAliveRival = endVis.rivals.find((r) => (r.stackChips ?? 0) > 0);
        if (bustedRival && stillAliveRival && endVis.phase === 'hand_over' && (endVis.pokerHud?.humanStack ?? 0) > 0) {
          // During Showdown (`hand_over`), busted rival MUST stay visible inside their `DEFEATED` monitor!
          expect(bustedRival.seatDeparted).toBe(false);
          expect(endVis.seatDepartedEvents?.some((e) => e.seatId === bustedRival.playerId && e.reason === 'poker_bust_out')).toBe(true);

          // On `startNextHand()`, busted rival now officially vacates their chair!
          ctrl.startNextHand();
          const nextVis = ctrl.getVisualState();
          const nextBusted = nextVis.rivals.find((r) => r.playerId === bustedRival.playerId);
          expect(nextBusted?.seatDeparted).toBe(true);
          verifiedShowdownHoldAndNextHandDepart = true;
          break;
        }
        if (endVis.phase === 'match_over' || (endVis.pokerHud?.humanStack ?? 0) <= 0) break;
        ctrl.startNextHand();
      }
    }
    expect(verifiedShowdownHoldAndNextHandDepart).toBe(true);
  });
});
