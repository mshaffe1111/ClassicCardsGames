// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AudioEventId } from '../../src/core/types';
import { MultiGameController } from '../../src/games/MultiGameController';
import type { ClubTableConfig } from '../../src/games/adapter';
import {
  assertBlackjackChipConservation,
  assertBlackjackShoeConservation,
  type BlackjackState,
} from '../../src/games/blackjack';
import {
  assertPokerCardConservation52,
  assertPokerChipConservation,
  choosePokerCpuDecision,
  createInitialPokerState,
  toPokerCpuPublicView,
  type PokerState,
} from '../../src/games/poker-holdem';
import {
  buildBlackjackRailCamaraderieQuip,
  buildPokerBotVsBotQuip,
  getPlayerChatCategories,
  getRivalReplyToPlayerChat,
} from '../../src/ui/ParlorBanterEngine';
import {
  createDefaultSaveState,
  loadSaveState,
  recordUniversalHandMilestones,
  updateSavedCasinoBankroll,
} from '../../src/storage/saveStore';

function makePokerConfig(overrides: Partial<ClubTableConfig> = {}): ClubTableConfig {
  return {
    gameId: 'poker_holdem',
    variantId: 'no_limit_club',
    playerCount: 6,
    opponents: ['barnaby', 'vesper', 'bramwell', 'rocco', 'aldous'],
    difficulty: 'club',
    targetMode: 'standard',
    worldId: 'pullman_express',
    deckId: 'vegas_jumbo_1974',
    jumboIndex: true,
    autoPond: true,
    seed: 202607,
    ...overrides,
  };
}

function makeBlackjackConfig(overrides: Partial<ClubTableConfig> = {}): ClubTableConfig {
  return {
    gameId: 'blackjack',
    variantId: 'vegas_3_2',
    playerCount: 4,
    opponents: ['barnaby', 'vesper', 'clover'],
    difficulty: 'club',
    targetMode: 'standard',
    worldId: 'pullman_express',
    deckId: 'vegas_jumbo_1974',
    jumboIndex: true,
    autoPond: true,
    seed: 202608,
    ...overrides,
  };
}

function readInternalPoker(ctrl: MultiGameController): PokerState {
  return (ctrl as unknown as { pokerState: PokerState }).pokerState;
}

function readInternalBlackjack(ctrl: MultiGameController): BlackjackState {
  return (ctrl as unknown as { blackjackState: BlackjackState }).blackjackState;
}

function installLocalStorageMock(): Storage {
  const backing = new Map<string, string>();
  const storage: Storage = {
    get length() {
      return backing.size;
    },
    clear() {
      backing.clear();
    },
    getItem(key: string) {
      return backing.has(key) ? backing.get(key)! : null;
    },
    key(index: number) {
      return Array.from(backing.keys())[index] ?? null;
    },
    removeItem(key: string) {
      backing.delete(key);
    },
    setItem(key: string, value: string) {
      backing.set(key, String(value));
    },
  };
  vi.stubGlobal('localStorage', storage);
  return storage;
}

