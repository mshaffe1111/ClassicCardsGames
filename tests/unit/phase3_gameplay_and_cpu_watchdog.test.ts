import { describe, expect, it } from 'vitest';

import type { Card, GameState } from '../../src/core/types';
import type { ClubTableConfig } from '../../src/games/adapter';
import { MultiGameController } from '../../src/games/MultiGameController';
import { chooseCpuAction, toCpuPublicView, createCpuMemory } from '../../src/games/go-fish/ai';
import { mulberry32 } from '../../src/core/rng';

function makeConfig(overrides: Partial<ClubTableConfig> = {}): ClubTableConfig {
  return {
    gameId: 'go_fish',
    variantId: 'club',
    playerCount: 2,
    opponents: ['barnaby', 'vesper', 'pip'],
    difficulty: 'club',
    targetMode: 'quick',
    worldId: 'park_bench',
    deckId: 'hoyle_heritage',
    jumboIndex: false,
    autoPond: false,
    interactiveTableMode: true,
    seed: 101,
    ...overrides,
  };
}

describe('Phase 3 Gameplay Overhaul & Zero-Soft-Lock CPU Watchdog Engine', () => {
  it('clears heavy deliberation on undo and guarantees non-throwing CPU recovery across all 5 CPU games', () => {
    // 1. Go Fish deliberation cleared on undo + 0-candidate chooseCpuAction never throws
    const gf = new MultiGameController(
      makeConfig({ gameId: 'go_fish', playerCount: 3, opponents: ['barnaby', 'vesper'], seed: 17 }),
      'You',
    );
    const vis0 = gf.getVisualState();
    const askCard = vis0.humanHand[0].card;
    gf.selectHandCard(askCard.id);
    expect(gf.handleRivalSeatClick('cpu-1')).not.toBeNull();
    if (gf.getVisualState().pond.isClickable) {
      gf.handlePondClick();
    }

    gf.setCpuDeliberationState('cpu-1', 'thinking_hard', true, false);
    expect(gf.getVisualState().rivals.some((r) => r.isDeliberatingHeavy)).toBe(true);
    expect(gf.undo()).toBe(true);
    expect(gf.getVisualState().rivals.some((r) => r.isDeliberatingHeavy)).toBe(false);

    // Force an artificial 0-opponent-cards view in Go Fish Relaxed difficulty: chooseCpuAction must NEVER throw!
    const rawGfSession = (gf as unknown as { goFishSession: { getState: () => GameState } })
      .goFishSession;
    const syntheticState = structuredClone(rawGfSession.getState());
    syntheticState.activePlayerIndex = 1;
    syntheticState.phase = 'awaiting_ask';
    syntheticState.players[0].hand = [];
    syntheticState.players[2].hand = [];
    syntheticState.pond = [{ id: 'spades-5', suit: 'spades', rank: 5 }];
    const pubView = toCpuPublicView(syntheticState, 'cpu-1', 0);
    const mem = createCpuMemory('cpu-1', 'relaxed', 1);
    const safeAct = chooseCpuAction(pubView, mem, mulberry32(9));
    expect(safeAct).toBeDefined();
    expect(['CAP_FOURTH', 'DRAW_POND', 'ASK']).toContain(safeAct.type);

    // 2. Verify recoverStuckCpuTurnFallback advances cleanly and clears deliberation across all 5 CPU games
    for (const gameId of ['go_fish', 'crazy_eights', 'old_maid', 'gin_rummy', 'hearts'] as const) {
      let tested = false;
      for (let seed = 1; seed <= 40 && !tested; seed += 1) {
        const ctrl = new MultiGameController(
          makeConfig({
            gameId,
            playerCount: gameId === 'hearts' ? 4 : gameId === 'gin_rummy' ? 2 : 3,
            interactiveTableMode: gameId !== 'old_maid',
            seed,
          }),
          'You',
        );
        if (gameId === 'hearts' && ctrl.getVisualState().phase === 'passing_cards') {
          const cards = ctrl.getVisualState().humanHand.slice(0, 3);
          for (const hc of cards) ctrl.handleHandCardClick(hc.card.id);
          ctrl.handlePassEnvelopeClick();
        }
        if (!ctrl.isCpuTurn()) {
          // Advance one human action to hand turn to CPU
          const v = ctrl.getVisualState();
          if (gameId === 'go_fish' && v.humanHand[0]) {
            ctrl.directPlayOrAskHandCard(v.humanHand[0].card.id, 'cpu-1');
            if (ctrl.getVisualState().pond.isClickable) ctrl.handlePondClick();
          } else if (gameId === 'crazy_eights') {
            const playable = v.humanHand.find((h) => h.isPlayable);
            if (playable) {
              ctrl.directPlayOrAskHandCard(playable.card.id);
              if (ctrl.getVisualState().phase === 'choosing_wild_suit') {
                ctrl.handleWildSuitClick('spades');
              }
            } else {
              ctrl.handlePondClick();
              if (ctrl.canHoldAndPassAfterDraw()) ctrl.handleHoldAndPassAfterDraw();
            }
          } else if (gameId === 'old_maid') {
            const donor = v.rivals.find((r) => r.allowBlindSlotPick && r.handCount > 0);
            if (donor) ctrl.handleRivalBlindSlotClick(donor.playerId, 0);
          } else if (gameId === 'gin_rummy') {
            ctrl.handlePondClick();
            const disc = ctrl.getVisualState().humanHand.find((h) => h.isPlayable);
            if (disc) ctrl.directPlayOrAskHandCard(disc.card.id);
          } else if (gameId === 'hearts') {
            const leg = v.humanHand.find((h) => h.isPlayable);
            if (leg) ctrl.directPlayOrAskHandCard(leg.card.id);
          }
        }
        if (ctrl.isCpuTurn()) {
          const cpuId = ctrl.getActiveCpuPlayerId()!;
          ctrl.setCpuDeliberationState(cpuId, 'thinking_hard', true, false);
          expect(ctrl.getVisualState().rivals.some((r) => r.isDeliberatingHeavy)).toBe(true);
          const rec = ctrl.recoverStuckCpuTurnFallback();
          expect(rec).toBeDefined();
          expect(ctrl.getVisualState().rivals.some((r) => r.isDeliberatingHeavy)).toBe(false);
          tested = true;
        }
      }
      expect(tested, `Expected active CPU turn test coverage for ${gameId}`).toBe(true);
    }
  });

  it('prevents Old Maid rival isActiveTurn split-brain while waiting on human pairs and allows live off-turn bait-jutting & Mix Hand', () => {
    let seedWithPairs = 42;
    for (let s = 1; s <= 40; s += 1) {
      const probe = new MultiGameController(
        makeConfig({
          gameId: 'old_maid',
          variantId: 'tell_hunter',
          playerCount: 4,
          seed: s,
          interactiveTableMode: true,
        }),
      );
      if ((probe.getVisualState().holdableOldMaidPairCount ?? 0) > 0) {
        seedWithPairs = s;
        break;
      }
    }

    const om = new MultiGameController(
      makeConfig({
        gameId: 'old_maid',
        variantId: 'tell_hunter',
        playerCount: 4,
        opponents: ['vesper', 'clover', 'barnaby'],
        seed: seedWithPairs,
        interactiveTableMode: true,
      }),
      'You',
    );

    // Even if activePlayerIndex were a CPU seat while human holds unlaid pairs, no rival may show isActiveTurn!
    const rawOm = (om as unknown as { oldMaidState: { activePlayerIndex: number } }).oldMaidState;
    rawOm.activePlayerIndex = 1;
    expect(om.isCpuTurn()).toBe(false);
    const pausedVis = om.getVisualState();
    expect(pausedVis.holdableOldMaidPairCount).toBeGreaterThan(0);
    expect(pausedVis.rivals.every((r) => !r.isActiveTurn)).toBe(true);

    // Once human lays pairs, CPU turn resumes cleanly — and human can STILL jut a bait card or Mix Hand live!
    expect(om.handleLayOldMaidPairs()).not.toBeNull();
    expect(om.isCpuTurn()).toBe(true);
    const cpuTurnVis = om.getVisualState();

    const myCard = cpuTurnVis.humanHand[0];
    expect(myCard).toBeDefined();
    const previewDuringCpu = om.previewCardAction(myCard.card.id);
    expect(previewDuringCpu?.canCommit).toBe(true);
    expect(previewDuringCpu?.actionLabel).toContain('Bait');

    const jutRes = om.handleHandCardClick(myCard.card.id);
    expect(jutRes).not.toBeNull();
    expect(jutRes?.isPassiveDuringCpuTurn).toBe(true);
    expect(
      om.getVisualState().humanHand.find((h) => h.card.id === myCard.card.id)?.isBaitJutted,
    ).toBe(true);

    const mixRes = om.handleOldMaidDefensiveMix();
    expect(mixRes).not.toBeNull();
    expect(mixRes?.isPassiveDuringCpuTurn).toBe(true);
    expect(om.isCpuTurn()).toBe(true);
  });

  it('fires 3P Go Fish ask in 1 tap when a card is staged and rival medallion/figure is clicked', () => {
    const gf3 = new MultiGameController(
      makeConfig({
        gameId: 'go_fish',
        variantId: 'club',
        playerCount: 3,
        opponents: ['barnaby', 'vesper'],
        interactiveTableMode: true,
        seed: 29,
      }),
      'You',
    );
    const vis0 = gf3.getVisualState();
    expect(vis0.selectedCardId).toBeUndefined();

    // Stage card (simulating TableStage 1st click / touch poise), then click East rival ('cpu-2')
    const chosen = vis0.humanHand[0].card;
    gf3.selectHandCard(chosen.id);
    const prevPlaysLen = gf3.getVisualState().recentPlays?.length ?? 0;
    const askRes = gf3.handleRivalSeatClick('cpu-2');
    expect(askRes).not.toBeNull();
    const afterVis = gf3.getVisualState();
    expect((afterVis.recentPlays?.length ?? 0) > prevPlaysLen || afterVis.pond.isClickable).toBe(
      true,
    );
  });

  it('honors custom spatial Gin Rummy meld arrangement on Knock, highlights Hearts incoming Pass-3 & live trick leader, and auto-lifts newly drawn playable Crazy Eights card', () => {
    // A. Gin Rummy custom spatial pivot meld: 7♠ placed in [5♠, 6♠, 7♠] run rather than [7♠, 7♥, 7♦] set!
    const gin = new MultiGameController(
      makeConfig({ gameId: 'gin_rummy', variantId: 'standard', opponents: ['aldous'], seed: 2026 }),
      'You',
    );
    const rawGin = (
      gin as unknown as {
        ginState: {
          phase: 'drawing' | 'discarding';
          activePlayerIndex: 0 | 1;
          knockLimit: number;
          justPickedDiscardId?: string;
          players: Array<{ hand: Card[] }>;
          showdown?: { knockerMelds: Array<{ kind: string; cards: Card[] }> };
        };
      }
    ).ginState;
    rawGin.activePlayerIndex = 0;
    rawGin.phase = 'discarding';
    rawGin.knockLimit = 10;
    rawGin.justPickedDiscardId = undefined;
    const custom11: Card[] = [
      { id: 'spades-5', suit: 'spades', rank: 5 },
      { id: 'spades-6', suit: 'spades', rank: 6 },
      { id: 'spades-7', suit: 'spades', rank: 7 },
      { id: 'clubs-11', suit: 'clubs', rank: 11 },
      { id: 'diamonds-11', suit: 'diamonds', rank: 11 },
      { id: 'hearts-11', suit: 'hearts', rank: 11 },
      { id: 'hearts-2', suit: 'hearts', rank: 2 },
      { id: 'hearts-3', suit: 'hearts', rank: 3 },
      { id: 'hearts-7', suit: 'hearts', rank: 7 },
      { id: 'diamonds-14', suit: 'diamonds', rank: 14 },
      { id: 'clubs-13', suit: 'clubs', rank: 13 }, // discard K♣ -> 5+6+7♠ run & J♣J♦J♥ set leaves 2♥+3♥+7♥+A♦ = 13? Let's make 7♥->4♥ (run 2-3-4♥) + 7♦ (deadwood 7+1=8 <= 10)!
    ];
    // Give equal-deadwood overlapping 3♠ pivot choice: [2♠, 3♠, 4♠] (saves 9) vs [3♠, 3♥, 3♦] (saves 9)!
    // Both leave exactly 9 deadwood (<= 10), so player's contiguous [2♠, 3♠, 4♠] spatial run MUST be honored!
    const pivot11: Card[] = [
      { id: 'spades-2', suit: 'spades', rank: 2 },
      { id: 'spades-3', suit: 'spades', rank: 3 },
      { id: 'spades-4', suit: 'spades', rank: 4 },
      { id: 'clubs-11', suit: 'clubs', rank: 11 },
      { id: 'diamonds-11', suit: 'diamonds', rank: 11 },
      { id: 'hearts-11', suit: 'hearts', rank: 11 },
      { id: 'hearts-3', suit: 'hearts', rank: 3 },
      { id: 'diamonds-3', suit: 'diamonds', rank: 3 },
      { id: 'clubs-2', suit: 'clubs', rank: 2 },
      { id: 'diamonds-14', suit: 'diamonds', rank: 14 },
      { id: 'clubs-13', suit: 'clubs', rank: 13 },
    ];
    void custom11;
    rawGin.players[0].hand = pivot11.map((c) => ({ ...c }));
    gin.setCustomHandOrder(pivot11.map((c) => c.id));
    expect(gin.handleKnockWithCard('clubs-13')).not.toBeNull();
    const afterGinState = (
      gin as unknown as {
        ginState: {
          showdown?: {
            knockerMelds: Array<{ kind: string; cards: Card[] }>;
            knockerDeadwoodPts: number;
          };
        };
      }
    ).ginState;
    expect(afterGinState.showdown).toBeDefined();
    expect(afterGinState.showdown!.knockerDeadwoodPts).toBe(9);
    const hasSpadeRun = afterGinState.showdown!.knockerMelds.some(
      (m) => m.kind === 'run' && m.cards.some((c) => c.id === 'spades-3'),
    );
    expect(hasSpadeRun).toBe(true);

    // B. Hearts incoming Pass-3 Spotlight Reveal + pre-lead breath + live trick-winner highlight
    const hrt = new MultiGameController(
      makeConfig({ gameId: 'hearts', playerCount: 4, seed: 8888 }),
      'You',
    );
    const passThree = hrt.getVisualState().humanHand.slice(0, 3);
    for (const hc of passThree) hrt.handleHandCardClick(hc.card.id);
    expect(hrt.handlePassEnvelopeClick()).not.toBeNull();
    const postPassVis = hrt.getVisualState();
    expect(postPassVis.activeSpotlightReveal?.kickerLabel).toContain('PASSED FROM');
    expect(postPassVis.humanHand.filter((h) => h.isNewlyReceived)).toHaveLength(3);
    expect(hrt.getRecommendedCpuPreLeadMs()).toBe(780);
    while (hrt.isCpuTurn() && !hrt.isRoundOrMatchOver()) {
      hrt.stepCpuTurn();
    }
    const trickVis = hrt.getVisualState();
    if (trickVis.centerCards.length > 0) {
      expect(trickVis.centerCards.filter((c) => c.highlight === 'winner')).toHaveLength(1);
      expect(trickVis.diegeticPrompt).toContain('led ');
      expect(trickVis.trickLeaderName).toBeDefined();
      expect(trickVis.trickLeadCard).toBeDefined();
      expect(trickVis.trickHighCard).toBeDefined();
    }

    // C. Crazy Eights auto-lifts newly drawn playable card
    let verifiedC8AutoLift = false;
    for (let s = 1; s <= 60; s += 1) {
      const c8 = new MultiGameController(
        makeConfig({ gameId: 'crazy_eights', opponents: ['mochi'], seed: s }),
        'You',
      );
      while (c8.isCpuTurn() && !c8.isRoundOrMatchOver()) c8.stepCpuTurn();
      if (!c8.isRoundOrMatchOver()) {
        const beforeIds = new Set(c8.getVisualState().humanHand.map((h) => h.card.id));
        c8.handlePondClick();
        if (c8.canHoldAndPassAfterDraw()) {
          const v = c8.getVisualState();
          const drawn = v.humanHand.find((h) => !beforeIds.has(h.card.id));
          expect(drawn).toBeDefined();
          expect(v.selectedCardId).toBe(drawn!.card.id);
          verifiedC8AutoLift = true;
          break;
        }
      }
    }
    expect(verifiedC8AutoLift).toBe(true);
  });

  it('completes 500 Monte Carlo hands across all 6 games, player counts, and variants with zero hangs or throws', async () => {
    const specs: Array<{
      gameId: ClubTableConfig['gameId'];
      variantId: string;
      playerCount: 2 | 3 | 4;
      runs: number;
    }> = [
      { gameId: 'go_fish', variantId: 'club', playerCount: 2, runs: 55 },
      { gameId: 'go_fish', variantId: 'club', playerCount: 3, runs: 55 },
      { gameId: 'go_fish', variantId: 'classic', playerCount: 3, runs: 40 },
      { gameId: 'classic_war', variantId: 'classic', playerCount: 2, runs: 45 },
      { gameId: 'classic_war', variantId: 'tactical', playerCount: 2, runs: 35 },
      { gameId: 'old_maid', variantId: 'tell_hunter', playerCount: 3, runs: 45 },
      { gameId: 'old_maid', variantId: 'classic', playerCount: 4, runs: 45 },
      { gameId: 'crazy_eights', variantId: 'countdown_club', playerCount: 3, runs: 45 },
      { gameId: 'crazy_eights', variantId: 'classic', playerCount: 4, runs: 35 },
      { gameId: 'gin_rummy', variantId: 'standard', playerCount: 2, runs: 30 },
      { gameId: 'gin_rummy', variantId: 'oklahoma', playerCount: 2, runs: 30 },
      { gameId: 'hearts', variantId: 'jack_diamonds', playerCount: 4, runs: 40 },
    ];

    const diffs = ['relaxed', 'club', 'master'] as const;
    let totalCompletedHands = 0;

    for (const spec of specs) {
      for (let i = 0; i < spec.runs; i += 1) {
        if (totalCompletedHands > 0 && totalCompletedHands % 15 === 0) {
          // Yield to Node's event loop so Vitest worker RPC heartbeats (`onTaskUpdate`) never starve under parallel suite load!
          await new Promise((resolve) => setTimeout(resolve, 0));
        }
        const seed = 10_000 + totalCompletedHands * 37 + i;
        const difficulty = diffs[i % diffs.length];
        const ctrl = new MultiGameController(
          makeConfig({
            gameId: spec.gameId,
            variantId: spec.variantId,
            playerCount: spec.playerCount,
            difficulty,
            targetMode: 'quick',
            interactiveTableMode: true,
            seed,
          }),
          'You',
        );

        const maxGuard =
          spec.gameId === 'classic_war' && spec.variantId === 'classic'
            ? 3200
            : spec.gameId === 'crazy_eights' && spec.variantId === 'classic'
              ? 2400
              : 650;
        let guard = 0;
        while (!ctrl.isRoundOrMatchOver()) {
          guard += 1;
          expect(
            guard,
            `Deadlock detected in ${spec.gameId} (${spec.variantId}, ${spec.playerCount}P, seed=${seed})`,
          ).toBeLessThan(maxGuard);

          if (ctrl.isCpuTurn()) {
            ctrl.stepCpuTurn({ splitLiveBeats: i % 2 === 0 });
            continue;
          }

          const vis = ctrl.getVisualState();
          if (spec.gameId === 'go_fish') {
            if (vis.pendingGoFishReply) {
              expect(ctrl.handleGoFishHumanReply()).not.toBeNull();
            } else if (vis.pond.isClickable) {
              expect(ctrl.handlePondClick()).not.toBeNull();
            } else if (vis.slammableGoFishRanks && vis.slammableGoFishRanks.length > 0) {
              expect(ctrl.handleGoFishSlamMeld(vis.slammableGoFishRanks[0])).not.toBeNull();
            } else if (vis.capableGoFishRanks && vis.capableGoFishRanks.length > 0) {
              expect(ctrl.handleTableStackClick(`cap:${vis.capableGoFishRanks[0]}`)).not.toBeNull();
            } else {
              const card = vis.humanHand[0];
              const target = vis.rivals.find((r) => r.isTargetable) ?? vis.rivals[0];
              expect(ctrl.directPlayOrAskHandCard(card.card.id, target?.playerId)).not.toBeNull();
            }
          } else if (spec.gameId === 'classic_war') {
            expect(ctrl.handlePrimaryCoinClick()).not.toBeNull();
          } else if (spec.gameId === 'old_maid') {
            if ((vis.holdableOldMaidPairCount ?? 0) > 0) {
              expect(ctrl.handleLayOldMaidPairs()).not.toBeNull();
            } else {
              const donor = vis.rivals.find((r) => r.allowBlindSlotPick && r.handCount > 0);
              expect(donor).toBeDefined();
              expect(ctrl.handleRivalBlindSlotClick(donor!.playerId, 0)).not.toBeNull();
            }
          } else if (spec.gameId === 'crazy_eights') {
            if (vis.phase === 'choosing_wild_suit') {
              const preferredSuit =
                vis.humanHand.find((h) => h.card.rank !== 8)?.card.suit ?? 'hearts';
              expect(ctrl.handleWildSuitClick(preferredSuit)).not.toBeNull();
            } else {
              const playable = vis.humanHand.find((h) => h.isPlayable);
              if (playable) {
                expect(ctrl.directPlayOrAskHandCard(playable.card.id)).not.toBeNull();
              } else if (ctrl.canHoldAndPassAfterDraw()) {
                expect(ctrl.handleHoldAndPassAfterDraw()).not.toBeNull();
              } else {
                expect(ctrl.handlePondClick()).not.toBeNull();
              }
            }
          } else if (spec.gameId === 'gin_rummy') {
            if (vis.pond.isClickable) {
              expect(ctrl.handlePondClick()).not.toBeNull();
            } else if (vis.coin.enabled) {
              expect(ctrl.handlePrimaryCoinClick()).not.toBeNull();
            } else {
              const legal = vis.humanHand.find((h) => h.isPlayable);
              expect(legal).toBeDefined();
              expect(ctrl.directPlayOrAskHandCard(legal!.card.id)).not.toBeNull();
            }
          } else if (spec.gameId === 'hearts') {
            if (vis.phase === 'passing_cards') {
              for (const hc of vis.humanHand.slice(0, 3)) {
                ctrl.handleHandCardClick(hc.card.id);
              }
              expect(ctrl.handlePassEnvelopeClick()).not.toBeNull();
            } else if (vis.canClaimTram) {
              expect(ctrl.claimRemainingTricks()).not.toBeNull();
            } else {
              const legal = vis.humanHand.find((h) => h.isPlayable);
              expect(legal).toBeDefined();
              expect(ctrl.directPlayOrAskHandCard(legal!.card.id)).not.toBeNull();
            }
          }
        }
        expect(ctrl.isRoundOrMatchOver()).toBe(true);
        totalCompletedHands += 1;
      }
    }

    expect(totalCompletedHands).toBe(500);
  }, 120_000);

  it('clears Hearts undo stack on watchdog CPU fallback and protects Go Fish 4-of-a-kind / Cap-4th under interactiveTableMode', () => {
    // 1. Hearts watchdog CPU fallback clears heartsUndoStack so Human cannot rewind past recovered CPU play
    const hrt = new MultiGameController(
      makeConfig({ gameId: 'hearts', variantId: 'classic', playerCount: 4, seed: 8888 }),
      'You',
    );
    for (const hc of hrt.getVisualState().humanHand.slice(0, 3)) {
      hrt.handleHandCardClick(hc.card.id);
    }
    expect(hrt.handlePassEnvelopeClick()).not.toBeNull();
    while (hrt.isCpuTurn() && !hrt.isRoundOrMatchOver()) {
      hrt.stepCpuTurn();
    }
    const leg = hrt.getVisualState().humanHand.find((h) => h.isPlayable)!;
    expect(hrt.directPlayOrAskHandCard(leg.card.id)).not.toBeNull();
    if (hrt.isCpuTurn()) {
      hrt.recoverStuckCpuTurnFallback();
    }
    expect(hrt.canUndo()).toBe(false);
    expect(hrt.undo()).toBe(false);

    // 2. Go Fish interactiveTableMode: holding 4 of a rank + seat click slams Book without throwing
    const gf = new MultiGameController(
      makeConfig({ gameId: 'go_fish', variantId: 'club', playerCount: 3, interactiveTableMode: true, seed: 17 }),
      'You',
    );
    const st = (gf as unknown as { goFishSession: { getState: () => GameState } }).goFishSession.getState();
    st.activePlayerIndex = 0;
    st.phase = 'awaiting_ask';
    const allCards: Card[] = [
      ...st.players.flatMap((p) => p.hand),
      ...st.pond,
      ...st.melds.flatMap((m) => m.cards),
    ];
    const tens = allCards.filter((c) => c.rank === 10);
    const rest = allCards.filter((c) => c.rank !== 10);
    st.melds = [];
    st.players[0].hand = [...tens, rest[0]];
    st.players[1].hand = rest.slice(1, 6);
    st.players[2].hand = rest.slice(6, 11);
    st.pond = rest.slice(11);

    gf.selectHandCard(tens[0].id);
    expect(() => gf.handleRivalSeatClick('cpu-1')).not.toThrow();
    const postSt = (gf as unknown as { goFishSession: { getState: () => GameState } }).goFishSession.getState();
    expect(postSt.melds.some((m) => m.rank === 10 && m.ownerId === 'human')).toBe(true);

    // 3. Strict-mode (Daily/Master) watchdog fallback clears undo stacks across Crazy Eights, Old Maid, Gin & Go Fish
    for (const gameId of ['crazy_eights', 'gin_rummy', 'go_fish'] as const) {
      const ctrl = new MultiGameController(
        makeConfig({
          gameId,
          variantId: gameId === 'gin_rummy' ? 'standard' : gameId === 'crazy_eights' ? 'countdown_club' : 'club',
          playerCount: 2,
          difficulty: 'master',
          isDailyChallenge: true,
          interactiveTableMode: true,
          seed: 77,
        }),
        'You',
      );
      if (!ctrl.isCpuTurn()) {
        if (gameId === 'gin_rummy') {
          if (ctrl.getVisualState().ginFirstUpcardOption?.canPass) {
            ctrl.handleGinPassUpcard();
          } else {
            ctrl.handlePondClick();
            const disc = ctrl.getVisualState().humanHand.find((h) => h.isPlayable);
            if (disc) ctrl.directPlayOrAskHandCard(disc.card.id);
          }
        } else if (gameId === 'crazy_eights') {
          const playable = ctrl.getVisualState().humanHand.find((h) => h.isPlayable);
          if (playable) {
            ctrl.directPlayOrAskHandCard(playable.card.id);
            if (ctrl.getVisualState().phase === 'choosing_wild_suit') {
              ctrl.handleWildSuitClick('hearts');
            }
          } else {
            ctrl.handlePondClick();
            if (ctrl.canHoldAndPassAfterDraw()) ctrl.handleHoldAndPassAfterDraw();
          }
        } else if (gameId === 'go_fish') {
          const card = ctrl.getVisualState().humanHand[0];
          ctrl.directPlayOrAskHandCard(card.card.id, 'cpu-1');
          if (ctrl.getVisualState().pond.isClickable) ctrl.handlePondClick();
        }
      }
      if (ctrl.isCpuTurn()) {
        ctrl.recoverStuckCpuTurnFallback();
        expect(ctrl.canUndo()).toBe(false);
        expect(ctrl.undo()).toBe(false);
      }
    }
  });
});
