import {
  conjugateSubject,
  formatPossessive,
  getMascotDef,
  getRankPluralLabel,
  getRankShortLabel,
  getSuitSymbol,
  isSecondPersonSubject,
} from '../../core/catalog';
import { mulberry32, type Prng } from '../../core/rng';
import type { Card, DifficultyTier, MascotId, Suit } from '../../core/types';
import {
  advanceSeedState,
  createGameRng,
  dealRoundRobinClockwise,
  physicalShuffleDeck,
} from '../cardPhysicsRng';
import { createStandardDeck } from '../go-fish/rules';
import { getMascotFavoriteSuit, getPersonalityProfile } from '../personalities';

export type CrazyEightsMode = 'countdown_club' | 'classic';

export interface CrazyEightsConfig {
  mode: CrazyEightsMode;
  playerCount: 2 | 3 | 4;
  opponents: MascotId[];
  difficulty: DifficultyTier;
  targetMode: 'quick' | 'standard' | 'grand'; // 50 / 100 / 200 pts
  /** Optional house rule: 'unlimited' (draw until match) vs 'draw_1' (draw 1 & pass if unplayable). */
  drawLimit?: 'unlimited' | 'draw_1';
  seed?: number;
}

export interface CrazyEightsPlayer {
  id: string;
  name: string;
  isHuman: boolean;
  mascotId?: MascotId;
  hand: Card[];
  score: number;
  handsWon: number;
}

export interface CrazyEightsEvent {
  seq: number;
  actorId: string;
  actorName: string;
  kind: 'deal' | 'play_card' | 'wild_suit' | 'draw_card' | 'pass_turn' | 'hand_win';
  card?: Card;
  chosenSuit?: Suit;
  count?: number;
  message: string;
}

export interface CrazyEightsState {
  config: CrazyEightsConfig;
  handNumber: number;
  turnNumber: number;
  phase: 'playing' | 'choosing_wild_suit' | 'hand_over' | 'match_over';
  activePlayerIndex: number;
  direction: 1 | -1;
  players: CrazyEightsPlayer[];
  stock: Card[];
  discardPile: Card[];
  activeSuit: Suit;
  /** True ONLY when activeSuit was declared by an actual Wild 8; resets false on any normal non-8 play. */
  isWildSuitDeclared?: boolean;
  pendingDrawCount: number; // > 0 when Draw-2 chain is active in countdown_club
  pendingWildCard?: Card;
  hasDrawnThisTurn?: boolean;
  knownVoidSuits?: Record<string, Partial<Record<Suit, boolean>>>;
  consecutivePasses: number;
  recycleCountSinceReduction?: number;
  minTotalHandCards?: number;
  turnsSinceProgress?: number;
  unassistedShedsSinceRecycle?: number;
  lastRecycledStockSize?: number;
  history: CrazyEightsEvent[];
  undosUsed: number;
  seedState: number;
  headline: string;
  detail: string;
}

export type CrazyEightsAction =
  | { type: 'PLAY_CARD'; actorId: string; cardId: string; chosenSuit?: Suit }
  | { type: 'CHOOSE_WILD_SUIT'; actorId: string; suit: Suit }
  | { type: 'DRAW'; actorId: string }
  | { type: 'PASS_AFTER_DRAW'; actorId: string }
  | { type: 'START_NEXT_HAND' };

/**
 * Compile-time zero-peeking CPU public view: never exposes other players' Card[] hands or stock order!
 */
export interface CrazyEightsCpuPublicView {
  mode: CrazyEightsMode;
  difficulty: DifficultyTier;
  myPlayerId: string;
  mascotId?: MascotId;
  myHand: Card[];
  topDiscard: Card;
  activeSuit: Suit;
  pendingDrawCount: number;
  hasDrawnThisTurn?: boolean;
  direction: 1 | -1;
  stockCount: number;
  players: Array<{ id: string; handCount: number; score: number }>;
  publicDiscards: Card[];
  knownVoidSuits?: Record<string, Partial<Record<Suit, boolean>>>;
}

export function getCrazyEightsTargetScore(mode: CrazyEightsConfig['targetMode']): number {
  switch (mode) {
    case 'quick':
      return 50;
    case 'grand':
      return 200;
    case 'standard':
    default:
      return 100;
  }
}

export function getCrazyEightsCardPenalty(card: Card): number {
  if (card.rank === 8) return 50;
  if (card.rank >= 11 && card.rank <= 13) return 10;
  if (card.rank === 14) return 1;
  return card.rank;
}

export function isCrazyEightsCardPlayable(state: CrazyEightsState, card: Card): boolean {
  if (state.phase !== 'playing') return false;
  if (state.pendingDrawCount > 0) {
    // When under a Draw-2 chain, only another 2 can stack/deflect!
    return state.config.mode === 'countdown_club' && card.rank === 2;
  }
  if (card.rank === 8) return true;
  const top = state.discardPile[state.discardPile.length - 1];
  if (!top) return true;
  return card.suit === state.activeSuit || card.rank === top.rank;
}

export function getPlayableCards(state: CrazyEightsState, hand: Card[]): Card[] {
  return hand.filter((c) => isCrazyEightsCardPlayable(state, c));
}

function formatSuitTitle(suit: Suit): string {
  return suit.charAt(0).toUpperCase() + suit.slice(1);
}

function advanceIndex(idx: number, step: number, count: number): number {
  return (((idx + step) % count) + count) % count;
}

function getTotalHandCards(state: CrazyEightsState): number {
  return state.players.reduce((sum, p) => sum + p.hand.length, 0);
}

function replenishStockFromDiscards(state: CrazyEightsState): boolean {
  if (state.stock.length > 0 || state.discardPile.length <= 1) return false;
  const top = state.discardPile[state.discardPile.length - 1];
  const under = state.discardPile.slice(0, -1);
  const rng = createGameRng(
    state.config.seed,
    state.handNumber,
    state.turnNumber,
    state.history.length,
    0xc8570c,
  );
  state.stock = physicalShuffleDeck(under, rng);
  state.discardPile = [top];

  // Track stock recycles without a strict drop in total hand cards (prevents infinite 4-Eight / rank-suit loops).
  const totalInHands = getTotalHandCards(state);
  if (state.minTotalHandCards === undefined) {
    state.minTotalHandCards = totalInHands;
  }
  state.recycleCountSinceReduction = (state.recycleCountSinceReduction ?? 0) + 1;
  state.lastRecycledStockSize = under.length;
  if (state.recycleCountSinceReduction === 1) {
    state.turnsSinceProgress = 0;
    state.unassistedShedsSinceRecycle = 0;
  }
  return true;
}

