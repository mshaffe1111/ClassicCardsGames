import {
  conjugateSubject,
  formatPossessive,
  getMascotDef,
  getRankLabel,
  getRankPluralLabel,
  getRankShortLabel,
  getSuitSymbol,
  isSecondPersonSubject,
} from '../../core/catalog';
import { mulberry32, type Prng } from '../../core/rng';
import type { Card, DifficultyTier, MascotId, Rank } from '../../core/types';
import { createStandardDeck } from '../go-fish/rules';
import { getPersonalityProfile } from '../personalities';

export type WarMode = 'tactical' | 'classic' | 'blitz';

export interface WarConfig {
  mode: WarMode; // 'tactical' = Tactical 3-Card Reserve; 'classic' = Classic Flip; 'blitz' = Blitz 26
  opponent: MascotId;
  difficulty: DifficultyTier;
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
  maxRounds: number; // 26 in blitz, 120 cap in classic/tactical
  phase: 'awaiting_play' | 'in_war_tie' | 'match_over';
  warDepth: number;
  pot: WarPotEntry[];
  lastDuel?: {
    humanCard: Card;
    cpuCard: Card;
    winnerId?: string;
    wasWar: boolean;
  };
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

function recycleIfNeeded(p: WarPlayerState, rng: Prng): void {
  if (p.drawDeck.length === 0 && p.spoils.length > 0) {
    const recycled = rng.shuffle(p.spoils);
    p.drawDeck.push(...recycled);
    p.spoils = [];
  }
}

function refillReserve(p: WarPlayerState, mode: WarMode, rng: Prng): void {
  const targetReserve = mode === 'tactical' ? 3 : 1;
  while (p.reserve.length < targetReserve) {
    recycleIfNeeded(p, rng);
    const next = p.drawDeck.pop();
    if (!next) break;
    p.reserve.push(next);
  }
}

function drawBurnCardsForWar(p: WarPlayerState, count: number, rng: Prng): Card[] {
  const burned: Card[] = [];
  for (let i = 0; i < count; i += 1) {
    // Must keep at least 1 card (in reserve or deck) to serve as the face-up War champion!
    const totalLeft = p.drawDeck.length + p.reserve.length + p.spoils.length;
    if (totalLeft <= 1) break;
    recycleIfNeeded(p, rng);
    if (p.drawDeck.length > 0) {
      burned.push(p.drawDeck.pop()!);
    } else if (p.reserve.length > 1) {
      burned.push(p.reserve.shift()!);
    }
  }
  return burned;
}

export function createInitialWarState(config: WarConfig, humanName = 'You'): WarState {
  const initialSeed = (config.seed ?? Date.now()) >>> 0;
  const rng = mulberry32(initialSeed);
  const shuffled = rng.shuffle(createStandardDeck());

  const mascot = getMascotDef(config.opponent);
  const human: WarPlayerState = {
    id: 'human',
    name: humanName,
    isHuman: true,
    drawDeck: shuffled.slice(0, 26),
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
    drawDeck: shuffled.slice(26, 52),
    reserve: [],
    spoils: [],
    roundsWon: 0,
    warsWon: 0,
  };

  refillReserve(human, config.mode, rng);
  refillReserve(cpu, config.mode, rng);

  const maxRounds = config.mode === 'blitz' ? 26 : 120;
  const headline =
    config.mode === 'tactical'
      ? 'Choose a Soldier from your 3-Card Reserve'
      : 'Tap your Deck or Brass Seal to Flip into Battle';

  return {
    config,
    roundNumber: 1,
    maxRounds,
    phase: 'awaiting_play',
    warDepth: 0,
    pot: [],
    players: [human, cpu],
    seenPublicRanks: [],
    history: [],
    undosUsed: 0,
    seedState: Math.floor(rng.next() * 0xffffffff) >>> 0,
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
  if (view.phase === 'in_war_tie' || view.potCount >= 4) {
    return sorted[sorted.length - 1]; // March strongest champion into War!
  }

  // Personality habits in Tactical 3-Card Reserve (varied & honest — Barnaby/Mochi eagerly lead Aces/Kings when holding one, otherwise mix scout/mid/high)
  if (profile) {
    if (
      (profile.faceCardAttachment >= 0.75 || profile.paceScale < 0.88) &&
      sorted[sorted.length - 1].rank >= 13 &&
      rng.next() < 0.75
    ) {
      return sorted[sorted.length - 1];
    }
    if (profile.id === 'aldous' || profile.id === 'vesper' || profile.id === 'clover') {
      const highest = sorted[sorted.length - 1];
      const middle = sorted[Math.floor(sorted.length / 2)];
      if (highest.rank >= 13 && middle.rank >= 7) {
        return rng.next() < 0.38 ? sorted[0] : middle;
      }
      if (highest.rank < 10) {
        return sorted[0];
      }
    }
    if (profile.gambleAppetite >= 0.85 && rng.next() < 0.42) {
      return sorted[Math.floor(sorted.length / 2)];
    }
  }

  if (view.difficulty === 'master') {
    const recentAces = view.seenPublicRanks.slice(-16).filter((r) => r === 14).length;
    const highest = sorted[sorted.length - 1];
    const middle = sorted[Math.floor(sorted.length / 2)];
    if (highest.rank === 14 && middle.rank >= 9 && recentAces < 3) {
      return rng.next() < 0.3 ? sorted[0] : middle;
    }
    if (highest.rank >= 12 && rng.next() < 0.62) {
      return highest;
    }
    return rng.next() < 0.5 ? middle : sorted[0];
  }
  // Club tier: balanced mix of mid leads, scout sacrifices, and high leads
  const roll = rng.next();
  const top = sorted[sorted.length - 1];
  const second = sorted[Math.max(0, sorted.length - 2)];
  if (roll < 0.28) {
    return sorted[0];
  }
  if (top.rank === 14 || roll < 0.64) {
    return second;
  }
  return top;
}

export function shuffleHumanWarDeck(state: WarState): WarState {
  if (state.phase === 'match_over') return state;
  const next = structuredClone(state);
  const human = next.players[0];
  const nextSeed = ((next.seedState ^ 0x9e3779b9) + 0x85ebca6b) >>> 0;
  const rng = mulberry32(nextSeed || 17);

  if (next.config.mode === 'tactical') {
    const pool = [...human.drawDeck, ...human.spoils];
    if (pool.length <= 1) return state;
    human.drawDeck = rng.shuffle(pool);
    human.spoils = [];
  } else {
    const pool = [...human.reserve, ...human.drawDeck, ...human.spoils];
    if (pool.length <= 1) return state;
    const mixed = rng.shuffle(pool);
    human.reserve = [];
    human.spoils = [];
    human.drawDeck = mixed;
    refillReserve(human, next.config.mode, rng);
  }

  next.seedState = Math.floor(rng.next() * 0xffffffff) >>> 0;
  const total = getTotalWarCards(human);
  next.headline = 'Deck Shuffled Cleanly!';
  next.detail = `${total} face-down cards mixed — tap Flip Card to duel.`;
  return next;
}

export function computeWarHint(state: WarState): { card: Card; reason: string } {
  const human = state.players[0];
  if (human.reserve.length <= 1) {
    const c =
      human.reserve[0] ??
      human.drawDeck[human.drawDeck.length - 1] ??
      human.spoils[0] ??
      state.lastDuel?.humanCard ?? { id: 'spades-14', suit: 'spades', rank: 14 };
    if (human.reserve.length === 0) {
      return {
        card: c,
        reason: 'Tap the Brass FLIP Coin to conclude the battle.',
      };
    }
    return {
      card: c,
      reason: `Flip your face-down top card (${getRankShortLabel(c.rank)}${getSuitSymbol(c.suit)}) onto the duel mat — or tap Shuffle Deck anytime to mix your face-down pile.`,
    };
  }
  const sorted = [...human.reserve].sort((a, b) => a.rank - b.rank);
  if (state.phase === 'in_war_tie') {
    const best = sorted[sorted.length - 1];
    return {
      card: best,
      reason: `WAR STAKES (${state.pot.length + 2} cards): Deploy your strongest champion (${getRankShortLabel(best.rank)}${getSuitSymbol(best.suit)}) to seize the entire pot!`,
    };
  }
  const top = sorted[sorted.length - 1];
  const mid = sorted[1];
  if (top.rank === 14 && mid && mid.rank >= 10) {
    return {
      card: mid,
      reason: `Lead with ${getRankShortLabel(mid.rank)}${getSuitSymbol(mid.suit)} and hold your Ace in reserve for a 10-card War tie-breaker!`,
    };
  }
  return {
    card: top,
    reason: `Press your advantage with ${getRankShortLabel(top.rank)}${getSuitSymbol(top.suit)} to claim spoils cleanly.`,
  };
}

export function playWarDuelStep(state: WarState, humanCardId?: string): WarState {
  if (state.phase === 'match_over') return state;
  const next = structuredClone(state);
  const rng = mulberry32(next.seedState || 1);
  const [human, cpu] = next.players;

  refillReserve(human, next.config.mode, rng);
  refillReserve(cpu, next.config.mode, rng);

  if (human.reserve.length === 0 || cpu.reserve.length === 0) {
    next.phase = 'match_over';
    const hTotal = getTotalWarCards(human);
    const cTotal = getTotalWarCards(cpu);
    const winner = hTotal >= cTotal ? human : cpu;
    next.headline = `${conjugateSubject(winner.name, 'Command', 'Commands')} the Table!`;
    next.detail = `Final Card Count: ${human.name} ${hTotal} — ${cpu.name} ${cTotal}.`;
    return next;
  }

  let hIdx = 0;
  if (humanCardId) {
    const found = human.reserve.findIndex((c) => c.id === humanCardId);
    if (found >= 0) hIdx = found;
  }
  const humanCard = human.reserve.splice(hIdx, 1)[0];

  const cpuChoice = chooseWarCpuCard(toWarCpuPublicView(next), rng);
  const cIdx = Math.max(0, cpu.reserve.findIndex((c) => c.id === cpuChoice.id));
  const cpuCard = cpu.reserve.splice(cIdx, 1)[0];

  next.pot.push(
    { ownerId: human.id, card: humanCard, faceUp: true },
    { ownerId: cpu.id, card: cpuCard, faceUp: true },
  );
  next.seenPublicRanks.push(humanCard.rank, cpuCard.rank);

  const wasWar = next.warDepth > 0;
  const seq = next.history.length + 1;

  if (humanCard.rank === cpuCard.rank) {
    // WAR! Each side places up to 3 face-down reserve soldiers into the pot!
    next.warDepth += 1;
    const hBurn = drawBurnCardsForWar(human, 3, rng);
    const cBurn = drawBurnCardsForWar(cpu, 3, rng);
    for (const c of hBurn) next.pot.push({ ownerId: human.id, card: c, faceUp: false });
    for (const c of cBurn) next.pot.push({ ownerId: cpu.id, card: c, faceUp: false });

    refillReserve(human, next.config.mode, rng);
    refillReserve(cpu, next.config.mode, rng);

    // Edge case: if a player completely ran out of cards even for a champion, resolve immediately!
    if (human.reserve.length === 0 || cpu.reserve.length === 0) {
      const winner = human.reserve.length > 0 ? human : cpu;
      const potCards = rng.shuffle(next.pot.map((e) => e.card));
      winner.spoils.push(...potCards);
      winner.roundsWon += 1;
      winner.warsWon += 1;
      next.lastDuel = { humanCard, cpuCard, winnerId: winner.id, wasWar: true };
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
      next.phase = 'match_over';
      next.headline = `${conjugateSubject(winner.name, 'Win', 'Wins')} the War Match!`;
      next.detail = `Captured all 52 cards in an all-in War showdown!`;
      next.seedState = Math.floor(rng.next() * 0xffffffff) >>> 0;
      return next;
    }

    next.phase = 'in_war_tie';
    next.lastDuel = { humanCard, cpuCard, wasWar: true };
    const msg = `WAR! Tied on ${getRankLabel(humanCard.rank)}s — ${hBurn.length + cBurn.length} face-down soldiers staked (${next.pot.length} in pot)!`;
    next.headline = `WAR DECLARED ON ${getRankLabel(humanCard.rank).toUpperCase()}S!`;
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
  } else {
    const humanWins = humanCard.rank > cpuCard.rank;
    const winner = humanWins ? human : cpu;
    const potCards = rng.shuffle(next.pot.map((e) => e.card));
    winner.spoils.push(...potCards);
    winner.roundsWon += 1;
    if (wasWar) winner.warsWon += 1;

    next.lastDuel = { humanCard, cpuCard, winnerId: winner.id, wasWar };
    const msg = `${formatPossessive(winner.name)} ${getRankShortLabel(humanWins ? humanCard.rank : cpuCard.rank)}${getSuitSymbol(humanWins ? humanCard.suit : cpuCard.suit)} beats ${getRankShortLabel(humanWins ? cpuCard.rank : humanCard.rank)}${getSuitSymbol(humanWins ? cpuCard.suit : humanCard.suit)} (+${potCards.length} cards)${wasWar ? ' — WAR VICTORY!' : ''}`;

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
    refillReserve(human, next.config.mode, rng);
    refillReserve(cpu, next.config.mode, rng);

    const hTotal = getTotalWarCards(human);
    const cTotal = getTotalWarCards(cpu);
    const reachedRoundCap = next.roundNumber >= next.maxRounds;
    const isTiedAtCap = reachedRoundCap && hTotal === cTotal && hTotal > 0 && cTotal > 0;
    if (hTotal === 0 || cTotal === 0 || (reachedRoundCap && !isTiedAtCap)) {
      next.phase = 'match_over';
      const matchWinner = hTotal > cTotal ? human : cpu;
      next.headline = `${conjugateSubject(matchWinner.name, 'Win', 'Wins')} Classic War!`;
      next.detail = `Final Spoils: ${human.name} ${hTotal} cards vs. ${cpu.name} ${cTotal} cards (${next.roundNumber} rounds).`;
    } else if (isTiedAtCap) {
      next.roundNumber += 1;
      next.phase = 'awaiting_play';
      next.headline = `Tied ${hTotal}–${cTotal} — Sudden-Death Tiebreak!`;
      next.detail = `${msg} Next skirmish breaks the ${hTotal}–${cTotal} tie!`;
    } else {
      next.roundNumber += 1;
      next.phase = 'awaiting_play';
      const isYou = isSecondPersonSubject(winner.name);
      next.headline = wasWar
        ? `${winner.name} ${isYou ? 'Sweep' : 'Sweeps'} the ${potCards.length}-Card War!`
        : `${winner.name} ${isYou ? 'Take' : 'Takes'} the Skirmish`;
      next.detail = msg;
    }
  }

  next.seedState = Math.floor(rng.next() * 0xffffffff) >>> 0;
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
