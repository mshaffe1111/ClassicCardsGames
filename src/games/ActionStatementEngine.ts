/**
 * Stage 4 — Crisp Zero-Word-Salad Structured Action Statement & Silent Non-Verbal Reaction Engine (ALL 8 Games).
 *
 * Producer Mandate (Release C -> Stage 4 Triple-Leap):
 * - ZERO chatty AI flavor essays ("Brushed the crumbs off. Mostly.", "Try not to make this too easy, darling.").
 * - State ONLY what the active player/CPU is doing and what the output is (`<= 38` chars, zero ellipsis).
 * - True 2-beat Go Fish exchanges (`GUS → CLEO: "Do you have any 7s?"` -> `CLEO: "Go Fish!"` / `CLEO gives two 7s!`).
 * - Exact `triggerDiagonalSplit` flags across ALL 8 games for head-to-head rival duels & key clashes.
 * - Rich silent non-verbal reactions (eye glances, subtle facial states, hover micro-hesitations — ZERO talking!).
 */

import type { Card, GameId, MascotId, Rank, Suit } from '../core/types';
import {
  ACTION_STATEMENT_MAX_CHARS,
  type ActionStatementOutcomeKind,
  type ActionStatementPhase,
  type ActionStatementSpec,
  type ActionStatementTone,
  type SilentReactionExpression,
  type SilentReactionGlanceTarget,
  type SilentReactionTelemetry,
} from './BroadcastTelemetryContract';

const SUIT_GLYPHS: Readonly<Record<Suit, string>> = {
  spades: '♠',
  hearts: '♥',
  diamonds: '♦',
  clubs: '♣',
};

const SUIT_UPPER: Readonly<Record<Suit, string>> = {
  spades: 'SPADES ♠',
  hearts: 'HEARTS ♥',
  diamonds: 'DIAMONDS ♦',
  clubs: 'CLUBS ♣',
};

const RANK_SHORT: Readonly<Record<Rank, string>> = {
  2: '2',
  3: '3',
  4: '4',
  5: '5',
  6: '6',
  7: '7',
  8: '8',
  9: '9',
  10: '10',
  11: 'J',
  12: 'Q',
  13: 'K',
  14: 'A',
};

const RANK_PLURAL_SHORT: Readonly<Record<Rank, string>> = {
  2: '2s',
  3: '3s',
  4: '4s',
  5: '5s',
  6: '6s',
  7: '7s',
  8: '8s',
  9: '9s',
  10: '10s',
  11: 'Js',
  12: 'Qs',
  13: 'Ks',
  14: 'As',
};

const RANK_PLURAL_FULL: Readonly<Record<Rank, string>> = {
  2: '2s',
  3: '3s',
  4: '4s',
  5: '5s',
  6: '6s',
  7: '7s',
  8: '8s',
  9: '9s',
  10: '10s',
  11: 'Jacks',
  12: 'Queens',
  13: 'Kings',
  14: 'Aces',
};

const COUNT_WORDS: Readonly<Record<number, string>> = {
  1: 'one',
  2: 'two',
  3: 'three',
  4: 'four',
};

export function formatStatementCard(card: Card): string {
  return `${RANK_SHORT[card.rank]}${SUIT_GLYPHS[card.suit]}`;
}

export function formatStatementRankPlural(rank: Rank, preferShort = false): string {
  return preferShort ? RANK_PLURAL_SHORT[rank] : RANK_PLURAL_FULL[rank];
}

export function formatStatementSuitUpper(suit: Suit): string {
  return SUIT_UPPER[suit];
}

export function formatStatementChips(amount: number): string {
  const clean = Math.max(0, Math.round(Number.isFinite(amount) ? amount : 0));
  return `$${clean.toLocaleString('en-US')}`;
}

function cleanSpeakerUpper(name: string, maxLen = 10): string {
  const trimmed = (name || 'RIVAL').trim().replace(/\s+/g, ' ');
  if (trimmed.length <= maxLen) return trimmed.toUpperCase();
  const firstWord = trimmed.split(' ')[0] ?? trimmed;
  return firstWord.slice(0, maxLen).toUpperCase();
}

/**
 * Guarantees every Action Statement headline stays strictly `<= ACTION_STATEMENT_MAX_CHARS` (38 chars)
 * with ZERO ellipsis (`...` / `…`) and ZERO trailing broken punctuation.
 */
export function clampActionStatementText(raw: string, maxChars = ACTION_STATEMENT_MAX_CHARS): string {
  const single = raw
    .replace(/\u2026|\.{2,}/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (single.length <= maxChars) return single;
  // Prefer dropping trailing parenthetical or clause cleanly instead of hard mid-word slicing
  const noParens = single.replace(/\s*\([^)]*\)\s*$/, '').trim();
  if (noParens.length > 0 && noParens.length <= maxChars) return noParens;
  const words = single.split(' ');
  let acc = '';
  for (const w of words) {
    const cand = acc ? `${acc} ${w}` : w;
    if (cand.length > maxChars) break;
    acc = cand;
  }
  if (acc.length >= 6) return acc.replace(/[\s·\-:]+$/, '').trim();
  return single.slice(0, maxChars).trim();
}

export interface BuildActionStatementInput {
  seq: number;
  gameId: GameId;
  headline: string;
  /** Optional concise short text override for BroadcastChrome (defaults to `headline`). */
  text?: string;
  responseHeadline?: string;
  actorSeatId: string;
  actorName: string;
  actorMascotId?: MascotId | null;
  targetSeatId?: string | null;
  targetName?: string | null;
  targetMascotId?: MascotId | null;
  rankLabel?: string;
  cardLabel?: string;
  outcomeKind: ActionStatementOutcomeKind;
  phase?: ActionStatementPhase;
  tone?: ActionStatementTone;
  triggerDiagonalSplit?: boolean;
  durationMs?: number;
}

export function createActionStatement(input: BuildActionStatementInput): ActionStatementSpec {
  const headline = clampActionStatementText(input.headline);
  const text = clampActionStatementText(input.text ?? headline);
  const responseHeadline = input.responseHeadline
    ? clampActionStatementText(input.responseHeadline)
    : undefined;
  const phase: ActionStatementPhase =
    input.phase ??
    (input.outcomeKind === 'response'
      ? 'response'
      : input.outcomeKind === 'win' || input.outcomeKind === 'loss' || input.outcomeKind === 'push'
        ? 'result'
        : 'action');
  const tone: ActionStatementTone =
    input.tone ??
    (input.outcomeKind === 'win'
      ? 'emerald'
      : input.outcomeKind === 'loss'
        ? 'crimson'
        : input.outcomeKind === 'special' || input.outcomeKind === 'ask' || input.outcomeKind === 'bet'
          ? 'gold'
          : 'cobalt');
  return {
    seq: input.seq,
    gameId: input.gameId,
    headline,
    text,
    ...(responseHeadline ? { responseHeadline, responseText: responseHeadline } : {}),
    actorSeatId: input.actorSeatId,
    actorName: input.actorName,
    ...(input.actorMascotId !== undefined ? { actorMascotId: input.actorMascotId } : {}),
    ...(input.targetSeatId !== undefined ? { targetSeatId: input.targetSeatId } : {}),
    ...(input.targetName !== undefined ? { targetName: input.targetName } : {}),
    ...(input.targetMascotId !== undefined ? { targetMascotId: input.targetMascotId } : {}),
    ...(input.rankLabel ? { rankLabel: input.rankLabel } : {}),
    ...(input.cardLabel ? { cardLabel: input.cardLabel } : {}),
    outcomeKind: input.outcomeKind,
    phase,
    tone,
    triggerDiagonalSplit: Boolean(input.triggerDiagonalSplit),
    durationMs: Math.max(950, Math.round(input.durationMs ?? 1950)),
  };
}

// ---------------------------------------------------------------------------
// Per-Game Crisp Statement Builders (ALL 8 Games — Zero Word Salad!)
// ---------------------------------------------------------------------------

