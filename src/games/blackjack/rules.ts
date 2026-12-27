import { getMascotDef, getRankPluralLabel, getRankShortLabel, getSuitSymbol } from '../../core/catalog';
import type { Card, DifficultyTier, MascotId, Rank, SeatCompass6Max, Suit } from '../../core/types';
import type {
  BlackjackDealerBustResult,
  BlackjackRuleSet,
  BroadcastPacePreset,
} from '../BroadcastTelemetryContract';
import { getBlackjackDealerBustPct } from '../BroadcastTelemetryEngine';
import {
  advanceSeedState,
  createGameRng,
  physicalShuffleDeck,
  type CardPhysicsRng,
} from '../cardPhysicsRng';
import { getPersonalityProfile } from '../personalities';
import {
  resolveSeatCompass6Max,
  snapChipBetAmount,
  type BlackjackBroadcastSnapshot,
  type BlackjackDealerPeekBeat,
  type BlackjackHandOutcome,
  type BlackjackLegalActions,
  type BlackjackPayoutRatio,
  type BlackjackShoeSceneState,
  type BlackjackShoeTelemetry,
  type BlackjackSplitHandSceneState,
  type BlackjackSplitHandTelemetry,
  type BlackjackTablemateSeatTelemetry,
  type PokerBlackjackSceneVisualBridge,
} from '../PokerBlackjackContract';

// ============================================================================
// Constants & Types
// ============================================================================

export type BlackjackDeckCount = 1 | 2 | 6 | 8;

export type BlackjackPhase =
  | 'betting'
  | 'insurance_offer'
  | 'dealer_peek'
  | 'player_turn'
  | 'tablemate_turn'
  | 'hand_over';

export type BlackjackReactionMood = 'cheer' | 'groan' | 'sweat' | 'smug' | 'neutral';

export interface BlackjackConfig {
  deckCount: BlackjackDeckCount;
  ruleSet: BlackjackRuleSet;
  payoutRatio: BlackjackPayoutRatio;
  allowDoubleAfterSplit: boolean;
  allowLateSurrender: boolean;
  maxSplitHands: number;
  resplitAces: boolean;
  tablemates: MascotId[];
  difficulty: DifficultyTier;
  pacePreset: BroadcastPacePreset;
  minBet: number;
  maxBet: number;
  defaultBet: number;
  startingBankroll: number;
  humanName: string;
  penetrationMin: number;
  penetrationMax: number;
  seed?: number;
}

export interface BlackjackHandEvaluation {
  total: number;
  isSoft: boolean;
  isBust: boolean;
  isNaturalBlackjack: boolean;
}

export interface BlackjackInternalHand extends BlackjackSplitHandTelemetry {
  settled: boolean;
  evenMoneyTaken?: boolean;
}

export interface BlackjackTablemateState {
  seatId: string;
  name: string;
  mascotId: MascotId;
  compass: SeatCompass6Max;
  bankrollChips: number;
  pendingBetChips?: number;
  hands: BlackjackInternalHand[];
  activeHandIndex: 0 | 1 | 2 | 3;
  insuranceBetChips: number;
  insuranceDeclined: boolean;
  insuranceSettled: boolean;
  insuranceNetPayoutChips: number;
  lastActionLabel?: string;
  reactionMood: BlackjackReactionMood;
}

export type BlackjackHistoryKind =
  | 'shoe_shuffle'
  | 'place_bet'
  | 'deal'
  | 'dealer_peek'
  | 'insurance'
  | 'even_money'
  | 'hit'
  | 'stand'
  | 'double'
  | 'split'
  | 'surrender'
  | 'dealer_reveal'
  | 'dealer_hit'
  | 'dealer_stand'
  | 'dealer_bust'
  | 'settle'
  | 'cut_card_reached'
  | 'shoe_recycle'
  | 'rebuy';

export interface BlackjackHistoryEvent {
  seq: number;
  handNumber: number;
  actorId: string;
  actorName: string;
  kind: BlackjackHistoryKind;
  card?: Card;
  amountChips?: number;
  peekBeat?: BlackjackDealerPeekBeat;
  message: string;
}

export interface BlackjackState {
  config: BlackjackConfig;
  handNumber: number;
  shoeNumber: number;
  phase: BlackjackPhase;
  /** Top of shoe is `shoe[shoe.length - 1]` (popped via `.pop()`). */
  shoe: Card[];
  discardTray: Card[];
  totalShoeCards: number;
  cutCardDepthCards: number;
  cutCardReached: boolean;
  shuffleRequiredAfterHand: boolean;
  dealerCards: Card[];
  dealerHoleRevealed: boolean;
  dealerPeekBeat: BlackjackDealerPeekBeat;
  peekBeatHistory: BlackjackDealerPeekBeat[];
  humanName: string;
  humanBankrollChips: number;
  pendingBetChips: number;
  humanHands: BlackjackInternalHand[];
  activeSplitIndex: 0 | 1 | 2 | 3;
  humanInsuranceBetChips: number;
  humanInsuranceSettled: boolean;
  humanInsuranceNetPayoutChips: number;
  tablemates: BlackjackTablemateState[];
  activeTablemateIndex: number;
  activeActorId: string | null;
  /** Exact house profit/loss across all resolved wagers; maintains exact chip conservation. */
  houseNetChips: number;
  /** Sum of all initial starting bankrolls (plus any explicit rebuys). */
  initialTotalBankrolls: number;
  headline: string;
  detail: string;
  history: BlackjackHistoryEvent[];
  historySeq: number;
  seedState: number;
}

export type BlackjackAction =
  | { type: 'PLACE_BET'; amountChips: number; actorId?: string }
  | { type: 'DEAL_HAND'; betChips?: number; tablemateBets?: Partial<Record<string, number>> }
  | { type: 'TAKE_INSURANCE'; actorId?: string }
  | { type: 'DECLINE_INSURANCE'; actorId?: string }
  | { type: 'TAKE_EVEN_MONEY'; actorId?: string }
  | { type: 'RESOLVE_DEALER_PEEK' }
  | { type: 'HIT'; actorId?: string }
  | { type: 'STAND'; actorId?: string }
  | { type: 'DOUBLE'; actorId?: string }
  | { type: 'SPLIT'; actorId?: string }
  | { type: 'SURRENDER'; actorId?: string }
  | { type: 'START_NEXT_HAND' }
  | { type: 'REBUY'; amountChips: number; actorId?: string };

export interface BlackjackCpuPublicSeatSummary {
  seatId: string;
  name: string;
  mascotId?: MascotId;
  isHuman: boolean;
  compass: SeatCompass6Max;
  bankrollChips: number;
  hands: BlackjackSplitHandTelemetry[];
}

/**
 * Compile-time strict zero-peeking view exposed to AI tablemates.
 * Contains ONLY public table information: NEVER exposes `dealerHoleCard`,
 * `dealerCards` beyond `dealerUpcard`, remaining `shoe` order, or `discardTray`.
 */
export interface BlackjackCpuPublicView {
  handNumber: number;
  phase: BlackjackPhase;
  ruleSet: BlackjackRuleSet;
  payoutRatio: BlackjackPayoutRatio;
  allowDoubleAfterSplit: boolean;
  allowLateSurrender: boolean;
  maxSplitHands: number;
  resplitAces: boolean;
  difficulty: DifficultyTier;
  pacePreset: BroadcastPacePreset;
  seatId: string;
  mascotId: MascotId;
  myName: string;
  myBankrollChips: number;
  myHands: BlackjackSplitHandTelemetry[];
  activeHandIndex: 0 | 1 | 2 | 3;
  activeHand: BlackjackSplitHandTelemetry | null;
  legalActions: BlackjackLegalActions;
  dealerUpcard: Card | null;
  shoe: BlackjackShoeTelemetry;
  tableSeats: BlackjackCpuPublicSeatSummary[];
  visibleFaceUpCardsCount: number;
  minBet: number;
  maxBet: number;
}

const STANDARD_SUITS: readonly Suit[] = ['spades', 'hearts', 'diamonds', 'clubs'];
const STANDARD_RANKS: readonly Rank[] = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];
const MASKED_DEALER_HOLE_CARD: Readonly<Card> = {
  id: 'dealer-hole-hidden',
  suit: 'spades',
  rank: 2,
};

const DEFAULT_CONFIG: BlackjackConfig = {
  deckCount: 6,
  ruleSet: 's17',
  payoutRatio: '3:2',
  allowDoubleAfterSplit: true,
  allowLateSurrender: true,
  maxSplitHands: 4,
  resplitAces: false,
  tablemates: [],
  difficulty: 'club',
  pacePreset: 'broadcast',
  minBet: 1,
  maxBet: 500,
  defaultBet: 10,
  startingBankroll: 1000,
  humanName: 'You',
  penetrationMin: 0.70,
  penetrationMax: 0.82,
};

// ============================================================================
// Pure Numeric, Card & Hand Evaluation Helpers
// ============================================================================

/** Exact 2-decimal chip rounding eliminating IEEE-754 float drift on half-chips & 6:5 payouts. */
export function roundChips(amount: number): number {
  if (!Number.isFinite(amount)) return 0;
  const rounded = Math.round(amount * 100) / 100;
  return rounded === 0 ? 0 : rounded;
}

function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const rounded = Math.round(value * 100) / 100;
  return rounded === 0 ? 0 : rounded;
}

export function getBlackjackCardValue(rank: Rank): number {
  if (rank === 14) return 11;
  if (rank >= 10) return 10;
  return rank;
}

function isTenValueRank(rank: Rank): boolean {
  return rank >= 10 && rank <= 13;
}

function formatCardShort(card: Card): string {
  return `${getRankShortLabel(card.rank)}${getSuitSymbol(card.suit)}`;
}

function toSplitIndex(idx: number): 0 | 1 | 2 | 3 {
  if (idx <= 0) return 0;
  if (idx === 1) return 1;
  if (idx === 2) return 2;
  return 3;
}

/**
 * Builds `deckCount * 52` cards with unique shoe-stamped IDs (`d${deckIdx}-${suit}-${rank}`)
 * while preserving canonical `suit` and `rank`.
 */
export function buildBlackjackShoeCards(deckCount: BlackjackDeckCount): Card[] {
  const cards: Card[] = [];
  for (let d = 0; d < deckCount; d += 1) {
    for (const suit of STANDARD_SUITS) {
      for (const rank of STANDARD_RANKS) {
        cards.push({
          id: `d${d}-${suit}-${rank}`,
          suit,
          rank,
        });
      }
    }
  }
  return cards;
}

/**
 * Exact Las Vegas multi-Ace soft/hard hand evaluation.
 * Natural Blackjack (`isNaturalBlackjack`) is strictly `cards.length === 2 && total === 21 && !isFromSplit`.
 */
export function evaluateBlackjackHand(
  cards: readonly Card[],
  isFromSplit = false,
): BlackjackHandEvaluation {
  let total = 0;
  let softAces = 0;

  for (const card of cards) {
    if (card.rank === 14) {
      total += 11;
      softAces += 1;
    } else if (card.rank >= 10) {
      total += 10;
    } else {
      total += card.rank;
    }
  }

  while (total > 21 && softAces > 0) {
    total -= 10;
    softAces -= 1;
  }

  const isSoft = softAces > 0;
  const isBust = total > 21;
  const isNaturalBlackjack = !isFromSplit && cards.length === 2 && total === 21;

  return { total, isSoft, isBust, isNaturalBlackjack };
}

/**
 * Pure casino payout settlement for a single live hand against the dealer's revealed hand.
 * Split-hand 21 (`isNaturalBlackjack: false`) ALWAYS pays 1:1 (never 3:2/6:5) and LOSES to Dealer Natural BJ.
 */
export function settleBlackjackHand(
  hand: Pick<
    BlackjackSplitHandTelemetry,
    'betChips' | 'total' | 'isNaturalBlackjack' | 'status'
  >,
  dealerEval: BlackjackHandEvaluation,
  payoutRatio: BlackjackPayoutRatio,
): { outcome: BlackjackHandOutcome; netPayoutChips: number } {
  const bet = roundChips(hand.betChips);

  if (hand.status === 'surrendered') {
    const refund = roundChips(bet / 2);
    return { outcome: 'surrender', netPayoutChips: -roundChips(bet - refund) };
  }

  if (hand.status === 'busted' || hand.total > 21) {
    return { outcome: 'bust', netPayoutChips: -bet };
  }

  if (dealerEval.isNaturalBlackjack) {
    if (hand.isNaturalBlackjack) {
      return { outcome: 'push', netPayoutChips: 0 };
    }
    return { outcome: 'lose', netPayoutChips: -bet };
  }

  if (hand.isNaturalBlackjack) {
    const mult = payoutRatio === '3:2' ? 1.5 : 1.2;
    return { outcome: 'blackjack', netPayoutChips: roundChips(bet * mult) };
  }

  if (dealerEval.isBust || hand.total > dealerEval.total) {
    return { outcome: 'win', netPayoutChips: bet };
  }

  if (hand.total === dealerEval.total) {
    return { outcome: 'push', netPayoutChips: 0 };
  }

  return { outcome: 'lose', netPayoutChips: -bet };
}