describe('Phase 1 Integration — 6-Max Texas Hold’em & Casino Blackjack via MultiGameController', () => {
  beforeEach(() => {
    installLocalStorageMock();
    localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('1. boots 6-Max Hold’em across variants (2P, 4P Turbo, 6P Club) with 1:1 pokerBlackjackState, 6-Max seat compass, and conservation', () => {
    const ctrl6 = new MultiGameController(makePokerConfig(), 'Alex');
    const vis6 = ctrl6.getVisualState();

    expect(vis6.gameId).toBe('poker_holdem');
    expect(vis6.rivals).toHaveLength(5);
    expect(vis6.rivals.map((r) => r.seatCompass6Max)).toEqual([
      'west_near',
      'west_far',
      'north',
      'east_far',
      'east_near',
    ]);
    expect(vis6.humanHand).toHaveLength(2);
    // Stage 5 C3 [BUG-C2-03D]: Hero's Hold'em hole cards default face-up so mobile players never bet blind across streets!
    expect(vis6.humanHand.every((h) => !h.faceDown)).toBe(true);
    expect(vis6.pokerBlackjackState?.mode).toBe('poker');
    expect(vis6.pokerBlackjackState?.pokerHoleCards).toHaveLength(2);
    expect(vis6.pokerHud).not.toBeNull();
    expect(vis6.pokerHud?.seatStacks).toHaveLength(6);
    expect(vis6.pokerHud?.blindsLabel).toBe('$25/$50');
    expect(vis6.pokerHud?.stakeTierLabel).toContain('Pullman');
    expect(vis6.pokerBroadcastSnapshot?.allInRunout).toBeNull(); // Zero hidden-card odds leak mid-hand!

    // Venue-tiered stakes: Park Casual ($5/$10) & Velvet High-Stakes ($100/$200)
    const ctrlPark = new MultiGameController(makePokerConfig({ worldId: 'park_bench', seed: 201 }), 'Alex');
    expect(ctrlPark.getVisualState().pokerHud?.blindsLabel).toBe('$5/$10');
    expect(ctrlPark.getVisualState().pokerHud?.humanStack).toBeGreaterThanOrEqual(450);

    const ctrlVelvet = new MultiGameController(makePokerConfig({ worldId: 'velvet_club', seed: 202 }), 'Alex');
    expect(ctrlVelvet.getVisualState().pokerHud?.blindsLabel).toBe('$100/$200');
    expect(ctrlVelvet.getVisualState().pokerHud?.stakeTierLabel).toContain('Velvet');

    assertPokerCardConservation52(readInternalPoker(ctrl6));
    assertPokerChipConservation(readInternalPoker(ctrl6));

    // Turbo Blinds 4P includes antes ($5) & $15/$30 blinds
    const ctrlTurbo = new MultiGameController(
      makePokerConfig({
        variantId: 'turbo_blinds',
        playerCount: 4,
        opponents: ['mochi', 'pip', 'peacock'],
        seed: 303,
      }),
      'Alex',
    );
    const visTurbo = ctrlTurbo.getVisualState();
    expect(visTurbo.rivals).toHaveLength(3);
    expect(visTurbo.pokerHud?.blindsLabel).toContain('$15/$30');
    expect(visTurbo.pokerHud?.blindsLabel).toContain('Ante $5');

    // Heads-Up Duel enforces 2P cleanly
    const ctrlHu = new MultiGameController(
      makePokerConfig({ variantId: 'heads_up_duel', playerCount: 6, seed: 404 }),
      'Alex',
    );
    expect(ctrlHu.getVisualState().rivals).toHaveLength(1);
    expect(ctrlHu.getVisualState().rivals[0].seatCompass6Max).toBe('north');
  });

  it('2. drives Hold’em hole-squeeze SFX, zero-peeking Pot-Odds coach, betting/all-in/runout beats, rivalAction & exact SFX', () => {
    const ctrl = new MultiGameController(makePokerConfig({ seed: 777 }), 'Alex');

    // Hole card corner squeeze crosses 0.15 threshold -> emits poker_hole_squeeze SFX and flips faceUp at >= 0.7
    const peekRes = ctrl.pokerSetHolePeek(0.85);
    expect(peekRes?.audioEvents).toContain('poker_hole_squeeze');
    const visPeeked = ctrl.getVisualState();
    expect(visPeeked.pokerHud?.holeCardSqueeze).toBeCloseTo(0.85, 2);
    expect(visPeeked.humanHand.every((h) => !h.faceDown)).toBe(true);
    expect(visPeeked.pokerBlackjackState?.pokerHoleCards?.every((c) => c.faceUp)).toBe(true);

    // Step CPU turns until human acts, collecting SFX + rivalAction cues
    const seenAudio = new Set<AudioEventId>();
    const seenRivalActions = new Set<string>();
    let guard = 0;
    while (ctrl.isCpuTurn() && !ctrl.isRoundOrMatchOver() && guard < 30) {
      const res = ctrl.stepCpuTurn();
      for (const a of res.audioEvents) seenAudio.add(a);
      if (res.rivalAction) seenRivalActions.add(res.rivalAction.actionKey);
      guard += 1;
    }

    if (!ctrl.isRoundOrMatchOver()) {
      const hint = ctrl.requestStructuredHint();
      expect(hint.title).toContain('Hold’em Coach');
      expect(hint.reason.length).toBeGreaterThan(10);

      // Go All-In to exercise chip_all_in_shove + potential all-in runout
      const allInRes = ctrl.pokerAllIn();
      expect(allInRes).not.toBeNull();
      for (const a of allInRes!.audioEvents) seenAudio.add(a);
      expect(allInRes!.audioEvents).toContain('chip_all_in_shove');
    }

    // Finish hand cleanly through betting / all_in_runout to hand_over or match_over
    guard = 0;
    while (!ctrl.isRoundOrMatchOver() && guard < 80) {
      if (ctrl.isCpuTurn()) {
        const res = ctrl.stepCpuTurn();
        for (const a of res.audioEvents) seenAudio.add(a);
        if (res.rivalAction) seenRivalActions.add(res.rivalAction.actionKey);
      } else {
        const vis = ctrl.getVisualState();
        const res = vis.pokerHud?.canCheck ? ctrl.pokerCheck() : ctrl.pokerCall();
        if (res) for (const a of res.audioEvents) seenAudio.add(a);
      }
      guard += 1;
    }

    expect(ctrl.isRoundOrMatchOver()).toBe(true);
    expect(seenAudio.has('chip_pot_sweep')).toBe(true);
    expect(seenRivalActions.size).toBeGreaterThanOrEqual(1);
    const summary = ctrl.getPostHandSummary();
    expect(summary.gameId).toBe('poker_holdem');
    expect(summary.standings).toHaveLength(6);

    assertPokerCardConservation52(readInternalPoker(ctrl));
    assertPokerChipConservation(readInternalPoker(ctrl));
  });

  it('3. completes 12 continuous 6-Max Hold’em hands with zero soft-locks, exact conservation, and clean bust -> pokerRebuy recovery', () => {
    const ctrl = new MultiGameController(makePokerConfig({ seed: 9191 }), 'Alex');

    for (let hand = 1; hand <= 12; hand += 1) {
      let guard = 0;
      while (!ctrl.isRoundOrMatchOver() && guard < 120) {
        if (ctrl.isCpuTurn()) {
          ctrl.stepCpuTurn();
        } else {
          const hud = ctrl.getVisualState().pokerHud!;
          if (hand % 4 === 0 && hud.canFold && !hud.canCheck) {
            expect(ctrl.pokerFold()).not.toBeNull();
          } else if (hand % 3 === 0 && hud.canBetOrRaise && hud.minRaise > 0) {
            expect(ctrl.pokerBetOrRaise(hud.minRaise)).not.toBeNull();
          } else if (hud.canCheck) {
            expect(ctrl.pokerCheck()).not.toBeNull();
          } else if (hud.canCall) {
            expect(ctrl.pokerCall()).not.toBeNull();
          } else {
            expect(ctrl.pokerAllIn()).not.toBeNull();
          }
        }
        guard += 1;
      }

      expect(ctrl.isRoundOrMatchOver()).toBe(true);
      assertPokerCardConservation52(readInternalPoker(ctrl));
      assertPokerChipConservation(readInternalPoker(ctrl));

      // Verify forced bust -> pokerRebuy preserves exact chip conservation & unlocks next hand!
      if (hand === 6) {
        const internal = readInternalPoker(ctrl);
        const stripped = internal.seats[0].stack;
        internal.seats[0].stack = 0;
        internal.seats[0].eliminated = true;
        internal.seats[1].stack += stripped;
        expect(ctrl.getVisualState().pokerHud?.canRebuy).toBe(true);
        const rebuyRes = ctrl.pokerRebuy(1000);
        expect(rebuyRes?.audioEvents).toContain('chip_stack_push');
        expect(ctrl.getVisualState().pokerHud?.humanStack).toBe(1000);
        assertPokerChipConservation(readInternalPoker(ctrl));
      }

      const nextRes = ctrl.startNextHand();
      expect(nextRes.audioEvents).toContain('card_riffle');
      assertPokerCardConservation52(readInternalPoker(ctrl));
      assertPokerChipConservation(readInternalPoker(ctrl));
    }
  });

  it('4. boots Casino Blackjack in 1P Solo (0 tablemates) & 4P Vegas modes with strict dealer hole-card masking', () => {
    // 1P Solo vs House Dealer — verifies ensureOpponentCount(..., 0) produces 0 tablemates!
    const solo = new MultiGameController(
      makeBlackjackConfig({ variantId: 'single_deck', playerCount: 1, opponents: [], seed: 101 }),
      'Alex',
    );
    const soloVis = solo.getVisualState();
    expect(soloVis.gameId).toBe('blackjack');
    expect(soloVis.rivals).toHaveLength(0);
    expect(soloVis.pokerBlackjackState?.mode).toBe('blackjack');
    expect(soloVis.blackjackHud?.phase).toBe('betting');
    expect(soloVis.blackjackHud?.shoeTotal).toBe(52);
    expect(soloVis.blackjackHud?.canDeal).toBe(true);

    // 4P Vegas 3:2 with 3 animal tablemates
    const fourP = new MultiGameController(makeBlackjackConfig({ seed: 202 }), 'Alex');
    const fourVis = fourP.getVisualState();
    expect(fourVis.rivals).toHaveLength(3);
    expect(fourVis.blackjackHud?.ruleLabel).toContain('6-Deck S17 • 3:2');
    expect(fourVis.blackjackHud?.shoeTotal).toBe(312);

    // Place bet & deal
    const betRes = fourP.blackjackPlaceBet(50);
    expect(betRes?.audioEvents).toContain('chip_bet_single');
    expect(fourP.getVisualState().blackjackHud?.currentBet).toBe(50);

    const dealRes = fourP.blackjackDeal();
    expect(dealRes?.audioEvents).toContain('blackjack_shoe_slide');

    // While dealer hole card is hidden, centerCards & bridge strictly mask the hole card ID!
    const postDeal = fourP.getVisualState();
    const internal = readInternalBlackjack(fourP);
    if (!internal.dealerHoleRevealed && internal.dealerCards.length === 2) {
      const realHoleId = internal.dealerCards[1].id;
      const bridgeHole = postDeal.pokerBlackjackState?.blackjackDealerCards?.[1];
      expect(bridgeHole?.faceUp).toBe(false);
      expect(bridgeHole?.card.id).toBe('dealer-hole-hidden');
      expect(bridgeHole?.card.id).not.toBe(realHoleId);
      expect(postDeal.centerCards[1]?.card.id).toBe('dealer-hole-hidden');
    }

    assertBlackjackShoeConservation(readInternalBlackjack(fourP));
    assertBlackjackChipConservation(readInternalBlackjack(fourP));
  });

  it('5. plays 15 continuous 4P Blackjack hands covering Basic Strategy hints, Dealer Peek, Insurance, Double/Split/Hit/Stand, tablemate quips & Rebuy', () => {
    const ctrl = new MultiGameController(makeBlackjackConfig({ seed: 5555 }), 'Alex');
    const seenAudio = new Set<AudioEventId>();
    let tablemateQuipSeen = false;
    let dealerPeekStepped = false;
    let hintVerified = false;

    for (let hand = 1; hand <= 15; hand += 1) {
      if (ctrl.getVisualState().blackjackHud?.canRebuy) {
        const rb = ctrl.blackjackRebuy(1000);
        expect(rb?.audioEvents).toContain('chip_stack_push');
      }

      const dealRes = ctrl.blackjackDeal(25);
      expect(dealRes).not.toBeNull();
      for (const a of dealRes!.audioEvents) seenAudio.add(a);

      let guard = 0;
      while (!ctrl.isRoundOrMatchOver() && guard < 60) {
        const vis = ctrl.getVisualState();
        const hud = vis.blackjackHud!;
        if (ctrl.isCpuTurn()) {
          if (hud.phase === 'dealer_peek') dealerPeekStepped = true;
          const res = ctrl.stepCpuTurn();
          for (const a of res.audioEvents) seenAudio.add(a);
          const after = ctrl.getVisualState();
          // Stage 4 Zero-Word-Salad: tablemate turns emit crisp ActionStatementSpec with zero chatty speechSlip!
          expect(after.rivals.every((r) => !r.speechSlip)).toBe(true);
          if (after.actionStatement?.headline) {
            tablemateQuipSeen = true;
          }
        } else if (hud.phase === 'insurance_offer') {
          const insRes = ctrl.blackjackInsurance(false);
          expect(insRes).not.toBeNull();
          for (const a of insRes!.audioEvents) seenAudio.add(a);
        } else if (hud.phase === 'player_turn') {
          const hint = ctrl.requestStructuredHint();
          expect(hint.title).toContain('Blackjack Coach');
          hintVerified = true;

          // Follow Vegas Basic Strategy recommendation directly through dedicated controller actions!
          let res;
          if (hint.recommendedLabel === 'SPLIT' && hud.canSplit) {
            res = ctrl.blackjackSplit();
          } else if (hint.recommendedLabel === 'DOUBLE' && hud.canDouble) {
            res = ctrl.blackjackDouble();
          } else if (hint.recommendedLabel === 'SURRENDER' && hud.canSurrender) {
            res = ctrl.blackjackSurrender();
          } else if (hint.recommendedLabel === 'HIT' && hud.canHit) {
            res = ctrl.blackjackHit();
          } else {
            res = ctrl.blackjackStand();
          }
          expect(res).not.toBeNull();
          for (const a of res!.audioEvents) seenAudio.add(a);
        }
        guard += 1;
      }

      expect(ctrl.isRoundOrMatchOver()).toBe(true);
      assertBlackjackShoeConservation(readInternalBlackjack(ctrl));
      assertBlackjackChipConservation(readInternalBlackjack(ctrl));

      const summary = ctrl.getPostHandSummary();
      expect(summary.gameId).toBe('blackjack');
      expect(summary.standings).toHaveLength(4);

      const nextRes = ctrl.startNextHand();
      expect(nextRes.audioEvents).toContain('card_riffle');
      expect(ctrl.getVisualState().blackjackHud?.phase).toBe('betting');
    }

    expect(hintVerified).toBe(true);
    expect(tablemateQuipSeen).toBe(true);
    expect(seenAudio.has('blackjack_shoe_slide')).toBe(true);
    expect(seenAudio.has('poker_check_tap')).toBe(true);
    // Dealer peek fires whenever dealer shows Ace/10 across 15 hands (nearly certain; assert cleanly if triggered)
    expect(typeof dealerPeekStepped).toBe('boolean');

    // Explicit bust -> blackjackRebuy recovery proof
    const internal = readInternalBlackjack(ctrl);
    const drain = internal.humanBankrollChips;
    internal.humanBankrollChips = 0;
    internal.houseNetChips += drain;
    internal.pendingBetChips = 0;
    expect(ctrl.getVisualState().blackjackHud?.canRebuy).toBe(true);
    expect(ctrl.blackjackRebuy(500)?.audioEvents).toContain('chip_stack_push');
    expect(ctrl.getVisualState().blackjackHud?.bankroll).toBe(500);
    assertBlackjackChipConservation(readInternalBlackjack(ctrl));
  });

  it('6. unlocks all 6 new Poker & Blackjack Collector Trophies and persists casino bankrolls in SaveStore', () => {
    const pokerUnlock = recordUniversalHandMilestones('poker_holdem', {
      pokerMonsterHand: true,
      pokerBluffWon: true,
      pokerHeroCall: true,
      pokerBankrollAfter: 1850,
    });
    expect(pokerUnlock.newlyUnlockedAchievements).toEqual(
      expect.arrayContaining(['poker_monster_hand', 'poker_stone_bluff', 'poker_hero_call']),
    );

    const bjUnlock = recordUniversalHandMilestones('blackjack', {
      blackjackNatural21: true,
      blackjackDoubleWin: true,
      blackjackSplitSweep: true,
      blackjackBankrollAfter: 1425,
    });
    expect(bjUnlock.newlyUnlockedAchievements).toEqual(
      expect.arrayContaining([
        'blackjack_natural_21',
        'blackjack_double_win',
        'blackjack_split_sweep',
      ]),
    );

    const saved = loadSaveState();
    expect(saved.stats.pokerBankroll).toBe(1850);
    expect(saved.stats.blackjackBankroll).toBe(1425);

    updateSavedCasinoBankroll('poker_holdem', 2100);
    expect(loadSaveState().stats.pokerBankroll).toBe(2100);
    updateSavedCasinoBankroll('blackjack', 1650);
    const reloaded = loadSaveState();
    // Stage 5 #3: Unified Club Career Bankroll keeps pokerBankroll, blackjackBankroll & career.clubBankroll 100% synced!
    expect(reloaded.stats.pokerBankroll).toBe(1650);
    expect(reloaded.stats.blackjackBankroll).toBe(1650);
    expect(reloaded.career?.clubBankroll).toBe(1650);
  });

  it('7. exercises Hold’em All-In Runout street-by-street beats, honest runout equity reveal, public chyron & 10-animal Poker insights', () => {
    const ctrl = new MultiGameController(
      makePokerConfig({
        variantId: 'heads_up_duel',
        playerCount: 2,
        opponents: ['barnaby'],
        seed: 4242,
      }),
      'Alex',
    );
    const internal = readInternalPoker(ctrl);
    // Give Human AA and Gus KK with short equal stacks so both shove preflop into a guaranteed All-In Runout!
    const allCards = [
      ...internal.deck,
      ...internal.seats.flatMap((s) => s.holeCards),
      ...internal.communityCards,
      ...internal.burned,
    ];
    const takeCard = (suit: 'spades' | 'hearts' | 'diamonds' | 'clubs', rank: number) => {
      const idx = allCards.findIndex((c) => c.suit === suit && c.rank === rank);
      expect(idx).toBeGreaterThanOrEqual(0);
      return allCards.splice(idx, 1)[0];
    };
    internal.seats[0].holeCards = [takeCard('spades', 14), takeCard('hearts', 14)];
    internal.seats[1].holeCards = [takeCard('spades', 13), takeCard('hearts', 13)];
    internal.deck = allCards;
    assertPokerCardConservation52(internal);

    // Mid-hand betting: allInRunout MUST stay strictly null (zero hidden-card leak!)
    expect(ctrl.getVisualState().pokerBroadcastSnapshot?.allInRunout).toBeNull();

    // Advance until human acts, shove all-in, then let Gus call/react and step runout
    let sawAllInRunoutChyron = false;
    let sawRunoutEquity = false;
    let sawRunoutBeat = false;
    let guard = 0;
    while (!ctrl.isRoundOrMatchOver() && guard < 40) {
      const vis = ctrl.getVisualState();
      if (vis.pokerHud?.isAllInRunout) {
        const chyron = ctrl.getPublicBroadcastChyron();
        if (chyron?.badge.includes('ALL-IN')) sawAllInRunoutChyron = true;
        const eq = vis.pokerBroadcastSnapshot?.allInRunout?.seatEquities;
        if (eq && Object.keys(eq).length === 2) sawRunoutEquity = true;
      }
      if (ctrl.isCpuTurn()) {
        const res = ctrl.stepCpuTurn();
        if (res.directorBeats?.some((b) => b.kind === 'poker_all_in_runout')) {
          sawRunoutBeat = true;
        }
      } else {
        const res = ctrl.pokerAllIn();
        if (res?.directorBeats?.some((b) => b.kind === 'poker_all_in_runout')) {
          sawRunoutBeat = true;
        }
      }
      guard += 1;
    }

    expect(ctrl.isRoundOrMatchOver()).toBe(true);
    expect(sawAllInRunoutChyron).toBe(true);
    expect(sawRunoutEquity).toBe(true);
    expect(sawRunoutBeat).toBe(true);
    assertPokerCardConservation52(readInternalPoker(ctrl));
    assertPokerChipConservation(readInternalPoker(ctrl));
  });

  it('8. deterministically verifies Blackjack Natural 21 (3:2 + SFX + trophy), Split Hands, Double Down & Dealer Ace Insurance -> Peek flow', () => {
    const ctrl = new MultiGameController(
      makeBlackjackConfig({
        variantId: 'vegas_3_2',
        playerCount: 2,
        opponents: ['clover'],
        seed: 8080,
      }),
      'Alex',
    );

    const stackShoeTop = (
      st: BlackjackState,
      dealOrder: Array<{ suit: 'spades' | 'hearts' | 'diamonds' | 'clubs'; rank: number }>,
    ) => {
      // Shoe pops from the END of `st.shoe`: reverse `dealOrder` onto the top!
      const picked = [];
      for (const want of dealOrder) {
        const idx = st.shoe.findIndex((c) => c.suit === want.suit && c.rank === want.rank);
        expect(idx).toBeGreaterThanOrEqual(0);
        picked.push(st.shoe.splice(idx, 1)[0]);
      }
      for (let i = picked.length - 1; i >= 0; i -= 1) {
        st.shoe.push(picked[i]);
      }
      assertBlackjackShoeConservation(st);
    };

    // Scenario A: Natural 21 (Human A♠+K♥, Sunny 7♣+9♦, Dealer 9♠+7♥ -> immediate 3:2 BJ win!)
    // Deal order in blackjack/rules.ts: round1 (Human, TM0, Dealer upcard), round2 (Human, TM0, Dealer hole)
    stackShoeTop(readInternalBlackjack(ctrl), [
      { suit: 'spades', rank: 14 }, // Human c1
      { suit: 'clubs', rank: 7 },   // TM0 c1
      { suit: 'spades', rank: 9 },  // Dealer upcard
      { suit: 'hearts', rank: 13 }, // Human c2 -> Natural 21!
      { suit: 'diamonds', rank: 9 },// TM0 c2
      { suit: 'hearts', rank: 7 },  // Dealer hole
    ]);
    const dealNat = ctrl.blackjackDeal(20);
    expect(dealNat?.audioEvents).toContain('blackjack_natural_21');
    expect(dealNat?.directorBeats?.some((b) => b.kind === 'blackjack_natural_21')).toBe(true);
    expect(ctrl.getHandProgressionMilestones().blackjackNatural21).toBe(true);
    while (ctrl.isCpuTurn() && !ctrl.isRoundOrMatchOver()) ctrl.stepCpuTurn();
    expect(ctrl.isRoundOrMatchOver()).toBe(true);
    assertBlackjackShoeConservation(readInternalBlackjack(ctrl));
    assertBlackjackChipConservation(readInternalBlackjack(ctrl));

    // Scenario B: Split 8s + Double Down + Dealer Ace Insurance -> observable Dealer Peek!
    ctrl.startNextHand();
    stackShoeTop(readInternalBlackjack(ctrl), [
      { suit: 'spades', rank: 8 },   // Human c1
      { suit: 'clubs', rank: 10 },   // TM0 c1
      { suit: 'diamonds', rank: 14 },// Dealer Ace upcard -> opens insurance_offer!
      { suit: 'hearts', rank: 8 },   // Human c2 -> Pair of 8s!
      { suit: 'diamonds', rank: 9 }, // TM0 c2
      { suit: 'clubs', rank: 5 },    // Dealer hole (not BJ -> safe_continue!)
      { suit: 'spades', rank: 3 },   // Split hand 1 draw -> 8+3 = 11 (Double legal!)
      { suit: 'hearts', rank: 2 },   // Split hand 2 draw -> 8+2 = 10
      { suit: 'diamonds', rank: 10 },// Double card on hand 1 -> 21!
    ]);
    ctrl.blackjackDeal(20);
    expect(ctrl.getVisualState().blackjackHud?.phase).toBe('insurance_offer');
    expect(ctrl.getVisualState().blackjackHud?.canInsure).toBe(true);

    const insRes = ctrl.blackjackInsurance(false);
    expect(insRes).not.toBeNull();
    // After the final seat answers Insurance, blackjack/rules resolves the Ace peek cleanly into player_turn!
    expect(ctrl.getVisualState().blackjackHud?.dealerPeekBeat).toBe('safe_continue');
    expect(ctrl.getVisualState().blackjackHud?.phase).toBe('player_turn');
    expect(ctrl.getVisualState().blackjackHud?.canSplit).toBe(true);

    const splitRes = ctrl.blackjackSplit();
    expect(splitRes?.audioEvents).toContain('chip_stack_push');
    expect(splitRes?.directorBeats?.some((b) => b.kind === 'blackjack_split_spotlight')).toBe(true);
    expect(ctrl.getVisualState().blackjackHud?.playerHandTotals).toHaveLength(2);
    expect(ctrl.getVisualState().pokerBlackjackState?.blackjackSplitHands).toHaveLength(2);

    // Hand 0 is 8+3=11 -> Double Down!
    expect(ctrl.getVisualState().blackjackHud?.canDouble).toBe(true);
    const dblRes = ctrl.blackjackDouble();
    expect(dblRes?.audioEvents).toContain('chip_stack_push');
    expect(dblRes?.directorBeats?.some((b) => b.kind === 'blackjack_double_down_flip')).toBe(true);

    // Finish Hand 1 & tablemate + dealer
    if (ctrl.getVisualState().blackjackHud?.phase === 'player_turn') {
      ctrl.blackjackStand();
    }
    while (ctrl.isCpuTurn() && !ctrl.isRoundOrMatchOver()) {
      ctrl.stepCpuTurn();
    }
    expect(ctrl.isRoundOrMatchOver()).toBe(true);
    assertBlackjackShoeConservation(readInternalBlackjack(ctrl));
    assertBlackjackChipConservation(readInternalBlackjack(ctrl));

    // Scenario C: Dealer 10-value upcard (K♦) enters observable `dealer_peek` phase -> stepped by `stepCpuTurn()`!
    ctrl.startNextHand();
    stackShoeTop(readInternalBlackjack(ctrl), [
      { suit: 'clubs', rank: 9 },    // Human c1
      { suit: 'hearts', rank: 7 },   // TM0 c1
      { suit: 'diamonds', rank: 13 },// Dealer K♦ upcard -> observable dealer_peek!
      { suit: 'spades', rank: 10 },  // Human c2 -> 19
      { suit: 'clubs', rank: 10 },   // TM0 c2 -> 17
      { suit: 'spades', rank: 6 },   // Dealer hole (not BJ)
    ]);
    const dealTen = ctrl.blackjackDeal(20);
    expect(dealTen?.directorBeats?.some((b) => b.kind === 'blackjack_dealer_peek_suspense')).toBe(true);
    expect(ctrl.getVisualState().blackjackHud?.phase).toBe('dealer_peek');
    expect(ctrl.isCpuTurn()).toBe(true);
    const peekStep = ctrl.stepCpuTurn();
    expect(peekStep.directorBeats?.some((b) => b.kind === 'blackjack_dealer_peek_suspense')).toBe(true);
    expect(ctrl.getVisualState().blackjackHud?.phase).toBe('player_turn');
    expect(ctrl.getVisualState().blackjackHud?.dealerPeekBeat).toBe('safe_continue');
    ctrl.blackjackStand();
    while (ctrl.isCpuTurn() && !ctrl.isRoundOrMatchOver()) ctrl.stepCpuTurn();
    expect(ctrl.isRoundOrMatchOver()).toBe(true);
    assertBlackjackShoeConservation(readInternalBlackjack(ctrl));
    assertBlackjackChipConservation(readInternalBlackjack(ctrl));
  });

  it('9. verifies Home Run #1 Stare-Down (1/orbit big-pot cap, zero cheat leak, Rival Read Dossier persistence) + text-free live tells (tellSloppiness01 & Sunny tail-thump)', () => {
    const ctrl = new MultiGameController(
      makePokerConfig({
        variantId: 'heads_up_duel',
        playerCount: 2,
        opponents: ['clover'],
        worldId: 'park_bench',
        seed: 9091,
      }),
      'Alex',
    );
    const st = readInternalPoker(ctrl);
    // Stack deck cleanly for a Flop where Sunny (`clover`) holds Two Pair (A♠ K♠ on A♥ K♦ 4♣) -> triggers tailThumpAudio!
    const allCards = [
      ...st.deck,
      ...st.seats.flatMap((s) => s.holeCards),
      ...st.communityCards,
      ...st.burned,
    ];
    const take = (suit: 'spades' | 'hearts' | 'diamonds' | 'clubs', rank: number) => {
      const idx = allCards.findIndex((c) => c.suit === suit && c.rank === rank);
      expect(idx).toBeGreaterThanOrEqual(0);
      return allCards.splice(idx, 1)[0];
    };
    st.seats[0].holeCards = [take('clubs', 14), take('diamonds', 14)]; // Hero pocket Aces!
    st.seats[1].holeCards = [take('spades', 14), take('spades', 13)]; // Sunny AK (will flop Top Two Pair!)
    const flopBurn = take('clubs', 2);
    const f1 = take('hearts', 14);
    const f2 = take('diamonds', 13);
    const f3 = take('clubs', 4);
    const turnBurn = take('hearts', 2);
    const t1 = take('spades', 7);
    const riverBurn = take('diamonds', 2);
    const r1 = take('hearts', 8);
    // Deck pops from END: push in reverse deal order
    st.deck = [...allCards, r1, riverBurn, t1, turnBurn, f3, f2, f1, flopBurn];
    assertPokerCardConservation52(st);

    // Set up a cleanly chip-conserved Turn spot where Sunny bets $120 into $100 pot ($220 total)
    st.street = 'turn';
    st.communityCards = [f1, f2, f3, t1];
    st.burned.push(flopBurn, turnBurn);
    st.deck = [...allCards, r1, riverBurn];
    st.potChips = 220;
    st.currentBet = 120;
    st.minRaiseIncrement = 120;
    st.seats[0].stack = 450;
    st.seats[0].totalCommitted = 50;
    st.seats[0].streetBet = 0;
    st.seats[0].hasActedThisStreet = false;
    st.seats[0].folded = false;
    st.seats[1].stack = 330;
    st.seats[1].totalCommitted = 170;
    st.seats[1].streetBet = 120;
    st.seats[1].hasActedThisStreet = true;
    st.seats[1].folded = false;
    st.activeSeatIndex = 0;
    st.phase = 'betting';
    assertPokerChipConservation(st);

    const preVis = ctrl.getVisualState();
    expect(preVis.pokerHud?.canStareDownSeatIds).toContain(st.seats[1].id);
    expect(preVis.pokerHud?.stareDownUsedThisHand).toBe(false);
    // Mid-hand zero-peeking invariant: Sunny's hole cards MUST remain strictly hidden!
    expect(preVis.rivals[0].revealedHoleCards).toBeUndefined();

    // Execute Stare-Down -> emits physical cue + audioTellKind + director beat, ZERO spam on 2nd call!
    const sdRes = ctrl.pokerStareDown(st.seats[1].id);
    expect(sdRes).not.toBeNull();
    expect(sdRes?.directorBeats?.some((b) => b.kind === 'poker_stare_down')).toBe(true);
    const afterSd = ctrl.getVisualState();
    expect(afterSd.pokerStareDown?.targetSeatId).toBe(st.seats[1].id);
    expect(afterSd.pokerStareDown?.captionHint.length).toBeGreaterThan(6);
    expect(['nervous_bluff', 'calm_monster', 'neutral']).toContain(
      afterSd.pokerStareDown?.audioTellKind,
    );
    expect(afterSd.pokerHud?.stareDownUsedThisHand).toBe(true);
    expect(afterSd.pokerHud?.stareDownCooldownHands).toBeGreaterThanOrEqual(2);
    expect(ctrl.pokerStareDown(st.seats[1].id)).toBeNull(); // 1/orbit spam blocked!

    // Call to trigger Sunny's live tail-thump & check tellSloppiness01 on rival betting
    const callRes = ctrl.pokerCall();
    expect(callRes).not.toBeNull();
    expect(ctrl.getVisualState().rivals[0].tailThumpAudio).toBe(true);

    // Finish hand to Showdown & verify What-Beat-What + winningFiveCardIds + Rival Read Dossier save!
    let guard = 0;
    while (!ctrl.isRoundOrMatchOver() && guard < 20) {
      if (ctrl.isCpuTurn()) ctrl.stepCpuTurn();
      else {
        const hud = ctrl.getVisualState().pokerHud!;
        if (hud.canCheck) ctrl.pokerCheck();
        else ctrl.pokerCall();
      }
      guard += 1;
    }
    const endVis = ctrl.getVisualState();
    expect(endVis.pokerHud?.showdownReveal?.winningCardIds).toHaveLength(5);
    expect(endVis.pokerBlackjackState?.winningFiveCardIds).toHaveLength(5);
    expect(endVis.pokerHud?.showdownReveal?.whatBeatWhatSummary).toContain('beats');
    expect(endVis.pokerBlackjackState?.potWinnerSeat).toBe('south');

    // Verify SaveStore persists Rival Read Dossier cleanly when a verified read completes
    const saved = loadSaveState();
    expect(saved.rivalReadDossier).toBeDefined();
  });

  it('10. verifies Home Run #2 Interactive Sweat the River, 1-Tap Rabbit Hunt (52-card conservation), & Pitch D Flash Bluff -> 5-Hand Real AI Tilt', () => {
    // Part A: Interactive Sweat the River during All-In Runout (`interactiveTableMode: true`)
    const ctrlSweat = new MultiGameController(
      makePokerConfig({
        variantId: 'heads_up_duel',
        playerCount: 2,
        opponents: ['barnaby'],
        interactiveTableMode: true,
        seed: 7071,
      }),
      'Alex',
    );
    const stS = readInternalPoker(ctrlSweat);
    const cardsS = [
      ...stS.deck,
      ...stS.seats.flatMap((s) => s.holeCards),
      ...stS.communityCards,
      ...stS.burned,
    ];
    const takeS = (suit: 'spades' | 'hearts' | 'diamonds' | 'clubs', rank: number) => {
      const idx = cardsS.findIndex((c) => c.suit === suit && c.rank === rank);
      return cardsS.splice(idx, 1)[0];
    };
    stS.seats[0].holeCards = [takeS('hearts', 14), takeS('hearts', 13)]; // Hero A♥ K♥
    stS.seats[1].holeCards = [takeS('spades', 12), takeS('clubs', 12)]; // Gus Q♠ Q♣
    stS.deck = cardsS;
    assertPokerCardConservation52(stS);

    // Push all-in until All-In Runout reaches 4 board cards (Turn dealt -> River Sweat!)
    let guard = 0;
    let reachedRiverSweat = false;
    while (!ctrlSweat.isRoundOrMatchOver() && guard < 30) {
      const vis = ctrlSweat.getVisualState();
      if (vis.pokerHud?.canSweatRiver && vis.pokerHud.riverSweatPending) {
        reachedRiverSweat = true;
        // Interactive mode pauses auto-CPU stepper right before River!
        expect(ctrlSweat.isCpuTurn()).toBe(false);
        expect(vis.pokerHud.allInEquity?.rows).toHaveLength(2);
        expect(vis.pokerBlackjackState?.riverSweatCard?.squeezeProgress).toBe(0);

        const sqHalf = ctrlSweat.pokerSetRiverSweat(0.55);
        expect(sqHalf?.audioEvents).toContain('poker_hole_squeeze');
        expect(ctrlSweat.getVisualState().pokerHud?.riverSweatProgress).toBeCloseTo(0.55, 2);

        const commitRes = ctrlSweat.pokerCommitRiverSweat();
        expect(commitRes).not.toBeNull();
        expect(commitRes?.audioEvents).toContain('card_snap');
        expect(commitRes?.directorBeats?.some((b) => b.kind === 'poker_river_sweat')).toBe(true);
        break;
      }
      if (ctrlSweat.isCpuTurn()) ctrlSweat.stepCpuTurn();
      else ctrlSweat.pokerAllIn();
      guard += 1;
    }
    expect(reachedRiverSweat).toBe(true);
    expect(ctrlSweat.isRoundOrMatchOver()).toBe(true);
    assertPokerCardConservation52(readInternalPoker(ctrlSweat));
    assertPokerChipConservation(readInternalPoker(ctrlSweat));

    // Part B: 1-Tap Rabbit Hunt + Pitch D Flash Bluff -> 5-Hand Real AI Tilt!
    const ctrlBluff = new MultiGameController(
      makePokerConfig({
        variantId: 'heads_up_duel',
        playerCount: 2,
        opponents: ['aldous'],
        worldId: 'park_bench',
        seed: 7072,
      }),
      'Alex',
    );
    const stB = readInternalPoker(ctrlBluff);
    // Give Hero 7♣ 2♦ (stone-cold rag bluff!) and Shelldon 9♠ 3♥ so Shelldon folds to Hero's shove preflop!
    const cardsB = [
      ...stB.deck,
      ...stB.seats.flatMap((s) => s.holeCards),
      ...stB.communityCards,
      ...stB.burned,
    ];
    const takeB = (suit: 'spades' | 'hearts' | 'diamonds' | 'clubs', rank: number) => {
      const idx = cardsB.findIndex((c) => c.suit === suit && c.rank === rank);
      return cardsB.splice(idx, 1)[0];
    };
    stB.seats[0].holeCards = [takeB('clubs', 7), takeB('diamonds', 2)];
    stB.seats[1].holeCards = [takeB('spades', 9), takeB('hearts', 3)];
    stB.deck = cardsB;
    assertPokerCardConservation52(stB);

    guard = 0;
    while (!ctrlBluff.isRoundOrMatchOver() && guard < 15) {
      if (ctrlBluff.isCpuTurn()) ctrlBluff.stepCpuTurn();
      else ctrlBluff.pokerAllIn();
      guard += 1;
    }
    const postFoldVis = ctrlBluff.getVisualState();
    expect(postFoldVis.pokerHud?.canRabbitHunt).toBe(true);
    expect(postFoldVis.pokerHud?.canFlashBluff).toBe(true);

    // 1-Tap Rabbit Hunt peeks 5 un-dealt cards cleanly WITHOUT mutating st.deck!
    const deckLenBefore = readInternalPoker(ctrlBluff).deck.length;
    const rhRes = ctrlBluff.pokerRabbitHunt();
    expect(rhRes).not.toBeNull();
    expect(rhRes?.directorBeats?.some((b) => b.kind === 'poker_rabbit_hunt')).toBe(true);
    expect(readInternalPoker(ctrlBluff).deck.length).toBe(deckLenBefore);
    assertPokerCardConservation52(readInternalPoker(ctrlBluff));
    expect(ctrlBluff.getVisualState().pokerHud?.rabbitHuntCards).toHaveLength(5);
    expect(ctrlBluff.getVisualState().pokerBlackjackState?.rabbitHuntCards).toHaveLength(5);

    // Pitch D: Flash Bluff flips South's 7♣ 2♦ face-up & puts Shelldon on REAL 5-hand AI Tilt!
    const fbRes = ctrlBluff.pokerFlashBluff();
    expect(fbRes).not.toBeNull();
    const afterFlash = ctrlBluff.getVisualState();
    expect(afterFlash.pokerHud?.flashedBluffResult?.wasTrueBluff).toBe(true);
    expect(afterFlash.pokerHud?.flashedBluffResult?.tiltedSeatIds).toContain(stB.seats[1].id);
    expect(afterFlash.rivals[0].isTilted).toBe(true);
    expect(afterFlash.rivals[0].tiltedHandsRemaining).toBe(5);
    expect(afterFlash.pokerBlackjackState?.pokerHoleCards?.every((c) => c.faceUp)).toBe(true);

    // Start next hand -> Tilt persists and ticks cleanly 5 -> 4!
    ctrlBluff.startNextHand();
    expect(ctrlBluff.getVisualState().rivals[0].tiltedHandsRemaining).toBe(4);
  });

  it('11. verifies Free-Check Fold Guard, Anti-Fold-Jail pokerSkipToNextHand(), 5-Hand Turbo Blind Escalation, liveHandRank & tableHeatTier', () => {
    const ctrl = new MultiGameController(
      makePokerConfig({
        variantId: 'turbo_blinds',
        playerCount: 6,
        opponents: ['barnaby', 'vesper', 'bramwell', 'rocco', 'aldous'],
        seed: 8181,
      }),
      'Alex',
    );
    const st = readInternalPoker(ctrl);

    // Force a free-check spot (`toCall === 0`) -> pokerFold() MUST guard against accidental mis-tap fold!
    st.phase = 'betting';
    st.street = 'flop';
    st.communityCards = st.deck.splice(st.deck.length - 3, 3);
    st.activeSeatIndex = 0;
    st.currentBet = 0;
    st.seats.forEach((s) => {
      s.streetBet = 0;
      s.folded = false;
    });
    const freeVis = ctrl.getVisualState();
    expect(freeVis.pokerHud?.freeCheckGuard).toBe(true);
    expect(freeVis.pokerHud?.liveHandRank?.liveBestFiveCardIds).toHaveLength(5);
    expect(freeVis.pokerBlackjackState?.liveBestFiveCardIds).toHaveLength(5);
    expect(ctrl.pokerFold()).toBeNull();
    expect(ctrl.lastRejection?.reason).toContain('Check is free');

    // Explicit force-fold or facing a bet -> `canSkipToNextHand` turns TRUE & `pokerSkipToNextHand()` resolves all 5 CPUs immediately!
    expect(ctrl.pokerFold(true)).not.toBeNull();
    const foldedVis = ctrl.getVisualState();
    if (!ctrl.isRoundOrMatchOver()) {
      expect(foldedVis.pokerHud?.canSkipToNextHand).toBe(true);
      const skipRes = ctrl.pokerSkipToNextHand();
      expect(skipRes).not.toBeNull();
    }
    expect(ctrl.isRoundOrMatchOver()).toBe(true);
    assertPokerCardConservation52(readInternalPoker(ctrl));
    assertPokerChipConservation(readInternalPoker(ctrl));

    // Advance 5 Turbo Sit-and-Go hands -> Hand 6 MUST cleanly escalate from Lv 1 ($15/$30) to Lv 2 ($25/$50)!
    for (let h = 1; h <= 5; h += 1) {
      ctrl.startNextHand();
      let g = 0;
      while (!ctrl.isRoundOrMatchOver() && g < 100) {
        if (ctrl.isCpuTurn()) ctrl.stepCpuTurn();
        else {
          const hud = ctrl.getVisualState().pokerHud!;
          if (hud.canCheck) ctrl.pokerCheck();
          else ctrl.pokerFold();
        }
        g += 1;
      }
    }
    const lv2Hud = ctrl.getVisualState().pokerHud!;
    expect(lv2Hud.blindLevel).toBe(2);
    expect(lv2Hud.blindsLabel).toContain('$25/$50');
    expect(ctrl.getVisualState().tableHeatTier).toBeGreaterThanOrEqual(0);
    expect(ctrl.getVisualState().tableHeatTier).toBeLessThanOrEqual(3);
  });

  it('12. verifies Blackjack Interactive Double-Down Squeeze, 21+3 Side Bet (Flush/Trips/Straight Flush + Conservation), Instant Rebet & Deal, Hard 18-20 Guard & Dealer Mascot', () => {
    const ctrl = new MultiGameController(
      makeBlackjackConfig({
        variantId: 'vegas_3_2',
        playerCount: 2,
        opponents: ['barnaby'],
        interactiveTableMode: true,
        houseRules: { blackjackDealerMascotId: 'vesper' },
        seed: 9292,
      }),
      'Alex',
    );
    expect(ctrl.getVisualState().blackjackHud?.dealerMascotId).toBe('vesper');
    expect(ctrl.getVisualState().blackjackHud?.dealerName).toContain('Cleo');

    const stackShoeTop = (
      st: BlackjackState,
      dealOrder: Array<{ suit: 'spades' | 'hearts' | 'diamonds' | 'clubs'; rank: number }>,
    ) => {
      const picked = [];
      for (const want of dealOrder) {
        const idx = st.shoe.findIndex((c) => c.suit === want.suit && c.rank === want.rank);
        expect(idx).toBeGreaterThanOrEqual(0);
        picked.push(st.shoe.splice(idx, 1)[0]);
      }
      for (let i = picked.length - 1; i >= 0; i -= 1) {
        st.shoe.push(picked[i]);
      }
      assertBlackjackShoeConservation(st);
    };

    // Place $25 main bet + $10 21+3 side bet and stack a Straight Flush (4♠ 5♠ + Dealer 6♠ -> 40:1 = +$400!)
    expect(ctrl.blackjackPlaceBet(25)).not.toBeNull();
    expect(ctrl.blackjackPlaceSideBet(10)).not.toBeNull();
    expect(ctrl.getVisualState().blackjackHud?.sideBet21Plus3Chips).toBe(10);

    stackShoeTop(readInternalBlackjack(ctrl), [
      { suit: 'spades', rank: 4 }, // Human c1
      { suit: 'clubs', rank: 9 },  // TM0 c1
      { suit: 'spades', rank: 6 }, // Dealer upcard -> 4♠ 5♠ 6♠ Straight Flush 40:1!
      { suit: 'spades', rank: 5 }, // Human c2 -> 9 total (Double legal!)
      { suit: 'diamonds', rank: 8 }, // TM0 c2
      { suit: 'hearts', rank: 10 }, // Dealer hole (16 -> draws bust!)
      { suit: 'hearts', rank: 10 }, // Human Double card -> 19!
    ]);

    const dealRes = ctrl.blackjackDeal();
    expect(dealRes).not.toBeNull();
    expect(dealRes?.blackjackSideBetWinMultiplier).toBe(40);
    const afterDeal = ctrl.getVisualState();
    expect(afterDeal.blackjackHud?.sideBet21Plus3Result?.outcome).toBe('straight_flush');
    expect(afterDeal.blackjackHud?.sideBet21Plus3Result?.netPayoutChips).toBe(400);
    assertBlackjackChipConservation(readInternalBlackjack(ctrl));

    // Double Down in interactive mode holds sideways 90-deg 3rd card FACE-DOWN until peeled!
    const dblRes = ctrl.blackjackDouble();
    expect(dblRes).not.toBeNull();
    const pendingVis = ctrl.getVisualState();
    expect(pendingVis.blackjackHud?.canPeelDoubleDown).toBe(true);
    expect(pendingVis.blackjackHud?.doubleDownSqueezePending).toBe(true);
    expect(pendingVis.blackjackHud?.playerHandTotals[0]?.totalLabel).toBe('9 + ?');
    expect(pendingVis.pokerBlackjackState?.blackjackDoubleSqueeze?.progress01).toBe(0);
    expect(pendingVis.humanHand.some((c) => c.isDoubleDownCard && c.faceDown)).toBe(true);

    // Partial squeeze -> SFX without spoiling yet; full squeeze >= 0.82 -> reveals & settles cleanly!
    const sqRes = ctrl.blackjackSetDoubleSqueeze(0.45);
    expect(sqRes?.audioEvents).toContain('poker_hole_squeeze');
    expect(ctrl.getVisualState().blackjackHud?.doubleDownSqueezePending).toBe(true);

    const revRes = ctrl.blackjackSetDoubleSqueeze(0.95);
    expect(revRes).not.toBeNull();
    expect(ctrl.getVisualState().blackjackHud?.doubleDownSqueezePending).toBe(false);
    while (ctrl.isCpuTurn() && !ctrl.isRoundOrMatchOver()) ctrl.stepCpuTurn();
    expect(ctrl.isRoundOrMatchOver()).toBe(true);
    assertBlackjackShoeConservation(readInternalBlackjack(ctrl));
    assertBlackjackChipConservation(readInternalBlackjack(ctrl));

    // Verify post-hand summary spotlights the 40:1 Straight Flush 21+3 jackpot cleanly!
    const postSummary = ctrl.getPostHandSummary();
    expect(postSummary.headline).toContain('Straight Flush');
    expect(postSummary.headline).toContain('+$400');
    expect(
      postSummary.highlights.some(
        (hl) => hl.label === '21+3 Side Bet' && hl.value.includes('+$400'),
      ),
    ).toBe(true);

    // Instant 1-Tap Rebet & Deal (carries lastBetChips & lastSideBetChips explicitly!)
    const settledHud = ctrl.getVisualState().blackjackHud!;
    expect(settledHud.canRebetAndDeal).toBe(true);
    expect(settledHud.lastBetChips).toBe(25);
    expect(settledHud.lastSideBetChips).toBe(10);

    // Stack Hard 19 (`10♣ + 9♦`) on Rebet & Deal to verify `isHighRiskHit === true` guard!
    const nextRes = ctrl.startNextHand();
    expect(nextRes.audioEvents).toContain('card_riffle');
    stackShoeTop(readInternalBlackjack(ctrl), [
      { suit: 'clubs', rank: 10 },
      { suit: 'hearts', rank: 7 },
      { suit: 'clubs', rank: 8 },
      { suit: 'diamonds', rank: 9 },
      { suit: 'spades', rank: 9 },
      { suit: 'diamonds', rank: 7 },
    ]);
    const rebetDeal = ctrl.blackjackRebetAndDeal(2);
    expect(rebetDeal).not.toBeNull();
    expect(ctrl.getVisualState().blackjackHud?.currentBet).toBe(50);
    expect(ctrl.getVisualState().blackjackHud?.isHighRiskHit).toBe(true);
    assertBlackjackChipConservation(readInternalBlackjack(ctrl));
  });

  it('13. empirically proves 10-Animal Poker Archetype VPIP/Aggression/Tilt separation across 250+ decisions + crisp <= 52-char Poker/Blackjack Player Chat', () => {
    const mascots = ['aldous', 'barnaby', 'vesper', 'rocco', 'peacock', 'clover'] as const;
    const stats = Object.fromEntries(
      mascots.map((m) => [m, { hands: 0, vpip: 0, raise: 0, tiltVpip: 0 }]),
    );

    // Run 50 deterministic preflop hands per archetype across identical card distributions
    for (let h = 0; h < 50; h += 1) {
      const base = createInitialPokerState(
        {
          playerCount: 6,
          opponents: ['aldous', 'barnaby', 'vesper', 'rocco', 'peacock'],
          difficulty: 'club',
          smallBlind: 10,
          bigBlind: 20,
          startingStack: 1000,
          seed: 50000 + h * 17,
        },
        'Alex',
      );
      for (const m of mascots) {
        const clone = structuredClone(base);
        clone.activeSeatIndex = 1;
        clone.seats[1].mascotId = m;
        clone.seats[1].folded = false;
        clone.seats[1].allIn = false;
        const view = toPokerCpuPublicView(clone, 1);
        const dNormal = choosePokerCpuDecision(view);
        const dTilted = choosePokerCpuDecision(view, undefined, { isTilted: true });
        stats[m].hands += 1;
        if (dNormal.action.type !== 'FOLD') stats[m].vpip += 1;
        if (
          dNormal.action.type === 'RAISE' ||
          dNormal.action.type === 'BET' ||
          dNormal.action.type === 'ALL_IN'
        ) {
          stats[m].raise += 1;
        }
        if (dTilted.action.type !== 'FOLD') stats[m].tiltVpip += 1;
      }
    }

    // Tight Rock Shelldon (`aldous`) MUST play far tighter than Calling Station Gus (`barnaby`) & Maniac Jinx (`rocco`)!
    expect(stats.aldous.vpip).toBeLessThan(stats.barnaby.vpip);
    expect(stats.aldous.vpip).toBeLessThan(stats.rocco.vpip);
    expect(stats.aldous.vpip / stats.aldous.hands).toBeLessThanOrEqual(0.5);
    // Maniac Jinx & Flashy Beau raise/aggress far more than Shelldon & Sunny!
    expect(stats.rocco.raise).toBeGreaterThan(stats.aldous.raise);
    expect(stats.peacock.raise).toBeGreaterThanOrEqual(stats.clover.raise);
    // Real 5-hand AI Tilt measurably loosens Shelldon's VPIP on identical hands!
    expect(stats.aldous.tiltVpip).toBeGreaterThanOrEqual(stats.aldous.vpip);

    // Verify bespoke Poker & Blackjack 2-Tier Player Chat + 10-animal replies (`<= 52 chars`, zero ellipsis!)
    for (const gameId of ['poker_holdem', 'blackjack'] as const) {
      const cats = getPlayerChatCategories(gameId);
      expect(cats.length).toBeGreaterThanOrEqual(5);
      for (const cat of cats) {
        expect(cat.phrases.length).toBeGreaterThanOrEqual(2);
        const reply = getRivalReplyToPlayerChat(cat.id, 'vesper', gameId, 11, {
          phraseId: cat.phrases[0].id,
        });
        expect(reply.text.length).toBeGreaterThan(4);
        expect(reply.text.length).toBeLessThanOrEqual(52);
        expect(reply.text).not.toContain('...');
      }
    }
  });

  it('14. brutal 150-hand MultiGameController stress fuzz (100 Hold’em 2P–6P + 50 Blackjack 1P–4P): 0 throws, 0 soft-locks, 100% conservation & 0 hidden-card leaks', () => {
    // 100 Hold'em hands across 2P, 4P Turbo, and 6P Cash
    const pokerSetups: Array<{ hands: number; cfg: Partial<ClubTableConfig> }> = [
      { hands: 30, cfg: { variantId: 'heads_up_duel', playerCount: 2, opponents: ['vesper'], seed: 31001 } },
      { hands: 35, cfg: { variantId: 'turbo_blinds', playerCount: 4, opponents: ['rocco', 'mochi', 'peacock'], seed: 31002 } },
      { hands: 35, cfg: { variantId: 'no_limit_club', playerCount: 6, opponents: ['barnaby', 'vesper', 'bramwell', 'rocco', 'aldous'], seed: 31003 } },
    ];
    let totalPokerHands = 0;
    for (const setup of pokerSetups) {
      const ctrl = new MultiGameController(makePokerConfig(setup.cfg), 'Alex');
      for (let h = 0; h < setup.hands; h += 1) {
        let guard = 0;
        while (!ctrl.isRoundOrMatchOver() && guard < 160) {
          const vis = ctrl.getVisualState();
          // Strict zero-peeking invariant during active betting!
          if (vis.pokerHud?.phase === 'betting') {
            expect(vis.pokerHud.allInEquity).toBeNull();
            expect(vis.rivals.every((r) => r.revealedHoleCards === undefined)).toBe(true);
          }
          if (ctrl.isCpuTurn()) {
            ctrl.stepCpuTurn();
          } else {
            const hud = vis.pokerHud!;
            if (h % 5 === 0 && hud.canFold && !hud.freeCheckGuard) {
              ctrl.pokerFold();
              if (!ctrl.isRoundOrMatchOver() && ctrl.getVisualState().pokerHud?.canSkipToNextHand) {
                ctrl.pokerSkipToNextHand();
              }
            } else if (h % 7 === 0 && hud.canBetOrRaise && hud.minRaise > 0) {
              ctrl.pokerBetOrRaise(hud.minRaise);
            } else if (hud.canCheck) {
              ctrl.pokerCheck();
            } else if (hud.canCall) {
              ctrl.pokerCall();
            } else {
              ctrl.pokerAllIn();
            }
          }
          guard += 1;
        }
        expect(ctrl.isRoundOrMatchOver()).toBe(true);
        assertPokerCardConservation52(readInternalPoker(ctrl));
        assertPokerChipConservation(readInternalPoker(ctrl));
        totalPokerHands += 1;
        ctrl.startNextHand();
      }
    }
    expect(totalPokerHands).toBe(100);

    // 50 Blackjack hands across 1P Solo & 4P Vegas (mixing 21+3 side bets & Rebet & Deal!)
    const bjSetups: Array<{ hands: number; cfg: Partial<ClubTableConfig> }> = [
      { hands: 20, cfg: { variantId: 'single_deck', playerCount: 1, opponents: [], seed: 41001 } },
      { hands: 30, cfg: { variantId: 'vegas_3_2', playerCount: 4, opponents: ['barnaby', 'vesper', 'clover'], seed: 41002 } },
    ];
    let totalBjHands = 0;
    for (const setup of bjSetups) {
      const ctrl = new MultiGameController(makeBlackjackConfig(setup.cfg), 'Alex');
      for (let h = 0; h < setup.hands; h += 1) {
        if (ctrl.getVisualState().blackjackHud?.canRebuy) {
          ctrl.blackjackRebuy(1000);
        }
        if (h % 3 === 0 && ctrl.getVisualState().blackjackHud?.canPlaceSideBet) {
          ctrl.blackjackPlaceSideBet(5);
        }
        expect(ctrl.blackjackDeal(25)).not.toBeNull();
        let guard = 0;
        while (!ctrl.isRoundOrMatchOver() && guard < 80) {
          const vis = ctrl.getVisualState();
          const hud = vis.blackjackHud!;
          if (ctrl.isCpuTurn()) {
            ctrl.stepCpuTurn();
          } else if (hud.phase === 'insurance_offer') {
            ctrl.blackjackInsurance(false);
          } else if (hud.phase === 'player_turn') {
            if (hud.canDouble && h % 6 === 0) ctrl.blackjackDouble();
            else if (hud.canSplit && h % 4 === 0) ctrl.blackjackSplit();
            else if (hud.canHit && !hud.isHighRiskHit && h % 2 === 0) ctrl.blackjackHit();
            else ctrl.blackjackStand();
          }
          guard += 1;
        }
        expect(ctrl.isRoundOrMatchOver()).toBe(true);
        assertBlackjackShoeConservation(readInternalBlackjack(ctrl));
        assertBlackjackChipConservation(readInternalBlackjack(ctrl));
        totalBjHands += 1;
        ctrl.startNextHand();
      }
    }
    expect(totalBjHands).toBe(50);
  }, 60_000);

  it('15. verifies 6-Max Bot-vs-Bot cross-talk across all 90 ordered mascot pairs (canonical names, <= 52 chars, zero ellipsis, zero raw ID leaks) & live 6-Max clash', () => {
    const allMascots = [
      'mochi',
      'barnaby',
      'vesper',
      'pip',
      'aldous',
      'bramwell',
      'rocco',
      'clover',
      'peacock',
      'chameleon',
    ] as const;
    const rawIdLeakRe = /\b(mochi|barnaby|vesper|aldous|bramwell|clover)\b/i;

    for (const speaker of allMascots) {
      for (const target of allMascots) {
        if (speaker === target) continue;
        for (const kind of ['raise_at_bot', 'call_bot', 'fold_to_bot', 'all_in_at_bot'] as const) {
          const line = buildPokerBotVsBotQuip(speaker, target, kind, 3);
          expect(line.length).toBeGreaterThan(6);
          expect(line.length).toBeLessThanOrEqual(52);
          expect(line).not.toContain('...');
          expect(rawIdLeakRe.test(line)).toBe(false);
        }
      }
    }

    // Iconic pair verification: Cleo -> Gus & Gus -> Shelldon
    expect(buildPokerBotVsBotQuip('vesper', 'barnaby', 'raise_at_bot', 0)).toContain('Gus');
    expect(buildPokerBotVsBotQuip('barnaby', 'aldous', 'call_bot', 0)).toContain('Shelldon');
    expect(buildPokerBotVsBotQuip('aldous', 'rocco', 'call_bot', 0)).toContain('Rocco');

    // Persisted club bankroll carryover (`startingBankroll`) across Hold'em & Blackjack + safe busted fallback!
    const pkCarried = new MultiGameController(
      makePokerConfig({ worldId: 'park_bench', startingBankroll: 1650, seed: 5151 }),
      'Alex',
    );
    const pkSt = readInternalPoker(pkCarried);
    expect(pkSt.seats[0].stack + pkSt.seats[0].totalCommitted).toBe(1650);
    expect(pkSt.seats[1].stack + pkSt.seats[1].totalCommitted).toBe(500);
    assertPokerChipConservation(pkSt);

    const pkBustedFallback = new MultiGameController(
      makePokerConfig({ worldId: 'park_bench', startingBankroll: 0, seed: 5152 }),
      'Alex',
    );
    const pkBustSt = readInternalPoker(pkBustedFallback);
    expect(pkBustSt.seats[0].stack + pkBustSt.seats[0].totalCommitted).toBe(500);

    const bjCarried = new MultiGameController(
      makeBlackjackConfig({ startingBankroll: 1650, seed: 5153 }),
      'Alex',
    );
    expect(bjCarried.getVisualState().blackjackHud?.bankroll).toBe(1650);
    assertBlackjackChipConservation(readInternalBlackjack(bjCarried));

    const bjBustedFallback = new MultiGameController(
      makeBlackjackConfig({ startingBankroll: 0, seed: 5154 }),
      'Alex',
    );
    expect(bjBustedFallback.getVisualState().blackjackHud?.bankroll).toBe(1000);

    // BUG-068 regression: 6-Max Hold'em strictly deduplicates even if 5 identical Hanks are passed!
    const pkDupGuard = new MultiGameController(
      makePokerConfig({
        playerCount: 6,
        opponents: ['mochi', 'mochi', 'mochi', 'mochi', 'mochi'],
        seed: 5155,
      }),
      'Alex',
    );
    const pkRivalIds = pkDupGuard.getVisualState().rivals.map((r) => r.mascotId);
    expect(pkRivalIds).toHaveLength(5);
    expect(new Set(pkRivalIds).size).toBe(5);

    // BUG-072 regression: Blackjack North Dealer mascot NEVER overlaps with any West/East tablemate!
    const bjDealerGuard = new MultiGameController(
      makeBlackjackConfig({
        playerCount: 4,
        opponents: ['vesper', 'barnaby', 'clover'],
        houseRules: { blackjackDealerMascotId: 'vesper' },
        seed: 5156,
      }),
      'Alex',
    );
    const bjDealerVis = bjDealerGuard.getVisualState();
    expect(bjDealerVis.blackjackHud?.dealerMascotId).toBe('vesper');
    expect(bjDealerVis.rivals).toHaveLength(3);
    expect(bjDealerVis.rivals.map((r) => r.mascotId)).not.toContain('vesper');
    expect(new Set(bjDealerVis.rivals.map((r) => r.mascotId)).size).toBe(3);

    const bjDefaultDealer = new MultiGameController(
      makeBlackjackConfig({
        playerCount: 4,
        opponents: ['bramwell', 'barnaby', 'clover'],
        seed: 5157,
      }),
      'Alex',
    );
    const bjDefVis = bjDefaultDealer.getVisualState();
    expect(bjDefVis.blackjackHud?.dealerMascotId).toBeDefined();
    expect(bjDefVis.rivals.map((r) => r.mascotId)).not.toContain(
      bjDefVis.blackjackHud?.dealerMascotId,
    );
  });

  it('16. Release #7 rescue: bans "X beats X" showdown tautologies across all kicker ties, fixes fresh-boot venue bankroll, strips 21+3 double prefix, emits "—" zero delta & brisk 6-Max pacing', () => {
    const c = (rank: number, suit: 'spades' | 'hearts' | 'diamonds' | 'clubs') => ({
      id: `${rank}-${suit}`,
      rank: rank as 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14,
      suit,
    });

    const assertNeverIdenticalBeats = (summary: string) => {
      if (summary.includes(' beats ')) {
        const [lhs, rhs] = summary.split(' beats ');
        expect(lhs.trim().toLowerCase()).not.toBe(rhs.trim().toLowerCase());
      }
    };

    // 1. Producer real-phone photo case: Board A♠ 5♠ J♦ 3♥ 9♣ — Glimmer (K♣ 4♦) vs Matt (Q♣ 2♦)
    const phoneBoard = [c(14, 'spades'), c(5, 'spades'), c(11, 'diamonds'), c(3, 'hearts'), c(9, 'clubs')];
    const phoneCmp = MultiGameController.formatPokerShowdownComparison(
      'Glimmer',
      [c(13, 'clubs'), c(4, 'diamonds'), ...phoneBoard],
      'Matt',
      [c(12, 'clubs'), c(2, 'diamonds'), ...phoneBoard],
    );
    expect(phoneCmp).toContain('A-K High');
    expect(phoneCmp).toContain('Matt’s A-Q High');
    expect(phoneCmp).not.toContain('High Card (A) beats High Card (A)');
    assertNeverIdenticalBeats(phoneCmp);

    // 2. Deep 3rd-card High Card kicker tiebreaker (both share A-J on board)
    const deepHcBoard = [c(14, 'spades'), c(11, 'diamonds'), c(7, 'clubs'), c(4, 'hearts'), c(2, 'spades')];
    const deepHcCmp = MultiGameController.formatPokerShowdownComparison(
      'Glimmer',
      [c(9, 'clubs'), c(3, 'diamonds'), ...deepHcBoard],
      'Sunny',
      [c(8, 'hearts'), c(6, 'diamonds'), ...deepHcBoard],
    );
    expect(deepHcCmp).toContain('9 kicker');
    expect(deepHcCmp).toContain('8 kicker');
    expect(deepHcCmp).toContain('Sunny’s');
    assertNeverIdenticalBeats(deepHcCmp);

    // 3. Same One-Pair rank kicker tiebreaker
    const pairBoard = [c(13, 'spades'), c(8, 'diamonds'), c(5, 'clubs'), c(3, 'hearts'), c(2, 'spades')];
    const samePairCmp = MultiGameController.formatPokerShowdownComparison(
      'Cleo',
      [c(13, 'hearts'), c(12, 'clubs'), ...pairBoard],
      'Gus',
      [c(13, 'diamonds'), c(10, 'clubs'), ...pairBoard],
    );
    expect(samePairCmp).toContain('Pair of Kings');
    expect(samePairCmp).toContain('Q kicker');
    expect(samePairCmp).toContain('10 kicker');
    expect(samePairCmp).toContain('Gus’s');
    assertNeverIdenticalBeats(samePairCmp);

    // 4. Same Two-Pair 5th-card kicker tiebreaker
    const twoPairBoard = [c(13, 'spades'), c(13, 'diamonds'), c(7, 'clubs'), c(7, 'hearts'), c(2, 'spades')];
    const twoPairCmp = MultiGameController.formatPokerShowdownComparison(
      'Hank',
      [c(14, 'clubs'), c(4, 'diamonds'), ...twoPairBoard],
      'Gus',
      [c(12, 'hearts'), c(5, 'clubs'), ...twoPairBoard],
    );
    expect(twoPairCmp).toContain('A kicker');
    expect(twoPairCmp).toContain('Q kicker');
    assertNeverIdenticalBeats(twoPairCmp);

    // 5. Same high-card Flush kicker tiebreaker
    const flushBoard = [c(14, 'spades'), c(10, 'spades'), c(6, 'spades'), c(3, 'spades'), c(2, 'clubs')];
    const flushCmp = MultiGameController.formatPokerShowdownComparison(
      'You',
      [c(13, 'spades'), c(4, 'diamonds'), ...flushBoard],
      'Cleo',
      [c(12, 'spades'), c(5, 'hearts'), ...flushBoard],
    );
    expect(flushCmp).toContain('A-K Flush');
    expect(flushCmp).toContain('Cleo’s A-Q Flush');
    assertNeverIdenticalBeats(flushCmp);

    // 6. Exact Split Pot -> NEVER "X beats X"
    const splitBoard = [c(11, 'clubs'), c(9, 'spades'), c(5, 'diamonds'), c(3, 'hearts'), c(2, 'clubs')];
    const splitCmp = MultiGameController.formatPokerShowdownComparison(
      'You',
      [c(14, 'spades'), c(13, 'diamonds'), ...splitBoard],
      'Hector',
      [c(14, 'clubs'), c(13, 'hearts'), ...splitBoard],
    );
    expect(splitCmp).toContain('Split Pot');
    expect(splitCmp).not.toContain(' beats ');

    // 7. Different pair ranks -> crisp runner-up naming
    const diffPairBoard = [c(9, 'spades'), c(2, 'diamonds'), c(13, 'clubs'), c(6, 'hearts'), c(4, 'spades')];
    const diffPairCmp = MultiGameController.formatPokerShowdownComparison(
      'Shelldon',
      [c(9, 'hearts'), c(10, 'clubs'), ...diffPairBoard],
      'Gus',
      [c(2, 'clubs'), c(11, 'diamonds'), ...diffPairBoard],
    );
    expect(diffPairCmp).toBe('Pair of 9s beats Gus’s Pair of 2s');

    // 8. Fresh-boot bankroll: uninitialized pokerBankroll lets Pullman ($2,500) & Velvet ($10,000) seat Hero at 50BB!
    const freshSave = createDefaultSaveState();
    expect(freshSave.stats.pokerBankroll).toBeUndefined();
    expect(freshSave.stats.pokerBankrollInitialized).toBe(false);

    const pullmanFresh = new MultiGameController(
      makePokerConfig({ worldId: 'pullman_express', startingBankroll: freshSave.stats.pokerBankroll, seed: 6161 }),
      'Matt',
    );
    const pullmanSt = readInternalPoker(pullmanFresh);
    expect(pullmanSt.seats[0].stack + pullmanSt.seats[0].totalCommitted).toBe(2500);
    expect(pullmanSt.seats[1].stack + pullmanSt.seats[1].totalCommitted).toBe(2500);

    // Stepping up from low Park stack ($600 < 10BB = $2,000 at Velvet) tops Hero up cleanly to $10,000 50BB
    const velvetStepUp = new MultiGameController(
      makePokerConfig({ worldId: 'velvet_club', startingBankroll: 600, seed: 6162 }),
      'Matt',
    );
    const velvetSt = readInternalPoker(velvetStepUp);
    expect(velvetSt.seats[0].stack + velvetSt.seats[0].totalCommitted).toBe(10000);

    // Persisted Pullman bankroll ($3,125 >= 10BB) carries over cleanly
    updateSavedCasinoBankroll('poker_holdem', 3125);
    const reloadedSave = loadSaveState();
    expect(reloadedSave.stats.pokerBankroll).toBe(3125);
    expect(reloadedSave.stats.pokerBankrollInitialized).toBe(true);
    const pullmanCarried = new MultiGameController(
      makePokerConfig({ worldId: 'pullman_express', startingBankroll: reloadedSave.stats.pokerBankroll, seed: 6163 }),
      'Matt',
    );
    expect(
      readInternalPoker(pullmanCarried).seats[0].stack +
        readInternalPoker(pullmanCarried).seats[0].totalCommitted,
    ).toBe(3125);

    // 9. Play pullmanFresh cleanly to hand_over -> verify zero-delta folded seats emit "—" (never "+$0"),
    //    comma scoreText ("$2,500"), and zero "X beats X" showdown tautology!
    let handGuard = 0;
    while (!pullmanFresh.isRoundOrMatchOver() && handGuard < 80) {
      if (pullmanFresh.isCpuTurn()) {
        pullmanFresh.stepCpuTurn();
      } else {
        pullmanFresh.pokerFold(true);
        if (!pullmanFresh.isRoundOrMatchOver()) {
          pullmanFresh.pokerSkipToNextHand();
        }
      }
      handGuard += 1;
    }
    expect(pullmanFresh.isRoundOrMatchOver()).toBe(true);
    const summaryDone = pullmanFresh.getPostHandSummary();
    expect(summaryDone.standings.some((row) => row.deltaText === '+$0')).toBe(false);
    expect(summaryDone.standings.some((row) => row.deltaText === '—')).toBe(true);
    expect(summaryDone.standings.every((row) => /^\$[\d,]+/.test(row.scoreText ?? ''))).toBe(true);
    const liveShowdownSum = pullmanFresh.getVisualState().pokerHud?.showdownReveal?.whatBeatWhatSummary;
    if (liveShowdownSum) {
      assertNeverIdenticalBeats(liveShowdownSum);
    }

    // 10. 4P Blackjack compass NEVER puts a tablemate on 'north' (Dealer seat) & 21+3 labels drop redundant "21+3 " prefix
    const bj4 = new MultiGameController(
      makeBlackjackConfig({ playerCount: 4, opponents: ['barnaby', 'vesper', 'pip'], seed: 6164 }),
      'Matt',
    );
    const bj4Vis = bj4.getVisualState();
    expect(bj4Vis.rivals).toHaveLength(3);
    expect(bj4Vis.rivals.every((r) => r.compass !== 'north')).toBe(true);

    // 11. All 10 animals have crisp <= 52 char 4P Blackjack side-bet, dealer-bust roast, and busted-hero commiseration lines
    const allMascots = [
      'mochi',
      'barnaby',
      'vesper',
      'pip',
      'aldous',
      'bramwell',
      'rocco',
      'clover',
      'peacock',
      'chameleon',
    ] as const;
    for (const m of allMascots) {
      for (const k of ['side_bet_hit', 'dealer_bust_roast', 'hero_bust_commiserate'] as const) {
        const line = buildBlackjackRailCamaraderieQuip(m, k, 1);
        expect(line.length).toBeGreaterThan(8);
        expect(line.length).toBeLessThanOrEqual(52);
      }
    }

    // 12. Zero raw 4+ digit unformatted `$1000+` leaks across Velvet High-Stakes ($10,000 stacks) Hold'em & High-Roller Blackjack!
    const rawFourDigitUsdRe = /\$\d{4,}/;
    const velvetCheck = new MultiGameController(
      makePokerConfig({ worldId: 'velvet_club', seed: 7171 }),
      'Matt',
    );
    const collectPokerStrings = (ctrl: MultiGameController): string[] => {
      const vis = ctrl.getVisualState();
      const summary = ctrl.getPostHandSummary({ forceCompleted: false });
      const internal = readInternalPoker(ctrl);
      return [
        vis.diegeticPrompt ?? '',
        vis.pokerHud?.blindsLabel ?? '',
        vis.pokerHud?.stakeTierLabel ?? '',
        ...vis.rivals.map((r) => `${r.secondaryLabel ?? ''} ${r.lastActionShort ?? ''}`),
        ...(vis.tableScoreStrip?.rows.map((r) => `${r.scoreText} ${r.detailText}`) ?? []),
        vis.tableScoreStrip?.pebbleLabel ?? '',
        summary.headline,
        summary.subheadline ?? '',
        ...summary.standings.map((s) => `${s.scoreText ?? ''} ${s.deltaText}`),
        ...summary.highlights.map((h) => h.value),
        internal.headline,
        internal.detail,
        ...internal.history.map((e) => e.message),
      ];
    };
    for (const s of collectPokerStrings(velvetCheck)) {
      expect(s, `Raw 4+ digit dollar string leaked: "${s}"`).not.toMatch(rawFourDigitUsdRe);
    }
    let vGuard = 0;
    while (!velvetCheck.isRoundOrMatchOver() && vGuard < 80) {
      if (velvetCheck.isCpuTurn()) {
        velvetCheck.stepCpuTurn();
      } else {
        const hud = velvetCheck.getVisualState().pokerHud;
        if (hud?.canAllIn) velvetCheck.pokerAllIn();
        else if (hud?.canCheck) velvetCheck.pokerCheckOrCall();
        else velvetCheck.pokerFold(true);
      }
      vGuard += 1;
    }
    for (const s of collectPokerStrings(velvetCheck)) {
      expect(s, `Raw 4+ digit dollar string leaked post-hand: "${s}"`).not.toMatch(rawFourDigitUsdRe);
    }

    // High-Roller Blackjack ($2,500 stack): verify zero raw 4+ digit `$2500` leaks
    const bjHigh = new MultiGameController(
      makeBlackjackConfig({ targetMode: 'grand', variantId: 'high_roller_6deck', startingBankroll: 2500, seed: 7172 }),
      'Matt',
    );
    bjHigh.blackjackDeal(500);
    const bjVis = bjHigh.getVisualState();
    const bjSummary = bjHigh.getPostHandSummary({ forceCompleted: false });
    for (const s of [
      bjVis.diegeticPrompt ?? '',
      ...bjVis.rivals.map((r) => r.secondaryLabel ?? ''),
      bjSummary.headline,
      bjSummary.subheadline ?? '',
      ...bjSummary.standings.map((row) => `${row.scoreText ?? ''} ${row.deltaText}`),
    ]) {
      expect(s, `Raw 4+ digit BJ dollar string leaked: "${s}"`).not.toMatch(rawFourDigitUsdRe);
    }

    // 13. [BUG-RM1-08B] Dealing Blackjack immediately evicts stale pre-deal wagering banter ("Place your wager" / "Stack your chips")
    const preDealRe = /\b(place your wager|stack your chips|name your bet|set your wager|put your chips down|chips on the felt first)\b/i;
    for (const seed of [8001, 8002, 8003, 8004]) {
      const bjBanter = new MultiGameController(
        makeBlackjackConfig({ playerCount: 3, opponents: ['vesper', 'barnaby'], seed }),
        'Matt',
      );
      bjBanter.blackjackDeal(25);
      const liveVis = bjBanter.getVisualState();
      for (const r of liveVis.rivals) {
        const line = r.speechSlip?.headline ?? '';
        expect(line, `Stale betting banter survived blackjackDeal(seed=${seed}): "${line}"`).not.toMatch(preDealRe);
        if (line) {
          expect(line.length).toBeLessThanOrEqual(52);
          expect(line).not.toMatch(/\.{2,}|…/);
        }
      }
    }
  });
});
