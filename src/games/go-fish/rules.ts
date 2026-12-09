import {
  conjugateSubject,
  formatPossessive,
  getMascotDef,
  getRankLabel,
  getRankPluralLabel,
  getRankShortLabel,
  getRankWithArticle,
  isSecondPersonSubject,
} from '../../core/catalog';
import { deriveSeed, mulberry32, shuffleInPlace } from '../../core/rng';
import type { SeededRng } from '../../core/rng';
import type {
  Card,
  GameState,
  GoFishAction,
  GoFishConfig,
  HandHistoryEvent,
  Meld,
  PlayerState,
  RackTell,
  Rank,
  ReplayFrame,
  ScoreBreakdown,
  Suit,
} from '../../core/types';

export const SUITS: readonly Suit[] = ['spades', 'hearts', 'diamonds', 'clubs'];
export const RANKS: readonly Rank[] = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];

const SUIT_ORDER: Record<Suit, number> = {
  spades: 0,
  hearts: 1,
  diamonds: 2,
  clubs: 3,
};

export function getCardPointValue(rank: Rank): number {
  if (rank === 14) return 15;
  if (rank >= 11) return 10;
  return rank;
}

export function getClubTargetScore(mode: GoFishConfig['targetMode']): number {
  switch (mode) {
    case 'quick':
      return 150;
    case 'grand':
      return 500;
    case 'standard':
    default:
      return 300;
  }
}

export function getClassicTargetBooks(mode: GoFishConfig['targetMode']): number {
  switch (mode) {
    case 'quick':
      return 1; // Minimum 1 hand played; unique leader wins
    case 'grand':
      return 25;
    case 'standard':
    default:
      return 15;
  }
}

export function sortCards(cards: Card[]): Card[] {
  return [...cards].sort((a, b) => {
    if (a.rank !== b.rank) return a.rank - b.rank;
    return SUIT_ORDER[a.suit] - SUIT_ORDER[b.suit];
  });
}

export function createStandardDeck(): Card[] {
  const deck: Card[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push({
        id: `${suit}-${rank}`,
        suit,
        rank,
      });
    }
  }
  return deck;
}

export function createEmptyBreakdown(): ScoreBreakdown {
  return {
    triosOrBooks: 0,
    cap4th: 0,
    cleanOut: 0,
    hookWagers: 0,
    total: 0,
  };
}

export function reconcilePlayerScore(player: PlayerState): void {
  const b = player.breakdown;
  b.triosOrBooks = Math.max(0, b.triosOrBooks);
  b.cap4th = Math.max(0, b.cap4th);
  b.cleanOut = Math.max(0, b.cleanOut);
  b.hookWagers = Math.max(0, b.hookWagers);
  b.total = b.triosOrBooks + b.cap4th + b.cleanOut + b.hookWagers;
  player.score = b.total;
}

export function assertScoreReconciliation(players: readonly PlayerState[]): void {
  for (const p of players) {
    const sum = p.breakdown.triosOrBooks + p.breakdown.cap4th + p.breakdown.cleanOut + p.breakdown.hookWagers;
    if (p.breakdown.total !== sum || p.score !== p.breakdown.total) {
      throw new Error(
        `Score reconciliation violation for ${p.id}: score=${p.score}, total=${p.breakdown.total}, sum=${sum}`,
      );
    }
  }
}

export function cloneCard(c: Card): Card {
  return { id: c.id, suit: c.suit, rank: c.rank };
}

export function cloneMeld(m: Meld): Meld {
  return {
    id: m.id,
    ownerId: m.ownerId,
    rank: m.rank,
    kind: m.kind,
    cards: [...m.cards],
    cappedById: m.cappedById,
    pointsAwarded: m.pointsAwarded,
  };
}

export function cloneGameState(state: GameState): GameState {
  return {
    config: { ...state.config, opponents: [...state.config.opponents] },
    handNumber: state.handNumber,
    turnNumber: state.turnNumber,
    phase: state.phase,
    activePlayerIndex: state.activePlayerIndex,
    players: state.players.map((p) => ({
      ...p,
      hand: [...p.hand],
      breakdown: { ...p.breakdown },
    })),
    pond: [...state.pond],
    melds: state.melds.map(cloneMeld),
    lastAskedRank: state.lastAskedRank,
    lastAskedTargetId: state.lastAskedTargetId,
    pendingWishBonus: state.pendingWishBonus,
    pendingHumanReply: state.pendingHumanReply ? { ...state.pendingHumanReply } : undefined,
    activeTell: state.activeTell ? { ...state.activeTell, slotIndices: [...state.activeTell.slotIndices] } : undefined,
    bannerTone: state.bannerTone,
    bannerActor: state.bannerActor,
    bannerHeadline: state.bannerHeadline,
    bannerDetail: state.bannerDetail,
    history: [...state.history],
    replayFrames: [...state.replayFrames],
    decisionGrades: [...state.decisionGrades],
    undosUsed: state.undosUsed,
    seedState: state.seedState,
  };
}

function makeReplaySnapshot(state: GameState): HandHistoryEvent['replaySnapshot'] {
  const scores: Record<string, number> = {};
  const handSizes: Record<string, number> = {};
  for (const p of state.players) {
    scores[p.id] = p.score;
    handSizes[p.id] = p.hand.length;
  }
  return {
    pondCount: state.pond.length,
    scores,
    handSizes,
    meldsTotal: state.melds.length,
  };
}

function pushEventAndFrame(
  state: GameState,
  partial: Omit<HandHistoryEvent, 'seq' | 'handNumber' | 'turnNumber' | 'replaySnapshot'>,
  revealedTell?: RackTell,
): HandHistoryEvent {
  const seq = state.history.length + 1;
  const event: HandHistoryEvent = {
    seq,
    handNumber: state.handNumber,
    turnNumber: state.turnNumber,
    ...partial,
    cardsMoved: partial.cardsMoved ? [...partial.cardsMoved] : undefined,
    replaySnapshot: makeReplaySnapshot(state),
  };
  state.history.push(event);

  const handsByPlayer: Record<string, Card[]> = {};
  const scores: Record<string, number> = {};
  for (const p of state.players) {
    handsByPlayer[p.id] = [...p.hand];
    scores[p.id] = p.score;
  }

  const frame: ReplayFrame = {
    seq,
    event,
    pond: [...state.pond],
    melds: state.melds.map(cloneMeld),
    handsByPlayer,
    scores,
    revealedTell: revealedTell
      ? { ...revealedTell, slotIndices: [...revealedTell.slotIndices] }
      : state.activeTell
        ? { ...state.activeTell, slotIndices: [...state.activeTell.slotIndices] }
        : undefined,
  };
  state.replayFrames.push(frame);
  return event;
}

