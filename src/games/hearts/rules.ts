import {
  conjugateSubject,
  getMascotDef,
  getRankShortLabel,
  getSuitSymbol,
} from '../../core/catalog';
import { mulberry32, type Prng } from '../../core/rng';
import type { Card, DifficultyTier, MascotId, Suit } from '../../core/types';
import { createStandardDeck } from '../go-fish/rules';
import { getMascotFavoriteSuit, getPersonalityProfile } from '../personalities';

export type HeartsMode = 'classic' | 'jack_diamonds';
export type PassDirection = 'left' | 'right' | 'across' | 'hold';

export interface HeartsConfig {
  mode: HeartsMode;
  opponents: [MascotId, MascotId, MascotId]; // 4P: Human + West, North, East
  difficulty: DifficultyTier;
  targetMode: 'quick' | 'standard' | 'grand'; // Match ends at 50 / 100 / 150 pts; LOWEST score wins!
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
    case 'standard':
      return 100;
    case 'grand':
      return 150;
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
      return 'Cannot lead Hearts until Hearts are broken!';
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
    const shuffled = rng.shuffle(hand);
    return [shuffled[0].id, shuffled[1].id, shuffled[2].id];
  }
  const profile = getPersonalityProfile(mascotId);
  const spadeCount = hand.filter((c) => c.suit === 'spades').length;
  const suitCounts: Record<Suit, number> = { clubs: 0, diamonds: 0, spades: 0, hearts: 0 };
  for (const c of hand) suitCounts[c.suit] += 1;

  // Rocco Moon-hunt tell: if holding 6+ high control cards (J..A Hearts/Spades + Q♠), pass 3 lowest non-heart losers!
  const moonControlCount = hand.filter(
    (c) =>
      c.id === QUEEN_OF_SPADES_ID ||
      (c.suit === 'hearts' && c.rank >= 10) ||
      (c.rank >= 13),
  ).length;
  if (profile && profile.gambleAppetite >= 0.85 && moonControlCount >= 6) {
    const moonDitches = [...hand]
      .map((c) => ({
        id: c.id,
        score:
          (c.suit === 'hearts' || c.id === QUEEN_OF_SPADES_ID ? -50 : 0) + (20 - c.rank),
      }))
      .sort((a, b) => b.score - a.score);
    return [moonDitches[0].id, moonDitches[1].id, moonDitches[2].id];
  }

  const scored = hand.map((c) => {
    let danger: number = c.rank;
    if (c.id === QUEEN_OF_SPADES_ID) danger = spadeCount >= 5 ? 11 : 40;
    else if (c.suit === 'spades' && c.rank >= 13) danger = 36 + (c.rank - 13);
    else if (c.suit === 'hearts' && c.rank >= 11) danger = 22 + c.rank;
    else if (mode === 'jack_diamonds' && c.id === JACK_OF_DIAMONDS_ID) danger = -30; // Keep J♦ (-10 pts)!
    else if ((c.suit === 'clubs' || c.suit === 'diamonds') && suitCounts[c.suit] <= 2 && c.rank >= 8) {
      danger += profile?.id === 'aldous' ? 18 : 12; // Short-suit voiding!
    }
    // Barnaby's royalty blindspot: hates passing away his prized Club/Diamond Kings and Aces!
    if (
      profile &&
      profile.faceCardAttachment >= 0.75 &&
      (c.suit === 'clubs' || c.suit === 'diamonds') &&
      c.rank >= 13
    ) {
      danger -= 15;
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
  seed: number,
  humanName: string,
): HeartsState {
  const rng = mulberry32(seed >>> 0);
  const deck = rng.shuffle(createStandardDeck());

  const makePlayer = (idx: number, existing?: HeartsPlayer): HeartsPlayer => {
    const slice = sortHeartsHand(deck.slice(idx * 13, (idx + 1) * 13));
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

  const passDirection = getPassDirection(handNumber);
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
    seedState: Math.floor(rng.next() * 0xffffffff) >>> 0,
    headline: passLabel,
    detail: isHold
      ? 'No passing this hand! Whoever holds 2♣ opens Trick 1.'
      : `Tap 3 dangerous cards in your hand, then seal the Leather Pass Envelope to ${players[passTargetSeat].name}.`,
  };
}

export function createInitialHeartsState(
  config: HeartsConfig,
  humanName = 'You',
): HeartsState {
  const seed = (config.seed ?? Date.now()) >>> 0;
  return dealHeartsHand(config, null, 1, seed, humanName);
}

export function toHeartsCpuPublicView(state: HeartsState, seatIndex: number): HeartsCpuPublicView {
  const me = state.players[seatIndex];
  const legal = getLegalHeartsCards(state, seatIndex);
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
  if (view.difficulty === 'relaxed') {
    return legal[rng.nextInt(legal.length)];
  }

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
  const moonThreatRival = otherScores.find(
    (p) =>
      p.handRawPoints >= 14 &&
      view.playerScores.every((q) => q.id === p.id || q.handRawPoints === 0),
  );

  // Gambler Shoot-the-Moon instinct (Rocco): if no rival has taken points yet and we hold heavy control, press for the Moon!
  const highControlInHand = view.myHand.filter(
    (c) => (c.suit === 'hearts' && c.rank >= 11) || c.rank >= 13 || c.id === QUEEN_OF_SPADES_ID,
  ).length;
  const huntingOwnMoon = Boolean(
    profile &&
      profile.gambleAppetite >= 0.85 &&
      otherScores.every((p) => p.handRawPoints === 0) &&
      ((myScoreRow?.handRawPoints ?? 0) >= 5 || (view.trickNumber <= 6 && highControlInHand >= 5)),
  );
  if (huntingOwnMoon) {
    if (view.currentTrick.length === 0) {
      const winners = [...legal].sort((a, b) => b.rank - a.rank);
      return winners[0];
    }
    const leadS = view.currentTrick[0].card.suit;
    const highR = view.currentTrick
      .filter((t) => t.card.suit === leadS)
      .reduce((m, t) => Math.max(m, t.card.rank), 0);
    if (legal[0].suit === leadS) {
      const over = legal.filter((c) => c.rank > highR).sort((a, b) => b.rank - a.rank);
      if (over.length > 0) return over[0];
    }
  }

  // Leading a trick — uses knownVoidSuits & leader/moon-stopper awareness without peeking!
  if (view.currentTrick.length === 0) {
    const isTimidOpening = Boolean(
      profile && profile.openingTimidityTurns > 0 && view.trickNumber <= profile.openingTimidityTurns,
    );
    const scored = legal.map((c) => {
      let score = 20 - c.rank; // Prefer low leads that duck safely
      if (favSuit && c.suit === favSuit) score += 0.4;
      if (c.id === QUEEN_OF_SPADES_ID) score -= 50;
      if (c.suit === 'spades' && c.rank >= 13 && !queenGone) score -= 35;
      if (c.suit === 'spades' && c.rank <= 11 && !holdsQueen && !queenGone) {
        score += isTimidOpening ? -14 : 10; // Clover avoids smoking Q♠ early!
      }
      if (c.suit === 'hearts') score -= 8;

      // Count how many rivals are publicly known VOID in this suit (slough hazard if we hold high cards!)
      const voidRivalsInSuit = otherScores.filter(
        (p) => Boolean(view.knownVoidSuits[p.id]?.[c.suit]),
      );
      if (voidRivalsInSuit.length > 0) {
        if (!queenGone && !holdsQueen && c.rank >= 9) {
          // Avoid leading high cards into a rival void where Q♠ could be dumped on us!
          score -= 14 * voidRivalsInSuit.length;
        }
        // Conversely, if the lowest-score match leader is NOT void while another rival IS void, low leads can stick leader
        const leaderVoid = voidRivalsInSuit.some((p) => p.totalScore === lowestRivalScore);
        if (!leaderVoid && c.rank <= 6) {
          score += 5;
        }
      }
      if (holdsHighDangerSpade && !queenGone && c.suit === 'spades') {
        score -= 18;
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

  // Check if any yet-to-act seat after us is publicly known void in leadSuit (slough danger!)
  const playedSeats = new Set(view.currentTrick.map((t) => t.seatIndex));
  let remainingVoidDanger = false;
  for (let s = 0; s < 4; s += 1) {
    if (s !== view.mySeatIndex && !playedSeats.has(s)) {
      const pid = view.playerScores[s]?.id;
      if (pid && view.knownVoidSuits[pid]?.[leadSuit]) {
        remainingVoidDanger = true;
      }
    }
  }

  // Following lead suit
  if (legal[0].suit === leadSuit) {
    // Moon-stopper defense: if one rival has >=14 raw pts and everyone else has 0, take a cheap 1-2 pt heart trick to break their moon!
    if (
      moonThreatRival &&
      currentWinnerId === moonThreatRival.id &&
      trickPenalty > 0 &&
      trickPenalty <= 3 &&
      !view.currentTrick.some((t) => t.card.id === QUEEN_OF_SPADES_ID)
    ) {
      const stoppers = legal
        .filter((c) => c.rank > highestLeadRank && c.id !== QUEEN_OF_SPADES_ID)
        .sort((a, b) => a.rank - b.rank);
      if (stoppers.length > 0) return stoppers[0];
    }

    // If J♦ (-10) is in the trick, try to WIN it! (Mochi gets greedy even under slough danger!)
    const jackPenaltyCap = profile?.id === 'mochi' ? 12 : 8;
    const ignoreJackVoidDanger = profile?.id === 'mochi';
    if (
      hasJackBonus &&
      trickPenalty < jackPenaltyCap &&
      (!remainingVoidDanger || queenGone || ignoreJackVoidDanger)
    ) {
      const winners = legal.filter((c) => c.rank > highestLeadRank && c.id !== QUEEN_OF_SPADES_ID);
      if (winners.length > 0) {
        return winners[winners.length - 1];
      }
    }

    // Try to duck just UNDER highestLeadRank!
    const safeDucks = legal
      .filter((c) => c.rank < highestLeadRank && c.id !== QUEEN_OF_SPADES_ID)
      .sort((a, b) => b.rank - a.rank);
    if (safeDucks.length > 0) {
      const qSpade = legal.find((c) => c.id === QUEEN_OF_SPADES_ID);
      if (
        qSpade &&
        leadSuit === 'spades' &&
        highestLeadRank >= 13 &&
        (!moonThreatRival || currentWinnerId !== moonThreatRival.id)
      ) {
        return qSpade; // Legal Q♠ dump under A♠/K♠!
      }
      return safeDucks[0];
    }

    // Forced to go over highestLeadRank:
    if (isLastToAct && trickPenalty === 0 && (leadSuit !== 'spades' || queenGone)) {
      const nonQ = legal.filter((c) => c.id !== QUEEN_OF_SPADES_ID).sort((a, b) => b.rank - a.rank);
      if (nonQ.length > 0) return nonQ[0];
    }

    const nonQ = legal.filter((c) => c.id !== QUEEN_OF_SPADES_ID).sort((a, b) => a.rank - b.rank);
    return nonQ[0] ?? legal[0];
  }

  // Off-suit slough! Avoid feeding points to an active moon-shooter if we can keep 1 heart stopper!
  if (!moonThreatRival || currentWinnerId !== moonThreatRival.id) {
    const qSpade = legal.find((c) => c.id === QUEEN_OF_SPADES_ID);
    if (qSpade) return qSpade;
  }

  const highDangerSpade = legal
    .filter((c) => c.suit === 'spades' && c.rank >= 13 && !queenGone)
    .sort((a, b) => b.rank - a.rank);
  if (highDangerSpade.length > 0) return highDangerSpade[0];

  if (!moonThreatRival || currentWinnerId !== moonThreatRival.id) {
    const highHearts = legal
      .filter((c) => c.suit === 'hearts')
      .sort((a, b) => b.rank - a.rank);
    if (highHearts.length > 0) return highHearts[0];
  }

  const nonBonus = legal
    .filter((c) => !(view.mode === 'jack_diamonds' && c.id === JACK_OF_DIAMONDS_ID))
    .sort((a, b) => b.rank - a.rank);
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
    return {
      cardIds: [...picks],
      tactic: 'pass',
      reason: `Recommended Pass-3: ship high Spades/Hearts (${picks.map((id) => {
        const c = human.hand.find((x) => x.id === id)!;
        return `${getRankShortLabel(c.rank)}${getSuitSymbol(c.suit)}`;
      }).join(', ')}) to protect your low ducking cards.`,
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
  const view = toHeartsCpuPublicView(state, 0);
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
    return {
      cardIds: [pick.id],
      tactic: 'slough_queen',
      reason: 'Prime opportunity — dump the dreaded Q♠ (+13 pts) onto this trick right now!',
    };
  }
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

    if (pick.suit === leadSuit && pick.rank < highestLead.card.rank) {
      return {
        cardIds: [pick.id],
        tactic: 'duck',
        reason: `Duck safely with ${lbl} underneath ${winLbl} to dodge taking the trick.`,
      };
    }
    if (pick.suit !== leadSuit) {
      return {
        cardIds: [pick.id],
        tactic: 'slough_danger',
        reason: `Void in ${formatHeartsSuitLabel(leadSuit)} — slough high danger card ${lbl} safely off-suit!`,
      };
    }
    if (hasJackBonus && trickPenalty < 8 && pick.rank > highestLead.card.rank) {
      return {
        cardIds: [pick.id],
        tactic: 'capture_jack',
        reason: `Overtake ${winLbl} with ${lbl} to capture the Jack of Diamonds (-10 bonus pts)!`,
      };
    }
    if (state.currentTrick.length === 3 && trickPenalty === 0 && pick.rank > highestLead.card.rank) {
      const onlySuitLbl = formatHeartsSuitLabel(leadSuit).replace(/s \(/, ' (');
      return {
        cardIds: [pick.id],
        tactic: 'burn_high',
        reason:
          legal.length === 1
            ? `Only ${onlySuitLbl} in hand (mandatory follow-suit) — zero penalty points in this trick, so high ${lbl} sheds safely with zero risk.`
            : `Zero penalty points in this trick — safely shed high ${lbl} last-to-act with zero risk.`,
      };
    }
  }
  return {
    cardIds: [pick.id],
    tactic: state.currentTrick.length === 0 ? 'lead' : 'duck',
    reason:
      state.currentTrick.length === 0
        ? `Lead low ${lbl} to probe safely while keeping ducking control.`
        : `Play ${lbl} to keep your penalty tally safely low.`,
  };
}

function scoreCompletedHeartsHand(state: HeartsState): void {
  const rawPenalties = state.players.map((p) =>
    p.capturedCards.reduce((s, c) => s + getRawHeartPenaltyPoints(c), 0),
  );
  const shooterIdx = rawPenalties.findIndex((pts) => pts === 26);

  if (shooterIdx >= 0) {
    const shooter = state.players[shooterIdx];
    shooter.moonsShot += 1;
    state.moonShooterId = shooter.id;
    state.players.forEach((p, idx) => {
      let delta = idx === shooterIdx ? 0 : 26;
      if (
        state.config.mode === 'jack_diamonds' &&
        p.capturedCards.some((c) => c.id === JACK_OF_DIAMONDS_ID)
      ) {
        delta -= 10;
      }
      p.handPoints = delta;
      p.totalScore = p.totalScore + delta;
    });
    state.history.push({
      seq: state.history.length + 1,
      actorId: shooter.id,
      actorName: shooter.name,
      kind: 'shoot_moon',
      points: 26,
      message: `${shooter.name} SHOT THE MOON! All 3 rivals take +26 pts!`,
    });
  } else {
    state.moonShooterId = undefined;
    state.players.forEach((p, idx) => {
      let delta = rawPenalties[idx];
      if (
        state.config.mode === 'jack_diamonds' &&
        p.capturedCards.some((c) => c.id === JACK_OF_DIAMONDS_ID)
      ) {
        delta -= 10;
      }
      p.handPoints = delta;
      p.totalScore = p.totalScore + delta;
    });
  }

  const threshold = getHeartsEndThreshold(state.config.targetMode);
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
    state.headline = state.phase === 'match_over'
      ? `${shootsClause} the Moon — ${winsClause} Hearts!`
      : someoneHitCeiling && tiedForLowest
        ? `${shootsClause} the Moon — Sudden-Death Tiebreak Hand!`
        : `${shooter.name} SHOT THE MOON (+26 to Rivals)!`;
  } else {
    const winsClause = conjugateSubject(leader.name, 'Win', 'Wins');
    const leadsClause = conjugateSubject(leader.name, 'Lead', 'Leads');
    state.headline = state.phase === 'match_over'
      ? `${winsClause} Hearts with Lowest Score (${leader.totalScore} pts)!`
      : someoneHitCeiling && tiedForLowest
        ? `Tied at ${leader.totalScore} pts — Sudden-Death Tiebreak Hand!`
        : `Hand ${state.handNumber} Complete — ${leadsClause} (${leader.totalScore} pts)`;
  }

  state.detail = state.players
    .map((p) => `${p.name}: ${p.totalScore} (${p.handPoints >= 0 ? '+' : ''}${p.handPoints})`)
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
  const rng = mulberry32(next.seedState || 1);

  if (action.type === 'START_NEXT_HAND') {
    if (next.phase !== 'hand_over') return next;
    return dealHeartsHand(
      next.config,
      next.players,
      next.handNumber + 1,
      (next.seedState ^ 0x85ebca6b) >>> 0,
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
        ? '3 cards tucked into Leather Envelope — tap Envelope or Brass Seal to pass!'
        : `Select ${3 - next.selectedPassCardIds.length} more card${3 - next.selectedPassCardIds.length === 1 ? '' : 's'} to pass.`;
    return next;
  }

  if (action.type === 'CONFIRM_PASS') {
    if (next.phase !== 'passing' || next.selectedPassCardIds.length !== 3) return next;
    const offset =
      next.passDirection === 'left' ? 1 : next.passDirection === 'right' ? 3 : 2;

    const outgoing: Card[][] = [[], [], [], []];
    for (let seat = 0; seat < 4; seat += 1) {
      const p = next.players[seat];
      const ids =
        seat === 0
          ? [...next.selectedPassCardIds]
          : chooseCpuPassThree(p.hand, next.config.mode, next.config.difficulty, rng, p.mascotId);
      for (const id of ids) {
        const ix = p.hand.findIndex((c) => c.id === id);
        if (ix >= 0) outgoing[seat].push(p.hand.splice(ix, 1)[0]);
      }
    }

    for (let seat = 0; seat < 4; seat += 1) {
      const dest = (seat + offset) % 4;
      next.players[dest].hand = sortHeartsHand([...next.players[dest].hand, ...outgoing[seat]]);
    }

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
      message: `Passed 3 cards ${next.passDirection}. ${conjugateSubject(sName, 'hold', 'holds')} 2♣ and ${sName === 'You' ? 'lead' : 'leads'} Trick 1!`,
    });
    next.headline = `${conjugateSubject(sName, 'Lead', 'Leads')} Trick 1 with 2♣`;
    next.detail = 'Follow lead suit; dodge Hearts (+1) and the Queen of Spades (+13)!';
    next.seedState = Math.floor(rng.next() * 0xffffffff) >>> 0;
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
    if (played.suit === 'hearts') {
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
      next.detail = `${upcoming.name} to follow ${getSuitSymbol(next.currentTrick[0].card.suit)} ${next.currentTrick[0].card.suit}.`;
      next.seedState = Math.floor(rng.next() * 0xffffffff) >>> 0;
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

    next.lastCompletedTrick = {
      plays: [...next.currentTrick],
      winnerId: winner.id,
      pointsInTrick: rawPts - (hasJackBonus ? 10 : 0),
    };
    next.currentTrick = [];

    next.history.push({
      seq: next.history.length + 1,
      actorId: winner.id,
      actorName: winner.name,
      kind: 'trick_win',
      card: winningPlay.card,
      points: rawPts,
      message: `${conjugateSubject(winner.name, 'take', 'takes')} Trick ${next.trickNumber} with ${getRankShortLabel(winningPlay.card.rank)}${getSuitSymbol(winningPlay.card.suit)}${rawPts > 0 ? ` (+${rawPts} pts)` : ''}${hasJackBonus ? ' (J♦ -10 bonus!)' : ''}.`,
    });

    if (next.trickNumber >= 13 || next.players.every((p) => p.hand.length === 0)) {
      scoreCompletedHeartsHand(next);
    } else {
      next.trickNumber += 1;
      next.leadPlayerIndex = winningPlay.seatIndex;
      next.activePlayerIndex = winningPlay.seatIndex;
      const isYou = winner.name === 'You';
      next.headline = `${winner.name} ${isYou ? 'Take' : 'Takes'} Trick ${next.trickNumber - 1}${rawPts > 0 ? ` (+${rawPts} pts)` : ''}`;
      next.detail = `${winner.name} ${isYou ? 'lead' : 'leads'} Trick ${next.trickNumber}${next.heartsBroken ? ' • ♥ Hearts Broken' : ' • ♥ Hearts Locked'}.`;
    }

    next.seedState = Math.floor(rng.next() * 0xffffffff) >>> 0;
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
    if (sweptCards.some((c) => c.suit === 'hearts')) {
      next.heartsBroken = true;
    }

    const sweptRawPts = sweptCards.reduce((s, c) => s + getRawHeartPenaltyPoints(c), 0);
    const sweptJackBonus =
      next.config.mode === 'jack_diamonds' &&
      sweptCards.some((c) => c.id === JACK_OF_DIAMONDS_ID);

    next.lastCompletedTrick = {
      plays: finalTrickPlays,
      winnerId: winner.id,
      pointsInTrick: sweptRawPts - (sweptJackBonus ? 10 : 0),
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
      points: sweptRawPts,
      message: `${conjugateSubject(winner.name, 'claim', 'claims')} the remaining ${claimedTricks} trick${claimedTricks === 1 ? '' : 's'} (TRAM)!`,
    });

    scoreCompletedHeartsHand(next);
    next.seedState = Math.floor(rng.next() * 0xffffffff) >>> 0;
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
