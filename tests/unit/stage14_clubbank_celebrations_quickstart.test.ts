import { beforeEach, describe, expect, it } from 'vitest';
import {
  BEGINNER_QUICK_START_GUIDES,
  getBeginnerQuickStartGuide,
} from '../../src/core/catalog';
import {
  ALL_CLUB_MASCOT_IDS,
  getParticipantAccount,
} from '../../src/core/clubBankLedger';
import { MultiGameController } from '../../src/games/MultiGameController';
import { buildTvBroadcastDirectorSpec } from '../../src/games/TvBroadcastDirectorEngine';
import {
  applyManualBankRepayment,
  createDefaultSaveState,
  equipAndSaveCelebrationStyle,
  getCameraViewMode,
  getCareerSnapshot,
  getCelebrationVault,
  getClubBankLedger,
  getClubBankVaultSnapshot,
  hasSeenQuickStartForGame,
  isFeltMaxCameraView,
  loadSaveState,
  markQuickStartSeen,
  migrateSaveState,
  normalizeCameraViewMode,
  previewTableBuyInAffordability,
  purchaseAndSaveCelebrationStyle,
  recordUniversalMatchCompletion,
  resetAllQuickStartGuides,
  resolveActiveBossChallenge,
  shouldShowQuickStartForGame,
  updateCameraViewMode,
  writeSaveState,
} from '../../src/storage/saveStore';
import type { Card, GameId } from '../../src/core/types';
import type { BlackjackState } from '../../src/games/blackjack';

function c(suit: Card['suit'], rank: Card['rank']): Card {
  return { id: `${suit}-${rank}`, suit, rank };
}

const ALL_EIGHT_GAMES: readonly GameId[] = [
  'go_fish',
  'classic_war',
  'crazy_eights',
  'old_maid',
  'gin_rummy',
  'hearts',
  'poker_holdem',
  'blackjack',
];

