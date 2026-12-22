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
import type { Prng } from '../../core/rng';
import type {
  Card,
  DifficultyTier,
  MascotId,
  Rank,
  RivalTemperamentState,
  TellKind,
} from '../../core/types';
import {
  advanceSeedState,
  createGameRng,
  dealEntireDeckClockwise,
  physicalShuffleDeck,
} from '../cardPhysicsRng';
import { createStandardDeck } from '../go-fish/rules';
import { getMascotPronouns, getPersonalityProfile } from '../personalities';

export type OldMaidMode = 'tell_hunter' | 'classic';

export interface OldMaidConfig {
  mode: OldMaidMode;
  playerCount: 2 | 3 | 4;
  opponents: MascotId[];
  difficulty: DifficultyTier;
  targetMode: 'quick' | 'standard' | 'grand'; // 1-hand / 60 pts / 100 pts
  manualHumanPairs?: boolean;
  seed?: number;
}

export interface OldMaidPairStack {
  id: string;
  ownerId: string;
  rank: Rank;
  cards: [Card, Card];
}

export interface OldMaidPlayer {
  id: string;
  name: string;
  isHuman: boolean;
  mascotId?: MascotId;
  hand: Card[];
  score: number;
  safeWins?: number; // Number of hands survived safely (used in multi-hand Classic mode)
  pairsCount: number;
  isSafe: boolean;
  safeOrder?: number; // 1 = first safe (+15), 2 = second safe (+10)...
}

export interface OldMaidDonorTell {
  donorId: string;
  kind: TellKind;
  slotIndex: number; // Visible jittering card index in donor's fan
  isBluff: boolean;  // Never revealed during active play!
  caption: string;
}

export interface OldMaidEvent {
  seq: number;
  actorId: string;
  actorName: string;
  donorId?: string;
  kind: 'deal' | 'pick_pair' | 'pick_no_pair' | 'player_safe' | 'old_maid_caught' | 'shuffle_fan';
  card?: Card;
  message: string;
}

export interface OldMaidState {
  config: OldMaidConfig;
  handNumber: number;
  turnNumber: number;
  phase: 'playing' | 'hand_over' | 'match_over';
  activePlayerIndex: number;
  firstHandStarter?: number;
  players: OldMaidPlayer[];
  pairStacks: OldMaidPairStack[];
  safeFinishCount: number;
  oldMaidLoserId?: string;
  winnerId?: string;
  initialDealtPairsPending?: boolean;
  awaitingManualPairAfterPick?: boolean;
  donorTell?: OldMaidDonorTell;
  humanJuttedCardId?: string;
  history: OldMaidEvent[];
  undosUsed: number;
  seedState: number;
  headline: string;
  detail: string;
}

export type OldMaidAction =
  | { type: 'PICK_SLOT'; actorId: string; slotIndex: number }
  | { type: 'SHUFFLE_OWN_FAN'; actorId: string }
  | { type: 'PAIR_HUMAN_CARDS'; actorId: string; cardIdA?: string; cardIdB?: string }
  | { type: 'TOGGLE_BAIT_CARD'; actorId: string; cardId: string }
  | { type: 'START_NEXT_HAND' };

/**
 * Compile-time zero-peeking CPU view: CPU sees ONLY donor's card COUNT and public non-bluff-flagged tell,
 * NEVER which slot holds the Old Maid Queen!
 */
export interface OldMaidCpuPublicView {
  mode: OldMaidMode;
  difficulty: DifficultyTier;
  myPlayerId: string;
  myMascotId?: MascotId;
  donorId: string;
  donorHandCount: number;
  donorCanBluff: boolean;
  donorTell?: { slotIndex: number; kind: TellKind };
  humanBaitSlotIndex?: number;
}

export const OLD_MAID_CARD_ID = 'spades-12'; // Queen of Spades; clubs-12 removed to make 51 cards!
export const REMOVED_QUEEN_ID = 'clubs-12';

export function createOldMaidDeck51(): Card[] {
  return createStandardDeck().filter((c) => c.id !== REMOVED_QUEEN_ID);
}

/**
 * Returns true iff `card` is strictly unpairable under the active mode.
 * - In `'tell_hunter'`: `Q♠` (`spades-12`) is the marked unpairable Old Maid card so tells consistently track `Q♠`.
 * - In `'classic'`: ANY two of the 3 Queens (`Q♠`, `Q♥`, `Q♦`) pair cleanly, leaving whichever odd Queen remains!
 */
export function isCardUnpairableOldMaid(
  card: Card,
  mode: OldMaidMode = 'tell_hunter',
): boolean {
  return mode === 'tell_hunter' && card.id === OLD_MAID_CARD_ID;
}

/**
 * Finds all pairable card pairs currently held in a hand.
 * Defaults to `'tell_hunter'` for backward compatibility; pass `state.config.mode` internally.
 */
export function getHoldableOldMaidPairs(
  hand: readonly Card[],
  mode: OldMaidMode = 'tell_hunter',
): Array<[Card, Card]> {
  const byRank = new Map<Rank, Card[]>();
  for (const c of hand) {
    if (isCardUnpairableOldMaid(c, mode)) continue;
    const arr = byRank.get(c.rank) ?? [];
    arr.push(c);
    byRank.set(c.rank, arr);
  }
  const pairs: Array<[Card, Card]> = [];
  for (const list of byRank.values()) {
    for (let i = 0; i + 1 < list.length; i += 2) {
      pairs.push([list[i], list[i + 1]]);
    }
  }
  return pairs;
}

function purgePairsFromHand(
  player: OldMaidPlayer,
  pairStacks: OldMaidPairStack[],
  handNumber: number,
  awardLivePoints: boolean,
  mode: OldMaidMode = 'tell_hunter',
): OldMaidPairStack[] {
  const byRank = new Map<Rank, Card[]>();
  for (const c of player.hand) {
    if (isCardUnpairableOldMaid(c, mode)) continue;
    const bucket = byRank.get(c.rank) ?? [];
    bucket.push(c);
    byRank.set(c.rank, bucket);
  }

  const created: OldMaidPairStack[] = [];
  const pairedIds = new Set<string>();
  const scorePerPair = awardLivePoints && mode === 'tell_hunter' ? 5 : 0;

  for (const [rank, cards] of byRank.entries()) {
    while (cards.length >= 2) {
      const a = cards.shift()!;
      const b = cards.shift()!;
      pairedIds.add(a.id);
      pairedIds.add(b.id);
      const st: OldMaidPairStack = {
        id: `om-pair-${handNumber}-${pairStacks.length + created.length + 1}`,
        ownerId: player.id,
        rank,
        cards: [a, b],
      };
      created.push(st);
      player.pairsCount += 1;
      if (scorePerPair > 0) {
        player.score += scorePerPair;
      }
    }
  }

  if (pairedIds.size > 0) {
    player.hand = player.hand.filter((c) => !pairedIds.has(c.id));
    pairStacks.push(...created);
  }
  return created;
}