function dealHandIntoState(
  config: CrazyEightsConfig,
  existingPlayers: CrazyEightsPlayer[] | null,
  handNumber: number,
  humanName: string,
): CrazyEightsState {
  const rng = createGameRng(config.seed, handNumber, 0xc80008);
  const deck = physicalShuffleDeck(createStandardDeck(), rng);

  const players: CrazyEightsPlayer[] = existingPlayers
    ? existingPlayers.map((p) => ({ ...p, hand: [] }))
    : [
        {
          id: 'human',
          name: humanName,
          isHuman: true,
          hand: [],
          score: 0,
          handsWon: 0,
        },
        ...config.opponents.slice(0, config.playerCount - 1).map((mId, idx) => ({
          id: `cpu-${idx + 1}`,
          name: getMascotDef(mId).name,
          isHuman: false,
          mascotId: mId,
          hand: [],
          score: 0,
          handsWon: 0,
        })),
      ];

  const starterIdx = (handNumber - 1) % players.length;
  const dealPerSeat = players.length === 2 ? 7 : 5;
  const { hands, remainingStock } = dealRoundRobinClockwise(
    deck,
    players.length,
    dealPerSeat,
    starterIdx,
  );
  for (let i = 0; i < players.length; i += 1) {
    players[i].hand = hands[i];
  }

  // Bicycle verbatim starter-8 burial: pop top card; if it's an 8 and any non-8 exists in stock,
  // bury it randomly into the middle of stock (never leaving it trapped at stock[0]) and pop next top card.
  const stock = [...remainingStock];
  let upcard = stock.pop()!;
  let buryAttempts = 0;
  while (upcard.rank === 8 && stock.some((c) => c.rank !== 8)) {
    buryAttempts += 1;
    const rawIdx =
      stock.length <= 1 || buryAttempts > 16
        ? 0
        : 1 + rng.nextInt(Math.max(1, stock.length - 1));
    const insertIdx = Math.max(0, Math.min(stock.length - 1, rawIdx));
    stock.splice(insertIdx, 0, upcard);
    upcard = stock.pop()!;
  }

  const knownVoidSuits: Record<string, Partial<Record<Suit, boolean>>> = {};
  for (const p of players) {
    knownVoidSuits[p.id] = {};
  }

  return {
    config,
    handNumber,
    turnNumber: 1,
    phase: 'playing',
    activePlayerIndex: starterIdx,
    direction: 1,
    players,
    stock,
    discardPile: [upcard],
    activeSuit: upcard.suit,
    isWildSuitDeclared: false,
    pendingDrawCount: 0,
    hasDrawnThisTurn: false,
    knownVoidSuits,
    consecutivePasses: 0,
    recycleCountSinceReduction: 0,
    minTotalHandCards: undefined,
    turnsSinceProgress: 0,
    unassistedShedsSinceRecycle: 0,
    lastRecycledStockSize: undefined,
    history: [
      {
        seq: 1,
        actorId: players[starterIdx].id,
        actorName: players[starterIdx].name,
        kind: 'deal',
        card: upcard,
        message: `Hand ${handNumber}: Starter card ${getRankShortLabel(upcard.rank)}${getSuitSymbol(upcard.suit)} (${formatSuitTitle(upcard.suit)}).`,
      },
    ],
    undosUsed: 0,
    seedState: advanceSeedState(rng.getState(), config.seed, (handNumber ^ 0xc80008) >>> 0),
    headline: `Match ${getSuitSymbol(upcard.suit)} ${upcard.suit.toUpperCase()} or ${getRankPluralLabel(upcard.rank)}`,
    detail: `${conjugateSubject(players[starterIdx].name, 'lead', 'leads')} Hand ${handNumber}. Wild 8s shift the active suit!`,
  };
}

export function createInitialCrazyEightsState(
  config: CrazyEightsConfig,
  humanName = 'You',
): CrazyEightsState {
  return dealHandIntoState(config, null, 1, humanName);
}

export function toCrazyEightsCpuPublicView(
  state: CrazyEightsState,
  myPlayerId: string,
): CrazyEightsCpuPublicView {
  const me = state.players.find((p) => p.id === myPlayerId)!;
  return {
    mode: state.config.mode,
    difficulty: state.config.difficulty,
    myPlayerId,
    mascotId: me.mascotId,
    myHand: me.hand.map((c) => ({ ...c })),
    topDiscard: { ...state.discardPile[state.discardPile.length - 1] },
    activeSuit: state.activeSuit,
    pendingDrawCount: state.pendingDrawCount,
    hasDrawnThisTurn: Boolean(state.hasDrawnThisTurn),
    direction: state.direction,
    stockCount: state.stock.length,
    players: state.players.map((p) => ({
      id: p.id,
      handCount: p.hand.length,
      score: p.score,
    })),
    publicDiscards: state.discardPile.map((c) => ({ ...c })),
    knownVoidSuits: state.knownVoidSuits ? structuredClone(state.knownVoidSuits) : {},
  };
}