// ============================================================================
// Compass Layout, Cloning & Conservation Assertions
// ============================================================================

function assignTablemateCompasses(count: number): SeatCompass6Max[] {
  if (count <= 0) return [];
  if (count === 1) {
    return [resolveSeatCompass6Max(1, 3)];
  }
  if (count === 2) {
    return [resolveSeatCompass6Max(1, 3), resolveSeatCompass6Max(2, 3)];
  }
  // 3 tablemates on a 6-Max Blackjack felt where South = Human and North = Dealer:
  return [
    resolveSeatCompass6Max(1, 5),
    resolveSeatCompass6Max(2, 5),
    resolveSeatCompass6Max(4, 5),
  ];
}

function cloneCard(card: Card): Card {
  return { id: card.id, suit: card.suit, rank: card.rank };
}

function cloneInternalHand(hand: BlackjackInternalHand): BlackjackInternalHand {
  return {
    ...hand,
    cards: hand.cards.map(cloneCard),
  };
}

function toPublicHandTelemetry(hand: BlackjackInternalHand): BlackjackSplitHandTelemetry {
  const out: BlackjackSplitHandTelemetry = {
    handIndex: hand.handIndex,
    betChips: hand.betChips,
    cards: hand.cards.map(cloneCard),
    total: hand.total,
    isSoft: hand.isSoft,
    isNaturalBlackjack: hand.isNaturalBlackjack,
    isFromSplit: hand.isFromSplit,
    isSplitAce: hand.isSplitAce,
    status: hand.status,
  };
  if (hand.doubleDownCardId !== undefined) {
    out.doubleDownCardId = hand.doubleDownCardId;
  }
  if (hand.outcome !== undefined) {
    out.outcome = hand.outcome;
  }
  if (hand.netPayoutChips !== undefined) {
    out.netPayoutChips = hand.netPayoutChips;
  }
  return out;
}

const MAX_HISTORY_EVENTS = 300;

function cloneState(state: BlackjackState): BlackjackState {
  return {
    ...state,
    config: {
      ...state.config,
      tablemates: [...state.config.tablemates],
    },
    shoe: state.shoe.map(cloneCard),
    discardTray: state.discardTray.map(cloneCard),
    dealerCards: state.dealerCards.map(cloneCard),
    peekBeatHistory: [...state.peekBeatHistory],
    humanHands: state.humanHands.map(cloneInternalHand),
    tablemates: state.tablemates.map((tm) => ({
      ...tm,
      hands: tm.hands.map(cloneInternalHand),
    })),
    // History entries are strictly immutable after push; shallow-copying the bounded ring keeps cloning O(1).
    history: state.history.slice(),
  };
}

function pushHistory(
  state: BlackjackState,
  entry: Omit<BlackjackHistoryEvent, 'seq' | 'handNumber'>,
): void {
  state.historySeq += 1;
  state.history.push({
    seq: state.historySeq,
    handNumber: state.handNumber,
    ...entry,
    ...(entry.card ? { card: cloneCard(entry.card) } : {}),
  });
  if (state.history.length > MAX_HISTORY_EVENTS) {
    state.history.splice(0, state.history.length - MAX_HISTORY_EVENTS);
  }
}

function sampleCutCardDepth(totalCards: number, config: BlackjackConfig, rng: CardPhysicsRng): number {
  const rawMin = Number.isFinite(config.penetrationMin)
    ? config.penetrationMin
    : DEFAULT_CONFIG.penetrationMin;
  const rawMax = Number.isFinite(config.penetrationMax)
    ? config.penetrationMax
    : DEFAULT_CONFIG.penetrationMax;
  const minPen = Math.max(0.5, Math.min(0.92, rawMin));
  const maxPen = Math.max(minPen, Math.min(0.95, rawMax));
  const penetration = minPen + rng.next() * (maxPen - minPen);
  return Math.max(1, Math.min(totalCards - 1, Math.round(totalCards * (1 - penetration))));
}

function hasDrawableCard(state: BlackjackState, needed = 1): boolean {
  return state.shoe.length + state.discardTray.length >= needed;
}

function collectLiveTableCardIds(state: BlackjackState): Set<string> {
  const ids = new Set<string>();
  for (const c of state.dealerCards) ids.add(c.id);
  for (const h of state.humanHands) {
    for (const c of h.cards) ids.add(c.id);
  }
  for (const tm of state.tablemates) {
    for (const h of tm.hands) {
      for (const c of h.cards) ids.add(c.id);
    }
  }
  return ids;
}

/**
 * Draws the top card from `state.shoe` (`shoe.pop()`), marking `cutCardReached` &
 * `shuffleRequiredAfterHand` without shuffling mid-hand. If a 1-deck multi-split edge case
 * exhausts the shoe mid-hand, safely recycles ONLY `discardTray` without ever duplicating live table cards.
 */
function drawCardFromShoe(state: BlackjackState): Card {
  if (state.shoe.length === 0) {
    if (state.discardTray.length === 0) {
      throw new Error('Blackjack shoe and discard tray are both completely exhausted');
    }
    const liveIds = collectLiveTableCardIds(state);
    const recyclable = state.discardTray.filter((c) => !liveIds.has(c.id));
    if (recyclable.length !== state.discardTray.length) {
      throw new Error('Blackjack conservation error: discard tray overlapped live table cards');
    }
    const rng = createGameRng(state.config.seed, state.seedState, 0xb1ac0001, state.historySeq);
    state.shoe = physicalShuffleDeck(recyclable, rng, { rifflePasses: 7 });
    state.discardTray = [];
    state.cutCardReached = true;
    state.shuffleRequiredAfterHand = true;
    state.seedState = advanceSeedState(state.seedState, state.config.seed, 0xb1ac0002);
    pushHistory(state, {
      actorId: 'dealer',
      actorName: 'Dealer',
      kind: 'shoe_recycle',
      message: 'Recycled discard tray mid-hand to complete remaining draws.',
    });
  }

  const card = state.shoe.pop();
  if (!card) {
    throw new Error('Failed to draw card from Blackjack shoe');
  }

  if (!state.cutCardReached && state.shoe.length <= state.cutCardDepthCards) {
    state.cutCardReached = true;
    state.shuffleRequiredAfterHand = true;
    pushHistory(state, {
      actorId: 'dealer',
      actorName: 'Dealer',
      kind: 'cut_card_reached',
      message: 'Cut card reached — fresh shoe will be shuffled after this hand.',
    });
  }

  return card;
}

/**
 * Proves `shoe.length + discardTray.length + liveTableCards.length === deckCount * 52`
 * with 100% unique shoe-stamped card IDs (`d${deckIdx}-${suit}-${rank}`).
 */
export function assertBlackjackShoeConservation(state: BlackjackState): void {
  const expectedTotal = state.config.deckCount * 52;
  const seen = new Set<string>();

  const visit = (card: Card, location: string): void => {
    if (seen.has(card.id)) {
      throw new Error(`Duplicate Blackjack card ID ${card.id} found in ${location}`);
    }
    seen.add(card.id);
  };

  for (const c of state.shoe) visit(c, 'shoe');
  for (const c of state.discardTray) visit(c, 'discardTray');
  for (const c of state.dealerCards) visit(c, 'dealerCards');
  for (const h of state.humanHands) {
    for (const c of h.cards) visit(c, `humanHands[${h.handIndex}]`);
  }
  for (const tm of state.tablemates) {
    for (const h of tm.hands) {
      for (const c of h.cards) visit(c, `${tm.seatId}.hands[${h.handIndex}]`);
    }
  }

  if (seen.size !== expectedTotal) {
    throw new Error(
      `Blackjack shoe conservation violated: expected ${expectedTotal} unique cards, found ${seen.size}`,
    );
  }
}

/**
 * Proves exact chip conservation across human bankroll, all tablemate bankrolls,
 * all unsettled table wagers (main + split + double + insurance), and exact `houseNetChips`.
 */
export function assertBlackjackChipConservation(state: BlackjackState): void {
  let tablemateBankrolls = 0;
  let activeTableBets = 0;

  for (const h of state.humanHands) {
    if (!h.settled) {
      activeTableBets = roundChips(activeTableBets + h.betChips);
    }
  }
  if (!state.humanInsuranceSettled && state.humanInsuranceBetChips > 0) {
    activeTableBets = roundChips(activeTableBets + state.humanInsuranceBetChips);
  }

  for (const tm of state.tablemates) {
    tablemateBankrolls = roundChips(tablemateBankrolls + tm.bankrollChips);
    for (const h of tm.hands) {
      if (!h.settled) {
        activeTableBets = roundChips(activeTableBets + h.betChips);
      }
    }
    if (!tm.insuranceSettled && tm.insuranceBetChips > 0) {
      activeTableBets = roundChips(activeTableBets + tm.insuranceBetChips);
    }
  }

  const accounted = roundChips(
    state.humanBankrollChips + tablemateBankrolls + activeTableBets + state.houseNetChips,
  );
  const diff = Math.abs(accounted - state.initialTotalBankrolls);
  if (diff > 1e-6) {
    throw new Error(
      `Blackjack chip conservation violated: accounted=${accounted} vs initial=${state.initialTotalBankrolls} (diff=${diff})`,
    );
  }
}

// ============================================================================
// Shoe Creation & Initial State Factory
// ============================================================================

function normalizeDeckCount(raw: number | undefined): BlackjackDeckCount {
  if (raw === 1 || raw === 2 || raw === 6 || raw === 8) return raw;
  return 6;
}

function buildFreshShoe(
  config: BlackjackConfig,
  rng: CardPhysicsRng,
): { shoe: Card[]; totalShoeCards: number; cutCardDepthCards: number } {
  const raw = buildBlackjackShoeCards(config.deckCount);
  const shuffled = physicalShuffleDeck(raw, rng, { rifflePasses: 7 });
  const totalShoeCards = raw.length;
  const cutCardDepthCards = sampleCutCardDepth(totalShoeCards, config, rng);
  return { shoe: shuffled, totalShoeCards, cutCardDepthCards };
}