export function buildGoFishAskStatement(params: {
  seq: number;
  actorSeatId: string;
  actorName: string;
  actorMascotId?: MascotId | null;
  targetSeatId: string;
  targetName: string;
  targetMascotId?: MascotId | null;
  rank: Rank;
  isAskingHuman: boolean;
  isHumanAsking?: boolean;
  callHook?: boolean;
}): ActionStatementSpec {
  const rankFull = RANK_PLURAL_FULL[params.rank];
  const rankShort = RANK_PLURAL_SHORT[params.rank];
  const actorU = cleanSpeakerUpper(params.actorName, 8);
  const targetU = cleanSpeakerUpper(params.targetName, 8);
  const pickFit = (candidates: string[]): string =>
    candidates.find((c) => c.length <= ACTION_STATEMENT_MAX_CHARS) ??
    candidates[candidates.length - 1];

  let headline: string;
  if (params.callHook) {
    if (params.isAskingHuman) {
      headline = pickFit([
        `HOOK ×2! ${actorU}: "Got any ${rankFull}?"`,
        `HOOK ×2! ${actorU}: "Got any ${rankShort}?"`,
        `HOOK ×2! ${actorU} asks ${rankFull}`,
      ]);
    } else if (params.isHumanAsking) {
      headline = pickFit([
        `HOOK ×2! YOU → ${targetU}: ${rankFull}?`,
        `HOOK ×2! YOU → ${targetU}: ${rankShort}?`,
      ]);
    } else {
      headline = pickFit([
        `HOOK ×2! ${actorU} → ${targetU}: ${rankFull}?`,
        `HOOK ×2! ${actorU} → ${targetU}: ${rankShort}?`,
      ]);
    }
  } else if (params.isAskingHuman) {
    headline = pickFit([
      `${actorU}: "Do you have any ${rankFull}?"`,
      `${actorU}: "Got any ${rankFull}?"`,
      `${actorU}: "Got any ${rankShort}?"`,
    ]);
  } else if (params.isHumanAsking) {
    headline = pickFit([
      `YOU → ${targetU}: "Do you have any ${rankFull}?"`,
      `YOU → ${targetU}: "Got any ${rankFull}?"`,
      `YOU → ${targetU}: "Got any ${rankShort}?"`,
      `YOU → ${targetU}: ${rankFull}?`,
    ]);
  } else {
    headline = pickFit([
      `${actorU} → ${targetU}: "Do you have any ${rankFull}?"`,
      `${actorU} → ${targetU}: "Got any ${rankFull}?"`,
      `${actorU} → ${targetU}: "Got any ${rankShort}?"`,
      `${actorU} → ${targetU}: ${rankFull}?`,
    ]);
  }
  return createActionStatement({
    seq: params.seq,
    gameId: 'go_fish',
    headline,
    text: headline,
    actorSeatId: params.actorSeatId,
    actorName: params.actorName,
    actorMascotId: params.actorMascotId,
    targetSeatId: params.targetSeatId,
    targetName: params.targetName,
    targetMascotId: params.targetMascotId,
    rankLabel: rankFull,
    outcomeKind: 'ask',
    phase: 'action',
    tone: params.callHook ? 'crimson' : 'gold',
    // ONLY CPU-vs-CPU asks (and non-Hero-reply Hook x2 calls) trigger Diagonal Split-Screen.
    // Whenever a rival asks Hero (`isAskingHuman`), NEVER hijack Plate 07 reply buttons & glowing cards!
    triggerDiagonalSplit: !params.isAskingHuman && (!params.isHumanAsking || Boolean(params.callHook)),
    durationMs: params.isAskingHuman ? 2800 : 1850,
  });
}

export function buildGoFishResponseStatement(params: {
  seq: number;
  askerSeatId: string;
  askerName: string;
  askerMascotId?: MascotId | null;
  responderSeatId: string;
  responderName: string;
  responderMascotId?: MascotId | null;
  rank: Rank;
  cardsGivenCount: number;
  meldFormedKind?: 'book' | 'trio' | 'cap_fourth' | null;
  meldRank?: Rank;
  hookOutcome?: 'win' | 'loss' | null;
  hookDeltaPts?: number;
  /** True when the asker successfully sniped a rank the responder publicly asked for earlier in the match (zero peeking). */
  isMemorySnipe?: boolean;
}): ActionStatementSpec {
  const rankFull = RANK_PLURAL_FULL[params.rank];
  const rankSing = RANK_SHORT[params.rank];
  const respU = cleanSpeakerUpper(params.responderName, 9);
  const isMiss = params.cardsGivenCount <= 0;
  let headline: string;
  if (isMiss) {
    if (params.hookOutcome === 'loss') {
      headline = `HOOK ×2 BUST! ${respU}: "Go Fish!"`;
    } else {
      const withRank = `${respU}: "Go Fish!" (No ${rankFull})`;
      headline = withRank.length <= ACTION_STATEMENT_MAX_CHARS ? withRank : `${respU}: "Go Fish!"`;
    }
  } else if (params.cardsGivenCount === 1) {
    const verb = respU === 'YOU' ? 'give' : 'gives';
    if (params.hookOutcome === 'win') {
      headline = `HOOK ×2 HIT! ${respU} ${verb} one ${rankSing}!`;
    } else if (params.isMemorySnipe) {
      const full = `MEMORY SNIPE! ${respU} ${verb} one ${rankSing}!`;
      headline = full.length <= ACTION_STATEMENT_MAX_CHARS ? full : `SNIPED! ${respU} ${verb} one ${rankSing}!`;
    } else {
      headline = `${respU} ${verb} one ${rankSing}!`;
    }
  } else {
    const word = COUNT_WORDS[params.cardsGivenCount] ?? String(params.cardsGivenCount);
    const verb = respU === 'YOU' ? 'give' : 'gives';
    if (params.hookOutcome === 'win') {
      headline = `HOOK ×2 HIT! ${respU} ${verb} ${word} ${rankFull}!`;
    } else if (params.isMemorySnipe) {
      const full = `MEMORY SNIPE! ${respU} ${verb} ${word} ${rankFull}!`;
      headline =
        full.length <= ACTION_STATEMENT_MAX_CHARS
          ? full
          : `SNIPED! ${respU} ${verb} ${word} ${rankFull}!`;
    } else {
      headline = `${respU} ${verb} ${word} ${rankFull}!`;
    }
  }
  let responseHeadline: string | undefined;
  if (params.hookOutcome === 'win' && params.hookDeltaPts) {
    responseHeadline = `HOOK ×2 WON! (+${params.hookDeltaPts})`;
  } else if (params.hookOutcome === 'loss') {
    const pen = params.hookDeltaPts ? Math.abs(params.hookDeltaPts) : 20;
    responseHeadline = `HOOK ×2 BUST! (-${pen})`;
  } else if (params.meldFormedKind === 'book') {
    const mr = RANK_PLURAL_FULL[params.meldRank ?? params.rank];
    responseHeadline = `BOOK! Four ${mr}`;
  } else if (params.meldFormedKind === 'trio') {
    const mr = RANK_PLURAL_FULL[params.meldRank ?? params.rank];
    responseHeadline = `TRIO! Three ${mr}`;
  } else if (params.meldFormedKind === 'cap_fourth') {
    const mr = RANK_PLURAL_FULL[params.meldRank ?? params.rank];
    responseHeadline = `CAPPED! Four ${mr}`;
  } else if (!isMiss && params.isMemorySnipe) {
    responseHeadline = 'SNIPED FROM PUBLIC MEMORY!';
  }
  const isCpuVsCpu = params.askerSeatId !== 'human' && params.responderSeatId !== 'human';
  return createActionStatement({
    seq: params.seq,
    gameId: 'go_fish',
    headline,
    responseHeadline: responseHeadline ?? headline,
    actorSeatId: params.responderSeatId,
    actorName: params.responderName,
    actorMascotId: params.responderMascotId,
    targetSeatId: params.askerSeatId,
    targetName: params.askerName,
    targetMascotId: params.askerMascotId,
    rankLabel: rankFull,
    outcomeKind:
      params.hookOutcome === 'loss'
        ? 'loss'
        : params.hookOutcome === 'win' || params.meldFormedKind || (!isMiss && params.isMemorySnipe)
          ? 'special'
          : 'response',
    phase: 'response',
    tone:
      params.hookOutcome === 'loss'
        ? 'crimson'
        : isMiss
          ? 'cobalt'
          : 'emerald',
    // ONLY CPU-vs-CPU responses (or Hook x2 outcomes) trigger Diagonal Split-Screen;
    // Hero-asks-Rival responses keep Gus's face clean and immediately allow Hero's bonus turn without a slash bar!
    triggerDiagonalSplit: isCpuVsCpu || Boolean(params.hookOutcome),
    durationMs: responseHeadline ? 2300 : 1850,
  });
}

export function buildGoFishPondStatement(params: {
  seq: number;
  actorSeatId: string;
  actorName: string;
  actorMascotId?: MascotId | null;
  targetSeatId?: string | null;
  targetName?: string | null;
  caughtOnLineRank?: Rank | null;
  meldFormedKind?: 'book' | 'trio' | 'cap_fourth' | null;
  meldRank?: Rank;
  capPoints?: number;
  refilledCount?: number;
}): ActionStatementSpec {
  const actorU = cleanSpeakerUpper(params.actorName, 9);
  const isYou = actorU === 'YOU';
  let headline: string;
  let tone: ActionStatementTone = 'cobalt';
  let outcomeKind: ActionStatementOutcomeKind = 'play';
  if (params.meldFormedKind === 'cap_fourth' && params.meldRank) {
    const rs = RANK_SHORT[params.meldRank];
    const capVerb = isYou ? 'cap' : 'caps';
    const ptsSuffix = params.capPoints ? ` (+${params.capPoints})` : '';
    headline = `${actorU} ${capVerb} 4th ${rs}!${ptsSuffix}`;
    tone = 'emerald';
    outcomeKind = 'special';
  } else if (params.meldFormedKind && params.meldRank) {
    const mr = RANK_PLURAL_FULL[params.meldRank];
    const layVerb = isYou ? 'lay' : 'lays';
    headline =
      params.meldFormedKind === 'book'
        ? `BOOK! ${actorU} ${layVerb} four ${mr}`
        : `TRIO! ${actorU} ${layVerb} three ${mr}`;
    tone = 'emerald';
    outcomeKind = 'special';
  } else if (params.caughtOnLineRank) {
    const rs = RANK_SHORT[params.caughtOnLineRank];
    headline = `${actorU} fished ${rs}! ${isYou ? 'Go again' : 'Goes again'}`;
    tone = 'emerald';
    outcomeKind = 'special';
  } else if (params.refilledCount && params.refilledCount > 0) {
    const refillVerb = isYou ? 'refill' : 'refills';
    const cWord = params.refilledCount === 1 ? '1 card' : `${params.refilledCount} cards`;
    headline = `${actorU} ${refillVerb} ${cWord} from pond`;
    tone = 'gold';
    outcomeKind = 'special';
  } else {
    const verb = isYou ? 'draw' : 'draws';
    headline = `${actorU} ${verb} from the pond`;
  }
  return createActionStatement({
    seq: params.seq,
    gameId: 'go_fish',
    headline,
    actorSeatId: params.actorSeatId,
    actorName: params.actorName,
    actorMascotId: params.actorMascotId,
    targetSeatId: params.targetSeatId,
    targetName: params.targetName,
    rankLabel: params.caughtOnLineRank
      ? RANK_PLURAL_FULL[params.caughtOnLineRank]
      : params.meldRank
        ? RANK_PLURAL_FULL[params.meldRank]
        : undefined,
    outcomeKind,
    phase: 'result',
    tone,
    // Single-player pond draws/melds never have 2 duelists — keep clean overhead/monitor framing!
    triggerDiagonalSplit: false,
    durationMs: params.meldFormedKind === 'cap_fourth' ? 2250 : 1750,
  });
}

