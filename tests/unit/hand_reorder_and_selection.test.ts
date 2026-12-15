// @vitest-environment jsdom
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { Card, Rank, Suit } from '../../src/core/types';
import type { ClubTableConfig, VisualHandCard } from '../../src/games/adapter';
import type { WarState } from '../../src/games/classic-war';
import type { CrazyEightsState } from '../../src/games/crazy-eights';
import type { GinRummyState } from '../../src/games/gin-rummy';
import { createInitialHeartsState, type HeartsState } from '../../src/games/hearts';
import { MultiGameController } from '../../src/games/MultiGameController';
import { OLD_MAID_CARD_ID, type OldMaidState } from '../../src/games/old-maid';
import { CardInstancedPool } from '../../src/scene/cards/CardInstancedPool';
import { renderParlorTableChrome, type ParlorTableChromeCallbacks } from '../../src/ui/ParlorTableChrome';

function card(suit: Suit, rank: Rank): Card {
  return { id: `${suit}-${rank}`, suit, rank };
}

function baseConfig(overrides: Partial<ClubTableConfig>): ClubTableConfig {
  return {
    gameId: 'go_fish',
    variantId: 'club',
    playerCount: 2,
    opponents: ['barnaby', 'vesper', 'pip'],
    difficulty: 'club',
    targetMode: 'quick',
    worldId: 'park_bench',
    deckId: 'hoyle_heritage',
    jumboIndex: true,
    autoPond: true,
    seed: 20261207,
    ...overrides,
  };
}