export function createBlackjackState(partial?: Partial<BlackjackConfig>): BlackjackState {
  const deckCount = normalizeDeckCount(partial?.deckCount);
  const rawMinBet =
    partial?.minBet !== undefined && Number.isFinite(partial.minBet)
      ? Math.floor(partial.minBet)
      : DEFAULT_CONFIG.minBet;
  const minBet = Math.max(1, rawMinBet);
  const rawMaxBet =
    partial?.maxBet !== undefined && Number.isFinite(partial.maxBet)
      ? Math.floor(partial.maxBet)
      : DEFAULT_CONFIG.maxBet;
  const maxBet = Math.max(minBet, rawMaxBet);
  const rawStartingBankroll =
    partial?.startingBankroll !== undefined && Number.isFinite(partial.startingBankroll)
      ? roundChips(partial.startingBankroll)
      : DEFAULT_CONFIG.startingBankroll;
  const startingBankroll = Math.max(minBet, rawStartingBankroll);
  const maxWholeBankroll = Math.floor(startingBankroll);
  const rawDefaultBet =
    partial?.defaultBet !== undefined && Number.isFinite(partial.defaultBet)
      ? Math.floor(partial.defaultBet)
      : DEFAULT_CONFIG.defaultBet;
  const defaultBet = Math.max(
    minBet,
    Math.min(maxBet, Math.min(maxWholeBankroll, rawDefaultBet)),
  );
  const rawMaxSplits =
    partial?.maxSplitHands !== undefined && Number.isFinite(partial.maxSplitHands)
      ? Math.floor(partial.maxSplitHands)
      : DEFAULT_CONFIG.maxSplitHands;
  const maxSplitHands = Math.max(1, Math.min(4, rawMaxSplits));
  const tablemateIds = (partial?.tablemates ?? DEFAULT_CONFIG.tablemates).slice(0, 3);

  const rawPenMin =
    partial?.penetrationMin !== undefined && Number.isFinite(partial.penetrationMin)
      ? partial.penetrationMin
      : DEFAULT_CONFIG.penetrationMin;
  const rawPenMax =
    partial?.penetrationMax !== undefined && Number.isFinite(partial.penetrationMax)
      ? partial.penetrationMax
      : DEFAULT_CONFIG.penetrationMax;
  const penetrationMin = Math.max(0.5, Math.min(0.92, rawPenMin));
  const penetrationMax = Math.max(penetrationMin, Math.min(0.95, rawPenMax));

  const config: BlackjackConfig = {
    deckCount,
    ruleSet: partial?.ruleSet ?? DEFAULT_CONFIG.ruleSet,
    payoutRatio: partial?.payoutRatio ?? DEFAULT_CONFIG.payoutRatio,
    allowDoubleAfterSplit: partial?.allowDoubleAfterSplit ?? DEFAULT_CONFIG.allowDoubleAfterSplit,
    allowLateSurrender: partial?.allowLateSurrender ?? DEFAULT_CONFIG.allowLateSurrender,
    maxSplitHands,
    resplitAces: partial?.resplitAces ?? DEFAULT_CONFIG.resplitAces,
    tablemates: [...tablemateIds],
    difficulty: partial?.difficulty ?? DEFAULT_CONFIG.difficulty,
    pacePreset: partial?.pacePreset ?? DEFAULT_CONFIG.pacePreset,
    minBet,
    maxBet,
    defaultBet,
    startingBankroll,
    humanName: partial?.humanName ?? DEFAULT_CONFIG.humanName,
    penetrationMin,
    penetrationMax,
    ...(partial?.seed !== undefined ? { seed: partial.seed } : {}),
  };

  const rng = createGameRng(config.seed, 0x21b1ac01);
  const { shoe, totalShoeCards, cutCardDepthCards } = buildFreshShoe(config, rng);
  const compasses = assignTablemateCompasses(config.tablemates.length);

  const tablemates: BlackjackTablemateState[] = config.tablemates.map((mascotId, idx) => {
    const def = getMascotDef(mascotId);
    return {
      seatId: `tablemate-${idx}`,
      name: def.name,
      mascotId,
      compass: compasses[idx],
      bankrollChips: startingBankroll,
      hands: [],
      activeHandIndex: 0,
      insuranceBetChips: 0,
      insuranceDeclined: false,
      insuranceSettled: true,
      insuranceNetPayoutChips: 0,
      reactionMood: 'neutral',
    };
  });

  const initialTotalBankrolls = roundChips(startingBankroll * (1 + tablemates.length));
  const seedState = rng.getState();

  const state: BlackjackState = {
    config,
    handNumber: 0,
    shoeNumber: 1,
    phase: 'betting',
    shoe,
    discardTray: [],
    totalShoeCards,
    cutCardDepthCards,
    cutCardReached: false,
    shuffleRequiredAfterHand: false,
    dealerCards: [],
    dealerHoleRevealed: false,
    dealerPeekBeat: 'none',
    peekBeatHistory: [],
    humanName: config.humanName,
    humanBankrollChips: startingBankroll,
    pendingBetChips: defaultBet,
    humanHands: [],
    activeSplitIndex: 0,
    humanInsuranceBetChips: 0,
    humanInsuranceSettled: true,
    humanInsuranceNetPayoutChips: 0,
    tablemates,
    activeTablemateIndex: 0,
    activeActorId: 'human',
    houseNetChips: 0,
    initialTotalBankrolls,
    headline: 'Place Your Bet',
    detail: `${config.deckCount}-deck ${config.ruleSet.toUpperCase()} shoe • Blackjack pays ${config.payoutRatio}`,
    history: [],
    historySeq: 0,
    seedState,
  };

  pushHistory(state, {
    actorId: 'dealer',
    actorName: 'Dealer',
    kind: 'shoe_shuffle',
    message: `Shuffled fresh ${config.deckCount}-deck shoe (${totalShoeCards} cards, cut card at ${cutCardDepthCards} remaining).`,
  });

  return state;
}

/**
 * Pure deterministic test/scenario helper: moves matching cards already inside `state.shoe`
 * to the top of the shoe in exact draw order (`cardsInDrawOrder[0]` drawn 1st, `[1]` drawn 2nd, ...)
 * while strictly preserving 100% `deckCount * 52` unique-ID shoe conservation!
 */
export function withStackedShoeTop(
  state: BlackjackState,
  cardsInDrawOrder: ReadonlyArray<{ rank: Rank; suit?: Suit }>,
): BlackjackState {
  const next = cloneState(state);
  const remaining = [...next.shoe];
  const pulled: Card[] = [];

  for (const spec of cardsInDrawOrder) {
    const idx = remaining.findIndex(
      (c) => c.rank === spec.rank && (spec.suit === undefined || c.suit === spec.suit),
    );
    if (idx < 0) {
      throw new Error(
        `Cannot stack card rank=${spec.rank} suit=${spec.suit ?? 'any'}: not found in remaining shoe`,
      );
    }
    pulled.push(remaining.splice(idx, 1)[0]);
  }

  // Because `drawCardFromShoe` uses `shoe.pop()`, push in reverse so `cardsInDrawOrder[0]` pops first.
  for (let i = pulled.length - 1; i >= 0; i -= 1) {
    remaining.push(pulled[i]);
  }
  next.shoe = remaining;
  return next;
}

// ============================================================================
// Legal Actions Calculation (Human & Any Tablemate Seat)
// ============================================================================

const EMPTY_LEGAL_ACTIONS: Readonly<BlackjackLegalActions> = {
  canHit: false,
  canStand: false,
  canDouble: false,
  canSplit: false,
  canSurrender: false,
  canTakeInsurance: false,
  canTakeEvenMoney: false,
  insuranceCostChips: 0,
};

function computeSeatInsuranceOptions(
  config: BlackjackConfig,
  firstHand: BlackjackInternalHand | undefined,
  bankroll: number,
  alreadyDecided: boolean,
): { canTakeInsurance: boolean; canTakeEvenMoney: boolean; insuranceCostChips: number } {
  if (!firstHand || firstHand.settled || alreadyDecided) {
    return { canTakeInsurance: false, canTakeEvenMoney: false, insuranceCostChips: 0 };
  }
  const insuranceCostChips = roundChips(firstHand.betChips / 2);
  const canTakeEvenMoney =
    config.payoutRatio === '3:2' &&
    firstHand.isNaturalBlackjack &&
    !firstHand.evenMoneyTaken;
  const canTakeInsurance = insuranceCostChips > 0 && bankroll >= insuranceCostChips;
  return { canTakeInsurance, canTakeEvenMoney, insuranceCostChips };
}

function findNextEligibleInsuranceTablemate(state: BlackjackState): string | null {
  for (const tm of state.tablemates) {
    const opt = computeSeatInsuranceOptions(
      state.config,
      tm.hands[0],
      tm.bankrollChips,
      tm.insuranceBetChips > 0 || tm.insuranceDeclined,
    );
    if (opt.canTakeInsurance || opt.canTakeEvenMoney) {
      return tm.seatId;
    }
  }
  return null;
}

function computeSeatLegalActions(
  state: BlackjackState,
  actorId: string,
): BlackjackLegalActions {
  const isHuman = actorId === 'human';
  const tm = isHuman ? null : state.tablemates.find((t) => t.seatId === actorId) ?? null;
  if (!isHuman && !tm) {
    return { ...EMPTY_LEGAL_ACTIONS };
  }

  const hands = isHuman ? state.humanHands : tm!.hands;
  const bankroll = isHuman ? state.humanBankrollChips : tm!.bankrollChips;

  if (state.phase === 'insurance_offer') {
    const alreadyDecided = isHuman
      ? state.humanInsuranceBetChips > 0
      : tm!.insuranceBetChips > 0 || tm!.insuranceDeclined;
    const { canTakeInsurance, canTakeEvenMoney, insuranceCostChips } =
      computeSeatInsuranceOptions(state.config, hands[0], bankroll, alreadyDecided);
    return {
      canHit: false,
      canStand: false,
      canDouble: false,
      canSplit: false,
      canSurrender: false,
      canTakeInsurance,
      canTakeEvenMoney,
      insuranceCostChips,
    };
  }

  const isSeatTurn =
    (isHuman && state.phase === 'player_turn' && state.activeActorId === 'human') ||
    (!isHuman && state.phase === 'tablemate_turn' && state.activeActorId === actorId);

  if (!isSeatTurn) {
    return { ...EMPTY_LEGAL_ACTIONS };
  }

  const activeIdx = isHuman ? state.activeSplitIndex : tm!.activeHandIndex;
  const hand = hands[activeIdx];
  if (!hand || hand.status !== 'active') {
    return { ...EMPTY_LEGAL_ACTIONS };
  }

  const canDrawOne = hasDrawableCard(state, 1);
  const canDrawTwo = hasDrawableCard(state, 2);

  const isPair =
    hand.cards.length === 2 &&
    getBlackjackCardValue(hand.cards[0].rank) === getBlackjackCardValue(hand.cards[1].rank);

  const canSplitPair =
    isPair &&
    hands.length < state.config.maxSplitHands &&
    bankroll >= hand.betChips &&
    canDrawTwo &&
    (!hand.isSplitAce || state.config.resplitAces);

  // Split Aces can NEVER hit, double, or surrender (only resplit if enabled & drew another Ace, or stand)
  if (hand.isSplitAce) {
    return {
      canHit: false,
      canStand: true,
      canDouble: false,
      canSplit: canSplitPair,
      canSurrender: false,
      canTakeInsurance: false,
      canTakeEvenMoney: false,
      insuranceCostChips: 0,
    };
  }

  const canHit = hand.total < 21 && canDrawOne;
  const canStand = true;
  const canDouble =
    hand.cards.length === 2 &&
    bankroll >= hand.betChips &&
    canDrawOne &&
    (!hand.isFromSplit || state.config.allowDoubleAfterSplit);
  const canSurrender =
    state.config.allowLateSurrender &&
    hands.length === 1 &&
    !hand.isFromSplit &&
    hand.cards.length === 2;

  return {
    canHit,
    canStand,
    canDouble,
    canSplit: canSplitPair,
    canSurrender,
    canTakeInsurance: false,
    canTakeEvenMoney: false,
    insuranceCostChips: 0,
  };
}

export function getBlackjackLegalActions(
  state: BlackjackState,
  actorId = 'human',
): BlackjackLegalActions {
  return computeSeatLegalActions(state, actorId);
}

// ============================================================================
// Tablemate Bet Sizing & Reaction Mood
// ============================================================================

function chooseDefaultTablemateBet(
  mascotId: MascotId,
  bankroll: number,
  config: BlackjackConfig,
  rng: CardPhysicsRng,
): number {
  const wholeBankroll = Math.floor(bankroll);
  if (wholeBankroll < config.minBet) return 0;
  const profile = getPersonalityProfile(mascotId);
  const greed = profile?.blackjackGreed ?? 0.5;
  const ceiling = Math.min(config.maxBet, wholeBankroll);
  const scale = 0.75 + greed * 1.15 + (rng.next() - 0.5) * 0.35;
  const raw = Math.max(config.minBet, Math.min(ceiling, Math.round(config.defaultBet * scale)));
  return snapChipBetAmount(raw, config.minBet, ceiling);
}

export function computeTablemateReactionMood(
  seat: BlackjackTablemateState,
  state: BlackjackState,
): BlackjackReactionMood {
  if (seat.hands.length === 0) return 'neutral';
  const profile = getPersonalityProfile(seat.mascotId);
  const isSlick =
    seat.mascotId === 'vesper' ||
    seat.mascotId === 'peacock' ||
    seat.mascotId === 'chameleon' ||
    (profile?.bluffSavvy ?? 0) >= 0.78;

  if (state.phase === 'hand_over') {
    const netTotal = roundChips(
      seat.hands.reduce((acc, h) => acc + (h.netPayoutChips ?? 0), 0) +
        seat.insuranceNetPayoutChips,
    );
    const hasNaturalBjWin = seat.hands.some((h) => h.outcome === 'blackjack');
    const dealerEval = evaluateBlackjackHand(state.dealerCards, false);

    if (hasNaturalBjWin || netTotal > 0) {
      return isSlick ? 'smug' : 'cheer';
    }
    if (netTotal < 0) {
      return 'groan';
    }
    // Push / break-even
    return dealerEval.total === 21 ? 'sweat' : 'neutral';
  }

  // Active hand in progress
  const allBusted = seat.hands.every((h) => h.status === 'busted');
  if (allBusted) return 'groan';

  const hasNaturalBj = seat.hands.some((h) => h.isNaturalBlackjack);
  if (hasNaturalBj) return isSlick ? 'smug' : 'cheer';

  const upcard = state.dealerCards[0];
  const strongDealerUpcard = upcard ? getBlackjackCardValue(upcard.rank) >= 7 : false;
  const hasStiff = seat.hands.some(
    (h) => (h.status === 'active' || h.status === 'stood') && h.total >= 12 && h.total <= 16 && !h.isSoft,
  );
  if (
    state.dealerPeekBeat === 'peeking_ace' ||
    state.dealerPeekBeat === 'peeking_ten' ||
    (hasStiff && strongDealerUpcard)
  ) {
    return 'sweat';
  }

  const hasStrongStanding = seat.hands.some(
    (h) => (h.status === 'stood' || h.status === 'doubled') && h.total >= 20,
  );
  if (hasStrongStanding) return isSlick ? 'smug' : 'cheer';

  return 'neutral';
}

