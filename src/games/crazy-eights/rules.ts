import {
  conjugateSubject,
  formatPossessive,
  getMascotDef,
  getRankLabel,
  getRankShortLabel,
  getSuitSymbol,
} from '../../core/catalog';
import { mulberry32, type Prng } from '../../core/rng';
import type { Card, DifficultyTier, MascotId, Suit } from '../../core/types';
import { createStandardDeck } from '../go-fish/rules';
import { getMascotFavoriteSuit, getPersonalityProfile } from '../personalities';

export type CrazyEightsMode = 'countdown_club' | 'classic';

export interface CrazyEightsConfig {
  mode: CrazyEightsMode;
  playerCount: 2 | 3 | 4;
  opponents: MascotId[];
  difficulty: DifficultyTier;
  targetMode: 'quick' | 'standard' | 'grand'; // 50 / 100 / 200 pts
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
  pendingDrawCount: number; // > 0 when Draw-2 chain is active in countdown_club
  pendingWildCard?: Card;
  hasDrawnThisTurn?: boolean;
  consecutivePasses: number;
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
}

export function getCrazyEightsTargetScore(mode: CrazyEightsConfig['targetMode']): number {
  switch (mode) {
    case 'quick':
      return 50;
    case 'standard':
      return 100;
    case 'grand':
      return 200;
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

function advanceIndex(idx: number, step: number, count: number): number {
  return (((idx + step) % count) + count) % count;
}

function replenishStockFromDiscards(state: CrazyEightsState, rng: Prng): void {
  if (state.stock.length > 0 || state.discardPile.length <= 1) return;
  const top = state.discardPile[state.discardPile.length - 1];
  const under = state.discardPile.slice(0, -1);
  state.stock = rng.shuffle(under);
  state.discardPile = [top];
}

function dealHandIntoState(
  config: CrazyEightsConfig,
  existingPlayers: CrazyEightsPlayer[] | null,
  handNumber: number,
  seed: number,
  humanName: string,
): CrazyEightsState {
  const rng = mulberry32(seed >>> 0);
  const deck = rng.shuffle(createStandardDeck());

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

  const dealPerSeat = players.length === 2 ? 7 : 5;
  let cursor = 0;
  for (let r = 0; r < dealPerSeat; r += 1) {
    for (const p of players) {
      p.hand.push(deck[cursor]);
      cursor += 1;
    }
  }

  let stock = deck.slice(cursor);
  // Pick a non-8 starter upcard if available so opening suit is crystal clear
  let upIdx = stock.findIndex((c) => c.rank !== 8);
  if (upIdx < 0) upIdx = 0;
  const upcard = stock.splice(upIdx, 1)[0];

  const starterIdx = (handNumber - 1) % players.length;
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
    pendingDrawCount: 0,
    consecutivePasses: 0,
    history: [
      {
        seq: 1,
        actorId: players[starterIdx].id,
        actorName: players[starterIdx].name,
        kind: 'deal',
        card: upcard,
        message: `Hand ${handNumber}: Starter card ${getRankShortLabel(upcard.rank)}${getSuitSymbol(upcard.suit)} (${upcard.suit}).`,
      },
    ],
    undosUsed: 0,
    seedState: Math.floor(rng.next() * 0xffffffff) >>> 0,
    headline: `Match ${getSuitSymbol(upcard.suit)} ${upcard.suit.toUpperCase()} or ${getRankLabel(upcard.rank)}s`,
    detail: `${conjugateSubject(players[starterIdx].name, 'lead', 'leads')} Hand ${handNumber}. Wild 8s shift the active suit!`,
  };
}

export function createInitialCrazyEightsState(
  config: CrazyEightsConfig,
  humanName = 'You',
): CrazyEightsState {
  const seed = (config.seed ?? Date.now()) >>> 0;
  return dealHandIntoState(config, null, 1, seed, humanName);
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
  };
}

