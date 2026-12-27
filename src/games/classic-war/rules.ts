import {
  conjugateSubject,
  formatPossessive,
  getMascotDef,
  getRankLabel,
  getRankPluralLabel,
  getRankPluralUpperLabel,
  getRankShortLabel,
  getSuitSymbol,
  isSecondPersonSubject,
} from '../../core/catalog';
import type { Prng } from '../../core/rng';
import type { Card, DifficultyTier, MascotId, Rank } from '../../core/types';
import {
  advanceSeedState,
  createGameRng,
  dealEntireDeckClockwise,
  physicalShuffleDeck,
} from '../cardPhysicsRng';
import { createStandardDeck } from '../go-fish/rules';
import { getMascotPronouns, getPersonalityProfile } from '../personalities';

export type WarMode = 'tactical' | 'classic' | 'blitz';

export interface WarConfig {
  mode: WarMode; // 'tactical' = Tactical 3-Card Reserve; 'classic' = Classic Flip; 'blitz' = Blitz 26
  opponent: MascotId;
  difficulty: DifficultyTier;
  /** Optional house rule: 3 (Classic 3-Card War, default) or 1 (Quick 1-Card War). */
  warTieBurnCount?: 3 | 1;
  seed?: number;
}

export interface WarPlayerState {
  id: string;
  name: string;
  isHuman: boolean;
  mascotId?: MascotId;
  drawDeck: Card[];   // Face-down supply deck
  reserve: Card[];    // Up to 3 cards in 'tactical' mode; max 1 top card in 'classic'/'blitz'
  spoils: Card[];     // Won cards recycled cleanly when drawDeck empties
  roundsWon: number;
  warsWon: number;
}

export interface WarPotEntry {
  ownerId: string;
  card: Card;
  faceUp: boolean;
}

export interface WarRoundEvent {
  seq: number;
  roundNumber: number;
  kind: 'duel_win' | 'war_tie' | 'war_win' | 'exhausted_win';
  winnerId?: string;
  humanCard: Card;
  cpuCard: Card;
  potSize: number;
  warDepth: number;
  message: string;
}

export interface WarState {
  config: WarConfig;
  roundNumber: number;
  maxRounds: number; // 26 in blitz, 120 in tactical, 2500 cap in classic
  phase: 'awaiting_play' | 'in_war_tie' | 'match_over';
  warDepth: number;
  /** Interactive step-by-step War laying progress (`0..warRequiredBurnCount`). */
  warStakesLaidCount: number;
  /** Required face-down burn cards per side for the current War tie (`3` default, `1` quick-war, capped by remaining cards). */
  warRequiredBurnCount: number;
  pot: WarPotEntry[];
  lastDuel?: {
    humanCard: Card;
    cpuCard: Card;
    winnerId?: string;
    wasWar: boolean;
  };
  /** Winner ID of the most recently completed skirmish/War (drives clean post-win hold -> sweep -> clear). */
  lastRoundWinnerId?: string;
  /** Full pot captured in the most recently completed skirmish/War (ALL War burn cards flipped `faceUp: true`!). */
  lastRoundPotCards?: WarPotEntry[];
  /** True when the most recently completed round resolved a War tie. */
  lastRoundWasWar?: boolean;
  /** Seat IDs whose Won/Capture pile (`spoils`) just shuffled/recycled back into `drawDeck` on this step. */
  recycledWonPilePlayerIds?: string[];
  players: [WarPlayerState, WarPlayerState]; // [0] = human, [1] = cpu
  seenPublicRanks: Rank[]; // Strictly public cards revealed on the duel mat (zero peeking!)
  history: WarRoundEvent[];
  undosUsed: number;
  seedState: number;
  headline: string;
  detail: string;
}

/**
 * Compile-time zero-peeking CPU view for Tactical War:
 * Never exposes human reserve cards, drawDeck order, or spoils contents!
 */
export interface WarCpuPublicView {
  mode: WarMode;
  difficulty: DifficultyTier;
  mascotId?: MascotId;
  roundNumber: number;
  maxRounds?: number;
  phase: WarState['phase'];
  warDepth: number;
  potCount: number;
  myReserve: Card[];
  myTotalCards: number;
  opponentTotalCards: number;
  seenPublicRanks: readonly Rank[];
}

export function getTotalWarCards(p: WarPlayerState): number {
  return p.drawDeck.length + p.reserve.length + p.spoils.length;
}

function recycleIfNeeded(
  p: WarPlayerState,
  rng: Prng,
  recycledIds?: string[],
): boolean {
  if (p.drawDeck.length === 0 && p.spoils.length > 0) {
    const recycled = rng.shuffle(p.spoils);
    p.drawDeck.push(...recycled);
    p.spoils = [];
    if (recycledIds && !recycledIds.includes(p.id)) {
      recycledIds.push(p.id);
    }
    return true;
  }
  return false;
}

function refillReserve(
  p: WarPlayerState,
  mode: WarMode,
  rng: Prng,
  recycledIds?: string[],
): void {
  const targetReserve = mode === 'tactical' ? 3 : 1;
  while (p.reserve.length < targetReserve) {
    recycleIfNeeded(p, rng, recycledIds);
    const next = p.drawDeck.pop();
    if (!next) break;
    p.reserve.push(next);
  }
}