function refreshTablemateMoods(state: BlackjackState): void {
  for (const tm of state.tablemates) {
    tm.reactionMood = computeTablemateReactionMood(tm, state);
  }
}

// ============================================================================
// Hand Creation, Turn Progression, Dealer Peek & Resolution
// ============================================================================

function makeInternalHand(
  handIndex: 0 | 1 | 2 | 3,
  betChips: number,
  cards: Card[],
  isFromSplit: boolean,
  isSplitAce: boolean,
): BlackjackInternalHand {
  const ev = evaluateBlackjackHand(cards, isFromSplit);
  return {
    handIndex,
    betChips: roundChips(betChips),
    cards,
    total: ev.total,
    isSoft: ev.isSoft,
    isNaturalBlackjack: ev.isNaturalBlackjack,
    isFromSplit,
    isSplitAce,
    status: 'active',
    settled: false,
  };
}

function reindexHands(hands: BlackjackInternalHand[]): void {
  for (let i = 0; i < hands.length; i += 1) {
    hands[i].handIndex = toSplitIndex(i);
  }
}

function syncHandEvaluation(hand: BlackjackInternalHand): BlackjackHandEvaluation {
  const ev = evaluateBlackjackHand(hand.cards, hand.isFromSplit);
  hand.total = ev.total;
  hand.isSoft = ev.isSoft;
  hand.isNaturalBlackjack = ev.isNaturalBlackjack;
  return ev;
}

function settleBustedHandImmediately(
  state: BlackjackState,
  hand: BlackjackInternalHand,
): void {
  hand.status = 'busted';
  hand.outcome = 'bust';
  hand.netPayoutChips = -roundChips(hand.betChips);
  if (!hand.settled) {
    state.houseNetChips = roundChips(state.houseNetChips + hand.betChips);
    hand.settled = true;
  }
}

function settleInsuranceSideBets(state: BlackjackState, dealerHasBlackjack: boolean): void {
  if (!state.humanInsuranceSettled && state.humanInsuranceBetChips > 0) {
    const cost = state.humanInsuranceBetChips;
    if (dealerHasBlackjack) {
      const winProfit = roundChips(cost * 2);
      state.humanBankrollChips = roundChips(state.humanBankrollChips + cost + winProfit);
      state.houseNetChips = roundChips(state.houseNetChips - winProfit);
      state.humanInsuranceNetPayoutChips = winProfit;
    } else {
      state.houseNetChips = roundChips(state.houseNetChips + cost);
      state.humanInsuranceNetPayoutChips = -cost;
    }
    state.humanInsuranceSettled = true;
  }

  for (const tm of state.tablemates) {
    if (!tm.insuranceSettled && tm.insuranceBetChips > 0) {
      const cost = tm.insuranceBetChips;
      if (dealerHasBlackjack) {
        const winProfit = roundChips(cost * 2);
        tm.bankrollChips = roundChips(tm.bankrollChips + cost + winProfit);
        state.houseNetChips = roundChips(state.houseNetChips - winProfit);
        tm.insuranceNetPayoutChips = winProfit;
      } else {
        state.houseNetChips = roundChips(state.houseNetChips + cost);
        tm.insuranceNetPayoutChips = -cost;
      }
      tm.insuranceSettled = true;
    }
  }
}

function settleSingleUnsettledHand(
  state: BlackjackState,
  hand: BlackjackInternalHand,
  dealerEval: BlackjackHandEvaluation,
  creditBankroll: (delta: number) => void,
): void {
  if (hand.settled) return;

  const { outcome, netPayoutChips } = settleBlackjackHand(
    hand,
    dealerEval,
    state.config.payoutRatio,
  );
  hand.outcome = outcome;
  hand.netPayoutChips = netPayoutChips;

  const bet = roundChips(hand.betChips);
  if (outcome === 'blackjack' || outcome === 'win') {
    creditBankroll(roundChips(bet + netPayoutChips));
    state.houseNetChips = roundChips(state.houseNetChips - netPayoutChips);
    if (outcome === 'blackjack') {
      hand.status = 'blackjack';
    }
  } else if (outcome === 'push') {
    creditBankroll(bet);
  } else {
    // 'lose' | 'bust'
    state.houseNetChips = roundChips(state.houseNetChips + bet);
  }

  hand.settled = true;
}

function dealerMustHit(ev: BlackjackHandEvaluation, ruleSet: BlackjackRuleSet): boolean {
  if (ev.isBust) return false;
  if (ev.total < 17) return true;
  if (ev.total === 17 && ev.isSoft && ruleSet === 'h17') return true;
  return false;
}

function voidUnsettledHandAsPush(
  hand: BlackjackInternalHand,
  creditBankroll: (delta: number) => void,
): void {
  if (hand.settled) return;
  const bet = roundChips(hand.betChips);
  hand.outcome = 'push';
  hand.netPayoutChips = 0;
  creditBankroll(bet);
  hand.settled = true;
}

