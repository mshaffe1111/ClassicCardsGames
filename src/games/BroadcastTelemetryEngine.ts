import { getRankLabel, getRankPluralLabel, getRankShortLabel, getSuitSymbol } from '../core/catalog';
import { mulberry32 } from '../core/rng';
import type {
  Card,
  DifficultyTier,
  GameId,
  MascotId,
  Rank,
  Suit,
  TellKind,
} from '../core/types';
import type { SeatCompass } from './adapter';
import {
  BROADCAST_PACE_MULTIPLIERS,
  CHYRON_BADGE_MAX_CHARS,
  CHYRON_DETAIL_MAX_CHARS,
  DEFAULT_TABLE_PACE,
  GHOST_SLIP_LABEL_MAX_CHARS,
  GHOST_SLIP_TTL_MS,
  GO_FISH_CPU_ASK_DWELL_MS,
  MOBILE_ACTIVE_BANTER_MAX_CHARS,
  POST_ACTION_HOLD_MAX_MS,
  POST_ACTION_HOLD_MIN_MS,
  POST_HUMAN_LAYDOWN_SETTLE_MS,
  PRE_ACTION_THINK_MEDIUM_MAX_MS,
  PRE_ACTION_THINK_MEDIUM_MIN_MS,
  PRE_ACTION_THINK_ROUTINE_MAX_MS,
  PRE_ACTION_THINK_ROUTINE_MIN_MS,
  PRE_ACTION_THINK_TANK_MAX_MS,
  PRE_ACTION_THINK_TANK_MIN_MS,
  SECRET_GHOST_SLIP_KINDS,
  STICKY_STAGE_MIN_HOLD_MS,
  TURNING_POINT_HEADLINE_MAX_CHARS,
  TURNING_POINT_SUBLINE_MAX_CHARS,
  WIDE_RARE_MAX_HOLD_MS,
  getTablePaceMultiplier,
  normalizeBroadcastPacePreset,
  normalizeTablePace,
  tablePaceToBroadcastPreset,
  toBroadcastPaceProfile,
  type ActionStatementSpec,
  type BlackjackDealerBustResult,
  type BlackjackRuleSet,
  type BroadcastDwellCue,
  type BroadcastOddsMode,
  type BroadcastPaceInput,
  type BystanderReactionExpr,
  type BystanderReactionSpec,
  type CamaraderieEmotion,
  type CamaraderieReaction,
  type CrazyEightsStockRecycleBeat,
  type FeltGhostSlipKind,
  type FeltGhostSlipSpec,
  type GinShowdownSequence,
  type GoFishActiveAskBeat,
  type GoFishBroadcastMonitorTelemetry,
  type GoFishCardTransferEvent,
  type GoFishCollectedBookEntry,
  type GoFishPondRemainingAlert,
  type GoFishRivalMonitorTelemetry,
  type GoFishSuspicionMeter,
  type HeartRatePulseTone,
  type HeroParticipationState,
  type HumanTimingDecisionSpec,
  type LaydownRevealBeatSpec,
  type MobileBroadcastChyron,
  type OldMaidFinalDrawTelemetry,
  type PokerAllInEquityResult,
  type PokerAllInEquitySeatResult,
  type PokerAllInSplitSeatTelemetry,
  type PokerAllInSplitTelemetry,
  type PokerDrawOutCategory,
  type PokerDrawOutKind,
  type PokerHandCategory,
  type PokerPotOddsAndOutsResult,
  type PostHandBluffConfession,
  type PostHandBroadcastSummary,
  type PostHandMeldGroups,
  type PostHandShowdownCallback,
  type PostHandTurnTableSnapshot,
  type PostHandTurningPoint,
  type PostHandWinProbPoint,
  type PreActionThinkTier,
  type RecommendedCameraBeat,
  type RivalBiometricTelemetry,
  type RivalThinkingGestureKind,
  type RivalThinkingPhase,
  type SplitDuelBeatContext,
  type SpokenVoiceCueCategory,
  type TablePaceSetting,
  type WarFourthCardRevealSpec,
  type WarSpoilsRevealState,
} from './BroadcastTelemetryContract';
import { ginDeadwoodValue, ginRunOrder, solveOptimalGinMelds } from './gin-rummy/rules';
import { getMascotPronouns, getPersonalityProfile } from './personalities';

// ============================================================================
// 1. Strict Broadcast Copy Validation & Concise Composition (ZERO Ellipsis!)
// ============================================================================

const ELLIPSIS_PATTERN = /(\.{2,}|…)/g;
const ELLIPSIS_TEST_PATTERN = /\.{2,}|…/;
const DANGLING_SUFFIX_WORDS = new Set([
  'a',
  'an',
  'the',
  'to',
  'of',
  'on',
  'in',
  'at',
  'by',
  'for',
  'and',
  'or',
  'with',
  'from',
]);

