import { describe, expect, it } from 'vitest';
import type { ClubTableConfig } from '../../src/games/adapter';
import { MultiGameController } from '../../src/games/MultiGameController';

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

    // Shuffle own fan with primary brass coin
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
    let aceGinCtrl: MultiGameController | null = null;
    for (let s = 1; s <= 120; s += 1) {
      const cand = new MultiGameController(
        baseConfig({ gameId: 'gin_rummy', variantId: 'oklahoma', opponents: ['pip'], seed: s }),
      );
      if (cand.getVisualState().scorepad.subtitle.includes('Knock ≤ 0')) {
        aceGinCtrl = cand;
        break;
      }
    }
    expect(aceGinCtrl).not.toBeNull();
    aceGinCtrl!.handlePondClick(); // Human draws 11th card
    const aceVis = aceGinCtrl!.getVisualState();
    if (!aceVis.coin.enabled) {
      expect(aceVis.coin.topLabel).toBe('GIN ONLY');
      expect(aceGinCtrl!.handlePrimaryCoinClick()).toBeNull();
    }
  });
});