export function buildPokerActionStatement(params: {
  seq: number;
  actorSeatId: string;
  actorName: string;
  actorMascotId?: MascotId | null;
  targetSeatId?: string | null;
  targetName?: string | null;
  targetMascotId?: MascotId | null;
  actionType: 'FOLD' | 'CHECK' | 'CALL' | 'BET' | 'RAISE' | 'ALL_IN';
  amountChips?: number;
  /** True when a raise is a 3-bet or higher re-raise (`streetRaiseCount >= 2`) for authentic WSOP TV drama! */
  isThreeBet?: boolean;
  streetAdvanced?: { street: 'flop' | 'turn' | 'river'; cards: Card[] };
}): ActionStatementSpec {
  const actorU = cleanSpeakerUpper(params.actorName, 9);
  const isYou = params.actorSeatId === 'human';
  const amt = params.amountChips ? formatStatementChips(params.amountChips) : '';
  let headline: string;
  let tone: ActionStatementTone = 'cobalt';
  let triggerDiagonalSplit = false;
  switch (params.actionType) {
    case 'ALL_IN':
      headline = amt ? `${actorU} ALL-IN (${amt})` : `${actorU} ALL-IN!`;
      tone = 'crimson';
      triggerDiagonalSplit = true;
      break;
    case 'RAISE':
      if (params.isThreeBet) {
        headline = `${actorU} ${isYou ? '3-BET' : '3-BETS'} ${amt}!`.trim();
        tone = 'crimson';
        triggerDiagonalSplit = true;
      } else {
        headline = `${actorU} ${isYou ? 'RAISE' : 'RAISES'} ${amt}`.trim();
        tone = 'gold';
        // Reserve diagonal split for substantial raises, never routine min-opens!
        triggerDiagonalSplit = Boolean(params.amountChips && params.amountChips >= 75);
      }
      break;
    case 'BET':
      headline = `${actorU} ${isYou ? 'BET' : 'BETS'} ${amt}`.trim();
      tone = 'gold';
      triggerDiagonalSplit = Boolean(params.amountChips && params.amountChips >= 100);
      break;
    case 'CALL':
      headline = `${actorU} ${isYou ? 'CALL' : 'CALLS'} ${amt}`.trim();
      tone = 'emerald';
      break;
    case 'CHECK':
      headline = `${actorU} ${isYou ? 'CHECK' : 'CHECKS'}`;
      tone = 'cobalt';
      break;
    case 'FOLD':
    default:
      headline = `${actorU} ${isYou ? 'FOLD' : 'FOLDS'}`;
      tone = 'cobalt';
      break;
  }
  const streetBadges = params.streetAdvanced
    ? (params.streetAdvanced.street === 'flop'
        ? params.streetAdvanced.cards.slice(-3)
        : params.streetAdvanced.cards.slice(-1)
      )
        .map(formatStatementCard)
        .join(' ')
    : undefined;
  const responseHeadline =
    params.streetAdvanced && streetBadges
      ? `${params.streetAdvanced.street.toUpperCase()}: ${streetBadges}`
      : undefined;
  return createActionStatement({
    seq: params.seq,
    gameId: 'poker_holdem',
    headline,
    responseHeadline,
    actorSeatId: params.actorSeatId,
    actorName: params.actorName,
    actorMascotId: params.actorMascotId,
    targetSeatId: params.targetSeatId,
    targetName: params.targetName,
    targetMascotId: params.targetMascotId,
    cardLabel: streetBadges,
    outcomeKind: 'bet',
    phase: 'action',
    tone,
    triggerDiagonalSplit: triggerDiagonalSplit || params.streetAdvanced?.street === 'river',
    durationMs: triggerDiagonalSplit || responseHeadline ? 2100 : 1550,
  });
}

export function buildPokerStreetStatement(params: {
  seq: number;
  street: 'flop' | 'turn' | 'river';
  cards: Card[];
}): ActionStatementSpec {
  const streetU = params.street.toUpperCase();
  const badges = (params.street === 'flop' ? params.cards.slice(-3) : params.cards.slice(-1))
    .map(formatStatementCard)
    .join(' ');
  return createActionStatement({
    seq: params.seq,
    gameId: 'poker_holdem',
    headline: `${streetU}: ${badges}`,
    actorSeatId: 'dealer',
    actorName: 'Dealer',
    cardLabel: badges,
    outcomeKind: 'special',
    phase: 'result',
    tone: 'gold',
    triggerDiagonalSplit: params.street === 'river',
    durationMs: 2000,
  });
}

export function buildBlackjackActionStatement(params: {
  seq: number;
  actorSeatId: string;
  actorName: string;
  actorMascotId?: MascotId | null;
  isDealer?: boolean;
  actionKind:
    | 'HIT'
    | 'STAND'
    | 'DOUBLE'
    | 'DOUBLE_FLIP'
    | 'SPLIT'
    | 'SURRENDER'
    | 'BUST'
    | 'BLACKJACK'
    | 'REVEAL'
    | 'PEEK_SAFE'
    | 'INSURANCE'
    | 'EVEN_MONEY'
    | 'DECLINE_INSURANCE';
  totalLabel?: string;
  card?: Card;
  /** Optional 1-based split hand label when player holds 2+ split hands (`1` -> `H1`, `2` -> `H2`). */
  splitHandNumber?: number;
  splitTotalHands?: number;
}): ActionStatementSpec {
  const who = params.isDealer ? 'DEALER' : cleanSpeakerUpper(params.actorName, 9);
  const isYou = params.actorSeatId === 'human';
  const tot = params.totalLabel ?? '';
  const handTag =
    params.splitHandNumber && (params.splitTotalHands ?? 1) > 1
      ? ` H${params.splitHandNumber}`
      : '';
  const cLabel = params.card ? formatStatementCard(params.card) : '';
  let headline: string;
  let tone: ActionStatementTone = 'cobalt';
  let outcomeKind: ActionStatementOutcomeKind = 'play';
  let triggerDiagonalSplit = false;

  switch (params.actionKind) {
    case 'BLACKJACK':
      headline = `${who}${handTag}: BLACKJACK! (21)`;
      tone = 'emerald';
      outcomeKind = 'win';
      triggerDiagonalSplit = true;
      break;
    case 'BUST':
      headline = tot
        ? `${who}${handTag} ${isYou ? 'BUST' : 'BUSTS'} (${tot})`
        : `${who}${handTag} ${isYou ? 'BUST' : 'BUSTS'}!`;
      tone = 'crimson';
      outcomeKind = params.isDealer ? 'win' : 'loss';
      triggerDiagonalSplit = true;
      break;
    case 'DOUBLE_FLIP':
      if (tot && Number.parseInt(tot, 10) > 21) {
        headline = cLabel ? `DOUBLE BUST: ${cLabel} (${tot})` : `DOUBLE BUST (${tot})`;
        tone = 'crimson';
        outcomeKind = 'loss';
      } else {
        headline =
          cLabel && tot
            ? `DOUBLE FLIP: ${cLabel} → ${tot}`
            : cLabel
              ? `DOUBLE FLIP: ${cLabel}`
              : `DOUBLE FLIP → ${tot}`;
        tone = tot === '21' ? 'emerald' : 'gold';
        outcomeKind = 'special';
      }
      triggerDiagonalSplit = true;
      break;
    case 'REVEAL':
      headline = tot ? `DEALER FLIPS → ${tot}` : `DEALER REVEALS`;
      tone = 'gold';
      outcomeKind = 'special';
      triggerDiagonalSplit = true;
      break;
    case 'PEEK_SAFE':
      headline = 'DEALER PEEKS — NO 21';
      tone = 'cobalt';
      outcomeKind = 'play';
      triggerDiagonalSplit = false;
      break;
    case 'HIT':
      headline = tot
        ? `${who}${handTag} ${isYou ? 'HIT' : 'HITS'} → ${tot}`
        : `${who}${handTag} ${isYou ? 'HIT' : 'HITS'}`;
      tone = params.isDealer ? 'gold' : 'cobalt';
      break;
    case 'STAND':
      headline = tot
        ? `${who}${handTag} ${isYou ? 'STAND' : 'STANDS'} · ${tot}`
        : `${who}${handTag} ${isYou ? 'STAND' : 'STANDS'}`;
      tone = 'cobalt';
      break;
    case 'DOUBLE':
      headline = tot
        ? `${who}${handTag} ${isYou ? 'DOUBLE' : 'DOUBLES'} → ${tot}`
        : `${who}${handTag} ${isYou ? 'DOUBLE' : 'DOUBLES'} DOWN!`;
      tone = 'gold';
      outcomeKind = 'bet';
      break;
    case 'SPLIT':
      headline = `${who} ${isYou ? 'SPLIT' : 'SPLITS'} PAIR`;
      tone = 'gold';
      outcomeKind = 'special';
      break;
    case 'INSURANCE':
      headline = `${who} ${isYou ? 'TAKE' : 'TAKES'} INSURANCE`;
      tone = 'gold';
      outcomeKind = 'bet';
      break;
    case 'EVEN_MONEY':
      headline = `${who} ${isYou ? 'TAKE' : 'TAKES'} EVEN MONEY`;
      tone = 'emerald';
      outcomeKind = 'win';
      break;
    case 'DECLINE_INSURANCE':
      headline = `${who} ${isYou ? 'DECLINE' : 'DECLINES'} INSURANCE`;
      tone = 'cobalt';
      outcomeKind = 'play';
      break;
    case 'SURRENDER':
    default:
      headline = `${who}${handTag} ${isYou ? 'SURRENDER' : 'SURRENDERS'}`;
      tone = 'crimson';
      outcomeKind = 'loss';
      break;
  }

  return createActionStatement({
    seq: params.seq,
    gameId: 'blackjack',
    headline,
    actorSeatId: params.actorSeatId,
    actorName: params.isDealer ? 'Dealer' : params.actorName,
    actorMascotId: params.actorMascotId,
    targetSeatId: params.isDealer ? 'human' : 'dealer',
    cardLabel: cLabel || undefined,
    outcomeKind,
    phase:
      params.actionKind === 'BUST' ||
      params.actionKind === 'BLACKJACK' ||
      params.actionKind === 'DOUBLE_FLIP'
        ? 'result'
        : 'action',
    tone,
    triggerDiagonalSplit,
    durationMs:
      params.actionKind === 'PEEK_SAFE'
        ? 1150
        : triggerDiagonalSplit
          ? 2050
          : 1650,
  });
}

