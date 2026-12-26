import { describe, expect, it, vi } from 'vitest';
import {
  BEGINNER_RULEBOOK_CHAPTERS,
  GAMES_CATALOG,
} from '../../src/core/catalog';
import { MultiGameController } from '../../src/games/MultiGameController';
import type { BlackjackState } from '../../src/games/blackjack/rules';
import type { GinRummyState } from '../../src/games/gin-rummy/rules';
import {
  computeClassicClubPayout,
  getCareerSnapshot,
  loadSaveState,
  recordMatchCareerPayout,
  recordUniversalMatchCompletion,
  VENUE_BOSS_BY_WORLD,
} from '../../src/storage/saveStore';

function makeLocalStorageMock(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

describe('Stage 10 Extension — New-Player Clarity, $37.50 Parity, Tour Boss Order & Honest 4-Game Rulebooks', () => {
  it('1. Natural 21 ($25 bet @ 3:2 = +$37.50) reconciles 100% across Engine, HandOutcome, SaveStore & reload (ZERO $1,038 vs $1,037 drift)', () => {
    vi.stubGlobal('localStorage', makeLocalStorageMock());
    try {
      const ctrl = new MultiGameController(
        {
          gameId: 'blackjack',
          variantId: 'vegas_3_2',
          playerCount: 1,
          opponents: [],
          difficulty: 'club',
          targetMode: 'standard',
          worldId: 'velvet_club',
          deckId: 'royal_classic',
          jumboIndex: false,
          autoPond: false,
          startingBankroll: 1000,
          seed: 20101,
        },
        'You',
      );
      const st = (ctrl as unknown as { blackjackState: BlackjackState }).blackjackState;
      // Put a guaranteed Hero Natural Blackjack (A♠ + K♥) vs Dealer 9♦ + 7♣ on top of shoe!
      // Deal order for 1P: Hero1, Dealer1, Hero2, Dealer2
      st.shoe = [
        ...st.shoe.slice(0, Math.max(0, st.shoe.length - 4)),
        { id: 'c-d2', rank: 7, suit: 'clubs' },
        { id: 'c-h2', rank: 13, suit: 'hearts' },
        { id: 'c-d1', rank: 9, suit: 'diamonds' },
        { id: 'c-h1', rank: 14, suit: 'spades' },
      ];
      ctrl.blackjackDeal(25);
      while (!ctrl.isRoundOrMatchOver()) {
        ctrl.stepCpuTurn();
      }
      const vis = ctrl.getVisualState();
      expect(vis.blackjackHud?.bankroll).toBe(1037.5);
      expect(vis.handOutcome?.payoutChips).toBe(37.5);
      expect(vis.handOutcome?.payoutLabel).toBe('+$37.50 Chips');
      expect(vis.handOutcome?.careerBankrollAfter).toBe(1037.5);

      const payout = computeClassicClubPayout({
        gameId: 'blackjack',
        won: true,
        isMatchOver: false,
        casinoNetChips: 37.5,
      });
      expect(payout.payoutChips).toBe(37.5);
      expect(payout.breakdownLabel).toBe('Blackjack +$37.50');

      const rec = recordMatchCareerPayout({
        gameId: 'blackjack',
        won: true,
        isMatchOver: false,
        casinoNetChips: 37.5,
        bankrollAfterOverride: 1037.5,
        worldId: 'velvet_club',
      });
      expect(rec.deltaChips).toBe(37.5);
      expect(rec.breakdownLabel).toBe('Blackjack +$37.50');
      expect(rec.snapshot.clubBankroll).toBe(1037.5);
      expect(loadSaveState().stats.blackjackBankroll).toBe(1037.5);
      expect(loadSaveState().career?.clubBankroll).toBe(1037.5);

      // Second $25 Natural 21 -> exact $1,075.00 (zero lost half-dollars!)
      const rec2 = recordMatchCareerPayout({
        gameId: 'blackjack',
        won: true,
        isMatchOver: false,
        casinoNetChips: 37.5,
        bankrollAfterOverride: 1075,
        worldId: 'velvet_club',
      });
      expect(rec2.snapshot.clubBankroll).toBe(1075);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('2. Club Career Tour Boss Invariant (`step_24`): Quick-Play non-boss wins NEVER stamp out-of-order BOSS ✓ trophies; beating named Boss unlocks cleanly', () => {
    vi.stubGlobal('localStorage', makeLocalStorageMock());
    try {
      // Win Blackjack in Velvet Club & Gin in Conservatory WITHOUT beating their Venue Boss mascots!
      recordUniversalMatchCompletion('blackjack', true, 1, {
        isMatchOver: false,
        worldId: 'velvet_club',
        opponents: ['clover'], // Velvet Boss is 'vesper', NOT 'clover'!
        casinoNetChips: 50,
      });
      recordUniversalMatchCompletion('gin_rummy', true, 2, {
        isMatchOver: true,
        worldId: 'conservatory_hearth',
        opponents: ['vesper'], // Conservatory Boss is 'bramwell', NOT 'vesper'!
      });
      const snapAfterNonBoss = getCareerSnapshot();
      expect(snapAfterNonBoss.defeatedVenueBosses).toEqual([]);

      // Now genuinely beat Aquarium Boss (Shelldon = 'aldous') -> earns Aquarium Boss Trophy & unlocked status!
      expect(VENUE_BOSS_BY_WORLD.aquarium_slate.mascotId).toBe('aldous');
      recordUniversalMatchCompletion('go_fish', true, 2, {
        isMatchOver: true,
        worldId: 'aquarium_slate',
        opponents: ['aldous'],
      });
      const snapAfterBoss = getCareerSnapshot();
      expect(snapAfterBoss.defeatedVenueBosses).toEqual(['aquarium_slate']);
      const reefStop = snapAfterBoss.allTourStops.find((s) => s.worldId === 'aquarium_slate');
      expect(reefStop?.unlocked).toBe(true);

      // Dirty pre-Stage-10E save (`step_53_shot_3`): Tour Stop 3/6 with phantom crowns on Stops 3..6
      // and Stops 1..2 un-crowned MUST sanitize cleanly so Boss count never exceeds Tour Stop!
      const dirtySave = loadSaveState();
      dirtySave.career = {
        ...(dirtySave.career ?? ({} as NonNullable<typeof dirtySave.career>)),
        careerTierIndex: 2,
        lifetimeEarnings: 4500,
        defeatedVenueBosses: [
          'aquarium_slate',
          'conservatory_hearth',
          'pullman_express',
          'velvet_club',
        ],
        rivalRecords: {
          vesper: { wins: 1, losses: 0, netChips: 250 }, // Won Gin vs Cleo at Pullman, NOT Velvet Club Boss!
          barnaby: { wins: 0, losses: 1, netChips: -50 },
        },
      };
      const cleanSnap = getCareerSnapshot(dirtySave);
      expect(cleanSnap.tourIndex).toBe(2);
      expect(cleanSnap.defeatedVenueBosses).toEqual([]);
      expect(cleanSnap.defeatedVenueBosses.length).toBeLessThanOrEqual(cleanSnap.tourIndex + 1);
      // Also sanitize synthetic dirty saves with empty rivalRecords & 4/6 future crowns on Tour Stop 3/6:
      const dirtySynthetic = loadSaveState();
      dirtySynthetic.career = {
        ...(dirtySynthetic.career ?? ({} as NonNullable<typeof dirtySynthetic.career>)),
        careerTierIndex: 2,
        lifetimeEarnings: 4500,
        defeatedVenueBosses: [
          'aquarium_slate',
          'conservatory_hearth',
          'pullman_express',
          'velvet_club',
        ],
        rivalRecords: {},
      };
      const cleanSynthSnap = getCareerSnapshot(dirtySynthetic);
      expect(cleanSynthSnap.tourIndex).toBe(2);
      expect(cleanSynthSnap.defeatedVenueBosses).toEqual(['aquarium_slate']);
      expect(cleanSynthSnap.defeatedVenueBosses.length).toBeLessThanOrEqual(cleanSynthSnap.tourIndex + 1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('3. Gin Rummy Turn-0 Intro Card & Blackjack Turn-0 Stakes Badge match live Oklahoma / H17 / S17 rules (ZERO hardcoded KNOCK ≤ 10)', () => {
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
        seed: 20301,
      },
      'You',
    );
    const okSt = (ctrlOk as unknown as { ginState: GinRummyState }).ginState;
    okSt.discardPile = [{ id: '8-hearts-ok', rank: 8, suit: 'hearts' }];
    okSt.knockLimit = 8;
    okSt.scoreMultiplier = 1;
    const vis8h = ctrlOk.getVisualState();
    const intro8h = vis8h.northStarTelemetry?.tvBroadcastDirector?.matchupBumper?.stakesBadge ?? '';
    expect(intro8h).toContain('OKLAHOMA');
    expect(intro8h).toContain('KNOCK ≤ 8');
    expect(intro8h).not.toContain('KNOCK ≤ 10');

    const ctrlOkSpade = new MultiGameController(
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
        seed: 20309,
      },
      'You',
    );
    const okStSpade = (ctrlOkSpade as unknown as { ginState: GinRummyState }).ginState;
    okStSpade.discardPile = [{ id: '14-spades-ok', rank: 14, suit: 'spades' }];
    okStSpade.knockLimit = 0;
    okStSpade.scoreMultiplier = 2;
    const visAs = ctrlOkSpade.getVisualState();
    const introAs = visAs.northStarTelemetry?.tvBroadcastDirector?.matchupBumper?.stakesBadge ?? '';
    expect(introAs).toContain('GIN ONLY');
    expect(introAs).toContain('2×♠');

    // Blackjack H17 vs S17 Turn-0 stakes badge honesty
    const ctrlH17 = new MultiGameController(
      {
        gameId: 'blackjack',
        variantId: 'vegas_3_2',
        playerCount: 1,
        opponents: [],
        difficulty: 'club',
        targetMode: 'standard',
        worldId: 'velvet_club',
        deckId: 'royal_classic',
        jumboIndex: false,
        autoPond: false,
        houseRules: { blackjackDealerHitsSoft17: true },
        seed: 20302,
      },
      'You',
    );
    const bjH17Badge =
      ctrlH17.getVisualState().northStarTelemetry?.tvBroadcastDirector?.matchupBumper?.stakesBadge ?? '';
    expect(bjH17Badge).toContain('HIT SOFT 17');

    const ctrlS17 = new MultiGameController(
      {
        gameId: 'blackjack',
        variantId: 'vegas_3_2',
        playerCount: 1,
        opponents: [],
        difficulty: 'club',
        targetMode: 'standard',
        worldId: 'velvet_club',
        deckId: 'royal_classic',
        jumboIndex: false,
        autoPond: false,
        houseRules: { blackjackDealerHitsSoft17: false },
        seed: 20303,
      },
      'You',
    );
    const bjS17Badge =
      ctrlS17.getVisualState().northStarTelemetry?.tvBroadcastDirector?.matchupBumper?.stakesBadge ?? '';
    expect(bjS17Badge).toContain('STAND 17');
  });

  it('4. Canonical 4-Game Rulebooks & Catalog have ZERO factual lies (no Holdem peel/50BB, no BJ hardcoded S17, no Go Fish plaque jargon)', () => {
    const holdemCat = GAMES_CATALOG.find((g) => g.id === 'poker_holdem')!;
    const holdemCatText = JSON.stringify(holdemCat);
    expect(holdemCatText).not.toMatch(/corner-peel|peel your hole|50BB/i);

    const holdemRb = JSON.stringify(BEGINNER_RULEBOOK_CHAPTERS.poker_holdem);
    expect(holdemRb).not.toMatch(/corner-peel|peel your hole|2 face-down Hole Cards/i);
    expect(holdemRb).toMatch(/face-up to you/i);
    expect(holdemRb).toMatch(/Small Blind \(SB\)/i);
    expect(holdemRb).toMatch(/Big Blind \(BB\)/i);

    const bjCat = GAMES_CATALOG.find((g) => g.id === 'blackjack')!;
    const bjCatText = JSON.stringify(bjCat);
    expect(bjCatText).not.toMatch(/\bDAS\b|stand on all 17s \(S17\)/i);

    const bjRb = JSON.stringify(BEGINNER_RULEBOOK_CHAPTERS.blackjack);
    expect(bjRb).not.toMatch(/Classic 3:2 Vegas & High-Roller stand on all 17s/i);
    expect(bjRb).toMatch(/\$10 bet wins \$15/i);
    expect(bjRb).toMatch(/Soft 17/i);
    expect(bjRb).toMatch(/21\+3/i);
    expect(bjRb).toMatch(/House Rules/i);

    const gfRb = JSON.stringify(BEGINNER_RULEBOOK_CHAPTERS.go_fish);
    expect(gfRb).not.toMatch(/pre-game card plaque/i);
    expect(gfRb).toMatch(/4-of-a-kind Books/i);
    expect(gfRb).toMatch(/Table Setup/i);

    const ginRb = JSON.stringify(BEGINNER_RULEBOOK_CHAPTERS.gin_rummy);
    expect(ginRb).toMatch(/Set \(Meld\)/i);
    expect(ginRb).toMatch(/Run \(Meld\)/i);
    expect(ginRb).toMatch(/Deadwood \(DW\)/i);
    expect(ginRb).toMatch(/Undercut/i);
  });

  it('5. Beginner-Clear Coach Hints across all 4 redone games explain concepts in plain English without opaque jargon', () => {
    // A) Blackjack betting & player turn coach
    const ctrlBj = new MultiGameController(
      {
        gameId: 'blackjack',
        variantId: 'vegas_3_2',
        playerCount: 1,
        opponents: [],
        difficulty: 'club',
        targetMode: 'standard',
        worldId: 'velvet_club',
        deckId: 'royal_classic',
        jumboIndex: false,
        autoPond: false,
        houseRules: { blackjackDealerHitsSoft17: true },
        seed: 20501,
      },
      'You',
    );
    const betHint = ctrlBj.requestStructuredHint();
    expect(betHint.reason).toMatch(/21\+3.*3-card poker/i);
    ctrlBj.blackjackDeal(25);
    if (ctrlBj.getVisualState().blackjackHud?.phase === 'player_turn') {
      const turnHint = ctrlBj.requestStructuredHint();
      expect(turnHint.title).toContain('Dealer Hits Soft 17');
      expect(turnHint.title).not.toContain('Vegas H17');
    }

    // B) Gin Rummy coach uses plain-English "Unmatched" / "Deadwood"
    const ctrlGin = new MultiGameController(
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
        seed: 20502,
      },
      'You',
    );
    const ginSt = (ctrlGin as unknown as { ginState: GinRummyState }).ginState;
    ginSt.activePlayerIndex = 0;
    ginSt.phase = 'discarding';
    const ginHint = ctrlGin.requestStructuredHint();
    expect(ginHint.reason).toMatch(/unmatched|deadwood/i);

    // C) Hold'em coach avoids "thin bluff-catcher" jargon
    const ctrlPk = new MultiGameController(
      {
        gameId: 'poker_holdem',
        variantId: 'no_limit_club',
        playerCount: 4,
        opponents: ['vesper', 'barnaby', 'bramwell'],
        difficulty: 'club',
        targetMode: 'standard',
        worldId: 'aquarium_slate',
        deckId: 'royal_classic',
        jumboIndex: false,
        autoPond: false,
        seed: 20503,
      },
      'You',
    );
    const pkHint = ctrlPk.requestStructuredHint();
    expect(pkHint.reason).not.toMatch(/bluff-catcher/i);

    // D) Go Fish coach explains Books/Trios + Pond draw in plain English
    const ctrlGf = new MultiGameController(
      {
        gameId: 'go_fish',
        variantId: 'classic',
        playerCount: 3,
        opponents: ['mochi', 'barnaby'],
        difficulty: 'club',
        targetMode: 'standard',
        worldId: 'park_bench',
        deckId: 'royal_classic',
        jumboIndex: false,
        autoPond: false,
        seed: 20504,
      },
      'You',
    );
    const gfHint = ctrlGf.requestStructuredHint();
    expect(gfHint.reason).toMatch(/Book|Trio/i);
    expect(gfHint.reason).toMatch(/Pond/i);
  });

  it('6. Stage 10E Critic P0 Locks: Gin Take flush hand + empty Discard, BJ 21+3 -$510 explanation, Holdem 4P/6-Max D/SB/BB seat ownership', () => {
    // [S10E-GP-P0-01] Gin Rummy Classic Take Upcard:
    // - Discard pile empties cleanly (0 centerCards), taken card sits flush (isPlayable: true, no -12px drop),
    //   and immediate re-discard of justPickedDiscardId is STILL rejected by authentic Gin rules!
    const ctrlGin = new MultiGameController(
      {
        gameId: 'gin_rummy',
        variantId: 'classic',
        playerCount: 2,
        opponents: ['vesper'],
        difficulty: 'club',
        targetMode: 'standard',
        worldId: 'pullman_express',
        deckId: 'royal_classic',
        jumboIndex: false,
        autoPond: false,
        seed: 20601,
      },
      'You',
    );
    const gSt = (ctrlGin as unknown as { ginState: GinRummyState }).ginState;
    gSt.activePlayerIndex = 0;
    gSt.phase = 'drawing';
    const upcard = gSt.discardPile[gSt.discardPile.length - 1];
    expect(upcard).toBeDefined();
    const takeRes = ctrlGin.handleCenterCardClick('gin_draw_discard');
    expect(takeRes).not.toBeNull();
    const afterTakeVis = ctrlGin.getVisualState();
    expect(afterTakeVis.centerCards).toHaveLength(0);
    const takenInHand = afterTakeVis.humanHand.find((h) => h.card.id === upcard.id);
    expect(takenInHand).toBeDefined();
    expect(takenInHand?.isPlayable).toBe(true);
    const illegalRediscard = ctrlGin.handleHandCardClick(upcard.id);
    expect(illegalRediscard).toBeNull();
    expect(ctrlGin.getVisualState().lastRejection?.reason ?? '').toContain('from Discard');

    // [S10E-GP-P0-02] Blackjack $500 + $10 (21+3) loss: reasonLine explicitly explains 21+3 missed (-$10)
    const ctrlBj = new MultiGameController(
      {
        gameId: 'blackjack',
        variantId: 'high_roller',
        playerCount: 1,
        opponents: [],
        difficulty: 'club',
        targetMode: 'standard',
        worldId: 'velvet_club',
        deckId: 'royal_classic',
        jumboIndex: false,
        autoPond: false,
        seed: 20602,
      },
      'You',
    );
    const bjSt = (ctrlBj as unknown as { blackjackState: BlackjackState }).blackjackState;
    bjSt.phase = 'hand_over';
    bjSt.dealerHoleRevealed = true;
    bjSt.dealerCards = [
      { id: 'd-10-s', rank: 10, suit: 'spades' },
      { id: 'd-8-c', rank: 8, suit: 'clubs' },
    ];
    bjSt.humanHands = [
      {
        handIndex: 0,
        cards: [
          { id: 'p-4-h', rank: 4, suit: 'hearts' },
          { id: 'p-6-d', rank: 6, suit: 'diamonds' },
        ],
        betChips: 500,
        total: 10,
        isSoft: false,
        isNaturalBlackjack: false,
        isSplitAces: false,
        status: 'stood',
        outcome: 'loss',
        netPayoutChips: -500,
      },
    ];
    bjSt.humanNetHandPayoutChips = -510;
    (
      ctrlBj as unknown as {
        activeBlackjackSideBetResult: {
          kind: string;
          label: string;
          payoutMultiplier: number;
          wagerChips: number;
          netPayoutChips: number;
          winningCards: unknown[];
        } | null;
      }
    ).activeBlackjackSideBetResult = {
      kind: 'none',
      label: 'No 21+3',
      payoutMultiplier: 0,
      wagerChips: 10,
      netPayoutChips: -10,
      winningCards: [],
    };
    const bjOutcome = ctrlBj.getVisualState().handOutcome;
    expect(bjOutcome?.headline).toBe('DEALER WINS -$510');
    expect(bjOutcome?.reasonLine).toContain('Dealer 18 beats your 10');
    expect(bjOutcome?.reasonLine).toContain('21+3 missed (-$10)');

    // [S10E-GP-P0-03] Hold'em 4P & 6-Max Turn-0 D / SB / BB seat ownership & compass parity
    for (const opponents of [
      ['barnaby', 'vesper', 'pip'],
      ['barnaby', 'vesper', 'pip', 'mochi', 'aldous'],
    ] as const) {
      const ctrlPk = new MultiGameController(
        {
          gameId: 'poker_holdem',
          variantId: 'no_limit_club',
          playerCount: opponents.length + 1,
          opponents: [...opponents],
          difficulty: 'club',
          targetMode: 'standard',
          worldId: 'park_bench',
          deckId: 'royal_classic',
          jumboIndex: false,
          autoPond: false,
          seed: 20603,
        },
        'You',
      );
      const vis = ctrlPk.getVisualState();
      const bridge = vis.pokerBlackjackState!;
      const stacks = vis.pokerHud!.seatStacks;
      const dSeat = stacks.find((s) => s.isDealer)!;
      const sbSeat = stacks.find((s) => s.isSmallBlind)!;
      const bbSeat = stacks.find((s) => s.isBigBlind)!;
      expect(new Set([dSeat.seatId, sbSeat.seatId, bbSeat.seatId]).size).toBe(3);
      expect(bridge.dealerSeat).toBe(dSeat.compass);
      expect(bridge.smallBlindSeat).toBe(sbSeat.compass);
      expect(bridge.bigBlindSeat).toBe(bbSeat.compass);
      expect(sbSeat.streetBet).toBeGreaterThan(0);
      expect(bbSeat.streetBet).toBeGreaterThan(sbSeat.streetBet);
      if (dSeat.seatId === 'human') {
        expect(sbSeat.seatId).not.toBe('human');
        expect(bbSeat.seatId).not.toBe('human');
      }
    }
  });
});