function pickBestWildSuit(
  hand: Card[],
  excludeCardId?: string,
  mascotId?: MascotId,
  options?: {
    nextPlayerVoids?: Partial<Record<Suit, boolean>>;
    useVoidMemory?: boolean;
    publicDiscards?: readonly Card[];
    difficulty?: DifficultyTier;
    avoidSuitIfPossible?: Suit;
    isOneCardEmergency?: boolean;
  },
): Suit {
  const suits: Suit[] = ['spades', 'hearts', 'diamonds', 'clubs'];
  const counts: Record<Suit, number> = { spades: 0, hearts: 0, diamonds: 0, clubs: 0 };
  const heldPerSuit: Record<Suit, number> = { spades: 0, hearts: 0, diamonds: 0, clubs: 0 };
  if (mascotId) {
    counts[getMascotFavoriteSuit(mascotId)] += 2.5;
  }
  for (const c of hand) {
    if (c.id === excludeCardId || c.rank === 8) continue;
    heldPerSuit[c.suit] += 1;
    counts[c.suit] += 10 + getCrazyEightsCardPenalty(c) * 0.25;
  }
  if (options?.avoidSuitIfPossible) {
    const otherSuitHeld = suits.some(
      (s) => s !== options.avoidSuitIfPossible && heldPerSuit[s] > 0,
    );
    if (options.isOneCardEmergency) {
      // Blocking a 1-card rival (LAST CARD!) takes decisive priority over staying in the same active suit.
      counts[options.avoidSuitIfPossible] -= otherSuitHeld ? 26 : 14;
    } else if (otherSuitHeld) {
      counts[options.avoidSuitIfPossible] -= 8;
    }
  }
  if (options?.useVoidMemory && options.nextPlayerVoids) {
    for (const s of suits) {
      if (options.nextPlayerVoids[s]) {
        // Never let a 0-card void suit (+favSuit) outrank a suit we actually hold unless blocking a 1-card emergency!
        counts[s] += options.isOneCardEmergency
          ? heldPerSuit[s] > 0
            ? 24
            : 10
          : heldPerSuit[s] > 0
            ? 16
            : 4.5;
      }
    }
  }
  if (options?.difficulty === 'master' && options.publicDiscards) {
    const seenPerSuit: Record<Suit, number> = { spades: 0, hearts: 0, diamonds: 0, clubs: 0 };
    for (const c of options.publicDiscards) seenPerSuit[c.suit] += 1;
    for (const c of hand) seenPerSuit[c.suit] += 1;
    for (const s of suits) {
      if (heldPerSuit[s] > 0) {
        counts[s] += seenPerSuit[s] * 0.8;
      }
    }
  }
  return suits.reduce((best, s) => (counts[s] > counts[best] ? s : best), 'spades' as Suit);
}

