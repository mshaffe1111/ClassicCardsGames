/**
 * Wave 4.5 — Creative Multi-Style Live-TV Broadcast Director Engine (ALL 8 Games).
 *
 * Producer Executive Mandate (12:21–12:22 PM EST — Push Past $9.99 into Primetime $29.99 Live TV):
 * - Rotates ALL 4 Canonical Studio Televised Broadcast Styles (`championship_wsop`,
 *   `grand_slam_invitational`, `studio_showtime`, `late_night_cinema`) + 5 sub-packages across hands
 *   so NO two games or consecutive hands feel repetitive!
 * - Emits Hand-1 Matchup Tale-of-the-Tape Bumper (`matchupBumper`) tailored to active venue & seated
 *   animal archetypes (e.g. `AQUARIUM INVITATIONAL · GUS (CALLING STATION) vs CLEO (TRAPPING SHARK)`).
 * - Emits 8-Show Channel Identities (`WSOC`, `V21`, `GFTV`, `WBN`, `OMTV`, `HTV`, `GRN`, `C8TV`).
 * - Breaks camera-beat repetition with 12 zero-whiplash TV shots (`table_rail_pot`, `macro_card_reveal`,
 *   `iso_macro_eyes`, `diagonal_vs_slash`, `triptych_3pane`, `corner_pip_reaction`, `winner_spotlight_0deg`, etc.)
 *   + rotating Split Geometry (`slash_forward`, `slash_back`, `asymmetric_65_35`, `even_50_50`).
 * - Fires Spotlight Sweat Dimmers, Game-Show Reaction Cutaways, `dramaMomentKind` + `instantReplayWorthy`,
 *   zero-peeking ESPN Lower-Third Stat Cards (`<= 36` chars, zero ellipsis, zero word salad, anti-repeat),
 *   and live Momentum Metrics (ECG tension, Territory %, Gin Deadwood Meter).
 */

import type { GameId, MascotId, Suit, WorldId } from '../core/types';
import { getPersonalityProfile } from './personalities';
import {
  type ActionStatementSpec,
  type BroadcastStyleId,
  type HandOutcomeCeremonySpec,
  type HeroParticipationState,
  type RecommendedCameraBeat,
  type SilentReactionExpression,
  type SilentReactionTelemetry,
  type TelevisedBroadcastStyleId,
  type TvBroadcastDirectorSpec,
  type TvBroadcastStyleId,
  type TvCameraShotVariant,
  type TvChannelIdentity,
  type TvDramaMomentKind,
  type TvLowerThirdKind,
  type TvLowerThirdStatCard,
  type TvMatchupBumperSpec,
  type TvMomentumMetrics,
  type TvReactionCutawaySpec,
  type TvSplitVariant,
  type TvSpotlightSweatSpec,
} from './BroadcastTelemetryContract';

export const TELEVISED_STYLES_ORDER: readonly TelevisedBroadcastStyleId[] = [
  'championship_wsop',
  'grand_slam_invitational',
  'studio_showtime',
  'late_night_cinema',
];

export const TV_BROADCAST_STYLES_ORDER: readonly TvBroadcastStyleId[] = [
  'sports_network_live',
  'high_stakes_noir',
  'championship_split_duel',
  'tabletop_overhead_tactical',
  'game_show_primetime',
];

export const TV_SPLIT_VARIANTS_ORDER: readonly TvSplitVariant[] = [
  'slash_forward',
  'asymmetric_65_35',
  'slash_back',
  'even_50_50',
];

export const TV_CHANNEL_IDENTITIES: Readonly<Record<GameId, TvChannelIdentity>> = {
  poker_holdem: { code: 'WSOP', title: 'WORLD SERIES OF POKER', accent: 'gold' },
  blackjack: { code: 'V21', title: 'HIGH-LIMIT TWENTY-ONE', accent: 'emerald' },
  go_fish: { code: 'GFTV', title: 'GO FISH SHOWDOWN', accent: 'cobalt' },
  classic_war: { code: 'WBN', title: 'WAR ROOM LIVE', accent: 'crimson' },
  old_maid: { code: 'OMTV', title: 'OLD MAID PRESSURE', accent: 'crimson' },
  hearts: { code: 'HTV', title: 'HEARTS CHAMPIONSHIP', accent: 'crimson' },
  gin_rummy: { code: 'GRN', title: 'GIN MASTERS LIVE', accent: 'emerald' },
  crazy_eights: { code: 'C8TV', title: 'COUNTDOWN CLUB LIVE', accent: 'gold' },
};

const GAME_PREFERRED_STYLE_OFFSET: Readonly<Record<GameId, number>> = {
  poker_holdem: 0, // sports_network_live / championship_wsop
  blackjack: 1,    // high_stakes_noir / late_night_cinema
  classic_war: 2,  // championship_split_duel / studio_showtime
  hearts: 3,       // tabletop_overhead_tactical / grand_slam_invitational
  go_fish: 4,      // game_show_primetime / studio_showtime
  old_maid: 1,     // high_stakes_noir / late_night_cinema
  gin_rummy: 3,    // tabletop_overhead_tactical / grand_slam_invitational
  crazy_eights: 4, // game_show_primetime / studio_showtime
};

export const TV_LOWER_THIRD_MAX_CHARS = 34;
export const TV_MATCHUP_LINE_MAX_CHARS = 44;

const GAME_PREFERRED_TELEVISED_OFFSET: Readonly<Record<GameId, number>> = {
  poker_holdem: 0, // championship_wsop
  blackjack: 3,    // late_night_cinema (High-Limit Vegas Lounge — never Poker WSOP on Hand 1!)
  hearts: 1,       // grand_slam_invitational
  gin_rummy: 1,    // grand_slam_invitational
  go_fish: 2,      // studio_showtime
  crazy_eights: 2, // studio_showtime
  classic_war: 2,  // studio_showtime
  old_maid: 2,     // studio_showtime (shifts to late_night_cinema in velvet_club / pullman_express!)
};

const VENUE_TOURNAMENT_NAMES: Readonly<Record<string, { eventTitle: string; subtitle: string }>> = {
  aquarium_slate: { eventTitle: 'AQUARIUM INVITATIONAL', subtitle: 'AQUARIUM GALLERY' },
  park_bench: { eventTitle: 'PARK BENCH CLASSIC', subtitle: 'RIVERSIDE OVERLOOK' },
  pullman_express: { eventTitle: 'PULLMAN GRAND SLAM', subtitle: 'ORIENT EXPRESS CAR' },
  velvet_club: { eventTitle: 'VELVET CHAMPIONSHIP', subtitle: 'HIGH-LIMIT LOUNGE' },
  kitchen_morning: { eventTitle: 'SUNLIT KITCHEN OPEN', subtitle: 'MORNING TABLE' },
  conservatory_hearth: { eventTitle: 'CONSERVATORY OPEN', subtitle: 'GLASSHOUSE HEARTH' },
};

const POKER_ARCHETYPE_LABELS: Readonly<Record<MascotId, string>> = {
  mochi: 'BIG-STACK BULLY',
  barnaby: 'CALLING STATION',
  vesper: 'TRAPPING SHARK',
  pip: 'ROYALTY HOARDER',
  aldous: 'IRON ROCK',
  bramwell: 'POT-ODDS PRO',
  rocco: 'CHAOS MANIAC',
  clover: 'ZERO POKER FACE',
  peacock: 'FLASHY BLUFFER',
  chameleon: 'ADAPTIVE SHARK',
};

const CLASSIC_ARCHETYPE_LABELS: Readonly<Record<MascotId, string>> = {
  mochi: 'STUBBORN VET',
  barnaby: 'RECKLESS GAMBLER',
  vesper: 'COOL STRATEGIST',
  pip: 'ROYAL HOARDER',
  aldous: 'PATIENT DEFENDER',
  bramwell: 'IRON MEMORY',
  rocco: 'CHAOS TRICKSTER',
  clover: 'OPEN BOOK',
  peacock: 'BOLD SHOWBOAT',
  chameleon: 'SHIFTY READ',
};

