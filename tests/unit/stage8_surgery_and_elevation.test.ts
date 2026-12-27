import { describe, expect, it } from 'vitest';
import type { Card, MascotId, Rank, Suit } from '../../src/core/types';
import {
  buildGoFishAskStatement,
  buildGoFishResponseStatement,
} from '../../src/games/ActionStatementEngine';
import {
  ACTION_STATEMENT_MAX_CHARS,
  normalizeBroadcastStyleId,
} from '../../src/games/BroadcastTelemetryContract';
import { buildGoFishBroadcastMonitorTelemetry } from '../../src/games/BroadcastTelemetryEngine';
import {
  applyGoFishAction,
  buildGoFishMascotAskHeadline,
  createInitialGameState as createInitialGoFishState,
} from '../../src/games/go-fish/rules';
import { MultiGameController } from '../../src/games/MultiGameController';
import {
  choosePokerCpuDecision,
  toPokerCpuPublicView,
} from '../../src/games/poker-holdem/ai';
import {
  applyPokerAction,
  assertPokerChipConservation,
  buildConfessionLine,
  createInitialPokerState,
  getPokerLegalActions,
  type PokerState,
} from '../../src/games/poker-holdem/rules';
import { selectRotatingTelevisedStyle } from '../../src/games/TvBroadcastDirectorEngine';
import {
  createDefaultSaveState,
  DEFAULT_BROADCAST_PREFERENCES,
  getBroadcastStyle,
  migrateSaveState,
  normalizeBroadcastStyle,
  normalizeCameraMode,
  normalizeCameraViewMode,
} from '../../src/storage/saveStore';

function c(suit: Suit, rank: Rank, id?: string): Card {
  return { id: id ?? `${suit}-${rank}`, suit, rank };
}