function assertContiguousGroupInvariants(hand: readonly VisualHandCard[], label: string): void {
  const completedGroupIds = new Set<string>();
  let i = 0;
  while (i < hand.length) {
    const gid = hand[i].groupId;
    expect(completedGroupIds.has(gid), `${label}: non-contiguous split groupId ${gid}`).toBe(false);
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
}

const BANNED_GRAMMAR =
  /\b(You Wins|You's|You is|You leads|You passes|You draws|You holds|1 sets|1 books|1 cards|1 pairs|1 tricks|1 wins|for As|a Ace|a 8)\b/;

describe('MultiGameController — Persistent Manual Hand Reordering & Explicit Card Selection/Preview', () => {
  it('1. Gin Rummy: preserves custom hand order across Stock draws, Discard pickups, discards, CPU turns, and Undo; resets only on cycleHandSort/setHandSortMode/startNextHand', () => {
    const gin = new MultiGameController(
      baseConfig({
        gameId: 'gin_rummy',
        variantId: 'standard',
        opponents: ['pip'],
        targetMode: 'standard',
        seed: 2026,
      }),
      'You',
    );
    while (gin.isCpuTurn() && !gin.isRoundOrMatchOver()) {
      gin.stepCpuTurn();
    }

    const initialIds = gin.getVisualState().humanHand.map((h) => h.card.id);
    expect(initialIds).toHaveLength(10);
    expect(gin.hasCustomHandOrder()).toBe(false);
    expect(gin.getVisualState().hasCustomHandOrder).toBe(false);

    // Move last card to index 0, and index 5 (now 6) to index 2
    const movedLast = initialIds[9];
    const reordered1 = gin.reorderHandCard(movedLast, 0);
    expect(reordered1).not.toBeNull();
    expect(reordered1![0]).toBe(movedLast);
    expect(gin.hasCustomHandOrder()).toBe(true);
    expect(gin.getVisualState().hasCustomHandOrder).toBe(true);

    const movedMid = reordered1![6];
    const custom10 = gin.reorderHandCard(movedMid, 2)!;
    expect(custom10[0]).toBe(movedLast);
    expect(custom10[2]).toBe(movedMid);
    expect(gin.getVisualState().humanHand.map((h) => h.card.id)).toEqual(custom10);
    assertContiguousGroupInvariants(gin.getVisualState().humanHand, 'gin:custom10');

    // Complete Turn-1 Upcard Pass if active, then draw 11th card from Stock -> 10 arranged cards stay at exact indices 0..9, new card appends at index 10!
    if (gin.getVisualState().ginFirstUpcardOption?.canPass) {
      expect(gin.handleGinPassUpcard()).not.toBeNull();
      while (gin.isCpuTurn() && !gin.isRoundOrMatchOver()) {
        gin.stepCpuTurn();
      }
      expect(gin.getVisualState().humanHand.map((h) => h.card.id)).toEqual(custom10);
    }
    expect(gin.handlePondClick()).not.toBeNull();
    const afterStockDraw = gin.getVisualState().humanHand.map((h) => h.card.id);
    expect(afterStockDraw).toHaveLength(11);
    expect(afterStockDraw.slice(0, 10)).toEqual(custom10);
    const drawnCardId = afterStockDraw[10];
    expect(custom10.includes(drawnCardId)).toBe(false);

    // Move newly drawn card to slot 4, then discard slot 7
    const custom11 = gin.reorderHandCard(drawnCardId, 4)!;
    expect(custom11[4]).toBe(drawnCardId);
    const discardCandidate = custom11[7];
    expect(gin.handleHandCardClick(discardCandidate)).not.toBeNull();

    const expectedAfterDiscard = custom11.filter((id) => id !== discardCandidate);
    expect(gin.getVisualState().humanHand.map((h) => h.card.id)).toEqual(expectedAfterDiscard);

    // Undo restores the discarded card right back into its exact custom slot (index 7)!
    expect(gin.undo()).toBe(true);
    expect(gin.getVisualState().humanHand.map((h) => h.card.id)).toEqual(custom11);

    // Re-discard and step CPU turns -> custom arrangement persists across rival's entire turn AND next Discard pickup!
    expect(gin.handleHandCardClick(discardCandidate)).not.toBeNull();
    while (gin.isCpuTurn() && !gin.isRoundOrMatchOver()) {
      gin.stepCpuTurn();
    }
    if (!gin.isRoundOrMatchOver()) {
      expect(gin.getVisualState().humanHand.map((h) => h.card.id)).toEqual(expectedAfterDiscard);

      expect(gin.handleCenterCardClick('gin_draw_discard')).not.toBeNull();
      const afterDiscardPickup = gin.getVisualState().humanHand.map((h) => h.card.id);
      expect(afterDiscardPickup.slice(0, 10)).toEqual(expectedAfterDiscard);

      // Explicit setHandSortMode (even to current mode 'melds') clears custom order cleanly
      expect(gin.setHandSortMode('melds')).toBe('melds');
      expect(gin.hasCustomHandOrder()).toBe(false);
      expect(gin.getVisualState().hasCustomHandOrder).toBe(false);

      // Re-apply a custom order, then verify cycleHandSort() also clears custom order
      const curIds = gin.getVisualState().humanHand.map((h) => h.card.id);
      gin.reorderHandCard(curIds[curIds.length - 1], 0);
      expect(gin.hasCustomHandOrder()).toBe(true);
      expect(gin.cycleHandSort()).toBe('rank');
      expect(gin.hasCustomHandOrder()).toBe(false);
    }
  });

  it('2. Hearts: preserves custom hand order across Pass-3 exchange (incoming 3 cards append without sortHeartsHand wipeout) and multi-trick play', () => {
    const hrt = new MultiGameController(
      baseConfig({
        gameId: 'hearts',
        variantId: 'classic',
        playerCount: 4,
        opponents: ['aldous', 'bramwell', 'mochi'],
        seed: 8888,
      }),
      'You',
    );

    const passHand0 = hrt.getVisualState().humanHand.map((h) => h.card.id);
    expect(passHand0).toHaveLength(13);

    // Reverse first 6 cards into a custom order before passing
    hrt.reorderHandCard(passHand0[12], 0);
    hrt.reorderHandCard(passHand0[11], 1);
    const customBeforePass = hrt.getVisualState().humanHand.map((h) => h.card.id);
    expect(customBeforePass[0]).toBe(passHand0[12]);
    expect(customBeforePass[1]).toBe(passHand0[11]);
    assertContiguousGroupInvariants(hrt.getVisualState().humanHand, 'hearts:passing_custom');

    // Pass indices 3, 5, 8 so 10 surviving custom cards must keep their exact relative sequence!
    const toPass = [customBeforePass[3], customBeforePass[5], customBeforePass[8]];
    const expectedSurviving10 = customBeforePass.filter((id) => !toPass.includes(id));

    for (const pid of toPass) {
      hrt.handleHandCardClick(pid);
    }
    expect(hrt.handlePassEnvelopeClick()).not.toBeNull();

    const postPassIds = hrt.getVisualState().humanHand.map((h) => h.card.id);
    expect(postPassIds).toHaveLength(13);
    // Surviving 10 cards are NOT wiped out by sortHeartsHand — they remain at indices 0..9!
    expect(postPassIds.slice(0, 10)).toEqual(expectedSurviving10);

    // Play through 2 complete tricks and verify surviving custom cards still keep exact relative order
    let humanPlays = 0;
    let safety = 0;
    while (humanPlays < 2 && !hrt.isRoundOrMatchOver() && safety < 20) {
      safety += 1;
      if (hrt.isCpuTurn()) {
        hrt.stepCpuTurn();
      } else {
        const legal = hrt.getVisualState().humanHand.find((h) => h.isPlayable)!;
        hrt.handleHandCardClick(legal.clickKey);
        humanPlays += 1;
      }
    }

    const remainingIds = hrt.getVisualState().humanHand.map((h) => h.card.id);
    const expectedFiltered = postPassIds.filter((id) => remainingIds.includes(id));
    expect(remainingIds).toEqual(expectedFiltered);
  });

  it('3. Crazy Eights, Go Fish (split pair), Old Maid (physical Q♠ slot move + shuffle reset) & Tactical War (3-Card Reserve reorder)', () => {
    // --- A. CRAZY EIGHTS: custom order survives Stock draw & Draw +2 penalty chain ---
    const c8 = new MultiGameController(
      baseConfig({
        gameId: 'crazy_eights',
        variantId: 'countdown_club',
        playerCount: 2,
        opponents: ['rocco'],
        seed: 77,
      }),
      'You',
    );
    const c8Int = (c8 as unknown as { crazyState: CrazyEightsState }).crazyState;
    c8Int.phase = 'playing';
    c8Int.activePlayerIndex = 0;
    c8Int.pendingDrawCount = 2;
    const c8Before = c8.getVisualState().humanHand.map((h) => h.card.id);
    const c8Custom = c8.reorderHandCard(c8Before[c8Before.length - 1], 0)!;
    expect(c8Custom[0]).toBe(c8Before[c8Before.length - 1]);

    // Draw +2 from stock -> all original custom cards stay at 0..N-1 and 2 drawn cards append at end
    expect(c8.handlePondClick()).not.toBeNull();
    const c8AfterDraw2 = c8.getVisualState().humanHand.map((h) => h.card.id);
    expect(c8AfterDraw2).toHaveLength(c8Custom.length + 2);
    expect(c8AfterDraw2.slice(0, c8Custom.length)).toEqual(c8Custom);
    assertContiguousGroupInvariants(c8.getVisualState().humanHand, 'crazy_eights:custom');

    // --- B. GO FISH: splitting a matching-rank pair preserves non-adjacent custom positions across pond draw ---
    const gf = new MultiGameController(
      baseConfig({ gameId: 'go_fish', variantId: 'classic', autoPond: false, seed: 42 }),
      'You',
    );
    const gfState = gf.getGoFishAnalyticsPair()!.state;
    gfState.activePlayerIndex = 0;
    gfState.phase = 'awaiting_ask';
    gfState.players[0].hand = [
      card('spades', 7),
      card('hearts', 7),
      card('clubs', 10),
      card('diamonds', 13),
      card('spades', 14),
    ];
    // Split hearts-7 away from spades-7 to index 4!
    const gfCustom = gf.reorderHandCard('hearts-7', 4)!;
    expect(gfCustom).toEqual(['spades-7', 'clubs-10', 'diamonds-13', 'spades-14', 'hearts-7']);
    expect(gf.getVisualState().humanHand.map((h) => h.card.id)).toEqual(gfCustom);
    assertContiguousGroupInvariants(gf.getVisualState().humanHand, 'go_fish:split_pair');

    // Ask for a rank rival doesn't hold -> Go Fish pond draw -> custom split pair order still intact!
    gfState.players[1].hand = [card('clubs', 2)];
    gfState.pond = [card('hearts', 4), card('diamonds', 5)];
    gf.selectHandCard('clubs-10');
    expect(gf.commitSelectedCard()).not.toBeNull();
    if (gf.getVisualState().pond.isClickable) {
      expect(gf.handlePondClick()).not.toBeNull();
    }
    const gfAfterDraw = gf.getVisualState().humanHand.map((h) => h.card.id);
    expect(gfAfterDraw.slice(0, 5)).toEqual(gfCustom);

    // --- C. OLD MAID: moving Q♠ updates physical donor array slot, and shuffleOwnFan() clears custom order ---
    const om = new MultiGameController(
      baseConfig({ gameId: 'old_maid', variantId: 'classic', playerCount: 2, opponents: ['vesper'], seed: 15 }),
      'You',
    );
    const omInt = (om as unknown as { oldMaidState: OldMaidState }).oldMaidState;
    omInt.phase = 'playing';
    omInt.activePlayerIndex = 0;
    omInt.players[0].hand = [
      card('clubs', 4),
      { id: OLD_MAID_CARD_ID, suit: 'spades', rank: 12 },
      card('hearts', 9),
      card('diamonds', 11),
    ];
    const omOrder = om.reorderHandCard(OLD_MAID_CARD_ID, 3)!;
    expect(omOrder).toEqual(['clubs-4', 'hearts-9', 'diamonds-11', OLD_MAID_CARD_ID]);
    // Underlying Old Maid hand array MUST match so CPU blind slot picks reflect the player's physical shuffle!
    expect(omInt.players[0].hand.map((c) => c.id)).toEqual(omOrder);
    expect(om.hasCustomHandOrder()).toBe(true);

    expect(om.shuffleOwnFan()).not.toBeNull();
    expect(om.hasCustomHandOrder()).toBe(false);

    // --- D. TACTICAL WAR: reorder 3-Card Reserve & deploy reordered lead Soldier ---
    const war = new MultiGameController(
      baseConfig({ gameId: 'classic_war', variantId: 'tactical', opponents: ['barnaby'], seed: 91 }),
      'You',
    );
    const warBefore = war.getVisualState().humanHand.map((h) => h.card.id);
    expect(warBefore).toHaveLength(3);
    const promoted = warBefore[2];
    const warCustom = war.reorderHandCard(promoted, 0)!;
    expect(warCustom).toEqual([promoted, warBefore[0], warBefore[1]]);

    // Brass FLIP coin deploys the newly promoted slot-0 Soldier, while [warBefore[0], warBefore[1]] stay at 0..1!
    const duelRes = war.handlePrimaryCoinClick();
    expect(duelRes?.flight?.card.id).toBe(promoted);
    const warAfterDuel = war.getVisualState().humanHand.map((h) => h.card.id);
    expect(warAfterDuel.slice(0, 2)).toEqual([warBefore[0], warBefore[1]]);
  });

  it('4. Explicit Selected/Previewed Card State: projects exact action labels ("Play Q♠", "Discard K♦", "Ask Barnaby for Aces", "Pass Q♠ (2/3)") and commits cleanly', () => {
    // --- A. HEARTS PLAYING: "Play Q♠" + illegal card preview before commit ---
    const hrt = new MultiGameController(
      baseConfig({ gameId: 'hearts', variantId: 'classic', playerCount: 4, seed: 100 }),
      'You',
    );
    const baseHrt = createInitialHeartsState(
      {
        mode: 'classic',
        opponents: ['barnaby', 'vesper', 'pip'],
        difficulty: 'club',
        targetMode: 'standard',
        seed: 100,
      },
      'You',
    );
    baseHrt.phase = 'playing';
    baseHrt.trickNumber = 3;
    baseHrt.activePlayerIndex = 0;
    baseHrt.currentTrick = [{ playerId: 'cpu-1', seatIndex: 1, card: card('spades', 14) }];
    baseHrt.players[0].hand = [card('spades', 12), card('spades', 5), card('hearts', 10)];
    (hrt as unknown as { heartsState: HeartsState }).heartsState = baseHrt;

    const qPreview = hrt.selectHandCard('spades-12');
    expect(qPreview).not.toBeNull();
    expect(qPreview!.actionLabel).toBe('Play Q♠');
    expect(qPreview!.canCommit).toBe(true);
    expect(hrt.getSelectedCardId()).toBe('spades-12');
    expect(hrt.getSelectedActionLabel()).toBe('Play Q♠');
    expect(hrt.getPreviewActionLabel()).toBe('Play Q♠');

    const hrtVis = hrt.getVisualState();
    expect(hrtVis.selectedCardId).toBe('spades-12');
    expect(hrtVis.selectedActionLabel).toBe('Play Q♠');
    expect(hrtVis.previewActionLabel).toBe('Play Q♠');
    expect(hrtVis.humanHand.find((h) => h.card.id === 'spades-12')?.isSelected).toBe(true);
    expect(hrtVis.humanHand.find((h) => h.card.id === 'spades-5')?.isSelected).toBe(false);
    expect(hrtVis.diegeticPrompt).not.toMatch(BANNED_GRAMMAR);

    // Non-mutating preview of illegal off-suit 10♥ shows exact rule violation without dropping Q♠ selection!
    const illegalPreview = hrt.previewCardAction('hearts-10');
    expect(illegalPreview?.canCommit).toBe(false);
    expect(illegalPreview?.actionLabel).toBe('Cannot Play 10♥');
    expect(illegalPreview?.illegalReason).toBe('Must follow Spades (♠)!');
    expect(hrt.getSelectedCardId()).toBe('spades-12');

    // Commit selected Q♠ -> plays Q♠ and clears explicit selection!
    const playQRes = hrt.commitSelectedCard();
    expect(playQRes).not.toBeNull();
    expect(playQRes?.flight?.card.id).toBe('spades-12');
    expect(hrt.getSelectedCardId()).toBeUndefined();

    // --- B. HEARTS PASSING: "Pass Q♠ (2/3)" on both pre-commit preview AND post-toggle selection ---
    const hrtPass = new MultiGameController(
      baseConfig({ gameId: 'hearts', variantId: 'classic', playerCount: 4, seed: 200 }),
      'You',
    );
    const passState = (hrtPass as unknown as { heartsState: HeartsState }).heartsState;
    if (!passState.players[0].hand.some((c) => c.id === 'spades-12')) {
      passState.players[0].hand[2] = card('spades', 12);
    }
    const firstPassCard = passState.players[0].hand.find((c) => c.id !== 'spades-12')!;
    hrtPass.handleHandCardClick(firstPassCard.id); // 1/3 chosen

    // Preview Q♠ before toggling -> "Pass Q♠ (2/3)"
    const passPreviewBefore = hrtPass.selectHandCard('spades-12');
    expect(passPreviewBefore?.actionLabel).toBe('Pass Q♠ (2/3)');
    expect(hrtPass.getVisualState().selectedActionLabel).toBe('Pass Q♠ (2/3)');

    // Commit Q♠ into pass envelope -> now 2/3 chosen with Q♠ selected -> still "Pass Q♠ (2/3)"!
    expect(hrtPass.commitSelectedCard()).not.toBeNull();
    expect(hrtPass.getVisualState().passEnvelope?.selectedCount).toBe(2);
    expect(hrtPass.getVisualState().selectedCardId).toBe('spades-12');
    expect(hrtPass.getVisualState().selectedActionLabel).toBe('Pass Q♠ (2/3)');

    // --- C. GIN RUMMY: "Hold K♦ — Draw First" -> Stock draw upgrades live to "Discard K♦" + same-turn pickup guard ---
    const gin = new MultiGameController(
      baseConfig({ gameId: 'gin_rummy', variantId: 'standard', opponents: ['pip'], seed: 300 }),
      'You',
    );
    const ginInt = (gin as unknown as { ginState: GinRummyState }).ginState;
    ginInt.phase = 'drawing';
    ginInt.firstUpcardPhase = undefined;
    ginInt.activePlayerIndex = 0;
    if (!ginInt.players[0].hand.some((c) => c.id === 'diamonds-13')) {
      ginInt.players[0].hand[0] = card('diamonds', 13);
    }

    const preDrawPreview = gin.selectHandCard('diamonds-13');
    expect(preDrawPreview?.canCommit).toBe(false);
    expect(preDrawPreview?.actionLabel).toBe('Hold K♦ — Draw First');

    // Draw from Stock -> selected K♦ automatically upgrades to "Discard K♦"!
    expect(gin.handlePondClick()).not.toBeNull();
    expect(gin.getSelectedCardId()).toBe('diamonds-13');
    expect(gin.getSelectedActionLabel()).toBe('Discard K♦');
    expect(gin.getVisualState().selectedCardPreview?.canCommit).toBe(true);
    expect(gin.getVisualState().diegeticPrompt).not.toMatch(BANNED_GRAMMAR);

    const discardKRes = gin.commitSelectedCard();
    expect(discardKRes).not.toBeNull();
    expect(discardKRes?.flight?.card.id).toBe('diamonds-13');
    expect(gin.getSelectedCardId()).toBeUndefined();

    // --- D. GO FISH: "Ask Barnaby for Aces", Hook ×2 live update, and 3P rival target switch ("Ask Vesper for Aces") ---
    const gf = new MultiGameController(
      baseConfig({
        gameId: 'go_fish',
        variantId: 'club',
        playerCount: 3,
        opponents: ['barnaby', 'vesper'],
        seed: 400,
      }),
      'You',
    );
    const gfSt = gf.getGoFishAnalyticsPair()!.state;
    gfSt.activePlayerIndex = 0;
    gfSt.phase = 'awaiting_ask';
    gfSt.players[0].hand = [card('spades', 14), card('hearts', 9)];
    gfSt.players[1].hand = [card('clubs', 14), card('diamonds', 5)]; // Captain Barnaby
    gfSt.players[2].hand = [card('hearts', 14), card('clubs', 8)];    // Vesper

    expect(gf.setGoFishTarget(gfSt.players[1].id)).toBe(true);
    const askBarnaby = gf.selectHandCard('spades-14');
    expect(askBarnaby?.actionLabel).toBe('Ask Gus for Aces');
    expect(gf.getVisualState().selectedCardId).toBe('spades-14');
    expect(gf.getVisualState().selectedActionLabel).toBe('Ask Gus for Aces');

    // Arm Call the Hook ×2 -> label reflects Hook wager live
    gf.handlePrimaryCoinClick();
    expect(gf.getVisualState().selectedActionLabel).toBe('Ask Gus for Aces (Hook ×2)');
    gf.handlePrimaryCoinClick(); // disarm
    expect(gf.getVisualState().selectedActionLabel).toBe('Ask Gus for Aces');

    // Switch target to Cleo without premature commit -> label updates to "Ask Cleo for Aces"
    expect(gf.setGoFishTarget(gfSt.players[2].id)).toBe(true);
    expect(gf.getVisualState().selectedActionLabel).toBe('Ask Cleo for Aces');

    const askRes = gf.commitSelectedCard();
    expect(askRes).not.toBeNull();
  });

  it('5. Two-Step Card Confirm Mode (setTwoStepCardConfirm) prevents accidental wrong-card plays on tight fans', () => {
    const c8 = new MultiGameController(
      baseConfig({ gameId: 'crazy_eights', variantId: 'classic', opponents: ['barnaby'], seed: 55 }),
      'You',
    );
    const c8Int = (c8 as unknown as { crazyState: CrazyEightsState }).crazyState;
    c8Int.phase = 'playing';
    c8Int.activePlayerIndex = 0;
    c8Int.activeSuit = 'spades';
    c8Int.discardPile = [card('spades', 5)];
    c8Int.players[0].hand = [card('spades', 12), card('spades', 9), card('hearts', 3)];

    c8.setTwoStepCardConfirm(true);
    expect(c8.isTwoStepCardConfirmEnabled()).toBe(true);

    // 1st tap on Q♠ stages & previews "Play Q♠" WITHOUT playing it yet!
    const stage1 = c8.handleHandCardClick('spades-12');
    expect(stage1).not.toBeNull();
    expect(stage1?.flight).toBeUndefined();
    expect(c8.getVisualState().humanHand).toHaveLength(3);
    expect(c8.getSelectedCardId()).toBe('spades-12');
    expect(c8.getSelectedActionLabel()).toBe('Play Q♠');

    // Player realizes they meant 9♠ next to it -> tapping 9♠ switches selection to "Play 9♠" instead of firing wrong card!
    const stage2 = c8.handleHandCardClick('spades-9');
    expect(stage2?.flight).toBeUndefined();
    expect(c8.getVisualState().humanHand).toHaveLength(3);
    expect(c8.getSelectedCardId()).toBe('spades-9');
    expect(c8.getSelectedActionLabel()).toBe('Play 9♠');

    // Tapping an illegal card (3♥) rejects immediately with clear rule reason (never stages an unplayable card!)
    expect(c8.handleHandCardClick('hearts-3')).toBeNull();
    expect(c8.getLastRejection()?.cardId).toBe('hearts-3');

    // 2nd tap on already-staged 9♠ commits the play!
    const commit9 = c8.handleHandCardClick('spades-9');
    expect(commit9?.flight?.card.id).toBe('spades-9');
    expect(c8.getVisualState().humanHand).toHaveLength(2);
    expect(c8.getSelectedCardId()).toBeUndefined();
  });

  it('6. Adversarial Boundary, Error-Path & Fuzz Hardening: empty/null/NaN/Infinity inputs, clamping, 0-card/1-card hands, CPU-turn previews & startNextHand reset', () => {
    const ctrl = new MultiGameController(
      baseConfig({ gameId: 'crazy_eights', variantId: 'classic', opponents: ['vesper'], seed: 909 }),
      'You',
    );
    while (ctrl.isCpuTurn() && !ctrl.isRoundOrMatchOver()) {
      ctrl.stepCpuTurn();
    }

    const before = ctrl.getVisualState().humanHand.map((h) => h.card.id);
    expect(before.length).toBeGreaterThan(2);

    // 1) Invalid reorder inputs return null and never corrupt hand order
    expect(ctrl.reorderHandCard('', 0)).toBeNull();
    expect(ctrl.reorderHandCard('   ', 1)).toBeNull();
    expect(ctrl.reorderHandCard('nonexistent-card', 1)).toBeNull();
    expect(ctrl.reorderHandCard(before[0], Number.NaN)).toBeNull();
    expect(ctrl.reorderHandCard(before[0], Number.POSITIVE_INFINITY)).toBeNull();
    expect(ctrl.reorderHandCard(before[0], Number.NEGATIVE_INFINITY)).toBeNull();
    expect(ctrl.setCustomHandOrder(['bogus-1', 'bogus-2'])).toBeNull();
    expect(ctrl.hasCustomHandOrder()).toBe(false);
    expect(ctrl.getVisualState().humanHand.map((h) => h.card.id)).toEqual(before);

    // 2) Extreme negative, huge positive, and fractional indices clamp & round safely
    const toEnd = ctrl.reorderHandCard(before[0], 9999)!;
    expect(toEnd[toEnd.length - 1]).toBe(before[0]);

    const toFront = ctrl.reorderHandCard(before[0], -500)!;
    expect(toFront[0]).toBe(before[0]);

    const fractional = ctrl.reorderHandCard(before[0], 1.7)!; // Math.round(1.7) === 2
    expect(fractional[2]).toBe(before[0]);

    // Partial setCustomHandOrder conserves all cards (appends omitted live cards cleanly)
    const partial = ctrl.setCustomHandOrder([fractional[fractional.length - 1], fractional[0]])!;
    expect(partial).toHaveLength(before.length);
    expect(partial[0]).toBe(fractional[fractional.length - 1]);
    expect(partial[1]).toBe(fractional[0]);
    expect(new Set(partial).size).toBe(before.length);

    // 3) Invalid selectHandCard / previewCardAction / empty commitSelectedCard
    expect(ctrl.previewCardAction('')).toBeNull();
    expect(ctrl.previewCardAction('bogus-card')).toBeNull();
    expect(ctrl.selectHandCard('bogus-card')).toBeNull();
    ctrl.clearSelectedCard();
    expect(ctrl.getSelectedCardId()).toBeUndefined();
    expect(ctrl.commitSelectedCard()).toBeNull();
    expect(ctrl.getLastRejection()?.reason).toContain('Select a card');

    // 4) 1-card Classic War hand & 0-card empty hand boundaries
    const classicWar = new MultiGameController(
      baseConfig({ gameId: 'classic_war', variantId: 'classic', seed: 12 }),
      'You',
    );
    const loneId = classicWar.getVisualState().humanHand[0].card.id;
    expect(classicWar.getVisualState().humanHand[0].faceDown).toBe(true);
    expect(classicWar.reorderHandCard(loneId, 5)).toEqual([loneId]);
    expect(classicWar.selectHandCard(loneId)?.actionLabel).toMatch(/^(Flip|Play) /);

    const warInt = (classicWar as unknown as { warState: WarState }).warState;
    warInt.players[0].reserve = [];
    expect(classicWar.reorderHandCard(loneId, 0)).toBeNull();
    expect(classicWar.getSelectedCardId()).toBeUndefined();

    // 5) Reordering allowed during CPU turn + CPU-turn preview clearly indicates waiting for rival
    const gin = new MultiGameController(
      baseConfig({ gameId: 'gin_rummy', variantId: 'standard', opponents: ['barnaby'], seed: 44 }),
      'You',
    );
    const ginInt = (gin as unknown as { ginState: GinRummyState }).ginState;
    ginInt.phase = 'drawing';
    ginInt.activePlayerIndex = 1; // CPU turn!
    const ginHand = gin.getVisualState().humanHand.map((h) => h.card.id);
    expect(gin.reorderHandCard(ginHand[ginHand.length - 1], 0)).not.toBeNull();
    const cpuTurnPreview = gin.selectHandCard(ginHand[0]);
    expect(cpuTurnPreview?.canCommit).toBe(false);
    expect(cpuTurnPreview?.actionLabel).toContain('Gus’s Turn');
    expect(cpuTurnPreview?.illegalReason).toContain('Wait for Gus');
    expect(gin.commitSelectedCard()).toBeNull();

    // 6) startNextHand() clears stale custom hand order and stale selectedCardId
    ginInt.phase = 'hand_over';
    gin.startNextHand();
    expect(gin.hasCustomHandOrder()).toBe(false);
    expect(gin.getSelectedCardId()).toBeUndefined();
  });

  it('7. Regression: Undo after multi-card / adjacent-front-card removal (Hearts Pass-3 slots 0..2 & multi-turn plays) restores exact front slots', () => {
    const hrt = new MultiGameController(
      baseConfig({
        gameId: 'hearts',
        variantId: 'classic',
        playerCount: 4,
        opponents: ['aldous', 'bramwell', 'mochi'],
        seed: 8888,
      }),
      'You',
    );

    const initial = hrt.getVisualState().humanHand.map((h) => h.card.id);
    // Arrange a custom order moving the back 3 cards to slots 0, 1, 2
    hrt.reorderHandCard(initial[12], 0);
    hrt.reorderHandCard(initial[11], 1);
    hrt.reorderHandCard(initial[10], 2);
    const customBeforePass = hrt.getVisualState().humanHand.map((h) => h.card.id);
    expect(customBeforePass.slice(0, 3)).toEqual([initial[12], initial[11], initial[10]]);

    // Pass the 3 adjacent FRONT cards (indices 0, 1, 2)!
    hrt.handleHandCardClick(customBeforePass[0]);
    hrt.handleHandCardClick(customBeforePass[1]);
    hrt.handleHandCardClick(customBeforePass[2]);
    expect(hrt.handlePassEnvelopeClick()).not.toBeNull();

    // Anti-peek fairness lock: Undo is disabled immediately after sealing Pass-3 so you cannot peek at incoming cards and re-pass!
    expect(hrt.canUndo()).toBe(false);
    expect(hrt.undo()).toBe(false);

    // Multi-card adjacent-front-card Undo restoration: Go Fish slamming a 3-card Trio from front slots [0, 1, 2] + Undo restores exact [0, 1, 2] front slots!
    const gfFront = new MultiGameController(
      baseConfig({ gameId: 'go_fish', variantId: 'club', opponents: ['barnaby'], interactiveTableMode: true, seed: 888 }),
      'You',
    );
    const gfFrontSt = gfFront.getGoFishAnalyticsPair()!.state;
    gfFrontSt.activePlayerIndex = 0;
    gfFrontSt.phase = 'awaiting_ask';
    gfFrontSt.players[0].hand = [
      card('spades', 9),
      card('hearts', 9),
      card('diamonds', 9),
      card('clubs', 4),
      card('spades', 11),
      card('hearts', 13),
    ];
    gfFrontSt.players[1].hand = [card('clubs', 2), card('diamonds', 5)];
    const customFront6 = [
      'spades-9',
      'hearts-9',
      'diamonds-9',
      'hearts-13',
      'clubs-4',
      'spades-11',
    ];
    expect(gfFront.setCustomHandOrder(customFront6)).toEqual(customFront6);
    expect(gfFront.handleGoFishSlamMeld(9)).not.toBeNull();
    expect(gfFront.getVisualState().humanHand.map((h) => h.card.id)).toEqual([
      'hearts-13',
      'clubs-4',
      'spades-11',
    ]);
    expect(gfFront.undo()).toBe(true);
    expect(gfFront.getVisualState().humanHand.map((h) => h.card.id)).toEqual(customFront6);

    // Also test sequential 2-turn front-card plays + double Undo in Tactical War
    const war = new MultiGameController(
      baseConfig({ gameId: 'classic_war', variantId: 'tactical', opponents: ['barnaby'], seed: 313 }),
      'You',
    );
    const warInit = war.getVisualState().humanHand.map((h) => h.card.id);
    const warCustom = war.reorderHandCard(warInit[2], 0)!;
    const turn1Front = warCustom[0];
    const turn2Front = warCustom[1];

    expect(war.handleHandCardClick(turn1Front)).not.toBeNull();
    const afterTurn1 = war.getVisualState().humanHand.map((h) => h.card.id);
    expect(afterTurn1[0]).toBe(turn2Front);
    expect(war.handleHandCardClick(turn2Front)).not.toBeNull();

    expect(war.undo()).toBe(true);
    expect(war.getVisualState().humanHand.map((h) => h.card.id)).toEqual(afterTurn1);
    expect(war.undo()).toBe(true);
    expect(war.getVisualState().humanHand.map((h) => h.card.id)).toEqual(warCustom);
  });

  it('8. Regression: Go Fish twoStepCardConfirm stages auto-seeded ranks[0] and split pairs without premature ask, and Gin Rummy handleKnockWithCard honors exact chosen discard', () => {
    // --- A. Go Fish twoStepCardConfirm on auto-seeded ranks[0] & split-pair switching ---
    const gf = new MultiGameController(
      baseConfig({ gameId: 'go_fish', variantId: 'club', opponents: ['barnaby'], seed: 515 }),
      'You',
    );
    const gfSt = gf.getGoFishAnalyticsPair()!.state;
    gfSt.activePlayerIndex = 0;
    gfSt.phase = 'awaiting_ask';
    gfSt.players[0].hand = [card('clubs', 4), card('spades', 7), card('hearts', 7)];
    gfSt.players[1].hand = [card('diamonds', 4), card('clubs', 7), card('spades', 11)];

    // Split the pair of 7s in custom order
    gf.reorderHandCard('hearts-7', 0); // ['hearts-7', 'clubs-4', 'spades-7']
    gf.setTwoStepCardConfirm(true);

    // 1st tap on auto-seeded lowest rank (clubs-4) MUST stage clubs-4 without firing ask yet!
    const historyLenBefore = gfSt.history.length;
    const tapLowest1 = gf.handleHandCardClick('clubs-4');
    expect(tapLowest1).not.toBeNull();
    expect(gf.getGoFishAnalyticsPair()!.state.history.length).toBe(historyLenBefore);
    expect(gf.getSelectedCardId()).toBe('clubs-4');
    expect(gf.getSelectedActionLabel()).toBe('Ask Gus for 4s');

    // Switch to spades-7, then switch to sibling hearts-7 -> neither switches may auto-fire!
    gf.handleHandCardClick('spades-7');
    expect(gf.getSelectedCardId()).toBe('spades-7');
    expect(gf.getGoFishAnalyticsPair()!.state.history.length).toBe(historyLenBefore);

    gf.handleHandCardClick('hearts-7');
    expect(gf.getSelectedCardId()).toBe('hearts-7');
    expect(gf.getGoFishAnalyticsPair()!.state.history.length).toBe(historyLenBefore);

    // 2nd tap on already-selected hearts-7 commits the Ask!
    const commitAsk = gf.handleHandCardClick('hearts-7');
    expect(commitAsk).not.toBeNull();
    expect(gf.getGoFishAnalyticsPair()!.state.history.length).toBeGreaterThan(historyLenBefore);

    // --- B. Gin Rummy handleKnockWithCard & explicitSelectedCardId Knock ---
    const gin = new MultiGameController(
      baseConfig({ gameId: 'gin_rummy', variantId: 'standard', opponents: ['pip'], seed: 616 }),
      'You',
    );
    const ginInt = (gin as unknown as { ginState: GinRummyState }).ginState;
    ginInt.phase = 'discarding';
    ginInt.activePlayerIndex = 0;
    ginInt.knockLimit = 10;
    ginInt.justPickedDiscardId = 'clubs-11';
    // 3 melds (9 cards) + clubs-2 (2 pts) + diamonds-12 (10 pts) -> discarding diamonds-12 leaves 2 pts; discarding clubs-11 is forbidden same-turn pickup; discarding spades-3 breaks run (leaves 21 pts > 10)!
    ginInt.players[0].hand = [
      card('spades', 3),
      card('spades', 4),
      card('spades', 5),
      card('hearts', 7),
      card('hearts', 8),
      card('hearts', 9),
      card('diamonds', 9),
      card('clubs', 9),
      card('spades', 9),
      card('clubs', 11),
      card('diamonds', 12),
    ];

    // Dragging forbidden justPickedDiscardId onto Knock rejects clearly without knocking
    expect(gin.handleKnockWithCard('clubs-11')).toBeNull();
    expect(gin.getLastRejection()?.cardId).toBe('clubs-11');
    expect(gin.isRoundOrMatchOver()).toBe(false);

    // Dragging a run card (spades-3) that leaves >10 deadwood onto Knock rejects clearly instead of silently discarding another card
    expect(gin.handleKnockWithCard('spades-3')).toBeNull();
    expect(gin.getLastRejection()?.cardId).toBe('spades-3');
    expect(gin.isRoundOrMatchOver()).toBe(false);

    // Now replace clubs-11 (clear justPickedDiscardId) so BOTH clubs-11 and diamonds-12 are legal 10-pt knock discards (each leaving the other = 10 deadwood <= 10!)
    ginInt.justPickedDiscardId = undefined;
    // Explicitly select diamonds-12 and trigger handlePrimaryCoinClick -> MUST discard diamonds-12 (the player's selected card, NOT clubs-11)!
    gin.selectHandCard('diamonds-12');
    const knockRes = gin.handlePrimaryCoinClick();
    expect(knockRes).not.toBeNull();
    expect(knockRes?.flight?.card.id).toBe('diamonds-12');
    expect(gin.isRoundOrMatchOver()).toBe(true);
  });

  it('9. End-to-End Scene & Chrome Integration: 2-Tier Portrait (390x844) drag stability, shuffleOwnFan/startNextHand sync in CardInstancedPool, and ParlorTableChrome preview labels', () => {
    const canvasSpy = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockImplementation((() => null) as unknown as typeof HTMLCanvasElement.prototype.getContext);
    // 1. Verify 2-tier Mobile Portrait (390x844) CardInstancedPool keeps exact 0..N-1 slot order on drag start & clears custom order on shuffleOwnFan/setHandSortMode
    const scene = new THREE.Scene();
    const pool = new CardInstancedPool(scene, 2);
    const cam = new THREE.PerspectiveCamera(48, 390 / 844, 0.06, 22);
    cam.position.set(0, 1.70, 1.36);
    cam.lookAt(0, 0.01, -0.06);
    cam.updateMatrixWorld(true);
    cam.updateProjectionMatrix();
    const rect = {
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: 390,
      bottom: 844,
      width: 390,
      height: 844,
      toJSON: () => ({}),
    } as DOMRect;
    pool.setViewportAndFocus(390, 844, true);

    const om = new MultiGameController(
      baseConfig({ gameId: 'old_maid', variantId: 'classic', playerCount: 2, opponents: ['vesper'], seed: 71 }),
      'You',
    );
    const omInt = (om as unknown as { oldMaidState: OldMaidState }).oldMaidState;
    omInt.phase = 'playing';
    omInt.activePlayerIndex = 0;
    omInt.players[0].hand = [
      card('clubs', 2),
      card('diamonds', 5),
      card('spades', 5),
      card('clubs', 7),
      card('diamonds', 9),
      card('hearts', 9),
      card('spades', 11),
      { id: OLD_MAID_CARD_ID, suit: 'spades', rank: 12 },
    ];
    om.setHandSortMode('rank');

    const restVis = om.getVisualState();
    pool.syncVisualState(restVis, cam);
    const restBounds = pool.getHandCardScreenBounds(cam, rect);
    expect(restBounds.map((b) => b.cardId)).toEqual(restVis.humanHand.map((h) => h.card.id));

    // Starting a drag by 0px MUST NOT teleport any card between Row 0 and Row 1!
    pool.setDraggedHandCard('clubs-7', { x: 0, y: 0, space: 'pixels' });
    pool.syncVisualState(restVis, cam);
    const dragZeroBounds = pool.getHandCardScreenBounds(cam, rect);
    expect(dragZeroBounds.map((b) => `${b.cardId}:r${b.row}`)).toEqual(
      restBounds.map((b) => `${b.cardId}:r${b.row}`),
    );
    // Commit a live 3D drag reorder directly from a fresh controller state (hasCustomHandOrder: false) -> must return committed array without throwing!
    pool.setDraggedHandCard(OLD_MAID_CARD_ID, { x: -160, y: -110, space: 'pixels' }, 0);
    pool.syncVisualState(restVis, cam);
    const committedFromPool = pool.commitDraggedHandReorder();
    expect(committedFromPool).not.toBeNull();
    expect(committedFromPool![0]).toBe(OLD_MAID_CARD_ID);
    om.setCustomHandOrder(committedFromPool);
    pool.syncVisualState(om.getVisualState(), cam);
    expect(pool.getCustomHandOrder()?.[0]).toBe(OLD_MAID_CARD_ID);

    om.shuffleOwnFan();
    const shuffledVis = om.getVisualState();
    expect(shuffledVis.hasCustomHandOrder).toBe(false);
    pool.syncVisualState(shuffledVis, cam);
    expect(pool.getCustomHandOrder()).toBeNull();
    expect(pool.getHandCardScreenBounds(cam, rect).map((b) => b.cardId)).toEqual(
      shuffledVis.humanHand.map((h) => h.card.id),
    );
    pool.dispose();
    canvasSpy.mockRestore();

    // 2. Verify ParlorTableChrome renders "Sort • Custom", exact hoverPreview & stagedCard action labels across desktop & mobile
    const uiRoot = document.createElement('div');
    const noopCallbacks: ParlorTableChromeCallbacks = {
      onReturnLobby: () => {},
      onOpenFolio: () => {},
      onCycleSort: () => {},
      onToggleHintPopover: () => {},
      onUndo: () => {},
      onToggleLogPopover: () => {},
      onClosePopover: () => {},
      onClaimTram: () => {},
      onHandCard: () => {},
      onPond: () => {},
      onPrimaryCoin: () => {},
      onRivalSeat: () => {},
      onRivalBlindSlot: () => {},
      onWildSuit: () => {},
      onCenterCard: () => {},
      onTableStack: () => {},
      onPassEnvelope: () => {},
    };

    const hrt = new MultiGameController(
      baseConfig({ gameId: 'hearts', variantId: 'classic', playerCount: 4, seed: 100 }),
      'You',
    );
    const baseHrt = createInitialHeartsState(
      {
        mode: 'classic',
        opponents: ['barnaby', 'vesper', 'pip'],
        difficulty: 'club',
        targetMode: 'standard',
        seed: 100,
      },
      'You',
    );
    baseHrt.phase = 'playing';
    baseHrt.trickNumber = 3;
    baseHrt.activePlayerIndex = 0;
    baseHrt.currentTrick = [{ playerId: 'cpu-1', seatIndex: 1, card: card('spades', 14) }];
    baseHrt.players[0].hand = [card('spades', 12), card('spades', 5), card('hearts', 10)];
    (hrt as unknown as { heartsState: HeartsState }).heartsState = baseHrt;
    hrt.reorderHandCard('hearts-10', 0);

    // Desktop Hover over Q♠ -> Whisper Pill & Primary Blade immediately preview "Play Q♠"!
    const hoverQ = hrt.previewCardAction('spades-12');
    renderParlorTableChrome(
      uiRoot,
      {
        visual: hrt.getVisualState(),
        stagedCard: null,
        hoverPreview: hoverQ,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
      },
      noopCallbacks,
    );
    expect(uiRoot.querySelector('[data-testid="console-sort"]')?.textContent).toContain(
      'Sort • Custom',
    );
    const pillHoverQ = uiRoot.querySelector<HTMLElement>('[data-testid="turn-whisper-pill"]')!;
    expect(pillHoverQ.dataset.selectedCardId).toBe('spades-12');
    expect(pillHoverQ.dataset.previewAction).toBe('Play Q♠');
    expect(pillHoverQ.textContent).toContain('Play Q♠');
    expect(uiRoot.querySelector('[data-testid="console-primary-cta"]')?.textContent).toContain(
      'Play Q♠ ▸',
    );

    // Desktop Hover over illegal 10♥ -> Whisper Pill warns "Cannot Play 10♥: Must follow Spades (♠)!"
    const hoverIllegal = hrt.previewCardAction('hearts-10');
    renderParlorTableChrome(
      uiRoot,
      {
        visual: hrt.getVisualState(),
        stagedCard: null,
        hoverPreview: hoverIllegal,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
      },
      noopCallbacks,
    );
    const pillIllegal = uiRoot.querySelector<HTMLElement>('[data-testid="turn-whisper-pill"]')!;
    expect(pillIllegal.dataset.selectedCardId).toBe('hearts-10');
    expect(pillIllegal.dataset.previewAction).toBe('Cannot Play 10♥');
    expect(pillIllegal.textContent).toContain('Cannot Play 10♥: Must follow Spades (♠)!');
  });
});
