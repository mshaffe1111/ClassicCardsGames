import {
  conjugateSubject,
  formatPossessive,
  getMascotDef,
  getRankLabel,
  getRankShortLabel,
  getSuitSymbol,
  isSecondPersonSubject,
} from '../../core/catalog';
import { mulberry32, type Prng } from '../../core/rng';
import type { Card, DifficultyTier, MascotId, Rank, TellKind } from '../../core/types';
import { createStandardDeck } from '../go-fish/rules';
import { getPersonalityProfile } from '../personalities';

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
  players: OldMaidPlayer[];
  pairStacks: OldMaidPairStack[];
  safeFinishCount: number;
  oldMaidLoserId?: string;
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
 * Finds all pairable card pairs currently held in a hand (excluding the unpairable Q♠ Old Maid).
 */
export function getHoldableOldMaidPairs(hand: readonly Card[]): Array<[Card, Card]> {
  const byRank = new Map<Rank, Card[]>();
  for (const c of hand) {
    if (c.id === OLD_MAID_CARD_ID) continue;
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
): OldMaidPairStack[] {
  const byRank = new Map<Rank, Card[]>();
  for (const c of player.hand) {
    // Notice: clubs-12 was removed, so if a player holds spades-12 AND hearts-12 + diamonds-12 (3 Queens),
    // always pair off the red Queens first OR keep spades-12 unpairable? Wait: in classic 51-card Old Maid, ANY two Queens pair off leaving 1 odd Queen!
    //Wait: if hearts-12 pairs with spades-12, then diamonds-12 becomes the lone unpairable Queen!
    // To ensure spades-12 (the iconic Queen of Spades!) is ALWAYS the exact unpairable Old Maid card (so `Q♠` tell logic & lore are completely consistent!),
    // we pair `hearts-12` with `diamonds-12` whenever both exist, and NEVER pair `spades-12`!
    // Let's check the math: 51 cards = 12 complete 4-card ranks (24 pairs) + 2 red Queens (`hearts-12`, `diamonds-12` = 1 pair) + 1 unpairable `spades-12` = 25 pairs + `Q♠` = 51 cards!
    // By making `spades-12` strictly unpairable (the true Old Maid!) and pairing `hearts-12` + `diamonds-12`, `spades-12` is GUARANTEED across all games to be the exact final Old Maid card!
    if (c.id === OLD_MAID_CARD_ID) continue;
    const bucket = byRank.get(c.rank) ?? [];
    bucket.push(c);
    byRank.set(c.rank, bucket);
  }

  const created: OldMaidPairStack[] = [];
  const pairedIds = new Set<string>();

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
      if (awardLivePoints) {
        player.score += 5;
      }
    }
  }

  if (pairedIds.size > 0) {
    player.hand = player.hand.filter((c) => !pairedIds.has(c.id));
    pairStacks.push(...created);
  }
  return created;
}