describe('Stage 8 — Real Surgery Contract Normalization, Go Fish Elevation & Texas Hold’em Elevation', () => {
  it('1. Contract Lock: single canonical TV style (championship_wsop) & 2-camera collapse (tv_broadcast | classic_seated)', () => {
    const retiredStyles = [
      'auto',
      'grand_slam_invitational',
      'studio_showtime',
      'late_night_cinema',
      'showtime_prime',
      'high_roller',
      'classic_broadcast',
      'invalid_style',
    ];
    expect(DEFAULT_BROADCAST_PREFERENCES.broadcastStyle).toBe('championship_wsop');
    expect(getBroadcastStyle(createDefaultSaveState())).toBe('championship_wsop');

    for (const s of retiredStyles) {
      expect(normalizeBroadcastStyle(s)).toBe('championship_wsop');
      expect(normalizeBroadcastStyleId(s)).toBe('championship_wsop');
      expect(migrateSaveState({ profile: { broadcastStyle: s } }).profile.broadcastStyle).toBe(
        'championship_wsop',
      );
    }

    for (const gameId of ['poker_holdem', 'go_fish', 'blackjack', 'hearts', 'classic_war'] as const) {
      expect(
        selectRotatingTelevisedStyle({
          gameId,
          handNumber: 2,
          previousTelevisedStyle: 'championship_wsop',
          preferredBroadcastStyle: 'studio_showtime',
          isAllInOrFinalTwo: true,
          isTankSpot: true,
          isHotStreakOrComeback: true,
        }),
      ).toBe('championship_wsop');
    }

    for (const retiredCam of ['head_turn_pov', 'topdown', 'overhead', 'seated', 'classic_seated'] as const) {
      expect(normalizeCameraMode(retiredCam)).toBe('eye_level');
      expect(normalizeCameraViewMode(retiredCam)).toBe('felt_max');
      const migrated = migrateSaveState({
        profile: { cameraMode: retiredCam as 'seated', cameraViewMode: retiredCam as 'classic_seated' },
      });
      expect(migrated.profile.cameraMode).toBe('eye_level');
      expect(migrated.profile.cameraViewMode).toBe('felt_max');
    }
    expect(normalizeCameraViewMode('felt_max')).toBe('felt_max');
    expect(normalizeCameraViewMode('tv_broadcast')).toBe('tv_broadcast');
  });

  it('2. Go Fish 3P Tiebreak Ceremony: 5-5-3 rival tie & Hero-in-tie NEVER falsely declare a single winner', () => {
    // A. Rival-vs-Rival 5-5-3 tie (Human 3 Books, Gus 5 Books, Cleo 5 Books)
    const ctrl = new MultiGameController(
      {
        gameId: 'go_fish',
        variantId: 'classic',
        playerCount: 3,
        opponents: ['barnaby', 'vesper'],
        difficulty: 'club',
        seed: 80801,
      },
      'You',
    );
    const st = ctrl.getGoFishAnalyticsPair()!.state;
    st.phase = 'match_over';
    st.winnerIds = ['cpu-1', 'cpu-2'];
    st.players[0].hand = [];
    st.players[1].hand = [];
    st.players[2].hand = [];
    st.pond = [];
    const mkBook = (id: string, ownerId: string, rank: Rank) => ({
      id,
      ownerId,
      rank,
      cards: [c('spades', rank), c('hearts', rank), c('diamonds', rank), c('clubs', rank)],
      kind: 'book' as const,
      points: 1,
      completedTurn: 1,
    });
    const booksHuman = [mkBook('m1', 'human', 2), mkBook('m2', 'human', 3), mkBook('m3', 'human', 4)];
    const booksGus = [
      mkBook('m4', 'cpu-1', 5), mkBook('m5', 'cpu-1', 6), mkBook('m6', 'cpu-1', 7),
      mkBook('m7', 'cpu-1', 8), mkBook('m8', 'cpu-1', 9),
    ];
    const booksCleo = [
      mkBook('m9', 'cpu-2', 10), mkBook('m10', 'cpu-2', 11), mkBook('m11', 'cpu-2', 12),
      mkBook('m12', 'cpu-2', 13), mkBook('m13', 'cpu-2', 14),
    ];
    st.melds = [...booksHuman, ...booksGus, ...booksCleo];
    st.players[0].score = 3;
    st.players[0].meldsCount = 3;
    st.players[1].score = 5;
    st.players[1].meldsCount = 5;
    st.players[2].score = 5;
    st.players[2].meldsCount = 5;

    const visRivalTie = ctrl.getVisualState();
    const summaryRivalTie = ctrl.getPostHandSummary();
    expect(summaryRivalTie?.winnerId).toBe('');
    expect(visRivalTie.handOutcome?.winnerId).toBeNull();
    expect(visRivalTie.handOutcome?.headline).toMatch(/TIED AT 5 BOOKS/i);
    expect(visRivalTie.handOutcome?.headline).not.toMatch(/\bCLEO WINS\b|\bGUS WINS\b/i);

    // B. Hero-in-tie 5-5-3 (Human 5 Books, Cleo 5 Books, Gus 3 Books)
    st.winnerIds = ['human', 'cpu-2'];
    st.players[0].score = 5;
    st.players[0].meldsCount = 5;
    st.players[1].score = 3;
    st.players[1].meldsCount = 3;
    st.players[2].score = 5;
    st.players[2].meldsCount = 5;
    st.melds = [
      ...booksGus.map((m) => ({ ...m, ownerId: 'human' })),
      ...booksHuman.map((m) => ({ ...m, ownerId: 'cpu-1' })),
      ...booksCleo,
    ];
    const visHeroTie = ctrl.getVisualState();
    expect(visHeroTie.handOutcome?.heroOutcome).toBe('push');
    expect(visHeroTie.handOutcome?.winnerId).toBeNull();
    expect(visHeroTie.handOutcome?.headline).toMatch(/TIED AT 5 BOOKS/i);

    // C. Pure engine tiebreak banner check on live final book
    const pureSt = createInitialGoFishState(
      {
        gameId: 'go_fish',
        variantId: 'classic',
        playerCount: 3,
        opponents: ['barnaby', 'vesper'],
        difficulty: 'club',
        seed: 80802,
      },
      'You',
    );
    pureSt.pond = [];
    pureSt.activePlayerIndex = 0;
    pureSt.phase = 'awaiting_ask';
    pureSt.players[0].hand = [c('spades', 14), c('hearts', 14), c('diamonds', 14)];
    pureSt.players[1].hand = [];
    pureSt.players[2].hand = [c('clubs', 14)];
    pureSt.melds = [
      mkBook('p1', 'human', 2), mkBook('p2', 'human', 3), mkBook('p3', 'human', 4), mkBook('p4', 'human', 5),
      mkBook('p5', 'cpu-1', 6), mkBook('p6', 'cpu-1', 7), mkBook('p7', 'cpu-1', 8),
      mkBook('p8', 'cpu-2', 9), mkBook('p9', 'cpu-2', 10), mkBook('p10', 'cpu-2', 11), mkBook('p11', 'cpu-2', 12), mkBook('p12', 'cpu-2', 13),
    ];
    pureSt.players[0].score = 4;
    pureSt.players[0].meldsCount = 4;
    pureSt.players[0].breakdown.triosOrBooks = 4;
    pureSt.players[0].breakdown.total = 4;
    pureSt.players[1].score = 3;
    pureSt.players[1].meldsCount = 3;
    pureSt.players[1].breakdown.triosOrBooks = 3;
    pureSt.players[1].breakdown.total = 3;
    pureSt.players[2].score = 5;
    pureSt.players[2].meldsCount = 5;
    pureSt.players[2].breakdown.triosOrBooks = 5;
    pureSt.players[2].breakdown.total = 5;
    const endRes = applyGoFishAction(pureSt, {
      type: 'ASK',
      actorId: 'human',
      targetId: 'cpu-2',
      rank: 14,
      callHook: false,
    });
    // A 3P 5-5-3 tie MUST stay in 'hand_over' (Tiebreaker next!) rather than falsely declaring a single match winner!
    expect(endRes.phase).toBe('hand_over');
    expect(endRes.bannerActor).toBe('Tiebreaker');
    expect(endRes.bannerHeadline).toBe('Hand 1 Tied — Tiebreaker!');
    expect(endRes.bannerDetail).toMatch(/Tied at 5 Books \(You & Cleo\) — Play Tiebreaker!/i);
  });

  it('3. Go Fish Stale Public-Memory Invalidation, [S8-BASE-01] awaitingPondTap Lock & Concise Dialogue', () => {
    // A. Stale soughtBySeat invalidates cleanly when rank is lost (ask_hit target) or melded (book_meld actor)
    const monAfterHit = buildGoFishBroadcastMonitorTelemetry({
      isHeroTurn: true,
      awaitingPondTap: false,
      oceanCount: 28,
      humanHand: [c('hearts', 4), c('spades', 13)],
      selectedTargetId: 'cpu-1',
      rivals: [
        { seatId: 'cpu-1', name: 'Gus', mascotId: 'barnaby', title: 'Calling Station', handCount: 3, booksCompleted: 0 },
        { seatId: 'cpu-2', name: 'Cleo', mascotId: 'vesper', title: 'Trapping Shark', handCount: 4, booksCompleted: 0 },
      ],
      publicHistory: [
        { kind: 'ask_miss', actorId: 'cpu-1', targetId: 'cpu-2', rank: 7 },  // Gus sought 7s
        { kind: 'ask_miss', actorId: 'cpu-1', targetId: 'human', rank: 9 },  // Gus sought 9s
        { kind: 'ask_hit', actorId: 'human', targetId: 'cpu-1', rank: 7 },   // Human took Gus's 7s -> invalidate 7!
        { kind: 'book_meld', actorId: 'cpu-1', rank: 9 },                    // Gus booked 9s -> invalidate 9!
        { kind: 'ask_miss', actorId: 'cpu-2', targetId: 'human', rank: 13 }, // Cleo still seeks Kings!
      ],
    });
    const gusFeed = monAfterHit.rivals.find((f) => f.seatId === 'cpu-1');
    const cleoFeed = monAfterHit.rivals.find((f) => f.seatId === 'cpu-2');
    expect(gusFeed?.lastSoughtRanks).toEqual([]);
    expect(cleoFeed?.lastSoughtRanks).toEqual([13]);

    // B. [S8-BASE-01] awaitingPondTap === true NEVER emits dual_target_select or "TAP A CARD TO ASK"
    const monPondTap = buildGoFishBroadcastMonitorTelemetry({
      isHeroTurn: true,
      awaitingPondTap: true,
      oceanCount: 31,
      humanHand: [c('hearts', 4), c('spades', 13)],
      selectedTargetId: 'cpu-1',
      rivals: [
        { seatId: 'cpu-1', name: 'Gus', mascotId: 'barnaby', title: 'Calling Station', handCount: 5, booksCompleted: 0 },
        { seatId: 'cpu-2', name: 'Cleo', mascotId: 'vesper', title: 'Trapping Shark', handCount: 5, booksCompleted: 0 },
      ],
      publicHistory: [],
    });
    expect(monPondTap.awaitingPondTap).toBe(true);
    expect(monPondTap.mode).not.toBe('dual_target_select');
    expect(monPondTap.askBannerText).toBe('GO FISH! TAP THE POND TO DRAW');
    expect(monPondTap.espnCommentaryTicker).toContain('TAP THE POND TO DRAW');

    // C. Razor-concise Go Fish dialogue
    expect(buildGoFishMascotAskHeadline('barnaby', '7s', false, 0)).toBe('Got any 7s?');
    const askHum = buildGoFishAskStatement({
      seq: 1,
      actorSeatId: 'human',
      actorName: 'You',
      targetSeatId: 'cpu-2',
      targetName: 'Cleo',
      rank: 7,
      isAskingHuman: false,
      isHumanAsking: true,
    });
    expect(askHum.headline).toBe('"CLEO, GOT ANY 7s?"');
    expect(askHum.headline.length).toBeLessThanOrEqual(ACTION_STATEMENT_MAX_CHARS);

    const respMiss = buildGoFishResponseStatement({
      seq: 2,
      askerSeatId: 'human',
      askerName: 'You',
      responderSeatId: 'cpu-2',
      responderName: 'Cleo',
      rank: 7,
      cardsGivenCount: 0,
    });
    expect(respMiss.headline).toBe('CLEO: "GO FISH!"');

    const respHit = buildGoFishResponseStatement({
      seq: 3,
      askerSeatId: 'human',
      askerName: 'You',
      responderSeatId: 'cpu-2',
      responderName: 'Cleo',
      rank: 7,
      cardsGivenCount: 2,
      transferredCards: [c('hearts', 7), c('spades', 7)],
    });
    expect(respHit.headline).toBe('CLEO: "HERE’S TWO 7s."');
  });

  it('4. Texas Hold’em Stage 8 Fixes: Split-Pot winnerId===null, Zero Whoa/velvet Confessions & [S8-BASE-03] Showdown Bust Visibility', () => {
    // A. Zero "Whoa" or "velvet" in poker-holdem confession lines
    const mascots: MascotId[] = [
      'mochi', 'barnaby', 'vesper', 'pip', 'aldous',
      'bramwell', 'rocco', 'clover', 'peacock', 'chameleon',
    ];
    for (const m of mascots) {
      for (const kind of ['river_bluff', 'hero_call', 'cooler', 'slowplay_trap'] as const) {
        for (const fooled of [true, false]) {
          for (let s = 0; s < 6; s += 1) {
            const line = buildConfessionLine(m, kind, fooled, s * 13);
            expect(line, `${m}|${kind}|${fooled}|${s}`).not.toMatch(/\bwhoa\b|\bvelvet\b/i);
          }
        }
      }
    }

    // B. [S8-BASE-03] Newly busted rival stays visibly seated through Showdown verdict until startNextHand()
    const ctrl = new MultiGameController(
      {
        gameId: 'poker_holdem',
        variantId: 'nl_holdem',
        playerCount: 3,
        opponents: ['barnaby', 'vesper'],
        difficulty: 'club',
        seed: 80804,
      },
      'You',
    );
    const pk = (ctrl as unknown as { pokerState: PokerState }).pokerState;
    pk.phase = 'hand_over';
    pk.street = 'showdown';
    pk.seats[1].stack = 0;
    pk.seats[1].eliminated = true;
    pk.seats[1].folded = false;
    pk.seats[0].stack = 3000;
    pk.seats[2].stack = 1500;
    const visShowdown = ctrl.getVisualState();
    const gusSeatShowdown = visShowdown.rivals.find((r) => r.playerId === 'cpu-1');
    expect(gusSeatShowdown).toBeDefined();
    expect(gusSeatShowdown?.stackChips).toBe(0);
    expect(gusSeatShowdown?.isEliminated).toBe(false);
    expect(gusSeatShowdown?.seatDeparted).toBe(false);

    // After advancing to Next Hand, Gus is now legitimately eliminated
    ctrl.startNextHand();
    const visNextHand = ctrl.getVisualState();
    const gusSeatNext = visNextHand.rivals.find((r) => r.playerId === 'cpu-1');
    expect(gusSeatNext?.isEliminated).toBe(true);

    // C. Split-Pot handOutcome.winnerId === null (NEVER 'draw')
    const splitCtrl = new MultiGameController(
      {
        gameId: 'poker_holdem',
        variantId: 'nl_holdem',
        playerCount: 2,
        opponents: ['vesper'],
        difficulty: 'club',
        seed: 80805,
      },
      'You',
    );
    const spk = (splitCtrl as unknown as { pokerState: PokerState }).pokerState;
    spk.phase = 'hand_over';
    spk.street = 'showdown';
    spk.communityCards = [
      c('spades', 14), c('hearts', 13), c('diamonds', 12), c('clubs', 11), c('spades', 10),
    ];
    spk.seats[0].holeCards = [c('clubs', 2), c('diamonds', 3)];
    spk.seats[1].holeCards = [c('hearts', 4), c('spades', 5)];
    spk.seats[0].folded = false;
    spk.seats[1].folded = false;
    spk.seats[0].totalCommitted = 100;
    spk.seats[1].totalCommitted = 100;
    spk.potAwards = [
      { potIndex: 0, potLabel: 'Main Pot', amountChips: 200, winnerIds: ['human', 'cpu-1'], winningHandLabel: 'Straight (A-High)' },
    ];
    spk.postHandXRay = {
      handNumber: spk.handNumber,
      totalPotChips: 200,
      winnerSeatIds: ['human', 'cpu-1'],
      winningHandLabel: 'Straight (A-High)',
      showdownRankings: [
        { seatId: 'human', seatName: 'You', holeCards: spk.seats[0].holeCards as [Card, Card], bestFiveCardIds: spk.communityCards.map((x) => x.id), handCategory: 'straight', handRankLabel: 'Straight (A-High)', score: 500014, wonPotChips: 100, netDeltaChips: 0, isWinner: true },
        { seatId: 'cpu-1', seatName: 'Cleo', mascotId: 'vesper', holeCards: spk.seats[1].holeCards as [Card, Card], bestFiveCardIds: spk.communityCards.map((x) => x.id), handCategory: 'straight', handRankLabel: 'Straight (A-High)', score: 500014, wonPotChips: 100, netDeltaChips: 0, isWinner: true },
      ],
      bluffConfessions: [],
      equityCurve: [],
      turningPoint: null,
    };
    const visSplit = splitCtrl.getVisualState();
    expect(visSplit.handOutcome?.heroOutcome).toBe('push');
    expect(visSplit.handOutcome?.winnerId).toBeNull();
    // [LEAD-S8A-05] Active non-folded Hold'em rivals MUST hold handCount === 2 & handPose === 'poker_cup' during live betting streets
    const liveCtrl = new MultiGameController(
      {
        gameId: 'poker_holdem',
        variantId: 'nl_holdem',
        playerCount: 6,
        opponents: ['barnaby', 'vesper', 'aldous', 'rocco', 'mochi'],
        difficulty: 'club',
        seed: 80806,
      },
      'You',
    );
    const liveVis = liveCtrl.getVisualState();
    const activeLiveRivals = liveVis.rivals.filter((r) => !r.isFolded && !r.isEliminated);
    expect(activeLiveRivals.length).toBeGreaterThanOrEqual(4);
    for (const r of activeLiveRivals) {
      expect(r.handCount, `active rival ${r.name} handCount`).toBe(2);
      expect(r.handPose, `active rival ${r.name} handPose`).toBe('poker_cup');
    }
  });

  it('5. Texas Hold’em 6-Max AI Personality Separation (120 hands): Gus calling-station vs Shelldon rock vs Rocco maniac & 0 illegal $0 folds', () => {
    const seats = ['barnaby', 'vesper', 'aldous', 'rocco', 'mochi'] as const;
    const stats = new Map<MascotId, { dealt: number; vpip: number; pfr: number; zeroFolds: number }>();
    for (const m of seats) stats.set(m, { dealt: 0, vpip: 0, pfr: 0, zeroFolds: 0 });

    for (let h = 0; h < 120; h += 1) {
      let st = createInitialPokerState(
        {
          gameId: 'poker_holdem',
          variantId: 'nl_holdem',
          playerCount: 6,
          opponents: [...seats],
          difficulty: 'club',
          seed: 90000 + h * 37,
        },
        'You',
      );
      const handVpip = new Set<MascotId>();
      const handPfr = new Set<MascotId>();
      for (const m of seats) stats.get(m)!.dealt += 1;

      let guard = 0;
      while (st.phase === 'betting' && guard < 80) {
        guard += 1;
        const actor = st.seats[st.activeSeatIndex];
        if (!actor) break;
        const legal = getPokerLegalActions(st, st.activeSeatIndex);
        if (actor.isHuman) {
          const act = legal.canCheck
            ? { type: 'CHECK' as const, actorId: actor.id }
            : { type: 'FOLD' as const, actorId: actor.id };
          st = applyPokerAction(st, act);
        } else {
          const view = toPokerCpuPublicView(st, st.activeSeatIndex);
          const decision = choosePokerCpuDecision(view);
          const m = actor.mascotId!;
          if (view.legalActions.toCallChips === 0 && decision.action.type === 'FOLD') {
            stats.get(m)!.zeroFolds += 1;
          }
          if (st.street === 'preflop') {
            if (
              decision.action.type === 'CALL' ||
              decision.action.type === 'BET' ||
              decision.action.type === 'RAISE' ||
              decision.action.type === 'ALL_IN'
            ) {
              handVpip.add(m);
            }
            if (
              decision.action.type === 'BET' ||
              decision.action.type === 'RAISE' ||
              decision.action.type === 'ALL_IN'
            ) {
              handPfr.add(m);
            }
          }
          st = applyPokerAction(st, decision.action);
        }
      }
      assertPokerChipConservation(st);
      for (const m of handVpip) stats.get(m)!.vpip += 1;
      for (const m of handPfr) stats.get(m)!.pfr += 1;
    }

    const gus = stats.get('barnaby')!;
    const shelldon = stats.get('aldous')!;
    const rocco = stats.get('rocco')!;
    const cleo = stats.get('vesper')!;

    for (const [m, s] of stats.entries()) {
      expect(s.zeroFolds, `${m} must NEVER fold facing $0`).toBe(0);
    }
    expect(gus.vpip, `Gus VPIP ${gus.vpip} vs Shelldon VPIP ${shelldon.vpip}`).toBeGreaterThan(shelldon.vpip + 10);
    expect(rocco.pfr, `Rocco PFR ${rocco.pfr} vs Shelldon PFR ${shelldon.pfr}`).toBeGreaterThan(shelldon.pfr + 8);
    expect(cleo.vpip, `Cleo VPIP ${cleo.vpip}`).toBeGreaterThanOrEqual(8);
    expect(cleo.vpip).toBeLessThan(gus.vpip);
  }, 15_000);

  it('6. [S8-RC-01] & [S8-RC-02] Hold’em Kicker-Tie Hand Nouns (All 5 Categories) & Folded-Spectator Payout Label', () => {
    // [S8-RC-01] Every same-category kicker tie MUST include the hand noun after `beats your / <Name>’s`
    const pairCmp = MultiGameController.formatPokerShowdownComparison(
      'Cleo',
      [c('spades', 2), c('hearts', 12), c('diamonds', 2), c('clubs', 7), c('spades', 5), c('hearts', 4), c('diamonds', 3)],
      'You',
      [c('clubs', 2), c('spades', 10), c('diamonds', 2), c('clubs', 7), c('spades', 5), c('hearts', 4), c('diamonds', 3)],
    );
    expect(pairCmp).toBe('Pair of 2s (Q kicker) beats your Pair (10 kicker)');

    const flushCmp = MultiGameController.formatPokerShowdownComparison(
      'You',
      [c('hearts', 14), c('hearts', 12), c('hearts', 10), c('hearts', 7), c('hearts', 5), c('clubs', 2), c('spades', 3)],
      'Gus',
      [c('hearts', 14), c('hearts', 12), c('hearts', 9), c('hearts', 7), c('hearts', 5), c('clubs', 2), c('spades', 3)],
    );
    expect(flushCmp).toBe('A-High Flush (10 kicker) beats Gus’s Flush (9 kicker)');

    const twoPairCmp = MultiGameController.formatPokerShowdownComparison(
      'You',
      [c('spades', 13), c('hearts', 13), c('diamonds', 9), c('clubs', 9), c('spades', 14), c('hearts', 2), c('clubs', 3)],
      'Cleo',
      [c('spades', 13), c('hearts', 13), c('diamonds', 9), c('clubs', 9), c('spades', 11), c('hearts', 2), c('clubs', 3)],
    );
    expect(twoPairCmp).toBe('Two Pair (Kings & 9s, A kicker) beats Cleo’s Two Pair (J kicker)');

    const tripsCmp = MultiGameController.formatPokerShowdownComparison(
      'Gus',
      [c('spades', 8), c('hearts', 8), c('diamonds', 8), c('clubs', 14), c('spades', 12), c('hearts', 2), c('clubs', 3)],
      'You',
      [c('spades', 8), c('hearts', 8), c('diamonds', 8), c('clubs', 14), c('spades', 10), c('hearts', 2), c('clubs', 3)],
    );
    expect(tripsCmp).toBe('Three 8s (Q kicker) beats your Trips (10 kicker)');

    const quadsCmp = MultiGameController.formatPokerShowdownComparison(
      'You',
      [c('spades', 6), c('hearts', 6), c('diamonds', 6), c('clubs', 6), c('spades', 14), c('hearts', 2), c('clubs', 3)],
      'Hector',
      [c('spades', 6), c('hearts', 6), c('diamonds', 6), c('clubs', 6), c('spades', 13), c('hearts', 2), c('clubs', 3)],
    );
    expect(quadsCmp).toBe('Four 6s (A kicker) beats Hector’s Quads (K kicker)');

    for (const cmp of [pairCmp, flushCmp, twoPairCmp, tripsCmp, quadsCmp]) {
      expect(cmp).not.toMatch(/beats (?:your|[A-Za-z]+’s) \(/i);
    }

    // [S8-RC-02] Folded Hero with $0 committed -> payoutLabel MUST be 'Folded · $0', NEVER 'Push · $0'
    const foldCtrl = new MultiGameController(
      {
        gameId: 'poker_holdem',
        variantId: 'nl_holdem',
        playerCount: 4,
        opponents: ['barnaby', 'vesper', 'bramwell'],
        difficulty: 'club',
        seed: 80811,
      },
      'You',
    );
    const fpk = (foldCtrl as unknown as { pokerState: PokerState }).pokerState;
    fpk.phase = 'hand_over';
    fpk.street = 'preflop';
    fpk.potChips = 300;
    fpk.settledPotChips = 300;
    fpk.seats[0].folded = true;
    fpk.seats[0].stack = fpk.seats[0].startingHandStack;
    fpk.seats[0].totalCommitted = 0;
    fpk.seats[1].folded = false;
    fpk.seats[2].folded = true;
    fpk.seats[3].folded = true;
    fpk.potAwards = [
      { potIndex: 0, potLabel: 'Main Pot', amountChips: 300, winnerIds: ['cpu-1'], winningHandLabel: 'Uncontested Pot' },
    ];
    fpk.postHandXRay = {
      handNumber: fpk.handNumber,
      totalPotChips: 300,
      winnerSeatIds: ['cpu-1'],
      winningHandLabel: 'Uncontested Pot',
      showdownRankings: [],
      bluffConfessions: [],
      equityCurve: [],
      turningPoint: null,
    };
    const visFold = foldCtrl.getVisualState();
    expect(visFold.handOutcome?.heroOutcome).toBe('spectator');
    expect(visFold.handOutcome?.heroDeltaLabel).toBe('FOLDED');
    expect(visFold.handOutcome?.payoutLabel).toBe('Folded · $0');
    expect(visFold.handOutcome?.payoutLabel).not.toContain('Push');
  });
});
