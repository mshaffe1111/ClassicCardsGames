import {
  conjugateSubject,
  getMascotDef,
  getRankShortLabel,
  getSuitSymbol,
} from '../../core/catalog';
import type {
  Card,
  DifficultyTier,
  MascotId,
  Rank,
  SeatCompass6Max,
  Suit,
} from '../../core/types';
import type {
  BroadcastPacePreset,
  HumanTimingDecisionSpec,
  PokerHandCategory,
  PokerPotOddsAndOutsResult,
} from '../BroadcastTelemetryContract';
import {
  clampMobileBanterText,
  clampTurningPointHeadline,
  clampTurningPointSubline,
  computePokerAllInEquity,
  computePokerPotOddsAndOuts,
  evaluatePokerHand,
  fitBroadcastText,
  getBestPokerFiveCardIds,
} from '../BroadcastTelemetryEngine';
import {
  advanceSeedState,
  createGameRng,
  dealRoundRobinClockwise,
  physicalShuffleDeck,
} from '../cardPhysicsRng';
import {
  resolveSeatCompass6Max,
  snapChipBetAmount,
  type PokerActionBeatKind,
  type PokerAllInRunoutTelemetry,
  type PokerBlackjackSceneVisualBridge,
  type PokerBluffConfession,
  type PokerBluffConfessionKind,
  type PokerBroadcastBeat,
  type PokerBroadcastSnapshot,
  type PokerHeroGestureContract,
  type PokerPostHandXRaySummary,
  type PokerShowdownSeatRanking,
  type PokerSidePotSpec,
  type PokerStreet,
  type PokerXRayCurvePoint,
} from '../PokerBlackjackContract';

// ============================================================================
// Constants & Default Cast
// ============================================================================

const STANDARD_SUITS: readonly Suit[] = ['spades', 'hearts', 'diamonds', 'clubs'];
const STANDARD_RANKS: readonly Rank[] = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];

function fmtUsd(val: number): string {
  const clean = Math.max(0, Math.round(Number.isFinite(val) ? val : 0));
  return `$${clean.toLocaleString('en-US')}`;
}

export const DEFAULT_POKER_OPPONENTS: readonly MascotId[] = [
  'barnaby',
  'vesper',
  'bramwell',
  'rocco',
  'aldous',
  'mochi',
  'pip',
  'clover',
  'peacock',
  'chameleon',
];

// ============================================================================
// Core Types & Actions
// ============================================================================

export type PokerPlayerCount = 2 | 3 | 4 | 5 | 6;
export type PokerPhase = 'betting' | 'all_in_runout' | 'hand_over' | 'match_over';

export interface PokerHoldemConfig {
  playerCount: PokerPlayerCount;
  opponents?: MascotId[];
  difficulty?: DifficultyTier;
  smallBlind?: number;
  bigBlind?: number;
  ante?: number;
  startingStack?: number;
  /** Optional per-seat starting stacks (length === playerCount) for custom table setups & tests. */
  startingStacks?: readonly number[];
  /** Optional explicit initial Dealer Button seat index (0..playerCount-1). */
  initialDealerSeatIndex?: number;
  pacePreset?: BroadcastPacePreset;
  /** If true, automatically runs out remaining streets when all-in runout locks; default false for step-by-step TV broadcast. */
  autoRunout?: boolean;
  seed?: number;
  /** Optional 52-card deterministic deck (top = index 51) for exact scenario testing; validated for 52 unique cards. */
  presetDeck?: readonly Card[];
}

export interface ResolvedPokerHoldemConfig {
  playerCount: PokerPlayerCount;
  opponents: MascotId[];
  difficulty: DifficultyTier;
  smallBlind: number;
  bigBlind: number;
  ante: number;
  startingStack: number;
  startingStacks?: number[];
  initialDealerSeatIndex?: number;
  pacePreset: BroadcastPacePreset;
  autoRunout: boolean;
  seed?: number;
}

export type PokerEventKind =
  | 'deal'
  | 'ante'
  | 'small_blind'
  | 'big_blind'
  | 'fold'
  | 'check'
  | 'call'
  | 'bet'
  | 'raise'
  | 'all_in'
  | 'uncalled_refund'
  | 'burn_and_deal'
  | 'all_in_table'
  | 'showdown'
  | 'pot_award'
  | 'hand_end';

export interface PokerSeatActionSummary {
  kind: PokerEventKind;
  street: PokerStreet;
  amountChips?: number;
  /** Stage 7 [BUG-S7-35]: Authentic WSOP total street bet on RAISE / aggressive ALL_IN (e.g. `$300` instead of `$250` delta over BB). */
  raiseToChips?: number;
  actionBeat: PokerActionBeatKind;
}

export interface PokerSeat {
  id: string;
  seatIndex: number;
  compass: SeatCompass6Max;
  name: string;
  isHuman: boolean;
  mascotId?: MascotId;
  stack: number;
  startingHandStack: number;
  holeCards: Card[];
  streetBet: number;
  totalCommitted: number;
  uncalledRefunded: number;
  folded: boolean;
  allIn: boolean;
  eliminated: boolean;
  hasActedThisStreet: boolean;
  /** Street bet level at this seat's last voluntary action this street (`null` until acted; ignores forced blinds/antes). */
  lastActedBet: number | null;
  revealedAtShowdown: boolean;
  lastAction?: PokerSeatActionSummary;
  wonChipsThisHand: number;
  handsWon: number;
}

export interface PokerActionIntentMeta {
  wasBluffIntent?: boolean;
  wasSlowplayIntent?: boolean;
  wasHeroCall?: boolean;
}

export interface PokerHistoryEventMeta extends PokerActionIntentMeta {
  handCategoryAtAction?: PokerHandCategory;
  handScoreAtAction?: number;
  boardScoreAtAction?: number;
  toCallBeforeAction?: number;
  potBeforeAction?: number;
  isAggressive?: boolean;
  isVoluntaryPreflop?: boolean;
}

export interface PokerHistoryEvent {
  seq: number;
  handNumber: number;
  street: PokerStreet;
  actorId: string;
  actorName: string;
  actorCompass?: SeatCompass6Max;
  mascotId?: MascotId;
  kind: PokerEventKind;
  actionBeat?: PokerActionBeatKind;
  amountChips?: number;
  raiseToChips?: number;
  potAfterChips: number;
  cards?: Card[];
  timing?: HumanTimingDecisionSpec;
  meta?: PokerHistoryEventMeta;
  message: string;
}

export interface PokerInternalXRayCheckpoint {
  step: number;
  street: PokerStreet;
  actorId: string;
  actorName: string;
  actionKind: PokerEventKind;
  potChips: number;
  boardCount: number;
  humanEquityPct: number;
  label: string;
}

export interface PokerLegalActions {
  canAct: boolean;
  canFold: boolean;
  canCheck: boolean;
  canCall: boolean;
  toCallChips: number;
  canBet: boolean;
  canRaise: boolean;
  minRaiseToChips: number;
  maxRaiseToChips: number;
  canAllIn: boolean;
  allInTotalChips: number;
}

export type PokerAction =
  | { type: 'FOLD'; actorId: string }
  | { type: 'CHECK'; actorId: string }
  | { type: 'CALL'; actorId: string }
  | { type: 'BET'; actorId: string; amount: number }
  | { type: 'RAISE'; actorId: string; raiseTo: number }
  | { type: 'ALL_IN'; actorId: string }
  | { type: 'ADVANCE_RUNOUT' }
  | { type: 'START_NEXT_HAND' };

export interface ApplyPokerActionOptions {
  timing?: HumanTimingDecisionSpec;
  intent?: PokerActionIntentMeta;
  /** Optional 52-card deterministic deck for START_NEXT_HAND scenario testing. */
  presetDeck?: readonly Card[];
}

export interface PokerActionValidationResult {
  valid: boolean;
  reason?: string;
}

export interface PokerSidePotSeatInput {
  id: string;
  totalCommitted: number;
  folded: boolean;
}

export interface PokerSidePotBuildResult {
  pots: PokerSidePotSpec[];
  uncalledRefund: { seatId: string; amount: number } | null;
  totalPotChips: number;
}

export interface PokerState {
  config: ResolvedPokerHoldemConfig;
  handNumber: number;
  phase: PokerPhase;
  street: PokerStreet;
  seats: PokerSeat[];
  dealerSeatIndex: number;
  smallBlindSeatIndex: number;
  bigBlindSeatIndex: number;
  activeSeatIndex: number | null;
  deck: Card[];
  burned: Card[];
  communityCards: Card[];
  potChips: number;
  settledPotChips: number;
  tableTotalChips: number;
  currentBet: number;
  minRaiseIncrement: number;
  lastFullRaiseBet: number;
  lastFullRaiseSeatId: string | null;
  actedSinceLastFullRaise: string[];
  streetRaiseCount: number;
  sidePots: PokerSidePotSpec[];
  lastBeat: PokerBroadcastBeat | null;
  /** Strictly null while betting is live; populated ONLY when all-in runout is locked & hole cards tabled! */
  allInRunout: PokerAllInRunoutTelemetry | null;
  /** Populated ONLY at hand_over / match_over. */
  postHandXRay: PokerPostHandXRaySummary | null;
  lastRejection: { actorId: string; reason: string; seq: number } | null;
  history: PokerHistoryEvent[];
  xRayCheckpoints: PokerInternalXRayCheckpoint[];
  humanTempoEmaMs: number;
  consecutiveAiActions: number;
  seedState: number;
  headline: string;
  detail: string;
}

// ============================================================================
// Deck, Formatting & Utility Helpers
// ============================================================================

export function createPokerStandardDeck(): Card[] {
  const deck: Card[] = [];
  for (const suit of STANDARD_SUITS) {
    for (const rank of STANDARD_RANKS) {
      deck.push({ id: `${suit}-${rank}`, suit, rank });
    }
  }
  return deck;
}