/**
 * Returns ranks in actor's hand that can currently cap an uncapped Trio on the table (Club Rules only).
 */
export function getCapableRanks(state: GameState, playerId: string): Rank[] {
  if (state.config.rulePreset !== 'club') return [];
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return [];

  const uncappedTrioRanks = new Set<Rank>();
  for (const m of state.melds) {
    if (m.kind === 'trio' && !m.cappedById) {
      uncappedTrioRanks.add(m.rank);
    }
  }

  const capable: Rank[] = [];
  const seen = new Set<Rank>();
  for (const card of player.hand) {
    if (uncappedTrioRanks.has(card.rank) && !seen.has(card.rank)) {
      seen.add(card.rank);
      capable.push(card.rank);
    }
  }
  return capable.sort((a, b) => a - b);
}

/**
 * Returns distinct ranks held by a player, sorted ascending.
 */
export function getDistinctRanksInHand(hand: readonly Card[]): Rank[] {
  const seen = new Set<Rank>();
  for (const c of hand) seen.add(c.rank);
  return Array.from(seen).sort((a, b) => a - b);
}

/**
 * Resolves any auto-melds in `player.hand`:
 * - Club Rules: 3-of-a-kind forms a Trio (`sum(3) + 15`). If player holds 4 of a rank, keeps the 4th card!
 * - Classic Traditional: 4-of-a-kind forms a Book (`+25` unified display score).
 * Awards Clean Out (+15 in Club) only when `allowCleanOutBonus` is true and hand reaches 0 cards.
 */
function resolveAutoMeldsForPlayer(
  state: GameState,
  player: PlayerState,
  allowCleanOutBonus: boolean,
  forceSlam = false,
  onlyRank?: Rank,
): number {
  if (state.config.interactiveHuman && player.isHuman && !forceSlam) {
    return 0;
  }
  const isClub = state.config.rulePreset === 'club';
  const threshold = isClub ? 3 : 4;
  let meldsFormed = 0;

  const byRank = new Map<Rank, Card[]>();
  for (const card of player.hand) {
    const arr = byRank.get(card.rank);
    if (arr) arr.push(card);
    else byRank.set(card.rank, [card]);
  }

  const ranksSorted = Array.from(byRank.keys()).sort((a, b) => a - b);

  for (const rank of ranksSorted) {
    if (onlyRank !== undefined && rank !== onlyRank) continue;
    const cardsOfRank = byRank.get(rank)!;
    if (cardsOfRank.length < threshold) continue;

    // In Club Rules, passive auto-melds take 3 for the Trio (leaving a 4th in hand to Cap),
    // while an explicit SLAM_MELD (forceSlam === true) holding all 4 cards lays the Trio AND caps the 4th in one clean play!
    const slamFullQuad = forceSlam && isClub && cardsOfRank.length >= 4;
    const meldCards = cardsOfRank.slice(0, threshold);
    const fourthCapCard = slamFullQuad ? cardsOfRank[3] : undefined;
    const removeIds = new Set(
      (fourthCapCard ? [...meldCards, fourthCapCard] : meldCards).map((c) => c.id),
    );
    player.hand = sortCards(player.hand.filter((c) => !removeIds.has(c.id)));

    const points = isClub
      ? meldCards.reduce((acc, c) => acc + getCardPointValue(c.rank), 0) + 15
      : 25;

    const meld: Meld = {
      id: `meld-${state.handNumber}-${state.melds.length + 1}-${rank}`,
      ownerId: player.id,
      rank,
      kind: isClub ? 'trio' : 'book',
      cards: meldCards.map(cloneCard),
      pointsAwarded: points,
    };

    state.melds.push(meld);
    player.meldsCount += 1;
    player.breakdown.triosOrBooks += points;
    reconcilePlayerScore(player);
    meldsFormed += 1;

    const rankLabel = getRankLabel(rank);
    pushEventAndFrame(state, {
      actorId: player.id,
      actorName: player.name,
      kind: isClub ? 'trio_meld' : 'book_meld',
      rank,
      cardsCount: meldCards.length,
      cardsMoved: meldCards,
      pointsDelta: points,
      message: isClub
        ? `${player.name} laid down a Trio of ${rankLabel}s (+${points} pts)`
        : `${player.name} completed a Book of ${rankLabel}s`,
    });

    if (fourthCapCard) {
      const capPts = getCardPointValue(fourthCapCard.rank) + 15;
      meld.cards.push(cloneCard(fourthCapCard));
      meld.cappedById = player.id;
      meld.pointsAwarded += capPts;
      player.breakdown.cap4th += capPts;
      player.capsCount += 1;
      reconcilePlayerScore(player);

      pushEventAndFrame(state, {
        actorId: player.id,
        actorName: player.name,
        kind: 'cap_fourth',
        rank: fourthCapCard.rank,
        cardsCount: 1,
        cardsMoved: [fourthCapCard],
        pointsDelta: capPts,
        message: `${player.name} capped the 4th ${rankLabel} (+${capPts} pts)!`,
      });
    }
  }

  if (meldsFormed > 0 && player.hand.length === 0 && isClub && allowCleanOutBonus) {
    player.breakdown.cleanOut += 15;
    reconcilePlayerScore(player);
    pushEventAndFrame(state, {
      actorId: player.id,
      actorName: player.name,
      kind: 'clean_out',
      pointsDelta: 15,
      message: `${player.name} cleared their hand for a +15 Clean Out bonus!`,
    });
  }

  return meldsFormed;
}

/**
 * Checks whether the hand must terminate immediately to uphold the Zero-Deadlock Invariant.
 */
function shouldTerminateHand(state: GameState): boolean {
  return state.pond.length === 0 && state.players.some((p) => p.hand.length === 0);
}

/**
 * Evaluates whether `hand_over` or `match_over` has been reached and updates `state.phase`.
 */
