import { describe, expect, it, vi } from 'vitest';
import { MultiGameController } from '../../src/games/MultiGameController';
import {
  buildBlackjackActionStatement,
  buildCrazyEightsActionStatement,
  buildPokerActionStatement,
} from '../../src/games/ActionStatementEngine';
import {
  applyPokerAction,
  assertPokerChipConservation,
  createInitialPokerState,
} from '../../src/games/poker-holdem';
import { buildTvBroadcastDirectorSpec } from '../../src/games/TvBroadcastDirectorEngine';
import { buildCrossGameEspnTickerLine } from '../../src/games/BroadcastTelemetryEngine';
import {
  applyCrazyEightsAction,
  createInitialCrazyEightsState,
  getCrazyEightsTargetScore,
} from '../../src/games/crazy-eights/rules';
import { getGinTargetScore } from '../../src/games/gin-rummy/rules';
import { getHeartsEndThreshold } from '../../src/games/hearts/rules';
import {
  createInitialWarState,
  playWarDuelStep,
  assertWarCardConservation52,
} from '../../src/games/classic-war/rules';
import {
  createInitialGameState as createGoFishState,
  applyGoFishAction,
} from '../../src/games/go-fish/rules';
import {
  createBlackjackState,
  applyBlackjackAction,
  getBlackjackLegalActions,
} from '../../src/games/blackjack';
import {
  createDefaultSaveState,
  getCareerSnapshot,
  loadSaveState,
  recordUniversalMatchCompletion,
  updateSavedCasinoBankroll,
  writeSaveState,
} from '../../src/storage/saveStore';
import type { Card } from '../../src/core/types';

function mk(rank: Card['rank'], suit: Card['suit'], prefix = ''): Card {
  return { id: `${prefix}${suit}-${rank}`, rank, suit };
}

function makeLocalStorageMock(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (k: string) => store.get(k) ?? null,
    key: (i: number) => [...store.keys()][i] ?? null,
    removeItem: (k: string) => {
      store.delete(k);
    },
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
  };
}