function drawBurnCardsForWar(
  p: WarPlayerState,
  count: number,
  rng: Prng,
  recycledIds?: string[],
  mode?: WarMode,
): Card[] {
  const burned: Card[] = [];
  for (let i = 0; i < count; i += 1) {
    // Must keep at least 1 card (in reserve or deck) to serve as the face-up War champion!
    const totalLeft = p.drawDeck.length + p.reserve.length + p.spoils.length;
    if (totalLeft <= 1) break;
    // In face-down 1-card deck modes (classic/blitz), reserve[0] IS the physical top card of the deck,
    // so burn cards come strictly in true top-of-deck order (Burn 1 -> Burn 2 -> Burn 3 -> Champion)!
    if (mode && mode !== 'tactical' && p.reserve.length > 0) {
      burned.push(p.reserve.shift()!);
      continue;
    }
    recycleIfNeeded(p, rng, recycledIds);
    if (p.drawDeck.length > 0) {
      burned.push(p.drawDeck.pop()!);
    } else if (p.reserve.length > 1) {
      burned.push(p.reserve.shift()!);
    }
  }
  return burned;
}

function collectWonPot(winner: WarPlayerState, potCards: Card[], _mode: WarMode): void {
  // Authentic visible Won/Capture Pile across ALL War modes (classic, blitz, tactical):
  // won cards sweep into `spoils` beside the draw stack and shuffle/recycle into `drawDeck` when `drawDeck` runs empty!
  winner.spoils.push(...potCards);
}

export function createInitialWarState(config: WarConfig, humanName = 'You'): WarState {
  const rng = createGameRng(config.seed, 0x776172);
  const shuffled = physicalShuffleDeck(createStandardDeck(), rng);
  const [humanDeck, cpuDeck] = dealEntireDeckClockwise(shuffled, 2, 0);

  const mascot = getMascotDef(config.opponent);
  const human: WarPlayerState = {
    id: 'human',
    name: humanName,
    isHuman: true,
    drawDeck: humanDeck,
    reserve: [],
    spoils: [],
    roundsWon: 0,
    warsWon: 0,
  };
  const cpu: WarPlayerState = {
    id: 'cpu-1',
    name: mascot.name,
    isHuman: false,
    mascotId: config.opponent,
    drawDeck: cpuDeck,
    reserve: [],
    spoils: [],
    roundsWon: 0,
    warsWon: 0,
  };

  refillReserve(human, config.mode, rng);
  refillReserve(cpu, config.mode, rng);

  const maxRounds = config.mode === 'blitz' ? 26 : config.mode === 'tactical' ? 120 : 2500;
  const headline =
    config.mode === 'tactical'
      ? 'Choose a Soldier from your 3-Card Reserve'
      : 'Tap your Deck or Flip to Battle';

  return {
    config,
    roundNumber: 1,
    maxRounds,
    phase: 'awaiting_play',
    warDepth: 0,
    warStakesLaidCount: 0,
    warRequiredBurnCount: 0,
    pot: [],
    players: [human, cpu],
    seenPublicRanks: [],
    history: [],
    undosUsed: 0,
    seedState: advanceSeedState(rng.getState(), config.seed, 0x776172),
    headline,
    detail: `26 cards each • ${mascot.name} awaits across the leather duel mat.`,
  };
}

export function toWarCpuPublicView(state: WarState): WarCpuPublicView {
  const [human, cpu] = state.players;
  return {
    mode: state.config.mode,
    difficulty: state.config.difficulty,
    mascotId: cpu.mascotId,
    roundNumber: state.roundNumber,
    maxRounds: state.maxRounds,
    phase: state.phase,
    warDepth: state.warDepth,
    potCount: state.pot.length,
    myReserve: cpu.reserve.map((c) => ({ ...c })),
    myTotalCards: getTotalWarCards(cpu),
    opponentTotalCards: getTotalWarCards(human),
    seenPublicRanks: [...state.seenPublicRanks],
  };
}

/**
 * Honest Tactical War CPU AI:
 * - In Classic/Blitz, reserve has 1 top card -> plays it deterministically.
 * - In Tactical 3-Card Reserve:
 *   * During a high-stakes War tie (`phase === 'in_war_tie'`), plays its strongest champion to capture the 10-card pot!
 *   * On standard duels, saves Aces/Kings for Wars when holding mid-high cards (9..Q), or sacrifices lowest card if hand is weak.
 */