function finalizeHandTermination(state: GameState): void {
  const isClub = state.config.rulePreset === 'club';
  const human = state.players.find((p) => p.isHuman);
  if (human && state.config.interactiveHuman) {
    resolveAutoMeldsForPlayer(state, human, isClub, true);
  }

  if (isClub) {
    const target = getClubTargetScore(state.config.targetMode);
    const maxScore = Math.max(...state.players.map((p) => p.score));
    if (maxScore >= target) {
      const topScorers = state.players.filter((p) => p.score === maxScore);
      if (topScorers.length === 1) {
        state.phase = 'match_over';
      } else {
        const bestMeldsAndCaps = Math.max(...topScorers.map((p) => p.meldsCount + p.capsCount));
        const tieWinners = topScorers.filter((p) => p.meldsCount + p.capsCount === bestMeldsAndCaps);
        state.phase = tieWinners.length === 1 ? 'match_over' : 'hand_over';
      }
    } else {
      state.phase = 'hand_over';
    }
  } else {
    const targetBooks = getClassicTargetBooks(state.config.targetMode);
    const maxBooks = Math.max(...state.players.map((p) => p.meldsCount));
    const bookLeaders = state.players.filter((p) => p.meldsCount === maxBooks);
    const metTarget =
      state.config.targetMode === 'quick' ? state.handNumber >= 1 : maxBooks >= targetBooks;

    if (metTarget && bookLeaders.length === 1) {
      state.phase = 'match_over';
    } else {
      state.phase = 'hand_over';
    }
  }

  const sorted = [...state.players].sort((a, b) =>
    isClub ? b.score - a.score || b.meldsCount + b.capsCount - (a.meldsCount + a.capsCount) : b.meldsCount - a.meldsCount,
  );
  const leader = sorted[0];

  if (state.phase === 'match_over') {
    state.bannerTone = 'celebration';
    state.bannerActor = leader.name;
    state.bannerHeadline = leader.isHuman ? 'You Win!' : `${leader.name} Wins!`;
    state.bannerDetail = isClub
      ? `Final: ${leader.score} pts (${state.handNumber} ${state.handNumber === 1 ? 'hand' : 'hands'})`
      : `Finished with ${leader.meldsCount} Books!`;
  } else {
    state.bannerTone = 'celebration';
    state.bannerActor = 'Hand Done';
    state.bannerHeadline = `Hand ${state.handNumber} Complete`;
    state.bannerDetail = isClub
      ? `${conjugateSubject(leader.name, 'lead', 'leads')} at ${leader.score} pts.`
      : `${conjugateSubject(leader.name, 'lead', 'leads')} (${leader.meldsCount} ${leader.meldsCount === 1 ? 'Book' : 'Books'}).`;
  }

  assertScoreReconciliation(state.players);
}

/**
 * Executes Recursive Refill + Cascading Auto-Melds for `player` while `player.hand.length === 0 && pond.length > 0`.
 * Returns `true` if the hand ended during refill/cascade.
 */
function executeRecursiveRefill(
  state: GameState,
  player: PlayerState,
  allowCleanOutBonus: boolean,
): boolean {
  while (player.hand.length === 0 && state.pond.length > 0) {
    const drawCount = Math.min(3, state.pond.length);
    const drawn = state.pond.splice(0, drawCount);
    player.hand = sortCards([...player.hand, ...drawn]);

    pushEventAndFrame(state, {
      actorId: player.id,
      actorName: player.name,
      kind: 'refill',
      cardsCount: drawn.length,
      cardsMoved: drawn,
      pointsDelta: 0,
      message: `${player.name} refilled ${drawn.length} card${drawn.length > 1 ? 's' : ''} from the Pond`,
    });

    resolveAutoMeldsForPlayer(state, player, allowCleanOutBonus);

    if (shouldTerminateHand(state)) {
      finalizeHandTermination(state);
      return true;
    }
  }

  if (shouldTerminateHand(state)) {
    finalizeHandTermination(state);
    return true;
  }

  return false;
}

function buildPlayersFromConfig(config: GoFishConfig, humanName: string): PlayerState[] {
  const cleanName = humanName.trim().slice(0, 14) || 'You';
  const players: PlayerState[] = [
    {
      id: 'human',
      name: cleanName,
      isHuman: true,
      hand: [],
      score: 0,
      breakdown: createEmptyBreakdown(),
      meldsCount: 0,
      capsCount: 0,
      hooksWon: 0,
      hooksLost: 0,
    },
  ];

  const count = config.playerCount === 3 ? 2 : 1;
  const fallbackIds = ['mochi', 'barnaby', 'vesper', 'pip'] as const;
  const used = new Set<string>();

  for (let i = 0; i < count; i += 1) {
    let mascotId = config.opponents[i] ?? fallbackIds[i];
    if (used.has(mascotId)) {
      mascotId = fallbackIds.find((id) => !used.has(id)) ?? mascotId;
    }
    used.add(mascotId);
    const mascot = getMascotDef(mascotId);
    players.push({
      id: `cpu-${i + 1}`,
      name: mascot.name,
      isHuman: false,
      mascotId: mascot.id,
      hand: [],
      score: 0,
      breakdown: createEmptyBreakdown(),
      meldsCount: 0,
      capsCount: 0,
      hooksWon: 0,
      hooksLost: 0,
    });
  }

  return players;
}

function dealHandIntoState(state: GameState, rng: SeededRng): void {
  const deck = shuffleInPlace(createStandardDeck(), rng);
  const cardsPerPlayer = state.config.playerCount === 3 ? 5 : 7;

  for (const p of state.players) {
    p.hand = [];
  }
  state.melds = [];
  state.pond = [];
  state.lastAskedRank = undefined;
  state.lastAskedTargetId = undefined;
  state.pendingWishBonus = false;
  state.activeTell = undefined;
  state.history = [];
  state.replayFrames = [];
  state.decisionGrades = [];
  state.turnNumber = 1;
  state.activePlayerIndex = 0;
  state.phase = 'awaiting_ask';

  for (let i = 0; i < cardsPerPlayer; i += 1) {
    for (const p of state.players) {
      const card = deck.shift();
      if (card) p.hand.push(card);
    }
  }
  for (const p of state.players) {
    p.hand = sortCards(p.hand);
  }
  state.pond = deck;

  pushEventAndFrame(state, {
    actorId: 'dealer',
    actorName: 'Dealer',
    kind: 'deal',
    cardsCount: cardsPerPlayer * state.players.length,
    pointsDelta: 0,
    message: `Dealt ${cardsPerPlayer} cards each for Hand ${state.handNumber}.`,
  });

  // Resolve deal-time auto-melds (preserving 4th card in Club Rules; Clean Out disabled at initial deal)
  for (const p of state.players) {
    resolveAutoMeldsForPlayer(state, p, false);
  }

  // Recursive refill if any deal-time melds emptied a hand
  for (const p of state.players) {
    if (p.hand.length === 0) {
      if (executeRecursiveRefill(state, p, false)) {
        state.seedState = rng.getState();
        return;
      }
    }
  }

  const starter = state.players[state.activePlayerIndex];
  const hasCap = getCapableRanks(state, starter.id).length > 0;
  state.bannerTone = 'neutral';
  state.bannerActor = starter.name;
  state.bannerHeadline = 'Your Lead';
  state.bannerDetail = hasCap
    ? 'Tap a card to ask — or Cap 4th!'
    : 'Tap a card in your hand to ask a rival.';

  state.seedState = rng.getState();
  assertScoreReconciliation(state.players);
}