/**
 * Verbatim Bicycle/Hoyle Old Maid: active player draws from their RIGHT neighbor (counter-clockwise),
 * pairs off, and passes turn clockwise (offering their hand to their LEFT neighbor).
 */
export function getDonorIndex(players: readonly OldMaidPlayer[], activeIndex: number): number {
  const n = players.length;
  for (let offset = 1; offset < n; offset += 1) {
    const idx = ((activeIndex - offset) % n + n) % n;
    if (players[idx].hand.length > 0) return idx;
  }
  return -1;
}

function findNextActiveIndex(players: readonly OldMaidPlayer[], fromIndex: number): number {
  const n = players.length;
  for (let offset = 1; offset <= n; offset += 1) {
    const idx = (fromIndex + offset) % n;
    if (players[idx].hand.length > 0) return idx;
  }
  return -1;
}

const OLD_MAID_MASCOT_TELL_CAPTIONS: Record<MascotId, readonly string[]> = {
  mochi: [
    'Hank’s jaw tightened when your eyes hit card #{slot}.',
    'Hank wedged card #{slot} a fraction deeper into his grip.',
    'Hank went dead still the moment you eyed card #{slot}.',
  ],
  barnaby: [
    'Gus froze mid-chew right over card #{slot}.',
    'Gus awkwardly nudged card #{slot} half an inch lower.',
    'Gus whistled off-key the second you glanced at card #{slot}.',
  ],
  vesper: [
    'Cleo’s gaze flicked to card #{slot} for a split second.',
    'Cleo subtly angled card #{slot} away from your reach.',
    'Cleo blinked twice right as you studied card #{slot}.',
  ],
  pip: [
    'Glimmer’s head snapped twice toward card #{slot}.',
    'Glimmer tucked card #{slot} tighter behind its neighbors.',
    'Glimmer drummed on the edge right under card #{slot}.',
  ],
  aldous: [
    'Shelldon slowly eased card #{slot} a shade farther back.',
    'Shelldon’s chin dipped right as you eyed card #{slot}.',
    'Shelldon’s grip tightened ever so slightly on card #{slot}.',
  ],
  bramwell: [
    'Hector tapped the felt once right below card #{slot}.',
    'Hector paused a beat longer over card #{slot}.',
    'Hector’s eyes lingered a fraction too long on card #{slot}.',
  ],
  rocco: [
    'Rocco grinned way too wide when you looked at card #{slot}.',
    'Rocco wiggled card #{slot} like bait on a wire.',
    'Rocco bounced impatiently right behind card #{slot}.',
  ],
  clover: [
    'Sunny’s ears shot straight up over card #{slot}!',
    'Sunny tried way too hard not to stare at card #{slot}.',
    'Sunny’s tail stopped thumping the second you eyed card #{slot}.',
  ],
  peacock: [
    'Beau angled card #{slot} offstage with sudden poise.',
    'Beau cleared his throat the instant you eyed card #{slot}.',
    'Beau adjusted card #{slot} a hair lower than the rest.',
  ],
  chameleon: [
    'Camille’s left eye locked dead onto card #{slot}.',
    'Camille went statue-still right as you neared card #{slot}.',
    'Camille shifted subtly around card #{slot} without blinking.',
  ],
};

function buildOldMaidTellCaption(
  mascotId: MascotId,
  slotIndex: number,
  rng: Prng,
): string {
  const pool = OLD_MAID_MASCOT_TELL_CAPTIONS[mascotId];
  const tpl =
    pool && pool.length > 0
      ? pool[rng.nextInt(pool.length)]
      : 'Subtle tell spotted on card #{slot}.';
  return tpl.replace(/\{slot\}/g, String(slotIndex + 1));
}

function refreshDonorTell(state: OldMaidState, rng: Prng): void {
  state.donorTell = undefined;
  if (state.phase !== 'playing' || state.config.mode !== 'tell_hunter') return;
  const donorIdx = getDonorIndex(state.players, state.activePlayerIndex);
  if (donorIdx < 0) return;
  const donor = state.players[donorIdx];
  if (donor.isHuman || donor.hand.length < 2 || !donor.mascotId) return;

  const maidSlot = donor.hand.findIndex((c) => c.id === OLD_MAID_CARD_ID);
  if (maidSlot < 0) return;

  const mascot = getMascotDef(donor.mascotId);
  const donorProfile = getPersonalityProfile(donor.mascotId);
  // Tell-Hunter mode delivers reliable, fair mind-games: expressive rivals leak tells ~84–94%,
  // stoic/savvy sharks ~72–82%, with elevated Final Showdown nerve tension at <=3 cards (90–96%)
  // while keeping fair bluffChance intact so Tell-Hunter matches reliably showcase tell/bluff reads.
  const savvy = Math.max(0, Math.min(1, donorProfile?.bluffSavvy ?? 0.4));
  const baseTellProb = Math.max(0.72, Math.min(0.94, 0.94 - savvy * 0.22));
  const tellEmitProb =
    donor.hand.length <= 3 ? Math.min(0.96, baseTellProb + 0.14) : baseTellProb;
  if (rng.next() >= tellEmitProb) return;

  let bluffChance = 0;
  if (state.config.difficulty === 'master') {
    bluffChance = mascot.canBluffAtMaster ? 0.35 : 0.15;
  } else if (state.config.difficulty === 'club') {
    bluffChance = mascot.canBluffAtMaster || savvy >= 0.5 ? 0.18 : 0.12;
  }
  const isBluff = bluffChance > 0 && rng.next() < bluffChance;
  let slotIndex = maidSlot;
  if (isBluff) {
    const otherSlots = donor.hand.map((_, i) => i).filter((i) => i !== maidSlot);
    slotIndex = otherSlots[rng.nextInt(otherSlots.length)];
  }

  state.donorTell = {
    donorId: donor.id,
    kind: mascot.primaryTell,
    slotIndex,
    isBluff,
    caption: buildOldMaidTellCaption(donor.mascotId, slotIndex, rng),
  };
}