export function getDonorIndex(players: readonly OldMaidPlayer[], activeIndex: number): number {
  const n = players.length;
  for (let offset = 1; offset < n; offset += 1) {
    const idx = (activeIndex + offset) % n;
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
  const canBluff = state.config.difficulty === 'master' && mascot.canBluffAtMaster;
  const isBluff = canBluff && rng.next() < 0.35;
  let slotIndex = maidSlot;
  if (isBluff) {
    const otherSlots = donor.hand.map((_, i) => i).filter((i) => i !== maidSlot);
    slotIndex = otherSlots[rng.nextInt(otherSlots.length)];
  }

  state.donorTell = {
    donorId: donor.id,
    kind: isBluff ? 'decoy_shift' : mascot.primaryTell,
    slotIndex,
    isBluff,
    caption: `${formatPossessive(donor.name)} card #${slotIndex + 1} gave a subtle ${mascot.badge.toLowerCase()} twitch!`,
  };
}

function checkSafetyAndHandEnd(state: OldMaidState): boolean {
  for (const p of state.players) {
    if (!p.isSafe && p.hand.length === 0) {
      p.isSafe = true;
      state.safeFinishCount += 1;
      p.safeOrder = state.safeFinishCount;
      const bonus = state.safeFinishCount === 1 ? 15 : state.safeFinishCount === 2 ? 10 : 5;
      p.score += bonus;
      state.history.push({
        seq: state.history.length + 1,
        actorId: p.id,
        actorName: p.name,
        kind: 'player_safe',
        message: `${conjugateSubject(p.name, 'pair', 'pairs')} out safely (+${bonus} pts)!`,
      });
    }
  }

  const remaining = state.players.filter((p) => p.hand.length > 0);
  if (remaining.length <= 1) {
    const loser = remaining[0];
    if (loser) {
      state.oldMaidLoserId = loser.id;
      loser.score = Math.max(0, loser.score - 10);
      state.history.push({
        seq: state.history.length + 1,
        actorId: loser.id,
        actorName: loser.name,
        kind: 'old_maid_caught',
        card: loser.hand[0],
        message: `${conjugateSubject(loser.name, 'are', 'is')} left holding the Old Maid (Q♠)!`,
      });
    }

    const target =
      state.config.targetMode === 'quick' ? 1 : state.config.targetMode === 'standard' ? 60 : 100;
    const bestScore = Math.max(...state.players.map((p) => p.score));
    const tiedAtTop = state.players.filter((p) => p.score === bestScore).length > 1;
    const reachedTarget = state.config.targetMode === 'quick' || bestScore >= target;
    const isMatchOver = reachedTarget && !tiedAtTop;
    state.phase = isMatchOver ? 'match_over' : 'hand_over';
    const leader = [...state.players].sort((a, b) => b.score - a.score)[0];
    const isYouLead = isSecondPersonSubject(leader.name);
    state.headline = isMatchOver
      ? `${leader.name} ${isYouLead ? 'Win' : 'Wins'} Old Maid (${leader.score} pts)!`
      : reachedTarget && tiedAtTop
        ? `Tied at ${bestScore} pts — Sudden-Death Tiebreak Hand!`
        : `${loser ? loser.name : 'Table'} Caught with Q♠!`;
    state.detail = loser
      ? `${loser.name} got stuck with the lone Queen of Spades. ${
          reachedTarget && tiedAtTop
            ? `Top score tied at ${bestScore} pts — deal tiebreak hand!`
            : `${leader.name} ${isYouLead ? 'lead' : 'leads'} with ${leader.score} pts.`
        }`
      : 'All pairs cleared!';
    state.donorTell = undefined;
    return true;
  }
  return false;
}

function dealOldMaidHand(
  config: OldMaidConfig,
  existingPlayers: OldMaidPlayer[] | null,
  handNumber: number,
  seed: number,
  humanName: string,
): OldMaidState {
  const rng = mulberry32(seed >>> 0);
  const deck = rng.shuffle(createOldMaidDeck51());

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
          pairsCount: 0,
          isSafe: false,
        })),
      ];

  deck.forEach((card, idx) => {
    players[idx % players.length].hand.push(card);
  });

  const pairStacks: OldMaidPairStack[] = [];
  for (const p of players) {
    if (!(p.isHuman && config.manualHumanPairs)) {
      purgePairsFromHand(p, pairStacks, handNumber, false);
    }
    p.hand = rng.shuffle(p.hand);
  }

  let starter = (handNumber - 1) % players.length;
  if (players[starter].hand.length === 0) {
    starter = findNextActiveIndex(players, starter);
  }

  const state: OldMaidState = {
    config,
    handNumber,
    turnNumber: 1,
    phase: 'playing',
    activePlayerIndex: Math.max(0, starter),
    players,
    pairStacks,
    safeFinishCount: 0,
    history: [
      {
        seq: 1,
        actorId: players[Math.max(0, starter)].id,
        actorName: players[Math.max(0, starter)].name,
        kind: 'deal',
        message: `Hand ${handNumber}: Initial pairs discarded (${pairStacks.length} pairs on table). Dodge the lone Q♠!`,
      },
    ],
    undosUsed: 0,
    seedState: Math.floor(rng.next() * 0xffffffff) >>> 0,
    headline: 'Pluck a Blind Card from Neighbor’s Paws',
    detail: `Initial pairs cleared (${pairStacks.length} pairs). Watch rival tells to dodge the lone Queen of Spades!`,
  };

  checkSafetyAndHandEnd(state);
  if (state.phase === 'playing') {
    refreshDonorTell(state, rng);
    const actor = state.players[state.activePlayerIndex];
    const donor = state.players[getDonorIndex(state.players, state.activePlayerIndex)];
    state.headline = actor.isHuman
      ? `Pick a Card from ${formatPossessive(donor.name)} Fan`
      : `${conjugateSubject(actor.name, 'Eye', 'Eyes')} ${formatPossessive(donor.name)} Fan`;
  }
  return state;
}