/**
 * Creates a fresh Go Fish match state and deals Hand 1.
 */
export function createInitialGameState(
  config: GoFishConfig,
  humanName: string = 'You',
): GameState {
  const normalizedOpponents = config.opponents.slice(0, config.playerCount === 3 ? 2 : 1);
  const normalizedConfig: GoFishConfig = {
    ...config,
    opponents: normalizedOpponents,
  };

  const initialSeed =
    typeof normalizedConfig.seed === 'number' && Number.isFinite(normalizedConfig.seed)
      ? normalizedConfig.seed >>> 0
      : (Date.now() ^ 0x5f3759df) >>> 0;
  const rng = mulberry32(initialSeed);

  const state: GameState = {
    config: normalizedConfig,
    handNumber: 1,
    turnNumber: 1,
    phase: 'awaiting_ask',
    activePlayerIndex: 0,
    players: buildPlayersFromConfig(normalizedConfig, humanName),
    pond: [],
    melds: [],
    bannerTone: 'neutral',
    bannerActor: 'Dealer',
    bannerHeadline: 'Table Ready',
    bannerDetail: 'Dealing cards...',
    history: [],
    replayFrames: [],
    decisionGrades: [],
    undosUsed: 0,
    seedState: rng.getState(),
  };

  dealHandIntoState(state, rng);
  return state;
}

/**
 * Generates an organic RackTell for a CPU player when Club Rules are active.
 * Never alters gameplay state; Master Vesper can emit occasional decoy bluffs.
 */
export function maybeGenerateCpuRackTell(
  player: PlayerState,
  config: GoFishConfig,
  turnNumber: number,
  rng: SeededRng,
  focusRank?: Rank,
): RackTell | undefined {
  if (config.rulePreset !== 'club' || player.isHuman || !player.mascotId) {
    return undefined;
  }
  if (player.hand.length < 2) return undefined;

  const mascot = getMascotDef(player.mascotId);

  // Find actual pair indices in hand
  const byRank = new Map<Rank, number[]>();
  player.hand.forEach((c, idx) => {
    const list = byRank.get(c.rank);
    if (list) list.push(idx);
    else byRank.set(c.rank, [idx]);
  });

  const pairEntries = Array.from(byRank.entries()).filter(([, idxs]) => idxs.length >= 2);

  if (pairEntries.length > 0) {
    const focused = focusRank ? pairEntries.find(([r]) => r === focusRank) : undefined;
    const chosen = focused ?? pairEntries[rng.nextInt(pairEntries.length)];
    const slotIndices = chosen[1].slice(0, 2);

    // Master Vesper sometimes disguises a genuine pair or shifts decoy indices
    if (
      config.difficulty === 'master' &&
      mascot.canBluffAtMaster &&
      rng.next() < 0.35
    ) {
      const i0 = rng.nextInt(player.hand.length);
      const i1 = (i0 + 1) % player.hand.length;
      return {
        playerId: player.id,
        kind: 'decoy_shift',
        slotIndices: [i0, i1].sort((a, b) => a - b),
        isBluff: true,
        hintCaption: `${player.name} shifted two cards thoughtfully`,
        turnNumber,
      };
    }

    return {
      playerId: player.id,
      kind: mascot.primaryTell,
      slotIndices,
      isBluff: false,
      hintCaption: `${formatPossessive(player.name)} rack showed a ${mascot.primaryTell.replace('_', ' ')} tell`,
      turnNumber,
    };
  }

  // Master decoy bluff even without a pair
  if (
    config.difficulty === 'master' &&
    mascot.canBluffAtMaster &&
    rng.next() < 0.28
  ) {
    const i0 = rng.nextInt(player.hand.length);
    const i1 = (i0 + 1) % player.hand.length;
    return {
      playerId: player.id,
      kind: 'decoy_shift',
      slotIndices: [i0, i1].sort((a, b) => a - b),
      isBluff: true,
      hintCaption: `${player.name} gave a subtle card glint`,
      turnNumber,
    };
  }

  return undefined;
}

function advanceTurn(state: GameState): void {
  if (shouldTerminateHand(state)) {
    finalizeHandTermination(state);
    return;
  }
  const n = state.players.length;
  for (let offset = 1; offset <= n; offset += 1) {
    const candIdx = (state.activePlayerIndex + offset) % n;
    const cand = state.players[candIdx];
    if (cand.hand.length === 0 && state.pond.length > 0) {
      if (executeRecursiveRefill(state, cand, state.config.rulePreset === 'club')) {
        return;
      }
    }
    if (cand.hand.length > 0) {
      state.activePlayerIndex = candIdx;
      state.turnNumber += 1;
      state.phase = 'awaiting_ask';
      return;
    }
  }
  finalizeHandTermination(state);
}

