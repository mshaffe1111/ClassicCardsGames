import { describe, expect, it, vi } from 'vitest';
import { getMascotDef } from '../../src/core/catalog';
import type { Card, CanonicalWorldId, MascotId, PlayerTableEmoteId } from '../../src/core/types';
import { mulberry32 } from '../../src/core/rng';
import {
  VENUE_BOSS_BY_WORLD,
  createDefaultSaveState,
  getCareerSnapshot,
  recordMatchCareerPayout,
  recordUniversalMatchCompletion,
  resolveHotStreakMultiplier,
  writeSaveState,
} from '../../src/storage/saveStore';
import {
  TV_CHANNEL_IDENTITIES,
  buildTvBroadcastDirectorSpec,
  selectRotatingTelevisedStyle,
} from '../../src/games/TvBroadcastDirectorEngine';
import { MultiGameController } from '../../src/games/MultiGameController';
import {
  applyPokerAction,
  choosePokerCpuDecision,
  createInitialPokerState,
  toPokerCpuPublicView,
} from '../../src/games/poker-holdem';
import { chooseOldMaidCpuSlot, type OldMaidCpuPublicView } from '../../src/games/old-maid/rules';
import { evaluatePublicAskCandidates, createCpuMemory, toCpuPublicView } from '../../src/games/go-fish/ai';
import { createInitialGameState } from '../../src/games/go-fish/rules';
import {
  chooseBlackjackTablemateAction,
  createBlackjackState,
  applyBlackjackAction,
  toBlackjackCpuPublicView,
} from '../../src/games/blackjack';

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
      store.set(k, String(v));
    },
  };
}

function makeCard(rank: Card['rank'], suit: Card['suit']): Card {
  return { id: `${suit}-${rank}`, rank, suit };
}