export function buildHeartsActionStatement(params: {
  seq: number;
  actorSeatId: string;
  actorName: string;
  actorMascotId?: MascotId | null;
  targetSeatId?: string | null;
  targetName?: string | null;
  card?: Card;
  heartsBroken?: boolean;
  /** True ONLY in the Jack-of-Diamonds (-10) variant — Classic Hearts scores J♦ as 0! */
  isJackDiamondsVariant?: boolean;
  trickWinnerName?: string;
  trickPoints?: number;
  specialEvent?: 'PASS_EXCHANGE' | 'TRAM_CLAIM' | 'SHOOT_THE_MOON';
  passDirection?: 'left' | 'right' | 'across';
}): ActionStatementSpec {
  const actorU = cleanSpeakerUpper(params.actorName, 9);
  const isYou = params.actorSeatId === 'human';
  if (params.specialEvent === 'SHOOT_THE_MOON') {
    return createActionStatement({
      seq: params.seq,
      gameId: 'hearts',
      headline: `${actorU} SHOT THE MOON!`,
      actorSeatId: params.actorSeatId,
      actorName: params.actorName,
      actorMascotId: params.actorMascotId,
      targetSeatId: params.targetSeatId,
      targetName: params.targetName,
      outcomeKind: isYou ? 'win' : 'special',
      phase: 'result',
      tone: isYou ? 'emerald' : 'crimson',
      triggerDiagonalSplit: true,
      durationMs: 2600,
    });
  }
  if (params.specialEvent === 'TRAM_CLAIM') {
    return createActionStatement({
      seq: params.seq,
      gameId: 'hearts',
      headline: `${actorU} ${isYou ? 'CLAIM' : 'CLAIMS'} ALL TRICKS!`,
      actorSeatId: params.actorSeatId,
      actorName: params.actorName,
      actorMascotId: params.actorMascotId,
      outcomeKind: 'win',
      phase: 'result',
      tone: 'emerald',
      triggerDiagonalSplit: true,
      durationMs: 2200,
    });
  }
  if (params.specialEvent === 'PASS_EXCHANGE') {
    const dirU = (params.passDirection ?? 'left').toUpperCase();
    return createActionStatement({
      seq: params.seq,
      gameId: 'hearts',
      headline: `PASSED 3 CARDS ${dirU}`,
      actorSeatId: params.actorSeatId,
      actorName: params.actorName,
      actorMascotId: params.actorMascotId,
      targetSeatId: params.targetSeatId,
      targetName: params.targetName,
      outcomeKind: 'special',
      phase: 'action',
      tone: 'gold',
      triggerDiagonalSplit: false,
      durationMs: 1750,
    });
  }
  if (params.trickWinnerName !== undefined) {
    const winU = cleanSpeakerUpper(params.trickWinnerName, 9);
    const pts = params.trickPoints ?? 0;
    const ptsTag = pts > 0 ? ` (+${pts})` : pts < 0 ? ` (${pts})` : '';
    const verb = winU === 'YOU' ? 'win' : 'wins';
    return createActionStatement({
      seq: params.seq,
      gameId: 'hearts',
      headline: `${winU} ${verb} trick${ptsTag}`,
      actorSeatId: params.actorSeatId,
      actorName: params.trickWinnerName,
      actorMascotId: params.actorMascotId,
      targetSeatId: params.targetSeatId,
      targetName: params.targetName,
      outcomeKind: pts > 0 ? 'loss' : 'win',
      phase: 'result',
      tone: pts >= 13 ? 'crimson' : pts > 0 ? 'gold' : 'emerald',
      triggerDiagonalSplit: pts >= 4 || pts < 0,
      durationMs: pts >= 13 ? 2350 : 1800,
    });
  }
  const cLabel = params.card ? formatStatementCard(params.card) : '';
  const isQSpade = params.card?.suit === 'spades' && params.card?.rank === 12;
  const isJDiamond =
    Boolean(params.isJackDiamondsVariant) &&
    params.card?.suit === 'diamonds' &&
    params.card?.rank === 11;
  const verb = isYou ? 'play' : 'plays';
  let headline: string;
  if (isQSpade) {
    headline = `${actorU} ${isYou ? 'DROP' : 'DROPS'} Q♠ · +13 PENALTY!`;
  } else if (params.heartsBroken) {
    headline = `HEARTS BROKEN! (${cLabel})`;
  } else if (isJDiamond) {
    headline = `${actorU} ${verb} J♦ (-10)`;
  } else {
    headline = `${actorU} ${verb} ${cLabel}`.trim();
  }
  return createActionStatement({
    seq: params.seq,
    gameId: 'hearts',
    headline,
    actorSeatId: params.actorSeatId,
    actorName: params.actorName,
    actorMascotId: params.actorMascotId,
    targetSeatId: params.targetSeatId,
    targetName: params.targetName,
    cardLabel: cLabel || undefined,
    outcomeKind: isQSpade || params.heartsBroken || isJDiamond ? 'special' : 'play',
    phase: 'action',
    tone: isQSpade ? 'crimson' : params.heartsBroken ? 'gold' : isJDiamond ? 'emerald' : 'cobalt',
    triggerDiagonalSplit: Boolean(isQSpade || params.heartsBroken || isJDiamond),
    durationMs: isQSpade || params.heartsBroken ? 2250 : 1550,
  });
}

