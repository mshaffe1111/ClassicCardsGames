import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../../src/core/rng';
import type { Card, MascotId, Rank } from '../../src/core/types';
import { getBlackjackDealerBustPct } from '../../src/games/BroadcastTelemetryEngine';
import type { PokerBlackjackVisualState } from '../../src/scene/DirectorVisualContract';
import {
  applyBlackjackAction,
  assertBlackjackChipConservation,
  assertBlackjackShoeConservation,
  buildBlackjackShoeCards,
  chooseBlackjackTablemateAction,
  chooseBlackjackTablemateBet,
  chooseBlackjackTablemateInsurance,
  computeVegasBasicStrategyAction,
  createBlackjackState,
  evaluateBlackjackHand,
  getBlackjackLegalActions,
  resolveAllBlackjackTablemates,
  resolveTablemateInsuranceOffers,
  settleBlackjackHand,
  stepBlackjackTablemate,
  toBlackjackBroadcastSnapshot,
  toBlackjackCpuPublicView,
  toBlackjackSceneVisual,
  withStackedShoeTop,
  type BlackjackState,
} from '../../src/games/blackjack';

function c(rank: Rank, suit: Card['suit'] = 'spades', idSuffix = '0'): Card {
  return { id: `d${idSuffix}-${suit}-${rank}`, suit, rank };
}

/**
 * Helper for single-seat (0 tablemates) deal stacking:
 * Deal order is Round 1 [Human1, DealerUp], Round 2 [Human2, DealerHole], followed by subsequent draws.
 */
function stackHeadsUpDeal(
  state: BlackjackState,
  humanCards: [Rank, Rank],
  dealerCards: [Rank, Rank],
  nextDraws: Rank[] = [],
): BlackjackState {
  const order: Array<{ rank: Rank }> = [
    { rank: humanCards[0] },
    { rank: dealerCards[0] },
    { rank: humanCards[1] },
    { rank: dealerCards[1] },
    ...nextDraws.map((rank) => ({ rank })),
  ];
  return withStackedShoeTop(state, order);
}

