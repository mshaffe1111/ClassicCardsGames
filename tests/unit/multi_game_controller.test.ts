// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { createAudioEngine } from '../../src/audio/AudioEngine';
import type { Card, GameState } from '../../src/core/types';
import { createDefaultSaveState } from '../../src/storage/saveStore';
import type { ClubTableConfig } from '../../src/games/adapter';
import type { WarState } from '../../src/games/classic-war';
import type { CrazyEightsState } from '../../src/games/crazy-eights';
import type { GinRummyState } from '../../src/games/gin-rummy';
import type { HeartsState } from '../../src/games/hearts';
import { MultiGameController } from '../../src/games/MultiGameController';
import { OLD_MAID_CARD_ID, type OldMaidState } from '../../src/games/old-maid';
import { ClassicsApp, resolveDirectorBeatDispatchPlan } from '../../src/main';
import { createBroadcastDirector } from '../../src/presentation/BroadcastDirector';
import { ParlorBanterEngine } from '../../src/ui/ParlorBanterEngine';
import { renderParlorFolioModal } from '../../src/ui/ParlorFolios';
import { renderParlorTableChrome } from '../../src/ui/ParlorTableChrome';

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
    seed: 10101,
    ...overrides,
  };
}

describe('MultiGameController — Unified 6-Game Integration', () => {
  it('Go Fish: projects rank-clustered hand groups, arms Hook ×2 coin, asks, undoes, and clears hints', () => {
    const ctrl = new MultiGameController(baseConfig({ gameId: 'go_fish', variantId: 'club', seed: 42 }), 'Player');
    const v0 = ctrl.getVisualState();
    expect(v0.gameId).toBe('go_fish');
    expect(v0.worldId).toBe('park_bench');
    expect(v0.deckId).toBe('hoyle_heritage');
    expect(v0.humanHand.length).toBeGreaterThan(0);
    expect(v0.rivals).toHaveLength(1);
    expect(v0.coin.visible).toBe(true);
    expect(v0.coin.armed).toBe(false);

    const hintText = ctrl.requestHint();
    expect(hintText).toBeTruthy();
    expect(ctrl.getVisualState().hintCaption).toBe(hintText);
    ctrl.clearHint();
    expect(ctrl.getVisualState().hintCaption).toBeUndefined();

    // Arm Hook ×2 Coin
    ctrl.handlePrimaryCoinClick();
    expect(ctrl.getVisualState().coin.armed).toBe(true);

    // Double-tap first card rank cluster to ask
    const firstKey = ctrl.getVisualState().humanHand[0].clickKey;
    ctrl.handleHandCardClick(firstKey);
    const askRes = ctrl.handleHandCardClick(firstKey);
    expect(askRes).not.toBeNull();

    if (ctrl.canUndo()) {
      expect(ctrl.undo()).toBe(true);
    }
  });

  it('Classic War: plays Blitz 26 & Tactical 3-Card Reserve to completion with undo and post-hand summary', () => {
    const ctrl = new MultiGameController(
      baseConfig({ gameId: 'classic_war', variantId: 'blitz', opponents: ['barnaby'], seed: 777 }),
      'Commander',
    );
    expect(ctrl.getVisualState().humanHand).toHaveLength(1);
    expect(ctrl.requestHint()).toBeTruthy();

    // Play 1 duel step and test Undo
    const firstRes = ctrl.handlePrimaryCoinClick();
    expect(firstRes).not.toBeNull();
    expect(ctrl.canUndo()).toBe(true);
    expect(ctrl.undo()).toBe(true);

    // Play Blitz 26 to completion
    let guard = 0;
    while (!ctrl.isRoundOrMatchOver() && guard < 60) {
      guard += 1;
      ctrl.handlePrimaryCoinClick();
    }
    expect(ctrl.isRoundOrMatchOver()).toBe(true);
    const summary = ctrl.getPostHandSummary();
    expect(summary.gameId).toBe('classic_war');
    expect(summary.standings).toHaveLength(2);
    expect(summary.standings[0].score + summary.standings[1].score).toBe(52);
  });

  it('Crazy Eights: supports 3P Countdown Club, Wild 8 suit-compass selection, CPU turns, and undo', () => {
    // Find a seed where human starts with an 8 in hand so we also exercise choosing_wild_suit!
    let ctrl = new MultiGameController(
      baseConfig({
        gameId: 'crazy_eights',
        variantId: 'countdown_club',
        playerCount: 3,
        opponents: ['rocco', 'vesper'],
        worldId: 'pullman_express',
        deckId: 'tudor_tournament',
        seed: 1,
      }),
      'Traveler',
    );
    for (let s = 1; s <= 50; s += 1) {
      const candidate = new MultiGameController(
        baseConfig({
          gameId: 'crazy_eights',
          variantId: 'countdown_club',
          playerCount: 3,
          opponents: ['rocco', 'vesper'],
          seed: s,
        }),
        'Traveler',
      );
      if (candidate.getVisualState().humanHand.some((h) => h.card.rank === 8)) {
        ctrl = candidate;
        break;
      }
    }

    const v0 = ctrl.getVisualState();
    const eightCard = v0.humanHand.find((h) => h.card.rank === 8);
    expect(eightCard).toBeDefined();
    expect(ctrl.requestHint()).toBeTruthy();

    // Play the Wild 8 -> transitions to choosing_wild_suit!
    ctrl.handleHandCardClick(eightCard!.clickKey);
    expect(ctrl.getVisualState().phase).toBe('choosing_wild_suit');

    // Choose Diamonds on the 3D Brass Suit-Compass
    const wildRes = ctrl.handleWildSuitClick('diamonds');
    expect(wildRes).not.toBeNull();
    expect(ctrl.getVisualState().activeWildSuit).toBe('diamonds');

    // Step CPU turns until human turn or hand over
    let steps = 0;
    while (ctrl.isCpuTurn() && !ctrl.isRoundOrMatchOver() && steps < 20) {
      steps += 1;
      ctrl.stepCpuTurn();
    }
    expect(ctrl.canUndo()).toBe(true);
    expect(ctrl.undo()).toBe(true);
  });

  it('Old Maid: plays complete 3P Tell-Hunter hand to summary via blind rival slot picks and fan shuffle', () => {
    const ctrl = new MultiGameController(
      baseConfig({
        gameId: 'old_maid',
        variantId: 'tell_hunter',
        playerCount: 3,
        opponents: ['vesper', 'clover'],
        worldId: 'kitchen_morning',
        deckId: 'woodland_heraldry',
        seed: 31415,
      }),
      'Baker',
    );

    // Advance past any opening CPU turns (fair randomized first-hand starter may seat a CPU first)
    let openingGuard = 0;
    while (ctrl.isCpuTurn() && !ctrl.isRoundOrMatchOver() && openingGuard < 10) {
      openingGuard += 1;
      ctrl.stepCpuTurn();
    }

    // Shuffle own fan with primary brass coin on Human's turn
    expect(ctrl.handlePrimaryCoinClick()).not.toBeNull();

    let turns = 0;
    while (!ctrl.isRoundOrMatchOver() && turns < 140) {
      turns += 1;
      if (ctrl.isCpuTurn()) {
        ctrl.stepCpuTurn();
      } else {
        const vis = ctrl.getVisualState();
        expect(ctrl.requestHint()).toBeTruthy();
        const donor = vis.rivals.find((r) => r.allowBlindSlotPick && r.handCount > 0);
        expect(donor).toBeDefined();
        ctrl.handleRivalBlindSlotClick(donor!.playerId, 0);
      }
    }

    expect(ctrl.isRoundOrMatchOver()).toBe(true);
    const summary = ctrl.getPostHandSummary();
    expect(summary.gameId).toBe('old_maid');
    expect(summary.standings).toHaveLength(3);
  });

  it('Gin Rummy: projects optimal melds + deadwood, draws, discards, steps CPU turns, and supports undo', () => {
    const ctrl = new MultiGameController(
      baseConfig({
        gameId: 'gin_rummy',
        variantId: 'oklahoma',
        opponents: ['pip'],
        worldId: 'conservatory_hearth',
        deckId: 'reef_menagerie',
        seed: 2026,
      }),
      'Scholar',
    );

    // Advance if CPU won initial deal turn
    let guard = 0;
    while (ctrl.isCpuTurn() && !ctrl.isRoundOrMatchOver() && guard < 10) {
      guard += 1;
      ctrl.stepCpuTurn();
    }

    const vDraw = ctrl.getVisualState();
    expect(vDraw.isHumanTurn).toBe(true);
    expect(ctrl.requestHint()).toBeTruthy();

    // Verbatim Turn-1 Upcard Pass: passing hands option to dealer, then Stock draw yields 11 cards
    if (vDraw.ginFirstUpcardOption?.canPass) {
      expect(ctrl.handleGinPassUpcard()).not.toBeNull();
      while (ctrl.isCpuTurn() && !ctrl.isRoundOrMatchOver()) {
        ctrl.stepCpuTurn();
      }
    }

    // Draw from stock via Pond click
    expect(ctrl.handlePondClick()).not.toBeNull();
    const vDiscard = ctrl.getVisualState();
    expect(vDiscard.humanHand).toHaveLength(11);

    // Discard last playable card
    const playable = vDiscard.humanHand.filter((h) => h.isPlayable);
    expect(playable.length).toBeGreaterThan(0);
    expect(ctrl.handleHandCardClick(playable[playable.length - 1].clickKey)).not.toBeNull();

    expect(ctrl.canUndo()).toBe(true);
    expect(ctrl.undo()).toBe(true);
  });

  it('Hearts: completes 4P Pass-3 envelope exchange and plays complete 13-trick hand to summary', () => {
    const ctrl = new MultiGameController(
      baseConfig({
        gameId: 'hearts',
        variantId: 'jack_diamonds',
        playerCount: 4,
        opponents: ['aldous', 'bramwell', 'mochi'],
        worldId: 'velvet_club',
        seed: 8888,
      }),
      'Clubber',
    );

    const vPass = ctrl.getVisualState();
    expect(vPass.phase).toBe('passing_cards');
    expect(vPass.rivals).toHaveLength(3);
    expect(ctrl.requestHint()).toBeTruthy();

    // Select 3 cards for Pass-3 Leather Envelope and seal it
    ctrl.handleHandCardClick(vPass.humanHand[0].clickKey);
    ctrl.handleHandCardClick(vPass.humanHand[1].clickKey);
    ctrl.handleHandCardClick(vPass.humanHand[2].clickKey);
    expect(ctrl.getVisualState().passEnvelope?.readyToSend).toBe(true);
    expect(ctrl.handlePassEnvelopeClick()).not.toBeNull();

    // Play all 13 tricks (52 plays) to hand_over / match_over
    let safety = 0;
    while (!ctrl.isRoundOrMatchOver() && safety < 100) {
      safety += 1;
      if (ctrl.isCpuTurn()) {
        ctrl.stepCpuTurn();
      } else {
        const vis = ctrl.getVisualState();
        const legal = vis.humanHand.find((h) => h.isPlayable);
        expect(legal).toBeDefined();
        ctrl.handleHandCardClick(legal!.clickKey);
      }
    }

    expect(ctrl.isRoundOrMatchOver()).toBe(true);
    const summary = ctrl.getPostHandSummary();
    expect(summary.gameId).toBe('hearts');
    expect(summary.standings).toHaveLength(4);
  });

  it('Hardens config isolation, live playerName updates, Old Maid CPU-turn coin guard, and Oklahoma Ace Gin-Only coin state', () => {
    // 1. Whitelisted updateThemePreferences never corrupts active match gameId/playerCount
    const gf = new MultiGameController(baseConfig({ gameId: 'go_fish', seed: 1 }), 'Alice');
    gf.updateThemePreferences({
      worldId: 'aquarium_slate',
      deckId: 'reef_menagerie',
      ...({ gameId: 'hearts', playerCount: 4 } as unknown as Record<string, unknown>),
    });
    expect(gf.config.gameId).toBe('go_fish');
    expect(gf.config.worldId).toBe('aquarium_slate');
    expect(gf.getPostHandSummary().gameTitle).toBe('Go Fish');

    gf.updatePlayerName('Capt. Alice');
    expect(gf.getVisualState().scorepad.rows[0].name).toBe('Capt. Alice');
    const hint = gf.requestHint() ?? '';
    expect(hint).not.toMatch(/\bholds a (A|8)\b/);

    // 2. Old Maid primary coin refuses clicks during CPU turns (prevents re-entrant CPU loop race!)
    let omCpu: MultiGameController | null = null;
    for (let s = 1; s <= 30; s += 1) {
      const cand = new MultiGameController(
        baseConfig({ gameId: 'old_maid', playerCount: 3, opponents: ['vesper', 'clover'], seed: s }),
      );
      const donor = cand.getVisualState().rivals.find((r) => r.allowBlindSlotPick && r.handCount > 0);
      if (donor) {
        cand.handleRivalBlindSlotClick(donor.playerId, 0);
        if (cand.isCpuTurn()) {
          omCpu = cand;
          break;
        }
      }
    }
    expect(omCpu).not.toBeNull();
    expect(omCpu!.handlePrimaryCoinClick()).toBeNull();

    // 3. Oklahoma Gin Ace-upcard (knockLimit === 0) enforces GIN ONLY on Brass Coin
    let verifiedGinOnly = false;
    for (let s = 1; s <= 160; s += 1) {
      const cand = new MultiGameController(
        baseConfig({ gameId: 'gin_rummy', variantId: 'oklahoma', opponents: ['pip'], seed: s }),
      );
      if (!cand.getVisualState().scorepad.subtitle.includes('Gin Only (0 DW)')) continue;
      if (cand.getVisualState().ginFirstUpcardOption?.canPass) {
        cand.handleGinPassUpcard();
        while (cand.isCpuTurn() && !cand.isRoundOrMatchOver()) {
          cand.stepCpuTurn();
        }
      }
      if (cand.isRoundOrMatchOver()) continue;
      expect(cand.handlePondClick()).not.toBeNull(); // Human draws 11th card
      const aceVis = cand.getVisualState();
      if (!aceVis.coin.enabled) {
        expect(aceVis.coin.topLabel).toBe('GIN ONLY');
        expect(cand.handlePrimaryCoinClick()).toBeNull();
        verifiedGinOnly = true;
        break;
      }
    }
    expect(verifiedGinOnly).toBe(true);
  });

  it('P0-3: Go Fish 4-of-a-kind and Cap-4th/melded ranks never throw or fire dead-rank asks via directPlayOrAskHandCard or handleRivalSeatClick', () => {
    // 1. 4-of-a-kind held in Club & Classic -> directPlayOrAskHandCard(cardId, explicitRivalId) slams Book cleanly (never throws!)
    for (const variantId of ['classic', 'club'] as const) {
      const gf = new MultiGameController(
        baseConfig({
          gameId: 'go_fish',
          variantId,
          playerCount: 3,
          opponents: ['barnaby', 'vesper'],
          interactiveTableMode: true,
          seed: 71,
        }),
        'You',
      );
      const st = (gf as unknown as { goFishSession: { getState: () => GameState } }).goFishSession.getState();
      st.activePlayerIndex = 0;
      st.phase = 'awaiting_ask';
      // Move all four Kings into human hand cleanly while keeping 52-card conservation
      const allCards: Card[] = [
        ...st.players.flatMap((p) => p.hand),
        ...st.pond,
        ...st.melds.flatMap((m) => m.cards),
      ];
      const kings = allCards.filter((c) => c.rank === 13);
      const nonKings = allCards.filter((c) => c.rank !== 13);
      expect(kings).toHaveLength(4);
      st.melds = [];
      st.players[0].hand = [...kings, nonKings[0]];
      st.players[1].hand = nonKings.slice(1, 6);
      st.players[2].hand = nonKings.slice(6, 11);
      st.pond = nonKings.slice(11);

      const resDirect = gf.directPlayOrAskHandCard(kings[0].id, 'cpu-1');
      expect(resDirect).not.toBeNull();
      const postSt = (gf as unknown as { goFishSession: { getState: () => GameState } }).goFishSession.getState();
      expect(postSt.melds.some((m) => m.rank === 13 && m.ownerId === 'human')).toBe(true);
      expect(postSt.history.some((ev) => ev.kind === 'ask_hit' || ev.kind === 'ask_miss')).toBe(false);
    }

    // 2. 4-of-a-kind selected + handleRivalSeatClick('cpu-1') -> slams Book cleanly (never throws!)
    {
      const gf = new MultiGameController(
        baseConfig({
          gameId: 'go_fish',
          variantId: 'classic',
          playerCount: 3,
          opponents: ['barnaby', 'vesper'],
          interactiveTableMode: true,
          seed: 72,
        }),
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
      const aces = allCards.filter((c) => c.rank === 14);
      const nonAces = allCards.filter((c) => c.rank !== 14);
      st.melds = [];
      st.players[0].hand = [...aces, nonAces[0]];
      st.players[1].hand = nonAces.slice(1, 6);
      st.players[2].hand = nonAces.slice(6, 11);
      st.pond = nonAces.slice(11);

      gf.selectHandCard(aces[0].id);
      const resSeat = gf.handleRivalSeatClick('cpu-1');
      expect(resSeat).not.toBeNull();
      const postSt = (gf as unknown as { goFishSession: { getState: () => GameState } }).goFishSession.getState();
      expect(postSt.melds.some((m) => m.rank === 14 && m.ownerId === 'human')).toBe(true);
      expect(postSt.history.some((ev) => ev.kind === 'ask_hit' || ev.kind === 'ask_miss')).toBe(false);
    }

    // 3. Club Cap-4th rank -> handleRivalSeatClick AND directPlayOrAskHandCard both redirect to Cap 4th (never 0%-odds ask!)
    for (const mode of ['direct', 'seatClick'] as const) {
      const gf = new MultiGameController(
        baseConfig({
          gameId: 'go_fish',
          variantId: 'club',
          playerCount: 3,
          opponents: ['barnaby', 'vesper'],
          interactiveTableMode: true,
          seed: 73,
        }),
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
      const queens = allCards.filter((c) => c.rank === 12);
      const nonQueens = allCards.filter((c) => c.rank !== 12);
      st.melds = [
        {
          id: 'trio-q',
          ownerId: 'cpu-1',
          rank: 12,
          kind: 'trio',
          cards: queens.slice(0, 3),
          pointsAwarded: 30,
        },
      ];
      st.players[0].hand = [queens[3], nonQueens[0]];
      st.players[1].hand = nonQueens.slice(1, 6);
      st.players[2].hand = nonQueens.slice(6, 11);
      st.pond = nonQueens.slice(11);

      const res =
        mode === 'direct'
          ? gf.directPlayOrAskHandCard(queens[3].id, 'cpu-1')
          : (gf.selectHandCard(queens[3].id), gf.handleRivalSeatClick('cpu-1'));
      expect(res).not.toBeNull();
      const postSt = (gf as unknown as { goFishSession: { getState: () => GameState } }).goFishSession.getState();
      expect(postSt.melds.find((m) => m.rank === 12)?.cappedById).toBe('human');
      expect(postSt.history.some((ev) => ev.kind === 'ask_hit' || ev.kind === 'ask_miss')).toBe(false);
    }

    // 4. Preview consistency: 4-of-a-kind with interactiveTableMode=false previews Lay Full Book (not Ask),
    // and an already-capped/melded rank previews as uncommittable rejection instead of Ask.
    {
      const gf = new MultiGameController(
        baseConfig({
          gameId: 'go_fish',
          variantId: 'classic',
          playerCount: 3,
          opponents: ['barnaby', 'vesper'],
          interactiveTableMode: false,
          seed: 74,
        }),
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
      const jacks = allCards.filter((c) => c.rank === 11);
      const nonJacks = allCards.filter((c) => c.rank !== 11);
      st.melds = [];
      st.players[0].hand = [...jacks, nonJacks[0]];
      st.players[1].hand = nonJacks.slice(1, 6);
      st.players[2].hand = nonJacks.slice(6, 11);
      st.pond = nonJacks.slice(11);

      const preview = gf.previewCardAction(jacks[0].id);
      expect(preview?.actionLabel).toContain('Lay Full Book');
      expect(preview?.canCommit).toBe(true);
    }
  });

  it('P1-3: 3P/4P Old Maid mid-hand CPU->CPU Q♠ transfer emits ZERO caught_old_maid beats, ZERO caught_groan/celebrate_nod leaks, and ZERO hook_miss SFX', () => {
    const om = new MultiGameController(
      baseConfig({
        gameId: 'old_maid',
        variantId: 'tell_hunter',
        playerCount: 3,
        opponents: ['vesper', 'clover'],
        seed: 91,
      }),
      'You',
    );
    const raw = om as unknown as {
      oldMaidState: OldMaidState;
      pendingOldMaidCpuPick: {
        handNumber: number;
        turnNumber: number;
        actorId: string;
        donorId: string;
        donorHandCount: number;
        chosenSlot: number;
      } | null;
      activeReactionPostures: Map<string, string>;
    };
    const st = raw.oldMaidState;
    st.phase = 'playing';
    st.initialDealtPairsPending = false;
    st.activePlayerIndex = 2; // cpu-2 draws from donor cpu-1 (seat index 1 -> CPU-to-CPU!)
    st.players[0].hand = [
      { id: 'hearts-5', suit: 'hearts', rank: 5 },
      { id: 'diamonds-7', suit: 'diamonds', rank: 7 },
      { id: 'clubs-9', suit: 'clubs', rank: 9 },
    ];
    st.players[0].isSafe = false;
    st.players[1].hand = [
      { id: OLD_MAID_CARD_ID, suit: 'spades', rank: 12 },
      { id: 'clubs-5', suit: 'clubs', rank: 5 },
      { id: 'hearts-8', suit: 'hearts', rank: 8 },
      { id: 'spades-9', suit: 'spades', rank: 9 },
    ];
    st.players[1].isSafe = false;
    st.players[2].hand = [
      { id: 'clubs-7', suit: 'clubs', rank: 7 },
      { id: 'spades-8', suit: 'spades', rank: 8 },
    ];
    st.players[2].isSafe = false;
    raw.activeReactionPostures.clear();
    raw.pendingOldMaidCpuPick = {
      handNumber: st.handNumber,
      turnNumber: st.turnNumber,
      actorId: 'cpu-2',
      donorId: 'cpu-1',
      donorHandCount: st.players[1].hand.length,
      chosenSlot: 0, // forces cpu-2 to draw Q♠ from cpu-1!
    };

    const step = om.stepCpuTurn();
    expect(om.isRoundOrMatchOver()).toBe(false);
    expect(raw.oldMaidState.players[2].hand.some((c) => c.id === OLD_MAID_CARD_ID)).toBe(true);
    expect(step.directorBeats?.some((b) => b.kind === 'caught_old_maid')).toBe(false);
    expect(step.audioEvents).not.toContain('hook_miss');
    expect(raw.activeReactionPostures.get('cpu-2')).not.toBe('caught_groan');
    expect(raw.activeReactionPostures.get('cpu-1')).not.toBe('celebrate_nod');
    const lastRecent = om.getVisualState().recentPlays?.slice(-1)[0];
    expect(lastRecent?.isHighlight).toBe(false);

    // Positive counterpart: when cpu-1 draws Q♠ directly from Human (donor index 0), caught_old_maid DOES fire!
    const stPos = raw.oldMaidState;
    stPos.phase = 'playing';
    stPos.activePlayerIndex = 1;
    stPos.players[0].hand = [
      { id: OLD_MAID_CARD_ID, suit: 'spades', rank: 12 },
      { id: 'hearts-5', suit: 'hearts', rank: 5 },
    ];
    stPos.players[1].hand = [{ id: 'clubs-7', suit: 'clubs', rank: 7 }];
    stPos.players[2].hand = [
      { id: 'diamonds-7', suit: 'diamonds', rank: 7 },
      { id: 'clubs-5', suit: 'clubs', rank: 5 },
    ];
    raw.pendingOldMaidCpuPick = {
      handNumber: stPos.handNumber,
      turnNumber: stPos.turnNumber,
      actorId: 'cpu-1',
      donorId: 'human',
      donorHandCount: stPos.players[0].hand.length,
      chosenSlot: 0,
    };
    const posStep = om.stepCpuTurn();
    expect(posStep.directorBeats?.some((b) => b.kind === 'caught_old_maid')).toBe(true);
    expect(posStep.audioEvents).toContain('hook_miss');
  });

  it('P1-7: locks Undo after Showdown/Match-over, locks Hearts mid-trick Undo, re-shuffles unseen pools on Casual Undo with exact card conservation, and locks Daily/Master Undo after hidden reveals', () => {
    // 1. Gin Rummy Showdown (hand_over) locks Undo!
    {
      const gin = new MultiGameController(
        baseConfig({ gameId: 'gin_rummy', variantId: 'standard', opponents: ['aldous'], seed: 2026 }),
        'You',
      );
      const raw = (gin as unknown as { ginState: GinRummyState }).ginState;
      raw.activePlayerIndex = 0;
      raw.phase = 'discarding';
      raw.knockLimit = 10;
      raw.justPickedDiscardId = undefined;
      raw.players[0].hand = [
        { id: 'spades-2', suit: 'spades', rank: 2 },
        { id: 'spades-3', suit: 'spades', rank: 3 },
        { id: 'spades-4', suit: 'spades', rank: 4 },
        { id: 'clubs-11', suit: 'clubs', rank: 11 },
        { id: 'diamonds-11', suit: 'diamonds', rank: 11 },
        { id: 'hearts-11', suit: 'hearts', rank: 11 },
        { id: 'hearts-5', suit: 'hearts', rank: 5 },
        { id: 'diamonds-5', suit: 'diamonds', rank: 5 },
        { id: 'clubs-5', suit: 'clubs', rank: 5 },
        { id: 'diamonds-14', suit: 'diamonds', rank: 14 },
        { id: 'clubs-13', suit: 'clubs', rank: 13 },
      ];
      expect(gin.handleKnockWithCard('clubs-13')).not.toBeNull();
      expect(gin.isRoundOrMatchOver()).toBe(true);
      expect(gin.canUndo()).toBe(false);
      expect(gin.undo()).toBe(false);
    }

    // 2. Classic War match_over locks Undo!
    {
      const war = new MultiGameController(
        baseConfig({ gameId: 'classic_war', variantId: 'blitz', opponents: ['barnaby'], seed: 55 }),
        'You',
      );
      let g = 0;
      while (!war.isRoundOrMatchOver() && g < 60) {
        g += 1;
        war.handlePrimaryCoinClick();
      }
      expect(war.isRoundOrMatchOver()).toBe(true);
      expect(war.canUndo()).toBe(false);
      expect(war.undo()).toBe(false);
    }

    // 3. Hearts mid-trick locks Undo (both after CPU reveals card AND on 2nd-seat Human play)!
    {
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
      const vPass = hrt.getVisualState();
      for (const hc of vPass.humanHand.slice(0, 3)) hrt.handleHandCardClick(hc.card.id);
      expect(hrt.handlePassEnvelopeClick()).not.toBeNull();
      while (hrt.isCpuTurn() && !hrt.isRoundOrMatchOver()) hrt.stepCpuTurn();
      const legal = hrt.getVisualState().humanHand.find((h) => h.isPlayable)!;
      expect(hrt.directPlayOrAskHandCard(legal.card.id)).not.toBeNull();
      if (hrt.isCpuTurn()) {
        hrt.stepCpuTurn(); // CPU reveals card in trick -> MUST clear Undo!
      }
      expect(hrt.canUndo()).toBe(false);
      expect(hrt.undo()).toBe(false);
    }

    // 4. Old Maid Casual Undo re-shuffles donor's unseen hand so Q♠ slot cannot be X-rayed + preserves 51 cards!
    {
      let om: MultiGameController | null = null;
      let donorId = '';
      for (let s = 1; s <= 60; s += 1) {
        const cand = new MultiGameController(
          baseConfig({
            gameId: 'old_maid',
            variantId: 'tell_hunter',
            playerCount: 3,
            opponents: ['vesper', 'clover'],
            difficulty: 'club',
            isDailyChallenge: false,
            seed: s,
          }),
          'You',
        );
        while (cand.isCpuTurn() && !cand.isRoundOrMatchOver()) cand.stepCpuTurn();
        const st = (cand as unknown as { oldMaidState: OldMaidState }).oldMaidState;
        const donor = cand.getVisualState().rivals.find((r) => r.allowBlindSlotPick && r.handCount >= 5);
        if (donor && st.players.find((p) => p.id === donor.playerId)?.hand.some((c) => c.id === OLD_MAID_CARD_ID)) {
          om = cand;
          donorId = donor.playerId;
          break;
        }
      }
      expect(om).not.toBeNull();
      const seenQueenSlots = new Set<number>();
      for (let trial = 0; trial < 20; trial += 1) {
        expect(om!.handleRivalBlindSlotClick(donorId, 0)).not.toBeNull();
        expect(om!.canUndo()).toBe(true);
        expect(om!.undo()).toBe(true);
        const stAfter = (om as unknown as { oldMaidState: OldMaidState }).oldMaidState;
        expect(stAfter.donorTell).toBeUndefined();
        const allIds = [
          ...stAfter.players.flatMap((p) => p.hand.map((c) => c.id)),
          ...stAfter.pairStacks.flatMap((ps) => ps.cards.map((c) => c.id)),
        ];
        expect(allIds).toHaveLength(51);
        expect(new Set(allIds).size).toBe(51);
        const qIdx = stAfter.players.find((p) => p.id === donorId)!.hand.findIndex((c) => c.id === OLD_MAID_CARD_ID);
        expect(qIdx).toBeGreaterThanOrEqual(0);
        seenQueenSlots.add(qIdx);
      }
      expect(seenQueenSlots.size).toBeGreaterThanOrEqual(2);
    }

    // 5. Gin Rummy, Crazy Eights & Classic War Casual Undo re-shuffle unseen pools + exact 52-card conservation!
    {
      const gin = new MultiGameController(
        baseConfig({ gameId: 'gin_rummy', variantId: 'standard', opponents: ['pip'], difficulty: 'club', seed: 2026 }),
        'You',
      );
      while (gin.isCpuTurn() && !gin.isRoundOrMatchOver()) gin.stepCpuTurn();
      if (gin.getVisualState().ginFirstUpcardOption?.canPass) {
        gin.handleGinPassUpcard();
        while (gin.isCpuTurn() && !gin.isRoundOrMatchOver()) gin.stepCpuTurn();
      }
      const seenTopStock = new Set<string>();
      for (let trial = 0; trial < 16; trial += 1) {
        expect(gin.handlePondClick()).not.toBeNull();
        expect(gin.undo()).toBe(true);
        const gSt = (gin as unknown as { ginState: GinRummyState }).ginState;
        const allIds = [
          ...gSt.players.flatMap((p) => p.hand.map((c) => c.id)),
          ...gSt.stock.map((c) => c.id),
          ...gSt.discardPile.map((c) => c.id),
        ];
        expect(allIds).toHaveLength(52);
        expect(new Set(allIds).size).toBe(52);
        seenTopStock.add(gSt.stock[gSt.stock.length - 1].id);
      }
      expect(seenTopStock.size).toBeGreaterThanOrEqual(2);

      const c8 = new MultiGameController(
        baseConfig({ gameId: 'crazy_eights', variantId: 'countdown_club', playerCount: 2, opponents: ['mochi'], difficulty: 'club', seed: 44 }),
        'You',
      );
      while (c8.isCpuTurn() && !c8.isRoundOrMatchOver()) c8.stepCpuTurn();
      const seenC8Stock = new Set<string>();
      for (let trial = 0; trial < 16; trial += 1) {
        expect(c8.handlePondClick()).not.toBeNull();
        expect(c8.undo()).toBe(true);
        const cSt = (c8 as unknown as { crazyState: CrazyEightsState }).crazyState;
        const allIds = [
          ...cSt.players.flatMap((p) => p.hand.map((c) => c.id)),
          ...cSt.stock.map((c) => c.id),
          ...cSt.discardPile.map((c) => c.id),
        ];
        expect(allIds).toHaveLength(52);
        expect(new Set(allIds).size).toBe(52);
        seenC8Stock.add(cSt.stock[cSt.stock.length - 1].id);
      }
      expect(seenC8Stock.size).toBeGreaterThanOrEqual(2);

      const war = new MultiGameController(
        baseConfig({ gameId: 'classic_war', variantId: 'classic', opponents: ['barnaby'], difficulty: 'club', seed: 77 }),
        'You',
      );
      const seenCpuTop = new Set<string>();
      for (let trial = 0; trial < 16; trial += 1) {
        expect(war.handlePrimaryCoinClick()).not.toBeNull();
        expect(war.undo()).toBe(true);
        const wSt = (war as unknown as { warState: WarState }).warState;
        const allIds = [
          ...wSt.players.flatMap((p) => [...p.drawDeck, ...p.reserve, ...p.spoils].map((c) => c.id)),
          ...wSt.pot.map((e) => e.card.id),
        ];
        expect(allIds).toHaveLength(52);
        expect(new Set(allIds).size).toBe(52);
        seenCpuTop.add(wSt.players[1].reserve[0].id);
      }
      expect(seenCpuTop.size).toBeGreaterThanOrEqual(2);
    }

    // 6. Daily Challenge & Master Difficulty lock Undo after hidden reveals across Old Maid, Gin, C8, War, Hearts!
    for (const strictCfg of [
      { isDailyChallenge: true, difficulty: 'club' as const },
      { isDailyChallenge: false, difficulty: 'master' as const },
    ]) {
      // War
      const warS = new MultiGameController(
        baseConfig({ gameId: 'classic_war', variantId: 'classic', opponents: ['barnaby'], ...strictCfg, seed: 12 }),
        'You',
      );
      expect(warS.handlePrimaryCoinClick()).not.toBeNull();
      expect(warS.canUndo()).toBe(false);

      // Old Maid
      const omS = new MultiGameController(
        baseConfig({ gameId: 'old_maid', variantId: 'tell_hunter', playerCount: 3, opponents: ['vesper', 'clover'], ...strictCfg, seed: 12 }),
        'You',
      );
      while (omS.isCpuTurn() && !omS.isRoundOrMatchOver()) omS.stepCpuTurn();
      const donorS = omS.getVisualState().rivals.find((r) => r.allowBlindSlotPick && r.handCount > 0)!;
      expect(omS.handleRivalBlindSlotClick(donorS.playerId, 0)).not.toBeNull();
      expect(omS.canUndo()).toBe(false);

      // Crazy Eights DRAW
      const c8S = new MultiGameController(
        baseConfig({ gameId: 'crazy_eights', variantId: 'countdown_club', playerCount: 2, opponents: ['mochi'], ...strictCfg, seed: 12 }),
        'You',
      );
      while (c8S.isCpuTurn() && !c8S.isRoundOrMatchOver()) c8S.stepCpuTurn();
      expect(c8S.handlePondClick()).not.toBeNull();
      expect(c8S.canUndo()).toBe(false);

      // Gin DRAW_STOCK
      const ginS = new MultiGameController(
        baseConfig({ gameId: 'gin_rummy', variantId: 'standard', opponents: ['pip'], ...strictCfg, seed: 2026 }),
        'You',
      );
      while (ginS.isCpuTurn() && !ginS.isRoundOrMatchOver()) ginS.stepCpuTurn();
      if (ginS.getVisualState().ginFirstUpcardOption?.canPass) {
        ginS.handleGinPassUpcard();
        while (ginS.isCpuTurn() && !ginS.isRoundOrMatchOver()) ginS.stepCpuTurn();
      }
      expect(ginS.handlePondClick()).not.toBeNull();
      expect(ginS.canUndo()).toBe(false);

      // Hearts PLAY_CARD (even 4th-seat trick win!)
      const hrtS = new MultiGameController(
        baseConfig({ gameId: 'hearts', variantId: 'classic', playerCount: 4, opponents: ['aldous', 'bramwell', 'mochi'], ...strictCfg, seed: 8888 }),
        'You',
      );
      for (const hc of hrtS.getVisualState().humanHand.slice(0, 3)) hrtS.handleHandCardClick(hc.card.id);
      hrtS.handlePassEnvelopeClick();
      while (hrtS.isCpuTurn() && !hrtS.isRoundOrMatchOver()) hrtS.stepCpuTurn();
      const legS = hrtS.getVisualState().humanHand.find((h) => h.isPlayable)!;
      expect(hrtS.directPlayOrAskHandCard(legS.card.id)).not.toBeNull();
      expect(hrtS.canUndo()).toBe(false);

      // Old Maid handleLayOldMaidPairs in Daily/Master must NOT allow Undo tell-farming!
      for (let s = 1; s <= 40; s += 1) {
        const omPairS = new MultiGameController(
          baseConfig({
            gameId: 'old_maid',
            variantId: 'tell_hunter',
            playerCount: 3,
            opponents: ['vesper', 'clover'],
            interactiveTableMode: true,
            ...strictCfg,
            seed: s,
          }),
          'You',
        );
        if ((omPairS.getVisualState().holdableOldMaidPairCount ?? 0) > 0) {
          expect(omPairS.handleLayOldMaidPairs()).not.toBeNull();
          expect(omPairS.canUndo()).toBe(false);
          break;
        }
      }
    }

    // 7. Daily Challenge determinism: undoing a non-revealing Gin DRAW_DISCARD must NOT crypto-mutate the Daily stock!
    {
      const ginDaily = new MultiGameController(
        baseConfig({
          gameId: 'gin_rummy',
          variantId: 'standard',
          opponents: ['pip'],
          difficulty: 'club',
          isDailyChallenge: true,
          seed: 2026,
        }),
        'You',
      );
      while (ginDaily.isCpuTurn() && !ginDaily.isRoundOrMatchOver()) ginDaily.stepCpuTurn();
      const stockBefore = (ginDaily as unknown as { ginState: GinRummyState }).ginState.stock.map(
        (c) => c.id,
      );
      expect(ginDaily.handleCenterCardClick('gin_draw_discard')).not.toBeNull();
      expect(ginDaily.canUndo()).toBe(true);
      expect(ginDaily.undo()).toBe(true);
      const stockAfter = (ginDaily as unknown as { ginState: GinRummyState }).ginState.stock.map(
        (c) => c.id,
      );
      expect(stockAfter).toEqual(stockBefore);
    }
  });

  it('P1-10, P2-3, P2-8, P2-2 & P2-4: fixes Hearts J♦ Human-win banter, Gin Turn-1 PASS_UPCARD taunt, Camille CPU->CPU Q♠ line, and Daily/Old Maid Classic UI labels', () => {
    // P1-10: Human wins J♦ (-10) in Hearts -> NO CPU emits hearts_jack_diamonds!
    {
      const hrt = new MultiGameController(
        baseConfig({
          gameId: 'hearts',
          variantId: 'jack_diamonds',
          playerCount: 4,
          opponents: ['barnaby', 'vesper', 'chameleon'],
          seed: 42,
        }),
        'You',
      );
      const raw = hrt as unknown as {
        heartsState: HeartsState;
        emitTableBanter: (req: { trigger: string; speakerId: string }, h: boolean, p?: unknown) => boolean;
      };
      const banterSpy = vi.spyOn(raw, 'emitTableBanter');
      const st = raw.heartsState;
      st.phase = 'playing';
      st.trickNumber = 2;
      st.activePlayerIndex = 0; // Human closes 4th seat and wins J♦ with A♦!
      st.leadPlayerIndex = 1;
      st.currentTrick = [
        { playerId: 'cpu-1', seatIndex: 1, card: { id: 'diamonds-2', suit: 'diamonds', rank: 2 } },
        { playerId: 'cpu-2', seatIndex: 2, card: { id: 'diamonds-11', suit: 'diamonds', rank: 11 } },
        { playerId: 'cpu-3', seatIndex: 3, card: { id: 'diamonds-3', suit: 'diamonds', rank: 3 } },
      ];
      st.players[0].hand = [
        { id: 'diamonds-14', suit: 'diamonds', rank: 14 },
        { id: 'clubs-5', suit: 'clubs', rank: 5 },
      ];
      st.players[1].hand = [{ id: 'clubs-6', suit: 'clubs', rank: 6 }];
      st.players[2].hand = [{ id: 'clubs-7', suit: 'clubs', rank: 7 }];
      st.players[3].hand = [{ id: 'clubs-8', suit: 'clubs', rank: 8 }];

      expect(hrt.directPlayOrAskHandCard('diamonds-14')).not.toBeNull();
      const firedTriggers = banterSpy.mock.calls.map((c) => c[0].trigger);
      expect(firedTriggers).not.toContain('hearts_jack_diamonds');
      expect(firedTriggers).toContain('losing_grumble');
      banterSpy.mockRestore();
    }

    // P1-10 (CPU-closer branch): CPU closes 4th seat while Human wins J♦ (-10) -> NO CPU emits hearts_jack_diamonds;
    // when a CPU wins J♦ (-10), that CPU DOES emit hearts_jack_diamonds!
    {
      const hrt = new MultiGameController(
        baseConfig({
          gameId: 'hearts',
          variantId: 'jack_diamonds',
          playerCount: 4,
          opponents: ['barnaby', 'vesper', 'chameleon'],
          seed: 43,
        }),
        'You',
      );
      const raw = hrt as unknown as {
        heartsState: HeartsState;
        emitTableBanter: (req: { trigger: string; speakerId: string }, h: boolean, p?: unknown) => boolean;
      };
      const banterSpy = vi.spyOn(raw, 'emitTableBanter');
      const st = raw.heartsState;
      st.phase = 'playing';
      st.trickNumber = 2;
      st.activePlayerIndex = 3; // cpu-3 closes; Human played A♦ and wins J♦!
      st.leadPlayerIndex = 0;
      st.currentTrick = [
        { playerId: 'human', seatIndex: 0, card: { id: 'diamonds-14', suit: 'diamonds', rank: 14 } },
        { playerId: 'cpu-1', seatIndex: 1, card: { id: 'diamonds-11', suit: 'diamonds', rank: 11 } },
        { playerId: 'cpu-2', seatIndex: 2, card: { id: 'diamonds-3', suit: 'diamonds', rank: 3 } },
      ];
      st.players[0].hand = [{ id: 'clubs-5', suit: 'clubs', rank: 5 }];
      st.players[1].hand = [{ id: 'clubs-6', suit: 'clubs', rank: 6 }];
      st.players[2].hand = [{ id: 'clubs-7', suit: 'clubs', rank: 7 }];
      st.players[3].hand = [
        { id: 'diamonds-4', suit: 'diamonds', rank: 4 },
        { id: 'clubs-8', suit: 'clubs', rank: 8 },
      ];
      hrt.stepCpuTurn();
      const humanWinTriggers = banterSpy.mock.calls.map((c) => c[0].trigger);
      expect(humanWinTriggers).not.toContain('hearts_jack_diamonds');
      expect(humanWinTriggers).toContain('losing_grumble');

      // Counterpart (fresh controller so subtitle lock from trick 2 doesn't throttle): CPU wins J♦ -> emits hearts_jack_diamonds on winning CPU!
      banterSpy.mockRestore();
      const hrtCpuJ = new MultiGameController(
        baseConfig({
          gameId: 'hearts',
          variantId: 'jack_diamonds',
          playerCount: 4,
          opponents: ['barnaby', 'vesper', 'chameleon'],
          seed: 44,
        }),
        'You',
      );
      const rawCpuJ = hrtCpuJ as unknown as {
        heartsState: HeartsState;
        emitTableBanter: (req: { trigger: string; speakerId: string }, h: boolean, p?: unknown) => boolean;
      };
      const banterSpy2 = vi.spyOn(rawCpuJ, 'emitTableBanter');
      const st2 = rawCpuJ.heartsState;
      st2.phase = 'playing';
      st2.trickNumber = 3;
      st2.activePlayerIndex = 3;
      st2.leadPlayerIndex = 0;
      st2.currentTrick = [
        { playerId: 'human', seatIndex: 0, card: { id: 'diamonds-2', suit: 'diamonds', rank: 2 } },
        { playerId: 'cpu-1', seatIndex: 1, card: { id: 'diamonds-11', suit: 'diamonds', rank: 11 } },
        { playerId: 'cpu-2', seatIndex: 2, card: { id: 'diamonds-13', suit: 'diamonds', rank: 13 } },
      ];
      st2.players[0].hand = [{ id: 'clubs-5', suit: 'clubs', rank: 5 }];
      st2.players[1].hand = [{ id: 'clubs-6', suit: 'clubs', rank: 6 }];
      st2.players[2].hand = [{ id: 'clubs-7', suit: 'clubs', rank: 7 }];
      st2.players[3].hand = [
        { id: 'diamonds-5', suit: 'diamonds', rank: 5 },
        { id: 'clubs-8', suit: 'clubs', rank: 8 },
      ];
      hrtCpuJ.stepCpuTurn();
      expect(banterSpy2.mock.calls.some((c) => c[0].trigger === 'hearts_jack_diamonds' && c[0].speakerId === 'cpu-2')).toBe(true);
      banterSpy2.mockRestore();
    }

    // P2-3: Gin Rummy Turn-1 CPU PASS_UPCARD emits ZERO gin_discard_taunt!
    {
      let verifiedPassUpcard = false;
      for (let s = 1; s <= 40; s += 1) {
        const gin = new MultiGameController(
          baseConfig({ gameId: 'gin_rummy', variantId: 'standard', opponents: ['aldous'], seed: s }),
          'You',
        );
        const raw = gin as unknown as { ginState: GinRummyState; banterEngine: ParlorBanterEngine };
        if (!gin.isCpuTurn() && gin.getVisualState().ginFirstUpcardOption?.canPass) {
          gin.handleGinPassUpcard();
        }
        if (!gin.isCpuTurn()) continue;
        if (
          raw.ginState.firstUpcardPhase !== 'non_dealer_option' &&
          raw.ginState.firstUpcardPhase !== 'dealer_option'
        ) {
          continue;
        }
        const prevHistoryLen = raw.ginState.history.length;
        const banterSpy = vi.spyOn(raw.banterEngine, 'generateExchange');
        gin.stepCpuTurn();
        const latestEv = raw.ginState.history[raw.ginState.history.length - 1];
        if (raw.ginState.history.length > prevHistoryLen && latestEv?.kind === 'pass_upcard') {
          const triggers = banterSpy.mock.calls.map((c) => c[0].trigger);
          expect(triggers).not.toContain('gin_discard_taunt');
          verifiedPassUpcard = true;
          banterSpy.mockRestore();
          break;
        }
        banterSpy.mockRestore();
      }
      expect(verifiedPassUpcard).toBe(true);
    }

    // P2-8: CPU->CPU Hearts Q♠ dump fires 'hearts_queen_dumped' (NOT 'hearts_queen_dumped_on_human'), and Camille never says "Read your blink"
    {
      const hrt = new MultiGameController(
        baseConfig({
          gameId: 'hearts',
          variantId: 'classic',
          playerCount: 4,
          opponents: ['chameleon', 'barnaby', 'vesper'],
          seed: 99,
        }),
        'You',
      );
      const raw = hrt as unknown as {
        heartsState: HeartsState;
        emitTableBanter: (req: { trigger: string; speakerId: string }, h: boolean, p?: unknown) => boolean;
      };
      const banterSpy = vi.spyOn(raw, 'emitTableBanter');
      const st = raw.heartsState;
      st.phase = 'playing';
      st.trickNumber = 3;
      st.activePlayerIndex = 3; // cpu-3 closes trick; cpu-1 (Camille) dumped Q♠ onto cpu-2 (Gus)!
      st.leadPlayerIndex = 0;
      st.currentTrick = [
        { playerId: 'human', seatIndex: 0, card: { id: 'clubs-2', suit: 'clubs', rank: 2 } },
        { playerId: 'cpu-1', seatIndex: 1, card: { id: 'spades-12', suit: 'spades', rank: 12 } },
        { playerId: 'cpu-2', seatIndex: 2, card: { id: 'clubs-14', suit: 'clubs', rank: 14 } },
      ];
      st.players[0].hand = [{ id: 'hearts-4', suit: 'hearts', rank: 4 }];
      st.players[1].hand = [{ id: 'hearts-5', suit: 'hearts', rank: 5 }];
      st.players[2].hand = [{ id: 'hearts-6', suit: 'hearts', rank: 6 }];
      st.players[3].hand = [
        { id: 'clubs-3', suit: 'clubs', rank: 3 },
        { id: 'hearts-7', suit: 'hearts', rank: 7 },
      ];

      hrt.stepCpuTurn();
      const firedTriggers = banterSpy.mock.calls.map((c) => c[0].trigger);
      expect(firedTriggers).toContain('hearts_queen_dumped');
      expect(firedTriggers).not.toContain('hearts_queen_dumped_on_human');
      banterSpy.mockRestore();

      const engine = new ParlorBanterEngine();
      for (let i = 0; i < 200; i += 1) {
        const ex = engine.generateExchange(
          {
            gameId: 'hearts',
            trigger: 'hearts_queen_dumped',
            speakerId: 'cpu-1',
            speakerMascot: 'chameleon',
            targetPlayerId: 'cpu-2',
            targetMascot: 'barnaby',
            targetName: 'Gus',
          },
          500 + i * 19,
        );
        expect(ex.primary.headline).not.toMatch(/Read your blink/i);
        expect(ex.primary.headline).not.toMatch(/\byour\b/i);
      }

      // Cross-table bespoke Cleo -> Sunny Queen-dump script MUST fire on 'hearts_queen_dumped' (not dead code!)
      let sawCleoSunnyQueenCrosstalk = false;
      for (let i = 0; i < 60; i += 1) {
        const ex = engine.generateExchange(
          {
            gameId: 'hearts',
            trigger: 'hearts_queen_dumped',
            speakerId: 'cpu-1',
            speakerMascot: 'vesper',
            targetPlayerId: 'cpu-2',
            targetMascot: 'clover',
            targetName: 'Sunny',
            otherSeatedRivals: [
              { playerId: 'cpu-2', mascotId: 'clover', name: 'Sunny' },
              { playerId: 'cpu-3', mascotId: 'barnaby', name: 'Gus' },
            ],
          },
          100 + i * 13,
        );
        if (ex.reply && ex.primary.headline.includes('Enjoy the Queen of Spades, Sunny')) {
          sawCleoSunnyQueenCrosstalk = true;
          break;
        }
      }
      expect(sawCleoSunnyQueenCrosstalk).toBe(true);
    }

    // P2-2: ParlorFolios Daily tab uses clean copy (zero "Wax-Sealed" / "Break Wax Seal" / "SEALED")
    {
      const modalRoot = document.createElement('div');
      document.body.appendChild(modalRoot);
      const saveWithDaily = createDefaultSaveState();
      const todayKey = new Date().toISOString().slice(0, 10);
      saveWithDaily.dailyHistory = { [todayKey]: true };
      renderParlorFolioModal(modalRoot, 'rules_daily', {
        getConfig: () => baseConfig({}),
        getSave: () => saveWithDaily,
        audioEngine: createAudioEngine(),
        inActiveMatch: false,
        onUpdateConfig: () => undefined,
        onUpdateProfile: () => undefined,
        onUpdateAudio: () => undefined,
        onCustomCardBackChanged: () => undefined,
        onDealGame: () => undefined,
        onReturnLobby: () => undefined,
        onClose: () => undefined,
      });
      const text = modalRoot.textContent ?? '';
      expect(text).toContain('Daily Club Challenge');
      expect(text).toContain('Deal Daily Hand');
      expect(text).not.toContain('Wax-Sealed');
      expect(text).not.toContain('Break Wax Seal');
      expect(text).not.toContain('SEALED');
      modalRoot.remove();
    }

    // P2-4: ParlorTableChrome Old Maid Classic shows card count without "0 pts" and "OLD MAID LIVE!" (not "Q♠ LIVE!")
    {
      const omClassic = new MultiGameController(
        baseConfig({
          gameId: 'old_maid',
          variantId: 'classic',
          playerCount: 3,
          opponents: ['vesper', 'clover'],
          seed: 19,
        }),
        'You',
      );
      const vis = omClassic.getVisualState();
      // Force the Queen cell into odd_queen_alert so we verify the tracker label directly!
      const qCell = vis.tableTracker?.rankGrid?.find((c) => c.rank === 12);
      if (qCell) qCell.status = 'odd_queen_alert';
      const chromeRoot = document.createElement('div');
      document.body.appendChild(chromeRoot);
      renderParlorTableChrome(
        chromeRoot,
        {
          visual: vis,
          stagedCard: null,
          hoverPreview: null,
          activePopover: 'pairs',
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
        },
        {
          onReturnLobby: () => undefined,
          onOpenFolio: () => undefined,
          onCycleSort: () => undefined,
          onToggleHintPopover: () => undefined,
          onUndo: () => undefined,
          onToggleLogPopover: () => undefined,
          onClosePopover: () => undefined,
          onClaimTram: () => undefined,
          onHandCard: () => undefined,
          onPond: () => undefined,
          onPrimaryCoin: () => undefined,
          onRivalSeat: () => undefined,
          onRivalBlindSlot: () => undefined,
          onWildSuit: () => undefined,
          onCenterCard: () => undefined,
          onTableStack: () => undefined,
          onPassEnvelope: () => undefined,
        },
      );
      const html = chromeRoot.innerHTML;
      expect(html).not.toContain('0 pts');
      expect(html).toContain('OLD MAID LIVE!');
      expect(html).not.toContain('Q♠ LIVE!');
      chromeRoot.remove();
    }
  });

  it('P1-9, P1-8 & P2-7 (src/main.ts runtime): routes hearts_queen_drop & shoot_the_moon expressions/actions accurately, blocks concurrent CPU loops during isResolving, and resets stale watchdog timestamps across Human turns', async () => {
    const rivals3 = [{ playerId: 'cpu-1' }, { playerId: 'cpu-2' }, { playerId: 'cpu-3' }];

    // 1. P1-9: hearts_queen_drop CPU->CPU dump: victim gets shock_jolt, dumper gets smug_win + toss_play!
    const cpuToCpuQ = resolveDirectorBeatDispatchPlan(
      {
        kind: 'hearts_queen_drop',
        actorId: 'cpu-1',
        actorCompass: 'west',
        mascotId: 'vesper',
        targetId: 'cpu-2',
        targetCompass: 'north',
        pointsDelta: 13,
        intensity: 'dramatic',
      },
      rivals3,
    )!;
    expect(cpuToCpuQ.beatPayload.actorSeatOrId).toBe('cpu-2');
    expect(cpuToCpuQ.beatPayload.targetSeatOrId).toBe('cpu-2');
    expect(cpuToCpuQ.postExpressions).toEqual([{ target: 'cpu-1', expr: 'smug_win', ms: 1500 }]);
    expect(cpuToCpuQ.postActions).toEqual([{ target: 'cpu-1', action: 'toss_play', ms: 420 }]);

    // 2. P1-9: hearts_queen_drop CPU->Human dump: dumper gets smug_win (1600ms), NOT left in shock_jolt!
    const cpuToHumanQ = resolveDirectorBeatDispatchPlan(
      {
        kind: 'hearts_queen_drop',
        actorId: 'cpu-1',
        actorCompass: 'west',
        mascotId: 'vesper',
        targetId: 'human',
        targetCompass: 'south',
        pointsDelta: 13,
        intensity: 'dramatic',
      },
      rivals3,
    )!;
    expect(cpuToHumanQ.beatPayload.actorSeatOrId).toBe('cpu-1');
    expect(cpuToHumanQ.postExpressions).toEqual([{ target: 'cpu-1', expr: 'smug_win', ms: 1600 }]);

    // 3. P1-9: hearts_queen_drop CPU self-eat (actorId === targetId): jolts in shock, zero smug_win!
    const cpuSelfEatQ = resolveDirectorBeatDispatchPlan(
      {
        kind: 'hearts_queen_drop',
        actorId: 'cpu-2',
        actorCompass: 'north',
        mascotId: 'barnaby',
        targetId: 'cpu-2',
        targetCompass: 'north',
        pointsDelta: 13,
        intensity: 'dramatic',
      },
      rivals3,
    )!;
    expect(cpuSelfEatQ.beatPayload.actorSeatOrId).toBe('cpu-2');
    expect(cpuSelfEatQ.postExpressions).toEqual([]);

    // 4. P1-9: shoot_the_moon by CPU-2: cpu-1 & cpu-3 get shock_jolt, cpu-2 gets smug_win, beat actor is a victim!
    const cpuMoon = resolveDirectorBeatDispatchPlan(
      {
        kind: 'shoot_the_moon',
        actorId: 'cpu-2',
        actorCompass: 'north',
        mascotId: 'vesper',
        pointsDelta: 26,
        intensity: 'dramatic',
      },
      rivals3,
    )!;
    expect(cpuMoon.beatPayload.actorSeatOrId).toBe('cpu-1');
    expect(cpuMoon.postExpressions).toEqual([
      { target: 'cpu-1', expr: 'shock_jolt', ms: 2200 },
      { target: 'cpu-3', expr: 'shock_jolt', ms: 2200 },
      { target: 'cpu-2', expr: 'smug_win', ms: 2200 },
    ]);

    // 5. P1-9: shoot_the_moon by Human: ALL 3 rivals get shock_jolt, zero smug_win!
    const humanMoon = resolveDirectorBeatDispatchPlan(
      {
        kind: 'shoot_the_moon',
        actorId: 'human',
        actorCompass: 'south',
        pointsDelta: 26,
        intensity: 'dramatic',
      },
      rivals3,
    )!;
    expect(humanMoon.beatPayload.actorSeatOrId).toBe('cpu-1');
    expect(humanMoon.postExpressions).toEqual([
      { target: 'cpu-1', expr: 'shock_jolt', ms: 2200 },
      { target: 'cpu-2', expr: 'shock_jolt', ms: 2200 },
      { target: 'cpu-3', expr: 'shock_jolt', ms: 2200 },
    ]);

    // 6. P1-8 & P2-7 runtime test on ClassicsApp prototype methods with Vitest fake timers!
    vi.useFakeTimers();
    try {
      const dispatchBeatSpy = vi.fn();
      const triggerExprSpy = vi.fn();
      const triggerActionSpy = vi.fn();
      const recoverSpy = vi.fn(() => ({ audioEvents: [] }));
      let cpuTurnFlag = true;
      const fakeApp = Object.create(ClassicsApp.prototype) as Record<string, unknown>;
      const broadcastDirector = createBroadcastDirector({
        onBeatLeaseExpired: () => (fakeApp.handleBroadcastWatchdogExpired as () => void)(),
      });
      Object.assign(fakeApp, {
        mode: 'table',
        isFolioOpen: false,
        isResolving: true,
        cpuLoopActive: false,
        cpuLoopOwnerToken: 0,
        runToken: 7,
        lastCpuProgressAtMs: 0,
        cpuWatchdogTimer: null,
        cpuAutoKickTimer: null,
        activeCpuBeatWakeup: null,
        activeCpuBeatStartMs: 0,
        activePopover: null,
        lastHandledRejectionTs: 0,
        save: createDefaultSaveState(),
        broadcastDirector,
        audioEngine: { play: vi.fn(), playInvalidTapReject: vi.fn() },
        tableStage: {
          getDirectorApi: () => ({
            dispatchBeat: dispatchBeatSpy,
            triggerRivalExpression: triggerExprSpy,
            triggerRivalAction: triggerActionSpy,
          }),
          clearStagedHandCard: vi.fn(),
          triggerCardRejectShake: vi.fn(),
        },
        controller: {
          isCpuTurn: () => cpuTurnFlag,
          isRoundOrMatchOver: () => false,
          getVisualState: () => ({ rivals: rivals3 }),
          getLastRejection: () => ({ reason: 'Wait', timestamp: 99 }),
          recoverStuckCpuTurnFallback: recoverSpy,
          setCpuDeliberationState: vi.fn(),
          setOldMaidProwlSlot: vi.fn(),
        },
        renderScreen: vi.fn(),
        openPostHandCeremony: vi.fn(),
      });

      // Verify dispatchDirectorBeats wires dispatchBeat + triggerRivalExpression + triggerRivalAction
      (fakeApp.dispatchDirectorBeats as (b: unknown[]) => void)([
        {
          kind: 'hearts_queen_drop',
          actorId: 'cpu-1',
          targetId: 'cpu-2',
          intensity: 'dramatic',
        },
      ]);
      expect(dispatchBeatSpy).toHaveBeenCalledTimes(1);
      expect(triggerExprSpy).toHaveBeenCalledWith('cpu-1', 'smug_win', 1500);
      expect(triggerActionSpy).toHaveBeenCalledWith('cpu-1', 'toss_play', 420);

      // P1-8: While isResolving === true, driveCpuTurnsIfNeeded and popover/rejection wake sites MUST NOT start a CPU loop!
      await (fakeApp.driveCpuTurnsIfNeeded as (t: number) => Promise<void>)(7);
      expect(fakeApp.cpuLoopActive).toBe(false);
      (fakeApp.handleToggleLogPopover as () => void)();
      (fakeApp.handleTogglePairsPopover as () => void)();
      (fakeApp.handleRejectionIfAny as () => void)();
      expect(fakeApp.cpuLoopActive).toBe(false);

      // P1-8 Watchdog: during an active isResolving awaitCpuBeat dwell, BeatLeaseWatchdog wakes the dwell instead of firing recoverStuckCpuTurnFallback!
      const dwellWakeSpy = vi.fn();
      fakeApp.activeCpuBeatWakeup = dwellWakeSpy;
      fakeApp.lastCpuProgressAtMs = performance.now();
      (fakeApp.armCpuTurnWatchdog as (leaseMs?: number) => void)(2400);
      vi.advanceTimersByTime(6000);
      broadcastDirector.watchdog.check(performance.now());
      expect(dwellWakeSpy).toHaveBeenCalledTimes(1);
      expect(recoverSpy).not.toHaveBeenCalled();

      // P2-7: Returning to Human turn resets lastCpuProgressAtMs to 0 & completes the BeatLeaseWatchdog lease so a 20s Human idle NEVER causes an instant watchdog trip!
      fakeApp.isResolving = false;
      fakeApp.activeCpuBeatWakeup = null;
      fakeApp.lastCpuProgressAtMs = performance.now();
      cpuTurnFlag = false;
      (fakeApp.armCpuTurnWatchdog as () => void)();
      expect(fakeApp.lastCpuProgressAtMs).toBe(0);
      expect(broadcastDirector.watchdog.getStatus(performance.now()).active).toBe(false);

      vi.advanceTimersByTime(20_000);
      cpuTurnFlag = true;
      fakeApp.isResolving = true;
      (fakeApp.armCpuTurnWatchdog as (leaseMs?: number) => void)(2400);
      expect(fakeApp.lastCpuProgressAtMs).toBeGreaterThan(0);
      vi.advanceTimersByTime(1500); // Only 1.5s into new CPU turn — BeatLeaseWatchdog MUST NOT expire!
      broadcastDirector.watchdog.check(performance.now());
      expect(recoverSpy).not.toHaveBeenCalled();
      (fakeApp.clearCpuWatchdogTimer as () => void)();
      broadcastDirector.watchdog.completeBeat();
    } finally {
      vi.useRealTimers();
    }
  });
});