function clampTvText(raw: string, maxChars: number): string {
  const clean = raw
    .replace(/\u2026|\.{2,}/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (clean.length <= maxChars) return clean;
  const words = clean.split(' ');
  let acc = '';
  for (const w of words) {
    const next = acc ? `${acc} ${w}` : w;
    if (next.length > maxChars) break;
    acc = next;
  }
  return (acc.length >= 6 ? acc : clean.slice(0, maxChars)).replace(/[\s·\-:]+$/, '').trim();
}

function shortUpperName(name: string, maxLen = 9): string {
  const first = (name || 'RIVAL').trim().split(/\s+/)[0] ?? 'RIVAL';
  return first.slice(0, maxLen).toUpperCase();
}

/** Subject-verb conjugation helper guaranteeing TV copy NEVER emits "YOU LEADS" / "YOU TAKES" / "YOU HAS"! */
function tvSubjectVerb(
  rawName: string,
  secondPersonVerb: string,
  thirdPersonVerb: string,
  maxNameLen = 9,
): string {
  const upper = shortUpperName(rawName, maxNameLen);
  return `${upper} ${upper === 'YOU' ? secondPersonVerb : thirdPersonVerb}`;
}

export interface TvBroadcastDirectorInput {
  seq: number;
  gameId: GameId;
  worldId?: WorldId | string;
  stakesLabel?: string;
  handNumber: number;
  turnNumber: number;
  /** True on the opening beat of a freshly dealt hand (fires Hand-1 / Match-Point Tale-of-the-Tape Bumper across ALL 8 games!). */
  isOpeningTurnOfHand?: boolean;
  isHumanTurn: boolean;
  isHandOver: boolean;
  /** Stage 5 #7: Unified Hero participation state (`active` suppresses mid-hand `triptych_3pane`; `spectating_*` or `isHandOver` allows full 3-pane!). */
  heroParticipationState?: HeroParticipationState;
  isMatchPoint?: boolean;
  isTankSpot: boolean;
  peakHeartRateBpm: number;
  tableHeat01: number;
  recommendedCameraBeat?: RecommendedCameraBeat | null;
  actionStatement?: ActionStatementSpec | null;
  silentReactions: readonly SilentReactionTelemetry[];
  handOutcome?: HandOutcomeCeremonySpec | null;
  rivals: ReadonlyArray<{
    playerId: string;
    name: string;
    mascotId?: MascotId;
    seatDeparted?: boolean;
    isFolded?: boolean;
    handCount: number;
    score?: number;
    stackChips?: number;
  }>;
  /** Optional user preference from `saveStore.ts` (`'auto'` rotates all 4 televised packages across hands). */
  preferredBroadcastStyle?: BroadcastStyleId;
  /** Session continuity memory (prevents consecutive-hand style or stat-card repetition). */
  previousHandStyle?: TvBroadcastStyleId | null;
  previousTelevisedStyle?: TelevisedBroadcastStyleId | null;
  previousSplitVariant?: TvSplitVariant | null;
  recentStatCardKinds?: readonly TvLowerThirdKind[];
  /** Last 3 exact stat-card slot keys (e.g. 'gf_ocean', 'pk_chipleader') preventing back-to-back repeats! */
  recentStatCardSlots?: readonly string[];
  heroStreakCount: number;
  rivalHotStreak?: { seatId: string; name: string; count: number } | null;
  leadChangedThisTurn?: boolean;
  leaderName?: string;
  heroWinsInSession?: number;
  rivalWinsInSession?: number;
  /** True when Hero clawed back from a deficit (War <22->26+, trailed session score -> rallied, short-stack double-up). */
  comebackAlert?: { label: string } | null;
  /** Active public seat-to-seat rivalry feud (>= 2 public hits/steals/showdowns in session). */
  rivalryFeud?: { seatId: string; name: string; hits: number } | null;
  /** C3 Living Club Career context (persistent All-Time Rival H2H & 6-Stop Tour progress). */
  careerContext?: {
    tourStopIndex: number;
    tourStopName: string;
    clubBankroll: number;
    h2hRivalName?: string;
    h2hWins?: number;
    h2hLosses?: number;
    h2hNetChips?: number;
  };
  /** Strictly public game-specific state for honest zero-peeking TV graphics! */
  pokerContext?: {
    street: 'preflop' | 'flop' | 'turn' | 'river' | 'showdown';
    isAllInRunout: boolean;
    potChips: number;
    potOddsRatioLabel?: string;
    outsCount?: number;
    heroChipSharePct?: number;
    contendingSeatIds: string[];
    justDealtStreet?: boolean;
    /** Strictly public community-board texture callout (e.g. 'MONOTONE FLUSH BOARD!', 'PAIRED BOARD · BOAT LIVE!'). */
    boardTextureTag?: string;
    chipLeaderName?: string;
    chipLeaderStack?: number;
  };
  blackjackContext?: {
    dealerName?: string;
    dealerMascotId?: MascotId;
    isDealerPeek: boolean;
    isDealerReveal: boolean;
    dealerUpcardIsTenOrAce: boolean;
    dealerUpcardIsAce?: boolean;
    dealerUpcardLabel?: string;
    dealerBustPct?: number;
    heroTotal: number;
    heroIsSoft: boolean;
    heroHandsCount: number;
    isNaturalBlackjack?: boolean;
    shoeRemaining?: number;
    shoeTotal?: number;
    activeBetChips?: number;
    liveSeatsCount?: number;
  };
  warContext?: {
    warDepth: number;
    humanCards: number;
    rivalCards: number;
    isRoyalClash: boolean;
    roundNumber?: number;
    warsFought?: number;
  };
  goFishContext?: {
    oceanCount: number;
    isHookArmed: boolean;
    isDualMonitorMode: boolean;
    heroBooks: number;
    totalBooks: number;
    recentBooksInLast4Turns?: number;
    pendingAskerSeatId?: string | null;
    /** Strictly public last ask memory fact (e.g. 'GUS ASKED FOR 7s'). */
    publicMemoryHint?: string;
    isClubRules?: boolean;
    heroCards?: number;
    heroThreeOfKindRankLabel?: string;
    lowestRivalName?: string;
    lowestRivalCards?: number;
    leaderLabel?: string;
  };
  oldMaidContext?: {
    totalCardsRemaining: number;
    isFinalTwo: boolean;
    hasActiveTell: boolean;
    donorBluffIndexPct?: number;
    donorSeatId?: string | null;
    pairsCleared?: number;
    livePlayersCount?: number;
  };
  heartsContext?: {
    heartsBroken: boolean;
    queenSpadesLive: boolean;
    spadesRemainingUnseen: number;
    moonThreatSeatId?: string | null;
    moonThreatName?: string | null;
    trickNumber: number;
    passDirection?: string;
    isPassingPhase?: boolean;
    lowestScoreName?: string;
    lowestScorePts?: number;
  };
  ginContext?: {
    stockCount: number;
    heroDeadwoodPts: number;
    knockLimit: number;
    justKnockedOrUndercut?: boolean;
    topDiscardLabel?: string;
    heroScore?: number;
    rivalScore?: number;
    targetScore?: number;
  };
  crazyEightsContext?: {
    activeSuit: Suit;
    pendingDrawCount: number;
    oneCardThreatSeatId?: string | null;
    oneCardThreatName?: string | null;
    justWildSwung?: boolean;
    stockCount?: number;
    lowestRivalName?: string;
    lowestRivalCards?: number;
    isClubMode?: boolean;
  };
}

export function selectRotatingTelevisedStyle(input: {
  gameId: GameId;
  worldId?: WorldId | string;
  handNumber: number;
  preferredBroadcastStyle?: BroadcastStyleId;
  previousTelevisedStyle?: TelevisedBroadcastStyleId | null;
  isAllInOrFinalTwo: boolean;
  isTankSpot: boolean;
  isHotStreakOrComeback: boolean;
}): TelevisedBroadcastStyleId {
  if (input.preferredBroadcastStyle && input.preferredBroadcastStyle !== 'auto') {
    return input.preferredBroadcastStyle;
  }
  if (input.gameId === 'blackjack') {
    const bjPool: readonly TelevisedBroadcastStyleId[] = [
      'late_night_cinema',
      'grand_slam_invitational',
      'studio_showtime',
    ];
    const bjIdx = Math.max(0, input.handNumber - 1) % bjPool.length;
    let bjStyle = bjPool[bjIdx];
    if (input.previousTelevisedStyle && bjStyle === input.previousTelevisedStyle) {
      bjStyle = bjPool[(bjIdx + 1) % bjPool.length];
    }
    if (input.isAllInOrFinalTwo) {
      return input.handNumber % 2 === 0 ? 'grand_slam_invitational' : 'late_night_cinema';
    }
    if (input.isTankSpot) return 'late_night_cinema';
    if (input.isHotStreakOrComeback) return 'studio_showtime';
    return bjStyle;
  }
  // [Live C4 Sideways Catch — Broadcast `7e20b448`]: Reserve automatic Noir override strictly for Velvet Club
  // (& Blackjack above) so default starting venue `pullman_express` preserves each game's rich signature TV style
  // (warm antique-brass `championship_wsop` on Hold'em, ruby/gold `studio_showtime` on War/Go Fish/Crazy 8s/Old Maid,
  // emerald/gold `grand_slam_invitational` on Hearts/Gin)!
  const isNoirVenue = input.worldId === 'velvet_club';
  const offset =
    isNoirVenue && input.gameId !== 'hearts' && input.gameId !== 'gin_rummy'
      ? 3 // late_night_cinema
      : GAME_PREFERRED_TELEVISED_OFFSET[input.gameId] ?? 0;
  const baseIdx = (offset + Math.max(0, input.handNumber - 1)) % TELEVISED_STYLES_ORDER.length;
  let style = TELEVISED_STYLES_ORDER[baseIdx];
  if (input.previousTelevisedStyle && style === input.previousTelevisedStyle) {
    style = TELEVISED_STYLES_ORDER[(baseIdx + 1) % TELEVISED_STYLES_ORDER.length];
  }
  if (input.isAllInOrFinalTwo) {
    return input.handNumber % 2 === 0 ? 'late_night_cinema' : 'championship_wsop';
  }
  if (input.isTankSpot) return 'late_night_cinema';
  if (input.isHotStreakOrComeback) return 'studio_showtime';
  return style;
}

/**
 * Selects a non-repetitive TV Broadcast Style Package:
 * - Rotates cleanly across `handNumber` (guaranteed != `previousHandStyle` when `handNumber > 1`!).
 * - Dynamic mid-hand overrides let high-drama peaks shift briefly into `championship_split_duel` or `high_stakes_noir`.
 */
export function selectRotatingTvBroadcastStyle(input: {
  gameId: GameId;
  handNumber: number;
  previousHandStyle?: TvBroadcastStyleId | null;
  isAllInOrFinalTwo: boolean;
  isSplitClash: boolean;
  isHotStreakOrComeback: boolean;
  isTankSpot: boolean;
}): TvBroadcastStyleId {
  const offset = GAME_PREFERRED_STYLE_OFFSET[input.gameId] ?? 0;
  const baseIdx = (offset + Math.max(0, input.handNumber - 1)) % TV_BROADCAST_STYLES_ORDER.length;
  let style = TV_BROADCAST_STYLES_ORDER[baseIdx];
  if (input.previousHandStyle && style === input.previousHandStyle) {
    style = TV_BROADCAST_STYLES_ORDER[(baseIdx + 1) % TV_BROADCAST_STYLES_ORDER.length];
  }

  if (input.isAllInOrFinalTwo) {
    return input.handNumber % 2 === 0 ? 'high_stakes_noir' : 'championship_split_duel';
  }
  if (input.isSplitClash) {
    return 'championship_split_duel';
  }
  if (input.isTankSpot) {
    return 'high_stakes_noir';
  }
  if (input.isHotStreakOrComeback) {
    return 'game_show_primetime';
  }
  return style;
}

export function selectNextSplitVariant(
  seq: number,
  gameId: GameId,
  previousSplitVariant?: TvSplitVariant | null,
  preferAsymmetric = false,
): TvSplitVariant {
  if (preferAsymmetric && previousSplitVariant !== 'asymmetric_65_35') {
    return 'asymmetric_65_35';
  }
  const gameSalt = GAME_PREFERRED_STYLE_OFFSET[gameId] ?? 0;
  const idx = Math.abs(seq + gameSalt) % TV_SPLIT_VARIANTS_ORDER.length;
  const cand = TV_SPLIT_VARIANTS_ORDER[idx];
  if (previousSplitVariant && cand === previousSplitVariant) {
    return TV_SPLIT_VARIANTS_ORDER[(idx + 1) % TV_SPLIT_VARIANTS_ORDER.length];
  }
  return cand;
}

export function buildMatchupTaleOfTheTapeBumper(
  input: TvBroadcastDirectorInput,
  televisedStyle: TelevisedBroadcastStyleId,
): TvMatchupBumperSpec {
  const venueInfo = VENUE_TOURNAMENT_NAMES[input.worldId ?? 'aquarium_slate'] ?? {
    eventTitle: TV_CHANNEL_IDENTITIES[input.gameId].title,
    subtitle: 'CENTER TABLE',
  };
  const liveRivals = input.rivals.filter((r) => !r.seatDeparted);
  // In Casino Blackjack, the player competes exclusively against the House Dealer —
  // never headline fellow West/East tablemates ("GUS vs CLEO" / "GUS LEADS 1–0") as Hero's rival!
  const isBlackjack = input.gameId === 'blackjack';
  const dealerSeat = isBlackjack
    ? liveRivals.find((r) => r.playerId === 'dealer')
    : undefined;
  const bjDealerName = isBlackjack
    ? input.blackjackContext?.dealerName ?? dealerSeat?.name ?? undefined
    : undefined;
  const r0 = isBlackjack ? dealerSeat : liveRivals[0];
  const r1 = isBlackjack ? undefined : liveRivals[1];

  const archTable =
    input.gameId === 'poker_holdem' ? POKER_ARCHETYPE_LABELS : CLASSIC_ARCHETYPE_LABELS;
  const archLabel = (mascotId: MascotId | undefined): string => {
    if (!mascotId) return 'CARD SHARK';
    return (
      archTable[mascotId] ??
      (getPersonalityProfile(mascotId)?.archetypeLabel.split(' ').slice(-2).join(' ').toUpperCase() ||
        'CARD SHARK')
    );
  };

  let matchupLine: string;
  const hw = input.heroWinsInSession ?? 0;
  const rw = input.rivalWinsInSession ?? 0;
  const rematchOpponentLabel = isBlackjack
    ? bjDealerName
      ? `DEALER ${shortUpperName(bjDealerName)}`
      : 'DEALER'
    : r0
      ? shortUpperName(r0.name)
      : 'RIVAL';
  if (input.handNumber >= 2 && (isBlackjack || r0) && (hw > 0 || rw > 0)) {
    if (hw === rw) {
      matchupLine = clampTvText(`RUBBER MATCH · TIED ${hw}–${rw} vs ${rematchOpponentLabel}`, TV_MATCHUP_LINE_MAX_CHARS);
    } else if (hw > rw) {
      matchupLine = clampTvText(`SERIES LEAD · YOU UP ${hw}–${rw} OVER ${rematchOpponentLabel}`, TV_MATCHUP_LINE_MAX_CHARS);
    } else {
      matchupLine = clampTvText(`REVENGE SPOT · ${rematchOpponentLabel} LEADS ${rw}–${hw}`, TV_MATCHUP_LINE_MAX_CHARS);
    }
  } else if (isBlackjack) {
    matchupLine = clampTvText(
      bjDealerName ? `YOU vs DEALER ${shortUpperName(bjDealerName)}` : 'YOU vs HOUSE DEALER',
      TV_MATCHUP_LINE_MAX_CHARS,
    );
  } else if (liveRivals.length >= 4 && r0) {
    matchupLine = clampTvText(
      `YOU vs ${liveRivals.length}-RIVAL TABLE · ${shortUpperName(r0.name)}`,
      TV_MATCHUP_LINE_MAX_CHARS,
    );
  } else if (liveRivals.length === 3 && r0 && r1) {
    const r2 = liveRivals[2];
    matchupLine = clampTvText(
      `YOU vs ${shortUpperName(r0.name)}, ${shortUpperName(r1.name)} & ${shortUpperName(r2.name)}`,
      TV_MATCHUP_LINE_MAX_CHARS,
    );
  } else if (r0 && r1) {
    matchupLine = clampTvText(
      `YOU vs ${shortUpperName(r0.name)} & ${shortUpperName(r1.name)}`,
      TV_MATCHUP_LINE_MAX_CHARS,
    );
  } else if (r0) {
    matchupLine = clampTvText(
      `YOU vs ${shortUpperName(r0.name)} (${archLabel(r0.mascotId)})`,
      TV_MATCHUP_LINE_MAX_CHARS,
    );
  } else {
    matchupLine = clampTvText(`${TV_CHANNEL_IDENTITIES[input.gameId].title} · LIVE`, TV_MATCHUP_LINE_MAX_CHARS);
  }

  const featuredRivalArchetype = isBlackjack
    ? clampTvText(bjDealerName ? `DEALER ${shortUpperName(bjDealerName)} · HOUSE` : 'HOUSE DEALER · 3:2', 36)
    : r0
      ? clampTvText(`${shortUpperName(r0.name)} · ${archLabel(r0.mascotId)}`, 36)
      : TV_CHANNEL_IDENTITIES[input.gameId].code;

  const defaultStakes: Readonly<Record<GameId, string>> = {
    poker_holdem: 'NO-LIMIT HOLD’EM',
    blackjack: 'CASINO 21 · 3:2',
    go_fish: 'GO FISH SHOWDOWN',
    classic_war: 'WAR ROOM · 26v26',
    old_maid: '51-CARD TELL HUNTER',
    hearts: 'HEARTS · TO 100',
    gin_rummy: 'GIN · KNOCK ≤ 10',
    crazy_eights: 'COUNTDOWN CLUB',
  };

  const cc = input.careerContext;
  const h2hTotal = (cc?.h2hWins ?? 0) + (cc?.h2hLosses ?? 0);
  const careerStakesFallback =
    !input.stakesLabel && cc && h2hTotal >= 2 && cc.h2hRivalName
      ? `ALL-TIME ${cc.h2hWins ?? 0}–${cc.h2hLosses ?? 0} vs ${shortUpperName(cc.h2hRivalName, 7)}`
      : !input.stakesLabel && cc && cc.tourStopIndex >= 1
        ? `STOP ${cc.tourStopIndex + 1} · ${cc.tourStopName.toUpperCase()}`
        : undefined;

  const isOpening = input.isOpeningTurnOfHand ?? input.turnNumber <= 1;
  return {
    networkTitle: venueInfo.eventTitle,
    venueSubtitle: clampTvText(`${venueInfo.subtitle} · HAND ${Math.max(1, input.handNumber)}`, 36),
    matchupLine,
    featuredRivalArchetype,
    stakesBadge: clampTvText(input.stakesLabel ?? careerStakesFallback ?? defaultStakes[input.gameId], 28),
    televisedStyle,
    showOnMatchOpen:
      isOpening &&
      !input.isHandOver &&
      (input.handNumber <= 1 || Boolean(input.isMatchPoint) || Boolean(input.rivalryFeud)),
  };
}

function buildSpotlightSweat(input: TvBroadcastDirectorInput): TvSpotlightSweatSpec | null {
  if (input.pokerContext?.isAllInRunout) {
    return {
      active: true,
      reason: 'poker_all_in',
      intensity01: 0.94,
      focusSeatId: input.recommendedCameraBeat?.actorSeatId ?? null,
    };
  }
  if (input.pokerContext?.street === 'river' && (input.isTankSpot || input.tableHeat01 >= 0.6)) {
    return {
      active: true,
      reason: 'poker_river',
      intensity01: 0.82,
      focusSeatId: input.recommendedCameraBeat?.actorSeatId ?? null,
    };
  }
  if (
    input.pokerContext &&
    (input.pokerContext.street === 'turn' || input.pokerContext.street === 'flop') &&
    input.tableHeat01 >= 0.65
  ) {
    return {
      active: true,
      reason: 'poker_big_pot',
      intensity01: 0.72,
      focusSeatId: input.recommendedCameraBeat?.actorSeatId ?? null,
    };
  }
  if (input.blackjackContext) {
    const bj = input.blackjackContext;
    if (bj.isDealerPeek) {
      return { active: true, reason: 'bj_dealer_peek', intensity01: 0.88, focusSeatId: 'dealer' };
    }
    if (bj.heroHandsCount >= 2 && !input.isHandOver) {
      return {
        active: true,
        reason: 'bj_split_sweat',
        intensity01: 0.78,
        focusSeatId: 'dealer',
      };
    }
    if (
      bj.dealerUpcardIsTenOrAce &&
      ((!bj.heroIsSoft && bj.heroTotal >= 15 && bj.heroTotal <= 16) || bj.heroTotal === 20)
    ) {
      return {
        active: true,
        reason: bj.heroTotal === 20 ? 'bj_20_vs_ten' : 'bj_stiff_vs_ten',
        intensity01: 0.78,
        focusSeatId: 'dealer',
      };
    }
  }
  if (
    input.warContext &&
    (input.warContext.warDepth >= 1 ||
      input.warContext.isRoyalClash ||
      input.warContext.humanCards <= 8 ||
      input.warContext.rivalCards <= 8)
  ) {
    return {
      active: true,
      reason:
        input.warContext.warDepth >= 2
          ? 'war_double_tie'
          : input.warContext.warDepth === 1
            ? 'war_tie'
            : input.warContext.isRoyalClash
              ? 'war_royal_clash'
              : 'war_last_stand',
      intensity01:
        input.warContext.warDepth >= 2
          ? 0.96
          : input.warContext.warDepth === 1
            ? 0.86
            : input.warContext.isRoyalClash
              ? 0.78
              : 0.82,
      focusSeatId: input.rivals[0]?.playerId ?? null,
    };
  }
  if (input.oldMaidContext && (input.oldMaidContext.isFinalTwo || input.oldMaidContext.hasActiveTell)) {
    return {
      active: true,
      reason: input.oldMaidContext.isFinalTwo ? 'old_maid_final' : 'old_maid_tell',
      intensity01: input.oldMaidContext.isFinalTwo ? 0.95 : 0.78,
      focusSeatId: input.oldMaidContext.donorSeatId ?? input.recommendedCameraBeat?.actorSeatId ?? null,
    };
  }
  if (input.heartsContext) {
    if (input.actionStatement?.headline.includes('Q♠') || input.heartsContext.moonThreatSeatId) {
      return {
        active: true,
        reason: input.heartsContext.moonThreatSeatId ? 'hearts_moon_threat' : 'hearts_queen_drop',
        intensity01: 0.90,
        focusSeatId:
          input.heartsContext.moonThreatSeatId ?? input.recommendedCameraBeat?.actorSeatId ?? null,
      };
    }
  }
  if (input.ginContext && (input.ginContext.stockCount <= 8 || input.ginContext.heroDeadwoodPts <= input.ginContext.knockLimit)) {
    return {
      active: true,
      reason: 'gin_knock_zone',
      intensity01: input.ginContext.stockCount <= 4 ? 0.88 : 0.74,
      focusSeatId: input.rivals[0]?.playerId ?? null,
    };
  }
  if (
    input.goFishContext &&
    (input.goFishContext.isHookArmed ||
      (input.actionStatement?.outcomeKind === 'win' && /book|trio|gives/i.test(input.actionStatement.headline)))
  ) {
    return {
      active: true,
      reason: input.goFishContext.isHookArmed ? 'go_fish_hook' : 'go_fish_steal_book',
      intensity01: input.goFishContext.isHookArmed ? 0.86 : 0.72,
      focusSeatId: input.goFishContext.pendingAskerSeatId ?? input.recommendedCameraBeat?.actorSeatId ?? null,
    };
  }
  if (
    input.crazyEightsContext &&
    (input.crazyEightsContext.oneCardThreatSeatId || input.crazyEightsContext.pendingDrawCount >= 2)
  ) {
    return {
      active: true,
      reason: input.crazyEightsContext.oneCardThreatSeatId ? 'crazy_one_card' : 'crazy_draw_stack',
      intensity01: 0.84,
      focusSeatId: input.crazyEightsContext.oneCardThreatSeatId ?? input.recommendedCameraBeat?.actorSeatId ?? null,
    };
  }
  return null;
}

function expressionToCutawayVerb(expr: SilentReactionExpression): string {
  switch (expr) {
    case 'sweat':
      return 'SWEATING';
    case 'flinch':
      return 'RATTLED';
    case 'surprise':
      return 'STUNNED';
    case 'smug':
      return 'PLOTTING';
    case 'grin':
      return 'SMILING';
    case 'focus':
      return 'LOCKED IN';
    default:
      return 'WATCHING';
  }
}

function buildReactionCutaway(input: TvBroadcastDirectorInput): TvReactionCutawaySpec | null {
  const isBigSwing = Boolean(
    input.actionStatement &&
      (input.actionStatement.tone === 'crimson' ||
        input.actionStatement.tone === 'emerald' ||
        input.actionStatement.outcomeKind === 'special' ||
        input.isHandOver),
  );
  if (!isBigSwing) return null;

  const actorId = input.actionStatement?.actorSeatId ?? input.recommendedCameraBeat?.actorSeatId;
  const ranked = input.silentReactions
    .filter((sr) => sr.seatId !== actorId && sr.expression !== 'neutral')
    .sort((a, b) => {
      const score = (e: SilentReactionExpression) =>
        e === 'flinch' || e === 'surprise' ? 4 : e === 'sweat' ? 3 : e === 'smug' || e === 'grin' ? 2 : 1;
      return score(b.expression) - score(a.expression);
    });
  const chosen = ranked[0];
  if (!chosen) return null;
  const rival = input.rivals.find((r) => r.playerId === chosen.seatId && !r.seatDeparted);
  if (!rival) return null;

  const verb = expressionToCutawayVerb(chosen.expression);
  return {
    seatId: rival.playerId,
    mascotId: rival.mascotId ?? chosen.mascotId ?? null,
    name: rival.name,
    expression: chosen.expression,
    tag: clampTvText(`${shortUpperName(rival.name)} · ${verb}`, 24),
    durationMs: 1450,
  };
}

function buildTriptychSeatIds(input: TvBroadcastDirectorInput): [string, string, string] | null {
  // Blackjack showdowns are always Dealer vs Hero — never split into a 3-rival triptych!
  if (input.gameId === 'blackjack') return null;
  // Stage 5 #7: Never interrupt Hero's active mid-hand turn/play with a mid-hand 3-pane triptych —
  // reserve 3-Pane WebGL2 Triptych strictly for Spectating (folded/all-in/safe-out) & Showdown!
  if (input.heroParticipationState === 'active' && !input.isHandOver) return null;
  const liveRivals = input.rivals.filter((r) => !r.seatDeparted && !r.isFolded);
  if (liveRivals.length < 2) return null;

  const isMultiWayShowdown = Boolean(
    (input.isHandOver && liveRivals.length >= 2) ||
      (input.pokerContext?.isAllInRunout && input.pokerContext.contendingSeatIds.length >= 3) ||
      (input.pokerContext &&
        input.pokerContext.street === 'river' &&
        input.pokerContext.contendingSeatIds.length >= 3 &&
        input.pokerContext.potChips >= 100) ||
      (input.heartsContext &&
        (input.actionStatement?.headline.includes('Q♠') || Boolean(input.heartsContext.moonThreatSeatId))) ||
      (input.crazyEightsContext &&
        (Boolean(input.crazyEightsContext.oneCardThreatSeatId) ||
          input.crazyEightsContext.pendingDrawCount >= 4)) ||
      (input.oldMaidContext &&
        !input.isHumanTurn &&
        !input.oldMaidContext.isFinalTwo &&
        input.oldMaidContext.totalCardsRemaining <= 6) ||
      Boolean(input.goFishContext?.isHookArmed && !input.goFishContext.isDualMonitorMode),
  );
  if (!isMultiWayShowdown) return null;

  // Rank rivals by live dramatic involvement so Broadcast's 3-Pane WebGL2 Triptych ALWAYS frames
  // the two most dramatic rivals (Moon Shooter, Q♠ dropper, All-In aggressor, 1-card threat, Hook asker) flanking Hero!
  const priorityIds: string[] = [];
  const pushPriority = (seatId: string | null | undefined): void => {
    if (!seatId || seatId === 'human' || seatId === 'dealer') return;
    if (priorityIds.includes(seatId)) return;
    if (liveRivals.some((r) => r.playerId === seatId)) {
      priorityIds.push(seatId);
    }
  };
  pushPriority(input.heartsContext?.moonThreatSeatId);
  pushPriority(input.crazyEightsContext?.oneCardThreatSeatId);
  pushPriority(input.goFishContext?.pendingAskerSeatId);
  pushPriority(input.actionStatement?.actorSeatId);
  pushPriority(input.actionStatement?.targetSeatId);
  pushPriority(input.recommendedCameraBeat?.actorSeatId);
  pushPriority(input.recommendedCameraBeat?.reactionSeatId);
  if (input.pokerContext) {
    for (const cid of input.pokerContext.contendingSeatIds) {
      pushPriority(cid);
    }
  }
  for (const r of liveRivals) {
    pushPriority(r.playerId);
  }
  if (priorityIds.length < 2) return null;
  return [priorityIds[0], 'human', priorityIds[1]];
}

function resolveDramaMoment(input: TvBroadcastDirectorInput): {
  dramaMomentKind: TvDramaMomentKind | null;
  instantReplayWorthy: boolean;
} {
  const hl = input.actionStatement?.headline ?? '';
  // Gate Natural Blackjack INSTANT REPLAY strictly on `input.isHandOver` so 4P Blackjack
  // NEVER flashes `• INSTANT REPLAY` mid-turn while tablemates & Dealer are still acting!
  const isReplayWorthy = Boolean(
    (input.warContext && input.warContext.warDepth >= 2) ||
      input.pokerContext?.isAllInRunout ||
      input.oldMaidContext?.isFinalTwo ||
      (input.isHandOver && input.blackjackContext?.isNaturalBlackjack) ||
      input.ginContext?.justKnockedOrUndercut ||
      /SHOT THE MOON|Q♠|UNDERCUT|BIG GIN|DOUBLE WAR|TRIPLE WAR|HOOK ×2 WON|ALL-IN/i.test(hl) ||
      (input.isHandOver && /BLACKJACK!/i.test(hl)),
  );
  if (input.isMatchPoint) {
    return { dramaMomentKind: 'match_point', instantReplayWorthy: isReplayWorthy };
  }
  if (
    /UNDERCUT|TRAP|Q♠|HOOK ×2 WON|SHOT THE MOON|J♦ -10|DRAW \+[468]/i.test(hl) ||
    Boolean(input.crazyEightsContext && input.crazyEightsContext.pendingDrawCount >= 4)
  ) {
    return { dramaMomentKind: 'trap_sprung', instantReplayWorthy: true };
  }
  if (input.leadChangedThisTurn) {
    return { dramaMomentKind: 'comeback_surge', instantReplayWorthy: isReplayWorthy };
  }
  if (input.heroStreakCount >= 3 || (input.rivalHotStreak && input.rivalHotStreak.count >= 3)) {
    return { dramaMomentKind: 'heater_streak', instantReplayWorthy: isReplayWorthy };
  }
  if (isReplayWorthy) {
    return { dramaMomentKind: 'instant_replay_worthy', instantReplayWorthy: true };
  }
  if (input.isHandOver && input.handOutcome?.heroOutcome === 'win' && input.tableHeat01 >= 0.75) {
    return { dramaMomentKind: 'upset_alert', instantReplayWorthy: true };
  }
  return { dramaMomentKind: null, instantReplayWorthy: false };
}

function buildLowerThirdStatCard(input: TvBroadcastDirectorInput): TvLowerThirdStatCard | null {
  const recent = new Set(input.recentStatCardKinds ?? []);
  const recentSlots = new Set(input.recentStatCardSlots ?? []);
  const candidates: TvLowerThirdStatCard[] = [];

  if (input.comebackAlert) {
    candidates.push({
      id: `lt-${input.seq}-comeback`,
      kind: 'comeback_alert',
      eyebrow: 'COMEBACK ALERT',
      headline: clampTvText(input.comebackAlert.label, 36),
      tone: 'emerald',
      subjectSeatId: 'human',
    });
  }

  if (input.rivalryFeud && input.rivalryFeud.hits >= 2) {
    candidates.push({
      id: `lt-${input.seq}-feud`,
      kind: 'rivalry_feud',
      eyebrow: 'RIVALRY FEUD',
      headline: clampTvText(
        `${shortUpperName(input.rivalryFeud.name)} HIT YOU ${input.rivalryFeud.hits}× THIS SESSION`,
        36,
      ),
      tone: 'crimson',
      subjectSeatId: input.rivalryFeud.seatId,
    });
  }

  if (input.leadChangedThisTurn && input.leaderName) {
    candidates.push({
      id: `lt-${input.seq}-lead`,
      kind: 'lead_change',
      eyebrow: 'LEAD CHANGE!',
      headline: clampTvText(`${tvSubjectVerb(input.leaderName, 'TAKE', 'TAKES')} THE TABLE LEAD`, 36),
      tone: 'gold',
    });
  }

  if (input.heroStreakCount >= 2) {
    candidates.push({
      id: `lt-${input.seq}-hstreak`,
      kind: 'hot_streak',
      eyebrow: 'HOT STREAK',
      headline: clampTvText(
        input.gameId === 'classic_war'
          ? `ON A ${input.heroStreakCount}-ROUND WAR HEATER`
          : `YOU WON ${input.heroStreakCount} STRAIGHT`,
        36,
      ),
      tone: 'emerald',
      subjectSeatId: 'human',
    });
  } else if (input.rivalHotStreak && input.rivalHotStreak.count >= 2) {
    candidates.push({
      id: `lt-${input.seq}-rstreak`,
      kind: 'hot_streak',
      eyebrow: 'HOT STREAK',
      headline: clampTvText(
        `${shortUpperName(input.rivalHotStreak.name)} ON ${input.rivalHotStreak.count}-WIN HEATER`,
        36,
      ),
      tone: 'crimson',
      subjectSeatId: input.rivalHotStreak.seatId,
    });
  }

  // Game-specific zero-peeking ESPN/WSOP sports-broadcast lower-thirds
  if (input.pokerContext) {
    const pc = input.pokerContext;
    if (pc.boardTextureTag && pc.street !== 'preflop') {
      candidates.push({
        id: `lt-${input.seq}-boardtex`,
        kind: 'tactical_read',
        eyebrow: `${pc.street.toUpperCase()} BOARD`,
        headline: clampTvText(pc.boardTextureTag, 36),
        tone: 'crimson',
      });
    }
    if (pc.potOddsRatioLabel) {
      const cleanRatio = pc.potOddsRatioLabel.replace(/\s*odds\b/gi, '').trim().toUpperCase();
      const outsTag = pc.outsCount && pc.outsCount > 0 ? ` · ${pc.outsCount} OUTS` : '';
      candidates.push({
        id: `lt-${input.seq}-potodds`,
        kind: 'tactical_read',
        eyebrow: 'POT ANALYTICS',
        headline: clampTvText(`POT ODDS ${cleanRatio}${outsTag}`, 36),
        tone: 'gold',
      });
    }
    if (pc.street === 'river' && pc.potChips >= 150) {
      candidates.push({
        id: `lt-${input.seq}-rivpot`,
        kind: 'pressure_spike',
        eyebrow: 'RIVER SHOWDOWN',
        headline: clampTvText(`$${pc.potChips.toLocaleString()} POT ON THE FELT`, 36),
        tone: 'crimson',
      });
    }
    const liveContenders = Array.isArray(pc.contendingSeatIds)
      ? pc.contendingSeatIds.length
      : Math.max(2, input.rivals.filter((r) => !r.isFolded && !r.seatDeparted).length + 1);
    if (pc.potChips >= 80 && pc.street !== 'preflop') {
      candidates.push({
        id: `lt-${input.seq}-bigpot`,
        kind: 'milestone_stat',
        eyebrow: `${pc.street.toUpperCase()} POT`,
        headline: clampTvText(`$${pc.potChips.toLocaleString()} POT · ${liveContenders} LIVE`, 36),
        tone: 'gold',
      });
    }
    if (pc.chipLeaderName && pc.chipLeaderStack && pc.chipLeaderStack > 0) {
      candidates.push({
        id: `lt-${input.seq}-chipleader`,
        kind: 'tale_of_the_tape',
        eyebrow: 'CHIP LEADER',
        headline: clampTvText(
          `${shortUpperName(pc.chipLeaderName)} · $${pc.chipLeaderStack.toLocaleString()}`,
          36,
        ),
        tone: 'gold',
      });
    }
    const expectedEqualShare = 100 / Math.max(2, liveContenders);
    if (
      pc.heroChipSharePct !== undefined &&
      (input.handNumber >= 2 ||
        pc.street !== 'preflop' ||
        Math.abs(pc.heroChipSharePct - expectedEqualShare) >= 6)
    ) {
      candidates.push({
        id: `lt-${input.seq}-chips`,
        kind: 'milestone_stat',
        eyebrow: 'TABLE SHARE',
        headline: clampTvText(`YOU HOLD ${Math.round(pc.heroChipSharePct)}% OF CHIPS`, 36),
        tone: pc.heroChipSharePct >= 50 ? 'emerald' : 'cobalt',
      });
    }
  } else if (input.blackjackContext) {
    const bj = input.blackjackContext;
    if (bj.isDealerReveal) {
      // [Live C3 Desktop Catch `s5c3_d1280_02`] Never display stale `HERO ON 11 · PRIME DOUBLE ZONE` or upcard
      // bust odds once Hero has finished acting and Dealer is actively flipping/drawing!
      candidates.push({
        id: `lt-${input.seq}-bjrev`,
        kind: 'tactical_read',
        eyebrow: 'DEALER RUNOUT',
        headline: clampTvText(
          `${(bj.dealerName ?? 'DEALER').toUpperCase()} DRAWING TO 17+`,
          36,
        ),
        tone: 'gold',
      });
    } else if (bj.dealerUpcardIsAce) {
      candidates.push({
        id: `lt-${input.seq}-bjace`,
        kind: 'tactical_read',
        eyebrow: 'HOUSE ODDS',
        headline: clampTvText('DEALER SHOWING ACE · 31% BJ ODDS', 36),
        tone: 'crimson',
      });
    } else if (bj.dealerUpcardIsTenOrAce) {
      candidates.push({
        id: `lt-${input.seq}-bjten`,
        kind: 'tactical_read',
        eyebrow: 'HOUSE ODDS',
        headline: clampTvText('DEALER SHOWS 10 · HIGH HOUSE EDGE', 36),
        tone: 'crimson',
      });
    } else if (bj.heroHandsCount >= 2) {
      candidates.push({
        id: `lt-${input.seq}-bjsplit`,
        kind: 'milestone_stat',
        eyebrow: 'SPLIT ACTION',
        headline: clampTvText(`PLAYING ${bj.heroHandsCount} LIVE SPLIT HANDS`, 36),
        tone: 'gold',
      });
    } else if (input.isHumanTurn && (bj.heroTotal === 11 || bj.heroTotal === 10)) {
      candidates.push({
        id: `lt-${input.seq}-bjdbl`,
        kind: 'tactical_read',
        eyebrow: 'VEGAS SPOT',
        headline: clampTvText(`HERO ON ${bj.heroTotal} · PRIME DOUBLE ZONE`, 36),
        tone: 'emerald',
      });
    } else if (bj.dealerBustPct !== undefined && bj.dealerUpcardLabel) {
      candidates.push({
        id: `lt-${input.seq}-bjbust`,
        kind: 'tactical_read',
        eyebrow: 'VEGAS ODDS',
        headline: clampTvText(
          `DEALER ${bj.dealerUpcardLabel} UP · ${Math.round(bj.dealerBustPct)}% BUST ODDS`,
          36,
        ),
        tone: bj.dealerBustPct >= 38 ? 'emerald' : 'gold',
      });
    } else if (bj.heroTotal > 0) {
      candidates.push({
        id: `lt-${input.seq}-bjbust`,
        kind: 'tactical_read',
        eyebrow: 'TABLE READ',
        headline: clampTvText('DEALER BUST CARD UP · EDGE TO TABLE', 36),
        tone: 'emerald',
      });
    }
    if (bj.shoeRemaining !== undefined && bj.shoeTotal && bj.shoeTotal > 0) {
      const pctFull = Math.round((bj.shoeRemaining / bj.shoeTotal) * 100);
      // Stage 5 #15: Suppress Hand-1 filler (`SHOE 312/312 · 100% LEFT`) — show shoe depth ONLY when meaningful (<= 65% left)!
      if (pctFull <= 65) {
        candidates.push({
          id: `lt-${input.seq}-bjshoe`,
          kind: 'milestone_stat',
          eyebrow: pctFull <= 30 ? 'CUT CARD NEAR' : 'SHOE DEPTH',
          headline: clampTvText(`SHOE ${bj.shoeRemaining}/${bj.shoeTotal} · ${pctFull}% LEFT`, 36),
          tone: pctFull <= 30 ? 'crimson' : 'cobalt',
        });
      }
    }
    if (bj.activeBetChips && bj.activeBetChips > 0 && (bj.heroTotal > 0 || Boolean(bj.dealerUpcardLabel))) {
      const seatsText = bj.liveSeatsCount && bj.liveSeatsCount > 1 ? `${bj.liveSeatsCount} SEATS · ` : '';
      candidates.push({
        id: `lt-${input.seq}-bjaction`,
        kind: 'tale_of_the_tape',
        eyebrow: 'TABLE ACTION',
        headline: clampTvText(`${seatsText}BET $${bj.activeBetChips.toLocaleString()}`, 36),
        tone: 'gold',
      });
    }
  } else if (input.warContext) {
    const wc = input.warContext;
    if (wc.humanCards <= 8 || wc.rivalCards <= 8) {
      const minCards = Math.min(wc.humanCards, wc.rivalCards);
      const warRivalShort = input.rivals[0]?.name ? shortUpperName(input.rivals[0].name) : 'RIVAL';
      candidates.push({
        id: `lt-${input.seq}-warlast`,
        kind: 'pressure_spike',
        eyebrow: 'LAST STAND',
        headline: clampTvText(
          wc.humanCards <= 8
            ? `YOU HAVE ${minCards} ${minCards === 1 ? 'CARD' : 'CARDS'} LEFT!`
            : `${warRivalShort} DOWN TO ${minCards} ${minCards === 1 ? 'CARD' : 'CARDS'}!`,
          36,
        ),
        tone: 'crimson',
      });
    }
    const isOpeningWarTie26 =
      (wc.roundNumber ?? 1) <= 2 &&
      wc.humanCards === 26 &&
      wc.rivalCards === 26 &&
      wc.warDepth === 0;
    if (!isOpeningWarTie26) {
      candidates.push({
        id: `lt-${input.seq}-warterr`,
        kind: 'tale_of_the_tape',
        eyebrow: wc.warDepth >= 1 ? 'WAR ALERT' : 'WAR COUNT',
        headline: clampTvText(`CARDS · YOU ${wc.humanCards}–${wc.rivalCards}`, 36),
        tone: wc.warDepth >= 1 ? 'crimson' : wc.humanCards >= wc.rivalCards ? 'emerald' : 'gold',
      });
    }
    const totalWarCards = Math.max(1, wc.humanCards + wc.rivalCards);
    const heroPct = Math.round((wc.humanCards / totalWarCards) * 100);
    // Stage 5 #15 (Lead C1 catch): Never show 'YOU CONTROL 50% OF DECK' on Turn 0/1 at 26–26!
    if ((wc.roundNumber ?? 1) >= 3 || heroPct !== 50) {
      candidates.push({
        id: `lt-${input.seq}-warpct`,
        kind: 'milestone_stat',
        eyebrow: 'TERRITORY',
        headline: clampTvText(`YOU CONTROL ${heroPct}% OF DECK`, 36),
        tone: heroPct >= 50 ? 'emerald' : 'crimson',
      });
    }
    if ((wc.warsFought ?? 0) >= 1 || (wc.roundNumber ?? 1) >= 4) {
      candidates.push({
        id: `lt-${input.seq}-warlog`,
        kind: 'tactical_read',
        eyebrow: 'WAR LOG',
        headline: clampTvText(
          `ROUND ${wc.roundNumber} · ${wc.warsFought ?? 0} ${(wc.warsFought ?? 0) === 1 ? 'WAR' : 'WARS'} FOUGHT`,
          36,
        ),
        tone: 'gold',
      });
    }
  } else if (input.goFishContext) {
    const gf = input.goFishContext;
    if (gf.recentBooksInLast4Turns && gf.recentBooksInLast4Turns >= 2) {
      candidates.push({
        id: `lt-${input.seq}-gfbooks`,
        kind: 'milestone_stat',
        eyebrow: 'SCORING SURGE',
        headline: clampTvText(`${gf.recentBooksInLast4Turns} SETS IN 4 TURNS`, 36),
        tone: 'emerald',
      });
    }
    if (gf.publicMemoryHint) {
      candidates.push({
        id: `lt-${input.seq}-gfmem`,
        kind: 'tactical_read',
        eyebrow: 'PUBLIC READ',
        headline: clampTvText(gf.publicMemoryHint, 36),
        tone: 'gold',
      });
    }
    if (input.turnNumber >= 2 || gf.totalBooks > 0 || gf.isHookArmed) {
      candidates.push({
        id: `lt-${input.seq}-gfstat`,
        kind: 'tactical_read',
        eyebrow: 'OCEAN REPORT',
        headline: clampTvText(
          gf.totalBooks > 0
            ? `OCEAN ${gf.oceanCount} · ${gf.totalBooks} ${gf.isClubRules ? 'SETS' : 'BOOKS'} LAID`
            : `OCEAN ${gf.oceanCount} · HUNTING FIRST ${gf.isClubRules ? 'SET' : 'BOOK'}`,
          36,
        ),
        tone: gf.isHookArmed ? 'crimson' : 'cobalt',
      });
    }
    if (
      gf.lowestRivalName &&
      gf.lowestRivalCards !== undefined &&
      (gf.lowestRivalCards <= 3 || input.turnNumber >= 2)
    ) {
      candidates.push({
        id: `lt-${input.seq}-gflow`,
        kind: 'milestone_stat',
        eyebrow: 'HAND WATCH',
        headline: clampTvText(
          `${shortUpperName(gf.lowestRivalName)} ${gf.lowestRivalCards <= 3 ? 'DOWN TO' : 'HOLDS'} ${gf.lowestRivalCards} ${gf.lowestRivalCards === 1 ? 'CARD' : 'CARDS'}`,
          36,
        ),
        tone: gf.lowestRivalCards <= 2 ? 'crimson' : 'gold',
      });
    }
    if (gf.leaderLabel) {
      candidates.push({
        id: `lt-${input.seq}-gflead`,
        kind: 'tale_of_the_tape',
        eyebrow: 'SCORE WATCH',
        headline: clampTvText(gf.leaderLabel, 36),
        tone: 'emerald',
      });
    }
    if (gf.heroThreeOfKindRankLabel && !gf.isClubRules) {
      candidates.push({
        id: `lt-${input.seq}-gf3of4`,
        kind: 'tactical_read',
        eyebrow: 'BOOK CHASE',
        headline: clampTvText(`3 OF 4 ${gf.heroThreeOfKindRankLabel} · 1 SHORT OF BOOK`, 36),
        tone: 'emerald',
      });
    }
    if (gf.heroCards !== undefined && input.turnNumber >= 2) {
      const rivalTotal = input.rivals
        .filter((r) => !r.seatDeparted)
        .reduce((sum, r) => sum + Math.max(0, r.handCount), 0);
      candidates.push({
        id: `lt-${input.seq}-gftable`,
        kind: 'tale_of_the_tape',
        eyebrow: 'TABLE COUNT',
        headline: clampTvText(`YOU ${gf.heroCards}c · RIVALS ${rivalTotal}c IN PLAY`, 36),
        tone: 'cobalt',
      });
    }
  } else if (input.oldMaidContext) {
    const om = input.oldMaidContext;
    if (om.donorBluffIndexPct !== undefined && om.donorBluffIndexPct >= 55) {
      candidates.push({
        id: `lt-${input.seq}-ombluff`,
        kind: 'pressure_spike',
        eyebrow: 'TELL TELEMETRY',
        headline: clampTvText(
          `BLUFF INDEX ${Math.round(om.donorBluffIndexPct)}% · ♥ ${Math.round(input.peakHeartRateBpm)} BPM`,
          36,
        ),
        tone: 'crimson',
      });
    }
    if (om.totalCardsRemaining <= 6 && om.totalCardsRemaining >= 2) {
      candidates.push({
        id: `lt-${input.seq}-omodds`,
        kind: 'pressure_spike',
        eyebrow: om.isFinalTwo ? '50/50 STANDOFF' : 'FINAL SQUEEZE',
        headline: clampTvText(
          om.isFinalTwo
            ? '50/50 DRAW · 1 OLD MAID LEFT'
            : `1 IN ${om.totalCardsRemaining} ODDS · DODGE THE MAID`,
          36,
        ),
        tone: 'crimson',
      });
    }
    if (om.isFinalTwo || om.totalCardsRemaining <= 16 || input.turnNumber >= 2) {
      candidates.push({
        id: `lt-${input.seq}-omrem`,
        kind: 'tactical_read',
        eyebrow: om.isFinalTwo ? 'FINAL STANDOFF' : 'DECK TRACKER',
        headline: clampTvText(`${om.totalCardsRemaining} CARDS LEFT · 1 OLD MAID LIVE`, 36),
        tone: om.totalCardsRemaining <= 6 ? 'crimson' : 'gold',
      });
    }
    if (om.pairsCleared !== undefined && om.pairsCleared > 0 && om.livePlayersCount !== undefined && input.turnNumber >= 1) {
      candidates.push({
        id: `lt-${input.seq}-ompairs`,
        kind: 'milestone_stat',
        eyebrow: 'TABLE STATUS',
        headline: clampTvText(`${om.pairsCleared} PAIRS OUT · ${om.livePlayersCount} LIVE`, 36),
        tone: 'cobalt',
      });
    }
  } else if (input.heartsContext) {
    const hc = input.heartsContext;
    if (hc.moonThreatName) {
      candidates.push({
        id: `lt-${input.seq}-hmoon`,
        kind: 'pressure_spike',
        eyebrow: 'MOON WATCH',
        headline: clampTvText(`${shortUpperName(hc.moonThreatName)} CHASING SHOOT THE MOON!`, 36),
        tone: 'crimson',
        subjectSeatId: hc.moonThreatSeatId ?? null,
      });
    }
    if (hc.queenSpadesLive && hc.trickNumber >= 7 && hc.spadesRemainingUnseen <= 5) {
      candidates.push({
        id: `lt-${input.seq}-hqzone`,
        kind: 'pressure_spike',
        eyebrow: 'DANGER ZONE',
        headline: clampTvText(
          hc.spadesRemainingUnseen === 1
            ? 'Q♠ IS THE LAST SPADE!'
            : `Q♠ IN LAST ${hc.spadesRemainingUnseen} SPADES!`,
          36,
        ),
        tone: 'crimson',
      });
    }
    if (!hc.isPassingPhase || hc.heartsBroken || hc.trickNumber > 1) {
      candidates.push({
        id: `lt-${input.seq}-hrts`,
        kind: 'tactical_read',
        eyebrow: hc.queenSpadesLive ? 'QUEEN WATCH' : 'TRICK TRACKER',
        headline: clampTvText(
          hc.queenSpadesLive
            ? `Q♠ LIVE · ${hc.spadesRemainingUnseen} ${hc.spadesRemainingUnseen === 1 ? 'SPADE' : 'SPADES'} LEFT`
            : `TRICK ${hc.trickNumber}/13 · Q♠ CLEARED`,
          36,
        ),
        tone: hc.queenSpadesLive ? 'crimson' : 'emerald',
      });
    }
    if (hc.heartsBroken) {
      candidates.push({
        id: `lt-${input.seq}-hbrk`,
        kind: 'milestone_stat',
        eyebrow: 'HEARTS BROKEN',
        headline: clampTvText(`HEARTS OPEN · TRICK ${hc.trickNumber}/13`, 36),
        tone: 'crimson',
      });
    }
    if (hc.isPassingPhase && hc.passDirection) {
      candidates.push({
        id: `lt-${input.seq}-hpass`,
        kind: 'tale_of_the_tape',
        eyebrow: 'PASS PHASE',
        headline: clampTvText(`PASSING 3 ${hc.passDirection.toUpperCase()}`, 36),
        tone: 'gold',
      });
    } else if (
      hc.lowestScoreName &&
      hc.lowestScorePts !== undefined &&
      (hc.lowestScorePts > 0 || input.handNumber >= 2)
    ) {
      candidates.push({
        id: `lt-${input.seq}-hlead`,
        kind: 'tale_of_the_tape',
        eyebrow: 'LOW LEADER',
        headline: clampTvText(
          `${tvSubjectVerb(hc.lowestScoreName, 'LEAD', 'LEADS')} · ${hc.lowestScorePts} PTS`,
          36,
        ),
        tone: 'emerald',
      });
    }
  } else if (input.ginContext) {
    const gc = input.ginContext;
    if (gc.stockCount <= 8 && gc.stockCount > 2) {
      const drawsLeft = gc.stockCount - 2;
      candidates.push({
        id: `lt-${input.seq}-ginwall`,
        kind: 'pressure_spike',
        eyebrow: 'WALL COUNTDOWN',
        headline: clampTvText(
          `${drawsLeft} ${drawsLeft === 1 ? 'DRAW' : 'DRAWS'} TO WALL · TRIM DW`,
          36,
        ),
        tone: 'crimson',
      });
    }
    if (gc.heroDeadwoodPts <= gc.knockLimit || gc.stockCount <= 22 || input.turnNumber >= 2) {
      candidates.push({
        id: `lt-${input.seq}-gin`,
        kind: 'tactical_read',
        eyebrow: gc.stockCount <= 6 ? 'WALL WARNING' : 'KNOCK WATCH',
        headline: clampTvText(
          gc.heroDeadwoodPts <= gc.knockLimit
            ? `KNOCK READY · ${gc.heroDeadwoodPts} DEADWOOD`
            : `STOCK ${gc.stockCount} · WALL AT 2 CARDS`,
          36,
        ),
        tone: gc.heroDeadwoodPts <= gc.knockLimit ? 'emerald' : gc.stockCount <= 6 ? 'crimson' : 'cobalt',
      });
    }
    if (gc.topDiscardLabel) {
      candidates.push({
        id: `lt-${input.seq}-gindisc`,
        kind: 'milestone_stat',
        eyebrow: 'UPCARD WATCH',
        headline: clampTvText(`TOP DISCARD ${gc.topDiscardLabel} · KNOCK ≤ ${gc.knockLimit}`, 36),
        tone: 'gold',
      });
    }
    if (
      gc.heroScore !== undefined &&
      gc.rivalScore !== undefined &&
      gc.targetScore &&
      (gc.heroScore > 0 || gc.rivalScore > 0 || input.handNumber >= 2)
    ) {
      candidates.push({
        id: `lt-${input.seq}-ginrace`,
        kind: 'tale_of_the_tape',
        eyebrow: `RACE TO ${gc.targetScore}`,
        headline: clampTvText(`SCORE · YOU ${gc.heroScore}–${gc.rivalScore}`, 36),
        tone: gc.heroScore >= gc.rivalScore ? 'emerald' : 'gold',
      });
    }
  } else if (input.crazyEightsContext) {
    const c8 = input.crazyEightsContext;
    const suitLabelMap: Readonly<Record<Suit, string>> = {
      spades: 'SPADES ♠',
      hearts: 'HEARTS ♥',
      diamonds: 'DIAMONDS ♦',
      clubs: 'CLUBS ♣',
    };
    if (c8.justWildSwung) {
      candidates.push({
        id: `lt-${input.seq}-c8wild`,
        kind: 'tactical_read',
        eyebrow: 'WILD 8 SWING',
        headline: clampTvText(`SUIT SHIFTED TO ${suitLabelMap[c8.activeSuit]}`, 36),
        tone: 'gold',
      });
    } else if (c8.oneCardThreatName) {
      candidates.push({
        id: `lt-${input.seq}-c8one`,
        kind: 'pressure_spike',
        eyebrow: 'LAST CARD ALERT',
        headline: clampTvText(`${tvSubjectVerb(c8.oneCardThreatName, 'HAVE', 'HAS')} 1 CARD LEFT!`, 36),
        tone: 'crimson',
        subjectSeatId: c8.oneCardThreatSeatId ?? null,
      });
    } else if (c8.pendingDrawCount >= 2) {
      candidates.push({
        id: `lt-${input.seq}-c8draw`,
        kind: 'pressure_spike',
        eyebrow: 'CHAIN PENALTY',
        headline: clampTvText(`DRAW +${c8.pendingDrawCount} STACKED ON TABLE!`, 36),
        tone: 'crimson',
      });
    } else if (input.turnNumber >= 2) {
      const lowestRival = Math.min(...input.rivals.filter((r) => !r.seatDeparted).map((r) => r.handCount));
      candidates.push({
        id: `lt-${input.seq}-c8suit`,
        kind: 'tactical_read',
        eyebrow: 'ACTIVE SUIT',
        headline: clampTvText(
          `${suitLabelMap[c8.activeSuit]} · LOWEST RIVAL ${Number.isFinite(lowestRival) ? lowestRival : 5}c`,
          36,
        ),
        tone: 'gold',
      });
    }
    if (c8.stockCount !== undefined && (input.turnNumber >= 2 || c8.stockCount <= 16)) {
      candidates.push({
        id: `lt-${input.seq}-c8stock`,
        kind: 'milestone_stat',
        eyebrow: 'DRAW PILE',
        headline: clampTvText(
          `STOCK ${c8.stockCount} · ${c8.isClubMode ? 'ACTION CLUB' : 'CLASSIC'}`,
          36,
        ),
        tone: 'cobalt',
      });
    }
    if (
      c8.lowestRivalName &&
      c8.lowestRivalCards !== undefined &&
      (input.turnNumber >= 2 || c8.lowestRivalCards <= 3)
    ) {
      candidates.push({
        id: `lt-${input.seq}-c8low`,
        kind: 'tale_of_the_tape',
        eyebrow: 'CARD RACE',
        headline: clampTvText(
          `${tvSubjectVerb(c8.lowestRivalName, 'LEAD', 'LEADS')} · ${c8.lowestRivalCards} ${c8.lowestRivalCards === 1 ? 'CARD' : 'CARDS'}`,
          36,
        ),
        tone: 'gold',
      });
    }
  }

  // C3 Living Club Career persistent Rival H2H lower-third (strictly non-filler: only when >= 2 Career hands played vs rival!)
  if (
    input.turnNumber >= 2 &&
    input.careerContext?.h2hRivalName &&
    (input.careerContext.h2hWins ?? 0) + (input.careerContext.h2hLosses ?? 0) >= 2
  ) {
    const w = input.careerContext.h2hWins ?? 0;
    const l = input.careerContext.h2hLosses ?? 0;
    const rName = shortUpperName(input.careerContext.h2hRivalName, 8);
    candidates.push({
      id: `lt-${input.seq}-careerh2h`,
      kind: 'tale_of_the_tape',
      eyebrow: 'CAREER H2H',
      headline: clampTvText(
        w > l
          ? `YOU LEAD ${rName} ${w}–${l} ALL-TIME`
          : l > w
            ? `${rName} LEADS YOU ${l}–${w} ALL-TIME`
            : `TIED ${w}–${l} ALL-TIME vs ${rName}`,
        36,
      ),
      tone: w >= l ? 'emerald' : 'gold',
    });
  }

  const isEarlyOldMaid =
    Boolean(input.oldMaidContext) &&
    !input.oldMaidContext!.isFinalTwo &&
    input.oldMaidContext!.totalCardsRemaining > 8;
  // Stage 7 [BUG-S7-19 / BUG-S7-PIP-02]: Restrict BPM pulse lower-thirds strictly to bluff/high-stakes games
  // (`poker_holdem`, `old_maid`, `blackjack`) — NEVER emit poker BPM telemetry on Go Fish / Crazy Eights!
  const allowBpmLowerThird =
    input.gameId === 'poker_holdem' ||
    input.gameId === 'old_maid' ||
    input.gameId === 'blackjack';
  if (allowBpmLowerThird && input.turnNumber >= 2 && input.peakHeartRateBpm >= 115 && !isEarlyOldMaid) {
    candidates.push({
      id: `lt-${input.seq}-bpm`,
      kind: 'pressure_spike',
      eyebrow: 'PRESSURE SPIKE',
      headline: clampTvText(`TABLE PULSE HITS ♥ ${Math.round(input.peakHeartRateBpm)} BPM`, 36),
      tone: 'crimson',
    });
  }

  if (
    input.handNumber >= 2 &&
    input.heroWinsInSession !== undefined &&
    input.rivalWinsInSession !== undefined
  ) {
    candidates.push({
      id: `lt-${input.seq}-tape`,
      kind: 'tale_of_the_tape',
      eyebrow: 'SERIES',
      headline: clampTvText(
        `HAND ${input.handNumber} · ${input.heroWinsInSession}–${input.rivalWinsInSession}`,
        36,
      ),
      tone: 'gold',
    });
  }

  if (candidates.length === 0) return null;
  const recentSlotOrder = input.recentStatCardSlots ?? [];
  const extractSlot = (id: string) => id.replace(/^lt-\d+-/, '');
  // Pick fresh unseen slot first; when all candidates were seen recently, pick the
  // least-recently-shown slot (NEVER repeating recentSlotOrder[0] back-to-back when >= 2 exist!).
  const lruFallback =
    candidates.length >= 2 && recentSlotOrder.length > 0
      ? [...candidates].sort((a, b) => {
          const idxA = recentSlotOrder.indexOf(extractSlot(a.id));
          const idxB = recentSlotOrder.indexOf(extractSlot(b.id));
          const ageA = idxA === -1 ? 999 : idxA;
          const ageB = idxB === -1 ? 999 : idxB;
          return ageB - ageA;
        })[0]
      : candidates[0];
  const picked =
    candidates.find((c) => !recentSlots.has(extractSlot(c.id)) && !recent.has(c.kind)) ??
    candidates.find((c) => !recentSlots.has(extractSlot(c.id))) ??
    lruFallback;
  return {
    ...picked,
    eyebrow: clampTvText(picked.eyebrow, 18),
    headline: clampTvText(picked.headline, TV_LOWER_THIRD_MAX_CHARS),
  };
}

function resolveCameraShotVariant(
  input: TvBroadcastDirectorInput,
  triptychSeatIds: [string, string, string] | null,
  reactionCutaway: TvReactionCutawaySpec | null,
): TvCameraShotVariant {
  if (triptychSeatIds) return 'triptych_3pane';
  if (input.isHandOver) return 'winner_spotlight_0deg';

  const beatKind = input.recommendedCameraBeat?.kind;
  const beatReason = input.recommendedCameraBeat?.reason ?? '';
  const allowActiveDiagonal = input.heroParticipationState !== 'active' || input.isHandOver;
  if (beatKind === 'diagonal_split' || (allowActiveDiagonal && input.actionStatement?.triggerDiagonalSplit)) {
    return 'diagonal_vs_slash';
  }
  if (beatKind === 'split_duel') {
    return 'side_by_side_duel';
  }
  if (
    input.pokerContext?.justDealtStreet ||
    input.blackjackContext?.isDealerReveal ||
    input.warContext?.isRoyalClash ||
    beatReason.startsWith('laydown_reveal_')
  ) {
    return 'macro_card_reveal';
  }
  if (input.goFishContext?.isDualMonitorMode || input.heartsContext?.isPassingPhase) {
    return 'dual_studio_monitors';
  }
  // Straight-on 0° Tight Close-Up on CPU tanks & Old Maid / high-heat tell spots
  if (
    !input.isHumanTurn &&
    (input.isTankSpot ||
      (beatKind === 'iso_actor_0deg' &&
        (Boolean(input.oldMaidContext?.isFinalTwo) || input.tableHeat01 >= 0.65)))
  ) {
    return 'iso_macro_eyes';
  }
  if (beatKind === 'pip_react') {
    return 'corner_pip_reaction';
  }
  if (reactionCutaway && !input.isHumanTurn && input.turnNumber % 3 === 0) {
    return 'reaction_cutaway';
  }
  if (beatKind === 'iso_actor_0deg') {
    return 'iso_tight_0deg';
  }
  // Producer 0° Straight-On Balanced TV Mix (ZERO oblique side/table-rail/POV views in default TV Broadcast!):
  // Alternate evenly across 0° Studio Monitors, Overhead + 0° Corner PiP, and Full-Frame 0° Table Cam so
  // the broadcast is NEVER trapped 100% in Monitor windows AND NEVER monotonous in a single full-frame angle!
  const activeRivalCount = input.rivals.filter((r) => !r.seatDeparted && !r.isFolded).length;
  const varietySlot = Math.abs(input.handNumber + input.turnNumber) % 3;
  if (activeRivalCount >= 2 && input.gameId !== 'blackjack') {
    if (varietySlot === 0) {
      return 'dual_studio_monitors';
    }
    if (varietySlot === 1) {
      return 'corner_pip_reaction';
    }
    return input.recommendedCameraBeat?.actorSeatId && !input.isHumanTurn
      ? 'iso_tight_0deg'
      : 'overhead_table_tactical';
  }
  if (activeRivalCount >= 1 && Boolean(input.recommendedCameraBeat?.reactionSeatId) && varietySlot === 1) {
    return 'corner_pip_reaction';
  }
  return 'overhead_table_tactical';
}

function buildNetworkBugLabel(
  channel: TvChannelIdentity,
  televisedStyle: TelevisedBroadcastStyleId,
  shot: TvCameraShotVariant,
): string {
  const camNum =
    shot === 'overhead_table_tactical' || shot === 'dual_studio_monitors'
      ? 'CAM 1'
      : shot === 'iso_tight_0deg' || shot === 'iso_macro_eyes'
        ? 'CAM 2'
        : shot === 'table_rail_pot' || shot === 'macro_card_reveal'
          ? 'RAIL CAM'
          : shot === 'diagonal_vs_slash' || shot === 'side_by_side_duel' || shot === 'triptych_3pane'
            ? 'SPLIT'
            : 'CAM 3';
  const prefix =
    televisedStyle === 'late_night_cinema'
      ? 'LATE NIGHT'
      : televisedStyle === 'studio_showtime'
        ? 'SHOWTIME'
        : televisedStyle === 'grand_slam_invitational'
          ? 'GRAND SLAM'
          : 'LIVE';
  return clampTvText(`${prefix} · ${channel.code} · ${camNum}`, 24);
}

export function buildTvBroadcastDirectorSpec(
  input: TvBroadcastDirectorInput,
): TvBroadcastDirectorSpec {
  const channel = TV_CHANNEL_IDENTITIES[input.gameId];
  const isAllInOrFinalTwo = Boolean(
    input.pokerContext?.isAllInRunout ||
      input.oldMaidContext?.isFinalTwo ||
      (input.warContext && input.warContext.warDepth >= 2),
  );
  const allowActiveDiagonalSplit = input.heroParticipationState !== 'active' || input.isHandOver;
  const isSplitClash = Boolean(
    input.recommendedCameraBeat?.kind === 'diagonal_split' ||
      input.recommendedCameraBeat?.kind === 'split_duel' ||
      (allowActiveDiagonalSplit && input.actionStatement?.triggerDiagonalSplit),
  );
  const isHotStreakOrComeback = Boolean(
    input.heroStreakCount >= 2 ||
      (input.rivalHotStreak && input.rivalHotStreak.count >= 2) ||
      input.leadChangedThisTurn,
  );

  const televisedStyle = selectRotatingTelevisedStyle({
    gameId: input.gameId,
    worldId: input.worldId,
    handNumber: input.handNumber,
    preferredBroadcastStyle: input.preferredBroadcastStyle,
    previousTelevisedStyle: input.previousTelevisedStyle,
    isAllInOrFinalTwo,
    isTankSpot: input.isTankSpot,
    isHotStreakOrComeback,
  });

  const lockedBroadcastStyleMap: Readonly<Record<TelevisedBroadcastStyleId, TvBroadcastStyleId>> = {
    championship_wsop: 'sports_network_live',
    grand_slam_invitational: 'tabletop_overhead_tactical',
    studio_showtime: 'game_show_primetime',
    late_night_cinema: 'high_stakes_noir',
  };

  const broadcastStyle =
    input.preferredBroadcastStyle && input.preferredBroadcastStyle !== 'auto'
      ? isSplitClash
        ? 'championship_split_duel'
        : lockedBroadcastStyleMap[input.preferredBroadcastStyle]
      : selectRotatingTvBroadcastStyle({
          gameId: input.gameId,
          handNumber: input.handNumber,
          previousHandStyle: input.previousHandStyle,
          isAllInOrFinalTwo,
          isSplitClash,
          isHotStreakOrComeback,
          isTankSpot: input.isTankSpot,
        });

  const matchupBumper = buildMatchupTaleOfTheTapeBumper(input, televisedStyle);
  const spotlightSweat = buildSpotlightSweat(input);
  const reactionCutaway = buildReactionCutaway(input);
  const triptychSeatIds = buildTriptychSeatIds(input);
  const { dramaMomentKind, instantReplayWorthy } = resolveDramaMoment(input);
  const cameraShotVariant = resolveCameraShotVariant(input, triptychSeatIds, reactionCutaway);
  const preferAsymmetric = Boolean(
    input.isTankSpot ||
      input.pokerContext?.isAllInRunout ||
      (input.warContext && input.warContext.warDepth >= 1),
  );
  const splitVariant = selectNextSplitVariant(
    input.seq,
    input.gameId,
    input.previousSplitVariant,
    preferAsymmetric,
  );
  const lowerThirdStatCard = buildLowerThirdStatCard(input);
  const networkBugLabel = buildNetworkBugLabel(channel, televisedStyle, cameraShotVariant);

  let heroTerritoryPct: number | undefined;
  if (input.warContext) {
    const tot = Math.max(1, input.warContext.humanCards + input.warContext.rivalCards);
    heroTerritoryPct = Math.round((input.warContext.humanCards / tot) * 100);
  } else if (input.pokerContext?.heroChipSharePct !== undefined) {
    heroTerritoryPct = Math.max(0, Math.min(100, Math.round(input.pokerContext.heroChipSharePct)));
  } else if (input.goFishContext && input.goFishContext.totalBooks > 0) {
    heroTerritoryPct = Math.round(
      (input.goFishContext.heroBooks / input.goFishContext.totalBooks) * 100,
    );
  }

  const tension01 = Math.max(
    0.1,
    Math.min(
      1,
      Math.max(
        input.tableHeat01,
        spotlightSweat ? spotlightSweat.intensity01 : 0,
        (input.peakHeartRateBpm - 65) / 75,
      ),
    ),
  );

  const momentum: TvMomentumMetrics = {
    tension01: Math.round(tension01 * 100) / 100,
    ...(heroTerritoryPct !== undefined ? { heroTerritoryPct } : {}),
    ...(input.ginContext
      ? {
          ginHeroDeadwoodPts: input.ginContext.heroDeadwoodPts,
          ginKnockLimit: input.ginContext.knockLimit,
        }
      : {}),
    ...(input.heartsContext
      ? {
          heartsBroken: input.heartsContext.heartsBroken,
          heartsQueenLive: input.heartsContext.queenSpadesLive,
        }
      : {}),
    ...(input.crazyEightsContext ? { crazyActiveSuit: input.crazyEightsContext.activeSuit } : {}),
    heroStreakCount: Math.max(0, input.heroStreakCount),
    ...(input.rivalHotStreak ? { rivalHotStreak: input.rivalHotStreak } : {}),
    ...(input.leadChangedThisTurn ? { leadChangedThisTurn: true } : {}),
  };

  return {
    seq: input.seq,
    televisedStyle,
    broadcastStyle,
    cameraShotVariant,
    splitVariant,
    channel,
    networkBugLabel,
    matchupBumper,
    spotlightSweat,
    reactionCutaway,
    lowerThirdStatCard,
    lowerThirdStat: lowerThirdStatCard,
    dramaMomentKind,
    instantReplayWorthy,
    triptychSeatIds,
    momentum,
  };
}