function finishPondDraw(
  state: GameState,
  actor: PlayerState,
  rng: SeededRng,
  hookMissedBannerPrefix?: string,
  pondIndex?: number,
): void {
  let drawn: Card | undefined;
  if (
    typeof pondIndex === 'number' &&
    Number.isFinite(pondIndex) &&
    state.pond.length > 0
  ) {
    const clamped = Math.max(0, Math.min(state.pond.length - 1, Math.floor(pondIndex)));
    drawn = state.pond.splice(clamped, 1)[0];
  } else {
    drawn = state.pond.shift();
  }
  if (!drawn) {
    // Empty pond fallback: turn passes cleanly
    if (shouldTerminateHand(state)) {
      finalizeHandTermination(state);
      return;
    }
    advanceTurn(state);
    const nextActor = state.players[state.activePlayerIndex];
    state.bannerTone = 'neutral';
    state.bannerActor = actor.name;
    state.bannerHeadline = 'Pond Empty';
    state.bannerDetail = `Next up: ${nextActor.name}.`;
    return;
  }

  actor.hand = sortCards([...actor.hand, drawn]);
  const wished = state.lastAskedRank !== undefined && drawn.rank === state.lastAskedRank;
  const drawnLabel = getRankShortLabel(drawn.rank);

  pushEventAndFrame(state, {
    actorId: actor.id,
    actorName: actor.name,
    kind: 'fish_draw',
    rank: drawn.rank,
    cardsCount: 1,
    cardsMoved: [drawn],
    pointsDelta: 0,
    message: actor.isHuman
      ? `${actor.name} fished ${getRankWithArticle(drawn.rank)} from the Pond`
      : `${actor.name} drew 1 card from the Pond`,
  });

  if (wished) {
    state.pendingWishBonus = true;
    pushEventAndFrame(state, {
      actorId: actor.id,
      actorName: actor.name,
      kind: 'fished_wish',
      rank: drawn.rank,
      cardsCount: 1,
      cardsMoved: [drawn],
      pointsDelta: 0,
      message: `Fished Your Wish! ${actor.name} drew ${getRankWithArticle(drawn.rank)} and ${isSecondPersonSubject(actor.name) ? 'keep' : 'keeps'} the turn!`,
    });
  }

  const meldsFormed = resolveAutoMeldsForPlayer(
    state,
    actor,
    state.config.rulePreset === 'club',
  );

  // Check immediate hand termination or recursive refill
  if (actor.hand.length === 0) {
    if (state.pond.length === 0) {
      finalizeHandTermination(state);
      return;
    }
    if (executeRecursiveRefill(state, actor, state.config.rulePreset === 'club')) {
      return;
    }
  } else if (shouldTerminateHand(state)) {
    finalizeHandTermination(state);
    return;
  }

  // Update CPU RackTell if applicable
  if (!actor.isHuman) {
    const tell = maybeGenerateCpuRackTell(actor, state.config, state.turnNumber, rng, drawn.rank);
    if (tell) state.activeTell = tell;
  }

  if (wished) {
    state.phase = 'awaiting_ask';
    state.turnNumber += 1;
    state.bannerTone = 'celebration';
    state.bannerActor = actor.name;
    state.bannerHeadline = `Wish Fished! (${drawnLabel})`;
    state.bannerDetail = hookMissedBannerPrefix
      ? `${hookMissedBannerPrefix} Drawn ${drawnLabel} — go again!`
      : `Drew your ${drawnLabel} — take another turn!`;
  } else {
    advanceTurn(state);
    const nextPlayer = state.players[state.activePlayerIndex];
    state.bannerTone = hookMissedBannerPrefix ? 'hook' : meldsFormed > 0 ? 'positive' : 'neutral';
    state.bannerActor = actor.name;
    state.bannerHeadline = hookMissedBannerPrefix
      ? 'Hook Missed — Go Fish'
      : meldsFormed > 0
        ? `${actor.name} Melded!`
        : `${actor.name} Went Fishing`;
    const nextTurnLabel = `${formatPossessive(nextPlayer.name)} turn.`;
    state.bannerDetail = hookMissedBannerPrefix
      ? `${hookMissedBannerPrefix} ${nextTurnLabel}`
      : actor.isHuman
        ? `Drew ${drawnLabel}. ${nextTurnLabel}`
        : `Drew 1 card. ${nextTurnLabel}`;
  }
}

/**
 * Pure state transition applying a validated GoFishAction and returning the next GameState.
 */
