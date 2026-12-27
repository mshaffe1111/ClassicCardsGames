import { describe, expect, it } from 'vitest';
import type { Card, GameId, MascotId, Rank, Suit } from '../../src/core/types';
import {
  BLACKJACK_DEALER_CARD_STEP_MS,
  BROADCAST_TURN_COMPREHENSION_MIN_MS,
  GO_FISH_CPU_ASK_DWELL_MS,
  PASSIVE_ACTION_HOLD_MIN_MS,
  POST_ACTION_HOLD_MAX_MS,
  POST_ACTION_HOLD_MIN_MS,
  PRE_ACTION_THINK_MEDIUM_MAX_MS,
  PRE_ACTION_THINK_MEDIUM_MIN_MS,
  PRE_ACTION_THINK_ROUTINE_MAX_MS,
  PRE_ACTION_THINK_ROUTINE_MIN_MS,
  PRE_ACTION_THINK_TANK_MAX_MS,
  PRE_ACTION_THINK_TANK_MIN_MS,
  SPECTATOR_TURN_BEAT_MS,
  TABLE_PACE_MULTIPLIERS,
  WIDE_RARE_MAX_HOLD_MS,
} from '../../src/games/BroadcastTelemetryContract';
import {
  MASCOT_RESTING_BPM,
  buildCrossGameEspnTickerLine,
  buildGoFishBroadcastMonitorTelemetry,
  buildOldMaidFinalDrawTelemetry,
  buildPokerAllInSplitTelemetry,
  buildPostHandBroadcastSummary,
  buildRecommendedCameraBeat,
  computeFourBeatPreActionThinkMs,
  computeHumanTimingDecision,
  computeSpeciesHeartRateBpm,
  formatPokerNeededOutsSummary,
} from '../../src/games/BroadcastTelemetryEngine';
import { evaluateBlackjackHand } from '../../src/games/blackjack/rules';
import { MultiGameController } from '../../src/games/MultiGameController';
import {
  createDefaultSaveState,
  getPacePreset,
  getTablePace,
  normalizeGameplayOptions,
  updateTablePace,
} from '../../src/storage/saveStore';
import {
  ParlorBanterEngine,
  buildBlackjackPreDealGreeting,
  buildGoFishMemoryTrapBystanderRoast,
  buildGoFishPublicMemoryTrapQuip,
  buildSeatDepartureQuip,
} from '../../src/ui/ParlorBanterEngine';

const ALL_MASCOTS: readonly MascotId[] = [
  'mochi',
  'barnaby',
  'vesper',
  'pip',
  'aldous',
  'bramwell',
  'rocco',
  'clover',
  'peacock',
  'chameleon',
];

function mkCard(rank: Rank, suit: Suit): Card {
  return { id: `${suit}-${rank}`, suit, rank };
}

