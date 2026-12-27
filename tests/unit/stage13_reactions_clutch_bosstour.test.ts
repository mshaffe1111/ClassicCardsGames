import { describe, expect, it, vi } from 'vitest';
import type { CanonicalWorldId, GameId, MascotId } from '../../src/core/types';
import { MultiGameController } from '../../src/games/MultiGameController';
import {
  CLUB_TOUR_STOPS,
  SAVE_STORAGE_KEY,
  VENUE_BOSS_BY_WORLD,
  VENUE_BOSS_CROWN_BOUNTY_BY_WORLD,
  createDefaultSaveState,
  getCareerSnapshot,
  getNextBossTourChallengeConfig,
  recordMatchCareerPayout,
  recordUniversalMatchCompletion,
} from '../../src/storage/saveStore';

const ALL_8_GAMES: readonly GameId[] = [
  'go_fish',
  'classic_war',
  'crazy_eights',
  'old_maid',
  'gin_rummy',
  'hearts',
  'poker_holdem',
  'blackjack',
];

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
}

describe('Stage 13 (Chunk 1) — 6-State Live Rival Reactions, Selective 8-Game Clutch Drama & Living 6-Room Boss Tour', () => {
  it('1. Beat-1 CPU Deliberation (`study_cards` + `gazeTarget: own_cards`) & 1:1 parity across all 8 games (zero dead camera stares)', () => {
    for (const gameId of ALL_8_GAMES) {
      const ctrl = new MultiGameController({
        gameId,
        playerCount: gameId === 'hearts' ? 4 : gameId === 'blackjack' ? 3 : 2,
        opponents: ['barnaby', 'vesper', 'bramwell'],
        difficulty: 'club',
        seed: 20261301,
      });
      if (gameId === 'blackjack') {
        ctrl.blackjackDeal(25);
      }
      const preVis = ctrl.getVisualState();
      expect(preVis.rivalReactions).toBeTruthy();
      expect(preVis.northStarTelemetry?.rivalReactions).toEqual(preVis.rivalReactions);

      const targetRival =
        gameId === 'blackjack'
          ? preVis.rivals.find((r) => r.playerId !== 'dealer') ?? preVis.rivals[0]
          : preVis.rivals[0];
      expect(targetRival).toBeTruthy();

      ctrl.setCpuDeliberationState(targetRival.playerId, 'scanning_cards', true, false, 1400);
      const thinkVis = ctrl.getVisualState();
      const rx = thinkVis.rivalReactions?.[targetRival.playerId];
      expect(rx, `${gameId} missing rivalReaction for ${targetRival.playerId}`).toBeTruthy();
      expect(rx?.reaction, `${gameId} expected study_cards during Beat-1 deliberation`).toBe('study_cards');
      expect(rx?.gazeTarget).toBe('own_cards');
      expect(rx?.intensity01).toBeGreaterThanOrEqual(0.65);

      const seatEntry = thinkVis.rivals.find((r) => r.playerId === targetRival.playerId);
      expect(seatEntry?.emotionalReaction).toEqual(rx);
    }
  });

  it('2. Rule-grounded 6-state reaction transitions (`sweat_pressure`, `smug_win`, `shock_jolt -> busted_groan`) & zero Classic Old Maid tell leaks', () => {
    // (a) Hearts Q♠ victim: shock_jolt at t=0ms -> automatic decay to busted_groan after +1,000ms; dumper gets smug_win!
    const hrt = new MultiGameController({
      gameId: 'hearts',
      playerCount: 4,
      opponents: ['clover', 'vesper', 'barnaby'],
      difficulty: 'club',
      seed: 20261302,
    });
    const hInternal = hrt as unknown as {
      heartsState: {
        phase: string;
        trickNumber: number;
        currentTrick: Array<{ seatIndex: number; playerId: string; playerName: string; card: { id: string; suit: string; rank: number } }>;
        players: Array<{ id: string; hand: Array<{ id: string; suit: string; rank: number }> }>;
        activePlayerIndex: number;
      };
    };
    hInternal.heartsState.phase = 'playing';
    hInternal.heartsState.trickNumber = 3;
    hInternal.heartsState.activePlayerIndex = 0;
    hInternal.heartsState.currentTrick = [
      { seatIndex: 1, playerId: 'cpu-1', playerName: 'Sunny', card: { id: 'clubs-10', suit: 'clubs', rank: 10 } },
      { seatIndex: 2, playerId: 'cpu-2', playerName: 'Cleo', card: { id: 'spades-12', suit: 'spades', rank: 12 } },
      { seatIndex: 3, playerId: 'cpu-3', playerName: 'Gus', card: { id: 'clubs-4', suit: 'clubs', rank: 4 } },
    ];
    hInternal.heartsState.players[0].hand = [{ id: 'clubs-2', suit: 'clubs', rank: 2 }];

    // Before completing trick: Q♠ is LIVE on the trick felt -> clutchDrama.reason === 'hearts_qspade' (NOT 'hearts_moon'!)
    const liveQVis = hrt.getVisualState();
    expect(liveQVis.clutchDrama?.active).toBe(true);
    expect(liveQVis.clutchDrama?.reason).toBe('hearts_qspade');
    expect(liveQVis.clutchDrama?.decidingCardId).toBe('spades-12');
    expect(liveQVis.clutchDrama?.spotlightSeatId).toBeTruthy();

    // Complete trick -> Sunny (cpu-1) eats Q♠ (+13), Cleo (cpu-2) dumped Q♠!
    hrt.handleHandCardClick('clubs-2');
    const postTrickT0 = hrt.getVisualState();
    expect(postTrickT0.rivalReactions?.['cpu-1']?.reaction).toBe('shock_jolt');
    expect(postTrickT0.rivalReactions?.['cpu-2']?.reaction).toBe('smug_win');

    // Advance reaction clock +1,050ms -> Sunny settles from shock_jolt into busted_groan!
    hrt.advanceRivalReactionClockForTest(1050);
    const postTrickT1050 = hrt.getVisualState();
    expect(postTrickT1050.rivalReactions?.['cpu-1']?.reaction).toBe('busted_groan');

    // (b) Species sweat weighting & Blackjack stiff 15 vs Dealer Ace: Sunny sweats visibly harder than Hector!
    const bj = new MultiGameController({
      gameId: 'blackjack',
      playerCount: 3,
      opponents: ['clover', 'bramwell'],
      difficulty: 'club',
      seed: 20261303,
    });
    bj.blackjackDeal(25);
    const bjInt = bj as unknown as {
      blackjackState: {
        phase: string;
        activeActorId: string;
        dealerCards: Array<{ id: string; suit: string; rank: number }>;
        tablemates: Array<{
          seatId: string;
          mascotId: MascotId;
          hands: Array<{ cards: Array<{ id: string; suit: string; rank: number }>; total: number; isSoft: boolean; status: string }>;
          activeHandIndex: number;
        }>;
      };
    };
    bjInt.blackjackState.phase = 'player_turn';
    bjInt.blackjackState.activeActorId = 'human';
    bjInt.blackjackState.dealerCards[0] = { id: 'd0-spades-14', suit: 'spades', rank: 14 };
    for (const tm of bjInt.blackjackState.tablemates) {
      tm.hands[0].total = 15;
      tm.hands[0].isSoft = false;
      tm.hands[0].status = 'active';
    }
    const bjSweatVis = bj.getVisualState();
    const sunnySeat = bjSweatVis.rivals.find((r) => r.mascotId === 'clover')!;
    const hectorSeat = bjSweatVis.rivals.find((r) => r.mascotId === 'bramwell')!;
    if (sunnySeat && hectorSeat && sunnySeat.playerId !== 'dealer' && hectorSeat.playerId !== 'dealer') {
      expect(bjSweatVis.rivalReactions?.[sunnySeat.playerId]?.reaction).toBe('sweat_pressure');
      expect(bjSweatVis.rivalReactions?.[hectorSeat.playerId]?.reaction).toBe('sweat_pressure');
      expect(bjSweatVis.rivalReactions![sunnySeat.playerId].intensity01).toBeGreaterThan(
        bjSweatVis.rivalReactions![hectorSeat.playerId].intensity01,
      );
    }

    // (c) Classic Old Maid hover NEVER leaks hidden Queen via sweat_pressure!
    const omClassic = new MultiGameController({
      gameId: 'old_maid',
      variantId: 'classic',
      playerCount: 2,
      opponents: ['clover'],
      difficulty: 'club',
      seed: 20261304,
    });
    const omClassicVis0 = omClassic.getVisualState();
    const omDonor = omClassicVis0.rivals[0];
    for (let slot = 0; slot < omDonor.handCount; slot += 1) {
      omClassic.setOldMaidHoverTension(omDonor.playerId, slot);
      const hv = omClassic.getVisualState();
      expect(hv.rivalReactions?.[omDonor.playerId]?.reason).not.toBe('old_maid_hover_tell_sweat');
    }
  });

  it('3. Selective 8-game `clutchDrama`: ZERO false alarms on Turn-1 routine play or routine $25 BJ/Hold’em single-hand wins, firing ONLY on true climaxes', () => {
    for (const gameId of ALL_8_GAMES) {
      const ctrl = new MultiGameController({
        gameId,
        playerCount: gameId === 'hearts' ? 4 : 2,
        opponents: ['barnaby', 'vesper', 'bramwell'],
        difficulty: 'club',
        seed: 20261305,
      });
      if (gameId === 'blackjack') {
        ctrl.blackjackDeal(15);
      }
      const turn1Vis = ctrl.getVisualState();
      expect(
        turn1Vis.clutchDrama,
        `${gameId} fired a false-alarm Turn-1 clutchDrama (${JSON.stringify(turn1Vis.clutchDrama)})!`,
      ).toBeNull();
    }

    // Routine small Blackjack win ($25 on $1,000 bankroll, no Double/Split) -> clutchDrama stays null!
    const bjRoutine = new MultiGameController({
      gameId: 'blackjack',
      playerCount: 1,
      opponents: ['bramwell'],
      difficulty: 'club',
      seed: 20261306,
    });
    bjRoutine.blackjackDeal(25);
    let guard = 0;
    while (!bjRoutine.isRoundOrMatchOver() && guard < 20) {
      guard += 1;
      const v = bjRoutine.getVisualState();
      if (v.blackjackHud?.phase === 'insurance_offer') bjRoutine.blackjackInsurance(false, false);
      else if (v.blackjackHud?.canStand) bjRoutine.blackjackStand();
      else if (bjRoutine.isCpuTurn()) bjRoutine.stepCpuTurn();
      else break;
    }
    expect(bjRoutine.getVisualState().clutchDrama).toBeNull();

    // High-stakes Blackjack wager ($400 on $1,000 bankroll = 40%!) -> fires `bj_high_stakes` with `spotlightSeatId`!
    const bjHigh = new MultiGameController({
      gameId: 'blackjack',
      playerCount: 1,
      opponents: ['bramwell'],
      difficulty: 'club',
      seed: 20261306,
    });
    bjHigh.blackjackDeal(400);
    guard = 0;
    let sawHighStakesClutch = false;
    while (guard < 25) {
      guard += 1;
      const v = bjHigh.getVisualState();
      if (v.clutchDrama?.active && v.clutchDrama.reason === 'bj_high_stakes') {
        sawHighStakesClutch = true;
        expect(v.clutchDrama.spotlightSeatId).toBeTruthy();
      }
      if (v.blackjackHud?.phase === 'hand_over' && v.blackjackHud.dealerRevealStep === 'settled') break;
      if (v.blackjackHud?.phase === 'insurance_offer') bjHigh.blackjackInsurance(false, false);
      else if (v.blackjackHud?.canStand) bjHigh.blackjackStand();
      else if (bjHigh.isCpuTurn()) bjHigh.stepCpuTurn();
      else break;
    }
    expect(sawHighStakesClutch).toBe(true);
  });

  it('4. Living 6-Room Boss Tour: `getNextBossTourChallengeConfig()`, live `activeBossChallenge`/`bossMatchInfo`, and one-time `+$250..+$1,500` Crown Bounty persistence', () => {
    const mem = createMemoryStorage();
    vi.stubGlobal('window', { localStorage: mem });
    vi.stubGlobal('localStorage', mem);
    try {
      const fresh = createDefaultSaveState();
      mem.setItem(SAVE_STORAGE_KEY, JSON.stringify(fresh));

      const expectedBounties: Record<CanonicalWorldId, number> = {
        park_bench: 250,
        kitchen_morning: 400,
        aquarium_slate: 600,
        conservatory_hearth: 850,
        pullman_express: 1150,
        velvet_club: 1500,
      };
      expect(VENUE_BOSS_CROWN_BOUNTY_BY_WORLD).toEqual(expectedBounties);

      // Step 1: Next challenge starts at Stop 1 (Park Bench vs Gus, +$250)
      const next1 = getNextBossTourChallengeConfig();
      expect(next1.stopIndex).toBe(0);
      expect(next1.stopNumber).toBe(1);
      expect(next1.roomId).toBe('park_bench');
      expect(next1.bossMascotId).toBe('barnaby');
      expect(next1.crownBountyDollars).toBe(250);
      expect(next1.alreadyCrowned).toBe(false);
      expect(next1.opponents).toContain('barnaby');

      // Non-boss match in Park Bench (facing Cleo instead of Gus) -> activeBossChallenge === null
      const nonBossCtrl = new MultiGameController({
        gameId: 'go_fish',
        worldId: 'park_bench',
        playerCount: 2,
        opponents: ['vesper'],
        seed: 20261307,
      });
      expect(nonBossCtrl.getVisualState().activeBossChallenge).toBeNull();
      expect(nonBossCtrl.getVisualState().bossMatchInfo).toBeNull();

      // Boss match in Park Bench (facing Gus) -> activeBossChallenge & bossMatchInfo live!
      const bossCtrl = new MultiGameController({
        gameId: next1.gameId,
        variantId: next1.variantId,
        worldId: next1.worldId,
        playerCount: next1.playerCount,
        opponents: next1.opponents,
        difficulty: next1.difficulty,
        targetMode: next1.targetMode,
        seed: 20261308,
      });
      const bossVis = bossCtrl.getVisualState();
      expect(bossVis.activeBossChallenge).toMatchObject({
        roomId: 'park_bench',
        bossMascotId: 'barnaby',
        bossName: 'Gus',
        stopIndex: 0,
        stopNumber: 1,
        crownBountyDollars: 250,
        alreadyCrowned: false,
        justDefeatedBoss: false,
      });
      expect(bossVis.bossMatchInfo).toMatchObject({
        isBossMatch: true,
        worldId: 'park_bench',
        bossMascotId: 'barnaby',
        crownBountyDollars: 250,
        alreadyDefeated: false,
        justDefeatedBoss: false,
      });

      // Win Stop 1 Boss Match -> awards +$250 Crown Bounty ONCE, advances nextBossChallenge to Stop 2 (Kitchen vs Hank, +$400)!
      const bankrollBefore = getCareerSnapshot().clubBankroll;
      const winStop1 = recordUniversalMatchCompletion('go_fish', true, 2, {
        isMatchOver: true,
        worldId: 'park_bench',
        opponents: ['barnaby'],
        difficulty: 'relaxed',
      });
      expect(winStop1.justDefeatedBoss).toBe(true);
      expect(winStop1.crownBountyAwardedDollars).toBe(250);
      expect(winStop1.activeBossChallenge?.justDefeatedBoss).toBe(true);
      expect(winStop1.activeBossChallenge?.unlockedNextRoomId).toBe('kitchen_morning');
      expect(winStop1.careerBreakdownLabel).toContain('Boss Crown +$250');
      expect((winStop1.careerSnapshot?.clubBankroll ?? 0) - bankrollBefore).toBeGreaterThanOrEqual(250);

      // Rematch victory vs ALREADY-crowned Park Boss -> awards $0 duplicate Crown Bounty (`justDefeatedBoss: false`)!
      const rematchStop1 = recordMatchCareerPayout({
        gameId: 'go_fish',
        won: true,
        isMatchOver: true,
        worldId: 'park_bench',
        opponents: ['barnaby'],
        difficulty: 'relaxed',
      });
      expect(rematchStop1.justDefeatedBoss).toBe(false);
      expect(rematchStop1.crownBountyAwardedDollars).toBe(0);

      // Next Boss Tour challenge automatically advances to Stop 2 (`kitchen_morning`, Hank `mochi`, `$400`)!
      const next2 = getNextBossTourChallengeConfig();
      expect(next2.stopIndex).toBe(1);
      expect(next2.roomId).toBe('kitchen_morning');
      expect(next2.bossMascotId).toBe(VENUE_BOSS_BY_WORLD.kitchen_morning.mascotId);
      expect(next2.crownBountyDollars).toBe(400);
      expect(CLUB_TOUR_STOPS).toHaveLength(6);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('5. [BUG-TESTER-11.2 & 12]: Hold’em All-In outs tag YOUR OUTS vs DODGE (<RIVAL>) & uncontested pot shows both pot and net gain', () => {
    const pk = new MultiGameController({
      gameId: 'poker_holdem',
      playerCount: 2,
      opponents: ['pip'],
      difficulty: 'club',
      seed: 20261309,
    });

    // (a) Uncontested preflop fold: Hero wins pot where Hero posted blind -> `You took $X pot (+$Y net)`!
    const pkInt = pk as unknown as {
      pokerState: {
        phase: string;
        street: string;
        potChips: number;
        settledPotChips: number;
        seats: Array<{
          id: string;
          name: string;
          isHuman: boolean;
          stack: number;
          startingHandStack: number;
          folded: boolean;
          eliminated: boolean;
          allIn: boolean;
          holeCards: Array<{ id: string; suit: string; rank: number }>;
          revealedAtShowdown?: boolean;
        }>;
        communityCards: Array<{ id: string; suit: string; rank: number }>;
        postHandXRay: {
          handNumber: number;
          totalPotChips: number;
          boardCards: Array<{ id: string; suit: string; rank: number }>;
          sidePots: [];
          winnerSeatIds: string[];
          revealedHoleCards: Record<string, unknown>;
          showdownRankings: [];
          winProbCurve: [];
          turningPoint: { step: number; street: string; actorId: string; headline: string; subline: string; swingPct: number };
          bluffConfessions: [];
        };
      };
    };
    pkInt.pokerState.phase = 'hand_over';
    pkInt.pokerState.potChips = 45;
    pkInt.pokerState.settledPotChips = 45;
    pkInt.pokerState.seats[0].startingHandStack = 500;
    pkInt.pokerState.seats[0].stack = 535; // +$35 net from $45 pot!
    pkInt.pokerState.seats[0].folded = false;
    pkInt.pokerState.seats[1].startingHandStack = 500;
    pkInt.pokerState.seats[1].stack = 465;
    pkInt.pokerState.seats[1].folded = true;
    pkInt.pokerState.postHandXRay = {
      handNumber: 1,
      totalPotChips: 45,
      boardCards: [],
      sidePots: [],
      winnerSeatIds: ['human'],
      revealedHoleCards: {},
      showdownRankings: [],
      winProbCurve: [],
      turningPoint: { step: 1, street: 'preflop', actorId: 'human', headline: 'Uncontested', subline: '', swingPct: 20 },
      bluffConfessions: [],
    };
    const uncontestedVis = pk.getVisualState();
    expect(uncontestedVis.handOutcome?.headline).toContain('YOU WIN +$35');
    expect(uncontestedVis.handOutcome?.reasonLine).toBe('You took $45 pot (+$35 net)');

    // (b) All-In runout where Hero leads 81% vs Glimmer 19% -> Glimmer's outs row explicitly tags `DODGE ... (GLIMMER)`,
    // AND when Hero trails 19% vs Glimmer 81% -> Hero's outs row explicitly tags `YOUR ... OUTS`!
    const pkAllIn = new MultiGameController({
      gameId: 'poker_holdem',
      playerCount: 2,
      opponents: ['pip'],
      difficulty: 'club',
      seed: 20261310,
    });
    const fakeClubOuts = [
      { id: 'clubs-13', suit: 'clubs', rank: 13 },
      { id: 'clubs-12', suit: 'clubs', rank: 12 },
      { id: 'clubs-8', suit: 'clubs', rank: 8 },
      { id: 'clubs-6', suit: 'clubs', rank: 6 },
      { id: 'clubs-4', suit: 'clubs', rank: 4 },
      { id: 'clubs-3', suit: 'clubs', rank: 3 },
      { id: 'clubs-2', suit: 'clubs', rank: 2 },
      { id: 'spades-14', suit: 'spades', rank: 14 },
    ];
    const aiSt = (
      pkAllIn as unknown as {
        pokerState: typeof pkInt.pokerState & {
          allInRunout: {
            street: string;
            exact: boolean;
            boardsEvaluated: number;
            seatEquities: Record<string, number>;
            seatOuts: Record<string, Array<{ id: string; suit: string; rank: number }>>;
            seatCategories: Record<string, string>;
          } | null;
        };
      }
    ).pokerState;
    const glimmerId = aiSt.seats[1].id;
    aiSt.phase = 'all_in_runout';
    aiSt.street = 'turn';
    aiSt.seats[0].allIn = true;
    aiSt.seats[0].folded = false;
    aiSt.seats[0].holeCards = [
      { id: 'spades-10', suit: 'spades', rank: 10 },
      { id: 'hearts-7', suit: 'hearts', rank: 7 },
    ];
    aiSt.seats[1].allIn = true;
    aiSt.seats[1].folded = false;
    aiSt.seats[1].holeCards = [
      { id: 'clubs-14', suit: 'clubs', rank: 14 },
      { id: 'clubs-9', suit: 'clubs', rank: 9 },
    ];
    aiSt.communityCards = [
      { id: 'clubs-11', suit: 'clubs', rank: 11 },
      { id: 'diamonds-10', suit: 'diamonds', rank: 10 },
      { id: 'clubs-5', suit: 'clubs', rank: 5 },
      { id: 'diamonds-7', suit: 'diamonds', rank: 7 },
    ];
    aiSt.allInRunout = {
      street: 'turn',
      exact: true,
      boardsEvaluated: 44,
      seatEquities: { human: 81.8, [glimmerId]: 18.2 },
      seatOuts: { human: [], [glimmerId]: fakeClubOuts },
      seatCategories: { human: 'Two Pair', [glimmerId]: 'Flush Draw' },
    };
    const allInVis = pkAllIn.getVisualState();
    const glimmerRow = allInVis.pokerHud?.allInEquity?.rows.find((r) => r.seatId === glimmerId);
    expect(glimmerRow).toBeTruthy();
    expect(glimmerRow?.isFavorite).toBe(false);
    expect(glimmerRow?.outsSummary).toMatch(/^DODGE 8 \(GLIMMER\)/);

    // Flip roles: Hero trails 18.2% with 8 outs -> `YOUR 8 OUTS • ...`!
    aiSt.allInRunout = {
      street: 'turn',
      exact: true,
      boardsEvaluated: 44,
      seatEquities: { human: 18.2, [glimmerId]: 81.8 },
      seatOuts: { human: fakeClubOuts, [glimmerId]: [] },
      seatCategories: { human: 'Flush Draw', [glimmerId]: 'Two Pair' },
    };
    const heroTrailVis = pkAllIn.getVisualState();
    const heroRow = heroTrailVis.pokerHud?.allInEquity?.rows.find((r) => r.seatId === 'human');
    expect(heroRow?.isFavorite).toBe(false);
    expect(heroRow?.outsSummary).toMatch(/^YOUR 8 OUTS/);
  });

  it('6. 8-Game Multi-Step Reaction & Clutch Integrity Sweep: valid 6-state values, bounded intensity [0..1], and zero throws across all 8 games', () => {
    const validReactions = new Set([
      'neutral',
      'shock_jolt',
      'smug_win',
      'sweat_pressure',
      'busted_groan',
      'study_cards',
    ]);
    for (const gameId of ALL_8_GAMES) {
      const ctrl = new MultiGameController({
        gameId,
        playerCount: gameId === 'hearts' ? 4 : gameId === 'poker_holdem' ? 4 : 2,
        opponents: ['barnaby', 'vesper', 'bramwell'],
        difficulty: 'club',
        seed: 20261320,
      });
      if (gameId === 'blackjack') {
        ctrl.blackjackDeal(25);
      }
      for (let step = 0; step < 18; step += 1) {
        const v = ctrl.getVisualState();
        expect(v.rivalReactions).toBeTruthy();
        for (const rv of v.rivals) {
          const rx = v.rivalReactions?.[rv.playerId];
          expect(rx, `${gameId} step ${step} missing reaction for ${rv.playerId}`).toBeTruthy();
          expect(validReactions.has(rx!.reaction)).toBe(true);
          expect(rx!.intensity01).toBeGreaterThanOrEqual(0);
          expect(rx!.intensity01).toBeLessThanOrEqual(1);
          expect(rv.emotionalReaction).toEqual(rx);
        }
        if (v.clutchDrama) {
          expect(v.clutchDrama.active).toBe(true);
          expect(v.clutchDrama.level01).toBeGreaterThan(0);
          expect(v.clutchDrama.level01).toBeLessThanOrEqual(1);
        }
        if (ctrl.isRoundOrMatchOver()) break;
        if (ctrl.isCpuTurn()) {
          ctrl.stepCpuTurn();
        } else if (gameId === 'classic_war') {
          ctrl.handlePrimaryCoinClick();
        } else if (gameId === 'blackjack') {
          if (v.blackjackHud?.phase === 'insurance_offer') ctrl.blackjackInsurance(false, false);
          else if (v.blackjackHud?.canStand) ctrl.blackjackStand();
          else break;
        } else if (gameId === 'poker_holdem') {
          if (v.pokerHud?.canCheck) ctrl.pokerCheck();
          else if (v.pokerHud?.canCall) ctrl.pokerCall();
          else break;
        } else if (v.humanHand.length > 0) {
          const legal = v.humanHand.find((c) => c.isPlayable !== false) ?? v.humanHand[0];
          ctrl.handleHandCardClick(legal.card.id);
        } else {
          break;
        }
      }
    }
  });

  it('7. Live Tester Batch #1B & #29 Closures: Go Fish `lastAskedLabel` + zero stale pending-ask outcome/transfer leak, and Classic War Face-Card/3-streak reactions + lead/trail banter guard', () => {
    // (a) Go Fish: `lastAskedLabel` populates cleanly AND `pendingHumanReply` clears prior-turn transfer/outcome!
    const gf = new MultiGameController({
      gameId: 'go_fish',
      playerCount: 3,
      opponents: ['clover', 'chameleon'],
      difficulty: 'club',
      seed: 20261331,
    });
    const gfInt = gf as unknown as {
      lastGoFishCardTransferEvent: unknown;
      lastGoFishActiveAskBeat: {
        seq: number;
        askerId: string;
        askerName: string;
        targetId: string;
        targetName: string;
        rank: number;
        outcome: string;
        count: number;
        dwellMs: number;
      } | null;
      lastGoFishActiveAskBeatExpiresAtMs: number;
      goFishSession: {
        getState: () => {
          phase: string;
          pendingHumanReply?: { askerId: string; askerName: string; rank: number; callHook?: boolean };
          history: Array<{ seq: number; kind: string; actorId: string; targetId?: string; rank?: number }>;
        };
      };
    };
    const gfSt = gfInt.goFishSession.getState();
    gfSt.history.push({ seq: 1, kind: 'ask_miss', actorId: 'cpu-1', targetId: 'cpu-2', rank: 7 });
    // Simulate a stale prior-turn `gave_cards` beat + transfer still lingering in memory when Sunny asks Hero:
    gfInt.lastGoFishActiveAskBeat = {
      seq: 2,
      askerId: 'human',
      askerName: 'You',
      targetId: 'cpu-2',
      targetName: 'Camille',
      rank: 5,
      outcome: 'gave_cards',
      count: 1,
      dwellMs: 2200,
    };
    gfInt.lastGoFishActiveAskBeatExpiresAtMs = Date.now() + 5000;
    gfInt.lastGoFishCardTransferEvent = {
      seq: 2,
      kind: 'give',
      fromSeatId: 'cpu-2',
      toSeatId: 'human',
      rank: 5,
      cards: [{ id: 'clubs-5', suit: 'clubs', rank: 5 }],
      count: 1,
      faceUp: true,
      durationMs: 650,
    };
    gfSt.phase = 'awaiting_human_reply';
    gfSt.pendingHumanReply = { askerId: 'cpu-1', askerName: 'Sunny', rank: 9 };

    const gfVis = gf.getVisualState();
    const gfMon = gfVis.northStarTelemetry?.goFishMonitor;
    expect(gfMon?.awaitingHumanReply).toBe(true);
    expect(gfMon?.activeAskBeat).toBeNull();
    expect(gfMon?.cardTransferEvent).toBeNull();
    const sunnyMon = gfMon?.rivals.find((r) => r.seatId === 'cpu-1');
    expect(sunnyMon?.lastAskedRank).toBe(7);
    expect(sunnyMon?.lastAskedLabel).toBe('Last Asked: 7s');
    const sunnySeat = gfVis.rivals.find((r) => r.playerId === 'cpu-1');
    expect(sunnySeat?.lastAskedLabel).toBe('Last Asked: 7s');

    // (b) Classic War Blitz 26: Face-Card (`J/Q/K/A`) capture fires wince (`shock_jolt -> busted_groan`) + `YOU TOOK J♠!`,
    // AND when Hector leads 27-25 in total cards and loses a routine low-card flip (4 > 2), he NEVER fires salty trailing grumble!
    const war = new MultiGameController({
      gameId: 'classic_war',
      variantId: 'blitz',
      playerCount: 2,
      opponents: ['bramwell'],
      difficulty: 'club',
      seed: 20261332,
    });
    const warInt = war as unknown as {
      warState: {
        players: Array<{
          id: string;
          name: string;
          drawDeck: Array<{ id: string; suit: string; rank: number }>;
          reserve: Array<{ id: string; suit: string; rank: number }>;
          spoils: Array<{ id: string; suit: string; rank: number }>;
        }>;
      };
      activeBanterSlips: Map<string, { text: string; tone?: string }>;
    };
    // Stack deck so Hector leads 28 vs 24 BEFORE flip, then Hero's 4♥ beats Hector's 2♣ -> Hector STILL leads 27 vs 25!
    const allCards = [
      ...warInt.warState.players[0].drawDeck,
      ...warInt.warState.players[0].reserve,
      ...warInt.warState.players[0].spoils,
      ...warInt.warState.players[1].drawDeck,
      ...warInt.warState.players[1].reserve,
      ...warInt.warState.players[1].spoils,
    ];
    const h4 = allCards.find((c) => c.rank === 4)!;
    const c2 = allCards.find((c) => c.rank === 2)!;
    const kHero = allCards.find((c) => c.rank === 13)!;
    const jCpu = allCards.find((c) => c.rank === 11)!;
    const rest = allCards.filter((c) => c.id !== h4.id && c.id !== c2.id && c.id !== kHero.id && c.id !== jCpu.id);
    warInt.warState.players[0].spoils = [];
    warInt.warState.players[1].spoils = [];
    warInt.warState.players[0].reserve = [h4];
    warInt.warState.players[0].drawDeck = [...rest.slice(0, 22), kHero]; // pop() draws kHero next; 24 -> 25 after winning 4>2
    warInt.warState.players[1].reserve = [c2];
    warInt.warState.players[1].drawDeck = [...rest.slice(22), jCpu]; // pop() draws jCpu next; 28 -> 27 after losing 4>2 (still leads 27-25!)

    warInt.activeBanterSlips.clear();
    war.handlePrimaryCoinClick();
    const afterLowWinVis = war.getVisualState();
    expect(afterLowWinVis.classicWarHud?.humanCards).toBe(25);
    expect(afterLowWinVis.classicWarHud?.rivalCards).toBe(27);
    expect(afterLowWinVis.classicWarHud?.lastDuelCallout).toContain('YOU +2');
    // Hector still leads 27-25 -> zero salty losing_grumble toast emitted!
    expect(warInt.activeBanterSlips.size).toBe(0);

    // Next flip: Hero's King captures Hector's Jack (`rank 11` Face Card!) -> Hector winces (`shock_jolt`) & HUD calls out `YOU TOOK J...`!
    war.handlePrimaryCoinClick();
    const afterFaceCaptureVis = war.getVisualState();
    expect(afterFaceCaptureVis.classicWarHud?.lastDuelCallout).toMatch(/^YOU TOOK J/);
    expect(afterFaceCaptureVis.rivalReactions?.['cpu-1']?.reaction).toBe('shock_jolt');
  });

  it('8. Live Tester Batch #2 Closures (`[PROPOSAL-TESTER-26 & 27]`): Sunny Old Maid drooped-ear/flinch tell parity & Gin Rummy 3+-card meld-only `groupKind` across all sort modes', () => {
    // (a) Old Maid Final-2 with Sunny (`clover`): commentary matches worried/drooped-ear reaction pose (zero "PERKED")!
    const omSunny = new MultiGameController({
      gameId: 'old_maid',
      variantId: 'tell_hunter',
      playerCount: 2,
      opponents: ['clover'],
      difficulty: 'club',
      seed: 20261333,
    });
    const omInt = omSunny as unknown as {
      oldMaidState: {
        phase: string;
        activePlayerIndex: number;
        initialDealtPairsPending?: boolean;
        players: Array<{ id: string; isSafe: boolean; hand: Array<{ id: string; suit: string; rank: number }> }>;
      };
    };
    omInt.oldMaidState.phase = 'playing';
    omInt.oldMaidState.initialDealtPairsPending = false;
    omInt.oldMaidState.activePlayerIndex = 0;
    omInt.oldMaidState.players[0].hand = [{ id: 'hearts-7', suit: 'hearts', rank: 7 }];
    omInt.oldMaidState.players[1].hand = [
      { id: 'clubs-7', suit: 'clubs', rank: 7 },
      { id: 'spades-12', suit: 'spades', rank: 12 },
    ];
    const omVis = omSunny.getVisualState();
    const tellLine = omVis.northStarTelemetry?.oldMaidFinalDraw?.hoverTellCommentary ?? '';
    expect(tellLine).toMatch(/DROOPED|FLINCHED/);
    expect(tellLine).not.toMatch(/PERKED/);

    // (b) Gin Rummy with `2♣, 6♣, 2♦, 4♦, 2♠, 3♠` + 4 unmelded deadwood cards:
    // ONLY confirmed 3-card set `2♣, 2♦, 2♠` is marked as a meld (`set`/`hasPairMate: true`),
    // while `6♣, 4♦, 3♠` stay strictly `groupKind === 'single'`, `groupSize === 1`, `hasPairMate === false` across ALL sort modes!
    const gin = new MultiGameController({
      gameId: 'gin_rummy',
      playerCount: 2,
      opponents: ['vesper'],
      difficulty: 'club',
      seed: 20261334,
    });
    const ginInt = gin as unknown as {
      ginState: {
        players: Array<{ hand: Array<{ id: string; suit: string; rank: number }> }>;
      };
    };
    ginInt.ginState.players[0].hand = [
      { id: 'clubs-2', suit: 'clubs', rank: 2 },
      { id: 'clubs-6', suit: 'clubs', rank: 6 },
      { id: 'diamonds-2', suit: 'diamonds', rank: 2 },
      { id: 'diamonds-4', suit: 'diamonds', rank: 4 },
      { id: 'spades-2', suit: 'spades', rank: 2 },
      { id: 'spades-3', suit: 'spades', rank: 3 },
      { id: 'hearts-9', suit: 'hearts', rank: 9 },
      { id: 'clubs-9', suit: 'clubs', rank: 9 }, // 2-card deadwood pair of 9s — MUST NOT highlight as a meld!
      { id: 'hearts-13', suit: 'hearts', rank: 13 },
      { id: 'diamonds-11', suit: 'diamonds', rank: 11 },
    ];
    for (const mode of ['melds', 'suit', 'rank'] as const) {
      gin.setHandSortMode(mode);
      const gv = gin.getVisualState();
      for (const hc of gv.humanHand) {
        const isTwoSet = hc.card.rank === 2;
        if (!isTwoSet) {
          expect(hc.groupKind, `mode=${mode} card=${hc.card.id}`).toBe('single');
          expect(hc.groupSize, `mode=${mode} card=${hc.card.id}`).toBe(1);
          expect(Boolean(hc.hasPairMate), `mode=${mode} card=${hc.card.id}`).toBe(false);
        }
      }
    }
  });

  it('9. [RC1-TESTER-P0-01]: Go Fish 3P CPU-asks-CPU `"GO FISH!" -> Pond Draw -> Hero Turn` clears `pondDrawSeatId` & CPU `goFishExchange` on CPU-loop exit (zero stuck `DRAWING...` monitor lock)', () => {
    const gf3 = new MultiGameController({
      gameId: 'go_fish',
      playerCount: 3,
      opponents: ['pip', 'mochi'], // Glimmer (cpu-1), Hank (cpu-2)
      difficulty: 'club',
      seed: 20261399,
    });
    const gfInt = gf3 as unknown as {
      pendingGoFishCpuAsk: {
        type: 'ASK';
        actorId: string;
        targetId: string;
        rank: number;
        callHook: boolean;
      } | null;
      goFishSession: {
        getState: () => {
          phase: string;
          activePlayerIndex: number;
          players: Array<{ id: string; isHuman: boolean; hand: Array<{ id: string; suit: string; rank: number }> }>;
          pond: Array<{ id: string; suit: string; rank: number }>;
        };
      };
    };
    const st = gfInt.goFishSession.getState();
    // Seat 2 (Hank `cpu-2`, right before Human seat 0!) asks Seat 1 (Glimmer `cpu-1`) for 4s, Glimmer has only 9s -> GO FISH!
    // Hank draws a 7♣ (not 4!) from pond -> turn immediately advances to Seat 0 (Human)!
    st.phase = 'awaiting_ask';
    st.activePlayerIndex = 2;
    st.players[0].hand = [{ id: 'spades-10', suit: 'spades', rank: 10 }];
    st.players[1].hand = [{ id: 'hearts-9', suit: 'hearts', rank: 9 }];
    st.players[2].hand = [{ id: 'clubs-4', suit: 'clubs', rank: 4 }];
    st.pond = [
      { id: 'diamonds-8', suit: 'diamonds', rank: 8 },
      { id: 'clubs-7', suit: 'clubs', rank: 7 },
    ];
    gfInt.pendingGoFishCpuAsk = {
      type: 'ASK',
      actorId: 'cpu-2',
      targetId: 'cpu-1',
      rank: 4,
      callHook: false,
    };

    // Beat 2 executes atomically (`t = 0ms` during Beat-2 dwell): pond flight & response statement exist for the 1.4s animation
    const beat2Step = gf3.stepCpuTurn({ splitLiveBeats: true });
    expect(beat2Step.flights?.some((f) => f.from === 'pond')).toBe(true);
    expect(gf3.isCpuTurn()).toBe(false);
    const duringDwellVis = gf3.getVisualState();
    expect(duringDwellVis.isHumanTurn).toBe(true);
    expect(duringDwellVis.northStarTelemetry?.goFishMonitor?.pondDrawSeatId).toBe('cpu-2');

    // `main.ts:13350` exits CPU loop after `awaitCpuBeat(dwellMs)` and calls `setCpuDeliberationState(null)` right before `renderScreen()`:
    gf3.setCpuDeliberationState(null);
    const heroReadyVis = gf3.getVisualState();
    const monReady = heroReadyVis.northStarTelemetry?.goFishMonitor;
    expect(heroReadyVis.isHumanTurn).toBe(true);
    expect(monReady?.mode).toBe('dual_target_select');
    expect(monReady?.pondDrawSeatId).toBeNull();
    expect(monReady?.activeAskBeat).toBeNull();
    expect(monReady?.cardTransferEvent).toBeNull();
    expect(heroReadyVis.actionStatement).toBeNull();
  });
});