export function createInitialOldMaidState(
  config: OldMaidConfig,
  humanName = 'You',
): OldMaidState {
  const seed = (config.seed ?? Date.now()) >>> 0;
  return dealOldMaidHand(config, null, 1, seed, humanName);
}

export function toOldMaidCpuPublicView(state: OldMaidState): OldMaidCpuPublicView {
  const actor = state.players[state.activePlayerIndex];
  const donorIdx = getDonorIndex(state.players, state.activePlayerIndex);
  const donor = state.players[donorIdx];
  const donorMascot = donor?.mascotId ? getMascotDef(donor.mascotId) : undefined;
  const baitIdx =
    donor?.isHuman && state.humanJuttedCardId
      ? donor.hand.findIndex((c) => c.id === state.humanJuttedCardId)
      : -1;
  return {
    mode: state.config.mode,
    difficulty: state.config.difficulty,
    myPlayerId: actor.id,
    myMascotId: actor.mascotId,
    donorId: donor.id,
    donorHandCount: donor.hand.length,
    donorCanBluff: Boolean(donorMascot?.canBluffAtMaster && state.config.difficulty === 'master'),
    donorTell:
      state.donorTell && state.donorTell.donorId === donor.id
        ? { slotIndex: state.donorTell.slotIndex, kind: state.donorTell.kind }
        : undefined,
    humanBaitSlotIndex: baitIdx >= 0 ? baitIdx : undefined,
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
    const sorted = [...slots].sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid));
    return sorted[0];
  }
  return slots[rng.nextInt(slots.length)];
}