function checkSafetyAndHandEnd(
  state: OldMaidState,
  priorityOrderIds?: readonly string[],
): boolean {
  const isClassic = state.config.mode === 'classic';

  const orderedPlayers: OldMaidPlayer[] = [];
  const seenIds = new Set<string>();
  if (priorityOrderIds) {
    for (const id of priorityOrderIds) {
      const pl = state.players.find((x) => x.id === id);
      if (pl && !seenIds.has(pl.id)) {
        seenIds.add(pl.id);
        orderedPlayers.push(pl);
      }
    }
  }
  for (const pl of state.players) {
    if (!seenIds.has(pl.id)) {
      seenIds.add(pl.id);
      orderedPlayers.push(pl);
    }
  }

  for (const p of orderedPlayers) {
    if (!p.isSafe && p.hand.length === 0) {
      p.isSafe = true;
      state.safeFinishCount += 1;
      p.safeOrder = state.safeFinishCount;
      const bonus = isClassic
        ? 0
        : state.safeFinishCount === 1
          ? 15
          : state.safeFinishCount === 2
            ? 10
            : 5;
      if (bonus > 0) {
        p.score += bonus;
      }
      state.history.push({
        seq: state.history.length + 1,
        actorId: p.id,
        actorName: p.name,
        kind: 'player_safe',
        message:
          bonus > 0
            ? `${conjugateSubject(p.name, 'pair', 'pairs')} out safely (+${bonus} pts)!`
            : `${conjugateSubject(p.name, 'pair', 'pairs')} out safely!`,
      });
    }
  }

  const remaining = state.players.filter((p) => p.hand.length > 0);
  if (remaining.length <= 1) {
    const loser = remaining[0];
    if (loser) {
      // Defensively clear any unlaid pairs remaining in loser's hand so only the lone Old Maid Queen remains!
      if (getHoldableOldMaidPairs(loser.hand, state.config.mode).length > 0) {
        purgePairsFromHand(loser, state.pairStacks, state.handNumber, false, state.config.mode);
      }
      state.oldMaidLoserId = loser.id;
      if (!isClassic) {
        loser.score = Math.max(0, loser.score - 10);
      }
      const loneQueen = loser.hand.find((c) => c.rank === 12) ?? loser.hand[0];
      const loneBadge = loneQueen
        ? `${getRankShortLabel(loneQueen.rank)}${getSuitSymbol(loneQueen.suit)}`
        : 'Q♠';
      state.history.push({
        seq: state.history.length + 1,
        actorId: loser.id,
        actorName: loser.name,
        kind: 'old_maid_caught',
        card: loneQueen,
        message: `${conjugateSubject(loser.name, 'are', 'is')} left holding the Old Maid (${loneBadge})!`,
      });
    }

    const loneCard = loser ? loser.hand.find((c) => c.rank === 12) ?? loser.hand[0] : undefined;
    const loneBadge = loneCard
      ? `${getRankShortLabel(loneCard.rank)}${getSuitSymbol(loneCard.suit)}`
      : 'Q♠';

    if (isClassic) {
      for (const p of state.players) {
        if (p.id !== loser?.id) {
          p.safeWins = (p.safeWins ?? 0) + 1;
          if (state.config.targetMode !== 'quick') {
            p.score = p.safeWins;
          }
        }
      }

      const nonLosers = state.players
        .filter((p) => p.id !== loser?.id)
        .sort((a, b) => (a.safeOrder ?? 99) - (b.safeOrder ?? 99));

      if (state.config.targetMode === 'quick') {
        const winner = nonLosers[0] ?? state.players[0];
        state.phase = 'match_over';
        state.winnerId = winner.id;
        state.headline = `${loser ? loser.name : 'Table'} Caught as the Old Maid!`;
        state.detail = loser
          ? `${loser.name} got stuck with the lone ${loneBadge}. Everyone else escaped safely!`
          : 'All pairs cleared!';
      } else {
        const targetSafeHands = state.config.targetMode === 'standard' ? 3 : 5;
        const bestScore = Math.max(...state.players.map((p) => p.score));
        const tiedAtTop = state.players.filter((p) => p.score === bestScore).length > 1;
        const reachedTarget = bestScore >= targetSafeHands;
        const isMatchOver = reachedTarget && !tiedAtTop;
        state.phase = isMatchOver ? 'match_over' : 'hand_over';
        const leader = [...state.players].sort(
          (a, b) =>
            b.score - a.score ||
            Number(a.id === loser?.id) - Number(b.id === loser?.id) ||
            (a.safeOrder ?? 99) - (b.safeOrder ?? 99),
        )[0];
        state.winnerId = isMatchOver ? leader.id : undefined;
        const isYouLead = isSecondPersonSubject(leader.name);
        state.headline = isMatchOver
          ? `${leader.name} ${isYouLead ? 'Win' : 'Wins'} Old Maid (${leader.score} Safe Hands)!`
          : reachedTarget && tiedAtTop
            ? `Tied at ${bestScore} Safe Hands — Sudden-Death Tiebreak Hand!`
            : `${loser ? loser.name : 'Table'} Caught as the Old Maid!`;
        state.detail = loser
          ? `${loser.name} got stuck with the lone ${loneBadge}. ${
              reachedTarget && tiedAtTop
                ? `Top standings tied at ${bestScore} safe hands — deal tiebreak hand!`
                : `${leader.name} ${isYouLead ? 'lead' : 'leads'} with ${leader.score} safe ${leader.score === 1 ? 'hand' : 'hands'}.`
            }`
          : 'All pairs cleared!';
      }
    } else {
      // Tell Hunter scoring mode
      if (state.config.targetMode === 'quick') {
        // In a 1-hand Quick game, the Old Maid loser can NEVER be declared the winner!
        const nonLosers = state.players
          .filter((p) => p.id !== loser?.id)
          .sort(
            (a, b) => b.score - a.score || (a.safeOrder ?? 99) - (b.safeOrder ?? 99),
          );
        const winner = nonLosers[0] ?? state.players[0];
        const isYouWin = isSecondPersonSubject(winner.name);
        state.phase = 'match_over';
        state.winnerId = winner.id;
        state.headline = `${winner.name} ${isYouWin ? 'Win' : 'Wins'} Old Maid (${winner.score} pts)!`;
        state.detail = loser
          ? `${loser.name} got stuck with the lone ${loneBadge}. ${winner.name} ${isYouWin ? 'escape' : 'escapes'} safely at ${winner.score} pts!`
          : 'All pairs cleared!';
      } else {
        const target = state.config.targetMode === 'standard' ? 60 : 100;
        const bestScore = Math.max(...state.players.map((p) => p.score));
        const tiedAtTop = state.players.filter((p) => p.score === bestScore).length > 1;
        const reachedTarget = bestScore >= target;
        const isMatchOver = reachedTarget && !tiedAtTop;
        state.phase = isMatchOver ? 'match_over' : 'hand_over';
        const leader = [...state.players].sort(
          (a, b) =>
            b.score - a.score ||
            Number(a.id === loser?.id) - Number(b.id === loser?.id) ||
            (a.safeOrder ?? 99) - (b.safeOrder ?? 99),
        )[0];
        state.winnerId = isMatchOver ? leader.id : undefined;
        const isYouLead = isSecondPersonSubject(leader.name);
        const isYouLoser = Boolean(loser && isSecondPersonSubject(loser.name));
        state.headline = isMatchOver
          ? `${leader.name} ${isYouLead ? 'Win' : 'Wins'} Old Maid (${leader.score} pts)!`
          : reachedTarget && tiedAtTop
            ? `Tied at ${bestScore} pts — Sudden-Death Tiebreak Hand!`
            : isYouLoser
              ? `You Were Caught with ${loneBadge}!`
              : `${loser ? loser.name : 'Table'} Caught with ${loneBadge}!`;
        state.detail = loser
          ? `${loser.name} got stuck with the lone ${loneBadge}. ${
              reachedTarget && tiedAtTop
                ? `Top score tied at ${bestScore} pts — deal tiebreak hand!`
                : `${leader.name} ${isYouLead ? 'lead' : 'leads'} with ${leader.score} pts.`
            }`
          : 'All pairs cleared!';
      }
    }

    state.donorTell = undefined;
    state.awaitingManualPairAfterPick = false;
    state.initialDealtPairsPending = false;
    return true;
  }
  return false;
}

