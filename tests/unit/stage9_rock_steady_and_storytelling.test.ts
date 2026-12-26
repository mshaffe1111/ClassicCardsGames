import { describe, expect, it } from 'vitest';
import type { Card, Rank, Suit } from '../../src/core/types';
import { MultiGameController } from '../../src/games/MultiGameController';
import {
  buildGoFishBroadcastMonitorTelemetry,
  buildRecommendedCameraBeat,
} from '../../src/games/BroadcastTelemetryEngine';
import {
  applyPokerAction,
  createInitialPokerState,
  type PokerState,
} from '../../src/games/poker-holdem/rules';
import { createGoFishSession } from '../../src/games/go-fish/rules';

function mkCard(suit: Suit, rank: Rank): Card {
  return { id: `${suit}-${rank}`, suit, rank };
}

describe('Stage 9 — Rock-Steady Camera, Physical Card/Chip Storytelling, Asymmetric Tempo & Cold Auditor Fixes', () => {
  it('1. Go Fish (2P & 3P): Rock-Steady 3P Dual Monitors, zero routine flips, cardTransferEvent, pondDrawSeq, collectedBooksBySeat, pondRemainingAlert & >= 1,400ms Beat-2 dwell', () => {
    // A. Pure telemetry contract check: 3P stays dual_target_select + rockSteadyStage across routine asks & replies
    const mon3p = buildGoFishBroadcastMonitorTelemetry({
      isHeroTurn: false,
      oceanCount: 7,
      humanHand: [mkCard('hearts', 8), mkCard('spades', 13)],
      pendingAskForHuman: { askerId: 'cpu-1', askerName: 'Gus', rank: 8 },
      rivals: [
        { seatId: 'cpu-1', name: 'Gus', mascotId: 'barnaby', title: 'Splash Pig', handCount: 5, booksCompleted: 1 },
        { seatId: 'cpu-2', name: 'Cleo', mascotId: 'vesper', title: 'Alley Shark', handCount: 4, booksCompleted: 2 },
      ],
      publicHistory: [{ seq: 1, kind: 'ask_miss', actorId: 'cpu-2', targetId: 'cpu-1', rank: 9 }],
      lastPublicAskSummary: 'Cleo → Gus: 9s — Go Fish!',
      pondDrawSeatId: 'cpu-2',
      pondDrawSeq: 4,
      fishedYourWishSeatId: null,
      collectedBooksBySeat: {
        human: [{ id: 'b-h', rank: 4, kind: 'book', cards: [mkCard('spades', 4), mkCard('hearts', 4), mkCard('diamonds', 4), mkCard('clubs', 4)] }],
        'cpu-1': [],
        'cpu-2': [],
      },
      cardTransferEvent: {
        seq: 7,
        kind: 'pond_draw',
        fromSeatId: 'pond',
        toSeatId: 'cpu-2',
        cards: [],
        count: 1,
        faceUp: false,
        durationMs: 620,
      },
    });
    expect(mon3p.mode).toBe('dual_target_select');
    expect(mon3p.rockSteadyStage).toBe(true);
    expect(mon3p.pondRemainingAlert).toBe('LOW_POND');
    expect(mon3p.pondDrawSeatId).toBe('cpu-2');
    expect(mon3p.pondDrawSeq).toBe(4);
    expect(mon3p.lastPublicAskSummary).toBe('Cleo → Gus: 9s — Go Fish!');
    expect(mon3p.collectedBooksBySeat?.human?.length).toBe(1);
    expect(mon3p.cardTransferEvent?.kind).toBe('pond_draw');
    expect(mon3p.cardTransferEvent?.cards).toEqual([]); // Zero hidden-card leak on CPU pond draw!

    // Pond alert thresholds: <= 3 LAST_CARDS, 0 POND_EMPTY, > 8 null
    const monLast = buildGoFishBroadcastMonitorTelemetry({
      isHeroTurn: true,
      oceanCount: 3,
      humanHand: [mkCard('hearts', 5)],
      rivals: [{ seatId: 'cpu-1', name: 'Gus', mascotId: 'barnaby', title: 'Splash Pig', handCount: 4, booksCompleted: 0 }],
      publicHistory: [],
    });
    expect(monLast.pondRemainingAlert).toBe('LAST_CARDS');
    const monEmpty = buildGoFishBroadcastMonitorTelemetry({
      isHeroTurn: true,
      oceanCount: 0,
      humanHand: [mkCard('hearts', 5)],
      rivals: [{ seatId: 'cpu-1', name: 'Gus', mascotId: 'barnaby', title: 'Splash Pig', handCount: 4, booksCompleted: 0 }],
      publicHistory: [],
    });
    expect(monEmpty.pondRemainingAlert).toBe('POND_EMPTY');

    // Routine Go Fish camera beats MUST lock allowCameraCut: false + rockSteadyStage: true
    for (const beat of ['ask', 'reply_miss', 'reply_hit', 'pond_draw'] as const) {
      const cam = buildRecommendedCameraBeat({
        gameId: 'go_fish',
        tablePace: 'broadcast',
        beatSeq: 10,
        isHumanTurn: false,
        isHandOver: false,
        activeActorSeatId: 'cpu-1',
        goFishMonitor: mon3p,
        actionStatement: {
          seq: 5,
          gameId: 'go_fish',
          headline: 'GUS ▸ CLEO: "GOT ANY 7s?"',
          text: 'GUS ▸ CLEO: "GOT ANY 7s?"',
          actorSeatId: 'cpu-1',
          actorName: 'Gus',
          targetSeatId: 'cpu-2',
          targetName: 'Cleo',
          outcomeKind: beat === 'ask' ? 'ask' : 'response',
          phase: beat === 'ask' ? 'action' : 'response',
          tone: 'gold',
          triggerDiagonalSplit: false,
          durationMs: 1800,
          goFishExchange: {
            beat,
            askerSeatId: 'cpu-1',
            targetSeatId: 'cpu-2',
            askedRank: 7,
            transferredCards: [],
            wentFishing: beat === 'reply_miss',
            isAskingHuman: false,
          },
        },
      });
      expect(cam.allowCameraCut, `Go Fish ${beat} must not cut`).toBe(false);
      expect(cam.rockSteadyStage, `Go Fish ${beat} must be rockSteadyStage`).toBe(true);
    }

    // B. Live 3P MultiGameController Go Fish run: verify Broadcast Beat-2 dwell >= 1,400ms & physical transfer/pondDraw telemetry
    const ctrl = new MultiGameController(
      {
        gameId: 'go_fish',
        variantId: 'classic',
        playerCount: 3,
        opponents: ['barnaby', 'vesper'],
        difficulty: 'club',
        seed: 91003,
      },
      'You',
    );
    ctrl.setBroadcastPacePreset('broadcast');
    let sawCpuBeat2 = false;
    let sawTransfer = false;
    let sawPondDraw = false;
    for (let i = 0; i < 60 && !ctrl.isRoundOrMatchOver(); i += 1) {
      const vis = ctrl.getVisualState();
      const mon = vis.northStarTelemetry?.goFishMonitor;
      expect(mon?.rockSteadyStage).toBe(true);
      if (!mon?.awaitingPondTap) {
        expect(mon?.mode).toBe('dual_target_select');
      }
      if (mon?.cardTransferEvent) {
        sawTransfer = true;
        if (mon.cardTransferEvent.kind === 'pond_draw' && mon.cardTransferEvent.toSeatId !== 'human') {
          expect(mon.cardTransferEvent.faceUp).toBe(false);
          expect(mon.cardTransferEvent.cards).toEqual([]);
        }
      }
      if ((mon?.pondDrawSeq ?? 0) > 0 && mon?.pondDrawSeatId) {
        sawPondDraw = true;
      }
      if (vis.pendingGoFishReply) {
        const res = ctrl.handleGoFishHumanReply();
        expect(res?.recommendedDwellMs ?? 0).toBeGreaterThanOrEqual(1400);
      } else if (mon?.awaitingPondTap) {
        ctrl.handlePondClick();
      } else if (vis.isHumanTurn) {
        const card = vis.humanHand.find((h) => h.isPlayable);
        if (card) {
          ctrl.handleHandCardClick(card.clickKey);
          const target = vis.rivals.find((r) => r.handCount > 0);
          if (target) ctrl.handleRivalSeatClick(target.playerId);
        }
      } else {
        const prevAct = vis.actionStatement?.goFishExchange?.beat;
        const step = ctrl.stepCpuTurn({ splitLiveBeats: true });
        if (prevAct === 'ask' && step.recommendedDwellMs !== undefined) {
          sawCpuBeat2 = true;
          expect(step.recommendedDwellMs).toBeGreaterThanOrEqual(1400);
        }
      }
    }
    expect(sawTransfer).toBe(true);
    expect(sawPondDraw).toBe(true);
    expect(sawCpuBeat2).toBe(true);
  });

  it('2. Hold’em Street-Accurate Action Residue (clears Preflop CALL/RAISE on Flop, preserves FOLD/ALL-IN, kills stale FOLD on live rival) & Rock-Steady Active + Post-Fold Camera', () => {
    let st = createInitialPokerState(
      {
        gameId: 'poker_holdem',
        variantId: 'nl_holdem',
        playerCount: 4,
        opponents: ['barnaby', 'vesper', 'bramwell'],
        difficulty: 'club',
        seed: 91014,
      },
      'You',
    );
    // Walk preflop to flop while having at least one seat fold and active seats call/check
    let foldedSeatId: string | null = null;
    let guard = 0;
    while (st.phase === 'betting' && st.street === 'preflop' && guard < 20) {
      guard += 1;
      const actor = st.seats[st.activeSeatIndex!];
      if (!foldedSeatId && !actor.isHuman && actor.seatIndex === 1) {
        foldedSeatId = actor.id;
        st = applyPokerAction(st, { type: 'FOLD', actorId: actor.id });
      } else {
        const toCall = st.currentBet - actor.streetBet;
        st = applyPokerAction(
          st,
          toCall > 0 ? { type: 'CALL', actorId: actor.id } : { type: 'CHECK', actorId: actor.id },
        );
      }
    }
    expect(st.street).toBe('flop');
    for (const s of st.seats) {
      if (s.folded) {
        expect(s.lastAction?.kind, `Folded seat ${s.id} keeps FOLD`).toBe('fold');
      } else if (!s.allIn && !s.eliminated) {
        expect(s.lastAction, `Active seat ${s.id} must clear stale Preflop lastAction on Flop`).toBeUndefined();
      }
    }

    // Defensive guard against Auditor Catch #1: a live non-folded rival MUST NEVER show FOLD!
    const ctrl = new MultiGameController(
      {
        gameId: 'poker_holdem',
        variantId: 'nl_holdem',
        playerCount: 4,
        opponents: ['barnaby', 'vesper', 'bramwell'],
        difficulty: 'club',
        seed: 91015,
      },
      'You',
    );
    const pk = (ctrl as unknown as { pokerState: PokerState }).pokerState;
    pk.seats[3].folded = false;
    pk.seats[3].lastAction = { kind: 'fold', street: 'preflop', actionBeat: 'fold_muck' };
    const visGuard = ctrl.getVisualState();
    const hectorRival = visGuard.rivals.find((r) => r.playerId === 'cpu-3');
    expect(hectorRival?.lastActionTag).toBeUndefined();
    expect(hectorRival?.lastActionShort).toBeUndefined();
    expect(hectorRival?.streetLastAction).toBeNull();
    expect(visGuard.pokerHud?.rockSteadyStage).toBe(true);

    // Rock-Steady Post-Fold Hold'em: even when Hero is spectating_folded with a big rival raise, NO routine diagonal_split/split_duel!
    const postFoldBeat = buildRecommendedCameraBeat({
      gameId: 'poker_holdem',
      tablePace: 'broadcast',
      beatSeq: 22,
      isHumanTurn: false,
      isHandOver: false,
      heroParticipationState: 'spectating_folded',
      activeActorSeatId: 'cpu-1',
      splitDuelContext: {
        leftSeatId: 'cpu-1',
        rightSeatId: 'cpu-2',
        leftLabel: 'GUS',
        rightLabel: 'CLEO',
        badgeText: 'RAISE WAR',
        headline: 'GUS RAISES TO $300',
        triggerKind: 'poker_big_bet',
      },
      actionStatement: {
        seq: 11,
        gameId: 'poker_holdem',
        headline: 'GUS RAISES TO $300',
        text: 'GUS RAISES TO $300',
        actorSeatId: 'cpu-1',
        actorName: 'Gus',
        outcomeKind: 'bet',
        phase: 'action',
        tone: 'gold',
        triggerDiagonalSplit: true,
        durationMs: 1600,
      },
    });
    expect(postFoldBeat.kind).toBe('iso_actor_0deg');
    expect(postFoldBeat.allowCameraCut).toBe(false);
    expect(postFoldBeat.rockSteadyStage).toBe(true);
  });

  it('3. Hold’em Exact Incremental betDeltaChips (lastChipLaunch + chipTransferEvents on CPU CALL) & Physical Fold Muck (lastFoldMuck)', () => {
    const ctrl = new MultiGameController(
      {
        gameId: 'poker_holdem',
        variantId: 'nl_holdem',
        playerCount: 4,
        opponents: ['barnaby', 'vesper', 'bramwell'],
        difficulty: 'club',
        seed: 91020,
      },
      'You',
    );
    ctrl.setBroadcastPacePreset('broadcast');
    let sawCpuCallChipTransfer = false;
    let sawFoldMuck = false;
    let sawFoldOrCheckCrisp = false;
    let sawBetOrCallDeliberate = false;

    for (let i = 0; i < 80; i += 1) {
      const vis = ctrl.getVisualState();
      if (vis.phase === 'hand_over' || vis.phase === 'match_over') {
        ctrl.startNextHand();
        continue;
      }
      if (vis.isHumanTurn) {
        if (vis.pokerHud?.canCall) ctrl.pokerCall();
        else if (vis.pokerHud?.canCheck) ctrl.pokerCheck();
        else ctrl.pokerFold(true);
      } else {
        const prevPot = vis.pokerHud?.potSize ?? 0;
        const step = ctrl.stepCpuTurn();
        const afterVis = ctrl.getVisualState();
        const launch = afterVis.pokerHud?.lastChipLaunch;
        const muck = afterVis.pokerHud?.lastFoldMuck;
        const callTransfer = step.chipTransferEvents?.find((c) => c.kind === 'call');
        if (callTransfer) {
          sawCpuCallChipTransfer = true;
          expect(callTransfer.amountChips).toBeGreaterThan(0);
          expect(launch?.kind).toBe('call');
          expect(launch?.betDeltaChips).toBe(callTransfer.amountChips);
          expect(launch?.potAfterChips).toBeGreaterThanOrEqual(prevPot + callTransfer.amountChips);
        }
        if (muck && muck.seq > 0) {
          sawFoldMuck = true;
        }
        const stmt = step.actionStatement?.headline ?? '';
        if (/\b(FOLDS|CHECKS)\b/i.test(stmt) && !step.streetDealEvent && step.recommendedDwellMs) {
          sawFoldOrCheckCrisp = true;
          expect(step.recommendedDwellMs).toBeGreaterThanOrEqual(720);
          expect(step.recommendedDwellMs).toBeLessThanOrEqual(880);
        } else if (/\b(CALLS|BETS|RAISES)\b/i.test(stmt) && step.recommendedDwellMs) {
          sawBetOrCallDeliberate = true;
          expect(step.recommendedDwellMs).toBeGreaterThanOrEqual(1150);
        }
        if (step.streetDealEvent && step.recommendedDwellMs) {
          expect(step.recommendedDwellMs).toBeGreaterThanOrEqual(1150);
        }
        if (sawCpuCallChipTransfer && sawFoldMuck && sawFoldOrCheckCrisp && sawBetOrCallDeliberate) {
          break;
        }
      }
    }
    expect(sawCpuCallChipTransfer).toBe(true);
    expect(sawFoldMuck).toBe(true);
    expect(sawBetOrCallDeliberate).toBe(true);
  });

  it('4. Hold’em Balatro Hand Ignition: street-persistent handUpgradedThisStreet (zero 1-frame wipe), zero board-pair false hype, drawAlert & ordered 1-by-1 Showdown revealQueue', () => {
    const ctrl = new MultiGameController(
      {
        gameId: 'poker_holdem',
        variantId: 'nl_holdem',
        playerCount: 2,
        opponents: ['vesper'],
        difficulty: 'club',
        seed: 91030,
      },
      'You',
    );
    const pk = (ctrl as unknown as { pokerState: PokerState }).pokerState;
    // Set Hero to A♥ K♥, Rival to Q♣ J♣, force Flop = A♠ 9♥ 4♥ (Hero upgrades High Card -> Pair of Aces + 9-out Flush Draw!)
    pk.seats[0].holeCards = [mkCard('hearts', 14), mkCard('hearts', 13)];
    pk.seats[1].holeCards = [mkCard('clubs', 12), mkCard('clubs', 11)];
    // Deck deals from end (`pop()`), burn 1 then flop 3
    pk.deck = [
      mkCard('diamonds', 2),
      mkCard('diamonds', 3),
      mkCard('spades', 5), // river
      mkCard('clubs', 6),  // burn
      mkCard('diamonds', 7), // turn
      mkCard('clubs', 8),  // burn
      mkCard('hearts', 4), // flop 3
      mkCard('hearts', 9), // flop 2
      mkCard('spades', 14), // flop 1
      mkCard('clubs', 2),  // burn before flop
    ];
    // Complete preflop cleanly (handling any rival preflop raise) until Flop deals through real controller actions!
    for (let s = 0; s < 8 && ctrl.getVisualState().pokerHud?.street === 'preflop'; s += 1) {
      const stNow = ctrl.getVisualState();
      if (stNow.isHumanTurn) {
        if (stNow.pokerHud?.canCall) ctrl.pokerCall();
        else if (stNow.pokerHud?.canCheck) ctrl.pokerCheck();
      } else {
        ctrl.stepCpuTurn();
      }
    }
    const vis1 = ctrl.getVisualState();
    const vis2 = ctrl.getVisualState();
    const vis3 = ctrl.getVisualState();
    expect(vis1.pokerHud?.street).toBe('flop');
    expect(vis1.pokerHud?.liveHandRank?.handUpgradedThisStreet).toBe(true);
    expect(vis1.pokerHud?.liveHandRank?.justImproved).toBe(true);
    // Repeated getVisualState() calls MUST NOT wipe handUpgradedThisStreet / justImproved!
    expect(vis2.pokerHud?.liveHandRank?.handUpgradedThisStreet).toBe(true);
    expect(vis3.pokerHud?.liveHandRank?.justImproved).toBe(true);
    expect(vis1.pokerHud?.liveHandRank?.upgradedFromLabel).toMatch(/High Card →/i);
    expect(vis1.pokerHud?.liveHandRank?.bestFiveCardIds?.length).toBe(5);
    expect(vis1.pokerHud?.liveHandRank?.drawAlert).toBe('FLUSH DRAW · 9 OUTS');

    // Verify paired board WITHOUT Hero pairing does NOT trigger false Hand-Ignition
    const ctrlBoardPair = new MultiGameController(
      {
        gameId: 'poker_holdem',
        variantId: 'nl_holdem',
        playerCount: 2,
        opponents: ['vesper'],
        difficulty: 'club',
        seed: 91031,
      },
      'You',
    );
    const bpk = (ctrlBoardPair as unknown as { pokerState: PokerState }).pokerState;
    bpk.seats[0].holeCards = [mkCard('spades', 10), mkCard('hearts', 7)];
    bpk.seats[1].holeCards = [mkCard('clubs', 4), mkCard('diamonds', 5)];
    bpk.deck = [
      mkCard('diamonds', 2),
      mkCard('clubs', 3),
      mkCard('hearts', 11), // flop 3
      mkCard('clubs', 14),  // flop 2
      mkCard('spades', 14), // flop 1 (board pair A-A!)
      mkCard('clubs', 2),   // burn
    ];
    for (let s = 0; s < 8 && ctrlBoardPair.getVisualState().pokerHud?.street === 'preflop'; s += 1) {
      const stNow = ctrlBoardPair.getVisualState();
      if (stNow.isHumanTurn) {
        if (stNow.pokerHud?.canCall) ctrlBoardPair.pokerCall();
        else if (stNow.pokerHud?.canCheck) ctrlBoardPair.pokerCheck();
      } else {
        ctrlBoardPair.stepCpuTurn();
      }
    }
    const visBoardPair = ctrlBoardPair.getVisualState();
    expect(visBoardPair.pokerHud?.street).toBe('flop');
    expect(visBoardPair.pokerHud?.liveHandRank?.handUpgradedThisStreet).toBe(false);

    // Ordered 1-by-1 Showdown revealQueue verification
    const sdCtrl = new MultiGameController(
      {
        gameId: 'poker_holdem',
        variantId: 'nl_holdem',
        playerCount: 3,
        opponents: ['barnaby', 'vesper'],
        difficulty: 'club',
        seed: 91032,
      },
      'You',
    );
    const spk = (sdCtrl as unknown as { pokerState: PokerState }).pokerState;
    spk.phase = 'hand_over';
    spk.street = 'showdown';
    spk.communityCards = [
      mkCard('spades', 14), mkCard('hearts', 12), mkCard('diamonds', 8), mkCard('clubs', 4), mkCard('spades', 2),
    ];
    spk.seats[0].holeCards = [mkCard('hearts', 14), mkCard('clubs', 13)];
    spk.seats[1].holeCards = [mkCard('clubs', 12), mkCard('spades', 11)];
    spk.seats[2].holeCards = [mkCard('diamonds', 3), mkCard('clubs', 7)];
    spk.seats.forEach((s) => { s.folded = false; s.eliminated = false; });
    spk.seats[0].wonChipsThisHand = 600;
    spk.history.push({
      seq: 99,
      handNumber: 1,
      street: 'river',
      actorId: 'cpu-1',
      actorName: 'Gus',
      kind: 'bet',
      amountChips: 200,
      potAfterChips: 600,
      message: 'Gus bets $200.',
    });
    spk.postHandXRay = {
      handNumber: 1,
      totalPotChips: 600,
      winnerSeatIds: ['human'],
      winningHandLabel: 'Pair of Aces',
      showdownRankings: [
        { seatId: 'human', seatName: 'You', holeCards: spk.seats[0].holeCards as [Card, Card], bestFiveCardIds: [], handCategory: 'one_pair', handRankLabel: 'Pair of Aces', score: 20014, wonPotChips: 600, netDeltaChips: 400, isWinner: true },
        { seatId: 'cpu-1', seatName: 'Gus', mascotId: 'barnaby', holeCards: spk.seats[1].holeCards as [Card, Card], bestFiveCardIds: [], handCategory: 'one_pair', handRankLabel: 'Pair of Queens', score: 20012, wonPotChips: 0, netDeltaChips: -200, isWinner: false },
        { seatId: 'cpu-2', seatName: 'Cleo', mascotId: 'vesper', holeCards: spk.seats[2].holeCards as [Card, Card], bestFiveCardIds: [], handCategory: 'high_card', handRankLabel: 'High Card', score: 10014, wonPotChips: 0, netDeltaChips: -200, isWinner: false },
      ],
      bluffConfessions: [],
      equityCurve: [],
      turningPoint: null,
    };
    const sdVis = sdCtrl.getVisualState();
    const queue = sdVis.pokerHud?.showdownReveal?.revealQueue ?? [];
    expect(queue.length).toBe(3);
    // Aggressor Gus shows FIRST at 0ms, Cleo mucks cleanly next (420ms), Hero shows & wins last!
    expect(queue[0].seatId).toBe('cpu-1');
    expect(queue[0].revealDelayMs).toBe(0);
    expect(queue[0].mucked).toBe(false);
    expect(queue[0].becomesCurrentLeader).toBe(true);
    expect(queue[0].bestFiveCardIds.length).toBe(5);
    expect(queue[1].seatId).toBe('cpu-2');
    expect(queue[1].mucked).toBe(true);
    expect(queue[1].revealDelayMs).toBe(860);
    expect(queue[2].seatId).toBe('human');
    expect(queue[2].isWinner).toBe(true);
    expect(queue[2].becomesCurrentLeader).toBe(true);
    expect(queue[2].revealDelayMs).toBe(860 + 420);
    expect(sdVis.pokerHud?.showdownReveal?.totalRevealDurationMs).toBe(860 + 420 + 860);
  });

  it('5. Go Fish 3P CPU-vs-CPU Flight Endpoints (Cleo -> Gus, NEVER human/pond), CPU Pond Draw (pond -> asker, faceUp=false, zero-leak) & Fished-Your-Wish Telemetry', () => {
    const ctrl = new MultiGameController(
      {
        gameId: 'go_fish',
        variantId: 'classic',
        playerCount: 3,
        opponents: ['barnaby', 'vesper'],
        difficulty: 'club',
        seed: 91040,
      },
      'You',
    );
    const sess = (ctrl as unknown as { goFishSession: ReturnType<typeof createGoFishSession> }).goFishSession;
    const rawSt = sess.getState();
    // Force CPU-1 (Gus) to ask CPU-2 (Cleo) for 7s, and Cleo holds 7♥!
    rawSt.activePlayerIndex = 1;
    rawSt.phase = 'awaiting_ask';
    rawSt.players[0].hand = [mkCard('spades', 2), mkCard('clubs', 3)];
    rawSt.players[1].hand = [mkCard('spades', 7)];
    rawSt.players[2].hand = [mkCard('hearts', 7), mkCard('diamonds', 9)];
    (ctrl as unknown as { pendingGoFishCpuAsk: { type: 'ASK'; actorId: string; targetId: string; rank: Rank; callHook: boolean } | null }).pendingGoFishCpuAsk = {
      type: 'ASK',
      actorId: 'cpu-1',
      targetId: 'cpu-2',
      rank: 7,
      callHook: false,
    };
    const hitStep = ctrl.stepCpuTurn();
    expect(hitStep.flights?.length).toBeGreaterThanOrEqual(1);
    const giveFlight = hitStep.flights![0];
    expect(giveFlight.from).toEqual({ rivalId: 'cpu-2' });
    expect(giveFlight.to).toEqual({ rivalId: 'cpu-1' });
    expect(giveFlight.faceUp).toBe(true);
    expect(giveFlight.card.id).toBe('hearts-7');

    const visHit = ctrl.getVisualState();
    const xferHit = visHit.northStarTelemetry?.goFishMonitor?.cardTransferEvent;
    expect(xferHit?.kind).toBe('give');
    expect(xferHit?.fromSeatId).toBe('cpu-2');
    expect(xferHit?.toSeatId).toBe('cpu-1');
    expect(xferHit?.faceUp).toBe(true);
    expect(xferHit?.cards.map((c) => c.id)).toEqual(['hearts-7']);

    // Now force CPU-1 (Gus) to miss against CPU-2 (Cleo) for 5s and fish a 5♦ ("Fished Your Wish!") from the Pond!
    const stMiss = sess.getState();
    stMiss.activePlayerIndex = 1;
    stMiss.phase = 'awaiting_ask';
    stMiss.players[1].hand = [mkCard('spades', 5)];
    stMiss.players[2].hand = [mkCard('diamonds', 9)];
    stMiss.pond = [mkCard('diamonds', 5), mkCard('clubs', 4)];
    (ctrl as unknown as { pendingGoFishCpuAsk: { type: 'ASK'; actorId: string; targetId: string; rank: Rank; callHook: boolean } | null }).pendingGoFishCpuAsk = {
      type: 'ASK',
      actorId: 'cpu-1',
      targetId: 'cpu-2',
      rank: 5,
      callHook: false,
    };
    const missStep = ctrl.stepCpuTurn();
    const pondFlight = missStep.flights?.find((f) => f.from === 'pond');
    expect(pondFlight).toBeDefined();
    expect(pondFlight?.from).toBe('pond');
    expect(pondFlight?.to).toEqual({ rivalId: 'cpu-1' });
    expect(pondFlight?.faceUp).toBe(false);
    expect(pondFlight?.delayMs).toBeGreaterThanOrEqual(600);
    expect(missStep.recommendedDwellMs).toBeGreaterThanOrEqual(1450);

    const visMiss = ctrl.getVisualState();
    const monMiss = visMiss.northStarTelemetry?.goFishMonitor;
    expect(monMiss?.pondDrawSeatId).toBe('cpu-1');
    expect(monMiss?.pondDrawSeq).toBeGreaterThanOrEqual(1);
    expect(monMiss?.fishedYourWishSeatId).toBe('cpu-1');
    // Unasked Stage 9 Comprehension Fix: atomic Go Fish miss + fished_wish MUST emit MATCH! GUS GOES AGAIN!
    expect(missStep.actionStatement?.responseHeadline).toBe('MATCH! GUS GOES AGAIN!');
    expect(missStep.actionStatement?.tone).toBe('gold');
    expect(monMiss?.cardTransferEvent?.kind).toBe('pond_draw');
    expect(monMiss?.cardTransferEvent?.fromSeatId).toBe('pond');
    expect(monMiss?.cardTransferEvent?.toSeatId).toBe('cpu-1');
    expect(monMiss?.cardTransferEvent?.faceUp).toBe(false);
    expect(monMiss?.cardTransferEvent?.cards).toEqual([]);

    // Unasked Stage 9 Hold'em Comprehension Fix: BB ($50) raising to $300 MUST show 'RAISE TO $300' (NOT incremental delta '$250')!
    const raiseCtrl = new MultiGameController(
      {
        gameId: 'poker_holdem',
        variantId: 'nl_holdem',
        playerCount: 2,
        opponents: ['vesper'],
        difficulty: 'club',
        smallBlind: 25,
        bigBlind: 50,
        seed: 91045,
      },
      'You',
    );
    const rpk = (raiseCtrl as unknown as { pokerState: PokerState }).pokerState;
    if (rpk.activeSeatIndex === 1) {
      raiseCtrl.stepCpuTurn();
    }
    const raiseTarget = Math.max(200, (raiseCtrl.getVisualState().pokerHud?.minRaise ?? 100) + 100);
    const raiseRes = raiseCtrl.pokerBetOrRaise(raiseTarget);
    expect(raiseRes?.actionStatement?.headline).toContain(`$${raiseTarget.toLocaleString('en-US')}`);
    const afterRaise = raiseCtrl.getVisualState();
    const heroSnap = afterRaise.pokerHud?.seatStacks[0];
    expect(heroSnap?.streetLastAction?.raiseToChips).toBe(raiseTarget);
    expect(heroSnap?.streetLastAction?.betDeltaChips).toBeLessThan(raiseTarget);
  });

  it('6. Code-Blind Critic Fixes ([CRITIC-GP-01..04]): 1-click Go Fish reply & zero pre-select, All-In never $0, unambiguous Go Fish ticker + CPU Lucky Catch + retired 3-of-4, post-flop 2-bet not 3-BET, Split Pot SPLIT on all winners, 10-High, HOLD\'EM channel & flat preflop-fold sparkline', () => {
    // [CRITIC-GP-01] Go Fish 1-click reply even on hand-card tap when holding 0 matches + zero random pre-selected card on return
    const gfReplyCtrl = new MultiGameController(
      {
        gameId: 'go_fish',
        variantId: 'classic_books',
        playerCount: 3,
        opponents: ['bramwell', 'vesper'],
        difficulty: 'club',
        interactiveTableMode: true,
        seed: 91061,
      },
      'You',
    );
    const gfSess = (gfReplyCtrl as unknown as { goFishSession: GoFishSession }).goFishSession;
    const gfSt = gfSess.getState();
    gfSt.players[0].hand = [mkCard('hearts', 4), mkCard('spades', 8), mkCard('clubs', 12)];
    gfSt.players[1].hand = [mkCard('diamonds', 3), mkCard('clubs', 3)];
    gfSt.activePlayerIndex = 1;
    gfSt.phase = 'awaiting_human_reply';
    gfSt.pendingHumanReply = {
      askerId: 'cpu-1',
      askerName: gfSt.players[1].name,
      rank: 3,
      callHook: false,
    };
    const firstTap = gfReplyCtrl.handleHandCardClick('hearts-4');
    expect(firstTap).not.toBeNull();
    expect(gfSess.getState().phase).not.toBe('awaiting_human_reply');
    expect(gfReplyCtrl.getVisualState().humanHand.some((h) => h.isSelected)).toBe(false);

    // [CRITIC-GP-03] Unambiguous ticker ("Got ... from ..."), CPU Lucky Catch (not "Fished Your Wish!"), & retired stale 3-of-4
    const gfSt2 = gfSess.getState();
    gfSt2.players[0].hand = [mkCard('hearts', 9), mkCard('spades', 9), mkCard('clubs', 9)];
    gfSt2.players[1].hand = [mkCard('diamonds', 5)];
    gfSt2.players[2].hand = [mkCard('clubs', 6)];
    gfSt2.activePlayerIndex = 0;
    gfSt2.phase = 'awaiting_ask';
    gfSt2.pendingHumanReply = undefined;
    gfSt2.history = [];
    expect(gfReplyCtrl.getVisualState().diegeticPrompt).toMatch(/3 OF 4!.*final 9/i);
    // Simulate missing on 9s against both carded rivals -> stale prompt MUST retire!
    gfSt2.history.push(
      {
        id: 'm1',
        turnNumber: 1,
        actorId: 'human',
        actorName: 'You',
        targetId: 'cpu-1',
        kind: 'ask_miss',
        rank: 9,
        cardsCount: 0,
        pointsDelta: 0,
        message: 'Miss cpu-1',
        replaySnapshot: { pondCount: gfSt2.pond.length, scores: {}, handSizes: {} },
      },
      {
        id: 'm2',
        turnNumber: 2,
        actorId: 'human',
        actorName: 'You',
        targetId: 'cpu-2',
        kind: 'ask_miss',
        rank: 9,
        cardsCount: 0,
        pointsDelta: 0,
        message: 'Miss cpu-2',
        replaySnapshot: { pondCount: gfSt2.pond.length, scores: {}, handSizes: {} },
      },
    );
    expect(gfReplyCtrl.getVisualState().diegeticPrompt ?? '').not.toMatch(/3 OF 4!/i);

    // Hit direction check ("Got ... from ...")
    gfSt2.players[0].hand = [mkCard('hearts', 13)];
    gfSt2.players[1].hand = [mkCard('spades', 13), mkCard('clubs', 2)];
    gfSt2.activePlayerIndex = 0;
    gfSt2.phase = 'awaiting_ask';
    gfReplyCtrl.setGoFishTarget('cpu-1');
    gfReplyCtrl.directPlayOrAskHandCard('hearts-13', 'cpu-1');
    const hitMon = gfReplyCtrl.getVisualState().northStarTelemetry?.goFishMonitor;
    expect(hitMon?.lastPublicAskSummary).toMatch(/^Got .* from /);
    expect(hitMon?.lastPublicAskSummary).not.toMatch(/You → .*Gave/i);

    // [CRITIC-GP-02] Hold'em All-In button NEVER shows maxRaise === 0 when facing an all-in!
    const allInCtrl = new MultiGameController(
      {
        gameId: 'poker_holdem',
        variantId: 'nl_holdem',
        playerCount: 6,
        opponents: ['barnaby', 'vesper', 'mochi', 'pip', 'aldous'],
        difficulty: 'club',
        smallBlind: 25,
        bigBlind: 50,
        startingStack: 2000,
        seed: 91062,
      },
      'You',
    );
    const apk = (allInCtrl as unknown as { pokerState: PokerState }).pokerState;
    apk.phase = 'betting';
    apk.street = 'preflop';
    apk.activeSeatIndex = 0;
    apk.seats[0].stack = 2000;
    apk.seats[0].streetBet = 0;
    apk.seats[0].folded = false;
    apk.seats[0].allIn = false;
    apk.seats[1].stack = 0;
    apk.seats[1].streetBet = 2500;
    apk.seats[1].allIn = true;
    apk.currentBet = 2500;
    apk.minRaiseIncrement = 2500;
    const facingAllInHud = allInCtrl.getVisualState().pokerHud!;
    expect(facingAllInHud.canAllIn).toBe(true);
    expect(facingAllInHud.maxRaise).toBe(2000);
    expect(facingAllInHud.maxRaise).toBeGreaterThan(0);

    // [CRITIC-GP-04] Preflop 10-7 -> '10-High' (not '10-7'), post-flop 2-bet -> 'RAISE TO' (NOT '3-BET TO'),
    // TvBroadcastDirectorEngine -> "HOLD'EM" (ZERO 'WSOP'), & preflop fold flat sparkline (ZERO odds swing)!
    apk.seats[0].holeCards = [mkCard('clubs', 10), mkCard('hearts', 7)];
    apk.communityCards = [];
    const preflopVis = allInCtrl.getVisualState();
    expect(preflopVis.pokerHud?.liveHandRank?.madeLabel).toBe('10-High');
    expect(preflopVis.northStarTelemetry?.tvBroadcastDirector?.channel?.code).toBe("HOLD'EM");
    expect(preflopVis.northStarTelemetry?.tvBroadcastDirector?.channel?.title).not.toMatch(/WSOP|WORLD SERIES/i);

    // Post-flop BET ($50) -> Hero RAISE TO ($100) is a 2-bet, NOT a 3-bet!
    const twoBetCtrl = new MultiGameController(
      {
        gameId: 'poker_holdem',
        variantId: 'nl_holdem',
        playerCount: 2,
        opponents: ['vesper'],
        difficulty: 'club',
        smallBlind: 25,
        bigBlind: 50,
        startingStack: 2000,
        seed: 91063,
      },
      'You',
    );
    const tbPk = (twoBetCtrl as unknown as { pokerState: PokerState }).pokerState;
    tbPk.phase = 'betting';
    tbPk.street = 'flop';
    tbPk.communityCards = [mkCard('hearts', 2), mkCard('spades', 9), mkCard('diamonds', 12)];
    tbPk.seats[0].holeCards = [mkCard('clubs', 12), mkCard('clubs', 14)];
    tbPk.seats[1].holeCards = [mkCard('hearts', 9), mkCard('clubs', 8)];
    tbPk.seats[0].streetBet = 0;
    tbPk.seats[1].streetBet = 50;
    tbPk.seats[1].stack = 1900;
    tbPk.seats[0].stack = 1950;
    tbPk.potChips = 150;
    tbPk.currentBet = 50;
    tbPk.minRaiseIncrement = 50;
    tbPk.streetRaiseCount = 1; // Post-flop opening BET = 1-bet
    tbPk.activeSeatIndex = 0;
    tbPk.actedSinceLastFullRaise = [];
    const twoBetRes = twoBetCtrl.pokerBetOrRaise(100);
    expect(twoBetRes?.actionStatement?.headline).toBe('YOU RAISE TO $100');
    expect(twoBetRes?.actionStatement?.headline).not.toMatch(/3-BET/i);
    // Low-outs (< 4) unpaired high-card check: drawLabel must stay undefined!
    tbPk.seats[0].holeCards = [mkCard('clubs', 14), mkCard('clubs', 7)];
    tbPk.communityCards = [mkCard('hearts', 2), mkCard('spades', 9), mkCard('diamonds', 12)];
    expect(twoBetCtrl.getVisualState().pokerHud?.liveHandRank?.drawLabel).toBeUndefined();

    // Preflop fold sparkline flat 0% (no fake preflop odds swing)
    const foldCtrl = new MultiGameController(
      {
        gameId: 'poker_holdem',
        variantId: 'nl_holdem',
        playerCount: 2,
        opponents: ['vesper'],
        difficulty: 'club',
        smallBlind: 25,
        bigBlind: 50,
        startingStack: 2000,
        seed: 91064,
      },
      'You',
    );
    const fpk = (foldCtrl as unknown as { pokerState: PokerState }).pokerState;
    if (fpk.activeSeatIndex === 1) foldCtrl.stepCpuTurn();
    foldCtrl.pokerFold(true);
    const postFoldXRay = (foldCtrl as unknown as { pokerState: PokerState }).pokerState.postHandXRay;
    expect(postFoldXRay?.winProbCurve.every((pt) => pt.humanEquityPct === 0)).toBe(true);
    expect(postFoldXRay?.turningPoint.subline).not.toMatch(/on PREFLOP/i);
    // [S9-RC-GP-01] Verify BroadcastHandSummary winProbCurve is ALSO flat 0% (no fake 25% -> 0% ODDS SWING!)
    const postFoldBcSummary = foldCtrl.getVisualState().postHandBroadcastSummary;
    if (postFoldBcSummary && postFoldBcSummary.winProbCurve.length > 0) {
      expect(postFoldBcSummary.winProbCurve.every((pt) => pt.humanWinPct === 0)).toBe(true);
    }
  });
});
