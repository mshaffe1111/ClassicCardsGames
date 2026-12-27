import {
  conjugateSubject,
  getMascotDef,
  getRankShortLabel,
  getSuitSymbol,
  isSecondPersonSubject,
} from '../../core/catalog';
import { mulberry32, type Prng } from '../../core/rng';
import type { Card, DifficultyTier, MascotId, Suit } from '../../core/types';
import {
  advanceSeedState,
  createGameRng,
  dealEntireDeckClockwise,
  physicalShuffleDeck,
} from '../cardPhysicsRng';
import { createStandardDeck } from '../go-fish/rules';
import { getMascotFavoriteSuit, getPersonalityProfile } from '../personalities';

export type HeartsMode = 'classic' | 'jack_diamonds';
export type PassDirection = 'left' | 'right' | 'across' | 'hold';

export interface HeartsConfig {
  mode: HeartsMode;
  opponents: [MascotId, MascotId, MascotId]; // 4P: Human + West, North, East
  difficulty: DifficultyTier;
  targetMode: 'quick' | 'standard' | 'grand'; // Match ends at 50 / 100 / 150 pts; LOWEST score wins!
  /** Optional house rule: true allows playing Q♠ to break Hearts (default false). */
  heartsQueenBreaks?: boolean;
  /** Optional house rule: 'none' skips 3-card passing on every hand (default 'standard'). */
  heartsPassing?: 'standard' | 'none';
  seed?: number;
}

export interface HeartsTrickPlay {
  playerId: string;
  seatIndex: number;
  card: Card;
}

export interface HeartsPlayer {
  id: string;
  name: string;
  isHuman: boolean;
  mascotId?: MascotId;
  hand: Card[];
  capturedCards: Card[]; // Penalty/trick cards won in the current hand
  tricksWonThisHand: number;
  handPoints: number;
  totalScore: number; // Cumulative penalty score — LOWEST wins!
  moonsShot: number;
}

export interface HeartsEvent {
  seq: number;
  actorId: string;
  actorName: string;
  kind: 'deal' | 'pass_cards' | 'play_card' | 'trick_win' | 'trick_claim' | 'shoot_moon' | 'hand_end';
  card?: Card;
  points?: number;
  message: string;
}

export interface HeartsState {
  config: HeartsConfig;
  handNumber: number;
  trickNumber: number; // 1..13
  phase: 'passing' | 'playing' | 'hand_over' | 'match_over';
  passDirection: PassDirection;
  selectedPassCardIds: string[]; // Human's 0..3 selected cards during 'passing'
  newlyReceivedPassCardIds?: string[]; // Incoming 3 passed cards highlighted for human on Trick 1
  activePlayerIndex: number;     // 0=Human(South), 1=West, 2=North, 3=East
  leadPlayerIndex: number;
  players: [HeartsPlayer, HeartsPlayer, HeartsPlayer, HeartsPlayer];
  currentTrick: HeartsTrickPlay[];
  lastCompletedTrick?: {
    plays: HeartsTrickPlay[];
    winnerId: string;
    pointsInTrick: number;
  };
  heartsBroken: boolean;
  publicPlayedCards: Card[];
  knownVoidSuits: Record<string, Partial<Record<Suit, boolean>>>;
  passedCardsBySeat?: Record<string, { recipientId: string; cards: Card[] }>;
  moonShooterId?: string;
  history: HeartsEvent[];
  undosUsed: number;
  seedState: number;
  headline: string;
  detail: string;
}

export type HeartsAction =
  | { type: 'TOGGLE_PASS_CARD'; cardId: string }
  | { type: 'CONFIRM_PASS' }
  | { type: 'PLAY_CARD'; actorId: string; cardId: string }
  | { type: 'CLAIM_REMAINING_TRICKS'; seatIndex?: number }
  | { type: 'START_NEXT_HAND' };

/**
 * Compile-time zero-peeking CPU view: never exposes other seats' Card[] hands!
 */
export interface HeartsCpuPublicView {
  mode: HeartsMode;
  difficulty: DifficultyTier;
  myPlayerId: string;
  mySeatIndex: number;
  mascotId?: MascotId;
  myHand: Card[];
  legalCards: Card[];
  trickNumber: number;
  heartsBroken: boolean;
  currentTrick: HeartsTrickPlay[];
  publicPlayedCards: Card[];
  knownVoidSuits: Record<string, Partial<Record<Suit, boolean>>>;
  myPassedCards?: { recipientId: string; cards: Card[] };
  playerScores: Array<{ id: string; handRawPoints: number; totalScore: number }>;
}

export const TWO_OF_CLUBS_ID = 'clubs-2';
export const QUEEN_OF_SPADES_ID = 'spades-12';
export const JACK_OF_DIAMONDS_ID = 'diamonds-11';

export function getPassDirection(handNumber: number): PassDirection {
  const dirs: PassDirection[] = ['left', 'right', 'across', 'hold'];
  return dirs[(handNumber - 1) % 4];
}

export function getHeartsEndThreshold(targetMode: HeartsConfig['targetMode']): number {
  switch (targetMode) {
    case 'quick':
      return 50;
    case 'grand':
      return 150;
    case 'standard':
    default:
      return 100;
  }
}

export function getRawHeartPenaltyPoints(card: Card): number {
  if (card.id === QUEEN_OF_SPADES_ID) return 13;
  if (card.suit === 'hearts') return 1;
  return 0;
}

function sortHeartsHand(hand: Card[]): Card[] {
  const suitOrder: Record<Suit, number> = { clubs: 0, diamonds: 1, spades: 2, hearts: 3 };
  return [...hand].sort((a, b) =>
    suitOrder[a.suit] !== suitOrder[b.suit]
      ? suitOrder[a.suit] - suitOrder[b.suit]
      : a.rank - b.rank,
  );
}

export function getLegalHeartsCards(state: HeartsState, seatIndex: number): Card[] {
  const hand = state.players[seatIndex].hand;
  if (hand.length === 0) return [];

  // Leading a trick
  if (state.currentTrick.length === 0) {
    if (state.trickNumber === 1) {
      const twoClubs = hand.find((c) => c.id === TWO_OF_CLUBS_ID);
      if (twoClubs) return [twoClubs];
    }
    if (!state.heartsBroken) {
      const nonHearts = hand.filter((c) => c.suit !== 'hearts');
      if (nonHearts.length > 0) return nonHearts;
    }
    return [...hand];
  }

  // Following lead suit
  const leadSuit = state.currentTrick[0].card.suit;
  const matchingSuit = hand.filter((c) => c.suit === leadSuit);
  if (matchingSuit.length > 0) {
    return matchingSuit;
  }

  // Void in lead suit: on Trick 1, cannot dump Hearts or Q♠ unless holding ONLY penalty cards!
  if (state.trickNumber === 1) {
    const nonPenalty = hand.filter(
      (c) => c.suit !== 'hearts' && c.id !== QUEEN_OF_SPADES_ID,
    );
    if (nonPenalty.length > 0) return nonPenalty;
  }

  return [...hand];
}

export function formatHeartsSuitLabel(suit: Suit): string {
  const title = suit.charAt(0).toUpperCase() + suit.slice(1);
  return `${title} (${getSuitSymbol(suit)})`;
}

/**
 * Diagnoses the exact parlor rule violated when a player taps an illegal card in Hearts.
 * Returns null if the card is legal.
 */
export function explainIllegalHeartsCard(
  state: HeartsState,
  seatIndex: number,
  cardId: string,
): string | null {
  const hand = state.players[seatIndex]?.hand ?? [];
  const card = hand.find((c) => c.id === cardId);
  if (!card) {
    return 'Select a card currently in your hand!';
  }

  const legal = getLegalHeartsCards(state, seatIndex);
  if (legal.some((c) => c.id === cardId)) {
    return null;
  }

  // 1. Opening Trick 1 lead without 2♣
  if (state.currentTrick.length === 0) {
    if (state.trickNumber === 1 && hand.some((c) => c.id === TWO_OF_CLUBS_ID)) {
      return 'Must lead the Two of Clubs (2♣) to open Trick 1!';
    }
    if (!state.heartsBroken && card.suit === 'hearts') {
      return state.config.heartsQueenBreaks
        ? 'Cannot lead Hearts until Hearts or Q♠ are broken!'
        : 'Cannot lead Hearts until Hearts are broken!';
    }
    return 'Select a legal highlighted card to lead!';
  }

  // 2. Failing to follow the led suit
  const leadSuit = state.currentTrick[0].card.suit;
  if (card.suit !== leadSuit && hand.some((c) => c.suit === leadSuit)) {
    return `Must follow ${formatHeartsSuitLabel(leadSuit)}!`;
  }

  // 3. Void in Clubs on Trick 1 attempting to drop Hearts or Q♠
  if (
    state.trickNumber === 1 &&
    (card.suit === 'hearts' || card.id === QUEEN_OF_SPADES_ID)
  ) {
    return 'Cannot drop point cards on Trick 1!';
  }

  return 'Select a legal highlighted card from your hand!';
}

/**
 * Verifies 1-Tap Claim Remaining Tricks (TRAM — "The Rest Are Mine") without peeking at secret
 * opponent card splits: returns true iff `seatIndex` is currently on lead (`currentTrick.length === 0`)
 * and holds mathematically unbeatable master cards for EVERY remaining trick across all legal unseen
 * card distributions.
 */
export function canClaimRemainingHeartsTricks(
  state: HeartsState,
  seatIndex = 0,
): boolean {
  if (state.phase !== 'playing') return false;
  if (state.currentTrick.length !== 0) return false;
  if (state.activePlayerIndex !== seatIndex) return false;

  const claimant = state.players[seatIndex];
  if (!claimant || claimant.hand.length === 0) return false;

  const myHand = claimant.hand;
  const otherPlayers = state.players.filter((_, idx) => idx !== seatIndex);
  const unseenPool = otherPlayers.flatMap((p) => p.hand);

  // On Trick 1, if claimant holds 2♣, 2♣ is forced as the opening lead and loses to any unseen Club.
  if (
    state.trickNumber === 1 &&
    myHand.some((c) => c.id === TWO_OF_CLUBS_ID) &&
    unseenPool.some((c) => c.suit === 'clubs')
  ) {
    return false;
  }

  const suits: Suit[] = ['clubs', 'diamonds', 'spades', 'hearts'];
  for (const suit of suits) {
    const mySuitCards = myHand
      .filter((c) => c.suit === suit)
      .sort((a, b) => b.rank - a.rank);
    if (mySuitCards.length === 0) continue;

    const unseenSuitCards = unseenPool
      .filter((c) => c.suit === suit)
      .sort((a, b) => b.rank - a.rank);
    if (unseenSuitCards.length === 0) continue; // All rivals are void in this suit -> every card in suit wins!

    // Bound the max cards of `suit` any single opponent could hold using strictly public hand sizes & void flags
    const eligibleOpps = otherPlayers.filter(
      (o) => o.hand.length > 0 && !state.knownVoidSuits[o.id]?.[suit],
    );
    const maxEligibleHandLen =
      eligibleOpps.length > 0
        ? Math.max(...eligibleOpps.map((o) => o.hand.length))
        : Math.max(0, ...otherPlayers.map((o) => o.hand.length));
    const maxSingleOppSuitCount = Math.min(unseenSuitCards.length, maxEligibleHandLen);
    const highestUnseenRank = unseenSuitCards[0].rank;

    for (let i = 0; i < mySuitCards.length; i += 1) {
      const leadNumber = i + 1;
      // Up to `maxSingleOppSuitCount` leads in this suit, an opponent could still hold `highestUnseenRank`
      if (leadNumber <= maxSingleOppSuitCount && mySuitCards[i].rank <= highestUnseenRank) {
        return false;
      }
    }
  }

  return true;
}