function dealOldMaidHand(
  config: OldMaidConfig,
  existingPlayers: OldMaidPlayer[] | null,
  handNumber: number,
  humanName: string,
  existingFirstHandStarter?: number,
): OldMaidState {
  const rng = createGameRng(config.seed, handNumber, 0x01d3a1d);
  const deck = physicalShuffleDeck(createOldMaidDeck51(), rng);

  const players: OldMaidPlayer[] = existingPlayers
    ? existingPlayers.map((p) => ({
        ...p,
        hand: [],
        pairsCount: 0,
        isSafe: false,
        safeOrder: undefined,
      }))
    : [
        {
          id: 'human',
          name: humanName,
          isHuman: true,
          hand: [],
          score: 0,
          safeWins: 0,
          pairsCount: 0,
          isSafe: false,
        },
        ...config.opponents.slice(0, config.playerCount - 1).map((mId, idx) => ({
          id: `cpu-${idx + 1}`,
          name: getMascotDef(mId).name,
          isHuman: false,
          mascotId: mId,
          hand: [],
          score: 0,
          safeWins: 0,
          pairsCount: 0,
          isSafe: false,
        })),
      ];

  const firstHandStarter =
    existingFirstHandStarter !== undefined
      ? ((existingFirstHandStarter % players.length) + players.length) % players.length
      : rng.nextInt(players.length);
  const dealStarter = (firstHandStarter + handNumber - 1) % players.length;
  const dealtHands = dealEntireDeckClockwise(deck, players.length, dealStarter);
  for (let i = 0; i < players.length; i += 1) {
    players[i].hand = dealtHands[i];
  }

  const pairStacks: OldMaidPairStack[] = [];
  for (const p of players) {
    if (!(p.isHuman && config.manualHumanPairs)) {
      purgePairsFromHand(p, pairStacks, handNumber, false, config.mode);
    }
    p.hand = rng.shuffle(p.hand);
  }

  const human = players.find((p) => p.isHuman);
  const initialDealtPairsPending = Boolean(
    config.manualHumanPairs &&
      human &&
      getHoldableOldMaidPairs(human.hand, config.mode).length > 0,
  );

  // [Q32 MATHEMATICAL PARITY FIX] In 2-player Old Maid (51 cards: 26 dealt to `dealStarter`, 25 to the other seat),
  // parity invariant `I = ((S + D - 1) / 2 + (S > D ? 1 : 0)) mod 2` is conserved by every legal draw!
  // If the 26-card (even) seat draws first, `I === 0` forever and 0% of 2P hands can ever reach the iconic
  // 50/50 Final-2 showdown (`donor=2, drawer=1`, North Star Plate 06) — every hand ends on a forced 1-card draw.
  // Having the 25-card (odd) seat draw first sets `I === 1`, guaranteeing 100% of 2P hands culminate in the
  // real 50/50 Final-2 showdown while still alternating first player fairly every hand!
  let starter = players.length === 2 ? (dealStarter + 1) % 2 : dealStarter;
  if (players[starter].hand.length === 0) {
    starter = findNextActiveIndex(players, starter);
  }

  const queenNote =
    config.mode === 'classic' ? 'Dodge the lone odd Queen!' : 'Dodge the lone Q♠!';
  const state: OldMaidState = {
    config,
    handNumber,
    turnNumber: 1,
    phase: 'playing',
    activePlayerIndex: Math.max(0, starter),
    firstHandStarter,
    players,
    pairStacks,
    safeFinishCount: 0,
    initialDealtPairsPending,
    awaitingManualPairAfterPick: false,
    history: [
      {
        seq: 1,
        actorId: players[Math.max(0, starter)].id,
        actorName: players[Math.max(0, starter)].name,
        kind: 'deal',
        message: initialDealtPairsPending
          ? `Hand ${handNumber}: Rivals cleared opening pairs (${pairStacks.length} pairs on table). Clear your dealt pairs first!`
          : `Hand ${handNumber}: Initial pairs discarded (${pairStacks.length} pairs on table). ${queenNote}`,
      },
    ],
    undosUsed: 0,
    seedState: 1,
    headline: initialDealtPairsPending
      ? 'Lay Down Your Opening Pairs'
      : 'Pluck a Blind Card from Neighbor’s Fan',
    detail: initialDealtPairsPending
      ? 'Tap Lay Pairs to clear your dealt pairs first!'
      : config.mode === 'classic'
        ? `Initial pairs cleared (${pairStacks.length} pairs). Draw blind and dodge the lone odd Queen!`
        : `Initial pairs cleared (${pairStacks.length} pairs). Watch rival tells to dodge the lone Queen of Spades!`,
  };

  if (!initialDealtPairsPending) {
    checkSafetyAndHandEnd(state);
  }
  if (state.phase === 'playing') {
    refreshDonorTell(state, rng);
    if (!initialDealtPairsPending) {
      const actor = state.players[state.activePlayerIndex];
      const donor = state.players[getDonorIndex(state.players, state.activePlayerIndex)];
      if (donor) {
        const donorLastCard = donor.hand.length === 1;
        state.headline = actor.isHuman
          ? donorLastCard
            ? `Pluck ${formatPossessive(donor.name)} Last Card`
            : `Pick a Card from ${formatPossessive(donor.name)} Fan`
          : donorLastCard
            ? `${conjugateSubject(actor.name, 'Eye', 'Eyes')} ${formatPossessive(donor.name)} Last Card`
            : `${conjugateSubject(actor.name, 'Eye', 'Eyes')} ${formatPossessive(donor.name)} Fan`;
      }
    }
  }
  state.seedState = advanceSeedState(rng.getState(), config.seed, 0x01d3a1d ^ handNumber);
  return state;
}