function stripEllipsis(raw: string): string {
  return raw
    .replace(ELLIPSIS_PATTERN, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function validateBroadcastText(
  text: string,
  maxChars: number,
): { valid: boolean; hasEllipsis: boolean; exceedsMax: boolean; length: number } {
  const hasEllipsis = ELLIPSIS_TEST_PATTERN.test(text);
  const length = text.length;
  const validLimit = Number.isFinite(maxChars) && maxChars > 0;
  const exceedsMax = !validLimit || length > maxChars;
  return {
    valid: !hasEllipsis && !exceedsMax && length > 0,
    hasEllipsis,
    exceedsMax,
    length,
  };
}

function cleanTrailingPunctuation(s: string): string {
  return s.replace(/[\s,:;•—–\-/(]+$/u, '').trim();
}

/**
 * Fits broadcast text cleanly within `maxChars` with ZERO `...` or `…` truncation.
 * Prefers `fallback` if `raw` is empty after sanitization or exceeds budget, then trims at clean word boundaries.
 */
export function fitBroadcastText(raw: string, maxChars: number, fallback?: string): string {
  const cleaned = stripEllipsis(raw);
  const limit = Number.isFinite(maxChars)
    ? Math.max(1, Math.floor(maxChars))
    : Math.max(1, cleaned.length || (fallback ? stripEllipsis(fallback).length : 1));

  if (cleaned.length === 0) {
    if (fallback !== undefined) {
      const cleanFallback = stripEllipsis(fallback);
      if (cleanFallback.length > 0) {
        return fitBroadcastText(cleanFallback, limit);
      }
    }
    return '';
  }

  if (cleaned.length <= limit) return cleaned;

  if (fallback !== undefined) {
    const cleanFallback = stripEllipsis(fallback);
    if (cleanFallback.length > 0 && cleanFallback.length <= limit) {
      return cleanFallback;
    }
  }

  const words = cleaned.split(' ').filter((w) => w.length > 0);
  if (words.length === 0) return '';

  const kept: string[] = [];
  for (const w of words) {
    const candidate = kept.length === 0 ? w : `${kept.join(' ')} ${w}`;
    if (candidate.length <= limit) {
      kept.push(w);
    } else {
      break;
    }
  }

  if (kept.length === 0) {
    return cleanTrailingPunctuation(words[0].slice(0, limit)) || words[0].slice(0, limit);
  }

  // Strip dangling connector words when multi-word trim leaves an awkward ending
  while (kept.length > 1 && DANGLING_SUFFIX_WORDS.has(kept[kept.length - 1].toLowerCase())) {
    kept.pop();
  }

  return cleanTrailingPunctuation(kept.join(' ')) || kept[0].slice(0, limit);
}

/**
 * Picks the first candidate phrase that fits strictly within `maxChars` without ellipsis.
 * Falls back cleanly to trimming the shortest candidate at a word boundary.
 */
export function composeConciseBroadcastPhrase(
  candidates: readonly string[],
  maxChars: number,
): string {
  const limit = Number.isFinite(maxChars) ? Math.max(1, Math.floor(maxChars)) : 52;
  const cleanedCandidates = candidates
    .map((c) => stripEllipsis(c))
    .filter((c) => c.length > 0);

  for (const c of cleanedCandidates) {
    if (c.length <= limit) return c;
  }

  if (cleanedCandidates.length === 0) return '';
  const shortest = cleanedCandidates.reduce((a, b) => (a.length <= b.length ? a : b));
  return fitBroadcastText(shortest, limit);
}

export function clampChyronBadge(text: string, fallback?: string): string {
  return fitBroadcastText(text, CHYRON_BADGE_MAX_CHARS, fallback);
}

export function clampChyronDetail(text: string, fallback?: string): string {
  return fitBroadcastText(text, CHYRON_DETAIL_MAX_CHARS, fallback);
}

export function clampGhostSlipLabel(text: string, fallback?: string): string {
  return fitBroadcastText(text, GHOST_SLIP_LABEL_MAX_CHARS, fallback);
}

export function clampTurningPointHeadline(text: string, fallback?: string): string {
  return fitBroadcastText(text, TURNING_POINT_HEADLINE_MAX_CHARS, fallback);
}

export function clampTurningPointSubline(text: string, fallback?: string): string {
  return fitBroadcastText(text, TURNING_POINT_SUBLINE_MAX_CHARS, fallback);
}

export function clampMobileBanterText(text: string, fallback?: string): string {
  return fitBroadcastText(text, MOBILE_ACTIVE_BANTER_MAX_CHARS, fallback);
}

function formatCardCode(card: Card): string {
  return `${getRankShortLabel(card.rank)}${getSuitSymbol(card.suit)}`;
}

function shortenSeatName(name: string, maxLen = 10): string {
  const clean = stripEllipsis(name);
  if (clean.length <= maxLen) return clean;
  const firstToken = clean.split(' ')[0];
  if (firstToken.length <= maxLen) return firstToken;
  return firstToken.slice(0, maxLen);
}

// ============================================================================
// 2. Felt Ghost Slips (HARD SECURITY INVARIANT for Secret Draws)
// ============================================================================

const SECRET_GHOST_SLIP_SET: ReadonlySet<FeltGhostSlipKind> = new Set(SECRET_GHOST_SLIP_KINDS);

export interface BuildFeltGhostSlipInput {
  id: string;
  kind: FeltGhostSlipKind;
  actorId: string;
  actorName?: string;
  fromSeat: SeatCompass | 'pond' | 'discard';
  toSeat: SeatCompass | 'table';
  visibleCards?: readonly Card[];
  faceDownCount?: number;
  label?: string;
  createdAtMs?: number;
}

/**
 * Constructs a validated `FeltGhostSlipSpec`.
 *
 * HARD SECURITY INVARIANT:
 * For secret-draw kinds (`gin_stock_draw`, `gofish_pond_refill`, `crazy_eights_draw`),
 * `visibleCards` is ALWAYS stripped to `[]` so hidden drawn cards can never leak to
 * rendering or telemetry consumers, preserving ONLY `faceDownCount`.
 * Always stamps `ttlMs = GHOST_SLIP_TTL_MS` (1400ms).
 */
export function buildFeltGhostSlip(input: BuildFeltGhostSlipInput): FeltGhostSlipSpec {
  const isSecretKind = SECRET_GHOST_SLIP_SET.has(input.kind);
  const rawVisible = input.visibleCards ?? [];
  const rawFaceDown =
    input.faceDownCount !== undefined && Number.isFinite(input.faceDownCount)
      ? Math.max(0, Math.floor(input.faceDownCount))
      : 0;

  const visibleCards: Card[] = isSecretKind ? [] : rawVisible.map((c) => ({ ...c }));
  const faceDownCount = isSecretKind
    ? Math.max(rawFaceDown, rawVisible.length)
    : rawFaceDown;

  const defaultLabel = buildDefaultGhostSlipLabel(
    input.kind,
    input.actorName,
    visibleCards,
    faceDownCount,
  );
  const label = clampGhostSlipLabel(input.label ?? defaultLabel, defaultLabel);

  const spec: FeltGhostSlipSpec = {
    id: input.id,
    kind: input.kind,
    actorId: input.actorId,
    fromSeat: input.fromSeat,
    toSeat: input.toSeat,
    visibleCards,
    faceDownCount,
    label,
    ttlMs: GHOST_SLIP_TTL_MS,
  };

  if (input.createdAtMs !== undefined && Number.isFinite(input.createdAtMs)) {
    spec.createdAtMs = input.createdAtMs;
    spec.expiresAtMs = input.createdAtMs + GHOST_SLIP_TTL_MS;
  }

  return spec;
}

function buildDefaultGhostSlipLabel(
  kind: FeltGhostSlipKind,
  actorName: string | undefined,
  visibleCards: readonly Card[],
  faceDownCount: number,
): string {
  const who = actorName ? shortenSeatName(actorName, 9) : '';
  switch (kind) {
    case 'gin_stock_draw':
      return composeConciseBroadcastPhrase(
        who ? [`${who} drew stock`, 'Stock draw'] : ['Stock draw'],
        GHOST_SLIP_LABEL_MAX_CHARS,
      );
    case 'gofish_pond_refill':
      return composeConciseBroadcastPhrase(
        who
          ? [
              faceDownCount > 1 ? `${who} drew ${faceDownCount}` : `${who} went fishing`,
              faceDownCount > 1 ? `Pond +${faceDownCount}` : 'Pond draw',
            ]
          : [faceDownCount > 1 ? `Pond +${faceDownCount}` : 'Pond draw'],
        GHOST_SLIP_LABEL_MAX_CHARS,
      );
    case 'crazy_eights_draw':
      return composeConciseBroadcastPhrase(
        who
          ? [
              faceDownCount > 1 ? `${who} drew ${faceDownCount}` : `${who} drew 1`,
              faceDownCount > 1 ? `Drew ${faceDownCount}` : 'Drew 1 card',
            ]
          : [faceDownCount > 1 ? `Drew ${faceDownCount}` : 'Drew 1 card'],
        GHOST_SLIP_LABEL_MAX_CHARS,
      );
    case 'gin_upcard_take': {
      const code = visibleCards[0] ? formatCardCode(visibleCards[0]) : 'upcard';
      return composeConciseBroadcastPhrase(
        who ? [`${who} took ${code}`, `Took ${code}`] : [`Took ${code}`],
        GHOST_SLIP_LABEL_MAX_CHARS,
      );
    }
    case 'gofish_handover': {
      const count = visibleCards.length;
      const rankLabel = visibleCards[0] ? getRankShortLabel(visibleCards[0].rank) : '';
      return composeConciseBroadcastPhrase(
        who
          ? [
              rankLabel ? `${who} took ${count}×${rankLabel}` : `${who} took ${count}`,
              rankLabel ? `Handed ${count}×${rankLabel}` : `Handed ${count}`,
            ]
          : [rankLabel ? `Handed ${count}×${rankLabel}` : `Handed ${count}`],
        GHOST_SLIP_LABEL_MAX_CHARS,
      );
    }
    case 'oldmaid_pair_flash': {
      const rankPlural = visibleCards[0] ? getRankPluralLabel(visibleCards[0].rank) : '';
      return composeConciseBroadcastPhrase(
        who
          ? [
              rankPlural ? `${who} paired ${rankPlural}` : `${who} paired up`,
              rankPlural ? `Pair of ${rankPlural}` : 'Pair laid',
            ]
          : [rankPlural ? `Pair of ${rankPlural}` : 'Pair laid'],
        GHOST_SLIP_LABEL_MAX_CHARS,
      );
    }
    case 'hearts_trick_win': {
      const hasQueen = visibleCards.some((c) => c.suit === 'spades' && c.rank === 12);
      return composeConciseBroadcastPhrase(
        who
          ? [
              hasQueen ? `${who} took Q♠` : `${who} won trick`,
              hasQueen ? 'Q♠ trick won' : 'Trick won',
            ]
          : [hasQueen ? 'Q♠ trick won' : 'Trick won'],
        GHOST_SLIP_LABEL_MAX_CHARS,
      );
    }
  }
}

// ============================================================================
// 3. Classic War Spoils Reveal Builder
// ============================================================================

export interface WarPotCardInput {
  ownerId: string;
  card: Card;
  faceUp: boolean;
}

export interface WarLastDuelInput {
  humanCard: Card;
  cpuCard: Card;
  winnerId?: string;
  wasWar?: boolean;
  humanId?: string;
  cpuId?: string;
}

const SUIT_SORT_ORDER: Record<Suit, number> = {
  spades: 0,
  hearts: 1,
  diamonds: 2,
  clubs: 3,
};

function sortRoyalsHighFirst(cards: readonly Card[]): Card[] {
  return [...cards].sort((a, b) => {
    if (b.rank !== a.rank) return b.rank - a.rank;
    return SUIT_SORT_ORDER[a.suit] - SUIT_SORT_ORDER[b.suit];
  });
}

/**
 * Reveals ALL burned face-down War cards and extracts captured & stolen Royals (Q/K/A).
 */
export function buildWarSpoilsRevealState(
  prevPot: ReadonlyArray<WarPotCardInput>,
  winnerId: string,
  winnerName: string,
  winnerCompass: 'south' | 'north',
  lastDuel?: WarLastDuelInput | null,
  warDepth = 0,
): WarSpoilsRevealState {
  const seenIds = new Set<string>();
  const allEntries: WarPotCardInput[] = [];
  const burnedCardsRevealed: Card[] = [];

  let inferredOtherOwnerId: string | undefined;
  for (const entry of prevPot) {
    if (entry.ownerId !== winnerId && !inferredOtherOwnerId) {
      inferredOtherOwnerId = entry.ownerId;
    }
    if (!seenIds.has(entry.card.id)) {
      seenIds.add(entry.card.id);
      const clonedCard: Card = { ...entry.card };
      allEntries.push({ ownerId: entry.ownerId, card: clonedCard, faceUp: entry.faceUp });
      if (!entry.faceUp) {
        burnedCardsRevealed.push(clonedCard);
      }
    }
  }

  if (lastDuel) {
    const defaultLoserId =
      inferredOtherOwnerId && inferredOtherOwnerId !== winnerId
        ? inferredOtherOwnerId
        : winnerId === 'human'
          ? 'cpu-1'
          : winnerId === 'cpu-1'
            ? 'human'
            : '__opponent__';
    const humanOwnerId =
      lastDuel.humanId ?? (winnerCompass === 'south' ? winnerId : defaultLoserId);
    const cpuOwnerId =
      lastDuel.cpuId ?? (winnerCompass === 'north' ? winnerId : defaultLoserId);

    const duelEntries: Array<{ ownerId: string; card: Card }> = [
      { ownerId: humanOwnerId, card: lastDuel.humanCard },
      { ownerId: cpuOwnerId, card: lastDuel.cpuCard },
    ];

    for (const de of duelEntries) {
      if (!seenIds.has(de.card.id)) {
        seenIds.add(de.card.id);
        allEntries.push({ ownerId: de.ownerId, card: { ...de.card }, faceUp: true });
      }
    }
  }

  const capturedRoyals = sortRoyalsHighFirst(
    allEntries.filter((e) => e.card.rank >= 12).map((e) => ({ ...e.card })),
  );
  const stolenFromLoserRoyals = sortRoyalsHighFirst(
    allEntries.filter((e) => e.ownerId !== winnerId && e.card.rank >= 12).map((e) => ({ ...e.card })),
  );

  return {
    winnerId,
    winnerName,
    winnerCompass,
    spoilsCount: allEntries.length,
    burnedCardsRevealed: burnedCardsRevealed.map((c) => ({ ...c })),
    capturedRoyals,
    stolenFromLoserRoyals,
    warDepth: Number.isFinite(warDepth) ? Math.max(0, Math.floor(warDepth)) : 0,
  };
}

// ============================================================================
// 4. Public-Only Live Chyron Builders (ALL 6 Launch Games — Zero Peeking!)
// ============================================================================

export type PublicBroadcastChyronInput =
  | {
      gameId: 'classic_war';
      oddsMode?: BroadcastOddsMode;
      potSize: number;
      warDepth: number;
      warSpoilsReveal?: WarSpoilsRevealState | null;
      humanCardCount?: number;
      cpuCardCount?: number;
      mode?: 'classic' | 'blitz' | 'tactical';
      roundNumber?: number;
      maxRounds?: number;
    }
  | {
      gameId: 'hearts';
      oddsMode?: BroadcastOddsMode;
      seatHandPoints: ReadonlyArray<{
        playerId: string;
        name: string;
        points: number;
        rawPenaltyPoints?: number;
      }>;
      queenOfSpadesPlayed: boolean;
      heartsBroken: boolean;
      jackOfDiamondsMode: boolean;
      jackOfDiamondsPlayed?: boolean;
      jackOfDiamondsInCurrentTrick?: boolean;
      queenOfSpadesInCurrentTrick?: boolean;
      queenDangerActive?: boolean;
      tricksRemaining?: number;
    }
  | {
      gameId: 'go_fish';
      oddsMode?: BroadcastOddsMode;
      hookArmed: boolean;
      hookCallerName?: string;
      pondCount: number;
      isMatchPointBook?: boolean;
      booksNeededForWin?: number;
      scoreRemainingForWin?: number;
      matchPointSeatName?: string;
    }
  | {
      gameId: 'gin_rummy';
      oddsMode?: BroadcastOddsMode;
      stockCount: number;
      mode: 'standard' | 'oklahoma';
      oklahomaSpadesDouble?: boolean;
      knockLimit?: number;
      isWallImminent?: boolean;
    }
  | {
      gameId: 'crazy_eights';
      oddsMode?: BroadcastOddsMode;
      oneCardDangerSeats: ReadonlyArray<{ playerId: string; name: string }>;
      justRecycledStock?: CrazyEightsStockRecycleBeat | null;
      pendingDrawCount?: number;
    }
  | {
      gameId: 'old_maid';
      oddsMode?: BroadcastOddsMode;
      activePlayersCount: number;
      totalCardsRemaining: number;
      isFinalShowdown?: boolean;
      hoverTellDonorName?: string;
      hoverTellSlotIndex?: number;
      hoverTellCaption?: string;
    }
  | {
      gameId: 'poker_holdem';
      oddsMode?: BroadcastOddsMode;
      street: 'preflop' | 'flop' | 'turn' | 'river' | 'showdown';
      potChips: number;
      sidePotCount: number;
      isAllInRunout: boolean;
      activePlayersInPot: number;
    }
  | {
      gameId: 'blackjack';
      oddsMode?: BroadcastOddsMode;
      isDealerPeeking: boolean;
      dealerBlackjack: boolean;
      dealerBusted: boolean;
      humanNatural21: boolean;
      splitHandCount: number;
      insuranceActive: boolean;
      doubleDownActive: boolean;
    };

function makeChyron(
  id: string,
  priority: MobileBroadcastChyron['priority'],
  badgeCandidates: readonly string[],
  detailCandidates: readonly string[] | undefined,
  tone: MobileBroadcastChyron['tone'],
  ttlMs: number,
  analystOnly = false,
): MobileBroadcastChyron {
  const badge = composeConciseBroadcastPhrase(badgeCandidates, CHYRON_BADGE_MAX_CHARS);
  const detail = detailCandidates
    ? composeConciseBroadcastPhrase(detailCandidates, CHYRON_DETAIL_MAX_CHARS)
    : undefined;
  return {
    id,
    priority,
    badge,
    ...(detail ? { detail } : {}),
    tone,
    ttlMs,
    ...(analystOnly ? { analystOnly: true } : {}),
  };
}

/**
 * Strictly public-information broadcast chyron builder for all 6 games.
 * Returns `null` on routine turns so mobile 390px viewports stay calm and uncluttered.
 */
export function computePublicBroadcastChyron(
  input: PublicBroadcastChyronInput,
): MobileBroadcastChyron | null {
  if (input.oddsMode === 'pure_felt') return null;

  switch (input.gameId) {
    case 'classic_war': {
      const reveal = input.warSpoilsReveal;
      if (reveal && reveal.stolenFromLoserRoyals.length > 0) {
        const stolenCodes = reveal.stolenFromLoserRoyals
          .slice(0, 3)
          .map(formatCardCode)
          .join(' ');
        return makeChyron(
          `war-royal-steal-${reveal.spoilsCount}-${reveal.warDepth}`,
          'P0',
          ['ROYAL STEAL', 'WAR SPOILS'],
          [
            `Stole ${stolenCodes} (+${reveal.spoilsCount})`,
            `Stole ${stolenCodes}`,
            `${reveal.spoilsCount}-card royal haul`,
          ],
          'gold',
          2600,
        );
      }
      const safePot = Number.isFinite(input.potSize) ? Math.max(0, Math.floor(input.potSize)) : 0;
      const safeDepth = Number.isFinite(input.warDepth) ? Math.max(0, Math.floor(input.warDepth)) : 0;
      const effectivePot = Math.max(safePot, reveal?.spoilsCount ?? 0);
      const effectiveDepth = Math.max(safeDepth, reveal?.warDepth ?? 0);
      if (effectivePot >= 10 || effectiveDepth >= 2) {
        return makeChyron(
          `war-big-pot-${effectivePot}-${effectiveDepth}`,
          'P0',
          effectiveDepth >= 2 ? ['DOUBLE WAR', 'WAR POT'] : ['BIG WAR POT', 'WAR POT'],
          [`${effectivePot} cards on the felt`, `${effectivePot} cards at stake`],
          'crimson',
          2400,
        );
      }
      if (reveal && reveal.capturedRoyals.length > 0) {
        const royalCodes = reveal.capturedRoyals
          .slice(0, 3)
          .map(formatCardCode)
          .join(' ');
        return makeChyron(
          `war-royals-${reveal.spoilsCount}`,
          'P1',
          ['ROYALS WON', 'WAR HAUL'],
          [`${royalCodes} in ${reveal.spoilsCount}-card haul`, `Claimed ${royalCodes}`],
          'gold',
          2200,
        );
      }
      if (
        input.mode === 'blitz' &&
        input.maxRounds !== undefined &&
        input.maxRounds > 0 &&
        input.roundNumber !== undefined
      ) {
        if (input.roundNumber > input.maxRounds) {
          return makeChyron(
            `war-blitz-tiebreak-${input.roundNumber}`,
            'P0',
            ['SUDDEN DEATH', 'TIEBREAK'],
            ['Tied 26–26 • Next flip wins', 'Next flip settles Blitz 26'],
            'crimson',
            2600,
          );
        }
        if (input.roundNumber === input.maxRounds) {
          return makeChyron(
            `war-blitz-final-${input.roundNumber}`,
            'P0',
            ['FINAL FLIP', 'ROUND 26'],
            [`Blitz ${input.roundNumber}/${input.maxRounds} • Last clash`, 'Final Blitz flip'],
            'gold',
            2400,
          );
        }
        if (input.roundNumber >= input.maxRounds - 2) {
          return makeChyron(
            `war-blitz-sprint-${input.roundNumber}`,
            'P1',
            ['BLITZ SPRINT', 'FINAL ROUNDS'],
            [`Round ${input.roundNumber}/${input.maxRounds} • Final stretch`, `Round ${input.roundNumber}/${input.maxRounds}`],
            'gold',
            2100,
          );
        }
      }
      return null;
    }

    case 'hearts': {
      // Stage 11 Round 2 [S11R2-H-05]: Moon Watch / Moon Shot strictly requires ONE seat with >= 18 raw
      // penalty pts (Hearts + Q♠) and all other 3 seats at 0 raw penalty pts (zero false Q♠ +13 Moon Alerts!).
      const penaltyOf = (s: { points: number; rawPenaltyPoints?: number }): number => {
        const v = s.rawPenaltyPoints ?? s.points;
        return Number.isFinite(v) ? v : 0;
      };
      const scoringSeats = input.seatHandPoints.filter((s) => penaltyOf(s) > 0);
      if (scoringSeats.length === 1 && penaltyOf(scoringSeats[0]) >= 18) {
        const shooter = scoringSeats[0];
        const shooterPts = penaltyOf(shooter);
        const shortName = shortenSeatName(shooter.name, 10);
        if (shooterPts >= 26) {
          return makeChyron(
            `hearts-moon-shot-${shooter.playerId}`,
            'P0',
            ['MOON SHOT!', 'MOON SWEEP'],
            [
              shortName ? `${shortName} swept all 26/26` : 'All 26/26 points swept',
              '26/26 clean sweep',
            ],
            'gold',
            2800,
          );
        }
        return makeChyron(
          `hearts-moon-${shooter.playerId}-${shooterPts}`,
          'P0',
          ['MOON WATCH', 'MOON ALERT'],
          [
            shortName ? `${shortName} at ${shooterPts}/26 clean` : `${shooterPts}/26 sweep live`,
            `${shooterPts}/26 sweep live`,
          ],
          'crimson',
          2800,
        );
      }

      if (input.queenOfSpadesInCurrentTrick) {
        if (
          input.jackOfDiamondsMode &&
          !input.jackOfDiamondsPlayed &&
          input.jackOfDiamondsInCurrentTrick === true
        ) {
          return makeChyron(
            'hearts-queen-jack-in-trick',
            'P0',
            ['Q♠ + J♦ LIVE', 'Q♠ + J♦'],
            ['+13 danger vs -10 bonus', '+3 net swing on felt'],
            'crimson',
            2600,
          );
        }
        return makeChyron(
          'hearts-queen-in-trick',
          'P0',
          ['Q♠ IN PLAY', 'Q♠ ALERT'],
          ['13 penalty pts on the felt', '13-pt danger on table'],
          'crimson',
          2500,
        );
      }

      if (
        input.jackOfDiamondsMode &&
        !input.jackOfDiamondsPlayed &&
        input.jackOfDiamondsInCurrentTrick === true
      ) {
        return makeChyron(
          'hearts-jack-in-trick',
          'P1',
          ['J♦ IN PLAY', 'J♦ -10 LIVE'],
          ['-10 pt bonus on the felt', 'Jack of Diamonds live'],
          'emerald',
          2400,
        );
      }

      const queenLateOrBroken =
        !input.queenOfSpadesPlayed &&
        (input.queenDangerActive === true ||
          (input.tricksRemaining !== undefined && input.tricksRemaining <= 6) ||
          (input.heartsBroken &&
            (input.tricksRemaining === undefined || input.tricksRemaining <= 9)));

      if (queenLateOrBroken) {
        return makeChyron(
          `hearts-queen-danger-${input.tricksRemaining ?? 'live'}`,
          'P1',
          ['Q♠ DANGER', 'Q♠ STILL OUT'],
          ['13-pt spade still unplayed', 'Q♠ still lurking'],
          'crimson',
          2300,
        );
      }

      const jackLive =
        input.jackOfDiamondsMode &&
        !input.jackOfDiamondsPlayed &&
        (input.tricksRemaining !== undefined
          ? input.tricksRemaining <= 7
          : input.queenOfSpadesPlayed || input.heartsBroken);

      if (jackLive) {
        return makeChyron(
          `hearts-jack-live-${input.tricksRemaining ?? 'live'}`,
          'P1',
          ['J♦ BONUS LIVE', 'J♦ -10 LIVE'],
          ['-10 pt swing still in play', 'Jack of Diamonds live'],
          'emerald',
          2200,
        );
      }

      return null;
    }

    case 'go_fish': {
      if (input.hookArmed) {
        const caller = input.hookCallerName ? shortenSeatName(input.hookCallerName, 9) : '';
        return makeChyron(
          `gofish-hook-armed-${caller || 'table'}`,
          'P0',
          ['HOOK ×2 ARMED', 'HOOK ×2'],
          [
            caller ? `${caller} doubled the stakes` : 'Double points on this ask',
            'Double stakes live',
          ],
          'gold',
          2500,
        );
      }

      const isClubScoreMatchPoint =
        input.booksNeededForWin !== 1 &&
        input.scoreRemainingForWin !== undefined &&
        input.scoreRemainingForWin > 0 &&
        input.scoreRemainingForWin <= 20;
      const isMatchPoint =
        input.isMatchPointBook === true ||
        input.booksNeededForWin === 1 ||
        isClubScoreMatchPoint;

      if (isMatchPoint) {
        const who = input.matchPointSeatName ? shortenSeatName(input.matchPointSeatName, 9) : '';
        if (isClubScoreMatchPoint) {
          const pts = Math.max(1, Math.round(input.scoreRemainingForWin!));
          return makeChyron(
            `gofish-match-point-pts-${who || 'score'}-${pts}`,
            'P0',
            ['MATCH POINT', 'WINNING PLAY'],
            [
              who ? `${who} ${pts} pts from win` : `${pts} pts from match win`,
              `${pts} pts to win`,
            ],
            'crimson',
            2500,
          );
        }
        return makeChyron(
          `gofish-match-point-${who || 'book'}`,
          'P0',
          ['MATCH POINT', 'WINNING BOOK'],
          [
            who ? `${who} 1 book from win` : 'Next book seals the match',
            'One book from victory',
          ],
          'crimson',
          2500,
        );
      }

      if (input.pondCount > 0 && input.pondCount <= 5) {
        return makeChyron(
          `gofish-low-pond-${input.pondCount}`,
          'P1',
          ['LOW POND', 'POND LOW'],
          [
            `${input.pondCount} card${input.pondCount === 1 ? '' : 's'} left in pond`,
            `${input.pondCount} left in pond`,
          ],
          'slate',
          2100,
        );
      }

      return null;
    }

    case 'gin_rummy': {
      const safeStock = Number.isFinite(input.stockCount)
        ? Math.max(0, Math.floor(input.stockCount))
        : 99;
      if (safeStock <= 4 || input.isWallImminent) {
        const drawsLeft = Math.max(0, safeStock - 2);
        return makeChyron(
          `gin-stock-wall-${safeStock}`,
          'P0',
          ['STOCK WALL', 'WALL NEAR'],
          [
            drawsLeft === 0
              ? 'Wall reached • draw hand'
              : `${drawsLeft} draw${drawsLeft === 1 ? '' : 's'} left to wall`,
            `${safeStock} cards in stock`,
          ],
          'crimson',
          2500,
        );
      }

      if (input.mode === 'oklahoma' && input.oklahomaSpadesDouble) {
        if (input.knockLimit === 0) {
          return makeChyron(
            'gin-oklahoma-spades-0',
            'P1',
            ['2×♠ GIN ONLY', '2× SPADES'],
            ['Double pts • 0 Deadwood', 'Double pts • Gin only'],
            'gold',
            2400,
          );
        }
        return makeChyron(
          `gin-oklahoma-spades-${input.knockLimit ?? 10}`,
          'P1',
          ['2× SPADES', 'OKLAHOMA 2×'],
          [
            input.knockLimit !== undefined
              ? `Double pts • Knock ≤ ${input.knockLimit}`
              : 'Oklahoma double stakes',
            'Double points hand',
          ],
          'gold',
          2400,
        );
      }

      if (input.knockLimit === 0) {
        return makeChyron(
          `gin-only-${input.mode ?? 'straight'}`,
          'P1',
          ['GIN ONLY', 'ZERO DEADWOOD'],
          [
            input.mode === 'oklahoma'
              ? 'Ace upcard • 0 Deadwood'
              : 'Straight Gin • 0 Deadwood',
            'Zero deadwood to win',
          ],
          'gold',
          2400,
        );
      }

      return null;
    }

    case 'crazy_eights': {
      if (input.oneCardDangerSeats.length > 0) {
        const first = shortenSeatName(input.oneCardDangerSeats[0].name, 10);
        return makeChyron(
          `c8-one-card-${input.oneCardDangerSeats.map((s) => s.playerId).join('_')}`,
          'P0',
          ['1 CARD!', 'FINAL CARD'],
          [
            input.oneCardDangerSeats.length === 1
              ? first
                ? /^you$/i.test(first)
                  ? 'You’re one card away!'
                  : `${first} is one card away`
                : 'One card left to win'
              : `${input.oneCardDangerSeats.length} seats on 1 card`,
            'One card left to win',
          ],
          'crimson',
          2600,
        );
      }

      if (input.justRecycledStock && input.justRecycledStock.recycledCount > 0) {
        return makeChyron(
          `c8-recycle-${input.justRecycledStock.recycledCount}`,
          'P1',
          ['DECK RECYCLED', 'RESHUFFLED'],
          [
            `${input.justRecycledStock.recycledCount} cards back to stock`,
            'Discard pile reshuffled',
          ],
          'slate',
          2000,
        );
      }

      if (input.pendingDrawCount !== undefined && input.pendingDrawCount >= 4) {
        return makeChyron(
          `c8-draw-stack-${input.pendingDrawCount}`,
          'P1',
          [`DRAW +${input.pendingDrawCount}`, 'DRAW CHAIN'],
          ['Stacked Draw-2 penalty live', 'Penalty stack active'],
          'gold',
          2200,
        );
      }

      return null;
    }

    case 'old_maid': {
      const safeActive = Number.isFinite(input.activePlayersCount)
        ? Math.max(0, Math.floor(input.activePlayersCount))
        : 0;
      const safeRemaining = Number.isFinite(input.totalCardsRemaining)
        ? Math.max(0, Math.floor(input.totalCardsRemaining))
        : 0;
      if (input.hoverTellCaption && input.hoverTellSlotIndex !== undefined) {
        const who = shortenSeatName(input.hoverTellDonorName ?? 'Rival', 9);
        const slotNum = Math.max(1, Math.floor(input.hoverTellSlotIndex) + 1);
        return makeChyron(
          `oldmaid-tell-${slotNum}`,
          'P0',
          ['TELL READ', 'RIVAL TELL'],
          [
            `${who} flinched on #${slotNum}`,
            `Tell spotted on #${slotNum}`,
          ],
          'gold',
          1900,
        );
      }
      if (
        input.isFinalShowdown ||
        (safeActive === 2 && safeRemaining > 0 && safeRemaining <= 5)
      ) {
        return makeChyron(
          `oldmaid-showdown-${safeRemaining}`,
          'P0',
          ['FINAL SHOWDOWN', 'LAST DUEL'],
          [
            safeRemaining > 0
              ? `${safeRemaining} cards left • 1 Queen`
              : 'Head-to-head for safety',
            'Head-to-head for safety',
          ],
          'crimson',
          2600,
        );
      }

      if (safeActive >= 2 && safeRemaining > 0 && safeRemaining <= 9) {
        return makeChyron(
          `oldmaid-one-queen-${safeRemaining}`,
          'P1',
          ['1 QUEEN LEFT', 'QUEEN LIVE'],
          [
            `${safeRemaining} cards left in play`,
            'Dodge the lone Queen',
          ],
          'gold',
          2200,
        );
      }

      return null;
    }

    case 'poker_holdem': {
      const potUsd = `$${Math.max(0, Math.round(input.potChips)).toLocaleString('en-US')}`;
      if (input.isAllInRunout) {
        return makeChyron(
          `poker-allin-${input.street}-${input.potChips}`,
          'P0',
          ['ALL-IN RUNOUT', 'ALL-IN!'],
          [`${potUsd} pot • Cards tabled`, `${potUsd} at stake`],
          'crimson',
          2800,
        );
      }
      if (input.sidePotCount >= 2) {
        return makeChyron(
          `poker-sidepot-${input.sidePotCount}-${input.potChips}`,
          'P1',
          ['SIDE POT LIVE', 'MULTI POT'],
          [`${input.sidePotCount} pots • ${potUsd} total`, `${potUsd} in play`],
          'gold',
          2300,
        );
      }
      if (input.street === 'river' && input.potChips >= 80) {
        return makeChyron(
          `poker-river-${input.potChips}`,
          'P1',
          ['RIVER SWEAT', 'FINAL STREET'],
          [`${potUsd} pot on the river`, 'Final card on the felt'],
          'gold',
          2300,
        );
      }
      return null;
    }

    case 'blackjack': {
      if (input.humanNatural21) {
        return makeChyron(
          'bj-natural-21',
          'P0',
          ['BLACKJACK 21!', 'NATURAL 21'],
          ['Two-card 21 on the deal', 'Natural Blackjack!'],
          'gold',
          2600,
        );
      }
      if (input.dealerBlackjack) {
        return makeChyron(
          'bj-dealer-21',
          'P0',
          ['DEALER 21', 'HOUSE 21'],
          ['House reveals Natural 21', 'Dealer Blackjack'],
          'crimson',
          2600,
        );
      }
      if (input.dealerBusted) {
        return makeChyron(
          'bj-dealer-bust',
          'P0',
          ['DEALER BUST!', 'HOUSE BUST'],
          ['House busted past 21!', 'Live hands collect'],
          'emerald',
          2500,
        );
      }
      if (input.isDealerPeeking || input.insuranceActive) {
        return makeChyron(
          'bj-dealer-peek',
          'P1',
          input.insuranceActive ? ['INSURANCE?', 'DEALER ACE'] : ['DEALER PEEK', 'HOLE CHECK'],
          [
            input.insuranceActive ? 'Dealer shows Ace • 2:1 side bet' : 'Checking hole card for 21',
            'Checking for Blackjack',
          ],
          'crimson',
          2400,
        );
      }
      if (input.splitHandCount >= 2) {
        return makeChyron(
          `bj-split-${input.splitHandCount}`,
          'P1',
          [`${input.splitHandCount} SPLIT HANDS`, 'SPLIT LIVE'],
          [`Playing ${input.splitHandCount} hands vs House`, 'Split hands active'],
          'gold',
          2200,
        );
      }
      if (input.doubleDownActive) {
        return makeChyron(
          'bj-double-down',
          'P1',
          ['DOUBLE DOWN', '2× WAGER'],
          ['Double stake • One card draw', 'One card for 2× stake'],
          'gold',
          2200,
        );
      }
      return null;
    }
  }
}

// ============================================================================
// 5. Decision-Entropy Human Timing Engine (with 6-Max Ceiling & Anti-Tell)
// ============================================================================

export interface HumanTimingBystanderInput {
  seatId: string;
  mascotId: MascotId;
  role?: 'victim' | 'rival' | 'partner' | 'table';
}

export interface ComputeHumanTimingInput {
  mascotId?: MascotId;
  difficulty: DifficultyTier;
  decisionEntropy: number;
  pacePreset: BroadcastPaceInput;
  humanTempoEmaMs?: number;
  isForcedOrTrivial?: boolean;
  isMonsterHand?: boolean;
  isBluff?: boolean;
  rngSeed?: number;
  bystanders?: ReadonlyArray<HumanTimingBystanderInput>;
  isSixMaxRoutineWave?: boolean;
  dramaticContext?:
    | 'queen_drop'
    | 'war_clash'
    | 'moon_threat'
    | 'big_pot'
    | 'gin_knock'
    | 'bluff_tank'
    | 'routine';
}

/**
 * Pure helper mapping elapsed thinking time inside `totalThinkMs` to physical thinking phases:
 * `0–45%` = `'scanning_hand'`, `45–85%` = `'considering_card'`, `85–100%` = `'committing'`.
 */
export function resolveRivalThinkingPhase(
  elapsedMs: number,
  totalThinkMs: number,
): RivalThinkingPhase {
  if (!Number.isFinite(elapsedMs) || !Number.isFinite(totalThinkMs) || totalThinkMs <= 0) {
    return 'idle';
  }
  if (elapsedMs < 0) return 'idle';
  const frac = elapsedMs / totalThinkMs;
  if (frac < 0.45) return 'scanning_hand';
  if (frac < 0.85) return 'considering_card';
  if (frac <= 1.05) return 'committing';
  return 'idle';
}

/**
 * Stage 3 calm physical post-Human-laydown settle beat before the next AI begins thinking:
 * Fast/Snappy 520ms, Normal/Broadcast 1250ms, Relaxed/Cinema 1650ms.
 */
export function computePostHumanLaydownSettleMs(pace?: BroadcastPaceInput): number {
  const norm = normalizeBroadcastPacePreset(pace);
  if (norm === 'snappy') return 520;
  if (norm === 'cinema') return 1650;
  return POST_HUMAN_LAYDOWN_SETTLE_MS;
}

const HOLLYWOOD_TRIGGER_PROB = 0.18;
const HUMAN_TEMPO_BASELINE_MS = 1600;

function computeTempoMirrorFactor(
  mascotId: MascotId | undefined,
  humanTempoEmaMs: number | undefined,
  tempoMirrorStrength: number,
): number {
  if (humanTempoEmaMs === undefined || !Number.isFinite(humanTempoEmaMs) || humanTempoEmaMs <= 0) {
    return 1.0;
  }

  // Strong mirroring for Camille (chameleon): [0.82, 1.22]; subtle global ±15% [0.85, 1.15] for others
  if (mascotId === 'chameleon' || tempoMirrorStrength >= 0.8) {
    const norm = Math.max(-1, Math.min(1, (humanTempoEmaMs - HUMAN_TEMPO_BASELINE_MS) / 900));
    return norm < 0 ? 1 + norm * 0.18 : 1 + norm * 0.22;
  }

  const norm = Math.max(-1, Math.min(1, (humanTempoEmaMs - HUMAN_TEMPO_BASELINE_MS) / 1200));
  const clampedStrength = Math.max(0, Math.min(0.15, tempoMirrorStrength));
  return 1 + norm * clampedStrength;
}

function resolveBystanderExpr(
  mascotId: MascotId,
  role: HumanTimingBystanderInput['role'],
  context: ComputeHumanTimingInput['dramaticContext'],
  tier: HumanTimingDecisionSpec['tier'],
): BystanderReactionExpr {
  if (mascotId === 'aldous' && (context === 'queen_drop' || context === 'moon_threat' || context === 'war_clash' || role === 'victim')) {
    return 'shell_retract';
  }
  if (mascotId === 'clover' && context !== 'queen_drop' && role !== 'victim') {
    return 'ear_perk';
  }
  if (role === 'victim') {
    return context === 'queen_drop' || context === 'war_clash' ? 'shock_jolt' : 'busted_groan';
  }
  if (context === 'bluff_tank') {
    if (mascotId === 'vesper' || mascotId === 'chameleon' || mascotId === 'bramwell') {
      return 'suspicious_squint';
    }
    return 'glint';
  }
  if (context === 'queen_drop' || context === 'moon_threat' || context === 'war_clash') {
    if (mascotId === 'peacock' || mascotId === 'vesper') return 'glint';
    return 'shock_jolt';
  }
  if (context === 'big_pot' || context === 'gin_knock' || tier === 'dramatic') {
    if (mascotId === 'vesper' || mascotId === 'chameleon') return 'suspicious_squint';
    if (mascotId === 'peacock') return 'smug_win';
    if (mascotId === 'clover') return 'ear_perk';
    return 'glint';
  }
  return 'glint';
}

function buildBystanderReactions(
  bystanders: ReadonlyArray<HumanTimingBystanderInput> | undefined,
  tier: HumanTimingDecisionSpec['tier'],
  entropy: number,
  context: ComputeHumanTimingInput['dramaticContext'],
  paceMult: number,
  rng: () => number,
): BystanderReactionSpec[] {
  if (!bystanders || bystanders.length === 0) return [];
  const isDramaticContext = context !== undefined && context !== 'routine';
  if (tier === 'snap' && !isDramaticContext) return [];
  if (tier === 'consider' && entropy < 0.50 && !isDramaticContext) return [];

  const selected: HumanTimingBystanderInput[] = [];
  for (const b of bystanders) {
    const prof = getPersonalityProfile(b.mascotId);
    const exprRate = prof?.bystanderExpressiveness ?? 0.65;
    const triggerChance = isDramaticContext
      ? Math.min(1, exprRate + 0.35)
      : tier === 'dramatic'
        ? Math.min(0.95, exprRate + 0.15)
        : exprRate * 0.7;
    if (rng() <= triggerChance) {
      selected.push(b);
    }
  }

  if (selected.length === 0 && (tier === 'dramatic' || isDramaticContext)) {
    selected.push(bystanders[0]);
  }

  const reactions: BystanderReactionSpec[] = [];
  const count = selected.length;
  for (let idx = 0; idx < count; idx += 1) {
    const b = selected[idx];
    const prof = getPersonalityProfile(b.mascotId);
    const exprStrength = prof?.bystanderExpressiveness ?? 0.65;
    const baseStagger = count <= 1 ? 70 : 60 + Math.round((idx / (count - 1)) * 96);
    const jitterMs = Math.round(rng() * 24);
    const delayMs = Math.max(60, Math.min(180, baseStagger + jitterMs));
    const durationMs = Math.max(
      500,
      Math.min(1800, Math.round((760 + exprStrength * 440) * paceMult)),
    );

    reactions.push({
      seatId: b.seatId,
      mascotId: b.mascotId,
      expr: resolveBystanderExpr(b.mascotId, b.role, context, tier),
      delayMs,
      durationMs,
    });
  }

  return reactions;
}

/**
 * Pure public-only mapping from mascot personality + public decision tier/entropy
 * to the rival's signature physical thinking gesture (`quick_tap`, `slow_scan`,
 * `decoy_slide`, `nervous_shuffle`, `confident_poise`).
 *
 * HARD INVARIANT: Strictly NEVER depends on hidden card strength or `isBluff`!
 */
export function resolveThinkingGestureKind(
  mascotId: MascotId | undefined,
  tier: HumanTimingDecisionSpec['tier'],
  decisionEntropy: number,
  isHollywooding: boolean,
): RivalThinkingGestureKind {
  switch (mascotId) {
    case 'barnaby':
    case 'rocco':
      return tier === 'dramatic' ? 'nervous_shuffle' : 'quick_tap';
    case 'clover':
      return tier === 'snap' ? 'quick_tap' : 'nervous_shuffle';
    case 'vesper':
    case 'chameleon':
    case 'peacock':
      if (tier === 'dramatic' || isHollywooding) return 'decoy_slide';
      return tier === 'consider' || decisionEntropy >= 0.45 ? 'confident_poise' : 'slow_scan';
    case 'bramwell':
    case 'mochi':
      return tier === 'dramatic' ? 'confident_poise' : 'slow_scan';
    case 'aldous':
    case 'pip':
      return tier === 'dramatic' ? 'nervous_shuffle' : 'slow_scan';
    default:
      if (tier === 'snap') return 'quick_tap';
      if (tier === 'dramatic' || isHollywooding) return 'decoy_slide';
      return 'slow_scan';
  }
}

/**
 * Computes human-calibrated decision timing, anti-tell dual-tail Hollywooding,
 * adaptive human-tempo mirroring, fidget cues, staggered bystander reactions,
 * and watchdog lease budgets.
 *
 * Hard math guarantee: 5 consecutive routine AI plays/folds in 6-Max under
 * Broadcast (1.00×) have total overlapped time <= 3500ms.
 */
export function computeHumanTimingDecision(
  input: ComputeHumanTimingInput,
): HumanTimingDecisionSpec {
  const normalizedPace = normalizeBroadcastPacePreset(input.pacePreset);
  const paceProfile = toBroadcastPaceProfile(normalizedPace);
  const profile = getPersonalityProfile(input.mascotId);
  const paceScale = profile?.paceScale ?? 1.0;
  const routineSnapBias = profile?.routineSnapBias ?? 0.65;
  const tempoMirrorStrength = profile?.tempoMirrorStrength ?? 0.15;
  const paceMult = BROADCAST_PACE_MULTIPLIERS[normalizedPace];

  const seed =
    input.rngSeed !== undefined && Number.isFinite(input.rngSeed)
      ? input.rngSeed >>> 0
      : hashTimingFallbackSeed({ ...input, pacePreset: normalizedPace });
  const rng = mulberry32(seed);

  const rawEntropy = Number.isFinite(input.decisionEntropy)
    ? Math.max(0, Math.min(1, input.decisionEntropy))
    : 0.25;
  const effectiveEntropy = input.isForcedOrTrivial ? Math.min(rawEntropy, 0.15) : rawEntropy;

  // Anti-tell dual-tail Hollywooding: 18% identical distribution on BOTH monster hands AND bluffs
  // for Cleo (vesper), Beau (peacock), and Camille (chameleon) at Club / Master tiers!
  const hollywoodRoll = rng.next();
  const canHollywood =
    profile?.hollywoodCapable === true &&
    input.difficulty !== 'relaxed' &&
    !input.isSixMaxRoutineWave &&
    !input.isForcedOrTrivial &&
    (input.isMonsterHand === true || input.isBluff === true);

  const isHollywooding = canHollywood && hollywoodRoll < HOLLYWOOD_TRIGGER_PROB;

  let tier: HumanTimingDecisionSpec['tier'];
  if (isHollywooding) {
    tier = 'dramatic';
  } else if (
    input.isForcedOrTrivial ||
    effectiveEntropy < 0.30 ||
    (input.isSixMaxRoutineWave === true && effectiveEntropy <= 0.55)
  ) {
    tier = 'snap';
  } else if (effectiveEntropy < 0.72) {
    tier = 'consider';
  } else {
    tier = 'dramatic';
  }

  const tempoFactor = computeTempoMirrorFactor(
    input.mascotId,
    input.humanTempoEmaMs,
    tempoMirrorStrength,
  );
  const primaryJitter = rng.next();
  const secondaryJitter = rng.next();

  // Stage 3 Human Poker-TV Pacing Locks (Broadcast 1.00× — calm 2.5× slower human-readable tempo):
  // - snap (routine / forced play): 1,000–1,280ms (quick confident forced moves, organic human variance)
  // - consider (medium multi-choice): 1,450–1,950ms (scanning_hand -> considering_card -> committing)
  // - dramatic (tank: Q♠, Gin Knock, tough Go Fish ask, War climax, Hollywooding): 1,850–2,550ms (+ falsePull decoy!)
  let thinkMs: number;
  if (tier === 'snap') {
    const snapPace = Math.max(0.86, Math.min(1.16, paceScale));
    const biasCompress = 1 - routineSnapBias * 0.08;
    const waveCompress = input.isSixMaxRoutineWave ? 0.94 : 1.0;
    const maxNormalSnap = PRE_ACTION_THINK_ROUTINE_MAX_MS;
    const rawBase =
      (PRE_ACTION_THINK_ROUTINE_MIN_MS + 40 + primaryJitter * (PRE_ACTION_THINK_ROUTINE_MAX_MS - PRE_ACTION_THINK_ROUTINE_MIN_MS)) *
      snapPace *
      biasCompress *
      waveCompress;
    const preTempoBase = Math.max(PRE_ACTION_THINK_ROUTINE_MIN_MS, Math.min(maxNormalSnap, rawBase));
    const minScaledSnap =
      normalizedPace === 'snappy' ? 420 : PRE_ACTION_THINK_ROUTINE_MIN_MS;
    const maxScaledSnap = Math.round(maxNormalSnap * 1.18 * paceMult);
    thinkMs = Math.max(
      minScaledSnap,
      Math.min(maxScaledSnap, Math.round(preTempoBase * tempoFactor * paceMult)),
    );
  } else if (tier === 'consider') {
    const rawBase =
      (PRE_ACTION_THINK_MEDIUM_MIN_MS + 60 + Math.max(0, effectiveEntropy - 0.30) * 450 + primaryJitter * 280) *
      paceScale;
    const preTempoBase = Math.max(PRE_ACTION_THINK_MEDIUM_MIN_MS, Math.min(PRE_ACTION_THINK_MEDIUM_MAX_MS, rawBase));
    const minConsiderFloor =
      tempoFactor < 0.95
        ? Math.round(PRE_ACTION_THINK_MEDIUM_MIN_MS * 0.78 * paceMult)
        : Math.round(PRE_ACTION_THINK_MEDIUM_MIN_MS * paceMult);
    thinkMs = Math.max(
      minConsiderFloor,
      Math.min(Math.round(PRE_ACTION_THINK_MEDIUM_MAX_MS * 1.28 * paceMult), Math.round(preTempoBase * tempoFactor * paceMult)),
    );
  } else if (isHollywooding) {
    // Strictly identical formula for 'monster' and 'bluff' so timing NEVER leaks hand strength!
    const rawBase = (PRE_ACTION_THINK_TANK_MIN_MS + 120 + primaryJitter * 560) * paceScale;
    const preTempoBase = Math.max(PRE_ACTION_THINK_TANK_MIN_MS, Math.min(PRE_ACTION_THINK_TANK_MAX_MS, rawBase));
    thinkMs = Math.max(
      Math.round(PRE_ACTION_THINK_TANK_MIN_MS * 0.80 * paceMult),
      Math.min(Math.round(PRE_ACTION_THINK_TANK_MAX_MS * 1.28 * paceMult), Math.round(preTempoBase * tempoFactor * paceMult)),
    );
  } else {
    const rawBase =
      (PRE_ACTION_THINK_TANK_MIN_MS + effectiveEntropy * 480 + primaryJitter * 360) * paceScale;
    const preTempoBase = Math.max(PRE_ACTION_THINK_TANK_MIN_MS, Math.min(PRE_ACTION_THINK_TANK_MAX_MS, rawBase));
    thinkMs = Math.max(
      Math.round(PRE_ACTION_THINK_TANK_MIN_MS * 0.80 * paceMult),
      Math.min(Math.round(PRE_ACTION_THINK_TANK_MAX_MS * 1.28 * paceMult), Math.round(preTempoBase * tempoFactor * paceMult)),
    );
  }

  let overlapTailMs: number;
  if (tier === 'snap') {
    overlapTailMs =
      normalizedPace === 'snappy' ? 90 : normalizedPace === 'cinema' ? 60 : 120;
  } else if (tier === 'consider') {
    overlapTailMs =
      normalizedPace === 'snappy' ? 60 : normalizedPace === 'cinema' ? 0 : 40;
  } else {
    overlapTailMs = 0;
  }

  let fidgetCardCount: number;
  let falsePull: boolean;
  if (tier === 'snap') {
    fidgetCardCount = effectiveEntropy > 0.18 && secondaryJitter > 0.65 ? 1 : 0;
    falsePull = false;
  } else if (tier === 'consider') {
    fidgetCardCount = secondaryJitter > 0.55 ? 2 : 1;
    falsePull = effectiveEntropy >= 0.45 && secondaryJitter > 0.72;
  } else {
    fidgetCardCount = secondaryJitter > 0.50 ? 3 : 2;
    // Dramatic plays (Q♠, Gin Knock, tough Go Fish ask, War climax, Hollywood) ALWAYS emit decoy hesitation!
    falsePull = true;
  }

  const effectiveContext = isHollywooding ? 'bluff_tank' : input.dramaticContext;
  const bystanderReactions = buildBystanderReactions(
    input.bystanders,
    tier,
    effectiveEntropy,
    effectiveContext,
    paceMult,
    () => rng.next(),
  );

  const leaseMs = Math.max(1200, thinkMs + 2200);
  const scanningHandEndMs = Math.round(thinkMs * 0.45);
  const consideringCardEndMs = Math.round(thinkMs * 0.85);
  const thinkingGestureKind = resolveThinkingGestureKind(
    input.mascotId,
    tier,
    effectiveEntropy,
    isHollywooding,
  );

  const thinkingTier: PreActionThinkTier =
    tier === 'dramatic' ? 'tank' : tier === 'consider' ? 'medium' : 'routine';
  const isTankDecision = thinkingTier === 'tank';
  const tablePaceMult = getTablePaceMultiplier(normalizedPace);
  const basePostHold =
    thinkingTier === 'tank'
      ? POST_ACTION_HOLD_MIN_MS + (POST_ACTION_HOLD_MAX_MS - POST_ACTION_HOLD_MIN_MS) * (0.60 + secondaryJitter * 0.40)
      : thinkingTier === 'medium'
        ? POST_ACTION_HOLD_MIN_MS + (POST_ACTION_HOLD_MAX_MS - POST_ACTION_HOLD_MIN_MS) * (0.30 + secondaryJitter * 0.40)
        : POST_ACTION_HOLD_MIN_MS + (POST_ACTION_HOLD_MAX_MS - POST_ACTION_HOLD_MIN_MS) * (0.10 + secondaryJitter * 0.35);
  const postActionHoldMs = Math.max(360, Math.round(basePostHold * tablePaceMult));
  // Rare spoken "thinking..." cue on genuine tank beats (~38%) — identical distribution for monster & bluff!
  const spokenIntent = isTankDecision && secondaryJitter < 0.38 ? ('thinking' as const) : undefined;

  return {
    tier,
    decisionEntropy: effectiveEntropy,
    thinkMs,
    overlapTailMs,
    isHollywooding,
    fidgetCardCount,
    falsePull,
    bystanderReactions,
    leaseMs,
    pacePreset: normalizedPace,
    paceProfile,
    thinkingPhaseSchedule: {
      scanningHandEndMs,
      consideringCardEndMs,
      committingStartMs: consideringCardEndMs,
    },
    postHumanSettleMs: computePostHumanLaydownSettleMs(normalizedPace),
    thinkingGestureKind,
    thinkingTier,
    isTankDecision,
    preActionThinkMs: thinkMs,
    postActionHoldMs,
    ...(spokenIntent ? { spokenIntent } : {}),
  };
}

// ============================================================================
// 5B. Cross-Table Camaraderie Reactions & Brand-New Gin Meld Detector
// ============================================================================

export type CamaraderieBeatKind =
  | 'war_spoils'
  | 'war_tie'
  | 'war_royal_clash'
  | 'war_near_miss'
  | 'go_fish_book'
  | 'go_fish_catch'
  | 'go_fish_wish'
  | 'go_fish_hook_busted'
  | 'hearts_qspade'
  | 'hearts_queen_stalking'
  | 'hearts_broken'
  | 'hearts_moon'
  | 'hearts_moon_broken'
  | 'hearts_jack_snag'
  | 'hearts_pass_poison'
  | 'old_maid_pair'
  | 'old_maid_close_call'
  | 'old_maid_tell_read'
  | 'gin_knock'
  | 'gin_meld'
  | 'gin_snatch'
  | 'wild_eight_slam'
  | 'crazy_draw_attack'
  | 'crazy_special_card'
  | 'crazy_one_card'
  | 'poker_all_in'
  | 'poker_big_raise'
  | 'poker_bluff_caught'
  | 'poker_cooler_showdown'
  | 'blackjack_dealer_bust'
  | 'blackjack_natural_21'
  | 'blackjack_bold_double'
  | 'blackjack_split_action'
  | 'blackjack_dealer_21';

export interface CamaraderieSeatInput {
  seatId: string;
  mascotId: MascotId;
}

export interface BuildCamaraderieInput {
  kind: CamaraderieBeatKind;
  seatedRivals: ReadonlyArray<CamaraderieSeatInput>;
  winnerId?: string;
  actorId?: string;
  victimId?: string;
  durationMs?: number;
}

const SMUG_WINNER_MASCOTS = new Set<MascotId>([
  'vesper',
  'peacock',
  'rocco',
  'chameleon',
  'mochi',
]);

const AMUSED_BYSTANDER_MASCOTS = new Set<MascotId>([
  'rocco',
  'barnaby',
  'peacock',
  'vesper',
  'chameleon',
  'pip',
]);

/**
 * Generates synchronized multi-rival camaraderie reactions for every seated AI friend on big card beats
 * (winner celebrates/smugs, victim winces/shocks, bystanders glance at the victim/felt and chuckle or gasp).
 */
export function buildCamaraderieReactions(
  input: BuildCamaraderieInput,
): CamaraderieReaction[] {
  if (!input.seatedRivals || input.seatedRivals.length === 0) return [];
  const defaultDuration =
    input.kind === 'war_spoils'
      ? 1550
      : input.kind === 'hearts_qspade' || input.kind === 'hearts_moon' || input.kind === 'gin_knock'
        ? 1500
        : 1300;
  const durationMs =
    input.durationMs !== undefined && Number.isFinite(input.durationMs)
      ? Math.max(600, Math.round(input.durationMs))
      : defaultDuration;

  const focusWinner = input.winnerId ?? input.actorId;
  const focusVictim = input.victimId;
  const isHighShockHit =
    input.kind === 'hearts_qspade' ||
    input.kind === 'hearts_moon' ||
    input.kind === 'hearts_moon_broken' ||
    input.kind === 'war_spoils' ||
    input.kind === 'war_royal_clash' ||
    input.kind === 'gin_knock' ||
    input.kind === 'old_maid_close_call' ||
    input.kind === 'old_maid_tell_read' ||
    input.kind === 'go_fish_hook_busted' ||
    input.kind === 'go_fish_wish' ||
    input.kind === 'crazy_one_card' ||
    input.kind === 'poker_all_in' ||
    input.kind === 'poker_bluff_caught' ||
    input.kind === 'poker_cooler_showdown' ||
    input.kind === 'blackjack_dealer_21';

  const reactions: CamaraderieReaction[] = [];
  for (const rival of input.seatedRivals) {
    const { seatId, mascotId } = rival;

    if (input.kind === 'war_tie') {
      reactions.push({
        seatId,
        emotion: mascotId === 'aldous' ? 'wince' : 'shock',
        lookAtSeatId: 'human',
        lookAtFelt: true,
        durationMs,
      });
      continue;
    }

    if (input.kind === 'hearts_pass_poison') {
      if (focusWinner && seatId === focusWinner) {
        reactions.push({
          seatId,
          emotion: mascotId === 'clover' ? 'amused' : 'smug',
          lookAtSeatId: 'human',
          lookAtFelt: false,
          durationMs,
        });
      }
      continue;
    }

    if (input.kind === 'crazy_one_card') {
      if (focusWinner && seatId === focusWinner) {
        reactions.push({
          seatId,
          emotion: mascotId === 'clover' ? 'cheer' : 'smug',
          lookAtFelt: true,
          durationMs,
        });
      } else {
        reactions.push({
          seatId,
          emotion: mascotId === 'aldous' ? 'wince' : 'shock',
          ...(focusWinner ? { lookAtSeatId: focusWinner } : {}),
          lookAtFelt: true,
          durationMs,
        });
      }
      continue;
    }

    if (input.kind === 'hearts_queen_stalking') {
      if (focusWinner && seatId === focusWinner) {
        reactions.push({
          seatId,
          emotion: mascotId === 'clover' ? 'cheer' : 'smug',
          lookAtFelt: true,
          durationMs,
        });
      } else {
        reactions.push({
          seatId,
          emotion: mascotId === 'aldous' || mascotId === 'bramwell' ? 'wince' : 'shock',
          ...(focusWinner ? { lookAtSeatId: focusWinner } : {}),
          lookAtFelt: true,
          durationMs,
        });
      }
      continue;
    }

    if (input.kind === 'poker_all_in') {
      if (focusWinner && seatId === focusWinner) {
        reactions.push({
          seatId,
          emotion: mascotId === 'clover' ? 'cheer' : 'smug',
          lookAtFelt: true,
          durationMs,
        });
      } else {
        reactions.push({
          seatId,
          emotion: mascotId === 'aldous' || mascotId === 'bramwell' ? 'wince' : 'shock',
          ...(focusWinner ? { lookAtSeatId: focusWinner } : {}),
          lookAtFelt: true,
          durationMs,
        });
      }
      continue;
    }

    if (
      input.kind === 'blackjack_dealer_bust' ||
      input.kind === 'blackjack_natural_21' ||
      input.kind === 'blackjack_bold_double' ||
      input.kind === 'blackjack_split_action'
    ) {
      // Cooperative casino rail camaraderie — animal teammates celebrate WITH you against the House!
      reactions.push({
        seatId,
        emotion:
          input.kind === 'blackjack_dealer_bust' || input.kind === 'blackjack_natural_21'
            ? 'cheer'
            : mascotId === 'clover' || mascotId === 'barnaby' || mascotId === 'rocco'
              ? 'cheer'
              : 'amused',
        lookAtSeatId: focusWinner && focusWinner !== seatId ? focusWinner : 'human',
        lookAtFelt: true,
        durationMs,
      });
      continue;
    }

    if (input.kind === 'blackjack_dealer_21') {
      // Shared rail groan when the House flips Natural 21!
      reactions.push({
        seatId,
        emotion: mascotId === 'aldous' || mascotId === 'bramwell' ? 'wince' : 'shock',
        lookAtFelt: true,
        durationMs,
      });
      continue;
    }

    if (focusVictim && seatId === focusVictim) {
      const victimLookAt =
        focusWinner && focusWinner !== seatId ? focusWinner : undefined;
      reactions.push({
        seatId,
        emotion: isHighShockHit ? 'shock' : 'wince',
        ...(victimLookAt ? { lookAtSeatId: victimLookAt } : {}),
        lookAtFelt: true,
        durationMs,
      });
      continue;
    }

    if (focusWinner && seatId === focusWinner) {
      const isAggressiveWin =
        input.kind === 'hearts_qspade' ||
        input.kind === 'wild_eight_slam' ||
        input.kind === 'crazy_draw_attack' ||
        input.kind === 'crazy_special_card' ||
        input.kind === 'gin_knock' ||
        input.kind === 'gin_snatch' ||
        input.kind === 'go_fish_catch' ||
        input.kind === 'go_fish_hook_busted' ||
        input.kind === 'war_spoils' ||
        input.kind === 'war_royal_clash';
      const emotion: CamaraderieEmotion =
        SMUG_WINNER_MASCOTS.has(mascotId) || (isAggressiveWin && mascotId !== 'clover')
          ? 'smug'
          : 'cheer';
      const winnerLookAt =
        focusVictim && focusVictim !== seatId ? focusVictim : undefined;
      reactions.push({
        seatId,
        emotion,
        ...(winnerLookAt ? { lookAtSeatId: winnerLookAt } : {}),
        lookAtFelt: true,
        durationMs,
      });
      continue;
    }

    // Seated bystander reacting to their table friends (never staring off into space!)
    const targetLookAt =
      focusVictim && focusVictim !== seatId
        ? focusVictim
        : focusWinner && focusWinner !== seatId
          ? focusWinner
          : undefined;
    let bystanderEmotion: CamaraderieEmotion;
    if (
      input.kind === 'old_maid_tell_read' ||
      input.kind === 'go_fish_hook_busted' ||
      input.kind === 'hearts_moon_broken'
    ) {
      bystanderEmotion =
        input.kind === 'hearts_moon_broken' || mascotId === 'clover' ? 'cheer' : 'amused';
    } else if (
      input.kind === 'go_fish_book' ||
      input.kind === 'old_maid_pair' ||
      input.kind === 'gin_meld' ||
      input.kind === 'hearts_jack_snag'
    ) {
      bystanderEmotion =
        mascotId === 'clover'
          ? 'cheer'
          : AMUSED_BYSTANDER_MASCOTS.has(mascotId)
            ? 'amused'
            : 'wince';
    } else if (isHighShockHit) {
      bystanderEmotion = AMUSED_BYSTANDER_MASCOTS.has(mascotId)
        ? 'amused'
        : mascotId === 'aldous' || mascotId === 'bramwell'
          ? 'wince'
          : 'shock';
    } else {
      bystanderEmotion = AMUSED_BYSTANDER_MASCOTS.has(mascotId) ? 'amused' : 'shock';
    }

    reactions.push({
      seatId,
      emotion: bystanderEmotion,
      ...(targetLookAt ? { lookAtSeatId: targetLookAt } : {}),
      lookAtFelt: true,
      durationMs,
    });
  }

  return reactions;
}

/**
 * Pure detector for Gin Rummy `gin_meld_formed`: returns a brand-new 3+ card Meld (`set` | `run`)
 * strictly when `drawnCard` completes a newly formed meld in the player's own hand.
 */
export function detectNewlyFormedGinMeld(
  beforeHand: readonly Card[],
  afterHand: readonly Card[],
  drawnCard: Card | undefined | null,
): { cards: Card[]; meldKind: 'set' | 'run' } | null {
  if (!drawnCard || afterHand.length < 3) return null;
  if (!afterHand.some((c) => c.id === drawnCard.id)) return null;

  const beforeSol = solveOptimalGinMelds(beforeHand);
  const afterSol = solveOptimalGinMelds(afterHand);
  if (afterSol.melds.length <= beforeSol.melds.length) {
    return null;
  }

  const priorMeldSignatures = new Set(
    beforeSol.melds.map((m) =>
      m.cards
        .map((c) => c.id)
        .sort()
        .join('|'),
    ),
  );

  for (const meld of afterSol.melds) {
    if (meld.cards.length < 3) continue;
    if (!meld.cards.some((c) => c.id === drawnCard.id)) continue;
    const withoutDrawnSig = meld.cards
      .filter((c) => c.id !== drawnCard.id)
      .map((c) => c.id)
      .sort()
      .join('|');
    if (priorMeldSignatures.has(withoutDrawnSig)) continue;
    return {
      cards: meld.cards.map((c) => ({ ...c })),
      meldKind: meld.kind,
    };
  }
  return null;
}

/**
 * Computes exact total elapsed wall-clock ms for a consecutive wave of AI decisions
 * where seat `i+1` overlaps the last `overlapTailMs` of seat `i`.
 */
export function computeOverlappedWaveMs(
  decisions: ReadonlyArray<Pick<HumanTimingDecisionSpec, 'thinkMs' | 'overlapTailMs'>>,
): number {
  if (decisions.length === 0) return 0;
  let total = decisions[0].thinkMs;
  for (let i = 1; i < decisions.length; i += 1) {
    const overlap = Math.min(decisions[i - 1].thinkMs, decisions[i - 1].overlapTailMs);
    total += Math.max(0, decisions[i].thinkMs - overlap);
  }
  return total;
}

function hashTimingFallbackSeed(input: ComputeHumanTimingInput): number {
  let h = 0x811c9dc5;
  // Never distinguish isMonsterHand vs isBluff in fallback seed so timing cannot leak hand strength!
  const isSpecialHand = input.isMonsterHand || input.isBluff ? 1 : 0;
  const key = `${input.mascotId ?? 'none'}|${input.difficulty}|${input.pacePreset}|${Math.round(
    (Number.isFinite(input.decisionEntropy) ? input.decisionEntropy : 0.25) * 1000,
  )}|${isSpecialHand}`;
  for (let i = 0; i < key.length; i += 1) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

// ============================================================================
// 6. Omniscient Post-Hand Turning-Point Replay Builders (ALL 6 Launch Games)
// ============================================================================

export interface PostHandHistoryBeatInput {
  seq: number;
  turn?: number;
  actorId: string;
  actorName: string;
  victimId?: string;
  victimName?: string;
  kind: string;
  cards?: Card[];
  pointsDelta?: number;
  humanWinPctAfter?: number;
  summary?: string;
  /** Optional omniscient per-turn table snapshot for X-Ray rewind & exact Gin deadwood equity. */
  tableSnapshot?: PostHandTurnTableSnapshot;
  /** Optional Gin Rummy remaining stock count at this beat. */
  stockRemaining?: number;
  /** Optional Gin Rummy knock limit at this beat (default 10; 0..10 in Oklahoma). */
  knockLimit?: number;
  /** Optional flag indicating whether Human acts next after this beat. */
  isHumanTurnAfter?: boolean;
}

export interface PostHandBluffEventInput {
  mascotId: MascotId;
  actorName: string;
  turn: number;
  tellKind?: TellKind;
  wasBluff: boolean;
  fooledHuman?: boolean;
  customLine?: string;
}

export interface PostHandPlayerSnapshotInput {
  id: string;
  name: string;
  isHuman: boolean;
  mascotId?: MascotId;
  score?: number;
  handPoints?: number;
  hand: Card[];
}

export interface PostHandBroadcastSummaryInput {
  gameId: GameId;
  handNumber: number;
  humanId?: string;
  winnerId: string;
  winnerName: string;
  players: ReadonlyArray<PostHandPlayerSnapshotInput>;
  history: ReadonlyArray<PostHandHistoryBeatInput>;
  bluffEvents?: ReadonlyArray<PostHandBluffEventInput>;
  ginShowdown?: GinShowdownSequence | null;
  warSpoilsReveals?: ReadonlyArray<WarSpoilsRevealState>;
  /** Optional Step-0 initial deal snapshot before Turn 1 for X-Ray scrubbing. */
  initialTableSnapshot?: PostHandTurnTableSnapshot;
  /** Optional Gin Rummy knock limit for the hand (default 10; 0..10 in Oklahoma). */
  ginKnockLimit?: number;
  /** Optional session-memory turning-point rival callback for Showdown. */
  showdownCallback?: PostHandShowdownCallback;
}

function clampPct(v: number): number {
  if (!Number.isFinite(v)) return 50;
  return Math.max(0, Math.min(100, Math.round(v * 10) / 10));
}

export interface GinOmniscientEquityOptions {
  knockLimit?: number;
  stockRemaining?: number;
  isHumanTurn?: boolean;
  /** Optional 1-based turn index (0 = opening deal) for early-turn uncertainty dampening. */
  turnNumber?: number;
}

interface GinEffectiveEval {
  deadwoodPoints: number;
  meldCount: number;
  meldedCardCount: number;
  handSize: number;
}

function evaluateGinEffectiveHand(hand: readonly Card[]): GinEffectiveEval {
  const handSize = hand.length;
  if (handSize === 0) {
    return { deadwoodPoints: 0, meldCount: 0, meldedCardCount: 0, handSize: 0 };
  }
  const full = solveOptimalGinMelds(hand);
  // In Gin Rummy, an 11-card hand is mid-turn (post-draw, pre-discard): evaluate optimal 10-card post-discard deadwood (or Big Gin = 0).
  if (handSize === 11) {
    if (full.deadwoodPoints === 0) {
      return {
        deadwoodPoints: 0,
        meldCount: full.melds.length,
        meldedCardCount: 11,
        handSize: 11,
      };
    }
    let maxDwVal = 0;
    for (let i = 0; i < full.deadwood.length; i += 1) {
      const v = ginDeadwoodValue(full.deadwood[i].rank);
      if (v > maxDwVal) maxDwVal = v;
    }
    // Dropping the highest-value deadwood card achieves exact (full.deadwoodPoints - maxDwVal, 11 - full.deadwood.length).
    // Proof: for any card c with v(c) <= maxDwVal, DW(H \ {c}) >= full.deadwoodPoints - v(c) >= bestDw,
    // and any tie at v(c) === maxDwVal cannot exceed solveOptimalGinMelds(H)'s tie-broken meldedCardCount.
    // Hence only cards strictly heavier than maxDwVal can ever improve (bestDw, bestMelded).
    let bestDw = full.deadwoodPoints - maxDwVal;
    let bestMelded = handSize - full.deadwood.length;
    let bestMeldCount = full.melds.length;
    if (maxDwVal < 10) {
      const sub: Card[] = new Array(10);
      for (let i = 0; i < 11; i += 1) {
        if (ginDeadwoodValue(hand[i].rank) <= maxDwVal) continue;
        let k = 0;
        for (let j = 0; j < 11; j += 1) {
          if (j !== i) {
            sub[k] = hand[j];
            k += 1;
          }
        }
        const sol = solveOptimalGinMelds(sub);
        const melded = 10 - sol.deadwood.length;
        if (sol.deadwoodPoints < bestDw || (sol.deadwoodPoints === bestDw && melded > bestMelded)) {
          bestDw = sol.deadwoodPoints;
          bestMelded = melded;
          bestMeldCount = sol.melds.length;
        }
      }
    }
    return {
      deadwoodPoints: bestDw,
      meldCount: bestMeldCount,
      meldedCardCount: bestMelded,
      handSize: 10,
    };
  }
  return {
    deadwoodPoints: full.deadwoodPoints,
    meldCount: full.melds.length,
    meldedCardCount: handSize - full.deadwood.length,
    handSize,
  };
}

function computeGinEquityFromDeadwood(
  humanDw: number,
  rivalDw: number,
  opts?: GinOmniscientEquityOptions & {
    humanMeldedCards?: number;
    rivalMeldedCards?: number;
    humanHasCards?: boolean;
    rivalHasCards?: boolean;
  },
): number {
  const knockLimit =
    opts?.knockLimit !== undefined && Number.isFinite(opts.knockLimit)
      ? Math.max(0, Math.floor(opts.knockLimit))
      : 10;
  const stockRemaining =
    opts?.stockRemaining !== undefined && Number.isFinite(opts.stockRemaining)
      ? Math.max(0, Math.floor(opts.stockRemaining))
      : 20;
  const turnNumber =
    opts?.turnNumber !== undefined && Number.isFinite(opts.turnNumber)
      ? Math.max(0, Math.floor(opts.turnNumber))
      : undefined;
  const isHumanTurn = opts?.isHumanTurn;
  const humanHasCards = opts?.humanHasCards ?? true;
  const rivalHasCards = opts?.rivalHasCards ?? true;

  const dwDiff = rivalDw - humanDw; // positive favors Human
  const humanCanKnock = humanHasCards && humanDw <= knockLimit;
  const rivalCanKnock = rivalHasCards && rivalDw <= knockLimit;

  // Turn-progress & remaining-stock dampening:
  // Early in a hand (Turns 1..6 / 25+ unseen stock draws left), a deadwood lead is far from decisive.
  // Late in a hand (stockRemaining <= 12), deadwood gaps sharpen toward Stock-Wall / Knock resolution
  // (never let turnNumber override an actual near-Wall low stockRemaining <= 12!).
  const stockScale =
    stockRemaining > 12
      ? 0.52 + 0.48 * (1 - Math.min(1, (stockRemaining - 12) / 19))
      : 1 + (12 - stockRemaining) * 0.036;
  const timeScale =
    turnNumber !== undefined && turnNumber <= 6 && stockRemaining >= 18
      ? Math.min(stockScale, 0.56 + (turnNumber / 6) * 0.22)
      : stockScale;

  let baseScore = dwDiff * 0.056;
  if (opts?.humanMeldedCards !== undefined && opts?.rivalMeldedCards !== undefined) {
    baseScore += (opts.humanMeldedCards - opts.rivalMeldedCards) * 0.025;
  }

  let knockTerm = 0;
  if (rivalCanKnock && !humanCanKnock) {
    knockTerm = -(isHumanTurn === false || rivalDw === 0 ? 1.85 : 1.15);
  } else if (humanCanKnock && !rivalCanKnock) {
    knockTerm = isHumanTurn === true || humanDw === 0 ? 1.85 : 1.15;
  } else if (humanCanKnock && rivalCanKnock) {
    knockTerm = dwDiff * 0.14;
    if (humanDw === 0 && rivalDw > 0) knockTerm += 0.65;
    else if (rivalDw === 0 && humanDw > 0) knockTerm -= 0.65;
    if (isHumanTurn === true) knockTerm += 0.35;
    else if (isHumanTurn === false) knockTerm -= 0.35;
  }

  const knockWeight = 0.75 + 0.25 * Math.min(1.2, timeScale);
  let score = baseScore * timeScale + knockTerm * knockWeight;

  // Smooth symmetric saturation when NEITHER player is knock-ready and unseen stock remains:
  // Keeps Turns 1..6 (stockRemaining >= 25 or turnNumber <= 6 with stockRemaining > 12) realistically inside ~18%..82%,
  // and prevents >92% / <8% until a player is genuinely knock-ready (DW <= knockLimit) or late in the hand (stock <= 12).
  const effStock =
    stockRemaining > 12 && turnNumber !== undefined && turnNumber <= 6
      ? Math.max(stockRemaining, 31 - turnNumber)
      : stockRemaining;
  if (!humanCanKnock && !rivalCanKnock && effStock > 12) {
    const maxLogit = 2.30 - 0.85 * Math.min(1, (effStock - 12) / 13);
    score = maxLogit * Math.tanh(score / maxLogit);
  }

  const rawPct = 100 / (1 + Math.exp(-score));
  return Math.max(3, Math.min(97, Math.round(rawPct * 10) / 10));
}

/**
 * Omniscient post-hand Gin Rummy human win-probability model using exact optimal meld/deadwood solving,
 * knock-readiness thresholds, Gin premiums, active-turn tempo, and Stock-Wall urgency.
 * Strictly for post-hand omniscient X-Ray replay (bounded [3, 97] during live play).
 */
export function computeGinOmniscientHumanWinPct(
  humanHand: readonly Card[],
  rivalHand: readonly Card[],
  opts?: GinOmniscientEquityOptions,
): number {
  if (humanHand.length === 0 && rivalHand.length === 0) return 50;
  const hEval = evaluateGinEffectiveHand(humanHand);
  const rEval = evaluateGinEffectiveHand(rivalHand);
  return computeGinEquityFromDeadwood(hEval.deadwoodPoints, rEval.deadwoodPoints, {
    ...opts,
    humanMeldedCards: hEval.meldedCardCount,
    rivalMeldedCards: rEval.meldedCardCount,
    humanHasCards: hEval.handSize > 0,
    rivalHasCards: rEval.handSize > 0,
  });
}

const HEARTS_SUIT_SORT_ORDER: Readonly<Record<Suit, number>> = {
  clubs: 0,
  diamonds: 1,
  spades: 2,
  hearts: 3,
};

function sortGinMeldCards(cards: readonly Card[]): Card[] {
  const cloned = cards.map((c) => ({ ...c }));
  if (cloned.length <= 1) return cloned;
  const isSameSuit = cloned.every((c) => c.suit === cloned[0].suit);
  if (isSameSuit) {
    return cloned.sort((a, b) => ginRunOrder(a.rank) - ginRunOrder(b.rank));
  }
  return cloned.sort((a, b) => {
    if (a.rank !== b.rank) return ginRunOrder(a.rank) - ginRunOrder(b.rank);
    return SUIT_SORT_ORDER[a.suit] - SUIT_SORT_ORDER[b.suit];
  });
}

function sortGinDeadwoodCards(cards: readonly Card[]): Card[] {
  return cards
    .map((c) => ({ ...c }))
    .sort((a, b) => {
      const ordDiff = ginRunOrder(a.rank) - ginRunOrder(b.rank);
      if (ordDiff !== 0) return ordDiff;
      return SUIT_SORT_ORDER[a.suit] - SUIT_SORT_ORDER[b.suit];
    });
}

function sortGinMeldList(melds: readonly (readonly Card[])[]): Card[][] {
  return melds
    .map((m) => sortGinMeldCards(m))
    .filter((m) => m.length > 0)
    .sort((a, b) => {
      const ordA = ginRunOrder(a[0].rank);
      const ordB = ginRunOrder(b[0].rank);
      if (ordA !== ordB) return ordA - ordB;
      return SUIT_SORT_ORDER[a[0].suit] - SUIT_SORT_ORDER[b[0].suit];
    });
}

function sortBookMeldList(melds: readonly (readonly Card[])[]): Card[][] {
  return melds
    .map((m) =>
      m
        .map((c) => ({ ...c }))
        .sort((a, b) => {
          if (a.rank !== b.rank) return a.rank - b.rank;
          return SUIT_SORT_ORDER[a.suit] - SUIT_SORT_ORDER[b.suit];
        }),
    )
    .filter((m) => m.length > 0)
    .sort((a, b) => {
      if (a[0].rank !== b[0].rank) return a[0].rank - b[0].rank;
      return SUIT_SORT_ORDER[a[0].suit] - SUIT_SORT_ORDER[b[0].suit];
    });
}

function partitionGinHandSorted(cards: readonly Card[]): {
  melds: Card[][];
  deadwood: Card[];
  ordered: Card[];
} {
  if (cards.length === 0) {
    return { melds: [], deadwood: [], ordered: [] };
  }
  const sol = solveOptimalGinMelds(cards);
  const melds = sortGinMeldList(sol.melds.map((m) => m.cards));
  const deadwood = sortGinDeadwoodCards(sol.deadwood);
  return {
    melds,
    deadwood,
    ordered: [...melds.flat(), ...deadwood],
  };
}

function sortCardsForGame(gameId: GameId, cards: readonly Card[]): Card[] {
  if (cards.length === 0) return [];
  switch (gameId) {
    case 'gin_rummy':
      return partitionGinHandSorted(cards).ordered;
    case 'hearts':
      return cards
        .map((c) => ({ ...c }))
        .sort((a, b) => {
          const suitDiff = HEARTS_SUIT_SORT_ORDER[a.suit] - HEARTS_SUIT_SORT_ORDER[b.suit];
          if (suitDiff !== 0) return suitDiff;
          return a.rank - b.rank;
        });
    case 'classic_war':
      return cards
        .map((c) => ({ ...c }))
        .sort((a, b) => {
          if (b.rank !== a.rank) return b.rank - a.rank;
          return SUIT_SORT_ORDER[a.suit] - SUIT_SORT_ORDER[b.suit];
        });
    case 'go_fish':
    case 'old_maid':
    case 'crazy_eights':
    default:
      return cards
        .map((c) => ({ ...c }))
        .sort((a, b) => {
          if (a.rank !== b.rank) return a.rank - b.rank;
          return SUIT_SORT_ORDER[a.suit] - SUIT_SORT_ORDER[b.suit];
        });
  }
}

function orderGinHandWithExplicitMelds(
  cards: readonly Card[],
  explicitMelds: readonly (readonly Card[])[] | undefined,
): Card[] | null {
  if (!explicitMelds || explicitMelds.length === 0) return null;
  const handIds = new Set(cards.map((c) => c.id));
  const usedIds = new Set<string>();
  const flattened: Card[] = [];
  for (const meld of explicitMelds) {
    for (const c of meld) {
      if (!handIds.has(c.id) || usedIds.has(c.id)) return null;
      usedIds.add(c.id);
      flattened.push({ ...c });
    }
  }
  const remaining = sortGinDeadwoodCards(cards.filter((c) => !usedIds.has(c.id)));
  return [...flattened, ...remaining];
}

function sortTableSnapshot(
  gameId: GameId,
  snap: PostHandTurnTableSnapshot,
  humanId: string,
): PostHandTurnTableSnapshot {
  const sortedRivalHands: Record<string, Card[]> = {};
  let meldsBySeat: Record<string, Card[][]> | undefined;

  if (snap.meldsBySeat) {
    meldsBySeat = {};
    for (const [seatId, seatMelds] of Object.entries(snap.meldsBySeat)) {
      meldsBySeat[seatId] =
        gameId === 'gin_rummy'
          ? sortGinMeldList(seatMelds)
          : sortBookMeldList(seatMelds);
    }
  }

  let sortedHumanHand: Card[];
  if (gameId === 'gin_rummy') {
    const explicitHuman = orderGinHandWithExplicitMelds(snap.humanHand, meldsBySeat?.[humanId]);
    if (explicitHuman) {
      sortedHumanHand = explicitHuman;
    } else {
      const hPart = partitionGinHandSorted(snap.humanHand);
      sortedHumanHand = hPart.ordered;
      if (!snap.meldsBySeat) {
        meldsBySeat = { [humanId]: hPart.melds };
      }
    }
    for (const [seatId, cards] of Object.entries(snap.rivalHands)) {
      const explicitRival = orderGinHandWithExplicitMelds(cards, meldsBySeat?.[seatId]);
      if (explicitRival) {
        sortedRivalHands[seatId] = explicitRival;
      } else {
        const rPart = partitionGinHandSorted(cards);
        sortedRivalHands[seatId] = rPart.ordered;
        if (!snap.meldsBySeat && meldsBySeat) {
          meldsBySeat[seatId] = rPart.melds;
        }
      }
    }
  } else {
    sortedHumanHand = sortCardsForGame(gameId, snap.humanHand);
    for (const [seatId, cards] of Object.entries(snap.rivalHands)) {
      sortedRivalHands[seatId] = sortCardsForGame(gameId, cards);
    }
  }

  let deadwoodBySeat: Record<string, Card[]> | undefined;
  if (snap.deadwoodBySeat) {
    deadwoodBySeat = {};
    for (const [seatId, dwCards] of Object.entries(snap.deadwoodBySeat)) {
      deadwoodBySeat[seatId] =
        gameId === 'gin_rummy'
          ? sortGinDeadwoodCards(dwCards)
          : sortCardsForGame(gameId, dwCards);
    }
  }
  const layoffCardIds =
    snap.layoffCardIds && snap.layoffCardIds.length > 0 ? [...snap.layoffCardIds] : undefined;

  return {
    humanHand: sortedHumanHand,
    rivalHands: sortedRivalHands,
    ...(snap.discardTop !== undefined
      ? { discardTop: snap.discardTop ? { ...snap.discardTop } : snap.discardTop }
      : {}),
    ...(meldsBySeat ? { meldsBySeat } : {}),
    ...(deadwoodBySeat ? { deadwoodBySeat } : {}),
    ...(layoffCardIds ? { layoffCardIds } : {}),
    ...(snap.humanCount !== undefined ? { humanCount: snap.humanCount } : {}),
    ...(snap.rivalCount !== undefined ? { rivalCount: snap.rivalCount } : {}),
    ...(snap.stackCountsBySeat ? { stackCountsBySeat: { ...snap.stackCountsBySeat } } : {}),
    ...(snap.warClash
      ? {
          warClash: {
            ...snap.warClash,
            humanCard: { ...snap.warClash.humanCard },
            cpuCard: { ...snap.warClash.cpuCard },
            burnedCards: snap.warClash.burnedCards.map((b) => ({
              ownerId: b.ownerId,
              card: { ...b.card },
              faceUp: b.faceUp,
            })),
          },
        }
      : {}),
  };
}

function getPrimaryRivalHandFromSnapshot(
  snap: PostHandTurnTableSnapshot | undefined,
  rivalId?: string,
): Card[] | undefined {
  if (!snap) return undefined;
  if (rivalId && snap.rivalHands[rivalId]) return snap.rivalHands[rivalId];
  return Object.values(snap.rivalHands)[0];
}

function sameCardIdSet(a: readonly Card[], b: readonly Card[]): boolean {
  if (a.length !== b.length) return false;
  const setA = new Set(a.map((c) => c.id));
  if (setA.size !== b.length) return false;
  for (const c of b) {
    if (!setA.has(c.id)) return false;
  }
  return true;
}

const NEUTRAL_ADMIN_BEAT_KINDS = new Set([
  'deal',
  'pass_cards',
  'hand_end',
  'shuffle_fan',
  'pass_upcard',
  'wall_draw',
  'refill',
]);

function isHeartsJackBonusBeat(beat: PostHandHistoryBeatInput | undefined): boolean {
  if (!beat || beat.pointsDelta === undefined || !Number.isFinite(beat.pointsDelta)) {
    return false;
  }
  if (beat.pointsDelta >= 0) return false;
  const cards = beat.cards ?? [];
  if (cards.some((c) => c.suit === 'diamonds' && c.rank === 11)) {
    return true;
  }
  return cards.length === 0 && beat.pointsDelta <= -10;
}

function computeBeatWinPctDelta(
  gameId: GameId,
  beat: PostHandHistoryBeatInput,
  humanId: string,
): { delta: number; dramaPriority: number } {
  if (NEUTRAL_ADMIN_BEAT_KINDS.has(beat.kind)) {
    return { delta: 0, dramaPriority: 0 };
  }

  const actorIsHuman = beat.actorId === humanId;
  const victimIsHuman = beat.victimId === humanId;
  const sign = actorIsHuman ? 1 : -1;
  const pts = Math.abs(beat.pointsDelta ?? 0);
  const cards = beat.cards ?? [];

  switch (gameId) {
    case 'classic_war': {
      if (beat.kind === 'war_win' || beat.kind === 'exhausted_win') {
        const hasRoyal = cards.some((c) => c.rank >= 12);
        return { delta: sign * (hasRoyal ? 30 : 22), dramaPriority: 10 };
      }
      if (beat.kind === 'war_tie') {
        return { delta: 0, dramaPriority: 3 };
      }
      const royalSwing = cards.some((c) => c.rank >= 13) ? 7 : 4;
      return { delta: sign * royalSwing, dramaPriority: 2 };
    }

    case 'hearts': {
      if (beat.kind === 'shoot_moon') {
        return { delta: sign * 52, dramaPriority: 12 };
      }
      const hasQueen = cards.some((c) => c.suit === 'spades' && c.rank === 12);
      // When victimId is supplied (e.g. Cleo dropped Q♠ on Human), the VICTIM ate the penalty points!
      const penaltyTakerIsHuman = beat.victimId ? victimIsHuman : actorIsHuman;
      if (hasQueen || (beat.pointsDelta !== undefined && beat.pointsDelta >= 13)) {
        return { delta: (penaltyTakerIsHuman ? -1 : 1) * 26, dramaPriority: 10 };
      }
      if (isHeartsJackBonusBeat(beat)) {
        // Taking J♦ (-10) in Omnibus Hearts HELPS the actor (never triggers in Classic Hearts where pointsDelta >= 0)!
        return { delta: sign * 18, dramaPriority: 8 };
      }
      if (beat.pointsDelta !== undefined && Number.isFinite(beat.pointsDelta) && beat.pointsDelta > 0) {
        return {
          delta: (penaltyTakerIsHuman ? -1 : 1) * Math.min(14, beat.pointsDelta * 3),
          dramaPriority: 4,
        };
      }
      return { delta: sign * 2, dramaPriority: 1 };
    }

    case 'go_fish': {
      if (beat.kind === 'hook_win') {
        return { delta: sign * 24, dramaPriority: 10 };
      }
      if (beat.kind === 'hook_loss') {
        return { delta: -sign * 20, dramaPriority: 9 };
      }
      if (beat.kind === 'clean_out') {
        return { delta: sign * 22, dramaPriority: 9 };
      }
      if (beat.kind === 'book_meld' || beat.kind === 'trio_meld' || beat.kind === 'cap_fourth') {
        return { delta: sign * (12 + Math.min(10, pts * 0.4)), dramaPriority: 7 };
      }
      if (beat.kind === 'fished_wish' || beat.kind === 'ask_hit') {
        return { delta: sign * (6 + Math.min(6, cards.length * 2)), dramaPriority: 5 };
      }
      if (beat.kind === 'ask_miss') {
        return { delta: -sign * 4, dramaPriority: 2 };
      }
      return { delta: sign * 2, dramaPriority: 1 };
    }

    case 'old_maid': {
      if (beat.kind === 'old_maid_caught') {
        // Terminal losing handoff — actor caught with the Old Maid LOSES!
        return { delta: (actorIsHuman ? -1 : 1) * 48, dramaPriority: 12 };
      }
      if (beat.kind === 'player_safe') {
        return { delta: sign * 24, dramaPriority: 9 };
      }
      if (beat.kind === 'pick_pair') {
        // Pairing two Queens (e.g. Q♠ + Q♣ in Classic Old Maid) is a pair clear, never an Old Maid pull!
        return { delta: sign * 11, dramaPriority: 6 };
      }
      const pickedQueen =
        beat.kind === 'blind_pick'
          ? cards.some((c) => c.rank === 12)
          : cards.some((c) => c.suit === 'spades' && c.rank === 12);
      if (beat.kind === 'old_maid_pass' || pickedQueen) {
        // Mid-hand Old Maid handoff (including blind_pick of lone Queen in Tell Hunter or Classic mode):
        // modest tension swing, never terminal!
        return {
          delta: actorIsHuman ? -14 : victimIsHuman ? 14 : 4,
          dramaPriority: 7,
        };
      }
      if (beat.kind === 'blind_pick') {
        // Routine mid-hand blind pick without pulling the lone Queen
        return { delta: sign * 5, dramaPriority: 3 };
      }
      if (beat.kind === 'pick_no_pair') {
        return { delta: -sign * 6, dramaPriority: 3 };
      }
      return { delta: 0, dramaPriority: 1 };
    }

    case 'gin_rummy': {
      if (beat.kind === 'big_gin' || beat.kind === 'gin') {
        return { delta: sign * 40, dramaPriority: 12 };
      }
      if (beat.kind === 'undercut') {
        return { delta: sign * 38, dramaPriority: 11 };
      }
      if (beat.kind === 'knock' || beat.kind === 'knock_win') {
        return { delta: sign * 24, dramaPriority: 9 };
      }
      if (beat.kind === 'draw_discard') {
        return { delta: sign * 10, dramaPriority: 6 };
      }
      if (beat.kind === 'discard') {
        return { delta: sign * 2, dramaPriority: 1 };
      }
      return { delta: sign * 3, dramaPriority: 2 };
    }

    case 'crazy_eights': {
      if (beat.kind === 'hand_win') {
        return { delta: sign * 34, dramaPriority: 11 };
      }
      if (beat.kind === 'draw_card') {
        const count = Math.max(1, cards.length, pts);
        const penalty = count >= 2 ? 16 + Math.min(10, count * 2) : 5;
        return { delta: (actorIsHuman ? -1 : 1) * penalty, dramaPriority: count >= 2 ? 8 : 3 };
      }
      if (beat.kind === 'wild_suit' || cards.some((c) => c.rank === 8)) {
        return { delta: sign * 14, dramaPriority: 7 };
      }
      if (beat.kind === 'play_card') {
        return { delta: sign * 6, dramaPriority: 3 };
      }
      return { delta: 0, dramaPriority: 1 };
    }

    case 'poker_holdem': {
      if (beat.kind === 'pot_award' || beat.kind === 'showdown') {
        return { delta: sign * 36, dramaPriority: 12 };
      }
      if (beat.kind === 'all_in') {
        return { delta: sign * 24, dramaPriority: 10 };
      }
      if (beat.kind === 'raise' || beat.kind === 'bet') {
        return { delta: sign * 12, dramaPriority: 7 };
      }
      if (beat.kind === 'fold') {
        return { delta: actorIsHuman ? -34 : 14, dramaPriority: 6 };
      }
      if (beat.kind === 'call') {
        return { delta: sign * 5, dramaPriority: 3 };
      }
      return { delta: 0, dramaPriority: 1 };
    }

    case 'blackjack': {
      if (beat.kind === 'dealer_bust') {
        return { delta: 36, dramaPriority: 12 };
      }
      if (beat.kind === 'settle') {
        const net = beat.pointsDelta ?? 0;
        return { delta: net >= 0 ? 30 : -30, dramaPriority: 10 };
      }
      if (beat.kind === 'double') {
        return { delta: actorIsHuman ? 18 : 6, dramaPriority: 8 };
      }
      if (beat.kind === 'split') {
        return { delta: actorIsHuman ? 14 : 4, dramaPriority: 7 };
      }
      if (beat.kind === 'surrender') {
        return { delta: actorIsHuman ? -24 : 0, dramaPriority: 6 };
      }
      return { delta: 0, dramaPriority: 1 };
    }
  }
}

interface TurningPointCopyContext {
  signedDelta?: number;
  actorDwBefore?: number;
  actorDwAfter?: number;
  actorMeldsBefore?: number;
  actorMeldsAfter?: number;
  actorMeldedCardsBefore?: number;
  actorMeldedCardsAfter?: number;
  ginKnockLimit?: number;
}

function buildTurningPointCopy(
  input: PostHandBroadcastSummaryInput,
  beat: PostHandHistoryBeatInput | undefined,
  swingPct: number,
  humanId: string,
  ctx?: TurningPointCopyContext,
): {
  headline: string;
  subline: string;
  spotlightCards: Card[];
  actorIdOverride?: string;
  victimIdOverride?: string;
} {
  const roundedSwing = Math.round(swingPct);
  const who = beat ? shortenSeatName(beat.actorName, 10) : shortenSeatName(input.winnerName, 10);
  const victim = beat?.victimName ? shortenSeatName(beat.victimName, 10) : '';
  const beatCards = (beat?.cards ?? []).slice(0, 4).map((c) => ({ ...c }));
  const cardCodes = beatCards.slice(0, 2).map(formatCardCode).join(' ');

  switch (input.gameId) {
    case 'classic_war': {
      const biggestReveal =
        input.warSpoilsReveals && input.warSpoilsReveals.length > 0
          ? [...input.warSpoilsReveals].sort((a, b) => b.spoilsCount - a.spoilsCount)[0]
          : undefined;
      const useRevealHeadline = biggestReveal !== undefined && biggestReveal.spoilsCount >= 6;
      const spotlight =
        beatCards.length > 0
          ? beatCards
          : biggestReveal
            ? [
                ...biggestReveal.stolenFromLoserRoyals,
                ...biggestReveal.capturedRoyals,
                ...biggestReveal.burnedCardsRevealed,
              ].slice(0, 4)
            : [];
      const codes = spotlight.slice(0, 2).map(formatCardCode).join(' ');
      const headline = composeConciseBroadcastPhrase(
        [
          useRevealHeadline
            ? `${shortenSeatName(biggestReveal.winnerName, 10)} won ${biggestReveal.spoilsCount}-card War`
            : `${who} broke the battle open`,
          `${who} seized the War`,
        ],
        TURNING_POINT_HEADLINE_MAX_CHARS,
      );
      const subline = composeConciseBroadcastPhrase(
        [
          codes
            ? `Claimed ${codes} for a ${roundedSwing}% swing`
            : `Decisive spoils flip (${roundedSwing}% swing)`,
          `${roundedSwing}% momentum swing`,
        ],
        TURNING_POINT_SUBLINE_MAX_CHARS,
      );
      return {
        headline,
        subline,
        spotlightCards: spotlight,
        ...(useRevealHeadline ? { actorIdOverride: biggestReveal.winnerId } : {}),
      };
    }

    case 'hearts': {
      if (beat?.kind === 'shoot_moon') {
        return {
          headline: composeConciseBroadcastPhrase(
            [`${who} shot the Moon!`, 'Moon Shot!'],
            TURNING_POINT_HEADLINE_MAX_CHARS,
          ),
          subline: composeConciseBroadcastPhrase(
            [`All 26 points swept (${roundedSwing}% swing)`, `26-pt Moon sweep (+${roundedSwing}%)`],
            TURNING_POINT_SUBLINE_MAX_CHARS,
          ),
          spotlightCards: beatCards,
        };
      }
      const hasQueen = beatCards.some((c) => c.suit === 'spades' && c.rank === 12);
      if (hasQueen) {
        return {
          headline: composeConciseBroadcastPhrase(
            [
              victim ? `${who} dropped Q♠ on ${victim}` : `${who} ate the Queen of Spades`,
              'Queen of Spades landed',
            ],
            TURNING_POINT_HEADLINE_MAX_CHARS,
          ),
          subline: composeConciseBroadcastPhrase(
            [`13-pt spike flipped the hand (${roundedSwing}%)`, `13-pt swing (${roundedSwing}%)`],
            TURNING_POINT_SUBLINE_MAX_CHARS,
          ),
          spotlightCards: beatCards,
        };
      }
      if (isHeartsJackBonusBeat(beat)) {
        return {
          headline: composeConciseBroadcastPhrase(
            [`${who} snagged J♦ (-10)`, 'Jack of Diamonds Claimed'],
            TURNING_POINT_HEADLINE_MAX_CHARS,
          ),
          subline: composeConciseBroadcastPhrase(
            [`10-pt bonus flipped the tally (${roundedSwing}%)`, `-10 bonus swing (${roundedSwing}%)`],
            TURNING_POINT_SUBLINE_MAX_CHARS,
          ),
          spotlightCards: beatCards,
        };
      }
      if (beat?.pointsDelta && beat.pointsDelta >= 3) {
        const pts = Math.round(beat.pointsDelta);
        return {
          headline: composeConciseBroadcastPhrase(
            [`${who} ate +${pts} Hearts penalty`, `${who} took +${pts} Hearts`],
            TURNING_POINT_HEADLINE_MAX_CHARS,
          ),
          subline: composeConciseBroadcastPhrase(
            [`Heavy Hearts trick flipped tally (${roundedSwing}%)`, `+${pts} penalty swing (${roundedSwing}%)`],
            TURNING_POINT_SUBLINE_MAX_CHARS,
          ),
          spotlightCards: beatCards,
        };
      }
      return {
        headline: composeConciseBroadcastPhrase(
          [`${who} swung the Hearts tally`, 'Key Penalty Trick'],
          TURNING_POINT_HEADLINE_MAX_CHARS,
        ),
        subline: composeConciseBroadcastPhrase(
          [`Critical trick swing (${roundedSwing}%)`, `${roundedSwing}% win-prob shift`],
          TURNING_POINT_SUBLINE_MAX_CHARS,
        ),
        spotlightCards: beatCards,
      };
    }

    case 'go_fish': {
      const rankPlural = beatCards[0] ? getRankPluralLabel(beatCards[0].rank) : '';
      const rankSingle = beatCards[0] ? getRankLabel(beatCards[0].rank) : '';
      if (beat?.kind === 'hook_win') {
        return {
          headline: composeConciseBroadcastPhrase(
            [
              rankPlural ? `${who} landed Hook ×2 on ${rankPlural}` : `${who} landed Hook ×2`,
              'Hook ×2 Paid Off',
            ],
            TURNING_POINT_HEADLINE_MAX_CHARS,
          ),
          subline: composeConciseBroadcastPhrase(
            [`Double-stakes catch swung ${roundedSwing}%`, `Hook ×2 catch (${roundedSwing}% swing)`],
            TURNING_POINT_SUBLINE_MAX_CHARS,
          ),
          spotlightCards: beatCards,
        };
      }
      if (beat?.kind === 'hook_loss') {
        return {
          headline: composeConciseBroadcastPhrase(
            [`${who} missed the Hook ×2`, 'Hook ×2 Backfired'],
            TURNING_POINT_HEADLINE_MAX_CHARS,
          ),
          subline: composeConciseBroadcastPhrase(
            [`Busted wager cost ${roundedSwing}% equity`, `Missed Hook (${roundedSwing}% swing)`],
            TURNING_POINT_SUBLINE_MAX_CHARS,
          ),
          spotlightCards: beatCards,
        };
      }
      if (beat?.kind === 'cap_fourth') {
        return {
          headline: composeConciseBroadcastPhrase(
            [
              rankSingle ? `${who} capped 4th ${rankSingle}` : `${who} capped a 4th card`,
              'Cap 4th Steal!',
            ],
            TURNING_POINT_HEADLINE_MAX_CHARS,
          ),
          subline: composeConciseBroadcastPhrase(
            [`Trio cap bonus swung ${roundedSwing}% odds`, `Cap 4th steal (${roundedSwing}% swing)`],
            TURNING_POINT_SUBLINE_MAX_CHARS,
          ),
          spotlightCards: beatCards,
        };
      }
      if (beat?.kind === 'fished_wish') {
        const actorSnap = input.players.find((p) => p.id === beat.actorId);
        const wishPoss = actorSnap?.isHuman
          ? 'your'
          : actorSnap?.mascotId
            ? getMascotPronouns(actorSnap.mascotId).possessive
            : undefined;
        return {
          headline: composeConciseBroadcastPhrase(
            [
              rankSingle
                ? wishPoss
                  ? `${who} fished ${wishPoss} ${rankSingle} wish`
                  : `${who} caught ${rankSingle} on the line`
                : `${who} caught on the line`,
              'Caught on the Line!',
            ],
            TURNING_POINT_HEADLINE_MAX_CHARS,
          ),
          subline: composeConciseBroadcastPhrase(
            [`Exact pond draw swung ${roundedSwing}% odds`, `Pond wish (${roundedSwing}% swing)`],
            TURNING_POINT_SUBLINE_MAX_CHARS,
          ),
          spotlightCards: beatCards,
        };
      }
      if (beat?.kind === 'trio_meld') {
        return {
          headline: composeConciseBroadcastPhrase(
            [
              rankPlural ? `${who} laid ${rankPlural} Trio` : `${who} slammed a key Trio`,
              `${who} locked a Trio`,
            ],
            TURNING_POINT_HEADLINE_MAX_CHARS,
          ),
          subline: composeConciseBroadcastPhrase(
            [`Key Trio shifted the lead (${roundedSwing}%)`, `${roundedSwing}% win-prob swing`],
            TURNING_POINT_SUBLINE_MAX_CHARS,
          ),
          spotlightCards: beatCards,
        };
      }
      if (beat?.kind === 'ask_miss' || beat?.kind === 'go_fish') {
        return {
          headline: composeConciseBroadcastPhrase(
            [
              rankPlural ? `${who} went fishing on ${rankPlural}` : `${who} came up empty`,
              `${who} sent to the pond`,
            ],
            TURNING_POINT_HEADLINE_MAX_CHARS,
          ),
          subline: composeConciseBroadcastPhrase(
            [`Missed ask swung ${roundedSwing}% odds`, `Go Fish miss (${roundedSwing}% swing)`],
            TURNING_POINT_SUBLINE_MAX_CHARS,
          ),
          spotlightCards: beatCards,
        };
      }
      if (beat?.kind === 'ask_hit') {
        return {
          headline: composeConciseBroadcastPhrase(
            [
              rankPlural && victim
                ? `${who} stole ${rankPlural} from ${victim}`
                : rankPlural
                  ? `${who} pulled ${rankPlural} clean`
                  : `${who} landed a key ask`,
              `${who} landed a key steal`,
            ],
            TURNING_POINT_HEADLINE_MAX_CHARS,
          ),
          subline: composeConciseBroadcastPhrase(
            [`Key steal shifted ${roundedSwing}% win odds`, `${roundedSwing}% steal swing`],
            TURNING_POINT_SUBLINE_MAX_CHARS,
          ),
          spotlightCards: beatCards,
        };
      }
      return {
        headline: composeConciseBroadcastPhrase(
          [
            rankPlural ? `${who} locked ${rankPlural}` : `${who} seized table momentum`,
            `${who} closed key book`,
          ],
          TURNING_POINT_HEADLINE_MAX_CHARS,
        ),
        subline: composeConciseBroadcastPhrase(
          [`Key book shifted the lead (${roundedSwing}%)`, `${roundedSwing}% win-prob swing`],
          TURNING_POINT_SUBLINE_MAX_CHARS,
        ),
        spotlightCards: beatCards,
      };
    }

    case 'old_maid': {
      const beatQueenCard =
        beatCards.find((c) => c.suit === 'spades' && c.rank === 12) ??
        beatCards.find((c) => c.rank === 12);
      const queenCard =
        beatQueenCard ??
        (beat?.kind === 'old_maid_caught' || beat?.kind === 'old_maid_pass'
          ? input.players.flatMap((p) => p.hand).find((c) => c.rank === 12)
          : undefined);
      const queenCode = queenCard ? formatCardCode(queenCard) : 'the Old Maid';
      const isMidHandQueenHandoff =
        beat?.kind !== 'old_maid_caught' &&
        beat?.kind !== 'player_safe' &&
        beat?.kind !== 'pick_pair' &&
        (beat?.kind === 'old_maid_pass' || beatQueenCard !== undefined);
      const headline = composeConciseBroadcastPhrase(
        [
          beat?.kind === 'old_maid_caught'
            ? `${who} stuck with ${queenCode}`
            : beat?.kind === 'player_safe'
              ? `${who} cleared out safe`
              : beat?.kind === 'pick_pair'
                ? `${who} cleared a pair`
                : isMidHandQueenHandoff
                  ? `${who} pulled ${queenCode} mid-hand`
                  : beat?.kind === 'blind_pick'
                    ? `${who} made a tense blind pick`
                    : `${who} dodged the lone Queen`,
          'Old Maid Showdown',
        ],
        TURNING_POINT_HEADLINE_MAX_CHARS,
      );
      const subline = composeConciseBroadcastPhrase(
        [
          beat?.kind === 'old_maid_caught'
            ? `Final blind pull sealed the hand (${roundedSwing}%)`
            : beat?.kind === 'player_safe'
              ? `Paired out clean before the end (${roundedSwing}%)`
              : beat?.kind === 'pick_pair'
                ? `Key pair drop flipped the odds (${roundedSwing}%)`
                : isMidHandQueenHandoff
                  ? `Mid-hand ${queenCode} shift flipped odds (${roundedSwing}%)`
                  : `Blind pick flipped the odds (${roundedSwing}%)`,
          `${roundedSwing}% survival swing`,
        ],
        TURNING_POINT_SUBLINE_MAX_CHARS,
      );
      return { headline, subline, spotlightCards: beatCards };
    }

    case 'gin_rummy': {
      const sd = input.ginShowdown;
      const isShowdownBeat =
        !beat ||
        beat.kind === 'knock' ||
        beat.kind === 'knock_win' ||
        beat.kind === 'gin' ||
        beat.kind === 'big_gin' ||
        beat.kind === 'undercut';
      if (sd && isShowdownBeat) {
        const knocker = shortenSeatName(sd.knockerName, 10);
        const defender = shortenSeatName(sd.defenderName, 10);
        const spotlight =
          sd.outcome === 'undercut'
            ? sd.defenderLayoffs.map((l) => ({ ...l.card })).slice(0, 4)
            : sd.knockerMelds.flat().slice(0, 4).map((c) => ({ ...c }));
        const headline =
          sd.outcome === 'undercut'
            ? composeConciseBroadcastPhrase(
                [`${defender} undercut ${knocker}!`, 'Undercut Bonus!'],
                TURNING_POINT_HEADLINE_MAX_CHARS,
              )
            : sd.outcome === 'gin' || sd.outcome === 'big_gin'
              ? composeConciseBroadcastPhrase(
                  [`${knocker} declared ${sd.outcome === 'big_gin' ? 'Big Gin' : 'Gin'}!`, 'Pure Gin!'],
                  TURNING_POINT_HEADLINE_MAX_CHARS,
                )
              : composeConciseBroadcastPhrase(
                  [`${knocker} knocked on ${sd.knockerDwPts} pts`, `${knocker} won the knock`],
                  TURNING_POINT_HEADLINE_MAX_CHARS,
                );
        const subline = composeConciseBroadcastPhrase(
          [
            `Awarded +${sd.netPointsAwarded} pts (${roundedSwing}% swing)`,
            `+${sd.netPointsAwarded} pt showdown`,
          ],
          TURNING_POINT_SUBLINE_MAX_CHARS,
        );
        return {
          headline,
          subline,
          spotlightCards: spotlight.length > 0 ? spotlight : beatCards,
          actorIdOverride: sd.outcome === 'undercut' ? sd.defenderId : sd.knockerId,
          victimIdOverride: sd.outcome === 'undercut' ? sd.knockerId : sd.defenderId,
        };
      }

      if (beat?.kind === 'undercut') {
        return {
          headline: composeConciseBroadcastPhrase(
            [victim ? `${who} undercut ${victim}!` : `${who} scored an Undercut!`, 'Undercut Bonus!'],
            TURNING_POINT_HEADLINE_MAX_CHARS,
          ),
          subline: composeConciseBroadcastPhrase(
            [
              beat.pointsDelta && Number.isFinite(beat.pointsDelta) && beat.pointsDelta > 0
                ? `Undercut swung +${beat.pointsDelta} pts (${roundedSwing}%)`
                : `Undercut flipped the hand (${roundedSwing}%)`,
              `${roundedSwing}% undercut swing`,
            ],
            TURNING_POINT_SUBLINE_MAX_CHARS,
          ),
          spotlightCards: beatCards,
        };
      }
      if (beat?.kind === 'big_gin' || beat?.kind === 'gin') {
        return {
          headline: composeConciseBroadcastPhrase(
            [`${who} declared ${beat.kind === 'big_gin' ? 'Big Gin' : 'Gin'}!`, 'Pure Gin!'],
            TURNING_POINT_HEADLINE_MAX_CHARS,
          ),
          subline: composeConciseBroadcastPhrase(
            [
              beat.pointsDelta && Number.isFinite(beat.pointsDelta) && beat.pointsDelta > 0
                ? `Awarded +${beat.pointsDelta} pts (${roundedSwing}% swing)`
                : `Zero-deadwood Gin (${roundedSwing}% swing)`,
              `${roundedSwing}% Gin swing`,
            ],
            TURNING_POINT_SUBLINE_MAX_CHARS,
          ),
          spotlightCards: beatCards,
        };
      }
      if (beat?.kind === 'knock' || beat?.kind === 'knock_win') {
        return {
          headline: composeConciseBroadcastPhrase(
            [`${who} won the knock`, 'Decisive Knock'],
            TURNING_POINT_HEADLINE_MAX_CHARS,
          ),
          subline: composeConciseBroadcastPhrase(
            [
              beat.pointsDelta && Number.isFinite(beat.pointsDelta) && beat.pointsDelta > 0
                ? `Knock sealed +${beat.pointsDelta} pts (${roundedSwing}%)`
                : `Knock closed the hand (${roundedSwing}%)`,
              `${roundedSwing}% knock swing`,
            ],
            TURNING_POINT_SUBLINE_MAX_CHARS,
          ),
          spotlightCards: beatCards,
        };
      }

      if (beat?.kind === 'wall_draw') {
        return {
          headline: composeConciseBroadcastPhrase(
            ['Stock Wall Reached — Draw', 'Stock Wall Draw'],
            TURNING_POINT_HEADLINE_MAX_CHARS,
          ),
          subline: composeConciseBroadcastPhrase(
            ['2-card wall closed the hand (0 pts)', 'Stock Wall draw hand'],
            TURNING_POINT_SUBLINE_MAX_CHARS,
          ),
          spotlightCards: beatCards,
        };
      }

      const signedDelta = ctx?.signedDelta ?? 0;
      const actorIsHuman = beat ? beat.actorId === humanId : false;
      const actorGained = actorIsHuman ? signedDelta >= 0 : signedDelta <= 0;
      const dwBefore = ctx?.actorDwBefore;
      const dwAfter = ctx?.actorDwAfter;
      const hasDwDrop = dwBefore !== undefined && dwAfter !== undefined && dwBefore > dwAfter;
      const hasDwJump = dwBefore !== undefined && dwAfter !== undefined && dwAfter > dwBefore;
      const knockLimit = ctx?.ginKnockLimit ?? input.ginKnockLimit ?? 10;
      const hasMeldEval =
        ctx?.actorMeldsBefore !== undefined &&
        ctx?.actorMeldsAfter !== undefined &&
        ctx?.actorMeldedCardsBefore !== undefined &&
        ctx?.actorMeldedCardsAfter !== undefined;
      const didImproveMeld = Boolean(
        hasMeldEval &&
          ((ctx!.actorMeldsAfter! > ctx!.actorMeldsBefore!) ||
            (ctx!.actorMeldedCardsAfter! > ctx!.actorMeldedCardsBefore!)),
      );
      const enteredKnockRange = Boolean(
        dwBefore !== undefined &&
          dwAfter !== undefined &&
          dwBefore > knockLimit &&
          dwAfter <= knockLimit,
      );

      if (beat?.kind === 'draw_stock') {
        const stockHeadlines: string[] = !actorGained
          ? [`${who} hit a stock stall`, 'Stock Stall']
          : didImproveMeld
            ? [`${who} drew a key meld card`, 'Key Meld Draw']
            : hasMeldEval && enteredKnockRange && dwAfter !== undefined
              ? [
                  dwAfter === 0
                    ? `${who} drew into Gin (0 DW)`
                    : `${who} locked knock range (${dwAfter} DW)`,
                  `${who} locked knock range`,
                ]
              : hasMeldEval && hasDwDrop
                ? [
                    `${who} trimmed deadwood (${dwBefore} → ${dwAfter} DW)`,
                    `${who} trimmed deadwood`,
                  ]
                : [`${who} made a key stock draw`, 'Key Stock Draw'];
        const stockSublines: string[] = !actorGained
          ? [`Stock draw swung ${roundedSwing}% equity`, `${roundedSwing}% equity shift`]
          : didImproveMeld && hasDwDrop
            ? [
                `Slashed DW ${dwBefore} to ${dwAfter} (${roundedSwing}% swing)`,
                `${roundedSwing}% equity shift`,
              ]
            : hasMeldEval && !didImproveMeld && hasDwDrop
              ? [
                  `Trimmed deadwood (${dwBefore} → ${dwAfter} DW)`,
                  `Cut DW ${dwBefore}→${dwAfter} (${roundedSwing}%)`,
                ]
              : hasDwDrop
                ? [
                    `Trimmed deadwood (${dwBefore} → ${dwAfter} DW)`,
                    `${roundedSwing}% equity shift`,
                  ]
                : [`Stock draw swung ${roundedSwing}% equity`, `${roundedSwing}% equity shift`];
        return {
          headline: composeConciseBroadcastPhrase(
            stockHeadlines,
            TURNING_POINT_HEADLINE_MAX_CHARS,
          ),
          subline: composeConciseBroadcastPhrase(
            stockSublines,
            TURNING_POINT_SUBLINE_MAX_CHARS,
          ),
          spotlightCards: beatCards,
        };
      }

      if (beat?.kind === 'discard') {
        return {
          headline: composeConciseBroadcastPhrase(
            [
              !actorGained
                ? cardCodes
                  ? `${who} pitched live ${cardCodes}`
                  : `${who} made a costly discard`
                : enteredKnockRange && dwAfter !== undefined && !cardCodes
                  ? `${who} locked knock range (${dwAfter} DW)`
                  : cardCodes
                    ? `${who} shed ${cardCodes} cleanly`
                    : hasDwDrop
                      ? `${who} trimmed deadwood (${dwBefore} → ${dwAfter} DW)`
                      : `${who} trimmed deadwood`,
              !actorGained ? 'Costly Discard' : 'Sharp Discard',
            ],
            TURNING_POINT_HEADLINE_MAX_CHARS,
          ),
          subline: composeConciseBroadcastPhrase(
            [
              hasDwJump
                ? `Deadwood jumped ${dwBefore} to ${dwAfter} (${roundedSwing}%)`
                : hasDwDrop
                  ? `Trimmed deadwood (${dwBefore} → ${dwAfter} DW)`
                  : !actorGained
                    ? `Costly discard swung ${roundedSwing}% equity`
                    : `Deadwood trim shifted ${roundedSwing}% equity`,
              `${roundedSwing}% equity shift`,
            ],
            TURNING_POINT_SUBLINE_MAX_CHARS,
          ),
          spotlightCards: beatCards,
        };
      }

      return {
        headline: composeConciseBroadcastPhrase(
          [
            cardCodes ? `${who} snatched ${cardCodes}` : `${who} controlled the discard`,
            'Key Gin Turn',
          ],
          TURNING_POINT_HEADLINE_MAX_CHARS,
        ),
        subline: composeConciseBroadcastPhrase(
          [
            hasMeldEval && !didImproveMeld && enteredKnockRange && dwAfter !== undefined
              ? `Locked knock range (${dwBefore} → ${dwAfter} DW)`
              : hasMeldEval && !didImproveMeld && hasDwDrop
                ? `Trimmed deadwood (${dwBefore} → ${dwAfter} DW)`
                : hasDwDrop
                  ? `Slashed DW ${dwBefore} to ${dwAfter} (${roundedSwing}% swing)`
                  : `Deadwood advantage jumped (${roundedSwing}%)`,
            `${roundedSwing}% equity shift`,
          ],
          TURNING_POINT_SUBLINE_MAX_CHARS,
        ),
        spotlightCards: beatCards,
      };
    }

    case 'crazy_eights': {
      const isWild = beat?.kind === 'wild_suit' || beatCards.some((c) => c.rank === 8);
      const isDrawTrapVictim = beat?.kind === 'draw_card' && (beat.cards?.length ?? 1) >= 2;
      const isSingleDrawOrPass =
        (beat?.kind === 'draw_card' && !isDrawTrapVictim) || beat?.kind === 'pass';
      const isDrawTwoAttack =
        beat?.kind === 'play_card' && beatCards.some((c) => c.rank === 2);
      const drawCount = beat?.cards?.length ?? 2;
      const headline = isWild
        ? composeConciseBroadcastPhrase(
            [cardCodes ? `${who} swung with ${cardCodes}` : `${who} dropped a Wild 8`, 'Wild 8 Pivot'],
            TURNING_POINT_HEADLINE_MAX_CHARS,
          )
        : isDrawTrapVictim
          ? composeConciseBroadcastPhrase(
              [`${who} forced to draw ${drawCount}`, 'Draw-2 Trap'],
              TURNING_POINT_HEADLINE_MAX_CHARS,
            )
          : isSingleDrawOrPass
            ? composeConciseBroadcastPhrase(
                [`${who} stalled at the stock`, 'Stock Draw Stall'],
                TURNING_POINT_HEADLINE_MAX_CHARS,
              )
            : isDrawTwoAttack
              ? composeConciseBroadcastPhrase(
                  [cardCodes ? `${who} dropped Draw-2 (${cardCodes})` : `${who} hit with Draw-2`, 'Draw-2 Strike'],
                  TURNING_POINT_HEADLINE_MAX_CHARS,
                )
              : composeConciseBroadcastPhrase(
                  [
                    beat?.actorId === humanId && input.winnerId === humanId
                      ? 'You broke away to win'
                      : beat?.actorId === humanId
                        ? 'You seized table momentum'
                        : `${who} surged ahead`,
                    'Sprint Breakaway',
                  ],
                  TURNING_POINT_HEADLINE_MAX_CHARS,
                );
      const subline = composeConciseBroadcastPhrase(
        [
          isDrawTrapVictim || isDrawTwoAttack
            ? `Draw-2 trap swung ${roundedSwing}% win odds`
            : isSingleDrawOrPass
              ? `Stock draw cost ${roundedSwing}% win odds`
              : `Tempo flip shifted ${roundedSwing}% win odds`,
          `${roundedSwing}% sprint swing`,
        ],
        TURNING_POINT_SUBLINE_MAX_CHARS,
      );
      return { headline, subline, spotlightCards: beatCards };
    }

    case 'poker_holdem': {
      const winnerWho = shortenSeatName(input.winnerName, 10);
      const isFoldBeat = beat?.kind === 'fold';
      const headline = composeConciseBroadcastPhrase(
        [
          isFoldBeat
            ? `${who} folded — ${winnerWho} won the pot`
            : beat?.kind === 'all_in'
              ? `${who} shoved all-in!`
              : beat?.kind === 'pot_award' || beat?.kind === 'showdown'
                ? `${winnerWho} took down the pot`
                : beat?.kind === 'raise' || beat?.kind === 'bet'
                  ? `${who} fired a decisive raise`
                  : beat?.kind === 'call'
                    ? `${who} made the key call`
                    : `${winnerWho} took down the pot`,
          isFoldBeat ? `${winnerWho} won uncontested` : 'Decisive Pot Swing',
        ],
        TURNING_POINT_HEADLINE_MAX_CHARS,
      );
      const subline = composeConciseBroadcastPhrase(
        [
          isFoldBeat
            ? beat?.pointsDelta && beat.pointsDelta > 0
              ? `$${Math.round(beat.pointsDelta).toLocaleString('en-US')} uncontested pot (${roundedSwing}% swing)`
              : `Fold handed ${winnerWho} the pot (${roundedSwing}% swing)`
            : beat?.pointsDelta && beat.pointsDelta > 0
              ? `$${Math.round(beat.pointsDelta).toLocaleString('en-US')} pot pressure (${roundedSwing}% swing)`
              : `${roundedSwing}% Hold’em equity swing`,
          `${roundedSwing}% pot swing`,
        ],
        TURNING_POINT_SUBLINE_MAX_CHARS,
      );
      return { headline, subline, spotlightCards: beatCards };
    }

    case 'blackjack': {
      const headline = composeConciseBroadcastPhrase(
        [
          beat?.kind === 'dealer_bust'
            ? 'Dealer busted across the rail!'
            : beat?.kind === 'surrender'
              ? `${who} surrendered for half back`
              : beat?.kind === 'bust'
                ? `${who} busted over 21`
                : beat?.kind === 'blackjack'
                  ? `${who} hit Natural Blackjack!`
                  : beat?.kind === 'double'
                    ? `${who} doubled down bold`
                    : beat?.kind === 'split'
                      ? `${who} split into two live hands`
                      : `${who} swung the Blackjack hand`,
          'Blackjack Turning Point',
        ],
        TURNING_POINT_HEADLINE_MAX_CHARS,
      );
      const subline = composeConciseBroadcastPhrase(
        [
          `${roundedSwing}% swing against the House`,
          `${roundedSwing}% table swing`,
        ],
        TURNING_POINT_SUBLINE_MAX_CHARS,
      );
      return { headline, subline, spotlightCards: beatCards };
    }
  }
}

const MASCOT_BLUFF_CONFESSION_TEMPLATES: Readonly<
  Record<MascotId, { fooled: string; caught: string }>
> = {
  mochi: {
    fooled: 'Pure grit — held that frown on thin air.',
    caught: 'Hmph. You saw right through my stubborn stare.',
  },
  barnaby: {
    fooled: 'Heh! Even I almost believed my own bluff!',
    caught: 'Aw shucks, my grin gave the whole farm away.',
  },
  vesper: {
    fooled: 'Baited the hook with silk — you bit clean.',
    caught: 'Sharp eyes. That slow pause was pure theater.',
  },
  pip: {
    fooled: 'Dangled the decoy and pocketed the real prize.',
    caught: 'Drat — you spotted my decoy glint right away.',
  },
  aldous: {
    fooled: 'Patience hides an empty shell just as well.',
    caught: 'A rare gamble from me, and you read it cold.',
  },
  bramwell: {
    fooled: 'Balanced the odds with one calculated decoy.',
    caught: 'Well read. I rarely stray from strict math.',
  },
  rocco: {
    fooled: 'Ha! Total smoke and mirrors — gotcha!',
    caught: 'Called my chaos bluff without blinking—respect!',
  },
  clover: {
    fooled: 'Wait — my fake-out actually worked?!',
    caught: 'Haha, my ears totally betrayed me on that one!',
  },
  peacock: {
    fooled: 'Pure Broadway glamour — not a stitch behind it.',
    caught: 'Bravo, darling. Even my finest pose met its match.',
  },
  chameleon: {
    fooled: 'Matched your rhythm and sold a phantom tell.',
    caught: 'Impressive read — you tracked my tempo shift.',
  },
};

function buildBluffConfessions(
  events: ReadonlyArray<PostHandBluffEventInput> | undefined,
  seatedPlayers?: ReadonlyArray<{ id: string; name: string; isHuman?: boolean; mascotId?: MascotId }>,
): PostHandBluffConfession[] {
  if (!events || events.length === 0) return [];
  const seatedMascots =
    seatedPlayers && seatedPlayers.length > 0
      ? new Set(seatedPlayers.filter((p) => !p.isHuman && p.mascotId).map((p) => p.mascotId!))
      : null;
  const seatedNames =
    seatedPlayers && seatedPlayers.length > 0
      ? new Set(seatedPlayers.filter((p) => !p.isHuman).map((p) => p.name.trim().toLowerCase()))
      : null;
  const confessions: PostHandBluffConfession[] = [];
  for (const ev of events) {
    if (!ev.wasBluff) continue;
    // Never leak an off-table mascot or rival name into post-hand bluff confessions!
    if (seatedMascots && seatedMascots.size > 0) {
      const nameKey = ev.actorName.trim().toLowerCase();
      if (!seatedMascots.has(ev.mascotId) && !(seatedNames && seatedNames.has(nameKey))) {
        continue;
      }
    }
    const templates = MASCOT_BLUFF_CONFESSION_TEMPLATES[ev.mascotId] ?? {
      fooled: 'Sold that decoy clean across the felt.',
      caught: 'Sharp read — you saw right through that tell.',
    };
    const defaultLine = ev.fooledHuman === false ? templates.caught : templates.fooled;
    const line = clampMobileBanterText(ev.customLine ?? defaultLine, defaultLine);
    const safeTurn = Number.isFinite(ev.turn) ? Math.max(1, Math.floor(ev.turn)) : 1;
    confessions.push({
      mascotId: ev.mascotId,
      actorName: ev.actorName,
      turn: safeTurn,
      line,
    });
  }
  return confessions;
}

/**
 * Omniscient post-hand broadcast summary builder for ALL 6 launch games.
 * Only invoke after the hand is complete — reveals final hands, bluff confessions,
 * bounded 0..100 win-probability curve, and peak turning point.
 */
export function buildPostHandBroadcastSummary(
  input: PostHandBroadcastSummaryInput,
): PostHandBroadcastSummary {
  const humanId = input.humanId ?? input.players.find((p) => p.isHuman)?.id ?? 'human';
  const rivalPlayerId = input.players.find((p) => p.id !== humanId)?.id;
  const seatCount = Math.max(2, input.players.length);
  const ginKnockLimit = input.ginKnockLimit ?? 10;
  let startPct = clampPct(100 / seatCount);
  const finalTargetPct =
    input.winnerId === humanId ? 100 : input.winnerId === 'draw' ? 50 : 0;
  // [S9-RC-GP-01] Suppress bogus `25% -> 0% ODDS SWING` sparkline when Hero folds preflop with $0 voluntary action!
  const pokerHumanActions =
    input.gameId === 'poker_holdem'
      ? input.history.filter((b) => b.actorId === humanId && !NEUTRAL_ADMIN_BEAT_KINDS.has(b.kind))
      : [];
  const pokerFirstHumanFoldIdx =
    pokerHumanActions.length === 1 && /fold/i.test(pokerHumanActions[0].kind)
      ? input.history.indexOf(pokerHumanActions[0])
      : -1;
  const isPokerPreflopFoldFlat = Boolean(
    input.gameId === 'poker_holdem' &&
      finalTargetPct === 0 &&
      ((pokerFirstHumanFoldIdx >= 0 &&
        !input.history
          .slice(0, pokerFirstHumanFoldIdx)
          .some((b) => /flop|turn|river|burn_and_deal/i.test(`${b.kind} ${b.summary ?? ''}`))) ||
        (input.history.length > 0 && input.history.every((b) => b.humanWinPctAfter === 0))),
  );
  if (isPokerPreflopFoldFlat) {
    startPct = 0;
  }

  // Sort ALL revealed hands cleanly by game conventions + build Gin meldGroupsBySeat
  const revealedHands: Record<string, Card[]> = {};
  for (const p of input.players) {
    revealedHands[p.id] = sortCardsForGame(input.gameId, p.hand);
  }

  let meldGroupsBySeat: Record<string, PostHandMeldGroups> | undefined;
  if (input.gameId === 'gin_rummy') {
    meldGroupsBySeat = {};
    const sd = input.ginShowdown;
    for (const p of input.players) {
      if (sd && p.id === sd.knockerId) {
        const sdMelds = sortGinMeldList(sd.knockerMelds);
        const sdMeldIds = new Set(sdMelds.flat().map((c) => c.id));
        const sdDw = sortGinDeadwoodCards(
          sd.knockerDeadwood.filter((c) => !sdMeldIds.has(c.id)),
        );
        const sdCount = sdMelds.reduce((acc, m) => acc + m.length, 0) + sdDw.length;
        if (sdCount > 0 || p.hand.length === 0) {
          meldGroupsBySeat[p.id] = { melds: sdMelds, deadwood: sdDw };
          if (sdCount === p.hand.length && sdCount > 0) {
            revealedHands[p.id] = [...sdMelds.flat(), ...sdDw];
          }
          continue;
        }
      }
      if (sd && p.id === sd.defenderId) {
        const sdMelds = sortGinMeldList(sd.defenderMelds);
        const sdLayoffs = sortGinDeadwoodCards(sd.defenderLayoffs.map((l) => l.card));
        const sdExcludeIds = new Set<string>([
          ...sdMelds.flat().map((c) => c.id),
          ...sdLayoffs.map((c) => c.id),
        ]);
        const sdDw = sortGinDeadwoodCards(
          sd.defenderRemainingDeadwood.filter((c) => !sdExcludeIds.has(c.id)),
        );
        const sdCount =
          sdMelds.reduce((acc, m) => acc + m.length, 0) + sdLayoffs.length + sdDw.length;
        if (sdCount > 0 || p.hand.length === 0) {
          meldGroupsBySeat[p.id] = {
            melds: sdMelds,
            deadwood: sdDw,
            ...(sdLayoffs.length > 0 ? { layoffs: sdLayoffs } : {}),
          };
          if (sdCount === p.hand.length && sdCount > 0) {
            revealedHands[p.id] = [...sdMelds.flat(), ...sdLayoffs, ...sdDw];
          }
          continue;
        }
      }
      const part = partitionGinHandSorted(p.hand);
      meldGroupsBySeat[p.id] = {
        melds: part.melds,
        deadwood: part.deadwood,
      };
    }
  }

  // Step 0 initial deal snapshot (and exact Gin omniscient equity when initial snapshot is supplied).
  // Note: snapshot sorting is deferred until after <= 60 pruning so long hands (e.g. 1,500-beat War)
  // never clone & sort thousands of discarded snapshots.
  if (input.gameId === 'gin_rummy' && input.initialTableSnapshot) {
    const h0 = input.initialTableSnapshot.humanHand;
    const r0 = getPrimaryRivalHandFromSnapshot(input.initialTableSnapshot, rivalPlayerId);
    if (h0.length > 0 && r0 && r0.length > 0) {
      const b0 = input.history[0];
      const b0Snap = b0?.tableSnapshot;
      const b0Human = b0Snap?.humanHand;
      const b0Rival = getPrimaryRivalHandFromSnapshot(b0Snap, rivalPlayerId);
      // Consistency invariant: on Turn 1 of a real Gin hand, the non-actor's hand cannot change between Deal and Beat 1.
      // If a synthetic state replaced both hands after deal, baseline Step 0 from Beat 1's pre-action hands to prevent phantom swings.
      const nonActorConsistent =
        !b0 ||
        !b0Human ||
        b0Human.length === 0 ||
        !b0Rival ||
        b0Rival.length === 0 ||
        (b0.actorId === humanId ? sameCardIdSet(r0, b0Rival) : sameCardIdSet(h0, b0Human));

      if (nonActorConsistent) {
        startPct = computeGinOmniscientHumanWinPct(h0, r0, {
          knockLimit: ginKnockLimit,
          stockRemaining: 31,
          turnNumber: 0,
          isHumanTurn: b0 ? b0.actorId === humanId : undefined,
        });
      } else {
        const drawnId =
          (b0.kind === 'draw_stock' || b0.kind === 'draw_discard') && b0.cards?.[0]
            ? b0.cards[0].id
            : undefined;
        const baseHuman =
          drawnId && b0.actorId === humanId
            ? b0Human.filter((c) => c.id !== drawnId)
            : b0Human;
        const baseRival =
          drawnId && b0.actorId !== humanId
            ? b0Rival.filter((c) => c.id !== drawnId)
            : b0Rival;
        startPct = computeGinOmniscientHumanWinPct(
          baseHuman.length > 0 ? baseHuman : b0Human,
          baseRival.length > 0 ? baseRival : b0Rival,
          {
            knockLimit: b0.knockLimit ?? ginKnockLimit,
            stockRemaining: (b0.stockRemaining ?? 30) + (b0.kind === 'draw_stock' ? 1 : 0),
            turnNumber: 0,
            isHumanTurn: b0.actorId === humanId,
          },
        );
      }
    }
  }

  const rawSnapshotsByStep: Array<PostHandTurnTableSnapshot | undefined> = [
    input.initialTableSnapshot,
  ];
  const curve: PostHandWinProbPoint[] = [
    {
      step: 0,
      humanWinPct: startPct,
      label: 'Deal',
    },
  ];

  let curPct = startPct;
  const beats = input.history;

  // Locate the last non-neutral strategic beat so trailing neutral beats (e.g. `hand_end`) never steal
  // terminal resolution or Turning Point selection from real gameplay turns.
  let lastNonNeutralBeatIdx = beats.length - 1;
  while (lastNonNeutralBeatIdx > 0 && NEUTRAL_ADMIN_BEAT_KINDS.has(beats[lastNonNeutralBeatIdx].kind)) {
    lastNonNeutralBeatIdx -= 1;
  }
  const hasTrailingNeutralAfterTerminalGin =
    input.gameId === 'gin_rummy' &&
    beats.length >= 2 &&
    lastNonNeutralBeatIdx < beats.length - 1 &&
    (beats[lastNonNeutralBeatIdx].kind === 'knock' ||
      beats[lastNonNeutralBeatIdx].kind === 'knock_win' ||
      beats[lastNonNeutralBeatIdx].kind === 'gin' ||
      beats[lastNonNeutralBeatIdx].kind === 'big_gin' ||
      beats[lastNonNeutralBeatIdx].kind === 'undercut');

  const hasAnyGinBeatSnapshot =
    input.gameId === 'gin_rummy' &&
    beats.some((b) => {
      if (!b.tableSnapshot || b.tableSnapshot.humanHand.length === 0) return false;
      const rHand = getPrimaryRivalHandFromSnapshot(b.tableSnapshot, rivalPlayerId);
      return Boolean(rHand && rHand.length > 0);
    });

  // Memoize Gin hand evaluations by card-ID signature across consecutive beats:
  // on every draw/discard beat, the non-acting player's hand is unchanged, cutting solves in half.
  const ginEvalCache = new Map<string, GinEffectiveEval>();
  const evaluateGinHandCached = (hand: readonly Card[]): GinEffectiveEval => {
    let key = '';
    for (let k = 0; k < hand.length; k += 1) {
      key += (k > 0 ? ',' : '') + hand[k].id;
    }
    const hit = ginEvalCache.get(key);
    if (hit) return hit;
    const val = evaluateGinEffectiveHand(hand);
    ginEvalCache.set(key, val);
    return val;
  };

  // When Gin Rummy lacks per-turn snapshots but provides ginShowdown final deadwoods,
  // guide the pre-knock curve toward true deadwood equity instead of bogus drift (e.g. 58% when losing DW 4 vs 35).
  let ginShowdownGuidedPcts: number[] | null = null;
  if (
    input.gameId === 'gin_rummy' &&
    !hasAnyGinBeatSnapshot &&
    input.ginShowdown &&
    beats.length >= 2
  ) {
    const sd = input.ginShowdown;
    const layoffPts = (sd.defenderLayoffs ?? []).reduce(
      (acc, l) => acc + ginDeadwoodValue(l.card.rank),
      0,
    );
    // defenderFinalDwPts is always post-layoff deadwood (layoffPts === 0 for Gin / Big Gin),
    // so adding layoffPts always reconstructs the defender's true pre-knock deadwood!
    const defenderPreKnockDw = sd.defenderFinalDwPts + layoffPts;
    const humanPreKnockDw = sd.knockerId === humanId ? sd.knockerDwPts : defenderPreKnockDw;
    const rivalPreKnockDw = sd.knockerId === humanId ? defenderPreKnockDw : sd.knockerDwPts;
    const preKnockTargetPct = computeGinEquityFromDeadwood(humanPreKnockDw, rivalPreKnockDw, {
      knockLimit: ginKnockLimit,
      stockRemaining: Math.max(2, 31 - Math.floor(beats.length / 2)),
      isHumanTurn: sd.knockerId === humanId,
    });

    const guided = new Array<number>(beats.length);
    const terminalIdx = hasTrailingNeutralAfterTerminalGin
      ? lastNonNeutralBeatIdx
      : beats.length - 1;
    const preCount = terminalIdx;
    if (preCount === 0) {
      for (let i = 0; i < beats.length; i += 1) {
        guided[i] = finalTargetPct;
      }
    } else if (preCount === 1) {
      guided[0] = NEUTRAL_ADMIN_BEAT_KINDS.has(beats[0].kind)
        ? startPct
        : clampPct(preKnockTargetPct);
      for (let i = terminalIdx; i < beats.length; i += 1) {
        guided[i] = finalTargetPct;
      }
    } else {
      const totalDiff = preKnockTargetPct - startPct;
      const favorsHuman = totalDiff >= 0;
      const weights = new Array<number>(preCount).fill(0);
      let totalWeight = 0;
      for (let i = 0; i < preCount; i += 1) {
        const b = beats[i];
        if (NEUTRAL_ADMIN_BEAT_KINDS.has(b.kind)) {
          weights[i] = 0;
          continue;
        }
        const byFavored = favorsHuman ? b.actorId === humanId : b.actorId !== humanId;
        const w = byFavored
          ? b.kind === 'draw_discard'
            ? 3.2
            : b.kind === 'draw_stock'
              ? 1.6
              : 0.9
          : b.kind === 'draw_discard'
            ? 0.5
            : 0.35;
        weights[i] = w;
        totalWeight += w;
      }

      if (totalWeight > 0) {
        let running = startPct;
        for (let i = 0; i < preCount; i += 1) {
          running += (weights[i] / totalWeight) * totalDiff;
          guided[i] = clampPct(Math.max(3, Math.min(97, running)));
        }
        guided[preCount - 1] = clampPct(preKnockTargetPct);
      } else {
        for (let i = 0; i < preCount; i += 1) {
          guided[i] = startPct;
        }
      }
      for (let i = terminalIdx; i < beats.length; i += 1) {
        guided[i] = finalTargetPct;
      }
    }
    ginShowdownGuidedPcts = guided;
  }

  let peakStepIndex = 1;
  let peakAbsSwing = -1;
  let peakSignedDelta = 0;
  let peakBeat: PostHandHistoryBeatInput | undefined;

  if (beats.length === 0) {
    curve.push({
      step: 1,
      humanWinPct: finalTargetPct,
      isTurningPoint: true,
      label: 'Finish',
    });
    rawSnapshotsByStep.push(undefined);
    peakAbsSwing = Math.abs(finalTargetPct - startPct);
    peakSignedDelta = finalTargetPct - startPct;
  } else {
    interface StepMeta {
      stepIdx: number;
      beat: PostHandHistoryBeatInput;
      absSwing: number;
      signedDelta: number;
      dramaPriority: number;
      isNeutral: boolean;
    }
    const stepMetas: StepMeta[] = [];
    // Gently dampen routine low-drama deltas on long (13+ turn) hands so curve stays expressive without early flatlining
    const routineScale = beats.length > 12 ? Math.max(0.35, 12 / beats.length) : 1;

    for (let i = 0; i < beats.length; i += 1) {
      const beat = beats[i];
      const { delta: rawDelta, dramaPriority } = computeBeatWinPctDelta(input.gameId, beat, humanId);
      const delta = dramaPriority <= 3 ? rawDelta * routineScale : rawDelta;
      const isLast = i === beats.length - 1;
      const isTerminalGinStep =
        hasTrailingNeutralAfterTerminalGin ? i >= lastNonNeutralBeatIdx : isLast;
      const isNeutral = NEUTRAL_ADMIN_BEAT_KINDS.has(beat.kind);

      let nextPct: number;
      if (input.gameId === 'gin_rummy' && hasAnyGinBeatSnapshot) {
        if (isTerminalGinStep) {
          nextPct = finalTargetPct;
        } else if (beat.tableSnapshot && beat.tableSnapshot.humanHand.length > 0) {
          const rHand = getPrimaryRivalHandFromSnapshot(beat.tableSnapshot, rivalPlayerId);
          if (rHand && rHand.length > 0) {
            const hEval = evaluateGinHandCached(beat.tableSnapshot.humanHand);
            const rEval = evaluateGinHandCached(rHand);
            nextPct = computeGinEquityFromDeadwood(hEval.deadwoodPoints, rEval.deadwoodPoints, {
              knockLimit: beat.knockLimit ?? ginKnockLimit,
              stockRemaining: beat.stockRemaining ?? Math.max(2, 31 - Math.floor((i + 1) / 2)),
              turnNumber: beat.turn ?? Math.ceil((i + 1) / 2),
              isHumanTurn: beat.isHumanTurnAfter,
              humanMeldedCards: hEval.meldedCardCount,
              rivalMeldedCards: rEval.meldedCardCount,
              humanHasCards: hEval.handSize > 0,
              rivalHasCards: rEval.handSize > 0,
            });
          } else {
            nextPct = isNeutral ? curPct : clampPct(Math.max(3, Math.min(97, curPct + delta)));
          }
        } else {
          nextPct = isNeutral ? curPct : clampPct(Math.max(3, Math.min(97, curPct + delta)));
        }
      } else if (ginShowdownGuidedPcts !== null) {
        nextPct = ginShowdownGuidedPcts[i];
      } else if (beat.humanWinPctAfter !== undefined && Number.isFinite(beat.humanWinPctAfter)) {
        nextPct = clampPct(beat.humanWinPctAfter);
      } else if (isLast) {
        nextPct = finalTargetPct;
      } else {
        // Keep mid-hand curve inside [4, 96] so final resolution still reads cleanly
        nextPct = clampPct(Math.max(4, Math.min(96, curPct + delta)));
      }

      const signedDelta = nextPct - curPct;
      const absSwing = Math.abs(signedDelta);
      const stepIdx = i + 1;

      curve.push({
        step: stepIdx,
        humanWinPct: nextPct,
        label: fitBroadcastText(beat.summary ?? beat.kind, 24, beat.kind) || 'Turn',
      });
      rawSnapshotsByStep.push(beat.tableSnapshot);

      stepMetas.push({
        stepIdx,
        beat,
        absSwing,
        signedDelta,
        dramaPriority,
        isNeutral,
      });

      curPct = nextPct;
    }

    // Ensure final curve point reflects actual hand result if explicit pcts didn't end there
    if (
      curve[curve.length - 1].humanWinPct !== finalTargetPct &&
      beats[beats.length - 1].humanWinPctAfter === undefined
    ) {
      const prevOfLast = curve[curve.length - 2]?.humanWinPct ?? startPct;
      curve[curve.length - 1].humanWinPct = finalTargetPct;
      const lastMeta = stepMetas[stepMetas.length - 1];
      if (lastMeta) {
        lastMeta.signedDelta = finalTargetPct - prevOfLast;
        lastMeta.absSwing = Math.abs(lastMeta.signedDelta);
      }
    }

    const isBetterCandidate = (cand: StepMeta, best: StepMeta | undefined): boolean => {
      if (!best) return true;
      if (cand.absSwing > best.absSwing + 0.01) return true;
      return Math.abs(cand.absSwing - best.absSwing) <= 0.01 && cand.dramaPriority > best.dramaPriority;
    };

    // Prefer real gameplay beats over neutral admin beats (`hand_end`, `deal`, `pass_cards`, `refill`, etc.)
    // so trailing admin beats NEVER steal Turning Point! (Allow `wall_draw` when hand ended in a wall draw.)
    let bestNonNeutral: StepMeta | undefined;
    let bestAny: StepMeta | undefined;
    for (const m of stepMetas) {
      if (isBetterCandidate(m, bestAny)) {
        bestAny = m;
      }
      if (!m.isNeutral && isBetterCandidate(m, bestNonNeutral)) {
        bestNonNeutral = m;
      }
    }

    let chosenMeta: StepMeta = bestNonNeutral ?? bestAny ?? stepMetas[0];

    // Gin Rummy strategic turning-point selection:
    // Scan earlier non-neutral turns (1 .. lastStrategic - 1) FIRST so routine final Knocks
    // NEVER steal "Turning Point" from the earlier draw/meld/discard that actually created a >= 10% swing!
    // Only allow the final Knock/terminal turn when NO earlier turn had a >= 10% swing OR it was a genuine reversal from behind.
    if (input.gameId === 'gin_rummy' && stepMetas.length >= 2) {
      const lastBeat = stepMetas[stepMetas.length - 1];
      const isWallDrawHand = input.winnerId === 'draw' && lastBeat.beat.kind === 'wall_draw';
      const scanEndIdx = isWallDrawHand ? stepMetas.length - 1 : lastNonNeutralBeatIdx;
      let bestEarly: StepMeta | undefined;
      for (let i = 0; i < scanEndIdx; i += 1) {
        const m = stepMetas[i];
        if (m.isNeutral) continue;
        if (isBetterCandidate(m, bestEarly)) {
          bestEarly = m;
        }
      }

      if (bestEarly && bestEarly.absSwing >= 10) {
        const lastMeta = stepMetas[scanEndIdx];
        const lastPrevPct = curve[lastMeta.stepIdx - 1]?.humanWinPct ?? startPct;
        const lastNextPct = curve[lastMeta.stepIdx]?.humanWinPct ?? finalTargetPct;
        const isLastSurpriseReversal =
          !lastMeta.isNeutral &&
          ((input.winnerId === humanId && lastPrevPct < 45 && lastNextPct > lastPrevPct) ||
            (input.winnerId !== humanId &&
              input.winnerId !== 'draw' &&
              lastPrevPct > 55 &&
              lastNextPct < lastPrevPct));

        if (isLastSurpriseReversal && isBetterCandidate(lastMeta, bestEarly)) {
          chosenMeta = lastMeta;
        } else {
          chosenMeta = bestEarly;
        }
      } else if (isWallDrawHand && (!bestNonNeutral || bestNonNeutral.absSwing < 10)) {
        chosenMeta = lastBeat;
      }
    }

    peakStepIndex = chosenMeta.stepIdx;
    peakAbsSwing = chosenMeta.absSwing;
    peakSignedDelta = chosenMeta.signedDelta;
    peakBeat = chosenMeta.beat;

    // [S9-RC-GP-01] Keep preflop-fold Hold'em sparkline flat at 0% (zero fake 25% -> 0% ODDS SWING)
    if (isPokerPreflopFoldFlat) {
      for (const pt of curve) {
        pt.humanWinPct = 0;
      }
      peakAbsSwing = 0;
      peakSignedDelta = 0;
    }

    // Mark strictly one peak turning-point step on the winProbCurve
    curve[peakStepIndex].isTurningPoint = true;
  }

  // Compute exact actor deadwood & meld count before/after the turning point (if Gin snapshots are available)
  let actorDwBefore: number | undefined;
  let actorDwAfter: number | undefined;
  let actorMeldsBefore: number | undefined;
  let actorMeldsAfter: number | undefined;
  let actorMeldedCardsBefore: number | undefined;
  let actorMeldedCardsAfter: number | undefined;
  if (input.gameId === 'gin_rummy' && peakBeat && peakStepIndex >= 1) {
    const prevSnap = rawSnapshotsByStep[peakStepIndex - 1];
    const currSnap = rawSnapshotsByStep[peakStepIndex];
    if (prevSnap && currSnap) {
      const prevHand =
        peakBeat.actorId === humanId
          ? prevSnap.humanHand
          : prevSnap.rivalHands[peakBeat.actorId] ?? getPrimaryRivalHandFromSnapshot(prevSnap, rivalPlayerId);
      const currHand =
        peakBeat.actorId === humanId
          ? currSnap.humanHand
          : currSnap.rivalHands[peakBeat.actorId] ?? getPrimaryRivalHandFromSnapshot(currSnap, rivalPlayerId);
      if (prevHand && prevHand.length > 0 && currHand && currHand.length > 0) {
        const prevEval = evaluateGinHandCached(prevHand);
        const currEval = evaluateGinHandCached(currHand);
        actorDwBefore = prevEval.deadwoodPoints;
        actorDwAfter = currEval.deadwoodPoints;
        actorMeldsBefore = prevEval.meldCount;
        actorMeldsAfter = currEval.meldCount;
        actorMeldedCardsBefore = prevEval.meldedCardCount;
        actorMeldedCardsAfter = currEval.meldedCardCount;
      }
    }
  }

  // Memory & CPU guard for long hands:
  // Keep <= 60 retained snapshots for marathon Classic War hands (1,000+ flips),
  // and up to 240 retained snapshots for Go Fish / Gin / Hearts / Old Maid / Crazy Eights
  // so full 114+ turn 3P Go Fish matches retain every turn, every seat, and every locked Book!
  const MAX_RETAINED_SNAPSHOTS = input.gameId === 'classic_war' ? 60 : 240;
  const snapshotIndices: number[] = [];
  for (let idx = 0; idx < rawSnapshotsByStep.length; idx += 1) {
    if (rawSnapshotsByStep[idx] !== undefined) {
      snapshotIndices.push(idx);
    }
  }
  let retainedIndices: number[] = snapshotIndices;
  if (snapshotIndices.length > MAX_RETAINED_SNAPSHOTS) {
    const kept = new Set<number>();
    if (rawSnapshotsByStep[0] !== undefined) kept.add(0);
    if (rawSnapshotsByStep[peakStepIndex] !== undefined) kept.add(peakStepIndex);
    if (rawSnapshotsByStep[curve.length - 1] !== undefined) kept.add(curve.length - 1);

    if (input.gameId !== 'classic_war') {
      // Preserve endgame tail & every Book/Meld/Cap milestone before downsampling routine turns
      const tailStart = Math.max(1, curve.length - 16);
      for (let idx = curve.length - 1; idx >= tailStart && kept.size < MAX_RETAINED_SNAPSHOTS; idx -= 1) {
        if (rawSnapshotsByStep[idx] !== undefined) kept.add(idx);
      }
      for (let i = 0; i < beats.length && kept.size < MAX_RETAINED_SNAPSHOTS; i += 1) {
        const k = beats[i].kind;
        if (k === 'book_meld' || k === 'trio_meld' || k === 'cap_fourth' || k === 'meld') {
          const stepIdx = i + 1;
          if (rawSnapshotsByStep[stepIdx] !== undefined) kept.add(stepIdx);
        }
      }
    }

    const available = snapshotIndices.filter((idx) => !kept.has(idx));
    const remainingSlots = Math.max(0, MAX_RETAINED_SNAPSHOTS - kept.size);
    for (let k = 0; k < remainingSlots && k < available.length; k += 1) {
      const pickPos = Math.floor((k * available.length) / remainingSlots);
      kept.add(available[pickPos]);
    }
    retainedIndices = snapshotIndices.filter((idx) => kept.has(idx));
  }
  for (const idx of retainedIndices) {
    const rawSnap = rawSnapshotsByStep[idx];
    if (rawSnap) {
      curve[idx].tableSnapshot = sortTableSnapshot(input.gameId, rawSnap, humanId);
    }
  }

  // Enforce strict post-layoff Gin Showdown disjointness on the final curve snapshot:
  // every laid-off card is merged onto the knocker's matching meld and strictly removed from defender deadwood!
  if (input.gameId === 'gin_rummy' && input.ginShowdown && curve.length > 0) {
    const finalSnap = curve[curve.length - 1].tableSnapshot;
    if (finalSnap) {
      const sd = input.ginShowdown;
      const mergedKnockerMelds = sd.knockerMelds.map((m) => m.map((c) => ({ ...c })));
      const layoffIds = new Set<string>();
      for (const layoff of sd.defenderLayoffs) {
        layoffIds.add(layoff.card.id);
        const target = mergedKnockerMelds[layoff.targetMeldIndex];
        if (target) {
          if (!target.some((c) => c.id === layoff.card.id)) {
            target.push({ ...layoff.card });
          }
        } else {
          mergedKnockerMelds.push([{ ...layoff.card }]);
        }
      }
      const sortedKnockerMelds = sortGinMeldList(mergedKnockerMelds);
      const sortedDefenderMelds = sortGinMeldList(sd.defenderMelds);
      const knockerMeldIdSet = new Set(sortedKnockerMelds.flat().map((c) => c.id));
      const defenderMeldIdSet = new Set(sortedDefenderMelds.flat().map((c) => c.id));
      finalSnap.meldsBySeat = {
        [sd.knockerId]: sortedKnockerMelds,
        [sd.defenderId]: sortedDefenderMelds,
      };
      finalSnap.deadwoodBySeat = {
        [sd.knockerId]: sortGinDeadwoodCards(
          sd.knockerDeadwood.filter((c) => !knockerMeldIdSet.has(c.id)),
        ),
        [sd.defenderId]: sortGinDeadwoodCards(
          sd.defenderRemainingDeadwood.filter(
            (c) =>
              !layoffIds.has(c.id) &&
              !defenderMeldIdSet.has(c.id) &&
              !knockerMeldIdSet.has(c.id),
          ),
        ),
      };
      if (layoffIds.size > 0) {
        finalSnap.layoffCardIds = sd.defenderLayoffs.map((l) => l.card.id);
      }
    }
  }

  // Compute swing strictly from the SAME rounded integers rendered in the X-Ray headline
  // (e.g. Math.round(95.4) - Math.round(60.6) = 34%, never 35%!) so headline & subtitle ALWAYS agree.
  const beforeRoundedPct =
    peakStepIndex > 0 && curve[peakStepIndex - 1]
      ? Math.round(curve[peakStepIndex - 1].humanWinPct)
      : Math.round(startPct);
  const afterRoundedPct = curve[peakStepIndex]
    ? Math.round(curve[peakStepIndex].humanWinPct)
    : Math.round(finalTargetPct);
  const roundedIntDelta = afterRoundedPct - beforeRoundedPct;
  const swingPct = clampPct(
    peakAbsSwing >= 0 ? Math.abs(roundedIntDelta) : 0,
  );
  const copy = buildTurningPointCopy(input, peakBeat, swingPct, humanId, {
    signedDelta: roundedIntDelta !== 0 ? roundedIntDelta : peakSignedDelta,
    actorDwBefore,
    actorDwAfter,
    actorMeldsBefore,
    actorMeldsAfter,
    actorMeldedCardsBefore,
    actorMeldedCardsAfter,
    ginKnockLimit: peakBeat?.knockLimit ?? ginKnockLimit,
  });
  const resolvedActorId = copy.actorIdOverride ?? peakBeat?.actorId ?? input.winnerId;
  const resolvedVictimId = copy.victimIdOverride ?? peakBeat?.victimId;

  const turningPoint: PostHandTurningPoint = {
    seq: peakBeat?.seq ?? peakStepIndex,
    headline: clampTurningPointHeadline(copy.headline),
    subline: clampTurningPointSubline(copy.subline),
    actorId: resolvedActorId,
    ...(resolvedVictimId && resolvedVictimId !== resolvedActorId
      ? { victimId: resolvedVictimId }
      : {}),
    spotlightCards: copy.spotlightCards,
    swingPct,
  };

  return {
    gameId: input.gameId,
    handNumber: input.handNumber,
    turningPoint,
    winProbCurve: curve,
    revealedHands,
    ...(meldGroupsBySeat ? { meldGroupsBySeat } : {}),
    bluffConfessions: buildBluffConfessions(input.bluffEvents, input.players),
    ...(input.showdownCallback ? { showdownCallback: { ...input.showdownCallback } } : {}),
  };
}

// ============================================================================
// 7. Real Exact Texas Hold'em Poker Evaluator, Pot Odds/Outs & All-In Equity
// ============================================================================

const ALL_SUITS_ORDERED: readonly Suit[] = ['spades', 'hearts', 'diamonds', 'clubs'];
const ALL_RANKS_ORDERED: readonly Rank[] = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];

const SUIT_INDEX: Readonly<Record<Suit, number>> = {
  spades: 0,
  hearts: 1,
  diamonds: 2,
  clubs: 3,
};

const POKER_CATEGORY_NAMES: readonly PokerHandCategory[] = [
  'high_card',
  'one_pair',
  'two_pair',
  'three_of_a_kind',
  'straight',
  'flush',
  'full_house',
  'four_of_a_kind',
  'straight_flush',
];

const POKER_CATEGORY_LABELS: Readonly<Record<PokerHandCategory, string>> = {
  high_card: 'High Card',
  one_pair: 'One Pair',
  two_pair: 'Two Pair',
  three_of_a_kind: 'Three of a Kind',
  straight: 'Straight',
  flush: 'Flush',
  full_house: 'Full House',
  four_of_a_kind: 'Four of a Kind',
  straight_flush: 'Straight Flush',
};

const FULL_52_DECK: readonly Card[] = ALL_SUITS_ORDERED.flatMap((suit) =>
  ALL_RANKS_ORDERED.map((rank) => ({ id: `${suit}-${rank}`, suit, rank })),
);

function isValidPokerCard(card: Pick<Card, 'suit' | 'rank'> | undefined | null): boolean {
  if (!card) return false;
  return (
    SUIT_INDEX[card.suit] !== undefined &&
    Number.isInteger(card.rank) &&
    card.rank >= 2 &&
    card.rank <= 14
  );
}

function cardKey(card: Pick<Card, 'suit' | 'rank'>): string {
  return `${card.suit}-${card.rank}`;
}

function deduplicatePokerCards(cards: readonly Card[]): Card[] {
  const seen = new Set<string>();
  const unique: Card[] = [];
  for (const card of cards) {
    if (!isValidPokerCard(card)) continue;
    const key = cardKey(card);
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(card);
    }
  }
  return unique;
}

function popcount16(mask: number): number {
  let v = mask & 0xffff;
  let count = 0;
  while (v !== 0) {
    v &= v - 1;
    count += 1;
  }
  return count;
}

function encodeCardInt(card: Pick<Card, 'suit' | 'rank'>): number {
  if (!isValidPokerCard(card)) return -1;
  return (SUIT_INDEX[card.suit] << 4) | card.rank;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

/**
 * Finds highest straight card (5..14, where 5 = A-2-3-4-5 wheel) from a rank bitmask
 * (bit r set for rank r in 2..14), or 0 if no 5-card straight exists.
 */
function findStraightHighFromMask(rankMask: number): number {
  for (let high = 14; high >= 6; high -= 1) {
    const windowMask = 0x1f << (high - 4);
    if ((rankMask & windowMask) === windowMask) {
      return high;
    }
  }
  // Wheel A-2-3-4-5: bits 14, 5, 4, 3, 2 => 0x403c
  if ((rankMask & 0x403c) === 0x403c) {
    return 5;
  }
  return 0;
}

/**
 * Fast exact evaluator for any 5, 6, or 7 encoded card ints `((suitIdx << 4) | rank)`.
 * Returns a strictly comparable 32-bit integer score:
 *   (cat << 20) | (r0 << 16) | (r1 << 12) | (r2 << 8) | (r3 << 4) | r4
 */
function evaluateEncodedPokerCards(cards: readonly number[], len: number): number {
  const rankCounts = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  const suitMasks = [0, 0, 0, 0];
  let allRankMask = 0;
  let seenLo = 0;
  let seenHi = 0;

  for (let i = 0; i < len; i += 1) {
    const code = cards[i];
    const suit = code >> 4;
    const rank = code & 0x0f;
    if (suit < 0 || suit > 3 || rank < 2 || rank > 14) continue;
    const seenBit = 1 << ((suit & 1) * 16 + rank);
    if (suit < 2) {
      if ((seenLo & seenBit) !== 0) continue;
      seenLo |= seenBit;
    } else {
      if ((seenHi & seenBit) !== 0) continue;
      seenHi |= seenBit;
    }
    rankCounts[rank] += 1;
    const bit = 1 << rank;
    suitMasks[suit] |= bit;
    allRankMask |= bit;
  }

  let flushSuitsMask = 0;
  let bestSfHigh = 0;
  for (let s = 0; s < 4; s += 1) {
    if (popcount16(suitMasks[s]) >= 5) {
      flushSuitsMask |= 1 << s;
      const sfHigh = findStraightHighFromMask(suitMasks[s]);
      if (sfHigh > bestSfHigh) {
        bestSfHigh = sfHigh;
      }
    }
  }

  // 8: Straight Flush (checked strictly inside each suit mask!)
  if (bestSfHigh > 0) {
    return (8 << 20) | (bestSfHigh << 16);
  }

  let quadRank = 0;
  let tripHigh = 0;
  let tripSecond = 0;
  let pairHigh = 0;
  let pairSecond = 0;

  for (let r = 14; r >= 2; r -= 1) {
    const c = rankCounts[r];
    if (c >= 4) {
      if (quadRank === 0) quadRank = r;
      else if (tripHigh === 0) tripHigh = r;
    } else if (c === 3) {
      if (tripHigh === 0) tripHigh = r;
      else if (tripSecond === 0) tripSecond = r;
    } else if (c === 2) {
      if (pairHigh === 0) pairHigh = r;
      else if (pairSecond === 0) pairSecond = r;
    }
  }

  // 7: Four of a Kind
  if (quadRank > 0) {
    let kicker = 0;
    for (let r = 14; r >= 2; r -= 1) {
      if (r !== quadRank && rankCounts[r] > 0) {
        kicker = r;
        break;
      }
    }
    return (7 << 20) | (quadRank << 16) | (kicker << 12);
  }

  // 6: Full House (handles both trips+pair AND double trips in 7 cards!)
  const fullHousePair = tripSecond > pairHigh ? tripSecond : pairHigh;
  if (tripHigh > 0 && fullHousePair > 0) {
    return (6 << 20) | (tripHigh << 16) | (fullHousePair << 12);
  }

  // 5: Flush (top 5 ranks across any qualifying flush suit)
  if (flushSuitsMask !== 0) {
    let bestFlushScore = 0;
    for (let s = 0; s < 4; s += 1) {
      if ((flushSuitsMask & (1 << s)) === 0) continue;
      const fMask = suitMasks[s];
      let score = 5 << 20;
      let shift = 16;
      for (let r = 14; r >= 2 && shift >= 0; r -= 1) {
        if ((fMask & (1 << r)) !== 0) {
          score |= r << shift;
          shift -= 4;
        }
      }
      if (score > bestFlushScore) {
        bestFlushScore = score;
      }
    }
    return bestFlushScore;
  }

  // 4: Straight
  const straightHigh = findStraightHighFromMask(allRankMask);
  if (straightHigh > 0) {
    return (4 << 20) | (straightHigh << 16);
  }

  // 3: Three of a Kind
  if (tripHigh > 0) {
    let score = (3 << 20) | (tripHigh << 16);
    let shift = 12;
    for (let r = 14; r >= 2 && shift >= 8; r -= 1) {
      if (r !== tripHigh && rankCounts[r] > 0) {
        score |= r << shift;
        shift -= 4;
      }
    }
    return score;
  }

  // 2: Two Pair (correctly handles 3 pairs in 7 cards by scanning ALL ranks !== pairHigh/pairSecond!)
  if (pairHigh > 0 && pairSecond > 0) {
    let kicker = 0;
    for (let r = 14; r >= 2; r -= 1) {
      if (r !== pairHigh && r !== pairSecond && rankCounts[r] > 0) {
        kicker = r;
        break;
      }
    }
    return (2 << 20) | (pairHigh << 16) | (pairSecond << 12) | (kicker << 8);
  }

  // 1: One Pair
  if (pairHigh > 0) {
    let score = (1 << 20) | (pairHigh << 16);
    let shift = 12;
    for (let r = 14; r >= 2 && shift >= 4; r -= 1) {
      if (r !== pairHigh && rankCounts[r] > 0) {
        score |= r << shift;
        shift -= 4;
      }
    }
    return score;
  }

  // 0: High Card
  let score = 0;
  let shift = 16;
  for (let r = 14; r >= 2 && shift >= 0; r -= 1) {
    if (rankCounts[r] > 0) {
      score |= r << shift;
      shift -= 4;
    }
  }
  return score;
}

export interface EvaluatedPokerHand {
  score: number;
  categoryIndex: number;
  category: PokerHandCategory;
  categoryLabel: string;
}

/**
 * Evaluates a 0-to-7 card Texas Hold'em hand cleanly (exact 5/6/7-card evaluation;
 * partial 2-4 card hands accurately reflect high card, one pair, two pair, trips, or quads).
 */
export function evaluatePokerHand(cards: readonly Card[]): EvaluatedPokerHand {
  const uniqueCards = deduplicatePokerCards(cards);
  const encoded = uniqueCards.map(encodeCardInt);
  const score = evaluateEncodedPokerCards(encoded, encoded.length);
  const catIdx = score >> 20;
  const category = POKER_CATEGORY_NAMES[catIdx] ?? 'high_card';
  return {
    score,
    categoryIndex: catIdx,
    category,
    categoryLabel: POKER_CATEGORY_LABELS[category],
  };
}

/**
 * Computes the EXACT best 5-card subset IDs out of any 5..7 Texas Hold'em cards
 * (used at Showdown to gold-lift the exact winning 5-card hand across board + hole cards!).
 */
export function getBestPokerFiveCardIds(cards: readonly Card[]): string[] {
  const unique = deduplicatePokerCards(cards);
  if (unique.length <= 5) {
    return unique.map((c) => c.id);
  }
  const encoded = unique.map(encodeCardInt);
  const n = unique.length;
  let bestScore = -1;
  let bestIndices: [number, number, number, number, number] = [0, 1, 2, 3, 4];
  const combo = [0, 0, 0, 0, 0];

  for (let a = 0; a < n - 4; a += 1) {
    combo[0] = encoded[a];
    for (let b = a + 1; b < n - 3; b += 1) {
      combo[1] = encoded[b];
      for (let c = b + 1; c < n - 2; c += 1) {
        combo[2] = encoded[c];
        for (let d = c + 1; d < n - 1; d += 1) {
          combo[3] = encoded[d];
          for (let e = d + 1; e < n; e += 1) {
            combo[4] = encoded[e];
            const score = evaluateEncodedPokerCards(combo, 5);
            if (score > bestScore) {
              bestScore = score;
              bestIndices = [a, b, c, d, e];
            }
          }
        }
      }
    }
  }

  return bestIndices.map((idx) => unique[idx].id);
}

const OUTS_SUIT_GLYPH: Readonly<Record<Suit, string>> = {
  spades: '♠',
  hearts: '♥',
  diamonds: '♦',
  clubs: '♣',
};

const OUTS_RANK_SHORT: Readonly<Record<Rank, string>> = {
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

/**
 * Formats ESPN / PokerGO-style human-readable live outs copy during legally tabled All-In Runouts
 * (e.g. `"11 outs · Any ♥ or 9"`, `"9 outs · Any ♠"`, `"2 outs · A♣ A♦"`, `"Drawing dead"`).
 */
export function formatPokerOutsSummary(
  outCards: readonly Card[],
  isFavorite: boolean,
  equityPct: number,
): string {
  const n = outCards.length;
  if (n === 0) {
    if (equityPct <= 0.1) return 'Drawing dead';
    if (isFavorite) return equityPct >= 99.9 ? 'Locked winner' : 'Ahead';
    return equityPct > 0 ? 'Runner-runner' : 'Drawing dead';
  }

  const remaining = [...outCards];
  const tokens: string[] = [];

  // 1. Detect flush-suit clusters (>= 7 cards of one suit -> "Any ♥")
  const suitBuckets: Record<Suit, Card[]> = { spades: [], hearts: [], diamonds: [], clubs: [] };
  for (const c of remaining) suitBuckets[c.suit].push(c);
  const consumedIds = new Set<string>();
  for (const suit of ['spades', 'hearts', 'diamonds', 'clubs'] as const) {
    if (suitBuckets[suit].length >= 7) {
      tokens.push(`Any ${OUTS_SUIT_GLYPH[suit]}`);
      for (const c of suitBuckets[suit]) consumedIds.add(c.id);
    }
  }

  // 2. Group remaining cards by rank (>= 2 of same rank -> rank label e.g. "9", "A")
  const leftover = remaining.filter((c) => !consumedIds.has(c.id));
  const rankBuckets = new Map<Rank, Card[]>();
  for (const c of leftover) {
    const arr = rankBuckets.get(c.rank) ?? [];
    arr.push(c);
    rankBuckets.set(c.rank, arr);
  }
  const sortedRanks = Array.from(rankBuckets.keys()).sort((a, b) => b - a);
  const singleCards: Card[] = [];
  for (const rk of sortedRanks) {
    const grp = rankBuckets.get(rk)!;
    if (grp.length >= 2) {
      tokens.push(OUTS_RANK_SHORT[rk]);
    } else {
      singleCards.push(grp[0]);
    }
  }
  for (const sc of singleCards.slice(0, 3)) {
    tokens.push(`${OUTS_RANK_SHORT[sc.rank]}${OUTS_SUIT_GLYPH[sc.suit]}`);
  }

  const outWord = n === 1 ? '1 out' : `${n} outs`;
  if (tokens.length === 0) return outWord;
  const shown = tokens.slice(0, 3);
  const desc =
    shown.length === 1
      ? shown[0]
      : shown.length === 2
        ? `${shown[0]} or ${shown[1]}`
        : `${shown[0]}, ${shown[1]} or ${shown[2]}`;
  return `${outWord} · ${desc}`;
}

function getStreetFromBoardCount(count: number): 'preflop' | 'flop' | 'turn' | 'river' {
  if (count >= 5) return 'river';
  if (count === 4) return 'turn';
  if (count === 3) return 'flop';
  return 'preflop';
}

function holeCardParticipatesInFlush(
  holeCards: readonly Card[],
  allCards: readonly Card[],
): boolean {
  const suitCounts: Record<Suit, number> = { spades: 0, hearts: 0, diamonds: 0, clubs: 0 };
  for (const c of allCards) suitCounts[c.suit] += 1;
  return holeCards.some((h) => suitCounts[h.suit] >= 5);
}

function holeCardParticipatesInStraight(
  boardWithCandidate: readonly Card[],
  combinedCards: readonly Card[],
): boolean {
  let combinedMask = 0;
  for (const c of combinedCards) combinedMask |= 1 << c.rank;
  const combinedHigh = findStraightHighFromMask(combinedMask);
  if (combinedHigh === 0) return false;

  let boardMask = 0;
  for (const c of boardWithCandidate) boardMask |= 1 << c.rank;
  const boardHigh = findStraightHighFromMask(boardMask);
  // True strictly when hero's hole cards create or upgrade a straight beyond any pure-board straight
  return combinedHigh > boardHigh;
}

function highestStraightFlushInCards(cards: readonly Card[]): number {
  const suitMasks = [0, 0, 0, 0];
  for (const c of cards) {
    suitMasks[SUIT_INDEX[c.suit]] |= 1 << c.rank;
  }
  let best = 0;
  for (let s = 0; s < 4; s += 1) {
    const h = findStraightHighFromMask(suitMasks[s]);
    if (h > best) best = h;
  }
  return best;
}

function holeCardParticipatesInStraightFlush(
  boardWithCandidate: readonly Card[],
  combinedCards: readonly Card[],
): boolean {
  const combinedHigh = highestStraightFlushInCards(combinedCards);
  if (combinedHigh === 0) return false;
  const boardHigh = highestStraightFlushInCards(boardWithCandidate);
  // True strictly when hero's hole cards create or upgrade a Straight Flush beyond any board-only Straight Flush
  return combinedHigh > boardHigh;
}

function holeCardMatchesRank(holeCards: readonly Card[], rank: Rank): boolean {
  return holeCards.some((h) => h.rank === rank);
}

/**
 * Strictly zero-peeking Pot Odds & Exact Outs calculator.
 * Computes flush, straight, full-house/quads, set/trips, two-pair, and overcard outs
 * ONLY from the player's own 2 hole cards + visible community board.
 */
export function computePokerPotOddsAndOuts(
  holeCards: readonly Card[],
  communityCards: readonly Card[],
  potChips: number,
  toCallChips: number,
): PokerPotOddsAndOutsResult {
  const safePot = Math.max(0, Number.isFinite(potChips) ? potChips : 0);
  const safeToCall = Math.max(0, Number.isFinite(toCallChips) ? toCallChips : 0);
  const potOddsPct =
    safeToCall <= 0 ? 0 : round2((safeToCall / (safePot + safeToCall)) * 100);
  const potOddsRatioLabel =
    safeToCall <= 0 ? 'FREE' : `${round1(safePot / safeToCall)}:1`;

  const seenVisible = new Set<string>();
  const uniqueHoleCards: Card[] = [];
  for (const card of holeCards) {
    if (!isValidPokerCard(card)) continue;
    const key = cardKey(card);
    if (!seenVisible.has(key)) {
      seenVisible.add(key);
      uniqueHoleCards.push(card);
    }
  }
  const uniqueCommunityCards: Card[] = [];
  for (const card of communityCards) {
    if (!isValidPokerCard(card)) continue;
    const key = cardKey(card);
    if (!seenVisible.has(key)) {
      seenVisible.add(key);
      uniqueCommunityCards.push(card);
    }
  }

  const street = getStreetFromBoardCount(uniqueCommunityCards.length);
  const visible = [...uniqueHoleCards, ...uniqueCommunityCards];
  const baseEval = evaluatePokerHand(visible);

  const unseenDeck = FULL_52_DECK.filter((c) => !seenVisible.has(cardKey(c)));
  const unseenCardCount = unseenDeck.length;

  const buckets: Record<PokerDrawOutKind, Card[]> = {
    flush: [],
    straight: [],
    full_house_or_quads: [],
    set_or_trips: [],
    two_pair: [],
    pair_or_overcards: [],
  };
  const outCards: Card[] = [];

  if (street === 'flop' || street === 'turn') {
    const maxBoardRank = uniqueCommunityCards.reduce<number>(
      (mx, c) => (c.rank > mx ? c.rank : mx),
      2,
    );
    const boardRankCounts: Record<number, number> = {};
    for (const c of uniqueCommunityCards) {
      boardRankCounts[c.rank] = (boardRankCounts[c.rank] ?? 0) + 1;
    }

    for (const candidate of unseenDeck) {
      const nextBoard = [...uniqueCommunityCards, candidate];
      const nextAll = [...uniqueHoleCards, ...nextBoard];
      const nextEval = evaluatePokerHand(nextAll);

      let matchedKind: PokerDrawOutKind | null = null;

      // Priority order guarantees zero double-counting of combo-draw cards!
      if (
        baseEval.categoryIndex < 5 &&
        (nextEval.categoryIndex === 5 || nextEval.categoryIndex === 8) &&
        holeCardParticipatesInFlush(uniqueHoleCards, nextAll)
      ) {
        matchedKind = 'flush';
      } else if (
        baseEval.categoryIndex < 8 &&
        nextEval.categoryIndex === 8 &&
        holeCardParticipatesInStraightFlush(nextBoard, nextAll)
      ) {
        // Already held a flush or straight; card genuinely completes a Hero Straight Flush / Royal Flush!
        matchedKind = 'straight';
      } else if (
        baseEval.categoryIndex < 4 &&
        (nextEval.categoryIndex === 4 || nextEval.categoryIndex === 8) &&
        holeCardParticipatesInStraight(nextBoard, nextAll)
      ) {
        matchedKind = 'straight';
      } else if (baseEval.categoryIndex < 7 && nextEval.categoryIndex === 7) {
        // Four of a Kind: strictly require a Hero hole card of the quad rank (exclude board quads!)
        const quadRank = ((nextEval.score >> 16) & 0x0f) as Rank;
        if (holeCardMatchesRank(uniqueHoleCards, quadRank)) {
          matchedKind = 'full_house_or_quads';
        }
      } else if (baseEval.categoryIndex < 6 && nextEval.categoryIndex === 6) {
        // Full House: ensure hole cards strictly upgrade over any board-only Full House
        const boardEval = evaluatePokerHand(nextBoard);
        if (nextEval.score > boardEval.score) {
          matchedKind = 'full_house_or_quads';
        }
      } else if (baseEval.categoryIndex === 1 && nextEval.categoryIndex === 3) {
        // Trips/Set using a hole card (exclude board-only trips!)
        const tripsRank = (nextEval.score >> 16) & 0x0f;
        if (holeCardMatchesRank(uniqueHoleCards, tripsRank as Rank)) {
          matchedKind = 'set_or_trips';
        }
      } else if (
        (baseEval.categoryIndex === 1 && nextEval.categoryIndex === 2) ||
        (baseEval.categoryIndex === 2 &&
          nextEval.categoryIndex === 2 &&
          (nextEval.score >> 12) > (baseEval.score >> 12))
      ) {
        // Two pair (or upgrading a board two-pair with a higher Hero pocket/overcard pair; excludes counterfeited board pairs)
        if (
          holeCardMatchesRank(uniqueHoleCards, candidate.rank) &&
          (boardRankCounts[candidate.rank] ?? 0) === 0
        ) {
          matchedKind = 'two_pair';
        }
      } else if (baseEval.categoryIndex === 0 && nextEval.categoryIndex === 1) {
        // Clean overcard pair outs (matches a hole card strictly higher than top board card)
        if (holeCardMatchesRank(uniqueHoleCards, candidate.rank) && candidate.rank > maxBoardRank) {
          matchedKind = 'pair_or_overcards';
        }
      }

      if (matchedKind) {
        buckets[matchedKind].push({ ...candidate });
        outCards.push({ ...candidate });
      }
    }
  }

  const categoryMeta: ReadonlyArray<{ kind: PokerDrawOutKind; label: string }> = [
    { kind: 'flush', label: 'Flush Draw' },
    { kind: 'straight', label: 'Straight Draw' },
    { kind: 'full_house_or_quads', label: 'Full House / Quads' },
    { kind: 'set_or_trips', label: 'Set / Trips' },
    { kind: 'two_pair', label: 'Two Pair' },
    { kind: 'pair_or_overcards', label: 'Overcards' },
  ];

  const categories: PokerDrawOutCategory[] = categoryMeta
    .filter((m) => buckets[m.kind].length > 0)
    .map((m) => ({
      kind: m.kind,
      label: m.label,
      cards: buckets[m.kind],
    }));

  const totalOuts = outCards.length;
  let turnHitPct = 0;
  let riverHitPct = 0;
  let flopToRiverPct = 0;

  if (street === 'flop' && unseenCardCount >= 2) {
    turnHitPct = round2((totalOuts / unseenCardCount) * 100);
    riverHitPct = round2((totalOuts / (unseenCardCount - 1)) * 100);
    const missBoth =
      ((unseenCardCount - totalOuts) / unseenCardCount) *
      ((unseenCardCount - 1 - totalOuts) / (unseenCardCount - 1));
    flopToRiverPct = round2((1 - missBoth) * 100);
  } else if (street === 'turn' && unseenCardCount >= 1) {
    turnHitPct = 0;
    riverHitPct = round2((totalOuts / unseenCardCount) * 100);
    flopToRiverPct = riverHitPct;
  }

  const isProfitableCall =
    safeToCall <= 0 ? true : flopToRiverPct >= potOddsPct && totalOuts > 0;

  return {
    street,
    currentCategory: baseEval.category,
    currentCategoryLabel: baseEval.categoryLabel,
    potChips: safePot,
    toCallChips: safeToCall,
    potOddsPct,
    potOddsRatioLabel,
    unseenCardCount,
    totalOuts,
    outCards,
    categories,
    turnHitPct,
    riverHitPct,
    flopToRiverPct,
    isProfitableCall,
  };
}

export interface PokerAllInSeatInput {
  seatId: string;
  holeCards: readonly [Card, Card];
}

export interface PokerAllInEquityOptions {
  /** Sample count for pre-flop Monte Carlo enumeration (default 6000 for 2P, 4500 for 3+P). */
  preflopSamples?: number;
  /** Deterministic seed for pre-flop sampling (default 0x504f4b52). */
  rngSeed?: number;
}

/**
 * Real Texas Hold'em All-In Showdown Equity calculator (2 to 6 seats).
 * - River (5 board cards): exact single evaluation (`exact: true`).
 * - Turn (4 board cards): exact full enumeration over all remaining cards (`exact: true`) + exact `outsCards[]`.
 * - Flop (3 board cards): exact full C(U, 2) enumeration (`exact: true`) + exact immediate turn `outsCards[]`.
 * - Pre-Flop (0–2 board cards): deterministic high-sample unbiased runout enumeration (`exact: false`).
 * Per-seat `equityPct` sums to `100.0% ± 0.1%`.
 */
export function computePokerAllInEquity(
  seatHands: ReadonlyArray<PokerAllInSeatInput>,
  communityCards: readonly Card[],
  deadCards: readonly Card[] = [],
  options?: PokerAllInEquityOptions,
): PokerAllInEquityResult {
  const street = getStreetFromBoardCount(communityCards.length);
  const seatCount = seatHands.length;

  if (seatCount === 0) {
    return { street, exact: true, boardsEvaluated: 0, seats: [] };
  }

  const effectiveBoard = communityCards.slice(0, 5);
  const activeSeenKeys = new Set<string>();
  let hasInvalidLiveCard = false;
  for (const s of seatHands) {
    if (!s.holeCards || s.holeCards.length !== 2) {
      hasInvalidLiveCard = true;
      continue;
    }
    for (const hc of s.holeCards) {
      if (!isValidPokerCard(hc)) {
        hasInvalidLiveCard = true;
        continue;
      }
      const k = cardKey(hc);
      if (activeSeenKeys.has(k)) {
        hasInvalidLiveCard = true;
      } else {
        activeSeenKeys.add(k);
      }
    }
  }
  for (const c of communityCards) {
    if (!isValidPokerCard(c)) {
      hasInvalidLiveCard = true;
      continue;
    }
    const k = cardKey(c);
    if (activeSeenKeys.has(k)) {
      hasInvalidLiveCard = true;
    } else {
      activeSeenKeys.add(k);
    }
  }

  const currentEvals = seatHands.map((s) =>
    evaluatePokerHand([...(s.holeCards ?? []), ...effectiveBoard]),
  );

  // Reject impossible duplicate or out-of-domain live cards safely with zeroed result
  if (hasInvalidLiveCard) {
    return {
      street,
      exact: false,
      boardsEvaluated: 0,
      seats: seatHands.map((s, idx) => ({
        seatId: s.seatId,
        holeCards: [
          ...(s.holeCards?.slice(0, 2).map((hc) => (hc ? { ...hc } : hc)) ?? []),
        ] as [Card, Card],
        currentCategory: currentEvals[idx].category,
        currentCategoryLabel: currentEvals[idx].categoryLabel,
        winPct: 0,
        tiePct: 0,
        equityPct: 0,
        isFavorite: false,
        isDrawingDead: false,
        outsCards: [],
      })),
    };
  }

  const usedKeys = new Set<string>(activeSeenKeys);
  for (const c of deadCards) {
    if (isValidPokerCard(c)) usedKeys.add(cardKey(c));
  }

  const remainingCards = FULL_52_DECK.filter((c) => !usedKeys.has(cardKey(c)));
  const remainingInts = remainingCards.map(encodeCardInt);
  const boardInts = effectiveBoard.map(encodeCardInt);
  const holeInts = seatHands.map((s) => [
    encodeCardInt(s.holeCards[0]),
    encodeCardInt(s.holeCards[1]),
  ]);

  // Single seat fast path
  if (seatCount === 1) {
    return {
      street,
      exact: true,
      boardsEvaluated: 1,
      seats: [
        {
          seatId: seatHands[0].seatId,
          holeCards: [{ ...seatHands[0].holeCards[0] }, { ...seatHands[0].holeCards[1] }],
          currentCategory: currentEvals[0].category,
          currentCategoryLabel: currentEvals[0].categoryLabel,
          winPct: 100,
          tiePct: 0,
          equityPct: 100,
          isFavorite: true,
          isDrawingDead: false,
          outsCards: [],
        },
      ],
    };
  }

  const wins = new Float64Array(seatCount);
  const ties = new Float64Array(seatCount);
  const equity = new Float64Array(seatCount);
  const seatOuts: Card[][] = Array.from({ length: seatCount }, () => []);

  // Determine who is currently trailing (on flop/turn) so we compute exact single-card outs cleanly
  let maxCurrentScore = -1;
  let currentLeadersCount = 0;
  for (let i = 0; i < seatCount; i += 1) {
    if (currentEvals[i].score > maxCurrentScore) {
      maxCurrentScore = currentEvals[i].score;
      currentLeadersCount = 1;
    } else if (currentEvals[i].score === maxCurrentScore) {
      currentLeadersCount += 1;
    }
  }
  const isTrailingNow = currentEvals.map(
    (ev) => ev.score < maxCurrentScore || currentLeadersCount > 1,
  );

  const scratch7 = [0, 0, 0, 0, 0, 0, 0];
  const scores = new Int32Array(seatCount);
  let boardsEvaluated = 0;
  let exact = true;

  const scoreAndAccumulate = (boardLen: number, singleCardIdxForOuts?: number): void => {
    let best = -1;
    let bestCount = 0;
    for (let s = 0; s < seatCount; s += 1) {
      scratch7[0] = holeInts[s][0];
      scratch7[1] = holeInts[s][1];
      const sc = evaluateEncodedPokerCards(scratch7, 2 + boardLen);
      scores[s] = sc;
      if (sc > best) {
        best = sc;
        bestCount = 1;
      } else if (sc === best) {
        bestCount += 1;
      }
    }

    boardsEvaluated += 1;
    if (bestCount === 1) {
      for (let s = 0; s < seatCount; s += 1) {
        if (scores[s] === best) {
          wins[s] += 1;
          equity[s] += 1;
          if (singleCardIdxForOuts !== undefined && isTrailingNow[s]) {
            seatOuts[s].push({ ...remainingCards[singleCardIdxForOuts] });
          }
          break;
        }
      }
    } else {
      const share = 1 / bestCount;
      for (let s = 0; s < seatCount; s += 1) {
        if (scores[s] === best) {
          ties[s] += 1;
          equity[s] += share;
        }
      }
    }
  };

  if (communityCards.length >= 5) {
    for (let b = 0; b < 5; b += 1) scratch7[2 + b] = boardInts[b];
    scoreAndAccumulate(5);
  } else if (communityCards.length === 4) {
    if (remainingInts.length >= 1) {
      for (let b = 0; b < 4; b += 1) scratch7[2 + b] = boardInts[b];
      for (let i = 0; i < remainingInts.length; i += 1) {
        scratch7[6] = remainingInts[i];
        scoreAndAccumulate(5, i);
      }
    }
  } else if (communityCards.length === 3) {
    const u = remainingInts.length;
    if (u >= 2) {
      for (let b = 0; b < 3; b += 1) scratch7[2 + b] = boardInts[b];

      // First compute exact immediate single-card Turn outs for trailing seats
      for (let i = 0; i < u; i += 1) {
        scratch7[5] = remainingInts[i];
        let best6 = -1;
        let best6Count = 0;
        for (let s = 0; s < seatCount; s += 1) {
          scratch7[0] = holeInts[s][0];
          scratch7[1] = holeInts[s][1];
          const sc = evaluateEncodedPokerCards(scratch7, 6);
          scores[s] = sc;
          if (sc > best6) {
            best6 = sc;
            best6Count = 1;
          } else if (sc === best6) {
            best6Count += 1;
          }
        }
        if (best6Count === 1) {
          for (let s = 0; s < seatCount; s += 1) {
            if (scores[s] === best6 && isTrailingNow[s]) {
              seatOuts[s].push({ ...remainingCards[i] });
            }
          }
        }
      }

      // Exact full C(u, 2) Turn + River enumeration!
      for (let i = 0; i < u; i += 1) {
        scratch7[5] = remainingInts[i];
        for (let j = i + 1; j < u; j += 1) {
          scratch7[6] = remainingInts[j];
          scoreAndAccumulate(5);
        }
      }
    }
  } else {
    // Pre-flop (or partial 1–2 card board): deterministic unbiased Monte Carlo runouts
    exact = false;
    const need = 5 - communityCards.length;
    const pool = [...remainingInts];
    const u = pool.length;
    if (u >= need) {
      const defaultSamples = seatCount <= 2 ? 6000 : 4500;
      const samples = Math.max(200, Math.floor(options?.preflopSamples ?? defaultSamples));
      const rng = mulberry32((options?.rngSeed ?? 0x504f4b52) >>> 0);

      for (let b = 0; b < communityCards.length; b += 1) {
        scratch7[2 + b] = boardInts[b];
      }

      for (let trial = 0; trial < samples; trial += 1) {
        // Partial Fisher-Yates draw of `need` distinct unseen cards
        for (let k = 0; k < need; k += 1) {
          const swapIdx = k + rng.nextInt(u - k);
          const tmp = pool[k];
          pool[k] = pool[swapIdx];
          pool[swapIdx] = tmp;
          scratch7[2 + communityCards.length + k] = pool[k];
        }
        scoreAndAccumulate(5);
      }
    }
  }

  const denom = Math.max(1, boardsEvaluated);
  let maxEquity = -1;
  const rawEquities = new Array<number>(seatCount);
  for (let s = 0; s < seatCount; s += 1) {
    rawEquities[s] = (equity[s] / denom) * 100;
    if (rawEquities[s] > maxEquity) maxEquity = rawEquities[s];
  }

  const seats: PokerAllInEquitySeatResult[] = seatHands.map((s, idx) => {
    const winPct = round2((wins[idx] / denom) * 100);
    const tiePct = round2((ties[idx] / denom) * 100);
    const equityPct = round2(rawEquities[idx]);
    return {
      seatId: s.seatId,
      holeCards: [{ ...s.holeCards[0] }, { ...s.holeCards[1] }],
      currentCategory: currentEvals[idx].category,
      currentCategoryLabel: currentEvals[idx].categoryLabel,
      winPct,
      tiePct,
      equityPct,
      isFavorite: boardsEvaluated > 0 && Math.abs(rawEquities[idx] - maxEquity) < 0.005,
      isDrawingDead: boardsEvaluated > 0 && equity[idx] === 0,
      outsCards: seatOuts[idx],
    };
  });

  return {
    street,
    exact: boardsEvaluated > 0 && exact,
    boardsEvaluated,
    seats,
  };
}

// ============================================================================
// 8. Exact Real-World 6-Deck Blackjack Dealer Bust & Shoe Penetration Helper
// ============================================================================

/**
 * Exact finite 6-deck (312-card) dealer bust percentages (unconditional, before peek).
 * Stored at 6-decimal precision from exact combinatorial recursion with soft-Ace demotion
 * so post-peek conditional bust % has ZERO double-rounding drift.
 */
const SIX_DECK_DEALER_BUST_PCT_EXACT: Readonly<
  Record<BlackjackRuleSet, Readonly<Record<number, number>>>
> = {
  s17: {
    2: 35.350371,
    3: 37.419410,
    4: 39.580492,
    5: 41.840594,
    6: 42.284160,
    7: 26.193568,
    8: 24.369290,
    9: 22.924189,
    10: 21.247094,
    14: 11.547297,
  },
  h17: {
    2: 35.666053,
    3: 37.695822,
    4: 39.846987,
    5: 41.963155,
    6: 43.925914,
    7: 26.193568,
    8: 24.369290,
    9: 22.924189,
    10: 21.247094,
    14: 13.914903,
  },
};

export interface BlackjackShoeInput {
  remainingCards: number;
  totalCards: number;
  cutCardDepthCards: number;
}

/**
 * Exact real-world 6-deck dealer bust probability lookup (S17 / H17) paired with
 * Natural-21 risk, post-peek bust probability, and live shoe penetration telemetry.
 */
export function getBlackjackDealerBustPct(
  dealerUpcardRank: Rank,
  ruleSet: BlackjackRuleSet = 's17',
  shoe?: BlackjackShoeInput,
): BlackjackDealerBustResult {
  const lookupKey = dealerUpcardRank >= 10 && dealerUpcardRank <= 13 ? 10 : dealerUpcardRank;
  const exactBustPct = SIX_DECK_DEALER_BUST_PCT_EXACT[ruleSet][lookupKey] ?? 21.247094;
  const bustPct = round2(exactBustPct);

  // 6-deck shoe after removing upcard = 311 remaining cards (96 tens, 24 Aces)
  let natural21RiskPct = 0;
  let bustPctAfterNoBlackjack = bustPct;
  if (dealerUpcardRank === 14) {
    const pBj = 96 / 311;
    natural21RiskPct = round2(pBj * 100);
    bustPctAfterNoBlackjack = round2(exactBustPct / (1 - pBj));
  } else if (dealerUpcardRank >= 10 && dealerUpcardRank <= 13) {
    const pBj = 24 / 311;
    natural21RiskPct = round2(pBj * 100);
    bustPctAfterNoBlackjack = round2(exactBustPct / (1 - pBj));
  }

  const totalCards =
    shoe?.totalCards !== undefined && Number.isFinite(shoe.totalCards)
      ? Math.max(1, Math.floor(shoe.totalCards))
      : 312;
  const remainingCards =
    shoe?.remainingCards !== undefined && Number.isFinite(shoe.remainingCards)
      ? Math.max(0, Math.min(totalCards, Math.floor(shoe.remainingCards)))
      : totalCards;
  const cutCardDepthCards =
    shoe?.cutCardDepthCards !== undefined && Number.isFinite(shoe.cutCardDepthCards)
      ? Math.max(0, Math.min(totalCards, Math.floor(shoe.cutCardDepthCards)))
      : Math.min(totalCards, 69);

  const shoePenetrationPct = round2(((totalCards - remainingCards) / totalCards) * 100);
  const cardsUntilCutCard = Math.max(0, remainingCards - cutCardDepthCards);
  const isNearShuffle = cardsUntilCutCard <= 20;

  return {
    dealerUpcardRank,
    ruleSet,
    bustPct,
    bustPctAfterNoBlackjack,
    natural21RiskPct,
    shoePenetrationPct,
    cardsUntilCutCard,
    isNearShuffle,
  };
}

// ============================================================================
// 9. North Star Vertical Slice #1 — Biometrics, TV Split-Screens & Monitors
// ============================================================================

/**
 * Canonical species resting heart rates (BPM) across all 10 table animals.
 * Strictly calibrated from granite Galapagos Tortoise (54) to wired Capuchin Monkey (96).
 */
export const MASCOT_RESTING_BPM: Readonly<Record<MascotId, number>> = {
  aldous: 54,
  bramwell: 58,
  chameleon: 64,
  mochi: 66,
  vesper: 68,
  peacock: 78,
  barnaby: 84,
  clover: 88,
  pip: 92,
  rocco: 96,
};

const MASCOT_BPM_SPIKE_RANGE: Readonly<Record<MascotId, number>> = {
  aldous: 34,
  bramwell: 36,
  chameleon: 38,
  mochi: 40,
  vesper: 42,
  peacock: 46,
  barnaby: 52,
  clover: 50,
  pip: 52,
  rocco: 54,
};

const SAVVY_BLUFF_MASCOTS: ReadonlySet<MascotId> = new Set<MascotId>([
  'vesper',
  'chameleon',
  'peacock',
  'rocco',
]);

const OLD_MAID_ARCHETYPE_BLUFF_INDEX: Readonly<Record<MascotId, number>> = {
  vesper: 84,
  chameleon: 82,
  peacock: 78,
  rocco: 76,
  pip: 62,
  mochi: 52,
  bramwell: 44,
  aldous: 34,
  barnaby: 26,
  clover: 16,
};

// Stage 12 [S12-OM-02]: Keep all Plate 06 Final-2 tell reads <= 30 chars so they NEVER collide with
// `YOU / 12 PAIRS / BPM` or Hero's held card on Portrait 448x998!
const OLD_MAID_FINAL_HOVER_TELLS: Readonly<Record<MascotId, readonly [string, string]>> = {
  vesper: [
    'CLEO’S EAR FLICKED · BLUFF?',
    'CLEO FROZE MID-SWAY · READ HER',
  ],
  barnaby: [
    'GUS HELD HIS BREATH · READ HIM',
    'GUS IS SWEATING · 50/50 CALL',
  ],
  bramwell: [
    'HECTOR BARELY MOVED · STEADY',
    'ZERO FLINCH · PURE COIN FLIP',
  ],
  clover: [
    'SUNNY’S EARS DROOPED · QUEEN?',
    'SUNNY FLINCHED · PUPPY TELL?',
  ],
  mochi: [
    'HANK’S EAR DROOPED · STUBBORN',
    'HANK WON’T BLINK · PICK ONE',
  ],
  pip: [
    'GLIMMER TILTED HEAD · WATCH!',
    'FEATHERS PUFFED · HIGH WIRE',
  ],
  aldous: [
    'SHELLDON DUCKED IN · GRANITE',
    'SHELL DIDN’T BUDGE · NO GIVE',
  ],
  rocco: [
    'ROCCO GRINNING · CHAOS BAIT',
    'ROCCO WIGGLED FAN · TRAP?',
  ],
  peacock: [
    'BEAU FLARED CREST · THEATER',
    'BEAU PAUSED · BLUFF OR REAL?',
  ],
  chameleon: [
    'CAMILLE LOCKED IN · NO GIVE',
    'SUBTLE HUE SHIFT · COLD READ',
  ],
};

function clampBroadcastTicker(raw: string, maxChars = 96): string {
  const cleaned = stripEllipsis(raw).replace(/\s+/g, ' ').trim();
  if (cleaned.length <= maxChars) return cleaned;
  const words = cleaned.split(' ');
  let acc = '';
  for (const w of words) {
    const candidate = acc ? `${acc} ${w}` : w;
    if (candidate.length > maxChars) break;
    acc = candidate;
  }
  return acc.replace(/[·,:;\-–—]+$/, '').trim() || cleaned.slice(0, maxChars).trim();
}

function formatUsdComma(amount: number): string {
  const safe = Math.max(0, Math.round(Number.isFinite(amount) ? amount : 0));
  return `$${safe.toLocaleString('en-US')}`;
}

export interface ComputeSpeciesHeartRateInput {
  seatId: string;
  mascotId: MascotId;
  gameId: GameId;
  /** Strictly public table/pot/match pressure normalized [0..1] — NEVER derived from hidden cards! */
  publicPressure01: number;
  isAllIn?: boolean;
  isMatchPoint?: boolean;
  isActivelyTargeted?: boolean;
  /** Optional public tell nudge strictly for transparent Tell-Hunter tells (ignored on savvy bluffers!). */
  transparentTellNudge01?: number;
  turnSeq?: number;
  seed?: number;
}

/**
 * Computes a species-authentic, dynamic Heart Rate BPM strictly from PUBLIC game pressure.
 * Savvy bluffers (`vesper`, `chameleon`, `peacock`, `rocco`) ignore tell nudges and apply
 * deterministic public-seed Hollywood masking so BPM can NEVER leak hidden cards 1:1.
 */
export function computeSpeciesHeartRateBpm(
  input: ComputeSpeciesHeartRateInput,
): RivalBiometricTelemetry {
  const baselineBpm = MASCOT_RESTING_BPM[input.mascotId] ?? 72;
  const maxSpike = MASCOT_BPM_SPIKE_RANGE[input.mascotId] ?? 42;
  const basePressure = Math.max(
    0,
    Math.min(1, Number.isFinite(input.publicPressure01) ? input.publicPressure01 : 0),
  );

  // Deterministic public-only micro-variance (±4 BPM) keyed solely by seat, mascot, turnSeq & seed
  let h = ((input.seed ?? 0x42504d) ^ ((input.turnSeq ?? 0) * 2654435761)) >>> 0;
  for (let i = 0; i < input.seatId.length; i += 1) {
    h ^= input.seatId.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  const jitterNorm = ((h >>> 8) % 1000) / 1000; // 0..0.999

  const isSavvyBluffer = SAVVY_BLUFF_MASCOTS.has(input.mascotId);
  let effectivePressure = basePressure;
  if (input.isAllIn) effectivePressure = Math.max(effectivePressure, 0.86);
  if (input.isMatchPoint) effectivePressure = Math.max(effectivePressure, 0.72);
  if (input.isActivelyTargeted) effectivePressure = Math.min(1, effectivePressure + 0.14);

  if (isSavvyBluffer) {
    // Savvy bluffers NEVER branch on hidden-card tell nudges; apply Hollywood composure/decoy variance
    // strictly from public state so swapping hidden cards leaves BPM bit-for-bit identical!
    const hollywoodOffset = (jitterNorm - 0.5) * 0.14;
    effectivePressure = Math.max(0, Math.min(1, effectivePressure * 0.92 + hollywoodOffset));
  } else if (
    (input.mascotId === 'clover' || input.mascotId === 'barnaby') &&
    input.transparentTellNudge01 !== undefined &&
    Number.isFinite(input.transparentTellNudge01)
  ) {
    const safeTell = Math.max(0, Math.min(0.22, input.transparentTellNudge01));
    effectivePressure = Math.min(1, effectivePressure + safeTell);
  }

  const microSwing = Math.round((jitterNorm - 0.5) * 6); // -3..+3 BPM natural organic rhythm
  const pressureRise = Math.round(effectivePressure * maxSpike);
  const heartRateBpm = Math.max(
    baselineBpm - 2,
    Math.min(156, baselineBpm + pressureRise + (effectivePressure > 0.08 ? microSwing : 0)),
  );
  const delta = heartRateBpm - baselineBpm;
  const pulseTone: HeartRatePulseTone =
    effectivePressure >= 0.72 || delta >= 28
      ? 'spiking'
      : effectivePressure >= 0.36 || delta >= 12
        ? 'elevated'
        : 'calm';

  return {
    seatId: input.seatId,
    mascotId: input.mascotId,
    heartRateBpm,
    baselineBpm,
    pressure01: round2(effectivePressure),
    pulseTone,
  };
}

/**
 * Formats an exact, human-readable Poker All-In needed-outs line (`<= 56` chars, zero ellipsis)
 * strictly from real `computePokerAllInEquity` `outsCards` (plus legally tabled pre-flop cards).
 */
export function formatPokerNeededOutsSummary(
  seatName: string,
  outsCards: readonly Card[],
  cardsToCome: number,
  isFavorite: boolean,
  isDrawingDead: boolean,
  preFlopContext?: {
    holeCards?: readonly Card[];
    favoriteHoleCards?: readonly Card[];
  },
): string {
  const upperName = stripEllipsis(seatName || 'PLAYER').toUpperCase();
  const needVerb = upperName === 'YOU' ? 'NEED' : 'NEEDS';
  const rankWithArticle = (rank: Rank): string =>
    `${rank === 14 || rank === 8 ? 'AN' : 'A'} ${getRankShortLabel(rank)}`;

  if (isDrawingDead) {
    return clampBroadcastTicker(`${upperName} DRAWING DEAD`, 56);
  }
  if (cardsToCome <= 0) {
    return clampBroadcastTicker(
      isFavorite ? `${upperName} BEST HAND AT SHOWDOWN` : `${upperName} BEHIND AT SHOWDOWN`,
      56,
    );
  }
  if (outsCards.length === 0) {
    if (isFavorite) {
      return clampBroadcastTicker(
        cardsToCome === 1 ? 'AHEAD · 1 CARD TO COME' : `AHEAD · ${cardsToCome} CARDS TO COME`,
        56,
      );
    }
    if (cardsToCome >= 3) {
      const hole = preFlopContext?.holeCards ?? [];
      const favHole = preFlopContext?.favoriteHoleCards ?? [];
      if (hole.length === 2 && favHole.length === 2) {
        const uRanks = [hole[0].rank, hole[1].rank].sort((a, b) => b - a);
        const fRanks = [favHole[0].rank, favHole[1].rank].sort((a, b) => b - a);
        const favIsPair = fRanks[0] === fRanks[1];
        const uIsPair = uRanks[0] === uRanks[1];

        if (uIsPair) {
          return clampBroadcastTicker(
            `${upperName} ${needVerb} ${rankWithArticle(uRanks[0])} · ${cardsToCome} TO COME`,
            56,
          );
        }
        if (favIsPair) {
          const overcards = uRanks.filter((r) => r > fRanks[0]);
          if (overcards.length === 2) {
            return clampBroadcastTicker(
              `${upperName} ${needVerb} ${getRankShortLabel(overcards[0])} OR ${getRankShortLabel(overcards[1])} · ${cardsToCome} TO COME`,
              56,
            );
          }
          if (overcards.length === 1) {
            return clampBroadcastTicker(
              `${upperName} ${needVerb} ${rankWithArticle(overcards[0])} · ${cardsToCome} TO COME`,
              56,
            );
          }
        } else {
          const favSet = new Set<Rank>(fRanks);
          const liveRanks = uRanks.filter((r) => !favSet.has(r));
          if (liveRanks.length === 2) {
            return clampBroadcastTicker(
              `${upperName} ${needVerb} ${getRankShortLabel(liveRanks[0])} OR ${getRankShortLabel(liveRanks[1])} · ${cardsToCome} TO COME`,
              56,
            );
          }
          if (liveRanks.length === 1) {
            return clampBroadcastTicker(
              `${upperName} ${needVerb} ${rankWithArticle(liveRanks[0])} · ${cardsToCome} TO COME`,
              56,
            );
          }
        }
      }
      return clampBroadcastTicker(`${upperName} ${needVerb} HELP · ${cardsToCome} TO COME`, 56);
    }
    return clampBroadcastTicker(
      cardsToCome === 2 ? `${upperName} ${needVerb} RUNNER-RUNNER` : `${upperName} ${needVerb} CHOP CARD`,
      56,
    );
  }

  const count = outsCards.length;
  const suitCounts = new Map<Suit, number>();
  const rankSet = new Set<Rank>();
  for (const c of outsCards) {
    suitCounts.set(c.suit, (suitCounts.get(c.suit) ?? 0) + 1);
    rankSet.add(c.rank);
  }

  let dominantSuit: Suit | null = null;
  let dominantSuitCount = 0;
  for (const [s, n] of suitCounts.entries()) {
    if (n > dominantSuitCount) {
      dominantSuit = s;
      dominantSuitCount = n;
    }
  }

  const sortedRanks = Array.from(rankSet).sort((a, b) => b - a);
  let targetLabel: string;
  const outWord = count === 1 ? 'OUT' : 'OUTS';
  if (dominantSuit && dominantSuitCount >= 7 && dominantSuitCount >= count - 2) {
    targetLabel = `ANY ${getSuitSymbol(dominantSuit)} (${count} ${outWord})`;
  } else if (sortedRanks.length === 1) {
    targetLabel = `ANY ${getRankShortLabel(sortedRanks[0])} (${count} ${outWord})`;
  } else if (sortedRanks.length === 2) {
    targetLabel = `${getRankShortLabel(sortedRanks[0])} OR ${getRankShortLabel(sortedRanks[1])} (${count} ${outWord})`;
  } else if (sortedRanks.length === 3 && count <= 10) {
    targetLabel = `${getRankShortLabel(sortedRanks[0])}, ${getRankShortLabel(sortedRanks[1])} OR ${getRankShortLabel(sortedRanks[2])} (${count} ${outWord})`;
  } else {
    targetLabel = `${count} ${outWord}`;
  }

  const verb = isFavorite ? 'CLEAN' : needVerb;
  return clampBroadcastTicker(`${upperName} ${verb} ${targetLabel}`, 56);
}

export interface BuildPokerAllInSplitInput {
  allInRunoutActive: boolean;
  potChips: number;
  blindsLabel: string;
  communityCards: readonly Card[];
  deadCards?: readonly Card[];
  allTableSeats: ReadonlyArray<{
    seatId: string;
    name: string;
    mascotId?: MascotId;
    isHuman: boolean;
    stackChips: number;
    committedChips: number;
    folded: boolean;
    eliminated: boolean;
    holeCards: readonly Card[];
  }>;
  heartRateBySeat?: Readonly<Record<string, number>>;
  tablePace?: TablePaceSetting;
}

function formatPokerRankWord(rank: number): string {
  if (rank === 14) return 'Ace';
  if (rank === 13) return 'King';
  if (rank === 12) return 'Queen';
  if (rank === 11) return 'Jack';
  return String(rank);
}

function formatPokerRankPluralWord(rank: number): string {
  if (rank === 14) return 'Aces';
  if (rank === 13) return 'Kings';
  if (rank === 12) return 'Queens';
  if (rank === 11) return 'Jacks';
  return `${rank}s`;
}

/**
 * Produces Plate `05` WSOP-style specific hand labels (`"Pocket Jacks"`, `"Ace-King High"`,
 * `"Pair of Kings"`, `"Two Pair (Aces & 7s)"`, `"King-High Flush"`, `"Royal Flush"`) strictly
 * from legally tabled hole cards + community cards.
 */
function formatPokerAllInBroadcastHandLabel(
  holeCards: readonly Card[],
  communityCards: readonly Card[],
  fallbackCategoryLabel: string,
): string {
  const combined = [...holeCards, ...communityCards];
  if (combined.length < 2) return fallbackCategoryLabel;

  const isPocketPair =
    holeCards.length === 2 && holeCards[0].rank === holeCards[1].rank;

  // Pre-flop (2 hole cards only)
  if (combined.length < 5) {
    if (isPocketPair) {
      return `Pocket ${formatPokerRankPluralWord(holeCards[0].rank)}`;
    }
    const sortedHole = [...holeCards].sort((a, b) => b.rank - a.rank);
    if (sortedHole.length >= 2) {
      return `${formatPokerRankWord(sortedHole[0].rank)}-${formatPokerRankWord(sortedHole[1].rank)} High`;
    }
    return fallbackCategoryLabel;
  }

  const score = evaluatePokerHand(combined).score;
  const cat = score >>> 20;
  const r1 = (score >>> 16) & 0xf;
  const r2 = (score >>> 12) & 0xf;
  switch (cat) {
    case 8:
      return r1 === 14 ? 'Royal Flush' : `${formatPokerRankWord(r1)}-High Straight Flush`;
    case 7:
      return `Four ${formatPokerRankPluralWord(r1)}`;
    case 6:
      return `Full House (${formatPokerRankPluralWord(r1)} full of ${formatPokerRankPluralWord(r2)})`;
    case 5:
      return `${formatPokerRankWord(r1)}-High Flush`;
    case 4:
      return `${formatPokerRankWord(r1)}-High Straight`;
    case 3:
      return `Three ${formatPokerRankPluralWord(r1)}`;
    case 2:
      return `Two Pair (${formatPokerRankPluralWord(r1)} & ${formatPokerRankPluralWord(r2)})`;
    case 1:
      if (isPocketPair && holeCards[0].rank === r1) {
        return `Pocket ${formatPokerRankPluralWord(r1)}`;
      }
      return `Pair of ${formatPokerRankPluralWord(r1)}`;
    case 0:
    default:
      return r2 >= 2
        ? `${formatPokerRankWord(r1)}-${formatPokerRankWord(r2)} High`
        : `${formatPokerRankWord(r1)}-High`;
  }
}

/**
 * North Star Plate `05` — Real exact Poker All-In Head-to-Head / Multiway Split-Screen telemetry.
 * STRICT ZERO-LEAK GATE: Returns `null` unless `allInRunoutActive === true` and >= 2 live seats
 * have legally tabled 2-card hole hands!
 */
export function buildPokerAllInSplitTelemetry(
  input: BuildPokerAllInSplitInput,
): PokerAllInSplitTelemetry | null {
  if (!input.allInRunoutActive) return null;
  const contenders = input.allTableSeats.filter(
    (s) => !s.folded && !s.eliminated && s.holeCards.length === 2,
  );
  if (contenders.length < 2) return null;

  const equityResult = computePokerAllInEquity(
    contenders.map((s) => ({
      seatId: s.seatId,
      holeCards: [s.holeCards[0], s.holeCards[1]] as [Card, Card],
    })),
    input.communityCards,
    input.deadCards ?? [],
  );

  const cardsToCome = Math.max(0, 5 - Math.min(5, input.communityCards.length));
  const streetLabel =
    input.communityCards.length >= 5
      ? 'SHOWDOWN'
      : input.communityCards.length === 4
        ? 'TURN · 1 CARD TO COME'
        : input.communityCards.length === 3
          ? 'FLOP · 2 CARDS TO COME'
          : 'PRE-FLOP ALL-IN';

  const seatById = new Map(contenders.map((s) => [s.seatId, s]));
  const favoriteEq = equityResult.seats.find((s) => s.isFavorite) ?? equityResult.seats[0];
  const favoriteSrc = favoriteEq ? seatById.get(favoriteEq.seatId) : undefined;
  const seats: PokerAllInSplitSeatTelemetry[] = equityResult.seats.map((eq) => {
    const src = seatById.get(eq.seatId)!;
    const bpm =
      input.heartRateBySeat?.[eq.seatId] ??
      (src.mascotId ? MASCOT_RESTING_BPM[src.mascotId] + 32 : 108);
    return {
      seatId: src.seatId,
      name: src.name,
      ...(src.mascotId ? { mascotId: src.mascotId } : {}),
      isHuman: src.isHuman,
      stackChips: src.stackChips,
      committedChips: src.committedChips,
      holeCards: [{ ...src.holeCards[0] }, { ...src.holeCards[1] }],
      handLabel: formatPokerAllInBroadcastHandLabel(
        src.holeCards,
        input.communityCards,
        eq.currentCategoryLabel,
      ),
      winProbabilityPct: eq.winPct,
      tieProbabilityPct: eq.tiePct,
      isFavorite: eq.isFavorite,
      isDrawingDead: eq.isDrawingDead,
      neededOutsSummary: formatPokerNeededOutsSummary(
        src.name,
        eq.outsCards,
        cardsToCome,
        eq.isFavorite,
        eq.isDrawingDead,
        cardsToCome >= 3
          ? {
              holeCards: src.holeCards,
              favoriteHoleCards: favoriteSrc?.holeCards,
            }
          : undefined,
      ),
      heartRateBpm: bpm,
    };
  });

  // Sort chip leader across ALL seats (with human tiebreak stable); omit bare "$0" label when every table chip is in the pot
  const leaderSeat = [...input.allTableSeats].sort((a, b) => b.stackChips - a.stackChips)[0] ?? contenders[0];
  const hasChipsBehind = (leaderSeat?.stackChips ?? 0) > 0;
  const chipLeader = {
    seatId: leaderSeat.seatId,
    name: leaderSeat.name,
    stackChips: leaderSeat.stackChips,
    label: hasChipsBehind
      ? `${leaderSeat.name} (${formatUsdComma(leaderSeat.stackChips)})`
      : '',
  };

  const favorite = seats.find((s) => s.isFavorite) ?? seats[0];
  const underdog = seats.find((s) => s.seatId !== favorite.seatId) ?? seats[1];
  const headlineCallout = clampBroadcastTicker(
    underdog
      ? `${favorite.name.toUpperCase()} ${Math.round(favorite.winProbabilityPct)}% · ${underdog.neededOutsSummary}`
      : `ALL-IN POT ${formatUsdComma(input.potChips)}`,
    84,
  );

  const pace = normalizeTablePace(input.tablePace ?? DEFAULT_TABLE_PACE);
  const paceMult = BROADCAST_PACE_MULTIPLIERS[tablePaceToBroadcastPreset(pace)];
  const baseSweat = cardsToCome === 1 ? 2350 : cardsToCome === 2 ? 2200 : 2050;
  const sweatDwellMs = Math.max(950, Math.round(baseSweat * paceMult));

  return {
    active: true,
    potChips: Math.max(0, Math.round(input.potChips)),
    blindsLabel: stripEllipsis(input.blindsLabel),
    streetLabel,
    cardsToCome,
    chipLeader,
    seats,
    headlineCallout,
    sweatDwellMs,
  };
}

export interface BuildOldMaidFinalDrawInput {
  activePlayersWithCards: number;
  donorId: string;
  donorName: string;
  donorMascot?: MascotId;
  donorHandCount: number;
  donorPairsCount: number;
  /** Strictly ignored when `isHeroDrawing === true` — ONLY copied for CPU-vs-CPU or post-draw replay! */
  donorCardsForSpectatorXRay?: readonly Card[];
  drawerId: string;
  drawerName: string;
  drawerMascot?: MascotId;
  drawerHandCount: number;
  drawerPairsCount: number;
  isHeroDrawing: boolean;
  isPostDrawReplay?: boolean;
  donorBpm?: number;
  drawerBpm?: number;
  turnSeq?: number;
  tablePace?: TablePaceSetting;
}

/**
 * North Star Plate `06` — Old Maid World Invitational Final-2 Split-Screen telemetry.
 * STRICT ZERO-SPOILER INVARIANT: `spectatorXRayCards` is ALWAYS `undefined` whenever
 * `isHeroDrawing === true` (`isSpectatorXRayLegal === false`), even if donor cards are passed!
 */
export function buildOldMaidFinalDrawTelemetry(
  input: BuildOldMaidFinalDrawInput,
): OldMaidFinalDrawTelemetry | null {
  const isFinalTwo =
    input.activePlayersWithCards === 2 &&
    input.donorHandCount === 2 &&
    input.drawerHandCount === 1;
  if (!isFinalTwo) return null;

  // Strictly legal ONLY for CPU-vs-CPU spectator draws (neither Hero drawing NOR Hero as donor) or post-draw replay!
  const isHumanDonor = !input.donorMascot && input.donorId === 'human';
  const isSpectatorXRayLegal =
    (!input.isHeroDrawing && !isHumanDonor) || input.isPostDrawReplay === true;
  const publicShift = (((input.turnSeq ?? 0) * 7) % 11) - 5; // -5..+5 purely public turn jitter
  let bluffIndexPct: number;
  let hoverTellCommentary: string;
  if (isHumanDonor) {
    // Hero is the 2-card donor and a rival is drawing from Hero: NEVER default to Cleo ('vesper')!
    bluffIndexPct = Math.max(25, Math.min(85, 58 + publicShift));
    const drawerUpper = stripEllipsis(input.drawerName || 'RIVAL').toUpperCase();
    const humanDonorLines: readonly [string, string] = [
      `${drawerUpper} EYING YOUR FAN · STAY COOL`,
      `50/50 DRAW · ${drawerUpper} REACHING IN`,
    ];
    hoverTellCommentary = humanDonorLines[Math.abs(input.turnSeq ?? 0) % humanDonorLines.length];
  } else {
    const donorMascot = input.donorMascot ?? 'vesper';
    const baseBluff = OLD_MAID_ARCHETYPE_BLUFF_INDEX[donorMascot] ?? 55;
    bluffIndexPct = Math.max(10, Math.min(95, baseBluff + publicShift));
    const tellPair = OLD_MAID_FINAL_HOVER_TELLS[donorMascot] ?? OLD_MAID_FINAL_HOVER_TELLS.vesper;
    hoverTellCommentary = tellPair[Math.abs(input.turnSeq ?? 0) % tellPair.length];
  }
  const bluffTier: 'LOW' | 'MEDIUM' | 'HIGH' =
    bluffIndexPct >= 70 ? 'HIGH' : bluffIndexPct >= 40 ? 'MEDIUM' : 'LOW';

  const pace = normalizeTablePace(input.tablePace ?? DEFAULT_TABLE_PACE);
  const paceMult = BROADCAST_PACE_MULTIPLIERS[tablePaceToBroadcastPreset(pace)];
  const sweatDwellMs = Math.max(950, Math.round(2150 * paceMult));

  return {
    active: true,
    isHeroDrawing: input.isHeroDrawing,
    isSpectatorXRayLegal,
    donorId: input.donorId,
    donorName: input.donorName,
    ...(input.donorMascot ? { donorMascot: input.donorMascot } : {}),
    drawerId: input.drawerId,
    drawerName: input.drawerName,
    ...(input.drawerMascot ? { drawerMascot: input.drawerMascot } : {}),
    donorPairsCount: input.donorPairsCount,
    drawerPairsCount: input.drawerPairsCount,
    oddsLabel: '50% MAID / 50% PAIR',
    bluffIndexPct,
    bluffTier,
    hoverTellCommentary,
    ...(isSpectatorXRayLegal && input.donorCardsForSpectatorXRay
      ? {
          spectatorXRayCards: input.donorCardsForSpectatorXRay.map((c) => ({ ...c })),
        }
      : {}),
    donorBpm: input.donorBpm ?? (input.donorMascot ? MASCOT_RESTING_BPM[input.donorMascot] + 24 : 96),
    drawerBpm:
      input.drawerBpm ??
      (input.drawerMascot ? MASCOT_RESTING_BPM[input.drawerMascot] + 28 : 112),
    sweatDwellMs,
  };
}

export interface GoFishPublicAskHistoryEvent {
  seq?: number;
  kind: string;
  actorId: string;
  targetId?: string;
  rank?: Rank;
  count?: number;
}

export interface BuildGoFishBroadcastMonitorInput {
  isHeroTurn: boolean;
  /** Stage 8 [S8-BASE-01]: True when Hero must tap the Ocean Pond (`awaiting_pond_tap` or 0-match Go Fish reply). */
  awaitingPondTap?: boolean;
  oceanCount: number;
  humanHand: readonly Card[];
  selectedHeroRank?: Rank | null;
  pendingAskForHuman?: {
    askerId: string;
    askerName: string;
    rank: Rank;
    headline?: string;
  } | null;
  activeAskBeat?: GoFishActiveAskBeat | null;
  lastAskSummary?: string;
  /** Stage 9 persistent non-evaporating public exchange receipt. */
  lastPublicAskSummary?: string;
  /** Stage 9 physical card transfer event (Monitor->Monitor, Pond->Monitor, Book Slam). */
  cardTransferEvent?: GoFishCardTransferEvent | null;
  /** Stage 9 seat ID pulling from the Ocean Pond on miss/refill. */
  pondDrawSeatId?: string | null;
  /** Stage 9 monotonic Pond draw sequence counter. */
  pondDrawSeq?: number;
  /** Stage 9 seat ID that just fished their asked rank from the Pond ("MATCH! GO AGAIN"). */
  fishedYourWishSeatId?: string | null;
  /** Stage 9 collected Books/Trios grouped by seatId ('human', 'cpu-1', 'cpu-2'). */
  collectedBooksBySeat?: Record<string, GoFishCollectedBookEntry[]>;
  rivals: ReadonlyArray<{
    seatId: string;
    name: string;
    mascotId: MascotId;
    title: string;
    handCount: number;
    booksCompleted: number;
    heartRateBpm?: number;
  }>;
  /** Strictly PUBLIC ask history — NEVER pass rival hands! */
  publicHistory: ReadonlyArray<GoFishPublicAskHistoryEvent>;
  /** Publicly completed book ranks already retired from active play (auto-cleared from lastSoughtRanks). */
  retiredRanks?: ReadonlySet<Rank>;
  tablePace?: TablePaceSetting;
}

function formatBroadcastRankPlural(rank: Rank): string {
  const plural = getRankPluralLabel(rank);
  // Keep numeric plurals natural ('5s', '10s') — never ugly '5S'/'10S' — while uppercasing word ranks ('JACKS', 'ACES').
  if (/^\d+s$/i.test(plural)) {
    return `${plural.slice(0, -1)}s`;
  }
  return plural.toUpperCase();
}

function conjugateAskVerb(askerName: string): 'ASK' | 'ASKS' {
  return /^you$/i.test(askerName.trim()) ? 'ASK' : 'ASKS';
}

/**
 * North Star Plates `07`–`09` — Pure public-memory Go Fish Tight+PiP & Dual-Monitor telemetry.
 * STRICT ZERO-LEAK INVARIANT: Never inspects rival hidden hands — `lastSoughtRanks`, `lastAskedRank`,
 * `suspicionMeter`, and `espnCommentaryTicker` are derived 100% from public ask history & felt counts!
 */
export function buildGoFishBroadcastMonitorTelemetry(
  input: BuildGoFishBroadcastMonitorInput,
): GoFishBroadcastMonitorTelemetry {
  const retired = input.retiredRanks ?? new Set<Rank>();
  const soughtBySeat = new Map<string, Rank[]>();
  const invalidatedBySeat = new Map<string, Set<Rank>>();
  const refillLockedSeats = new Set<string>();
  const recentMissBySeat = new Map<string, boolean>();
  const recentRobbedBySeat = new Map<string, boolean>();

  const markInvalidated = (seatId: string, rank: Rank): void => {
    let set = invalidatedBySeat.get(seatId);
    if (!set) {
      set = new Set<Rank>();
      invalidatedBySeat.set(seatId, set);
    }
    set.add(rank);
  };

  // Walk newest -> oldest so any subsequent robbery (`ask_hit` target), denial (`ask_miss` target),
  // meld (`book_meld`/`trio_meld`/`cap_fourth`), or empty-hand `refill` cleanly invalidates stale older asks!
  for (let i = input.publicHistory.length - 1; i >= 0; i -= 1) {
    const ev = input.publicHistory[i];
    if (ev.kind === 'refill') {
      refillLockedSeats.add(ev.actorId);
      continue;
    }
    if (
      ev.rank !== undefined &&
      (ev.kind === 'book_meld' || ev.kind === 'trio_meld' || ev.kind === 'cap_fourth')
    ) {
      markInvalidated(ev.actorId, ev.rank);
      continue;
    }
    if (
      ev.rank !== undefined &&
      (ev.kind === 'ask' ||
        ev.kind === 'hook_ask' ||
        ev.kind === 'ask_hit' ||
        ev.kind === 'ask_miss' ||
        ev.kind === 'hook_win' ||
        ev.kind === 'hook_loss')
    ) {
      if (
        !retired.has(ev.rank) &&
        !refillLockedSeats.has(ev.actorId) &&
        !invalidatedBySeat.get(ev.actorId)?.has(ev.rank)
      ) {
        const list = soughtBySeat.get(ev.actorId) ?? [];
        if (!list.includes(ev.rank) && list.length < 3) {
          list.push(ev.rank);
          soughtBySeat.set(ev.actorId, list);
        }
      }
      if (!recentMissBySeat.has(ev.actorId) && (ev.kind === 'ask_miss' || ev.kind === 'hook_loss')) {
        recentMissBySeat.set(ev.actorId, true);
      }
      if (ev.targetId) {
        // Target either handed away every copy of `ev.rank` (`ask_hit`/`hook_win`) OR confirmed holding 0 (`ask_miss`/`hook_loss`).
        markInvalidated(ev.targetId, ev.rank);
        if (!recentRobbedBySeat.has(ev.targetId) && (ev.kind === 'ask_hit' || ev.kind === 'hook_win')) {
          recentRobbedBySeat.set(ev.targetId, true);
        }
      }
    }
  }

  const activeAskerId = input.pendingAskForHuman?.askerId ?? input.activeAskBeat?.askerId;
  const activeTargetId = input.pendingAskForHuman
    ? 'human'
    : input.activeAskBeat?.targetId;

  const totalBooksCompleted = input.rivals.reduce((acc, r) => acc + r.booksCompleted, 0);
  const rivals: GoFishRivalMonitorTelemetry[] = input.rivals.map((r) => {
    const lastSoughtRanks = soughtBySeat.get(r.seatId) ?? [];
    const lastSoughtRank = lastSoughtRanks[0];
    const wasRobbed = recentRobbedBySeat.get(r.seatId) === true;
    const missedRecently = recentMissBySeat.get(r.seatId) === true;
    let suspicionMeter: GoFishSuspicionMeter = 'CALM';
    if (r.handCount <= 2 || wasRobbed) {
      suspicionMeter = 'NERVOUS';
    } else if (lastSoughtRanks.length >= 2 || r.booksCompleted >= 2) {
      suspicionMeter = 'SUSPICIOUS';
    } else if (lastSoughtRanks.length === 1 || missedRecently) {
      suspicionMeter = 'CURIOUS';
    }

    const isWatchingPip = Boolean(
      (input.pendingAskForHuman && r.seatId !== input.pendingAskForHuman.askerId) ||
        (input.activeAskBeat &&
          r.seatId !== input.activeAskBeat.askerId &&
          r.seatId !== input.activeAskBeat.targetId),
    );

    return {
      seatId: r.seatId,
      name: r.name,
      mascotId: r.mascotId,
      title: r.title,
      handCount: r.handCount,
      booksCompleted: r.booksCompleted,
      lastSoughtRanks,
      ...(lastSoughtRank !== undefined
        ? {
            lastSoughtRank,
            lastAskedRank: lastSoughtRank,
            lastAskedLabel: `Last Asked: ${
              lastSoughtRank === 14
                ? 'Aces'
                : lastSoughtRank === 13
                  ? 'Kings'
                  : lastSoughtRank === 12
                    ? 'Queens'
                    : lastSoughtRank === 11
                      ? 'Jacks'
                      : `${lastSoughtRank}s`
            }`,
          }
        : {}),
      askedRanks: [...lastSoughtRanks],
      suspicionMeter,
      isWatchingPip,
      heartRateBpm: r.heartRateBpm ?? MASCOT_RESTING_BPM[r.mascotId] + 10,
    };
  });

  // Exact legal Hero hand highlighting (gold rim glow)
  let highlightMatchingCardIds: string[] = [];
  let mustGiveMatchingCards = false;
  if (input.pendingAskForHuman) {
    highlightMatchingCardIds = input.humanHand
      .filter((c) => c.rank === input.pendingAskForHuman!.rank)
      .map((c) => c.id);
    mustGiveMatchingCards = highlightMatchingCardIds.length > 0;
  } else if (input.isHeroTurn && input.selectedHeroRank) {
    highlightMatchingCardIds = input.humanHand
      .filter((c) => c.rank === input.selectedHeroRank)
      .map((c) => c.id);
  }

  const isAwaitingPondTap = Boolean(input.awaitingPondTap);
  const isThreePlayerRockSteady = rivals.length >= 2;
  let mode: GoFishBroadcastMonitorTelemetry['mode'] = 'idle';
  if (isAwaitingPondTap) {
    // Stage 8 [S8-BASE-01] + Stage 9 Rock-Steady: never emit dual_target_select or flip to tight_pip_ask on Pond tap!
    mode = 'idle';
  } else if (isThreePlayerRockSteady) {
    // Stage 9 Rock-Steady Law: 3P Go Fish stays locked in `dual_target_select` (2-Up Monitors + Pond)
    // across ALL routine turns (Hero turn, CPU-vs-CPU turns, AND CPU-asking-Hero) with ZERO camera flips!
    mode = 'dual_target_select';
  } else if (input.pendingAskForHuman) {
    mode = 'tight_pip_ask';
  } else if (input.activeAskBeat) {
    mode = 'tight_pip_ask';
  }

  const soughtRank =
    input.pendingAskForHuman?.rank ?? input.activeAskBeat?.rank ?? input.selectedHeroRank ?? undefined;
  const askBannerText = isAwaitingPondTap && !input.pendingAskForHuman
    ? 'GO FISH! TAP THE POND TO DRAW'
    : input.pendingAskForHuman
      ? stripEllipsis(
          input.pendingAskForHuman.headline ||
            `${input.pendingAskForHuman.askerName.toUpperCase()}: GOT ANY ${formatBroadcastRankPlural(input.pendingAskForHuman.rank)}?`,
        )
      : input.activeAskBeat
        ? stripEllipsis(
            `${input.activeAskBeat.askerName.toUpperCase()} ${conjugateAskVerb(input.activeAskBeat.askerName)} ${input.activeAskBeat.targetName.toUpperCase()} FOR ${formatBroadcastRankPlural(input.activeAskBeat.rank)}`,
          )
        : undefined;

  // Build crisp public-memory ESPN commentary ticker (<= 96 chars, zero hidden-card peeking!)
  let espnCommentaryTicker: string;
  if (isAwaitingPondTap && !input.pendingAskForHuman) {
    espnCommentaryTicker = `GO FISH! TAP THE POND TO DRAW · POND ${input.oceanCount}`;
  } else if (input.pendingAskForHuman) {
    const rkPlural = formatBroadcastRankPlural(input.pendingAskForHuman.rank);
    const askerU = input.pendingAskForHuman.askerName.toUpperCase();
    espnCommentaryTicker = mustGiveMatchingCards
      ? `${askerU} WANTS ${rkPlural} · HAND OVER ${highlightMatchingCardIds.length}`
      : `${askerU} WANTS ${rkPlural} · SAY "GO FISH!"`;
  } else if (input.activeAskBeat) {
    const rkPlural = formatBroadcastRankPlural(input.activeAskBeat.rank);
    const askerUpper = input.activeAskBeat.askerName.toUpperCase();
    const targetUpper = input.activeAskBeat.targetName.toUpperCase();
    const isHumanAsker = input.activeAskBeat.askerId === 'human' || askerUpper === 'YOU';
    if (input.activeAskBeat.outcome === 'gave_cards') {
      const goAgain = isHumanAsker ? 'YOU GO AGAIN' : `${askerUpper} GOES AGAIN`;
      const cardWord = input.activeAskBeat.count === 1 ? 'CARD' : 'CARDS';
      espnCommentaryTicker = `MATCH FOR ${rkPlural}! +${input.activeAskBeat.count} ${cardWord} · ${goAgain} · POND ${input.oceanCount}`;
    } else if (input.activeAskBeat.outcome === 'go_fish') {
      const drawNote = isHumanAsker ? `TAP POND (${input.oceanCount} LEFT)` : `POND ${input.oceanCount}`;
      espnCommentaryTicker = `GO FISH FOR ${rkPlural}! ${drawNote}`;
    } else {
      espnCommentaryTicker = `ASKING ${targetUpper} FOR ${rkPlural} · POND ${input.oceanCount}`;
    }
  } else {
    const publicClueRival = rivals.find((r) => r.lastSoughtRank !== undefined);
    if (publicClueRival && publicClueRival.lastSoughtRank !== undefined) {
      espnCommentaryTicker = `${publicClueRival.name.toUpperCase()} WANTED ${formatBroadcastRankPlural(publicClueRival.lastSoughtRank)} · POND ${input.oceanCount}`;
    } else {
      espnCommentaryTicker = `GO FISH LIVE · POND ${input.oceanCount} ${input.oceanCount === 1 ? 'CARD' : 'CARDS'}`;
    }
  }

  const pace = normalizeTablePace(input.tablePace ?? DEFAULT_TABLE_PACE);
  const paceMult = BROADCAST_PACE_MULTIPLIERS[tablePaceToBroadcastPreset(pace)];
  const cpuAskDwellMs = Math.max(700, Math.round(GO_FISH_CPU_ASK_DWELL_MS * paceMult));

  const safeOcean = Math.max(0, input.oceanCount);
  const pondRemainingAlert: GoFishPondRemainingAlert | null =
    safeOcean <= 0 ? 'POND_EMPTY' : safeOcean <= 3 ? 'LAST_CARDS' : safeOcean <= 8 ? 'LOW_POND' : null;
  const rawPublicSummary = input.lastPublicAskSummary
    ? stripEllipsis(input.lastPublicAskSummary)
    : input.lastAskSummary
      ? stripEllipsis(input.lastAskSummary)
      : undefined;
  // Stage 11 Shared Closure: Suppress duplicate `lastPublicAskSummary` when the exact same
  // exchange (same asker, target, and rank) is already actively shown by `activeAskBeat` or
  // `pendingAskForHuman`, eliminating stacked duplicate `Hank → You: 2s — Go Fish!` strips!
  const normSummary = (rawPublicSummary ?? '').toLowerCase();
  const activeBeatDuplicatesPublicSummary = Boolean(
    rawPublicSummary &&
      input.activeAskBeat &&
      normSummary.includes(input.activeAskBeat.askerName.toLowerCase()) &&
      normSummary.includes(input.activeAskBeat.targetName.toLowerCase()) &&
      normSummary.includes(formatBroadcastRankPlural(input.activeAskBeat.rank).toLowerCase()),
  );
  const pendingAskDuplicatesPublicSummary = Boolean(
    rawPublicSummary &&
      input.pendingAskForHuman &&
      normSummary.includes(input.pendingAskForHuman.askerName.toLowerCase()) &&
      normSummary.includes('you') &&
      normSummary.includes(formatBroadcastRankPlural(input.pendingAskForHuman.rank).toLowerCase()),
  );
  const resolvedPublicSummary =
    activeBeatDuplicatesPublicSummary || pendingAskDuplicatesPublicSummary
      ? undefined
      : rawPublicSummary;

  return {
    active: true,
    mode,
    rockSteadyStage: true,
    ...(activeAskerId ? { askerId: activeAskerId } : {}),
    ...(input.pendingAskForHuman?.askerName || input.activeAskBeat?.askerName
      ? { askerName: input.pendingAskForHuman?.askerName ?? input.activeAskBeat?.askerName }
      : {}),
    ...(activeTargetId ? { targetId: activeTargetId } : {}),
    ...(input.pendingAskForHuman
      ? { targetName: 'You' }
      : input.activeAskBeat?.targetName
        ? { targetName: input.activeAskBeat.targetName }
        : {}),
    ...(soughtRank !== undefined ? { soughtRank } : {}),
    ...(askBannerText ? { askBannerText } : {}),
    ...(input.lastAskSummary ? { lastAskSummary: stripEllipsis(input.lastAskSummary) } : {}),
    ...(resolvedPublicSummary ? { lastPublicAskSummary: resolvedPublicSummary } : {}),
    ...(input.activeAskBeat !== undefined ? { activeAskBeat: input.activeAskBeat } : {}),
    cardTransferEvent: input.cardTransferEvent ?? null,
    pondDrawSeatId: input.pondDrawSeatId ?? null,
    pondDrawSeq: input.pondDrawSeq ?? 0,
    fishedYourWishSeatId: input.fishedYourWishSeatId ?? null,
    collectedBooksBySeat: input.collectedBooksBySeat ?? {},
    pondRemainingAlert,
    awaitingHumanReply: Boolean(input.pendingAskForHuman),
    awaitingPondTap: isAwaitingPondTap,
    mustGiveMatchingCards,
    highlightMatchingCardIds,
    oceanCount: safeOcean,
    totalBooksCompleted,
    cpuAskDwellMs,
    rivals,
    espnCommentaryTicker: clampBroadcastTicker(espnCommentaryTicker, 96),
  };
}

export interface BuildCrossGameEspnTickerInput {
  gameId: GameId;
  headline?: string;
  pokerAllInSplit?: PokerAllInSplitTelemetry | null;
  oldMaidFinalDraw?: OldMaidFinalDrawTelemetry | null;
  goFishMonitor?: GoFishBroadcastMonitorTelemetry | null;
  warDepth?: number;
  warPotSize?: number;
  warRoundNumber?: number;
  warHumanDeckCount?: number;
  warRivalDeckCount?: number;
  oldMaidActivePlayers?: number;
  oldMaidSettledHeadline?: string;
  heartsMoonThreatName?: string;
  heartsQueenLive?: boolean;
  ginStockCount?: number;
  ginKnockLimit?: number;
  crazyActiveSuit?: Suit;
  crazyOneCardName?: string;
  blackjackDealerLabel?: string;
  blackjackShoeRemaining?: number;
  pokerPotChips?: number;
  pokerStreetLabel?: string;
  pokerSettledHeadline?: string;
}

/**
 * Generates a single-line deadpan ESPN sports-broadcast commentary ticker across ALL 8 games
 * (strictly `<= 96` chars, ZERO ellipsis, ZERO AI cliché filler).
 */
export function buildCrossGameEspnTickerLine(input: BuildCrossGameEspnTickerInput): string {
  if (input.pokerAllInSplit?.active) {
    return clampBroadcastTicker(
      `ALL-IN ${formatUsdComma(input.pokerAllInSplit.potChips)} · ${input.pokerAllInSplit.headlineCallout}`,
      96,
    );
  }
  if (input.oldMaidFinalDraw?.active) {
    return clampBroadcastTicker(
      `FINAL TWO · ${input.oldMaidFinalDraw.oddsLabel} · ${input.oldMaidFinalDraw.hoverTellCommentary}`,
      96,
    );
  }
  if (input.goFishMonitor?.active && input.goFishMonitor.espnCommentaryTicker) {
    return clampBroadcastTicker(input.goFishMonitor.espnCommentaryTicker, 96);
  }

  switch (input.gameId) {
    case 'classic_war': {
      const depth = input.warDepth ?? 0;
      const pot = input.warPotSize ?? 0;
      if (depth >= 2) {
        return clampBroadcastTicker(`DOUBLE WAR LIVE · ${pot} CARDS ON THE FELT · EVERY ROYAL COUNTS`, 96);
      }
      if (depth === 1) {
        return clampBroadcastTicker(`WAR DECLARED · ${pot} CARDS IN THE POT · WINNER TAKES ALL`, 96);
      }
      if (input.warHumanDeckCount !== undefined && input.warRivalDeckCount !== undefined) {
        const rd = Math.max(1, input.warRoundNumber ?? 1);
        return clampBroadcastTicker(
          `CLASSIC WAR · ROUND ${rd} · YOU ${input.warHumanDeckCount} vs ${input.warRivalDeckCount} CARDS`,
          96,
        );
      }
      return clampBroadcastTicker('CLASSIC WAR LIVE · FLIP HIGH TO CLAIM THE POT', 96);
    }
    case 'hearts': {
      if (input.heartsMoonThreatName) {
        return clampBroadcastTicker(
          `MOON WATCH · ${input.heartsMoonThreatName.toUpperCase()} COLLECTING EVERY PENALTY CARD`,
          96,
        );
      }
      if (input.heartsQueenLive) {
        return clampBroadcastTicker('HEARTS LIVE · QUEEN OF SPADES STILL UNPLAYED — WATCH SPADES', 96);
      }
      return clampBroadcastTicker(input.headline || 'HEARTS LIVE · DODGE PENALTY POINTS AND CONTROL THE LEAD', 96);
    }
    case 'gin_rummy': {
      const stock = input.ginStockCount ?? 20;
      const limit = input.ginKnockLimit ?? 10;
      if (stock <= 6) {
        return clampBroadcastTicker(
          `LATE STOCK ALERT · ${stock} ${stock === 1 ? 'CARD' : 'CARDS'} LEFT · KNOCK AT ${limit} OR PLAY FOR WALL DRAW`,
          96,
        );
      }
      return clampBroadcastTicker(
        `GIN RUMMY LIVE · KNOCK LIMIT ${limit} · STOCK: ${stock} ${stock === 1 ? 'CARD' : 'CARDS'} REMAINING`,
        96,
      );
    }
    case 'crazy_eights': {
      if (input.crazyOneCardName) {
        return clampBroadcastTicker(
          `LAST-CARD ALERT · ${input.crazyOneCardName.toUpperCase()} DOWN TO ONE CARD`,
          96,
        );
      }
      const suitTag = input.crazyActiveSuit ? `ACTIVE SUIT ${getSuitSymbol(input.crazyActiveSuit)}` : 'WILD 8s LIVE';
      return clampBroadcastTicker(`CRAZY EIGHTS LIVE · ${suitTag} · MATCH SUIT, RANK, OR DROP AN 8`, 96);
    }
    case 'old_maid': {
      if (input.oldMaidSettledHeadline) {
        return clampBroadcastTicker(
          `OLD MAID FINAL · ${stripEllipsis(input.oldMaidSettledHeadline).toUpperCase().replace(/\b(\d+)S\b/g, '$1s')}`,
          96,
        );
      }
      const alive = input.oldMaidActivePlayers ?? 0;
      if (alive >= 2) {
        return clampBroadcastTicker(
          `OLD MAID LIVE · ${alive} PLAYERS IN · PAIR DOWN AND DODGE THE LONE QUEEN`,
          96,
        );
      }
      return clampBroadcastTicker(
        'OLD MAID LIVE · PAIR DOWN FAST AND READ EVERY TABLE TELL',
        96,
      );
    }
    case 'poker_holdem': {
      if (input.pokerSettledHeadline) {
        return clampBroadcastTicker(
          `NO-LIMIT HOLD’EM · ${stripEllipsis(input.pokerSettledHeadline).toUpperCase().replace(/\b(\d+)S\b/g, '$1s')}`,
          96,
        );
      }
      return clampBroadcastTicker(
        `NO-LIMIT HOLD’EM · ${(input.pokerStreetLabel || 'LIVE HAND').toUpperCase()} · POT ${formatUsdComma(input.pokerPotChips ?? 0)}`,
        96,
      );
    }
    case 'blackjack': {
      const rawDealer = stripEllipsis(input.blackjackDealerLabel || 'UPCARD LIVE').toUpperCase();
      const dealerPart = /^DEALER\b/.test(rawDealer) ? rawDealer : `DEALER ${rawDealer}`;
      return clampBroadcastTicker(
        `CASINO BLACKJACK · ${dealerPart} · SHOE: ${input.blackjackShoeRemaining ?? 0}`,
        96,
      );
    }
    case 'go_fish':
    default:
      return clampBroadcastTicker(input.headline || 'CLASSIC CARD TABLE LIVE', 96);
  }
}

export function buildBroadcastDwellCue(
  beatKind: string,
  baseDwellMs: number,
  tablePace: TablePaceSetting = DEFAULT_TABLE_PACE,
  allowPreRevealSilenceDrop = false,
): BroadcastDwellCue {
  const paceMult = getTablePaceMultiplier(tablePace);
  return {
    beatKind,
    dwellMs: Math.max(420, Math.round(baseDwellMs * paceMult)),
    allowPreRevealSilenceDrop,
  };
}

// ============================================================================
// 13. Phase-2 4-Beat Pre-Action Think Pacing & Straight-On 0° Camera Beats
// ============================================================================

export interface ComputeFourBeatTimingInput {
  tablePace?: TablePaceSetting | BroadcastPaceInput;
  mascotId?: MascotId;
  /** Strictly public decision tension [0..1] (NEVER hidden rival hole cards!). */
  publicDecisionTension01: number;
  /** Explicit high-pressure spot flag (big Poker bet/All-In, Old Maid Final-2, BJ 15/16 vs 10/A, Q♠ dump, Gin knock). */
  isTankSpot?: boolean;
  /** Explicit forced/trivial play (single legal card, trivial War flip) — still holds >= 650ms at Broadcast 1.00×! */
  isRoutineForced?: boolean;
  /** Deterministic turn seed for non-repeating human variance. */
  rngSeed: number;
}

export interface FourBeatTimingResult {
  thinkingTier: PreActionThinkTier;
  isTankDecision: boolean;
  preActionThinkMs: number;
  postActionHoldMs: number;
  spokenCueHint?: SpokenVoiceCueCategory;
}

/**
 * Pure Stage 4 Organic Human Table Rhythm calculator (`Broadcast [Default]` 1.00× / `Relaxed` 1.25× / `Fast` 0.42×):
 * - Routine / Obvious (`1,000–1,280ms`): crisp, confident natural flow with right-skewed human variance (zero robotic metronome!).
 * - Medium (`1,450–1,950ms`): natural mid-hand read when weighing options.
 * - Tank / Real Decision (`1,850–2,550ms`): genuine human pause on raises, Go Fish rank selection, Gin knocks, Old Maid hovers, BJ stiffs.
 * - ZERO spoken voice cue triggers (`spokenCueHint: undefined`) — Stage 4 100% Zero-Voice compliant!
 */
export function computeFourBeatPreActionThinkMs(
  input: ComputeFourBeatTimingInput,
): FourBeatTimingResult {
  const paceMult = getTablePaceMultiplier(input.tablePace ?? DEFAULT_TABLE_PACE);
  const profile = getPersonalityProfile(input.mascotId);
  const paceScale = Math.max(0.86, Math.min(1.18, profile?.paceScale ?? 1.0));
  const tension = Number.isFinite(input.publicDecisionTension01)
    ? Math.max(0, Math.min(1, input.publicDecisionTension01))
    : 0.25;

  const rng = mulberry32((input.rngSeed ^ 0x5f3759df) >>> 0);
  const j1 = rng.next();
  const j2 = rng.next();
  // Organic human response curve (right-skewed quadratic blend — avoids robotic equal-interval feel!)
  const humanCurve = j1 * j1 * 0.55 + j1 * 0.45;
  const postCurve = j2 * j2 * 0.45 + j2 * 0.55;

  let thinkingTier: PreActionThinkTier;
  if (input.isTankSpot || tension >= 0.72) {
    thinkingTier = 'tank';
  } else if (!input.isRoutineForced && tension >= 0.36) {
    thinkingTier = 'medium';
  } else {
    thinkingTier = 'routine';
  }

  let basePreMs: number;
  let basePostMs: number;
  if (thinkingTier === 'tank') {
    const span = PRE_ACTION_THINK_TANK_MAX_MS - PRE_ACTION_THINK_TANK_MIN_MS;
    const raw =
      (PRE_ACTION_THINK_TANK_MIN_MS + span * (0.18 + tension * 0.42 + humanCurve * 0.40)) *
      (1 + (paceScale - 1) * 0.42);
    basePreMs = Math.max(PRE_ACTION_THINK_TANK_MIN_MS, Math.min(PRE_ACTION_THINK_TANK_MAX_MS, Math.round(raw)));
    basePostMs = Math.round(
      POST_ACTION_HOLD_MIN_MS + (POST_ACTION_HOLD_MAX_MS - POST_ACTION_HOLD_MIN_MS) * (0.45 + postCurve * 0.45),
    );
  } else if (thinkingTier === 'medium') {
    const span = PRE_ACTION_THINK_MEDIUM_MAX_MS - PRE_ACTION_THINK_MEDIUM_MIN_MS;
    const raw =
      (PRE_ACTION_THINK_MEDIUM_MIN_MS + span * (0.12 + tension * 0.40 + humanCurve * 0.48)) *
      (1 + (paceScale - 1) * 0.40);
    basePreMs = Math.max(PRE_ACTION_THINK_MEDIUM_MIN_MS, Math.min(PRE_ACTION_THINK_MEDIUM_MAX_MS, Math.round(raw)));
    basePostMs = Math.round(
      POST_ACTION_HOLD_MIN_MS + (POST_ACTION_HOLD_MAX_MS - POST_ACTION_HOLD_MIN_MS) * (0.20 + postCurve * 0.45),
    );
  } else {
    const span = PRE_ACTION_THINK_ROUTINE_MAX_MS - PRE_ACTION_THINK_ROUTINE_MIN_MS;
    const raw =
      (PRE_ACTION_THINK_ROUTINE_MIN_MS + span * (0.08 + tension * 0.32 + humanCurve * 0.60)) *
      (1 + (paceScale - 1) * 0.35);
    basePreMs = Math.max(
      PRE_ACTION_THINK_ROUTINE_MIN_MS,
      Math.min(PRE_ACTION_THINK_ROUTINE_MAX_MS, Math.round(raw)),
    );
    basePostMs = Math.round(
      POST_ACTION_HOLD_MIN_MS + (POST_ACTION_HOLD_MAX_MS - POST_ACTION_HOLD_MIN_MS) * (0.05 + postCurve * 0.35),
    );
  }

  const preActionThinkMs = Math.max(320, Math.round(basePreMs * paceMult));
  const postActionHoldMs = Math.max(480, Math.round(basePostMs * paceMult));
  const isTankDecision = thinkingTier === 'tank';

  return {
    thinkingTier,
    isTankDecision,
    preActionThinkMs,
    postActionHoldMs,
    spokenCueHint: undefined,
  };
}

export interface BuildRecommendedCameraBeatInput {
  gameId: GameId;
  tablePace?: TablePaceSetting | BroadcastPaceInput;
  beatSeq: number;
  isHumanTurn: boolean;
  isHandOver?: boolean;
  /** True ONLY on a brief non-mid-hand cold-open establishing beat (`wide_rare`, capped <= 750ms, <= 5% total, 0% mid-hand). */
  isHandOpeningEstablish?: boolean;
  /** True once a hand has started mid-play — mechanically guarantees 0% mid-hand `wide_rare`! */
  isMidHand?: boolean;
  /** True when a card/trick/board/meld/spoils/dealer reveal is resolving on the felt -> Cam B Overhead Felt. */
  isFeltResolutionBeat?: boolean;
  activeActorSeatId?: string | null;
  activeActorMascotId?: MascotId;
  reactionSeatId?: string | null;
  reactionName?: string;
  reactionMascotId?: MascotId;
  reactionStatusLabel?: string;
  /** Strictly public decision tension [0..1] for active rival (NEVER hidden hole cards). */
  publicDecisionTension01?: number;
  isTankSpot?: boolean;
  isRoutineForced?: boolean;
  spokenCueHint?: SpokenVoiceCueCategory;
  pokerAllInSplit?: PokerAllInSplitTelemetry | null;
  oldMaidFinalDraw?: OldMaidFinalDrawTelemetry | null;
  goFishMonitor?: GoFishBroadcastMonitorTelemetry | null;
  /** Stage 3 P0 #4: Cross-game every-hand Split-Screen (`split_duel`) duel metadata across all 8 games. */
  splitDuelContext?: SplitDuelBeatContext | null;
  /** Stage 4 Structured Action Statement (`triggerDiagonalSplit` promotes head-to-head exchanges into `diagonal_split`!). */
  actionStatement?: ActionStatementSpec | null;
  /** Stage 5 #7: Unified Hero participation state (`active` suppresses noisy mid-hand splits/triptychs; `spectating_*` unleashes full TV drama!). */
  heroParticipationState?: HeroParticipationState;
  /** Stage 5 #12: Active physical card-laydown overhead reveal beat. */
  laydownRevealBeat?: LaydownRevealBeatSpec | null;
  /** Stage 5 #13: Active Classic War 4th-card split reveal + face-up spoils tap-to-collect hold. */
  warFourthCardReveal?: WarFourthCardRevealSpec | null;
  warDepth?: number;
  hasMicroVictoryPip?: boolean;
  reason?: string;
  rngSeed?: number;
}

/**
 * Pure Stage 3 Straight-On 0° Multi-Camera Beat Builder (ALL 8 Games).
 * Guarantees:
 *   1) `split_duel` fires organically 1–2× per hand/round across ALL 8 games (`splitDuelContext`, Plate 05, Plate 06, War Ties/Clashes, BJ Peek/Reveal, Hold'em Big Bets/Showdown, Hearts Q♠/Broken/Moon, Gin Knock/Undercut, Crazy Eights Wild-8/Draw-2/1c, Go Fish Hook/Book/Hit).
 *   2) `pip_react` on Plate 07 Go Fish Active Ask and high-drama cross-table swings — strictly NEVER duplicating an on-camera Blackjack Dealer (`reactionSeatId === 'dealer'`) or the active actor!
 *   3) `iso_actor_0deg` on active rival turns with real Beat 2 `preActionThinkMs` (`1,250–3,800ms`) BEFORE play.
 *   4) `overhead_felt` on card/board/trick/Dealer/Hero felt plays & settlements (`1,650–2,400ms` calm holds).
 *   5) `wide_rare` strictly limited to brief cold-open establishing cuts capped `<= 750ms` (`0%` mid-hand!).
 */
export function buildRecommendedCameraBeat(
  input: BuildRecommendedCameraBeatInput,
): RecommendedCameraBeat {
  const pace = normalizeTablePace(input.tablePace ?? DEFAULT_TABLE_PACE);
  const paceMult = getTablePaceMultiplier(pace);
  const seed = ((input.rngSeed ?? input.beatSeq * 2654435761) ^ (input.beatSeq * 1013904223)) >>> 0;

  const timing = computeFourBeatPreActionThinkMs({
    tablePace: pace,
    mascotId: input.activeActorMascotId,
    publicDecisionTension01: input.publicDecisionTension01 ?? 0.30,
    isTankSpot: input.isTankSpot,
    isRoutineForced: input.isRoutineForced,
    rngSeed: seed,
  });

  // Stage 3 P0 #3: NEVER emit a duplicate corner PiP of North Dealer Hector in Blackjack (Hector is ALREADY center-screen!),
  // and NEVER self-duplicate the active main-camera actor in their own PiP!
  const isDuplicateDealerPip = input.gameId === 'blackjack' && input.reactionSeatId === 'dealer';
  const safeReactionSeatId =
    input.reactionSeatId && !isDuplicateDealerPip ? input.reactionSeatId : null;
  const reactionMeta = safeReactionSeatId
    ? {
        reactionSeatId: safeReactionSeatId,
        ...(input.reactionName ? { reactionName: input.reactionName } : {}),
        ...(input.reactionMascotId ? { reactionMascotId: input.reactionMascotId } : {}),
        ...(input.reactionStatusLabel ? { reactionStatusLabel: input.reactionStatusLabel } : {}),
      }
    : {};

  // 1. Cam C: Symmetrical 0° Split-Screen / Dynamic Diagonal Split-Screen (Stage 5 #7: Calm clockwise active-play vs full drama on Spectate/Showdown!)
  const isHeroActiveMidHand = input.heroParticipationState === 'active' && !input.isHandOver;

  // Stage 12 Rock-Steady War 4th-Card Reveal + Face-Up Spoils Hold (stays steady on 0° duel stage until Collect!)
  if (input.warFourthCardReveal?.awaitingSpoilsCollect) {
    return {
      kind: 'iso_actor_0deg',
      actorSeatId: input.activeActorSeatId ?? null,
      ...reactionMeta,
      preActionThinkMs: 0,
      postActionHoldMs: Math.max(timing.postActionHoldMs, Math.round(2400 * paceMult)),
      isTankDecision: false,
      beatSeq: input.beatSeq,
      thinkingTier: 'medium',
      stickyHoldMs: STICKY_STAGE_MIN_HOLD_MS,
      allowCameraCut: false,
      rockSteadyStage: true,
      triggerDiagonalSplit: false,
      reason: input.reason ?? 'war_fourth_card_reveal_hold',
      ...(input.splitDuelContext ? { splitDuelContext: input.splitDuelContext } : {}),
    };
  }

  // Stage 5 #12: Physical Card-Laydown Above-Table Overhead Reveal (Old Maid pairs, Go Fish 4-card books, Gin melds!)
  if (input.laydownRevealBeat?.requestOverheadCam && !input.isHandOver) {
    const isCpuTurnActive = !input.isHumanTurn;
    return {
      kind: 'overhead_felt',
      actorSeatId:
        input.laydownRevealBeat.actorSeatId !== 'human'
          ? input.laydownRevealBeat.actorSeatId
          : input.activeActorSeatId ?? null,
      ...reactionMeta,
      preActionThinkMs: isCpuTurnActive ? timing.preActionThinkMs : 0,
      postActionHoldMs: Math.max(timing.postActionHoldMs, Math.round(input.laydownRevealBeat.dwellMs * paceMult)),
      isTankDecision: isCpuTurnActive ? timing.isTankDecision : false,
      beatSeq: input.beatSeq,
      thinkingTier: isCpuTurnActive ? timing.thinkingTier : 'routine',
      reason: input.reason ?? `laydown_reveal_${input.laydownRevealBeat.kind}`,
    };
  }

  if (input.pokerAllInSplit?.active) {
    const rivalSeat = input.pokerAllInSplit.seats.find((s) => !s.isHuman);
    return {
      kind: 'split_duel',
      actorSeatId: rivalSeat?.seatId ?? input.activeActorSeatId ?? null,
      ...reactionMeta,
      preActionThinkMs: Math.max(timing.preActionThinkMs, Math.round(PRE_ACTION_THINK_TANK_MIN_MS * paceMult)),
      postActionHoldMs: Math.max(timing.postActionHoldMs, Math.round(2200 * paceMult)),
      isTankDecision: true,
      beatSeq: input.beatSeq,
      thinkingTier: 'tank',
      triggerDiagonalSplit: true,
      reason: input.reason ?? 'poker_all_in_split',
      ...(input.splitDuelContext ? { splitDuelContext: input.splitDuelContext } : {}),
    };
  }
  if (input.oldMaidFinalDraw?.active) {
    const rivalSeatId =
      input.oldMaidFinalDraw.donorId !== 'human'
        ? input.oldMaidFinalDraw.donorId
        : input.oldMaidFinalDraw.drawerId;
    return {
      kind: 'split_duel',
      actorSeatId: rivalSeatId,
      ...reactionMeta,
      preActionThinkMs: input.oldMaidFinalDraw.isHeroDrawing
        ? 0
        : Math.max(timing.preActionThinkMs, Math.round(PRE_ACTION_THINK_TANK_MIN_MS * paceMult)),
      postActionHoldMs: Math.max(timing.postActionHoldMs, Math.round(2150 * paceMult)),
      isTankDecision: !input.oldMaidFinalDraw.isHeroDrawing,
      beatSeq: input.beatSeq,
      thinkingTier: input.oldMaidFinalDraw.isHeroDrawing ? 'routine' : 'tank',
      triggerDiagonalSplit: true,
      reason: input.reason ?? 'old_maid_final_two_split',
      ...(input.splitDuelContext ? { splitDuelContext: input.splitDuelContext } : {}),
    };
  }
  // Stage 9 Rock-Steady Camera Law: Go Fish routine exchanges (Ask, Reply Hit/Miss, Pond Draw)
  // NEVER cut or flip cameras (`allowCameraCut: false`, `rockSteadyStage: true`)!
  // Only 4-Card Book Slam (`laydownRevealBeat`) or Hook ×2 climax (`triggerDiagonalSplit`) may cut.
  const gfEx = input.actionStatement?.goFishExchange;
  if (input.gameId === 'go_fish' && gfEx && !input.isHandOver && !input.actionStatement?.triggerDiagonalSplit) {
    if (gfEx.beat === 'ask') {
      const focusSeatId = gfEx.askerSeatId !== 'human' ? gfEx.askerSeatId : gfEx.targetSeatId;
      return {
        kind: 'iso_actor_0deg',
        actorSeatId: focusSeatId,
        ...reactionMeta,
        preActionThinkMs: !input.isHumanTurn && !gfEx.isAskingHuman ? timing.preActionThinkMs : 0,
        postActionHoldMs: Math.max(timing.postActionHoldMs, Math.round(1200 * paceMult)),
        isTankDecision: false,
        beatSeq: input.beatSeq,
        thinkingTier: timing.thinkingTier,
        stickyHoldMs: STICKY_STAGE_MIN_HOLD_MS,
        allowCameraCut: false,
        rockSteadyStage: true,
        goFishFocusRole: 'asker',
        reason: input.reason ?? (gfEx.isAskingHuman ? 'go_fish_cpu_asks_human_steady' : 'go_fish_2beat_asker_steady'),
      };
    }
    if (gfEx.beat === 'reply_miss') {
      const responderSeatId = gfEx.targetSeatId !== 'human' ? gfEx.targetSeatId : gfEx.askerSeatId;
      return {
        kind: 'iso_actor_0deg',
        actorSeatId: responderSeatId,
        ...reactionMeta,
        preActionThinkMs: !input.isHumanTurn ? timing.preActionThinkMs : 0,
        postActionHoldMs: Math.max(timing.postActionHoldMs, Math.round(1450 * paceMult)),
        isTankDecision: false,
        beatSeq: input.beatSeq,
        thinkingTier: timing.thinkingTier,
        stickyHoldMs: STICKY_STAGE_MIN_HOLD_MS,
        allowCameraCut: false,
        rockSteadyStage: true,
        goFishFocusRole: 'target',
        reason: input.reason ?? 'go_fish_2beat_target_reply_miss_steady',
      };
    }
    if (gfEx.beat === 'reply_hit') {
      const isCpuAskerHit = gfEx.askerSeatId !== 'human';
      const staySeatId = isCpuAskerHit
        ? gfEx.askerSeatId
        : gfEx.targetSeatId !== 'human'
          ? gfEx.targetSeatId
          : gfEx.askerSeatId;
      return {
        kind: 'iso_actor_0deg',
        actorSeatId: staySeatId,
        ...reactionMeta,
        preActionThinkMs: !input.isHumanTurn ? timing.preActionThinkMs : 0,
        postActionHoldMs: Math.max(timing.postActionHoldMs, Math.round(1350 * paceMult)),
        isTankDecision: false,
        beatSeq: input.beatSeq,
        thinkingTier: timing.thinkingTier,
        stickyHoldMs: STICKY_STAGE_MIN_HOLD_MS,
        allowCameraCut: false,
        rockSteadyStage: true,
        goFishFocusRole: isCpuAskerHit ? 'asker' : 'target',
        reason: input.reason ?? 'go_fish_2beat_hit_steady',
      };
    }
    if (gfEx.beat === 'pond_draw') {
      return {
        kind: 'overhead_felt',
        actorSeatId: gfEx.askerSeatId !== 'human' ? gfEx.askerSeatId : null,
        ...reactionMeta,
        preActionThinkMs: !input.isHumanTurn ? timing.preActionThinkMs : 0,
        postActionHoldMs: Math.max(timing.postActionHoldMs, Math.round(1450 * paceMult)),
        isTankDecision: false,
        beatSeq: input.beatSeq,
        thinkingTier: 'routine',
        stickyHoldMs: STICKY_STAGE_MIN_HOLD_MS,
        allowCameraCut: false,
        rockSteadyStage: true,
        goFishFocusRole: 'pond',
        reason: input.reason ?? 'go_fish_pond_draw_steady',
      };
    }
  }

  // Stage 9, 10 & 11 Rock-Steady Camera Law: Hold'em, Gin Rummy, Blackjack, Hearts & Crazy Eights
  // routine turns NEVER trigger diagonal_split, split_duel, PiP, or wide_rare flips — ONLY genuine climaxes!
  const isHoldemRoutineRockSteady =
    input.gameId === 'poker_holdem' && !input.pokerAllInSplit?.active && !input.isHandOver;
  const isGinRoutineRockSteady = input.gameId === 'gin_rummy' && !input.isHandOver;
  const isBlackjackClimaxBeat = Boolean(
    input.isHandOver ||
      input.reason === 'blackjack_natural_21_climax' ||
      input.reason === 'blackjack_double_peel_climax' ||
      input.reason === 'blackjack_dealer_bust_climax',
  );
  const isBlackjackRoutineRockSteady =
    input.gameId === 'blackjack' && !isBlackjackClimaxBeat;
  const isHeartsRoutineRockSteady =
    input.gameId === 'hearts' &&
    !input.isHandOver &&
    input.reason !== 'hearts_shoot_the_moon_climax';
  const isCrazyEightsRoutineRockSteady =
    input.gameId === 'crazy_eights' && !input.isHandOver;
  // Stage 12 Rock-Steady Camera Law: Old Maid routine 2P/3P/4P draws stay 100% rock-steady
  // (preserving Plate 06 Final-2 50/50 split_duel showpiece!), and Classic War stays rock-steady on 0° duel!
  const isOldMaidRoutineRockSteady =
    input.gameId === 'old_maid' &&
    !input.isHandOver &&
    !input.oldMaidFinalDraw?.active &&
    input.splitDuelContext?.triggerKind !== 'old_maid_final_two';
  const isClassicWarRoutineRockSteady =
    input.gameId === 'classic_war' && !input.isHandOver;
  const isStage10RockSteadyRoutine =
    isHoldemRoutineRockSteady ||
    isGinRoutineRockSteady ||
    isBlackjackRoutineRockSteady ||
    isHeartsRoutineRockSteady ||
    isCrazyEightsRoutineRockSteady ||
    isOldMaidRoutineRockSteady ||
    isClassicWarRoutineRockSteady;
  const isRockSteadyStageGame =
    input.gameId === 'poker_holdem' ||
    input.gameId === 'go_fish' ||
    input.gameId === 'gin_rummy' ||
    input.gameId === 'blackjack' ||
    input.gameId === 'hearts' ||
    input.gameId === 'crazy_eights' ||
    input.gameId === 'old_maid' ||
    input.gameId === 'classic_war';
  const allowDiagonalSplitNow =
    !isStage10RockSteadyRoutine &&
    (!isHeroActiveMidHand || input.actionStatement?.phase === 'result');
  if (
    allowDiagonalSplitNow &&
    input.actionStatement?.triggerDiagonalSplit &&
    input.goFishMonitor?.mode !== 'dual_target_select' &&
    !input.isHandOver
  ) {
    const stmt = input.actionStatement;
    const isCpuActiveDiag = Boolean(!input.isHumanTurn && !input.isFeltResolutionBeat);
    const diagActorSeatId =
      stmt.actorSeatId && stmt.actorSeatId !== 'human'
        ? stmt.actorSeatId
        : stmt.targetSeatId && stmt.targetSeatId !== 'human'
          ? stmt.targetSeatId
          : input.activeActorSeatId ?? null;
    const diagReactionSeatId =
      stmt.targetSeatId && stmt.targetSeatId !== 'human' && stmt.targetSeatId !== diagActorSeatId
        ? stmt.targetSeatId
        : safeReactionSeatId && safeReactionSeatId !== diagActorSeatId
          ? safeReactionSeatId
          : null;
    return {
      kind: 'diagonal_split',
      actorSeatId: diagActorSeatId,
      ...(diagReactionSeatId ? { reactionSeatId: diagReactionSeatId } : {}),
      ...(diagReactionSeatId && stmt.targetSeatId === diagReactionSeatId && stmt.targetName
        ? { reactionName: stmt.targetName }
        : input.reactionName && diagReactionSeatId
          ? { reactionName: input.reactionName }
          : {}),
      ...(diagReactionSeatId && stmt.targetSeatId === diagReactionSeatId && stmt.targetMascotId
        ? { reactionMascotId: stmt.targetMascotId }
        : input.reactionMascotId && diagReactionSeatId
          ? { reactionMascotId: input.reactionMascotId }
          : {}),
      ...(diagReactionSeatId
        ? {
            reactionStatusLabel:
              input.reactionStatusLabel ??
              (stmt.outcomeKind === 'ask'
                ? 'ASKED'
                : stmt.outcomeKind === 'response'
                  ? 'REPLY'
                  : 'CLASH'),
          }
        : {}),
      preActionThinkMs: isCpuActiveDiag ? timing.preActionThinkMs : 0,
      postActionHoldMs: Math.max(timing.postActionHoldMs, Math.round(stmt.durationMs * paceMult)),
      isTankDecision: isCpuActiveDiag ? timing.isTankDecision : false,
      beatSeq: input.beatSeq,
      thinkingTier: isCpuActiveDiag ? timing.thinkingTier : 'medium',
      triggerDiagonalSplit: true,
      reason: input.reason ?? `${input.gameId}_diagonal_split_${stmt.outcomeKind}`,
      ...(input.splitDuelContext ? { splitDuelContext: input.splitDuelContext } : {}),
    };
  }
  const isShowpieceActiveSplit = Boolean(
    input.splitDuelContext &&
      (input.splitDuelContext.triggerKind === 'poker_all_in' ||
        input.splitDuelContext.triggerKind === 'old_maid_final_two' ||
        input.splitDuelContext.triggerKind === 'war_tie_clash' ||
        input.splitDuelContext.triggerKind === 'war_face_clash' ||
        input.splitDuelContext.triggerKind === 'blackjack_dealer_reveal'),
  );
  if (input.splitDuelContext && !isStage10RockSteadyRoutine && (!isHeroActiveMidHand || isShowpieceActiveSplit)) {
    const isCpuActiveDuel = Boolean(!input.isHumanTurn && !input.isHandOver && !input.isFeltResolutionBeat);
    const leftNonHuman =
      input.splitDuelContext.leftSeatId && input.splitDuelContext.leftSeatId !== 'human'
        ? input.splitDuelContext.leftSeatId
        : null;
    const rightNonHuman =
      input.splitDuelContext.rightSeatId && input.splitDuelContext.rightSeatId !== 'human'
        ? input.splitDuelContext.rightSeatId
        : null;
    // When a split duel pits two distinct rivals (or `leftSeatId` is the exact `actionStatement.actorSeatId`),
    // anchor `actorSeatId` to `leftSeatId` (aggressor) and `reactionSeatId` to `rightSeatId` (responder)
    // so Broadcast's Top/Bottom split panes NEVER invert the bettor's action onto the wrong rival!
    const preferSplitLeft = Boolean(
      leftNonHuman &&
        (rightNonHuman || input.actionStatement?.actorSeatId === leftNonHuman),
    );
    const duelActorSeatId =
      (preferSplitLeft ? leftNonHuman : input.activeActorSeatId) ??
      leftNonHuman ??
      rightNonHuman;
    const duelReactionSeatId =
      rightNonHuman && rightNonHuman !== duelActorSeatId
        ? rightNonHuman
        : safeReactionSeatId && safeReactionSeatId !== duelActorSeatId
          ? safeReactionSeatId
          : null;
    const duelReactionMeta =
      duelReactionSeatId && duelReactionSeatId === safeReactionSeatId
        ? reactionMeta
        : duelReactionSeatId
          ? { reactionSeatId: duelReactionSeatId }
          : {};
    return {
      kind: 'split_duel',
      actorSeatId: duelActorSeatId ?? null,
      ...duelReactionMeta,
      preActionThinkMs:
        isCpuActiveDuel || (!input.isHumanTurn && !input.isHandOver && input.gameId === 'blackjack')
          ? timing.preActionThinkMs
          : 0,
      postActionHoldMs: Math.max(timing.postActionHoldMs, Math.round(2100 * paceMult)),
      isTankDecision: isCpuActiveDuel ? timing.isTankDecision : false,
      beatSeq: input.beatSeq,
      thinkingTier: isCpuActiveDuel ? timing.thinkingTier : 'medium',
      triggerDiagonalSplit: true,
      reason: input.reason ?? input.splitDuelContext.triggerKind,
      splitDuelContext: input.splitDuelContext,
    };
  }
  if (input.gameId === 'classic_war' && (input.warDepth ?? 0) >= 1 && !input.isHandOver) {
    // Stage 12 Rock-Steady War Law: Keep 0° single rival + crisp I-DECLARE-WAR 1-2-3 burn & 4th-card flip
    // rock-steady on the felt (zero diagonal-split strobe over the War cards!).
    return {
      kind: 'iso_actor_0deg',
      actorSeatId: input.activeActorSeatId ?? null,
      ...reactionMeta,
      preActionThinkMs: input.isHumanTurn ? 0 : timing.preActionThinkMs,
      postActionHoldMs: Math.max(timing.postActionHoldMs, Math.round(1850 * paceMult)),
      isTankDecision: (input.warDepth ?? 0) >= 2,
      beatSeq: input.beatSeq,
      thinkingTier: (input.warDepth ?? 0) >= 2 ? 'tank' : 'medium',
      stickyHoldMs: STICKY_STAGE_MIN_HOLD_MS,
      allowCameraCut: false,
      rockSteadyStage: true,
      triggerDiagonalSplit: false,
      reason: input.reason ?? ((input.warDepth ?? 0) >= 2 ? 'classic_war_double_war' : 'classic_war_tie_clash'),
    };
  }

  // 2. Cam B/A + Live 0° Brass PiP (Plate 07 Go Fish Active Ask / High-Drama Reaction Beat)
  if (
    input.goFishMonitor?.active &&
    input.goFishMonitor.mode === 'tight_pip_ask' &&
    !input.isHandOver
  ) {
    const cpuIsUpToAct = Boolean(!input.isHumanTurn && input.activeActorSeatId);
    const askerIsRival = Boolean(input.goFishMonitor.askerId && input.goFishMonitor.askerId !== 'human');
    const effectiveActorSeatId = cpuIsUpToAct
      ? input.activeActorSeatId!
      : askerIsRival
        ? input.goFishMonitor.askerId ?? null
        : input.goFishMonitor.targetId ?? input.activeActorSeatId ?? null;
    const pipRival =
      input.goFishMonitor.rivals.find(
        (r) => r.isWatchingPip && r.seatId !== effectiveActorSeatId,
      ) ??
      input.goFishMonitor.rivals.find((r) => r.seatId !== effectiveActorSeatId);
    const reactionSeatOverride =
      safeReactionSeatId && safeReactionSeatId !== effectiveActorSeatId
        ? safeReactionSeatId
        : null;
    return {
      kind: 'pip_react',
      actorSeatId: effectiveActorSeatId,
      reactionSeatId: reactionSeatOverride ?? pipRival?.seatId ?? null,
      ...(reactionSeatOverride
        ? {
            ...(input.reactionName || pipRival?.name ? { reactionName: input.reactionName ?? pipRival?.name } : {}),
            ...(input.reactionMascotId || pipRival?.mascotId
              ? { reactionMascotId: input.reactionMascotId ?? pipRival?.mascotId }
              : {}),
          }
        : {
            ...(pipRival?.name ? { reactionName: pipRival.name } : {}),
            ...(pipRival?.mascotId ? { reactionMascotId: pipRival.mascotId } : {}),
          }),
      reactionStatusLabel: input.reactionStatusLabel ?? 'WATCHING',
      preActionThinkMs: cpuIsUpToAct ? timing.preActionThinkMs : 0,
      postActionHoldMs: Math.max(timing.postActionHoldMs, Math.round(1850 * paceMult)),
      isTankDecision: cpuIsUpToAct ? timing.isTankDecision : false,
      beatSeq: input.beatSeq,
      thinkingTier: cpuIsUpToAct ? timing.thinkingTier : 'routine',
      stickyHoldMs: STICKY_STAGE_MIN_HOLD_MS,
      allowCameraCut: false,
      rockSteadyStage: true,
      reason: input.reason ?? 'go_fish_tight_pip_ask',
    };
  }
  const reactionIsDistinctFromActor = Boolean(
    safeReactionSeatId &&
      (input.isHumanTurn ||
        input.isFeltResolutionBeat ||
        !input.activeActorSeatId ||
        safeReactionSeatId !== input.activeActorSeatId),
  );
  if (
    input.hasMicroVictoryPip &&
    reactionIsDistinctFromActor &&
    !isStage10RockSteadyRoutine &&
    !input.isHandOver
  ) {
    const pipCpuPreThink =
      !input.isHumanTurn && !input.isFeltResolutionBeat && input.activeActorSeatId
        ? timing.preActionThinkMs
        : 0;
    const pipMainActorSeatId =
      !input.isHumanTurn &&
      !input.isFeltResolutionBeat &&
      input.activeActorSeatId &&
      input.activeActorSeatId !== safeReactionSeatId
        ? input.activeActorSeatId
        : null;
    return {
      kind: 'pip_react',
      actorSeatId: pipMainActorSeatId,
      ...reactionMeta,
      preActionThinkMs: pipCpuPreThink,
      postActionHoldMs: Math.max(timing.postActionHoldMs, Math.round(1850 * paceMult)),
      isTankDecision: pipCpuPreThink > 0 ? timing.isTankDecision : false,
      beatSeq: input.beatSeq,
      thinkingTier: pipCpuPreThink > 0 ? timing.thinkingTier : 'medium',
      reason: input.reason ?? `${input.gameId}_reaction_pip`,
    };
  }

  // 3. Cam D: Rare Brief Cold-Open Establishing Shot ONLY (capped <= 750ms, 0% mid-hand, BANNED on all Rock-Steady Stage games!)
  if (
    input.isHandOpeningEstablish &&
    !input.isMidHand &&
    !input.isHandOver &&
    !isRockSteadyStageGame
  ) {
    return {
      kind: 'wide_rare',
      actorSeatId: input.activeActorSeatId ?? null,
      ...reactionMeta,
      preActionThinkMs: 0,
      postActionHoldMs: Math.min(WIDE_RARE_MAX_HOLD_MS, Math.max(450, Math.round(700 * paceMult))),
      isTankDecision: false,
      beatSeq: input.beatSeq,
      thinkingTier: 'routine',
      reason: input.reason ?? `${input.gameId}_opening_establish`,
    };
  }

  // 4. Cam B: Crisp Overhead Felt Focus (Board reveals, trick/meld/spoils resolutions, settlements, Hero felt play)
  if (input.isHandOver || input.isFeltResolutionBeat) {
    const dealerStagedThinkMs =
      !input.isHumanTurn && !input.isHandOver && input.gameId === 'blackjack'
        ? timing.preActionThinkMs
        : 0;
    return {
      kind: 'overhead_felt',
      actorSeatId: input.activeActorSeatId ?? null,
      ...reactionMeta,
      preActionThinkMs: dealerStagedThinkMs,
      postActionHoldMs: Math.max(timing.postActionHoldMs, Math.round(1850 * paceMult)),
      isTankDecision: false,
      beatSeq: input.beatSeq,
      thinkingTier: 'routine',
      stickyHoldMs: STICKY_STAGE_MIN_HOLD_MS,
      allowCameraCut: Boolean(input.isHandOver),
      ...(isRockSteadyStageGame ? { rockSteadyStage: !input.isHandOver } : {}),
      reason: input.reason ?? (input.isHandOver ? `${input.gameId}_hand_settlement` : `${input.gameId}_felt_resolution`),
    };
  }

  // 5. Cam A: Locked Straight-On 0° Active-Rival Iso Cam (Stage 6/9 Rock-Steady Stage: allowCameraCut=false on routine turns!)
  if (!input.isHumanTurn && input.activeActorSeatId) {
    const isoReactionMeta =
      safeReactionSeatId && safeReactionSeatId !== input.activeActorSeatId ? reactionMeta : {};
    return {
      kind: 'iso_actor_0deg',
      actorSeatId: input.activeActorSeatId,
      ...isoReactionMeta,
      preActionThinkMs: timing.preActionThinkMs,
      postActionHoldMs: timing.postActionHoldMs,
      isTankDecision: timing.isTankDecision,
      beatSeq: input.beatSeq,
      thinkingTier: timing.thinkingTier,
      stickyHoldMs: STICKY_STAGE_MIN_HOLD_MS,
      allowCameraCut: false,
      ...(isRockSteadyStageGame ? { rockSteadyStage: true } : {}),
      reason:
        input.reason ??
        `${input.gameId}_cpu_${timing.thinkingTier}_turn`,
    };
  }

  // 6. Hero active decision (except Go Fish Dual Monitors / Old Maid rival-fan pluck which stay 0° Iso on target!)
  if (
    input.isHumanTurn &&
    input.gameId === 'old_maid' &&
    input.reason !== 'old_maid_initial_pairs_overhead' &&
    input.activeActorSeatId &&
    input.activeActorSeatId !== 'human'
  ) {
    const omHeroReactionMeta =
      safeReactionSeatId && safeReactionSeatId !== input.activeActorSeatId ? reactionMeta : {};
    return {
      kind: 'iso_actor_0deg',
      actorSeatId: input.activeActorSeatId,
      ...omHeroReactionMeta,
      preActionThinkMs: 0,
      postActionHoldMs: timing.postActionHoldMs,
      isTankDecision: false,
      beatSeq: input.beatSeq,
      thinkingTier: 'routine',
      stickyHoldMs: STICKY_STAGE_MIN_HOLD_MS,
      allowCameraCut: true,
      reason: input.reason ?? 'old_maid_hero_pluck_donor_iso',
    };
  }

  return {
    kind: 'overhead_felt',
    actorSeatId: input.activeActorSeatId ?? null,
    ...reactionMeta,
    preActionThinkMs: 0,
    postActionHoldMs: timing.postActionHoldMs,
    isTankDecision: false,
    beatSeq: input.beatSeq,
    thinkingTier: 'routine',
    stickyHoldMs: STICKY_STAGE_MIN_HOLD_MS,
    allowCameraCut: false,
    ...(isRockSteadyStageGame ? { rockSteadyStage: true } : {}),
    reason: input.reason ?? `${input.gameId}_hero_decision_overhead`,
  };
}