export function chooseCrazyEightsCpuAction(
  view: CrazyEightsCpuPublicView,
  rng: Prng,
): CrazyEightsAction {
  const profile = getPersonalityProfile(view.mascotId);
  const playable = view.myHand.filter((card) => {
    if (view.pendingDrawCount > 0) {
      return view.mode === 'countdown_club' && card.rank === 2;
    }
    if (card.rank === 8) return true;
    return card.suit === view.activeSuit || card.rank === view.topDiscard.rank;
  });

  if (playable.length === 0) {
    return view.hasDrawnThisTurn
      ? { type: 'PASS_AFTER_DRAW', actorId: view.myPlayerId }
      : { type: 'DRAW', actorId: view.myPlayerId };
  }

  const nonEights = playable.filter((c) => c.rank !== 8);
  const hasLegalActiveSuitNonEight = nonEights.some((c) => c.suit === view.activeSuit);

  if (view.difficulty === 'relaxed') {
    // Relaxed casual play: simple randomness, ignores voids & countdown traps, never commits Wild-8 same-suit suicide.
    const safeRelaxed = playable.filter((c) => {
      if (c.rank !== 8 || !hasLegalActiveSuitNonEight) return true;
      const chosen = pickBestWildSuit(view.myHand, c.id, view.mascotId);
      return chosen !== view.activeSuit;
    });
    const pool =
      nonEights.length > 0 && rng.next() < 0.65
        ? nonEights
        : safeRelaxed.length > 0
          ? safeRelaxed
          : nonEights.length > 0
            ? nonEights
            : playable;
    const pick = pool[rng.nextInt(pool.length)];
    return {
      type: 'PLAY_CARD',
      actorId: view.myPlayerId,
      cardId: pick.id,
      chosenSuit: pick.rank === 8 ? pickBestWildSuit(view.myHand, pick.id, view.mascotId) : undefined,
    };
  }

  const isMaster = view.difficulty === 'master';
  const myIdx = view.players.findIndex((p) => p.id === view.myPlayerId);
  const nextIdx = advanceIndex(myIdx, view.direction, view.players.length);
  const prevIdx = advanceIndex(myIdx, -view.direction, view.players.length);
  const nextPlayer = view.players[nextIdx];
  const prevPlayer = view.players[prevIdx];
  const nextPlayerLow = nextPlayer.handCount <= 2;
  const nextPlayerVoids = view.knownVoidSuits?.[nextPlayer.id];
  const useVoidMemory = isMaster || rng.next() < 0.65;

  const wildSuitById = new Map<string, Suit>();
  for (const c of playable) {
    if (c.rank === 8) {
      wildSuitById.set(
        c.id,
        pickBestWildSuit(view.myHand, c.id, view.mascotId, {
          nextPlayerVoids,
          useVoidMemory,
          publicDiscards: view.publicDiscards,
          difficulty: view.difficulty,
          avoidSuitIfPossible:
            nextPlayerLow && !nextPlayerVoids?.[view.activeSuit] ? view.activeSuit : undefined,
          isOneCardEmergency: nextPlayer.handCount === 1,
        }),
      );
    }
  }

  // Hard Wild-8 anti-suicide filter: NEVER play a Wild 8 calling the exact same activeSuit when holding a legal non-8 of activeSuit!
  const safePlayable = playable.filter((c) => {
    if (c.rank !== 8) return true;
    if (hasLegalActiveSuitNonEight && wildSuitById.get(c.id) === view.activeSuit) {
      return false;
    }
    return true;
  });

  const hasOffensiveActionCard =
    view.mode === 'countdown_club' &&
    nonEights.some(
      (n) =>
        n.rank === 2 ||
        n.rank === 12 ||
        (n.rank === 11 &&
          (view.players.length === 2 ||
            (nextPlayerLow && (!prevPlayer || prevPlayer.handCount > nextPlayer.handCount)))),
    );

  // Impulsive characters on Club (low wildEightConservation) may deploy Wild 8s early when down to <= 1 natural play
  // or pressuring a low neighbor (unless holding an immediate offensive action card), while strictly respecting anti-suicide!
  const allowImpulsiveEight = Boolean(
    !isMaster &&
      !hasOffensiveActionCard &&
      profile &&
      profile.wildEightConservation <= 15 &&
      (nonEights.length <= 1 || nextPlayerLow),
  );
  const hasSuitChangingPressureEight =
    nextPlayerLow &&
    !hasOffensiveActionCard &&
    safePlayable.some((c) => c.rank === 8 && wildSuitById.get(c.id) !== view.activeSuit);

  const candidates =
    nonEights.length > 0 && !allowImpulsiveEight && !hasSuitChangingPressureEight
      ? nonEights
      : safePlayable.length > 0
        ? safePlayable
        : nonEights.length > 0
          ? nonEights
          : playable;

  const suitCounts: Record<Suit, number> = { spades: 0, hearts: 0, diamonds: 0, clubs: 0 };
  for (const c of view.myHand) {
    if (c.rank !== 8) suitCounts[c.suit] += 1;
  }

  const seenPerSuit: Record<Suit, number> = { spades: 0, hearts: 0, diamonds: 0, clubs: 0 };
  if (isMaster) {
    for (const c of view.publicDiscards) seenPerSuit[c.suit] += 1;
    for (const c of view.myHand) seenPerSuit[c.suit] += 1;
  }

  const wildPenalty = profile ? profile.wildEightConservation : 35;
  const suitClusterWeight = profile && profile.pairStubbornness >= 0.8 ? 6.5 : 4.0;
  const favSuit = view.mascotId ? getMascotFavoriteSuit(view.mascotId) : undefined;

  let bestCard = candidates[0];
  let bestScore = -Infinity;
  for (const c of candidates) {
    let sc: number;
    if (c.rank === 8) {
      const chosenSuit = wildSuitById.get(c.id) ?? pickBestWildSuit(view.myHand, c.id, view.mascotId);
      const changesSuit = chosenSuit !== view.activeSuit;
      // NEVER add the +42 nextPlayerLow Wild-8 bonus if chosenSuit === view.activeSuit!
      const baseEight =
        nextPlayerLow && changesSuit
          ? 42
          : nonEights.length === 0
            ? 55
            : 22 - nonEights.length * 6;
      sc = baseEight - wildPenalty * 0.65;
      if (useVoidMemory && changesSuit && nextPlayerVoids?.[chosenSuit]) {
        sc += isMaster ? 18 : 11;
      }
      if (!changesSuit && nonEights.length > 0) {
        sc -= 40;
      }
    } else {
      sc = getCrazyEightsCardPenalty(c) * 1.2 + suitCounts[c.suit] * suitClusterWeight;
      if (favSuit && c.suit === favSuit) sc += 1.2;
      if (profile && profile.pairStubbornness >= 0.8 && c.rank === view.topDiscard.rank) {
        sc += 5;
      }
      if (
        profile &&
        profile.faceCardAttachment >= 0.75 &&
        c.rank >= 12 &&
        c.rank <= 13 &&
        !(view.mode === 'countdown_club' && c.rank === 12 && nextPlayerLow)
      ) {
        sc -= 7;
      }
      if (useVoidMemory && nextPlayerVoids?.[c.suit]) {
        sc += isMaster ? 18 : 10;
      }
      if (isMaster) {
        // Master card-counting: switching into a heavily depleted suit puts maximum squeeze on a low neighbor.
        if (nextPlayerLow && c.suit !== view.activeSuit) {
          sc += seenPerSuit[c.suit] * 0.7;
        }
        // Shedding 50-pt/high cards first while avoiding stranding a singleton unless locking a void
        if (suitCounts[c.suit] === 1 && !nextPlayerVoids?.[c.suit] && getCrazyEightsCardPenalty(c) < 10) {
          sc -= 2.5;
        }
      }
      if (view.mode === 'countdown_club') {
        if (c.rank === 2) {
          if (nextPlayerLow) sc += 28;
          else if (profile && profile.gambleAppetite >= 0.75) sc += 12;
          else if (isMaster) sc += 6;
        } else if (c.rank === 12) {
          if (view.players.length === 2) {
            // In 2P Countdown Club, Queen Skip grants an immediate extra turn just like Jack!
            sc += nextPlayerLow ? 30 : 18;
            if (
              isMaster &&
              view.myHand.some(
                (h) => h.id !== c.id && (h.suit === c.suit || h.rank === 12 || h.rank === 11),
              )
            ) {
              sc += 10;
            }
          } else {
            if (nextPlayerLow) sc += 28;
            else if (profile && profile.gambleAppetite >= 0.75) sc += 12;
          }
        } else if (c.rank === 11) {
          if (view.players.length === 2) {
            sc += nextPlayerLow ? 30 : 18;
            if (
              isMaster &&
              view.myHand.some(
                (h) => h.id !== c.id && (h.suit === c.suit || h.rank === 11 || h.rank === 12),
              )
            ) {
              sc += 10;
            }
          } else if (nextPlayerLow) {
            // In 3P/4P, Jack Reverse denies the immediate low-card next seat their turn!
            sc += prevPlayer && prevPlayer.handCount > nextPlayer.handCount ? 26 : 16;
          } else if (prevPlayer && prevPlayer.handCount <= 2) {
            // Anti-feed guard: NEVER casually reverse the turn straight back to a 1-2 card leader when another play exists!
            sc -= isMaster ? 32 : 22;
          } else if (profile && profile.gambleAppetite >= 0.75) {
            sc += 6;
          }
        }
      }
      if (!isMaster && candidates.length > 1) {
        sc += (rng.next() - 0.5) * 3.0;
      }
    }
    if (sc > bestScore) {
      bestScore = sc;
      bestCard = c;
    }
  }

  return {
    type: 'PLAY_CARD',
    actorId: view.myPlayerId,
    cardId: bestCard.id,
    chosenSuit:
      bestCard.rank === 8
        ? (wildSuitById.get(bestCard.id) ?? pickBestWildSuit(view.myHand, bestCard.id, view.mascotId))
        : undefined,
  };
}