function formatUsdChips(val: number): string {
  const abs = Math.abs(roundChips(val));
  return Number.isInteger(abs)
    ? `$${abs.toLocaleString('en-US')}`
    : `$${abs.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatSignedUsdChips(val: number): string {
  const clean = roundChips(val);
  const absStr = formatUsdChips(clean);
  if (clean > 0) return `+${absStr}`;
  if (clean < 0) return `-${absStr}`;
  return absStr;
}

function buildShowdownHeadlineAndDetail(state: BlackjackState): void {
  const dealerEval = evaluateBlackjackHand(state.dealerCards, false);
  const humanNet = roundChips(
    state.humanHands.reduce((acc, h) => acc + (h.netPayoutChips ?? 0), 0) +
      state.humanInsuranceNetPayoutChips,
  );

  if (dealerEval.isNaturalBlackjack) {
    const humanPush = state.humanHands.some((h) => h.outcome === 'push');
    const humanEven = state.humanHands.some((h) => h.evenMoneyTaken);
    if (humanEven) {
      state.headline = 'Dealer Blackjack — Even Money Paid';
      state.detail = `Dealer revealed Blackjack; Even Money locked in ${formatSignedUsdChips(humanNet)}`;
      return;
    }
    if (humanPush) {
      if (state.humanInsuranceNetPayoutChips > 0) {
        state.headline = 'Dealer Blackjack — Push + Insurance Pays 2:1';
        state.detail = `Natural 21 pushed; Insurance paid ${formatSignedUsdChips(state.humanInsuranceNetPayoutChips)}`;
        return;
      }
      state.headline = 'Dealer Blackjack — Push';
      state.detail = 'Both Blackjack naturals push on the felt';
      return;
    }
    if (state.humanInsuranceNetPayoutChips > 0) {
      state.headline = 'Dealer Blackjack — Insurance Pays 2:1';
      state.detail = `Insurance paid ${formatSignedUsdChips(state.humanInsuranceNetPayoutChips)} against Dealer Natural 21`;
      return;
    }
    state.headline = 'Dealer Natural Blackjack';
    state.detail = `Dealer revealed 21 (${state.dealerCards.map(formatCardShort).join(' ')})`;
    return;
  }

  const allEvenMoney =
    state.humanHands.length > 0 && state.humanHands.every((h) => h.evenMoneyTaken);
  if (allEvenMoney) {
    state.headline = `Even Money Paid (${formatSignedUsdChips(humanNet)})`;
    state.detail = dealerEval.isBust
      ? `Dealer busted ${dealerEval.total} — 1:1 Even Money locked in`
      : `Dealer revealed ${dealerEval.total} — 1:1 payout locked in`;
    return;
  }

  const allNatural = state.humanHands.length > 0 && state.humanHands.every((h) => h.outcome === 'blackjack');
  if (allNatural) {
    state.headline = `Blackjack Pays ${state.config.payoutRatio}`;
    state.detail = dealerEval.isBust
      ? `Natural 21 wins ${formatSignedUsdChips(humanNet)} as Dealer busts ${dealerEval.total}`
      : `Natural 21 wins ${formatSignedUsdChips(humanNet)} against Dealer ${dealerEval.total}`;
    return;
  }

  const allSurrendered = state.humanHands.length > 0 && state.humanHands.every((h) => h.outcome === 'surrender');
  if (allSurrendered) {
    state.headline = 'Hand Surrendered';
    state.detail = `Half wager returned; net ${formatSignedUsdChips(humanNet)}`;
    return;
  }

  const allBusted = state.humanHands.length > 0 && state.humanHands.every((h) => h.outcome === 'bust');
  if (allBusted) {
    state.headline = 'Bust — House Wins';
    state.detail = `Net -${formatUsdChips(humanNet)} on the hand`;
    return;
  }

  const anyWin = state.humanHands.some((h) => h.outcome === 'win' || h.outcome === 'blackjack');
  const anyLoss = state.humanHands.some(
    (h) => h.outcome === 'lose' || h.outcome === 'bust' || h.outcome === 'surrender',
  );
  if (state.humanHands.length > 1 && humanNet === 0 && anyWin && anyLoss) {
    state.headline = 'Split Even — Break-Even Hand';
    state.detail = dealerEval.isBust
      ? `Dealer busted ${dealerEval.total} — split wins and losses offset cleanly`
      : `Dealer stood on ${dealerEval.total} — split wins and losses offset cleanly`;
    return;
  }

  if (dealerEval.isBust) {
    state.headline =
      humanNet > 0
        ? `Dealer Busts ${dealerEval.total} — You Win`
        : `Dealer Busts ${dealerEval.total}`;
    state.detail =
      humanNet > 0
        ? `Net ${formatSignedUsdChips(humanNet)} on the hand`
        : humanNet === 0
          ? 'Even on the hand'
          : `Net -${formatUsdChips(humanNet)} on the hand`;
    return;
  }

  if (humanNet > 0) {
    state.headline = `You Win ${formatSignedUsdChips(humanNet)}`;
    state.detail = `Dealer stood on ${dealerEval.total}`;
  } else if (humanNet === 0) {
    state.headline = `Push vs Dealer ${dealerEval.total}`;
    state.detail = 'Original wager returned cleanly';
  } else if (
    state.humanHands.length > 0 &&
    state.humanHands.every((h) => h.outcome === 'push') &&
    state.humanInsuranceNetPayoutChips < 0
  ) {
    state.headline = `Push vs Dealer ${dealerEval.total}`;
    state.detail = `Main wager returned; Insurance lost -${formatUsdChips(state.humanInsuranceNetPayoutChips)}`;
  } else {
    state.headline = `Dealer Wins With ${dealerEval.total}`;
    state.detail = `Net -${formatUsdChips(humanNet)} on the hand`;
  }
}

function resolveDealerAndSettle(state: BlackjackState): void {
  state.dealerHoleRevealed = true;
  state.activeActorId = null;

  const dealerInitialEval = evaluateBlackjackHand(state.dealerCards, false);
  pushHistory(state, {
    actorId: 'dealer',
    actorName: 'Dealer',
    kind: 'dealer_reveal',
    card: state.dealerCards[1],
    message: `Dealer reveals ${formatCardShort(state.dealerCards[1])} for ${dealerInitialEval.isSoft ? 'Soft ' : ''}${dealerInitialEval.total}.`,
  });

  // Check if ANY live non-busted, non-surrendered, non-natural, unsettled hand requires dealer playout
  const needsDealerPlayout =
    !dealerInitialEval.isNaturalBlackjack &&
    (state.humanHands.some(
      (h) =>
        !h.settled &&
        !h.isNaturalBlackjack &&
        h.status !== 'busted' &&
        h.status !== 'surrendered',
    ) ||
      state.tablemates.some((tm) =>
        tm.hands.some(
          (h) =>
            !h.settled &&
            !h.isNaturalBlackjack &&
            h.status !== 'busted' &&
            h.status !== 'surrendered',
        ),
      ));

  const exhaustedBeforeDealerPlay =
    state.shoe.length === 0 && state.discardTray.length === 0;
  let shoeExhaustedMidDealerPlay = false;

  if (needsDealerPlayout && !exhaustedBeforeDealerPlay) {
    while (true) {
      const ev = evaluateBlackjackHand(state.dealerCards, false);
      if (!dealerMustHit(ev, state.config.ruleSet)) break;
      if (!hasDrawableCard(state, 1)) {
        shoeExhaustedMidDealerPlay = true;
        break;
      }
      const drawn = drawCardFromShoe(state);
      state.dealerCards.push(drawn);
      const after = evaluateBlackjackHand(state.dealerCards, false);
      pushHistory(state, {
        actorId: 'dealer',
        actorName: 'Dealer',
        kind: after.isBust ? 'dealer_bust' : 'dealer_hit',
        card: drawn,
        message: after.isBust
          ? `Dealer draws ${formatCardShort(drawn)} and busts at ${after.total}.`
          : `Dealer draws ${formatCardShort(drawn)} for ${after.isSoft ? 'Soft ' : ''}${after.total}.`,
      });
    }
    const finalDealer = evaluateBlackjackHand(state.dealerCards, false);
    if (!finalDealer.isBust && !shoeExhaustedMidDealerPlay) {
      pushHistory(state, {
        actorId: 'dealer',
        actorName: 'Dealer',
        kind: 'dealer_stand',
        message: `Dealer stands on ${finalDealer.isSoft ? 'Soft ' : ''}${finalDealer.total}.`,
      });
    }
  }

  const finalDealerEval = evaluateBlackjackHand(state.dealerCards, false);
  const shoeExhaustedVoid =
    needsDealerPlayout && (exhaustedBeforeDealerPlay || shoeExhaustedMidDealerPlay);

  if (shoeExhaustedVoid) {
    state.cutCardReached = true;
    state.shuffleRequiredAfterHand = true;
  }

  for (const h of state.humanHands) {
    if (shoeExhaustedVoid && !h.isNaturalBlackjack) {
      voidUnsettledHandAsPush(h, (delta) => {
        state.humanBankrollChips = roundChips(state.humanBankrollChips + delta);
      });
    } else {
      settleSingleUnsettledHand(state, h, finalDealerEval, (delta) => {
        state.humanBankrollChips = roundChips(state.humanBankrollChips + delta);
      });
    }
  }

  for (const tm of state.tablemates) {
    for (const h of tm.hands) {
      if (shoeExhaustedVoid && !h.isNaturalBlackjack) {
        voidUnsettledHandAsPush(h, (delta) => {
          tm.bankrollChips = roundChips(tm.bankrollChips + delta);
        });
      } else {
        settleSingleUnsettledHand(state, h, finalDealerEval, (delta) => {
          tm.bankrollChips = roundChips(tm.bankrollChips + delta);
        });
      }
    }
  }

  state.phase = 'hand_over';
  refreshTablemateMoods(state);
  if (shoeExhaustedVoid) {
    state.headline = 'Shoe Exhausted — Remaining Hands Pushed';
    state.detail = 'All cards dealt live; unresolved wagers returned cleanly';
  } else {
    buildShowdownHeadlineAndDetail(state);
  }

  pushHistory(state, {
    actorId: 'dealer',
    actorName: 'Dealer',
    kind: 'settle',
    message: state.headline,
  });
}

function canSplitAceHandResplit(
  state: BlackjackState,
  hand: BlackjackInternalHand,
  seatHandsCount: number,
  seatBankroll: number,
): boolean {
  return (
    state.config.resplitAces &&
    hand.cards.length === 2 &&
    hand.cards[0].rank === 14 &&
    hand.cards[1].rank === 14 &&
    seatHandsCount < state.config.maxSplitHands &&
    seatBankroll >= hand.betChips &&
    hasDrawableCard(state, 2)
  );
}

function findNextActionableHandIndex(
  state: BlackjackState,
  hands: BlackjackInternalHand[],
  seatBankroll: number,
): number {
  for (let i = 0; i < hands.length; i += 1) {
    const h = hands[i];
    if (h.status !== 'active') continue;
    if (h.isSplitAce && !canSplitAceHandResplit(state, h, hands.length, seatBankroll)) {
      // Split Aces that can no longer resplit (due to maxSplitHands, bankroll, or shoe exhaustion) auto-stand cleanly
      h.status = 'stood';
      continue;
    }
    return i;
  }
  return -1;
}

function advanceTurnPointer(state: BlackjackState): void {
  // 1. Check for remaining active Human split hands
  const nextHumanIdx = findNextActionableHandIndex(state, state.humanHands, state.humanBankrollChips);
  if (nextHumanIdx >= 0) {
    state.phase = 'player_turn';
    state.activeSplitIndex = toSplitIndex(nextHumanIdx);
    state.activeActorId = 'human';
    const hand = state.humanHands[nextHumanIdx];
    const handLabel =
      state.humanHands.length > 1 ? `Hand ${nextHumanIdx + 1}/${state.humanHands.length}` : 'Your Turn';
    state.headline = handLabel;
    state.detail = `${hand.isSoft ? 'Soft ' : ''}${hand.total} vs Dealer ${state.dealerCards[0] ? formatCardShort(state.dealerCards[0]) : ''}`;
    refreshTablemateMoods(state);
    return;
  }

  // 2. Check for remaining active Tablemate hands
  for (let i = 0; i < state.tablemates.length; i += 1) {
    const tm = state.tablemates[i];
    const nextTmHandIdx = findNextActionableHandIndex(state, tm.hands, tm.bankrollChips);
    if (nextTmHandIdx >= 0) {
      state.phase = 'tablemate_turn';
      state.activeTablemateIndex = i;
      tm.activeHandIndex = toSplitIndex(nextTmHandIdx);
      state.activeActorId = tm.seatId;
      state.headline = `${tm.name}’s Turn`;
      const tmHand = tm.hands[nextTmHandIdx];
      state.detail = `${tm.name} holds ${tmHand.isSoft ? 'Soft ' : ''}${tmHand.total}`;
      refreshTablemateMoods(state);
      return;
    }
  }

  // 3. All player & tablemate hands finished -> Dealer Resolution & Settlement
  resolveDealerAndSettle(state);
}

function markNaturalBlackjacksAfterSafePeek(state: BlackjackState): void {
  for (const h of state.humanHands) {
    if (!h.settled && h.isNaturalBlackjack) {
      h.status = 'blackjack';
    }
  }
  for (const tm of state.tablemates) {
    for (const h of tm.hands) {
      if (!h.settled && h.isNaturalBlackjack) {
        h.status = 'blackjack';
        tm.lastActionLabel = 'Blackjack';
      }
    }
  }
}

function completeDealerPeek(state: BlackjackState): void {
  const dealerEval = evaluateBlackjackHand(state.dealerCards, false);

  if (dealerEval.isNaturalBlackjack) {
    state.dealerPeekBeat = 'dealer_blackjack_reveal';
    state.peekBeatHistory.push('dealer_blackjack_reveal');
    state.dealerHoleRevealed = true;

    settleInsuranceSideBets(state, true);

    for (const h of state.humanHands) {
      settleSingleUnsettledHand(state, h, dealerEval, (delta) => {
        state.humanBankrollChips = roundChips(state.humanBankrollChips + delta);
      });
    }
    for (const tm of state.tablemates) {
      for (const h of tm.hands) {
        settleSingleUnsettledHand(state, h, dealerEval, (delta) => {
          tm.bankrollChips = roundChips(tm.bankrollChips + delta);
        });
      }
    }

    state.phase = 'hand_over';
    state.activeActorId = null;
    refreshTablemateMoods(state);
    buildShowdownHeadlineAndDetail(state);

    pushHistory(state, {
      actorId: 'dealer',
      actorName: 'Dealer',
      kind: 'dealer_peek',
      peekBeat: 'dealer_blackjack_reveal',
      card: state.dealerCards[1],
      message: `Dealer peeks and reveals Natural Blackjack (${state.dealerCards.map(formatCardShort).join(' ')}).`,
    });
    return;
  }

  // Dealer does NOT have Natural Blackjack
  state.dealerPeekBeat = 'safe_continue';
  state.peekBeatHistory.push('safe_continue');
  settleInsuranceSideBets(state, false);
  markNaturalBlackjacksAfterSafePeek(state);

  pushHistory(state, {
    actorId: 'dealer',
    actorName: 'Dealer',
    kind: 'dealer_peek',
    peekBeat: 'safe_continue',
    message: 'Dealer peeks — no Blackjack. Play continues.',
  });

  // Special case: if Human took Even Money and no tablemate has an active hand, reveal dealer hole & settle cleanly
  advanceTurnPointer(state);
}

// ============================================================================
// Pure Action Reducer (`applyBlackjackAction`)
// ============================================================================

function getActiveSeatMut(
  state: BlackjackState,
  actorId: string,
): {
  isHuman: boolean;
  name: string;
  hands: BlackjackInternalHand[];
  getBankroll: () => number;
  setBankroll: (v: number) => void;
  getActiveHandIndex: () => 0 | 1 | 2 | 3;
  setActiveHandIndex: (idx: 0 | 1 | 2 | 3) => void;
  setLastActionLabel: (label: string) => void;
} {
  if (actorId === 'human') {
    return {
      isHuman: true,
      name: state.humanName,
      hands: state.humanHands,
      getBankroll: () => state.humanBankrollChips,
      setBankroll: (v) => {
        state.humanBankrollChips = roundChips(v);
      },
      getActiveHandIndex: () => state.activeSplitIndex,
      setActiveHandIndex: (idx) => {
        state.activeSplitIndex = idx;
      },
      setLastActionLabel: () => {
        /* Human does not carry tablemate label */
      },
    };
  }
  const tm = state.tablemates.find((t) => t.seatId === actorId);
  if (!tm) {
    throw new Error(`Unknown Blackjack seat actorId: ${actorId}`);
  }
  return {
    isHuman: false,
    name: tm.name,
    hands: tm.hands,
    getBankroll: () => tm.bankrollChips,
    setBankroll: (v) => {
      tm.bankrollChips = roundChips(v);
    },
    getActiveHandIndex: () => tm.activeHandIndex,
    setActiveHandIndex: (idx) => {
      tm.activeHandIndex = idx;
    },
    setLastActionLabel: (label) => {
      tm.lastActionLabel = label;
    },
  };
}

function syncInsuranceOfferAfterTablemateAction(state: BlackjackState): void {
  const humanLegal = computeSeatLegalActions(state, 'human');
  if (humanLegal.canTakeInsurance || humanLegal.canTakeEvenMoney) {
    return;
  }
  const nextTmId = findNextEligibleInsuranceTablemate(state);
  state.activeActorId = nextTmId;
  if (nextTmId === null) {
    const upcard = state.dealerCards[0];
    state.headline = 'Dealer Peeking';
    state.detail = upcard
      ? `Dealer peeks under ${formatCardShort(upcard)} for Blackjack`
      : 'Dealer peeks for Blackjack';
  }
}

export function applyBlackjackAction(
  state: BlackjackState,
  action: BlackjackAction,
): BlackjackState {
  const next = cloneState(state);

  switch (action.type) {
    case 'REBUY': {
      if (next.phase !== 'betting' && next.phase !== 'hand_over') {
        throw new Error(`Illegal REBUY during phase "${next.phase}"`);
      }
      if (!Number.isFinite(action.amountChips)) {
        throw new Error(`Illegal REBUY amount: ${action.amountChips}`);
      }
      const amount = Math.floor(action.amountChips);
      if (amount <= 0) {
        throw new Error(`Illegal REBUY amount: ${action.amountChips}`);
      }
      const actorId = action.actorId ?? 'human';
      if (actorId === 'human') {
        next.humanBankrollChips = roundChips(next.humanBankrollChips + amount);
        next.initialTotalBankrolls = roundChips(next.initialTotalBankrolls + amount);
        const maxWholeBet = Math.min(next.config.maxBet, Math.floor(next.humanBankrollChips));
        if (
          next.phase === 'betting' &&
          next.pendingBetChips < next.config.minBet &&
          maxWholeBet >= next.config.minBet
        ) {
          next.pendingBetChips = Math.max(
            next.config.minBet,
            Math.min(maxWholeBet, next.config.defaultBet),
          );
        }
        pushHistory(next, {
          actorId: 'human',
          actorName: next.humanName,
          kind: 'rebuy',
          amountChips: amount,
          message: `${next.humanName} rebought ${formatUsdChips(amount)} in chips.`,
        });
      } else {
        const tm = next.tablemates.find((t) => t.seatId === actorId);
        if (!tm) throw new Error(`Unknown REBUY seat: ${actorId}`);
        tm.bankrollChips = roundChips(tm.bankrollChips + amount);
        next.initialTotalBankrolls = roundChips(next.initialTotalBankrolls + amount);
        pushHistory(next, {
          actorId: tm.seatId,
          actorName: tm.name,
          kind: 'rebuy',
          amountChips: amount,
          message: `${tm.name} rebought ${formatUsdChips(amount)} in chips.`,
        });
      }
      return next;
    }

    case 'PLACE_BET': {
      if (next.phase !== 'betting') {
        throw new Error(`Illegal PLACE_BET during phase "${next.phase}"`);
      }
      const actorId = action.actorId ?? 'human';
      if (!Number.isFinite(action.amountChips)) {
        throw new Error(`Illegal PLACE_BET amount ${formatUsdChips(action.amountChips)}`);
      }
      const amount = Math.floor(action.amountChips);

      if (actorId === 'human') {
        const maxAllowed = Math.min(next.config.maxBet, Math.floor(next.humanBankrollChips));
        if (amount < next.config.minBet || amount > maxAllowed) {
          throw new Error(
            `Illegal PLACE_BET amount ${formatUsdChips(action.amountChips)}: must be within [${formatUsdChips(next.config.minBet)}, ${formatUsdChips(maxAllowed)}]`,
          );
        }
        next.pendingBetChips = amount;
        next.headline = `Wager Set: ${formatUsdChips(amount)}`;
        next.detail = 'Deal cards to begin the hand';
        pushHistory(next, {
          actorId: 'human',
          actorName: next.humanName,
          kind: 'place_bet',
          amountChips: amount,
          message: `${next.humanName} placed a ${formatUsdChips(amount)} wager.`,
        });
        return next;
      }

      const tm = next.tablemates.find((t) => t.seatId === actorId);
      if (!tm) {
        throw new Error(`Unknown PLACE_BET seat: ${actorId}`);
      }
      const maxAllowed = Math.min(next.config.maxBet, Math.floor(tm.bankrollChips));
      if (amount < next.config.minBet || amount > maxAllowed) {
        throw new Error(
          `Illegal PLACE_BET amount ${formatUsdChips(action.amountChips)} for ${actorId}: must be within [${formatUsdChips(next.config.minBet)}, ${formatUsdChips(maxAllowed)}]`,
        );
      }
      tm.pendingBetChips = amount;
      pushHistory(next, {
        actorId: tm.seatId,
        actorName: tm.name,
        kind: 'place_bet',
        amountChips: amount,
        message: `${tm.name} placed a ${formatUsdChips(amount)} wager.`,
      });
      return next;
    }

    case 'DEAL_HAND': {
      if (next.phase !== 'betting') {
        throw new Error(`Illegal DEAL_HAND during phase "${next.phase}"`);
      }
      const rawBet = action.betChips !== undefined ? action.betChips : next.pendingBetChips;
      if (!Number.isFinite(rawBet)) {
        throw new Error(`Illegal DEAL_HAND wager ${formatUsdChips(rawBet)}`);
      }
      const betAmount = Math.floor(rawBet);
      const maxAllowed = Math.min(next.config.maxBet, Math.floor(next.humanBankrollChips));
      if (betAmount < next.config.minBet || betAmount > maxAllowed) {
        throw new Error(
          `Illegal DEAL_HAND wager ${formatUsdChips(rawBet)}: must be within [${formatUsdChips(next.config.minBet)}, ${formatUsdChips(maxAllowed)}]`,
        );
      }

      // Reset per-hand fields
      next.handNumber += 1;
      next.pendingBetChips = betAmount;
      next.dealerCards = [];
      next.dealerHoleRevealed = false;
      next.dealerPeekBeat = 'none';
      next.peekBeatHistory = [];
      next.humanHands = [];
      next.activeSplitIndex = 0;
      next.humanInsuranceBetChips = 0;
      next.humanInsuranceSettled = true;
      next.humanInsuranceNetPayoutChips = 0;
      next.activeTablemateIndex = 0;

      // Deduct human main bet
      next.humanBankrollChips = roundChips(next.humanBankrollChips - betAmount);

      const rng = createGameRng(next.config.seed, next.seedState, 0xb1ac0010, next.handNumber);
      const tablemateBets: number[] = [];

      for (const tm of next.tablemates) {
        tm.hands = [];
        tm.activeHandIndex = 0;
        tm.insuranceBetChips = 0;
        tm.insuranceDeclined = false;
        tm.insuranceSettled = true;
        tm.insuranceNetPayoutChips = 0;
        tm.lastActionLabel = undefined;
        tm.reactionMood = 'neutral';

        const explicitOverride = action.tablemateBets?.[tm.seatId];
        const pendingOverride = tm.pendingBetChips;
        tm.pendingBetChips = undefined;

        const maxTmAllowed = Math.min(next.config.maxBet, Math.floor(tm.bankrollChips));
        let tmBet: number;
        if (explicitOverride !== undefined) {
          if (!Number.isFinite(explicitOverride) || explicitOverride < 0) {
            throw new Error(`Illegal bet ${formatUsdChips(explicitOverride)} for ${tm.seatId}`);
          }
          if (explicitOverride === 0) {
            tmBet = 0;
          } else {
            const floored = Math.floor(explicitOverride);
            if (floored < next.config.minBet || floored > maxTmAllowed) {
              throw new Error(
                `Illegal bet ${formatUsdChips(explicitOverride)} for ${tm.seatId}: must be 0 or within [${formatUsdChips(next.config.minBet)}, ${formatUsdChips(maxTmAllowed)}]`,
              );
            }
            tmBet = floored;
          }
        } else if (maxTmAllowed < next.config.minBet) {
          tmBet = 0;
        } else if (pendingOverride !== undefined) {
          tmBet = Math.max(
            next.config.minBet,
            Math.min(maxTmAllowed, Math.floor(pendingOverride)),
          );
        } else {
          tmBet = chooseDefaultTablemateBet(tm.mascotId, tm.bankrollChips, next.config, rng);
        }
        tm.bankrollChips = roundChips(tm.bankrollChips - tmBet);
        tablemateBets.push(tmBet);
      }

      // Authentic clockwise 2-round casino deal: Human -> Tablemates -> Dealer (Upcard, then Hole Card)
      const humanCards: Card[] = [];
      const tmCardPairs: Card[][] = next.tablemates.map(() => []);

      for (let round = 0; round < 2; round += 1) {
        humanCards.push(drawCardFromShoe(next));
        for (let i = 0; i < next.tablemates.length; i += 1) {
          if (tablemateBets[i] > 0) {
            tmCardPairs[i].push(drawCardFromShoe(next));
          }
        }
        next.dealerCards.push(drawCardFromShoe(next));
      }

      next.humanHands = [makeInternalHand(0, betAmount, humanCards, false, false)];
      for (let i = 0; i < next.tablemates.length; i += 1) {
        if (tablemateBets[i] > 0) {
          next.tablemates[i].hands = [
            makeInternalHand(0, tablemateBets[i], tmCardPairs[i], false, false),
          ];
        }
      }

      next.seedState = advanceSeedState(next.seedState, next.config.seed, (next.handNumber ^ 0xb1ac0020) >>> 0);

      const upcard = next.dealerCards[0];
      pushHistory(next, {
        actorId: 'dealer',
        actorName: 'Dealer',
        kind: 'deal',
        card: upcard,
        amountChips: betAmount,
        message: `Hand #${next.handNumber} dealt — Dealer shows ${formatCardShort(upcard)}.`,
      });

      // Dealer Peek Flow:
      // 1. Dealer Upcard is Ace -> Insurance / Even Money Offer (if ANY seat can respond) or observable dealer_peek
      if (upcard.rank === 14) {
        next.dealerPeekBeat = 'peeking_ace';
        next.peekBeatHistory.push('peeking_ace');
        pushHistory(next, {
          actorId: 'dealer',
          actorName: 'Dealer',
          kind: 'dealer_peek',
          peekBeat: 'peeking_ace',
          card: upcard,
          message: 'Dealer shows Ace — Insurance pays 2:1.',
        });

        const humanOpt = computeSeatInsuranceOptions(
          next.config,
          next.humanHands[0],
          next.humanBankrollChips,
          false,
        );
        const humanCanRespond = humanOpt.canTakeEvenMoney || humanOpt.canTakeInsurance;
        const firstEligibleTmId = findNextEligibleInsuranceTablemate(next);

        if (humanCanRespond || firstEligibleTmId !== null) {
          next.phase = 'insurance_offer';
          next.activeActorId = humanCanRespond ? 'human' : firstEligibleTmId;
          if (humanOpt.canTakeEvenMoney) {
            next.headline = 'Even Money Offered';
            next.detail = `Dealer shows ${formatCardShort(upcard)} — take 1:1 Even Money or risk push`;
          } else if (humanOpt.canTakeInsurance) {
            next.headline = 'Insurance Open';
            next.detail = `Dealer shows ${formatCardShort(upcard)} — Insurance costs ${formatUsdChips(humanOpt.insuranceCostChips)} (pays 2:1)`;
          } else {
            next.headline = 'Tablemate Insurance';
            next.detail = `Dealer shows ${formatCardShort(upcard)} — Insurance open`;
          }
          refreshTablemateMoods(next);
          return next;
        }

        // Neither Human nor any tablemate can take Insurance or Even Money -> enter observable dealer_peek beat!
        next.phase = 'dealer_peek';
        next.activeActorId = null;
        next.headline = 'Dealer Peeking';
        next.detail = `Dealer peeks under ${formatCardShort(upcard)} for Blackjack`;
        refreshTablemateMoods(next);
        return next;
      }

      // 2. Dealer Upcard is 10-Value (10/J/Q/K) -> Enter observable dealer_peek beat (no insurance offered)
      if (isTenValueRank(upcard.rank)) {
        next.dealerPeekBeat = 'peeking_ten';
        next.peekBeatHistory.push('peeking_ten');
        next.phase = 'dealer_peek';
        next.activeActorId = null;
        next.headline = 'Dealer Peeking';
        next.detail = `Dealer peeks under ${formatCardShort(upcard)} for Blackjack`;
        pushHistory(next, {
          actorId: 'dealer',
          actorName: 'Dealer',
          kind: 'dealer_peek',
          peekBeat: 'peeking_ten',
          card: upcard,
          message: `Dealer peeks under ${formatCardShort(upcard)}.`,
        });
        refreshTablemateMoods(next);
        return next;
      }

      // 3. Dealer Upcard is 2..9 -> No Peek needed; mark any Natural Blackjacks immediately
      next.dealerPeekBeat = 'none';
      markNaturalBlackjacksAfterSafePeek(next);
      advanceTurnPointer(next);
      return next;
    }

    case 'RESOLVE_DEALER_PEEK': {
      if (next.phase === 'dealer_peek') {
        completeDealerPeek(next);
        return next;
      }
      if (next.phase === 'insurance_offer') {
        const humanLegal = computeSeatLegalActions(next, 'human');
        if (humanLegal.canTakeInsurance || humanLegal.canTakeEvenMoney) {
          throw new Error(
            'Illegal RESOLVE_DEALER_PEEK during phase "insurance_offer": human insurance offer is still open',
          );
        }
        const pendingTm = findNextEligibleInsuranceTablemate(next);
        if (pendingTm !== null) {
          throw new Error(
            `Illegal RESOLVE_DEALER_PEEK during phase "insurance_offer": tablemate ${pendingTm} insurance offer is still open`,
          );
        }
        completeDealerPeek(next);
        return next;
      }
      throw new Error(`Illegal RESOLVE_DEALER_PEEK during phase "${next.phase}"`);
    }

    case 'TAKE_INSURANCE': {
      if (next.phase !== 'insurance_offer') {
        throw new Error(`Illegal TAKE_INSURANCE during phase "${next.phase}"`);
      }
      const actorId = action.actorId ?? 'human';
      const legal = computeSeatLegalActions(next, actorId);
      if (!legal.canTakeInsurance) {
        throw new Error(`Illegal TAKE_INSURANCE for ${actorId}`);
      }
      const cost = legal.insuranceCostChips;

      if (actorId === 'human') {
        next.humanBankrollChips = roundChips(next.humanBankrollChips - cost);
        next.humanInsuranceBetChips = cost;
        next.humanInsuranceSettled = false;
        pushHistory(next, {
          actorId: 'human',
          actorName: next.humanName,
          kind: 'insurance',
          amountChips: cost,
          message: `${next.humanName} placed ${formatUsdChips(cost)} Insurance.`,
        });
        completeDealerPeek(next);
        return next;
      }

      const tm = next.tablemates.find((t) => t.seatId === actorId);
      if (!tm) throw new Error(`Unknown seat for TAKE_INSURANCE: ${actorId}`);
      tm.bankrollChips = roundChips(tm.bankrollChips - cost);
      tm.insuranceBetChips = cost;
      tm.insuranceSettled = false;
      tm.lastActionLabel = 'Insurance';
      pushHistory(next, {
        actorId: tm.seatId,
        actorName: tm.name,
        kind: 'insurance',
        amountChips: cost,
        message: `${tm.name} placed ${formatUsdChips(cost)} Insurance.`,
      });
      syncInsuranceOfferAfterTablemateAction(next);
      return next;
    }

    case 'DECLINE_INSURANCE': {
      if (next.phase !== 'insurance_offer') {
        throw new Error(`Illegal DECLINE_INSURANCE during phase "${next.phase}"`);
      }
      const actorId = action.actorId ?? 'human';
      if (actorId === 'human') {
        const humanLegal = computeSeatLegalActions(next, 'human');
        if (humanLegal.canTakeInsurance || humanLegal.canTakeEvenMoney) {
          pushHistory(next, {
            actorId: 'human',
            actorName: next.humanName,
            kind: 'insurance',
            amountChips: 0,
            message: `${next.humanName} declined Insurance.`,
          });
          completeDealerPeek(next);
          return next;
        }
        const pendingTm = findNextEligibleInsuranceTablemate(next);
        if (pendingTm !== null) {
          throw new Error(
            `Illegal DECLINE_INSURANCE for human while tablemate ${pendingTm} insurance offer is still open`,
          );
        }
        completeDealerPeek(next);
        return next;
      }
      const tm = next.tablemates.find((t) => t.seatId === actorId);
      if (!tm) throw new Error(`Unknown seat for DECLINE_INSURANCE: ${actorId}`);
      const tmLegal = computeSeatLegalActions(next, actorId);
      if (!tmLegal.canTakeInsurance && !tmLegal.canTakeEvenMoney) {
        throw new Error(`Illegal DECLINE_INSURANCE for ${actorId}`);
      }
      tm.insuranceDeclined = true;
      tm.lastActionLabel = 'No Insurance';
      pushHistory(next, {
        actorId: tm.seatId,
        actorName: tm.name,
        kind: 'insurance',
        amountChips: 0,
        message: `${tm.name} declined Insurance.`,
      });
      syncInsuranceOfferAfterTablemateAction(next);
      return next;
    }

    case 'TAKE_EVEN_MONEY': {
      if (next.phase !== 'insurance_offer') {
        throw new Error(`Illegal TAKE_EVEN_MONEY during phase "${next.phase}"`);
      }
      const actorId = action.actorId ?? 'human';
      const legal = computeSeatLegalActions(next, actorId);
      if (!legal.canTakeEvenMoney) {
        throw new Error(
          `Illegal TAKE_EVEN_MONEY for ${actorId}: requires Natural Blackjack on a 3:2 table`,
        );
      }

      if (actorId === 'human') {
        const hand = next.humanHands[0];
        const bet = roundChips(hand.betChips);
        next.humanBankrollChips = roundChips(next.humanBankrollChips + bet * 2);
        next.houseNetChips = roundChips(next.houseNetChips - bet);
        hand.status = 'resolved';
        hand.outcome = 'win';
        hand.netPayoutChips = bet;
        hand.settled = true;
        hand.evenMoneyTaken = true;
        pushHistory(next, {
          actorId: 'human',
          actorName: next.humanName,
          kind: 'even_money',
          amountChips: bet,
          message: `${next.humanName} took Even Money (+${formatUsdChips(bet)}, 1:1).`,
        });
        completeDealerPeek(next);
        return next;
      }

      const tm = next.tablemates.find((t) => t.seatId === actorId);
      if (!tm || !tm.hands[0]) throw new Error(`Unknown seat for TAKE_EVEN_MONEY: ${actorId}`);
      const hand = tm.hands[0];
      const bet = roundChips(hand.betChips);
      tm.bankrollChips = roundChips(tm.bankrollChips + bet * 2);
      next.houseNetChips = roundChips(next.houseNetChips - bet);
      hand.status = 'resolved';
      hand.outcome = 'win';
      hand.netPayoutChips = bet;
      hand.settled = true;
      hand.evenMoneyTaken = true;
      tm.lastActionLabel = 'Even Money';
      pushHistory(next, {
        actorId: tm.seatId,
        actorName: tm.name,
        kind: 'even_money',
        amountChips: bet,
        message: `${tm.name} took Even Money (+${formatUsdChips(bet)}, 1:1).`,
      });
      syncInsuranceOfferAfterTablemateAction(next);
      return next;
    }

    case 'HIT': {
      const actorId = action.actorId ?? 'human';
      const legal = computeSeatLegalActions(next, actorId);
      if (!legal.canHit) {
        throw new Error(`Illegal HIT for ${actorId} during phase "${next.phase}"`);
      }
      const seat = getActiveSeatMut(next, actorId);
      const hand = seat.hands[seat.getActiveHandIndex()];
      const drawn = drawCardFromShoe(next);
      hand.cards.push(drawn);
      const ev = syncHandEvaluation(hand);

      if (ev.isBust) {
        settleBustedHandImmediately(next, hand);
        seat.setLastActionLabel(`Bust ${ev.total}`);
      } else if (ev.total === 21) {
        hand.status = 'stood';
        seat.setLastActionLabel('Hit to 21');
      } else {
        seat.setLastActionLabel(`Hit (${ev.isSoft ? 'Soft ' : ''}${ev.total})`);
      }

      pushHistory(next, {
        actorId,
        actorName: seat.name,
        kind: 'hit',
        card: drawn,
        message: ev.isBust
          ? `${seat.name} drew ${formatCardShort(drawn)} and busted (${ev.total}).`
          : `${seat.name} drew ${formatCardShort(drawn)} for ${ev.isSoft ? 'Soft ' : ''}${ev.total}.`,
      });

      advanceTurnPointer(next);
      return next;
    }

    case 'STAND': {
      const actorId = action.actorId ?? 'human';
      const legal = computeSeatLegalActions(next, actorId);
      if (!legal.canStand) {
        throw new Error(`Illegal STAND for ${actorId} during phase "${next.phase}"`);
      }
      const seat = getActiveSeatMut(next, actorId);
      const hand = seat.hands[seat.getActiveHandIndex()];
      hand.status = 'stood';
      seat.setLastActionLabel(`Stand ${hand.isSoft ? 'Soft ' : ''}${hand.total}`);

      pushHistory(next, {
        actorId,
        actorName: seat.name,
        kind: 'stand',
        message: `${seat.name} stood on ${hand.isSoft ? 'Soft ' : ''}${hand.total}.`,
      });

      advanceTurnPointer(next);
      return next;
    }

    case 'DOUBLE': {
      const actorId = action.actorId ?? 'human';
      const legal = computeSeatLegalActions(next, actorId);
      if (!legal.canDouble) {
        throw new Error(`Illegal DOUBLE for ${actorId} during phase "${next.phase}"`);
      }
      const seat = getActiveSeatMut(next, actorId);
      const hand = seat.hands[seat.getActiveHandIndex()];
      const extraBet = roundChips(hand.betChips);
      seat.setBankroll(seat.getBankroll() - extraBet);
      hand.betChips = roundChips(hand.betChips + extraBet);

      const drawn = drawCardFromShoe(next);
      hand.cards.push(drawn);
      hand.doubleDownCardId = drawn.id;
      const ev = syncHandEvaluation(hand);

      if (ev.isBust) {
        settleBustedHandImmediately(next, hand);
        seat.setLastActionLabel(`Double Bust ${ev.total}`);
      } else {
        hand.status = 'doubled';
        seat.setLastActionLabel(`Double ${ev.isSoft ? 'Soft ' : ''}${ev.total}`);
      }

      pushHistory(next, {
        actorId,
        actorName: seat.name,
        kind: 'double',
        card: drawn,
        amountChips: extraBet,
        message: ev.isBust
          ? `${seat.name} doubled (+${formatUsdChips(extraBet)}), drew ${formatCardShort(drawn)}, and busted (${ev.total}).`
          : `${seat.name} doubled (+${formatUsdChips(extraBet)}) and drew ${formatCardShort(drawn)} for ${ev.total}.`,
      });

      advanceTurnPointer(next);
      return next;
    }

    case 'SPLIT': {
      const actorId = action.actorId ?? 'human';
      const legal = computeSeatLegalActions(next, actorId);
      if (!legal.canSplit) {
        throw new Error(`Illegal SPLIT for ${actorId} during phase "${next.phase}"`);
      }
      const seat = getActiveSeatMut(next, actorId);
      const idx = seat.getActiveHandIndex();
      const hand = seat.hands[idx];
      const bet = roundChips(hand.betChips);
      const isSplittingAces = hand.cards[0].rank === 14 && hand.cards[1].rank === 14;

      seat.setBankroll(seat.getBankroll() - bet);

      const cardA = hand.cards[0];
      const cardB = hand.cards[1];
      const drawA = drawCardFromShoe(next);
      const drawB = drawCardFromShoe(next);

      const handA = makeInternalHand(idx, bet, [cardA, drawA], true, isSplittingAces);
      const handB = makeInternalHand(
        toSplitIndex(idx + 1),
        bet,
        [cardB, drawB],
        true,
        isSplittingAces,
      );

      // Replace active hand with [handA, handB] and re-index all hands 0..3
      seat.hands.splice(idx, 1, handA, handB);
      reindexHands(seat.hands);

      // Apply Split Aces & Split-21 casino auto-stand rules cleanly
      for (const splitHand of [handA, handB]) {
        if (isSplittingAces) {
          const canResplitThisAce =
            next.config.resplitAces &&
            splitHand.cards[1].rank === 14 &&
            seat.hands.length < next.config.maxSplitHands &&
            seat.getBankroll() >= splitHand.betChips &&
            hasDrawableCard(next, 2);
          splitHand.status = canResplitThisAce ? 'active' : 'stood';
        } else if (splitHand.total === 21) {
          // Split 21 is NEVER Natural Blackjack (pays 1:1) and auto-stands cleanly
          splitHand.status = 'stood';
        }
      }

      const splitPairLabel =
        cardA.rank === cardB.rank
          ? getRankPluralLabel(cardA.rank)
          : `${getRankShortLabel(cardA.rank)} & ${getRankShortLabel(cardB.rank)}`;
      seat.setLastActionLabel(`Split ${splitPairLabel}`);

      pushHistory(next, {
        actorId,
        actorName: seat.name,
        kind: 'split',
        amountChips: bet,
        message: `${seat.name} split ${formatCardShort(cardA)} & ${formatCardShort(cardB)} into ${seat.hands.length} hands.`,
      });

      advanceTurnPointer(next);
      return next;
    }

    case 'SURRENDER': {
      const actorId = action.actorId ?? 'human';
      const legal = computeSeatLegalActions(next, actorId);
      if (!legal.canSurrender) {
        throw new Error(`Illegal SURRENDER for ${actorId} during phase "${next.phase}"`);
      }
      const seat = getActiveSeatMut(next, actorId);
      const hand = seat.hands[seat.getActiveHandIndex()];
      const bet = roundChips(hand.betChips);
      const refund = roundChips(bet / 2);
      const lost = roundChips(bet - refund);

      seat.setBankroll(seat.getBankroll() + refund);
      next.houseNetChips = roundChips(next.houseNetChips + lost);
      hand.status = 'surrendered';
      hand.outcome = 'surrender';
      hand.netPayoutChips = -lost;
      hand.settled = true;
      seat.setLastActionLabel('Surrender');

      pushHistory(next, {
        actorId,
        actorName: seat.name,
        kind: 'surrender',
        amountChips: refund,
        message: `${seat.name} surrendered and recovered ${formatUsdChips(refund)}.`,
      });

      advanceTurnPointer(next);
      return next;
    }

    case 'START_NEXT_HAND': {
      if (next.phase !== 'hand_over') {
        throw new Error(`Illegal START_NEXT_HAND during phase "${next.phase}"`);
      }

      // Sweep all live table cards cleanly into the discard tray
      for (const c of next.dealerCards) next.discardTray.push(c);
      for (const h of next.humanHands) {
        for (const c of h.cards) next.discardTray.push(c);
      }
      for (const tm of next.tablemates) {
        for (const h of tm.hands) {
          for (const c of h.cards) next.discardTray.push(c);
        }
        tm.hands = [];
        tm.activeHandIndex = 0;
        tm.insuranceBetChips = 0;
        tm.insuranceDeclined = false;
        tm.insuranceSettled = true;
        tm.insuranceNetPayoutChips = 0;
        tm.lastActionLabel = undefined;
        tm.reactionMood = 'neutral';
      }

      next.dealerCards = [];
      next.dealerHoleRevealed = false;
      next.dealerPeekBeat = 'none';
      next.peekBeatHistory = [];
      next.humanHands = [];
      next.activeSplitIndex = 0;
      next.humanInsuranceBetChips = 0;
      next.humanInsuranceSettled = true;
      next.humanInsuranceNetPayoutChips = 0;
      next.activeTablemateIndex = 0;

      // Reshuffle fresh multi-deck shoe ONLY between hands once cut card was reached
      // or remaining shoe cannot comfortably support a full multi-seat hand without mid-hand recycling
      const seatCount = 1 + next.tablemates.length;
      const minCardsForNextDeal = Math.min(
        next.totalShoeCards - 1,
        Math.max(10, seatCount * 5 + 6),
      );
      if (
        next.shuffleRequiredAfterHand ||
        next.cutCardReached ||
        next.shoe.length < minCardsForNextDeal
      ) {
        const combined = [...next.shoe, ...next.discardTray];
        const rng = createGameRng(
          next.config.seed,
          next.seedState,
          0xb1ac0099,
          next.shoeNumber + 1,
        );
        next.shoe = physicalShuffleDeck(combined, rng, { rifflePasses: 7 });
        next.discardTray = [];
        next.totalShoeCards = next.shoe.length;
        next.cutCardDepthCards = sampleCutCardDepth(next.totalShoeCards, next.config, rng);
        next.cutCardReached = false;
        next.shuffleRequiredAfterHand = false;
        next.shoeNumber += 1;
        next.seedState = advanceSeedState(
          next.seedState,
          next.config.seed,
          (next.shoeNumber ^ 0xb1ac00aa) >>> 0,
        );
        pushHistory(next, {
          actorId: 'dealer',
          actorName: 'Dealer',
          kind: 'shoe_shuffle',
          message: `Shuffled fresh Shoe #${next.shoeNumber} (${next.totalShoeCards} cards, cut card at ${next.cutCardDepthCards} remaining).`,
        });
      }

      // Clamp pendingBetChips cleanly to whole integer chips (0 if broke so no phantom chips render)
      const maxWholeBet = Math.min(next.config.maxBet, Math.floor(next.humanBankrollChips));
      if (maxWholeBet >= next.config.minBet) {
        const rawPending = Math.floor(next.pendingBetChips);
        const basePending =
          rawPending >= next.config.minBet ? rawPending : next.config.defaultBet;
        next.pendingBetChips = Math.max(
          next.config.minBet,
          Math.min(maxWholeBet, basePending),
        );
      } else {
        next.pendingBetChips = 0;
      }

      next.phase = 'betting';
      next.activeActorId = 'human';
      next.headline = 'Place Your Bet';
      next.detail = `Shoe #${next.shoeNumber} • ${next.shoe.length} cards remaining`;
      return next;
    }
  }
}