export function applyGoFishAction(
  prevState: GameState,
  action: GoFishAction,
  rng?: SeededRng,
  options?: { pauseBeforeCpuPondDraw?: boolean },
): GameState {
  const state = cloneGameState(prevState);
  const localRng = rng ?? mulberry32(state.seedState);

  if (action.type === 'START_NEXT_HAND') {
    if (state.phase !== 'hand_over') {
      throw new Error(`Cannot START_NEXT_HAND while phase is ${state.phase}`);
    }
    state.handNumber += 1;
    const handRng = mulberry32(deriveSeed(state.seedState, state.handNumber));
    dealHandIntoState(state, handRng);
    return state;
  }

  if (action.type === 'HUMAN_REPLY_ASK') {
    if (state.phase !== 'awaiting_human_reply' || !state.pendingHumanReply) {
      throw new Error(`Cannot HUMAN_REPLY_ASK while phase is ${state.phase}`);
    }
    const pending = state.pendingHumanReply;
    const asker = state.players.find((p) => p.id === pending.askerId);
    const human = state.players.find((p) => p.isHuman);
    if (!asker || !human) {
      throw new Error('Missing asker or human player during HUMAN_REPLY_ASK');
    }
    state.pendingHumanReply = undefined;
    const isClub = state.config.rulePreset === 'club';
    const callHook = isClub && Boolean(pending.callHook);
    const matching = human.hand.filter((c) => c.rank === pending.rank);
    const rankPlural = getRankPluralLabel(pending.rank);
    const rankShort = getRankShortLabel(pending.rank);

    if (matching.length > 0) {
      const matchIds = new Set(matching.map((c) => c.id));
      human.hand = sortCards(human.hand.filter((c) => !matchIds.has(c.id)));
      asker.hand = sortCards([...asker.hand, ...matching]);

      pushEventAndFrame(state, {
        actorId: asker.id,
        actorName: asker.name,
        kind: 'ask_hit',
        targetId: human.id,
        rank: pending.rank,
        cardsCount: matching.length,
        cardsMoved: matching,
        pointsDelta: 0,
        message: `${asker.name} asked ${human.name} for ${rankPlural} and you handed over ${matching.length}!`,
      });

      if (callHook) {
        asker.breakdown.hookWagers += 20;
        asker.hooksWon += 1;
        reconcilePlayerScore(asker);
        pushEventAndFrame(state, {
          actorId: asker.id,
          actorName: asker.name,
          kind: 'hook_win',
          targetId: human.id,
          rank: pending.rank,
          pointsDelta: 20,
          message: `HOOK HIT! ${asker.name} called the Hook on ${rankPlural} (+20 pts)!`,
        });
      }

      const meldsFormed = resolveAutoMeldsForPlayer(state, asker, isClub);
      if (shouldTerminateHand(state)) {
        finalizeHandTermination(state);
        state.seedState = localRng.getState();
        return state;
      }
      for (const p of [asker, human]) {
        if (p.hand.length === 0) {
          if (executeRecursiveRefill(state, p, isClub)) {
            state.seedState = localRng.getState();
            return state;
          }
        }
      }
      if (!asker.isHuman && meldsFormed === 0) {
        const tell = maybeGenerateCpuRackTell(
          asker,
          state.config,
          state.turnNumber,
          localRng,
          pending.rank,
        );
        if (tell) state.activeTell = tell;
      }
      state.turnNumber += 1;
      state.phase = 'awaiting_ask';
      state.bannerTone = callHook ? 'hook' : 'warning';
      state.bannerActor = asker.name;
      state.bannerHeadline = `Handed Over ${matching.length}×${rankShort}`;
      state.bannerDetail =
        meldsFormed > 0
          ? `${asker.name} laid down ${rankPlural} and goes again!`
          : `${asker.name} took your ${rankPlural} and goes again!`;
      state.seedState = localRng.getState();
      assertScoreReconciliation(state.players);
      return state;
    }

    // Human holds 0 matching cards -> Human calls "Go Fish!"
    pushEventAndFrame(state, {
      actorId: asker.id,
      actorName: asker.name,
      kind: 'ask_miss',
      targetId: human.id,
      rank: pending.rank,
      pointsDelta: 0,
      message: `${asker.name} asked ${human.name} for ${rankPlural} — you called "Go Fish!"`,
    });

    let hookMissNote: string | undefined;
    if (callHook) {
      human.breakdown.hookWagers += 20;
      asker.hooksLost += 1;
      reconcilePlayerScore(human);
      pushEventAndFrame(state, {
        actorId: asker.id,
        actorName: asker.name,
        kind: 'hook_loss',
        targetId: human.id,
        rank: pending.rank,
        pointsDelta: 20,
        message: `HOOK MISSED! ${human.name} earned +20 counter-bonus pts!`,
      });
      hookMissNote = `${human.name} +20 Hook!`;
    }

    if (state.pond.length === 0) {
      if (shouldTerminateHand(state)) {
        finalizeHandTermination(state);
        state.seedState = localRng.getState();
        return state;
      }
      advanceTurn(state);
      const nextPlayer = state.players[state.activePlayerIndex];
      state.bannerTone = 'positive';
      state.bannerActor = human.name;
      state.bannerHeadline = 'Go Fish — Pond Empty';
      state.bannerDetail = `${formatPossessive(nextPlayer.name)} turn.`;
      state.seedState = localRng.getState();
      assertScoreReconciliation(state.players);
      return state;
    }

    state.phase = 'awaiting_pond_tap';
    state.bannerTone = 'positive';
    state.bannerActor = human.name;
    state.bannerHeadline = `"Go Fish, ${asker.name}!"`;
    state.bannerDetail = hookMissNote
      ? `${hookMissNote} ${asker.name} draws from the Pond…`
      : `${asker.name} reaches into the Pond…`;
    state.seedState = localRng.getState();
    assertScoreReconciliation(state.players);
    return state;
  }

  const activePlayer = state.players[state.activePlayerIndex];
  if (!activePlayer || activePlayer.id !== action.actorId) {
    throw new Error(
      `Action actor ${action.actorId} is not active player ${activePlayer?.id ?? 'none'}`,
    );
  }

  if (action.type === 'SLAM_MELD') {
    if (state.phase !== 'awaiting_ask') {
      throw new Error(`Cannot SLAM_MELD while phase is ${state.phase}`);
    }
    const isClub = state.config.rulePreset === 'club';
    const meldsFormed = resolveAutoMeldsForPlayer(
      state,
      activePlayer,
      isClub,
      true,
      action.rank,
    );
    if (meldsFormed === 0) {
      return state;
    }
    if (shouldTerminateHand(state)) {
      finalizeHandTermination(state);
      state.seedState = localRng.getState();
      return state;
    }
    if (activePlayer.hand.length === 0 && state.pond.length > 0) {
      if (executeRecursiveRefill(state, activePlayer, isClub)) {
        state.seedState = localRng.getState();
        return state;
      }
    }
    if (shouldTerminateHand(state)) {
      finalizeHandTermination(state);
      state.seedState = localRng.getState();
      return state;
    }
    const lastMeld = state.melds[state.melds.length - 1];
    state.bannerTone = 'celebration';
    state.bannerActor = activePlayer.name;
    state.bannerHeadline = isClub
      ? lastMeld.cappedById
        ? `Slammed Full Book of ${getRankPluralLabel(lastMeld.rank)} (+${lastMeld.pointsAwarded})`
        : `Slammed Trio of ${getRankPluralLabel(lastMeld.rank)} (+${lastMeld.pointsAwarded})`
      : `Completed Book of ${getRankPluralLabel(lastMeld.rank)}!`;
    state.bannerDetail =
      activePlayer.hand.length > 0
        ? 'Still your turn — pick a card to ask!'
        : 'Still your turn!';
    state.seedState = localRng.getState();
    assertScoreReconciliation(state.players);
    return state;
  }

  if (action.type === 'DRAW_POND') {
    const isEmergencyAskFallback =
      state.phase === 'awaiting_ask' &&
      (activePlayer.hand.length === 0 ||
        !state.players.some((p) => p.id !== activePlayer.id && p.hand.length > 0));
    if (state.phase !== 'awaiting_pond_tap' && !isEmergencyAskFallback) {
      throw new Error(`Cannot DRAW_POND while phase is ${state.phase}`);
    }
    finishPondDraw(state, activePlayer, localRng, undefined, action.pondIndex);
    state.seedState = localRng.getState();
    assertScoreReconciliation(state.players);
    return state;
  }

  if (state.phase !== 'awaiting_ask') {
    throw new Error(`Cannot ${action.type} while phase is ${state.phase}`);
  }

  if (action.type === 'CAP_FOURTH') {
    if (state.config.rulePreset !== 'club') {
      throw new Error('CAP_FOURTH is only available in Club Rules');
    }
    if (!action.rank) {
      throw new Error('CAP_FOURTH requires a rank');
    }
    const targetMeld = state.melds.find(
      (m) => m.kind === 'trio' && m.rank === action.rank && !m.cappedById,
    );
    if (!targetMeld) {
      throw new Error(`No uncapped Trio of rank ${action.rank} on table`);
    }
    const cardIdx = activePlayer.hand.findIndex((c) => c.rank === action.rank);
    if (cardIdx === -1) {
      throw new Error(`Player ${activePlayer.id} does not hold the 4th ${action.rank}`);
    }

    const [capCard] = activePlayer.hand.splice(cardIdx, 1);
    activePlayer.hand = sortCards(activePlayer.hand);
    targetMeld.cards.push(cloneCard(capCard));
    targetMeld.cappedById = activePlayer.id;

    const pts = getCardPointValue(capCard.rank) + 15;
    targetMeld.pointsAwarded += pts;
    activePlayer.breakdown.cap4th += pts;
    activePlayer.capsCount += 1;
    reconcilePlayerScore(activePlayer);

    pushEventAndFrame(state, {
      actorId: activePlayer.id,
      actorName: activePlayer.name,
      kind: 'cap_fourth',
      rank: capCard.rank,
      cardsCount: 1,
      cardsMoved: [capCard],
      pointsDelta: pts,
      message: `${activePlayer.name} capped the 4th ${getRankLabel(capCard.rank)} (+${pts} pts)!`,
    });

    if (activePlayer.hand.length === 0) {
      activePlayer.breakdown.cleanOut += 15;
      reconcilePlayerScore(activePlayer);
      pushEventAndFrame(state, {
        actorId: activePlayer.id,
        actorName: activePlayer.name,
        kind: 'clean_out',
        pointsDelta: 15,
        message: `${conjugateSubject(activePlayer.name, 'emptied your', 'emptied their')} hand on a Cap 4th (+15 Clean Out)!`,
      });

      if (state.pond.length === 0) {
        finalizeHandTermination(state);
        state.seedState = localRng.getState();
        return state;
      }
      if (executeRecursiveRefill(state, activePlayer, true)) {
        state.seedState = localRng.getState();
        return state;
      }
    }

    if (shouldTerminateHand(state)) {
      finalizeHandTermination(state);
      state.seedState = localRng.getState();
      return state;
    }

    state.bannerTone = 'positive';
    state.bannerActor = activePlayer.name;
    state.bannerHeadline = `Capped ${getRankShortLabel(capCard.rank)} (+${pts})`;
    state.bannerDetail = `Locked 4th ${getRankShortLabel(capCard.rank)} — still your turn!`;
    state.seedState = localRng.getState();
    assertScoreReconciliation(state.players);
    return state;
  }

  // action.type === 'ASK'
  if (!action.rank || !action.targetId) {
    throw new Error('ASK requires both targetId and rank');
  }
  const target = state.players.find((p) => p.id === action.targetId);
  if (!target || target.id === activePlayer.id) {
    throw new Error(`Invalid targetId ${action.targetId}`);
  }
  if (!activePlayer.hand.some((c) => c.rank === action.rank)) {
    throw new Error(`Player ${activePlayer.id} must hold at least one ${action.rank} to ask for it`);
  }

  const isClub = state.config.rulePreset === 'club';
  const callHook = isClub && Boolean(action.callHook);
  state.pendingWishBonus = false;
  state.lastAskedRank = action.rank;
  state.lastAskedTargetId = target.id;
  state.activeTell = undefined;

  const matching = target.hand.filter((c) => c.rank === action.rank);
  const rankPlural = getRankPluralLabel(action.rank);
  const rankShort = getRankShortLabel(action.rank);

  // Two-Way Interactive Human Defense: when a rival asks YOU in live play, pause so YOU inspect your hand
  // and either hand over your matching bundle or tap the Pond to call "Go Fish!" yourself!
  if (!activePlayer.isHuman && target.isHuman && state.config.interactiveHuman) {
    state.phase = 'awaiting_human_reply';
    state.pendingHumanReply = {
      askerId: activePlayer.id,
      askerName: activePlayer.name,
      rank: action.rank,
      callHook,
    };
    state.bannerTone = callHook ? 'hook' : 'warning';
    state.bannerActor = activePlayer.name;
    state.bannerHeadline = `Got any ${rankPlural}?`;
    state.bannerDetail =
      matching.length > 0
        ? `Tap or flick your lifted ${rankPlural} (${matching.length}) to hand them over!`
        : `You hold no ${rankPlural} — tap the Pond to tell ${activePlayer.name} "Go Fish!"`;
    state.seedState = localRng.getState();
    assertScoreReconciliation(state.players);
    return state;
  }

  if (matching.length > 0) {
    // HIT
    const matchIds = new Set(matching.map((c) => c.id));
    target.hand = sortCards(target.hand.filter((c) => !matchIds.has(c.id)));
    activePlayer.hand = sortCards([...activePlayer.hand, ...matching]);

    pushEventAndFrame(state, {
      actorId: activePlayer.id,
      actorName: activePlayer.name,
      kind: 'ask_hit',
      targetId: target.id,
      rank: action.rank,
      cardsCount: matching.length,
      cardsMoved: matching,
      pointsDelta: 0,
      message: `${activePlayer.name} asked ${target.name} for ${rankPlural} and caught ${matching.length}!`,
    });

    if (callHook) {
      activePlayer.breakdown.hookWagers += 20;
      activePlayer.hooksWon += 1;
      reconcilePlayerScore(activePlayer);
      pushEventAndFrame(state, {
        actorId: activePlayer.id,
        actorName: activePlayer.name,
        kind: 'hook_win',
        targetId: target.id,
        rank: action.rank,
        pointsDelta: 20,
        message: `HOOK HIT! ${activePlayer.name} called the Hook on ${rankPlural} (+20 pts)!`,
      });
    }

    const meldsFormed = resolveAutoMeldsForPlayer(state, activePlayer, isClub);

    // Zero-deadlock check before refilling
    if (shouldTerminateHand(state)) {
      finalizeHandTermination(state);
      state.seedState = localRng.getState();
      return state;
    }

    // Refill any empty hands (activePlayer first, then target) if Pond has cards
    for (const p of [activePlayer, target]) {
      if (p.hand.length === 0) {
        if (executeRecursiveRefill(state, p, isClub)) {
          state.seedState = localRng.getState();
          return state;
        }
      }
    }

    // Generate tell if CPU caught a pair without melding
    if (!activePlayer.isHuman && meldsFormed === 0) {
      const tell = maybeGenerateCpuRackTell(
        activePlayer,
        state.config,
        state.turnNumber,
        localRng,
        action.rank,
      );
      if (tell) state.activeTell = tell;
    }

    state.turnNumber += 1;
    state.phase = 'awaiting_ask';
    state.bannerTone = callHook ? 'hook' : 'positive';
    state.bannerActor = activePlayer.name;
    state.bannerHeadline = callHook
      ? `Hook Hit! +${matching.length}×${rankShort} (+20)`
      : `Caught ${matching.length}×${rankShort}!`;
    state.bannerDetail =
      meldsFormed > 0
        ? `Melded ${rankPlural} from ${target.name} — go again!`
        : `Took ${rankPlural} from ${target.name} — go again!`;

    state.seedState = localRng.getState();
    assertScoreReconciliation(state.players);
    return state;
  }

  // MISS -> Go Fish!
  pushEventAndFrame(state, {
    actorId: activePlayer.id,
    actorName: activePlayer.name,
    kind: 'ask_miss',
    targetId: target.id,
    rank: action.rank,
    pointsDelta: 0,
    message: `${activePlayer.name} asked ${target.name} for ${rankPlural} — Go Fish!`,
  });

  let hookMissNote: string | undefined;
  if (callHook) {
    target.breakdown.hookWagers += 20;
    activePlayer.hooksLost += 1;
    reconcilePlayerScore(target);
    pushEventAndFrame(state, {
      actorId: activePlayer.id,
      actorName: activePlayer.name,
      kind: 'hook_loss',
      targetId: target.id,
      rank: action.rank,
      pointsDelta: 20,
      message: `HOOK MISSED! ${target.name} earned +20 counter-bonus pts!`,
    });
    hookMissNote = `${target.name} +20 Hook!`;
  }

  // If pond is already empty on a miss, turn passes immediately without deadlock
  if (state.pond.length === 0) {
    if (shouldTerminateHand(state)) {
      finalizeHandTermination(state);
      state.seedState = localRng.getState();
      return state;
    }
    advanceTurn(state);
    const nextPlayer = state.players[state.activePlayerIndex];
    state.bannerTone = callHook ? 'hook' : 'warning';
    state.bannerActor = activePlayer.name;
    state.bannerHeadline = 'Go Fish — Pond Empty';
    const nextTurnLabel = `${formatPossessive(nextPlayer.name)} turn.`;
    state.bannerDetail = hookMissNote
      ? `${hookMissNote} ${nextTurnLabel}`
      : `No ${rankPlural}; Pond empty. ${nextTurnLabel}`;
    state.seedState = localRng.getState();
    assertScoreReconciliation(state.players);
    return state;
  }

  // Manual pond tap when human has autoPond === false
  if (activePlayer.isHuman && !state.config.autoPond) {
    state.phase = 'awaiting_pond_tap';
    state.bannerTone = callHook ? 'hook' : 'warning';
    state.bannerActor = activePlayer.name;
    state.bannerHeadline = callHook ? 'Hook Missed — Pick From Pond' : 'Go Fish! Pick a Card From Pond';
    state.bannerDetail = hookMissNote
      ? `${hookMissNote} Tap any card in the Pond to draw.`
      : `No ${rankPlural} from ${target.name} — pick any card from the Pond!`;
    state.seedState = localRng.getState();
    assertScoreReconciliation(state.players);
    return state;
  }

  // Live 2-beat CPU choreography: pause after Ask + "Go Fish!" so player reads who asked whom before Pond draw!
  if (!activePlayer.isHuman && options?.pauseBeforeCpuPondDraw) {
    state.phase = 'awaiting_pond_tap';
    state.bannerTone = callHook ? 'hook' : 'warning';
    state.bannerActor = activePlayer.name;
    const targetShort = target.isHuman ? 'You' : target.name;
    state.bannerHeadline = `Asked ${targetShort} for ${rankPlural} — Go Fish!`;
    state.bannerDetail = hookMissNote
      ? `${hookMissNote} Reaching into the Pond…`
      : `${target.isHuman ? 'You hold' : `${target.name} holds`} no ${rankPlural} — reaching for the Pond…`;
    state.seedState = localRng.getState();
    assertScoreReconciliation(state.players);
    return state;
  }

  // Auto-pond draw (default or headless CPU)
  finishPondDraw(state, activePlayer, localRng, hookMissNote);
  state.seedState = localRng.getState();
  assertScoreReconciliation(state.players);
  return state;
}