export function chooseCpuPassThree(
  hand: readonly Card[],
  mode: HeartsMode,
  difficulty: DifficultyTier,
  rng: Prng,
  mascotId?: MascotId,
): [string, string, string] {
  if (difficulty === 'relaxed') {
    // Simple casual Pass-3: loosely dumps high cards with substantial randomness; keeps J♦ (-10); no short-suit voiding.
    const casual = [...hand]
      .map((c) => ({
        id: c.id,
        score:
          c.rank +
          (c.id === QUEEN_OF_SPADES_ID ? 12 : 0) -
          (mode === 'jack_diamonds' && c.id === JACK_OF_DIAMONDS_ID ? 14 : 0) +
          rng.next() * 14,
      }))
      .sort((a, b) => b.score - a.score);
    return [casual[0].id, casual[1].id, casual[2].id];
  }

  const isMaster = difficulty === 'master';
  const profile = getPersonalityProfile(mascotId);
  const spadeCount = hand.filter((c) => c.suit === 'spades').length;
  const lowSpadeGuards = hand.filter((c) => c.suit === 'spades' && c.rank < 12).length;
  const suitCounts: Record<Suit, number> = { clubs: 0, diamonds: 0, spades: 0, hearts: 0 };
  for (const c of hand) suitCounts[c.suit] += 1;

  // Bold Moon-chasing mascot tell (Jinx / Beau / Gus): if holding 6+ high control cards, pass 3 lowest non-heart losers!
  const moonControlCount = hand.filter(
    (c) =>
      c.id === QUEEN_OF_SPADES_ID ||
      (c.suit === 'hearts' && c.rank >= 10) ||
      c.rank >= 13,
  ).length;
  if (
    profile &&
    profile.gambleAppetite >= 0.85 &&
    moonControlCount >= (isMaster ? 6 : 8)
  ) {
    const moonDitches = [...hand]
      .map((c) => ({
        id: c.id,
        score:
          (c.suit === 'hearts' || c.id === QUEEN_OF_SPADES_ID ? -50 : 0) + (20 - c.rank),
      }))
      .sort((a, b) => b.score - a.score);
    return [moonDitches[0].id, moonDitches[1].id, moonDitches[2].id];
  }

  const holdsQueenSpades = hand.some((c) => c.id === QUEEN_OF_SPADES_ID);
  const holdsHighSpade = hand.some((c) => c.suit === 'spades' && c.rank >= 13);
  const keepingGuardedSpades =
    spadeCount >= 5 &&
    lowSpadeGuards >= 3 &&
    (holdsQueenSpades || (isMaster && holdsHighSpade));

  const scored = hand.map((c) => {
    let danger: number = c.rank;
    if (c.id === QUEEN_OF_SPADES_ID) {
      danger = spadeCount >= 5 && lowSpadeGuards >= 3 ? 10 : isMaster ? 42 : 28;
    } else if (c.suit === 'spades' && c.rank >= 13) {
      danger =
        isMaster && spadeCount >= 5 && lowSpadeGuards >= 3
          ? 16
          : isMaster
            ? 36 + (c.rank - 13)
            : 20 + (c.rank - 13);
    } else if (keepingGuardedSpades && c.suit === 'spades' && c.rank < 12) {
      // Protect low Spade guards (J♠, 10♠, 9♠...) whenever keeping Q♠ / high Spades — NEVER strip your own guards!
      danger -= 14;
    } else if (c.suit === 'hearts' && c.rank >= 11) {
      danger = isMaster ? 22 + c.rank : 14 + (c.rank - 10);
    } else if (mode === 'jack_diamonds' && c.id === JACK_OF_DIAMONDS_ID) {
      danger = isMaster ? -35 : -18; // Master always protects J♦; Club reliably protects it
    } else if (isMaster && (c.suit === 'clubs' || c.suit === 'diamonds') && suitCounts[c.suit] <= 2 && c.rank >= 8) {
      danger += 18;
    } else if (isMaster && (c.suit === 'clubs' || c.suit === 'diamonds') && suitCounts[c.suit] === 3 && c.rank >= 10) {
      danger += 8;
    }
    // Royalty-hoarder blindspot on Club (Glimmer / Beau): reluctant to pass royal Diamonds/Clubs!
    if (
      !isMaster &&
      profile &&
      profile.faceCardAttachment >= 0.75 &&
      (c.suit === 'clubs' || c.suit === 'diamonds') &&
      c.rank >= 11
    ) {
      danger -= 12;
    }
    if (!isMaster) {
      // Natural human Club Pass-3 variance (zero robotic 3-CPU void walls)
      danger += (rng.next() - 0.5) * 14.0;
    }
    return { id: c.id, danger };
  });

  scored.sort((a, b) => b.danger - a.danger);
  return [scored[0].id, scored[1].id, scored[2].id];
}

function findTwoOfClubsSeat(players: readonly HeartsPlayer[]): number {
  for (let i = 0; i < players.length; i += 1) {
    if (players[i].hand.some((c) => c.id === TWO_OF_CLUBS_ID)) return i;
  }
  return 0;
}

function dealHeartsHand(
  config: HeartsConfig,
  existingPlayers: [HeartsPlayer, HeartsPlayer, HeartsPlayer, HeartsPlayer] | null,
  handNumber: number,
  humanName: string,
): HeartsState {
  const rng = createGameRng(config.seed, handNumber, 0x4ea775);
  const deck = physicalShuffleDeck(createStandardDeck(), rng);
  const dealtHands = dealEntireDeckClockwise(deck, 4, (handNumber - 1) % 4);

  const makePlayer = (idx: number, existing?: HeartsPlayer): HeartsPlayer => {
    const slice = sortHeartsHand(dealtHands[idx]);
    if (existing) {
      return {
        ...existing,
        hand: slice,
        capturedCards: [],
        tricksWonThisHand: 0,
        handPoints: 0,
      };
    }
    if (idx === 0) {
      return {
        id: 'human',
        name: humanName,
        isHuman: true,
        hand: slice,
        capturedCards: [],
        tricksWonThisHand: 0,
        handPoints: 0,
        totalScore: 0,
        moonsShot: 0,
      };
    }
    const mId = config.opponents[idx - 1];
    return {
      id: `cpu-${idx}`,
      name: getMascotDef(mId).name,
      isHuman: false,
      mascotId: mId,
      hand: slice,
      capturedCards: [],
      tricksWonThisHand: 0,
      handPoints: 0,
      totalScore: 0,
      moonsShot: 0,
    };
  };

  const players: [HeartsPlayer, HeartsPlayer, HeartsPlayer, HeartsPlayer] = [
    makePlayer(0, existingPlayers?.[0]),
    makePlayer(1, existingPlayers?.[1]),
    makePlayer(2, existingPlayers?.[2]),
    makePlayer(3, existingPlayers?.[3]),
  ];

  const passDirection: PassDirection =
    config.heartsPassing === 'none' ? 'hold' : getPassDirection(handNumber);
  const isHold = passDirection === 'hold';
  const starter = isHold ? findTwoOfClubsSeat(players) : 0;

  const passTargetSeat =
    passDirection === 'left' ? 1 : passDirection === 'right' ? 3 : 2;
  const passLabel =
    passDirection === 'left'
      ? `Pass 3 Cards Left to ${players[1].name}`
      : passDirection === 'right'
        ? `Pass 3 Cards Right to ${players[3].name}`
        : passDirection === 'across'
          ? `Pass 3 Cards Across to ${players[2].name}`
          : config.heartsPassing === 'none'
            ? `No-Pass Hand — ${conjugateSubject(players[starter].name, 'Lead', 'Leads')} 2♣`
            : `Hold Hand — ${conjugateSubject(players[starter].name, 'Lead', 'Leads')} 2♣`;

  return {
    config,
    handNumber,
    trickNumber: 1,
    phase: isHold ? 'playing' : 'passing',
    passDirection,
    selectedPassCardIds: [],
    activePlayerIndex: starter,
    leadPlayerIndex: starter,
    players,
    currentTrick: [],
    heartsBroken: false,
    publicPlayedCards: [],
    knownVoidSuits: { human: {}, 'cpu-1': {}, 'cpu-2': {}, 'cpu-3': {} },
    passedCardsBySeat: undefined,
    history: [
      {
        seq: 1,
        actorId: players[starter].id,
        actorName: players[starter].name,
        kind: 'deal',
        message: `Hand ${handNumber}: ${passLabel}.`,
      },
    ],
    undosUsed: 0,
    seedState: advanceSeedState(rng.getState(), config.seed, (handNumber ^ 0x4ea775) >>> 0),
    headline: passLabel,
    detail: isHold
      ? 'No passing this hand! Whoever holds 2♣ opens Trick 1.'
      : `Tap 3 cards to unload (high Hearts or Q♠), then tap Pass 3 to send them to ${players[passTargetSeat].name}.`,
  };
}

export function createInitialHeartsState(
  config: HeartsConfig,
  humanName = 'You',
): HeartsState {
  return dealHeartsHand(config, null, 1, humanName);
}

export function toHeartsCpuPublicView(state: HeartsState, seatIndex: number): HeartsCpuPublicView {
  const me = state.players[seatIndex];
  const legal = getLegalHeartsCards(state, seatIndex);
  const ownPass = state.passedCardsBySeat?.[me.id];
  return {
    mode: state.config.mode,
    difficulty: state.config.difficulty,
    myPlayerId: me.id,
    mySeatIndex: seatIndex,
    mascotId: me.mascotId,
    myHand: me.hand.map((c) => ({ ...c })),
    legalCards: legal.map((c) => ({ ...c })),
    trickNumber: state.trickNumber,
    heartsBroken: state.heartsBroken,
    currentTrick: state.currentTrick.map((t) => ({ ...t, card: { ...t.card } })),
    publicPlayedCards: state.publicPlayedCards.map((c) => ({ ...c })),
    knownVoidSuits: structuredClone(state.knownVoidSuits),
    myPassedCards: ownPass
      ? {
          recipientId: ownPass.recipientId,
          cards: ownPass.cards.map((c) => ({ ...c })),
        }
      : undefined,
    playerScores: state.players.map((p) => ({
      id: p.id,
      handRawPoints: p.capturedCards.reduce((s, c) => s + getRawHeartPenaltyPoints(c), 0),
      totalScore: p.totalScore,
    })),
  };
}