function formatCardCode(card: Card): string {
  return `${getRankShortLabel(card.rank)}${getSuitSymbol(card.suit)}`;
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function isValidCard(card: Card | undefined | null): card is Card {
  if (!card) return false;
  return (
    STANDARD_SUITS.includes(card.suit) &&
    Number.isInteger(card.rank) &&
    card.rank >= 2 &&
    card.rank <= 14
  );
}

function validatePresetDeck(cards: readonly Card[]): Card[] {
  if (cards.length !== 52) {
    throw new Error(`presetDeck must contain exactly 52 cards (received ${cards.length})`);
  }
  const seen = new Set<string>();
  const out: Card[] = [];
  for (const c of cards) {
    if (!isValidCard(c)) {
      throw new Error(`presetDeck contains invalid card: ${JSON.stringify(c)}`);
    }
    const key = `${c.suit}-${c.rank}`;
    if (seen.has(key)) {
      throw new Error(`presetDeck contains duplicate card: ${key}`);
    }
    seen.add(key);
    out.push({ id: key, suit: c.suit, rank: c.rank });
  }
  return out;
}

/**
 * Maps every Hold'em action + mascot archetype cleanly onto the 7 canonical stop-motion
 * `PokerActionBeatKind` choreography keys.
 */
export function resolvePokerActionBeat(
  kind: PokerEventKind,
  mascotId?: MascotId,
  isAllIn = false,
): PokerActionBeatKind {
  if (isAllIn && kind !== 'fold' && kind !== 'check') {
    return 'all_in_shove';
  }
  switch (kind) {
    case 'deal':
      return 'cup_peek';
    case 'check':
      return 'felt_double_tap_check';
    case 'fold':
      return 'two_card_muck';
    case 'all_in':
      return 'all_in_shove';
    case 'call':
      // Sloppy Berkshire Pig (barnaby / Gus) splashes calls unevenly across the felt!
      return mascotId === 'barnaby' ? 'messy_splash_call' : 'chip_push_bet';
    case 'showdown':
    case 'all_in_table':
      return 'showdown_table';
    case 'bet':
    case 'raise':
    case 'small_blind':
    case 'big_blind':
    case 'ante':
    default:
      return 'chip_push_bet';
  }
}

/**
 * Clockwise offset starting immediately LEFT of the Dealer Button:
 * - Left of Button = 0 (first to receive odd $1 split chip per WSOP/TDA Rule 20!)
 * - Button itself = seatCount - 1 (last to receive odd chip!)
 */
export function clockwiseOffsetLeftOfButton(
  seatIndex: number,
  dealerSeatIndex: number,
  seatCount: number,
): number {
  const n = Math.max(1, seatCount);
  return (((seatIndex - dealerSeatIndex - 1) % n) + n) % n;
}

// ============================================================================
// Pure Conservation Assertions & Side-Pot Builder
// ============================================================================

/**
 * Asserts strict 52-card conservation:
 * `deck + burned + communityCards + sum(seat.holeCards) === 52` unique standard cards.
 */
export function assertPokerCardConservation52(state: PokerState): void {
  const allCards: Card[] = [
    ...state.deck,
    ...state.burned,
    ...state.communityCards,
  ];
  for (const seat of state.seats) {
    for (const c of seat.holeCards) {
      allCards.push(c);
    }
  }
  if (allCards.length !== 52) {
    throw new Error(
      `Poker 52-card conservation violated: expected 52 cards, found ${allCards.length} ` +
        `(deck=${state.deck.length}, burned=${state.burned.length}, board=${state.communityCards.length}, ` +
        `holes=${state.seats.reduce((s, p) => s + p.holeCards.length, 0)})`,
    );
  }
  const seen = new Set<string>();
  for (const c of allCards) {
    if (!isValidCard(c)) {
      throw new Error(`Poker 52-card conservation violated: invalid card ${JSON.stringify(c)}`);
    }
    const key = `${c.suit}-${c.rank}`;
    if (seen.has(key)) {
      throw new Error(`Poker 52-card conservation violated: duplicate card ${key}`);
    }
    seen.add(key);
  }
  if (seen.size !== 52) {
    throw new Error(`Poker 52-card conservation violated: expected 52 unique cards, found ${seen.size}`);
  }
}

/**
 * Asserts strict chip conservation:
 * - All stacks, bets, commitments, and pot are non-negative integers.
 * - `sum(seat.stack) + state.potChips === state.tableTotalChips` at every single instant!
 * - During live hand (`betting` / `all_in_runout`): `sum(seat.totalCommitted) === state.potChips`.
 * - At settlement (`hand_over` / `match_over`): `state.potChips === 0` and `sum(seat.stack) === state.tableTotalChips`.
 */
export function assertPokerChipConservation(state: PokerState): void {
  if (!Number.isInteger(state.potChips) || state.potChips < 0) {
    throw new Error(`Chip conservation violated: invalid potChips=${state.potChips}`);
  }
  if (!Number.isInteger(state.tableTotalChips) || state.tableTotalChips <= 0) {
    throw new Error(`Chip conservation violated: invalid tableTotalChips=${state.tableTotalChips}`);
  }
  let stackSum = 0;
  let committedSum = 0;
  for (const seat of state.seats) {
    if (!Number.isInteger(seat.stack) || seat.stack < 0) {
      throw new Error(`Chip conservation violated: seat ${seat.id} has invalid stack=${seat.stack}`);
    }
    if (!Number.isInteger(seat.streetBet) || seat.streetBet < 0) {
      throw new Error(`Chip conservation violated: seat ${seat.id} has invalid streetBet=${seat.streetBet}`);
    }
    if (!Number.isInteger(seat.totalCommitted) || seat.totalCommitted < 0) {
      throw new Error(
        `Chip conservation violated: seat ${seat.id} has invalid totalCommitted=${seat.totalCommitted}`,
      );
    }
    stackSum += seat.stack;
    committedSum += seat.totalCommitted;
  }

  if (stackSum + state.potChips !== state.tableTotalChips) {
    throw new Error(
      `Chip conservation violated: sum(stacks)=${stackSum} + pot=${state.potChips} ` +
        `(${stackSum + state.potChips}) !== tableTotalChips=${state.tableTotalChips}`,
    );
  }

  if (state.phase === 'betting' || state.phase === 'all_in_runout') {
    if (committedSum !== state.potChips) {
      throw new Error(
        `Chip conservation violated mid-hand: sum(totalCommitted)=${committedSum} !== potChips=${state.potChips}`,
      );
    }
  } else {
    if (state.potChips !== 0) {
      throw new Error(`Chip conservation violated at ${state.phase}: potChips=${state.potChips} should be 0`);
    }
  }
}

/**
 * Pure WSOP/TDA side-pot & uncalled-excess builder.
 *
 * Rules enforced verbatim:
 * 1. Computes uncalled excess: if the sole highest total committer is non-folded and strictly
 *    exceeds the 2nd highest total commitment (across all seats, including folded dead money),
 *    that exact excess `(top1 - top2)` is flagged for immediate refund to `top1` before pot slicing.
 * 2. Slices remaining commitments ascending across unique levels. Folded players' chips stay
 *    in every pot layer they contributed to (dead money), but folded seats are NEVER eligible to win.
 * 3. Adjacent layers sharing the identical `eligibleSeatIds` set are merged cleanly so folded
 *    dead money never manufactures phantom extra side pots.
 */
export function buildPokerSidePots(
  seats: ReadonlyArray<PokerSidePotSeatInput>,
): PokerSidePotBuildResult {
  const normalized = seats
    .map((s) => ({
      id: s.id,
      committed: Math.max(0, Math.floor(Number.isFinite(s.totalCommitted) ? s.totalCommitted : 0)),
      folded: Boolean(s.folded),
    }))
    .filter((s) => s.committed > 0);

  if (normalized.length === 0) {
    return { pots: [], uncalledRefund: null, totalPotChips: 0 };
  }

  // Step 1: Identify uncalled excess (strictly above 2nd highest total hand commitment)
  const sortedDesc = [...normalized].sort((a, b) => b.committed - a.committed);
  let uncalledRefund: { seatId: string; amount: number } | null = null;
  const top1 = sortedDesc[0];
  const top2Amount = sortedDesc.length >= 2 ? sortedDesc[1].committed : 0;

  const effective = normalized.map((s) => ({ ...s }));
  if (!top1.folded && top1.committed > top2Amount) {
    const excess = top1.committed - top2Amount;
    uncalledRefund = { seatId: top1.id, amount: excess };
    const target = effective.find((e) => e.id === top1.id);
    if (target) {
      target.committed = top2Amount;
    }
  }

  const activeContributors = effective.filter((e) => e.committed > 0);
  if (activeContributors.length === 0) {
    return { pots: [], uncalledRefund, totalPotChips: 0 };
  }

  // Step 2: Slice ascending across unique positive commitment levels
  const uniqueLevels = Array.from(new Set(activeContributors.map((e) => e.committed))).sort(
    (a, b) => a - b,
  );

  const rawLayers: Array<{ amount: number; eligibleSeatIds: string[] }> = [];
  let prevLevel = 0;

  for (const level of uniqueLevels) {
    const delta = level - prevLevel;
    if (delta <= 0) continue;
    let contributors = 0;
    const eligible: string[] = [];
    for (const seat of activeContributors) {
      if (seat.committed >= level) {
        contributors += 1;
        if (!seat.folded) {
          eligible.push(seat.id);
        }
      }
    }
    const layerAmount = delta * contributors;
    prevLevel = level;
    if (layerAmount <= 0) continue;

    // Guard against degenerate synthetic inputs where only folded seats exist at top level
    if (eligible.length === 0) {
      if (rawLayers.length > 0) {
        rawLayers[rawLayers.length - 1].amount += layerAmount;
      } else {
        const fallbackActive = seats.filter((s) => !s.folded).map((s) => s.id);
        rawLayers.push({ amount: layerAmount, eligibleSeatIds: fallbackActive });
      }
      continue;
    }

    // Step 3: Merge adjacent layers with identical eligible seat sets
    const prevLayer = rawLayers[rawLayers.length - 1];
    if (
      prevLayer &&
      prevLayer.eligibleSeatIds.length === eligible.length &&
      prevLayer.eligibleSeatIds.every((id, idx) => id === eligible[idx])
    ) {
      prevLayer.amount += layerAmount;
    } else {
      rawLayers.push({ amount: layerAmount, eligibleSeatIds: eligible });
    }
  }

  const pots: PokerSidePotSpec[] = rawLayers.map((layer, idx) => ({
    potIndex: idx,
    label: idx === 0 ? 'Main Pot' : `Side Pot ${idx}`,
    amount: layer.amount,
    eligibleSeatIds: [...layer.eligibleSeatIds],
  }));

  const totalPotChips = pots.reduce((sum, p) => sum + p.amount, 0);
  return { pots, uncalledRefund, totalPotChips };
}

// ============================================================================
// Internal Seating, Betting & Runout Helpers
// ============================================================================

function resolveConfig(config: PokerHoldemConfig): ResolvedPokerHoldemConfig {
  const playerCount = config.playerCount;
  const neededOpponents = playerCount - 1;
  const chosenOpponents: MascotId[] = [];
  const rawOpps = config.opponents ?? [];
  for (let i = 0; i < neededOpponents; i += 1) {
    const candidate = rawOpps[i];
    if (candidate && !chosenOpponents.includes(candidate)) {
      chosenOpponents.push(candidate);
    } else {
      const fallback =
        DEFAULT_POKER_OPPONENTS.find((m) => !chosenOpponents.includes(m)) ??
        DEFAULT_POKER_OPPONENTS[i % DEFAULT_POKER_OPPONENTS.length];
      chosenOpponents.push(fallback);
    }
  }

  const smallBlind = Math.max(
    1,
    Math.floor(Number.isFinite(config.smallBlind) ? config.smallBlind! : 10),
  );
  const bigBlind = Math.max(
    smallBlind,
    Math.floor(Number.isFinite(config.bigBlind) ? config.bigBlind! : smallBlind * 2),
  );
  const ante = Math.max(
    0,
    Math.floor(Number.isFinite(config.ante) ? config.ante! : 0),
  );
  const startingStack = Math.max(
    1,
    Math.floor(Number.isFinite(config.startingStack) ? config.startingStack! : bigBlind * 50),
  );

  let startingStacks: number[] | undefined;
  if (config.startingStacks && config.startingStacks.length === playerCount) {
    startingStacks = config.startingStacks.map((s) =>
      Math.max(0, Math.floor(Number.isFinite(s) ? s : startingStack)),
    );
  }

  return {
    playerCount,
    opponents: chosenOpponents,
    difficulty: config.difficulty ?? 'club',
    smallBlind,
    bigBlind,
    ante,
    startingStack,
    startingStacks,
    initialDealerSeatIndex:
      config.initialDealerSeatIndex !== undefined && Number.isFinite(config.initialDealerSeatIndex)
        ? ((Math.trunc(config.initialDealerSeatIndex) % playerCount) + playerCount) % playerCount
        : undefined,
    pacePreset: config.pacePreset ?? 'broadcast',
    autoRunout: Boolean(config.autoRunout),
    seed: config.seed,
  };
}

function findNextMatchingSeat(
  seats: readonly PokerSeat[],
  fromSeatIndex: number,
  predicate: (seat: PokerSeat) => boolean,
): number | null {
  const n = seats.length;
  for (let offset = 1; offset <= n; offset += 1) {
    const idx = (fromSeatIndex + offset) % n;
    if (predicate(seats[idx])) {
      return idx;
    }
  }
  return null;
}

function findPrevMatchingSeat(
  seats: readonly PokerSeat[],
  fromSeatIndex: number,
  predicate: (seat: PokerSeat) => boolean,
): number | null {
  const n = seats.length;
  for (let offset = 1; offset <= n; offset += 1) {
    const idx = (((fromSeatIndex - offset) % n) + n) % n;
    if (predicate(seats[idx])) {
      return idx;
    }
  }
  return null;
}

function getNonFoldedSeats(state: PokerState): PokerSeat[] {
  return state.seats.filter((s) => !s.eliminated && !s.folded);
}

function getCanActSeats(state: PokerState): PokerSeat[] {
  return state.seats.filter((s) => !s.eliminated && !s.folded && !s.allIn && s.stack > 0);
}

function getEffectiveCapForSoleActor(state: PokerState, soleSeatId: string): number {
  let maxOppStreetBet = 0;
  for (const s of state.seats) {
    if (s.id !== soleSeatId && !s.eliminated && !s.folded && s.streetBet > maxOppStreetBet) {
      maxOppStreetBet = s.streetBet;
    }
  }
  return Math.min(state.currentBet, maxOppStreetBet);
}

function isBettingRoundComplete(state: PokerState): boolean {
  const nonFolded = getNonFoldedSeats(state);
  if (nonFolded.length <= 1) return true;

  const canAct = getCanActSeats(state);
  if (canAct.length === 0) return true;

  if (canAct.length === 1) {
    // Only 1 seat still has chips behind: round closes as soon as they cover the highest live opponent bet
    const effectiveCap = getEffectiveCapForSoleActor(state, canAct[0].id);
    return canAct[0].streetBet >= effectiveCap;
  }

  // >= 2 seats with chips behind: every seat must match currentBet AND have acted since last full raise
  return canAct.every(
    (s) => s.streetBet === state.currentBet && state.actedSinceLastFullRaise.includes(s.id),
  );
}

function findNextActorSeatIndex(state: PokerState, fromSeatIndex: number): number | null {
  if (isBettingRoundComplete(state)) return null;
  return findNextMatchingSeat(
    state.seats,
    fromSeatIndex,
    (s) =>
      !s.eliminated &&
      !s.folded &&
      !s.allIn &&
      s.stack > 0 &&
      (s.streetBet < state.currentBet || !state.actedSinceLastFullRaise.includes(s.id)),
  );
}

function commitChips(seat: PokerSeat, state: PokerState, chips: number, countTowardStreet: boolean): number {
  const actual = Math.max(0, Math.min(seat.stack, Math.floor(chips)));
  if (actual <= 0) return 0;
  seat.stack -= actual;
  seat.totalCommitted += actual;
  if (countTowardStreet) {
    seat.streetBet += actual;
  }
  state.potChips += actual;
  if (seat.stack === 0) {
    seat.allIn = true;
  }
  return actual;
}

interface LivePotContributionEntry {
  id: string;
  amount: number;
  allIn: boolean;
  folded: boolean;
}

/**
 * Slices live pot contributions strictly at levels where at least one non-folded seat is actually `allIn`.
 * Guarantees:
 * - Zero phantom side pots mid-betting when nobody is all-in (emits a single Main Pot for all non-folded seats).
 * - Exact sum preservation: `sum(pots.amount) === sum(entries.amount)`!
 */
function buildLiveAllInAnchoredPots(
  entries: ReadonlyArray<LivePotContributionEntry>,
): PokerSidePotSpec[] {
  const totalAmount = entries.reduce((sum, e) => sum + Math.max(0, e.amount), 0);
  if (totalAmount <= 0) return [];

  const nonFolded = entries.filter((e) => !e.folded);
  const nonFoldedIds = nonFolded.map((e) => e.id);
  const allInCaps = Array.from(
    new Set(nonFolded.filter((e) => e.allIn && e.amount > 0).map((e) => e.amount)),
  ).sort((a, b) => a - b);

  if (allInCaps.length === 0) {
    return [
      {
        potIndex: 0,
        label: 'Main Pot',
        amount: totalAmount,
        eligibleSeatIds: nonFoldedIds,
      },
    ];
  }

  const rawLayers: Array<{ amount: number; eligibleSeatIds: string[] }> = [];
  let prevCap = 0;

  for (const cap of [...allInCaps, Number.POSITIVE_INFINITY]) {
    let layerAmount = 0;
    for (const entry of entries) {
      if (entry.amount <= prevCap) continue;
      const upper = Math.min(entry.amount, cap);
      if (upper > prevCap) {
        layerAmount += upper - prevCap;
      }
    }

    if (layerAmount > 0) {
      const eligible = nonFolded
        .filter((e) => !(e.allIn && e.amount <= prevCap))
        .map((e) => e.id);

      if (eligible.length === 0) {
        if (rawLayers.length > 0) {
          rawLayers[rawLayers.length - 1].amount += layerAmount;
        } else {
          rawLayers.push({ amount: layerAmount, eligibleSeatIds: nonFoldedIds });
        }
      } else {
        const prev = rawLayers[rawLayers.length - 1];
        if (
          prev &&
          prev.eligibleSeatIds.length === eligible.length &&
          prev.eligibleSeatIds.every((id, idx) => id === eligible[idx])
        ) {
          prev.amount += layerAmount;
        } else {
          rawLayers.push({ amount: layerAmount, eligibleSeatIds: eligible });
        }
      }
    }

    prevCap = cap;
  }

  return rawLayers.map((layer, idx) => ({
    potIndex: idx,
    label: idx === 0 ? 'Main Pot' : `Side Pot ${idx}`,
    amount: layer.amount,
    eligibleSeatIds: [...layer.eligibleSeatIds],
  }));
}

function refreshLiveSidePots(state: PokerState): void {
  if (state.phase === 'betting') {
    state.sidePots = buildLiveAllInAnchoredPots(
      state.seats.map((s) => ({
        id: s.id,
        amount: s.totalCommitted,
        allIn: s.allIn,
        folded: s.folded || s.eliminated,
      })),
    );
    return;
  }
  const built = buildPokerSidePots(
    state.seats.map((s) => ({
      id: s.id,
      totalCommitted: s.totalCommitted,
      folded: s.folded || s.eliminated,
    })),
  );
  state.sidePots = built.pots;
}

/**
 * Refunds any uncalled excess (strictly above 2nd highest total hand commitment) back to
 * that seat immediately when a betting round closes with no further callers possible.
 */
function refundUncalledExcessIfAny(state: PokerState): { seatId: string; amount: number } | null {
  const built = buildPokerSidePots(
    state.seats.map((s) => ({
      id: s.id,
      totalCommitted: s.totalCommitted,
      folded: s.folded || s.eliminated,
    })),
  );
  const refund = built.uncalledRefund;
  if (!refund || refund.amount <= 0) {
    state.sidePots = built.pots;
    return null;
  }

  const seat = state.seats.find((s) => s.id === refund.seatId);
  if (!seat) {
    state.sidePots = built.pots;
    return null;
  }

  const safeRefund = Math.min(refund.amount, seat.totalCommitted, state.potChips);
  if (safeRefund <= 0) {
    state.sidePots = built.pots;
    return null;
  }

  seat.stack += safeRefund;
  seat.totalCommitted -= safeRefund;
  seat.streetBet = Math.max(0, seat.streetBet - safeRefund);
  seat.uncalledRefunded += safeRefund;
  if (seat.stack > 0) {
    seat.allIn = false;
  }
  state.potChips -= safeRefund;
  state.sidePots = built.pots;

  pushEvent(state, {
    street: state.street,
    actorId: seat.id,
    actorName: seat.name,
    actorCompass: seat.compass,
    mascotId: seat.mascotId,
    kind: 'uncalled_refund',
    amountChips: safeRefund,
    message: `Uncalled bet (${fmtUsd(safeRefund)}) returned to ${seat.name}.`,
  });

  return { seatId: seat.id, amount: safeRefund };
}

function pushEvent(
  state: PokerState,
  event: Omit<PokerHistoryEvent, 'seq' | 'handNumber' | 'potAfterChips'>,
): PokerHistoryEvent {
  const entry: PokerHistoryEvent = {
    seq: state.history.length + 1,
    handNumber: state.handNumber,
    potAfterChips: state.potChips,
    ...event,
  };
  state.history.push(entry);
  return entry;
}

function setLastBeat(
  state: PokerState,
  seat: PokerSeat,
  actionBeat: PokerActionBeatKind,
  headline: string,
  amountChips?: number,
  timing?: HumanTimingDecisionSpec,
): void {
  state.lastBeat = {
    seq: state.history.length,
    handNumber: state.handNumber,
    street: state.street,
    actorId: seat.id,
    actorName: seat.name,
    actorCompass: seat.compass,
    mascotId: seat.mascotId,
    actionBeat,
    ...(amountChips !== undefined ? { amountChips } : {}),
    potAfterChips: state.potChips,
    ...(timing ? { timing } : {}),
    headline,
  };
}

// ============================================================================
// Fast Omniscient X-Ray Equity Estimation (Private — Post-Hand Only!)
// ============================================================================

function computeChenStrengthFast(c1: Card, c2: Card): number {
  const high = Math.max(c1.rank, c2.rank);
  const low = Math.min(c1.rank, c2.rank);
  const suited = c1.suit === c2.suit;
  let score =
    high === 14 ? 10 : high === 13 ? 8 : high === 12 ? 7 : high === 11 ? 6 : high / 2;
  if (high === low) {
    score = Math.max(5, score * 2);
  } else {
    if (suited) score += 2;
    const gap = high - low - 1;
    if (gap === 1) score -= 1;
    else if (gap === 2) score -= 2;
    else if (gap === 3) score -= 4;
    else if (gap >= 4) score -= 5;
    if (gap <= 1 && high < 12) score += 1;
  }
  return clamp01((score + 2) / 22);
}

function estimateOmniscientHumanEquityFast(state: PokerState): number {
  const human = state.seats.find((s) => s.isHuman);
  if (!human || human.eliminated || human.folded || human.holeCards.length !== 2) {
    return 0;
  }
  const contenders = state.seats.filter(
    (s) => !s.eliminated && !s.folded && s.holeCards.length === 2,
  );
  if (contenders.length <= 1) return 100;

  if (state.communityCards.length >= 5) {
    const hScore = evaluatePokerHand([...human.holeCards, ...state.communityCards]).score;
    let maxScore = hScore;
    let winnersCount = 0;
    const allScores = contenders.map((c) =>
      evaluatePokerHand([...c.holeCards, ...state.communityCards]).score,
    );
    for (const sc of allScores) {
      if (sc > maxScore) maxScore = sc;
    }
    for (const sc of allScores) {
      if (sc === maxScore) winnersCount += 1;
    }
    if (hScore < maxScore) return 0;
    return round1(100 / Math.max(1, winnersCount));
  }

  if (state.communityCards.length === 0) {
    // Fast smooth preflop strength comparison across live hands
    const weights = contenders.map((c) => {
      const s = computeChenStrengthFast(c.holeCards[0], c.holeCards[1]);
      return Math.exp(s * 3.1);
    });
    const sum = weights.reduce((a, b) => a + b, 0);
    const humanIdx = contenders.findIndex((c) => c.id === human.id);
    if (humanIdx < 0 || sum <= 0) return round1(100 / contenders.length);
    return Math.max(3, Math.min(97, round1((weights[humanIdx] / sum) * 100)));
  }

  // Flop / Turn: combine made-hand rank comparison + draw outs advantage
  const evals = contenders.map((c) => {
    const made = evaluatePokerHand([...c.holeCards, ...state.communityCards]);
    const outs = computePokerPotOddsAndOuts(c.holeCards, state.communityCards, state.potChips, 0);
    // Normalize category + kicker smoothly into a comparative power scalar
    const catPower = made.categoryIndex * 1.15 + ((made.score >> 16) & 0x0f) * 0.045;
    const drawBoost = (outs.flopToRiverPct / 100) * (state.communityCards.length === 3 ? 1.05 : 0.72);
    return Math.exp((catPower + drawBoost) * 1.35);
  });
  const total = evals.reduce((a, b) => a + b, 0);
  const humanIdx = contenders.findIndex((c) => c.id === human.id);
  if (humanIdx < 0 || total <= 0) return round1(100 / contenders.length);
  return Math.max(2, Math.min(98, round1((evals[humanIdx] / total) * 100)));
}

function recordXRayCheckpoint(
  state: PokerState,
  actorId: string,
  actorName: string,
  actionKind: PokerEventKind,
  label: string,
  overrideEquityPct?: number,
): void {
  const eq =
    overrideEquityPct !== undefined ? overrideEquityPct : estimateOmniscientHumanEquityFast(state);
  state.xRayCheckpoints.push({
    step: state.xRayCheckpoints.length,
    street: state.street,
    actorId,
    actorName,
    actionKind,
    potChips: state.potChips,
    boardCount: state.communityCards.length,
    humanEquityPct: Math.max(0, Math.min(100, round1(eq))),
    label: fitBroadcastText(label, 28, actionKind),
  });
}

// ============================================================================
// Legal Actions & Hero Gesture Contract
// ============================================================================

export function getPokerLegalActions(
  state: PokerState,
  seatIndex?: number,
): PokerLegalActions {
  const resolvedIdx = seatIndex ?? state.activeSeatIndex;
  const empty: PokerLegalActions = {
    canAct: false,
    canFold: false,
    canCheck: false,
    canCall: false,
    toCallChips: 0,
    canBet: false,
    canRaise: false,
    minRaiseToChips: 0,
    maxRaiseToChips: 0,
    canAllIn: false,
    allInTotalChips: 0,
  };

  if (
    state.phase !== 'betting' ||
    resolvedIdx === null ||
    resolvedIdx === undefined ||
    resolvedIdx < 0 ||
    resolvedIdx >= state.seats.length ||
    state.activeSeatIndex !== resolvedIdx
  ) {
    return empty;
  }

  const seat = state.seats[resolvedIdx];
  if (!seat || seat.eliminated || seat.folded || seat.allIn || seat.stack <= 0) {
    return empty;
  }

  const rawToCall = Math.max(0, state.currentBet - seat.streetBet);
  const toCallChips = Math.min(seat.stack, rawToCall);
  const canCheck = toCallChips === 0;
  const canCall = toCallChips > 0;
  const maxTotal = seat.streetBet + seat.stack;

  // Can only bet/raise if:
  // 1) seat has chips strictly beyond calling `currentBet`
  // 2) at least 1 other non-folded seat still has chips > 0 (someone can call!)
  // 3) TDA Rule 47: seat has NOT already acted since the last full raise!
  const otherActiveWithChips = state.seats.some(
    (s) => s.id !== seat.id && !s.eliminated && !s.folded && !s.allIn && s.stack > 0,
  );
  const hasActedSinceLastFullRaise = state.actedSinceLastFullRaise.includes(seat.id);
  const canIncreaseBet =
    seat.stack > rawToCall && otherActiveWithChips && !hasActedSinceLastFullRaise;

  const minRaiseToChips = canIncreaseBet
    ? Math.min(maxTotal, state.currentBet + state.minRaiseIncrement)
    : 0;
  const maxRaiseToChips = canIncreaseBet ? maxTotal : 0;

  const canBet = canIncreaseBet && state.currentBet === 0;
  const canRaise = canIncreaseBet;
  // ALL_IN is legal whenever calling would put the player all-in OR when raising is permitted
  const canAllIn = canIncreaseBet || (canCall && seat.stack <= rawToCall);

  return {
    canAct: true,
    canFold: true,
    canCheck,
    canCall,
    toCallChips,
    canBet,
    canRaise,
    minRaiseToChips,
    maxRaiseToChips,
    canAllIn,
    allInTotalChips: maxTotal,
  };
}

export function validatePokerAction(
  state: PokerState,
  action: PokerAction,
): PokerActionValidationResult {
  if (action.type === 'START_NEXT_HAND') {
    if (state.phase !== 'hand_over') {
      return { valid: false, reason: 'Next hand can only start when current hand is over.' };
    }
    const alive = state.seats.filter((s) => s.stack > 0);
    if (alive.length < 2) {
      return { valid: false, reason: 'Match is over — fewer than 2 seated players have chips.' };
    }
    return { valid: true };
  }

  if (action.type === 'ADVANCE_RUNOUT') {
    if (state.phase !== 'all_in_runout') {
      return { valid: false, reason: 'No all-in runout is active.' };
    }
    return { valid: true };
  }

  if (state.phase !== 'betting' || state.activeSeatIndex === null) {
    return { valid: false, reason: `Cannot take betting action during phase '${state.phase}'.` };
  }

  const activeSeat = state.seats[state.activeSeatIndex];
  if (!activeSeat || activeSeat.id !== action.actorId) {
    return {
      valid: false,
      reason: `Out of turn: expected ${activeSeat?.id ?? 'none'}, got ${action.actorId}.`,
    };
  }

  const legal = getPokerLegalActions(state, state.activeSeatIndex);
  if (!legal.canAct) {
    return { valid: false, reason: `${activeSeat.name} cannot act right now.` };
  }

  switch (action.type) {
    case 'FOLD':
      return { valid: true };

    case 'CHECK':
      if (!legal.canCheck) {
        return { valid: false, reason: `Cannot check — must call ${fmtUsd(legal.toCallChips)} or fold.` };
      }
      return { valid: true };

    case 'CALL':
      if (!legal.canCall) {
        return { valid: false, reason: 'Nothing to call — check or bet instead.' };
      }
      return { valid: true };

    case 'BET': {
      if (state.currentBet > 0) {
        return { valid: false, reason: 'Bet already open on this street — use RAISE instead.' };
      }
      if (!legal.canBet) {
        return { valid: false, reason: 'Betting is not reopened or no opponent has chips left.' };
      }
      if (!Number.isInteger(action.amount) || action.amount <= 0) {
        return { valid: false, reason: 'Bet amount must be a positive whole chip integer.' };
      }
      if (action.amount > legal.maxRaiseToChips) {
        return {
          valid: false,
          reason: `Bet ${fmtUsd(action.amount)} exceeds stack maximum ${fmtUsd(legal.maxRaiseToChips)}.`,
        };
      }
      if (action.amount < legal.minRaiseToChips && action.amount !== legal.maxRaiseToChips) {
        return {
          valid: false,
          reason: `Minimum bet is ${fmtUsd(legal.minRaiseToChips)} (unless going all-in for ${fmtUsd(legal.maxRaiseToChips)}).`,
        };
      }
      return { valid: true };
    }

    case 'RAISE': {
      if (!legal.canRaise) {
        return {
          valid: false,
          reason:
            'Raising is not allowed — action was not reopened by a full raise (TDA Rule 47) or no opponent has chips behind.',
        };
      }
      if (!Number.isInteger(action.raiseTo) || action.raiseTo <= state.currentBet) {
        return {
          valid: false,
          reason: `Raise total (${fmtUsd(action.raiseTo)}) must be an integer strictly above current bet (${fmtUsd(state.currentBet)}).`,
        };
      }
      if (action.raiseTo > legal.maxRaiseToChips) {
        return {
          valid: false,
          reason: `Raise total ${fmtUsd(action.raiseTo)} exceeds maximum ${fmtUsd(legal.maxRaiseToChips)}.`,
        };
      }
      if (action.raiseTo < legal.minRaiseToChips && action.raiseTo !== legal.maxRaiseToChips) {
        return {
          valid: false,
          reason: `Minimum raise is to ${fmtUsd(legal.minRaiseToChips)} (unless all-in for ${fmtUsd(legal.maxRaiseToChips)}).`,
        };
      }
      return { valid: true };
    }

    case 'ALL_IN': {
      if (!legal.canAllIn) {
        return {
          valid: false,
          reason:
            'All-in raise is not allowed — action was not reopened by a full raise (TDA Rule 47). Call or fold instead.',
        };
      }
      return { valid: true };
    }
  }
}

// ============================================================================
// All-In Runout & Showdown Settlement
// ============================================================================

function computeAllInRunoutTelemetry(state: PokerState): PokerAllInRunoutTelemetry | null {
  if (state.phase !== 'all_in_runout') return null;
  const tabled = getNonFoldedSeats(state).filter((s) => s.holeCards.length === 2);
  if (tabled.length < 2) return null;

  const eq = computePokerAllInEquity(
    tabled.map((s) => ({
      seatId: s.id,
      holeCards: [s.holeCards[0], s.holeCards[1]] as const,
    })),
    state.communityCards,
    [],
    {
      rngSeed:
        (state.seedState ^
          Math.imul(state.handNumber, 0x9e3779b9) ^
          Math.imul(state.communityCards.length + 1, 0x85ebca6b)) >>>
        0,
    },
  );

  const seatEquities: Record<string, number> = {};
  const seatOuts: Record<string, Card[]> = {};
  const seatCategories: Record<string, string> = {};
  for (const seatEq of eq.seats) {
    seatEquities[seatEq.seatId] = seatEq.equityPct;
    seatOuts[seatEq.seatId] = seatEq.outsCards.map((c) => ({ ...c }));
    seatCategories[seatEq.seatId] = seatEq.currentCategoryLabel;
  }

  return {
    street: eq.street,
    exact: eq.exact,
    boardsEvaluated: eq.boardsEvaluated,
    seatEquities,
    seatOuts,
    seatCategories,
  };
}

function dealNextCommunityStreet(state: PokerState): void {
  if (state.street === 'preflop') {
    const burn = state.deck.pop();
    if (!burn) throw new Error('Deck exhausted before Flop burn');
    state.burned.push(burn);
    const flop: Card[] = [];
    for (let i = 0; i < 3; i += 1) {
      const c = state.deck.pop();
      if (!c) throw new Error('Deck exhausted dealing Flop');
      flop.push(c);
      state.communityCards.push(c);
    }
    state.street = 'flop';
    pushEvent(state, {
      street: 'flop',
      actorId: 'dealer',
      actorName: 'Dealer',
      kind: 'burn_and_deal',
      cards: flop.map((c) => ({ ...c })),
      message: `Flop dealt: ${flop.map(formatCardCode).join(' ')}.`,
    });
    recordXRayCheckpoint(
      state,
      'dealer',
      'Dealer',
      'burn_and_deal',
      `Flop ${flop.map(formatCardCode).join(' ')}`,
    );
  } else if (state.street === 'flop') {
    const burn = state.deck.pop();
    if (!burn) throw new Error('Deck exhausted before Turn burn');
    state.burned.push(burn);
    const turn = state.deck.pop();
    if (!turn) throw new Error('Deck exhausted dealing Turn');
    state.communityCards.push(turn);
    state.street = 'turn';
    pushEvent(state, {
      street: 'turn',
      actorId: 'dealer',
      actorName: 'Dealer',
      kind: 'burn_and_deal',
      cards: [{ ...turn }],
      message: `Turn dealt: ${formatCardCode(turn)}.`,
    });
    recordXRayCheckpoint(
      state,
      'dealer',
      'Dealer',
      'burn_and_deal',
      `Turn ${formatCardCode(turn)}`,
    );
  } else if (state.street === 'turn') {
    const burn = state.deck.pop();
    if (!burn) throw new Error('Deck exhausted before River burn');
    state.burned.push(burn);
    const river = state.deck.pop();
    if (!river) throw new Error('Deck exhausted dealing River');
    state.communityCards.push(river);
    state.street = 'river';
    pushEvent(state, {
      street: 'river',
      actorId: 'dealer',
      actorName: 'Dealer',
      kind: 'burn_and_deal',
      cards: [{ ...river }],
      message: `River dealt: ${formatCardCode(river)}.`,
    });
    recordXRayCheckpoint(
      state,
      'dealer',
      'Dealer',
      'burn_and_deal',
      `River ${formatCardCode(river)}`,
    );
  }
}

function syncActedSinceLastFullRaise(state: PokerState, lastActorId?: string): void {
  state.actedSinceLastFullRaise = state.seats
    .filter(
      (s) =>
        !s.eliminated &&
        !s.folded &&
        s.lastActedBet !== null &&
        state.currentBet - s.lastActedBet < state.minRaiseIncrement &&
        (!s.allIn || s.id === lastActorId),
    )
    .map((s) => s.id);
}

function resetStreetBettingCounters(state: PokerState): void {
  for (const seat of state.seats) {
    seat.streetBet = 0;
    seat.hasActedThisStreet = false;
    seat.lastActedBet = null;
    // Stage 9 Rock-Steady Comprehension Law: Clear stale previous-street action badges
    // (`CHECK`/`CALL`/`BET`/`RAISE`) when a new street deals, while preserving `FOLD` & `ALL-IN`!
    if (!seat.folded && !seat.allIn && !seat.eliminated) {
      seat.lastAction = undefined;
    }
  }
  state.currentBet = 0;
  state.minRaiseIncrement = state.config.bigBlind;
  state.lastFullRaiseBet = 0;
  state.lastFullRaiseSeatId = null;
  state.actedSinceLastFullRaise = [];
  state.streetRaiseCount = 0;
  state.consecutiveAiActions = 0;
}

interface PokerConfessionVoicePool {
  fooled: readonly [string, string];
  caught: readonly [string, string];
}

const POKER_CONFESSION_BANKS: Readonly<
  Record<MascotId, Readonly<Record<PokerBluffConfessionKind, PokerConfessionVoicePool>>>
> = {
  mochi: {
    river_bluff: {
      fooled: [
        'Nothing behind that shove—pure grit won it.',
        'Sold you seven-high at full price. Ain’t sorry.',
      ],
      caught: [
        'Fair catch—tried bullying you with empty air.',
        'Called my bluff straight up. Respect the nerve.',
      ],
    },
    hero_call: {
      fooled: [
        'Stuck my heels in and caught your river air.',
        'Didn’t buy that story for half a second.',
      ],
      caught: [
        'Ice-cold call—you weren’t budging either.',
        'Walked straight into a stone-cold call there.',
      ],
    },
    cooler: {
      fooled: [
        'Two cannons colliding—no folding that river.',
        'Tough cooler. Nobody lays down a monster there.',
      ],
      caught: [
        'Ran my best hand all night straight into yours.',
        'Brutal deck—even stubborn can’t beat that.',
      ],
    },
    slowplay_trap: {
      fooled: [
        'Sat quiet on the flop and let you drive right in.',
        'Checked twice, cashed heavy—textbook ambush.',
      ],
      caught: [
        'Hid a monster and you still smelled smoke early.',
        'Slow-played it cute and let you slip the hook.',
      ],
    },
  },
  barnaby: {
    river_bluff: {
      fooled: [
        'Haha! Had literally nothing on that river!',
        'Pure gut shove—can’t believe you folded that!',
      ],
      caught: [
        'Busted! Fired total air—worth a shot though!',
        'Aw man, caught me red-handed with junk!',
      ],
    },
    hero_call: {
      fooled: [
        'My gut yelled CALL and nailed your air!',
        'Never folding a pair when I’m this curious!',
      ],
      caught: [
        'You actually called me down light?!',
        'Sharp sniff—thought my big bet scared you!',
      ],
    },
    cooler: {
      fooled: [
        'Two monster hands crashing head-on! Wild!',
        'What a wreck of a river—deal another!',
      ],
      caught: [
        'Flopped gold and STILL ran right into yours!',
        'Brutal cooler! Needed a seat belt for that!',
      ],
    },
    slowplay_trap: {
      fooled: [
        'Checked calm for once and sprang a huge trap!',
        'Haha, didn’t think I could play quiet, huh?!',
      ],
      caught: [
        'Tried playing sneaky and you slipped clean out!',
        'Slow-played a monster and got zero action!',
      ],
    },
  },
  vesper: {
    river_bluff: {
      fooled: [
        'Sold you empty air at luxury prices.',
        'Pure river fiction—and you bought every word.',
      ],
      caught: [
        'Sharp call. You saw past a very pretty bluff.',
        'Caught me firing air. Credit where due.',
      ],
    },
    hero_call: {
      fooled: [
        'Your river story had three glaring plot holes.',
        'Called light—never bluff someone watching.',
      ],
      caught: [
        'Annoyingly brave call. You read the air clean.',
        'Picked off my river line—won’t happen twice.',
      ],
    },
    cooler: {
      fooled: [
        'Cruel deck tonight—even I almost felt sorry.',
        'Two monsters on one river. Pure theater.',
      ],
      caught: [
        'Unavoidable cooler. The deck picked favorites.',
        'Ran a work of art straight into a wrecking ball.',
      ],
    },
    slowplay_trap: {
      fooled: [
        'Kept quiet on the flop and sprung it on cue.',
        'Let you build my pot for me. How generous.',
      ],
      caught: [
        'Laid a quiet trap and you stepped right over.',
        'Too subtle for my own good—you escaped clean.',
      ],
    },
  },
  pip: {
    river_bluff: {
      fooled: [
        'Robbed the whole pot with total river air!',
        'Cleanest zero-card heist of the evening!',
      ],
      caught: [
        'Hey! You caught my river heist red-handed!',
        'Busted! Worth trying to swipe that pot though!',
      ],
    },
    hero_call: {
      fooled: [
        'Nobody pulls a river heist on a thief!',
        'Sniffed out empty air and kept the loot!',
      ],
      caught: [
        'You called me with THAT?! Unbelievable!',
        'Sharp eyes—picked my bluff right out of air!',
      ],
    },
    cooler: {
      fooled: [
        'Two royal monsters colliding on one board!',
        'What a freak river—my vault just overflowed!',
      ],
      caught: [
        'My priceless hand crushed by a bigger one?!',
        'Brutal cooler—the deck just robbed me blind!',
      ],
    },
    slowplay_trap: {
      fooled: [
        'Kept my treasure hidden till the final street!',
        'Played quiet early, then swiped the whole pile!',
      ],
      caught: [
        'Sat on a giant hand and you bolted early!',
        'Tried setting a quiet trap and missed the loot!',
      ],
    },
  },
  aldous: {
    river_bluff: {
      fooled: [
        'Even a tight rock bluffs once a decade.',
        'Reputation did ninety percent of the work.',
      ],
      caught: [
        'First bluff all night and you caught it cold.',
        'Back to tight poker—that river air cost me.',
      ],
    },
    hero_call: {
      fooled: [
        'Your bet felt rushed—patience called clean.',
        'Waited all orbit for you to overplay air.',
      ],
      caught: [
        'Calm hero call. Hard to get air past you.',
        'You stayed patient longer than I expected.',
      ],
    },
    cooler: {
      fooled: [
        'No escaping a river cooler like that one.',
        'Two strong hands—tip your cap to the deck.',
      ],
      caught: [
        'Nothing I could fold there. Brutal board.',
        'Even maximum caution runs into a cooler once.',
      ],
    },
    slowplay_trap: {
      fooled: [
        'Sat still as stone and let the trap shut.',
        'No rush on the flop—paid off in full.',
      ],
      caught: [
        'Played too cautious and let you escape free.',
        'Slow-played the nuts and scared nobody in.',
      ],
    },
  },
  bramwell: {
    river_bluff: {
      fooled: [
        'Held the exact blockers—easy river shove.',
        'Bluff math worked straight to the decimal.',
      ],
      caught: [
        'Your range wasn’t supposed to call that. Well done.',
        'Blocker bluff picked off—recalibrating notes.',
      ],
    },
    hero_call: {
      fooled: [
        'Counted every combo—too much air left.',
        'Your sizing didn’t match value. Easy call.',
      ],
      caught: [
        'Excellent deduction—you nailed my bluff ratio.',
        'You beat the math on that call. Hats off.',
      ],
    },
    cooler: {
      fooled: [
        'Top of both ranges colliding—pure variance.',
        'Zero mistakes from either seat. Brutal board.',
      ],
      caught: [
        'Textbook line straight into a cold deck.',
        'Once-a-night cooler—nothing to change there.',
      ],
    },
    slowplay_trap: {
      fooled: [
        'Under-repped the flop to maximize river EV.',
        'Protected my checking range and cashed big.',
      ],
      caught: [
        'Checked the monster and you read the trap.',
        'Too clever on the turn—you escaped cleanly.',
      ],
    },
  },
  rocco: {
    river_bluff: {
      fooled: [
        'Total air on the river—fooled you clean!',
        'Shoved nothing and walked off with the pot!',
      ],
      caught: [
        'Busted! You picked off my wild river bluff!',
        'Caught me red-handed—still laughing though!',
      ],
    },
    hero_call: {
      fooled: [
        'Called your bluff with pure reckless nerve!',
        'Nice try—I know a hollow river shove!',
      ],
      caught: [
        'You actually called?! Zero fear!',
        'Ice-cold hero call—wrecked my whole stunt!',
      ],
    },
    cooler: {
      fooled: [
        'Two monsters just blew up the entire felt!',
        'Absolute demolition derby on that river!',
      ],
      caught: [
        'Ran a nuke straight into a bigger nuke!!',
        'Brutal cooler—deal the next one faster!',
      ],
    },
    slowplay_trap: {
      fooled: [
        'Pretended to behave for two whole streets!',
        'Snuck a monster past you—best ambush yet!',
      ],
      caught: [
        'Tried playing sneaky and you dodged clean!',
        'My quiet act didn’t fool you one bit!',
      ],
    },
  },
  clover: {
    river_bluff: {
      fooled: [
        'Wait—my bluff worked?! Sorry, had total air!',
        'Can’t believe I kept a straight face there!',
      ],
      caught: [
        'Haha, totally busted! My ears gave it away!',
        'Fair call—I am genuinely awful at bluffing!',
      ],
    },
    hero_call: {
      fooled: [
        'Lucky call! Almost folded that pair!',
        'Yay! Actually caught a bluff for once!',
      ],
      caught: [
        'Amazing call! You saw right through me!',
        'Haha, zero chance hiding air from you!',
      ],
    },
    cooler: {
      fooled: [
        'Two mega hands at the exact same time!',
        'What a wild river clash! Good game!',
      ],
      caught: [
        'Aw man, thought mine was unbeatable! Nice hand!',
        'Oof, tough beat—still had a blast playing it!',
      ],
    },
    slowplay_trap: {
      fooled: [
        'Held my breath on the flop and it worked!',
        'Sorry for sneaking that monster past you!',
      ],
      caught: [
        'Tried being mysterious and you escaped clean!',
        'Guess my happy tail tipped the trap early!',
      ],
    },
  },
  peacock: {
    river_bluff: {
      fooled: [
        'Pure theater—nothing behind that river shove!',
        'Give me the trophy for that river bluff!',
      ],
      caught: [
        'Tough critic! You called my finest fiction!',
        'Caught me improvising on opening night!',
      ],
    },
    hero_call: {
      fooled: [
        'Saw straight through that amateur river act!',
        'Your bluff lacked conviction, darling!',
      ],
      caught: [
        'Bravo! A brutally sharp hero call!',
        'You ruined my grand bluff finale—respect!',
      ],
    },
    cooler: {
      fooled: [
        'Pure opera! Two titans colliding on river!',
        'Front-page drama—and I took the curtain call!',
      ],
      caught: [
        'Outstaged on my own river! Unforgivable!',
        'What a cruel cooler—critics will weep!',
      ],
    },
    slowplay_trap: {
      fooled: [
        'Saved the big reveal for the final curtain!',
        'Act One quiet, Act Three standing ovation!',
      ],
      caught: [
        'You walked out before my grand third-act trap!',
        'Slow-played to perfection and you fled early!',
      ],
    },
  },
  chameleon: {
    river_bluff: {
      fooled: [
        'You read the decoy, not the actual hand.',
        'Blended river air straight into value sizing.',
      ],
      caught: [
        'You caught the frequency shift. Well played.',
        'Saw right through the disguise on that river.',
      ],
    },
    hero_call: {
      fooled: [
        'Half-second pause gave your air away. Easy.',
        'Called light—your rhythm didn’t match value.',
      ],
      caught: [
        'Uncanny call—you mirrored my timing clean.',
        'Picked off my bluff line. Adjusting already.',
      ],
    },
    cooler: {
      fooled: [
        'Zero tells could dodge a board like that.',
        'Two top hands meeting in the dark. Mine won.',
      ],
      caught: [
        'Even sharp eyes can’t sidestep that cooler.',
        'Pure deck collision—nothing to adjust there.',
      ],
    },
    slowplay_trap: {
      fooled: [
        'Hid a monster in plain sight till the river.',
        'You bet right into a silent ambush.',
      ],
      caught: [
        'Set a quiet trap and you spotted the angle.',
        'You stepped off the wire half a beat early.',
      ],
    },
  },
};

export function buildConfessionLine(
  mascotId: MascotId,
  kind: PokerBluffConfessionKind,
  fooledHuman: boolean,
  seed = 0,
): string {
  const bank = POKER_CONFESSION_BANKS[mascotId] ?? POKER_CONFESSION_BANKS.mochi;
  const pool = fooledHuman ? bank[kind].fooled : bank[kind].caught;
  const idx = Math.abs(Math.trunc(Number.isFinite(seed) ? seed : 0)) % pool.length;
  const raw = pool[idx] ?? pool[0];
  return clampMobileBanterText(raw, 'Big poker swing across the felt.');
}

function hasGenuineHeroMonsterAtAction(
  handScore: number | undefined,
  boardScore: number | undefined,
): boolean {
  if (handScore === undefined) return false;
  const handCat = handScore >> 20;
  if (handCat < 3) return false;
  if (boardScore === undefined) return true;
  const boardCat = boardScore >> 20;
  // On board-only Trips (cat 3) or board-only Quads (cat 7), hole-card kickers alone can exceed a
  // 3- or 4-card board score without the seat actually holding any trips/quads card.
  if ((handCat === 3 && boardCat === 3) || (handCat === 7 && boardCat === 7)) {
    return false;
  }
  return handScore > boardScore;
}

function buildPostHandXRay(
  state: PokerState,
  settledPots: PokerSidePotSpec[],
  winnerSeatIds: string[],
  wasShowdown: boolean,
  settledPotTotal: number,
): PokerPostHandXRaySummary {
  const human = state.seats.find((s) => s.isHuman);
  const showdownRankings: PokerShowdownSeatRanking[] = [];
  const evalBySeat = new Map<string, ReturnType<typeof evaluatePokerHand>>();

  for (const seat of state.seats) {
    if (seat.holeCards.length === 2 && state.communityCards.length >= 3) {
      evalBySeat.set(seat.id, evaluatePokerHand([...seat.holeCards, ...state.communityCards]));
    }
  }

  if (wasShowdown) {
    for (const seat of state.seats) {
      if (seat.revealedAtShowdown && seat.holeCards.length === 2) {
        const ev =
          evalBySeat.get(seat.id) ??
          evaluatePokerHand([...seat.holeCards, ...state.communityCards]);
        showdownRankings.push({
          seatId: seat.id,
          name: seat.name,
          holeCards: [{ ...seat.holeCards[0] }, { ...seat.holeCards[1] }],
          category: ev.category,
          categoryLabel: ev.categoryLabel,
          score: ev.score,
          wonChips: seat.wonChipsThisHand,
          netChips: seat.stack - seat.startingHandStack,
        });
      }
    }
    showdownRankings.sort((a, b) =>
      b.score !== a.score ? b.score - a.score : b.wonChips - a.wonChips,
    );
  }

  // Detect authentic bluff confessions: river_bluff, hero_call, cooler, slowplay_trap
  const bluffConfessions: PokerBluffConfession[] = [];
  const confessionKeys = new Set<string>();
  const addConfession = (c: PokerBluffConfession): void => {
    const key = `${c.seatId}:${c.kind}`;
    if (confessionKeys.has(key)) return;
    confessionKeys.add(key);
    bluffConfessions.push(c);
  };

  const humanFoldEvent = state.history.find((e) => e.actorId === human?.id && e.kind === 'fold');

  // 1. River Bluff detection (strictly aggressive bets/raises/shoves — NEVER short all-in calls!)
  const isAggressiveHistoryEvent = (e: PokerHistoryEvent): boolean =>
    e.kind === 'bet' ||
    e.kind === 'raise' ||
    (e.kind === 'all_in' && (e.meta?.isAggressive === true || e.raiseToChips !== undefined));

  const riverAggEvents = state.history.filter(
    (e) => e.street === 'river' && isAggressiveHistoryEvent(e) && e.actorId !== human?.id,
  );
  // Scan latest-first so a seat's decisive river 3-bet shove takes priority over an earlier smaller bet!
  for (const ev of [...riverAggEvents].reverse()) {
    const seat = state.seats.find((s) => s.id === ev.actorId);
    if (!seat || !seat.mascotId || seat.holeCards.length !== 2) continue;
    const handEval =
      evalBySeat.get(seat.id) ??
      evaluatePokerHand([...seat.holeCards, ...state.communityCards]);
    const isWeakHand =
      handEval.categoryIndex === 0 ||
      (handEval.categoryIndex === 1 && ev.meta?.wasBluffIntent === true);
    if (isWeakHand || ev.meta?.wasBluffIntent) {
      const hasInterveningAggBeforeHumanFold = Boolean(
        humanFoldEvent &&
          humanFoldEvent.seq > ev.seq &&
          state.history.some(
            (e) => e.seq > ev.seq && e.seq < humanFoldEvent.seq && isAggressiveHistoryEvent(e),
          ),
      );
      const fooledHuman = Boolean(
        human &&
          human.startingHandStack > 0 &&
          humanFoldEvent &&
          humanFoldEvent.seq > ev.seq &&
          !hasInterveningAggBeforeHumanFold,
      );
      addConfession({
        seatId: seat.id,
        mascotId: seat.mascotId,
        actorName: seat.name,
        street: 'river',
        kind: 'river_bluff',
        fooledHuman,
        line: buildConfessionLine(seat.mascotId, 'river_bluff', fooledHuman, state.handNumber + seat.seatIndex),
      });
    }
  }

  // 2. Hero Call detection (calling a substantial Turn/River bet with High Card or One Pair and winning!)
  if (wasShowdown) {
    const lateCalls = state.history.filter(
      (e) =>
        (e.street === 'turn' || e.street === 'river') &&
        (e.kind === 'call' ||
          (e.kind === 'all_in' &&
            !isAggressiveHistoryEvent(e) &&
            (e.meta?.toCallBeforeAction ?? 0) > 0)),
    );
    // Scan latest-first so a decisive River hero call takes priority over an earlier Turn call
    for (const callEv of [...lateCalls].reverse()) {
      const caller = state.seats.find((s) => s.id === callEv.actorId);
      if (!caller || caller.folded || caller.wonChipsThisHand <= 0) continue;
      const callerEval = evalBySeat.get(caller.id);
      if (!callerEval || callerEval.categoryIndex > 1) continue; // hero call = High Card or One Pair bluff-catcher
      const potBefore = Math.max(1, callEv.meta?.potBeforeAction ?? state.config.bigBlind);
      const calledAmt = callEv.amountChips ?? callEv.meta?.toCallBeforeAction ?? 0;
      if (calledAmt < potBefore * 0.30 && !callEv.meta?.wasHeroCall) continue;

      if (caller.isHuman) {
        // Find the mascot aggressor who got hero-called
        const priorAgg = [...state.history]
          .reverse()
          .find(
            (e) =>
              e.seq < callEv.seq &&
              e.street === callEv.street &&
              e.actorId !== caller.id &&
              isAggressiveHistoryEvent(e),
          );
        const aggSeat = priorAgg ? state.seats.find((s) => s.id === priorAgg.actorId) : undefined;
        if (aggSeat?.mascotId) {
          addConfession({
            seatId: aggSeat.id,
            mascotId: aggSeat.mascotId,
            actorName: aggSeat.name,
            street: callEv.street,
            kind: 'hero_call',
            fooledHuman: false,
            line: buildConfessionLine(aggSeat.mascotId, 'hero_call', false, state.handNumber + aggSeat.seatIndex),
          });
        }
      } else if (caller.mascotId) {
        const priorAgg = [...state.history]
          .reverse()
          .find(
            (e) =>
              e.seq < callEv.seq &&
              e.street === callEv.street &&
              e.actorId !== caller.id &&
              isAggressiveHistoryEvent(e),
          );
        const fooledHuman = Boolean(human && priorAgg && priorAgg.actorId === human.id);
        addConfession({
          seatId: caller.id,
          mascotId: caller.mascotId,
          actorName: caller.name,
          street: callEv.street,
          kind: 'hero_call',
          fooledHuman,
          line: buildConfessionLine(caller.mascotId, 'hero_call', fooledHuman, state.handNumber + caller.seatIndex),
        });
      }
    }
  }

  // 3. Cooler detection (two+ showdown hands both genuine Trips/Straight+ colliding — excludes pure board trips/quads/straights!)
  if (wasShowdown && showdownRankings.length >= 2) {
    const topRank = showdownRankings[0];
    const secondRank = showdownRankings[1];
    const boardOnlyEval = evaluatePokerHand(state.communityCards);
    const topEvalCatIdx = topRank.score >> 20;
    const secondEvalCatIdx = secondRank.score >> 20;
    const secondGenuineMonster = hasGenuineHeroMonsterAtAction(
      secondRank.score,
      boardOnlyEval.score,
    );
    const isCooler =
      topRank.score > secondRank.score &&
      secondGenuineMonster &&
      ((topEvalCatIdx >= 4 && secondEvalCatIdx >= 3) ||
        (topEvalCatIdx >= 3 && secondEvalCatIdx >= 3 && settledPotTotal >= state.config.bigBlind * 12));
    if (isCooler) {
      const winnerSeat = state.seats.find((s) => s.id === topRank.seatId);
      const loserSeat = state.seats.find((s) => s.id === secondRank.seatId);
      const speaker =
        loserSeat && !loserSeat.isHuman && loserSeat.mascotId
          ? loserSeat
          : winnerSeat && !winnerSeat.isHuman && winnerSeat.mascotId
            ? winnerSeat
            : undefined;
      if (speaker?.mascotId) {
        const fooledHuman = Boolean(loserSeat?.isHuman);
        addConfession({
          seatId: speaker.id,
          mascotId: speaker.mascotId,
          actorName: speaker.name,
          street: 'showdown',
          kind: 'cooler',
          fooledHuman,
          line: buildConfessionLine(speaker.mascotId, 'cooler', fooledHuman, state.handNumber + speaker.seatIndex),
        });
      }
    }
  }

  // 4. Slowplay Trap detection (CPU checks/calls flop/turn with genuine Trips+ beating board or slowplay intent, then springs bet/raise or wins)
  for (const seat of state.seats) {
    if (seat.isHuman || !seat.mascotId || seat.folded || seat.holeCards.length !== 2) continue;
    const passiveMonsterEvent = state.history.find((e) => {
      if (
        e.actorId !== seat.id ||
        (e.street !== 'flop' && e.street !== 'turn') ||
        (e.kind !== 'check' && e.kind !== 'call')
      ) {
        return false;
      }
      const genuineMonster = hasGenuineHeroMonsterAtAction(
        e.meta?.handScoreAtAction,
        e.meta?.boardScoreAtAction,
      );
      if (genuineMonster) return true;
      if (e.meta?.wasSlowplayIntent === true) {
        if (e.meta.boardScoreAtAction === undefined) return true;
        return (
          e.meta.handScoreAtAction !== undefined &&
          e.meta.handScoreAtAction > e.meta.boardScoreAtAction &&
          !((e.meta.handScoreAtAction >> 20) === 3 && (e.meta.boardScoreAtAction >> 20) === 3) &&
          !((e.meta.handScoreAtAction >> 20) === 7 && (e.meta.boardScoreAtAction >> 20) === 7)
        );
      }
      return false;
    });
    if (!passiveMonsterEvent) continue;
    const springEvent = state.history.find(
      (e) =>
        e.actorId === seat.id &&
        e.seq > passiveMonsterEvent.seq &&
        isAggressiveHistoryEvent(e),
    );
    if (springEvent || winnerSeatIds.includes(seat.id)) {
      const humanActiveAtTrap = Boolean(
        human &&
          human.startingHandStack > 0 &&
          (!humanFoldEvent || humanFoldEvent.seq > passiveMonsterEvent.seq),
      );
      const fooledHuman = Boolean(
        humanActiveAtTrap &&
          human &&
          (!human.folded || human.totalCommitted > state.config.bigBlind + state.config.ante) &&
          winnerSeatIds.includes(seat.id),
      );
      addConfession({
        seatId: seat.id,
        mascotId: seat.mascotId,
        actorName: seat.name,
        street: springEvent?.street ?? passiveMonsterEvent.street,
        kind: 'slowplay_trap',
        fooledHuman,
        line: buildConfessionLine(seat.mascotId, 'slowplay_trap', fooledHuman, state.handNumber + seat.seatIndex),
      });
    }
  }

  // Build revealedHoleCards: showdown seats + Hero + any seat with a bluff confession!
  const revealedHoleCards: Record<string, [Card, Card]> = {};
  const confessionSeatIds = new Set(bluffConfessions.map((c) => c.seatId));
  for (const seat of state.seats) {
    if (seat.holeCards.length !== 2) continue;
    if (seat.revealedAtShowdown || seat.isHuman || confessionSeatIds.has(seat.id)) {
      revealedHoleCards[seat.id] = [{ ...seat.holeCards[0] }, { ...seat.holeCards[1] }];
    }
  }

  // Build winProbCurve + peak Turning Point
  let finalHumanPct = 0;
  if (human && human.wonChipsThisHand > 0) {
    const humanEligiblePotTotal = settledPots
      .filter((p) => p.eligibleSeatIds.includes(human.id))
      .reduce((sum, p) => sum + p.amount, 0);
    finalHumanPct =
      humanEligiblePotTotal > 0
        ? Math.max(0, Math.min(100, round1((human.wonChipsThisHand / humanEligiblePotTotal) * 100)))
        : 100;
  }

  const humanFoldedPreflop = Boolean(
    human &&
      human.folded &&
      humanFoldEvent?.street === 'preflop' &&
      human.totalCommitted <= state.config.bigBlind + state.config.ante,
  );
  const rawPoints: PokerXRayCurvePoint[] = humanFoldedPreflop
    ? [
        {
          step: 0,
          street: 'preflop',
          humanEquityPct: 0,
          potChips: settledPotTotal,
          label: 'Folded Preflop',
        },
      ]
    : state.xRayCheckpoints.map((cp, idx) => ({
        step: idx,
        street: cp.street,
        humanEquityPct: cp.humanEquityPct,
        potChips: cp.potChips,
        label: cp.label,
      }));

  if (rawPoints.length === 0) {
    rawPoints.push({
      step: 0,
      street: 'preflop',
      humanEquityPct: round1(100 / Math.max(2, state.seats.length)),
      potChips: settledPotTotal,
      label: 'Deal',
    });
  }

  rawPoints.push({
    step: rawPoints.length,
    street: wasShowdown ? 'showdown' : state.street,
    humanEquityPct: finalHumanPct,
    potChips: settledPotTotal,
    label: wasShowdown ? 'Showdown' : 'Hand Complete',
  });

  // Find peak swing step (reset actor to hand winner on final settlement step so folded seats never stay stale!)
  const settlementWinnerId = winnerSeatIds[0] ?? 'dealer';
  const settlementWinnerName = state.seats.find((s) => s.id === settlementWinnerId)?.name ?? 'Dealer';
  let peakIdx = rawPoints.length - 1;
  let peakSwing = -1;
  let peakActorId = settlementWinnerId;
  let peakActorName = settlementWinnerName;
  let peakStreet: PokerStreet = rawPoints[peakIdx].street;
  let peakLabel = rawPoints[peakIdx].label;

  for (let i = 1; i < rawPoints.length; i += 1) {
    const swing = Math.abs(rawPoints[i].humanEquityPct - rawPoints[i - 1].humanEquityPct);
    const cp = state.xRayCheckpoints[i];
    if (swing > peakSwing + 0.01) {
      peakSwing = swing;
      peakIdx = i;
      peakStreet = rawPoints[i].street;
      peakLabel = rawPoints[i].label;
      if (cp) {
        peakActorId = cp.actorId;
        peakActorName = cp.actorName;
      } else {
        peakActorId = settlementWinnerId;
        peakActorName = settlementWinnerName;
      }
    }
  }
  rawPoints[peakIdx].isTurningPoint = true;
  const roundedSwing = Math.max(0, Math.min(100, round1(peakSwing)));

  const winnerNames = winnerSeatIds
    .map((id) => state.seats.find((s) => s.id === id)?.name ?? id)
    .join(' & ');
  const tpRawHeadline =
    peakLabel && peakLabel !== 'Hand Complete' && peakLabel !== 'Showdown'
      ? `${peakLabel} swung the pot`.length <= 36
        ? `${peakLabel} swung the pot`
        : peakLabel
      : `${winnerNames} took ${fmtUsd(settledPotTotal)}`;
  const tpHeadline = clampTurningPointHeadline(tpRawHeadline, `${winnerNames} won ${fmtUsd(settledPotTotal)}`);
  const tpSubline = clampTurningPointSubline(
    humanFoldedPreflop
      ? `You folded preflop · ${winnerNames} won ${fmtUsd(settledPotTotal)}`
      : `${peakActorName} shifted odds ${roundedSwing}% (${fmtUsd(settledPotTotal)} pot)`,
    humanFoldedPreflop
      ? `Folded preflop · ${fmtUsd(settledPotTotal)} pot`
      : `${roundedSwing}% swing ${peakStreet === 'preflop' ? 'preflop' : `on the ${peakStreet}`}`,
  );

  return {
    handNumber: state.handNumber,
    totalPotChips: settledPotTotal,
    boardCards: state.communityCards.map((c) => ({ ...c })),
    sidePots: settledPots.map((p) => ({
      ...p,
      eligibleSeatIds: [...p.eligibleSeatIds],
      ...(p.winnerSeatIds ? { winnerSeatIds: [...p.winnerSeatIds] } : {}),
    })),
    winnerSeatIds: [...winnerSeatIds],
    revealedHoleCards,
    showdownRankings,
    winProbCurve: rawPoints,
    turningPoint: {
      step: peakIdx,
      street: peakStreet,
      actorId: peakActorId,
      headline: tpHeadline,
      subline: tpSubline,
      swingPct: roundedSwing,
    },
    bluffConfessions,
  };
}

function settlePokerHand(state: PokerState, wasShowdown: boolean): void {
  const nonFolded = getNonFoldedSeats(state);
  let built: PokerSidePotBuildResult;

  if (!wasShowdown && nonFolded.length === 1) {
    // Stage 7 [BUG-S7-HOLDEM-03 & 05]: Uncontested Preflop Walk & Sole Open-Raise / All-In Shove Pot Math!
    // - Preflop Walk (streetRaiseCount === 0): keep BOTH blinds intact in Main Pot ($25 SB + $50 BB = $75)
    //   instead of slicing BB in half ($50)!
    // - Sole Preflop Open/Shove where nobody called: refund winner's ENTIRE uncalled voluntary raise above
    //   their own forced blind/ante so an uncalled $2,500 shove over $25/$50 leaves exact POT $75 matching +$75 net!
    const soleWinner = nonFolded[0];
    const anyOtherSeatVoluntarilyActedPreflop = state.history.some(
      (ev) =>
        ev.street === 'preflop' &&
        ev.actorId !== soleWinner.id &&
        (ev.kind === 'call' || ev.kind === 'bet' || ev.kind === 'raise' || ev.kind === 'all_in'),
    );
    if (state.street === 'preflop' && state.streetRaiseCount === 0 && !anyOtherSeatVoluntarilyActedPreflop) {
      built = {
        pots:
          state.potChips > 0
            ? [
                {
                  potIndex: 0,
                  label: 'Main Pot',
                  amount: state.potChips,
                  eligibleSeatIds: [soleWinner.id],
                },
              ]
            : [],
        uncalledRefund: null,
        totalPotChips: state.potChips,
      };
    } else if (
      state.street === 'preflop' &&
      state.streetRaiseCount === 1 &&
      state.lastFullRaiseSeatId === soleWinner.id &&
      !anyOtherSeatVoluntarilyActedPreflop
    ) {
      const winnerForcedPreflop = state.history
        .filter(
          (ev) =>
            ev.street === 'preflop' &&
            ev.actorId === soleWinner.id &&
            (ev.kind === 'ante' || ev.kind === 'small_blind' || ev.kind === 'big_blind'),
        )
        .reduce((sum, ev) => sum + (ev.amountChips ?? 0), 0);
      const uncalledVoluntary = Math.min(
        Math.max(0, soleWinner.totalCommitted - winnerForcedPreflop),
        soleWinner.totalCommitted,
        state.potChips,
      );
      if (uncalledVoluntary > 0) {
        soleWinner.stack += uncalledVoluntary;
        soleWinner.totalCommitted -= uncalledVoluntary;
        soleWinner.streetBet = Math.max(0, soleWinner.streetBet - uncalledVoluntary);
        soleWinner.uncalledRefunded += uncalledVoluntary;
        if (soleWinner.stack > 0) soleWinner.allIn = false;
        state.potChips -= uncalledVoluntary;
        pushEvent(state, {
          street: state.street,
          actorId: soleWinner.id,
          actorName: soleWinner.name,
          actorCompass: soleWinner.compass,
          mascotId: soleWinner.mascotId,
          kind: 'uncalled_refund',
          amountChips: uncalledVoluntary,
          message: `Uncalled bet (${fmtUsd(uncalledVoluntary)}) returned to ${soleWinner.name}.`,
        });
      }
      built = {
        pots:
          state.potChips > 0
            ? [
                {
                  potIndex: 0,
                  label: 'Main Pot',
                  amount: state.potChips,
                  eligibleSeatIds: [soleWinner.id],
                },
              ]
            : [],
        uncalledRefund:
          uncalledVoluntary > 0 ? { seatId: soleWinner.id, amount: uncalledVoluntary } : null,
        totalPotChips: state.potChips,
      };
    } else {
      refundUncalledExcessIfAny(state);
      built = buildPokerSidePots(
        state.seats.map((s) => ({
          id: s.id,
          totalCommitted: s.totalCommitted,
          folded: s.folded || s.eliminated,
        })),
      );
    }
  } else {
    // Step 1: Immediately refund any remaining uncalled excess before pot slicing!
    refundUncalledExcessIfAny(state);

    built = buildPokerSidePots(
      state.seats.map((s) => ({
        id: s.id,
        totalCommitted: s.totalCommitted,
        folded: s.folded || s.eliminated,
      })),
    );
  }

  const settledPotTotal = state.potChips;
  const seatCount = state.seats.length;

  // Reveal all remaining non-folded hands at showdown
  if (wasShowdown) {
    state.street = 'showdown';
    for (const s of nonFolded) {
      s.revealedAtShowdown = true;
    }
    if (nonFolded.length > 0) {
      setLastBeat(
        state,
        nonFolded[0],
        'showdown_table',
        'Showdown — hands tabled',
      );
    }
  }

  // Evaluate showdown hands once
  const evalScores = new Map<string, ReturnType<typeof evaluatePokerHand>>();
  if (wasShowdown) {
    for (const s of nonFolded) {
      evalScores.set(s.id, evaluatePokerHand([...s.holeCards, ...state.communityCards]));
    }
  }

  const fmtRankShort = (rk: number): string => {
    if (rk === 14) return 'A';
    if (rk === 13) return 'K';
    if (rk === 12) return 'Q';
    if (rk === 11) return 'J';
    return String(rk);
  };
  const formatSpecificHeadlineHand = (seat: PokerSeat): string | undefined => {
    const ev = evalScores.get(seat.id);
    if (!ev) return undefined;
    const all = [...seat.holeCards, ...state.communityCards];
    if (all.length < 5) return ev.categoryLabel;
    const best5Ids = new Set(getBestPokerFiveCardIds(all));
    const best5 = all.filter((c) => best5Ids.has(c.id)).sort((a, b) => b.rank - a.rank);
    const counts = new Map<number, number>();
    for (const c of best5) counts.set(c.rank, (counts.get(c.rank) ?? 0) + 1);
    const groups = Array.from(counts.entries()).sort((a, b) =>
      b[1] !== a[1] ? b[1] - a[1] : b[0] - a[0],
    );
    const fmtRankPlural = (rk: number): string =>
      rk === 14 ? 'Aces' : rk === 13 ? 'Kings' : rk === 12 ? 'Queens' : rk === 11 ? 'Jacks' : `${rk}s`;
    switch (ev.category) {
      case 'straight_flush': {
        const isWheel = best5.some((c) => c.rank === 14) && best5.some((c) => c.rank === 2);
        if (!isWheel && best5[0]?.rank === 14) return 'Royal Flush';
        return `${isWheel ? '5' : fmtRankShort(best5[0].rank)}-High Straight Flush`;
      }
      case 'four_of_a_kind':
        return `Four ${fmtRankPlural(groups[0][0])}`;
      case 'full_house':
        return `Full House (${fmtRankPlural(groups[0][0])} full of ${fmtRankPlural(groups[1][0])})`;
      case 'flush':
        return `${fmtRankShort(best5[0].rank)}-High Flush`;
      case 'straight': {
        const isWheel = best5.some((c) => c.rank === 14) && best5.some((c) => c.rank === 2);
        return `${isWheel ? '5' : fmtRankShort(best5[0].rank)}-High Straight`;
      }
      case 'three_of_a_kind':
        return `Three ${fmtRankPlural(groups[0][0])}`;
      case 'two_pair':
        return `Two Pair (${fmtRankPlural(groups[0][0])} & ${fmtRankPlural(groups[1][0])})`;
      case 'one_pair':
        return `Pair of ${fmtRankPlural(groups[0][0])}`;
      case 'high_card':
      default:
        return best5.length >= 2
          ? `${fmtRankShort(best5[0].rank)}-${fmtRankShort(best5[1].rank)} High`
          : ev.categoryLabel;
    }
  };

  const allWinnerIds = new Set<string>();
  const settledPots: PokerSidePotSpec[] = [];

  for (const pot of built.pots) {
    const eligibleSeats = pot.eligibleSeatIds
      .map((id) => state.seats.find((s) => s.id === id))
      .filter((s): s is PokerSeat => Boolean(s && !s.folded && !s.eliminated));

    let winners: PokerSeat[];
    if (!wasShowdown || eligibleSeats.length <= 1) {
      winners = eligibleSeats.length > 0 ? [eligibleSeats[0]] : nonFolded.slice(0, 1);
    } else {
      let bestScore = -1;
      winners = [];
      for (const s of eligibleSeats) {
        const sc = evalScores.get(s.id)?.score ?? 0;
        if (sc > bestScore) {
          bestScore = sc;
          winners = [s];
        } else if (sc === bestScore) {
          winners.push(s);
        }
      }
    }

    // WSOP/TDA Rule 20: sort tied winners strictly clockwise starting LEFT of the Dealer Button!
    const winnersOrdered = [...winners].sort(
      (a, b) =>
        clockwiseOffsetLeftOfButton(a.seatIndex, state.dealerSeatIndex, seatCount) -
        clockwiseOffsetLeftOfButton(b.seatIndex, state.dealerSeatIndex, seatCount),
    );

    const baseShare = Math.floor(pot.amount / winnersOrdered.length);
    const remainder = pot.amount - baseShare * winnersOrdered.length;
    let oddChipSeatId: string | undefined;

    for (let i = 0; i < winnersOrdered.length; i += 1) {
      const winner = winnersOrdered[i];
      const oddBonus = i < remainder ? 1 : 0;
      if (i === 0 && remainder > 0) {
        oddChipSeatId = winner.id;
      }
      const award = baseShare + oddBonus;
      winner.stack += award;
      winner.wonChipsThisHand += award;
      allWinnerIds.add(winner.id);
    }

    const potSpec: PokerSidePotSpec = {
      potIndex: pot.potIndex,
      label: pot.label,
      amount: pot.amount,
      eligibleSeatIds: [...pot.eligibleSeatIds],
      winnerSeatIds: winnersOrdered.map((w) => w.id),
      ...(oddChipSeatId ? { oddChipSeatId } : {}),
    };
    settledPots.push(potSpec);

    const namesLabel = winnersOrdered.map((w) => w.name).join(' & ');
    const isUncontestedPot = !wasShowdown || eligibleSeats.length <= 1;
    const handLabel =
      !isUncontestedPot && winnersOrdered[0]
        ? formatSpecificHeadlineHand(winnersOrdered[0]) ?? evalScores.get(winnersOrdered[0].id)?.categoryLabel
        : undefined;
    const winLeadPhrase =
      winnersOrdered.length > 1
        ? `${namesLabel} split`
        : winnersOrdered[0]
          ? conjugateSubject(winnersOrdered[0].name, 'win', 'wins')
          : `${namesLabel} wins`;
    pushEvent(state, {
      street: state.street,
      actorId: winnersOrdered[0]?.id ?? 'dealer',
      actorName: namesLabel,
      kind: 'pot_award',
      amountChips: pot.amount,
      message: handLabel
        ? `${winLeadPhrase} ${pot.label} (${fmtUsd(pot.amount)}) with ${handLabel}.`
        : `${namesLabel} collected ${pot.label} (${fmtUsd(pot.amount)}) uncontested.`,
    });
  }

  for (const winnerId of allWinnerIds) {
    const seat = state.seats.find((s) => s.id === winnerId);
    if (seat) {
      seat.handsWon += 1;
    }
  }

  // Zero out live middle pot & street bets now that every chip is returned to stacks
  state.potChips = 0;
  state.settledPotChips = settledPotTotal;
  for (const s of state.seats) {
    s.streetBet = 0;
    s.allIn = false;
    if (s.stack === 0) {
      s.eliminated = true;
    }
  }
  state.sidePots = settledPots;
  state.activeSeatIndex = null;
  state.allInRunout = null; // Hand settled; postHandXRay takes over!

  const aliveSeats = state.seats.filter((s) => s.stack > 0);
  state.phase = aliveSeats.length <= 1 ? 'match_over' : 'hand_over';

  const winnerList = Array.from(allWinnerIds);
  state.postHandXRay = buildPostHandXRay(
    state,
    settledPots,
    winnerList,
    wasShowdown,
    settledPotTotal,
  );

  const primaryWinner = state.seats.find((s) => s.id === winnerList[0]);
  const primaryLabel =
    wasShowdown && primaryWinner ? formatSpecificHeadlineHand(primaryWinner) : undefined;

  if (state.phase === 'match_over' && aliveSeats.length === 1) {
    const champ = aliveSeats[0];
    state.headline = `${conjugateSubject(champ.name, 'Win', 'Wins')} the Table (${fmtUsd(champ.stack)})!`;
  } else if (winnerList.length > 1) {
    const firstPotWinners = settledPots[0]?.winnerSeatIds ?? [];
    const allPotsSameWinners =
      settledPots.length > 0 &&
      settledPots.every((p) => {
        const pw = p.winnerSeatIds ?? [];
        return pw.length === firstPotWinners.length && pw.every((id, i) => id === firstPotWinners[i]);
      });
    const isPureSplitPot = allPotsSameWinners && firstPotWinners.length > 1;
    const names = winnerList
      .map((id) => state.seats.find((s) => s.id === id)?.name ?? id)
      .join(' & ');
    if (isPureSplitPot) {
      state.headline = `Split Pot (${fmtUsd(settledPotTotal)}) — ${names}${primaryLabel ? ` (${primaryLabel})` : ''}`;
    } else {
      const potSummaries = settledPots.map((p) => {
        const pWinners = (p.winnerSeatIds ?? [])
          .map((id) => state.seats.find((s) => s.id === id)?.name ?? id)
          .join(' & ');
        const tag = p.potIndex === 0 ? 'Main' : `Side ${p.potIndex}`;
        return (p.winnerSeatIds?.length ?? 0) > 1
          ? `${tag} split (${pWinners})`
          : `${tag}: ${pWinners}`;
      });
      state.headline = `Main & Side Pots (${fmtUsd(settledPotTotal)}) — ${potSummaries.join('; ')}`;
    }
  } else if (primaryWinner) {
    state.headline = primaryLabel
      ? `${conjugateSubject(primaryWinner.name, 'Win', 'Wins')} ${fmtUsd(settledPotTotal)} with ${primaryLabel}`
      : `${conjugateSubject(primaryWinner.name, 'Take', 'Takes')} ${fmtUsd(settledPotTotal)} uncontested`;
  } else {
    state.headline = `Hand ${state.handNumber} Complete`;
  }

  state.detail = state.seats
    .map((s) => `${s.name}: ${fmtUsd(s.stack)}`)
    .join(' • ');

  pushEvent(state, {
    street: state.street,
    actorId: primaryWinner?.id ?? 'dealer',
    actorName: primaryWinner?.name ?? 'Dealer',
    kind: 'hand_end',
    amountChips: settledPotTotal,
    message: `${state.headline} • ${state.detail}`,
  });
}

/**
 * Transitions cleanly after a betting round completes:
 * - 1 survivor -> immediate fold-win settlement
 * - River done -> immediate showdown settlement
 * - <= 1 non-folded seat with chips behind -> refund uncalled excess, table hole cards, lock `all_in_runout`!
 * - Otherwise -> burn & deal next street, reset street betting, set first-to-act left of Dealer Button!
 */
function advanceAfterBettingRound(state: PokerState): void {
  const nonFolded = getNonFoldedSeats(state);

  // Case 1: Everyone else folded -> uncontested fold win!
  if (nonFolded.length <= 1) {
    settlePokerHand(state, false);
    return;
  }

  // Refund any uncalled excess immediately before entering next street / runout / showdown
  refundUncalledExcessIfAny(state);

  // Case 2: River betting just closed -> immediate showdown!
  if (state.street === 'river') {
    settlePokerHand(state, true);
    return;
  }

  // Case 3: All-in runout locked (>= 2 non-folded seats AND <= 1 non-folded seat with stack > 0)
  const withChips = getCanActSeats(state);
  if (withChips.length <= 1) {
    state.phase = 'all_in_runout';
    state.activeSeatIndex = null;
    resetStreetBettingCounters(state);
    for (const s of nonFolded) {
      s.revealedAtShowdown = true;
    }
    state.allInRunout = computeAllInRunoutTelemetry(state);
    const humanSeat = state.seats.find((s) => s.isHuman);
    const exactLockEq =
      humanSeat && state.allInRunout ? state.allInRunout.seatEquities[humanSeat.id] : undefined;
    if (exactLockEq !== undefined && state.xRayCheckpoints.length > 0) {
      state.xRayCheckpoints[state.xRayCheckpoints.length - 1].humanEquityPct = Math.max(
        0,
        Math.min(100, round1(exactLockEq)),
      );
    }
    pushEvent(state, {
      street: state.street,
      actorId: nonFolded[0].id,
      actorName: nonFolded.map((s) => s.name).join(' vs '),
      kind: 'all_in_table',
      actionBeat: 'showdown_table',
      message: `All-in! Cards tabled (${nonFolded.map((s) => `${s.name} ${s.holeCards.map(formatCardCode).join('')}`).join(' vs ')}).`,
    });
    setLastBeat(state, nonFolded[0], 'showdown_table', 'All-in — hole cards tabled!');
    state.headline = `All-In Runout — ${fmtUsd(state.potChips)} Pot`;
    state.detail = 'Hole cards tabled! Dealing remaining community cards.';

    if (state.config.autoRunout) {
      while (state.phase === 'all_in_runout') {
        advanceOneRunoutStreet(state);
      }
    }
    return;
  }

  // Case 4: Live betting continues on the next street
  resetStreetBettingCounters(state);
  dealNextCommunityStreet(state);
  refreshLiveSidePots(state);

  // Postflop first-to-act is strictly the first active seat with chips clockwise LEFT of Dealer Button
  // (Works identically for 2P Heads-Up where BB is left of Button, and 3-6P where SB/first active is left of Button!)
  state.activeSeatIndex = findNextMatchingSeat(
    state.seats,
    state.dealerSeatIndex,
    (s) => !s.eliminated && !s.folded && !s.allIn && s.stack > 0,
  );
  state.allInRunout = null;

  const nextActor = state.activeSeatIndex !== null ? state.seats[state.activeSeatIndex] : undefined;
  state.headline = `${state.street.toUpperCase()} — ${fmtUsd(state.potChips)} Pot`;
  state.detail = nextActor
    ? `${conjugateSubject(nextActor.name, 'Act', 'Acts')} first on the ${state.street}.`
    : 'Action ready.';
}

function advanceOneRunoutStreet(state: PokerState): void {
  if (state.phase !== 'all_in_runout') return;
  dealNextCommunityStreet(state);
  if (state.street === 'river') {
    settlePokerHand(state, true);
    return;
  }
  state.allInRunout = computeAllInRunoutTelemetry(state);
  // Upgrade the just-dealt street X-Ray checkpoint with exact all-in equity when available
  const human = state.seats.find((s) => s.isHuman);
  const exactHumanEq =
    human && state.allInRunout ? state.allInRunout.seatEquities[human.id] : undefined;
  if (exactHumanEq !== undefined && state.xRayCheckpoints.length > 0) {
    state.xRayCheckpoints[state.xRayCheckpoints.length - 1].humanEquityPct = Math.max(
      0,
      Math.min(100, round1(exactHumanEq)),
    );
  }
  state.headline = `All-In ${state.street.toUpperCase()} — ${fmtUsd(state.potChips)} Pot`;
  state.detail = `Board: ${state.communityCards.map(formatCardCode).join(' ')}`;
}

// ============================================================================
// Hand Dealing & Initialization
// ============================================================================

function dealNewPokerHand(
  config: ResolvedPokerHoldemConfig,
  existingSeats: PokerSeat[] | null,
  handNumber: number,
  dealerSeatIndex: number,
  humanName: string,
  prevSeedState: number,
  presetDeck?: readonly Card[],
  anchorBigBlindSeatIndex?: number,
): PokerState {
  const rng = createGameRng(config.seed, handNumber, 0x504f4b45);
  const deck = presetDeck
    ? validatePresetDeck(presetDeck)
    : physicalShuffleDeck(createPokerStandardDeck(), rng);

  const seats: PokerSeat[] = existingSeats
    ? existingSeats.map((s) => ({
        ...s,
        startingHandStack: s.stack,
        holeCards: [],
        streetBet: 0,
        totalCommitted: 0,
        uncalledRefunded: 0,
        folded: s.stack <= 0,
        allIn: false,
        eliminated: s.stack <= 0,
        hasActedThisStreet: false,
        lastActedBet: null,
        revealedAtShowdown: false,
        lastAction: undefined,
        wonChipsThisHand: 0,
      }))
    : Array.from({ length: config.playerCount }, (_, idx) => {
        const isHuman = idx === 0;
        const mascotId = isHuman ? undefined : config.opponents[idx - 1];
        const mascot = mascotId ? getMascotDef(mascotId) : undefined;
        const stack = config.startingStacks?.[idx] ?? config.startingStack;
        return {
          id: isHuman ? 'human' : `cpu-${idx}`,
          seatIndex: idx,
          compass: resolveSeatCompass6Max(idx, config.playerCount),
          name: isHuman ? humanName : (mascot?.name ?? `Rival ${idx}`),
          isHuman,
          mascotId,
          stack,
          startingHandStack: stack,
          holeCards: [],
          streetBet: 0,
          totalCommitted: 0,
          uncalledRefunded: 0,
          folded: stack <= 0,
          allIn: false,
          eliminated: stack <= 0,
          hasActedThisStreet: false,
          lastActedBet: null,
          revealedAtShowdown: false,
          wonChipsThisHand: 0,
          handsWon: 0,
        };
      });

  const tableTotalChips = seats.reduce((sum, s) => sum + s.stack, 0);
  const inHandSeats = seats.filter((s) => !s.eliminated);
  if (inHandSeats.length < 2) {
    throw new Error('Cannot deal Texas Hold\'em hand with fewer than 2 players having chips.');
  }

  // Exact WSOP/TDA Rule 34 Blind & Button Positioning:
  // - On Hand 2+ (`anchorBigBlindSeatIndex !== undefined`): anchor Big Blind strictly 1 surviving seat
  //   clockwise from the previous hand's Big Blind so NO survivor ever skips BB or posts BB twice in a row!
  //   * Entering/in 2P Heads-Up: BB is the anchored survivor (never previous BB), Dealer/SB is the other survivor.
  //   * In 3-6P: SB sits immediately counter-clockwise behind BB, and Dealer sits immediately behind SB.
  // - On Hand 1 (`anchorBigBlindSeatIndex === undefined`): anchor from `dealerSeatIndex`.
  const isHeadsUp = inHandSeats.length === 2;
  let validDealer: number;
  let smallBlindSeatIndex: number;
  let bigBlindSeatIndex: number;

  if (anchorBigBlindSeatIndex !== undefined) {
    bigBlindSeatIndex = !seats[anchorBigBlindSeatIndex]?.eliminated
      ? anchorBigBlindSeatIndex
      : (findNextMatchingSeat(seats, anchorBigBlindSeatIndex, (s) => !s.eliminated) ??
        inHandSeats[0].seatIndex);
    if (isHeadsUp) {
      validDealer =
        findPrevMatchingSeat(seats, bigBlindSeatIndex, (s) => !s.eliminated) ?? bigBlindSeatIndex;
      smallBlindSeatIndex = validDealer;
    } else {
      smallBlindSeatIndex =
        findPrevMatchingSeat(seats, bigBlindSeatIndex, (s) => !s.eliminated) ?? bigBlindSeatIndex;
      validDealer =
        findPrevMatchingSeat(seats, smallBlindSeatIndex, (s) => !s.eliminated) ??
        smallBlindSeatIndex;
    }
  } else {
    validDealer = !seats[dealerSeatIndex]?.eliminated
      ? dealerSeatIndex
      : (findNextMatchingSeat(seats, dealerSeatIndex, (s) => !s.eliminated) ??
        inHandSeats[0].seatIndex);
    smallBlindSeatIndex = isHeadsUp
      ? validDealer
      : (findNextMatchingSeat(seats, validDealer, (s) => !s.eliminated) ?? validDealer);
    bigBlindSeatIndex =
      findNextMatchingSeat(seats, smallBlindSeatIndex, (s) => !s.eliminated) ?? smallBlindSeatIndex;
  }

  // Deal 2 hole cards round-robin clockwise starting LEFT of the Dealer Button!
  // (In 2P Heads-Up, left of Button is BB; in 3-6P, left of Button is SB — exact WSOP/TDA Rule 2!)
  const firstDealSeatIdx =
    findNextMatchingSeat(seats, validDealer, (s) => !s.eliminated) ?? validDealer;
  const orderedActiveIndices: number[] = [];
  for (let offset = 0; offset < seats.length; offset += 1) {
    const idx = (firstDealSeatIdx + offset) % seats.length;
    if (!seats[idx].eliminated) {
      orderedActiveIndices.push(idx);
    }
  }
  const { hands, remainingStock } = dealRoundRobinClockwise(
    deck,
    orderedActiveIndices.length,
    2,
    0,
  );
  for (let i = 0; i < orderedActiveIndices.length; i += 1) {
    seats[orderedActiveIndices[i]].holeCards = hands[i];
  }

  const state: PokerState = {
    config,
    handNumber,
    phase: 'betting',
    street: 'preflop',
    seats,
    dealerSeatIndex: validDealer,
    smallBlindSeatIndex,
    bigBlindSeatIndex,
    activeSeatIndex: null,
    deck: remainingStock,
    burned: [],
    communityCards: [],
    potChips: 0,
    settledPotChips: 0,
    tableTotalChips,
    currentBet: 0,
    minRaiseIncrement: config.bigBlind,
    lastFullRaiseBet: 0,
    lastFullRaiseSeatId: null,
    actedSinceLastFullRaise: [],
    streetRaiseCount: 0,
    sidePots: [],
    lastBeat: null,
    allInRunout: null,
    postHandXRay: null,
    lastRejection: null,
    history: [],
    xRayCheckpoints: [],
    humanTempoEmaMs: 1600,
    consecutiveAiActions: 0,
    seedState: advanceSeedState(
      prevSeedState || rng.getState(),
      config.seed,
      (handNumber ^ 0x504f4b45) >>> 0,
    ),
    headline: `Hand ${handNumber} — No-Limit Hold'em`,
    detail: `Blinds ${fmtUsd(config.smallBlind)}/${fmtUsd(config.bigBlind)}.`,
  };

  pushEvent(state, {
    street: 'preflop',
    actorId: seats[validDealer].id,
    actorName: seats[validDealer].name,
    actorCompass: seats[validDealer].compass,
    mascotId: seats[validDealer].mascotId,
    kind: 'deal',
    actionBeat: 'cup_peek',
    message: `Hand ${handNumber} dealt (${inHandSeats.length}-handed, Blinds ${fmtUsd(config.smallBlind)}/${fmtUsd(config.bigBlind)}).`,
  });

  // Optional Antes (do not count toward streetBet / currentBet)
  if (config.ante > 0) {
    for (const idx of orderedActiveIndices) {
      const s = state.seats[idx];
      const posted = commitChips(s, state, config.ante, false);
      if (posted > 0) {
        pushEvent(state, {
          street: 'preflop',
          actorId: s.id,
          actorName: s.name,
          actorCompass: s.compass,
          mascotId: s.mascotId,
          kind: 'ante',
          actionBeat: s.allIn ? 'all_in_shove' : 'chip_push_bet',
          amountChips: posted,
          message: `${conjugateSubject(s.name, 'post', 'posts')} ${fmtUsd(posted)} ante${s.allIn ? ' (all-in)' : ''}.`,
        });
      }
    }
  }

  // Post Small Blind (handles short-stack all-in cleanly; never emits bogus $0 blind if busted on ante!)
  const sbSeat = state.seats[smallBlindSeatIndex];
  const sbPosted = commitChips(sbSeat, state, config.smallBlind, true);
  if (sbPosted > 0) {
    pushEvent(state, {
      street: 'preflop',
      actorId: sbSeat.id,
      actorName: sbSeat.name,
      actorCompass: sbSeat.compass,
      mascotId: sbSeat.mascotId,
      kind: 'small_blind',
      actionBeat: sbSeat.allIn ? 'all_in_shove' : 'chip_push_bet',
      amountChips: sbPosted,
      message: `${conjugateSubject(sbSeat.name, 'post', 'posts')} Small Blind ${fmtUsd(sbPosted)}${sbSeat.allIn ? ' (all-in)' : ''}.`,
    });
  }

  // Post Big Blind (handles short-stack all-in cleanly; never emits bogus $0 blind if busted on ante!)
  const bbSeat = state.seats[bigBlindSeatIndex];
  const bbPosted = commitChips(bbSeat, state, config.bigBlind, true);
  if (bbPosted > 0) {
    pushEvent(state, {
      street: 'preflop',
      actorId: bbSeat.id,
      actorName: bbSeat.name,
      actorCompass: bbSeat.compass,
      mascotId: bbSeat.mascotId,
      kind: 'big_blind',
      actionBeat: bbSeat.allIn ? 'all_in_shove' : 'chip_push_bet',
      amountChips: bbPosted,
      message: `${conjugateSubject(bbSeat.name, 'post', 'posts')} Big Blind ${fmtUsd(bbPosted)}${bbSeat.allIn ? ' (all-in)' : ''}.`,
    });
  }

  // Preflop opening bet level:
  // If >= 2 players still have chips behind, TDA bring-in is full bigBlind;
  // if <= 1 player has chips behind (short blind heads-up), currentBet is max(sbPosted, bbPosted).
  const canActAfterBlinds = getCanActSeats(state);
  const maxPostedBlind = Math.max(sbPosted, bbPosted);
  state.currentBet =
    canActAfterBlinds.length >= 2
      ? Math.max(config.bigBlind, maxPostedBlind)
      : maxPostedBlind;
  state.lastFullRaiseBet = state.currentBet;
  state.minRaiseIncrement = config.bigBlind;
  state.actedSinceLastFullRaise = []; // Blinds are forced, NOT voluntary actions (preserves BB live option!)

  refreshLiveSidePots(state);
  recordXRayCheckpoint(state, seats[validDealer].id, seats[validDealer].name, 'deal', 'Deal');
  setLastBeat(
    state,
    seats[validDealer],
    'cup_peek',
    `Hand ${handNumber} dealt — ${fmtUsd(config.smallBlind)}/${fmtUsd(config.bigBlind)}`,
  );

  // Check if short blinds immediately closed preflop action (e.g., 2P SB all-in for 5 vs BB 20)
  if (isBettingRoundComplete(state)) {
    advanceAfterBettingRound(state);
    return state;
  }

  // Exact Preflop First-to-Act:
  // - 2P Heads-Up: Button (SB) acts FIRST preflop!
  // - 3-6P: UTG (first active seat with chips clockwise left of BB) acts FIRST preflop!
  if (isHeadsUp) {
    state.activeSeatIndex =
      !sbSeat.allIn && sbSeat.stack > 0
        ? smallBlindSeatIndex
        : findNextActorSeatIndex(state, smallBlindSeatIndex);
  } else {
    state.activeSeatIndex = findNextActorSeatIndex(state, bigBlindSeatIndex);
  }

  const firstActor =
    state.activeSeatIndex !== null ? state.seats[state.activeSeatIndex] : undefined;
  state.headline = `Hand ${handNumber} • Blinds ${fmtUsd(config.smallBlind)}/${fmtUsd(config.bigBlind)}`;
  state.detail = firstActor
    ? `${conjugateSubject(firstActor.name, 'Act', 'Acts')} first preflop.`
    : 'Action ready.';

  return state;
}

export function createInitialPokerState(
  config: PokerHoldemConfig,
  humanName = 'You',
): PokerState {
  const resolved = resolveConfig(config);
  const initialDealer = resolved.initialDealerSeatIndex ?? 0;
  return dealNewPokerHand(
    resolved,
    null,
    1,
    initialDealer,
    humanName,
    0,
    config.presetDeck,
  );
}

// ============================================================================
// Core State Reducer: applyPokerAction
// ============================================================================

export function applyPokerAction(
  state: PokerState,
  action: PokerAction,
  options?: ApplyPokerActionOptions,
): PokerState {
  const validation = validatePokerAction(state, action);
  if (!validation.valid) {
    const rejected = structuredClone(state);
    rejected.lastRejection = {
      actorId: 'actorId' in action ? action.actorId : 'table',
      reason: validation.reason ?? 'Illegal poker action.',
      seq: state.history.length + 1,
    };
    return rejected;
  }

  const next = structuredClone(state);
  next.lastRejection = null;

  if (action.type === 'START_NEXT_HAND') {
    // WSOP/TDA Rule 34: advance BB strictly 1 surviving seat clockwise from previous BB
    // so no survivor ever posts BB twice in a row (including 3P->2P Dealer bust) or skips BB!
    const nextBigBlind =
      findNextMatchingSeat(next.seats, next.bigBlindSeatIndex, (s) => s.stack > 0) ?? 0;
    const humanName = next.seats.find((s) => s.isHuman)?.name ?? 'You';
    const nextHand = dealNewPokerHand(
      next.config,
      next.seats,
      next.handNumber + 1,
      next.dealerSeatIndex,
      humanName,
      next.seedState,
      options?.presetDeck,
      nextBigBlind,
    );
    nextHand.humanTempoEmaMs = next.humanTempoEmaMs;
    return nextHand;
  }

  if (action.type === 'ADVANCE_RUNOUT') {
    advanceOneRunoutStreet(next);
    return next;
  }

  const actorIdx = next.activeSeatIndex!;
  const actor = next.seats[actorIdx];
  const legal = getPokerLegalActions(next, actorIdx);
  const potBefore = next.potChips;
  const toCallBefore = legal.toCallChips;

  const evalNow =
    actor.holeCards.length === 2 && next.communityCards.length >= 3
      ? evaluatePokerHand([...actor.holeCards, ...next.communityCards])
      : undefined;
  const boardEvalNow =
    next.communityCards.length >= 3 ? evaluatePokerHand(next.communityCards) : undefined;

  if (actor.isHuman) {
    next.consecutiveAiActions = 0;
  } else {
    next.consecutiveAiActions += 1;
  }

  let eventKind: PokerEventKind;
  let amountAdded = 0;
  let raiseToVal: number | undefined;
  let beatHeadline = '';

  switch (action.type) {
    case 'FOLD': {
      actor.folded = true;
      actor.hasActedThisStreet = true;
      syncActedSinceLastFullRaise(next);
      eventKind = 'fold';
      beatHeadline = `${conjugateSubject(actor.name, 'Fold', 'Folds')}`;
      break;
    }

    case 'CHECK': {
      actor.hasActedThisStreet = true;
      actor.lastActedBet = actor.streetBet;
      syncActedSinceLastFullRaise(next, actor.id);
      eventKind = 'check';
      beatHeadline = `${conjugateSubject(actor.name, 'Check', 'Checks')}`;
      break;
    }

    case 'CALL': {
      amountAdded = commitChips(actor, next, legal.toCallChips, true);
      actor.hasActedThisStreet = true;
      actor.lastActedBet = actor.streetBet;
      syncActedSinceLastFullRaise(next, actor.id);
      eventKind = actor.allIn ? 'all_in' : 'call';
      beatHeadline = actor.allIn
        ? `${actor.name} All-In Call (${fmtUsd(amountAdded)})`
        : `${conjugateSubject(actor.name, 'Call', 'Calls')} ${fmtUsd(amountAdded)}`;
      break;
    }

    case 'BET': {
      const prevCurrent = next.currentBet;
      const targetTotal = action.amount;
      const needed = targetTotal - actor.streetBet;
      amountAdded = commitChips(actor, next, needed, true);
      actor.hasActedThisStreet = true;
      const newTotal = actor.streetBet;
      actor.lastActedBet = newTotal;
      const deltaFromCurrent = newTotal - prevCurrent;
      next.currentBet = newTotal;
      next.streetRaiseCount += 1;

      if (deltaFromCurrent >= next.minRaiseIncrement) {
        next.minRaiseIncrement = deltaFromCurrent;
        next.lastFullRaiseBet = newTotal;
        next.lastFullRaiseSeatId = actor.id;
      }
      // TDA Rule 43 & 47: Short all-in opening bet (< bigBlind) keeps minRaiseIncrement unchanged
      // and never reopens betting for players who already checked unless cumulative shoves reach >= minRaiseIncrement!
      syncActedSinceLastFullRaise(next, actor.id);

      raiseToVal = newTotal;
      eventKind = actor.allIn ? 'all_in' : 'bet';
      beatHeadline = actor.allIn
        ? `${conjugateSubject(actor.name, 'Shove', 'Shoves')} All-In (${fmtUsd(newTotal)})`
        : `${conjugateSubject(actor.name, 'Bet', 'Bets')} ${fmtUsd(newTotal)}`;
      break;
    }

    case 'RAISE': {
      const prevCurrent = next.currentBet;
      const targetTotal = action.raiseTo;
      const needed = targetTotal - actor.streetBet;
      amountAdded = commitChips(actor, next, needed, true);
      actor.hasActedThisStreet = true;
      const newTotal = actor.streetBet;
      actor.lastActedBet = newTotal;
      const deltaFromCurrent = newTotal - prevCurrent;
      next.currentBet = newTotal;
      next.streetRaiseCount += 1;

      if (deltaFromCurrent >= next.minRaiseIncrement) {
        // Full raise: updates minRaiseIncrement and reopens action for everyone else!
        next.minRaiseIncrement = deltaFromCurrent;
        next.lastFullRaiseBet = newTotal;
        next.lastFullRaiseSeatId = actor.id;
      }
      // TDA Rule 43 & 47: Short all-in (< minRaiseIncrement) NEVER inflates minRaiseIncrement,
      // and syncActedSinceLastFullRaise reopens ONLY prior actors facing >= minRaiseIncrement
      // above their own lastActedBet (blocking intervening callers who face < minRaiseIncrement!).
      syncActedSinceLastFullRaise(next, actor.id);

      raiseToVal = newTotal;
      eventKind = actor.allIn ? 'all_in' : prevCurrent === 0 ? 'bet' : 'raise';
      beatHeadline = actor.allIn
        ? `${conjugateSubject(actor.name, 'Shove', 'Shoves')} All-In (${fmtUsd(newTotal)})`
        : prevCurrent === 0
          ? `${conjugateSubject(actor.name, 'Bet', 'Bets')} ${fmtUsd(newTotal)}`
          : `${conjugateSubject(actor.name, 'Raise', 'Raises')} to ${fmtUsd(newTotal)}`;
      break;
    }

    case 'ALL_IN': {
      const prevCurrent = next.currentBet;
      amountAdded = commitChips(actor, next, actor.stack, true);
      actor.hasActedThisStreet = true;
      const newTotal = actor.streetBet;
      actor.lastActedBet = newTotal;

      if (newTotal > prevCurrent) {
        const deltaFromCurrent = newTotal - prevCurrent;
        next.currentBet = newTotal;
        next.streetRaiseCount += 1;

        if (deltaFromCurrent >= next.minRaiseIncrement) {
          next.minRaiseIncrement = deltaFromCurrent;
          next.lastFullRaiseBet = newTotal;
          next.lastFullRaiseSeatId = actor.id;
        }
        raiseToVal = newTotal;
      }
      // TDA Rule 43 & 47: Reopens ONLY seats whose (currentBet - lastActedBet) >= minRaiseIncrement!
      syncActedSinceLastFullRaise(next, actor.id);

      eventKind = 'all_in';
      beatHeadline = `${actor.name} All-In (${fmtUsd(newTotal)})`;
      break;
    }
  }

  const actionBeat = resolvePokerActionBeat(
    action.type === 'CALL' && !actor.allIn ? 'call' : eventKind,
    actor.mascotId,
    actor.allIn,
  );

  actor.lastAction = {
    kind: eventKind,
    street: next.street,
    ...(amountAdded > 0 ? { amountChips: amountAdded } : {}),
    ...(raiseToVal !== undefined ? { raiseToChips: raiseToVal } : {}),
    actionBeat,
  };

  const isAggressive = eventKind === 'bet' || eventKind === 'raise' || (eventKind === 'all_in' && raiseToVal !== undefined);
  const isVoluntaryPreflop =
    next.street === 'preflop' &&
    (eventKind === 'call' || eventKind === 'bet' || eventKind === 'raise' || eventKind === 'all_in');

  pushEvent(next, {
    street: next.street,
    actorId: actor.id,
    actorName: actor.name,
    actorCompass: actor.compass,
    mascotId: actor.mascotId,
    kind: eventKind,
    actionBeat,
    ...(amountAdded > 0 ? { amountChips: amountAdded } : {}),
    ...(raiseToVal !== undefined ? { raiseToChips: raiseToVal } : {}),
    ...(options?.timing ? { timing: options.timing } : {}),
    meta: {
      ...(options?.intent ?? {}),
      handCategoryAtAction: evalNow?.category,
      handScoreAtAction: evalNow?.score,
      boardScoreAtAction: boardEvalNow?.score,
      toCallBeforeAction: toCallBefore,
      potBeforeAction: potBefore,
      isAggressive,
      isVoluntaryPreflop,
    },
    message: `${beatHeadline}.`,
  });

  setLastBeat(
    next,
    actor,
    actionBeat,
    beatHeadline,
    amountAdded > 0 ? amountAdded : undefined,
    options?.timing,
  );
  refreshLiveSidePots(next);

  // Record X-Ray checkpoint on impactful actions
  if (isAggressive || eventKind === 'fold' || (eventKind === 'call' && amountAdded >= next.config.bigBlind)) {
    recordXRayCheckpoint(next, actor.id, actor.name, eventKind, beatHeadline);
  }

  // If only 1 non-folded seat still has chips behind (e.g., short all-in BB after others folded),
  // clamp currentBet to the highest actual live opponent streetBet so the sole actor never pays ghost chips!
  const remainingCanAct = getCanActSeats(next);
  if (remainingCanAct.length === 1) {
    const cap = getEffectiveCapForSoleActor(next, remainingCanAct[0].id);
    if (cap < next.currentBet) {
      next.currentBet = cap;
    }
  }

  // Advance turn or close street!
  if (isBettingRoundComplete(next)) {
    advanceAfterBettingRound(next);
  } else {
    next.activeSeatIndex = findNextActorSeatIndex(next, actorIdx);
    const nextActor =
      next.activeSeatIndex !== null ? next.seats[next.activeSeatIndex] : undefined;
    next.headline = beatHeadline;
    next.detail = nextActor
      ? `Pot ${fmtUsd(next.potChips)} • ${conjugateSubject(nextActor.name, 'Act', 'Acts')} next.`
      : `Pot ${fmtUsd(next.potChips)}`;
  }

  return next;
}

// ============================================================================
// Broadcast Snapshot & 3D Scene Visual Bridge Builders
// ============================================================================

export function buildSuggestedRaiseChips(
  potChips: number,
  currentBet: number,
  toCallChips: number,
  minRaiseToChips: number,
  maxRaiseToChips: number,
  canRaise: boolean,
): number[] {
  if (!canRaise || maxRaiseToChips <= 0 || minRaiseToChips <= 0) return [];
  if (minRaiseToChips >= maxRaiseToChips) return [maxRaiseToChips];

  const effectivePot = Math.max(1, potChips + toCallChips);
  const rawPresets = [
    minRaiseToChips,
    currentBet + Math.round(effectivePot * 0.5),
    currentBet + effectivePot,
    maxRaiseToChips,
  ];

  const unique = new Set<number>();
  for (const raw of rawPresets) {
    const snapped = snapChipBetAmount(raw, minRaiseToChips, maxRaiseToChips);
    if (snapped >= minRaiseToChips && snapped <= maxRaiseToChips) {
      unique.add(snapped);
    }
  }
  // Always ensure minRaise and all-in are reachable when distinct
  unique.add(minRaiseToChips);
  unique.add(maxRaiseToChips);

  return Array.from(unique).sort((a, b) => a - b);
}

/**
 * Projects live `PokerState` 1:1 into `PokerBlackjackSceneVisualBridge` for the 3D table & props rig.
 */
export function toPokerBlackjackSceneVisual(
  state: PokerState,
  heroSqueezeProgress = 0,
): PokerBlackjackSceneVisualBridge {
  const squeeze = clamp01(heroSqueezeProgress);
  const seatBetChips: Partial<Record<SeatCompass6Max, number>> = {};
  const seatStackChips: Partial<Record<SeatCompass6Max, number>> = {};

  for (const seat of state.seats) {
    seatBetChips[seat.compass] = seat.streetBet;
    seatStackChips[seat.compass] = seat.stack;
  }

  const human = state.seats.find((s) => s.isHuman);
  const humanHasLiveCards = Boolean(
    human && !human.eliminated && !human.folded && human.holeCards.length > 0,
  );
  const humanCardsFaceUp = Boolean(
    humanHasLiveCards &&
      human &&
      (squeeze >= 0.7 ||
        human.revealedAtShowdown ||
        state.phase === 'hand_over' ||
        state.phase === 'match_over'),
  );

  const pokerHoleCards =
    humanHasLiveCards && human
      ? human.holeCards.map((c) => ({ ...c, faceUp: humanCardsFaceUp }))
      : [];

  const holeCardSqueeze: Record<string, number> = {};
  if (humanHasLiveCards && human) {
    for (const c of human.holeCards) {
      holeCardSqueeze[c.id] = squeeze;
    }
  }

  // Align 1:1 with PokerBlackjackPropsRig.syncVisualState():
  // `PokerBlackjackPropsRig` renders 4 disjoint physical 3D chip pools:
  //   1) `seatStackChips` (chips behind each player)
  //   2) `seatBetChips` (uncollected current-street bets in front of each player)
  //   3) `pokerPotChips` (collected center Main Pot — previous streets + antes)
  //   4) `pokerSidePots` (collected center Side Pots 1..N)
  // Strictly separating collected center chips (`totalCommitted - streetBet`) from `seatBetChips`
  // guarantees `sum(seatStackChips) + sum(seatBetChips) + pokerPotChips + sum(pokerSidePots) === tableTotalChips`
  // on EVERY SINGLE FRAME across every street, all-in runout, and post-settlement!
  const isLivePot =
    (state.phase === 'betting' || state.phase === 'all_in_runout') && state.potChips > 0;
  let pokerPotChips = 0;
  let pokerSidePots: number[] = [];

  if (isLivePot) {
    if (state.phase === 'all_in_runout') {
      // During all_in_runout all streetBets are 0, so state.sidePots already sums to state.potChips.
      pokerPotChips = state.sidePots.length > 0 ? state.sidePots[0].amount : state.potChips;
      pokerSidePots =
        state.sidePots.length > 1 ? state.sidePots.slice(1).map((p) => p.amount) : [];
    } else {
      const collectedPots = buildLiveAllInAnchoredPots(
        state.seats.map((s) => ({
          id: s.id,
          amount: Math.max(0, s.totalCommitted - s.streetBet),
          allIn: s.allIn,
          folded: s.folded || s.eliminated,
        })),
      );
      pokerPotChips = collectedPots.length > 0 ? collectedPots[0].amount : 0;
      pokerSidePots =
        collectedPots.length > 1 ? collectedPots.slice(1).map((p) => p.amount) : [];
    }
  }

  return {
    mode: 'poker',
    dealerSeat: state.seats[state.dealerSeatIndex]?.compass,
    smallBlindSeat: state.seats[state.smallBlindSeatIndex]?.compass,
    bigBlindSeat: state.seats[state.bigBlindSeatIndex]?.compass,
    pokerPotChips,
    pokerSidePots,
    seatBetChips,
    seatStackChips,
    communityCards: state.communityCards.map((c) => ({ ...c })),
    pokerHoleCards,
    holeCardSqueeze,
  };
}

/**
 * Projects live `PokerState` 1:1 into `PokerBroadcastSnapshot` with strict zero-leak guarantees:
 * - `allInRunout` is STRICTLY `null` whenever betting is live!
 * - `heroPotOdds` strictly reads ONLY Hero's own hole cards + public `communityCards`!
 * - `postHandXRay` is STRICTLY `null` until `hand_over` or `match_over`!
 */
export function toPokerBroadcastSnapshot(
  state: PokerState,
  heroSqueezeProgress = 0,
): PokerBroadcastSnapshot {
  const squeeze = clamp01(heroSqueezeProgress);
  const humanIdx = state.seats.findIndex((s) => s.isHuman);
  const human = humanIdx >= 0 ? state.seats[humanIdx] : undefined;
  const activeSeat =
    state.activeSeatIndex !== null ? state.seats[state.activeSeatIndex] : undefined;

  const isHeroTurn = state.phase === 'betting' && state.activeSeatIndex === humanIdx;
  const heroLegal = isHeroTurn ? getPokerLegalActions(state, humanIdx) : null;

  const heroGesture: PokerHeroGestureContract =
    isHeroTurn && heroLegal
      ? {
          heroSqueezeProgress: squeeze,
          canCheck: heroLegal.canCheck,
          canFold: heroLegal.toCallChips > 0,
          toCallChips: heroLegal.toCallChips,
          minRaiseToChips: heroLegal.minRaiseToChips,
          maxRaiseToChips: heroLegal.maxRaiseToChips,
          canRaise: heroLegal.canRaise,
          suggestedRaiseChips: buildSuggestedRaiseChips(
            state.potChips,
            state.currentBet,
            heroLegal.toCallChips,
            heroLegal.minRaiseToChips,
            heroLegal.maxRaiseToChips,
            heroLegal.canRaise,
          ),
        }
      : {
          heroSqueezeProgress: squeeze,
          canCheck: false,
          canFold: false,
          toCallChips: 0,
          minRaiseToChips: 0,
          maxRaiseToChips: 0,
          canRaise: false,
          suggestedRaiseChips: [],
        };

  let heroPotOdds: PokerPotOddsAndOutsResult | null = null;
  if (
    human &&
    !human.eliminated &&
    !human.folded &&
    human.holeCards.length === 2 &&
    state.phase === 'betting'
  ) {
    const heroToCall = Math.min(human.stack, Math.max(0, state.currentBet - human.streetBet));
    heroPotOdds = computePokerPotOddsAndOuts(
      human.holeCards,
      state.communityCards,
      state.potChips,
      heroToCall,
    );
  }

  // HARD SECURITY INVARIANT: never leak all-in equities while betting is live!
  const allInRunout: PokerAllInRunoutTelemetry | null =
    state.phase === 'all_in_runout' && state.allInRunout
      ? {
          street: state.allInRunout.street,
          exact: state.allInRunout.exact,
          boardsEvaluated: state.allInRunout.boardsEvaluated,
          seatEquities: { ...state.allInRunout.seatEquities },
          seatOuts: Object.fromEntries(
            Object.entries(state.allInRunout.seatOuts).map(([k, cards]) => [
              k,
              cards.map((c) => ({ ...c })),
            ]),
          ),
          seatCategories: { ...state.allInRunout.seatCategories },
        }
      : null;

  const postHandXRay: PokerPostHandXRaySummary | null =
    (state.phase === 'hand_over' || state.phase === 'match_over') && state.postHandXRay
      ? structuredClone(state.postHandXRay)
      : null;

  return {
    handNumber: state.handNumber,
    street: state.street,
    potChips: state.potChips,
    sidePots: state.sidePots.map((p) => ({
      ...p,
      eligibleSeatIds: [...p.eligibleSeatIds],
      ...(p.winnerSeatIds ? { winnerSeatIds: [...p.winnerSeatIds] } : {}),
    })),
    activeSeatId: activeSeat?.id ?? null,
    activeSeatCompass: activeSeat?.compass ?? null,
    lastBeat: state.lastBeat ? structuredClone(state.lastBeat) : null,
    allInRunout,
    heroPotOdds,
    heroGesture,
    postHandXRay,
    sceneVisual: toPokerBlackjackSceneVisual(state, squeeze),
  };
}
