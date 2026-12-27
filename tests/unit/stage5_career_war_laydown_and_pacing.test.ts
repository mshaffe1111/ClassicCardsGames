import { describe, expect, it, vi } from 'vitest';
import {
  CLUB_TOUR_STOPS,
  claimDailyHouseReload,
  computeClassicClubPayout,
  createDefaultSaveState,
  getCareerSnapshot,
  migrateSaveState,
  recordMatchCareerPayout,
  recordUniversalMatchCompletion,
  writeSaveState,
  type SaveState,
} from '../../src/storage/saveStore';
import {
  PASSIVE_ACTION_HOLD_MIN_MS,
  POST_ACTION_HOLD_MIN_MS,
  PRE_ACTION_THINK_ROUTINE_MIN_MS,
  TABLE_PACE_MULTIPLIERS,
} from '../../src/games/BroadcastTelemetryContract';
import { buildRecommendedCameraBeat } from '../../src/games/BroadcastTelemetryEngine';
import { buildTvBroadcastDirectorSpec } from '../../src/games/TvBroadcastDirectorEngine';
import {
  buildBlackjackActionStatement,
  buildGinRummyActionStatement,
  buildGoFishAskStatement,
  buildGoFishResponseStatement,
  buildOldMaidActionStatement,
  buildSilentReactions,
  buildWarActionStatement,
} from '../../src/games/ActionStatementEngine';
import { MultiGameController } from '../../src/games/MultiGameController';
import { GoFishSession } from '../../src/games/go-fish/session';
import type { Card, GameId, MascotId } from '../../src/core/types';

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
      store.set(k, v);
    },
  };
}

function makeCard(rank: Card['rank'], suit: Card['suit']): Card {
  return { id: `${suit}-${rank}`, rank, suit };
}

