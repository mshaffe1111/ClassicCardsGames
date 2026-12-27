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
  type GoFishExchangeBeatMeta,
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
  /** Stage 6 exact card IDs for +14mm arrival lift & golden rim glow. */
  highlightCardIds?: string[];
  /** Stage 6 inline visual card chips for 20–24px Hero Action Stage Plaque. */
  inlineCardLabels?: string[];
  /** Stage 6 difficulty-weighted non-robotic pre-action think budget (`750–1,950ms`). */
  naturalThinkMs?: number;
  /** Stage 6 calm post-action stillness hold (`1,350–1,850ms+`). */
  postActionHoldMs?: number;
  /** Stage 6 exact Go Fish 2-Beat exchange metadata (`Asker -> Target`, ZERO bounce-back!). */
  goFishExchange?: GoFishExchangeBeatMeta;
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
  const durationMs = Math.max(950, Math.round(input.durationMs ?? 1950));
  const postActionHoldMs = Math.max(
    950,
    Math.round(input.postActionHoldMs ?? Math.min(2200, Math.max(1450, durationMs - 200))),
  );
  const highlightCardIds =
    input.highlightCardIds && input.highlightCardIds.length > 0
      ? [...input.highlightCardIds]
      : undefined;
  const inlineCardLabels =
    input.inlineCardLabels && input.inlineCardLabels.length > 0
      ? [...input.inlineCardLabels]
      : input.cardLabel
        ? input.cardLabel.split(/\s+/).filter(Boolean)
        : undefined;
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
    ...(highlightCardIds ? { highlightCardIds } : {}),
    ...(inlineCardLabels ? { inlineCardLabels } : {}),
    ...(input.naturalThinkMs !== undefined ? { naturalThinkMs: Math.round(input.naturalThinkMs) } : {}),
    postActionHoldMs,
    ...(input.goFishExchange ? { goFishExchange: input.goFishExchange } : {}),
    outcomeKind: input.outcomeKind,
    phase,
    tone,
    triggerDiagonalSplit: Boolean(input.triggerDiagonalSplit),
    durationMs,
  };
}

// ---------------------------------------------------------------------------
// Per-Game Crisp Statement Builders (ALL 8 Games — Zero Word Salad!)
// ---------------------------------------------------------------------------

