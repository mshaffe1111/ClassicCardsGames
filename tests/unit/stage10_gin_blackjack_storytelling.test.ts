import { describe, expect, it } from 'vitest';
import type { Card, Rank, Suit } from '../../src/core/types';
import { MultiGameController } from '../../src/games/MultiGameController';
import { TV_CHANNEL_IDENTITIES } from '../../src/games/TvBroadcastDirectorEngine';
import type { BlackjackState } from '../../src/games/blackjack/rules';
import type { GinRummyState } from '../../src/games/gin-rummy/rules';

function makeCard(suit: Suit, rank: Rank, suffix = ''): Card {
  return {
    id: `${suit}-${rank}${suffix ? `-${suffix}` : ''}`,
    suit,
    rank,
  };
}

describe('Stage 10 — Gin Rummy & Casino Blackjack Rock-Steady Camera, Storytelling, Tempo & Critic/Auditor Locks', () => {
  it('1. Gin Rummy (Classic + Oklahoma): retires GRN jargon, enforces Rock-Steady camera, separates Beat-1 DRAW_STOCK/DRAW_DISCARD from Beat-2 DISCARD with zero hidden leaks, and honors asymmetric tempo', () => {
    expect(TV_CHANNEL_IDENTITIES.gin_rummy.code).toBe('GIN RUMMY');
    expect(TV_CHANNEL_IDENTITIES.gin_rummy.code).not.toBe('GRN');

    const ctrl = new MultiGameController(
      {
        gameId: 'gin_rummy',
        variantId: 'oklahoma',
        playerCount: 2,
        opponents: ['vesper'],
        difficulty: 'club',
        targetMode: 'standard',
        worldId: 'pullman_express',
        deckId: 'royal_classic',
        jumboIndex: false,
        autoPond: false,
        seed: 10101,
      },
      'You',
    );
    ctrl.setTablePace('broadcast');

    const vis0 = ctrl.getVisualState();
    expect(vis0.ginHud).toBeTruthy();
    expect(vis0.ginHud?.mode).toBe('oklahoma');
    expect(vis0.ginHud?.rockSteadyStage).toBe(true);
    expect(vis0.northStarTelemetry?.recommendedCameraBeat?.rockSteadyStage).toBe(true);
    expect(vis0.northStarTelemetry?.recommendedCameraBeat?.allowCameraCut).toBe(false);
    expect(vis0.northStarTelemetry?.recommendedCameraBeat?.kind).not.toBe('wide_rare');

    // Force Cleo's drawing turn with a known secret stock card & unappealing discard so she draws Stock
    const ginInternal = (ctrl as unknown as { ginState: GinRummyState }).ginState;
    ginInternal.activePlayerIndex = 1;
    ginInternal.phase = 'drawing';
    ginInternal.firstUpcardPhase = undefined;
    ginInternal.discardPile = [makeCard('clubs', 13, 'top-kc')];
    ginInternal.players[1].hand = [
      makeCard('hearts', 2, 'r1'),
      makeCard('hearts', 3, 'r2'),
      makeCard('hearts', 4, 'r3'),
      makeCard('spades', 6, 'r4'),
      makeCard('diamonds', 6, 'r5'),
      makeCard('clubs', 6, 'r6'),
      makeCard('spades', 9, 'r7'),
      makeCard('diamonds', 8, 'r8'),
      makeCard('hearts', 7, 'r9'),
      makeCard('spades', 2, 'r10'),
    ];
    const secretStockTop = makeCard('hearts', 12, 'secret-qh');
    ginInternal.stock.push(secretStockTop);

    // Beat 1: Cleo draws from Stock (must execute separately from Beat 2 discard, emit CLEO DRAWS STOCK, ZERO hidden leak!)
    const beat1 = ctrl.stepCpuTurn();
    expect(beat1.actionStatement?.headline).toBe('CLEO DRAWS STOCK');
    expect(beat1.actionStatement?.cardLabel).toBeUndefined();
    expect(beat1.recommendedDwellMs).toBeGreaterThanOrEqual(820);
    expect(beat1.recommendedDwellMs).toBeLessThanOrEqual(980);

    const visAfterBeat1 = ctrl.getVisualState();
    expect(visAfterBeat1.ginHud?.phase).toBe('discarding');
    expect(visAfterBeat1.ginHud?.lastRivalMove?.kind).toBe('draw_stock');
    expect(visAfterBeat1.ginHud?.lastRivalMove?.card).toBeNull();
    expect(visAfterBeat1.ginHud?.lastRivalMove?.isPublicDiscardSnatch).toBe(false);
    expect(visAfterBeat1.ginHud?.lastRivalTurnSummary).toContain('drew Stock');
    expect(visAfterBeat1.ginHud?.lastRivalTurnSummary).not.toContain('Q♥');
    expect(visAfterBeat1.ginHud?.lastRivalPickMemory).toEqual([]);
    expect(visAfterBeat1.northStarTelemetry?.recommendedCameraBeat?.rockSteadyStage).toBe(true);
    expect(visAfterBeat1.northStarTelemetry?.recommendedCameraBeat?.allowCameraCut).toBe(false);

    // Beat 2: Cleo discards (separate step with 1,050–1,280ms asymmetric dwell!)
    const beat2 = ctrl.stepCpuTurn();
    expect(beat2.actionStatement?.headline).toMatch(/^CLEO DISCARDS /);
    expect(beat2.recommendedDwellMs).toBeGreaterThanOrEqual(1050);
    expect(beat2.recommendedDwellMs).toBeLessThanOrEqual(1280);
    const visAfterBeat2 = ctrl.getVisualState();
    expect(visAfterBeat2.ginHud?.lastRivalMove?.kind).toBe('discard');
    expect(visAfterBeat2.ginHud?.lastRivalTurnSummary).toContain('drew Stock • discarded');

    // Now test public Discard snatch: put 9♥ on top of discard to complete Cleo's meld -> 1,250–1,480ms dwell + public pick memory!
    const ginAfterBeat2 = (ctrl as unknown as { ginState: GinRummyState }).ginState;
    ginAfterBeat2.activePlayerIndex = 1;
    ginAfterBeat2.phase = 'drawing';
    ginAfterBeat2.players[1].hand = [
      makeCard('hearts', 2, 's1'),
      makeCard('hearts', 3, 's2'),
      makeCard('hearts', 4, 's3'),
      makeCard('spades', 9, 's4'),
      makeCard('diamonds', 9, 's5'),
      makeCard('clubs', 5, 's6'),
      makeCard('spades', 7, 's7'),
      makeCard('diamonds', 11, 's8'),
      makeCard('clubs', 12, 's9'),
      makeCard('spades', 13, 's10'),
    ];
    const juicyUpcard = makeCard('hearts', 9, 'juicy-9h');
    ginAfterBeat2.discardPile.push(juicyUpcard);
    const snatchStep = ctrl.stepCpuTurn();
    expect(snatchStep.actionStatement?.headline).toContain('CLEO TAKES 9♥');
    expect(snatchStep.recommendedDwellMs).toBeGreaterThanOrEqual(1250);
    expect(snatchStep.recommendedDwellMs).toBeLessThanOrEqual(1480);
    const visSnatch = ctrl.getVisualState();
    expect(visSnatch.ginHud?.lastRivalMove?.kind).toBe('draw_discard');
    expect(visSnatch.ginHud?.lastRivalMove?.isPublicDiscardSnatch).toBe(true);
    expect(visSnatch.ginHud?.lastRivalMove?.card?.id).toBe(juicyUpcard.id);
    expect(visSnatch.ginHud?.lastRivalPickMemory.some((c) => c.id === juicyUpcard.id)).toBe(true);
  });

  it('2. Gin Rummy: upcardExtendsMeld, live meld ignition, [S10-CRITIC-GP-02] 11-card deadwood reconciliation + single-click discard under twoStepCardConfirm, and ordered Showdown Reveal Queue', () => {
    const ctrl = new MultiGameController(
      {
        gameId: 'gin_rummy',
        variantId: 'standard',
        playerCount: 2,
        opponents: ['vesper'],
        difficulty: 'club',
        targetMode: 'standard',
        worldId: 'pullman_express',
        deckId: 'royal_classic',
        jumboIndex: false,
        autoPond: false,
        seed: 10202,
      },
      'You',
    );
    ctrl.setTwoStepCardConfirm(true);

    const ginInternal = (ctrl as unknown as { ginState: GinRummyState }).ginState;
    ginInternal.activePlayerIndex = 0;
    ginInternal.phase = 'drawing';
    ginInternal.firstUpcardPhase = undefined;
    // Hero holds 7♠ 7♦ (pair) + 3♣ 4♣ 5♣ (run) + 10♥ K♠ Q♥ 8♦ 6♣ (40 deadwood -> after taking 7♥ and discarding K♠, drops sharply!)
    ginInternal.players[0].hand = [
      makeCard('clubs', 3, 'h1'),
      makeCard('clubs', 4, 'h2'),
      makeCard('clubs', 5, 'h3'),
      makeCard('spades', 7, 'h4'),
      makeCard('diamonds', 7, 'h5'),
      makeCard('hearts', 10, 'h6'),
      makeCard('spades', 13, 'h7'),
      makeCard('hearts', 12, 'h8'),
      makeCard('diamonds', 8, 'h9'),
      makeCard('clubs', 6, 'h10'),
    ];
    const meldCompleter = makeCard('hearts', 7, 'up-7h');
    ginInternal.discardPile = [meldCompleter];

    const preDrawVis = ctrl.getVisualState();
    expect(preDrawVis.ginHud?.upcardExtendsMeld).toBe(true);
    expect(preDrawVis.ginUpcardExtendsMeld).toBe(true);

    // Take 7♥ from Discard -> completes 7♠ 7♦ 7♥ set!
    const drawRes = ctrl.handleCenterCardClick('gin_draw_discard');
    expect(drawRes).not.toBeNull();
    const afterDrawVis = ctrl.getVisualState();
    expect(afterDrawVis.ginHud?.meldJustCompleted).toBe(true);
    expect(afterDrawVis.ginHud?.meldCompletedSeq).toBeGreaterThanOrEqual(1);
    expect(afterDrawVis.ginHud?.newlyFormedMeldCardIds.length).toBeGreaterThanOrEqual(3);
    expect(afterDrawVis.ginHud?.meldGroups.length).toBe(2);
    expect(afterDrawVis.ginMeldGroups?.length).toBe(2);
    expect(afterDrawVis.ginHud?.deadwoodDelta).toBeLessThan(0);

    // Rock-Steady camera MUST NOT flash a split-screen mid-hand on meld completion!
    expect(afterDrawVis.northStarTelemetry?.recommendedCameraBeat?.rockSteadyStage).toBe(true);
    expect(afterDrawVis.northStarTelemetry?.recommendedCameraBeat?.kind).not.toBe('split_duel');
    expect(afterDrawVis.northStarTelemetry?.recommendedCameraBeat?.kind).not.toBe('diagonal_split');

    // [S10-CRITIC-GP-02] 11-card Deadwood MUST reconcile 100% across ginHud, humanHud, seats & tvBroadcastDirector!
    const expectedDw = afterDrawVis.ginHud!.humanDeadwoodPts;
    expect(afterDrawVis.humanHud?.ginDeadwood?.points).toBe(expectedDw);
    expect(afterDrawVis.seats?.[0]?.secondaryStatLabel).toContain(`DW ${expectedDw}`);
    expect(afterDrawVis.tvBroadcastDirector?.momentum.ginHeroDeadwoodPts).toBe(expectedDw);

    // Projected deadwood when selecting Q♥: 6♣ extends 3♣-4♣-5♣ into a 4-card run -> remaining deadwood = 10♥(10) + K♠(10) + 8♦(8) = 28!
    ctrl.selectHandCard('hearts-12-h8');
    const stagedVis = ctrl.getVisualState();
    expect(stagedVis.ginHud?.projectedDeadwoodAfterDiscard).toBe(28);

    // [S10-CRITIC-GP-02] Single-click discard works on Click #1 even under twoStepCardConfirm(true) for an unselected card!
    const discardRes = ctrl.handleHandCardClick('spades-13-h7');
    expect(discardRes?.flight?.card.id).toBe('spades-13-h7');
    expect(ctrl.getVisualState().humanHand).toHaveLength(10);

    // Now stage a Knock with Defender Layoff -> verify ordered showdownRevealQueue & ginLayoffFlights!
    const ginForKnock = (ctrl as unknown as { ginState: GinRummyState }).ginState;
    ginForKnock.activePlayerIndex = 0;
    ginForKnock.phase = 'discarding';
    ginForKnock.justPickedDiscardId = undefined;
    ginForKnock.players[0].hand = [
      makeCard('clubs', 3, 'k1'),
      makeCard('clubs', 4, 'k2'),
      makeCard('clubs', 5, 'k3'),
      makeCard('spades', 7, 'k4'),
      makeCard('diamonds', 7, 'k5'),
      makeCard('hearts', 7, 'k6'),
      makeCard('hearts', 9, 'k7'),
      makeCard('hearts', 10, 'k8'),
      makeCard('hearts', 11, 'k9'),
      makeCard('spades', 2, 'k10'),
      makeCard('diamonds', 13, 'k11'), // discard K♦ -> 2 DW knock!
    ];
    ginForKnock.players[1].hand = [
      makeCard('clubs', 6, 'd1'), // lays off onto 3♣-4♣-5♣!
      makeCard('clubs', 7, 'd2'), // lays off onto 7♠-7♦-7♥!
      makeCard('spades', 10, 'd3'),
      makeCard('spades', 11, 'd4'),
      makeCard('spades', 12, 'd5'),
      makeCard('diamonds', 2, 'd6'),
      makeCard('diamonds', 3, 'd7'),
      makeCard('diamonds', 4, 'd8'),
      makeCard('spades', 14, 'd9'), // Ace = 1 DW -> UNDERCUT! (1 <= 2!)
      makeCard('hearts', 12, 'd10'), // lays off onto 9♥-10♥-J♥!
    ];
    const knockRes = ctrl.handleKnockWithCard('diamonds-13-k11');
    expect(knockRes).not.toBeNull();
    const sdVis = ctrl.getVisualState();
    const queue = sdVis.ginHud?.showdownRevealQueue ?? [];
    expect(queue.length).toBeGreaterThanOrEqual(5);
    expect(queue[0].kind).toBe('knocker_melds');
    expect(queue[1].kind).toBe('defender_melds');
    expect(queue.some((b) => b.kind === 'layoff_flight')).toBe(true);
    expect(queue[queue.length - 2].kind).toBe('deadwood_tally');
    expect(queue[queue.length - 1].kind).toBe('bonus_verdict');
    expect(sdVis.ginHud?.totalRevealDurationMs).toBeGreaterThan(2500);
    expect(sdVis.ginLayoffFlights && sdVis.ginLayoffFlights.length > 0).toBe(true);
    expect(sdVis.ginHud?.rockSteadyStage).toBe(false);
  });

  it('3. Casino Blackjack (1P Split + 4P): retires V21, keeps Hero chips on felt during Dealer reveal (Auditor Catch #1), enforces >=950ms Dealer step ([S10-CRITIC-GP-04]), clears stale banner on Rebet (Auditor Catch #2), and locks Rock-Steady camera', () => {
    expect(TV_CHANNEL_IDENTITIES.blackjack.code).toBe('BLACKJACK');
    expect(TV_CHANNEL_IDENTITIES.blackjack.code).not.toBe('V21');

    const ctrl = new MultiGameController(
      {
        gameId: 'blackjack',
        variantId: 'vegas_s17',
        playerCount: 1,
        opponents: [],
        difficulty: 'club',
        targetMode: 'standard',
        worldId: 'velvet_club',
        deckId: 'royal_classic',
        jumboIndex: false,
        autoPond: false,
        seed: 10303,
      },
      'You',
    );
    ctrl.setTablePace('broadcast');

    const bj = (ctrl as unknown as { blackjackState: BlackjackState }).blackjackState;
    // Stack 1P shoe (.pop() from end): Hero 8♠ + 8♥ (split!), Dealer 4♥ up + 8♣ hole;
    // Split draw: H1 gets 10♦ (=18), H2 gets 9♦ (=17); Dealer draws 9♣ (=21, 3 cards!).
    const stacked: Card[] = [
      makeCard('spades', 8, 'h1a'),
      makeCard('hearts', 4, 'd1-4h'),
      makeCard('hearts', 8, 'h1b'),
      makeCard('clubs', 8, 'd2-8c'),
      makeCard('diamonds', 10, 'sp1-10d'),
      makeCard('diamonds', 9, 'sp2-9d'),
      makeCard('clubs', 9, 'd3-9c'),
    ];
    for (let i = stacked.length - 1; i >= 0; i -= 1) {
      bj.shoe.push(stacked[i]);
    }

    const betVis = ctrl.getVisualState();
    expect(betVis.blackjackHud?.rockSteadyStage).toBe(true);
    expect(betVis.northStarTelemetry?.recommendedCameraBeat?.rockSteadyStage).toBe(true);
    expect(betVis.northStarTelemetry?.recommendedCameraBeat?.allowCameraCut).toBe(false);

    ctrl.blackjackDeal(25);
    const dealVis = ctrl.getVisualState();
    expect(dealVis.blackjackHud?.dealerTotalLabel).toBe('Showing 4♥');
    expect(dealVis.blackjackHud?.dealerCompactTotalLabel).toBe('4 + ?');
    expect(dealVis.blackjackHud?.dealerRevealStep).toBe('hidden');
    expect(dealVis.blackjackHud?.lastCardFlight?.from).toBe('shoe');
    expect(dealVis.blackjackHud?.canSplit).toBe(true);

    ctrl.blackjackSplit();
    const splitVis = ctrl.getVisualState();
    expect(splitVis.blackjackHud?.playerHandTotals).toHaveLength(2);
    expect(splitVis.blackjackHud?.playerHandTotals[0]?.handBadgeLabel).toBe('H1');
    expect(splitVis.blackjackHud?.playerHandTotals[1]?.handBadgeLabel).toBe('H2');
    expect(splitVis.blackjackHud?.playerHandTotals[0]?.isActive).toBe(true);
    expect(splitVis.northStarTelemetry?.recommendedCameraBeat?.rockSteadyStage).toBe(true);

    // Stand H1, then Stand H2 -> enters staged Dealer reveal!
    ctrl.blackjackStand();
    const standH2 = ctrl.blackjackStand();
    expect(standH2?.recommendedDwellMs).toBeGreaterThanOrEqual(950);

    // AUDITOR CATCH #1: Hero's $50 split chips MUST stay visible on felt during Dealer hole flip & draw!
    const reveal1Vis = ctrl.getVisualState();
    expect(reveal1Vis.blackjackHud?.dealerRevealStep).toBe('hole_flip');
    expect(reveal1Vis.blackjackHud?.dealerCompactTotalLabel).toBe('12');
    expect(reveal1Vis.pokerBlackjackState?.seatBetChips?.south).toBe(50);
    expect(reveal1Vis.pokerBlackjackState?.blackjackSplitHands?.[0]?.betChips).toBe(25);
    expect(reveal1Vis.pokerBlackjackState?.blackjackSplitHands?.[1]?.betChips).toBe(25);
    expect(reveal1Vis.blackjackHud?.lastChipSettlement).toBeNull();
    expect(reveal1Vis.northStarTelemetry?.recommendedCameraBeat?.rockSteadyStage).toBe(true);

    // Dealer draws 9♣ -> 21 ([S10-CRITIC-GP-04]: >= 950ms dwell!)
    const dealerHit = ctrl.stepCpuTurn();
    expect(dealerHit.recommendedDwellMs).toBeGreaterThanOrEqual(950);
    expect(dealerHit.actionStatement?.headline).toContain('9♣ → 21');
    const reveal2Vis = ctrl.getVisualState();
    expect(reveal2Vis.blackjackHud?.dealerRevealStep).toBe('hitting');
    expect(reveal2Vis.pokerBlackjackState?.seatBetChips?.south).toBe(50);

    // Final settlement step unlocks hand_over!
    const settleStep = ctrl.stepCpuTurn();
    expect(settleStep.recommendedDwellMs).toBeGreaterThanOrEqual(950);
    const settledVis = ctrl.getVisualState();
    expect(settledVis.phase).toBe('hand_over');
    expect(settledVis.blackjackHud?.dealerRevealStep).toBe('settled');
    expect(settledVis.blackjackHud?.lastChipSettlement?.kind).toBe('loss');

    // [S10-CRITIC-GP-01]: Honest multi-card TAPE READ (MUST NOT say "flipped 8♣ under 4♥ for 21!")
    expect(settledVis.handOutcome?.tapeBreakdownLine).toBe(
      'TAPE READ: Dealer flipped 8♣ (12) and drew to 21!',
    );

    // AUDITOR CATCH #2: Rebet & Deal immediately clears stale previous-hand actionStatement & outcome!
    ctrl.blackjackRebetAndDeal(1);
    const nextHandVis = ctrl.getVisualState();
    expect(nextHandVis.handOutcome).toBeNull();
    expect(nextHandVis.actionStatement).toBeNull();
    expect(nextHandVis.blackjackHud?.lastChipSettlement).toBeNull();
    expect(nextHandVis.blackjackHud?.seatSnapshots?.find((s) => s.seatId === 'dealer')?.lastActionTag).toBeNull();
  });

  it('4. Casino Blackjack: honest Soft totals everywhere, [S10-CRITIC-GP-03] Split Even + missed 21+3, Push seq, fire-once 21+3 sideBetCelebrationSeq, and 4P seatSnapshots + asymmetric tablemate tempo', () => {
    // A) Split Even + missed $10 21+3 -> headline MUST be 'SPLIT EVEN' with '21+3 -$10' in reasonLine!
    const ctrlSplit = new MultiGameController(
      {
        gameId: 'blackjack',
        variantId: 'vegas_s17',
        playerCount: 1,
        opponents: [],
        difficulty: 'club',
        targetMode: 'standard',
        worldId: 'velvet_club',
        deckId: 'royal_classic',
        jumboIndex: false,
        autoPond: false,
        seed: 10401,
      },
      'You',
    );
    const bjSplit = (ctrlSplit as unknown as { blackjackState: BlackjackState }).blackjackState;
    // Hero 9♠ + 9♦, Dealer 10♣ up + 8♥ hole (=18 pat). Split: H1 gets K♠ (=19 WIN +$25), H2 gets 7♦ (=16 LOSE -$25).
    // 21+3 = (9♠, 9♦, 10♣) -> misses (-$10)!
    const splitStack: Card[] = [
      makeCard('spades', 9, 'se1'),
      makeCard('clubs', 10, 'se-d1'),
      makeCard('diamonds', 9, 'se2'),
      makeCard('hearts', 8, 'se-d2'),
      makeCard('spades', 13, 'se-h1'),
      makeCard('diamonds', 7, 'se-h2'),
    ];
    for (let i = splitStack.length - 1; i >= 0; i -= 1) bjSplit.shoe.push(splitStack[i]);
    ctrlSplit.blackjackPlaceSideBet(10);
    ctrlSplit.blackjackDeal(25);
    // Dealer peek (10♣ upcard -> safe_continue)
    ctrlSplit.stepCpuTurn();
    ctrlSplit.blackjackSplit();
    ctrlSplit.blackjackStand();
    ctrlSplit.blackjackStand();
    while (!ctrlSplit.isRoundOrMatchOver()) ctrlSplit.stepCpuTurn();
    const splitSettled = ctrlSplit.getVisualState();
    expect(splitSettled.handOutcome?.headline).toBe('SPLIT EVEN');
    expect(splitSettled.handOutcome?.reasonLine).toContain('21+3 -$10');
    expect(splitSettled.handOutcome?.tapeBreakdownLine).toBe(
      'TAPE READ: Dealer flipped 8♥ under 10♣ for 18!',
    );

    // B) Soft totals + Push seq + fire-once 21+3 sideBetCelebrationSeq!
    const ctrlSoft = new MultiGameController(
      {
        gameId: 'blackjack',
        variantId: 'vegas_s17',
        playerCount: 1,
        opponents: [],
        difficulty: 'club',
        targetMode: 'standard',
        worldId: 'velvet_club',
        deckId: 'royal_classic',
        jumboIndex: false,
        autoPond: false,
        seed: 10402,
      },
      'You',
    );
    const bjSoft = (ctrlSoft as unknown as { blackjackState: BlackjackState }).blackjackState;
    // Hero A♥ + 6♥ (Soft 17), Dealer 2♥ up + 5♠ hole + 10♣ (=17 Push!). 21+3 = Flush (A♥, 6♥, 2♥) -> 5:1 WIN!
    const softStack: Card[] = [
      makeCard('hearts', 14, 'sf1'),
      makeCard('hearts', 2, 'sf-d1'),
      makeCard('hearts', 6, 'sf2'),
      makeCard('spades', 5, 'sf-d2'),
      makeCard('clubs', 10, 'sf-d3'),
    ];
    for (let i = softStack.length - 1; i >= 0; i -= 1) bjSoft.shoe.push(softStack[i]);
    ctrlSoft.blackjackPlaceSideBet(10);
    ctrlSoft.blackjackDeal(25);
    const softDealVis = ctrlSoft.getVisualState();
    expect(softDealVis.blackjackHud?.sideBetCelebrationSeq).toBe(1);
    expect(softDealVis.blackjackHud?.playerHandTotals[0]?.isSoft).toBe(true);
    expect(softDealVis.blackjackHud?.playerHandTotals[0]?.totalLabel).toBe('Soft 17');
    // Repeated getVisualState() MUST NOT re-increment fire-once sideBetCelebrationSeq!
    expect(ctrlSoft.getVisualState().blackjackHud?.sideBetCelebrationSeq).toBe(1);

    const standSoftRes = ctrlSoft.blackjackStand();
    expect(standSoftRes?.actionStatement?.headline).toContain('Soft 17');
    while (!ctrlSoft.isRoundOrMatchOver()) ctrlSoft.stepCpuTurn();
    const pushVis = ctrlSoft.getVisualState();
    expect(pushVis.pokerBlackjackState?.blackjackPushSeq).toBeGreaterThanOrEqual(1);
    expect(pushVis.blackjackHud?.lastChipSettlement?.kind).toBe('push');

    // C) 4P Blackjack: 5 ordered seatSnapshots (dealer + human + 3 tablemates), tablemate betChips & asymmetric tempo!
    const ctrl4p = new MultiGameController(
      {
        gameId: 'blackjack',
        variantId: 'vegas_s17',
        playerCount: 4,
        opponents: ['barnaby', 'vesper', 'clover'],
        difficulty: 'club',
        targetMode: 'standard',
        worldId: 'velvet_club',
        deckId: 'royal_classic',
        jumboIndex: false,
        autoPond: false,
        seed: 10403,
      },
      'You',
    );
    ctrl4p.setTablePace('broadcast');
    ctrl4p.blackjackDeal(25);
    const vis4p = ctrl4p.getVisualState();
    expect(vis4p.blackjackHud?.seatSnapshots).toHaveLength(5);
    expect(vis4p.blackjackHud?.seatSnapshots?.map((s) => s.role)).toEqual([
      'dealer',
      'human',
      'tablemate',
      'tablemate',
      'tablemate',
    ]);
    expect(vis4p.pokerBlackjackState?.blackjackTablemateHands?.every((t) => (t.betChips ?? 0) > 0)).toBe(true);

    // Play through 4P hand verifying Rock-Steady camera & asymmetric tablemate dwell bounds
    let guard = 0;
    while (!ctrl4p.isRoundOrMatchOver() && guard < 40) {
      guard += 1;
      const v = ctrl4p.getVisualState();
      if (v.blackjackHud?.phase === 'insurance_offer' && v.isHumanTurn) {
        ctrl4p.blackjackDeclineInsurance();
      } else if (v.isHumanTurn && v.blackjackHud?.canStand) {
        ctrl4p.blackjackStand();
      } else if (ctrl4p.isCpuTurn()) {
        const prePhase = v.blackjackHud?.phase;
        const beat = v.northStarTelemetry?.recommendedCameraBeat;
        if (prePhase === 'tablemate_turn') {
          expect(beat?.rockSteadyStage).toBe(true);
          expect(beat?.allowCameraCut).toBe(false);
        }
        const res = ctrl4p.stepCpuTurn();
        if (prePhase === 'tablemate_turn' && res.actionStatement) {
          if (res.actionStatement.headline.includes('STANDS')) {
            expect(res.recommendedDwellMs).toBeGreaterThanOrEqual(780);
            expect(res.recommendedDwellMs).toBeLessThanOrEqual(980);
          } else if (res.actionStatement.headline.includes('HITS')) {
            expect(res.recommendedDwellMs).toBeGreaterThanOrEqual(1100);
            expect(res.recommendedDwellMs).toBeLessThanOrEqual(1320);
          }
        }
      } else {
        break;
      }
    }
    expect(ctrl4p.isRoundOrMatchOver()).toBe(true);
    const settled4p = ctrl4p.getVisualState();
    expect(settled4p.rivals.every((r) => Boolean(r.lastActionShort) && r.blackjackLastActionTag !== null)).toBe(true);
  });

  it('5. Critic Sweep #2 Locks ([S10-CRITIC2-GP-01..04]): Insurance Save $0 hand pill parity, Blackjack Clear->0 unlocking $500 chip, venue-honest Velvet Club careerTierLabel & Gin Cards Out discardGraveyard + recentNotes', () => {
    // A) [S10-CRITIC2-GP-02] Clear resets currentBet to $0 (canDeal=false) -> tapping $500 sets currentBet=$500!
    const ctrlBj = new MultiGameController(
      {
        gameId: 'blackjack',
        variantId: 'vegas_s17',
        playerCount: 1,
        opponents: [],
        difficulty: 'club',
        targetMode: 'standard',
        worldId: 'velvet_club',
        deckId: 'royal_classic',
        jumboIndex: false,
        autoPond: false,
        seed: 10501,
      },
      'You',
    );
    ctrlBj.blackjackPlaceBet(0);
    const clearedVis = ctrlBj.getVisualState();
    expect(clearedVis.blackjackHud?.currentBet).toBe(0);
    expect(clearedVis.blackjackHud?.canDeal).toBe(false);
    expect(clearedVis.pokerBlackjackState?.seatBetChips?.south).toBe(0);

    ctrlBj.blackjackPlaceBet(500);
    const maxBetVis = ctrlBj.getVisualState();
    expect(maxBetVis.blackjackHud?.currentBet).toBe(500);
    expect(maxBetVis.blackjackHud?.canDeal).toBe(true);

    // B) [S10-CRITIC2-GP-01 & 04] Insurance Saved ($0 net) -> hand pill shows $0/push (NOT -$25) + Velvet Club venue title (NOT Aquarium Circuit)!
    ctrlBj.blackjackPlaceBet(25);
    const bjInt = (ctrlBj as unknown as { blackjackState: BlackjackState }).blackjackState;
    const insStack: Card[] = [
      makeCard('clubs', 5, 'in1'),
      makeCard('spades', 14, 'in-da'), // Dealer Ace upcard -> insurance_offer!
      makeCard('diamonds', 3, 'in2'),  // Hero total = 8
      makeCard('hearts', 13, 'in-dk'), // Dealer K hole -> Dealer BJ 21!
    ];
    for (let i = insStack.length - 1; i >= 0; i -= 1) bjInt.shoe.push(insStack[i]);
    ctrlBj.blackjackDeal(25);
    expect(ctrlBj.getVisualState().blackjackHud?.phase).toBe('insurance_offer');
    ctrlBj.blackjackInsurance(true);
    while (!ctrlBj.isRoundOrMatchOver()) ctrlBj.stepCpuTurn();
    const insSettled = ctrlBj.getVisualState();
    expect(insSettled.handOutcome?.headline).toBe('INSURANCE SAVED — $0 NET');
    expect(insSettled.blackjackHud?.playerHandTotals[0]?.netPayoutChips).toBe(0);
    expect(insSettled.blackjackHud?.playerHandTotals[0]?.outcome).toBe('push');
    expect(insSettled.handOutcome?.careerTierLabel).toBe('Velvet Club High-Roller');
    expect(insSettled.handOutcome?.careerTierLabel).not.toContain('Aquarium');

    // C) [S10-CRITIC2-GP-03] Gin Cards Out tracker populates discardGraveyard & recentNotes after discards!
    const ctrlGin = new MultiGameController(
      {
        gameId: 'gin_rummy',
        variantId: 'standard',
        playerCount: 2,
        opponents: ['vesper'],
        difficulty: 'club',
        targetMode: 'standard',
        worldId: 'pullman_express',
        deckId: 'royal_classic',
        jumboIndex: false,
        autoPond: false,
        seed: 10502,
      },
      'You',
    );
    const ginSt = (ctrlGin as unknown as { ginState: GinRummyState }).ginState;
    ginSt.activePlayerIndex = 0;
    ginSt.phase = 'drawing';
    ginSt.firstUpcardPhase = undefined;
    ctrlGin.handlePondClick();
    const cardToDrop = ctrlGin.getVisualState().humanHand[0]!.card.id;
    ctrlGin.handleHandCardClick(cardToDrop);
    const tracker = ctrlGin.getVisualState().tableTracker;
    expect(tracker?.discardGraveyard && tracker.discardGraveyard.length >= 2).toBe(true);
    expect(tracker?.recentNotes && tracker.recentNotes.length >= 1).toBe(true);
  });

  it('6. Critic Sweep #3 High-Roller 21+3 + $2,500 Bankroll & Auditor [BUG-S10A-06] Oklahoma Gin Turn-0 Telemetry Lock', () => {
    // A) Fresh High-Roller honors catalog.ts $2,500 default bankroll + 21+3 toggle
    const ctrlHrFresh = new MultiGameController(
      {
        gameId: 'blackjack',
        variantId: 'high_roller_6deck',
        playerCount: 2,
        opponents: ['vesper'],
        difficulty: 'club',
        targetMode: 'standard',
        worldId: 'aquarium_slate',
        deckId: 'royal_classic',
        jumboIndex: false,
        autoPond: false,
        seed: 10601,
      },
      'You',
    );
    const visFresh = ctrlHrFresh.getVisualState();
    expect(visFresh.blackjackHud?.bankroll).toBe(2500);
    expect(visFresh.blackjackHud?.minBet).toBe(25);
    expect(visFresh.blackjackHud?.maxBet).toBe(500);
    expect(visFresh.blackjackHud?.canPlaceSideBet).toBe(true);

    // B) Even on a tight $500 carried bankroll with max $500 staged bet or Clear -> $0, 21+3 stays present & playable
    const ctrlHrTight = new MultiGameController(
      {
        gameId: 'blackjack',
        variantId: 'high_roller_6deck',
        playerCount: 2,
        opponents: ['vesper'],
        difficulty: 'club',
        targetMode: 'quick',
        startingBankroll: 500,
        worldId: 'aquarium_slate',
        deckId: 'royal_classic',
        jumboIndex: false,
        autoPond: false,
        seed: 10602,
      },
      'You',
    );
    ctrlHrTight.blackjackPlaceBet(500);
    expect(ctrlHrTight.getVisualState().blackjackHud?.canPlaceSideBet).toBe(true);

    ctrlHrTight.blackjackPlaceBet(0);
    expect(ctrlHrTight.getVisualState().blackjackHud?.canPlaceSideBet).toBe(true);
    expect(ctrlHrTight.blackjackPlaceSideBet(25)).not.toBeNull();
    expect(ctrlHrTight.getVisualState().blackjackHud?.sideBet21Plus3Chips).toBe(25);
    ctrlHrTight.blackjackPlaceBet(50);
    expect(ctrlHrTight.blackjackDeal(50)).not.toBeNull();

    // C) [BUG-S10A-06] + Critic Alpha `step_52.png`: Oklahoma Gin (`variantId: 'oklahoma_gin'`) IGNORES stale
    // `houseRules.ginStraightOnly: true` so knockLimit ALWAYS derives from the upcard (2..10/J/Q/K -> value, Ace -> 0)!
    const ctrlOk = new MultiGameController(
      {
        gameId: 'gin_rummy',
        variantId: 'oklahoma_gin',
        playerCount: 2,
        opponents: ['vesper'],
        difficulty: 'club',
        targetMode: 'standard',
        worldId: 'pullman_express',
        deckId: 'royal_classic',
        jumboIndex: false,
        autoPond: false,
        houseRules: { ginStraightOnly: true },
        seed: 10603,
      },
      'You',
    );
    const okSt = (ctrlOk as unknown as { ginState: GinRummyState }).ginState;
    expect(okSt.config.mode).toBe('oklahoma');
    expect(okSt.config.straightGinOnly).toBe(false);
    const expectedNaturalLimit =
      okSt.openingUpcard.rank === 14 ? 0 : Math.min(10, okSt.openingUpcard.rank);
    expect(okSt.knockLimit).toBe(expectedNaturalLimit);
    // Force a deterministic 9♠ opening upcard -> knockLimit = 9, scoreMultiplier = 2 (2× Spades)
    okSt.discardPile = [{ id: '9-spades-ok', rank: 9, suit: 'spades' }];
    okSt.knockLimit = 9;
    okSt.scoreMultiplier = 2;
    const visOk9s = ctrlOk.getVisualState();
    expect(visOk9s.ginHud?.mode).toBe('oklahoma');
    expect(visOk9s.ginHud?.knockLimit).toBe(9);
    expect(visOk9s.ginHud?.isSpadeDouble).toBe(true);
    expect(visOk9s.ginHud?.scoreMultiplier).toBe(2);
    expect(visOk9s.scorepad.gameTitle).toBe('Oklahoma Gin');
    expect(visOk9s.scorepad.subtitle).toContain('Knock ≤ 9');
    expect(visOk9s.scorepad.subtitle).toContain('2×♠');

    // Force an Ace of Spades opening upcard -> knockLimit = 0 (GIN ONLY), scoreMultiplier = 2
    okSt.discardPile = [{ id: '14-spades-ok', rank: 14, suit: 'spades' }];
    okSt.knockLimit = 0;
    okSt.scoreMultiplier = 2;
    const visOkAs = ctrlOk.getVisualState();
    expect(visOkAs.ginHud?.knockLimit).toBe(0);
    expect(visOkAs.ginHud?.isSpadeDouble).toBe(true);
    expect(visOkAs.scorepad.subtitle).toContain('Gin Only (0 DW)');
    expect(visOkAs.scorepad.subtitle).toContain('2×♠');

    // D) [BUG-S10A-07] 2P Blackjack Dealer mascot NEVER collides with tablemate mascot across all 10 animals!
    const allMascots = [
      'mochi', 'barnaby', 'vesper', 'pip', 'aldous',
      'bramwell', 'rocco', 'clover', 'peacock', 'chameleon',
    ] as const;
    for (const m of allMascots) {
      const ctrl2p = new MultiGameController(
        {
          gameId: 'blackjack',
          variantId: 'vegas_3_2',
          playerCount: 2,
          opponents: [m],
          difficulty: 'club',
          targetMode: 'standard',
          worldId: 'velvet_club',
          deckId: 'royal_classic',
          jumboIndex: false,
          autoPond: false,
          seed: 10610,
        },
        'You',
      );
      const vis2p = ctrl2p.getVisualState();
      expect(vis2p.rivals.length).toBe(1);
      expect(vis2p.blackjackHud?.dealerMascotId).toBeTruthy();
      expect(vis2p.blackjackHud?.dealerMascotId).not.toBe(vis2p.rivals[0]!.mascotId);
    }
  });
});