export function chooseWarCpuCard(view: WarCpuPublicView, rng: Prng): Card {
  if (view.myReserve.length <= 1) {
    return view.myReserve[0];
  }
  const profile = getPersonalityProfile(view.mascotId);
  const sorted = [...view.myReserve].sort((a, b) => a.rank - b.rank);
  if (view.difficulty === 'relaxed') {
    return view.myReserve[rng.nextInt(view.myReserve.length)];
  }
  const effectiveMaxRounds =
    view.maxRounds ?? (view.mode === 'blitz' ? 26 : view.mode === 'tactical' ? 120 : 2500);
  const roundsRemaining = effectiveMaxRounds - view.roundNumber;
  const isFinalOrKillshot = roundsRemaining <= 0 || view.opponentTotalCards <= 1;
  if (isFinalOrKillshot) {
    return sorted[sorted.length - 1]; // March strongest champion on final round or 1-card killshot!
  }
  if (view.phase === 'in_war_tie' || view.potCount >= 4) {
    // Master ALWAYS marches its strongest champion into every War tie!
    // Club also commits strongly, occasionally (~35%) holding back its top card for a feared Double War
    // ONLY when holding a solid backup card (>= 8) underneath a strictly higher champion (never throwing trash < 8).
    if (
      view.difficulty === 'club' &&
      sorted.length >= 2 &&
      sorted[sorted.length - 2].rank >= 8 &&
      sorted[sorted.length - 1].rank > sorted[sorted.length - 2].rank &&
      rng.next() < 0.35
    ) {
      return sorted[sorted.length - 2];
    }
    return sorted[sorted.length - 1];
  }

  if (view.difficulty === 'master') {
    const highest = sorted[sorted.length - 1];
    // Endgame buzzer / finish-off sprint: when <= 2 rounds remain before cap or rival has <= 2 cards,
    // stop holding back and slam highest card to seize decisive spoils!
    if (roundsRemaining <= 2 || view.opponentTotalCards <= 2) {
      return highest;
    }
    if (roundsRemaining <= 5 && view.myTotalCards <= view.opponentTotalCards) {
      const safeEnd = sorted.filter((c) => c.rank < 13);
      return safeEnd.length > 0 ? safeEnd[safeEnd.length - 1] : sorted[0];
    }
    // Optimal Tactical 3-Card Reserve Purification:
    // Shed the lowest reserve card on routine 2-card skirmishes so our TOP TWO champions
    // stay permanently locked in reserve for 10-card Wars and 18-card Double Wars!
    return sorted[0];
  }

  // Bug 3A: Personality habits in Tactical 3-Card Reserve at Club tier —
  // On the final 2 rounds before the round cap, stop holding Aces/Kings for a future War and march heavy artillery!
  // (1-card opponent killshot is already handled symmetrically at line 242; keep 2-card routine skirmishes strategic!)
  if (roundsRemaining <= 1) {
    return sorted[sorted.length - 1];
  }
  // Protect Aces/Kings (rank >= 13) on routine 2-card skirmishes (potCount === 0) whenever a lower reserve card exists,
  // saving champions for actual Wars/high-value spots while keeping distinct mascot flavor on non-Ace/King cards!
  const nonChampionCards = view.potCount === 0 ? sorted.filter((c) => c.rank < 13) : sorted;
  const clubPool = nonChampionCards.length > 0 ? nonChampionCards : [sorted[0]];
  const poolLow = clubPool[0];
  const poolMid = clubPool[Math.floor(clubPool.length / 2)];
  const poolHigh = clubPool[clubPool.length - 1];

  if (profile) {
    // Flashy / aggressive / impatient mascots (pip, peacock, barnaby, rocco) eagerly press their top non-A/K card!
    if (
      (profile.faceCardAttachment >= 0.75 || profile.paceScale < 0.88) &&
      rng.next() < 0.82
    ) {
      return poolHigh;
    }
    // Patient / measured mascots (aldous, vesper, clover) favor mid leads & measured scouts over slamming Queens
    if (profile.id === 'aldous' || profile.id === 'vesper' || profile.id === 'clover') {
      if (clubPool.length >= 3) {
        const r = rng.next();
        return r < 0.14 ? poolLow : r < 0.74 ? poolMid : poolHigh;
      }
      const highest = sorted[sorted.length - 1];
      if (highest.rank >= 13 && poolHigh.rank >= 7) {
        return rng.next() < 0.16 ? poolLow : poolHigh;
      }
      if (highest.rank < 10) {
        return poolLow;
      }
    }
    if (profile.gambleAppetite >= 0.85 && rng.next() < 0.45) {
      return poolMid;
    }
  }

  // Club tier fallback: natural intermediate mix of non-Ace/King leads (avoiding 2-card poolLow collapse)
  const roll = rng.next();
  if (clubPool.length === 2) {
    return roll < 0.14 ? poolLow : poolHigh;
  }
  if (roll < 0.12) {
    return poolLow;
  }
  if (roll < 0.42) {
    return poolMid;
  }
  return poolHigh;
}

export function shuffleHumanWarDeck(state: WarState): WarState {
  if (
    state.phase === 'match_over' ||
    state.phase === 'in_war_tie' ||
    state.config.mode !== 'tactical'
  ) {
    return state;
  }
  const next = structuredClone(state);
  const human = next.players[0];
  const pool = [...human.drawDeck, ...human.spoils];
  if (pool.length <= 1) return state;

  const rng = createGameRng(next.config.seed, next.seedState, 0x73687566);
  human.drawDeck = physicalShuffleDeck(pool, rng);
  human.spoils = [];

  next.seedState = advanceSeedState(next.seedState, next.config.seed, (0x73687566 ^ rng.getState()) >>> 0);
  const total = getTotalWarCards(human);
  next.headline = 'Deck Shuffled Cleanly!';
  next.detail = `${total} face-down cards mixed — tap Flip Card to duel.`;
  return next;
}