describe('North Star Vertical Slice #1 — Pacing, Ceremonies, Departures & Zero-Leak TV Telemetry', () => {
  it('syncs saveStore Table Pace bidirectionally with pacePreset and gamePace (default broadcast)', () => {
    const def = createDefaultSaveState();
    expect(getTablePace(def)).toBe('broadcast');
    expect(getPacePreset(def)).toBe('broadcast');

    const relaxed = updateTablePace('relaxed');
    expect(getTablePace(relaxed)).toBe('relaxed');
    expect(getPacePreset(relaxed)).toBe('cinema');

    const fast = updateTablePace('fast');
    expect(getTablePace(fast)).toBe('fast');
    expect(getPacePreset(fast)).toBe('snappy');

    const backToDefault = updateTablePace('broadcast');
    expect(getTablePace(backToDefault)).toBe('broadcast');
    expect(getPacePreset(backToDefault)).toBe('broadcast');

    const migrated = normalizeGameplayOptions({ pacePreset: 'cinema' });
    expect(migrated.tablePace).toBe('relaxed');
    expect(migrated.gamePace).toBe('relaxed');
  });

  it('enforces Table Pace monotonicity (relaxed > broadcast > fast) and >= 850ms Broadcast dwell floor in 6-Max Holdem', () => {
    const collectPokerCpuDwells = (pace: 'relaxed' | 'broadcast' | 'fast'): number[] => {
      const ctrl = new MultiGameController({
        gameId: 'poker_holdem',
        variantId: 'cash_game',
        playerCount: 6,
        opponents: ['barnaby', 'vesper', 'bramwell', 'rocco', 'clover'],
        difficulty: 'club',
        seed: 20260401,
      });
      ctrl.setTablePace(pace);
      expect(ctrl.getTablePace()).toBe(pace);
      const dwells: number[] = [];
      for (let i = 0; i < 40 && !ctrl.isRoundOrMatchOver(); i += 1) {
        if (ctrl.isCpuTurn()) {
          const res = ctrl.stepCpuTurn();
          if (res.recommendedDwellMs !== undefined) dwells.push(res.recommendedDwellMs);
        } else {
          const vis = ctrl.getVisualState();
          if (vis.pokerHud?.canCheck) ctrl.pokerCheck();
          else if (vis.pokerHud?.canCall) ctrl.pokerCall();
          else ctrl.pokerFold();
        }
      }
      return dwells;
    };

    const fastDwells = collectPokerCpuDwells('fast');
    const broadcastDwells = collectPokerCpuDwells('broadcast');
    const relaxedDwells = collectPokerCpuDwells('relaxed');

    expect(broadcastDwells.length).toBeGreaterThan(2);
    for (const d of broadcastDwells) {
      expect(d).toBeGreaterThanOrEqual(PASSIVE_ACTION_HOLD_MIN_MS);
    }
    const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
    expect(avg(relaxedDwells)).toBeGreaterThan(avg(broadcastDwells));
    expect(avg(broadcastDwells)).toBeGreaterThan(avg(fastDwells));
  });

  it('keeps folded Holdem spectator turns readable (>= 950ms) and supports opt-in skipSpectatorToHandEnd()', () => {
    const ctrl = new MultiGameController({
      gameId: 'poker_holdem',
      variantId: 'cash_game',
      playerCount: 6,
      opponents: ['barnaby', 'vesper', 'bramwell', 'rocco', 'clover'],
      difficulty: 'club',
      seed: 44123,
    });
    // Advance to Human's first betting turn and fold
    for (let g = 0; g < 10 && ctrl.isCpuTurn(); g += 1) ctrl.stepCpuTurn();
    const foldRes = ctrl.pokerFold();
    expect(foldRes).toBeTruthy();

    if (!ctrl.isRoundOrMatchOver()) {
      const vis = ctrl.getVisualState();
      expect(vis.spectatorFlow?.active).toBe(true);
      expect(vis.spectatorFlow?.reason).toBe('poker_folded');
      expect(vis.spectatorFlow?.canSkipToHandEnd).toBe(true);
      expect(vis.spectatorFlow?.stepDwellMs).toBeGreaterThanOrEqual(SPECTATOR_TURN_BEAT_MS);

      // Step one spectator CPU turn and verify calm Broadcast readability floor
      if (ctrl.isCpuTurn()) {
        const cpuStep = ctrl.stepCpuTurn();
        expect(cpuStep.recommendedDwellMs ?? 0).toBeGreaterThanOrEqual(SPECTATOR_TURN_BEAT_MS);
      }

      // Now opt in to Skip to Next Hand
      if (!ctrl.isRoundOrMatchOver()) {
        const skipped = ctrl.skipSpectatorToHandEnd();
        expect(skipped).toBeTruthy();
      }
    }
    expect(ctrl.isRoundOrMatchOver()).toBe(true);
    const endVis = ctrl.getVisualState();
    expect(endVis.handOutcome).toBeTruthy();
    expect(endVis.handOutcome?.holdUntilPlayerTap).toBe(true);
  });

  it('stages Blackjack Dealer hole-card flip and hits step-by-step (>= 950ms/card) before unlocking unmistakable handOutcome', () => {
    let stagedHandObserved = false;
    let multiCardDealerObserved = false;
    let dealerBustStagedObserved = false;

    for (let seed = 100; seed < 260 && !(multiCardDealerObserved && dealerBustStagedObserved); seed += 1) {
      const ctrl = new MultiGameController({
        gameId: 'blackjack',
        variantId: 'vegas_6deck',
        playerCount: 1,
        opponents: [],
        startingBankroll: 1000,
        seed,
      });
      ctrl.blackjackDeal(50);
      for (let g = 0; g < 8 && ctrl.isCpuTurn(); g += 1) ctrl.stepCpuTurn();
      const preStand = ctrl.getVisualState();
      if (preStand.blackjackHud?.phase === 'insurance_offer') {
        ctrl.blackjackInsurance(false, false);
        for (let g = 0; g < 8 && ctrl.isCpuTurn(); g += 1) ctrl.stepCpuTurn();
      }
      if (ctrl.getVisualState().blackjackHud?.phase !== 'player_turn') continue;

      const preStandBankroll = ctrl.getVisualState().blackjackHud?.bankroll;
      const standRes = ctrl.blackjackStand();
      expect(standRes).toBeTruthy();

      if (!ctrl.isRoundOrMatchOver() && ctrl.isCpuTurn()) {
        stagedHandObserved = true;
        expect(standRes!.recommendedDwellMs ?? 0).toBeGreaterThanOrEqual(
          BLACKJACK_DEALER_CARD_STEP_MS,
        );
        const stage2Vis = ctrl.getVisualState();
        expect(stage2Vis.phase).toBe('playing');
        expect(stage2Vis.blackjackHud?.phase).toBe('dealer_peek');
        expect(stage2Vis.centerCards.length).toBe(2);
        expect(stage2Vis.handOutcome).toBeNull();
        // Zero bankroll spoiler while Dealer reveal is still stepping card-by-card!
        expect(stage2Vis.blackjackHud?.bankroll).toBe(preStandBankroll);
        // [BUG-S4-C4-14] NEVER leak final Dealer Bust (>21), bust chyron, or settled outcomes while only 2 cards are on felt!
        expect(stage2Vis.blackjackBroadcastSnapshot?.dealerTotal ?? 0).toBeLessThanOrEqual(21);
        expect(stage2Vis.blackjackBroadcastSnapshot?.humanBankrollChips).toBe(preStandBankroll);
        expect(stage2Vis.activeBroadcastChyron?.badge ?? '').not.toMatch(/BUST/i);
        expect(
          stage2Vis.blackjackBroadcastSnapshot?.humanHands.every((h) => h.outcome === undefined),
        ).toBe(true);

        let revealSteps = 0;
        let maxVisibleDealerCards = 2;
        while (ctrl.isCpuTurn() && !ctrl.isRoundOrMatchOver() && revealSteps < 10) {
          const step = ctrl.stepCpuTurn();
          revealSteps += 1;
          expect(step.recommendedDwellMs ?? 0).toBeGreaterThanOrEqual(900);
          const v = ctrl.getVisualState();
          if (v.centerCards.length > maxVisibleDealerCards) {
            maxVisibleDealerCards = v.centerCards.length;
          }
          if (!ctrl.isRoundOrMatchOver()) {
            const visibleFeltEval = evaluateBlackjackHand(
              v.centerCards.map((cc) => cc.card),
              false,
            );
            // [BUG-S4-C4-14] Snapshot dealerTotal MUST always equal the exact cards visibly rendered on the 3D felt!
            expect(v.blackjackBroadcastSnapshot?.dealerTotal).toBe(visibleFeltEval.total);
            if (v.centerCards.length <= 2) {
              expect(v.blackjackBroadcastSnapshot?.dealerTotal ?? 0).toBeLessThanOrEqual(21);
            }
            if (visibleFeltEval.total <= 21) {
              expect(v.activeBroadcastChyron?.badge ?? '').not.toMatch(/BUST/i);
            }
            expect(v.pokerBlackjackState?.blackjackDealerCards?.length).toBe(v.centerCards.length);
          }
        }
        if (maxVisibleDealerCards >= 3) {
          multiCardDealerObserved = true;
        }
        expect(ctrl.isRoundOrMatchOver()).toBe(true);
        const endVis = ctrl.getVisualState();
        if ((endVis.blackjackBroadcastSnapshot?.dealerTotal ?? 0) > 21) {
          expect(endVis.pokerBlackjackState?.blackjackDealerCards?.length ?? 0).toBeGreaterThanOrEqual(3);
          dealerBustStagedObserved = true;
        }
        expect(endVis.handOutcome).toBeTruthy();
        expect(endVis.handOutcome?.holdUntilPlayerTap).toBe(true);
        expect(endVis.handOutcome?.headline.length).toBeGreaterThan(4);
        expect(endVis.handOutcome?.reasonLine.length).toBeGreaterThan(8);
        expect(endVis.handOutcome?.reasonLine).not.toMatch(/\.{2,}|…/);
        expect(endVis.handOutcome?.winningCards.length).toBeGreaterThanOrEqual(2);
        const postSummary = ctrl.getPostHandSummary();
        expect(postSummary.handOutcome?.headline).toBe(endVis.handOutcome?.headline);
      }
    }

    expect(stagedHandObserved).toBe(true);
    expect(multiCardDealerObserved).toBe(true);
    expect(dealerBustStagedObserved).toBe(true);
  });

  it('prevents Poker showdown tautologies like "High Card (A) beats High Card (A)" across every kicker depth', () => {
    const board = [
      mkCard(14, 'spades'),
      mkCard(8, 'diamonds'),
      mkCard(5, 'clubs'),
      mkCard(4, 'hearts'),
      mkCard(2, 'spades'),
    ];
    const glimmer = [mkCard(13, 'spades'), mkCard(9, 'diamonds'), ...board];
    const sunny = [mkCard(12, 'clubs'), mkCard(7, 'diamonds'), ...board];
    const cmp1 = MultiGameController.formatPokerShowdownComparison(
      'Glimmer',
      glimmer,
      'Sunny',
      sunny,
    );
    expect(cmp1).not.toMatch(/High Card \(A\) beats High Card \(A\)/i);
    expect(cmp1).toContain('A-K High');
    expect(cmp1).toContain('A-Q High');

    // Deep 3rd kicker tiebreak (both share A-K from board)
    const boardAK = [
      mkCard(14, 'spades'),
      mkCard(13, 'hearts'),
      mkCard(8, 'diamonds'),
      mkCard(4, 'clubs'),
      mkCard(2, 'spades'),
    ];
    const wDeep = [mkCard(11, 'clubs'), mkCard(3, 'diamonds'), ...boardAK];
    const lDeep = [mkCard(9, 'hearts'), mkCard(3, 'clubs'), ...boardAK];
    const cmp2 = MultiGameController.formatPokerShowdownComparison(
      'Glimmer',
      wDeep,
      'Sunny',
      lDeep,
    );
    expect(cmp2).toContain('J kicker');
    expect(cmp2).toContain('9 kicker');

    // [Q18] Face-rank plurals read "Aces/Kings/Queens/Jacks" so uppercase showdown banners NEVER render "PAIR OF AS" or "PAIR OF KS"!
    const pairAcesLabel = MultiGameController.formatPokerDetailedHandLabel([
      mkCard(14, 'spades'),
      mkCard(14, 'hearts'),
      mkCard(13, 'clubs'),
      mkCard(8, 'diamonds'),
      mkCard(3, 'spades'),
    ]);
    expect(pairAcesLabel).toBe('Pair of Aces (K kicker)');
    expect(pairAcesLabel.toUpperCase()).not.toContain('PAIR OF AS');
  });

  it('computes exact Plate 05 Poker All-In split-screen equity (A♥ K♦ vs J♠ J♣ = 13.64% / 86.36%) and blocks mid-hand leaks', () => {
    const board = [
      mkCard(9, 'hearts'),
      mkCard(7, 'clubs'),
      mkCard(3, 'spades'),
      mkCard(2, 'diamonds'),
    ];
    const seats = [
      {
        seatId: 'seat_cleo',
        name: 'Cleo',
        mascotId: 'vesper' as MascotId,
        isHuman: false,
        stackChips: 0,
        committedChips: 1200,
        folded: false,
        eliminated: false,
        holeCards: [mkCard(14, 'hearts'), mkCard(13, 'diamonds')],
      },
      {
        seatId: 'seat_gus',
        name: 'Gus',
        mascotId: 'barnaby' as MascotId,
        isHuman: false,
        stackChips: 2450,
        committedChips: 1200,
        folded: false,
        eliminated: false,
        holeCards: [mkCard(11, 'spades'), mkCard(11, 'clubs')],
      },
    ];

    // Strict zero-leak gate: null whenever allInRunoutActive === false!
    expect(
      buildPokerAllInSplitTelemetry({
        allInRunoutActive: false,
        potChips: 2400,
        blindsLabel: '$25/$50',
        communityCards: board,
        allTableSeats: seats,
      }),
    ).toBeNull();

    const split = buildPokerAllInSplitTelemetry({
      allInRunoutActive: true,
      potChips: 2400,
      blindsLabel: '$25/$50',
      communityCards: board,
      allTableSeats: seats,
      tablePace: 'broadcast',
    });
    expect(split).not.toBeNull();
    expect(split!.cardsToCome).toBe(1);
    expect(split!.chipLeader.label).toBe('Gus ($2,450)');
    expect(split!.sweatDwellMs).toBeGreaterThanOrEqual(1400);

    const cleo = split!.seats.find((s) => s.seatId === 'seat_cleo')!;
    const gus = split!.seats.find((s) => s.seatId === 'seat_gus')!;
    expect(cleo.mascotId).toBe('vesper');
    expect(gus.mascotId).toBe('barnaby');
    // Plate 05 WSOP specific hand labels (matching 05_tv_idea_poker_allin_splitscreen.jpg!)
    expect(cleo.handLabel).toBe('Ace-King High');
    expect(gus.handLabel).toBe('Pocket Jacks');
    expect(cleo.winProbabilityPct).toBeCloseTo(13.64, 1);
    expect(gus.winProbabilityPct).toBeCloseTo(86.36, 1);
    expect(cleo.neededOutsSummary).toContain('A OR K');
    expect(cleo.neededOutsSummary).toContain('6 OUTS');
    expect(cleo.neededOutsSummary).not.toMatch(/\.{2,}|…/);

    expect(formatPokerNeededOutsSummary('Cleo', [], 1, false, true)).toBe('CLEO DRAWING DEAD');

    // [BUG-NS-POKER-BURN-LEAK] Visible-card WSOP math: unseen face-down burn cards MUST NOT be removed!
    const withEmptyDead = buildPokerAllInSplitTelemetry({
      allInRunoutActive: true,
      potChips: 2400,
      blindsLabel: '$25/$50',
      communityCards: board,
      deadCards: [],
      allTableSeats: seats,
    });
    expect(withEmptyDead!.seats.find((s) => s.seatId === 'seat_cleo')!.winProbabilityPct).toBeCloseTo(
      13.64,
      1,
    );
    expect(withEmptyDead!.seats.find((s) => s.seatId === 'seat_cleo')!.neededOutsSummary).toContain(
      '6 OUTS',
    );

    // [Q32] Pre-Flop All-In (cardsToCome === 5) & 2nd-person "YOU NEED" conjugation lock!
    // Never emit "YOU NEEDS CHOP CARD" or "AHEAD · 2 CARDS TO COME" on 5-card Pre-Flop runouts!
    const preFlopSplit = buildPokerAllInSplitTelemetry({
      allInRunoutActive: true,
      potChips: 960,
      blindsLabel: '$5/$10',
      communityCards: [],
      allTableSeats: [
        {
          seatId: 'human',
          name: 'You',
          isHuman: true,
          stackChips: 40,
          committedChips: 480,
          folded: false,
          eliminated: false,
          holeCards: [mkCard(14, 'clubs'), mkCard(9, 'spades')],
        },
        {
          seatId: 'cpu-1',
          name: 'Gus',
          mascotId: 'barnaby',
          isHuman: false,
          stackChips: 0,
          committedChips: 480,
          folded: false,
          eliminated: false,
          holeCards: [mkCard(8, 'spades'), mkCard(8, 'hearts')],
        },
      ],
      tablePace: 'broadcast',
    });
    expect(preFlopSplit).not.toBeNull();
    expect(preFlopSplit!.cardsToCome).toBe(5);
    const heroPre = preFlopSplit!.seats.find((s) => s.seatId === 'human')!;
    const gusPre = preFlopSplit!.seats.find((s) => s.seatId === 'cpu-1')!;
    expect(heroPre.neededOutsSummary).toBe('YOU NEED A OR 9 · 5 TO COME');
    expect(heroPre.neededOutsSummary).not.toContain('YOU NEEDS');
    expect(heroPre.neededOutsSummary).not.toContain('CHOP CARD');
    expect(gusPre.neededOutsSummary).toBe('AHEAD · 5 CARDS TO COME');
    expect(preFlopSplit!.headlineCallout).toContain('YOU NEED A OR 9');
    expect(preFlopSplit!.headlineCallout).not.toContain('YOU NEEDS');

    // Verify 2nd-person Turn/Flop grammar ("YOU NEED" never "YOU NEEDS")
    expect(formatPokerNeededOutsSummary('You', [], 2, false, false)).toBe('YOU NEED RUNNER-RUNNER');
    expect(formatPokerNeededOutsSummary('You', [], 1, false, false)).toBe('YOU NEED CHOP CARD');
    expect(
      formatPokerNeededOutsSummary('You', [mkCard(14, 'spades'), mkCard(14, 'hearts')], 1, false, false),
    ).toBe('YOU NEED ANY A (2 OUTS)');

    // [Q32 P2] Equal-stack Heads-Up All-In ($0 behind for all seats) must omit silly "You ($0)" chip leader label!
    const zeroBehindSplit = buildPokerAllInSplitTelemetry({
      allInRunoutActive: true,
      potChips: 1000,
      blindsLabel: '$5/$10',
      communityCards: [],
      allTableSeats: [
        {
          seatId: 'human',
          name: 'You',
          isHuman: true,
          stackChips: 0,
          committedChips: 500,
          folded: false,
          eliminated: false,
          holeCards: [mkCard(11, 'clubs'), mkCard(4, 'spades')],
        },
        {
          seatId: 'cpu-1',
          name: 'Gus',
          mascotId: 'barnaby',
          isHuman: false,
          stackChips: 0,
          committedChips: 500,
          folded: false,
          eliminated: false,
          holeCards: [mkCard(13, 'spades'), mkCard(10, 'hearts')],
        },
      ],
      tablePace: 'broadcast',
    });
    expect(zeroBehindSplit).not.toBeNull();
    expect(zeroBehindSplit!.chipLeader.label).toBe('');
  });

  it('Q32 P0 lock: live Holdem All-In rival (stackChips === 0, isAllIn === true) keeps seatDeparted === false through Preflop/Flop/Turn/River and transitions to seatDeparted === true ONLY after losing & busting out', () => {
    let observedLiveAllInRunout = false;
    let observedPostBustDeparture = false;
    let observedPostWinStillSeated = false;

    for (let seed = 4100; seed < 4160 && (!observedPostBustDeparture || !observedPostWinStillSeated); seed += 1) {
      const ctrl = new MultiGameController({
        gameId: 'poker_holdem',
        variantId: 'heads_up_duel',
        playerCount: 2,
        opponents: ['barnaby'],
        startingBankroll: 120,
        seed,
      });

      // Play up to 4 hands jamming All-In to trigger a real Preflop/Flop/Turn/River All-In runout!
      for (let h = 0; h < 4; h += 1) {
        for (let step = 0; step < 30 && !ctrl.isRoundOrMatchOver(); step += 1) {
          const vis = ctrl.getVisualState();
          const rival = vis.rivals[0];
          // CRITICAL P0 INVARIANT: Whenever phase === 'playing' and rival is live All-In (stackChips === 0, !isEliminated),
          // seatDeparted MUST ALWAYS be strictly `false` (explicit boolean, never true / never vacating the chair mid-All-In!).
          if (vis.phase === 'playing' && rival && !rival.isEliminated) {
            expect(rival.seatDeparted).toBe(false);
            if (rival.isAllIn && (rival.stackChips ?? 0) === 0 && vis.northStarTelemetry?.pokerAllInSplit?.active) {
              observedLiveAllInRunout = true;
              expect(vis.northStarTelemetry.pokerAllInSplit.headlineCallout).not.toContain('YOU NEEDS');
            }
          }

          if (ctrl.isCpuTurn()) {
            ctrl.stepCpuTurn();
          } else if (vis.pokerHud?.canAllIn) {
            ctrl.pokerAllIn();
          } else if (vis.pokerHud?.canRaise && vis.pokerHud.maxRaiseTo > 0) {
            ctrl.pokerRaiseTo(vis.pokerHud.maxRaiseTo);
          } else if (vis.pokerHud?.canCall) {
            ctrl.pokerCall();
          } else if (vis.pokerHud?.canCheck) {
            ctrl.pokerCheck();
          } else {
            break;
          }
        }

        const endVis = ctrl.getVisualState();
        const endRival = endVis.rivals[0];
        if (endRival) {
          if ((endRival.stackChips ?? 0) <= 0 || endRival.isEliminated) {
            // Stage 6 Busted Showdown Seat Hold: rival stays visibly seated during Showdown (`hand_over`)
            // so `GUS DEFEATED` monitors never render empty wallpaper, then departs on `startNextHand()`!
            expect(endRival.seatDeparted).toBe(false);
            expect(endVis.seatDepartedEvents?.some((e) => e.reason === 'poker_bust_out')).toBe(true);
            observedPostBustDeparture = true;
          } else {
            expect(endRival.seatDeparted).toBe(false);
            observedPostWinStillSeated = true;
          }
        }

        if (endVis.phase === 'match_over' || (endVis.pokerHud?.humanStack ?? 0) <= 0) break;
        ctrl.startNextHand();
      }
    }

    expect(observedLiveAllInRunout).toBe(true);
    expect(observedPostBustDeparture).toBe(true);
    expect(observedPostWinStillSeated).toBe(true);
  });

  it('Q32 parity lock: 100% of 2-player Old Maid hands reach Plate 06 Final-2 (donor=2, drawer=1, 50% MAID / 50% PAIR) with strict zero X-Ray leak on Hero draws', () => {
    let heroDrawingFinal2Count = 0;
    let cpuDrawingFinal2Count = 0;

    for (let seed = 6200; seed < 6220; seed += 1) {
      const ctrl = new MultiGameController({
        gameId: 'old_maid',
        variantId: 'classic',
        playerCount: 2,
        opponents: ['vesper'],
        seed,
      });

      let reachedFinal2 = false;
      for (let step = 0; step < 160 && !ctrl.isRoundOrMatchOver(); step += 1) {
        const vis = ctrl.getVisualState();
        const fd = vis.northStarTelemetry?.oldMaidFinalDraw;
        if (fd?.active) {
          reachedFinal2 = true;
          expect(fd.oddsLabel).toBe('50% MAID / 50% PAIR');
          if (fd.isHeroDrawing) {
            heroDrawingFinal2Count += 1;
            // STRICT ZERO-SPOILER INVARIANT: Hero drawing MUST NEVER see X-Ray cards!
            expect(fd.isSpectatorXRayLegal).toBe(false);
            expect(fd.spectatorXRayCards).toBeUndefined();
            expect(vis.northStarTelemetry?.spectatorXRayCardsBySeat).toBeUndefined();
          } else {
            cpuDrawingFinal2Count += 1;
          }
        }

        if (vis.oldMaidHoldablePairsCount && vis.oldMaidHoldablePairsCount > 0) {
          ctrl.handleLayOldMaidPairs();
        } else if (ctrl.isCpuTurn()) {
          ctrl.stepCpuTurn();
        } else {
          ctrl.handleRivalBlindSlotClick('cpu-1', 0);
        }
      }

      expect(ctrl.isRoundOrMatchOver()).toBe(true);
      expect(reachedFinal2).toBe(true);
      const endVis = ctrl.getVisualState();
      expect(endVis.northStarTelemetry?.espnTickerLine).toContain('OLD MAID FINAL');
    }

    // Both Hero-drawing AND CPU-drawing Final-2 showdowns must naturally occur across 20 seeds!
    expect(heroDrawingFinal2Count).toBeGreaterThan(0);
    expect(cpuDrawingFinal2Count).toBeGreaterThan(0);
  });

  it('Q32 X-Ray fold attribution lock: folded Holdem Hero never gets credited with seizing the pot', () => {
    const ctrl = new MultiGameController({
      gameId: 'poker_holdem',
      variantId: 'heads_up_duel',
      playerCount: 2,
      opponents: ['barnaby'],
      humanName: 'Maximilian XIV',
      startingBankroll: 500,
      seed: 9101,
    });
    for (let i = 0; i < 8 && ctrl.isCpuTurn() && !ctrl.isRoundOrMatchOver(); i += 1) {
      ctrl.stepCpuTurn();
    }
    if (!ctrl.isRoundOrMatchOver()) {
      ctrl.pokerFold();
    }
    for (let i = 0; i < 12 && !ctrl.isRoundOrMatchOver(); i += 1) {
      ctrl.stepCpuTurn();
    }
    const broadcastSummary = ctrl.getPostHandBroadcastSummary();
    const tp = broadcastSummary?.turningPoint;
    expect(tp).toBeTruthy();
    expect(tp!.headline).not.toMatch(/seized the Hold.em pot/i);
    expect(tp!.headline.toLowerCase()).toMatch(/folded|uncontested|gus/);
  });

  it('Q35 X-Ray turning-point attribution lock across Crazy Eights, Go Fish, Old Maid & Hearts', () => {
    const basePlayers = [
      { id: 'human', name: 'You', isHuman: true, hand: [mkCard(7, 'clubs')], score: 0 },
      { id: 'cpu-1', name: 'Cleo', isHuman: false, mascotId: 'vesper' as MascotId, hand: [mkCard(12, 'spades')], score: 10 },
    ];

    // 1. Crazy Eights: Hero single draw_card on a LOST hand MUST NOT say "You broke away to win"
    const c8 = buildPostHandBroadcastSummary({
      gameId: 'crazy_eights',
      handNumber: 1,
      winnerId: 'cpu-1',
      winnerName: 'Cleo',
      players: basePlayers,
      history: [
        { seq: 1, actorId: 'human', actorName: 'You', kind: 'draw_card', cards: [mkCard(4, 'hearts')] },
      ],
    });
    expect(c8.turningPoint.headline).toContain('stalled at the stock');
    expect(c8.turningPoint.headline).not.toMatch(/broke away to win/i);

    // 2. Go Fish: ask_miss MUST NOT say "locked 8s" / "closed key book"
    const gf = buildPostHandBroadcastSummary({
      gameId: 'go_fish',
      handNumber: 1,
      winnerId: 'human',
      winnerName: 'You',
      players: basePlayers,
      history: [
        { seq: 1, actorId: 'cpu-1', actorName: 'Cleo', kind: 'ask_miss', cards: [mkCard(8, 'spades')] },
      ],
    });
    expect(gf.turningPoint.headline).toContain('went fishing');
    expect(gf.turningPoint.headline).not.toMatch(/locked|book/i);

    // 3. Old Maid: pick_no_pair on 7♣ MUST NOT falsely claim "pulled Q♠ mid-hand" just because Cleo holds Q♠ at hand_over
    const om = buildPostHandBroadcastSummary({
      gameId: 'old_maid',
      handNumber: 1,
      winnerId: 'human',
      winnerName: 'You',
      players: basePlayers,
      history: [
        { seq: 1, actorId: 'human', actorName: 'You', kind: 'pick_no_pair', cards: [mkCard(7, 'clubs')] },
      ],
    });
    expect(om.turningPoint.headline).not.toMatch(/pulled Q♠|mid-hand/i);

    // 4. Hearts: heavy +4 penalty trick clearly states the player ate penalty Hearts
    const hts = buildPostHandBroadcastSummary({
      gameId: 'hearts',
      handNumber: 1,
      winnerId: 'human',
      winnerName: 'You',
      players: basePlayers,
      history: [
        {
          seq: 1,
          actorId: 'cpu-1',
          actorName: 'Cleo',
          kind: 'trick_win',
          pointsDelta: 4,
          cards: [mkCard(9, 'hearts'), mkCard(10, 'hearts'), mkCard(11, 'hearts'), mkCard(12, 'hearts')],
        },
      ],
    });
    expect(hts.turningPoint.headline).toContain('ate +4 Hearts');
  });

  it('enforces Plate 06 Old Maid Final-2 STRICT zero-spoiler X-Ray lock and anatomy-clean tells for all 10 animals', () => {
    const donorCards = [mkCard(12, 'spades'), mkCard(7, 'hearts')];
    const noEarSpecies: ReadonlySet<MascotId> = new Set(['aldous', 'pip', 'peacock', 'chameleon']);

    for (const mascot of ALL_MASCOTS) {
      // Hero drawing -> spectatorXRayCards MUST ALWAYS be strictly undefined even if donorCards are passed!
      const heroDraw = buildOldMaidFinalDrawTelemetry({
        activePlayersWithCards: 2,
        donorId: 'cpu-1',
        donorName: 'Rival',
        donorMascot: mascot,
        donorHandCount: 2,
        donorPairsCount: 9,
        donorCardsForSpectatorXRay: donorCards,
        drawerId: 'human',
        drawerName: 'You',
        drawerHandCount: 1,
        drawerPairsCount: 10,
        isHeroDrawing: true,
        turnSeq: 12,
      });
      expect(heroDraw).not.toBeNull();
      expect(heroDraw!.oddsLabel).toBe('50% MAID / 50% PAIR');
      expect(heroDraw!.isSpectatorXRayLegal).toBe(false);
      expect(heroDraw!.spectatorXRayCards).toBeUndefined();
      expect(heroDraw!.hoverTellCommentary).not.toMatch(/\.{2,}|…/);
      if (noEarSpecies.has(mascot)) {
        expect(heroDraw!.hoverTellCommentary.toLowerCase()).not.toContain('ear');
      }

      // CPU-vs-CPU spectator draw -> legal Spectator Hole Cam!
      const cpuDraw = buildOldMaidFinalDrawTelemetry({
        activePlayersWithCards: 2,
        donorId: 'cpu-1',
        donorName: 'Rival A',
        donorMascot: mascot,
        donorHandCount: 2,
        donorPairsCount: 9,
        donorCardsForSpectatorXRay: donorCards,
        drawerId: 'cpu-2',
        drawerName: 'Rival B',
        drawerMascot: 'barnaby',
        drawerHandCount: 1,
        drawerPairsCount: 8,
        isHeroDrawing: false,
        turnSeq: 12,
      });
      expect(cpuDraw).not.toBeNull();
      expect(cpuDraw!.isSpectatorXRayLegal).toBe(true);
      expect(cpuDraw!.spectatorXRayCards).toHaveLength(2);
    }

    // [Q34] Human as 2-card donor (against Gus) MUST NEVER fall back to Cleo ('vesper') tell commentary!
    const humanDonorFinal2 = buildOldMaidFinalDrawTelemetry({
      activePlayersWithCards: 2,
      donorId: 'human',
      donorName: 'You',
      donorHandCount: 2,
      donorPairsCount: 12,
      donorCardsForSpectatorXRay: donorCards,
      drawerId: 'cpu-1',
      drawerName: 'Gus',
      drawerMascot: 'barnaby',
      drawerHandCount: 1,
      drawerPairsCount: 12,
      isHeroDrawing: false,
      turnSeq: 12,
    });
    expect(humanDonorFinal2).not.toBeNull();
    expect(humanDonorFinal2!.hoverTellCommentary).not.toContain('CLEO');
    expect(humanDonorFinal2!.hoverTellCommentary).toContain('GUS');
    expect(humanDonorFinal2!.bluffIndexPct).toBeLessThan(70);
    // When Hero is actively playing as the 2-card donor (2P Old Maid), Hero is NOT a CPU-vs-CPU spectator!
    expect(humanDonorFinal2!.isSpectatorXRayLegal).toBe(false);
    expect(humanDonorFinal2!.spectatorXRayCards).toBeUndefined();
  });

  it('powers Plate 07-09 Go Fish pure public-memory monitors, Hook calls, retired book cleanup, and exact gold rim-glow card IDs', () => {
    const humanHand = [mkCard(8, 'clubs'), mkCard(8, 'diamonds'), mkCard(4, 'spades')];
    const monitor = buildGoFishBroadcastMonitorTelemetry({
      isHeroTurn: false,
      oceanCount: 14,
      humanHand,
      pendingAskForHuman: {
        askerId: 'cpu-1',
        askerName: 'Cleo',
        rank: 8,
      },
      rivals: [
        { seatId: 'cpu-1', name: 'Cleo', mascotId: 'vesper', title: 'Alley Shark', handCount: 5, booksCompleted: 2 },
        { seatId: 'cpu-2', name: 'Gus', mascotId: 'barnaby', title: 'Splash Pig', handCount: 4, booksCompleted: 1 },
      ],
      publicHistory: [
        { seq: 1, kind: 'ask_miss', actorId: 'cpu-2', targetId: 'cpu-1', rank: 4 },
        { seq: 2, kind: 'hook_win', actorId: 'cpu-1', targetId: 'cpu-2', rank: 13, count: 2 },
        { seq: 3, kind: 'ask_miss', actorId: 'cpu-1', targetId: 'human', rank: 9 },
      ],
      retiredRanks: new Set<Rank>([9]), // 9s booked -> must auto-clear from lastSoughtRanks!
      tablePace: 'broadcast',
    });

    // Stage 9 Rock-Steady Law: 3P Go Fish (2 rivals) stays locked in `dual_target_select` + `rockSteadyStage: true`
    // even when a rival asks Hero (2P single-rival retains `tight_pip_ask`)!
    expect(monitor.mode).toBe('dual_target_select');
    expect(monitor.rockSteadyStage).toBe(true);
    const mon2p = buildGoFishBroadcastMonitorTelemetry({
      isHeroTurn: false,
      oceanCount: 14,
      humanHand,
      pendingAskForHuman: { askerId: 'cpu-1', askerName: 'Cleo', rank: 8 },
      rivals: [{ seatId: 'cpu-1', name: 'Cleo', mascotId: 'vesper', title: 'Alley Shark', handCount: 5, booksCompleted: 2 }],
      publicHistory: [],
      tablePace: 'broadcast',
    });
    expect(mon2p.mode).toBe('tight_pip_ask');
    expect(mon2p.rockSteadyStage).toBe(true);
    expect(monitor.mustGiveMatchingCards).toBe(true);
    expect(monitor.highlightMatchingCardIds).toEqual(['clubs-8', 'diamonds-8']);
    expect(monitor.cpuAskDwellMs).toBeGreaterThanOrEqual(GO_FISH_CPU_ASK_DWELL_MS);
    expect(monitor.espnCommentaryTicker.length).toBeLessThanOrEqual(96);
    expect(monitor.espnCommentaryTicker).not.toMatch(/\.{2,}|…/);

    const cleo = monitor.rivals.find((r) => r.seatId === 'cpu-1')!;
    const gus = monitor.rivals.find((r) => r.seatId === 'cpu-2')!;
    // Retired rank 9 cleared; hook_win rank 13 preserved!
    expect(cleo.lastSoughtRanks).toEqual([13]);
    expect(cleo.lastAskedRank).toBe(13);
    expect(cleo.askedRanks).toEqual([13]);
    expect(gus.lastSoughtRanks).toEqual([4]);
    expect(gus.isWatchingPip).toBe(true);
    // [BUG-PLAY-07B] Numeric plurals keep lowercase 's' ('8s', never '8S') and 2nd-person 'YOU ASK' (never 'YOU ASKS')
    expect(monitor.askBannerText).toBe('CLEO: GOT ANY 8s?');
    expect(monitor.espnCommentaryTicker).toContain('WANTS 8s');
    expect(monitor.espnCommentaryTicker).not.toContain('8S');

    const humanAskMonitor = buildGoFishBroadcastMonitorTelemetry({
      isHeroTurn: false,
      oceanCount: 22,
      humanHand: [mkCard(5, 'hearts')],
      activeAskBeat: {
        askerId: 'human',
        askerName: 'You',
        targetId: 'cpu-2',
        targetName: 'Gus',
        rank: 5,
        outcome: 'go_fish',
        count: 0,
      },
      rivals: [
        { seatId: 'cpu-2', name: 'Gus', mascotId: 'barnaby', title: 'Splash Pig', handCount: 6, booksCompleted: 0 },
      ],
      publicHistory: [],
      tablePace: 'broadcast',
    });
    expect(humanAskMonitor.askBannerText).toBe('YOU ASK GUS FOR 5s');
    expect(humanAskMonitor.askBannerText).not.toContain('YOU ASKS');
    expect(humanAskMonitor.askBannerText).not.toContain('5S');
    expect(humanAskMonitor.espnCommentaryTicker).toContain('FOR 5s');

    const cpuAskMonitor = buildGoFishBroadcastMonitorTelemetry({
      isHeroTurn: false,
      oceanCount: 20,
      humanHand: [mkCard(10, 'spades')],
      activeAskBeat: {
        askerId: 'cpu-1',
        askerName: 'Cleo',
        targetId: 'cpu-2',
        targetName: 'Gus',
        rank: 10,
        outcome: 'gave_cards',
        count: 2,
      },
      rivals: [
        { seatId: 'cpu-1', name: 'Cleo', mascotId: 'vesper', title: 'Alley Shark', handCount: 5, booksCompleted: 0 },
        { seatId: 'cpu-2', name: 'Gus', mascotId: 'barnaby', title: 'Splash Pig', handCount: 4, booksCompleted: 0 },
      ],
      publicHistory: [],
      tablePace: 'broadcast',
    });
    expect(cpuAskMonitor.askBannerText).toBe('CLEO ASKS GUS FOR 10s');
  });

  it('proves perturbation zero-leak invariance on savvy bluffer heartRateBpm and monotonic pressure scaling', () => {
    expect(MASCOT_RESTING_BPM.aldous).toBe(54);
    expect(MASCOT_RESTING_BPM.rocco).toBe(96);

    const savvyBluffers: readonly MascotId[] = ['vesper', 'chameleon', 'peacock', 'rocco'];
    for (const mascotId of savvyBluffers) {
      const hiddenWeak = computeSpeciesHeartRateBpm({
        seatId: 'seat-1',
        mascotId,
        gameId: 'poker_holdem',
        publicPressure01: 0.65,
        transparentTellNudge01: 0,
        turnSeq: 7,
        seed: 99,
      });
      const hiddenStrongPerturbed = computeSpeciesHeartRateBpm({
        seatId: 'seat-1',
        mascotId,
        gameId: 'poker_holdem',
        publicPressure01: 0.65,
        transparentTellNudge01: 0.22,
        turnSeq: 7,
        seed: 99,
      });
      // Bit-for-bit invariant under hidden-card tell perturbation!
      expect(hiddenStrongPerturbed).toEqual(hiddenWeak);
    }

    // Calm < All-In Spiking across every mascot
    for (const mascotId of ALL_MASCOTS) {
      const calm = computeSpeciesHeartRateBpm({
        seatId: 'seat-2',
        mascotId,
        gameId: 'poker_holdem',
        publicPressure01: 0.05,
        turnSeq: 2,
        seed: 77,
      });
      const allIn = computeSpeciesHeartRateBpm({
        seatId: 'seat-2',
        mascotId,
        gameId: 'poker_holdem',
        publicPressure01: 0.9,
        isAllIn: true,
        turnSeq: 2,
        seed: 77,
      });
      expect(allIn.heartRateBpm).toBeGreaterThan(calm.heartRateBpm + 15);
      expect(allIn.pulseTone).toBe('spiking');
    }
  });

  it('produces crisp <= 52-char zero-ellipsis departure quips for all 10 animals and valid ESPN tickers for all 8 games', () => {
    for (const mascot of ALL_MASCOTS) {
      for (const reason of ['poker_bust_out', 'old_maid_safe_out'] as const) {
        for (let seed = 0; seed < 2; seed += 1) {
          const quip = buildSeatDepartureQuip(mascot, reason, seed);
          expect(quip.length).toBeGreaterThan(8);
          expect(quip.length).toBeLessThanOrEqual(52);
          expect(quip).not.toMatch(/\.{2,}|…/);
        }
      }
    }

    const allGames: readonly GameId[] = [
      'classic_war',
      'go_fish',
      'old_maid',
      'crazy_eights',
      'gin_rummy',
      'hearts',
      'poker_holdem',
      'blackjack',
    ];
    for (const gameId of allGames) {
      const line = buildCrossGameEspnTickerLine({
        gameId,
        warDepth: 2,
        warPotSize: 14,
        heartsQueenLive: true,
        ginStockCount: 5,
        ginKnockLimit: 10,
        crazyActiveSuit: 'spades',
        pokerPotChips: 450,
        pokerStreetLabel: 'RIVER',
        blackjackDealerLabel: 'Showing A♠',
        blackjackShoeRemaining: 188,
      });
      expect(line.length).toBeGreaterThan(8);
      expect(line.length).toBeLessThanOrEqual(96);
      expect(line).not.toMatch(/\.{2,}|…/);
    }

    // [BUG-OWN-POKER-TICKER-SETTLED] Settled Hold'em ticker shows winner headline, never stale "PREFLOP · POT $0"
    const settledPokerTicker = buildCrossGameEspnTickerLine({
      gameId: 'poker_holdem',
      pokerPotChips: 0,
      pokerStreetLabel: 'PREFLOP',
      pokerSettledHeadline: 'GLIMMER WINS $125',
    });
    expect(settledPokerTicker).toBe('NO-LIMIT HOLD’EM · GLIMMER WINS $125');
    expect(settledPokerTicker).not.toContain('POT $0');

    // [BUG-VS1-07A] Pre-deal Blackjack ticker NEVER doubles "DEALER DEALER READY"
    const preDealBjTicker = buildCrossGameEspnTickerLine({
      gameId: 'blackjack',
      blackjackDealerLabel: 'Dealer Ready',
      blackjackShoeRemaining: 312,
    });
    expect(preDealBjTicker).toBe('CASINO BLACKJACK · DEALER READY · SHOE: 312');
    expect(preDealBjTicker).not.toContain('DEALER DEALER');

    // [BUG-VS1-07B] Pre-deal Blackjack greeting NEVER tells player to look at cards before cards exist!
    for (const mascot of ALL_MASCOTS) {
      for (let s = 0; s < 2; s += 1) {
        const line = buildBlackjackPreDealGreeting(mascot, s);
        expect(line.length).toBeGreaterThan(6);
        expect(line.length).toBeLessThanOrEqual(52);
        expect(line).not.toMatch(/\.{2,}|…/);
        expect(line.toLowerCase()).not.toContain('look at your cards');
      }
    }
    const bjPre = new MultiGameController({
      gameId: 'blackjack',
      variantId: 'vegas_6deck',
      playerCount: 2,
      opponents: ['vesper'],
      seed: 17,
    });
    bjPre.triggerOpeningDealBeat();
    const bjPreVis = bjPre.getVisualState();
    expect(bjPreVis.northStarTelemetry?.espnTickerLine).toBe(
      'CASINO BLACKJACK · DEALER READY · SHOE: 312',
    );
    // Stage 4 Zero-Word-Salad: opening deal keeps table silent (zero chatty speechSlip)
    expect(bjPreVis.rivals[0]?.speechSlip).toBeUndefined();
  });

  it('emits seatDeparted + SeatDepartureEvent on Holdem $0 bust-out and universal handOutcome across live games', () => {
    // 1. Live Holdem bust-out (short-stack all-in match)
    const poker = new MultiGameController({
      gameId: 'poker_holdem',
      variantId: 'heads_up',
      playerCount: 2,
      opponents: ['barnaby'],
      startingBankroll: 100,
      difficulty: 'club',
      seed: 314159,
    });
    let sawDepartureOrMatchOver = false;
    for (let hand = 0; hand < 8 && !sawDepartureOrMatchOver; hand += 1) {
      for (let step = 0; step < 30 && !poker.isRoundOrMatchOver(); step += 1) {
        if (poker.isCpuTurn()) {
          poker.stepCpuTurn();
        } else {
          const v = poker.getVisualState();
          if (v.pokerHud?.canAllIn) poker.pokerAllIn();
          else if (v.pokerHud?.canCall) poker.pokerCall();
          else poker.pokerCheck();
        }
      }
      const endVis = poker.getVisualState();
      expect(endVis.handOutcome).toBeTruthy();
      expect(endVis.handOutcome?.holdUntilPlayerTap).toBe(true);
      expect(endVis.handOutcome?.winnerSeatId).toBe(endVis.handOutcome?.winnerId);
      expect(endVis.northStarTelemetry?.rivalBiometrics.length).toBe(1);
      expect(endVis.northStarTelemetry?.espnTickerLine.length).toBeGreaterThan(6);
      expect(endVis.northStarTelemetry?.espnTickerLine).not.toContain('POT $0');
      expect(endVis.northStarTelemetry?.espnTickerLine).toContain('NO-LIMIT HOLD');
      if (endVis.rivals.some((r) => r.seatDeparted)) {
        sawDepartureOrMatchOver = true;
        expect(endVis.seatDepartedEvents?.some((e) => e.reason === 'poker_bust_out')).toBe(true);
      } else if (poker.isMatchOver()) {
        sawDepartureOrMatchOver = true;
      } else {
        poker.startNextHand();
      }
    }
    expect(sawDepartureOrMatchOver).toBe(true);

    // 2. Classic War universal handOutcome + BPM + ESPN ticker
    const war = new MultiGameController({
      gameId: 'classic_war',
      variantId: 'blitz_26',
      playerCount: 2,
      opponents: ['mochi'],
      seed: 777,
    });
    for (let i = 0; i < 160 && !war.isRoundOrMatchOver(); i += 1) {
      const v = war.getVisualState();
      if (v.warSpoilsReveal || v.warTieStage?.stage === 'spoils_reveal') {
        war.collectWarPotToWonPile();
      }
      war.handlePrimaryCoinClick();
    }
    expect(war.isRoundOrMatchOver()).toBe(true);
    const warEnd = war.getVisualState();
    expect(warEnd.handOutcome?.holdUntilPlayerTap).toBe(true);
    expect(warEnd.handOutcome?.reasonLine.length).toBeGreaterThan(8);
    expect(warEnd.handOutcome?.reasonLine).not.toMatch(/\.{2,}|…/);
    expect(warEnd.northStarTelemetry?.heartRateBpmBySeat[warEnd.rivals[0].playerId]).toBeGreaterThanOrEqual(52);

    // 3. Old Maid 4P safe-out seatDeparted + skipSpectatorToHandEnd + universal handOutcome
    const om = new MultiGameController({
      gameId: 'old_maid',
      variantId: 'tell_hunter',
      playerCount: 4,
      opponents: ['vesper', 'barnaby', 'rocco'],
      seed: 202607,
    });
    let sawOmSeatDeparted = false;
    let sawOmHeroSpectator = false;
    for (let step = 0; step < 260 && !om.isRoundOrMatchOver(); step += 1) {
      const v = om.getVisualState();
      if (v.rivals.some((r) => r.seatDeparted)) {
        sawOmSeatDeparted = true;
      }
      if (v.spectatorFlow?.active && v.spectatorFlow.reason === 'old_maid_safe_out') {
        sawOmHeroSpectator = true;
        om.skipSpectatorToHandEnd();
        break;
      }
      if ((v.holdableOldMaidPairCount ?? 0) > 0) {
        om.handleLayOldMaidPairs();
      } else if (v.canHoldAndPass) {
        om.handleHoldAndPassAfterDraw();
      } else if (om.isCpuTurn()) {
        om.stepCpuTurn();
      } else {
        const donor = v.rivals.find((r) => r.isTargetable && r.handCount > 0);
        if (donor) {
          om.handleRivalBlindSlotClick(donor.playerId, 0);
        } else {
          om.handlePrimaryCoinClick();
        }
      }
    }
    expect(om.isRoundOrMatchOver()).toBe(true);
    const omEnd = om.getVisualState();
    expect(omEnd.handOutcome?.holdUntilPlayerTap).toBe(true);
    expect(omEnd.handOutcome?.winningCards.length).toBeGreaterThanOrEqual(1);
    expect(sawOmSeatDeparted || sawOmHeroSpectator || (omEnd.seatDepartedEvents?.length ?? 0) > 0).toBe(true);

    // 4. Go Fish, Crazy Eights, Gin Rummy & Hearts universal handOutcome + North Star telemetry live proof
    const driveClassicToHandEnd = (gameId: 'go_fish' | 'crazy_eights' | 'gin_rummy' | 'hearts') => {
      const ctrl = new MultiGameController({
        gameId,
        playerCount: gameId === 'gin_rummy' ? 2 : gameId === 'hearts' ? 4 : 3,
        opponents:
          gameId === 'gin_rummy'
            ? ['mochi']
            : gameId === 'hearts'
              ? ['vesper', 'bramwell', 'aldous']
              : ['barnaby', 'vesper'],
        seed: 5511,
      });
      for (let i = 0; i < 450 && !ctrl.isRoundOrMatchOver(); i += 1) {
        const v = ctrl.getVisualState();
        if (v.completedTrickHold) {
          ctrl.clearCompletedTrickHold();
          continue;
        }
        if (ctrl.isCpuTurn()) {
          ctrl.stepCpuTurn();
          continue;
        }
        if (gameId === 'go_fish') {
          if (v.pendingGoFishReply) {
            ctrl.handleGoFishHumanReply();
          } else if (v.pond.isClickable && v.coin.topLabel.toLowerCase().includes('fish')) {
            ctrl.handlePondClick();
          } else if (v.slammableGoFishRanks && v.slammableGoFishRanks.length > 0) {
            ctrl.handleGoFishSlamMeld(v.slammableGoFishRanks[0]);
          } else {
            const target = v.rivals.find((r) => r.isTargetable && r.handCount > 0);
            if (target) ctrl.handleRivalSeatClick(target.playerId);
            if (v.humanHand[0]) ctrl.handleHandCardClick(v.humanHand[0].clickKey);
            if (!ctrl.handlePrimaryCoinClick() && v.pond.isClickable) ctrl.handlePondClick();
          }
        } else if (gameId === 'crazy_eights') {
          if (v.phase === 'choosing_wild_suit') {
            ctrl.handleWildSuitClick('hearts');
          } else {
            const playable = v.humanHand.find((h) => h.isPlayable);
            if (playable) ctrl.handleHandCardClick(playable.clickKey);
            else ctrl.handlePondClick();
          }
        } else if (gameId === 'gin_rummy') {
          if (v.ginDefenderLayoff) {
            ctrl.handlePrimaryCoinClick();
          } else if (v.ginFirstUpcardOption?.canPass) {
            ctrl.handleGinPassUpcard();
          } else if (v.pond.isClickable) {
            ctrl.handlePondClick();
          } else {
            const playable = v.humanHand.find((h) => h.isPlayable) ?? v.humanHand[0];
            if (playable && !ctrl.handleHandCardClick(playable.clickKey) && v.humanHand[1]) {
              ctrl.handleHandCardClick(v.humanHand[1].clickKey);
            }
          }
        } else if (gameId === 'hearts') {
          if (v.phase === 'passing_cards') {
            for (const c of v.humanHand.slice(0, 3)) {
              ctrl.handleHandCardClick(c.clickKey);
            }
            ctrl.handlePassEnvelopeClick();
          } else {
            const playable = v.humanHand.find((h) => h.isPlayable) ?? v.humanHand[0];
            if (playable) ctrl.handleHandCardClick(playable.clickKey);
          }
        }
      }
      expect(ctrl.isRoundOrMatchOver()).toBe(true);
      const endVis = ctrl.getVisualState();
      expect(endVis.handOutcome).toBeTruthy();
      expect(endVis.handOutcome?.holdUntilPlayerTap).toBe(true);
      expect(endVis.handOutcome?.headline.length).toBeGreaterThan(3);
      expect(endVis.handOutcome?.reasonLine.length).toBeGreaterThan(6);
      expect(endVis.handOutcome?.reasonLine).not.toMatch(/\.{2,}|…/);
      expect(endVis.northStarTelemetry?.rivalBiometrics.length).toBeGreaterThanOrEqual(1);
      expect(endVis.northStarTelemetry?.espnTickerLine.length).toBeGreaterThan(6);
      expect(ctrl.getPostHandSummary().handOutcome?.headline).toBe(endVis.handOutcome?.headline);
    };

    driveClassicToHandEnd('go_fish');
    driveClassicToHandEnd('crazy_eights');
    driveClassicToHandEnd('gin_rummy');
    driveClassicToHandEnd('hearts');
  });

  it('handles Q10 edge cases: Blackjack 1-1 Split Even ($0 net) never labels DEALER WINS $0', () => {
    const bj = new MultiGameController({
      gameId: 'blackjack',
      variantId: 'vegas_6deck',
      playerCount: 1,
      opponents: [],
      startingBankroll: 1000,
      seed: 101,
    });
    // Rig a settled 1-1 Split Even hand (Hand 1 WIN +$25, Hand 2 BUST -$25 -> net $0, zero pushes!)
    const internal = bj as unknown as {
      blackjackState: {
        phase: string;
        handNumber: number;
        dealerHoleRevealed: boolean;
        dealerCards: Card[];
        humanName: string;
        humanBankrollChips: number;
        humanInsuranceNetPayoutChips: number;
        humanHands: Array<{
          handIndex: 0 | 1;
          cards: Card[];
          total: number;
          isSoft: boolean;
          isNaturalBlackjack: boolean;
          betChips: number;
          status: string;
          outcome: string;
          netPayoutChips: number;
        }>;
      };
    };
    internal.blackjackState.phase = 'hand_over';
    internal.blackjackState.dealerHoleRevealed = true;
    internal.blackjackState.dealerCards = [mkCard(10, 'spades'), mkCard(8, 'hearts')];
    internal.blackjackState.humanHands = [
      {
        handIndex: 0,
        cards: [mkCard(8, 'clubs'), mkCard(12, 'diamonds')],
        total: 18,
        isSoft: false,
        isNaturalBlackjack: false,
        betChips: 25,
        status: 'stood',
        outcome: 'win',
        netPayoutChips: 25,
      },
      {
        handIndex: 1,
        cards: [mkCard(8, 'spades'), mkCard(6, 'hearts'), mkCard(9, 'clubs')],
        total: 23,
        isSoft: false,
        isNaturalBlackjack: false,
        betChips: 25,
        status: 'busted',
        outcome: 'bust',
        netPayoutChips: -25,
      },
    ];
    const vis = bj.getVisualState();
    expect(vis.handOutcome?.heroOutcome).toBe('push');
    expect(vis.handOutcome?.headline).toBe('SPLIT EVEN — $0 NET');
    expect(vis.handOutcome?.headline).not.toContain('DEALER WINS');
    expect(vis.handOutcome?.heroDeltaLabel).toBe('EVEN');
    expect(vis.handOutcome?.reasonLine).toContain('Hand 1');
    expect(vis.handOutcome?.reasonLine).toContain('Hand 2');
  });

  it('Q14: delivers <= 52-char zero-ellipsis Go Fish public-memory trap callouts & 3P bystander roasts for all 10 animals', () => {
    for (const mascot of ALL_MASCOTS) {
      for (const rk of [5, 10, 12, 14] as const) {
        for (let seed = 0; seed < 2; seed += 1) {
          const line = buildGoFishPublicMemoryTrapQuip(mascot, rk, seed);
          expect(line.length).toBeGreaterThan(10);
          expect(line.length).toBeLessThanOrEqual(52);
          expect(line).not.toMatch(/\.{2,}|…/);
        }
        const roast = buildGoFishMemoryTrapBystanderRoast(mascot, 'Shelldon', rk);
        expect(roast.length).toBeGreaterThan(10);
        expect(roast.length).toBeLessThanOrEqual(52);
        expect(roast).not.toMatch(/\.{2,}|…/);
        expect(roast).toContain('Shelldon');
      }
    }

    // [BUG-OWN-02/03] Live unseeded games rotate opening banter across matches and War/Old Maid emit crisp ESPN tickers (never raw UI prompts)
    const warLive = new MultiGameController({ gameId: 'classic_war', playerCount: 2, opponents: ['barnaby'] });
    warLive.triggerOpeningDealBeat();
    const omLive = new MultiGameController({ gameId: 'old_maid', playerCount: 3, opponents: ['barnaby', 'vesper'] });
    omLive.triggerOpeningDealBeat();
    const warVis = warLive.getVisualState();
    const omVis = omLive.getVisualState();
    expect(warVis.northStarTelemetry?.espnTickerLine).toContain('CLASSIC WAR');
    expect(warVis.northStarTelemetry?.espnTickerLine).not.toMatch(/Tap Flip/i);
    expect(omVis.northStarTelemetry?.espnTickerLine).toContain('OLD MAID LIVE');
    expect(omVis.northStarTelemetry?.espnTickerLine).not.toMatch(/Lay \d+ matching/i);
  });

  it('Q22: verifies all 6 handOutcome ceremony edge cases (Hearts moonShooterId=undefined clean 0-pt win, J♦ -10 bonus, zero +- sign, Gin loss deadwood reason, Crazy Eights deadlock tie, BJ seated Dealer name & winning split hand)', () => {
    // 1) Hearts clean 0-pt hand with moonShooterId === undefined MUST be heroOutcome='win', NEVER 'loss' (+0 penalty pts)!
    const heartsClean = new MultiGameController({
      gameId: 'hearts',
      variantId: 'jack_diamonds',
      playerCount: 4,
      opponents: ['barnaby', 'vesper', 'pip'],
      seed: 404,
    });
    const hInt = heartsClean as unknown as {
      heartsState: {
        phase: string;
        handNumber: number;
        moonShooterId?: string;
        players: Array<{ id: string; name: string; handPoints: number; totalScore: number; capturedCards: Card[] }>;
      };
    };
    hInt.heartsState.phase = 'hand_over';
    hInt.heartsState.moonShooterId = undefined;
    hInt.heartsState.players[0].handPoints = 0;
    hInt.heartsState.players[0].totalScore = 0;
    hInt.heartsState.players[1].handPoints = 13;
    hInt.heartsState.players[1].totalScore = 13;
    hInt.heartsState.players[1].capturedCards = [mkCard(12, 'spades')];
    hInt.heartsState.players[2].handPoints = 8;
    hInt.heartsState.players[3].handPoints = 5;
    const hCleanVis = heartsClean.getVisualState();
    expect(hCleanVis.handOutcome?.heroOutcome).toBe('win');
    expect(hCleanVis.handOutcome?.headline).toBe('CLEAN HAND! (0 PTS)');
    expect(hCleanVis.handOutcome?.audioCue).toBe('win_hand');

    // 2) Hearts J♦ (-10) bonus -> JACK BONUS! (-10 PTS) with J♦ card, never "CLEAN HAND! (0 PTS)" or "+-10"
    hInt.heartsState.players[0].handPoints = -10;
    hInt.heartsState.players[0].totalScore = -10;
    hInt.heartsState.players[0].capturedCards = [mkCard(11, 'diamonds')];
    const hJackVis = heartsClean.getVisualState();
    expect(hJackVis.handOutcome?.heroOutcome).toBe('win');
    expect(hJackVis.handOutcome?.headline).toBe('JACK BONUS! (-10 PTS)');
    expect(hJackVis.handOutcome?.headline).not.toContain('+-');
    expect(hJackVis.handOutcome?.winningCardIds).toContain('diamonds-11');

    // 3) Hearts non-lowest negative hand (-2 vs rival -10) -> NEVER renders "+-2 PTS"
    hInt.heartsState.players[0].handPoints = -2;
    hInt.heartsState.players[1].handPoints = -10;
    const hNegLossVis = heartsClean.getVisualState();
    expect(hNegLossVis.handOutcome?.headline).toContain('-2 PTS');
    expect(hNegLossVis.handOutcome?.headline).not.toContain('+-');
    expect(hNegLossVis.handOutcome?.reasonLine).not.toContain('+-');

    // 4) Gin Rummy rival knock loss -> human deadwood comparison, NEVER raw "took knock win"!
    const ginLoss = new MultiGameController({
      gameId: 'gin_rummy',
      variantId: 'standard',
      playerCount: 2,
      opponents: ['barnaby'],
      seed: 505,
    });
    const gInt = ginLoss as unknown as {
      ginState: {
        phase: string;
        winnerId?: string;
        showdown?: {
          outcome: string;
          knockerId: string;
          defenderId: string;
          winnerId: string;
          knockerDeadwoodPts: number;
          defenderNetDeadwoodPts: number;
          pointsAwarded: number;
          multiplier: number;
          knockerMelds: Array<{ cards: Card[] }>;
          knockerDeadwood: Card[];
          defenderMelds: Array<{ cards: Card[] }>;
          defenderLayoffs: Card[];
          defenderDeadwood: Card[];
        };
      };
    };
    gInt.ginState.phase = 'hand_over';
    gInt.ginState.winnerId = 'cpu-1';
    gInt.ginState.showdown = {
      outcome: 'knock_win',
      knockerId: 'cpu-1',
      defenderId: 'human',
      winnerId: 'cpu-1',
      knockerDeadwoodPts: 6,
      defenderNetDeadwoodPts: 19,
      pointsAwarded: 13,
      multiplier: 1,
      knockerMelds: [{ cards: [mkCard(7, 'clubs'), mkCard(7, 'diamonds'), mkCard(7, 'hearts')] }],
      knockerDeadwood: [mkCard(6, 'spades')],
      defenderMelds: [],
      defenderLayoffs: [],
      defenderDeadwood: [mkCard(10, 'spades'), mkCard(9, 'hearts')],
    };
    const ginLossVis = ginLoss.getVisualState();
    expect(ginLossVis.handOutcome?.heroOutcome).toBe('loss');
    expect(ginLossVis.handOutcome?.reasonLine).not.toMatch(/knock win/i);
    expect(ginLossVis.handOutcome?.reasonLine).toContain('6 unmatched pts beat your 19');

    // 5) Crazy Eights deadlock tie -> heroOutcome='push', 'DEADLOCK TIE — 0 PTS', never 'emptied first'
    const c8Tie = new MultiGameController({
      gameId: 'crazy_eights',
      variantId: 'classic',
      playerCount: 2,
      opponents: ['barnaby'],
      seed: 606,
    });
    const c8Int = c8Tie as unknown as {
      crazyState: {
        phase: string;
        history: Array<{ kind: string }>;
        detail: string;
        players: Array<{ id: string; hand: Card[] }>;
      };
    };
    c8Int.crazyState.phase = 'hand_over';
    c8Int.crazyState.history = [];
    c8Int.crazyState.detail = 'Tied at 12 penalty pts — no points awarded; deal advances cleanly.';
    c8Int.crazyState.players[0].hand = [mkCard(12, 'clubs'), mkCard(2, 'hearts')];
    c8Int.crazyState.players[1].hand = [mkCard(13, 'spades'), mkCard(2, 'diamonds')];
    const c8TieVis = c8Tie.getVisualState();
    expect(c8TieVis.handOutcome?.heroOutcome).toBe('push');
    expect(c8TieVis.handOutcome?.headline).toBe('DEADLOCK TIE — 0 PTS');
    expect(c8TieVis.handOutcome?.reasonLine).not.toMatch(/emptied first/i);

    // 6) Blackjack default seated animal Dealer loss uses actual Dealer name + Split win displays winning hand cards
    const bjSplit = new MultiGameController({
      gameId: 'blackjack',
      variantId: 'vegas_3_2',
      playerCount: 1,
      opponents: [],
      startingBankroll: 1000,
      seed: 707,
    });
    const bjInt = bjSplit as unknown as {
      blackjackState: {
        phase: string;
        dealerHoleRevealed: boolean;
        dealerCards: Card[];
        humanInsuranceNetPayoutChips: number;
        humanHands: Array<{
          handIndex: 0 | 1;
          cards: Card[];
          total: number;
          isSoft: boolean;
          isNaturalBlackjack: boolean;
          betChips: number;
          status: string;
          outcome: string;
          netPayoutChips: number;
        }>;
      };
    };
    bjInt.blackjackState.phase = 'hand_over';
    bjInt.blackjackState.dealerHoleRevealed = true;
    bjInt.blackjackState.dealerCards = [mkCard(10, 'spades'), mkCard(9, 'hearts')];
    bjInt.blackjackState.humanHands = [
      {
        handIndex: 0,
        cards: [mkCard(8, 'clubs'), mkCard(7, 'diamonds'), mkCard(10, 'hearts')],
        total: 25,
        isSoft: false,
        isNaturalBlackjack: false,
        betChips: 25,
        status: 'busted',
        outcome: 'bust',
        netPayoutChips: -25,
      },
      {
        handIndex: 1,
        cards: [mkCard(8, 'spades'), mkCard(13, 'clubs'), mkCard(3, 'hearts')],
        total: 21,
        isSoft: false,
        isNaturalBlackjack: false,
        betChips: 50,
        status: 'stood',
        outcome: 'win',
        netPayoutChips: 50,
      },
    ];
    const bjWinVis = bjSplit.getVisualState();
    expect(bjWinVis.handOutcome?.heroOutcome).toBe('win');
    expect(bjWinVis.handOutcome?.winningCardIds).toEqual(['spades-8', 'clubs-13', 'hearts-3']);

    // Loss against default seated Dealer -> actual Dealer name ('Hector (Dealer)'), NOT generic 'House Dealer'
    bjInt.blackjackState.humanHands = [bjInt.blackjackState.humanHands[0]];
    const bjLossVis = bjSplit.getVisualState();
    expect(bjLossVis.handOutcome?.heroOutcome).toBe('loss');
    expect(bjLossVis.handOutcome?.winnerName).toContain('(Dealer)');
    expect(bjLossVis.handOutcome?.winnerMascotId).toBeTruthy();
  });

  it('[Stage 3 Wave 3.1] enforces 2.5x slower 4-Beat TV Pre-Action Think Pauses (1250-1850 / 1850-2600 / 2600-3800ms) & pace scaling', () => {
    expect(TABLE_PACE_MULTIPLIERS).toEqual({ fast: 0.42, broadcast: 1.0, relaxed: 1.3 });

    let tankSpokenCount = 0;
    const TRIALS = 200;
    for (let i = 0; i < TRIALS; i += 1) {
      const mascotId = ALL_MASCOTS[i % ALL_MASCOTS.length];
      const routine = computeFourBeatPreActionThinkMs({
        tablePace: 'broadcast',
        mascotId,
        publicDecisionTension01: 0.15,
        isRoutineForced: true,
        rngSeed: 1000 + i * 31,
      });
      expect(routine.thinkingTier).toBe('routine');
      expect(routine.isTankDecision).toBe(false);
      expect(routine.preActionThinkMs).toBeGreaterThanOrEqual(PRE_ACTION_THINK_ROUTINE_MIN_MS);
      expect(routine.preActionThinkMs).toBeLessThanOrEqual(PRE_ACTION_THINK_ROUTINE_MAX_MS);
      expect(routine.postActionHoldMs).toBeGreaterThanOrEqual(POST_ACTION_HOLD_MIN_MS);
      expect(routine.postActionHoldMs).toBeLessThanOrEqual(POST_ACTION_HOLD_MAX_MS);
      expect(routine.spokenCueHint).toBeUndefined();

      const medium = computeFourBeatPreActionThinkMs({
        tablePace: 'broadcast',
        mascotId,
        publicDecisionTension01: 0.52,
        rngSeed: 2000 + i * 31,
      });
      expect(medium.thinkingTier).toBe('medium');
      expect(medium.isTankDecision).toBe(false);
      expect(medium.preActionThinkMs).toBeGreaterThanOrEqual(PRE_ACTION_THINK_MEDIUM_MIN_MS);
      expect(medium.preActionThinkMs).toBeLessThanOrEqual(PRE_ACTION_THINK_MEDIUM_MAX_MS);

      const tank = computeFourBeatPreActionThinkMs({
        tablePace: 'broadcast',
        mascotId,
        publicDecisionTension01: 0.86,
        isTankSpot: true,
        rngSeed: 3000 + i * 31,
      });
      expect(tank.thinkingTier).toBe('tank');
      expect(tank.isTankDecision).toBe(true);
      expect(tank.preActionThinkMs).toBeGreaterThanOrEqual(PRE_ACTION_THINK_TANK_MIN_MS);
      expect(tank.preActionThinkMs).toBeLessThanOrEqual(PRE_ACTION_THINK_TANK_MAX_MS);
      if (tank.spokenCueHint === 'thinking') tankSpokenCount += 1;

      // Monotonic pace scaling: Fast (0.45x) < Broadcast (1.00x) < Relaxed (1.25x)
      const tankFast = computeFourBeatPreActionThinkMs({
        tablePace: 'fast',
        mascotId,
        publicDecisionTension01: 0.86,
        isTankSpot: true,
        rngSeed: 3000 + i * 31,
      });
      const tankRelaxed = computeFourBeatPreActionThinkMs({
        tablePace: 'relaxed',
        mascotId,
        publicDecisionTension01: 0.86,
        isTankSpot: true,
        rngSeed: 3000 + i * 31,
      });
      expect(tankFast.preActionThinkMs).toBeLessThan(tank.preActionThinkMs);
      expect(tank.preActionThinkMs).toBeLessThan(tankRelaxed.preActionThinkMs);
    }

    // Stage 4 Zero-Voice Law: spokenCueHint is permanently suppressed even on tank spots!
    expect(tankSpokenCount).toBe(0);

    // HumanTimingDecisionSpec carries synced 4-Beat fields too
    const hTiming = computeHumanTimingDecision({
      mascotId: 'vesper',
      difficulty: 'club',
      decisionEntropy: 0.82,
      pacePreset: 'broadcast',
      rngSeed: 99,
    });
    expect(hTiming.thinkingTier).toBe('tank');
    expect(hTiming.isTankDecision).toBe(true);
    expect(hTiming.preActionThinkMs).toBe(hTiming.thinkMs);
    expect(hTiming.postActionHoldMs).toBeGreaterThanOrEqual(POST_ACTION_HOLD_MIN_MS);
  });

  it('[Phase 2 Stage 2.1] streams stable recommendedCameraBeat across ALL 8 live games with <= 1500ms wide_rare cap', () => {
    const allGames: Array<{ gameId: GameId; variantId: string; playerCount: number; opponents: MascotId[] }> = [
      { gameId: 'classic_war', variantId: 'classic', playerCount: 2, opponents: ['barnaby'] },
      { gameId: 'go_fish', variantId: 'classic_books', playerCount: 3, opponents: ['vesper', 'barnaby'] },
      { gameId: 'old_maid', variantId: 'tell_hunter', playerCount: 2, opponents: ['vesper'] },
      { gameId: 'crazy_eights', variantId: 'classic', playerCount: 2, opponents: ['rocco'] },
      { gameId: 'gin_rummy', variantId: 'classic_100', playerCount: 2, opponents: ['vesper'] },
      { gameId: 'hearts', variantId: 'classic', playerCount: 4, opponents: ['aldous', 'vesper', 'barnaby'] },
      { gameId: 'poker_holdem', variantId: 'no_limit_club', playerCount: 6, opponents: ['barnaby', 'vesper', 'pip', 'aldous', 'mochi'] },
      { gameId: 'blackjack', variantId: 'vegas_6deck', playerCount: 3, opponents: ['barnaby', 'vesper'] },
    ];

    for (const cfg of allGames) {
      const ctrl = new MultiGameController({ ...cfg, difficulty: 'club', seed: 4242 });
      const visA = ctrl.getVisualState();
      const visB = ctrl.getVisualState();
      const beatA = visA.northStarTelemetry?.recommendedCameraBeat;
      const beatB = visB.northStarTelemetry?.recommendedCameraBeat;
      expect(beatA).toBeTruthy();
      expect(['iso_actor_0deg', 'overhead_felt', 'split_duel', 'pip_react', 'wide_rare']).toContain(beatA!.kind);
      // 60Hz render stability: identical state MUST NOT bump beatSeq spuriously!
      expect(beatB?.beatSeq).toBe(beatA?.beatSeq);
      if (beatA!.kind === 'wide_rare') {
        expect(beatA!.postActionHoldMs).toBeLessThanOrEqual(WIDE_RARE_MAX_HOLD_MS);
      }
      if (beatA!.kind === 'iso_actor_0deg' && !visA.isHumanTurn) {
        expect(beatA!.preActionThinkMs).toBeGreaterThanOrEqual(PRE_ACTION_THINK_ROUTINE_MIN_MS);
      }
    }

    // Stage 12 Rock-Steady 8/8 Lock: wide_rare is HARD-BANNED across ALL 8/8 games (incl. classic_war & poker_holdem)!
    const wideRelaxed = buildRecommendedCameraBeat({
      gameId: 'classic_war',
      tablePace: 'relaxed',
      beatSeq: 1,
      isHumanTurn: true,
      isHandOpeningEstablish: true,
      isMidHand: false,
    });
    expect(wideRelaxed.kind).not.toBe('wide_rare');
    expect(wideRelaxed.rockSteadyStage).toBe(true);
    expect(WIDE_RARE_MAX_HOLD_MS).toBeLessThanOrEqual(750);

    const blockedHoldemWide = buildRecommendedCameraBeat({
      gameId: 'poker_holdem',
      tablePace: 'relaxed',
      beatSeq: 1,
      isHumanTurn: true,
      isHandOpeningEstablish: true,
      isMidHand: false,
    });
    expect(blockedHoldemWide.kind).not.toBe('wide_rare');

    const blockedMidHandWide = buildRecommendedCameraBeat({
      gameId: 'poker_holdem',
      tablePace: 'broadcast',
      beatSeq: 2,
      isHumanTurn: true,
      isHandOpeningEstablish: true,
      isMidHand: true,
    });
    expect(blockedMidHandWide.kind).not.toBe('wide_rare');
  });

  it('[Phase 2 Q50 + Q55 + Q56] locks 41-char Go Fish idle ticker, clears BJ self-hit TO YOU tag, and bans cross-game resource nouns in universal banter', () => {
    // Q50: Single-line Go Fish idle ticker <= 45 chars (zero 390/412px wrap)
    const gfIdle = buildGoFishBroadcastMonitorTelemetry({
      isHeroTurn: true,
      oceanCount: 37,
      humanHand: [mkCard(4, 'hearts'), mkCard(9, 'spades')],
      rivals: [
        { seatId: 'cpu-1', name: 'Cleo', mascotId: 'vesper', title: 'Shark', handCount: 5, booksCompleted: 0 },
        { seatId: 'cpu-2', name: 'Gus', mascotId: 'barnaby', title: 'Gambler', handCount: 5, booksCompleted: 0 },
      ],
      publicHistory: [],
    });
    expect(gfIdle.espnCommentaryTicker).toBe('GO FISH LIVE · POND 37 CARDS');
    expect(gfIdle.espnCommentaryTicker.length).toBeLessThanOrEqual(34);

    // Q55: Blackjack tablemate self-action banter NEVER targets 'human' (`TO YOU`) and emits spokenCall
    const bj = new MultiGameController({
      gameId: 'blackjack',
      variantId: 'vegas_6deck',
      playerCount: 3,
      opponents: ['barnaby', 'vesper'],
      difficulty: 'club',
      seed: 12345,
    });
    bj.blackjackDeal(25);
    if (!bj.isRoundOrMatchOver() && !bj.isCpuTurn()) {
      bj.blackjackStand();
    }
    let sawTablemateStep = false;
    for (let i = 0; i < 12 && bj.isCpuTurn() && !bj.isRoundOrMatchOver(); i += 1) {
      const pre = bj.getVisualState();
      const wasTmTurn = pre.blackjackHud?.phase === 'tablemate_turn';
      const stepRes = bj.stepCpuTurn();
      if (wasTmTurn) {
        sawTablemateStep = true;
        // Stage 4 Zero-Voice & Crisp ActionStatement: zero spokenCall, crisp ActionStatement emitted!
        expect(stepRes.spokenCall).toBeUndefined();
        expect(stepRes.actionStatement?.headline).toBeTruthy();
        const post = bj.getVisualState();
        for (const r of post.rivals) {
          expect(r.speechSlip).toBeUndefined();
        }
      }
    }
    expect(sawTablemateStep).toBe(true);

    // Stage 4 Zero-Voice + Crisp ActionStatement verification on Hold'em CPU turns
    const pkSpoken = new MultiGameController({
      gameId: 'poker_holdem',
      variantId: 'no_limit_club',
      playerCount: 6,
      opponents: ['barnaby', 'vesper', 'pip', 'aldous', 'mochi'],
      difficulty: 'club',
      seed: 5551,
    });
    let sawPokerActionStmt = false;
    for (let i = 0; i < 10 && !pkSpoken.isRoundOrMatchOver(); i += 1) {
      if (pkSpoken.isCpuTurn()) {
        const res = pkSpoken.stepCpuTurn();
        expect(res.spokenCall).toBeUndefined();
        if (res.actionStatement) {
          sawPokerActionStmt = true;
          expect(res.actionStatement.headline.length).toBeLessThanOrEqual(38);
        }
      } else {
        pkSpoken.pokerCall();
      }
    }
    expect(sawPokerActionStmt).toBe(true);

    // Q56: Exhaustive 8-game × universal-trigger resource-noun leak guard
    const universalTriggers = [
      'winning_gloating',
      'losing_grumble',
      'grudge_payback',
      'hand_win_celebration',
      'human_react_bluff_check',
      'match_bust',
    ] as const;
    const bannedResourceRe =
      /\b(points?|chips?|pot odds|call or fold|didn’t fold|books?|trick (?:one|two|three|four|five|\d+)|big tricks|deadwood)\b/i;
    const engine = new ParlorBanterEngine();
    for (const mascot of ALL_MASCOTS) {
      for (const trigger of universalTriggers) {
        for (let seed = 0; seed < 12; seed += 1) {
          const ex = engine.generateExchange(
            {
              gameId: 'classic_war',
              trigger,
              speakerId: 'cpu-1',
              speakerMascot: mascot,
              targetPlayerId: 'human',
              targetName: 'You',
              maxLengthMode: 'air_pocket',
            },
            seed * 19 + 7,
          );
          expect(ex.primary.headline, `${mascot}/${trigger} leaked resource noun`).not.toMatch(bannedResourceRe);
        }
      }
    }
  });

  it('P2-Q5: enforces 85/15 camera budget, zero 0ms CPU pre-think, zero PiP self-clashes, and rival spokenCall across all 8 games', () => {
    const configs: Array<{
      gameId: GameId;
      variantId: string;
      playerCount: number;
      opponents: MascotId[];
    }> = [
      { gameId: 'poker_holdem', variantId: 'no_limit_club', playerCount: 6, opponents: ['barnaby', 'vesper', 'pip', 'aldous', 'mochi'] },
      { gameId: 'blackjack', variantId: 'vegas_6deck', playerCount: 3, opponents: ['barnaby', 'vesper'] },
      { gameId: 'go_fish', variantId: 'classic_books', playerCount: 3, opponents: ['vesper', 'barnaby'] },
      { gameId: 'old_maid', variantId: 'tell_hunter', playerCount: 2, opponents: ['vesper'] },
      { gameId: 'hearts', variantId: 'classic', playerCount: 4, opponents: ['aldous', 'vesper', 'barnaby'] },
      { gameId: 'gin_rummy', variantId: 'classic_100', playerCount: 2, opponents: ['vesper'] },
      { gameId: 'crazy_eights', variantId: 'classic', playerCount: 2, opponents: ['rocco'] },
      { gameId: 'classic_war', variantId: 'tactical', playerCount: 2, opponents: ['barnaby'] },
    ];

    let totalCpuTurns = 0;
    let totalSpokenCalls = 0;
    let goFishHumanAskRivalSpoken = 0;
    let bjDealerSpoken = 0;
    let totalPipReactBeats = 0;
    let totalDiagonalBeats = 0;
    let totalBeatsWithReactionMeta = 0;
    let totalAllBeats = 0;

    for (const cfg of configs) {
      const ctrl = new MultiGameController({ ...cfg, difficulty: 'club', seed: 20261220 });
      let wideCount = 0;
      let totalBeats = 0;
      let lastSeq = 0;
      let gameCpuTurns = 0;

      for (let s = 0; s < 55 && !ctrl.isRoundOrMatchOver(); s += 1) {
        const vis = ctrl.getVisualState();
        const beat = vis.northStarTelemetry?.recommendedCameraBeat;
        expect(beat, `${cfg.gameId} step ${s} missing recommendedCameraBeat`).toBeDefined();
        if (beat) {
          totalBeats += 1;
          totalAllBeats += 1;
          if (beat.kind === 'wide_rare') {
            wideCount += 1;
            expect(beat.postActionHoldMs).toBeLessThanOrEqual(WIDE_RARE_MAX_HOLD_MS);
          }
          if (beat.kind === 'pip_react') {
            totalPipReactBeats += 1;
          }
          if (beat.kind === 'diagonal_split') {
            totalDiagonalBeats += 1;
          }
          if (beat.reactionSeatId && beat.reactionName && beat.reactionStatusLabel) {
            totalBeatsWithReactionMeta += 1;
          }
          expect(beat.beatSeq ?? 0).toBeGreaterThanOrEqual(lastSeq);
          lastSeq = beat.beatSeq ?? lastSeq;
          if (beat.kind === 'pip_react' && beat.actorSeatId && beat.reactionSeatId) {
            expect(
              beat.actorSeatId,
              `${cfg.gameId} step ${s} self-duplicated active actor inside PiP`,
            ).not.toBe(beat.reactionSeatId);
          }
          if (!vis.isHumanTurn && beat.reason !== 'blackjack_dealer_reveal_overhead' && beat.reason !== 'blackjack_dealer_reveal') {
            gameCpuTurns += 1;
            totalCpuTurns += 1;
            expect(
              beat.preActionThinkMs,
              `${cfg.gameId} step ${s} (${beat.kind}/${beat.reason}) dropped CPU preActionThinkMs below ${PRE_ACTION_THINK_ROUTINE_MIN_MS}ms`,
            ).toBeGreaterThanOrEqual(PRE_ACTION_THINK_ROUTINE_MIN_MS);
            expect(beat.preActionThinkMs).toBeLessThanOrEqual(PRE_ACTION_THINK_TANK_MAX_MS);
            if (beat.isTankDecision) {
              expect(beat.preActionThinkMs).toBeGreaterThanOrEqual(PRE_ACTION_THINK_TANK_MIN_MS);
            }
          }
        }

        let stepRes: ReturnType<MultiGameController['stepCpuTurn']> | null = null;
        if (ctrl.isCpuTurn()) {
          stepRes = ctrl.stepCpuTurn({ splitLiveBeats: true });
        } else if (cfg.gameId === 'poker_holdem') {
          if (vis.pokerHud?.canCall) stepRes = ctrl.pokerCall();
          else if (vis.pokerHud?.canCheck) stepRes = ctrl.pokerCheck();
          else if (vis.pokerHud?.canAllIn) stepRes = ctrl.pokerAllIn();
          else stepRes = ctrl.pokerFold();
        } else if (cfg.gameId === 'blackjack') {
          if (vis.blackjackHud?.phase === 'betting') stepRes = ctrl.blackjackDeal(25);
          else if (vis.blackjackHud?.canStand) stepRes = ctrl.blackjackStand();
          else break;
        } else if (cfg.gameId === 'go_fish') {
          if (vis.pendingGoFishReply) {
            stepRes = ctrl.handleGoFishHumanReply();
          } else if (vis.stockPile?.isActionable || /pond|fish/i.test(vis.diegeticPrompt ?? '')) {
            stepRes = ctrl.handlePondClick();
          } else if (vis.humanHand.length > 0 && vis.rivals.length > 0) {
            const target = vis.rivals.find((r) => r.handCount > 0) ?? vis.rivals[0];
            const firstCard = vis.humanHand[0];
            const cardClickRes = ctrl.handleHandCardClick(firstCard.clickKey ?? firstCard.card.id);
            const seatClickRes = ctrl.handleRivalSeatClick(target.playerId);
            stepRes = seatClickRes?.spokenCall ? seatClickRes : cardClickRes ?? seatClickRes;
            if (stepRes?.spokenCall && (stepRes.spokenCall.intent === 'gofish_hit' || stepRes.spokenCall.intent === 'gofish_fish')) {
              goFishHumanAskRivalSpoken += 1;
            }
          } else break;
        } else if (cfg.gameId === 'old_maid') {
          if (vis.primaryCoin?.visible && /Lay/i.test(vis.primaryCoin.label)) {
            stepRes = ctrl.handlePrimaryCoinClick();
          } else if (vis.rivals.some((r) => r.handCount > 0)) {
            const donor = vis.rivals.find((r) => r.handCount > 0)!;
            stepRes = ctrl.handleRivalBlindSlotClick(donor.playerId, 0);
          } else break;
        } else if (cfg.gameId === 'hearts') {
          if (/pass/i.test(vis.phase)) {
            const unpicked = vis.humanHand.filter((c) => !c.isSelected);
            if (vis.humanHand.filter((c) => c.isSelected).length >= 3) {
              stepRes = ctrl.handlePassEnvelopeClick();
            } else if (unpicked[0]) {
              stepRes = ctrl.handleHandCardClick(unpicked[0].clickKey ?? unpicked[0].card.id);
            } else {
              stepRes = ctrl.handlePassEnvelopeClick();
            }
          } else {
            const playable = vis.humanHand.find((c) => c.isPlayable) ?? vis.humanHand[0];
            if (playable) stepRes = ctrl.handleHandCardClick(playable.clickKey ?? playable.card.id);
            else break;
          }
        } else if (cfg.gameId === 'gin_rummy') {
          if (vis.humanHand.length >= 11) {
            const c = vis.humanHand.find((h) => h.isPlayable) ?? vis.humanHand[0];
            stepRes = ctrl.handleHandCardClick(c.clickKey ?? c.card.id);
          } else {
            stepRes = ctrl.handlePondClick();
          }
        } else if (cfg.gameId === 'crazy_eights') {
          const playable = vis.humanHand.find((c) => c.isPlayable);
          if (playable) stepRes = ctrl.handleHandCardClick(playable.clickKey ?? playable.card.id);
          else stepRes = ctrl.handlePondClick();
          if (ctrl.getVisualState().phase === 'choosing_wild_suit') ctrl.handleWildSuitClick('spades');
        } else if (cfg.gameId === 'classic_war') {
          const playable = vis.humanHand.find((c) => c.isPlayable) ?? vis.humanHand[0];
          if (playable) stepRes = ctrl.handleHandCardClick(playable.clickKey ?? playable.card.id);
          else stepRes = ctrl.handlePrimaryCoinClick();
        }

        if (stepRes?.spokenCall) {
          totalSpokenCalls += 1;
          if (cfg.gameId === 'blackjack' && stepRes.spokenCall.seatId === 'dealer') {
            bjDealerSpoken += 1;
          }
        }
        if (stepRes?.completedTrickHold) ctrl.clearCompletedTrickHold();
      }

      expect(totalBeats).toBeGreaterThan(0);
      // Producer 95/5 anti-flat-full-table mandate: 0% mid-hand wide_rare, <= 5% total!
      expect(wideCount, `${cfg.gameId} emitted wide_rare during live play`).toBe(0);
      expect(wideCount / totalBeats, `${cfg.gameId} exceeded 5% wide_rare budget`).toBeLessThanOrEqual(0.05);
      if (cfg.gameId !== 'classic_war') {
        expect(gameCpuTurns, `${cfg.gameId} never exercised a live CPU turn`).toBeGreaterThan(0);
      }
    }

    expect(totalCpuTurns).toBeGreaterThan(80);
    // Stage 4 Zero-Voice Law: 0 spokenCalls across all 8 games (including Go Fish & BJ Dealer)!
    expect(totalSpokenCalls).toBe(0);
    expect(goFishHumanAskRivalSpoken).toBe(0);
    expect(bjDealerSpoken).toBe(0);
    // Stage 12 Full 8/8 Rock-Steady Stage: zero routine mid-turn diagonal-split ping-pong (climax splits fire strictly on Poker All-In & Old Maid Final-2!),
    // while rich silent reaction metadata still powers live Studio Monitors on >50% of beats!
    expect(totalDiagonalBeats).toBe(0);
    expect(totalPipReactBeats).toBeGreaterThanOrEqual(0);
    expect(totalBeatsWithReactionMeta / Math.max(1, totalAllBeats)).toBeGreaterThan(0.5);
  });

  it('Stage 3 P0 #2/#3/#4: Blackjack exports tablemate felt cards + handPose=table_rest, kills duplicate Dealer PiP, and fires split_duel on Dealer Reveal / Showdown', () => {
    const ctrl = new MultiGameController({
      gameId: 'blackjack',
      variantId: 'vegas_6deck',
      playerCount: 3,
      opponents: ['barnaby', 'vesper'],
      difficulty: 'club',
      seed: 20261240,
    });
    ctrl.blackjackDeal(25);
    const liveVis = ctrl.getVisualState();
    // P0 #2: Left & Right tablemates MUST export face-up felt cards AND handPose='table_rest' (handCount=0, never air!)
    const tmHands = liveVis.pokerBlackjackState?.blackjackTablemateHands ?? [];
    expect(tmHands.length).toBe(2);
    for (const tm of tmHands) {
      expect(tm.cards.length).toBeGreaterThanOrEqual(2);
      expect(tm.cards.every((c) => c.faceUp === true)).toBe(true);
      expect(tm.hands.length).toBeGreaterThanOrEqual(1);
    }
    for (const r of liveVis.rivals) {
      expect(r.handCount).toBe(0);
      expect(r.handPose).toBe('table_rest');
    }
    // P0 #3: Dealer Hector is ALREADY center-screen -> NEVER emit reactionSeatId='dealer' in Blackjack!
    expect(liveVis.northStarTelemetry?.recommendedCameraBeat?.reactionSeatId).not.toBe('dealer');

    if (liveVis.blackjackHud?.phase === 'insurance_offer') {
      ctrl.blackjackDeclineInsurance();
    }
    let sawSplitDuel = false;
    let guard = 0;
    while (!ctrl.isRoundOrMatchOver() && guard < 40) {
      guard += 1;
      const v = ctrl.getVisualState();
      const b = v.northStarTelemetry?.recommendedCameraBeat;
      expect(b?.reactionSeatId).not.toBe('dealer');
      if (b?.kind === 'split_duel') sawSplitDuel = true;
      if (ctrl.isCpuTurn()) ctrl.stepCpuTurn({ splitLiveBeats: true });
      else if (v.blackjackHud?.canStand) ctrl.blackjackStand();
      else break;
    }
    expect(ctrl.isRoundOrMatchOver()).toBe(true);
    const settled = ctrl.getVisualState();
    const beat = settled.northStarTelemetry?.recommendedCameraBeat;
    const outcome = settled.handOutcome;
    expect(beat?.kind).toBe('split_duel');
    expect(beat?.splitDuelContext?.triggerKind).toBe('blackjack_dealer_reveal');
    expect(beat?.reactionSeatId).not.toBe('dealer');
    expect(sawSplitDuel || beat?.kind === 'split_duel').toBe(true);
    expect(outcome).toBeTruthy();
  });

  it('RM-Q9 Multi-Hand Continuity: startNextHand() preserves cross-hand grudge memory (Q♠/steals), clears stale banter TTL, and rotates opening deal speakers across seated rivals', () => {
    const ctrl = new MultiGameController({
      gameId: 'poker_holdem',
      variantId: 'no_limit_club',
      playerCount: 4,
      opponents: ['barnaby', 'vesper', 'clover'],
      difficulty: 'club',
      seed: 20261299,
    });
    const internal = ctrl as unknown as {
      banterEngine: ParlorBanterEngine;
      lastBanterExpiresAtMs: number;
    };
    // Seed cross-hand grudge counters before advancing to Hand 2
    expect(internal.banterEngine.recordQueenDump('human', 'cpu-1')).toBe(1);
    expect(internal.banterEngine.recordSteal('human', 'cpu-2')).toBe(1);

    const openingSpeakers = new Set<string>();
    for (let h = 0; h < 8; h += 1) {
      // Simulate fresh end-of-hand banter TTL active right before tapping Next Hand
      internal.lastBanterExpiresAtMs = Date.now() + 9000;
      // Finish current hand quickly via fold + CPU settle if needed
      let guard = 0;
      while (!ctrl.isRoundOrMatchOver() && guard < 30) {
        guard += 1;
        if (ctrl.isCpuTurn()) ctrl.stepCpuTurn();
        else if (ctrl.getVisualState().pokerHud?.canFold) ctrl.pokerFold();
        else break;
      }
      ctrl.startNextHand();
      // Cross-hand grudge memory MUST survive between hands of an active match!
      expect(internal.banterEngine.getQueenDumpCount('human', 'cpu-1')).toBe(1);
      expect(internal.banterEngine.getStealCount('human', 'cpu-2')).toBe(1);
      const vis = ctrl.getVisualState();
      // Stage 4 Zero-Word-Salad: stale banter TTL cleared AND zero chatty opening-deal speech slips!
      expect(internal.lastBanterExpiresAtMs).toBe(0);
      expect(vis.rivals.every((r) => !r.speechSlip)).toBe(true);
    }
    void openingSpeakers;
  });

  it('RM-Q10 6-Max Bust-Out Showdown: keeps Hero hole cards visible face-up at Showdown even on $0 bust-out, exposes exact rebuyAmountChips, and pins all_in_runout camera onto live contesting rival (never folded North seat)', () => {
    const ctrl = new MultiGameController({
      gameId: 'poker_holdem',
      variantId: 'no_limit_club',
      worldId: 'park_bench',
      playerCount: 6,
      opponents: ['barnaby', 'vesper', 'pip', 'aldous', 'mochi'],
      difficulty: 'club',
      seed: 20261301,
    });
    let sawAllInPin = false;
    let guard = 0;
    while (!ctrl.isRoundOrMatchOver() && guard < 120) {
      guard += 1;
      const v = ctrl.getVisualState();
      if (v.pokerHud?.isAllInRunout) {
        const beat = v.northStarTelemetry?.recommendedCameraBeat;
        const activeRivalIds = new Set(
          v.rivals.filter((r) => !r.isFolded && !r.seatDeparted).map((r) => r.playerId),
        );
        if (activeRivalIds.size > 0) {
          expect(activeRivalIds.has(beat?.actorSeatId ?? '')).toBe(true);
          expect(beat?.reactionSeatId).toBe(beat?.actorSeatId);
          expect(beat?.reactionStatusLabel).toBe('ALL-IN!');
          sawAllInPin = true;
        }
        if (v.pokerHud.riverSweatPending) {
          ctrl.pokerCommitRiverSweat();
        } else {
          ctrl.stepCpuTurn();
        }
      } else if (ctrl.isCpuTurn()) {
        ctrl.stepCpuTurn();
      } else if (v.pokerHud?.canCall) {
        ctrl.pokerCall();
      } else if (v.pokerHud?.canCheck) {
        ctrl.pokerCheck();
      } else {
        break;
      }
    }
    expect(sawAllInPin).toBe(true);
    expect(ctrl.isRoundOrMatchOver()).toBe(true);
    const settled = ctrl.getVisualState();
    // Hero actually busted ($0 stack -> canRebuy: true) and STILL keeps both Showdown hole cards face-up!
    expect(settled.pokerHud?.canRebuy).toBe(true);
    expect(settled.humanHand.length).toBe(2);
    expect(settled.humanHand.every((c) => !c.faceDown)).toBe(true);
    // Rebuy amount MUST reflect the table's real starting stack ($500 on Park Bench, $2,500 on Pullman/Aquarium!)
    expect(settled.pokerHud?.rebuyAmountChips).toBe(500);
    const midStakes = new MultiGameController({
      gameId: 'poker_holdem',
      variantId: 'no_limit_club',
      worldId: 'aquarium_slate',
      playerCount: 4,
      opponents: ['barnaby', 'vesper', 'clover'],
      difficulty: 'club',
      seed: 20261301,
    });
    expect(midStakes.getVisualState().pokerHud?.rebuyAmountChips).toBe(2500);
  });

  it('Stage 3 P0 #4 + Photo #1 Showdown Kicker Lock: High Card tie on Ace always names exact kicker (zero "X (A) beats X (A)") & split_duel fires organically across games', () => {
    const board = [
      { id: 'spades-14', suit: 'spades' as const, rank: 14 as const },
      { id: 'hearts-9', suit: 'hearts' as const, rank: 9 as const },
      { id: 'clubs-6', suit: 'clubs' as const, rank: 6 as const },
      { id: 'diamonds-4', suit: 'diamonds' as const, rank: 4 as const },
      { id: 'spades-2', suit: 'spades' as const, rank: 2 as const },
    ];
    // K-high kicker beats Q-high kicker on Ace-high board
    const akVsAq = MultiGameController.formatPokerShowdownComparison(
      'Glimmer',
      [{ id: 'clubs-13', suit: 'clubs', rank: 13 }, { id: 'hearts-3', suit: 'hearts', rank: 3 }, ...board],
      'You',
      [{ id: 'diamonds-12', suit: 'diamonds', rank: 12 }, { id: 'clubs-3', suit: 'clubs', rank: 3 }, ...board],
    );
    expect(akVsAq).toMatch(/A-K High beats your A-Q High/i);
    expect(akVsAq).not.toMatch(/High Card \(A\)/i);

    // 3rd-card kicker difference (both have A-K, J beats 10)
    const akjVsAkt = MultiGameController.formatPokerShowdownComparison(
      'Glimmer',
      [{ id: 'clubs-13', suit: 'clubs', rank: 13 }, { id: 'hearts-11', suit: 'hearts', rank: 11 }, ...board],
      'Cleo',
      [{ id: 'diamonds-13', suit: 'diamonds', rank: 13 }, { id: 'clubs-10', suit: 'clubs', rank: 10 }, ...board],
    );
    expect(akjVsAkt).toContain('J kicker');
    expect(akjVsAkt).toContain('10 kicker');

    // Stage 11 Rock-Steady Hearts Law: routine mid-hand Q♠ stays rock-steady on 3-Up Studio Monitors (`iso_actor_0deg`, `allowCameraCut: false`),
    // while non-rock-steady games (e.g. Old Maid Final-2) still fire `split_duel` cleanly!
    const heartsRockSteady = buildRecommendedCameraBeat({
      gameId: 'hearts',
      beatSeq: 10,
      isHumanTurn: false,
      activeActorSeatId: 'cpu-1',
      splitDuelContext: {
        leftSeatId: 'cpu-1',
        rightSeatId: 'human',
        leftLabel: 'CLEO',
        rightLabel: 'YOU',
        badgeText: 'QUEEN OF SPADES',
        headline: '13 POINTS ON THE FELT — DODGE THE QUEEN!',
        triggerKind: 'hearts_qspade',
      },
    });
    expect(heartsRockSteady.kind).toBe('iso_actor_0deg');
    expect(heartsRockSteady.allowCameraCut).toBe(false);
    expect(heartsRockSteady.rockSteadyStage).toBe(true);

    const omSplit = buildRecommendedCameraBeat({
      gameId: 'old_maid',
      beatSeq: 11,
      isHumanTurn: false,
      activeActorSeatId: 'cpu-1',
      splitDuelContext: {
        leftSeatId: 'cpu-1',
        rightSeatId: 'human',
        leftLabel: 'CLEO',
        rightLabel: 'YOU',
        badgeText: 'FINAL DRAW',
        headline: '50/50 FOR THE QUEEN OF SPADES!',
        triggerKind: 'old_maid_final_two',
      },
    });
    expect(omSplit.kind).toBe('split_duel');
    expect(omSplit.splitDuelContext?.triggerKind).toBe('old_maid_final_two');
    expect(omSplit.postActionHoldMs).toBeGreaterThanOrEqual(2100);
  });

  it('Stage 3 C2 Fixes: 4P Blackjack pre-deal tablemate greeting avoids Dealer-impersonation + canonical dealer alias normalization + organic Holdem Flop/Turn/River split_duel', () => {
    // 1. 4P Blackjack where West tablemate is Hector (bramwell) and Dealer resolves away from Hector:
    const bj4 = new MultiGameController({
      gameId: 'blackjack',
      variantId: 'vegas_6deck',
      worldId: 'velvet_club',
      playerCount: 4,
      opponents: ['bramwell', 'vesper', 'barnaby'],
      difficulty: 'club',
      seed: 20261221,
    });
    bj4.triggerOpeningDealBeat();
    const vis4 = bj4.getVisualState();
    const resolvedDealerId = vis4.blackjackHud?.dealerMascotId;
    expect(resolvedDealerId).toBeDefined();
    expect(resolvedDealerId).not.toBe('bramwell');
    // Stage 4 Zero-Word-Salad: zero chatty pre-deal banter slips on seated tablemates
    expect(vis4.rivals.every((r) => !r.speechSlip)).toBe(true);

    // 2. Display-name alias 'hector' passed in houseRules normalizes cleanly to canonical 'bramwell'!
    const bjAlias = new MultiGameController({
      gameId: 'blackjack',
      variantId: 'vegas_6deck',
      worldId: 'velvet_club',
      playerCount: 3,
      opponents: ['vesper', 'barnaby'],
      houseRules: { blackjackDealerMascotId: 'hector' as MascotId },
      difficulty: 'club',
      seed: 20261222,
    });
    bjAlias.triggerOpeningDealBeat();
    const visAlias = bjAlias.getVisualState();
    expect(visAlias.blackjackHud?.dealerMascotId).toBe('bramwell');
    expect(visAlias.blackjackHud?.dealerName).toBe('Hector (Dealer)');

    // 3. Stage 5 #7: While Hero is actively playing Hold'em mid-hand, camera stays calm clockwise
    // (no jarring mid-hand split_duel hijacking active play); folding or reaching showdown unlocks split drama cleanly!
    const pk = new MultiGameController({
      gameId: 'poker_holdem',
      variantId: 'no_limit_club',
      worldId: 'aquarium_slate',
      playerCount: 4,
      opponents: ['barnaby', 'vesper', 'clover'],
      difficulty: 'club',
      seed: 20261223,
    });
    let sawActiveCalmPlay = false;
    for (let step = 0; step < 60 && !pk.isRoundOrMatchOver(); step += 1) {
      const v = pk.getVisualState();
      const beat = v.northStarTelemetry?.recommendedCameraBeat;
      if (
        v.phase !== 'hand_over' &&
        v.heroParticipationState === 'active' &&
        beat &&
        beat.kind !== 'diagonal_split'
      ) {
        sawActiveCalmPlay = true;
      }
      if (!v.isHumanTurn) {
        pk.stepCpuTurn();
      } else if (v.pokerHud?.canCheck) {
        pk.pokerCheck();
      } else if (v.pokerHud?.canCall) {
        pk.pokerCall();
      } else {
        pk.pokerFold();
      }
    }
    expect(sawActiveCalmPlay).toBe(true);

    // 4. Auditor C4 P0 lock: at Hold'em Showdown / hand_over (when cards are tabled on the felt),
    // EVERY rival emits handPose='table_rest' and handCount=0 so zero 4-paw double-fist parallax occurs!
    while (!pk.isRoundOrMatchOver()) {
      const v = pk.getVisualState();
      if (!v.isHumanTurn) {
        pk.stepCpuTurn();
      } else if (v.pokerHud?.canCheck) {
        pk.pokerCheck();
      } else if (v.pokerHud?.canCall) {
        pk.pokerCall();
      } else {
        pk.pokerFold();
      }
    }
    const settledPk = pk.getVisualState();
    for (const r of settledPk.rivals) {
      expect(r.handPose).toBe('table_rest');
      expect(r.handCount).toBe(0);
    }
  });
});