export function computeCrazyEightsHint(state: CrazyEightsState): {
  cardId?: string;
  recommendedSuit?: Suit;
  reason: string;
} {
  const human = state.players[0];
  const nextIdx = advanceIndex(0, state.direction, state.players.length);
  const nextPlayer = state.players[nextIdx];
  const nextPlayerVoids = state.knownVoidSuits?.[nextPlayer?.id ?? ''];
  if (state.phase === 'choosing_wild_suit') {
    const nextIsOneCard = (nextPlayer?.hand.length ?? 9) === 1;
    const s = pickBestWildSuit(human.hand, undefined, undefined, {
      nextPlayerVoids,
      useVoidMemory: true,
      publicDiscards: state.discardPile,
      difficulty: 'master',
      avoidSuitIfPossible: (nextPlayer?.hand.length ?? 9) <= 2 ? state.activeSuit : undefined,
      isOneCardEmergency: nextIsOneCard,
    });
    const exploitsVoid = Boolean(nextPlayer && nextPlayerVoids?.[s]);
    const shiftedOffActive = s !== state.activeSuit;
    return {
      recommendedSuit: s,
      reason: exploitsVoid
        ? nextIsOneCard
          ? `Call ${getSuitSymbol(s)} ${formatSuitTitle(s)} — ${nextPlayer.name} has 1 card left and ran out of ${formatSuitTitle(s)} earlier!`
          : `Call ${getSuitSymbol(s)} ${formatSuitTitle(s)} — ${nextPlayer.name} ran out of that suit earlier and may have to draw!`
        : nextIsOneCard && shiftedOffActive
          ? `Call ${getSuitSymbol(s)} ${formatSuitTitle(s)} — shifts away from ${formatSuitTitle(state.activeSuit)} to block ${nextPlayer.name} on 1 card!`
          : `Call ${getSuitSymbol(s)} ${formatSuitTitle(s)} — your strongest remaining suit in hand!`,
    };
  }
  const view: CrazyEightsCpuPublicView = {
    ...toCrazyEightsCpuPublicView(state, human.id),
    difficulty: 'master',
  };
  const act = chooseCrazyEightsCpuAction(view, mulberry32(7));
  if (act.type === 'PASS_AFTER_DRAW') {
    return {
      reason: 'Hold your drawn card and tap Hold & Pass to end your turn.',
    };
  }
  if (act.type === 'DRAW') {
    const isUnlimitedDraw =
      state.config.drawLimit !== undefined
        ? state.config.drawLimit === 'unlimited'
        : state.config.mode === 'classic';
    return {
      reason:
        state.pendingDrawCount > 0
          ? `No 2 to deflect — tap Draw +${state.pendingDrawCount} (or the Stock deck) to draw ${state.pendingDrawCount} cards.`
          : isUnlimitedDraw
            ? `No matching ${getSuitSymbol(state.activeSuit)} or rank — tap Draw Card (or Stock) to draw until you find a playable card.`
            : `No matching ${getSuitSymbol(state.activeSuit)} or rank — tap Draw Card (or Stock) to draw 1 card (auto-passes if unplayable).`,
    };
  }
  if (act.type === 'PLAY_CARD') {
    const card = human.hand.find((c) => c.id === act.cardId)!;
    const badge = `${getRankShortLabel(card.rank)}${getSuitSymbol(card.suit)}`;
    if (human.hand.length === 1) {
      return {
        cardId: card.id,
        recommendedSuit: card.rank === 8 ? act.chosenSuit : undefined,
        reason: `Play your final card ${badge} to clear your hand and win!`,
      };
    }
    if (card.rank === 8) {
      const targetSuit = act.chosenSuit!;
      return {
        cardId: card.id,
        recommendedSuit: targetSuit,
        reason: `Play Wild ${badge} and call ${getSuitSymbol(targetSuit)} ${formatSuitTitle(targetSuit)}.`,
      };
    }
    if (state.config.mode === 'countdown_club') {
      if (card.rank === 2) {
        const nextTotal = state.pendingDrawCount + 2;
        return {
          cardId: card.id,
          reason:
            state.pendingDrawCount > 0
              ? `Play ${badge} to deflect and stack a Draw +${nextTotal} chain onto ${nextPlayer?.name ?? 'your rival'}!`
              : `Play ${badge} to hit ${nextPlayer?.name ?? 'your rival'} with a Draw +2 strike!`,
        };
      }
      if (card.rank === 12) {
        return {
          cardId: card.id,
          reason: `Play Skip Queen ${badge} to skip ${nextPlayer?.name ?? 'your rival'} and keep tempo!`,
        };
      }
      if (card.rank === 11) {
        return {
          cardId: card.id,
          reason:
            state.players.length === 2
              ? `Play Reverse Jack ${badge} to bounce the turn right back to you!`
              : `Play Reverse Jack ${badge} to flip table direction and shed ${getCrazyEightsCardPenalty(card)} pts!`,
        };
      }
    }
    const pts = getCrazyEightsCardPenalty(card);
    return {
      cardId: card.id,
      reason:
        pts >= 10
          ? `Play ${badge} to dump a heavy ${pts}-pt card while keeping your strongest suit options open.`
          : `Play ${badge} (${pts} pts) to shed a card and keep your strongest suit options open.`,
    };
  }
  return { reason: 'Tap a highlighted card in your hand.' };
}

function scoreFinishedHand(state: CrazyEightsState, winnerIndex: number): void {
  state.pendingDrawCount = 0;
  state.hasDrawnThisTurn = false;
  const winner = state.players[winnerIndex];
  const winnerPenalty = winner.hand.reduce((acc, c) => acc + getCrazyEightsCardPenalty(c), 0);
  let gained = 0;
  for (let i = 0; i < state.players.length; i += 1) {
    if (i === winnerIndex) continue;
    const oppPenalty = state.players[i].hand.reduce(
      (acc, c) => acc + getCrazyEightsCardPenalty(c),
      0,
    );
    gained += Math.max(0, oppPenalty - winnerPenalty);
  }
  winner.score += gained;
  winner.handsWon += 1;

  const target = getCrazyEightsTargetScore(state.config.targetMode);
  const isMatch = winner.score >= target;
  state.phase = isMatch ? 'match_over' : 'hand_over';
  state.headline = isMatch
    ? `${conjugateSubject(winner.name, 'Win', 'Wins')} Crazy Eights (${winner.score} pts)!`
    : winnerPenalty > 0
      ? `${conjugateSubject(winner.name, 'Win', 'Wins')} Blocked Hand ${state.handNumber} (+${gained} net pts)!`
      : `${conjugateSubject(winner.name, 'Clear', 'Clears')} Hand ${state.handNumber} (+${gained} pts)!`;
  state.detail = `${conjugateSubject(winner.name, 'reach', 'reaches')} ${winner.score} / ${target} pts.`;
  state.history.push({
    seq: state.history.length + 1,
    actorId: winner.id,
    actorName: winner.name,
    kind: 'hand_win',
    count: gained,
    message: state.headline,
  });
}