export function chooseHeartsCpuCard(view: HeartsCpuPublicView, rng: Prng): Card;
export function chooseHeartsCpuCard(state: HeartsState, seatIndex: number, rng: Prng): Card;
export function chooseHeartsCpuCard(
  viewOrState: HeartsCpuPublicView | HeartsState,
  rngOrSeatIndex: Prng | number,
  maybeRng?: Prng,
): Card {
  const view: HeartsCpuPublicView =
    typeof rngOrSeatIndex === 'number'
      ? toHeartsCpuPublicView(viewOrState as HeartsState, rngOrSeatIndex)
      : (viewOrState as HeartsCpuPublicView);
  const rng: Prng =
    typeof rngOrSeatIndex === 'number' ? maybeRng! : (rngOrSeatIndex as Prng);

  const legal = view.legalCards;
  if (legal.length <= 1) return legal[0];

  // ============================================================================
  // RELAXED DIFFICULTY: Casual human-like beginner play — knows basic rule #1
  // (avoid eating Q♠ / dump Q♠ when void or under A♠/K♠), ignores knownVoidSuits
  // and myPassedCards, no Moon defense/hunting, no surgical J♦ banking, loose variance.
  // ============================================================================
  if (view.difficulty === 'relaxed') {
    const queenGoneRelaxed = view.publicPlayedCards.some((c) => c.id === QUEEN_OF_SPADES_ID);
    if (view.currentTrick.length === 0) {
      const safeLeads = legal.filter(
        (c) =>
          c.id !== QUEEN_OF_SPADES_ID &&
          (queenGoneRelaxed || !(c.suit === 'spades' && c.rank >= 13)),
      );
      const nonQ = legal.filter((c) => c.id !== QUEEN_OF_SPADES_ID);
      const pool = safeLeads.length > 0 ? safeLeads : nonQ.length > 0 ? nonQ : legal;
      if (rng.next() < 0.54) {
        return pool[rng.nextInt(pool.length)];
      }
      const sorted = [...pool].sort((a, b) => a.rank - b.rank);
      return sorted[rng.nextInt(Math.min(4, sorted.length))];
    }
    const leadSuit = view.currentTrick[0].card.suit;
    const highestLeadRank = view.currentTrick
      .filter((t) => t.card.suit === leadSuit)
      .reduce((m, t) => Math.max(m, t.card.rank), 0);
    const trickPen = view.currentTrick.reduce(
      (s, t) => s + getRawHeartPenaltyPoints(t.card),
      0,
    );
    const isLastRelaxed = view.currentTrick.length === 3;
    const hasJackRelaxed =
      view.mode === 'jack_diamonds' &&
      view.currentTrick.some((t) => t.card.id === JACK_OF_DIAMONDS_ID);
    const highestLeadPlayRelaxed = view.currentTrick
      .filter((t) => t.card.suit === leadSuit)
      .reduce((best, cur) => (cur.card.rank > best.card.rank ? cur : best));
    const currentWinIdRelaxed = view.playerScores[highestLeadPlayRelaxed.seatIndex]?.id;
    const obviousMoonRival = view.playerScores.find(
      (p) =>
        p.id !== view.myPlayerId &&
        p.handRawPoints >= 18 &&
        view.playerScores.every((q) => q.id === p.id || q.handRawPoints === 0),
    );

    if (legal[0].suit === leadSuit) {
      // Casual player notices an obvious >= 18-pt Moon runaway (~55% chance) and tries to block with a non-Q♠ card
      if (
        obviousMoonRival &&
        currentWinIdRelaxed === obviousMoonRival.id &&
        trickPen > 0 &&
        rng.next() < 0.55
      ) {
        const stoppers = legal
          .filter((c) => c.rank > highestLeadRank && c.id !== QUEEN_OF_SPADES_ID)
          .sort((a, b) => a.rank - b.rank);
        if (stoppers.length > 0) return stoppers[0];
      }

      const qSpade = legal.find((c) => c.id === QUEEN_OF_SPADES_ID);
      if (qSpade && leadSuit === 'spades' && highestLeadRank > 12) return qSpade;

      // Casual player spots clean J♦ (-10) bonus when clearly open (~24%)
      if (view.mode === 'jack_diamonds' && trickPen === 0 && rng.next() < 0.24) {
        if (hasJackRelaxed) {
          const winners = legal
            .filter((c) => c.rank > highestLeadRank && c.id !== QUEEN_OF_SPADES_ID)
            .sort((a, b) => a.rank - b.rank);
          if (winners.length > 0) return isLastRelaxed ? winners[0] : winners[winners.length - 1];
        }
        if (isLastRelaxed) {
          const jDiam = legal.find((c) => c.id === JACK_OF_DIAMONDS_ID && c.rank > highestLeadRank);
          if (jDiam) return jDiam;
        }
      }

      const ducks = legal
        .filter((c) => c.rank < highestLeadRank && c.id !== QUEEN_OF_SPADES_ID)
        .sort((a, b) => b.rank - a.rank);
      if (ducks.length > 0) {
        // Basic rule #1: duck penalty tricks instead of overtaking with high Hearts; on clean tricks, occasionally overtake loosely
        if (trickPen === 0 && (queenGoneRelaxed || leadSuit !== 'spades') && rng.next() < 0.22) {
          const nonQ = legal.filter((c) => c.id !== QUEEN_OF_SPADES_ID);
          if (nonQ.length > 0) return nonQ[rng.nextInt(nonQ.length)];
        }
        // Casual beginner frequently ducks with a random lower card (stranding high cards for later)
        return rng.next() < 0.78 ? ducks[rng.nextInt(ducks.length)] : ducks[0];
      }
      const low = legal
        .filter((c) => c.id !== QUEEN_OF_SPADES_ID)
        .sort((a, b) => a.rank - b.rank);
      return low[0] ?? legal[0];
    }
    // Off-suit casual shed: dumps Q♠ when void, protects J♦, loosely sheds high cards
    const qSpade = legal.find((c) => c.id === QUEEN_OF_SPADES_ID);
    if (qSpade) return qSpade;
    const nonJack = legal.filter(
      (c) => !(view.mode === 'jack_diamonds' && c.id === JACK_OF_DIAMONDS_ID),
    );
    const shedPool = nonJack.length > 0 ? nonJack : legal;
    if (rng.next() < 0.36) {
      return shedPool[rng.nextInt(shedPool.length)];
    }
    const dangerSpade = shedPool
      .filter((c) => !queenGoneRelaxed && c.suit === 'spades' && c.rank >= 13)
      .sort((a, b) => b.rank - a.rank);
    if (dangerSpade.length > 0 && rng.next() < 0.50) return dangerSpade[0];
    const high = [...shedPool].sort((a, b) => b.rank - a.rank);
    return high[0];
  }

  // ============================================================================
  // CLUB & MASTER DIFFICULTIES (Honest zero-peeking play)
  // - Club: distinct 10-animal personalities, imperfect void memory (~35% ignored),
  //   human-like lead/duck variance so casual humans win a fair ~24-32% of 4P matches!
  // - Master: 100% void memory, myPassedCards tracking, remaining-suit counting,
  //   ruthless Moon-stopping, optimal J♦ sniping, zero noise.
  // ============================================================================
  const isMaster = view.difficulty === 'master';
  const profile = getPersonalityProfile(view.mascotId);
  const favSuit = view.mascotId ? getMascotFavoriteSuit(view.mascotId) : undefined;
  const queenGone = view.publicPlayedCards.some((c) => c.id === QUEEN_OF_SPADES_ID);
  const holdsQueen = view.myHand.some((c) => c.id === QUEEN_OF_SPADES_ID);
  const holdsHighDangerSpade = view.myHand.some(
    (c) => c.suit === 'spades' && c.rank >= 13,
  );
  const myScoreRow = view.playerScores.find((p) => p.id === view.myPlayerId);
  const otherScores = view.playerScores.filter((p) => p.id !== view.myPlayerId);
  const lowestRivalScore = Math.min(...otherScores.map((p) => p.totalScore));

  // Build effective void memory: 100% on Master; partial human recall (~35-42% retained) on Club
  const forgetVoidProb = isMaster
    ? 0
    : Math.min(0.75, Math.max(0.54, 0.58 + (profile?.clubForgetProb ?? 0.1) * 1.1));
  const recalledVoids: Record<string, Partial<Record<Suit, boolean>>> = {};
  for (const [pid, suitMap] of Object.entries(view.knownVoidSuits)) {
    const kept: Partial<Record<Suit, boolean>> = {};
    for (const [s, isVoid] of Object.entries(suitMap) as Array<[Suit, boolean | undefined]>) {
      if (isVoid && (isMaster || rng.next() >= forgetVoidProb)) {
        kept[s] = true;
      }
    }
    recalledVoids[pid] = kept;
  }

  // Master-only strictly public counting: unseen cards remaining per suit & own Pass-3 memory!
  const unseenSuitCounts: Record<Suit, number> = { clubs: 13, diamonds: 13, spades: 13, hearts: 13 };
  const unseenHigherDiamonds = new Set<number>([12, 13, 14]);
  if (isMaster) {
    for (const c of view.publicPlayedCards) {
      unseenSuitCounts[c.suit] = Math.max(0, unseenSuitCounts[c.suit] - 1);
      if (c.suit === 'diamonds') unseenHigherDiamonds.delete(c.rank);
    }
    for (const c of view.myHand) {
      unseenSuitCounts[c.suit] = Math.max(0, unseenSuitCounts[c.suit] - 1);
      if (c.suit === 'diamonds') unseenHigherDiamonds.delete(c.rank);
    }
  }
  const passedQueenTo =
    isMaster &&
    !queenGone &&
    view.myPassedCards?.cards.some((c) => c.id === QUEEN_OF_SPADES_ID)
      ? view.myPassedCards.recipientId
      : undefined;
  const passedHighSpadeTo =
    isMaster &&
    !queenGone &&
    view.myPassedCards?.cards.some((c) => c.suit === 'spades' && c.rank >= 13)
      ? view.myPassedCards.recipientId
      : undefined;

  // Master spots Moon threats early (>= 11 raw pts); Club reacts at >= 15 pts (~65%) AND
  // ALWAYS reacts 100% on an urgent >= 18-pt Moon Watch so no rival sleeps through a 26-pt runaway!
  const moonDetectThreshold = isMaster ? 11 : 15;
  const rawMoonThreatRival = otherScores.find(
    (p) =>
      p.handRawPoints >= moonDetectThreshold &&
      view.playerScores.every((q) => q.id === p.id || q.handRawPoints === 0),
  );
  const isUrgentMoonWatch = Boolean(rawMoonThreatRival && rawMoonThreatRival.handRawPoints >= 18);
  const clubMoonNoticeRoll = !isMaster && rawMoonThreatRival ? rng.next() : 0;
  const moonThreatRival =
    rawMoonThreatRival && (isMaster || isUrgentMoonWatch || clubMoonNoticeRoll < 0.65)
      ? rawMoonThreatRival
      : undefined;

  // Bug 4 fix: strict huntingOwnMoon trigger + never self-slough Q♠ or high Hearts when void!
  const myHandRawPts = myScoreRow?.handRawPoints ?? 0;
  const highControlWinners = view.myHand.filter(
    (c) =>
      c.rank >= 13 ||
      (c.suit === 'hearts' && c.rank >= 11) ||
      c.id === QUEEN_OF_SPADES_ID,
  ).length;
  const topRankControl = view.myHand.filter((c) => c.rank >= 12).length;
  const isBoldMoonMascot = Boolean(profile && profile.gambleAppetite >= 0.8);
  const huntingOwnMoon = Boolean(
    otherScores.every((p) => p.handRawPoints === 0) &&
      (isMaster
        ? myHandRawPts >= 16 ||
          (myHandRawPts >= 10 && highControlWinners >= 3) ||
          (myHandRawPts >= 5 && highControlWinners >= 4) ||
          (isBoldMoonMascot && view.trickNumber <= 6 && topRankControl >= 6)
        : myHandRawPts >= 21 && highControlWinners >= 3),
  );

  if (huntingOwnMoon) {
    if (view.currentTrick.length === 0) {
      const winners = [...legal].sort((a, b) => {
        // Avoid leading bare Q♠ if another Ace/King winner exists
        const aBareQ = a.id === QUEEN_OF_SPADES_ID ? 1 : 0;
        const bBareQ = b.id === QUEEN_OF_SPADES_ID ? 1 : 0;
        if (aBareQ !== bBareQ) return aBareQ - bBareQ;
        return b.rank - a.rank;
      });
      return winners[0];
    }
    const leadS = view.currentTrick[0].card.suit;
    const highR = view.currentTrick
      .filter((t) => t.card.suit === leadS)
      .reduce((m, t) => Math.max(m, t.card.rank), 0);
    if (legal[0].suit === leadS) {
      const over = legal.filter((c) => c.rank > highR).sort((a, b) => b.rank - a.rank);
      if (over.length > 0) {
        return view.currentTrick.length === 3 ? over[over.length - 1] : over[0];
      }
      // Cannot win this trick: dump lowest card in suit (never gift Q♠ if another Spade exists!)
      const nonQLow = legal
        .filter((c) => c.id !== QUEEN_OF_SPADES_ID)
        .sort((a, b) => a.rank - b.rank);
      return nonQLow[0] ?? legal[0];
    }
    // VOID in leadSuit while hunting own Moon: slough lowest NON-PENALTY card (NEVER slough Q♠ or Hearts!)
    const nonPenaltyLow = legal
      .filter((c) => c.id !== QUEEN_OF_SPADES_ID && c.suit !== 'hearts')
      .sort((a, b) => a.rank - b.rank);
    if (nonPenaltyLow.length > 0) return nonPenaltyLow[0];
    const lowestHeart = legal
      .filter((c) => c.suit === 'hearts')
      .sort((a, b) => a.rank - b.rank);
    if (lowestHeart.length > 0) return lowestHeart[0];
    return legal[0];
  }

  // Leading a trick — uses recalledVoids, Master myPassedCards & unseen-suit counting without peeking!
  if (view.currentTrick.length === 0) {
    const isTimidOpening = Boolean(
      !isMaster &&
        profile &&
        profile.openingTimidityTurns > 0 &&
        view.trickNumber <= profile.openingTimidityTurns,
    );
    const scored = legal.map((c) => {
      let score = isMaster ? 20 - c.rank : 14 - c.rank * 0.52; // Master tightly prefers low leads; Club prefers low leads with modest variance
      if (favSuit && c.suit === favSuit) score += 0.4;
      if (c.id === QUEEN_OF_SPADES_ID) score -= 75;
      if (c.suit === 'spades' && c.rank >= 13 && !queenGone) score -= isMaster ? 42 : 44;
      if (c.suit === 'spades' && c.rank <= 11 && !holdsQueen && !queenGone) {
        if (passedQueenTo && !recalledVoids[passedQueenTo]?.spades) {
          score += 20; // Master flushes Q♠ out of the seat it passed Q♠ to!
        } else {
          score += isTimidOpening ? -14 : isMaster ? 10 : 2; // Sunny/Shelldon avoid smoking Q♠ early!
        }
      }
      if (holdsQueen && !queenGone && c.suit === 'spades') {
        score -= passedHighSpadeTo ? 28 : isMaster ? 18 : 8;
      }
      if (c.suit === 'hearts') score -= isMaster ? 8 : 3;

      // Moon-Defense Lead Awareness (Master always; Club whenever rival hits >= 18 urgent Moon Watch):
      // (a) Once Q♠ is ALREADY gone and rival has >= 18 raw pts (brink of 26/26 with zero Q♠ slough risk!),
      // if we hold the HIGHEST unseen Heart (guaranteed boss winner), lead it immediately to snipe 1 Heart & kill the Moon!
      // (b) Otherwise avoid leading into their known void and preserve A♥/K♥/Q♥ stoppers.
      if ((isMaster || isUrgentMoonWatch) && moonThreatRival) {
        if (c.suit === 'hearts' && queenGone && moonThreatRival.handRawPoints >= (isMaster ? 18 : 18)) {
          const playedOrHeldHigherHeart = (r: number) =>
            view.publicPlayedCards.some((p) => p.suit === 'hearts' && p.rank === r) ||
            view.myHand.some((h) => h.suit === 'hearts' && h.rank === r);
          let hasUnseenHigherHeart = false;
          for (let r = c.rank + 1; r <= 14; r += 1) {
            if (!playedOrHeldHigherHeart(r)) {
              hasUnseenHigherHeart = true;
              break;
            }
          }
          if (!hasUnseenHigherHeart) {
            score += 46;
          } else if (c.rank >= 12) {
            score -= 18;
          }
        } else {
          if (recalledVoids[moonThreatRival.id]?.[c.suit]) {
            score -= 26;
          }
          if (c.suit === 'hearts' && c.rank >= 12) {
            score -= 18;
          }
        }
      }

      // Count how many rivals are recalled VOID in this suit (slough hazard if we hold high cards!)
      const voidRivalsInSuit = otherScores.filter((p) => Boolean(recalledVoids[p.id]?.[c.suit]));
      if (voidRivalsInSuit.length > 0) {
        if (!queenGone && !holdsQueen && c.rank >= 9) {
          score -= (isMaster ? 14 : 6) * voidRivalsInSuit.length;
        }
        if (passedQueenTo && recalledVoids[passedQueenTo]?.[c.suit] && c.rank >= 7) {
          score -= 22; // Master avoids leading into the known void of the Q♠ recipient!
        }
        const leaderVoid = voidRivalsInSuit.some((p) => p.totalScore === lowestRivalScore);
        if (!leaderVoid && c.rank <= 6) {
          score += 5;
        }
      }
      if (holdsHighDangerSpade && !queenGone && c.suit === 'spades') {
        score -= isMaster ? 18 : 8;
      }
      if (isMaster) {
        if (unseenSuitCounts[c.suit] <= 2 && c.rank >= 8) {
          score -= 12; // Almost everyone is void in this suit!
        } else if (unseenSuitCounts[c.suit] >= 6 && c.rank <= 6) {
          score += 4;
        }
        // Master short-suit void creation: early in hand, lead a 1-2 card Club/Diamond <= 10 to open a slough lane for Q♠ / high ♥!
        const mySuitCount = view.myHand.filter((h) => h.suit === c.suit).length;
        const holdsSloughHazard =
          holdsQueen ||
          holdsHighDangerSpade ||
          view.myHand.some((h) => h.suit === 'hearts' && h.rank >= 12);
        if (
          holdsSloughHazard &&
          view.trickNumber <= 7 &&
          (c.suit === 'clubs' || c.suit === 'diamonds') &&
          mySuitCount <= 2 &&
          c.rank <= 10 &&
          !(view.mode === 'jack_diamonds' && c.id === JACK_OF_DIAMONDS_ID)
        ) {
          score += mySuitCount === 1 ? 9 : 5;
        }
      } else if (legal.length > 1) {
        // Authentic Club lead variance: well below the -44 A♠/K♠ and -75 Q♠ guards so Club never blunders high Spades into Q♠!
        score += (rng.next() - 0.5) * 18.0;
      }
      return { card: c, score };
    });
    scored.sort((a, b) => b.score - a.score);
    return scored[0].card;
  }

  const leadSuit = view.currentTrick[0].card.suit;
  const highestLeadPlay = view.currentTrick
    .filter((t) => t.card.suit === leadSuit)
    .reduce((best, cur) => (cur.card.rank > best.card.rank ? cur : best));
  const highestLeadRank = highestLeadPlay.card.rank;
  const currentWinnerId = view.playerScores[highestLeadPlay.seatIndex]?.id;
  const trickPenalty = view.currentTrick.reduce(
    (s, t) => s + getRawHeartPenaltyPoints(t.card),
    0,
  );
  const hasJackBonus =
    view.mode === 'jack_diamonds' &&
    view.currentTrick.some((t) => t.card.id === JACK_OF_DIAMONDS_ID);
  const isLastToAct = view.currentTrick.length === 3;

  // Check if any yet-to-act seat after us is recalled void in leadSuit (slough danger!)
  const playedSeats = new Set(view.currentTrick.map((t) => t.seatIndex));
  let remainingVoidDanger = false;
  let passedQueenHolderVoidBehind = false;
  for (let s = 0; s < 4; s += 1) {
    if (s !== view.mySeatIndex && !playedSeats.has(s)) {
      const pid = view.playerScores[s]?.id;
      if (pid && recalledVoids[pid]?.[leadSuit]) {
        remainingVoidDanger = true;
        if (passedQueenTo && pid === passedQueenTo) {
          passedQueenHolderVoidBehind = true;
        }
      }
    }
  }

  // Following lead suit
  if (legal[0].suit === leadSuit) {
    // Championship Moon-stopper defense: stop a Moon run when the Moon Shooter is currently
    // winning a penalty trick, AND on Master / urgent >= 18-pt Moon Watch when they still sit behind us
    // on a Hearts/penalty trick (snipe 1 cheap Heart cleanly: lowest winner when last-to-act, highest non-Q♠ stopper with seats behind!).
    const moonThreatSeatFollow = moonThreatRival
      ? view.playerScores.findIndex((p) => p.id === moonThreatRival.id)
      : -1;
    const moonShooterWinningOrBehind = Boolean(
      moonThreatRival &&
        (currentWinnerId === moonThreatRival.id ||
          ((isMaster || isUrgentMoonWatch) &&
            moonThreatSeatFollow >= 0 &&
            !playedSeats.has(moonThreatSeatFollow) &&
            !recalledVoids[moonThreatRival.id]?.[leadSuit])),
    );
    if (
      moonShooterWinningOrBehind &&
      (trickPenalty > 0 || ((isMaster || isUrgentMoonWatch) && leadSuit === 'hearts'))
    ) {
      const preferHighestStopper = !isLastToAct && (isMaster || isUrgentMoonWatch);
      const nonQStoppers = legal
        .filter((c) => c.rank > highestLeadRank && c.id !== QUEEN_OF_SPADES_ID)
        .sort((a, b) => (preferHighestStopper ? b.rank - a.rank : a.rank - b.rank));
      if (nonQStoppers.length > 0) return nonQStoppers[0];
      const anyStopper = legal
        .filter((c) => c.rank > highestLeadRank)
        .sort((a, b) => (preferHighestStopper ? b.rank - a.rank : a.rank - b.rank));
      if (anyStopper.length > 0) return anyStopper[0];
    }

    // Bug 1 fix: ALWAYS dump Q♠ under A♠/K♠ OUTSIDE & BEFORE safeDucks (even when holding ONLY [Q♠, A♠]!)
    const qSpade = legal.find((c) => c.id === QUEEN_OF_SPADES_ID);
    if (
      qSpade &&
      leadSuit === 'spades' &&
      highestLeadRank > 12 &&
      (!moonThreatRival || currentWinnerId !== moonThreatRival.id)
    ) {
      return qSpade;
    }

    // If J♦ (-10) is in the trick, Master surgically snipes it; Club preserves calibrated 0.22 fairness
    // while giving shiny-card hoarders (Glimmer/Beau) a genuine personality boost and Shelldon extra caution!
    const jackPenaltyCap = isMaster ? 8 : 1;
    const clubJackSnipeProb =
      profile && profile.faceCardAttachment >= 0.75
        ? 0.28
        : profile && profile.id === 'aldous'
          ? 0.16
          : 0.22;
    if (
      (isMaster || rng.next() < clubJackSnipeProb) &&
      hasJackBonus &&
      trickPenalty < jackPenaltyCap &&
      !passedQueenHolderVoidBehind &&
      (!remainingVoidDanger || queenGone)
    ) {
      const winners = legal
        .filter((c) => c.rank > highestLeadRank && c.id !== QUEEN_OF_SPADES_ID)
        .sort((a, b) => a.rank - b.rank);
      if (winners.length > 0) {
        // In Hearts, winning with the highest winner sheds dangerous high cards (e.g. A♠ instead of stranding A♠ behind 10♠)!
        return winners[winners.length - 1];
      }
    }

    // In jack_diamonds, if we're last-to-act on a clean/low trick and hold J♦ (which beats highestLeadRank),
    // Master ALWAYS banks J♦ (-10); Club preserves calibrated 0.28 fairness with shiny/cautious personality nuance.
    const clubJackBankProb =
      profile && profile.faceCardAttachment >= 0.75
        ? 0.34
        : profile && profile.id === 'aldous'
          ? 0.22
          : 0.28;
    if (
      (isMaster || (trickPenalty === 0 && rng.next() < clubJackBankProb)) &&
      view.mode === 'jack_diamonds' &&
      isLastToAct &&
      trickPenalty < 8
    ) {
      const jDiam = legal.find((c) => c.id === JACK_OF_DIAMONDS_ID && c.rank > highestLeadRank);
      if (jDiam) return jDiam;
    }

    // Bug 1A: When sitting 4th-to-act on a clean (0-pt) Spade trick while Q♠ is still out (and not in this trick),
    // nobody acts behind us so Q♠ CANNOT drop! Safely burn A♠/K♠ for 0 pts instead of stranding them or stripping a sole low Spade guard.
    const queenInTrick = view.currentTrick.some((t) => t.card.id === QUEEN_OF_SPADES_ID);
    const isLastToActCleanSpades =
      isLastToAct &&
      leadSuit === 'spades' &&
      trickPenalty === 0 &&
      !queenGone &&
      !queenInTrick;

    // Try to duck UNDER highestLeadRank while Master strictly protects J♦ (-10) last
    const protectJackInDuck = isMaster && view.mode === 'jack_diamonds';
    const safeDucks = legal
      .filter((c) => c.rank < highestLeadRank && c.id !== QUEEN_OF_SPADES_ID)
      .sort((a, b) => {
        if (protectJackInDuck) {
          const aIsJack = a.id === JACK_OF_DIAMONDS_ID ? 1 : 0;
          const bIsJack = b.id === JACK_OF_DIAMONDS_ID ? 1 : 0;
          if (aIsJack !== bIsJack) return aIsJack - bIsJack;
        }
        return b.rank - a.rank;
      });
    if (safeDucks.length > 0) {
      // On clean (0-penalty) non-Spade tricks, Club occasionally plays loosely (~24% non-Q♠ choice);
      // on ANY penalty trick (trickPenalty > 0), Club ALWAYS ducks (zero drunk penalty-trick blunders!),
      // choosing a suboptimal lower safe duck ~70% of the time like a real intermediate human.
      if (
        !isMaster &&
        trickPenalty === 0 &&
        (queenGone || leadSuit !== 'spades') &&
        rng.next() < 0.24
      ) {
        const nonQ = legal.filter((c) => c.id !== QUEEN_OF_SPADES_ID);
        if (nonQ.length > 0) return nonQ[rng.nextInt(nonQ.length)];
      }
      if (!isMaster && safeDucks.length >= 2 && rng.next() < 0.70) {
        return safeDucks[1 + rng.nextInt(safeDucks.length - 1)];
      }
      // Bug 1A: 4th-to-act on a clean Spade trick while holding A♠/K♠ (and NOT Q♠):
      // shed A♠/K♠ cleanly for 0 pts instead of stripping a sole low Spade guard (e.g. [A♠, 4♠])!
      if (isLastToActCleanSpades && !holdsQueen && (isMaster || safeDucks.length === 1)) {
        const highSpadeBurn = legal
          .filter((c) => c.rank >= 13 && c.rank > highestLeadRank)
          .sort((a, b) => b.rank - a.rank)[0];
        if (highSpadeBurn) return highSpadeBurn;
      }
      return safeDucks[0];
    }

    // Forced to go over highestLeadRank:

    // Last-to-act high-card burn: since we are already forced over highestLeadRank with nobody behind us,
    // Master ALWAYS burns highest non-Q♠ (even on penalty Spade tricks — Q♠ cannot drop behind seat 4!);
    // on 4th-seat Spade tricks while Q♠ is still out (and not in trick), Club also burns A♠/K♠ cleanly instead of stranding them behind 10♠;
    // otherwise Club remembers to burn high on clean non-Diamond tricks ~20% of the time.
    const clubForcedHighSpadeBurn =
      leadSuit === 'spades' &&
      !queenGone &&
      !queenInTrick &&
      legal.some((c) => c.rank >= 13);
    if (
      isLastToAct &&
      (isMaster ||
        clubForcedHighSpadeBurn ||
        (trickPenalty === 0 &&
          !(view.mode === 'jack_diamonds' && leadSuit === 'diamonds') &&
          (leadSuit !== 'spades' || queenGone || holdsQueen || isLastToActCleanSpades) &&
          rng.next() < 0.20))
    ) {
      const nonQ = legal
        .filter((c) => c.id !== QUEEN_OF_SPADES_ID)
        .sort((a, b) => b.rank - a.rank);
      if (nonQ.length > 0) return nonQ[0];
    }

    // Avoid exposing J♦ when forced to win before last-to-act (Master card-counting discipline)
    const protectJackForced =
      isMaster &&
      view.mode === 'jack_diamonds' &&
      !isLastToAct &&
      unseenHigherDiamonds.size > 0;
    const nonQ = legal
      .filter((c) => c.id !== QUEEN_OF_SPADES_ID)
      .sort((a, b) => {
        if (protectJackForced) {
          const aJ = a.id === JACK_OF_DIAMONDS_ID ? 1 : 0;
          const bJ = b.id === JACK_OF_DIAMONDS_ID ? 1 : 0;
          if (aJ !== bJ) return aJ - bJ;
        }
        return a.rank - b.rank;
      });
    return nonQ[0] ?? legal[0];
  }

  // Off-suit slough!
  // Bug 3 fix: NEVER slough Q♠ or Hearts onto an Active Moon Shooter (or on Master, when the Moon Shooter still acts behind us!) if ANY non-penalty card exists!
  const moonThreatSeat = moonThreatRival
    ? view.playerScores.findIndex((p) => p.id === moonThreatRival.id)
    : -1;
  const moonThreatCanWinTrick = Boolean(
    moonThreatRival &&
      (currentWinnerId === moonThreatRival.id ||
        ((isMaster || isUrgentMoonWatch) &&
          moonThreatSeat >= 0 &&
          !playedSeats.has(moonThreatSeat) &&
          !recalledVoids[moonThreatRival.id]?.[leadSuit])),
  );
  if (moonThreatCanWinTrick) {
    const safeNonPenalty = legal
      .filter((c) => c.id !== QUEEN_OF_SPADES_ID && c.suit !== 'hearts')
      .sort((a, b) => {
        if (view.mode === 'jack_diamonds') {
          const aJ = a.id === JACK_OF_DIAMONDS_ID ? 1 : 0;
          const bJ = b.id === JACK_OF_DIAMONDS_ID ? 1 : 0;
          if (aJ !== bJ) return aJ - bJ;
        }
        return a.rank - b.rank;
      });
    if (safeNonPenalty.length > 0) return safeNonPenalty[0];
    const lowestHearts = legal
      .filter((c) => c.suit === 'hearts')
      .sort((a, b) => a.rank - b.rank);
    if (lowestHearts.length > 0) return lowestHearts[0];
    return legal[0];
  }

  const qSpade = legal.find((c) => c.id === QUEEN_OF_SPADES_ID);
  if (qSpade) return qSpade;

  const highDangerSpade = legal
    .filter((c) => c.suit === 'spades' && c.rank >= 13 && !queenGone)
    .sort((a, b) => b.rank - a.rank);
  const clubDangerSpadeProb =
    profile && profile.faceCardAttachment >= 0.75
      ? 0.36
      : profile && profile.id === 'bramwell'
        ? 0.52
        : 0.45;
  if (highDangerSpade.length > 0 && (isMaster || rng.next() < clubDangerSpadeProb)) {
    return highDangerSpade[0];
  }

  const highHearts = legal
    .filter((c) => c.suit === 'hearts')
    .sort((a, b) => b.rank - a.rank);
  const clubHighHeartProb = profile && profile.id === 'bramwell' ? 0.48 : 0.40;
  if (highHearts.length > 0 && (isMaster || rng.next() < clubHighHeartProb)) {
    return !isMaster && highHearts.length >= 2 && rng.next() < 0.55
      ? highHearts[rng.nextInt(highHearts.length)]
      : highHearts[0];
  }

  // Always protect J♦ (-10 bonus) off-suit when any other card exists (zero ugly J♦ blunders!)
  const nonBonus = legal
    .filter((c) => !(view.mode === 'jack_diamonds' && c.id === JACK_OF_DIAMONDS_ID))
    .sort((a, b) => b.rank - a.rank);
  if (!isMaster && nonBonus.length >= 2 && rng.next() < 0.45) {
    return nonBonus[rng.nextInt(Math.min(3, nonBonus.length))];
  }
  return nonBonus[0] ?? legal[0];
}