// ============================================================================
// Zero-Peeking Public View, Scene Visual Bridge & Broadcast Snapshot Adapter
// ============================================================================

function buildShoeTelemetry(state: BlackjackState): BlackjackShoeTelemetry {
  const totalCards = state.totalShoeCards;
  const remainingCards = state.shoe.length;
  const penetrationPct = round2(((totalCards - remainingCards) / Math.max(1, totalCards)) * 100);
  const dealerPeekingHoleCard =
    state.dealerPeekBeat === 'peeking_ace' || state.dealerPeekBeat === 'peeking_ten';

  return {
    totalCards,
    remainingCards,
    cutCardDepthCards: state.cutCardDepthCards,
    dealerPeekingHoleCard,
    shoeNumber: state.shoeNumber,
    deckCount: state.config.deckCount,
    discardTrayCount: state.discardTray.length,
    penetrationPct,
    cutCardReached: state.cutCardReached || state.shuffleRequiredAfterHand,
    shuffleRequiredAfterHand: state.shuffleRequiredAfterHand,
  };
}

/**
 * Strips ALL hidden dealer hole card, remaining shoe order, and discard tray internals
 * before exposing game state to AI tablemates.
 */
export function toBlackjackCpuPublicView(
  state: BlackjackState,
  seatId: string,
): BlackjackCpuPublicView {
  const tm = state.tablemates.find((t) => t.seatId === seatId);
  if (!tm) {
    throw new Error(`Tablemate seat "${seatId}" not found in BlackjackState`);
  }

  const myHands = tm.hands.map(toPublicHandTelemetry);
  const activeHand = myHands[tm.activeHandIndex] ?? null;
  const dealerUpcard = state.dealerCards[0] ? cloneCard(state.dealerCards[0]) : null;

  const tableSeats: BlackjackCpuPublicSeatSummary[] = [
    {
      seatId: 'human',
      name: state.humanName,
      isHuman: true,
      compass: 'south',
      bankrollChips: state.humanBankrollChips,
      hands: state.humanHands.map(toPublicHandTelemetry),
    },
    ...state.tablemates.map((seat) => ({
      seatId: seat.seatId,
      name: seat.name,
      mascotId: seat.mascotId,
      isHuman: false,
      compass: seat.compass,
      bankrollChips: seat.bankrollChips,
      hands: seat.hands.map(toPublicHandTelemetry),
    })),
  ];

  let visibleFaceUpCardsCount = state.dealerHoleRevealed
    ? state.dealerCards.length
    : dealerUpcard
      ? 1
      : 0;
  for (const s of tableSeats) {
    for (const h of s.hands) {
      visibleFaceUpCardsCount += h.cards.length;
    }
  }

  return {
    handNumber: state.handNumber,
    phase: state.phase,
    ruleSet: state.config.ruleSet,
    payoutRatio: state.config.payoutRatio,
    allowDoubleAfterSplit: state.config.allowDoubleAfterSplit,
    allowLateSurrender: state.config.allowLateSurrender,
    maxSplitHands: state.config.maxSplitHands,
    resplitAces: state.config.resplitAces,
    difficulty: state.config.difficulty,
    pacePreset: state.config.pacePreset,
    seatId: tm.seatId,
    mascotId: tm.mascotId,
    myName: tm.name,
    myBankrollChips: tm.bankrollChips,
    myHands,
    activeHandIndex: tm.activeHandIndex,
    activeHand,
    legalActions: computeSeatLegalActions(state, tm.seatId),
    dealerUpcard,
    shoe: buildShoeTelemetry(state),
    tableSeats,
    visibleFaceUpCardsCount,
    minBet: state.config.minBet,
    maxBet: state.config.maxBet,
  };
}

