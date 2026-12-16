import { describe, expect, it, vi } from 'vitest';
import type { Card, Rank, Suit } from '../../src/core/types';
import {
  resolveSeatCompass,
  type ClubTableConfig,
  type HandSortMode,
  type VisualHandCard,
} from '../../src/games/adapter';
import { computeWarHint, createInitialWarState, type WarState } from '../../src/games/classic-war';
import type { CrazyEightsState } from '../../src/games/crazy-eights';
import {
  MultiGameController,
} from '../../src/games/MultiGameController';
import {
  assertHeartsCardConservation52,
  canClaimRemainingHeartsTricks,
  claimRemainingHeartsTricks,
  computeHeartsHint,
  createInitialHeartsState,
  explainIllegalHeartsCard,
} from '../../src/games/hearts';

function card(suit: Suit, rank: Rank): Card {
  return { id: `${suit}-${rank}`, suit, rank };
}

function baseConfig(overrides: Partial<ClubTableConfig>): ClubTableConfig {
  return {
    gameId: 'go_fish',
    variantId: 'club',
    playerCount: 2,
    opponents: ['vesper', 'barnaby', 'pip'],
    difficulty: 'club',
    targetMode: 'quick',
    worldId: 'park_bench',
    deckId: 'hoyle_heritage',
    jumboIndex: true,
    autoPond: true,
    seed: 12345,
    ...overrides,
  };
}