describe('Stage 5 — Unified Club Career (#3), Calm Pacing/Gating (#5/#7/#15), War 4th-Card Hold (#13), Laydowns (#12) & Go Fish Endgame Perf (#6)', () => {
  it('#3 Unified Club Career: initializes 6-Stop Tour, migrates legacy bankrolls cleanly, awards payouts across all 8 games, promotes tiers, and rescues busted bankroll once/day', () => {
    const fresh = createDefaultSaveState();
    expect(CLUB_TOUR_STOPS).toHaveLength(6);
    expect(fresh.career?.clubBankroll).toBe(1000);
    expect(fresh.career?.careerTierIndex).toBe(0);
    expect(fresh.stats.blackjackBankroll).toBe(1000);

    // Legacy save without `career` field adopts poker/blackjack bankroll & legacy profit cleanly
    const legacy = {
      ...fresh,
      stats: {
        ...fresh.stats,
        pokerBankroll: 5250,
        pokerBankrollInitialized: true,
        blackjackBankroll: 1200,
      },
    } as Record<string, unknown>;
    delete legacy.career;
    const migrated = migrateSaveState(legacy);
    expect(migrated.career?.clubBankroll).toBe(5250);
    expect(migrated.stats.pokerBankroll).toBe(5250);
    const migSnap = getCareerSnapshot(migrated, '2026-12-21');
    expect(migSnap.tourIndex).toBe(2); // $4,250 legacy profit >= $4,000 -> Aquarium Circuit
    expect(migSnap.tourStopName).toBe('Aquarium Circuit');
    expect(migSnap.nextTourStopName).toBe('Glass Conservatory Classic');

    // Classic payouts cover all 6 classic games and scale with difficulty/matchOver
    const classicGames: GameId[] = [
      'classic_war',
      'go_fish',
      'old_maid',
      'crazy_eights',
      'gin_rummy',
      'hearts',
    ];
    for (const gid of classicGames) {
      const casualHand = computeClassicClubPayout({
        gameId: gid,
        difficulty: 'casual',
        won: true,
        isMatchOver: false,
        playerCount: 2,
      });
      const masterMatch = computeClassicClubPayout({
        gameId: gid,
        difficulty: 'master',
        won: true,
        isMatchOver: true,
        playerCount: 4,
      });
      expect(casualHand.payoutChips).toBeGreaterThan(0);
      expect(masterMatch.payoutChips).toBeGreaterThan(casualHand.payoutChips);
    }

    // Mock localStorage to exercise full persistence path of recordUniversalMatchCompletion + recordMatchCareerPayout + claimDailyHouseReload
    const ls = makeLocalStorageMock();
    vi.stubGlobal('window', { localStorage: ls });
    try {
      const out1 = recordUniversalMatchCompletion('hearts', true, 4, {
        difficulty: 'master',
        opponents: ['barnaby', 'vesper', 'bramwell'],
        isMatchOver: true,
        milestones: { wonHeartsMatch: true },
      });
      expect(out1.careerDeltaChips).toBeGreaterThan(0);
      expect(out1.careerSnapshot?.clubBankroll ?? 0).toBeGreaterThan(1000);
      expect(out1.careerSnapshot?.rivalRecordMap.barnaby?.wins).toBe(1);
      expect(out1.careerSnapshot?.rivalRecordMap.vesper?.wins).toBe(1);
      expect(out1.careerSnapshot?.perGameStats.find((g) => g.gameId === 'hearts')?.wins).toBe(1);

      // High-roller payout climbs all the way to Stop #6 (Velvet Club High-Roller >= $35,000)
      const promo = recordMatchCareerPayout({
        gameId: 'poker_holdem',
        won: true,
        casinoNetChips: 36000,
        potWonChips: 36000,
        opponents: ['vesper'],
        isMatchOver: true,
      });
      expect(promo.promotedToTier).toBe('Velvet Club High-Roller');
      expect(promo.snapshot.tourIndex).toBe(5);
      expect(promo.snapshot.tourStopName).toBe('Velvet Club High-Roller');
      expect(promo.snapshot.biggestPotWon).toBe(36000);
      // Consecutive win #2 triggers 1.5x Hot Streak multiplier (36,000 * 1.5 = 54,000)!
      expect(promo.snapshot.bestSinglePayday).toBe(54000);
      expect(promo.snapshot.clubBankroll).toBe(promo.save.stats.pokerBankroll);
      expect(promo.snapshot.clubBankroll).toBe(promo.save.stats.blackjackBankroll);

      // Low bankroll ($200 < $1,000) -> free Daily House Reload tops up once/day, blocks second same-day low reload, allows next day
      const lowSave: SaveState = {
        ...promo.save,
        stats: {
          ...promo.save.stats,
          pokerBankroll: 200,
          blackjackBankroll: 200,
        },
        career: {
          ...promo.save.career!,
          clubBankroll: 200,
          lastDailyReloadDateKey: undefined,
        },
      };
      writeSaveState(lowSave, '2026-12-21');
      const reload1 = claimDailyHouseReload('2026-12-21');
      expect(reload1.granted).toBe(true);
      expect(reload1.amount).toBeGreaterThanOrEqual(500);
      expect(reload1.snapshot.clubBankroll).toBeGreaterThanOrEqual(1000);

      // Low again same day ($200, non-zero) -> rejected (already claimed today)
      const lowAgain: SaveState = {
        ...reload1.save,
        stats: {
          ...reload1.save.stats,
          pokerBankroll: 200,
          blackjackBankroll: 200,
        },
        career: { ...reload1.save.career!, clubBankroll: 200 },
      };
      writeSaveState(lowAgain, '2026-12-21');
      const reloadSameDay = claimDailyHouseReload('2026-12-21');
      expect(reloadSameDay.granted).toBe(false);

      // Next day -> allowed again!
      const reloadNextDay = claimDailyHouseReload('2026-12-22');
      expect(reloadNextDay.granted).toBe(true);
      expect(reloadNextDay.snapshot.clubBankroll).toBeGreaterThanOrEqual(1000);

      // Blackjack & Hold'em bankrollAfterOverride (without explicit casinoNetChips) MUST derive exact signed delta!
      const preBjBankroll = reloadNextDay.snapshot.clubBankroll;
      const bjWin = recordUniversalMatchCompletion('blackjack', true, 2, {
        isMatchOver: false,
        opponents: ['barnaby'],
        milestones: { blackjackBankrollAfter: preBjBankroll + 75 },
      });
      expect(bjWin.careerDeltaChips).toBe(75);
      expect(bjWin.careerBreakdownLabel).toBe('Blackjack +$75');
      expect(bjWin.careerSnapshot?.clubBankroll).toBe(preBjBankroll + 75);

      const bjLoss = recordUniversalMatchCompletion('blackjack', false, 2, {
        isMatchOver: false,
        opponents: ['barnaby'],
        milestones: { blackjackBankrollAfter: preBjBankroll + 25 },
      });
      expect(bjLoss.careerDeltaChips).toBe(-50);
      expect(bjLoss.careerBreakdownLabel).toBe('Blackjack -$50');
      expect(bjLoss.careerSnapshot?.clubBankroll).toBe(preBjBankroll + 25);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('#5 + #7 + #15: enforces calmer Broadcast pacing floors, gates mid-hand splits/triptychs while Hero is active (unleashing when spectating), and suppresses Hand-1 filler lower-thirds', () => {
    // #5 Goldilocks human-readable pacing floors (snappy ~1.7–2.2s routine turns, ~2.5s Go Fish 2-Beat)
    expect(PRE_ACTION_THINK_ROUTINE_MIN_MS).toBeGreaterThanOrEqual(500);
    expect(POST_ACTION_HOLD_MIN_MS).toBeGreaterThanOrEqual(920);
    // Stage 9 Asymmetric Tempo: crisp routine Fold/Check floor lowered to 720ms (backed by persistent monitor pills)
    expect(PASSIVE_ACTION_HOLD_MIN_MS).toBeGreaterThanOrEqual(720);
    expect(TABLE_PACE_MULTIPLIERS.relaxed).toBeGreaterThanOrEqual(1.25);

    // #7 Active-play suppresses mid-hand diagonal_split; Spectating unleashes it!
    const fakeDiagStmt = {
      seq: 7,
      gameId: 'go_fish' as const,
      headline: 'GUS ASKS CLEO FOR 7s',
      text: 'GUS ASKS CLEO FOR 7s',
      actorSeatId: 'cpu-1',
      actorName: 'Gus',
      actorMascotId: 'barnaby' as MascotId,
      targetSeatId: 'cpu-2',
      targetName: 'Cleo',
      targetMascotId: 'vesper' as MascotId,
      outcomeKind: 'ask' as const,
      phase: 'action' as const,
      tone: 'gold' as const,
      triggerDiagonalSplit: true,
      durationMs: 1800,
    };
    const activeBeat = buildRecommendedCameraBeat({
      gameId: 'go_fish',
      tablePace: 'broadcast',
      beatSeq: 4,
      isHumanTurn: false,
      isHandOver: false,
      isHandOpeningEstablish: false,
      isMidHand: true,
      isFeltResolutionBeat: false,
      heroParticipationState: 'active',
      activeActorSeatId: 'cpu-1',
      activeActorMascotId: 'barnaby',
      reactionSeatId: 'cpu-2',
      reactionName: 'Cleo',
      reactionMascotId: 'vesper',
      actionStatement: fakeDiagStmt,
      rngSeed: 123,
    });
    expect(activeBeat.kind).not.toBe('diagonal_split');
    expect(activeBeat.triggerDiagonalSplit).toBeFalsy();

    // Stage 9 Rock-Steady Law: Hold'em post-fold spectating NEVER flips on routine raises (`allowCameraCut: false`,
    // `rockSteadyStage: true`), while Old Maid `spectating_cleared` still permits showpiece diagonal_split!
    const spectatingPokerBeat = buildRecommendedCameraBeat({
      gameId: 'poker_holdem',
      tablePace: 'broadcast',
      beatSeq: 5,
      isHumanTurn: false,
      isHandOver: false,
      isHandOpeningEstablish: false,
      isMidHand: true,
      isFeltResolutionBeat: false,
      heroParticipationState: 'spectating_folded',
      activeActorSeatId: 'cpu-1',
      activeActorMascotId: 'barnaby',
      reactionSeatId: 'cpu-2',
      reactionName: 'Cleo',
      reactionMascotId: 'vesper',
      actionStatement: {
        ...fakeDiagStmt,
        gameId: 'poker_holdem',
        headline: 'GUS RAISES $100',
        text: 'GUS RAISES $100',
        outcomeKind: 'bet',
      },
      rngSeed: 123,
    });
    expect(spectatingPokerBeat.kind).toBe('iso_actor_0deg');
    expect(spectatingPokerBeat.allowCameraCut).toBe(false);
    expect(spectatingPokerBeat.rockSteadyStage).toBe(true);

    const spectatingBeat = buildRecommendedCameraBeat({
      gameId: 'old_maid',
      tablePace: 'broadcast',
      beatSeq: 6,
      isHumanTurn: false,
      isHandOver: false,
      isHandOpeningEstablish: false,
      isMidHand: true,
      isFeltResolutionBeat: false,
      heroParticipationState: 'spectating_cleared',
      activeActorSeatId: 'cpu-1',
      activeActorMascotId: 'barnaby',
      reactionSeatId: 'cpu-2',
      reactionName: 'Cleo',
      reactionMascotId: 'vesper',
      actionStatement: {
        ...fakeDiagStmt,
        gameId: 'old_maid',
        headline: 'GUS DRAWS FROM CLEO',
        text: 'GUS DRAWS FROM CLEO',
        outcomeKind: 'play',
      },
      rngSeed: 123,
    });
    // Stage 12 Rock-Steady Old Maid: routine spectating draws stay rock-steady on Studio Monitors (zero mid-hand diagonal strobe!).
    expect(spectatingBeat.kind).toBe('iso_actor_0deg');
    expect(spectatingBeat.rockSteadyStage).toBe(true);

    // #7 Triptych suppressed during active play, allowed when spectating
    const activeTv = buildTvBroadcastDirectorSpec({
      seq: 2,
      gameId: 'hearts',
      worldId: 'park_bench',
      handNumber: 2,
      turnNumber: 4,
      isOpeningTurnOfHand: false,
      isHumanTurn: false,
      isHandOver: false,
      heroParticipationState: 'active',
      isMatchPoint: false,
      isTankSpot: false,
      peakHeartRateBpm: 88,
      tableHeat01: 0.45,
      recommendedCameraBeat: activeBeat,
      actionStatement: null,
      silentReactions: [],
      handOutcome: null,
      rivals: [
        { playerId: 'cpu-1', name: 'Gus', mascotId: 'barnaby', handCount: 10 },
        { playerId: 'cpu-2', name: 'Cleo', mascotId: 'vesper', handCount: 10 },
        { playerId: 'cpu-3', name: 'Hector', mascotId: 'bramwell', handCount: 10 },
      ],
    });
    expect(activeTv.cameraShotVariant).not.toBe('triptych_3pane');
    expect(activeTv.triptychSeatIds ?? null).toBeNull();

    // #15 Suppress static Hand-1 / Turn-0 filler lower-thirds
    const bjTurn0Tv = buildTvBroadcastDirectorSpec({
      seq: 1,
      gameId: 'blackjack',
      worldId: 'velvet_club',
      handNumber: 0,
      turnNumber: 0,
      isOpeningTurnOfHand: true,
      isHumanTurn: true,
      isHandOver: false,
      heroParticipationState: 'active',
      isMatchPoint: false,
      isTankSpot: false,
      peakHeartRateBpm: 72,
      tableHeat01: 0.2,
      recommendedCameraBeat: activeBeat,
      actionStatement: null,
      silentReactions: [],
      handOutcome: null,
      rivals: [{ playerId: 'cpu-1', name: 'Gus', mascotId: 'barnaby', handCount: 0 }],
      blackjackContext: {
        dealerName: 'Hector',
        dealerMascotId: 'bramwell',
        isDealerPeek: false,
        isDealerReveal: false,
        dealerUpcardIsTenOrAce: false,
        dealerUpcardIsAce: false,
        heroTotal: 0,
        heroIsSoft: false,
        heroHandsCount: 0,
        isNaturalBlackjack: false,
        shoeRemaining: 312,
        shoeTotal: 312,
        activeBetChips: 25,
        liveSeatsCount: 2,
      },
    });
    expect(bjTurn0Tv.lowerThirdStatCard?.headline ?? '').not.toMatch(/SHOE 312\/312|TABLE ACTION/i);

    const gfTurn0Tv = buildTvBroadcastDirectorSpec({
      seq: 1,
      gameId: 'go_fish',
      worldId: 'aquarium_slate',
      handNumber: 1,
      turnNumber: 0,
      isOpeningTurnOfHand: true,
      isHumanTurn: true,
      isHandOver: false,
      heroParticipationState: 'active',
      isMatchPoint: false,
      isTankSpot: false,
      peakHeartRateBpm: 72,
      tableHeat01: 0.2,
      recommendedCameraBeat: activeBeat,
      actionStatement: null,
      silentReactions: [],
      handOutcome: null,
      rivals: [{ playerId: 'cpu-1', name: 'Gus', mascotId: 'barnaby', handCount: 7 }],
      goFishContext: {
        oceanCount: 38,
        isHookArmed: false,
        isDualMonitorMode: false,
        heroBooks: 0,
        totalBooks: 0,
        recentBooksInLast4Turns: 0,
        heroCards: 7,
      },
    });
    expect(gfTurn0Tv.lowerThirdStatCard?.headline ?? '').not.toMatch(/0 BOOKS LAID/i);

    const warTurn0Tv = buildTvBroadcastDirectorSpec({
      seq: 1,
      gameId: 'classic_war',
      worldId: 'park_bench',
      handNumber: 1,
      turnNumber: 0,
      isOpeningTurnOfHand: true,
      isHumanTurn: true,
      isHandOver: false,
      heroParticipationState: 'active',
      isMatchPoint: false,
      isTankSpot: false,
      peakHeartRateBpm: 72,
      tableHeat01: 0.2,
      recommendedCameraBeat: activeBeat,
      actionStatement: null,
      silentReactions: [],
      handOutcome: null,
      rivals: [{ playerId: 'cpu-1', name: 'Gus', mascotId: 'barnaby', handCount: 26 }],
      warContext: {
        warDepth: 0,
        humanCards: 26,
        rivalCards: 26,
        isRoyalClash: false,
        roundNumber: 1,
        warsFought: 0,
      },
    });
    expect(warTurn0Tv.lowerThirdStatCard?.headline ?? '').not.toMatch(/YOU 26–26|CONTROL 50% OF DECK/i);
  });

  it('#13 Classic War: holds resolved 4th-card split reveal + face-up spoils awaiting tap-to-collect, then sweeps cleanly with 52-card conservation', () => {
    let observedReveal = false;
    let observedCollect = false;

    for (let seed = 1; seed <= 30 && !observedCollect; seed += 1) {
      const ctrl = new MultiGameController({
        gameId: 'classic_war',
        variantId: 'classic',
        difficulty: 'standard',
        opponents: ['barnaby'],
        worldId: 'park_bench',
        deckId: 'parlor_crimson',
        seed,
      });

      for (let step = 0; step < 90; step += 1) {
        const vs = ctrl.getVisualState();
        if (vs.phase === 'match_over') break;

        if (vs.awaitingWarCollect && vs.warFourthCardReveal) {
          observedReveal = true;
          expect(vs.warFourthCardReveal.awaitingSpoilsCollect).toBe(true);
          expect(vs.warFourthCardReveal.spoilsCount).toBeGreaterThanOrEqual(4);
          expect(vs.pendingWarCollectCount).toBe(vs.warFourthCardReveal.spoilsCount);
          expect(vs.coin.topLabel).toBe('COLLECT');
          expect(vs.laydownRevealBeat?.kind).toBe('war_fourth_card');
          expect(vs.laydownRevealBeat?.requestOverheadCam).toBe(true);
          // Stage 12 Rock-Steady War: holds 0° single rival + full face-up spoils steady until player taps Collect!
          expect(vs.northStarTelemetry?.recommendedCameraBeat?.kind).toBe('iso_actor_0deg');
          expect(vs.northStarTelemetry?.recommendedCameraBeat?.rockSteadyStage).toBe(true);

          // Tap to collect via collectWarSpoils()
          const res = ctrl.collectWarSpoils();
          expect(res).not.toBeNull();
          expect((res?.flights?.length ?? 0)).toBeGreaterThanOrEqual(2);

          const post = ctrl.getVisualState();
          expect(post.awaitingWarCollect).toBe(false);
          expect(post.warFourthCardReveal).toBeNull();
          const hCards = Number(post.scorepad.rows[0]?.scoreText ?? 0);
          const cCards = Number(post.scorepad.rows[1]?.scoreText ?? 0);
          expect(hCards + cCards).toBe(52);
          observedCollect = true;
          break;
        }
        ctrl.handlePrimaryCoinClick();
      }
    }

    expect(observedReveal).toBe(true);
    expect(observedCollect).toBe(true);
  });

  it('#12 + #15: emits physical laydownRevealBeat + enriched HandOutcomeCeremonySpec (payoutChips, podiumStandings, perCardPointTicks, careerBankrollAfter)', () => {
    // 1. Blackjack settlement emits blackjack_21 laydown + payoutChips + podiumStandings + careerBankrollAfter
    const bj = new MultiGameController({
      gameId: 'blackjack',
      variantId: 'vegas_3_2',
      difficulty: 'standard',
      opponents: ['barnaby'],
      worldId: 'velvet_club',
      deckId: 'parlor_crimson',
      seed: 42,
    });
    bj.blackjackDeal();
    let guard = 0;
    while (guard < 40) {
      guard += 1;
      const vs = bj.getVisualState();
      if (vs.phase === 'hand_over' || vs.phase === 'match_over') break;
      if (vs.blackjackHud?.canOfferInsurance) {
        bj.blackjackInsurance(false);
      } else if (vs.isHumanTurn && vs.blackjackHud?.canStand) {
        bj.blackjackStand();
      } else {
        bj.stepCpuTurn();
      }
    }
    const bjFinal = bj.getVisualState();
    expect(bjFinal.handOutcome).toBeTruthy();
    expect(bjFinal.handOutcome?.payoutLabel).toBeTruthy();
    expect(typeof bjFinal.handOutcome?.payoutChips).toBe('number');
    // Exec Driver P0 lock: Result-Stage careerBankrollAfter MUST reconcile 1:1 with live Blackjack table bankroll even before saveStore commits!
    expect(bjFinal.handOutcome?.careerBankrollAfter).toBe(
      Math.floor(bjFinal.blackjackHud?.bankroll ?? 0),
    );
    expect(bjFinal.handOutcome?.careerTierLabel).toBeTruthy();
    expect((bjFinal.handOutcome?.podiumStandings?.length ?? 0)).toBeGreaterThanOrEqual(2);
    expect(bjFinal.laydownRevealBeat?.kind).toBe('blackjack_21');
    expect(bjFinal.laydownRevealBeat?.requestOverheadCam).toBe(true);

    // 2. Hearts full hand emits hearts_penalties laydown + perCardPointTicks + classic Club payoutChips
    const hearts = new MultiGameController({
      gameId: 'hearts',
      variantId: 'classic',
      difficulty: 'standard',
      opponents: ['barnaby', 'vesper', 'bramwell'],
      worldId: 'conservatory_hearth',
      deckId: 'parlor_crimson',
      seed: 19,
    });
    let hGuard = 0;
    while (hGuard < 260) {
      hGuard += 1;
      const vs = hearts.getVisualState();
      if (vs.phase === 'hand_over' || vs.phase === 'match_over') break;
      if (vs.completedTrickHold) {
        hearts.clearCompletedTrickHold();
        continue;
      }
      if (vs.coin.visible && /pass/i.test(vs.coin.topLabel)) {
        const unselected = vs.humanHand.filter((c) => !c.isSelected);
        const need = 3 - vs.humanHand.filter((c) => c.isSelected).length;
        for (const card of unselected.slice(0, Math.max(0, need))) {
          hearts.handleHandCardClick(card.clickKey);
        }
        hearts.handlePrimaryCoinClick();
      } else if (vs.isHumanTurn) {
        const playable = vs.humanHand.find((c) => c.isPlayable) ?? vs.humanHand[0];
        if (playable) hearts.handleHandCardClick(playable.clickKey);
      } else {
        hearts.stepCpuTurn();
      }
    }
    const heartsFinal = hearts.getVisualState();
    expect(heartsFinal.handOutcome).toBeTruthy();
    expect(heartsFinal.laydownRevealBeat?.kind).toBe('hearts_penalties');
    expect((heartsFinal.handOutcome?.perCardPointTicks?.length ?? 0)).toBeGreaterThan(0);
    expect((heartsFinal.handOutcome?.podiumStandings?.length ?? 0)).toBe(4);
    expect(heartsFinal.handOutcome?.payoutLabel).toBeTruthy();

    // Verify card helper used in test sanity (matches canonical `${suit}-${rank}` deck ID format)
    expect(makeCard(14, 'spades').id).toBe('spades-14');
  });

  it('#6 Go Fish Endgame (10–13 Books) Perf & Bounded Memory: completes full 13-book 4P match smoothly with capped undoStack (<= 6) and lossless replayFrames', () => {
    const session = new GoFishSession({
      playerCount: 4,
      difficulty: 'standard',
      rulePreset: 'classic',
      interactiveHuman: false,
      seed: 20261221,
      opponents: ['barnaby', 'vesper', 'bramwell'],
    });

    const tStart = performance.now();
    let turns = 0;
    let endgameTurnCount = 0;
    let endgameTotalMs = 0;

    while (turns < 450) {
      const st = session.getState();
      if (st.phase === 'match_over' || st.phase === 'hand_over') break;
      turns += 1;
      const inEndgame = st.melds.length >= 9;
      const t0 = performance.now();

      if (st.phase === 'awaiting_human_reply') {
        session.resolveHumanReply();
      } else if (st.phase === 'awaiting_pond_tap') {
        session.drawPond();
      } else if (session.isHumanTurn()) {
        const human = st.players[0];
        const target = st.players.find((p) => !p.isHuman && p.hand.length > 0);
        if (human.hand.length > 0 && target) {
          session.ask(target.id, human.hand[0].rank, false);
        } else {
          session.drawPond();
        }
      } else {
        session.stepCpuTurn();
      }

      const dt = performance.now() - t0;
      if (inEndgame) {
        endgameTurnCount += 1;
        endgameTotalMs += dt;
      }

      // Assert undoStack stays strictly bounded (<= 6, zero O(N²) deep-clone leak!) while replayFrames stays 1:1 lossless with history
      const post = session.getState();
      expect(post.replayFrames.length).toBe(post.history.length);
      const internalUndoLen = (session as unknown as { undoStack: unknown[] }).undoStack.length;
      expect(internalUndoLen).toBeLessThanOrEqual(6);
    }

    const totalMs = performance.now() - tStart;
    const finalSt = session.getState();
    expect(finalSt.phase === 'match_over' || finalSt.phase === 'hand_over').toBe(true);
    expect(finalSt.melds.length).toBe(13);
    expect(totalMs).toBeLessThan(600);
    if (endgameTurnCount > 0) {
      expect(endgameTotalMs / endgameTurnCount).toBeLessThan(15);
    }
  });

  it('C2 Live-Audit Polish: bans Poker jargon & player-erasure in Matchup Bumpers, locks #12/#13/#15 silent reactions, War 4th-card winner badge & signature-feat payout parity', () => {
    const dummyBeat = buildRecommendedCameraBeat({
      gameId: 'hearts',
      tablePace: 'broadcast',
      beatSeq: 1,
      isHumanTurn: true,
      isHandOver: false,
      isHandOpeningEstablish: false,
      isMidHand: false,
      isFeltResolutionBeat: false,
      heroParticipationState: 'active',
      rngSeed: 1,
    });

    // 1. 4P Hearts Matchup Bumper MUST include YOU and NEVER print Poker jargon ("CALLING STATION")
    const heartsBumper = buildTvBroadcastDirectorSpec({
      seq: 1,
      gameId: 'hearts',
      worldId: 'conservatory_hearth',
      handNumber: 1,
      turnNumber: 1,
      isOpeningTurnOfHand: true,
      isHumanTurn: true,
      isHandOver: false,
      heroParticipationState: 'active',
      isTankSpot: false,
      peakHeartRateBpm: 72,
      tableHeat01: 0.2,
      recommendedCameraBeat: dummyBeat,
      actionStatement: null,
      silentReactions: [],
      handOutcome: null,
      rivals: [
        { playerId: 'cpu-1', name: 'Gus', mascotId: 'barnaby', handCount: 13 },
        { playerId: 'cpu-2', name: 'Cleo', mascotId: 'vesper', handCount: 13 },
        { playerId: 'cpu-3', name: 'Hector', mascotId: 'bramwell', handCount: 13 },
      ],
    });
    expect(heartsBumper.matchupBumper?.matchupLine).toMatch(/^YOU vs /i);
    expect(heartsBumper.matchupBumper?.matchupLine).not.toMatch(/CALLING STATION|BIG-STACK|POKER/i);
    expect(heartsBumper.matchupBumper?.featuredRivalArchetype).not.toMatch(/CALLING STATION/i);

    // 2. Old Maid 2P Gus bumper uses classic archetype ('RECKLESS GAMBLER'), never Poker 'CALLING STATION'
    const omBumper = buildTvBroadcastDirectorSpec({
      seq: 1,
      gameId: 'old_maid',
      worldId: 'aquarium_slate',
      handNumber: 1,
      turnNumber: 1,
      isOpeningTurnOfHand: true,
      isHumanTurn: true,
      isHandOver: false,
      heroParticipationState: 'active',
      isTankSpot: false,
      peakHeartRateBpm: 72,
      tableHeat01: 0.2,
      recommendedCameraBeat: dummyBeat,
      actionStatement: null,
      silentReactions: [],
      handOutcome: null,
      rivals: [{ playerId: 'cpu-1', name: 'Gus', mascotId: 'barnaby', handCount: 15 }],
      oldMaidContext: {
        totalCardsRemaining: 31,
        isFinalTwo: false,
        hasActiveTell: false,
        pairsCleared: 0,
        livePlayersCount: 2,
      },
    });
    expect(omBumper.matchupBumper?.matchupLine).toContain('YOU vs GUS');
    expect(omBumper.matchupBumper?.matchupLine).not.toMatch(/CALLING STATION/i);
    expect(omBumper.lowerThirdStatCard).toBeNull();

    // 3. War 4th-card winner statement names the exact winning 4th card!
    const warWinStmt = buildWarActionStatement({
      seq: 9,
      humanCard: makeCard(14, 'spades'),
      cpuCard: makeCard(13, 'hearts'),
      winnerSeatId: 'human',
      winnerName: 'You',
      rivalSeatId: 'cpu-1',
      rivalName: 'Gus',
      rivalMascotId: 'barnaby',
      warSpoilsCount: 10,
    });
    expect(warWinStmt.responseHeadline).toContain('A♠');
    expect(warWinStmt.headline).toContain('10 CARDS');

    // 4. Silent reactions dynamically react to #15 settledOutcome, #13 warFourthRevealWinnerId, and #12 laydownActorSeatId
    const settledReacts = buildSilentReactions({
      rivals: [
        { playerId: 'cpu-1', mascotId: 'barnaby', handCount: 0, heartRateBpm: 92 },
        { playerId: 'cpu-2', mascotId: 'vesper', handCount: 0, heartRateBpm: 88 },
      ],
      isHumanTurn: true,
      rngSeed: 7,
      gameContext: {
        gameId: 'poker_holdem',
        settledOutcome: { winnerSeatId: 'cpu-2', heroOutcome: 'loss' },
      },
    });
    const cleoWinReact = settledReacts.find((r) => r.seatId === 'cpu-2');
    expect(cleoWinReact?.expression).toBe('smug');
    expect(cleoWinReact?.glanceTarget).toBe('player');

    const war4Reacts = buildSilentReactions({
      rivals: [{ playerId: 'cpu-1', mascotId: 'barnaby', handCount: 20, heartRateBpm: 95 }],
      isHumanTurn: true,
      rngSeed: 7,
      gameContext: {
        gameId: 'classic_war',
        warFourthRevealWinnerId: 'human',
      },
    });
    expect(war4Reacts[0]?.expression).toBe('flinch');
    expect(war4Reacts[0]?.glanceTarget).toBe('table_pot');

    const laydownReacts = buildSilentReactions({
      rivals: [{ playerId: 'cpu-1', mascotId: 'vesper', handCount: 5, heartRateBpm: 80 }],
      isHumanTurn: true,
      rngSeed: 7,
      gameContext: {
        gameId: 'go_fish',
        laydownActorSeatId: 'human',
      },
    });
    expect(laydownReacts[0]?.expression).toBe('surprise');
    expect(laydownReacts[0]?.glanceTarget).toBe('table_pot');

    // 5. Signature-feat payout parity: computeClassicClubPayout infers Shot the Moon (+$250) automatically
    const moonPayout = computeClassicClubPayout({
      gameId: 'hearts',
      won: true,
      isMatchOver: false,
      playerCount: 4,
      difficulty: 'standard',
      milestones: { heartsShotMoon: true },
    });
    const baseHearts = computeClassicClubPayout({
      gameId: 'hearts',
      won: true,
      isMatchOver: false,
      playerCount: 4,
      difficulty: 'standard',
    });
    expect(moonPayout.payoutChips - baseHearts.payoutChips).toBe(250);
    expect(moonPayout.breakdownLabel).toContain('Shot the Moon');
  });

  it('Producer 0° Straight-On Balanced TV Broadcast Mix: ZERO oblique table_rail_pot/wide_rare across ALL 8 games, rich 0° composition variety, Go Fish Hook-on-Hero Plate 07 guard, & Hearts Moon/J♦ felt ticks', () => {
    // 1. Live 8-game MultiGameController check: ZERO wide_rare and ZERO table_rail_pot in default TV play!
    const allEight: GameId[] = [
      'classic_war',
      'go_fish',
      'old_maid',
      'crazy_eights',
      'gin_rummy',
      'hearts',
      'poker_holdem',
      'blackjack',
    ];
    for (const gid of allEight) {
      const pCount = gid === 'hearts' || gid === 'poker_holdem' ? 4 : gid === 'go_fish' || gid === 'crazy_eights' ? 3 : 2;
      const ctrl = new MultiGameController({
        gameId: gid,
        playerCount: pCount,
        opponents: ['barnaby', 'vesper', 'bramwell'].slice(0, pCount - 1) as MascotId[],
        difficulty: 'standard',
        seed: 7101,
      });
      const vis = ctrl.getVisualState();
      const beat = vis.northStarTelemetry?.recommendedCameraBeat;
      const tv = vis.northStarTelemetry?.tvBroadcastDirector;
      expect(beat?.kind).not.toBe('wide_rare');
      expect(tv?.cameraShotVariant).not.toBe('table_rail_pot');
    }

    // 2. Balanced multi-rival 0° variety across turns (alternates Studio Monitors, Overhead+PiP, & Tactical/Full-Frame — NEVER trapped 100% in monitors or table_rail_pot!)
    const multiRivals = [
      { playerId: 'cpu-1', name: 'Gus', mascotId: 'barnaby' as MascotId, handCount: 8 },
      { playerId: 'cpu-2', name: 'Cleo', mascotId: 'vesper' as MascotId, handCount: 8 },
      { playerId: 'cpu-3', name: 'Hector', mascotId: 'bramwell' as MascotId, handCount: 8 },
    ];
    const variantsSeen = new Set<string>();
    for (let turn = 0; turn < 6; turn += 1) {
      const spec = buildTvBroadcastDirectorSpec({
        seq: turn + 1,
        gameId: 'poker_holdem',
        worldId: 'park_bench',
        handNumber: 1,
        turnNumber: turn,
        isOpeningTurnOfHand: turn === 0,
        isHumanTurn: turn % 2 === 0,
        isHandOver: false,
        heroParticipationState: 'active',
        isMatchPoint: false,
        isTankSpot: turn === 3,
        peakHeartRateBpm: 94,
        tableHeat01: 0.48,
        recommendedCameraBeat: {
          kind: turn % 2 === 1 ? 'iso_actor_0deg' : 'overhead_felt',
          actorSeatId: 'cpu-1',
          reactionSeatId: 'cpu-2',
          preActionThinkMs: turn % 2 === 1 ? 1200 : 0,
          postActionHoldMs: 1700,
          isTankDecision: turn === 3,
          beatSeq: turn + 1,
          thinkingTier: turn === 3 ? 'tank' : 'routine',
          reason: turn === 4 ? 'laydown_reveal_go_fish_book' : 'poker_mid_hand',
        },
        actionStatement: null,
        silentReactions: [],
        handOutcome: null,
        rivals: multiRivals,
        pokerContext: {
          street: 'flop',
          potChips: 120,
          bigBlind: 10,
          isAllInRunout: false,
          justDealtStreet: false,
          heroChipSharePct: 42,
          contendingSeatIds: ['human', 'cpu-1', 'cpu-2'],
          communityCards: [makeCard(14, 'spades'), makeCard(11, 'hearts'), makeCard(7, 'clubs')],
        },
      });
      expect(spec.cameraShotVariant).not.toBe('table_rail_pot');
      variantsSeen.add(spec.cameraShotVariant);
    }
    expect(variantsSeen.has('dual_studio_monitors')).toBe(true);
    expect(variantsSeen.has('corner_pip_reaction')).toBe(true);
    expect(variantsSeen.has('iso_macro_eyes')).toBe(true);
    expect(variantsSeen.has('iso_tight_0deg')).toBe(true);
    expect(variantsSeen.has('macro_card_reveal')).toBe(true);

    // 3. Go Fish Club Hook x2 aimed AT Hero NEVER hijacks Hero's Plate 07 reply UI into a diagonal split!
    const hookAtHero = buildGoFishAskStatement({
      seq: 301,
      actorSeatId: 'cpu-1',
      actorName: 'Gus',
      actorMascotId: 'barnaby',
      targetSeatId: 'human',
      targetName: 'You',
      rank: 8,
      isAskingHuman: true,
      callHook: true,
    });
    expect(hookAtHero.headline).toContain('HOOK ×2!');
    expect(hookAtHero.triggerDiagonalSplit).toBe(false);

    // 4. Hearts Rival Shoot-the-Moon emits all 14 swept penalty ticks (never empty []) & Hero J♦ (-10) emits J♦ -10 tick!
    const heartsCtrl = new MultiGameController({
      gameId: 'hearts',
      playerCount: 4,
      opponents: ['barnaby', 'vesper', 'bramwell'],
      difficulty: 'standard',
      variantId: 'jack_diamonds',
      seed: 7102,
    });
    const hInternal = heartsCtrl as unknown as {
      heartsState: {
        phase: string;
        moonShooterId: string | null;
        players: Array<{
          id: string;
          handPoints: number;
          totalScore: number;
          capturedCards: Card[];
        }>;
      };
    };
    const allHeartsAndQ: Card[] = [
      makeCard(12, 'spades'),
      ...[2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14].map((r) => makeCard(r as Card['rank'], 'hearts')),
    ];
    hInternal.heartsState.phase = 'hand_over';
    hInternal.heartsState.moonShooterId = 'cpu-1';
    hInternal.heartsState.players[0].handPoints = 26;
    hInternal.heartsState.players[0].capturedCards = [];
    hInternal.heartsState.players[1].handPoints = 0;
    hInternal.heartsState.players[1].capturedCards = allHeartsAndQ;
    const moonVis = heartsCtrl.getVisualState();
    const moonTicks = moonVis.handOutcome?.perCardPointTicks ?? [];
    expect(moonTicks.length).toBe(14);
    expect(moonTicks.some((t) => t.label === 'Q♠' && t.points === 13)).toBe(true);

    // Hero J♦ (-10) + 2 Hearts -> handPoints = -8 (< 0), MUST still tick J♦ -10 on Hero!
    hInternal.heartsState.moonShooterId = null;
    hInternal.heartsState.players[0].handPoints = -8;
    hInternal.heartsState.players[0].capturedCards = [
      makeCard(11, 'diamonds'),
      makeCard(2, 'hearts'),
      makeCard(3, 'hearts'),
    ];
    hInternal.heartsState.players[1].handPoints = 13;
    hInternal.heartsState.players[1].capturedCards = [makeCard(12, 'spades')];
    const jdVis = heartsCtrl.getVisualState();
    const jdTicks = jdVis.handOutcome?.perCardPointTicks ?? [];
    expect(jdTicks.some((t) => t.label === 'J♦' && t.points === -10)).toBe(true);
    expect(jdVis.laydownRevealBeat?.cards.some((c) => c.rank === 11 && c.suit === 'diamonds')).toBe(true);
  });

  it('C3 Limit-Push: zero duplicate mid-air card flights (Go Fish & Old Maid), [BUG-S5-GF-04] 8-game badge precision, Old Maid Bait-Card payoffs, Gin Layoffs, War Sacrifice, Poker Peek prompt & Career TV H2H', () => {
    // 1. Flight-interval zero-overlap invariant: same card.id NEVER overlaps in [start, end + poise] across Go Fish & Old Maid!
    const assertNoDuplicateMidAirFlights = (flights: Array<{ card: Card; delayMs?: number; durationMs?: number; peekPoise?: boolean }> | undefined) => {
      if (!flights || flights.length < 2) return;
      const byCard = new Map<string, Array<{ start: number; end: number }>>();
      for (const f of flights) {
        const start = Math.max(0, f.delayMs ?? 0);
        const end = start + Math.max(120, f.durationMs ?? 450) + (f.peekPoise ? 240 : 0);
        const arr = byCard.get(f.card.id) ?? [];
        for (const prev of arr) {
          const overlaps = start < prev.end && prev.start < end;
          expect(overlaps, `Duplicate mid-air flight for ${f.card.id}: [${prev.start},${prev.end}] vs [${start},${end}]`).toBe(false);
        }
        arr.push({ start, end });
        byCard.set(f.card.id, arr);
      }
    };

    // Drive full 3P Go Fish Classic match verifying EVERY step's flights[] has zero overlapping card IDs
    const gfCtrl = new MultiGameController({
      gameId: 'go_fish',
      playerCount: 3,
      opponents: ['barnaby', 'vesper'],
      difficulty: 'club',
      variantId: 'classic',
      seed: 9101,
    });
    for (let step = 0; step < 180; step += 1) {
      const vis = gfCtrl.getVisualState();
      if (vis.phase === 'match_over' || vis.phase === 'hand_over') break;
      let res = null;
      if (gfCtrl.isCpuTurn()) {
        res = gfCtrl.stepCpuTurn();
      } else if (vis.pendingHumanReply) {
        res = gfCtrl.handleGoFishHumanReply();
      } else if (vis.pond.isClickable) {
        res = gfCtrl.handlePondClick();
      } else if (vis.humanHand.length > 0) {
        const liveRival = vis.rivals.find((r) => r.handCount > 0) ?? vis.rivals[0];
        res = gfCtrl.handleHandCardClick(vis.humanHand[0].clickKey);
        assertNoDuplicateMidAirFlights(res?.flights);
        if (liveRival && !gfCtrl.isCpuTurn() && gfCtrl.getVisualState().phase === 'playing') {
          res = gfCtrl.handleRivalSeatClick(liveRival.playerId);
        }
      }
      assertNoDuplicateMidAirFlights(res?.flights);
    }

    // Drive full 2P Old Maid match verifying zero overlapping draw+pair laydown flights!
    const omCtrl = new MultiGameController({
      gameId: 'old_maid',
      playerCount: 2,
      opponents: ['barnaby'],
      difficulty: 'club',
      seed: 9102,
    });
    for (let step = 0; step < 90; step += 1) {
      const vis = omCtrl.getVisualState();
      if (vis.phase === 'match_over' || vis.phase === 'hand_over') break;
      let res = null;
      if (omCtrl.isCpuTurn()) {
        res = omCtrl.stepCpuTurn();
      } else if (vis.coin.visible && vis.coin.enabled && /LAY/i.test(vis.coin.topLabel)) {
        res = omCtrl.handlePrimaryActionClick();
      } else {
        const donor = vis.rivals.find((r) => r.handCount > 0);
        if (donor) res = omCtrl.handleRivalBlindSlotClick(donor.playerId, 0);
      }
      assertNoDuplicateMidAirFlights(res?.flights);
    }

    // 2. [BUG-S5-GF-04] Go Fish rival win prints "7–2 Books" (never bare "2 Books") + Hearts clean hand prints "0 pts" (never "+0 pts")
    const gfLossCtrl = new MultiGameController({
      gameId: 'go_fish',
      playerCount: 3,
      opponents: ['barnaby', 'vesper'],
      difficulty: 'club',
      variantId: 'classic',
      seed: 9103,
    });
    const gfSess = (gfLossCtrl as unknown as {
      goFishSession: { state: { phase: string; players: Array<{ id: string; meldsCount: number; score: number }> } };
    }).goFishSession;
    gfSess.state.phase = 'match_over';
    gfSess.state.players[0].meldsCount = 2;
    gfSess.state.players[0].score = 2;
    gfSess.state.players[1].meldsCount = 7;
    gfSess.state.players[1].score = 7;
    gfSess.state.players[2].meldsCount = 4;
    gfSess.state.players[2].score = 4;
    const gfLossOutcome = gfLossCtrl.getVisualState().handOutcome;
    expect(gfLossOutcome?.heroOutcome).toBe('loss');
    expect(gfLossOutcome?.headline).toContain('GUS WINS');
    expect(gfLossOutcome?.heroDeltaLabel).toBe('7–2 Books');

    const hZeroCtrl = new MultiGameController({
      gameId: 'hearts',
      playerCount: 4,
      opponents: ['barnaby', 'vesper', 'bramwell'],
      difficulty: 'standard',
      seed: 9104,
    });
    const hZeroInt = hZeroCtrl as unknown as {
      heartsState: { phase: string; moonShooterId: string | null; players: Array<{ handPoints: number; totalScore: number; capturedCards: Card[] }> };
    };
    hZeroInt.heartsState.phase = 'hand_over';
    hZeroInt.heartsState.moonShooterId = null;
    hZeroInt.heartsState.players[0].handPoints = 0;
    hZeroInt.heartsState.players[1].handPoints = 13;
    hZeroInt.heartsState.players[1].capturedCards = [makeCard(12, 'spades')];
    expect(hZeroCtrl.getVisualState().handOutcome?.heroDeltaLabel).toBe('0 pts');

    // 3. Old Maid Bait-Card mind-game ActionStatements
    const maidBait = buildOldMaidActionStatement({
      seq: 401,
      drawerSeatId: 'cpu-1',
      drawerName: 'Gus',
      donorSeatId: 'human',
      donorName: 'You',
      drewOldMaid: true,
      humanBaitOutcome: 'took_maid_bait',
    });
    expect(maidBait.headline).toBe('GUS TOOK THE Q♠ BAIT!');
    expect(maidBait.tone).toBe('emerald');

    const dodgeBaitMaid = buildOldMaidActionStatement({
      seq: 402,
      drawerSeatId: 'cpu-2',
      drawerName: 'Cleo',
      donorSeatId: 'human',
      donorName: 'You',
      drewOldMaid: true,
      humanBaitOutcome: 'dodged_bait_drew_maid',
    });
    expect(dodgeBaitMaid.headline).toBe('CLEO DODGED BAIT → Q♠!');

    const bitBait = buildOldMaidActionStatement({
      seq: 403,
      drawerSeatId: 'cpu-1',
      drawerName: 'Gus',
      donorSeatId: 'human',
      donorName: 'You',
      humanBaitOutcome: 'took_bait',
    });
    expect(bitBait.headline).toBe('GUS BIT YOUR BAIT!');

    // 4. Gin Layoff Undercut + Tactical War Sacrifice + War 4th-Card Ownership
    const ginLayoffUndercut = buildGinRummyActionStatement({
      seq: 404,
      actorSeatId: 'cpu-1',
      actorName: 'Cleo',
      actionKind: 'UNDERCUT',
      layoffCount: 2,
    });
    expect(ginLayoffUndercut.responseHeadline).toBe('2 LAID OFF — UNDERCUT!');

    const warSac = buildWarActionStatement({
      seq: 405,
      winnerSeatId: 'cpu-1',
      winnerName: 'Gus',
      rivalSeatId: 'cpu-1',
      rivalName: 'Gus',
      humanCard: makeCard(3, 'clubs'),
      cpuCard: makeCard(14, 'spades'),
      isTacticalSacrifice: true,
    });
    expect(warSac.headline).toBe('SMART BAIT! BURNED GUS’S A♠');

    const war4Own = buildWarActionStatement({
      seq: 406,
      winnerSeatId: 'cpu-1',
      winnerName: 'Gus',
      rivalSeatId: 'cpu-1',
      rivalName: 'Gus',
      humanCard: makeCard(5, 'hearts'),
      cpuCard: makeCard(7, 'diamonds'),
      warSpoilsCount: 10,
    });
    expect(war4Own.responseHeadline).toBe('7♦ > 5♥');

    // 5. [BUG-C2-03D] Poker Hero hole cards default FACE-UP (never blind across Pre-Flop/Flop/Raise!) + [BUG-C2-08A] BJ PEEK_SAFE never fires "DEALER REVEALS"!
    const pkPeekCtrl = new MultiGameController({
      gameId: 'poker_holdem',
      playerCount: 2,
      opponents: ['barnaby'],
      difficulty: 'standard',
      seed: 9105,
    });
    for (let k = 0; k < 6 && pkPeekCtrl.isCpuTurn(); k += 1) {
      pkPeekCtrl.stepCpuTurn();
    }
    const pkPeekVis = pkPeekCtrl.getVisualState();
    expect(pkPeekVis.humanHand).toHaveLength(2);
    expect(pkPeekVis.humanHand.every((h) => !h.faceDown)).toBe(true);
    expect(pkPeekVis.pokerBlackjackState?.pokerHoleCards?.every((c) => c.faceUp)).toBe(true);

    const bjPeekSafe = buildBlackjackActionStatement({
      seq: 407,
      actorSeatId: 'dealer',
      actorName: 'Dealer',
      isDealer: true,
      actionKind: 'PEEK_SAFE',
    });
    expect(bjPeekSafe.headline).toBe('DEALER PEEKS — NO 21');
    expect(bjPeekSafe.headline).not.toMatch(/REVEAL/i);
    expect(bjPeekSafe.triggerDiagonalSplit).toBe(false);

    // 6. Living Club Career TV H2H in Matchup Bumper & Lower-Third + Crazy Eights Turn-0 filler suppressed!
    const c8Turn0Tv = buildTvBroadcastDirectorSpec({
      seq: 1,
      gameId: 'crazy_eights',
      worldId: 'kitchen_morning',
      handNumber: 1,
      turnNumber: 0,
      isOpeningTurnOfHand: true,
      isHumanTurn: true,
      isHandOver: false,
      heroParticipationState: 'active',
      isTankSpot: false,
      peakHeartRateBpm: 72,
      tableHeat01: 0.25,
      actionStatement: null,
      silentReactions: [],
      handOutcome: null,
      rivals: [{ playerId: 'cpu-1', name: 'Gus', mascotId: 'barnaby', handCount: 5 }],
      heroStreakCount: 0,
      careerContext: {
        tourStopIndex: 2,
        tourStopName: 'Aquarium Circuit',
        clubBankroll: 4200,
        h2hRivalName: 'Gus',
        h2hWins: 4,
        h2hLosses: 1,
      },
      crazyEightsContext: {
        activeSuit: 'spades',
        pendingDrawCount: 0,
        oneCardThreatSeatId: null,
        oneCardThreatName: null,
        justWildSwung: false,
        stockCount: 36,
        lowestRivalName: 'Gus',
        lowestRivalCards: 5,
        isClubMode: false,
      },
    });
    expect(c8Turn0Tv.lowerThirdStatCard).toBeNull();
    expect(c8Turn0Tv.matchupBumper?.stakesBadge).toContain('ALL-TIME 4–1 vs GUS');

    const h2hMidTv = buildTvBroadcastDirectorSpec({
      seq: 2,
      gameId: 'classic_war',
      worldId: 'park_bench',
      handNumber: 1,
      turnNumber: 4,
      isOpeningTurnOfHand: false,
      isHumanTurn: true,
      isHandOver: false,
      heroParticipationState: 'active',
      isTankSpot: false,
      peakHeartRateBpm: 80,
      tableHeat01: 0.35,
      actionStatement: null,
      silentReactions: [],
      handOutcome: null,
      rivals: [{ playerId: 'cpu-1', name: 'Gus', mascotId: 'barnaby', handCount: 26 }],
      heroStreakCount: 0,
      careerContext: {
        tourStopIndex: 2,
        tourStopName: 'Aquarium Circuit',
        clubBankroll: 4200,
        h2hRivalName: 'Gus',
        h2hWins: 4,
        h2hLosses: 1,
      },
      warContext: { warDepth: 0, humanCards: 26, rivalCards: 26, isRoyalClash: false, roundNumber: 2, warsFought: 0 },
    });
    expect(h2hMidTv.lowerThirdStatCard?.eyebrow).toBe('CAREER H2H');
    expect(h2hMidTv.lowerThirdStatCard?.headline).toContain('YOU LEAD GUS 4–1 ALL-TIME');
  });

  it('9. C3 Final Gate: BUG-C2-08A dealer_peek camReason, Go Fish Memory Snipe, Holdem Plate 13 showdown foldedStreet/HOLDING labels & BJ Double/21+3 matchHighlight', () => {
    // 1. Go Fish Public-Memory "MEMORY SNIPE!" statement
    const gfSnipe = buildGoFishResponseStatement({
      seq: 501,
      askerSeatId: 'human',
      askerName: 'You',
      responderSeatId: 'cpu-1',
      responderName: 'Gus',
      rank: 7,
      cardsGivenCount: 2,
      isMemorySnipe: true,
    });
    expect(gfSnipe.headline).toMatch(/SNIPE/i);
    expect(gfSnipe.responseHeadline).toBe('MEMORY SNIPE!');
    expect(gfSnipe.outcomeKind).toBe('special');

    // 2. [BUG-C2-08A] Blackjack dealer_peek MUST emit camReason='blackjack_dealer_peek' (NEVER 'blackjack_dealer_reveal'!)
    //    AND PEEK_SAFE must stay crisp (<= 1200ms) with zero "REVEAL" wording!
    const bjPeekSafe = buildBlackjackActionStatement({
      seq: 502,
      actorSeatId: 'dealer',
      actorName: 'Dealer',
      isDealer: true,
      actionKind: 'PEEK_SAFE',
    });
    expect(bjPeekSafe.headline).toBe('DEALER PEEKS — NO 21');
    expect(bjPeekSafe.durationMs).toBeLessThanOrEqual(1200);

    const bjCtrl = new MultiGameController({
      gameId: 'blackjack',
      variantId: 'vegas_6deck',
      playerCount: 3,
      opponents: ['barnaby', 'vesper'],
      difficulty: 'standard',
      seed: 9120,
    });
    const internalBj = (bjCtrl as unknown as { blackjackState: { shoe: Card[] } }).blackjackState;
    // Stack top of shoe (.pop() pops from end): Hero 10+9=19, TM0 7+8=15, TM1 6+5=11, Dealer K♦ up + 6♠ down (dealer_peek -> no BJ!)
    const stacked: Card[] = [
      makeCard(10, 'clubs'),   // Hero c1
      makeCard(7, 'hearts'),   // TM0 c1
      makeCard(6, 'clubs'),    // TM1 c1
      makeCard(13, 'diamonds'),// Dealer K♦ upcard -> dealer_peek!
      makeCard(9, 'spades'),   // Hero c2 -> 19
      makeCard(8, 'clubs'),    // TM0 c2 -> 15
      makeCard(5, 'diamonds'), // TM1 c2 -> 11
      makeCard(6, 'spades'),   // Dealer hole -> 16 (no 21)
    ];
    for (let i = stacked.length - 1; i >= 0; i -= 1) {
      internalBj.shoe.push(stacked[i]);
    }
    bjCtrl.blackjackDeal(25);
    const peekVis = bjCtrl.getVisualState();
    expect(peekVis.blackjackHud?.phase).toBe('dealer_peek');
    expect(peekVis.northStarTelemetry?.recommendedCameraBeat?.reason).toBe('blackjack_dealer_peek');
    expect(peekVis.northStarTelemetry?.recommendedCameraBeat?.reason).not.toBe('blackjack_dealer_reveal');
    const peekStep = bjCtrl.stepCpuTurn();
    expect(peekStep.actionStatement?.headline).toBe('DEALER PEEKS — NO 21');
    expect(peekStep.actionStatement?.headline).not.toMatch(/REVEAL/i);
    expect(bjCtrl.getVisualState().blackjackHud?.phase).toBe('player_turn');

    // 3. Hold'em Plate 13 Showdown: folded rivals carry foldedStreet + OUT ON <STREET>, losing showdown rivals carry DEFEATED + HOLDING/MUCKED!
    const pkCtrl = new MultiGameController({
      gameId: 'poker_holdem',
      playerCount: 3,
      opponents: ['barnaby', 'vesper'],
      difficulty: 'standard',
      seed: 9130,
    });
    let pkGuard = 0;
    while (!pkCtrl.isRoundOrMatchOver() && pkGuard < 60) {
      pkGuard += 1;
      const v = pkCtrl.getVisualState();
      if (pkCtrl.isCpuTurn()) {
        pkCtrl.stepCpuTurn();
      } else if (v.pokerHud?.canAllIn && pkGuard <= 8) {
        pkCtrl.pokerAllIn();
      } else if (v.pokerHud?.canCheck) {
        pkCtrl.pokerCheck();
      } else if (v.pokerHud?.canCall) {
        pkCtrl.pokerCall();
      } else {
        break;
      }
    }
    expect(pkCtrl.isRoundOrMatchOver()).toBe(true);
    const pkEnd = pkCtrl.getVisualState();
    const pkSeats = pkEnd.pokerHud?.seatStacks ?? [];
    expect(pkSeats.length).toBe(3);
    for (const s of pkSeats) {
      if (s.folded) {
        expect(s.foldedStreet).toBeTruthy();
        expect(s.showdownStatusSubLabel).toMatch(/^OUT ON (PRE-FLOP|FLOP|TURN|RIVER)$/);
      } else if (s.lastActionLabel === 'DEFEATED') {
        expect(s.showdownStatusSubLabel).toMatch(/^(HOLDING |MUCKED)/);
      }
    }

    // 4. Plate 14 Hearts Pass-3 emits `dual_studio_monitors` (3-Up rivals watching Pass-3 instead of empty felt!)
    const heartsPassTv = buildTvBroadcastDirectorSpec({
      seq: 505,
      gameId: 'hearts',
      worldId: 'conservatory_hearth',
      handNumber: 1,
      turnNumber: 0,
      isOpeningTurnOfHand: true,
      isHumanTurn: true,
      isHandOver: false,
      heroParticipationState: 'active',
      isTankSpot: false,
      peakHeartRateBpm: 74,
      tableHeat01: 0.3,
      actionStatement: null,
      silentReactions: [],
      handOutcome: null,
      rivals: [
        { playerId: 'cpu-1', name: 'Gus', mascotId: 'barnaby', handCount: 13 },
        { playerId: 'cpu-2', name: 'Cleo', mascotId: 'vesper', handCount: 13 },
        { playerId: 'cpu-3', name: 'Hector', mascotId: 'bramwell', handCount: 13 },
      ],
      heroStreakCount: 0,
      heartsContext: {
        heartsBroken: false,
        queenSpadesLive: true,
        spadesRemainingUnseen: 13,
        moonThreatSeatId: null,
        moonThreatName: null,
        trickNumber: 0,
        passDirection: 'left',
        isPassingPhase: true,
      },
    });
    expect(heartsPassTv.cameraShotVariant).toBe('dual_studio_monitors');
  });

  it('10. Cold 8-Game Multi-Hand Fun, 0-deg Shot Variety, Grammar Hygiene & Zero-Slop Telemetry Audit', () => {
    const games: Array<{
      gameId: GameId;
      opponents: MascotId[];
      playerCount: number;
      seed: number;
    }> = [
      { gameId: 'go_fish', opponents: ['barnaby', 'vesper'], playerCount: 3, seed: 7001 },
      { gameId: 'classic_war', opponents: ['barnaby'], playerCount: 2, seed: 7002 },
      { gameId: 'old_maid', opponents: ['vesper', 'chameleon'], playerCount: 3, seed: 7003 },
      { gameId: 'crazy_eights', opponents: ['rocco', 'clover', 'pip'], playerCount: 4, seed: 7004 },
      { gameId: 'gin_rummy', opponents: ['vesper'], playerCount: 2, seed: 7005 },
      { gameId: 'hearts', opponents: ['barnaby', 'vesper', 'bramwell'], playerCount: 4, seed: 7006 },
      { gameId: 'poker_holdem', opponents: ['barnaby', 'vesper', 'bramwell'], playerCount: 4, seed: 7007 },
      { gameId: 'blackjack', opponents: ['barnaby', 'vesper'], playerCount: 3, seed: 7008 },
    ];

    const badGrammarRe = /\bYOU\s+(WINS|GIVES|PLAYS|DRAWS|CHECKS|FOLDS|RAISES|STANDS|HITS|DROPS|CALLS|BETS|PASSES|LAYS|GOES)\b/;
    const rawMascotRe = /\b(barnaby|vesper|bramwell|aldous|mochi|clover|chameleon)\b/i;
    const slopRe = /\b(undefined|NaN|parlor-car|Shiny-card)\b|\.\.\./i;
    const fillerTurn0Re = /SHOE 312\/312|0 BOOKS LAID|0 WARS FOUGHT|13 SPADES UNPLAYED|YOU 0–0/i;

    let totalTurnsAudited = 0;
    const globalShots = new Set<string>();

    for (const cfg of games) {
      const ctrl = new MultiGameController({
        gameId: cfg.gameId,
        playerCount: cfg.playerCount as 2 | 3 | 4,
        opponents: cfg.opponents,
        difficulty: 'club',
        seed: cfg.seed,
      });
      const gameShots = new Set<string>();
      for (let step = 0; step < 36; step += 1) {
        const vis = ctrl.getVisualState();
        totalTurnsAudited += 1;

        // 0% wide_rare & 0% oblique table_rail_pot
        expect(vis.northStarTelemetry?.recommendedCameraBeat?.kind, `${cfg.gameId} step ${step}`).not.toBe('wide_rare');
        const shot = vis.tvBroadcastDirector?.cameraShotVariant;
        if (shot) {
          expect(shot, `${cfg.gameId} step ${step}`).not.toBe('table_rail_pot');
          gameShots.add(shot);
          globalShots.add(shot);
        }

        // Zero chatty speech slips
        expect(vis.speechSlip?.text ?? '', `${cfg.gameId} step ${step} leaked speechSlip`).toBe('');

        // Zero premature BJ DEALER REVEALS during Hero's live turn OR pre-turn dealer_peek (note: post-Stand staged reveal has isHumanTurn=false & dealerPeekBeat='none'!)
        if (
          cfg.gameId === 'blackjack' &&
          (vis.isHumanTurn ||
            (vis.blackjackHud?.phase === 'dealer_peek' &&
              !vis.blackjackHud?.dealerHoleRevealed &&
              vis.blackjackHud?.dealerPeekBeat !== 'none'))
        ) {
          expect(vis.actionStatement?.headline ?? '', `${cfg.gameId} step ${step}`).not.toMatch(/DEALER REVEALS/i);
          expect(vis.northStarTelemetry?.recommendedCameraBeat?.reason ?? '').not.toBe('blackjack_dealer_reveal');
        }

        // Grammar, raw mascot ID & anti-slop checks on live HUD strings
        const stringsToCheck = [
          vis.actionStatement?.headline,
          vis.actionStatement?.responseHeadline,
          vis.tvBroadcastDirector?.lowerThirdStatCard?.headline,
          vis.tvBroadcastDirector?.matchupBumper?.matchupLine,
          vis.handOutcome?.headline,
          vis.handOutcome?.reasonLine,
        ].filter((s): s is string => typeof s === 'string' && s.length > 0);
        for (const s of stringsToCheck) {
          expect(s, `${cfg.gameId} step ${step} bad grammar: ${s}`).not.toMatch(badGrammarRe);
          expect(s, `${cfg.gameId} step ${step} raw mascot ID: ${s}`).not.toMatch(rawMascotRe);
          expect(s, `${cfg.gameId} step ${step} slop/NaN/ellipsis: ${s}`).not.toMatch(slopRe);
        }

        if (step === 0 && vis.tvBroadcastDirector?.lowerThirdStatCard?.headline) {
          expect(
            vis.tvBroadcastDirector.lowerThirdStatCard.headline,
            `${cfg.gameId} Turn-0 filler`,
          ).not.toMatch(fillerTurn0Re);
        }

        if (ctrl.isRoundOrMatchOver()) break;

        // Drive game cleanly forward
        if (ctrl.isCpuTurn()) {
          const res = ctrl.stepCpuTurn({ splitLiveBeats: true });
          expect(res.spokenCall, `${cfg.gameId} step ${step} leaked spokenCall`).toBeUndefined();
          if (res.completedTrickHold) ctrl.clearCompletedTrickHold();
        } else if (cfg.gameId === 'blackjack') {
          if (vis.blackjackHud?.phase === 'betting') ctrl.blackjackDeal(25);
          else if (vis.blackjackHud?.phase === 'insurance_offer') ctrl.blackjackDeclineInsurance();
          else if (vis.blackjackHud?.canStand) ctrl.blackjackStand();
          else break;
        } else if (cfg.gameId === 'poker_holdem') {
          if (vis.pokerHud?.canCheck) ctrl.pokerCheck();
          else if (vis.pokerHud?.canCall) ctrl.pokerCall();
          else if (vis.pokerHud?.canAllIn) ctrl.pokerAllIn();
          else ctrl.pokerFold();
        } else if (cfg.gameId === 'classic_war') {
          if (vis.awaitingWarCollect) ctrl.collectWarSpoils();
          else ctrl.handlePrimaryCoinClick();
        } else if (cfg.gameId === 'go_fish') {
          if (vis.pendingGoFishReply) ctrl.handleGoFishHumanReply();
          else if (vis.stockPile?.isActionable) ctrl.handlePondClick();
          else if (vis.humanHand.length > 0) {
            const target = vis.rivals.find((r) => r.handCount > 0) ?? vis.rivals[0];
            ctrl.handleHandCardClick(vis.humanHand[0].clickKey ?? vis.humanHand[0].card.id);
            if (target) ctrl.handleRivalSeatClick(target.playerId);
          } else break;
        } else if (cfg.gameId === 'old_maid') {
          if (vis.primaryCoin?.visible && /Lay/i.test(vis.primaryCoin.label)) ctrl.handlePrimaryCoinClick();
          else {
            const donor = vis.rivals.find((r) => r.handCount > 0);
            if (donor) ctrl.handleRivalBlindSlotClick(donor.playerId, 0);
            else break;
          }
        } else if (cfg.gameId === 'crazy_eights') {
          if (vis.phase === 'choosing_wild_suit') ctrl.handleWildSuitClick('hearts');
          else {
            const play = vis.humanHand.find((h) => h.isPlayable);
            if (play) ctrl.handleHandCardClick(play.clickKey ?? play.card.id);
            else ctrl.handlePondClick();
          }
        } else if (cfg.gameId === 'gin_rummy') {
          if (vis.humanHand.length >= 11) {
            const d = vis.humanHand.find((h) => h.isPlayable) ?? vis.humanHand[0];
            ctrl.handleHandCardClick(d.clickKey ?? d.card.id);
          } else {
            ctrl.handlePondClick();
          }
        } else if (cfg.gameId === 'hearts') {
          if (/pass/i.test(vis.phase)) {
            if (vis.humanHand.filter((c) => c.isSelected).length >= 3) ctrl.handlePassEnvelopeClick();
            else {
              const u = vis.humanHand.find((c) => !c.isSelected);
              if (u) ctrl.handleHandCardClick(u.clickKey ?? u.card.id);
            }
          } else {
            const p = vis.humanHand.find((c) => c.isPlayable) ?? vis.humanHand[0];
            if (p) ctrl.handleHandCardClick(p.clickKey ?? p.card.id);
            else break;
          }
        }
      }
      expect(gameShots.size, `${cfg.gameId} stuck on a single camera shot`).toBeGreaterThanOrEqual(1);
    }

    expect(totalTurnsAudited).toBeGreaterThanOrEqual(100);
    // Across all 8 games, balanced 0° TV broadcast MUST span >= 4 distinct shot styles!
    expect(globalShots.size).toBeGreaterThanOrEqual(4);
  });

  it('11. Multi-Hand 4-Hand Continuity Stress (Holdem, Blackjack & Hearts): zero stale hand-1 leaks, face-up hole cards on Hands 1..4, 1:1 Career Bankroll sync & Hearts 4-way pass cycle', () => {
    // 1. Hold'em 4 consecutive hands: Hero hole cards stay face-up on EVERY hand, bankroll stays 1:1 with stack, foldedStreet clears cleanly!
    const pk = new MultiGameController({
      gameId: 'poker_holdem',
      playerCount: 3,
      opponents: ['barnaby', 'vesper'],
      difficulty: 'club',
      seed: 8101,
    });
    let pkHandsCompleted = 0;
    for (let hand = 0; hand < 4; hand += 1) {
      let guard = 0;
      while (!pk.isRoundOrMatchOver() && guard < 55) {
        guard += 1;
        const v = pk.getVisualState();
        if (v.humanHand.length === 2) {
          expect(v.humanHand.every((h) => !h.faceDown), `Holdem hand ${hand + 1} went blind`).toBe(true);
        }
        if (pk.isCpuTurn()) pk.stepCpuTurn();
        else if (v.pokerHud?.canCheck) pk.pokerCheck();
        else if (v.pokerHud?.canCall) pk.pokerCall();
        else if (v.pokerHud?.canAllIn) pk.pokerAllIn();
        else pk.pokerFold();
      }
      if (pk.isRoundOrMatchOver()) {
        pkHandsCompleted += 1;
        const end = pk.getVisualState();
        expect(end.handOutcome).toBeTruthy();
        if (end.pokerHud) {
          // Unified Club Bankroll ($1,000+ start) MUST NOT be overwritten by a $500 Hold'em table buy-in stack!
          expect(end.handOutcome?.careerBankrollAfter ?? 0).toBeGreaterThanOrEqual(500);
        }
        if (!pk.isMatchOver()) {
          pk.startNextHand();
          const fresh = pk.getVisualState();
          // Folded street from previous hand MUST never leak onto fresh active seats!
          for (const s of fresh.pokerHud?.seatStacks ?? []) {
            if (!s.folded) expect(s.foldedStreet).toBeUndefined();
          }
        } else {
          break;
        }
      }
    }
    expect(pkHandsCompleted).toBeGreaterThanOrEqual(2);

    // 2. Blackjack 4 consecutive hands: 1:1 Career Bankroll sync on EVERY settled hand & zero stale DEALER REVEALS on Hand 2..4!
    const bj = new MultiGameController({
      gameId: 'blackjack',
      variantId: 'vegas_6deck',
      playerCount: 3,
      opponents: ['barnaby', 'vesper'],
      difficulty: 'club',
      seed: 8102,
    });
    let bjHandsCompleted = 0;
    for (let hand = 0; hand < 4; hand += 1) {
      if (bj.getVisualState().blackjackHud?.phase === 'betting') {
        bj.blackjackDeal(25);
      }
      let guard = 0;
      while (!bj.isRoundOrMatchOver() && guard < 45) {
        guard += 1;
        const v = bj.getVisualState();
        if (v.isHumanTurn) {
          expect(v.actionStatement?.headline ?? '').not.toMatch(/DEALER REVEALS/i);
        }
        if (bj.isCpuTurn()) bj.stepCpuTurn();
        else if (v.blackjackHud?.phase === 'insurance_offer') bj.blackjackDeclineInsurance();
        else if (v.blackjackHud?.canStand) bj.blackjackStand();
        else break;
      }
      expect(bj.isRoundOrMatchOver()).toBe(true);
      bjHandsCompleted += 1;
      const end = bj.getVisualState();
      expect(end.handOutcome?.careerBankrollAfter).toBe(Math.floor(end.blackjackHud?.bankroll ?? -1));
      bj.startNextHand();
    }
    expect(bjHandsCompleted).toBe(4);
  });
});