/**
 * Produces the 1:1 `PokerBlackjackSceneVisualBridge` payload consumed by `PokerBlackjackPropsRig`.
 */
export function toBlackjackSceneVisual(
  state: BlackjackState,
): PokerBlackjackSceneVisualBridge {
  const shoeTelemetry = buildShoeTelemetry(state);
  const blackjackShoe: BlackjackShoeSceneState = {
    totalCards: shoeTelemetry.totalCards,
    remainingCards: shoeTelemetry.remainingCards,
    cutCardDepthCards: shoeTelemetry.cutCardDepthCards,
    dealerPeekingHoleCard: shoeTelemetry.dealerPeekingHoleCard,
    shoeNumber: state.shoeNumber,
  };

  const seatStackChips: Partial<Record<SeatCompass6Max, number>> = {
    south: state.humanBankrollChips,
  };
  const seatBetChips: Partial<Record<SeatCompass6Max, number>> = {};

  if (state.phase === 'betting' && state.pendingBetChips > 0) {
    seatBetChips.south = state.pendingBetChips;
  }

  for (const tm of state.tablemates) {
    seatStackChips[tm.compass] = tm.bankrollChips;
    const tmBet =
      state.phase === 'betting'
        ? roundChips(tm.pendingBetChips ?? 0)
        : roundChips(
            tm.hands.reduce((acc, h) => acc + (h.settled ? 0 : h.betChips), 0),
          );
    if (tmBet > 0) {
      seatBetChips[tm.compass] = tmBet;
    }
  }

  const blackjackDealerCards = state.dealerCards.map((card, idx) => {
    const faceUp = idx === 0 || state.dealerHoleRevealed;
    return {
      card: faceUp ? cloneCard(card) : cloneCard(MASKED_DEALER_HOLE_CARD),
      faceUp,
    };
  });

  const blackjackSplitHands: BlackjackSplitHandSceneState[] = state.humanHands.map((h) => ({
    handIndex: h.handIndex,
    betChips: h.settled ? 0 : h.betChips,
    cards: h.cards.map(cloneCard),
    ...(h.doubleDownCardId !== undefined ? { doubleDownCardId: h.doubleDownCardId } : {}),
    isActive:
      state.phase === 'player_turn' &&
      state.activeActorId === 'human' &&
      h.handIndex === state.activeSplitIndex &&
      h.status === 'active',
  }));

  const blackjackTablemateHands = state.tablemates.map((tm) => {
    const safeCompass: 'west' | 'east' | 'west_near' | 'east_near' | 'west_far' | 'east_far' =
      tm.compass === 'east_near' || tm.compass === 'east_far' || tm.compass === 'west_near' || tm.compass === 'west_far'
        ? tm.compass
        : 'west_near';
    const activeHand = tm.hands[tm.activeHandIndex] ?? tm.hands[0];
    const flatFaceUpCards = tm.hands.flatMap((h) =>
      h.cards.map((c) => ({ ...cloneCard(c), faceUp: true })),
    );
    const totalLabel = activeHand
      ? activeHand.isNaturalBlackjack
        ? 'BJ 21'
        : activeHand.total > 21
          ? `BUST (${activeHand.total})`
          : activeHand.isSoft
            ? `Soft ${activeHand.total}`
            : `${activeHand.total}`
      : undefined;
    return {
      seatId: tm.seatId,
      name: tm.name,
      mascotId: tm.mascotId,
      compass: safeCompass,
      cards: flatFaceUpCards,
      ...(totalLabel ? { totalLabel } : {}),
      ...(activeHand?.status ? { status: activeHand.status } : {}),
      betChips: roundChips(
        tm.hands.reduce((acc, h) => acc + (h.settled ? 0 : h.betChips), 0),
      ),
      bankrollChips: tm.bankrollChips,
      isActive:
        (state.phase === 'tablemate_turn' || state.phase === 'insurance_offer') &&
        state.activeActorId === tm.seatId,
      hands: tm.hands.map((h) => ({
        handIndex: h.handIndex,
        cards: h.cards.map(cloneCard),
        betChips: h.settled ? 0 : h.betChips,
        total: h.total,
        isSoft: h.isSoft,
        status: h.status,
        isActive:
          state.phase === 'tablemate_turn' &&
          state.activeActorId === tm.seatId &&
          h.handIndex === tm.activeHandIndex &&
          h.status === 'active',
        ...(h.doubleDownCardId !== undefined ? { doubleDownCardId: h.doubleDownCardId } : {}),
      })),
    };
  });

  const blackjackInsuranceActive =
    state.phase === 'insurance_offer' && state.activeActorId !== null;

  return {
    mode: 'blackjack',
    dealerSeat: 'north',
    seatBetChips,
    seatStackChips,
    blackjackShoe,
    blackjackDealerCards,
    dealerHandPose: 'table_rest',
    blackjackSplitHands,
    blackjackTablemateHands,
    blackjackInsuranceActive,
  };
}