export function createInitialOldMaidState(
  config: OldMaidConfig,
  humanName = 'You',
): OldMaidState {
  return dealOldMaidHand(config, null, 1, humanName);
}

export function toOldMaidCpuPublicView(state: OldMaidState): OldMaidCpuPublicView {
  const actor = state.players[state.activePlayerIndex];
  const donorIdx = getDonorIndex(state.players, state.activePlayerIndex);
  const donor = state.players[donorIdx];
  const isClassic = state.config.mode === 'classic';
  const donorMascot = donor?.mascotId ? getMascotDef(donor.mascotId) : undefined;
  const baitIdx =
    !isClassic && donor?.isHuman && state.humanJuttedCardId
      ? donor.hand.findIndex((c) => c.id === state.humanJuttedCardId)
      : -1;
  return {
    mode: state.config.mode,
    difficulty: state.config.difficulty,
    myPlayerId: actor.id,
    myMascotId: actor.mascotId,
    donorId: donor.id,
    donorHandCount: donor.hand.length,
    donorCanBluff:
      !isClassic && Boolean(donorMascot?.canBluffAtMaster && state.config.difficulty === 'master'),
    donorTell:
      !isClassic && state.donorTell && state.donorTell.donorId === donor.id
        ? { slotIndex: state.donorTell.slotIndex, kind: state.donorTell.kind }
        : undefined,
    humanBaitSlotIndex: !isClassic && baitIdx >= 0 ? baitIdx : undefined,
  };
}

function pickSlotByPersonalityHabit(
  slots: readonly number[],
  totalCount: number,
  habit: 'center' | 'edges' | 'tell_strict' | 'contrarian' | undefined,
  rng: Prng,
): number {
  if (slots.length === 0) return 0;
  if (!habit || habit === 'tell_strict' || slots.length === 1 || rng.next() >= 0.68) {
    return slots[rng.nextInt(slots.length)];
  }
  if (habit === 'edges') {
    const edges = slots.filter((s) => s === 0 || s === totalCount - 1);
    if (edges.length > 0) return edges[rng.nextInt(edges.length)];
  }
  if (habit === 'center') {
    const mid = (totalCount - 1) / 2;
    let minDist = Infinity;
    let bestSlots: number[] = [];
    for (const s of slots) {
      const d = Math.abs(s - mid);
      if (d < minDist - 1e-9) {
        minDist = d;
        bestSlots = [s];
      } else if (Math.abs(d - minDist) <= 1e-9) {
        bestSlots.push(s);
      }
    }
    return bestSlots[rng.nextInt(bestSlots.length)];
  }
  return slots[rng.nextInt(slots.length)];
}

export function chooseOldMaidCpuSlot(
  view: OldMaidCpuPublicView,
  rng: Prng,
  temperament: RivalTemperamentState = 'calm',
): number {
  if (view.donorHandCount <= 1) return 0;
  const profile = getPersonalityProfile(view.myMascotId);
  const allSlots = Array.from({ length: view.donorHandCount }, (_, i) => i);
  const tempSavvyShift = temperament === 'tilted' ? -0.18 : temperament === 'ice_cold' ? 0.15 : 0;

  // Smoothly scaled mind-game response when human juts a bait card in Tell Hunter (zero dead zone!)
  if (
    view.mode === 'tell_hunter' &&
    view.humanBaitSlotIndex !== undefined &&
    view.humanBaitSlotIndex >= 0 &&
    view.humanBaitSlotIndex < view.donorHandCount
  ) {
    const savvy = Math.max(0, Math.min(1, (profile?.bluffSavvy ?? 0.35) + tempSavvyShift));
    const isContrarian = profile?.oldMaidPickHabit === 'contrarian';
    const effectiveSavvy = Math.max(
      0.05,
      Math.min(0.95, isContrarian ? Math.max(savvy, 0.8 + tempSavvyShift) : savvy),
    );
    const callBluffProb = Math.max(0.05, Math.min(0.75, 0.04 + effectiveSavvy * 0.76));
    const flinchAwayProb = Math.max(0.08, Math.min(0.88, 0.88 - effectiveSavvy * 0.82));
    const roll = rng.next();
    if (roll < callBluffProb) {
      return view.humanBaitSlotIndex;
    }
    if (roll < callBluffProb + flinchAwayProb) {
      const nonBait = allSlots.filter((s) => s !== view.humanBaitSlotIndex);
      if (nonBait.length > 0) {
        return pickSlotByPersonalityHabit(
          nonBait,
          view.donorHandCount,
          profile?.oldMaidPickHabit,
          rng,
        );
      }
    }
  }

  // Realistic capped tell-dodge accuracy (eliminates 100% CPU-to-CPU freeze!)
  if (view.mode === 'tell_hunter' && view.donorTell && view.difficulty !== 'relaxed') {
    const isContrarian = profile?.oldMaidPickHabit === 'contrarian';
    const isTellStrict = profile?.oldMaidPickHabit === 'tell_strict';

    if (view.difficulty === 'master' && view.donorCanBluff) {
      const callDecoyProb = isContrarian ? 0.28 : 0.16;
      if (rng.next() < callDecoyProb) {
        return view.donorTell.slotIndex;
      }
    }

    const baseDodgeProb = view.difficulty === 'master' ? 0.78 : 0.62;
    const habitDelta = isTellStrict ? 0.05 : isContrarian ? -0.06 : 0;
    const dodgeProb = Math.max(0.45, Math.min(0.85, baseDodgeProb + habitDelta));

    if (rng.next() < dodgeProb) {
      const safeSlots = allSlots.filter((i) => i !== view.donorTell!.slotIndex);
      if (safeSlots.length > 0) {
        return pickSlotByPersonalityHabit(
          safeSlots,
          view.donorHandCount,
          profile?.oldMaidPickHabit,
          rng,
        );
      }
    }
  }

  return pickSlotByPersonalityHabit(
    allSlots,
    view.donorHandCount,
    profile?.oldMaidPickHabit,
    rng,
  );
}

