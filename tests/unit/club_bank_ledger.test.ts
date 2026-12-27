import { describe, expect, it } from 'vitest';
import {
  ALL_CLUB_MASCOT_IDS,
  ALL_CLUB_PARTICIPANT_IDS,
  CLUB_BANK_LEDGER_VERSION,
  GAME_CLUB_STAKES_PROFILES,
  MAX_CLUB_BANK_TRANSACTION_LOG,
  RIVAL_STARTING_CASH_BY_MASCOT,
  advanceOffTableRivalLedgers,
  computeLiveMidMatchPurseTension,
  createInitialClubBankLedger,
  describeUniversalTableStakes,
  ensureTableReadyStacks,
  escrowMatchBuyIns,
  evaluateBuyInAffordability,
  formatClubUsd,
  formatSeatBankStatusPill,
  getBroadcastDebtStoryline,
  getClubBankVaultSummary,
  getManualRepaymentPresets,
  getParticipantAccount,
  getRivalDebtLeaderboard,
  issueAutomaticBankMarker,
  normalizeClubBankLedger,
  refundMatchEscrowPot,
  repayClubBankManual,
  resolveCreditStanding,
  resolveUniversalTableBuyIn,
  resolveVenueMarkerDenomination,
  roundChip,
  setParticipantCash,
  settleFlushAiRivalTabs,
  settleMatchPrizePool,
  settleTableNetDeltas,
  sweepWinningsToClubBank,
  syncHumanCashWithCareerBankroll,
  type ClubBankLedgerState,
} from '../../src/core/clubBankLedger';
import {
  CLUB_CELEBRATION_VAULT_CATALOG,
  createInitialCelebrationVaultState,
  purchaseCelebrationStyle,
  resolveVictoryCelebrationPlan,
} from '../../src/core/victoryCelebrations';
import { getMascotDef } from '../../src/core/catalog';
import type { CanonicalWorldId, GameId } from '../../src/core/types';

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

const ALL_SIX_WORLDS: readonly CanonicalWorldId[] = [
  'park_bench',
  'kitchen_morning',
  'aquarium_slate',
  'conservatory_hearth',
  'pullman_express',
  'velvet_club',
];

function sumClubNetWorth(ledger: ClubBankLedgerState): number {
  let total = 0;
  for (const id of ALL_CLUB_PARTICIPANT_IDS) {
    const acc = ledger.accounts[id];
    expect(acc.ownCash).toBeGreaterThanOrEqual(0);
    expect(acc.bankDebt).toBeGreaterThanOrEqual(0);
    expect(acc.netCareerWorth).toBe(roundChip(acc.ownCash - acc.bankDebt));
    expect(roundChip(acc.lifetimeBorrowed - acc.lifetimeRepaid)).toBe(acc.bankDebt);
    total = roundChip(total + acc.netCareerWorth);
  }
  return total;
}