describe('Casino Blackjack Pure Engine, Fair Tablemate AI & Broadcast Adapter', () => {
  // -------------------------------------------------------------------------
  // 1. Exact Multi-Ace Hand Evaluation
  // -------------------------------------------------------------------------
  describe('evaluateBlackjackHand (Multi-Ace Soft/Hard & Natural BJ)', () => {
    it('evaluates multi-Ace combinations and split-hand non-natural 21 accurately', () => {
      // A + A = Soft 12
      expect(evaluateBlackjackHand([c(14, 'spades', '0'), c(14, 'hearts', '0')])).toEqual({
        total: 12,
        isSoft: true,
        isBust: false,
        isNaturalBlackjack: false,
      });

      // A + A + 9 = Soft 21 (3 cards -> NOT Natural)
      expect(
        evaluateBlackjackHand([c(14, 'spades', '0'), c(14, 'hearts', '0'), c(9, 'clubs', '0')]),
      ).toEqual({
        total: 21,
        isSoft: true,
        isBust: false,
        isNaturalBlackjack: false,
      });

      // A + A + 10 = Hard 12
      expect(
        evaluateBlackjackHand([c(14, 'spades', '0'), c(14, 'hearts', '0'), c(10, 'diamonds', '0')]),
      ).toEqual({
        total: 12,
        isSoft: false,
        isBust: false,
        isNaturalBlackjack: false,
      });

      // A + A + A + 8 = Soft 21; A + A + A + 9 = Hard 12
      expect(
        evaluateBlackjackHand([
          c(14, 'spades', '0'),
          c(14, 'hearts', '0'),
          c(14, 'clubs', '0'),
          c(8, 'diamonds', '0'),
        ]),
      ).toEqual({
        total: 21,
        isSoft: true,
        isBust: false,
        isNaturalBlackjack: false,
      });

      expect(
        evaluateBlackjackHand([
          c(14, 'spades', '0'),
          c(14, 'hearts', '0'),
          c(14, 'clubs', '0'),
          c(9, 'diamonds', '0'),
        ]),
      ).toEqual({
        total: 12,
        isSoft: false,
        isBust: false,
        isNaturalBlackjack: false,
      });

      // Unsplit A + K = Natural 21
      expect(evaluateBlackjackHand([c(14, 'spades', '0'), c(13, 'hearts', '0')], false)).toEqual({
        total: 21,
        isSoft: true,
        isBust: false,
        isNaturalBlackjack: true,
      });

      // Split A + K = non-natural 21
      expect(evaluateBlackjackHand([c(14, 'spades', '0'), c(13, 'hearts', '0')], true)).toEqual({
        total: 21,
        isSoft: true,
        isBust: false,
        isNaturalBlackjack: false,
      });

      // Bust
      expect(
        evaluateBlackjackHand([c(13, 'spades', '0'), c(12, 'hearts', '0'), c(5, 'clubs', '0')]),
      ).toEqual({
        total: 25,
        isSoft: false,
        isBust: true,
        isNaturalBlackjack: false,
      });
    });
  });

  // -------------------------------------------------------------------------
  // 2. S17 vs H17 Dealer Soft-17 Resolution & Dead-Hand No-Draw Optimization
  // -------------------------------------------------------------------------
  describe('Dealer Resolution: S17 vs H17 & All-Bust No-Waste Rule', () => {
    it('stands on Soft 17 (A+6) under S17 and hits Soft 17 under H17', () => {
      // S17: Human 10+8 (18) vs Dealer A+6 (Soft 17), next shoe card 3
      let s17 = createBlackjackState({ deckCount: 6, ruleSet: 's17', seed: 101, defaultBet: 10 });
      s17 = stackHeadsUpDeal(s17, [10, 8], [6, 14], [3]);
      s17 = applyBlackjackAction(s17, { type: 'DEAL_HAND' });
      s17 = applyBlackjackAction(s17, { type: 'STAND' });

      expect(s17.phase).toBe('hand_over');
      expect(s17.dealerHoleRevealed).toBe(true);
      expect(s17.dealerCards).toHaveLength(2);
      expect(evaluateBlackjackHand(s17.dealerCards)).toMatchObject({ total: 17, isSoft: true });
      expect(s17.humanHands[0].outcome).toBe('win');
      expect(s17.humanHands[0].netPayoutChips).toBe(10);
      assertBlackjackShoeConservation(s17);
      assertBlackjackChipConservation(s17);

      // H17: Identical deal — Dealer MUST hit Soft 17, draw 3 -> Soft 20, beating Human 18
      let h17 = createBlackjackState({ deckCount: 6, ruleSet: 'h17', seed: 101, defaultBet: 10 });
      h17 = stackHeadsUpDeal(h17, [10, 8], [6, 14], [3]);
      h17 = applyBlackjackAction(h17, { type: 'DEAL_HAND' });
      h17 = applyBlackjackAction(h17, { type: 'STAND' });

      expect(h17.phase).toBe('hand_over');
      expect(h17.dealerHoleRevealed).toBe(true);
      expect(h17.dealerCards).toHaveLength(3);
      expect(evaluateBlackjackHand(h17.dealerCards)).toMatchObject({ total: 20, isSoft: true });
      expect(h17.humanHands[0].outcome).toBe('lose');
      expect(h17.humanHands[0].netPayoutChips).toBe(-10);
      assertBlackjackShoeConservation(h17);
      assertBlackjackChipConservation(h17);

      // H17 Soft 17 drawing a 10 -> Hard 17 MUST stop (does NOT hit Hard 17)
      let h17HardStop = createBlackjackState({ deckCount: 6, ruleSet: 'h17', seed: 102, defaultBet: 10 });
      h17HardStop = stackHeadsUpDeal(h17HardStop, [10, 8], [6, 14], [10, 4]);
      h17HardStop = applyBlackjackAction(h17HardStop, { type: 'DEAL_HAND' });
      h17HardStop = applyBlackjackAction(h17HardStop, { type: 'STAND' });
      expect(h17HardStop.dealerCards).toHaveLength(3);
      expect(evaluateBlackjackHand(h17HardStop.dealerCards)).toMatchObject({
        total: 17,
        isSoft: false,
      });
      assertBlackjackShoeConservation(h17HardStop);
      assertBlackjackChipConservation(h17HardStop);
    });

    it('reveals dealer hole card WITHOUT drawing shoe cards when all live hands busted', () => {
      let state = createBlackjackState({ deckCount: 6, ruleSet: 's17', seed: 103, defaultBet: 10 });
      state = stackHeadsUpDeal(state, [10, 6], [5, 7], [10, 9]);
      state = applyBlackjackAction(state, { type: 'DEAL_HAND' });
      const remainingBeforeBust = state.shoe.length;

      state = applyBlackjackAction(state, { type: 'HIT' }); // Human draws 10 -> 26 bust
      expect(state.phase).toBe('hand_over');
      expect(state.dealerHoleRevealed).toBe(true);
      expect(state.dealerCards).toHaveLength(2); // Dealer holds 12, does NOT hit!
      expect(state.shoe.length).toBe(remainingBeforeBust - 1); // Only human's hit card drawn
      expect(state.humanHands[0].status).toBe('busted');
      expect(state.humanHands[0].outcome).toBe('bust');
      expect(state.humanHands[0].netPayoutChips).toBe(-10);
      assertBlackjackShoeConservation(state);
      assertBlackjackChipConservation(state);
    });
  });

  // -------------------------------------------------------------------------
  // 3. 3:2 vs 6:5 Natural Blackjack Payout (Even & Odd Wagers)
  // -------------------------------------------------------------------------
  describe('Natural Blackjack Payouts: 3:2 vs 6:5', () => {
    it('pays +$15 on $10 under 3:2 and +$12 on $10 under 6:5 (and exact half-chips on $5)', () => {
      // 3:2 on $10 -> +$15
      let bj32 = createBlackjackState({
        deckCount: 6,
        payoutRatio: '3:2',
        startingBankroll: 1000,
        defaultBet: 10,
        seed: 201,
      });
      bj32 = stackHeadsUpDeal(bj32, [14, 13], [9, 8]);
      bj32 = applyBlackjackAction(bj32, { type: 'DEAL_HAND' });

      expect(bj32.phase).toBe('hand_over');
      expect(bj32.humanHands[0].isNaturalBlackjack).toBe(true);
      expect(bj32.humanHands[0].status).toBe('blackjack');
      expect(bj32.humanHands[0].outcome).toBe('blackjack');
      expect(bj32.humanHands[0].netPayoutChips).toBe(15);
      expect(bj32.humanBankrollChips).toBe(1015);
      expect(bj32.houseNetChips).toBe(-15);
      assertBlackjackShoeConservation(bj32);
      assertBlackjackChipConservation(bj32);

      // 6:5 on $10 -> +$12
      let bj65 = createBlackjackState({
        deckCount: 6,
        payoutRatio: '6:5',
        startingBankroll: 1000,
        defaultBet: 10,
        seed: 202,
      });
      bj65 = stackHeadsUpDeal(bj65, [14, 12], [7, 10]);
      bj65 = applyBlackjackAction(bj65, { type: 'DEAL_HAND' });

      expect(bj65.phase).toBe('hand_over');
      expect(bj65.humanHands[0].outcome).toBe('blackjack');
      expect(bj65.humanHands[0].netPayoutChips).toBe(12);
      expect(bj65.humanBankrollChips).toBe(1012);
      expect(bj65.houseNetChips).toBe(-12);
      assertBlackjackShoeConservation(bj65);
      assertBlackjackChipConservation(bj65);

      // Odd $5 bet: 3:2 pays +$7.5, 6:5 pays +$6
      let odd32 = createBlackjackState({
        deckCount: 6,
        payoutRatio: '3:2',
        startingBankroll: 500,
        seed: 203,
      });
      odd32 = stackHeadsUpDeal(odd32, [14, 11], [8, 9]);
      odd32 = applyBlackjackAction(odd32, { type: 'PLACE_BET', amountChips: 5 });
      odd32 = applyBlackjackAction(odd32, { type: 'DEAL_HAND' });
      expect(odd32.humanHands[0].netPayoutChips).toBe(7.5);
      expect(odd32.humanBankrollChips).toBe(507.5);
      assertBlackjackChipConservation(odd32);

      let odd65 = createBlackjackState({
        deckCount: 6,
        payoutRatio: '6:5',
        startingBankroll: 500,
        seed: 204,
      });
      odd65 = stackHeadsUpDeal(odd65, [14, 11], [8, 9]);
      odd65 = applyBlackjackAction(odd65, { type: 'DEAL_HAND', betChips: 5 });
      expect(odd65.humanHands[0].netPayoutChips).toBe(6);
      expect(odd65.humanBankrollChips).toBe(506);
      assertBlackjackChipConservation(odd65);
    });
  });

  // -------------------------------------------------------------------------
  // 4. Split Aces & Non-Natural Split 21
  // -------------------------------------------------------------------------
  describe('Split Aces & Non-Natural Split 21', () => {
    it('gives Split Aces strictly 1 card each, forbids hit/double, and pays split A+K at 1:1 (NOT 3:2)', () => {
      let state = createBlackjackState({
        deckCount: 6,
        payoutRatio: '3:2',
        resplitAces: false,
        startingBankroll: 1000,
        defaultBet: 10,
        seed: 301,
      });
      // Human gets A, A; Dealer gets 9, 10 (19); Split draws: K onto Hand 0 (21), 7 onto Hand 1 (18)
      state = stackHeadsUpDeal(state, [14, 14], [9, 10], [13, 7]);
      state = applyBlackjackAction(state, { type: 'DEAL_HAND' });

      expect(state.phase).toBe('player_turn');
      expect(getBlackjackLegalActions(state).canSplit).toBe(true);

      state = applyBlackjackAction(state, { type: 'SPLIT' });

      // Both Split Aces immediately auto-stand after 1 card each -> dealer reveals 19 -> hand_over
      expect(state.phase).toBe('hand_over');
      expect(state.humanHands).toHaveLength(2);

      const h0 = state.humanHands[0];
      const h1 = state.humanHands[1];

      expect(h0.cards).toHaveLength(2);
      expect(h1.cards).toHaveLength(2);
      expect(h0.isSplitAce).toBe(true);
      expect(h1.isSplitAce).toBe(true);
      expect(h0.isFromSplit).toBe(true);
      expect(h1.isFromSplit).toBe(true);
      expect(h0.status).toBe('stood');
      expect(h1.status).toBe('stood');

      // Hand 0 is A + K = 21 from split -> NOT Natural BJ -> pays +$10 (1:1), NEVER +$15 (3:2)!
      expect(h0.total).toBe(21);
      expect(h0.isNaturalBlackjack).toBe(false);
      expect(h0.outcome).toBe('win');
      expect(h0.netPayoutChips).toBe(10);

      // Hand 1 is A + 7 = 18 vs Dealer 19 -> loses -$10
      expect(h1.total).toBe(18);
      expect(h1.outcome).toBe('lose');
      expect(h1.netPayoutChips).toBe(-10);

      // Net = 0 (bankroll returns to 1000)
      expect(state.humanBankrollChips).toBe(1000);
      expect(state.houseNetChips).toBe(0);

      const legal = getBlackjackLegalActions(state);
      expect(legal.canHit).toBe(false);
      expect(legal.canDouble).toBe(false);
      expect(() => applyBlackjackAction(state, { type: 'HIT' })).toThrow(/Illegal HIT/);
      expect(() => applyBlackjackAction(state, { type: 'DOUBLE' })).toThrow(/Illegal DOUBLE/);

      // Direct settlement check: Split A+K (non-natural 21) LOSES to Dealer Natural Blackjack
      const splitVsDealerBj = settleBlackjackHand(
        { betChips: 10, total: 21, isNaturalBlackjack: false, status: 'stood' },
        { total: 21, isSoft: true, isBust: false, isNaturalBlackjack: true },
        '3:2',
      );
      expect(splitVsDealerBj).toEqual({ outcome: 'lose', netPayoutChips: -10 });

      assertBlackjackShoeConservation(state);
      assertBlackjackChipConservation(state);
    });

    it('when resplitAces is true and a 3rd Ace is drawn, allows ONLY Split or Stand (NEVER Hit/Double)', () => {
      let state = createBlackjackState({
        deckCount: 6,
        resplitAces: true,
        startingBankroll: 1000,
        defaultBet: 10,
        seed: 302,
      });
      // Human A, A vs Dealer 9, 8; Split draws: Ace on Hand 0, 9 on Hand 1; Resplit draws: 10, 8
      state = stackHeadsUpDeal(state, [14, 14], [9, 8], [14, 9, 10, 8]);
      state = applyBlackjackAction(state, { type: 'DEAL_HAND' });
      state = applyBlackjackAction(state, { type: 'SPLIT' });

      expect(state.phase).toBe('player_turn');
      expect(state.activeSplitIndex).toBe(0);
      const legal = getBlackjackLegalActions(state);
      expect(legal.canSplit).toBe(true);
      expect(legal.canStand).toBe(true);
      expect(legal.canHit).toBe(false);
      expect(legal.canDouble).toBe(false);
      expect(legal.canSurrender).toBe(false);
      expect(() => applyBlackjackAction(state, { type: 'HIT' })).toThrow(/Illegal HIT/);
      expect(() => applyBlackjackAction(state, { type: 'DOUBLE' })).toThrow(/Illegal DOUBLE/);

      // Resplit to 3 Ace hands -> all 3 receive strictly 1 card and auto-stand
      state = applyBlackjackAction(state, { type: 'SPLIT' });
      expect(state.phase).toBe('hand_over');
      expect(state.humanHands).toHaveLength(3);
      for (const h of state.humanHands) {
        expect(h.cards).toHaveLength(2);
        expect(h.isSplitAce).toBe(true);
        expect(h.isNaturalBlackjack).toBe(false);
      }
      assertBlackjackShoeConservation(state);
      assertBlackjackChipConservation(state);
    });
  });

  // -------------------------------------------------------------------------
  // 5. Multi-Split (4 Hands 0..3), Mismatched 10-Value Split & Double After Split
  // -------------------------------------------------------------------------
  describe('Multi-Split (0..3) & Double After Split (doubleDownCardId)', () => {
    it('tracks activeSplitIndex cleanly across 0 -> 1 -> 2 -> 3, DAS doubleDownCardId, and matches sceneVisual 1:1', () => {
      let state = createBlackjackState({
        deckCount: 6,
        allowDoubleAfterSplit: true,
        maxSplitHands: 4,
        startingBankroll: 1000,
        defaultBet: 10,
        seed: 401,
      });
      // Initial: Human 8, 8 vs Dealer 6, 10 (16)
      // Split 1 draws: 8 (Hand 0 -> [8,8]), 8 (Hand 1 -> [8,8])
      // Split 2 on Hand 0 draws: 3 (Hand 0 -> [8,3]=11), 10 (Hand 1 -> [8,10]=18) [old Hand 1 shifts to Hand 2: [8,8]]
      // Double on Hand 0 draws: 10 (Hand 0 -> [8,3,10]=21, doubleDownCardId set!)
      // Stand on Hand 1 -> advances to Hand 2 ([8,8])
      // Split 3 on Hand 2 draws: 9 (Hand 2 -> [8,9]=17), 8 (Hand 3 -> [8,8]=16, CANNOT split further since 4 hands!)
      // Stand Hand 2, Stand Hand 3 -> Dealer draws 10 -> busts at 26!
      state = stackHeadsUpDeal(state, [8, 8], [6, 10], [8, 8, 3, 10, 10, 9, 8, 10]);
      state = applyBlackjackAction(state, { type: 'DEAL_HAND' });

      // Split 1 -> 2 hands
      state = applyBlackjackAction(state, { type: 'SPLIT' });
      expect(state.humanHands).toHaveLength(2);
      expect(state.activeSplitIndex).toBe(0);
      assertBlackjackShoeConservation(state);
      assertBlackjackChipConservation(state);

      // Split 2 on Hand 0 -> 3 hands
      state = applyBlackjackAction(state, { type: 'SPLIT' });
      expect(state.humanHands).toHaveLength(3);
      expect(state.activeSplitIndex).toBe(0);
      expect(state.humanHands[0].total).toBe(11);
      expect(getBlackjackLegalActions(state).canDouble).toBe(true);
      expect(getBlackjackLegalActions(state).canSurrender).toBe(false); // Never surrender after split

      // Double After Split on Hand 0
      const expectedDoubleCardId = state.shoe[state.shoe.length - 1].id;
      state = applyBlackjackAction(state, { type: 'DOUBLE' });
      expect(state.humanHands[0].betChips).toBe(20);
      expect(state.humanHands[0].cards).toHaveLength(3);
      expect(state.humanHands[0].doubleDownCardId).toBe(expectedDoubleCardId);
      expect(state.humanHands[0].status).toBe('doubled');
      expect(state.activeSplitIndex).toBe(1);

      let snap = toBlackjackBroadcastSnapshot(state);
      expect(snap.activeSplitIndex).toBe(1);
      expect(snap.sceneVisual.blackjackSplitHands?.[0].doubleDownCardId).toBe(expectedDoubleCardId);
      expect(snap.sceneVisual.blackjackSplitHands?.[0].isActive).toBe(false);
      expect(snap.sceneVisual.blackjackSplitHands?.[1].isActive).toBe(true);
      expect(snap.sceneVisual.blackjackSplitHands?.[2].isActive).toBe(false);

      // Stand Hand 1 -> advance to Hand 2
      state = applyBlackjackAction(state, { type: 'STAND' });
      expect(state.activeSplitIndex).toBe(2);

      // Split 3 on Hand 2 -> 4 hands (0..3)
      state = applyBlackjackAction(state, { type: 'SPLIT' });
      expect(state.humanHands).toHaveLength(4);
      expect(state.humanHands.map((h) => h.handIndex)).toEqual([0, 1, 2, 3]);
      expect(state.activeSplitIndex).toBe(2);
      expect(getBlackjackLegalActions(state).canSplit).toBe(false);

      // Stand Hand 2 -> advance to Hand 3 ([8, 8], still cannot split beyond 4!)
      state = applyBlackjackAction(state, { type: 'STAND' });
      expect(state.activeSplitIndex).toBe(3);
      expect(getBlackjackLegalActions(state).canSplit).toBe(false);
      expect(() => applyBlackjackAction(state, { type: 'SPLIT' })).toThrow(/Illegal SPLIT/);

      snap = toBlackjackBroadcastSnapshot(state);
      expect(snap.sceneVisual.blackjackSplitHands).toHaveLength(4);
      expect(snap.sceneVisual.blackjackSplitHands?.map((h) => h.handIndex)).toEqual([0, 1, 2, 3]);
      expect(snap.sceneVisual.blackjackSplitHands?.[3].isActive).toBe(true);

      // Stand Hand 3 -> Dealer busts at 26 -> all 4 hands win!
      state = applyBlackjackAction(state, { type: 'STAND' });
      expect(state.phase).toBe('hand_over');
      expect(state.humanHands.map((h) => h.netPayoutChips)).toEqual([20, 10, 10, 10]);
      expect(state.humanBankrollChips).toBe(1050);
      expect(state.houseNetChips).toBe(-50);

      assertBlackjackShoeConservation(state);
      assertBlackjackChipConservation(state);
    });

    it('allows splitting mismatched 10-value cards (J+K) and blocks Double After Split when NDAS', () => {
      let state = createBlackjackState({
        deckCount: 6,
        allowDoubleAfterSplit: false,
        defaultBet: 10,
        seed: 402,
      });
      state = stackHeadsUpDeal(state, [11, 13], [6, 10], [5, 7, 10]);
      state = applyBlackjackAction(state, { type: 'DEAL_HAND' });

      expect(getBlackjackLegalActions(state).canSplit).toBe(true);
      state = applyBlackjackAction(state, { type: 'SPLIT' });
      expect(state.humanHands).toHaveLength(2);
      expect(getBlackjackLegalActions(state).canDouble).toBe(false);
      expect(() => applyBlackjackAction(state, { type: 'DOUBLE' })).toThrow(/Illegal DOUBLE/);

      assertBlackjackShoeConservation(state);
      assertBlackjackChipConservation(state);
    });
  });

  // -------------------------------------------------------------------------
  // 6. Dealer Peek (Ace & 10-Value), Insurance (2:1), Even Money (1:1), Late Surrender
  // -------------------------------------------------------------------------
  describe('Dealer Peek, Insurance (2:1), Even Money (1:1) & Late Surrender', () => {
    it('offers Insurance on Dealer Ace, pays 2:1 on Dealer Natural BJ, and settles immediately', () => {
      let state = createBlackjackState({
        deckCount: 6,
        startingBankroll: 1000,
        defaultBet: 10,
        seed: 501,
      });
      state = stackHeadsUpDeal(state, [10, 8], [14, 13]);
      state = applyBlackjackAction(state, { type: 'DEAL_HAND' });

      expect(state.phase).toBe('insurance_offer');
      expect(state.dealerPeekBeat).toBe('peeking_ace');
      expect(state.dealerHoleRevealed).toBe(false);

      const preSnap = toBlackjackBroadcastSnapshot(state);
      expect(preSnap.dealerTotal).toBeNull();
      expect(preSnap.dealerIsSoft).toBe(false);
      expect(preSnap.legalActions.canTakeInsurance).toBe(true);
      expect(preSnap.legalActions.canTakeEvenMoney).toBe(false);
      expect(preSnap.legalActions.insuranceCostChips).toBe(5);
      expect(preSnap.sceneVisual.blackjackInsuranceActive).toBe(true);
      expect(preSnap.sceneVisual.blackjackShoe?.dealerPeekingHoleCard).toBe(true);

      // Take $5 Insurance -> Dealer reveals Natural BJ -> Main loses -$10, Insurance wins +$10 (2:1)
      state = applyBlackjackAction(state, { type: 'TAKE_INSURANCE' });
      expect(state.phase).toBe('hand_over');
      expect(state.dealerPeekBeat).toBe('dealer_blackjack_reveal');
      expect(state.dealerHoleRevealed).toBe(true);
      expect(state.humanHands[0].outcome).toBe('lose');
      expect(state.humanHands[0].netPayoutChips).toBe(-10);
      expect(state.humanInsuranceNetPayoutChips).toBe(10);
      expect(state.humanBankrollChips).toBe(1000);
      expect(state.houseNetChips).toBe(0);

      assertBlackjackShoeConservation(state);
      assertBlackjackChipConservation(state);
    });

    it('sweeps lost Insurance to house on safe_continue when Dealer Ace has no BJ', () => {
      let state = createBlackjackState({
        deckCount: 6,
        startingBankroll: 1000,
        defaultBet: 10,
        seed: 502,
      });
      state = stackHeadsUpDeal(state, [10, 9], [14, 7]); // Dealer has Soft 18
      state = applyBlackjackAction(state, { type: 'DEAL_HAND' });
      state = applyBlackjackAction(state, { type: 'TAKE_INSURANCE' });

      expect(state.phase).toBe('player_turn');
      expect(state.dealerPeekBeat).toBe('safe_continue');
      expect(state.dealerHoleRevealed).toBe(false);
      expect(state.humanInsuranceNetPayoutChips).toBe(-5);
      expect(state.houseNetChips).toBe(5);
      expect(toBlackjackSceneVisual(state).blackjackInsuranceActive).toBe(false);

      // Human stands on 19 vs Dealer 18 -> wins +$10 main, net +$5 overall
      state = applyBlackjackAction(state, { type: 'STAND' });
      expect(state.phase).toBe('hand_over');
      expect(state.humanBankrollChips).toBe(1005);
      expect(state.houseNetChips).toBe(-5);

      assertBlackjackShoeConservation(state);
      assertBlackjackChipConservation(state);
    });

    it('pays Even Money 1:1 immediately before dealer peek (both when Dealer has BJ and when not)', () => {
      // Case A: Dealer DOES have Natural BJ
      let withDealerBj = createBlackjackState({
        deckCount: 6,
        startingBankroll: 1000,
        defaultBet: 10,
        seed: 503,
      });
      withDealerBj = stackHeadsUpDeal(withDealerBj, [14, 13], [14, 12]);
      withDealerBj = applyBlackjackAction(withDealerBj, { type: 'DEAL_HAND' });
      expect(withDealerBj.phase).toBe('insurance_offer');
      expect(getBlackjackLegalActions(withDealerBj).canTakeEvenMoney).toBe(true);

      withDealerBj = applyBlackjackAction(withDealerBj, { type: 'TAKE_EVEN_MONEY' });
      expect(withDealerBj.phase).toBe('hand_over');
      expect(withDealerBj.dealerPeekBeat).toBe('dealer_blackjack_reveal');
      expect(withDealerBj.humanHands[0].status).toBe('resolved');
      expect(withDealerBj.humanHands[0].outcome).toBe('win');
      expect(withDealerBj.humanHands[0].netPayoutChips).toBe(10);
      expect(withDealerBj.humanBankrollChips).toBe(1010);
      assertBlackjackChipConservation(withDealerBj);

      // Case B: Dealer does NOT have Natural BJ -> Even Money STILL pays exactly +$10 (not +$15!)
      let noDealerBj = createBlackjackState({
        deckCount: 6,
        startingBankroll: 1000,
        defaultBet: 10,
        seed: 504,
      });
      noDealerBj = stackHeadsUpDeal(noDealerBj, [14, 13], [14, 6]);
      noDealerBj = applyBlackjackAction(noDealerBj, { type: 'DEAL_HAND' });
      noDealerBj = applyBlackjackAction(noDealerBj, { type: 'TAKE_EVEN_MONEY' });

      expect(noDealerBj.phase).toBe('hand_over');
      expect(noDealerBj.dealerPeekBeat).toBe('safe_continue');
      expect(noDealerBj.humanHands[0].status).toBe('resolved');
      expect(noDealerBj.humanHands[0].netPayoutChips).toBe(10);
      expect(noDealerBj.humanBankrollChips).toBe(1010);
      assertBlackjackChipConservation(noDealerBj);

      // Case C: Human declines Even Money against Dealer Ace + 6 -> wins 3:2 (+$15)!
      let declined = createBlackjackState({
        deckCount: 6,
        startingBankroll: 1000,
        defaultBet: 10,
        seed: 505,
      });
      declined = stackHeadsUpDeal(declined, [14, 13], [14, 6]);
      declined = applyBlackjackAction(declined, { type: 'DEAL_HAND' });
      declined = applyBlackjackAction(declined, { type: 'DECLINE_INSURANCE' });
      expect(declined.phase).toBe('hand_over');
      expect(declined.humanHands[0].status).toBe('blackjack');
      expect(declined.humanHands[0].outcome).toBe('blackjack');
      expect(declined.humanHands[0].netPayoutChips).toBe(15);
      expect(declined.humanBankrollChips).toBe(1015);
      assertBlackjackChipConservation(declined);
    });

    it('enters observable dealer_peek on Dealer 10-value upcard without offering insurance, then resolves via RESOLVE_DEALER_PEEK', () => {
      // Dealer K + A = Natural BJ -> enters dealer_peek (peeking_ten), then resolves to hand_over on RESOLVE_DEALER_PEEK
      let dealerBj = createBlackjackState({
        deckCount: 6,
        startingBankroll: 1000,
        defaultBet: 10,
        seed: 506,
      });
      dealerBj = stackHeadsUpDeal(dealerBj, [10, 9], [13, 14]);
      dealerBj = applyBlackjackAction(dealerBj, { type: 'DEAL_HAND' });

      expect(dealerBj.phase).toBe('dealer_peek');
      expect(dealerBj.peekBeatHistory).toEqual(['peeking_ten']);
      expect(dealerBj.dealerPeekBeat).toBe('peeking_ten');
      expect(dealerBj.dealerHoleRevealed).toBe(false);
      const peekSnap = toBlackjackBroadcastSnapshot(dealerBj);
      expect(peekSnap.dealerTotal).toBeNull();
      expect(peekSnap.sceneVisual.blackjackShoe?.dealerPeekingHoleCard).toBe(true);
      expect(peekSnap.sceneVisual.blackjackInsuranceActive).toBe(false);
      expect(peekSnap.sceneVisual.blackjackDealerCards?.[1]).toEqual({
        card: { id: 'dealer-hole-hidden', suit: 'spades', rank: 2 },
        faceUp: false,
      });
      expect(() => applyBlackjackAction(dealerBj, { type: 'HIT' })).toThrow(/Illegal HIT/);

      dealerBj = applyBlackjackAction(dealerBj, { type: 'RESOLVE_DEALER_PEEK' });
      expect(dealerBj.phase).toBe('hand_over');
      expect(dealerBj.peekBeatHistory).toEqual(['peeking_ten', 'dealer_blackjack_reveal']);
      expect(dealerBj.dealerPeekBeat).toBe('dealer_blackjack_reveal');
      expect(dealerBj.dealerHoleRevealed).toBe(true);
      expect(toBlackjackSceneVisual(dealerBj).blackjackShoe?.dealerPeekingHoleCard).toBe(false);
      expect(dealerBj.humanHands[0].outcome).toBe('lose');
      expect(dealerBj.humanBankrollChips).toBe(990);
      assertBlackjackChipConservation(dealerBj);

      // Dealer Q + 6 = dealer_peek -> safe_continue -> continues to player_turn with hole card hidden
      let safeTen = createBlackjackState({
        deckCount: 6,
        startingBankroll: 1000,
        defaultBet: 10,
        seed: 507,
      });
      safeTen = stackHeadsUpDeal(safeTen, [10, 6], [12, 6]);
      safeTen = applyBlackjackAction(safeTen, { type: 'DEAL_HAND' });

      expect(safeTen.phase).toBe('dealer_peek');
      expect(safeTen.dealerPeekBeat).toBe('peeking_ten');
      expect(toBlackjackSceneVisual(safeTen).blackjackShoe?.dealerPeekingHoleCard).toBe(true);

      safeTen = applyBlackjackAction(safeTen, { type: 'RESOLVE_DEALER_PEEK' });
      expect(safeTen.phase).toBe('player_turn');
      expect(safeTen.peekBeatHistory).toEqual(['peeking_ten', 'safe_continue']);
      expect(safeTen.dealerPeekBeat).toBe('safe_continue');
      expect(safeTen.dealerHoleRevealed).toBe(false);
      expect(toBlackjackSceneVisual(safeTen).blackjackShoe?.dealerPeekingHoleCard).toBe(false);
      expect(toBlackjackBroadcastSnapshot(safeTen).dealerTotal).toBeNull();
    });

    it('supports Late Surrender ONLY on initial 2-card unsplit hand (with exact half-chip refund)', () => {
      let state = createBlackjackState({
        deckCount: 6,
        allowLateSurrender: true,
        startingBankroll: 1000,
        seed: 508,
      });
      state = stackHeadsUpDeal(state, [10, 6], [10, 7]);
      state = applyBlackjackAction(state, { type: 'DEAL_HAND', betChips: 5 });
      state = applyBlackjackAction(state, { type: 'RESOLVE_DEALER_PEEK' });

      expect(getBlackjackLegalActions(state).canSurrender).toBe(true);
      const surrendered = applyBlackjackAction(state, { type: 'SURRENDER' });

      expect(surrendered.phase).toBe('hand_over');
      expect(surrendered.humanHands[0].status).toBe('surrendered');
      expect(surrendered.humanHands[0].outcome).toBe('surrender');
      expect(surrendered.humanHands[0].netPayoutChips).toBe(-2.5);
      expect(surrendered.humanBankrollChips).toBe(997.5);
      expect(surrendered.houseNetChips).toBe(2.5);
      assertBlackjackShoeConservation(surrendered);
      assertBlackjackChipConservation(surrendered);

      // After hitting (3 cards), Late Surrender MUST be illegal
      let afterHit = createBlackjackState({
        deckCount: 6,
        allowLateSurrender: true,
        startingBankroll: 1000,
        defaultBet: 10,
        seed: 509,
      });
      afterHit = stackHeadsUpDeal(afterHit, [10, 2], [10, 7], [3]);
      afterHit = applyBlackjackAction(afterHit, { type: 'DEAL_HAND' });
      afterHit = applyBlackjackAction(afterHit, { type: 'RESOLVE_DEALER_PEEK' });
      afterHit = applyBlackjackAction(afterHit, { type: 'HIT' }); // 15 with 3 cards
      expect(getBlackjackLegalActions(afterHit).canSurrender).toBe(false);
      expect(() => applyBlackjackAction(afterHit, { type: 'SURRENDER' })).toThrow(/Illegal SURRENDER/);
    });
  });

  // -------------------------------------------------------------------------
  // 7. Shoe Penetration, Cut-Card Drama & Mid-Hand Conservation
  // -------------------------------------------------------------------------
  describe('Shoe Penetration, Cut-Card Reshuffle & 1-Deck Recycle', () => {
    it('places cut card at 70%-82% penetration (56..94 on 6-deck), finishes active hand past cut card, then reshuffles on next hand', () => {
      // Verify penetration bounds across 40 deterministic seeds
      for (let seed = 1; seed <= 40; seed += 1) {
        const s = createBlackjackState({ deckCount: 6, seed });
        expect(s.totalShoeCards).toBe(312);
        expect(s.shoe).toHaveLength(312);
        expect(s.cutCardDepthCards).toBeGreaterThanOrEqual(56);
        expect(s.cutCardDepthCards).toBeLessThanOrEqual(94);
        assertBlackjackShoeConservation(s);
      }

      // Play a 6-deck shoe until crossing the cut card mid-hand
      let state = createBlackjackState({
        deckCount: 6,
        tablemates: ['barnaby', 'vesper'],
        startingBankroll: 5000,
        defaultBet: 10,
        seed: 777,
      });

      let crossedCutCard = false;
      for (let h = 0; h < 80; h += 1) {
        state = applyBlackjackAction(state, { type: 'DEAL_HAND' });
        if (state.phase === 'dealer_peek') {
          state = applyBlackjackAction(state, { type: 'RESOLVE_DEALER_PEEK' });
        }
        if (state.phase === 'insurance_offer') {
          state = applyBlackjackAction(state, { type: 'DECLINE_INSURANCE' });
        }
        while (state.phase === 'player_turn') {
          state = applyBlackjackAction(state, { type: 'STAND' });
        }
        if (state.phase === 'tablemate_turn') {
          state = resolveAllBlackjackTablemates(state).state;
        }
        expect(state.phase).toBe('hand_over');
        assertBlackjackShoeConservation(state);
        assertBlackjackChipConservation(state);

        if (state.cutCardReached) {
          crossedCutCard = true;
          // MUST NOT have reshuffled mid-hand!
          expect(state.shoeNumber).toBe(1);
          expect(state.shuffleRequiredAfterHand).toBe(true);
          expect(state.shoe.length).toBeLessThanOrEqual(state.cutCardDepthCards);

          // Now advance to next hand -> MUST reshuffle fresh 312-card Shoe #2!
          state = applyBlackjackAction(state, { type: 'START_NEXT_HAND' });
          expect(state.shoeNumber).toBe(2);
          expect(state.shoe.length).toBe(312);
          expect(state.discardTray.length).toBe(0);
          expect(state.cutCardReached).toBe(false);
          expect(state.shuffleRequiredAfterHand).toBe(false);
          assertBlackjackShoeConservation(state);
          break;
        }

        state = applyBlackjackAction(state, { type: 'START_NEXT_HAND' });
      }

      expect(crossedCutCard).toBe(true);
    });

    it('recycles discardTray safely without duplicating live table cards if a 1-deck shoe runs dry mid-hand', () => {
      let state = createBlackjackState({ deckCount: 1, startingBankroll: 1000, defaultBet: 10, seed: 888 });
      expect(buildBlackjackShoeCards(1).every((card) => card.id.startsWith('d0-'))).toBe(true);

      // Play enough hands to populate discardTray, then drain shoe down to 5 cards cleanly via normal play
      // Or move top cards into discardTray cleanly before dealing to simulate an extreme multi-split 1-deck hand
      state = applyBlackjackAction(state, { type: 'DEAL_HAND' });
      if (state.phase === 'dealer_peek') {
        state = applyBlackjackAction(state, { type: 'RESOLVE_DEALER_PEEK' });
      }
      if (state.phase === 'insurance_offer') {
        state = applyBlackjackAction(state, { type: 'DECLINE_INSURANCE' });
      }
      while (state.phase === 'player_turn') {
        state = applyBlackjackAction(state, { type: 'STAND' });
      }
      state = applyBlackjackAction(state, { type: 'START_NEXT_HAND' });

      // Simulate a 1-deck shoe right at 4 cards remaining with 48 in discardTray (100% conserved!)
      const trimmed: BlackjackState = {
        ...state,
        cutCardDepthCards: 2,
        cutCardReached: false,
        shuffleRequiredAfterHand: false,
        discardTray: [...state.discardTray, ...state.shoe.slice(0, state.shoe.length - 4)],
        shoe: state.shoe.slice(state.shoe.length - 4),
      };
      assertBlackjackShoeConservation(trimmed);

      let active = applyBlackjackAction(trimmed, { type: 'DEAL_HAND' });
      if (active.phase === 'dealer_peek') {
        active = applyBlackjackAction(active, { type: 'RESOLVE_DEALER_PEEK' });
      }
      if (active.phase === 'insurance_offer') {
        active = applyBlackjackAction(active, { type: 'DECLINE_INSURANCE' });
      }
      // Shoe is now empty (0 cards) and discardTray holds 48 cards -> hitting or dealer playout MUST recycle cleanly!
      if (active.phase === 'player_turn' && getBlackjackLegalActions(active).canHit) {
        active = applyBlackjackAction(active, { type: 'HIT' });
      }
      while (active.phase === 'player_turn') {
        active = applyBlackjackAction(active, { type: 'STAND' });
      }

      expect(active.phase).toBe('hand_over');
      expect(active.history.some((e) => e.kind === 'shoe_recycle')).toBe(true);
      expect(active.shuffleRequiredAfterHand).toBe(true);
      assertBlackjackShoeConservation(active);
      assertBlackjackChipConservation(active);
    });
  });

  // -------------------------------------------------------------------------
  // 8. Zero-Peeking CPU Public View, Personality AI & Broadcast / Scene 1:1 Contract
  // -------------------------------------------------------------------------
  describe('Zero-Peeking AI View, Personality Modulation & Broadcast Snapshot 1:1', () => {
    it('never exposes dealer hole card or shoe order and produces identical AI decisions under hidden-card mutation', () => {
      let state = createBlackjackState({
        deckCount: 6,
        ruleSet: 's17',
        tablemates: ['barnaby', 'vesper', 'aldous'],
        difficulty: 'club',
        seed: 901,
      });
      // Deal safely (non-Ace, non-10 dealer upcard so no instant dealer BJ)
      state = withStackedShoeTop(state, [
        { rank: 10 }, // Human 1
        { rank: 10 }, // tm0 1
        { rank: 9 },  // tm1 1
        { rank: 10 }, // tm2 1
        { rank: 7 },  // Dealer Upcard (7)
        { rank: 9 },  // Human 2 -> 19
        { rank: 6 },  // tm0 2 -> 16 vs 7
        { rank: 2 },  // tm1 2 -> 11 vs 7
        { rank: 6 },  // tm2 2 -> 16 vs 7
        { rank: 10 }, // Dealer Hole Card (hidden 10)
      ]);
      state = applyBlackjackAction(state, { type: 'DEAL_HAND' });
      state = applyBlackjackAction(state, { type: 'STAND' });

      expect(state.phase).toBe('tablemate_turn');
      expect(state.activeActorId).toBe('tablemate-0');

      const view = toBlackjackCpuPublicView(state, 'tablemate-0');
      expect('dealerHoleCard' in view).toBe(false);
      expect('dealerCards' in view).toBe(false);
      expect('discardTray' in view).toBe(false);
      expect('seedState' in view).toBe(false);
      expect('cards' in view.shoe).toBe(false);
      expect(view.dealerUpcard?.rank).toBe(7);

      const originalDecision = chooseBlackjackTablemateAction(view);

      // Adversarial mutation: swap hidden dealer hole card AND reverse entire remaining shoe!
      const mutated: BlackjackState = {
        ...state,
        dealerCards: [state.dealerCards[0], state.shoe[0]],
        shoe: [...state.shoe.slice(1).reverse(), state.dealerCards[1]],
      };
      assertBlackjackShoeConservation(mutated);

      const mutatedView = toBlackjackCpuPublicView(mutated, 'tablemate-0');
      const mutatedDecision = chooseBlackjackTablemateAction(mutatedView);

      expect(mutatedDecision).toEqual(originalDecision);
      expect(mutatedDecision.timing.thinkMs).toBeGreaterThan(0);
      expect(mutatedDecision.timing.leaseMs).toBeGreaterThanOrEqual(1200);
    });

    it('matches Vegas Basic Strategy (S17 vs H17) and differentiates cautious vs greedy tablemate personalities', () => {
      const fullLegal = {
        canHit: true,
        canStand: true,
        canDouble: true,
        canSplit: false,
        canSurrender: true,
        canTakeInsurance: false,
        canTakeEvenMoney: false,
        insuranceCostChips: 0,
      };

      // Hard 11 vs Ace: S17 hits, H17 doubles!
      const hand11 = {
        cards: [c(6), c(5)],
        total: 11,
        isSoft: false,
        isFromSplit: false,
        isSplitAce: false,
      };
      expect(computeVegasBasicStrategyAction(hand11, 14, fullLegal, 's17', true)).toBe('HIT');
      expect(computeVegasBasicStrategyAction(hand11, 14, fullLegal, 'h17', true)).toBe('DOUBLE');

      // Soft 19 (A+8) vs Dealer 6: S17 stands, H17 doubles!
      const soft19 = {
        cards: [c(14), c(8)],
        total: 19,
        isSoft: true,
        isFromSplit: false,
        isSplitAce: false,
      };
      expect(computeVegasBasicStrategyAction(soft19, 6, fullLegal, 's17', true)).toBe('STAND');
      expect(computeVegasBasicStrategyAction(soft19, 6, fullLegal, 'h17', true)).toBe('DOUBLE');

      // Hard 16 vs Dealer 10 with surrender -> SURRENDER
      const hard16 = {
        cards: [c(10), c(6)],
        total: 16,
        isSoft: false,
        isFromSplit: false,
        isSplitAce: false,
      };
      expect(computeVegasBasicStrategyAction(hard16, 10, fullLegal, 's17', true)).toBe('SURRENDER');

      // Personality divergence: Rocco (greed 0.92) vs Aldous (greed 0.16) at Relaxed on 16 vs 10 / 16 vs 7
      let roccoFights = 0;
      let aldousStandsTight = 0;
      for (let i = 1; i <= 30; i += 1) {
        const base = createBlackjackState({
          deckCount: 6,
          tablemates: ['rocco', 'aldous'],
          difficulty: 'relaxed',
          seed: 1000 + i,
        });
        const stacked = withStackedShoeTop(base, [
          { rank: 10 }, // Human
          { rank: 10 }, // Rocco
          { rank: 10 }, // Aldous
          { rank: 7 },  // Dealer upcard 7
          { rank: 10 }, // Human 20
          { rank: 6 },  // Rocco 16 vs 7
          { rank: 6 },  // Aldous 16 vs 7
          { rank: 9 },  // Dealer hole
        ]);
        let s = applyBlackjackAction(stacked, { type: 'DEAL_HAND' });
        s = applyBlackjackAction(s, { type: 'STAND' });
        const roccoView = toBlackjackCpuPublicView(s, 'tablemate-0');
        const roccoDec = chooseBlackjackTablemateAction(roccoView);
        if (roccoDec.action.type === 'HIT') roccoFights += 1;

        s = applyBlackjackAction(s, roccoDec.action);
        while (s.phase === 'tablemate_turn' && s.activeActorId === 'tablemate-0') {
          s = stepBlackjackTablemate(s)!.state;
        }
        if (s.phase === 'tablemate_turn' && s.activeActorId === 'tablemate-1') {
          const aldousView = toBlackjackCpuPublicView(s, 'tablemate-1');
          const aldousDec = chooseBlackjackTablemateAction(aldousView);
          if (aldousDec.action.type === 'STAND') aldousStandsTight += 1;
        }
      }
      expect(roccoFights).toBe(30);
      expect(aldousStandsTight).toBeGreaterThan(0);
    });

    it('produces exact 1:1 BlackjackBroadcastSnapshot & PokerBlackjackSceneVisualBridge with non-colliding compasses and immutability', () => {
      const initial = createBlackjackState({
        deckCount: 6,
        ruleSet: 'h17',
        payoutRatio: '3:2',
        tablemates: ['barnaby', 'vesper', 'bramwell'],
        startingBankroll: 1000,
        defaultBet: 25,
        seed: 950,
      });

      // Compasses must be distinct and NEVER collide with 'south' (Human) or 'north' (Dealer)
      const compasses = initial.tablemates.map((t) => t.compass);
      expect(new Set(compasses).size).toBe(3);
      expect(compasses).not.toContain('south');
      expect(compasses).not.toContain('north');

      const beforeJson = JSON.stringify(initial);
      const dealt = applyBlackjackAction(
        withStackedShoeTop(initial, [
          { rank: 10 }, // Human
          { rank: 9 },  // tm0
          { rank: 10 }, // tm1
          { rank: 8 },  // tm2
          { rank: 6 },  // Dealer upcard 6
          { rank: 8 },  // Human -> 18
          { rank: 9 },  // tm0 -> 18
          { rank: 10 }, // tm1 -> 20
          { rank: 10 }, // tm2 -> 18
          { rank: 10 }, // Dealer hole -> 16
        ]),
        { type: 'DEAL_HAND' },
      );

      // Immutability guarantee on input state
      expect(JSON.stringify(initial)).toBe(beforeJson);

      const snap = toBlackjackBroadcastSnapshot(dealt);
      const expectedBust = getBlackjackDealerBustPct(6, 'h17', {
        remainingCards: dealt.shoe.length,
        totalCards: dealt.totalShoeCards,
        cutCardDepthCards: dealt.cutCardDepthCards,
      });

      expect(snap.handNumber).toBe(1);
      expect(snap.ruleSet).toBe('h17');
      expect(snap.payoutRatio).toBe('3:2');
      expect(snap.dealerUpcard?.rank).toBe(6);
      expect(snap.dealerHoleRevealed).toBe(false);
      expect(snap.dealerTotal).toBeNull();
      expect(snap.dealerIsSoft).toBe(false);
      expect(snap.dealerBustOdds).toEqual(expectedBust);
      expect(snap.tablemates).toHaveLength(3);
      expect(snap.headline).not.toMatch(/\.{2,}|…/);
      expect(snap.detail).not.toMatch(/\.{2,}|…/);

      // Scene Visual Bridge 1:1 structural match
      expect(snap.sceneVisual.mode).toBe('blackjack');
      expect(snap.sceneVisual.dealerSeat).toBe('north');
      expect(snap.sceneVisual.blackjackDealerCards).toHaveLength(2);
      expect(snap.sceneVisual.blackjackDealerCards?.[0].faceUp).toBe(true);
      expect(snap.sceneVisual.blackjackDealerCards?.[1].faceUp).toBe(false);
      expect(snap.sceneVisual.blackjackShoe).toEqual({
        totalCards: 312,
        remainingCards: dealt.shoe.length,
        cutCardDepthCards: dealt.cutCardDepthCards,
        dealerPeekingHoleCard: false,
        shoeNumber: 1,
      });
      expect(snap.sceneVisual.blackjackSplitHands).toHaveLength(1);
      expect(snap.sceneVisual.blackjackSplitHands?.[0]).toMatchObject({
        handIndex: 0,
        betChips: 25,
        isActive: true,
      });
      expect(snap.sceneVisual.seatStackChips?.south).toBe(975);
      for (const tm of dealt.tablemates) {
        expect(snap.sceneVisual.seatStackChips?.[tm.compass]).toBe(tm.bankrollChips);
        expect(snap.sceneVisual.seatBetChips?.[tm.compass]).toBeGreaterThan(0);
      }

      // Finish hand -> dealerTotal becomes non-null & tablemate reactionMood updates
      let finished = applyBlackjackAction(dealt, { type: 'STAND' });
      finished = resolveAllBlackjackTablemates(finished).state;
      const endSnap = toBlackjackBroadcastSnapshot(finished);
      expect(endSnap.dealerHoleRevealed).toBe(true);
      expect(endSnap.dealerTotal).toBeGreaterThanOrEqual(17);
      expect(endSnap.sceneVisual.blackjackDealerCards?.every((c) => c.faceUp)).toBe(true);
      expect(endSnap.sceneVisual.blackjackSplitHands?.every((h) => h.isActive === false)).toBe(true);
      for (const tm of endSnap.tablemates) {
        expect(['cheer', 'groan', 'sweat', 'smug', 'neutral']).toContain(tm.reactionMood);
      }
    });
  });

  // -------------------------------------------------------------------------
  // 9. 1,200-Hand Monte Carlo Conservation & Zero-Softlock Torture Suite
  // -------------------------------------------------------------------------
  describe('1,000+ Monte Carlo Hands Stress Verification', () => {
    function runMonteCarloSuite(opts: {
      hands: number;
      deckCount: 1 | 2 | 6 | 8;
      ruleSet: 's17' | 'h17';
      payoutRatio: '3:2' | '6:5';
      tablemates: MascotId[];
      seed: number;
    }): {
      completedHands: number;
      shoesUsed: number;
      splitsCount: number;
      doublesCount: number;
      surrendersCount: number;
      insuranceOffers: number;
      dealerPeeksCount: number;
      naturalBlackjacks: number;
    } {
      let state = createBlackjackState({
        deckCount: opts.deckCount,
        ruleSet: opts.ruleSet,
        payoutRatio: opts.payoutRatio,
        tablemates: opts.tablemates,
        startingBankroll: 10000,
        defaultBet: 10,
        difficulty: 'club',
        seed: opts.seed,
      });

      let splitsCount = 0;
      let doublesCount = 0;
      let surrendersCount = 0;
      let insuranceOffers = 0;
      let dealerPeeksCount = 0;
      let naturalBlackjacks = 0;

      assertBlackjackShoeConservation(state);
      assertBlackjackChipConservation(state);

      for (let handIdx = 0; handIdx < opts.hands; handIdx += 1) {
        // Rebuy cleanly if any seat gets low over long high-variance swings
        if (state.humanBankrollChips < 200) {
          state = applyBlackjackAction(state, { type: 'REBUY', amountChips: 2000, actorId: 'human' });
          assertBlackjackChipConservation(state);
        }
        for (const tm of state.tablemates) {
          if (tm.bankrollChips < 200) {
            state = applyBlackjackAction(state, { type: 'REBUY', amountChips: 2000, actorId: tm.seatId });
            assertBlackjackChipConservation(state);
          }
        }

        const bet = handIdx % 5 === 0 ? 5 : 10; // Mix odd $5 and even $10 bets to stress half-chip math!
        state = applyBlackjackAction(state, { type: 'DEAL_HAND', betChips: bet });
        assertBlackjackShoeConservation(state);
        assertBlackjackChipConservation(state);

        if (state.phase === 'dealer_peek') {
          dealerPeeksCount += 1;
          expect(['peeking_ten', 'peeking_ace']).toContain(state.dealerPeekBeat);
          const peekVisual = toBlackjackSceneVisual(state);
          expect(peekVisual.blackjackShoe?.dealerPeekingHoleCard).toBe(true);
          expect(peekVisual.blackjackDealerCards?.[1]).toEqual({
            card: { id: 'dealer-hole-hidden', suit: 'spades', rank: 2 },
            faceUp: false,
          });
          state = applyBlackjackAction(state, { type: 'RESOLVE_DEALER_PEEK' });
          assertBlackjackShoeConservation(state);
          assertBlackjackChipConservation(state);
        }

        if (state.phase === 'insurance_offer') {
          insuranceOffers += 1;
          const legal = getBlackjackLegalActions(state);
          if (legal.canTakeEvenMoney && handIdx % 2 === 0) {
            state = applyBlackjackAction(state, { type: 'TAKE_EVEN_MONEY' });
          } else if (legal.canTakeInsurance && handIdx % 7 === 0) {
            state = applyBlackjackAction(state, { type: 'TAKE_INSURANCE' });
          } else {
            state = applyBlackjackAction(state, { type: 'DECLINE_INSURANCE' });
          }
          assertBlackjackShoeConservation(state);
          assertBlackjackChipConservation(state);
        }

        let guard = 0;
        while (state.phase === 'player_turn') {
          guard += 1;
          if (guard > 40) throw new Error(`Human turn soft-lock at hand ${handIdx + 1}`);
          const hand = state.humanHands[state.activeSplitIndex];
          const legal = getBlackjackLegalActions(state);
          const upcard = state.dealerCards[0];
          const chosen = computeVegasBasicStrategyAction(
            hand,
            upcard.rank,
            legal,
            state.config.ruleSet,
            state.config.allowDoubleAfterSplit,
          );
          if (chosen === 'SPLIT') splitsCount += 1;
          if (chosen === 'DOUBLE') doublesCount += 1;
          if (chosen === 'SURRENDER') surrendersCount += 1;

          state = applyBlackjackAction(state, { type: chosen });
          assertBlackjackShoeConservation(state);
          assertBlackjackChipConservation(state);
        }

        while (state.phase === 'tablemate_turn') {
          guard += 1;
          if (guard > 120) throw new Error(`Tablemate turn soft-lock at hand ${handIdx + 1}`);
          const stepped = stepBlackjackTablemate(state);
          expect(stepped).not.toBeNull();
          state = stepped!.state;
          assertBlackjackShoeConservation(state);
          assertBlackjackChipConservation(state);
        }

        expect(state.phase).toBe('hand_over');
        if (state.humanHands.some((h) => h.isNaturalBlackjack)) {
          naturalBlackjacks += 1;
        }
        assertBlackjackShoeConservation(state);
        assertBlackjackChipConservation(state);

        // Validate broadcast snapshot integrity periodically without slowing down 1,200-hand run
        if (handIdx % 25 === 0) {
          const snap = toBlackjackBroadcastSnapshot(state);
          expect(snap.dealerHoleRevealed).toBe(true);
          expect(snap.dealerTotal).not.toBeNull();
          expect(snap.headline).not.toMatch(/\.{2,}|…/);
          expect(snap.detail).not.toMatch(/\.{2,}|…/);
        }

        state = applyBlackjackAction(state, { type: 'START_NEXT_HAND' });
        assertBlackjackShoeConservation(state);
        assertBlackjackChipConservation(state);
      }

      return {
        completedHands: opts.hands,
        shoesUsed: state.shoeNumber,
        splitsCount,
        doublesCount,
        surrendersCount,
        insuranceOffers,
        dealerPeeksCount,
        naturalBlackjacks,
      };
    }

    it('passes 500 hands of 6-deck S17 with 3 AI tablemates (0 throws, 0 soft-locks, 100% card & chip conservation)', () => {
      const stats = runMonteCarloSuite({
        hands: 500,
        deckCount: 6,
        ruleSet: 's17',
        payoutRatio: '3:2',
        tablemates: ['barnaby', 'vesper', 'bramwell'],
        seed: 202601,
      });

      expect(stats.completedHands).toBe(500);
      expect(stats.shoesUsed).toBeGreaterThan(10);
      expect(stats.splitsCount).toBeGreaterThan(0);
      expect(stats.doublesCount).toBeGreaterThan(0);
      expect(stats.surrendersCount).toBeGreaterThan(0);
      expect(stats.insuranceOffers).toBeGreaterThan(0);
      expect(stats.dealerPeeksCount).toBeGreaterThan(0);
      expect(stats.naturalBlackjacks).toBeGreaterThan(0);
    });

    it('passes 400 hands of 6-deck H17 (6:5) with 3 AI tablemates (100% card & chip conservation)', () => {
      const stats = runMonteCarloSuite({
        hands: 400,
        deckCount: 6,
        ruleSet: 'h17',
        payoutRatio: '6:5',
        tablemates: ['rocco', 'aldous', 'peacock'],
        seed: 202602,
      });

      expect(stats.completedHands).toBe(400);
      expect(stats.shoesUsed).toBeGreaterThan(8);
      expect(stats.splitsCount).toBeGreaterThan(0);
      expect(stats.doublesCount).toBeGreaterThan(0);
    });

    it('passes 300 hands of 1-deck S17 with 2 AI tablemates (frequent shoe reshuffles & recycle safety)', () => {
      const stats = runMonteCarloSuite({
        hands: 300,
        deckCount: 1,
        ruleSet: 's17',
        payoutRatio: '3:2',
        tablemates: ['clover', 'chameleon'],
        seed: 202603,
      });

      expect(stats.completedHands).toBe(300);
      expect(stats.shoesUsed).toBeGreaterThan(40);
    });
  });

  // -------------------------------------------------------------------------
  // 10. Adversarial Casino Edge Cases & Input Validation
  // -------------------------------------------------------------------------
  describe('Adversarial Casino Edge Cases & Strict Rule Guards', () => {
    it('pays Human Natural Blackjack 3:2 even when Dealer draws to a 3-card non-natural 21 for a live tablemate', () => {
      let state = createBlackjackState({
        deckCount: 6,
        ruleSet: 's17',
        payoutRatio: '3:2',
        tablemates: ['vesper'],
        startingBankroll: 1000,
        defaultBet: 10,
        seed: 1201,
      });
      // Round 1: Human A, tm0 10, Dealer 10
      // Round 2: Human K (Natural BJ!), tm0 9 (19 -> stands!), Dealer 5 (15)
      // Dealer hits -> draws 6 -> 3-card non-natural 21!
      state = withStackedShoeTop(state, [
        { rank: 14 }, // Human 1
        { rank: 10 }, // tm0 1
        { rank: 10 }, // Dealer upcard 10
        { rank: 13 }, // Human 2 -> Natural BJ!
        { rank: 9 },  // tm0 2 -> 19
        { rank: 5 },  // Dealer hole -> 15
        { rank: 6 },  // Dealer hit -> 3-card 21!
      ]);
      state = applyBlackjackAction(state, { type: 'DEAL_HAND', betChips: 10, tablemateBets: { 'tablemate-0': 10 } });
      expect(state.phase).toBe('dealer_peek');
      state = applyBlackjackAction(state, { type: 'RESOLVE_DEALER_PEEK' });
      expect(state.phase).toBe('tablemate_turn');
      expect(state.humanHands[0].status).toBe('blackjack');

      state = resolveAllBlackjackTablemates(state).state;
      expect(state.phase).toBe('hand_over');
      expect(state.dealerCards).toHaveLength(3);
      expect(evaluateBlackjackHand(state.dealerCards)).toMatchObject({
        total: 21,
        isNaturalBlackjack: false,
      });

      // Human Natural 21 BEATS Dealer 3-card 21 and STILL pays 3:2 (+$15)!
      expect(state.humanHands[0].outcome).toBe('blackjack');
      expect(state.humanHands[0].netPayoutChips).toBe(15);
      expect(state.humanBankrollChips).toBe(1015);
      // Tablemate 19 loses to Dealer 21
      expect(state.tablemates[0].hands[0].outcome).toBe('lose');
      expect(state.tablemates[0].bankrollChips).toBe(990);

      assertBlackjackShoeConservation(state);
      assertBlackjackChipConservation(state);
    });

    it('auto-stands Split 10+A (non-natural 21, pays 1:1) and immediately advances activeSplitIndex to Hand 1', () => {
      let state = createBlackjackState({
        deckCount: 6,
        payoutRatio: '3:2',
        startingBankroll: 1000,
        defaultBet: 10,
        seed: 1202,
      });
      // Human 10, 10 vs Dealer 9, 10 (19); Split draws: A onto Hand 0 (21 auto-stand!), 8 onto Hand 1 (18 active)
      state = stackHeadsUpDeal(state, [10, 10], [9, 10], [14, 8]);
      state = applyBlackjackAction(state, { type: 'DEAL_HAND' });
      state = applyBlackjackAction(state, { type: 'SPLIT' });

      expect(state.phase).toBe('player_turn');
      expect(state.activeSplitIndex).toBe(1);
      expect(state.humanHands[0].total).toBe(21);
      expect(state.humanHands[0].isNaturalBlackjack).toBe(false);
      expect(state.humanHands[0].status).toBe('stood');
      expect(state.humanHands[1].status).toBe('active');

      state = applyBlackjackAction(state, { type: 'STAND' });
      expect(state.phase).toBe('hand_over');
      expect(state.humanHands[0].outcome).toBe('win');
      expect(state.humanHands[0].netPayoutChips).toBe(10); // 1:1, NOT 3:2!
      expect(state.humanHands[1].outcome).toBe('lose');
      expect(state.humanHands[1].netPayoutChips).toBe(-10);
      assertBlackjackShoeConservation(state);
      assertBlackjackChipConservation(state);
    });

    it('offers Even Money even at $0 remaining bankroll (while disallowing unaffordable Insurance) and skips unaffordable insurance cleanly', () => {
      // All-in Natural BJ vs Dealer Ace: $0 remaining bankroll -> Even Money legal, Insurance illegal!
      let allInBj = createBlackjackState({
        deckCount: 6,
        startingBankroll: 10,
        minBet: 1,
        defaultBet: 10,
        seed: 1203,
      });
      allInBj = stackHeadsUpDeal(allInBj, [14, 13], [14, 10]);
      allInBj = applyBlackjackAction(allInBj, { type: 'DEAL_HAND', betChips: 10 });

      expect(allInBj.phase).toBe('insurance_offer');
      expect(allInBj.humanBankrollChips).toBe(0);
      const legal = getBlackjackLegalActions(allInBj);
      expect(legal.canTakeEvenMoney).toBe(true);
      expect(legal.canTakeInsurance).toBe(false);
      expect(() => applyBlackjackAction(allInBj, { type: 'TAKE_INSURANCE' })).toThrow(/Illegal TAKE_INSURANCE/);

      allInBj = applyBlackjackAction(allInBj, { type: 'TAKE_EVEN_MONEY' });
      expect(allInBj.phase).toBe('hand_over');
      expect(allInBj.humanBankrollChips).toBe(20);
      assertBlackjackChipConservation(allInBj);

      // All-in Non-BJ vs Dealer Ace (no tablemates): $0 remaining bankroll -> enters observable dealer_peek (peeking_ace) and resolves cleanly
      let allInNoBj = createBlackjackState({
        deckCount: 6,
        startingBankroll: 10,
        minBet: 1,
        defaultBet: 10,
        seed: 1204,
      });
      allInNoBj = stackHeadsUpDeal(allInNoBj, [10, 8], [14, 7]);
      allInNoBj = applyBlackjackAction(allInNoBj, { type: 'DEAL_HAND', betChips: 10 });
      expect(allInNoBj.phase).toBe('dealer_peek');
      expect(allInNoBj.dealerPeekBeat).toBe('peeking_ace');
      expect(toBlackjackSceneVisual(allInNoBj).blackjackShoe?.dealerPeekingHoleCard).toBe(true);
      allInNoBj = applyBlackjackAction(allInNoBj, { type: 'RESOLVE_DEALER_PEEK' });
      expect(allInNoBj.phase).toBe('player_turn');
      expect(allInNoBj.dealerPeekBeat).toBe('safe_continue');
      assertBlackjackChipConservation(allInNoBj);
    });

    it('enforces tablemate insurance settlement, broke tablemate sit-out, and strict illegal-action rejection', () => {
      // Tablemate takes Insurance during insurance_offer; Dealer HAS Natural BJ -> Tablemate insurance pays 2:1!
      let insState = createBlackjackState({
        deckCount: 6,
        tablemates: ['aldous'],
        startingBankroll: 1000,
        defaultBet: 10,
        seed: 1205,
      });
      insState = withStackedShoeTop(insState, [
        { rank: 10 }, // Human 1
        { rank: 9 },  // tm0 1
        { rank: 14 }, // Dealer Ace upcard
        { rank: 8 },  // Human 2
        { rank: 9 },  // tm0 2
        { rank: 13 }, // Dealer K hole -> Dealer BJ!
      ]);
      insState = applyBlackjackAction(insState, {
        type: 'DEAL_HAND',
        betChips: 10,
        tablemateBets: { 'tablemate-0': 10 },
      });
      expect(insState.phase).toBe('insurance_offer');
      insState = applyBlackjackAction(insState, { type: 'TAKE_INSURANCE', actorId: 'tablemate-0' });
      expect(insState.phase).toBe('insurance_offer'); // Still waiting for human decision
      insState = applyBlackjackAction(insState, { type: 'DECLINE_INSURANCE' });
      expect(insState.phase).toBe('hand_over');
      expect(insState.tablemates[0].insuranceNetPayoutChips).toBe(10); // 2:1 on $5
      expect(insState.tablemates[0].bankrollChips).toBe(1000); // Lost $10 main, won $10 insurance
      expect(insState.humanBankrollChips).toBe(990);
      assertBlackjackShoeConservation(insState);
      assertBlackjackChipConservation(insState);

      // Strict bet/phase rejection guards
      const fresh = createBlackjackState({ minBet: 5, maxBet: 100, startingBankroll: 50, seed: 1206 });
      expect(() => applyBlackjackAction(fresh, { type: 'PLACE_BET', amountChips: 0 })).toThrow(/Illegal PLACE_BET/);
      expect(() => applyBlackjackAction(fresh, { type: 'PLACE_BET', amountChips: 4 })).toThrow(/Illegal PLACE_BET/);
      expect(() => applyBlackjackAction(fresh, { type: 'PLACE_BET', amountChips: 60 })).toThrow(/Illegal PLACE_BET/);
      expect(() => applyBlackjackAction(fresh, { type: 'START_NEXT_HAND' })).toThrow(/Illegal START_NEXT_HAND/);
      expect(() => applyBlackjackAction(fresh, { type: 'HIT' })).toThrow(/Illegal HIT/);

      // Basic Strategy edge cells: 3-card Soft 18 vs 4 -> STAND; 3-card Soft 17 vs 4 -> HIT; 5,5 vs 6 -> DOUBLE (never SPLIT!); 6,6 vs 2 DAS vs NDAS
      const noDoubleLegal = {
        canHit: true,
        canStand: true,
        canDouble: false,
        canSplit: false,
        canSurrender: false,
        canTakeInsurance: false,
        canTakeEvenMoney: false,
        insuranceCostChips: 0,
      };
      expect(
        computeVegasBasicStrategyAction(
          { cards: [c(14), c(2), c(5)], total: 18, isSoft: true, isFromSplit: false, isSplitAce: false },
          4,
          noDoubleLegal,
          's17',
          true,
        ),
      ).toBe('STAND');
      expect(
        computeVegasBasicStrategyAction(
          { cards: [c(14), c(2), c(4)], total: 17, isSoft: true, isFromSplit: false, isSplitAce: false },
          4,
          noDoubleLegal,
          's17',
          true,
        ),
      ).toBe('HIT');
      const pairLegal = { ...noDoubleLegal, canDouble: true, canSplit: true };
      expect(
        computeVegasBasicStrategyAction(
          { cards: [c(5), c(5)], total: 10, isSoft: false, isFromSplit: false, isSplitAce: false },
          6,
          pairLegal,
          's17',
          true,
        ),
      ).toBe('DOUBLE');
      expect(
        computeVegasBasicStrategyAction(
          { cards: [c(6), c(6)], total: 12, isSoft: false, isFromSplit: false, isSplitAce: false },
          2,
          pairLegal,
          's17',
          true,
        ),
      ).toBe('SPLIT');
      expect(
        computeVegasBasicStrategyAction(
          { cards: [c(6), c(6)], total: 12, isSoft: false, isFromSplit: false, isSplitAce: false },
          2,
          pairLegal,
          's17',
          false,
        ),
      ).toBe('HIT');

      // Tablemate bet sizing & zero-peeking insurance selector
      expect(chooseBlackjackTablemateBet('barnaby', 0, 5, 500, 10)).toBe(0);
      const gusBet = chooseBlackjackTablemateBet('barnaby', 1000, 5, 500, 20);
      const aldousBet = chooseBlackjackTablemateBet('aldous', 1000, 5, 500, 20);
      expect(gusBet).toBeGreaterThan(aldousBet);

      let insViewState = createBlackjackState({
        deckCount: 6,
        tablemates: ['vesper'],
        difficulty: 'master',
        seed: 1207,
      });
      insViewState = withStackedShoeTop(insViewState, [
        { rank: 10 },
        { rank: 14 },
        { rank: 14 },
        { rank: 8 },
        { rank: 13 },
        { rank: 7 },
      ]);
      insViewState = applyBlackjackAction(insViewState, { type: 'DEAL_HAND' });
      const tmView = toBlackjackCpuPublicView(insViewState, 'tablemate-0');
      expect(chooseBlackjackTablemateInsurance(tmView)).toEqual({
        type: 'DECLINE_INSURANCE',
        actorId: 'tablemate-0',
      });
    });

    it('prevents greedy AI from hitting Hard 17 or 8,8 on H17 surrender refusal, preserves pair splits, and surrenders unsplittable 8,8', () => {
      const fixedRng = (val: number) => ({
        next: () => val,
        nextInt: () => 0,
        getState: () => 1,
        shuffle: <T>(items: readonly T[]) => [...items],
      });

      // 1. Greedy Gus (greed 0.86) on Hard 17 vs Dealer Ace under H17 MUST only STAND or SURRENDER (NEVER HIT!)
      let s17VsA = createBlackjackState({
        deckCount: 6,
        ruleSet: 'h17',
        tablemates: ['barnaby'],
        difficulty: 'relaxed',
        seed: 1301,
      });
      s17VsA = withStackedShoeTop(s17VsA, [
        { rank: 10 }, { rank: 10 }, { rank: 14 },
        { rank: 9 },  { rank: 7 },  { rank: 6 },
      ]);
      s17VsA = applyBlackjackAction(s17VsA, { type: 'DEAL_HAND' });
      s17VsA = applyBlackjackAction(s17VsA, { type: 'DECLINE_INSURANCE' });
      s17VsA = applyBlackjackAction(s17VsA, { type: 'STAND' });
      const gus17View = toBlackjackCpuPublicView(s17VsA, 'tablemate-0');
      const gusRefuses = chooseBlackjackTablemateAction(gus17View, fixedRng(0.01));
      expect(gusRefuses.basicStrategyAction).toBe('SURRENDER');
      expect(gusRefuses.action.type).toBe('STAND');
      expect(gusRefuses.deviatedForPersonality).toBe(true);
      for (let i = 0; i < 20; i += 1) {
        const d = chooseBlackjackTablemateAction(gus17View, fixedRng(i / 20));
        expect(['STAND', 'SURRENDER']).toContain(d.action.type);
      }

      // 2. Greedy Jinx (rocco) refusing surrender on 8,8 vs Ace under H17 MUST SPLIT 8s (NEVER HIT!)
      let s88VsA = createBlackjackState({
        deckCount: 6,
        ruleSet: 'h17',
        tablemates: ['rocco'],
        difficulty: 'relaxed',
        seed: 1302,
      });
      s88VsA = withStackedShoeTop(s88VsA, [
        { rank: 10 }, { rank: 8 }, { rank: 14 },
        { rank: 9 },  { rank: 8 }, { rank: 6 },
      ]);
      s88VsA = applyBlackjackAction(s88VsA, { type: 'DEAL_HAND' });
      s88VsA = applyBlackjackAction(s88VsA, { type: 'DECLINE_INSURANCE' });
      s88VsA = applyBlackjackAction(s88VsA, { type: 'STAND' });
      const rocco88View = toBlackjackCpuPublicView(s88VsA, 'tablemate-0');
      const roccoRefuses = chooseBlackjackTablemateAction(rocco88View, fixedRng(0.01));
      expect(roccoRefuses.basicStrategyAction).toBe('SURRENDER');
      expect(roccoRefuses.action.type).toBe('SPLIT');

      // 3. Unsplittable 8,8 vs 10 (canSplit=false, canSurrender=true) MUST SURRENDER in Basic Strategy
      expect(
        computeVegasBasicStrategyAction(
          { cards: [c(8, 'spades'), c(8, 'hearts')], total: 16, isSoft: false, isFromSplit: false, isSplitAce: false },
          10,
          {
            canHit: true,
            canStand: true,
            canDouble: false,
            canSplit: false,
            canSurrender: true,
            canTakeInsurance: false,
            canTakeEvenMoney: false,
            insuranceCostChips: 0,
          },
          's17',
          true,
        ),
      ).toBe('SURRENDER');

      // 4. Personality tweaks MUST NOT override canonical Pair Splits (e.g. Aldous 8,8 vs 7 -> SPLIT, Gus 6,6 vs 4 -> SPLIT)
      let pairGuard = createBlackjackState({
        deckCount: 6,
        ruleSet: 's17',
        tablemates: ['aldous', 'barnaby'],
        difficulty: 'relaxed',
        seed: 1303,
      });
      pairGuard = withStackedShoeTop(pairGuard, [
        { rank: 10 }, { rank: 8 }, { rank: 6 }, { rank: 7 },
        { rank: 10 }, { rank: 8 }, { rank: 6 }, { rank: 9 },
      ]);
      pairGuard = applyBlackjackAction(pairGuard, { type: 'DEAL_HAND' });
      pairGuard = applyBlackjackAction(pairGuard, { type: 'STAND' });
      const aldous88 = chooseBlackjackTablemateAction(
        toBlackjackCpuPublicView(pairGuard, 'tablemate-0'),
        fixedRng(0.01),
      );
      expect(aldous88.action.type).toBe('SPLIT');
      expect(aldous88.deviatedForPersonality).toBe(false);

      // 5. H17 Soft 18 vs 2 is pure Basic Strategy DOUBLE (not falsely labeled as a personality deviation!)
      let soft18H17 = createBlackjackState({
        deckCount: 6,
        ruleSet: 'h17',
        tablemates: ['barnaby'],
        difficulty: 'relaxed',
        seed: 1304,
      });
      soft18H17 = withStackedShoeTop(soft18H17, [
        { rank: 10 }, { rank: 14 }, { rank: 2 },
        { rank: 10 }, { rank: 7 },  { rank: 9 },
      ]);
      soft18H17 = applyBlackjackAction(soft18H17, { type: 'DEAL_HAND' });
      soft18H17 = applyBlackjackAction(soft18H17, { type: 'STAND' });
      const gusSoft18 = chooseBlackjackTablemateAction(
        toBlackjackCpuPublicView(soft18H17, 'tablemate-0'),
        fixedRng(0.01),
      );
      expect(gusSoft18.action.type).toBe('DOUBLE');
      expect(gusSoft18.deviatedForPersonality).toBe(false);
      expect(gusSoft18.reason).toContain('Basic Strategy');
    });

    it('enforces Vegas 3:2-only Even Money (blocked on 6:5), idempotent resolveTablemateInsuranceOffers, and strict tablemate insurance guards', () => {
      // 1. On 6:5 tables, Even Money is STRICTLY FORBIDDEN for both Human and AI tablemates!
      let s65 = createBlackjackState({
        deckCount: 6,
        payoutRatio: '6:5',
        tablemates: ['vesper', 'aldous'],
        difficulty: 'master',
        seed: 1310,
      });
      // Human A+K (Natural BJ), Vesper A+K (Natural BJ), Aldous 9+9, Dealer Ace + 10 (Dealer Natural BJ!)
      s65 = withStackedShoeTop(s65, [
        { rank: 14 }, { rank: 14 }, { rank: 9 }, { rank: 14 },
        { rank: 13 }, { rank: 13 }, { rank: 9 }, { rank: 10 },
      ]);
      s65 = applyBlackjackAction(s65, {
        type: 'DEAL_HAND',
        betChips: 10,
        tablemateBets: { 'tablemate-0': 10, 'tablemate-1': 10 },
      });
      expect(s65.phase).toBe('insurance_offer');
      expect(getBlackjackLegalActions(s65, 'human').canTakeEvenMoney).toBe(false);
      expect(getBlackjackLegalActions(s65, 'tablemate-0').canTakeEvenMoney).toBe(false);
      expect(() => applyBlackjackAction(s65, { type: 'TAKE_EVEN_MONEY' })).toThrow(/Illegal TAKE_EVEN_MONEY/);
      expect(() =>
        applyBlackjackAction(s65, { type: 'TAKE_EVEN_MONEY', actorId: 'tablemate-0' }),
      ).toThrow(/Illegal TAKE_EVEN_MONEY/);

      const resolved65 = resolveTablemateInsuranceOffers(s65);
      expect(resolved65.actions).toEqual([
        { type: 'DECLINE_INSURANCE', actorId: 'tablemate-0' },
        { type: 'DECLINE_INSURANCE', actorId: 'tablemate-1' },
      ]);
      s65 = resolved65.state;
      expect(s65.tablemates[0].insuranceDeclined).toBe(true);
      expect(s65.tablemates[1].insuranceDeclined).toBe(true);

      // Idempotent second call produces ZERO actions & ZERO duplicate history events
      const historyCountBefore = s65.history.length;
      const historySeqBefore = s65.historySeq;
      const resolvedAgain = resolveTablemateInsuranceOffers(s65);
      expect(resolvedAgain.actions).toEqual([]);
      expect(resolvedAgain.state.history.length).toBe(historyCountBefore);
      expect(resolvedAgain.state.historySeq).toBe(historySeqBefore);

      // Already-declined tablemate MUST reject duplicate DECLINE_INSURANCE and TAKE_INSURANCE
      expect(() =>
        applyBlackjackAction(s65, { type: 'DECLINE_INSURANCE', actorId: 'tablemate-0' }),
      ).toThrow(/Illegal DECLINE_INSURANCE/);
      expect(() =>
        applyBlackjackAction(s65, { type: 'TAKE_INSURANCE', actorId: 'tablemate-0' }),
      ).toThrow(/Illegal TAKE_INSURANCE/);

      // Complete hand: Dealer reveals Natural BJ -> Human & Vesper push Natural 21, Aldous loses -$10
      s65 = applyBlackjackAction(s65, { type: 'DECLINE_INSURANCE' });
      expect(s65.phase).toBe('hand_over');
      expect(s65.humanBankrollChips).toBe(1000);
      expect(s65.tablemates[0].bankrollChips).toBe(1000);
      expect(s65.tablemates[1].bankrollChips).toBe(990);
      assertBlackjackShoeConservation(s65);
      assertBlackjackChipConservation(s65);

      // 2. On 3:2 tables, Even Money IS offered and cautious non-master AI (Aldous) can take it
      let s32 = createBlackjackState({
        deckCount: 6,
        payoutRatio: '3:2',
        tablemates: ['aldous'],
        difficulty: 'relaxed',
        seed: 1312,
      });
      s32 = withStackedShoeTop(s32, [
        { rank: 10 }, { rank: 14 }, { rank: 14 },
        { rank: 8 },  { rank: 13 }, { rank: 10 },
      ]);
      s32 = applyBlackjackAction(s32, {
        type: 'DEAL_HAND',
        betChips: 10,
        tablemateBets: { 'tablemate-0': 10 },
      });
      expect(getBlackjackLegalActions(s32, 'tablemate-0').canTakeEvenMoney).toBe(true);
      const fixedLowRng = {
        next: () => 0.1,
        nextInt: () => 0,
        getState: () => 1,
        shuffle: <T>(items: readonly T[]) => [...items],
      };
      const aldousEvenAction = chooseBlackjackTablemateInsurance(
        toBlackjackCpuPublicView(s32, 'tablemate-0'),
        fixedLowRng,
      );
      expect(aldousEvenAction).toEqual({ type: 'TAKE_EVEN_MONEY', actorId: 'tablemate-0' });
      s32 = applyBlackjackAction(s32, aldousEvenAction);
      expect(s32.tablemates[0].hands[0].evenMoneyTaken).toBe(true);
      expect(s32.tablemates[0].bankrollChips).toBe(1010);
      expect(() =>
        applyBlackjackAction(s32, { type: 'DECLINE_INSURANCE', actorId: 'tablemate-0' }),
      ).toThrow(/Illegal DECLINE_INSURANCE/);
      s32 = applyBlackjackAction(s32, { type: 'DECLINE_INSURANCE' });
      expect(s32.phase).toBe('hand_over');
      expect(s32.tablemates[0].bankrollChips).toBe(1010);
      assertBlackjackChipConservation(s32);

      // 3. Already-insured tablemate MUST reject DECLINE_INSURANCE instead of overwriting label
      let insGuard = createBlackjackState({ tablemates: ['aldous'], seed: 1311 });
      insGuard = withStackedShoeTop(insGuard, [
        { rank: 10 }, { rank: 9 }, { rank: 14 },
        { rank: 8 },  { rank: 9 }, { rank: 7 },
      ]);
      insGuard = applyBlackjackAction(insGuard, { type: 'DEAL_HAND', tablemateBets: { 'tablemate-0': 10 } });
      insGuard = applyBlackjackAction(insGuard, { type: 'TAKE_INSURANCE', actorId: 'tablemate-0' });
      expect(() =>
        applyBlackjackAction(insGuard, { type: 'DECLINE_INSURANCE', actorId: 'tablemate-0' }),
      ).toThrow(/Illegal DECLINE_INSURANCE/);
      expect(insGuard.tablemates[0].lastActionLabel).toBe('Insurance');
    });

    it('auto-stands queued Resplit Aces when maxSplitHands or bankroll is exhausted, honors tablemate PLACE_BET/sit-out, clears broke pendingBetChips, and guards NaN config', () => {
      // 1. Resplit Aces hitting maxSplitHands=3 auto-stands Hand 2 cleanly (zero stranded active Split Ace!)
      let resplitCap = createBlackjackState({
        deckCount: 6,
        resplitAces: true,
        maxSplitHands: 3,
        defaultBet: 10,
        seed: 1320,
      });
      resplitCap = stackHeadsUpDeal(resplitCap, [14, 14], [9, 8], [14, 14, 10, 9]);
      resplitCap = applyBlackjackAction(resplitCap, { type: 'DEAL_HAND' });
      resplitCap = applyBlackjackAction(resplitCap, { type: 'SPLIT' });
      expect(resplitCap.phase).toBe('player_turn');
      resplitCap = applyBlackjackAction(resplitCap, { type: 'SPLIT' });
      expect(resplitCap.phase).toBe('hand_over');
      expect(resplitCap.humanHands).toHaveLength(3);
      expect(resplitCap.humanHands.every((h) => h.status === 'stood')).toBe(true);
      assertBlackjackShoeConservation(resplitCap);
      assertBlackjackChipConservation(resplitCap);

      // 2. Resplit Aces exhausting bankroll ($30 bankroll, $10 bet) auto-stands Hand 2 cleanly
      let resplitBroke = createBlackjackState({
        deckCount: 6,
        resplitAces: true,
        maxSplitHands: 4,
        startingBankroll: 30,
        defaultBet: 10,
        seed: 1321,
      });
      resplitBroke = stackHeadsUpDeal(resplitBroke, [14, 14], [9, 8], [14, 14, 10, 9]);
      resplitBroke = applyBlackjackAction(resplitBroke, { type: 'DEAL_HAND' });
      resplitBroke = applyBlackjackAction(resplitBroke, { type: 'SPLIT' });
      resplitBroke = applyBlackjackAction(resplitBroke, { type: 'SPLIT' });
      expect(resplitBroke.phase).toBe('hand_over');
      expect(resplitBroke.humanBankrollChips).toBeGreaterThanOrEqual(0);
      assertBlackjackChipConservation(resplitBroke);

      // 3. PLACE_BET honors actorId for tablemate without mutating human pendingBetChips + explicit 0 sit-out
      let tmBetState = createBlackjackState({
        tablemates: ['vesper', 'barnaby'],
        defaultBet: 10,
        seed: 1322,
      });
      tmBetState = applyBlackjackAction(tmBetState, {
        type: 'PLACE_BET',
        amountChips: 50,
        actorId: 'tablemate-0',
      });
      expect(tmBetState.pendingBetChips).toBe(10);
      expect(tmBetState.tablemates[0].pendingBetChips).toBe(50);
      expect(toBlackjackSceneVisual(tmBetState).seatBetChips?.[tmBetState.tablemates[0].compass]).toBe(50);
      expect(() =>
        applyBlackjackAction(tmBetState, { type: 'PLACE_BET', amountChips: 20, actorId: 'unknown-seat' }),
      ).toThrow(/Unknown PLACE_BET seat/);

      const dealtTm = applyBlackjackAction(tmBetState, {
        type: 'DEAL_HAND',
        tablemateBets: { 'tablemate-1': 0 }, // Explicit sit-out for tablemate-1
      });
      expect(dealtTm.tablemates[0].hands[0].betChips).toBe(50);
      expect(dealtTm.tablemates[1].hands).toHaveLength(0);
      assertBlackjackShoeConservation(dealtTm);
      assertBlackjackChipConservation(dealtTm);

      // 4. Broke human clears pendingBetChips to 0 (no phantom chips!) and REBUY restores a legal default wager
      let broke = createBlackjackState({ startingBankroll: 10, minBet: 5, defaultBet: 10, seed: 1323 });
      broke = stackHeadsUpDeal(broke, [10, 6], [10, 10]);
      broke = applyBlackjackAction(broke, { type: 'DEAL_HAND' });
      broke = applyBlackjackAction(broke, { type: 'RESOLVE_DEALER_PEEK' });
      broke = applyBlackjackAction(broke, { type: 'STAND' });
      broke = applyBlackjackAction(broke, { type: 'START_NEXT_HAND' });
      expect(broke.humanBankrollChips).toBe(0);
      expect(broke.pendingBetChips).toBe(0);
      expect(toBlackjackSceneVisual(broke).seatBetChips?.south).toBeUndefined();

      broke = applyBlackjackAction(broke, { type: 'REBUY', amountChips: 50 });
      expect(broke.humanBankrollChips).toBe(50);
      expect(broke.pendingBetChips).toBe(10);
      expect(toBlackjackSceneVisual(broke).seatBetChips?.south).toBe(10);
      assertBlackjackChipConservation(broke);

      // 5. Non-finite config values safely fall back to valid defaults
      const nanCfg = createBlackjackState({
        maxSplitHands: Number.NaN,
        penetrationMin: Number.NaN,
        penetrationMax: Number.POSITIVE_INFINITY,
        seed: 1324,
      });
      expect(nanCfg.config.maxSplitHands).toBe(4);
      expect(Number.isFinite(nanCfg.cutCardDepthCards)).toBe(true);
      expect(nanCfg.cutCardDepthCards).toBeGreaterThanOrEqual(56);
      expect(nanCfg.cutCardDepthCards).toBeLessThanOrEqual(94);

      // 6. Natural BJ + Insurance vs Dealer Natural BJ headline credits the +$10 Insurance profit
      let bjIns = createBlackjackState({ defaultBet: 10, seed: 1325 });
      bjIns = stackHeadsUpDeal(bjIns, [14, 13], [14, 12]);
      bjIns = applyBlackjackAction(bjIns, { type: 'DEAL_HAND' });
      bjIns = applyBlackjackAction(bjIns, { type: 'TAKE_INSURANCE' });
      expect(bjIns.phase).toBe('hand_over');
      expect(bjIns.humanBankrollChips).toBe(1010);
      expect(bjIns.headline).toContain('Insurance');
      expect(bjIns.detail).toContain('+$10');
      assertBlackjackChipConservation(bjIns);
    });

    it('survives exact 52-card 1-deck exhaustion (0 shoe + 0 discardTray live simultaneously) and reshuffles cleanly on next hand', () => {
      let s = createBlackjackState({
        deckCount: 1,
        tablemates: ['barnaby', 'vesper', 'bramwell'],
        startingBankroll: 5000,
        defaultBet: 10,
        maxSplitHands: 4,
        seed: 1330,
      });

      const full52Order: Array<{ rank: Rank; suit: Card['suit'] }> = [
        // Deal R1: H, T0, T1, T2, D
        { rank: 2, suit: 'spades' }, { rank: 3, suit: 'spades' }, { rank: 4, suit: 'spades' }, { rank: 5, suit: 'spades' }, { rank: 6, suit: 'spades' },
        // Deal R2: H, T0, T1, T2, D
        { rank: 2, suit: 'hearts' }, { rank: 3, suit: 'hearts' }, { rank: 4, suit: 'hearts' }, { rank: 5, suit: 'hearts' }, { rank: 6, suit: 'hearts' },
        // Human 4-split + hits
        { rank: 2, suit: 'diamonds' }, { rank: 2, suit: 'clubs' },
        { rank: 14, suit: 'spades' }, { rank: 14, suit: 'hearts' },
        { rank: 14, suit: 'diamonds' }, { rank: 14, suit: 'clubs' }, { rank: 6, suit: 'diamonds' },
        { rank: 6, suit: 'clubs' }, { rank: 7, suit: 'spades' }, { rank: 7, suit: 'hearts' },
        { rank: 7, suit: 'diamonds' }, { rank: 7, suit: 'clubs' },
        { rank: 8, suit: 'spades' }, { rank: 8, suit: 'hearts' },
        { rank: 8, suit: 'diamonds' }, { rank: 8, suit: 'clubs' },
        // T0 4-split + hits
        { rank: 3, suit: 'diamonds' }, { rank: 3, suit: 'clubs' },
        { rank: 9, suit: 'spades' }, { rank: 9, suit: 'hearts' },
        { rank: 9, suit: 'diamonds' }, { rank: 9, suit: 'clubs' },
        { rank: 10, suit: 'spades' }, { rank: 10, suit: 'hearts' },
        { rank: 10, suit: 'diamonds' }, { rank: 10, suit: 'clubs' },
        // T1 4-split + hits
        { rank: 4, suit: 'diamonds' }, { rank: 4, suit: 'clubs' },
        { rank: 11, suit: 'spades' }, { rank: 11, suit: 'hearts' },
        { rank: 11, suit: 'diamonds' }, { rank: 11, suit: 'clubs' },
        { rank: 12, suit: 'spades' }, { rank: 12, suit: 'hearts' },
        { rank: 12, suit: 'diamonds' }, { rank: 12, suit: 'clubs' },
        // T2 splits -> exhausts last 2 cards (Kd, Kc)!
        { rank: 5, suit: 'diamonds' }, { rank: 5, suit: 'clubs' },
        { rank: 13, suit: 'spades' }, { rank: 13, suit: 'hearts' },
        { rank: 13, suit: 'diamonds' }, { rank: 13, suit: 'clubs' },
      ];
      expect(full52Order).toHaveLength(52);

      s = withStackedShoeTop(s, full52Order);
      s = applyBlackjackAction(s, { type: 'DEAL_HAND' });

      let hitZeroRemaining = false;
      while (s.phase === 'player_turn') {
        const legal = getBlackjackLegalActions(s);
        if (legal.canSplit) s = applyBlackjackAction(s, { type: 'SPLIT' });
        else if (legal.canHit) s = applyBlackjackAction(s, { type: 'HIT' });
        else s = applyBlackjackAction(s, { type: 'STAND' });
        assertBlackjackShoeConservation(s);
        assertBlackjackChipConservation(s);
      }
      while (s.phase === 'tablemate_turn') {
        const actorId = s.activeActorId!;
        const legal = getBlackjackLegalActions(s, actorId);
        if (s.shoe.length === 0 && s.discardTray.length === 0) {
          hitZeroRemaining = true;
          expect(legal.canHit).toBe(false);
          expect(legal.canDouble).toBe(false);
          expect(legal.canSplit).toBe(false);
          expect(legal.canStand).toBe(true);
          const aiDec = chooseBlackjackTablemateAction(toBlackjackCpuPublicView(s, actorId));
          expect(aiDec.action.type).toBe('STAND');
        }
        if (legal.canSplit) s = applyBlackjackAction(s, { type: 'SPLIT', actorId });
        else if (legal.canHit) s = applyBlackjackAction(s, { type: 'HIT', actorId });
        else s = applyBlackjackAction(s, { type: 'STAND', actorId });
        assertBlackjackShoeConservation(s);
        assertBlackjackChipConservation(s);
      }

      expect(hitZeroRemaining).toBe(true);
      expect(s.phase).toBe('hand_over');
      expect(s.shoe).toHaveLength(0);
      expect(s.discardTray).toHaveLength(0);

      // Next hand sweeps all 52 live cards and reshuffles Shoe #2 cleanly!
      s = applyBlackjackAction(s, { type: 'START_NEXT_HAND' });
      expect(s.shoeNumber).toBe(2);
      expect(s.shoe).toHaveLength(52);
      expect(s.discardTray).toHaveLength(0);
      assertBlackjackShoeConservation(s);
      assertBlackjackChipConservation(s);
    });

    it('passes 2-deck & 8-deck Monte Carlo with tablemate insurance, odd $5 splits/doubles/rebuys, bounded history, and 1:1 DirectorVisualContract bridge', () => {
      for (const deckCount of [2, 8] as const) {
        let s = createBlackjackState({
          deckCount,
          ruleSet: deckCount === 2 ? 'h17' : 's17',
          payoutRatio: deckCount === 2 ? '6:5' : '3:2',
          tablemates: ['barnaby', 'vesper', 'aldous'],
          startingBankroll: 120,
          defaultBet: 5,
          minBet: 1,
          difficulty: 'club',
          seed: 1400 + deckCount,
        });

        for (let i = 0; i < 150; i += 1) {
          if (s.humanBankrollChips < 40) {
            s = applyBlackjackAction(s, { type: 'REBUY', amountChips: 100, actorId: 'human' });
          }
          for (const tm of s.tablemates) {
            if (tm.bankrollChips < 40) {
              s = applyBlackjackAction(s, { type: 'REBUY', amountChips: 100, actorId: tm.seatId });
            }
          }
          s = applyBlackjackAction(s, { type: 'DEAL_HAND', betChips: i % 2 === 0 ? 5 : 15 });
          if (s.phase === 'dealer_peek') {
            s = applyBlackjackAction(s, { type: 'RESOLVE_DEALER_PEEK' });
          }
          if (s.phase === 'insurance_offer') {
            s = resolveTablemateInsuranceOffers(s).state;
            s = applyBlackjackAction(s, { type: 'DECLINE_INSURANCE' });
          }
          while (s.phase === 'player_turn') {
            const hand = s.humanHands[s.activeSplitIndex];
            const legal = getBlackjackLegalActions(s);
            const act = computeVegasBasicStrategyAction(
              hand,
              s.dealerCards[0].rank,
              legal,
              s.config.ruleSet,
              s.config.allowDoubleAfterSplit,
            );
            s = applyBlackjackAction(s, { type: act });
          }
          if (s.phase === 'tablemate_turn') {
            s = resolveAllBlackjackTablemates(s).state;
          }
          assertBlackjackShoeConservation(s);
          assertBlackjackChipConservation(s);

          // Bounded history buffer prevents O(N^2) mobile memory leaks while preserving monotonic seq
          expect(s.history.length).toBeLessThanOrEqual(300);
          if (s.history.length >= 2) {
            expect(s.history[s.history.length - 1].seq).toBeGreaterThan(s.history[0].seq);
          }

          // Compile-time & runtime 1:1 compatibility with PokerBlackjackVisualState (PokerBlackjackPropsRig)
          if (i % 30 === 0) {
            const visual: PokerBlackjackVisualState = toBlackjackBroadcastSnapshot(s).sceneVisual;
            expect(visual.mode).toBe('blackjack');
            expect(visual.blackjackShoe?.totalCards).toBe(deckCount * 52);
          }

          s = applyBlackjackAction(s, { type: 'START_NEXT_HAND' });
        }
        expect(s.shoeNumber).toBeGreaterThan(1);
      }
    });
  });

  // -------------------------------------------------------------------------
  // 11. Red-Team P1 & P2 Regression Suite (All 4 P1s + All 10 P2s)
  // -------------------------------------------------------------------------
  describe('Red-Team P1 & P2 Regression Suite', () => {
    it('[P1-1] strictly masks unrevealed dealer hole card in sceneVisual across all pre-reveal phases and reveals only on hand_over', () => {
      const base = createBlackjackState({
        deckCount: 6,
        tablemates: ['vesper'],
        defaultBet: 10,
        seed: 2101,
      });

      // Secret hole card is Ace of Hearts (rank 14, hearts) under Dealer King of Diamonds
      let state = withStackedShoeTop(base, [
        { rank: 10, suit: 'spades' },   // Human 1
        { rank: 9, suit: 'clubs' },     // tm0 1
        { rank: 13, suit: 'diamonds' }, // Dealer upcard K♦
        { rank: 8, suit: 'spades' },    // Human 2 -> 18
        { rank: 9, suit: 'hearts' },    // tm0 2 -> 18
        { rank: 14, suit: 'hearts' },   // Dealer secret hole A♥ (Natural BJ)
      ]);
      state = applyBlackjackAction(state, { type: 'DEAL_HAND' });
      expect(state.phase).toBe('dealer_peek');

      const peekVisual = toBlackjackBroadcastSnapshot(state).sceneVisual;
      expect(peekVisual.blackjackDealerCards?.[0]).toEqual({
        card: state.dealerCards[0],
        faceUp: true,
      });
      expect(peekVisual.blackjackDealerCards?.[1]).toEqual({
        card: { id: 'dealer-hole-hidden', suit: 'spades', rank: 2 },
        faceUp: false,
      });
      expect(peekVisual.blackjackDealerCards?.[1].card.id).not.toBe(state.dealerCards[1].id);

      // Verify during insurance_offer, player_turn, and tablemate_turn with non-BJ hole card (e.g. Q♥)
      let nonBj = withStackedShoeTop(base, [
        { rank: 10, suit: 'spades' },
        { rank: 9, suit: 'clubs' },
        { rank: 14, suit: 'diamonds' }, // Dealer Ace upcard -> insurance_offer
        { rank: 8, suit: 'spades' },
        { rank: 9, suit: 'hearts' },
        { rank: 7, suit: 'hearts' },    // Dealer secret hole 7♥ (Soft 18)
      ]);
      nonBj = applyBlackjackAction(nonBj, { type: 'DEAL_HAND' });
      expect(nonBj.phase).toBe('insurance_offer');
      expect(toBlackjackBroadcastSnapshot(nonBj).sceneVisual.blackjackDealerCards?.[1]).toEqual({
        card: { id: 'dealer-hole-hidden', suit: 'spades', rank: 2 },
        faceUp: false,
      });

      nonBj = applyBlackjackAction(nonBj, { type: 'DECLINE_INSURANCE' });
      expect(nonBj.phase).toBe('player_turn');
      expect(toBlackjackBroadcastSnapshot(nonBj).sceneVisual.blackjackDealerCards?.[1]).toEqual({
        card: { id: 'dealer-hole-hidden', suit: 'spades', rank: 2 },
        faceUp: false,
      });

      nonBj = applyBlackjackAction(nonBj, { type: 'STAND' });
      expect(nonBj.phase).toBe('tablemate_turn');
      expect(toBlackjackBroadcastSnapshot(nonBj).sceneVisual.blackjackDealerCards?.[1]).toEqual({
        card: { id: 'dealer-hole-hidden', suit: 'spades', rank: 2 },
        faceUp: false,
      });

      // After settlement (hand_over), real hole card is revealed faceUp: true
      const settled = resolveAllBlackjackTablemates(nonBj).state;
      expect(settled.phase).toBe('hand_over');
      expect(toBlackjackBroadcastSnapshot(settled).sceneVisual.blackjackDealerCards?.[1]).toEqual({
        card: settled.dealerCards[1],
        faceUp: true,
      });
    });

    it('[P1-2] rejects stale human HIT/STAND/DOUBLE/SPLIT/SURRENDER actions lacking actorId during tablemate_turn', () => {
      let state = createBlackjackState({
        deckCount: 6,
        tablemates: ['barnaby'],
        allowLateSurrender: true,
        defaultBet: 10,
        seed: 2102,
      });
      state = withStackedShoeTop(state, [
        { rank: 10 }, // Human 1
        { rank: 8 },  // tm0 1 (pair of 8s -> legal to split/double/surrender/hit/stand!)
        { rank: 7 },  // Dealer upcard 7
        { rank: 9 },  // Human 2 -> 19
        { rank: 8 },  // tm0 2 -> 8,8
        { rank: 10 }, // Dealer hole
      ]);
      state = applyBlackjackAction(state, { type: 'DEAL_HAND' });
      state = applyBlackjackAction(state, { type: 'STAND' });
      expect(state.phase).toBe('tablemate_turn');
      expect(state.activeActorId).toBe('tablemate-0');

      const beforeJson = JSON.stringify(state);
      for (const actionType of ['HIT', 'STAND', 'DOUBLE', 'SPLIT', 'SURRENDER'] as const) {
        expect(() => applyBlackjackAction(state, { type: actionType })).toThrow(
          new RegExp(`Illegal ${actionType} for human during phase "tablemate_turn"`),
        );
      }
      expect(JSON.stringify(state)).toBe(beforeJson);

      // Explicit tablemate actorId still executes cleanly
      const tmActed = applyBlackjackAction(state, { type: 'STAND', actorId: 'tablemate-0' });
      expect(tmActed.phase).toBe('hand_over');
      assertBlackjackChipConservation(tmActed);
    });

    it('[P1-3 & P1-4] honors observable dealer_peek on 10/Ace AND tablemate Insurance/Even Money when Human is all-in', () => {
      // Case A: Human is all-in ($0 bankroll left, non-BJ) while tablemate-0 HAS $1000 bankroll -> enters insurance_offer!
      let allInHumanWithTm = createBlackjackState({
        deckCount: 6,
        payoutRatio: '3:2',
        tablemates: ['aldous', 'barnaby'],
        startingBankroll: 1000,
        minBet: 1,
        maxBet: 1000,
        defaultBet: 10,
        difficulty: 'relaxed',
        seed: 2103,
      });
      // Human bets all $1000 (bankroll -> 0, holds 10+8); tm0 bets $10 (holds 9+9); tm1 bets $10 (holds 10+9); Dealer Ace + K (Natural BJ!)
      allInHumanWithTm = withStackedShoeTop(allInHumanWithTm, [
        { rank: 10 }, { rank: 9 }, { rank: 10 }, { rank: 14 },
        { rank: 8 },  { rank: 9 }, { rank: 9 },  { rank: 13 },
      ]);
      allInHumanWithTm = applyBlackjackAction(allInHumanWithTm, {
        type: 'DEAL_HAND',
        betChips: 1000,
        tablemateBets: { 'tablemate-0': 10, 'tablemate-1': 10 },
      });

      expect(allInHumanWithTm.phase).toBe('insurance_offer');
      expect(allInHumanWithTm.dealerPeekBeat).toBe('peeking_ace');
      expect(allInHumanWithTm.humanBankrollChips).toBe(0);
      expect(getBlackjackLegalActions(allInHumanWithTm, 'human').canTakeInsurance).toBe(false);
      expect(getBlackjackLegalActions(allInHumanWithTm, 'human').canTakeEvenMoney).toBe(false);
      expect(getBlackjackLegalActions(allInHumanWithTm, 'tablemate-0').canTakeInsurance).toBe(true);
      expect(toBlackjackSceneVisual(allInHumanWithTm).blackjackShoe?.dealerPeekingHoleCard).toBe(true);

      // Tablemate-0 takes Insurance, tablemate-1 resolved via resolveTablemateInsuranceOffers
      let branchResolvePeek = applyBlackjackAction(allInHumanWithTm, {
        type: 'TAKE_INSURANCE',
        actorId: 'tablemate-0',
      });
      const resolvedTm = resolveTablemateInsuranceOffers(branchResolvePeek);
      expect(resolvedTm.actions).toEqual([{ type: 'DECLINE_INSURANCE', actorId: 'tablemate-1' }]);
      branchResolvePeek = resolvedTm.state;
      expect(branchResolvePeek.phase).toBe('insurance_offer');

      // Both RESOLVE_DEALER_PEEK and DECLINE_INSURANCE cleanly advance into completeDealerPeek!
      const viaResolvePeek = applyBlackjackAction(branchResolvePeek, { type: 'RESOLVE_DEALER_PEEK' });
      expect(viaResolvePeek.phase).toBe('hand_over');
      expect(viaResolvePeek.dealerPeekBeat).toBe('dealer_blackjack_reveal');
      expect(viaResolvePeek.tablemates[0].insuranceNetPayoutChips).toBe(10); // 2:1 on $5!
      expect(viaResolvePeek.tablemates[0].bankrollChips).toBe(1000);
      expect(viaResolvePeek.tablemates[1].bankrollChips).toBe(990);
      expect(viaResolvePeek.humanBankrollChips).toBe(0);
      assertBlackjackChipConservation(viaResolvePeek);

      const viaDecline = applyBlackjackAction(branchResolvePeek, { type: 'DECLINE_INSURANCE' });
      expect(viaDecline.phase).toBe('hand_over');
      expect(viaDecline.tablemates[0].insuranceNetPayoutChips).toBe(10);
      assertBlackjackChipConservation(viaDecline);

      // Case B: Dealer Ace when Human AND Tablemate are BOTH all-in with no 3:2 BJ -> enters observable dealer_peek (peeking_ace)
      let allSeatsAllIn = createBlackjackState({
        deckCount: 6,
        payoutRatio: '3:2',
        tablemates: ['vesper'],
        startingBankroll: 10,
        minBet: 1,
        maxBet: 10,
        defaultBet: 10,
        seed: 2104,
      });
      allSeatsAllIn = withStackedShoeTop(allSeatsAllIn, [
        { rank: 10 }, { rank: 9 }, { rank: 14 },
        { rank: 8 },  { rank: 9 }, { rank: 6 },
      ]);
      allSeatsAllIn = applyBlackjackAction(allSeatsAllIn, {
        type: 'DEAL_HAND',
        betChips: 10,
        tablemateBets: { 'tablemate-0': 10 },
      });
      expect(allSeatsAllIn.phase).toBe('dealer_peek');
      expect(allSeatsAllIn.dealerPeekBeat).toBe('peeking_ace');
      expect(toBlackjackSceneVisual(allSeatsAllIn).blackjackShoe?.dealerPeekingHoleCard).toBe(true);
      expect(toBlackjackSceneVisual(allSeatsAllIn).blackjackInsuranceActive).toBe(false);

      allSeatsAllIn = applyBlackjackAction(allSeatsAllIn, { type: 'RESOLVE_DEALER_PEEK' });
      expect(allSeatsAllIn.phase).toBe('player_turn');
      expect(allSeatsAllIn.dealerPeekBeat).toBe('safe_continue');

      // RESOLVE_DEALER_PEEK MUST reject while human still has an active insurance offer or in non-peek phases
      expect(() => applyBlackjackAction(allSeatsAllIn, { type: 'RESOLVE_DEALER_PEEK' })).toThrow(
        /Illegal RESOLVE_DEALER_PEEK/,
      );
      let openHumanIns = createBlackjackState({ defaultBet: 10, seed: 2105 });
      openHumanIns = stackHeadsUpDeal(openHumanIns, [10, 8], [14, 7]);
      openHumanIns = applyBlackjackAction(openHumanIns, { type: 'DEAL_HAND' });
      expect(openHumanIns.phase).toBe('insurance_offer');
      expect(() => applyBlackjackAction(openHumanIns, { type: 'RESOLVE_DEALER_PEEK' })).toThrow(
        /Illegal RESOLVE_DEALER_PEEK/,
      );
    });

    it('[P2-1, P2-2 & P2-4] enforces integer chip wagers, rejects invalid tablemateBets, and guards REBUY phase', () => {
      // Config wager bounds floored to integer while bankroll retains exact 2-decimal precision
      let state = createBlackjackState({
        minBet: 5.9,
        maxBet: 50.8,
        defaultBet: 10.7,
        startingBankroll: 100.5,
        tablemates: ['vesper', 'barnaby'],
        seed: 2106,
      });
      expect(state.config.minBet).toBe(5);
      expect(state.config.maxBet).toBe(50);
      expect(state.config.defaultBet).toBe(10);
      expect(state.humanBankrollChips).toBe(100.5);
      expect(state.pendingBetChips).toBe(10);

      // PLACE_BET enforces Math.floor integer wagers & rejects fractional sub-minBet ($0.01)
      expect(() => applyBlackjackAction(state, { type: 'PLACE_BET', amountChips: 0.01 })).toThrow(
        /Illegal PLACE_BET/,
      );
      expect(() => applyBlackjackAction(state, { type: 'PLACE_BET', amountChips: 4.99 })).toThrow(
        /Illegal PLACE_BET/,
      );
      state = applyBlackjackAction(state, { type: 'PLACE_BET', amountChips: 12.9 });
      expect(state.pendingBetChips).toBe(12);

      // DEAL_HAND rejects fractional sub-minBet, rejects non-zero < minBet tablemateBets (NEVER coerces 0.001 to $10!)
      expect(() => applyBlackjackAction(state, { type: 'DEAL_HAND', betChips: 0.01 })).toThrow(
        /Illegal DEAL_HAND/,
      );
      expect(() =>
        applyBlackjackAction(state, {
          type: 'DEAL_HAND',
          betChips: 10,
          tablemateBets: { 'tablemate-0': 0.001 },
        }),
      ).toThrow(/Illegal bet/);
      expect(() =>
        applyBlackjackAction(state, {
          type: 'DEAL_HAND',
          betChips: 10,
          tablemateBets: { 'tablemate-0': 4 },
        }),
      ).toThrow(/Illegal bet/);
      expect(() =>
        applyBlackjackAction(state, {
          type: 'DEAL_HAND',
          betChips: 10,
          tablemateBets: { 'tablemate-0': 60 },
        }),
      ).toThrow(/Illegal bet/);

      // REBUY floors integer chips & rejects < 1
      expect(() => applyBlackjackAction(state, { type: 'REBUY', amountChips: 0.5 })).toThrow(
        /Illegal REBUY/,
      );
      state = applyBlackjackAction(state, { type: 'REBUY', amountChips: 25.9 });
      expect(state.humanBankrollChips).toBe(125.5);

      // Deal with integer-floored betChips & tablemateBets (0 = sit-out, 11.8 -> 11)
      let active = withStackedShoeTop(state, [
        { rank: 10 }, { rank: 9 }, { rank: 10 },
        { rank: 8 },  { rank: 9 }, { rank: 7 },
      ]);
      active = applyBlackjackAction(active, {
        type: 'DEAL_HAND',
        betChips: 11.8,
        tablemateBets: { 'tablemate-0': 15.7, 'tablemate-1': 0 },
      });
      expect(active.humanHands[0].betChips).toBe(11);
      expect(active.tablemates[0].hands[0].betChips).toBe(15);
      expect(active.tablemates[1].hands).toHaveLength(0);

      // [P2-4] REBUY MUST throw during dealer_peek, player_turn, tablemate_turn, and insurance_offer!
      expect(active.phase).toBe('dealer_peek');
      expect(() => applyBlackjackAction(active, { type: 'REBUY', amountChips: 50 })).toThrow(
        /Illegal REBUY during phase "dealer_peek"/,
      );
      active = applyBlackjackAction(active, { type: 'RESOLVE_DEALER_PEEK' });
      expect(active.phase).toBe('player_turn');
      expect(() => applyBlackjackAction(active, { type: 'REBUY', amountChips: 50 })).toThrow(
        /Illegal REBUY during phase "player_turn"/,
      );
      active = applyBlackjackAction(active, { type: 'STAND' });
      expect(active.phase).toBe('tablemate_turn');
      expect(() => applyBlackjackAction(active, { type: 'REBUY', amountChips: 50 })).toThrow(
        /Illegal REBUY during phase "tablemate_turn"/,
      );
      active = resolveAllBlackjackTablemates(active).state;
      expect(active.phase).toBe('hand_over');
      // REBUY IS legal in hand_over
      active = applyBlackjackAction(active, { type: 'REBUY', amountChips: 50 });
      assertBlackjackChipConservation(active);

      // REBUY also rejected in insurance_offer
      let insPhase = createBlackjackState({ defaultBet: 10, seed: 2107 });
      insPhase = stackHeadsUpDeal(insPhase, [10, 8], [14, 7]);
      insPhase = applyBlackjackAction(insPhase, { type: 'DEAL_HAND' });
      expect(insPhase.phase).toBe('insurance_offer');
      expect(() => applyBlackjackAction(insPhase, { type: 'REBUY', amountChips: 50 })).toThrow(
        /Illegal REBUY during phase "insurance_offer"/,
      );

      // START_NEXT_HAND clamps fractional bankroll ($10.50) to whole integer pendingBetChips ($10)
      let fracBankroll = createBlackjackState({
        startingBankroll: 12,
        minBet: 5,
        defaultBet: 10,
        seed: 2108,
      });
      fracBankroll = stackHeadsUpDeal(fracBankroll, [10, 6], [9, 10]);
      fracBankroll = applyBlackjackAction(fracBankroll, { type: 'DEAL_HAND', betChips: 5 });
      fracBankroll = applyBlackjackAction(fracBankroll, { type: 'SURRENDER' }); // bankroll = 12 - 2.5 = 9.5
      expect(fracBankroll.humanBankrollChips).toBe(9.5);
      fracBankroll = applyBlackjackAction(fracBankroll, { type: 'START_NEXT_HAND' });
      expect(fracBankroll.pendingBetChips).toBe(5);
      // Now test bankroll $10.50 with prior pendingBetChips $15 -> clamps to integer $10 (NOT $10.50!)
      let fracClamp = createBlackjackState({
        startingBankroll: 13,
        minBet: 5,
        defaultBet: 10,
        seed: 2109,
      });
      fracClamp = stackHeadsUpDeal(fracClamp, [10, 6], [9, 10]);
      fracClamp = applyBlackjackAction(fracClamp, { type: 'DEAL_HAND', betChips: 5 });
      fracClamp = applyBlackjackAction(fracClamp, { type: 'SURRENDER' }); // bankroll = 10.5
      fracClamp = { ...fracClamp, pendingBetChips: 15 };
      fracClamp = applyBlackjackAction(fracClamp, { type: 'START_NEXT_HAND' });
      expect(fracClamp.humanBankrollChips).toBe(10.5);
      expect(fracClamp.pendingBetChips).toBe(10);
      expect(Number.isInteger(fracClamp.pendingBetChips)).toBe(true);
    });

    it('[P2-5 & P2-8] prevents natural 4-seat 1-deck mid-hand recycles, keeps isNearShuffle honest, and voids unresolved hands on 52/52 exhaustion', () => {
      // 1. 4-seat 1-deck normal play over 200 hands should produce ZERO mid-hand shoe_recycle events
      let oneDeck = createBlackjackState({
        deckCount: 1,
        tablemates: ['barnaby', 'vesper', 'bramwell'],
        startingBankroll: 5000,
        defaultBet: 10,
        seed: 2110,
      });
      for (let i = 0; i < 200; i += 1) {
        oneDeck = applyBlackjackAction(oneDeck, { type: 'DEAL_HAND', betChips: 10 });
        if (oneDeck.phase === 'dealer_peek') {
          oneDeck = applyBlackjackAction(oneDeck, { type: 'RESOLVE_DEALER_PEEK' });
        }
        if (oneDeck.phase === 'insurance_offer') {
          oneDeck = resolveTablemateInsuranceOffers(oneDeck).state;
          oneDeck = applyBlackjackAction(oneDeck, { type: 'DECLINE_INSURANCE' });
        }
        while (oneDeck.phase === 'player_turn') {
          const hand = oneDeck.humanHands[oneDeck.activeSplitIndex];
          const act = computeVegasBasicStrategyAction(
            hand,
            oneDeck.dealerCards[0].rank,
            getBlackjackLegalActions(oneDeck),
            oneDeck.config.ruleSet,
            oneDeck.config.allowDoubleAfterSplit,
          );
          oneDeck = applyBlackjackAction(oneDeck, { type: act });
        }
        if (oneDeck.phase === 'tablemate_turn') {
          oneDeck = resolveAllBlackjackTablemates(oneDeck).state;
        }
        expect(oneDeck.history.some((e) => e.kind === 'shoe_recycle')).toBe(false);
        assertBlackjackShoeConservation(oneDeck);
        assertBlackjackChipConservation(oneDeck);
        oneDeck = applyBlackjackAction(oneDeck, { type: 'START_NEXT_HAND' });
      }

      // 2. When shuffleRequiredAfterHand === true after synthetic recycle, cutCardReached & dealerBustOdds.isNearShuffle stay true
      let rec = createBlackjackState({ deckCount: 1, startingBankroll: 1000, defaultBet: 10, seed: 2111 });
      rec = stackHeadsUpDeal(rec, [10, 6], [6, 10], [3]);
      rec = applyBlackjackAction(rec, { type: 'DEAL_HAND' });
      rec = applyBlackjackAction(rec, { type: 'STAND' });
      rec = applyBlackjackAction(rec, { type: 'START_NEXT_HAND' });
      const trimmed: BlackjackState = {
        ...rec,
        cutCardDepthCards: 5,
        cutCardReached: false,
        shuffleRequiredAfterHand: false,
        discardTray: [...rec.discardTray, ...rec.shoe.slice(0, rec.shoe.length - 4)],
        shoe: rec.shoe.slice(rec.shoe.length - 4),
      };
      let postRec = applyBlackjackAction(trimmed, { type: 'DEAL_HAND' });
      if (postRec.phase === 'dealer_peek') {
        postRec = applyBlackjackAction(postRec, { type: 'RESOLVE_DEALER_PEEK' });
      }
      if (postRec.phase === 'insurance_offer') {
        postRec = applyBlackjackAction(postRec, { type: 'DECLINE_INSURANCE' });
      }
      if (postRec.phase === 'player_turn' && getBlackjackLegalActions(postRec).canHit) {
        postRec = applyBlackjackAction(postRec, { type: 'HIT' });
      }
      while (postRec.phase === 'player_turn') {
        postRec = applyBlackjackAction(postRec, { type: 'STAND' });
      }
      expect(postRec.shuffleRequiredAfterHand).toBe(true);
      expect(postRec.cutCardReached).toBe(true);
      const recSnap = toBlackjackBroadcastSnapshot(postRec);
      expect(recSnap.shoe.cutCardReached).toBe(true);
      expect(recSnap.dealerBustOdds?.isNearShuffle).toBe(true);
      expect(recSnap.dealerBustOdds?.cardsUntilCutCard).toBe(0);

      // 3. Synthetic 52/52 exhaustion inside resolveDealerAndSettle: forced-stand player 10 MUST push (NEVER lose to illegal Dealer 12!)
      let exh = createBlackjackState({
        deckCount: 1,
        startingBankroll: 1000,
        defaultBet: 10,
        seed: 2112,
      });
      exh = stackHeadsUpDeal(exh, [4, 6], [6, 6]); // Human 10 vs Dealer 12
      exh = applyBlackjackAction(exh, { type: 'DEAL_HAND', betChips: 10 });
      // Synthetically hold remaining 48 cards in a tablemate-free mock: simulate 0 shoe + 0 discardTray by moving 48 cards into an already-settled hand
      const syntheticExhausted: BlackjackState = {
        ...exh,
        tablemates: [
          {
            seatId: 'tablemate-0',
            name: 'Exhaustion Seat',
            mascotId: 'vesper',
            compass: 'west_near',
            bankrollChips: 990,
            hands: [
              {
                handIndex: 0,
                betChips: 10,
                cards: [...exh.shoe],
                total: 99,
                isSoft: false,
                isNaturalBlackjack: false,
                isFromSplit: false,
                isSplitAce: false,
                status: 'busted',
                outcome: 'bust',
                netPayoutChips: -10,
                settled: true,
              },
            ],
            activeHandIndex: 0,
            insuranceBetChips: 0,
            insuranceDeclined: false,
            insuranceSettled: true,
            insuranceNetPayoutChips: 0,
            reactionMood: 'groan',
          },
        ],
        shoe: [],
        discardTray: [],
        houseNetChips: 10,
        initialTotalBankrolls: 2000,
      };
      assertBlackjackShoeConservation(syntheticExhausted);
      assertBlackjackChipConservation(syntheticExhausted);

      // Human holding 10 cannot hit (0 drawable cards) -> forced to STAND against Dealer 12!
      expect(getBlackjackLegalActions(syntheticExhausted).canHit).toBe(false);
      const settledExh = applyBlackjackAction(syntheticExhausted, { type: 'STAND' });
      expect(settledExh.phase).toBe('hand_over');
      expect(settledExh.humanHands[0].outcome).toBe('push');
      expect(settledExh.humanHands[0].netPayoutChips).toBe(0);
      expect(settledExh.humanBankrollChips).toBe(1000); // Full $10 wager returned cleanly!
      expect(settledExh.history.some((e) => e.kind === 'dealer_stand')).toBe(false); // Never logs illegal "Dealer stands on 12"!
      assertBlackjackShoeConservation(settledExh);
      assertBlackjackChipConservation(settledExh);
    });

    it('[P2-6 & P2-7] formats Split-Even & Dealer-Bust Even-Money headlines and clears swept chips in sceneVisual', () => {
      // 1. Split-Even headline when Dealer stands + swept chips in sceneVisual!
      let splitEven = createBlackjackState({
        deckCount: 6,
        startingBankroll: 1000,
        defaultBet: 10,
        seed: 2113,
      });
      // Human 8,8 vs Dealer 9,9 (18). Split draws: 10 (Hand 0 = 18 -> hit -> bust? Better: 10 -> 18 vs 19? Let's make Dealer 19, Hand 0 = 20 win, Hand 1 = 18 lose!)
      splitEven = stackHeadsUpDeal(splitEven, [10, 10], [9, 10], [10, 8]);
      splitEven = applyBlackjackAction(splitEven, { type: 'DEAL_HAND' });
      splitEven = applyBlackjackAction(splitEven, { type: 'SPLIT' });
      splitEven = applyBlackjackAction(splitEven, { type: 'STAND' }); // Hand 0 = 20 (wins +10)
      splitEven = applyBlackjackAction(splitEven, { type: 'STAND' }); // Hand 1 = 18 (loses -10)
      expect(splitEven.phase).toBe('hand_over');
      expect(splitEven.headline).toBe('Split Even — Break-Even Hand');

      // [P2-7] Post-settlement sceneVisual clears ALL swept chips while telemetry preserves betChips!
      const postSnap = toBlackjackBroadcastSnapshot(splitEven);
      expect(postSnap.humanHands.map((h) => h.betChips)).toEqual([10, 10]);
      expect(postSnap.sceneVisual.blackjackSplitHands?.map((h) => h.betChips)).toEqual([0, 0]);
      expect(Object.keys(postSnap.sceneVisual.seatBetChips ?? {})).toEqual([]);

      // Mid-hand split bust clears Hand 0's swept chips while keeping Hand 1's active betChips!
      let midBust = createBlackjackState({
        deckCount: 6,
        tablemates: ['vesper'],
        startingBankroll: 1000,
        defaultBet: 10,
        seed: 2114,
      });
      midBust = withStackedShoeTop(midBust, [
        { rank: 8 }, { rank: 10 }, { rank: 6 },
        { rank: 8 }, { rank: 10 }, { rank: 10 },
        { rank: 6 }, { rank: 9 },  { rank: 10 }, // Split draws: 6 (Hand 0 = 14), 9 (Hand 1 = 17); Hit Hand 0 draws 10 -> Bust 24!
        { rank: 10 },                            // Dealer draw on 16 -> Bust 26!
      ]);
      midBust = applyBlackjackAction(midBust, {
        type: 'DEAL_HAND',
        betChips: 10,
        tablemateBets: { 'tablemate-0': 10 },
      });
      midBust = applyBlackjackAction(midBust, { type: 'SPLIT' });
      midBust = applyBlackjackAction(midBust, { type: 'HIT' }); // Hand 0 busts (settled = true), activeSplitIndex -> 1
      expect(midBust.phase).toBe('player_turn');
      expect(midBust.activeSplitIndex).toBe(1);
      const midVisual = toBlackjackSceneVisual(midBust);
      expect(midVisual.blackjackSplitHands?.[0].betChips).toBe(0); // Busted hand swept!
      expect(midVisual.blackjackSplitHands?.[1].betChips).toBe(10); // Live hand remains on felt!
      expect(midVisual.seatBetChips?.[midBust.tablemates[0].compass]).toBe(10);

      // Stand Hand 1 -> tablemate stands 20 -> Dealer busts (6+10+10=26) -> Split-Even ALSO works on Dealer Bust!
      midBust = applyBlackjackAction(midBust, { type: 'STAND' });
      midBust = resolveAllBlackjackTablemates(midBust).state;
      expect(midBust.phase).toBe('hand_over');
      expect(evaluateBlackjackHand(midBust.dealerCards).total).toBe(26);
      expect(midBust.headline).toBe('Split Even — Break-Even Hand');
      expect(toBlackjackSceneVisual(midBust).seatBetChips).toEqual({});
      expect(toBlackjackSceneVisual(midBust).blackjackSplitHands?.map((h) => h.betChips)).toEqual([0, 0]);

      // Mid-hand tablemate bust & human surrender immediately clear swept chips while remaining seat stays live
      let midTmSwept = createBlackjackState({
        deckCount: 6,
        tablemates: ['vesper', 'barnaby'],
        allowLateSurrender: true,
        defaultBet: 10,
        seed: 2116,
      });
      midTmSwept = withStackedShoeTop(midTmSwept, [
        { rank: 10 }, { rank: 10 }, { rank: 9 }, { rank: 9 },
        { rank: 6 },  { rank: 5 },  { rank: 9 }, { rank: 10 },
        { rank: 10 }, // tm0 hits 15 -> busts 25!
      ]);
      midTmSwept = applyBlackjackAction(midTmSwept, {
        type: 'DEAL_HAND',
        betChips: 10,
        tablemateBets: { 'tablemate-0': 10, 'tablemate-1': 10 },
      });
      midTmSwept = applyBlackjackAction(midTmSwept, { type: 'SURRENDER' }); // Human surrenders (settled = true)
      expect(midTmSwept.phase).toBe('tablemate_turn');
      expect(toBlackjackSceneVisual(midTmSwept).blackjackSplitHands?.[0].betChips).toBe(0);
      midTmSwept = applyBlackjackAction(midTmSwept, { type: 'HIT', actorId: 'tablemate-0' }); // tm0 busts 25 (settled = true)
      expect(midTmSwept.phase).toBe('tablemate_turn');
      expect(midTmSwept.activeActorId).toBe('tablemate-1');
      const midTmVisual = toBlackjackSceneVisual(midTmSwept);
      expect(midTmVisual.seatBetChips?.[midTmSwept.tablemates[0].compass]).toBeUndefined();
      expect(midTmVisual.seatBetChips?.[midTmSwept.tablemates[1].compass]).toBe(10);

      // 2. Even Money when Dealer busts prints exact 'Dealer busted ${dealerEval.total} — 1:1 Even Money locked in'
      let evenBust = createBlackjackState({
        deckCount: 6,
        payoutRatio: '3:2',
        tablemates: ['vesper'],
        startingBankroll: 1000,
        defaultBet: 10,
        seed: 2115,
      });
      // Human A+K (Natural BJ), tm0 10+9 (19), Dealer Ace+5 (Soft 16) -> draws 10 (Hard 16) -> draws 9 (Bust 25!)
      evenBust = withStackedShoeTop(evenBust, [
        { rank: 14 }, { rank: 10 }, { rank: 14 },
        { rank: 13 }, { rank: 9 },  { rank: 5 },
        { rank: 10 }, { rank: 9 },
      ]);
      evenBust = applyBlackjackAction(evenBust, {
        type: 'DEAL_HAND',
        betChips: 10,
        tablemateBets: { 'tablemate-0': 10 },
      });
      evenBust = resolveTablemateInsuranceOffers(evenBust).state;
      evenBust = applyBlackjackAction(evenBust, { type: 'TAKE_EVEN_MONEY' });
      // Human hand is already settled -> sceneVisual betChips MUST be 0 during tablemate_turn!
      expect(evenBust.phase).toBe('tablemate_turn');
      expect(toBlackjackSceneVisual(evenBust).blackjackSplitHands?.[0].betChips).toBe(0);

      evenBust = resolveAllBlackjackTablemates(evenBust).state;
      expect(evenBust.phase).toBe('hand_over');
      expect(evaluateBlackjackHand(evenBust.dealerCards).total).toBe(25);
      expect(evenBust.detail).toBe('Dealer busted 25 — 1:1 Even Money locked in');
      assertBlackjackChipConservation(evenBust);
    });

    it('[P2-10] surrenders 8,8 vs 10 under NDAS when Late Surrender is legal (both S17 and H17), and splits under DAS', () => {
      const pair88 = {
        cards: [c(8, 'spades'), c(8, 'hearts')],
        total: 16,
        isSoft: false,
        isFromSplit: false,
        isSplitAce: false,
      };
      const fullPairLegal = {
        canHit: true,
        canStand: true,
        canDouble: true,
        canSplit: true,
        canSurrender: true,
        canTakeInsurance: false,
        canTakeEvenMoney: false,
        insuranceCostChips: 0,
      };

      // NDAS + Late Surrender: 8,8 vs 10 -> SURRENDER (-0.500 EV beats -0.526 split)
      expect(computeVegasBasicStrategyAction(pair88, 10, fullPairLegal, 's17', false)).toBe('SURRENDER');
      expect(computeVegasBasicStrategyAction(pair88, 10, fullPairLegal, 'h17', false)).toBe('SURRENDER');

      // DAS + Late Surrender: 8,8 vs 10 -> SPLIT
      expect(computeVegasBasicStrategyAction(pair88, 10, fullPairLegal, 's17', true)).toBe('SPLIT');
      expect(computeVegasBasicStrategyAction(pair88, 10, fullPairLegal, 'h17', true)).toBe('SPLIT');

      // NDAS without Surrender: 8,8 vs 10 -> SPLIT
      expect(
        computeVegasBasicStrategyAction(pair88, 10, { ...fullPairLegal, canSurrender: false }, 's17', false),
      ).toBe('SPLIT');

      // NDAS + Late Surrender: 8,8 vs 9 still SPLITS
      expect(computeVegasBasicStrategyAction(pair88, 9, fullPairLegal, 's17', false)).toBe('SPLIT');
      expect(computeVegasBasicStrategyAction(pair88, 9, fullPairLegal, 'h17', false)).toBe('SPLIT');
    });

    it('[Review Hardening] handles multi-seat all-in Ace insurance, 6:5 all-in Natural BJ dealer_peek, 52/52 Dealer >= 17 & mid-draw exhaustion, NaN tablemate bets, and 400-hand fractional bankroll fuzzing', () => {
      // 1. Multi-seat Ace upcard: Human all-in ($0, non-BJ), tm0 all-in ($0, non-BJ), tm1 all-in ($0, Natural BJ on 3:2)
      let multiAllIn = createBlackjackState({
        deckCount: 6,
        payoutRatio: '3:2',
        tablemates: ['aldous', 'vesper'],
        startingBankroll: 10,
        minBet: 1,
        maxBet: 10,
        defaultBet: 10,
        difficulty: 'relaxed',
        seed: 2201,
      });
      multiAllIn = withStackedShoeTop(multiAllIn, [
        { rank: 10 }, { rank: 9 }, { rank: 14 }, { rank: 14 }, // H=10, T0=9, T1=A, D=A
        { rank: 8 },  { rank: 9 }, { rank: 13 }, { rank: 10 }, // H=18($0), T0=18($0), T1=BJ($0), D=BJ
      ]);
      multiAllIn = applyBlackjackAction(multiAllIn, {
        type: 'DEAL_HAND',
        betChips: 10,
        tablemateBets: { 'tablemate-0': 10, 'tablemate-1': 10 },
      });

      expect(multiAllIn.phase).toBe('insurance_offer');
      expect(multiAllIn.activeActorId).toBe('tablemate-1'); // Skips ineligible all-in tablemate-0!
      expect(toBlackjackSceneVisual(multiAllIn).blackjackInsuranceActive).toBe(true);

      // Ineligible all-in tablemate-0 MUST reject DECLINE_INSURANCE (never offered insurance!)
      expect(() =>
        applyBlackjackAction(multiAllIn, { type: 'DECLINE_INSURANCE', actorId: 'tablemate-0' }),
      ).toThrow(/Illegal DECLINE_INSURANCE for tablemate-0/);
      expect(multiAllIn.tablemates[0].insuranceDeclined).toBe(false);

      // Premature RESOLVE_DEALER_PEEK and ineligible-Human DECLINE_INSURANCE MUST reject while tablemate-1 is still deciding!
      expect(() =>
        applyBlackjackAction(multiAllIn, { type: 'RESOLVE_DEALER_PEEK' }),
      ).toThrow(/Illegal RESOLVE_DEALER_PEEK.*tablemate-1/);
      expect(() =>
        applyBlackjackAction(multiAllIn, { type: 'DECLINE_INSURANCE' }),
      ).toThrow(/Illegal DECLINE_INSURANCE for human while tablemate tablemate-1/);

      // Manual TAKE_EVEN_MONEY on tablemate-1 transitions UI cleanly to Dealer Peeking with blackjackInsuranceActive: false
      const afterTm1 = applyBlackjackAction(multiAllIn, {
        type: 'TAKE_EVEN_MONEY',
        actorId: 'tablemate-1',
      });
      expect(afterTm1.phase).toBe('insurance_offer');
      expect(afterTm1.activeActorId).toBeNull();
      expect(afterTm1.headline).toBe('Dealer Peeking');
      expect(afterTm1.detail).toContain('Dealer peeks under');
      expect(toBlackjackSceneVisual(afterTm1).blackjackInsuranceActive).toBe(false);
      expect(toBlackjackSceneVisual(afterTm1).blackjackShoe?.dealerPeekingHoleCard).toBe(true);

      // resolveTablemateInsuranceOffers is strictly idempotent after manual tablemate resolution
      const idemp = resolveTablemateInsuranceOffers(afterTm1);
      expect(idemp.actions).toEqual([]);
      expect(idemp.state.historySeq).toBe(afterTm1.historySeq);

      // Advancing via DECLINE_INSURANCE when Human was all-in does NOT log a bogus "You declined Insurance." entry
      const viaDecline = applyBlackjackAction(afterTm1, { type: 'DECLINE_INSURANCE' });
      expect(viaDecline.phase).toBe('hand_over');
      expect(
        viaDecline.history.some((e) => e.actorId === 'human' && e.kind === 'insurance'),
      ).toBe(false);
      expect(viaDecline.tablemates[1].bankrollChips).toBe(20);
      assertBlackjackChipConservation(viaDecline);

      // 2. All-in Natural BJ on 6:5 table vs Dealer Ace (0 tablemates) enters dealer_peek (NOT insurance_offer!)
      let allIn65Bj = createBlackjackState({
        deckCount: 6,
        payoutRatio: '6:5',
        startingBankroll: 10,
        minBet: 1,
        maxBet: 10,
        defaultBet: 10,
        seed: 2202,
      });
      allIn65Bj = stackHeadsUpDeal(allIn65Bj, [14, 13], [14, 7]);
      allIn65Bj = applyBlackjackAction(allIn65Bj, { type: 'DEAL_HAND', betChips: 10 });
      expect(allIn65Bj.phase).toBe('dealer_peek');
      expect(allIn65Bj.dealerPeekBeat).toBe('peeking_ace');
      expect(toBlackjackSceneVisual(allIn65Bj).blackjackInsuranceActive).toBe(false);
      allIn65Bj = applyBlackjackAction(allIn65Bj, { type: 'RESOLVE_DEALER_PEEK' });
      expect(allIn65Bj.phase).toBe('hand_over');
      expect(allIn65Bj.humanHands[0].outcome).toBe('blackjack');
      expect(allIn65Bj.humanHands[0].netPayoutChips).toBe(12);
      expect(allIn65Bj.humanBankrollChips).toBe(22);
      assertBlackjackChipConservation(allIn65Bj);

      // 3. Synthetic 52/52 exhaustion when Dealer already holds 19: voids cleanly WITHOUT contradictory dealer_stand event!
      let exh19 = createBlackjackState({ deckCount: 1, startingBankroll: 1000, defaultBet: 10, seed: 2203 });
      exh19 = stackHeadsUpDeal(exh19, [4, 6], [9, 10]); // Human 10 vs Dealer 19
      exh19 = applyBlackjackAction(exh19, { type: 'DEAL_HAND', betChips: 10 });
      const synth19: BlackjackState = {
        ...exh19,
        tablemates: [
          {
            seatId: 'tablemate-0',
            name: 'Exhaustion Seat',
            mascotId: 'vesper',
            compass: 'west_near',
            bankrollChips: 990,
            hands: [
              {
                handIndex: 0,
                betChips: 10,
                cards: [...exh19.shoe],
                total: 99,
                isSoft: false,
                isNaturalBlackjack: false,
                isFromSplit: false,
                isSplitAce: false,
                status: 'busted',
                outcome: 'bust',
                netPayoutChips: -10,
                settled: true,
              },
            ],
            activeHandIndex: 0,
            insuranceBetChips: 0,
            insuranceDeclined: false,
            insuranceSettled: true,
            insuranceNetPayoutChips: 0,
            reactionMood: 'groan',
          },
        ],
        shoe: [],
        discardTray: [],
        houseNetChips: 10,
        initialTotalBankrolls: 2000,
      };
      const settled19 = applyBlackjackAction(synth19, { type: 'STAND' });
      expect(settled19.phase).toBe('hand_over');
      expect(settled19.headline).toBe('Shoe Exhausted — Remaining Hands Pushed');
      expect(settled19.humanHands[0].outcome).toBe('push');
      expect(settled19.humanBankrollChips).toBe(1000);
      expect(settled19.history.some((e) => e.kind === 'dealer_stand')).toBe(false);
      assertBlackjackShoeConservation(settled19);
      assertBlackjackChipConservation(settled19);

      // 4. Mid-dealer-draw 52/52 exhaustion (1 card left in shoe: Dealer 6+6 draws 3 -> 15 -> exhausts -> voids!)
      //    vs valid final-card stand (1 card left: Dealer 6+6 draws 7 -> 19 -> settles normally!)
      let midExh = createBlackjackState({ deckCount: 1, startingBankroll: 1000, defaultBet: 10, seed: 2204 });
      midExh = stackHeadsUpDeal(midExh, [10, 8], [6, 6], [3]);
      midExh = applyBlackjackAction(midExh, { type: 'DEAL_HAND', betChips: 10 });
      const lastCardDraw3 = midExh.shoe[midExh.shoe.length - 1];
      const synthMidExh: BlackjackState = {
        ...midExh,
        tablemates: [
          {
            seatId: 'tablemate-0',
            name: 'Exhaustion Seat',
            mascotId: 'vesper',
            compass: 'west_near',
            bankrollChips: 990,
            hands: [
              {
                handIndex: 0,
                betChips: 10,
                cards: midExh.shoe.slice(0, -1),
                total: 99,
                isSoft: false,
                isNaturalBlackjack: false,
                isFromSplit: false,
                isSplitAce: false,
                status: 'busted',
                outcome: 'bust',
                netPayoutChips: -10,
                settled: true,
              },
            ],
            activeHandIndex: 0,
            insuranceBetChips: 0,
            insuranceDeclined: false,
            insuranceSettled: true,
            insuranceNetPayoutChips: 0,
            reactionMood: 'groan',
          },
        ],
        shoe: [lastCardDraw3],
        discardTray: [],
        houseNetChips: 10,
        initialTotalBankrolls: 2000,
      };
      const settledMidExh = applyBlackjackAction(synthMidExh, { type: 'STAND' });
      expect(settledMidExh.phase).toBe('hand_over');
      expect(settledMidExh.dealerCards).toHaveLength(3);
      expect(settledMidExh.humanHands[0].outcome).toBe('push');
      expect(settledMidExh.headline).toBe('Shoe Exhausted — Remaining Hands Pushed');
      expect(settledMidExh.history.some((e) => e.kind === 'dealer_stand')).toBe(false);
      assertBlackjackShoeConservation(settledMidExh);
      assertBlackjackChipConservation(settledMidExh);

      let validLastDraw = createBlackjackState({ deckCount: 1, startingBankroll: 1000, defaultBet: 10, seed: 2205 });
      validLastDraw = stackHeadsUpDeal(validLastDraw, [10, 8], [6, 6], [7]); // Dealer 12 + 7 = 19 beats Human 18
      validLastDraw = applyBlackjackAction(validLastDraw, { type: 'DEAL_HAND', betChips: 10 });
      const lastCardDraw7 = validLastDraw.shoe[validLastDraw.shoe.length - 1];
      const synthValid19: BlackjackState = {
        ...validLastDraw,
        tablemates: [
          {
            seatId: 'tablemate-0',
            name: 'Exhaustion Seat',
            mascotId: 'vesper',
            compass: 'west_near',
            bankrollChips: 990,
            hands: [
              {
                handIndex: 0,
                betChips: 10,
                cards: validLastDraw.shoe.slice(0, -1),
                total: 99,
                isSoft: false,
                isNaturalBlackjack: false,
                isFromSplit: false,
                isSplitAce: false,
                status: 'busted',
                outcome: 'bust',
                netPayoutChips: -10,
                settled: true,
              },
            ],
            activeHandIndex: 0,
            insuranceBetChips: 0,
            insuranceDeclined: false,
            insuranceSettled: true,
            insuranceNetPayoutChips: 0,
            reactionMood: 'groan',
          },
        ],
        shoe: [lastCardDraw7],
        discardTray: [],
        houseNetChips: 10,
        initialTotalBankrolls: 2000,
      };
      const settledValid19 = applyBlackjackAction(synthValid19, { type: 'STAND' });
      expect(settledValid19.phase).toBe('hand_over');
      expect(settledValid19.humanHands[0].outcome).toBe('lose');
      expect(settledValid19.humanBankrollChips).toBe(990);
      expect(settledValid19.history.some((e) => e.kind === 'dealer_stand')).toBe(true);
      assertBlackjackShoeConservation(settledValid19);
      assertBlackjackChipConservation(settledValid19);

      // 5. chooseBlackjackTablemateBet rejects non-finite bankroll / minBet cleanly
      expect(chooseBlackjackTablemateBet('barnaby', Number.NaN, 5, 500, 10)).toBe(0);
      expect(chooseBlackjackTablemateBet('barnaby', Number.POSITIVE_INFINITY, 5, 500, 10)).toBe(0);
      expect(chooseBlackjackTablemateBet('barnaby', 100, Number.NaN, 500, 10)).toBe(0);
      expect(chooseBlackjackTablemateBet('barnaby', 100, 5, Number.NaN, 10)).toBeGreaterThanOrEqual(5);
      expect(chooseBlackjackTablemateBet('barnaby', 100, 5, 500, Number.NaN)).toBeGreaterThanOrEqual(5);

      // 6. Fractional bankroll randomized fuzzing (400 hands across 3:2 & 6:5 with half-chips, splits, doubles, surrenders, rebuys)
      const rng = mulberry32(202699);
      for (const payoutRatio of ['3:2', '6:5'] as const) {
        let fuzz = createBlackjackState({
          deckCount: 6,
          ruleSet: payoutRatio === '6:5' ? 'h17' : 's17',
          payoutRatio,
          tablemates: ['barnaby', 'vesper', 'aldous'],
          startingBankroll: 10.5,
          minBet: 5,
          maxBet: 100,
          defaultBet: 5,
          difficulty: 'relaxed',
          seed: payoutRatio === '3:2' ? 2210 : 2211,
        });
        for (let h = 0; h < 200; h += 1) {
          if (Math.floor(fuzz.humanBankrollChips) < 5) {
            fuzz = applyBlackjackAction(fuzz, { type: 'REBUY', amountChips: 15.8, actorId: 'human' });
          }
          for (const tm of fuzz.tablemates) {
            if (Math.floor(tm.bankrollChips) < 5 && rng.next() < 0.7) {
              fuzz = applyBlackjackAction(fuzz, { type: 'REBUY', amountChips: 15.4, actorId: tm.seatId });
            }
          }
          expect(Number.isInteger(fuzz.pendingBetChips)).toBe(true);
          const maxW = Math.min(fuzz.config.maxBet, Math.floor(fuzz.humanBankrollChips));
          const wager = 5 + Math.floor(rng.next() * Math.max(1, Math.min(8, maxW - 4)));
          fuzz = applyBlackjackAction(fuzz, { type: 'DEAL_HAND', betChips: wager + 0.4 });
          if (fuzz.phase === 'dealer_peek') {
            fuzz = applyBlackjackAction(fuzz, { type: 'RESOLVE_DEALER_PEEK' });
          }
          if (fuzz.phase === 'insurance_offer') {
            fuzz = resolveTablemateInsuranceOffers(fuzz).state;
            const leg = getBlackjackLegalActions(fuzz);
            if (leg.canTakeEvenMoney && rng.next() < 0.5) {
              fuzz = applyBlackjackAction(fuzz, { type: 'TAKE_EVEN_MONEY' });
            } else if (leg.canTakeInsurance && rng.next() < 0.3) {
              fuzz = applyBlackjackAction(fuzz, { type: 'TAKE_INSURANCE' });
            } else if (!leg.canTakeInsurance && !leg.canTakeEvenMoney) {
              fuzz = applyBlackjackAction(fuzz, { type: 'RESOLVE_DEALER_PEEK' });
            } else {
              fuzz = applyBlackjackAction(fuzz, { type: 'DECLINE_INSURANCE' });
            }
          }
          while (fuzz.phase === 'player_turn') {
            const hand = fuzz.humanHands[fuzz.activeSplitIndex];
            const act = computeVegasBasicStrategyAction(
              hand,
              fuzz.dealerCards[0].rank,
              getBlackjackLegalActions(fuzz),
              fuzz.config.ruleSet,
              fuzz.config.allowDoubleAfterSplit,
            );
            fuzz = applyBlackjackAction(fuzz, { type: act });
          }
          if (fuzz.phase === 'tablemate_turn') {
            fuzz = resolveAllBlackjackTablemates(fuzz).state;
          }
          expect(fuzz.phase).toBe('hand_over');
          for (const hh of fuzz.humanHands) {
            expect(Number.isInteger(hh.betChips)).toBe(true);
            if (hh.doubleDownCardId) expect(hh.betChips % 2).toBe(0);
          }
          const endVisual = toBlackjackSceneVisual(fuzz);
          expect(endVisual.seatBetChips).toEqual({});
          expect(endVisual.blackjackSplitHands?.every((sh) => sh.betChips === 0)).toBe(true);
      assertBlackjackShoeConservation(fuzz);
      assertBlackjackChipConservation(fuzz);
      fuzz = applyBlackjackAction(fuzz, { type: 'START_NEXT_HAND' });
        }
      }
    });

    it('Q32: formats exact-rank Splits as "Split Kings"/"Split Aces" and mixed 10-value Splits as "Split K & 10" / "Split Q & J"', () => {
      const runTablemateSplit = (tmPair: [Rank, Rank], seed: number): string | undefined => {
        let st = createBlackjackState({
          deckCount: 6,
          tablemates: ['barnaby'],
          startingBankroll: 500,
          defaultBet: 25,
          seed,
        });
        st = withStackedShoeTop(st, [
          { rank: 10 },
          { rank: tmPair[0] },
          { rank: 6 },
          { rank: 9 },
          { rank: tmPair[1] },
          { rank: 9 },
          { rank: 8 },
          { rank: 7 },
        ]);
        st = applyBlackjackAction(st, { type: 'DEAL_HAND' });
        st = applyBlackjackAction(st, { type: 'STAND' });
        expect(st.phase).toBe('tablemate_turn');
        const tmId = st.tablemates[0].seatId;
        expect(getBlackjackLegalActions(st, tmId).canSplit).toBe(true);
        st = applyBlackjackAction(st, { type: 'SPLIT', actorId: tmId });
        return st.tablemates[0].lastActionLabel;
      };

      // Mixed 10-value pairs -> exact rank-pair labels (never "Split Kings" / "Split Queens")
      const k10Label = runTablemateSplit([13, 10], 3201);
      expect(k10Label).toBe('Split K & 10');
      expect(k10Label).not.toContain('Kings');

      const qjLabel = runTablemateSplit([12, 11], 3202);
      expect(qjLabel).toBe('Split Q & J');
      expect(qjLabel).not.toContain('Queens');

      // Exact rank pairs -> plural rank labels
      expect(runTablemateSplit([13, 13], 3203)).toBe('Split Kings');
      expect(runTablemateSplit([14, 14], 3204)).toBe('Split Aces');
    });
  });
});