export function computeWarHint(state: WarState): { card: Card; reason: string } {
  const human = state.players[0];
  if (state.phase === 'in_war_tie' && state.warStakesLaidCount < state.warRequiredBurnCount) {
    const c =
      human.reserve[0] ??
      human.drawDeck[human.drawDeck.length - 1] ??
      human.spoils[0] ??
      state.lastDuel?.humanCard ?? { id: 'spades-14', suit: 'spades', rank: 14 };
    const nextIdx = state.warStakesLaidCount + 1;
    return {
      card: c,
      reason: `War! Tap to lay face-down burn card ${nextIdx} of ${state.warRequiredBurnCount} onto the duel mat.`,
    };
  }
  if (state.config.mode !== 'tactical' || human.reserve.length <= 1) {
    const c =
      human.reserve[0] ??
      human.drawDeck[human.drawDeck.length - 1] ??
      human.spoils[0] ??
      state.lastDuel?.humanCard ?? { id: 'spades-14', suit: 'spades', rank: 14 };
    if (human.reserve.length === 0) {
      return {
        card: c,
        reason: 'Tap Flip to conclude the battle.',
      };
    }
    const burnText = state.config.warTieBurnCount === 1 ? '1-down, 1-up' : '3-down, 1-up';
    const blitzSuffix =
      state.config.mode === 'blitz' && state.roundNumber >= 24
        ? ` (Blitz Round ${Math.min(state.roundNumber, state.maxRounds)}/${state.maxRounds} — every card counts!)`
        : '';
    return {
      card: c,
      reason: `Flip your face-down top card onto the duel mat — higher rank wins the skirmish; ties launch a ${burnText} War!${blitzSuffix}`,
    };
  }

  const sorted = [...human.reserve].sort((a, b) => a.rank - b.rank);
  if (state.phase === 'in_war_tie' || state.pot.length >= 4) {
    const best = sorted[sorted.length - 1];
    return {
      card: best,
      reason: `WAR STAKES (${state.pot.length + 2} cards): Deploy your strongest champion (${getRankShortLabel(best.rank)}${getSuitSymbol(best.suit)}) to seize the entire pot!`,
    };
  }

  // Bug 3C: On the final round or a 1-card killshot, ALWAYS recommend your highest card (never scout with a low card!)
  const opponentTotalCards = getTotalWarCards(state.players[1]);
  const isFinalRound = state.roundNumber >= state.maxRounds;
  const isKillshot = opponentTotalCards <= 1;
  if (isFinalRound || isKillshot) {
    const best = sorted[sorted.length - 1];
    const cardLabel = `${getRankShortLabel(best.rank)}${getSuitSymbol(best.suit)}`;
    return {
      card: best,
      reason: isKillshot
        ? `FINAL KNOCKOUT: ${state.players[1].name} is down to ${getMascotPronouns(state.players[1].mascotId).possessive} last card — slam your highest card (${cardLabel}) to seal the match!`
        : `FINAL ROUND: Deploy your strongest card (${cardLabel}) — nothing left to hold back for!`,
    };
  }

  const low = sorted[0];
  const top = sorted[sorted.length - 1];
  const mid = sorted[sorted.length - 2];
  if (top.rank >= 13 && mid && mid.rank >= 10) {
    return {
      card: mid,
      reason: `Lead with ${getRankShortLabel(mid.rank)}${getSuitSymbol(mid.suit)} and hold your ${getRankLabel(top.rank)} in reserve for a 10-card War tie-breaker!`,
    };
  }
  if (top.rank >= 12 && low.rank <= 6) {
    return {
      card: low,
      reason: `Scout with ${getRankShortLabel(low.rank)}${getSuitSymbol(low.suit)} to bait out a high rival card while saving your ${getRankLabel(top.rank)} for a War!`,
    };
  }
  return {
    card: top,
    reason: `Press your advantage with ${getRankShortLabel(top.rank)}${getSuitSymbol(top.suit)} to claim spoils cleanly.`,
  };
}

export interface PlayWarDuelOptions {
  /**
   * When true, ties enter `in_war_tie` with `warStakesLaidCount = 0` so each subsequent tap
   * physically lays 1 face-down burn card per side (`1 -> 2 -> 3`) before the final Champion Flip!
   * Defaults to `false` for pure-engine callers expecting single-call burn setup.
   */
  interactiveWarStakes?: boolean;
}

function cloneWarPlayer(p: WarPlayerState): WarPlayerState {
  return {
    ...p,
    drawDeck: p.drawDeck.slice(),
    reserve: p.reserve.slice(),
    spoils: p.spoils.slice(),
  };
}

function cloneWarStateFast(state: WarState): WarState {
  return {
    ...state,
    players: [cloneWarPlayer(state.players[0]), cloneWarPlayer(state.players[1])],
    pot: state.pot.map((e) => ({ ...e })),
    seenPublicRanks: state.seenPublicRanks.slice(),
    history: state.history.slice(),
  };
}

/**
 * Interactive step-by-step War laying (`1... 2... 3... FLIP!`):
 * Lays 1 face-down burn card per player onto `pot` (preserving each player's final champion card)
 * and advances `warStakesLaidCount` by 1 until `warRequiredBurnCount` is reached.
 */