export function computeOldMaidHint(state: OldMaidState): { slotIndex: number; reason: string } {
  const actor = state.players[state.activePlayerIndex];
  const human = state.players.find((p) => p.isHuman);
  if (
    state.config.manualHumanPairs &&
    human &&
    (state.initialDealtPairsPending || actor?.isHuman) &&
    getHoldableOldMaidPairs(human.hand, state.config.mode).length > 0
  ) {
    return {
      slotIndex: 0,
      reason: 'Tap Lay Pairs to set down your matching pair before drawing!',
    };
  }
  const donorIdx = getDonorIndex(state.players, state.activePlayerIndex);
  const donor = state.players[donorIdx];
  if (!donor || donor.hand.length <= 1) {
    return {
      slotIndex: 0,
      reason: `Only 1 card left in ${formatPossessive(donor?.name ?? 'rival')} hand — pluck it!`,
    };
  }
  if (state.config.mode === 'tell_hunter' && state.donorTell && state.donorTell.donorId === donor.id) {
    const avoid = state.donorTell.slotIndex;
    const recommended = (avoid + 1) % donor.hand.length;
    const mascot = donor.mascotId ? getMascotDef(donor.mascotId) : undefined;
    const profile = donor.mascotId ? getPersonalityProfile(donor.mascotId) : undefined;
    const canBluffHere =
      (state.config.difficulty === 'master' && Boolean(mascot?.canBluffAtMaster)) ||
      (state.config.difficulty === 'club' && Boolean(mascot?.canBluffAtMaster || (profile?.bluffSavvy ?? 0) >= 0.5));
    const bluffNote = canBluffHere
      ? ` (Watch out: ${donor.name} can fake a tell at ${state.config.difficulty === 'master' ? 'Master' : 'Club'} stakes!)`
      : '';
    return {
      slotIndex: recommended,
      reason: `${state.donorTell.caption} Pluck card #${recommended + 1} to dodge the suspected Old Maid!${bluffNote}`,
    };
  }
  if (donor.hand.length === 2) {
    return {
      slotIndex: 0,
      reason: `Final 50/50 standoff against ${donor.name} — no tell spotted; trust your gut and pluck a card!`,
    };
  }
  const mid = Math.floor(donor.hand.length / 2);
  return {
    slotIndex: mid,
    reason: `No tell observed on ${formatPossessive(donor.name)} fan — pluck card #${mid + 1} cleanly.`,
  };
}