describe('Stage 14 (Chunk 2) — Live Club Bank, 3-Tier Victory Celebrations, 15s Quick-Start, Felt Max & BUG-TESTER-53 P0', () => {
  beforeEach(() => {
    writeSaveState(createDefaultSaveState());
  });

  it('1. [BUG-TESTER-53 P0]: 6-Max multi-way side-pot net loss (-$485) marks Hero as LOSS (never PUSH) and sole Main-Pot winner Gus (+$1,470) as sole standings isWinner', () => {
    const ctrl = new MultiGameController(
      {
        gameId: 'poker_holdem',
        variantId: 'no_limit',
        worldId: 'park_bench',
        playerCount: 4,
        opponents: ['barnaby', 'vesper', 'mochi'],
        difficulty: 'club',
        seed: 145301,
      },
      'You',
    );
    const pst = (ctrl as unknown as { pokerState: Record<string, unknown> }).pokerState as {
      phase: string;
      street: string;
      handNumber: number;
      potChips: number;
      settledPotChips: number;
      communityCards: Card[];
      seats: Array<{
        id: string;
        name: string;
        isHuman: boolean;
        mascotId?: string;
        stack: number;
        startingHandStack: number;
        folded: boolean;
        eliminated: boolean;
        allIn: boolean;
        revealedAtShowdown: boolean;
        holeCards: [Card, Card];
      }>;
      postHandXRay: {
        totalPotChips: number;
        winnerSeatIds: string[];
        showdownRankings: Array<{ seatId: string; categoryLabel: string; score: number }>;
        bluffConfessions: never[];
      };
    };

    // Simulate exact step_188 scenario:
    // Gus ('cpu-1') starts at $500 -> finishes at $1,970 (+$1,470 Main Pot winner, A-High Flush)
    // Hero ('human') starts at $500 -> finishes at $15 (-$485 net, won tiny $15 side-pot scrap over Hank!)
    // Cleo ('cpu-2') starts at $485 -> finishes at $0 (-$485)
    // Hank ('cpu-3') starts at $500 -> finishes at $0 (-$500, 4th place)
    pst.phase = 'hand_over';
    pst.street = 'river';
    pst.potChips = 0;
    pst.settledPotChips = 1985;
    pst.communityCards = [
      c('hearts', 2),
      c('hearts', 7),
      c('hearts', 9),
      c('clubs', 11),
      c('diamonds', 4),
    ];
    pst.seats[0].startingHandStack = 500;
    pst.seats[0].stack = 15; // -$485 net!
    pst.seats[0].folded = false;
    pst.seats[0].revealedAtShowdown = true;
    pst.seats[0].holeCards = [c('spades', 13), c('diamonds', 13)];

    pst.seats[1].startingHandStack = 500;
    pst.seats[1].stack = 1970; // +$1,470 Main Pot winner (Gus)
    pst.seats[1].folded = false;
    pst.seats[1].revealedAtShowdown = true;
    pst.seats[1].holeCards = [c('hearts', 14), c('hearts', 10)];

    pst.seats[2].startingHandStack = 485;
    pst.seats[2].stack = 0;
    pst.seats[2].folded = false;
    pst.seats[2].revealedAtShowdown = true;
    pst.seats[2].holeCards = [c('clubs', 8), c('spades', 8)];

    pst.seats[3].startingHandStack = 500;
    pst.seats[3].stack = 0;
    pst.seats[3].folded = false;
    pst.seats[3].revealedAtShowdown = true;
    pst.seats[3].holeCards = [c('clubs', 3), c('spades', 5)];

    pst.postHandXRay = {
      totalPotChips: 1985,
      winnerSeatIds: ['cpu-1', 'human'], // Gus won Main Pot, Human won $15 Side Pot!
      showdownRankings: [
        { seatId: 'cpu-1', categoryLabel: 'Flush', score: 6_1410090702 },
        { seatId: 'human', categoryLabel: 'Pair of Kings', score: 2_13110907 },
        { seatId: 'cpu-2', categoryLabel: 'Pair of 8s', score: 2_08110907 },
        { seatId: 'cpu-3', categoryLabel: 'High Card', score: 1_1109070504 },
      ],
      bluffConfessions: [],
    };

    const summary = ctrl.getPostHandSummary();
    const vis = ctrl.getVisualState();
    const outcome = vis.handOutcome!;

    expect(outcome).not.toBeNull();
    expect(outcome.heroOutcome).toBe('loss');
    expect(outcome.winnerId).toBe('cpu-1');
    expect(outcome.winnerName).toBe('Gus');
    expect(outcome.heroDeltaValue).toBe(-485);
    expect(outcome.heroDeltaLabel).toBe('-$485');
    expect(outcome.headline).toContain('GUS WINS');
    expect(outcome.headline).not.toMatch(/PUSH|SPLIT POT|SIDE POT SETTLED/i);
    expect(outcome.victoryCelebration).toBeNull();

    // Standings: ONLY Gus ('cpu-1') is marked `isWinner: true` so BroadcastDirector stamps `WINNER` (never `TIED`!)
    expect(summary.winnerId).toBe('cpu-1');
    expect(summary.winnerName).toBe('Gus');
    const winnersInStandings = summary.standings.filter((s) => s.isWinner);
    expect(winnersInStandings).toHaveLength(1);
    expect(winnersInStandings[0]?.playerId).toBe('cpu-1');
  });

  it('2. Upfront 15-Second Beginner Quick-Start: all 8 games ship plain-English Goal/Turn/Win bullets & persist seenQuickStartByGame cleanly', () => {
    for (const gid of ALL_EIGHT_GAMES) {
      const guide = getBeginnerQuickStartGuide(gid);
      expect(BEGINNER_QUICK_START_GUIDES[gid]).toEqual(guide);
      expect(guide.title.length).toBeGreaterThan(8);
      expect(guide.oneLineHook.length).toBeLessThanOrEqual(96);
      expect(guide.goalBullet.length).toBeGreaterThan(20);
      expect(guide.turnBullet.length).toBeGreaterThan(20);
      expect(guide.winBullet.length).toBeGreaterThan(20);
      expect(guide.proTip.length).toBeGreaterThan(15);
      expect(guide.bullets).toEqual([guide.goalBullet, guide.turnBullet, guide.winBullet]);
      expect(hasSeenQuickStartForGame(gid)).toBe(false);
      expect(shouldShowQuickStartForGame(gid)).toBe(true);
    }

    markQuickStartSeen('gin_rummy');
    expect(hasSeenQuickStartForGame('gin_rummy')).toBe(true);
    expect(shouldShowQuickStartForGame('gin_rummy')).toBe(false);
    expect(shouldShowQuickStartForGame('hearts')).toBe(true);

    resetAllQuickStartGuides();
    expect(hasSeenQuickStartForGame('gin_rummy')).toBe(false);
    expect(shouldShowQuickStartForGame('gin_rummy')).toBe(true);
  });

  it('3. Live Club Bank + 50% Debt Sweep + Celebration Vault Debt-Free Rule + Blackjack Non-Boss Table Guard work end-to-end across saveStore & MultiGameController', () => {
    // Blackjack tablemate Cleo in Velvet Club is NOT a Boss Challenge (you play vs House Dealer, not tablemates!)
    expect(
      resolveActiveBossChallenge({
        gameId: 'blackjack',
        worldId: 'velvet_club',
        opponents: ['vesper', 'peacock'],
      }),
    ).toBeNull();
    const bjCtrl = new MultiGameController(
      {
        gameId: 'blackjack',
        worldId: 'velvet_club',
        playerCount: 3,
        opponents: ['vesper', 'peacock'],
        difficulty: 'club',
        seed: 145399,
      },
      'You',
    );
    expect(bjCtrl.getVisualState().activeBossChallenge).toBeNull();
    expect(bjCtrl.getVisualState().bossMatchInfo).toBeNull();

    expect(
      resolveActiveBossChallenge({
        gameId: 'poker_holdem',
        worldId: 'velvet_club',
        opponents: ['vesper', 'peacock'],
      }),
    ).not.toBeNull();

    // Seed low cash ($30) and launch 3P Go Fish in Aquarium ($100 buy-in) -> auto-issues $500 Aquarium marker!
    const lowSave = loadSaveState();
    lowSave.career!.clubBankroll = 30;
    writeSaveState(lowSave);

    const preview = previewTableBuyInAffordability('go_fish', 'aquarium_slate', 'standard');
    expect(preview.buyInRequired).toBe(100);
    expect(preview.canAffordFromCash).toBe(false);
    expect(preview.projectedMarkerAmount).toBe(500);

    const ctrl = new MultiGameController(
      {
        gameId: 'go_fish',
        worldId: 'aquarium_slate',
        playerCount: 3,
        opponents: ['barnaby', 'vesper'],
        difficulty: 'club',
        seed: 145303,
      },
      'You',
    );
    const visMid = ctrl.getVisualState();
    expect(visMid.clubTableStakes?.buyInPerSeat).toBe(100);
    expect(visMid.activeMatchEscrow?.totalPrizePool).toBe(300);
    expect(visMid.livePurseTension?.totalPrizePool).toBe(300);
    expect(visMid.debtStoryline).toBeDefined();
    expect(Object.keys(visMid.seatBankPills ?? {}).length).toBeGreaterThanOrEqual(3);
    expect(visMid.quickStartGuide?.gameId).toBe('go_fish');
    expect(visMid.shouldShowQuickStart).toBe(true);

    // While carrying active $500 marker debt, Celebration Vault blocks luxury cosmetic purchase!
    const blockedVault = purchaseAndSaveCelebrationStyle('harbor_gold_fireworks', 'aquarium_slate');
    expect(blockedVault.ok).toBe(false);
    expect(blockedVault.reason).toBe('active_bank_debt_lock');

    // Settle match victory -> sweeps 50% of profit toward Bank Debt!
    const progress = recordUniversalMatchCompletion('go_fish', true, 3, {
      isMatchOver: true,
      worldId: 'aquarium_slate',
      opponents: ['barnaby', 'vesper'],
    });
    const vaultSnap = getClubBankVaultSnapshot(progress.save, 'aquarium_slate');
    expect(vaultSnap.humanAccount.lifetimeRepaid).toBeGreaterThan(0);
    expect(vaultSnap.humanAccount.bankDebt).toBeLessThan(500);
    expect(
      ALL_CLUB_MASCOT_IDS.every(
        (m) => getParticipantAccount(getClubBankLedger(progress.save), m).ownCash >= 0,
      ),
    ).toBe(true);

    // Clear remaining debt manually -> unlocks Celebration Vault purchase & equip!
    const remDebt = vaultSnap.humanAccount.bankDebt;
    if (remDebt > 0) {
      const clearRes = applyManualBankRepayment(remDebt, 'aquarium_slate');
      expect(clearRes.receipt?.clearedFullTab).toBe(true);
      expect(clearRes.snapshot.bankDebt).toBe(0);
    }

    // Top up cash to $1,500 debt-free and buy Harbor Gold Fireworks ($750)
    const richSave = loadSaveState();
    richSave.career!.clubBankroll = 1500;
    writeSaveState(richSave);
    const bought = purchaseAndSaveCelebrationStyle('harbor_gold_fireworks', 'aquarium_slate');
    expect(bought.ok).toBe(true);
    expect(bought.pricePaid).toBe(750);
    expect(getCelebrationVault().equippedStyleId).toBe('harbor_gold_fireworks');
    expect(getCareerSnapshot().clubBankroll).toBe(750);

    const reEquip = equipAndSaveCelebrationStyle('classic_brass_salute');
    expect(reEquip.vault.equippedStyleId).toBe('classic_brass_salute');
  });

  it('4. 3-Tier Effort-Scaled VictoryCelebrationPlan on handOutcome + Felt Max camera retirement + Zero Turn-0 SWEAT cutaway', () => {
    // A. Camera retirement: classic_seated & legacy cameras migrate cleanly to felt_max
    expect(normalizeCameraViewMode('classic_seated')).toBe('felt_max');
    expect(normalizeCameraViewMode('felt_max')).toBe('felt_max');
    expect(isFeltMaxCameraView('felt_max')).toBe(true);
    expect(isFeltMaxCameraView('classic_seated')).toBe(true);
    updateCameraViewMode('classic_seated');
    expect(getCameraViewMode()).toBe('felt_max');
    expect(migrateSaveState({ profile: { cameraViewMode: 'classic_seated' } }).profile.cameraViewMode).toBe(
      'felt_max',
    );

    // B. Single Blackjack hand win -> Tier 1 `quick_hand_spark` (`blocksImmediateNextDeal === false`, 0ms lock!)
    const bjWinCtrl = new MultiGameController(
      {
        gameId: 'blackjack',
        worldId: 'velvet_club',
        playerCount: 1,
        opponents: [],
        difficulty: 'club',
        seed: 145401,
      },
      'You',
    );
    const bjSt = (bjWinCtrl as unknown as { blackjackState: BlackjackState }).blackjackState;
    bjSt.phase = 'hand_over';
    bjSt.dealerHoleRevealed = true;
    bjSt.dealerCards = [c('clubs', 10), c('diamonds', 8)];
    bjSt.humanHands = [
      {
        id: 'h-0',
        cards: [c('spades', 14), c('spades', 13)],
        betChips: 50,
        status: 'blackjack',
        outcome: 'blackjack',
        netPayoutChips: 75,
        isFromSplit: false,
        isSplitAces: false,
        total: 21,
        isSoft: false,
      },
    ];
    const bjOutcome = bjWinCtrl.getVisualState().handOutcome!;
    expect(bjOutcome.heroOutcome).toBe('win');
    expect(bjOutcome.victoryCelebration?.tier).toBe('quick_hand_spark');
    expect(bjOutcome.victoryCelebration?.blocksImmediateNextDeal).toBe(false);
    expect(bjOutcome.clubSettlement?.purseTitle).toBeTruthy();

    // C. False Turn-0 low-heat SWEAT cutaway is suppressed in TvBroadcastDirectorEngine
    const tvOpen = buildTvBroadcastDirectorSpec({
      seq: 1,
      gameId: 'go_fish',
      worldId: 'park_bench',
      handNumber: 1,
      turnNumber: 1,
      isOpeningTurnOfHand: true,
      isHumanTurn: true,
      isHandOver: false,
      isMatchOver: false,
      heroParticipationState: 'active',
      tableHeat01: 0.12,
      peakHeartRateBpm: 118,
      rivals: [
        {
          playerId: 'cpu-1',
          name: 'Glimmer',
          mascotId: 'pip',
          handCount: 5,
          score: 0,
          isActiveTurn: false,
          isTargetable: true,
          isSelectedTarget: false,
          compass: 'west',
        },
      ],
      actionStatement: {
        id: 'as-1',
        gameId: 'go_fish',
        actorSeatId: 'human',
        actorName: 'You',
        headline: 'DEALT 5 CARDS',
        tone: 'emerald',
        outcomeKind: 'win',
        createdAtMs: 1,
      },
      silentReactions: [
        {
          seatId: 'cpu-1',
          mascotId: 'pip',
          expression: 'sweat',
          glanceTarget: 'center_felt',
          intensity01: 0.35,
        },
      ],
      recommendedCameraBeat: {
        kind: 'overhead_felt',
        preActionThinkMs: 0,
        postActionHoldMs: 900,
      },
    });
    expect(tvOpen.reactionCutaway).toBeNull();
  });
});