describe('Wave 1 — Gameplay Pacing, Explicit Rule Feedback, Hand Sort, TRAM & Structured Coaching', () => {
  it('1. Zero Silent Dead Taps: records explicit rule rejections across all 6 games and never scrambles Old Maid hand on accidental tap', () => {
    // --- A. OLD MAID: tapping own hand card rejects explicitly instead of scrambling player's hand ---
    const om = new MultiGameController(
      baseConfig({
        gameId: 'old_maid',
        variantId: 'tell_hunter',
        playerCount: 3,
        opponents: ['vesper', 'clover'],
        seed: 42,
      }),
      'You',
    );
    while (om.isCpuTurn() && !om.isRoundOrMatchOver()) {
      om.stepCpuTurn();
    }
    const omVisBefore = om.getVisualState();
    const orderBefore = omVisBefore.humanHand.map((h) => h.card.id);
    expect(orderBefore.length).toBeGreaterThan(0);

    const ownTapRes = om.handleHandCardClick(orderBefore[0]);
    expect(ownTapRes).toBeNull();
    // Order must NOT be scrambled!
    expect(om.getVisualState().humanHand.map((h) => h.card.id)).toEqual(orderBefore);
    const omRej = om.getLastRejection();
    expect(omRej).toBeDefined();
    expect(omRej!.cardId).toBe(orderBefore[0]);
    expect(omRej!.reason).toMatch(/Tap a card in .+'s fan to draw!/);
    expect(om.getVisualState().lastRejection?.reason).toBe(omRej!.reason);

    // Tapping Pond or non-donor rival in Old Maid also explains the rule clearly
    expect(om.handlePondClick()).toBeNull();
    expect(om.getLastRejection()?.reason).toContain('No draw deck in Old Maid');

    const nonDonor = omVisBefore.rivals.find((r) => !r.allowBlindSlotPick);
    if (nonDonor) {
      expect(om.handleRivalBlindSlotClick(nonDonor.playerId, 0)).toBeNull();
      expect(om.getLastRejection()?.reason).toMatch(/fan to draw!/);
    }

    // Valid blind slot pick on active donor clears lastRejection!
    const donor = omVisBefore.rivals.find((r) => r.allowBlindSlotPick)!;
    expect(om.handleRivalBlindSlotClick(donor.playerId, 0)).not.toBeNull();
    expect(om.getLastRejection()).toBeUndefined();
    expect(om.getVisualState().lastRejection).toBeUndefined();

    // --- B. GIN RUMMY: tapping hand before drawing, tapping Stock after drawing, and same-turn discard ban ---
    let gin = new MultiGameController(
      baseConfig({ gameId: 'gin_rummy', variantId: 'standard', opponents: ['pip'], seed: 1 }),
      'You',
    );
    while (gin.isCpuTurn() && !gin.isRoundOrMatchOver()) {
      gin.stepCpuTurn();
    }
    const ginCard0 = gin.getVisualState().humanHand[0].clickKey;
    expect(gin.handleHandCardClick(ginCard0)).toBeNull();
    expect(gin.getLastRejection()?.reason).toBe('Draw from Stock or Discard pile first!');
    expect(gin.getLastRejection()?.cardId).toBe(ginCard0);

    // Pick up top discard card, then attempt to immediately re-discard that exact card!
    const topDiscard = gin.getVisualState().centerCards[gin.getVisualState().centerCards.length - 1];
    expect(gin.handleCenterCardClick('gin_draw_discard')).not.toBeNull();
    expect(gin.getLastRejection()).toBeUndefined();

    // Tapping Stock while already holding 11 cards rejects clearly
    expect(gin.handlePondClick()).toBeNull();
    expect(gin.getLastRejection()?.reason).toContain('already drew');

    // Tapping the exact card just drawn from Discard rejects clearly
    expect(gin.handleHandCardClick(topDiscard.card.id)).toBeNull();
    expect(gin.getLastRejection()?.cardId).toBe(topDiscard.card.id);
    expect(gin.getLastRejection()?.reason).toContain('Cannot discard');

    // --- C. CRAZY EIGHTS: unplayable card tap & choosing_wild_suit tap ---
    let c8: MultiGameController | null = null;
    for (let s = 1; s <= 40; s += 1) {
      const cand = new MultiGameController(
        baseConfig({
          gameId: 'crazy_eights',
          variantId: 'countdown_club',
          playerCount: 2,
          opponents: ['rocco'],
          seed: s,
        }),
        'You',
      );
      if (cand.isCpuTurn()) continue;
      const hand = cand.getVisualState().humanHand;
      if (hand.some((h) => !h.isPlayable) && hand.some((h) => h.card.rank === 8)) {
        c8 = cand;
        break;
      }
    }
    expect(c8).not.toBeNull();
    const unplayableC8 = c8!.getVisualState().humanHand.find((h) => !h.isPlayable)!;
    expect(c8!.handleHandCardClick(unplayableC8.clickKey)).toBeNull();
    expect(c8!.getLastRejection()?.cardId).toBe(unplayableC8.card.id);
    expect(c8!.getLastRejection()?.reason).toMatch(/Play a card matching .+ or .+, or a wild 8!/);

    // Play the 8 -> choosing_wild_suit -> tapping hand card or Stock rejects with Suit-Compass prompt
    const wild8 = c8!.getVisualState().humanHand.find((h) => h.card.rank === 8)!;
    expect(c8!.handleHandCardClick(wild8.clickKey)).not.toBeNull();
    expect(c8!.getVisualState().phase).toBe('choosing_wild_suit');
    expect(c8!.handlePondClick()).toBeNull();
    expect(c8!.getLastRejection()?.reason).toContain('Brass Suit-Compass');

    // --- D. GO FISH: pond tap during awaiting_ask & hand tap during awaiting_pond_tap ---
    const gf = new MultiGameController(
      baseConfig({ gameId: 'go_fish', variantId: 'club', autoPond: false, seed: 19 }),
      'You',
    );
    expect(gf.handlePondClick()).toBeNull();
    expect(gf.getLastRejection()?.reason).toContain('Ask a rival');

    // --- E. HEARTS: exact rule explanations for 2♣ opening, follow-suit, Hearts locked, and Trick-1 point cards ---
    const hSt = createInitialHeartsState(
      {
        mode: 'classic',
        opponents: ['barnaby', 'vesper', 'pip'],
        difficulty: 'club',
        targetMode: 'standard',
        seed: 77,
      },
      'You',
    );
    hSt.phase = 'playing';
    hSt.activePlayerIndex = 0;

    // 1) Must lead 2♣ on Trick 1
    hSt.trickNumber = 1;
    hSt.currentTrick = [];
    hSt.players[0].hand = [card('clubs', 2), card('diamonds', 9)];
    expect(explainIllegalHeartsCard(hSt, 0, 'diamonds-9')).toBe(
      'Must lead the Two of Clubs (2♣) to open Trick 1!',
    );

    // 2) Must follow Clubs (♣)!
    hSt.trickNumber = 2;
    hSt.currentTrick = [{ playerId: 'cpu-1', seatIndex: 1, card: card('clubs', 10) }];
    hSt.players[0].hand = [card('clubs', 4), card('spades', 12)];
    expect(explainIllegalHeartsCard(hSt, 0, 'spades-12')).toBe('Must follow Clubs (♣)!');

    // 3) Cannot lead Hearts until Hearts are broken!
    hSt.currentTrick = [];
    hSt.heartsBroken = false;
    hSt.players[0].hand = [card('hearts', 8), card('diamonds', 5)];
    expect(explainIllegalHeartsCard(hSt, 0, 'hearts-8')).toBe(
      'Cannot lead Hearts until Hearts are broken!',
    );

    // 4) Cannot drop point cards on Trick 1!
    hSt.trickNumber = 1;
    hSt.currentTrick = [{ playerId: 'cpu-1', seatIndex: 1, card: card('clubs', 2) }];
    hSt.players[0].hand = [card('spades', 12), card('hearts', 14), card('diamonds', 6)];
    expect(explainIllegalHeartsCard(hSt, 0, 'spades-12')).toBe(
      'Cannot drop point cards on Trick 1!',
    );
    expect(explainIllegalHeartsCard(hSt, 0, 'hearts-14')).toBe(
      'Cannot drop point cards on Trick 1!',
    );
  });

  it('2. Hand Sorting: cycles melds -> rank -> suit cleanly across Gin Rummy, Hearts, Crazy Eights & Go Fish while preserving hints', () => {
    // Gin Rummy starts in 'melds'
    const gin = new MultiGameController(
      baseConfig({ gameId: 'gin_rummy', variantId: 'standard', opponents: ['pip'], seed: 2026 }),
      'You',
    );
    while (gin.isCpuTurn()) gin.stepCpuTurn();
    expect(gin.getHandSortMode()).toBe('melds');
    expect(gin.getVisualState().handSortMode).toBe('melds');

    // Pass Turn-1 opening upcard if in firstUpcardPhase, then draw from Stock to enter discarding phase
    if (gin.getVisualState().ginFirstUpcardOption?.canPass) {
      gin.handleGinPassUpcard();
      while (gin.isCpuTurn() && !gin.isRoundOrMatchOver()) gin.stepCpuTurn();
    }
    gin.handlePondClick(); // draw from Stock -> enter discarding phase so a card in hand is hinted
    const hint = gin.requestStructuredHint();
    expect(hint.highlightCardId).toBeDefined();

    expect(gin.cycleHandSort()).toBe('rank');
    const rankHand = gin.getVisualState().humanHand;
    const ginOrd = (r: Rank) => (r === 14 ? 1 : r);
    for (let i = 1; i < rankHand.length; i += 1) {
      expect(ginOrd(rankHand[i].card.rank)).toBeGreaterThanOrEqual(
        ginOrd(rankHand[i - 1].card.rank),
      );
    }
    expect(rankHand.some((h) => h.card.id === hint.highlightCardId && h.isHinted)).toBe(true);

    expect(gin.cycleHandSort()).toBe('suit');
    const suitOrder: Record<Suit, number> = { clubs: 0, diamonds: 1, spades: 2, hearts: 3 };
    const suitHand = gin.getVisualState().humanHand;
    for (let i = 1; i < suitHand.length; i += 1) {
      const prevS = suitOrder[suitHand[i - 1].card.suit];
      const curS = suitOrder[suitHand[i].card.suit];
      expect(curS).toBeGreaterThanOrEqual(prevS);
    }

    expect(gin.cycleHandSort()).toBe('melds');

    // Hearts starts in 'suit', restricts available sort modes strictly to 'suit' and 'rank' (no 'melds'!),
    // and safely clamps any saved 'melds' preference back to 'suit'
    const hrt = new MultiGameController(
      baseConfig({ gameId: 'hearts', playerCount: 4, seed: 8888 }),
      'You',
    );
    expect(hrt.getHandSortMode()).toBe('suit');
    expect(hrt.getAvailableHandSortModes()).toEqual(['suit', 'rank']);
    expect(hrt.getVisualState().availableHandSortModes).toEqual(['suit', 'rank']);
    expect(hrt.cycleHandSort()).toBe('rank');
    const hrtRank = hrt.getVisualState().humanHand;
    for (let i = 1; i < hrtRank.length; i += 1) {
      expect(hrtRank[i].card.rank).toBeGreaterThanOrEqual(hrtRank[i - 1].card.rank);
    }
    expect(hrt.cycleHandSort()).toBe('suit');
    expect(hrt.setHandSortMode('melds')).toBe('suit');
    const hrtClamped = hrt.getVisualState().humanHand;
    expect(hrtClamped).toHaveLength(13);

    // Go Fish 'melds' puts multi-card pairs/trios ahead of singletons
    const gf = new MultiGameController(
      baseConfig({ gameId: 'go_fish', variantId: 'club', seed: 42 }),
      'You',
    );
    gf.setHandSortMode('melds');
    const gfMelds = gf.getVisualState().humanHand;
    for (let i = 1; i < gfMelds.length; i += 1) {
      expect(gfMelds[i].groupSize).toBeLessThanOrEqual(gfMelds[i - 1].groupSize);
    }
  });

  it('3. Hearts 1-Tap TRAM (Claim Remaining Tricks): proves mathematical master soundness, zero-peeking invariance, conservation, and undo', () => {
    const st = createInitialHeartsState(
      {
        mode: 'jack_diamonds',
        opponents: ['aldous', 'bramwell', 'mochi'],
        difficulty: 'master',
        targetMode: 'standard',
        seed: 5150,
      },
      'You',
    );
    const fullDeck = st.players.flatMap((p) => p.hand);
    const pick = (id: string) => fullDeck.find((c) => c.id === id)!;

    // Adversarial Trap 1 (Duck-and-Overtake + Zero-Peeking Invariance):
    // Human holds {A♠, 10♠} (2 cards); unseen spades are {K♠, 2♠} across 2-card opponent hands.
    // Even if K♠ and 2♠ are secretly split 1-1 across West & East, TRAM MUST return false so it NEVER leaks opponent splits!
    const trap11 = structuredClone(st);
    trap11.phase = 'playing';
    trap11.trickNumber = 12;
    trap11.activePlayerIndex = 0;
    trap11.leadPlayerIndex = 0;
    trap11.currentTrick = [];
    trap11.heartsBroken = true;
    const tUsed1 = ['spades-14', 'spades-10', 'spades-13', 'clubs-3', 'spades-2', 'clubs-4', 'diamonds-3', 'diamonds-4'];
    trap11.players[0].hand = [pick('spades-14'), pick('spades-10')];
    trap11.players[1].hand = [pick('spades-13'), pick('clubs-3')]; // 1-1 spade split
    trap11.players[2].hand = [pick('spades-2'), pick('clubs-4')];
    trap11.players[3].hand = [pick('diamonds-3'), pick('diamonds-4')];
    trap11.players[0].capturedCards = fullDeck.filter((c) => !tUsed1.includes(c.id));
    trap11.players[1].capturedCards = [];
    trap11.players[2].capturedCards = [];
    trap11.players[3].capturedCards = [];
    assertHeartsCardConservation52(trap11);

    const trap20 = structuredClone(trap11);
    // Move spades-2 into West so West holds {K♠, 2♠} (2-0 spade split)
    trap20.players[1].hand = [pick('spades-13'), pick('spades-2')];
    trap20.players[2].hand = [pick('clubs-3'), pick('clubs-4')];
    assertHeartsCardConservation52(trap20);

    expect(canClaimRemainingHeartsTricks(trap11, 0)).toBe(false);
    expect(canClaimRemainingHeartsTricks(trap20, 0)).toBe(false);

    // Positive Proof 1 (Single-unseen-card squeeze):
    // Human holds {A♠, 4♠}; ONLY ONE unseen spade (K♠) remains anywhere -> A♠ forces K♠ out, making 4♠ an automatic winner!
    const squeeze = structuredClone(trap11);
    const sqUsed = ['spades-14', 'spades-4', 'spades-13', 'clubs-3', 'diamonds-2', 'clubs-4', 'diamonds-3', 'diamonds-4'];
    squeeze.players[0].hand = [pick('spades-14'), pick('spades-4')];
    squeeze.players[1].hand = [pick('spades-13'), pick('clubs-3')];
    squeeze.players[2].hand = [pick('diamonds-2'), pick('clubs-4')];
    squeeze.players[3].hand = [pick('diamonds-3'), pick('diamonds-4')];
    squeeze.players[0].capturedCards = fullDeck.filter((c) => !sqUsed.includes(c.id));
    assertHeartsCardConservation52(squeeze);
    expect(canClaimRemainingHeartsTricks(squeeze, 0)).toBe(true);

    const claimedState = claimRemainingHeartsTricks(squeeze, 0);
    assertHeartsCardConservation52(claimedState);
    expect(claimedState.phase).toBe('hand_over');
    expect(claimedState.players.every((p) => p.hand.length === 0)).toBe(true);
    expect(claimedState.players[0].tricksWonThisHand).toBe(2);

    // Controller-level TRAM execution + Undo + rejection when ineligible
    const ctrl = new MultiGameController(
      baseConfig({ gameId: 'hearts', variantId: 'classic', playerCount: 4, seed: 8888 }),
      'You',
    );
    // Cannot claim during passing phase
    expect(ctrl.canClaimRemainingTricks()).toBe(false);
    expect(ctrl.claimRemainingTricks()).toBeNull();
    expect(ctrl.getLastRejection()?.reason).toContain('Pass-3');

    // Inject verified 2-trick master endgame into controller via internal test hook check:
    // Play until trick 12 or test directly on controller after 11 tricks if human leads with masters:
    const internal = ctrl as unknown as { heartsState: typeof squeeze };
    internal.heartsState = structuredClone(squeeze);
    expect(ctrl.canClaimRemainingTricks()).toBe(true);
    expect(ctrl.getVisualState().canClaimTram).toBe(true);
    expect(ctrl.getVisualState().coin.topLabel).toBe('CLAIM');
    expect(ctrl.requestStructuredHint().highlightTarget).toBe('tram');

    const tramRes = ctrl.claimRemainingTricks();
    expect(tramRes).not.toBeNull();
    expect(tramRes?.completedTrickHold).toBeDefined();
    expect(ctrl.isRoundOrMatchOver()).toBe(true);
    // P1-7(a): Post-showdown / post-hand Undo is strictly locked once the hand is over
    expect(ctrl.canUndo()).toBe(false);
    expect(ctrl.undo()).toBe(false);
    expect(ctrl.isRoundOrMatchOver()).toBe(true);
  });

  it('4. Compass Seat Telemetry (2P/3P/4P), Recent Plays Ticker (<=8, zero leaks) & Structured Coach Hints across all 6 games', () => {
    expect([0, 1].map((i) => resolveSeatCompass(i, 2))).toEqual(['south', 'north']);
    expect([0, 1, 2].map((i) => resolveSeatCompass(i, 3))).toEqual(['south', 'west', 'east']);
    expect([0, 1, 2, 3].map((i) => resolveSeatCompass(i, 4))).toEqual([
      'south',
      'west',
      'north',
      'east',
    ]);

    const specs: Array<{ gameId: ClubTableConfig['gameId']; playerCount: 2 | 3 | 4; expected: string[] }> = [
      { gameId: 'go_fish', playerCount: 2, expected: ['south', 'north'] },
      { gameId: 'go_fish', playerCount: 3, expected: ['south', 'west', 'east'] },
      { gameId: 'classic_war', playerCount: 2, expected: ['south', 'north'] },
      { gameId: 'crazy_eights', playerCount: 3, expected: ['south', 'west', 'east'] },
      { gameId: 'crazy_eights', playerCount: 4, expected: ['south', 'west', 'north', 'east'] },
      { gameId: 'old_maid', playerCount: 4, expected: ['south', 'west', 'north', 'east'] },
      { gameId: 'gin_rummy', playerCount: 2, expected: ['south', 'north'] },
      { gameId: 'hearts', playerCount: 4, expected: ['south', 'west', 'north', 'east'] },
    ];

    const bannedGrammar =
      /\b(You Wins|You's|You is|You leads|You passes|You draws|You holds|1 sets|1 books|1 cards|1 pairs|1 tricks|1 wins|for As|a Ace|a 8)\b/;

    for (const sp of specs) {
      const ctrl = new MultiGameController(
        baseConfig({ gameId: sp.gameId, playerCount: sp.playerCount, seed: 101 }),
        'You',
      );
      while (ctrl.isCpuTurn() && !ctrl.isRoundOrMatchOver()) {
        ctrl.stepCpuTurn();
      }
      const vis = ctrl.getVisualState();
      expect(vis.seatCompass).toBe('south');
      expect(vis.seats?.map((s) => s.compass)).toEqual(sp.expected);
      expect(vis.rivals.map((r) => r.seatCompass)).toEqual(sp.expected.slice(1));

      for (const s of vis.seats ?? []) {
        expect(s.secondaryStatLabel).not.toMatch(bannedGrammar);
      }

      const sh = ctrl.requestStructuredHint();
      expect(sh.title.length).toBeGreaterThan(4);
      expect(sh.recommendedLabel.length).toBeGreaterThan(2);
      expect(sh.reason.length).toBeGreaterThan(8);
      expect(sh.reason).not.toMatch(bannedGrammar);
      expect(ctrl.getVisualState().structuredHint).toEqual(sh);

      expect((vis.recentPlays ?? []).length).toBeLessThanOrEqual(8);
    }
  });

  it('5. Multi-Beat Hearts Trick Dwell (completedTrickHold) & Classic War 1-2-3-FLIP Pacing (warTieStage)', () => {
    // --- A. HEARTS: 4th trick card populates completedTrickHold & holds all 4 W/N/E/S cards until cleared ---
    const hrt = new MultiGameController(
      baseConfig({ gameId: 'hearts', playerCount: 4, seed: 8888 }),
      'You',
    );
    const vPass = hrt.getVisualState();
    hrt.handleHandCardClick(vPass.humanHand[0].clickKey);
    hrt.handleHandCardClick(vPass.humanHand[1].clickKey);
    hrt.handleHandCardClick(vPass.humanHand[2].clickKey);
    hrt.handlePassEnvelopeClick();

    // Play exactly 4 cards (1 complete trick)
    let playsInTrick = 0;
    let lastRes = null;
    while (playsInTrick < 4) {
      if (hrt.isCpuTurn()) {
        lastRes = hrt.stepCpuTurn();
      } else {
        const legal = hrt.getVisualState().humanHand.find((h) => h.isPlayable)!;
        lastRes = hrt.handleHandCardClick(legal.clickKey);
      }
      playsInTrick += 1;
      if (playsInTrick < 4) {
        expect(hrt.getCompletedTrickHold()).toBeUndefined();
      }
    }

    const hold = hrt.getCompletedTrickHold();
    expect(hold).toBeDefined();
    expect(lastRes?.completedTrickHold).toEqual(hold);
    expect(hold!.plays).toHaveLength(4);
    expect(hold!.plays.map((p) => p.compass).sort()).toEqual(['east', 'north', 'south', 'west']);
    expect(['south', 'west', 'north', 'east']).toContain(hold!.winnerCompass);
    expect(hold!.recommendedDwellMs).toBeGreaterThanOrEqual(700);

    // Visual state retains all 4 cards on the table with 'winner' highlight during the 700ms dwell!
    const dwellVis = hrt.getVisualState();
    expect(dwellVis.completedTrickHold).toEqual(hold);
    expect(dwellVis.centerCards).toHaveLength(4);
    expect(dwellVis.centerCards.filter((c) => c.highlight === 'winner')).toHaveLength(1);

    // After 700ms sweep completes, clearing the hold sweeps the center baize clean!
    hrt.clearCompletedTrickHold();
    expect(hrt.getCompletedTrickHold()).toBeUndefined();
    expect(hrt.getVisualState().centerCards).toHaveLength(0);

    // --- B. CLASSIC WAR: rank tie triggers 1-2-3-FLIP warTieStage & holds conquered pot on resolution ---
    let warTieCtrl: MultiGameController | null = null;
    for (let s = 1; s <= 120 && !warTieCtrl; s += 1) {
      const cand = new MultiGameController(
        baseConfig({ gameId: 'classic_war', variantId: 'classic', seed: s }),
        'You',
      );
      for (let r = 0; r < 25 && !cand.isRoundOrMatchOver(); r += 1) {
        const step = cand.handlePrimaryCoinClick();
        if (step?.warTieStage?.stage === 'tie_clash') {
          warTieCtrl = cand;
          break;
        }
      }
    }
    expect(warTieCtrl).not.toBeNull();
    const stage0 = warTieCtrl!.getWarTieStage()!;
    expect(stage0.stage).toBe('tie_clash');
    expect(stage0.interactiveStepByStep).toBe(true);
    expect(stage0.beats.length).toBe(2);
    expect(stage0.warStakesLaidCount).toBe(0);
    expect(stage0.warRequiredBurnCount).toBeGreaterThanOrEqual(1);

    // Step interactively through burn 1 -> burn 2 -> burn 3 (which lands directly in awaiting_champion!)
    const reqBurns = stage0.warRequiredBurnCount ?? stage0.totalBurnPairs;
    for (let step = 1; step <= reqBurns; step += 1) {
      const sNext = warTieCtrl!.advanceWarTieStage()!;
      if (step < reqBurns) {
        expect(sNext.stage).toBe(step === 1 ? 'burn_1' : 'burn_2');
        expect(sNext.chantLabel).toContain(String(step));
      } else {
        expect(sNext.stage).toBe('awaiting_champion');
      }
      expect(sNext.beats.length).toBeGreaterThanOrEqual(2 + step * 2);
    }
    const sReady = warTieCtrl!.getWarTieStage()!;
    expect(sReady.stage).toBe('awaiting_champion');

    // Flip decisive War Champion (if it double-ties, complete interactive burns until resolved!)
    let resolveStep = warTieCtrl!.handlePrimaryCoinClick();
    let dblGuard = 0;
    while (
      (resolveStep?.warTieStage?.stage === 'tie_clash' ||
        warTieCtrl!.getVisualState().warVisualState?.awaitingBurnLay) &&
      !warTieCtrl!.isRoundOrMatchOver() &&
      dblGuard < 20
    ) {
      dblGuard += 1;
      resolveStep = warTieCtrl!.handlePrimaryCoinClick();
    }
    if (resolveStep?.warTieStage) {
      expect(resolveStep.warTieStage.stage).toBe('war_resolved');
      expect(resolveStep.warTieStage.recommendedStepMs).toBe(700);
      expect(['south', 'north']).toContain(resolveStep.warTieStage.winnerCompass);
      expect(warTieCtrl!.getVisualState().centerCards.length).toBeGreaterThan(2);

      warTieCtrl!.clearWarTieStage();
      expect(warTieCtrl!.getWarTieStage()).toBeUndefined();
    }
  });

  it('6. Boundary & Error-Path Hardening: empty/NaN/bogus inputs, CPU-turn guards, all-Hearts fallback & zero secret leaks', () => {
    const allGames: ClubTableConfig['gameId'][] = [
      'go_fish',
      'classic_war',
      'crazy_eights',
      'old_maid',
      'gin_rummy',
      'hearts',
    ];

    // 1) Empty & bogus inputs across all 6 games never throw and always record explicit rejection
    for (const gameId of allGames) {
      const ctrl = new MultiGameController(
        baseConfig({
          gameId,
          playerCount: gameId === 'hearts' ? 4 : 2,
          seed: 313,
        }),
        'You',
      );
      while (ctrl.isCpuTurn() && !ctrl.isRoundOrMatchOver()) {
        ctrl.stepCpuTurn();
      }
      expect(ctrl.handleHandCardClick('')).toBeNull();
      expect(ctrl.getLastRejection()?.reason.length).toBeGreaterThan(6);

      expect(ctrl.handleCenterCardClick('')).toBeNull();
      expect(ctrl.getLastRejection()?.reason.length).toBeGreaterThan(6);

      expect(ctrl.handleTableStackClick('')).toBeNull();
      expect(ctrl.getLastRejection()?.reason.length).toBeGreaterThan(6);

      expect(ctrl.handleWildSuitClick('invalid' as Suit)).toBeNull();
      expect(ctrl.getLastRejection()?.reason.length).toBeGreaterThan(6);

      // Invalid sort mode string is safely ignored
      const prevMode = ctrl.getHandSortMode();
      expect(ctrl.setHandSortMode('bogus' as never)).toBe(prevMode);
    }

    // 2) Old Maid NaN / negative / out-of-range blind slot index rejects cleanly without corrupting hand
    const om = new MultiGameController(
      baseConfig({ gameId: 'old_maid', playerCount: 2, opponents: ['vesper'], seed: 42 }),
      'You',
    );
    while (om.isCpuTurn()) om.stepCpuTurn();
    const donor = om.getVisualState().rivals.find((r) => r.allowBlindSlotPick)!;
    const beforeCount = donor.handCount;
    expect(om.handleRivalBlindSlotClick(donor.playerId, -1)).toBeNull();
    expect(om.handleRivalBlindSlotClick(donor.playerId, Number.NaN)).toBeNull();
    expect(om.handleRivalBlindSlotClick(donor.playerId, beforeCount + 5)).toBeNull();
    expect(om.getVisualState().rivals[0].handCount).toBe(beforeCount);

    // Old Maid explicit sort -> shuffleOwnFan resets override so fan randomizes cleanly
    om.setHandSortMode('suit');
    expect(om.shuffleOwnFan()).not.toBeNull();

    // 3) Hearts all-Hearts hand when !heartsBroken allows leading Hearts AND claims TRAM when holding top Hearts
    const hSt = createInitialHeartsState(
      {
        mode: 'classic',
        opponents: ['barnaby', 'vesper', 'pip'],
        difficulty: 'club',
        targetMode: 'standard',
        seed: 90,
      },
      'You',
    );
    hSt.phase = 'playing';
    hSt.trickNumber = 12;
    hSt.activePlayerIndex = 0;
    hSt.currentTrick = [];
    hSt.heartsBroken = false;
    hSt.players[0].hand = [card('hearts', 14), card('hearts', 13)];
    hSt.players[1].hand = [card('hearts', 5), card('clubs', 4)];
    hSt.players[2].hand = [card('diamonds', 6), card('clubs', 7)];
    hSt.players[3].hand = [card('spades', 4), card('diamonds', 8)];
    expect(explainIllegalHeartsCard(hSt, 0, 'hearts-14')).toBeNull();
    expect(canClaimRemainingHeartsTricks(hSt, 0)).toBe(true);

    // Mid-trick TRAM check returns false
    hSt.currentTrick = [{ playerId: 'human', seatIndex: 0, card: card('hearts', 14) }];
    expect(canClaimRemainingHeartsTricks(hSt, 0)).toBe(false);

    // 4) Gin Rummy CPU seat telemetry never leaks secret CPU deadwood points
    const ginA = new MultiGameController(
      baseConfig({ gameId: 'gin_rummy', variantId: 'standard', opponents: ['pip'], seed: 55 }),
      'You',
    );
    const ginB = new MultiGameController(
      baseConfig({ gameId: 'gin_rummy', variantId: 'standard', opponents: ['pip'], seed: 99 }),
      'You',
    );
    const cpuStatA = ginA.getSeats()[1].secondaryStatLabel;
    const cpuStatB = ginB.getSeats()[1].secondaryStatLabel;
    expect(cpuStatA).toBe('DW ≤10 • 0 Gins');
    expect(cpuStatB).toBe('DW ≤10 • 0 Gins');
  });

  it('7. War 1-2-3-FLIP Staged centerCards Reveal, Double-War Undo Restoration, Tactical Pond Guard & War Hint Badge Hygiene', () => {
    // 1) Find a Classic War tie and verify centerCards does NOT dump all 8 cards at step 0 (tie_clash)!
    let warTieCtrl: MultiGameController | null = null;
    for (let s = 1; s <= 120 && !warTieCtrl; s += 1) {
      const cand = new MultiGameController(
        baseConfig({ gameId: 'classic_war', variantId: 'classic', seed: s }),
        'You',
      );
      for (let r = 0; r < 25 && !cand.isRoundOrMatchOver(); r += 1) {
        const step = cand.handlePrimaryCoinClick();
        if (
          step?.warTieStage?.stage === 'tie_clash' &&
          step.warTieStage.warDepth === 1 &&
          step.warTieStage.totalBurnPairs === 3
        ) {
          warTieCtrl = cand;
          break;
        }
      }
    }
    expect(warTieCtrl).not.toBeNull();

    // At t=0ms ('tie_clash', visibleBurnPairs=0), ONLY the 2 face-up tied clash cards appear on centerCards!
    const vis0 = warTieCtrl!.getVisualState();
    expect(vis0.centerCards).toHaveLength(2);
    expect(vis0.centerCards.every((c) => c.faceUp)).toBe(true);
    expect(vis0.centerCards.some((c) => c.isClickable && c.clickActionId === 'war_flip')).toBe(true);
    expect(vis0.warTieStage?.cardIds.length).toBe(2);
    expect(vis0.warTieStage?.interactiveStepByStep).toBe(true);

    // Beat 1 ('burn_1') -> 4 cards (2 tied + 2 face-down burn pair #1)
    warTieCtrl!.advanceWarTieStage();
    expect(warTieCtrl!.getVisualState().centerCards).toHaveLength(4);

    // Beat 2 ('burn_2') -> 6 cards
    warTieCtrl!.advanceWarTieStage();
    expect(warTieCtrl!.getVisualState().centerCards).toHaveLength(6);

    // Beat 3 ('awaiting_champion') -> all 8 cards staked on the duel mat!
    warTieCtrl!.advanceWarTieStage();
    expect(warTieCtrl!.getVisualState().centerCards).toHaveLength(8);
    expect(warTieCtrl!.getVisualState().warTieStage?.cardIds.length).toBe(8);

    // 2) Double-War (warDepth=2, 16 cards in pot) + Champion Flip + Undo restores awaiting_champion with totalBurnPairs === 3 (never 6!)
    const dblCtrl = new MultiGameController(
      baseConfig({ gameId: 'classic_war', variantId: 'classic', seed: 7 }),
      'You',
    );
    const baseWar = createInitialWarState(
      { mode: 'classic', opponent: 'barnaby', difficulty: 'club', seed: 7 },
      'You',
    );
    const fullDeck = [
      ...baseWar.players[0].reserve,
      ...baseWar.players[0].drawDeck,
      ...baseWar.players[1].reserve,
      ...baseWar.players[1].drawDeck,
    ];
    const takeRank = (rk: Rank, count: number) => fullDeck.filter((c) => c.rank === rk).slice(0, count);
    const sevens = takeRank(7, 2);
    const nines = takeRank(9, 2);
    const champs = [fullDeck.find((c) => c.rank === 14)!, fullDeck.find((c) => c.rank === 2)!];
    const usedIds = new Set([...sevens, ...nines, ...champs].map((c) => c.id));
    const filler = fullDeck.filter((c) => !usedIds.has(c.id));

    baseWar.phase = 'in_war_tie';
    baseWar.warDepth = 2;
    baseWar.pot = [
      { ownerId: 'human', card: sevens[0], faceUp: true },
      { ownerId: 'cpu-1', card: sevens[1], faceUp: true },
      ...filler.slice(0, 3).map((c) => ({ ownerId: 'human', card: c, faceUp: false })),
      ...filler.slice(3, 6).map((c) => ({ ownerId: 'cpu-1', card: c, faceUp: false })),
      { ownerId: 'human', card: nines[0], faceUp: true },
      { ownerId: 'cpu-1', card: nines[1], faceUp: true },
      ...filler.slice(6, 9).map((c) => ({ ownerId: 'human', card: c, faceUp: false })),
      ...filler.slice(9, 12).map((c) => ({ ownerId: 'cpu-1', card: c, faceUp: false })),
    ];
    baseWar.players[0].reserve = [champs[0]];
    baseWar.players[1].reserve = [champs[1]];
    baseWar.players[0].drawDeck = filler.slice(12, 24);
    baseWar.players[1].drawDeck = filler.slice(24, 36);
    baseWar.players[0].spoils = [];
    baseWar.players[1].spoils = [];

    (dblCtrl as unknown as { warState: WarState }).warState = baseWar;
    const winStep = dblCtrl.handleCenterCardClick('war_flip');
    expect(winStep).not.toBeNull();
    expect(winStep?.warTieStage?.stage).toBe('war_resolved');
    expect(winStep?.warTieStage?.cardIds).toHaveLength(18);

    expect(dblCtrl.undo()).toBe(true);
    const restoredStage = dblCtrl.getWarTieStage()!;
    expect(restoredStage).toBeDefined();
    expect(restoredStage.stage).toBe('awaiting_champion');
    expect(restoredStage.totalBurnPairs).toBe(3);
    expect(restoredStage.visibleBurnPairs).toBe(3);
    expect(dblCtrl.getVisualState().centerCards).toHaveLength(10); // max 10 visible slice

    // 3) Tactical 3-Card Reserve War: tapping Pond rejects cleanly instead of sacrificing reserve[0]
    const tacWar = new MultiGameController(
      baseConfig({ gameId: 'classic_war', variantId: 'tactical', seed: 11 }),
      'You',
    );
    const reserveBefore = tacWar.getVisualState().humanHand.map((h) => h.card.id);
    expect(reserveBefore).toHaveLength(3);
    expect(tacWar.getVisualState().pond.isClickable).toBe(false);
    expect(tacWar.handlePondClick()).toBeNull();
    expect(tacWar.getLastRejection()?.reason).toContain('3-Card Reserve');
    expect(tacWar.getVisualState().humanHand.map((h) => h.card.id)).toEqual(reserveBefore);

    // 4) computeWarHint never peeks at face-down top card in Classic mode, formats Tactical face cards as "Q♠" (never "Queen♠"), and never crashes on empty reserve
    const classicHintState = structuredClone(baseWar);
    classicHintState.players[0].reserve = [card('spades', 12)];
    const classicHint = computeWarHint(classicHintState);
    expect(classicHint.reason).not.toContain('Q♠');
    expect(classicHint.reason).toContain('face-down top card');

    const tacticalHintState = structuredClone(baseWar);
    tacticalHintState.config.mode = 'tactical';
    tacticalHintState.players[0].reserve = [card('spades', 12), card('clubs', 5), card('hearts', 3)];
    const qHint = computeWarHint(tacticalHintState);
    expect(qHint.reason).toContain('Q♠');
    expect(qHint.reason).not.toContain('Queen♠');
    tacticalHintState.players[0].reserve = [];
    expect(() => computeWarHint(tacticalHintState)).not.toThrow();
  });

  it('8. Hearts Coach TRAM Point-Avoidance vs. Moon-Shot Optimality, Jack of Diamonds (-10) Telemetry & Go Fish Pond-Tap Hinting', () => {
    const st = createInitialHeartsState(
      {
        mode: 'jack_diamonds',
        opponents: ['aldous', 'bramwell', 'mochi'],
        difficulty: 'master',
        targetMode: 'standard',
        seed: 5150,
      },
      'You',
    );
    const fullDeck = st.players.flatMap((p) => p.hand);
    const pick = (id: string) => fullDeck.find((c) => c.id === id)!;

    // Scenario A: Human holds {A♠, 4♠}; unseen spades = {K♠}, PLUS unseen Hearts {J♥, 10♥, 9♥, A♥, K♥} (+5 pts)
    // and West already captured 2♥ earlier (so Shooting the Moon is IMPOSSIBLE!).
    // Mathematical TRAM is true (A♠ drops K♠, promoting 4♠), BUT claiming TRAM eats +5 penalty points
    // whereas leading 4♠ ducks safely under K♠ for 0 pts! Coach MUST recommend ducking with 4♠, NOT TRAM!
    const avoidTrap = structuredClone(st);
    avoidTrap.phase = 'playing';
    avoidTrap.trickNumber = 12;
    avoidTrap.activePlayerIndex = 0;
    avoidTrap.leadPlayerIndex = 0;
    avoidTrap.currentTrick = [];
    avoidTrap.heartsBroken = true;
    const trapLive = [
      'spades-14',
      'spades-4',
      'spades-13',
      'hearts-11',
      'hearts-10',
      'hearts-9',
      'hearts-14',
      'hearts-13',
    ];
    avoidTrap.players[0].hand = [pick('spades-14'), pick('spades-4')];
    avoidTrap.players[1].hand = [pick('spades-13'), pick('hearts-11')];
    avoidTrap.players[2].hand = [pick('hearts-10'), pick('hearts-9')];
    avoidTrap.players[3].hand = [pick('hearts-14'), pick('hearts-13')];
    const leftover = fullDeck.filter((c) => !trapLive.includes(c.id));
    avoidTrap.players[0].capturedCards = leftover.filter(
      (c) => c.suit !== 'hearts' && c.id !== 'spades-12',
    );
    avoidTrap.players[1].capturedCards = leftover.filter(
      (c) => c.suit === 'hearts' || c.id === 'spades-12',
    );
    assertHeartsCardConservation52(avoidTrap);

    expect(canClaimRemainingHeartsTricks(avoidTrap, 0)).toBe(true);
    const duckHint = computeHeartsHint(avoidTrap);
    expect(duckHint.recommendClaimTram).toBeUndefined();
    expect(duckHint.cardIds).toEqual(['spades-4']);

    // Scenario B: Move all prior penalty cards to Human so sweeping the remaining +5 Hearts completes a 26/26 MOON SHOT!
    const moonClaim = structuredClone(avoidTrap);
    moonClaim.players[0].capturedCards = leftover;
    moonClaim.players[1].capturedCards = [];
    assertHeartsCardConservation52(moonClaim);
    const moonHint = computeHeartsHint(moonClaim);
    expect(moonHint.recommendClaimTram).toBe(true);
    expect(moonHint.reason).toContain('Moon Shot');

    // Scenario C: Jack of Diamonds (-10) net hand points reflected in SeatSummary.secondaryStatLabel
    const jdCtrl = new MultiGameController(
      baseConfig({ gameId: 'hearts', variantId: 'jack_diamonds', playerCount: 4, seed: 8888 }),
      'You',
    );
    const jdState = structuredClone(avoidTrap);
    jdState.players[0].capturedCards = [pick('diamonds-11')];
    jdState.players[0].tricksWonThisHand = 1;
    (jdCtrl as unknown as { heartsState: typeof jdState }).heartsState = jdState;
    expect(jdCtrl.getSeats()[0].secondaryStatLabel).toBe('1 trick (-10♦)');

    // Scenario D: Go Fish manual pond tap (`awaiting_pond_tap`) enables `canHint` & `requestHint()` instead of dead null!
    let pondTapGf: MultiGameController | null = null;
    for (let s = 1; s <= 50 && !pondTapGf; s += 1) {
      const cand = new MultiGameController(
        baseConfig({ gameId: 'go_fish', variantId: 'club', autoPond: false, seed: s }),
        'You',
      );
      if (cand.isCpuTurn()) continue;
      for (const hc of cand.getVisualState().humanHand) {
        cand.handleHandCardClick(hc.clickKey);
        cand.handleHandCardClick(hc.clickKey);
        if (cand.getVisualState().pond.isClickable) {
          pondTapGf = cand;
          break;
        }
      }
    }
    expect(pondTapGf).not.toBeNull();
    expect(pondTapGf!.getVisualState().canHint).toBe(true);
    const pondHintReason = pondTapGf!.requestHint();
    expect(pondHintReason).toBeTruthy();
    expect(pondHintReason).toContain('Pond');
    expect(pondTapGf!.getVisualState().structuredHint?.highlightTarget).toBe('pond');
  });

  it('9. Contiguous VisualHandCard Group Invariants, Old Maid Next-Hand Sort Persistence, Monotonic Rejection Timestamps & Center-Card Shake IDs', () => {
    const assertContiguousGroupInvariants = (hand: VisualHandCard[], label: string) => {
      const completedGroupIds = new Set<string>();
      let i = 0;
      while (i < hand.length) {
        const gid = hand[i].groupId;
        expect(completedGroupIds.has(gid), `${label}: non-contiguous split groupId ${gid}`).toBe(
          false,
        );
        let j = i + 1;
        while (j < hand.length && hand[j].groupId === gid) j += 1;
        const len = j - i;
        for (let k = i; k < j; k += 1) {
          expect(hand[k].indexInGroup, `${label}: bad indexInGroup on ${gid}`).toBe(k - i);
          expect(hand[k].groupSize, `${label}: bad groupSize on ${gid}`).toBe(len);
          if (hand[k].groupKind !== 'suit_group' && len === 1) {
            expect(hand[k].groupKind, `${label}: singleton must be 'single'`).toBe('single');
          }
        }
        completedGroupIds.add(gid);
        i = j;
      }
    };

    // 1) Specifically attack Crazy Eights 'melds' mode with a split playable/unplayable pair {7♥, 10♥, 7♣} on activeSuit='hearts'
    const c8 = new MultiGameController(
      baseConfig({ gameId: 'crazy_eights', variantId: 'countdown_club', seed: 12 }),
      'You',
    );
    const c8Internal = (c8 as unknown as { crazyState: CrazyEightsState }).crazyState;
    c8Internal.phase = 'playing';
    c8Internal.activePlayerIndex = 0;
    c8Internal.activeSuit = 'hearts';
    c8Internal.pendingDrawCount = 0;
    c8Internal.discardPile = [card('hearts', 5)];
    c8Internal.players[0].hand = [
      card('hearts', 7),   // playable (matches ♥)
      card('hearts', 10),  // playable (matches ♥)
      card('clubs', 7),    // unplayable (off-suit, off-rank)
      card('diamonds', 9), // unplayable pair
      card('spades', 9),   // unplayable pair
    ];

    const modes: HandSortMode[] = ['melds', 'rank', 'suit'];
    for (const m of modes) {
      c8.setHandSortMode(m);
      assertContiguousGroupInvariants(c8.getVisualState().humanHand, `crazy_eights:${m}`);
    }

    // Verify all 6 games across all 3 sort modes obey strict contiguous group invariants
    const allGames: ClubTableConfig['gameId'][] = [
      'go_fish',
      'classic_war',
      'crazy_eights',
      'old_maid',
      'gin_rummy',
      'hearts',
    ];
    for (const gameId of allGames) {
      const ctrl = new MultiGameController(
        baseConfig({
          gameId,
          variantId: gameId === 'classic_war' ? 'tactical' : 'default',
          playerCount: gameId === 'hearts' ? 4 : 2,
          seed: 777,
        }),
        'You',
      );
      for (const m of modes) {
        ctrl.setHandSortMode(m);
        assertContiguousGroupInvariants(ctrl.getVisualState().humanHand, `${gameId}:${m}`);
      }
    }

    // 2) Old Maid explicit sort persists across startNextHand() until shuffleOwnFan() is invoked
    const om = new MultiGameController(
      baseConfig({
        gameId: 'old_maid',
        targetMode: 'standard',
        playerCount: 2,
        opponents: ['vesper'],
        seed: 314,
      }),
      'You',
    );
    om.setHandSortMode('suit');
    let safety = 0;
    while (!om.isRoundOrMatchOver() && safety < 80) {
      safety += 1;
      if (om.isCpuTurn()) om.stepCpuTurn();
      else {
        const donor = om.getVisualState().rivals.find((r) => r.allowBlindSlotPick && r.handCount > 0)!;
        om.handleRivalBlindSlotClick(donor.playerId, 0);
      }
    }
    if (!om.isMatchOver()) {
      om.startNextHand();
      const suitOrder: Record<Suit, number> = { clubs: 0, diamonds: 1, spades: 2, hearts: 3 };
      const nextHand = om.getVisualState().humanHand;
      for (let idx = 1; idx < nextHand.length; idx += 1) {
        expect(suitOrder[nextHand[idx].card.suit]).toBeGreaterThanOrEqual(
          suitOrder[nextHand[idx - 1].card.suit],
        );
      }
    }

    // 3) Same-millisecond rejections still produce strictly monotonic timestamps + Center-card rejections carry cardId for 3D shake
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(1700000000000);
    try {
      const gin = new MultiGameController(
        baseConfig({ gameId: 'gin_rummy', variantId: 'standard', opponents: ['pip'], seed: 1 }),
        'You',
      );
      while (gin.isCpuTurn()) gin.stepCpuTurn();
      const c0 = gin.getVisualState().humanHand[0].clickKey;
      expect(gin.handleHandCardClick(c0)).toBeNull();
      const ts1 = gin.getLastRejection()!.timestamp;
      expect(gin.handleHandCardClick(c0)).toBeNull();
      const ts2 = gin.getLastRejection()!.timestamp;
      expect(ts2).toBeGreaterThan(ts1);

      // Draw from stock, then tap top discard card illegally -> lastRejection.cardId is populated so 3D center card shakes!
      gin.handlePondClick();
      expect(gin.handleCenterCardClick('gin_draw_discard')).toBeNull();
      expect(gin.getLastRejection()?.cardId).toBeTruthy();
    } finally {
      nowSpy.mockRestore();
    }
  });
});