export function advanceWarStakeStep(state: WarState): WarState {
  if (
    state.phase !== 'in_war_tie' ||
    state.warStakesLaidCount >= state.warRequiredBurnCount
  ) {
    return state;
  }
  const next = cloneWarStateFast(state);
  const rng = createGameRng(
    next.config.seed,
    next.seedState,
    ((0x77617262 ^ next.roundNumber ^ (next.warDepth << 4) ^ (next.warStakesLaidCount << 8)) >>> 0),
  );
  const [human, cpu] = next.players;
  const recycledIds: string[] = [];
  const hBurn = drawBurnCardsForWar(human, 1, rng, recycledIds, next.config.mode);
  const cBurn = drawBurnCardsForWar(cpu, 1, rng, recycledIds, next.config.mode);
  for (const c of hBurn) next.pot.push({ ownerId: human.id, card: c, faceUp: false });
  for (const c of cBurn) next.pot.push({ ownerId: cpu.id, card: c, faceUp: false });

  refillReserve(human, next.config.mode, rng, recycledIds);
  refillReserve(cpu, next.config.mode, rng, recycledIds);

  next.warStakesLaidCount = Math.min(next.warRequiredBurnCount, next.warStakesLaidCount + 1);
  next.recycledWonPilePlayerIds = recycledIds.length > 0 ? recycledIds : undefined;

  if (next.warStakesLaidCount < next.warRequiredBurnCount) {
    const nextCardNum = next.warStakesLaidCount + 1;
    next.headline = `WAR! Burn ${next.warStakesLaidCount} of ${next.warRequiredBurnCount} Laid`;
    next.detail = `Tap your deck to lay face-down card ${nextCardNum} of ${next.warRequiredBurnCount} (${next.pot.length} in pot).`;
  } else {
    next.headline = 'STAKES LAID — FLIP FOR WAR!';
    next.detail =
      next.config.mode === 'tactical'
        ? `Pick your War Champion from reserve to fight for all ${next.pot.length + 2} cards!`
        : `Flip your Champion card to fight for all ${next.pot.length + 2} cards!`;
  }

  next.seedState = advanceSeedState(
    next.seedState,
    next.config.seed,
    ((0x6275726e ^ rng.getState() ^ next.warStakesLaidCount) >>> 0),
  );
  return next;
}