export function chooseOldMaidCpuSlot(view: OldMaidCpuPublicView, rng: Prng): number {
  if (view.donorHandCount <= 1) return 0;
  const profile = getPersonalityProfile(view.myMascotId);
  const allSlots = Array.from({ length: view.donorHandCount }, (_, i) => i);

  // Mind-game interaction when human deliberately juts a bait card toward the CPU!
  if (view.humanBaitSlotIndex !== undefined && view.humanBaitSlotIndex < view.donorHandCount) {
    const savvy = profile?.bluffSavvy ?? 0.35;
    if (profile?.oldMaidPickHabit === 'contrarian' || savvy >= 0.75) {
      // Vesper & Rocco suspect reverse-psychology and call your bluff 68% of the time!
      if (rng.next() < 0.68) {
        return view.humanBaitSlotIndex;
      }
    } else if (savvy <= 0.35) {
      // Barnaby, Mochi & Bramwell flinch away from your jutted card 82% of the time!
      if (rng.next() < 0.82) {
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
  }

  if (view.donorTell && view.difficulty !== 'relaxed') {
    const distrustChance =
      profile?.oldMaidPickHabit === 'contrarian' ? 0.48 : 0.28;
    const trustTell = !view.donorCanBluff || rng.next() >= distrustChance;
    if (trustTell) {
      const safeSlots = allSlots.filter((i) => i !== view.donorTell!.slotIndex);
      if (safeSlots.length > 0) {
        return pickSlotByPersonalityHabit(
          safeSlots,
          view.donorHandCount,
          profile?.oldMaidPickHabit,
          rng,
        );
      }
    } else {
      return view.donorTell.slotIndex;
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
  const donorIdx = getDonorIndex(state.players, state.activePlayerIndex);
  const donor = state.players[donorIdx];
  if (!donor || donor.hand.length <= 1) {
    return { slotIndex: 0, reason: `Only 1 card left in ${formatPossessive(donor?.name ?? 'rival')} paw — pluck it!` };
  }
  if (state.donorTell && state.donorTell.donorId === donor.id) {
    const avoid = state.donorTell.slotIndex;
    const recommended = (avoid + 1) % donor.hand.length;
    const mascot = donor.mascotId ? getMascotDef(donor.mascotId) : undefined;
    const bluffNote =
      state.config.difficulty === 'master' && mascot?.canBluffAtMaster
        ? ` (Note: ${donor.name} can occasionally bluff at Master stakes!)`
        : '';
    return {
      slotIndex: recommended,
      reason: `${formatPossessive(donor.name)} card #${avoid + 1} twitched — pluck card #${recommended + 1} to dodge the suspected Old Maid!${bluffNote}`,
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
  const rng = mulberry32(next.seedState || 1);

  if (action.type === 'START_NEXT_HAND') {
    if (next.phase !== 'hand_over') return next;
    return dealOldMaidHand(
      next.config,
      next.players,
      next.handNumber + 1,
      (next.seedState ^ 0x517cc1b7) >>> 0,
      next.players[0].name,
    );
  }

  if (action.type === 'SHUFFLE_OWN_FAN') {
    const p = next.players.find((pl) => pl.id === action.actorId);
    if (!p || p.hand.length <= 1) return next;
    p.hand = rng.shuffle(p.hand);
    next.history.push({
      seq: next.history.length + 1,
      actorId: p.id,
      actorName: p.name,
      kind: 'shuffle_fan',
      message: `${conjugateSubject(p.name, 'shuffle your', 'shuffles their')} held card fan.`,
    });
    next.detail = `${conjugateSubject(p.name, 'shuffled your', 'shuffled their')} card fan positions.`;
    next.seedState = Math.floor(rng.next() * 0xffffffff) >>> 0;
    return next;
  }

  if (action.type === 'TOGGLE_BAIT_CARD') {
    const p = next.players.find((pl) => pl.id === action.actorId);
    if (!p || !p.isHuman || !p.hand.some((c) => c.id === action.cardId)) return next;
    next.humanJuttedCardId =
      next.humanJuttedCardId === action.cardId ? undefined : action.cardId;
    next.detail = next.humanJuttedCardId
      ? 'Card pushed forward as bait — rivals will eye it when drawing from you!'
      : 'Card pulled back flush into your fan.';
    return next;
  }

  if (action.type === 'PAIR_HUMAN_CARDS') {
    if (next.phase !== 'playing') return next;
    const p = next.players.find((pl) => pl.id === action.actorId);
    if (!p) return next;

    let createdPairs: OldMaidPairStack[] = [];
    if (action.cardIdA && action.cardIdB && action.cardIdA !== action.cardIdB) {
      const cA = p.hand.find((c) => c.id === action.cardIdA);
      const cB = p.hand.find((c) => c.id === action.cardIdB);
      if (
        cA &&
        cB &&
        cA.rank === cB.rank &&
        cA.id !== OLD_MAID_CARD_ID &&
        cB.id !== OLD_MAID_CARD_ID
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
        p.score += 5;
      }
    } else {
      createdPairs = purgePairsFromHand(p, next.pairStacks, next.handNumber, true);
    }

    if (createdPairs.length === 0) return next;
    if (next.humanJuttedCardId && !p.hand.some((c) => c.id === next.humanJuttedCardId)) {
      next.humanJuttedCardId = undefined;
    }
    const pr = createdPairs[0];
    next.headline =
      createdPairs.length > 1
        ? `${conjugateSubject(p.name, 'Lay Down', 'Lays Down')} ${createdPairs.length} Pairs!`
        : `${conjugateSubject(p.name, 'Pair', 'Pairs')} ${getRankLabel(pr.rank)}s!`;
    next.detail = `${conjugateSubject(p.name, 'set', 'sets')} ${createdPairs.length} matching pair${createdPairs.length === 1 ? '' : 's'} onto the felt (+${createdPairs.length * 5} pts).`;
    next.history.push({
      seq: next.history.length + 1,
      actorId: p.id,
      actorName: p.name,
      kind: 'pick_pair',
      card: pr.cards[0],
      message: next.detail,
    });

    const ended = checkSafetyAndHandEnd(next);
    if (!ended && next.players[next.activePlayerIndex]?.hand.length === 0) {
      const nextIdx = findNextActiveIndex(next.players, next.activePlayerIndex);
      next.activePlayerIndex = Math.max(0, nextIdx);
      refreshDonorTell(next, rng);
    }
    next.seedState = Math.floor(rng.next() * 0xffffffff) >>> 0;
    return next;
  }

  if (action.type === 'PICK_SLOT') {
    if (next.phase !== 'playing') return next;
    const actor = next.players[next.activePlayerIndex];
    if (!actor || actor.id !== action.actorId) return next;

    const donorIdx = getDonorIndex(next.players, next.activePlayerIndex);
    if (donorIdx < 0) return next;
    const donor = next.players[donorIdx];
    const clampedSlot = Math.max(0, Math.min(donor.hand.length - 1, action.slotIndex));
    const picked = donor.hand.splice(clampedSlot, 1)[0];
    if (donor.isHuman && next.humanJuttedCardId === picked.id) {
      next.humanJuttedCardId = undefined;
    }

    actor.hand.push(picked);
    const shouldAutoPurge = !(actor.isHuman && next.config.manualHumanPairs);
    const createdPairs = shouldAutoPurge
      ? purgePairsFromHand(actor, next.pairStacks, next.handNumber, true)
      : [];
    if (!actor.isHuman) {
      actor.hand = rng.shuffle(actor.hand);
    }

    if (createdPairs.length > 0) {
      const pr = createdPairs[0];
      const msg = `${conjugateSubject(actor.name, 'pluck', 'plucks')} from ${donor.name} and ${isSecondPersonSubject(actor.name) ? 'pair' : 'pairs'} ${getRankLabel(pr.rank)}s (+5 pts)!`;
      next.history.push({
        seq: next.history.length + 1,
        actorId: actor.id,
        actorName: actor.name,
        donorId: donor.id,
        kind: 'pick_pair',
        card: picked,
        message: msg,
      });
      next.headline = `${conjugateSubject(actor.name, 'Pair', 'Pairs')} ${getRankLabel(pr.rank)}s!`;
      next.detail = msg;
    } else {
      const secretLabel = actor.isHuman
        ? `${getRankShortLabel(picked.rank)}${getSuitSymbol(picked.suit)}${picked.id === OLD_MAID_CARD_ID ? ' (THE OLD MAID!)' : ''}`
        : 'a mystery card';
      const donorPaws = isSecondPersonSubject(donor.name) ? 'your hand' : `${formatPossessive(donor.name)} paws`;
      const msg = `${conjugateSubject(actor.name, 'pluck', 'plucks')} ${secretLabel} from ${donorPaws} (no pair).`;
      next.history.push({
        seq: next.history.length + 1,
        actorId: actor.id,
        actorName: actor.name,
        donorId: donor.id,
        kind: 'pick_no_pair',
        card: actor.isHuman ? picked : undefined,
        message: msg,
      });
      next.headline =
        actor.isHuman && picked.id === OLD_MAID_CARD_ID
          ? 'Gulp — You Plucked the Queen of Spades!'
          : `${conjugateSubject(actor.name, 'Draw', 'Draws')} from ${donor.name}`;
      next.detail = msg;
    }

    const ended = checkSafetyAndHandEnd(next);
    if (!ended) {
      const nextIdx = findNextActiveIndex(next.players, next.activePlayerIndex);
      next.activePlayerIndex = Math.max(0, nextIdx);
      next.turnNumber += 1;
      refreshDonorTell(next, rng);
      const nextActor = next.players[next.activePlayerIndex];
      const nextDonor = next.players[getDonorIndex(next.players, next.activePlayerIndex)];
      if (nextActor.isHuman && nextDonor) {
        next.detail += ` Your turn: pluck a card from ${formatPossessive(nextDonor.name)} fan!`;
      }
    }

    next.seedState = Math.floor(rng.next() * 0xffffffff) >>> 0;
    return next;
  }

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