/**
 * Produces the canonical 1:1 `BlackjackBroadcastSnapshot` consumed by the TV broadcast HUD & scene.
 */
export function toBlackjackBroadcastSnapshot(
  state: BlackjackState,
): BlackjackBroadcastSnapshot {
  const shoe = buildShoeTelemetry(state);
  const dealerUpcard = state.dealerCards[0] ? cloneCard(state.dealerCards[0]) : null;
  const dealerEval =
    state.dealerHoleRevealed && state.dealerCards.length > 0
      ? evaluateBlackjackHand(state.dealerCards, false)
      : null;

  let dealerBustOdds: BlackjackDealerBustResult | null = dealerUpcard
    ? getBlackjackDealerBustPct(dealerUpcard.rank, state.config.ruleSet, {
        remainingCards: shoe.remainingCards,
        totalCards: shoe.totalCards,
        cutCardDepthCards: shoe.cutCardDepthCards,
      })
    : null;
  if (dealerBustOdds && (state.shuffleRequiredAfterHand || state.cutCardReached)) {
    dealerBustOdds = {
      ...dealerBustOdds,
      cardsUntilCutCard: 0,
      isNearShuffle: true,
    };
  }

  const tablemates: BlackjackTablemateSeatTelemetry[] = state.tablemates.map((tm) => ({
    seatId: tm.seatId,
    name: tm.name,
    mascotId: tm.mascotId,
    compass: tm.compass,
    bankrollChips: tm.bankrollChips,
    hands: tm.hands.map(toPublicHandTelemetry),
    ...(tm.lastActionLabel !== undefined ? { lastActionLabel: tm.lastActionLabel } : {}),
    reactionMood: tm.reactionMood,
  }));

  return {
    handNumber: state.handNumber,
    ruleSet: state.config.ruleSet,
    payoutRatio: state.config.payoutRatio,
    dealerPeekBeat: state.dealerPeekBeat,
    dealerUpcard,
    dealerHoleRevealed: state.dealerHoleRevealed,
    dealerTotal: dealerEval ? dealerEval.total : null,
    dealerIsSoft: dealerEval ? dealerEval.isSoft : false,
    activeSplitIndex: state.activeSplitIndex,
    humanBankrollChips: state.humanBankrollChips,
    humanHands: state.humanHands.map(toPublicHandTelemetry),
    tablemates,
    shoe,
    dealerBustOdds,
    legalActions: computeSeatLegalActions(state, 'human'),
    insuranceBetChips: state.humanInsuranceBetChips,
    headline: state.headline,
    detail: state.detail,
    sceneVisual: toBlackjackSceneVisual(state),
  };
}