function finishBlockedHand(state: CrazyEightsState, actor: CrazyEightsPlayer): void {
  // Blocked-hand deadlock scoring: sole lowest penalty wins net difference sum(oppPenalty - winnerPenalty);
  // tied lowest penalty ends in a 0-pt draw hand (no Seat-0 bias, no fake +10 floor).
  const penalties = state.players.map((p) =>
    p.hand.reduce((acc, c) => acc + getCrazyEightsCardPenalty(c), 0),
  );
  const minPenalty = Math.min(...penalties);
  const minIndices = penalties
    .map((pen, idx) => ({ pen, idx }))
    .filter((entry) => entry.pen === minPenalty)
    .map((entry) => entry.idx);

  if (minIndices.length === 1) {
    scoreFinishedHand(state, minIndices[0]);
  } else {
    state.pendingDrawCount = 0;
    state.hasDrawnThisTurn = false;
    state.phase = 'hand_over';
    state.headline = `Hand ${state.handNumber} Blocked — Draw (0 pts)`;
    state.detail = `Tied at ${minPenalty} penalty pts — no points awarded; deal advances cleanly.`;
    state.history.push({
      seq: state.history.length + 1,
      actorId: actor.id,
      actorName: actor.name,
      kind: 'hand_win',
      count: 0,
      message: state.headline,
    });
  }
}

function updateProgressAndCheckRecycleStall(
  state: CrazyEightsState,
  actor: CrazyEightsPlayer,
  advanceProgressCounter: boolean,
): boolean {
  const totalInHands = getTotalHandCards(state);
  if (state.minTotalHandCards !== undefined && totalInHands < state.minTotalHandCards) {
    state.minTotalHandCards = totalInHands;
    state.recycleCountSinceReduction = 0;
    state.turnsSinceProgress = 0;
    state.unassistedShedsSinceRecycle = 0;
    return false;
  }
  const recycles = state.recycleCountSinceReduction ?? 0;
  if (recycles <= 0) return false;
  if (advanceProgressCounter) {
    state.turnsSinceProgress = (state.turnsSinceProgress ?? 0) + 1;
  }
  const turnsStalled = state.turnsSinceProgress ?? 0;
  const unassistedSheds = state.unassistedShedsSinceRecycle ?? 0;
  const turnStallThreshold = state.players.length * 6;
  const isTightRecycleLoop = (state.lastRecycledStockSize ?? 52) <= 12;

  // Terminate cleanly once stock recycles repeatedly without any strict drop in total hand cards:
  // 1. Zero unassisted plays from hand across >= 2 recycles & >= 6 full table rounds (catches BOTH tight & wide draw->play/pass loops);
  // 2. Tight recycle loops (<= 12 cards recycled back into stock, e.g. 4-Eight / 2-Eight / rank-suit stalls)
  //    terminate at >= 3 recycles (or >= 2 recycles once stalled >= 6 full table rounds);
  // 3. Hard ceiling at >= 8 non-progress recycles guarantees termination even on contrived wide-stock Draw-2 cycles
  //    without false-positiving on active multi-recycle Classic marathons (which shed dozens of cards from hand).
  const stalledPureRecycleLoop =
    recycles >= 2 && unassistedSheds === 0 && turnsStalled >= turnStallThreshold;
  const stalledTightLoop =
    isTightRecycleLoop && (recycles >= 3 || (recycles >= 2 && turnsStalled >= turnStallThreshold));
  if (stalledPureRecycleLoop || stalledTightLoop || recycles >= 8) {
    finishBlockedHand(state, actor);
    return true;
  }
  return false;
}

function finalizeCardPlay(
  state: CrazyEightsState,
  actorIndex: number,
  card: Card,
  chosenSuit?: Suit,
): void {
  const actor = state.players[actorIndex];
  const wasUnassistedPlay = !state.hasDrawnThisTurn;
  state.activeSuit = card.rank === 8 ? (chosenSuit ?? card.suit) : card.suit;
  state.isWildSuitDeclared = card.rank === 8;
  state.hasDrawnThisTurn = false;
  state.consecutivePasses = 0;

  if (actor.hand.length === 0) {
    scoreFinishedHand(state, actorIndex);
    return;
  }

  if (wasUnassistedPlay && (state.recycleCountSinceReduction ?? 0) > 0) {
    state.unassistedShedsSinceRecycle = (state.unassistedShedsSinceRecycle ?? 0) + 1;
  }

  if (updateProgressAndCheckRecycleStall(state, actor, true)) {
    return;
  }

  let step: number = state.direction;
  let effectNote = '';

  if (state.config.mode === 'countdown_club') {
    if (card.rank === 2) {
      state.pendingDrawCount += 2;
      effectNote = ` — Draw +${state.pendingDrawCount} armed!`;
    } else if (card.rank === 12) {
      step = state.direction * 2;
      effectNote = ' — Queen skips next seat!';
    } else if (card.rank === 11) {
      if (state.players.length === 2) {
        step = 0; // Reverse in 2P grants immediate extra turn!
        effectNote = ' — Jack Reverse plays again!';
      } else {
        state.direction = state.direction === 1 ? -1 : 1;
        step = state.direction;
        effectNote = ' — Jack reverses table direction!';
      }
    }
  }

  state.activePlayerIndex = advanceIndex(actorIndex, step, state.players.length);
  state.turnNumber += 1;
  state.phase = 'playing';
  const nextActor = state.players[state.activePlayerIndex];
  const cardLabel = `${getRankShortLabel(card.rank)}${getSuitSymbol(card.suit)}`;
  state.headline =
    card.rank === 8
      ? `${conjugateSubject(actor.name, 'Call', 'Calls')} ${getSuitSymbol(state.activeSuit)} ${state.activeSuit.toUpperCase()}!`
      : `${conjugateSubject(actor.name, 'Play', 'Plays')} ${cardLabel}${effectNote}`;
  state.detail =
    state.pendingDrawCount > 0
      ? `${nextActor.name} must stack a 2 or draw ${state.pendingDrawCount} cards!`
      : `${formatPossessive(nextActor.name)} turn • Active suit ${getSuitSymbol(state.activeSuit)} ${formatSuitTitle(state.activeSuit)}.`;
}

