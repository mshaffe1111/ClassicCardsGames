// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { MultiGameController } from '../../src/games/MultiGameController';
import { buildGoFishPondStatement, formatStatementCard } from '../../src/games/ActionStatementEngine';
import { BroadcastDirector } from '../../src/presentation/BroadcastDirector';
import { renderBroadcastChromeMarkup } from '../../src/presentation/BroadcastChrome';
import { renderParlorTableChrome } from '../../src/ui/ParlorTableChrome';
import { applyCrazyEightsAction, createInitialCrazyEightsState } from '../../src/games/crazy-eights/rules';
import { applyGinRummyAction, createInitialGinRummyState } from '../../src/games/gin-rummy/rules';
import { applyOldMaidAction, createInitialOldMaidState, OLD_MAID_CARD_ID } from '../../src/games/old-maid/rules';
import type { Card, Rank, Suit } from '../../src/core/types';

function c(suit: Suit, rank: Rank, id?: string): Card {
  return { id: id ?? `${suit}-${rank}`, suit, rank };
}

describe('All-8-Games Zero Hidden-Card Leaks, Concise Flow & Single-Cut Go Fish Guardrails', () => {
  it('1. Go Fish: NEVER leaks CPU pond-drawn card in ActionStatement, BroadcastDirector inlineCardLabels, rendered HTML, recentPlays, or publicHistory — and emits ZERO "DRAWS FROM POND" banner', () => {
    // A. Direct defense-in-depth unit lock on buildGoFishPondStatement + BroadcastDirector.setActionStatement
    const secretCard = c('clubs', 7, 'clubs-7');
    const pondStmt = buildGoFishPondStatement({
      seq: 77,
      actorSeatId: 'cpu-1',
      actorName: 'Gus',
      drawnCard: secretCard,
    });
    expect(pondStmt.inlineCardLabels).toBeUndefined();
    expect(pondStmt.highlightCardIds).toBeUndefined();
    expect(pondStmt.goFishExchange?.transferredCards).toEqual([]);
    expect(pondStmt.goFishExchange?.askedRank).not.toBe(7);

    const dir = new BroadcastDirector();
    const state = dir.setActionStatement(pondStmt as unknown as Parameters<BroadcastDirector['setActionStatement']>[0], 1_000);
    expect(state?.inlineCardLabels).toBeNull();
    const html = renderBroadcastChromeMarkup(dir.getRenderState(1_050));
    expect(html).not.toContain('7♣');

    // B. Live 3-player Go Fish CPU-vs-CPU MISS ("Go Fish!") -> atomic silent face-down pond pull, ZERO card leak, ONE clean cut to Target!
    const ctrl = new MultiGameController(
      {
        gameId: 'go_fish',
        variantId: 'classic',
        playerCount: 3,
        opponents: ['barnaby', 'chameleon'],
        difficulty: 'club',
        seed: 71001,
      },
      'You',
    );
    const gfSt = ctrl.getGoFishAnalyticsPair()!.state;
    gfSt.activePlayerIndex = 1; // Gus asks Camille
    gfSt.phase = 'awaiting_ask';
    gfSt.players[0].hand = []; // Force Gus -> Camille
    gfSt.players[1].hand = [c('diamonds', 8, 'd-8')];
    gfSt.players[2].hand = [c('hearts', 4, 'h-4')]; // Camille has NO 8s!
    const secretPondCard = c('clubs', 11, 'c-11'); // Jack of Clubs (not 8!)
    gfSt.pond = [secretPondCard, c('spades', 3, 's-3')];

    // Beat 1: Gus asks Camille on 0° Asker cam (Stage 8 concise phrasing)
    const beat1 = ctrl.stepCpuTurn({ splitLiveBeats: true });
    expect(beat1.actionStatement?.headline).toBe('GUS ▸ CAMILLE: "GOT ANY 8s?"');
    expect(ctrl.isGoFishDirectFollowupStep()).toBe(true);

    // Beat 2: Camille answers "Go Fish!" AND Gus draws secret J♣ face-down atomically (no 3rd "DRAWS FROM POND" step!)
    const beat2 = ctrl.stepCpuTurn({ splitLiveBeats: true });
    const vis2 = ctrl.getVisualState();
    const secretBadge = formatStatementCard(secretPondCard); // 'J♣'
    expect(beat2.actionStatement?.headline).toBe('CAMILLE: "GO FISH!"');
    expect(beat2.actionStatement?.headline).not.toContain('POND');
    expect(beat2.actionStatement?.headline).not.toContain(secretBadge);
    expect(beat2.actionStatement?.inlineCardLabels ?? []).not.toContain(secretBadge);
    expect(beat2.actionStatement?.highlightCardIds ?? []).not.toContain(secretPondCard.id);
    expect(beat2.flights?.some((f) => f.from === 'pond' && f.faceUp === false)).toBe(true);
    expect(beat2.flights?.some((f) => f.from === 'pond' && f.faceUp === true)).toBe(false);
    expect(vis2.northStarTelemetry?.recommendedCameraBeat?.actorSeatId).toBe('cpu-2');
    expect(vis2.northStarTelemetry?.recommendedCameraBeat?.goFishFocusRole).toBe('target');
    // Zero card leak in recentPlays or history
    for (const rp of ctrl.getRecentPlays()) {
      expect(rp.summary).not.toContain(secretBadge);
      expect(rp.summary).not.toMatch(/\bJack\b/i);
    }

    // C. Live 2-player Go Fish: Hero replies "Go Fish!" -> CPU draws silently with ZERO "DRAWS FROM POND" banner & ZERO card leak!
    const ctrl2p = new MultiGameController(
      {
        gameId: 'go_fish',
        variantId: 'classic',
        playerCount: 2,
        opponents: ['barnaby'],
        difficulty: 'club',
        seed: 71002,
        interactiveTableMode: true,
      },
      'You',
    );
    const st2p = ctrl2p.getGoFishAnalyticsPair()!.state;
    st2p.activePlayerIndex = 1;
    st2p.phase = 'awaiting_human_reply';
    st2p.pendingHumanReply = { askerId: 'cpu-1', askerName: 'Gus', rank: 9, callHook: false };
    st2p.players[0].hand = [c('hearts', 2, 'h-2')];
    st2p.players[1].hand = [c('diamonds', 9, 'd-9')];
    const secret2pCard = c('spades', 13, 's-13'); // K♠
    st2p.pond = [secret2pCard, c('clubs', 5, 'c-5')];

    ctrl2p.handleGoFishHumanReply();
    expect(ctrl2p.isGoFishDirectFollowupStep()).toBe(true);
    const silentPondStep = ctrl2p.stepCpuTurn({ splitLiveBeats: true });
    expect(silentPondStep.actionStatement).toBeNull();
    expect(silentPondStep.flights?.some((f) => f.from === 'pond' && f.faceUp === false)).toBe(true);
    for (const rp of ctrl2p.getRecentPlays()) {
      expect(rp.summary).not.toContain('K♠');
      expect(rp.summary).not.toMatch(/\bKing\b/i);
    }
  });

  it('2. Crazy Eights: CPU face-down draw NEVER leaks playable/no-match state and routine 1-card draw emits ZERO banner', () => {
    const c8 = createInitialCrazyEightsState(
      {
        mode: 'classic',
        playerCount: 2,
        opponents: ['vesper'],
        difficulty: 'club',
        targetMode: 'quick',
        seed: 71003,
      },
      'You',
    );
    c8.activePlayerIndex = 1;
    c8.phase = 'playing';
    c8.discardPile = [c('spades', 10)];
    c8.activeSuit = 'spades';
    c8.players[1].hand = [c('hearts', 4)];
    // Top of stock (pop()) is a playable spade!
    c8.stock = [c('clubs', 2), c('spades', 6)];
    const afterCpuDraw = applyCrazyEightsAction(c8, { type: 'DRAW', actorId: 'cpu-1' });
    expect(afterCpuDraw.headline).toBe('');
    expect(afterCpuDraw.detail).toBe('');
    expect(afterCpuDraw.headline).not.toMatch(/playable|match|6♠/i);
    expect(afterCpuDraw.detail).not.toMatch(/playable|match|6♠/i);
  });

  it('3. Gin Rummy: CPU Stock draw NEVER leaks drawn card or "weighs a discard" and emits ZERO "DRAWS STOCK" banner', () => {
    const gin = createInitialGinRummyState(
      {
        mode: 'standard',
        opponent: 'vesper',
        difficulty: 'club',
        targetMode: 'quick',
        seed: 71004,
      },
      'You',
    );
    gin.activePlayerIndex = 1;
    gin.phase = 'drawing';
    gin.firstUpcardPhase = undefined;
    const secretTop = c('hearts', 13, 'secret-kh');
    gin.stock.push(secretTop);
    const afterDraw = applyGinRummyAction(gin, { type: 'DRAW_STOCK', actorId: 'cpu-1' });
    expect(afterDraw.headline).toBe('');
    expect(afterDraw.detail).toBe('');
    const lastEv = afterDraw.history[afterDraw.history.length - 1];
    expect(lastEv.card).toBeUndefined();
    expect(lastEv.message).not.toContain('K♥');
  });

  it('4. Old Maid: CPU-vs-CPU blind draw NEVER leaks Q♠ or drawn card, and spectator X-Ray stays locked off while Human holds cards', () => {
    const om = createInitialOldMaidState(
      {
        mode: 'tell_hunter',
        playerCount: 3,
        opponents: ['barnaby', 'vesper'],
        difficulty: 'club',
        targetMode: 'quick',
        seed: 71005,
      },
      'You',
    );
    om.activePlayerIndex = 1; // cpu-1 draws from donor (whoever is counter-clockwise with cards)
    om.players[0].hand = [c('hearts', 2), c('clubs', 5)]; // Human still in hand!
    om.players[1].hand = [c('diamonds', 3), c('spades', 9)];
    om.players[2].hand = [c('spades', 12, OLD_MAID_CARD_ID), c('clubs', 7)];
    // Make cpu-2 draw from cpu-1? Counter-clockwise of idx 2 is idx 1; counter-clockwise of idx 1 is idx 0.
    // Set activePlayerIndex = 2 so donor is idx 1 (CPU -> CPU!), give cpu-1 the Q♠!
    om.activePlayerIndex = 2;
    om.players[1].hand = [c('spades', 12, OLD_MAID_CARD_ID), c('diamonds', 3)];
    om.players[2].hand = [c('clubs', 7), c('hearts', 10)];

    const afterPick = applyOldMaidAction(om, { type: 'PICK_SLOT', actorId: 'cpu-2', slotIndex: 0 });
    const lastEv = afterPick.history[afterPick.history.length - 1];
    expect(lastEv.card).toBeUndefined();
    expect(lastEv.message).not.toMatch(/Q♠|Queen|Old Maid/i);
    expect(afterPick.headline).not.toMatch(/Q♠|Queen|Old Maid/i);
    expect(afterPick.detail).not.toMatch(/Q♠|Queen|Old Maid/i);
  });

  it('5. Poker & Blackjack: Zero hidden rival hole cards or dealer hole card leaked mid-hand, and zero "deciding"/"acting" filler prompts', () => {
    const pkCtrl = new MultiGameController(
      {
        gameId: 'poker_holdem',
        variantId: 'no_limit',
        playerCount: 3,
        opponents: ['barnaby', 'vesper'],
        difficulty: 'club',
        seed: 71006,
      },
      'You',
    );
    const pkVis = pkCtrl.getVisualState();
    for (const rv of pkVis.rivals) {
      expect(rv.revealedHoleCards).toBeUndefined();
    }
    if (!pkVis.isHumanTurn) {
      expect(pkVis.diegeticPrompt ?? '').not.toMatch(/deciding|studying/i);
    }

    const bjCtrl = new MultiGameController(
      {
        gameId: 'blackjack',
        variantId: 'las_vegas',
        playerCount: 3,
        opponents: ['barnaby', 'vesper'],
        difficulty: 'club',
        seed: 71007,
      },
      'You',
    );
    bjCtrl.blackjackDeal();
    const bjVis = bjCtrl.getVisualState();
    const dealerHole = bjVis.centerCards.find((cc) => cc.id.includes('hole'));
    if (dealerHole) {
      expect(dealerHole.faceUp).toBe(false);
    }
    expect(bjVis.diegeticPrompt ?? '').not.toMatch(/\bacting\b|studying/i);
  });

  it('6. ParlorTableChrome: NEVER renders "is studying his/her cards closely" or "turn…" whisper during CPU turns', () => {
    const ctrl = new MultiGameController(
      {
        gameId: 'hearts',
        variantId: 'classic',
        playerCount: 4,
        opponents: ['barnaby', 'vesper', 'mochi'],
        difficulty: 'club',
        seed: 71008,
      },
      'You',
    );
    const vis = ctrl.getVisualState();
    const customVis = {
      ...vis,
      isHumanTurn: false,
      diegeticPrompt: '',
      rivals: vis.rivals.map((r, idx) => ({
        ...r,
        isActiveTurn: idx === 0,
        isDeliberatingHeavy: idx === 0,
      })),
    };
    const host = document.createElement('div');
    renderParlorTableChrome(
      host,
      {
        visual: customVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      {} as unknown as Parameters<typeof renderParlorTableChrome>[2],
    );
    const pill = host.querySelector('[data-testid="turn-whisper-pill"]');
    expect(pill).toBeNull();
  });
});