describe('The Club Bank, Universal 8-Game Buy-Ins & User/Rival Debt Career Engine', () => {
  it('1. seeds human + all 10 canonical stop-motion animal rivals with personality-matched rolls and strict accounting invariants', () => {
    const ledger = createInitialClubBankLedger({ humanStartingCash: 1250 });
    expect(ledger.version).toBe(CLUB_BANK_LEDGER_VERSION);
    expect(Object.keys(ledger.accounts)).toHaveLength(11);

    const human = getParticipantAccount(ledger, 'human');
    expect(human.displayName).toBe('You');
    expect(human.ownCash).toBe(1250);
    expect(human.bankDebt).toBe(0);
    expect(human.netCareerWorth).toBe(1250);

    // Verify canonical cast names match MASCOTS_CATALOG 1:1 dynamically via getMascotDef(id).name
    for (const mascotId of ALL_CLUB_MASCOT_IDS) {
      expect(getParticipantAccount(ledger, mascotId).displayName).toBe(getMascotDef(mascotId).name);
    }

    // Sloppy gambler Gus starts tighter than Velvet Club shark Cleo
    expect(getParticipantAccount(ledger, 'barnaby').ownCash).toBeLessThan(
      getParticipantAccount(ledger, 'vesper').ownCash,
    );

    const expectedTotal =
      1250 +
      ALL_CLUB_MASCOT_IDS.reduce((sum, id) => sum + RIVAL_STARTING_CASH_BY_MASCOT[id], 0);
    expect(sumClubNetWorth(ledger)).toBe(expectedTotal);
  });

  it('2. issues venue-scaled Club Bank Credit Markers without inflating netCareerWorth and caps oversized cushions under House Watch', () => {
    let ledger = createInitialClubBankLedger({ humanStartingCash: 40 });
    const initialWorth = sumClubNetWorth(ledger);

    expect(resolveVenueMarkerDenomination('park_bench')).toBe(250);
    expect(resolveVenueMarkerDenomination('reef')).toBe(500); // legacy alias -> aquarium_slate
    expect(resolveVenueMarkerDenomination('diner')).toBe(1500); // legacy alias -> pullman_express
    expect(resolveVenueMarkerDenomination('velvet_club')).toBe(2500);

    // Funded player does NOT draw an unnecessary marker
    const noLoan = issueAutomaticBankMarker(ledger, 'vesper', {
      requiredCash: 1000,
      worldId: 'velvet_club',
    });
    expect(noLoan.receipt.markerIssued).toBe(false);
    expect(noLoan.receipt.loanAmount).toBe(0);

    // Human has $40 and needs $100 for Aquarium -> draws $500 Aquarium marker brick
    const humanLoan = issueAutomaticBankMarker(ledger, 'human', {
      requiredCash: 100,
      worldId: 'aquarium_slate',
      gameId: 'go_fish',
    });
    ledger = humanLoan.ledger;
    expect(humanLoan.receipt.markerIssued).toBe(true);
    expect(humanLoan.receipt.loanAmount).toBe(500);
    expect(humanLoan.receipt.cashAfter).toBe(540);
    expect(humanLoan.receipt.debtAfter).toBe(500);
    // Borrowing adds $0 fake net worth!
    expect(getParticipantAccount(ledger, 'human').netCareerWorth).toBe(40);
    expect(sumClubNetWorth(ledger)).toBe(initialWorth);

    // Multi-brick marker: Gus ($450) enters Grand Velvet ($2,000 buy-in) -> shortfall $1,550 -> 1 Velvet brick ($2,500)
    const gusVelvet = issueAutomaticBankMarker(ledger, 'barnaby', {
      requiredCash: 2000,
      worldId: 'velvet_club',
      gameId: 'poker_holdem',
      forcedByActorId: 'human',
    });
    ledger = gusVelvet.ledger;
    expect(gusVelvet.receipt.loanAmount).toBe(2500);
    expect(getParticipantAccount(ledger, 'barnaby').ownCash).toBe(2950);
    expect(getParticipantAccount(ledger, 'barnaby').bankDebt).toBe(2500);
    expect(getParticipantAccount(ledger, 'barnaby').netCareerWorth).toBe(450);
    expect(getParticipantAccount(ledger, 'human').markersForcedOnOthersCount).toBe(1);
    expect(gusVelvet.receipt.headline).toContain('Gus took a $2,500 marker from The Club Bank');

    // House Credit Watch cap: push Gus to Park credit ceiling ($2,500 debt) and wipe his cash to $10
    ledger.accounts.barnaby.ownCash = 10;
    const gusWatch = issueAutomaticBankMarker(ledger, 'barnaby', {
      requiredCash: 25,
      worldId: 'park_bench',
      gameId: 'classic_war',
    });
    expect(gusWatch.receipt.markerIssued).toBe(true);
    expect(gusWatch.receipt.creditLimitCapped).toBe(true);
    // Shortfall is $15 -> capped to exact $15 backstop instead of another $250 brick, zero soft-lock!
    expect(gusWatch.receipt.loanAmount).toBe(15);
    expect(gusWatch.receipt.cashAfter).toBe(25);
    expect(getParticipantAccount(gusWatch.ledger, 'barnaby').creditStanding).toBe('house_watch');
  });

  it('3. automatically sweeps 50% of positive net winnings toward bankDebt and supports manual pay-down presets', () => {
    let ledger = createInitialClubBankLedger({ humanStartingCash: 0 });
    ledger = issueAutomaticBankMarker(ledger, 'human', {
      requiredCash: 250,
      worldId: 'park_bench',
    }).ledger;
    expect(getParticipantAccount(ledger, 'human').ownCash).toBe(250);
    expect(getParticipantAccount(ledger, 'human').bankDebt).toBe(250);

    // Loss or $0 push triggers ZERO sweep
    const pushRes = sweepWinningsToClubBank(ledger, 'human', 0);
    expect(pushRes.receipt).toBeNull();
    const lossRes = sweepWinningsToClubBank(ledger, 'human', -50);
    expect(lossRes.receipt).toBeNull();

    // Win +$200 profit (first add +$200 to cash, then sweep 50% = $100)
    ledger.accounts.human.ownCash = 450;
    const winSweep = sweepWinningsToClubBank(ledger, 'human', 200, {
      worldId: 'park_bench',
      gameId: 'gin_rummy',
    });
    ledger = winSweep.ledger;
    expect(winSweep.receipt?.repaidAmount).toBe(100);
    expect(winSweep.receipt?.clearedFullTab).toBe(false);
    expect(getParticipantAccount(ledger, 'human').ownCash).toBe(350);
    expect(getParticipantAccount(ledger, 'human').bankDebt).toBe(150);
    expect(getParticipantAccount(ledger, 'human').lifetimeRepaid).toBe(100);

    // Manual repayment presets offer partial + full tab clear
    const presets = getManualRepaymentPresets(ledger, 'human', 'park_bench');
    expect(presets.length).toBeGreaterThanOrEqual(2);
    expect(presets[presets.length - 1].id).toBe('clear_max');
    expect(presets[presets.length - 1].amount).toBe(150);
    expect(presets[presets.length - 1].clearsFullTab).toBe(true);

    // Reject invalid manual inputs cleanly
    expect(repayClubBankManual(ledger, 'human', -25).receipt).toBeNull();
    expect(repayClubBankManual(ledger, 'human', Number.NaN).receipt).toBeNull();

    // Manual pay-down exceeding remaining debt clamps to exact $150 debt and promotes to Sovereign!
    const manualClear = repayClubBankManual(ledger, 'human', 999, { worldId: 'park_bench' });
    ledger = manualClear.ledger;
    expect(manualClear.receipt?.repaidAmount).toBe(150);
    expect(manualClear.receipt?.clearedFullTab).toBe(true);
    const afterClear = getParticipantAccount(ledger, 'human');
    expect(afterClear.bankDebt).toBe(0);
    expect(afterClear.ownCash).toBe(200);
    expect(afterClear.markersClearedCount).toBe(1);
    expect(afterClear.creditStanding).toBe('sovereign');
    expect(resolveCreditStanding(afterClear.ownCash, afterClear.bankDebt, afterClear.markersClearedCount).badgeLabel).toBe(
      'DEBT-FREE SOVEREIGN',
    );
  });

  it('4. resolves clean $5-divisible universal buy-ins across all 8 games × 6 rooms × 3 stakes tiers', () => {
    const expectedMatrix: Record<CanonicalWorldId, [number, number, number]> = {
      park_bench: [15, 25, 50],
      kitchen_morning: [25, 50, 100],
      aquarium_slate: [50, 100, 200],
      conservatory_hearth: [125, 250, 500],
      pullman_express: [250, 500, 1000],
      velvet_club: [500, 1000, 2000],
    };

    for (const gameId of ALL_EIGHT_GAMES) {
      expect(GAME_CLUB_STAKES_PROFILES[gameId]).toBeDefined();
      for (const worldId of ALL_SIX_WORLDS) {
        const [q, s, g] = expectedMatrix[worldId];
        expect(resolveUniversalTableBuyIn(gameId, worldId, 'quick')).toBe(q);
        expect(resolveUniversalTableBuyIn(gameId, worldId, 'standard')).toBe(s);
        expect(resolveUniversalTableBuyIn(gameId, worldId, 'grand')).toBe(g);
        expect(q % 5).toBe(0);
        expect(s % 5).toBe(0);
        expect(g % 5).toBe(0);

        const desc = describeUniversalTableStakes(gameId, worldId, 'standard', 4);
        if (gameId === 'blackjack') {
          expect(desc.settlementModel).toBe('house_banked_shoe');
          expect(desc.projectedPrizePool).toBe(s);
        } else {
          expect(desc.projectedPrizePool).toBe(s * 4);
        }
      }
    }
  });

  it('5. escrows & settles 3P/4P parlor match pots (Go Fish, Hearts, War, Gin, Crazy Eights) with auto-markers, tie-splits, Boss Bounties & exact chip conservation', () => {
    let ledger = createInitialClubBankLedger({ humanStartingCash: 60 });
    // Force Gus down to $30 so BOTH Human ($60) and Gus ($30) need Aquarium $500 markers for a $100 3P Go Fish pot!
    ledger = setParticipantCash(ledger, 'barnaby', 30, 'aquarium_slate');
    const baseClubWorth = sumClubNetWorth(ledger);

    const buyIn = resolveUniversalTableBuyIn('go_fish', 'aquarium_slate', 'standard');
    expect(buyIn).toBe(100);

    const escrowed = escrowMatchBuyIns(ledger, ['human', 'barnaby', 'vesper'], buyIn, {
      gameId: 'go_fish',
      worldId: 'aquarium_slate',
      stakesTier: 'standard',
    });
    ledger = escrowed.ledger;
    expect(escrowed.escrow.totalPrizePool).toBe(300);
    expect(escrowed.markersIssued).toHaveLength(2); // human + barnaby
    expect(getParticipantAccount(ledger, 'human').ownCash).toBe(460); // 60 + 500 - 100
    expect(getParticipantAccount(ledger, 'human').bankDebt).toBe(500);
    expect(getParticipantAccount(ledger, 'barnaby').ownCash).toBe(430); // 30 + 500 - 100
    expect(getParticipantAccount(ledger, 'barnaby').bankDebt).toBe(500);
    expect(getParticipantAccount(ledger, 'vesper').ownCash).toBe(4900); // 5000 - 100, 0 debt

    // While $300 sits in live escrow, liquid net worth across accounts is temporarily `baseClubWorth - 300`
    expect(sumClubNetWorth(ledger)).toBe(baseClubWorth - 300);

    // Human wins the $300 Pond Purse (+$200 net profit) + $600 House Boss Crown Bounty = +$800 total net profit!
    // 50% of $800 profit = $400 auto-repayment -> shrinks Human's $500 debt straight down to $100!
    const settled = settleMatchPrizePool(ledger, escrowed.escrow, ['human'], {
      houseBonusByActor: { human: 600 },
    });
    ledger = settled.ledger;

    const humanPayout = settled.payouts.find((p) => p.actorId === 'human')!;
    expect(humanPayout.grossPayout).toBe(300);
    expect(humanPayout.houseBonusAdded).toBe(600);
    expect(humanPayout.netProfitBeforeRepay).toBe(800);
    expect(humanPayout.repaidToBank).toBe(400);
    expect(getParticipantAccount(ledger, 'human').bankDebt).toBe(100);
    expect(getParticipantAccount(ledger, 'human').ownCash).toBe(960); // 460 + 900 - 400
    // Exact Club Chip Conservation Law: total net worth increased by EXACTLY the $600 House Crown Bonus!
    expect(sumClubNetWorth(ledger)).toBe(baseClubWorth + 600);

    // Double-settlement is strictly rejected
    expect(() => settleMatchPrizePool(ledger, escrowed.escrow, ['human'])).toThrow();

    // Verify 3-way odd-dollar tie split ($50 × 2 = $100 split 3 ways -> $34 + $33 + $33 === $100 exact!)
    const oddTie = settleMatchPrizePool(
      ledger,
      100,
      ['human', 'barnaby', 'vesper'],
      { gameId: 'hearts', worldId: 'kitchen_morning', buyInPerSeat: 25, participantIds: ['human', 'barnaby', 'vesper', 'clover'] },
    );
    const sumDistributed = oddTie.payouts.reduce((s, p) => s + p.grossPayout, 0);
    expect(sumDistributed).toBe(100);
  });

  it('6. honors 3P/4P Old Maid SAFE survivor splits so SAFE players never lose money and only the stuck Old Maid holder forfeits their buy-in', () => {
    let ledger = createInitialClubBankLedger({ humanStartingCash: 1000 });
    const initialWorth = sumClubNetWorth(ledger);

    // 4P Old Maid in Conservatory ($250 buy-in × 4 = $1,000 Safe-Out Purse)
    const esc = escrowMatchBuyIns(
      ledger,
      ['human', 'vesper', 'rocco', 'barnaby'],
      250,
      { gameId: 'old_maid', worldId: 'conservatory_hearth', stakesTier: 'standard' },
    );
    ledger = esc.ledger;
    expect(esc.escrow.totalPrizePool).toBe(1000);

    // Escape order: 1st Safe = You, 2nd Safe = Cleo, 3rd Safe = Rocco; Gus ('barnaby') is stuck with the lone Old Maid!
    const res = settleMatchPrizePool(ledger, esc.escrow, ['human'], {
      gameId: 'old_maid',
      safeOrderIds: ['human', 'vesper', 'rocco'],
      oldMaidLoserId: 'barnaby',
      featId: 'old_maid_first_safe',
    });
    expect(res.headline).toContain('FIRST SAFE OUT');
    expect(res.headline).toContain('stuck with the Old Maid');
    ledger = res.ledger;

    const byId = Object.fromEntries(res.payouts.map((p) => [p.actorId, p]));
    // Gus forfeits his $250 buy-in ($0 payout, -$250 net)
    expect(byId.barnaby.grossPayout).toBe(0);
    expect(byId.barnaby.netProfitBeforeRepay).toBe(-250);
    expect(byId.barnaby.placementTag).toBe('forfeit_loser');

    // Every SAFE survivor recovers their $250 buy-in PLUS a ranked share (50% / 30% / 20%) of Gus's $250 forfeit!
    expect(byId.human.grossPayout).toBe(375);  // 250 + 125 (+$125 net)
    expect(byId.vesper.grossPayout).toBe(325); // 250 + 75  (+$75 net)
    expect(byId.rocco.grossPayout).toBe(300);  // 250 + 50  (+$50 net)
    expect(byId.human.grossPayout + byId.vesper.grossPayout + byId.rocco.grossPayout).toBe(1000);

    // Exact zero-sum conservation across all 11 accounts!
    expect(sumClubNetWorth(ledger)).toBe(initialWorth);

    // Cancelled match refund restores 100% of chips cleanly
    const esc2 = escrowMatchBuyIns(ledger, ['human', 'rocco'], 500, {
      gameId: 'old_maid',
      worldId: 'pullman_express',
    });
    const refunded = refundMatchEscrowPot(esc2.ledger, esc2.escrow);
    expect(sumClubNetWorth(refunded)).toBe(initialWorth);
  });

  it('7. settles House-banked Blackjack (including $37.50 3:2 Naturals & Pushes) and Holdem cash rebuys cleanly', () => {
    let ledger = createInitialClubBankLedger({ humanStartingCash: 100 });
    // Put human on a $250 Park marker first so human has $350 cash and $250 debt
    ledger = issueAutomaticBankMarker(ledger, 'human', {
      requiredCash: 200,
      worldId: 'park_bench',
      gameId: 'blackjack',
    }).ledger;

    // Pre-shoe check funds broke Gus ($0 -> $250 marker)
    ledger.accounts.barnaby.ownCash = 0;
    const ready = ensureTableReadyStacks(ledger, ['human', 'barnaby', 'bramwell'], 50, {
      gameId: 'blackjack',
      worldId: 'park_bench',
    });
    ledger = ready.ledger;
    expect(ready.markersIssued).toHaveLength(1);
    expect(ready.markersIssued[0].actorId).toBe('barnaby');

    // Blackjack hand: You hit Natural 21 on $25 (+$37.50), Hector wins +$50, Sunny pushes ($0), Gus busts -$250!
    const handRes = settleTableNetDeltas(
      ledger,
      {
        human: 37.5,
        bramwell: 50,
        clover: 0,
        barnaby: -250,
      },
      {
        gameId: 'blackjack',
        worldId: 'park_bench',
        autoRebuyOnBust: true,
        rebuyTargetStack: 50,
      },
    );
    ledger = handRes.ledger;

    // 50% of $37.50 = $18.75 -> rounded cleanly to $0.50 chip ($19.00) repaid toward Human's $250 marker!
    expect(handRes.repayments).toHaveLength(1);
    expect(handRes.repayments[0].actorId).toBe('human');
    expect(handRes.repayments[0].repaidAmount).toBe(19);
    expect(getParticipantAccount(ledger, 'human').bankDebt).toBe(231);
    expect(getParticipantAccount(ledger, 'human').ownCash).toBe(roundChip(350 + 37.5 - 19)); // $368.50 exact!

    // Busted Gus ($250 -> $0) auto-drew a fresh $250 Park rebuy marker so he stays seated!
    expect(handRes.rebuyMarkers.some((m) => m.actorId === 'barnaby')).toBe(true);
    expect(getParticipantAccount(ledger, 'barnaby').ownCash).toBe(250);
    expect(getParticipantAccount(ledger, 'barnaby').bankDebt).toBe(500);
  });

  it('8. formats <=22-char 390x844 Studio Monitor pills, ranks Rival Debt Leaderboards, picks TV Broadcast Storylines & heals corrupted saves', () => {
    let ledger = createInitialClubBankLedger({ humanStartingCash: 2400 });

    // Force Velvet Shark Cleo onto a rare marker so TV Storyline triggers Priority-1 `shark_on_marker`!
    ledger.accounts.vesper.ownCash = 100;
    ledger = issueAutomaticBankMarker(ledger, 'vesper', {
      requiredCash: 1000,
      worldId: 'velvet_club',
      gameId: 'poker_holdem',
    }).ledger;

    // Also put Gus on a $1,250 tab
    ledger.accounts.barnaby.ownCash = 450;
    ledger.accounts.barnaby.bankDebt = 1250;
    ledger.accounts.barnaby.lifetimeBorrowed = 1250;
    ledger.accounts.barnaby.markersTakenCount = 3;
    ledger.accounts.barnaby.netCareerWorth = -800;

    expect(formatSeatBankStatusPill(ledger, 'human', { includeName: true })).toBe(
      'You: $2,400 Cash · $0 Owed',
    );
    expect(
      formatSeatBankStatusPill(ledger, 'barnaby', { compact: true, includeName: true }),
    ).toBe('Gus owes Bank $1,250');

    // Every compact monitor pill must stay <= 22 chars so 390x844 2-Up/3-Up monitors NEVER clip!
    for (const actorId of ALL_CLUB_PARTICIPANT_IDS) {
      const pill = formatSeatBankStatusPill(ledger, actorId, { compact: true });
      expect(pill.length).toBeLessThanOrEqual(22);
    }

    const sharkStory = getBroadcastDebtStoryline(ledger, {
      seatedActors: ['human', 'vesper', 'barnaby'],
      worldId: 'velvet_club',
      gameId: 'poker_holdem',
    });
    expect(sharkStory.kind).toBe('shark_on_marker');
    expect(sharkStory.focusActorId).toBe('vesper');
    expect(sharkStory.chyronHeadline).toContain('Cleo owes The Club Bank $2,500');

    // Tab-breaker storyline when winning a $500 pot clears a $150 debt (`$375 net * 50% = $187.50 >= $150`)
    ledger.accounts.human.bankDebt = 150;
    ledger.accounts.human.lifetimeBorrowed = 150;
    const breakerStory = getBroadcastDebtStoryline(ledger, {
      seatedActors: ['human', 'clover', 'rocco', 'mochi'],
      worldId: 'conservatory_hearth',
      gameId: 'hearts',
      stakesTier: 'quick', // $125 × 4 = $500 pot ($375 net win)
    });
    expect(breakerStory.kind).toBe('tab_clear_within_reach');
    expect(breakerStory.chyronHeadline).toContain('TAB BREAKER');

    const vault = getClubBankVaultSummary(ledger, 'velvet_club');
    expect(vault.topDebtorRival?.actorId).toBe('vesper');
    expect(vault.indebtedRivalCount).toBe(2);
    expect(getRivalDebtLeaderboard(ledger)).toHaveLength(10);

    // Sync helper & hostile corrupted save normalization
    const synced = syncHumanCashWithCareerBankroll(ledger, 3100);
    expect(getParticipantAccount(synced, 'human').ownCash).toBe(3100);
    expect(getParticipantAccount(synced, 'human').netCareerWorth).toBe(2950);

    const overflowTx = Array.from({ length: 70 }, (_, i) => ({
      id: `tx_${i}`,
      seq: i + 1,
      kind: 'marker_issued',
      actorId: 'barnaby',
      amount: 250,
      cashAfter: 250,
      debtAfter: 250,
      netWorthAfter: 0,
    }));
    const healed = normalizeClubBankLedger(
      {
        accounts: {
          human: { ownCash: -999, bankDebt: Number.NaN },
          barnaby: { ownCash: 100, bankDebt: 500, lifetimeBorrowed: 50, lifetimeRepaid: 100 },
        },
        transactions: overflowTx,
      },
      1500,
    );
    expect(getParticipantAccount(healed, 'human').ownCash).toBe(0);
    expect(getParticipantAccount(healed, 'human').bankDebt).toBe(0);
    // Repairs inconsistent lifetimeBorrowed < bankDebt + lifetimeRepaid -> 600!
    expect(getParticipantAccount(healed, 'barnaby').lifetimeBorrowed).toBe(600);
    expect(healed.transactions).toHaveLength(MAX_CLUB_BANK_TRANSACTION_LOG);
    expect(formatClubUsd(12500, { compactK: true })).toBe('$12.5K');
  });

  it('9. previews pre-deal Table Setup affordability & runs deterministic zero-sum off-table rival circuit matches', () => {
    let ledger = createInitialClubBankLedger({ humanStartingCash: 300 });
    const baseWorth = sumClubNetWorth(ledger);

    // Human ($300) checking Velvet Standard ($1,000) -> projects $2,500 marker without mutating ledger
    const velvetPreview = evaluateBuyInAffordability(
      ledger,
      'human',
      'gin_rummy',
      'velvet_club',
      'standard',
    );
    expect(velvetPreview.canAffordFromCash).toBe(false);
    expect(velvetPreview.shortfall).toBe(700);
    expect(velvetPreview.projectedMarkerAmount).toBe(2500);
    expect(velvetPreview.projectedCashAfterBuyIn).toBe(1800);
    expect(velvetPreview.projectedDebtAfterBuyIn).toBe(2500);
    expect(velvetPreview.recommendedTierForBankroll).toBe('quick');
    expect(getParticipantAccount(ledger, 'human').bankDebt).toBe(0); // dry-run did NOT mutate!

    // Human ($300) checking Park Standard ($25) -> easily covered from cash, recommends Grand ($50 * 5 = $250 <= $300)
    const parkPreview = evaluateBuyInAffordability(
      ledger,
      'human',
      'go_fish',
      'park_bench',
      'standard',
    );
    expect(parkPreview.canAffordFromCash).toBe(true);
    expect(parkPreview.projectedMarkerAmount).toBe(0);
    expect(parkPreview.recommendedTierForBankroll).toBe('grand');

    // Off-table rival circuit match preserves exact Club Net Worth conservation and excludes seated actors + human
    ledger.accounts.mochi.bankDebt = 200;
    ledger.accounts.mochi.lifetimeBorrowed = 200;
    ledger.accounts.mochi.netCareerWorth = roundChip(ledger.accounts.mochi.ownCash - 200);
    const worthBeforeTick = sumClubNetWorth(ledger);
    expect(worthBeforeTick).toBe(baseWorth - 200);

    const tick = advanceOffTableRivalLedgers(ledger, {
      excludeActors: ['barnaby', 'vesper'],
      worldId: 'kitchen_morning',
      seed: 42,
    });
    expect(tick.matchSummary).not.toBeNull();
    expect(tick.matchSummary!.winnerId).not.toBe('barnaby');
    expect(tick.matchSummary!.winnerId).not.toBe('vesper');
    expect(tick.matchSummary!.loserId).not.toBe('barnaby');
    expect(tick.matchSummary!.loserId).not.toBe('vesper');
    expect(tick.matchSummary!.clubWireTicker).toContain('AROUND THE CLUB');
    // Human and excluded seated rivals untouched, and Club Net Worth strictly conserved!
    expect(getParticipantAccount(tick.ledger, 'human').ownCash).toBe(300);
    expect(sumClubNetWorth(tick.ledger)).toBe(worthBeforeTick);
  });

  it('10. tracks all-8-game career milestones, personality-aware AI voluntary flush tab clearings, and live mid-match purse tension chyrons', () => {
    let ledger = createInitialClubBankLedger({ humanStartingCash: 500 });

    // 1. Live mid-match purse tension connects Hearts/Gin/Go Fish round leaders directly to Bank Tab pay-downs
    ledger = issueAutomaticBankMarker(ledger, 'human', {
      requiredCash: 600,
      worldId: 'conservatory_hearth',
      gameId: 'hearts',
    }).ledger; // draws $1,000 marker -> cash $1,500, debt $1,000
    const heartsEsc = escrowMatchBuyIns(
      ledger,
      ['human', 'aldous', 'barnaby', 'clover'],
      250,
      { gameId: 'hearts', worldId: 'conservatory_hearth', stakesTier: 'standard' },
    );
    ledger = heartsEsc.ledger;
    const tension = computeLiveMidMatchPurseTension(ledger, heartsEsc.escrow, [
      'human',
      'aldous',
      'clover',
      'barnaby',
    ]);
    expect(tension.projectedLeaderId).toBe('human');
    expect(tension.projectedNetGain).toBe(750);
    expect(tension.projectedDebtRepayment).toBe(375);
    expect(tension.midMatchChyron).toContain('MOONSHOT PURSE ($1,000)');
    expect(tension.midMatchChyron).toContain('$375 Bank sweep');

    // Settle Hearts win + manual clear -> unlocks `out_of_the_red` once $1,000 repaid down to $0
    ledger = settleMatchPrizePool(ledger, heartsEsc.escrow, ['human']).ledger;
    ledger = repayClubBankManual(ledger, 'human', 1000, { worldId: 'conservatory_hearth' }).ledger;
    expect(getParticipantAccount(ledger, 'human').bankDebt).toBe(0);
    expect(ledger.unlockedMilestones).toContain('out_of_the_red');

    // 2. Win purses across the remaining 5 parlor classics -> unlocks `all_six_parlor_purses`!
    for (const parlorGame of ['go_fish', 'classic_war', 'crazy_eights', 'old_maid', 'gin_rummy'] as const) {
      const e = escrowMatchBuyIns(ledger, ['human', 'barnaby'], 25, {
        gameId: parlorGame,
        worldId: 'park_bench',
      });
      ledger = settleMatchPrizePool(e.ledger, e.escrow, ['human'], { gameId: parlorGame }).ledger;
    }
    expect(ledger.unlockedMilestones).toContain('all_six_parlor_purses');

    // 3. Personality-aware flush AI cage clearing: disciplined Cleo clears a $100 debt at $350 cash (Park 2×$25+$100=$150),
    // whereas credit-riding Gus waits until 5×$25+$100=$225!
    ledger.accounts.vesper.ownCash = 350;
    ledger.accounts.vesper.bankDebt = 100;
    ledger.accounts.vesper.lifetimeBorrowed = 100;
    ledger.accounts.barnaby.ownCash = 200; // < $225 threshold for Gus!
    ledger.accounts.barnaby.bankDebt = 100;
    ledger.accounts.barnaby.lifetimeBorrowed = 100;

    const flushRes = settleFlushAiRivalTabs(ledger, 'park_bench');
    expect(getParticipantAccount(flushRes.ledger, 'vesper').bankDebt).toBe(0);
    expect(getParticipantAccount(flushRes.ledger, 'barnaby').bankDebt).toBe(100);
  });

  it('11. passes a 200-step Goodson/Griffin Bullpen Monte Carlo across all 8 games, 6 rooms, Old Maid SAFE splits, Blackjack 3:2 half-dollars & Vault purchases with zero loopholes or cent drift', () => {
    // Part A: Struggling 0%-win borrower CANNOT gain fake Net Worth or buy Vault Fireworks on credit, and never soft-locks!
    let brokeLedger = createInitialClubBankLedger({ humanStartingCash: 50 });
    let brokeVault = createInitialCelebrationVaultState();
    for (let i = 0; i < 14; i++) {
      const buyIn = resolveUniversalTableBuyIn('classic_war', 'park_bench', 'grand'); // $50
      const esc = escrowMatchBuyIns(brokeLedger, ['human', 'barnaby'], buyIn, {
        gameId: 'classic_war',
        worldId: 'park_bench',
        stakesTier: 'grand',
      });
      brokeLedger = settleMatchPrizePool(esc.ledger, esc.escrow, ['barnaby'], {
        gameId: 'classic_war',
        worldId: 'park_bench',
      }).ledger;
    }
    const brokeHuman = getParticipantAccount(brokeLedger, 'human');
    expect(brokeHuman.bankDebt).toBeGreaterThan(0);
    expect(brokeHuman.netCareerWorth).toBeLessThan(50); // Lost every match -> net worth strictly decreased!
    expect(purchaseCelebrationStyle(brokeVault, brokeLedger, 'harbor_gold_fireworks').ok).toBe(false);

    // Part B: 200-step deterministic all-8-game career marathon across all 11 participants
    let ledger = createInitialClubBankLedger({ humanStartingCash: 1000 });
    let vault = createInitialCelebrationVaultState();
    let totalHouseBonusesInjected = 0;
    let totalCasinoHouseNet = 0;
    let totalVaultCosmeticsSpent = 0;
    const baselineClubNetWorth = sumClubNetWorth(ledger);

    let seed = 0x513c0de;
    const nextRand = (): number => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 0x100000000;
    };

    const tiers = ['quick', 'standard', 'grand'] as const;

    for (let step = 0; step < 200; step++) {
      const gameId = ALL_EIGHT_GAMES[step % ALL_EIGHT_GAMES.length];
      const worldId = ALL_SIX_WORLDS[Math.min(5, Math.floor(step / 34))];
      const tier = tiers[step % 3];
      const r1 = ALL_CLUB_MASCOT_IDS[step % ALL_CLUB_MASCOT_IDS.length];
      const r2 = ALL_CLUB_MASCOT_IDS[(step + 3) % ALL_CLUB_MASCOT_IDS.length];
      const r3 = ALL_CLUB_MASCOT_IDS[(step + 7) % ALL_CLUB_MASCOT_IDS.length];

      if (gameId === 'blackjack') {
        const floor = resolveUniversalTableBuyIn('blackjack', worldId, tier);
        ledger = ensureTableReadyStacks(ledger, ['human', r1, r2], floor, {
          gameId: 'blackjack',
          worldId,
        }).ledger;
        const humanDelta = nextRand() < 0.55 ? (step % 2 === 0 ? 37.5 : 25) : -25;
        const r1Delta = nextRand() < 0.5 ? 25 : -25;
        totalCasinoHouseNet = roundChip(totalCasinoHouseNet + humanDelta + r1Delta);
        ledger = settleTableNetDeltas(
          ledger,
          { human: humanDelta, [r1]: r1Delta, [r2]: 0 },
          { gameId: 'blackjack', worldId, autoRebuyOnBust: true },
        ).ledger;
      } else if (gameId === 'old_maid') {
        const buyIn = resolveUniversalTableBuyIn('old_maid', worldId, tier);
        const esc = escrowMatchBuyIns(ledger, ['human', r1, r2, r3], buyIn, {
          gameId: 'old_maid',
          worldId,
          stakesTier: tier,
        });
        const humanSafe = nextRand() < 0.72;
        const safeOrder = humanSafe ? (['human', r1, r2] as const) : ([r1, r2, r3] as const);
        ledger = settleMatchPrizePool(esc.ledger, esc.escrow, [safeOrder[0]], {
          gameId: 'old_maid',
          worldId,
          safeOrderIds: safeOrder,
        }).ledger;
      } else {
        const seats =
          gameId === 'classic_war' || gameId === 'gin_rummy'
            ? (['human', r1] as const)
            : gameId === 'go_fish'
              ? (['human', r1, r2] as const)
              : (['human', r1, r2, r3] as const);
        const buyIn = resolveUniversalTableBuyIn(gameId, worldId, tier);
        const esc = escrowMatchBuyIns(ledger, seats, buyIn, {
          gameId,
          worldId,
          stakesTier: tier,
        });
        const humanWins = nextRand() < 0.58;
        const isTie = !humanWins && step % 17 === 0;
        const winners = humanWins ? ['human'] : isTie ? [r1, r2] : [r1];

        let enduranceBonus = 0;
        if (humanWins && (gameId === 'classic_war' || step % 19 === 0)) {
          const plan = resolveVictoryCelebrationPlan({
            gameId,
            worldId,
            isMatchOver: true,
            elapsedSec: 540,
            roundsOrTurnsPlayed: 48,
          });
          enduranceBonus = plan.marathonEnduranceBonusDollars;
          totalHouseBonusesInjected = roundChip(totalHouseBonusesInjected + enduranceBonus);
        }

        ledger = settleMatchPrizePool(esc.ledger, esc.escrow, winners, {
          gameId,
          worldId,
          ...(enduranceBonus > 0 ? { houseBonusByActor: { human: enduranceBonus } } : {}),
        }).ledger;
      }

      // Run deterministic zero-sum off-table rival match every 4th step
      if (step % 4 === 0) {
        ledger = advanceOffTableRivalLedgers(ledger, {
          excludeActors: [r1, r2, r3],
          worldId,
          seed: step + 100,
        }).ledger;
      }

      // Attempt Debt-Free Vault purchase when flush
      if (step % 25 === 0) {
        const nextStyle = CLUB_CELEBRATION_VAULT_CATALOG.find(
          (s) => s.priceDollars > 0 && !vault.ownedStyleIds.includes(s.id),
        );
        if (nextStyle) {
          const buyRes = purchaseCelebrationStyle(vault, ledger, nextStyle.id, {
            minCashReserveAfter: 500,
            worldId,
          });
          if (buyRes.ok && buyRes.pricePaid > 0) {
            vault = buyRes.vault;
            ledger = buyRes.ledger;
            totalVaultCosmeticsSpent = roundChip(totalVaultCosmeticsSpent + buyRes.pricePaid);
          }
        }
      }

      // Verify strict accounting invariants across all 11 seats on EVERY SINGLE STEP!
      const liveSum = sumClubNetWorth(ledger);
      const expectedSum = roundChip(
        baselineClubNetWorth + totalHouseBonusesInjected + totalCasinoHouseNet - totalVaultCosmeticsSpent,
      );
      expect(liveSum).toBe(expectedSum);
    }

    expect(getParticipantAccount(ledger, 'human').matchesWonCount).toBeGreaterThan(30);
  });
});