export function applyCrazyEightsAction(
  state: CrazyEightsState,
  action: CrazyEightsAction,
): CrazyEightsState {
  const next = structuredClone(state);
  if (!next.knownVoidSuits) {
    next.knownVoidSuits = {};
    for (const p of next.players) {
      next.knownVoidSuits[p.id] = {};
    }
  }

  if (action.type === 'START_NEXT_HAND') {
    if (next.phase !== 'hand_over') return next;
    return dealHandIntoState(
      next.config,
      next.players,
      next.handNumber + 1,
      next.players[0].name,
    );
  }

  const actorIndex = next.activePlayerIndex;
  const actor = next.players[actorIndex];
  if (!actor || actor.id !== action.actorId) return next;

  if (action.type === 'CHOOSE_WILD_SUIT') {
    if (next.phase !== 'choosing_wild_suit') return next;
    const wildCard = next.pendingWildCard ?? next.discardPile[next.discardPile.length - 1];
    next.pendingWildCard = undefined;
    next.history.push({
      seq: next.history.length + 1,
      actorId: actor.id,
      actorName: actor.name,
      kind: 'wild_suit',
      card: wildCard,
      chosenSuit: action.suit,
      message: `${conjugateSubject(actor.name, 'declare', 'declares')} ${getSuitSymbol(action.suit)} ${formatSuitTitle(action.suit)} as the new suit.`,
    });
    finalizeCardPlay(next, actorIndex, wildCard, action.suit);
    next.isWildSuitDeclared = true;
    next.seedState = advanceSeedState(next.seedState, next.config.seed, (next.history.length ^ 0xc801) >>> 0);
    return next;
  }

  if (action.type === 'PLAY_CARD') {
    if (next.phase !== 'playing') return next;
    const idx = actor.hand.findIndex((c) => c.id === action.cardId);
    if (idx < 0) return next;
    const card = actor.hand[idx];
    if (!isCrazyEightsCardPlayable(next, card)) return next;

    actor.hand.splice(idx, 1);
    next.discardPile.push(card);
    // Clear public void on played suit (strictly public info!)
    if (next.knownVoidSuits[actor.id]?.[card.suit]) {
      delete next.knownVoidSuits[actor.id][card.suit];
    }
    next.history.push({
      seq: next.history.length + 1,
      actorId: actor.id,
      actorName: actor.name,
      kind: 'play_card',
      card,
      chosenSuit: action.chosenSuit,
      message: `${conjugateSubject(actor.name, 'play', 'plays')} ${getRankShortLabel(card.rank)}${getSuitSymbol(card.suit)}.`,
    });

    if (card.rank === 8 && !action.chosenSuit && actor.isHuman && actor.hand.length > 0) {
      next.phase = 'choosing_wild_suit';
      next.pendingWildCard = card;
      // Suit is NOT declared yet until CHOOSE_WILD_SUIT picks the new suit (activeSuit still holds the prior suit).
      next.isWildSuitDeclared = false;
      next.headline = 'Choose the New Suit';
      next.detail = 'Tap ♠, ♥, ♦, or ♣ to declare the new active suit.';
      next.seedState = advanceSeedState(next.seedState, next.config.seed, (next.history.length ^ 0xc802) >>> 0);
      return next;
    }

    finalizeCardPlay(next, actorIndex, card, action.chosenSuit ?? card.suit);
    next.seedState = advanceSeedState(next.seedState, next.config.seed, (next.history.length ^ 0xc803) >>> 0);
    return next;
  }

  if (action.type === 'DRAW') {
    if (next.phase !== 'playing') return next;
    if (next.hasDrawnThisTurn) return next;
    const drawTarget = next.pendingDrawCount > 0 ? next.pendingDrawCount : 1;
    const wasPenalty = next.pendingDrawCount > 0;
    next.pendingDrawCount = 0;

    let drawnCount = 0;
    let lastDrawnCard: Card | undefined;
    for (let i = 0; i < drawTarget; i += 1) {
      replenishStockFromDiscards(next);
      const c = next.stock.pop();
      if (!c) break;
      actor.hand.push(c);
      lastDrawnCard = c;
      drawnCount += 1;
    }

    // Public void tracking (zero peeking!):
    // - Drawing fresh cards clears stale voids on other suits;
    // - Drawing/passing without a Draw-2 penalty publicly marks actor void in activeSuit.
    if (wasPenalty) {
      if (drawnCount > 0) {
        next.knownVoidSuits[actor.id] = {};
      }
    } else if (drawnCount > 0) {
      next.knownVoidSuits[actor.id] = { [next.activeSuit]: true };
    } else {
      next.knownVoidSuits[actor.id] = {
        ...(next.knownVoidSuits[actor.id] ?? {}),
        [next.activeSuit]: true,
      };
    }

    if (drawnCount === 0) {
      next.consecutivePasses += 1;
      next.history.push({
        seq: next.history.length + 1,
        actorId: actor.id,
        actorName: actor.name,
        kind: 'pass_turn',
        message: `${conjugateSubject(actor.name, 'pass', 'passes')} (stock exhausted).`,
      });
      if (next.consecutivePasses >= next.players.length) {
        finishBlockedHand(next, actor);
        next.seedState = advanceSeedState(next.seedState, next.config.seed, (next.history.length ^ 0xc804) >>> 0);
        return next;
      }

      next.hasDrawnThisTurn = false;
      next.activePlayerIndex = advanceIndex(actorIndex, next.direction, next.players.length);
      next.turnNumber += 1;
      next.headline = `${conjugateSubject(actor.name, 'Pass', 'Passes')} (Stock Empty)`;
      next.detail = `${formatPossessive(next.players[next.activePlayerIndex].name)} turn • Active suit ${getSuitSymbol(next.activeSuit)}.`;
      next.seedState = advanceSeedState(next.seedState, next.config.seed, (next.history.length ^ 0xc805) >>> 0);
      return next;
    }

    next.consecutivePasses = 0;
    next.history.push({
      seq: next.history.length + 1,
      actorId: actor.id,
      actorName: actor.name,
      kind: 'draw_card',
      count: drawnCount,
      message: `${conjugateSubject(actor.name, 'draw', 'draws')} ${drawnCount} card${drawnCount === 1 ? '' : 's'}.`,
    });

    const newlyDrawnPlayable = Boolean(
      !wasPenalty && lastDrawnCard && isCrazyEightsCardPlayable(next, lastDrawnCard),
    );

    const isUnlimitedDraw =
      next.config.drawLimit !== undefined
        ? next.config.drawLimit === 'unlimited'
        : next.config.mode === 'classic';

    if (wasPenalty) {
      next.hasDrawnThisTurn = false;
      if (updateProgressAndCheckRecycleStall(next, actor, true)) {
        next.seedState = advanceSeedState(next.seedState, next.config.seed, (next.history.length ^ 0xc806) >>> 0);
        return next;
      }
      next.activePlayerIndex = advanceIndex(actorIndex, next.direction, next.players.length);
      next.turnNumber += 1;
      next.headline = `${conjugateSubject(actor.name, 'Draw', 'Draws')} ${drawnCount} Cards!`;
      next.detail = `${formatPossessive(next.players[next.activePlayerIndex].name)} turn • Active suit ${getSuitSymbol(next.activeSuit)}.`;
    } else if (newlyDrawnPlayable) {
      // Drawn card IS playable right away! Actor may play it immediately (or Hold & Pass);
      // stall check runs on PLAY_CARD / PASS_AFTER_DRAW so the drawer is not penalized with an unplayed drawn card.
      // ZERO-LEAK INVARIANT: NEVER announce to the human whether a CPU's face-down drawn card is playable!
      next.hasDrawnThisTurn = true;
      next.headline = actor.isHuman ? 'Playable Card Drawn!' : '';
      next.detail = actor.isHuman
        ? 'Play your matching card now, or choose Hold & Pass to keep it.'
        : '';
    } else if (
      isUnlimitedDraw &&
      (next.stock.length > 0 || next.discardPile.length > 1)
    ) {
      // Verbatim Traditional Classic (or explicit unlimited drawLimit): draw 1-by-1 until drawing a playable card (or stock+discards run out)!
      next.hasDrawnThisTurn = false;
      if (updateProgressAndCheckRecycleStall(next, actor, false)) {
        next.seedState = advanceSeedState(next.seedState, next.config.seed, (next.history.length ^ 0xc806) >>> 0);
        return next;
      }
      next.headline = actor.isHuman ? 'No Match — Draw Again' : '';
      next.detail = actor.isHuman ? 'Keep drawing until you pull a match.' : '';
    } else {
      // Countdown Club / Standard 1-draw-and-pass (or Classic after pulling the very last available card)
      next.hasDrawnThisTurn = false;
      if (updateProgressAndCheckRecycleStall(next, actor, true)) {
        next.seedState = advanceSeedState(next.seedState, next.config.seed, (next.history.length ^ 0xc806) >>> 0);
        return next;
      }
      next.activePlayerIndex = advanceIndex(actorIndex, next.direction, next.players.length);
      next.turnNumber += 1;
      next.headline = `${conjugateSubject(actor.name, 'Draw & Pass', 'Draws & Passes')}`;
      next.detail = `${formatPossessive(next.players[next.activePlayerIndex].name)} turn • Active suit ${getSuitSymbol(next.activeSuit)}.`;
    }

    next.seedState = advanceSeedState(next.seedState, next.config.seed, (next.history.length ^ 0xc806) >>> 0);
    return next;
  }

  if (action.type === 'PASS_AFTER_DRAW') {
    if (next.phase !== 'playing' || !next.hasDrawnThisTurn) return next;
    next.hasDrawnThisTurn = false;
    next.knownVoidSuits[actor.id] = {
      ...(next.knownVoidSuits[actor.id] ?? {}),
      [next.activeSuit]: true,
    };
    next.history.push({
      seq: next.history.length + 1,
      actorId: actor.id,
      actorName: actor.name,
      kind: 'pass_turn',
      message: `${conjugateSubject(actor.name, 'hold', 'holds')} the drawn card and ${isSecondPersonSubject(actor.name) ? 'pass' : 'passes'}.`,
    });
    if (updateProgressAndCheckRecycleStall(next, actor, true)) {
      next.seedState = advanceSeedState(next.seedState, next.config.seed, (next.history.length ^ 0xc807) >>> 0);
      return next;
    }
    next.activePlayerIndex = advanceIndex(actorIndex, next.direction, next.players.length);
    next.turnNumber += 1;
    next.headline = `${conjugateSubject(actor.name, 'Hold & Pass', 'Holds & Passes')}`;
    next.detail = `${formatPossessive(next.players[next.activePlayerIndex].name)} turn • Active suit ${getSuitSymbol(next.activeSuit)}.`;
    next.seedState = advanceSeedState(next.seedState, next.config.seed, (next.history.length ^ 0xc807) >>> 0);
    return next;
  }

  return next;
}

export function assertCrazyEightsCardConservation52(state: CrazyEightsState): void {
  const seen = new Set<string>();
  const add = (c: Card, loc: string) => {
    if (seen.has(c.id)) throw new Error(`Duplicate Crazy Eights card ${c.id} in ${loc}`);
    seen.add(c.id);
  };
  for (const p of state.players) {
    for (const c of p.hand) add(c, p.id);
  }
  for (const c of state.stock) add(c, 'stock');
  for (const c of state.discardPile) add(c, 'discardPile');
  if (seen.size !== 52) {
    throw new Error(`Crazy Eights 52-card conservation violated: ${seen.size}`);
  }
}