function pickBestWildSuit(hand: Card[], excludeCardId?: string, mascotId?: MascotId): Suit {
  const suits: Suit[] = ['spades', 'hearts', 'diamonds', 'clubs'];
  const counts: Record<Suit, number> = { spades: 0, hearts: 0, diamonds: 0, clubs: 0 };
  if (mascotId) {
    counts[getMascotFavoriteSuit(mascotId)] += 2.5;
  }
  for (const c of hand) {
    if (c.id === excludeCardId || c.rank === 8) continue;
    counts[c.suit] += 10 + getCrazyEightsCardPenalty(c) * 0.25;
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

  if (view.difficulty === 'relaxed') {
    const pick = playable[rng.nextInt(playable.length)];
    return {
      type: 'PLAY_CARD',
      actorId: view.myPlayerId,
      cardId: pick.id,
      chosenSuit: pick.rank === 8 ? pickBestWildSuit(view.myHand, pick.id, view.mascotId) : undefined,
    };
  }

  const nonEights = playable.filter((c) => c.rank !== 8);
  const myIdx = view.players.findIndex((p) => p.id === view.myPlayerId);
  const nextIdx = advanceIndex(myIdx, view.direction, view.players.length);
  const nextPlayerLow = view.players[nextIdx].handCount <= 2;

  // Impulsive Mochi allows Wild 8s into the candidate pool when down to <= 1 natural option or to pressure a low neighbor,
  // rather than wastefully dumping Wild 8s on Turn 1 when holding multiple natural active-suit plays!
  const allowImpulsiveEight = Boolean(
    profile && profile.wildEightConservation <= 15 && (nonEights.length <= 1 || nextPlayerLow),
  );
  const candidates =
    nonEights.length > 0 &&
    !allowImpulsiveEight &&
    !(
      nextPlayerLow &&
      playable.some((c) => c.rank === 8 && nonEights.every((n) => n.rank !== 2 && n.rank !== 12))
    )
      ? nonEights
      : playable;

  const suitCounts: Record<Suit, number> = { spades: 0, hearts: 0, diamonds: 0, clubs: 0 };
  for (const c of view.myHand) {
    if (c.rank !== 8) suitCounts[c.suit] += 1;
  }

  const wildPenalty = profile ? profile.wildEightConservation : 35;
  const suitClusterWeight = profile && profile.pairStubbornness >= 0.8 ? 6.5 : 4.0;
  const favSuit = view.mascotId ? getMascotFavoriteSuit(view.mascotId) : undefined;

  let bestCard = candidates[0];
  let bestScore = -Infinity;
  for (const c of candidates) {
    let sc =
      c.rank === 8
        ? (nextPlayerLow ? 42 : nonEights.length === 0 ? 55 : 22 - nonEights.length * 6) -
          wildPenalty * 0.65
        : getCrazyEightsCardPenalty(c) * 1.2 + suitCounts[c.suit] * suitClusterWeight;
    if (favSuit && c.suit === favSuit) sc += 1.2;
    if (profile && profile.pairStubbornness >= 0.8 && c.rank === view.topDiscard.rank) {
      sc += 5; // Bramwell loves pivoting onto a held rank pair
    }
    if (
      profile &&
      profile.faceCardAttachment >= 0.75 &&
      c.rank >= 12 &&
      c.rank <= 13 &&
      !(view.mode === 'countdown_club' && c.rank === 12 && nextPlayerLow)
    ) {
      sc -= 7; // Barnaby hesitates to dump Queens/Kings early
    }
    if (view.mode === 'countdown_club') {
      if ((c.rank === 2 || c.rank === 12) && nextPlayerLow) sc += 28;
      else if ((c.rank === 2 || c.rank === 12) && profile && profile.gambleAppetite >= 0.75) {
        sc += 12; // Rocco/Mochi fire offensive Draw-2s and Queen skips eagerly!
      }
      if (c.rank === 11 && view.players.length === 2) sc += 18; // Plays again in 2P!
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
      bestCard.rank === 8 ? pickBestWildSuit(view.myHand, bestCard.id, view.mascotId) : undefined,
  };
}

export function computeCrazyEightsHint(state: CrazyEightsState): {
  cardId?: string;
  recommendedSuit?: Suit;
  reason: string;
} {
  const human = state.players[0];
  if (state.phase === 'choosing_wild_suit') {
    const s = pickBestWildSuit(human.hand);
    return {
      recommendedSuit: s,
      reason: `Spin the Brass Compass to ${getSuitSymbol(s)} ${s.toUpperCase()} — your deepest remaining suit!`,
    };
  }
  const view = toCrazyEightsCpuPublicView(state, human.id);
  const act = chooseCrazyEightsCpuAction(view, mulberry32(7));
  if (act.type === 'DRAW') {
    return {
      reason:
        state.pendingDrawCount > 0
          ? `No 2 to deflect — tap the Stock Pile to draw ${state.pendingDrawCount} cards.`
          : `No matching ${getSuitSymbol(state.activeSuit)} or rank — tap the Stock Pile to draw.`,
    };
  }
  if (act.type === 'PLAY_CARD') {
    const card = human.hand.find((c) => c.id === act.cardId)!;
    if (card.rank === 8) {
      return {
        cardId: card.id,
        recommendedSuit: act.chosenSuit,
        reason: `Play Wild 8${getSuitSymbol(card.suit)} and pivot the suit to ${getSuitSymbol(act.chosenSuit!)}.`,
      };
    }
    return {
      cardId: card.id,
      reason: `Play ${getRankShortLabel(card.rank)}${getSuitSymbol(card.suit)} to shed ${getCrazyEightsCardPenalty(card)} penalty pts while keeping your strongest suit line.`,
    };
  }
  return { reason: 'Tap a highlighted card in your hand.' };
}

function scoreFinishedHand(state: CrazyEightsState, winnerIndex: number): void {
  const winner = state.players[winnerIndex];
  let gained = 0;
  for (let i = 0; i < state.players.length; i += 1) {
    if (i === winnerIndex) continue;
    for (const c of state.players[i].hand) {
      gained += getCrazyEightsCardPenalty(c);
    }
  }
  // Guarantee at least +10 pts even in a deadlock lowest-hand win
  if (gained === 0) gained = 10;
  winner.score += gained;
  winner.handsWon += 1;

  const target = getCrazyEightsTargetScore(state.config.targetMode);
  const isMatch = winner.score >= target;
  state.phase = isMatch ? 'match_over' : 'hand_over';
  state.headline = isMatch
    ? `${conjugateSubject(winner.name, 'Win', 'Wins')} Crazy Eights (${winner.score} pts)!`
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

function finalizeCardPlay(
  state: CrazyEightsState,
  actorIndex: number,
  card: Card,
  chosenSuit?: Suit,
): void {
  const actor = state.players[actorIndex];
  state.activeSuit = card.rank === 8 ? (chosenSuit ?? card.suit) : card.suit;
  state.hasDrawnThisTurn = false;
  state.consecutivePasses = 0;

  if (actor.hand.length === 0) {
    scoreFinishedHand(state, actorIndex);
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
      : `${formatPossessive(nextActor.name)} turn • Active suit ${getSuitSymbol(state.activeSuit)} ${state.activeSuit}.`;
}

export function applyCrazyEightsAction(
  state: CrazyEightsState,
  action: CrazyEightsAction,
): CrazyEightsState {
  const next = structuredClone(state);
  const rng = mulberry32(next.seedState || 1);

  if (action.type === 'START_NEXT_HAND') {
    if (next.phase !== 'hand_over') return next;
    return dealHandIntoState(
      next.config,
      next.players,
      next.handNumber + 1,
      (next.seedState ^ 0x9e3779b9) >>> 0,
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
      message: `${conjugateSubject(actor.name, 'spin', 'spins')} the Brass Compass to ${getSuitSymbol(action.suit)} ${action.suit}.`,
    });
    finalizeCardPlay(next, actorIndex, wildCard, action.suit);
    next.seedState = Math.floor(rng.next() * 0xffffffff) >>> 0;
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
      next.headline = 'Spin the Brass Suit-Compass';
      next.detail = 'Tap ♠, ♥, ♦, or ♣ etched on the table medallion to declare the new suit.';
      next.seedState = Math.floor(rng.next() * 0xffffffff) >>> 0;
      return next;
    }

    finalizeCardPlay(next, actorIndex, card, action.chosenSuit ?? card.suit);
    next.seedState = Math.floor(rng.next() * 0xffffffff) >>> 0;
    return next;
  }

  if (action.type === 'DRAW') {
    if (next.phase !== 'playing') return next;
    if (next.hasDrawnThisTurn) return next;
    const drawTarget = next.pendingDrawCount > 0 ? next.pendingDrawCount : 1;
    const wasPenalty = next.pendingDrawCount > 0;
    next.pendingDrawCount = 0;

    let drawnCount = 0;
    for (let i = 0; i < drawTarget; i += 1) {
      replenishStockFromDiscards(next, rng);
      const c = next.stock.pop();
      if (!c) break;
      actor.hand.push(c);
      drawnCount += 1;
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
        // Rare all-hands deadlock: lowest penalty hand wins cleanly!
        let bestIdx = 0;
        let lowest = Infinity;
        next.players.forEach((p, idx) => {
          const pen = p.hand.reduce((acc, c) => acc + getCrazyEightsCardPenalty(c), 0);
          if (pen < lowest) {
            lowest = pen;
            bestIdx = idx;
          }
        });
        scoreFinishedHand(next, bestIdx);
        return next;
      }
    } else {
      next.consecutivePasses = 0;
      next.history.push({
        seq: next.history.length + 1,
        actorId: actor.id,
        actorName: actor.name,
        kind: 'draw_card',
        count: drawnCount,
        message: `${conjugateSubject(actor.name, 'draw', 'draws')} ${drawnCount} card${drawnCount === 1 ? '' : 's'}.`,
      });
    }

    // Standard parlor rule: after absorbing a Draw-2 penalty or drawing 1 card when unable/choosing to draw, advance turn cleanly
    // UNLESS it was a single voluntary draw and the drawn card isn't auto-passed — keeping 1-draw-then-advance (or play if playable on next turn) fast & deadlock-free!
    if (wasPenalty || drawnCount === 0 || getPlayableCards(next, actor.hand).length === 0) {
      next.hasDrawnThisTurn = false;
      next.activePlayerIndex = advanceIndex(actorIndex, next.direction, next.players.length);
      next.turnNumber += 1;
      next.headline = wasPenalty
        ? `${conjugateSubject(actor.name, 'Draw', 'Draws')} ${drawnCount} Cards!`
        : `${conjugateSubject(actor.name, 'Draw & Pass', 'Draws & Passes')}`;
      next.detail = `${formatPossessive(next.players[next.activePlayerIndex].name)} turn • Active suit ${getSuitSymbol(next.activeSuit)}.`;
    } else {
      // Drawn single card IS playable right away! Actor may play it OR Hold & Pass!
      next.hasDrawnThisTurn = true;
      next.headline = `${actor.name} Drew a Playable Card!`;
      next.detail = actor.isHuman
        ? 'Play your matching card now, or choose Hold & Pass to keep it.'
        : `${actor.name} may play the matching card right now.`;
    }

    next.seedState = Math.floor(rng.next() * 0xffffffff) >>> 0;
    return next;
  }

  if (action.type === 'PASS_AFTER_DRAW') {
    if (next.phase !== 'playing' || !next.hasDrawnThisTurn) return next;
    next.hasDrawnThisTurn = false;
    next.history.push({
      seq: next.history.length + 1,
      actorId: actor.id,
      actorName: actor.name,
      kind: 'pass_turn',
      message: `${conjugateSubject(actor.name, 'hold', 'holds')} the drawn card and ${actor.name === 'You' ? 'pass' : 'passes'}.`,
    });
    next.activePlayerIndex = advanceIndex(actorIndex, next.direction, next.players.length);
    next.turnNumber += 1;
    next.headline = `${conjugateSubject(actor.name, 'Hold & Pass', 'Holds & Passes')}`;
    next.detail = `${formatPossessive(next.players[next.activePlayerIndex].name)} turn • Active suit ${getSuitSymbol(next.activeSuit)}.`;
    next.seedState = Math.floor(rng.next() * 0xffffffff) >>> 0;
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