function formatRankPluralShout(rank: Rank): string {
  const full = RANK_PLURAL_FULL[rank];
  return /^\d/.test(full) ? full : full.toUpperCase();
}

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
  const rankFull = formatRankPluralShout(params.rank);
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
        `HOOK ×2! ${actorU} ▸ YOU: "${rankFull}?"`,
        `HOOK ×2! ${actorU} ▸ YOU: ${rankShort}?`,
      ]);
    } else if (params.isHumanAsking) {
      headline = pickFit([
        `HOOK ×2! YOU ▸ ${targetU}: "${rankFull}?"`,
        `HOOK ×2! YOU ▸ ${targetU}: ${rankShort}?`,
      ]);
    } else {
      headline = pickFit([
        `HOOK ×2! ${actorU} ▸ ${targetU}: "${rankFull}?"`,
        `HOOK ×2! ${actorU} ▸ ${targetU}: ${rankShort}?`,
      ]);
    }
  } else if (params.isAskingHuman) {
    headline = pickFit([
      `${actorU}: "GOT ANY ${rankFull}?"`,
      `${actorU}: "${rankFull}?"`,
    ]);
  } else if (params.isHumanAsking) {
    headline = pickFit([
      `"${targetU}, GOT ANY ${rankFull}?"`,
      `${targetU}, GOT ANY ${rankShort}?`,
      `YOU ▸ ${targetU}: "${rankShort}?"`,
    ]);
  } else {
    headline = pickFit([
      `${actorU} ▸ ${targetU}: "GOT ANY ${rankFull}?"`,
      `${actorU} ▸ ${targetU}: "${rankFull}?"`,
      `${actorU} ▸ ${targetU}: "${rankShort}?"`,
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
    inlineCardLabels: [RANK_SHORT[params.rank]],
    goFishExchange: {
      beat: 'ask',
      askerSeatId: params.actorSeatId,
      targetSeatId: params.targetSeatId,
      askedRank: params.rank,
      transferredCards: [],
      wentFishing: false,
      isAskingHuman: params.isAskingHuman,
    },
    outcomeKind: 'ask',
    phase: 'action',
    tone: params.callHook ? 'crimson' : 'gold',
    // Stage 6 Law 1 & Law 2: Routine CPU-vs-CPU asks use clean 2-Beat `0°` Asker -> Target single cut
    // (ZERO diagonal split ping-pong!). Only high-stakes Hook ×2 calls on non-Hero-reply trigger diagonal split!
    triggerDiagonalSplit: Boolean(params.callHook && !params.isAskingHuman),
    durationMs: params.isAskingHuman ? 2800 : 1900,
    postActionHoldMs: params.isAskingHuman ? 2400 : 1850,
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
  /** Stage 6 exact transferred cards for face-up flight, inline chips & arrival glow! */
  transferredCards?: Card[];
  meldFormedKind?: 'book' | 'trio' | 'cap_fourth' | null;
  meldRank?: Rank;
  hookOutcome?: 'win' | 'loss' | null;
  hookDeltaPts?: number;
  /** True when the asker successfully sniped a rank the responder publicly asked for earlier in the match (zero peeking). */
  isMemorySnipe?: boolean;
  /** Stage 9: True when the asker missed (`Go Fish!`) and immediately fished their asked rank out of the Pond ("MATCH! <ASKER> GOES AGAIN!"). */
  fishedWish?: boolean;
}): ActionStatementSpec {
  const rankFull = RANK_PLURAL_FULL[params.rank];
  const rankSing = RANK_SHORT[params.rank];
  const respU = cleanSpeakerUpper(params.responderName, 9);
  const isMiss = params.cardsGivenCount <= 0;
  const movedCards = params.transferredCards ?? [];
  const cardBadges = movedCards.map(formatStatementCard);
  const highlightCardIds = movedCards.map((c) => c.id);
  let headline: string;
  if (isMiss) {
    if (params.hookOutcome === 'loss') {
      headline = `HOOK ×2 BUST! ${respU}: "GO FISH!"`;
    } else {
      headline = `${respU}: "GO FISH!"`;
    }
  } else if (params.cardsGivenCount === 1) {
    if (params.hookOutcome === 'win') {
      headline = `HOOK ×2 HIT! ${respU}: "HERE’S ONE ${rankSing}."`;
    } else if (params.isMemorySnipe) {
      headline = `SNIPED! ${respU}: "HERE’S ONE ${rankSing}."`;
    } else {
      headline = `${respU}: "HERE’S ONE ${rankSing}."`;
    }
  } else {
    const word = (COUNT_WORDS[params.cardsGivenCount] ?? String(params.cardsGivenCount)).toUpperCase();
    const rankShout = formatRankPluralShout(params.rank);
    if (params.hookOutcome === 'win') {
      headline = `HOOK ×2 HIT! ${respU}: "HERE’S ${word} ${rankShout}."`;
    } else if (params.isMemorySnipe) {
      headline = `SNIPED! ${respU}: "HERE’S ${word} ${rankShout}."`;
    } else {
      headline = `${respU}: "HERE’S ${word} ${rankShout}."`;
    }
  }
  let responseHeadline: string | undefined;
  if (params.hookOutcome === 'win' && params.hookDeltaPts) {
    responseHeadline = `HOOK ×2 WON! (+${params.hookDeltaPts})`;
  } else if (params.hookOutcome === 'loss') {
    const pen = params.hookDeltaPts ? Math.abs(params.hookDeltaPts) : 20;
    responseHeadline = `HOOK ×2 BUST! (-${pen})`;
  } else if (params.meldFormedKind === 'book') {
    const mr = formatRankPluralShout(params.meldRank ?? params.rank);
    responseHeadline = `BOOK! FOUR ${mr}!`;
  } else if (params.meldFormedKind === 'trio') {
    const mr = formatRankPluralShout(params.meldRank ?? params.rank);
    responseHeadline = `TRIO! THREE ${mr}!`;
  } else if (params.meldFormedKind === 'cap_fourth') {
    const mr = formatRankPluralShout(params.meldRank ?? params.rank);
    responseHeadline = `CAPPED! FOUR ${mr}!`;
  } else if (isMiss && params.fishedWish) {
    const askerU = cleanSpeakerUpper(params.askerName, 9);
    responseHeadline = askerU === 'YOU' ? 'MATCH! YOU GO AGAIN!' : `MATCH! ${askerU} GOES AGAIN!`;
  } else if (!isMiss && params.isMemorySnipe) {
    responseHeadline = 'MEMORY SNIPE!';
  }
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
    cardLabel: cardBadges.length > 0 ? cardBadges.join(' ') : undefined,
    highlightCardIds,
    inlineCardLabels: cardBadges.length > 0 ? cardBadges : undefined,
    goFishExchange: {
      beat: isMiss ? 'reply_miss' : 'reply_hit',
      askerSeatId: params.askerSeatId,
      targetSeatId: params.responderSeatId,
      askedRank: params.rank,
      transferredCards: movedCards,
      wentFishing: isMiss,
      isAskingHuman: params.responderSeatId === 'human',
    },
    outcomeKind:
      params.hookOutcome === 'loss'
        ? 'loss'
        : params.hookOutcome === 'win' ||
            params.meldFormedKind ||
            (isMiss && params.fishedWish) ||
            (!isMiss && params.isMemorySnipe)
          ? 'special'
          : 'response',
    phase: 'response',
    tone:
      params.hookOutcome === 'loss'
        ? 'crimson'
        : isMiss && params.fishedWish
          ? 'gold'
          : isMiss
            ? 'cobalt'
            : 'emerald',
    // Stage 6 Law 1 & Law 2: Beat 2 makes ONE clean straight-on cut to Responder (ZERO diagonal split unless Hook ×2)!
    triggerDiagonalSplit: Boolean(params.hookOutcome),
    durationMs: responseHeadline ? 2350 : 2000,
    postActionHoldMs: responseHeadline ? 2100 : 1950,
  });
}