export function buildCrazyEightsActionStatement(params: {
  seq: number;
  actorSeatId: string;
  actorName: string;
  actorMascotId?: MascotId | null;
  targetSeatId?: string | null;
  targetName?: string | null;
  card?: Card;
  declaredWildSuit?: Suit;
  drewCardsCount?: number;
  drawPenaltyStacked?: number;
  cardsLeft?: number;
  passedAfterDraw?: boolean;
  specialRule?: 'QUEEN_SKIP' | 'JACK_REVERSE' | 'DEADLOCK_TIE';
}): ActionStatementSpec {
  const actorU = cleanSpeakerUpper(params.actorName, 9);
  const isYou = params.actorSeatId === 'human';
  if (params.specialRule === 'DEADLOCK_TIE') {
    return createActionStatement({
      seq: params.seq,
      gameId: 'crazy_eights',
      headline: 'DEADLOCK TIE · 0 PTS',
      actorSeatId: params.actorSeatId,
      actorName: params.actorName,
      actorMascotId: params.actorMascotId,
      outcomeKind: 'push',
      phase: 'result',
      tone: 'gold',
      triggerDiagonalSplit: false,
      durationMs: 2200,
    });
  }
  if (params.passedAfterDraw) {
    return createActionStatement({
      seq: params.seq,
      gameId: 'crazy_eights',
      headline: `${actorU} ${isYou ? 'pass' : 'passes'} after draw`,
      actorSeatId: params.actorSeatId,
      actorName: params.actorName,
      actorMascotId: params.actorMascotId,
      outcomeKind: 'play',
      phase: 'action',
      tone: 'cobalt',
      triggerDiagonalSplit: false,
      durationMs: 1500,
    });
  }
  if (params.cardsLeft === 1 && !params.drewCardsCount) {
    const cLabel = params.card ? formatStatementCard(params.card) : undefined;
    return createActionStatement({
      seq: params.seq,
      gameId: 'crazy_eights',
      headline: `${actorU}: 1 CARD LEFT!`,
      actorSeatId: params.actorSeatId,
      actorName: params.actorName,
      actorMascotId: params.actorMascotId,
      targetSeatId: params.targetSeatId,
      targetName: params.targetName,
      cardLabel: cLabel,
      outcomeKind: 'special',
      phase: 'action',
      tone: 'crimson',
      triggerDiagonalSplit: true,
      durationMs: 2150,
    });
  }
  if (params.declaredWildSuit && params.card) {
    const cLabel = formatStatementCard(params.card);
    const verb = isYou ? 'play' : 'plays';
    return createActionStatement({
      seq: params.seq,
      gameId: 'crazy_eights',
      headline: `${actorU} ${verb} ${cLabel} → ${formatStatementSuitUpper(params.declaredWildSuit)}`,
      actorSeatId: params.actorSeatId,
      actorName: params.actorName,
      actorMascotId: params.actorMascotId,
      targetSeatId: params.targetSeatId,
      targetName: params.targetName,
      cardLabel: cLabel,
      outcomeKind: 'special',
      phase: 'action',
      tone: 'gold',
      triggerDiagonalSplit: true,
      durationMs: 2150,
    });
  }
  if (params.drawPenaltyStacked && params.drawPenaltyStacked >= 2 && params.card) {
    const cLabel = formatStatementCard(params.card);
    const verb = isYou ? 'play' : 'plays';
    return createActionStatement({
      seq: params.seq,
      gameId: 'crazy_eights',
      headline: `${actorU} ${verb} ${cLabel} · DRAW +${params.drawPenaltyStacked}!`,
      actorSeatId: params.actorSeatId,
      actorName: params.actorName,
      actorMascotId: params.actorMascotId,
      targetSeatId: params.targetSeatId,
      targetName: params.targetName,
      cardLabel: cLabel,
      outcomeKind: 'special',
      phase: 'action',
      tone: 'crimson',
      triggerDiagonalSplit: true,
      durationMs: 2150,
    });
  }
  if (
    (params.specialRule === 'QUEEN_SKIP' || params.specialRule === 'JACK_REVERSE') &&
    params.card
  ) {
    const cLabel = formatStatementCard(params.card);
    const verb = isYou ? 'play' : 'plays';
    const tag = params.specialRule === 'QUEEN_SKIP' ? 'SKIP!' : 'REVERSE!';
    return createActionStatement({
      seq: params.seq,
      gameId: 'crazy_eights',
      headline: `${actorU} ${verb} ${cLabel} · ${tag}`,
      actorSeatId: params.actorSeatId,
      actorName: params.actorName,
      actorMascotId: params.actorMascotId,
      targetSeatId: params.targetSeatId,
      targetName: params.targetName,
      cardLabel: cLabel,
      outcomeKind: 'special',
      phase: 'action',
      tone: 'gold',
      triggerDiagonalSplit: false,
      durationMs: 2050,
    });
  }
  if (params.drewCardsCount && params.drewCardsCount > 0) {
    const verb = isYou ? 'draw' : 'draws';
    const noun = params.drewCardsCount === 1 ? 'a card' : `${params.drewCardsCount} cards`;
    return createActionStatement({
      seq: params.seq,
      gameId: 'crazy_eights',
      headline: `${actorU} ${verb} ${noun}`,
      actorSeatId: params.actorSeatId,
      actorName: params.actorName,
      actorMascotId: params.actorMascotId,
      outcomeKind: 'play',
      phase: 'action',
      tone: 'cobalt',
      triggerDiagonalSplit: false,
      durationMs: 1550,
    });
  }
  const cLabel = params.card ? formatStatementCard(params.card) : '';
  const verb = isYou ? 'play' : 'plays';
  return createActionStatement({
    seq: params.seq,
    gameId: 'crazy_eights',
    headline: `${actorU} ${verb} ${cLabel}`.trim(),
    actorSeatId: params.actorSeatId,
    actorName: params.actorName,
    actorMascotId: params.actorMascotId,
    cardLabel: cLabel || undefined,
    outcomeKind: 'play',
    phase: 'action',
    tone: 'cobalt',
    triggerDiagonalSplit: false,
    durationMs: 1550,
  });
}

export function buildGinRummyActionStatement(params: {
  seq: number;
  actorSeatId: string;
  actorName: string;
  actorMascotId?: MascotId | null;
  targetSeatId?: string | null;
  targetName?: string | null;
  actionKind:
    | 'DRAW_STOCK'
    | 'DRAW_DISCARD'
    | 'DISCARD'
    | 'PASS_UPCARD'
    | 'KNOCK'
    | 'GIN'
    | 'BIG_GIN'
    | 'UNDERCUT'
    | 'WALL_DRAW';
  card?: Card;
  deadwoodPts?: number;
  layoffCount?: number;
}): ActionStatementSpec {
  const actorU = cleanSpeakerUpper(params.actorName, 9);
  const isYou = params.actorSeatId === 'human';
  const cLabel = params.card ? formatStatementCard(params.card) : '';
  let headline: string;
  let responseHeadline: string | undefined;
  let tone: ActionStatementTone = 'cobalt';
  let outcomeKind: ActionStatementOutcomeKind = 'play';
  let triggerDiagonalSplit = false;

  switch (params.actionKind) {
    case 'WALL_DRAW':
      headline = 'WALL DRAW · 0 PTS';
      tone = 'gold';
      outcomeKind = 'push';
      triggerDiagonalSplit = false;
      break;
    case 'BIG_GIN':
      headline = `BIG GIN! ${actorU} ${isYou ? 'WIN' : 'WINS'}`;
      tone = 'emerald';
      outcomeKind = 'win';
      triggerDiagonalSplit = true;
      break;
    case 'GIN':
      headline = `GIN! ${actorU} ${isYou ? 'WIN' : 'WINS'}`;
      tone = 'emerald';
      outcomeKind = 'win';
      triggerDiagonalSplit = true;
      break;
    case 'UNDERCUT':
      headline = `UNDERCUT! ${actorU} ${isYou ? 'WIN' : 'WINS'} (+25)`;
      if (params.layoffCount && params.layoffCount > 0) {
        responseHeadline = `${params.layoffCount} LAID OFF — UNDERCUT!`;
      }
      tone = 'crimson';
      outcomeKind = 'special';
      triggerDiagonalSplit = true;
      break;
    case 'KNOCK':
      headline =
        params.deadwoodPts !== undefined
          ? `${actorU} ${isYou ? 'KNOCK' : 'KNOCKS'} (${params.deadwoodPts} pts)`
          : `${actorU} ${isYou ? 'KNOCK' : 'KNOCKS'}!`;
      if (params.layoffCount && params.layoffCount > 0) {
        responseHeadline = `${params.layoffCount} LAID OFF AT SHOWDOWN`;
      }
      tone = 'gold';
      outcomeKind = 'special';
      triggerDiagonalSplit = true;
      break;
    case 'DRAW_DISCARD':
      headline = cLabel
        ? `${actorU} ${isYou ? 'take' : 'takes'} ${cLabel}`
        : `${actorU} ${isYou ? 'take' : 'takes'} discard`;
      tone = 'gold';
      triggerDiagonalSplit = false;
      break;
    case 'DISCARD':
      headline = cLabel
        ? `${actorU} ${isYou ? 'discard' : 'discards'} ${cLabel}`
        : `${actorU} ${isYou ? 'discard' : 'discards'}`;
      tone = 'cobalt';
      break;
    case 'PASS_UPCARD':
      headline = `${actorU} ${isYou ? 'pass' : 'passes'} upcard`;
      tone = 'cobalt';
      break;
    case 'DRAW_STOCK':
    default:
      headline = `${actorU} ${isYou ? 'draw' : 'draws'} from stock`;
      tone = 'cobalt';
      break;
  }

  return createActionStatement({
    seq: params.seq,
    gameId: 'gin_rummy',
    headline,
    ...(responseHeadline ? { responseHeadline } : {}),
    actorSeatId: params.actorSeatId,
    actorName: params.actorName,
    actorMascotId: params.actorMascotId,
    targetSeatId: params.targetSeatId,
    targetName: params.targetName,
    cardLabel: cLabel || undefined,
    outcomeKind,
    phase:
      params.actionKind === 'GIN' ||
      params.actionKind === 'BIG_GIN' ||
      params.actionKind === 'WALL_DRAW'
        ? 'result'
        : 'action',
    tone,
    triggerDiagonalSplit,
    durationMs: triggerDiagonalSplit ? 2150 : 1550,
  });
}

export function buildOldMaidPairLayStatement(params: {
  seq: number;
  actorSeatId: string;
  actorName: string;
  actorMascotId?: MascotId | null;
  pairRanks: Rank[];
  actorSafeOut?: boolean;
  stuckWithOldMaid?: boolean;
}): ActionStatementSpec {
  const actorU = cleanSpeakerUpper(params.actorName, 9);
  const isYou = params.actorSeatId === 'human';
  const count = params.pairRanks.length;
  let headline: string;
  let tone: ActionStatementTone = 'emerald';
  let outcomeKind: ActionStatementOutcomeKind = 'play';
  if (params.stuckWithOldMaid) {
    headline = `${actorU} STUCK WITH OLD MAID!`;
    tone = 'crimson';
    outcomeKind = 'loss';
  } else if (params.actorSafeOut) {
    headline = isYou ? 'YOU ARE SAFE! (0 cards)' : `${actorU} IS SAFE! (0 cards)`;
    tone = 'emerald';
    outcomeKind = 'win';
  } else if (count === 1) {
    const rp = RANK_PLURAL_FULL[params.pairRanks[0]];
    headline = `${actorU} ${isYou ? 'lay' : 'lays'} Pair of ${rp}`;
    tone = 'emerald';
    outcomeKind = 'special';
  } else {
    headline = `${actorU} ${isYou ? 'lay' : 'lays'} ${count} pairs!`;
    tone = 'emerald';
    outcomeKind = 'special';
  }
  return createActionStatement({
    seq: params.seq,
    gameId: 'old_maid',
    headline,
    actorSeatId: params.actorSeatId,
    actorName: params.actorName,
    actorMascotId: params.actorMascotId,
    rankLabel: count === 1 ? RANK_PLURAL_FULL[params.pairRanks[0]] : undefined,
    outcomeKind,
    phase: params.actorSafeOut || params.stuckWithOldMaid ? 'result' : 'action',
    tone,
    triggerDiagonalSplit: Boolean(params.actorSafeOut || params.stuckWithOldMaid),
    durationMs: params.actorSafeOut || params.stuckWithOldMaid ? 2300 : 1750,
  });
}