/**
 * Fail-safe recovery transition if a CPU turn ever encounters an unexpected empty-hand / no-opponent state.
 * Guarantees forward progress (refill, pond draw, turn advance, or clean hand termination) without throwing.
 */
export function recoverGoFishStuckState(prevState: GameState): GameState {
  const state = cloneGameState(prevState);
  if (state.phase === 'hand_over' || state.phase === 'match_over') {
    return state;
  }
  const localRng = mulberry32(state.seedState || 1);
  const isClub = state.config.rulePreset === 'club';
  if (shouldTerminateHand(state)) {
    finalizeHandTermination(state);
    state.seedState = localRng.getState();
    return state;
  }
  const active = state.players[state.activePlayerIndex];
  if (!active) {
    finalizeHandTermination(state);
    return state;
  }
  if (state.phase === 'awaiting_pond_tap') {
    finishPondDraw(state, active, localRng);
    state.seedState = localRng.getState();
    return state;
  }
  if (active.hand.length === 0) {
    if (state.pond.length > 0 && executeRecursiveRefill(state, active, isClub)) {
      state.seedState = localRng.getState();
      return state;
    }
    if (active.hand.length === 0) {
      finalizeHandTermination(state);
      state.seedState = localRng.getState();
      return state;
    }
  }
  const capable = getCapableRanks(state, active.id);
  if (isClub && capable.length > 0) {
    return applyGoFishAction(state, {
      type: 'CAP_FOURTH',
      actorId: active.id,
      rank: capable[0],
    });
  }
  const opp = state.players.find((p) => p.id !== active.id && p.hand.length > 0);
  if (opp && active.hand.length > 0) {
    return applyGoFishAction(state, {
      type: 'ASK',
      actorId: active.id,
      targetId: opp.id,
      rank: active.hand[0].rank,
      callHook: false,
    });
  }
  if (state.pond.length > 0) {
    finishPondDraw(state, active, localRng);
    state.seedState = localRng.getState();
    return state;
  }
  finalizeHandTermination(state);
  state.seedState = localRng.getState();
  return state;
}