export function buildGoFishPondStatement(params: {
  seq: number;
  actorSeatId: string;
  actorName: string;
  actorMascotId?: MascotId | null;
  targetSeatId?: string | null;
  targetName?: string | null;
  drawnCard?: Card;
  meldCards?: Card[];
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
    const capVerb = isYou ? 'CAP' : 'CAPS';
    const ptsSuffix = params.capPoints ? ` (+${params.capPoints})` : '';
    headline = `${actorU} ${capVerb} 4TH ${rs}!${ptsSuffix}`;
    tone = 'emerald';
    outcomeKind = 'special';
  } else if (params.meldFormedKind && params.meldRank) {
    const mr = formatRankPluralShout(params.meldRank);
    const layVerb = isYou ? 'LAY' : 'LAYS';
    headline =
      params.meldFormedKind === 'book'
        ? `BOOK! ${actorU} ${layVerb} FOUR ${mr}`
        : `TRIO! ${actorU} ${layVerb} THREE ${mr}`;
    tone = 'emerald';
    outcomeKind = 'special';
  } else if (params.caughtOnLineRank) {
    const rs = RANK_SHORT[params.caughtOnLineRank];
    headline = `${actorU} FISHED ${rs}! ${isYou ? 'GO AGAIN' : 'GOES AGAIN'}`;
    tone = 'emerald';
    outcomeKind = 'special';
  } else if (params.refilledCount && params.refilledCount > 0) {
    const refillVerb = isYou ? 'REFILL' : 'REFILLS';
    const cWord = params.refilledCount === 1 ? '1 CARD' : `${params.refilledCount} CARDS`;
    headline = `${actorU} ${refillVerb} ${cWord}`;
    tone = 'gold';
    outcomeKind = 'special';
  } else {
    const verb = isYou ? 'DRAW' : 'DRAWS';
    headline = `${actorU} ${verb} FROM POND`;
  }
  // ZERO-LEAK INVARIANT: NEVER expose a private face-down pond draw card (`params.drawnCard`)
  // in `hiCards`, `askedRank`, `highlightCardIds`, `inlineCardLabels`, or `goFishExchange.transferredCards`!
  // Only PUBLIC laid-down melds (`meldCards`) or PUBLIC Fished-Your-Wish (`caughtOnLineRank`) may expose card identity!
  const hiCards = params.meldCards?.length ? params.meldCards : [];
  const askedRank: Rank | undefined = params.caughtOnLineRank ?? params.meldRank ?? undefined;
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
    highlightCardIds: hiCards.length > 0 ? hiCards.map((c) => c.id) : undefined,
    inlineCardLabels: params.meldCards?.length
      ? params.meldCards.slice(0, 4).map(formatStatementCard)
      : params.caughtOnLineRank
        ? [RANK_SHORT[params.caughtOnLineRank]]
        : undefined,
    goFishExchange: {
      beat: 'pond_draw',
      askerSeatId: params.actorSeatId,
      targetSeatId: params.targetSeatId ?? 'pond',
      askedRank: askedRank ?? 2,
      transferredCards: hiCards,
      wentFishing: true,
      isAskingHuman: false,
    },
    outcomeKind,
    phase: 'result',
    tone,
    triggerDiagonalSplit: false,
    durationMs: params.meldFormedKind ? 2100 : 1500,
    postActionHoldMs: params.meldFormedKind ? 1800 : 1200,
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
        headline = `${actorU} ${isYou ? '3-BET TO' : '3-BETS TO'} ${amt}!`.trim();
        tone = 'crimson';
        // Stage 6 Sticky Stage: stay locked on studio monitor wall during betting! Only ALL-IN cuts camera!
        triggerDiagonalSplit = false;
      } else {
        headline = `${actorU} ${isYou ? 'RAISE TO' : 'RAISES TO'} ${amt}`.trim();
        tone = 'gold';
        triggerDiagonalSplit = false;
      }
      break;
    case 'BET':
      headline = `${actorU} ${isYou ? 'BET' : 'BETS'} ${amt}`.trim();
      tone = 'gold';
      triggerDiagonalSplit = false;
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
  const streetCards = params.streetAdvanced
    ? params.streetAdvanced.street === 'flop'
      ? params.streetAdvanced.cards.slice(-3)
      : params.streetAdvanced.cards.slice(-1)
    : [];
  const streetBadges = streetCards.length > 0 ? streetCards.map(formatStatementCard).join(' ') : undefined;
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
    // Stage 7 [BUG-S7-BC-02]: Keep Check/Call/Bet/Raise/Fold statements razor-clean without repeating
    // the 3 Flop / Turn / River board cards as inline chips right above the actual 3D board!
    outcomeKind: 'bet',
    phase: 'action',
    tone,
    // Stage 6 Sticky Stage: ONLY ALL-IN triggers split-screen; routine raises/bets/rivers keep monitor wall rock-solid!
    triggerDiagonalSplit,
    durationMs: triggerDiagonalSplit || responseHeadline ? 2150 : 1750,
    postActionHoldMs: triggerDiagonalSplit ? 1850 : 1550,
  });
}