export function buildOldMaidActionStatement(params: {
  seq: number;
  drawerSeatId: string;
  drawerName: string;
  drawerMascotId?: MascotId | null;
  donorSeatId: string;
  donorName: string;
  donorMascotId?: MascotId | null;
  pairedRank?: Rank | null;
  drewOldMaid?: boolean;
  drawerSafeOut?: boolean;
  /** C3 Psychological Bait-Card payoff when a CPU draws from Hero while Hero jutted a bait card! */
  humanBaitOutcome?: 'took_maid_bait' | 'took_bait' | 'dodged_bait_drew_maid' | 'dodged_bait' | null;
}): ActionStatementSpec {
  const drawerU = cleanSpeakerUpper(params.drawerName, 9);
  const donorU = cleanSpeakerUpper(params.donorName, 9);
  const isYou = params.drawerSeatId === 'human';
  const verb = isYou ? 'draw' : 'draws';
  const headline = `${drawerU} ${verb} from ${donorU}`;
  let responseHeadline: string | undefined;
  let tone: ActionStatementTone = 'gold';
  let outcomeKind: ActionStatementOutcomeKind = 'play';

  if (params.humanBaitOutcome === 'took_maid_bait') {
    responseHeadline = `${drawerU} TOOK THE Q♠ BAIT!`;
    tone = 'emerald';
    outcomeKind = 'win';
  } else if (params.humanBaitOutcome === 'dodged_bait_drew_maid') {
    responseHeadline = `${drawerU} DODGED BAIT → Q♠!`;
    tone = 'emerald';
    outcomeKind = 'win';
  } else if (params.drewOldMaid) {
    responseHeadline = `${drawerU} drew the Old Maid!`;
    tone = 'crimson';
    outcomeKind = 'special';
  } else if (params.drawerSafeOut) {
    responseHeadline = isYou ? 'YOU ARE SAFE! (0 cards)' : `${drawerU} IS SAFE! (0 cards)`;
    tone = 'emerald';
    outcomeKind = 'win';
  } else if (params.humanBaitOutcome === 'took_bait') {
    responseHeadline = params.pairedRank
      ? `${drawerU} BIT BAIT · ${RANK_PLURAL_FULL[params.pairedRank]}`
      : `${drawerU} BIT YOUR BAIT!`;
    tone = params.pairedRank ? 'gold' : 'emerald';
    outcomeKind = 'response';
  } else if (params.pairedRank) {
    responseHeadline = `MATCH! Pair of ${RANK_PLURAL_FULL[params.pairedRank]}`;
    tone = 'emerald';
    outcomeKind = 'response';
  } else if (params.humanBaitOutcome === 'dodged_bait') {
    responseHeadline = `${drawerU} DODGED YOUR BAIT!`;
    tone = 'cobalt';
    outcomeKind = 'response';
  }

  return createActionStatement({
    seq: params.seq,
    gameId: 'old_maid',
    headline: responseHeadline ?? headline,
    text: headline,
    responseHeadline,
    actorSeatId: params.drawerSeatId,
    actorName: params.drawerName,
    actorMascotId: params.drawerMascotId,
    targetSeatId: params.donorSeatId,
    targetName: params.donorName,
    targetMascotId: params.donorMascotId,
    rankLabel: params.pairedRank ? RANK_PLURAL_FULL[params.pairedRank] : undefined,
    outcomeKind,
    phase: responseHeadline ? 'response' : 'action',
    tone,
    // Reserve Old Maid Diagonal Split for genuine high-drama draws (Old Maid caught, Safe Out, or CPU-vs-CPU match) — never 20 routine draws!
    triggerDiagonalSplit: Boolean(
      params.drewOldMaid ||
        params.drawerSafeOut ||
        (params.drawerSeatId !== 'human' && params.donorSeatId !== 'human' && Boolean(params.pairedRank)),
    ),
    durationMs: responseHeadline ? 2150 : 1750,
  });
}

export function buildWarActionStatement(params: {
  seq: number;
  winnerSeatId?: string | null;
  winnerName?: string;
  winnerMascotId?: MascotId | null;
  humanCard?: Card;
  cpuCard?: Card;
  isWarDeclared?: boolean;
  warDepth?: number;
  warBurnStep?: { laid: number; total: number };
  warBurnCount?: number;
  warSpoilsCount?: number;
  rivalSeatId?: string;
  rivalName?: string;
  rivalMascotId?: MascotId | null;
  /** C3 Tactical War smart-sacrifice callout when Hero feeds a low card (<=6) to burn rival's Ace/King! */
  isTacticalSacrifice?: boolean;
}): ActionStatementSpec {
  if (params.warBurnStep) {
    const { laid, total } = params.warBurnStep;
    const isFinalBurn = laid >= total;
    return createActionStatement({
      seq: params.seq,
      gameId: 'classic_war',
      headline: isFinalBurn ? `WAR BURN ${laid}/${total} · FLIP NOW!` : `WAR BURN ${laid}/${total}`,
      actorSeatId: 'human',
      actorName: 'You',
      targetSeatId: params.rivalSeatId ?? 'cpu-1',
      targetName: params.rivalName ?? 'Rival',
      targetMascotId: params.rivalMascotId,
      outcomeKind: 'special',
      phase: 'action',
      tone: 'gold',
      triggerDiagonalSplit: false,
      durationMs: 1650,
    });
  }
  if (params.isWarDeclared) {
    const depth = params.warDepth ?? 1;
    const rawTied = params.humanCard ? RANK_PLURAL_FULL[params.humanCard.rank] : '';
    const tiedUpper = rawTied
      ? /^\d/.test(rawTied)
        ? rawTied
        : rawTied.toUpperCase()
      : '';
    // Keep the War clash crest to ONE punchy uppercase line so `.bc-split-crest`
    // never wraps an orphaned "DOWN" onto Line 2 (bottom prompt & CTA already display Burn 1/3).
    const headline =
      depth >= 3
        ? 'TRIPLE WAR!'
        : depth === 2
          ? 'DOUBLE WAR!'
          : tiedUpper
            ? `WAR ON ${tiedUpper}!`
            : 'WAR!';
    return createActionStatement({
      seq: params.seq,
      gameId: 'classic_war',
      headline,
      actorSeatId: params.rivalSeatId ?? 'cpu-1',
      actorName: params.rivalName ?? 'Rival',
      actorMascotId: params.rivalMascotId,
      targetSeatId: 'human',
      targetName: 'You',
      rankLabel: tiedUpper || undefined,
      outcomeKind: 'special',
      phase: 'action',
      tone: 'crimson',
      triggerDiagonalSplit: true,
      durationMs: 2250,
    });
  }
  const winU = cleanSpeakerUpper(params.winnerName ?? 'YOU', 9);
  const isHumanWin = params.winnerSeatId === 'human';
  const hc = params.humanCard ? formatStatementCard(params.humanCard) : '';
  const cc = params.cpuCard ? formatStatementCard(params.cpuCard) : '';
  const rivalU = cleanSpeakerUpper(params.rivalName ?? 'RIVAL', 8);
  let headline: string;
  let responseHeadline: string | undefined;
  if (params.warSpoilsCount && params.warSpoilsCount >= 6) {
    const winCard = isHumanWin ? hc : cc;
    const loseCard = isHumanWin ? cc : hc;
    headline = isHumanWin
      ? winCard && loseCard
        ? `YOU WIN WAR (${winCard}>${loseCard}) · ${params.warSpoilsCount} CARDS`
        : `YOU WIN WAR · ${params.warSpoilsCount} CARDS`
      : winCard && loseCard
        ? `${winU} WINS WAR (${winCard}>${loseCard}) · ${params.warSpoilsCount} CARDS`
        : `${winU} WINS WAR · ${params.warSpoilsCount} CARDS`;
    if (hc && cc) {
      responseHeadline = `YOU ${hc} vs ${rivalU} ${cc}`;
    }
  } else if (params.isTacticalSacrifice && !isHumanWin && hc && cc) {
    headline = `SMART BAIT! BURNED ${rivalU}’S ${cc}`;
    responseHeadline = `Sacrificed ${hc} to clear ${cc}`;
  } else if (hc && cc && params.humanCard && params.cpuCard) {
    const winCard = isHumanWin ? hc : cc;
    const loseCard = isHumanWin ? cc : hc;
    const hiRank = Math.max(params.humanCard.rank, params.cpuCard.rank);
    const loRank = Math.min(params.humanCard.rank, params.cpuCard.rank);
    if (hiRank === 14 && loRank === 13) {
      headline = `${winU} ${isHumanWin ? 'WIN' : 'WINS'} ROYAL! ${winCard} > ${loseCard}`;
    } else if (hiRank >= 12 && hiRank - loRank === 1) {
      headline = `${winU} ${isHumanWin ? 'EDGE' : 'EDGES'} · ${winCard} > ${loseCard}`;
    } else {
      headline = `${winU} ${isHumanWin ? 'WIN' : 'WINS'} · ${winCard} beats ${loseCard}`;
    }
  } else {
    headline = `${winU} ${isHumanWin ? 'WIN' : 'WINS'} ROUND`;
  }
  return createActionStatement({
    seq: params.seq,
    gameId: 'classic_war',
    headline,
    ...(responseHeadline ? { responseHeadline } : {}),
    actorSeatId: params.winnerSeatId ?? 'human',
    actorName: params.winnerName ?? 'You',
    actorMascotId: isHumanWin ? undefined : params.rivalMascotId,
    targetSeatId: isHumanWin ? params.rivalSeatId : 'human',
    targetName: isHumanWin ? params.rivalName : 'You',
    cardLabel: isHumanWin ? hc : cc,
    outcomeKind: isHumanWin ? 'win' : 'loss',
    phase: 'result',
    tone: isHumanWin ? 'emerald' : 'crimson',
    // Reserve War Diagonal Split strictly for War Tie declarations & big War Spoils victories (>= 6 cards)!
    triggerDiagonalSplit: Boolean(params.warSpoilsCount && params.warSpoilsCount >= 6),
    durationMs: params.warSpoilsCount && params.warSpoilsCount >= 6 ? 2400 : 1750,
  });
}