export type HeartsHintTactic =
  | 'pass'
  | 'tram'
  | 'lead'
  | 'duck'
  | 'slough_queen'
  | 'slough_danger'
  | 'capture_jack'
  | 'burn_high';

export function computeHeartsHint(state: HeartsState): {
  cardIds: string[];
  recommendClaimTram?: boolean;
  tactic?: HeartsHintTactic;
  reason: string;
} {
  const human = state.players[0];
  if (state.phase === 'passing') {
    const picks = chooseCpuPassThree(human.hand, state.config.mode, 'master', mulberry32(31));
    const pickedCards = picks
      .map((id) => human.hand.find((x) => x.id === id))
      .filter((c): c is Card => Boolean(c));
    const pickedList = pickedCards
      .map((c) => `${getRankShortLabel(c.rank)}${getSuitSymbol(c.suit)}`)
      .join(', ');
    const hasQueen = pickedCards.some((c) => c.id === QUEEN_OF_SPADES_ID);
    const hasHeart = pickedCards.some((c) => c.suit === 'hearts');
    const hasHighSpade = pickedCards.some((c) => c.suit === 'spades' && c.rank >= 12);
    const hasAnySpade = pickedCards.some((c) => c.suit === 'spades');
    const hasSideSuit = pickedCards.some((c) => c.suit === 'clubs' || c.suit === 'diamonds');
    const passReason = hasQueen
      ? `Pass Q♠ (+13 penalty pts) and high danger cards (${pickedList}) — lowest score wins in Hearts!`
      : hasHeart && hasHighSpade
        ? `Pass high Hearts (+1 pt each) and high Spades (${pickedList}) so you avoid taking penalty tricks or Q♠!`
        : hasHeart && hasSideSuit
          ? `Pass high Hearts (+1 pt each) and high off-suit cards (${pickedList}) so you avoid winning penalty tricks!`
          : hasHeart
            ? `Pass high Hearts (${pickedList}) — each Heart is +1 penalty point, and lowest score wins!`
            : hasHighSpade
              ? `Pass high Spades (${pickedList}) so you do not get trapped winning the 13-point Q♠!`
              : hasAnySpade && hasSideSuit
                ? `Pass risky cards (${pickedList}) to avoid taking penalty tricks and empty a suit early!`
                : `Pass high cards (${pickedList}) to empty a suit early — then you can safely dump Hearts or Q♠ later!`;
    return {
      cardIds: [...picks],
      tactic: 'pass',
      reason: passReason,
    };
  }
  if (canClaimRemainingHeartsTricks(state, 0)) {
    // Verify claiming TRAM is point-optimal (zero net unseen penalties, completes a 26-pt Moon Shot,
    // or every held card outranks all unseen cards of its suit so ducking is impossible anyway).
    const unseenPool = state.players.slice(1).flatMap((p) => p.hand);
    const unseenRawPenalty = unseenPool.reduce((s, c) => s + getRawHeartPenaltyPoints(c), 0);
    const unseenJackBonus =
      state.config.mode === 'jack_diamonds' &&
      unseenPool.some((c) => c.id === JACK_OF_DIAMONDS_ID)
        ? 10
        : 0;
    const netUnseenPoints = unseenRawPenalty - unseenJackBonus;
    const myCapturedRaw = human.capturedCards.reduce((s, c) => s + getRawHeartPenaltyPoints(c), 0);
    const myHandRaw = human.hand.reduce((s, c) => s + getRawHeartPenaltyPoints(c), 0);
    const shootsMoon = myCapturedRaw + myHandRaw + unseenRawPenalty === 26;
    const everyCardStrictlyUnbeatable = human.hand.every(
      (c) => !unseenPool.some((u) => u.suit === c.suit && u.rank > c.rank),
    );

    if (netUnseenPoints <= 0 || shootsMoon || everyCardStrictlyUnbeatable) {
      const sortedMasters = [...human.hand].sort((a, b) => b.rank - a.rank);
      return {
        cardIds: sortedMasters.map((c) => c.id),
        recommendClaimTram: true,
        tactic: 'tram',
        reason: shootsMoon && unseenRawPenalty > 0
          ? `Moon Shot Locked! Claim all ${human.hand.length} remaining trick${human.hand.length === 1 ? '' : 's'} (TRAM) to sweep 26/26 pts and deal +26 to every rival!`
          : `All ${human.hand.length} remaining trick${human.hand.length === 1 ? '' : 's'} are guaranteed yours — claim remaining tricks (TRAM) in 1 tap!`,
      };
    }
  }
  if (human.hand.length === 0) {
    return {
      cardIds: [],
      tactic: 'lead',
      reason: 'Await the next deal.',
    };
  }
  const view: HeartsCpuPublicView = {
    ...toHeartsCpuPublicView(state, 0),
    difficulty: 'master',
  };
  const legal = view.legalCards;
  const pick = chooseHeartsCpuCard(view, mulberry32(37));
  const lbl = `${getRankShortLabel(pick.rank)}${getSuitSymbol(pick.suit)}`;
  if (pick.id === TWO_OF_CLUBS_ID && state.trickNumber === 1 && state.currentTrick.length === 0) {
    return {
      cardIds: [pick.id],
      tactic: 'lead',
      reason: 'Open Trick 1 with the mandatory 2♣.',
    };
  }
  if (pick.id === QUEEN_OF_SPADES_ID && state.currentTrick.length > 0) {
    const leadSuit = state.currentTrick[0].card.suit;
    const highestLeadInTrick = state.currentTrick
      .filter((t) => t.card.suit === leadSuit)
      .reduce((best, cur) => (cur.card.rank > best.card.rank ? cur : best));
    const trickVictimRaw = state.players[highestLeadInTrick.seatIndex]?.name ?? 'a rival';
    const trickVictimName = trickVictimRaw.split(' ')[0];
    const leadSuitTitle = leadSuit.charAt(0).toUpperCase() + leadSuit.slice(1);
    const highestSpadeInTrick = state.currentTrick
      .filter((t) => t.card.suit === 'spades')
      .reduce((maxR, t) => Math.max(maxR, t.card.rank), 0);
    if (leadSuit !== 'spades') {
      return {
        cardIds: [pick.id],
        tactic: 'slough_queen',
        reason: `Void in ${leadSuitTitle} — drop Q♠ (+13) onto ${trickVictimName}!`,
      };
    }
    if (highestSpadeInTrick > 12) {
      return {
        cardIds: [pick.id],
        tactic: 'slough_queen',
        reason: `Safe dump — ${trickVictimName} already played higher, so drop Q♠ (+13) onto them!`,
      };
    }
    return {
      cardIds: [pick.id],
      tactic: 'duck',
      reason:
        state.currentTrick.length === 3
          ? 'Only Spade left in hand (mandatory follow-suit) — forced to play Q♠ and absorb +13 pts.'
          : 'Forced to follow Spades with Q♠ — hope a seat behind you holds K♠ or A♠!',
    };
  }
  const moonWatchRivalForHint = state.players
    .map((p, ix) => ({
      id: p.id,
      name: p.name.split(' ')[0],
      seatIndex: ix,
      rawPts: p.capturedCards.reduce((s, c) => s + getRawHeartPenaltyPoints(c), 0),
    }))
    .find(
      (entry) =>
        entry.seatIndex !== 0 &&
        entry.rawPts >= 18 &&
        state.players.every(
          (q, qIx) =>
            qIx === entry.seatIndex ||
            q.capturedCards.reduce((s, c) => s + getRawHeartPenaltyPoints(c), 0) === 0,
        ),
    );
  if (state.currentTrick.length > 0) {
    const leadSuit = state.currentTrick[0].card.suit;
    const highestLead = state.currentTrick
      .filter((t) => t.card.suit === leadSuit)
      .reduce((best, cur) => (cur.card.rank > best.card.rank ? cur : best));
    const winLbl = `${getRankShortLabel(highestLead.card.rank)}${getSuitSymbol(highestLead.card.suit)}`;
    const trickPenalty = state.currentTrick.reduce(
      (s, t) => s + getRawHeartPenaltyPoints(t.card),
      0,
    );
    const hasJackBonus =
      state.config.mode === 'jack_diamonds' &&
      state.currentTrick.some((t) => t.card.id === JACK_OF_DIAMONDS_ID);

    if (
      moonWatchRivalForHint &&
      pick.suit === leadSuit &&
      pick.rank > highestLead.card.rank &&
      (trickPenalty > 0 || leadSuit === 'hearts')
    ) {
      return {
        cardIds: [pick.id],
        tactic: 'burn_high',
        reason: `${moonWatchRivalForHint.name} is at ${moonWatchRivalForHint.rawPts}/26 pts — play ${lbl} to take a Heart and block Shoot the Moon!`,
      };
    }
    if (pick.suit === leadSuit && pick.rank < highestLead.card.rank) {
      return {
        cardIds: [pick.id],
        tactic: 'duck',
        reason: `Play ${lbl} underneath ${winLbl} so you avoid winning this trick (lowest score wins in Hearts).`,
      };
    }
    if (pick.suit !== leadSuit) {
      const sloughReason =
        pick.suit === 'hearts'
          ? `No ${formatHeartsSuitLabel(leadSuit)} left — safely dump ${lbl} (+1 penalty pt) onto this trick so a rival takes it!`
          : pick.rank >= 10
            ? `No ${formatHeartsSuitLabel(leadSuit)} left — safely discard high ${lbl} onto this trick so a rival takes it!`
            : `No ${formatHeartsSuitLabel(leadSuit)} left — safely discard ${lbl} onto this trick without winning it!`;
      return {
        cardIds: [pick.id],
        tactic: 'slough_danger',
        reason: sloughReason,
      };
    }
    if (
      state.config.mode === 'jack_diamonds' &&
      pick.id === JACK_OF_DIAMONDS_ID &&
      pick.suit === leadSuit &&
      pick.rank > highestLead.card.rank
    ) {
      return {
        cardIds: [pick.id],
        tactic: 'capture_jack',
        reason: `Bank your Jack of Diamonds (J♦) over ${winLbl} to claim the -10 bonus pts!`,
      };
    }
    if (hasJackBonus && trickPenalty < 8 && pick.rank > highestLead.card.rank) {
      return {
        cardIds: [pick.id],
        tactic: 'capture_jack',
        reason: `Beat ${winLbl} with ${lbl} to capture the Jack of Diamonds (-10 bonus pts)!`,
      };
    }
    if (state.currentTrick.length === 3 && trickPenalty === 0 && pick.rank > highestLead.card.rank) {
      const onlySuitLbl = formatHeartsSuitLabel(leadSuit).replace(/s \(/, ' (');
      return {
        cardIds: [pick.id],
        tactic: 'burn_high',
        reason:
          legal.length === 1
            ? `Only ${onlySuitLbl} in hand (you must follow suit) — zero penalty points in this trick, so playing high ${lbl} is completely safe.`
            : `Zero penalty points in this trick — safe to play high ${lbl} last without taking any Hearts.`,
      };
    }
  }
  if (state.currentTrick.length === 0) {
    const moonThreatActive = state.players.some(
      (p, idx) =>
        idx !== 0 &&
        p.capturedCards.reduce((s, c) => s + getRawHeartPenaltyPoints(c), 0) >= 10 &&
        state.players.every(
          (q, qIdx) =>
            qIdx === idx ||
            q.capturedCards.reduce((s, c) => s + getRawHeartPenaltyPoints(c), 0) === 0,
        ),
    );
    const leadReason =
      moonWatchRivalForHint && pick.suit === 'hearts'
        ? `${moonWatchRivalForHint.name} is at ${moonWatchRivalForHint.rawPts}/26 pts — lead ${lbl} now to take a Heart and block Shoot the Moon!`
        : pick.rank <= 6
          ? `Lead low ${lbl} so another seat wins the trick and you stay clear of penalty points.`
          : pick.rank >= 11
            ? moonThreatActive
              ? `Lead ${lbl} now to take a trick and stop a rival from Shooting the Moon!`
              : `Lead ${lbl} to draw out higher cards while keeping safer low cards in hand.`
            : `Lead ${lbl} safely to stay in control without taking Hearts.`;
    return {
      cardIds: [pick.id],
      tactic: 'lead',
      reason: leadReason,
    };
  }
  return {
    cardIds: [pick.id],
    tactic: 'duck',
    reason: `Play ${lbl} to keep your penalty tally safely low.`,
  };
}

function scoreCompletedHeartsHand(state: HeartsState): void {
  const rawPenalties = state.players.map((p) =>
    p.capturedCards.reduce((s, c) => s + getRawHeartPenaltyPoints(c), 0),
  );
  const shooterIdx = rawPenalties.findIndex((pts) => pts === 26);
  const threshold = getHeartsEndThreshold(state.config.targetMode);
  const jackBonusSeat =
    state.config.mode === 'jack_diamonds'
      ? state.players.findIndex((p) => p.capturedCards.some((c) => c.id === JACK_OF_DIAMONDS_ID))
      : -1;

  let usedOldMoonMinus26 = false;

  if (shooterIdx >= 0) {
    const shooter = state.players[shooterIdx];
    shooter.moonsShot += 1;
    state.moonShooterId = shooter.id;

    // Smart Old Moon (-26 to self) survival check: if awarding +26 to all 3 rivals would end the match
    // (>= threshold) AND leave a rival with a strictly lower score than the shooter, apply -26 to shooter instead!
    const projectedNewMoon = state.players.map((p, idx) => {
      let delta = idx === shooterIdx ? 0 : 26;
      if (idx === jackBonusSeat) delta -= 10;
      return p.totalScore + delta;
    });
    const newMoonHitsCeiling = projectedNewMoon.some((sc) => sc >= threshold);
    const shooterNewMoonScore = projectedNewMoon[shooterIdx];
    const rivalBeatsShooterUnderNewMoon = projectedNewMoon.some(
      (sc, idx) => idx !== shooterIdx && sc < shooterNewMoonScore,
    );
    usedOldMoonMinus26 = newMoonHitsCeiling && rivalBeatsShooterUnderNewMoon;

    state.players.forEach((p, idx) => {
      let delta = usedOldMoonMinus26
        ? idx === shooterIdx
          ? -26
          : 0
        : idx === shooterIdx
          ? 0
          : 26;
      if (idx === jackBonusSeat) {
        delta -= 10;
      }
      p.handPoints = delta;
      p.totalScore = p.totalScore + delta;
    });

    let moonMsg: string;
    if (usedOldMoonMinus26) {
      const jackSuffix =
        jackBonusSeat >= 0 && jackBonusSeat !== shooterIdx
          ? `; ${conjugateSubject(state.players[jackBonusSeat].name, 'take', 'takes')} -10 (J♦)`
          : '';
      moonMsg = `${shooter.name} SHOT THE MOON (Self-Subtract -26: ${shooter.handPoints} pts to ${shooter.name}${jackSuffix})!`;
    } else if (jackBonusSeat >= 0 && jackBonusSeat !== shooterIdx) {
      moonMsg = `${shooter.name} SHOT THE MOON! Rivals take +26 pts (${conjugateSubject(state.players[jackBonusSeat].name, 'take', 'takes')} +16 with J♦ -10 bonus)!`;
    } else if (jackBonusSeat === shooterIdx) {
      moonMsg = `${shooter.name} SHOT THE MOON (-10 pts with J♦)! All 3 rivals take +26 pts!`;
    } else {
      moonMsg = `${shooter.name} SHOT THE MOON! All 3 rivals take +26 pts!`;
    }

    state.history.push({
      seq: state.history.length + 1,
      actorId: shooter.id,
      actorName: shooter.name,
      kind: 'shoot_moon',
      points: usedOldMoonMinus26 ? -26 : 26,
      message: moonMsg,
    });
  } else {
    state.moonShooterId = undefined;
    state.players.forEach((p, idx) => {
      let delta = rawPenalties[idx];
      if (idx === jackBonusSeat) {
        delta -= 10;
      }
      p.handPoints = delta;
      p.totalScore = p.totalScore + delta;
    });
  }

  const someoneHitCeiling = state.players.some((p) => p.totalScore >= threshold);
  const sortedByLowest = [...state.players].sort((a, b) => a.totalScore - b.totalScore);
  const tiedForLowest =
    sortedByLowest.length > 1 && sortedByLowest[0].totalScore === sortedByLowest[1].totalScore;
  state.phase = someoneHitCeiling && !tiedForLowest ? 'match_over' : 'hand_over';

  const leader = sortedByLowest[0];

  if (shooterIdx >= 0) {
    const shooter = state.players[shooterIdx];
    const shootsClause = conjugateSubject(shooter.name, 'Shoot', 'Shoots');
    const winsClause = conjugateSubject(leader.name, 'Win', 'Wins');
    const moonTag = usedOldMoonMinus26
      ? `(${shooter.handPoints} pts Self-Subtract)`
      : jackBonusSeat >= 0 && jackBonusSeat !== shooterIdx
        ? '(+26 to Rivals, +16 w/ J♦)'
        : '(+26 to Rivals)';
    state.headline =
      state.phase === 'match_over'
        ? `${shootsClause} the Moon — ${winsClause} Hearts!`
        : someoneHitCeiling && tiedForLowest
          ? `${shootsClause} the Moon — Sudden-Death Tiebreak Hand!`
          : `${shooter.name} SHOT THE MOON ${moonTag}!`;
  } else {
    const winsClause = conjugateSubject(leader.name, 'Win', 'Wins');
    const leadsClause = conjugateSubject(leader.name, 'Lead', 'Leads');
    state.headline =
      state.phase === 'match_over'
        ? `${winsClause} Hearts with Lowest Score (${leader.totalScore} pts)!`
        : someoneHitCeiling && tiedForLowest
          ? `Tied at ${leader.totalScore} pts — Sudden-Death Tiebreak Hand!`
          : `Hand ${state.handNumber} Complete — ${leadsClause} (${leader.totalScore} pts)`;
  }

  state.detail = state.players
    .map((p) => `${p.name}: ${p.totalScore} (${p.handPoints > 0 ? '+' : ''}${p.handPoints})`)
    .join(' • ');

  state.history.push({
    seq: state.history.length + 1,
    actorId: leader.id,
    actorName: leader.name,
    kind: 'hand_end',
    message: `${state.headline} • ${state.detail}`,
  });
}

export function applyHeartsAction(state: HeartsState, action: HeartsAction): HeartsState {
  const next = structuredClone(state);
  const rng = createGameRng(
    next.config.seed,
    next.handNumber,
    next.trickNumber,
    next.history.length,
    next.seedState || 1,
  );

  if (action.type === 'START_NEXT_HAND') {
    if (next.phase !== 'hand_over') return next;
    return dealHeartsHand(
      next.config,
      next.players,
      next.handNumber + 1,
      next.players[0].name,
    );
  }

  if (action.type === 'TOGGLE_PASS_CARD') {
    if (next.phase !== 'passing') return next;
    const human = next.players[0];
    if (!human.hand.some((c) => c.id === action.cardId)) return next;
    const existingIdx = next.selectedPassCardIds.indexOf(action.cardId);
    if (existingIdx >= 0) {
      next.selectedPassCardIds.splice(existingIdx, 1);
    } else if (next.selectedPassCardIds.length < 3) {
      next.selectedPassCardIds.push(action.cardId);
    } else {
      // Replace oldest selection smoothly so player never gets stuck at 3!
      next.selectedPassCardIds.shift();
      next.selectedPassCardIds.push(action.cardId);
    }
    next.detail =
      next.selectedPassCardIds.length === 3
        ? '3 cards selected — tap Pass 3 ▸ to pass!'
        : `Select ${3 - next.selectedPassCardIds.length} more card${3 - next.selectedPassCardIds.length === 1 ? '' : 's'} to pass.`;
    next.seedState = advanceSeedState(next.seedState, next.config.seed, (next.history.length ^ 0x4e01) >>> 0);
    return next;
  }

  if (action.type === 'CONFIRM_PASS') {
    if (next.phase !== 'passing' || next.selectedPassCardIds.length !== 3) return next;
    // Strict guard: human must pass 3 DISTINCT valid card IDs currently in hand!
    const uniqueHumanPassIds = new Set(next.selectedPassCardIds);
    if (
      uniqueHumanPassIds.size !== 3 ||
      !next.selectedPassCardIds.every((id) => next.players[0].hand.some((c) => c.id === id))
    ) {
      return state;
    }

    const offset =
      next.passDirection === 'left' ? 1 : next.passDirection === 'right' ? 3 : 2;

    const outgoing: Card[][] = [[], [], [], []];
    for (let seat = 0; seat < 4; seat += 1) {
      const p = next.players[seat];
      const rawIds =
        seat === 0
          ? [...next.selectedPassCardIds]
          : chooseCpuPassThree(p.hand, next.config.mode, next.config.difficulty, rng, p.mascotId);
      const distinctValidIds: string[] = [];
      for (const id of rawIds) {
        if (!distinctValidIds.includes(id) && p.hand.some((c) => c.id === id)) {
          distinctValidIds.push(id);
        }
      }
      for (const c of p.hand) {
        if (distinctValidIds.length >= 3) break;
        if (!distinctValidIds.includes(c.id)) distinctValidIds.push(c.id);
      }
      for (const id of distinctValidIds.slice(0, 3)) {
        const ix = p.hand.findIndex((c) => c.id === id);
        if (ix >= 0) outgoing[seat].push(p.hand.splice(ix, 1)[0]);
      }
    }

    const passedCardsBySeat: Record<string, { recipientId: string; cards: Card[] }> = {};
    for (let seat = 0; seat < 4; seat += 1) {
      const dest = (seat + offset) % 4;
      passedCardsBySeat[next.players[seat].id] = {
        recipientId: next.players[dest].id,
        cards: outgoing[seat].map((c) => ({ ...c })),
      };
      next.players[dest].hand = sortHeartsHand([...next.players[dest].hand, ...outgoing[seat]]);
    }
    next.passedCardsBySeat = passedCardsBySeat;

    const senderToHuman = (4 - offset) % 4;
    next.newlyReceivedPassCardIds = outgoing[senderToHuman].map((c) => c.id);
    next.selectedPassCardIds = [];
    next.phase = 'playing';
    const starter = findTwoOfClubsSeat(next.players);
    next.activePlayerIndex = starter;
    next.leadPlayerIndex = starter;

    const sName = next.players[starter].name;
    next.history.push({
      seq: next.history.length + 1,
      actorId: 'human',
      actorName: next.players[0].name,
      kind: 'pass_cards',
      message: `Passed 3 cards ${next.passDirection}. ${conjugateSubject(sName, 'hold', 'holds')} 2♣ and ${isSecondPersonSubject(sName) ? 'lead' : 'leads'} Trick 1!`,
    });
    next.headline = `${conjugateSubject(sName, 'Lead', 'Leads')} Trick 1 with 2♣`;
    next.detail = 'Follow lead suit; dodge Hearts (+1) and the Queen of Spades (+13)!';
    next.seedState = advanceSeedState(next.seedState, next.config.seed, (next.history.length ^ 0x4e02) >>> 0);
    return next;
  }

  if (action.type === 'PLAY_CARD') {
    if (next.phase !== 'playing') return next;
    const seatIdx = next.activePlayerIndex;
    const actor = next.players[seatIdx];
    if (!actor || actor.id !== action.actorId) return next;

    const legal = getLegalHeartsCards(next, seatIdx);
    if (!legal.some((c) => c.id === action.cardId)) return next;

    const ix = actor.hand.findIndex((c) => c.id === action.cardId);
    const played = actor.hand.splice(ix, 1)[0];
    if (seatIdx === 0 && next.newlyReceivedPassCardIds) {
      next.newlyReceivedPassCardIds = undefined;
    }

    if (next.currentTrick.length > 0) {
      const leadSuit = next.currentTrick[0].card.suit;
      if (played.suit !== leadSuit) {
        next.knownVoidSuits[actor.id] = {
          ...next.knownVoidSuits[actor.id],
          [leadSuit]: true,
        };
      }
    }
    if (
      played.suit === 'hearts' ||
      (Boolean(next.config.heartsQueenBreaks) && played.id === QUEEN_OF_SPADES_ID)
    ) {
      next.heartsBroken = true;
    }

    next.currentTrick.push({
      playerId: actor.id,
      seatIndex: seatIdx,
      card: played,
    });
    next.publicPlayedCards.push(played);

    const cardLabel = `${getRankShortLabel(played.rank)}${getSuitSymbol(played.suit)}`;
    next.history.push({
      seq: next.history.length + 1,
      actorId: actor.id,
      actorName: actor.name,
      kind: 'play_card',
      card: played,
      message: `${conjugateSubject(actor.name, 'play', 'plays')} ${cardLabel}.`,
    });

    if (next.currentTrick.length < 4) {
      next.activePlayerIndex = (seatIdx + 1) % 4;
      const upcoming = next.players[next.activePlayerIndex];
      next.headline = `${conjugateSubject(actor.name, 'Play', 'Plays')} ${cardLabel}`;
      const leadSuitKey = next.currentTrick[0].card.suit;
      const leadSuitName = leadSuitKey.charAt(0).toUpperCase() + leadSuitKey.slice(1);
      next.detail = upcoming.isHuman
        ? `Your turn to follow ${getSuitSymbol(leadSuitKey)} ${leadSuitName}.`
        : `${upcoming.name} to follow ${getSuitSymbol(leadSuitKey)} ${leadSuitName}.`;
      next.seedState = advanceSeedState(next.seedState, next.config.seed, (next.history.length ^ 0x4e03) >>> 0);
      return next;
    }

    // All 4 cards played -> resolve trick winner!
    const leadSuit = next.currentTrick[0].card.suit;
    let winningPlay = next.currentTrick[0];
    for (const play of next.currentTrick) {
      if (play.card.suit === leadSuit && play.card.rank > winningPlay.card.rank) {
        winningPlay = play;
      }
    }

    const winner = next.players[winningPlay.seatIndex];
    const trickCards = next.currentTrick.map((t) => t.card);
    winner.capturedCards.push(...trickCards);
    winner.tricksWonThisHand += 1;

    const rawPts = trickCards.reduce((s, c) => s + getRawHeartPenaltyPoints(c), 0);
    const hasJackBonus =
      next.config.mode === 'jack_diamonds' &&
      trickCards.some((c) => c.id === JACK_OF_DIAMONDS_ID);
    const netTrickPts = rawPts - (hasJackBonus ? 10 : 0);

    next.lastCompletedTrick = {
      plays: [...next.currentTrick],
      winnerId: winner.id,
      pointsInTrick: netTrickPts,
    };
    next.currentTrick = [];

    next.history.push({
      seq: next.history.length + 1,
      actorId: winner.id,
      actorName: winner.name,
      kind: 'trick_win',
      card: winningPlay.card,
      points: netTrickPts,
      message: `${conjugateSubject(winner.name, 'take', 'takes')} Trick ${next.trickNumber} with ${getRankShortLabel(winningPlay.card.rank)}${getSuitSymbol(winningPlay.card.suit)}${rawPts > 0 ? ` (+${rawPts} pts)` : ''}${hasJackBonus ? ' (J♦ -10 bonus!)' : ''}.`,
    });

    if (next.trickNumber >= 13 || next.players.every((p) => p.hand.length === 0)) {
      scoreCompletedHeartsHand(next);
    } else {
      next.trickNumber += 1;
      next.leadPlayerIndex = winningPlay.seatIndex;
      next.activePlayerIndex = winningPlay.seatIndex;
      const hasQueenSpades = trickCards.some((c) => c.id === QUEEN_OF_SPADES_ID);
      const trickDramaPrefix = hasQueenSpades
        ? 'Q♠ DROPPED! '
        : hasJackBonus
          ? 'J♦ BONUS (-10)! '
          : '';
      next.headline = `${trickDramaPrefix}${conjugateSubject(winner.name, 'Take', 'Takes')} Trick ${next.trickNumber - 1}${netTrickPts !== 0 ? ` (${netTrickPts > 0 ? '+' : ''}${netTrickPts} pts)` : ''}`;
      next.detail = `${conjugateSubject(winner.name, 'lead', 'leads')} Trick ${next.trickNumber}${next.heartsBroken ? ' • ♥ Hearts Broken' : ' • ♥ Hearts Locked'}.`;
    }

    next.seedState = advanceSeedState(next.seedState, next.config.seed, (next.history.length ^ 0x4e04) >>> 0);
    return next;
  }

  if (action.type === 'CLAIM_REMAINING_TRICKS') {
    const seatIdx = action.seatIndex ?? next.activePlayerIndex;
    if (!canClaimRemainingHeartsTricks(next, seatIdx)) return next;

    const winner = next.players[seatIdx];
    const claimedTricks = winner.hand.length;
    const finalTrickPlays: HeartsTrickPlay[] = next.players
      .filter((p) => p.hand.length > 0)
      .map((p, ix) => {
        const sorted = [...p.hand].sort((a, b) => b.rank - a.rank);
        const topCard = p.id === winner.id ? sorted[0] : sorted[sorted.length - 1];
        return {
          playerId: p.id,
          seatIndex: next.players.findIndex((pl) => pl.id === p.id) ?? ix,
          card: topCard,
        };
      });

    const sweptCards: Card[] = [];
    for (const p of next.players) {
      sweptCards.push(...p.hand);
      p.hand = [];
    }

    winner.capturedCards.push(...sweptCards);
    winner.tricksWonThisHand += claimedTricks;
    next.publicPlayedCards.push(...sweptCards);
    if (
      sweptCards.some(
        (c) =>
          c.suit === 'hearts' ||
          (Boolean(next.config.heartsQueenBreaks) && c.id === QUEEN_OF_SPADES_ID),
      )
    ) {
      next.heartsBroken = true;
    }

    const sweptRawPts = sweptCards.reduce((s, c) => s + getRawHeartPenaltyPoints(c), 0);
    const sweptJackBonus =
      next.config.mode === 'jack_diamonds' &&
      sweptCards.some((c) => c.id === JACK_OF_DIAMONDS_ID);
    const sweptNetPts = sweptRawPts - (sweptJackBonus ? 10 : 0);

    next.lastCompletedTrick = {
      plays: finalTrickPlays,
      winnerId: winner.id,
      pointsInTrick: sweptNetPts,
    };
    next.currentTrick = [];
    next.trickNumber = Math.min(13, next.trickNumber + Math.max(0, claimedTricks - 1));

    const masterCard = finalTrickPlays.find((t) => t.playerId === winner.id)?.card;
    next.history.push({
      seq: next.history.length + 1,
      actorId: winner.id,
      actorName: winner.name,
      kind: 'trick_claim',
      card: masterCard,
      points: sweptNetPts,
      message: `${conjugateSubject(winner.name, 'claim', 'claims')} the remaining ${claimedTricks} trick${claimedTricks === 1 ? '' : 's'} (unbeatable sweep)!`,
    });

    scoreCompletedHeartsHand(next);
    next.seedState = advanceSeedState(next.seedState, next.config.seed, (next.history.length ^ 0x4e05) >>> 0);
    return next;
  }

  return next;
}

export function claimRemainingHeartsTricks(
  state: HeartsState,
  seatIndex = 0,
): HeartsState {
  return applyHeartsAction(state, { type: 'CLAIM_REMAINING_TRICKS', seatIndex });
}

export function assertHeartsCardConservation52(state: HeartsState): void {
  const seen = new Set<string>();
  const add = (c: Card, loc: string) => {
    if (seen.has(c.id)) throw new Error(`Duplicate Hearts card ${c.id} in ${loc}`);
    seen.add(c.id);
  };
  for (const p of state.players) {
    for (const c of p.hand) add(c, `${p.id}.hand`);
    for (const c of p.capturedCards) add(c, `${p.id}.captured`);
  }
  for (const t of state.currentTrick) add(t.card, 'currentTrick');
  if (seen.size !== 52) {
    throw new Error(`Hearts 52-card conservation violated: ${seen.size}`);
  }
}
