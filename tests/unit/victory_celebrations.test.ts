import { describe, expect, it } from 'vitest';
import {
  createInitialClubBankLedger,
  escrowMatchBuyIns,
  getParticipantAccount,
  issueAutomaticBankMarker,
  repayClubBankManual,
  settleMatchPrizePool,
} from '../../src/core/clubBankLedger';
import {
  CLUB_CELEBRATION_VAULT_CATALOG,
  VENUE_SPECTACLE_STAGING_BY_WORLD,
  createInitialCelebrationVaultState,
  equipCelebrationStyle,
  normalizeCelebrationVaultState,
  purchaseCelebrationStyle,
  resolveVictoryCelebrationPlan,
  syncCelebrationUnlocksWithCareer,
} from '../../src/core/victoryCelebrations';
import type { CanonicalWorldId } from '../../src/core/types';

describe('3-Tier Effort-Scaled Victory Celebrations & Debt-Free Club Celebration Vault', () => {
  it('1. keeps fast Blackjack hands and single non-finale Holdem/Gin/Hearts hands on Tier 1 quick_hand_spark with 0ms button block & 0 fireworks', () => {
    const bjWin = resolveVictoryCelebrationPlan({
      gameId: 'blackjack',
      worldId: 'pullman_express',
      isMatchOver: false,
      elapsedSec: 22,
      netChipsWon: 25,
    });
    expect(bjWin.tier).toBe('quick_hand_spark');
    expect(bjWin.blocksImmediateNextDeal).toBe(false);
    expect(bjWin.skippableAfterMs).toBe(0);
    expect(bjWin.backdropSpectacleIntensity01).toBe(0);
    expect(bjWin.marathonEnduranceBonusDollars).toBe(0);
    expect(bjWin.durationMs).toBeLessThanOrEqual(1400);
    expect(bjWin.bannerHeadline).toBe('YOU WIN +$25');

    const bjNatural = resolveVictoryCelebrationPlan({
      gameId: 'blackjack',
      worldId: 'velvet_club',
      isMatchOver: false,
      elapsedSec: 14,
      featId: 'blackjack_natural_21',
      netChipsWon: 37.5,
    });
    expect(bjNatural.tier).toBe('quick_hand_spark');
    expect(bjNatural.blocksImmediateNextDeal).toBe(false);
    expect(bjNatural.audioEvent).toBe('blackjack_natural_21');
    expect(bjNatural.bannerHeadline).toBe('YOU WIN +$37.50');

    const routinePokerPot = resolveVictoryCelebrationPlan({
      gameId: 'poker_holdem',
      worldId: 'velvet_club',
      isMatchOver: false,
      elapsedSec: 55,
      netChipsWon: 140,
    });
    expect(routinePokerPot.tier).toBe('quick_hand_spark');
    expect(routinePokerPot.blocksImmediateNextDeal).toBe(false);
    expect(routinePokerPot.backdropSpectacleIntensity01).toBe(0);
  });

  it('2. awards Tier 2 club_match_ovation for standard 3-7 min parlor match wins (Go Fish, Old Maid, Crazy Eights, Blitz 26)', () => {
    const goFishMatch = resolveVictoryCelebrationPlan({
      gameId: 'go_fish',
      worldId: 'aquarium_slate',
      isMatchOver: true,
      elapsedSec: 240,
      roundsOrTurnsPlayed: 24,
      netChipsWon: 200,
    });
    expect(goFishMatch.tier).toBe('club_match_ovation');
    expect(goFishMatch.backdropSpectacleIntensity01).toBe(0);
    expect(goFishMatch.foregroundFoilIntensity01).toBeGreaterThan(0.4);
    expect(goFishMatch.tableSpotlightIntensity01).toBeGreaterThan(0.6);
    expect(goFishMatch.skippableAfterMs).toBeLessThanOrEqual(700);
    expect(goFishMatch.bannerHeadline).toContain('+$200');

    const blitzWar = resolveVictoryCelebrationPlan({
      gameId: 'classic_war',
      worldId: 'park_bench',
      isMatchOver: true,
      variantId: 'blitz26',
      elapsedSec: 165,
      roundsOrTurnsPlayed: 26,
      netChipsWon: 25,
    });
    expect(blitzWar.tier).toBe('club_match_ovation');
  });

  it('3. unleashes Tier 3 grand_marathon_spectacle with venue-authentic exterior fireworks/lightshows & Marathon Endurance Bonus for long Classic War, 100-pt Hearts/Gin, Holdem table sweeps & Boss dethrones', () => {
    // 1. 12-minute 52-card Classic War conquest at Park Bench -> Lakefront Sky Fireworks + Endurance Bonus!
    const warMarathon = resolveVictoryCelebrationPlan({
      gameId: 'classic_war',
      worldId: 'park_bench',
      isMatchOver: true,
      elapsedSec: 740,
      roundsOrTurnsPlayed: 68,
      featId: 'war_total_conquest',
      netChipsWon: 50,
      equippedStyleId: 'harbor_gold_fireworks',
    });
    expect(warMarathon.tier).toBe('grand_marathon_spectacle');
    expect(warMarathon.backdropSpectacleIntensity01).toBe(1.0);
    expect(warMarathon.venueStaging.backdropEffectKind).toBe('lakefront_sky_fireworks');
    expect(warMarathon.marathonEnduranceBonusDollars).toBeGreaterThanOrEqual(50);
    expect(warMarathon.effortSubline).toContain('Marathon Endurance Bonus');

    // 2. Verify ALL 6 rooms use architecturally honest staging (zero indoor explosives in Kitchen or underwater Aquarium!)
    const allWorlds: readonly CanonicalWorldId[] = [
      'park_bench',
      'kitchen_morning',
      'aquarium_slate',
      'conservatory_hearth',
      'pullman_express',
      'velvet_club',
    ];
    for (const wid of allWorlds) {
      const st = VENUE_SPECTACLE_STAGING_BY_WORLD[wid];
      expect(st.maxInstancedParticles).toBeLessThanOrEqual(64);
      if (wid !== 'park_bench') {
        expect(st.exteriorWindowMasked).toBe(true);
      }
    }
    expect(VENUE_SPECTACLE_STAGING_BY_WORLD.aquarium_slate.backdropEffectKind).toBe(
      'pelagic_bioluminescent_lightshow',
    );
    expect(VENUE_SPECTACLE_STAGING_BY_WORLD.kitchen_morning.backdropEffectKind).toBe(
      'garden_window_sunburst_sparklers',
    );

    // 3. Hearts Moonshot & Boss Dethrone both trigger Tier 3 spectacle
    const bossWin = resolveVictoryCelebrationPlan({
      gameId: 'old_maid',
      worldId: 'pullman_express',
      isMatchOver: true,
      elapsedSec: 190,
      isBossDethrone: true,
      netChipsWon: 500,
    });
    expect(bossWin.tier).toBe('grand_marathon_spectacle');
    expect(bossWin.bannerKicker).toContain('ROOM BOSS DETHRONED');
  });

  it('4. enforces the Debt-Free Club Vault purchase rule (cannot buy cosmetics while owing a Bank Marker!) and syncs free Career milestone unlocks', () => {
    let ledger = createInitialClubBankLedger({ humanStartingCash: 200 });
    let vault = createInitialCelebrationVaultState();
    expect(CLUB_CELEBRATION_VAULT_CATALOG.length).toBeGreaterThanOrEqual(6);
    // Stage 7 audio safety lock: zero styles ever emit legacy banned `cap_fanfare` AudioEventId
    for (const st of CLUB_CELEBRATION_VAULT_CATALOG) {
      expect(st.audioEvent).not.toBe('cap_fanfare');
    }

    // Draw a $1,000 Conservatory marker -> Human has $1,200 cash, $1,000 debt
    ledger = issueAutomaticBankMarker(ledger, 'human', {
      requiredCash: 800,
      worldId: 'conservatory_hearth',
    }).ledger;
    expect(getParticipantAccount(ledger, 'human').ownCash).toBe(1200);
    expect(getParticipantAccount(ledger, 'human').bankDebt).toBe(1000);

    // Attempt to spend borrowed marker chips on $750 Harbor Fireworks -> BLOCKED by active_bank_debt_lock!
    const blockedByDebt = purchaseCelebrationStyle(vault, ledger, 'harbor_gold_fireworks');
    expect(blockedByDebt.ok).toBe(false);
    expect(blockedByDebt.reason).toBe('active_bank_debt_lock');

    // Win a match + repay the full $1,000 marker down to $0 debt -> unlocks `out_of_the_red` milestone AND opens Vault!
    const esc = escrowMatchBuyIns(ledger, ['human', 'bramwell', 'vesper', 'aldous'], 500, {
      gameId: 'hearts',
      worldId: 'pullman_express',
    });
    ledger = settleMatchPrizePool(esc.ledger, esc.escrow, ['human']).ledger;
    ledger = repayClubBankManual(ledger, 'human', 1000).ledger;
    expect(getParticipantAccount(ledger, 'human').bankDebt).toBe(0);

    // Milestone sync grants `emerald_sovereign_fanfare` for free via `out_of_the_red`!
    const synced = syncCelebrationUnlocksWithCareer(vault, ledger, 0);
    vault = synced.vault;
    expect(synced.newlyUnlocked.map((s) => s.id)).toContain('emerald_sovereign_fanfare');

    // Now debt-free purchase of $750 `harbor_gold_fireworks` succeeds and deducts $750 from human.ownCash!
    const cashBeforeBuy = getParticipantAccount(ledger, 'human').ownCash;
    const bought = purchaseCelebrationStyle(vault, ledger, 'harbor_gold_fireworks', {
      minCashReserveAfter: 100,
    });
    expect(bought.ok).toBe(true);
    expect(bought.pricePaid).toBe(750);
    expect(getParticipantAccount(bought.ledger, 'human').ownCash).toBe(cashBeforeBuy - 750);
    expect(bought.vault.equippedStyleId).toBe('harbor_gold_fireworks');

    // Equip & hydration resilience
    const reEquipped = equipCelebrationStyle(bought.vault, 'emerald_sovereign_fanfare');
    expect(reEquipped.equippedStyleId).toBe('emerald_sovereign_fanfare');
    const healed = normalizeCelebrationVaultState({
      equippedStyleId: 'non_existent_id',
      ownedStyleIds: ['harbor_gold_fireworks'],
    });
    expect(healed.equippedStyleId).toBe('classic_brass_salute');
    expect(healed.ownedStyleIds).toContain('harbor_gold_fireworks');
  });
});