export function buildSettlementActionStatement(params: {
  seq: number;
  gameId: GameId;
  headline: string;
  actorSeatId: string;
  actorName: string;
  actorMascotId?: MascotId | null;
  heroOutcome: 'win' | 'loss' | 'push';
}): ActionStatementSpec {
  return createActionStatement({
    seq: params.seq,
    gameId: params.gameId,
    headline: params.headline,
    actorSeatId: params.actorSeatId,
    actorName: params.actorName,
    actorMascotId: params.actorMascotId,
    targetSeatId: params.actorSeatId === 'human' ? undefined : 'human',
    outcomeKind: params.heroOutcome,
    phase: 'result',
    tone:
      params.heroOutcome === 'win'
        ? 'emerald'
        : params.heroOutcome === 'loss'
          ? 'crimson'
          : 'gold',
    // Never slash diagonally over a Winner Settlement Ceremony — keep clean winner spotlight / overhead felt!
    triggerDiagonalSplit: false,
    durationMs: 2800,
  });
}

// ---------------------------------------------------------------------------
// Silent Non-Verbal Reaction Telemetry Builder (ZERO Voice / ZERO Talking!)
// ---------------------------------------------------------------------------

export interface SilentReactionGameContext {
  gameId: GameId;
  /** Poker: river / all-in pot tension or active aggressor seat. */
  pokerStreet?: 'preflop' | 'flop' | 'turn' | 'river';
  pokerAllInLive?: boolean;
  pokerAggressorSeatId?: string | null;
  /** Old Maid: active donor seat + public tell mood (`honest_flinch` | `bluff_smug` | null) + Final-3 tension. */
  oldMaidDonorSeatId?: string | null;
  oldMaidTellMood?: 'honest_flinch' | 'bluff_smug' | null;
  oldMaidFinalTension?: boolean;
  /** Go Fish: rival seat whose publicly-asked rank matches an active Hero ask/pressure or active asker to Hero. */
  goFishAskerSeatId?: string | null;
  goFishHookArmed?: boolean;
  goFishPublicMemoryAlertSeatId?: string | null;
  /** Hearts: Q♠ still live & moon-threat rival seat. */
  heartsMoonThreatSeatId?: string | null;
  heartsQueenLive?: boolean;
  /** Gin Rummy: stock <= 8 knock-danger zone. */
  ginLowStockZone?: boolean;
  /** Crazy Eights: seat at 1 card left OR stacked draw penalty >= 2. */
  crazyOneCardSeatId?: string | null;
  crazyDrawPenaltyLive?: boolean;
  /** Blackjack: dealer strong upcard / stiff 12-16 tension or dealer busted. */
  blackjackStiffTension?: boolean;
  blackjackDealerBusted?: boolean;
  /** Classic War: active war depth (`>= 1`) or rival card delta vs human. */
  warDepth?: number;
  warRivalLeadCards?: number;
  /** Stage 5 #13: Resolved War 4th-card winner seat while spoils hold on felt awaiting tap-to-collect! */
  warFourthRevealWinnerId?: string | null;
  /** Stage 5 #12: Active physical card-laydown reveal actor seat (locks every rival's eyes onto the felt!). */
  laydownActorSeatId?: string | null;
  /** Stage 5 #15: Settled hand outcome (winner seat + Hero win/loss/push) driving authentic Result-Stage reactions! */
  settledOutcome?: {
    winnerSeatId: string | null;
    heroOutcome: 'win' | 'loss' | 'push' | 'spectator';
  } | null;
}

export interface SilentReactionBuildInput {
  rivals: ReadonlyArray<{
    playerId: string;
    mascotId?: MascotId;
    seatDeparted?: boolean;
    isFolded?: boolean;
    isActiveTurn?: boolean;
    heartRateBpm?: number;
    handCount?: number;
  }>;
  actionStatement?: ActionStatementSpec | null;
  isHumanTurn: boolean;
  isTankSpot?: boolean;
  activeActorSeatId?: string | null;
  gameContext?: SilentReactionGameContext;
  /** Deterministic turn seed for subtle natural hover micro-hesitation variance. */
  rngSeed: number;
}

/**
 * Species-calibrated silent non-verbal temperament (strictly public-state driven, ZERO peeking, ZERO voice):
 * - Cool sharks (`vesper` Cleo, `chameleon` Camille, `bramwell` Hector): high sweat threshold, crisp `smug`/`focus`.
 * - Zero-poker-face / exuberant (`clover` Sunny, `rocco` Jinx, `barnaby` Gus): quick `grin`/`surprise`, brisk hover.
 * - Deliberate Rock (`aldous` Shelldon, `mochi` Hank): measured slower micro-hesitation (`340–480ms`).
 */
const SPECIES_SILENT_PROFILE: Readonly<
  Record<
    MascotId,
    {
      sweatBpm: number;
      winExpr: SilentReactionExpression;
      hoverMinMs: number;
      hoverSpanMs: number;
    }
  >
> = {
  vesper: { sweatBpm: 116, winExpr: 'smug', hoverMinMs: 260, hoverSpanMs: 170 },
  chameleon: { sweatBpm: 118, winExpr: 'smug', hoverMinMs: 280, hoverSpanMs: 170 },
  bramwell: { sweatBpm: 112, winExpr: 'focus', hoverMinMs: 310, hoverSpanMs: 165 },
  peacock: { sweatBpm: 108, winExpr: 'smug', hoverMinMs: 260, hoverSpanMs: 185 },
  mochi: { sweatBpm: 108, winExpr: 'smug', hoverMinMs: 330, hoverSpanMs: 145 },
  aldous: { sweatBpm: 114, winExpr: 'focus', hoverMinMs: 350, hoverSpanMs: 130 },
  pip: { sweatBpm: 102, winExpr: 'grin', hoverMinMs: 230, hoverSpanMs: 150 },
  barnaby: { sweatBpm: 100, winExpr: 'grin', hoverMinMs: 230, hoverSpanMs: 175 },
  rocco: { sweatBpm: 104, winExpr: 'grin', hoverMinMs: 220, hoverSpanMs: 120 },
  clover: { sweatBpm: 98, winExpr: 'grin', hoverMinMs: 220, hoverSpanMs: 130 },
};

function computeSpeciesHoverMs(mascotId: MascotId | undefined, rngSeed: number, idx: number): number {
  const prof = mascotId ? SPECIES_SILENT_PROFILE[mascotId] : undefined;
  const minMs = prof?.hoverMinMs ?? 220;
  const span = Math.max(40, Math.min(480 - minMs, prof?.hoverSpanMs ?? 240));
  const jitter = (((rngSeed ^ ((idx + 1) * 2654435761)) >>> 0) % (span + 1));
  return Math.max(220, Math.min(480, minMs + jitter));
}