export function buildPokerStreetStatement(params: {
  seq: number;
  street: 'flop' | 'turn' | 'river';
  cards: Card[];
}): ActionStatementSpec {
  const streetU = params.street.toUpperCase();
  const streetCards = params.street === 'flop' ? params.cards.slice(-3) : params.cards.slice(-1);
  const badges = streetCards.map(formatStatementCard).join(' ');
  return createActionStatement({
    seq: params.seq,
    gameId: 'poker_holdem',
    headline: `${streetU}: ${badges}`,
    actorSeatId: 'dealer',
    actorName: 'Dealer',
    cardLabel: badges,
    highlightCardIds: streetCards.map((c) => c.id),
    inlineCardLabels: streetCards.map(formatStatementCard),
    outcomeKind: 'special',
    phase: 'result',
    tone: 'gold',
    // Stage 6 Sticky Stage: Dealing Flop/Turn/River stays cleanly on the locked board view!
    triggerDiagonalSplit: false,
    durationMs: 2050,
    postActionHoldMs: 1750,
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
        ? `${who}${handTag} ${isYou ? 'BUST' : 'BUSTS'} (${tot})!`
        : `${who}${handTag} ${isYou ? 'BUST' : 'BUSTS'}!`;
      tone = 'crimson';
      outcomeKind = params.isDealer ? 'win' : 'loss';
      // Stage 6 Sticky Stage: Blackjack stays locked 0° on Dealer + Felt through routine Dealer hits/busts!
      triggerDiagonalSplit = false;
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
      headline =
        cLabel && tot
          ? `DEALER FLIPS ${cLabel} → ${tot}`
          : tot
            ? `DEALER FLIPS → ${tot}`
            : `DEALER FLIPS HOLE CARD`;
      tone = 'gold';
      outcomeKind = 'special';
      // Stage 6 Sticky Stage: stay locked on 0° Dealer + Felt for calm readable card-by-card reveal!
      triggerDiagonalSplit = false;
      break;
    case 'PEEK_SAFE':
      headline = 'DEALER PEEKS — NO 21';
      tone = 'cobalt';
      outcomeKind = 'play';
      triggerDiagonalSplit = false;
      break;
    case 'HIT':
      headline =
        cLabel && tot
          ? `${who}${handTag} ${isYou ? 'HIT' : 'HITS'} ${cLabel} → ${tot}`
          : tot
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

  // Stage 7 [BUG-S7-BJ-02]: Only show an inline card chip on actions that actually drew/flipped a card
  // (NEVER attach a random opening card like `[9♠]` onto `CLEO STANDS · 13` / `SURRENDER` / `SPLIT`!).
  const showCardChip =
    Boolean(cLabel) &&
    (params.actionKind === 'HIT' ||
      params.actionKind === 'DOUBLE' ||
      params.actionKind === 'DOUBLE_FLIP' ||
      params.actionKind === 'BUST' ||
      params.actionKind === 'REVEAL');

  return createActionStatement({
    seq: params.seq,
    gameId: 'blackjack',
    headline,
    actorSeatId: params.actorSeatId,
    actorName: params.isDealer ? 'Dealer' : params.actorName,
    actorMascotId: params.actorMascotId,
    targetSeatId: params.isDealer ? 'human' : 'dealer',
    cardLabel: showCardChip ? cLabel : undefined,
    highlightCardIds: showCardChip && params.card ? [params.card.id] : undefined,
    inlineCardLabels: showCardChip ? [cLabel] : undefined,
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
          ? 2150
          : 1850,
    postActionHoldMs: params.actionKind === 'PEEK_SAFE' ? 1150 : 1700,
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
  /** Stage 6: true when this card opens a brand-new trick (`CLEO LEADS 4♣`). */
  isTrickLead?: boolean;
  heartsBroken?: boolean;
  /** True ONLY in the Jack-of-Diamonds (-10) variant — Classic Hearts scores J♦ as 0! */
  isJackDiamondsVariant?: boolean;
  trickWinnerName?: string;
  trickPoints?: number;
  winningCard?: Card;
  /** True ONLY when winning a trick containing J♦ in Jack-of-Diamonds (-10) mode. */
  tookJackOfDiamonds?: boolean;
  specialEvent?: 'PASS_EXCHANGE' | 'TRAM_CLAIM' | 'SHOOT_THE_MOON';
  passDirection?: 'left' | 'right' | 'across';
  receivedFromName?: string;
  receivedCardLabels?: string[];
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
      durationMs: 2650,
      postActionHoldMs: 2100,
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
      durationMs: 2250,
      postActionHoldMs: 1850,
    });
  }
  if (params.specialEvent === 'PASS_EXCHANGE') {
    const dirU = (params.passDirection ?? 'left').toUpperCase();
    const fromU = params.receivedFromName ? cleanSpeakerUpper(params.receivedFromName, 9) : '';
    const cardsTxt =
      params.receivedCardLabels && params.receivedCardLabels.length > 0
        ? params.receivedCardLabels.slice(0, 3).join(' ')
        : '';
    const headline =
      fromU && cardsTxt
        ? `FROM ${fromU}: ${cardsTxt}`
        : `PASSED 3 CARDS ${dirU}`;
    return createActionStatement({
      seq: params.seq,
      gameId: 'hearts',
      headline,
      inlineCardLabels:
        params.receivedCardLabels && params.receivedCardLabels.length > 0
          ? params.receivedCardLabels.slice(0, 3)
          : undefined,
      actorSeatId: params.actorSeatId,
      actorName: params.actorName,
      actorMascotId: params.actorMascotId,
      targetSeatId: params.targetSeatId,
      targetName: params.targetName,
      outcomeKind: 'special',
      phase: 'action',
      tone: 'gold',
      triggerDiagonalSplit: false,
      durationMs: 2200,
      postActionHoldMs: 1650,
    });
  }
  if (params.trickWinnerName !== undefined) {
    const winU = cleanSpeakerUpper(params.trickWinnerName, 9);
    const pts = params.trickPoints ?? 0;
    const ptsTag = pts > 0 ? ` (+${pts})` : pts < 0 ? ` (${pts})` : '';
    const verb = winU === 'YOU' ? 'WIN' : 'WINS';
    const takeVerb = winU === 'YOU' ? 'TAKE' : 'TAKES';
    const winLabel = params.winningCard ? formatStatementCard(params.winningCard) : undefined;
    if (params.tookJackOfDiamonds) {
      const signedJ = pts > 0 ? `+${pts}` : `${pts}`;
      return createActionStatement({
        seq: params.seq,
        gameId: 'hearts',
        headline: `${winU} ${takeVerb} J♦ (${signedJ})!`,
        actorSeatId: params.actorSeatId,
        actorName: params.trickWinnerName,
        actorMascotId: params.actorMascotId,
        targetSeatId: params.targetSeatId,
        targetName: params.targetName,
        cardLabel: 'J♦',
        highlightCardIds: ['diamonds-11'],
        inlineCardLabels: ['J♦'],
        outcomeKind: 'win',
        phase: 'result',
        tone: 'emerald',
        triggerDiagonalSplit: false,
        durationMs: 2100,
        postActionHoldMs: 1750,
      });
    }
    return createActionStatement({
      seq: params.seq,
      gameId: 'hearts',
      headline: `${winU} ${verb} TRICK${ptsTag}`,
      actorSeatId: params.actorSeatId,
      actorName: params.trickWinnerName,
      actorMascotId: params.actorMascotId,
      targetSeatId: params.targetSeatId,
      targetName: params.targetName,
      cardLabel: winLabel,
      highlightCardIds: params.winningCard ? [params.winningCard.id] : undefined,
      inlineCardLabels: winLabel ? [winLabel] : undefined,
      outcomeKind: pts > 0 ? 'loss' : 'win',
      phase: 'result',
      tone: pts >= 13 ? 'crimson' : pts > 0 ? 'gold' : 'emerald',
      // Stage 6 Sticky Stage: stay locked on 3-Up monitors + felt across trick resolutions (only Q♠/Moon cuts)!
      triggerDiagonalSplit: false,
      durationMs: pts >= 13 ? 2350 : 1850,
      postActionHoldMs: pts >= 13 ? 1950 : 1650,
    });
  }
  const cLabel = params.card ? formatStatementCard(params.card) : '';
  const isQSpade = params.card?.suit === 'spades' && params.card?.rank === 12;
  const isJDiamond =
    Boolean(params.isJackDiamondsVariant) &&
    params.card?.suit === 'diamonds' &&
    params.card?.rank === 11;
  const playVerb = params.isTrickLead
    ? isYou
      ? 'LEAD'
      : 'LEADS'
    : isYou
      ? 'PLAY'
      : 'PLAYS';
  let headline: string;
  if (isQSpade) {
    headline = `${actorU} ${isYou ? 'DROP' : 'DROPS'} Q♠ (+13!)`;
  } else if (params.heartsBroken) {
    headline = `${actorU} ${isYou ? 'BREAK' : 'BREAKS'} ♥ (${cLabel})!`;
  } else if (isJDiamond) {
    headline = `${actorU} ${playVerb} J♦ (-10)`;
  } else {
    headline = `${actorU} ${playVerb} ${cLabel}`.trim();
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
    highlightCardIds: params.card ? [params.card.id] : undefined,
    inlineCardLabels: cLabel ? [cLabel] : undefined,
    outcomeKind: isQSpade || params.heartsBroken || isJDiamond ? 'special' : 'play',
    phase: 'action',
    tone: isQSpade ? 'crimson' : params.heartsBroken ? 'gold' : isJDiamond ? 'emerald' : 'cobalt',
    // Stage 6 Sticky Stage: ONLY Q♠ dump triggers dramatic split; normal leads/plays stay locked on 3-Up monitors!
    triggerDiagonalSplit: Boolean(isQSpade),
    durationMs: isQSpade || params.heartsBroken ? 2250 : 1700,
    postActionHoldMs: isQSpade ? 1900 : 1500,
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
      headline: `${actorU} ${isYou ? 'PASS' : 'PASSES'}`,
      actorSeatId: params.actorSeatId,
      actorName: params.actorName,
      actorMascotId: params.actorMascotId,
      outcomeKind: 'play',
      phase: 'action',
      tone: 'cobalt',
      triggerDiagonalSplit: false,
      durationMs: 1650,
      postActionHoldMs: 1450,
    });
  }
  const oneCardLeft = params.cardsLeft === 1 && !params.drewCardsCount;
  if (params.declaredWildSuit && params.card) {
    const cLabel = formatStatementCard(params.card);
    const verb = isYou ? 'PLAY' : 'PLAYS';
    return createActionStatement({
      seq: params.seq,
      gameId: 'crazy_eights',
      headline: `${actorU} ${verb} ${cLabel} — ${formatStatementSuitUpper(params.declaredWildSuit)}`,
      ...(oneCardLeft ? { responseHeadline: `${actorU}: 1 CARD LEFT!` } : {}),
      actorSeatId: params.actorSeatId,
      actorName: params.actorName,
      actorMascotId: params.actorMascotId,
      targetSeatId: params.targetSeatId,
      targetName: params.targetName,
      cardLabel: cLabel,
      highlightCardIds: [params.card.id],
      inlineCardLabels: [cLabel, SUIT_GLYPHS[params.declaredWildSuit]],
      outcomeKind: 'special',
      phase: 'action',
      tone: oneCardLeft ? 'crimson' : 'gold',
      triggerDiagonalSplit: false,
      durationMs: 2150,
      postActionHoldMs: 1800,
    });
  }
  if (params.drawPenaltyStacked && params.drawPenaltyStacked >= 2 && params.card) {
    const cLabel = formatStatementCard(params.card);
    const verb = isYou ? 'PLAY' : 'PLAYS';
    const victimU = params.targetName
      ? params.targetName === 'You' || params.targetSeatId === 'human'
        ? 'YOU'
        : cleanSpeakerUpper(params.targetName, 9)
      : '';
    const penaltyClause = victimU
      ? `${victimU} DRAW +${params.drawPenaltyStacked}!`
      : `DRAW +${params.drawPenaltyStacked}!`;
    return createActionStatement({
      seq: params.seq,
      gameId: 'crazy_eights',
      headline: `${actorU} ${verb} ${cLabel} · ${penaltyClause}`,
      ...(oneCardLeft ? { responseHeadline: `${actorU}: 1 CARD LEFT!` } : {}),
      actorSeatId: params.actorSeatId,
      actorName: params.actorName,
      actorMascotId: params.actorMascotId,
      targetSeatId: params.targetSeatId,
      targetName: params.targetName,
      cardLabel: cLabel,
      highlightCardIds: [params.card.id],
      inlineCardLabels: [cLabel],
      outcomeKind: 'special',
      phase: 'action',
      tone: 'crimson',
      triggerDiagonalSplit: params.drawPenaltyStacked >= 4,
      durationMs: 2150,
      postActionHoldMs: 1800,
    });
  }
  if (
    (params.specialRule === 'QUEEN_SKIP' || params.specialRule === 'JACK_REVERSE') &&
    params.card
  ) {
    const cLabel = formatStatementCard(params.card);
    const verb = isYou ? 'PLAY' : 'PLAYS';
    const skipVictimU =
      params.specialRule === 'QUEEN_SKIP' && params.targetName
        ? params.targetName === 'You' || params.targetSeatId === 'human'
          ? 'YOU'
          : cleanSpeakerUpper(params.targetName, 9)
        : '';
    const tag =
      params.specialRule === 'QUEEN_SKIP'
        ? skipVictimU
          ? `SKIPS ${skipVictimU}!`
          : 'SKIP!'
        : 'REVERSE!';
    return createActionStatement({
      seq: params.seq,
      gameId: 'crazy_eights',
      headline: `${actorU} ${verb} ${cLabel} · ${tag}`,
      ...(oneCardLeft ? { responseHeadline: `${actorU}: 1 CARD LEFT!` } : {}),
      actorSeatId: params.actorSeatId,
      actorName: params.actorName,
      actorMascotId: params.actorMascotId,
      targetSeatId: params.targetSeatId,
      targetName: params.targetName,
      cardLabel: cLabel,
      highlightCardIds: [params.card.id],
      inlineCardLabels: [cLabel],
      outcomeKind: 'special',
      phase: 'action',
      tone: oneCardLeft ? 'crimson' : 'gold',
      triggerDiagonalSplit: false,
      durationMs: 2050,
      postActionHoldMs: 1700,
    });
  }
  if (oneCardLeft) {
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
      highlightCardIds: params.card ? [params.card.id] : undefined,
      inlineCardLabels: cLabel ? [cLabel] : undefined,
      outcomeKind: 'special',
      phase: 'action',
      tone: 'crimson',
      // Stage 6 Sticky Stage: keep 2-Up/3-Up monitor wall locked without mid-turn bounce!
      triggerDiagonalSplit: false,
      durationMs: 2150,
      postActionHoldMs: 1800,
    });
  }
  if (params.drewCardsCount && params.drewCardsCount > 0) {
    const verb = isYou ? 'DRAW' : 'DRAWS';
    const isPenaltyBurst = params.drewCardsCount >= 2;
    const noun = isPenaltyBurst ? `+${params.drewCardsCount}!` : '1';
    return createActionStatement({
      seq: params.seq,
      gameId: 'crazy_eights',
      headline: `${actorU} ${verb} ${noun}`,
      actorSeatId: params.actorSeatId,
      actorName: params.actorName,
      actorMascotId: params.actorMascotId,
      outcomeKind: isPenaltyBurst ? 'special' : 'play',
      phase: 'action',
      tone: isPenaltyBurst ? 'crimson' : 'cobalt',
      triggerDiagonalSplit: false,
      durationMs: 1700,
      postActionHoldMs: 1500,
    });
  }
  const cLabel = params.card ? formatStatementCard(params.card) : '';
  const verb = isYou ? 'PLAY' : 'PLAYS';
  return createActionStatement({
    seq: params.seq,
    gameId: 'crazy_eights',
    headline: `${actorU} ${verb} ${cLabel}`.trim(),
    actorSeatId: params.actorSeatId,
    actorName: params.actorName,
    actorMascotId: params.actorMascotId,
    cardLabel: cLabel || undefined,
    highlightCardIds: params.card ? [params.card.id] : undefined,
    inlineCardLabels: cLabel ? [cLabel] : undefined,
    outcomeKind: 'play',
    phase: 'action',
    tone: 'cobalt',
    triggerDiagonalSplit: false,
    durationMs: 1750,
    postActionHoldMs: 1550,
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
          ? `${actorU} ${isYou ? 'KNOCK' : 'KNOCKS'} (${params.deadwoodPts} PTS)`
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
        ? `${actorU} ${isYou ? 'TAKE' : 'TAKES'} ${cLabel}`
        : `${actorU} ${isYou ? 'TAKE' : 'TAKES'} DISCARD`;
      tone = 'gold';
      triggerDiagonalSplit = false;
      break;
    case 'DISCARD':
      headline = cLabel
        ? `${actorU} ${isYou ? 'DISCARD' : 'DISCARDS'} ${cLabel}`
        : `${actorU} ${isYou ? 'DISCARD' : 'DISCARDS'}`;
      tone = 'cobalt';
      break;
    case 'PASS_UPCARD':
      headline = `${actorU} ${isYou ? 'PASS' : 'PASSES'} UPCARD`;
      tone = 'cobalt';
      break;
    case 'DRAW_STOCK':
    default:
      headline = `${actorU} ${isYou ? 'DRAW' : 'DRAWS'} STOCK`;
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
    highlightCardIds: params.card ? [params.card.id] : undefined,
    inlineCardLabels: cLabel ? [cLabel] : undefined,
    outcomeKind,
    phase:
      params.actionKind === 'GIN' ||
      params.actionKind === 'BIG_GIN' ||
      params.actionKind === 'WALL_DRAW'
        ? 'result'
        : 'action',
    tone,
    triggerDiagonalSplit,
    durationMs: triggerDiagonalSplit ? 2250 : 1750,
    postActionHoldMs: triggerDiagonalSplit ? 1950 : 1550,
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
    headline = isYou ? 'YOU ARE SAFE! (0 CARDS)' : `${actorU} IS SAFE! (0 CARDS)`;
    tone = 'emerald';
    outcomeKind = 'win';
  } else if (count === 1) {
    const rp = formatRankPluralShout(params.pairRanks[0]);
    headline = `${actorU} ${isYou ? 'LAY' : 'LAYS'} PAIR OF ${rp}`;
    tone = 'emerald';
    outcomeKind = 'special';
  } else {
    headline = `${actorU} ${isYou ? 'LAY' : 'LAYS'} ${count} PAIRS!`;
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
  /** Exact lone Old Maid badge (`'Q♠'`, `'Q♦'`, `'Q♥'`, etc. — closes [CRITIC-S12-GP-01] Classic Q♦ vs Q♠ mismatch!). */
  oldMaidCardLabel?: string;
  drawerSafeOut?: boolean;
  /** C3 Psychological Bait-Card payoff when a CPU draws from Hero while Hero jutted a bait card! */
  humanBaitOutcome?: 'took_maid_bait' | 'took_bait' | 'dodged_bait_drew_maid' | 'dodged_bait' | null;
}): ActionStatementSpec {
  const drawerU = cleanSpeakerUpper(params.drawerName, 9);
  const donorU = cleanSpeakerUpper(params.donorName, 9);
  const isYou = params.drawerSeatId === 'human';
  const verb = isYou ? 'DRAW' : 'DRAWS';
  const maidBadge = params.oldMaidCardLabel ?? 'Q♠';
  const headline = `${drawerU} ${verb} FROM ${donorU}`;
  let responseHeadline: string | undefined;
  let tone: ActionStatementTone = 'gold';
  let outcomeKind: ActionStatementOutcomeKind = 'play';

  if (params.humanBaitOutcome === 'took_maid_bait') {
    responseHeadline = `${drawerU} TOOK THE ${maidBadge} BAIT!`;
    tone = 'emerald';
    outcomeKind = 'win';
  } else if (params.humanBaitOutcome === 'dodged_bait_drew_maid') {
    responseHeadline = `${drawerU} DODGED BAIT → ${maidBadge}!`;
    tone = 'emerald';
    outcomeKind = 'win';
  } else if (params.drewOldMaid) {
    responseHeadline = `${drawerU} DREW ${maidBadge}!`;
    tone = 'crimson';
    outcomeKind = 'special';
  } else if (params.drawerSafeOut) {
    responseHeadline = isYou ? 'YOU ARE SAFE!' : `${drawerU} IS SAFE!`;
    tone = 'emerald';
    outcomeKind = 'win';
  } else if (params.humanBaitOutcome === 'took_bait') {
    responseHeadline = params.pairedRank
      ? `${drawerU} BIT BAIT · ${formatRankPluralShout(params.pairedRank)}`
      : `${drawerU} BIT YOUR BAIT!`;
    tone = params.pairedRank ? 'gold' : 'emerald';
    outcomeKind = 'response';
  } else if (params.pairedRank) {
    responseHeadline = `${drawerU} ${isYou ? 'PAIR' : 'PAIRS'} ${formatRankPluralShout(params.pairedRank)}!`;
    tone = 'emerald';
    outcomeKind = 'response';
  } else if (params.humanBaitOutcome === 'dodged_bait') {
    responseHeadline = `${drawerU} DODGED BAIT — SAFE`;
    tone = 'cobalt';
    outcomeKind = 'response';
  } else {
    responseHeadline = `${drawerU} ${verb} FROM ${donorU} · NO PAIR`;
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
    inlineCardLabels: params.drewOldMaid
      ? [maidBadge]
      : params.pairedRank
        ? [RANK_SHORT[params.pairedRank], RANK_SHORT[params.pairedRank]]
        : undefined,
    outcomeKind,
    phase: responseHeadline ? 'response' : 'action',
    tone,
    // Stage 12 Rock-Steady Stage: Never trigger routine mid-hand diagonal splits (Plate 06 Final-2 handles showpiece!).
    triggerDiagonalSplit: false,
    durationMs: params.drewOldMaid || params.drawerSafeOut ? 2250 : 1850,
    postActionHoldMs: params.drewOldMaid || params.drawerSafeOut ? 1900 : 1550,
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
  warBurnStep?: { laid: number; total: number; potAtStake?: number };
  warBurnCount?: number;
  warSpoilsCount?: number;
  rivalSeatId?: string;
  rivalName?: string;
  rivalMascotId?: MascotId | null;
  /** C3 Tactical War smart-sacrifice callout when Hero feeds a low card (<=6) to burn rival's Ace/King! */
  isTacticalSacrifice?: boolean;
  /** Stage 13 (`[PROPOSAL-TESTER-22]`): Live consecutive duel win streak for Face-Card capture & `3+` streak sublines. */
  streakCount?: number;
}): ActionStatementSpec {
  if (params.warBurnStep) {
    const { laid, total, potAtStake } = params.warBurnStep;
    const isFinalBurn = laid >= total;
    const potSuffix = potAtStake && potAtStake > 0 ? ` · ${potAtStake} AT STAKE` : '';
    return createActionStatement({
      seq: params.seq,
      gameId: 'classic_war',
      // Stage 12 [S12-WAR-03 + Alpha Note #1]: Simultaneous both-sides table burn — omit targetSeatId/targetName
      // AND use neutral table actor `'WAR'` so Broadcast never stamps single-actor `YOU` or `YOU ▸ HANK`!
      headline: isFinalBurn
        ? `WAR BURN ${laid}/${total} · FLIP NOW!`
        : `WAR BURN ${laid}/${total}${potSuffix}`,
      actorSeatId: 'table',
      actorName: 'WAR',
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
      rankLabel: tiedUpper || undefined,
      outcomeKind: 'special',
      phase: 'action',
      tone: 'crimson',
      // Stage 12 Rock-Steady War: keep War tie clashes rock-steady on 0° duel stage (no split_screen_duel ping-pong!).
      triggerDiagonalSplit: false,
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
      ? `YOU WIN WAR! +${params.warSpoilsCount} CARDS`
      : `${winU} WINS WAR! +${params.warSpoilsCount} CARDS`;
    if (winCard && loseCard) {
      responseHeadline = `${winCard} > ${loseCard}`;
    }
  } else if (params.isTacticalSacrifice && !isHumanWin && hc && cc) {
    headline = `SMART BAIT! BURNED ${rivalU}’S ${cc}`;
    responseHeadline = `Sacrificed ${hc} to clear ${cc}`;
  } else if (hc && cc && params.humanCard && params.cpuCard) {
    const winCard = isHumanWin ? hc : cc;
    const loseCard = isHumanWin ? cc : hc;
    const loseObj = isHumanWin ? params.cpuCard : params.humanCard;
    headline = `${winU} ${isHumanWin ? 'WIN' : 'WINS'}! ${winCard} > ${loseCard}`;
    if (params.streakCount !== undefined) {
      if (loseObj.rank >= 11) {
        responseHeadline = isHumanWin
          ? `ROYAL CAPTURE! TOOK ${rivalU}’S ${loseCard}`
          : `${winU} CAPTURED YOUR ${loseCard}!`;
      } else if (params.streakCount >= 3) {
        responseHeadline = isHumanWin
          ? `${params.streakCount}× FLIP STREAK! +2 CARDS`
          : `${winU} ${params.streakCount}× STREAK!`;
      }
    }
  } else {
    headline = `${winU} ${isHumanWin ? 'WIN' : 'WINS'} ROUND`;
  }
  const winCardObj = isHumanWin ? params.humanCard : params.cpuCard;
  const clashCardLabels = [cc, hc].filter(Boolean);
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
    highlightCardIds: winCardObj ? [winCardObj.id] : undefined,
    inlineCardLabels: clashCardLabels.length > 0 ? clashCardLabels : undefined,
    outcomeKind: isHumanWin ? 'win' : 'loss',
    phase: 'result',
    tone: isHumanWin ? 'emerald' : 'crimson',
    // Stage 12 Rock-Steady War: keep War 4th-card reveals rock-steady on 0° duel stage (warFourthCardReveal carries spoils!).
    triggerDiagonalSplit: false,
    durationMs: params.warSpoilsCount && params.warSpoilsCount >= 6 ? 2450 : 1850,
    postActionHoldMs: params.warSpoilsCount && params.warSpoilsCount >= 6 ? 2050 : 1600,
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
    } else if (ctx?.gameId === 'classic_war') {
      // Stage 12 [S12-WAR-03]: Living rival War reactions across tie clashes, wins, losses & big leads (zero dead stare!).
      if ((ctx.warDepth ?? 0) >= 1) {
        expression = highPulse ? 'sweat' : 'surprise';
        glanceTarget = 'table_pot';
        hoverMicroHesitationMs = computeSpeciesHoverMs(r.mascotId, input.rngSeed, i);
      } else if (stmt?.actorSeatId === r.playerId && (stmt.outcomeKind === 'win' || stmt.outcomeKind === 'loss')) {
        // Note: in Classic War, `buildWarActionStatement` sets `actorSeatId` to the round winner (`'human'` or rival)!
        expression = winExpr;
        glanceTarget = 'player';
      } else if (stmt?.actorSeatId === 'human' && stmt.outcomeKind === 'win') {
        expression = 'flinch';
        glanceTarget = 'table_pot';
      } else if (input.isHumanTurn && (ctx.warRivalLeadCards ?? 0) >= 8) {
        expression = winExpr;
        glanceTarget = 'player';
      } else {
        expression = highPulse ? 'sweat' : 'focus';
        glanceTarget = 'table_pot';
      }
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