export function playWarDuelStep(
  state: WarState,
  humanCardId?: string,
  options?: PlayWarDuelOptions,
): WarState {
  if (state.phase === 'match_over') return state;
  const interactiveStakes = Boolean(options?.interactiveWarStakes);
  if (
    state.phase === 'in_war_tie' &&
    state.warStakesLaidCount < state.warRequiredBurnCount
  ) {
    if (interactiveStakes) {
      return advanceWarStakeStep(state);
    }
    let autoState = state;
    while (
      autoState.phase === 'in_war_tie' &&
      autoState.warStakesLaidCount < autoState.warRequiredBurnCount
    ) {
      autoState = advanceWarStakeStep(autoState);
    }
    state = autoState;
  }

  const next = cloneWarStateFast(state);
  const rng = createGameRng(
    next.config.seed,
    next.seedState,
    ((0x77617273 ^ next.roundNumber ^ (next.warDepth << 4) ^ (next.history.length << 8)) >>> 0),
  );
  const bumpSeed = (salt: number) => {
    next.seedState = advanceSeedState(
      next.seedState,
      next.config.seed,
      ((salt ^ rng.getState() ^ next.roundNumber) >>> 0),
    );
  };
  const [human, cpu] = next.players;
  const recycledIds: string[] = [];
  next.recycledWonPilePlayerIds = undefined;

  refillReserve(human, next.config.mode, rng, recycledIds);
  refillReserve(cpu, next.config.mode, rng, recycledIds);

  if (human.reserve.length === 0 && cpu.reserve.length === 0 && next.pot.length > 0) {
    const humanPot = rng.shuffle(next.pot.filter((e) => e.ownerId === human.id).map((e) => e.card));
    const cpuPot = rng.shuffle(next.pot.filter((e) => e.ownerId === cpu.id).map((e) => e.card));
    human.spoils.push(...humanPot);
    cpu.spoils.push(...cpuPot);
    next.pot = [];
    next.warDepth = 0;
    next.warStakesLaidCount = 0;
    next.warRequiredBurnCount = 0;
    refillReserve(human, next.config.mode, rng, recycledIds);
    refillReserve(cpu, next.config.mode, rng, recycledIds);
  }

  if (human.reserve.length === 0 || cpu.reserve.length === 0) {
    if (next.pot.length > 0 && (human.reserve.length > 0 || cpu.reserve.length > 0)) {
      const survivor = human.reserve.length > 0 ? human : cpu;
      const wonEntries = next.pot.map((e) => ({ ...e, card: { ...e.card }, faceUp: true }));
      const potCards = rng.shuffle(next.pot.map((e) => e.card));
      collectWonPot(survivor, potCards, next.config.mode);
      next.lastRoundWinnerId = survivor.id;
      next.lastRoundPotCards = wonEntries;
      next.lastRoundWasWar = next.warDepth > 0;
      next.pot = [];
      next.warDepth = 0;
      next.warStakesLaidCount = 0;
      next.warRequiredBurnCount = 0;
    }
    next.recycledWonPilePlayerIds = recycledIds.length > 0 ? recycledIds : undefined;
    next.phase = 'match_over';
    const hTotal = getTotalWarCards(human);
    const cTotal = getTotalWarCards(cpu);
    if (hTotal === cTotal) {
      next.headline = 'Mutual Exhaustion — Fair Draw!';
      next.detail = `Final Card Count: ${human.name} ${hTotal} — ${cpu.name} ${cTotal} (Draw).`;
    } else {
      const winner = hTotal > cTotal ? human : cpu;
      next.headline = `${conjugateSubject(winner.name, 'Command', 'Commands')} the Table!`;
      next.detail = `Final Card Count: ${human.name} ${hTotal} — ${cpu.name} ${cTotal}.`;
    }
    bumpSeed(0x707265);
    return next;
  }

  // Simultaneous duel snapshot BEFORE either side removes its card so opponentTotalCards is exact!
  const cpuChoice = chooseWarCpuCard(toWarCpuPublicView(next), rng);
  const cIdx = Math.max(0, cpu.reserve.findIndex((c) => c.id === cpuChoice.id));

  let hIdx = 0;
  if (humanCardId) {
    const found = human.reserve.findIndex((c) => c.id === humanCardId);
    if (found >= 0) hIdx = found;
  }
  const humanCard = human.reserve.splice(hIdx, 1)[0];
  const cpuCard = cpu.reserve.splice(cIdx, 1)[0];

  next.pot.push(
    { ownerId: human.id, card: humanCard, faceUp: true },
    { ownerId: cpu.id, card: cpuCard, faceUp: true },
  );
  next.seenPublicRanks.push(humanCard.rank, cpuCard.rank);

  const wasWar = next.warDepth > 0;
  const seq = next.history.length + 1;

  if (humanCard.rank === cpuCard.rank) {
    // WAR! Each side stakes up to warTieBurnCount (default 3; optional Quick 1-Card War = 1) face-down soldiers!
    next.warDepth += 1;
    const burnCount = next.config.warTieBurnCount === 1 ? 1 : 3;
    let hBurn: Card[] = [];
    let cBurn: Card[] = [];

    if (!interactiveStakes) {
      hBurn = drawBurnCardsForWar(human, burnCount, rng, recycledIds, next.config.mode);
      cBurn = drawBurnCardsForWar(cpu, burnCount, rng, recycledIds, next.config.mode);
      for (const c of hBurn) next.pot.push({ ownerId: human.id, card: c, faceUp: false });
      for (const c of cBurn) next.pot.push({ ownerId: cpu.id, card: c, faceUp: false });
    }

    refillReserve(human, next.config.mode, rng, recycledIds);
    refillReserve(cpu, next.config.mode, rng, recycledIds);

    // Symmetric simultaneous 0-0 exhaustion: return each player's own staked cards instead of biasing CPU!
    if (human.reserve.length === 0 && cpu.reserve.length === 0) {
      const humanPot = rng.shuffle(next.pot.filter((e) => e.ownerId === human.id).map((e) => e.card));
      const cpuPot = rng.shuffle(next.pot.filter((e) => e.ownerId === cpu.id).map((e) => e.card));
      human.spoils.push(...humanPot);
      cpu.spoils.push(...cpuPot);
      next.pot = [];
      next.warDepth = 0;
      next.warStakesLaidCount = 0;
      next.warRequiredBurnCount = 0;
      refillReserve(human, next.config.mode, rng, recycledIds);
      refillReserve(cpu, next.config.mode, rng, recycledIds);
      next.recycledWonPilePlayerIds = recycledIds.length > 0 ? recycledIds : undefined;

      if (human.reserve.length === 0 && cpu.reserve.length === 0) {
        next.lastDuel = { humanCard, cpuCard, wasWar: true };
        next.history.push({
          seq,
          roundNumber: next.roundNumber,
          kind: 'war_tie',
          humanCard,
          cpuCard,
          potSize: humanPot.length + cpuPot.length,
          warDepth: 0,
          message: `Tied on ${getRankPluralLabel(humanCard.rank)} — simultaneous exhaustion ends in a fair draw!`,
        });
        next.phase = 'match_over';
        next.headline = 'Mutual War Exhaustion — Fair Draw!';
        next.detail = `Both armies ran dry simultaneously on ${getRankPluralLabel(humanCard.rank)}.`;
        bumpSeed(0x77617230);
        return next;
      }

      if (human.reserve.length > 0 && cpu.reserve.length > 0) {
        const hTotalAfter = getTotalWarCards(human);
        const cTotalAfter = getTotalWarCards(cpu);
        const reachedCapAfter = next.roundNumber >= next.maxRounds;
        next.lastDuel = { humanCard, cpuCard, wasWar: true };
        next.history.push({
          seq,
          roundNumber: next.roundNumber,
          kind: 'war_tie',
          humanCard,
          cpuCard,
          potSize: humanPot.length + cpuPot.length,
          warDepth: 0,
          message: `Both armies ran dry on ${getRankPluralLabel(humanCard.rank)} — each side reclaimed its own staked cards!`,
        });
        if (reachedCapAfter && hTotalAfter !== cTotalAfter) {
          const matchWinner = hTotalAfter > cTotalAfter ? human : cpu;
          const modeLabel =
        next.config.mode === 'blitz'
          ? 'Blitz 26'
          : next.config.mode === 'tactical'
            ? 'Tactical War'
            : 'Classic War';
          next.phase = 'match_over';
          next.headline = `${conjugateSubject(matchWinner.name, 'Win', 'Wins')} ${modeLabel}!`;
          next.detail = `Final Spoils: ${human.name} ${hTotalAfter} cards vs. ${cpu.name} ${cTotalAfter} cards (${next.roundNumber} rounds).`;
        } else {
          next.phase = 'awaiting_play';
          next.roundNumber += 1;
          next.headline =
            reachedCapAfter && hTotalAfter === cTotalAfter
              ? `Tied ${hTotalAfter}–${cTotalAfter} — Sudden-Death Tiebreak!`
              : 'Mutual War Exhaustion — Staked Cards Returned!';
          next.detail =
            reachedCapAfter && hTotalAfter === cTotalAfter
              ? `Each side reclaimed its staked cards — next skirmish breaks the ${hTotalAfter}–${cTotalAfter} tie!`
              : `Each army reclaimed its own cards from the ${humanPot.length + cpuPot.length}-card War pot — fight on!`;
        }
        bumpSeed(0x77617231);
        return next;
      }
    }

    // Single-side exhaustion: strictly one player ran out of cards even for a champion!
    if (human.reserve.length === 0 || cpu.reserve.length === 0) {
      const winner = human.reserve.length > 0 ? human : cpu;
      if (interactiveStakes) {
        // Complete the surviving player's War burn stakes before sweeping the immediate exhaustion win!
        const survBurns = drawBurnCardsForWar(winner, burnCount, rng, recycledIds, next.config.mode);
        for (const c of survBurns) next.pot.push({ ownerId: winner.id, card: c, faceUp: false });
        refillReserve(winner, next.config.mode, rng, recycledIds);
      }
      const wonEntries = next.pot.map((e) => ({ ...e, card: { ...e.card }, faceUp: true }));
      const potCards = rng.shuffle(next.pot.map((e) => e.card));
      collectWonPot(winner, potCards, next.config.mode);
      winner.roundsWon += 1;
      winner.warsWon += 1;
      next.lastDuel = { humanCard, cpuCard, winnerId: winner.id, wasWar: true };
      next.lastRoundWinnerId = winner.id;
      next.lastRoundPotCards = wonEntries;
      next.lastRoundWasWar = true;
      next.recycledWonPilePlayerIds = recycledIds.length > 0 ? recycledIds : undefined;
      next.history.push({
        seq,
        roundNumber: next.roundNumber,
        kind: 'exhausted_win',
        winnerId: winner.id,
        humanCard,
        cpuCard,
        potSize: potCards.length,
        warDepth: next.warDepth,
        message: `Tied on ${getRankPluralLabel(humanCard.rank)} — ${conjugateSubject(winner.name, 'win', 'wins')} the final War!`,
      });
      next.pot = [];
      next.warDepth = 0;
      next.warStakesLaidCount = 0;
      next.warRequiredBurnCount = 0;
      next.phase = 'match_over';
      next.headline = `${conjugateSubject(winner.name, 'Win', 'Wins')} the War Match!`;
      next.detail = `Captured all 52 cards in an all-in War showdown!`;
      bumpSeed(0x77617232);
      return next;
    }

    next.phase = 'in_war_tie';
    next.lastDuel = { humanCard, cpuCard, wasWar: true };
    next.recycledWonPilePlayerIds = recycledIds.length > 0 ? recycledIds : undefined;
    if (interactiveStakes) {
      const hAffordableBurns = Math.max(0, getTotalWarCards(human) - 1);
      const cAffordableBurns = Math.max(0, getTotalWarCards(cpu) - 1);
      const requiredBurn = Math.min(burnCount, Math.max(hAffordableBurns, cAffordableBurns));
      next.warStakesLaidCount = 0;
      next.warRequiredBurnCount = requiredBurn;
      const rankPlural = getRankPluralLabel(humanCard.rank);
      const msg =
        requiredBurn > 0
          ? `WAR! Tied on ${rankPlural} — lay ${requiredBurn} face-down burn card${requiredBurn === 1 ? '' : 's'} then flip for War!`
          : `WAR! Tied on ${rankPlural} — flip your final War Champion!`;
      next.headline = `WAR DECLARED ON ${getRankPluralUpperLabel(humanCard.rank)}!`;
      next.detail =
        requiredBurn > 0
          ? `War! Lay card 1 of ${requiredBurn} face down onto the duel mat.`
          : next.config.mode === 'tactical'
            ? `Pick your War Champion from reserve to fight for all ${next.pot.length + 2} cards!`
            : `FLIP FOR WAR! Reveal the decisive War Champion (${next.pot.length + 2} cards at stake)!`;
      next.history.push({
        seq,
        roundNumber: next.roundNumber,
        kind: 'war_tie',
        humanCard,
        cpuCard,
        potSize: next.pot.length,
        warDepth: next.warDepth,
        message: msg,
      });
    } else {
      const laidPairs = Math.max(hBurn.length, cBurn.length);
      next.warStakesLaidCount = laidPairs;
      next.warRequiredBurnCount = laidPairs;
      const totalBurned = hBurn.length + cBurn.length;
      const rankPlural = getRankPluralLabel(humanCard.rank);
      const msg = `WAR! Tied on ${rankPlural} — ${totalBurned} face-down soldier${totalBurned === 1 ? '' : 's'} staked (${next.pot.length} in pot)!`;
      next.headline = `WAR DECLARED ON ${getRankPluralUpperLabel(humanCard.rank)}!`;
      next.detail =
        next.config.mode === 'tactical'
          ? `Pick your War Champion from reserve to fight for all ${next.pot.length + 2} cards!`
          : `Tap Flip to reveal the decisive War Champion (${next.pot.length + 2} cards at stake)!`;
      next.history.push({
        seq,
        roundNumber: next.roundNumber,
        kind: 'war_tie',
        humanCard,
        cpuCard,
        potSize: next.pot.length,
        warDepth: next.warDepth,
        message: msg,
      });
    }
  } else {
    const humanWins = humanCard.rank > cpuCard.rank;
    const winner = humanWins ? human : cpu;
    const wonEntries = next.pot.map((e) => ({ ...e, card: { ...e.card }, faceUp: true }));
    const potCards = rng.shuffle(next.pot.map((e) => e.card));
    collectWonPot(winner, potCards, next.config.mode);
    winner.roundsWon += 1;
    if (wasWar) winner.warsWon += 1;

    next.lastDuel = { humanCard, cpuCard, winnerId: winner.id, wasWar };
    next.lastRoundWinnerId = winner.id;
    next.lastRoundPotCards = wonEntries;
    next.lastRoundWasWar = wasWar;
    const winnerPoss = isSecondPersonSubject(winner.name)
      ? 'your'
      : formatPossessive(winner.name);
    const msg = `${formatPossessive(winner.name)} ${getRankShortLabel(humanWins ? humanCard.rank : cpuCard.rank)}${getSuitSymbol(humanWins ? humanCard.suit : cpuCard.suit)} beats ${getRankShortLabel(humanWins ? cpuCard.rank : humanCard.rank)}${getSuitSymbol(humanWins ? cpuCard.suit : humanCard.suit)} — +${potCards.length} cards under ${winnerPoss} stack${wasWar ? ' (WAR!)' : ''}`;

    next.history.push({
      seq,
      roundNumber: next.roundNumber,
      kind: wasWar ? 'war_win' : 'duel_win',
      winnerId: winner.id,
      humanCard,
      cpuCard,
      potSize: potCards.length,
      warDepth: next.warDepth,
      message: msg,
    });

    next.pot = [];
    next.warDepth = 0;
    next.warStakesLaidCount = 0;
    next.warRequiredBurnCount = 0;
    refillReserve(human, next.config.mode, rng, recycledIds);
    refillReserve(cpu, next.config.mode, rng, recycledIds);
    next.recycledWonPilePlayerIds = recycledIds.length > 0 ? recycledIds : undefined;

    const hTotal = getTotalWarCards(human);
    const cTotal = getTotalWarCards(cpu);
    const reachedRoundCap = next.roundNumber >= next.maxRounds;
    const isTiedAtCap = reachedRoundCap && hTotal === cTotal && hTotal > 0 && cTotal > 0;
    if (hTotal === 0 || cTotal === 0 || (reachedRoundCap && !isTiedAtCap)) {
      next.phase = 'match_over';
      const modeLabel =
        next.config.mode === 'blitz'
          ? 'Blitz 26'
          : next.config.mode === 'tactical'
            ? 'Tactical War'
            : 'Classic War';
      if (hTotal === cTotal) {
        next.headline = `${modeLabel} — Fair Draw!`;
        next.detail = `Final Spoils: ${human.name} ${hTotal} cards vs. ${cpu.name} ${cTotal} cards (${next.roundNumber} rounds).`;
      } else {
        const matchWinner = hTotal > cTotal ? human : cpu;
        next.headline = `${conjugateSubject(matchWinner.name, 'Win', 'Wins')} ${modeLabel}!`;
        next.detail = `Final Spoils: ${human.name} ${hTotal} cards vs. ${cpu.name} ${cTotal} cards (${next.roundNumber} rounds).`;
      }
    } else if (isTiedAtCap) {
      next.roundNumber += 1;
      next.phase = 'awaiting_play';
      next.headline = `Tied ${hTotal}–${cTotal} — Sudden-Death Tiebreak!`;
      next.detail = `${msg} Next skirmish breaks the ${hTotal}–${cTotal} tie!`;
    } else {
      next.roundNumber += 1;
      next.phase = 'awaiting_play';
      const isYou = isSecondPersonSubject(winner.name);
      const capturedRoyals = wasWar
        ? potCards
            .filter((c) => c.rank >= 13)
            .slice(0, 3)
            .map((c) => `${getRankShortLabel(c.rank)}${getSuitSymbol(c.suit)}`)
        : [];
      const royalTag = capturedRoyals.length > 0 ? ` (${capturedRoyals.join(', ')})` : '';
      next.headline = wasWar
        ? `${winner.name} ${isYou ? 'Sweep' : 'Sweeps'} the ${potCards.length}-Card War${royalTag}!`
        : `${winner.name} ${isYou ? 'Take' : 'Takes'} the Skirmish`;
      next.detail = msg;
    }
  }

  bumpSeed(0x6475656c);
  return next;
}

export function assertWarCardConservation52(state: WarState): void {
  const seen = new Set<string>();
  const add = (c: Card, where: string) => {
    if (seen.has(c.id)) throw new Error(`Duplicate War card ${c.id} in ${where}`);
    seen.add(c.id);
  };
  for (const p of state.players) {
    for (const c of p.drawDeck) add(c, `${p.id}.drawDeck`);
    for (const c of p.reserve) add(c, `${p.id}.reserve`);
    for (const c of p.spoils) add(c, `${p.id}.spoils`);
  }
  for (const e of state.pot) add(e.card, 'pot');
  if (seen.size !== 52) {
    throw new Error(`War 52-card conservation violated: count=${seen.size}`);
  }
}