describe('Stage 7 Deep Bug Hunt — Permanent Hostile Regression Suite (Batch #1)', () => {
  it('[BUG-S7-01] Old Maid Turn-0 initialDealtPairsPending emits old_maid_initial_pairs_overhead even when a CPU wins the Turn-0 roll (seeds 77, 4211)', () => {
    for (const seed of [77, 4211, 101, 202]) {
      const ctrl = new MultiGameController({
        gameId: 'old_maid',
        variantId: 'tell_hunter',
        playerCount: 3,
        opponents: ['vesper', 'aldous'],
        difficulty: 'club',
        interactiveTableMode: true,
        seed,
      });
      const raw = (ctrl as unknown as { oldMaidState: { initialDealtPairsPending: boolean } }).oldMaidState;
      if (raw.initialDealtPairsPending) {
        const vis = ctrl.getVisualState();
        expect(vis.northStarTelemetry?.recommendedCameraBeat?.reason).toBe('old_maid_initial_pairs_overhead');
        expect(vis.northStarTelemetry?.recommendedCameraBeat?.kind).toBe('overhead_felt');
      }
    }
  });

  it('[BUG-S7-02] Crazy Eights CPU auto-pass on empty stock emits explicit PASSES ActionStatement instead of silent null suppression', () => {
    const ctrl = new MultiGameController({
      gameId: 'crazy_eights',
      variantId: 'classic',
      playerCount: 2,
      opponents: ['vesper'],
      difficulty: 'club',
      seed: 702,
    });
    const st = (ctrl as unknown as { crazyState: ReturnType<typeof createInitialCrazyEightsState> }).crazyState;
    st.phase = 'playing';
    st.activePlayerIndex = 1;
    st.activeSuit = 'spades';
    st.discardPile = [mk(14, 'spades')];
    st.stock = [];
    st.players[1].hand = [mk(3, 'hearts'), mk(5, 'clubs')];
    st.players[0].hand = [mk(9, 'spades'), mk(4, 'diamonds')];
    const res = ctrl.stepCpuTurn();
    expect(res.actionStatement).toBeTruthy();
    expect(res.actionStatement?.headline).toBe('CLEO PASSES');
  });

  it('[BUG-S7-03 & BUG-S7-05] Zero banned narration ("drew 1 card from the pond", "reaches into the Pond", "Acting", "deciding") in Go Fish & Blackjack', () => {
    // Go Fish: force CPU ask Hero (no match) -> Hero replies Go Fish -> bannerDetail must be concise!
    const gf = createGoFishState(
      {
        rulePreset: 'classic',
        playerCount: 2,
        opponents: ['barnaby'],
        difficulty: 'club',
        targetMode: 'standard',
        pauseForHumanReply: true,
        seed: 703,
      },
      'You',
    );
    gf.activePlayerIndex = 1;
    const cpuRank = gf.players[1].hand[0].rank;
    gf.players[0].hand = gf.players[0].hand.filter((c) => c.rank !== cpuRank);
    if (gf.players[0].hand.length === 0) gf.players[0].hand.push(mk(((cpuRank % 13) + 2) as Card['rank'], 'spades', 'extra-'));
    const asked = applyGoFishAction(gf, { type: 'ASK', actorId: 'cpu-1', targetId: 'human', rank: cpuRank });
    const afterReplyOrAsk =
      asked.phase === 'awaiting_human_reply'
        ? applyGoFishAction(asked, { type: 'HUMAN_REPLY_ASK', actorId: 'human' })
        : asked;
    expect(afterReplyOrAsk.bannerDetail).not.toMatch(/reaches into|draws from the pond/i);
    const drawn =
      afterReplyOrAsk.phase === 'awaiting_pond_tap'
        ? applyGoFishAction(afterReplyOrAsk, { type: 'DRAW_POND', actorId: 'cpu-1' })
        : afterReplyOrAsk;
    expect(drawn.bannerDetail).not.toMatch(/drew 1 card from the pond/i);

    // Blackjack: tablemate turn headline & insurance detail must NEVER contain "Acting" or "deciding"!
    let bj = createBlackjackState({
      deckCount: 6,
      ruleSet: 's17',
      payoutRatio: '3:2',
      tablemates: ['barnaby'],
      difficulty: 'club',
      seed: 705,
      humanName: 'You',
    });
    bj = applyBlackjackAction(bj, { type: 'PLACE_BET', amountChips: 25 });
    bj = applyBlackjackAction(bj, { type: 'DEAL_HAND' });
    expect(bj.detail).not.toMatch(/\bdeciding\b/i);
    if (bj.phase === 'insurance_offer') bj = applyBlackjackAction(bj, { type: 'DECLINE_INSURANCE' });
    if (bj.phase === 'dealer_peek') bj = applyBlackjackAction(bj, { type: 'RESOLVE_DEALER_PEEK' });
    if (bj.phase === 'player_turn') bj = applyBlackjackAction(bj, { type: 'STAND' });
    expect(bj.headline).not.toMatch(/\bActing\b/i);
  });

  it('[BUG-S7-04] pokerRebuy() preserves true pre-rebuy hand net delta on Result Stage instead of corrupting net via unadjusted startingHandStack', () => {
    const ctrl = new MultiGameController({
      gameId: 'poker_holdem',
      playerCount: 2,
      opponents: ['barnaby'],
      difficulty: 'club',
      seed: 704,
    });
    for (let i = 0; i < 40 && !ctrl.isRoundOrMatchOver(); i += 1) {
      const v = ctrl.getVisualState();
      if (ctrl.isCpuTurn()) ctrl.stepCpuTurn();
      else if (v.pokerHud?.canAllIn) ctrl.pokerAllIn();
      else if (v.pokerHud?.canCall) ctrl.pokerCall();
      else ctrl.pokerFold();
    }
    const beforeNet = ctrl.getVisualState().handOutcome?.heroDeltaValue;
    const beforeStack = ctrl.getVisualState().pokerHud?.humanStack ?? 0;
    ctrl.pokerRebuy(500);
    const afterVis = ctrl.getVisualState();
    expect(afterVis.pokerHud?.humanStack).toBe(beforeStack + 500);
    expect(afterVis.handOutcome?.heroDeltaValue).toBe(beforeNet);
  });

  it('[BUG-S7-06] Blackjack Coach NEVER recommends illegal "Take Even Money (1:1)" on 6:5 tables where canTakeEvenMoney is false', () => {
    const ctrl = new MultiGameController({
      gameId: 'blackjack',
      variantId: 'vegas_3_2',
      playerCount: 2,
      opponents: ['barnaby'],
      difficulty: 'club',
      seed: 706,
      houseRules: { blackjackPayout: '6:5' },
    });
    const st = (ctrl as unknown as { blackjackState: ReturnType<typeof createBlackjackState> }).blackjackState;
    st.phase = 'insurance_offer';
    st.activeActorId = 'human';
    st.dealerCards = [mk(14, 'spades', 'd0-'), mk(9, 'hearts', 'd0-')];
    st.humanHands = [
      {
        handIndex: 0,
        betChips: 25,
        cards: [mk(14, 'hearts', 'd0-'), mk(13, 'spades', 'd0-')],
        total: 21,
        isSoft: true,
        isNaturalBlackjack: true,
        isFromSplit: false,
        isSplitAce: false,
        status: 'active',
        settled: false,
      },
    ];
    const legal = getBlackjackLegalActions(st, 'human');
    expect(legal.canTakeEvenMoney).toBe(false);
    const hint = ctrl.requestStructuredHint();
    expect(hint.recommendedLabel).toBe('Decline Insurance');
    expect(hint.recommendedLabel).not.toMatch(/Even Money/i);
  });

  it('[BUG-S7-07] Classic War non-interactive tie burn passes mode to drawBurnCardsForWar (burning reserve top-of-deck cleanly with exact 52-card conservation)', () => {
    const st = createInitialWarState(
      { mode: 'classic', opponent: 'barnaby', difficulty: 'club', warTieBurnCount: 3, seed: 707 },
      'You',
    );
    // Force an immediate tie on Round 1 while preserving all 52 unique cards!
    const allCards = [
      ...st.players[0].reserve,
      ...st.players[0].drawDeck,
      ...st.players[1].reserve,
      ...st.players[1].drawDeck,
    ];
    const nineA = allCards.find((c) => c.rank === 9)!;
    const nineB = allCards.find((c) => c.rank === 9 && c.id !== nineA.id)!;
    const rest = allCards.filter((c) => c.id !== nineA.id && c.id !== nineB.id);
    st.players[0].reserve = [nineA];
    st.players[0].drawDeck = rest.slice(0, 25);
    st.players[1].reserve = [nineB];
    st.players[1].drawDeck = rest.slice(25);
    const afterTie = playWarDuelStep(st, undefined, { interactiveWarStakes: false });
    expect(afterTie.phase).toBe('in_war_tie');
    // 2 tied cards + 3 human burn + 3 cpu burn = 8 cards in pot
    expect(afterTie.pot.length).toBe(8);
    // After burning + refill, both players hold 1 fresh champion card in reserve
    expect(afterTie.players[0].reserve.length).toBe(1);
    expect(afterTie.players[1].reserve.length).toBe(1);
    assertWarCardConservation52(afterTie);
  });

  it('[BUG-S7-08] updateSavedCasinoBankroll with { isRebuy: true } updates bankroll without faking lifetimeEarnings, netCareerProfit, bestSinglePayday, or Career Tier promotions', () => {
    vi.stubGlobal('localStorage', makeLocalStorageMock());
    try {
      const def = createDefaultSaveState('2026-12-22');
      def.career!.clubBankroll = 0;
      def.career!.lifetimeEarnings = 0;
      def.career!.netCareerProfit = -1000;
      def.career!.bestSinglePayday = 0;
      def.career!.careerTierIndex = 0;
      writeSaveState(def);

      updateSavedCasinoBankroll('blackjack', 5000, { isRebuy: true });
      const snap = getCareerSnapshot();
      const save = loadSaveState();
      expect(snap.clubBankroll).toBe(5000);
      expect(save.stats.blackjackBankroll).toBe(5000);
      expect(snap.lifetimeEarnings).toBe(0);
      expect(snap.netCareerProfit).toBe(-1000);
      expect(snap.bestSinglePayday).toBe(0);
      expect(save.career?.careerTierIndex).toBe(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('[BUG-S7-09 & BUG-S7-BC-02] Crazy Eights Wild-8 / Draw-2 on 1-card-left keeps suit/penalty visible; Poker Check/Call/Raise omits redundant Flop/Turn/River inline card chips', () => {
    const wildOneLeft = buildCrazyEightsActionStatement({
      seq: 1,
      actorSeatId: 'cpu-1',
      actorName: 'Rocco',
      card: mk(8, 'hearts'),
      declaredWildSuit: 'spades',
      cardsLeft: 1,
    });
    expect(wildOneLeft.headline).toContain('SPADES');
    expect(wildOneLeft.responseHeadline).toBe('ROCCO: 1 CARD LEFT!');

    const draw2OneLeft = buildCrazyEightsActionStatement({
      seq: 2,
      actorSeatId: 'cpu-1',
      actorName: 'Rocco',
      card: mk(2, 'clubs'),
      drawPenaltyStacked: 4,
      cardsLeft: 1,
    });
    expect(draw2OneLeft.headline).toContain('DRAW +4');
    expect(draw2OneLeft.responseHeadline).toBe('ROCCO: 1 CARD LEFT!');

    const cleoChecksFlop = buildPokerActionStatement({
      seq: 3,
      actorSeatId: 'cpu-2',
      actorName: 'Cleo',
      actionType: 'CHECK',
      streetAdvanced: {
        street: 'flop',
        cards: [mk(3, 'diamonds'), mk(9, 'diamonds'), mk(11, 'clubs')],
      },
    });
    expect(cleoChecksFlop.headline).toBe('CLEO CHECKS');
    expect(cleoChecksFlop.inlineCardLabels).toBeUndefined();
    expect(cleoChecksFlop.cardLabel).toBeUndefined();
  });

  it('[BUG-S7-10] Blackjack staged dealer reveal NEVER emits illegal "DEALER STANDS · <17" when Hero wins via Natural Blackjack', () => {
    const ctrl = new MultiGameController({
      gameId: 'blackjack',
      variantId: 'vegas_3_2',
      playerCount: 2,
      opponents: ['barnaby'],
      difficulty: 'club',
      seed: 710,
    });
    const anyCtrl = ctrl as unknown as {
      blackjackState: ReturnType<typeof createBlackjackState>;
      blackjackDealerRevealStageCount: number | null;
    };
    anyCtrl.blackjackState.phase = 'hand_over';
    anyCtrl.blackjackState.dealerHoleRevealed = true;
    anyCtrl.blackjackState.dealerCards = [mk(6, 'clubs', 'd0-'), mk(5, 'diamonds', 'd0-')];
    anyCtrl.blackjackDealerRevealStageCount = 2;
    const res = ctrl.stepCpuTurn();
    expect(res.actionStatement?.headline ?? '').not.toMatch(/DEALER STANDS\s*·\s*11/i);
    expect(res.actionStatement?.headline ?? '').toMatch(/DEALER FLIPS.*→ 11/i);
  });

  it('[BUG-S7-11] Go Fish startNextHand() in match_over cleanly boots a rematch without throwing', () => {
    const ctrl = new MultiGameController({
      gameId: 'go_fish',
      variantId: 'classic',
      playerCount: 2,
      opponents: ['barnaby'],
      difficulty: 'club',
      targetMode: 'quick',
      seed: 711,
    });
    const gf = (ctrl as unknown as { goFishSession: { getState: () => { phase: string } } }).goFishSession.getState();
    gf.phase = 'match_over';
    expect(() => ctrl.startNextHand()).not.toThrow();
    expect(ctrl.getVisualState().phase).toBe('playing');
  });

  it('[BUG-S7-12] undo() never wipes live activeActionStatement when canUndo() is false, and restores Old Maid departedSeatIds cleanly', () => {
    const ctrl = new MultiGameController({
      gameId: 'old_maid',
      variantId: 'classic',
      playerCount: 3,
      opponents: ['vesper', 'aldous'],
      difficulty: 'club',
      seed: 712,
    });
    const anyCtrl = ctrl as unknown as {
      activeActionStatement: unknown;
      departedSeatIds: Set<string>;
      oldMaidState: { players: Array<{ id: string; isHuman: boolean; hand: Card[] }> };
    };
    // Rejected undo when stack is empty MUST NOT wipe activeActionStatement!
    anyCtrl.activeActionStatement = { seq: 1, headline: 'KEEP ME' };
    expect(ctrl.canUndo()).toBe(false);
    expect(ctrl.undo()).toBe(false);
    expect(anyCtrl.activeActionStatement).toEqual({ seq: 1, headline: 'KEEP ME' });

    // Undoing an Old Maid turn where a rival went safe out must remove them from departedSeatIds!
    const vis0 = ctrl.getVisualState();
    const donor = vis0.rivals.find((r) => r.isTargetable && r.handCount > 0);
    if (donor) {
      ctrl.handleRivalBlindSlotClick(donor.playerId, 0);
      anyCtrl.departedSeatIds.add(donor.playerId);
      if (ctrl.canUndo()) {
        expect(ctrl.undo()).toBe(true);
        const restoredRival = ctrl.getVisualState().rivals.find((r) => r.playerId === donor.playerId);
        expect(restoredRival?.seatDeparted).toBe(false);
      }
    }
  });

  it('[BUG-S7-13] targetMode switches across Crazy Eights, Gin Rummy & Hearts NEVER return undefined (eliminating "undefined pts." and unwinnable matches)', () => {
    expect(getCrazyEightsTargetScore(undefined as unknown as 'standard')).toBe(100);
    expect(getGinTargetScore(undefined as unknown as 'standard')).toBe(100);
    expect(getHeartsEndThreshold(undefined as unknown as 'standard')).toBe(100);

    // Crazy Eights without explicit targetMode settles cleanly with real numeric target (never "undefined pts.")!
    const c8 = new MultiGameController({
      gameId: 'crazy_eights',
      variantId: 'classic',
      playerCount: 2,
      opponents: ['rocco'],
      difficulty: 'club',
      seed: 301,
    });
    for (let i = 0; i < 200 && !c8.isRoundOrMatchOver(); i += 1) {
      const v = c8.getVisualState();
      if (c8.isCpuTurn()) c8.stepCpuTurn();
      else if (v.phase === 'choosing_wild_suit') c8.handleWildSuitClick('hearts');
      else {
        const p = v.humanHand.find((h) => h.isPlayable);
        if (p) c8.handleHandCardClick(p.clickKey ?? p.card.id);
        else c8.handlePondClick();
      }
    }
    expect(c8.isRoundOrMatchOver()).toBe(true);
    expect(c8.getVisualState().handOutcome?.reasonLine ?? '').not.toContain('undefined');
  });

  it('[BUG-S7-16 & BUG-S7-18] Hold’em showdown keeps lowercase numeric rank plurals (PAIR OF 10s, NEVER PAIR OF 10S) & Classic War holds normal clash cards >= 1750ms', () => {
    const pk = new MultiGameController({
      gameId: 'poker_holdem',
      playerCount: 2,
      opponents: ['barnaby'],
      difficulty: 'club',
      seed: 701,
    });
    for (let i = 0; i < 60 && !pk.isRoundOrMatchOver(); i += 1) {
      const v = pk.getVisualState();
      if (pk.isCpuTurn()) pk.stepCpuTurn();
      else if (v.pokerHud?.canCheck) pk.pokerCheck();
      else if (v.pokerHud?.canCall) pk.pokerCall();
      else pk.pokerAllIn();
    }
    const ho = pk.getVisualState().handOutcome;
    expect(ho?.headline ?? '').not.toMatch(/\b(?:[2-9]|10)S\b/);

    const war = new MultiGameController({
      gameId: 'classic_war',
      variantId: 'blitz_26',
      playerCount: 2,
      opponents: ['peacock'],
      difficulty: 'club',
      seed: 718,
    });
    war.handlePrimaryCoinClick();
    const wvs = war.getVisualState().warVisualState;
    expect(wvs?.recommendedCollectHoldMs ?? 0).toBeGreaterThanOrEqual(1750);
  });

  it('[BUG-S7-19 & BUG-S7-20] Go Fish never emits Poker BPM lower-thirds & Hearts uses singular "SPADE" when 1 spade remains', () => {
    const gfTv = buildTvBroadcastDirectorSpec({
      seq: 719,
      gameId: 'go_fish',
      worldId: 'aquarium_slate',
      handNumber: 1,
      turnNumber: 4,
      isHumanTurn: true,
      isHandOver: false,
      isTankSpot: false,
      peakHeartRateBpm: 128,
      tableHeat01: 0.7,
      silentReactions: [],
      rivals: [{ playerId: 'cpu-1', name: 'Gus', mascotId: 'barnaby', handCount: 5, score: 0 }],
      heroStreakCount: 0,
      goFishContext: {
        oceanCount: 30,
        isHookArmed: false,
        isDualMonitorMode: true,
        heroBooks: 0,
        totalBooks: 0,
      },
      recentStatCardSlots: ['gfstat', 'gflow', 'gftable'],
    });
    expect(gfTv.lowerThirdStatCard?.headline ?? '').not.toMatch(/BPM/i);

    const heartsTv = buildTvBroadcastDirectorSpec({
      seq: 720,
      gameId: 'hearts',
      worldId: 'park_bench',
      handNumber: 1,
      turnNumber: 10,
      isHumanTurn: true,
      isHandOver: false,
      isTankSpot: false,
      peakHeartRateBpm: 90,
      tableHeat01: 0.7,
      silentReactions: [],
      rivals: [
        { playerId: 'cpu-1', name: 'Gus', mascotId: 'barnaby', handCount: 3, score: 0 },
        { playerId: 'cpu-2', name: 'Cleo', mascotId: 'vesper', handCount: 3, score: 0 },
        { playerId: 'cpu-3', name: 'Hector', mascotId: 'bramwell', handCount: 3, score: 0 },
      ],
      heroStreakCount: 0,
      heartsContext: {
        heartsBroken: true,
        queenSpadesLive: true,
        spadesRemainingUnseen: 1,
        trickNumber: 10,
      },
    });
    expect(heartsTv.lowerThirdStatCard?.headline ?? '').not.toMatch(/\b1 SPADES\b/i);
  });

  it('[BUG-S7-HOLDEM-03 & 05] Uncontested Holdem Preflop All-In shove & Preflop Walk reconcile exact $75 pot & exact chip conservation', () => {
    // Case A (`d08`): 4P $25/$50 blinds -> Gus SB ($25), Cleo BB ($50), Hero shoves $2,500, everyone folds!
    let st = createInitialPokerState(
      {
        playerCount: 4,
        opponents: ['barnaby', 'vesper', 'bramwell'],
        difficulty: 'club',
        smallBlind: 25,
        bigBlind: 50,
        startingStack: 2500,
        seed: 7080,
      },
      'You',
    );
    // Drive folds/shove so the sole open-raiser wins uncontested over blinds $25/$50!
    const firstIdx = st.activeSeatIndex!;
    const raiser = st.seats[firstIdx];
    st = applyPokerAction(st, { type: 'ALL_IN', actorId: raiser.id });
    while (st.phase === 'betting' && st.activeSeatIndex !== null) {
      st = applyPokerAction(st, { type: 'FOLD', actorId: st.seats[st.activeSeatIndex].id });
    }
    expect(st.phase).toBe('hand_over');
    // Uncalled shove refunded in full -> exact $75 pot ($25 SB + $50 BB), matching +$75 net!
    expect(st.settledPotChips).toBe(75);
    expect(st.headline).toContain('$75');
    expect(st.seats[firstIdx].stack - st.seats[firstIdx].startingHandStack).toBe(75);
    assertPokerChipConservation(st);

    // Case B (`d11`): Preflop Walk — everyone folds to BB ($50) with $25 SB posted -> exact $75 pot (never $50!)
    let walk = createInitialPokerState(
      {
        playerCount: 4,
        opponents: ['barnaby', 'vesper', 'bramwell'],
        difficulty: 'club',
        smallBlind: 25,
        bigBlind: 50,
        startingStack: 2500,
        seed: 7081,
      },
      'You',
    );
    while (walk.phase === 'betting' && walk.activeSeatIndex !== null) {
      walk = applyPokerAction(walk, { type: 'FOLD', actorId: walk.seats[walk.activeSeatIndex].id });
    }
    expect(walk.phase).toBe('hand_over');
    expect(walk.settledPotChips).toBe(75);
    expect(walk.headline).toContain('$75');
    assertPokerChipConservation(walk);
  });

  it('[BUG-S7-SPLIT-01 & BUG-S7-BJ-02] Hero Preflop All-In NEVER fakes "RE-RAISE WAR" / rival "RAISED"; BJ STAND omits stray card chip', () => {
    const pk = new MultiGameController({
      gameId: 'poker_holdem',
      playerCount: 4,
      opponents: ['barnaby', 'vesper', 'bramwell'],
      difficulty: 'club',
      seed: 7082,
    });
    // Advance until Hero acts Preflop and push All-In as sole raiser
    for (let k = 0; k < 6 && pk.isCpuTurn(); k += 1) {
      const pst = (pk as unknown as { pokerState: ReturnType<typeof createInitialPokerState> }).pokerState;
      const act = pst.seats[pst.activeSeatIndex!];
      (pk as unknown as { pokerState: ReturnType<typeof createInitialPokerState> }).pokerState =
        applyPokerAction(pst, { type: 'FOLD', actorId: act.id });
    }
    if (!pk.isCpuTurn() && !pk.isRoundOrMatchOver()) {
      pk.pokerAllIn();
      if (!pk.isRoundOrMatchOver()) {
        const vis = pk.getVisualState();
        const split = vis.northStarTelemetry?.recommendedCameraBeat?.splitDuelContext;
        if (split) {
          expect(split.badgeText).not.toBe('RE-RAISE WAR');
          expect(split.rightSeatId).toBe('human');
        }
      }
    }

    const standStmt = buildBlackjackActionStatement({
      seq: 722,
      actorSeatId: 'cpu-2',
      actorName: 'Cleo',
      actionKind: 'STAND',
      totalLabel: '13',
      card: mk(9, 'spades'),
    });
    expect(standStmt.headline).toBe('CLEO STANDS · 13');
    expect(standStmt.inlineCardLabels).toBeUndefined();
    expect(standStmt.cardLabel).toBeUndefined();
  });

  it('[BUG-S7-21] Old Maid humanJuttedCardId clears cleanly when Hero auto-pairs away the jutted card', () => {
    const ctrl = new MultiGameController({
      gameId: 'old_maid',
      variantId: 'tell_hunter',
      playerCount: 2,
      opponents: ['vesper'],
      difficulty: 'club',
      interactiveTableMode: false,
      seed: 721,
    });
    const om = (ctrl as unknown as {
      oldMaidState: {
        activePlayerIndex: number;
        humanJuttedCardId?: string;
        players: Array<{ id: string; hand: Card[] }>;
      };
    }).oldMaidState;
    om.activePlayerIndex = 0;
    const h0 = om.players[0].hand[0];
    // Give donor a matching rank card at slot 0 and jut Hero's h0 as bait!
    const matchCard = om.players[1].hand.find((c) => c.rank === h0.rank);
    if (matchCard) {
      om.players[1].hand = [matchCard, ...om.players[1].hand.filter((c) => c.id !== matchCard.id)];
      om.humanJuttedCardId = h0.id;
      ctrl.handleRivalBlindSlotClick(om.players[1].id, 0);
      expect(
        (ctrl as unknown as { oldMaidState: { humanJuttedCardId?: string } }).oldMaidState
          .humanJuttedCardId,
      ).toBeUndefined();
    }
  });

  it('[BUG-S7-22 & BUG-S7-23] Go Fish & Gin Rummy TAPE READ lines use clean singular/plural grammar and accurate tie/0-layoff copy', () => {
    // [BUG-S7-22] Go Fish tied hand and singular 1 Book / 1 Set never say "Tie stacked 1 Books" or "1 Sets"
    const gf = new MultiGameController({
      gameId: 'go_fish',
      variantId: 'classic',
      playerCount: 2,
      opponents: ['barnaby'],
      difficulty: 'club',
      targetMode: 'quick',
      seed: 722,
    });
    const gfSt = (
      gf as unknown as {
        goFishSession: {
          getState: () => {
            phase: string;
            winnerId?: string;
            melds: Array<{ ownerId: string; kind: string; rank: number; cards: Card[]; pointsAwarded: number }>;
            players: Array<{ id: string; name: string; meldsCount: number; score: number }>;
          };
        };
      }
    ).goFishSession.getState();
    gfSt.phase = 'match_over';
    gfSt.winnerId = undefined;
    gfSt.melds = [
      { ownerId: 'human', kind: 'book', rank: 7, cards: [mk(7, 'spades'), mk(7, 'hearts'), mk(7, 'diamonds'), mk(7, 'clubs')], pointsAwarded: 1 },
      { ownerId: 'cpu-1', kind: 'book', rank: 8, cards: [mk(8, 'spades'), mk(8, 'hearts'), mk(8, 'diamonds'), mk(8, 'clubs')], pointsAwarded: 1 },
    ];
    gfSt.players[0].meldsCount = 1;
    gfSt.players[0].score = 1;
    gfSt.players[1].meldsCount = 1;
    gfSt.players[1].score = 1;
    const gfTapeTie = gf.getVisualState().handOutcome?.tapeBreakdownLine ?? '';
    expect(gfTapeTie).not.toMatch(/Tie stacked/i);
    expect(gfTapeTie).not.toMatch(/\b1 Books\b|\b1 Sets\b/);
    expect(gfTapeTie).toMatch(/Dead heat at 1 Book/i);

    // [BUG-S7-23] Gin Rummy Undercut with 0 layoffs never says "0 layoffs" and 1 layoff says singular "1 layoff"
    const gin = new MultiGameController({
      gameId: 'gin_rummy',
      variantId: 'classic',
      playerCount: 2,
      opponents: ['vesper'],
      difficulty: 'club',
      seed: 723,
    });
    const ginAny = gin as unknown as {
      ginState: {
        phase: string;
        showdown?: {
          outcome: string;
          winnerId: string;
          knockerId: string;
          pointsAwarded: number;
          multiplier: number;
          knockerMelds: unknown[];
          knockerDeadwood: Card[];
          knockerDeadwoodPts: number;
          defenderMelds: unknown[];
          defenderLayoffs: Card[];
          defenderDeadwood: Card[];
          defenderNetDeadwoodPts: number;
        };
      };
    };
    ginAny.ginState.phase = 'hand_over';
    ginAny.ginState.showdown = {
      outcome: 'undercut',
      winnerId: 'human',
      knockerId: 'cpu-1',
      pointsAwarded: 27,
      multiplier: 1,
      knockerMelds: [],
      knockerDeadwood: [mk(8, 'clubs')],
      knockerDeadwoodPts: 8,
      defenderMelds: [],
      defenderLayoffs: [],
      defenderDeadwood: [mk(6, 'spades')],
      defenderNetDeadwoodPts: 6,
    };
    const ginTape0 = gin.getVisualState().handOutcome?.tapeBreakdownLine ?? '';
    expect(ginTape0).not.toMatch(/\b0 layoffs\b/i);
    expect(ginTape0).toMatch(/Clean Undercut/i);

    ginAny.ginState.showdown.defenderLayoffs = [mk(5, 'hearts')];
    const ginTape1 = gin.getVisualState().handOutcome?.tapeBreakdownLine ?? '';
    expect(ginTape1).toContain('1 layoff');
    expect(ginTape1).not.toContain('1 layoffs');
  });

  it('[BUG-S7-WAR-02 & BUG-S7-27/29] War Burn tap immediately clears "WAR ON KINGS!" pop; War & Crazy Eights TAPE READ use exact singular/tie grammar', () => {
    const war = new MultiGameController({
      gameId: 'classic_war',
      variantId: 'blitz_26',
      playerCount: 2,
      opponents: ['barnaby'],
      difficulty: 'club',
      seed: 724,
    });
    const anyWar = war as unknown as {
      warState: {
        phase: string;
        roundNumber: number;
        winnerId?: string;
        players: Array<{ reserve: Card[]; warsWon: number }>;
      };
    };
    anyWar.warState.players[0].reserve[0] = mk(13, 'diamonds');
    anyWar.warState.players[1].reserve[0] = mk(13, 'spades');
    war.handlePrimaryCoinClick(); // sparks WAR ON KINGS!
    expect(war.getVisualState().tableEventPop?.label).toMatch(/WAR ON/i);
    war.handlePrimaryCoinClick(); // Hero taps Burn 1/3 -> pop MUST clear immediately!
    expect(war.getVisualState().tableEventPop).toBeNull();

    anyWar.warState.roundNumber = 1;
    anyWar.warState.phase = 'match_over';
    anyWar.warState.winnerId = undefined;
    anyWar.warState.players[0].warsWon = 0;
    anyWar.warState.players[1].warsWon = 0;
    const warTape = war.getVisualState().handOutcome?.tapeBreakdownLine ?? '';
    expect(warTape).not.toMatch(/\b1 flips\b|Draw controlled/i);
    expect(warTape).toContain('1 flip');

    const c8 = new MultiGameController({
      gameId: 'crazy_eights',
      variantId: 'classic',
      playerCount: 2,
      opponents: ['rocco'],
      difficulty: 'club',
      seed: 725,
    });
    const anyC8 = c8 as unknown as {
      crazyState: {
        phase: string;
        headline: string;
        isWildSuitDeclared: boolean;
        players: Array<{ hand: Card[] }>;
      };
    };
    anyC8.crazyState.phase = 'hand_over';
    anyC8.crazyState.isWildSuitDeclared = false;
    anyC8.crazyState.players[0].hand = [];
    anyC8.crazyState.players[1].hand = [mk(7, 'diamonds')];
    anyC8.crazyState.headline = 'You Clear Hand 1 (+7 pts)!';
    const c8Tape = c8.getVisualState().handOutcome?.tapeBreakdownLine ?? '';
    expect(c8Tape).toContain('1 rival card left');
    expect(c8Tape).not.toContain('1 rival cards');
  });

  it('[BUG-S7-24 & BUG-S7-25] Blackjack clamps pendingBet > bankroll cleanly on Deal & reports honest 21+3 / Insurance handOutcome copy', () => {
    const bj = new MultiGameController({
      gameId: 'blackjack',
      variantId: 'vegas_3_2',
      playerCount: 2,
      opponents: ['barnaby'],
      difficulty: 'club',
      seed: 726,
    });
    bj.blackjackPlaceBet(100);
    const anyBj = bj as unknown as {
      blackjackState: {
        phase: string;
        humanBankrollChips: number;
        dealerHoleRevealed: boolean;
        dealerCards: Card[];
        humanInsuranceBetChips: number;
        humanInsuranceNetPayoutChips: number;
        humanHands: Array<Record<string, unknown>>;
      };
      activeBlackjackSideBetResult: Record<string, unknown> | null;
      blackjackDealerRevealStageCount: number | null;
    };
    anyBj.blackjackState.humanBankrollChips = 40;
    expect(bj.getVisualState().blackjackHud?.currentBet).toBe(40);
    expect(bj.getVisualState().blackjackHud?.canDeal).toBe(true);
    bj.blackjackDeal();
    expect(bj.getVisualState().blackjackHud?.phase).not.toBe('betting');

    // Single-hand Win (+25) + 21+3 Loss (-25) -> $0 net MUST NOT say "SPLIT EVEN" or "Push on 20"!
    anyBj.activeBlackjackSideBetResult = {
      wagerChips: 25,
      outcome: 'lose',
      label: 'No 21+3 Match',
      multiplier: 0,
      netPayoutChips: -25,
      winningCards: [],
    };
    anyBj.blackjackState.phase = 'hand_over';
    anyBj.blackjackState.dealerHoleRevealed = true;
    anyBj.blackjackState.dealerCards = [mk(10, 'clubs'), mk(8, 'diamonds')];
    anyBj.blackjackState.humanHands[0] = {
      ...anyBj.blackjackState.humanHands[0],
      cards: [mk(10, 'spades'), mk(10, 'hearts')],
      total: 20,
      isSoft: false,
      betChips: 25,
      outcome: 'win',
      netPayoutChips: 25,
      settled: true,
    };
    anyBj.blackjackDealerRevealStageCount = null;
    const hoEven = bj.getVisualState().handOutcome;
    expect(hoEven?.headline).toBe('EVEN HAND — $0 NET');
    expect(hoEven?.reasonLine).not.toMatch(/Push on 20/i);

    // Main hand Push (19 vs 19) + Insurance Loss (-$12.50) -> MUST NOT lie "Dealer 19 beats your 19"!
    anyBj.activeBlackjackSideBetResult = null;
    anyBj.blackjackState.dealerCards = [mk(14, 'clubs'), mk(8, 'diamonds')];
    anyBj.blackjackState.humanInsuranceBetChips = 12.5;
    anyBj.blackjackState.humanInsuranceNetPayoutChips = -12.5;
    anyBj.blackjackState.humanHands[0].total = 19;
    anyBj.blackjackState.humanHands[0].outcome = 'push';
    anyBj.blackjackState.humanHands[0].netPayoutChips = 0;
    const hoPushIns = bj.getVisualState().handOutcome;
    expect(hoPushIns?.reasonLine).not.toMatch(/beats your 19/i);
    expect(hoPushIns?.reasonLine).toMatch(/Push on 19.*Insurance missed/i);

    // Main hand Win (20 vs 17, +$25) + 21+3 Loss (-$50) -> MUST NOT lie "Dealer 17 beats your 20"!
    anyBj.blackjackState.humanInsuranceBetChips = 0;
    anyBj.blackjackState.humanInsuranceNetPayoutChips = 0;
    anyBj.activeBlackjackSideBetResult = {
      wagerChips: 50,
      outcome: 'lose',
      label: 'No 21+3 Match',
      multiplier: 0,
      netPayoutChips: -50,
      winningCards: [],
    };
    anyBj.blackjackState.dealerCards = [mk(10, 'clubs'), mk(7, 'diamonds')];
    anyBj.blackjackState.humanHands[0].total = 20;
    anyBj.blackjackState.humanHands[0].outcome = 'win';
    anyBj.blackjackState.humanHands[0].netPayoutChips = 25;
    const hoWinSbLoss = bj.getVisualState().handOutcome;
    expect(hoWinSbLoss?.headline).toMatch(/MAIN WON/i);
    expect(hoWinSbLoss?.reasonLine).not.toMatch(/Dealer 17 beats your 20/i);
    expect(hoWinSbLoss?.reasonLine).toMatch(/Your 20 beat Dealer 17/i);
  });

  it('[BUG-S7-26 & BUG-S7-28 & BUG-S7-SPLIT-01B] pokerSkipToNextHand clears YOU FOLD, Hero All-In over open uses ALL-IN PRESSURE, and Old Maid match loss reports true winner', () => {
    // [BUG-S7-26] pokerSkipToNextHand clears stale YOU FOLD statement
    const pk = new MultiGameController({
      gameId: 'poker_holdem',
      playerCount: 4,
      opponents: ['barnaby', 'vesper', 'bramwell'],
      difficulty: 'club',
      seed: 727,
    });
    for (let i = 0; i < 6 && pk.isCpuTurn(); i += 1) pk.stepCpuTurn();
    if (!pk.isCpuTurn() && !pk.isRoundOrMatchOver()) {
      pk.pokerFold();
      pk.pokerSkipToNextHand();
      expect(pk.getVisualState().actionStatement?.headline ?? '').not.toMatch(/YOU FOLD/i);
    }

    // [BUG-S7-SPLIT-01B] Rival opens (streetRaiseCount=1) + Hero shoves All-In (streetRaiseCount=2) -> ALL-IN PRESSURE, NOT RE-RAISE WAR!
    const pk2 = new MultiGameController({
      gameId: 'poker_holdem',
      playerCount: 4,
      opponents: ['barnaby', 'vesper', 'bramwell'],
      difficulty: 'club',
      seed: 728,
    });
    const anyPk2 = pk2 as unknown as {
      pokerState: ReturnType<typeof createInitialPokerState>;
    };
    // Force Seat 1 (Gus) to open raise, then Hero (Seat 0) to shove All-In -> Seat 2 (Cleo) to act!
    if (anyPk2.pokerState.activeSeatIndex !== 1) {
      while (anyPk2.pokerState.activeSeatIndex !== 1 && anyPk2.pokerState.phase === 'betting') {
        const cur = anyPk2.pokerState.seats[anyPk2.pokerState.activeSeatIndex!];
        if (cur.isHuman) break;
        anyPk2.pokerState = applyPokerAction(anyPk2.pokerState, { type: 'FOLD', actorId: cur.id });
      }
    }
    if (anyPk2.pokerState.activeSeatIndex === 1) {
      anyPk2.pokerState = applyPokerAction(anyPk2.pokerState, {
        type: 'RAISE',
        actorId: anyPk2.pokerState.seats[1].id,
        amountChips: anyPk2.pokerState.config.bigBlind * 3,
      });
    }
    while (anyPk2.pokerState.activeSeatIndex !== 0 && anyPk2.pokerState.phase === 'betting') {
      const cur = anyPk2.pokerState.seats[anyPk2.pokerState.activeSeatIndex!];
      anyPk2.pokerState = applyPokerAction(anyPk2.pokerState, { type: 'FOLD', actorId: cur.id });
    }
    if (!pk2.isCpuTurn() && !pk2.isRoundOrMatchOver()) {
      pk2.pokerAllIn();
      if (!pk2.isRoundOrMatchOver()) {
        const split = pk2.getVisualState().northStarTelemetry?.recommendedCameraBeat?.splitDuelContext;
        if (split) {
          expect(split.badgeText).toBe('ALL-IN PRESSURE');
          expect(split.rightSeatId).toBe('human');
        }
      }
    }

    // [BUG-S7-28] 3P Old Maid match_over where Hero escaped final hand but Cleo won the 3-hand match!
    const om = new MultiGameController({
      gameId: 'old_maid',
      variantId: 'classic',
      playerCount: 3,
      opponents: ['vesper', 'barnaby'],
      difficulty: 'club',
      targetMode: 'standard',
      interactiveTableMode: false,
      seed: 729,
    });
    const anyOm = om as unknown as {
      oldMaidState: {
        phase: string;
        winnerId?: string;
        oldMaidLoserId?: string;
        players: Array<{ id: string; name: string; score: number; safeWins: number; hand: Card[] }>;
      };
    };
    anyOm.oldMaidState.phase = 'match_over';
    anyOm.oldMaidState.winnerId = 'cpu-1';
    anyOm.oldMaidState.oldMaidLoserId = 'cpu-2';
    anyOm.oldMaidState.players[0].score = 2;
    anyOm.oldMaidState.players[0].hand = [];
    anyOm.oldMaidState.players[1].score = 3;
    anyOm.oldMaidState.players[1].hand = [];
    anyOm.oldMaidState.players[2].score = 0;
    anyOm.oldMaidState.players[2].hand = [mk(12, 'spades')];
    const omOut = om.getVisualState().handOutcome;
    expect(omOut?.heroOutcome).toBe('loss');
    expect(omOut?.headline).toMatch(/CLEO WINS OLD MAID/i);
  });

  it('[BUG-S7-30] tableEventPop (e.g. DEALER BUSTS!) is suppressed once hand/match settles so it never overlaps Result Stage cards', () => {
    const bj = new MultiGameController({
      gameId: 'blackjack',
      variantId: 'vegas_3_2',
      playerCount: 3,
      opponents: ['barnaby', 'vesper'],
      difficulty: 'club',
      seed: 7102,
    });
    bj.blackjackDeal(25);
    for (let i = 0; i < 40 && !bj.isRoundOrMatchOver(); i += 1) {
      if (bj.isCpuTurn()) bj.stepCpuTurn();
      else if (bj.getVisualState().blackjackHud?.canStand) bj.blackjackStand();
      else break;
    }
    expect(bj.isRoundOrMatchOver()).toBe(true);
    expect(bj.getVisualState().tableEventPop).toBeNull();
  });

  it('[BUG-S7-31 & BUG-S7-32] ESPN tickers keep lowercase numeric rank plurals (PAIR OF 10s) and singular 1 CARD grammar', () => {
    const pkTicker = buildCrossGameEspnTickerLine({
      gameId: 'poker_holdem',
      pokerSettledHeadline: 'Gus Wins $250 (Two Pair — 10s & 7s)',
    });
    expect(pkTicker).toContain('10s & 7s');
    expect(pkTicker).not.toMatch(/\b10S\b|\b7S\b/);

    const ginTicker = buildCrossGameEspnTickerLine({
      gameId: 'gin_rummy',
      ginStockCount: 1,
      ginKnockLimit: 10,
    });
    expect(ginTicker).toContain('1 CARD LEFT');
    expect(ginTicker).not.toContain('1 CARDS');
  });

  it('[BUG-S7-33] saveStore recordUniversalMatchCompletion preserves stats.winStreak on a Blackjack Push / Tie', () => {
    vi.stubGlobal('localStorage', makeLocalStorageMock());
    try {
      const afterWin = recordUniversalMatchCompletion('blackjack', true, 2, {
        isMatchOver: false,
        casinoNetChips: 25,
      });
      const streakAfterWin = afterWin.save.stats.winStreak;
      expect(streakAfterWin).toBeGreaterThanOrEqual(1);

      const afterPush = recordUniversalMatchCompletion('blackjack', false, 2, {
        isMatchOver: false,
        isPush: true,
        casinoNetChips: 0,
      });
      expect(afterPush.save.stats.winStreak).toBe(streakAfterWin);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('[BUG-S7-34] Crazy Eights getPostHandSummary reports Deadlock Tie as winnerId="draw" with isWinner=false on all seats', () => {
    const c8 = new MultiGameController({
      gameId: 'crazy_eights',
      variantId: 'classic',
      playerCount: 2,
      opponents: ['rocco'],
      difficulty: 'club',
      seed: 734,
    });
    const anyC8 = c8 as unknown as {
      crazyState: {
        phase: string;
        headline: string;
        detail: string;
        players: Array<{ id: string; name: string; hand: Card[] }>;
        history: Array<Record<string, unknown>>;
      };
    };
    anyC8.crazyState.phase = 'hand_over';
    anyC8.crazyState.headline = 'Hand 1 Blocked — Draw (0 pts)';
    anyC8.crazyState.detail = 'Tied at 7 penalty pts';
    anyC8.crazyState.players[0].hand = [mk(7, 'clubs')];
    anyC8.crazyState.players[1].hand = [mk(7, 'diamonds')];
    anyC8.crazyState.history.push({
      seq: 99,
      actorId: 'cpu-1',
      actorName: 'Rocco',
      kind: 'hand_win',
      count: 0,
      message: 'Hand 1 Blocked — Draw (0 pts)',
    });
    const summary = c8.getPostHandSummary();
    expect(summary.winnerId).toBe('draw');
    expect(summary.winnerName).toBe('Deadlock Tie');
    expect(summary.standings.every((s) => s.isWinner === false)).toBe(true);
  });

  it('[BUG-S7-35] Holdem rival monitor RAISE badge shows true WSOP total street bet ($300) instead of BB delta ($250)', () => {
    const pk = new MultiGameController({
      gameId: 'poker_holdem',
      playerCount: 4,
      opponents: ['barnaby', 'vesper', 'bramwell'],
      difficulty: 'club',
      seed: 7080,
    });
    const anyPk = pk as unknown as {
      pokerState: ReturnType<typeof createInitialPokerState>;
    };
    // Drive until BB seat acts, then have BB raise to $300 total (delta = $250 over $50 BB!)
    const bbIdx = anyPk.pokerState.bigBlindSeatIndex;
    const bbSeatId = anyPk.pokerState.seats[bbIdx].id;
    let guard = 0;
    while (anyPk.pokerState.activeSeatIndex !== bbIdx && anyPk.pokerState.phase === 'betting' && guard < 10) {
      const act = anyPk.pokerState.seats[anyPk.pokerState.activeSeatIndex!];
      anyPk.pokerState = applyPokerAction(anyPk.pokerState, { type: 'CALL', actorId: act.id });
      guard += 1;
    }
    if (anyPk.pokerState.activeSeatIndex === bbIdx && anyPk.pokerState.phase === 'betting') {
      anyPk.pokerState = applyPokerAction(anyPk.pokerState, {
        type: 'RAISE',
        actorId: bbSeatId,
        raiseTo: 300,
      });
      const bbSeat = anyPk.pokerState.seats[bbIdx];
      expect(bbSeat.lastAction?.raiseToChips).toBe(300);
      const vis = pk.getVisualState();
      const rival = vis.rivals.find((r) => r.playerId === bbSeatId);
      if (rival) {
        expect(rival.lastActionShort).toMatch(/^raise \$300$/i);
      }
      const seatBridge = vis.pokerBroadcastSnapshot?.sceneVisual?.pokerSeats?.find(
        (s) => s.seatId === bbSeatId,
      );
      if (seatBridge) {
        expect(seatBridge.lastActionLabel).toBe('RAISE $300');
      }
    }
  });

  it('[BUG-S75-GF-01] 3P Go Fish Turn 2+ immediately restores dual_target_select even while prior rival GO FISH ask beat has not expired', () => {
    const gf = new MultiGameController({
      gameId: 'go_fish',
      playerCount: 3,
      opponents: ['barnaby', 'mochi'],
      difficulty: 'club',
      seed: 7080,
      tablePace: 'fast',
    });
    // Simulate Turn 2: CPU Gus just finished a GO FISH ask beat (`expiresAt` in the future!) while it is now Hero's turn!
    const anyGf = gf as unknown as {
      lastGoFishActiveAskBeat: {
        seq: number;
        askerId: string;
        askerName: string;
        targetId: string;
        targetName: string;
        rank: number;
        outcome: 'go_fish';
      } | null;
      lastGoFishActiveAskBeatExpiresAtMs: number;
    };
    anyGf.lastGoFishActiveAskBeat = {
      seq: 99,
      askerId: 'cpu-1',
      askerName: 'Gus',
      targetId: 'cpu-2',
      targetName: 'Hank',
      rank: 6,
      outcome: 'go_fish',
    };
    anyGf.lastGoFishActiveAskBeatExpiresAtMs = Date.now() + 5000;

    const vis = gf.getVisualState();
    expect(vis.isHumanTurn).toBe(true);
    expect(vis.rivals.length).toBe(2);
    expect(vis.northStarTelemetry?.goFishMonitor?.mode).toBe('dual_target_select');
    expect(vis.northStarTelemetry?.recommendedCameraBeat?.kind).not.toBe('pip_react');
  });

  it('[BUG-S75-BJ-01] Solo Blackjack Natural 21 on Deal stages Dealer hole-card reveal instead of slamming straight into hand_over', () => {
    const bj = new MultiGameController({
      gameId: 'blackjack',
      playerCount: 1,
      opponents: [],
      difficulty: 'club',
      seed: 7080,
    });
    const anyBj = bj as unknown as {
      blackjackState: { shoe: Array<{ id: string; suit: string; rank: number }> };
    };
    // Stack shoe top so Solo Hero gets A♠ + K♥ (Natural 21) vs Dealer 9♠ + 7♥ (no peek!)
    const stacked = [
      { id: 'spades-14-s75', suit: 'spades', rank: 14 },
      { id: 'spades-9-s75', suit: 'spades', rank: 9 },
      { id: 'hearts-13-s75', suit: 'hearts', rank: 13 },
      { id: 'hearts-7-s75', suit: 'hearts', rank: 7 },
    ];
    for (let i = stacked.length - 1; i >= 0; i -= 1) {
      anyBj.blackjackState.shoe.push(stacked[i]);
    }
    const dealRes = bj.blackjackDeal(25);
    expect(dealRes?.audioEvents).toContain('blackjack_natural_21');
    expect(bj.isRoundOrMatchOver()).toBe(false);
    expect(bj.isCpuTurn()).toBe(true);
    // Stepping Dealer reveal finishes cleanly into hand_over with Natural 21 payout!
    let guard = 0;
    while (bj.isCpuTurn() && !bj.isRoundOrMatchOver() && guard < 10) {
      bj.stepCpuTurn();
      guard += 1;
    }
    expect(bj.isRoundOrMatchOver()).toBe(true);
    expect(bj.getVisualState().handOutcome?.heroOutcome).toBe('win');
  });

  it('[BUG-S75-BJ-02] Blackjack Push returns empty winnerId (never unmapped "draw") so pot-sweep never crashes', () => {
    const bj = new MultiGameController({
      gameId: 'blackjack',
      playerCount: 1,
      opponents: [],
      difficulty: 'club',
      seed: 7080,
    });
    const anyBj = bj as unknown as {
      blackjackState: { shoe: Array<{ id: string; suit: string; rank: number }> };
    };
    // Stack shoe top so Solo Hero gets 10♠ + 9♥ (19) and Dealer gets 10♦ + 9♣ (19) -> Push!
    const stacked = [
      { id: 'spades-10-p2', suit: 'spades', rank: 10 },
      { id: 'diamonds-10-p2', suit: 'diamonds', rank: 10 },
      { id: 'hearts-9-p2', suit: 'hearts', rank: 9 },
      { id: 'clubs-9-p2', suit: 'clubs', rank: 9 },
    ];
    for (let i = stacked.length - 1; i >= 0; i -= 1) {
      anyBj.blackjackState.shoe.push(stacked[i]);
    }
    bj.blackjackDeal(25);
    while (bj.isCpuTurn() && !bj.isRoundOrMatchOver()) bj.stepCpuTurn();
    bj.blackjackStand();
    while (bj.isCpuTurn() && !bj.isRoundOrMatchOver()) bj.stepCpuTurn();
    expect(bj.isRoundOrMatchOver()).toBe(true);
    const sum = bj.getPostHandSummary();
    expect(sum.winnerId).toBe('');
    expect(sum.winnerName).toBe('Push');
  });
});