export function buildSilentReactions(input: SilentReactionBuildInput): SilentReactionTelemetry[] {
  const out: SilentReactionTelemetry[] = [];
  const stmt = input.actionStatement;
  const ctx = input.gameContext;
  for (let i = 0; i < input.rivals.length; i += 1) {
    const r = input.rivals[i];
    if (r.seatDeparted) continue;

    const sp = r.mascotId ? SPECIES_SILENT_PROFILE[r.mascotId] : undefined;
    const sweatThreshold = sp?.sweatBpm ?? 105;
    const winExpr: SilentReactionExpression = sp?.winExpr ?? 'smug';

    let expression: SilentReactionExpression = 'neutral';
    let glanceTarget: SilentReactionGlanceTarget = 'table_pot';
    let targetSeatId: string | null | undefined = undefined;
    let hoverMicroHesitationMs: number | undefined = undefined;

    const isActor =
      (stmt && stmt.actorSeatId === r.playerId) ||
      (!input.isHumanTurn && input.activeActorSeatId === r.playerId);
    const isTarget = Boolean(stmt && stmt.targetSeatId === r.playerId);
    const highPulse = (r.heartRateBpm ?? 72) >= sweatThreshold;

    if (r.isFolded && !ctx?.settledOutcome) {
      expression = 'neutral';
      const watchId =
        ctx?.pokerAggressorSeatId && ctx.pokerAggressorSeatId !== r.playerId && ctx.pokerAggressorSeatId !== 'human'
          ? ctx.pokerAggressorSeatId
          : stmt?.actorSeatId && stmt.actorSeatId !== r.playerId && stmt.actorSeatId !== 'human' && stmt.actorSeatId !== 'dealer'
            ? stmt.actorSeatId
            : undefined;
      glanceTarget = watchId ? 'target_rival' : 'table_pot';
      if (watchId) targetSeatId = watchId;
    } else if (ctx?.settledOutcome) {
      // Stage 5 #15: Authentic Result-Stage physical reaction & eye-gaze lock across ALL 8 games!
      const so = ctx.settledOutcome;
      if (so.winnerSeatId === r.playerId) {
        expression = winExpr;
        glanceTarget = 'player';
      } else if (so.heroOutcome === 'win') {
        expression = r.isFolded ? 'surprise' : highPulse ? 'sweat' : 'flinch';
        glanceTarget = 'table_pot';
      } else if (so.heroOutcome === 'push') {
        expression = 'focus';
        glanceTarget = 'table_pot';
      } else {
        expression = r.isFolded ? 'neutral' : 'surprise';
        glanceTarget =
          so.winnerSeatId && so.winnerSeatId !== 'human' && so.winnerSeatId !== 'dealer'
            ? 'target_rival'
            : 'table_pot';
        if (glanceTarget === 'target_rival') targetSeatId = so.winnerSeatId;
      }
    } else if (ctx?.warFourthRevealWinnerId) {
      // Stage 5 #13: Live War 4th-Card Split Reveal & Face-Up Spoils reaction!
      if (ctx.warFourthRevealWinnerId === r.playerId) {
        expression = winExpr;
        glanceTarget = 'player';
      } else {
        expression = 'flinch';
        glanceTarget = 'table_pot';
      }
    } else if (ctx?.laydownActorSeatId) {
      // Stage 5 #12: Physical Card-Laydown Overhead Reveal — every rival locks eyes onto the laid cards!
      if (ctx.laydownActorSeatId === r.playerId) {
        expression = winExpr;
        glanceTarget = 'table_pot';
      } else {
        expression = ctx.laydownActorSeatId === 'human' ? 'surprise' : 'focus';
        glanceTarget = 'table_pot';
      }
    } else if (ctx?.gameId === 'old_maid' && ctx.oldMaidDonorSeatId === r.playerId && input.isHumanTurn) {
      // Old Maid donor facing Hero's hover/pluck: silent physical tell or Final-2 sweat!
      if (ctx.oldMaidTellMood === 'honest_flinch') {
        expression = 'flinch';
        glanceTarget = 'player';
        hoverMicroHesitationMs = computeSpeciesHoverMs(r.mascotId, input.rngSeed, i);
      } else if (ctx.oldMaidTellMood === 'bluff_smug') {
        expression = winExpr;
        glanceTarget = 'player';
      } else if (ctx.oldMaidFinalTension || (r.handCount ?? 4) <= 2) {
        expression = highPulse ? 'sweat' : 'focus';
        glanceTarget = 'player';
        hoverMicroHesitationMs = computeSpeciesHoverMs(r.mascotId, input.rngSeed, i);
      } else {
        expression = 'focus';
        glanceTarget = 'player';
      }
    } else if (ctx?.gameId === 'go_fish' && ctx.goFishAskerSeatId) {
      if (ctx.goFishAskerSeatId === r.playerId) {
        expression = ctx.goFishHookArmed ? winExpr : 'focus';
        glanceTarget = 'player';
      } else {
        expression = ctx.goFishHookArmed ? 'surprise' : 'focus';
        glanceTarget = 'target_rival';
        targetSeatId = ctx.goFishAskerSeatId;
      }
    } else if (ctx?.gameId === 'crazy_eights' && ctx.crazyOneCardSeatId) {
      if (ctx.crazyOneCardSeatId === r.playerId) {
        expression = winExpr;
        glanceTarget = 'player';
      } else {
        expression = 'sweat';
        glanceTarget = ctx.crazyOneCardSeatId === 'human' ? 'player' : 'target_rival';
        if (ctx.crazyOneCardSeatId !== 'human') targetSeatId = ctx.crazyOneCardSeatId;
      }
    } else if (ctx?.gameId === 'hearts' && ctx.heartsMoonThreatSeatId && !stmt?.headline.includes('Q♠')) {
      if (ctx.heartsMoonThreatSeatId === r.playerId) {
        expression = winExpr;
        glanceTarget = 'table_pot';
      } else {
        expression = 'sweat';
        glanceTarget = ctx.heartsMoonThreatSeatId === 'human' ? 'player' : 'target_rival';
        if (ctx.heartsMoonThreatSeatId !== 'human') targetSeatId = ctx.heartsMoonThreatSeatId;
      }
    } else if (ctx?.gameId === 'blackjack' && ctx.blackjackDealerBusted) {
      expression = 'grin';
      glanceTarget = 'table_pot';
    } else if (ctx?.gameId === 'classic_war' && (ctx.warDepth ?? 0) >= 1) {
      expression = highPulse ? 'sweat' : 'focus';
      glanceTarget = 'table_pot';
      hoverMicroHesitationMs = computeSpeciesHoverMs(r.mascotId, input.rngSeed, i);
    } else if (isActor) {
      if (stmt?.outcomeKind === 'win' || stmt?.tone === 'emerald') {
        expression = winExpr;
        glanceTarget = stmt.targetSeatId === 'human' ? 'player' : 'table_pot';
      } else if (stmt?.outcomeKind === 'loss' || (stmt?.outcomeKind === 'special' && stmt.tone === 'crimson')) {
        expression = 'flinch';
        glanceTarget = 'table_pot';
      } else if (stmt?.outcomeKind === 'ask') {
        expression = 'focus';
        glanceTarget = stmt.targetSeatId === 'human' ? 'player' : 'target_rival';
        if (glanceTarget === 'target_rival') targetSeatId = stmt.targetSeatId;
      } else if (
        input.isTankSpot ||
        highPulse ||
        ctx?.pokerAllInLive ||
        (ctx?.gameId === 'poker_holdem' && ctx.pokerStreet === 'river') ||
        ctx?.ginLowStockZone ||
        ctx?.crazyDrawPenaltyLive ||
        ctx?.blackjackStiffTension
      ) {
        expression = 'sweat';
        glanceTarget = ctx?.pokerAllInLive || ctx?.pokerStreet === 'river' ? 'table_pot' : 'own_hand';
        hoverMicroHesitationMs = computeSpeciesHoverMs(r.mascotId, input.rngSeed, i);
      } else {
        expression = 'focus';
        glanceTarget = 'own_hand';
      }
    } else if (isTarget) {
      if (stmt?.outcomeKind === 'ask') {
        expression = 'focus';
        glanceTarget = 'own_hand';
      } else if (stmt?.tone === 'crimson' || stmt?.outcomeKind === 'loss') {
        expression = 'flinch';
        glanceTarget = stmt.actorSeatId === 'human' ? 'player' : 'target_rival';
        if (glanceTarget === 'target_rival') targetSeatId = stmt.actorSeatId;
      } else if (stmt?.tone === 'emerald') {
        expression = 'surprise';
        glanceTarget = stmt.actorSeatId === 'human' ? 'player' : 'target_rival';
        if (glanceTarget === 'target_rival') targetSeatId = stmt.actorSeatId;
      } else {
        expression = highPulse ? 'sweat' : 'focus';
        glanceTarget = stmt?.actorSeatId === 'human' ? 'player' : 'target_rival';
        if (glanceTarget === 'target_rival') targetSeatId = stmt?.actorSeatId;
      }
    } else if (input.isHumanTurn) {
      if (ctx?.gameId === 'go_fish' && ctx.goFishPublicMemoryAlertSeatId === r.playerId) {
        expression = 'focus';
        glanceTarget = 'player';
      } else if (ctx?.gameId === 'gin_rummy' && ctx.ginLowStockZone) {
        expression = 'sweat';
        glanceTarget = 'own_hand';
        hoverMicroHesitationMs = computeSpeciesHoverMs(r.mascotId, input.rngSeed, i);
      } else if (ctx?.gameId === 'poker_holdem' && ctx.pokerAggressorSeatId === r.playerId) {
        expression = winExpr;
        glanceTarget = 'player';
      } else if (ctx?.gameId === 'blackjack' && ctx.blackjackStiffTension) {
        expression = highPulse ? 'sweat' : 'focus';
        glanceTarget = 'table_pot';
      } else if (ctx?.gameId === 'classic_war' && (ctx.warRivalLeadCards ?? 0) >= 8) {
        expression = winExpr;
        glanceTarget = 'player';
      } else {
        expression = highPulse ? 'sweat' : 'neutral';
        glanceTarget = 'player';
      }
    } else if (stmt && stmt.actorSeatId !== 'human' && stmt.actorSeatId !== 'dealer') {
      expression = stmt.tone === 'crimson' ? 'surprise' : stmt.tone === 'emerald' ? 'grin' : 'neutral';
      glanceTarget = 'target_rival';
      targetSeatId = stmt.actorSeatId;
    }

    out.push({
      seatId: r.playerId,
      ...(r.mascotId ? { mascotId: r.mascotId } : {}),
      expression,
      glanceTarget,
      ...(hoverMicroHesitationMs !== undefined ? { hoverMicroHesitationMs } : {}),
      ...(targetSeatId !== undefined ? { targetSeatId } : {}),
    });
  }
  return out;
}