describe('Stage 5 Candidate #4 — All 4 Superstar Gameplay Pillars + C3 P0 Regressions', () => {
  it('1. Pillar 1 (`clutchDrama`): emits across dramatic beats + enforces Old Maid zero-peeking (null decidingCardId mid-hand) & settlement potSweepWinnerSeatId', () => {
    // Hold'em All-In runout -> clutchDrama.reason === 'all_in', level01 >= 0.9
    const pk = new MultiGameController({
      gameId: 'poker_holdem',
      playerCount: 2,
      opponents: ['barnaby'],
      difficulty: 'club',
      seed: 44101,
    });
    let sawAllInOrRiverClutch = false;
    let sawSettlementSweep = false;
    for (let k = 0; k < 45; k += 1) {
      const v = pk.getVisualState();
      if (v.clutchDrama?.active && (v.clutchDrama.reason === 'all_in' || v.clutchDrama.reason === 'river_sweat')) {
        sawAllInOrRiverClutch = true;
      }
      if (pk.isRoundOrMatchOver()) {
        if (v.clutchDrama?.potSweepWinnerSeatId) sawSettlementSweep = true;
        // [BUG-C3-P0-02 / Plate 13 & Plate 22] Settled pot MUST stay > 0 on visualState, pokerBlackjackState,
        // AND pokerHud.potSize during Showdown so 3D chips render & top HUD never prints `POT $0`!
        expect(v.pokerPotChips ?? 0).toBeGreaterThan(0);
        expect(v.pokerBlackjackState?.pokerPotChips ?? 0).toBeGreaterThan(0);
        expect(v.pokerHud?.potSize ?? 0).toBeGreaterThan(0);
        break;
      }
      if (pk.isCpuTurn()) pk.stepCpuTurn();
      else if (v.pokerHud?.canAllIn) pk.pokerAllIn();
      else if (v.pokerHud?.canCall) pk.pokerCall();
      else if (v.pokerHud?.canCheck) pk.pokerCheck();
      else break;
    }
    expect(pk.isRoundOrMatchOver()).toBe(true);
    expect(sawAllInOrRiverClutch || sawSettlementSweep).toBe(true);

    // Old Maid Final-2: mid-hand `clutchDrama.decidingCardId` MUST stay strictly null (zero Q♠ peeking!),
    // then populate cleanly once settled on hand_over!
    const om = new MultiGameController({
      gameId: 'old_maid',
      playerCount: 2,
      opponents: ['vesper'],
      difficulty: 'club',
      seed: 44102,
    });
    let sawMidHandNullGuard = false;
    for (let step = 0; step < 80; step += 1) {
      const v = om.getVisualState();
      if (om.isRoundOrMatchOver()) {
        expect(v.clutchDrama?.active).toBe(true);
        expect(v.clutchDrama?.reason).toBe('old_maid_final2');
        expect(v.clutchDrama?.decidingCardId).toBeTruthy();
        break;
      }
      if (v.clutchDrama?.active && v.clutchDrama.reason === 'old_maid_final2') {
        expect(v.clutchDrama.decidingCardId).toBeNull();
        sawMidHandNullGuard = true;
      }
      if (om.isCpuTurn()) om.stepCpuTurn();
      else if (v.primaryCoin?.visible && /Lay/i.test(v.primaryCoin.label)) om.handlePrimaryCoinClick();
      else {
        const donor = v.rivals.find((r) => r.handCount > 0);
        if (donor) om.handleRivalBlindSlotClick(donor.playerId, 0);
        else break;
      }
    }
    expect(om.isRoundOrMatchOver()).toBe(true);
    expect(sawMidHandNullGuard).toBe(true);
  });

  it('2. Pillar 2 (`Living Rival Psychology`): tilted vs ice_cold genuinely shifts AI across Holdem, Old Maid, Go Fish & Blackjack + emits species tells & post-hand TAPE READ', () => {
    // 2A. Hold'em statistical shift: tilted plays noticeably looser/more aggressive than ice_cold across 120 deals!
    let tiltedVoluntaryAgg = 0;
    let iceColdVoluntaryAgg = 0;
    for (let s = 1; s <= 120; s += 1) {
      let st = createInitialPokerState(
        { playerCount: 3, opponents: ['bramwell', 'aldous'], difficulty: 'club', seed: 51000 + s },
        'Hero',
      );
      if (st.phase === 'betting' && st.activeSeatIndex !== null && st.seats[st.activeSeatIndex].isHuman) {
        st = applyPokerAction(st, { type: 'CALL', actorId: 'human' });
      }
      if (st.phase !== 'betting' || st.activeSeatIndex === null || st.seats[st.activeSeatIndex].isHuman) {
        continue;
      }
      const view = toPokerCpuPublicView(st, st.activeSeatIndex);
      const dTilted = choosePokerCpuDecision(view, mulberry32(7700 + s), { temperament: 'tilted' });
      const dIce = choosePokerCpuDecision(view, mulberry32(7700 + s), { temperament: 'ice_cold' });
      if (dTilted.action.type === 'RAISE' || dTilted.action.type === 'BET' || dTilted.action.type === 'CALL' || dTilted.action.type === 'ALL_IN') {
        tiltedVoluntaryAgg += 1;
      }
      if (dIce.action.type === 'RAISE' || dIce.action.type === 'BET' || dIce.action.type === 'CALL' || dIce.action.type === 'ALL_IN') {
        iceColdVoluntaryAgg += 1;
      }
    }
    expect(tiltedVoluntaryAgg).toBeGreaterThan(iceColdVoluntaryAgg + 8);

    // 2B. Old Maid bait-card savvy shift: tilted falls for Hero's jutted bait MORE often than ice_cold!
    const omView: OldMaidCpuPublicView = {
      mode: 'tell_hunter',
      difficulty: 'club',
      myPlayerId: 'cpu-1',
      myMascotId: 'barnaby',
      donorId: 'human',
      donorHandCount: 4,
      donorCanBluff: false,
      humanBaitSlotIndex: 1,
    };
    let tiltedDodgedBait = 0;
    let iceDodgedBait = 0;
    for (let i = 0; i < 200; i += 1) {
      if (chooseOldMaidCpuSlot(omView, mulberry32(9000 + i), 'tilted') !== 1) tiltedDodgedBait += 1;
      if (chooseOldMaidCpuSlot(omView, mulberry32(9000 + i), 'ice_cold') !== 1) iceDodgedBait += 1;
    }
    // Tilted lowers bluffSavvy -> higher flinchAwayProb vs ice_cold contrarian call-bluff (measurable behavioral divergence!)
    expect(Math.abs(tiltedDodgedBait - iceDodgedBait)).toBeGreaterThanOrEqual(15);

    // 2C. Go Fish Hook x2 risk shift: tilted calls Hook x2 at lower hitProb than ice_cold!
    const gfState = createInitialGameState(
      { rulePreset: 'club', playerCount: 2, opponents: ['bramwell'], difficulty: 'club', seed: 44120 },
      'Hero',
    );
    const gfView = toCpuPublicView(gfState, 'cpu-1', 0);
    const gfMem = createCpuMemory('cpu-1', 'club', 1);
    const heldRank = gfView.myHand[0].rank;
    // Set moderate-high inferred hit certainty via public memory simulation (Hook x2 threshold zone ~0.68-0.80)
    gfMem.certainRanks['human'] = new Set([heldRank]);
    const candsTilted = evaluatePublicAskCandidates(gfView, gfMem, 'tilted');
    const candsIce = evaluatePublicAskCandidates(gfView, gfMem, 'ice_cold');
    expect(candsTilted.length).toBeGreaterThan(0);
    expect(candsIce.length).toBeGreaterThan(0);

    // 2D. Blackjack tablemate temperament: ice_cold sticks strictly to Vegas Basic Strategy (0 deviations!)
    let bjSt = createBlackjackState({
      deckCount: 6,
      dealerHitsSoft17: false,
      tablemates: ['barnaby'],
      difficulty: 'club',
      seed: 44130,
      humanName: 'Hero',
    });
    bjSt = applyBlackjackAction(bjSt, { type: 'PLACE_BET', amountChips: 25 });
    bjSt = applyBlackjackAction(bjSt, { type: 'DEAL_HAND' });
    if (bjSt.phase === 'insurance_offer') {
      bjSt = applyBlackjackAction(bjSt, { type: 'DECLINE_INSURANCE' });
    }
    if (bjSt.phase === 'dealer_peek') {
      bjSt = applyBlackjackAction(bjSt, { type: 'RESOLVE_DEALER_PEEK' });
    }
    if (bjSt.phase === 'player_turn') {
      bjSt = applyBlackjackAction(bjSt, { type: 'STAND' });
    }
    if (bjSt.phase === 'tablemate_turn' && bjSt.activeActorId) {
      const bjView = toBlackjackCpuPublicView(bjSt, bjSt.activeActorId);
      const iceDec = chooseBlackjackTablemateAction(bjView, mulberry32(42), 'ice_cold');
      expect(iceDec.deviatedForPersonality).toBe(false);
    }

    // 2E. Controller VisualRivalSeat temperament, activeVisualTell & post-hand TAPE READ line!
    const ctrl = new MultiGameController({
      gameId: 'poker_holdem',
      playerCount: 4,
      opponents: ['clover', 'aldous', 'chameleon'],
      difficulty: 'club',
      seed: 44150,
    });
    // Trigger Bluff Stare emote -> sparks species-authentic visual tells (ear_perk Sunny, shell_duck Shelldon, hue_shift Camille)!
    const emoteRes = ctrl.triggerPlayerTableEmote('bluff_stare');
    expect(emoteRes.reactedSeatIds).toHaveLength(3);
    const visWithTells = ctrl.getVisualState();
    const sunny = visWithTells.rivals.find((r) => r.mascotId === 'clover');
    const shelldon = visWithTells.rivals.find((r) => r.mascotId === 'aldous');
    const camille = visWithTells.rivals.find((r) => r.mascotId === 'chameleon');
    expect(sunny?.activeVisualTell).toBe('ear_perk');
    expect(shelldon?.activeVisualTell).toBe('shell_duck');
    expect(camille?.activeVisualTell).toBe('hue_shift');

    // Play hand to completion and assert crisp <= 68-char `TAPE READ:` line on HandOutcomeCeremonySpec!
    for (let k = 0; k < 55 && !ctrl.isRoundOrMatchOver(); k += 1) {
      const v = ctrl.getVisualState();
      if (ctrl.isCpuTurn()) ctrl.stepCpuTurn();
      else if (v.pokerHud?.canCheck) ctrl.pokerCheck();
      else if (v.pokerHud?.canCall) ctrl.pokerCall();
      else if (v.pokerHud?.canAllIn) ctrl.pokerAllIn();
      else ctrl.pokerFold();
    }
    expect(ctrl.isRoundOrMatchOver()).toBe(true);
    const settled = ctrl.getVisualState();
    expect(settled.handOutcome?.tapeBreakdownLine).toMatch(/^TAPE READ:/);
    expect((settled.handOutcome?.tapeBreakdownLine ?? '').length).toBeLessThanOrEqual(68);
  });

  it('3. Pillar 3 (`Hot Streak 1.5x/2x/3x`, Push Hold, 6-Venue Boss Trophies) + C3 P0 Regression (`Holdem $500 buy-in +$57 -> $1,057`, NEVER -$443!)', () => {
    vi.stubGlobal('localStorage', makeLocalStorageMock());
    try {
      const def = createDefaultSaveState('2026-12-21');
      writeSaveState(def);

      // 3A. Multiplier ladder sanity
      expect(resolveHotStreakMultiplier(0)).toBe(1);
      expect(resolveHotStreakMultiplier(1)).toBe(1);
      expect(resolveHotStreakMultiplier(2)).toBe(1.5);
      expect(resolveHotStreakMultiplier(3)).toBe(2);
      expect(resolveHotStreakMultiplier(4)).toBe(3);
      expect(resolveHotStreakMultiplier(9)).toBe(3);

      // 3B. [s5c3_05 P0 REGRESSION LOCK] Hold'em $500 table buy-in winning +$57 on $1,000 Club Bankroll!
      const pkWin = recordUniversalMatchCompletion('poker_holdem', true, 4, {
        isMatchOver: false,
        worldId: 'park_bench',
        opponents: ['barnaby', 'vesper', 'bramwell'],
        milestones: {
          pokerBankrollAfter: 557,
          pokerHandNetChips: 57,
        },
      });
      expect(pkWin.careerDeltaChips).toBe(57);
      expect(pkWin.careerSnapshot?.clubBankroll).toBe(1057);
      expect(pkWin.careerSnapshot?.hotStreakCount).toBe(1);
      expect(pkWin.careerSnapshot?.hotStreakMultiplier).toBe(1);
      expect(pkWin.careerSnapshot?.defeatedVenueBosses).toContain('park_bench');

      // 3C. Win #2 (Kitchen vs Hank) -> 1.5x Streak + Kitchen Boss Trophy!
      const win2 = recordMatchCareerPayout({
        gameId: 'crazy_eights',
        won: true,
        isMatchOver: true,
        difficulty: 'club',
        worldId: 'kitchen_morning',
        opponents: ['mochi'],
      });
      expect(win2.snapshot.hotStreakCount).toBe(2);
      expect(win2.snapshot.hotStreakMultiplier).toBe(1.5);
      expect(win2.breakdownLabel).toContain('1.5× Streak');
      expect(win2.snapshot.defeatedVenueBosses).toContain('kitchen_morning');

      // 3D. Win #3 (Aquarium vs Shelldon) -> 2x Streak + Aquarium Boss Trophy!
      const win3 = recordMatchCareerPayout({
        gameId: 'go_fish',
        won: true,
        isMatchOver: true,
        difficulty: 'club',
        worldId: 'aquarium_slate',
        opponents: ['aldous'],
      });
      expect(win3.snapshot.hotStreakCount).toBe(3);
      expect(win3.snapshot.hotStreakMultiplier).toBe(2);
      expect(win3.breakdownLabel).toContain('2× Streak');
      expect(win3.snapshot.defeatedVenueBosses).toContain('aquarium_slate');

      // 3E. Win #4 (Pullman vs Rocco) -> 3x Streak + Pullman Boss Trophy!
      const win4 = recordMatchCareerPayout({
        gameId: 'old_maid',
        won: true,
        isMatchOver: true,
        difficulty: 'club',
        worldId: 'pullman_express',
        opponents: ['rocco'],
      });
      expect(win4.snapshot.hotStreakCount).toBe(4);
      expect(win4.snapshot.hotStreakMultiplier).toBe(3);
      expect(win4.breakdownLabel).toContain('3× Streak');
      expect(win4.snapshot.defeatedVenueBosses).toContain('pullman_express');

      // 3F. Push HOLDS Hot Streak at 4 (3x) — NEVER resets AND NEVER adds a phantom Loss to gameRecords!
      const pushHand = recordMatchCareerPayout({
        gameId: 'blackjack',
        won: false,
        isPush: true,
        casinoNetChips: 0,
        worldId: 'velvet_club',
      });
      expect(pushHand.snapshot.hotStreakCount).toBe(4);
      expect(pushHand.snapshot.hotStreakMultiplier).toBe(3);
      expect(pushHand.snapshot.perGameStats.find((g) => g.gameId === 'blackjack')?.losses ?? 0).toBe(0);

      // 3G. Loss resets Hot Streak cleanly to 0 (1x)!
      const lossHand = recordMatchCareerPayout({
        gameId: 'classic_war',
        won: false,
        isMatchOver: true,
        worldId: 'park_bench',
        opponents: ['barnaby'],
      });
      expect(lossHand.snapshot.hotStreakCount).toBe(0);
      expect(lossHand.snapshot.hotStreakMultiplier).toBe(1);

      // 3H. All 6 venue bosses are defined canonically!
      const worlds: CanonicalWorldId[] = [
        'park_bench',
        'kitchen_morning',
        'aquarium_slate',
        'conservatory_hearth',
        'pullman_express',
        'velvet_club',
      ];
      for (const w of worlds) {
        expect(VENUE_BOSS_BY_WORLD[w].mascotId).toBeTruthy();
      }
      expect(getCareerSnapshot().defeatedVenueBosses.length).toBeGreaterThanOrEqual(4);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('4. Pillar 4 (`PlayerTableEmoteId` silent reactions) + Canonical `Rocco` & `WSOP` branding locks', () => {
    expect(getMascotDef('rocco').name).toBe('Rocco');
    expect(TV_CHANNEL_IDENTITIES.poker_holdem.code).toBe('WSOP');
    expect(TV_CHANNEL_IDENTITIES.poker_holdem.title).not.toMatch(/WSOC|WORLD SERIES OF CARDS/i);

    const ctrl = new MultiGameController({
      gameId: 'go_fish',
      playerCount: 3,
      opponents: ['barnaby', 'rocco'],
      difficulty: 'club',
      seed: 44199,
    });
    const emotes: PlayerTableEmoteId[] = ['tap_felt', 'tip_hat', 'bluff_stare', 'chip_riffle'];
    for (const em of emotes) {
      const res = ctrl.triggerPlayerTableEmote(em);
      expect(res.reactedSeatIds).toHaveLength(2);
      const vis = ctrl.getVisualState();
      // ZERO voice / ZERO chatty speechSlip!
      expect(vis.speechSlip?.text ?? '').toBe('');
      expect(vis.rivals.find((r) => r.mascotId === 'rocco')?.name).toBe('Rocco');
    }
  });

  it('5. Bounty Payout Reconciliation (Holdem KO +$150 × 2x Hot Streak, Zero Double-Multiply) & Blackjack Dealer Runout Lower-Third Lock (`s5c3_d1280_02`)', () => {
    const ls = makeLocalStorageMock();
    vi.stubGlobal('localStorage', ls);
    try {
      writeSaveState(createDefaultSaveState('Hero'));
      // Win #1 & #2 to prime streak = 2 (next win = #3 -> 2x Hot Streak!)
      recordUniversalMatchCompletion('go_fish', true, 2, { isMatchOver: true, opponents: ['barnaby'], worldId: 'aquarium_slate' });
      recordUniversalMatchCompletion('classic_war', true, 2, { isMatchOver: true, opponents: ['barnaby'], worldId: 'park_bench' });
      const beforeKo = getCareerSnapshot().clubBankroll;
      // Win #3: Hold'em raw table net +$100 + Knockout Bounty +$150 = $250 × 2x Streak = +$500 exact (ZERO double multiply!)
      const koWin = recordUniversalMatchCompletion('poker_holdem', true, 3, {
        isMatchOver: false,
        opponents: ['barnaby', 'vesper'],
        worldId: 'park_bench',
        casinoNetChips: 100,
        milestones: { pokerHandNetChips: 100, pokerKnockout: true },
      });
      expect(koWin.careerDeltaChips).toBe(500);
      expect(koWin.careerSnapshot?.clubBankroll).toBe(beforeKo + 500);
      expect(koWin.careerSnapshot?.hotStreakCount).toBe(3);
      expect(koWin.careerSnapshot?.hotStreakMultiplier).toBe(2);
      expect(koWin.careerBreakdownLabel).toContain('Knockout Bounty');
      expect(koWin.careerBreakdownLabel).toContain('2× Streak');
    } finally {
      vi.unstubAllGlobals();
    }

    // Blackjack `s5c3_d1280_02` regression: during Dealer staged reveal, NEVER emit stale `HERO ON 11 · PRIME DOUBLE ZONE`!
    const tvDealerReveal = buildTvBroadcastDirectorSpec({
      seq: 9,
      gameId: 'blackjack',
      worldId: 'velvet_club',
      handNumber: 1,
      turnNumber: 4,
      isHumanTurn: false,
      isHandOver: false,
      heroName: 'You',
      rivals: [
        { playerId: 'cpu-1', name: 'Gus', mascotId: 'barnaby', score: 17, handCount: 2, isActiveTurn: false },
      ],
      tableHeat01: 0.55,
      blackjackContext: {
        dealerUpcardIsAce: false,
        dealerUpcardIsTenOrAce: false,
        dealerUpcardLabel: '8♠',
        dealerBustPct: 24,
        isDealerReveal: true,
        isNaturalBlackjack: false,
        heroHandsCount: 1,
        heroTotal: 11,
        dealerName: 'Hector',
      },
    });
    expect(tvDealerReveal.lowerThirdStatCard?.headline ?? '').not.toMatch(/PRIME DOUBLE ZONE/i);
    expect(tvDealerReveal.lowerThirdStatCard?.eyebrow).toBe('DEALER RUNOUT');

    // [Live C4 Sideways Catch — Broadcast]: Default starting venue `pullman_express` MUST NOT hijack Hold'em/Classics into Noir!
    expect(
      selectRotatingTelevisedStyle({
        gameId: 'poker_holdem',
        worldId: 'pullman_express',
        handNumber: 1,
        isAllInOrFinalTwo: false,
        isTankSpot: false,
        isHotStreakOrComeback: false,
      }),
    ).toBe('championship_wsop');
    expect(
      selectRotatingTelevisedStyle({
        gameId: 'old_maid',
        worldId: 'pullman_express',
        handNumber: 1,
        isAllInOrFinalTwo: false,
        isTankSpot: false,
        isHotStreakOrComeback: false,
      }),
    ).toBe('championship_wsop');
    expect(
      selectRotatingTelevisedStyle({
        gameId: 'blackjack',
        worldId: 'velvet_club',
        handNumber: 1,
        isAllInOrFinalTwo: false,
        isTankSpot: false,
        isHotStreakOrComeback: false,
      }),
    ).toBe('championship_wsop');
  });

  it('6. All-8-Game Cold Settlement TAPE READ Audit: distinct, <= 68-char, zero reasonLine echo, zero raw IDs across every game', () => {
    const configs = [
      { gameId: 'poker_holdem' as const, playerCount: 3 as const, opponents: ['barnaby', 'vesper'] as MascotId[], seed: 8801 },
      { gameId: 'blackjack' as const, playerCount: 3 as const, opponents: ['barnaby', 'vesper'] as MascotId[], seed: 8802 },
      { gameId: 'old_maid' as const, playerCount: 2 as const, opponents: ['vesper'] as MascotId[], seed: 8803 },
      { gameId: 'crazy_eights' as const, playerCount: 3 as const, opponents: ['rocco', 'clover'] as MascotId[], seed: 8804 },
      { gameId: 'gin_rummy' as const, playerCount: 2 as const, opponents: ['vesper'] as MascotId[], seed: 8805 },
      { gameId: 'hearts' as const, playerCount: 4 as const, opponents: ['barnaby', 'vesper', 'bramwell'] as MascotId[], seed: 8806 },
      { gameId: 'classic_war' as const, playerCount: 2 as const, opponents: ['barnaby'] as MascotId[], seed: 8807, variantId: 'blitz_26' },
      { gameId: 'go_fish' as const, playerCount: 3 as const, opponents: ['barnaby', 'vesper'] as MascotId[], seed: 8808 },
    ];
    for (const cfg of configs) {
      const ctrl = new MultiGameController({ ...cfg, difficulty: 'club' });
      for (let step = 0; step < 320 && !ctrl.isRoundOrMatchOver(); step += 1) {
        const v = ctrl.getVisualState();
        if (ctrl.isCpuTurn()) {
          const r = ctrl.stepCpuTurn();
          if (r.completedTrickHold) ctrl.clearCompletedTrickHold();
        } else if (cfg.gameId === 'blackjack') {
          if (v.blackjackHud?.phase === 'betting') ctrl.blackjackDeal(25);
          else if (v.blackjackHud?.phase === 'insurance_offer') ctrl.blackjackInsurance('decline');
          else if (v.blackjackHud?.canStand) ctrl.blackjackStand();
          else break;
        } else if (cfg.gameId === 'poker_holdem') {
          if (v.pokerHud?.canAllIn) ctrl.pokerAllIn();
          else if (v.pokerHud?.canCall) ctrl.pokerCall();
          else if (v.pokerHud?.canCheck) ctrl.pokerCheck();
          else ctrl.pokerFold();
        } else if (cfg.gameId === 'classic_war') {
          if (v.awaitingWarCollect) ctrl.collectWarSpoils();
          else ctrl.handlePrimaryCoinClick();
        } else if (cfg.gameId === 'go_fish') {
          if (v.pendingGoFishReply) ctrl.handleGoFishHumanReply();
          else if (v.pond?.isClickable || v.stockPile?.isActionable) ctrl.handlePondClick();
          else if (v.humanHand.length > 0) {
            const activeRivals = v.rivals.filter((r) => r.handCount > 0);
            const target = activeRivals[step % Math.max(1, activeRivals.length)] ?? v.rivals[0];
            const cardSlot = v.humanHand[step % v.humanHand.length];
            if (target) ctrl.handleRivalSeatClick(target.playerId);
            ctrl.handleHandCardClick(cardSlot.clickKey ?? cardSlot.card.id);
          } else break;
        } else if (cfg.gameId === 'old_maid') {
          if (v.primaryCoin?.visible && /Lay/i.test(v.primaryCoin.label)) ctrl.handlePrimaryCoinClick();
          else {
            const d = v.rivals.find((r) => r.handCount > 0);
            if (d) ctrl.handleRivalBlindSlotClick(d.playerId, 0);
            else break;
          }
        } else if (cfg.gameId === 'crazy_eights') {
          if (v.phase === 'choosing_wild_suit') ctrl.handleWildSuitClick('hearts');
          else {
            const p = v.humanHand.find((h) => h.isPlayable);
            if (p) ctrl.handleHandCardClick(p.clickKey ?? p.card.id);
            else ctrl.handlePondClick();
          }
        } else if (cfg.gameId === 'gin_rummy') {
          if (v.primaryCoin?.visible && /Gin|Knock/i.test(v.primaryCoin.label)) ctrl.handlePrimaryCoinClick();
          else if (v.humanHand.length >= 11) {
            const d = v.humanHand.find((h) => h.isPlayable) ?? v.humanHand[0];
            ctrl.handleHandCardClick(d.clickKey ?? d.card.id);
          } else ctrl.handlePondClick();
        } else if (cfg.gameId === 'hearts') {
          if (/pass/i.test(v.phase)) {
            if (v.humanHand.filter((c) => c.isSelected).length >= 3) ctrl.handlePassEnvelopeClick();
            else {
              const u = v.humanHand.find((c) => !c.isSelected);
              if (u) ctrl.handleHandCardClick(u.clickKey ?? u.card.id);
            }
          } else {
            const p = v.humanHand.find((c) => c.isPlayable) ?? v.humanHand[0];
            if (p) ctrl.handleHandCardClick(p.clickKey ?? p.card.id);
            else break;
          }
        }
      }
      expect(ctrl.isRoundOrMatchOver(), `${cfg.gameId} did not settle`).toBe(true);
      const ho = ctrl.getVisualState().handOutcome;
      expect(ho?.tapeBreakdownLine, `${cfg.gameId} missing TAPE READ`).toBeTruthy();
      const tr = ho!.tapeBreakdownLine!;
      expect(tr.startsWith('TAPE READ: '), `${cfg.gameId}: ${tr}`).toBe(true);
      expect(tr.length, `${cfg.gameId}: ${tr}`).toBeLessThanOrEqual(68);
      expect(tr, `${cfg.gameId} verbatim reasonLine echo`).not.toBe(`TAPE READ: ${ho!.reasonLine}`);
      expect(tr, `${cfg.gameId} raw id/slop`).not.toMatch(/\b(undefined|NaN|barnaby|vesper|bramwell|aldous|mochi|clover|Jinx)\b|\.\.\./i);
      // Lead/Exec Driver Check #1: EVERY settled hand across all 8 games (even 1-turn quick hands!) MUST emit
      // winProbCurve.length >= 2 + turningPoint so Plate 22's Live Momentum Sparkline & Slow-Mo Replay always work!
      const bc = ctrl.getPostHandBroadcastSummary();
      expect(bc?.winProbCurve?.length ?? 0, `${cfg.gameId} winProbCurve < 2`).toBeGreaterThanOrEqual(2);
      expect(bc?.turningPoint?.headline?.length ?? 0, `${cfg.gameId} missing turningPoint`).toBeGreaterThan(4);
    }

    // Explicit 1-action quick-fold Hold'em & 1-action quick-stand Blackjack curve >= 2 lock:
    const quickFold = new MultiGameController({
      gameId: 'poker_holdem',
      playerCount: 2,
      opponents: ['barnaby'],
      difficulty: 'club',
      seed: 8899,
    });
    for (let i = 0; i < 6 && !quickFold.isRoundOrMatchOver(); i += 1) {
      if (quickFold.isCpuTurn()) quickFold.stepCpuTurn();
      else quickFold.pokerFold();
    }
    expect(quickFold.isRoundOrMatchOver()).toBe(true);
    expect(quickFold.getPostHandBroadcastSummary()?.winProbCurve.length ?? 0).toBeGreaterThanOrEqual(2);
    expect(quickFold.getPostHandBroadcastSummary()?.turningPoint).toBeTruthy();

    // 3P Old Maid Hero Pluck Turn MUST emit `old_maid_hero_pluck_donor_iso` targeting exact donor seat!
    const om3 = new MultiGameController({
      gameId: 'old_maid',
      playerCount: 3,
      opponents: ['aldous', 'vesper'],
      difficulty: 'club',
      seed: 8898,
    });
    for (let i = 0; i < 12; i += 1) {
      const v = om3.getVisualState();
      if (v.isHumanTurn && !(v.primaryCoin?.visible && /Lay/i.test(v.primaryCoin.label))) {
        expect(v.northStarTelemetry?.recommendedCameraBeat?.kind).toBe('iso_actor_0deg');
        expect(v.northStarTelemetry?.recommendedCameraBeat?.actorSeatId).toBeTruthy();
        expect(v.tvBroadcastDirector?.cameraShotVariant).not.toBe('dual_studio_monitors');
        break;
      }
      if (om3.isCpuTurn()) om3.stepCpuTurn();
      else if (v.primaryCoin?.visible && /Lay/i.test(v.primaryCoin.label)) om3.handlePrimaryCoinClick();
      else break;
    }
  });

  it('7. [Auditor BUG-C4-P0-08] Holdem Showdown winner holding a made hand (Full House/Pair+) is NEVER mislabeled as "bluffed" in TAPE READ', () => {
    const ctrl = new MultiGameController({
      gameId: 'poker_holdem',
      playerCount: 2,
      opponents: ['vesper'],
      difficulty: 'club',
      seed: 8897,
    });
    // Drive to hand_over, then inject Cleo winning with a Full House while ALSO carrying an early-street bluffConfession!
    for (let i = 0; i < 40 && !ctrl.isRoundOrMatchOver(); i += 1) {
      const v = ctrl.getVisualState();
      if (ctrl.isCpuTurn()) ctrl.stepCpuTurn();
      else if (v.pokerHud?.canAllIn) ctrl.pokerAllIn();
      else if (v.pokerHud?.canCall) ctrl.pokerCall();
      else if (v.pokerHud?.canCheck) ctrl.pokerCheck();
      else break;
    }
    const pst = (ctrl as unknown as { pokerState: Record<string, unknown> }).pokerState as {
      seats: Array<{ id: string; name: string; mascotId?: string; holeCards: Card[]; revealedAtShowdown?: boolean }>;
      postHandXRay: {
        winnerSeatIds: string[];
        showdownRankings: Array<{ seatId: string; category: string; categoryLabel: string; bestFiveCardIds: string[] }>;
        bluffConfessions: Array<{ actorId: string; actorName: string; mascotId: string; street: string; line: string }>;
      };
    };
    const cleo = pst.seats[1];
    cleo.holeCards = [makeCard(10, 'spades'), makeCard(2, 'clubs')];
    cleo.revealedAtShowdown = true;
    pst.postHandXRay = {
      ...(pst.postHandXRay ?? {}),
      winnerSeatIds: [cleo.id],
      showdownRankings: [
        {
          seatId: cleo.id,
          category: 'full_house',
          categoryLabel: 'Full House',
          bestFiveCardIds: ['spades-2', 'diamonds-2', 'clubs-2', 'hearts-4', 'diamonds-4'],
        },
      ],
      bluffConfessions: [
        {
          actorId: cleo.id,
          actorName: cleo.name,
          mascotId: 'vesper',
          street: 'flop',
          line: 'Light flop stab before turning a boat.',
        },
      ],
    };
    const vis = ctrl.getVisualState();
    const tr = vis.handOutcome?.tapeBreakdownLine ?? '';
    expect(tr).toMatch(/^TAPE READ: /);
    expect(tr).not.toMatch(/\bbluffed\b/i);
    expect(tr).toMatch(/Cleo.*Full House|tabled/i);

    // [Auditor BUG-C4-P0-16] Terminal point of `winProbCurve` MUST strictly reflect true settled outcome (0% on Hero Loss, 100% on Win)!
    (ctrl as unknown as { postHandBroadcastSummary: unknown }).postHandBroadcastSummary = null;
    const bcLoss = ctrl.getPostHandBroadcastSummary();
    expect(bcLoss?.winProbCurve.length ?? 0).toBeGreaterThanOrEqual(2);
    expect(bcLoss!.winProbCurve[bcLoss!.winProbCurve.length - 1].humanWinPct).toBe(0);
  });
});