export function applyOldMaidAction(state: OldMaidState, action: OldMaidAction): OldMaidState {
  const next = structuredClone(state);
  const rng = createGameRng(
    next.config.seed,
    next.seedState,
    ((0x6f6d61 ^ next.handNumber ^ (next.turnNumber << 4) ^ (next.history.length << 8)) >>> 0),
  );
  const bumpSeed = (salt: number) => {
    next.seedState = advanceSeedState(
      next.seedState,
      next.config.seed,
      ((salt ^ rng.getState() ^ next.turnNumber) >>> 0),
    );
  };

  if (action.type === 'START_NEXT_HAND') {
    if (next.phase !== 'hand_over') return next;
    return dealOldMaidHand(
      next.config,
      next.players,
      next.handNumber + 1,
      next.players[0].name,
      next.firstHandStarter,
    );
  }

  if (action.type === 'SHUFFLE_OWN_FAN') {
    if (next.phase !== 'playing') return next;
    const p = next.players.find((pl) => pl.id === action.actorId);
    if (!p || p.hand.length <= 1) {
      bumpSeed(0x73687530);
      return next;
    }
    p.hand = rng.shuffle(p.hand);
    const prevEvent = next.history[next.history.length - 1];
    const pPoss = getMascotPronouns(p.mascotId).possessive;
    if (!(prevEvent && prevEvent.kind === 'shuffle_fan' && prevEvent.actorId === p.id)) {
      next.history.push({
        seq: next.history.length + 1,
        actorId: p.id,
        actorName: p.name,
        kind: 'shuffle_fan',
        message: `${conjugateSubject(p.name, 'shuffle your', `shuffles ${pPoss}`)} held card fan.`,
      });
    }
    next.detail = `${conjugateSubject(p.name, 'shuffled your', `shuffled ${pPoss}`)} card fan positions.`;
    const donorIdx = getDonorIndex(next.players, next.activePlayerIndex);
    const donor = donorIdx >= 0 ? next.players[donorIdx] : undefined;
    if (next.phase === 'playing' && donor && action.actorId === donor.id) {
      refreshDonorTell(next, rng);
    }
    bumpSeed(0x73687531);
    return next;
  }

  if (action.type === 'TOGGLE_BAIT_CARD') {
    if (next.config.mode === 'classic') {
      bumpSeed(0x62616930);
      return next;
    }
    const p = next.players.find((pl) => pl.id === action.actorId);
    if (!p || !p.isHuman || !p.hand.some((c) => c.id === action.cardId)) {
      bumpSeed(0x62616931);
      return next;
    }
    next.humanJuttedCardId =
      next.humanJuttedCardId === action.cardId ? undefined : action.cardId;
    next.detail = next.humanJuttedCardId
      ? 'Card pushed forward as bait — rivals will eye it when drawing from you!'
      : 'Card pulled back flush into your fan.';
    bumpSeed(0x62616932);
    return next;
  }

  if (action.type === 'PAIR_HUMAN_CARDS') {
    if (next.phase !== 'playing') return next;
    const p = next.players.find((pl) => pl.id === action.actorId);
    if (!p) return next;

    const mode = next.config.mode;
    const wasInitialPending = Boolean(next.initialDealtPairsPending);
    const wasAfterPick = Boolean(next.awaitingManualPairAfterPick);
    const awardLivePoints = mode === 'tell_hunter' && !wasInitialPending;

    let createdPairs: OldMaidPairStack[] = [];
    if (action.cardIdA && action.cardIdB && action.cardIdA !== action.cardIdB) {
      const cA = p.hand.find((c) => c.id === action.cardIdA);
      const cB = p.hand.find((c) => c.id === action.cardIdB);
      if (
        cA &&
        cB &&
        cA.rank === cB.rank &&
        !isCardUnpairableOldMaid(cA, mode) &&
        !isCardUnpairableOldMaid(cB, mode)
      ) {
        p.hand = p.hand.filter((c) => c.id !== cA.id && c.id !== cB.id);
        const st: OldMaidPairStack = {
          id: `om-pair-${next.handNumber}-${next.pairStacks.length + 1}`,
          ownerId: p.id,
          rank: cA.rank,
          cards: [cA, cB],
        };
        next.pairStacks.push(st);
        createdPairs = [st];
        p.pairsCount += 1;
        if (awardLivePoints) {
          p.score += 5;
        }
      }
    } else {
      createdPairs = purgePairsFromHand(p, next.pairStacks, next.handNumber, awardLivePoints, mode);
    }

    if (createdPairs.length === 0) {
      bumpSeed(0x70616930);
      return next;
    }
    if (next.humanJuttedCardId && !p.hand.some((c) => c.id === next.humanJuttedCardId)) {
      next.humanJuttedCardId = undefined;
    }

    const remainingPairs = getHoldableOldMaidPairs(p.hand, mode).length;
    if (remainingPairs === 0) {
      next.initialDealtPairsPending = false;
      next.awaitingManualPairAfterPick = false;
    }

    const pr = createdPairs[0];
    const ptsSuffix = awardLivePoints ? ` (+${createdPairs.length * 5} pts)` : '';
    next.headline =
      createdPairs.length > 1
        ? `${conjugateSubject(p.name, 'Lay Down', 'Lays Down')} ${createdPairs.length} Pairs!`
        : `${conjugateSubject(p.name, 'Pair', 'Pairs')} ${getRankPluralLabel(pr.rank)}!`;
    next.detail = `${conjugateSubject(p.name, 'set', 'sets')} ${createdPairs.length} matching pair${createdPairs.length === 1 ? '' : 's'} onto the felt${ptsSuffix}.`;
    next.history.push({
      seq: next.history.length + 1,
      actorId: p.id,
      actorName: p.name,
      kind: 'pick_pair',
      card: pr.cards[0],
      message: next.detail,
    });

    const ended = next.initialDealtPairsPending ? false : checkSafetyAndHandEnd(next, [p.id]);
    if (!ended && next.phase === 'playing') {
      if (wasAfterPick && !next.awaitingManualPairAfterPick) {
        const nextIdx = findNextActiveIndex(next.players, next.activePlayerIndex);
        next.activePlayerIndex = Math.max(0, nextIdx);
        next.turnNumber += 1;
      } else if (next.players[next.activePlayerIndex]?.hand.length === 0) {
        const nextIdx = findNextActiveIndex(next.players, next.activePlayerIndex);
        next.activePlayerIndex = Math.max(0, nextIdx);
      }
      refreshDonorTell(next, rng);
    }
    bumpSeed(0x70616931);
    return next;
  }

  if (action.type === 'PICK_SLOT') {
    if (next.phase !== 'playing') return next;
    if (next.initialDealtPairsPending) {
      next.detail = 'Lay down your opening dealt pairs before drawing!';
      bumpSeed(0x7069632f);
      return next;
    }
    const actor = next.players[next.activePlayerIndex];
    if (!actor || actor.id !== action.actorId) return next;

    const mode = next.config.mode;
    // Block plucking while human still holds unlaid pairs!
    if (actor.isHuman && getHoldableOldMaidPairs(actor.hand, mode).length > 0) {
      next.detail = 'Lay down your matching pairs before drawing a new card!';
      bumpSeed(0x70696330);
      return next;
    }

    const donorIdx = getDonorIndex(next.players, next.activePlayerIndex);
    if (donorIdx < 0) return next;
    const donor = next.players[donorIdx];
    const clampedSlot = Math.max(0, Math.min(donor.hand.length - 1, action.slotIndex));
    const picked = donor.hand.splice(clampedSlot, 1)[0];
    if (donor.isHuman && next.humanJuttedCardId === picked.id) {
      next.humanJuttedCardId = undefined;
    }

    // Insert newly drawn card at a uniform random slot in actor's fan (eliminates last-slot Old Maid camping!)
    const insertIdx = rng.nextInt(actor.hand.length + 1);
    actor.hand.splice(insertIdx, 0, picked);

    const isManualHuman = Boolean(actor.isHuman && next.config.manualHumanPairs);
    const awardLivePoints = mode === 'tell_hunter';

    if (isManualHuman) {
      const holdableAfter = getHoldableOldMaidPairs(actor.hand, mode);
      if (holdableAfter.length > 0) {
        const cardsLeftIfPaired = actor.hand.length - holdableAfter.length * 2;
        const playersWithCardsIfPaired = next.players.filter(
          (pl) => (pl.id === actor.id ? cardsLeftIfPaired : pl.hand.length) > 0,
        ).length;
        const mustAutoComplete =
          donor.hand.length === 0 || cardsLeftIfPaired === 0 || playersWithCardsIfPaired <= 1;

        if (mustAutoComplete) {
          // Auto-complete final/safe-order pair cleanly right before checkSafetyAndHandEnd!
          const createdPairs = purgePairsFromHand(
            actor,
            next.pairStacks,
            next.handNumber,
            awardLivePoints,
            mode,
          );
          if (next.humanJuttedCardId && !actor.hand.some((c) => c.id === next.humanJuttedCardId)) {
            next.humanJuttedCardId = undefined;
          }
          const pr = createdPairs[0];
          const ptsSuffix = awardLivePoints ? ' (+5 pts)' : '';
          const msg = `${conjugateSubject(actor.name, 'pluck', 'plucks')} from ${donor.name} and ${isSecondPersonSubject(actor.name) ? 'pair' : 'pairs'} ${getRankPluralLabel(pr.rank)}${ptsSuffix}!`;
          next.history.push({
            seq: next.history.length + 1,
            actorId: actor.id,
            actorName: actor.name,
            donorId: donor.id,
            kind: 'pick_pair',
            card: picked,
            message: msg,
          });
          next.headline = `${conjugateSubject(actor.name, 'Pair', 'Pairs')} ${getRankPluralLabel(pr.rank)}!`;
          next.detail = msg;
        } else {
          // Mid-hand live pair draw: keep turn on Human until PAIR_HUMAN_CARDS completes!
          const matchedRank = holdableAfter[0][0].rank;
          const msg = `You drew a matching ${getRankLabel(matchedRank)} — tap Lay Pairs!`;
          next.history.push({
            seq: next.history.length + 1,
            actorId: actor.id,
            actorName: actor.name,
            donorId: donor.id,
            kind: 'pick_pair',
            card: picked,
            message: msg,
          });
          next.headline = `Matched ${getRankPluralLabel(matchedRank)}!`;
          next.detail = 'You drew a matching card — tap Lay Pairs!';
          next.donorTell = undefined;
          next.awaitingManualPairAfterPick = true;
          bumpSeed(0x70696331);
          return next;
        }
      } else {
        const isMarkedMaid = isCardUnpairableOldMaid(picked, mode);
        const secretLabel = `${getRankShortLabel(picked.rank)}${getSuitSymbol(picked.suit)}${isMarkedMaid ? ' (THE OLD MAID!)' : ''}`;
        const donorFan = isSecondPersonSubject(donor.name)
          ? 'your hand'
          : `${formatPossessive(donor.name)} fan`;
        const msg = `${conjugateSubject(actor.name, 'pluck', 'plucks')} ${secretLabel} from ${donorFan} (no pair).`;
        next.history.push({
          seq: next.history.length + 1,
          actorId: actor.id,
          actorName: actor.name,
          donorId: donor.id,
          kind: 'pick_no_pair',
          card: picked,
          message: msg,
        });
        next.headline = isMarkedMaid
          ? 'Gulp — You Plucked the Queen of Spades!'
          : `${conjugateSubject(actor.name, 'Draw', 'Draws')} from ${donor.name}`;
        next.detail = msg;
      }
    } else {
      const createdPairs = purgePairsFromHand(
        actor,
        next.pairStacks,
        next.handNumber,
        awardLivePoints,
        mode,
      );
      if (actor.isHuman && next.humanJuttedCardId && !actor.hand.some((c) => c.id === next.humanJuttedCardId)) {
        next.humanJuttedCardId = undefined;
      }
      if (!actor.isHuman) {
        actor.hand = rng.shuffle(actor.hand);
      }

      if (createdPairs.length > 0) {
        const pr = createdPairs[0];
        const ptsSuffix = awardLivePoints ? ' (+5 pts)' : '';
        const msg = `${conjugateSubject(actor.name, 'pluck', 'plucks')} from ${donor.name} and ${isSecondPersonSubject(actor.name) ? 'pair' : 'pairs'} ${getRankPluralLabel(pr.rank)}${ptsSuffix}!`;
        next.history.push({
          seq: next.history.length + 1,
          actorId: actor.id,
          actorName: actor.name,
          donorId: donor.id,
          kind: 'pick_pair',
          card: picked,
          message: msg,
        });
        next.headline = `${conjugateSubject(actor.name, 'Pair', 'Pairs')} ${getRankPluralLabel(pr.rank)}!`;
        next.detail = msg;
      } else {
        const isMarkedMaid = actor.isHuman && isCardUnpairableOldMaid(picked, mode);
        const secretLabel = actor.isHuman
          ? `${getRankShortLabel(picked.rank)}${getSuitSymbol(picked.suit)}${isMarkedMaid ? ' (THE OLD MAID!)' : ''}`
          : 'a mystery card';
        const donorFan = isSecondPersonSubject(donor.name)
          ? 'your hand'
          : `${formatPossessive(donor.name)} fan`;
        const msg = `${conjugateSubject(actor.name, 'pluck', 'plucks')} ${secretLabel} from ${donorFan} (no pair).`;
        next.history.push({
          seq: next.history.length + 1,
          actorId: actor.id,
          actorName: actor.name,
          donorId: donor.id,
          kind: 'pick_no_pair',
          card: actor.isHuman ? picked : undefined,
          message: msg,
        });
        next.headline = isMarkedMaid
          ? 'Gulp — You Plucked the Queen of Spades!'
          : `${conjugateSubject(actor.name, 'Draw', 'Draws')} from ${donor.name}`;
        next.detail = msg;
      }
    }

    const ended = checkSafetyAndHandEnd(next, [donor.id, actor.id]);
    if (!ended) {
      const nextIdx = findNextActiveIndex(next.players, next.activePlayerIndex);
      next.activePlayerIndex = Math.max(0, nextIdx);
      next.turnNumber += 1;
      refreshDonorTell(next, rng);
      const nextActor = next.players[next.activePlayerIndex];
      const nextDonor = next.players[getDonorIndex(next.players, next.activePlayerIndex)];
      if (nextActor.isHuman && nextDonor) {
        next.detail +=
          nextDonor.hand.length === 1
            ? ` Your turn: pluck ${formatPossessive(nextDonor.name)} last card!`
            : ` Your turn: pluck a card from ${formatPossessive(nextDonor.name)} fan!`;
      }
    }

    bumpSeed(0x70696332);
    return next;
  }

  bumpSeed(0x6e6f6f70);
  return next;
}

export function assertOldMaidCardConservation51(state: OldMaidState): void {
  const seen = new Set<string>();
  const add = (c: Card, loc: string) => {
    if (c.id === REMOVED_QUEEN_ID) throw new Error('Removed clubs-12 leaked into Old Maid!');
    if (seen.has(c.id)) throw new Error(`Duplicate Old Maid card ${c.id} in ${loc}`);
    seen.add(c.id);
  };
  for (const p of state.players) {
    for (const c of p.hand) add(c, p.id);
  }
  for (const st of state.pairStacks) {
    add(st.cards[0], st.id);
    add(st.cards[1], st.id);
  }
  if (seen.size !== 51) {
    throw new Error(`Old Maid 51-card conservation violated: ${seen.size}`);
  }
}
