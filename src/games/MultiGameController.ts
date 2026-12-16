import {
  GAMES_CATALOG,
  conjugateSubject,
  formatPossessive,
  getGameDef,
  getMascotDef,
  getRankLabel,
  getRankPluralLabel,
  getRankShortLabel,
  getSuitSymbol,
  resolveDeckId,
  resolveWorldId,
} from '../core/catalog';
import type {
  AudioEventId,
  Card,
  GameId,
  GameState,
  GoFishConfig,
  HandHistoryEvent,
  MascotId,
  Meld,
  PokerStareDownTellType,
  PostHandAnalysis,
  Rank,
  ReplayFrame,
  SeatCompass6Max,
  Suit,
} from '../core/types';
import {
  GHOST_SLIP_TTL_MS,
  OLD_MAID_PULL_PLUCK_PX,
  RIVALRY_ARC_LABEL_MAX_CHARS,
  WAR_PEEL_COMMIT_THRESHOLD,
  WAR_SPOILS_REVEAL_DURATION_MS,
  normalizeBroadcastPacePreset,
  resolveSeatCompass,
  resolveSeatCompass6Max,
  toBroadcastPaceProfile,
  type BlackjackHudHandTotal,
  type BlackjackHudTelemetry,
  type BlackjackSideBet21Plus3Result,
  type BroadcastOddsMode,
  type BroadcastPaceInput,
  type BroadcastPacePreset,
  type BroadcastPaceProfile,
  type BystanderReactionExpr,
  type BystanderReactionSpec,
  type BystanderWatchTarget,
  type CamaraderieReaction,
  type CardFlightEndpoint,
  type CardFlightSpec,
  type ChipTransferEvent,
  type ChipTransferKind,
  type ClubTableConfig,
  type CompletedTrickHold,
  type CompletedTrickPlayCard,
  type CrazyEightsStockRecycleBeat,
  type DirectorBeatKind,
  type DirectorGameplayBeat,
  type FeltGhostSlipKind,
  type FeltGhostSlipSpec,
  type GinShowdownSequence,
  type GoFishHandoverBeat,
  type HandGroupKind,
  type HandSortMode,
  type HumanQuickReactionId,
  type HumanTimingDecisionSpec,
  type LastCompletedTrick,
  type MicroVictoryBeat,
  type MobileBroadcastChyron,
  type OldMaidHoverTensionSpec,
  type PartnerDecisionPosture,
  type PokerAllInEquityHud,
  type PokerAllInEquityRow,
  type PokerBroadcastSnapshot,
  type PokerChipSplashStyle,
  type PokerDossierUnlockNote,
  type PokerFlashedBluffResult,
  type PokerHudSeatSnapshot,
  type PokerHudTelemetry,
  type PokerLastActionTag,
  type PokerLiveHandRankBadge,
  type PokerRabbitHuntResult,
  type PokerRivalActionKey,
  type PokerShowdownRevealEntry,
  type PokerShowdownRevealHud,
  type PokerStareDownAudioTellKind,
  type PokerStareDownResult,
  type PostHandBroadcastSummary,
  type PostHandShowdownCallback,
  type PostHandTurnTableSnapshot,
  type ShowdownCallbackKind,
  type RankDeductionCell,
  type RecentPlayEntry,
  type RivalActionBeat,
  type RivalThinkingGestureKind,
  type RivalThinkingPhase,
  type RuleRejectionEvent,
  type SeatCollectedSetGroup,
  type SeatCompass,
  type SeatRankChip,
  type SeatSummary,
  type SelectedCardPreview,
  type StreetDealEvent,
  type StructuredCoachHint,
  type TableCardsTrackerModel,
  type TableRivalryArc,
  type TableSceneState,
  type TableSceneVisualState,
  type TableSpotlightReveal,
  type TableStackKind,
  type UniversalPostHandSummary,
  type VisualCenterCard,
  type VisualHandCard,
  type VisualRivalSeat,
  type VisualTableStack,
  type WarChoreographyState,
  type WarSpoilsRevealState,
  type WarTieBeatCard,
  type WarTieStagePhase,
  type WarTieStageState,
  type WarVisualState,
} from './adapter';
import {
  buildCamaraderieReactions,
  buildFeltGhostSlip,
  buildPostHandBroadcastSummary,
  buildWarSpoilsRevealState,
  clampChyronBadge,
  clampChyronDetail,
  clampMobileBanterText,
  computeHumanTimingDecision,
  computePokerPotOddsAndOuts,
  computePostHumanLaydownSettleMs,
  computePublicBroadcastChyron,
  detectNewlyFormedGinMeld,
  evaluatePokerHand,
  fitBroadcastText,
  formatPokerOutsSummary,
  getBestPokerFiveCardIds,
  resolveRivalThinkingPhase,
  resolveThinkingGestureKind,
  type CamaraderieBeatKind,
  type HumanTimingBystanderInput,
  type PostHandBluffEventInput,
  type PostHandHistoryBeatInput,
  type PublicBroadcastChyronInput,
} from './BroadcastTelemetryEngine';
import { advanceSeedState, createGameRng } from './cardPhysicsRng';
import {
  advanceWarStakeStep,
  computeWarHint,
  createInitialWarState,
  getTotalWarCards,
  playWarDuelStep,
  shuffleHumanWarDeck,
  type WarMode,
  type WarPotEntry,
  type WarState,
} from './classic-war';
import {
  applyCrazyEightsAction,
  chooseCrazyEightsCpuAction,
  computeCrazyEightsHint,
  createInitialCrazyEightsState,
  getCrazyEightsCardPenalty,
  getCrazyEightsTargetScore,
  isCrazyEightsCardPlayable,
  toCrazyEightsCpuPublicView,
  type CrazyEightsMode,
  type CrazyEightsState,
} from './crazy-eights';
import {
  applyGinRummyAction,
  chooseGinCpuAction,
  computeGinHint,
  createInitialGinRummyState,
  evaluateElevenCardKnockOptions,
  getGinTargetScore,
  ginDeadwoodValue,
  ginRunOrder,
  solveOptimalGinMelds,
  solveSpatialFirstGinMelds,
  toGinCpuPublicView,
  type GinMeld,
  type GinRummyMode,
  type GinRummyState,
  type GinShowdownResult,
} from './gin-rummy';
import { getDistinctRanksInHand } from './go-fish/rules';
import { GoFishSession } from './go-fish/session';
import {
  JACK_OF_DIAMONDS_ID,
  QUEEN_OF_SPADES_ID,
  TWO_OF_CLUBS_ID,
  applyHeartsAction,
  canClaimRemainingHeartsTricks,
  chooseHeartsCpuCard,
  computeHeartsHint,
  createInitialHeartsState,
  explainIllegalHeartsCard,
  formatHeartsSuitLabel,
  getHeartsEndThreshold,
  getLegalHeartsCards,
  getRawHeartPenaltyPoints,
  toHeartsCpuPublicView,
  type HeartsMode,
  type HeartsState,
  type HeartsTrickPlay,
} from './hearts';
import {
  OLD_MAID_CARD_ID,
  applyOldMaidAction,
  chooseOldMaidCpuSlot,
  computeOldMaidHint,
  createInitialOldMaidState,
  getDonorIndex,
  getHoldableOldMaidPairs,
  isCardUnpairableOldMaid,
  toOldMaidCpuPublicView,
  type OldMaidMode,
  type OldMaidState,
} from './old-maid';
import {
  DEFAULT_POKER_OPPONENTS,
  applyPokerAction,
  createInitialPokerState,
  getPokerLegalActions,
  stepPokerCpuTurn,
  toPokerBlackjackSceneVisual,
  toPokerBroadcastSnapshot,
  type PokerPlayerCount,
  type PokerState,
} from './poker-holdem';
import {
  applyBlackjackAction,
  chooseBlackjackTablemateBet,
  computeVegasBasicStrategyAction,
  createBlackjackState,
  evaluateBlackjackHand,
  getBlackjackLegalActions,
  resolveTablemateInsuranceOffers,
  stepBlackjackTablemate,
  toBlackjackBroadcastSnapshot,
  toBlackjackSceneVisual,
  type BlackjackDeckCount,
  type BlackjackState,
} from './blackjack';
import {
  buildDecisionDramaSpec,
  getMascotPronouns,
  getPersonalityProfile,
  type CpuDecisionDramaSpec,
  type CpuDecisionDramaTier,
} from './personalities';
import {
  recordRivalReadDossierEntry,
  type UniversalHandMilestones,
} from '../storage/saveStore';
import {
  BanterPriorityScheduler,
  ParlorBanterEngine,
  buildBlackjackRailCamaraderieQuip,
  buildHeartsMidTrickQueenGasp,
  buildPokerFlashBluffQuip,
  buildPokerBotVsBotQuip,
  buildPokerRabbitHuntQuip,
  buildPokerStareDownObservation,
  buildPokerTableActionQuip,
  buildPokerTiltCallbackQuip,
  buildShowdownTurningPointCallback,
  classifyBanterPriority,
  getBystanderChimeInToPlayerChat,
  getPlayerChatCategories,
  getProtectedDwellMs,
  getRecommendedChatCategory,
  getRivalReplyToPlayerChat,
  resolvePlayerChatPhrase,
  type BanterContext,
  type BanterFrequency,
  type BanterMaxLengthMode,
  type BanterPriorityTier,
  type BanterTrigger,
  type BystanderChatChimeIn,
  type PlayerChatCategoryId,
  type PlayerChatCategorySpec,
  type PlayerChatContext,
  type PlayerChatOutcomeKind,
  type PlayerChatPhraseOption,
  type PlayerChatVocalMood,
  type PokerBotVsBotActionKind,
  type PokerTableActionQuipKind,
  type RivalChatReply,
} from '../ui/ParlorBanterEngine';

export {
  getMascotPronouns,
  resolveSeatCompass,
  resolveSeatCompass6Max,
  type BlackjackHudHandTotal,
  type BlackjackHudTelemetry,
  type BlackjackSideBet21Plus3Result,
  type CardFlightEndpoint,
  type CardFlightSpec,
  type ChipTransferEvent,
  type CompletedTrickHold,
  type CompletedTrickPlayCard,
  type DirectorBeatKind,
  type DirectorGameplayBeat,
  type HandSortMode,
  type HumanQuickReactionId,
  type PokerAllInEquityHud,
  type PokerAllInEquityRow,
  type PokerChipSplashStyle,
  type PokerDossierUnlockNote,
  type PokerFlashedBluffResult,
  type PokerHudSeatSnapshot,
  type PokerHudTelemetry,
  type PokerLastActionTag,
  type PokerLiveHandRankBadge,
  type PokerRabbitHuntResult,
  type PokerRivalActionKey,
  type PokerShowdownRevealEntry,
  type PokerShowdownRevealHud,
  type PokerStareDownAudioTellKind,
  type PokerStareDownResult,
  type RecentPlayEntry,
  type RivalActionBeat,
  type RuleRejectionEvent,
  type SeatCompass,
  type SeatSummary,
  type SelectedCardPreview,
  type StreetDealEvent,
  type StructuredCoachHint,
  type TableSceneState,
  type TableStackKind,
  type WarTieBeatCard,
  type WarTieStagePhase,
  type WarTieStageState,
};

export interface StepExecutionResult {
  audioEvents: AudioEventId[];
  useSurfaceCardSlap?: boolean;
  useSurfaceCardSlide?: boolean;
  flight?: {
    card: Card;
    faceUp: boolean;
    from: 'pond' | 'discard' | 'human' | { rivalId: string };
    to: 'pond' | 'discard' | 'human' | 'meld_left' | 'meld_right' | { rivalId: string };
  };
  flights?: CardFlightSpec[];
  directorBeats?: DirectorGameplayBeat[];
  completedTrickHold?: CompletedTrickHold;
  warTieStage?: WarTieStageState;
  recommendedDwellMs?: number;
  /** Recommended physical settle beat (350–480ms) after Human lays a card before the next AI starts thinking. */
  recommendedPostHumanSettleMs?: number;
  preStepWakeMs?: number;
  /** True when a defensive off-turn action (e.g. Old Maid bait-jut or fan mix) should not interrupt an active CPU beat. */
  isPassiveDuringCpuTurn?: boolean;
  /** Optional stop-motion rival pose action beat for 6-Max Poker & Blackjack (`poker_peek`, `poker_check`, `poker_bet`, `poker_fold`). */
  rivalAction?: RivalActionBeat;
  /** Physical chip-arc / pot-sweep animation events emitted by this Poker or Blackjack step. */
  chipTransferEvents?: ChipTransferEvent[];
  /** Physical sequential community-card deal event (`flop` = 3 cards, `turn` = 1 card, `river` = 1 card). */
  streetDealEvent?: StreetDealEvent | null;
  /** Exact count of physical cards dealt from the Blackjack shoe during this step. */
  blackjackShoeDealCount?: number;
  /** Exact 21+3 side-bet payout multiplier (`5 | 10 | 30 | 40 | 100`) on opening-deal win -> drives `AudioEngine.playBlackjackSideBetWin(mult)`! */
  blackjackSideBetWinMultiplier?: number;
}

const DEFAULT_ROSTER_FALLBACK: readonly MascotId[] = [
  'barnaby',
  'vesper',
  'pip',
  'mochi',
  'bramwell',
  'rocco',
  'aldous',
  'clover',
  'peacock',
  'chameleon',
];
const HAND_SORT_CYCLE: readonly HandSortMode[] = ['melds', 'rank', 'suit'];
const HEARTS_HAND_SORT_CYCLE: readonly HandSortMode[] = ['suit', 'rank'];

function getHandSortModesForGame(gameId: GameId): readonly HandSortMode[] {
  return gameId === 'hearts' ? HEARTS_HAND_SORT_CYCLE : HAND_SORT_CYCLE;
}
const ALTERNATING_SUIT_ORDER: Record<Suit, number> = {
  clubs: 0,
  diamonds: 1,
  spades: 2,
  hearts: 3,
};

function defaultHandSortModeForGame(gameId: GameId): HandSortMode {
  switch (gameId) {
    case 'gin_rummy':
      return 'melds';
    case 'hearts':
    case 'crazy_eights':
      return 'suit';
    case 'go_fish':
    case 'classic_war':
    case 'old_maid':
    case 'poker_holdem':
    case 'blackjack':
      return 'rank';
  }
}

function formatSuitTitleWithSymbol(suit: Suit): string {
  return formatHeartsSuitLabel(suit);
}

function formatCardBadge(card: Card): string {
  return `${getRankShortLabel(card.rank)}${getSuitSymbol(card.suit)}`;
}

function shortPartnerName(name: string): string {
  const stripped = name.replace(/^(?:Captain|Capt\.|Professor|Prof\.)\s+/i, '').trim();
  return stripped || name.trim() || 'Rival';
}

const DEFAULT_BLACKJACK_DEALER_ORDER: readonly MascotId[] = [
  'bramwell',
  'aldous',
  'vesper',
  'mochi',
  'chameleon',
  'peacock',
  'pip',
  'barnaby',
  'rocco',
  'clover',
];

function ensureOpponentCount(
  opponents: readonly MascotId[],
  needed: number,
  exclude: readonly MascotId[] = [],
): MascotId[] {
  if (needed <= 0) return [];
  const blocked = new Set(exclude);
  const out: MascotId[] = [];
  for (const m of [...opponents, ...DEFAULT_ROSTER_FALLBACK]) {
    if (!blocked.has(m) && !out.includes(m)) out.push(m);
    if (out.length === needed) break;
  }
  return out;
}

function pluralUnit(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

function formatChipUsd(val: number): string {
  const rounded = Math.round(val * 100) / 100;
  const abs = Math.abs(rounded);
  return Number.isInteger(abs)
    ? `$${abs.toLocaleString('en-US')}`
    : `$${abs.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatSignedChipUsd(val: number): string {
  const rounded = Math.round(val * 100) / 100;
  if (rounded > 0) return `+${formatChipUsd(rounded)}`;
  if (rounded < 0) return `-${formatChipUsd(rounded)}`;
  return '—';
}

function formatPossessiveName(name: string): string {
  const clean = name.trim();
  if (!clean) return 'Rival’s';
  if (clean.toLowerCase() === 'you') return 'Your';
  return `${clean}’s`;
}

function capitalizeWord(word: string): string {
  if (!word) return word;
  return `${word.charAt(0).toUpperCase()}${word.slice(1)}`;
}

function formatStolenRoyalsLabel(royals: readonly Card[]): string {
  if (royals.length === 0) return '';
  if (royals.length === 1) {
    const c = royals[0];
    return `${getRankLabel(c.rank)} of ${capitalizeWord(c.suit)}`;
  }
  const allSameRank = royals.every((c) => c.rank === royals[0].rank);
  if (allSameRank) {
    const countWords: Record<number, string> = { 2: 'two', 3: 'three', 4: 'four' };
    const prefix = countWords[royals.length] ?? String(royals.length);
    return `${prefix} ${getRankPluralLabel(royals[0].rank)}`;
  }
  if (royals.length === 2) {
    return `${getRankLabel(royals[0].rank)} & ${getRankLabel(royals[1].rank)}`;
  }
  return `${royals.length} Royals`;
}

const GIN_SUIT_BIT: Readonly<Record<Suit, number>> = {
  clubs: 1,
  diamonds: 2,
  hearts: 4,
  spades: 8,
};

/**
 * Computes exact legal `targetMeldIndex` assignments for defender layoff cards onto
 * `knockerMelds`, using memoized DFS backtracking so bridge cards (cards that could
 * fit either a set or a run) never strand chained run extensions onto illegal indices.
 */
function computeGinLayoffTargets(
  knockerMelds: readonly GinMeld[],
  defenderLayoffs: readonly Card[],
): Array<{ card: Card; targetMeldIndex: number }> {
  if (defenderLayoffs.length === 0 || knockerMelds.length === 0) {
    return [];
  }

  interface WorkingMeld {
    kind: 'set' | 'run';
    rank: Rank;
    suit: Suit;
    size: number;
    suitMask: number;
    minOrd: number;
    maxOrd: number;
  }

  const working: WorkingMeld[] = knockerMelds.map((m) => {
    const sorted = [...m.cards].sort((a, b) => ginRunOrder(a.rank) - ginRunOrder(b.rank));
    let suitMask = 0;
    for (const c of sorted) suitMask |= GIN_SUIT_BIT[c.suit];
    return {
      kind: m.kind,
      rank: sorted[0].rank,
      suit: sorted[0].suit,
      size: sorted.length,
      suitMask,
      minOrd: ginRunOrder(sorted[0].rank),
      maxOrd: ginRunOrder(sorted[sorted.length - 1].rank),
    };
  });

  const n = defenderLayoffs.length;
  const assignedTargets = new Array<number>(n).fill(-1);
  let bestCount = -1;
  let bestTargets = new Array<number>(n).fill(0);
  const visitedFailed = new Set<string>();

  const makeStateKey = (placedMask: number): string => {
    let key = String(placedMask);
    for (let m = 0; m < working.length; m += 1) {
      const wm = working[m];
      key += `|${wm.size}:${wm.suitMask}:${wm.minOrd}:${wm.maxOrd}`;
    }
    return key;
  };

  function dfs(placedMask: number, placedCount: number): boolean {
    if (placedCount > bestCount) {
      bestCount = placedCount;
      bestTargets = assignedTargets.map((t) => (t >= 0 ? t : 0));
    }
    if (placedCount === n) return true;

    const stateKey = makeStateKey(placedMask);
    if (visitedFailed.has(stateKey)) return false;

    for (let i = 0; i < n; i += 1) {
      if ((placedMask & (1 << i)) !== 0) continue;
      const card = defenderLayoffs[i];
      const ord = ginRunOrder(card.rank);
      for (let mIdx = 0; mIdx < working.length; mIdx += 1) {
        const wm = working[mIdx];
        if (wm.kind === 'set') {
          if (
            wm.size < 4 &&
            wm.rank === card.rank &&
            (wm.suitMask & GIN_SUIT_BIT[card.suit]) === 0
          ) {
            const prevSize = wm.size;
            const prevMask = wm.suitMask;
            wm.size += 1;
            wm.suitMask |= GIN_SUIT_BIT[card.suit];
            assignedTargets[i] = mIdx;
            if (dfs(placedMask | (1 << i), placedCount + 1)) return true;
            wm.size = prevSize;
            wm.suitMask = prevMask;
            assignedTargets[i] = -1;
          }
        } else if (wm.suit === card.suit) {
          if (ord === wm.minOrd - 1) {
            const prevMin = wm.minOrd;
            const prevSize = wm.size;
            wm.minOrd = ord;
            wm.size += 1;
            assignedTargets[i] = mIdx;
            if (dfs(placedMask | (1 << i), placedCount + 1)) return true;
            wm.minOrd = prevMin;
            wm.size = prevSize;
            assignedTargets[i] = -1;
          } else if (ord === wm.maxOrd + 1) {
            const prevMax = wm.maxOrd;
            const prevSize = wm.size;
            wm.maxOrd = ord;
            wm.size += 1;
            assignedTargets[i] = mIdx;
            if (dfs(placedMask | (1 << i), placedCount + 1)) return true;
            wm.maxOrd = prevMax;
            wm.size = prevSize;
            assignedTargets[i] = -1;
          }
        }
      }
    }

    visitedFailed.add(stateKey);
    return false;
  }

  dfs(0, 0);
  return defenderLayoffs.map((card, idx) => ({
    card: { ...card },
    targetMeldIndex: bestTargets[idx],
  }));
}

function estimateCalibratedBeatDelta(
  gameId: GameId,
  beat: PostHandHistoryBeatInput,
  humanId: string,
  heartsJackMode = false,
): number {
  const actorIsHuman = beat.actorId === humanId;
  const victimIsHuman = beat.victimId === humanId;
  const sign = actorIsHuman ? 1 : -1;
  const cards = beat.cards ?? [];
  const pts = Math.abs(beat.pointsDelta ?? 0);

  switch (gameId) {
    case 'classic_war': {
      if (beat.kind === 'war_win' || beat.kind === 'exhausted_win') {
        const hasRoyal = cards.some((c) => c.rank >= 12);
        return sign * (hasRoyal ? 34 : 26);
      }
      if (beat.kind === 'war_tie') return 0;
      const hasHigh = cards.some((c) => c.rank >= 13);
      return sign * (hasHigh ? 6 : 3);
    }
    case 'hearts': {
      if (beat.kind === 'shoot_moon') return sign * 52;
      const hasQueen = cards.some((c) => c.suit === 'spades' && c.rank === 12);
      const hasJackD =
        heartsJackMode && cards.some((c) => c.suit === 'diamonds' && c.rank === 11);
      const penaltyTakerIsHuman = beat.victimId ? victimIsHuman : actorIsHuman;
      if (hasQueen || (beat.pointsDelta !== undefined && beat.pointsDelta >= 13)) {
        return penaltyTakerIsHuman ? -32 : 28;
      }
      if (hasJackD || (heartsJackMode && beat.pointsDelta !== undefined && beat.pointsDelta <= -10)) {
        return actorIsHuman ? 20 : -16;
      }
      if (pts > 0) {
        return (penaltyTakerIsHuman ? -1 : 1) * Math.min(12, pts * 2.5);
      }
      return 0;
    }
    case 'go_fish': {
      if (beat.kind === 'hook_win') return sign * 28;
      if (beat.kind === 'hook_loss') return -sign * 24;
      if (beat.kind === 'clean_out') return sign * 24;
      if (beat.kind === 'book_meld' || beat.kind === 'trio_meld' || beat.kind === 'cap_fourth') {
        return sign * (14 + Math.min(8, pts * 0.25));
      }
      if (beat.kind === 'fished_wish') return sign * 10;
      if (beat.kind === 'ask_hit') return sign * (6 + Math.min(4, cards.length * 1.5));
      if (beat.kind === 'ask_miss') return -sign * 3;
      return 0;
    }
    case 'old_maid': {
      if (beat.kind === 'old_maid_caught') return actorIsHuman ? -48 : 48;
      if (beat.kind === 'player_safe') return actorIsHuman ? 26 : -14;
      if (beat.kind === 'pick_pair') return actorIsHuman ? 8 : -5;
      if (beat.kind === 'blind_pick') {
        return actorIsHuman ? -14 : victimIsHuman ? 14 : 2;
      }
      if (cards.some((c) => c.suit === 'spades' && c.rank === 12)) {
        return actorIsHuman ? -28 : victimIsHuman ? 28 : 4;
      }
      if (beat.kind === 'pick_no_pair') return actorIsHuman ? -4 : 3;
      return 0;
    }
    case 'gin_rummy': {
      if (beat.kind === 'big_gin' || beat.kind === 'gin') return sign * 44;
      if (beat.kind === 'undercut') return sign * 42;
      if (beat.kind === 'knock' || beat.kind === 'knock_win') return sign * 28;
      if (beat.kind === 'draw_discard') return sign * 8;
      return sign * 1.5;
    }
    case 'crazy_eights': {
      if (beat.kind === 'hand_win') return sign * 36;
      if (beat.kind === 'draw_card') {
        const cnt = Math.max(1, cards.length, pts);
        return (actorIsHuman ? -1 : 1) * (cnt >= 2 ? 20 + Math.min(8, cnt * 2) : 4);
      }
      if (beat.kind === 'wild_suit' || cards.some((c) => c.rank === 8)) return sign * 16;
      if (beat.kind === 'play_card') return sign * 4;
      return 0;
    }
    case 'poker_holdem': {
      if (beat.kind === 'pot_award' || beat.kind === 'showdown') return sign * 38;
      if (beat.kind === 'all_in') return sign * 24;
      if (beat.kind === 'raise' || beat.kind === 'bet') return sign * 12;
      if (beat.kind === 'fold') return actorIsHuman ? -36 : 14;
      if (beat.kind === 'call') return sign * 5;
      return 0;
    }
    case 'blackjack': {
      if (beat.kind === 'dealer_bust') return 36;
      if (beat.kind === 'settle') return (beat.pointsDelta ?? 0) >= 0 ? 32 : -32;
      if (beat.kind === 'double') return actorIsHuman ? 18 : 6;
      if (beat.kind === 'split') return actorIsHuman ? 14 : 4;
      if (beat.kind === 'surrender') return actorIsHuman ? -24 : 0;
      return 0;
    }
  }
}

/**
 * Calibrates per-beat `humanWinPctAfter` smoothly from `startPct` to `finalTargetPct`
 * while strictly preserving the sign of decisive climax beats (e.g. a Hearts Q♠ dump on Human
 * ALWAYS drops humanWinPct even on a short hand) and spreading residual drift across routine steps.
 */
function calibrateBroadcastHistoryCurve(
  gameId: GameId,
  beats: readonly PostHandHistoryBeatInput[],
  startPct: number,
  finalTargetPct: number,
  humanId: string,
  heartsJackMode = false,
): PostHandHistoryBeatInput[] {
  const n = beats.length;
  if (n === 0) return [];
  if (n === 1) {
    return [{ ...beats[0], humanWinPctAfter: finalTargetPct }];
  }

  const deltas = beats.map((b) =>
    estimateCalibratedBeatDelta(gameId, b, humanId, heartsJackMode),
  );
  const routineScale = n > 10 ? Math.max(0.35, 10 / n) : 1;
  const effDeltas = deltas.map((rawDelta) =>
    Math.abs(rawDelta) <= 6 ? rawDelta * routineScale : rawDelta,
  );
  const isClimax = deltas.map((d) => Math.abs(d) >= 22);

  const rawAfter: number[] = [];
  let rawCur = startPct;
  for (let i = 0; i < n; i += 1) {
    rawCur = Math.max(2, Math.min(98, rawCur + effDeltas[i]));
    rawAfter.push(rawCur);
  }

  const lastIsClimax = isClimax[n - 1];
  const residual = finalTargetPct - rawAfter[n - 1];
  let nonLastRoutineCount = 0;
  for (let i = 0; i < n - 1; i += 1) {
    if (!isClimax[i]) nonLastRoutineCount += 1;
  }
  const perRoutineDrift =
    !lastIsClimax && nonLastRoutineCount > 0
      ? residual / (nonLastRoutineCount + 1)
      : 0;

  let cur = startPct;
  return beats.map((beat, i) => {
    let pct: number;
    if (i === n - 1) {
      pct = finalTargetPct;
    } else if (isClimax[i]) {
      // Preserve climax direction strictly (never let opposite-sign residual drift invert a Q♠ dump!)
      pct = Math.max(2, Math.min(98, cur + effDeltas[i]));
    } else {
      pct = Math.max(2, Math.min(98, cur + effDeltas[i] + perRoutineDrift));
    }
    cur = pct;
    return {
      ...beat,
      humanWinPctAfter: Math.round(pct * 10) / 10,
    };
  });
}

/**
 * Enforces strict contiguous VisualHandCard group invariants:
 * - Every contiguous run sharing `groupId` receives `indexInGroup = 0..len-1` and `groupSize = len`.
 * - Non-suit groups of length 1 normalize to `'single'` so `groupKind` and `groupSize` never disagree.
 */
function finalizeContiguousHandGroups(cards: VisualHandCard[]): VisualHandCard[] {
  let i = 0;
  while (i < cards.length) {
    let j = i + 1;
    while (j < cards.length && cards[j].groupId === cards[i].groupId) {
      j += 1;
    }
    const len = j - i;
    for (let k = i; k < j; k += 1) {
      const item = cards[k];
      item.indexInGroup = k - i;
      item.groupSize = len;
      if (item.groupKind !== 'suit_group') {
        if (len === 1) {
          item.groupKind = 'single';
        } else if (len === 2 && item.groupKind !== 'run') {
          item.groupKind = 'pair';
        }
      }
    }
    i = j;
  }
  return cards;
}

const STEP_CLIMAX_BANTER_TRIGGERS: ReadonlySet<BanterTrigger> = new Set<BanterTrigger>([
  'gin_knock_or_gin',
  'gin_knock',
  'gin_human_knock_or_gin',
  'gin_undercut_shock',
  'gin_undercut',
  'hearts_queen_dumped_on_human',
  'hearts_queen_dumped',
  'hearts_human_dumped_queen',
  'hearts_ate_queen',
  'hearts_jack_diamonds',
  'hearts_moon_watch',
  'hearts_moon_shot',
  'oldmaid_safe_escape',
  'oldmaid_pair_relief',
  'old_maid_caught',
  'war_stolen_royal',
  'war_stolen_royal_won',
  'war_upset',
  'war_pot_swept',
  'c8_wild_suit_shift',
  'c8_draw_two_attack',
  'crazy_human_draw_two',
  'c8_one_card_warning',
  'crazy_human_one_card',
  'gofish_book_slammed',
  'gofish_cap_fourth',
  'gofish_human_wish',
  'gofish_caught_on_line',
  'go_fish_hook_hit',
  'go_fish_hook_miss',
  'poker_slow_roll',
  'poker_bluff_reveal',
  'poker_all_in_sweat',
  'poker_cooler_clash',
  'poker_hero_call',
  'blackjack_dealer_bust',
  'blackjack_natural_21',
  'blackjack_bold_double',
  'blackjack_split_action',
  'blackjack_table_bust',
]);

type TrackedBluffEvent = PostHandBluffEventInput & { actorId?: string };

function cloneTurnTableSnapshot(
  snap: PostHandTurnTableSnapshot,
): PostHandTurnTableSnapshot {
  const rivalHands: Record<string, Card[]> = {};
  for (const [seatId, cards] of Object.entries(snap.rivalHands)) {
    rivalHands[seatId] = cards.map((c) => ({ ...c }));
  }
  let meldsBySeat: Record<string, Card[][]> | undefined;
  if (snap.meldsBySeat) {
    meldsBySeat = {};
    for (const [seatId, melds] of Object.entries(snap.meldsBySeat)) {
      meldsBySeat[seatId] = melds.map((m) => m.map((c) => ({ ...c })));
    }
  }
  let deadwoodBySeat: Record<string, Card[]> | undefined;
  if (snap.deadwoodBySeat) {
    deadwoodBySeat = {};
    for (const [seatId, dw] of Object.entries(snap.deadwoodBySeat)) {
      deadwoodBySeat[seatId] = dw.map((c) => ({ ...c }));
    }
  }
  return {
    humanHand: snap.humanHand.map((c) => ({ ...c })),
    rivalHands,
    ...(snap.discardTop !== undefined
      ? { discardTop: snap.discardTop ? { ...snap.discardTop } : null }
      : {}),
    ...(meldsBySeat ? { meldsBySeat } : {}),
    ...(deadwoodBySeat ? { deadwoodBySeat } : {}),
    ...(snap.layoffCardIds && snap.layoffCardIds.length > 0
      ? { layoffCardIds: [...snap.layoffCardIds] }
      : {}),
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

function sortSnapshotCardsByRank(cards: readonly Card[]): Card[] {
  return [...cards]
    .sort((a, b) =>
      a.rank !== b.rank
        ? a.rank - b.rank
        : ALTERNATING_SUIT_ORDER[a.suit] - ALTERNATING_SUIT_ORDER[b.suit],
    )
    .map((c) => ({ ...c }));
}

function sortSnapshotCardsBySuit(cards: readonly Card[]): Card[] {
  return [...cards]
    .sort((a, b) =>
      ALTERNATING_SUIT_ORDER[a.suit] !== ALTERNATING_SUIT_ORDER[b.suit]
        ? ALTERNATING_SUIT_ORDER[a.suit] - ALTERNATING_SUIT_ORDER[b.suit]
        : a.rank - b.rank,
    )
    .map((c) => ({ ...c }));
}

function sortSnapshotGinCards(cards: readonly Card[]): Card[] {
  return [...cards]
    .sort((a, b) =>
      ginRunOrder(a.rank) !== ginRunOrder(b.rank)
        ? ginRunOrder(a.rank) - ginRunOrder(b.rank)
        : ALTERNATING_SUIT_ORDER[a.suit] - ALTERNATING_SUIT_ORDER[b.suit],
    )
    .map((c) => ({ ...c }));
}

function sortGinMeldCardsForDisplay(cards: readonly Card[]): Card[] {
  const cloned = cards.map((c) => ({ ...c }));
  if (cloned.length <= 1) return cloned;
  const isSameSuit = cloned.every((c) => c.suit === cloned[0].suit);
  if (isSameSuit) {
    return cloned.sort((a, b) => ginRunOrder(a.rank) - ginRunOrder(b.rank));
  }
  return cloned.sort((a, b) =>
    a.rank !== b.rank
      ? ginRunOrder(a.rank) - ginRunOrder(b.rank)
      : ALTERNATING_SUIT_ORDER[a.suit] - ALTERNATING_SUIT_ORDER[b.suit],
  );
}

function mergeSortedGinMeldsWithLayoffs(
  knockerMelds: ReadonlyArray<readonly Card[]>,
  defenderLayoffs: ReadonlyArray<{ card: Card; targetMeldIndex: number }>,
): Card[][] {
  const merged = knockerMelds.map((m) => m.map((c) => ({ ...c })));
  for (const layoff of defenderLayoffs) {
    const target = merged[layoff.targetMeldIndex];
    if (target) {
      target.push({ ...layoff.card });
    } else {
      merged.push([{ ...layoff.card }]);
    }
  }
  return merged.map((m) => sortGinMeldCardsForDisplay(m));
}

interface BroadcastUndoSnapshot {
  handBroadcastHistoryLength: number;
  initialHandTableSnapshot?: PostHandTurnTableSnapshot;
  broadcastHistorySeq: number;
  handBluffLog: TrackedBluffEvent[];
  loggedBluffKeys: string[];
  handWarSpoilsRevealsLength: number;
  heartsMoonWatchEmitted: string[];
  lastCompletedHeartsTrick: LastCompletedTrick | null;
  lastObservedLeaderId: string | null;
  matchPointTensionEmitted: boolean;
  publicHeartsVoidSuits: Record<string, Suit[]>;
}

export class MultiGameController {
  public readonly config: ClubTableConfig;
  private playerName: string;

  // Underlying game engines (strictly 1 active per match)
  private goFishSession: GoFishSession | null = null;
  private goFishBroadcastUndoStack: BroadcastUndoSnapshot[] = [];
  private warState: WarState | null = null;
  private warUndoStack: WarState[] = [];
  private warBroadcastUndoStack: BroadcastUndoSnapshot[] = [];

  private crazyState: CrazyEightsState | null = null;
  private crazyUndoStack: CrazyEightsState[] = [];
  private crazyBroadcastUndoStack: BroadcastUndoSnapshot[] = [];

  private oldMaidState: OldMaidState | null = null;
  private oldMaidUndoStack: OldMaidState[] = [];
  private oldMaidBroadcastUndoStack: BroadcastUndoSnapshot[] = [];

  private ginState: GinRummyState | null = null;
  private ginUndoStack: GinRummyState[] = [];
  private ginBroadcastUndoStack: BroadcastUndoSnapshot[] = [];

  private heartsState: HeartsState | null = null;
  private heartsUndoStack: HeartsState[] = [];
  private heartsBroadcastUndoStack: BroadcastUndoSnapshot[] = [];

  private pokerState: PokerState | null = null;
  private pokerHoleSqueeze = 0;
  private pokerHeroPeekedThisHand = false;
  private pokerRiverSweatProgress = 0;
  private pokerStareDownUsedThisHand = false;
  private activePokerStareDown: PokerStareDownResult | null = null;
  private pendingPokerStareDownRead: {
    seatId: string;
    mascotId: MascotId;
    speakerName: string;
    tellType: PokerStareDownTellType;
    targetHadWeakHand: boolean;
    humanDecision: 'call' | 'fold' | 'raise' | null;
  } | null = null;
  private pokerDossierUnlockNote: PokerDossierUnlockNote | null = null;
  private pokerRabbitHuntResult: PokerRabbitHuntResult | null = null;
  private pokerFlashedBluffResult: PokerFlashedBluffResult | null = null;
  private pokerLastHeroHandRankCategory: string | null = null;
  private pokerLastHeroHandRankStreet: string | null = null;
  private pokerSeatChipSplashStyle = new Map<string, PokerChipSplashStyle>();
  private pokerSeatTailThump = new Set<string>();
  private pokerStareDownSeq = 0;
  private blackjackState: BlackjackState | null = null;
  private blackjackResolvedDealerMascotId: MascotId = 'bramwell';
  private pendingBlackjackSideBetChips = 0;
  private activeBlackjackSideBetResult: BlackjackSideBet21Plus3Result | null = null;
  private blackjackPayoutSeq = 0;
  private lastBlackjackPayoutEvent: {
    seq: number;
    handIndex?: number;
    amount?: number;
    isBlackjack3To2?: boolean;
    seat?: SeatCompass6Max;
    ratio?: '3:2' | '6:5' | '1:1' | 'push' | 'loss';
    netChips?: number;
  } | null = null;
  private pendingBlackjackDoubleReveal: {
    preState: BlackjackState;
    postState: BlackjackState;
    handIndex: number;
    cardId: string;
    doubleCard: Card;
    squeezeProgress: number;
    deferredChipTransfers: ChipTransferEvent[];
    deferredShoeDealCount: number;
  } | null = null;
  private activeRivalAction: { beat: RivalActionBeat; expiresAtMs: number } | null = null;
  private lastChipTransferEvents: ChipTransferEvent[] = [];
  private lastStreetDealEvent: StreetDealEvent | null = null;
  private lastBlackjackShoeDealCount = 0;
  private chipTransferSeq = 0;
  private streetDealSeq = 0;

  // Interactive selection & hint state
  private goFishSelectedRank?: Rank;
  private goFishSelectedTargetId?: string;
  private goFishHookArmed = false;
  private goFishStrictUndoLocked = false;

  private activeHintCaption?: string;
  private activeStructuredHint?: StructuredCoachHint;
  private hintedCardIds = new Set<string>();
  private hintedRank?: Rank;
  private hintedBlindSlot?: number;

  // Hand sorting, persistent manual arrangement, explicit card selection & multi-beat dwell pacing
  private handSortMode: HandSortMode;
  private hasExplicitHandSortOverride = false;
  private customHandOrder: string[] | null = null;
  private customHandOrderHandNumber = 1;
  private explicitSelectedCardId?: string;
  private goFishSelectedCardId?: string;
  private twoStepCardConfirm = false;
  public lastRejection?: RuleRejectionEvent;
  private lastRejectionTimestamp = 0;
  private activeCompletedTrickHold?: CompletedTrickHold;
  private activeWarTieStage?: WarTieStageState;
  private highlightLegalMovesEnabled = true;

  // Living AI deliberation postures & contextual parlor banter
  private readonly banterEngine = new ParlorBanterEngine();
  private banterFrequency: BanterFrequency = 'lively';
  private activeDeliberation: {
    playerId: string;
    posture: PartnerDecisionPosture;
    isHeavy: boolean;
    startedAtMs: number;
    totalThinkMs: number;
    explicitPhase?: RivalThinkingPhase;
    gestureKind?: RivalThinkingGestureKind;
  } | null = null;
  private lastEvaluatedTimingMs = 1300;
  private lastEvaluatedGestureKind: RivalThinkingGestureKind = 'slow_scan';
  private lastCardLandedWatch: { seatId: string; expiresAtMs: number } | null = null;
  private activeReactionPostures = new Map<string, PartnerDecisionPosture>();
  private activeReactionSeqs = new Map<string, number>();
  private activeReactionExpiresAtMs = new Map<string, number>();
  private reactionSeqCounter = 1;
  private activeBanterSlips = new Map<
    string,
    {
      headline: string;
      detail: string;
      tone: 'neutral' | 'positive' | 'warning' | 'celebration';
      isHighDrama?: boolean;
      staggerMs?: number;
    }
  >();
  private lastBanterExpiresAtMs = 0;
  private banterSeedCounter = 17;
  private pendingBanterChimes: AudioEventId[] = [];
  private directorBeatSeq = 0;
  private pendingDirectorBeats: DirectorGameplayBeat[] = [];
  private lastDirectorBeat?: DirectorGameplayBeat;
  private activeSpotlight: { reveal: TableSpotlightReveal; expiresAtMs: number } | null = null;
  private spotlightSeq = 1;
  private oldMaidProwl: { donorId: string; slotIndex: number } | null = null;
  private pendingOldMaidCpuPick: {
    handNumber: number;
    turnNumber: number;
    actorId: string;
    donorId: string;
    donorHandCount: number;
    chosenSlot: number;
  } | null = null;

  // Mobile-First Broadcast Presentation State (Wave 2A — 100% additive & zero-DOM)
  private broadcastPacePreset: BroadcastPacePreset = 'broadcast';
  private broadcastOddsMode: BroadcastOddsMode = 'broadcast';
  private banterMaxLengthMode: BanterMaxLengthMode = 'desktop';
  private humanTempoEmaMs = 1400;
  private readonly banterScheduler = new BanterPriorityScheduler();
  private activeFeltGhostSlip: FeltGhostSlipSpec | null = null;
  private ghostSlipSeq = 0;
  private activeWarSpoilsReveal: WarSpoilsRevealState | null = null;
  private activeWarResolvedChoreography: WarChoreographyState | null = null;
  private microVictorySeq = 0;
  private activeMicroVictory: { beat: MicroVictoryBeat; expiresAtMs: number } | null = null;
  private activeCamaraderie: { reactions: CamaraderieReaction[]; expiresAtMs: number } | null = null;
  private activeRivalryArc: { arc: TableRivalryArc; expiresAtMs: number } | null = null;
  // Session-persistent rivalry memory (persists across startNextHand(), resets only on bootActiveEngine())
  private sessionQueenDumpsByPair = new Map<string, number>();
  private sessionWarStreak: { winnerId: string | null; count: number } = {
    winnerId: null,
    count: 0,
  };
  private sessionHandStreak: { winnerId: string | null; count: number } = {
    winnerId: null,
    count: 0,
  };
  private activeShowdownCallback: PostHandShowdownCallback | null = null;
  private sessionOldMaidTellReads = 0;
  private sessionGoFishStealsByPair = new Map<string, number>();
  private sessionGinSnatchesByActor = new Map<string, number>();
  private sessionPokerThreeBetPairs = new Map<string, number>();
  private sessionPokerBluffCatches = 0;
  private sessionPokerStareDownCooldownHands = 0;
  private sessionPokerCaughtBluffsBySeat = new Map<string, number>();
  private sessionPokerTiltedHandsBySeat = new Map<string, number>();
  private sessionPokerBlindLevel = 1;
  private sessionPokerStakeTierLabel = '';
  private sessionBlackjackWinStreak = 0;
  private sessionBlackjackDealerBustStreak = 0;
  private sessionBlackjackLastBetChips = 25;
  private sessionBlackjackLastSideBetChips = 0;
  private heartsActiveMoonWatcherId: string | null = null;
  private lastNonTiedWarLeaderId: string | null = null;
  private oldMaidTurnProbedTell: {
    donorId: string;
    tellSlotIndex: number;
    isBluff: boolean;
    handNumber: number;
    turnNumber: number;
  } | null = null;
  private warPeelSqueezeProgress = 0;
  private warPotCollectPending = false;
  private warPotCleared = false;
  private lastWarRecycledPlayerIds: string[] = [];
  private activeGoFishHandoverBeat: GoFishHandoverBeat | null = null;
  private activeGinShowdownSequence: GinShowdownSequence | null = null;
  private ginShowdownSourceRef: GinShowdownResult | null = null;
  private lastCompletedHeartsTrick: LastCompletedTrick | null = null;
  private heartsJustBrokenThisBeat = false;
  private publicHeartsVoidSuits: Record<string, Suit[]> = {};
  private activeOldMaidHoverTension: OldMaidHoverTensionSpec | null = null;
  private lastOldMaidHoverBeatAtMs = 0;
  private lastOldMaidHoverKey = '';
  private activeCrazyEightsRecycleBeat: CrazyEightsStockRecycleBeat | null = null;
  private postHandBroadcastSummary: PostHandBroadcastSummary | null = null;
  private initialHandTableSnapshot?: PostHandTurnTableSnapshot;
  private handBroadcastHistory: PostHandHistoryBeatInput[] = [];
  private broadcastHistorySeq = 0;
  private handBluffLog: TrackedBluffEvent[] = [];
  private loggedBluffKeys = new Set<string>();
  private handWarSpoilsReveals: WarSpoilsRevealState[] = [];
  private heartsMoonWatchEmitted = new Set<string>();
  private lastObservedLeaderId: string | null = null;
  private matchPointTensionEmitted = false;
  private lastGoFishAskHadHook = false;
  private lastGoFishCpuAskHadHook = false;
  private emittedClimaxBanterThisStep = false;
  private handWarDoubleWarWon = false;
  private handWarRoyalHeist = false;
  private handCrazyDrawDeflected = false;
  private handOldMaidTellRead = false;
  private handOldMaidFinalStandOffWon = false;
  private handPokerMonsterWon = false;
  private handPokerBluffWon = false;
  private handPokerHeroCall = false;
  private handBlackjackNatural21 = false;
  private handBlackjackDoubleWin = false;
  private handBlackjackSplitSweep = false;

  private beginActionStep(): void {
    this.emittedClimaxBanterThisStep = false;
    this.lastChipTransferEvents = [];
    this.lastStreetDealEvent = null;
    this.lastBlackjackShoeDealCount = 0;
    if (this.handBroadcastHistory.length === 0 && !this.isRoundOrMatchOver()) {
      const canSyncInitial =
        (this.heartsState &&
          this.heartsState.phase === 'playing' &&
          this.heartsState.currentTrick.length === 0 &&
          !this.lastCompletedHeartsTrick) ||
        (this.crazyState &&
          this.crazyState.phase === 'playing' &&
          !this.crazyState.hasDrawnThisTurn) ||
        (this.warState && this.warState.pot.length === 0 && !this.warState.lastDuel) ||
        (this.goFishSession && this.goFishSession.getState().phase === 'awaiting_ask') ||
        (this.oldMaidState && this.oldMaidState.phase === 'playing') ||
        Boolean(this.ginState) ||
        Boolean(this.pokerState) ||
        Boolean(this.blackjackState);
      if (canSyncInitial) {
        this.initialHandTableSnapshot = this.captureCurrentTableSnapshot();
      }
    }
  }

  constructor(rawConfig: ClubTableConfig, playerName = 'You') {
    const def = getGameDef(rawConfig.gameId);
    const validCount = def.supportedPlayerCounts.includes(rawConfig.playerCount)
      ? rawConfig.playerCount
      : def.supportedPlayerCounts[0];
    const opponents = ensureOpponentCount(rawConfig.opponents, validCount - 1);

    this.config = {
      ...rawConfig,
      playerCount: validCount,
      opponents,
    };
    this.playerName = playerName;
    this.banterSeedCounter = createGameRng(rawConfig.seed, 0xba47e7).getState() || 17;
    this.handSortMode = defaultHandSortModeForGame(this.config.gameId);
    this.bootActiveEngine();
  }

  private resetBroadcastHandState(): void {
    this.banterScheduler.clear();
    this.activeFeltGhostSlip = null;
    this.activeSpotlight = null;
    this.activeWarSpoilsReveal = null;
    this.activeWarResolvedChoreography = null;
    this.activeMicroVictory = null;
    this.activeCamaraderie = null;
    this.activeRivalryArc = null;
    this.oldMaidTurnProbedTell = null;
    this.warPeelSqueezeProgress = 0;
    this.warPotCollectPending = false;
    this.warPotCleared = false;
    this.lastWarRecycledPlayerIds = [];
    this.activeGoFishHandoverBeat = null;
    this.activeGinShowdownSequence = null;
    this.ginShowdownSourceRef = null;
    this.lastCompletedHeartsTrick = null;
    this.heartsJustBrokenThisBeat = false;
    this.publicHeartsVoidSuits = {};
    this.activeOldMaidHoverTension = null;
    this.lastOldMaidHoverBeatAtMs = 0;
    this.lastOldMaidHoverKey = '';
    this.activeCrazyEightsRecycleBeat = null;
    this.postHandBroadcastSummary = null;
    this.activeShowdownCallback = null;
    this.initialHandTableSnapshot = undefined;
    this.handBroadcastHistory = [];
    this.broadcastHistorySeq = 0;
    this.handBluffLog = [];
    this.loggedBluffKeys.clear();
    this.handWarSpoilsReveals = [];
    this.heartsMoonWatchEmitted.clear();
    this.heartsActiveMoonWatcherId = null;
    this.lastNonTiedWarLeaderId = null;
    this.lastObservedLeaderId = null;
    this.matchPointTensionEmitted = false;
    this.lastGoFishAskHadHook = false;
    this.lastGoFishCpuAskHadHook = false;
    this.emittedClimaxBanterThisStep = false;
    this.handWarDoubleWarWon = false;
    this.handWarRoyalHeist = false;
    this.handCrazyDrawDeflected = false;
    this.handOldMaidTellRead = false;
    this.handOldMaidFinalStandOffWon = false;
    this.handPokerMonsterWon = false;
    this.handPokerBluffWon = false;
    this.handPokerHeroCall = false;
    this.handBlackjackNatural21 = false;
    this.handBlackjackDoubleWin = false;
    this.handBlackjackSplitSweep = false;
    this.activeRivalAction = null;
    this.pokerHoleSqueeze = 0;
    this.pokerHeroPeekedThisHand = false;
    this.pokerRiverSweatProgress = 0;
    this.pokerStareDownUsedThisHand = false;
    this.activePokerStareDown = null;
    this.pendingPokerStareDownRead = null;
    this.pokerDossierUnlockNote = null;
    this.pokerRabbitHuntResult = null;
    this.pokerFlashedBluffResult = null;
    this.pokerLastHeroHandRankCategory = null;
    this.pokerLastHeroHandRankStreet = null;
    this.pokerSeatChipSplashStyle.clear();
    this.pokerSeatTailThump.clear();
    this.activeBlackjackSideBetResult = null;
    this.lastBlackjackPayoutEvent = null;
    this.pendingBlackjackDoubleReveal = null;
    this.lastChipTransferEvents = [];
    this.lastStreetDealEvent = null;
    this.lastBlackjackShoeDealCount = 0;
    this.goFishBroadcastUndoStack = [];
    this.warBroadcastUndoStack = [];
    this.crazyBroadcastUndoStack = [];
    this.oldMaidBroadcastUndoStack = [];
    this.ginBroadcastUndoStack = [];
    this.heartsBroadcastUndoStack = [];
  }

  private captureBroadcastUndoSnapshot(): BroadcastUndoSnapshot {
    const publicVoidCopy: Record<string, Suit[]> = {};
    for (const [seatId, suits] of Object.entries(this.publicHeartsVoidSuits)) {
      if (suits.length > 0) {
        publicVoidCopy[seatId] = [...suits];
      }
    }
    return {
      // handBroadcastHistory & handWarSpoilsReveals are strictly append-only and never mutated in place:
      // recording lengths keeps undo snapshots O(1) instead of O(N^2) on long Classic War / Crazy Eights hands!
      handBroadcastHistoryLength: this.handBroadcastHistory.length,
      initialHandTableSnapshot: this.initialHandTableSnapshot,
      broadcastHistorySeq: this.broadcastHistorySeq,
      handBluffLog: this.handBluffLog.map((b) => ({ ...b })),
      loggedBluffKeys: [...this.loggedBluffKeys],
      handWarSpoilsRevealsLength: this.handWarSpoilsReveals.length,
      heartsMoonWatchEmitted: [...this.heartsMoonWatchEmitted],
      lastCompletedHeartsTrick: this.lastCompletedHeartsTrick
        ? {
            ...this.lastCompletedHeartsTrick,
            cards: this.lastCompletedHeartsTrick.cards.map((entry) => ({
              ...entry,
              card: { ...entry.card },
            })),
          }
        : null,
      lastObservedLeaderId: this.lastObservedLeaderId,
      matchPointTensionEmitted: this.matchPointTensionEmitted,
      publicHeartsVoidSuits: publicVoidCopy,
    };
  }

  private restoreBroadcastUndoSnapshot(snap: BroadcastUndoSnapshot | undefined): void {
    if (!snap) return;
    if (this.handBroadcastHistory.length > snap.handBroadcastHistoryLength) {
      this.handBroadcastHistory.length = snap.handBroadcastHistoryLength;
    }
    this.initialHandTableSnapshot = snap.initialHandTableSnapshot;
    this.broadcastHistorySeq = snap.broadcastHistorySeq;
    this.handBluffLog = snap.handBluffLog.map((b) => ({ ...b }));
    this.loggedBluffKeys = new Set(snap.loggedBluffKeys);
    if (this.handWarSpoilsReveals.length > snap.handWarSpoilsRevealsLength) {
      this.handWarSpoilsReveals.length = snap.handWarSpoilsRevealsLength;
    }
    this.heartsMoonWatchEmitted = new Set(snap.heartsMoonWatchEmitted);
    this.lastCompletedHeartsTrick = snap.lastCompletedHeartsTrick
      ? {
          ...snap.lastCompletedHeartsTrick,
          cards: snap.lastCompletedHeartsTrick.cards.map((entry) => ({
            ...entry,
            card: { ...entry.card },
          })),
        }
      : null;
    this.lastObservedLeaderId = snap.lastObservedLeaderId;
    this.matchPointTensionEmitted = snap.matchPointTensionEmitted;
    this.publicHeartsVoidSuits = {};
    for (const [seatId, suits] of Object.entries(snap.publicHeartsVoidSuits)) {
      if (suits.length > 0) {
        this.publicHeartsVoidSuits[seatId] = [...suits];
      }
    }
  }

  private pushWarUndoSnapshot(): void {
    if (!this.warState) return;
    this.warUndoStack.push(structuredClone(this.warState));
    this.warBroadcastUndoStack.push(this.captureBroadcastUndoSnapshot());
  }

  private clearWarUndoStack(): void {
    this.warUndoStack = [];
    this.warBroadcastUndoStack = [];
  }

  private pushCrazyUndoSnapshot(): void {
    if (!this.crazyState) return;
    this.crazyUndoStack.push(structuredClone(this.crazyState));
    this.crazyBroadcastUndoStack.push(this.captureBroadcastUndoSnapshot());
  }

  private clearCrazyUndoStack(): void {
    this.crazyUndoStack = [];
    this.crazyBroadcastUndoStack = [];
  }

  private pushOldMaidUndoSnapshot(prevState?: OldMaidState): void {
    const stateToSave = prevState ?? (this.oldMaidState ? structuredClone(this.oldMaidState) : null);
    if (!stateToSave) return;
    this.oldMaidUndoStack.push(stateToSave);
    this.oldMaidBroadcastUndoStack.push(this.captureBroadcastUndoSnapshot());
  }

  private clearOldMaidUndoStack(): void {
    this.oldMaidUndoStack = [];
    this.oldMaidBroadcastUndoStack = [];
  }

  private pushGinUndoSnapshot(): void {
    if (!this.ginState) return;
    this.ginUndoStack.push(structuredClone(this.ginState));
    this.ginBroadcastUndoStack.push(this.captureBroadcastUndoSnapshot());
  }

  private clearGinUndoStack(): void {
    this.ginUndoStack = [];
    this.ginBroadcastUndoStack = [];
  }

  private pushHeartsUndoSnapshot(): void {
    if (!this.heartsState) return;
    this.heartsUndoStack.push(structuredClone(this.heartsState));
    this.heartsBroadcastUndoStack.push(this.captureBroadcastUndoSnapshot());
  }

  private clearHeartsUndoStack(): void {
    this.heartsUndoStack = [];
    this.heartsBroadcastUndoStack = [];
  }

  private static normalizeVariantToken(raw: string | undefined): string {
    return (raw ?? '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');
  }

  private static resolveGoFishPreset(variantId: string | undefined): 'classic' | 'club' {
    const token = MultiGameController.normalizeVariantToken(variantId);
    if (token === 'club' || token === 'club_trios' || token === 'trios' || token.includes('club')) {
      return 'club';
    }
    return 'classic';
  }

  private static resolveWarMode(variantId: string | undefined): WarMode {
    const token = MultiGameController.normalizeVariantToken(variantId);
    if (
      token === 'tactical' ||
      token === 'tactical_3' ||
      token === '3_card' ||
      token === '3_card_hand' ||
      token.includes('tactical') ||
      token.includes('3_card')
    ) {
      return 'tactical';
    }
    if (
      token === 'blitz' ||
      token === 'blitz_26' ||
      token === 'blitz26' ||
      token.includes('blitz')
    ) {
      return 'blitz';
    }
    return 'classic';
  }

  private static resolveCrazyEightsMode(variantId: string | undefined): CrazyEightsMode {
    const token = MultiGameController.normalizeVariantToken(variantId);
    if (
      token === 'countdown_club' ||
      token === 'standard' ||
      token === 'action_club' ||
      token.includes('countdown') ||
      token.includes('action')
    ) {
      return 'countdown_club';
    }
    return 'classic';
  }

  private static resolveOldMaidMode(variantId: string | undefined): OldMaidMode {
    const token = MultiGameController.normalizeVariantToken(variantId);
    if (token === 'tell_hunter' || token === 'tellhunter' || token.includes('tell')) {
      return 'tell_hunter';
    }
    return 'classic';
  }

  private static resolveGinRummyMode(variantId: string | undefined): GinRummyMode {
    const token = MultiGameController.normalizeVariantToken(variantId);
    if (token === 'oklahoma' || token.includes('oklahoma')) {
      return 'oklahoma';
    }
    return 'standard';
  }

  private static resolveHeartsMode(variantId: string | undefined): HeartsMode {
    const token = MultiGameController.normalizeVariantToken(variantId);
    if (token === 'jack_diamonds' || token.includes('jack')) {
      return 'jack_diamonds';
    }
    return 'classic';
  }

  private static resolvePokerVariant(
    variantId: string | undefined,
  ): 'no_limit_club' | 'turbo_blinds' | 'heads_up_duel' {
    const token = MultiGameController.normalizeVariantToken(variantId);
    if (token === 'turbo_blinds' || token.includes('turbo')) return 'turbo_blinds';
    if (token === 'heads_up_duel' || token.includes('heads_up') || token.includes('duel')) {
      return 'heads_up_duel';
    }
    return 'no_limit_club';
  }

  private static resolveBlackjackVariant(
    variantId: string | undefined,
  ): 'vegas_3_2' | 'single_deck' | 'high_roller_6deck' {
    const token = MultiGameController.normalizeVariantToken(variantId);
    if (token === 'single_deck' || token.includes('single')) return 'single_deck';
    if (token === 'high_roller_6deck' || token.includes('high_roller')) return 'high_roller_6deck';
    return 'vegas_3_2';
  }

  private bootActiveEngine(): void {
    this.goFishSession = null;
    this.warState = null;
    this.crazyState = null;
    this.oldMaidState = null;
    this.ginState = null;
    this.heartsState = null;
    this.pokerState = null;
    this.blackjackState = null;
    this.sessionQueenDumpsByPair.clear();
    this.sessionWarStreak = { winnerId: null, count: 0 };
    this.sessionHandStreak = { winnerId: null, count: 0 };
    this.sessionOldMaidTellReads = 0;
    this.sessionGoFishStealsByPair.clear();
    this.sessionGinSnatchesByActor.clear();
    this.sessionPokerThreeBetPairs.clear();
    this.sessionPokerBluffCatches = 0;
    this.sessionPokerStareDownCooldownHands = 0;
    this.sessionPokerCaughtBluffsBySeat.clear();
    this.sessionPokerTiltedHandsBySeat.clear();
    this.sessionPokerBlindLevel = 1;
    this.sessionPokerStakeTierLabel = '';
    this.sessionBlackjackWinStreak = 0;
    this.sessionBlackjackDealerBustStreak = 0;
    this.sessionBlackjackLastBetChips = 25;
    this.sessionBlackjackLastSideBetChips = 0;
    this.pendingBlackjackSideBetChips = 0;
    this.resetBroadcastHandState();
    const c = this.config;
    if (c.gameId === 'go_fish') {
      const gfCfg: GoFishConfig = {
        rulePreset: MultiGameController.resolveGoFishPreset(c.variantId),
        playerCount: (c.playerCount === 3 ? 3 : 2) as 2 | 3,
        opponents: c.opponents.slice(0, c.playerCount === 3 ? 2 : 1),
        difficulty: c.difficulty,
        targetMode: c.targetMode,
        autoPond: c.autoPond,
        worldId: c.worldId,
        deckId: c.deckId,
        jumboIndex: c.jumboIndex,
        seed: c.seed,
        isDailyChallenge: c.isDailyChallenge,
        interactiveHuman: Boolean(c.interactiveTableMode),
      };
      this.goFishSession = new GoFishSession(gfCfg, this.playerName);
      this.syncGoFishSelections();
    } else if (c.gameId === 'classic_war') {
      const mode: WarMode = MultiGameController.resolveWarMode(c.variantId);
      this.warState = createInitialWarState(
        {
          mode,
          opponent: c.opponents[0],
          difficulty: c.difficulty,
          warTieBurnCount: c.houseRules?.warTieBurnCount,
          seed: c.seed,
        },
        this.playerName,
      );
    } else if (c.gameId === 'crazy_eights') {
      const mode: CrazyEightsMode = MultiGameController.resolveCrazyEightsMode(c.variantId);
      const c8Count = Math.min(4, Math.max(2, c.playerCount)) as 2 | 3 | 4;
      this.crazyState = createInitialCrazyEightsState(
        {
          mode,
          playerCount: c8Count,
          opponents: c.opponents.slice(0, c8Count - 1),
          difficulty: c.difficulty,
          targetMode: c.targetMode,
          drawLimit: c.houseRules?.crazyEightsDrawLimit,
          seed: c.seed,
        },
        this.playerName,
      );
    } else if (c.gameId === 'old_maid') {
      const mode: OldMaidMode = MultiGameController.resolveOldMaidMode(c.variantId);
      const omCount = Math.min(4, Math.max(2, c.playerCount)) as 2 | 3 | 4;
      this.oldMaidState = createInitialOldMaidState(
        {
          mode,
          playerCount: omCount,
          opponents: c.opponents.slice(0, omCount - 1),
          difficulty: c.difficulty,
          targetMode: c.targetMode,
          manualHumanPairs: Boolean(c.interactiveTableMode),
          seed: c.seed,
        },
        this.playerName,
      );
    } else if (c.gameId === 'gin_rummy') {
      const mode: GinRummyMode = MultiGameController.resolveGinRummyMode(c.variantId);
      this.ginState = createInitialGinRummyState(
        {
          mode,
          opponent: c.opponents[0],
          difficulty: c.difficulty,
          targetMode: c.targetMode,
          straightGinOnly: c.houseRules?.ginStraightOnly,
          seed: c.seed,
        },
        this.playerName,
      );
    } else if (c.gameId === 'hearts') {
      const mode: HeartsMode = MultiGameController.resolveHeartsMode(c.variantId);
      const opps = ensureOpponentCount(c.opponents, 3) as [MascotId, MascotId, MascotId];
      this.heartsState = createInitialHeartsState(
        {
          mode,
          opponents: opps,
          difficulty: c.difficulty,
          targetMode: c.targetMode,
          heartsQueenBreaks: c.houseRules?.heartsQueenBreaks,
          heartsPassing: c.houseRules?.heartsPassing,
          seed: c.seed,
        },
        this.playerName,
      );
    } else if (c.gameId === 'poker_holdem') {
      const pokerVariant = MultiGameController.resolvePokerVariant(c.variantId);
      const pc: PokerPlayerCount =
        pokerVariant === 'heads_up_duel'
          ? 2
          : (Math.min(6, Math.max(2, c.playerCount)) as PokerPlayerCount);
      const canonWorld = resolveWorldId(c.worldId);
      let smallBlind = 25;
      let bigBlind = 50;
      let ante = 0;
      let startingStack = 2500;
      let tierLabel = 'Pullman Mid-Stakes · $25/$50';

      if (pokerVariant === 'turbo_blinds') {
        smallBlind = 15;
        bigBlind = 30;
        ante = c.houseRules?.pokerAntes === false ? 0 : 5;
        startingStack = c.targetMode === 'quick' ? 600 : c.targetMode === 'grand' ? 2500 : 1000;
        tierLabel = 'Turbo Sit-and-Go · Lv 1';
      } else if (canonWorld === 'park_bench' || canonWorld === 'kitchen_morning') {
        smallBlind = 5;
        bigBlind = 10;
        ante = c.houseRules?.pokerAntes ? 2 : 0;
        startingStack = c.targetMode === 'quick' ? 300 : c.targetMode === 'grand' ? 1000 : 500;
        tierLabel =
          canonWorld === 'park_bench' ? 'Park Casual · $5/$10' : 'Kitchen Casual · $5/$10';
      } else if (canonWorld === 'velvet_club') {
        smallBlind = 100;
        bigBlind = 200;
        ante = c.houseRules?.pokerAntes ? 25 : 0;
        startingStack = c.targetMode === 'quick' ? 6000 : c.targetMode === 'grand' ? 20000 : 10000;
        tierLabel = 'Velvet High-Stakes · $100/$200';
      } else {
        smallBlind = 25;
        bigBlind = 50;
        ante = c.houseRules?.pokerAntes ? 5 : 0;
        startingStack = c.targetMode === 'quick' ? 1500 : c.targetMode === 'grand' ? 5000 : 2500;
        tierLabel =
          canonWorld === 'aquarium_slate'
            ? 'Aquarium Mid-Stakes · $25/$50'
            : canonWorld === 'conservatory_hearth'
              ? 'Conservatory Club · $25/$50'
              : 'Pullman Mid-Stakes · $25/$50';
      }
      this.sessionPokerBlindLevel = 1;
      this.sessionPokerStakeTierLabel = tierLabel;

      const opps = ensureOpponentCount(
        c.opponents.length > 0 ? c.opponents : DEFAULT_POKER_OPPONENTS,
        pc - 1,
      );
      const minCarryStack = bigBlind * 10;
      const carriedPokerChips =
        typeof c.startingBankroll === 'number' &&
        Number.isFinite(c.startingBankroll) &&
        Math.floor(c.startingBankroll) >= minCarryStack
          ? Math.floor(c.startingBankroll)
          : undefined;
      this.pokerState = createInitialPokerState(
        {
          playerCount: pc,
          opponents: opps,
          difficulty: c.difficulty,
          smallBlind,
          bigBlind,
          ante,
          startingStack,
          ...(carriedPokerChips !== undefined
            ? {
                startingStacks: [
                  carriedPokerChips,
                  ...Array.from({ length: pc - 1 }, () => startingStack),
                ],
              }
            : {}),
          pacePreset: this.broadcastPacePreset,
          autoRunout: false,
          seed: c.seed,
        },
        this.playerName,
      );
    } else if (c.gameId === 'blackjack') {
      const bjVariant = MultiGameController.resolveBlackjackVariant(c.variantId);
      const deckCount: BlackjackDeckCount = bjVariant === 'single_deck' ? 1 : 6;
      const minBet = bjVariant === 'high_roller_6deck' ? 25 : 5;
      const maxBet = bjVariant === 'single_deck' ? 250 : 500;
      const defaultBet = bjVariant === 'high_roller_6deck' ? 50 : 25;
      this.sessionBlackjackLastBetChips = defaultBet;
      this.sessionBlackjackLastSideBetChips = 0;
      this.pendingBlackjackSideBetChips = 0;
      const defaultBjBankroll =
        c.targetMode === 'quick' ? 500 : c.targetMode === 'grand' ? 2500 : 1000;
      const startingBankroll =
        typeof c.startingBankroll === 'number' &&
        Number.isFinite(c.startingBankroll) &&
        Math.floor(c.startingBankroll) >= minBet
          ? Math.floor(c.startingBankroll)
          : defaultBjBankroll;
      const tablemateCount = Math.max(0, Math.min(3, c.playerCount - 1));
      const initialOpponents = ensureOpponentCount(c.opponents, tablemateCount);
      const chosenDealer: MascotId =
        c.houseRules?.blackjackDealerMascotId ??
        DEFAULT_BLACKJACK_DEALER_ORDER.find((m) => !initialOpponents.includes(m)) ??
        'bramwell';
      this.blackjackResolvedDealerMascotId = chosenDealer;
      const tablemates = ensureOpponentCount(c.opponents, tablemateCount, [chosenDealer]);
      this.blackjackState = createBlackjackState({
        deckCount,
        ruleSet: c.houseRules?.blackjackDealerHitsSoft17 ? 'h17' : 's17',
        payoutRatio: c.houseRules?.blackjackPayout ?? '3:2',
        allowDoubleAfterSplit: true,
        allowLateSurrender: c.houseRules?.blackjackLateSurrender ?? true,
        tablemates,
        difficulty: c.difficulty,
        pacePreset: this.broadcastPacePreset,
        minBet,
        maxBet,
        defaultBet,
        startingBankroll,
        humanName: this.playerName,
        seed: c.seed,
      });
    }
    this.initialHandTableSnapshot = this.captureCurrentTableSnapshot();
    this.triggerOpeningWaveSpotlightIfAny();
    this.directorBeatSeq += 1;
    this.pendingDirectorBeats = [];
    this.lastDirectorBeat = {
      id: `beat-${this.directorBeatSeq}`,
      seq: this.directorBeatSeq,
      kind: 'hand_deal_shuffle',
      actorCompass: 'south',
      intensity: 'normal',
      timestamp: Date.now(),
    };
  }

  public setOldMaidProwlSlot(donorId: string | null, slotIndex = 0): void {
    if (!donorId) {
      this.oldMaidProwl = null;
      return;
    }
    this.oldMaidProwl = { donorId, slotIndex: Math.max(0, Math.round(slotIndex)) };
  }

  public getOldMaidCpuPreviewTarget(): { donorId: string; donorHandCount: number; chosenSlot: number } | null {
    if (!this.oldMaidState || !this.isCpuTurn()) return null;
    const st = this.oldMaidState;
    const actor = st.players[st.activePlayerIndex];
    const donorIdx = getDonorIndex(st.players, st.activePlayerIndex);
    const donor = donorIdx >= 0 ? st.players[donorIdx] : undefined;
    if (!actor || !donor || donor.hand.length <= 0) return null;

    if (
      this.pendingOldMaidCpuPick &&
      this.pendingOldMaidCpuPick.handNumber === st.handNumber &&
      this.pendingOldMaidCpuPick.turnNumber === st.turnNumber &&
      this.pendingOldMaidCpuPick.actorId === actor.id &&
      this.pendingOldMaidCpuPick.donorId === donor.id &&
      this.pendingOldMaidCpuPick.donorHandCount === donor.hand.length
    ) {
      return {
        donorId: donor.id,
        donorHandCount: donor.hand.length,
        chosenSlot: this.pendingOldMaidCpuPick.chosenSlot,
      };
    }

    const rng = createGameRng(st.config.seed, st.handNumber, st.turnNumber, 0x01d9);
    const chosenSlot = Math.max(
      0,
      Math.min(donor.hand.length - 1, chooseOldMaidCpuSlot(toOldMaidCpuPublicView(st), rng)),
    );
    this.pendingOldMaidCpuPick = {
      handNumber: st.handNumber,
      turnNumber: st.turnNumber,
      actorId: actor.id,
      donorId: donor.id,
      donorHandCount: donor.hand.length,
      chosenSlot,
    };
    return {
      donorId: donor.id,
      donorHandCount: donor.hand.length,
      chosenSlot,
    };
  }

  private setSpotlightReveal(
    spec: Omit<TableSpotlightReveal, 'id'>,
    ttlMs = 2400,
  ): void {
    this.spotlightSeq += 1;
    this.activeSpotlight = {
      reveal: {
        ...spec,
        id: `spot-${this.spotlightSeq}`,
        cards: spec.cards.map((c) => ({ ...c })),
      },
      expiresAtMs: Date.now() + ttlMs,
    };
  }

  public clearActiveSpotlight(): void {
    this.activeSpotlight = null;
  }

  private triggerOpeningWaveSpotlightIfAny(): void {
    this.oldMaidProwl = null;
    this.pendingOldMaidCpuPick = null;
    this.activeSpotlight = null;
  }

  private pushDirectorBeat(
    beat: Omit<DirectorGameplayBeat, 'seq' | 'id' | 'timestamp'>,
  ): DirectorGameplayBeat {
    this.directorBeatSeq += 1;
    const full: DirectorGameplayBeat = {
      ...beat,
      seq: this.directorBeatSeq,
      id: `beat-${this.directorBeatSeq}`,
      timestamp: Date.now(),
    };
    this.lastDirectorBeat = full;
    this.pendingDirectorBeats.push(full);
    if (
      full.actorId &&
      full.phase !== 'pre_reveal' &&
      full.kind !== 'gofish_hook_armed' &&
      full.kind !== 'war_tie_buildup' &&
      full.kind !== 'hearts_moon_watch'
    ) {
      this.lastCardLandedWatch = {
        seatId: full.actorId,
        expiresAtMs: (full.timestamp ?? Date.now()) + 2200,
      };
    }
    return full;
  }

  private drainDirectorBeats(): DirectorGameplayBeat[] | undefined {
    if (this.pendingDirectorBeats.length === 0) return undefined;
    const out = [...this.pendingDirectorBeats];
    this.pendingDirectorBeats = [];
    return out;
  }

  private queueBanterChime(mascotId: MascotId | undefined): void {
    if (!mascotId) return;
    const ev = getMascotDef(mascotId).audioEvent;
    if (ev && !this.pendingBanterChimes.includes(ev)) {
      this.pendingBanterChimes.push(ev);
    }
  }

  private drainBanterChimes(audioEvents: AudioEventId[]): AudioEventId[] {
    if (this.pendingBanterChimes.length === 0) return audioEvents;
    const out = [...audioEvents];
    for (const chime of this.pendingBanterChimes) {
      if (!out.includes(chime)) {
        out.push(chime);
      }
    }
    this.pendingBanterChimes = [];
    return out;
  }

  private getCurrentBroadcastTurnSeq(): number {
    if (this.goFishSession) return this.goFishSession.getState().turnNumber;
    if (this.warState) return this.warState.roundNumber;
    if (this.crazyState) return this.crazyState.turnNumber;
    if (this.oldMaidState) return this.oldMaidState.turnNumber;
    if (this.ginState) return this.ginState.turnNumber;
    if (this.heartsState) return this.heartsState.trickNumber * 4 + this.heartsState.currentTrick.length;
    if (this.pokerState) return Math.max(1, this.pokerState.history.length);
    if (this.blackjackState) return Math.max(1, this.blackjackState.history.length);
    return 1;
  }

  private isBlockedByActiveBanter(priority: BanterPriorityTier, now: number): boolean {
    const active = this.banterScheduler.getActiveState();
    if (!active || now >= active.untilMs) return false;
    const rank = (p: BanterPriorityTier): number => (p === 'P0' ? 3 : p === 'P1' ? 2 : 1);
    return rank(priority) <= rank(active.priority);
  }

  private resolveEffectiveBanterMode(requested?: BanterMaxLengthMode): BanterMaxLengthMode {
    if (this.banterMaxLengthMode === 'mobile_active') return 'mobile_active';
    return requested ?? this.banterMaxLengthMode;
  }

  private sanitizeBanterHeadlineForMode(headline: string, mode: BanterMaxLengthMode): string {
    if (mode !== 'mobile_active') return headline;
    return clampMobileBanterText(headline);
  }

  private resolveActualHandWinnerId(): string | null {
    if (this.heartsState) {
      const st = this.heartsState;
      if (st.moonShooterId) return st.moonShooterId;
      const minHandPts = Math.min(...st.players.map((p) => p.handPoints));
      const lowSeats = st.players.filter((p) => p.handPoints === minHandPts);
      if (lowSeats.length === 1) return lowSeats[0].id;
      if (lowSeats.some((p) => p.isHuman)) return null;
      return lowSeats[0]?.id ?? null;
    }

    if (this.crazyState) {
      const st = this.crazyState;
      const winEv = [...st.history].reverse().find((e) => e.kind === 'hand_win');
      if (
        winEv &&
        (winEv.count === 0 ||
          winEv.message.toLowerCase().includes('draw'))
      ) {
        return null;
      }
      const clearer = st.players.find((p) => p.hand.length === 0);
      if (clearer) return clearer.id;
      return winEv?.actorId ?? null;
    }

    if (this.ginState) {
      const sd = this.ginState.showdown;
      if (!sd || sd.outcome === 'wall_draw') return null;
      return sd.winnerId ?? null;
    }

    if (this.oldMaidState) {
      const st = this.oldMaidState;
      const loserId = st.oldMaidLoserId;
      if (!loserId) return null;
      if (loserId !== 'human') {
        return 'human';
      }
      const nonLosers = st.players
        .filter((p) => p.id !== loserId)
        .sort(
          (a, b) =>
            (a.safeOrder ?? 99) - (b.safeOrder ?? 99) ||
            b.pairsCount - a.pairsCount,
        );
      return nonLosers[0]?.id ?? null;
    }

    if (this.goFishSession) {
      const st = this.goFishSession.getState();
      const handEarned = new Map<string, number>();
      for (const p of st.players) handEarned.set(p.id, 0);
      for (const ev of st.history) {
        if (ev.handNumber !== st.handNumber) continue;
        if (ev.kind === 'hook_loss' && ev.targetId) {
          handEarned.set(ev.targetId, (handEarned.get(ev.targetId) ?? 0) + ev.pointsDelta);
        } else if (ev.pointsDelta > 0) {
          handEarned.set(ev.actorId, (handEarned.get(ev.actorId) ?? 0) + ev.pointsDelta);
        }
      }
      const maxPts = Math.max(...st.players.map((p) => handEarned.get(p.id) ?? 0));
      const top = st.players.filter((p) => (handEarned.get(p.id) ?? 0) === maxPts);
      if (top.length === 1) return top[0].id;
      if (top.some((p) => p.isHuman)) return null;
      return top[0]?.id ?? null;
    }

    if (this.warState) {
      const humanCards = getTotalWarCards(this.warState.players[0]);
      const cpuCards = getTotalWarCards(this.warState.players[1]);
      if (humanCards === cpuCards) return null;
      return humanCards > cpuCards ? 'human' : this.warState.players[1].id;
    }

    if (this.pokerState) {
      const winners = this.pokerState.postHandXRay?.winnerSeatIds ?? [];
      if (winners.length === 1) return winners[0];
      if (winners.length > 1) {
        return winners.includes('human') ? null : winners[0];
      }
      const wonSeats = this.pokerState.seats.filter((s) => s.wonChipsThisHand > 0);
      if (wonSeats.length === 1) return wonSeats[0].id;
      return null;
    }

    if (this.blackjackState) {
      const st = this.blackjackState;
      const net =
        st.humanHands.reduce((acc, h) => acc + (h.netPayoutChips ?? 0), 0) +
        st.humanInsuranceNetPayoutChips;
      if (net > 0) return 'human';
      if (net < 0) return 'dealer';
      return null;
    }

    return null;
  }

  private resolveActualMatchWinnerId(summary: UniversalPostHandSummary): string | null {
    if (this.warState) {
      const humanCards = getTotalWarCards(this.warState.players[0]);
      const cpuCards = getTotalWarCards(this.warState.players[1]);
      if (humanCards === cpuCards) return null;
      return humanCards > cpuCards ? 'human' : this.warState.players[1].id;
    }
    if (this.oldMaidState?.winnerId) {
      return this.oldMaidState.winnerId;
    }
    return summary.winnerId || null;
  }

  private maybeEmitEndOfHandBanterAndBeat(wasRoundOverBefore: boolean): void {
    if (wasRoundOverBefore || !this.isRoundOrMatchOver()) return;
    const climaxAlreadyEmitted = this.emittedClimaxBanterThisStep;
    this.emittedClimaxBanterThisStep = false;

    // Immediately capture any final pending tell bluff & prepare lazy PostHandBroadcastSummary + Gin Showdown
    this.recordOldMaidBluffIfPresent();
    this.invalidatePostHandSummaryAndSyncGinShowdown();
    this.activeOldMaidHoverTension = null;
    if (this.goFishSession) {
      this.activeGoFishHandoverBeat = null;
      this.activeFeltGhostSlip = null;
    }

    const summary = this.getPostHandSummary();
    const rivals = this.getSeatedRivalSummaries();
    if (rivals.length === 0) {
      this.banterScheduler.clear();
      const hasClimax = this.pendingDirectorBeats.some(
        (b) => b.kind === 'blackjack_natural_21' || b.kind === 'blackjack_dealer_peek_suspense',
      );
      if (!hasClimax) {
        this.pushDirectorBeat({
          kind: 'hand_showdown_start',
          phase: 'post_reveal',
          actorId: summary.winnerId,
          actorCompass: summary.winnerId === 'human' ? 'south' : 'north',
          intensity: 'dramatic',
        });
      }
      return;
    }

    const handWinnerId = this.resolveActualHandWinnerId();
    const matchWinnerId = summary.isMatchOver
      ? this.resolveActualMatchWinnerId(summary)
      : null;
    const effectiveWinnerId = summary.isMatchOver ? matchWinnerId : handWinnerId;
    const isDraw = effectiveWinnerId === null;
    const humanWon = effectiveWinnerId === 'human';

    if (effectiveWinnerId) {
      if (this.sessionHandStreak.winnerId === effectiveWinnerId) {
        this.sessionHandStreak.count += 1;
      } else {
        this.sessionHandStreak = { winnerId: effectiveWinnerId, count: 1 };
      }
    }

    const moonShooterId = this.heartsState?.moonShooterId;
    const oldMaidLoserId = this.oldMaidState?.oldMaidLoserId;

    // Pick speaker with accurate POV:
    // - On Hearts Moon Shot (non-match-over): a non-shooter rival reacts to the 26-pt Moon Shot!
    // - On Old Maid hand_over / match_over: the Q♠ loser NEVER fires winner/escape banter —
    //   a caught CPU fires 'old_maid_caught' (caught_groan) and winners fire relief/victory!
    // - On Human win: a losing rival speaks ('hand_loss_groan' / 'match_bust')!
    // - On CPU win: the winning rival speaks ('hand_win_celebration' / 'match_win')!
    let speaker = rivals[0];
    if (moonShooterId && !summary.isMatchOver) {
      speaker =
        rivals.find((r) => r.playerId !== moonShooterId) ?? rivals[0];
      if (moonShooterId !== 'human') {
        this.triggerPartnerReaction(moonShooterId, 'celebrate_nod', 2400);
      }
    } else if (oldMaidLoserId && oldMaidLoserId !== 'human') {
      if (!summary.isMatchOver || humanWon || effectiveWinnerId === oldMaidLoserId) {
        speaker = rivals.find((r) => r.playerId === oldMaidLoserId) ?? rivals[0];
      } else {
        const safeMatchWinner =
          (effectiveWinnerId
            ? rivals.find((r) => r.playerId === effectiveWinnerId && r.playerId !== oldMaidLoserId)
            : undefined) ?? rivals.find((r) => r.playerId === oldMaidLoserId);
        speaker = safeMatchWinner ?? rivals[0];
        if (speaker.playerId !== oldMaidLoserId) {
          this.triggerPartnerReaction(oldMaidLoserId, 'caught_groan', 2400);
        }
      }
    } else if (oldMaidLoserId === 'human') {
      speaker =
        (effectiveWinnerId
          ? rivals.find((r) => r.playerId === effectiveWinnerId && r.playerId !== 'human')
          : undefined) ?? rivals[0];
    } else if (humanWon) {
      speaker = rivals[0];
    } else if (effectiveWinnerId) {
      speaker = rivals.find((r) => r.playerId === effectiveWinnerId) ?? rivals[0];
    }

    const seats = this.getSeats();
    const speakerSeat = seats.find((s) => s.playerId === speaker.playerId);

    const canUseTurningPointCallback =
      !isDraw &&
      !moonShooterId &&
      !(oldMaidLoserId && oldMaidLoserId === speaker.playerId);
    this.activeShowdownCallback = canUseTurningPointCallback
      ? this.resolveHandShowdownCallback(speaker, !humanWon)
      : null;
    if (this.activeShowdownCallback) {
      this.postHandBroadcastSummary = null;
    }

    // Bug 7A & 7B: Skip end-of-hand celebration/groan on Draws (effectiveWinnerId === null)
    // and NEVER overwrite an already-emitted P0/P1 climax banter from this exact step at 0ms!
    if (!isDraw && !climaxAlreadyEmitted) {
      let endTrigger: BanterTrigger;
      let endPosture: PartnerDecisionPosture;
      const extraCtx: Partial<BanterContext> = {};

      if (moonShooterId && !summary.isMatchOver) {
        endTrigger = 'hearts_moon_shot';
        endPosture = 'surprised_jolt';
        if (moonShooterId !== 'human') {
          const coBystander = rivals.find(
            (r) => r.playerId !== moonShooterId && r.playerId !== speaker.playerId,
          );
          if (coBystander) {
            extraCtx.targetPlayerId = coBystander.playerId;
            extraCtx.targetMascot = coBystander.mascotId;
            extraCtx.targetName = coBystander.name;
          }
        }
      } else if (oldMaidLoserId && oldMaidLoserId === speaker.playerId) {
        // Hard invariant: the Q♠ / odd-Queen holder ALWAYS speaks defeat ('old_maid_caught'),
        // NEVER 'match_win', 'hand_win_celebration', or 'oldmaid_safe_escape'!
        endTrigger = 'old_maid_caught';
        endPosture = 'caught_groan';
        extraCtx.isClassicMode = this.oldMaidState?.config.mode === 'classic';
      } else if (summary.isMatchOver) {
        endTrigger = humanWon ? 'match_bust' : 'match_win';
        endPosture = humanWon ? 'caught_groan' : 'celebrate_nod';
        if (this.oldMaidState) {
          extraCtx.isClassicMode = this.oldMaidState.config.mode === 'classic';
        }
        if (this.activeShowdownCallback) {
          extraCtx.overrideHeadline = this.activeShowdownCallback.text;
        }
      } else {
        endTrigger = humanWon ? 'hand_loss_groan' : 'hand_win_celebration';
        endPosture = humanWon ? 'caught_groan' : 'celebrate_nod';
        if (this.oldMaidState) {
          extraCtx.isClassicMode = this.oldMaidState.config.mode === 'classic';
        }
        if (this.activeShowdownCallback) {
          extraCtx.overrideHeadline = this.activeShowdownCallback.text;
        }
      }

      this.emitTableBanter(
        {
          trigger: endTrigger,
          speakerId: speaker.playerId,
          speakerMascot: speaker.mascotId,
          targetPlayerId: 'human',
          targetName: this.playerName,
          ...extraCtx,
        },
        true,
        endPosture,
      );
    }

    if (summary.isMatchOver && !isDraw) {
      this.pushDirectorBeat({
        kind: humanWon ? 'match_win' : 'match_bust',
        phase: 'post_reveal',
        actorId: humanWon ? 'human' : speaker.playerId,
        actorCompass: humanWon ? 'south' : speakerSeat?.seatCompass ?? 'north',
        mascotId: speaker.mascotId,
        intensity: 'dramatic',
      });
    } else if (!summary.isMatchOver) {
      const hasClimaxBeat = this.pendingDirectorBeats.some(
        (b) =>
          b.kind === 'gin_knock' ||
          b.kind === 'undercut' ||
          b.kind === 'shoot_the_moon' ||
          b.kind === 'caught_old_maid',
      );
      if (!hasClimaxBeat) {
        this.pushDirectorBeat({
          kind: 'hand_showdown_start',
          phase: 'post_reveal',
          actorId: effectiveWinnerId ?? summary.winnerId,
          actorCompass: humanWon ? 'south' : speakerSeat?.seatCompass ?? 'north',
          mascotId: speaker.mascotId,
          intensity: 'dramatic',
        });
      }
    }
    this.banterScheduler.clear();
  }

  private collectGoFishRefillEffects(
    newEvents: readonly HandHistoryEvent[],
    postSt: GameState,
    flights: CardFlightSpec[],
    audioEvents: AudioEventId[],
    baseDelayMs: number,
  ): void {
    const refills = newEvents.filter((e) => e.kind === 'refill');
    if (refills.length === 0) return;
    const isAquarium = resolveWorldId(this.config.worldId) === 'aquarium_slate';
    const pc = postSt.players.length as 2 | 3;

    refills.forEach((ev, rIdx) => {
      const actorIdx = postSt.players.findIndex((p) => p.id === ev.actorId);
      const actor = actorIdx >= 0 ? postSt.players[actorIdx] : undefined;
      if (!actor) return;
      const cards = ev.cardsMoved ?? [];
      cards.forEach((mc, cIdx) => {
        flights.push({
          card: mc,
          faceUp: actor.isHuman,
          startFaceUp: false,
          peekPoise: actor.isHuman && cIdx === 0,
          from: 'pond',
          to: actor.isHuman ? 'human' : { rivalId: actor.id },
          delayMs: baseDelayMs + rIdx * 140 + cIdx * 70,
          durationMs: 360,
          holdDestinationUntilLand: true,
        });
      });
      if (!audioEvents.includes('card_slide')) {
        audioEvents.push('card_slide');
      }
      if (isAquarium && !audioEvents.includes('pond_splash')) {
        audioEvents.push('pond_splash');
      }
      const actorCompass = resolveSeatCompass(actorIdx, pc);
      this.emitFeltGhostSlip({
        kind: 'gofish_pond_refill',
        actorId: actor.id,
        actorName: actor.name,
        fromSeat: 'pond',
        toSeat: actorCompass,
        visibleCards: [],
        faceDownCount: Math.max(1, cards.length || ev.cardsCount || 1),
      });
      this.pushDirectorBeat({
        kind: 'go_fish_refill',
        phase: 'resolve',
        actorId: actor.id,
        actorCompass,
        mascotId: actor.mascotId,
        cards: actor.isHuman ? cards.map((c) => ({ ...c })) : undefined,
        intensity: 'normal',
      });
      if (!actor.isHuman && actor.mascotId) {
        this.emitTableBanter(
          {
            trigger: 'gofish_refill_announce',
            speakerId: actor.id,
            speakerMascot: actor.mascotId,
            handCount: actor.hand.length,
          },
          false,
        );
      }
    });
  }

  /**
   * Emits the match-opening rival greeting banter, partner chime, and 3D riffle-shuffle beat
   * cleanly when launching a live table match.
   */
  public triggerOpeningDealBeat(): StepExecutionResult {
    const rivals = this.getSeatedRivalSummaries();
    if (rivals.length > 0 && !(this.heartsState && this.heartsState.phase === 'passing')) {
      const lead = rivals[0];
      this.emitTableBanter(
        {
          trigger: 'opening_deal',
          speakerId: lead.playerId,
          speakerMascot: lead.mascotId,
          targetName: this.playerName,
        },
        false,
        'speaking',
      );
    }
    if (!this.pendingDirectorBeats.some((b) => b.kind === 'hand_deal_shuffle')) {
      this.pushDirectorBeat({
        kind: 'hand_deal_shuffle',
        actorCompass: 'south',
        intensity: 'normal',
      });
    }
    return {
      audioEvents: this.drainBanterChimes([]),
      flights: this.getOpeningDealFlights(),
      directorBeats: this.drainDirectorBeats(),
    };
  }

  /**
   * Lightweight 2-way human quick-reaction bar: immediately triggers an in-character reply,
   * physical reaction posture, and partner chime from a seated rival.
   */
  public triggerHumanQuickReaction(reaction: HumanQuickReactionId): StepExecutionResult | null {
    const reactionMap: Record<
      HumanQuickReactionId,
      { trigger: BanterTrigger; posture: PartnerDecisionPosture }
    > = {
      nice_play: { trigger: 'human_react_nice_play', posture: 'celebrate_nod' },
      no_way: { trigger: 'human_react_no_way', posture: 'surprised_jolt' },
      go_fish_taunt: { trigger: 'human_react_go_fish', posture: 'confident_lean' },
      bluff_check: { trigger: 'human_react_bluff_check', posture: 'confident_lean' },
      good_game: { trigger: 'human_react_good_game', posture: 'celebrate_nod' },
    };
    const spec = reactionMap[reaction];
    if (!spec) return null;

    const rivals = this.getSeatedRivalSummaries();
    if (rivals.length === 0) return null;

    // Player-tapped quick reactions ALWAYS preempt active banter for an immediate P0 reply!
    this.banterScheduler.forceExpire();

    this.banterSeedCounter = (this.banterSeedCounter * 1664525 + 1013904223) >>> 0;
    const activeCpuId = this.getActiveCpuPlayerId();
    const speaker =
      (this.goFishSelectedTargetId
        ? rivals.find((r) => r.playerId === this.goFishSelectedTargetId)
        : undefined) ??
      (activeCpuId ? rivals.find((r) => r.playerId === activeCpuId) : undefined) ??
      rivals[this.banterSeedCounter % rivals.length];

    const effectiveMode = this.resolveEffectiveBanterMode();
    const exchange = this.banterEngine.generateExchange(
      {
        gameId: this.config.gameId,
        trigger: spec.trigger,
        speakerId: speaker.playerId,
        speakerMascot: speaker.mascotId,
        targetName: this.playerName,
        otherSeatedRivals: rivals,
        maxLengthMode: effectiveMode,
        priorityOverride: 'P0',
      },
      this.banterSeedCounter,
    );

    const now = Date.now();
    const quickSched = this.banterScheduler.tryAccept(
      {
        speakerId: exchange.primary.playerId,
        priority: 'P0',
        protectedDwellMs: exchange.protectedDwellMs,
        isRoutineTurn: false,
      },
      now,
      this.banterFrequency,
    );
    if (quickSched.accepted) {
      this.banterEngine.markSpokenStep(true);
    }
    this.activeBanterSlips.clear();
    this.lastBanterExpiresAtMs = now + Math.max(exchange.protectedDwellMs + 1600, exchange.reply ? 5800 : 4800);
    this.activeBanterSlips.set(exchange.primary.playerId, {
      headline: this.sanitizeBanterHeadlineForMode(exchange.primary.headline, effectiveMode),
      detail: exchange.primary.detail,
      tone: exchange.primary.tone,
      isHighDrama: true,
    });
    this.triggerPartnerReaction(exchange.primary.playerId, spec.posture, 2400);
    this.queueBanterChime(exchange.primary.mascotId);

    if (exchange.reply) {
      this.activeBanterSlips.set(exchange.reply.playerId, {
        headline: this.sanitizeBanterHeadlineForMode(exchange.reply.headline, effectiveMode),
        detail: exchange.reply.detail,
        tone: exchange.reply.tone,
        isHighDrama: true,
        staggerMs: exchange.reply.staggerMs ?? 850,
      });
      this.triggerPartnerReaction(exchange.reply.playerId, 'speaking', 2700);
    }

    return {
      audioEvents: this.drainBanterChimes(['ui_click']),
      isPassiveDuringCpuTurn: this.isCpuTurn(),
      directorBeats: this.drainDirectorBeats(),
    };
  }

  /**
   * Computes live situational Player Chat context from the active game table so the 2-Tier
   * Chat menu can auto-highlight the most natural category (`Brag`, `Congratulate`, `Tease`, `Groan`, `Table Talk`).
   */
  public getPlayerChatContext(): PlayerChatContext {
    const gameId = this.config.gameId;
    const isMatchOver = this.isMatchOver();
    const isRoundOver = this.isRoundOrMatchOver();
    let lastOutcome: PlayerChatOutcomeKind = 'neutral';
    let humanLeading = false;
    let isHighTension = false;

    if (this.warState) {
      const [human, cpu] = this.warState.players;
      humanLeading = getTotalWarCards(human) >= getTotalWarCards(cpu);
      if (this.warState.phase === 'in_war_tie') {
        lastOutcome = 'war_tie_active';
        isHighTension = true;
      } else if (this.warState.lastDuel?.winnerId === 'human') {
        lastOutcome = this.warState.lastDuel.wasWar ? 'human_win_war' : 'human_win_flip';
      } else if (this.warState.lastDuel?.winnerId) {
        lastOutcome = this.warState.lastDuel.wasWar ? 'human_lost_war' : 'rival_win_flip';
      }
    } else if (this.goFishSession) {
      const st = this.goFishSession.getState();
      const human = st.players[0];
      const maxCpuScore = Math.max(...st.players.slice(1).map((p) => p.score), 0);
      humanLeading = human.score >= maxCpuScore;
      const lastEv = st.history[st.history.length - 1];
      if (lastEv?.actorId === 'human') {
        if (lastEv.kind === 'book_meld' || lastEv.kind === 'trio_meld' || lastEv.kind === 'cap_fourth') {
          lastOutcome = 'human_book_or_meld';
        } else if (lastEv.kind === 'fish_draw') {
          lastOutcome = 'human_go_fish';
        } else if (lastEv.kind === 'ask_hit' || lastEv.kind === 'fished_wish') {
          lastOutcome = 'human_win_flip';
        }
      } else if (lastEv && (lastEv.kind === 'book_meld' || lastEv.kind === 'trio_meld' || lastEv.kind === 'ask_hit')) {
        lastOutcome = 'rival_big_play';
      }
      isHighTension = st.pond.length <= 6;
    } else if (this.oldMaidState) {
      const st = this.oldMaidState;
      const lastEv = st.history[st.history.length - 1];
      humanLeading = st.players[0].isSafe || st.players[0].hand.length <= 2;
      isHighTension = st.players.filter((p) => !p.isSafe && p.hand.length > 0).length <= 2;
      if (st.oldMaidLoserId === 'human') {
        lastOutcome = 'human_ate_queen';
      } else if (st.oldMaidLoserId && st.oldMaidLoserId !== 'human') {
        lastOutcome = 'human_win_hand';
      } else if (lastEv?.actorId === 'human' && lastEv.kind === 'pick_pair') {
        lastOutcome = 'human_pair';
      } else if (st.donorTell || st.humanJuttedCardId || isHighTension) {
        lastOutcome = 'old_maid_tension';
      } else if (lastEv && lastEv.actorId !== 'human' && lastEv.kind === 'pick_pair') {
        lastOutcome = 'rival_big_play';
      }
    } else if (this.heartsState) {
      const st = this.heartsState;
      const humanScore = st.players[0].totalScore + st.players[0].handPoints;
      const minCpuScore = Math.min(...st.players.slice(1).map((p) => p.totalScore + p.handPoints));
      humanLeading = humanScore <= minCpuScore;
      const lastTrick = st.lastCompletedTrick;
      const queenInLast = lastTrick?.plays.some((p) => p.card.id === QUEEN_OF_SPADES_ID);
      if (queenInLast && lastTrick?.winnerId === 'human') {
        lastOutcome = 'human_ate_queen';
      } else if (queenInLast && lastTrick?.winnerId && lastTrick.winnerId !== 'human') {
        lastOutcome = 'human_win_flip';
      } else if (st.moonShooterId && st.moonShooterId !== 'human') {
        lastOutcome = 'rival_big_play';
      } else if (st.moonShooterId === 'human') {
        lastOutcome = 'human_win_hand';
      } else if (st.currentTrick.some((p) => p.card.id === QUEEN_OF_SPADES_ID)) {
        isHighTension = true;
      }
    } else if (this.crazyState) {
      const st = this.crazyState;
      const humanLen = st.players[0].hand.length;
      const minCpuLen = Math.min(...st.players.slice(1).map((p) => p.hand.length));
      humanLeading = humanLen <= minCpuLen;
      isHighTension = humanLen <= 1 || minCpuLen <= 1 || st.pendingDrawCount > 0;
      const crazyWinner =
        st.phase === 'hand_over' || st.phase === 'match_over'
          ? st.players.find((p) => p.hand.length === 0)?.id
          : undefined;
      if (crazyWinner === 'human') {
        lastOutcome = 'human_win_hand';
      } else if (crazyWinner && crazyWinner !== 'human') {
        lastOutcome = 'rival_win_hand';
      } else if (isHighTension) {
        lastOutcome = 'one_card_tension';
      }
    } else if (this.ginState) {
      const st = this.ginState;
      humanLeading = st.players[0].score >= st.players[1].score;
      isHighTension = st.stock.length <= 8;
      if (st.showdown) {
        if (st.showdown.outcome === 'undercut' && st.showdown.knockerId === 'human') {
          lastOutcome = 'human_undercut';
        } else if (st.showdown.winnerId === 'human') {
          lastOutcome = 'human_knock_or_gin';
        } else if (st.showdown.winnerId) {
          lastOutcome = 'rival_win_hand';
        }
      }
    } else if (this.pokerState) {
      const st = this.pokerState;
      const human = st.seats[0];
      const bb = Math.max(1, st.config.bigBlind);
      const maxRivalStack = Math.max(0, ...st.seats.slice(1).map((s) => s.stack));
      const humanToCall = human ? Math.max(0, st.currentBet - human.streetBet) : 0;
      humanLeading = (human?.stack ?? 0) >= maxRivalStack;
      isHighTension =
        st.phase === 'all_in_runout' ||
        st.street === 'river' ||
        st.potChips >= bb * 8 ||
        humanToCall >= bb * 4;
      if (st.phase === 'hand_over' || st.phase === 'match_over') {
        const winners = st.postHandXRay?.winnerSeatIds ?? [];
        if (winners.includes('human')) lastOutcome = 'human_win_hand';
        else if (winners.length > 0) {
          // If Hero stayed in to showdown and lost (or lost a significant pot), recommend Groan instead of Congratulate!
          lastOutcome = human && !human.folded ? 'human_lost_hand' : 'rival_win_hand';
        }
      } else if (humanToCall >= bb * 4 && (st.street === 'turn' || st.street === 'river' || st.lastBeat?.actionBeat === 'all_in_shove')) {
        lastOutcome = 'poker_pressure';
      } else if (st.lastBeat?.actionBeat === 'all_in_shove') {
        lastOutcome = 'rival_big_play';
      }
    } else if (this.blackjackState) {
      const st = this.blackjackState;
      humanLeading = st.humanBankrollChips >= st.config.startingBankroll;
      isHighTension =
        st.phase === 'dealer_peek' ||
        st.phase === 'insurance_offer' ||
        st.humanHands.length > 1;
      if (st.phase === 'hand_over') {
        const net =
          st.humanHands.reduce((acc, h) => acc + (h.netPayoutChips ?? 0), 0) +
          st.humanInsuranceNetPayoutChips;
        const anyTablemateWon = st.tablemates.some((tm) =>
          tm.hands.some((h) => h.outcome === 'win' || h.outcome === 'blackjack'),
        );
        if (net > 0) lastOutcome = 'human_win_hand';
        else if (net < 0) lastOutcome = 'human_lost_hand';
        else if (anyTablemateWon) lastOutcome = 'rival_big_play';
      }
    }

    return {
      gameId,
      lastOutcome,
      humanLeading,
      isMatchOver,
      isRoundOver,
      isHighTension,
    };
  }

  private getCurrentPlayerChatFilterOptions() {
    const rivals = this.getSeatedRivalSummaries();
    return {
      playerCount: this.config.playerCount,
      seatedMascots: rivals.map((r) => r.mascotId),
      turnNumber: this.getCurrentBroadcastTurnSeq(),
      isRoundOrMatchOver: this.isRoundOrMatchOver(),
      isFaceDownWar: Boolean(this.warState && this.warState.config.mode !== 'tactical'),
    };
  }

  public getPlayerChatCategoriesForActiveGame(): PlayerChatCategorySpec[] {
    return getPlayerChatCategories(this.config.gameId, this.getCurrentPlayerChatFilterOptions());
  }

  public getRecommendedPlayerChatCategory(): PlayerChatCategoryId {
    return getRecommendedChatCategory(this.getPlayerChatContext());
  }

  /**
   * 2-Tier Situational Player Chat trigger: fires the player's chosen phrase bubble and immediately
   * elicits a <= 52 char phrase-aware, stage-aware, species-true rival comeback + canonical
   * `vocalMood` & physical posture with LIVE rolling anti-repeat memory!
   */
  public triggerPlayerSituationalChat(
    category: PlayerChatCategoryId,
    phraseId?: string,
    targetRivalId?: string,
  ):
    | (StepExecutionResult & {
        playerBubbleText: string;
        phrase: PlayerChatPhraseOption;
        rivalReply: RivalChatReply;
        vocalMood: PlayerChatVocalMood;
        rivalChimeIn?: BystanderChatChimeIn & {
          speakerId: string;
          speakerName: string;
        };
      })
    | null {
    const rivals = this.getSeatedRivalSummaries();
    if (rivals.length === 0) return null;

    const filterOpts = this.getCurrentPlayerChatFilterOptions();
    const phrase = resolvePlayerChatPhrase(category, phraseId, this.config.gameId, filterOpts);
    this.banterScheduler.forceExpire();
    this.banterSeedCounter = (this.banterSeedCounter * 1664525 + 1013904223) >>> 0;

    const activeCpuId = this.getActiveCpuPlayerId();
    const speaker =
      (targetRivalId ? rivals.find((r) => r.playerId === targetRivalId) : undefined) ??
      (this.goFishSelectedTargetId
        ? rivals.find((r) => r.playerId === this.goFishSelectedTargetId)
        : undefined) ??
      (activeCpuId ? rivals.find((r) => r.playerId === activeCpuId) : undefined) ??
      rivals[this.banterSeedCounter % rivals.length];

    const chatCtx = this.getPlayerChatContext();
    const rivalReply = getRivalReplyToPlayerChat(
      category,
      speaker.mascotId,
      this.config.gameId,
      this.banterSeedCounter,
      {
        phraseId: phrase.id,
        turnNumber: filterOpts.turnNumber,
        playerCount: filterOpts.playerCount,
        humanLeading: chatCtx.humanLeading,
        isRoundOrMatchOver: filterOpts.isRoundOrMatchOver,
        isFaceDownWar: filterOpts.isFaceDownWar,
        useRollingMemory: true,
      },
    );

    const now = Date.now();
    this.banterScheduler.tryAccept(
      {
        speakerId: speaker.playerId,
        priority: 'P0',
        protectedDwellMs: 3200,
        isRoutineTurn: false,
      },
      now,
      this.banterFrequency,
    );
    this.banterEngine.markSpokenStep(true);
    this.activeBanterSlips.clear();
    this.lastBanterExpiresAtMs = now + 4800;
    const slipTone: 'neutral' | 'positive' | 'warning' | 'celebration' =
      rivalReply.tone === 'book'
        ? 'celebration'
        : rivalReply.tone === 'hook'
          ? 'positive'
          : rivalReply.tone === 'warning'
            ? 'warning'
            : 'neutral';
    this.activeBanterSlips.set(speaker.playerId, {
      headline: rivalReply.text,
      detail: getMascotDef(speaker.mascotId).badge,
      tone: slipTone,
      isHighDrama: true,
    });
    this.triggerPartnerReaction(speaker.playerId, rivalReply.posture, 2400);
    this.queueBanterChime(speaker.mascotId);

    // Multi-Seat Table Camaraderie (3P–6P): spark a second seated rival's reaction & chime-in!
    let rivalChimeIn:
      | (BystanderChatChimeIn & { speakerId: string; speakerName: string })
      | undefined;
    const otherRivals = rivals.filter((r) => r.playerId !== speaker.playerId);
    if (otherRivals.length > 0) {
      const bystander = otherRivals[(this.banterSeedCounter >>> 4) % otherRivals.length];
      const chime = getBystanderChimeInToPlayerChat(
        category,
        speaker.mascotId,
        bystander.mascotId,
        this.banterSeedCounter ^ 0x4b1d,
      );
      rivalChimeIn = {
        ...chime,
        speakerId: bystander.playerId,
        speakerName: bystander.name,
      };
      this.triggerPartnerReaction(bystander.playerId, chime.posture, 1950);
      const speakerSeatIdx = rivals.findIndex((r) => r.playerId === speaker.playerId);
      const seatCountForCompass = Math.max(2, Math.min(6, rivals.length + 1)) as 2 | 3 | 4 | 5 | 6;
      const speakerCompass = resolveSeatCompass(Math.max(1, speakerSeatIdx + 1), seatCountForCompass);
      this.pushDirectorBeat({
        kind: 'rival_play',
        phase: 'post_reveal',
        actorId: speaker.playerId,
        actorCompass: speakerCompass,
        mascotId: speaker.mascotId,
        intensity: 'normal',
        label: chime.text,
        bystanderReactions: this.buildDramaticBystanderReactions([speaker.playerId], 'big_pot'),
      });
    }

    return {
      audioEvents: this.drainBanterChimes(['ui_click']),
      isPassiveDuringCpuTurn: this.isCpuTurn(),
      directorBeats: this.drainDirectorBeats(),
      playerBubbleText: phrase.bubbleText,
      phrase,
      rivalReply,
      vocalMood: rivalReply.vocalMood,
      ...(rivalChimeIn ? { rivalChimeIn } : {}),
    };
  }

  /**
   * Computes humanized per-turn dwell variance from mascot temperament (`paceScale`),
   * live decision difficulty (`leverage01` in 0..1), and non-repeating micro-jitter (±10%)
   * so consecutive CPU turns across all 8 games never run on a robotic metronome.
   */
  private computeHumanizedStepDwellMs(
    baseMs: number,
    mascotId: MascotId | undefined,
    leverage01: number,
    minMs: number,
    maxMs: number,
  ): number {
    const profile = getPersonalityProfile(mascotId);
    const paceScale = profile?.paceScale ?? 1.0;
    const clampedLev = Math.max(0, Math.min(1, Number.isFinite(leverage01) ? leverage01 : 0.35));
    // Mix deterministic step seed so consecutive turns never repeat identical dwell ticks
    this.banterSeedCounter = (Math.imul(this.banterSeedCounter ^ 0x9e3779b1, 1664525) + 1013904223) >>> 0;
    const jitterNorm = ((this.banterSeedCounter >>> 8) % 1000) / 1000; // 0..0.999
    const jitterFactor = 0.9 + jitterNorm * 0.2; // 0.90..1.10 (±10% human rhythm)
    const leverageFactor = 0.88 + clampedLev * 0.34; // 0.88 on snap -> 1.22 on tough tank
    // Blend mascot paceScale gently (55% strength) so fast mascots stay brisk & deliberate mascots breathe
    const mascotFactor = 1 + (paceScale - 1) * 0.55;
    const raw = Math.round(baseMs * mascotFactor * leverageFactor * jitterFactor);
    return Math.max(minMs, Math.min(maxMs, raw));
  }

  // ==========================================================================
  // MOBILE-FIRST BROADCAST PRESENTATION PUBLIC API (WAVE 2A — ZERO DOM)
  // ==========================================================================

  public setBroadcastPacePreset(preset: BroadcastPaceInput): void {
    if (
      preset === 'snappy' ||
      preset === 'broadcast' ||
      preset === 'cinema' ||
      preset === 'fast' ||
      preset === 'normal' ||
      preset === 'relaxed'
    ) {
      this.broadcastPacePreset = normalizeBroadcastPacePreset(preset);
    }
  }

  public getBroadcastPacePreset(): BroadcastPacePreset {
    return this.broadcastPacePreset;
  }

  public getBroadcastPaceProfile(): BroadcastPaceProfile {
    return toBroadcastPaceProfile(this.broadcastPacePreset);
  }

  public getPostHumanLaydownSettleMs(): number {
    return computePostHumanLaydownSettleMs(this.broadcastPacePreset);
  }

  public setBroadcastOddsMode(mode: BroadcastOddsMode): void {
    if (mode === 'broadcast' || mode === 'analyst' || mode === 'pure_felt') {
      this.broadcastOddsMode = mode;
    }
  }

  public getBroadcastOddsMode(): BroadcastOddsMode {
    return this.broadcastOddsMode;
  }

  public setBanterViewportMode(mode: BanterMaxLengthMode): void {
    if (mode === 'mobile_active' || mode === 'air_pocket' || mode === 'desktop') {
      this.banterMaxLengthMode = mode;
    }
  }

  public getBanterViewportMode(): BanterMaxLengthMode {
    return this.banterMaxLengthMode;
  }

  public recordHumanActionLatency(latencyMs: number): void {
    if (!Number.isFinite(latencyMs)) return;
    const clamped = Math.max(400, Math.min(4000, latencyMs));
    this.humanTempoEmaMs = this.humanTempoEmaMs * 0.7 + clamped * 0.3;
  }

  public getHumanTempoEmaMs(): number {
    return this.humanTempoEmaMs;
  }

  private deriveDeterministicTimingSeed(): number {
    let h = ((this.config.seed ?? 0x51a7) ^ 0x811c9dc5) >>> 0;
    const mix = (v: number): void => {
      h ^= v >>> 0;
      h = Math.imul(h, 0x01000193) >>> 0;
    };
    mix(this.getCurrentHandNumber());
    mix(this.getCurrentBroadcastTurnSeq());
    if (this.goFishSession) {
      const s = this.goFishSession.getState();
      mix(s.history.length);
      mix(s.activePlayerIndex);
      mix(s.pond.length);
    } else if (this.warState) {
      mix(this.warState.history.length);
      mix(this.warState.warDepth);
      mix(this.warState.pot.length);
    } else if (this.crazyState) {
      mix(this.crazyState.history.length);
      mix(this.crazyState.activePlayerIndex);
      mix(this.crazyState.stock.length);
    } else if (this.oldMaidState) {
      mix(this.oldMaidState.history.length);
      mix(this.oldMaidState.activePlayerIndex);
      mix(this.oldMaidState.pairStacks.length);
    } else if (this.ginState) {
      mix(this.ginState.history.length);
      mix(this.ginState.activePlayerIndex);
      mix(this.ginState.stock.length);
    } else if (this.heartsState) {
      mix(this.heartsState.history.length);
      mix(this.heartsState.activePlayerIndex);
      mix(this.heartsState.trickNumber);
    }
    return h || 1;
  }

  public evaluateHumanTimingDecision(
    pacePreset?: BroadcastPaceInput,
    humanTempoEmaMs?: number,
  ): HumanTimingDecisionSpec {
    const resolvedPace = normalizeBroadcastPacePreset(pacePreset ?? this.broadcastPacePreset);
    const resolvedTempo =
      humanTempoEmaMs !== undefined && Number.isFinite(humanTempoEmaMs)
        ? humanTempoEmaMs
        : this.humanTempoEmaMs;
    const activeCpuId = this.getActiveCpuPlayerId();
    const mascotId = this.getActiveCpuMascotId() ?? this.warState?.players[1]?.mascotId;
    const bystanders: HumanTimingBystanderInput[] = this.getSeatedRivalSummaries()
      .filter((r) => r.playerId !== activeCpuId)
      .map((r) => ({ seatId: r.playerId, mascotId: r.mascotId, role: 'rival' }));
    const rngSeed = this.deriveDeterministicTimingSeed();

    let decisionEntropy = 0.42;
    let isForcedOrTrivial = false;
    let isMonsterHand = false;
    let isBluff = false;
    let isPublicLeverageBeat = false;
    let seatCount = 2;
    let dramaticContext:
      | 'queen_drop'
      | 'war_clash'
      | 'moon_threat'
      | 'big_pot'
      | 'gin_knock'
      | 'bluff_tank'
      | 'routine' = 'routine';

    // STRICT PUBLIC-ONLY INVARIANT (P0-1 / P0-2 / P2-2):
    // 100% of timing entropy, Hollywood triggers, and bystander triggers read ONLY public felt state.
    // Never inspect hidden opponent cards, hidden legal move counts, hidden reserve ranks, or isBluff flags!
    if (this.goFishSession) {
      const st = this.goFishSession.getState();
      seatCount = st.players.length;
      const actor = this.goFishSession.getActivePlayer();
      const handCount = actor?.hand.length ?? 0;
      const validTargets = st.players.filter((p) => p.id !== actor?.id && p.hand.length > 0).length;
      const isClub = st.config.rulePreset === 'club';
      const scores = st.players.map((p) => (isClub ? p.score : p.meldsCount));
      const maxScore = Math.max(0, ...scores);
      const minScore = scores.length > 0 ? Math.min(...scores) : 0;
      const targetGoal = isClub
        ? st.config.targetMode === 'quick'
          ? 150
          : st.config.targetMode === 'grand'
            ? 500
            : 300
        : st.config.targetMode === 'quick'
          ? 7
          : st.config.targetMode === 'grand'
            ? 25
            : 15;
      const hookArmed = Boolean(
        (actor?.isHuman && this.goFishHookArmed) || st.pendingHumanReply?.callHook,
      );
      const publicEndgameStakes =
        st.pond.length <= 6 ||
        st.melds.length >= 10 ||
        (isClub ? maxScore >= targetGoal - 30 : maxScore >= targetGoal - 1);
      const isClosePublicRace =
        st.turnNumber >= 6 &&
        scores.length >= 2 &&
        maxScore > 0 &&
        maxScore - minScore <= (isClub ? 20 : 1) &&
        st.pond.length <= 12;

      const lastGfEv = st.history[st.history.length - 1];
      const isPostPondOrFollowUpAsk = Boolean(
        lastGfEv &&
          (lastGfEv.kind === 'fish_draw' ||
            lastGfEv.kind === 'refill' ||
            (lastGfEv.actorId === actor?.id &&
              (lastGfEv.kind === 'ask_hit' || lastGfEv.kind === 'fished_wish'))),
      );

      if (st.phase === 'awaiting_pond_tap' || handCount <= 1 || validTargets === 0) {
        isForcedOrTrivial = true;
        decisionEntropy = 0.08;
      } else if (hookArmed || publicEndgameStakes) {
        isPublicLeverageBeat = true;
        decisionEntropy = hookArmed ? 0.80 : 0.76;
        dramaticContext = 'big_pot';
        isMonsterHand = true;
      } else if (isClosePublicRace) {
        isPublicLeverageBeat = true;
        decisionEntropy = isPostPondOrFollowUpAsk ? 0.50 : 0.62;
      } else {
        // Real multi-rank / multi-target Go Fish ask -> nimble human 'consider' pause (tighter right after Pond draws / streak follow-ups so CPUs never stall >2.6s!)
        decisionEntropy = isPostPondOrFollowUpAsk
          ? Math.min(0.36, 0.26 + (validTargets > 1 ? 0.05 : 0) + (handCount >= 5 ? 0.03 : 0))
          : st.turnNumber <= 2
            ? 0.36
            : Math.min(0.50, 0.36 + (validTargets > 1 ? 0.06 : 0) + (handCount >= 5 ? 0.05 : 0));
      }
      isBluff = false;
    } else if (this.warState) {
      const st = this.warState;
      seatCount = st.players.length;
      const humanTotal = getTotalWarCards(st.players[0]);
      const cpuTotal = getTotalWarCards(st.players[1]);
      const cpuReserveCount = st.players[1]?.reserve.length ?? 0;
      const isPublicEndgame =
        Math.min(humanTotal, cpuTotal) <= 6 || st.roundNumber >= st.maxRounds - 3;

      if (st.phase === 'in_war_tie') {
        isPublicLeverageBeat = true;
        decisionEntropy = st.warDepth >= 2 || st.pot.length >= 10 ? 0.88 : 0.82;
        dramaticContext = 'war_clash';
        isMonsterHand = true;
      } else if (st.config.mode !== 'tactical' || cpuReserveCount <= 1) {
        isForcedOrTrivial = true;
        decisionEntropy = 0.10;
      } else if (isPublicEndgame) {
        isPublicLeverageBeat = true;
        decisionEntropy = 0.74;
        dramaticContext = 'big_pot';
        isMonsterHand = true;
      } else {
        // Tactical 3-card reserve choice -> genuine human 'consider' deliberation!
        decisionEntropy = cpuReserveCount >= 3 ? 0.48 : 0.38;
      }
      isBluff = false;
    } else if (this.heartsState) {
      const st = this.heartsState;
      seatCount = st.players.length;
      const seat = st.activePlayerIndex;
      const actor = st.players[seat];
      const actorHandCount = actor?.hand.length ?? 0;
      const trick = st.currentTrick;
      const leadSuit = trick[0]?.card.suit;
      const isTrickOneLead = st.trickNumber === 1 && trick.length === 0;

      if (actorHandCount <= 1 || isTrickOneLead) {
        isForcedOrTrivial = true;
        decisionEntropy = 0.06;
      } else {
        const hasQueenInTrick = trick.some((t) => t.card.id === QUEEN_OF_SPADES_ID);
        const hasJackInTrick =
          st.config.mode === 'jack_diamonds' &&
          trick.some((t) => t.card.id === JACK_OF_DIAMONDS_ID);
        const trickHasPenalty = trick.some((t) => getRawHeartPenaltyPoints(t.card) > 0);
        const actorKnownVoidInLead = Boolean(
          leadSuit && actor && this.publicHeartsVoidSuits[actor.id]?.includes(leadSuit),
        );
        const queenStillOut =
          !hasQueenInTrick && !st.publicPlayedCards.some((c) => c.id === QUEEN_OF_SPADES_ID);
        const queenStalkingLead =
          trick.length >= 1 &&
          trick[0].card.suit === 'spades' &&
          trick[0].card.rank >= 13 &&
          queenStillOut;
        const rawBySeat = st.players.map((p) =>
          p.capturedCards.reduce((s, c) => s + getRawHeartPenaltyPoints(c), 0),
        );
        const scoringIndices = rawBySeat
          .map((raw, idx) => ({ raw, idx }))
          .filter((x) => x.raw > 0);
        const moonThreatActive = scoringIndices.length === 1 && scoringIndices[0].raw >= 8;
        const isLateEndgame = st.trickNumber >= 10 && st.trickNumber <= 12;

        if (hasQueenInTrick || hasJackInTrick) {
          isPublicLeverageBeat = true;
          decisionEntropy = 0.84;
          dramaticContext = 'queen_drop';
          isMonsterHand = true;
        } else if (moonThreatActive) {
          isPublicLeverageBeat = true;
          decisionEntropy = 0.80;
          dramaticContext = 'moon_threat';
          isMonsterHand = scoringIndices[0]?.idx === seat;
        } else if (queenStalkingLead) {
          isPublicLeverageBeat = true;
          decisionEntropy = 0.74;
          dramaticContext = 'queen_drop';
        } else if (
          (trickHasPenalty && trick.length >= 2) ||
          (actorKnownVoidInLead && queenStillOut && st.trickNumber >= 4) ||
          isLateEndgame
        ) {
          isPublicLeverageBeat = true;
          decisionEntropy = isLateEndgame ? 0.68 : 0.60;
          isMonsterHand = isLateEndgame && queenStillOut;
        } else {
          // Real multi-card Hearts play -> natural human 'consider' rhythm (never 240ms time-lapse!)
          decisionEntropy =
            trick.length === 0
              ? st.trickNumber <= 3
                ? 0.38
                : 0.46
              : st.heartsBroken
                ? 0.48
                : 0.36;
        }
      }
      isBluff = false;
    } else if (this.ginState) {
      const st = this.ginState;
      seatCount = st.players.length;
      const top = st.discardPile[st.discardPile.length - 1];
      const isStockWallTension = st.stock.length <= 8;
      const isLateHandTension = st.stock.length <= 12 && st.turnNumber >= 10;

      if (st.phase === 'drawing') {
        if (!top || st.firstUpcardPhase === 'non_dealer_must_stock') {
          isForcedOrTrivial = true;
          decisionEntropy = 0.10;
        } else if (
          st.firstUpcardPhase === 'non_dealer_option' ||
          st.firstUpcardPhase === 'dealer_option'
        ) {
          // Turn-1 Opening Upcard refusal/take deserves a natural ~0.9–1.2s deliberation beat (never an instant snap!)
          decisionEntropy = 0.46;
        } else if (isStockWallTension) {
          isPublicLeverageBeat = true;
          decisionEntropy = st.stock.length <= 4 ? 0.80 : 0.66;
          dramaticContext = st.stock.length <= 4 ? 'gin_knock' : 'big_pot';
          isMonsterHand = st.stock.length <= 4;
        } else if (isLateHandTension) {
          isPublicLeverageBeat = true;
          decisionEntropy = 0.60;
        } else {
          const topLowBonus = top.rank <= Math.min(5, st.knockLimit) ? 0.08 : 0;
          decisionEntropy = Math.min(0.54, 0.40 + topLowBonus);
        }
      } else {
        if (isStockWallTension) {
          isPublicLeverageBeat = true;
          decisionEntropy = st.stock.length <= 4 ? 0.82 : 0.68;
          dramaticContext = st.stock.length <= 4 ? 'gin_knock' : 'big_pot';
          isMonsterHand = st.stock.length <= 4;
        } else if (isLateHandTension) {
          isPublicLeverageBeat = true;
          decisionEntropy = 0.62;
        } else {
          decisionEntropy = st.turnNumber <= 3 ? 0.42 : 0.50;
        }
      }
      isBluff = false;
    } else if (this.crazyState) {
      const st = this.crazyState;
      seatCount = st.players.length;
      const actor = st.players[st.activePlayerIndex];
      const actorHandCount = actor?.hand.length ?? 0;
      const anyRivalLow = st.players.some((p) => p.id !== actor?.id && p.hand.length <= 2);
      const isWildSuitPhase = st.phase === 'choosing_wild_suit';
      const activeWildTop = st.discardPile[st.discardPile.length - 1]?.rank === 8;

      if (actorHandCount <= 1 && !isWildSuitPhase) {
        isForcedOrTrivial = true;
        decisionEntropy = 0.08;
      } else if (st.pendingDrawCount > 0 || actorHandCount <= 2 || anyRivalLow) {
        isPublicLeverageBeat = true;
        decisionEntropy = st.pendingDrawCount >= 4 || actorHandCount === 1 ? 0.82 : 0.76;
        dramaticContext = 'big_pot';
        isMonsterHand = actorHandCount <= 2;
      } else if (isWildSuitPhase || st.stock.length <= 4) {
        isPublicLeverageBeat = true;
        decisionEntropy = 0.60;
      } else {
        decisionEntropy = activeWildTop
          ? 0.50
          : Math.min(0.52, 0.38 + (st.turnNumber >= 6 ? 0.06 : 0) + (actorHandCount >= 6 ? 0.05 : 0));
      }
      isBluff = false;
    } else if (this.oldMaidState) {
      const st = this.oldMaidState;
      seatCount = st.players.length;
      const donorIdx = getDonorIndex(st.players, st.activePlayerIndex);
      const donor = donorIdx >= 0 ? st.players[donorIdx] : undefined;
      const dCount = donor?.hand.length ?? 1;
      const activeCount = st.players.filter((p) => !p.isSafe && p.hand.length > 0).length;
      if (dCount <= 1) {
        isForcedOrTrivial = true;
        decisionEntropy = 0.08;
      } else if (dCount <= 3 || Boolean(st.donorTell) || Boolean(donor?.isHuman && st.humanJuttedCardId)) {
        isPublicLeverageBeat = true;
        decisionEntropy = 0.78;
        dramaticContext = 'bluff_tank';
        isMonsterHand = dCount <= 2 || activeCount <= 2;
      } else {
        // Scanning a 4+ card neighbor fan -> genuine human 'consider' pause!
        decisionEntropy = 0.42;
      }
      // Strictly NEVER read donorTell.isBluff into active drawer's timing (zero hidden-info leak!)
      isBluff = false;
    } else if (this.pokerState) {
      const st = this.pokerState;
      seatCount = st.seats.filter((s) => !s.eliminated).length;
      const bb = Math.max(1, st.config.bigBlind);
      const activeSeat =
        st.activeSeatIndex !== null ? st.seats[st.activeSeatIndex] : undefined;
      const toCall = activeSeat
        ? Math.min(activeSeat.stack, Math.max(0, st.currentBet - activeSeat.streetBet))
        : 0;
      if (st.phase === 'all_in_runout') {
        isPublicLeverageBeat = true;
        decisionEntropy = 0.86;
        dramaticContext = 'big_pot';
        isMonsterHand = true;
      } else if (
        st.street === 'river' ||
        st.potChips >= bb * 10 ||
        toCall >= bb * 4 ||
        st.streetRaiseCount >= 2 ||
        (toCall > 0 && st.potChips > 0 && toCall >= st.potChips * 0.6) ||
        (activeSeat && toCall >= activeSeat.stack && toCall > 0)
      ) {
        isPublicLeverageBeat = true;
        decisionEntropy =
          st.street === 'river' || (activeSeat && toCall >= activeSeat.stack && toCall > 0)
            ? 0.86
            : st.streetRaiseCount >= 2
              ? 0.78
              : 0.74;
        dramaticContext = 'big_pot';
        isMonsterHand = st.potChips >= bb * 14;
      } else if (toCall === 0 && st.street === 'preflop') {
        decisionEntropy = 0.22;
      } else {
        decisionEntropy = Math.min(0.62, 0.36 + (st.street === 'turn' ? 0.1 : 0) + (st.streetRaiseCount >= 1 ? 0.12 : 0));
      }
      isBluff = false;
    } else if (this.blackjackState) {
      const st = this.blackjackState;
      seatCount = 1 + st.tablemates.length;
      if (st.phase === 'dealer_peek' || st.phase === 'insurance_offer') {
        isPublicLeverageBeat = true;
        decisionEntropy = 0.78;
        dramaticContext = 'big_pot';
      } else {
        const tm = st.tablemates.find((t) => t.seatId === st.activeActorId);
        const h = tm?.hands[tm.activeHandIndex];
        const total = h?.total ?? 12;
        const dealerUpRank = st.dealerCards[0]?.rank ?? 0;
        const dealerStrongUp = dealerUpRank === 14 || dealerUpRank >= 10;
        const isPairStart = Boolean(h && h.cards.length === 2 && h.cards[0].rank === h.cards[1].rank);
        const isDoubleZone = Boolean(h && h.cards.length === 2 && !h.isSoft && (total === 10 || total === 11));
        if (total >= 18 || total <= 8) {
          isForcedOrTrivial = true;
          decisionEntropy = 0.12;
        } else if (
          (!h?.isSoft && (total === 15 || total === 16) && dealerStrongUp) ||
          isPairStart ||
          isDoubleZone
        ) {
          isPublicLeverageBeat = true;
          decisionEntropy = !h?.isSoft && total === 16 && dealerStrongUp ? 0.80 : 0.74;
          dramaticContext = 'big_pot';
        } else if (total >= 12 && total <= 16) {
          isPublicLeverageBeat = true;
          decisionEntropy = 0.62;
        } else {
          decisionEntropy = 0.40;
        }
      }
      isBluff = false;
    }

    // Reserve compressed 6-Max fold-wave clamping strictly for 5+ seat Poker waves (NEVER 3P Go Fish / 4P Hearts!)
    const isSixMaxRoutineWave = seatCount >= 5 && !isPublicLeverageBeat;

    const decision = computeHumanTimingDecision({
      mascotId,
      difficulty: this.config.difficulty,
      decisionEntropy,
      pacePreset: resolvedPace,
      humanTempoEmaMs: resolvedTempo,
      isForcedOrTrivial,
      isMonsterHand,
      isBluff,
      rngSeed,
      bystanders,
      isSixMaxRoutineWave,
      dramaticContext,
    });
    this.lastEvaluatedTimingMs = decision.thinkMs;
    this.lastEvaluatedGestureKind = decision.thinkingGestureKind ?? 'slow_scan';
    return decision;
  }

  public getWarPeelSqueezeProgress(): number {
    return this.warPeelSqueezeProgress;
  }

  public setWarPeelSqueezeProgress(
    progress: number,
  ): { committed: boolean; result: StepExecutionResult | null } {
    const clamped = Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 0;

    if (!this.warState || this.warState.phase === 'match_over') {
      this.warPeelSqueezeProgress = 0;
      return { committed: false, result: null };
    }

    const canCommitPeel =
      this.activeWarTieStage?.stage === 'awaiting_champion' ||
      (this.warState.phase !== 'in_war_tie' && this.warState.config.mode !== 'tactical');

    if (!canCommitPeel) {
      this.warPeelSqueezeProgress = 0;
      return { committed: false, result: null };
    }

    this.warPeelSqueezeProgress = clamped;

    if (clamped >= WAR_PEEL_COMMIT_THRESHOLD) {
      this.warPeelSqueezeProgress = 0;
      const result = this.handlePrimaryCoinClick();
      if (this.activeWarTieStage) {
        this.activeWarTieStage = { ...this.activeWarTieStage, peelSqueezeProgress: 0 };
      }
      return { committed: result !== null, result };
    }

    if (this.activeWarTieStage) {
      this.activeWarTieStage = { ...this.activeWarTieStage, peelSqueezeProgress: clamped };
    }
    return { committed: false, result: null };
  }

  public setOldMaidHoverTension(
    donorId: string | null,
    slotIndex: number | null,
    slotNormX?: number,
    isScrubbing?: boolean,
  ): OldMaidHoverTensionSpec | null {
    if (
      !donorId ||
      slotIndex === null ||
      !Number.isFinite(slotIndex) ||
      !this.oldMaidState ||
      this.oldMaidState.phase !== 'playing'
    ) {
      this.activeOldMaidHoverTension = null;
      return null;
    }

    const donorIdx = this.oldMaidState.players.findIndex((p) => p.id === donorId && !p.isHuman);
    const donor = donorIdx >= 0 ? this.oldMaidState.players[donorIdx] : undefined;
    if (!donor || donor.hand.length === 0) {
      this.activeOldMaidHoverTension = null;
      return null;
    }

    const clampedSlot = Math.max(0, Math.min(donor.hand.length - 1, Math.round(slotIndex)));
    const resolvedNormX =
      slotNormX !== undefined && Number.isFinite(slotNormX)
        ? Math.max(0, Math.min(1, slotNormX))
        : donor.hand.length <= 1
          ? 0.5
          : clampedSlot / (donor.hand.length - 1);

    // Fair, scale-invariant hover micro-tell math across ALL hand sizes (2..13+):
    // - `shouldTriggerTell` strictly follows the per-turn personality `donorTell` roll (preserving
    //   fair bluff rates & poker faces with ZERO deterministic cheat leaks!).
    // - Both 'honest_nervous' and 'bluff_decoy' triggered tells produce identical normalized intensity
    //   (>= 0.82, cleanly above 0.75 across EVERY hand size 2..13+) so players cannot distinguish bluff vs
    //   honest by numeric inspection, while calm / non-tell slots stay strictly <= 0.40 even on 2-card hands!
    const hoveredCard = donor.hand[clampedSlot];
    const isActualQueenSlot = Boolean(
      hoveredCard &&
        (isCardUnpairableOldMaid(hoveredCard, this.oldMaidState.config.mode) ||
          (this.oldMaidState.config.mode === 'classic' &&
            hoveredCard.rank === 12 &&
            !this.oldMaidState.players.some((p) =>
              p.hand.some((c) => c.rank === 12 && c.id !== hoveredCard.id),
            ))),
    );
    const activeTell = this.oldMaidState.donorTell;
    const shouldTriggerTell = Boolean(
      activeTell && activeTell.donorId === donor.id && activeTell.slotIndex === clampedSlot,
    );
    if (shouldTriggerTell && activeTell) {
      this.oldMaidTurnProbedTell = {
        donorId: donor.id,
        tellSlotIndex: clampedSlot,
        isBluff: activeTell.isBluff,
        handNumber: this.oldMaidState.handNumber,
        turnNumber: this.oldMaidState.turnNumber,
      };
    }
    const tellKind: OldMaidHoverTensionSpec['tellKind'] = shouldTriggerTell
      ? activeTell!.isBluff
        ? 'bluff_decoy'
        : 'honest_nervous'
      : 'calm';
    const rawIntensity = shouldTriggerTell
      ? 0.82 +
        (isScrubbing ? 0.08 : 0) +
        (donor.hand.length <= 2 ? 0.06 : donor.hand.length <= 4 ? 0.03 : 0)
      : 0.22 +
        (isScrubbing ? 0.08 : 0) +
        (donor.hand.length <= 2 ? 0.08 : donor.hand.length <= 4 ? 0.04 : 0);
    const intensity = shouldTriggerTell
      ? Math.round(Math.max(0.76, Math.min(1, rawIntensity)) * 100) / 100
      : Math.round(Math.max(0.15, Math.min(0.4, rawIntensity)) * 100) / 100;

    const spec: OldMaidHoverTensionSpec = {
      donorId: donor.id,
      donorName: donor.name,
      slotIndex: clampedSlot,
      slotNormX: Math.round(resolvedNormX * 1000) / 1000,
      intensity,
      isScrubbing: Boolean(isScrubbing),
      commitPullPx: OLD_MAID_PULL_PLUCK_PX,
      isActualQueenSlot,
      shouldTriggerTell,
      tellKind,
      ...(shouldTriggerTell && activeTell ? { caption: activeTell.caption } : {}),
    };
    this.activeOldMaidHoverTension = spec;

    const now = Date.now();
    const hoverKey = `${donor.id}:${clampedSlot}:${Boolean(isScrubbing)}`;
    const isFreshHoverSlot = hoverKey !== this.lastOldMaidHoverKey;
    if (isFreshHoverSlot || now - this.lastOldMaidHoverBeatAtMs >= 160) {
      this.lastOldMaidHoverKey = hoverKey;
      this.lastOldMaidHoverBeatAtMs = now;
      if (shouldTriggerTell && isFreshHoverSlot) {
        this.triggerPartnerReaction(donor.id, 'surprised_jolt', 950);
      }
      this.pushDirectorBeat({
        kind: 'old_maid_hover_tension',
        phase: 'pre_reveal',
        actorId: donor.id,
        actorCompass: resolveSeatCompass(donorIdx, this.oldMaidState.players.length as 2 | 3 | 4),
        mascotId: donor.mascotId,
        intensity: intensity >= 0.75 ? 'dramatic' : 'normal',
        label: `slot:${clampedSlot}`,
      });
    }

    return { ...spec };
  }

  public getLastCompletedTrick(): LastCompletedTrick | null {
    if (!this.lastCompletedHeartsTrick) return null;
    return {
      ...this.lastCompletedHeartsTrick,
      cards: this.lastCompletedHeartsTrick.cards.map((entry) => ({
        ...entry,
        card: { ...entry.card },
      })),
    };
  }

  public getPostHandBroadcastSummary(): PostHandBroadcastSummary | null {
    if (!this.isRoundOrMatchOver()) return null;
    if (!this.postHandBroadcastSummary) {
      this.syncPostHandBroadcastSummaryIfOver();
    }
    return this.postHandBroadcastSummary;
  }

  public getPublicBroadcastChyron(): MobileBroadcastChyron | null {
    if (this.broadcastOddsMode === 'pure_felt') return null;

    let input: PublicBroadcastChyronInput | null = null;
    if (this.warState) {
      const st = this.warState;
      input = {
        gameId: 'classic_war',
        oddsMode: this.broadcastOddsMode,
        potSize: st.pot.length,
        warDepth: st.warDepth,
        warSpoilsReveal: this.activeWarSpoilsReveal,
        humanCardCount: getTotalWarCards(st.players[0]),
        cpuCardCount: getTotalWarCards(st.players[1]),
        mode: st.config.mode,
        roundNumber: st.phase === 'match_over' ? undefined : st.roundNumber,
        maxRounds: st.maxRounds,
      };
    } else if (this.heartsState) {
      const st = this.heartsState;
      if (st.phase === 'passing') return null;
      const queenPlayed = st.publicPlayedCards.some((c) => c.id === QUEEN_OF_SPADES_ID);
      const queenInTrick = st.currentTrick.some((t) => t.card.id === QUEEN_OF_SPADES_ID);
      const jackPlayed = st.publicPlayedCards.some((c) => c.id === JACK_OF_DIAMONDS_ID);
      const jackInTrick = st.currentTrick.some((t) => t.card.id === JACK_OF_DIAMONDS_ID);
      const hasPublicVoid = Object.values(this.publicHeartsVoidSuits).some((arr) => arr.length > 0);
      input = {
        gameId: 'hearts',
        oddsMode: this.broadcastOddsMode,
        seatHandPoints: st.players.map((p) => ({
          playerId: p.id,
          name: p.name,
          points: p.handPoints,
          rawPenaltyPoints: p.capturedCards.reduce((s, c) => s + getRawHeartPenaltyPoints(c), 0),
        })),
        queenOfSpadesPlayed: queenPlayed && !queenInTrick,
        heartsBroken: st.heartsBroken,
        jackOfDiamondsMode: st.config.mode === 'jack_diamonds',
        jackOfDiamondsPlayed: jackPlayed && !jackInTrick,
        jackOfDiamondsInCurrentTrick: jackInTrick,
        queenOfSpadesInCurrentTrick: queenInTrick,
        queenDangerActive: !queenPlayed && hasPublicVoid && st.trickNumber >= 2,
        tricksRemaining: Math.max(0, 14 - st.trickNumber),
      };
    } else if (this.goFishSession) {
      const st = this.goFishSession.getState();
      const isClub = st.config.rulePreset === 'club';
      const hookArmed = this.goFishHookArmed || Boolean(st.pendingHumanReply?.callHook);
      const hookCallerName = this.goFishHookArmed
        ? this.playerName
        : st.pendingHumanReply?.callHook
          ? st.pendingHumanReply.askerName
          : undefined;
      let isMatchPointBook = false;
      let booksNeededForWin: number | undefined;
      let scoreRemainingForWin: number | undefined;
      let matchPointSeatName: string | undefined;
      if (isClub) {
        const target =
          st.config.targetMode === 'quick' ? 150 : st.config.targetMode === 'grand' ? 500 : 300;
        const leader = [...st.players].sort((a, b) => b.score - a.score)[0];
        if (leader) {
          const rem = target - leader.score;
          if (rem > 0 && rem <= 20) {
            scoreRemainingForWin = rem;
            matchPointSeatName = leader.name;
          }
        }
      } else {
        const bookGoal =
          st.config.targetMode === 'quick' ? 7 : st.config.targetMode === 'grand' ? 25 : 15;
        const leader = [...st.players].sort((a, b) => b.meldsCount - a.meldsCount)[0];
        if (leader) {
          const needed = bookGoal - leader.meldsCount;
          if (needed === 1) {
            isMatchPointBook = true;
            booksNeededForWin = 1;
            matchPointSeatName = leader.name;
          }
        }
      }
      input = {
        gameId: 'go_fish',
        oddsMode: this.broadcastOddsMode,
        hookArmed,
        hookCallerName,
        pondCount: st.pond.length,
        isMatchPointBook,
        booksNeededForWin,
        scoreRemainingForWin,
        matchPointSeatName,
      };
    } else if (this.ginState) {
      const st = this.ginState;
      input = {
        gameId: 'gin_rummy',
        oddsMode: this.broadcastOddsMode,
        stockCount: st.stock.length,
        mode: st.config.mode,
        oklahomaSpadesDouble: st.config.mode === 'oklahoma' && st.scoreMultiplier === 2,
        knockLimit: st.knockLimit,
        isWallImminent: st.stock.length <= 4,
      };
    } else if (this.crazyState) {
      const st = this.crazyState;
      input = {
        gameId: 'crazy_eights',
        oddsMode: this.broadcastOddsMode,
        oneCardDangerSeats: this.isRoundOrMatchOver()
          ? []
          : st.players
              .filter((p) => p.hand.length === 1)
              .map((p) => ({ playerId: p.id, name: p.name })),
        justRecycledStock: this.activeCrazyEightsRecycleBeat,
        pendingDrawCount: st.pendingDrawCount,
      };
    } else if (this.oldMaidState) {
      const st = this.oldMaidState;
      const activePlayersCount = st.players.filter((p) => !p.isSafe && p.hand.length > 0).length;
      const totalCardsRemaining = st.players.reduce((s, p) => s + p.hand.length, 0);
      const hoverTell =
        this.activeOldMaidHoverTension?.shouldTriggerTell && this.activeOldMaidHoverTension.caption
          ? this.activeOldMaidHoverTension
          : null;
      input = {
        gameId: 'old_maid',
        oddsMode: this.broadcastOddsMode,
        activePlayersCount,
        totalCardsRemaining,
        isFinalShowdown: activePlayersCount === 2 && totalCardsRemaining > 0 && totalCardsRemaining <= 5,
        ...(hoverTell
          ? {
              hoverTellDonorName: hoverTell.donorName,
              hoverTellSlotIndex: hoverTell.slotIndex,
              hoverTellCaption: hoverTell.caption,
            }
          : {}),
      };
    } else if (this.pokerState) {
      const st = this.pokerState;
      const activePlayersInPot = st.seats.filter((s) => !s.folded && !s.eliminated).length;
      input = {
        gameId: 'poker_holdem',
        oddsMode: this.broadcastOddsMode,
        street: st.street,
        potChips: st.potChips,
        sidePotCount: Math.max(0, st.sidePots.length - 1),
        isAllInRunout: st.phase === 'all_in_runout',
        activePlayersInPot,
      };
    } else if (this.blackjackState) {
      const st = this.blackjackState;
      const dealerEval =
        st.dealerHoleRevealed && st.dealerCards.length > 0
          ? evaluateBlackjackHand(st.dealerCards, false)
          : null;
      const humanNatural = st.humanHands.some((h) => h.isNaturalBlackjack);
      const activeHumanHand = st.humanHands[st.activeSplitIndex];
      input = {
        gameId: 'blackjack',
        oddsMode: this.broadcastOddsMode,
        isDealerPeeking:
          st.phase === 'dealer_peek' ||
          st.dealerPeekBeat === 'peeking_ace' ||
          st.dealerPeekBeat === 'peeking_ten',
        dealerBlackjack:
          st.dealerPeekBeat === 'dealer_blackjack_reveal' ||
          Boolean(dealerEval?.isNaturalBlackjack),
        dealerBusted: Boolean(dealerEval?.isBust),
        humanNatural21: humanNatural,
        splitHandCount: st.humanHands.length,
        insuranceActive: st.phase === 'insurance_offer',
        doubleDownActive: Boolean(activeHumanHand?.doubleDownCardId),
      };
    }

    if (!input) return null;
    const chyron = computePublicBroadcastChyron(input) ?? this.buildAnalystPublicChyron();
    if (!chyron) return null;
    if (this.broadcastOddsMode === 'broadcast' && chyron.analystOnly) {
      return null;
    }
    return chyron;
  }

  /**
   * Public-only Analyst telemetry chyron (`analystOnly: true`): strictly uses visible card counts
   * and public played history — ZERO hidden-hand peeking. Hidden under `'broadcast'` and `'pure_felt'`,
   * displayed exclusively under `'analyst'` when no higher-priority leverage chyron is active.
   */
  private buildAnalystPublicChyron(): MobileBroadcastChyron | null {
    if (this.isRoundOrMatchOver()) return null;
    if (this.warState) {
      const hTotal = getTotalWarCards(this.warState.players[0]);
      const cTotal = getTotalWarCards(this.warState.players[1]);
      return {
        id: `analyst-war-${hTotal}-${cTotal}`,
        priority: 'P2',
        badge: clampChyronBadge('DECK SPLIT', 'DECK SPLIT'),
        detail: clampChyronDetail(`You ${hTotal} • Rival ${cTotal}`, 'Deck split'),
        tone: 'slate',
        ttlMs: 2200,
        analystOnly: true,
      };
    }
    if (this.heartsState && this.heartsState.phase === 'playing') {
      const heartsOut = this.heartsState.publicPlayedCards.filter((c) => c.suit === 'hearts').length;
      const heartsLeft = Math.max(0, 13 - heartsOut);
      const qLive = !this.heartsState.publicPlayedCards.some((c) => c.id === QUEEN_OF_SPADES_ID);
      const jLive =
        this.heartsState.config.mode === 'jack_diamonds' &&
        !this.heartsState.publicPlayedCards.some((c) => c.id === JACK_OF_DIAMONDS_ID);
      const countDetail =
        qLive && jLive
          ? `${heartsLeft}♥ • Q♠ + J♦ live`
          : !qLive && jLive
            ? `${heartsLeft}♥ left • J♦ (-10) live`
            : `${heartsLeft}♥ left • ${qLive ? 'Q♠ live' : 'Q♠ out'}`;
      return {
        id: `analyst-hearts-${heartsLeft}-${qLive ? 1 : 0}-${jLive ? 1 : 0}`,
        priority: 'P2',
        badge: clampChyronBadge('TABLE COUNT', 'TABLE COUNT'),
        detail: clampChyronDetail(countDetail, 'Hearts count'),
        tone: 'slate',
        ttlMs: 2200,
        analystOnly: true,
      };
    }
    if (this.goFishSession) {
      const st = this.goFishSession.getState();
      const meldWord = st.config.rulePreset === 'club' ? 'trios' : 'books';
      return {
        id: `analyst-gofish-${st.pond.length}-${st.melds.length}`,
        priority: 'P2',
        badge: clampChyronBadge('POND COUNT', 'POND COUNT'),
        detail: clampChyronDetail(`${st.pond.length} pond • ${st.melds.length} ${meldWord}`, 'Pond count'),
        tone: 'slate',
        ttlMs: 2200,
        analystOnly: true,
      };
    }
    if (this.ginState) {
      const st = this.ginState;
      const limitSummary = st.knockLimit === 0 ? 'Gin Only' : `Knock ≤${st.knockLimit}`;
      return {
        id: `analyst-gin-${st.stock.length}-${st.knockLimit}`,
        priority: 'P2',
        badge: clampChyronBadge('STOCK PACE', 'STOCK PACE'),
        detail: clampChyronDetail(`${st.stock.length} stock • ${limitSummary}`, 'Stock pace'),
        tone: 'slate',
        ttlMs: 2200,
        analystOnly: true,
      };
    }
    if (this.crazyState) {
      const st = this.crazyState;
      return {
        id: `analyst-c8-${st.stock.length}-${st.activeSuit}`,
        priority: 'P2',
        badge: clampChyronBadge('TABLE PACE', 'TABLE PACE'),
        detail: clampChyronDetail(`${st.stock.length} stock • Suit ${getSuitSymbol(st.activeSuit)}`, 'Table pace'),
        tone: 'slate',
        ttlMs: 2200,
        analystOnly: true,
      };
    }
    if (this.oldMaidState) {
      const st = this.oldMaidState;
      const activeSeats = st.players.filter((p) => !p.isSafe && p.hand.length > 0).length;
      const cardsLeft = st.players.reduce((s, p) => s + p.hand.length, 0);
      return {
        id: `analyst-om-${cardsLeft}-${activeSeats}`,
        priority: 'P2',
        badge: clampChyronBadge('LIVE ODDS', 'LIVE ODDS'),
        detail: clampChyronDetail(`${cardsLeft} cards • ${activeSeats} seats`, 'Live odds'),
        tone: 'slate',
        ttlMs: 2200,
        analystOnly: true,
      };
    }
    if (this.pokerState) {
      const st = this.pokerState;
      const liveSeats = st.seats.filter((s) => !s.folded && !s.eliminated).length;
      return {
        id: `analyst-poker-${st.street}-${st.potChips}-${liveSeats}`,
        priority: 'P2',
        badge: clampChyronBadge('POT TELEMETRY', 'POT TELEMETRY'),
        detail: clampChyronDetail(
          `Pot ${formatChipUsd(st.potChips)} • ${liveSeats} live • BB ${formatChipUsd(st.config.bigBlind)}`,
          'Pot telemetry',
        ),
        tone: 'slate',
        ttlMs: 2200,
        analystOnly: true,
      };
    }
    if (this.blackjackState) {
      const st = this.blackjackState;
      const snap = toBlackjackBroadcastSnapshot(st);
      const bustPart = snap.dealerBustOdds ? ` • Bust ${Math.round(snap.dealerBustOdds.bustPct)}%` : '';
      return {
        id: `analyst-bj-${st.shoe.length}-${st.dealerCards[0]?.id ?? 'none'}`,
        priority: 'P2',
        badge: clampChyronBadge('SHOE COUNT', 'SHOE COUNT'),
        detail: clampChyronDetail(`${st.shoe.length}/${st.totalShoeCards} left${bustPart}`, 'Shoe count'),
        tone: 'slate',
        ttlMs: 2200,
        analystOnly: true,
      };
    }
    return null;
  }

  // ==========================================================================
  // INTERNAL BROADCAST TELEMETRY HELPERS (GHOST SLIPS, BYSTANDERS, SUMMARY)
  // ==========================================================================

  private emitMicroVictoryBeat(
    payload:
      | { kind: 'go_fish_book'; winnerId: string; rank: Rank; cards: Card[]; durationMs?: number }
      | { kind: 'old_maid_pair'; winnerId: string; pairRank?: Rank; cards: Card[]; durationMs?: number }
      | {
          kind: 'hearts_qspade' | 'hearts_broken';
          actorId: string;
          victimId?: string;
          cards: Card[];
          durationMs?: number;
        }
      | {
          kind: 'gin_meld_formed';
          actorId: string;
          cards: Card[];
          meldKind: 'set' | 'run';
          durationMs?: number;
        }
      | {
          kind: 'wild_eight_slam';
          actorId: string;
          targetSeatId?: string;
          declaredSuit: Suit;
          card: Card;
          durationMs?: number;
        }
      | {
          kind: 'war_royal_clash' | 'war_near_miss';
          winnerId: string;
          humanCard: Card;
          cpuCard: Card;
          streakCount?: number;
          durationMs?: number;
        },
  ): MicroVictoryBeat {
    this.microVictorySeq += 1;
    const id = `mv-${this.microVictorySeq}`;
    let beat: MicroVictoryBeat;
    switch (payload.kind) {
      case 'go_fish_book':
        beat = {
          id,
          kind: 'go_fish_book',
          winnerId: payload.winnerId,
          rank: payload.rank,
          cards: payload.cards.map((c) => ({ ...c })),
          durationMs: payload.durationMs ?? 1250,
        };
        break;
      case 'old_maid_pair':
        beat = {
          id,
          kind: 'old_maid_pair',
          winnerId: payload.winnerId,
          pairRank: payload.pairRank ?? payload.cards[0]?.rank,
          cards: payload.cards.map((c) => ({ ...c })),
          durationMs: payload.durationMs ?? 1100,
        };
        break;
      case 'hearts_qspade':
      case 'hearts_broken':
        beat = {
          id,
          kind: payload.kind,
          actorId: payload.actorId,
          ...(payload.victimId ? { victimId: payload.victimId } : {}),
          cards: payload.cards.map((c) => ({ ...c })),
          durationMs: payload.durationMs ?? 1000,
        };
        break;
      case 'gin_meld_formed':
        beat = {
          id,
          kind: 'gin_meld_formed',
          actorId: payload.actorId,
          cards: payload.cards.map((c) => ({ ...c })),
          meldKind: payload.meldKind,
          durationMs: payload.durationMs ?? 850,
        };
        break;
      case 'wild_eight_slam':
        beat = {
          id,
          kind: 'wild_eight_slam',
          actorId: payload.actorId,
          ...(payload.targetSeatId ? { targetSeatId: payload.targetSeatId } : {}),
          declaredSuit: payload.declaredSuit,
          card: { ...payload.card },
          durationMs: payload.durationMs ?? 900,
        };
        break;
      case 'war_royal_clash':
      case 'war_near_miss':
        beat = {
          id,
          kind: payload.kind,
          winnerId: payload.winnerId,
          actorId: payload.winnerId,
          humanCard: { ...payload.humanCard },
          cpuCard: { ...payload.cpuCard },
          ...(payload.streakCount !== undefined ? { streakCount: payload.streakCount } : {}),
          durationMs: payload.durationMs ?? (payload.kind === 'war_royal_clash' ? 950 : 900),
        };
        break;
    }
    this.activeMicroVictory = {
      beat,
      expiresAtMs: Date.now() + beat.durationMs + 250,
    };
    return beat;
  }

  private emitCamaraderieBeat(
    kind: CamaraderieBeatKind,
    opts: { winnerId?: string; actorId?: string; victimId?: string; durationMs?: number } = {},
  ): void {
    const seatedRivals = this.getSeatedRivalSummaries().map((r) => ({
      seatId: r.playerId,
      mascotId: r.mascotId,
    }));
    const reactions = buildCamaraderieReactions({
      kind,
      seatedRivals,
      winnerId: opts.winnerId,
      actorId: opts.actorId,
      victimId: opts.victimId,
      durationMs: opts.durationMs,
    });
    if (reactions.length === 0) return;
    const maxDur = reactions.reduce((m, r) => Math.max(m, r.durationMs), 1200);
    this.activeCamaraderie = {
      reactions,
      expiresAtMs: Date.now() + maxDur + 250,
    };
  }

  private setActiveRivalryArc(arc: TableRivalryArc, durationMs = 2600): void {
    const cleanLabel = fitBroadcastText(arc.label, RIVALRY_ARC_LABEL_MAX_CHARS, 'TABLE DRAMA');
    this.activeRivalryArc = {
      arc: {
        ...arc,
        label: cleanLabel,
      },
      expiresAtMs: Date.now() + Math.max(1000, durationMs),
    };
  }

  private recordSessionQueenDump(
    dumperId: string,
    victimId: string,
    victimName: string,
  ): number {
    const key = `${dumperId}->${victimId}`;
    const nextCount = (this.sessionQueenDumpsByPair.get(key) ?? 0) + 1;
    this.sessionQueenDumpsByPair.set(key, nextCount);
    if (nextCount >= 2) {
      const targetShort = victimId === 'human' ? this.playerName : shortPartnerName(victimName);
      this.setActiveRivalryArc(
        {
          kind: 'hearts_repeat_queen',
          actorId: dumperId,
          targetId: victimId,
          count: nextCount,
          label: `Q♠ on ${targetShort} ×${nextCount}`,
        },
        3200,
      );
    }
    return nextCount;
  }

  private recordSessionGoFishSteal(
    thiefId: string,
    victimId: string,
    victimName: string,
  ): number {
    const key = `${thiefId}->${victimId}`;
    const nextCount = (this.sessionGoFishStealsByPair.get(key) ?? 0) + 1;
    this.sessionGoFishStealsByPair.set(key, nextCount);
    if (nextCount >= 3) {
      const targetShort = victimId === 'human' ? this.playerName : shortPartnerName(victimName);
      this.setActiveRivalryArc(
        {
          kind: 'go_fish_grudge_steal',
          actorId: thiefId,
          targetId: victimId,
          count: nextCount,
          label: `Raided ${targetShort} ×${nextCount}`,
        },
        2800,
      );
    }
    return nextCount;
  }

  private recordSessionGinSnatch(
    snatcherId: string,
    snatcherName: string,
    victimId: string,
  ): number {
    const nextCount = (this.sessionGinSnatchesByActor.get(snatcherId) ?? 0) + 1;
    this.sessionGinSnatchesByActor.set(snatcherId, nextCount);
    this.emitCamaraderieBeat('gin_snatch', {
      winnerId: snatcherId,
      victimId,
      durationMs: 1250,
    });
    if (nextCount >= 2) {
      const who = snatcherId === 'human' ? this.playerName : shortPartnerName(snatcherName);
      this.setActiveRivalryArc(
        {
          kind: 'gin_discard_snatch',
          actorId: snatcherId,
          targetId: victimId,
          count: nextCount,
          label: `${who} snatched ${nextCount} discards`,
        },
        2600,
      );
    }
    return nextCount;
  }

  private checkOldMaidFinalStandoffArc(): void {
    if (!this.oldMaidState || this.oldMaidState.phase !== 'playing') return;
    const totalCards = this.oldMaidState.players.reduce((sum, p) => sum + p.hand.length, 0);
    if (totalCards <= 3 && totalCards >= 2) {
      const activeSeat = this.oldMaidState.players[this.oldMaidState.activePlayerIndex];
      this.setActiveRivalryArc(
        {
          kind: 'old_maid_final_standoff',
          actorId: activeSeat?.id ?? 'human',
          count: totalCards,
          label: totalCards === 2 ? 'FINAL 2 CARDS • 50/50' : 'FINAL 3 CARDS STANDOFF',
        },
        3200,
      );
    }
  }

  /**
   * Computes a strictly PUBLIC-ONLY live tension dial [0..1] across all 6 games.
   * Zero peeking: never inspects hidden cards or `isBluff` flags.
   */
  private computeCurrentTableHeat(): number {
    let heat = 0.15;
    if (this.warState) {
      const st = this.warState;
      if (st.phase === 'match_over') return 1;
      const latestRound = st.history[st.history.length - 1]?.roundNumber ?? st.roundNumber;
      const effRound = Math.max(st.roundNumber, latestRound);
      const roundFrac = st.maxRounds > 0 ? Math.min(1, effRound / st.maxRounds) : 0;
      const hTotal = getTotalWarCards(st.players[0]);
      const cTotal = getTotalWarCards(st.players[1]);
      heat = 0.16 + roundFrac * 0.48;
      if (Math.abs(hTotal - cTotal) <= 4 && effRound >= 4) heat += 0.14;
      if (this.sessionWarStreak.count >= 3) heat += 0.14;
      if (effRound >= st.maxRounds - 2 && st.maxRounds > 0) heat = Math.max(heat, 0.88);
      if (st.roundNumber > st.maxRounds && st.maxRounds > 0) heat = Math.max(heat, 0.98);
      if (Math.min(hTotal, cTotal) <= 5) heat = Math.max(heat, 0.88);
      if (st.phase === 'in_war_tie') {
        heat = Math.max(heat, st.warDepth >= 2 ? 0.96 : 0.86);
      }
    } else if (this.heartsState) {
      const st = this.heartsState;
      if (st.moonShooterId || st.phase === 'hand_over' || st.phase === 'match_over') return 1;
      if (st.phase === 'passing') return 0.25;
      const trickFrac = Math.min(1, Math.max(0, (st.trickNumber - 1) / 13));
      const hasQueenInTrick = st.currentTrick.some((t) => t.card.id === QUEEN_OF_SPADES_ID);
      const hasJackBonusInTrick =
        st.config.mode === 'jack_diamonds' &&
        st.currentTrick.some((t) => t.card.id === JACK_OF_DIAMONDS_ID);
      const queenUnplayed =
        !hasQueenInTrick && !st.publicPlayedCards.some((c) => c.id === QUEEN_OF_SPADES_ID);
      const queenStalking =
        st.currentTrick.length >= 1 &&
        st.currentTrick[0].card.suit === 'spades' &&
        st.currentTrick[0].card.rank >= 13 &&
        queenUnplayed;
      const rawBySeat = st.players.map((p) =>
        p.capturedCards.reduce((s, c) => s + getRawHeartPenaltyPoints(c), 0),
      );
      const scoring = rawBySeat.filter((pts) => pts > 0);
      const moonWatch = scoring.length === 1 && scoring[0] >= 8;
      heat = 0.14 + trickFrac * 0.28 + (st.heartsBroken ? 0.14 : 0);
      if (queenUnplayed && st.trickNumber >= 5) heat += 0.12;
      if (hasJackBonusInTrick) heat = Math.max(heat, 0.76);
      if (queenStalking) heat = Math.max(heat, 0.78);
      if (hasQueenInTrick || this.activeCompletedTrickHold?.hasQueenOfSpades) {
        heat = Math.max(heat, 0.90);
      }
      if (moonWatch) heat = Math.max(heat, 0.92);
    } else if (this.oldMaidState) {
      const st = this.oldMaidState;
      if (st.phase === 'hand_over' || st.phase === 'match_over') return 1;
      const totalCards = st.players.reduce((sum, p) => sum + p.hand.length, 0);
      const pairFrac = Math.min(1, Math.max(0, (51 - totalCards) / 51));
      heat = 0.18 + pairFrac * 0.44;
      if (this.activeOldMaidHoverTension && this.activeOldMaidHoverTension.intensity >= 0.75) {
        heat += 0.24;
      }
      if (totalCards <= 5) heat = Math.max(heat, 0.78);
      if (totalCards <= 3) heat = Math.max(heat, 0.94);
    } else if (this.goFishSession) {
      const st = this.goFishSession.getState();
      if (st.phase === 'hand_over' || st.phase === 'match_over') return 1;
      const bookFrac = Math.min(1, Math.max(0, st.melds.length / 13));
      const hookArmed = Boolean(this.goFishHookArmed || st.pendingHumanReply?.callHook);
      heat = 0.15 + bookFrac * 0.46 + (st.pond.length === 0 ? 0.15 : 0);
      if (hookArmed) heat = Math.max(heat, 0.82);
      if (st.melds.length >= 10) heat = Math.max(heat, 0.85);
    } else if (this.ginState) {
      const st = this.ginState;
      if (st.phase === 'hand_over' || st.phase === 'match_over') return 1;
      const stockFrac = Math.min(1, Math.max(0, (31 - st.stock.length) / 29));
      heat = 0.18 + stockFrac * 0.48 + (st.scoreMultiplier === 2 ? 0.10 : 0);
      if (st.stock.length <= 8) heat = Math.max(heat, 0.78);
      if (st.stock.length <= 4) heat = Math.max(heat, 0.92);
    } else if (this.crazyState) {
      const st = this.crazyState;
      if (st.phase === 'hand_over' || st.phase === 'match_over') return 1;
      const minHand = Math.min(...st.players.map((p) => p.hand.length));
      heat = 0.18 + Math.min(1, Math.max(0, 1 - minHand / 7)) * 0.44;
      if (minHand <= 2) heat = Math.max(heat, 0.72);
      if (st.pendingDrawCount > 0) heat = Math.max(heat, st.pendingDrawCount >= 4 ? 0.92 : 0.78);
      if (minHand <= 1) heat = Math.max(heat, 0.90);
    } else if (this.pokerState) {
      const st = this.pokerState;
      if (st.phase === 'match_over' || st.phase === 'all_in_runout') return 0.96;
      if (st.phase === 'hand_over') return 0.9;
      const bb = Math.max(1, st.config.bigBlind);
      const potRatio = Math.min(1, st.potChips / (bb * 20));
      const streetBase =
        st.street === 'preflop' ? 0.22 : st.street === 'flop' ? 0.40 : st.street === 'turn' ? 0.58 : 0.76;
      heat = streetBase + potRatio * 0.28;
      if (st.seats.some((s) => s.allIn && !s.folded)) heat = Math.max(heat, 0.92);
    } else if (this.blackjackState) {
      const st = this.blackjackState;
      if (st.phase === 'betting') return 0.18;
      if (st.phase === 'hand_over') return 0.88;
      if (st.phase === 'dealer_peek' || st.phase === 'insurance_offer') return 0.86;
      heat = 0.42;
      if (st.humanHands.length > 1) heat = Math.max(heat, 0.74);
      if (st.humanHands.some((h) => Boolean(h.doubleDownCardId))) heat = Math.max(heat, 0.80);
      if (st.humanHands.some((h) => h.isNaturalBlackjack)) heat = Math.max(heat, 0.92);
    }
    return Math.round(Math.max(0, Math.min(1, heat)) * 100) / 100;
  }

  private computeTableHeatTier(): 0 | 1 | 2 | 3 {
    const heat = this.computeCurrentTableHeat();
    if (
      heat >= 0.85 ||
      this.sessionBlackjackWinStreak >= 3 ||
      this.pokerState?.phase === 'all_in_runout'
    ) {
      return 3;
    }
    if (heat >= 0.65 || this.sessionBlackjackWinStreak >= 2) return 2;
    if (heat >= 0.38) return 1;
    return 0;
  }

  private emitGoFishBookMicroVictory(melds: readonly Meld[], victimId?: string): boolean {
    const fullBooks = melds.filter(
      (m) => m.kind === 'book' || m.cards.length >= 4 || Boolean(m.cappedById),
    );
    if (fullBooks.length === 0) return false;
    const book = fullBooks[fullBooks.length - 1];
    this.emitMicroVictoryBeat({
      kind: 'go_fish_book',
      winnerId: book.ownerId,
      rank: book.rank,
      cards: book.cards,
      durationMs: 1250,
    });
    this.emitCamaraderieBeat('go_fish_book', {
      winnerId: book.ownerId,
      victimId,
      durationMs: 1350,
    });
    return true;
  }

  private resolveCurrentHeartsTrickHighSeatId(st: HeartsState): string | undefined {
    if (st.currentTrick.length === 0) return undefined;
    const leadSuit = st.currentTrick[0].card.suit;
    let best = st.currentTrick[0];
    for (const play of st.currentTrick) {
      if (play.card.suit === leadSuit && play.card.rank > best.card.rank) {
        best = play;
      }
    }
    return best.playerId;
  }

  private buildCurrentWarChoreography(): WarChoreographyState | null {
    if (!this.warState) return null;
    const st = this.warState;
    if (st.phase === 'in_war_tie') {
      const stage: WarChoreographyState['stage'] =
        this.activeWarTieStage?.stage === 'awaiting_champion' ? 'champion_flip' : 'laying_stakes';
      let humanBurnCards: Card[] = [];
      let cpuBurnCards: Card[] = [];
      if (this.activeWarTieStage && this.activeWarTieStage.beats.length > 0) {
        const orderedBurns = [...this.activeWarTieStage.beats]
          .filter((b) => !b.faceUp && b.beatIndex >= 1)
          .sort((a, b) => a.beatIndex - b.beatIndex);
        humanBurnCards = orderedBurns
          .filter((b) => b.ownerId === 'human')
          .map((b) => ({ ...b.card }));
        cpuBurnCards = orderedBurns
          .filter((b) => b.ownerId !== 'human')
          .map((b) => ({ ...b.card }));
      }
      if (humanBurnCards.length === 0 && cpuBurnCards.length === 0 && st.pot.length > 0) {
        const burns = st.pot.filter((e) => !e.faceUp);
        humanBurnCards = burns.filter((e) => e.ownerId === 'human').map((e) => ({ ...e.card }));
        cpuBurnCards = burns.filter((e) => e.ownerId !== 'human').map((e) => ({ ...e.card }));
      }
      const burnTotal = Math.max(
        st.warRequiredBurnCount ?? 0,
        this.activeWarTieStage?.totalBurnPairs ?? 0,
        humanBurnCards.length,
        cpuBurnCards.length,
      );
      return {
        stage,
        burnTotal,
        humanBurnCards,
        cpuBurnCards,
        warDepth: Math.max(1, st.warDepth),
        potTotal: st.pot.length,
        isDoubleWar: st.warDepth >= 2,
      };
    }
    if (this.activeWarTieStage?.stage === 'war_resolved' && this.activeWarResolvedChoreography) {
      const c = this.activeWarResolvedChoreography;
      return {
        stage: 'spoils_reveal',
        burnTotal: c.burnTotal,
        humanBurnCards: c.humanBurnCards.map((x) => ({ ...x })),
        cpuBurnCards: c.cpuBurnCards.map((x) => ({ ...x })),
        winnerId: c.winnerId,
        capturedCards: c.capturedCards ? c.capturedCards.map((x) => ({ ...x })) : [],
        highlightRoyals: c.highlightRoyals ? c.highlightRoyals.map((x) => ({ ...x })) : [],
        revealDurationMs: c.revealDurationMs ?? WAR_SPOILS_REVEAL_DURATION_MS,
        ...(c.warDepth !== undefined ? { warDepth: c.warDepth } : {}),
        ...(c.potTotal !== undefined ? { potTotal: c.potTotal } : {}),
        ...(c.isDoubleWar !== undefined ? { isDoubleWar: c.isDoubleWar } : {}),
      };
    }
    return null;
  }

  private emitFeltGhostSlip(spec: {
    kind: FeltGhostSlipKind;
    actorId: string;
    actorName?: string;
    fromSeat: SeatCompass | 'pond' | 'discard';
    toSeat: SeatCompass | 'table';
    visibleCards?: readonly Card[];
    faceDownCount?: number;
    label?: string;
  }): FeltGhostSlipSpec {
    this.ghostSlipSeq += 1;
    const built = buildFeltGhostSlip({
      id: `ghost-${this.ghostSlipSeq}`,
      kind: spec.kind,
      actorId: spec.actorId,
      actorName: spec.actorName,
      fromSeat: spec.fromSeat,
      toSeat: spec.toSeat,
      visibleCards: spec.visibleCards,
      faceDownCount: spec.faceDownCount,
      label: spec.label,
      createdAtMs: Date.now(),
    });
    this.activeFeltGhostSlip = built;
    return built;
  }

  private captureCurrentTableSnapshot(): PostHandTurnTableSnapshot | undefined {
    if (this.ginState) {
      const st = this.ginState;
      const [human, cpu] = st.players;
      const discardTop =
        st.discardPile.length > 0 ? { ...st.discardPile[st.discardPile.length - 1] } : null;
      let meldsBySeat: Record<string, Card[][]> | undefined;
      let deadwoodBySeat: Record<string, Card[]> | undefined;
      let layoffCardIds: string[] | undefined;
      if (st.showdown && st.showdown.outcome !== 'wall_draw') {
        const knockerIsHuman = st.showdown.knockerId === human.id;
        const layoffTargets =
          this.activeGinShowdownSequence && this.ginShowdownSourceRef === st.showdown
            ? this.activeGinShowdownSequence.defenderLayoffs
            : computeGinLayoffTargets(st.showdown.knockerMelds, st.showdown.defenderLayoffs);
        const layoffIdSet = new Set(layoffTargets.map((l) => l.card.id));
        const knockerMelds = mergeSortedGinMeldsWithLayoffs(
          st.showdown.knockerMelds.map((m) => m.cards),
          layoffTargets,
        );
        const knockerMeldIdSet = new Set(knockerMelds.flat().map((c) => c.id));
        const defenderMelds = st.showdown.defenderMelds.map((m) => sortGinMeldCardsForDisplay(m.cards));
        const defenderMeldIdSet = new Set(defenderMelds.flat().map((c) => c.id));
        const knockerDeadwood = sortSnapshotGinCards(
          st.showdown.knockerDeadwood.filter((c) => !knockerMeldIdSet.has(c.id)),
        );
        const defenderDeadwood = sortSnapshotGinCards(
          st.showdown.defenderDeadwood.filter(
            (c) => !layoffIdSet.has(c.id) && !defenderMeldIdSet.has(c.id) && !knockerMeldIdSet.has(c.id),
          ),
        );
        meldsBySeat = {
          [human.id]: knockerIsHuman ? knockerMelds : defenderMelds,
          [cpu.id]: knockerIsHuman ? defenderMelds : knockerMelds,
        };
        deadwoodBySeat = {
          [human.id]: knockerIsHuman ? knockerDeadwood : defenderDeadwood,
          [cpu.id]: knockerIsHuman ? defenderDeadwood : knockerDeadwood,
        };
        if (layoffTargets.length > 0) {
          layoffCardIds = layoffTargets.map((l) => l.card.id);
        }
      }
      return {
        humanHand: sortSnapshotGinCards(human.hand),
        rivalHands: {
          [cpu.id]: sortSnapshotGinCards(cpu.hand),
        },
        discardTop,
        ...(meldsBySeat ? { meldsBySeat } : {}),
        ...(deadwoodBySeat ? { deadwoodBySeat } : {}),
        ...(layoffCardIds ? { layoffCardIds } : {}),
      };
    }

    if (this.heartsState) {
      const st = this.heartsState;
      const human = st.players[0];
      const rivalHands: Record<string, Card[]> = {};
      for (const p of st.players.slice(1)) {
        rivalHands[p.id] = sortSnapshotCardsBySuit(p.hand);
      }
      let discardTop: Card | null = null;
      if (st.currentTrick.length > 0) {
        const leadSuit = st.currentTrick[0].card.suit;
        let winPlay = st.currentTrick[0];
        for (const tp of st.currentTrick) {
          if (tp.card.suit === leadSuit && tp.card.rank > winPlay.card.rank) {
            winPlay = tp;
          }
        }
        discardTop = { ...winPlay.card };
      } else if (this.lastCompletedHeartsTrick && this.lastCompletedHeartsTrick.cards.length > 0) {
        const winCard =
          this.lastCompletedHeartsTrick.cards.find((c) => c.isWinner)?.card ??
          this.lastCompletedHeartsTrick.cards[this.lastCompletedHeartsTrick.cards.length - 1]?.card;
        discardTop = winCard ? { ...winCard } : null;
      }
      return {
        humanHand: sortSnapshotCardsBySuit(human.hand),
        rivalHands,
        discardTop,
      };
    }

    if (this.goFishSession) {
      const st = this.goFishSession.getState();
      const human = st.players[0];
      const rivalHands: Record<string, Card[]> = {};
      const meldsBySeat: Record<string, Card[][]> = {};
      for (const p of st.players) {
        meldsBySeat[p.id] = [];
        if (!p.isHuman) {
          rivalHands[p.id] = sortSnapshotCardsByRank(p.hand);
        }
      }
      for (const m of st.melds) {
        (meldsBySeat[m.ownerId] ??= []).push(m.cards.map((c) => ({ ...c })));
      }
      return {
        humanHand: sortSnapshotCardsByRank(human.hand),
        rivalHands,
        discardTop: null,
        meldsBySeat,
      };
    }

    if (this.oldMaidState) {
      const st = this.oldMaidState;
      const human = st.players[0];
      const rivalHands: Record<string, Card[]> = {};
      const meldsBySeat: Record<string, Card[][]> = {};
      for (const p of st.players) {
        meldsBySeat[p.id] = [];
        if (!p.isHuman) {
          rivalHands[p.id] = sortSnapshotCardsByRank(p.hand);
        }
      }
      for (const ps of st.pairStacks) {
        (meldsBySeat[ps.ownerId] ??= []).push(ps.cards.map((c) => ({ ...c })));
      }
      // At Old Maid showdown (hand_over / match_over), preserve the loser's lone Queen in `discardTop`
      // so X-Ray rewind keeps Q♠ / the odd Queen visible face-up on the felt AND inside Final Hands!
      let showdownQueenCard: Card | null = null;
      if (st.phase === 'hand_over' || st.phase === 'match_over') {
        const loser =
          (st.oldMaidLoserId ? st.players.find((p) => p.id === st.oldMaidLoserId) : undefined) ??
          st.players.find((p) => !p.isSafe && p.hand.length === 1);
        const loneQueen = loser?.hand.find((c) => c.rank === 12) ?? loser?.hand[0];
        if (loneQueen) {
          showdownQueenCard = { ...loneQueen };
        }
      }
      return {
        humanHand: sortSnapshotCardsByRank(human.hand),
        rivalHands,
        discardTop: showdownQueenCard,
        meldsBySeat,
      };
    }

    if (this.crazyState) {
      const st = this.crazyState;
      const human = st.players[0];
      const rivalHands: Record<string, Card[]> = {};
      for (const p of st.players.slice(1)) {
        rivalHands[p.id] = sortSnapshotCardsBySuit(p.hand);
      }
      const discardTop =
        st.discardPile.length > 0 ? { ...st.discardPile[st.discardPile.length - 1] } : null;
      let meldsBySeat: Record<string, Card[][]> | undefined;
      if (st.phase === 'hand_over' || st.phase === 'match_over') {
        meldsBySeat = {};
        for (const p of st.players) {
          if (p.hand.length > 0) {
            const sortedPenalty = [...p.hand]
              .map((c) => ({ ...c }))
              .sort((a, b) => {
                const pa = getCrazyEightsCardPenalty(a);
                const pb = getCrazyEightsCardPenalty(b);
                if (pb !== pa) return pb - pa;
                return ALTERNATING_SUIT_ORDER[a.suit] !== ALTERNATING_SUIT_ORDER[b.suit]
                  ? ALTERNATING_SUIT_ORDER[a.suit] - ALTERNATING_SUIT_ORDER[b.suit]
                  : b.rank - a.rank;
              });
            meldsBySeat[p.id] = [sortedPenalty];
          }
        }
      }
      return {
        humanHand: sortSnapshotCardsBySuit(human.hand),
        rivalHands,
        discardTop,
        ...(meldsBySeat && Object.keys(meldsBySeat).length > 0 ? { meldsBySeat } : {}),
      };
    }

    if (this.warState) {
      const st = this.warState;
      const [human, cpu] = st.players;
      const hTotal = getTotalWarCards(human);
      const cTotal = getTotalWarCards(cpu);
      const extractWarPreview = (p: WarState['players'][number]): Card[] => {
        const activePool = [...p.reserve, ...p.drawDeck.slice(-5).reverse()];
        const raw = activePool.length > 0 ? activePool.slice(0, 8) : p.spoils.slice(-6);
        return sortSnapshotCardsByRank(raw);
      };
      const last = st.lastDuel;
      const latestEv = st.history[st.history.length - 1];
      let warClash: PostHandTurnTableSnapshot['warClash'];
      if (last) {
        const clashCardIds = new Set<string>([last.humanCard.id, last.cpuCard.id]);
        const burnedCards: Array<{ ownerId: string; card: Card; faceUp: boolean }> = [];
        if (st.pot.length > 0) {
          for (const entry of st.pot) {
            if (!clashCardIds.has(entry.card.id)) {
              burnedCards.push({
                ownerId: entry.ownerId,
                card: { ...entry.card },
                faceUp: entry.faceUp,
              });
            }
          }
        } else if (this.activeWarTieStage?.stage === 'war_resolved') {
          for (const beat of this.activeWarTieStage.beats) {
            if (!clashCardIds.has(beat.card.id)) {
              burnedCards.push({
                ownerId: beat.ownerId,
                card: { ...beat.card },
                faceUp: true,
              });
            }
          }
        }
        const resolvedWasWar = Boolean(
          last.wasWar ||
            st.phase === 'in_war_tie' ||
            st.warDepth > 0 ||
            this.activeWarTieStage?.stage === 'war_resolved' ||
            burnedCards.length > 0,
        );
        const resolvedWarDepth =
          st.warDepth > 0
            ? st.warDepth
            : this.activeWarTieStage?.warDepth ?? latestEv?.warDepth ?? (resolvedWasWar ? 1 : 0);
        const potSize =
          st.pot.length > 0
            ? st.pot.length
            : this.activeWarTieStage?.spoilsWon ?? latestEv?.potSize ?? burnedCards.length + 2;
        warClash = {
          humanCard: { ...last.humanCard },
          cpuCard: { ...last.cpuCard },
          winnerId: last.winnerId,
          wasWar: resolvedWasWar,
          warDepth: resolvedWarDepth,
          burnedCards,
          potSize,
          roundNumber: latestEv?.roundNumber ?? st.roundNumber,
        };
      }
      return {
        humanHand: extractWarPreview(human),
        rivalHands: {
          [cpu.id]: extractWarPreview(cpu),
        },
        discardTop: last?.cpuCard ? { ...last.cpuCard } : null,
        humanCount: hTotal,
        rivalCount: cTotal,
        stackCountsBySeat: {
          human: hTotal,
          [cpu.id]: cTotal,
        },
        ...(warClash ? { warClash } : {}),
      };
    }

    return undefined;
  }

  private recordHandBroadcastBeat(
    beat: Omit<PostHandHistoryBeatInput, 'seq'>,
  ): void {
    this.broadcastHistorySeq += 1;
    const tableSnapshot = beat.tableSnapshot
      ? cloneTurnTableSnapshot(beat.tableSnapshot)
      : this.captureCurrentTableSnapshot();
    const ginFields = this.ginState
      ? {
          stockRemaining: beat.stockRemaining ?? this.ginState.stock.length,
          knockLimit: beat.knockLimit ?? this.ginState.knockLimit,
          isHumanTurnAfter: beat.isHumanTurnAfter ?? this.ginState.activePlayerIndex === 0,
        }
      : {};
    this.handBroadcastHistory.push({
      ...beat,
      ...ginFields,
      seq: this.broadcastHistorySeq,
      cards: beat.cards ? beat.cards.map((c) => ({ ...c })) : undefined,
      ...(tableSnapshot ? { tableSnapshot } : {}),
    });
    if (beat.actorId && beat.kind !== 'deal' && beat.kind !== 'pass_cards') {
      this.lastCardLandedWatch = {
        seatId: beat.actorId,
        expiresAtMs: Date.now() + 2200,
      };
    }
  }

  private recordBluffEvent(event: TrackedBluffEvent, dedupeKey: string): void {
    if (!event.wasBluff) return;
    if (this.loggedBluffKeys.has(dedupeKey)) {
      if (event.fooledHuman !== undefined) {
        const existing = this.handBluffLog.find(
          (b) =>
            (event.actorId && b.actorId ? b.actorId === event.actorId : b.mascotId === event.mascotId) &&
            b.turn === event.turn,
        );
        if (existing) {
          existing.fooledHuman = event.fooledHuman;
        }
      }
      return;
    }
    this.loggedBluffKeys.add(dedupeKey);
    this.handBluffLog.push({ ...event });
  }

  private recordOldMaidBluffIfPresent(fooledHuman?: boolean): void {
    if (!this.oldMaidState?.donorTell?.isBluff) return;
    // Confessions directly address the Human player ("you bit clean") — only log tells presented to Human!
    if (this.oldMaidState.activePlayerIndex !== 0) return;
    const tell = this.oldMaidState.donorTell;
    const donor = this.oldMaidState.players.find((p) => p.id === tell.donorId && !p.isHuman);
    if (!donor?.mascotId) return;
    const turn = Math.max(1, this.oldMaidState.turnNumber);
    const key = `om:${this.oldMaidState.handNumber}:${turn}:${donor.id}`;
    this.recordBluffEvent(
      {
        actorId: donor.id,
        mascotId: donor.mascotId,
        actorName: donor.name,
        turn,
        tellKind: tell.kind,
        wasBluff: true,
        fooledHuman,
      },
      key,
    );
  }

  private buildDramaticBystanderReactions(
    excludeSeatIds: readonly string[],
    context: 'queen_drop' | 'moon_threat' | 'war_clash' | 'gin_knock' | 'big_pot',
    victimId?: string,
  ): BystanderReactionSpec[] {
    const excluded = new Set(excludeSeatIds);
    const bystanders = this.getSeatedRivalSummaries().filter((r) => !excluded.has(r.playerId));
    if (bystanders.length === 0) return [];

    const count = bystanders.length;
    return bystanders.map((b, idx) => {
      const isVictim = b.playerId === victimId;
      let expr: BystanderReactionExpr;
      if (b.mascotId === 'aldous' && (context === 'queen_drop' || context === 'moon_threat' || context === 'war_clash' || isVictim)) {
        expr = 'shell_retract';
      } else if (isVictim) {
        expr = context === 'queen_drop' || context === 'war_clash' ? 'shock_jolt' : 'busted_groan';
      } else if (b.mascotId === 'clover' && context !== 'queen_drop') {
        expr = 'ear_perk';
      } else if (context === 'queen_drop' || context === 'moon_threat' || context === 'war_clash') {
        expr = b.mascotId === 'peacock' || b.mascotId === 'vesper' ? 'glint' : 'shock_jolt';
      } else {
        expr = b.mascotId === 'vesper' || b.mascotId === 'chameleon' ? 'suspicious_squint' : 'glint';
      }
      const delayMs = count <= 1 ? 80 : Math.min(180, 65 + Math.round((idx / (count - 1)) * 105));
      const prof = getPersonalityProfile(b.mascotId);
      const durationMs = Math.round(800 + (prof?.bystanderExpressiveness ?? 0.65) * 420);
      return {
        seatId: b.playerId,
        mascotId: b.mascotId,
        expr,
        delayMs,
        durationMs,
      };
    });
  }

  private buildAndStoreGinShowdownSequence(st: GinRummyState): GinShowdownSequence | null {
    const sd: GinShowdownResult | undefined = st.showdown;
    if (!sd || sd.outcome === 'wall_draw') {
      this.activeGinShowdownSequence = null;
      this.ginShowdownSourceRef = null;
      return null;
    }
    const knocker =
      (sd.knockerId ? st.players.find((p) => p.id === sd.knockerId) : undefined) ?? st.players[0];
    const defender = st.players.find((p) => p.id !== knocker.id) ?? st.players[1];
    const knockerMeldsSorted = sd.knockerMelds.map((m) => sortGinMeldCardsForDisplay(m.cards));
    const defenderMeldsSorted = sd.defenderMelds.map((m) => sortGinMeldCardsForDisplay(m.cards));
    const defenderLayoffs = computeGinLayoffTargets(sd.knockerMelds, sd.defenderLayoffs);
    const knockerMeldIdSet = new Set(knockerMeldsSorted.flat().map((c) => c.id));
    const defenderExcludeIdSet = new Set<string>([
      ...defenderMeldsSorted.flat().map((c) => c.id),
      ...defenderLayoffs.map((l) => l.card.id),
      ...knockerMeldIdSet,
    ]);
    const seq: GinShowdownSequence = {
      knockerId: knocker.id,
      knockerName: knocker.name,
      defenderId: defender.id,
      defenderName: defender.name,
      outcome: sd.outcome,
      knockerMelds: knockerMeldsSorted,
      knockerDeadwood: sortSnapshotGinCards(
        sd.knockerDeadwood.filter((c) => !knockerMeldIdSet.has(c.id)),
      ),
      knockerDwPts: sd.knockerDeadwoodPts,
      defenderMelds: defenderMeldsSorted,
      defenderLayoffs,
      defenderRemainingDeadwood: sortSnapshotGinCards(
        sd.defenderDeadwood.filter((c) => !defenderExcludeIdSet.has(c.id)),
      ),
      defenderFinalDwPts: sd.defenderNetDeadwoodPts,
      netPointsAwarded: sd.pointsAwarded,
    };
    this.activeGinShowdownSequence = seq;
    this.ginShowdownSourceRef = sd;
    return seq;
  }

  private recordHeartsPlayTelemetry(
    seatIdx: number,
    actor: { id: string; name: string; isHuman: boolean; mascotId?: MascotId },
    playedCard: Card,
    leadSuitBefore: Suit | undefined,
    completingTrickNum: number,
    hold: CompletedTrickHold | undefined,
  ): void {
    if (!this.heartsState) return;
    const st = this.heartsState;
    const actorCompass = resolveSeatCompass(seatIdx, 4);

    // 1. Track strictly public off-suit voids (ZERO hidden-card peeking!)
    if (leadSuitBefore !== undefined && playedCard.suit !== leadSuitBefore) {
      const existing = this.publicHeartsVoidSuits[actor.id] ?? [];
      if (!existing.includes(leadSuitBefore)) {
        this.publicHeartsVoidSuits[actor.id] = [...existing, leadSuitBefore];
      }
      const queenAlreadyPlayed = st.publicPlayedCards.some((c) => c.id === QUEEN_OF_SPADES_ID);
      if (!queenAlreadyPlayed && playedCard.id !== QUEEN_OF_SPADES_ID) {
        this.pushDirectorBeat({
          kind: 'hearts_queen_danger',
          phase: 'pre_reveal',
          actorId: actor.id,
          actorCompass,
          mascotId: actor.mascotId,
          intensity: 'normal',
          label: `${shortPartnerName(actor.name)} void ${getSuitSymbol(leadSuitBefore)}`,
        });
      }
    }

    // 2. Completed trick telemetry, ghost slip, history beat & Live Moon Watch
    if (hold) {
      const leaderId = hold.plays[0]?.playerId ?? hold.winnerId;
      this.lastCompletedHeartsTrick = {
        trickNumber: hold.trickNumber,
        leaderId,
        winnerId: hold.winnerId,
        winnerName: hold.winnerName,
        winnerCompass: hold.winnerCompass,
        hasQueenOfSpades: hold.hasQueenOfSpades,
        hasJackOfDiamonds: hold.hasJackOfDiamonds,
        pointsInTrick: hold.pointsInTrick,
        cards: hold.plays.map((p) => ({
          seatId: p.playerId,
          playerName: p.playerName,
          compass: p.compass,
          card: { ...p.card },
          isWinner: p.isWinningCard,
        })),
      };

      this.emitFeltGhostSlip({
        kind: 'hearts_trick_win',
        actorId: hold.winnerId,
        actorName: hold.winnerName,
        fromSeat: hold.plays[0]?.compass ?? 'discard',
        toSeat: hold.winnerCompass,
        visibleCards: hold.plays.map((p) => p.card),
        faceDownCount: 0,
      });

      if (hold.hasQueenOfSpades) {
        const queenPlay = hold.plays.find((p) => p.card.id === QUEEN_OF_SPADES_ID);
        const dumperId = queenPlay?.playerId ?? hold.winnerId;
        const dumperName = queenPlay?.playerName ?? hold.winnerName;
        const dumpedOnOther = dumperId !== hold.winnerId;
        this.recordHandBroadcastBeat({
          turn: hold.trickNumber,
          actorId: dumperId,
          actorName: dumperName,
          victimId: dumpedOnOther ? hold.winnerId : undefined,
          victimName: dumpedOnOther ? hold.winnerName : undefined,
          kind: 'trick_win',
          cards: queenPlay ? [queenPlay.card] : hold.plays.map((p) => p.card),
          pointsDelta: hold.rawPenaltyPoints,
          summary: dumpedOnOther
            ? `${shortPartnerName(dumperName)} dropped Q♠ on ${shortPartnerName(hold.winnerName)}`
            : `${shortPartnerName(hold.winnerName)} took Q♠`,
        });
      } else if (hold.hasJackOfDiamonds && st.config.mode === 'jack_diamonds') {
        const jackPlay = hold.plays.find((p) => p.card.id === JACK_OF_DIAMONDS_ID);
        this.recordHandBroadcastBeat({
          turn: hold.trickNumber,
          actorId: hold.winnerId,
          actorName: hold.winnerName,
          kind: 'trick_win',
          cards: jackPlay ? [jackPlay.card] : hold.plays.map((p) => p.card),
          pointsDelta: -10,
          summary: `${shortPartnerName(hold.winnerName)} snagged J♦ (-10)`,
        });
      } else {
        const filteredCards =
          st.config.mode === 'jack_diamonds'
            ? hold.plays.map((p) => p.card)
            : hold.plays.map((p) => p.card).filter((c) => c.id !== JACK_OF_DIAMONDS_ID);
        this.recordHandBroadcastBeat({
          turn: hold.trickNumber,
          actorId: hold.winnerId,
          actorName: hold.winnerName,
          victimId: hold.rawPenaltyPoints > 0 ? hold.winnerId : undefined,
          victimName: hold.rawPenaltyPoints > 0 ? hold.winnerName : undefined,
          kind: 'trick_win',
          cards: filteredCards,
          pointsDelta: hold.rawPenaltyPoints,
          summary: `Trick ${hold.trickNumber}: ${shortPartnerName(hold.winnerName)}`,
        });
      }

      // Detect Moon Run Shattered: a watched shooter was sweeping cleanly, and ANOTHER seat just took penalty points!
      if (
        this.heartsActiveMoonWatcherId &&
        !st.moonShooterId &&
        hold.rawPenaltyPoints > 0 &&
        hold.winnerId !== this.heartsActiveMoonWatcherId
      ) {
        const formerShooterId = this.heartsActiveMoonWatcherId;
        this.heartsActiveMoonWatcherId = null;
        this.emitCamaraderieBeat('hearts_moon_broken', {
          winnerId: hold.winnerId,
          victimId: formerShooterId,
          durationMs: 1550,
        });
        this.setActiveRivalryArc(
          {
            kind: 'hearts_moon_broken',
            actorId: hold.winnerId,
            targetId: formerShooterId,
            count: hold.rawPenaltyPoints,
            label: 'MOON RUN SHATTERED!',
          },
          3200,
        );
        if (!this.emittedClimaxBanterThisStep && !this.isRoundOrMatchOver()) {
          const formerShooter = st.players.find((p) => p.id === formerShooterId);
          const stopper = st.players.find((p) => p.id === hold.winnerId);
          if (formerShooter && !formerShooter.isHuman && formerShooter.mascotId) {
            this.triggerPartnerReaction(formerShooter.id, 'caught_groan', 2200);
            this.emitTableBanter(
              {
                trigger: 'losing_grumble',
                speakerId: formerShooter.id,
                speakerMascot: formerShooter.mascotId,
                targetPlayerId: stopper && !stopper.isHuman ? stopper.id : undefined,
                targetMascot: stopper?.mascotId,
                targetName: stopper?.name,
                priorityOverride: 'P1',
              },
              true,
              'caught_groan',
            );
          } else if (stopper && !stopper.isHuman && stopper.mascotId) {
            this.triggerPartnerReaction(stopper.id, 'celebrate_nod', 2200);
            this.emitTableBanter(
              {
                trigger: 'winning_gloating',
                speakerId: stopper.id,
                speakerMascot: stopper.mascotId,
                targetName: this.playerName,
                priorityOverride: 'P1',
              },
              true,
              'celebrate_nod',
            );
          }
        }
      }

      // Live Moon Watch (Bug 1C): dedupe strictly by milestone!
      // Emit once when first hitting raw >= 8, and at most one escalation when hitting raw >= 18
      // AND actually winning new penalty points on this trick — NEVER repeating on 0-point tricks!
      const moonMilestone = this.resolveHeartsMoonWatchMilestone(
        completingTrickNum,
        hold.rawPenaltyPoints,
        hold.winnerId,
      );
      if (moonMilestone) {
        const { shooter, shooterIdx, shooterRaw, milestoneKey } = moonMilestone;
        const blockedBySameTrickQueen =
          hold.hasQueenOfSpades && this.emittedClimaxBanterThisStep;
        if (!blockedBySameTrickQueen) {
          this.heartsActiveMoonWatcherId = shooter.id;
          this.heartsMoonWatchEmitted.add(milestoneKey);
          if (shooterRaw >= 18) {
            this.heartsMoonWatchEmitted.add(`${shooter.id}:m18`);
          }
          this.pushDirectorBeat({
            kind: 'hearts_moon_watch',
            phase: 'pre_reveal',
            actorId: shooter.id,
            actorCompass: resolveSeatCompass(shooterIdx, 4),
            mascotId: shooter.mascotId,
            pointsDelta: shooterRaw,
            intensity: 'dramatic',
            label: `${shortPartnerName(shooter.name)} ${shooterRaw}/26`,
            bystanderReactions: this.buildDramaticBystanderReactions([shooter.id], 'moon_threat'),
          });
          const seatedRivals = this.getSeatedRivalSummaries();
          const speaker =
            seatedRivals.find((r) => r.playerId !== shooter.id) ?? seatedRivals[0];
          const coBystander = seatedRivals.find(
            (r) => r.playerId !== shooter.id && r.playerId !== speaker?.playerId,
          );
          if (speaker) {
            this.emitTableBanter(
              {
                trigger: 'hearts_moon_watch',
                speakerId: speaker.playerId,
                speakerMascot: speaker.mascotId,
                targetPlayerId: shooter.isHuman ? 'human' : coBystander?.playerId,
                targetMascot: shooter.isHuman ? undefined : coBystander?.mascotId,
                targetName: shooter.isHuman ? this.playerName : coBystander?.name ?? shooter.name,
                pointsDelta: shooterRaw,
              },
              true,
              'surprised_jolt',
            );
          }
        }
      }
    }

    if (st.moonShooterId) {
      const shooter = st.players.find((p) => p.id === st.moonShooterId);
      if (shooter && !this.handBroadcastHistory.some((b) => b.kind === 'shoot_moon')) {
        this.recordHandBroadcastBeat({
          turn: completingTrickNum,
          actorId: shooter.id,
          actorName: shooter.name,
          kind: 'shoot_moon',
          cards: shooter.capturedCards.filter((c) => getRawHeartPenaltyPoints(c) > 0).slice(0, 4),
          pointsDelta: 26,
          summary: `${shortPartnerName(shooter.name)} shot the Moon!`,
        });
      }
    }
  }

  private resolveHeartsMoonWatchMilestone(
    completingTrickNum: number,
    holdRawPenaltyPoints?: number,
    holdWinnerId?: string,
  ): {
    shooter: HeartsState['players'][number];
    shooterIdx: number;
    shooterRaw: number;
    milestoneKey: string;
  } | null {
    const st = this.heartsState;
    if (!st || completingTrickNum < 5 || this.isRoundOrMatchOver() || st.moonShooterId) {
      return null;
    }
    const nonZero = st.players
      .map((player, idx) => ({
        player,
        idx,
        raw: player.capturedCards.reduce((s, c) => s + getRawHeartPenaltyPoints(c), 0),
      }))
      .filter((x) => x.raw > 0);
    if (nonZero.length !== 1 || nonZero[0].raw < 8) {
      return null;
    }
    const { player: shooter, idx: shooterIdx, raw: shooterRaw } = nonZero[0];
    const baseKey = `${shooter.id}:m8`;
    const highKey = `${shooter.id}:m18`;
    if (!this.heartsMoonWatchEmitted.has(baseKey)) {
      return { shooter, shooterIdx, shooterRaw, milestoneKey: baseKey };
    }
    const wonNewPenaltyOnThisTrick =
      holdRawPenaltyPoints === undefined ||
      (holdRawPenaltyPoints > 0 && (!holdWinnerId || holdWinnerId === shooter.id));
    if (
      shooterRaw >= 18 &&
      !this.heartsMoonWatchEmitted.has(highKey) &&
      wonNewPenaltyOnThisTrick
    ) {
      return { shooter, shooterIdx, shooterRaw, milestoneKey: highKey };
    }
    return null;
  }

  private willTrickTriggerHeartsMoonWatch(
    completingTrickNum: number,
    hold?: CompletedTrickHold,
  ): boolean {
    return (
      this.resolveHeartsMoonWatchMilestone(
        completingTrickNum,
        hold?.rawPenaltyPoints,
        hold?.winnerId,
      ) !== null
    );
  }

  private buildHeartsTrickAttributionCtx(hold?: CompletedTrickHold): {
    trickLeadPlayerId?: string;
    trickLeadName?: string;
    trickLeadSuit?: Suit;
    trickPenaltyPoints?: number;
    pointsDelta?: number;
  } {
    if (!this.heartsState) return {};
    const leadPlay = hold ? hold.plays[0] : this.heartsState.currentTrick[0];
    const trickLeadPlayerId = leadPlay?.playerId;
    const trickLeadPlayer = trickLeadPlayerId
      ? this.heartsState.players.find((p) => p.id === trickLeadPlayerId)
      : undefined;
    const rawPts = hold
      ? hold.rawPenaltyPoints
      : this.heartsState.currentTrick.reduce(
          (sum, tp) => sum + getRawHeartPenaltyPoints(tp.card),
          0,
        );
    return {
      trickLeadPlayerId,
      trickLeadName: trickLeadPlayer?.name,
      trickLeadSuit: leadPlay?.card.suit,
      ...(rawPts > 0 ? { trickPenaltyPoints: rawPts, pointsDelta: rawPts } : {}),
    };
  }

  private emitHeartsHeavyDumpBanterIfWarranted(
    hold: CompletedTrickHold,
    completingTrickNum: number,
  ): void {
    if (
      !this.heartsState ||
      hold.hasQueenOfSpades ||
      (hold.hasJackOfDiamonds && this.heartsState.config.mode === 'jack_diamonds') ||
      this.heartsState.moonShooterId ||
      this.isRoundOrMatchOver() ||
      this.willTrickTriggerHeartsMoonWatch(completingTrickNum, hold)
    ) {
      return;
    }
    const winnerPlayer = this.heartsState.players[hold.winnerSeatIndex];
    if (!winnerPlayer) return;
    const winnerHandRawPts = winnerPlayer.capturedCards.reduce(
      (sum, c) => sum + getRawHeartPenaltyPoints(c),
      0,
    );
    const isHeavyTrick =
      hold.rawPenaltyPoints >= 2 || (hold.rawPenaltyPoints >= 1 && winnerHandRawPts >= 5);
    if (!isHeavyTrick) return;

    const attr = this.buildHeartsTrickAttributionCtx(hold);
    const heartSloughPlay = hold.plays.find(
      (p) => p.card.suit === 'hearts' && p.playerId !== winnerPlayer.id,
    );
    const slougherPlayer = heartSloughPlay
      ? this.heartsState.players.find((p) => p.id === heartSloughPlay.playerId)
      : undefined;

    if (!winnerPlayer.isHuman && winnerPlayer.mascotId) {
      if (slougherPlayer && !slougherPlayer.isHuman && slougherPlayer.mascotId) {
        this.emitTableBanter(
          {
            trigger: 'hearts_heavy_dump',
            speakerId: slougherPlayer.id,
            speakerMascot: slougherPlayer.mascotId,
            targetPlayerId: winnerPlayer.id,
            targetMascot: winnerPlayer.mascotId,
            targetName: winnerPlayer.name,
            maxLengthMode: 'air_pocket',
            priorityOverride: 'P1',
            ...attr,
          },
          true,
          'confident_lean',
        );
      } else {
        this.emitTableBanter(
          {
            trigger: 'hearts_heavy_dump',
            speakerId: winnerPlayer.id,
            speakerMascot: winnerPlayer.mascotId,
            targetName: slougherPlayer?.isHuman ? this.playerName : undefined,
            priorityOverride: 'P1',
            ...attr,
          },
          true,
          'caught_groan',
        );
      }
      return;
    }

    if (winnerPlayer.isHuman && slougherPlayer && !slougherPlayer.isHuman && slougherPlayer.mascotId) {
      this.emitTableBanter(
        {
          trigger: 'hearts_heavy_dump',
          speakerId: slougherPlayer.id,
          speakerMascot: slougherPlayer.mascotId,
          targetName: this.playerName,
          priorityOverride: 'P1',
          ...attr,
        },
        true,
        'confident_lean',
      );
    }
  }

  private rebuildPublicHeartsVoidSuitsFromHistory(): void {
    this.publicHeartsVoidSuits = {};
    if (!this.heartsState) return;
    // 1. Seed from the engine's strictly-honest knownVoidSuits (updated only on off-suit plays & snapshotted in undo)
    for (const [seatId, suitMap] of Object.entries(this.heartsState.knownVoidSuits ?? {})) {
      const suits = (['spades', 'hearts', 'diamonds', 'clubs'] as readonly Suit[]).filter((s) =>
        Boolean(suitMap?.[s]),
      );
      if (suits.length > 0) {
        this.publicHeartsVoidSuits[seatId] = suits;
      }
    }
    // 2. Also replay observed history events in case any hand history entries recorded off-suit plays
    let leadSuit: Suit | undefined;
    let trickCards = 0;
    for (const ev of this.heartsState.history) {
      if (ev.kind === 'trick_win' || ev.kind === 'pass_cards' || ev.kind === 'deal') {
        leadSuit = undefined;
        trickCards = 0;
        continue;
      }
      if (ev.kind === 'play_card' && ev.card) {
        if (trickCards === 0) {
          leadSuit = ev.card.suit;
        } else if (leadSuit && ev.card.suit !== leadSuit) {
          const list = this.publicHeartsVoidSuits[ev.actorId] ?? [];
          if (!list.includes(leadSuit)) {
            this.publicHeartsVoidSuits[ev.actorId] = [...list, leadSuit];
          }
        }
        trickCards += 1;
        if (trickCards >= 4) {
          leadSuit = undefined;
          trickCards = 0;
        }
      }
    }
  }

  private buildGoFishTableSnapshotFromFrame(
    st: GameState,
    frame?: ReplayFrame,
  ): PostHandTurnTableSnapshot {
    const human = st.players[0];
    const rivalHands: Record<string, Card[]> = {};
    const meldsBySeat: Record<string, Card[][]> = {};
    for (const p of st.players) {
      meldsBySeat[p.id] = [];
      if (!p.isHuman) {
        const seatCards = frame?.handsByPlayer[p.id] ?? p.hand;
        rivalHands[p.id] = sortSnapshotCardsByRank(seatCards);
      }
    }
    const meldsSource = frame?.melds ?? st.melds;
    for (const m of meldsSource) {
      (meldsBySeat[m.ownerId] ??= []).push(m.cards.map((c) => ({ ...c })));
    }
    const humanCards = frame?.handsByPlayer[human.id] ?? human.hand;
    return {
      humanHand: sortSnapshotCardsByRank(humanCards),
      rivalHands,
      discardTop: null,
      meldsBySeat,
    };
  }

  private recordGoFishStepTelemetry(
    newEvents: readonly HandHistoryEvent[],
    postSt: GameState,
  ): void {
    const frameBySeq = new Map<number, ReplayFrame>();
    for (const fr of postSt.replayFrames) {
      frameBySeq.set(fr.seq, fr);
    }
    for (const ev of newEvents) {
      if (ev.kind === 'deal') continue;
      const victim = ev.targetId ? postSt.players.find((p) => p.id === ev.targetId) : undefined;
      const frame = frameBySeq.get(ev.seq);
      this.recordHandBroadcastBeat({
        turn: ev.turnNumber,
        actorId: ev.actorId,
        actorName: ev.actorName,
        victimId: victim?.id,
        victimName: victim?.name,
        kind: ev.kind,
        cards: ev.cardsMoved ? ev.cardsMoved.map((c) => ({ ...c })) : undefined,
        pointsDelta: ev.pointsDelta,
        summary: ev.message,
        tableSnapshot: this.buildGoFishTableSnapshotFromFrame(postSt, frame),
      });
    }
    // Guarantee the final recorded beat captures exact post-book-claim hands & all laid Books at hand_over/match_over
    if (
      (postSt.phase === 'hand_over' || postSt.phase === 'match_over') &&
      this.handBroadcastHistory.length > 0
    ) {
      const finalSnap = this.buildGoFishTableSnapshotFromFrame(postSt);
      this.handBroadcastHistory[this.handBroadcastHistory.length - 1].tableSnapshot = finalSnap;
    }
    if (postSt.activeTell?.isBluff) {
      const tell = postSt.activeTell;
      const p = postSt.players.find((pl) => pl.id === tell.playerId);
      if (p?.mascotId) {
        const bluffTurn = Math.max(1, tell.turnNumber);
        this.recordBluffEvent(
          {
            actorId: p.id,
            mascotId: p.mascotId,
            actorName: p.name,
            turn: bluffTurn,
            tellKind: tell.kind,
            wasBluff: true,
          },
          `gf:${postSt.handNumber}:${bluffTurn}:${p.id}:${tell.kind}`,
        );
      }
    }
  }

  private maybeEmitCrossGameStakesBeats(): void {
    if (this.isRoundOrMatchOver()) return;

    const seats = this.getSeats();
    let soleLeaderId: string | null = null;
    let isMatchPointNow = false;
    let threatSeatId: string | undefined;

    if (this.goFishSession) {
      const st = this.goFishSession.getState();
      const isClub = st.config.rulePreset === 'club';
      const scored = st.players.map((p) => ({ id: p.id, val: isClub ? p.score : p.meldsCount }));
      const maxVal = Math.max(...scored.map((x) => x.val));
      const leaders = scored.filter((x) => x.val === maxVal);
      if (maxVal > 0 && leaders.length === 1) soleLeaderId = leaders[0].id;
      if (isClub) {
        const target =
          st.config.targetMode === 'quick' ? 150 : st.config.targetMode === 'grand' ? 500 : 300;
        if (maxVal >= target - 20) {
          isMatchPointNow = true;
          threatSeatId = leaders[0]?.id;
        }
      } else {
        const goal =
          st.config.targetMode === 'quick' ? 7 : st.config.targetMode === 'grand' ? 25 : 15;
        if (maxVal >= goal - 1 || st.melds.length >= 11) {
          isMatchPointNow = true;
          threatSeatId = leaders[0]?.id;
        }
      }
    } else if (this.warState) {
      const st = this.warState;
      const hTotal = getTotalWarCards(st.players[0]);
      const cTotal = getTotalWarCards(st.players[1]);
      if (hTotal !== cTotal) {
        soleLeaderId = hTotal > cTotal ? 'human' : st.players[1].id;
      }
      if (st.roundNumber >= st.maxRounds - 2 || Math.min(hTotal, cTotal) <= 4) {
        isMatchPointNow = true;
        threatSeatId = soleLeaderId ?? 'human';
      }
    } else if (this.crazyState) {
      const st = this.crazyState;
      const maxScore = Math.max(...st.players.map((p) => p.score));
      const leaders = st.players.filter((p) => p.score === maxScore);
      if (maxScore > 0 && leaders.length === 1) soleLeaderId = leaders[0].id;
      const target = getCrazyEightsTargetScore(st.config.targetMode);
      if (maxScore >= target - 15) {
        isMatchPointNow = true;
        threatSeatId = leaders[0]?.id;
      }
    } else if (this.oldMaidState) {
      const st = this.oldMaidState;
      const isClassic = st.config.mode === 'classic';
      const vals = st.players.map((p) => ({
        id: p.id,
        val: isClassic ? p.safeWins ?? 0 : p.score,
      }));
      const maxVal = Math.max(...vals.map((x) => x.val));
      const leaders = vals.filter((x) => x.val === maxVal);
      if (maxVal > 0 && leaders.length === 1) soleLeaderId = leaders[0].id;
      const activeSeats = st.players.filter((p) => !p.isSafe && p.hand.length > 0);
      const totalCards = st.players.reduce((s, p) => s + p.hand.length, 0);
      if (activeSeats.length === 2 && totalCards > 0 && totalCards <= 3) {
        isMatchPointNow = true;
        threatSeatId = activeSeats[0]?.id;
      }
    } else if (this.ginState) {
      const st = this.ginState;
      const [h, c] = st.players;
      if (h.score !== c.score) soleLeaderId = h.score > c.score ? h.id : c.id;
      const target = getGinTargetScore(st.config.targetMode);
      if (Math.max(h.score, c.score) >= target - 15) {
        isMatchPointNow = true;
        threatSeatId = soleLeaderId ?? h.id;
      }
    } else if (this.heartsState) {
      const st = this.heartsState;
      if (st.phase !== 'passing') {
        const maxTotal = Math.max(...st.players.map((p) => p.totalScore));
        const minTotal = Math.min(...st.players.map((p) => p.totalScore));
        const leaders = st.players.filter((p) => p.totalScore === minTotal);
        if (maxTotal > 0 && leaders.length === 1) soleLeaderId = leaders[0].id;
        const endLimit = getHeartsEndThreshold(st.config.targetMode);
        if (maxTotal >= endLimit - 15) {
          isMatchPointNow = true;
          threatSeatId = leaders[0]?.id;
        }
      }
    }

    if (soleLeaderId !== null) {
      if (this.lastObservedLeaderId === null) {
        this.lastObservedLeaderId = soleLeaderId;
      } else if (soleLeaderId !== this.lastObservedLeaderId) {
        this.lastObservedLeaderId = soleLeaderId;
        const leaderSeat = seats.find((s) => s.playerId === soleLeaderId);
        this.pushDirectorBeat({
          kind: 'lead_change',
          phase: 'post_reveal',
          actorId: soleLeaderId,
          actorCompass: leaderSeat?.seatCompass ?? 'south',
          mascotId: leaderSeat?.mascotId,
          intensity: 'normal',
          label: `${conjugateSubject(shortPartnerName(leaderSeat?.name ?? 'Leader'), 'take', 'takes')} the lead`,
        });
      }
    }

    if (isMatchPointNow && !this.matchPointTensionEmitted) {
      this.matchPointTensionEmitted = true;
      const seat = seats.find((s) => s.playerId === threatSeatId);
      this.pushDirectorBeat({
        kind: 'match_point_tension',
        phase: 'pre_reveal',
        actorId: threatSeatId,
        actorCompass: seat?.seatCompass ?? 'south',
        mascotId: seat?.mascotId,
        intensity: 'dramatic',
        label: 'Match Point',
      });
    }
  }

  private buildFallbackHistoryFromEngine(): PostHandHistoryBeatInput[] {
    if (this.warState) {
      return this.warState.history.map((ev) => {
        const winner = ev.winnerId
          ? this.warState!.players.find((p) => p.id === ev.winnerId)
          : undefined;
        return {
          seq: ev.seq,
          turn: ev.roundNumber,
          actorId: winner?.id ?? 'human',
          actorName: winner?.name ?? this.playerName,
          kind: ev.kind,
          cards: [ev.humanCard, ev.cpuCard],
          pointsDelta: ev.potSize,
          summary: ev.message,
        };
      });
    }
    if (this.heartsState) {
      const isJackMode = this.heartsState.config.mode === 'jack_diamonds';
      return this.heartsState.history
        .filter((ev) => ev.kind === 'trick_win' || ev.kind === 'shoot_moon')
        .map((ev) => ({
          seq: ev.seq,
          actorId: ev.actorId,
          actorName: ev.actorName,
          kind: ev.kind,
          cards:
            ev.card && (isJackMode || ev.card.id !== JACK_OF_DIAMONDS_ID)
              ? [ev.card]
              : undefined,
          pointsDelta: ev.points,
          summary: ev.message,
        }));
    }
    if (this.goFishSession) {
      const st = this.goFishSession.getState();
      const frameBySeq = new Map<number, ReplayFrame>();
      for (const fr of st.replayFrames) {
        frameBySeq.set(fr.seq, fr);
      }
      return st.history
        .filter((ev) => ev.kind !== 'deal')
        .map((ev) => ({
          seq: ev.seq,
          turn: ev.turnNumber,
          actorId: ev.actorId,
          actorName: ev.actorName,
          victimId: ev.targetId,
          kind: ev.kind,
          cards: ev.cardsMoved,
          pointsDelta: ev.pointsDelta,
          summary: ev.message,
          tableSnapshot: this.buildGoFishTableSnapshotFromFrame(st, frameBySeq.get(ev.seq)),
        }));
    }
    if (this.oldMaidState) {
      return this.oldMaidState.history
        .filter((ev) => ev.kind !== 'deal')
        .map((ev) => ({
          seq: ev.seq,
          actorId: ev.actorId,
          actorName: ev.actorName,
          victimId: ev.donorId,
          kind: ev.kind,
          cards: ev.card ? [ev.card] : undefined,
          summary: ev.message,
        }));
    }
    if (this.ginState) {
      return this.ginState.history
        .filter((ev) => ev.kind !== 'deal')
        .map((ev) => ({
          seq: ev.seq,
          actorId: ev.actorId,
          actorName: ev.actorName,
          kind: ev.kind,
          cards: ev.card ? [ev.card] : undefined,
          pointsDelta: ev.points,
          summary: ev.message,
        }));
    }
    if (this.crazyState) {
      return this.crazyState.history
        .filter((ev) => ev.kind !== 'deal')
        .map((ev) => ({
          seq: ev.seq,
          actorId: ev.actorId,
          actorName: ev.actorName,
          kind: ev.kind,
          cards: ev.card ? [ev.card] : undefined,
          pointsDelta: ev.count,
          summary: ev.message,
        }));
    }
    if (this.pokerState) {
      return this.pokerState.history
        .filter((ev) => ev.kind !== 'deal' && ev.kind !== 'ante')
        .map((ev) => ({
          seq: ev.seq,
          actorId: ev.actorId,
          actorName: ev.actorName,
          kind: ev.kind,
          cards: ev.cards ? ev.cards.map((c) => ({ ...c })) : undefined,
          pointsDelta: ev.amountChips,
          summary: ev.message,
        }));
    }
    if (this.blackjackState) {
      return this.blackjackState.history
        .filter((ev) => ev.kind !== 'shoe_shuffle')
        .map((ev) => ({
          seq: ev.seq,
          actorId: ev.actorId,
          actorName: ev.actorName,
          kind: ev.kind,
          cards: ev.card ? [{ ...ev.card }] : undefined,
          pointsDelta: ev.amountChips,
          summary: ev.message,
        }));
    }
    return [];
  }

  private invalidatePostHandSummaryAndSyncGinShowdown(): void {
    this.postHandBroadcastSummary = null;
    this.activeShowdownCallback = null;
    if (
      this.ginState &&
      (this.ginState.phase === 'hand_over' || this.ginState.phase === 'match_over') &&
      this.ginState.showdown &&
      this.ginState.showdown.outcome !== 'wall_draw' &&
      (!this.activeGinShowdownSequence || this.ginShowdownSourceRef !== this.ginState.showdown)
    ) {
      this.buildAndStoreGinShowdownSequence(this.ginState);
    }
  }

  private syncPostHandBroadcastSummaryIfOver(): void {
    if (!this.isRoundOrMatchOver()) {
      this.postHandBroadcastSummary = null;
      this.activeShowdownCallback = null;
      return;
    }

    const rawHistory =
      this.handBroadcastHistory.length > 0
        ? this.handBroadcastHistory
        : this.buildFallbackHistoryFromEngine();

    let handNumber = this.getCurrentHandNumber();
    let winnerId = 'human';
    let winnerName = this.playerName;
    let players: Array<{
      id: string;
      name: string;
      isHuman: boolean;
      mascotId?: MascotId;
      score?: number;
      handPoints?: number;
      hand: Card[];
    }> = [];

    if (this.goFishSession) {
      const st = this.goFishSession.getState();
      const s = this.getPostHandSummary({ forceCompleted: true });
      handNumber = st.handNumber;
      winnerId = s.winnerId;
      winnerName = s.winnerName;
      players = st.players.map((p) => ({
        id: p.id,
        name: p.name,
        isHuman: p.isHuman,
        mascotId: p.mascotId,
        score: p.score,
        hand: p.hand,
      }));
      if (
        (st.phase === 'hand_over' || st.phase === 'match_over') &&
        rawHistory.length > 0
      ) {
        rawHistory[rawHistory.length - 1] = {
          ...rawHistory[rawHistory.length - 1],
          tableSnapshot: this.buildGoFishTableSnapshotFromFrame(st),
        };
      }
    } else if (this.warState) {
      const st = this.warState;
      const hTotal = getTotalWarCards(st.players[0]);
      const cTotal = getTotalWarCards(st.players[1]);
      handNumber = 1;
      if (hTotal === cTotal) {
        winnerId = 'draw';
        winnerName = 'Draw';
      } else if (hTotal > cTotal) {
        winnerId = st.players[0].id;
        winnerName = st.players[0].name;
      } else {
        winnerId = st.players[1].id;
        winnerName = st.players[1].name;
      }
      players = st.players.map((p) => ({
        id: p.id,
        name: p.name,
        isHuman: p.isHuman,
        mascotId: p.mascotId,
        score: getTotalWarCards(p),
        hand: [...p.reserve, ...p.drawDeck, ...p.spoils],
      }));
    } else if (this.crazyState) {
      const st = this.crazyState;
      const handWinEv = [...st.history].reverse().find((e) => e.kind === 'hand_win');
      const s = this.getPostHandSummary({ forceCompleted: true });
      handNumber = st.handNumber;
      if (st.phase !== 'match_over' && handWinEv) {
        winnerId = handWinEv.actorId;
        winnerName = handWinEv.actorName;
      } else {
        winnerId = s.winnerId;
        winnerName = s.winnerName;
      }
      players = st.players.map((p) => ({
        id: p.id,
        name: p.name,
        isHuman: p.isHuman,
        mascotId: p.mascotId,
        score: p.score,
        hand: p.hand,
      }));
    } else if (this.oldMaidState) {
      const st = this.oldMaidState;
      const s = this.getPostHandSummary({ forceCompleted: true });
      handNumber = st.handNumber;
      // In Old Maid, every non-loser escaped the Queen cleanly (won this hand!):
      // align the hand X-Ray win-probability target strictly with Human survival (100%)
      // vs getting stuck with the lone Queen (0%) so rival losses never invert Human's curve 42% -> 0%!
      if (st.oldMaidLoserId && st.oldMaidLoserId !== 'human') {
        winnerId = 'human';
        winnerName = this.playerName;
      } else if (st.oldMaidLoserId === 'human') {
        const safeRival = st.players.find((p) => !p.isHuman && p.id !== st.oldMaidLoserId);
        winnerId = s.winnerId !== 'human' ? s.winnerId : (safeRival?.id ?? 'cpu-1');
        winnerName = s.winnerId !== 'human' ? s.winnerName : (safeRival?.name ?? 'Opponent');
      } else {
        winnerId = s.winnerId;
        winnerName = s.winnerName;
      }
      players = st.players.map((p) => ({
        id: p.id,
        name: p.name,
        isHuman: p.isHuman,
        mascotId: p.mascotId,
        score: p.score,
        hand: p.hand,
      }));
    } else if (this.ginState) {
      const st = this.ginState;
      handNumber = st.handNumber;
      if (st.showdown && !this.activeGinShowdownSequence && st.showdown.outcome !== 'wall_draw') {
        this.buildAndStoreGinShowdownSequence(st);
      }
      if (st.showdown?.outcome === 'wall_draw') {
        winnerId = 'draw';
        winnerName = 'Draw';
      } else if (st.showdown?.winnerId) {
        winnerId = st.showdown.winnerId;
        winnerName =
          st.players.find((p) => p.id === st.showdown!.winnerId)?.name ?? this.playerName;
      } else {
        const s = this.getPostHandSummary({ forceCompleted: true });
        winnerId = s.winnerId;
        winnerName = s.winnerName;
      }
      players = st.players.map((p) => ({
        id: p.id,
        name: p.name,
        isHuman: p.isHuman,
        mascotId: p.mascotId,
        score: p.score,
        hand: p.hand,
      }));
    } else if (this.heartsState) {
      const st = this.heartsState;
      handNumber = st.handNumber;
      if (st.moonShooterId) {
        const shooter = st.players.find((p) => p.id === st.moonShooterId)!;
        winnerId = shooter.id;
        winnerName = shooter.name;
      } else {
        const byHand = [...st.players].sort((a, b) =>
          st.phase === 'match_over' ? a.totalScore - b.totalScore : a.handPoints - b.handPoints,
        );
        winnerId = byHand[0].id;
        winnerName = byHand[0].name;
      }
      players = st.players.map((p) => ({
        id: p.id,
        name: p.name,
        isHuman: p.isHuman,
        mascotId: p.mascotId,
        score: p.totalScore,
        handPoints: p.handPoints,
        hand: p.hand,
      }));
    } else if (this.pokerState) {
      const st = this.pokerState;
      handNumber = st.handNumber;
      const xray = st.postHandXRay;
      const winners = xray?.winnerSeatIds ?? [];
      if (winners.length === 1) {
        winnerId = winners[0];
        winnerName = st.seats.find((s) => s.id === winnerId)?.name ?? this.playerName;
      } else if (winners.length > 1) {
        winnerId = winners.includes('human') ? 'draw' : winners[0];
        winnerName = winners.includes('human')
          ? 'Split Pot'
          : st.seats.find((s) => s.id === winners[0])?.name ?? 'Split Pot';
      }
      players = st.seats.map((s) => ({
        id: s.id,
        name: s.name,
        isHuman: s.isHuman,
        mascotId: s.mascotId,
        score: s.stack,
        hand: s.revealedAtShowdown || s.isHuman ? s.holeCards : [],
      }));
    } else if (this.blackjackState) {
      const st = this.blackjackState;
      handNumber = st.handNumber;
      const net =
        st.humanHands.reduce((acc, h) => acc + (h.netPayoutChips ?? 0), 0) +
        st.humanInsuranceNetPayoutChips;
      if (net > 0) {
        winnerId = 'human';
        winnerName = st.humanName;
      } else if (net < 0) {
        winnerId = 'dealer';
        winnerName = 'House Dealer';
      } else {
        winnerId = 'draw';
        winnerName = 'Push';
      }
      players = [
        {
          id: 'human',
          name: st.humanName,
          isHuman: true,
          score: st.humanBankrollChips,
          hand: st.humanHands.flatMap((h) => h.cards),
        },
        ...st.tablemates.map((tm) => ({
          id: tm.seatId,
          name: tm.name,
          isHuman: false,
          mascotId: tm.mascotId,
          score: tm.bankrollChips,
          hand: tm.hands.flatMap((h) => h.cards),
        })),
      ];
    }

    const startPct = Math.round((100 / Math.max(2, players.length)) * 10) / 10;
    const finalTargetPct = winnerId === 'human' ? 100 : winnerId === 'draw' ? 50 : 0;
    const heartsJackMode = this.heartsState?.config.mode === 'jack_diamonds';
    const useDirectGinDeadwoodEquity =
      this.config.gameId === 'gin_rummy' && rawHistory.some((b) => Boolean(b.tableSnapshot));
    const calibratedHistory = useDirectGinDeadwoodEquity
      ? rawHistory.map((b) => ({
          ...b,
          cards: b.cards ? b.cards.map((c) => ({ ...c })) : undefined,
          tableSnapshot: b.tableSnapshot ? cloneTurnTableSnapshot(b.tableSnapshot) : undefined,
        }))
      : calibrateBroadcastHistoryCurve(
          this.config.gameId,
          rawHistory,
          startPct,
          finalTargetPct,
          'human',
          heartsJackMode,
        );

    this.postHandBroadcastSummary = buildPostHandBroadcastSummary({
      gameId: this.config.gameId,
      handNumber,
      humanId: 'human',
      winnerId,
      winnerName,
      players,
      history: calibratedHistory,
      bluffEvents: this.handBluffLog,
      ginShowdown: this.activeGinShowdownSequence,
      warSpoilsReveals: this.handWarSpoilsReveals,
      initialTableSnapshot: this.initialHandTableSnapshot
        ? cloneTurnTableSnapshot(this.initialHandTableSnapshot)
        : undefined,
      ginKnockLimit: this.ginState?.knockLimit,
      ...(this.activeShowdownCallback ? { showdownCallback: this.activeShowdownCallback } : {}),
    });
  }

  private resolveHandShowdownCallback(
    speaker: { playerId: string; mascotId: MascotId; name: string },
    speakerWon: boolean,
  ): PostHandShowdownCallback | null {
    let kind: ShowdownCallbackKind | null = null;
    let trickNumber: number | undefined;
    let cardCode: string | undefined;
    let rankPlural: string | undefined;
    let deadwood: number | undefined;
    let warDepth: number | undefined;
    let streakCount: number | undefined;

    if (this.heartsState) {
      if (this.heartsState.moonShooterId) {
        kind = 'hearts_moon_drama';
      } else {
        const qBeat = this.handBroadcastHistory.find(
          (b) =>
            b.kind === 'hearts_queen_drop' ||
            Boolean(b.cards?.some((c) => c.id === QUEEN_OF_SPADES_ID)),
        );
        if (qBeat) {
          kind = 'hearts_queen_trap';
          trickNumber = Math.max(1, Math.min(13, qBeat.turn || 1));
        }
      }
    } else if (this.warState) {
      const topSpoils = [...this.handWarSpoilsReveals].reverse().find(
        (r) => r.stolenFromLoserRoyals.length > 0 || r.capturedRoyals.length > 0,
      );
      if (topSpoils) {
        const featuredRoyal = topSpoils.stolenFromLoserRoyals[0] ?? topSpoils.capturedRoyals[0];
        if (featuredRoyal) {
          kind = 'war_royal_spoils';
          cardCode = `${getRankShortLabel(featuredRoyal.rank)}${getSuitSymbol(featuredRoyal.suit)}`;
          warDepth = Math.max(1, topSpoils.warDepth);
        }
      }
    } else if (this.ginState?.showdown) {
      const sd = this.ginState.showdown;
      if (sd.outcome === 'undercut') {
        kind = 'gin_undercut';
        deadwood = sd.knockerDeadwoodPts;
      } else if (sd.outcome === 'gin' || sd.outcome === 'big_gin') {
        kind = 'gin_clean_sweep';
        deadwood = 0;
      }
    } else if (this.oldMaidState) {
      if (this.handBluffLog.length > 0) {
        kind = 'old_maid_bluff_trap';
      } else if (this.handOldMaidFinalStandOffWon || this.handOldMaidTellRead) {
        kind = 'old_maid_razor_dodge';
      }
    } else if (this.goFishSession) {
      const hist = this.goFishSession.getState().history;
      const hookEv = [...hist]
        .reverse()
        .find((ev) => ev.kind === 'hook_win' || ev.kind === 'hook_loss');
      if (hookEv && hookEv.rank !== undefined) {
        kind = 'go_fish_hook_swing';
        rankPlural = getRankPluralLabel(hookEv.rank);
      } else {
        const capEv = [...hist].reverse().find((ev) => ev.kind === 'cap_fourth');
        if (capEv && capEv.rank !== undefined) {
          kind = 'go_fish_cap_steal';
          rankPlural = getRankPluralLabel(capEv.rank);
        }
      }
    } else if (this.crazyState) {
      const hist = this.crazyState.history;
      const hasStack =
        this.handCrazyDrawDeflected ||
        hist.some((ev) => ev.kind === 'draw_card' && (ev.count ?? 0) >= 4);
      if (hasStack) {
        kind = 'crazy_eights_draw2_stack';
      } else {
        const lateWild = hist
          .slice(-6)
          .some((ev) => (ev.kind === 'play_card' && ev.card?.rank === 8) || ev.kind === 'wild_suit');
        if (lateWild) {
          kind = 'crazy_eights_wild_trap';
        }
      }
    } else if (this.pokerState) {
      const pk = this.pokerState;
      const hadBluffOrCatch =
        this.handPokerHeroCall ||
        this.handPokerBluffWon ||
        Boolean(pk.postHandXRay?.bluffConfessions?.length);
      const hadAllIn =
        Boolean(pk.allInRunout) ||
        pk.seats.some((s) => s.allIn) ||
        pk.history.some((ev) => ev.kind === 'all_in');
      const hadShowdown = pk.communityCards.length === 5 && pk.seats.filter((s) => !s.folded).length >= 2;
      if (hadBluffOrCatch) {
        kind = 'poker_bluff_catch';
      } else if (hadAllIn) {
        kind = 'poker_all_in_sweat';
      } else if (hadShowdown) {
        kind = 'poker_cooler_clash';
      }
    } else if (this.blackjackState) {
      const bj = this.blackjackState;
      const anyNatural =
        this.handBlackjackNatural21 ||
        bj.humanHands.some((h) => h.isNaturalBlackjack) ||
        bj.tablemates.some((tm) => tm.hands.some((h) => h.isNaturalBlackjack));
      const dealerBust = bj.dealerCards.length >= 2 && evaluateBlackjackHand(bj.dealerCards).isBust;
      const anyDoubleOrSplit =
        this.handBlackjackDoubleWin ||
        this.handBlackjackSplitSweep ||
        bj.humanHands.some((h) => h.doubleDownCardId !== undefined || h.isFromSplit) ||
        bj.tablemates.some((tm) => tm.hands.some((h) => h.doubleDownCardId !== undefined || h.isFromSplit));
      if (anyNatural) {
        kind = 'blackjack_natural_21';
      } else if (dealerBust) {
        kind = 'blackjack_dealer_bust';
      } else if (anyDoubleOrSplit) {
        kind = 'blackjack_double_sweep';
      }
    }

    if (!kind && this.sessionHandStreak.count >= 2) {
      kind = 'session_streak_payback';
      streakCount = this.sessionHandStreak.count;
    }
    if (!kind) return null;

    // Cooperative Blackjack rail polarity: when the human beats the House (speakerWon === false in adversarial arg),
    // tablemates celebrate WITH the player (`effectiveSpeakerWon = true`) rather than sounding salty!
    const effectiveSpeakerWon = this.blackjackState ? !speakerWon : speakerWon;

    this.banterSeedCounter = (this.banterSeedCounter * 1664525 + 1013904223) >>> 0;
    const text = buildShowdownTurningPointCallback(
      {
        mascotId: speaker.mascotId,
        kind,
        speakerWon: effectiveSpeakerWon,
        trickNumber,
        cardCode,
        rankPlural,
        deadwood,
        warDepth,
        streakCount,
        useRollingMemory: true,
      },
      this.banterSeedCounter,
    );
    return {
      speakerId: speaker.playerId,
      speakerName: speaker.name,
      speakerMascot: speaker.mascotId,
      kind,
      text,
    };
  }

  public updateThemePreferences(
    patch: Partial<Pick<ClubTableConfig, 'worldId' | 'deckId' | 'jumboIndex' | 'autoPond'>>,
  ): void {
    const safePatch: Partial<Pick<ClubTableConfig, 'worldId' | 'deckId' | 'jumboIndex' | 'autoPond'>> = {};
    if (patch.worldId !== undefined) safePatch.worldId = patch.worldId;
    if (patch.deckId !== undefined) safePatch.deckId = patch.deckId;
    if (patch.jumboIndex !== undefined) safePatch.jumboIndex = patch.jumboIndex;
    if (patch.autoPond !== undefined) safePatch.autoPond = patch.autoPond;
    Object.assign(this.config, safePatch);
    if (this.goFishSession) {
      this.goFishSession.updateLivePreferences(safePatch);
    }
  }

  public updatePlayerName(nextName: string): void {
    const clean = nextName.trim().slice(0, 14) || 'You';
    this.playerName = clean;
    if (this.goFishSession) {
      const human = this.goFishSession.getState().players[0];
      if (human?.isHuman) human.name = clean;
    }
    if (this.warState) this.warState.players[0].name = clean;
    if (this.crazyState) this.crazyState.players[0].name = clean;
    if (this.oldMaidState) this.oldMaidState.players[0].name = clean;
    if (this.ginState) this.ginState.players[0].name = clean;
    if (this.heartsState) this.heartsState.players[0].name = clean;
    if (this.pokerState && this.pokerState.seats[0]?.isHuman) {
      this.pokerState.seats[0].name = clean;
    }
    if (this.blackjackState) {
      this.blackjackState.humanName = clean;
    }
  }

  public setBanterFrequency(freq: BanterFrequency): void {
    this.banterFrequency = freq;
    if (freq === 'quiet') {
      this.activeBanterSlips.clear();
    }
  }

  public setHighlightLegalMoves(enabled: boolean): void {
    this.highlightLegalMovesEnabled = Boolean(enabled);
  }

  private getSeatedRivalSummaries(): Array<{ playerId: string; mascotId: MascotId; name: string }> {
    const seats = this.getSeats();
    return seats
      .filter((s) => !s.isHuman && Boolean(s.mascotId))
      .map((s) => ({
        playerId: s.playerId,
        mascotId: s.mascotId!,
        name: s.name,
      }));
  }

  /**
   * Fires an immediate physical 3D character reaction (head shake, double-nod celebration, recoil slump, jolt, or clutch)
   * completely independent of whether a spoken dialogue line is emitted on this beat.
   */
  public triggerPartnerReaction(
    playerId: string | undefined,
    posture: PartnerDecisionPosture,
    durationMs = 1950,
  ): void {
    if (!playerId || playerId === 'human') return;
    this.reactionSeqCounter += 1;
    this.activeReactionPostures.set(playerId, posture);
    this.activeReactionSeqs.set(playerId, this.reactionSeqCounter);
    this.activeReactionExpiresAtMs.set(playerId, Date.now() + Math.max(700, durationMs));
  }

  public getNextEphemeralExpiryDelayMs(): number {
    const now = Date.now();
    const candidates: number[] = [];
    if (this.activeBanterSlips.size > 0 && this.lastBanterExpiresAtMs > now) {
      candidates.push(this.lastBanterExpiresAtMs - now + 90);
    }
    if (this.activeSpotlight && this.activeSpotlight.expiresAtMs > now) {
      candidates.push(this.activeSpotlight.expiresAtMs - now + 90);
    }
    if (this.activeFeltGhostSlip?.expiresAtMs && this.activeFeltGhostSlip.expiresAtMs > now) {
      candidates.push(this.activeFeltGhostSlip.expiresAtMs - now + 90);
    }
    for (const exp of this.activeReactionExpiresAtMs.values()) {
      if (exp > now) candidates.push(exp - now + 90);
    }
    if (candidates.length === 0) return 2600;
    return Math.max(450, Math.min(...candidates));
  }

  private computeCurrentMatchProgress(): number | undefined {
    if (this.warState) {
      const st = this.warState;
      const latestRound = st.history[st.history.length - 1]?.roundNumber ?? st.roundNumber;
      const effRound = Math.max(st.roundNumber, latestRound);
      if (st.maxRounds > 0) {
        return Math.min(1, Math.max(0, effRound / st.maxRounds));
      }
      return undefined;
    }
    if (this.goFishSession) {
      const st = this.goFishSession.getState();
      return Math.min(1, Math.max(0, st.melds.length / 13));
    }
    if (this.heartsState) {
      const st = this.heartsState;
      return Math.min(1, Math.max(0, (st.trickNumber - 1) / 13));
    }
    if (this.ginState) {
      const st = this.ginState;
      return Math.min(1, Math.max(0, (31 - st.stock.length) / 29));
    }
    if (this.oldMaidState) {
      const st = this.oldMaidState;
      return Math.min(1, Math.max(0, st.pairStacks.length / 25));
    }
    if (this.crazyState) {
      const st = this.crazyState;
      const minHand = Math.min(...st.players.map((p) => p.hand.length));
      return Math.min(1, Math.max(0, 1 - minHand / 7));
    }
    if (this.pokerState) {
      const st = this.pokerState;
      const map: Record<string, number> = {
        preflop: 0.2,
        flop: 0.45,
        turn: 0.7,
        river: 0.9,
        showdown: 1,
      };
      return map[st.street] ?? 0.25;
    }
    if (this.blackjackState) {
      const st = this.blackjackState;
      return Math.min(1, Math.max(0, (st.totalShoeCards - st.shoe.length) / Math.max(1, st.totalShoeCards)));
    }
    return undefined;
  }

  private emitTableBanter(
    ctx: Omit<BanterContext, 'gameId' | 'otherSeatedRivals'>,
    _isHighDrama = false,
    posture?: PartnerDecisionPosture,
  ): boolean {
    const now = Date.now();
    this.banterSeedCounter = (this.banterSeedCounter * 1664525 + 1013904223) >>> 0;
    const effectivePriority: BanterPriorityTier =
      ctx.priorityOverride ?? classifyBanterPriority(ctx.trigger);
    const protectedDwellMs = getProtectedDwellMs(effectivePriority);

    // Check active scheduler dwell protection BEFORE checking frequency gates!
    if (this.isBlockedByActiveBanter(effectivePriority, now)) {
      return false;
    }
    // Never gate P0 climaxes behind legacy shouldEmitForFrequency('quiet', ...) — BanterPriorityScheduler is the single authority!
    if (
      effectivePriority !== 'P0' &&
      !this.banterEngine.checkFrequencyGate(
        this.banterFrequency,
        effectivePriority === 'P1',
        this.banterSeedCounter,
      )
    ) {
      return false;
    }
    const sched = this.banterScheduler.tryAccept(
      {
        speakerId: ctx.speakerId,
        priority: effectivePriority,
        protectedDwellMs,
        isRoutineTurn: effectivePriority === 'P2' && ctx.trigger !== 'opening_deal',
        turnSeq: this.getCurrentBroadcastTurnSeq(),
      },
      now,
      this.banterFrequency,
    );
    if (!sched.accepted) {
      return false;
    }
    // Only commit lastSpokenStep & climax step flag AFTER BanterPriorityScheduler actually accepts!
    this.banterEngine.markSpokenStep(effectivePriority === 'P0');
    if (
      STEP_CLIMAX_BANTER_TRIGGERS.has(ctx.trigger) ||
      effectivePriority === 'P0' ||
      effectivePriority === 'P1'
    ) {
      this.emittedClimaxBanterThisStep = true;
    }
    const seatedRivals = this.getSeatedRivalSummaries();
    const allowMobileAirPocket =
      this.banterMaxLengthMode === 'mobile_active' &&
      ctx.maxLengthMode === 'air_pocket' &&
      seatedRivals.length >= 2;
    const effectiveMode: BanterMaxLengthMode = allowMobileAirPocket
      ? 'air_pocket'
      : this.resolveEffectiveBanterMode(ctx.maxLengthMode);
    const derivedMatchProgress = ctx.matchProgress ?? this.computeCurrentMatchProgress();
    const derivedTurnNumber =
      ctx.turnNumber ??
      (this.warState
        ? Math.max(
            this.warState.roundNumber,
            this.warState.history[this.warState.history.length - 1]?.roundNumber ?? 0,
          )
        : undefined);
    const baseBanterCtx = {
      ...ctx,
      gameId: this.config.gameId,
      otherSeatedRivals: seatedRivals,
      maxLengthMode: effectiveMode,
      priorityOverride: effectivePriority,
      ...(derivedMatchProgress !== undefined ? { matchProgress: derivedMatchProgress } : {}),
      ...(derivedTurnNumber !== undefined ? { turnNumber: derivedTurnNumber } : {}),
      isClassicMode:
        ctx.isClassicMode ??
        (this.oldMaidState
          ? this.oldMaidState.config.mode === 'classic'
          : this.goFishSession
            ? this.goFishSession.getState().config.rulePreset === 'classic'
            : undefined),
      ...(this.warState ? { warTieBurnCount: this.warState.config.warTieBurnCount } : {}),
      ...(this.ginState ? { ginKnockLimit: this.ginState.knockLimit } : {}),
    };
    let exchange = this.banterEngine.generateExchange(baseBanterCtx, this.banterSeedCounter);
    if (allowMobileAirPocket && !exchange.reply) {
      exchange = this.banterEngine.generateExchange(
        { ...baseBanterCtx, maxLengthMode: 'mobile_active' },
        this.banterSeedCounter,
      );
    }
    const headlineClampMode: BanterMaxLengthMode =
      this.banterMaxLengthMode === 'mobile_active' ? 'mobile_active' : effectiveMode;
    this.activeBanterSlips.clear();
    this.lastBanterExpiresAtMs =
      now + Math.max(exchange.protectedDwellMs + 1400, exchange.reply ? 5600 : 4400);
    this.activeBanterSlips.set(exchange.primary.playerId, {
      headline: this.sanitizeBanterHeadlineForMode(exchange.primary.headline, headlineClampMode),
      detail: exchange.primary.detail,
      tone: exchange.primary.tone,
      isHighDrama: effectivePriority !== 'P2',
    });
    this.queueBanterChime(exchange.primary.mascotId);
    // Bug 7G: Trigger facial reaction strictly AFTER scheduler accepts so rejected banter NEVER flips posture!
    this.triggerPartnerReaction(
      exchange.primary.playerId,
      posture ?? 'speaking',
      posture ? 2250 : 2400,
    );
    if (exchange.reply) {
      this.activeBanterSlips.set(exchange.reply.playerId, {
        headline: this.sanitizeBanterHeadlineForMode(exchange.reply.headline, headlineClampMode),
        detail: exchange.reply.detail,
        tone: exchange.reply.tone,
        isHighDrama: effectivePriority !== 'P2',
        staggerMs: exchange.reply.staggerMs ?? 850,
      });
      this.triggerPartnerReaction(exchange.reply.playerId, 'speaking', 2800);
    }
    return true;
  }

  public triggerSlowPlayNeedle(): boolean {
    if (this.banterFrequency === 'quiet' || this.isRoundOrMatchOver() || this.isCpuTurn()) {
      return false;
    }
    if (this.heartsState?.phase === 'passing') return false;
    const now = Date.now();
    if (this.isBlockedByActiveBanter('P2', now)) {
      return false;
    }
    const rivals = this.getSeatedRivalSummaries();
    if (rivals.length === 0) return false;
    this.banterSeedCounter = (this.banterSeedCounter + 31) >>> 0;
    const pick = rivals[this.banterSeedCounter % rivals.length];
    const protectedDwellMs = getProtectedDwellMs('P2');
    const sched = this.banterScheduler.tryAccept(
      {
        speakerId: pick.playerId,
        priority: 'P2',
        protectedDwellMs,
        isRoutineTurn: false,
      },
      now,
      this.banterFrequency,
    );
    if (!sched.accepted) {
      return false;
    }
    const effectiveMode = this.resolveEffectiveBanterMode();
    const line = this.banterEngine.generateSlowPlayNeedle(
      pick.playerId,
      pick.mascotId,
      this.banterSeedCounter,
      effectiveMode,
    );
    this.activeBanterSlips.clear();
    this.lastBanterExpiresAtMs = now + Math.max(protectedDwellMs + 1600, 4400);
    this.activeBanterSlips.set(pick.playerId, {
      headline: this.sanitizeBanterHeadlineForMode(line.headline, effectiveMode),
      detail: line.detail,
      tone: line.tone,
    });
    this.triggerPartnerReaction(pick.playerId, 'speaking', 2400);
    return true;
  }

  public setCpuDeliberationState(
    playerId: string | null,
    posture: PartnerDecisionPosture = 'scanning_cards',
    isHeavy = false,
    emitThinkingMutter = false,
    totalThinkMs?: number,
  ): void {
    if (!playerId) {
      this.activeDeliberation = null;
      return;
    }
    const now = Date.now();
    const isContinuingSameSeat = this.activeDeliberation?.playerId === playerId;
    const resolvedTotalMs =
      totalThinkMs !== undefined && Number.isFinite(totalThinkMs) && totalThinkMs > 0
        ? totalThinkMs
        : isContinuingSameSeat
          ? this.activeDeliberation!.totalThinkMs
          : Math.max(550, this.lastEvaluatedTimingMs);
    const delibRival = this.getSeatedRivalSummaries().find((r) => r.playerId === playerId);
    const gestureKind = isContinuingSameSeat && this.activeDeliberation?.gestureKind
      ? this.activeDeliberation.gestureKind
      : delibRival
        ? resolveThinkingGestureKind(
            delibRival.mascotId,
            isHeavy ? 'dramatic' : resolvedTotalMs <= 880 ? 'snap' : 'consider',
            isHeavy ? 0.78 : 0.44,
            false,
          )
        : this.lastEvaluatedGestureKind;
    this.activeDeliberation = {
      playerId,
      posture,
      isHeavy,
      startedAtMs: isContinuingSameSeat ? this.activeDeliberation!.startedAtMs : now,
      totalThinkMs: resolvedTotalMs,
      gestureKind,
      explicitPhase:
        posture === 'hesitating' || posture === 'confident_lean'
          ? resolveRivalThinkingPhase(
              now - (isContinuingSameSeat ? this.activeDeliberation!.startedAtMs : now),
              resolvedTotalMs,
            ) === 'committing'
            ? 'committing'
            : 'considering_card'
          : undefined,
    };
    if (emitThinkingMutter && this.banterFrequency !== 'quiet') {
      const now = Date.now();
      if (this.isBlockedByActiveBanter('P2', now)) {
        return;
      }
      const rival = this.getSeatedRivalSummaries().find((r) => r.playerId === playerId);
      if (rival) {
        const protectedDwellMs = getProtectedDwellMs('P2');
        const sched = this.banterScheduler.tryAccept(
          {
            speakerId: rival.playerId,
            priority: 'P2',
            protectedDwellMs,
            isRoutineTurn: true,
            turnSeq: this.getCurrentBroadcastTurnSeq(),
          },
          now,
          this.banterFrequency,
        );
        if (!sched.accepted) {
          return;
        }
        this.banterSeedCounter = (this.banterSeedCounter + 53) >>> 0;
        const effectiveMode = this.resolveEffectiveBanterMode();
        const mutter = this.banterEngine.generateThinkingMutter(
          rival.playerId,
          rival.mascotId,
          this.config.gameId,
          this.banterSeedCounter,
          effectiveMode,
        );
        this.activeBanterSlips.clear();
        this.lastBanterExpiresAtMs = now + Math.max(protectedDwellMs + 1400, 3800);
        this.activeBanterSlips.set(rival.playerId, {
          headline: this.sanitizeBanterHeadlineForMode(mutter.headline, effectiveMode),
          detail: mutter.detail,
          tone: mutter.tone,
        });
      }
    }
  }

  public setRivalThinkingPhase(
    playerId: string | null,
    phase: RivalThinkingPhase,
    totalThinkMs?: number,
  ): void {
    if (!playerId || phase === 'idle') {
      this.activeDeliberation = null;
      return;
    }
    const now = Date.now();
    const isSame = this.activeDeliberation?.playerId === playerId;
    const posture: PartnerDecisionPosture =
      phase === 'scanning_hand'
        ? 'scanning_cards'
        : phase === 'considering_card'
          ? 'hesitating'
          : 'confident_lean';
    const phaseRival = this.getSeatedRivalSummaries().find((r) => r.playerId === playerId);
    const phaseThinkMs =
      totalThinkMs !== undefined && Number.isFinite(totalThinkMs) && totalThinkMs > 0
        ? totalThinkMs
        : isSame
          ? this.activeDeliberation!.totalThinkMs
          : Math.max(550, this.lastEvaluatedTimingMs);
    const phaseGestureKind = isSame && this.activeDeliberation?.gestureKind
      ? this.activeDeliberation.gestureKind
      : phaseRival
        ? resolveThinkingGestureKind(
            phaseRival.mascotId,
            phaseThinkMs >= 1800 ? 'dramatic' : phaseThinkMs <= 880 ? 'snap' : 'consider',
            phaseThinkMs >= 1800 ? 0.78 : 0.44,
            false,
          )
        : this.lastEvaluatedGestureKind;
    this.activeDeliberation = {
      playerId,
      posture,
      isHeavy: this.activeDeliberation?.isHeavy ?? phase === 'considering_card',
      startedAtMs: isSame ? this.activeDeliberation!.startedAtMs : now,
      totalThinkMs: phaseThinkMs,
      gestureKind: phaseGestureKind,
      explicitPhase: phase,
    };
  }

  public getCurrentRivalThinkingPhase(nowMs = Date.now()): RivalThinkingPhase {
    const delib = this.activeDeliberation;
    if (!delib) return 'idle';
    if (delib.explicitPhase) {
      // Allow considering_card to naturally graduate to committing inside the final 15% of totalThinkMs!
      if (delib.explicitPhase === 'considering_card') {
        const timed = resolveRivalThinkingPhase(nowMs - delib.startedAtMs, delib.totalThinkMs);
        if (timed === 'committing') return 'committing';
      }
      return delib.explicitPhase;
    }
    const timed = resolveRivalThinkingPhase(nowMs - delib.startedAtMs, delib.totalThinkMs);
    if (timed === 'idle') return 'committing';
    return timed;
  }

  public getActiveCpuPlayerId(): string | undefined {
    if (!this.isCpuTurn()) return undefined;
    if (this.goFishSession) return this.goFishSession.getActivePlayer()?.id;
    if (this.crazyState) return this.crazyState.players[this.crazyState.activePlayerIndex]?.id;
    if (this.oldMaidState) return this.oldMaidState.players[this.oldMaidState.activePlayerIndex]?.id;
    if (this.ginState) return this.ginState.players[this.ginState.activePlayerIndex]?.id;
    if (this.heartsState) return this.heartsState.players[this.heartsState.activePlayerIndex]?.id;
    if (this.pokerState) {
      if (this.pokerState.phase === 'all_in_runout') return 'dealer';
      return this.pokerState.activeSeatIndex !== null
        ? this.pokerState.seats[this.pokerState.activeSeatIndex]?.id
        : undefined;
    }
    if (this.blackjackState) {
      if (this.blackjackState.phase === 'dealer_peek') return 'dealer';
      return this.blackjackState.activeActorId ?? undefined;
    }
    return undefined;
  }

  public getRecommendedCpuPreLeadMs(): number {
    if (
      this.heartsState &&
      this.heartsState.phase === 'playing' &&
      this.heartsState.trickNumber === 1 &&
      this.heartsState.currentTrick.length === 0 &&
      (this.heartsState.newlyReceivedPassCardIds?.length ?? 0) > 0
    ) {
      return 780;
    }
    return 340;
  }

  public evaluateActiveCpuDecisionDrama(): CpuDecisionDramaSpec {
    const mascotId = this.getActiveCpuMascotId();
    this.banterSeedCounter = (this.banterSeedCounter * 1103515245 + 12345) >>> 0;
    const jit = (this.banterSeedCounter % 1000) / 1000;

    if (this.goFishSession) {
      const st = this.goFishSession.getState();
      const actor = this.goFishSession.getActivePlayer();
      if (st.phase === 'awaiting_pond_tap' || (actor?.hand.length ?? 0) <= 1) {
        return buildDecisionDramaSpec('snap', mascotId, 'pond_or_singleton', jit);
      }
      const tier: CpuDecisionDramaTier =
        st.pond.length <= 8 || st.melds.length >= 10
          ? 'big_decision'
          : 'consider';
      return buildDecisionDramaSpec(tier, mascotId, 'gofish_ask', jit);
    }

    if (this.ginState) {
      const st = this.ginState;
      if (st.phase === 'drawing') {
        if (
          st.firstUpcardPhase === 'non_dealer_option' ||
          st.firstUpcardPhase === 'dealer_option'
        ) {
          return buildDecisionDramaSpec('consider', mascotId, 'gin_opening_upcard', jit);
        }
        const top = st.discardPile[st.discardPile.length - 1];
        const tier: CpuDecisionDramaTier =
          st.stock.length <= 8 || (top && top.rank >= 11) ? 'consider' : 'snap';
        return buildDecisionDramaSpec(tier, mascotId, 'gin_draw', jit);
      }
      const tier: CpuDecisionDramaTier =
        st.stock.length <= 12 ? 'big_decision' : 'consider';
      return buildDecisionDramaSpec(tier, mascotId, 'gin_discard_or_knock', jit);
    }

    if (this.heartsState) {
      const st = this.heartsState;
      const actor = st.players[st.activePlayerIndex];
      if ((actor?.hand.length ?? 0) <= 1 || (st.trickNumber === 1 && st.currentTrick.length === 0)) {
        return buildDecisionDramaSpec('snap', mascotId, 'hearts_forced_singleton', jit);
      }
      const hasQueenOrJackInTrick = st.currentTrick.some(
        (t) =>
          t.card.id === QUEEN_OF_SPADES_ID ||
          (st.config.mode === 'jack_diamonds' && t.card.id === JACK_OF_DIAMONDS_ID),
      );
      const trickHasPenalty = st.currentTrick.some((t) => getRawHeartPenaltyPoints(t.card) > 0);
      const moonThreatActive = st.players.some((p) => {
        const pts = p.capturedCards.reduce((s, c) => s + getRawHeartPenaltyPoints(c), 0);
        return (
          pts >= 13 &&
          st.players.every(
            (q) =>
              q.id === p.id ||
              q.capturedCards.reduce((s, c) => s + getRawHeartPenaltyPoints(c), 0) === 0,
          )
        );
      });
      const isLateEndgameTrick = st.trickNumber >= 10 && st.trickNumber <= 12;
      const tier: CpuDecisionDramaTier =
        hasQueenOrJackInTrick ||
        (trickHasPenalty && st.currentTrick.length >= 2) ||
        moonThreatActive ||
        isLateEndgameTrick
          ? 'big_decision'
          : 'consider';
      return buildDecisionDramaSpec(tier, mascotId, 'hearts_trick', jit);
    }

    if (this.crazyState) {
      const st = this.crazyState;
      const actor = st.players[st.activePlayerIndex];
      if ((actor?.hand.length ?? 0) <= 0) {
        return buildDecisionDramaSpec('snap', mascotId, 'c8_forced_draw', jit);
      }
      const nextLow = st.players.some((p) => p.id !== actor.id && p.hand.length <= 2);
      const tier: CpuDecisionDramaTier =
        st.pendingDrawCount > 0 || actor.hand.length <= 2 || nextLow
          ? 'big_decision'
          : 'consider';
      return buildDecisionDramaSpec(tier, mascotId, 'c8_play', jit);
    }

    if (this.oldMaidState) {
      const st = this.oldMaidState;
      const donorIdx = getDonorIndex(st.players, st.activePlayerIndex);
      const donor = st.players[donorIdx];
      const dCount = donor?.hand.length ?? 1;
      if (dCount <= 1) {
        return buildDecisionDramaSpec('snap', mascotId, 'oldmaid_last_card', jit);
      }
      const tier: CpuDecisionDramaTier =
        dCount <= 3 || Boolean(st.donorTell) || Boolean(donor?.isHuman && st.humanJuttedCardId)
          ? 'big_decision'
          : 'consider';
      return buildDecisionDramaSpec(tier, mascotId, 'oldmaid_pluck', jit);
    }

    if (this.pokerState) {
      const st = this.pokerState;
      const isSixMax = st.seats.length >= 4;
      const activeSeat = st.activeSeatIndex !== null ? st.seats[st.activeSeatIndex] : undefined;
      const toCall = activeSeat ? Math.max(0, st.currentBet - activeSeat.streetBet) : 0;
      const bb = Math.max(1, st.config.bigBlind);
      let tier: CpuDecisionDramaTier;
      if (
        st.phase === 'all_in_runout' ||
        (st.street === 'river' && (toCall >= bb * 3 || st.potChips >= bb * 12)) ||
        st.potChips >= bb * (isSixMax ? 18 : 10)
      ) {
        tier = 'big_decision';
      } else if (isSixMax && toCall <= bb && st.streetRaiseCount === 0) {
        tier = 'snap';
      } else {
        tier = 'consider';
      }
      return buildDecisionDramaSpec(tier, mascotId, 'poker_betting', jit);
    }

    if (this.blackjackState) {
      const st = this.blackjackState;
      const tier: CpuDecisionDramaTier =
        st.phase === 'dealer_peek' || st.phase === 'insurance_offer' ? 'big_decision' : 'consider';
      return buildDecisionDramaSpec(tier, mascotId, 'blackjack_turn', jit);
    }

    return buildDecisionDramaSpec('consider', mascotId, 'default_turn', jit);
  }

  private insertDrawnCardAtHandSlot(cardId: string, insertSlot?: number): void {
    if (typeof insertSlot !== 'number' || !Number.isFinite(insertSlot)) return;
    const currentIds = this.getVisualState().humanHand.map((h) => h.card.id);
    const filtered = currentIds.filter((id) => id !== cardId);
    const clamped = Math.max(0, Math.min(filtered.length, Math.round(insertSlot)));
    filtered.splice(clamped, 0, cardId);
    this.setCustomHandOrder(filtered);
  }

  public getGoFishAnalyticsPair(): { state: GameState; analysis: PostHandAnalysis } | null {
    if (!this.goFishSession) return null;
    return {
      state: this.goFishSession.getState(),
      analysis: this.goFishSession.getAnalysis(),
    };
  }

  /**
   * Extracts all dramatic single-hand & match progression milestones across ALL 6 classic games
   * so `saveStore.recordUniversalMatchCompletion` / `recordUniversalHandMilestones` can award
   * balanced 6-game Collector Trophies immediately on `hand_over` or `match_over`!
   */
  public getHandProgressionMilestones(): UniversalHandMilestones {
    const m: UniversalHandMilestones = {};

    if (this.warState) {
      if (this.handWarDoubleWarWon) m.warDoubleWarWon = true;
      if (this.handWarRoyalHeist) m.warRoyalHeist = true;
    }

    if (this.crazyState) {
      if (this.handCrazyDrawDeflected) m.crazyDrawDeflected = true;
      const st = this.crazyState;
      if (
        (st.phase === 'hand_over' || st.phase === 'match_over') &&
        st.players[0]?.hand.length === 0
      ) {
        const lastHumanPlay = [...st.history]
          .reverse()
          .find((ev) => ev.actorId === 'human' && (ev.kind === 'play_card' || ev.kind === 'wild_suit'));
        if (lastHumanPlay?.card?.rank === 8 || lastHumanPlay?.kind === 'wild_suit') {
          m.crazyWildCloser = true;
        }
      }
    }

    if (this.oldMaidState) {
      if (this.handOldMaidTellRead) m.oldMaidTellRead = true;
      if (this.handOldMaidFinalStandOffWon) m.oldMaidFinalStandOffWon = true;
    }

    if (this.ginState?.showdown) {
      const sd = this.ginState.showdown;
      if ((sd.outcome === 'gin' || sd.outcome === 'big_gin') && sd.winnerId === 'human') {
        m.ginPureGin = true;
      }
      if (sd.outcome === 'undercut' && sd.winnerId === 'human') {
        m.ginUndercut = true;
      }
    }

    if (this.heartsState) {
      const st = this.heartsState;
      const human = st.players[0];
      if (st.phase === 'hand_over' || st.phase === 'match_over') {
        if (st.moonShooterId === 'human') {
          m.heartsShotMoon = true;
        }
        if (human) {
          const rawPenalty = human.capturedCards.reduce(
            (sum, c) => sum + getRawHeartPenaltyPoints(c),
            0,
          );
          if (rawPenalty === 0 && !st.moonShooterId) {
            m.heartsZeroHand = true;
          }
          if (
            st.config.mode === 'jack_diamonds' &&
            human.capturedCards.some((c) => c.id === JACK_OF_DIAMONDS_ID)
          ) {
            m.heartsJackDiamonds = true;
          }
        }
      }
    }

    if (this.pokerState) {
      const human = this.pokerState.seats[0];
      if (this.handPokerMonsterWon) m.pokerMonsterHand = true;
      if (this.handPokerBluffWon) m.pokerBluffWon = true;
      if (this.handPokerHeroCall) m.pokerHeroCall = true;
      if (human) m.pokerBankrollAfter = human.stack;
    }

    if (this.blackjackState) {
      if (this.handBlackjackNatural21) m.blackjackNatural21 = true;
      if (this.handBlackjackDoubleWin) m.blackjackDoubleWin = true;
      if (this.handBlackjackSplitSweep) m.blackjackSplitSweep = true;
      m.blackjackBankrollAfter = this.blackjackState.humanBankrollChips;
    }

    return m;
  }

  // ==========================================================================
  // RULE REJECTION TELEMETRY (ZERO SILENT DEAD TAPS)
  // ==========================================================================
  public getLastRejection(): RuleRejectionEvent | undefined {
    return this.lastRejection;
  }

  public clearRejection(): void {
    this.lastRejection = undefined;
  }

  private rejectTap(reason: string, opts?: { cardId?: string; target?: string }): null {
    if (opts?.cardId && this.explicitSelectedCardId === opts.cardId) {
      this.explicitSelectedCardId = undefined;
    }
    const now = Date.now();
    const timestamp = now > this.lastRejectionTimestamp ? now : this.lastRejectionTimestamp + 1;
    this.lastRejectionTimestamp = timestamp;
    this.lastRejection = {
      cardId: opts?.cardId,
      target: opts?.target,
      reason,
      timestamp,
    };
    return null;
  }

  private getActiveTurnActorName(): string | undefined {
    if (this.goFishSession) return this.goFishSession.getActivePlayer()?.name;
    if (this.crazyState) return this.crazyState.players[this.crazyState.activePlayerIndex]?.name;
    if (this.oldMaidState) return this.oldMaidState.players[this.oldMaidState.activePlayerIndex]?.name;
    if (this.ginState) return this.ginState.players[this.ginState.activePlayerIndex]?.name;
    if (this.heartsState) return this.heartsState.players[this.heartsState.activePlayerIndex]?.name;
    if (this.pokerState) {
      if (this.pokerState.phase === 'all_in_runout') return 'Dealer';
      return this.pokerState.activeSeatIndex !== null
        ? this.pokerState.seats[this.pokerState.activeSeatIndex]?.name
        : undefined;
    }
    if (this.blackjackState) {
      if (this.blackjackState.phase === 'dealer_peek') return 'House Dealer';
      const tm = this.blackjackState.tablemates.find(
        (t) => t.seatId === this.blackjackState!.activeActorId,
      );
      return tm?.name ?? 'House Dealer';
    }
    return undefined;
  }

  private rejectIfInactiveTurn(opts?: { cardId?: string; target?: string }): null | false {
    if (this.isRoundOrMatchOver()) {
      return this.rejectTap(
        this.isMatchOver()
          ? 'Match complete — tap Rematch to deal again!'
          : 'Hand complete — deal the next hand to continue!',
        opts,
      );
    }
    if (this.isCpuTurn()) {
      const cpuName = this.getActiveTurnActorName() ?? 'your rival';
      const cpuPoss = getMascotPronouns(this.getActiveCpuMascotId()).possessive;
      return this.rejectTap(`Wait for ${cpuName} to finish ${cpuPoss} turn!`, opts);
    }
    return false;
  }

  // ==========================================================================
  // HAND SORTING CONTROLS (BY MELDS / BY RANK / BY SUIT; HEARTS = SUIT / RANK)
  // ==========================================================================
  public getHandSortMode(): HandSortMode {
    return this.handSortMode;
  }

  public getAvailableHandSortModes(): readonly HandSortMode[] {
    return getHandSortModesForGame(this.config.gameId);
  }

  public setHandSortMode(mode: HandSortMode): HandSortMode {
    if (!HAND_SORT_CYCLE.includes(mode)) return this.handSortMode;
    const allowed = this.getAvailableHandSortModes();
    const resolvedMode = allowed.includes(mode)
      ? mode
      : defaultHandSortModeForGame(this.config.gameId);
    this.handSortMode = resolvedMode;
    this.hasExplicitHandSortOverride = true;
    this.customHandOrder = null;
    this.clearRejection();
    return this.handSortMode;
  }

  public cycleHandSort(): HandSortMode {
    const allowed = this.getAvailableHandSortModes();
    const curIdx = allowed.indexOf(this.handSortMode);
    const nextMode = allowed[(curIdx + 1) % allowed.length];
    return this.setHandSortMode(nextMode);
  }

  // ==========================================================================
  // PERSISTENT MANUAL HAND REORDERING & EXPLICIT SELECTED/PREVIEWED CARD STATE
  // ==========================================================================
  private getCurrentHandNumber(): number {
    if (this.goFishSession) return this.goFishSession.getState().handNumber;
    if (this.crazyState) return this.crazyState.handNumber;
    if (this.oldMaidState) return this.oldMaidState.handNumber;
    if (this.ginState) return this.ginState.handNumber;
    if (this.heartsState) return this.heartsState.handNumber;
    if (this.pokerState) return this.pokerState.handNumber;
    if (this.blackjackState) return this.blackjackState.handNumber;
    return 1;
  }

  private getRawHumanCards(): Card[] {
    if (this.goFishSession) return this.goFishSession.getState().players[0]?.hand ?? [];
    if (this.warState) return this.warState.players[0]?.reserve ?? [];
    if (this.crazyState) return this.crazyState.players[0]?.hand ?? [];
    if (this.oldMaidState) return this.oldMaidState.players[0]?.hand ?? [];
    if (this.ginState) return this.ginState.players[0]?.hand ?? [];
    if (this.heartsState) return this.heartsState.players[0]?.hand ?? [];
    if (this.pokerState) return this.pokerState.seats[0]?.holeCards ?? [];
    if (this.blackjackState) return this.blackjackState.humanHands.flatMap((h) => h.cards);
    return [];
  }

  private syncRawHumanCardsToOrder(orderedCards: readonly Card[]): void {
    const raw = this.getRawHumanCards();
    if (orderedCards.length !== raw.length) return;
    const counts = new Map<string, number>();
    for (const c of raw) counts.set(c.id, (counts.get(c.id) ?? 0) + 1);
    for (const c of orderedCards) {
      const rem = counts.get(c.id) ?? 0;
      if (rem <= 0) return;
      counts.set(c.id, rem - 1);
    }

    const next = [...orderedCards];
    if (this.goFishSession) {
      const human = this.goFishSession.getState().players[0];
      if (human) human.hand = next;
    } else if (this.warState) {
      this.warState.players[0].reserve = next;
    } else if (this.crazyState) {
      this.crazyState.players[0].hand = next;
    } else if (this.oldMaidState) {
      this.oldMaidState.players[0].hand = next;
    } else if (this.ginState) {
      this.ginState.players[0].hand = next;
    } else if (this.heartsState) {
      this.heartsState.players[0].hand = next;
    }
  }

  private reconcileCustomOrderedCards(liveCards: readonly Card[]): Card[] | null {
    if (!this.customHandOrder) return null;
    if (this.getCurrentHandNumber() !== this.customHandOrderHandNumber) {
      this.customHandOrder = null;
      return null;
    }
    if (liveCards.length === 0) {
      this.customHandOrder = [];
      return [];
    }

    const buckets = new Map<string, Card[]>();
    for (const c of liveCards) {
      const arr = buckets.get(c.id);
      if (arr) arr.push(c);
      else buckets.set(c.id, [c]);
    }

    const ordered: Card[] = [];
    for (const id of this.customHandOrder) {
      const bucket = buckets.get(id);
      if (bucket && bucket.length > 0) {
        ordered.push(bucket.shift()!);
      }
    }

    const placedRefs = new Set(ordered);
    for (const c of liveCards) {
      if (!placedRefs.has(c)) {
        ordered.push(c);
        placedRefs.add(c);
      }
    }

    this.customHandOrder = ordered.map((c) => c.id);
    this.syncRawHumanCardsToOrder(ordered);
    return ordered;
  }

  private pruneStaleSelections(): void {
    const liveIds = new Set(this.getRawHumanCards().map((c) => c.id));
    if (this.explicitSelectedCardId && !liveIds.has(this.explicitSelectedCardId)) {
      this.explicitSelectedCardId = undefined;
    }
    if (this.goFishSelectedCardId && !liveIds.has(this.goFishSelectedCardId)) {
      this.goFishSelectedCardId = undefined;
    }
  }

  public hasCustomHandOrder(): boolean {
    return this.getCustomHandOrder() !== null;
  }

  public getCustomHandOrder(): string[] | null {
    if (!this.customHandOrder) return null;
    const reconciled = this.reconcileCustomOrderedCards(this.getRawHumanCards());
    return reconciled ? reconciled.map((c) => c.id) : null;
  }

  public clearCustomHandOrder(): void {
    this.customHandOrder = null;
  }

  public setCustomHandOrder(orderedCardIds: readonly string[] | null): string[] | null {
    if (orderedCardIds === null) {
      this.customHandOrder = null;
      return null;
    }
    if (!Array.isArray(orderedCardIds)) {
      return this.getCustomHandOrder();
    }
    const currentVis = this.getVisualState().humanHand.map((h) => h.card);
    if (currentVis.length === 0) return null;

    const buckets = new Map<string, Card[]>();
    for (const c of currentVis) {
      const arr = buckets.get(c.id);
      if (arr) arr.push(c);
      else buckets.set(c.id, [c]);
    }

    const ordered: Card[] = [];
    let matchedCount = 0;
    for (const rawId of orderedCardIds) {
      if (typeof rawId !== 'string') continue;
      const bucket = buckets.get(rawId);
      if (bucket && bucket.length > 0) {
        ordered.push(bucket.shift()!);
        matchedCount += 1;
      }
    }
    if (orderedCardIds.length > 0 && matchedCount === 0) {
      return null;
    }

    const placedRefs = new Set(ordered);
    for (const c of currentVis) {
      if (!placedRefs.has(c)) {
        ordered.push(c);
        placedRefs.add(c);
      }
    }

    this.customHandOrder = ordered.map((c) => c.id);
    this.customHandOrderHandNumber = this.getCurrentHandNumber();
    this.syncRawHumanCardsToOrder(ordered);
    return [...this.customHandOrder];
  }

  public reorderHandCard(cardId: string, toIndex: number): string[] | null {
    if (typeof cardId !== 'string' || cardId.trim().length === 0 || !Number.isFinite(toIndex)) {
      return null;
    }
    const visHand = this.getVisualState().humanHand;
    if (visHand.length === 0) return null;

    let fromIdx = visHand.findIndex((h) => h.card.id === cardId);
    if (fromIdx < 0) {
      fromIdx = visHand.findIndex((h) => h.clickKey === cardId);
    }
    if (fromIdx < 0) return null;

    const orderedCards = visHand.map((h) => h.card);
    const clampedTo = Math.max(0, Math.min(orderedCards.length - 1, Math.round(toIndex)));
    const [moved] = orderedCards.splice(fromIdx, 1);
    orderedCards.splice(clampedTo, 0, moved);

    this.customHandOrder = orderedCards.map((c) => c.id);
    this.customHandOrderHandNumber = this.getCurrentHandNumber();
    this.syncRawHumanCardsToOrder(orderedCards);
    if (this.oldMaidState && this.pendingOldMaidCpuPick?.donorId === 'human') {
      this.pendingOldMaidCpuPick = null;
    }
    this.clearRejection();
    return [...this.customHandOrder];
  }

  public setTwoStepCardConfirm(enabled: boolean): void {
    this.twoStepCardConfirm = Boolean(enabled);
  }

  public isTwoStepCardConfirmEnabled(): boolean {
    return this.twoStepCardConfirm;
  }

  public setGoFishTarget(rivalIdOrCompass: string): boolean {
    if (
      !this.goFishSession ||
      typeof rivalIdOrCompass !== 'string' ||
      rivalIdOrCompass.trim().length === 0
    ) {
      return false;
    }
    const query = rivalIdOrCompass.trim();
    const queryLower = query.toLowerCase();
    const st = this.goFishSession.getState();
    const pc = st.players.length as 2 | 3;
    let clicked = st.players.find((p) => !p.isHuman && p.id === query);
    if (!clicked) {
      clicked = st.players.find((p, idx) => {
        if (p.isHuman) return false;
        const compass = resolveSeatCompass(idx, pc);
        return compass === queryLower || p.name.trim().toLowerCase() === queryLower;
      });
    }
    if (!clicked || clicked.hand.length === 0) return false;
    const resolved = this.goFishSession.resolveTargetId(clicked.id);
    if (!resolved || resolved !== clicked.id) return false;
    this.goFishSelectedTargetId = resolved;
    this.clearRejection();
    this.clearHint();
    return true;
  }

  public setSelectedTarget(rivalIdOrCompass: string): boolean {
    if (this.goFishSession) {
      return this.setGoFishTarget(rivalIdOrCompass);
    }
    return false;
  }

  public getSelectedTargetId(): string | undefined {
    if (this.goFishSession) {
      return this.goFishSession.resolveTargetId(this.goFishSelectedTargetId);
    }
    return undefined;
  }

  public selectHandCard(cardIdOrClickKey: string | null): SelectedCardPreview | null {
    if (
      cardIdOrClickKey === null ||
      typeof cardIdOrClickKey !== 'string' ||
      cardIdOrClickKey.trim().length === 0
    ) {
      this.explicitSelectedCardId = undefined;
      if (this.goFishSession) {
        this.goFishSelectedCardId = undefined;
      }
      return null;
    }

    const visHand = this.getVisualState().humanHand;
    const match =
      visHand.find((h) => h.card.id === cardIdOrClickKey) ??
      visHand.find((h) => h.clickKey === cardIdOrClickKey);
    if (!match) {
      return null;
    }

    this.explicitSelectedCardId = match.card.id;
    if (this.goFishSession) {
      const st = this.goFishSession.getState();
      this.goFishSelectedCardId = match.card.id;
      if (this.goFishSession.isHumanTurn() && st.phase === 'awaiting_ask') {
        this.goFishSelectedRank = match.card.rank;
      }
    }
    this.clearRejection();
    return this.previewCardAction(match.card.id);
  }

  public setSelectedCard(cardIdOrClickKey: string | null): SelectedCardPreview | null {
    return this.selectHandCard(cardIdOrClickKey);
  }

  public clearSelectedCard(): void {
    this.selectHandCard(null);
  }

  public previewCardAction(cardIdOrClickKey: string): SelectedCardPreview | null {
    if (typeof cardIdOrClickKey !== 'string' || cardIdOrClickKey.trim().length === 0) {
      return null;
    }
    const vis = this.getVisualState();
    const match =
      vis.humanHand.find((h) => h.card.id === cardIdOrClickKey) ??
      vis.humanHand.find((h) => h.clickKey === cardIdOrClickKey);
    if (!match) return null;
    return this.buildCardPreview(match.card.id, vis.humanHand) ?? null;
  }

  public getSelectedCardId(): string | undefined {
    return this.getVisualState().selectedCardId;
  }

  public getSelectedCardPreview(): SelectedCardPreview | undefined {
    return this.getVisualState().selectedCardPreview;
  }

  public getSelectedActionLabel(): string | undefined {
    return this.getVisualState().selectedActionLabel;
  }

  public getPreviewActionLabel(): string | undefined {
    return this.getVisualState().previewActionLabel;
  }

  public commitSelectedCard(): StepExecutionResult | null {
    const preview = this.getSelectedCardPreview();
    if (!preview) {
      return this.rejectTap('Select a card in your hand first!');
    }
    if (this.goFishSession) {
      const st = this.goFishSession.getState();
      if (this.goFishSession.isHumanTurn() && st.phase === 'awaiting_ask') {
        this.goFishSelectedRank = preview.card.rank;
      }
    }
    return this.commitHandCardInternal(preview.cardId);
  }

  private buildCardPreview(
    cardId: string,
    visualHand: readonly VisualHandCard[],
  ): SelectedCardPreview | undefined {
    const entry = visualHand.find((h) => h.card.id === cardId);
    if (!entry) return undefined;
    const card = entry.card;
    const badge = formatCardBadge(card);

    if (this.isRoundOrMatchOver()) {
      const reason = this.isMatchOver()
        ? 'Match complete — tap Rematch to deal again!'
        : 'Hand complete — deal the next hand to continue!';
      return {
        cardId: card.id,
        clickKey: entry.clickKey,
        card: { ...card },
        cardLabel: badge,
        actionLabel: `Inspect ${badge}`,
        detailLabel: reason,
        canCommit: false,
        illegalReason: reason,
      };
    }

    if (this.isCpuTurn()) {
      if (
        this.oldMaidState &&
        this.oldMaidState.phase === 'playing' &&
        this.oldMaidState.config.mode !== 'classic'
      ) {
        const isBait = this.oldMaidState.humanJuttedCardId === card.id;
        return {
          cardId: card.id,
          clickKey: entry.clickKey,
          card: { ...card },
          cardLabel: badge,
          actionLabel: isBait ? `Pull Back ${badge}` : `Jut ${badge} as Bait`,
          detailLabel: isBait
            ? 'Pull card back flush into your fan'
            : 'Slide forward to tempt or bluff the next rival drawing from your fan',
          canCommit: true,
        };
      }
      const cpuName = this.getActiveTurnActorName() ?? 'your rival';
      const cpuPoss = getMascotPronouns(this.getActiveCpuMascotId()).possessive;
      const reason = `Wait for ${cpuName} to finish ${cpuPoss} turn!`;
      return {
        cardId: card.id,
        clickKey: entry.clickKey,
        card: { ...card },
        cardLabel: badge,
        actionLabel: `Hold ${badge} (${shortPartnerName(cpuName)}’s Turn)`,
        detailLabel: reason,
        canCommit: false,
        illegalReason: reason,
      };
    }

    if (this.goFishSession) {
      const st = this.goFishSession.getState();
      if (st.phase === 'awaiting_human_reply' && st.pendingHumanReply) {
        const matchCnt = st.players[0].hand.filter((c) => c.rank === st.pendingHumanReply!.rank).length;
        const matchesAsk = matchCnt > 0 && card.rank === st.pendingHumanReply.rank;
        return {
          cardId: card.id,
          clickKey: entry.clickKey,
          card: { ...card },
          cardLabel: badge,
          actionLabel: matchesAsk
            ? `Hand Over ${getRankPluralLabel(card.rank)}`
            : `Answer ${shortPartnerName(st.pendingHumanReply.askerName)} First`,
          detailLabel: matchesAsk
            ? `Hand over your ${getRankPluralLabel(card.rank)} to ${st.pendingHumanReply.askerName}`
            : `Reply to ${formatPossessive(st.pendingHumanReply.askerName)} ask for ${getRankPluralLabel(st.pendingHumanReply.rank)}!`,
          canCommit: matchesAsk,
          illegalReason: matchesAsk ? undefined : 'Answer the rival ask first!',
        };
      }
      if (st.phase === 'awaiting_pond_tap') {
        const reason = 'Go Fish! Tap the center Pond to draw your card first!';
        return {
          cardId: card.id,
          clickKey: entry.clickKey,
          card: { ...card },
          cardLabel: badge,
          actionLabel: `Hold ${badge} — Draw Pond First`,
          detailLabel: reason,
          canCommit: false,
          illegalReason: reason,
        };
      }
      if (st.phase !== 'awaiting_ask') {
        const reason = 'Wait for the next Ask phase!';
        return {
          cardId: card.id,
          clickKey: entry.clickKey,
          card: { ...card },
          cardLabel: badge,
          actionLabel: `Hold ${badge}`,
          detailLabel: reason,
          canCommit: false,
          illegalReason: reason,
        };
      }
      const resolvedTargetId = this.goFishSession.resolveTargetId(this.goFishSelectedTargetId);
      const target = resolvedTargetId
        ? st.players.find((p) => p.id === resolvedTargetId && !p.isHuman && p.hand.length > 0)
        : undefined;
      const plural = getRankPluralLabel(card.rank);
      const isClub = st.config.rulePreset === 'club';
      const minMeld = isClub ? 3 : 4;
      const heldSameRank = st.players[0].hand.filter((c) => c.rank === card.rank).length;
      if (heldSameRank >= 4 || (st.config.interactiveHuman && heldSameRank >= minMeld)) {
        const isFullQuad = heldSameRank >= 4;
        return {
          cardId: card.id,
          clickKey: entry.clickKey,
          card: { ...card },
          cardLabel: badge,
          actionLabel: isFullQuad
            ? `Lay Full Book of ${plural}`
            : isClub
              ? `Lay ${plural} Trio`
              : `Lay Book of ${plural}`,
          detailLabel: `Tap again or flick onto table to lay all ${heldSameRank} ${plural}`,
          canCommit: true,
        };
      }
      const capable = this.goFishSession.getCapableRanksForHuman();
      if (capable.includes(card.rank)) {
        const rankPts = card.rank === 14 ? 15 : card.rank >= 11 ? 10 : card.rank;
        const capPts = rankPts + 15;
        const openTrio = st.melds.find(
          (m) => m.kind === 'trio' && m.rank === card.rank && !m.cappedById,
        );
        const owner = openTrio ? st.players.find((p) => p.id === openTrio.ownerId) : undefined;
        const ownerPoss = owner?.isHuman
          ? 'your'
          : `${shortPartnerName(owner?.name ?? 'the table')}’s`;
        return {
          cardId: card.id,
          clickKey: entry.clickKey,
          card: { ...card },
          cardLabel: badge,
          actionLabel: `Cap 4th ${getRankShortLabel(card.rank)} (+${capPts} pts)`,
          detailLabel: `Tap again, flick onto table, or tap Cap 4th to complete ${ownerPoss} ${plural} Trio (+${capPts} pts)`,
          canCommit: true,
        };
      }
      if (st.melds.some((m) => m.rank === card.rank)) {
        const reason = isClub
          ? 'That rank is already melded on the table — pick another rank!'
          : 'That Book is already completed on the table!';
        return {
          cardId: card.id,
          clickKey: entry.clickKey,
          card: { ...card },
          cardLabel: badge,
          actionLabel: `Hold ${badge}`,
          detailLabel: reason,
          canCommit: false,
          illegalReason: reason,
        };
      }
      if (target) {
        const shortTarget = shortPartnerName(target.name);
        const hookSuffix =
          st.config.rulePreset === 'club' && this.goFishHookArmed ? ' (Hook ×2)' : '';
        const otherRivalsWithCards = st.players.filter(
          (p) => !p.isHuman && p.hand.length > 0,
        ).length;
        const detailLabel =
          st.players.length >= 3 && otherRivalsWithCards >= 2
            ? `${badge} selected — ask ${shortTarget} for ${plural}${hookSuffix} (tap another rival badge to switch)`
            : `${badge} selected — tap or flick ${badge} onto the table to ask ${shortTarget} for ${plural}${hookSuffix}`;
        return {
          cardId: card.id,
          clickKey: entry.clickKey,
          card: { ...card },
          cardLabel: badge,
          actionLabel: `Ask ${shortTarget} for ${plural}${hookSuffix}`,
          detailLabel,
          canCommit: true,
        };
      }
      const reason = 'Select a seated rival holding cards to ask!';
      return {
        cardId: card.id,
        clickKey: entry.clickKey,
        card: { ...card },
        cardLabel: badge,
        actionLabel: `Hold ${badge}`,
        detailLabel: reason,
        canCommit: false,
        illegalReason: reason,
      };
    }

    if (this.warState) {
      const st = this.warState;
      const isTactical = st.config.mode === 'tactical';
      if (!isTactical) {
        const actionLabel = st.phase === 'in_war_tie' ? 'Flip War Champion' : 'Flip Top Card';
        const detail =
          st.phase === 'in_war_tie'
            ? `Flip both War Champions simultaneously for the ${st.pot.length + 2}-card pot`
            : 'Flip both face-down top cards simultaneously onto the battle mat';
        return {
          cardId: card.id,
          clickKey: entry.clickKey,
          card: { ...card },
          cardLabel: 'Face-Down Card',
          actionLabel,
          detailLabel: detail,
          canCommit: st.phase !== 'match_over',
        };
      }
      const detail =
        st.phase === 'in_war_tie'
          ? `Deploy ${badge} as your War Champion for the ${st.pot.length + 2}-card pot`
          : `Deploy ${badge} from your 3-Card Reserve`;
      return {
        cardId: card.id,
        clickKey: entry.clickKey,
        card: { ...card },
        cardLabel: badge,
        actionLabel: `Play ${badge}`,
        detailLabel: detail,
        canCommit: st.phase !== 'match_over',
      };
    }

    if (this.crazyState) {
      const st = this.crazyState;
      if (st.phase === 'choosing_wild_suit') {
        const reason = 'Choose a new suit (♠, ♥, ♦, or ♣) first!';
        return {
          cardId: card.id,
          clickKey: entry.clickKey,
          card: { ...card },
          cardLabel: badge,
          actionLabel: `Hold ${badge} — Pick Wild Suit`,
          detailLabel: reason,
          canCommit: false,
          illegalReason: reason,
        };
      }
      if (isCrazyEightsCardPlayable(st, card)) {
        const isActionClub = st.config.mode === 'countdown_club';
        const detail =
          card.rank === 8
            ? 'Wild 8 — declare any suit'
            : st.pendingDrawCount > 0
              ? `Stacks onto Draw +${st.pendingDrawCount} chain`
              : isActionClub && card.rank === 2
                ? 'Draw +2 — forces next seat to draw 2'
                : isActionClub && card.rank === 12
                  ? 'Skip Queen — skips the next seat'
                  : isActionClub && card.rank === 11
                    ? st.players.length === 2
                      ? 'Reverse Jack — bounce turn right back to you'
                      : 'Reverse Jack — reverses turn order'
                    : card.suit === st.activeSuit
                      ? `Matches active ${formatSuitTitleWithSymbol(st.activeSuit)} suit`
                      : `Matches rank ${getRankShortLabel(card.rank)} — shifts suit to ${formatSuitTitleWithSymbol(card.suit)}`;
        return {
          cardId: card.id,
          clickKey: entry.clickKey,
          card: { ...card },
          cardLabel: badge,
          actionLabel: `Play ${badge}`,
          detailLabel: detail,
          canCommit: true,
        };
      }
      const top = st.discardPile[st.discardPile.length - 1];
      const suitLabel = formatSuitTitleWithSymbol(st.activeSuit);
      const reason =
        st.pendingDrawCount > 0
          ? `Draw +${st.pendingDrawCount} is active — play a 2 to stack, or tap Stock to draw ${pluralUnit(st.pendingDrawCount, 'card')}!`
          : top && top.rank !== 8
            ? `Play a card matching ${getRankShortLabel(top.rank)} or ${suitLabel}, or a wild 8!`
            : `Play a ${suitLabel} card, or a wild 8!`;
      return {
        cardId: card.id,
        clickKey: entry.clickKey,
        card: { ...card },
        cardLabel: badge,
        actionLabel: `Cannot Play ${badge}`,
        detailLabel: reason,
        canCommit: false,
        illegalReason: reason,
      };
    }

    if (this.oldMaidState) {
      const st = this.oldMaidState;
      if (st.config.manualHumanPairs) {
        const human = st.players[0];
        const hasTwin =
          !isCardUnpairableOldMaid(card, st.config.mode) &&
          human.hand.some(
            (c) =>
              c.id !== card.id &&
              !isCardUnpairableOldMaid(c, st.config.mode) &&
              c.rank === card.rank,
          );
        if (hasTwin) {
          const rankPlural = getRankPluralLabel(card.rank);
          return {
            cardId: card.id,
            clickKey: entry.clickKey,
            card: { ...card },
            cardLabel: badge,
            actionLabel: `Lay Pair of ${rankPlural}`,
            detailLabel:
              st.config.mode === 'classic'
                ? `Tap twin ${getRankLabel(card.rank)} or flick onto table`
                : `Tap twin ${getRankLabel(card.rank)} or flick onto table (+5 pts)`,
            canCommit: true,
          };
        }
        if (st.config.mode !== 'classic') {
          const isJutted = st.humanJuttedCardId === card.id;
          return {
            cardId: card.id,
            clickKey: entry.clickKey,
            card: { ...card },
            cardLabel: badge,
            actionLabel: isJutted ? `Tuck ${badge}` : `Bait ${badge}`,
            detailLabel: isJutted
              ? 'Pull bait card back flush into your fan'
              : 'Slide card slightly proud as psychological bait for the next drawer',
            canCommit: true,
          };
        }
      }
      const donorIdx = getDonorIndex(st.players, st.activePlayerIndex);
      const donor = donorIdx >= 0 ? st.players[donorIdx] : undefined;
      const reason = `Tap a card in ${formatPossessive(donor?.name ?? 'your neighbor')} fan to draw!`;
      return {
        cardId: card.id,
        clickKey: entry.clickKey,
        card: { ...card },
        cardLabel: badge,
        actionLabel: isCardUnpairableOldMaid(card, st.config.mode)
          ? `Guard ${badge} (Old Maid)`
          : `Hold ${badge}`,
        detailLabel: reason,
        canCommit: false,
        illegalReason: reason,
      };
    }

    if (this.ginState) {
      const st = this.ginState;
      if (st.phase === 'drawing') {
        const reason = 'Draw from Stock or Discard pile first!';
        return {
          cardId: card.id,
          clickKey: entry.clickKey,
          card: { ...card },
          cardLabel: badge,
          actionLabel: `Hold ${badge} — Draw First`,
          detailLabel: reason,
          canCommit: false,
          illegalReason: reason,
        };
      }
      if (card.id === st.justPickedDiscardId) {
        const reason = `Cannot discard ${badge} on the exact turn you took it from the Discard pile!`;
        return {
          cardId: card.id,
          clickKey: entry.clickKey,
          card: { ...card },
          cardLabel: badge,
          actionLabel: `Cannot Discard ${badge}`,
          detailLabel: reason,
          canCommit: false,
          illegalReason: reason,
        };
      }
      const full11BigGin =
        st.players[0].hand.length === 11 &&
        solveOptimalGinMelds(st.players[0].hand).deadwoodPoints === 0;
      const afterSol = solveOptimalGinMelds(st.players[0].hand.filter((c) => c.id !== card.id));
      const knockReadyNote = full11BigGin
        ? ' • BIG GIN (+31) ready — tap Big Gin!'
        : afterSol.deadwoodPoints === 0
          ? ' • GIN ready!'
          : afterSol.deadwoodPoints <= st.knockLimit
            ? ` • Knock ready (≤${st.knockLimit})!`
            : '';
      return {
        cardId: card.id,
        clickKey: entry.clickKey,
        card: { ...card },
        cardLabel: badge,
        actionLabel: `Discard ${badge}`,
        detailLabel: `Leaves ${afterSol.deadwoodPoints} deadwood pts across ${pluralUnit(afterSol.melds.length, 'meld')}${knockReadyNote}`,
        canCommit: true,
      };
    }

    if (this.heartsState) {
      const st = this.heartsState;
      if (st.phase === 'passing') {
        const alreadyChosen = st.selectedPassCardIds.includes(card.id);
        const passCount = alreadyChosen
          ? st.selectedPassCardIds.length
          : Math.min(3, st.selectedPassCardIds.length + 1);
        const dirTitle =
          st.passDirection.charAt(0).toUpperCase() + st.passDirection.slice(1);
        const oldestChosenId =
          !alreadyChosen && st.selectedPassCardIds.length >= 3
            ? st.selectedPassCardIds[0]
            : undefined;
        const oldestChosenCard = oldestChosenId
          ? st.players[0].hand.find((c) => c.id === oldestChosenId)
          : undefined;
        const replaceSuffix = oldestChosenCard
          ? ` (replaces ${formatCardBadge(oldestChosenCard)})`
          : '';
        const chosenLabels = st.selectedPassCardIds
          .map((id) => st.players[0].hand.find((c) => c.id === id))
          .filter((c): c is Card => Boolean(c))
          .map(formatCardBadge)
          .join(', ');
        const detail = alreadyChosen
          ? st.selectedPassCardIds.length >= 3
            ? `Ready to pass ${chosenLabels}`
            : `Passing ${dirTitle} (${st.selectedPassCardIds.length}/3): ${chosenLabels} — select ${3 - st.selectedPassCardIds.length} more`
          : `Tap to add ${badge} to Pass-${dirTitle}${replaceSuffix}`;
        return {
          cardId: card.id,
          clickKey: entry.clickKey,
          card: { ...card },
          cardLabel: badge,
          actionLabel: `Pass ${badge} (${passCount}/3)`,
          detailLabel: detail,
          canCommit: true,
        };
      }
      const illegal = explainIllegalHeartsCard(st, 0, card.id);
      if (illegal) {
        return {
          cardId: card.id,
          clickKey: entry.clickKey,
          card: { ...card },
          cardLabel: badge,
          actionLabel: `Cannot Play ${badge}`,
          detailLabel: illegal,
          canCommit: false,
          illegalReason: illegal,
        };
      }
      const leadSuit = st.currentTrick[0]?.card.suit;
      const isOffSuit = Boolean(leadSuit && card.suit !== leadSuit);
      const detail =
        st.currentTrick.length === 0
          ? `Opens Trick ${st.trickNumber}`
          : isOffSuit && card.id === QUEEN_OF_SPADES_ID
            ? `Dumps Q♠ (+13 pts) off-suit into Trick ${st.trickNumber}`
            : isOffSuit && card.suit === 'hearts'
              ? `Dumps Heart (+1 pt) off-suit into Trick ${st.trickNumber}`
              : st.config.mode === 'jack_diamonds' && card.id === JACK_OF_DIAMONDS_ID
                ? `Plays J♦ (-10 bonus) into Trick ${st.trickNumber}`
                : isOffSuit
                  ? `Sloughs off-suit into Trick ${st.trickNumber}`
                  : `Follows into Trick ${st.trickNumber}`;
      return {
        cardId: card.id,
        clickKey: entry.clickKey,
        card: { ...card },
        cardLabel: badge,
        actionLabel: `Play ${badge}`,
        detailLabel: detail,
        canCommit: true,
      };
    }

    return undefined;
  }

  private computeLiveHeartsHandPenalty(st: HeartsState, seatIdx: number): number {
    const p = st.players[seatIdx];
    if (!p) return 0;
    if (st.phase === 'hand_over' || st.phase === 'match_over') {
      return p.handPoints;
    }
    if (p.capturedCards.length > 0) {
      const raw = p.capturedCards.reduce((sum, c) => sum + getRawHeartPenaltyPoints(c), 0);
      const hasJackBonus =
        st.config.mode === 'jack_diamonds' &&
        p.capturedCards.some((c) => c.id === JACK_OF_DIAMONDS_ID);
      if (raw > 0 || hasJackBonus) {
        return raw - (hasJackBonus ? 10 : 0);
      }
    }
    return p.handPoints;
  }

  private buildHumanHudTelemetry(): TableSceneVisualState['humanHud'] {
    const humanChips = this.buildSeatRankChipsForPlayer('human');
    if (this.goFishSession) {
      const st = this.goFishSession.getState();
      const p = st.players[0];
      const isClub = st.config.rulePreset === 'club';
      return {
        summaryLabel: isClub
          ? `${p.name} • ${p.score} pts • ${pluralUnit(p.meldsCount, 'set')}`
          : `${p.name} • ${pluralUnit(p.meldsCount, 'Book')}`,
        ...humanChips,
      };
    }
    if (this.warState) {
      const st = this.warState;
      const p = st.players[0];
      return {
        summaryLabel: `${p.name} • ${pluralUnit(getTotalWarCards(p), 'card')} • ${pluralUnit(p.warsWon, 'War')}`,
        ...humanChips,
      };
    }
    if (this.crazyState) {
      const st = this.crazyState;
      const p = st.players[0];
      return {
        summaryLabel: `${p.name} • ${p.score} pts • ${p.hand.length}c`,
        ...humanChips,
      };
    }
    if (this.oldMaidState) {
      const st = this.oldMaidState;
      const p = st.players[0];
      const statusPart =
        p.hand.length === 0 && p.isSafe
          ? 'SAFE!'
          : `${pluralUnit(p.pairsCount, 'pair')} • ${p.hand.length}c`;
      return {
        summaryLabel:
          st.config.mode === 'classic'
            ? `${p.name} • ${statusPart}`
            : `${p.name} • ${p.score} pts • ${statusPart}`,
        ...humanChips,
      };
    }
    if (this.heartsState) {
      const st = this.heartsState;
      const p = st.players[0];
      const humanHandPen = this.computeLiveHeartsHandPenalty(st, 0);
      const penTag =
        humanHandPen !== 0 ? ` (${humanHandPen > 0 ? '+' : ''}${humanHandPen})` : '';
      return {
        summaryLabel: `${p.name} • ${p.totalScore} pts${penTag} • ${pluralUnit(p.tricksWonThisHand, 'trick')}`,
        ...humanChips,
      };
    }
    if (this.ginState) {
      const st = this.ginState;
      const p = st.players[0];
      let pts = 0;
      let canGin = false;
      let canKnock = false;
      const isHandEnded = st.phase === 'hand_over' || st.phase === 'match_over';
      const customOrdered = this.reconcileCustomOrderedCards(p.hand);
      const solveHand = (cards: readonly Card[]) =>
        customOrdered ? solveSpatialFirstGinMelds(cards) : solveOptimalGinMelds(cards);
      if (isHandEnded) {
        if (st.showdown && st.showdown.outcome !== 'wall_draw') {
          const knockerIsHuman = st.showdown.knockerId === 'human';
          pts = knockerIsHuman
            ? st.showdown.knockerDeadwoodPts
            : st.showdown.defenderNetDeadwoodPts;
        } else {
          const sol = solveHand(customOrdered ?? p.hand);
          pts = sol.deadwoodPoints;
        }
        canGin = false;
        canKnock = false;
      } else if (st.phase === 'discarding' && p.hand.length >= 11) {
        if (customOrdered) {
          let bestSpatialPts = Infinity;
          for (const c of customOrdered) {
            if (c.id === st.justPickedDiscardId) continue;
            const rem = customOrdered.filter((x) => x.id !== c.id);
            bestSpatialPts = Math.min(bestSpatialPts, solveSpatialFirstGinMelds(rem).deadwoodPoints);
          }
          pts = Number.isFinite(bestSpatialPts)
            ? bestSpatialPts
            : solveSpatialFirstGinMelds(customOrdered).deadwoodPoints;
          const full11 = solveSpatialFirstGinMelds(customOrdered);
          canGin = full11.deadwoodPoints === 0 || pts === 0;
          canKnock = canGin || pts <= st.knockLimit;
        } else {
          const eval11 = evaluateElevenCardKnockOptions(
            p.hand,
            st.knockLimit,
            st.justPickedDiscardId,
          );
          pts = eval11.bestAfterDiscard.deadwoodPoints;
          canGin = eval11.canBigGin || eval11.canGin || pts === 0;
          canKnock = canGin || eval11.canKnock || pts <= st.knockLimit;
        }
      } else {
        const sol = solveHand(customOrdered ?? p.hand);
        pts = sol.deadwoodPoints;
        canGin = pts === 0 && p.hand.length > 0;
        canKnock = canGin || (p.hand.length > 0 && pts <= st.knockLimit);
      }
      const status: 'normal' | 'knock_ready' | 'gin' = canGin
        ? 'gin'
        : canKnock
          ? 'knock_ready'
          : 'normal';
      const badgeLabel = canGin
        ? 'GIN (0 pts)!'
        : canKnock
          ? `Deadwood: ${pts} pts • Knock Ready!`
          : `Deadwood: ${pts} pts`;
      return {
        summaryLabel: `${p.name} • ${p.score} pts`,
        ginDeadwood: {
          points: pts,
          status,
          badgeLabel,
        },
        ...humanChips,
      };
    }
    if (this.pokerState) {
      const st = this.pokerState;
      const human = st.seats[0];
      if (!human) return undefined;
      const handLabel =
        !human.folded && human.holeCards.length === 2
          ? this.computePokerBestHandLabel(human.holeCards, st.communityCards)
          : human.folded
            ? 'Folded'
            : 'Seated';
      return {
        summaryLabel: `${human.name} • ${formatChipUsd(human.stack)} • ${handLabel}`,
        ...humanChips,
      };
    }
    if (this.blackjackState) {
      const st = this.blackjackState;
      const activeHand = st.humanHands[st.activeSplitIndex];
      const betLabel =
        st.phase === 'betting'
          ? `Bet ${formatChipUsd(st.pendingBetChips)}`
          : activeHand
            ? `Hand ${activeHand.isSoft ? `Soft ${activeHand.total}` : activeHand.total} • Bet ${formatChipUsd(activeHand.betChips)}`
            : `Bankroll ${formatChipUsd(st.humanBankrollChips)}`;
      return {
        summaryLabel: `${st.humanName} • ${formatChipUsd(st.humanBankrollChips)} • ${betLabel}`,
        ...humanChips,
      };
    }
    return undefined;
  }

  private formatHeartsPassPrompt(st: HeartsState): string {
    const dirTitle = st.passDirection.charAt(0).toUpperCase() + st.passDirection.slice(1);
    const chosen = st.selectedPassCardIds
      .map((id) => st.players[0].hand.find((c) => c.id === id))
      .filter((c): c is Card => Boolean(c))
      .map(formatCardBadge);
    const k = chosen.length;
    if (k >= 3) {
      return `Ready to pass ${chosen.join(', ')}`;
    }
    if (k > 0) {
      return `Passing ${dirTitle} (${k}/3): ${chosen.join(', ')} — select ${3 - k} more`;
    }
    return `Passing ${dirTitle} (0/3) — select 3 cards`;
  }

  private attachSelectionAndOrderVisualTelemetry(
    state: TableSceneVisualState,
  ): TableSceneVisualState {
    const handIds = new Set(state.humanHand.map((h) => h.card.id));
    let resolvedSelectedCardId: string | undefined;

    if (this.explicitSelectedCardId && handIds.has(this.explicitSelectedCardId)) {
      resolvedSelectedCardId = this.explicitSelectedCardId;
    } else if (this.goFishSession) {
      const st = this.goFishSession.getState();
      if (state.isHumanTurn && st.phase === 'awaiting_ask' && this.goFishSelectedRank !== undefined) {
        const specific =
          this.goFishSelectedCardId && handIds.has(this.goFishSelectedCardId)
            ? state.humanHand.find(
                (h) =>
                  h.card.id === this.goFishSelectedCardId &&
                  h.card.rank === this.goFishSelectedRank,
              )
            : undefined;
        resolvedSelectedCardId =
          specific?.card.id ??
          state.humanHand.find((h) => h.card.rank === this.goFishSelectedRank)?.card.id;
      }
    } else if (
      this.heartsState &&
      this.heartsState.phase === 'passing' &&
      this.heartsState.selectedPassCardIds.length > 0
    ) {
      const lastPassId =
        this.heartsState.selectedPassCardIds[this.heartsState.selectedPassCardIds.length - 1];
      if (lastPassId && handIds.has(lastPassId)) {
        resolvedSelectedCardId = lastPassId;
      }
    }

    let humanHand = state.humanHand;
    if (this.goFishSession) {
      // [V2] Only the single actively selected card in Go Fish gets isSelected (+28px lift + warm ivory-brass border);
      // unselected pair-mates stay at resting height with their cool sage-emerald / silver-filigree pair marker!
      const gfStForHand = this.goFishSession.getState();
      const minMeldForHand = gfStForHand.config.rulePreset === 'club' ? 3 : 4;
      const capableSetForHand = new Set<Rank>(
        state.isHumanTurn && gfStForHand.phase === 'awaiting_ask'
          ? this.goFishSession.getCapableRanksForHuman()
          : [],
      );
      const rankFreq = new Map<Rank, number>();
      for (const h of state.humanHand) {
        rankFreq.set(h.card.rank, (rankFreq.get(h.card.rank) ?? 0) + 1);
      }
      const isHumanReplyPhase =
        gfStForHand.phase === 'awaiting_human_reply' && Boolean(gfStForHand.pendingHumanReply);
      const replyRankForHand = isHumanReplyPhase ? gfStForHand.pendingHumanReply!.rank : undefined;
      humanHand = state.humanHand.map((h) => {
        const cnt = rankFreq.get(h.card.rank) ?? 0;
        const isSelected = isHumanReplyPhase
          ? Boolean(replyRankForHand !== undefined && h.card.rank === replyRankForHand)
          : Boolean(resolvedSelectedCardId && h.card.id === resolvedSelectedCardId);
        return {
          ...h,
          isSelected,
          hasPairMate: cnt >= 2,
          isGoFishSetReady: cnt >= minMeldForHand,
          isGoFishCapReady: capableSetForHand.has(h.card.rank),
        };
      });
    } else if (this.explicitSelectedCardId && handIds.has(this.explicitSelectedCardId)) {
      const explicitId = this.explicitSelectedCardId;
      const isHeartsPassing = Boolean(this.heartsState && this.heartsState.phase === 'passing');
      humanHand = state.humanHand.map((h) => ({
        ...h,
        isSelected: isHeartsPassing
          ? this.heartsState!.selectedPassCardIds.includes(h.card.id) || h.card.id === explicitId
          : h.card.id === explicitId,
      }));
    }

    const preview = resolvedSelectedCardId
      ? this.buildCardPreview(resolvedSelectedCardId, humanHand)
      : undefined;

    let diegeticPrompt = state.diegeticPrompt;
    if (this.heartsState && this.heartsState.phase === 'passing') {
      diegeticPrompt = this.formatHeartsPassPrompt(this.heartsState);
    } else if (
      this.goFishSession &&
      state.isHumanTurn &&
      this.goFishSession.getState().phase === 'awaiting_ask' &&
      preview?.canCommit
    ) {
      diegeticPrompt = preview.detailLabel;
    } else if (this.explicitSelectedCardId && preview) {
      diegeticPrompt = preview.canCommit
        ? `${preview.actionLabel} — ${preview.detailLabel}`
        : `${preview.actionLabel}: ${preview.detailLabel}`;
    }

    const nowMs = Date.now();
    if (this.activeBanterSlips.size > 0 && this.lastBanterExpiresAtMs > 0 && nowMs > this.lastBanterExpiresAtMs) {
      this.activeBanterSlips.clear();
    }
    for (const [pid, expMs] of this.activeReactionExpiresAtMs.entries()) {
      if (nowMs > expMs) {
        this.activeReactionExpiresAtMs.delete(pid);
        this.activeReactionPostures.delete(pid);
      }
    }
    if (this.activeSpotlight && nowMs > this.activeSpotlight.expiresAtMs) {
      this.activeSpotlight = null;
    }
    if (
      this.activeFeltGhostSlip &&
      ((this.activeFeltGhostSlip.expiresAtMs !== undefined &&
        nowMs >= this.activeFeltGhostSlip.expiresAtMs) ||
        (this.activeFeltGhostSlip.createdAtMs !== undefined &&
          nowMs - this.activeFeltGhostSlip.createdAtMs >= GHOST_SLIP_TTL_MS))
    ) {
      this.activeFeltGhostSlip = null;
    }

    const suppressHeartsPassBubbles =
      state.gameId === 'hearts' && state.phase === 'passing_cards';
    const currentRivalThinkingPhase = this.getCurrentRivalThinkingPhase(nowMs);
    const thinkingRivalId =
      currentRivalThinkingPhase !== 'idle' ? this.activeDeliberation?.playerId : undefined;
    let speakingSeatId: string | undefined;
    const enrichedRivals: VisualRivalSeat[] = state.rivals.map((rival) => {
      const isDelib = this.activeDeliberation?.playerId === rival.playerId;
      const banterSlip = this.activeBanterSlips.get(rival.playerId);
      const reaction = this.activeReactionPostures.get(rival.playerId);
      const reactionSeq = this.activeReactionSeqs.get(rival.playerId);
      const posture: PartnerDecisionPosture = isDelib
        ? this.activeDeliberation!.posture
        : reaction ?? (banterSlip ? 'speaking' : rival.decisionPosture ?? 'idle');
      // Only render genuine first-person character banter in speech subtitles — never robotic third-person engine action strings!
      // On 'quiet' mode, allow protected high-drama milestone slips through cleanly while silencing routine chatter.
      const resolvedSlip =
        suppressHeartsPassBubbles ||
        !banterSlip ||
        (this.banterFrequency === 'quiet' && !banterSlip.isHighDrama)
          ? undefined
          : {
              headline: this.sanitizeBanterHeadlineForMode(
                banterSlip.headline,
                this.banterMaxLengthMode,
              ),
              detail: banterSlip.detail,
              tone: banterSlip.tone,
              ...(banterSlip.staggerMs !== undefined ? { staggerMs: banterSlip.staggerMs } : {}),
            };
      if (resolvedSlip && !speakingSeatId) {
        speakingSeatId = rival.playerId;
      }
      const seatChips = this.buildSeatRankChipsForPlayer(rival.playerId);
      const prowledBlindSlot =
        this.oldMaidProwl && this.oldMaidProwl.donorId === rival.playerId
          ? this.oldMaidProwl.slotIndex
          : undefined;
      return {
        ...rival,
        decisionPosture: posture,
        thinkingPhase: isDelib ? currentRivalThinkingPhase : 'idle',
        ...(isDelib && this.activeDeliberation?.gestureKind
          ? { thinkingGestureKind: this.activeDeliberation.gestureKind }
          : {}),
        reactionSeq,
        isDeliberatingHeavy: isDelib ? this.activeDeliberation!.isHeavy : false,
        prowledBlindSlot,
        ...seatChips,
        speechSlip: resolvedSlip,
      };
    });

    if (this.activeMicroVictory && nowMs > this.activeMicroVictory.expiresAtMs) {
      this.activeMicroVictory = null;
    }
    if (this.activeCamaraderie && nowMs > this.activeCamaraderie.expiresAtMs) {
      this.activeCamaraderie = null;
    }
    if (this.activeRivalryArc && nowMs > this.activeRivalryArc.expiresAtMs) {
      this.activeRivalryArc = null;
    }
    if (this.activeRivalAction && nowMs > this.activeRivalAction.expiresAtMs) {
      this.activeRivalAction = null;
    }
    if (this.lastCardLandedWatch && nowMs > this.lastCardLandedWatch.expiresAtMs) {
      this.lastCardLandedWatch = null;
    }
    const isHandOrMatchOver = state.phase === 'hand_over' || state.phase === 'match_over';
    let bystanderWatchTarget: BystanderWatchTarget | undefined;
    if (speakingSeatId) {
      bystanderWatchTarget = { seatId: speakingSeatId, eventKind: 'speaking' };
    } else if (this.lastCardLandedWatch && !isHandOrMatchOver) {
      bystanderWatchTarget = {
        seatId: this.lastCardLandedWatch.seatId,
        eventKind: 'card_landed',
      };
    } else if (state.isHumanTurn && !isHandOrMatchOver) {
      bystanderWatchTarget = { seatId: 'human', eventKind: 'human_turn' };
    }

    let pendingGoFishReply: TableSceneVisualState['pendingGoFishReply'];
    let slammableGoFishRanks: Rank[] | undefined;
    let capableGoFishRanks: Rank[] | undefined;
    if (this.goFishSession) {
      const gfSt = this.goFishSession.getState();
      if (gfSt.phase === 'awaiting_human_reply' && gfSt.pendingHumanReply) {
        const matchCnt = gfSt.players[0].hand.filter(
          (c) => c.rank === gfSt.pendingHumanReply!.rank,
        ).length;
        pendingGoFishReply = {
          askerId: gfSt.pendingHumanReply.askerId,
          askerName: gfSt.pendingHumanReply.askerName,
          rank: gfSt.pendingHumanReply.rank,
          matchingCount: matchCnt,
          callHook: Boolean(gfSt.pendingHumanReply.callHook),
          headline: gfSt.bannerHeadline,
        };
      } else if (state.isHumanTurn && gfSt.phase === 'awaiting_ask') {
        const caps = this.goFishSession.getCapableRanksForHuman();
        if (caps.length > 0) capableGoFishRanks = caps;
        if (gfSt.config.interactiveHuman) {
          const minMeld = gfSt.config.rulePreset === 'club' ? 3 : 4;
          const rkMap = new Map<Rank, number>();
          for (const c of gfSt.players[0].hand) {
            rkMap.set(c.rank, (rkMap.get(c.rank) ?? 0) + 1);
          }
          const ready = Array.from(rkMap.entries())
            .filter(([, cnt]) => cnt >= minMeld)
            .map(([rk]) => rk);
          if (ready.length > 0) slammableGoFishRanks = ready;
        }
      }
    }

    const holdablePairs =
      this.oldMaidState && this.oldMaidState.config.manualHumanPairs
        ? getHoldableOldMaidPairs(
            this.oldMaidState.players[0].hand,
            this.oldMaidState.config.mode,
          ).length
        : 0;
    const humanProbedSlot =
      this.oldMaidProwl && this.oldMaidProwl.donorId === 'human'
        ? this.oldMaidProwl.slotIndex
        : undefined;

    const publicVoidSuitsCopy: Record<string, Suit[]> = {};
    for (const [seatId, suits] of Object.entries(this.publicHeartsVoidSuits)) {
      if (suits.length > 0) {
        publicVoidSuitsCopy[seatId] = [...suits];
      }
    }
    const oneCardDangerSeats: string[] =
      this.crazyState && !this.isRoundOrMatchOver()
        ? this.crazyState.players.filter((p) => p.hand.length === 1).map((p) => p.id)
        : [];
    const postHandBroadcastSummary = this.isRoundOrMatchOver()
      ? this.getPostHandBroadcastSummary()
      : null;

    let showdownCards: TableSceneVisualState['showdownCards'] = null;
    if (
      this.ginState &&
      (this.ginState.phase === 'hand_over' || this.ginState.phase === 'match_over')
    ) {
      if (
        this.ginState.showdown &&
        this.ginState.showdown.outcome !== 'wall_draw' &&
        (!this.activeGinShowdownSequence || this.ginShowdownSourceRef !== this.ginState.showdown)
      ) {
        this.buildAndStoreGinShowdownSequence(this.ginState);
      }
      if (this.activeGinShowdownSequence) {
        const seq = this.activeGinShowdownSequence;
        const knockerMeldsWithLayoffs = mergeSortedGinMeldsWithLayoffs(
          seq.knockerMelds,
          seq.defenderLayoffs,
        );
        const knockerMeldIdSet = new Set(knockerMeldsWithLayoffs.flat().map((c) => c.id));
        const defenderMeldsCloned = seq.defenderMelds.map((m) => sortGinMeldCardsForDisplay(m));
        const defenderMeldIdSet = new Set(defenderMeldsCloned.flat().map((c) => c.id));
        const layoffIdSet = new Set(seq.defenderLayoffs.map((l) => l.card.id));
        const knockerDeadwoodCloned = sortSnapshotGinCards(
          seq.knockerDeadwood.filter((c) => !knockerMeldIdSet.has(c.id)),
        );
        const defenderDeadwoodCloned = sortSnapshotGinCards(
          seq.defenderRemainingDeadwood.filter(
            (c) => !layoffIdSet.has(c.id) && !defenderMeldIdSet.has(c.id) && !knockerMeldIdSet.has(c.id),
          ),
        );
        const knockerIsHuman = seq.knockerId === 'human';
        showdownCards = {
          northMelds: knockerIsHuman ? defenderMeldsCloned : knockerMeldsWithLayoffs,
          northDeadwood: knockerIsHuman ? defenderDeadwoodCloned : knockerDeadwoodCloned,
          southMelds: knockerIsHuman ? knockerMeldsWithLayoffs : defenderMeldsCloned,
          southDeadwood: knockerIsHuman ? knockerDeadwoodCloned : defenderDeadwoodCloned,
          layoffCardIds: seq.defenderLayoffs.map((l) => l.card.id),
        };
      }
    }

    const suppressEndedGoFishTransient =
      state.gameId === 'go_fish' &&
      (state.phase === 'hand_over' || state.phase === 'match_over');

    return {
      ...state,
      dimUnplayableCards:
        state.gameId === 'old_maid' ? false : this.highlightLegalMovesEnabled,
      rivals: enrichedRivals,
      humanHand,
      diegeticPrompt,
      hasCustomHandOrder: this.customHandOrder !== null,
      customHandOrder: this.customHandOrder ? [...this.customHandOrder] : undefined,
      selectedCardId: resolvedSelectedCardId,
      selectedActionLabel: preview?.actionLabel,
      previewActionLabel: preview?.actionLabel,
      selectedCardPreview: preview,
      canHoldAndPass: this.canHoldAndPassAfterDraw(),
      holdableOldMaidPairCount: holdablePairs > 0 ? holdablePairs : undefined,
      pendingGoFishReply,
      lastDirectorBeat: this.lastDirectorBeat,
      slammableGoFishRanks,
      capableGoFishRanks,
      activeSpotlightReveal: this.activeSpotlight?.reveal,
      tableTracker: this.buildTableCardsTrackerModel(humanHand),
      humanProbedSlot,
      humanHud: this.buildHumanHudTelemetry(),
      activeBroadcastChyron: this.getPublicBroadcastChyron(),
      feltGhostSlip: suppressEndedGoFishTransient ? null : this.activeFeltGhostSlip,
      postHandBroadcastSummary,
      warSpoilsReveal: this.activeWarSpoilsReveal,
      goFishHandoverBeat: suppressEndedGoFishTransient ? null : this.activeGoFishHandoverBeat,
      ginShowdownSequence: this.activeGinShowdownSequence,
      showdownCards,
      lastCompletedTrick: this.getLastCompletedTrick(),
      oldMaidHoverTension: this.activeOldMaidHoverTension,
      crazyEightsRecycleBeat: this.activeCrazyEightsRecycleBeat,
      oneCardDangerSeats,
      publicVoidSuits: publicVoidSuitsCopy,
      broadcastPacePreset: this.broadcastPacePreset,
      broadcastPaceProfile: this.getBroadcastPaceProfile(),
      broadcastOddsMode: this.broadcastOddsMode,
      rivalThinkingPhase: currentRivalThinkingPhase,
      ...(thinkingRivalId ? { thinkingRivalId } : {}),
      ...(bystanderWatchTarget ? { bystanderWatchTarget } : {}),
      postHumanSettleMs: this.getPostHumanLaydownSettleMs(),
      warChoreography: this.buildCurrentWarChoreography(),
      microVictoryBeat: this.activeMicroVictory?.beat ?? null,
      ...(this.activeCamaraderie && this.activeCamaraderie.reactions.length > 0
        ? { camaraderieReactions: this.activeCamaraderie.reactions.map((r) => ({ ...r })) }
        : {}),
      tableHeat: this.computeCurrentTableHeat(),
      tableHeatTier: this.computeTableHeatTier(),
      pokerStareDown: this.activePokerStareDown ? { ...this.activePokerStareDown } : null,
      rivalryArc: this.activeRivalryArc?.arc ? { ...this.activeRivalryArc.arc } : null,
      rivalAction: this.activeRivalAction?.beat ? { ...this.activeRivalAction.beat } : null,
      ...(this.lastChipTransferEvents.length > 0
        ? { chipTransferEvents: this.lastChipTransferEvents.map((e) => ({ ...e })) }
        : {}),
      ...(this.lastStreetDealEvent
        ? {
            streetDealEvent: {
              ...this.lastStreetDealEvent,
              cards: this.lastStreetDealEvent.cards.map((c) => ({ ...c })),
            },
          }
        : {}),
      ...(this.lastBlackjackShoeDealCount > 0
        ? { blackjackShoeDealCount: this.lastBlackjackShoeDealCount }
        : {}),
    };
  }

  public canHoldAndPassAfterDraw(): boolean {
    return Boolean(
      this.crazyState &&
        this.crazyState.phase === 'playing' &&
        this.crazyState.activePlayerIndex === 0 &&
        this.crazyState.hasDrawnThisTurn,
    );
  }

  public handleHoldAndPassAfterDraw(): StepExecutionResult | null {
    this.beginActionStep();
    const inactive = this.rejectIfInactiveTurn({ target: 'hold_and_pass' });
    if (inactive === null) return null;
    if (!this.crazyState || !this.crazyState.hasDrawnThisTurn) {
      return this.rejectTap('You can only Hold & Pass immediately after drawing a playable card!', {
        target: 'hold_and_pass',
      });
    }
    this.activeCrazyEightsRecycleBeat = null;
    this.clearHint();
    this.clearRejection();
    this.explicitSelectedCardId = undefined;
    this.pushCrazyUndoSnapshot();
    this.crazyState = applyCrazyEightsAction(this.crazyState, {
      type: 'PASS_AFTER_DRAW',
      actorId: 'human',
    });
    return { audioEvents: ['ui_click'], useSurfaceCardSlide: true };
  }

  public canLayOldMaidPairs(): number {
    if (!this.oldMaidState || this.oldMaidState.phase !== 'playing') return 0;
    return getHoldableOldMaidPairs(
      this.oldMaidState.players[0].hand,
      this.oldMaidState.config.mode,
    ).length;
  }

  public handleLayOldMaidPairs(cardIdA?: string, cardIdB?: string): StepExecutionResult | null {
    this.beginActionStep();
    if (!this.oldMaidState || this.oldMaidState.phase !== 'playing') {
      return this.rejectTap('Pair matching is only active in Old Maid!', { target: 'lay_pairs' });
    }
    const wasRoundOver = this.isRoundOrMatchOver();
    const humanWasSafe = Boolean(this.oldMaidState.players[0]?.isSafe);
    const prevPairs = this.oldMaidState.pairStacks.length;
    const prevState = structuredClone(this.oldMaidState);
    const nextState = applyOldMaidAction(this.oldMaidState, {
      type: 'PAIR_HUMAN_CARDS',
      actorId: 'human',
      cardIdA,
      cardIdB,
    });
    const newPairs = nextState.pairStacks.slice(prevPairs);
    if (newPairs.length === 0) {
      return this.rejectTap(
        this.oldMaidState.config.mode === 'classic'
          ? 'Select two matching rank cards to lay a pair!'
          : 'Select two matching rank cards (excluding Q♠) to lay a pair!',
        { target: 'lay_pairs' },
      );
    }
    this.clearHint();
    this.clearRejection();
    this.explicitSelectedCardId = undefined;
    if (this.isStrictAntiXRayMode()) {
      this.clearOldMaidUndoStack();
    } else {
      this.pushOldMaidUndoSnapshot(prevState);
    }
    this.oldMaidState = nextState;
    if (this.pendingOldMaidCpuPick?.donorId === 'human') {
      this.pendingOldMaidCpuPick = null;
    }
    this.setSpotlightReveal(
      {
        actorId: 'human',
        actorName: this.playerName,
        actorCompass: 'south',
        kickerLabel:
          newPairs.length === 1
            ? `${this.playerName.toUpperCase()} • PAIR OF ${getRankPluralLabel(newPairs[0].rank).toUpperCase()}`
            : `${this.playerName.toUpperCase()} • LAID ${newPairs.length} PAIRS (${newPairs.map((p) => getRankShortLabel(p.rank)).join(', ')})`,
        cards: newPairs.slice(0, 2).flatMap((p) => p.cards),
        tone: 'pair',
      },
      1900,
    );
    this.emitFeltGhostSlip({
      kind: 'oldmaid_pair_flash',
      actorId: 'human',
      actorName: this.playerName,
      fromSeat: 'south',
      toSeat: 'table',
      visibleCards: [...newPairs[0].cards],
      faceDownCount: 0,
    });
    this.emitMicroVictoryBeat({
      kind: 'old_maid_pair',
      winnerId: 'human',
      pairRank: newPairs[0].rank,
      cards: [...newPairs[0].cards],
      durationMs: 1100,
    });
    this.emitCamaraderieBeat('old_maid_pair', { winnerId: 'human', durationMs: 1250 });
    for (const pair of newPairs) {
      this.recordHandBroadcastBeat({
        turn: this.oldMaidState.turnNumber,
        actorId: 'human',
        actorName: this.playerName,
        kind: 'pick_pair',
        cards: [...pair.cards],
        summary: `Paired ${getRankPluralLabel(pair.rank)}`,
      });
    }
    const isTerminalHumanLossAfterLay =
      (this.oldMaidState.phase === 'hand_over' || this.oldMaidState.phase === 'match_over') &&
      this.oldMaidState.oldMaidLoserId === 'human';
    const terminalLoserAfterLay =
      (this.oldMaidState.phase === 'hand_over' || this.oldMaidState.phase === 'match_over') &&
      this.oldMaidState.oldMaidLoserId
        ? this.oldMaidState.players.find((p) => p.id === this.oldMaidState!.oldMaidLoserId)
        : undefined;
    const humanEscapedSafeAfterLay =
      !humanWasSafe && Boolean(this.oldMaidState.players[0]?.isSafe);
    if (isTerminalHumanLossAfterLay) {
      const remainingMaid = this.oldMaidState.players[0]?.hand[0];
      this.recordHandBroadcastBeat({
        turn: this.oldMaidState.turnNumber,
        actorId: 'human',
        actorName: this.playerName,
        victimId: 'human',
        victimName: this.playerName,
        kind: 'old_maid_caught',
        cards: remainingMaid ? [remainingMaid] : undefined,
        summary: `${this.playerName} stuck with the Old Maid`,
      });
      this.pushDirectorBeat({
        kind: 'caught_old_maid',
        actorId: 'human',
        actorCompass: 'south',
        cards: remainingMaid ? [{ ...remainingMaid }] : undefined,
        intensity: 'dramatic',
      });
    } else if (terminalLoserAfterLay && !terminalLoserAfterLay.isHuman) {
      const remainingMaid =
        terminalLoserAfterLay.hand.find((c) => c.rank === 12) ?? terminalLoserAfterLay.hand[0];
      this.recordHandBroadcastBeat({
        turn: this.oldMaidState.turnNumber,
        actorId: terminalLoserAfterLay.id,
        actorName: terminalLoserAfterLay.name,
        victimId: terminalLoserAfterLay.id,
        victimName: terminalLoserAfterLay.name,
        kind: 'old_maid_caught',
        cards: remainingMaid ? [{ ...remainingMaid }] : undefined,
        summary: `${shortPartnerName(terminalLoserAfterLay.name)} stuck with the Old Maid`,
      });
    } else if (humanEscapedSafeAfterLay) {
      this.recordHandBroadcastBeat({
        turn: this.oldMaidState.turnNumber,
        actorId: 'human',
        actorName: this.playerName,
        kind: 'player_safe',
        cards: [...newPairs[newPairs.length - 1].cards],
        summary: `${this.playerName} cleared out safe`,
      });
    }
    this.recordOldMaidBluffIfPresent();
    this.maybeEmitCrossGameStakesBeats();
    const rivals = this.getSeatedRivalSummaries();
    if (rivals.length > 0 && !this.isRoundOrMatchOver()) {
      const speaker = rivals[0];
      this.emitTableBanter(
        {
          trigger: 'oldmaid_human_paired',
          speakerId: speaker.playerId,
          speakerMascot: speaker.mascotId,
          targetName: this.playerName,
          rank: newPairs[0].rank,
        },
        false,
        'surprised_jolt',
      );
    }
    if (this.oldMaidState.activePlayerIndex === 0 && this.oldMaidState.donorTell) {
      const tellDonorIdx = this.oldMaidState.players.findIndex(
        (p) => p.id === this.oldMaidState!.donorTell!.donorId,
      );
      const tellDonor = tellDonorIdx >= 0 ? this.oldMaidState.players[tellDonorIdx] : undefined;
      if (tellDonor) {
        this.pushDirectorBeat({
          kind: 'old_maid_hover_tell',
          actorId: tellDonor.id,
          actorCompass: resolveSeatCompass(tellDonorIdx, this.oldMaidState.players.length as 2 | 3 | 4),
          mascotId: tellDonor.mascotId,
          intensity: 'normal',
        });
      }
    }
    this.maybeEmitEndOfHandBanterAndBeat(wasRoundOver);
    const flights: CardFlightSpec[] = [];
    newPairs.forEach((ps, pIdx) => {
      ps.cards.forEach((pc, cIdx) => {
        flights.push({
          card: pc,
          faceUp: true,
          startFaceUp: true,
          from: 'human',
          to: { tableStackId: ps.id },
          delayMs: pIdx * 110 + cIdx * 32,
          durationMs: 420,
          holdDestinationUntilLand: true,
        });
      });
    });
    return {
      audioEvents: this.drainBanterChimes(
        isTerminalHumanLossAfterLay ? ['hook_miss'] : ['book_thump', 'trio_chime'],
      ),
      useSurfaceCardSlap: true,
      flights,
      directorBeats: this.drainDirectorBeats(),
      recommendedDwellMs: 680,
    };
  }

  public handleGoFishHumanReply(): StepExecutionResult | null {
    this.beginActionStep();
    if (!this.goFishSession || this.goFishSession.getState().phase !== 'awaiting_human_reply') {
      return this.rejectTap('No rival ask is waiting on your reply right now!', {
        target: 'gofish_reply',
      });
    }
    const wasRoundOver = this.isRoundOrMatchOver();
    this.clearHint();
    this.clearRejection();
    this.explicitSelectedCardId = undefined;
    const preSt = this.goFishSession.getState();
    const pending = preSt.pendingHumanReply!;
    const prevMeldsLen = preSt.melds.length;
    const step = this.goFishSession.replyToCpuAsk();
    if (this.isStrictAntiXRayMode()) {
      this.goFishStrictUndoLocked = true;
    }
    this.syncGoFishSelections();
    const postSt = this.goFishSession.getState();
    if (postSt.phase === 'hand_over' || postSt.phase === 'match_over') {
      this.goFishBroadcastUndoStack = [];
    }
    if (postSt.phase === 'awaiting_pond_tap' && !postSt.players[postSt.activePlayerIndex]?.isHuman) {
      this.lastGoFishCpuAskHadHook = Boolean(pending.callHook);
    }
    const newMelds = postSt.melds.slice(prevMeldsLen);
    const hitEv = step.newEvents.find((e) => e.kind === 'ask_hit');
    const fishEv = step.newEvents.find((e) => e.kind === 'fish_draw');
    const wishEv = step.newEvents.find((e) => e.kind === 'fished_wish');
    const hookWinEv = step.newEvents.find((e) => e.kind === 'hook_win');
    const hookLossEv = step.newEvents.find((e) => e.kind === 'hook_loss');
    const cleanOutEv = step.newEvents.find((e) => e.kind === 'clean_out');
    const askerIdx = Math.max(0, postSt.players.findIndex((p) => p.id === pending.askerId));
    const asker = postSt.players[askerIdx];
    const askerCompass = resolveSeatCompass(askerIdx, postSt.players.length as 2 | 3);

    const audioEvents: AudioEventId[] = [];
    if (newMelds.length > 0 || step.newEvents.some((e) => e.kind === 'trio_meld' || e.kind === 'book_meld')) {
      audioEvents.push('book_thump', 'trio_chime');
    }
    if (hookWinEv) audioEvents.push('hook_win');
    if (hookLossEv) audioEvents.push('hook_miss');
    if (wishEv && !audioEvents.includes('trio_chime')) audioEvents.push('trio_chime');
    if (cleanOutEv && !audioEvents.includes('cap_fanfare')) audioEvents.push('cap_fanfare');
    if (fishEv) {
      audioEvents.push('card_slide');
      if (resolveWorldId(this.config.worldId) === 'aquarium_slate') {
        audioEvents.push('pond_splash');
      }
    }

    const isGoFishEndedAfterReply =
      postSt.phase === 'hand_over' || postSt.phase === 'match_over';
    if (hitEv) {
      const stealCnt = this.banterEngine.recordSteal(pending.askerId, 'human');
      this.triggerPartnerReaction(pending.askerId, 'celebrate_nod', 2100);
      if (isGoFishEndedAfterReply) {
        this.activeGoFishHandoverBeat = null;
        this.activeFeltGhostSlip = null;
      } else {
        this.activeGoFishHandoverBeat = {
          askerId: pending.askerId,
          askerName: pending.askerName,
          targetId: 'human',
          targetName: this.playerName,
          rank: pending.rank,
          cards: (hitEv.cardsMoved ?? []).map((c) => ({ ...c })),
          staggerMs: 130,
          wasHookArmed: Boolean(pending.callHook),
          caughtOnTheLine: false,
        };
        this.emitFeltGhostSlip({
          kind: 'gofish_handover',
          actorId: pending.askerId,
          actorName: pending.askerName,
          fromSeat: 'south',
          toSeat: askerCompass,
          visibleCards: hitEv.cardsMoved ?? [],
          faceDownCount: 0,
        });
      }
      if (newMelds.length > 0) {
        const lm = newMelds[newMelds.length - 1];
        this.setSpotlightReveal(
          {
            actorId: pending.askerId,
            actorName: pending.askerName,
            actorCompass: askerCompass,
            kickerLabel: `${pending.askerName.toUpperCase()} • ${lm.kind === 'book' ? 'BOOK' : 'TRIO'} OF ${getRankPluralLabel(lm.rank).toUpperCase()}`,
            cards: lm.cards,
            tone: 'book',
          },
          2400,
        );
      } else if (hitEv.cardsMoved && hitEv.cardsMoved.length > 0) {
        this.setSpotlightReveal(
          {
            actorId: pending.askerId,
            actorName: pending.askerName,
            actorCompass: askerCompass,
            kickerLabel: `${pending.askerName.toUpperCase()} TOOK ${getRankPluralLabel(pending.rank).toUpperCase()} FROM ${this.playerName.toUpperCase()}`,
            cards: hitEv.cardsMoved,
            tone: 'transfer',
          },
          2200,
        );
      }
      if (asker?.mascotId) {
        const hitTrigger: BanterTrigger =
          pending.callHook || hookWinEv
            ? 'go_fish_hook_hit'
            : newMelds.length > 0
              ? 'gofish_book_slammed'
              : 'gofish_ask_hit_human';
        if (hitTrigger !== 'gofish_ask_hit_human' || !this.isRoundOrMatchOver()) {
          this.emitTableBanter(
            {
              trigger: hitTrigger,
              speakerId: asker.id,
              speakerMascot: asker.mascotId,
              targetName: this.playerName,
              rank: hitTrigger === 'go_fish_hook_hit' ? pending.rank : newMelds[0]?.rank ?? pending.rank,
              grudgeCount: stealCnt,
            },
            true,
            'celebrate_nod',
          );
        }
      }
      this.pushDirectorBeat({
        kind: newMelds.length > 0 || hookWinEv ? 'big_score_or_book' : 'rival_draw',
        phase: 'resolve',
        actorId: pending.askerId,
        actorCompass: askerCompass,
        mascotId: asker?.mascotId,
        cards: hitEv.cardsMoved ? hitEv.cardsMoved.map((c) => ({ ...c })) : undefined,
        intensity: newMelds.length > 0 || hookWinEv ? 'dramatic' : 'normal',
      });
      if (!this.emitGoFishBookMicroVictory(newMelds, 'human')) {
        this.emitCamaraderieBeat('go_fish_catch', {
          winnerId: pending.askerId,
          victimId: 'human',
          durationMs: 1250,
        });
      }
    } else {
      this.triggerPartnerReaction(pending.askerId, wishEv ? 'surprised_jolt' : 'caught_groan', 1900);
      if (wishEv && !isGoFishEndedAfterReply) {
        const wishCards = fishEv?.cardsMoved ?? wishEv.cardsMoved ?? [];
        this.activeGoFishHandoverBeat = {
          askerId: pending.askerId,
          askerName: pending.askerName,
          targetId: 'pond',
          targetName: 'Pond',
          rank: wishCards[0]?.rank ?? pending.rank,
          cards: wishCards.map((c) => ({ ...c })),
          staggerMs: 130,
          wasHookArmed: Boolean(pending.callHook),
          caughtOnTheLine: true,
        };
      } else {
        this.activeGoFishHandoverBeat = null;
      }
      if (fishEv && !isGoFishEndedAfterReply) {
        this.emitFeltGhostSlip({
          kind: 'gofish_pond_refill',
          actorId: pending.askerId,
          actorName: pending.askerName,
          fromSeat: 'pond',
          toSeat: askerCompass,
          visibleCards: [],
          faceDownCount: Math.max(1, fishEv.cardsMoved?.length ?? 1),
        });
      } else if (isGoFishEndedAfterReply) {
        this.activeFeltGhostSlip = null;
      }
      if (newMelds.length > 0) {
        const lm = newMelds[newMelds.length - 1];
        this.emitGoFishBookMicroVictory(newMelds);
        this.setSpotlightReveal(
          {
            actorId: pending.askerId,
            actorName: pending.askerName,
            actorCompass: askerCompass,
            kickerLabel: `${pending.askerName.toUpperCase()} • ${lm.kind === 'book' ? 'BOOK' : 'TRIO'} OF ${getRankPluralLabel(lm.rank).toUpperCase()}`,
            cards: lm.cards,
            tone: 'book',
          },
          2400,
        );
      }
      if (asker?.mascotId) {
        const missTrigger: BanterTrigger =
          newMelds.length > 0
            ? 'gofish_book_slammed'
            : wishEv
              ? 'gofish_caught_on_line'
              : hookLossEv || pending.callHook
                ? 'go_fish_hook_miss'
                : 'gofish_miss_pond';
        if (missTrigger !== 'gofish_miss_pond' || !this.isRoundOrMatchOver()) {
          this.emitTableBanter(
            {
              trigger: missTrigger,
              speakerId: asker.id,
              speakerMascot: asker.mascotId,
              targetName: this.playerName,
              rank: newMelds[0]?.rank ?? pending.rank,
              maxLengthMode: wishEv && newMelds.length === 0 ? 'air_pocket' : undefined,
            },
            Boolean(newMelds.length > 0 || hookLossEv || pending.callHook || wishEv),
            newMelds.length > 0 || wishEv ? 'celebrate_nod' : 'caught_groan',
          );
        }
      }
      if (wishEv) {
        const wishCards = fishEv?.cardsMoved ?? wishEv.cardsMoved ?? [];
        const wishRank = wishCards[0]?.rank ?? pending.rank;
        this.emitCamaraderieBeat('go_fish_wish', {
          winnerId: pending.askerId,
          victimId: 'human',
          durationMs: 1400,
        });
        this.setActiveRivalryArc(
          {
            kind: 'go_fish_caught_on_line',
            actorId: pending.askerId,
            count: 1,
            label: `${shortPartnerName(pending.askerName)} fished ${getRankPluralLabel(wishRank)}!`,
          },
          2600,
        );
        this.pushDirectorBeat({
          kind: 'gofish_caught_on_line',
          phase: 'post_reveal',
          actorId: pending.askerId,
          actorCompass: askerCompass,
          mascotId: asker?.mascotId,
          cards: wishCards.length > 0 ? wishCards.map((c) => ({ ...c })) : undefined,
          intensity: 'dramatic',
          label: 'Caught on the Line!',
        });
        this.pushDirectorBeat({
          kind: 'go_fish_wish',
          phase: 'post_reveal',
          actorId: pending.askerId,
          actorCompass: askerCompass,
          mascotId: asker?.mascotId,
          intensity: 'dramatic',
        });
      } else if (hookLossEv) {
        this.emitCamaraderieBeat('go_fish_hook_busted', {
          winnerId: 'human',
          victimId: pending.askerId,
          durationMs: 1450,
        });
        this.setActiveRivalryArc(
          {
            kind: 'go_fish_hook_busted',
            actorId: 'human',
            targetId: pending.askerId,
            count: 20,
            label: 'HOOK ×2 BUSTED! -20 PTS',
          },
          2800,
        );
        if (fishEv) {
          this.pushDirectorBeat({
            kind: 'rival_draw',
            phase: 'resolve',
            actorId: pending.askerId,
            actorCompass: askerCompass,
            mascotId: asker?.mascotId,
            intensity: 'normal',
          });
        }
      } else if (fishEv) {
        this.pushDirectorBeat({
          kind: 'rival_draw',
          phase: 'resolve',
          actorId: pending.askerId,
          actorCompass: askerCompass,
          mascotId: asker?.mascotId,
          intensity: 'normal',
        });
      }
    }

    const flights: CardFlightSpec[] = [];
    if (hitEv?.cardsMoved) {
      hitEv.cardsMoved.forEach((mc, idx) => {
        flights.push({
          card: mc,
          faceUp: true,
          startFaceUp: true,
          from: 'human',
          to: { rivalId: pending.askerId },
          delayMs: idx * 90,
          durationMs: 500,
          holdDestinationUntilLand: true,
        });
      });
    } else if (fishEv?.cardsMoved?.[0]) {
      flights.push({
        card: fishEv.cardsMoved[0],
        faceUp: false,
        startFaceUp: false,
        from: 'pond',
        to: { rivalId: pending.askerId },
        durationMs: 500,
        holdDestinationUntilLand: true,
      });
    }
    newMelds.forEach((m, mIdx) => {
      m.cards.forEach((mc, cIdx) => {
        flights.push({
          card: mc,
          faceUp: true,
          startFaceUp: false,
          from: { rivalId: pending.askerId },
          to: { tableStackId: m.id },
          delayMs: 520 + mIdx * 120 + cIdx * 32,
          durationMs: 420,
          holdDestinationUntilLand: true,
        });
      });
    });

    this.collectGoFishRefillEffects(
      step.newEvents,
      postSt,
      flights,
      audioEvents,
      flights.length > 0 ? 520 : 80,
    );
    this.recordGoFishStepTelemetry(step.newEvents, postSt);
    this.maybeEmitCrossGameStakesBeats();
    this.maybeEmitEndOfHandBanterAndBeat(wasRoundOver);

    return {
      audioEvents: this.drainBanterChimes(audioEvents),
      useSurfaceCardSlap: Boolean(hitEv),
      useSurfaceCardSlide: !hitEv,
      flights: flights.length > 0 ? flights : undefined,
      directorBeats: this.drainDirectorBeats(),
      recommendedDwellMs: newMelds.length > 0 ? 1320 : 1020,
    };
  }

  public handleGoFishSlamMeld(rank?: Rank): StepExecutionResult | null {
    this.beginActionStep();
    const inactive = this.rejectIfInactiveTurn({ target: 'hand' });
    if (inactive === null) return null;
    if (!this.goFishSession || this.goFishSession.getState().phase !== 'awaiting_ask') {
      return this.rejectTap('You can only slam a completed set on your Ask turn!', {
        target: 'slam_meld',
      });
    }
    const wasRoundOver = this.isRoundOrMatchOver();
    this.clearHint();
    this.clearRejection();
    this.activeGoFishHandoverBeat = null;
    const preBroadcastSnap = this.captureBroadcastUndoSnapshot();
    const prevMeldsLen = this.goFishSession.getState().melds.length;
    const step = this.goFishSession.slamHumanMeld(rank);
    if (
      this.isStrictAntiXRayMode() &&
      (step.newEvents.some((e) => e.kind === 'refill') || this.isCpuTurn())
    ) {
      this.goFishStrictUndoLocked = true;
    }
    this.syncGoFishSelections();
    const postSt = this.goFishSession.getState();
    const newMelds = postSt.melds.slice(prevMeldsLen);
    if (newMelds.length === 0) {
      return this.rejectTap(
        postSt.config.rulePreset === 'club'
          ? 'Collect 3 matching cards to slam a Trio!'
          : 'Collect 4 matching cards to lay a Book!',
        {
          target: 'slam_meld',
        },
      );
    }
    const slamLocksUndo =
      postSt.phase === 'hand_over' ||
      postSt.phase === 'match_over' ||
      (step.newEvents.some((e) => e.kind === 'refill') && this.isStrictAntiXRayMode());
    if (slamLocksUndo) {
      this.goFishBroadcastUndoStack = [];
    } else {
      this.goFishBroadcastUndoStack.push(preBroadcastSnap);
    }
    const lastMeld = newMelds[newMelds.length - 1];
    const isFullBook =
      lastMeld.kind === 'book' || lastMeld.cards.length >= 4 || Boolean(lastMeld.cappedById);
    const isClub = postSt.config.rulePreset === 'club';
    this.setSpotlightReveal(
      {
        actorId: 'human',
        actorName: this.playerName,
        actorCompass: 'south',
        kickerLabel: `${this.playerName.toUpperCase()} • ${isFullBook ? 'BOOK' : 'TRIO'} OF ${getRankPluralLabel(lastMeld.rank).toUpperCase()}`,
        detailLabel: isClub ? `+${lastMeld.pointsAwarded} pts` : '+1 Book',
        cards: lastMeld.cards,
        tone: 'book',
      },
      2000,
    );
    const rivals = this.getSeatedRivalSummaries();
    if (rivals.length > 0 && !this.isRoundOrMatchOver()) {
      this.emitTableBanter(
        {
          trigger: 'gofish_human_meld',
          speakerId: rivals[0].playerId,
          speakerMascot: rivals[0].mascotId,
          targetName: this.playerName,
          rank: lastMeld.rank,
        },
        true,
        'surprised_jolt',
      );
    }
    this.pushDirectorBeat({
      kind: 'big_score_or_book',
      actorId: 'human',
      actorCompass: 'south',
      cards: lastMeld.cards.map((c) => ({ ...c })),
      pointsDelta: lastMeld.pointsAwarded,
      intensity: 'dramatic',
    });
    this.emitGoFishBookMicroVictory(newMelds);

    const audioEvents: AudioEventId[] = isFullBook
      ? ['book_thump', 'cap_fanfare']
      : ['book_thump', 'trio_chime'];
    if (step.newEvents.some((e) => e.kind === 'clean_out') && !audioEvents.includes('cap_fanfare')) {
      audioEvents.push('cap_fanfare');
    }
    const flights: CardFlightSpec[] = [];
    newMelds.forEach((m, mIdx) => {
      m.cards.forEach((mc, cIdx) => {
        flights.push({
          card: mc,
          faceUp: true,
          startFaceUp: true,
          from: 'human',
          to: { tableStackId: m.id },
          delayMs: mIdx * 120 + cIdx * 32,
          durationMs: 420,
          holdDestinationUntilLand: true,
        });
      });
    });
    this.collectGoFishRefillEffects(step.newEvents, postSt, flights, audioEvents, 460);
    this.recordGoFishStepTelemetry(step.newEvents, postSt);
    this.maybeEmitCrossGameStakesBeats();
    this.maybeEmitEndOfHandBanterAndBeat(wasRoundOver);

    return {
      audioEvents: this.drainBanterChimes(audioEvents),
      useSurfaceCardSlap: true,
      flights,
      directorBeats: this.drainDirectorBeats(),
      recommendedDwellMs: 1080,
    };
  }

  // ==========================================================================
  // 1-TAP CLAIM REMAINING TRICKS (TRAM) IN HEARTS
  // ==========================================================================
  public canClaimRemainingTricks(): boolean {
    if (!this.heartsState || this.isRoundOrMatchOver() || this.isCpuTurn()) return false;
    return canClaimRemainingHeartsTricks(this.heartsState, 0);
  }

  public claimRemainingTricks(): StepExecutionResult | null {
    this.beginActionStep();
    const inactive = this.rejectIfInactiveTurn({ target: 'tram' });
    if (inactive === null) return null;

    if (!this.heartsState) {
      return this.rejectTap('Claim Remaining Tricks (TRAM) is only available in Hearts!', {
        target: 'tram',
      });
    }
    if (this.heartsState.phase === 'passing') {
      return this.rejectTap('Complete the Pass-3 card exchange before claiming tricks!', {
        target: 'tram',
      });
    }
    if (!canClaimRemainingHeartsTricks(this.heartsState, 0)) {
      const reason =
        this.heartsState.currentTrick.length > 0
          ? 'Can only claim remaining tricks (TRAM) when leading a fresh trick!'
          : 'Cannot claim remaining tricks yet — rivals can still overtake one of your cards!';
      return this.rejectTap(reason, { target: 'tram' });
    }

    const wasRoundOver = this.isRoundOrMatchOver();
    this.clearHint();
    this.clearRejection();
    this.explicitSelectedCardId = undefined;
    this.clearHeartsUndoStack();
    const heartsBrokenBefore = this.heartsState.heartsBroken;
    this.heartsJustBrokenThisBeat = false;
    const prevTrickNum = this.heartsState.trickNumber;
    this.heartsState = applyHeartsAction(this.heartsState, {
      type: 'CLAIM_REMAINING_TRICKS',
      seatIndex: 0,
    });
    this.heartsJustBrokenThisBeat = !heartsBrokenBefore && this.heartsState.heartsBroken;
    const hold = this.buildCompletedTrickHoldFromLast(prevTrickNum);
    this.activeCompletedTrickHold = hold;
    if (hold) {
      this.recordHeartsPlayTelemetry(
        0,
        this.heartsState.players[0],
        hold.winningCard,
        undefined,
        prevTrickNum,
        hold,
      );
    }
    if (this.heartsState.moonShooterId) {
      const shooterIdx = Math.max(
        0,
        this.heartsState.players.findIndex((p) => p.id === this.heartsState!.moonShooterId),
      );
      const shooter = this.heartsState.players[shooterIdx];
      this.pushDirectorBeat({
        kind: 'shoot_the_moon',
        phase: 'post_reveal',
        actorId: shooter?.id,
        actorCompass: resolveSeatCompass(shooterIdx, 4),
        mascotId: shooter?.mascotId,
        pointsDelta: 26,
        intensity: 'dramatic',
        bystanderReactions: this.buildDramaticBystanderReactions(
          shooter ? [shooter.id] : [],
          'moon_threat',
        ),
      });
    }
    this.maybeEmitEndOfHandBanterAndBeat(wasRoundOver);

    return {
      audioEvents: this.drainBanterChimes(['book_thump', 'cap_fanfare']),
      useSurfaceCardSlap: true,
      completedTrickHold: hold,
      directorBeats: this.drainDirectorBeats(),
      recommendedDwellMs: hold ? hold.recommendedDwellMs : 700,
    };
  }

  // ==========================================================================
  // MULTI-BEAT HEARTS TRICK DWELL & CLASSIC WAR SHOWDOWN PACING
  // ==========================================================================
  public getCompletedTrickHold(): CompletedTrickHold | undefined {
    return this.activeCompletedTrickHold;
  }

  public clearCompletedTrickHold(): void {
    this.activeCompletedTrickHold = undefined;
  }

  private buildCompletedTrickHoldFromLast(trickNumber: number): CompletedTrickHold | undefined {
    if (!this.heartsState?.lastCompletedTrick) return undefined;
    const st = this.heartsState;
    const last = st.lastCompletedTrick!;
    const winnerSeatIndex = Math.max(
      0,
      st.players.findIndex((p) => p.id === last.winnerId),
    );
    const winner = st.players[winnerSeatIndex];
    const winnerCompass = resolveSeatCompass(winnerSeatIndex, 4);

    const plays: CompletedTrickPlayCard[] = last.plays.map((tp: HeartsTrickPlay) => ({
      seatIndex: tp.seatIndex,
      compass: resolveSeatCompass(tp.seatIndex, 4),
      playerId: tp.playerId,
      playerName: st.players[tp.seatIndex]?.name ?? 'Rival',
      card: { ...tp.card },
      isWinningCard: tp.seatIndex === winnerSeatIndex,
    }));
    const winningPlay = plays.find((p) => p.isWinningCard) ?? plays[0];
    const rawPenaltyPoints = plays.reduce((s, p) => s + getRawHeartPenaltyPoints(p.card), 0);
    const hasQueenOfSpades = plays.some((p) => p.card.id === QUEEN_OF_SPADES_ID);
    const hasJackOfDiamonds =
      st.config.mode === 'jack_diamonds' &&
      plays.some((p) => p.card.id === JACK_OF_DIAMONDS_ID);

    return {
      trickNumber,
      plays,
      cardIds: plays.map((p) => p.card.id),
      winnerId: winner.id,
      winnerName: winner.name,
      winnerSeatIndex,
      winnerCompass,
      winningCard: { ...winningPlay.card },
      pointsInTrick: last.pointsInTrick,
      rawPenaltyPoints,
      hasQueenOfSpades,
      hasJackOfDiamonds,
      recommendedDwellMs: hasQueenOfSpades ? 1650 : 1320,
    };
  }

  public getWarTieStage(): WarTieStageState | undefined {
    return this.activeWarTieStage;
  }

  public collectWarPotToWonPile(): boolean {
    if (!this.warState) return false;
    if (this.warState.phase === 'in_war_tie') return false;
    this.warPotCollectPending = false;
    this.warPotCleared = true;
    if (this.activeWarTieStage?.stage === 'war_resolved') {
      this.activeWarTieStage = undefined;
      this.activeWarSpoilsReveal = null;
      this.activeWarResolvedChoreography = null;
    }
    return true;
  }

  public clearWarTieStage(): void {
    if (this.activeWarTieStage?.stage === 'war_resolved' || this.warPotCollectPending) {
      this.collectWarPotToWonPile();
    }
  }

  private buildInteractiveWarTieStage(st: WarState): WarTieStageState {
    let lastFaceUpIdx = -1;
    for (let i = st.pot.length - 1; i >= 0; i -= 1) {
      if (st.pot[i].faceUp) {
        lastFaceUpIdx = i;
        break;
      }
    }
    const tieStartIdx =
      lastFaceUpIdx >= 1 && st.pot[lastFaceUpIdx - 1]?.faceUp
        ? lastFaceUpIdx - 1
        : Math.max(0, lastFaceUpIdx);
    const tieEndIdx = lastFaceUpIdx >= 0 ? lastFaceUpIdx : -1;

    const priorEntries = st.pot.slice(0, tieStartIdx);
    const tiedEntries = tieEndIdx >= tieStartIdx ? st.pot.slice(tieStartIdx, tieEndIdx + 1) : [];
    const currentBurnEntries = tieEndIdx >= 0 ? st.pot.slice(tieEndIdx + 1) : [];
    const hBurns = currentBurnEntries.filter((e) => !e.faceUp && e.ownerId === 'human');
    const cBurns = currentBurnEntries.filter((e) => !e.faceUp && e.ownerId !== 'human');
    const laidPairs = Math.max(hBurns.length, cBurns.length, st.warStakesLaidCount);
    const required = Math.max(0, st.warRequiredBurnCount);
    const laid = Math.max(0, Math.min(required, st.warStakesLaidCount));
    const tiedRank = tiedEntries[0]?.card.rank ?? st.lastDuel?.humanCard.rank ?? 14;

    const beats: WarTieBeatCard[] = [];
    priorEntries.forEach((entry, idx) => {
      beats.push({
        id: `war-prev-${idx}-${entry.card.id}`,
        ownerId: entry.ownerId,
        ownerCompass: entry.ownerId === 'human' ? 'south' : 'north',
        card: { ...entry.card },
        faceUp: entry.faceUp,
        beatIndex: 0,
        beatLabel: 'TIE!',
        revealDelayMs: 0,
      });
    });

    tiedEntries.forEach((entry, idx) => {
      beats.push({
        id: `war-tie-${st.warDepth}-${idx}-${entry.card.id}`,
        ownerId: entry.ownerId,
        ownerCompass: entry.ownerId === 'human' ? 'south' : 'north',
        card: { ...entry.card },
        faceUp: true,
        beatIndex: 0,
        beatLabel: 'TIE!',
        revealDelayMs: 0,
      });
    });

    for (let b = 0; b < laidPairs; b += 1) {
      const label = String(Math.min(3, b + 1)) as '1' | '2' | '3';
      if (hBurns[b]) {
        beats.push({
          id: `war-burn-h-${st.warDepth}-${b}-${hBurns[b].card.id}`,
          ownerId: 'human',
          ownerCompass: 'south',
          card: { ...hBurns[b].card },
          faceUp: false,
          beatIndex: b + 1,
          beatLabel: label,
          revealDelayMs: 0,
        });
      }
      if (cBurns[b]) {
        beats.push({
          id: `war-burn-c-${st.warDepth}-${b}-${cBurns[b].card.id}`,
          ownerId: cBurns[b].ownerId,
          ownerCompass: 'north',
          card: { ...cBurns[b].card },
          faceUp: false,
          beatIndex: b + 1,
          beatLabel: label,
          revealDelayMs: 0,
        });
      }
    }

    const totalSteps = required + 1;
    let stage: WarTieStagePhase;
    let stepIndex: number;
    let chantLabel: string;
    if (laid >= required) {
      stage = 'awaiting_champion';
      stepIndex = totalSteps;
      chantLabel = 'FLIP FOR WAR!';
    } else if (laid === 0) {
      stage = 'tie_clash';
      stepIndex = 0;
      chantLabel =
        required === 1 ? 'WAR! LAY 1 CARD — FLIP!' : 'WAR! 1 — 2 — 3 — FLIP!';
    } else {
      const stageMap: Record<number, WarTieStagePhase> = {
        1: 'burn_1',
        2: 'burn_2',
        3: 'burn_3',
      };
      stage = stageMap[laid] ?? 'burn_3';
      stepIndex = laid;
      chantLabel = `${laid} DOWN — TAP FOR ${laid + 1} OF ${required}!`;
    }

    return {
      active: true,
      warDepth: st.warDepth,
      stage,
      stepIndex,
      totalSteps,
      totalBurnPairs: required,
      visibleBurnPairs: laid,
      chantLabel,
      potSizeAtStake: st.pot.length + 2,
      tiedRankLabel: getRankPluralLabel(tiedRank),
      beats,
      cardIds: beats.map((b) => b.card.id),
      recommendedStepMs: 260,
      interactiveStepByStep: true,
      warStakesLaidCount: laid,
      warRequiredBurnCount: required,
    };
  }

  public advanceWarTieStage(): WarTieStageState | undefined {
    if (
      this.warState?.phase === 'in_war_tie' &&
      this.warState.warStakesLaidCount < this.warState.warRequiredBurnCount
    ) {
      this.warState = advanceWarStakeStep(this.warState);
      this.activeWarTieStage = this.buildInteractiveWarTieStage(this.warState);
      return this.activeWarTieStage;
    }
    if (!this.activeWarTieStage || !this.activeWarTieStage.active) return undefined;
    const cur = this.activeWarTieStage;
    if (cur.stage === 'awaiting_champion' || cur.stage === 'war_resolved' || cur.stage === 'idle') {
      return cur;
    }

    const nextStep = cur.stepIndex + 1;
    if (nextStep <= cur.totalBurnPairs) {
      const stageMap: Record<number, WarTieStagePhase> = {
        1: 'burn_1',
        2: 'burn_2',
        3: 'burn_3',
      };
      const nextStage = stageMap[nextStep] ?? 'burn_3';
      const chant =
        nextStep < cur.totalBurnPairs ? `${nextStep}!` : `${nextStep} — FLIP!`;
      this.activeWarTieStage = {
        ...cur,
        stage: nextStage,
        stepIndex: nextStep,
        visibleBurnPairs: nextStep,
        chantLabel: chant,
      };
      return this.activeWarTieStage;
    }

    this.activeWarTieStage = {
      ...cur,
      stage: 'awaiting_champion',
      stepIndex: cur.totalSteps,
      visibleBurnPairs: cur.totalBurnPairs,
      chantLabel: 'FLIP WAR CHAMPION!',
    };
    return this.activeWarTieStage;
  }

  private buildWarTieStageFromPot(
    prevPotLen: number,
    st: WarState,
  ): WarTieStageState {
    const newSlice = st.pot.slice(prevPotLen);
    const tied = newSlice.filter((e) => e.faceUp);
    const hBurns = newSlice.filter((e) => !e.faceUp && e.ownerId === 'human');
    const cBurns = newSlice.filter((e) => !e.faceUp && e.ownerId !== 'human');
    const totalBurnPairs = Math.max(hBurns.length, cBurns.length);
    const tiedRank = tied[0]?.card.rank ?? st.lastDuel?.humanCard.rank ?? 14;

    const beats: WarTieBeatCard[] = [];
    // Prior staked pot entries (in double/triple War) have delay 0
    st.pot.slice(0, prevPotLen).forEach((entry, idx) => {
      beats.push({
        id: `war-prev-${idx}-${entry.card.id}`,
        ownerId: entry.ownerId,
        ownerCompass: entry.ownerId === 'human' ? 'south' : 'north',
        card: { ...entry.card },
        faceUp: entry.faceUp,
        beatIndex: 0,
        beatLabel: 'TIE!',
        revealDelayMs: 0,
      });
    });

    tied.forEach((entry, idx) => {
      beats.push({
        id: `war-tie-${st.warDepth}-${idx}-${entry.card.id}`,
        ownerId: entry.ownerId,
        ownerCompass: entry.ownerId === 'human' ? 'south' : 'north',
        card: { ...entry.card },
        faceUp: true,
        beatIndex: 0,
        beatLabel: 'TIE!',
        revealDelayMs: 0,
      });
    });

    for (let b = 0; b < totalBurnPairs; b += 1) {
      const label = String(Math.min(3, b + 1)) as '1' | '2' | '3';
      const delayMs = (b + 1) * 220;
      if (hBurns[b]) {
        beats.push({
          id: `war-burn-h-${st.warDepth}-${b}-${hBurns[b].card.id}`,
          ownerId: 'human',
          ownerCompass: 'south',
          card: { ...hBurns[b].card },
          faceUp: false,
          beatIndex: b + 1,
          beatLabel: label,
          revealDelayMs: delayMs,
        });
      }
      if (cBurns[b]) {
        beats.push({
          id: `war-burn-c-${st.warDepth}-${b}-${cBurns[b].card.id}`,
          ownerId: cBurns[b].ownerId,
          ownerCompass: 'north',
          card: { ...cBurns[b].card },
          faceUp: false,
          beatIndex: b + 1,
          beatLabel: label,
          revealDelayMs: delayMs,
        });
      }
    }

    return {
      active: true,
      warDepth: st.warDepth,
      stage: 'tie_clash',
      stepIndex: 0,
      totalSteps: totalBurnPairs + 1,
      totalBurnPairs,
      visibleBurnPairs: 0,
      chantLabel: 'WAR! 1 — 2 — 3 — FLIP!',
      potSizeAtStake: st.pot.length + 2,
      tiedRankLabel: getRankPluralLabel(tiedRank),
      beats,
      cardIds: beats.map((b) => b.card.id),
      recommendedStepMs: 220,
    };
  }

  private restoreWarTieStageAfterUndo(st: WarState): WarTieStageState {
    if (st.warRequiredBurnCount > 0 || st.warStakesLaidCount > 0) {
      return this.buildInteractiveWarTieStage(st);
    }
    let lastFaceUpIdx = -1;
    for (let i = st.pot.length - 1; i >= 0; i -= 1) {
      if (st.pot[i].faceUp) {
        lastFaceUpIdx = i;
        break;
      }
    }
    const latestTieStartIdx =
      lastFaceUpIdx >= 1 && st.pot[lastFaceUpIdx - 1]?.faceUp
        ? lastFaceUpIdx - 1
        : Math.max(0, lastFaceUpIdx);
    const base = this.buildWarTieStageFromPot(latestTieStartIdx, st);
    return {
      ...base,
      stage: 'awaiting_champion',
      stepIndex: base.totalSteps,
      visibleBurnPairs: base.totalBurnPairs,
      chantLabel: 'FLIP WAR CHAMPION!',
      interactiveStepByStep: true,
      warStakesLaidCount: st.warStakesLaidCount,
      warRequiredBurnCount: st.warRequiredBurnCount,
    };
  }

  private buildWarResolvedStage(
    prevPot: readonly WarPotEntry[],
    prevWarDepth: number,
    st: WarState,
  ): WarTieStageState | undefined {
    const last = st.lastDuel;
    if (!last || !last.winnerId) return undefined;
    const winner = st.players.find((p) => p.id === last.winnerId) ?? st.players[0];
    const winnerCompass: 'south' | 'north' = winner.id === 'human' ? 'south' : 'north';

    // CRITICAL BROADCAST REVEAL: Flip ALL burned War cards faceUp so buried Aces/Kings are visibly revealed!
    const beats: WarTieBeatCard[] = prevPot.map((entry, idx) => ({
      id: `war-staked-${idx}-${entry.card.id}`,
      ownerId: entry.ownerId,
      ownerCompass: entry.ownerId === 'human' ? 'south' : 'north',
      card: { ...entry.card },
      faceUp: true,
      beatIndex: 0,
      beatLabel: entry.faceUp ? 'TIE!' : '3',
      revealDelayMs: 0,
    }));

    beats.push(
      {
        id: `war-champ-h-${last.humanCard.id}`,
        ownerId: 'human',
        ownerCompass: 'south',
        card: { ...last.humanCard },
        faceUp: true,
        beatIndex: 4,
        beatLabel: 'FLIP!',
        revealDelayMs: 0,
      },
      {
        id: `war-champ-c-${last.cpuCard.id}`,
        ownerId: st.players[1].id,
        ownerCompass: 'north',
        card: { ...last.cpuCard },
        faceUp: true,
        beatIndex: 4,
        beatLabel: 'FLIP!',
        revealDelayMs: 0,
      },
    );

    const resolvedDepth = Math.max(1, prevWarDepth);
    const spoilsReveal = buildWarSpoilsRevealState(
      prevPot,
      winner.id,
      winner.name,
      winnerCompass,
      {
        humanCard: last.humanCard,
        cpuCard: last.cpuCard,
        winnerId: last.winnerId,
        wasWar: last.wasWar,
        humanId: 'human',
        cpuId: st.players[1].id,
      },
      resolvedDepth,
    );
    this.activeWarSpoilsReveal = spoilsReveal;
    this.handWarSpoilsReveals.push(spoilsReveal);

    const humanBurnCards = prevPot
      .filter((e) => !e.faceUp && e.ownerId === 'human')
      .map((e) => ({ ...e.card }));
    const cpuBurnCards = prevPot
      .filter((e) => !e.faceUp && e.ownerId !== 'human')
      .map((e) => ({ ...e.card }));
    const seenCapturedIds = new Set<string>();
    const capturedCards: Card[] = [];
    // Include ALL hidden burned stake cards first, then earlier tied stake cards + loser's champion card
    for (const entry of prevPot) {
      if (!entry.faceUp && !seenCapturedIds.has(entry.card.id)) {
        seenCapturedIds.add(entry.card.id);
        capturedCards.push({ ...entry.card });
      }
    }
    for (const entry of prevPot) {
      if (entry.faceUp && !seenCapturedIds.has(entry.card.id)) {
        seenCapturedIds.add(entry.card.id);
        capturedCards.push({ ...entry.card });
      }
    }
    const loserChamp = winner.id === 'human' ? last.cpuCard : last.humanCard;
    if (loserChamp && !seenCapturedIds.has(loserChamp.id)) {
      seenCapturedIds.add(loserChamp.id);
      capturedCards.push({ ...loserChamp });
    }
    const highlightRoyals = [...capturedCards]
      .filter((c) => c.rank >= 12)
      .sort((a, b) => (b.rank !== a.rank ? b.rank - a.rank : a.suit.localeCompare(b.suit)))
      .map((c) => ({ ...c }));
    this.activeWarResolvedChoreography = {
      stage: 'spoils_reveal',
      burnTotal: Math.max(humanBurnCards.length, cpuBurnCards.length),
      humanBurnCards,
      cpuBurnCards,
      winnerId: winner.id,
      capturedCards,
      highlightRoyals,
      revealDurationMs: WAR_SPOILS_REVEAL_DURATION_MS,
      warDepth: resolvedDepth,
      potTotal: spoilsReveal.spoilsCount,
      isDoubleWar: resolvedDepth >= 2,
    };

    const spoilsWon = prevPot.length + 2;
    return {
      active: true,
      warDepth: resolvedDepth,
      stage: 'war_resolved',
      stepIndex: 4,
      totalSteps: 4,
      totalBurnPairs: Math.min(3, Math.floor(Math.max(0, prevPot.length - 2) / 2)),
      visibleBurnPairs: Math.min(3, Math.floor(Math.max(0, prevPot.length - 2) / 2)),
      chantLabel: `${conjugateSubject(winner.name, 'Win', 'Wins')} the ${spoilsWon}-Card War!`,
      potSizeAtStake: spoilsWon,
      tiedRankLabel: getRankPluralLabel(prevPot[0]?.card.rank ?? last.humanCard.rank),
      beats,
      cardIds: beats.map((b) => b.card.id),
      winnerId: winner.id,
      winnerName: winner.name,
      winnerCompass,
      spoilsWon,
      recommendedStepMs: 700,
      spoilsReveal,
      peelSqueezeProgress: 0,
    };
  }

  public clearHint(): void {
    this.activeHintCaption = undefined;
    this.activeStructuredHint = undefined;
    this.hintedCardIds.clear();
    this.hintedRank = undefined;
    this.hintedBlindSlot = undefined;
  }

  private syncGoFishSelections(): void {
    if (!this.goFishSession) return;
    const st = this.goFishSession.getState();
    const human = st.players.find((p) => p.isHuman);
    const hand = human?.hand ?? [];
    if (this.explicitSelectedCardId && !hand.some((c) => c.id === this.explicitSelectedCardId)) {
      this.explicitSelectedCardId = undefined;
    }
    if (this.goFishSelectedCardId && !hand.some((c) => c.id === this.goFishSelectedCardId)) {
      this.goFishSelectedCardId = undefined;
    }
    const explicitCard = this.explicitSelectedCardId
      ? hand.find((c) => c.id === this.explicitSelectedCardId)
      : undefined;
    const ranks = human ? getDistinctRanksInHand(hand) : [];
    const isHandsOn = Boolean(st.config.interactiveHuman);
    if (ranks.length === 0) {
      this.goFishSelectedRank = undefined;
    } else if (explicitCard) {
      this.goFishSelectedRank = explicitCard.rank;
    } else if (this.goFishSelectedRank && ranks.includes(this.goFishSelectedRank)) {
      // Preserve explicit player rank choice while still held in hand
    } else {
      this.goFishSelectedRank = isHandsOn ? undefined : ranks[0];
    }
    this.goFishSelectedTargetId = this.goFishSession.resolveTargetId(this.goFishSelectedTargetId);
  }

  public isRoundOrMatchOver(): boolean {
    if (this.goFishSession) {
      const ph = this.goFishSession.getState().phase;
      return ph === 'hand_over' || ph === 'match_over';
    }
    if (this.warState) return this.warState.phase === 'match_over';
    if (this.crazyState) return this.crazyState.phase === 'hand_over' || this.crazyState.phase === 'match_over';
    if (this.oldMaidState) return this.oldMaidState.phase === 'hand_over' || this.oldMaidState.phase === 'match_over';
    if (this.ginState) return this.ginState.phase === 'hand_over' || this.ginState.phase === 'match_over';
    if (this.heartsState) return this.heartsState.phase === 'hand_over' || this.heartsState.phase === 'match_over';
    if (this.pokerState) return this.pokerState.phase === 'hand_over' || this.pokerState.phase === 'match_over';
    if (this.blackjackState) return this.blackjackState.phase === 'hand_over';
    return false;
  }

  public isMatchOver(): boolean {
    if (this.goFishSession) return this.goFishSession.getState().phase === 'match_over';
    if (this.warState) return this.warState.phase === 'match_over';
    if (this.crazyState) return this.crazyState.phase === 'match_over';
    if (this.oldMaidState) return this.oldMaidState.phase === 'match_over';
    if (this.ginState) return this.ginState.phase === 'match_over';
    if (this.heartsState) return this.heartsState.phase === 'match_over';
    if (this.pokerState) return this.pokerState.phase === 'match_over';
    if (this.blackjackState) return false;
    return false;
  }

  public isCpuTurn(): boolean {
    if (this.isRoundOrMatchOver()) return false;
    if (this.goFishSession) return this.goFishSession.isCpuTurn();
    if (this.warState) return false; // War resolves both duel soldiers simultaneously on human tap!
    if (this.crazyState) {
      return (
        (this.crazyState.phase === 'playing' || this.crazyState.phase === 'choosing_wild_suit') &&
        !this.crazyState.players[this.crazyState.activePlayerIndex].isHuman
      );
    }
    if (this.oldMaidState) {
      if (this.oldMaidState.phase !== 'playing') return false;
      if (
        this.oldMaidState.initialDealtPairsPending ||
        getHoldableOldMaidPairs(
          this.oldMaidState.players[0].hand,
          this.oldMaidState.config.mode,
        ).length > 0
      ) {
        return false;
      }
      return !this.oldMaidState.players[this.oldMaidState.activePlayerIndex].isHuman;
    }
    if (this.ginState) {
      return (this.ginState.phase === 'drawing' || this.ginState.phase === 'discarding') && !this.ginState.players[this.ginState.activePlayerIndex].isHuman;
    }
    if (this.heartsState) {
      return this.heartsState.phase === 'playing' && !this.heartsState.players[this.heartsState.activePlayerIndex].isHuman;
    }
    if (this.pokerState) {
      if (this.pokerState.phase === 'all_in_runout') {
        // In interactive browser mode, pause right before the River card so Hero can swipe-peel "Sweat the River"!
        const human = this.pokerState.seats[0];
        const waitingForRiverSweat =
          Boolean(this.config.interactiveTableMode) &&
          this.pokerState.communityCards.length === 4 &&
          Boolean(human && !human.folded && !human.eliminated);
        return !waitingForRiverSweat;
      }
      return (
        this.pokerState.phase === 'betting' &&
        this.pokerState.activeSeatIndex !== null &&
        !this.pokerState.seats[this.pokerState.activeSeatIndex]?.isHuman
      );
    }
    if (this.blackjackState) {
      if (this.pendingBlackjackDoubleReveal) return false;
      const ph = this.blackjackState.phase;
      if (ph === 'dealer_peek' || ph === 'tablemate_turn') return true;
      if (ph === 'insurance_offer' && this.blackjackState.activeActorId !== 'human') return true;
      return false;
    }
    return false;
  }

  public getActiveCpuMascotId(): MascotId | undefined {
    if (this.goFishSession) return this.goFishSession.getActivePlayer()?.mascotId;
    if (this.crazyState) return this.crazyState.players[this.crazyState.activePlayerIndex]?.mascotId;
    if (this.oldMaidState) return this.oldMaidState.players[this.oldMaidState.activePlayerIndex]?.mascotId;
    if (this.ginState) return this.ginState.players[this.ginState.activePlayerIndex]?.mascotId;
    if (this.heartsState) return this.heartsState.players[this.heartsState.activePlayerIndex]?.mascotId;
    if (this.pokerState) {
      if (this.pokerState.phase === 'betting' && this.pokerState.activeSeatIndex !== null) {
        return this.pokerState.seats[this.pokerState.activeSeatIndex]?.mascotId;
      }
      return undefined;
    }
    if (this.blackjackState) {
      if (this.blackjackState.phase === 'tablemate_turn' || this.blackjackState.phase === 'insurance_offer') {
        return this.blackjackState.tablemates.find(
          (t) => t.seatId === this.blackjackState!.activeActorId,
        )?.mascotId;
      }
      return undefined;
    }
    return undefined;
  }

  private isStrictAntiXRayMode(): boolean {
    return Boolean(this.config.isDailyChallenge || this.config.difficulty === 'master');
  }

  public canUndo(): boolean {
    if (this.isRoundOrMatchOver()) return false;
    if (this.goFishSession) return !this.goFishStrictUndoLocked && this.goFishSession.canUndo();
    if (this.warState) return this.warUndoStack.length > 0;
    if (this.crazyState) return this.crazyUndoStack.length > 0;
    if (this.oldMaidState) return this.oldMaidUndoStack.length > 0;
    if (this.ginState) return this.ginUndoStack.length > 0;
    if (this.heartsState) return this.heartsUndoStack.length > 0;
    return false;
  }

  private restoreCustomOrderAfterUndo(): void {
    if (!this.customHandOrder) return;
    const restored = this.getRawHumanCards();
    const curOrder = [...this.customHandOrder];
    const curSet = new Set(curOrder);
    for (let i = 0; i < restored.length; i += 1) {
      const id = restored[i].id;
      if (curSet.has(id)) continue;
      let prevPos = -1;
      for (let p = i - 1; p >= 0; p -= 1) {
        const idx = curOrder.indexOf(restored[p].id);
        if (idx >= 0) {
          prevPos = idx;
          break;
        }
      }
      let nextPos = -1;
      if (prevPos < 0) {
        for (let n = i + 1; n < restored.length; n += 1) {
          const idx = curOrder.indexOf(restored[n].id);
          if (idx >= 0) {
            nextPos = idx;
            break;
          }
        }
      }
      if (prevPos >= 0) {
        curOrder.splice(prevPos + 1, 0, id);
      } else if (nextPos >= 0) {
        curOrder.splice(nextPos, 0, id);
      } else {
        curOrder.push(id);
      }
      curSet.add(id);
    }
    this.customHandOrder = curOrder;
    this.reconcileCustomOrderedCards(restored);
  }

  public undo(): boolean {
    if (this.isRoundOrMatchOver()) return false;
    this.clearHint();
    this.clearRejection();
    this.activeCompletedTrickHold = undefined;
    this.activeDeliberation = null;
    this.activeSpotlight = null;
    this.oldMaidProwl = null;
    this.pendingOldMaidCpuPick = null;
    this.pendingBanterChimes = [];
    this.pendingDirectorBeats = [];
    this.explicitSelectedCardId = undefined;
    this.goFishSelectedCardId = undefined;
    this.activeFeltGhostSlip = null;
    this.activeWarSpoilsReveal = null;
    this.activeWarResolvedChoreography = null;
    this.activeMicroVictory = null;
    this.activeCamaraderie = null;
    this.activeRivalryArc = null;
    this.oldMaidTurnProbedTell = null;
    this.warPeelSqueezeProgress = 0;
    this.warPotCollectPending = false;
    this.warPotCleared = false;
    this.lastWarRecycledPlayerIds = [];
    this.activeGoFishHandoverBeat = null;
    this.activeGinShowdownSequence = null;
    this.ginShowdownSourceRef = null;
    this.activeOldMaidHoverTension = null;
    this.heartsJustBrokenThisBeat = false;
    this.heartsActiveMoonWatcherId = null;
    this.lastNonTiedWarLeaderId = null;
    this.activeCrazyEightsRecycleBeat = null;
    this.postHandBroadcastSummary = null;
    this.activeShowdownCallback = null;
    if (this.goFishSession && !this.goFishStrictUndoLocked && this.goFishSession.canUndo()) {
      this.goFishHookArmed = false;
      this.lastGoFishAskHadHook = false;
      this.lastGoFishCpuAskHadHook = false;
      this.goFishSession.undo();
      const postUndoGf = this.goFishSession.getState();
      const snap = this.goFishBroadcastUndoStack.pop();
      if (snap) {
        this.restoreBroadcastUndoSnapshot(snap);
      } else {
        this.handBroadcastHistory = this.buildFallbackHistoryFromEngine();
        this.broadcastHistorySeq = this.handBroadcastHistory.length;
        const activeTellKey = postUndoGf.activeTell?.isBluff
          ? `gf:${postUndoGf.handNumber}:${Math.max(1, postUndoGf.activeTell.turnNumber)}:${postUndoGf.activeTell.playerId}:${postUndoGf.activeTell.kind}`
          : null;
        this.handBluffLog = this.handBluffLog.filter((b) => {
          if (b.turn < postUndoGf.turnNumber) return true;
          if (b.turn > postUndoGf.turnNumber) return false;
          const actorId =
            b.actorId ??
            postUndoGf.players.find(
              (pl) => pl.name === b.actorName && pl.mascotId === b.mascotId,
            )?.id;
          const key =
            actorId && b.tellKind
              ? `gf:${postUndoGf.handNumber}:${b.turn}:${actorId}:${b.tellKind}`
              : null;
          return key !== null && key === activeTellKey;
        });
        this.loggedBluffKeys = new Set(
          this.handBluffLog.map((b) => {
            const actorId =
              b.actorId ??
              postUndoGf.players.find(
                (pl) => pl.name === b.actorName && pl.mascotId === b.mascotId,
              )?.id ??
              b.mascotId;
            return `gf:${postUndoGf.handNumber}:${b.turn}:${actorId}:${b.tellKind ?? 'tell'}`;
          }),
        );
        this.matchPointTensionEmitted = false;
        this.lastObservedLeaderId = null;
      }
      this.restoreCustomOrderAfterUndo();
      this.syncGoFishSelections();
      return true;
    }
    if (this.warState && this.warUndoStack.length > 0) {
      this.warState = this.warUndoStack.pop()!;
      this.restoreBroadcastUndoSnapshot(this.warBroadcastUndoStack.pop());
      this.warState.undosUsed += 1;
      // Casual anti-X-ray: re-shuffle CPU's unseen deck + reserve while preserving exact counts & 52-card conservation.
      // Strict/Daily mode clears undo on every duel, so surviving entries never mutate the deterministic Daily deck.
      if (!this.isStrictAntiXRayMode()) {
        const cpu = this.warState.players[1];
        if (cpu && !cpu.isHuman) {
          const rLen = cpu.reserve.length;
          const dLen = cpu.drawDeck.length;
          const unseenPool = [...cpu.drawDeck, ...cpu.reserve, ...(dLen === 0 ? cpu.spoils : [])];
          if (unseenPool.length > 1) {
            const shuffled = createGameRng(undefined).shuffle(unseenPool);
            cpu.reserve = shuffled.slice(0, rLen);
            if (dLen === 0) {
              cpu.drawDeck = [];
              cpu.spoils = shuffled.slice(rLen);
            } else {
              cpu.drawDeck = shuffled.slice(rLen, rLen + dLen);
            }
          }
        }
        this.warState.seedState = advanceSeedState(
          this.warState.seedState,
          this.warState.config.seed,
          (0x57415255 ^ Math.imul(this.warState.undosUsed, 0x9e3779b9)) >>> 0,
        );
      }
      this.restoreCustomOrderAfterUndo();
      this.activeWarTieStage =
        this.warState.phase === 'in_war_tie'
          ? this.restoreWarTieStageAfterUndo(this.warState)
          : undefined;
      return true;
    }
    if (this.crazyState && this.crazyUndoStack.length > 0) {
      this.crazyState = this.crazyUndoStack.pop()!;
      this.restoreBroadcastUndoSnapshot(this.crazyBroadcastUndoStack.pop());
      this.crazyState.undosUsed += 1;
      // Casual anti-X-ray: re-shuffle unseen stock so Undo cannot peek at the next draw
      if (!this.isStrictAntiXRayMode()) {
        if (this.crazyState.stock.length > 1) {
          this.crazyState.stock = createGameRng(undefined).shuffle(this.crazyState.stock);
        }
        this.crazyState.seedState = advanceSeedState(
          this.crazyState.seedState,
          this.crazyState.config.seed,
          (0x4338554e ^ Math.imul(this.crazyState.undosUsed, 0x9e3779b9)) >>> 0,
        );
      }
      this.restoreCustomOrderAfterUndo();
      return true;
    }
    if (this.oldMaidState && this.oldMaidUndoStack.length > 0) {
      this.oldMaidState = this.oldMaidUndoStack.pop()!;
      this.restoreBroadcastUndoSnapshot(this.oldMaidBroadcastUndoStack.pop());
      this.oldMaidState.undosUsed += 1;
      // Casual anti-X-ray: re-shuffle every non-human rival's unseen hand & clear stale tell
      if (!this.isStrictAntiXRayMode()) {
        const undoRng = createGameRng(undefined);
        for (const p of this.oldMaidState.players) {
          if (!p.isHuman && p.hand.length > 1) {
            p.hand = undoRng.shuffle(p.hand);
          }
        }
        this.oldMaidState.donorTell = undefined;
        this.oldMaidState.seedState = advanceSeedState(
          this.oldMaidState.seedState,
          this.oldMaidState.config.seed,
          (0x4f4d554e ^ Math.imul(this.oldMaidState.undosUsed, 0x9e3779b9)) >>> 0,
        );
      }
      this.restoreCustomOrderAfterUndo();
      return true;
    }
    if (this.ginState && this.ginUndoStack.length > 0) {
      this.ginState = this.ginUndoStack.pop()!;
      this.restoreBroadcastUndoSnapshot(this.ginBroadcastUndoStack.pop());
      this.ginState.undosUsed += 1;
      // Casual anti-X-ray: re-shuffle unseen stock so Undo cannot peek at top stock card
      if (!this.isStrictAntiXRayMode()) {
        if (this.ginState.stock.length > 1) {
          this.ginState.stock = createGameRng(undefined).shuffle(this.ginState.stock);
        }
        this.ginState.seedState = advanceSeedState(
          this.ginState.seedState,
          this.ginState.config.seed,
          (0x47494e55 ^ Math.imul(this.ginState.undosUsed, 0x9e3779b9)) >>> 0,
        );
      }
      this.restoreCustomOrderAfterUndo();
      return true;
    }
    if (this.heartsState && this.heartsUndoStack.length > 0) {
      this.heartsState = this.heartsUndoStack.pop()!;
      this.restoreBroadcastUndoSnapshot(this.heartsBroadcastUndoStack.pop());
      this.heartsState.undosUsed += 1;
      this.rebuildPublicHeartsVoidSuitsFromHistory();
      this.restoreCustomOrderAfterUndo();
      return true;
    }
    return false;
  }

  // ==========================================================================
  // STRUCTURED PARLOR COACH HINTS (NEURALPLAY / CRIBBAGE PRO STYLE)
  // ==========================================================================
  public requestStructuredHint(): StructuredCoachHint {
    this.clearHint();
    this.clearRejection();

    if (this.isRoundOrMatchOver()) {
      return {
        title: 'Table Coach • Hand Complete',
        recommendedLabel: this.isMatchOver() ? 'Start Rematch' : 'Deal Next Hand',
        reason: 'Review the post-hand ledger or deal the next hand to keep playing.',
      };
    }

    if (this.isCpuTurn()) {
      const cpuName = this.getActiveTurnActorName() ?? 'Rival';
      return {
        title: 'Table Coach • Rival Turn',
        recommendedLabel: `Wait for ${cpuName}`,
        reason: `${cpuName} is evaluating public table plays right now.`,
      };
    }

    if (this.goFishSession) {
      const st = this.goFishSession.getState();
      const human = st.players[0];
      if (st.phase === 'awaiting_human_reply' && st.pendingHumanReply) {
        this.explicitSelectedCardId = undefined;
        const rep = st.pendingHumanReply;
        const matchingCards = human.hand.filter((c) => c.rank === rep.rank);
        let structured: StructuredCoachHint;
        if (matchingCards.length > 0) {
          this.hintedRank = rep.rank;
          for (const mc of matchingCards) this.hintedCardIds.add(mc.id);
          structured = {
            title: 'Go Fish Coach • Answer Rival Ask',
            recommendedLabel: `Hand over your matching cards (${matchingCards.length}× ${getRankPluralLabel(rep.rank)})`,
            reason: `${rep.askerName} asked for ${getRankPluralLabel(rep.rank)} — tap your lifted ${getRankPluralLabel(rep.rank)} or click Hand Over to pass them across.`,
            highlightCardId: matchingCards[0].id,
            highlightTarget: 'gofish_reply',
          };
        } else {
          const askerMascot = st.players.find((p) => p.id === rep.askerId)?.mascotId;
          const askerObj = getMascotPronouns(askerMascot).object;
          structured = {
            title: `Go Fish Coach • Tell ${shortPartnerName(rep.askerName)} Go Fish!`,
            recommendedLabel: `Tap the Pond — tell ${askerObj} Go Fish!`,
            reason: `You hold zero ${getRankPluralLabel(rep.rank)} — tap the center Pond or click Go Fish! to send ${rep.askerName} fishing.`,
            highlightTarget: 'pond',
          };
        }
        this.activeHintCaption = structured.reason;
        this.activeStructuredHint = structured;
        return structured;
      }
      if (st.phase === 'awaiting_pond_tap') {
        this.explicitSelectedCardId = undefined;
        const structured: StructuredCoachHint = {
          title: 'Go Fish Coach • Pond Draw',
          recommendedLabel: 'Draw from Center Pond',
          reason:
            'Tap the center Pond to draw — catching the exact rank you asked for ("Fished Your Wish") grants an instant bonus turn!',
          highlightTarget: 'pond',
        };
        this.activeHintCaption = structured.reason;
        this.activeStructuredHint = structured;
        return structured;
      }

      if (st.phase === 'awaiting_ask' && st.config.interactiveHuman) {
        const minMeld = st.config.rulePreset === 'club' ? 3 : 4;
        const rkMap = new Map<Rank, number>();
        for (const c of human.hand) {
          rkMap.set(c.rank, (rkMap.get(c.rank) ?? 0) + 1);
        }
        const slammable = Array.from(rkMap.entries())
          .filter(([, cnt]) => cnt >= minMeld)
          .map(([rk]) => rk);
        if (slammable.length > 0) {
          this.explicitSelectedCardId = undefined;
          const slamRank = slammable[0];
          const slamCards = human.hand.filter((c) => c.rank === slamRank);
          const isBook = slamCards.length >= 4 || st.config.rulePreset === 'classic';
          this.hintedRank = slamRank;
          for (const sc of slamCards) this.hintedCardIds.add(sc.id);
          const structured: StructuredCoachHint = {
            title: `Go Fish Coach • Complete ${isBook ? 'Book' : 'Trio'} Ready`,
            recommendedLabel: `Lay ${getRankPluralLabel(slamRank)} ${isBook ? 'Book' : 'Trio'}`,
            reason: `You already hold ${slamCards.length} ${getRankPluralLabel(slamRank)} — slam your completed ${isBook ? 'Book' : 'Trio'} onto the table right now!`,
            highlightCardId: slamCards[0]?.id,
            highlightTarget: `slam:${slamRank}`,
          };
          this.activeHintCaption = structured.reason;
          this.activeStructuredHint = structured;
          return structured;
        }
      }

      const capable = this.goFishSession.getCapableRanksForHuman();
      if (capable.length > 0) {
        this.explicitSelectedCardId = undefined;
        const capRank = capable[capable.length - 1];
        const capCard = human.hand.find((c) => c.rank === capRank);
        const structured: StructuredCoachHint = {
          title: 'Go Fish Coach • Guaranteed Cap 4th',
          recommendedLabel: `Cap 4th ${getRankLabel(capRank)}`,
          reason: `Tap the ${getRankPluralLabel(capRank)} Trio stack on the table to cap your 4th ${getRankLabel(capRank)} for guaranteed bonus points before asking!`,
          highlightCardId: capCard?.id,
          highlightTarget: `cap:${capRank}`,
        };
        this.hintedRank = capRank;
        if (capCard) this.hintedCardIds.add(capCard.id);
        this.activeHintCaption = structured.reason;
        this.activeStructuredHint = structured;
        return structured;
      }

      const h = this.goFishSession.getHint();
      const recRank = h.recommendedAction.rank ?? human.hand[0]?.rank;
      const highlightCard = recRank ? human.hand.find((c) => c.rank === recRank) : undefined;
      if (recRank) {
        this.goFishSelectedRank = recRank;
        this.hintedRank = recRank;
        if (this.explicitSelectedCardId) {
          const curExplicit = human.hand.find((c) => c.id === this.explicitSelectedCardId);
          if (!curExplicit || curExplicit.rank !== recRank) {
            this.explicitSelectedCardId = undefined;
          }
        }
        this.goFishSelectedCardId = highlightCard?.id;
      }
      if (h.recommendedAction.targetId) {
        this.goFishSelectedTargetId = h.recommendedAction.targetId;
      }
      if (st.config.rulePreset === 'club') {
        this.goFishHookArmed = Boolean(h.recommendedAction.callHook);
      }
      const targetPlayer = st.players.find((p) => p.id === this.goFishSelectedTargetId) ?? st.players[1];
      if (highlightCard) this.hintedCardIds.add(highlightCard.id);
      const cleanReason = h.reason.replace(/\bholds a (A|8)\b/g, 'holds an $1');
      const pct = Math.round(h.estimatedHitProb * 100);
      const oddsTag = pct >= 100 ? 'Certain' : `${pct}%`;
      const hookNote = h.recommendedAction.callHook ? ' + Hook ×2' : '';
      const structured: StructuredCoachHint = {
        title:
          pct >= 85
            ? `Go Fish Coach • Strong Read (${oddsTag})`
            : `Go Fish Coach • ${oddsTag} Hit Odds`,
        recommendedLabel: recRank
          ? `Ask ${targetPlayer?.name ?? 'Rival'} for ${getRankPluralLabel(recRank)}${hookNote}`
          : 'Select a Rank to Ask',
        reason: cleanReason,
        highlightCardId: highlightCard?.id,
        highlightTarget: targetPlayer?.id,
      };
      this.activeHintCaption = structured.reason;
      this.activeStructuredHint = structured;
      return structured;
    }

    if (this.warState) {
      const st = this.warState;
      const h = computeWarHint(st);
      if (h.card) this.hintedCardIds.add(h.card.id);
      this.explicitSelectedCardId =
        st.config.mode === 'tactical' && h.card ? h.card.id : undefined;
      const structured: StructuredCoachHint = {
        title:
          st.phase === 'in_war_tie'
            ? 'War Coach • High-Stakes War Showdown'
            : st.config.mode === 'tactical'
              ? 'War Coach • Tactical 3-Card Reserve'
              : 'War Coach • Skirmish Flip',
        recommendedLabel:
          st.config.mode === 'tactical' && h.card
            ? `Deploy ${formatCardBadge(h.card)}`
            : st.phase === 'in_war_tie'
              ? 'Flip War!'
              : 'Flip Duel',
        reason:
          st.players[0].drawDeck.length + st.players[0].reserve.length + st.players[0].spoils.length ===
          st.players[1].drawDeck.length + st.players[1].reserve.length + st.players[1].spoils.length
            ? h.reason.replace(/^Press your advantage/i, 'Open from even footing')
            : h.reason,
        highlightCardId: h.card?.id,
        highlightTarget: st.config.mode === 'tactical' ? 'hand' : 'coin',
      };
      this.activeHintCaption = structured.reason;
      this.activeStructuredHint = structured;
      return structured;
    }

    if (this.crazyState) {
      const st = this.crazyState;
      const human = st.players[0];
      const h = computeCrazyEightsHint(st);
      if (h.cardId) this.hintedCardIds.add(h.cardId);

      let structured: StructuredCoachHint;
      if (st.phase === 'choosing_wild_suit' && h.recommendedSuit) {
        this.explicitSelectedCardId = undefined;
        structured = {
          title: 'Crazy Eights Coach • Wild Suit Pivot',
          recommendedLabel: `Call ${formatSuitTitleWithSymbol(h.recommendedSuit)}`,
          reason: h.reason,
          highlightTarget: `wild_suit:${h.recommendedSuit}`,
        };
      } else if (h.cardId) {
        const card = human.hand.find((c) => c.id === h.cardId)!;
        this.explicitSelectedCardId = card.id;
        structured = {
          title:
            card.rank === 8
              ? 'Crazy Eights Coach • Wild 8 Lifeline'
              : `Crazy Eights Coach • Shed ${pluralUnit(getCrazyEightsCardPenalty(card), 'Pt', 'Pts')}`,
          recommendedLabel:
            card.rank === 8 && h.recommendedSuit
              ? `Play ${formatCardBadge(card)} → ${formatSuitTitleWithSymbol(h.recommendedSuit)}`
              : `Play ${formatCardBadge(card)}`,
          reason: h.reason,
          highlightCardId: card.id,
        };
      } else if (st.hasDrawnThisTurn) {
        this.explicitSelectedCardId = undefined;
        structured = {
          title: 'Crazy Eights Coach • Hold & Pass',
          recommendedLabel: 'Hold & Pass',
          reason: h.reason,
          highlightTarget: 'hold_and_pass',
        };
      } else {
        this.explicitSelectedCardId = undefined;
        structured = {
          title:
            st.pendingDrawCount > 0
              ? 'Crazy Eights Coach • Draw-2 Chain Defense'
              : 'Crazy Eights Coach • Stock Draw',
          recommendedLabel:
            st.pendingDrawCount > 0 ? `Draw ${st.pendingDrawCount} from Stock` : 'Draw from Stock',
          reason: h.reason,
          highlightTarget: 'pond',
        };
      }
      this.activeHintCaption = structured.reason;
      this.activeStructuredHint = structured;
      return structured;
    }

    if (this.oldMaidState) {
      this.explicitSelectedCardId = undefined;
      const st = this.oldMaidState;
      const heldPairs = getHoldableOldMaidPairs(st.players[0].hand, st.config.mode);
      if (heldPairs.length > 0) {
        const firstPair = heldPairs[0];
        this.hintedCardIds.add(firstPair[0].id);
        this.hintedCardIds.add(firstPair[1].id);
        const structured: StructuredCoachHint = {
          title: 'Old Maid Coach • Lay Matching Pairs',
          recommendedLabel:
            heldPairs.length === 1
              ? `Lay Pairs (${getRankPluralLabel(firstPair[0].rank)})`
              : `Lay Pairs (${heldPairs.length} Ready)`,
          reason: `Clear your ${pluralUnit(heldPairs.length, 'matching pair')} onto the table before drawing from your neighbor!`,
          highlightCardId: firstPair[0].id,
          highlightTarget: 'lay_pairs',
        };
        this.activeHintCaption = structured.reason;
        this.activeStructuredHint = structured;
        return structured;
      }
      const h = computeOldMaidHint(st);
      const donorIdx = getDonorIndex(st.players, st.activePlayerIndex);
      const donor = st.players[donorIdx];
      this.hintedBlindSlot = h.slotIndex;
      const structured: StructuredCoachHint = {
        title:
          st.donorTell && donor && st.donorTell.donorId === donor.id
            ? 'Old Maid Coach • Tell-Hunter Read'
            : 'Old Maid Coach • Blind Neighbor Pick',
        recommendedLabel: donor
          ? `Draw from ${shortPartnerName(donor.name)} (Card #${h.slotIndex + 1})`
          : `Draw Card #${h.slotIndex + 1}`,
        reason: h.reason,
        highlightTarget: donor ? `${donor.id}:slot:${h.slotIndex}` : 'rival_fan',
      };
      this.activeHintCaption = structured.reason;
      this.activeStructuredHint = structured;
      return structured;
    }

    if (this.ginState) {
      const st = this.ginState;
      const human = st.players[0];
      const h = computeGinHint(st);
      if (h.cardId) this.hintedCardIds.add(h.cardId);

      const curSol = solveOptimalGinMelds(human.hand);
      const topDiscard = st.discardPile[st.discardPile.length - 1];
      let structured: StructuredCoachHint;

      if (st.phase === 'drawing' && h.recommendDiscardPile && topDiscard) {
        this.explicitSelectedCardId = undefined;
        structured = {
          title:
            h.drawCoachKind === 'late_stock_trim'
              ? 'Gin Rummy Coach • Late-Stock Deadwood Trim'
              : h.coachTitle ?? 'Gin Rummy Coach • Upcard Meld Upgrade',
          recommendedLabel:
            h.recommendedLabel ?? `Take ${formatCardBadge(topDiscard)} from Discard`,
          reason: h.reason,
          highlightCardId: topDiscard.id,
          highlightTarget: 'gin_draw_discard',
        };
      } else if (st.phase === 'drawing') {
        this.explicitSelectedCardId = undefined;
        structured = {
          title: h.coachTitle ?? 'Gin Rummy Coach • Draw from Stock',
          recommendedLabel: h.recommendedLabel ?? 'Draw from Stock',
          reason: `${h.reason} (Current deadwood: ${pluralUnit(curSol.deadwoodPoints, 'pt', 'pts')} across ${pluralUnit(curSol.melds.length, 'meld')}.)`,
          highlightTarget: h.recommendPassUpcard ? 'pass_upcard' : 'pond',
        };
      } else if (h.recommendKnock) {
        this.explicitSelectedCardId = undefined;
        const eval11 = evaluateElevenCardKnockOptions(
          human.hand,
          st.knockLimit,
          st.justPickedDiscardId,
        );
        structured = {
          title: eval11.canBigGin
            ? 'Gin Rummy Coach • 11-Card Big Gin!'
            : eval11.canGin
              ? 'Gin Rummy Coach • Declare GIN!'
              : 'Gin Rummy Coach • Knock Opportunity',
          recommendedLabel: eval11.canBigGin
            ? 'Declare BIG GIN! (+31 Bonus)'
            : eval11.canGin
              ? 'Declare GIN! (+25 Bonus)'
              : `Knock (${eval11.bestAfterDiscard.deadwoodPoints} Deadwood)`,
          reason: h.reason,
          highlightCardId: h.cardId,
          highlightTarget: 'coin',
        };
      } else {
        const card = human.hand.find((c) => c.id === h.cardId) ?? human.hand[0];
        this.explicitSelectedCardId = card?.id;
        if (!card) {
          structured = {
            title: 'Gin Rummy Coach',
            recommendedLabel: 'Await Next Deal',
            reason: h.reason,
          };
        } else {
          const afterSol = solveOptimalGinMelds(human.hand.filter((c) => c.id !== card.id));
          const targetClause =
            st.knockLimit === 0 ? 'target: 0 DW Gin only' : `target ≤ ${st.knockLimit}`;
          structured = {
            title: 'Gin Rummy Coach • Deadwood Trim & Defense',
            recommendedLabel: `Discard ${formatCardBadge(card)}`,
            reason: `Discard ${formatCardBadge(card)} (${pluralUnit(ginDeadwoodValue(card.rank), 'pt', 'pts')}) to trim deadwood to ${pluralUnit(afterSol.deadwoodPoints, 'pt', 'pts')} (${targetClause}) while starving ${formatPossessive(st.players[1].name)} public pickups.`,
            highlightCardId: card.id,
          };
        }
      }
      this.activeHintCaption = structured.reason;
      this.activeStructuredHint = structured;
      return structured;
    }

    if (this.heartsState) {
      const st = this.heartsState;
      const human = st.players[0];
      const h = computeHeartsHint(st);
      for (const id of h.cardIds) this.hintedCardIds.add(id);

      let structured: StructuredCoachHint;
      if (h.recommendClaimTram) {
        this.explicitSelectedCardId = undefined;
        structured = {
          title: 'Hearts Coach • Sweep Remaining Tricks',
          recommendedLabel: 'Claim Rest',
          reason: h.reason,
          highlightCardId: h.cardIds[0],
          highlightTarget: 'tram',
        };
      } else if (st.phase === 'passing') {
        this.explicitSelectedCardId = undefined;
        const labels = h.cardIds
          .map((id) => human.hand.find((c) => c.id === id))
          .filter((c): c is Card => Boolean(c))
          .map(formatCardBadge);
        const unselectedRec = h.cardIds.find((id) => !st.selectedPassCardIds.includes(id));
        structured = {
          title: `Hearts Coach • Pass-3 ${st.passDirection.toUpperCase()}`,
          recommendedLabel: `Pass ${labels.join(', ')}`,
          reason: h.reason,
          highlightCardId: unselectedRec ?? h.cardIds[0],
          highlightTarget: st.selectedPassCardIds.length === 3 ? 'pass_envelope' : 'hand',
        };
      } else {
        const pick = human.hand.find((c) => c.id === h.cardIds[0]) ?? human.hand[0];
        this.explicitSelectedCardId = pick?.id;
        const title =
          h.tactic === 'slough_queen'
            ? 'Hearts Coach • Queen of Spades Slough!'
            : pick?.id === QUEEN_OF_SPADES_ID
              ? 'Hearts Coach • Forced Q♠ Play'
              : h.tactic === 'capture_jack'
                ? 'Hearts Coach • Jack of Diamonds Capture (-10)'
                : h.tactic === 'burn_high'
                  ? 'Hearts Coach • Clean Trick High-Card Burn'
                  : h.tactic === 'slough_danger'
                    ? 'Hearts Coach • Off-Suit Danger Slough'
                    : st.currentTrick.length === 0
                      ? 'Hearts Coach • Safe Opening Lead'
                      : 'Hearts Coach • Trick Ducking & Evasion';
        structured = {
          title,
          recommendedLabel: pick ? `Play ${formatCardBadge(pick)}` : 'Await Next Trick',
          reason: h.reason,
          highlightCardId: pick?.id,
        };
      }
      this.activeHintCaption = structured.reason;
      this.activeStructuredHint = structured;
      return structured;
    }

    if (this.pokerState) {
      const st = this.pokerState;
      const human = st.seats[0];
      let structured: StructuredCoachHint;
      if (!human || st.phase !== 'betting' || st.activeSeatIndex !== 0) {
        structured = {
          title: 'Hold’em Coach',
          recommendedLabel: st.phase === 'all_in_runout' ? 'Watch Runout' : 'Wait for Action',
          reason:
            st.phase === 'all_in_runout'
              ? 'All-in runout live — board cards are dealing out to showdown.'
              : 'Wait for action to reach your seat.',
        };
      } else {
        const legal = getPokerLegalActions(st, 0);
        const odds = computePokerPotOddsAndOuts(
          human.holeCards,
          st.communityCards,
          st.potChips,
          legal.toCallChips,
        );
        const handLabel = this.computePokerBestHandLabel(human.holeCards, st.communityCards);
        const isPreflop = st.communityCards.length === 0;
        const isPocketPair =
          human.holeCards.length === 2 && human.holeCards[0].rank === human.holeCards[1].rank;
        const highRank = Math.max(human.holeCards[0]?.rank ?? 2, human.holeCards[1]?.rank ?? 2);
        const suited =
          human.holeCards.length === 2 && human.holeCards[0].suit === human.holeCards[1].suit;
        const heroEval = !isPreflop
          ? evaluatePokerHand([...human.holeCards, ...st.communityCards])
          : undefined;
        const boardEval =
          !isPreflop && st.communityCards.length >= 3
            ? evaluatePokerHand(st.communityCards)
            : undefined;
        const madeStrength = heroEval
          ? heroEval.category
          : isPocketPair
            ? 'one_pair'
            : 'high_card';
        const nextHitPct = odds.street === 'flop' ? odds.turnHitPct : odds.riverHitPct;

        // Board-aware strength check: NEVER classify playing-the-board or counterfeit bottom-pair
        // on a paired community board as a monster value hand!
        const boardRankCounts: Record<number, number> = {};
        let maxBoardRank = 2;
        for (const bc of st.communityCards) {
          boardRankCounts[bc.rank] = (boardRankCounts[bc.rank] ?? 0) + 1;
          if (bc.rank > maxBoardRank) maxBoardRank = bc.rank;
        }
        const isPlayingBoard = Boolean(
          !isPreflop &&
            st.communityCards.length >= 5 &&
            heroEval &&
            boardEval &&
            heroEval.score <= boardEval.score,
        );
        const holeMatchedBoardCount = !isPreflop
          ? human.holeCards.filter((hc) => (boardRankCounts[hc.rank] ?? 0) >= 1).length
          : 0;
        const primaryEvalRank = heroEval ? (heroEval.score >> 16) & 0x0f : 0;
        const heroInPrimaryEvalRank = human.holeCards.some((hc) => hc.rank === primaryEvalRank);
        const isGenuineTwoPair =
          madeStrength === 'two_pair' &&
          !isPlayingBoard &&
          (holeMatchedBoardCount === 2 || (isPocketPair && highRank > maxBoardRank));
        const isGenuineTrips =
          madeStrength === 'three_of_a_kind' && !isPlayingBoard && heroInPrimaryEvalRank;
        const isGenuineBigHand =
          !isPlayingBoard &&
          (madeStrength === 'straight' ||
            madeStrength === 'flush' ||
            madeStrength === 'full_house' ||
            (madeStrength === 'four_of_a_kind' && heroInPrimaryEvalRank) ||
            madeStrength === 'straight_flush');
        const isBoardPairOnly = Boolean(
          !isPreflop &&
            madeStrength === 'one_pair' &&
            boardEval &&
            boardEval.categoryIndex >= 1 &&
            !isPocketPair &&
            holeMatchedBoardCount === 0,
        );

        const isMonsterValue =
          isGenuineTwoPair ||
          isGenuineTrips ||
          isGenuineBigHand ||
          (isPreflop &&
            ((isPocketPair && highRank >= 12) ||
              (highRank === 14 && Math.min(human.holeCards[0]?.rank ?? 2, human.holeCards[1]?.rank ?? 2) >= 13)));

        if (legal.canCheck) {
          const strongSpot =
            isMonsterValue || (isPreflop && (isPocketPair || (highRank >= 13 && suited)));
          if (strongSpot && (legal.canBet || legal.canAllIn)) {
            const targetBet = Math.min(
              legal.maxRaiseToChips,
              Math.max(legal.minRaiseToChips, Math.round(st.potChips * 0.55)),
            );
            structured = legal.canBet
              ? {
                  title: `Hold’em Coach • Value Spot (${handLabel})`,
                  recommendedLabel: `Bet ${formatChipUsd(targetBet)}`,
                  reason: `You hold ${handLabel} — build the ${formatChipUsd(st.potChips)} pot for value while charging draws.`,
                }
              : {
                  title: `Hold’em Coach • Short-Stack Value (${handLabel})`,
                  recommendedLabel: 'All-In',
                  reason: `You hold ${handLabel} — shove the rest of your stack for value into the ${formatChipUsd(st.potChips)} pot!`,
                };
          } else {
            structured = {
              title: `Hold’em Coach • Free Card (${handLabel})`,
              recommendedLabel: 'Check',
              reason:
                odds.totalOuts > 0
                  ? `Free check with ${handLabel} and ${odds.totalOuts} live outs (~${Math.round(nextHitPct)}% next card).`
                  : `Check free with ${handLabel} to control the ${formatChipUsd(st.potChips)} pot.`,
            };
          }
        } else {
          if (isMonsterValue && (legal.canRaise || legal.canAllIn)) {
            const desiredRaise = Math.min(
              legal.maxRaiseToChips,
              Math.max(legal.minRaiseToChips, Math.round(st.currentBet * 2.5)),
            );
            const recommendShove = !legal.canRaise || desiredRaise >= legal.maxRaiseToChips;
            structured = {
              title: `Hold’em Coach • Value Raise (${handLabel})`,
              recommendedLabel: recommendShove
                ? 'All-In'
                : `Raise to ${formatChipUsd(desiredRaise)}`,
              reason: recommendShove
                ? `Monster spot with ${handLabel} — go All-In to maximize value from the ${formatChipUsd(st.potChips)} pot!`
                : `Strong value with ${handLabel} — raise to ${formatChipUsd(desiredRaise)} to build the pot and charge chasing draws.`,
            };
          } else {
            const isRiverSteepBluffCatcher =
              odds.street === 'river' &&
              odds.potOddsPct > 42 &&
              odds.totalOuts === 0 &&
              (madeStrength === 'one_pair' ||
                isPlayingBoard ||
                (madeStrength === 'two_pair' && !isGenuineTwoPair));
            const strongCall =
              (!isRiverSteepBluffCatcher &&
                !isPlayingBoard &&
                !isBoardPairOnly &&
                madeStrength !== 'high_card') ||
              odds.totalOuts >= 8 ||
              (isPreflop && (isPocketPair || highRank >= 12));
            const goodOdds =
              odds.isProfitableCall ||
              odds.potOddsPct <= 24 ||
              nextHitPct >= odds.potOddsPct ||
              (isPreflop && legal.toCallChips <= st.config.bigBlind);
            if (strongCall || goodOdds) {
              structured = {
                title: `Hold’em Coach • Pot Odds ${Math.round(odds.potOddsPct)}%`,
                recommendedLabel: `Call ${formatChipUsd(legal.toCallChips)}`,
                reason:
                  odds.totalOuts > 0
                    ? `${handLabel} with ${odds.totalOuts} outs (~${Math.round(nextHitPct)}% hit) vs ${Math.round(odds.potOddsPct)}% pot odds — profitable call.`
                    : `${handLabel} holds enough strength to call ${formatChipUsd(legal.toCallChips)} into ${formatChipUsd(st.potChips)} (${Math.round(odds.potOddsPct)}% pot odds).`,
              };
            } else {
              structured = {
                title: `Hold’em Coach • Steep Price (${Math.round(odds.potOddsPct)}%)`,
                recommendedLabel: 'Fold',
                reason: isRiverSteepBluffCatcher
                  ? `Steep river bet (${Math.round(odds.potOddsPct)}% pot odds) — ${handLabel} is a thin bluff-catcher; folding protects your stack.`
                  : `Calling ${formatChipUsd(legal.toCallChips)} needs ${Math.round(odds.potOddsPct)}% equity — with ${handLabel} and ${odds.totalOuts} outs, a disciplined fold saves chips.`,
              };
            }
          }
        }
      }
      this.activeHintCaption = structured.reason;
      this.activeStructuredHint = structured;
      return structured;
    }

    if (this.blackjackState) {
      const st = this.blackjackState;
      let structured: StructuredCoachHint;
      if (st.phase === 'betting') {
        const canAfford = Math.floor(st.humanBankrollChips) >= st.config.minBet;
        structured = canAfford
          ? {
              title: 'Blackjack Coach • Ready to Deal',
              recommendedLabel: `Deal ${formatChipUsd(Math.max(st.config.minBet, st.pendingBetChips))}`,
              reason: `Set your chip wager (${formatChipUsd(st.config.minBet)}–${formatChipUsd(Math.min(st.config.maxBet, Math.floor(st.humanBankrollChips)))}) and tap Deal.`,
            }
          : {
              title: 'Blackjack Coach • Rebuy Needed',
              recommendedLabel: 'Rebuy Chips',
              reason: 'Your chip stack is below the table minimum — rebuy fresh chips to deal.',
            };
      } else if (st.phase === 'insurance_offer') {
        structured = {
          title: 'Blackjack Coach • Vegas Basic Strategy',
          recommendedLabel: 'Decline Insurance',
          reason:
            'Basic Strategy always declines Insurance and Even Money — the side bet carries a ~7.4% house edge.',
        };
      } else if (st.phase === 'player_turn') {
        const hand = st.humanHands[st.activeSplitIndex];
        const upcard = st.dealerCards[0];
        const legal = getBlackjackLegalActions(st, 'human');
        if (hand && upcard) {
          const rec = computeVegasBasicStrategyAction(
            hand,
            upcard.rank,
            legal,
            st.config.ruleSet,
            st.config.allowDoubleAfterSplit,
          );
          const handDesc = `${hand.isSoft ? 'Soft' : 'Hard'} ${hand.total}`;
          const upLabel = formatCardBadge(upcard);
          const reasonByAction: Record<typeof rec, string> = {
            HIT: `Basic Strategy hits ${handDesc} vs Dealer ${upLabel} — standing loses more often against this upcard.`,
            STAND: hand.isSplitAce
              ? 'Split Aces take one card each and stand automatically.'
              : !hand.isSoft && hand.total >= 17
                ? `Always stand on ${handDesc} — hitting risks busting a strong made total.`
                : `Basic Strategy stands on ${handDesc} vs Dealer ${upLabel} — let the house take the bust risk.`,
            DOUBLE: `Prime Vegas Double spot: double your wager on ${handDesc} vs Dealer ${upLabel} to press your edge on one draw.`,
            SPLIT: `Basic Strategy splits this pair against Dealer ${upLabel} — two starting hands outperform playing them together.`,
            SURRENDER: `Late Surrender saves half your wager on a tough ${handDesc} vs Dealer ${upLabel}.`,
          };
          structured = {
            title: `Blackjack Coach • Vegas ${st.config.ruleSet.toUpperCase()}`,
            recommendedLabel: rec,
            reason: reasonByAction[rec],
          };
        } else {
          structured = {
            title: 'Blackjack Coach',
            recommendedLabel: 'Stand',
            reason: 'Play your active Blackjack hand.',
          };
        }
      } else {
        structured = {
          title: 'Blackjack Coach',
          recommendedLabel: st.phase === 'hand_over' ? 'Next Hand' : 'Watch Table',
          reason:
            st.phase === 'hand_over'
              ? 'Hand settled — start the next hand when ready.'
              : 'Wait for the tablemates and dealer to finish acting.',
        };
      }
      this.activeHintCaption = structured.reason;
      this.activeStructuredHint = structured;
      return structured;
    }

    return {
      title: 'Table Coach',
      recommendedLabel: 'Play Highlighted Move',
      reason: 'Follow the highlighted table prompt.',
    };
  }

  public requestHint(): string | null {
    this.clearHint();
    if (this.isRoundOrMatchOver() || this.isCpuTurn()) return null;
    if (this.goFishSession) {
      const ph = this.goFishSession.getState().phase;
      if (ph !== 'awaiting_ask' && ph !== 'awaiting_pond_tap' && ph !== 'awaiting_human_reply') {
        return null;
      }
    }
    const structured = this.requestStructuredHint();
    return structured.reason;
  }

  public getOpeningDealFlights(): CardFlightSpec[] {
    const flights: CardFlightSpec[] = [];
    const vis = this.getVisualState();
    const humanSample = vis.humanHand.slice(0, 5).map((h) => h.card);
    const rivalIds = vis.rivals.map((r) => r.playerId);
    const rounds = Math.max(humanSample.length, 4);
    let stepIdx = 0;

    for (let r = 0; r < rounds; r += 1) {
      if (r < humanSample.length) {
        flights.push({
          card: humanSample[r],
          faceUp: true,
          startFaceUp: false,
          from: 'pond',
          to: 'human',
          delayMs: stepIdx * 48,
          durationMs: 360,
          holdDestinationUntilLand: true,
        });
        stepIdx += 1;
      }
      for (const rivalId of rivalIds) {
        const sampleCard = humanSample[r % Math.max(1, humanSample.length)] ?? {
          id: `spades-${((r % 13) + 2) as Rank}`,
          suit: 'spades',
          rank: ((r % 13) + 2) as Rank,
        };
        flights.push({
          card: {
            ...sampleCard,
            id: `deal-back-${rivalId}-${r}`,
          },
          faceUp: false,
          startFaceUp: false,
          from: 'pond',
          to: { rivalId },
          delayMs: stepIdx * 48,
          durationMs: 340,
          holdDestinationUntilLand: false,
        });
        stepIdx += 1;
      }
    }

    if (this.oldMaidState && this.oldMaidState.pairStacks.length > 0) {
      const baseDelay = stepIdx * 38 + 90;
      this.oldMaidState.pairStacks.forEach((ps, pIdx) => {
        const fromEp: CardFlightEndpoint =
          ps.ownerId === 'human' ? 'human' : { rivalId: ps.ownerId };
        ps.cards.forEach((c, cIdx) => {
          flights.push({
            card: c,
            faceUp: true,
            startFaceUp: ps.ownerId === 'human',
            from: fromEp,
            to: { tableStackId: ps.id },
            delayMs: baseDelay + pIdx * 22 + cIdx * 8,
            durationMs: 300,
            holdDestinationUntilLand: true,
          });
        });
      });
    }

    return flights;
  }

  public startNextHand(): StepExecutionResult {
    this.clearHint();
    this.clearRejection();
    this.activeCompletedTrickHold = undefined;
    this.activeWarTieStage = undefined;
    this.activeDeliberation = null;
    this.activeReactionPostures.clear();
    this.activeReactionExpiresAtMs.clear();
    this.activeBanterSlips.clear();
    this.pendingBanterChimes = [];
    this.pendingDirectorBeats = [];
    this.pendingOldMaidCpuPick = null;
    this.banterEngine.resetSessionMemory();
    this.resetBroadcastHandState();
    this.customHandOrder = null;
    this.explicitSelectedCardId = undefined;
    this.goFishSelectedCardId = undefined;
    if (this.goFishSession) {
      this.goFishHookArmed = false;
      this.goFishStrictUndoLocked = false;
      this.goFishSelectedRank = undefined;
      this.goFishSession.startNextHand();
      this.syncGoFishSelections();
    } else if (this.warState) {
      this.clearWarUndoStack();
      const prevCfg = this.warState.config;
      const nextSeed =
        prevCfg.seed !== undefined
          ? ((prevCfg.seed ^ this.warState.seedState ^ 0x5741524e) >>> 0)
          : undefined;
      this.warState = createInitialWarState(
        {
          ...prevCfg,
          seed: nextSeed,
        },
        this.playerName,
      );
    } else if (this.crazyState) {
      this.clearCrazyUndoStack();
      this.crazyState = applyCrazyEightsAction(this.crazyState, { type: 'START_NEXT_HAND' });
    } else if (this.oldMaidState) {
      this.clearOldMaidUndoStack();
      this.oldMaidState = applyOldMaidAction(this.oldMaidState, { type: 'START_NEXT_HAND' });
    } else if (this.ginState) {
      this.clearGinUndoStack();
      this.ginState = applyGinRummyAction(this.ginState, { type: 'START_NEXT_HAND' });
    } else if (this.heartsState) {
      this.clearHeartsUndoStack();
      this.heartsState = applyHeartsAction(this.heartsState, { type: 'START_NEXT_HAND' });
    } else if (this.pokerState) {
      // Tick Stare-Down orbit cooldown & 5-hand AI Tilt counters down cleanly between hands
      if (this.sessionPokerStareDownCooldownHands > 0) {
        this.sessionPokerStareDownCooldownHands = Math.max(
          0,
          this.sessionPokerStareDownCooldownHands - 1,
        );
      }
      for (const [seatId, rem] of Array.from(this.sessionPokerTiltedHandsBySeat.entries())) {
        if (rem <= 1) this.sessionPokerTiltedHandsBySeat.delete(seatId);
        else this.sessionPokerTiltedHandsBySeat.set(seatId, rem - 1);
      }

      const st = this.pokerState;
      const human = st.seats[0];
      const pokerVariant = MultiGameController.resolvePokerVariant(this.config.variantId);
      if (st.phase === 'match_over') {
        const nextSeed =
          st.config.seed !== undefined
            ? ((st.config.seed ^ st.seedState ^ 0x504f4b52) >>> 0)
            : undefined;
        const resetSb = pokerVariant === 'turbo_blinds' ? 15 : st.config.smallBlind;
        const resetBb = pokerVariant === 'turbo_blinds' ? 30 : st.config.bigBlind;
        const resetAnte =
          pokerVariant === 'turbo_blinds'
            ? this.config.houseRules?.pokerAntes === false
              ? 0
              : 5
            : st.config.ante;
        this.sessionPokerBlindLevel = 1;
        if (pokerVariant === 'turbo_blinds') {
          this.sessionPokerStakeTierLabel = 'Turbo Sit-and-Go · Lv 1';
        }
        this.pokerState = createInitialPokerState(
          {
            playerCount: st.config.playerCount,
            opponents: st.config.opponents,
            difficulty: st.config.difficulty,
            smallBlind: resetSb,
            bigBlind: resetBb,
            ante: resetAnte,
            startingStack: st.config.startingStack,
            pacePreset: this.broadcastPacePreset,
            autoRunout: false,
            seed: nextSeed,
          },
          this.playerName,
        );
      } else {
        // Anti-softlock: if Human busted while 2+ rivals still hold chips, cleanly top up Human before next deal!
        if (human && human.stack <= 0) {
          const topUp = st.config.startingStack;
          human.stack = topUp;
          human.eliminated = false;
          st.tableTotalChips += topUp;
        }
        const alive = st.seats.filter((s) => s.stack > 0);
        if (alive.length < 2) {
          const nextSeed =
            st.config.seed !== undefined
              ? ((st.config.seed ^ st.seedState ^ 0x504f4b53) >>> 0)
              : undefined;
          this.sessionPokerBlindLevel = 1;
          this.pokerState = createInitialPokerState(
            {
              playerCount: st.config.playerCount,
              opponents: st.config.opponents,
              difficulty: st.config.difficulty,
              smallBlind: st.config.smallBlind,
              bigBlind: st.config.bigBlind,
              ante: st.config.ante,
              startingStack: st.config.startingStack,
              pacePreset: this.broadcastPacePreset,
              autoRunout: false,
              seed: nextSeed,
            },
            this.playerName,
          );
        } else {
          // Turbo Sit-and-Go: cleanly escalate blinds every 5 hands!
          const nextHandNum = st.handNumber + 1;
          if (pokerVariant === 'turbo_blinds') {
            const ladder: ReadonlyArray<{ sb: number; bb: number; ante: number }> = [
              { sb: 15, bb: 30, ante: 5 },
              { sb: 25, bb: 50, ante: 10 },
              { sb: 50, bb: 100, ante: 15 },
              { sb: 100, bb: 200, ante: 25 },
              { sb: 200, bb: 400, ante: 50 },
            ];
            const lvlIdx = Math.min(ladder.length - 1, Math.floor((nextHandNum - 1) / 5));
            const rung = ladder[lvlIdx];
            this.sessionPokerBlindLevel = lvlIdx + 1;
            st.config.smallBlind = rung.sb;
            st.config.bigBlind = rung.bb;
            st.config.ante = this.config.houseRules?.pokerAntes === false ? 0 : rung.ante;
            this.sessionPokerStakeTierLabel = `Turbo Sit-and-Go · Lv ${this.sessionPokerBlindLevel}`;
          }
          this.pokerState = applyPokerAction(st, { type: 'START_NEXT_HAND' });
        }
      }
    } else if (this.blackjackState) {
      if (this.pendingBlackjackDoubleReveal) {
        this.blackjackState = this.pendingBlackjackDoubleReveal.postState;
        this.pendingBlackjackDoubleReveal = null;
      }
      let nextBj = this.blackjackState;
      if (nextBj.phase === 'hand_over') {
        // Keep animal tablemates funded across long sessions so the table never goes silent!
        for (const tm of nextBj.tablemates) {
          if (tm.bankrollChips < nextBj.config.minBet) {
            nextBj = applyBlackjackAction(nextBj, {
              type: 'REBUY',
              actorId: tm.seatId,
              amountChips: nextBj.config.startingBankroll,
            });
          }
        }
        nextBj = applyBlackjackAction(nextBj, { type: 'START_NEXT_HAND' });
      }
      this.blackjackState = nextBj;
    }
    this.initialHandTableSnapshot = this.captureCurrentTableSnapshot();
    this.triggerOpeningWaveSpotlightIfAny();
    this.pushDirectorBeat({
      kind: 'hand_deal_shuffle',
      actorCompass: 'south',
      intensity: 'normal',
    });
    const rivals = this.getSeatedRivalSummaries();
    if (rivals.length > 0 && !(this.heartsState && this.heartsState.phase === 'passing')) {
      const lead = rivals[0];
      this.emitTableBanter(
        {
          trigger: 'opening_deal',
          speakerId: lead.playerId,
          speakerMascot: lead.mascotId,
          targetName: this.playerName,
        },
        false,
        'speaking',
      );
    }
    return {
      audioEvents: this.drainBanterChimes(['card_riffle']),
      flights: this.getOpeningDealFlights(),
      directorBeats: this.drainDirectorBeats(),
    };
  }

  public shuffleOwnFan(): StepExecutionResult | null {
    const inactive = this.rejectIfInactiveTurn({ target: 'coin' });
    if (inactive === null) return null;
    return this.executeOldMaidFanMix(false);
  }

  /**
   * Live defensive fan shuffle (`Mix Hand` console chip): callable even while a neighbor is eyeing your fan
   * without interrupting or re-entering the active CPU turn loop.
   */
  public handleOldMaidDefensiveMix(): StepExecutionResult | null {
    if (this.isRoundOrMatchOver()) {
      return this.rejectIfInactiveTurn({ target: 'coin' }) as null;
    }
    return this.executeOldMaidFanMix(this.isCpuTurn());
  }

  private executeOldMaidFanMix(duringCpuTurn: boolean): StepExecutionResult | null {
    if (!this.oldMaidState || this.oldMaidState.phase !== 'playing') {
      return this.rejectTap('Fan shuffle is only used in Old Maid!', { target: 'coin' });
    }
    if (this.oldMaidState.players[0].hand.length <= 1) {
      return this.rejectTap('Need at least 2 cards in hand to shuffle your fan!', {
        target: 'coin',
      });
    }
    this.clearRejection();
    this.hasExplicitHandSortOverride = false;
    this.customHandOrder = null;
    this.explicitSelectedCardId = undefined;
    this.oldMaidState = applyOldMaidAction(this.oldMaidState, {
      type: 'SHUFFLE_OWN_FAN',
      actorId: 'human',
    });
    if (this.pendingOldMaidCpuPick?.donorId === 'human') {
      this.pendingOldMaidCpuPick = null;
    }
    return {
      audioEvents: ['brass_coin'],
      useSurfaceCardSlide: true,
      isPassiveDuringCpuTurn: duringCpuTurn,
    };
  }

  /**
   * Direct tactile tabletop play/ask verb for live 3D pointer interaction (mouse click after hover,
   * upward drag/flick onto the baize, or poise-then-tap-table).
   */
  public directPlayOrAskHandCard(
    clickKey: string,
    explicitRivalId?: string,
  ): StepExecutionResult | null {
    const inactive = this.rejectIfInactiveTurn({ cardId: clickKey });
    if (inactive === null) return null;

    if (this.goFishSession) {
      const st = this.goFishSession.getState();
      if (st.phase === 'awaiting_human_reply' && st.pendingHumanReply) {
        const matchCnt = st.players[0].hand.filter((c) => c.rank === st.pendingHumanReply!.rank).length;
        const clicked = st.players[0].hand.find((c) => c.id === clickKey);
        if (matchCnt > 0 && clicked?.rank === st.pendingHumanReply.rank) {
          return this.handleGoFishHumanReply();
        }
        return this.rejectTap(
          matchCnt > 0
            ? `Tap your ${getRankPluralLabel(st.pendingHumanReply.rank)} or click Hand Over to answer ${st.pendingHumanReply.askerName}!`
            : `You hold zero ${getRankPluralLabel(st.pendingHumanReply.rank)} — click Go Fish! to answer ${st.pendingHumanReply.askerName}!`,
          { cardId: clickKey },
        );
      }
      if (st.phase === 'awaiting_pond_tap') {
        return this.rejectTap('Go Fish! Pick any card from the center Pond first!', {
          cardId: clickKey,
          target: 'pond',
        });
      }
      if (st.phase === 'awaiting_ask') {
        const human = st.players[0];
        const specificCard = !clickKey.startsWith('rank:')
          ? human.hand.find((c) => c.id === clickKey)
          : undefined;
        const rankNum = clickKey.startsWith('rank:')
          ? (Number(clickKey.replace('rank:', '')) as Rank)
          : specificCard?.rank;
        if (rankNum && human.hand.some((c) => c.rank === rankNum)) {
          const minMeld = st.config.rulePreset === 'club' ? 3 : 4;
          const heldOfRank = human.hand.filter((c) => c.rank === rankNum).length;
          // Holding all 4 cards of a rank can never be asked (0 copies remain); always slam the Book cleanly!
          if (heldOfRank >= 4) {
            return this.handleGoFishSlamMeld(rankNum);
          }
          if (!explicitRivalId && st.config.interactiveHuman && heldOfRank >= minMeld) {
            return this.handleGoFishSlamMeld(rankNum);
          }
          // When 3 of this rank already sit in an open Trio on the table and human holds the 4th, capping is ALWAYS the real card play!
          const capable = this.goFishSession.getCapableRanksForHuman();
          if (capable.includes(rankNum)) {
            return this.handleTableStackClick(`cap:${rankNum}`);
          }
          if (st.melds.some((m) => m.rank === rankNum)) {
            return this.rejectTap(
              'That set is already on the table — tap Cap 4th instead!',
              { cardId: specificCard?.id ?? clickKey, target: 'table' },
            );
          }
          if (explicitRivalId) {
            this.setGoFishTarget(explicitRivalId);
          }
          const targetId = this.goFishSession.resolveTargetId(
            explicitRivalId ?? this.goFishSelectedTargetId,
          );
          if (targetId) {
            this.goFishSelectedRank = rankNum;
            this.goFishSelectedTargetId = targetId;
            return this.executeGoFishAsk(targetId, rankNum);
          }
        }
      }
    }

    if (this.oldMaidState && this.oldMaidState.config.manualHumanPairs) {
      const human = this.oldMaidState.players[0];
      const flicked = human.hand.find((c) => c.id === clickKey);
      if (flicked && !isCardUnpairableOldMaid(flicked, this.oldMaidState.config.mode)) {
        const twin = human.hand.find(
          (c) =>
            c.id !== flicked.id &&
            !isCardUnpairableOldMaid(c, this.oldMaidState!.config.mode) &&
            c.rank === flicked.rank,
        );
        if (twin) {
          return this.handleLayOldMaidPairs(flicked.id, twin.id);
        }
      }
    }

    return this.commitHandCardInternal(clickKey);
  }

  public handleHandCardClick(clickKey: string): StepExecutionResult | null {
    const allowOldMaidOffTurn =
      Boolean(
        this.oldMaidState &&
          this.oldMaidState.phase === 'playing' &&
          this.oldMaidState.config.mode !== 'classic',
      ) && !this.isRoundOrMatchOver();
    if (this.twoStepCardConfirm && !allowOldMaidOffTurn) {
      const inactive = this.rejectIfInactiveTurn({ cardId: clickKey });
      if (inactive === null) return null;

      const bypassTwoStep =
        Boolean(this.oldMaidState) ||
        Boolean(this.heartsState && this.heartsState.phase === 'passing') ||
        Boolean(
          this.warState &&
            ((this.warState.players[0].reserve.length <= 1 &&
              this.warState.config.mode !== 'tactical') ||
              (this.warState.phase === 'in_war_tie' &&
                this.warState.warStakesLaidCount < this.warState.warRequiredBurnCount)),
        );

      if (!bypassTwoStep) {
        const preview = this.previewCardAction(clickKey);
        if (preview && preview.canCommit && this.explicitSelectedCardId !== preview.cardId) {
          this.selectHandCard(preview.cardId);
          return { audioEvents: [], useSurfaceCardSlide: true };
        }
      }
    }
    return this.commitHandCardInternal(clickKey);
  }

  private commitHandCardInternal(clickKey: string): StepExecutionResult | null {
    this.beginActionStep();
    const isLiveOldMaidDefense =
      Boolean(
        this.oldMaidState &&
          this.oldMaidState.phase === 'playing' &&
          this.oldMaidState.config.mode !== 'classic',
      ) &&
      !this.isRoundOrMatchOver() &&
      this.isCpuTurn();
    if (!isLiveOldMaidDefense) {
      const inactive = this.rejectIfInactiveTurn({ cardId: clickKey });
      if (inactive === null) return null;
    }

    if (this.goFishSession) {
      const st = this.goFishSession.getState();
      if (st.phase === 'awaiting_human_reply' && st.pendingHumanReply) {
        const matchCnt = st.players[0].hand.filter((c) => c.rank === st.pendingHumanReply!.rank).length;
        const clicked = st.players[0].hand.find((c) => c.id === clickKey);
        if (matchCnt > 0 && clicked?.rank === st.pendingHumanReply.rank) {
          return this.handleGoFishHumanReply();
        }
        return this.rejectTap(
          matchCnt > 0
            ? `Tap your ${getRankPluralLabel(st.pendingHumanReply.rank)} or click Hand Over to answer ${st.pendingHumanReply.askerName}!`
            : `You hold zero ${getRankPluralLabel(st.pendingHumanReply.rank)} — click Go Fish! to answer ${st.pendingHumanReply.askerName}!`,
          { cardId: clickKey },
        );
      }
      if (st.phase === 'awaiting_pond_tap') {
        return this.rejectTap('Go Fish! Tap the center Pond to draw your card first!', {
          cardId: clickKey,
          target: 'pond',
        });
      }
      if (st.phase !== 'awaiting_ask') {
        return this.rejectTap('Wait for the next Ask phase!', { cardId: clickKey });
      }
      const human = st.players[0];
      const specificCard = !clickKey.startsWith('rank:')
        ? human.hand.find((c) => c.id === clickKey)
        : undefined;
      const rankNum = clickKey.startsWith('rank:')
        ? (Number(clickKey.replace('rank:', '')) as Rank)
        : specificCard?.rank;
      if (!rankNum || !Number.isFinite(rankNum) || !human.hand.some((c) => c.rank === rankNum)) {
        return this.rejectTap('You can only ask for a rank you currently hold in your hand!', {
          cardId: clickKey,
        });
      }

      this.clearRejection();
      const minMeld = st.config.rulePreset === 'club' ? 3 : 4;
      const heldOfRank = human.hand.filter((c) => c.rank === rankNum).length;
      const capable = this.goFishSession.getCapableRanksForHuman();
      if (capable.includes(rankNum)) {
        if (this.goFishSelectedRank === rankNum) {
          return this.handleTableStackClick(`cap:${rankNum}`);
        }
        this.goFishSelectedRank = rankNum;
        this.goFishSelectedCardId = specificCard?.id;
        return { audioEvents: [], useSurfaceCardSlide: true };
      }
      if (st.melds.some((m) => m.rank === rankNum)) {
        return this.rejectTap(
          'That set is already on the table — tap Cap 4th instead!',
          { cardId: specificCard?.id ?? clickKey, target: 'table' },
        );
      }
      if (heldOfRank >= 4 || (st.config.interactiveHuman && heldOfRank >= minMeld)) {
        if (this.goFishSelectedRank === rankNum || (!st.config.interactiveHuman && heldOfRank >= 4)) {
          return this.handleGoFishSlamMeld(rankNum);
        }
        this.goFishSelectedRank = rankNum;
        this.goFishSelectedCardId = specificCard?.id;
        return { audioEvents: [], useSurfaceCardSlide: true };
      }

      // Ergonomic 1/2-tap Ask: if this rank is ALREADY lifted/selected and a valid target is set, tapping it again immediately asks!
      if (this.goFishSelectedRank === rankNum) {
        if (this.goFishSelectedTargetId) {
          return this.executeGoFishAsk(this.goFishSelectedTargetId, rankNum);
        }
        const capRank = capable[0];
        return this.rejectTap(
          capable.length > 0
            ? `Tap the ${getRankPluralLabel(capRank)} Trio stack on the table to cap your 4th card!`
            : 'Select a seated rival holding cards to ask!',
          { cardId: clickKey },
        );
      }
      this.clearHint();
      this.goFishSelectedRank = rankNum;
      if (specificCard) {
        this.explicitSelectedCardId = specificCard.id;
        this.goFishSelectedCardId = specificCard.id;
      } else {
        this.explicitSelectedCardId = undefined;
        this.goFishSelectedCardId = human.hand.find((c) => c.rank === rankNum)?.id;
      }
      return { audioEvents: [], useSurfaceCardSlide: true };
    }

    if (this.warState) {
      const human = this.warState.players[0];
      const warCpu = this.warState.players[1];

      // Interactive step-by-step War laying (1... 2... 3... FLIP!):
      // While burn stakes remain unlaid, each tap lays 1 face-down burn card per side onto the duel mat!
      if (
        this.warState.phase === 'in_war_tie' &&
        this.warState.warStakesLaidCount < this.warState.warRequiredBurnCount
      ) {
        this.clearHint();
        this.clearRejection();
        this.explicitSelectedCardId = undefined;
        this.warPotCollectPending = false;
        this.warPotCleared = false;
        this.lastWarRecycledPlayerIds = [];
        this.warPeelSqueezeProgress = 0;
        if (this.isStrictAntiXRayMode()) {
          this.clearWarUndoStack();
        } else {
          this.pushWarUndoSnapshot();
        }
        const prevPotLen = this.warState.pot.length;
        this.warState = advanceWarStakeStep(this.warState);
        const newlyLaid = this.warState.pot.slice(prevPotLen);
        const stepIndex = this.warState.warStakesLaidCount;
        this.activeWarSpoilsReveal = null;
        this.activeWarResolvedChoreography = null;
        this.activeWarTieStage = this.buildInteractiveWarTieStage(this.warState);

        this.pushDirectorBeat({
          kind: 'war_burn_step',
          phase: 'pre_reveal',
          actorId: 'human',
          actorCompass: 'south',
          mascotId: warCpu.mascotId,
          cards: newlyLaid.map((e) => ({ ...e.card })),
          pointsDelta: this.warState.pot.length,
          stepIndex,
          intensity: stepIndex >= this.warState.warRequiredBurnCount ? 'dramatic' : 'normal',
          label: `Burn ${stepIndex}/${this.warState.warRequiredBurnCount}`,
        });

        const burnAudio: AudioEventId[] =
          stepIndex >= this.warState.warRequiredBurnCount ? ['brass_coin'] : [];
        if (this.warState.recycledWonPilePlayerIds && this.warState.recycledWonPilePlayerIds.length > 0) {
          this.lastWarRecycledPlayerIds = [...this.warState.recycledWonPilePlayerIds];
          burnAudio.push('card_riffle');
          for (const recId of this.lastWarRecycledPlayerIds) {
            this.pushDirectorBeat({
              kind: 'war_recycle_won_pile',
              phase: 'resolve',
              actorId: recId,
              actorCompass: recId === 'human' ? 'south' : 'north',
              mascotId: recId === 'human' ? undefined : warCpu.mascotId,
              intensity: 'normal',
              label: recId === 'human' ? 'Shuffled Won Pile!' : `${shortPartnerName(warCpu.name)} Shuffled Won Pile!`,
            });
          }
        }

        const burnFlights: CardFlightSpec[] = newlyLaid.map((entry, idx) => ({
          card: { ...entry.card },
          faceUp: false,
          startFaceUp: false,
          from: entry.ownerId === 'human' ? 'pond' : 'war_cpu_deck',
          to: 'discard',
          delayMs: idx * 110,
          durationMs: 290,
          holdDestinationUntilLand: true,
        }));

        return {
          audioEvents: this.drainBanterChimes(burnAudio),
          useSurfaceCardSlide: true,
          flights: burnFlights.length > 0 ? burnFlights : undefined,
          directorBeats: this.drainDirectorBeats(),
          warTieStage: this.activeWarTieStage,
          recommendedDwellMs: stepIndex >= this.warState.warRequiredBurnCount ? 560 : 460,
        };
      }

      if (human.reserve.length === 0) {
        return this.rejectTap('No cards remaining in your Reserve!', { cardId: clickKey });
      }
      if (!clickKey || !human.reserve.some((c) => c.id === clickKey)) {
        return this.rejectTap(
          this.warState.config.mode === 'tactical'
            ? 'Choose one of the Soldiers currently in your 3-Card Reserve!'
            : 'Tap your top Soldier card or Flip to battle!',
          { cardId: clickKey },
        );
      }
      const wasRoundOver = this.isRoundOrMatchOver();
      this.clearHint();
      this.clearRejection();
      this.explicitSelectedCardId = undefined;
      this.warPotCollectPending = false;
      this.warPotCleared = false;
      this.lastWarRecycledPlayerIds = [];
      if (this.isStrictAntiXRayMode()) {
        this.clearWarUndoStack();
      } else {
        this.pushWarUndoSnapshot();
      }
      const prevWarDepth = this.warState.warDepth;
      const prevPot = this.warState.pot.map((e) => ({ ...e, card: { ...e.card } }));
      const prevHumanTotal = getTotalWarCards(this.warState.players[0]);
      const prevCpuTotal = getTotalWarCards(this.warState.players[1]);
      const prevWarLeaderId =
        prevHumanTotal > prevCpuTotal
          ? 'human'
          : prevCpuTotal > prevHumanTotal
            ? this.warState.players[1].id
            : this.lastNonTiedWarLeaderId;
      if (prevHumanTotal !== prevCpuTotal) {
        this.lastNonTiedWarLeaderId = prevWarLeaderId;
      }
      const prevHumanCardIds = new Set<string>([
        ...this.warState.players[0].reserve.map((c) => c.id),
        ...this.warState.players[0].drawDeck.map((c) => c.id),
        ...this.warState.players[0].spoils.map((c) => c.id),
      ]);

      this.warPeelSqueezeProgress = 0;
      this.warState = playWarDuelStep(this.warState, clickKey, { interactiveWarStakes: true });
      const last = this.warState.lastDuel;
      const latestWarEv = this.warState.history[this.warState.history.length - 1];

      if (this.warState.phase === 'in_war_tie') {
        this.activeWarSpoilsReveal = null;
        this.activeWarResolvedChoreography = null;
        this.activeWarTieStage = this.buildInteractiveWarTieStage(this.warState);
        this.emitCamaraderieBeat('war_tie', { actorId: 'human', durationMs: 1350 });
        if (this.warState.warDepth >= 2) {
          this.setActiveRivalryArc(
            {
              kind: 'war_double_war',
              actorId: 'human',
              targetId: warCpu.id,
              count: this.warState.warDepth,
              label: `DOUBLE WAR • ${this.warState.pot.length} CARDS`,
            },
            3200,
          );
        }
      } else if (
        (prevWarDepth > 0 || last?.wasWar || (prevPot.length > 0 && this.warState.phase === 'match_over')) &&
        this.warState.warDepth === 0
      ) {
        this.activeWarSpoilsReveal = null;
        this.activeWarResolvedChoreography = null;
        let effectivePrevPot: WarPotEntry[] = prevPot;
        if (latestWarEv?.kind === 'exhausted_win' && last?.winnerId) {
          const winnerSeat = this.warState.players.find((p) => p.id === last.winnerId);
          if (winnerSeat && latestWarEv.potSize > prevPot.length + 2) {
            const potSlice =
              this.warState.lastRoundPotCards && this.warState.lastRoundPotCards.length > 0
                ? this.warState.lastRoundPotCards.map((e) => e.card)
                : winnerSeat.spoils.slice(-latestWarEv.potSize);
            const knownIds = new Set<string>([
              ...prevPot.map((e) => e.card.id),
              last.humanCard.id,
              last.cpuCard.id,
            ]);
            const extraBurned: WarPotEntry[] = potSlice
              .filter((c) => !knownIds.has(c.id))
              .map((c) => ({
                ownerId: prevHumanCardIds.has(c.id) ? 'human' : warCpu.id,
                card: { ...c },
                faceUp: false,
              }));
            if (extraBurned.length > 0) {
              effectivePrevPot = [...prevPot, ...extraBurned];
            }
          }
        }
        const resolvedWarDepth = Math.max(1, prevWarDepth, latestWarEv?.warDepth ?? 0);
        this.activeWarTieStage = this.buildWarResolvedStage(
          effectivePrevPot,
          resolvedWarDepth,
          this.warState,
        );
        if (last?.winnerId) {
          this.warPotCollectPending = true;
          this.warPotCleared = false;
          if (last.winnerId === 'human') {
            if (resolvedWarDepth >= 2) {
              this.handWarDoubleWarWon = true;
            }
            const buriedRoyals = (this.activeWarTieStage?.spoilsReveal?.burnedCardsRevealed ?? []).filter(
              (c) => c.rank >= 13,
            );
            if (buriedRoyals.length >= 2) {
              this.handWarRoyalHeist = true;
            }
          }
          this.emitCamaraderieBeat('war_spoils', {
            winnerId: last.winnerId,
            victimId: last.winnerId === 'human' ? warCpu.id : 'human',
            durationMs: WAR_SPOILS_REVEAL_DURATION_MS,
          });
        }
      } else {
        this.activeWarTieStage = undefined;
        this.activeWarSpoilsReveal = null;
        this.activeWarResolvedChoreography = null;
        if (last?.winnerId) {
          this.warPotCollectPending = true;
          this.warPotCleared = false;
        }
      }

      if (this.warState.phase !== 'in_war_tie' && last?.winnerId) {
        const streakWinner = last.winnerId;
        const nextStreak =
          this.sessionWarStreak.winnerId === streakWinner ? this.sessionWarStreak.count + 1 : 1;
        this.sessionWarStreak = { winnerId: streakWinner, count: nextStreak };
        const streakLoser = streakWinner === 'human' ? warCpu.id : 'human';
        const nextHumanTotal = getTotalWarCards(this.warState.players[0]);
        const nextCpuTotal = getTotalWarCards(this.warState.players[1]);
        const nextWarLeaderId =
          nextHumanTotal > nextCpuTotal
            ? 'human'
            : nextCpuTotal > nextHumanTotal
              ? warCpu.id
              : null;
        if (nextWarLeaderId) {
          this.lastNonTiedWarLeaderId = nextWarLeaderId;
        }
        if (nextStreak >= 3) {
          const who = streakWinner === 'human' ? this.playerName : shortPartnerName(warCpu.name);
          this.setActiveRivalryArc(
            {
              kind: 'war_hot_streak',
              actorId: streakWinner,
              targetId: streakLoser,
              count: nextStreak,
              label: `${who} ${nextStreak}-duel streak`,
            },
            2800,
          );
        } else if (
          this.warState.roundNumber >= 4 &&
          this.warState.phase === 'awaiting_play' &&
          prevWarLeaderId &&
          nextWarLeaderId &&
          nextWarLeaderId !== prevWarLeaderId
        ) {
          const leaderName =
            nextWarLeaderId === 'human' ? this.playerName : shortPartnerName(warCpu.name);
          this.setActiveRivalryArc(
            {
              kind: 'war_lead_flip',
              actorId: nextWarLeaderId,
              targetId: prevWarLeaderId,
              count: Math.abs(nextHumanTotal - nextCpuTotal),
              label: `${leaderName} takes the lead!`,
            },
            2600,
          );
        }
        if (!last.wasWar) {
          const hiRank = Math.max(last.humanCard.rank, last.cpuCard.rank);
          const loRank = Math.min(last.humanCard.rank, last.cpuCard.rank);
          if (hiRank === 14 && loRank >= 12) {
            this.emitMicroVictoryBeat({
              kind: 'war_royal_clash',
              winnerId: streakWinner,
              humanCard: last.humanCard,
              cpuCard: last.cpuCard,
              streakCount: nextStreak,
              durationMs: 950,
            });
            this.emitCamaraderieBeat('war_royal_clash', {
              winnerId: streakWinner,
              victimId: streakLoser,
              durationMs: 1300,
            });
          } else if (hiRank - loRank === 1 && hiRank >= 11) {
            this.emitMicroVictoryBeat({
              kind: 'war_near_miss',
              winnerId: streakWinner,
              humanCard: last.humanCard,
              cpuCard: last.cpuCard,
              streakCount: nextStreak,
              durationMs: 900,
            });
            this.emitCamaraderieBeat('war_near_miss', {
              winnerId: streakWinner,
              victimId: streakLoser,
              durationMs: 1200,
            });
          }
        }
      }

      const spoilsReveal = this.activeWarTieStage?.spoilsReveal ?? null;
      if (latestWarEv) {
        const winnerPlayer = latestWarEv.winnerId
          ? this.warState.players.find((p) => p.id === latestWarEv.winnerId)
          : undefined;
        const loserPlayer = latestWarEv.winnerId
          ? this.warState.players.find((p) => p.id !== latestWarEv.winnerId)
          : undefined;
        this.recordHandBroadcastBeat({
          turn: latestWarEv.roundNumber,
          actorId: winnerPlayer?.id ?? 'human',
          actorName: winnerPlayer?.name ?? this.playerName,
          victimId: loserPlayer?.id,
          victimName: loserPlayer?.name,
          kind: latestWarEv.kind,
          cards:
            spoilsReveal && spoilsReveal.stolenFromLoserRoyals.length > 0
              ? spoilsReveal.stolenFromLoserRoyals
              : [latestWarEv.humanCard, latestWarEv.cpuCard],
          pointsDelta: latestWarEv.potSize,
          summary: latestWarEv.message,
        });
      }

      if (last && warCpu.mascotId) {
        if (this.warState.phase === 'in_war_tie') {
          this.triggerPartnerReaction(warCpu.id, 'surprised_jolt', 2100);
          this.emitTableBanter(
            {
              trigger: 'war_tie_clash',
              speakerId: warCpu.id,
              speakerMascot: warCpu.mascotId,
              rank: last.cpuCard.rank,
              suit: last.cpuCard.suit,
              priorityOverride: this.warState.warDepth >= 2 ? 'P0' : 'P1',
            },
            true,
            'surprised_jolt',
          );
          this.pushDirectorBeat({
            kind: 'war_tie_buildup',
            phase: 'pre_reveal',
            actorId: 'human',
            actorCompass: 'south',
            mascotId: warCpu.mascotId,
            cards: [last.humanCard, last.cpuCard],
            pointsDelta: this.warState.pot.length,
            intensity: 'dramatic',
            bystanderReactions: this.buildDramaticBystanderReactions([], 'war_clash'),
          });
          this.pushDirectorBeat({
            kind: 'war_tie_clash',
            actorId: 'human',
            actorCompass: 'south',
            mascotId: warCpu.mascotId,
            cards: [last.humanCard, last.cpuCard],
            intensity: 'dramatic',
          });
        } else if (last.wasWar && last.winnerId === warCpu.id) {
          this.triggerPartnerReaction(warCpu.id, 'celebrate_nod', 2300);
          if (spoilsReveal && spoilsReveal.stolenFromLoserRoyals.length > 0) {
            this.emitTableBanter(
              {
                trigger: 'war_stolen_royal_won',
                speakerId: warCpu.id,
                speakerMascot: warCpu.mascotId,
                targetName: this.playerName,
                rank: spoilsReveal.stolenFromLoserRoyals[0]?.rank ?? last.cpuCard.rank,
                suit: spoilsReveal.stolenFromLoserRoyals[0]?.suit ?? last.cpuCard.suit,
                pointsDelta: spoilsReveal.spoilsCount,
                stolenRoyalsLabel: formatStolenRoyalsLabel(spoilsReveal.stolenFromLoserRoyals),
                maxLengthMode: 'air_pocket',
              },
              true,
              'celebrate_nod',
            );
          } else {
            this.emitTableBanter(
              {
                trigger: 'war_pot_swept',
                speakerId: warCpu.id,
                speakerMascot: warCpu.mascotId,
                rank: last.cpuCard.rank,
                pointsDelta: spoilsReveal?.spoilsCount ?? prevPot.length + 2,
              },
              true,
              'celebrate_nod',
            );
          }
          if (spoilsReveal) {
            this.pushDirectorBeat({
              kind: 'war_spoils_reveal',
              phase: 'post_reveal',
              actorId: spoilsReveal.winnerId,
              actorCompass: spoilsReveal.winnerCompass,
              mascotId: warCpu.mascotId,
              cards:
                spoilsReveal.stolenFromLoserRoyals.length > 0
                  ? spoilsReveal.stolenFromLoserRoyals
                  : spoilsReveal.capturedRoyals,
              pointsDelta: spoilsReveal.spoilsCount,
              intensity: 'dramatic',
            });
          }
          this.pushDirectorBeat({
            kind: 'big_score_or_book',
            actorId: warCpu.id,
            actorCompass: 'north',
            mascotId: warCpu.mascotId,
            pointsDelta: spoilsReveal?.spoilsCount ?? prevPot.length + 2,
            intensity: 'dramatic',
          });
        } else if (last.wasWar && last.winnerId === 'human') {
          this.triggerPartnerReaction(warCpu.id, 'caught_groan', 2300);
          if (spoilsReveal && spoilsReveal.stolenFromLoserRoyals.length > 0) {
            this.emitTableBanter(
              {
                trigger: 'war_stolen_royal',
                speakerId: warCpu.id,
                speakerMascot: warCpu.mascotId,
                targetName: this.playerName,
                rank: spoilsReveal.stolenFromLoserRoyals[0]?.rank ?? last.humanCard.rank,
                suit: spoilsReveal.stolenFromLoserRoyals[0]?.suit ?? last.humanCard.suit,
                pointsDelta: spoilsReveal.spoilsCount,
                stolenRoyalsLabel: formatStolenRoyalsLabel(spoilsReveal.stolenFromLoserRoyals),
                maxLengthMode: 'air_pocket',
              },
              true,
              'caught_groan',
            );
          } else {
            this.emitTableBanter(
              {
                trigger: 'war_upset',
                speakerId: warCpu.id,
                speakerMascot: warCpu.mascotId,
                rank: last.humanCard.rank,
                pointsDelta: spoilsReveal?.spoilsCount ?? prevPot.length + 2,
              },
              true,
              'caught_groan',
            );
          }
          if (spoilsReveal) {
            this.pushDirectorBeat({
              kind: 'war_spoils_reveal',
              phase: 'post_reveal',
              actorId: spoilsReveal.winnerId,
              actorCompass: spoilsReveal.winnerCompass,
              mascotId: warCpu.mascotId,
              cards:
                spoilsReveal.stolenFromLoserRoyals.length > 0
                  ? spoilsReveal.stolenFromLoserRoyals
                  : spoilsReveal.capturedRoyals,
              pointsDelta: spoilsReveal.spoilsCount,
              intensity: 'dramatic',
            });
          }
          this.pushDirectorBeat({
            kind: 'big_score_or_book',
            actorId: 'human',
            actorCompass: 'south',
            mascotId: warCpu.mascotId,
            pointsDelta: spoilsReveal?.spoilsCount ?? prevPot.length + 2,
            intensity: 'dramatic',
          });
        } else if (last.winnerId === warCpu.id) {
          const hiRank = Math.max(last.humanCard.rank, last.cpuCard.rank);
          const loRank = Math.min(last.humanCard.rank, last.cpuCard.rank);
          const isDramaticNonWarFlip =
            (hiRank === 14 && loRank >= 12) ||
            (hiRank - loRank === 1 && hiRank >= 11) ||
            this.sessionWarStreak.count >= 3 ||
            this.activeRivalryArc?.arc.kind === 'war_lead_flip' ||
            (this.warState.recycledWonPilePlayerIds?.length ?? 0) > 0;
          this.triggerPartnerReaction(warCpu.id, 'celebrate_nod', 1550);
          if (!this.isRoundOrMatchOver()) {
            this.emitTableBanter(
              {
                trigger: 'war_clash',
                speakerId: warCpu.id,
                speakerMascot: warCpu.mascotId,
                rank: last.cpuCard.rank,
                suit: last.cpuCard.suit,
                ...(isDramaticNonWarFlip ? { priorityOverride: 'P1' as const } : {}),
              },
              isDramaticNonWarFlip,
              'celebrate_nod',
            );
          }
          this.pushDirectorBeat({
            kind: 'rival_play',
            actorId: warCpu.id,
            actorCompass: 'north',
            mascotId: warCpu.mascotId,
            cards: [last.cpuCard],
            intensity: isDramaticNonWarFlip ? 'normal' : 'subtle',
          });
        } else if (last.winnerId === 'human') {
          const hiRank = Math.max(last.humanCard.rank, last.cpuCard.rank);
          const loRank = Math.min(last.humanCard.rank, last.cpuCard.rank);
          const isDramaticNonWarFlip =
            (hiRank === 14 && loRank >= 12) ||
            (hiRank - loRank === 1 && hiRank >= 11) ||
            this.sessionWarStreak.count >= 3 ||
            this.activeRivalryArc?.arc.kind === 'war_lead_flip' ||
            (this.warState.recycledWonPilePlayerIds?.length ?? 0) > 0;
          this.triggerPartnerReaction(warCpu.id, 'caught_groan', 1550);
          if (!this.isRoundOrMatchOver()) {
            this.emitTableBanter(
              {
                trigger: last.cpuCard.rank >= 11 || isDramaticNonWarFlip ? 'war_upset' : 'losing_grumble',
                speakerId: warCpu.id,
                speakerMascot: warCpu.mascotId,
                rank: last.humanCard.rank,
                suit: last.humanCard.suit,
                ...(isDramaticNonWarFlip ? { priorityOverride: 'P1' as const } : {}),
              },
              isDramaticNonWarFlip,
              'caught_groan',
            );
          }
          this.pushDirectorBeat({
            kind: 'rival_play',
            actorId: warCpu.id,
            actorCompass: 'north',
            mascotId: warCpu.mascotId,
            cards: [last.cpuCard],
            intensity: isDramaticNonWarFlip ? 'normal' : 'subtle',
          });
        }
      }
      this.maybeEmitCrossGameStakesBeats();
      this.maybeEmitEndOfHandBanterAndBeat(wasRoundOver);

      const isTacticalWar = this.warState.config.mode === 'tactical';
      const warFlights: CardFlightSpec[] = [];
      if (last) {
        warFlights.push(
          {
            card: last.humanCard,
            faceUp: true,
            startFaceUp: isTacticalWar,
            from: isTacticalWar ? 'human' : 'pond',
            to: 'discard',
            delayMs: 0,
            durationMs: 380,
            holdDestinationUntilLand: true,
          },
          {
            card: last.cpuCard,
            faceUp: true,
            startFaceUp: false,
            from: 'war_cpu_deck',
            to: 'discard',
            delayMs: 15,
            durationMs: 380,
            holdDestinationUntilLand: true,
          },
        );
      }

      const warAudio: AudioEventId[] =
        this.warState.warDepth > prevWarDepth ? ['hook_call'] : last?.wasWar ? ['trio_chime'] : [];
      if (this.warState.recycledWonPilePlayerIds && this.warState.recycledWonPilePlayerIds.length > 0) {
        this.lastWarRecycledPlayerIds = [...this.warState.recycledWonPilePlayerIds];
        warAudio.push('card_riffle');
        for (const recId of this.lastWarRecycledPlayerIds) {
          this.pushDirectorBeat({
            kind: 'war_recycle_won_pile',
            phase: 'resolve',
            actorId: recId,
            actorCompass: recId === 'human' ? 'south' : 'north',
            mascotId: recId === 'human' ? undefined : warCpu.mascotId,
            intensity: 'normal',
            label:
              recId === 'human'
                ? 'Shuffled Won Pile!'
                : `${shortPartnerName(warCpu.name)} Shuffled Won Pile!`,
          });
        }
      }
      return {
        audioEvents: this.drainBanterChimes(warAudio),
        useSurfaceCardSlap: true,
        flight: last ? { card: last.humanCard, faceUp: true, from: 'human', to: 'discard' } : undefined,
        flights: warFlights.length > 0 ? warFlights : undefined,
        directorBeats: this.drainDirectorBeats(),
        warTieStage: this.activeWarTieStage,
        recommendedDwellMs: this.activeWarTieStage?.recommendedStepMs ?? 920,
      };
    }

    if (this.crazyState) {
      if (this.crazyState.phase === 'choosing_wild_suit') {
        return this.rejectTap(
          'Choose a new suit (♠, ♥, ♦, or ♣) first!',
          { cardId: clickKey, target: 'wild_suit_compass' },
        );
      }
      if (this.crazyState.phase !== 'playing') {
        return this.rejectTap('Cannot play a card right now!', { cardId: clickKey });
      }
      const human = this.crazyState.players[0];
      const card = human.hand.find((c) => c.id === clickKey);
      if (!card) {
        return this.rejectTap('Select a card currently in your hand!', { cardId: clickKey });
      }
      if (!isCrazyEightsCardPlayable(this.crazyState, card)) {
        if (this.crazyState.pendingDrawCount > 0) {
          return this.rejectTap(
            `Draw +${this.crazyState.pendingDrawCount} is active — play a 2 to stack, or tap Stock to draw ${this.crazyState.pendingDrawCount} cards!`,
            { cardId: card.id },
          );
        }
        const top = this.crazyState.discardPile[this.crazyState.discardPile.length - 1];
        const suitLabel = formatSuitTitleWithSymbol(this.crazyState.activeSuit);
        const reason =
          top && top.rank !== 8
            ? `Play a card matching ${getRankShortLabel(top.rank)} or ${suitLabel}, or a wild 8!`
            : `Play a ${suitLabel} card, or a wild 8!`;
        return this.rejectTap(reason, { cardId: card.id });
      }
      const wasRoundOver = this.isRoundOrMatchOver();
      const prevHandLen = human.hand.length;
      const prevPendingDraw = this.crazyState.pendingDrawCount;
      this.activeCrazyEightsRecycleBeat = null;
      this.clearHint();
      this.clearRejection();
      this.explicitSelectedCardId = undefined;
      this.pushCrazyUndoSnapshot();
      this.crazyState = applyCrazyEightsAction(this.crazyState, {
        type: 'PLAY_CARD',
        actorId: 'human',
        cardId: card.id,
      });
      if (prevPendingDraw > 0 && card.rank === 2) {
        this.handCrazyDrawDeflected = true;
      }
      this.recordHandBroadcastBeat({
        turn: this.crazyState.turnNumber,
        actorId: 'human',
        actorName: this.playerName,
        kind: this.isRoundOrMatchOver() ? 'hand_win' : 'play_card',
        cards: [card],
        summary: this.isRoundOrMatchOver()
          ? `${this.playerName} cleared the hand with ${formatCardBadge(card)}`
          : `${this.playerName} played ${formatCardBadge(card)}`,
      });
      const nextC8Seat = this.crazyState.players[this.crazyState.activePlayerIndex];
      const reactRival =
        (nextC8Seat && !nextC8Seat.isHuman ? nextC8Seat : undefined) ??
        this.crazyState.players.find((p) => !p.isHuman);
      if (card.rank === 8) {
        for (const p of this.crazyState.players) {
          if (!p.isHuman) this.triggerPartnerReaction(p.id, 'surprised_jolt', 1750);
        }
      } else if (card.rank === 2 && this.crazyState.pendingDrawCount > 0 && nextC8Seat && !nextC8Seat.isHuman) {
        this.triggerPartnerReaction(nextC8Seat.id, 'caught_groan', 1900);
        if (nextC8Seat.mascotId) {
          this.emitTableBanter(
            {
              trigger: 'crazy_human_draw_two',
              speakerId: nextC8Seat.id,
              speakerMascot: nextC8Seat.mascotId,
              targetName: this.playerName,
              pointsDelta: this.crazyState.pendingDrawCount,
            },
            true,
            'caught_groan',
          );
        }
        this.pushDirectorBeat({
          kind: 'crazy_draw_chain',
          actorId: 'human',
          actorCompass: 'south',
          targetId: nextC8Seat.id,
          mascotId: nextC8Seat.mascotId,
          pointsDelta: this.crazyState.pendingDrawCount,
          intensity: 'dramatic',
        });
        this.emitCamaraderieBeat('crazy_draw_attack', {
          winnerId: 'human',
          victimId: nextC8Seat.id,
          durationMs: 1350,
        });
        if (this.crazyState.pendingDrawCount >= 4) {
          this.setActiveRivalryArc(
            {
              kind: 'crazy_draw_stack',
              actorId: 'human',
              targetId: nextC8Seat.id,
              count: this.crazyState.pendingDrawCount,
              label: `DRAW +${this.crazyState.pendingDrawCount} CHAIN!`,
            },
            2800,
          );
        }
      } else if (
        this.crazyState.config.mode === 'countdown_club' &&
        (card.rank === 12 || card.rank === 11) &&
        !this.isRoundOrMatchOver()
      ) {
        if (reactRival) {
          this.triggerPartnerReaction(reactRival.id, 'surprised_jolt', 1750);
        }
        this.emitCamaraderieBeat('crazy_special_card', {
          winnerId: 'human',
          victimId: reactRival?.id,
          durationMs: 1250,
        });
      } else if (this.crazyState.players[0].hand.length === 1 && !this.isRoundOrMatchOver()) {
        for (const p of this.crazyState.players) {
          if (!p.isHuman) this.triggerPartnerReaction(p.id, 'protective_clutch', 1900);
        }
        if (reactRival?.mascotId) {
          this.emitTableBanter(
            {
              trigger: 'crazy_human_one_card',
              speakerId: reactRival.id,
              speakerMascot: reactRival.mascotId,
              targetName: this.playerName,
            },
            true,
            'protective_clutch',
          );
        }
      }
      if (prevHandLen > 1 && this.crazyState.players[0].hand.length === 1 && !this.isRoundOrMatchOver()) {
        this.emitCamaraderieBeat('crazy_one_card', {
          winnerId: 'human',
          durationMs: 1450,
        });
        this.pushDirectorBeat({
          kind: 'crazy_eights_one_card_alert',
          phase: 'resolve',
          actorId: 'human',
          actorCompass: 'south',
          intensity: 'dramatic',
          label: `${this.playerName} • 1 Card Left!`,
          bystanderReactions: this.buildDramaticBystanderReactions([], 'big_pot'),
        });
      }
      this.maybeEmitCrossGameStakesBeats();
      this.maybeEmitEndOfHandBanterAndBeat(wasRoundOver);
      if (card.rank === 8 && this.crazyState.phase !== 'choosing_wild_suit') {
        const nextSeat = this.crazyState.players[this.crazyState.activePlayerIndex];
        this.emitMicroVictoryBeat({
          kind: 'wild_eight_slam',
          actorId: 'human',
          targetSeatId: nextSeat && !nextSeat.isHuman ? nextSeat.id : undefined,
          declaredSuit: this.crazyState.activeSuit,
          card,
          durationMs: 900,
        });
        this.emitCamaraderieBeat('wild_eight_slam', {
          actorId: 'human',
          victimId: nextSeat && !nextSeat.isHuman ? nextSeat.id : undefined,
          durationMs: 1300,
        });
      }
      const c8Audio: AudioEventId[] = card.rank === 8 ? ['brass_coin'] : [];
      const postHumanSettle = this.getPostHumanLaydownSettleMs();
      return {
        audioEvents: this.drainBanterChimes(c8Audio),
        useSurfaceCardSlap: true,
        flight: { card, faceUp: true, from: 'human', to: 'discard' },
        flights: [
          {
            card,
            faceUp: true,
            startFaceUp: true,
            from: 'human',
            to: 'discard',
            durationMs: 420,
            holdDestinationUntilLand: true,
          },
        ],
        directorBeats: this.drainDirectorBeats(),
        recommendedDwellMs: postHumanSettle,
        recommendedPostHumanSettleMs: postHumanSettle,
      };
    }

    if (this.oldMaidState) {
      const human = this.oldMaidState.players[0];
      const tapped = human.hand.find((c) => c.id === clickKey);
      const allowsBaitJut = this.oldMaidState.config.mode !== 'classic';
      if (tapped && (this.oldMaidState.config.manualHumanPairs || (isLiveOldMaidDefense && allowsBaitJut))) {
        // In hands-on table mode, tapping two matching cards pairs them straight onto the felt!
        if (!isLiveOldMaidDefense && this.explicitSelectedCardId) {
          const prevSel = human.hand.find((c) => c.id === this.explicitSelectedCardId);
          if (
            prevSel &&
            prevSel.id !== tapped.id &&
            prevSel.rank === tapped.rank &&
            !isCardUnpairableOldMaid(prevSel, this.oldMaidState.config.mode) &&
            !isCardUnpairableOldMaid(tapped, this.oldMaidState.config.mode)
          ) {
            return this.handleLayOldMaidPairs(prevSel.id, tapped.id);
          }
        }
        if (allowsBaitJut) {
          // Psychological Bait-Jutting (Tell-Hunter): push any card in your own fan forward to bluff the next CPU drawer!
          this.clearRejection();
          this.explicitSelectedCardId =
            this.oldMaidState.humanJuttedCardId === tapped.id ? undefined : tapped.id;
          this.oldMaidState = applyOldMaidAction(this.oldMaidState, {
            type: 'TOGGLE_BAIT_CARD',
            actorId: 'human',
            cardId: tapped.id,
          });
          if (this.pendingOldMaidCpuPick?.donorId === 'human') {
            this.pendingOldMaidCpuPick = null;
          }
          return {
            audioEvents: [],
            useSurfaceCardSlide: true,
            isPassiveDuringCpuTurn: isLiveOldMaidDefense,
          };
        }
        // Classic mode (no bait-jutting): still allow 1st-tap staging on a pairable card for 2-tap manual pairing!
        const hasTwin =
          !isCardUnpairableOldMaid(tapped, this.oldMaidState.config.mode) &&
          human.hand.some(
            (c) =>
              c.id !== tapped.id &&
              !isCardUnpairableOldMaid(c, this.oldMaidState!.config.mode) &&
              c.rank === tapped.rank,
          );
        if (hasTwin) {
          this.clearRejection();
          this.explicitSelectedCardId =
            this.explicitSelectedCardId === tapped.id ? undefined : tapped.id;
          return { audioEvents: [], useSurfaceCardSlide: true };
        }
      }
      const donorIdx = getDonorIndex(this.oldMaidState.players, this.oldMaidState.activePlayerIndex);
      const donor = donorIdx >= 0 ? this.oldMaidState.players[donorIdx] : undefined;
      return this.rejectTap(
        `Tap a card in ${formatPossessive(donor?.name ?? 'your neighbor')} fan to draw!`,
        { cardId: clickKey, target: donor?.id },
      );
    }

    if (this.ginState) {
      const human = this.ginState.players[0];
      const card = human.hand.find((c) => c.id === clickKey);
      if (this.ginState.phase === 'drawing') {
        return this.rejectTap('Draw from Stock or Discard pile first!', {
          cardId: clickKey,
          target: 'pond',
        });
      }
      if (this.ginState.phase !== 'discarding') {
        return this.rejectTap('Cannot discard right now!', { cardId: clickKey });
      }
      if (clickKey === this.ginState.justPickedDiscardId) {
        const label = card ? `${formatCardBadge(card)} ` : 'that card ';
        return this.rejectTap(
          `Cannot discard ${label}on the exact turn you took it from the Discard pile!`,
          { cardId: clickKey },
        );
      }
      if (!card) {
        return this.rejectTap('Select a card from your hand to discard!', { cardId: clickKey });
      }
      const wasRoundOver = this.isRoundOrMatchOver();
      this.clearHint();
      this.clearRejection();
      this.explicitSelectedCardId = undefined;
      this.pushGinUndoSnapshot();
      this.ginState = applyGinRummyAction(this.ginState, {
        type: 'DISCARD',
        actorId: 'human',
        cardId: card.id,
      });
      this.recordHandBroadcastBeat({
        turn: this.ginState.turnNumber,
        actorId: 'human',
        actorName: this.playerName,
        kind: 'discard',
        cards: [card],
        summary: `${this.playerName} discarded ${formatCardBadge(card)}`,
      });
      this.maybeEmitCrossGameStakesBeats();
      this.maybeEmitEndOfHandBanterAndBeat(wasRoundOver);
      const ginPostHumanSettle = this.getPostHumanLaydownSettleMs();
      return {
        audioEvents: this.drainBanterChimes([]),
        useSurfaceCardSlap: true,
        flight: { card, faceUp: true, from: 'human', to: 'discard' },
        flights: [
          {
            card,
            faceUp: true,
            startFaceUp: true,
            from: 'human',
            to: 'discard',
            durationMs: 420,
            holdDestinationUntilLand: true,
          },
        ],
        directorBeats: this.drainDirectorBeats(),
        recommendedDwellMs: ginPostHumanSettle,
        recommendedPostHumanSettleMs: ginPostHumanSettle,
      };
    }

    if (this.heartsState) {
      if (this.heartsState.phase === 'passing') {
        if (!this.heartsState.players[0].hand.some((c) => c.id === clickKey)) {
          return this.rejectTap(
            `Select 3 cards from your own hand to pass ${this.heartsState.passDirection}!`,
            { cardId: clickKey },
          );
        }
        this.clearHint();
        this.clearRejection();
        this.heartsState = applyHeartsAction(this.heartsState, {
          type: 'TOGGLE_PASS_CARD',
          cardId: clickKey,
        });
        if (this.heartsState.selectedPassCardIds.includes(clickKey)) {
          this.explicitSelectedCardId = clickKey;
        } else {
          const rem = this.heartsState.selectedPassCardIds;
          this.explicitSelectedCardId = rem.length > 0 ? rem[rem.length - 1] : undefined;
        }
        return { audioEvents: [], useSurfaceCardSlide: true };
      }
      if (this.heartsState.phase === 'playing') {
        const illegalReason = explainIllegalHeartsCard(this.heartsState, 0, clickKey);
        if (illegalReason) {
          return this.rejectTap(illegalReason, { cardId: clickKey });
        }
        const legal = getLegalHeartsCards(this.heartsState, 0);
        const card = legal.find((c) => c.id === clickKey)!;
        const wasRoundOver = this.isRoundOrMatchOver();
        const heartsBrokenBefore = this.heartsState.heartsBroken;
        this.heartsJustBrokenThisBeat = false;
        this.clearHint();
        this.clearRejection();
        this.explicitSelectedCardId = undefined;
        const trickLenBefore = this.heartsState.currentTrick.length;
        const leadSuitBefore = this.heartsState.currentTrick[0]?.card.suit;
        if (this.isStrictAntiXRayMode() || (trickLenBefore > 0 && trickLenBefore < 3)) {
          this.clearHeartsUndoStack();
        } else {
          this.pushHeartsUndoSnapshot();
        }
        const wasCompletingTrick = trickLenBefore === 3;
        const completingTrickNum = this.heartsState.trickNumber;
        if (!wasCompletingTrick) {
          this.activeCompletedTrickHold = undefined;
        }
        if (this.activeSpotlight?.reveal.kickerLabel.startsWith('PASSED FROM')) {
          this.activeSpotlight = null;
        }
        this.heartsState = applyHeartsAction(this.heartsState, {
          type: 'PLAY_CARD',
          actorId: 'human',
          cardId: card.id,
        });
        this.lastCardLandedWatch = {
          seatId: 'human',
          expiresAtMs: Date.now() + 2200,
        };
        if (this.isRoundOrMatchOver() || (wasCompletingTrick && this.isCpuTurn())) {
          this.clearHeartsUndoStack();
        }
        const justBrokeHearts = !heartsBrokenBefore && this.heartsState.heartsBroken;
        this.heartsJustBrokenThisBeat = justBrokeHearts;
        const hold =
          wasCompletingTrick && this.heartsState.currentTrick.length === 0
            ? this.buildCompletedTrickHoldFromLast(completingTrickNum)
            : undefined;
        const humanHeartsVictimId =
          (hold ? this.heartsState.players[hold.winnerSeatIndex]?.id : undefined) ??
          this.resolveCurrentHeartsTrickHighSeatId(this.heartsState);
        const queenUnplayedOnHumanLead =
          trickLenBefore === 0 &&
          card.suit === 'spades' &&
          card.rank >= 13 &&
          !this.heartsState.publicPlayedCards.some((c) => c.id === QUEEN_OF_SPADES_ID);
        if (card.id === QUEEN_OF_SPADES_ID) {
          this.emitMicroVictoryBeat({
            kind: 'hearts_qspade',
            actorId: 'human',
            victimId: humanHeartsVictimId,
            cards: [card],
            durationMs: 1000,
          });
          this.emitCamaraderieBeat('hearts_qspade', {
            actorId: 'human',
            victimId: humanHeartsVictimId,
            durationMs: 1500,
          });
          if (!hold && humanHeartsVictimId && humanHeartsVictimId !== 'human') {
            const panicSeat = this.heartsState.players.find((p) => p.id === humanHeartsVictimId);
            if (panicSeat && !panicSeat.isHuman && panicSeat.mascotId) {
              this.triggerPartnerReaction(panicSeat.id, 'surprised_jolt', 2100);
              this.emitTableBanter(
                {
                  trigger: 'hearts_human_dumped_queen',
                  speakerId: panicSeat.id,
                  speakerMascot: panicSeat.mascotId,
                  targetName: this.playerName,
                },
                true,
                'surprised_jolt',
              );
            }
          }
        } else if (justBrokeHearts) {
          this.emitMicroVictoryBeat({
            kind: 'hearts_broken',
            actorId: 'human',
            victimId: humanHeartsVictimId,
            cards: [card],
            durationMs: 1000,
          });
          this.emitCamaraderieBeat('hearts_broken', {
            actorId: 'human',
            victimId: humanHeartsVictimId,
            durationMs: 1300,
          });
        } else if (queenUnplayedOnHumanLead) {
          this.emitCamaraderieBeat('hearts_queen_stalking', {
            actorId: 'human',
            durationMs: 1350,
          });
          this.setActiveRivalryArc(
            {
              kind: 'hearts_queen_stalking',
              actorId: 'human',
              count: 1,
              label: `${card.rank === 14 ? 'A♠' : 'K♠'} hunting the Queen`,
            },
            2400,
          );
        } else if (hold?.hasQueenOfSpades && !this.heartsState.moonShooterId) {
          const qp = hold.plays.find((p) => p.card.id === QUEEN_OF_SPADES_ID);
          this.emitCamaraderieBeat('hearts_qspade', {
            actorId: qp?.playerId ?? 'human',
            victimId: this.heartsState.players[hold.winnerSeatIndex]?.id,
            durationMs: 1500,
          });
        }
        if (this.heartsState.moonShooterId) {
          this.emitCamaraderieBeat('hearts_moon', {
            winnerId: this.heartsState.moonShooterId,
            durationMs: 1600,
          });
        }
        if (hold) {
          this.activeCompletedTrickHold = hold;
          const trickWinner = this.heartsState.players[hold.winnerSeatIndex];
          const winnerJustShotMoon =
            Boolean(this.heartsState.moonShooterId) &&
            this.heartsState.moonShooterId === trickWinner?.id;
          if (trickWinner && !trickWinner.isHuman) {
            if (!winnerJustShotMoon && hold.pointsInTrick > 0) {
              this.triggerPartnerReaction(trickWinner.id, 'caught_groan', 2200);
            } else {
              this.triggerPartnerReaction(trickWinner.id, 'celebrate_nod', 1750);
            }
          }
          if (hold.hasQueenOfSpades && !winnerJustShotMoon) {
            const queenPlay = hold.plays.find((p) => p.card.id === QUEEN_OF_SPADES_ID);
            const dumperPlayer = queenPlay
              ? this.heartsState.players.find((p) => p.id === queenPlay.playerId)
              : undefined;
            this.pushDirectorBeat({
              kind: 'hearts_queen_drop',
              actorId: dumperPlayer?.id ?? 'human',
              actorCompass: queenPlay?.compass ?? 'south',
              mascotId: dumperPlayer?.mascotId ?? trickWinner?.mascotId,
              targetId: trickWinner?.id,
              targetCompass: hold.winnerCompass,
              cards: queenPlay ? [queenPlay.card] : undefined,
              pointsDelta: 13,
              intensity: 'dramatic',
              bystanderReactions: this.buildDramaticBystanderReactions(
                [dumperPlayer?.id ?? 'human'],
                'queen_drop',
                trickWinner?.id,
              ),
            });
            if (dumperPlayer?.isHuman) {
              if (trickWinner && !trickWinner.isHuman && trickWinner.mascotId) {
                this.banterEngine.recordQueenDump('human', trickWinner.id);
                const qCnt = this.recordSessionQueenDump('human', trickWinner.id, trickWinner.name);
                this.emitTableBanter(
                  {
                    trigger: 'hearts_human_dumped_queen',
                    speakerId: trickWinner.id,
                    speakerMascot: trickWinner.mascotId,
                    targetName: this.playerName,
                    grudgeCount: qCnt,
                    ...this.buildHeartsTrickAttributionCtx(hold),
                  },
                  true,
                  'caught_groan',
                );
              } else if (trickWinner?.isHuman) {
                const attr = this.buildHeartsTrickAttributionCtx(hold);
                const trapLead =
                  attr.trickLeadPlayerId && attr.trickLeadPlayerId !== 'human'
                    ? this.heartsState.players.find((p) => !p.isHuman && p.id === attr.trickLeadPlayerId)
                    : undefined;
                const speaker = trapLead ?? this.heartsState.players.find((p) => !p.isHuman);
                if (speaker?.mascotId) {
                  this.emitTableBanter(
                    {
                      trigger: 'hearts_queen_dumped_on_human',
                      speakerId: speaker.id,
                      speakerMascot: speaker.mascotId,
                      targetName: this.playerName,
                      priorityOverride: 'P1',
                      overrideHeadline: buildHeartsMidTrickQueenGasp(
                        speaker.mascotId,
                        true,
                        this.banterSeedCounter + completingTrickNum,
                      ),
                      ...attr,
                    },
                    true,
                    'confident_lean',
                  );
                }
              }
            } else if (dumperPlayer && !dumperPlayer.isHuman && dumperPlayer.mascotId) {
              if (hold.winnerId !== dumperPlayer.id) {
                const victimIsHuman = Boolean(trickWinner?.isHuman);
                this.banterEngine.recordQueenDump(dumperPlayer.id, hold.winnerId);
                const qCnt = this.recordSessionQueenDump(
                  dumperPlayer.id,
                  hold.winnerId,
                  trickWinner?.name ?? this.playerName,
                );
                this.emitTableBanter(
                  {
                    trigger: victimIsHuman ? 'hearts_queen_dumped_on_human' : 'hearts_queen_dumped',
                    speakerId: dumperPlayer.id,
                    speakerMascot: dumperPlayer.mascotId,
                    targetPlayerId:
                      trickWinner && !trickWinner.isHuman ? trickWinner.id : undefined,
                    targetMascot: trickWinner?.mascotId,
                    targetName: trickWinner?.name,
                    grudgeCount: qCnt,
                    maxLengthMode: !victimIsHuman ? 'air_pocket' : undefined,
                    ...this.buildHeartsTrickAttributionCtx(hold),
                  },
                  true,
                  'confident_lean',
                );
              } else {
                const attr = this.buildHeartsTrickAttributionCtx(hold);
                const leadCpu =
                  attr.trickLeadPlayerId && attr.trickLeadPlayerId !== dumperPlayer.id
                    ? this.heartsState.players.find(
                        (p) => !p.isHuman && p.id === attr.trickLeadPlayerId,
                      )
                    : undefined;
                this.emitTableBanter(
                  {
                    trigger: 'hearts_ate_queen',
                    speakerId: dumperPlayer.id,
                    speakerMascot: dumperPlayer.mascotId,
                    targetPlayerId: leadCpu?.id,
                    targetMascot: leadCpu?.mascotId,
                    targetName: leadCpu?.name,
                    maxLengthMode: 'air_pocket',
                    ...attr,
                  },
                  true,
                  'caught_groan',
                );
              }
            }
          } else if (
            hold.hasJackOfDiamonds &&
            this.heartsState.config.mode === 'jack_diamonds' &&
            !this.heartsState.moonShooterId
          ) {
            if (trickWinner && !trickWinner.isHuman && trickWinner.mascotId) {
              this.emitTableBanter(
                {
                  trigger: 'hearts_jack_diamonds',
                  speakerId: trickWinner.id,
                  speakerMascot: trickWinner.mascotId,
                },
                true,
                'celebrate_nod',
              );
            } else if (!this.isRoundOrMatchOver()) {
              const jSpeaker = this.heartsState.players[1];
              if (jSpeaker?.mascotId) {
                this.emitTableBanter(
                  {
                    trigger: 'losing_grumble',
                    speakerId: jSpeaker.id,
                    speakerMascot: jSpeaker.mascotId,
                    targetName: trickWinner?.name,
                  },
                  true,
                  'surprised_jolt',
                );
              }
            }
            this.pushDirectorBeat({
              kind: 'big_score_or_book',
              actorId: trickWinner?.id,
              actorCompass: hold.winnerCompass,
              mascotId: trickWinner?.mascotId,
              pointsDelta: -10,
              intensity: 'normal',
            });
            if (trickWinner) {
              const jWho = trickWinner.isHuman ? this.playerName : shortPartnerName(trickWinner.name);
              this.emitCamaraderieBeat('hearts_jack_snag', {
                winnerId: trickWinner.id,
                durationMs: 1350,
              });
              this.setActiveRivalryArc(
                {
                  kind: 'hearts_jack_snag',
                  actorId: trickWinner.id,
                  count: 10,
                  label: `${jWho} snagged J♦ (-10)!`,
                },
                2600,
              );
            }
          } else if (
            justBrokeHearts &&
            !this.willTrickTriggerHeartsMoonWatch(completingTrickNum, hold) &&
            !this.isRoundOrMatchOver()
          ) {
            const speaker = this.heartsState.players[1];
            if (speaker?.mascotId) {
              this.emitTableBanter(
                {
                  trigger: 'hearts_broken',
                  speakerId: speaker.id,
                  speakerMascot: speaker.mascotId,
                  maxLengthMode: 'air_pocket',
                  priorityOverride: 'P1',
                  ...this.buildHeartsTrickAttributionCtx(hold),
                },
                true,
                'surprised_jolt',
              );
            }
          } else {
            this.emitHeartsHeavyDumpBanterIfWarranted(hold, completingTrickNum);
          }
        } else if (card.id === QUEEN_OF_SPADES_ID) {
          this.pushDirectorBeat({
            kind: 'hearts_queen_drop',
            actorId: 'human',
            actorCompass: 'south',
            cards: [card],
            pointsDelta: 13,
            intensity: 'dramatic',
            bystanderReactions: this.buildDramaticBystanderReactions(['human'], 'queen_drop'),
          });
          for (const p of this.heartsState.players) {
            if (!p.isHuman) {
              this.triggerPartnerReaction(p.id, 'surprised_jolt', 1800);
            }
          }
          const qNextSeat = this.heartsState.players[this.heartsState.activePlayerIndex];
          const qSpeaker =
            qNextSeat && !qNextSeat.isHuman
              ? qNextSeat
              : this.heartsState.players.find((p) => !p.isHuman);
          if (qSpeaker?.mascotId) {
            this.emitTableBanter(
              {
                trigger: justBrokeHearts ? 'hearts_broken' : 'hearts_queen_dumped',
                speakerId: qSpeaker.id,
                speakerMascot: qSpeaker.mascotId,
                priorityOverride: 'P1',
                overrideHeadline: buildHeartsMidTrickQueenGasp(
                  qSpeaker.mascotId,
                  false,
                  this.banterSeedCounter + completingTrickNum,
                ),
                ...this.buildHeartsTrickAttributionCtx(),
              },
              true,
              'surprised_jolt',
            );
          }
        } else if (justBrokeHearts) {
          const speaker =
            this.heartsState.players[this.heartsState.activePlayerIndex] ??
            this.heartsState.players[1];
          if (speaker && !speaker.isHuman && speaker.mascotId) {
            this.emitTableBanter(
              {
                trigger: 'hearts_broken',
                speakerId: speaker.id,
                speakerMascot: speaker.mascotId,
                maxLengthMode: 'air_pocket',
                priorityOverride: 'P1',
                ...this.buildHeartsTrickAttributionCtx(),
              },
              true,
              'surprised_jolt',
            );
          }
        }
        this.recordHeartsPlayTelemetry(
          0,
          this.heartsState.players[0],
          card,
          leadSuitBefore,
          completingTrickNum,
          hold,
        );
        if (this.heartsState.moonShooterId) {
          const shooterIdx = Math.max(
            0,
            this.heartsState.players.findIndex((p) => p.id === this.heartsState!.moonShooterId),
          );
          const shooter = this.heartsState.players[shooterIdx];
          this.pushDirectorBeat({
            kind: 'shoot_the_moon',
            phase: 'post_reveal',
            actorId: shooter?.id,
            actorCompass: resolveSeatCompass(shooterIdx, 4),
            mascotId: shooter?.mascotId,
            pointsDelta: 26,
            intensity: 'dramatic',
            bystanderReactions: this.buildDramaticBystanderReactions(
              shooter ? [shooter.id] : [],
              'moon_threat',
            ),
          });
        }
        this.maybeEmitCrossGameStakesBeats();
        this.maybeEmitEndOfHandBanterAndBeat(wasRoundOver);
        const hrtAudio: AudioEventId[] = card.id === QUEEN_OF_SPADES_ID ? ['hook_call'] : [];
        const hrtPostHumanSettle = this.getPostHumanLaydownSettleMs();
        return {
          audioEvents: this.drainBanterChimes(hrtAudio),
          useSurfaceCardSlap: true,
          flight: { card, faceUp: true, from: 'human', to: 'discard' },
          flights: [
            {
              card,
              faceUp: true,
              startFaceUp: true,
              from: 'human',
              to: { centerCardId: `hrt-trick-0-${card.id}` },
              durationMs: 420,
              holdDestinationUntilLand: true,
            },
          ],
          directorBeats: this.drainDirectorBeats(),
          completedTrickHold: hold,
          recommendedDwellMs: hold?.recommendedDwellMs ?? hrtPostHumanSettle,
          recommendedPostHumanSettleMs: hrtPostHumanSettle,
        };
      }
    }

    return this.rejectTap('Action is not available right now!', { cardId: clickKey });
  }

  public handleRivalSeatClick(playerId: string): StepExecutionResult | null {
    const inactive = this.rejectIfInactiveTurn({ target: playerId });
    if (inactive === null) return null;

    if (this.goFishSession) {
      const st = this.goFishSession.getState();
      if (st.phase === 'awaiting_human_reply' && st.pendingHumanReply) {
        if (playerId === st.pendingHumanReply.askerId) {
          return this.handleGoFishHumanReply();
        }
        return this.rejectTap(
          `Answer ${st.pendingHumanReply.askerName} first before asking another rival!`,
          { target: playerId },
        );
      }
      if (st.phase === 'awaiting_pond_tap') {
        return this.rejectTap('Go Fish! Tap the center Pond to draw your card first!', {
          target: 'pond',
        });
      }
      if (st.phase !== 'awaiting_ask') {
        return this.rejectTap('Wait for the next Ask phase!', { target: playerId });
      }
      const clickedPlayer = st.players.find((p) => p.id === playerId && !p.isHuman);
      if (clickedPlayer && clickedPlayer.hand.length === 0) {
        return this.rejectTap(
          `${clickedPlayer.name} has no cards left — choose another rival to ask!`,
          { target: playerId },
        );
      }
      const resolved = this.goFishSession.resolveTargetId(playerId);
      if (!resolved || (clickedPlayer && resolved !== clickedPlayer.id)) {
        return this.rejectTap('Select a seated rival holding cards to ask!', { target: playerId });
      }
      this.clearRejection();
      this.goFishSelectedTargetId = resolved;
      const askRank =
        this.goFishSelectedRank ??
        (this.explicitSelectedCardId
          ? st.players[0].hand.find((c) => c.id === this.explicitSelectedCardId)?.rank
          : undefined);
      if (askRank !== undefined && st.players[0].hand.some((c) => c.rank === askRank)) {
        const heldOfRank = st.players[0].hand.filter((c) => c.rank === askRank).length;
        if (heldOfRank >= 4) {
          return this.handleGoFishSlamMeld(askRank);
        }
        const capable = this.goFishSession.getCapableRanksForHuman();
        if (capable.includes(askRank)) {
          return this.handleTableStackClick(`cap:${askRank}`);
        }
        if (st.melds.some((m) => m.rank === askRank)) {
          return this.rejectTap(
            'That set is already on the table — tap Cap 4th instead!',
            { target: playerId },
          );
        }
        this.goFishSelectedRank = askRank;
        return this.executeGoFishAsk(resolved, askRank);
      }
      return { audioEvents: ['ui_click'] };
    }

    if (this.oldMaidState) {
      const donorIdx = getDonorIndex(this.oldMaidState.players, this.oldMaidState.activePlayerIndex);
      const donor = donorIdx >= 0 ? this.oldMaidState.players[donorIdx] : undefined;
      return this.rejectTap(
        `Tap a card in ${formatPossessive(donor?.name ?? 'your neighbor')} fan to draw!`,
        { target: donor?.id ?? playerId },
      );
    }

    if (this.warState) {
      return this.rejectTap(
        this.warState.config.mode === 'tactical'
          ? 'Tap a Soldier in your 3-Card Reserve to duel!'
          : 'Tap your deck or Flip to battle!',
        { target: playerId },
      );
    }

    if (this.crazyState) {
      const reason =
        this.crazyState.phase === 'choosing_wild_suit'
          ? 'Choose a new suit (♠, ♥, ♦, or ♣)!'
          : `Play a card matching ${formatSuitTitleWithSymbol(this.crazyState.activeSuit)} or top rank, or draw from Stock!`;
      return this.rejectTap(reason, { target: playerId });
    }

    if (this.ginState) {
      return this.rejectTap(
        this.ginState.phase === 'drawing'
          ? 'Draw from Stock or Discard pile first!'
          : 'Tap a card in your hand to discard!',
        { target: playerId },
      );
    }

    if (this.heartsState) {
      return this.rejectTap(
        this.heartsState.phase === 'passing'
          ? 'Select 3 cards from your hand, then tap Pass 3 ▸!'
          : 'Tap a legal highlighted card in your hand to play!',
        { target: playerId },
      );
    }

    return this.rejectTap('Cannot target that seat right now!', { target: playerId });
  }

  public handleRivalBlindSlotClick(
    rivalId: string,
    slotIndex: number,
    insertSlot?: number,
  ): StepExecutionResult | null {
    this.beginActionStep();
    const inactive = this.rejectIfInactiveTurn({ target: `${rivalId}:slot:${slotIndex}` });
    if (inactive === null) return null;

    if (!this.oldMaidState) {
      if (this.goFishSession) {
        return this.handleRivalSeatClick(rivalId);
      }
      return this.rejectTap('Blind rival card picks are only used in Old Maid!', {
        target: rivalId,
      });
    }

    const heldOmPairs = getHoldableOldMaidPairs(
      this.oldMaidState.players[0].hand,
      this.oldMaidState.config.mode,
    );
    if (heldOmPairs.length > 0 || this.oldMaidState.initialDealtPairsPending) {
      return this.rejectTap(
        `Lay your matching ${heldOmPairs.length === 1 ? 'pair' : 'pairs'} first before drawing from a neighbor!`,
        { target: `${rivalId}:slot:${slotIndex}` },
      );
    }

    if (this.oldMaidState.activePlayerIndex !== 0) {
      const nextActor = this.oldMaidState.players[this.oldMaidState.activePlayerIndex]?.name ?? 'your rival';
      return this.rejectTap(
        `Pair your matching cards first before ${conjugateSubject(nextActor, 'draw', 'draws')}!`,
        { target: `${rivalId}:slot:${slotIndex}` },
      );
    }

    const donorIdx = getDonorIndex(this.oldMaidState.players, this.oldMaidState.activePlayerIndex);
    const donor = donorIdx >= 0 ? this.oldMaidState.players[donorIdx] : undefined;
    if (!donor || donor.id !== rivalId) {
      const clicked = this.oldMaidState.players.find((p) => p.id === rivalId);
      const reason = clicked?.isSafe
        ? `${clicked.name} is already safe — tap a card in ${formatPossessive(donor?.name ?? 'your neighbor')} fan to draw!`
        : `Draw in turn order — tap a card in ${formatPossessive(donor?.name ?? 'your neighbor')} fan to draw!`;
      return this.rejectTap(reason, { target: rivalId });
    }
    if (!Number.isFinite(slotIndex) || slotIndex < 0 || slotIndex >= donor.hand.length) {
      return this.rejectTap(
        donor.hand.length === 1
          ? `Tap ${formatPossessive(donor.name)} last card to draw!`
          : `Tap one of the ${donor.hand.length} fanned cards in ${formatPossessive(donor.name)} hand to draw!`,
        { target: `${rivalId}:slot:${slotIndex}` },
      );
    }

    const wasRoundOver = this.isRoundOrMatchOver();
    const humanWasSafe = Boolean(this.oldMaidState.players[0]?.isSafe);
    const donorWasSafe = donor.isSafe;
    this.activeOldMaidHoverTension = null;
    this.clearHint();
    this.clearRejection();
    if (this.isStrictAntiXRayMode()) {
      this.clearOldMaidUndoStack();
    } else {
      this.pushOldMaidUndoSnapshot();
    }
    const donorCard =
      donor.hand[Math.min(Math.max(0, slotIndex), Math.max(0, donor.hand.length - 1))];
    const preTell = this.oldMaidState.donorTell;
    const preHandNum = this.oldMaidState.handNumber;
    const preTurnNum = this.oldMaidState.turnNumber;
    const probedTell =
      this.oldMaidTurnProbedTell &&
      this.oldMaidTurnProbedTell.donorId === donor.id &&
      this.oldMaidTurnProbedTell.handNumber === preHandNum &&
      this.oldMaidTurnProbedTell.turnNumber === preTurnNum
        ? this.oldMaidTurnProbedTell
        : null;
    this.oldMaidTurnProbedTell = null;
    if (preTell?.isBluff && preTell.donorId === donor.id) {
      const fooledHuman =
        slotIndex !== preTell.slotIndex || donorCard?.id === OLD_MAID_CARD_ID;
      this.recordOldMaidBluffIfPresent(fooledHuman);
    }
    const prevPairs = this.oldMaidState.pairStacks.length;
    this.oldMaidState = applyOldMaidAction(this.oldMaidState, {
      type: 'PICK_SLOT',
      actorId: 'human',
      slotIndex,
    });
    const newPairs = this.oldMaidState.pairStacks.slice(prevPairs);
    const madePair = newPairs.length > 0;
    const donorAfter = this.oldMaidState.players[donorIdx];
    const donorEscapedSafe = Boolean(!donorWasSafe && donorAfter?.isSafe);
    const isTerminalOldMaidLoss =
      (this.oldMaidState.phase === 'hand_over' || this.oldMaidState.phase === 'match_over') &&
      this.oldMaidState.oldMaidLoserId === 'human';
    const humanCaughtOldMaid =
      isTerminalOldMaidLoss ||
      (this.oldMaidState.config.mode === 'tell_hunter'
        ? donorCard?.id === OLD_MAID_CARD_ID
        : Boolean(
            donorCard &&
              donorCard.rank === 12 &&
              !madePair &&
              this.oldMaidState.oldMaidLoserId === 'human',
          ));
    if (madePair) {
      this.emitFeltGhostSlip({
        kind: 'oldmaid_pair_flash',
        actorId: 'human',
        actorName: this.playerName,
        fromSeat: 'south',
        toSeat: 'table',
        visibleCards: [...newPairs[0].cards],
        faceDownCount: 0,
      });
      this.emitMicroVictoryBeat({
        kind: 'old_maid_pair',
        winnerId: 'human',
        pairRank: newPairs[0].rank,
        cards: [...newPairs[0].cards],
        durationMs: 1100,
      });
      this.emitCamaraderieBeat('old_maid_pair', {
        winnerId: 'human',
        victimId: donor.id,
        durationMs: 1250,
      });
      this.setSpotlightReveal(
        {
          actorId: 'human',
          actorName: this.playerName,
          actorCompass: 'south',
          kickerLabel: `${this.playerName.toUpperCase()} • PAIR OF ${getRankPluralLabel(newPairs[0].rank).toUpperCase()}`,
          cards: newPairs[0].cards,
          tone: 'pair',
        },
        1900,
      );
    }
    let didOldMaidTellRead = false;
    if (probedTell && !humanCaughtOldMaid) {
      const dodgedHonestTell = !probedTell.isBluff && slotIndex !== probedTell.tellSlotIndex;
      const calledBluffDecoy = probedTell.isBluff && slotIndex === probedTell.tellSlotIndex;
      if (dodgedHonestTell || calledBluffDecoy) {
        didOldMaidTellRead = true;
        if (newPairs.length > 0) {
          this.handOldMaidTellRead = true;
        }
        this.sessionOldMaidTellReads += 1;
        this.emitCamaraderieBeat('old_maid_tell_read', {
          winnerId: 'human',
          victimId: donor.id,
          durationMs: 1450,
        });
        this.setActiveRivalryArc(
          {
            kind: 'old_maid_tell_read',
            actorId: 'human',
            targetId: donor.id,
            count: this.sessionOldMaidTellReads,
            label: calledBluffDecoy
              ? `Called ${shortPartnerName(donor.name)} bluff`
              : `Dodged ${shortPartnerName(donor.name)} tell`,
          },
          2800,
        );
      }
    }
    this.checkOldMaidFinalStandoffArc();
    const humanEscapedSafe = !humanWasSafe && Boolean(this.oldMaidState.players[0]?.isSafe);
    const remainingTotalCardsAfter = this.oldMaidState.players.reduce((s, p) => s + p.hand.length, 0);
    if (humanEscapedSafe && remainingTotalCardsAfter === 1) {
      this.handOldMaidFinalStandOffWon = true;
    }
    const isTerminalHumanOldMaidLoss = isTerminalOldMaidLoss;
    const terminalHandLoser =
      (this.oldMaidState.phase === 'hand_over' || this.oldMaidState.phase === 'match_over') &&
      this.oldMaidState.oldMaidLoserId
        ? this.oldMaidState.players.find((p) => p.id === this.oldMaidState!.oldMaidLoserId)
        : undefined;
    const terminalHumanMaidCard = isTerminalHumanOldMaidLoss
      ? this.oldMaidState.players[0]?.hand[0] ?? donorCard
      : undefined;
    const terminalLoserMaidCard = terminalHandLoser
      ? terminalHandLoser.hand.find((c) => c.rank === 12) ?? terminalHandLoser.hand[0] ?? donorCard
      : undefined;
    const recordTerminalCaughtSeat = Boolean(terminalHandLoser);
    this.recordHandBroadcastBeat({
      turn: this.oldMaidState.turnNumber,
      actorId: recordTerminalCaughtSeat ? terminalHandLoser!.id : 'human',
      actorName: recordTerminalCaughtSeat ? terminalHandLoser!.name : this.playerName,
      victimId: recordTerminalCaughtSeat
        ? terminalHandLoser!.id
        : humanCaughtOldMaid
          ? donor.id
          : undefined,
      victimName: recordTerminalCaughtSeat
        ? terminalHandLoser!.name
        : humanCaughtOldMaid
          ? donor.name
          : undefined,
      kind: recordTerminalCaughtSeat
        ? 'old_maid_caught'
        : humanCaughtOldMaid
          ? 'blind_pick'
          : humanEscapedSafe
            ? 'player_safe'
            : madePair
              ? 'pick_pair'
              : 'pick_no_pair',
      cards: recordTerminalCaughtSeat
        ? terminalLoserMaidCard
          ? [{ ...terminalLoserMaidCard }]
          : undefined
        : madePair
          ? [...newPairs[0].cards]
          : donorCard
            ? [donorCard]
            : undefined,
      summary: recordTerminalCaughtSeat
        ? `${terminalHandLoser!.isHuman ? this.playerName : shortPartnerName(terminalHandLoser!.name)} stuck with the Old Maid`
        : humanEscapedSafe
          ? `${this.playerName} cleared out safe`
          : madePair
            ? `${this.playerName} paired ${getRankPluralLabel(newPairs[0].rank)}`
            : `${this.playerName} drew from ${shortPartnerName(donor.name)}`,
    });
    this.recordOldMaidBluffIfPresent();
    if (
      donorCard &&
      insertSlot !== undefined &&
      this.oldMaidState.players[0].hand.some((c) => c.id === donorCard.id)
    ) {
      this.insertDrawnCardAtHandSlot(donorCard.id, insertSlot);
    }
    const isClassicOldMaid = this.oldMaidState.config.mode === 'classic';
    if (isTerminalOldMaidLoss) {
      this.pushDirectorBeat({
        kind: 'caught_old_maid',
        actorId: 'human',
        actorCompass: 'south',
        mascotId: donor.mascotId,
        cards: terminalHumanMaidCard ? [{ ...terminalHumanMaidCard }] : undefined,
        intensity: 'dramatic',
      });
      // On match_over, let maybeEmitEndOfHandBanterAndBeat emit accurate match_win/match_bust
      // (important in multi-hand Tell Hunter where Human can lose the final hand yet still win the match!).
      if (
        this.oldMaidState.phase !== 'match_over' &&
        donor.mascotId &&
        donor.id !== this.oldMaidState.oldMaidLoserId
      ) {
        this.emitTableBanter(
          {
            trigger: 'oldmaid_safe_escape',
            speakerId: donor.id,
            speakerMascot: donor.mascotId,
            isClassicMode: isClassicOldMaid,
          },
          true,
          'celebrate_nod',
        );
      }
    } else if (terminalHandLoser && !terminalHandLoser.isHuman && terminalHandLoser.mascotId) {
      // Human paired out safe leaving a CPU stuck holding the final Q♠ / odd Queen:
      // attribute defeat banter strictly to the Q♠ holder (NEVER winner/escape banter!).
      const loserSeatIdx = Math.max(
        0,
        this.oldMaidState.players.findIndex((p) => p.id === terminalHandLoser.id),
      );
      this.triggerPartnerReaction(terminalHandLoser.id, 'caught_groan', 2300);
      this.pushDirectorBeat({
        kind: 'caught_old_maid',
        actorId: terminalHandLoser.id,
        actorCompass: resolveSeatCompass(loserSeatIdx, this.oldMaidState.players.length as 2 | 3 | 4),
        mascotId: terminalHandLoser.mascotId,
        cards: terminalLoserMaidCard ? [{ ...terminalLoserMaidCard }] : undefined,
        intensity: 'dramatic',
      });
      this.emitTableBanter(
        {
          trigger: 'old_maid_caught',
          speakerId: terminalHandLoser.id,
          speakerMascot: terminalHandLoser.mascotId,
          targetPlayerId: 'human',
          targetName: this.playerName,
          isClassicMode: isClassicOldMaid,
        },
        true,
        'caught_groan',
      );
    } else if (donor.mascotId && humanCaughtOldMaid && donor.id !== this.oldMaidState.oldMaidLoserId) {
      this.triggerPartnerReaction(donor.id, 'celebrate_nod', 2200);
      this.emitTableBanter(
        {
          trigger: 'winning_gloating',
          speakerId: donor.id,
          speakerMascot: donor.mascotId,
          isClassicMode: isClassicOldMaid,
        },
        true,
        'celebrate_nod',
      );
      this.pushDirectorBeat({
        kind: 'caught_old_maid',
        actorId: 'human',
        actorCompass: 'south',
        mascotId: donor.mascotId,
        cards: donorCard ? [donorCard] : undefined,
        intensity: 'dramatic',
      });
    } else if (donor.mascotId && donorEscapedSafe && donor.id !== this.oldMaidState.oldMaidLoserId) {
      this.emitTableBanter(
        {
          trigger: 'oldmaid_safe_escape',
          speakerId: donor.id,
          speakerMascot: donor.mascotId,
          isClassicMode: isClassicOldMaid,
        },
        true,
        'celebrate_nod',
      );
    } else if (madePair && !this.isRoundOrMatchOver()) {
      if (donor.mascotId) {
        this.emitTableBanter(
          {
            trigger: 'oldmaid_human_paired',
            speakerId: donor.id,
            speakerMascot: donor.mascotId,
            targetName: this.playerName,
            rank: newPairs[0].rank,
            isClassicMode: isClassicOldMaid,
          },
          false,
          'surprised_jolt',
        );
      }
    } else if (didOldMaidTellRead && donor.mascotId && !this.isRoundOrMatchOver()) {
      this.triggerPartnerReaction(donor.id, 'surprised_jolt', 2100);
      this.emitTableBanter(
        {
          trigger: 'losing_grumble',
          speakerId: donor.id,
          speakerMascot: donor.mascotId,
          targetName: this.playerName,
          isClassicMode: isClassicOldMaid,
          priorityOverride: 'P1',
        },
        true,
        'surprised_jolt',
      );
    } else if (!this.isRoundOrMatchOver()) {
      this.triggerPartnerReaction(donor.id, 'protective_clutch', 1500);
    }
    this.maybeEmitCrossGameStakesBeats();
    this.maybeEmitEndOfHandBanterAndBeat(wasRoundOver);
    const omFlights: CardFlightSpec[] = [];
    if (donorCard) {
      omFlights.push({
        card: donorCard,
        faceUp: true,
        startFaceUp: false,
        peekPoise: true,
        from: { rivalId, slotIndex },
        to: 'human',
        delayMs: 0,
        durationMs: 520,
        holdDestinationUntilLand: true,
      });
    }
    newPairs.forEach((ps, pIdx) => {
      ps.cards.forEach((pc, cIdx) => {
        omFlights.push({
          card: pc,
          faceUp: true,
          startFaceUp: true,
          from: 'human',
          to: { tableStackId: ps.id },
          delayMs: 540 + pIdx * 120 + cIdx * 35,
          durationMs: 430,
          holdDestinationUntilLand: true,
        });
      });
    });

    const omAudio: AudioEventId[] =
      isTerminalOldMaidLoss || humanCaughtOldMaid
        ? ['hook_miss']
        : madePair
          ? ['book_thump', 'trio_chime']
          : [];
    return {
      audioEvents: this.drainBanterChimes(omAudio),
      useSurfaceCardSlide: true,
      flight: donorCard ? { card: donorCard, faceUp: true, from: { rivalId }, to: 'human' } : undefined,
      flights: omFlights.length > 0 ? omFlights : undefined,
      directorBeats: this.drainDirectorBeats(),
      recommendedDwellMs: madePair ? 1380 : 920,
    };
  }

  public handlePondClick(pondSlot?: number, insertSlot?: number): StepExecutionResult | null {
    this.beginActionStep();
    const inactive = this.rejectIfInactiveTurn({ target: 'pond' });
    if (inactive === null) return null;

    if (this.goFishSession) {
      const st = this.goFishSession.getState();
      if (st.phase === 'awaiting_human_reply' && st.pendingHumanReply) {
        const matchCnt = st.players[0].hand.filter((c) => c.rank === st.pendingHumanReply!.rank).length;
        if (matchCnt === 0) {
          return this.handleGoFishHumanReply();
        }
        return this.rejectTap(
          `You hold ${getRankPluralLabel(st.pendingHumanReply.rank)} — hand them over to ${st.pendingHumanReply.askerName}!`,
          { target: 'pond' },
        );
      }
      if (st.phase === 'awaiting_pond_tap') {
        const wasRoundOver = this.isRoundOrMatchOver();
        this.clearHint();
        this.clearRejection();
        const prevMeldsLen = st.melds.length;
        const askedRank = st.lastAskedRank;
        const askedTargetId = st.lastAskedTargetId;
        const hadHookOnAsk = this.lastGoFishAskHadHook;
        this.lastGoFishAskHadHook = false;
        const step = this.goFishSession.drawPond(pondSlot);
        this.syncGoFishSelections();
        const postSt = this.goFishSession.getState();
        if (
          this.isStrictAntiXRayMode() ||
          postSt.phase === 'hand_over' ||
          postSt.phase === 'match_over'
        ) {
          this.goFishBroadcastUndoStack = [];
        }
        const isAquarium = resolveWorldId(this.config.worldId) === 'aquarium_slate';
        const drawEv = step.newEvents.find((e) => e.kind === 'fish_draw');
        const drawnCard = drawEv?.cardsMoved?.[0];
        if (
          drawnCard &&
          insertSlot !== undefined &&
          postSt.players[0].hand.some((c) => c.id === drawnCard.id)
        ) {
          this.insertDrawnCardAtHandSlot(drawnCard.id, insertSlot);
        }
        const drewWish = step.newEvents.some((e) => e.kind === 'fished_wish');
        const newMelds = postSt.melds.slice(prevMeldsLen);
        const madeMeld =
          newMelds.length > 0 ||
          step.newEvents.some((e) => e.kind === 'trio_meld' || e.kind === 'book_meld');
        const reactRival =
          (askedTargetId ? postSt.players.find((p) => p.id === askedTargetId && !p.isHuman) : undefined) ??
          postSt.players.find((p) => !p.isHuman);
        if (newMelds.length > 0) {
          const lm = newMelds[newMelds.length - 1];
          this.setSpotlightReveal(
            {
              actorId: 'human',
              actorName: this.playerName,
              actorCompass: 'south',
              kickerLabel: `${this.playerName.toUpperCase()} • ${lm.kind === 'book' ? 'BOOK' : 'TRIO'} OF ${getRankPluralLabel(lm.rank).toUpperCase()}`,
              cards: lm.cards,
              tone: 'book',
            },
            2000,
          );
        }
        const isGoFishEndedAfterPond =
          postSt.phase === 'hand_over' || postSt.phase === 'match_over';
        if (drewWish) {
          const wishRank = drawnCard?.rank ?? askedRank ?? 2;
          if (isGoFishEndedAfterPond) {
            this.activeGoFishHandoverBeat = null;
            this.activeFeltGhostSlip = null;
          } else {
            this.activeGoFishHandoverBeat = {
              askerId: 'human',
              askerName: this.playerName,
              targetId: 'pond',
              targetName: 'Pond',
              rank: wishRank,
              cards: drawnCard ? [{ ...drawnCard }] : [],
              staggerMs: 130,
              wasHookArmed: hadHookOnAsk,
              caughtOnTheLine: true,
            };
          }
          if (reactRival?.mascotId) {
            this.emitTableBanter(
              {
                trigger: 'gofish_human_wish',
                speakerId: reactRival.id,
                speakerMascot: reactRival.mascotId,
                targetName: this.playerName,
                rank: wishRank,
                maxLengthMode: 'air_pocket',
              },
              true,
              'surprised_jolt',
            );
          }
          this.emitCamaraderieBeat('go_fish_wish', {
            winnerId: 'human',
            victimId: reactRival?.id,
            durationMs: 1400,
          });
          this.setActiveRivalryArc(
            {
              kind: 'go_fish_caught_on_line',
              actorId: 'human',
              count: 1,
              label: `${this.playerName} fished ${getRankPluralLabel(wishRank)}!`,
            },
            2600,
          );
          this.pushDirectorBeat({
            kind: 'gofish_caught_on_line',
            phase: 'post_reveal',
            actorId: 'human',
            actorCompass: 'south',
            mascotId: reactRival?.mascotId,
            cards: drawnCard ? [drawnCard] : undefined,
            intensity: 'dramatic',
            label: 'Caught on the Line!',
          });
          this.pushDirectorBeat({
            kind: 'go_fish_wish',
            actorId: 'human',
            actorCompass: 'south',
            cards: drawnCard ? [drawnCard] : undefined,
            intensity: 'dramatic',
          });
        } else {
          this.activeGoFishHandoverBeat = null;
          if (drawnCard && !isGoFishEndedAfterPond) {
            this.emitFeltGhostSlip({
              kind: 'gofish_pond_refill',
              actorId: 'human',
              actorName: this.playerName,
              fromSeat: 'pond',
              toSeat: 'south',
              visibleCards: [],
              faceDownCount: 1,
            });
          } else if (isGoFishEndedAfterPond) {
            this.activeFeltGhostSlip = null;
          }
          if (newMelds.length > 0) {
            this.emitGoFishBookMicroVictory(newMelds);
            if (reactRival?.mascotId && !this.isRoundOrMatchOver()) {
              this.emitTableBanter(
                {
                  trigger: 'gofish_human_meld',
                  speakerId: reactRival.id,
                  speakerMascot: reactRival.mascotId,
                  targetName: this.playerName,
                  rank: newMelds[newMelds.length - 1].rank,
                },
                true,
                'surprised_jolt',
              );
            }
            this.pushDirectorBeat({
              kind: 'big_score_or_book',
              actorId: 'human',
              actorCompass: 'south',
              cards: newMelds[newMelds.length - 1].cards.map((c) => ({ ...c })),
              intensity: 'dramatic',
            });
            this.emitGoFishBookMicroVictory(newMelds);
          }
        }
        const pondEvents: AudioEventId[] = [];
        if (madeMeld) pondEvents.push('book_thump', 'trio_chime');
        else if (drewWish) pondEvents.push('trio_chime');
        else if (isAquarium) pondEvents.push('pond_splash');
        if (step.newEvents.some((e) => e.kind === 'clean_out') && !pondEvents.includes('cap_fanfare')) {
          pondEvents.push('cap_fanfare');
        }

        const pondFlights: CardFlightSpec[] = [];
        if (drawnCard) {
          pondFlights.push({
            card: drawnCard,
            faceUp: true,
            startFaceUp: false,
            peekPoise: true,
            from: typeof pondSlot === 'number' ? { pondSlot } : 'pond',
            to: 'human',
            delayMs: 0,
            durationMs: 520,
            holdDestinationUntilLand: true,
          });
        }
        newMelds.forEach((m, mIdx) => {
          m.cards.forEach((mc, cIdx) => {
            pondFlights.push({
              card: mc,
              faceUp: true,
              startFaceUp: true,
              from: 'human',
              to: { tableStackId: m.id },
              delayMs: 540 + mIdx * 130 + cIdx * 32,
              durationMs: 420,
              holdDestinationUntilLand: true,
            });
          });
        });

        this.collectGoFishRefillEffects(
          step.newEvents,
          postSt,
          pondFlights,
          pondEvents,
          pondFlights.length > 0 ? 540 : 80,
        );
        this.recordGoFishStepTelemetry(step.newEvents, postSt);
        this.maybeEmitCrossGameStakesBeats();
        this.maybeEmitEndOfHandBanterAndBeat(wasRoundOver);

        return {
          audioEvents: this.drainBanterChimes(pondEvents),
          useSurfaceCardSlide: true,
          flight: drawnCard
            ? { card: drawnCard, faceUp: true, from: 'pond', to: 'human' }
            : undefined,
          flights: pondFlights.length > 0 ? pondFlights : undefined,
          directorBeats: this.drainDirectorBeats(),
          recommendedDwellMs: madeMeld ? 1420 : drewWish ? 1120 : 880,
        };
      }
      return this.rejectTap('Ask a rival for a matching rank before drawing from the Pond!', {
        target: 'pond',
      });
    }

    if (this.warState) {
      if (
        this.warState.phase === 'in_war_tie' &&
        this.warState.warStakesLaidCount < this.warState.warRequiredBurnCount
      ) {
        const top = this.warState.players[0].reserve[0];
        return this.commitHandCardInternal(top?.id ?? '');
      }
      if (this.warState.config.mode === 'tactical') {
        return this.rejectTap(
          'Choose one of the Soldiers in your 3-Card Reserve hand to deploy!',
          { target: 'pond' },
        );
      }
      const top = this.warState.players[0].reserve[0];
      return top
        ? this.handleHandCardClick(top.id)
        : this.rejectTap('No cards left in your Reserve!', { target: 'pond' });
    }

    if (this.crazyState) {
      if (this.crazyState.phase === 'choosing_wild_suit') {
        return this.rejectTap(
          'Choose a new suit (♠, ♥, ♦, or ♣) first!',
          { target: 'pond' },
        );
      }
      if (this.crazyState.phase === 'playing') {
        if (this.crazyState.hasDrawnThisTurn) {
          return this.rejectTap(
            'You already drew a playable card this turn — play it or tap Hold & Pass!',
            { target: 'pond' },
          );
        }
        const wasRoundOver = this.isRoundOrMatchOver();
        this.clearHint();
        this.clearRejection();
        const prevHandIds = new Set(this.crazyState.players[0].hand.map((c) => c.id));
        const prevStockLen = this.crazyState.stock.length;
        const prevDiscardLen = this.crazyState.discardPile.length;
        const prevRecycleCount = this.crazyState.recycleCountSinceReduction ?? 0;
        if (this.isStrictAntiXRayMode()) {
          this.clearCrazyUndoStack();
        } else {
          this.pushCrazyUndoSnapshot();
        }
        this.crazyState = applyCrazyEightsAction(this.crazyState, { type: 'DRAW', actorId: 'human' });
        const drawnCards = this.crazyState.players[0].hand.filter((c) => !prevHandIds.has(c.id));
        const nextRecycleCount = this.crazyState.recycleCountSinceReduction ?? 0;
        const lastRecycledSz = this.crazyState.lastRecycledStockSize ?? 0;
        const didRecycleStock =
          nextRecycleCount > prevRecycleCount ||
          (prevStockLen === 0 && this.crazyState.stock.length > 0) ||
          (prevDiscardLen > 1 &&
            this.crazyState.discardPile.length === 1 &&
            this.crazyState.stock.length > Math.max(0, prevStockLen - drawnCards.length));
        if (didRecycleStock) {
          const topDiscardNow =
            this.crazyState.discardPile[this.crazyState.discardPile.length - 1];
          const recycledCount =
            lastRecycledSz > 0 ? lastRecycledSz : Math.max(1, prevDiscardLen - 1);
          this.activeCrazyEightsRecycleBeat = {
            recycledCount,
            keptTopCardId: topDiscardNow?.id ?? '',
            newStockCount: this.crazyState.stock.length,
          };
          this.pushDirectorBeat({
            kind: 'crazy_eights_recycle',
            phase: 'resolve',
            actorId: 'human',
            actorCompass: 'south',
            intensity: 'normal',
            label: `Recycled ${recycledCount} discards`,
          });
        } else {
          this.activeCrazyEightsRecycleBeat = null;
        }
        if (drawnCards.length > 0) {
          this.emitFeltGhostSlip({
            kind: 'crazy_eights_draw',
            actorId: 'human',
            actorName: this.playerName,
            fromSeat: 'pond',
            toSeat: 'south',
            visibleCards: [],
            faceDownCount: drawnCards.length,
          });
        }
        this.recordHandBroadcastBeat({
          turn: this.crazyState.turnNumber,
          actorId: 'human',
          actorName: this.playerName,
          kind: 'draw_card',
          pointsDelta: drawnCards.length,
          summary: `${this.playerName} drew ${pluralUnit(Math.max(1, drawnCards.length), 'card')}`,
        });
        if (drawnCards.length === 1 && insertSlot !== undefined) {
          this.insertDrawnCardAtHandSlot(drawnCards[0].id, insertSlot);
        }
        if (
          this.crazyState.hasDrawnThisTurn &&
          drawnCards.length === 1 &&
          isCrazyEightsCardPlayable(this.crazyState, drawnCards[0])
        ) {
          this.explicitSelectedCardId = drawnCards[0].id;
        }
        this.maybeEmitCrossGameStakesBeats();
        this.maybeEmitEndOfHandBanterAndBeat(wasRoundOver);
        const c8Flights: CardFlightSpec[] = drawnCards.map((dc, idx) => ({
          card: dc,
          faceUp: true,
          startFaceUp: false,
          peekPoise: drawnCards.length === 1,
          from: 'pond',
          to: 'human',
          delayMs: idx * 125,
          durationMs: 480,
          holdDestinationUntilLand: true,
        }));
        return {
          audioEvents: this.drainBanterChimes([]),
          useSurfaceCardSlide: true,
          flight: drawnCards[0]
            ? { card: drawnCards[0], faceUp: true, from: 'pond', to: 'human' }
            : undefined,
          flights: c8Flights.length > 0 ? c8Flights : undefined,
          directorBeats: this.drainDirectorBeats(),
          recommendedDwellMs: 560,
        };
      }
    }

    if (this.ginState) {
      if (this.ginState.phase === 'drawing') {
        if (
          this.ginState.firstUpcardPhase === 'non_dealer_option' ||
          this.ginState.firstUpcardPhase === 'dealer_option'
        ) {
          return this.handleGinPassUpcard();
        }
        const wasRoundOver = this.isRoundOrMatchOver();
        this.clearHint();
        this.clearRejection();
        const prevHandSnapshot = this.ginState.players[0].hand.map((c) => ({ ...c }));
        const prevHandIds = new Set(prevHandSnapshot.map((c) => c.id));
        if (this.isStrictAntiXRayMode()) {
          this.clearGinUndoStack();
        } else {
          this.pushGinUndoSnapshot();
        }
        this.ginState = applyGinRummyAction(this.ginState, { type: 'DRAW_STOCK', actorId: 'human' });
        const drawnCard = this.ginState.players[0].hand.find((c) => !prevHandIds.has(c.id));
        const formedMeld = drawnCard
          ? detectNewlyFormedGinMeld(
              prevHandSnapshot,
              this.ginState.players[0].hand,
              drawnCard,
            )
          : null;
        if (this.explicitSelectedCardId) {
          const postDrawSol = solveOptimalGinMelds(this.ginState.players[0].hand);
          const postDrawEval11 = evaluateElevenCardKnockOptions(
            this.ginState.players[0].hand,
            this.ginState.knockLimit,
            this.ginState.justPickedDiscardId,
          );
          if (
            (postDrawEval11.canKnock || Boolean(formedMeld)) &&
            postDrawSol.melds.some((m) =>
              m.cards.some((c) => c.id === this.explicitSelectedCardId),
            )
          ) {
            this.explicitSelectedCardId = undefined;
          }
        }
        if (drawnCard) {
          if (formedMeld) {
            this.emitMicroVictoryBeat({
              kind: 'gin_meld_formed',
              actorId: 'human',
              cards: formedMeld.cards,
              meldKind: formedMeld.meldKind,
              durationMs: 850,
            });
          }
          this.emitFeltGhostSlip({
            kind: 'gin_stock_draw',
            actorId: 'human',
            actorName: this.playerName,
            fromSeat: 'pond',
            toSeat: 'south',
            visibleCards: [],
            faceDownCount: 1,
          });
        }
        const isWallDraw = this.ginState.showdown?.outcome === 'wall_draw';
        this.recordHandBroadcastBeat({
          turn: this.ginState.turnNumber,
          actorId: 'human',
          actorName: this.playerName,
          kind: isWallDraw ? 'wall_draw' : 'draw_stock',
          summary: isWallDraw
            ? 'Stock reached the wall — draw hand'
            : `${this.playerName} drew from Stock`,
        });
        if (drawnCard && insertSlot !== undefined) {
          this.insertDrawnCardAtHandSlot(drawnCard.id, insertSlot);
        }
        this.maybeEmitCrossGameStakesBeats();
        this.maybeEmitEndOfHandBanterAndBeat(wasRoundOver);
        return {
          audioEvents: this.drainBanterChimes([]),
          useSurfaceCardSlide: true,
          flight: drawnCard
            ? { card: drawnCard, faceUp: true, from: 'pond', to: 'human' }
            : undefined,
          flights: drawnCard
            ? [
                {
                  card: drawnCard,
                  faceUp: true,
                  startFaceUp: false,
                  peekPoise: true,
                  from: 'pond',
                  to: 'human',
                  durationMs: 490,
                  holdDestinationUntilLand: true,
                },
              ]
            : undefined,
          directorBeats: this.drainDirectorBeats(),
        };
      }
      return this.rejectTap(
        'You already drew (11 cards held) — tap a card in your hand to discard, or Knock!',
        { target: 'pond' },
      );
    }

    if (this.oldMaidState) {
      const donorIdx = getDonorIndex(this.oldMaidState.players, this.oldMaidState.activePlayerIndex);
      const donor = donorIdx >= 0 ? this.oldMaidState.players[donorIdx] : undefined;
      return this.rejectTap(
        `No draw deck in Old Maid — tap a card in ${formatPossessive(donor?.name ?? 'your neighbor')} fan to draw!`,
        { target: 'pond' },
      );
    }

    if (this.heartsState) {
      return this.rejectTap(
        this.heartsState.phase === 'passing'
          ? 'Select 3 cards from your hand, then tap Pass 3 ▸!'
          : 'No draw stock in Hearts — play a legal highlighted card from your hand!',
        { target: 'pond' },
      );
    }

    return this.rejectTap('Stock pile is not clickable right now!', { target: 'pond' });
  }

  public handleGinPassUpcard(): StepExecutionResult | null {
    this.beginActionStep();
    const inactive = this.rejectIfInactiveTurn({ target: 'pass_upcard' });
    if (inactive === null) return null;
    if (!this.ginState) {
      return this.rejectTap('Pass Upcard is only available in Gin Rummy!', {
        target: 'pass_upcard',
      });
    }
    if (
      this.ginState.phase !== 'drawing' ||
      (this.ginState.firstUpcardPhase !== 'non_dealer_option' &&
        this.ginState.firstUpcardPhase !== 'dealer_option')
    ) {
      return this.rejectTap('You can only pass the opening upcard on Turn 1!', {
        target: 'pass_upcard',
      });
    }
    this.clearHint();
    this.clearRejection();
    this.explicitSelectedCardId = undefined;
    this.pushGinUndoSnapshot();
    this.ginState = applyGinRummyAction(this.ginState, {
      type: 'PASS_UPCARD',
      actorId: 'human',
    });
    const ginRival = this.ginState.players[1];
    if (ginRival) {
      this.triggerPartnerReaction(ginRival.id, 'scanning_cards', 1450);
    }
    return {
      audioEvents: this.drainBanterChimes(['ui_click']),
      useSurfaceCardSlide: true,
      directorBeats: this.drainDirectorBeats(),
      recommendedDwellMs: 460,
    };
  }

  public handleCenterCardClick(actionId: string, insertSlot?: number): StepExecutionResult | null {
    this.beginActionStep();
    const inactive = this.rejectIfInactiveTurn({
      cardId: actionId || undefined,
      target: actionId,
    });
    if (inactive === null) return null;

    if (this.ginState) {
      const topGinDiscard = this.ginState.discardPile[this.ginState.discardPile.length - 1];
      if (actionId === 'gin_draw_discard' && this.ginState.phase === 'drawing') {
        if (this.ginState.firstUpcardPhase === 'non_dealer_must_stock') {
          return this.rejectTap('Both players passed the opening upcard — draw from Stock!', {
            target: actionId,
          });
        }
        if (this.ginState.discardPile.length === 0) {
          return this.rejectTap('Discard pile is empty — draw from the Stock pile!', {
            target: actionId,
          });
        }
        this.clearHint();
        this.clearRejection();
        this.pushGinUndoSnapshot();
        const prevHandSnapshot = this.ginState.players[0].hand.map((c) => ({ ...c }));
        const top = this.ginState.discardPile[this.ginState.discardPile.length - 1];
        this.ginState = applyGinRummyAction(this.ginState, {
          type: 'DRAW_DISCARD',
          actorId: 'human',
        });
        const formedMeld = top
          ? detectNewlyFormedGinMeld(
              prevHandSnapshot,
              this.ginState.players[0].hand,
              top,
            )
          : null;
        if (this.explicitSelectedCardId) {
          const postDrawSol = solveOptimalGinMelds(this.ginState.players[0].hand);
          const postDrawEval11 = evaluateElevenCardKnockOptions(
            this.ginState.players[0].hand,
            this.ginState.knockLimit,
            this.ginState.justPickedDiscardId,
          );
          if (
            (postDrawEval11.canKnock || Boolean(formedMeld)) &&
            postDrawSol.melds.some((m) =>
              m.cards.some((c) => c.id === this.explicitSelectedCardId),
            )
          ) {
            this.explicitSelectedCardId = undefined;
          }
        }
        if (top) {
          if (formedMeld) {
            this.emitMicroVictoryBeat({
              kind: 'gin_meld_formed',
              actorId: 'human',
              cards: formedMeld.cards,
              meldKind: formedMeld.meldKind,
              durationMs: 850,
            });
          }
          this.emitFeltGhostSlip({
            kind: 'gin_upcard_take',
            actorId: 'human',
            actorName: this.playerName,
            fromSeat: 'discard',
            toSeat: 'south',
            visibleCards: [top],
            faceDownCount: 0,
          });
          this.recordHandBroadcastBeat({
            turn: this.ginState.turnNumber,
            actorId: 'human',
            actorName: this.playerName,
            kind: 'draw_discard',
            cards: [top],
            summary: `${this.playerName} took ${formatCardBadge(top)} from Discard`,
          });
          const ginRival = this.ginState.players.find((p) => !p.isHuman);
          if (ginRival) {
            this.recordSessionGinSnatch('human', this.playerName, ginRival.id);
            this.triggerPartnerReaction(ginRival.id, 'caught_groan', 1850);
            if (ginRival.mascotId) {
              this.emitTableBanter(
                {
                  trigger: 'gin_human_pickup',
                  speakerId: ginRival.id,
                  speakerMascot: ginRival.mascotId,
                  targetName: this.playerName,
                  rank: top.rank,
                  suit: top.suit,
                },
                false,
                'caught_groan',
              );
            }
          }
        }
        if (top && insertSlot !== undefined) {
          this.insertDrawnCardAtHandSlot(top.id, insertSlot);
        }
        return {
          audioEvents: this.drainBanterChimes([]),
          useSurfaceCardSlide: true,
          flight: top ? { card: top, faceUp: true, from: 'discard', to: 'human' } : undefined,
          flights: top
            ? [
                {
                  card: top,
                  faceUp: true,
                  startFaceUp: true,
                  from: 'discard',
                  to: 'human',
                  durationMs: 440,
                  holdDestinationUntilLand: true,
                },
              ]
            : undefined,
          directorBeats: this.drainDirectorBeats(),
        };
      }
      if (this.ginState.phase === 'discarding') {
        return this.rejectTap('You already drew — tap a card in your hand to discard!', {
          cardId: topGinDiscard?.id ?? (actionId || undefined),
          target: actionId,
        });
      }
      return this.rejectTap('Tap the Stock pile or top Discard upcard to draw!', {
        cardId: topGinDiscard?.id ?? (actionId || undefined),
        target: actionId,
      });
    }

    if (this.warState) {
      if (actionId !== 'war_flip') {
        return this.rejectTap(
          this.warState.config.mode === 'tactical'
            ? 'Tap a Soldier in your 3-Card Reserve to duel!'
            : 'Tap your Soldier card or Flip to battle!',
          { cardId: actionId || undefined, target: actionId },
        );
      }
      const top = this.warState.players[0].reserve[0];
      return top
        ? this.handleHandCardClick(top.id)
        : this.rejectTap('No cards left in your Reserve!', { target: actionId });
    }

    if (this.crazyState) {
      const topC8Discard = this.crazyState.discardPile[this.crazyState.discardPile.length - 1];
      return this.rejectTap(
        this.crazyState.phase === 'choosing_wild_suit'
          ? 'Choose a new suit (♠, ♥, ♦, or ♣)!'
          : 'Cannot draw from the Discard pile in Crazy Eights — play a matching card or draw from Stock!',
        { cardId: topC8Discard?.id ?? (actionId || undefined), target: actionId },
      );
    }

    if (this.oldMaidState) {
      const donorIdx = getDonorIndex(this.oldMaidState.players, this.oldMaidState.activePlayerIndex);
      const donor = donorIdx >= 0 ? this.oldMaidState.players[donorIdx] : undefined;
      return this.rejectTap(
        `Tap a card in ${formatPossessive(donor?.name ?? 'your neighbor')} fan to draw!`,
        { target: actionId },
      );
    }

    if (this.heartsState) {
      const lastTrickPlay =
        this.heartsState.currentTrick[this.heartsState.currentTrick.length - 1] ??
        this.activeCompletedTrickHold?.plays[this.activeCompletedTrickHold.plays.length - 1];
      return this.rejectTap(
        'Cards in the center trick are already in play — tap a legal card in your hand!',
        { cardId: lastTrickPlay?.card.id ?? (actionId || undefined), target: actionId },
      );
    }

    return this.rejectTap('That table card cannot be picked up right now!', {
      cardId: actionId || undefined,
      target: actionId,
    });
  }

  public handleTableStackClick(actionId: string): StepExecutionResult | null {
    this.beginActionStep();
    const inactive = this.rejectIfInactiveTurn({ target: actionId });
    if (inactive === null) return null;

    if (this.goFishSession) {
      const st = this.goFishSession.getState();
      if (st.phase === 'awaiting_human_reply' && st.pendingHumanReply) {
        return this.rejectTap(
          `Answer ${formatPossessive(st.pendingHumanReply.askerName)} ask for ${getRankPluralLabel(st.pendingHumanReply.rank)} first!`,
          { target: actionId },
        );
      }
      if (st.phase === 'awaiting_pond_tap') {
        return this.rejectTap('Tap the center Pond to finish your Go Fish draw first!', {
          target: actionId,
        });
      }
      if (st.config.rulePreset !== 'club') {
        return this.rejectTap('4-card Books are already complete in Classic rules!', {
          target: actionId,
        });
      }
      if (actionId.startsWith('cap:')) {
        const rk = Number(actionId.slice(4)) as Rank;
        const capable = this.goFishSession.getCapableRanksForHuman();
        if (capable.includes(rk)) {
          const wasRoundOver = this.isRoundOrMatchOver();
          this.clearHint();
          this.clearRejection();
          this.activeGoFishHandoverBeat = null;
          const preBroadcastSnap = this.captureBroadcastUndoSnapshot();
          const capCard = st.players[0].hand.find((c) => c.rank === rk);
          const targetMeld = st.melds.find((m) => m.kind === 'trio' && m.rank === rk && !m.cappedById);
          if (targetMeld && targetMeld.ownerId !== 'human') {
            this.triggerPartnerReaction(targetMeld.ownerId, 'surprised_jolt', 1950);
          }
          const step = this.goFishSession.capFourth(rk);
          if (
            this.isStrictAntiXRayMode() &&
            (step.newEvents.some((e) => e.kind === 'refill') || this.isCpuTurn())
          ) {
            this.goFishStrictUndoLocked = true;
          }
          this.syncGoFishSelections();
          const postSt = this.goFishSession.getState();
          const capLocksUndo =
            postSt.phase === 'hand_over' ||
            postSt.phase === 'match_over' ||
            (step.newEvents.some((e) => e.kind === 'refill') && this.isStrictAntiXRayMode());
          if (capLocksUndo) {
            this.goFishBroadcastUndoStack = [];
          } else {
            this.goFishBroadcastUndoStack.push(preBroadcastSnap);
          }
          const updatedMeld = targetMeld
            ? postSt.melds.find((m) => m.id === targetMeld.id)
            : undefined;
          const rankPts = rk === 14 ? 15 : rk >= 11 ? 10 : rk;
          const capPts = rankPts + 15;
          if (updatedMeld) {
            this.setSpotlightReveal(
              {
                actorId: 'human',
                actorName: this.playerName,
                actorCompass: 'south',
                kickerLabel: `${this.playerName.toUpperCase()} • CAPPED 4TH ${getRankLabel(rk).toUpperCase()}`,
                detailLabel: `+${capPts} pts`,
                cards: updatedMeld.cards,
                tone: 'book',
              },
              2000,
            );
          }
          const reactOwner =
            (targetMeld && targetMeld.ownerId !== 'human'
              ? postSt.players.find((p) => p.id === targetMeld.ownerId)
              : undefined) ?? postSt.players.find((p) => !p.isHuman);
          if (reactOwner?.mascotId && !this.isRoundOrMatchOver()) {
            this.emitTableBanter(
              {
                trigger:
                  targetMeld && targetMeld.ownerId !== 'human'
                    ? 'gofish_robbed_by_human'
                    : 'gofish_human_meld',
                speakerId: reactOwner.id,
                speakerMascot: reactOwner.mascotId,
                targetName: this.playerName,
                rank: rk,
              },
              true,
              'surprised_jolt',
            );
          }
          this.pushDirectorBeat({
            kind: 'big_score_or_book',
            actorId: 'human',
            actorCompass: 'south',
            cards: capCard ? [capCard] : undefined,
            pointsDelta: capPts,
            intensity: 'dramatic',
          });
          if (updatedMeld && updatedMeld.cards.length >= 4) {
            const capVictimId =
              targetMeld && targetMeld.ownerId !== 'human' ? targetMeld.ownerId : undefined;
            this.emitMicroVictoryBeat({
              kind: 'go_fish_book',
              winnerId: 'human',
              rank: updatedMeld.rank,
              cards: updatedMeld.cards,
              durationMs: 1250,
            });
            this.emitCamaraderieBeat('go_fish_book', {
              winnerId: 'human',
              victimId: capVictimId,
              durationMs: 1350,
            });
            if (capVictimId) {
              const victimName =
                postSt.players.find((p) => p.id === capVictimId)?.name ?? 'Rival';
              this.setActiveRivalryArc(
                {
                  kind: 'go_fish_cap_steal',
                  actorId: 'human',
                  targetId: capVictimId,
                  count: capPts,
                  label: `Capped ${shortPartnerName(victimName)}'s ${getRankPluralLabel(rk)}!`,
                },
                2800,
              );
            }
          }
          const capAudio: AudioEventId[] = ['book_thump', 'cap_fanfare'];
          const capFlights: CardFlightSpec[] = [];
          if (capCard && targetMeld) {
            capFlights.push({
              card: capCard,
              faceUp: true,
              startFaceUp: true,
              from: 'human',
              to: { tableStackId: targetMeld.id },
              durationMs: 430,
              holdDestinationUntilLand: true,
            });
          }
          this.collectGoFishRefillEffects(
            step.newEvents,
            postSt,
            capFlights,
            capAudio,
            capFlights.length > 0 ? 450 : 80,
          );
          this.recordGoFishStepTelemetry(step.newEvents, postSt);
          this.maybeEmitCrossGameStakesBeats();
          this.maybeEmitEndOfHandBanterAndBeat(wasRoundOver);
          return {
            audioEvents: this.drainBanterChimes(capAudio),
            useSurfaceCardSlap: true,
            flight: capCard
              ? { card: capCard, faceUp: true, from: 'human', to: 'meld_left' }
              : undefined,
            flights: capFlights.length > 0 ? capFlights : undefined,
            directorBeats: this.drainDirectorBeats(),
          };
        }
        return this.rejectTap(
          `You need the 4th ${getRankLabel(rk)} in your hand to cap that Trio!`,
          { target: actionId },
        );
      }
      return this.rejectTap('That table set is already capped with all 4 cards!', {
        target: actionId,
      });
    }

    return this.rejectTap('Completed table stacks are locked during active play!', {
      target: actionId,
    });
  }

  public handleWildSuitClick(suit: Suit): StepExecutionResult | null {
    this.beginActionStep();
    const inactive = this.rejectIfInactiveTurn({ target: `wild_suit:${suit}` });
    if (inactive === null) return null;

    if (!this.crazyState || this.crazyState.phase !== 'choosing_wild_suit') {
      return this.rejectTap('You can only declare a wild suit right after playing an 8!', {
        target: `wild_suit:${suit}`,
      });
    }
    if (!(['spades', 'hearts', 'diamonds', 'clubs'] as readonly Suit[]).includes(suit)) {
      return this.rejectTap(
        'Choose a valid suit (♠, ♥, ♦, or ♣)!',
        { target: `wild_suit:${String(suit)}` },
      );
    }
    const wasRoundOver = this.isRoundOrMatchOver();
    this.clearHint();
    this.clearRejection();
    this.crazyState = applyCrazyEightsAction(this.crazyState, {
      type: 'CHOOSE_WILD_SUIT',
      actorId: 'human',
      suit,
    });
    this.recordHandBroadcastBeat({
      turn: this.crazyState.turnNumber,
      actorId: 'human',
      actorName: this.playerName,
      kind: 'wild_suit',
      cards: this.crazyState.discardPile.slice(-1),
      summary: `${this.playerName} called ${formatSuitTitleWithSymbol(suit)}`,
    });
    const nextSeat = this.crazyState.players[this.crazyState.activePlayerIndex];
    const speaker =
      (nextSeat && !nextSeat.isHuman ? nextSeat : undefined) ??
      this.crazyState.players.find((p) => !p.isHuman);
    if (speaker?.mascotId && !this.isRoundOrMatchOver()) {
      this.emitTableBanter(
        {
          trigger: 'crazy_human_wild_eight',
          speakerId: speaker.id,
          speakerMascot: speaker.mascotId,
          targetName: this.playerName,
          suit,
        },
        true,
        'surprised_jolt',
      );
    }
    this.pushDirectorBeat({
      kind: 'big_score_or_book',
      actorId: 'human',
      actorCompass: 'south',
      intensity: 'normal',
      label: `Wild 8 → ${formatSuitTitleWithSymbol(suit)}`,
    });
    const wildTopCard = this.crazyState.discardPile[this.crazyState.discardPile.length - 1];
    if (wildTopCard) {
      this.emitMicroVictoryBeat({
        kind: 'wild_eight_slam',
        actorId: 'human',
        targetSeatId: nextSeat?.id,
        declaredSuit: suit,
        card: wildTopCard,
        durationMs: 900,
      });
      this.emitCamaraderieBeat('wild_eight_slam', {
        actorId: 'human',
        victimId: nextSeat?.id,
        durationMs: 1300,
      });
    }
    this.maybeEmitCrossGameStakesBeats();
    this.maybeEmitEndOfHandBanterAndBeat(wasRoundOver);
    return {
      audioEvents: this.drainBanterChimes(['brass_coin']),
      directorBeats: this.drainDirectorBeats(),
    };
  }

  public handlePassEnvelopeClick(): StepExecutionResult | null {
    this.beginActionStep();
    const inactive = this.rejectIfInactiveTurn({ target: 'pass_envelope' });
    if (inactive === null) return null;

    if (!this.heartsState || this.heartsState.phase !== 'passing') {
      return this.rejectTap('Card passing is already complete for this hand!', {
        target: 'pass_envelope',
      });
    }
    if (this.heartsState.selectedPassCardIds.length !== 3) {
      const chosen = this.heartsState.selectedPassCardIds.length;
      const rem = 3 - chosen;
      return this.rejectTap(
        `Select ${rem} more card${rem === 1 ? '' : 's'} (${chosen}/3 chosen) before passing ${this.heartsState.passDirection}!`,
        { target: 'pass_envelope' },
      );
    }
    this.clearHint();
    this.clearRejection();
    this.explicitSelectedCardId = undefined;
    const prePassIds = new Set(this.heartsState.players[0].hand.map((c) => c.id));
    const outgoingCards = this.heartsState.selectedPassCardIds
      .map((id) => this.heartsState!.players[0].hand.find((c) => c.id === id))
      .filter((c): c is Card => Boolean(c));
    const dir = this.heartsState.passDirection;
    const recipientRivalId =
      dir === 'left'
        ? this.heartsState.players[1]?.id
        : dir === 'across'
          ? this.heartsState.players[2]?.id
          : this.heartsState.players[3]?.id;
    const senderRivalId =
      dir === 'left'
        ? this.heartsState.players[3]?.id
        : dir === 'across'
          ? this.heartsState.players[2]?.id
          : this.heartsState.players[1]?.id;

    // Anti-peek fairness lock: clearing heartsUndoStack prevents Pass-3 Undo X-Ray exploits!
    this.clearHeartsUndoStack();
    const senderPlayer = senderRivalId
      ? this.heartsState.players.find((p) => p.id === senderRivalId)
      : undefined;
    this.heartsState = applyHeartsAction(this.heartsState, { type: 'CONFIRM_PASS' });
    this.initialHandTableSnapshot = this.captureCurrentTableSnapshot();
    const incomingCards = this.heartsState.players[0].hand.filter((c) => !prePassIds.has(c.id));
    if (incomingCards.length > 0) {
      const fromWho = senderPlayer ? shortPartnerName(senderPlayer.name).toUpperCase() : 'NEIGHBOR';
      this.setSpotlightReveal(
        {
          actorId: 'human',
          actorName: this.playerName,
          actorCompass: 'south',
          kickerLabel: `PASSED FROM ${fromWho}`,
          cards: incomingCards,
          tone: 'transfer',
        },
        2100,
      );
      if (
        senderPlayer &&
        !senderPlayer.isHuman &&
        incomingCards.some((c) => c.id === QUEEN_OF_SPADES_ID)
      ) {
        this.emitCamaraderieBeat('hearts_pass_poison', {
          winnerId: senderPlayer.id,
          durationMs: 1500,
        });
      }
    }
    const passSpeaker = senderPlayer ?? this.heartsState.players[1];
    if (passSpeaker?.mascotId) {
      this.emitTableBanter(
        {
          trigger: 'hearts_pass_exchange',
          speakerId: passSpeaker.id,
          speakerMascot: passSpeaker.mascotId,
          targetName: this.playerName,
        },
        false,
        'speaking',
      );
    }
    const passFlights: CardFlightSpec[] = [];
    if (recipientRivalId) {
      outgoingCards.forEach((oc, idx) => {
        passFlights.push({
          card: oc,
          faceUp: false,
          startFaceUp: true,
          from: 'human',
          to: { rivalId: recipientRivalId },
          delayMs: idx * 55,
          durationMs: 440,
          holdDestinationUntilLand: false,
        });
      });
    }
    if (senderRivalId) {
      incomingCards.forEach((ic, idx) => {
        passFlights.push({
          card: ic,
          faceUp: true,
          startFaceUp: false,
          from: { rivalId: senderRivalId },
          to: 'human',
          delayMs: 180 + idx * 70,
          durationMs: 470,
          holdDestinationUntilLand: true,
        });
      });
    }
    return {
      audioEvents: this.drainBanterChimes(['card_riffle']),
      flights: passFlights.length > 0 ? passFlights : undefined,
      directorBeats: this.drainDirectorBeats(),
      recommendedDwellMs: 720,
    };
  }

  private finalizeHumanGinKnock(
    wasRoundOverBefore: boolean,
    discardCard?: Card,
    wasGinOrBigGin = false,
  ): StepExecutionResult {
    const st = this.ginState!;
    const sd = st.showdown;
    const ginRival = st.players[1];
    const sdSeq = this.buildAndStoreGinShowdownSequence(st);
    if (sd) {
      const layoffNote =
        sd.defenderLayoffs.length > 0
          ? `Defender laid off ${sd.defenderLayoffs.map(formatCardBadge).join(', ')}`
          : `${sd.knockerDeadwoodPts} vs ${sd.defenderNetDeadwoodPts} deadwood`;
      this.setSpotlightReveal(
        {
          actorId: 'human',
          actorName: this.playerName,
          actorCompass: 'south',
          kickerLabel:
            sd.outcome === 'big_gin'
              ? `${this.playerName.toUpperCase()} • BIG GIN! (+${sd.pointsAwarded} PTS)`
              : sd.outcome === 'gin'
                ? `${this.playerName.toUpperCase()} • GIN! (+${sd.pointsAwarded} PTS)`
                : sd.outcome === 'undercut'
                  ? `UNDERCUT! (+${sd.pointsAwarded} PTS TO DEFENDER)`
                  : `${this.playerName.toUpperCase()} • KNOCK WIN (+${sd.pointsAwarded} PTS)`,
          detailLabel: layoffNote,
          cards: sd.knockerMelds.flatMap((m) => m.cards).slice(0, 4),
          tone: 'book',
        },
        2200,
      );
      this.pushDirectorBeat({
        kind: 'gin_knock_reveal_buildup',
        phase: 'pre_reveal',
        actorId: 'human',
        actorCompass: 'south',
        mascotId: ginRival?.mascotId,
        pointsDelta: sd.pointsAwarded,
        intensity: 'dramatic',
        bystanderReactions: this.buildDramaticBystanderReactions([], 'gin_knock'),
      });
      if (sdSeq && sdSeq.defenderLayoffs.length > 0) {
        this.pushDirectorBeat({
          kind: 'gin_layoff_cascade',
          phase: 'resolve',
          actorId: sdSeq.defenderId,
          actorCompass: 'north',
          targetId: 'human',
          targetCompass: 'south',
          mascotId: ginRival?.mascotId,
          cards: sdSeq.defenderLayoffs.map((l) => l.card),
          intensity: 'dramatic',
        });
      }
      this.recordHandBroadcastBeat({
        turn: st.turnNumber,
        actorId: sd.outcome === 'undercut' ? (ginRival?.id ?? 'cpu-1') : 'human',
        actorName: sd.outcome === 'undercut' ? (ginRival?.name ?? 'Opponent') : this.playerName,
        victimId: sd.outcome === 'undercut' ? 'human' : ginRival?.id,
        victimName: sd.outcome === 'undercut' ? this.playerName : ginRival?.name,
        kind: sd.outcome,
        cards: sd.knockerMelds.flatMap((m) => m.cards).slice(0, 4),
        pointsDelta: sd.pointsAwarded,
        summary:
          sd.outcome === 'undercut'
            ? `${shortPartnerName(ginRival?.name ?? 'Opponent')} undercut ${this.playerName} (+${sd.pointsAwarded})`
            : `${this.playerName} ${sd.outcome === 'big_gin' ? 'hit Big Gin' : sd.outcome === 'gin' ? 'declared Gin' : 'knocked'} (+${sd.pointsAwarded})`,
      });
      if (sd.outcome === 'undercut') {
        if (ginRival?.mascotId) {
          this.emitTableBanter(
            {
              trigger: 'gin_undercut',
              speakerId: ginRival.id,
              speakerMascot: ginRival.mascotId,
              targetName: this.playerName,
              pointsDelta: sd.pointsAwarded,
              maxLengthMode: 'air_pocket',
            },
            true,
            'celebrate_nod',
          );
        }
        this.pushDirectorBeat({
          kind: 'undercut',
          actorId: ginRival?.id ?? 'cpu-1',
          actorCompass: 'north',
          targetId: 'human',
          targetCompass: 'south',
          mascotId: ginRival?.mascotId,
          pointsDelta: sd.pointsAwarded,
          intensity: 'dramatic',
        });
        this.emitCamaraderieBeat('gin_knock', {
          winnerId: ginRival?.id ?? 'cpu-1',
          victimId: 'human',
          durationMs: 1500,
        });
        this.setActiveRivalryArc(
          {
            kind: 'gin_undercut',
            actorId: ginRival?.id ?? 'cpu-1',
            targetId: 'human',
            count: sd.pointsAwarded,
            label: `UNDERCUT! +${sd.pointsAwarded} PTS`,
          },
          3200,
        );
      } else {
        if (ginRival?.mascotId) {
          this.emitTableBanter(
            {
              trigger: 'gin_human_knock_or_gin',
              speakerId: ginRival.id,
              speakerMascot: ginRival.mascotId,
              targetName: this.playerName,
              pointsDelta: sd.pointsAwarded,
              isGin: Boolean(sd.outcome === 'gin' || sd.outcome === 'big_gin'),
            },
            true,
            'caught_groan',
          );
        }
        this.pushDirectorBeat({
          kind: 'gin_knock',
          actorId: 'human',
          actorCompass: 'south',
          mascotId: ginRival?.mascotId,
          pointsDelta: sd.pointsAwarded,
          intensity: 'dramatic',
        });
        this.emitCamaraderieBeat('gin_knock', {
          winnerId: 'human',
          victimId: ginRival?.id,
          durationMs: 1500,
        });
        if (sd.outcome === 'gin' || sd.outcome === 'big_gin') {
          this.setActiveRivalryArc(
            {
              kind: 'gin_clean_sweep',
              actorId: 'human',
              targetId: ginRival?.id,
              count: sd.pointsAwarded,
              label:
                sd.outcome === 'big_gin'
                  ? `BIG GIN! +${sd.pointsAwarded} PTS`
                  : `GIN! +${sd.pointsAwarded} PTS`,
            },
            3200,
          );
        }
      }
    }
    this.maybeEmitCrossGameStakesBeats();
    this.maybeEmitEndOfHandBanterAndBeat(wasRoundOverBefore);
    const isGinBonus =
      wasGinOrBigGin || sd?.outcome === 'gin' || sd?.outcome === 'big_gin';
    return {
      audioEvents: this.drainBanterChimes(['book_thump', isGinBonus ? 'cap_fanfare' : 'trio_chime']),
      useSurfaceCardSlap: true,
      flight: discardCard
        ? { card: discardCard, faceUp: true, from: 'human', to: 'discard' }
        : undefined,
      directorBeats: this.drainDirectorBeats(),
    };
  }

  public handleKnockWithCard(cardIdOrClickKey?: string): StepExecutionResult | null {
    if (typeof cardIdOrClickKey !== 'string' || cardIdOrClickKey.trim().length === 0) {
      return this.handlePrimaryCoinClick();
    }
    this.beginActionStep();
    const inactive = this.rejectIfInactiveTurn({ cardId: cardIdOrClickKey, target: 'coin' });
    if (inactive === null) return null;

    if (!this.ginState) {
      return this.rejectTap('Knocking is only available in Gin Rummy!', {
        cardId: cardIdOrClickKey,
        target: 'coin',
      });
    }
    if (this.ginState.phase === 'drawing') {
      return this.rejectTap('Draw from Stock or Discard pile first!', {
        cardId: cardIdOrClickKey,
        target: 'coin',
      });
    }
    if (this.ginState.phase !== 'discarding') {
      return this.rejectTap('Cannot Knock right now!', {
        cardId: cardIdOrClickKey,
        target: 'coin',
      });
    }

    const human = this.ginState.players[0];
    const eval11 = evaluateElevenCardKnockOptions(
      human.hand,
      this.ginState.knockLimit,
      this.ginState.justPickedDiscardId,
    );
    if (eval11.canBigGin) {
      const wasRoundOver = this.isRoundOrMatchOver();
      this.clearHint();
      this.clearRejection();
      this.explicitSelectedCardId = undefined;
      this.clearGinUndoStack();
      const orderedIdsForBigGin = this.customHandOrder ? [...this.customHandOrder] : undefined;
      this.ginState = applyGinRummyAction(this.ginState, {
        type: 'KNOCK_OR_GIN',
        actorId: 'human',
        discardCardId: undefined,
        orderedHandIds: orderedIdsForBigGin,
      });
      return this.finalizeHumanGinKnock(wasRoundOver, undefined, true);
    }

    const card = human.hand.find((c) => c.id === cardIdOrClickKey);
    if (!card) {
      return this.rejectTap('Select a card from your hand to discard and Knock!', {
        cardId: cardIdOrClickKey,
        target: 'coin',
      });
    }
    if (card.id === this.ginState.justPickedDiscardId) {
      return this.rejectTap(
        `Cannot discard ${formatCardBadge(card)} on the exact turn you took it from the Discard pile!`,
        { cardId: card.id, target: 'coin' },
      );
    }

    const afterSol = solveOptimalGinMelds(human.hand.filter((c) => c.id !== card.id));
    if (afterSol.deadwoodPoints > this.ginState.knockLimit) {
      const reason =
        this.ginState.knockLimit === 0
          ? `Discarding ${formatCardBadge(card)} leaves ${afterSol.deadwoodPoints} deadwood — Oklahoma Ace upcard requires GIN (0 deadwood)!`
          : `Discarding ${formatCardBadge(card)} leaves ${afterSol.deadwoodPoints} deadwood (need ≤ ${this.ginState.knockLimit} to Knock)!`;
      return this.rejectTap(reason, { cardId: card.id, target: 'coin' });
    }

    const wasRoundOver = this.isRoundOrMatchOver();
    this.clearHint();
    this.clearRejection();
    this.explicitSelectedCardId = undefined;
    this.clearGinUndoStack();
    const orderedIdsForKnock = this.customHandOrder ? [...this.customHandOrder] : undefined;
    this.ginState = applyGinRummyAction(this.ginState, {
      type: 'KNOCK_OR_GIN',
      actorId: 'human',
      discardCardId: card.id,
      orderedHandIds: orderedIdsForKnock,
    });
    return this.finalizeHumanGinKnock(wasRoundOver, card, afterSol.deadwoodPoints === 0);
  }

  public handleWarShuffleDeck(): StepExecutionResult | null {
    const inactive = this.rejectIfInactiveTurn({ target: 'shuffle_deck' });
    if (inactive === null) return null;
    if (!this.warState) {
      return this.rejectTap('Shuffle Deck is only available in Classic War!', {
        target: 'shuffle_deck',
      });
    }
    if (this.warState.config.mode !== 'tactical') {
      return this.rejectTap('Deck shuffling is only available in Tactical 3-Card Hand mode!', {
        target: 'shuffle_deck',
      });
    }
    if (this.warState.phase === 'in_war_tie') {
      return this.rejectTap('Cannot shuffle your deck during an active War tie!', {
        target: 'shuffle_deck',
      });
    }
    const human = this.warState.players[0];
    const poolLen = human.drawDeck.length + human.spoils.length;
    if (poolLen <= 1) {
      return this.rejectTap('Need at least 2 face-down deck or spoils cards to shuffle!', {
        target: 'shuffle_deck',
      });
    }
    this.clearHint();
    this.clearRejection();
    this.explicitSelectedCardId = undefined;
    this.customHandOrder = null;
    this.pushWarUndoSnapshot();
    this.warState = shuffleHumanWarDeck(this.warState);
    return {
      audioEvents: ['card_riffle'],
      recommendedDwellMs: 320,
    };
  }

  public handlePrimaryCoinClick(): StepExecutionResult | null {
    this.beginActionStep();
    const inactive = this.rejectIfInactiveTurn({ target: 'coin' });
    if (inactive === null) return null;

    if (this.goFishSession) {
      const st = this.goFishSession.getState();
      if (st.config.rulePreset !== 'club') {
        return this.rejectTap('Call the Hook wagers are only active in Club Rules!', {
          target: 'coin',
        });
      }
      if (!this.goFishSession.isHumanTurn() || st.phase !== 'awaiting_ask') {
        return this.rejectTap('Tap the center Pond to draw before arming Call the Hook!', {
          target: 'coin',
        });
      }
      this.clearRejection();
      this.goFishHookArmed = !this.goFishHookArmed;
      if (this.goFishHookArmed) {
        this.pushDirectorBeat({
          kind: 'gofish_hook_armed',
          phase: 'pre_reveal',
          actorId: 'human',
          actorCompass: 'south',
          intensity: 'normal',
          label: 'Hook ×2 Armed',
        });
      }
      return {
        audioEvents: [this.goFishHookArmed ? 'hook_call' : 'brass_coin'],
        directorBeats: this.drainDirectorBeats(),
      };
    }

    if (this.warState) {
      const reserve = this.warState.players[0].reserve;
      const pick =
        (this.explicitSelectedCardId
          ? reserve.find((c) => c.id === this.explicitSelectedCardId)
          : undefined) ?? reserve[0];
      return pick
        ? this.commitHandCardInternal(pick.id)
        : this.rejectTap('No cards left in your Reserve!', { target: 'coin' });
    }

    if (this.crazyState) {
      if (this.crazyState.phase === 'playing') {
        return this.handlePondClick();
      }
      return this.rejectTap(
        'Choose a new suit (♠, ♥, ♦, or ♣) first!',
        { target: 'coin' },
      );
    }

    if (this.oldMaidState) {
      return this.shuffleOwnFan();
    }

    if (this.ginState) {
      if (this.ginState.phase === 'drawing') {
        if (
          this.ginState.firstUpcardPhase === 'non_dealer_option' ||
          this.ginState.firstUpcardPhase === 'dealer_option'
        ) {
          return this.handleGinPassUpcard();
        }
        return this.rejectTap('Draw from Stock or Discard pile first!', { target: 'coin' });
      }
      if (this.ginState.phase === 'discarding') {
        const eval11 = evaluateElevenCardKnockOptions(
          this.ginState.players[0].hand,
          this.ginState.knockLimit,
          this.ginState.justPickedDiscardId,
        );
        if (!eval11.canKnock) {
          const reason =
            this.ginState.knockLimit === 0
              ? `Oklahoma Ace upcard requires GIN (0 deadwood) — your best discard leaves ${eval11.bestAfterDiscard.deadwoodPoints} deadwood!`
              : `Need deadwood ≤ ${this.ginState.knockLimit} to Knock (best discard leaves ${eval11.bestAfterDiscard.deadwoodPoints} deadwood)!`;
          return this.rejectTap(reason, { target: 'coin' });
        }
        let chosenDiscard = eval11.canBigGin ? undefined : eval11.bestDiscardCard;
        let chosenIsGin = eval11.canBigGin || eval11.canGin;
        if (
          !eval11.canBigGin &&
          this.explicitSelectedCardId &&
          this.explicitSelectedCardId !== this.ginState.justPickedDiscardId
        ) {
          const explicitCard = this.ginState.players[0].hand.find(
            (c) => c.id === this.explicitSelectedCardId,
          );
          if (explicitCard) {
            const explicitSol = solveOptimalGinMelds(
              this.ginState.players[0].hand.filter((c) => c.id !== explicitCard.id),
            );
            if (explicitSol.deadwoodPoints <= this.ginState.knockLimit) {
              chosenDiscard = explicitCard;
              chosenIsGin = explicitSol.deadwoodPoints === 0;
            }
          }
        }
        const wasRoundOver = this.isRoundOrMatchOver();
        this.clearHint();
        this.clearRejection();
        this.explicitSelectedCardId = undefined;
        this.clearGinUndoStack();
        const orderedIdsForCoinKnock = this.customHandOrder ? [...this.customHandOrder] : undefined;
        this.ginState = applyGinRummyAction(this.ginState, {
          type: 'KNOCK_OR_GIN',
          actorId: 'human',
          discardCardId: chosenDiscard?.id,
          orderedHandIds: orderedIdsForCoinKnock,
        });
        return this.finalizeHumanGinKnock(wasRoundOver, chosenDiscard, chosenIsGin);
      }
    }

    if (this.heartsState) {
      if (this.heartsState.phase === 'passing') {
        return this.handlePassEnvelopeClick();
      }
      if (this.heartsState.phase === 'playing') {
        if (this.canClaimRemainingTricks()) {
          return this.claimRemainingTricks();
        }
        return this.rejectTap(
          'Cannot claim remaining tricks yet — play a legal highlighted card from your hand!',
          { target: 'coin' },
        );
      }
    }

    if (this.pokerState) {
      const legal = getPokerLegalActions(this.pokerState, 0);
      if (this.pokerState.phase === 'betting' && this.pokerState.activeSeatIndex === 0) {
        if (legal.canCheck) return this.pokerCheck();
        if (legal.canCall) return this.pokerCall();
      }
      return this.rejectTap('Wait for action to reach your seat!', { target: 'coin' });
    }

    if (this.blackjackState) {
      if (this.blackjackState.phase === 'betting') {
        return this.blackjackDeal();
      }
      if (this.blackjackState.phase === 'insurance_offer') {
        return this.blackjackInsurance(false);
      }
      if (this.blackjackState.phase === 'player_turn') {
        return this.blackjackStand();
      }
      return this.rejectTap('Wait for the Blackjack table to finish acting!', { target: 'coin' });
    }

    return this.rejectTap('Action coin is not active right now!', { target: 'coin' });
  }

  // ==========================================================================
  // 6-MAX NO-LIMIT TEXAS HOLD'EM & CASINO BLACKJACK DEDICATED ACTIONS
  // ==========================================================================

  private setRivalActionBeat(
    seatId: string,
    compass: SeatCompass6Max,
    actionKey: PokerRivalActionKey,
    durationMs = 950,
  ): RivalActionBeat {
    const beat: RivalActionBeat = { seatId, compass, actionKey, durationMs };
    this.activeRivalAction = {
      beat,
      expiresAtMs: Date.now() + Math.max(450, durationMs),
    };
    return beat;
  }

  private computePokerBestHandLabel(holeCards: readonly Card[], communityCards: readonly Card[]): string {
    if (holeCards.length < 2) return 'No Cards';
    if (communityCards.length >= 3) {
      return evaluatePokerHand([...holeCards, ...communityCards]).categoryLabel;
    }
    const [a, b] = holeCards;
    if (a.rank === b.rank) {
      return `Pocket ${getRankPluralLabel(a.rank)}`;
    }
    const hi = a.rank >= b.rank ? a : b;
    const lo = a.rank >= b.rank ? b : a;
    return `${getRankShortLabel(hi.rank)}-${getRankShortLabel(lo.rank)}${a.suit === b.suit ? ' Suited' : ' High'}`;
  }

  private static computePokerChipTell(
    mascotId: MascotId | undefined,
    wasBluff: boolean,
    isTilted: boolean,
    isAllIn: boolean,
    seed: number,
  ): { sloppiness01: number; splashStyle: PokerChipSplashStyle } {
    const hash01 = ((Math.imul(seed ^ 0x5f356495, 2654435761) >>> 0) % 1000) / 1000;
    const isShark = mascotId === 'vesper' || mascotId === 'chameleon' || mascotId === 'peacock';
    const isLaser = mascotId === 'bramwell' || mascotId === 'aldous';
    const isSloppy = mascotId === 'barnaby' || mascotId === 'rocco';

    let sloppiness = 0.28;
    if (isSloppy) {
      sloppiness = wasBluff ? 0.86 : isAllIn ? 0.72 : 0.48;
    } else if (isLaser) {
      sloppiness = wasBluff ? 0.30 : 0.08;
    } else if (isShark) {
      // Sharks occasionally invert/Hollywood their chip motion so players must earn real reads!
      const reverseTell = hash01 < 0.42;
      sloppiness = wasBluff ? (reverseTell ? 0.14 : 0.56) : reverseTell ? 0.44 : 0.16;
    } else if (mascotId === 'clover') {
      sloppiness = wasBluff ? 0.76 : 0.24;
    } else {
      sloppiness = wasBluff ? 0.66 : 0.22;
    }
    if (isTilted) {
      sloppiness = Math.min(0.98, sloppiness + 0.22);
    }
    const clamped = Math.round(Math.max(0, Math.min(1, sloppiness)) * 100) / 100;
    const splashStyle: PokerChipSplashStyle =
      clamped >= 0.62 ? 'sloppy_bluff' : clamped <= 0.22 ? 'measured_value' : 'confident_snap';
    return { sloppiness01: clamped, splashStyle };
  }

  private buildPokerStepDiffEvents(
    prev: PokerState,
    next: PokerState,
  ): { chipTransfers: ChipTransferEvent[]; streetDeal: StreetDealEvent | null } {
    const chipTransfers: ChipTransferEvent[] = [];
    const newEvents = next.history.slice(prev.history.length);
    for (const ev of newEvents) {
      const seat = next.seats.find((s) => s.id === ev.actorId);
      const amt = ev.amountChips ?? 0;
      if (!seat || amt <= 0) continue;
      if (
        ev.kind === 'ante' ||
        ev.kind === 'small_blind' ||
        ev.kind === 'big_blind' ||
        ev.kind === 'bet' ||
        ev.kind === 'call' ||
        ev.kind === 'raise' ||
        ev.kind === 'all_in'
      ) {
        this.chipTransferSeq += 1;
        const kind: ChipTransferKind =
          ev.kind === 'small_blind' || ev.kind === 'big_blind' ? 'blind' : ev.kind;
        let tellSloppiness01: number | undefined;
        if (
          !seat.isHuman &&
          (ev.kind === 'bet' || ev.kind === 'raise' || ev.kind === 'all_in' || ev.kind === 'call')
        ) {
          const isTilted = (this.sessionPokerTiltedHandsBySeat.get(seat.id) ?? 0) > 0;
          const tell = MultiGameController.computePokerChipTell(
            seat.mascotId,
            Boolean(ev.meta?.wasBluffIntent),
            isTilted,
            ev.kind === 'all_in',
            next.handNumber * 31 + ev.seq * 17 + seat.seatIndex,
          );
          tellSloppiness01 = tell.sloppiness01;
          this.pokerSeatChipSplashStyle.set(seat.id, tell.splashStyle);
        }
        chipTransfers.push({
          id: `ct-${this.chipTransferSeq}`,
          fromSeat: seat.compass,
          toSeatOrPot: 'pot',
          amountChips: amt,
          kind,
          ...(tellSloppiness01 !== undefined ? { tellSloppiness01 } : {}),
        });
      } else if (ev.kind === 'uncalled_refund') {
        this.chipTransferSeq += 1;
        chipTransfers.push({
          id: `ct-${this.chipTransferSeq}`,
          fromSeat: 'pot',
          toSeatOrPot: seat.compass,
          amountChips: amt,
          kind: 'refund',
        });
      } else if (ev.kind === 'pot_award') {
        this.chipTransferSeq += 1;
        chipTransfers.push({
          id: `ct-${this.chipTransferSeq}`,
          fromSeat: 'pot',
          toSeatOrPot: seat.compass,
          amountChips: amt,
          kind: 'pot_sweep',
        });
      }
    }

    // Live text-free Sunny (`clover`) tail-thump tell when he hits a postflop monster (Two Pair+)!
    if (next.communityCards.length >= 3) {
      for (const s of next.seats) {
        if (s.mascotId === 'clover' && !s.folded && !s.eliminated && s.holeCards.length === 2) {
          const ev = evaluatePokerHand([...s.holeCards, ...next.communityCards]);
          if (ev.categoryIndex >= 2) {
            this.pokerSeatTailThump.add(s.id);
          } else {
            this.pokerSeatTailThump.delete(s.id);
          }
        }
      }
    }

    let streetDeal: StreetDealEvent | null = null;
    if (next.communityCards.length > prev.communityCards.length) {
      const prevLen = prev.communityCards.length;
      const nextLen = next.communityCards.length;
      if (prevLen === 0 && nextLen >= 3) {
        this.streetDealSeq += 1;
        streetDeal = {
          seq: this.streetDealSeq,
          street: 'flop',
          cards: next.communityCards.slice(0, 3).map((c) => ({ ...c })),
          burnedCount: 1,
        };
      } else if (prevLen < 4 && nextLen >= 4) {
        this.streetDealSeq += 1;
        streetDeal = {
          seq: this.streetDealSeq,
          street: 'turn',
          cards: [{ ...next.communityCards[3] }],
          burnedCount: 1,
        };
      } else if (prevLen < 5 && nextLen >= 5) {
        this.streetDealSeq += 1;
        streetDeal = {
          seq: this.streetDealSeq,
          street: 'river',
          cards: [{ ...next.communityCards[4] }],
          burnedCount: 1,
        };
      }
    }

    this.lastChipTransferEvents = chipTransfers;
    this.lastStreetDealEvent = streetDeal;
    return { chipTransfers, streetDeal };
  }

  private buildBlackjackStepDiffEvents(
    prev: BlackjackState,
    next: BlackjackState,
  ): { chipTransfers: ChipTransferEvent[]; shoeDealCount: number } {
    const chipTransfers: ChipTransferEvent[] = [];
    const newEvents = next.history.slice(prev.history.length);
    const compassOf = (actorId: string): SeatCompass6Max => {
      if (actorId === 'human') return 'south';
      return next.tablemates.find((t) => t.seatId === actorId)?.compass ?? 'north';
    };

    for (const ev of newEvents) {
      const amt = ev.amountChips ?? 0;
      if (ev.kind === 'deal' || ev.kind === 'double' || ev.kind === 'split') {
        if (amt > 0) {
          this.chipTransferSeq += 1;
          chipTransfers.push({
            id: `ct-${this.chipTransferSeq}`,
            fromSeat: compassOf(ev.actorId),
            toSeatOrPot: 'house',
            amountChips: amt,
            kind: 'bj_wager',
          });
        }
      } else if (ev.kind === 'insurance' && amt > 0) {
        this.chipTransferSeq += 1;
        chipTransfers.push({
          id: `ct-${this.chipTransferSeq}`,
          fromSeat: compassOf(ev.actorId),
          toSeatOrPot: 'house',
          amountChips: amt,
          kind: 'bj_insurance',
        });
      }
    }

    // Settlement transfers when hand completes (human + tablemates)
    if (next.phase === 'hand_over' && prev.phase !== 'hand_over') {
      const humanNet =
        next.humanHands.reduce((acc, h) => acc + (h.netPayoutChips ?? 0), 0) +
        next.humanInsuranceNetPayoutChips;
      const hasNaturalBj = next.humanHands.some(
        (h) => h.isNaturalBlackjack && h.outcome === 'blackjack',
      );
      this.blackjackPayoutSeq += 1;
      const payoutRatio: '3:2' | '6:5' | '1:1' | 'push' | 'loss' = hasNaturalBj
        ? next.config.payoutRatio
        : humanNet > 0
          ? '1:1'
          : humanNet < 0
            ? 'loss'
            : 'push';
      this.lastBlackjackPayoutEvent = {
        seq: this.blackjackPayoutSeq,
        handIndex: 0,
        amount: Math.abs(humanNet),
        isBlackjack3To2: hasNaturalBj && next.config.payoutRatio === '3:2',
        seat: 'south',
        ratio: payoutRatio,
        netChips: humanNet,
      };
      if (humanNet > 0) {
        this.chipTransferSeq += 1;
        chipTransfers.push({
          id: `ct-${this.chipTransferSeq}`,
          fromSeat: 'house',
          toSeatOrPot: 'south',
          amountChips: humanNet,
          kind: 'bj_payout',
        });
      } else if (humanNet < 0) {
        this.chipTransferSeq += 1;
        chipTransfers.push({
          id: `ct-${this.chipTransferSeq}`,
          fromSeat: 'south',
          toSeatOrPot: 'house',
          amountChips: Math.abs(humanNet),
          kind: 'bj_loss',
        });
      }
      for (const tm of next.tablemates) {
        const tmNet =
          tm.hands.reduce((acc, h) => acc + (h.netPayoutChips ?? 0), 0) +
          tm.insuranceNetPayoutChips;
        if (tmNet > 0) {
          this.chipTransferSeq += 1;
          chipTransfers.push({
            id: `ct-${this.chipTransferSeq}`,
            fromSeat: 'house',
            toSeatOrPot: tm.compass,
            amountChips: tmNet,
            kind: 'bj_payout',
          });
        } else if (tmNet < 0) {
          this.chipTransferSeq += 1;
          chipTransfers.push({
            id: `ct-${this.chipTransferSeq}`,
            fromSeat: tm.compass,
            toSeatOrPot: 'house',
            amountChips: Math.abs(tmNet),
            kind: 'bj_loss',
          });
        }
      }
    }

    const shoeDealCount =
      next.shoeNumber === prev.shoeNumber ? Math.max(0, prev.shoe.length - next.shoe.length) : 0;
    this.lastChipTransferEvents = chipTransfers;
    this.lastBlackjackShoeDealCount = shoeDealCount;
    return { chipTransfers, shoeDealCount };
  }

  private buildPokerAllInEquityHud(
    st: PokerState,
    snapshot: PokerBroadcastSnapshot,
  ): PokerAllInEquityHud | null {
    // STRICT ZERO-PEEKING INVARIANT: never populate All-In equities unless legally tabled in `all_in_runout`!
    if (st.phase !== 'all_in_runout' || !snapshot.allInRunout) {
      return null;
    }
    const runout = snapshot.allInRunout;
    const liveSeats = st.seats.filter((s) => !s.folded && !s.eliminated && s.holeCards.length === 2);
    if (liveSeats.length < 2) return null;

    const maxEquity = Math.max(...liveSeats.map((s) => runout.seatEquities[s.id] ?? 0));
    const rows: PokerAllInEquityRow[] = liveSeats.map((s) => {
      const equityPct = Math.round((runout.seatEquities[s.id] ?? 0) * 10) / 10;
      const isFavorite = equityPct >= maxEquity - 0.1 && equityPct > 0;
      const outCards = (runout.seatOuts[s.id] ?? []).map((c) => ({ ...c }));
      const handLabel =
        runout.seatCategories[s.id] ?? this.computePokerBestHandLabel(s.holeCards, st.communityCards);
      return {
        seatId: s.id,
        name: s.name,
        mascotId: s.mascotId,
        compass: s.compass,
        equityPct,
        handLabel,
        outCards,
        outsSummary: formatPokerOutsSummary(outCards, isFavorite, equityPct),
        isFavorite,
      };
    });

    rows.sort((a, b) => b.equityPct - a.equityPct);
    return {
      street: runout.street,
      exact: runout.exact,
      boardsEvaluated: runout.boardsEvaluated,
      rows,
    };
  }

  public static formatPokerDetailedHandLabel(
    cards: readonly Card[],
    compareAgainstCards?: readonly Card[],
  ): string {
    if (cards.length < 5) {
      if (cards.length === 2) {
        if (cards[0].rank === cards[1].rank) {
          return `Pocket ${getRankShortLabel(cards[0].rank)}s`;
        }
        const hi = Math.max(cards[0].rank, cards[1].rank) as Rank;
        const lo = Math.min(cards[0].rank, cards[1].rank) as Rank;
        return `${getRankShortLabel(hi)}-${getRankShortLabel(lo)} High`;
      }
      return 'Hand';
    }
    const ev = evaluatePokerHand(cards);
    const best5Ids = new Set(getBestPokerFiveCardIds(cards));
    const best5 = cards.filter((c) => best5Ids.has(c.id));
    const sorted = [...best5].sort((a, b) => b.rank - a.rank);
    const rankCounts = new Map<Rank, number>();
    for (const c of sorted) {
      rankCounts.set(c.rank, (rankCounts.get(c.rank) ?? 0) + 1);
    }
    const groups = Array.from(rankCounts.entries()).sort((a, b) =>
      b[1] !== a[1] ? b[1] - a[1] : b[0] - a[0],
    );
    const r = (rank: Rank) => getRankShortLabel(rank);
    // Optional opponent comparison: if both hands tie on category & primary rank (e.g. Pair of 3s
    // sharing board A/Q kickers), pinpoint the ACTUAL deciding kicker (`10 kicker`, NOT `A kicker`)!
    let oppKickers: Rank[] | null = null;
    let oppRanks: Rank[] | null = null;
    let oppSameCategoryAndPrimary = false;
    if (compareAgainstCards && compareAgainstCards.length >= 5) {
      const oppEv = evaluatePokerHand(compareAgainstCards);
      if (oppEv.category === ev.category && oppEv.score !== ev.score) {
        const oIds = new Set(getBestPokerFiveCardIds(compareAgainstCards));
        const oSorted = compareAgainstCards
          .filter((c) => oIds.has(c.id))
          .sort((a, b) => b.rank - a.rank);
        if (oSorted.length === 5) {
          const oCounts = new Map<Rank, number>();
          for (const c of oSorted) oCounts.set(c.rank, (oCounts.get(c.rank) ?? 0) + 1);
          const oGroups = Array.from(oCounts.entries()).sort((a, b) =>
            b[1] !== a[1] ? b[1] - a[1] : b[0] - a[0],
          );
          oppRanks = oSorted.map((c) => c.rank);
          oppKickers = oGroups.filter((g) => g[1] === 1).map((g) => g[0]);
          if (ev.category === 'one_pair' || ev.category === 'three_of_a_kind' || ev.category === 'four_of_a_kind') {
            oppSameCategoryAndPrimary = groups[0]?.[0] === oGroups[0]?.[0];
          } else if (ev.category === 'two_pair') {
            oppSameCategoryAndPrimary =
              groups[0]?.[0] === oGroups[0]?.[0] && groups[1]?.[0] === oGroups[1]?.[0];
          } else if (ev.category === 'high_card' || ev.category === 'flush') {
            oppSameCategoryAndPrimary = sorted[0]?.rank === oSorted[0]?.rank;
          }
        }
      }
    }
    switch (ev.category) {
      case 'straight_flush': {
        const isWheel =
          sorted.some((c) => c.rank === 14) && sorted.some((c) => c.rank === 2);
        if (!isWheel && sorted[0]?.rank === 14) return 'Royal Flush';
        return `${isWheel ? '5' : r(sorted[0].rank)}-High Straight Flush`;
      }
      case 'four_of_a_kind':
        return `Four ${r(groups[0][0])}s`;
      case 'full_house':
        return `Full House (${r(groups[0][0])}s full of ${r(groups[1][0])}s)`;
      case 'flush': {
        const top = sorted[0];
        if (oppSameCategoryAndPrimary && oppRanks) {
          const myRanks = sorted.map((c) => c.rank);
          const diffIdx = myRanks.findIndex((rk, i) => rk !== oppRanks![i]);
          if (diffIdx >= 1 && top) {
            return `${r(top.rank)}-High Flush (${r(myRanks[diffIdx])} kicker)`;
          }
        }
        return top
          ? `Flush (${r(top.rank)}${getSuitSymbol(top.suit)} high)`
          : 'Flush';
      }
      case 'straight': {
        const isWheel =
          sorted.some((c) => c.rank === 14) && sorted.some((c) => c.rank === 2);
        return `${isWheel ? '5' : r(sorted[0].rank)}-High Straight`;
      }
      case 'three_of_a_kind': {
        if (oppSameCategoryAndPrimary && oppKickers) {
          const myKickers = groups.filter((g) => g[1] === 1).map((g) => g[0]);
          const diffIdx = myKickers.findIndex((rk, i) => rk !== oppKickers![i]);
          const dec = diffIdx >= 0 ? myKickers[diffIdx] : myKickers[0];
          if (dec) return `Three ${r(groups[0][0])}s (${r(dec)} kicker)`;
        }
        return `Three ${r(groups[0][0])}s`;
      }
      case 'two_pair': {
        if (oppSameCategoryAndPrimary && oppKickers) {
          const myK = groups.find((g) => g[1] === 1)?.[0];
          if (myK) return `Two Pair (${r(groups[0][0])}s & ${r(groups[1][0])}s, ${r(myK)} kicker)`;
        }
        return `Two Pair (${r(groups[0][0])}s & ${r(groups[1][0])}s)`;
      }
      case 'one_pair': {
        const myKickers = groups.filter((g) => g[1] === 1).map((g) => g[0]);
        const diffIdx =
          oppSameCategoryAndPrimary && oppKickers
            ? myKickers.findIndex((rk, i) => rk !== oppKickers![i])
            : 0;
        const kicker = diffIdx >= 0 ? myKickers[diffIdx] : myKickers[0];
        return kicker
          ? `Pair of ${r(groups[0][0])}s (${r(kicker)} kicker)`
          : `Pair of ${r(groups[0][0])}s`;
      }
      case 'high_card':
      default:
        if (oppSameCategoryAndPrimary && oppRanks) {
          const myRanks = sorted.map((c) => c.rank);
          const diffIdx = myRanks.findIndex((rk, i) => rk !== oppRanks![i]);
          if (diffIdx >= 2 && sorted[0]) {
            return `${r(sorted[0].rank)}-High (${r(myRanks[diffIdx])} kicker)`;
          }
        }
        return sorted.length >= 2
          ? `${r(sorted[0].rank)}-${r(sorted[1].rank)} High`
          : sorted[0]
            ? `${r(sorted[0].rank)}-High`
            : 'High Card';
    }
  }

  /**
   * Builds a crisp, human-readable Poker Showdown comparison string naming the runner-up and
   * pinpointing the EXACT deciding kicker whenever both hands share category & primary rank —
   * structurally banning tautologies like `"High Card (A) beats High Card (A)"`!
   */
  public static formatPokerShowdownComparison(
    winnerName: string,
    winnerCards: readonly Card[],
    runnerUpName: string,
    runnerUpCards: readonly Card[],
  ): string {
    const winLabelBase = MultiGameController.formatPokerDetailedHandLabel(winnerCards);
    if (winnerCards.length < 5 || runnerUpCards.length < 5) {
      const loseLabelBase = MultiGameController.formatPokerDetailedHandLabel(runnerUpCards);
      if (winLabelBase === loseLabelBase) {
        return `Split Pot — Tied on ${winLabelBase}`;
      }
      return `${winLabelBase} beats ${formatPossessiveName(runnerUpName)} ${loseLabelBase}`;
    }

    const wEval = evaluatePokerHand(winnerCards);
    const lEval = evaluatePokerHand(runnerUpCards);
    if (wEval.score === lEval.score) {
      return `Split Pot — Tied on ${winLabelBase}`;
    }

    const extractBest5 = (cards: readonly Card[]) => {
      const ids = new Set(getBestPokerFiveCardIds(cards));
      const best5 = cards.filter((c) => ids.has(c.id));
      const sorted = [...best5].sort((a, b) => b.rank - a.rank);
      const counts = new Map<Rank, number>();
      for (const c of sorted) {
        counts.set(c.rank, (counts.get(c.rank) ?? 0) + 1);
      }
      const groups = Array.from(counts.entries()).sort((a, b) =>
        b[1] !== a[1] ? b[1] - a[1] : b[0] - a[0],
      );
      return { sorted, groups };
    };

    const w = extractBest5(winnerCards);
    const l = extractBest5(runnerUpCards);
    const r = (rank: Rank) => getRankShortLabel(rank);
    const losePoss = formatPossessiveName(runnerUpName);
    const winPoss = formatPossessiveName(winnerName);

    const compactNoKicker = (cat: typeof wEval.category, parsed: ReturnType<typeof extractBest5>): string => {
      const { sorted, groups } = parsed;
      switch (cat) {
        case 'straight_flush': {
          const isWheel = sorted.some((c) => c.rank === 14) && sorted.some((c) => c.rank === 2);
          if (!isWheel && sorted[0]?.rank === 14) return 'Royal Flush';
          return `${isWheel ? '5' : r(sorted[0].rank)}-High Straight Flush`;
        }
        case 'four_of_a_kind':
          return `Four ${r(groups[0][0])}s`;
        case 'full_house':
          return `Full House (${r(groups[0][0])}s full of ${r(groups[1][0])}s)`;
        case 'flush':
          return `${r(sorted[0].rank)}-High Flush`;
        case 'straight': {
          const isWheel = sorted.some((c) => c.rank === 14) && sorted.some((c) => c.rank === 2);
          return `${isWheel ? '5' : r(sorted[0].rank)}-High Straight`;
        }
        case 'three_of_a_kind':
          return `Three ${r(groups[0][0])}s`;
        case 'two_pair':
          return `Two Pair (${r(groups[0][0])}s & ${r(groups[1][0])}s)`;
        case 'one_pair':
          return `Pair of ${r(groups[0][0])}s`;
        case 'high_card':
        default:
          return sorted.length >= 2
            ? `${r(sorted[0].rank)}-${r(sorted[1].rank)} High`
            : `${r(sorted[0]?.rank ?? 14)}-High`;
      }
    };

    // Different categories -> clean compact labels + runner-up name
    if (wEval.category !== lEval.category) {
      return `${compactNoKicker(wEval.category, w)} beats ${losePoss} ${compactNoKicker(lEval.category, l)}`;
    }

    // Same category -> pinpoint the EXACT deciding rank / kicker!
    switch (wEval.category) {
      case 'high_card': {
        const wRanks = w.sorted.map((c) => c.rank);
        const lRanks = l.sorted.map((c) => c.rank);
        const diffIdx = wRanks.findIndex((rk, i) => rk !== lRanks[i]);
        if (diffIdx === 0) {
          return `${r(wRanks[0])}-${r(wRanks[1])} High beats ${losePoss} ${r(lRanks[0])}-${r(lRanks[1])} High`;
        }
        if (diffIdx === 1) {
          return `${winPoss} ${r(wRanks[0])}-${r(wRanks[1])} High beats ${losePoss} ${r(lRanks[0])}-${r(lRanks[1])} High`;
        }
        const wi = diffIdx >= 0 ? wRanks[diffIdx] : wRanks[1];
        const li = diffIdx >= 0 ? lRanks[diffIdx] : lRanks[1];
        return `${r(wRanks[0])}-High (${r(wi)} kicker) beats ${losePoss} ${r(lRanks[0])}-High (${r(li)} kicker)`;
      }
      case 'flush': {
        const wRanks = w.sorted.map((c) => c.rank);
        const lRanks = l.sorted.map((c) => c.rank);
        const diffIdx = wRanks.findIndex((rk, i) => rk !== lRanks[i]);
        if (diffIdx === 0) {
          return `${r(wRanks[0])}-High Flush beats ${losePoss} ${r(lRanks[0])}-High Flush`;
        }
        if (diffIdx === 1) {
          return `${r(wRanks[0])}-${r(wRanks[1])} Flush beats ${losePoss} ${r(lRanks[0])}-${r(lRanks[1])} Flush`;
        }
        const wi = diffIdx >= 0 ? wRanks[diffIdx] : wRanks[1];
        const li = diffIdx >= 0 ? lRanks[diffIdx] : lRanks[1];
        return `${r(wRanks[0])}-High Flush (${r(wi)} kicker) beats ${losePoss} (${r(li)} kicker)`;
      }
      case 'one_pair': {
        const wPair = w.groups[0][0];
        const lPair = l.groups[0][0];
        if (wPair !== lPair) {
          return `Pair of ${r(wPair)}s beats ${losePoss} Pair of ${r(lPair)}s`;
        }
        const wKickers = w.groups.filter((g) => g[1] === 1).map((g) => g[0]);
        const lKickers = l.groups.filter((g) => g[1] === 1).map((g) => g[0]);
        const diffIdx = wKickers.findIndex((rk, i) => rk !== lKickers[i]);
        const wi = diffIdx >= 0 ? wKickers[diffIdx] : wKickers[0];
        const li = diffIdx >= 0 ? lKickers[diffIdx] : lKickers[0];
        return `Pair of ${r(wPair)}s (${r(wi)} kicker) beats ${losePoss} (${r(li)} kicker)`;
      }
      case 'two_pair': {
        const wTop = w.groups[0][0];
        const wBot = w.groups[1][0];
        const lTop = l.groups[0][0];
        const lBot = l.groups[1][0];
        if (wTop !== lTop || wBot !== lBot) {
          return `Two Pair (${r(wTop)}s & ${r(wBot)}s) beats ${losePoss} Two Pair (${r(lTop)}s & ${r(lBot)}s)`;
        }
        const wK = w.groups.find((g) => g[1] === 1)?.[0] ?? w.sorted[4].rank;
        const lK = l.groups.find((g) => g[1] === 1)?.[0] ?? l.sorted[4].rank;
        return `Two Pair (${r(wTop)}s & ${r(wBot)}s, ${r(wK)} kicker) beats ${losePoss} (${r(lK)} kicker)`;
      }
      case 'three_of_a_kind': {
        const wTrips = w.groups[0][0];
        const lTrips = l.groups[0][0];
        if (wTrips !== lTrips) {
          return `Three ${r(wTrips)}s beats ${losePoss} Three ${r(lTrips)}s`;
        }
        const wKickers = w.groups.filter((g) => g[1] === 1).map((g) => g[0]);
        const lKickers = l.groups.filter((g) => g[1] === 1).map((g) => g[0]);
        const diffIdx = wKickers.findIndex((rk, i) => rk !== lKickers[i]);
        const wi = diffIdx >= 0 ? wKickers[diffIdx] : wKickers[0];
        const li = diffIdx >= 0 ? lKickers[diffIdx] : lKickers[0];
        return `Three ${r(wTrips)}s (${r(wi)} kicker) beats ${losePoss} (${r(li)} kicker)`;
      }
      case 'four_of_a_kind': {
        const wQuads = w.groups[0][0];
        const lQuads = l.groups[0][0];
        if (wQuads !== lQuads) {
          return `Four ${r(wQuads)}s beats ${losePoss} Four ${r(lQuads)}s`;
        }
        const wK = w.groups.find((g) => g[1] === 1)?.[0] ?? w.sorted[4].rank;
        const lK = l.groups.find((g) => g[1] === 1)?.[0] ?? l.sorted[4].rank;
        return `Four ${r(wQuads)}s (${r(wK)} kicker) beats ${losePoss} (${r(lK)} kicker)`;
      }
      case 'full_house':
      case 'straight':
      case 'straight_flush':
      default: {
        const wStr = compactNoKicker(wEval.category, w);
        const lStr = compactNoKicker(lEval.category, l);
        if (wStr === lStr) {
          return `Split Pot — Tied on ${wStr}`;
        }
        return `${wStr} beats ${losePoss} ${lStr}`;
      }
    }
  }

  private buildPokerLiveHandRankBadge(
    st: PokerState,
    snapshot: PokerBroadcastSnapshot,
  ): PokerLiveHandRankBadge | null {
    const human = st.seats[0];
    if (!human || human.folded || human.eliminated || human.holeCards.length !== 2) {
      return null;
    }
    const allHeroCards = [...human.holeCards, ...st.communityCards];
    let madeLabel: string;
    let kickerLabel: string | undefined;
    let tier: PokerLiveHandRankBadge['tier'] = 'high';
    let categoryKey = 'high_card';
    let liveBestFiveCardIds: string[] = [];

    if (st.communityCards.length >= 3) {
      const ev = evaluatePokerHand(allHeroCards);
      categoryKey = ev.category;
      madeLabel = ev.categoryLabel;
      liveBestFiveCardIds = getBestPokerFiveCardIds(allHeroCards);
      const detailed = MultiGameController.formatPokerDetailedHandLabel(allHeroCards);
      if (detailed !== madeLabel) {
        const m = /\(([^)]+)\)/.exec(detailed);
        if (m?.[1]) kickerLabel = m[1];
      }
      if (ev.categoryIndex >= 5) tier = 'monster';
      else if (ev.categoryIndex >= 2) tier = 'strong';
      else if (ev.categoryIndex === 1) tier = 'pair';
      else tier = 'high';
    } else {
      const [c0, c1] = human.holeCards;
      const hi = Math.max(c0.rank, c1.rank) as Rank;
      const lo = Math.min(c0.rank, c1.rank) as Rank;
      if (c0.rank === c1.rank) {
        categoryKey = 'one_pair';
        madeLabel = `Pocket ${getRankShortLabel(hi)}s`;
        tier = hi >= 11 ? 'strong' : 'pair';
      } else {
        madeLabel = `${getRankShortLabel(hi)}-${getRankShortLabel(lo)}${c0.suit === c1.suit ? ' Suited' : ''}`;
        tier = 'high';
      }
      liveBestFiveCardIds = [c0.id, c1.id];
    }

    const potOdds = snapshot.heroPotOdds;
    const outsCount = st.communityCards.length >= 3 && st.communityCards.length < 5 ? (potOdds?.totalOuts ?? 0) : 0;
    let drawLabel: string | undefined;
    if (outsCount > 0 && potOdds) {
      const parts = potOdds.categories
        .filter((cat) => cat.cards.length >= 4)
        .slice(0, 2)
        .map((cat) => cat.label);
      drawLabel =
        parts.length > 0 ? `${parts.join(' + ')} · ${outsCount} outs` : `${outsCount} live outs`;
    }

    const catOrder: Record<string, number> = {
      high_card: 0,
      one_pair: 1,
      two_pair: 2,
      three_of_a_kind: 3,
      straight: 4,
      flush: 5,
      full_house: 6,
      four_of_a_kind: 7,
      straight_flush: 8,
    };
    let justImproved = false;
    if (
      this.pokerLastHeroHandRankStreet !== null &&
      this.pokerLastHeroHandRankStreet !== st.street &&
      this.pokerLastHeroHandRankCategory !== null &&
      (catOrder[categoryKey] ?? 0) > (catOrder[this.pokerLastHeroHandRankCategory] ?? 0)
    ) {
      justImproved = true;
    }
    this.pokerLastHeroHandRankCategory = categoryKey;
    this.pokerLastHeroHandRankStreet = st.street;

    return {
      madeLabel,
      label: madeLabel,
      ...(kickerLabel ? { kickerLabel } : {}),
      ...(drawLabel ? { drawLabel } : {}),
      outsCount,
      tier,
      tone: tier,
      justImproved,
      liveBestFiveCardIds,
    };
  }

  private static evaluateBlackjack21Plus3(
    playerCards: readonly Card[],
    dealerUpcard: Card,
    wagerChips: number,
  ): BlackjackSideBet21Plus3Result {
    const cleanWager = Math.max(0, Math.floor(wagerChips));
    if (cleanWager <= 0 || playerCards.length < 2) {
      return {
        wagerChips: 0,
        outcome: 'lose',
        label: 'No 21+3',
        multiplier: 0,
        netPayoutChips: 0,
        winningCards: [],
      };
    }
    const trio: Card[] = [{ ...playerCards[0] }, { ...playerCards[1] }, { ...dealerUpcard }];
    const allSameSuit = trio[0].suit === trio[1].suit && trio[1].suit === trio[2].suit;
    const allSameRank = trio[0].rank === trio[1].rank && trio[1].rank === trio[2].rank;
    const ranks = trio.map((c) => c.rank).sort((a, b) => a - b);
    const isWheelStraight = ranks[0] === 2 && ranks[1] === 3 && ranks[2] === 14;
    const isNormalStraight = ranks[1] === ranks[0] + 1 && ranks[2] === ranks[1] + 1;
    const isStraight = isWheelStraight || isNormalStraight;

    if (allSameRank && allSameSuit) {
      return {
        wagerChips: cleanWager,
        outcome: 'suited_trips',
        label: 'Suited Trips (100:1)!',
        multiplier: 100,
        netPayoutChips: cleanWager * 100,
        winningCards: trio,
      };
    }
    if (isStraight && allSameSuit) {
      return {
        wagerChips: cleanWager,
        outcome: 'straight_flush',
        label: 'Straight Flush (40:1)!',
        multiplier: 40,
        netPayoutChips: cleanWager * 40,
        winningCards: trio,
      };
    }
    if (allSameRank) {
      return {
        wagerChips: cleanWager,
        outcome: 'three_of_a_kind',
        label: 'Three of a Kind (30:1)!',
        multiplier: 30,
        netPayoutChips: cleanWager * 30,
        winningCards: trio,
      };
    }
    if (isStraight) {
      return {
        wagerChips: cleanWager,
        outcome: 'straight',
        label: 'Straight (10:1)!',
        multiplier: 10,
        netPayoutChips: cleanWager * 10,
        winningCards: trio,
      };
    }
    if (allSameSuit) {
      return {
        wagerChips: cleanWager,
        outcome: 'flush',
        label: 'Flush (5:1)!',
        multiplier: 5,
        netPayoutChips: cleanWager * 5,
        winningCards: trio,
      };
    }
    return {
      wagerChips: cleanWager,
      outcome: 'lose',
      label: 'No 21+3 Match',
      multiplier: 0,
      netPayoutChips: -cleanWager,
      winningCards: [],
    };
  }

  private buildPokerShowdownRevealHud(st: PokerState): PokerShowdownRevealHud | null {
    if (st.phase !== 'hand_over' && st.phase !== 'match_over') {
      return null;
    }
    const xray = st.postHandXRay;
    const winnerSeatIds = xray?.winnerSeatIds ? [...xray.winnerSeatIds] : [];
    const winnerSet = new Set(winnerSeatIds);
    const totalPot = xray?.totalPotChips ?? st.settledPotChips ?? st.potChips;
    // IMPORTANT: Never filter out `s.eliminated` at Showdown — a seat that just busted out in an All-In
    // showdown gets marked `eliminated = true` during settlement, yet MUST appear in Showdown reveals!
    const showdownSeatIds = new Set((xray?.showdownRankings ?? []).map((r) => r.seatId));
    const contenders = st.seats.filter(
      (s) =>
        !s.folded &&
        s.holeCards.length === 2 &&
        (showdownSeatIds.size > 0 ? showdownSeatIds.has(s.id) : !s.eliminated),
    );

    // Uncontested fold pot: nobody is forced to show hole cards (unless already revealed at showdown)
    if (contenders.length <= 1 || !xray || xray.showdownRankings.length === 0) {
      return {
        winningCardIds: [],
        winnerSeatIds,
        potChips: totalPot,
        winningHandLabel: 'Uncontested Pot',
        revealedRivalHands: [],
      };
    }

    // WSOP Aggressor-First Showdown Reveal Order:
    // Last bet/raise/all-in aggressor on the final street shows FIRST; otherwise first active seat left of Dealer Button!
    const wasAllInShowdown = st.history.some((ev) => ev.kind === 'all_in_table');
    const contenderIds = new Set(contenders.map((s) => s.id));
    const streetsOrder: readonly PokerState['street'][] = ['river', 'turn', 'flop', 'preflop'];
    let firstShowSeatIdx = -1;
    for (const str of streetsOrder) {
      const lastAgg = [...st.history]
        .reverse()
        .find(
          (ev) =>
            ev.street === str &&
            contenderIds.has(ev.actorId) &&
            (ev.kind === 'bet' || ev.kind === 'raise' || ev.kind === 'all_in'),
        );
      if (lastAgg) {
        firstShowSeatIdx = st.seats.findIndex((s) => s.id === lastAgg.actorId);
        break;
      }
    }
    if (firstShowSeatIdx < 0) {
      const n = st.seats.length;
      for (let off = 1; off <= n; off += 1) {
        const idx = (st.dealerSeatIndex + off) % n;
        if (contenderIds.has(st.seats[idx].id)) {
          firstShowSeatIdx = idx;
          break;
        }
      }
    }

    const orderedContenders: PokerState['seats'][number][] = [];
    const n = st.seats.length;
    for (let off = 0; off < n; off += 1) {
      const seat = st.seats[(firstShowSeatIdx + off) % n];
      if (contenderIds.has(seat.id)) orderedContenders.push(seat);
    }

    const rankBySeat = new Map(xray.showdownRankings.map((r) => [r.seatId, r]));
    let bestShownScore = -1;
    const revealedRivalHands: PokerShowdownRevealEntry[] = [];

    orderedContenders.forEach((seat, idx) => {
      const rankRow = rankBySeat.get(seat.id);
      const score = rankRow?.score ?? evaluatePokerHand([...seat.holeCards, ...st.communityCards]).score;
      const isWinner = winnerSet.has(seat.id) || seat.wonChipsThisHand > 0;
      // WSOP Muck rule: Reveal #1 always shows; All-In showdown forces all cards face-up;
      // subsequent non-winning hands beaten by an already-shown hand cleanly muck!
      const mustShow =
        idx === 0 ||
        wasAllInShowdown ||
        isWinner ||
        seat.isHuman ||
        score >= bestShownScore;
      const mucked = !mustShow;
      if (!mucked && score > bestShownScore) {
        bestShownScore = score;
      }
      revealedRivalHands.push({
        seatId: seat.id,
        name: seat.name,
        mascotId: seat.mascotId,
        compass: seat.compass,
        cards: mucked
          ? null
          : [{ ...seat.holeCards[0] }, { ...seat.holeCards[1] }],
        handRankLabel: mucked
          ? 'Mucked'
          : rankRow?.categoryLabel ?? this.computePokerBestHandLabel(seat.holeCards, st.communityCards),
        mucked,
        isWinner,
        wonChips: seat.wonChipsThisHand,
        revealOrder: idx + 1,
      });
    });

    const primaryWinner =
      st.seats.find((s) => s.id === winnerSeatIds[0]) ??
      orderedContenders.find((s) => winnerSet.has(s.id)) ??
      orderedContenders[0];
    const winningCardIds =
      primaryWinner && st.communityCards.length >= 3
        ? getBestPokerFiveCardIds([...primaryWinner.holeCards, ...st.communityCards])
        : [];
    const topRankRow = primaryWinner ? rankBySeat.get(primaryWinner.id) : xray.showdownRankings[0];
    // Best beaten non-folded Showdown hand ("what beat what" clarity with exact deciding kicker + runner-up name!)
    const runnerUpRank = xray.showdownRankings
      .filter((r) => !winnerSet.has(r.seatId))
      .sort((a, b) => b.score - a.score)[0];
    const runnerUpSeat = runnerUpRank
      ? st.seats.find((s) => s.id === runnerUpRank.seatId)
      : undefined;
    const winnerAllCards =
      primaryWinner && st.communityCards.length >= 3
        ? [...primaryWinner.holeCards, ...st.communityCards]
        : undefined;
    const runnerUpAllCards =
      runnerUpSeat && st.communityCards.length >= 3
        ? [...runnerUpSeat.holeCards, ...st.communityCards]
        : undefined;
    const detailedWinnerLabel = winnerAllCards
      ? MultiGameController.formatPokerDetailedHandLabel(winnerAllCards, runnerUpAllCards)
      : topRankRow?.categoryLabel ?? 'Showdown';
    const runnerUpHandLabel = runnerUpAllCards
      ? MultiGameController.formatPokerDetailedHandLabel(runnerUpAllCards, winnerAllCards)
      : runnerUpRank?.categoryLabel;
    let whatBeatWhatSummary: string | undefined;
    if (winnerSeatIds.length > 1) {
      whatBeatWhatSummary = `Split Pot — Tied on ${detailedWinnerLabel}`;
    } else if (primaryWinner && runnerUpSeat && st.communityCards.length >= 3) {
      whatBeatWhatSummary = MultiGameController.formatPokerShowdownComparison(
        primaryWinner.name,
        [...primaryWinner.holeCards, ...st.communityCards],
        runnerUpSeat.name,
        [...runnerUpSeat.holeCards, ...st.communityCards],
      );
    } else if (runnerUpHandLabel && runnerUpHandLabel !== detailedWinnerLabel) {
      whatBeatWhatSummary = `${detailedWinnerLabel} beats ${runnerUpSeat ? `${formatPossessiveName(runnerUpSeat.name)} ` : ''}${runnerUpHandLabel}`;
    }

    return {
      winningCardIds,
      winnerSeatIds,
      potChips: totalPot,
      winningHandLabel: detailedWinnerLabel,
      ...(runnerUpHandLabel ? { runnerUpHandLabel } : {}),
      ...(whatBeatWhatSummary ? { whatBeatWhatSummary } : {}),
      rivalReadNote: this.pokerDossierUnlockNote ? { ...this.pokerDossierUnlockNote } : null,
      revealedRivalHands,
    };
  }

  private syncPokerPostHandEffects(
    prevState: PokerState,
    nextState: PokerState,
    audioEvents: AudioEventId[],
  ): void {
    const isNowOver = nextState.phase === 'hand_over' || nextState.phase === 'match_over';
    const wasOver = prevState.phase === 'hand_over' || prevState.phase === 'match_over';
    if (!isNowOver || wasOver) return;

    audioEvents.push('chip_pot_sweep');
    const xray = nextState.postHandXRay;
    const humanWon = Boolean(xray?.winnerSeatIds.includes('human'));

    // Evaluate Hold'em Collector Trophy milestones (monster hand / stone bluff / hero call)
    if (xray && humanWon) {
      const humanRank = xray.showdownRankings.find((r) => r.seatId === 'human');
      if (
        humanRank &&
        (humanRank.category === 'full_house' ||
          humanRank.category === 'four_of_a_kind' ||
          humanRank.category === 'straight_flush')
      ) {
        this.handPokerMonsterWon = true;
      }
      // Stone bluff: won pot with zero showdown rankings (all rivals folded) after raising/betting on turn/river with <= high_card
      if (xray.showdownRankings.length === 0) {
        const humanLateAgg = [...nextState.history]
          .reverse()
          .find(
            (ev) =>
              ev.actorId === 'human' &&
              (ev.street === 'turn' || ev.street === 'river') &&
              (ev.kind === 'bet' || ev.kind === 'raise' || ev.kind === 'all_in'),
          );
        if (
          humanLateAgg &&
          (!humanLateAgg.meta?.handCategoryAtAction ||
            humanLateAgg.meta.handCategoryAtAction === 'high_card')
        ) {
          this.handPokerBluffWon = true;
        }
      }
      // Hero call: called a river bet/raise/all-in and won at showdown
      if (xray.showdownRankings.length >= 2) {
        const humanRiverCall = nextState.history.some(
          (ev) =>
            ev.actorId === 'human' &&
            ev.street === 'river' &&
            (ev.kind === 'call' || ev.kind === 'all_in') &&
            (ev.meta?.toCallBeforeAction ?? 0) > 0,
        );
        if (humanRiverCall) {
          this.handPokerHeroCall = true;
        }
      }
      // Sweeping a full 6-Max Hold'em table also earns the Gold River Hero Call trophy!
      if (nextState.phase === 'match_over' && nextState.seats.length >= 6) {
        this.handPokerHeroCall = true;
      }
    }

    // Fire species-voiced 160-line Bluff / Cooler / Hero-Call / Slowplay Confession + 6-Max Camaraderie & Rivalry Arcs!
    const confession = xray?.bluffConfessions[0];
    if (confession) {
      const triggerByKind: Record<typeof confession.kind, BanterTrigger> = {
        river_bluff: 'poker_bluff_reveal',
        hero_call: 'poker_hero_call',
        cooler: 'poker_cooler_clash',
        slowplay_trap: 'poker_slow_roll',
      };
      const speakerSeat = nextState.seats.find((s) => s.id === confession.seatId);
      const speakerCompass = speakerSeat
        ? resolveSeatCompass(speakerSeat.seatIndex, nextState.seats.length as 2 | 3 | 4 | 5 | 6)
        : 'north';
      this.emitTableBanter(
        {
          trigger: triggerByKind[confession.kind],
          speakerId: confession.seatId,
          speakerMascot: confession.mascotId,
          targetPlayerId: 'human',
          targetName: this.playerName,
          overrideHeadline: confession.line,
        },
        true,
        confession.fooledHuman ? 'confident_lean' : 'caught_groan',
      );
      if (confession.kind === 'river_bluff' || confession.kind === 'hero_call') {
        this.sessionPokerBluffCatches += 1;
        if (!confession.fooledHuman && confession.seatId !== 'human') {
          this.sessionPokerCaughtBluffsBySeat.set(
            confession.seatId,
            (this.sessionPokerCaughtBluffsBySeat.get(confession.seatId) ?? 0) + 1,
          );
          // Getting caught red-handed on a bluff tilts reactive rivals for 3 hands!
          this.sessionPokerTiltedHandsBySeat.set(confession.seatId, 3);
        }
        this.emitCamaraderieBeat('poker_bluff_caught', {
          winnerId: humanWon ? 'human' : confession.seatId,
          victimId: humanWon ? confession.seatId : 'human',
          durationMs: 1550,
        });
        this.setActiveRivalryArc(
          {
            kind: 'poker_bluff_feud',
            actorId: confession.seatId,
            targetId: 'human',
            count: this.sessionPokerBluffCatches,
            label:
              confession.kind === 'hero_call'
                ? `Hero Call vs ${shortPartnerName(confession.actorName)}!`
                : `Bluff Feud: ${shortPartnerName(confession.actorName)}`,
          },
          2800,
        );
        this.pushDirectorBeat({
          kind: 'poker_bluff_caught',
          phase: 'post_reveal',
          actorId: confession.seatId,
          actorCompass: speakerCompass,
          mascotId: confession.mascotId,
          intensity: 'dramatic',
          label: confession.kind === 'hero_call' ? 'HERO CALL!' : 'BLUFF EXPOSED!',
        });
      } else if (confession.kind === 'cooler') {
        this.emitCamaraderieBeat('poker_cooler_showdown', {
          winnerId: xray?.winnerSeatIds[0],
          durationMs: 1550,
        });
      }
    }

    // Verify post-hand Stare-Down read & persist into SaveState.rivalReadDossier (zero cheat leak mid-hand!)
    if (this.pendingPokerStareDownRead) {
      const read = this.pendingPokerStareDownRead;
      const targetSeat = nextState.seats.find((s) => s.id === read.seatId);
      const targetShown = Boolean(
        xray?.showdownRankings.some((r) => r.seatId === read.seatId) ||
          targetSeat?.revealedAtShowdown,
      );
      if (targetSeat && targetShown) {
        const readAccurate =
          (read.targetHadWeakHand && (read.humanDecision === 'call' || read.humanDecision === 'raise' || humanWon)) ||
          (!read.targetHadWeakHand && read.humanDecision === 'fold');
        if (readAccurate) {
          const poss = getMascotPronouns(read.mascotId).possessive;
          const tellPhrases: Record<PokerStareDownTellType, { bluff: string; value: string }> = {
            hollywood_reverse_tell: {
              bluff: 'fakes calm confidence as a reverse-tell on big bets.',
              value: 'puts on a Hollywood reverse-tell over real value.',
            },
            double_blink: {
              bluff: 'flashes a quick double-blink when firing a bluff.',
              value: 'hides behind a quick double-blink with real value.',
            },
            nervous_avert: {
              bluff: `averts ${poss} gaze sideways when running a bluff.`,
              value: 'looks away casually even while holding strong value.',
            },
            card_fidget: {
              bluff: `fidgets with ${poss} hole cards when bluffing.`,
              value: `fidgets lightly with ${poss} cards on real value.`,
            },
            smug_slip: {
              bluff: 'lets a smug grin slip to sell a bold bluff.',
              value: 'lets a smug grin slip when holding a monster.',
            },
            calm_lock: {
              bluff: 'holds a stone-still stare while running a bluff.',
              value: 'locks a calm, steady stare when holding real value.',
            },
          };
          const tellCopy = tellPhrases[read.tellType];
          const summary = `${shortPartnerName(read.speakerName)} ${read.targetHadWeakHand ? tellCopy.bluff : tellCopy.value}`;
          let verifiedCount = 1;
          try {
            const rec = recordRivalReadDossierEntry(read.mascotId, {
              tellType: read.tellType,
              summary,
            });
            verifiedCount = rec.entry.verifiedCount;
          } catch {
            // Safe SSR/Node fallback if storage unavailable
          }
          if (read.targetHadWeakHand && humanWon) {
            this.sessionPokerCaughtBluffsBySeat.set(
              read.seatId,
              (this.sessionPokerCaughtBluffsBySeat.get(read.seatId) ?? 0) + 1,
            );
          }
          this.pokerDossierUnlockNote = {
            mascotId: read.mascotId,
            speakerName: read.speakerName,
            tellType: read.tellType,
            note: summary,
            verifiedCount,
          };
        }
      }
      this.pendingPokerStareDownRead = null;
    }

    // Cross-rival Knockout celebration banter when a seat busts out of the table!
    const newlyBusted = nextState.seats.find(
      (s, i) => !s.isHuman && s.stack === 0 && (prevState.seats[i]?.stack ?? 0) > 0,
    );
    if (newlyBusted && !confession) {
      const commentator = nextState.seats.find(
        (s) => !s.isHuman && s.id !== newlyBusted.id && s.stack > 0 && s.mascotId,
      );
      if (commentator?.mascotId) {
        this.emitTableBanter(
          {
            trigger: 'poker_all_in_sweat',
            speakerId: commentator.id,
            speakerMascot: commentator.mascotId,
            targetPlayerId: newlyBusted.id,
            targetName: newlyBusted.name,
            overrideHeadline: buildPokerTiltCallbackQuip(
              commentator.mascotId,
              newlyBusted.name,
              'knockout_celebrate',
            ),
          },
          true,
          'celebrate_nod',
        );
      }
    }

    // Chip-Leader Bounty rivalry arc when any seat crosses 1.6x starting stack
    const chipLeader = [...nextState.seats].sort((a, b) => b.stack - a.stack)[0];
    if (
      !confession &&
      chipLeader &&
      chipLeader.stack >= nextState.config.startingStack * 1.6 &&
      nextState.handNumber >= 2
    ) {
      this.setActiveRivalryArc(
        {
          kind: 'poker_chip_leader_bounty',
          actorId: chipLeader.id,
          count: chipLeader.handsWon,
          label: `Chip Leader: ${shortPartnerName(chipLeader.name)} (${formatChipUsd(chipLeader.stack)})`,
        },
        2400,
      );
    }
  }

  private executeHumanPokerAction(
    action:
      | { type: 'FOLD'; actorId: string }
      | { type: 'CHECK'; actorId: string }
      | { type: 'CALL'; actorId: string }
      | { type: 'BET'; actorId: string; amount: number }
      | { type: 'RAISE'; actorId: string; raiseTo: number }
      | { type: 'ALL_IN'; actorId: string },
  ): StepExecutionResult | null {
    this.beginActionStep();
    if (!this.pokerState) {
      return this.rejectTap('Texas Hold’em is not active!', { target: 'poker' });
    }
    const inactive = this.rejectIfInactiveTurn({ target: 'poker' });
    if (inactive === null) return null;

    const prev = this.pokerState;
    if (prev.phase !== 'betting' || prev.activeSeatIndex !== 0) {
      return this.rejectTap('Wait for Hold’em action to reach your seat!', { target: 'poker' });
    }

    const next = applyPokerAction(prev, action);
    if (next.lastRejection) {
      return this.rejectTap(next.lastRejection.reason, { target: 'poker' });
    }

    const wasRoundOver = this.isRoundOrMatchOver();
    this.clearHint();
    this.clearRejection();
    if (this.pendingPokerStareDownRead) {
      this.pendingPokerStareDownRead.humanDecision =
        action.type === 'FOLD'
          ? 'fold'
          : action.type === 'CALL'
            ? 'call'
            : action.type === 'BET' || action.type === 'RAISE' || action.type === 'ALL_IN'
              ? 'raise'
              : null;
    }
    this.activePokerStareDown = null;
    this.pokerState = next;
    const { chipTransfers, streetDeal } = this.buildPokerStepDiffEvents(prev, next);

    const audioEvents: AudioEventId[] = [];
    if (action.type === 'FOLD') audioEvents.push('poker_muck_fold');
    else if (action.type === 'CHECK') audioEvents.push('poker_check_tap');
    else if (action.type === 'ALL_IN') audioEvents.push('chip_all_in_shove');
    else if (action.type === 'BET' || action.type === 'RAISE') audioEvents.push('chip_stack_push');
    else audioEvents.push('chip_bet_single');

    const newEv = next.history[next.history.length - 1];
    if (newEv) {
      this.recordHandBroadcastBeat({
        turn: next.history.length,
        actorId: 'human',
        actorName: this.playerName,
        kind: newEv.kind,
        pointsDelta: newEv.amountChips,
        summary: newEv.message,
      });
    }

    if (action.type === 'ALL_IN' || next.phase === 'all_in_runout') {
      this.emitCamaraderieBeat('poker_all_in', {
        winnerId: 'human',
        durationMs: 1550,
      });
      this.setActiveRivalryArc(
        {
          kind: 'poker_all_in_clash',
          actorId: 'human',
          count: 1,
          label: `ALL-IN CLASH • Pot ${formatChipUsd(next.potChips)}`,
        },
        2600,
      );
    } else if (
      (action.type === 'RAISE' && next.streetRaiseCount >= 2) ||
      ((action.type === 'BET' || action.type === 'RAISE') &&
        (newEv?.amountChips ?? 0) >= next.config.bigBlind * 4)
    ) {
      this.emitCamaraderieBeat('poker_big_raise', {
        actorId: 'human',
        durationMs: 1350,
      });
      const prevAgg = prev.lastFullRaiseSeatId
        ? prev.seats.find((s) => s.id === prev.lastFullRaiseSeatId && !s.isHuman)
        : undefined;
      if (prevAgg) {
        const pairKey = `human:${prevAgg.id}`;
        const cnt = (this.sessionPokerThreeBetPairs.get(pairKey) ?? 0) + 1;
        this.sessionPokerThreeBetPairs.set(pairKey, cnt);
        this.setActiveRivalryArc(
          {
            kind: 'poker_three_bet_war',
            actorId: 'human',
            targetId: prevAgg.id,
            count: cnt,
            label: `3-Bet Feud vs ${shortPartnerName(prevAgg.name)}`,
          },
          2500,
        );
      }
    }

    if (next.phase === 'all_in_runout') {
      this.pushDirectorBeat({
        kind: 'poker_all_in_runout',
        phase: 'pre_reveal',
        actorId: 'human',
        actorCompass: 'south',
        intensity: 'dramatic',
        label: 'ALL-IN RUNOUT!',
      });
      const liveRival = next.seats.find((s) => !s.isHuman && !s.folded && !s.eliminated && s.mascotId);
      if (liveRival?.mascotId) {
        this.emitTableBanter(
          {
            trigger: 'poker_all_in_sweat',
            speakerId: liveRival.id,
            speakerMascot: liveRival.mascotId,
            targetPlayerId: 'human',
            targetName: this.playerName,
          },
          true,
          'nervous_watch',
        );
      }
    } else if (next.street === 'river' && prev.street !== 'river') {
      this.pushDirectorBeat({
        kind: 'poker_river_sweat',
        phase: 'pre_reveal',
        actorId: 'human',
        actorCompass: 'south',
        intensity: 'normal',
        label: 'RIVER CARD',
      });
    }

    this.syncPokerPostHandEffects(prev, next, audioEvents);
    this.maybeEmitEndOfHandBanterAndBeat(wasRoundOver);

    return {
      audioEvents: this.drainBanterChimes(audioEvents),
      directorBeats: this.drainDirectorBeats(),
      ...(chipTransfers.length > 0 ? { chipTransferEvents: chipTransfers } : {}),
      ...(streetDeal ? { streetDealEvent: streetDeal } : {}),
      recommendedPostHumanSettleMs: this.getPostHumanLaydownSettleMs(),
      recommendedDwellMs: next.phase === 'all_in_runout' ? 1150 : 620,
    };
  }

  public pokerFold(forceAllowFreeFold = false): StepExecutionResult | null {
    if (this.pokerState && !forceAllowFreeFold) {
      const legal = getPokerLegalActions(this.pokerState, 0);
      if (
        this.pokerState.phase === 'betting' &&
        this.pokerState.activeSeatIndex === 0 &&
        legal.canCheck &&
        legal.toCallChips === 0
      ) {
        return this.rejectTap('Check is free — no need to fold!', { target: 'poker' });
      }
    }
    return this.executeHumanPokerAction({ type: 'FOLD', actorId: 'human' });
  }

  public pokerCheck(): StepExecutionResult | null {
    return this.executeHumanPokerAction({ type: 'CHECK', actorId: 'human' });
  }

  public pokerCall(): StepExecutionResult | null {
    return this.executeHumanPokerAction({ type: 'CALL', actorId: 'human' });
  }

  public pokerBetOrRaise(amountChips: number): StepExecutionResult | null {
    if (!this.pokerState) {
      return this.rejectTap('Texas Hold’em is not active!', { target: 'poker' });
    }
    const cleanAmount = Math.floor(Number.isFinite(amountChips) ? amountChips : 0);
    const legal = getPokerLegalActions(this.pokerState, 0);
    if (cleanAmount >= legal.maxRaiseToChips && legal.canAllIn) {
      return this.executeHumanPokerAction({ type: 'ALL_IN', actorId: 'human' });
    }
    if (this.pokerState.currentBet === 0) {
      return this.executeHumanPokerAction({ type: 'BET', actorId: 'human', amount: cleanAmount });
    }
    return this.executeHumanPokerAction({ type: 'RAISE', actorId: 'human', raiseTo: cleanAmount });
  }

  public pokerAllIn(): StepExecutionResult | null {
    return this.executeHumanPokerAction({ type: 'ALL_IN', actorId: 'human' });
  }

  public pokerSetHolePeek(progress01: number): StepExecutionResult | null {
    if (!this.pokerState) return null;
    const clamped = Math.max(0, Math.min(1, Number.isFinite(progress01) ? progress01 : 0));
    const prev = this.pokerHoleSqueeze;
    this.pokerHoleSqueeze = clamped;
    if (clamped >= 0.55) {
      this.pokerHeroPeekedThisHand = true;
    }
    const audioEvents: AudioEventId[] = prev < 0.15 && clamped >= 0.15 ? ['poker_hole_squeeze'] : [];
    return {
      audioEvents,
      isPassiveDuringCpuTurn: true,
    };
  }

  public pokerRebuy(amountChips?: number): StepExecutionResult | null {
    if (!this.pokerState) {
      return this.rejectTap('Texas Hold’em is not active!', { target: 'poker' });
    }
    const st = this.pokerState;
    if (st.phase !== 'hand_over' && st.phase !== 'match_over') {
      return this.rejectTap('Rebuys are available between hands!', { target: 'poker' });
    }
    const human = st.seats[0];
    if (!human) return null;
    const rawAmt =
      amountChips !== undefined && Number.isFinite(amountChips)
        ? Math.floor(amountChips)
        : st.config.startingStack;
    const amount = Math.max(st.config.bigBlind * 5, rawAmt);
    const next = structuredClone(st);
    next.seats[0].stack += amount;
    next.seats[0].eliminated = false;
    next.tableTotalChips += amount;
    const aliveCount = next.seats.filter((s) => s.stack > 0).length;
    if (next.phase === 'match_over' && aliveCount >= 2) {
      next.phase = 'hand_over';
    }
    next.headline = `Rebought ${formatChipUsd(amount)}`;
    next.detail = `Stack: ${formatChipUsd(next.seats[0].stack)} — deal next hand!`;
    this.pokerState = next;
    this.clearRejection();
    return {
      audioEvents: ['chip_stack_push'],
    };
  }

  private getEligiblePokerStareDownSeatIds(st: PokerState): string[] {
    if (
      st.phase !== 'betting' ||
      st.activeSeatIndex !== 0 ||
      this.pokerStareDownUsedThisHand ||
      this.sessionPokerStareDownCooldownHands > 0
    ) {
      return [];
    }
    const human = st.seats[0];
    if (!human || human.folded || human.eliminated) return [];
    const legal = getPokerLegalActions(st, 0);
    const bb = Math.max(1, st.config.bigBlind);
    const effStack = Math.max(bb, human.stack + human.totalCommitted);
    const bigPotOrLatePressure =
      legal.toCallChips >= bb * 3 ||
      st.potChips >= effStack * 0.3 ||
      ((st.street === 'turn' || st.street === 'river') && legal.toCallChips > 0);
    const ids: string[] = [];
    for (const s of st.seats.slice(1)) {
      if (s.folded || s.eliminated || !s.mascotId) continue;
      const madePressureBet =
        s.allIn ||
        (s.streetBet > 0 &&
          s.streetBet >= st.currentBet &&
          (bigPotOrLatePressure || s.streetBet >= bb * 3));
      if (madePressureBet) {
        ids.push(s.id);
      }
    }
    return ids;
  }

  /**
   * Home Run #1: 1-per-orbit Casino Royale Stare-Down read on a big-pot betting rival.
   * Strictly fair & zero cheat leaks: sharks (`vesper`, `chameleon`, `peacock`) can reverse-tell!
   */
  public pokerStareDown(seatId: string): StepExecutionResult | null {
    this.beginActionStep();
    if (!this.pokerState) {
      return this.rejectTap('Texas Hold’em is not active!', { target: 'poker' });
    }
    const st = this.pokerState;
    const eligible = this.getEligiblePokerStareDownSeatIds(st);
    if (!eligible.includes(seatId)) {
      return this.rejectTap(
        this.pokerStareDownUsedThisHand || this.sessionPokerStareDownCooldownHands > 0
          ? 'Stare-Down recharges next orbit!'
          : 'Save Stare-Down for a big bet or All-In!',
        { target: seatId },
      );
    }
    const target = st.seats.find((s) => s.id === seatId);
    if (!target || !target.mascotId) return null;

    // Privately classify rival's true hand strength to generate authentic personality-weighted physical tell (NEVER exposed!)
    let targetHadWeakHand = false;
    let targetHadStrongHand = false;
    if (st.communityCards.length >= 3 && target.holeCards.length === 2) {
      const ev = evaluatePokerHand([...target.holeCards, ...st.communityCards]);
      targetHadWeakHand = ev.categoryIndex === 0;
      targetHadStrongHand = ev.categoryIndex >= 2;
    } else if (target.holeCards.length === 2) {
      const [c0, c1] = target.holeCards;
      const hi = Math.max(c0.rank, c1.rank);
      const pair = c0.rank === c1.rank;
      targetHadWeakHand = !pair && hi <= 10;
      targetHadStrongHand = pair && hi >= 10 || (hi === 14 && Math.min(c0.rank, c1.rank) >= 12);
    }

    const roll =
      (((Math.imul(st.seedState ^ (st.handNumber * 97 + target.seatIndex * 13), 2654435761) >>> 0) %
        1000) /
        1000);
    const isShark =
      target.mascotId === 'vesper' ||
      target.mascotId === 'chameleon' ||
      target.mascotId === 'peacock';
    let tellType: PokerStareDownTellType;
    let audioTellKind: PokerStareDownAudioTellKind;

    if (isShark && roll < 0.42) {
      tellType = 'hollywood_reverse_tell';
      audioTellKind = targetHadWeakHand ? 'calm_monster' : 'neutral';
    } else if (target.mascotId === 'bramwell' && roll < 0.55) {
      tellType = 'calm_lock';
      audioTellKind = targetHadStrongHand ? 'calm_monster' : 'neutral';
    } else if (targetHadWeakHand) {
      tellType = roll < 0.35 ? 'double_blink' : roll < 0.7 ? 'nervous_avert' : 'card_fidget';
      audioTellKind = 'nervous_bluff';
    } else if (targetHadStrongHand) {
      tellType =
        target.mascotId === 'clover' || target.mascotId === 'barnaby' || roll < 0.5
          ? 'smug_slip'
          : 'calm_lock';
      audioTellKind = 'calm_monster';
    } else {
      tellType = roll < 0.5 ? 'calm_lock' : 'card_fidget';
      audioTellKind = 'neutral';
    }

    this.pokerStareDownSeq += 1;
    this.pokerStareDownUsedThisHand = true;
    const aliveCount = st.seats.filter((s) => !s.eliminated).length;
    this.sessionPokerStareDownCooldownHands = Math.max(2, aliveCount - 1);

    const captionHint = buildPokerStareDownObservation(target.mascotId, tellType);
    const result: PokerStareDownResult = {
      seq: this.pokerStareDownSeq,
      targetSeatId: target.id,
      targetName: target.name,
      targetMascotId: target.mascotId,
      targetCompass: target.compass,
      tellType,
      audioTellKind,
      captionHint,
      durationMs: 1850,
    };
    this.activePokerStareDown = result;
    this.pendingPokerStareDownRead = {
      seatId: target.id,
      mascotId: target.mascotId,
      speakerName: target.name,
      tellType,
      targetHadWeakHand,
      humanDecision: null,
    };

    this.pushDirectorBeat({
      kind: 'poker_stare_down',
      phase: 'pre_reveal',
      actorId: target.id,
      actorCompass: resolveSeatCompass(target.seatIndex, st.seats.length as 2 | 3 | 4 | 5 | 6),
      mascotId: target.mascotId,
      intensity: 'dramatic',
      label: captionHint,
    });
    this.triggerPartnerReaction(
      target.id,
      tellType === 'nervous_avert' || tellType === 'double_blink'
        ? 'nervous_watch'
        : tellType === 'smug_slip'
          ? 'confident_lean'
          : 'hesitating',
      1850,
    );
    this.clearRejection();

    return {
      audioEvents: ['loupe_chime'],
      directorBeats: this.drainDirectorBeats(),
      recommendedDwellMs: 1650,
    };
  }

  /**
   * Home Run #2A: Interactive "Sweat the River" squeeze during All-In Runout right before the 5th board card.
   */
  public pokerSetRiverSweat(progress01: number): StepExecutionResult | null {
    if (!this.pokerState) return null;
    const st = this.pokerState;
    const human = st.seats[0];
    if (
      st.phase !== 'all_in_runout' ||
      st.communityCards.length !== 4 ||
      !human ||
      human.folded ||
      human.eliminated
    ) {
      return null;
    }
    const clamped = Math.max(0, Math.min(1, Number.isFinite(progress01) ? progress01 : 0));
    const prev = this.pokerRiverSweatProgress;
    this.pokerRiverSweatProgress = clamped;
    if (clamped >= 0.92) {
      return this.pokerCommitRiverSweat();
    }
    const audioEvents: AudioEventId[] =
      prev < 0.15 && clamped >= 0.15 ? ['poker_hole_squeeze'] : [];
    return {
      audioEvents,
      isPassiveDuringCpuTurn: true,
    };
  }

  public pokerCommitRiverSweat(): StepExecutionResult | null {
    this.beginActionStep();
    if (!this.pokerState) {
      return this.rejectTap('Texas Hold’em is not active!', { target: 'poker' });
    }
    const prev = this.pokerState;
    if (prev.phase !== 'all_in_runout') {
      return this.rejectTap('No All-In River sweat is active!', { target: 'poker' });
    }
    const wasRoundOver = this.isRoundOrMatchOver();
    this.pokerRiverSweatProgress = 0;
    const next = applyPokerAction(prev, { type: 'ADVANCE_RUNOUT' });
    this.pokerState = next;
    const { chipTransfers, streetDeal } = this.buildPokerStepDiffEvents(prev, next);
    const audioEvents: AudioEventId[] = ['card_snap'];
    this.pushDirectorBeat({
      kind: 'poker_river_sweat',
      phase: 'post_reveal',
      actorId: 'dealer',
      actorCompass: 'north',
      intensity: 'dramatic',
      label: 'RIVER SHOWDOWN!',
    });
    this.syncPokerPostHandEffects(prev, next, audioEvents);
    this.maybeEmitEndOfHandBanterAndBeat(wasRoundOver);
    return {
      audioEvents: this.drainBanterChimes(audioEvents),
      directorBeats: this.drainDirectorBeats(),
      ...(chipTransfers.length > 0 ? { chipTransferEvents: chipTransfers } : {}),
      ...(streetDeal ? { streetDealEvent: streetDeal } : {}),
      recommendedDwellMs: 1350,
    };
  }

  /**
   * Home Run #2B: Authentic 1-tap Cardroom `🐇 Rabbit Hunt` — peeks un-dealt board cards non-destructively
   * after an early fold with ZERO mutation to `st.deck` or chip conservation!
   */
  public pokerRabbitHunt(): StepExecutionResult | null {
    this.beginActionStep();
    if (!this.pokerState) {
      return this.rejectTap('Texas Hold’em is not active!', { target: 'poker' });
    }
    const st = this.pokerState;
    const contenders = st.seats.filter((s) => !s.folded && !s.eliminated);
    if (
      (st.phase !== 'hand_over' && st.phase !== 'match_over') ||
      st.communityCards.length >= 5 ||
      contenders.length > 1
    ) {
      return this.rejectTap('Rabbit Hunt is available after an early pre-River fold!', {
        target: 'poker',
      });
    }
    if (this.pokerRabbitHuntResult) {
      return { audioEvents: [] };
    }

    // Mirror exact WSOP `dealNextCommunityStreet` burn-and-deal `pop()` order NON-DESTRUCTIVELY!
    let cursor = st.deck.length - 1;
    const peeked: Card[] = [];
    let burnedCount = 0;
    let boardLen = st.communityCards.length;
    if (boardLen === 0 && cursor >= 3) {
      cursor -= 1; // Flop burn
      burnedCount += 1;
      for (let i = 0; i < 3 && cursor >= 0; i += 1) {
        peeked.push({ ...st.deck[cursor] });
        cursor -= 1;
      }
      boardLen = 3;
    }
    if (boardLen === 3 && cursor >= 1) {
      cursor -= 1; // Turn burn
      burnedCount += 1;
      peeked.push({ ...st.deck[cursor] });
      cursor -= 1;
      boardLen = 4;
    }
    if (boardLen === 4 && cursor >= 1) {
      cursor -= 1; // River burn
      burnedCount += 1;
      peeked.push({ ...st.deck[cursor] });
      cursor -= 1;
    }

    const human = st.seats[0];
    const fullBoard = [...st.communityCards, ...peeked];
    let wouldHaveMadeLabel: string | undefined;
    let wouldHaveHit = false;
    if (human && human.holeCards.length === 2 && fullBoard.length >= 5) {
      const heroEval = evaluatePokerHand([...human.holeCards, ...fullBoard]);
      wouldHaveMadeLabel = MultiGameController.formatPokerDetailedHandLabel([
        ...human.holeCards,
        ...fullBoard,
      ]);
      const winner = contenders[0];
      if (winner && !winner.isHuman && winner.holeCards.length === 2) {
        const winEval = evaluatePokerHand([...winner.holeCards, ...fullBoard]);
        wouldHaveHit = heroEval.score > winEval.score;
      } else {
        wouldHaveHit = heroEval.categoryIndex >= 2;
      }
    }

    const cardListStr = peeked.map((c) => formatCardBadge(c)).join(' ');
    const headline = wouldHaveMadeLabel
      ? wouldHaveHit
        ? `Rabbit Hunt: ${cardListStr} — Would've hit ${wouldHaveMadeLabel}!`
        : `Rabbit Hunt: ${cardListStr} — Clean fold (${wouldHaveMadeLabel})`
      : `Rabbit Hunt: ${cardListStr}`;

    const speaker =
      contenders.find((s) => !s.isHuman && s.mascotId) ??
      st.seats.find((s) => !s.isHuman && !s.eliminated && s.mascotId);
    const rivalQuip = speaker?.mascotId
      ? buildPokerRabbitHuntQuip(speaker.mascotId, wouldHaveHit)
      : undefined;

    this.pokerRabbitHuntResult = {
      cards: peeked,
      burnedCount,
      ...(wouldHaveMadeLabel ? { wouldHaveMadeLabel } : {}),
      headline,
      ...(rivalQuip ? { rivalQuip } : {}),
      ...(speaker?.mascotId ? { speakerMascotId: speaker.mascotId } : {}),
    };

    this.pushDirectorBeat({
      kind: 'poker_rabbit_hunt',
      phase: 'post_reveal',
      actorId: 'dealer',
      actorCompass: 'north',
      intensity: 'normal',
      label: headline,
      cards: peeked.map((c) => ({ ...c })),
    });
    if (speaker?.mascotId && rivalQuip) {
      this.emitTableBanter(
        {
          trigger: 'poker_bluff_reveal',
          speakerId: speaker.id,
          speakerMascot: speaker.mascotId,
          targetPlayerId: 'human',
          targetName: this.playerName,
          overrideHeadline: rivalQuip,
        },
        true,
        wouldHaveHit ? 'surprised_jolt' : 'confident_lean',
      );
    }

    return {
      audioEvents: this.drainBanterChimes(['card_slide']),
      directorBeats: this.drainDirectorBeats(),
      recommendedDwellMs: 1450,
    };
  }

  /**
   * Studio Pitch D (`b80bf3d8`): Optional post-fold `🃏 Flash Bluff` reveal when Hero wins an uncontested pot!
   * Flips South's 2 hole cards face-up and puts folded rivals on REAL 5-hand AI Tilt!
   */
  public pokerFlashBluff(): StepExecutionResult | null {
    this.beginActionStep();
    if (!this.pokerState) {
      return this.rejectTap('Texas Hold’em is not active!', { target: 'poker' });
    }
    const st = this.pokerState;
    const xray = st.postHandXRay;
    const human = st.seats[0];
    if (
      (st.phase !== 'hand_over' && st.phase !== 'match_over') ||
      !human ||
      human.holeCards.length !== 2 ||
      !xray?.winnerSeatIds.includes('human') ||
      (xray?.showdownRankings.length ?? 0) > 0
    ) {
      return this.rejectTap('Flash Bluff is available right after winning an uncontested pot!', {
        target: 'poker',
      });
    }
    if (this.pokerFlashedBluffResult) {
      return { audioEvents: [] };
    }

    const cards: [Card, Card] = [{ ...human.holeCards[0] }, { ...human.holeCards[1] }];
    human.revealedAtShowdown = true;
    let wasTrueBluff = true;
    if (st.communityCards.length >= 3) {
      const ev = evaluatePokerHand([...cards, ...st.communityCards]);
      wasTrueBluff = ev.categoryIndex <= 1;
    } else {
      const hi = Math.max(cards[0].rank, cards[1].rank);
      wasTrueBluff = cards[0].rank !== cards[1].rank && hi < 13;
    }

    // Put rivals who folded to Hero's pressure on REAL 5-hand AI Tilt!
    const foldedRivals = st.seats.filter((s) => !s.isHuman && s.folded && !s.eliminated);
    const tiltedSeatIds: string[] = [];
    const tiltedSeatNames: string[] = [];
    if (wasTrueBluff) {
      for (const r of foldedRivals) {
        this.sessionPokerTiltedHandsBySeat.set(r.id, 5);
        tiltedSeatIds.push(r.id);
        tiltedSeatNames.push(shortPartnerName(r.name));
      }
    }

    // Last rival who folded reacts with stunned table roast
    const lastFolderEv = [...st.history]
      .reverse()
      .find((ev) => ev.kind === 'fold' && ev.actorId !== 'human');
    const reactor =
      (lastFolderEv ? st.seats.find((s) => s.id === lastFolderEv.actorId) : undefined) ??
      foldedRivals[0];
    this.banterSeedCounter = (this.banterSeedCounter + 37) >>> 0;
    const rivalQuip = reactor?.mascotId
      ? buildPokerFlashBluffQuip(reactor.mascotId, wasTrueBluff, this.banterSeedCounter)
      : undefined;

    const badgeStr = `${formatCardBadge(cards[0])} ${formatCardBadge(cards[1])}`;
    const headline = wasTrueBluff
      ? `FLASHED BLUFF (${badgeStr}) — Table Tilted!`
      : `SHOWED THE GOODS (${badgeStr})!`;

    this.pokerFlashedBluffResult = {
      cards,
      wasTrueBluff,
      headline,
      ...(rivalQuip ? { rivalQuip } : {}),
      ...(reactor?.mascotId ? { speakerMascotId: reactor.mascotId } : {}),
      tiltedSeatIds,
      tiltedSeatNames,
    };

    this.emitCamaraderieBeat('poker_bluff_caught', {
      winnerId: 'human',
      victimId: reactor?.id,
      durationMs: 1650,
    });
    this.pushDirectorBeat({
      kind: 'poker_bluff_caught',
      phase: 'post_reveal',
      actorId: 'human',
      actorCompass: 'south',
      intensity: 'dramatic',
      label: headline,
      cards,
    });
    if (reactor?.mascotId && rivalQuip) {
      this.emitTableBanter(
        {
          trigger: 'poker_bluff_reveal',
          speakerId: reactor.id,
          speakerMascot: reactor.mascotId,
          targetPlayerId: 'human',
          targetName: this.playerName,
          overrideHeadline: rivalQuip,
        },
        true,
        wasTrueBluff ? 'surprised_jolt' : 'caught_groan',
      );
    }

    return {
      audioEvents: this.drainBanterChimes(['card_snap']),
      directorBeats: this.drainDirectorBeats(),
      recommendedDwellMs: 1450,
    };
  }

  /**
   * Critic `b80bf3d8` Anti-Fold-Jail Escape: The millisecond Human folds in 6-Max Hold'em,
   * 1 tap fast-resolves all remaining CPU street action cleanly with 100% chip conservation!
   */
  public pokerSkipToNextHand(): StepExecutionResult | null {
    this.beginActionStep();
    if (!this.pokerState) {
      return this.rejectTap('Texas Hold’em is not active!', { target: 'poker' });
    }
    const startState = this.pokerState;
    const human = startState.seats[0];
    if (!human || !human.folded) {
      return this.rejectTap('Skip is available once you have folded the current hand!', {
        target: 'poker',
      });
    }
    if (startState.phase === 'hand_over' || startState.phase === 'match_over') {
      return { audioEvents: [] };
    }

    const wasRoundOver = this.isRoundOrMatchOver();
    let cur = startState;
    let guard = 0;
    while (cur.phase !== 'hand_over' && cur.phase !== 'match_over' && guard < 96) {
      if (cur.phase === 'all_in_runout') {
        cur = applyPokerAction(cur, { type: 'ADVANCE_RUNOUT' });
      } else if (cur.phase === 'betting' && cur.activeSeatIndex !== null) {
        const actor = cur.seats[cur.activeSeatIndex];
        if (!actor || actor.isHuman) break;
        const isTilted = (this.sessionPokerTiltedHandsBySeat.get(actor.id) ?? 0) > 0;
        cur = stepPokerCpuTurn(cur, undefined, { isTilted }).state;
      } else {
        break;
      }
      guard += 1;
    }

    this.pokerState = cur;
    const { chipTransfers, streetDeal } = this.buildPokerStepDiffEvents(startState, cur);
    const audioEvents: AudioEventId[] = ['card_slide'];
    this.syncPokerPostHandEffects(startState, cur, audioEvents);
    this.maybeEmitEndOfHandBanterAndBeat(wasRoundOver);

    return {
      audioEvents: this.drainBanterChimes(audioEvents),
      directorBeats: this.drainDirectorBeats(),
      ...(chipTransfers.length > 0 ? { chipTransferEvents: chipTransfers } : {}),
      ...(streetDeal ? { streetDealEvent: streetDeal } : {}),
      recommendedDwellMs: 720,
    };
  }

  private syncBlackjackPostActionEffects(
    prevState: BlackjackState,
    nextState: BlackjackState,
    audioEvents: AudioEventId[],
  ): void {
    // Check Natural 21 celebration
    const prevHadNatural = prevState.humanHands.some((h) => h.isNaturalBlackjack);
    const nextHasNatural = nextState.humanHands.some((h) => h.isNaturalBlackjack);
    if (nextHasNatural && !prevHadNatural) {
      this.handBlackjackNatural21 = true;
      audioEvents.push('blackjack_natural_21');
      this.pushDirectorBeat({
        kind: 'blackjack_natural_21',
        phase: 'post_reveal',
        actorId: 'human',
        actorCompass: 'south',
        intensity: 'dramatic',
        label: 'BLACKJACK 21!',
      });
      this.emitCamaraderieBeat('blackjack_natural_21', {
        winnerId: 'human',
        durationMs: 1550,
      });
      const buddy = nextState.tablemates[0];
      if (buddy) {
        this.emitTableBanter(
          {
            trigger: 'blackjack_natural_21',
            speakerId: buddy.seatId,
            speakerMascot: buddy.mascotId,
            targetPlayerId: 'human',
            targetName: this.playerName,
          },
          true,
          'celebrate_nod',
        );
      }
    }

    // Check Hand Settlement (Dealer Bust, Dealer 21 Groan, Double Win, Split Sweep, Hot Streak Arcs)
    if (nextState.phase === 'hand_over' && prevState.phase !== 'hand_over') {
      const dealerEval =
        nextState.dealerHoleRevealed && nextState.dealerCards.length > 0
          ? evaluateBlackjackHand(nextState.dealerCards, false)
          : null;
      const humanNet =
        nextState.humanHands.reduce((acc, h) => acc + (h.netPayoutChips ?? 0), 0) +
        nextState.humanInsuranceNetPayoutChips;

      if (dealerEval?.isBust) {
        const heroBustedAll =
          nextState.humanHands.length > 0 &&
          nextState.humanHands.every((h) => h.outcome === 'bust');
        audioEvents.push('blackjack_dealer_bust');
        this.sessionBlackjackDealerBustStreak += 1;
        if (!heroBustedAll && humanNet >= 0) {
          this.emitCamaraderieBeat('blackjack_dealer_bust', {
            winnerId: 'human',
            durationMs: 1600,
          });
        }
        if (this.sessionBlackjackDealerBustStreak >= 2 && !heroBustedAll) {
          this.setActiveRivalryArc(
            {
              kind: 'blackjack_dealer_bust_streak',
              actorId: 'dealer',
              count: this.sessionBlackjackDealerBustStreak,
              label: `Hot Shoe: ${this.sessionBlackjackDealerBustStreak} Dealer Busts!`,
            },
            2600,
          );
        }
        const buddy =
          nextState.tablemates.length > 0
            ? nextState.tablemates[nextState.handNumber % nextState.tablemates.length]
            : undefined;
        if (buddy) {
          this.banterSeedCounter = (this.banterSeedCounter + 17) >>> 0;
          if (heroBustedAll || humanNet < 0) {
            this.emitTableBanter(
              {
                trigger: 'blackjack_table_bust',
                speakerId: buddy.seatId,
                speakerMascot: buddy.mascotId,
                targetPlayerId: 'human',
                targetName: this.playerName,
                overrideHeadline: buildBlackjackRailCamaraderieQuip(
                  buddy.mascotId,
                  'hero_bust_commiserate',
                  this.banterSeedCounter,
                ),
              },
              true,
              'caught_groan',
            );
          } else {
            this.emitTableBanter(
              {
                trigger: 'blackjack_dealer_bust',
                speakerId: buddy.seatId,
                speakerMascot: buddy.mascotId,
                targetPlayerId: 'human',
                targetName: this.playerName,
                overrideHeadline: buildBlackjackRailCamaraderieQuip(
                  buddy.mascotId,
                  'dealer_bust_roast',
                  this.banterSeedCounter,
                ),
              },
              true,
              'celebrate_nod',
            );
          }
        }
      } else {
        this.sessionBlackjackDealerBustStreak = 0;
        if (dealerEval && dealerEval.total === 21 && humanNet < 0) {
          this.emitCamaraderieBeat('blackjack_dealer_21', {
            durationMs: 1500,
          });
          const buddy = nextState.tablemates[0];
          if (buddy) {
            this.banterSeedCounter = (this.banterSeedCounter + 23) >>> 0;
            this.emitTableBanter(
              {
                trigger: 'blackjack_table_bust',
                speakerId: buddy.seatId,
                speakerMascot: buddy.mascotId,
                targetPlayerId: 'human',
                targetName: this.playerName,
                overrideHeadline: buildBlackjackRailCamaraderieQuip(
                  buddy.mascotId,
                  'dealer_21_groan',
                  this.banterSeedCounter,
                ),
              },
              true,
              'caught_groan',
            );
          }
        } else if (humanNet < 0 && nextState.humanHands.every((h) => h.outcome === 'bust')) {
          const buddy = nextState.tablemates[0];
          if (buddy) {
            this.emitTableBanter(
              {
                trigger: 'blackjack_table_bust',
                speakerId: buddy.seatId,
                speakerMascot: buddy.mascotId,
                targetPlayerId: 'human',
                targetName: this.playerName,
              },
              false,
              'caught_groan',
            );
          }
        }
      }

      if (humanNet > 0) {
        audioEvents.push('chip_pot_sweep');
        this.sessionBlackjackWinStreak += 1;
        if (this.sessionBlackjackWinStreak >= 2 && this.sessionBlackjackDealerBustStreak < 2) {
          this.setActiveRivalryArc(
            {
              kind: 'blackjack_hot_streak',
              actorId: 'human',
              count: this.sessionBlackjackWinStreak,
              label: `${this.sessionBlackjackWinStreak} Straight Wins vs House!`,
            },
            2500,
          );
        }
      } else if (humanNet < 0) {
        this.sessionBlackjackWinStreak = 0;
      }

      if (
        nextState.humanHands.some(
          (h) => h.isNaturalBlackjack && h.outcome === 'blackjack' && (h.netPayoutChips ?? 0) > 0,
        )
      ) {
        this.handBlackjackNatural21 = true;
      } else if (nextState.humanHands.every((h) => h.outcome === 'push')) {
        // Dealer also revealed Natural 21 -> Push (no 3:2 payout against the House)
        this.handBlackjackNatural21 = false;
      }

      if (
        nextState.humanHands.some(
          (h) =>
            Boolean(h.doubleDownCardId) &&
            (h.outcome === 'win' || h.outcome === 'blackjack') &&
            (h.netPayoutChips ?? 0) > 0,
        )
      ) {
        this.handBlackjackDoubleWin = true;
      }

      if (
        nextState.humanHands.length >= 2 &&
        nextState.humanHands.every(
          (h) => (h.outcome === 'win' || h.outcome === 'blackjack') && (h.netPayoutChips ?? 0) > 0,
        )
      ) {
        this.handBlackjackSplitSweep = true;
      }
    }
  }

  public blackjackPlaceBet(amountChips: number): StepExecutionResult | null {
    this.beginActionStep();
    if (!this.blackjackState) {
      return this.rejectTap('Blackjack is not active!', { target: 'blackjack' });
    }
    if (this.blackjackState.phase !== 'betting') {
      return this.rejectTap('Adjust your bet before dealing the hand!', { target: 'blackjack' });
    }
    const maxAllowed = Math.min(
      this.blackjackState.config.maxBet,
      Math.floor(this.blackjackState.humanBankrollChips),
    );
    if (maxAllowed < this.blackjackState.config.minBet) {
      return this.rejectTap('Bankroll below table minimum — rebuy chips first!', {
        target: 'blackjack',
      });
    }
    const clamped = Math.max(
      this.blackjackState.config.minBet,
      Math.min(maxAllowed, Math.floor(Number.isFinite(amountChips) ? amountChips : this.blackjackState.config.defaultBet)),
    );
    try {
      this.blackjackState = applyBlackjackAction(this.blackjackState, {
        type: 'PLACE_BET',
        amountChips: clamped,
      });
      this.sessionBlackjackLastBetChips = clamped;
      // Clamp any queued 21+3 side bet so main + side never exceeds bankroll
      const spare = Math.max(0, Math.floor(this.blackjackState.humanBankrollChips) - clamped);
      if (this.pendingBlackjackSideBetChips > spare) {
        this.pendingBlackjackSideBetChips = spare;
      }
      this.clearRejection();
      return {
        audioEvents: ['chip_bet_single'],
      };
    } catch (err) {
      return this.rejectTap(err instanceof Error ? err.message : 'Illegal wager.', {
        target: 'blackjack',
      });
    }
  }

  /**
   * Optional Casino Blackjack `21+3` Side Bet (Flush 5:1 / Straight 10:1 / Trips 30:1 / Straight Flush 40:1 / Suited Trips 100:1).
   * Pass `0` to clear the side bet before dealing.
   */
  public blackjackPlaceSideBet(amountChips: number): StepExecutionResult | null {
    this.beginActionStep();
    if (!this.blackjackState) {
      return this.rejectTap('Blackjack is not active!', { target: 'blackjack' });
    }
    if (this.blackjackState.phase !== 'betting') {
      return this.rejectTap('Place your 21+3 side bet before dealing!', { target: 'blackjack' });
    }
    const clean = Math.max(0, Math.floor(Number.isFinite(amountChips) ? amountChips : 0));
    const maxSide = Math.max(
      0,
      Math.min(
        100,
        Math.floor(this.blackjackState.humanBankrollChips) - this.blackjackState.pendingBetChips,
      ),
    );
    if (clean > maxSide) {
      return this.rejectTap(
        maxSide > 0
          ? `Max 21+3 side bet with current bankroll is ${formatChipUsd(maxSide)}!`
          : 'Not enough spare chips for a 21+3 side bet!',
        { target: 'blackjack_side_bet' },
      );
    }
    this.pendingBlackjackSideBetChips = clean;
    this.sessionBlackjackLastSideBetChips = clean;
    this.clearRejection();
    return {
      audioEvents: clean > 0 ? ['chip_bet_single'] : ['ui_click'],
    };
  }

  /**
   * Critic `b80bf3d8` Instant `0.3s` 1-Tap `Rebet & Deal ▸` (or `2× Rebet`) from settlement or betting!
   * Auto-scales side bet safely so players never get locked out when bankroll dips.
   */
  public blackjackRebetAndDeal(multiplier: 1 | 2 = 1): StepExecutionResult | null {
    if (!this.blackjackState) {
      return this.rejectTap('Blackjack is not active!', { target: 'blackjack' });
    }
    if (this.pendingBlackjackDoubleReveal) {
      this.blackjackRevealDoubleCard();
    }
    if (this.blackjackState.phase === 'hand_over') {
      this.startNextHand();
    }
    if (!this.blackjackState || this.blackjackState.phase !== 'betting') {
      return this.rejectTap('Rebet is available between Blackjack hands!', { target: 'blackjack' });
    }
    const st = this.blackjackState;
    const bankroll = Math.floor(st.humanBankrollChips);
    if (bankroll < st.config.minBet) {
      return this.rejectTap('Bankroll below table minimum — rebuy chips first!', {
        target: 'blackjack',
      });
    }
    const desiredMain = Math.max(
      st.config.minBet,
      Math.min(st.config.maxBet, bankroll, Math.floor(this.sessionBlackjackLastBetChips * multiplier)),
    );
    const spareAfterMain = Math.max(0, bankroll - desiredMain);
    const desiredSide =
      this.sessionBlackjackLastSideBetChips > 0
        ? Math.min(100, spareAfterMain, this.sessionBlackjackLastSideBetChips)
        : 0;
    this.pendingBlackjackSideBetChips = desiredSide;
    return this.blackjackDeal(desiredMain);
  }

  public blackjackDeal(betChips?: number): StepExecutionResult | null {
    this.beginActionStep();
    if (!this.blackjackState) {
      return this.rejectTap('Blackjack is not active!', { target: 'blackjack' });
    }
    if (this.blackjackState.phase !== 'betting') {
      return this.rejectTap('Hand is already in progress!', { target: 'blackjack' });
    }
    let pre = this.blackjackState;
    if (Math.floor(pre.humanBankrollChips) < pre.config.minBet) {
      return this.rejectTap('Bankroll below table minimum — rebuy chips to deal!', {
        target: 'blackjack',
      });
    }
    // Keep AI tablemates funded automatically so seats never go dead
    for (const tm of pre.tablemates) {
      if (tm.bankrollChips < pre.config.minBet) {
        pre = applyBlackjackAction(pre, {
          type: 'REBUY',
          actorId: tm.seatId,
          amountChips: pre.config.startingBankroll,
        });
      }
    }
    const tablemateBets: Partial<Record<string, number>> = {};
    const betRng = createGameRng(pre.config.seed, pre.seedState, pre.handNumber + 77);
    for (const tm of pre.tablemates) {
      const amt = chooseBlackjackTablemateBet(
        tm.mascotId,
        tm.bankrollChips,
        pre.config.minBet,
        pre.config.maxBet,
        pre.config.defaultBet,
        betRng,
      );
      if (amt >= pre.config.minBet) {
        tablemateBets[tm.seatId] = amt;
      }
    }

    const wasRoundOver = this.isRoundOrMatchOver();
    try {
      const next = applyBlackjackAction(pre, {
        type: 'DEAL_HAND',
        ...(betChips !== undefined ? { betChips: Math.floor(betChips) } : {}),
        tablemateBets,
      });
      this.sessionBlackjackLastBetChips =
        next.humanHands[0]?.betChips ?? betChips ?? pre.pendingBetChips;

      // Evaluate optional 21+3 side bet cleanly on the opening deal with exact zero-sum houseNetChips conservation!
      const sideBetWager = Math.min(
        this.pendingBlackjackSideBetChips,
        Math.max(0, Math.floor(next.humanBankrollChips)),
      );
      this.activeBlackjackSideBetResult = null;
      let sideBetWinMultiplier = 0;
      const sideBetTransfers: ChipTransferEvent[] = [];
      const sideBetAudio: AudioEventId[] = [];
      if (
        sideBetWager > 0 &&
        next.humanHands[0] &&
        next.humanHands[0].cards.length >= 2 &&
        next.dealerCards.length >= 1
      ) {
        const sbRes = MultiGameController.evaluateBlackjack21Plus3(
          next.humanHands[0].cards,
          next.dealerCards[0],
          sideBetWager,
        );
        this.activeBlackjackSideBetResult = sbRes;
        this.sessionBlackjackLastSideBetChips = sideBetWager;
        next.humanBankrollChips =
          Math.round((next.humanBankrollChips + sbRes.netPayoutChips) * 100) / 100;
        next.houseNetChips =
          Math.round((next.houseNetChips - sbRes.netPayoutChips) * 100) / 100;
        this.chipTransferSeq += 1;
        sideBetTransfers.push({
          id: `ct-${this.chipTransferSeq}`,
          fromSeat: 'south',
          toSeatOrPot: 'house',
          amountChips: sideBetWager,
          kind: 'bj_wager',
        });
        if (sbRes.netPayoutChips > 0) {
          this.chipTransferSeq += 1;
          sideBetTransfers.push({
            id: `ct-${this.chipTransferSeq}`,
            fromSeat: 'house',
            toSeatOrPot: 'south',
            amountChips: sbRes.netPayoutChips,
            kind: 'bj_payout',
          });
          sideBetAudio.push('chip_pot_sweep');
          sideBetWinMultiplier = sbRes.multiplier;
          next.headline = `21+3 ${sbRes.label}`;
          next.detail = `21+3 paid +${formatChipUsd(sbRes.netPayoutChips)} on the opening deal!`;
        }
      } else {
        this.sessionBlackjackLastSideBetChips = 0;
      }
      this.pendingBlackjackSideBetChips = 0;

      this.clearHint();
      this.clearRejection();
      this.blackjackState = next;
      const { chipTransfers, shoeDealCount } = this.buildBlackjackStepDiffEvents(pre, next);
      const mergedTransfers = [...sideBetTransfers, ...chipTransfers];
      this.lastChipTransferEvents = mergedTransfers;
      const audioEvents: AudioEventId[] = ['chip_bet_single', 'blackjack_shoe_slide', ...sideBetAudio];
      if (next.shoeNumber > pre.shoeNumber) {
        audioEvents.push('card_riffle');
        const buddy = next.tablemates[0];
        if (buddy) {
          this.emitTableBanter(
            {
              trigger: 'opening_deal',
              speakerId: buddy.seatId,
              speakerMascot: buddy.mascotId,
              targetPlayerId: 'human',
              targetName: this.playerName,
              overrideHeadline: 'Fresh shoe—count starts at zero.',
            },
            false,
            'speaking',
          );
        }
      }
      if (sideBetWinMultiplier > 0 && next.tablemates.length > 0) {
        const buddy = next.tablemates[(next.handNumber + 1) % next.tablemates.length];
        this.banterSeedCounter = (this.banterSeedCounter + 31) >>> 0;
        this.emitTableBanter(
          {
            trigger: 'blackjack_natural_21',
            speakerId: buddy.seatId,
            speakerMascot: buddy.mascotId,
            targetPlayerId: 'human',
            targetName: this.playerName,
            overrideHeadline: buildBlackjackRailCamaraderieQuip(
              buddy.mascotId,
              'side_bet_hit',
              this.banterSeedCounter,
            ),
          },
          true,
          'celebrate_nod',
        );
      } else if (next.phase === 'dealer_peek' || next.phase === 'insurance_offer') {
        this.pushDirectorBeat({
          kind: 'blackjack_dealer_peek_suspense',
          phase: 'pre_reveal',
          actorId: 'dealer',
          actorCompass: 'north',
          intensity: 'dramatic',
          label: next.phase === 'insurance_offer' ? 'INSURANCE OPEN' : 'DEALER PEEKING',
        });
      } else if (
        next.phase === 'player_turn' &&
        next.dealerCards[0] &&
        next.dealerCards[0].rank >= 4 &&
        next.dealerCards[0].rank <= 6 &&
        next.tablemates.length > 0 &&
        !next.humanHands.some((h) => h.isNaturalBlackjack)
      ) {
        // Cooperative casino rail cheer when Dealer shows a prime 4/5/6 bust card!
        const buddy = next.tablemates[next.handNumber % next.tablemates.length];
        this.banterSeedCounter = (this.banterSeedCounter + 19) >>> 0;
        this.emitTableBanter(
          {
            trigger: 'opening_deal',
            speakerId: buddy.seatId,
            speakerMascot: buddy.mascotId,
            targetPlayerId: 'human',
            targetName: this.playerName,
            overrideHeadline: buildBlackjackRailCamaraderieQuip(
              buddy.mascotId,
              'weak_dealer_upcard',
              this.banterSeedCounter,
            ),
          },
          true,
          'speaking',
        );
      }
      this.syncBlackjackPostActionEffects(pre, next, audioEvents);
      this.maybeEmitEndOfHandBanterAndBeat(wasRoundOver);
      return {
        audioEvents: this.drainBanterChimes(audioEvents),
        directorBeats: this.drainDirectorBeats(),
        ...(mergedTransfers.length > 0 ? { chipTransferEvents: mergedTransfers } : {}),
        ...(shoeDealCount > 0 ? { blackjackShoeDealCount: shoeDealCount } : {}),
        ...(sideBetWinMultiplier > 0 ? { blackjackSideBetWinMultiplier: sideBetWinMultiplier } : {}),
        recommendedDwellMs: next.phase === 'dealer_peek' ? 920 : 620,
      };
    } catch (err) {
      return this.rejectTap(err instanceof Error ? err.message : 'Unable to deal Blackjack hand.', {
        target: 'blackjack',
      });
    }
  }

  private executeHumanBlackjackTurnAction(
    kind: 'HIT' | 'STAND' | 'DOUBLE' | 'SPLIT' | 'SURRENDER',
    options?: { interactivePeel?: boolean },
  ): StepExecutionResult | null {
    this.beginActionStep();
    if (!this.blackjackState) {
      return this.rejectTap('Blackjack is not active!', { target: 'blackjack' });
    }
    if (this.pendingBlackjackDoubleReveal) {
      this.blackjackRevealDoubleCard();
    }
    const inactive = this.rejectIfInactiveTurn({ target: 'blackjack' });
    if (inactive === null) return null;

    const prev = this.blackjackState;
    if (prev.phase !== 'player_turn' || prev.activeActorId !== 'human') {
      return this.rejectTap('Wait for your Blackjack turn!', { target: 'blackjack' });
    }

    const wasRoundOver = this.isRoundOrMatchOver();
    try {
      const next = applyBlackjackAction(prev, { type: kind, actorId: 'human' });
      this.clearHint();
      this.clearRejection();

      // Home Run #2C: Interactive "Squeeze the Double-Down" — hold sideways 90-deg 3rd card face-down
      // without spoiling dealer outcome until peeled (`blackjackSetDoubleSqueeze` / `blackjackRevealDoubleCard`)!
      const useInteractiveDoublePeel =
        kind === 'DOUBLE' &&
        (options?.interactivePeel === true || Boolean(this.config.interactiveTableMode));
      const doubledHand = next.humanHands[prev.activeSplitIndex];
      const doubleCard =
        doubledHand?.doubleDownCardId
          ? doubledHand.cards.find((c) => c.id === doubledHand.doubleDownCardId)
          : undefined;
      if (useInteractiveDoublePeel && doubledHand && doubleCard) {
        const { chipTransfers, shoeDealCount } = this.buildBlackjackStepDiffEvents(prev, next);
        const wagerOnlyTransfers = chipTransfers.filter((t) => t.kind === 'bj_wager');
        const deferredTransfers = chipTransfers.filter((t) => t.kind !== 'bj_wager');
        this.lastChipTransferEvents = wagerOnlyTransfers;
        this.lastBlackjackShoeDealCount = 1;
        this.pendingBlackjackDoubleReveal = {
          preState: prev,
          postState: next,
          handIndex: prev.activeSplitIndex,
          cardId: doubleCard.id,
          doubleCard: { ...doubleCard },
          squeezeProgress: 0,
          deferredChipTransfers: deferredTransfers,
          deferredShoeDealCount: Math.max(0, shoeDealCount - 1),
        };
        this.pushDirectorBeat({
          kind: 'blackjack_double_down_flip',
          phase: 'pre_reveal',
          actorId: 'human',
          actorCompass: 'south',
          intensity: 'dramatic',
          label: 'TAP TO PEEL DOUBLE!',
        });
        this.emitCamaraderieBeat('blackjack_bold_double', {
          winnerId: 'human',
          durationMs: 1450,
        });
        return {
          audioEvents: ['chip_stack_push', 'blackjack_shoe_slide'],
          directorBeats: this.drainDirectorBeats(),
          ...(wagerOnlyTransfers.length > 0 ? { chipTransferEvents: wagerOnlyTransfers } : {}),
          blackjackShoeDealCount: 1,
          recommendedDwellMs: 920,
        };
      }

      this.blackjackState = next;
      const { chipTransfers, shoeDealCount } = this.buildBlackjackStepDiffEvents(prev, next);

      const audioEvents: AudioEventId[] = [];
      if (kind === 'HIT') audioEvents.push('blackjack_shoe_slide');
      else if (kind === 'STAND') audioEvents.push('poker_check_tap');
      else if (kind === 'DOUBLE') {
        audioEvents.push('chip_stack_push', 'blackjack_shoe_slide');
        this.pushDirectorBeat({
          kind: 'blackjack_double_down_flip',
          phase: 'pre_reveal',
          actorId: 'human',
          actorCompass: 'south',
          intensity: 'dramatic',
          label: 'DOUBLE DOWN!',
        });
        this.emitCamaraderieBeat('blackjack_bold_double', {
          winnerId: 'human',
          durationMs: 1450,
        });
        const buddy = next.tablemates[0];
        if (buddy) {
          this.emitTableBanter(
            {
              trigger: 'blackjack_bold_double',
              speakerId: buddy.seatId,
              speakerMascot: buddy.mascotId,
              targetPlayerId: 'human',
              targetName: this.playerName,
            },
            true,
            'surprised_jolt',
          );
        }
      } else if (kind === 'SPLIT') {
        audioEvents.push('chip_stack_push', 'blackjack_shoe_slide');
        this.pushDirectorBeat({
          kind: 'blackjack_split_spotlight',
          phase: 'pre_reveal',
          actorId: 'human',
          actorCompass: 'south',
          intensity: 'normal',
          label: `SPLIT (${next.humanHands.length} HANDS)`,
        });
        this.emitCamaraderieBeat('blackjack_split_action', {
          winnerId: 'human',
          durationMs: 1400,
        });
        if (next.humanHands.length >= 2) {
          this.setActiveRivalryArc(
            {
              kind: 'blackjack_split_surge',
              actorId: 'human',
              count: next.humanHands.length,
              label: `Split Surge (${next.humanHands.length} Live Hands!)`,
            },
            2200,
          );
        }
        const buddy = next.tablemates[0];
        if (buddy) {
          this.emitTableBanter(
            {
              trigger: 'blackjack_split_action',
              speakerId: buddy.seatId,
              speakerMascot: buddy.mascotId,
              targetPlayerId: 'human',
              targetName: this.playerName,
            },
            false,
            'confident_lean',
          );
        }
      } else if (kind === 'SURRENDER') {
        audioEvents.push('poker_muck_fold');
      }

      const lastEv = next.history[next.history.length - 1];
      if (lastEv) {
        this.recordHandBroadcastBeat({
          turn: next.history.length,
          actorId: 'human',
          actorName: this.playerName,
          kind: lastEv.kind,
          pointsDelta: lastEv.amountChips,
          summary: lastEv.message,
        });
      }

      this.syncBlackjackPostActionEffects(prev, next, audioEvents);
      this.maybeEmitEndOfHandBanterAndBeat(wasRoundOver);

      return {
        audioEvents: this.drainBanterChimes(audioEvents),
        directorBeats: this.drainDirectorBeats(),
        ...(chipTransfers.length > 0 ? { chipTransferEvents: chipTransfers } : {}),
        ...(shoeDealCount > 0 ? { blackjackShoeDealCount: shoeDealCount } : {}),
        recommendedPostHumanSettleMs: this.getPostHumanLaydownSettleMs(),
        recommendedDwellMs: kind === 'DOUBLE' || kind === 'SPLIT' ? 900 : 580,
      };
    } catch (err) {
      return this.rejectTap(err instanceof Error ? err.message : `Illegal Blackjack action: ${kind}`, {
        target: 'blackjack',
      });
    }
  }

  public blackjackHit(): StepExecutionResult | null {
    return this.executeHumanBlackjackTurnAction('HIT');
  }

  public blackjackStand(): StepExecutionResult | null {
    return this.executeHumanBlackjackTurnAction('STAND');
  }

  public blackjackDouble(options?: { interactivePeel?: boolean }): StepExecutionResult | null {
    return this.executeHumanBlackjackTurnAction('DOUBLE', options);
  }

  /**
   * Home Run #2C: Scrub squeeze progress (`0..1`) on the sideways 90-deg face-down Double-Down card.
   * Auto-reveals & commits dealer settlement cleanly once squeezed past `0.82`!
   */
  public blackjackSetDoubleSqueeze(progress01: number): StepExecutionResult | null {
    if (!this.pendingBlackjackDoubleReveal) return null;
    const clamped = Math.max(0, Math.min(1, Number.isFinite(progress01) ? progress01 : 0));
    const prev = this.pendingBlackjackDoubleReveal.squeezeProgress;
    this.pendingBlackjackDoubleReveal.squeezeProgress = clamped;
    if (clamped >= 0.82) {
      return this.blackjackRevealDoubleCard();
    }
    const audioEvents: AudioEventId[] =
      prev < 0.15 && clamped >= 0.15 ? ['poker_hole_squeeze'] : [];
    return {
      audioEvents,
      isPassiveDuringCpuTurn: true,
    };
  }

  /**
   * Commits the face-down Double-Down card reveal, exposing the 3rd card & settling Dealer/Tablemates cleanly!
   */
  public blackjackRevealDoubleCard(): StepExecutionResult | null {
    this.beginActionStep();
    const pending = this.pendingBlackjackDoubleReveal;
    if (!pending) return null;
    this.pendingBlackjackDoubleReveal = null;
    const wasRoundOver = this.isRoundOrMatchOver();
    const prev = pending.preState;
    const next = pending.postState;
    this.blackjackState = next;
    this.lastChipTransferEvents = pending.deferredChipTransfers;
    this.lastBlackjackShoeDealCount = pending.deferredShoeDealCount;

    const audioEvents: AudioEventId[] = ['card_snap'];
    this.pushDirectorBeat({
      kind: 'blackjack_double_down_flip',
      phase: 'post_reveal',
      actorId: 'human',
      actorCompass: 'south',
      intensity: 'dramatic',
      label: `DOUBLE REVEALED: ${formatCardBadge(pending.doubleCard)}`,
      cards: [{ ...pending.doubleCard }],
    });
    const buddy = next.tablemates[0];
    if (buddy) {
      this.emitTableBanter(
        {
          trigger: 'blackjack_bold_double',
          speakerId: buddy.seatId,
          speakerMascot: buddy.mascotId,
          targetPlayerId: 'human',
          targetName: this.playerName,
        },
        true,
        'surprised_jolt',
      );
    }
    this.syncBlackjackPostActionEffects(prev, next, audioEvents);
    this.maybeEmitEndOfHandBanterAndBeat(wasRoundOver);
    return {
      audioEvents: this.drainBanterChimes(audioEvents),
      directorBeats: this.drainDirectorBeats(),
      ...(pending.deferredChipTransfers.length > 0
        ? { chipTransferEvents: pending.deferredChipTransfers }
        : {}),
      ...(pending.deferredShoeDealCount > 0
        ? { blackjackShoeDealCount: pending.deferredShoeDealCount }
        : {}),
      recommendedDwellMs: 920,
    };
  }

  public blackjackSplit(): StepExecutionResult | null {
    return this.executeHumanBlackjackTurnAction('SPLIT');
  }

  public blackjackSurrender(): StepExecutionResult | null {
    return this.executeHumanBlackjackTurnAction('SURRENDER');
  }

  public blackjackInsurance(take: boolean, evenMoney = false): StepExecutionResult | null {
    this.beginActionStep();
    if (!this.blackjackState) {
      return this.rejectTap('Blackjack is not active!', { target: 'blackjack' });
    }
    const prev = this.blackjackState;
    if (prev.phase !== 'insurance_offer') {
      return this.rejectTap('Insurance is not currently open!', { target: 'blackjack' });
    }
    const legal = getBlackjackLegalActions(prev, 'human');
    const wasRoundOver = this.isRoundOrMatchOver();
    try {
      const actionType =
        take && evenMoney && legal.canTakeEvenMoney
          ? 'TAKE_EVEN_MONEY'
          : take && legal.canTakeInsurance
            ? 'TAKE_INSURANCE'
            : 'DECLINE_INSURANCE';
      let next = applyBlackjackAction(prev, { type: actionType, actorId: 'human' });
      if (next.phase === 'insurance_offer') {
        next = resolveTablemateInsuranceOffers(next).state;
      }
      this.clearHint();
      this.clearRejection();
      this.blackjackState = next;
      const { chipTransfers, shoeDealCount } = this.buildBlackjackStepDiffEvents(prev, next);

      const audioEvents: AudioEventId[] =
        actionType === 'TAKE_INSURANCE' || actionType === 'TAKE_EVEN_MONEY'
          ? ['chip_bet_single']
          : ['poker_check_tap'];
      if (next.phase === 'dealer_peek') {
        this.pushDirectorBeat({
          kind: 'blackjack_dealer_peek_suspense',
          phase: 'pre_reveal',
          actorId: 'dealer',
          actorCompass: 'north',
          intensity: 'dramatic',
          label: 'DEALER PEEKING',
        });
      }
      this.syncBlackjackPostActionEffects(prev, next, audioEvents);
      this.maybeEmitEndOfHandBanterAndBeat(wasRoundOver);

      return {
        audioEvents: this.drainBanterChimes(audioEvents),
        directorBeats: this.drainDirectorBeats(),
        ...(chipTransfers.length > 0 ? { chipTransferEvents: chipTransfers } : {}),
        ...(shoeDealCount > 0 ? { blackjackShoeDealCount: shoeDealCount } : {}),
        recommendedDwellMs: next.phase === 'dealer_peek' ? 920 : 620,
      };
    } catch (err) {
      return this.rejectTap(err instanceof Error ? err.message : 'Insurance action failed.', {
        target: 'blackjack',
      });
    }
  }

  public blackjackRebuy(amountChips?: number): StepExecutionResult | null {
    if (!this.blackjackState) {
      return this.rejectTap('Blackjack is not active!', { target: 'blackjack' });
    }
    const st = this.blackjackState;
    if (st.phase !== 'betting' && st.phase !== 'hand_over') {
      return this.rejectTap('Rebuy is available between Blackjack hands!', { target: 'blackjack' });
    }
    const rawAmt =
      amountChips !== undefined && Number.isFinite(amountChips)
        ? Math.floor(amountChips)
        : st.config.startingBankroll;
    const amount = Math.max(st.config.minBet * 5, rawAmt);
    try {
      this.blackjackState = applyBlackjackAction(st, {
        type: 'REBUY',
        actorId: 'human',
        amountChips: amount,
      });
      this.clearRejection();
      return {
        audioEvents: ['chip_stack_push'],
      };
    } catch (err) {
      return this.rejectTap(err instanceof Error ? err.message : 'Unable to rebuy chips.', {
        target: 'blackjack',
      });
    }
  }

  private executeGoFishAsk(targetId: string, rank: Rank): StepExecutionResult | null {
    this.beginActionStep();
    const preSt = this.goFishSession!.getState();
    if (preSt.phase !== 'awaiting_ask' || !this.goFishSession!.isHumanTurn()) {
      return this.rejectTap('Wait for your Ask turn!', { target: targetId });
    }
    const heldOfRank = preSt.players[0].hand.filter((c) => c.rank === rank).length;
    if (heldOfRank >= 4) {
      return this.handleGoFishSlamMeld(rank);
    }
    if (this.goFishSession!.getCapableRanksForHuman().includes(rank)) {
      return this.handleTableStackClick(`cap:${rank}`);
    }
    if (preSt.melds.some((m) => m.rank === rank)) {
      return this.rejectTap('That set is already on the table — tap Cap 4th instead!', {
        target: targetId,
      });
    }
    const wasRoundOver = this.isRoundOrMatchOver();
    this.clearHint();
    this.clearRejection();
    this.explicitSelectedCardId = undefined;
    this.goFishSelectedCardId = undefined;
    const callHook =
      preSt.config.rulePreset === 'club' ? this.goFishHookArmed : false;
    this.goFishHookArmed = false;
    const prevMeldsCount = preSt.melds.length;
    const preBroadcastSnap = this.captureBroadcastUndoSnapshot();
    const step = this.goFishSession!.ask(targetId, rank, callHook);
    // Avoid leaving a 0%-odds repeat ask armed against the exact rival just stripped of `rank`
    const postAskState = this.goFishSession!.getState();
    const askLocksUndo =
      callHook ||
      this.isStrictAntiXRayMode() ||
      postAskState.phase === 'hand_over' ||
      postAskState.phase === 'match_over';
    if (askLocksUndo) {
      this.goFishBroadcastUndoStack = [];
    } else {
      this.goFishBroadcastUndoStack.push(preBroadcastSnap);
    }
    this.lastGoFishAskHadHook = postAskState.phase === 'awaiting_pond_tap' ? callHook : false;
    const newMelds = postAskState.melds.slice(prevMeldsCount);
    if (newMelds.length > 0) {
      const lm = newMelds[newMelds.length - 1];
      this.setSpotlightReveal(
        {
          actorId: 'human',
          actorName: this.playerName,
          actorCompass: 'south',
          kickerLabel: `${this.playerName.toUpperCase()} • ${lm.kind === 'book' ? 'BOOK' : 'TRIO'} OF ${getRankPluralLabel(lm.rank).toUpperCase()}`,
          cards: lm.cards,
          tone: 'book',
        },
        2000,
      );
    }
    const humanAfter = postAskState.players.find((p) => p.isHuman);
    if (postAskState.config.interactiveHuman) {
      this.goFishSelectedRank = undefined;
    } else if (humanAfter) {
      const remainingRanks = getDistinctRanksInHand(humanAfter.hand);
      const otherRank = remainingRanks.find((r) => r !== rank);
      if (otherRank !== undefined) {
        this.goFishSelectedRank = otherRank;
      } else {
        const altRival = postAskState.players.find(
          (p) => !p.isHuman && p.id !== targetId && p.hand.length > 0,
        );
        if (altRival) {
          this.goFishSelectedTargetId = altRival.id;
        }
      }
    }
    this.syncGoFishSelections();

    const events: AudioEventId[] = [];
    for (const ev of step.newEvents) {
      if (ev.kind === 'trio_meld' || ev.kind === 'book_meld') events.push('book_thump', 'trio_chime');
      else if (ev.kind === 'fished_wish') events.push('trio_chime');
      else if (ev.kind === 'hook_win') events.push('hook_win');
      else if (ev.kind === 'hook_loss') events.push('hook_miss');
      else if (ev.kind === 'clean_out') events.push('cap_fanfare');
      else if (ev.kind === 'fish_draw' && resolveWorldId(this.config.worldId) === 'aquarium_slate') events.push('pond_splash');
    }

    const hitEv = step.newEvents.find((e) => e.kind === 'ask_hit');
    const fishEv = step.newEvents.find((e) => e.kind === 'fish_draw');
    const wishEv = step.newEvents.find((e) => e.kind === 'fished_wish');
    const hookWinEv = step.newEvents.find((e) => e.kind === 'hook_win');
    const hookLossEv = step.newEvents.find((e) => e.kind === 'hook_loss');
    const targetIdx = Math.max(0, postAskState.players.findIndex((p) => p.id === targetId));
    const targetCompass = resolveSeatCompass(targetIdx, postAskState.players.length as 2 | 3);
    const targetRival = postAskState.players[targetIdx];
    if (callHook) {
      this.pushDirectorBeat({
        kind: 'gofish_hook_armed',
        phase: 'pre_reveal',
        actorId: 'human',
        actorCompass: 'south',
        targetId,
        targetCompass,
        mascotId: targetRival?.mascotId,
        intensity: 'dramatic',
        label: `Hook ×2 on ${getRankPluralLabel(rank)}`,
      });
    }
    const isGoFishEndedAfterAsk =
      postAskState.phase === 'hand_over' || postAskState.phase === 'match_over';
    if (hitEv) {
      if (isGoFishEndedAfterAsk) {
        this.activeGoFishHandoverBeat = null;
        this.activeFeltGhostSlip = null;
      } else {
        this.activeGoFishHandoverBeat = {
          askerId: 'human',
          askerName: this.playerName,
          targetId,
          targetName: targetRival?.name ?? 'Rival',
          rank,
          cards: (hitEv.cardsMoved ?? []).map((c) => ({ ...c })),
          staggerMs: 130,
          wasHookArmed: callHook,
          caughtOnTheLine: false,
        };
        this.emitFeltGhostSlip({
          kind: 'gofish_handover',
          actorId: 'human',
          actorName: this.playerName,
          fromSeat: targetCompass,
          toSeat: 'south',
          visibleCards: hitEv.cardsMoved ?? [],
          faceDownCount: 0,
        });
      }
      const stealCnt = this.banterEngine.recordSteal('human', targetId);
      this.recordSessionGoFishSteal('human', targetId, targetRival?.name ?? 'Rival');
      this.triggerPartnerReaction(targetId, 'caught_groan', 2150);
      if (targetRival?.mascotId && (!this.isRoundOrMatchOver() || Boolean(hookWinEv))) {
        this.emitTableBanter(
          {
            trigger: hookWinEv
              ? 'go_fish_hook_hit'
              : newMelds.length > 0
                ? 'gofish_human_meld'
                : 'gofish_robbed_by_human',
            speakerId: targetRival.id,
            speakerMascot: targetRival.mascotId,
            targetPlayerId: 'human',
            targetName: this.playerName,
            rank: hookWinEv ? rank : newMelds[newMelds.length - 1]?.rank ?? rank,
            grudgeCount: stealCnt,
            hookCallerIsHuman: Boolean(hookWinEv) || undefined,
          },
          true,
          'caught_groan',
        );
      }
      if (newMelds.length > 0) {
        this.pushDirectorBeat({
          kind: 'big_score_or_book',
          actorId: 'human',
          actorCompass: 'south',
          cards: newMelds[newMelds.length - 1].cards.map((c) => ({ ...c })),
          intensity: 'dramatic',
        });
        this.emitGoFishBookMicroVictory(newMelds, targetId);
      } else {
        this.emitCamaraderieBeat('go_fish_catch', {
          winnerId: 'human',
          victimId: targetId,
          durationMs: 1250,
        });
      }
    } else {
      // Unmistakable side-to-side "Nope — Go Fish!" head shake (or surprised jolt if human fishes wish, or celebrate_nod if rival blocked a Hook ×2!)
      this.triggerPartnerReaction(
        targetId,
        wishEv ? 'surprised_jolt' : hookLossEv ? 'celebrate_nod' : 'head_shake_deny',
        1950,
      );
      if (wishEv) {
        const wishCard = fishEv?.cardsMoved?.[0] ?? wishEv.cardsMoved?.[0];
        if (isGoFishEndedAfterAsk) {
          this.activeGoFishHandoverBeat = null;
          this.activeFeltGhostSlip = null;
        } else {
          this.activeGoFishHandoverBeat = {
            askerId: 'human',
            askerName: this.playerName,
            targetId: 'pond',
            targetName: 'Pond',
            rank,
            cards: wishCard ? [{ ...wishCard }] : [],
            staggerMs: 130,
            wasHookArmed: callHook,
            caughtOnTheLine: true,
          };
        }
        if (targetRival?.mascotId) {
          this.emitTableBanter(
            {
              trigger: 'gofish_human_wish',
              speakerId: targetRival.id,
              speakerMascot: targetRival.mascotId,
              targetName: this.playerName,
              rank,
              maxLengthMode: 'air_pocket',
            },
            true,
            'surprised_jolt',
          );
        }
        this.pushDirectorBeat({
          kind: 'gofish_caught_on_line',
          phase: 'post_reveal',
          actorId: 'human',
          actorCompass: 'south',
          mascotId: targetRival?.mascotId,
          cards: wishCard ? [wishCard] : undefined,
          intensity: 'dramatic',
          label: 'Caught on the Line!',
        });
        this.pushDirectorBeat({
          kind: 'go_fish_wish',
          actorId: 'human',
          actorCompass: 'south',
          intensity: 'dramatic',
        });
      } else {
        this.activeGoFishHandoverBeat = null;
        if (fishEv && !isGoFishEndedAfterAsk) {
          this.emitFeltGhostSlip({
            kind: 'gofish_pond_refill',
            actorId: 'human',
            actorName: this.playerName,
            fromSeat: 'pond',
            toSeat: 'south',
            visibleCards: [],
            faceDownCount: 1,
          });
        } else if (isGoFishEndedAfterAsk) {
          this.activeFeltGhostSlip = null;
        }
        if (targetRival?.mascotId) {
          if (newMelds.length > 0) {
            if (!this.isRoundOrMatchOver()) {
              this.emitTableBanter(
                {
                  trigger: 'gofish_human_meld',
                  speakerId: targetRival.id,
                  speakerMascot: targetRival.mascotId,
                  targetName: this.playerName,
                  rank: newMelds[newMelds.length - 1].rank,
                },
                true,
                'surprised_jolt',
              );
            }
            this.pushDirectorBeat({
              kind: 'big_score_or_book',
              actorId: 'human',
              actorCompass: 'south',
              cards: newMelds[newMelds.length - 1].cards.map((c) => ({ ...c })),
              intensity: 'dramatic',
            });
            this.emitGoFishBookMicroVictory(newMelds);
          } else if (hookLossEv) {
            this.emitTableBanter(
              {
                trigger: 'go_fish_hook_miss',
                speakerId: targetRival.id,
                speakerMascot: targetRival.mascotId,
                targetPlayerId: 'human',
                targetName: this.playerName,
                rank,
                hookCallerIsHuman: true,
              },
              true,
              'celebrate_nod',
            );
          } else if (!this.isRoundOrMatchOver()) {
            this.emitTableBanter(
              {
                trigger: 'gofish_human_miss_go_fish',
                speakerId: targetRival.id,
                speakerMascot: targetRival.mascotId,
                targetPlayerId: 'human',
                targetName: this.playerName,
                rank,
              },
              false,
              'head_shake_deny',
            );
          }
        }
      }
    }
    const askFlights: CardFlightSpec[] = [];

    if (hitEv?.cardsMoved && hitEv.cardsMoved.length > 0) {
      hitEv.cardsMoved.forEach((mc, idx) => {
        askFlights.push({
          card: mc,
          faceUp: true,
          startFaceUp: true,
          peekPoise: idx === 0,
          from: { rivalId: targetId },
          to: 'human',
          delayMs: idx * 95,
          durationMs: 520,
          holdDestinationUntilLand: true,
        });
      });
    } else if (fishEv?.cardsMoved?.[0]) {
      askFlights.push({
        card: fishEv.cardsMoved[0],
        faceUp: true,
        startFaceUp: false,
        peekPoise: true,
        from: 'pond',
        to: 'human',
        delayMs: 280,
        durationMs: 520,
        holdDestinationUntilLand: true,
      });
    }

    const meldBaseDelay = askFlights.length > 0 ? 580 : 120;
    newMelds.forEach((m, mIdx) => {
      m.cards.forEach((mc, cIdx) => {
        askFlights.push({
          card: mc,
          faceUp: true,
          startFaceUp: true,
          from: 'human',
          to: { tableStackId: m.id },
          delayMs: meldBaseDelay + mIdx * 130 + cIdx * 32,
          durationMs: 430,
          holdDestinationUntilLand: true,
        });
      });
    });

    this.collectGoFishRefillEffects(
      step.newEvents,
      postAskState,
      askFlights,
      events,
      askFlights.length > 0 ? 580 : 120,
    );
    this.recordGoFishStepTelemetry(step.newEvents, postAskState);
    this.maybeEmitCrossGameStakesBeats();
    this.maybeEmitEndOfHandBanterAndBeat(wasRoundOver);

    return {
      audioEvents: this.drainBanterChimes(events),
      useSurfaceCardSlap: Boolean(hitEv),
      useSurfaceCardSlide: !hitEv,
      flight: hitEv?.cardsMoved?.[0]
        ? { card: hitEv.cardsMoved[0], faceUp: true, from: { rivalId: targetId }, to: 'human' }
        : fishEv?.cardsMoved?.[0]
          ? { card: fishEv.cardsMoved[0], faceUp: true, from: 'pond', to: 'human' }
          : undefined,
      flights: askFlights.length > 0 ? askFlights : undefined,
      directorBeats: this.drainDirectorBeats(),
      recommendedDwellMs: newMelds.length > 0 ? 1080 : hitEv || fishEv ? 760 : 520,
    };
  }

  public stepCpuTurn(options?: { splitLiveBeats?: boolean }): StepExecutionResult {
    this.beginActionStep();
    this.clearRejection();
    this.activeDeliberation = null;
    if (this.goFishSession) {
      const wasRoundOver = this.isRoundOrMatchOver();
      const preSt = this.goFishSession.getState();
      const actorPlayer = this.goFishSession.getActivePlayer();
      const actorId = actorPlayer.id;
      const actorMascot = actorPlayer.mascotId;
      const prevMeldsLen = preSt.melds.length;
      const prevCpuAskHadHook =
        preSt.phase === 'awaiting_pond_tap' ? this.lastGoFishCpuAskHadHook : false;
      this.lastGoFishCpuAskHadHook = false;
      const step = this.goFishSession.stepCpuTurn({
        pauseBeforeCpuPondDraw: options?.splitLiveBeats,
      });
      if (this.isStrictAntiXRayMode()) {
        this.goFishStrictUndoLocked = true;
      }
      this.syncGoFishSelections();
      const postSt = this.goFishSession.getState();
      if (postSt.phase === 'hand_over' || postSt.phase === 'match_over') {
        this.goFishBroadcastUndoStack = [];
      }
      const newMelds = postSt.melds.slice(prevMeldsLen);
      const isAquarium = resolveWorldId(this.config.worldId) === 'aquarium_slate';

      const events: AudioEventId[] = [];
      for (const ev of step.newEvents) {
        if (ev.kind === 'trio_meld' || ev.kind === 'book_meld') events.push('book_thump', 'trio_chime');
        else if (ev.kind === 'cap_fourth') events.push('book_thump', 'cap_fanfare');
        else if (ev.kind === 'fished_wish') events.push('trio_chime');
        else if (ev.kind === 'hook_win') events.push('hook_win');
        else if (ev.kind === 'hook_loss') events.push('hook_miss');
        else if (ev.kind === 'clean_out') events.push('cap_fanfare');
        else if (ev.kind === 'fish_draw') {
          events.push('card_slide');
          if (isAquarium) events.push('pond_splash');
        }
      }
      const hitEv = step.newEvents.find((e) => e.kind === 'ask_hit');
      const missEv = step.newEvents.find((e) => e.kind === 'ask_miss');
      const fishEv = step.newEvents.find((e) => e.kind === 'fish_draw');
      const wishEv = step.newEvents.find((e) => e.kind === 'fished_wish');
      const capEv = step.newEvents.find((e) => e.kind === 'cap_fourth');
      const hookWinEv = step.newEvents.find((e) => e.kind === 'hook_win');
      const hookLossEv = step.newEvents.find((e) => e.kind === 'hook_loss');
      if (postSt.phase === 'awaiting_pond_tap' && !postSt.players[postSt.activePlayerIndex]?.isHuman) {
        this.lastGoFishCpuAskHadHook = Boolean(hookLossEv);
      }

      const actorSeatIdx = Math.max(0, postSt.players.findIndex((p) => p.id === actorId));
      const actorCompass = resolveSeatCompass(actorSeatIdx, postSt.players.length as 2 | 3);

      if (postSt.phase === 'awaiting_human_reply' && postSt.pendingHumanReply) {
        if (postSt.pendingHumanReply.callHook) {
          events.push('hook_call');
          this.pushDirectorBeat({
            kind: 'gofish_hook_armed',
            phase: 'pre_reveal',
            actorId,
            actorCompass,
            targetId: 'human',
            targetCompass: 'south',
            mascotId: actorMascot,
            intensity: 'dramatic',
            label: `Hook ×2 on ${getRankPluralLabel(postSt.pendingHumanReply.rank)}`,
          });
        }
      } else if (hookWinEv || hookLossEv) {
        const hookEv = hookWinEv ?? hookLossEv!;
        this.pushDirectorBeat({
          kind: 'gofish_hook_armed',
          phase: 'pre_reveal',
          actorId,
          actorCompass,
          targetId: hookEv.targetId,
          mascotId: actorMascot,
          intensity: 'dramatic',
          label: hookEv.rank ? `Hook ×2 on ${getRankPluralLabel(hookEv.rank)}` : 'Hook ×2 Armed',
        });
      }

      const isGoFishEndedAfterCpu =
        postSt.phase === 'hand_over' || postSt.phase === 'match_over';
      if (isGoFishEndedAfterCpu) {
        this.activeGoFishHandoverBeat = null;
        this.activeFeltGhostSlip = null;
      } else if (hitEv) {
        const targetIdx = Math.max(0, postSt.players.findIndex((p) => p.id === hitEv.targetId));
        const fromSeat = resolveSeatCompass(targetIdx, postSt.players.length as 2 | 3);
        const targetName = postSt.players[targetIdx]?.name ?? 'You';
        this.activeGoFishHandoverBeat = {
          askerId: actorId,
          askerName: actorPlayer.name,
          targetId: hitEv.targetId ?? 'human',
          targetName,
          rank: hitEv.rank ?? 2,
          cards: (hitEv.cardsMoved ?? []).map((c) => ({ ...c })),
          staggerMs: 130,
          wasHookArmed: Boolean(hookWinEv),
          caughtOnTheLine: false,
        };
        this.emitFeltGhostSlip({
          kind: 'gofish_handover',
          actorId,
          actorName: actorPlayer.name,
          fromSeat,
          toSeat: actorCompass,
          visibleCards: hitEv.cardsMoved ?? [],
          faceDownCount: 0,
        });
      } else if (wishEv) {
        const wishCard = fishEv?.cardsMoved?.[0] ?? wishEv.cardsMoved?.[0];
        this.activeGoFishHandoverBeat = {
          askerId: actorId,
          askerName: actorPlayer.name,
          targetId: 'pond',
          targetName: 'Pond',
          rank: wishEv.rank ?? wishCard?.rank ?? 2,
          cards: wishCard ? [{ ...wishCard }] : [],
          staggerMs: 130,
          wasHookArmed: Boolean(hookLossEv || prevCpuAskHadHook),
          caughtOnTheLine: true,
        };
      } else if (fishEv) {
        this.activeGoFishHandoverBeat = null;
        this.emitFeltGhostSlip({
          kind: 'gofish_pond_refill',
          actorId,
          actorName: actorPlayer.name,
          fromSeat: 'pond',
          toSeat: actorCompass,
          visibleCards: [],
          faceDownCount: 1,
        });
      } else {
        this.activeGoFishHandoverBeat = null;
      }

      if (actorMascot) {
        const targetPlayer = hitEv?.targetId
          ? postSt.players.find((p) => p.id === hitEv.targetId)
          : missEv?.targetId
            ? postSt.players.find((p) => p.id === missEv.targetId)
            : undefined;
        if (postSt.phase === 'awaiting_human_reply' && postSt.pendingHumanReply) {
          if (postSt.pendingHumanReply.callHook) {
            this.triggerPartnerReaction(actorId, 'confident_lean', 2200);
            this.emitTableBanter(
              {
                trigger: 'gofish_hook_called',
                speakerId: actorId,
                speakerMascot: actorMascot,
                targetName: this.playerName,
                rank: postSt.pendingHumanReply.rank,
              },
              true,
              'confident_lean',
            );
          } else {
            const nowMs = Date.now();
            this.activeBanterSlips.clear();
            this.lastBanterExpiresAtMs = nowMs + 5200;
            this.activeBanterSlips.set(actorId, {
              headline: this.sanitizeBanterHeadlineForMode(
                postSt.bannerHeadline,
                this.banterMaxLengthMode,
              ),
              detail: `${getMascotDef(actorMascot).badge} • To ${this.playerName}`,
              tone: 'warning',
              isHighDrama: true,
            });
            this.queueBanterChime(actorMascot);
            this.triggerPartnerReaction(actorId, 'speaking', 2200);
          }
        } else if (hookWinEv) {
          this.triggerPartnerReaction(actorId, 'celebrate_nod', 2150);
          this.emitTableBanter(
            {
              trigger: 'go_fish_hook_hit',
              speakerId: actorId,
              speakerMascot: actorMascot,
              targetPlayerId: targetPlayer && !targetPlayer.isHuman ? targetPlayer.id : undefined,
              targetMascot: targetPlayer?.mascotId,
              targetName: targetPlayer?.name,
              rank: hookWinEv.rank ?? hitEv?.rank,
              maxLengthMode: targetPlayer && !targetPlayer.isHuman ? 'air_pocket' : undefined,
            },
            true,
            'celebrate_nod',
          );
        } else if (capEv) {
          this.triggerPartnerReaction(actorId, 'celebrate_nod', 2150);
          this.emitTableBanter(
            {
              trigger: 'gofish_cap_fourth',
              speakerId: actorId,
              speakerMascot: actorMascot,
              rank: capEv.rank,
            },
            true,
            'celebrate_nod',
          );
        } else if (newMelds.length > 0) {
          this.triggerPartnerReaction(actorId, 'celebrate_nod', 2150);
          this.emitTableBanter(
            {
              trigger: 'gofish_book_slammed',
              speakerId: actorId,
              speakerMascot: actorMascot,
              targetPlayerId: targetPlayer && !targetPlayer.isHuman ? targetPlayer.id : undefined,
              targetMascot: targetPlayer?.mascotId,
              targetName: targetPlayer?.name,
              rank: newMelds[0]?.rank,
              maxLengthMode: targetPlayer && !targetPlayer.isHuman ? 'air_pocket' : undefined,
            },
            true,
            'celebrate_nod',
          );
        } else if (wishEv) {
          this.triggerPartnerReaction(actorId, 'celebrate_nod', 2150);
          this.emitTableBanter(
            {
              trigger: 'gofish_caught_on_line',
              speakerId: actorId,
              speakerMascot: actorMascot,
              rank: wishEv.rank ?? fishEv?.cardsMoved?.[0]?.rank,
              maxLengthMode: 'air_pocket',
            },
            true,
            'celebrate_nod',
          );
        } else if (hookLossEv) {
          this.triggerPartnerReaction(actorId, 'caught_groan', 2150);
          this.emitTableBanter(
            {
              trigger: 'go_fish_hook_miss',
              speakerId: actorId,
              speakerMascot: actorMascot,
              rank: hookLossEv.rank,
            },
            true,
            'caught_groan',
          );
        } else if (hitEv) {
          this.triggerPartnerReaction(actorId, 'celebrate_nod', 2000);
          if (targetPlayer && !targetPlayer.isHuman) {
            this.triggerPartnerReaction(targetPlayer.id, 'caught_groan', 2000);
          }
          const cnt = this.banterEngine.recordSteal(actorId, hitEv.targetId ?? 'human');
          this.recordSessionGoFishSteal(
            actorId,
            hitEv.targetId ?? 'human',
            targetPlayer?.name ?? this.playerName,
          );
          const wasPayback = this.banterEngine.getStealCount(hitEv.targetId ?? 'human', actorId) > 0;
          const grudgeFactor = getPersonalityProfile(actorMascot)?.grudgeFactor ?? 0;
          const useGrudge = wasPayback && grudgeFactor >= 0.55;
          const hitTrigger: BanterTrigger = useGrudge
            ? 'grudge_payback'
            : targetPlayer && !targetPlayer.isHuman
              ? 'winning_gloating'
              : 'gofish_ask_hit_human';
          if (!this.isRoundOrMatchOver()) {
            this.emitTableBanter(
              {
                trigger: hitTrigger,
                speakerId: actorId,
                speakerMascot: actorMascot,
                targetPlayerId: targetPlayer && !targetPlayer.isHuman ? targetPlayer.id : undefined,
                targetMascot: targetPlayer?.mascotId,
                targetName: targetPlayer?.name,
                rank: hitEv.rank,
                grudgeCount: cnt,
              },
              true,
              'celebrate_nod',
            );
          }
        } else if (missEv) {
          if (targetPlayer && !targetPlayer.isHuman) {
            this.triggerPartnerReaction(targetPlayer.id, 'head_shake_deny', 1850);
          }
          this.triggerPartnerReaction(actorId, 'caught_groan', 1650);
          if (!this.isRoundOrMatchOver()) {
            this.emitTableBanter(
              {
                trigger: 'gofish_miss_pond',
                speakerId: actorId,
                speakerMascot: actorMascot,
                rank: missEv.rank,
              },
              false,
            );
          }
        }
      }

      if (wishEv) {
        const wishCard = fishEv?.cardsMoved?.[0] ?? wishEv.cardsMoved?.[0];
        const wishRank = wishEv.rank ?? wishCard?.rank;
        this.emitCamaraderieBeat('go_fish_wish', {
          winnerId: actorId,
          victimId: missEv?.targetId,
          durationMs: 1400,
        });
        if (wishRank) {
          this.setActiveRivalryArc(
            {
              kind: 'go_fish_caught_on_line',
              actorId,
              count: 1,
              label: `${shortPartnerName(actorPlayer.name)} fished ${getRankPluralLabel(wishRank)}!`,
            },
            2600,
          );
        }
        this.pushDirectorBeat({
          kind: 'gofish_caught_on_line',
          phase: 'post_reveal',
          actorId,
          actorCompass,
          mascotId: actorMascot,
          cards: wishCard ? [wishCard] : undefined,
          intensity: 'dramatic',
          label: 'Caught on the Line!',
        });
      } else if (hookLossEv) {
        this.emitCamaraderieBeat('go_fish_hook_busted', {
          winnerId: missEv?.targetId,
          victimId: actorId,
          durationMs: 1450,
        });
        this.setActiveRivalryArc(
          {
            kind: 'go_fish_hook_busted',
            actorId: missEv?.targetId ?? 'human',
            targetId: actorId,
            count: 20,
            label: 'HOOK ×2 BUSTED! -20 PTS',
          },
          2800,
        );
      }
      if (newMelds.length > 0 || capEv) {
        this.pushDirectorBeat({
          kind: 'big_score_or_book',
          actorId,
          actorCompass,
          mascotId: actorMascot,
          cards: newMelds[0]?.cards ? newMelds[0].cards.map((c) => ({ ...c })) : capEv?.cardsMoved,
          intensity: 'dramatic',
        });
        if (!this.emitGoFishBookMicroVictory(newMelds, hitEv?.targetId)) {
          const cappedMeld = capEv
            ? postSt.melds.find((m) => m.rank === capEv.rank && m.cards.length >= 4)
            : undefined;
          if (cappedMeld) {
            this.emitMicroVictoryBeat({
              kind: 'go_fish_book',
              winnerId: actorId,
              rank: cappedMeld.rank,
              cards: cappedMeld.cards,
              durationMs: 1250,
            });
            this.emitCamaraderieBeat('go_fish_book', {
              winnerId: actorId,
              victimId: cappedMeld.ownerId !== actorId ? cappedMeld.ownerId : hitEv?.targetId,
              durationMs: 1350,
            });
            if (cappedMeld.ownerId !== actorId && capEv?.rank) {
              const capVictim = postSt.players.find((p) => p.id === cappedMeld.ownerId);
              const vName = capVictim?.isHuman
                ? this.playerName
                : shortPartnerName(capVictim?.name ?? 'Rival');
              this.setActiveRivalryArc(
                {
                  kind: 'go_fish_cap_steal',
                  actorId,
                  targetId: cappedMeld.ownerId,
                  count: 15,
                  label: `Capped ${vName}'s ${getRankPluralLabel(capEv.rank)}!`,
                },
                2800,
              );
            }
          }
        }
      } else if (hitEv) {
        this.emitCamaraderieBeat('go_fish_catch', {
          winnerId: actorId,
          victimId: hitEv.targetId,
          durationMs: 1250,
        });
        this.pushDirectorBeat({
          kind: 'rival_draw',
          actorId,
          actorCompass,
          mascotId: actorMascot,
          intensity: 'normal',
        });
      } else if (wishEv) {
        this.pushDirectorBeat({
          kind: 'go_fish_wish',
          actorId,
          actorCompass,
          mascotId: actorMascot,
          intensity: 'dramatic',
        });
      } else if (hitEv || fishEv) {
        this.pushDirectorBeat({
          kind: 'rival_draw',
          actorId,
          actorCompass,
          mascotId: actorMascot,
          intensity: 'normal',
        });
      }

      if (newMelds.length > 0) {
        const lm = newMelds[newMelds.length - 1];
        this.setSpotlightReveal(
          {
            actorId,
            actorName: actorPlayer.name,
            actorCompass,
            kickerLabel: `${actorPlayer.name.toUpperCase()} • ${lm.kind === 'book' ? 'BOOK' : 'TRIO'} OF ${getRankPluralLabel(lm.rank).toUpperCase()}`,
            cards: lm.cards,
            tone: 'book',
          },
          2600,
        );
      } else if (capEv?.cardsMoved?.[0] && capEv.rank) {
        this.setSpotlightReveal(
          {
            actorId,
            actorName: actorPlayer.name,
            actorCompass,
            kickerLabel: `${actorPlayer.name.toUpperCase()} • CAPPED 4TH ${getRankLabel(capEv.rank).toUpperCase()}`,
            cards: capEv.cardsMoved,
            tone: 'book',
          },
          2400,
        );
      } else if (hitEv?.cardsMoved && hitEv.cardsMoved.length > 0 && hitEv.rank) {
        const victimName =
          postSt.players.find((p) => p.id === hitEv.targetId)?.name ?? 'You';
        this.setSpotlightReveal(
          {
            actorId,
            actorName: actorPlayer.name,
            actorCompass,
            kickerLabel: `${actorPlayer.name.toUpperCase()} TOOK ${getRankPluralLabel(hitEv.rank).toUpperCase()} FROM ${victimName.toUpperCase()}`,
            cards: hitEv.cardsMoved,
            tone: 'transfer',
          },
          2200,
        );
      }

      const cpuGfFlights: CardFlightSpec[] = [];

      if (hitEv?.cardsMoved && hitEv.cardsMoved.length > 0) {
        const fromEp: CardFlightEndpoint =
          hitEv.targetId === 'human' ? 'human' : { rivalId: hitEv.targetId ?? actorId };
        hitEv.cardsMoved.forEach((mc, idx) => {
          cpuGfFlights.push({
            card: mc,
            faceUp: true,
            startFaceUp: true,
            from: fromEp,
            to: { rivalId: actorId },
            delayMs: idx * 95,
            durationMs: 520,
            holdDestinationUntilLand: true,
          });
        });
      }

      if (fishEv?.cardsMoved?.[0]) {
        cpuGfFlights.push({
          card: fishEv.cardsMoved[0],
          faceUp: false,
          startFaceUp: false,
          from: 'pond',
          to: { rivalId: actorId },
          delayMs: 0,
          durationMs: 520,
          holdDestinationUntilLand: true,
        });
      }

      if (capEv?.cardsMoved?.[0]) {
        const cappedMeld = postSt.melds.find(
          (m) => m.rank === capEv.rank && m.cappedById === actorId,
        );
        cpuGfFlights.push({
          card: capEv.cardsMoved[0],
          faceUp: true,
          startFaceUp: false,
          from: { rivalId: actorId },
          to: cappedMeld ? { tableStackId: cappedMeld.id } : 'meld_right',
          delayMs: 0,
          durationMs: 450,
          holdDestinationUntilLand: true,
        });
      }

      const meldDelay = cpuGfFlights.length > 0 ? 540 : 120;
      newMelds.forEach((m, mIdx) => {
        m.cards.forEach((mc, cIdx) => {
          cpuGfFlights.push({
            card: mc,
            faceUp: true,
            startFaceUp: false,
            from: { rivalId: actorId },
            to: { tableStackId: m.id },
            delayMs: meldDelay + mIdx * 130 + cIdx * 32,
            durationMs: 430,
            holdDestinationUntilLand: true,
          });
        });
      });

      this.collectGoFishRefillEffects(
        step.newEvents,
        postSt,
        cpuGfFlights,
        events,
        cpuGfFlights.length > 0 ? 540 : 120,
      );
      this.recordGoFishStepTelemetry(step.newEvents, postSt);
      this.maybeEmitCrossGameStakesBeats();
      this.maybeEmitEndOfHandBanterAndBeat(wasRoundOver);

      const isPausedBeforePond =
        options?.splitLiveBeats && postSt.phase === 'awaiting_pond_tap' && !fishEv;

      return {
        audioEvents: this.drainBanterChimes(events),
        useSurfaceCardSlap: Boolean(hitEv || capEv),
        useSurfaceCardSlide: !hitEv && !capEv,
        flight: hitEv?.cardsMoved?.[0]
          ? {
              card: hitEv.cardsMoved[0],
              faceUp: false,
              from: hitEv.targetId === 'human' ? 'human' : { rivalId: hitEv.targetId ?? actorId },
              to: { rivalId: actorId },
            }
          : fishEv?.cardsMoved?.[0]
            ? {
                card: fishEv.cardsMoved[0],
                faceUp: false,
                from: 'pond',
                to: { rivalId: actorId },
              }
            : undefined,
        flights: cpuGfFlights.length > 0 ? cpuGfFlights : undefined,
        directorBeats: this.drainDirectorBeats(),
        preStepWakeMs: isPausedBeforePond ? 320 : fishEv ? 240 : 340,
        recommendedDwellMs: this.computeHumanizedStepDwellMs(
          newMelds.length > 0
            ? 1560
            : isPausedBeforePond
              ? 1200
              : hitEv
                ? 1380
                : 1120,
          postSt.players.find((p) => p.id === actorId)?.mascotId,
          newMelds.length > 0 ? 0.85 : hitEv ? 0.55 : isPausedBeforePond ? 0.45 : 0.25,
          960,
          1950,
        ),
      };
    }

    if (this.crazyState) {
      const wasRoundOver = this.isRoundOrMatchOver();
      const actorIdx = this.crazyState.activePlayerIndex;
      const actor = this.crazyState.players[actorIdx];
      const actorCompass = resolveSeatCompass(actorIdx, this.crazyState.players.length as 2 | 3 | 4);
      const prevHandIds = new Set(actor.hand.map((c) => c.id));
      const prevHandLen = actor.hand.length;
      const prevStockLen = this.crazyState.stock.length;
      const prevDiscardLen = this.crazyState.discardPile.length;
      const prevRecycleCount = this.crazyState.recycleCountSinceReduction ?? 0;
      const rng = createGameRng(
        this.crazyState.config.seed,
        this.crazyState.handNumber,
        this.crazyState.turnNumber,
        0xc801,
      );
      const act = chooseCrazyEightsCpuAction(toCrazyEightsCpuPublicView(this.crazyState, actor.id), rng);
      const playedCard =
        act.type === 'PLAY_CARD' ? actor.hand.find((c) => c.id === act.cardId) : undefined;
      this.crazyState = applyCrazyEightsAction(this.crazyState, act);
      if (this.isStrictAntiXRayMode()) {
        this.clearCrazyUndoStack();
      }
      const afterActor = this.crazyState.players[actorIdx];
      // Bug 6A: On Wild-8 win or 2P Countdown Club Jack/Queen skip, activePlayerIndex stays on actor!
      // NEVER let nextSeat === actor (never trigger surprised_jolt on actor itself or pass targetPlayerId: actor.id)!
      const rawNextSeat = this.crazyState.players[this.crazyState.activePlayerIndex];
      const fallbackNextIdx =
        (actorIdx + this.crazyState.direction + this.crazyState.players.length) %
        this.crazyState.players.length;
      const nextSeat =
        rawNextSeat && rawNextSeat.id !== actor.id
          ? rawNextSeat
          : this.crazyState.players[fallbackNextIdx]?.id !== actor.id
            ? this.crazyState.players[fallbackNextIdx]
            : this.crazyState.players.find((p) => p.id !== actor.id);
      const nextSeatIsOtherRival = Boolean(nextSeat && nextSeat.id !== actor.id && !nextSeat.isHuman);
      const nextSeatIsOther = Boolean(nextSeat && nextSeat.id !== actor.id);
      const drawnCards =
        act.type === 'DRAW' ? afterActor.hand.filter((c) => !prevHandIds.has(c.id)) : [];

      if (act.type === 'DRAW') {
        const nextRecycleCount = this.crazyState.recycleCountSinceReduction ?? 0;
        const lastRecycledSz = this.crazyState.lastRecycledStockSize ?? 0;
        const didRecycleStock =
          nextRecycleCount > prevRecycleCount ||
          (prevStockLen === 0 && this.crazyState.stock.length > 0) ||
          (prevDiscardLen > 1 &&
            this.crazyState.discardPile.length === 1 &&
            this.crazyState.stock.length > Math.max(0, prevStockLen - drawnCards.length));
        if (didRecycleStock) {
          const topDiscardNow =
            this.crazyState.discardPile[this.crazyState.discardPile.length - 1];
          const recycledCount =
            lastRecycledSz > 0 ? lastRecycledSz : Math.max(1, prevDiscardLen - 1);
          this.activeCrazyEightsRecycleBeat = {
            recycledCount,
            keptTopCardId: topDiscardNow?.id ?? '',
            newStockCount: this.crazyState.stock.length,
          };
          this.pushDirectorBeat({
            kind: 'crazy_eights_recycle',
            phase: 'resolve',
            actorId: actor.id,
            actorCompass,
            mascotId: actor.mascotId,
            intensity: 'normal',
            label: `Recycled ${recycledCount} discards`,
          });
        } else {
          this.activeCrazyEightsRecycleBeat = null;
        }
        if (drawnCards.length > 0) {
          this.emitFeltGhostSlip({
            kind: 'crazy_eights_draw',
            actorId: actor.id,
            actorName: actor.name,
            fromSeat: 'pond',
            toSeat: actorCompass,
            visibleCards: [],
            faceDownCount: drawnCards.length,
          });
        }
        this.recordHandBroadcastBeat({
          turn: this.crazyState.turnNumber,
          actorId: actor.id,
          actorName: actor.name,
          kind: 'draw_card',
          pointsDelta: drawnCards.length,
          summary: `${shortPartnerName(actor.name)} drew ${pluralUnit(Math.max(1, drawnCards.length), 'card')}`,
        });
      } else if (playedCard) {
        this.activeCrazyEightsRecycleBeat = null;
        this.recordHandBroadcastBeat({
          turn: this.crazyState.turnNumber,
          actorId: actor.id,
          actorName: actor.name,
          kind: this.isRoundOrMatchOver() ? 'hand_win' : 'play_card',
          cards: [playedCard],
          summary: this.isRoundOrMatchOver()
            ? `${shortPartnerName(actor.name)} cleared the hand with ${formatCardBadge(playedCard)}`
            : `${shortPartnerName(actor.name)} played ${formatCardBadge(playedCard)}`,
        });
      } else {
        this.activeCrazyEightsRecycleBeat = null;
      }

      if (actor.mascotId && playedCard) {
        if (playedCard.rank === 8) {
          this.triggerPartnerReaction(actor.id, 'celebrate_nod', 2000);
          if (nextSeatIsOtherRival && nextSeat) {
            this.triggerPartnerReaction(nextSeat.id, 'surprised_jolt', 1800);
          }
          this.emitTableBanter(
            {
              trigger: 'c8_wild_suit_shift',
              speakerId: actor.id,
              speakerMascot: actor.mascotId,
              targetPlayerId: nextSeatIsOther && nextSeat ? nextSeat.id : undefined,
              targetMascot: nextSeatIsOtherRival && nextSeat ? nextSeat.mascotId : undefined,
              targetName: nextSeatIsOther && nextSeat ? nextSeat.name : undefined,
              suit: this.crazyState.activeSuit,
              maxLengthMode: nextSeatIsOtherRival ? 'air_pocket' : undefined,
            },
            true,
            'celebrate_nod',
          );
          this.pushDirectorBeat({
            kind: 'rival_play',
            actorId: actor.id,
            actorCompass,
            mascotId: actor.mascotId,
            cards: [playedCard],
            intensity: 'dramatic',
          });
          this.emitMicroVictoryBeat({
            kind: 'wild_eight_slam',
            actorId: actor.id,
            targetSeatId: nextSeat?.id,
            declaredSuit: this.crazyState.activeSuit,
            card: playedCard,
            durationMs: 900,
          });
          this.emitCamaraderieBeat('wild_eight_slam', {
            actorId: actor.id,
            victimId: nextSeat?.id,
            durationMs: 1300,
          });
        } else if (this.crazyState.pendingDrawCount > 0 && playedCard.rank === 2) {
          this.triggerPartnerReaction(actor.id, 'celebrate_nod', 2000);
          if (nextSeatIsOtherRival && nextSeat) {
            this.triggerPartnerReaction(nextSeat.id, 'caught_groan', 1900);
          }
          this.emitTableBanter(
            {
              trigger: 'c8_draw_two_attack',
              speakerId: actor.id,
              speakerMascot: actor.mascotId,
              targetPlayerId: nextSeatIsOther && nextSeat ? nextSeat.id : undefined,
              targetMascot: nextSeatIsOtherRival && nextSeat ? nextSeat.mascotId : undefined,
              targetName: nextSeatIsOther && nextSeat ? nextSeat.name : undefined,
              pointsDelta: this.crazyState.pendingDrawCount,
              maxLengthMode: nextSeatIsOtherRival ? 'air_pocket' : undefined,
            },
            true,
            'celebrate_nod',
          );
          this.pushDirectorBeat({
            kind: 'crazy_draw_chain',
            actorId: actor.id,
            actorCompass,
            mascotId: actor.mascotId,
            targetId: nextSeatIsOther ? nextSeat?.id : undefined,
            cards: [playedCard],
            pointsDelta: this.crazyState.pendingDrawCount,
            intensity: 'dramatic',
          });
          this.emitCamaraderieBeat('crazy_draw_attack', {
            winnerId: actor.id,
            victimId: nextSeatIsOther ? nextSeat?.id : undefined,
            durationMs: 1350,
          });
          if (this.crazyState.pendingDrawCount >= 4) {
            this.setActiveRivalryArc(
              {
                kind: 'crazy_draw_stack',
                actorId: actor.id,
                targetId: nextSeatIsOther ? nextSeat?.id : undefined,
                count: this.crazyState.pendingDrawCount,
                label: `DRAW +${this.crazyState.pendingDrawCount} CHAIN!`,
              },
              2800,
            );
          }
        } else if (
          this.crazyState.config.mode === 'countdown_club' &&
          (playedCard.rank === 12 || playedCard.rank === 11) &&
          !this.isRoundOrMatchOver()
        ) {
          this.triggerPartnerReaction(actor.id, 'celebrate_nod', 1750);
          if (nextSeatIsOtherRival && nextSeat) {
            this.triggerPartnerReaction(nextSeat.id, 'surprised_jolt', 1750);
          }
          this.emitCamaraderieBeat('crazy_special_card', {
            winnerId: actor.id,
            victimId: nextSeatIsOther ? nextSeat?.id : undefined,
            durationMs: 1250,
          });
          this.pushDirectorBeat({
            kind: 'rival_play',
            actorId: actor.id,
            actorCompass,
            mascotId: actor.mascotId,
            cards: [playedCard],
            intensity: 'normal',
          });
        } else if (afterActor.hand.length === 1) {
          this.triggerPartnerReaction(actor.id, 'confident_lean', 2100);
          this.emitTableBanter(
            {
              trigger: 'c8_one_card_warning',
              speakerId: actor.id,
              speakerMascot: actor.mascotId,
              targetPlayerId: nextSeatIsOther && nextSeat ? nextSeat.id : undefined,
              targetMascot: nextSeatIsOtherRival && nextSeat ? nextSeat.mascotId : undefined,
              targetName: nextSeatIsOther && nextSeat ? nextSeat.name : undefined,
              maxLengthMode: nextSeatIsOtherRival ? 'air_pocket' : undefined,
            },
            true,
            'confident_lean',
          );
          this.pushDirectorBeat({
            kind: 'rival_play',
            actorId: actor.id,
            actorCompass,
            mascotId: actor.mascotId,
            cards: [playedCard],
            intensity: 'normal',
          });
        } else {
          this.pushDirectorBeat({
            kind: 'rival_play',
            actorId: actor.id,
            actorCompass,
            mascotId: actor.mascotId,
            cards: [playedCard],
            intensity: 'normal',
          });
        }
      } else if (act.type === 'DRAW') {
        this.triggerPartnerReaction(actor.id, 'caught_groan', 1500);
        this.pushDirectorBeat({
          kind: 'rival_draw',
          actorId: actor.id,
          actorCompass,
          mascotId: actor.mascotId,
          intensity: 'normal',
        });
      }
      if (prevHandLen > 1 && afterActor.hand.length === 1 && !this.isRoundOrMatchOver()) {
        this.emitCamaraderieBeat('crazy_one_card', {
          winnerId: actor.id,
          durationMs: 1450,
        });
        this.pushDirectorBeat({
          kind: 'crazy_eights_one_card_alert',
          phase: 'resolve',
          actorId: actor.id,
          actorCompass,
          mascotId: actor.mascotId,
          intensity: 'dramatic',
          label: `${shortPartnerName(actor.name)} • 1 Card Left!`,
          bystanderReactions: this.buildDramaticBystanderReactions([actor.id], 'big_pot'),
        });
      }
      this.maybeEmitCrossGameStakesBeats();
      this.maybeEmitEndOfHandBanterAndBeat(wasRoundOver);
      const c8CpuFlights: CardFlightSpec[] = playedCard
        ? [
            {
              card: playedCard,
              faceUp: true,
              startFaceUp: false,
              from: { rivalId: actor.id },
              to: 'discard',
              durationMs: 470,
              holdDestinationUntilLand: true,
            },
          ]
        : drawnCards.map((dc, idx) => ({
            card: dc,
            faceUp: false,
            startFaceUp: false,
            from: 'pond',
            to: { rivalId: actor.id },
            delayMs: idx * 130,
            durationMs: 460,
            holdDestinationUntilLand: true,
          }));

      const c8CpuAudio: AudioEventId[] = playedCard?.rank === 8 ? ['brass_coin'] : [];
      return {
        audioEvents: this.drainBanterChimes(c8CpuAudio),
        useSurfaceCardSlap: act.type === 'PLAY_CARD',
        useSurfaceCardSlide: act.type === 'DRAW',
        flight: playedCard
          ? { card: playedCard, faceUp: true, from: { rivalId: actor.id }, to: 'discard' }
          : drawnCards[0]
            ? { card: drawnCards[0], faceUp: false, from: 'pond', to: { rivalId: actor.id } }
            : undefined,
        flights: c8CpuFlights.length > 0 ? c8CpuFlights : undefined,
        directorBeats: this.drainDirectorBeats(),
        preStepWakeMs: 300,
        recommendedDwellMs: this.computeHumanizedStepDwellMs(
          playedCard?.rank === 8
            ? 1580
            : drawnCards.length > 1
              ? 1320
              : 1140,
          actor.mascotId,
          playedCard?.rank === 8 ? 0.85 : drawnCards.length > 1 || actor.hand.length <= 2 ? 0.65 : 0.30,
          1080,
          1950,
        ),
      };
    }

    if (this.oldMaidState) {
      this.oldMaidProwl = null;
      this.activeOldMaidHoverTension = null;
      this.oldMaidTurnProbedTell = null;
      const wasRoundOver = this.isRoundOrMatchOver();
      const stBefore = this.oldMaidState;
      this.recordOldMaidBluffIfPresent();
      const actorSeatIdx = stBefore.activePlayerIndex;
      const actor = stBefore.players[actorSeatIdx];
      const actorWasSafe = actor.isSafe;
      const donorIdx = getDonorIndex(stBefore.players, stBefore.activePlayerIndex);
      const donor = stBefore.players[donorIdx];
      const donorWasSafe = Boolean(donor?.isSafe);
      const pc = stBefore.players.length as 2 | 3 | 4;
      const actorCompass = resolveSeatCompass(actorSeatIdx, pc);

      let slot: number;
      if (
        this.pendingOldMaidCpuPick &&
        donor &&
        this.pendingOldMaidCpuPick.handNumber === stBefore.handNumber &&
        this.pendingOldMaidCpuPick.turnNumber === stBefore.turnNumber &&
        this.pendingOldMaidCpuPick.actorId === actor.id &&
        this.pendingOldMaidCpuPick.donorId === donor.id &&
        this.pendingOldMaidCpuPick.donorHandCount === donor.hand.length
      ) {
        slot = this.pendingOldMaidCpuPick.chosenSlot;
      } else {
        const rng = createGameRng(stBefore.config.seed, stBefore.handNumber, stBefore.turnNumber, 0x01d9);
        slot = chooseOldMaidCpuSlot(toOldMaidCpuPublicView(stBefore), rng);
      }
      this.pendingOldMaidCpuPick = null;

      const prevPairs = stBefore.pairStacks.length;
      const clampedSlot = Math.min(Math.max(0, slot), Math.max(0, (donor?.hand.length ?? 1) - 1));
      const sampleCard = donor?.hand[clampedSlot];
      this.oldMaidState = applyOldMaidAction(stBefore, {
        type: 'PICK_SLOT',
        actorId: actor.id,
        slotIndex: clampedSlot,
      });
      if (this.isStrictAntiXRayMode()) {
        this.clearOldMaidUndoStack();
      }
      const newPairs = this.oldMaidState.pairStacks.slice(prevPairs);
      const madePair = newPairs.length > 0;
      const actorAfter = this.oldMaidState.players[actorSeatIdx];
      const donorAfter = donorIdx >= 0 ? this.oldMaidState.players[donorIdx] : undefined;
      const actorEscapedSafe = !actorWasSafe && Boolean(actorAfter?.isSafe);
      const donorEscapedSafe = !donorWasSafe && Boolean(donorAfter?.isSafe);
      const isTerminalOldMaidLoss =
        (this.oldMaidState.phase === 'hand_over' || this.oldMaidState.phase === 'match_over') &&
        this.oldMaidState.oldMaidLoserId === actor.id;
      const terminalActorMaidCard = isTerminalOldMaidLoss
        ? actorAfter?.hand[0] ?? sampleCard
        : undefined;
      const caughtOldMaid =
        isTerminalOldMaidLoss ||
        (this.oldMaidState.config.mode === 'tell_hunter'
          ? sampleCard?.id === OLD_MAID_CARD_ID
          : Boolean(
              sampleCard &&
                sampleCard.rank === 12 &&
                !madePair &&
                (this.oldMaidState.oldMaidLoserId === actor.id ||
                  (this.oldMaidState.pairStacks.some((ps) => ps.rank === 12) &&
                    actorAfter.hand.length === 1)),
            ));
      // Keep CPU->CPU Q♠ transfers strictly hidden mid-hand until showdown or Human involvement!
      const isPublicOldMaidReveal =
        this.isRoundOrMatchOver() || Boolean(actor.isHuman) || Boolean(donor?.isHuman);
      const visibleCaughtOldMaid = isTerminalOldMaidLoss || (caughtOldMaid && isPublicOldMaidReveal);

      if (madePair) {
        this.emitFeltGhostSlip({
          kind: 'oldmaid_pair_flash',
          actorId: actor.id,
          actorName: actor.name,
          fromSeat: actorCompass,
          toSeat: 'table',
          visibleCards: [...newPairs[0].cards],
          faceDownCount: 0,
        });
        this.emitMicroVictoryBeat({
          kind: 'old_maid_pair',
          winnerId: actor.id,
          pairRank: newPairs[0].rank,
          cards: [...newPairs[0].cards],
          durationMs: 1100,
        });
        this.emitCamaraderieBeat('old_maid_pair', {
          winnerId: actor.id,
          victimId: donor?.id,
          durationMs: 1250,
        });
        this.setSpotlightReveal(
          {
            actorId: actor.id,
            actorName: actor.name,
            actorCompass,
            kickerLabel: `${actor.name.toUpperCase()} • PAIR OF ${newPairs.map((p) => getRankPluralLabel(p.rank).toUpperCase()).join(' & ')}`,
            detailLabel: donor ? `Matched after drawing from ${donor.name}` : undefined,
            cards: newPairs.slice(0, 2).flatMap((p) => p.cards),
            tone: 'pair',
          },
          2700,
        );
      }
      // Record private hand beat (CPU->CPU Q♠ stays strictly private until post-hand summary!)
      const terminalHandLoser =
        (this.oldMaidState.phase === 'hand_over' || this.oldMaidState.phase === 'match_over') &&
        this.oldMaidState.oldMaidLoserId
          ? this.oldMaidState.players.find((p) => p.id === this.oldMaidState!.oldMaidLoserId)
          : undefined;
      const terminalLoserCard = terminalHandLoser
        ? terminalHandLoser.hand.find((c) => c.rank === 12) ??
          terminalHandLoser.hand[0] ??
          terminalActorMaidCard ??
          sampleCard
        : undefined;
      const hasTerminalLoser = Boolean(terminalHandLoser);
      this.recordHandBroadcastBeat({
        turn: this.oldMaidState.turnNumber,
        actorId: hasTerminalLoser ? terminalHandLoser!.id : actor.id,
        actorName: hasTerminalLoser ? terminalHandLoser!.name : actor.name,
        victimId: hasTerminalLoser
          ? terminalHandLoser!.id
          : caughtOldMaid
            ? donor?.id
            : undefined,
        victimName: hasTerminalLoser
          ? terminalHandLoser!.name
          : caughtOldMaid
            ? donor?.name
            : undefined,
        kind: hasTerminalLoser
          ? 'old_maid_caught'
          : caughtOldMaid
            ? 'blind_pick'
            : actorEscapedSafe
              ? 'player_safe'
              : madePair
                ? 'pick_pair'
                : 'pick_no_pair',
        cards: hasTerminalLoser
          ? terminalLoserCard
            ? [{ ...terminalLoserCard }]
            : undefined
          : madePair
            ? [...newPairs[0].cards]
            : sampleCard
              ? [sampleCard]
              : undefined,
        summary: hasTerminalLoser
          ? `${terminalHandLoser!.isHuman ? this.playerName : shortPartnerName(terminalHandLoser!.name)} stuck with the Old Maid`
          : actorEscapedSafe
            ? `${shortPartnerName(actor.name)} paired out safe`
            : madePair
              ? `${shortPartnerName(actor.name)} paired ${getRankPluralLabel(newPairs[0].rank)}`
              : `${shortPartnerName(actor.name)} drew from ${shortPartnerName(donor?.name ?? 'neighbor')}`,
      });
      this.recordOldMaidBluffIfPresent();
      if (visibleCaughtOldMaid) {
        this.triggerPartnerReaction(actor.id, 'caught_groan', 2100);
        if (donor && !donor.isHuman) {
          this.triggerPartnerReaction(donor.id, 'celebrate_nod', 2000);
        }
        const revealMaidCard = terminalActorMaidCard ?? sampleCard;
        this.pushDirectorBeat({
          kind: 'caught_old_maid',
          actorId: actor.id,
          actorCompass,
          mascotId: actor.mascotId,
          cards: this.isRoundOrMatchOver() && revealMaidCard ? [{ ...revealMaidCard }] : undefined,
          intensity: 'dramatic',
        });
        this.emitCamaraderieBeat('old_maid_close_call', {
          actorId: donor?.id,
          victimId: actor.id,
          durationMs: 1450,
        });
      } else if (actorEscapedSafe) {
        this.triggerPartnerReaction(actor.id, 'celebrate_nod', 2150);
        this.pushDirectorBeat({
          kind: 'big_score_or_book',
          actorId: actor.id,
          actorCompass,
          mascotId: actor.mascotId,
          intensity: 'dramatic',
        });
      } else if (madePair) {
        this.triggerPartnerReaction(actor.id, 'celebrate_nod', 2000);
        this.pushDirectorBeat({
          kind: 'rival_play',
          actorId: actor.id,
          actorCompass,
          mascotId: actor.mascotId,
          cards: newPairs[0]?.cards ? [...newPairs[0].cards] : undefined,
          intensity: 'normal',
        });
      } else {
        this.pushDirectorBeat({
          kind: 'rival_draw',
          actorId: actor.id,
          actorCompass,
          mascotId: actor.mascotId,
          intensity: 'normal',
        });
      }

      const isClassicOldMaid = this.oldMaidState.config.mode === 'classic';
      const terminalCpuLoser =
        terminalHandLoser && !terminalHandLoser.isHuman && terminalHandLoser.mascotId
          ? terminalHandLoser
          : undefined;
      if (terminalCpuLoser) {
        // Hard invariant: whenever a CPU ends up stuck holding the final Q♠ / odd Queen,
        // THAT CPU speaks 'old_maid_caught' (caught_groan) — NEVER winner/escape banter!
        this.triggerPartnerReaction(terminalCpuLoser.id, 'caught_groan', 2300);
        const otherSeat =
          terminalCpuLoser.id === actor.id
            ? donor
            : actor;
        const allowLoserAirPocket = Boolean(otherSeat && !otherSeat.isHuman);
        this.emitTableBanter(
          {
            trigger: 'old_maid_caught',
            speakerId: terminalCpuLoser.id,
            speakerMascot: terminalCpuLoser.mascotId!,
            targetPlayerId: otherSeat ? (otherSeat.isHuman ? 'human' : otherSeat.id) : undefined,
            targetMascot: otherSeat?.mascotId,
            targetName: otherSeat?.name,
            isClassicMode: isClassicOldMaid,
            maxLengthMode: allowLoserAirPocket ? 'air_pocket' : undefined,
          },
          true,
          'caught_groan',
        );
      } else if (
        !visibleCaughtOldMaid &&
        !actorEscapedSafe &&
        donor &&
        !donor.isHuman &&
        donor.mascotId &&
        donorEscapedSafe &&
        donor.id !== this.oldMaidState.oldMaidLoserId
      ) {
        this.emitTableBanter(
          {
            trigger: 'oldmaid_safe_escape',
            speakerId: donor.id,
            speakerMascot: donor.mascotId,
            targetPlayerId: !actor.isHuman ? actor.id : undefined,
            targetMascot: actor.mascotId,
            targetName: actor.name,
            isClassicMode: isClassicOldMaid,
            maxLengthMode: !actor.isHuman ? 'air_pocket' : undefined,
          },
          true,
          'celebrate_nod',
        );
      } else if (actor.mascotId) {
        const trigger: BanterTrigger =
          isTerminalOldMaidLoss || this.oldMaidState.oldMaidLoserId === actor.id
            ? 'old_maid_caught'
            : visibleCaughtOldMaid
              ? 'losing_grumble'
              : actorEscapedSafe
                ? 'oldmaid_safe_escape'
                : madePair
                  ? 'oldmaid_pair_relief'
                  : 'oldmaid_pluck_suspense';
        const allowCpuAirPocket =
          Boolean(donor && !donor.isHuman) &&
          (trigger === 'old_maid_caught' ||
            trigger === 'oldmaid_safe_escape' ||
            trigger === 'oldmaid_pair_relief');
        if (trigger !== 'oldmaid_pluck_suspense' || !this.isRoundOrMatchOver()) {
          this.emitTableBanter(
            {
              trigger,
              speakerId: actor.id,
              speakerMascot: actor.mascotId,
              targetPlayerId: donor ? (donor.isHuman ? 'human' : donor.id) : undefined,
              targetMascot: donor?.mascotId,
              targetName: donor?.name,
              rank: newPairs[0]?.rank,
              handCount: donor?.hand.length,
              isClassicMode: isClassicOldMaid,
              maxLengthMode: allowCpuAirPocket ? 'air_pocket' : undefined,
            },
            visibleCaughtOldMaid || actorEscapedSafe || madePair,
            visibleCaughtOldMaid
              ? 'caught_groan'
              : actorEscapedSafe || madePair
                ? 'celebrate_nod'
                : 'speaking',
          );
        }
      }
      this.checkOldMaidFinalStandoffArc();

      if (
        this.oldMaidState.phase === 'playing' &&
        this.oldMaidState.activePlayerIndex === 0 &&
        this.oldMaidState.donorTell
      ) {
        const tellIdx = this.oldMaidState.players.findIndex(
          (p) => p.id === this.oldMaidState!.donorTell!.donorId,
        );
        const tellDonor = tellIdx >= 0 ? this.oldMaidState.players[tellIdx] : undefined;
        if (tellDonor) {
          this.pushDirectorBeat({
            kind: 'old_maid_hover_tell',
            actorId: tellDonor.id,
            actorCompass: resolveSeatCompass(tellIdx, pc),
            mascotId: tellDonor.mascotId,
            intensity: 'normal',
          });
        }
      }

      this.maybeEmitCrossGameStakesBeats();
      this.maybeEmitEndOfHandBanterAndBeat(wasRoundOver);

      const omCpuFlights: CardFlightSpec[] = [];
      if (sampleCard && donor) {
        omCpuFlights.push({
          card: sampleCard,
          faceUp: false,
          startFaceUp: donor.isHuman,
          from: donor.isHuman ? 'human' : { rivalId: donor.id, slotIndex: clampedSlot },
          to: { rivalId: actor.id },
          delayMs: 0,
          durationMs: 520,
          holdDestinationUntilLand: true,
        });
      }
      newPairs.forEach((ps, pIdx) => {
        ps.cards.forEach((pcCard, cIdx) => {
          omCpuFlights.push({
            card: pcCard,
            faceUp: true,
            startFaceUp: false,
            from: { rivalId: actor.id },
            to: { tableStackId: ps.id },
            delayMs: 480 + pIdx * 120 + cIdx * 35,
            durationMs: 430,
            holdDestinationUntilLand: true,
          });
        });
      });

      const omCpuAudio: AudioEventId[] =
        isTerminalOldMaidLoss || visibleCaughtOldMaid
          ? ['hook_miss']
          : madePair
            ? ['book_thump', 'trio_chime']
            : [];
      return {
        audioEvents: this.drainBanterChimes(omCpuAudio),
        useSurfaceCardSlide: true,
        flight: sampleCard && donor
          ? {
              card: sampleCard,
              faceUp: false,
              from: donor.isHuman ? 'human' : { rivalId: donor.id },
              to: { rivalId: actor.id },
            }
          : undefined,
        flights: omCpuFlights.length > 0 ? omCpuFlights : undefined,
        directorBeats: this.drainDirectorBeats(),
        preStepWakeMs: donor?.isHuman ? 540 : 380,
        recommendedDwellMs: this.computeHumanizedStepDwellMs(
          isTerminalOldMaidLoss || visibleCaughtOldMaid || madePair ? 1560 : 1140,
          actor.mascotId,
          isTerminalOldMaidLoss || visibleCaughtOldMaid ? 0.90 : madePair ? 0.65 : (donor?.hand.length ?? 4) <= 2 ? 0.72 : 0.30,
          980,
          1980,
        ),
      };
    }

    if (this.ginState) {
      const wasRoundOver = this.isRoundOrMatchOver();
      const actorIdx = this.ginState.activePlayerIndex;
      const actor = this.ginState.players[actorIdx];
      const actorCompass = resolveSeatCompass(actorIdx, 2);
      const prevHand = [...actor.hand];
      const prevHandIds = new Set(prevHand.map((c) => c.id));
      const topDiscardBefore = this.ginState.discardPile[this.ginState.discardPile.length - 1];
      const rng = createGameRng(
        this.ginState.config.seed,
        this.ginState.handNumber,
        this.ginState.turnNumber,
        0x91a1,
      );
      const act = chooseGinCpuAction(toGinCpuPublicView(this.ginState, actor.id), rng);
      this.ginState = applyGinRummyAction(this.ginState, act);
      if (this.isStrictAntiXRayMode() || this.isRoundOrMatchOver()) {
        this.clearGinUndoStack();
      }

      if (act.type === 'PASS_UPCARD') {
        this.triggerPartnerReaction(actor.id, 'head_shake_deny', 1500);
        return {
          audioEvents: this.drainBanterChimes(['ui_click']),
          useSurfaceCardSlide: true,
          directorBeats: this.drainDirectorBeats(),
          preStepWakeMs: 320,
          recommendedDwellMs: 1160,
        };
      }

      if (act.type === 'DRAW_DISCARD' && topDiscardBefore) {
        this.emitFeltGhostSlip({
          kind: 'gin_upcard_take',
          actorId: actor.id,
          actorName: actor.name,
          fromSeat: 'discard',
          toSeat: actorCompass,
          visibleCards: [topDiscardBefore],
          faceDownCount: 0,
        });
        this.recordHandBroadcastBeat({
          turn: this.ginState.turnNumber,
          actorId: actor.id,
          actorName: actor.name,
          kind: 'draw_discard',
          cards: [topDiscardBefore],
          summary: `${shortPartnerName(actor.name)} took ${formatCardBadge(topDiscardBefore)} from Discard`,
        });
        this.setSpotlightReveal(
          {
            actorId: actor.id,
            actorName: actor.name,
            actorCompass,
            kickerLabel: `${actor.name.toUpperCase()} TOOK ${formatCardBadge(topDiscardBefore)} FROM DISCARD`,
            detailLabel: 'Public pickup — watch neighboring ranks and suit!',
            cards: [topDiscardBefore],
            tone: 'discard_snatch',
          },
          2300,
        );
      }
      const afterHand = this.ginState.players[actorIdx].hand;
      if (act.type === 'DRAW_STOCK') {
        const drawn = afterHand.find((c) => !prevHandIds.has(c.id));
        if (drawn) {
          this.emitFeltGhostSlip({
            kind: 'gin_stock_draw',
            actorId: actor.id,
            actorName: actor.name,
            fromSeat: 'pond',
            toSeat: actorCompass,
            visibleCards: [],
            faceDownCount: 1,
          });
        }
        const isCpuWallDraw = this.ginState.showdown?.outcome === 'wall_draw';
        this.recordHandBroadcastBeat({
          turn: this.ginState.turnNumber,
          actorId: actor.id,
          actorName: actor.name,
          kind: isCpuWallDraw ? 'wall_draw' : 'draw_stock',
          summary: isCpuWallDraw
            ? 'Stock reached the wall — draw hand'
            : `${shortPartnerName(actor.name)} drew from Stock`,
        });
      } else if (act.type === 'DISCARD') {
        const c = prevHand.find((x) => x.id === act.cardId);
        this.recordHandBroadcastBeat({
          turn: this.ginState.turnNumber,
          actorId: actor.id,
          actorName: actor.name,
          kind: 'discard',
          cards: c ? [c] : undefined,
          summary: c
            ? `${shortPartnerName(actor.name)} discarded ${formatCardBadge(c)}`
            : `${shortPartnerName(actor.name)} discarded`,
        });
      } else if (act.type === 'KNOCK_OR_GIN') {
        const sd = this.ginState.showdown;
        const sdSeq = this.buildAndStoreGinShowdownSequence(this.ginState);
        if (sd) {
          this.pushDirectorBeat({
            kind: 'gin_knock_reveal_buildup',
            phase: 'pre_reveal',
            actorId: actor.id,
            actorCompass,
            mascotId: actor.mascotId,
            pointsDelta: sd.pointsAwarded,
            intensity: 'dramatic',
            bystanderReactions: this.buildDramaticBystanderReactions([actor.id], 'gin_knock'),
          });
          if (sdSeq && sdSeq.defenderLayoffs.length > 0) {
            this.pushDirectorBeat({
              kind: 'gin_layoff_cascade',
              phase: 'resolve',
              actorId: sdSeq.defenderId,
              actorCompass: 'south',
              targetId: actor.id,
              targetCompass: actorCompass,
              mascotId: actor.mascotId,
              cards: sdSeq.defenderLayoffs.map((l) => l.card),
              intensity: 'dramatic',
            });
          }
          const isUndercut = sd.outcome === 'undercut';
          this.recordHandBroadcastBeat({
            turn: this.ginState.turnNumber,
            actorId: isUndercut ? 'human' : actor.id,
            actorName: isUndercut ? this.playerName : actor.name,
            victimId: isUndercut ? actor.id : 'human',
            victimName: isUndercut ? actor.name : this.playerName,
            kind: sd.outcome,
            cards: sd.knockerMelds.flatMap((m) => m.cards).slice(0, 4),
            pointsDelta: sd.pointsAwarded,
            summary: isUndercut
              ? `${this.playerName} undercut ${shortPartnerName(actor.name)} (+${sd.pointsAwarded})`
              : `${shortPartnerName(actor.name)} ${sd.outcome === 'big_gin' ? 'hit Big Gin' : sd.outcome === 'gin' ? 'declared Gin' : 'knocked'} (+${sd.pointsAwarded})`,
          });
        }
      }
      if (actor.mascotId) {
        if (act.type === 'KNOCK_OR_GIN') {
          const undercut = this.ginState.showdown?.outcome === 'undercut';
          const isGin =
            this.ginState.showdown?.outcome === 'gin' ||
            this.ginState.showdown?.outcome === 'big_gin';
          this.emitTableBanter(
            {
              trigger: undercut ? 'gin_undercut_shock' : 'gin_knock_or_gin',
              speakerId: actor.id,
              speakerMascot: actor.mascotId,
              pointsDelta: this.ginState.showdown?.pointsAwarded,
              isGin,
              maxLengthMode: undercut ? 'air_pocket' : undefined,
            },
            true,
            undercut ? 'caught_groan' : 'confident_lean',
          );
          this.pushDirectorBeat({
            kind: undercut ? 'undercut' : 'gin_knock',
            actorId: actor.id,
            actorCompass,
            mascotId: actor.mascotId,
            pointsDelta: this.ginState.showdown?.pointsAwarded,
            intensity: 'dramatic',
          });
          this.emitCamaraderieBeat('gin_knock', {
            winnerId: undercut ? 'human' : actor.id,
            victimId: undercut ? actor.id : 'human',
            durationMs: 1500,
          });
          const cpuSd = this.ginState.showdown;
          if (cpuSd) {
            if (undercut) {
              this.setActiveRivalryArc(
                {
                  kind: 'gin_undercut',
                  actorId: 'human',
                  targetId: actor.id,
                  count: cpuSd.pointsAwarded,
                  label: `UNDERCUT! +${cpuSd.pointsAwarded} PTS`,
                },
                3200,
              );
            } else if (isGin) {
              this.setActiveRivalryArc(
                {
                  kind: 'gin_clean_sweep',
                  actorId: actor.id,
                  targetId: 'human',
                  count: cpuSd.pointsAwarded,
                  label:
                    cpuSd.outcome === 'big_gin'
                      ? `BIG GIN! +${cpuSd.pointsAwarded} PTS`
                      : `GIN! +${cpuSd.pointsAwarded} PTS`,
                },
                3200,
              );
            }
          }
        } else if (act.type === 'DRAW_DISCARD' && topDiscardBefore) {
          this.recordSessionGinSnatch(actor.id, actor.name, 'human');
          this.emitTableBanter(
            {
              trigger: 'gin_snatch_upcard',
              speakerId: actor.id,
              speakerMascot: actor.mascotId,
              rank: topDiscardBefore.rank,
              suit: topDiscardBefore.suit,
            },
            true,
            'confident_lean',
          );
          this.pushDirectorBeat({
            kind: 'rival_draw',
            actorId: actor.id,
            actorCompass,
            mascotId: actor.mascotId,
            cards: [topDiscardBefore],
            intensity: 'normal',
          });
        } else if (act.type === 'DRAW_STOCK') {
          this.pushDirectorBeat({
            kind: 'rival_draw',
            actorId: actor.id,
            actorCompass,
            mascotId: actor.mascotId,
            intensity: 'subtle',
          });
        } else if (act.type === 'DISCARD') {
          const c = prevHand.find((x) => x.id === act.cardId);
          if (!this.isRoundOrMatchOver()) {
            this.emitTableBanter(
              {
                trigger: 'gin_discard_taunt',
                speakerId: actor.id,
                speakerMascot: actor.mascotId,
                rank: c?.rank,
                suit: c?.suit,
                stockCount: this.ginState.stock.length,
              },
              false,
            );
          }
          this.pushDirectorBeat({
            kind: 'rival_play',
            actorId: actor.id,
            actorCompass,
            mascotId: actor.mascotId,
            cards: c ? [c] : undefined,
            intensity: 'normal',
          });
        }
      }
      this.maybeEmitCrossGameStakesBeats();
      this.maybeEmitEndOfHandBanterAndBeat(wasRoundOver);

      const ginFlights: CardFlightSpec[] = [];
      let legacyFlight: StepExecutionResult['flight'];

      if (act.type === 'DRAW_STOCK') {
        const drawn = afterHand.find((c) => !prevHandIds.has(c.id));
        if (drawn) {
          ginFlights.push({
            card: drawn,
            faceUp: false,
            startFaceUp: false,
            from: 'pond',
            to: { rivalId: actor.id },
            durationMs: 480,
            holdDestinationUntilLand: true,
          });
          legacyFlight = { card: drawn, faceUp: false, from: 'pond', to: { rivalId: actor.id } };
        }
      } else if (act.type === 'DRAW_DISCARD' && topDiscardBefore) {
        ginFlights.push({
          card: topDiscardBefore,
          faceUp: true,
          startFaceUp: true,
          from: 'discard',
          to: { rivalId: actor.id },
          durationMs: 500,
          holdDestinationUntilLand: true,
        });
        legacyFlight = {
          card: topDiscardBefore,
          faceUp: true,
          from: 'discard',
          to: { rivalId: actor.id },
        };
      } else if (act.type === 'DISCARD' || act.type === 'KNOCK_OR_GIN') {
        const afterIds = new Set(afterHand.map((c) => c.id));
        const discarded =
          (act.type === 'DISCARD'
            ? prevHand.find((c) => c.id === act.cardId)
            : act.discardCardId
              ? prevHand.find((c) => c.id === act.discardCardId)
              : undefined) ?? prevHand.find((c) => !afterIds.has(c.id));
        if (discarded) {
          ginFlights.push({
            card: discarded,
            faceUp: true,
            startFaceUp: false,
            from: { rivalId: actor.id },
            to: 'discard',
            durationMs: 470,
            holdDestinationUntilLand: true,
          });
          legacyFlight = {
            card: discarded,
            faceUp: true,
            from: { rivalId: actor.id },
            to: 'discard',
          };
        }
      }

      const ginAudio: AudioEventId[] =
        act.type === 'KNOCK_OR_GIN' ? ['book_thump', 'trio_chime'] : [];
      return {
        audioEvents: this.drainBanterChimes(ginAudio),
        useSurfaceCardSlap: act.type === 'DISCARD' || act.type === 'KNOCK_OR_GIN',
        useSurfaceCardSlide: act.type === 'DRAW_STOCK' || act.type === 'DRAW_DISCARD',
        flight: legacyFlight,
        flights: ginFlights.length > 0 ? ginFlights : undefined,
        directorBeats: this.drainDirectorBeats(),
        preStepWakeMs: act.type === 'DRAW_STOCK' || act.type === 'DRAW_DISCARD' ? 300 : 380,
        recommendedDwellMs: this.computeHumanizedStepDwellMs(
          act.type === 'DRAW_STOCK' || act.type === 'DRAW_DISCARD'
            ? 1120
            : act.type === 'KNOCK_OR_GIN'
              ? 1540
              : 1080,
          actor.mascotId,
          act.type === 'KNOCK_OR_GIN'
            ? 0.90
            : this.ginState.stock.length <= 8
              ? 0.72
              : act.type === 'DRAW_DISCARD'
                ? 0.55
                : 0.28,
          920,
          1920,
        ),
      };
    }

    if (this.heartsState) {
      const wasRoundOver = this.isRoundOrMatchOver();
      const heartsBrokenBefore = this.heartsState.heartsBroken;
      this.heartsJustBrokenThisBeat = false;
      const seat = this.heartsState.activePlayerIndex;
      const actor = this.heartsState.players[seat];
      const actorCompass = resolveSeatCompass(seat, 4);
      const rng = createGameRng(
        this.heartsState.config.seed,
        this.heartsState.handNumber,
        this.heartsState.trickNumber,
        this.heartsState.currentTrick.length,
        0x4ea1,
      );
      const card = chooseHeartsCpuCard(toHeartsCpuPublicView(this.heartsState, seat), rng);
      const trickLenBeforeCpu = this.heartsState.currentTrick.length;
      const leadSuitBefore = this.heartsState.currentTrick[0]?.card.suit;
      const wasCompletingTrick = trickLenBeforeCpu === 3;
      const completingTrickNum = this.heartsState.trickNumber;
      if (!wasCompletingTrick) {
        this.activeCompletedTrickHold = undefined;
      }
      this.heartsState = applyHeartsAction(this.heartsState, {
        type: 'PLAY_CARD',
        actorId: actor.id,
        cardId: card.id,
      });
      // Anti-X-ray: revealing a CPU card in the trick locks Undo so Human cannot rewind past it
      this.clearHeartsUndoStack();
      const justBrokeHearts = !heartsBrokenBefore && this.heartsState.heartsBroken;
      this.heartsJustBrokenThisBeat = justBrokeHearts;
      const hold =
        wasCompletingTrick && this.heartsState.currentTrick.length === 0
          ? this.buildCompletedTrickHoldFromLast(completingTrickNum)
          : undefined;
      if (hold) {
        this.activeCompletedTrickHold = hold;
        const winnerPlayer = this.heartsState.players[hold.winnerSeatIndex];
        const winnerShotMoon =
          Boolean(this.heartsState.moonShooterId) &&
          this.heartsState.moonShooterId === winnerPlayer?.id;
        if (winnerPlayer && !winnerPlayer.isHuman) {
          this.triggerPartnerReaction(
            winnerPlayer.id,
            !winnerShotMoon && hold.pointsInTrick > 0 ? 'caught_groan' : 'celebrate_nod',
            2100,
          );
        }
        if (hold.hasQueenOfSpades && !winnerShotMoon) {
          const queenPlay = hold.plays.find((p) => p.card.id === QUEEN_OF_SPADES_ID);
          const dumperPlayer = queenPlay
            ? this.heartsState.players.find((p) => p.id === queenPlay.playerId)
            : actor;
          this.pushDirectorBeat({
            kind: 'hearts_queen_drop',
            actorId: dumperPlayer?.id ?? actor.id,
            actorCompass: queenPlay?.compass ?? actorCompass,
            mascotId: dumperPlayer?.mascotId ?? winnerPlayer?.mascotId,
            targetId: winnerPlayer?.id,
            targetCompass: hold.winnerCompass,
            cards: queenPlay ? [queenPlay.card] : [card],
            pointsDelta: 13,
            intensity: 'dramatic',
            bystanderReactions: this.buildDramaticBystanderReactions(
              [dumperPlayer?.id ?? actor.id],
              'queen_drop',
              winnerPlayer?.id,
            ),
          });
          if (dumperPlayer?.isHuman) {
            if (winnerPlayer && !winnerPlayer.isHuman && winnerPlayer.mascotId) {
              this.banterEngine.recordQueenDump('human', winnerPlayer.id);
              const qCnt = this.recordSessionQueenDump('human', winnerPlayer.id, winnerPlayer.name);
              this.emitTableBanter(
                {
                  trigger: 'hearts_human_dumped_queen',
                  speakerId: winnerPlayer.id,
                  speakerMascot: winnerPlayer.mascotId,
                  targetName: this.playerName,
                  grudgeCount: qCnt,
                  ...this.buildHeartsTrickAttributionCtx(hold),
                },
                true,
                'caught_groan',
              );
            }
          } else if (dumperPlayer && !dumperPlayer.isHuman && dumperPlayer.mascotId) {
            if (hold.winnerId !== dumperPlayer.id) {
              const victimIsHuman = Boolean(winnerPlayer?.isHuman);
              this.triggerPartnerReaction(dumperPlayer.id, 'celebrate_nod', 2200);
              this.banterEngine.recordQueenDump(dumperPlayer.id, hold.winnerId);
              const qCnt = this.recordSessionQueenDump(
                dumperPlayer.id,
                hold.winnerId,
                winnerPlayer?.name ?? this.playerName,
              );
              this.emitTableBanter(
                {
                  trigger: victimIsHuman ? 'hearts_queen_dumped_on_human' : 'hearts_queen_dumped',
                  speakerId: dumperPlayer.id,
                  speakerMascot: dumperPlayer.mascotId,
                  targetPlayerId: winnerPlayer && !winnerPlayer.isHuman ? winnerPlayer.id : undefined,
                  targetMascot: winnerPlayer?.mascotId,
                  targetName: winnerPlayer?.name,
                  grudgeCount: qCnt,
                  maxLengthMode: !victimIsHuman ? 'air_pocket' : undefined,
                  ...this.buildHeartsTrickAttributionCtx(hold),
                },
                true,
                'confident_lean',
              );
            } else {
              const attr = this.buildHeartsTrickAttributionCtx(hold);
              const leadCpu =
                attr.trickLeadPlayerId && attr.trickLeadPlayerId !== dumperPlayer.id
                  ? this.heartsState.players.find(
                      (p) => !p.isHuman && p.id === attr.trickLeadPlayerId,
                    )
                  : undefined;
              this.emitTableBanter(
                {
                  trigger: 'hearts_ate_queen',
                  speakerId: dumperPlayer.id,
                  speakerMascot: dumperPlayer.mascotId,
                  targetPlayerId: leadCpu?.id,
                  targetMascot: leadCpu?.mascotId,
                  targetName: leadCpu?.name,
                  maxLengthMode: 'air_pocket',
                  ...attr,
                },
                true,
                'caught_groan',
              );
            }
          }
        } else if (
          hold.hasJackOfDiamonds &&
          this.heartsState.config.mode === 'jack_diamonds' &&
          !this.heartsState.moonShooterId
        ) {
          if (winnerPlayer && !winnerPlayer.isHuman && winnerPlayer.mascotId) {
            this.emitTableBanter(
              {
                trigger: 'hearts_jack_diamonds',
                speakerId: winnerPlayer.id,
                speakerMascot: winnerPlayer.mascotId,
              },
              true,
              'celebrate_nod',
            );
          } else if (actor.mascotId && !this.isRoundOrMatchOver()) {
            this.emitTableBanter(
              {
                trigger: 'losing_grumble',
                speakerId: actor.id,
                speakerMascot: actor.mascotId,
                targetName: winnerPlayer?.name,
              },
              true,
              'surprised_jolt',
            );
          }
          this.pushDirectorBeat({
            kind: 'big_score_or_book',
            actorId: winnerPlayer?.id,
            actorCompass: hold.winnerCompass,
            mascotId: winnerPlayer?.mascotId,
            pointsDelta: -10,
            intensity: 'normal',
          });
          if (winnerPlayer) {
            const jWho = winnerPlayer.isHuman ? this.playerName : shortPartnerName(winnerPlayer.name);
            this.emitCamaraderieBeat('hearts_jack_snag', {
              winnerId: winnerPlayer.id,
              durationMs: 1350,
            });
            this.setActiveRivalryArc(
              {
                kind: 'hearts_jack_snag',
                actorId: winnerPlayer.id,
                count: 10,
                label: `${jWho} snagged J♦ (-10)!`,
              },
              2600,
            );
          }
        } else if (justBrokeHearts && actor.mascotId) {
          if (
            !this.isRoundOrMatchOver() &&
            !this.willTrickTriggerHeartsMoonWatch(completingTrickNum, hold)
          ) {
            this.emitTableBanter(
              {
                trigger: 'hearts_broken',
                speakerId: actor.id,
                speakerMascot: actor.mascotId,
                maxLengthMode: 'air_pocket',
                priorityOverride: 'P1',
                ...this.buildHeartsTrickAttributionCtx(hold),
              },
              true,
              'surprised_jolt',
            );
          }
          this.pushDirectorBeat({
            kind: 'rival_play',
            actorId: actor.id,
            actorCompass,
            mascotId: actor.mascotId,
            cards: [card],
            intensity: 'normal',
          });
        } else {
          this.emitHeartsHeavyDumpBanterIfWarranted(hold, completingTrickNum);
          this.pushDirectorBeat({
            kind: 'rival_play',
            actorId: actor.id,
            actorCompass,
            mascotId: actor.mascotId,
            cards: [card],
            intensity: 'normal',
          });
        }
      } else if (card.id === QUEEN_OF_SPADES_ID && actor.mascotId) {
        this.triggerPartnerReaction(actor.id, 'confident_lean', 1800);
        const midHighSeatId = this.resolveCurrentHeartsTrickHighSeatId(this.heartsState);
        const midHighSeat = midHighSeatId
          ? this.heartsState.players.find((p) => p.id === midHighSeatId)
          : undefined;
        const midAttr = this.buildHeartsTrickAttributionCtx();
        if (midHighSeat && !midHighSeat.isHuman && midHighSeat.id !== actor.id && midHighSeat.mascotId) {
          this.triggerPartnerReaction(midHighSeat.id, 'surprised_jolt', 2100);
          this.emitTableBanter(
            {
              trigger: 'hearts_ate_queen',
              speakerId: midHighSeat.id,
              speakerMascot: midHighSeat.mascotId,
              targetPlayerId: actor.id,
              targetMascot: actor.mascotId,
              targetName: actor.name,
              maxLengthMode: 'air_pocket',
              ...midAttr,
            },
            true,
            'surprised_jolt',
          );
        } else if (midHighSeat?.isHuman) {
          this.emitTableBanter(
            {
              trigger: 'hearts_queen_dumped_on_human',
              speakerId: actor.id,
              speakerMascot: actor.mascotId,
              targetName: this.playerName,
              ...midAttr,
            },
            true,
            'confident_lean',
          );
        }
        this.pushDirectorBeat({
          kind: 'hearts_queen_drop',
          actorId: actor.id,
          actorCompass,
          mascotId: actor.mascotId,
          cards: [card],
          pointsDelta: midAttr.trickPenaltyPoints ?? 13,
          intensity: 'dramatic',
          bystanderReactions: this.buildDramaticBystanderReactions([actor.id], 'queen_drop'),
        });
      } else if (justBrokeHearts && actor.mascotId) {
        this.emitTableBanter(
          {
            trigger: 'hearts_broken',
            speakerId: actor.id,
            speakerMascot: actor.mascotId,
            maxLengthMode: 'air_pocket',
            priorityOverride: 'P1',
            ...this.buildHeartsTrickAttributionCtx(),
          },
          true,
          'surprised_jolt',
        );
        this.pushDirectorBeat({
          kind: 'rival_play',
          actorId: actor.id,
          actorCompass,
          mascotId: actor.mascotId,
          cards: [card],
          intensity: 'normal',
        });
      } else {
        this.pushDirectorBeat({
          kind: 'rival_play',
          actorId: actor.id,
          actorCompass,
          mascotId: actor.mascotId,
          cards: [card],
          intensity: 'normal',
        });
      }
      const cpuHeartsVictimId =
        (hold ? this.heartsState.players[hold.winnerSeatIndex]?.id : undefined) ??
        this.resolveCurrentHeartsTrickHighSeatId(this.heartsState);
      const queenUnplayedOnCpuLead =
        trickLenBeforeCpu === 0 &&
        card.suit === 'spades' &&
        card.rank >= 13 &&
        !this.heartsState.publicPlayedCards.some((c) => c.id === QUEEN_OF_SPADES_ID);
      if (card.id === QUEEN_OF_SPADES_ID) {
        this.emitMicroVictoryBeat({
          kind: 'hearts_qspade',
          actorId: actor.id,
          victimId: cpuHeartsVictimId,
          cards: [card],
          durationMs: 1000,
        });
        this.emitCamaraderieBeat('hearts_qspade', {
          actorId: actor.id,
          victimId: cpuHeartsVictimId,
          durationMs: 1500,
        });
      } else if (this.heartsJustBrokenThisBeat) {
        this.emitMicroVictoryBeat({
          kind: 'hearts_broken',
          actorId: actor.id,
          victimId: cpuHeartsVictimId,
          cards: [card],
          durationMs: 1000,
        });
        this.emitCamaraderieBeat('hearts_broken', {
          actorId: actor.id,
          victimId: cpuHeartsVictimId,
          durationMs: 1300,
        });
      } else if (queenUnplayedOnCpuLead) {
        this.emitCamaraderieBeat('hearts_queen_stalking', {
          actorId: actor.id,
          durationMs: 1350,
        });
        this.setActiveRivalryArc(
          {
            kind: 'hearts_queen_stalking',
            actorId: actor.id,
            count: 1,
            label: `${card.rank === 14 ? 'A♠' : 'K♠'} hunting the Queen`,
          },
          2400,
        );
      } else if (hold?.hasQueenOfSpades && !this.heartsState.moonShooterId) {
        const qp = hold.plays.find((p) => p.card.id === QUEEN_OF_SPADES_ID);
        this.emitCamaraderieBeat('hearts_qspade', {
          actorId: qp?.playerId ?? actor.id,
          victimId: this.heartsState.players[hold.winnerSeatIndex]?.id,
          durationMs: 1500,
        });
      }
      if (this.heartsState.moonShooterId) {
        this.emitCamaraderieBeat('hearts_moon', {
          winnerId: this.heartsState.moonShooterId,
          durationMs: 1600,
        });
      }
      this.recordHeartsPlayTelemetry(seat, actor, card, leadSuitBefore, completingTrickNum, hold);
      if (this.heartsState.moonShooterId) {
        const shooterIdx = Math.max(
          0,
          this.heartsState.players.findIndex((p) => p.id === this.heartsState!.moonShooterId),
        );
        const shooter = this.heartsState.players[shooterIdx];
        this.pushDirectorBeat({
          kind: 'shoot_the_moon',
          phase: 'post_reveal',
          actorId: shooter?.id,
          actorCompass: resolveSeatCompass(shooterIdx, 4),
          mascotId: shooter?.mascotId,
          pointsDelta: 26,
          intensity: 'dramatic',
          bystanderReactions: this.buildDramaticBystanderReactions(
            shooter ? [shooter.id] : [],
            'moon_threat',
          ),
        });
      }
      this.maybeEmitCrossGameStakesBeats();
      this.maybeEmitEndOfHandBanterAndBeat(wasRoundOver);
      const centerCardId = `hrt-trick-${seat}-${card.id}`;
      const hrtCpuAudio: AudioEventId[] = card.id === QUEEN_OF_SPADES_ID ? ['hook_call'] : [];
      return {
        audioEvents: this.drainBanterChimes(hrtCpuAudio),
        useSurfaceCardSlap: true,
        flight: { card, faceUp: true, from: { rivalId: actor.id }, to: 'discard' },
        flights: [
          {
            card,
            faceUp: true,
            startFaceUp: false,
            from: { rivalId: actor.id },
            to: { centerCardId },
            durationMs: 450,
            holdDestinationUntilLand: true,
          },
        ],
        directorBeats: this.drainDirectorBeats(),
        completedTrickHold: hold,
        preStepWakeMs: 260,
        recommendedDwellMs:
          hold?.recommendedDwellMs ??
          this.computeHumanizedStepDwellMs(
            card.id === QUEEN_OF_SPADES_ID ? 1580 : 1200,
            actor.mascotId,
            card.id === QUEEN_OF_SPADES_ID
              ? 0.92
              : this.heartsJustBrokenThisBeat
                ? 0.72
                : trickLenBeforeCpu === 0
                  ? 0.42
                  : 0.28,
            1080,
            1900,
          ),
      };
    }

    if (this.pokerState) {
      const prev = this.pokerState;
      const wasRoundOver = this.isRoundOrMatchOver();

      if (prev.phase === 'all_in_runout') {
        const next = applyPokerAction(prev, { type: 'ADVANCE_RUNOUT' });
        this.pokerState = next;
        const { chipTransfers, streetDeal } = this.buildPokerStepDiffEvents(prev, next);
        const audioEvents: AudioEventId[] = ['card_slide'];
        this.pushDirectorBeat({
          kind: 'poker_all_in_runout',
          phase: next.phase === 'all_in_runout' ? 'pre_reveal' : 'post_reveal',
          actorId: 'dealer',
          actorCompass: 'north',
          intensity: 'dramatic',
          label:
            next.street === 'flop'
              ? 'ALL-IN FLOP'
              : next.street === 'turn'
                ? 'ALL-IN TURN'
                : next.street === 'river'
                  ? 'ALL-IN RIVER'
                  : 'SHOWDOWN!',
        });
        this.syncPokerPostHandEffects(prev, next, audioEvents);
        this.maybeEmitEndOfHandBanterAndBeat(wasRoundOver);
        return {
          audioEvents: this.drainBanterChimes(audioEvents),
          directorBeats: this.drainDirectorBeats(),
          ...(chipTransfers.length > 0 ? { chipTransferEvents: chipTransfers } : {}),
          ...(streetDeal ? { streetDealEvent: streetDeal } : {}),
          recommendedDwellMs: 1250,
        };
      }

      if (prev.phase === 'betting' && prev.activeSeatIndex !== null) {
        const actor = prev.seats[prev.activeSeatIndex];
        if (!actor || actor.isHuman) return { audioEvents: [] };

        const actorIsTilted = (this.sessionPokerTiltedHandsBySeat.get(actor.id) ?? 0) > 0;
        const { state: next, decision } = stepPokerCpuTurn(prev, undefined, {
          isTilted: actorIsTilted,
        });
        this.pokerState = next;
        const { chipTransfers, streetDeal } = this.buildPokerStepDiffEvents(prev, next);

        const audioEvents: AudioEventId[] = [];
        let actionKey: PokerRivalActionKey = 'poker_check';
        let reactionPosture: PartnerDecisionPosture = 'confident_lean';

        switch (decision.action.type) {
          case 'FOLD':
            audioEvents.push('poker_muck_fold');
            actionKey = 'poker_fold';
            reactionPosture = 'caught_groan';
            break;
          case 'CHECK':
            audioEvents.push('poker_check_tap');
            actionKey =
              actor.mascotId === 'clover' && decision.timing.thinkMs >= 1100
                ? 'poker_peek'
                : 'poker_check';
            reactionPosture = 'idle';
            break;
          case 'CALL':
            audioEvents.push('chip_bet_single');
            actionKey =
              actor.mascotId === 'clover' && decision.timing.thinkMs >= 1200
                ? 'poker_peek'
                : 'poker_bet';
            reactionPosture = 'confident_lean';
            break;
          case 'BET':
          case 'RAISE':
            audioEvents.push('chip_stack_push');
            actionKey = 'poker_bet';
            reactionPosture = 'confident_lean';
            break;
          case 'ALL_IN':
            audioEvents.push('chip_all_in_shove');
            actionKey = 'poker_bet';
            reactionPosture = 'surprised_jolt';
            break;
        }

        const rivalAction = this.setRivalActionBeat(
          actor.id,
          actor.compass,
          actionKey,
          decision.action.type === 'ALL_IN' ? 1200 : 880,
        );
        this.triggerPartnerReaction(actor.id, reactionPosture, 1450);

        const lastEv = next.history[next.history.length - 1];
        if (lastEv) {
          this.recordHandBroadcastBeat({
            turn: next.history.length,
            actorId: actor.id,
            actorName: actor.name,
            kind: lastEv.kind,
            pointsDelta: lastEv.amountChips,
            summary: lastEv.message,
          });
        }

        const actorCompass = resolveSeatCompass(
          actor.seatIndex,
          next.seats.length as 2 | 3 | 4 | 5 | 6,
        );
        const bb = Math.max(1, next.config.bigBlind);
        const actedAmount = lastEv?.amountChips ?? 0;

        // 6-Max Living Camaraderie, Rivalry Arcs & Mid-Hand Species Table Talk (strictly public-only!)
        if (decision.action.type === 'ALL_IN' || next.phase === 'all_in_runout') {
          this.emitCamaraderieBeat('poker_all_in', {
            winnerId: actor.id,
            durationMs: 1550,
          });
          this.setActiveRivalryArc(
            {
              kind: 'poker_all_in_clash',
              actorId: actor.id,
              count: 1,
              label: `${shortPartnerName(actor.name)} ALL-IN • Pot ${formatChipUsd(next.potChips)}`,
            },
            2600,
          );
        } else if (
          (decision.action.type === 'RAISE' && next.streetRaiseCount >= 2) ||
          ((decision.action.type === 'BET' || decision.action.type === 'RAISE') &&
            actedAmount >= bb * 4)
        ) {
          this.emitCamaraderieBeat('poker_big_raise', {
            actorId: actor.id,
            durationMs: 1350,
          });
          if (prev.lastFullRaiseSeatId === 'human') {
            const pairKey = `${actor.id}:human`;
            const cnt = (this.sessionPokerThreeBetPairs.get(pairKey) ?? 0) + 1;
            this.sessionPokerThreeBetPairs.set(pairKey, cnt);
            this.setActiveRivalryArc(
              {
                kind: 'poker_three_bet_war',
                actorId: actor.id,
                targetId: 'human',
                count: cnt,
                label: `3-Bet Feud: ${shortPartnerName(actor.name)} vs You`,
              },
              2500,
            );
          }
        }

        if (next.phase === 'all_in_runout') {
          this.pushDirectorBeat({
            kind: 'poker_all_in_runout',
            phase: 'pre_reveal',
            actorId: actor.id,
            actorCompass,
            mascotId: actor.mascotId,
            intensity: 'dramatic',
            label: 'ALL-IN RUNOUT!',
          });
          if (actor.mascotId) {
            this.emitTableBanter(
              {
                trigger: 'poker_all_in_sweat',
                speakerId: actor.id,
                speakerMascot: actor.mascotId,
                targetPlayerId: 'human',
                targetName: this.playerName,
              },
              true,
              'confident_lean',
            );
          }
        } else if (
          next.phase === 'betting' &&
          next.activeSeatIndex === 0 &&
          next.currentBet - next.seats[0].streetBet >= bb * 4
        ) {
          this.pushDirectorBeat({
            kind: 'poker_hero_tank',
            phase: 'pre_reveal',
            actorId: actor.id,
            actorCompass,
            mascotId: actor.mascotId,
            intensity: 'dramatic',
            label: 'TOUGH DECISION',
          });
        } else if (
          next.street === 'river' &&
          (decision.action.type === 'BET' ||
            decision.action.type === 'RAISE' ||
            decision.action.type === 'ALL_IN')
        ) {
          this.pushDirectorBeat({
            kind: 'poker_river_sweat',
            phase: 'pre_reveal',
            actorId: actor.id,
            actorCompass,
            mascotId: actor.mascotId,
            intensity: 'dramatic',
            label: 'RIVER PRESSURE',
          });
        }

        // High-drama mid-hand Poker species quips + 6-Max Bot-vs-Bot Cross-Talk (zero routine-fold spam; public-only!)
        if (actor.mascotId && next.phase === 'betting') {
          const humanFolded = Boolean(next.seats[0]?.folded || next.seats[0]?.eliminated);
          const recentAggEv = [...prev.history]
            .reverse()
            .find(
              (ev) =>
                ev.street === prev.street &&
                ev.actorId !== actor.id &&
                (ev.kind === 'bet' || ev.kind === 'raise' || ev.kind === 'all_in'),
            );
          const aggSeat = recentAggEv
            ? prev.seats.find((s) => s.id === recentAggEv.actorId)
            : prev.lastFullRaiseSeatId && prev.lastFullRaiseSeatId !== actor.id
              ? prev.seats.find((s) => s.id === prev.lastFullRaiseSeatId)
              : undefined;
          const fallbackRivalTarget = humanFolded
            ? next.seats.find(
                (s) => !s.isHuman && s.id !== actor.id && !s.folded && !s.eliminated && s.mascotId,
              )
            : undefined;
          const opposingBot =
            aggSeat && !aggSeat.isHuman && aggSeat.mascotId
              ? aggSeat
              : fallbackRivalTarget;

          let quipKind: PokerTableActionQuipKind | null = null;
          if (decision.action.type === 'ALL_IN') {
            quipKind = 'all_in_shove';
          } else if (
            prev.street === 'river' &&
            (decision.action.type === 'BET' || decision.action.type === 'RAISE')
          ) {
            quipKind = 'river_bet';
          } else if (
            decision.action.type === 'RAISE' &&
            (next.streetRaiseCount >= 2 || actedAmount >= bb * (opposingBot ? 2 : 3))
          ) {
            quipKind = 'big_raise';
          } else if (
            decision.action.type === 'CALL' &&
            actedAmount >= bb * (opposingBot && humanFolded ? 2 : 4)
          ) {
            quipKind = 'bold_call';
          } else if (
            decision.action.type === 'FOLD' &&
            prev.street !== 'preflop' &&
            prev.currentBet >= bb * 3
          ) {
            quipKind = 'tough_fold';
          }
          if (quipKind) {
            this.banterSeedCounter = (this.banterSeedCounter + 29) >>> 0;
            const useBotVsBot =
              Boolean(opposingBot?.mascotId) &&
              (humanFolded ||
                (aggSeat !== undefined && !aggSeat.isHuman) ||
                next.streetRaiseCount >= 2);
            let overrideLine: string;
            let targetPlayerId = 'human';
            let targetName = this.playerName;
            if (useBotVsBot && opposingBot?.mascotId) {
              const botActionKind: PokerBotVsBotActionKind =
                quipKind === 'all_in_shove'
                  ? 'all_in_at_bot'
                  : quipKind === 'bold_call'
                    ? 'call_bot'
                    : quipKind === 'tough_fold'
                      ? 'fold_to_bot'
                      : 'raise_at_bot';
              overrideLine = buildPokerBotVsBotQuip(
                actor.mascotId,
                opposingBot.mascotId,
                botActionKind,
                this.banterSeedCounter,
              );
              targetPlayerId = opposingBot.id;
              targetName = opposingBot.name;
            } else if (
              actorIsTilted &&
              (decision.action.type === 'CALL' ||
                decision.action.type === 'RAISE' ||
                decision.action.type === 'BET')
            ) {
              overrideLine = buildPokerTiltCallbackQuip(
                actor.mascotId,
                this.playerName,
                decision.action.type === 'CALL' ? 'tilted_call' : 'tilted_raise',
              );
            } else {
              overrideLine = buildPokerTableActionQuip(
                actor.mascotId,
                quipKind,
                this.banterSeedCounter,
              );
            }
            this.emitTableBanter(
              {
                trigger: quipKind === 'all_in_shove' ? 'poker_all_in_sweat' : 'opening_deal',
                speakerId: actor.id,
                speakerMascot: actor.mascotId,
                targetPlayerId,
                targetName,
                overrideHeadline: overrideLine,
              },
              quipKind === 'all_in_shove' || quipKind === 'river_bet' || actorIsTilted || useBotVsBot,
              reactionPosture,
            );
          }
        }

        this.syncPokerPostHandEffects(prev, next, audioEvents);
        this.maybeEmitEndOfHandBanterAndBeat(wasRoundOver);

        const isSixMaxFlow = next.seats.length >= 4;
        const pokerLeverage =
          decision.action.type === 'ALL_IN'
            ? 0.95
            : prev.street === 'river' && (decision.action.type === 'BET' || decision.action.type === 'RAISE' || decision.action.type === 'CALL')
              ? 0.82
              : decision.action.type === 'RAISE' && next.streetRaiseCount >= 2
                ? 0.78
                : decision.action.type === 'FOLD'
                  ? 0.12
                  : decision.action.type === 'CHECK'
                    ? 0.22
                    : 0.45;
        const basePokerDwell =
          decision.action.type === 'ALL_IN'
            ? 1180
            : decision.action.type === 'FOLD'
              ? isSixMaxFlow
                ? 370
                : 520
              : decision.action.type === 'CHECK' || decision.action.type === 'CALL'
                ? isSixMaxFlow
                  ? 490
                  : 720
                : isSixMaxFlow
                  ? 640
                  : 840;
        return {
          audioEvents: this.drainBanterChimes(audioEvents),
          directorBeats: this.drainDirectorBeats(),
          rivalAction,
          ...(chipTransfers.length > 0 ? { chipTransferEvents: chipTransfers } : {}),
          ...(streetDeal ? { streetDealEvent: streetDeal } : {}),
          preStepWakeMs: isSixMaxFlow ? 140 : 220,
          recommendedDwellMs: this.computeHumanizedStepDwellMs(
            basePokerDwell,
            actor.mascotId,
            pokerLeverage,
            isSixMaxFlow && decision.action.type === 'FOLD' ? 310 : 420,
            decision.action.type === 'ALL_IN' ? 1480 : isSixMaxFlow ? 1120 : 1260,
          ),
        };
      }
    }

    if (this.blackjackState) {
      const prev = this.blackjackState;
      const wasRoundOver = this.isRoundOrMatchOver();

      if (prev.phase === 'insurance_offer' && prev.activeActorId !== 'human') {
        const { state: next } = resolveTablemateInsuranceOffers(prev);
        this.blackjackState = next;
        const { chipTransfers, shoeDealCount } = this.buildBlackjackStepDiffEvents(prev, next);
        const audioEvents: AudioEventId[] = ['poker_check_tap'];
        if (next.phase === 'dealer_peek') {
          this.pushDirectorBeat({
            kind: 'blackjack_dealer_peek_suspense',
            phase: 'pre_reveal',
            actorId: 'dealer',
            actorCompass: 'north',
            intensity: 'dramatic',
            label: 'DEALER PEEKING',
          });
        }
        this.syncBlackjackPostActionEffects(prev, next, audioEvents);
        this.maybeEmitEndOfHandBanterAndBeat(wasRoundOver);
        return {
          audioEvents: this.drainBanterChimes(audioEvents),
          directorBeats: this.drainDirectorBeats(),
          ...(chipTransfers.length > 0 ? { chipTransferEvents: chipTransfers } : {}),
          ...(shoeDealCount > 0 ? { blackjackShoeDealCount: shoeDealCount } : {}),
          recommendedDwellMs: 760,
        };
      }

      if (prev.phase === 'dealer_peek') {
        const next = applyBlackjackAction(prev, { type: 'RESOLVE_DEALER_PEEK' });
        this.blackjackState = next;
        const { chipTransfers, shoeDealCount } = this.buildBlackjackStepDiffEvents(prev, next);
        const audioEvents: AudioEventId[] =
          next.dealerPeekBeat === 'dealer_blackjack_reveal'
            ? ['blackjack_shoe_slide']
            : ['poker_check_tap'];
        this.pushDirectorBeat({
          kind: 'blackjack_dealer_peek_suspense',
          phase: 'post_reveal',
          actorId: 'dealer',
          actorCompass: 'north',
          intensity: next.dealerPeekBeat === 'dealer_blackjack_reveal' ? 'dramatic' : 'normal',
          label:
            next.dealerPeekBeat === 'dealer_blackjack_reveal' ? 'DEALER BLACKJACK!' : 'NO BLACKJACK',
        });
        this.syncBlackjackPostActionEffects(prev, next, audioEvents);
        this.maybeEmitEndOfHandBanterAndBeat(wasRoundOver);
        return {
          audioEvents: this.drainBanterChimes(audioEvents),
          directorBeats: this.drainDirectorBeats(),
          ...(chipTransfers.length > 0 ? { chipTransferEvents: chipTransfers } : {}),
          ...(shoeDealCount > 0 ? { blackjackShoeDealCount: shoeDealCount } : {}),
          recommendedDwellMs: next.dealerPeekBeat === 'dealer_blackjack_reveal' ? 1280 : 680,
        };
      }

      if (prev.phase === 'tablemate_turn') {
        const actingTm = prev.tablemates.find((t) => t.seatId === prev.activeActorId);
        const stepped = stepBlackjackTablemate(prev);
        if (!stepped) return { audioEvents: [] };
        const { state: next, decision } = stepped;
        this.blackjackState = next;
        const { chipTransfers, shoeDealCount } = this.buildBlackjackStepDiffEvents(prev, next);

        const audioEvents: AudioEventId[] = [];
        let actionKey: PokerRivalActionKey = 'poker_peek';
        if (decision.action.type === 'DOUBLE' || decision.action.type === 'SPLIT') {
          audioEvents.push('chip_stack_push', 'blackjack_shoe_slide');
          actionKey = 'poker_bet';
        } else if (decision.action.type === 'HIT') {
          audioEvents.push('blackjack_shoe_slide');
          actionKey = 'poker_peek';
        } else if (decision.action.type === 'SURRENDER') {
          audioEvents.push('poker_muck_fold');
          actionKey = 'poker_fold';
        } else {
          audioEvents.push('poker_check_tap');
          actionKey = 'poker_check';
        }

        const rivalAction = actingTm
          ? this.setRivalActionBeat(actingTm.seatId, actingTm.compass, actionKey, 860)
          : undefined;

        if (actingTm) {
          this.emitTableBanter(
            {
              trigger: decision.banterTrigger ?? 'opening_deal',
              speakerId: actingTm.seatId,
              speakerMascot: actingTm.mascotId,
              targetPlayerId: 'human',
              targetName: this.playerName,
              overrideHeadline: decision.quip,
            },
            Boolean(decision.banterTrigger),
            decision.reactionMood === 'groan'
              ? 'caught_groan'
              : decision.reactionMood === 'cheer'
                ? 'celebrate_nod'
                : 'speaking',
          );
        }

        this.syncBlackjackPostActionEffects(prev, next, audioEvents);
        this.maybeEmitEndOfHandBanterAndBeat(wasRoundOver);

        const bjBaseDwell =
          decision.action.type === 'DOUBLE' || decision.action.type === 'SPLIT'
            ? 980
            : decision.action.type === 'HIT'
              ? 760
              : 660;
        const bjLeverage =
          decision.action.type === 'DOUBLE' || decision.action.type === 'SPLIT'
            ? 0.82
            : decision.action.type === 'SURRENDER'
              ? 0.72
              : decision.action.type === 'HIT'
                ? 0.50
                : 0.22;
        return {
          audioEvents: this.drainBanterChimes(audioEvents),
          directorBeats: this.drainDirectorBeats(),
          rivalAction,
          ...(chipTransfers.length > 0 ? { chipTransferEvents: chipTransfers } : {}),
          ...(shoeDealCount > 0 ? { blackjackShoeDealCount: shoeDealCount } : {}),
          preStepWakeMs: 220,
          recommendedDwellMs: this.computeHumanizedStepDwellMs(
            bjBaseDwell,
            actingTm?.mascotId,
            bjLeverage,
            540,
            1240,
          ),
        };
      }
    }

    return { audioEvents: [] };
  }

  /**
   * Fail-safe CPU turn recovery: guarantees forward state progression without throwing if a CPU turn
   * ever stalls, throws, or gets interrupted by a timer drop.
   */
  public recoverStuckCpuTurnFallback(): StepExecutionResult {
    this.beginActionStep();
    this.clearRejection();
    this.activeDeliberation = null;
    this.oldMaidProwl = null;
    this.pendingOldMaidCpuPick = null;
    if (this.pendingBlackjackDoubleReveal) {
      const revealed = this.blackjackRevealDoubleCard();
      if (revealed) return revealed;
    }
    if (!this.isCpuTurn()) {
      return { audioEvents: [] };
    }

    const snapshotCpuProgressKey = (): string => {
      if (this.goFishSession) {
        const s = this.goFishSession.getState();
        return `gf:${s.phase}:${s.activePlayerIndex}:${s.turnNumber}:${s.history.length}:${s.pond.length}`;
      }
      if (this.crazyState) {
        const s = this.crazyState;
        return `c8:${s.phase}:${s.activePlayerIndex}:${s.turnNumber}:${s.history.length}:${Boolean(s.hasDrawnThisTurn)}`;
      }
      if (this.oldMaidState) {
        const s = this.oldMaidState;
        return `om:${s.phase}:${s.activePlayerIndex}:${s.turnNumber}:${s.history.length}`;
      }
      if (this.ginState) {
        const s = this.ginState;
        return `gin:${s.phase}:${s.activePlayerIndex}:${s.turnNumber}:${s.history.length}`;
      }
      if (this.heartsState) {
        const s = this.heartsState;
        return `hrt:${s.phase}:${s.activePlayerIndex}:${s.trickNumber}:${s.currentTrick.length}:${s.history.length}`;
      }
      if (this.pokerState) {
        const s = this.pokerState;
        return `pk:${s.phase}:${s.street}:${s.activeSeatIndex}:${s.history.length}`;
      }
      if (this.blackjackState) {
        const s = this.blackjackState;
        return `bj:${s.phase}:${s.activeActorId}:${s.history.length}`;
      }
      return 'idle';
    };

    const beforeKey = snapshotCpuProgressKey();
    try {
      const normalRes = this.stepCpuTurn({ splitLiveBeats: false });
      if (snapshotCpuProgressKey() !== beforeKey) {
        return normalRes;
      }
    } catch {
      this.pendingBanterChimes = [];
      this.pendingDirectorBeats = [];
      // Proceed to deterministic engine-level fallback below
    }

    // Clear ALL stale ephemeral states unconditionally upon entering deterministic fallback recovery
    this.activeDeliberation = null;
    this.activeGoFishHandoverBeat = null;
    this.activeCrazyEightsRecycleBeat = null;
    this.activeOldMaidHoverTension = null;
    this.activeFeltGhostSlip = null;

    if (this.goFishSession) {
      const step = this.goFishSession.recoverStuckCpuTurn();
      const postSt = this.goFishSession.getState();
      if (this.isStrictAntiXRayMode() || this.isRoundOrMatchOver()) {
        this.goFishStrictUndoLocked = true;
        this.goFishBroadcastUndoStack = [];
      }
      this.syncGoFishSelections();
      this.recordGoFishStepTelemetry(step.newEvents, postSt);
      this.invalidatePostHandSummaryAndSyncGinShowdown();
      return { audioEvents: [], useSurfaceCardSlide: true, recommendedDwellMs: 540 };
    }

    if (
      this.crazyState &&
      (this.crazyState.phase === 'playing' || this.crazyState.phase === 'choosing_wild_suit')
    ) {
      const actor = this.crazyState.players[this.crazyState.activePlayerIndex];
      if (actor && !actor.isHuman) {
        if (this.crazyState.phase === 'choosing_wild_suit') {
          const fallbackSuit: Suit = actor.hand[0]?.suit ?? 'spades';
          const wildCard =
            this.crazyState.pendingWildCard ??
            this.crazyState.discardPile[this.crazyState.discardPile.length - 1];
          this.crazyState = applyCrazyEightsAction(this.crazyState, {
            type: 'CHOOSE_WILD_SUIT',
            actorId: actor.id,
            suit: fallbackSuit,
          });
          this.recordHandBroadcastBeat({
            turn: this.crazyState.turnNumber,
            actorId: actor.id,
            actorName: actor.name,
            kind: 'wild_suit',
            cards: wildCard ? [wildCard] : undefined,
            summary: `${shortPartnerName(actor.name)} called ${getSuitSymbol(fallbackSuit)}`,
          });
        } else {
          const playable = actor.hand.filter((c) => isCrazyEightsCardPlayable(this.crazyState!, c));
          if (playable.length > 0) {
            const card = playable[0];
            this.crazyState = applyCrazyEightsAction(this.crazyState, {
              type: 'PLAY_CARD',
              actorId: actor.id,
              cardId: card.id,
              chosenSuit: card.rank === 8 ? card.suit : undefined,
            });
            const postActor = this.crazyState.players.find((p) => p.id === actor.id);
            const wonHand =
              Boolean(postActor && postActor.hand.length === 0) || this.isRoundOrMatchOver();
            this.recordHandBroadcastBeat({
              turn: this.crazyState.turnNumber,
              actorId: actor.id,
              actorName: actor.name,
              kind: wonHand ? 'hand_win' : card.rank === 8 ? 'wild_suit' : 'play_card',
              cards: [card],
              summary: wonHand
                ? `${shortPartnerName(actor.name)} cleared the hand with ${formatCardBadge(card)}`
                : `${shortPartnerName(actor.name)} played ${formatCardBadge(card)}`,
            });
          } else if (this.crazyState.hasDrawnThisTurn) {
            this.crazyState = applyCrazyEightsAction(this.crazyState, {
              type: 'PASS_AFTER_DRAW',
              actorId: actor.id,
            });
            this.recordHandBroadcastBeat({
              turn: this.crazyState.turnNumber,
              actorId: actor.id,
              actorName: actor.name,
              kind: 'pass',
              summary: `${shortPartnerName(actor.name)} passed`,
            });
          } else {
            const prevHandLen = actor.hand.length;
            this.crazyState = applyCrazyEightsAction(this.crazyState, {
              type: 'DRAW',
              actorId: actor.id,
            });
            const postActor = this.crazyState.players.find((p) => p.id === actor.id);
            const drawnCount = Math.max(1, (postActor?.hand.length ?? prevHandLen) - prevHandLen);
            this.recordHandBroadcastBeat({
              turn: this.crazyState.turnNumber,
              actorId: actor.id,
              actorName: actor.name,
              kind: 'draw_card',
              pointsDelta: drawnCount,
              summary: `${shortPartnerName(actor.name)} drew ${drawnCount}`,
            });
          }
        }
        if (this.isStrictAntiXRayMode() || this.isRoundOrMatchOver()) {
          this.clearCrazyUndoStack();
        }
        this.invalidatePostHandSummaryAndSyncGinShowdown();
        return { audioEvents: [], useSurfaceCardSlide: true, recommendedDwellMs: 540 };
      }
    }

    if (this.oldMaidState && this.oldMaidState.phase === 'playing') {
      const actorSeatIdx = this.oldMaidState.activePlayerIndex;
      const actor = this.oldMaidState.players[actorSeatIdx];
      if (actor && !actor.isHuman) {
        const actorWasSafe = actor.isSafe;
        const donorIdx = getDonorIndex(this.oldMaidState.players, actorSeatIdx);
        const donor = donorIdx >= 0 ? this.oldMaidState.players[donorIdx] : undefined;
        const pickedCard = donor?.hand[0];
        const prevPairs = this.oldMaidState.pairStacks.length;
        this.oldMaidState = applyOldMaidAction(this.oldMaidState, {
          type: 'PICK_SLOT',
          actorId: actor.id,
          slotIndex: 0,
        });
        const newPairs = this.oldMaidState.pairStacks.slice(prevPairs);
        const madePair = newPairs.length > 0;
        const actorAfter = this.oldMaidState.players[actorSeatIdx];
        const actorEscapedSafe = !actorWasSafe && Boolean(actorAfter?.isSafe);
        const isTerminalActorLoss =
          (this.oldMaidState.phase === 'hand_over' || this.oldMaidState.phase === 'match_over') &&
          this.oldMaidState.oldMaidLoserId === actor.id;
        const terminalActorMaidCard = isTerminalActorLoss
          ? actorAfter?.hand[0] ?? pickedCard
          : undefined;
        const terminalFallbackLoser =
          (this.oldMaidState.phase === 'hand_over' || this.oldMaidState.phase === 'match_over') &&
          this.oldMaidState.oldMaidLoserId
            ? this.oldMaidState.players.find((p) => p.id === this.oldMaidState!.oldMaidLoserId)
            : undefined;
        const terminalFallbackCard = terminalFallbackLoser
          ? terminalFallbackLoser.hand.find((c) => c.rank === 12) ??
            terminalFallbackLoser.hand[0] ??
            terminalActorMaidCard ??
            pickedCard
          : undefined;
        const pulledQueen =
          this.oldMaidState.config.mode === 'tell_hunter'
            ? pickedCard?.id === OLD_MAID_CARD_ID
            : Boolean(pickedCard && pickedCard.rank === 12 && !madePair);
        this.recordHandBroadcastBeat({
          turn: this.oldMaidState.turnNumber,
          actorId: terminalFallbackLoser ? terminalFallbackLoser.id : actor.id,
          actorName: terminalFallbackLoser ? terminalFallbackLoser.name : actor.name,
          victimId: terminalFallbackLoser
            ? terminalFallbackLoser.id
            : pulledQueen
              ? donor?.id
              : undefined,
          victimName: terminalFallbackLoser
            ? terminalFallbackLoser.name
            : pulledQueen
              ? donor?.name
              : undefined,
          kind: terminalFallbackLoser
            ? 'old_maid_caught'
            : pulledQueen
              ? 'blind_pick'
              : actorEscapedSafe
                ? 'player_safe'
                : madePair
                  ? 'pick_pair'
                  : 'pick_no_pair',
          cards: terminalFallbackLoser
            ? terminalFallbackCard
              ? [{ ...terminalFallbackCard }]
              : undefined
            : madePair
              ? [...newPairs[0].cards]
              : pickedCard
                ? [pickedCard]
                : undefined,
          summary: terminalFallbackLoser
            ? `${terminalFallbackLoser.isHuman ? this.playerName : shortPartnerName(terminalFallbackLoser.name)} stuck with the Old Maid`
            : actorEscapedSafe
              ? `${shortPartnerName(actor.name)} paired out safe`
              : madePair
                ? `${shortPartnerName(actor.name)} paired ${getRankPluralLabel(newPairs[0].rank)}`
                : `${shortPartnerName(actor.name)} drew from ${shortPartnerName(donor?.name ?? 'neighbor')}`,
        });
        this.recordOldMaidBluffIfPresent();
        if (this.isStrictAntiXRayMode() || this.isRoundOrMatchOver()) {
          this.clearOldMaidUndoStack();
        }
        this.invalidatePostHandSummaryAndSyncGinShowdown();
        return { audioEvents: [], useSurfaceCardSlide: true, recommendedDwellMs: 540 };
      }
    }

    if (this.ginState && (this.ginState.phase === 'drawing' || this.ginState.phase === 'discarding')) {
      const actor = this.ginState.players[this.ginState.activePlayerIndex];
      if (actor && !actor.isHuman) {
        if (this.ginState.phase === 'drawing') {
          const fallbackDrawType =
            this.ginState.firstUpcardPhase === 'non_dealer_option' ||
            this.ginState.firstUpcardPhase === 'dealer_option'
              ? 'PASS_UPCARD'
              : 'DRAW_STOCK';
          this.ginState = applyGinRummyAction(this.ginState, {
            type: fallbackDrawType,
            actorId: actor.id,
          });
          const isWallDraw = this.ginState.showdown?.outcome === 'wall_draw';
          this.recordHandBroadcastBeat({
            turn: this.ginState.turnNumber,
            actorId: actor.id,
            actorName: actor.name,
            kind: isWallDraw
              ? 'wall_draw'
              : fallbackDrawType === 'PASS_UPCARD'
                ? 'pass_upcard'
                : 'draw_stock',
            summary: isWallDraw
              ? 'Stock reached the wall — draw hand'
              : fallbackDrawType === 'PASS_UPCARD'
                ? `${shortPartnerName(actor.name)} passed upcard`
                : `${shortPartnerName(actor.name)} drew from Stock`,
          });
        } else {
          const legalDiscard =
            actor.hand.find((c) => c.id !== this.ginState!.justPickedDiscardId) ?? actor.hand[0];
          if (legalDiscard) {
            this.ginState = applyGinRummyAction(this.ginState, {
              type: 'DISCARD',
              actorId: actor.id,
              cardId: legalDiscard.id,
            });
            const isWallDraw = this.ginState.showdown?.outcome === 'wall_draw';
            this.recordHandBroadcastBeat({
              turn: this.ginState.turnNumber,
              actorId: actor.id,
              actorName: actor.name,
              kind: isWallDraw ? 'wall_draw' : 'discard',
              cards: [legalDiscard],
              summary: isWallDraw
                ? 'Stock reached the wall — draw hand'
                : `${shortPartnerName(actor.name)} discarded ${formatCardBadge(legalDiscard)}`,
            });
          }
        }
        if (this.isStrictAntiXRayMode() || this.isRoundOrMatchOver()) {
          this.clearGinUndoStack();
        }
        this.invalidatePostHandSummaryAndSyncGinShowdown();
        return { audioEvents: [], useSurfaceCardSlide: true, recommendedDwellMs: 540 };
      }
    }

    if (this.heartsState && this.heartsState.phase === 'playing') {
      const seat = this.heartsState.activePlayerIndex;
      const actor = this.heartsState.players[seat];
      if (actor && !actor.isHuman) {
        const legal = getLegalHeartsCards(this.heartsState, seat);
        const card = legal[0] ?? actor.hand[0];
        if (card) {
          const heartsBrokenBefore = this.heartsState.heartsBroken;
          this.heartsJustBrokenThisBeat = false;
          const trickLenBeforeCpu = this.heartsState.currentTrick.length;
          const leadSuitBefore = this.heartsState.currentTrick[0]?.card.suit;
          const wasCompletingTrick = trickLenBeforeCpu === 3;
          const completingTrickNum = this.heartsState.trickNumber;
          this.heartsState = applyHeartsAction(this.heartsState, {
            type: 'PLAY_CARD',
            actorId: actor.id,
            cardId: card.id,
          });
          this.heartsJustBrokenThisBeat = !heartsBrokenBefore && this.heartsState.heartsBroken;
          this.clearHeartsUndoStack();
          const hold =
            wasCompletingTrick && this.heartsState.currentTrick.length === 0
              ? this.buildCompletedTrickHoldFromLast(completingTrickNum)
              : undefined;
          if (hold) {
            this.activeCompletedTrickHold = hold;
          }
          const cpuHeartsVictimId =
        (hold ? this.heartsState.players[hold.winnerSeatIndex]?.id : undefined) ??
        this.resolveCurrentHeartsTrickHighSeatId(this.heartsState);
      const queenUnplayedOnCpuLead =
        trickLenBeforeCpu === 0 &&
        card.suit === 'spades' &&
        card.rank >= 13 &&
        !this.heartsState.publicPlayedCards.some((c) => c.id === QUEEN_OF_SPADES_ID);
      if (card.id === QUEEN_OF_SPADES_ID) {
        this.emitMicroVictoryBeat({
          kind: 'hearts_qspade',
          actorId: actor.id,
          victimId: cpuHeartsVictimId,
          cards: [card],
          durationMs: 1000,
        });
        this.emitCamaraderieBeat('hearts_qspade', {
          actorId: actor.id,
          victimId: cpuHeartsVictimId,
          durationMs: 1500,
        });
      } else if (this.heartsJustBrokenThisBeat) {
        this.emitMicroVictoryBeat({
          kind: 'hearts_broken',
          actorId: actor.id,
          victimId: cpuHeartsVictimId,
          cards: [card],
          durationMs: 1000,
        });
        this.emitCamaraderieBeat('hearts_broken', {
          actorId: actor.id,
          victimId: cpuHeartsVictimId,
          durationMs: 1300,
        });
      } else if (queenUnplayedOnCpuLead) {
        this.emitCamaraderieBeat('hearts_queen_stalking', {
          actorId: actor.id,
          durationMs: 1350,
        });
        this.setActiveRivalryArc(
          {
            kind: 'hearts_queen_stalking',
            actorId: actor.id,
            count: 1,
            label: `${card.rank === 14 ? 'A♠' : 'K♠'} hunting the Queen`,
          },
          2400,
        );
      } else if (hold?.hasQueenOfSpades && !this.heartsState.moonShooterId) {
        const qp = hold.plays.find((p) => p.card.id === QUEEN_OF_SPADES_ID);
        this.emitCamaraderieBeat('hearts_qspade', {
          actorId: qp?.playerId ?? actor.id,
          victimId: this.heartsState.players[hold.winnerSeatIndex]?.id,
          durationMs: 1500,
        });
      }
      if (this.heartsState.moonShooterId) {
        this.emitCamaraderieBeat('hearts_moon', {
          winnerId: this.heartsState.moonShooterId,
          durationMs: 1600,
        });
      }
      this.recordHeartsPlayTelemetry(seat, actor, card, leadSuitBefore, completingTrickNum, hold);
          this.invalidatePostHandSummaryAndSyncGinShowdown();
        }
        return { audioEvents: [], useSurfaceCardSlap: true, recommendedDwellMs: 540 };
      }
    }

    if (this.pokerState) {
      if (this.pokerState.phase === 'all_in_runout') {
        this.pokerState = applyPokerAction(this.pokerState, { type: 'ADVANCE_RUNOUT' });
        return { audioEvents: ['card_slide'], recommendedDwellMs: 650 };
      }
      if (this.pokerState.phase === 'betting' && this.pokerState.activeSeatIndex !== null) {
        const actor = this.pokerState.seats[this.pokerState.activeSeatIndex];
        if (actor && !actor.isHuman) {
          const legal = getPokerLegalActions(this.pokerState, this.pokerState.activeSeatIndex);
          this.pokerState = applyPokerAction(
            this.pokerState,
            legal.canCheck
              ? { type: 'CHECK', actorId: actor.id }
              : { type: 'FOLD', actorId: actor.id },
          );
          return {
            audioEvents: [legal.canCheck ? 'poker_check_tap' : 'poker_muck_fold'],
            recommendedDwellMs: 540,
          };
        }
      }
    }

    if (this.blackjackState) {
      if (this.blackjackState.phase === 'dealer_peek') {
        this.blackjackState = applyBlackjackAction(this.blackjackState, {
          type: 'RESOLVE_DEALER_PEEK',
        });
        return { audioEvents: ['poker_check_tap'], recommendedDwellMs: 540 };
      }
      if (
        this.blackjackState.phase === 'insurance_offer' &&
        this.blackjackState.activeActorId !== 'human'
      ) {
        this.blackjackState = resolveTablemateInsuranceOffers(this.blackjackState).state;
        return { audioEvents: ['poker_check_tap'], recommendedDwellMs: 540 };
      }
      if (this.blackjackState.phase === 'tablemate_turn' && this.blackjackState.activeActorId) {
        this.blackjackState = applyBlackjackAction(this.blackjackState, {
          type: 'STAND',
          actorId: this.blackjackState.activeActorId,
        });
        return { audioEvents: ['poker_check_tap'], recommendedDwellMs: 540 };
      }
    }

    return { audioEvents: [] };
  }

  // ==========================================================================
  // TRUE W/N/E/S SEAT COMPASS TELEMETRY & RECENT PLAYS TICKER (ALL 6 GAMES)
  // ==========================================================================
  public getSeats(): SeatSummary[] {
    if (this.goFishSession) {
      const st = this.goFishSession.getState();
      const pc = st.players.length as 2 | 3;
      const isClub = st.config.rulePreset === 'club';
      return st.players.map((p, ix) => {
        const compass = resolveSeatCompass(ix, pc);
        const lastEv = [...st.history]
          .reverse()
          .find((e) => e.actorId === p.id && e.kind !== 'deal');
        let lastActionShort: string | undefined;
        if (lastEv) {
          switch (lastEv.kind) {
            case 'ask_hit':
              lastActionShort = `Hit ${lastEv.rank ? getRankPluralLabel(lastEv.rank) : 'rank'} (×${lastEv.cardsCount ?? 1})`;
              break;
            case 'ask_miss':
              lastActionShort = `Asked ${lastEv.rank ? getRankPluralLabel(lastEv.rank) : 'rank'} • Fish`;
              break;
            case 'fished_wish':
              lastActionShort = `Fished Wish (${lastEv.rank ? getRankShortLabel(lastEv.rank) : '★'})!`;
              break;
            case 'trio_meld':
            case 'book_meld':
              lastActionShort = `Melded ${lastEv.rank ? getRankPluralLabel(lastEv.rank) : 'Set'}`;
              break;
            case 'cap_fourth':
              lastActionShort = `Capped 4th ${lastEv.rank ? getRankShortLabel(lastEv.rank) : ''}`.trim();
              break;
            case 'hook_win':
              lastActionShort = 'Won Hook ×2!';
              break;
            case 'hook_loss':
              lastActionShort = 'Missed Hook';
              break;
            case 'clean_out':
              lastActionShort = 'Clean Out +15!';
              break;
            case 'refill':
              lastActionShort = `Refilled ${lastEv.cardsCount ?? 1}`;
              break;
            default:
              lastActionShort = 'Drew from Pond';
          }
        }
        return {
          seatIndex: ix,
          playerId: p.id,
          isHuman: p.isHuman,
          compass,
          seatCompass: compass,
          name: p.name,
          mascotId: p.mascotId,
          score: p.score,
          handCount: p.hand.length,
          secondaryStatLabel: pluralUnit(p.meldsCount, isClub ? 'set' : 'book'),
          isActiveTurn: st.activePlayerIndex === ix && !this.isRoundOrMatchOver(),
          lastActionShort,
        };
      });
    }

    if (this.warState) {
      const st = this.warState;
      const lastWar = st.history[st.history.length - 1];
      return st.players.map((p, ix) => {
        const compass = resolveSeatCompass(ix, 2);
        const totalCards = getTotalWarCards(p);
        let lastActionShort: string | undefined;
        if (lastWar) {
          const played = ix === 0 ? lastWar.humanCard : lastWar.cpuCard;
          if (lastWar.kind === 'war_tie') {
            lastActionShort = `Tied ${formatCardBadge(played)} → WAR!`;
          } else if (lastWar.winnerId === p.id) {
            lastActionShort = `Won +${lastWar.potSize} (${formatCardBadge(played)})`;
          } else {
            lastActionShort = `Played ${formatCardBadge(played)}`;
          }
        }
        return {
          seatIndex: ix,
          playerId: p.id,
          isHuman: p.isHuman,
          compass,
          seatCompass: compass,
          name: p.name,
          mascotId: p.mascotId,
          score: totalCards,
          handCount: p.reserve.length,
          secondaryStatLabel: `${pluralUnit(p.warsWon, 'War')} • ${pluralUnit(p.roundsWon, 'win')}`,
          isActiveTurn: ix === 0 && st.phase !== 'match_over',
          lastActionShort,
        };
      });
    }

    if (this.crazyState) {
      const st = this.crazyState;
      const pc = st.players.length as 2 | 3 | 4;
      return st.players.map((p, ix) => {
        const compass = resolveSeatCompass(ix, pc);
        const lastEv = [...st.history]
          .reverse()
          .find((e) => e.actorId === p.id && e.kind !== 'deal');
        let lastActionShort: string | undefined;
        if (lastEv) {
          if (lastEv.kind === 'play_card' && lastEv.card) {
            lastActionShort =
              lastEv.card.rank === 8 && lastEv.chosenSuit
                ? `Wild 8 → ${getSuitSymbol(lastEv.chosenSuit)}`
                : `Played ${formatCardBadge(lastEv.card)}`;
          } else if (lastEv.kind === 'wild_suit' && lastEv.chosenSuit) {
            lastActionShort = `Called ${formatSuitTitleWithSymbol(lastEv.chosenSuit)}`;
          } else if (lastEv.kind === 'draw_card') {
            lastActionShort = `Drew ${pluralUnit(lastEv.count ?? 1, 'card')}`;
          } else if (lastEv.kind === 'hand_win') {
            const isBlocked =
              lastEv.count === 0 ||
              lastEv.message.toLowerCase().includes('blocked') ||
              p.hand.length > 0;
            lastActionShort = isBlocked ? 'Blocked hand' : 'Cleared hand!';
          } else {
            lastActionShort = 'Passed turn';
          }
        }
        const isActive =
          st.activePlayerIndex === ix && (st.phase === 'playing' || st.phase === 'choosing_wild_suit');
        return {
          seatIndex: ix,
          playerId: p.id,
          isHuman: p.isHuman,
          compass,
          seatCompass: compass,
          name: p.name,
          mascotId: p.mascotId,
          score: p.score,
          handCount: p.hand.length,
          secondaryStatLabel:
            isActive && st.pendingDrawCount > 0
              ? `Draw +${st.pendingDrawCount}`
              : pluralUnit(p.handsWon, 'win'),
          isActiveTurn: isActive,
          lastActionShort,
        };
      });
    }

    if (this.oldMaidState) {
      const st = this.oldMaidState;
      const pc = st.players.length as 2 | 3 | 4;
      const pausedForHumanPairs =
        st.phase === 'playing' &&
        (Boolean(st.initialDealtPairsPending) ||
          getHoldableOldMaidPairs(st.players[0].hand, st.config.mode).length > 0);
      return st.players.map((p, ix) => {
        const compass = resolveSeatCompass(ix, pc);
        const lastEv = [...st.history]
          .reverse()
          .find((e) => e.actorId === p.id && e.kind !== 'deal');
        let lastActionShort: string | undefined;
        if (lastEv) {
          if (lastEv.kind === 'pick_pair') {
            lastActionShort = lastEv.card
              ? `Paired ${getRankPluralLabel(lastEv.card.rank)}`
              : 'Matched a pair';
          } else if (lastEv.kind === 'player_safe') {
            lastActionShort = 'Paired out SAFE!';
          } else if (lastEv.kind === 'old_maid_caught') {
            lastActionShort =
              st.config.mode === 'classic' ? 'Caught as Old Maid' : 'Caught with Q♠';
          } else if (lastEv.kind === 'shuffle_fan') {
            lastActionShort = 'Shuffled fan';
          } else {
            lastActionShort = 'Drew blind card';
          }
        }
        return {
          seatIndex: ix,
          playerId: p.id,
          isHuman: p.isHuman,
          compass,
          seatCompass: compass,
          name: p.name,
          mascotId: p.mascotId,
          score: p.score,
          handCount: p.hand.length,
          secondaryStatLabel: p.isSafe ? 'SAFE!' : pluralUnit(p.pairsCount, 'pair'),
          isActiveTurn:
            st.phase === 'playing' &&
            (pausedForHumanPairs ? ix === 0 : st.activePlayerIndex === ix),
          lastActionShort,
        };
      });
    }

    if (this.ginState) {
      const st = this.ginState;
      const humanSol = solveOptimalGinMelds(st.players[0].hand);
      return st.players.map((p, ix) => {
        const compass = resolveSeatCompass(ix, 2);
        const lastEv = [...st.history]
          .reverse()
          .find((e) => e.actorId === p.id && e.kind !== 'deal');
        let lastActionShort: string | undefined;
        if (lastEv) {
          if (lastEv.kind === 'draw_discard' && lastEv.card) {
            lastActionShort = `Took ${formatCardBadge(lastEv.card)}`;
          } else if (lastEv.kind === 'pass_upcard') {
            lastActionShort = 'Passed Upcard';
          } else if (lastEv.kind === 'draw_stock') {
            lastActionShort = 'Drew Stock';
          } else if (lastEv.kind === 'discard' && lastEv.card) {
            lastActionShort = `Discarded ${formatCardBadge(lastEv.card)}`;
          } else if (lastEv.kind === 'gin') {
            lastActionShort = 'Declared GIN!';
          } else if (lastEv.kind === 'knock') {
            lastActionShort = 'Knocked!';
          } else if (lastEv.kind === 'wall_draw') {
            lastActionShort = 'Wall draw';
          }
        }
        const limitTag = st.knockLimit === 0 ? 'GIN' : `≤${st.knockLimit}`;
        const secondaryStatLabel = p.isHuman
          ? `DW ${humanSol.deadwoodPoints} (${limitTag})`
          : `DW ${limitTag} • ${pluralUnit(p.ginsCount, 'Gin')}`;
        return {
          seatIndex: ix,
          playerId: p.id,
          isHuman: p.isHuman,
          compass,
          seatCompass: compass,
          name: p.name,
          mascotId: p.mascotId,
          score: p.score,
          handCount: p.hand.length,
          secondaryStatLabel,
          isActiveTurn:
            st.activePlayerIndex === ix && (st.phase === 'drawing' || st.phase === 'discarding'),
          lastActionShort,
        };
      });
    }

    if (this.pokerState) {
      const st = this.pokerState;
      const pc = st.seats.length as 2 | 3 | 4 | 5 | 6;
      return st.seats.map((s, ix) => {
        const compass = resolveSeatCompass(ix, pc);
        const roleTags: string[] = [];
        if (ix === st.dealerSeatIndex) roleTags.push('BTN');
        if (ix === st.smallBlindSeatIndex) roleTags.push('SB');
        if (ix === st.bigBlindSeatIndex) roleTags.push('BB');
        const statusTag = s.eliminated
          ? 'OUT'
          : s.folded
            ? 'FOLDED'
            : s.allIn
              ? 'ALL-IN'
              : s.streetBet > 0
                ? `Bet ${formatChipUsd(s.streetBet)}`
                : roleTags.join('/') || formatChipUsd(s.stack);
        const lastActionShort = s.lastAction
          ? s.lastAction.kind === 'fold'
            ? 'Folded'
            : s.lastAction.kind === 'check'
              ? 'Checked'
              : s.lastAction.kind === 'all_in'
                ? `All-In ${formatChipUsd(s.lastAction.amountChips ?? s.streetBet)}`
                : s.lastAction.amountChips
                  ? `${capitalizeWord(s.lastAction.kind)} ${formatChipUsd(s.lastAction.amountChips)}`
                  : capitalizeWord(s.lastAction.kind)
          : undefined;
        return {
          seatIndex: ix,
          playerId: s.id,
          isHuman: s.isHuman,
          compass,
          seatCompass: compass,
          name: s.name,
          mascotId: s.mascotId,
          score: s.stack,
          handCount: s.folded || s.eliminated ? 0 : s.holeCards.length,
          secondaryStatLabel: roleTags.length > 0 && !s.folded && !s.eliminated && !s.allIn
            ? `${roleTags.join('/')} • ${formatChipUsd(s.stack)}`
            : statusTag,
          isActiveTurn: st.phase === 'betting' && st.activeSeatIndex === ix,
          lastActionShort,
        };
      });
    }

    if (this.blackjackState) {
      const st = this.blackjackState;
      const pc = Math.max(1, Math.min(4, 1 + st.tablemates.length)) as 1 | 2 | 3 | 4;
      const activeHumanHand = st.humanHands[st.activeSplitIndex] ?? st.humanHands[0];
      const humanSeat: SeatSummary = {
        seatIndex: 0,
        playerId: 'human',
        isHuman: true,
        compass: 'south',
        seatCompass: 'south',
        name: st.humanName,
        score: st.humanBankrollChips,
        handCount: st.humanHands.reduce((acc, h) => acc + h.cards.length, 0),
        secondaryStatLabel:
          st.phase === 'betting'
            ? `Bet ${formatChipUsd(st.pendingBetChips)}`
            : activeHumanHand
              ? `${activeHumanHand.isSoft ? `Soft ${activeHumanHand.total}` : activeHumanHand.total} • ${formatChipUsd(activeHumanHand.betChips)}`
              : formatChipUsd(st.humanBankrollChips),
        isActiveTurn:
          st.phase === 'betting' ||
          st.phase === 'player_turn' ||
          (st.phase === 'insurance_offer' && st.activeActorId === 'human'),
      };
      const tmSeats: SeatSummary[] = st.tablemates.map((tm, idx) => {
        const compass = resolveSeatCompass(idx + 1, pc);
        const h = tm.hands[tm.activeHandIndex] ?? tm.hands[0];
        return {
          seatIndex: idx + 1,
          playerId: tm.seatId,
          isHuman: false,
          compass,
          seatCompass: compass,
          name: tm.name,
          mascotId: tm.mascotId,
          score: tm.bankrollChips,
          handCount: tm.hands.reduce((acc, x) => acc + x.cards.length, 0),
          secondaryStatLabel: h
            ? `${h.isSoft ? `Soft ${h.total}` : h.total} • ${formatChipUsd(h.betChips)}`
            : formatChipUsd(tm.bankrollChips),
          isActiveTurn:
            (st.phase === 'tablemate_turn' || st.phase === 'insurance_offer') &&
            st.activeActorId === tm.seatId,
          lastActionShort: tm.lastActionLabel,
        };
      });
      return [humanSeat, ...tmSeats];
    }

    const st = this.heartsState!;
    return st.players.map((p, ix) => {
      const compass = resolveSeatCompass(ix, 4);
      const lastEv = [...st.history]
        .reverse()
        .find((e) => e.actorId === p.id && e.kind !== 'deal' && e.kind !== 'hand_end');
      let lastActionShort: string | undefined;
      if (lastEv) {
        if (lastEv.kind === 'play_card' && lastEv.card) {
          lastActionShort = `Played ${formatCardBadge(lastEv.card)}`;
        } else if (lastEv.kind === 'trick_win') {
          lastActionShort = `Won Trick${
            lastEv.points ? ` (${lastEv.points < 0 ? lastEv.points : `+${lastEv.points}`})` : ''
          }`;
        } else if (lastEv.kind === 'trick_claim') {
          lastActionShort = 'Claimed TRAM!';
        } else if (lastEv.kind === 'shoot_moon') {
          lastActionShort = 'Shot the Moon!';
        } else if (lastEv.kind === 'pass_cards') {
          lastActionShort = `Passed 3 ${st.passDirection}`;
        }
      }
      const netHandPts = this.computeLiveHeartsHandPenalty(st, ix);
      const heartsCaptured = p.capturedCards.filter((c) => c.suit === 'hearts').length;
      const hasQueenSpades = p.capturedCards.some((c) => c.id === QUEEN_OF_SPADES_ID);
      const hasJackBonus =
        st.config.mode === 'jack_diamonds' &&
        p.capturedCards.some((c) => c.id === JACK_OF_DIAMONDS_ID);
      const rawCapturedNet = heartsCaptured + (hasQueenSpades ? 13 : 0) - (hasJackBonus ? 10 : 0);
      const isMoonAdjusted =
        (st.phase === 'hand_over' || st.phase === 'match_over') && netHandPts !== rawCapturedNet;
      let secondaryStatLabel: string;
      if (isMoonAdjusted) {
        secondaryStatLabel =
          netHandPts > 0
            ? `${pluralUnit(p.tricksWonThisHand, 'trick')} (+${netHandPts} MOON)`
            : netHandPts <= -20
              ? `${pluralUnit(p.tricksWonThisHand, 'trick')} (${netHandPts} MOON)`
              : netHandPts < 0
                ? `${pluralUnit(p.tricksWonThisHand, 'trick')} (${netHandPts}♦)`
                : pluralUnit(p.tricksWonThisHand, 'trick');
      } else {
        const penaltyTags: string[] = [];
        if (heartsCaptured > 0) penaltyTags.push(`+${heartsCaptured}♥`);
        if (hasQueenSpades) penaltyTags.push('+Q♠');
        if (hasJackBonus) penaltyTags.push('-10♦');
        secondaryStatLabel =
          penaltyTags.length > 0
            ? `${pluralUnit(p.tricksWonThisHand, 'trick')} (${penaltyTags.join(' ')})`
            : netHandPts > 0
              ? `${pluralUnit(p.tricksWonThisHand, 'trick')} (+${netHandPts}♥)`
              : netHandPts < 0
                ? `${pluralUnit(p.tricksWonThisHand, 'trick')} (${netHandPts}♦)`
                : pluralUnit(p.tricksWonThisHand, 'trick');
      }
      return {
        seatIndex: ix,
        playerId: p.id,
        isHuman: p.isHuman,
        compass,
        seatCompass: compass,
        name: p.name,
        mascotId: p.mascotId,
        score: p.totalScore,
        handCount: p.hand.length,
        secondaryStatLabel,
        isActiveTurn:
          st.phase === 'passing' ? ix === 0 : st.phase === 'playing' && st.activePlayerIndex === ix,
        lastActionShort,
      };
    });
  }

  public getRecentPlays(): RecentPlayEntry[] {
    if (this.goFishSession) {
      const st = this.goFishSession.getState();
      const pc = st.players.length as 2 | 3;
      return st.history.slice(-8).map((ev) => {
        const seatIdx = st.players.findIndex((p) => p.id === ev.actorId);
        return {
          id: `gf-${ev.seq}`,
          actorId: ev.actorId,
          actorCompass: seatIdx >= 0 ? resolveSeatCompass(seatIdx, pc) : undefined,
          actorName: ev.actorName,
          summary: ev.message,
          isHighlight:
            ev.kind === 'trio_meld' ||
            ev.kind === 'book_meld' ||
            ev.kind === 'cap_fourth' ||
            ev.kind === 'fished_wish' ||
            ev.kind === 'hook_win' ||
            ev.kind === 'hook_loss' ||
            ev.kind === 'clean_out',
        };
      });
    }

    if (this.warState) {
      const st = this.warState;
      return st.history.slice(-8).map((ev) => {
        const winner = ev.winnerId ? st.players.find((p) => p.id === ev.winnerId) : undefined;
        const winnerIdx = winner ? st.players.findIndex((p) => p.id === winner.id) : -1;
        const actorName = ev.kind === 'war_tie' ? 'WAR!' : winner?.name ?? 'Duel';
        // Strip redundant leading possessive ("Jinx: Jinx's Q♠..." -> "Jinx: Q♠...", "You: Your 4♦..." -> "You: 4♦...")
        const escActor = actorName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const cleanSummary =
          ev.kind === 'war_tie'
            ? ev.message
            : ev.message
                .replace(new RegExp(`^(?:${escActor}['’]s|Your)\\s+`, 'i'), '')
                .replace(new RegExp(`^${escActor}\\s+`, 'i'), '');
        return {
          id: `war-${ev.seq}`,
          actorId: winner?.id,
          actorCompass: winnerIdx >= 0 ? resolveSeatCompass(winnerIdx, 2) : undefined,
          actorName,
          summary: cleanSummary || ev.message,
          isHighlight: ev.kind !== 'duel_win',
        };
      });
    }

    if (this.crazyState) {
      const st = this.crazyState;
      const pc = st.players.length as 2 | 3 | 4;
      return st.history.slice(-8).map((ev) => {
        const seatIdx = st.players.findIndex((p) => p.id === ev.actorId);
        const isActionRank =
          st.config.mode === 'countdown_club' &&
          (ev.card?.rank === 2 || ev.card?.rank === 11 || ev.card?.rank === 12);
        return {
          id: `c8-${ev.seq}`,
          actorId: ev.actorId,
          actorCompass: seatIdx >= 0 ? resolveSeatCompass(seatIdx, pc) : undefined,
          actorName: ev.actorName,
          summary: ev.message,
          isHighlight:
            ev.card?.rank === 8 ||
            ev.kind === 'wild_suit' ||
            ev.kind === 'hand_win' ||
            Boolean(isActionRank),
        };
      });
    }

    if (this.oldMaidState) {
      const st = this.oldMaidState;
      const pc = st.players.length as 2 | 3 | 4;
      return st.history.slice(-8).map((ev) => {
        const seatIdx = st.players.findIndex((p) => p.id === ev.actorId);
        const isPublicMaidCard =
          this.isRoundOrMatchOver() || ev.actorId === 'human' || ev.donorId === 'human';
        return {
          id: `om-${ev.seq}`,
          actorId: ev.actorId,
          actorCompass: seatIdx >= 0 ? resolveSeatCompass(seatIdx, pc) : undefined,
          actorName: ev.actorName,
          summary: ev.message,
          isHighlight:
            ev.kind === 'pick_pair' ||
            ev.kind === 'player_safe' ||
            ev.kind === 'old_maid_caught' ||
            (isPublicMaidCard && ev.card?.id === OLD_MAID_CARD_ID),
        };
      });
    }

    if (this.ginState) {
      const st = this.ginState;
      return st.history.slice(-8).map((ev) => {
        const seatIdx = st.players.findIndex((p) => p.id === ev.actorId);
        return {
          id: `gin-${ev.seq}`,
          actorId: ev.actorId,
          actorCompass: seatIdx >= 0 ? resolveSeatCompass(seatIdx, 2) : undefined,
          actorName: ev.actorName,
          summary: ev.message,
          isHighlight:
            ev.kind === 'gin' || ev.kind === 'knock' || ev.kind === 'draw_discard',
        };
      });
    }

    if (this.pokerState) {
      const st = this.pokerState;
      const pc = st.seats.length as 2 | 3 | 4 | 5 | 6;
      return st.history.slice(-8).map((ev) => {
        const seatIdx = st.seats.findIndex((s) => s.id === ev.actorId);
        return {
          id: `pk-${ev.seq}`,
          actorId: ev.actorId,
          actorCompass: seatIdx >= 0 ? resolveSeatCompass(seatIdx, pc) : undefined,
          actorName: ev.actorName,
          summary: ev.message,
          isHighlight:
            ev.kind === 'all_in' ||
            ev.kind === 'raise' ||
            ev.kind === 'showdown' ||
            ev.kind === 'pot_award',
        };
      });
    }

    if (this.blackjackState) {
      const st = this.blackjackState;
      const pc = Math.max(1, Math.min(4, 1 + st.tablemates.length)) as 1 | 2 | 3 | 4;
      return st.history.slice(-8).map((ev) => {
        const tmIdx = st.tablemates.findIndex((t) => t.seatId === ev.actorId);
        const compass: SeatCompass | undefined =
          ev.actorId === 'human'
            ? 'south'
            : ev.actorId === 'dealer'
              ? 'north'
              : tmIdx >= 0
                ? resolveSeatCompass(tmIdx + 1, pc)
                : undefined;
        return {
          id: `bj-${ev.seq}`,
          actorId: ev.actorId,
          actorCompass: compass,
          actorName: ev.actorName,
          summary: ev.message,
          isHighlight:
            ev.kind === 'double' ||
            ev.kind === 'split' ||
            ev.kind === 'dealer_bust' ||
            ev.kind === 'settle',
        };
      });
    }

    const st = this.heartsState!;
    return st.history.slice(-8).map((ev) => {
      const seatIdx = st.players.findIndex((p) => p.id === ev.actorId);
      return {
        id: `hrt-${ev.seq}`,
        actorId: ev.actorId,
        actorCompass: seatIdx >= 0 ? resolveSeatCompass(seatIdx, 4) : undefined,
        actorName: ev.actorName,
        summary: ev.message,
        isHighlight:
          ev.card?.id === QUEEN_OF_SPADES_ID ||
          (st.config.mode === 'jack_diamonds' && ev.card?.id === JACK_OF_DIAMONDS_ID) ||
          ev.kind === 'shoot_moon' ||
          ev.kind === 'trick_claim' ||
          (ev.kind === 'trick_win' && Boolean(ev.points && ev.points > 0)),
      };
    });
  }

  private buildCommonVisualTelemetry(): Pick<
    TableSceneVisualState,
    | 'dimUnplayableCards'
    | 'handSortMode'
    | 'availableHandSortModes'
    | 'canClaimTram'
    | 'seatCompass'
    | 'seats'
    | 'recentPlays'
    | 'structuredHint'
    | 'lastRejection'
    | 'completedTrickHold'
    | 'warTieStage'
  > {
    return {
      dimUnplayableCards: true,
      handSortMode: this.handSortMode,
      availableHandSortModes: this.getAvailableHandSortModes(),
      canClaimTram: this.canClaimRemainingTricks(),
      seatCompass: 'south',
      seats: this.getSeats(),
      recentPlays: this.getRecentPlays(),
      structuredHint: this.activeStructuredHint,
      lastRejection: this.lastRejection,
      completedTrickHold: this.activeCompletedTrickHold,
      warTieStage: this.activeWarTieStage,
    };
  }

  // ==========================================================================
  // UNIFIED 3D VISUAL STATE PROJECTION ACROSS ALL 6 GAMES
  // ==========================================================================
  public getVisualState(): TableSceneVisualState {
    const worldId = resolveWorldId(this.config.worldId);
    const deckId = resolveDeckId(this.config.deckId);

    this.pruneStaleSelections();

    let state: TableSceneVisualState;
    if (this.goFishSession) state = this.projectGoFishVisualState(worldId, deckId);
    else if (this.warState) state = this.projectWarVisualState(worldId, deckId);
    else if (this.crazyState) state = this.projectCrazyEightsVisualState(worldId, deckId);
    else if (this.oldMaidState) state = this.projectOldMaidVisualState(worldId, deckId);
    else if (this.ginState) state = this.projectGinVisualState(worldId, deckId);
    else if (this.pokerState) state = this.projectPokerVisualState(worldId, deckId);
    else if (this.blackjackState) state = this.projectBlackjackVisualState(worldId, deckId);
    else state = this.projectHeartsVisualState(worldId, deckId);

    return this.attachSelectionAndOrderVisualTelemetry(state);
  }

  private projectPokerVisualState(
    worldId: TableSceneVisualState['worldId'],
    deckId: TableSceneVisualState['deckId'],
  ): TableSceneVisualState {
    const st = this.pokerState!;
    const pc = st.seats.length as 2 | 3 | 4 | 5 | 6;
    const human = st.seats[0];
    const isHumanTurn = st.phase === 'betting' && st.activeSeatIndex === 0;
    const legal = isHumanTurn ? getPokerLegalActions(st, 0) : null;
    const snapshot = toPokerBroadcastSnapshot(st, this.pokerHoleSqueeze);
    const bridge = toPokerBlackjackSceneVisual(st, this.pokerHoleSqueeze);

    const bestHandRankLabel =
      human && !human.folded && human.holeCards.length === 2
        ? this.computePokerBestHandLabel(human.holeCards, st.communityCards)
        : human?.folded
          ? 'Folded'
          : 'Eliminated';

    const blindsLabel =
      st.config.ante > 0
        ? `${formatChipUsd(st.config.smallBlind)}/${formatChipUsd(st.config.bigBlind)} • Ante ${formatChipUsd(st.config.ante)}`
        : `${formatChipUsd(st.config.smallBlind)}/${formatChipUsd(st.config.bigBlind)}`;
    const streetLabelMap: Record<PokerState['street'], string> = {
      preflop: 'PREFLOP',
      flop: 'FLOP',
      turn: 'TURN',
      river: 'RIVER',
      showdown: 'SHOWDOWN',
    };

    const allInEquity = this.buildPokerAllInEquityHud(st, snapshot);
    const showdownReveal = this.buildPokerShowdownRevealHud(st);
    const liveHandRank = this.buildPokerLiveHandRankBadge(st, snapshot);
    const allInRowBySeat = new Map((allInEquity?.rows ?? []).map((r) => [r.seatId, r]));
    const showdownEntryBySeat = new Map(
      (showdownReveal?.revealedRivalHands ?? []).map((r) => [r.seatId, r]),
    );
    const winningCardIdSet = new Set(showdownReveal?.winningCardIds ?? []);
    const tableHeatTier = this.computeTableHeatTier();
    const mapPokerActionTag = (
      kind: PokerState['seats'][number]['lastAction'] extends infer T
        ? T extends { kind: infer K }
          ? K
          : never
        : never,
    ): PokerLastActionTag | undefined => {
      switch (kind) {
        case 'check':
          return 'CHECK';
        case 'call':
          return 'CALL';
        case 'bet':
          return 'BET';
        case 'raise':
          return 'RAISE';
        case 'all_in':
          return 'ALL-IN';
        case 'fold':
          return 'FOLD';
        default:
          return undefined;
      }
    };

    const seatStacks: PokerHudSeatSnapshot[] = st.seats.map((s, ix) => {
      const eqRow = allInRowBySeat.get(s.id);
      const sdEntry = showdownEntryBySeat.get(s.id);
      // STRICT ZERO-PEEKING INVARIANT: rival hole cards are strictly undefined mid-hand!
      const revealedHoleCards: [Card, Card] | null | undefined =
        st.phase === 'all_in_runout' && !s.folded && !s.eliminated && s.holeCards.length === 2
          ? [{ ...s.holeCards[0] }, { ...s.holeCards[1] }]
          : sdEntry
            ? sdEntry.cards
            : s.isHuman && this.pokerFlashedBluffResult
              ? [
                  { ...this.pokerFlashedBluffResult.cards[0] },
                  { ...this.pokerFlashedBluffResult.cards[1] },
                ]
              : undefined;
      const lastActionTag = s.lastAction ? mapPokerActionTag(s.lastAction.kind) : undefined;
      const lastActionAmount = s.lastAction?.amountChips;
      const caughtBluffCount = this.sessionPokerCaughtBluffsBySeat.get(s.id) ?? 0;
      const chipSplashStyle = this.pokerSeatChipSplashStyle.get(s.id);
      const tailThumpAudio = this.pokerSeatTailThump.has(s.id);
      const tiltedHandsRemaining = this.sessionPokerTiltedHandsBySeat.get(s.id) ?? 0;
      return {
        seatId: s.id,
        name: s.name,
        mascotId: s.mascotId,
        compass: s.compass,
        stack: s.stack,
        streetBet: s.streetBet,
        folded: s.folded,
        allIn: s.allIn,
        eliminated: s.eliminated,
        isDealer: ix === st.dealerSeatIndex,
        isSmallBlind: ix === st.smallBlindSeatIndex,
        isBigBlind: ix === st.bigBlindSeatIndex,
        lastActionLabel: s.lastAction
          ? s.lastAction.kind === 'fold'
            ? 'FOLD'
            : s.lastAction.kind === 'check'
              ? 'CHECK'
              : s.lastAction.kind === 'all_in'
                ? `ALL-IN ${formatChipUsd(s.lastAction.amountChips ?? s.streetBet)}`
                : s.lastAction.amountChips
                  ? `${s.lastAction.kind.toUpperCase()} ${formatChipUsd(s.lastAction.amountChips)}`
                  : s.lastAction.kind.toUpperCase()
          : undefined,
        ...(lastActionTag ? { lastActionTag } : {}),
        ...(lastActionAmount !== undefined ? { lastActionAmount } : {}),
        ...(caughtBluffCount > 0 ? { caughtBluffCount } : {}),
        ...(chipSplashStyle ? { chipSplashStyle } : {}),
        ...(tailThumpAudio ? { tailThumpAudio: true } : {}),
        ...(tiltedHandsRemaining > 0 ? { isTilted: true, tiltedHandsRemaining } : {}),
        ...(revealedHoleCards !== undefined ? { revealedHoleCards } : {}),
        ...(sdEntry
          ? { showdownRankLabel: sdEntry.handRankLabel }
          : eqRow
            ? { showdownRankLabel: eqRow.handLabel }
            : {}),
        ...(eqRow
          ? {
              allInEquityPct: eqRow.equityPct,
              allInOutsSummary: eqRow.outsSummary,
            }
          : {}),
      };
    });

    const canStareDownSeatIds = this.getEligiblePokerStareDownSeatIds(st);
    const canSweatRiver = Boolean(
      st.phase === 'all_in_runout' &&
        st.communityCards.length === 4 &&
        human &&
        !human.folded &&
        !human.eliminated,
    );
    const liveContenders = st.seats.filter((s) => !s.folded && !s.eliminated);
    const canRabbitHunt = Boolean(
      (st.phase === 'hand_over' || st.phase === 'match_over') &&
        st.communityCards.length < 5 &&
        liveContenders.length <= 1 &&
        !this.pokerRabbitHuntResult,
    );
    const canFlashBluff = Boolean(
      (st.phase === 'hand_over' || st.phase === 'match_over') &&
        human &&
        human.holeCards.length === 2 &&
        st.postHandXRay?.winnerSeatIds.includes('human') &&
        (st.postHandXRay?.showdownRankings.length ?? 0) === 0 &&
        !this.pokerFlashedBluffResult,
    );
    const canSkipToNextHand = Boolean(
      human?.folded && (st.phase === 'betting' || st.phase === 'all_in_runout'),
    );
    const toCall = legal?.toCallChips ?? 0;
    const potOddsPct =
      snapshot.heroPotOdds && toCall > 0 ? Math.round(snapshot.heroPotOdds.potOddsPct) : null;
    let callPotOddsLabel: string | undefined;
    if (this.broadcastOddsMode !== 'pure_felt' && isHumanTurn && toCall > 0) {
      const ratio = st.potChips / Math.max(1, toCall);
      callPotOddsLabel =
        ratio >= 1.5
          ? `${Math.round(ratio * 10) / 10}:1 odds`
          : potOddsPct !== null
            ? `${potOddsPct}% pot`
            : undefined;
    }
    const isTurbo = MultiGameController.resolvePokerVariant(this.config.variantId) === 'turbo_blinds';
    const handsUntilBlindUp = isTurbo ? 5 - ((st.handNumber - 1) % 5) : undefined;

    // 1:1 Zero-Glue Graphics Bridge Hydration (`PokerBlackjackVisualState` in DirectorVisualContract.ts)
    const revealedRivalHoleCardsBridge: Partial<
      Record<SeatCompass6Max, Array<Card & { faceUp?: boolean }>>
    > = {};
    const muckedRivalSeatsBridge: SeatCompass6Max[] = [];
    const pokerAllInSeatsBridge: SeatCompass6Max[] = [];
    for (const s of st.seats) {
      if (s.allIn && !s.folded && !s.eliminated) {
        pokerAllInSeatsBridge.push(s.compass);
      }
      if (!s.isHuman) {
        const snap = seatStacks[s.seatIndex];
        const sdEntry = showdownEntryBySeat.get(s.id);
        if (snap?.revealedHoleCards) {
          revealedRivalHoleCardsBridge[s.compass] = [
            { ...snap.revealedHoleCards[0], faceUp: true },
            { ...snap.revealedHoleCards[1], faceUp: true },
          ];
        }
        if (s.folded || sdEntry?.mucked) {
          muckedRivalSeatsBridge.push(s.compass);
        }
      }
    }
    const winnerSeatObj =
      showdownReveal?.winnerSeatIds[0]
        ? st.seats.find((s) => s.id === showdownReveal.winnerSeatIds[0])
        : undefined;
    bridge.liveBestFiveCardIds =
      (st.phase === 'betting' || st.phase === 'all_in_runout') &&
      st.communityCards.length >= 3 &&
      liveHandRank
        ? [...liveHandRank.liveBestFiveCardIds]
        : [];
    bridge.winningFiveCardIds = showdownReveal ? [...showdownReveal.winningCardIds] : [];
    bridge.revealedRivalHoleCards = revealedRivalHoleCardsBridge;
    bridge.muckedRivalSeats = muckedRivalSeatsBridge;
    bridge.potWinnerSeat = winnerSeatObj ? winnerSeatObj.compass : null;
    bridge.pokerAllInSeats = pokerAllInSeatsBridge;
    bridge.riverSweatCard =
      canSweatRiver && st.deck.length >= 2
        ? {
            card: { ...st.deck[st.deck.length - 2] },
            faceUp: this.pokerRiverSweatProgress >= 0.82,
            squeezeProgress: this.pokerRiverSweatProgress,
          }
        : null;
    bridge.rabbitHuntCards = this.pokerRabbitHuntResult
      ? this.pokerRabbitHuntResult.cards.map((c) => ({ ...c }))
      : undefined;
    bridge.pokerStareDown = this.activePokerStareDown
      ? {
          targetSeatId: this.activePokerStareDown.targetSeatId,
          targetCompass: this.activePokerStareDown.targetCompass,
          mascotId: this.activePokerStareDown.targetMascotId,
          tellType: this.activePokerStareDown.tellType,
          durationMs: this.activePokerStareDown.durationMs,
        }
      : null;
    bridge.tableHeatTier = tableHeatTier;
    const keepHeroCardsFaceUp = Boolean(
      this.pokerFlashedBluffResult || this.pokerHeroPeekedThisHand,
    );
    const effectiveHoleSqueeze = keepHeroCardsFaceUp
      ? Math.max(this.pokerHoleSqueeze, 0.85)
      : this.pokerHoleSqueeze;
    if (keepHeroCardsFaceUp && bridge.pokerHoleCards) {
      bridge.pokerHoleCards = bridge.pokerHoleCards.map((c) => ({ ...c, faceUp: true }));
      if (bridge.holeCardSqueeze) {
        for (const c of bridge.pokerHoleCards) {
          bridge.holeCardSqueeze[c.id] = effectiveHoleSqueeze;
        }
      }
    }

    const pokerHud: PokerHudTelemetry = {
      phase: st.phase,
      street: st.street,
      streetLabel: streetLabelMap[st.street],
      blindsLabel,
      potSize: st.potChips,
      sidePots: snapshot.sidePots,
      toCall,
      minRaise: legal?.minRaiseToChips ?? 0,
      maxRaise: legal?.maxRaiseToChips ?? 0,
      canFold: Boolean(isHumanTurn && legal?.canFold),
      canCheck: Boolean(isHumanTurn && legal?.canCheck),
      canCall: Boolean(isHumanTurn && legal?.canCall),
      canBetOrRaise: Boolean(isHumanTurn && (legal?.canBet || legal?.canRaise)),
      canAllIn: Boolean(isHumanTurn && legal?.canAllIn),
      isBetNotRaise: Boolean(isHumanTurn && st.currentBet === 0),
      suggestedRaiseChips: snapshot.heroGesture.suggestedRaiseChips,
      potOddsPct,
      ...(callPotOddsLabel ? { callPotOddsLabel } : {}),
      bestHandRankLabel,
      humanStack: human?.stack ?? 0,
      humanStreetBet: human?.streetBet ?? 0,
      holeCardSqueeze: effectiveHoleSqueeze,
      dealerSeatId: st.seats[st.dealerSeatIndex]?.id ?? 'human',
      dealerSeatCompass: st.seats[st.dealerSeatIndex]?.compass ?? 'south',
      activeSeatId: snapshot.activeSeatId,
      isAllInRunout: st.phase === 'all_in_runout',
      canRebuy: Boolean(
        (st.phase === 'hand_over' || st.phase === 'match_over') &&
          human &&
          human.stack < st.config.bigBlind,
      ),
      seatStacks,
      allInEquity,
      showdownReveal,
      stakeTierLabel: this.sessionPokerStakeTierLabel || blindsLabel,
      ...(isTurbo ? { blindLevel: this.sessionPokerBlindLevel, handsUntilBlindUp } : {}),
      freeCheckGuard: Boolean(isHumanTurn && legal?.canCheck && toCall === 0),
      canSkipToNextHand,
      canStareDownSeatIds,
      stareDownUsedThisHand: this.pokerStareDownUsedThisHand,
      stareDownCooldownHands: this.sessionPokerStareDownCooldownHands,
      liveHandRank,
      canSweatRiver,
      riverSweatPending: canSweatRiver,
      riverSweatProgress: this.pokerRiverSweatProgress,
      canRabbitHunt,
      ...(this.pokerRabbitHuntResult
        ? {
            rabbitHuntCards: this.pokerRabbitHuntResult.cards.map((c) => ({ ...c })),
            rabbitHuntResult: {
              ...this.pokerRabbitHuntResult,
              cards: this.pokerRabbitHuntResult.cards.map((c) => ({ ...c })),
            },
          }
        : { rabbitHuntResult: null }),
      canFlashBluff,
      flashedBluffResult: this.pokerFlashedBluffResult
        ? {
            ...this.pokerFlashedBluffResult,
            cards: [
              { ...this.pokerFlashedBluffResult.cards[0] },
              { ...this.pokerFlashedBluffResult.cards[1] },
            ],
            tiltedSeatIds: [...this.pokerFlashedBluffResult.tiltedSeatIds],
            tiltedSeatNames: [...this.pokerFlashedBluffResult.tiltedSeatNames],
          }
        : null,
      dossierUnlockNote: this.pokerDossierUnlockNote ? { ...this.pokerDossierUnlockNote } : null,
    };

    const seatBetChipsById: Record<string, number> = {};
    for (const s of st.seats) {
      seatBetChipsById[s.id] = s.streetBet;
    }

    const humanFaceUp = Boolean(
      effectiveHoleSqueeze >= 0.7 ||
        keepHeroCardsFaceUp ||
        Boolean(this.pokerFlashedBluffResult) ||
        human?.revealedAtShowdown ||
        st.phase === 'hand_over' ||
        st.phase === 'match_over',
    );
    const humanHand: VisualHandCard[] =
      human && !human.folded && !human.eliminated
        ? human.holeCards.map((c, idx) => ({
            card: { ...c },
            clickKey: c.id,
            groupId: 'poker-hole',
            groupKind: 'pair',
            indexInGroup: idx,
            groupSize: human.holeCards.length,
            isSelected: winningCardIdSet.has(c.id),
            isPlayable: isHumanTurn,
            isHinted: winningCardIdSet.has(c.id),
            faceDown: !humanFaceUp,
          }))
        : [];

    const centerCards: VisualCenterCard[] = st.communityCards.map((c, i) => ({
      id: `poker-board-${i}-${c.id}`,
      card: { ...c },
      faceUp: true,
      offsetX: (i - (st.communityCards.length - 1) / 2) * 0.135,
      offsetZ: 0,
      highlight:
        winningCardIdSet.size > 0
          ? winningCardIdSet.has(c.id)
            ? 'winner'
            : 'none'
          : 'none',
    }));

    const rivals: VisualRivalSeat[] = st.seats.slice(1).map((s) => {
      const compass = resolveSeatCompass(s.seatIndex, pc);
      const seatSnap = seatStacks[s.seatIndex];
      const roleBits: string[] = [];
      if (s.seatIndex === st.dealerSeatIndex) roleBits.push('BTN');
      if (s.seatIndex === st.smallBlindSeatIndex) roleBits.push('SB');
      if (s.seatIndex === st.bigBlindSeatIndex) roleBits.push('BB');
      const stateTag = s.eliminated
        ? 'OUT'
        : s.folded
          ? 'FOLDED'
          : s.allIn
            ? 'ALL-IN'
            : s.streetBet > 0
              ? `Bet ${formatChipUsd(s.streetBet)}`
              : roleBits.join('/') || '';
      return {
        playerId: s.id,
        seatIndex: s.seatIndex,
        seatCompass: compass,
        compass,
        seatCompass6Max: s.compass,
        name: s.name,
        mascotId: s.mascotId ?? 'barnaby',
        score: s.stack,
        secondaryLabel: stateTag ? `${formatChipUsd(s.stack)} • ${stateTag}` : formatChipUsd(s.stack),
        handCount: s.folded || s.eliminated ? 0 : s.holeCards.length,
        isActiveTurn: st.phase === 'betting' && st.activeSeatIndex === s.seatIndex,
        isTargetable: false,
        isSelectedTarget: false,
        isDealer: s.seatIndex === st.dealerSeatIndex,
        isSmallBlind: s.seatIndex === st.smallBlindSeatIndex,
        isBigBlind: s.seatIndex === st.bigBlindSeatIndex,
        isFolded: s.folded,
        isAllIn: s.allIn,
        isEliminated: s.eliminated,
        betChips: s.streetBet,
        stackChips: s.stack,
        lastActionShort: seatSnap?.lastActionLabel,
        ...(seatSnap?.lastActionTag ? { lastActionTag: seatSnap.lastActionTag } : {}),
        ...(seatSnap?.lastActionAmount !== undefined
          ? { lastActionAmount: seatSnap.lastActionAmount }
          : {}),
        ...(seatSnap?.caughtBluffCount ? { caughtBluffCount: seatSnap.caughtBluffCount } : {}),
        ...(seatSnap?.chipSplashStyle ? { chipSplashStyle: seatSnap.chipSplashStyle } : {}),
        ...(seatSnap?.tailThumpAudio ? { tailThumpAudio: true } : {}),
        ...(seatSnap?.isTilted
          ? { isTilted: true, tiltedHandsRemaining: seatSnap.tiltedHandsRemaining }
          : {}),
        ...(seatSnap?.revealedHoleCards !== undefined
          ? { revealedHoleCards: seatSnap.revealedHoleCards }
          : {}),
        ...(seatSnap?.showdownRankLabel ? { showdownRankLabel: seatSnap.showdownRankLabel } : {}),
        ...(seatSnap?.allInEquityPct !== undefined
          ? { allInEquityPct: seatSnap.allInEquityPct }
          : {}),
        ...(seatSnap?.allInOutsSummary ? { allInOutsSummary: seatSnap.allInOutsSummary } : {}),
      };
    });

    const maxStack = Math.max(...st.seats.map((s) => s.stack), 0);
    const activeActor =
      st.activeSeatIndex !== null ? st.seats[st.activeSeatIndex] : undefined;

    const diegeticPrompt =
      st.phase === 'match_over'
        ? st.headline
        : st.phase === 'hand_over'
          ? st.headline
          : st.phase === 'all_in_runout'
            ? `ALL-IN RUNOUT • Pot ${formatChipUsd(st.potChips)}`
            : isHumanTurn
              ? legal?.canCheck
                ? `Your turn • Check or Bet (${formatChipUsd(st.potChips)} pot)`
                : `Your turn • ${formatChipUsd(legal?.toCallChips ?? 0)} to call (${formatChipUsd(st.potChips)} pot)`
              : `${activeActor?.name ?? 'Rival'} deciding • Pot ${formatChipUsd(st.potChips)}`;

    return {
      gameId: 'poker_holdem',
      worldId,
      deckId,
      isHumanTurn,
      isHandFocusReady: isHumanTurn,
      phase:
        st.phase === 'match_over'
          ? 'match_over'
          : st.phase === 'hand_over'
            ? 'hand_over'
            : 'playing',
      pond: {
        visible: false,
        count: st.deck.length,
        style: 'neat_stock',
        isClickable: false,
        shimmer: false,
        pebbleLabel: `POT ${formatChipUsd(st.potChips)}`,
      },
      centerCards,
      tableStacks: [],
      rivals,
      humanHand,
      scorepad: {
        gameTitle: 'Texas Hold’em',
        subtitle: `Hand ${st.handNumber} • ${streetLabelMap[st.street]} • ${blindsLabel}`,
        rows: st.seats.map((s, ix) => ({
          name: s.name,
          scoreText: formatChipUsd(s.stack),
          detailText: s.folded
            ? 'Folded'
            : s.allIn
              ? 'ALL-IN'
              : s.streetBet > 0
                ? `Bet ${formatChipUsd(s.streetBet)}`
                : ix === st.dealerSeatIndex
                  ? 'Dealer'
                  : 'In Hand',
          isLeader: s.stack === maxStack && maxStack > 0,
          isActive: st.phase === 'betting' && st.activeSeatIndex === ix,
        })),
        footerPrompt: diegeticPrompt,
      },
      coin: {
        visible: isHumanTurn,
        topLabel: legal?.canCheck ? 'CHECK' : 'CALL',
        subLabel: legal?.canCheck ? 'FREE' : formatChipUsd(legal?.toCallChips ?? 0),
        armed: false,
        enabled: isHumanTurn && Boolean(legal?.canCheck || legal?.canCall),
        accentHex: legal?.canCheck ? '#22c55e' : '#eab308',
      },
      canUndo: false,
      canHint: isHumanTurn,
      hintCaption: this.activeHintCaption,
      diegeticPrompt,
      statusRibbon: {
        actor: activeActor?.name ?? 'Hold’em Table',
        headline: st.headline,
        detail: st.detail,
        tone:
          st.phase === 'all_in_runout'
            ? 'hook'
            : st.phase === 'hand_over' || st.phase === 'match_over'
              ? 'celebration'
              : 'neutral',
      },
      pokerPotChips: st.potChips,
      seatBetChips: seatBetChipsById,
      dealerSeat: resolveSeatCompass(st.dealerSeatIndex, pc),
      communityCards: st.communityCards.map((c) => ({ ...c })),
      pokerBlackjackState: bridge,
      pokerHud,
      blackjackHud: null,
      pokerBroadcastSnapshot: snapshot,
      blackjackBroadcastSnapshot: null,
      ...this.buildCommonVisualTelemetry(),
    };
  }

  private projectBlackjackVisualState(
    worldId: TableSceneVisualState['worldId'],
    deckId: TableSceneVisualState['deckId'],
  ): TableSceneVisualState {
    const pendingDouble = this.pendingBlackjackDoubleReveal;
    const st = pendingDouble ? pendingDouble.preState : this.blackjackState!;
    const snapshot = toBlackjackBroadcastSnapshot(st);
    const bridge = toBlackjackSceneVisual(st);
    const legal = snapshot.legalActions;
    const tableHeatTier = this.computeTableHeatTier();
    const customDealerMascotId = this.config.houseRules?.blackjackDealerMascotId;
    const dealerMascotId = customDealerMascotId ?? this.blackjackResolvedDealerMascotId;
    const dealerName = customDealerMascotId
      ? `${getMascotDef(customDealerMascotId).name} (Dealer)`
      : 'House Dealer';

    const isHumanTurn =
      Boolean(pendingDouble) ||
      st.phase === 'betting' ||
      st.phase === 'player_turn' ||
      (st.phase === 'insurance_offer' && st.activeActorId === 'human');

    const dealerEval =
      !pendingDouble && st.dealerHoleRevealed && st.dealerCards.length > 0
        ? evaluateBlackjackHand(st.dealerCards, false)
        : null;
    const dealerTotalLabel = dealerEval
      ? dealerEval.isBust
        ? `BUST (${dealerEval.total})`
        : dealerEval.isNaturalBlackjack
          ? 'BLACKJACK (21)'
          : dealerEval.isSoft
            ? `Soft ${dealerEval.total}`
            : `${dealerEval.total}`
      : snapshot.dealerUpcard
        ? `Showing ${formatCardBadge(snapshot.dealerUpcard)}`
        : 'Dealer Ready';

    const playerHandTotals: BlackjackHudHandTotal[] = st.humanHands.map((h) => {
      const isPendingDbl = Boolean(pendingDouble && pendingDouble.handIndex === h.handIndex);
      const baseBet = isPendingDbl ? h.betChips * 2 : h.betChips;
      return {
        handIndex: h.handIndex,
        totalLabel: isPendingDbl
          ? `${h.total} + ?`
          : h.isNaturalBlackjack
            ? 'BJ 21'
            : h.total > 21
              ? `BUST (${h.total})`
              : h.isSoft
                ? `Soft ${h.total}`
                : `${h.total}`,
        betChips: baseBet,
        status: isPendingDbl ? 'doubled' : h.status,
        outcome: isPendingDbl ? undefined : h.outcome,
        netPayoutChips: isPendingDbl ? undefined : h.netPayoutChips,
        isActive:
          isPendingDbl ||
          (!pendingDouble &&
            st.phase === 'player_turn' &&
            h.handIndex === st.activeSplitIndex &&
            h.status === 'active'),
      };
    });

    const canAffordMin = Math.floor(st.humanBankrollChips) >= st.config.minBet;
    const currentBet =
      st.phase === 'betting'
        ? st.pendingBetChips
        : playerHandTotals.reduce((acc, h) => acc + h.betChips, 0);
    const activeHumanHand = st.humanHands[st.activeSplitIndex];
    const isHighRiskHit = Boolean(
      !pendingDouble &&
        st.phase === 'player_turn' &&
        legal.canHit &&
        activeHumanHand &&
        !activeHumanHand.isSoft &&
        activeHumanHand.total >= 18 &&
        activeHumanHand.total <= 20,
    );
    const canRebetAndDeal = Boolean(
      !pendingDouble && (st.phase === 'hand_over' || st.phase === 'betting') && canAffordMin,
    );
    const canPlaceSideBet = Boolean(
      !pendingDouble &&
        st.phase === 'betting' &&
        Math.floor(st.humanBankrollChips) - st.pendingBetChips >= 5,
    );

    // Hydrate Graphics 1:1 Blackjack bridge fields (Double-Down sideways squeeze + 3D payout cascade + heat tier!)
    if (pendingDouble && bridge.blackjackSplitHands) {
      const targetSplit = bridge.blackjackSplitHands[pendingDouble.handIndex];
      if (targetSplit) {
        targetSplit.betChips = targetSplit.betChips * 2;
        targetSplit.cards = [...targetSplit.cards, { ...pendingDouble.doubleCard }];
        targetSplit.doubleDownCardId = pendingDouble.cardId;
        targetSplit.isActive = true;
      }
      bridge.blackjackDoubleSqueeze = {
        handIndex: pendingDouble.handIndex,
        cardId: pendingDouble.cardId,
        progress01: pendingDouble.squeezeProgress,
      };
    } else {
      bridge.blackjackDoubleSqueeze = null;
    }
    bridge.blackjackPayoutEvent = pendingDouble ? null : this.lastBlackjackPayoutEvent;
    bridge.tableHeatTier = tableHeatTier;

    const blackjackHud: BlackjackHudTelemetry = {
      phase: pendingDouble ? 'player_turn' : st.phase,
      ruleLabel: `${st.config.deckCount}-Deck ${st.config.ruleSet.toUpperCase()} • ${st.config.payoutRatio}`,
      bankroll: pendingDouble
        ? Math.max(0, st.humanBankrollChips - (st.humanHands[pendingDouble.handIndex]?.betChips ?? 0))
        : st.humanBankrollChips,
      currentBet,
      minBet: st.config.minBet,
      maxBet: Math.min(st.config.maxBet, Math.floor(st.humanBankrollChips)),
      canPlaceBet: !pendingDouble && st.phase === 'betting' && canAffordMin,
      canDeal: !pendingDouble && st.phase === 'betting' && canAffordMin && st.pendingBetChips >= st.config.minBet,
      canHit: !pendingDouble && st.phase === 'player_turn' && legal.canHit,
      canStand: !pendingDouble && st.phase === 'player_turn' && legal.canStand,
      canDouble: !pendingDouble && st.phase === 'player_turn' && legal.canDouble,
      canSplit: !pendingDouble && st.phase === 'player_turn' && legal.canSplit,
      canInsure: !pendingDouble && st.phase === 'insurance_offer' && legal.canTakeInsurance,
      canTakeEvenMoney: !pendingDouble && st.phase === 'insurance_offer' && legal.canTakeEvenMoney,
      canSurrender: !pendingDouble && st.phase === 'player_turn' && legal.canSurrender,
      canRebuy: !pendingDouble && (st.phase === 'betting' || st.phase === 'hand_over') && !canAffordMin,
      insuranceCost: legal.insuranceCostChips,
      activeSplitHandIndex: st.activeSplitIndex,
      dealerTotalLabel,
      dealerUpcardBustPct: snapshot.dealerBustOdds?.bustPct,
      dealerPeekBeat: st.dealerPeekBeat,
      shoeRemaining: pendingDouble
        ? Math.max(0, snapshot.shoe.remainingCards - 1)
        : snapshot.shoe.remainingCards,
      shoeTotal: snapshot.shoe.totalCards,
      cutCardReached: snapshot.shoe.cutCardReached,
      playerHandTotals,
      isHighRiskHit,
      canRebetAndDeal,
      lastBetChips: this.sessionBlackjackLastBetChips,
      lastSideBetChips: this.sessionBlackjackLastSideBetChips,
      lastMainBet: this.sessionBlackjackLastBetChips,
      lastSideBet21Plus3: this.sessionBlackjackLastSideBetChips,
      canPeelDoubleDown: Boolean(pendingDouble),
      doubleDownSqueezePending: Boolean(pendingDouble),
      doubleDownPeelPending: Boolean(pendingDouble),
      doubleDownSqueezeProgress: pendingDouble?.squeezeProgress ?? 0,
      ...(pendingDouble ? { doubleDownCardId: pendingDouble.cardId } : {}),
      hotStreakCount: this.sessionBlackjackWinStreak,
      sideBet21Plus3Chips:
        st.phase === 'betting'
          ? this.pendingBlackjackSideBetChips
          : this.activeBlackjackSideBetResult?.wagerChips ?? 0,
      canPlaceSideBet,
      sideBet21Plus3Result: this.activeBlackjackSideBetResult
        ? {
            ...this.activeBlackjackSideBetResult,
            winningCards: this.activeBlackjackSideBetResult.winningCards.map((c) => ({ ...c })),
          }
        : null,
      ...(dealerMascotId ? { dealerMascotId } : {}),
      dealerName,
    };

    const humanHand: VisualHandCard[] = [];
    for (const h of st.humanHands) {
      const isPendingDbl = Boolean(pendingDouble && pendingDouble.handIndex === h.handIndex);
      const displayCards = isPendingDbl
        ? [...h.cards, pendingDouble!.doubleCard]
        : h.cards;
      displayCards.forEach((c, idx) => {
        const isMaskedDouble = Boolean(isPendingDbl && c.id === pendingDouble!.cardId);
        humanHand.push({
          card: isMaskedDouble
            ? { id: pendingDouble!.cardId, suit: c.suit, rank: c.rank }
            : { ...c },
          clickKey: c.id,
          groupId: `bj-hand-${h.handIndex}`,
          groupKind: st.humanHands.length > 1 ? 'set' : 'pair',
          indexInGroup: idx,
          groupSize: displayCards.length,
          isSelected: st.phase === 'player_turn' && h.handIndex === st.activeSplitIndex,
          isPlayable:
            isMaskedDouble ||
            (!pendingDouble && st.phase === 'player_turn' && h.handIndex === st.activeSplitIndex),
          isHinted: isMaskedDouble,
          ...(isMaskedDouble ? { faceDown: true } : {}),
          splitHandIndex: h.handIndex,
          isDoubleDownCard: isMaskedDouble || h.doubleDownCardId === c.id,
        });
      });
    }

    const dealerCardsFromBridge = bridge.blackjackDealerCards ?? [];
    const centerCards: VisualCenterCard[] = dealerCardsFromBridge.map((dc, idx) => ({
      id: `bj-dealer-${idx}-${dc.faceUp ? dc.card.id : 'hole'}`,
      card: { ...dc.card },
      faceUp: dc.faceUp,
      ownerId: 'dealer',
      offsetX: (idx - (dealerCardsFromBridge.length - 1) / 2) * 0.135,
      offsetZ: -0.18,
      compass: 'north',
    }));

    const rivals: VisualRivalSeat[] = st.tablemates.map((tm, idx) => {
      // North seat belongs strictly to the House Dealer — keep 4P tablemates cleanly on West/East wings!
      const compass: SeatCompass =
        tm.compass === 'east_near' || tm.compass === 'east_far' ? 'east' : 'west';
      const activeHand = tm.hands[tm.activeHandIndex] ?? tm.hands[0];
      const totalBet = tm.hands.reduce((acc, h) => acc + h.betChips, 0);
      return {
        playerId: tm.seatId,
        seatIndex: idx + 1,
        seatCompass: compass,
        compass,
        seatCompass6Max: tm.compass,
        name: tm.name,
        mascotId: tm.mascotId,
        score: tm.bankrollChips,
        secondaryLabel: activeHand
          ? `${formatChipUsd(tm.bankrollChips)} • ${activeHand.isSoft ? `Soft ${activeHand.total}` : activeHand.total}`
          : formatChipUsd(tm.bankrollChips),
        handCount: tm.hands.reduce((acc, h) => acc + h.cards.length, 0),
        isActiveTurn:
          (st.phase === 'tablemate_turn' || st.phase === 'insurance_offer') &&
          st.activeActorId === tm.seatId,
        isTargetable: false,
        isSelectedTarget: false,
        betChips: totalBet,
        stackChips: tm.bankrollChips,
        lastActionShort: tm.lastActionLabel,
      };
    });

    const diegeticPrompt = pendingDouble
      ? ''
      : st.phase === 'betting'
        ? canAffordMin
          ? `Wager ${formatChipUsd(st.pendingBetChips)} • Tap Deal to start`
          : 'Bankroll low — Rebuy chips to deal!'
        : st.phase === 'insurance_offer'
          ? `Dealer shows ${snapshot.dealerUpcard ? formatCardBadge(snapshot.dealerUpcard) : 'A'} • Insurance ${formatChipUsd(legal.insuranceCostChips)}`
          : st.phase === 'dealer_peek'
            ? 'Dealer peeking for Blackjack…'
            : st.phase === 'player_turn'
              ? `Your Hand: ${playerHandTotals[st.activeSplitIndex]?.totalLabel ?? ''} vs Dealer ${dealerTotalLabel}`
              : st.phase === 'tablemate_turn'
                ? `${st.tablemates.find((t) => t.seatId === st.activeActorId)?.name ?? 'Tablemate'} playing…`
                : st.headline;

    return {
      gameId: 'blackjack',
      worldId,
      deckId,
      isHumanTurn,
      isHandFocusReady: st.phase === 'player_turn',
      phase: st.phase === 'hand_over' ? 'hand_over' : 'playing',
      pond: {
        visible: true,
        count: snapshot.shoe.remainingCards,
        style: 'neat_stock',
        isClickable: st.phase === 'player_turn' && legal.canHit,
        shimmer: st.phase === 'player_turn' && legal.canHit,
        pebbleLabel: `SHOE ${snapshot.shoe.remainingCards}`,
      },
      centerCards,
      tableStacks: [],
      rivals,
      humanHand,
      scorepad: {
        gameTitle: 'Blackjack',
        subtitle: `${blackjackHud.ruleLabel} • Hand ${st.handNumber}`,
        rows: [
          {
            name: dealerName,
            scoreText: dealerTotalLabel,
            detailText: `Shoe ${snapshot.shoe.remainingCards}/${snapshot.shoe.totalCards}`,
            isLeader: false,
            isActive: st.phase === 'dealer_peek',
          },
          {
            name: st.humanName,
            scoreText: formatChipUsd(st.humanBankrollChips),
            detailText: playerHandTotals.map((h) => h.totalLabel).join(' / ') || `Bet ${formatChipUsd(st.pendingBetChips)}`,
            isLeader: true,
            isActive: isHumanTurn,
          },
          ...st.tablemates.map((tm) => ({
            name: tm.name,
            scoreText: formatChipUsd(tm.bankrollChips),
            detailText: tm.lastActionLabel ?? 'Seated',
            isLeader: false,
            isActive: st.phase === 'tablemate_turn' && st.activeActorId === tm.seatId,
          })),
        ],
        footerPrompt: diegeticPrompt,
      },
      coin: {
        visible: isHumanTurn,
        topLabel:
          st.phase === 'betting'
            ? 'DEAL'
            : st.phase === 'insurance_offer'
              ? 'NO INS'
              : 'STAND',
        subLabel:
          st.phase === 'betting'
            ? formatChipUsd(st.pendingBetChips)
            : st.phase === 'insurance_offer'
              ? 'SKIP'
              : playerHandTotals[st.activeSplitIndex]?.totalLabel ?? 'HOLD',
        armed: st.phase === 'betting' && blackjackHud.canDeal,
        enabled:
          (st.phase === 'betting' && blackjackHud.canDeal) ||
          st.phase === 'insurance_offer' ||
          (st.phase === 'player_turn' && legal.canStand),
        accentHex: st.phase === 'betting' ? '#eab308' : '#22c55e',
      },
      canUndo: false,
      canHint: isHumanTurn,
      hintCaption: this.activeHintCaption,
      diegeticPrompt,
      statusRibbon: {
        actor: st.phase === 'dealer_peek' ? dealerName : st.humanName,
        headline: st.headline,
        detail: st.detail,
        tone:
          st.phase === 'dealer_peek' || st.phase === 'insurance_offer'
            ? 'hook'
            : st.phase === 'hand_over'
              ? 'celebration'
              : 'neutral',
      },
      blackjackShoe: {
        totalCards: snapshot.shoe.totalCards,
        remainingCards: snapshot.shoe.remainingCards,
        cutCardDepthCards: snapshot.shoe.cutCardDepthCards,
        dealerPeekingHoleCard: snapshot.shoe.dealerPeekingHoleCard,
      },
      pokerBlackjackState: bridge,
      pokerHud: null,
      blackjackHud,
      pokerBroadcastSnapshot: null,
      blackjackBroadcastSnapshot: snapshot,
      ...this.buildCommonVisualTelemetry(),
    };
  }

  private projectGoFishVisualState(
    worldId: TableSceneVisualState['worldId'],
    deckId: TableSceneVisualState['deckId'],
  ): TableSceneVisualState {
    const st = this.goFishSession!.getState();
    this.syncGoFishSelections();
    const human = st.players[0];
    const isHumanTurn = this.goFishSession!.isHumanTurn();
    const capableRanks = isHumanTurn ? this.goFishSession!.getCapableRanksForHuman() : [];
    const customOrdered = this.reconcileCustomOrderedCards(human.hand);
    const telemetry = this.buildCommonVisualTelemetry();
    const seatByPlayerId = new Map(telemetry.seats!.map((s) => [s.playerId, s]));

    const isClub = st.config.rulePreset === 'club';
    const isHumanReply = st.phase === 'awaiting_human_reply' && Boolean(st.pendingHumanReply);
    const replyRank = isHumanReply ? st.pendingHumanReply!.rank : undefined;
    const replyMatchingCount = isHumanReply
      ? human.hand.filter((c) => c.rank === replyRank).length
      : 0;
    const isCardReplyPlayable = (rk: Rank) =>
      isHumanReply && replyMatchingCount > 0 && rk === replyRank;

    const humanHand: VisualHandCard[] = [];
    if (customOrdered !== null) {
      customOrdered.forEach((c) => {
        const replyMatch = isCardReplyPlayable(c.rank);
        humanHand.push({
          card: c,
          clickKey: c.id,
          groupId: `gf-custom-${c.id}`,
          groupKind: 'single',
          indexInGroup: 0,
          groupSize: 1,
          isSelected:
            (isHumanTurn && st.phase === 'awaiting_ask' && this.goFishSelectedRank === c.rank) ||
            replyMatch,
          isPlayable: (isHumanTurn && st.phase === 'awaiting_ask') || replyMatch,
          isHinted: this.hintedRank === c.rank || this.hintedCardIds.has(c.id),
        });
      });
    } else if (this.handSortMode === 'suit') {
      const bySuit = [...human.hand].sort((a, b) =>
        ALTERNATING_SUIT_ORDER[a.suit] !== ALTERNATING_SUIT_ORDER[b.suit]
          ? ALTERNATING_SUIT_ORDER[a.suit] - ALTERNATING_SUIT_ORDER[b.suit]
          : a.rank - b.rank,
      );
      bySuit.forEach((c) => {
        const replyMatch = isCardReplyPlayable(c.rank);
        humanHand.push({
          card: c,
          clickKey: c.id,
          groupId: `gf-suit-${c.suit}`,
          groupKind: 'suit_group',
          indexInGroup: 0,
          groupSize: 1,
          isSelected:
            (isHumanTurn && st.phase === 'awaiting_ask' && this.goFishSelectedRank === c.rank) ||
            replyMatch,
          isPlayable: (isHumanTurn && st.phase === 'awaiting_ask') || replyMatch,
          isHinted: this.hintedRank === c.rank || this.hintedCardIds.has(c.id),
        });
      });
      finalizeContiguousHandGroups(humanHand);
    } else {
      // Group human hand by Rank for Gestalt Pair (x2) & Trio (x3) Brass-Clip Clustering!
      const byRank = new Map<Rank, Card[]>();
      for (const c of [...human.hand].sort((a, b) =>
        a.rank !== b.rank
          ? a.rank - b.rank
          : ALTERNATING_SUIT_ORDER[a.suit] - ALTERNATING_SUIT_ORDER[b.suit],
      )) {
        const arr = byRank.get(c.rank) ?? [];
        arr.push(c);
        byRank.set(c.rank, arr);
      }
      const rankEntries = Array.from(byRank.entries());
      if (this.handSortMode === 'melds') {
        // Put largest near-book clusters first (Trios -> Pairs -> Singles), tie-break rank ascending
        rankEntries.sort((a, b) =>
          b[1].length !== a[1].length ? b[1].length - a[1].length : a[0] - b[0],
        );
      }
      for (const [rk, cards] of rankEntries) {
        const kind: HandGroupKind = cards.length >= 3 ? 'trio' : cards.length === 2 ? 'pair' : 'single';
        const replyMatch = isCardReplyPlayable(rk);
        cards.forEach((c, ix) => {
          humanHand.push({
            card: c,
            clickKey: c.id,
            groupId: `gf-rk-${rk}`,
            groupKind: kind,
            indexInGroup: ix,
            groupSize: cards.length,
            isSelected:
              (isHumanTurn && st.phase === 'awaiting_ask' && this.goFishSelectedRank === rk) ||
              replyMatch,
            isPlayable: (isHumanTurn && st.phase === 'awaiting_ask') || replyMatch,
            isHinted: this.hintedRank === rk || this.hintedCardIds.has(c.id),
          });
        });
      }
    }

    const lastGfEv = st.history[st.history.length - 1];
    const targetName =
      st.players.find((p) => p.id === this.goFishSelectedTargetId)?.name ?? st.players[1]?.name ?? 'Rival';
    const pc = st.players.length as 2 | 3;

    const rivals: VisualRivalSeat[] = st.players.slice(1).map((p, rIdx) => {
      const seatIndex = rIdx + 1;
      const compass = resolveSeatCompass(seatIndex, pc);
      const seatMeta = seatByPlayerId.get(p.id);
      const tell = st.activeTell && st.activeTell.playerId === p.id ? st.activeTell : undefined;
      const isPendingAsker = Boolean(isHumanReply && st.pendingHumanReply?.askerId === p.id);
      const isSpeaker =
        isPendingAsker ||
        (Boolean(lastGfEv && lastGfEv.actorId === p.id && lastGfEv.kind !== 'deal') &&
          st.bannerActor === p.name &&
          !/^(Your |You |Tap |Spin |Pass )/i.test(st.bannerHeadline));
      return {
        playerId: p.id,
        seatIndex,
        seatCompass: compass,
        compass,
        name: p.name,
        mascotId: p.mascotId ?? 'mochi',
        score: isClub ? p.score : p.meldsCount,
        secondaryLabel: isClub
          ? `${p.score} pts • ${pluralUnit(p.meldsCount, 'set')}`
          : pluralUnit(p.meldsCount, 'Book'),
        handCount: p.hand.length,
        isActiveTurn: st.activePlayerIndex === seatIndex,
        isTargetable: isHumanTurn && st.phase === 'awaiting_ask' && p.hand.length > 0,
        isSelectedTarget: this.goFishSelectedTargetId === p.id,
        lastActionShort: seatMeta?.lastActionShort,
        activeTellKind: tell?.kind,
        activeTell: tell
          ? { kind: tell.kind, slotIndices: tell.slotIndices, caption: tell.hintCaption }
          : undefined,
        speechSlip: isSpeaker
          ? { headline: st.bannerHeadline, detail: st.bannerDetail, tone: st.bannerTone }
          : undefined,
      };
    });

    const tableStacks: VisualTableStack[] = st.melds.map((m) => {
      const canCap = capableRanks.includes(m.rank) && m.kind === 'trio' && !m.cappedById;
      const ownerSeat = seatByPlayerId.get(m.ownerId);
      const isCompleteBook = m.kind === 'book' || m.cards.length >= 4 || Boolean(m.cappedById);
      return {
        id: m.id,
        ownerId: m.ownerId,
        ownerCompass: ownerSeat?.seatCompass ?? (m.ownerId === human.id ? 'south' : 'north'),
        ownerName: ownerSeat?.name,
        stackKind: isCompleteBook ? 'book' : 'trio',
        side: m.ownerId === human.id ? 'left' : 'right',
        cards: m.cards,
        faceUp: true,
        sealLabel: undefined,
        sealColor: isCompleteBook ? '#9E1B22' : '#B88428',
        isClickable: canCap,
        clickActionId: canCap ? `cap:${m.rank}` : undefined,
        shimmer: canCap,
      };
    });

    const maxScore = Math.max(...st.players.map((p) => (isClub ? p.score : p.meldsCount)));
    const pondReplyClickable = isHumanReply && replyMatchingCount === 0;
    const isStaleRivalFishingHandoff =
      isHumanTurn &&
      st.phase === 'awaiting_ask' &&
      !isHumanReply &&
      st.bannerActor !== human.name &&
      /went fishing|hook missed — go fish|pond empty/i.test(st.bannerHeadline);
    const effectiveBannerActor = isStaleRivalFishingHandoff ? human.name : st.bannerActor;
    const effectiveBannerHeadline = isStaleRivalFishingHandoff
      ? 'Your turn — ask for a rank'
      : st.bannerHeadline;
    const effectiveBannerDetail = isStaleRivalFishingHandoff
      ? `Tap a card in hand to ask ${targetName}.`
      : st.bannerDetail;
    const effectiveBannerTone = isStaleRivalFishingHandoff ? 'neutral' : st.bannerTone;

    return {
      ...telemetry,
      gameId: 'go_fish',
      worldId,
      deckId,
      isHumanTurn,
      isHandFocusReady: isHumanTurn && st.phase === 'awaiting_ask',
      phase: st.phase === 'match_over' ? 'match_over' : st.phase === 'hand_over' ? 'hand_over' : 'playing',
      pond: {
        visible: true,
        count: st.pond.length,
        style: 'fanned_pond',
        isClickable: (isHumanTurn && st.phase === 'awaiting_pond_tap') || pondReplyClickable,
        shimmer: (isHumanTurn && st.phase === 'awaiting_pond_tap') || pondReplyClickable,
        pebbleLabel: String(st.pond.length),
      },
      centerCards: [],
      tableStacks,
      rivals,
      humanHand,
      scorepad: {
        gameTitle: 'Go Fish',
        subtitle: `${isClub ? 'Club Rules' : 'Classic'} • Hand ${st.handNumber}`,
        rows: st.players.map((p, ix) => ({
          name: p.name,
          scoreText: isClub ? `${p.score}` : `${p.meldsCount}`,
          detailText: `${pluralUnit(p.meldsCount, isClub ? 'set' : 'Book')} • ${pluralUnit(p.hand.length, 'card')}`,
          isLeader: (isClub ? p.score : p.meldsCount) === maxScore && maxScore > 0,
          isActive: st.activePlayerIndex === ix,
        })),
        footerPrompt:
          st.phase === 'awaiting_pond_tap'
            ? 'Go Fish! Tap center Pond to draw'
            : isHumanReply
              ? replyMatchingCount > 0
                ? `Tap your ${getRankPluralLabel(replyRank!)} to hand over!`
                : 'Tap center Pond to say Go Fish!'
              : isHumanTurn && this.goFishSelectedRank
                ? `Ask ${targetName} for ${getRankPluralLabel(this.goFishSelectedRank)}`
                : effectiveBannerHeadline,
      },
      coin: {
        visible: isClub,
        topLabel: 'HOOK',
        subLabel: this.goFishHookArmed ? 'ARMED ×2' : '×2',
        armed: isClub && this.goFishHookArmed,
        enabled: isClub && isHumanTurn && st.phase === 'awaiting_ask',
      },
      canUndo: this.canUndo(),
      canHint:
        isHumanTurn &&
        (st.phase === 'awaiting_ask' ||
          st.phase === 'awaiting_pond_tap' ||
          st.phase === 'awaiting_human_reply'),
      hintCaption: this.activeHintCaption,
      diegeticPrompt: isHumanReply && st.pendingHumanReply
        ? replyMatchingCount > 0
          ? `${st.pendingHumanReply.askerName} asked for ${getRankPluralLabel(st.pendingHumanReply.rank)} — tap to hand over ${replyMatchingCount}×${getRankShortLabel(st.pendingHumanReply.rank)}`
          : `${st.pendingHumanReply.askerName} asked for ${getRankPluralLabel(st.pendingHumanReply.rank)} — tap Pond for Go Fish!`
        : st.phase === 'awaiting_pond_tap'
          ? 'Go Fish! Tap center Pond to draw'
          : isHumanTurn && st.phase === 'awaiting_ask' && this.goFishSelectedRank
            ? `Tap ${getRankShortLabel(this.goFishSelectedRank)} again or tap ${targetName} to ask for ${getRankPluralLabel(this.goFishSelectedRank)}`
            : isHumanTurn && st.phase === 'awaiting_ask'
              ? 'Your turn — ask for a rank'
              : undefined,
      statusRibbon: {
        actor: effectiveBannerActor,
        headline: effectiveBannerHeadline,
        detail: effectiveBannerDetail,
        tone: effectiveBannerTone,
      },
    };
  }

  private projectWarVisualState(
    worldId: TableSceneVisualState['worldId'],
    deckId: TableSceneVisualState['deckId'],
  ): TableSceneVisualState {
    const st = this.warState!;
    const [human, cpu] = st.players;
    const hTotal = getTotalWarCards(human);
    const cTotal = getTotalWarCards(cpu);
    const customReserve = this.reconcileCustomOrderedCards(human.reserve);
    const telemetry = this.buildCommonVisualTelemetry();
    const cpuSeatMeta = telemetry.seats!.find((s) => s.playerId === cpu.id);

    const orderedReserve =
      customReserve ??
      (!this.hasExplicitHandSortOverride
        ? [...human.reserve]
        : [...human.reserve].sort((a, b) => {
            if (this.handSortMode === 'suit') {
              return ALTERNATING_SUIT_ORDER[a.suit] !== ALTERNATING_SUIT_ORDER[b.suit]
                ? ALTERNATING_SUIT_ORDER[a.suit] - ALTERNATING_SUIT_ORDER[b.suit]
                : a.rank - b.rank;
            }
            if (this.handSortMode === 'melds') {
              return b.rank !== a.rank
                ? b.rank - a.rank
                : ALTERNATING_SUIT_ORDER[a.suit] - ALTERNATING_SUIT_ORDER[b.suit];
            }
            return a.rank !== b.rank
              ? a.rank - b.rank
              : ALTERNATING_SUIT_ORDER[a.suit] - ALTERNATING_SUIT_ORDER[b.suit];
          }));

    const isFaceDownWar = st.config.mode !== 'tactical';
    const humanHand: VisualHandCard[] = orderedReserve.map((c) => ({
      card: c,
      clickKey: c.id,
      groupId: c.id,
      groupKind: 'single',
      indexInGroup: 0,
      groupSize: 1,
      isSelected: false,
      isPlayable: st.phase !== 'match_over',
      isHinted: this.hintedCardIds.has(c.id),
      faceDown: isFaceDownWar,
    }));

    const isAwaitingBurnLay =
      st.phase === 'in_war_tie' && st.warStakesLaidCount < st.warRequiredBurnCount;
    const isAwaitingChampionFlip =
      st.phase === 'in_war_tie' && st.warStakesLaidCount >= st.warRequiredBurnCount;

    const centerCards: VisualCenterCard[] = [];
    if (st.pot.length > 0) {
      // Active War Tie Cascade on the Leather Duel Mat: honor visibleBurnPairs so 1-2-3-FLIP builds suspense beat-by-beat!
      const visibleBeats = this.activeWarTieStage
        ? this.activeWarTieStage.beats
            .filter((b) => b.beatIndex <= this.activeWarTieStage!.visibleBurnPairs)
            .slice(-10)
        : undefined;
      if (visibleBeats && visibleBeats.length > 0) {
        const curStep = this.activeWarTieStage!.stepIndex;
        let lastHumanCardIdx = -1;
        visibleBeats.forEach((b, idx) => {
          if (b.ownerCompass === 'south') lastHumanCardIdx = idx;
        });
        visibleBeats.forEach((beat, ix) => {
          const isHumanOwner = beat.ownerCompass === 'south';
          const isActiveStepBeat =
            beat.faceUp || (curStep > 0 && beat.beatIndex === curStep);
          const isFlipProxy = ix === lastHumanCardIdx && st.phase !== 'match_over';
          centerCards.push({
            id: beat.id,
            card: beat.card,
            faceUp: beat.faceUp,
            ownerId: isHumanOwner ? 'human' : cpu.id,
            offsetX: -0.16 + Math.floor(ix / 2) * 0.068,
            offsetZ: isHumanOwner ? -0.155 : -0.265,
            offsetY: ix * 0.0016,
            rotY: ((ix % 3) - 1) * 0.05,
            isClickable: isFlipProxy || undefined,
            clickActionId: isFlipProxy ? 'war_flip' : undefined,
            highlight: isActiveStepBeat ? 'selected' : 'none',
            compass: beat.ownerCompass,
            revealDelayMs: beat.revealDelayMs,
            beatLabel: beat.beatLabel,
          });
        });
      } else {
        const tail = st.pot.slice(-10);
        let lastHumanIdx = -1;
        tail.forEach((e, idx) => {
          if (e.ownerId === 'human') lastHumanIdx = idx;
        });
        tail.forEach((entry, ix) => {
          const isHumanOwner = entry.ownerId === 'human';
          const isFlipProxy = ix === lastHumanIdx && st.phase !== 'match_over';
          centerCards.push({
            id: `war-pot-${ix}-${entry.card.id}`,
            card: entry.card,
            faceUp: entry.faceUp,
            ownerId: isHumanOwner ? 'human' : cpu.id,
            offsetX: -0.16 + Math.floor(ix / 2) * 0.068,
            offsetZ: isHumanOwner ? -0.155 : -0.265,
            offsetY: ix * 0.0016,
            rotY: ((ix % 3) - 1) * 0.05,
            isClickable: isFlipProxy || undefined,
            clickActionId: isFlipProxy ? 'war_flip' : undefined,
            highlight: entry.faceUp ? 'selected' : 'none',
            compass: isHumanOwner ? 'south' : 'north',
          });
        });
      }
    } else if (this.warPotCleared) {
      // Clean post-win sweep completed: center mat is cleared to [] BEFORE the next flip!
    } else if (this.activeWarTieStage?.stage === 'war_resolved' && st.lastDuel) {
      // Multi-beat War Showdown Resolution: preserve ALL staked pot (up to 14 cards for Double War!) + crowning War Champions face-up!
      const stakedBeats = this.activeWarTieStage.beats.slice(0, -2).slice(-14);
      const compactSpread = stakedBeats.length > 8;
      const startX = compactSpread ? -0.22 : -0.18;
      const stepX = compactSpread ? 0.044 : 0.058;
      stakedBeats.forEach((beat, ix) => {
        const isHumanOwner = beat.ownerCompass === 'south';
        centerCards.push({
          id: beat.id,
          card: beat.card,
          faceUp: beat.faceUp,
          ownerId: isHumanOwner ? 'human' : cpu.id,
          offsetX: startX + Math.floor(ix / 2) * stepX,
          offsetZ: isHumanOwner ? -0.155 : -0.265,
          offsetY: ix * 0.0014,
          rotY: ((ix % 3) - 1) * 0.04,
          highlight: 'none',
          compass: beat.ownerCompass,
          revealDelayMs: 0,
          beatLabel: beat.beatLabel,
        });
      });
      centerCards.push(
        {
          id: `war-champ-h-${st.lastDuel.humanCard.id}`,
          card: st.lastDuel.humanCard,
          faceUp: true,
          ownerId: 'human',
          offsetX: 0.12,
          offsetZ: -0.165,
          offsetY: 0.014,
          rotY: -0.04,
          isClickable: st.phase !== 'match_over',
          clickActionId: 'war_flip',
          highlight: st.lastDuel.winnerId === 'human' ? 'winner' : 'none',
          compass: 'south',
          revealDelayMs: 0,
          beatLabel: 'FLIP!',
        },
        {
          id: `war-champ-c-${st.lastDuel.cpuCard.id}`,
          card: st.lastDuel.cpuCard,
          faceUp: true,
          ownerId: cpu.id,
          offsetX: 0.14,
          offsetZ: -0.275,
          offsetY: 0.014,
          rotY: 0.05,
          highlight: st.lastDuel.winnerId === cpu.id ? 'winner' : 'none',
          compass: 'north',
          revealDelayMs: 0,
          beatLabel: 'FLIP!',
        },
      );
    } else if (st.lastDuel) {
      centerCards.push(
        {
          id: `war-last-h-${st.lastDuel.humanCard.id}`,
          card: st.lastDuel.humanCard,
          faceUp: true,
          ownerId: 'human',
          offsetX: -0.02,
          offsetZ: -0.165,
          rotY: -0.05,
          isClickable: st.phase !== 'match_over',
          clickActionId: 'war_flip',
          highlight: st.lastDuel.winnerId === 'human' ? 'winner' : 'none',
          compass: 'south',
        },
        {
          id: `war-last-c-${st.lastDuel.cpuCard.id}`,
          card: st.lastDuel.cpuCard,
          faceUp: true,
          ownerId: cpu.id,
          offsetX: 0.02,
          offsetZ: -0.275,
          rotY: 0.06,
          highlight: st.lastDuel.winnerId === cpu.id ? 'winner' : 'none',
          compass: 'north',
        },
      );
    }

    const tableStacks: VisualTableStack[] = [];
    if (human.spoils.length > 0) {
      tableStacks.push({
        id: 'war-spoils-human',
        ownerId: 'human',
        ownerCompass: 'south',
        stackKind: 'war_spoils',
        side: 'left',
        cards: human.spoils.slice(-4),
        faceUp: false,
        sealLabel: String(human.spoils.length),
        sealColor: '#2C7A52',
      });
    }
    const cpuFaceDownPile = isFaceDownWar ? [...cpu.drawDeck, ...cpu.reserve] : cpu.drawDeck;
    if (cpuFaceDownPile.length > 0) {
      tableStacks.push({
        id: 'war-draw-cpu',
        ownerId: 'cpu-1',
        ownerCompass: 'north',
        stackKind: 'war_deck',
        side: 'right',
        cards: cpuFaceDownPile.slice(-4),
        faceUp: false,
        sealLabel: String(cpuFaceDownPile.length),
        sealColor: '#9E1B22',
      });
    }
    if (cpu.spoils.length > 0) {
      tableStacks.push({
        id: 'war-spoils-cpu',
        ownerId: 'cpu-1',
        ownerCompass: 'north',
        stackKind: 'war_spoils',
        side: 'right',
        cards: cpu.spoils.slice(-4),
        faceUp: false,
        sealLabel: String(cpu.spoils.length),
        sealColor: '#9E1B22',
      });
    }

    const humanDrawPileCount = isFaceDownWar
      ? human.drawDeck.length + human.reserve.length
      : human.drawDeck.length;
    const cpuDrawPileCount = cpuFaceDownPile.length;
    const lastWinnerId = st.lastRoundWinnerId ?? st.lastDuel?.winnerId;
    const lastWinnerCompass: 'south' | 'north' | undefined =
      lastWinnerId === 'human' ? 'south' : lastWinnerId ? 'north' : undefined;
    const lastRoundWasWar = Boolean(st.lastRoundWasWar ?? st.lastDuel?.wasWar);
    const lastRoundPotCards: Card[] =
      st.lastRoundPotCards && st.lastRoundPotCards.length > 0
        ? st.lastRoundPotCards.map((e) => ({ ...e.card }))
        : st.lastDuel
          ? [{ ...st.lastDuel.humanCard }, { ...st.lastDuel.cpuCard }]
          : [];
    const hasStolenWarRoyals = Boolean(
      lastRoundWasWar &&
        (this.activeWarSpoilsReveal?.stolenFromLoserRoyals?.some((c) => c.rank >= 13) ||
          (this.activeWarTieStage?.warDepth ?? 1) >= 2),
    );
    const isRoyalSkirmishClash = Boolean(
      !lastRoundWasWar &&
        st.lastDuel &&
        Math.max(st.lastDuel.humanCard.rank, st.lastDuel.cpuCard.rank) === 14 &&
        Math.min(st.lastDuel.humanCard.rank, st.lastDuel.cpuCard.rank) >= 12,
    );
    const recommendedCollectHoldMs = lastRoundWasWar
      ? hasStolenWarRoyals
        ? 3000
        : 2650
      : isRoyalSkirmishClash
        ? 1200
        : 1150;
    const warVisualState: WarVisualState = {
      warStakesLaidCount: st.warStakesLaidCount,
      warRequiredBurnCount: st.warRequiredBurnCount,
      awaitingBurnLay: isAwaitingBurnLay,
      awaitingChampionFlip: isAwaitingChampionFlip,
      humanDrawPileCount,
      humanWonPileCount: human.spoils.length,
      cpuDrawPileCount,
      cpuWonPileCount: cpu.spoils.length,
      ...(lastWinnerId ? { lastRoundWinnerId: lastWinnerId } : {}),
      ...(lastWinnerCompass ? { lastRoundWinnerCompass: lastWinnerCompass } : {}),
      lastRoundPotCards,
      lastRoundWasWar,
      collectPending: this.warPotCollectPending,
      potCleared: this.warPotCleared,
      recommendedCollectHoldMs,
      recycledWonPilePlayerIds: [...this.lastWarRecycledPlayerIds],
    };

    return {
      ...telemetry,
      warVisualState,
      gameId: 'classic_war',
      worldId,
      deckId,
      isHumanTurn: st.phase !== 'match_over',
      isHandFocusReady: st.config.mode === 'tactical' && st.phase !== 'match_over',
      phase: st.phase === 'match_over' ? 'match_over' : 'playing',
      pond: {
        visible: humanDrawPileCount > 0,
        count: humanDrawPileCount,
        style: 'neat_stock',
        isClickable: (st.config.mode !== 'tactical' || isAwaitingBurnLay) && st.phase !== 'match_over',
        shimmer: st.phase === 'in_war_tie',
        pebbleLabel: '',
      },
      centerCards,
      tableStacks,
      rivals: [
        (() => {
          const lastWar = st.history[st.history.length - 1];
          const cpuSlip =
            lastWar && lastWar.kind === 'war_tie'
              ? {
                  headline:
                    st.config.warTieBurnCount === 1
                      ? 'WAR! One down, one up!'
                      : 'WAR! Three down, one up!',
                  detail: `${getRankShortLabel(lastWar.cpuCard.rank)}${getSuitSymbol(lastWar.cpuCard.suit)} clashes head-on!`,
                  tone: 'hook' as const,
                }
              : lastWar && lastWar.winnerId === cpu.id
                ? {
                    headline: `${getRankShortLabel(lastWar.cpuCard.rank)}${getSuitSymbol(lastWar.cpuCard.suit)} claims the skirmish!`,
                    detail: `+${pluralUnit(lastWar.potSize, 'card')} swept`,
                    tone: 'warning' as const,
                  }
                : undefined;
          return {
            playerId: cpu.id,
            seatIndex: 1,
            seatCompass: 'north' as const,
            compass: 'north' as const,
            name: cpu.name,
            mascotId: cpu.mascotId ?? 'barnaby',
            score: cTotal,
            secondaryLabel: `${pluralUnit(cTotal, 'card')} • ${pluralUnit(cpu.warsWon, 'War')}`,
            handCount: !isFaceDownWar && cTotal > 0 ? Math.max(1, cpu.reserve.length) : 0,
            isActiveTurn: false,
            isTargetable: false,
            isSelectedTarget: false,
            lastActionShort: cpuSeatMeta?.lastActionShort,
            speechSlip: cpuSlip,
          };
        })(),
      ],
      humanHand,
      scorepad: {
        gameTitle:
          st.config.mode === 'blitz'
            ? 'War · Blitz 26'
            : st.config.mode === 'tactical'
              ? 'War · 3-Card Hand'
              : 'Classic War',
        subtitle:
          st.config.mode === 'blitz'
            ? st.roundNumber > st.maxRounds
              ? 'Sudden-Death Tiebreak'
              : `Blitz Round ${st.roundNumber} / ${st.maxRounds}`
            : `Round ${st.roundNumber} / ${st.maxRounds}`,
        rows: [
          {
            name: human.name,
            scoreText: `${hTotal}`,
            detailText: `${pluralUnit(human.roundsWon, 'skirmish', 'skirmishes')} • ${pluralUnit(human.warsWon, 'War')}`,
            isLeader: hTotal >= cTotal,
            isActive: true,
          },
          {
            name: cpu.name,
            scoreText: `${cTotal}`,
            detailText: `${pluralUnit(cpu.roundsWon, 'skirmish', 'skirmishes')} • ${pluralUnit(cpu.warsWon, 'War')}`,
            isLeader: cTotal > hTotal,
            isActive: false,
          },
        ],
        footerPrompt:
          isAwaitingBurnLay
            ? hTotal <= 1
              ? `ALL-IN on your final Champion — tap for burn ${st.warStakesLaidCount + 1} of ${st.warRequiredBurnCount}!`
              : `War! Tap to lay burn card ${st.warStakesLaidCount + 1} of ${st.warRequiredBurnCount}!`
            : isAwaitingChampionFlip
              ? st.config.mode === 'tactical'
                ? 'Pick your War Champion from your 3-Card Reserve!'
                : 'FLIP FOR WAR! Tap to reveal your Champion!'
              : st.config.mode === 'tactical'
                ? 'Tap any Soldier in your 3-Card Reserve!'
                : 'Tap Flip Card or your face-down top card!',
      },
      coin: {
        visible: true,
        topLabel: isAwaitingBurnLay
          ? `LAY ${st.warStakesLaidCount + 1}/${st.warRequiredBurnCount}`
          : isAwaitingChampionFlip
            ? 'FLIP WAR!'
            : 'FLIP',
        subLabel:
          isAwaitingBurnLay
            ? `${st.pot.length} STAKED`
            : st.pot.length > 0
              ? `${st.pot.length + 2} POT`
              : st.config.mode === 'blitz'
                ? st.roundNumber > st.maxRounds
                  ? 'TIEBREAK'
                  : `R${st.roundNumber}/${st.maxRounds}`
                : `R${st.roundNumber}`,
        armed: st.phase === 'in_war_tie',
        enabled: st.phase !== 'match_over',
      },
      canUndo: this.canUndo(),
      canHint: st.phase !== 'match_over',
      hintCaption: this.activeHintCaption,
      diegeticPrompt: isAwaitingBurnLay
        ? hTotal <= 1
          ? `ALL-IN! Tap as ${shortPartnerName(cpu.name)} lays burn ${st.warStakesLaidCount + 1} of ${st.warRequiredBurnCount}`
          : `War! Tap to lay burn card ${st.warStakesLaidCount + 1} of ${st.warRequiredBurnCount}`
        : isAwaitingChampionFlip
          ? isFaceDownWar
            ? 'WAR! Tap your face-down card to flip for the pot'
            : 'WAR! Tap a Reserve Champion to flip for the pot'
          : st.phase !== 'match_over'
            ? st.config.mode === 'tactical'
              ? 'Choose 1 of your 3 Reserve Cards to duel'
              : st.config.mode === 'blitz' && st.roundNumber > st.maxRounds
                ? 'TIED 26–26! Sudden-Death Flip decides Blitz 26!'
                : st.config.mode === 'blitz' && st.roundNumber === st.maxRounds
                  ? 'FINAL BLITZ FLIP (26/26) — Flip to settle the match!'
                  : st.config.mode === 'blitz' && st.roundNumber >= st.maxRounds - 2
                    ? `Blitz Sprint (${st.roundNumber}/${st.maxRounds}) — Flip to seal the lead!`
                    : 'Tap Flip Card or your Left Deck to battle'
            : undefined,
    };
  }

  private projectCrazyEightsVisualState(
    worldId: TableSceneVisualState['worldId'],
    deckId: TableSceneVisualState['deckId'],
  ): TableSceneVisualState {
    const st = this.crazyState!;
    const human = st.players[0];
    const isHumanTurn =
      st.activePlayerIndex === 0 && (st.phase === 'playing' || st.phase === 'choosing_wild_suit');
    const customOrdered = this.reconcileCustomOrderedCards(human.hand);
    const telemetry = this.buildCommonVisualTelemetry();
    const seatByPlayerId = new Map(telemetry.seats!.map((s) => [s.playerId, s]));
    const pc = st.players.length as 2 | 3 | 4;

    let humanHand: VisualHandCard[];
    if (customOrdered !== null) {
      humanHand = customOrdered.map((c) => {
        const rulePlayable = isCrazyEightsCardPlayable(st, c);
        const playable = isHumanTurn && st.phase === 'playing' && rulePlayable;
        return {
          card: c,
          clickKey: c.id,
          groupId: `c8-custom-${c.id}`,
          groupKind: 'single',
          indexInGroup: 0,
          groupSize: 1,
          isSelected: false,
          isPlayable: playable,
          isHinted: this.hintedCardIds.has(c.id),
        };
      });
    } else {
      const rankCounts = new Map<Rank, number>();
      const playableRankCounts = new Map<Rank, number>();
      const holdRankCounts = new Map<Rank, number>();
      for (const c of human.hand) {
        rankCounts.set(c.rank, (rankCounts.get(c.rank) ?? 0) + 1);
        if (isCrazyEightsCardPlayable(st, c)) {
          playableRankCounts.set(c.rank, (playableRankCounts.get(c.rank) ?? 0) + 1);
        } else {
          holdRankCounts.set(c.rank, (holdRankCounts.get(c.rank) ?? 0) + 1);
        }
      }

      const sorted = [...human.hand].sort((a, b) => {
        if (this.handSortMode === 'rank') {
          return a.rank !== b.rank
            ? a.rank - b.rank
            : ALTERNATING_SUIT_ORDER[a.suit] - ALTERNATING_SUIT_ORDER[b.suit];
        }
        if (this.handSortMode === 'melds') {
          const aPlay = isCrazyEightsCardPlayable(st, a);
          const bPlay = isCrazyEightsCardPlayable(st, b);
          if (aPlay !== bPlay) return aPlay ? -1 : 1;
          const bucket = aPlay ? playableRankCounts : holdRankCounts;
          const aCnt = bucket.get(a.rank) ?? 1;
          const bCnt = bucket.get(b.rank) ?? 1;
          if (bCnt !== aCnt) return bCnt - aCnt;
          return a.rank !== b.rank
            ? a.rank - b.rank
            : ALTERNATING_SUIT_ORDER[a.suit] - ALTERNATING_SUIT_ORDER[b.suit];
        }
        // 'suit' (default)
        return ALTERNATING_SUIT_ORDER[a.suit] !== ALTERNATING_SUIT_ORDER[b.suit]
          ? ALTERNATING_SUIT_ORDER[a.suit] - ALTERNATING_SUIT_ORDER[b.suit]
          : a.rank - b.rank;
      });

      humanHand = finalizeContiguousHandGroups(
        sorted.map((c) => {
          const rulePlayable = isCrazyEightsCardPlayable(st, c);
          const playable = isHumanTurn && st.phase === 'playing' && rulePlayable;
          const isMeldsMode = this.handSortMode === 'melds';
          const isRankMode = this.handSortMode === 'rank';
          const rkCount = isMeldsMode
            ? (rulePlayable ? playableRankCounts : holdRankCounts).get(c.rank) ?? 1
            : rankCounts.get(c.rank) ?? 1;
          const isRankGrouped = isRankMode || isMeldsMode;
          const groupKind: HandGroupKind = isRankGrouped
            ? rkCount >= 3
              ? 'set'
              : rkCount === 2
                ? 'pair'
                : 'single'
            : 'suit_group';
          const groupId = isMeldsMode
            ? `c8-${rulePlayable ? 'play' : 'hold'}-rk-${c.rank}`
            : isRankMode
              ? `c8-rk-${c.rank}`
              : `c8-${c.suit}`;
          return {
            card: c,
            clickKey: c.id,
            groupId,
            groupKind,
            indexInGroup: 0,
            groupSize: 1,
            isSelected: false,
            isPlayable: playable,
            isHinted: this.hintedCardIds.has(c.id),
          };
        }),
      );
    }

    const isChoosingWild = st.phase === 'choosing_wild_suit';
    const centerCards: VisualCenterCard[] = (isChoosingWild
      ? st.discardPile.slice(-1)
      : st.discardPile.slice(-3)
    ).map((c, ix, arr) => ({
      id: `c8-disc-${ix}-${c.id}`,
      card: c,
      faceUp: true,
      offsetX: isChoosingWild ? 0 : 0.135 + (ix - (arr.length - 1)) * 0.008,
      offsetZ: isChoosingWild ? -0.054 : -0.225,
      offsetY: isChoosingWild ? 0.002 : ix * 0.0018,
      rotY: isChoosingWild ? 0 : (ix - 1) * 0.1,
      highlight: ix === arr.length - 1 ? 'selected' : 'none',
    }));

    const target = getCrazyEightsTargetScore(st.config.targetMode);
    const maxScore = Math.max(...st.players.map((p) => p.score));
    const canDrawStock =
      isHumanTurn &&
      st.phase === 'playing' &&
      !st.hasDrawnThisTurn;

    const crazyEightsWildDeclared = Boolean(st.isWildSuitDeclared);
    const crazyEightsShowdownStacks: VisualTableStack[] = [];
    if (st.phase === 'hand_over' || st.phase === 'match_over') {
      st.players.forEach((p, ix) => {
        if (p.hand.length === 0) return;
        const compass = resolveSeatCompass(ix, pc);
        const sortedPenaltyCards = [...p.hand]
          .map((c) => ({ ...c }))
          .sort((a, b) => {
            const pa = getCrazyEightsCardPenalty(a);
            const pb = getCrazyEightsCardPenalty(b);
            if (pb !== pa) return pb - pa;
            return ALTERNATING_SUIT_ORDER[a.suit] !== ALTERNATING_SUIT_ORDER[b.suit]
              ? ALTERNATING_SUIT_ORDER[a.suit] - ALTERNATING_SUIT_ORDER[b.suit]
              : b.rank - a.rank;
          });
        const seatPenaltyPts = sortedPenaltyCards.reduce(
          (sum, c) => sum + getCrazyEightsCardPenalty(c),
          0,
        );
        crazyEightsShowdownStacks.push({
          id: `c8-sd-penalty-${p.id}`,
          ownerId: p.id,
          ownerCompass: compass,
          ownerName: p.name,
          stackKind: 'book',
          side: compass === 'south' ? 'left' : 'right',
          cards: sortedPenaltyCards,
          faceUp: true,
          sealLabel: `+${seatPenaltyPts}`,
          sealColor: '#9E3B33',
        });
      });
    }

    return {
      ...telemetry,
      gameId: 'crazy_eights',
      worldId,
      deckId,
      isHumanTurn,
      isHandFocusReady: isHumanTurn && st.phase === 'playing',
      phase:
        st.phase === 'choosing_wild_suit'
          ? 'choosing_wild_suit'
          : st.phase === 'match_over'
            ? 'match_over'
            : st.phase === 'hand_over'
              ? 'hand_over'
              : 'playing',
      pond: {
        visible: st.stock.length > 0 || st.discardPile.length > 1,
        count: st.stock.length,
        style: 'neat_stock',
        isClickable: canDrawStock,
        shimmer: canDrawStock && !humanHand.some((h) => h.isPlayable),
        pebbleLabel: `${getSuitSymbol(st.activeSuit)}${st.stock.length}`,
      },
      activeWildSuit: st.activeSuit,
      crazyEightsWildDeclared,
      centerCards,
      tableStacks: crazyEightsShowdownStacks,
      rivals: st.players.slice(1).map((p, rIdx) => {
        const seatIndex = rIdx + 1;
        const compass = resolveSeatCompass(seatIndex, pc);
        const seatMeta = seatByPlayerId.get(p.id);
        const lastC8 = st.history[st.history.length - 1];
        const spokeLast = Boolean(lastC8 && lastC8.actorId === p.id && lastC8.kind !== 'deal');
        const c8Slip = spokeLast
          ? {
              headline:
                lastC8.kind === 'play_card'
                  ? lastC8.card?.rank === 8 && lastC8.chosenSuit
                    ? `Wild 8! Suit is ${formatSuitTitleWithSymbol(lastC8.chosenSuit)}!`
                    : `Played ${lastC8.card ? `${getRankShortLabel(lastC8.card.rank)}${getSuitSymbol(lastC8.card.suit)}` : 'a card'}!`
                  : lastC8.kind === 'wild_suit'
                    ? `Suit shifts to ${formatSuitTitleWithSymbol(st.activeSuit)}!`
                    : lastC8.kind === 'draw_card'
                      ? `Drawing ${lastC8.count && lastC8.count > 1 ? `${lastC8.count} cards` : 'from stock'}.`
                      : lastC8.kind === 'hand_win'
                        ? 'Out cleanly! Hand won!'
                        : 'Passing turn.',
              detail: `${p.hand.length} card${p.hand.length === 1 ? '' : 's'} left`,
              tone: (st.pendingDrawCount > 0 ? 'warning' : 'neutral') as 'warning' | 'neutral',
            }
          : undefined;
        return {
          playerId: p.id,
          seatIndex,
          seatCompass: compass,
          compass,
          name: p.name,
          mascotId: p.mascotId ?? 'rocco',
          score: p.score,
          secondaryLabel: `${p.hand.length} card${p.hand.length === 1 ? '' : 's'} • ${p.score} pts`,
          handCount: p.hand.length,
          isActiveTurn: st.activePlayerIndex === seatIndex,
          isTargetable: false,
          isSelectedTarget: false,
          lastActionShort: seatMeta?.lastActionShort,
          speechSlip: c8Slip,
        };
      }),
      humanHand,
      scorepad: {
        gameTitle: 'Crazy Eights',
        subtitle: `${st.config.mode === 'countdown_club' ? 'Action Club' : 'Classic'} • Suit ${getSuitSymbol(st.activeSuit)} • Goal ${target}`,
        rows: st.players.map((p, ix) => ({
          name: p.name,
          scoreText: `${p.score}`,
          detailText: `${p.hand.length} card${p.hand.length === 1 ? '' : 's'} left`,
          isLeader: p.score === maxScore && maxScore > 0,
          isActive: st.activePlayerIndex === ix,
        })),
        footerPrompt:
          st.phase === 'choosing_wild_suit'
            ? 'Tap ♠ ♥ ♦ ♣ to pick the new suit!'
            : st.pendingDrawCount > 0
              ? `Draw +${st.pendingDrawCount} armed! Play a 2 or Draw`
              : `Match ${formatSuitTitleWithSymbol(st.activeSuit)} or top rank`,
      },
      coin: {
        visible: true,
        topLabel: st.pendingDrawCount > 0 ? `DRAW +${st.pendingDrawCount}` : 'DRAW',
        subLabel: `SUIT ${getSuitSymbol(st.activeSuit)}`,
        armed: st.pendingDrawCount > 0,
        enabled: canDrawStock,
      },
      canUndo: this.canUndo(),
      canHint: isHumanTurn,
      hintCaption: this.activeHintCaption,
      diegeticPrompt:
        st.phase === 'choosing_wild_suit'
          ? 'Wild 8! Tap a suit (♠ ♥ ♦ ♣) to change the table'
          : isHumanTurn && st.phase === 'playing'
            ? st.pendingDrawCount > 0
              ? `Draw +${st.pendingDrawCount} armed! Play a 2 or Tap Stock`
              : humanHand.some((h) => h.isPlayable)
                ? `Play ${formatSuitTitleWithSymbol(st.activeSuit)}, match rank, or Wild 8`
                : 'No playable match — Tap Stock to draw'
            : undefined,
    };
  }

  private projectOldMaidVisualState(
    worldId: TableSceneVisualState['worldId'],
    deckId: TableSceneVisualState['deckId'],
  ): TableSceneVisualState {
    const st = this.oldMaidState!;
    const human = st.players[0];
    const holdableOmPairs =
      st.phase === 'playing'
        ? getHoldableOldMaidPairs(human.hand, st.config.mode).length
        : 0;
    const canHumanDrawNow =
      st.activePlayerIndex === 0 &&
      st.phase === 'playing' &&
      holdableOmPairs === 0 &&
      !st.initialDealtPairsPending;
    const isHumanTurn =
      canHumanDrawNow || holdableOmPairs > 0 || Boolean(st.initialDealtPairsPending);
    const donorIdx = st.phase === 'playing' ? getDonorIndex(st.players, st.activePlayerIndex) : -1;
    const donorId = donorIdx >= 0 ? st.players[donorIdx].id : undefined;
    const customOrdered = this.reconcileCustomOrderedCards(human.hand);
    const telemetry = this.buildCommonVisualTelemetry();
    const seatByPlayerId = new Map(telemetry.seats!.map((s) => [s.playerId, s]));
    const pc = st.players.length as 2 | 3 | 4;

    const omRankFreq = new Map<Rank, number>();
    for (const c of human.hand) {
      if (isCardUnpairableOldMaid(c, st.config.mode)) continue;
      omRankFreq.set(c.rank, (omRankFreq.get(c.rank) ?? 0) + 1);
    }

    const orderedCards =
      customOrdered ??
      (!this.hasExplicitHandSortOverride
        ? holdableOmPairs > 0
          ? [...human.hand].sort((a, b) => {
              const aPair =
                !isCardUnpairableOldMaid(a, st.config.mode) && (omRankFreq.get(a.rank) ?? 0) >= 2
                  ? 0
                  : 1;
              const bPair =
                !isCardUnpairableOldMaid(b, st.config.mode) && (omRankFreq.get(b.rank) ?? 0) >= 2
                  ? 0
                  : 1;
              if (aPair !== bPair) return aPair - bPair;
              if (aPair === 0) {
                return a.rank !== b.rank
                  ? b.rank - a.rank
                  : ALTERNATING_SUIT_ORDER[a.suit] - ALTERNATING_SUIT_ORDER[b.suit];
              }
              return 0;
            })
          : [...human.hand]
        : [...human.hand].sort((a, b) => {
            if (this.handSortMode === 'suit') {
              return ALTERNATING_SUIT_ORDER[a.suit] !== ALTERNATING_SUIT_ORDER[b.suit]
                ? ALTERNATING_SUIT_ORDER[a.suit] - ALTERNATING_SUIT_ORDER[b.suit]
                : a.rank - b.rank;
            }
            if (this.handSortMode === 'melds') {
              const aMaid = isCardUnpairableOldMaid(a, st.config.mode) ? 0 : 1;
              const bMaid = isCardUnpairableOldMaid(b, st.config.mode) ? 0 : 1;
              if (aMaid !== bMaid) return aMaid - bMaid;
              return b.rank !== a.rank
                ? b.rank - a.rank
                : ALTERNATING_SUIT_ORDER[a.suit] - ALTERNATING_SUIT_ORDER[b.suit];
            }
            return a.rank !== b.rank
              ? a.rank - b.rank
              : ALTERNATING_SUIT_ORDER[a.suit] - ALTERNATING_SUIT_ORDER[b.suit];
          }));

    const omSeenByRank = new Map<Rank, number>();
    const humanHand: VisualHandCard[] = finalizeContiguousHandGroups(
      orderedCards.map((c) => {
        const isOldMaidQueen = isCardUnpairableOldMaid(c, st.config.mode);
        const rkFreq = isOldMaidQueen ? 1 : omRankFreq.get(c.rank) ?? 1;
        const pairedSlotLimit = Math.floor(rkFreq / 2) * 2;
        const prevSeen = isOldMaidQueen ? 0 : omSeenByRank.get(c.rank) ?? 0;
        if (!isOldMaidQueen) {
          omSeenByRank.set(c.rank, prevSeen + 1);
        }
        const inVisualPair = !isOldMaidQueen && prevSeen < pairedSlotLimit;
        return {
          card: c,
          clickKey: c.id,
          groupId: inVisualPair ? `om-rk-${c.rank}` : c.id,
          groupKind: inVisualPair ? 'pair' : 'single',
          indexInGroup: 0,
          groupSize: 1,
          isSelected: st.humanJuttedCardId === c.id,
          isPlayable: Boolean(st.config.manualHumanPairs && !isOldMaidQueen),
          isHinted: this.hintedCardIds.has(c.id),
          hasPairMate: inVisualPair,
          isDangerHighlight: isOldMaidQueen,
          isBaitJutted: st.humanJuttedCardId === c.id,
        };
      }),
    );

    // Render ALL laid-down pairs on the table (zero .slice(-14) truncation — up to 25 pairs across 51-card Old Maid!),
    // tagged with each owner's exact seatCompass so every player's pairs fan face-up on their own Meld Apron!
    const tableStacks: VisualTableStack[] = st.pairStacks.map((ps) => {
      const ownerSeat = seatByPlayerId.get(ps.ownerId);
      return {
        id: ps.id,
        ownerId: ps.ownerId,
        ownerCompass: ownerSeat?.seatCompass ?? (ps.ownerId === 'human' ? 'south' : 'north'),
        ownerName: ownerSeat?.name,
        stackKind: 'pair',
        side: ps.ownerId === 'human' ? 'left' : 'right',
        cards: [...ps.cards],
        faceUp: true,
        sealLabel: undefined,
        sealColor: ps.ownerId === 'human' ? '#2C7A52' : '#7D5B38',
      };
    });

    // At Old Maid showdown (hand_over / match_over), flip the loser's lone Queen FACE-UP
    // in centerCards AND expose loserRevealedQueenCard for dramatic camera spotlight!
    const oldMaidCenterCards: VisualCenterCard[] = [];
    let loserRevealedQueenCard: Card | undefined;
    let loserRevealedQueenOwnerId: string | undefined;
    if (st.phase === 'hand_over' || st.phase === 'match_over') {
      const loser =
        (st.oldMaidLoserId ? st.players.find((p) => p.id === st.oldMaidLoserId) : undefined) ??
        st.players.find((p) => !p.isSafe && p.hand.length === 1);
      const loneQueen = loser?.hand[0];
      if (loser && loneQueen) {
        const loserIdx = Math.max(
          0,
          st.players.findIndex((p) => p.id === loser.id),
        );
        const loserCompass = resolveSeatCompass(loserIdx, pc);
        loserRevealedQueenCard = { ...loneQueen };
        loserRevealedQueenOwnerId = loser.id;
        oldMaidCenterCards.push({
          id: `om-showdown-queen-${loneQueen.id}`,
          card: { ...loneQueen },
          faceUp: true,
          offsetX: loserCompass === 'west' ? -0.05 : loserCompass === 'east' ? 0.05 : 0,
          offsetZ: loserCompass === 'north' ? -0.045 : loserCompass === 'south' ? 0.045 : 0,
          offsetY: 0.008,
          rotY: 0,
          highlight: 'selected',
          ownerId: loser.id,
          compass: loserCompass,
        });
      }
    }

    const maxScore = Math.max(...st.players.map((p) => p.score));

    return {
      ...telemetry,
      dimUnplayableCards: false,
      gameId: 'old_maid',
      worldId,
      deckId,
      isHumanTurn,
      isHandFocusReady: false, // Keep wide table view so player clearly reaches rival's fanned paws!
      phase: st.phase === 'match_over' ? 'match_over' : st.phase === 'hand_over' ? 'hand_over' : 'playing',
      pond: {
        visible: false,
        count: 0,
        style: 'fanned_pond',
        isClickable: false,
        shimmer: false,
        pebbleLabel: `${st.pairStacks.length}P`,
      },
      centerCards: oldMaidCenterCards,
      loserRevealedQueenCard,
      loserRevealedQueenOwnerId,
      tableStacks,
      rivals: st.players.slice(1).map((p, rIdx) => {
        const seatIndex = rIdx + 1;
        const compass = resolveSeatCompass(seatIndex, pc);
        const seatMeta = seatByPlayerId.get(p.id);
        const isDonorForHuman = canHumanDrawNow && p.id === donorId;
        const tell = st.donorTell && st.donorTell.donorId === p.id ? st.donorTell : undefined;
        const lastOm = st.history[st.history.length - 1];
        const spokeLast = Boolean(lastOm && lastOm.actorId === p.id && lastOm.kind !== 'deal');
        const omSlip = spokeLast
          ? {
              headline:
                lastOm.kind === 'pick_pair'
                  ? `Matched a pair${lastOm.card ? ` of ${getRankPluralLabel(lastOm.card.rank)}` : ''}!`
                  : lastOm.kind === 'player_safe'
                    ? 'All paired out — Safe!'
                    : lastOm.kind === 'shuffle_fan'
                      ? 'Shuffling my fan!'
                      : 'Keeping my poker face.',
              detail: p.isSafe ? 'Safe from the Queen!' : `${p.hand.length} card${p.hand.length === 1 ? '' : 's'} held`,
              tone: (lastOm.kind === 'pick_pair' || lastOm.kind === 'player_safe' ? 'positive' : 'neutral') as
                | 'positive'
                | 'neutral',
            }
          : undefined;
        return {
          playerId: p.id,
          seatIndex,
          seatCompass: compass,
          compass,
          name: p.name,
          mascotId: p.mascotId ?? 'vesper',
          score: p.score,
          secondaryLabel: p.isSafe
            ? 'SAFE!'
            : `${p.hand.length} card${p.hand.length === 1 ? '' : 's'} • ${p.pairsCount} pair${p.pairsCount === 1 ? '' : 's'}`,
          handCount: p.hand.length,
          isActiveTurn: holdableOmPairs === 0 && st.activePlayerIndex === seatIndex,
          isTargetable: isDonorForHuman,
          isSelectedTarget: isDonorForHuman,
          lastActionShort: seatMeta?.lastActionShort,
          allowBlindSlotPick: isDonorForHuman,
          hintedBlindSlot: isDonorForHuman ? this.hintedBlindSlot : undefined,
          activeTellKind: tell?.kind,
          activeTell: tell
            ? { kind: tell.kind, slotIndices: [tell.slotIndex], caption: tell.caption }
            : undefined,
          speechSlip: omSlip,
        };
      }),
      humanHand,
      scorepad: {
        gameTitle: 'Old Maid',
        subtitle:
          st.config.mode === 'classic'
            ? `Hand ${st.handNumber} • Avoid Odd Queen`
            : `Hand ${st.handNumber} • Dodge Q♠`,
        rows: st.players.map((p, ix) => ({
          name: p.name,
          scoreText:
            st.config.mode === 'classic'
              ? p.id === st.oldMaidLoserId
                ? 'Old Maid'
                : p.isSafe
                  ? 'Safe'
                  : `${p.pairsCount}P`
              : `${p.score}`,
          detailText: p.isSafe
            ? 'Safe!'
            : `${p.hand.length} held • ${p.pairsCount} pair${p.pairsCount === 1 ? '' : 's'}`,
          isLeader:
            st.config.mode === 'classic'
              ? p.isSafe && p.id !== st.oldMaidLoserId
              : p.score === maxScore && maxScore > 0,
          isActive: st.activePlayerIndex === ix,
        })),
        footerPrompt:
          holdableOmPairs > 0
            ? `Lay your ${holdableOmPairs === 1 ? 'matching pair' : `${holdableOmPairs} matching pairs`} first!`
            : isHumanTurn
              ? `Tap any card in ${formatPossessive(st.players[donorIdx]?.name ?? 'Rival')} fan!`
              : st.headline,
      },
      coin: {
        visible: human.hand.length > 1,
        topLabel: 'SHUFFLE',
        subLabel: 'MY FAN',
        armed: false,
        enabled: isHumanTurn && st.phase === 'playing' && human.hand.length > 1,
      },
      canUndo: this.canUndo(),
      canHint: canHumanDrawNow || holdableOmPairs > 0,
      hintCaption: this.activeHintCaption,
      diegeticPrompt: (() => {
        const omDonor = st.players[donorIdx];
        const omDonorName = omDonor?.name ?? 'Rival';
        const omDonorIsLastCard = (omDonor?.hand.length ?? 0) === 1;
        if (holdableOmPairs > 0 && !canHumanDrawNow) {
          return `Lay ${holdableOmPairs === 1 ? 'your matching pair' : `${holdableOmPairs} matching pairs`} first`;
        }
        if (holdableOmPairs > 0 && canHumanDrawNow) {
          return omDonorIsLastCard
            ? `Lay matching pair or pluck ${formatPossessive(omDonorName)} last card`
            : `Lay matching pair or pluck ${formatPossessive(omDonorName)} hand`;
        }
        if (canHumanDrawNow) {
          return omDonorIsLastCard
            ? `Pluck ${formatPossessive(omDonorName)} last card`
            : `Pluck 1 card from ${formatPossessive(omDonorName)} fan`;
        }
        return undefined;
      })(),
    };
  }

  private projectGinVisualState(
    worldId: TableSceneVisualState['worldId'],
    deckId: TableSceneVisualState['deckId'],
  ): TableSceneVisualState {
    const st = this.ginState!;
    const [human, cpu] = st.players;
    const isHumanTurn =
      st.activePlayerIndex === 0 && (st.phase === 'drawing' || st.phase === 'discarding');
    const customOrdered = this.reconcileCustomOrderedCards(human.hand);
    const telemetry = this.buildCommonVisualTelemetry();
    const cpuSeatMeta = telemetry.seats!.find((s) => s.playerId === cpu.id);

    const activeShowdown =
      st.showdown && st.showdown.outcome !== 'wall_draw' ? st.showdown : null;
    const showdownLayoffTargets = activeShowdown
      ? this.activeGinShowdownSequence && this.ginShowdownSourceRef === activeShowdown
        ? this.activeGinShowdownSequence.defenderLayoffs
        : computeGinLayoffTargets(activeShowdown.knockerMelds, activeShowdown.defenderLayoffs)
      : [];
    const showdownLayoffIdSet = new Set(showdownLayoffTargets.map((l) => l.card.id));
    const showdownKnockerMeldsWithLayoffs = activeShowdown
      ? mergeSortedGinMeldsWithLayoffs(
          activeShowdown.knockerMelds.map((m) => m.cards),
          showdownLayoffTargets,
        )
      : [];
    const showdownKnockerMeldIdSet = new Set(
      showdownKnockerMeldsWithLayoffs.flat().map((c) => c.id),
    );
    const showdownDefenderMeldIdSet = new Set(
      activeShowdown ? activeShowdown.defenderMelds.flatMap((m) => m.cards.map((c) => c.id)) : [],
    );
    const showdownCleanKnockerDeadwood = activeShowdown
      ? sortSnapshotGinCards(
          activeShowdown.knockerDeadwood.filter((c) => !showdownKnockerMeldIdSet.has(c.id)),
        )
      : [];
    const showdownCleanDefenderDeadwood = activeShowdown
      ? sortSnapshotGinCards(
          activeShowdown.defenderDeadwood.filter(
            (c) =>
              !showdownLayoffIdSet.has(c.id) &&
              !showdownDefenderMeldIdSet.has(c.id) &&
              !showdownKnockerMeldIdSet.has(c.id),
          ),
        )
      : [];

    const optimalSol = solveOptimalGinMelds(human.hand);
    const sol =
      customOrdered !== null ? solveSpatialFirstGinMelds(customOrdered) : optimalSol;
    const humanFormedMelds = activeShowdown
      ? (activeShowdown.knockerId === 'human'
          ? activeShowdown.knockerMelds.map((m, ix) => ({
              kind: m.kind,
              cardIds: (showdownKnockerMeldsWithLayoffs[ix] ?? sortGinMeldCardsForDisplay(m.cards)).map(
                (c) => c.id,
              ),
            }))
          : activeShowdown.defenderMelds.map((m) => ({
              kind: m.kind,
              cardIds: sortGinMeldCardsForDisplay(m.cards).map((c) => c.id),
            })))
      : [...optimalSol.melds]
          .sort((ma, mb) => {
            const minA = Math.min(...ma.cards.map((c) => ginRunOrder(c.rank)));
            const minB = Math.min(...mb.cards.map((c) => ginRunOrder(c.rank)));
            return minA !== minB ? minA - minB : mb.cards.length - ma.cards.length;
          })
          .map((m) => ({
            kind: m.kind,
            cardIds: sortGinMeldCardsForDisplay(m.cards).map((c) => c.id),
          }));
    const humanDeadwoodCardIds = activeShowdown
      ? (activeShowdown.knockerId === 'human'
          ? showdownCleanKnockerDeadwood
          : showdownCleanDefenderDeadwood
        ).map((c) => c.id)
      : sortSnapshotGinCards(optimalSol.deadwood).map((c) => c.id);
    const eval11 =
      isHumanTurn && st.phase === 'discarding'
        ? evaluateElevenCardKnockOptions(human.hand, st.knockLimit, st.justPickedDiscardId)
        : null;

    const humanHand: VisualHandCard[] = [];
    if (customOrdered !== null) {
      // Honor player's manual spatial grouping first! Contiguous 3+ Sets & Suited Runs snap into 3D Brass Clasps!
      const spatialSol = solveSpatialFirstGinMelds(customOrdered);
      const segByIndex = new Map<
        number,
        { segIdx: number; kind: HandGroupKind; indexInGroup: number; groupSize: number }
      >();
      spatialSol.contiguousSegments.forEach((seg, segIdx) => {
        const len = seg.endIndex - seg.startIndex + 1;
        for (let k = seg.startIndex; k <= seg.endIndex; k += 1) {
          segByIndex.set(k, {
            segIdx,
            kind: seg.kind,
            indexInGroup: k - seg.startIndex,
            groupSize: len,
          });
        }
      });
      const spatialMeldedIds = new Set<string>(
        spatialSol.melds.flatMap((m) => m.cards.map((mc) => mc.id)),
      );
      customOrdered.forEach((c, idx) => {
        const segHit = segByIndex.get(idx);
        humanHand.push({
          card: c,
          clickKey: c.id,
          groupId: segHit ? `gin-custom-meld-${segHit.segIdx}` : `gin-custom-${c.id}`,
          groupKind: segHit ? segHit.kind : 'single',
          indexInGroup: segHit ? segHit.indexInGroup : 0,
          groupSize: segHit ? segHit.groupSize : 1,
          isSelected: false,
          isPlayable: isHumanTurn && st.phase === 'discarding' && c.id !== st.justPickedDiscardId,
          isHinted: this.hintedCardIds.has(c.id),
          hasPairMate: Boolean(segHit) || spatialMeldedIds.has(c.id),
        });
      });
    } else if (this.handSortMode === 'suit') {
      const bySuit = [...human.hand].sort((a, b) =>
        ALTERNATING_SUIT_ORDER[a.suit] !== ALTERNATING_SUIT_ORDER[b.suit]
          ? ALTERNATING_SUIT_ORDER[a.suit] - ALTERNATING_SUIT_ORDER[b.suit]
          : ginRunOrder(a.rank) - ginRunOrder(b.rank),
      );
      bySuit.forEach((c) => {
        humanHand.push({
          card: c,
          clickKey: c.id,
          groupId: `gin-suit-${c.suit}`,
          groupKind: 'suit_group',
          indexInGroup: 0,
          groupSize: 1,
          isSelected: false,
          isPlayable: isHumanTurn && st.phase === 'discarding' && c.id !== st.justPickedDiscardId,
          isHinted: this.hintedCardIds.has(c.id),
          hasPairMate: sol.melds.some((m) => m.cards.some((mc) => mc.id === c.id)),
        });
      });
      finalizeContiguousHandGroups(humanHand);
    } else if (this.handSortMode === 'rank') {
      const byRank = new Map<Rank, Card[]>();
      const sortedByRank = [...human.hand].sort((a, b) =>
        ginRunOrder(a.rank) !== ginRunOrder(b.rank)
          ? ginRunOrder(a.rank) - ginRunOrder(b.rank)
          : ALTERNATING_SUIT_ORDER[a.suit] - ALTERNATING_SUIT_ORDER[b.suit],
      );
      for (const c of sortedByRank) {
        const arr = byRank.get(c.rank) ?? [];
        arr.push(c);
        byRank.set(c.rank, arr);
      }
      for (const [rk, cards] of byRank.entries()) {
        const kind: HandGroupKind =
          cards.length >= 3 ? 'set' : cards.length === 2 ? 'pair' : 'single';
        cards.forEach((c, ix) => {
          humanHand.push({
            card: c,
            clickKey: c.id,
            groupId: `gin-rk-${rk}`,
            groupKind: kind,
            indexInGroup: ix,
            groupSize: cards.length,
            isSelected: false,
            isPlayable: isHumanTurn && st.phase === 'discarding' && c.id !== st.justPickedDiscardId,
            isHinted: this.hintedCardIds.has(c.id),
            hasPairMate: sol.melds.some((m) => m.cards.some((mc) => mc.id === c.id)),
          });
        });
      }
    } else {
      // 'melds' (default): auto-clipped Sets & Runs first (bound by 3D Brass Clasps!), then sorted Deadwood!
      const orderedMelds = [...sol.melds].sort((ma, mb) => {
        const minA = Math.min(...ma.cards.map((c) => ginRunOrder(c.rank)));
        const minB = Math.min(...mb.cards.map((c) => ginRunOrder(c.rank)));
        return minA !== minB ? minA - minB : mb.cards.length - ma.cards.length;
      });
      orderedMelds.forEach((m, mIdx) => {
        const sortedMeld = [...m.cards].sort((a, b) =>
          ginRunOrder(a.rank) !== ginRunOrder(b.rank)
            ? ginRunOrder(a.rank) - ginRunOrder(b.rank)
            : ALTERNATING_SUIT_ORDER[a.suit] - ALTERNATING_SUIT_ORDER[b.suit],
        );
        sortedMeld.forEach((c, ix) => {
          humanHand.push({
            card: c,
            clickKey: c.id,
            groupId: `gin-meld-${mIdx}`,
            groupKind: m.kind,
            indexInGroup: ix,
            groupSize: sortedMeld.length,
            isSelected: false,
            isPlayable: isHumanTurn && st.phase === 'discarding' && c.id !== st.justPickedDiscardId,
            isHinted: this.hintedCardIds.has(c.id),
            hasPairMate: true,
          });
        });
      });
      const orderedDeadwood = [...sol.deadwood].sort((a, b) =>
        ginRunOrder(a.rank) !== ginRunOrder(b.rank)
          ? ginRunOrder(a.rank) - ginRunOrder(b.rank)
          : ALTERNATING_SUIT_ORDER[a.suit] - ALTERNATING_SUIT_ORDER[b.suit],
      );
      orderedDeadwood.forEach((c) => {
        humanHand.push({
          card: c,
          clickKey: c.id,
          groupId: `gin-dw-${c.id}`,
          groupKind: 'single',
          indexInGroup: 0,
          groupSize: 1,
          isSelected: false,
          isPlayable: isHumanTurn && st.phase === 'discarding' && c.id !== st.justPickedDiscardId,
          isHinted: this.hintedCardIds.has(c.id),
        });
      });
    }

    // On Gin Showdown when Human defended & laid off cards onto the Knocker's melds,
    // remove laid-off cards from projected `humanHand` so ZERO ghost laid-off card can ever appear on the South side!
    const projectedHumanHand =
      activeShowdown && activeShowdown.knockerId !== 'human' && showdownLayoffIdSet.size > 0
        ? humanHand.filter((h) => !showdownLayoffIdSet.has(h.card.id))
        : humanHand;

    const ginFirstUpcardOption: TableSceneVisualState['ginFirstUpcardOption'] =
      st.phase === 'drawing' && st.firstUpcardPhase
        ? {
            upcard: { ...st.openingUpcard },
            isDealerOption: st.firstUpcardPhase === 'dealer_option',
            canPass:
              st.firstUpcardPhase === 'non_dealer_option' ||
              st.firstUpcardPhase === 'dealer_option',
            mustDrawStock: st.firstUpcardPhase === 'non_dealer_must_stock',
          }
        : undefined;
    const canTakeDiscard =
      isHumanTurn &&
      st.phase === 'drawing' &&
      st.firstUpcardPhase !== 'non_dealer_must_stock';
    const hintWantsDiscard =
      canTakeDiscard &&
      this.activeStructuredHint?.highlightTarget === 'gin_draw_discard';
    const centerCards: VisualCenterCard[] = st.discardPile.slice(-2).map((c, ix, arr) => {
      const isTop = ix === arr.length - 1;
      return {
        id: `gin-disc-${ix}-${c.id}`,
        card: c,
        faceUp: true,
        offsetX: 0.135,
        offsetZ: -0.225,
        offsetY: ix * 0.002,
        rotY: (ix - 0.5) * 0.06,
        isClickable: isTop && canTakeDiscard,
        clickActionId: 'gin_draw_discard',
        highlight:
          isTop && canTakeDiscard
            ? hintWantsDiscard
              ? 'selected'
              : 'playable'
            : 'none',
      };
    });

    const tableStacks: VisualTableStack[] = [];
    if (activeShowdown) {
      const knockerIsHuman = activeShowdown.knockerId === 'human';
      const knockerId = activeShowdown.knockerId ?? 'human';
      const defenderId = knockerIsHuman ? cpu.id : 'human';
      showdownKnockerMeldsWithLayoffs.forEach((cards, ix) => {
        tableStacks.push({
          id: `gin-sd-k-${ix}`,
          ownerId: knockerId,
          ownerCompass: knockerIsHuman ? 'south' : 'north',
          stackKind: 'gin_meld',
          side: knockerIsHuman ? 'left' : 'right',
          cards,
          faceUp: true,
          sealLabel: undefined,
          sealColor: '#2C7A52',
        });
      });
      if (showdownCleanKnockerDeadwood.length > 0) {
        tableStacks.push({
          id: 'gin-sd-k-deadwood',
          ownerId: knockerId,
          ownerCompass: knockerIsHuman ? 'south' : 'north',
          stackKind: 'gin_meld',
          side: knockerIsHuman ? 'left' : 'right',
          cards: showdownCleanKnockerDeadwood,
          faceUp: true,
          sealLabel: undefined,
          sealColor: '#6E5A4F',
        });
      }
      activeShowdown.defenderMelds.forEach((m, ix) => {
        tableStacks.push({
          id: `gin-sd-d-${ix}`,
          ownerId: defenderId,
          ownerCompass: knockerIsHuman ? 'north' : 'south',
          stackKind: 'gin_meld',
          side: knockerIsHuman ? 'right' : 'left',
          cards: sortGinMeldCardsForDisplay(m.cards),
          faceUp: true,
          sealLabel: undefined,
          sealColor: '#8B4578',
        });
      });
      if (showdownCleanDefenderDeadwood.length > 0) {
        tableStacks.push({
          id: 'gin-sd-d-deadwood',
          ownerId: defenderId,
          ownerCompass: knockerIsHuman ? 'north' : 'south',
          stackKind: 'gin_meld',
          side: knockerIsHuman ? 'right' : 'left',
          cards: showdownCleanDefenderDeadwood,
          faceUp: true,
          sealLabel: undefined,
          sealColor: '#6E5A4F',
        });
      }
    }

    const canKnockNow = Boolean(eval11?.canKnock);
    const isBigGinNow = Boolean(eval11?.canBigGin);
    const isGinNow = Boolean(eval11?.canGin);
    const ginKnockPrompt = isBigGinNow
      ? '0 Deadwood — Tap Big Gin!'
      : isGinNow
        ? '0 Deadwood — Tap Gin!'
        : `${eval11?.bestAfterDiscard.deadwoodPoints ?? 0} Deadwood — Tap Knock!`;
    const target = getGinTargetScore(st.config.targetMode);

    const displayDeadwoodPts = activeShowdown
      ? activeShowdown.knockerId === 'human'
        ? activeShowdown.knockerDeadwoodPts
        : activeShowdown.defenderNetDeadwoodPts
      : eval11
        ? eval11.bestAfterDiscard.deadwoodPoints
        : sol.deadwoodPoints;
    const displayMeldsCount = activeShowdown
      ? activeShowdown.knockerId === 'human'
        ? activeShowdown.knockerMelds.length
        : activeShowdown.defenderMelds.length
      : eval11
        ? eval11.bestAfterDiscard.melds.length
        : sol.melds.length;

    return {
      ...telemetry,
      gameId: 'gin_rummy',
      worldId,
      deckId,
      isHumanTurn,
      isHandFocusReady: isHumanTurn && st.phase === 'discarding',
      phase: st.phase === 'match_over' ? 'match_over' : st.phase === 'hand_over' ? 'hand_over' : 'playing',
      pond: {
        visible: true,
        count: st.stock.length,
        style: 'neat_stock',
        isClickable: isHumanTurn && st.phase === 'drawing',
        shimmer: isHumanTurn && st.phase === 'drawing' && !hintWantsDiscard,
        pebbleLabel: String(st.stock.length),
      },
      ginFirstUpcardOption,
      centerCards,
      tableStacks,
      rivals: [
        (() => {
          const lastGin = st.history[st.history.length - 1];
          const spokeLast = Boolean(lastGin && lastGin.actorId === cpu.id && lastGin.kind !== 'deal');
          const ginSlip = spokeLast
            ? {
                headline:
                  lastGin.kind === 'draw_discard'
                    ? `Taking ${lastGin.card ? `${getRankShortLabel(lastGin.card.rank)}${getSuitSymbol(lastGin.card.suit)}` : 'that upcard'}.`
                    : lastGin.kind === 'pass_upcard'
                      ? 'Passing on the opening upcard.'
                      : lastGin.kind === 'draw_stock'
                      ? 'Drawing from the stock.'
                      : lastGin.kind === 'discard'
                        ? `Discarding ${lastGin.card ? `${getRankShortLabel(lastGin.card.rank)}${getSuitSymbol(lastGin.card.suit)}` : 'one'}.`
                        : lastGin.kind === 'gin'
                          ? 'GIN! Laying it all down!'
                          : lastGin.kind === 'knock'
                            ? 'Knocking on the table!'
                            : 'Stock reached the wall.',
                detail: `${cpu.score} / ${target} pts`,
                tone: (lastGin.kind === 'gin' || lastGin.kind === 'knock' ? 'warning' : 'neutral') as
                  | 'warning'
                  | 'neutral',
              }
            : undefined;
          return {
            playerId: cpu.id,
            seatIndex: 1,
            seatCompass: 'north' as const,
            compass: 'north' as const,
            name: cpu.name,
            mascotId: cpu.mascotId ?? 'pip',
            score: cpu.score,
            secondaryLabel: `${cpu.score} / ${target} pts`,
            handCount: cpu.hand.length,
            isActiveTurn: st.activePlayerIndex === 1,
            isTargetable: false,
            isSelectedTarget: false,
            lastActionShort: cpuSeatMeta?.lastActionShort,
            speechSlip: ginSlip,
          };
        })(),
      ],
      humanHand: projectedHumanHand,
      humanFormedMelds,
      humanDeadwoodCardIds,
      scorepad: {
        gameTitle: st.config.mode === 'oklahoma' ? 'Oklahoma Gin' : 'Gin Rummy',
        subtitle: `${st.config.straightGinOnly ? 'Straight Gin (0 DW)' : st.knockLimit === 0 ? 'Gin Only (0 DW)' : `Knock ≤ ${st.knockLimit}`}${st.scoreMultiplier === 2 ? ' • 2×♠' : ''} • Deadwood ${displayDeadwoodPts}`,
        rows: [
          {
            name: human.name,
            scoreText: `${human.score}`,
            detailText: `${pluralUnit(displayMeldsCount, 'meld')} • ${displayDeadwoodPts} deadwood`,
            isLeader: human.score >= cpu.score && human.score > 0,
            isActive: st.activePlayerIndex === 0,
          },
          {
            name: cpu.name,
            scoreText: `${cpu.score}`,
            detailText: `${pluralUnit(cpu.handsWon, 'hand')} • ${pluralUnit(cpu.ginsCount, 'Gin')}`,
            isLeader: cpu.score > human.score,
            isActive: st.activePlayerIndex === 1,
          },
        ],
        footerPrompt:
          isHumanTurn && st.phase === 'drawing'
            ? ginFirstUpcardOption?.canPass
              ? `Take ${formatCardBadge(st.openingUpcard)} or Pass Upcard`
              : ginFirstUpcardOption?.mustDrawStock
                ? 'Both passed upcard — Tap Stock to draw'
                : 'Tap Stock (left) or Discard (right)'
            : canKnockNow
              ? ginKnockPrompt
              : `Deadwood ${displayDeadwoodPts} pts — tap any card in hand to discard`,
      },
      coin: {
        visible: true,
        topLabel: isBigGinNow ? 'BIG GIN!' : isGinNow ? 'GIN!' : st.knockLimit === 0 ? 'GIN ONLY' : 'KNOCK',
        subLabel: canKnockNow
          ? `${eval11!.bestAfterDiscard.deadwoodPoints} DW`
          : st.knockLimit === 0
            ? '0 DW REQ'
            : `≤${st.knockLimit} DW`,
        armed: canKnockNow,
        enabled: canKnockNow,
      },
      canUndo: this.canUndo(),
      canHint: isHumanTurn,
      hintCaption: this.activeHintCaption,
      diegeticPrompt:
        isHumanTurn && st.phase === 'drawing'
          ? ginFirstUpcardOption?.canPass
            ? `Take ${formatCardBadge(st.openingUpcard)} or Pass Upcard`
            : ginFirstUpcardOption?.mustDrawStock
              ? 'Both passed upcard — Tap Stock to draw'
              : 'Tap Stock (left) or Discard (right)'
          : isHumanTurn && st.phase === 'discarding'
            ? canKnockNow
              ? ginKnockPrompt
              : `Deadwood ${displayDeadwoodPts} pts — tap a card in hand to discard`
            : undefined,
    };
  }

  private projectHeartsVisualState(
    worldId: TableSceneVisualState['worldId'],
    deckId: TableSceneVisualState['deckId'],
  ): TableSceneVisualState {
    const st = this.heartsState!;
    const human = st.players[0];
    const isPassing = st.phase === 'passing';
    const isHumanTurn = isPassing || (st.phase === 'playing' && st.activePlayerIndex === 0);
    const legalIds =
      st.phase === 'playing' && st.activePlayerIndex === 0
        ? new Set(getLegalHeartsCards(st, 0).map((c) => c.id))
        : new Set<string>();
    const customOrdered = this.reconcileCustomOrderedCards(human.hand);
    const telemetry = this.buildCommonVisualTelemetry();
    const seatByPlayerId = new Map(telemetry.seats!.map((s) => [s.playerId, s]));
    const canTram = telemetry.canClaimTram ?? false;

    const newlyPassedSet = new Set(st.newlyReceivedPassCardIds ?? []);
    let humanHand: VisualHandCard[];
    if (customOrdered !== null) {
      humanHand = customOrdered.map((c) => ({
        card: c,
        clickKey: c.id,
        groupId: `hrt-custom-${c.id}`,
        groupKind: 'single',
        indexInGroup: 0,
        groupSize: 1,
        isSelected: isPassing && st.selectedPassCardIds.includes(c.id),
        isPlayable: isPassing || legalIds.has(c.id),
        isHinted: this.hintedCardIds.has(c.id),
        isNewlyReceived: newlyPassedSet.has(c.id),
      }));
    } else {
      const rankCounts = new Map<Rank, number>();
      for (const c of human.hand) rankCounts.set(c.rank, (rankCounts.get(c.rank) ?? 0) + 1);

      const sortedHearts = [...human.hand].sort((a, b) => {
        if (this.handSortMode === 'rank') {
          return a.rank !== b.rank
            ? a.rank - b.rank
            : ALTERNATING_SUIT_ORDER[a.suit] - ALTERNATING_SUIT_ORDER[b.suit];
        }
        // 'suit' (default): clubs, diamonds, spades, hearts
        return ALTERNATING_SUIT_ORDER[a.suit] !== ALTERNATING_SUIT_ORDER[b.suit]
          ? ALTERNATING_SUIT_ORDER[a.suit] - ALTERNATING_SUIT_ORDER[b.suit]
          : a.rank - b.rank;
      });

      humanHand = finalizeContiguousHandGroups(
        sortedHearts.map((c) => {
          const rkCount = rankCounts.get(c.rank) ?? 1;
          const isRankCluster = this.handSortMode === 'rank';
          return {
            card: c,
            clickKey: c.id,
            groupId: isRankCluster ? `hrt-rk-${c.rank}` : `hrt-${c.suit}`,
            groupKind: isRankCluster
              ? rkCount >= 3
                ? 'set'
                : rkCount === 2
                  ? 'pair'
                  : 'single'
              : 'suit_group',
            indexInGroup: 0,
            groupSize: 1,
            isSelected: isPassing && st.selectedPassCardIds.includes(c.id),
            isPlayable: isPassing || legalIds.has(c.id),
            isHinted: this.hintedCardIds.has(c.id),
            isNewlyReceived: newlyPassedSet.has(c.id),
          };
        }),
      );
    }

    // 4-Compass Center Trick Formation (0=South, 1=West, 2=North, 3=East — centered in open baize arena above foreground hand under Eye-Level camera!)
    const compassOffsets: Record<number, [number, number, number]> = {
      0: [0.0, -0.165, 0.0],
      1: [-0.145, -0.225, 0.14],
      2: [0.0, -0.285, -0.04],
      3: [0.145, -0.225, -0.14],
    };

    const centerCards: VisualCenterCard[] = [];
    let liveHeartsTrickLead:
      | { seatIndex: number; playerName: string; card: Card; leadSuit: Suit }
      | undefined;
    let liveHeartsTrickHigh:
      | { seatIndex: number; playerName: string; card: Card; leadSuit: Suit }
      | undefined;
    if (!isPassing && st.currentTrick.length > 0) {
      const leadPlay = st.currentTrick[0];
      const leadSuit = leadPlay.card.suit;
      let winPlay = leadPlay;
      for (const tp of st.currentTrick) {
        if (tp.card.suit === leadSuit && tp.card.rank > winPlay.card.rank) {
          winPlay = tp;
        }
      }
      liveHeartsTrickLead = {
        seatIndex: leadPlay.seatIndex,
        playerName: st.players[leadPlay.seatIndex]?.name ?? 'Rival',
        card: leadPlay.card,
        leadSuit,
      };
      liveHeartsTrickHigh = {
        seatIndex: winPlay.seatIndex,
        playerName: st.players[winPlay.seatIndex]?.name ?? 'Rival',
        card: winPlay.card,
        leadSuit,
      };
    }
    if (!isPassing) {
      if (st.currentTrick.length > 0) {
        st.currentTrick.forEach((tp, ix) => {
          const [ox, oz, ry] = compassOffsets[tp.seatIndex] ?? [0, 0, 0];
          const isCurrentWinner = liveHeartsTrickHigh?.seatIndex === tp.seatIndex;
          centerCards.push({
            id: `hrt-trick-${tp.seatIndex}-${tp.card.id}`,
            card: tp.card,
            faceUp: true,
            offsetX: ox,
            offsetZ: oz,
            offsetY: ix * 0.0018,
            rotY: ry,
            highlight: isCurrentWinner ? 'winner' : 'none',
            compass: resolveSeatCompass(tp.seatIndex, 4),
          });
        });
      } else if (this.activeCompletedTrickHold) {
        this.activeCompletedTrickHold.plays.forEach((tp, ix) => {
          const [ox, oz, ry] = compassOffsets[tp.seatIndex] ?? [0, 0, 0];
          centerCards.push({
            id: `hrt-trick-${tp.seatIndex}-${tp.card.id}`,
            card: tp.card,
            faceUp: true,
            offsetX: ox,
            offsetZ: oz,
            offsetY: ix * 0.0018,
            rotY: ry,
            highlight: tp.isWinningCard ? 'winner' : 'none',
            compass: tp.compass,
          });
        });
      }
    }

    const lowestScore = Math.min(...st.players.map((p) => p.totalScore));
    const endLimit = getHeartsEndThreshold(st.config.targetMode);
    const humanHandPen = this.computeLiveHeartsHandPenalty(st, 0);
    const trickLeaderName = liveHeartsTrickLead?.playerName;
    const trickLeadCard = liveHeartsTrickLead ? formatCardBadge(liveHeartsTrickLead.card) : undefined;
    const trickHighCard = liveHeartsTrickHigh ? formatCardBadge(liveHeartsTrickHigh.card) : undefined;
    const trickHighHolderName = liveHeartsTrickHigh?.playerName;

    return {
      ...telemetry,
      gameId: 'hearts',
      worldId,
      deckId,
      humanHandPenaltyPts: humanHandPen,
      humanScoreDelta: humanHandPen,
      trickLeaderName,
      trickLeadCard,
      trickHighCard,
      trickHighHolderName,
      heartsJustBroken: this.heartsJustBrokenThisBeat,
      isHumanTurn,
      isHandFocusReady: isHumanTurn,
      phase:
        isPassing
          ? 'passing_cards'
          : st.phase === 'match_over'
            ? 'match_over'
            : st.phase === 'hand_over'
              ? 'hand_over'
              : 'playing',
      pond: {
        visible: false,
        count: 0,
        style: 'neat_stock',
        isClickable: false,
        shimmer: false,
        pebbleLabel: `T${st.trickNumber}`,
      },
      passEnvelope: isPassing
        ? {
            directionLabel: `PASS 3 ${st.passDirection.toUpperCase()}`,
            selectedCount: st.selectedPassCardIds.length,
            requiredCount: 3,
            readyToSend: st.selectedPassCardIds.length === 3,
          }
        : undefined,
      centerCards,
      tableStacks: [],
      rivals: st.players.slice(1).map((p, rIdx) => {
        const seatIndex = rIdx + 1;
        const compass = resolveSeatCompass(seatIndex, 4);
        const seatMeta = seatByPlayerId.get(p.id);
        const lastHrt = st.history[st.history.length - 1];
        const spokeLast =
          !isPassing &&
          Boolean(
            lastHrt &&
              lastHrt.actorId === p.id &&
              lastHrt.kind !== 'deal' &&
              lastHrt.kind !== 'pass_cards',
          );
        const hrtSlip = spokeLast
          ? {
              headline:
                lastHrt.kind === 'play_card'
                  ? `Played ${lastHrt.card ? `${getRankShortLabel(lastHrt.card.rank)}${getSuitSymbol(lastHrt.card.suit)}` : 'a card'}.`
                  : lastHrt.kind === 'shoot_moon'
                    ? 'Shot the Moon!'
                    : `My trick${lastHrt.points ? ` (${lastHrt.points > 0 ? '+' : ''}${lastHrt.points} ${Math.abs(lastHrt.points) === 1 ? 'pt' : 'pts'})` : ''}.`,
              detail: `${p.totalScore} pts • ${p.tricksWonThisHand}T`,
              tone: (lastHrt.card?.id === QUEEN_OF_SPADES_ID || lastHrt.kind === 'shoot_moon'
                ? 'warning'
                : 'neutral') as 'warning' | 'neutral',
            }
          : undefined;
        return {
          playerId: p.id,
          seatIndex,
          seatCompass: compass,
          compass,
          name: p.name,
          mascotId: p.mascotId ?? 'vesper',
          score: p.totalScore,
          secondaryLabel: `${p.totalScore} pts (${p.tricksWonThisHand}T)`,
          handCount: p.hand.length,
          isActiveTurn: st.activePlayerIndex === seatIndex,
          isTargetable: false,
          isSelectedTarget: false,
          lastActionShort: seatMeta?.lastActionShort,
          speechSlip: hrtSlip,
        };
      }),
      humanHand,
      scorepad: {
        gameTitle: st.config.mode === 'jack_diamonds' ? 'Hearts · J♦ (-10)' : 'Hearts',
        subtitle: isPassing
          ? `Pass ${st.passDirection.charAt(0).toUpperCase() + st.passDirection.slice(1)} • Low Wins (<${endLimit})`
          : `Trick ${st.trickNumber}/13 • Low Wins (<${endLimit})`,
        rows: st.players.map((p, ix) => ({
          name: p.name,
          scoreText: `${p.totalScore}`,
          detailText: `${pluralUnit(p.tricksWonThisHand, 'trick')} won`,
          isLeader: p.totalScore === lowestScore,
          isActive: st.activePlayerIndex === ix,
        })),
        footerPrompt: isPassing
          ? st.selectedPassCardIds.length === 3
            ? 'Tap Pass 3 ▸ to pass!'
            : `Tap ${3 - st.selectedPassCardIds.length} more card${3 - st.selectedPassCardIds.length === 1 ? '' : 's'} to pass ${st.passDirection}`
          : canTram
            ? 'All remaining cards are masters — Tap CLAIM (TRAM)!'
            : st.headline,
      },
      coin: {
        visible: true,
        topLabel: isPassing
          ? 'PASS 3'
          : canTram
            ? 'CLAIM'
            : st.heartsBroken
              ? '♥ OPEN'
              : '♥ LOCK',
        subLabel: isPassing
          ? `${st.selectedPassCardIds.length} / 3`
          : canTram
            ? 'TRAM'
            : `T${st.trickNumber}/13`,
        armed: (isPassing && st.selectedPassCardIds.length === 3) || canTram,
        enabled: (isPassing && st.selectedPassCardIds.length === 3) || canTram,
      },
      canUndo: this.canUndo(),
      canHint: isHumanTurn,
      hintCaption: this.activeHintCaption,
      diegeticPrompt: isPassing
        ? st.selectedPassCardIds.length === 3
          ? `Tap Pass 3 ▸ to pass ${st.passDirection}`
          : `Select ${3 - st.selectedPassCardIds.length} more card${3 - st.selectedPassCardIds.length === 1 ? '' : 's'} to pass ${st.passDirection}`
        : isHumanTurn
          ? canTram
            ? 'You hold the high cards — tap Claim to sweep remaining tricks'
            : st.trickNumber === 1 &&
                st.currentTrick.length === 0 &&
                human.hand.some((c) => c.id === TWO_OF_CLUBS_ID)
              ? 'Lead 2♣ to open Trick 1'
              : st.currentTrick.length > 0
                ? (() => {
                    const leadSuit = st.currentTrick[0].card.suit;
                    const suitSym = getSuitSymbol(leadSuit);
                    const isHumanVoidInLead = !human.hand.some((c) => c.suit === leadSuit);
                    if (isHumanVoidInLead) {
                      const canDumpQueenNow =
                        st.trickNumber > 1 && legalIds.has(QUEEN_OF_SPADES_ID);
                      const voidPrefix = canDumpQueenNow
                        ? `Void in ${suitSym} — dump Q♠`
                        : `Void in ${suitSym} — slough`;
                      if (liveHeartsTrickLead && liveHeartsTrickHigh) {
                        const leadShort = shortPartnerName(liveHeartsTrickLead.playerName);
                        const leadBadge = formatCardBadge(liveHeartsTrickLead.card);
                        if (liveHeartsTrickHigh.seatIndex !== liveHeartsTrickLead.seatIndex) {
                          return `${voidPrefix} • ${leadShort} led ${leadBadge} • ${formatCardBadge(liveHeartsTrickHigh.card)} high`;
                        }
                        return `${voidPrefix} • ${leadShort} led ${leadBadge}`;
                      }
                      return canDumpQueenNow
                        ? `Void in ${suitSym} — dump Q♠ or slough freely`
                        : `Void in ${suitSym} — play any legal card`;
                    }
                    if (liveHeartsTrickLead && liveHeartsTrickHigh) {
                      const leadShort = shortPartnerName(liveHeartsTrickLead.playerName);
                      const leadBadge = formatCardBadge(liveHeartsTrickLead.card);
                      if (liveHeartsTrickHigh.seatIndex !== liveHeartsTrickLead.seatIndex) {
                        return `Follow ${suitSym} • ${leadShort} led ${leadBadge} • ${formatCardBadge(liveHeartsTrickHigh.card)} high`;
                      }
                      return `Follow ${suitSym} • ${leadShort} led ${leadBadge}`;
                    }
                    return `Follow ${suitSym} if held`;
                  })()
                : 'Lead a legal card to open the trick'
          : undefined,
    };
  }

  public getPostHandSummary(options?: { forceCompleted?: boolean }): UniversalPostHandSummary {
    const gDef = GAMES_CATALOG.find((g) => g.id === this.config.gameId)!;
    const isHandComplete = this.isRoundOrMatchOver() || Boolean(options?.forceCompleted);
    const recentPlays = this.buildCommonVisualTelemetry().recentPlays ?? [];

    if (this.goFishSession) {
      const st = this.goFishSession.getState();
      const an = this.goFishSession.getAnalysis();
      const isClub = st.config.rulePreset === 'club';
      const sorted = [...st.players].sort((a, b) => {
        if (isClub) {
          if (b.score !== a.score) return b.score - a.score;
          const meldCapDiff = b.meldsCount + b.capsCount - (a.meldsCount + a.capsCount);
          if (meldCapDiff !== 0) return meldCapDiff;
        } else {
          if (b.meldsCount !== a.meldsCount) return b.meldsCount - a.meldsCount;
          if (b.score !== a.score) return b.score - a.score;
        }
        return a.isHuman ? -1 : b.isHuman ? 1 : 0;
      });
      const winner = sorted[0];
      const fmtCard = (c: Card) => `${getRankShortLabel(c.rank)}${getSuitSymbol(c.suit)}`;
      const accuracyDisplay =
        an.totalDecisions === 0
          ? '— (No asks yet)'
          : an.optimalCount === an.totalDecisions
            ? an.totalDecisions === 1
              ? 'Perfect (1 / 1 Optimal)'
              : `Perfect (All ${an.totalDecisions} / ${an.totalDecisions} Optimal)`
            : `${an.decisionAccuracyPct}% (${an.optimalCount} / ${an.totalDecisions})`;
      const luckDisplay =
        an.totalDecisions === 0 || an.luckIndex === 0
          ? 'Neutral (0)'
          : `${an.luckIndex > 0 ? '+' : ''}${an.luckIndex}`;
      const topGfScore = isClub ? sorted[0].score : sorted[0].meldsCount;
      const topGfTieBreak = isClub ? sorted[0].meldsCount + sorted[0].capsCount : sorted[0].score;
      const bottomGfScore = isClub
        ? sorted[sorted.length - 1].score
        : sorted[sorted.length - 1].meldsCount;
      return {
        gameId: 'go_fish',
        gameTitle: gDef.title,
        handNumber: st.handNumber,
        isHandComplete,
        isMatchOver: st.phase === 'match_over',
        winnerId: winner.id,
        winnerName: winner.name,
        headline: !isHandComplete
          ? 'LIVE HAND LEDGER & TURN LOG'
          : st.phase === 'match_over'
            ? `${conjugateSubject(winner.name, 'Win', 'Wins')} the Match!`
            : `Hand ${st.handNumber} Complete`,
        subheadline: st.bannerDetail,
        accuracyPct: an.decisionAccuracyPct,
        undosUsed: st.undosUsed,
        recentPlays,
        standings: sorted.map((p) => {
          const pScore = isClub ? p.score : p.meldsCount;
          const pTieBreak = isClub ? p.meldsCount + p.capsCount : p.score;
          const matchesTop = pScore === topGfScore && pTieBreak === topGfTieBreak;
          return {
            playerId: p.id,
            name: p.name,
            score: pScore,
            deltaText: pluralUnit(p.meldsCount, isClub ? 'set' : 'Book'),
            detail: isClub
              ? `Sets ${p.breakdown.triosOrBooks} • Caps ${p.breakdown.cap4th} • Hooks ${p.breakdown.hookWagers}${
                  p.breakdown.cleanOut
                    ? p.breakdown.cleanOut > 15
                      ? ` • Clean Outs ${p.breakdown.cleanOut} (${Math.round(p.breakdown.cleanOut / 15)}×)`
                      : ` • Clean Out ${p.breakdown.cleanOut}`
                    : ''
                }`
              : `Books: ${p.meldsCount}`,
            isWinner: matchesTop && (isHandComplete || topGfScore > bottomGfScore),
          };
        }),
        highlights: isClub
          ? [
              { label: 'Decision Accuracy', value: accuracyDisplay },
              { label: 'Luck Index', value: luckDisplay },
              an.hookSummary.attempted === 0 && an.hookSummary.netPoints !== 0
                ? {
                    label: 'Hook Defense',
                    value: `${an.hookSummary.netPoints > 0 ? '+' : ''}${an.hookSummary.netPoints} pts`,
                  }
                : {
                    label: 'Hooks Won',
                    value:
                      an.hookSummary.attempted === 0
                        ? '—'
                        : `${an.hookSummary.won} / ${an.hookSummary.attempted}`,
                  },
            ]
          : [
              { label: 'Decision Accuracy', value: accuracyDisplay },
              { label: 'Luck Index', value: luckDisplay },
              { label: 'Books Completed', value: `${st.melds.length} / 13` },
            ],
        goFishCoaching: {
          decisionAccuracyPct: an.decisionAccuracyPct,
          optimalCount: an.optimalCount,
          totalDecisions: an.totalDecisions,
          luckIndex: an.luckIndex,
          bestMoveNote:
            an.totalDecisions === 0
              ? 'Awaiting first decision'
              : an.bestMove && an.bestMove.wasOptimal
                ? `Turn ${an.bestMove.turnNumber}: ${an.bestMove.note}`
                : 'No top reads yet — tap Coach Hint before asking for sharp table reads!',
          biggestMissNote:
            an.totalDecisions === 0
              ? 'No decisions recorded yet'
              : an.biggestMiss && !an.biggestMiss.wasOptimal
                ? `Turn ${an.biggestMiss.turnNumber}: ${an.biggestMiss.note}`
                : undefined,
          replayFrames: st.replayFrames.map((rf) => {
            const scoresText = st.players
              .map((pl) => `${pl.name}: ${rf.scores[pl.id] ?? 0}`)
              .join(' • ');
            const humanCards = [...(rf.handsByPlayer['human'] ?? [])]
              .sort((a, b) => a.rank - b.rank)
              .map(fmtCard);
            const tellOwner = rf.revealedTell
              ? st.players.find((pl) => pl.id === rf.revealedTell!.playerId)?.name ?? 'Rival'
              : undefined;
            return {
              seq: rf.seq,
              turnNumber: rf.event.turnNumber,
              message: rf.event.message,
              pondCount: rf.pond.length,
              meldsTotal: rf.melds.length,
              scoresText,
              humanHandLabels: humanCards,
              revealedTellNote:
                isHandComplete && rf.revealedTell
                  ? `${tellOwner} tell (${rf.revealedTell.kind.replace(/_/g, ' ')}): ${rf.revealedTell.isBluff ? 'Playful Bluff!' : 'Genuine Tell!'}`
                  : undefined,
            };
          }),
        },
      };
    }

    if (this.warState) {
      const st = this.warState;
      const isFaceDownSummary = st.config.mode !== 'tactical';
      const standings = st.players
        .map((p) => {
          const drawCount = isFaceDownSummary ? p.drawDeck.length + p.reserve.length : p.drawDeck.length;
          return {
            playerId: p.id,
            name: p.name,
            score: getTotalWarCards(p),
            deltaText: pluralUnit(p.warsWon, 'War'),
            detail: isHandComplete
              ? `${pluralUnit(p.roundsWon, 'skirmish', 'skirmishes')} won`
              : `${drawCount} Draw · ${p.spoils.length} Won • ${pluralUnit(p.roundsWon, 'skirmish', 'skirmishes')}`,
            isWinner: false,
          };
        })
        .sort((a, b) => b.score - a.score);
      standings[0].isWinner = standings[0].score > standings[standings.length - 1].score;
      const warModeTitle =
        st.config.mode === 'blitz'
          ? 'War · Blitz 26'
          : st.config.mode === 'tactical'
            ? 'War · 3-Card Hand'
            : gDef.title;
      const completedRounds =
        st.phase === 'match_over' ? st.roundNumber : Math.max(0, st.roundNumber - 1);
      return {
        gameId: 'classic_war',
        gameTitle: warModeTitle,
        handNumber: 1,
        isHandComplete,
        isMatchOver: st.phase === 'match_over',
        winnerId: standings[0].isWinner ? standings[0].playerId : 'draw',
        winnerName: standings[0].isWinner ? standings[0].name : 'Draw',
        headline: isHandComplete ? st.headline : 'LIVE HAND LEDGER & TURN LOG',
        subheadline: st.detail,
        undosUsed: st.undosUsed,
        recentPlays,
        standings,
        highlights: [
          {
            label: st.config.mode === 'blitz' ? 'Blitz Rounds' : 'Rounds Fought',
            value:
              st.config.mode === 'blitz'
                ? completedRounds > st.maxRounds
                  ? `${completedRounds} (Tiebreak)`
                  : `${completedRounds} / ${st.maxRounds}`
                : `${completedRounds}`,
          },
          { label: 'Wars Won', value: `${st.players[0].warsWon}` },
        ],
      };
    }

    if (this.crazyState) {
      const st = this.crazyState;
      const sorted = [...st.players].sort((a, b) => b.score - a.score);
      const nonDealTurns = st.history.filter((e) => e.kind !== 'deal').length;
      const lastHandWinEv =
        st.phase === 'hand_over'
          ? [...st.history].reverse().find((e) => e.kind === 'hand_win')
          : undefined;
      const handWinnerPlayer = lastHandWinEv
        ? st.players.find((p) => p.id === lastHandWinEv.actorId)
        : undefined;
      const resolvedWinner = handWinnerPlayer ?? sorted[0];
      return {
        gameId: 'crazy_eights',
        gameTitle: gDef.title,
        handNumber: st.handNumber,
        isHandComplete,
        isMatchOver: st.phase === 'match_over',
        winnerId: resolvedWinner.id,
        winnerName: resolvedWinner.name,
        headline: isHandComplete ? st.headline : 'LIVE HAND LEDGER & TURN LOG',
        subheadline: st.detail,
        undosUsed: st.undosUsed,
        recentPlays,
        standings: sorted.map((p) => ({
          playerId: p.id,
          name: p.name,
          score: p.score,
          deltaText: pluralUnit(p.handsWon, 'hand'),
          detail: `${pluralUnit(p.hand.length, 'card')} left`,
          isWinner: handWinnerPlayer
            ? p.id === handWinnerPlayer.id
            : p.score === sorted[0].score &&
              (isHandComplete || sorted[0].score > sorted[sorted.length - 1].score),
        })),
        highlights: [
          { label: 'Active Variant', value: st.config.mode === 'countdown_club' ? 'Action Club' : 'Classic' },
          { label: 'Turns Played', value: `${nonDealTurns}` },
        ],
      };
    }

    if (this.oldMaidState) {
      const st = this.oldMaidState;
      const isClassic = st.config.mode === 'classic';
      const isMatchOverWithWinner = st.phase === 'match_over' && Boolean(st.winnerId);
      const sorted = [...st.players].sort((a, b) => {
        if (isMatchOverWithWinner) {
          if (a.id === st.winnerId && b.id !== st.winnerId) return -1;
          if (b.id === st.winnerId && a.id !== st.winnerId) return 1;
          if (isClassic) {
            const safeDiff = (b.safeWins ?? 0) - (a.safeWins ?? 0);
            if (safeDiff !== 0) return safeDiff;
            return b.pairsCount - a.pairsCount;
          }
          if (b.score !== a.score) return b.score - a.score;
          return b.pairsCount - a.pairsCount;
        }
        if (st.oldMaidLoserId) {
          if (a.id === st.oldMaidLoserId && b.id !== st.oldMaidLoserId) return 1;
          if (b.id === st.oldMaidLoserId && a.id !== st.oldMaidLoserId) return -1;
        }
        if (st.winnerId) {
          if (a.id === st.winnerId && b.id !== st.winnerId) return -1;
          if (b.id === st.winnerId && a.id !== st.winnerId) return 1;
        }
        if (isClassic) {
          const safeDiff = (b.safeWins ?? 0) - (a.safeWins ?? 0);
          if (safeDiff !== 0) return safeDiff;
          if (a.isSafe !== b.isSafe) return a.isSafe ? -1 : 1;
          const orderA = a.safeOrder ?? 99;
          const orderB = b.safeOrder ?? 99;
          if (orderA !== orderB) return orderA - orderB;
          return b.pairsCount - a.pairsCount;
        }
        if (b.score !== a.score) return b.score - a.score;
        return b.pairsCount - a.pairsCount;
      });
      const winnerPlayer = isMatchOverWithWinner
        ? st.players.find((p) => p.id === st.winnerId) ?? sorted[0]
        : (st.winnerId && st.winnerId !== st.oldMaidLoserId
            ? st.players.find((p) => p.id === st.winnerId)
            : undefined) ??
          sorted.find((p) => p.id !== st.oldMaidLoserId) ??
          sorted[0];
      return {
        gameId: 'old_maid',
        gameTitle: gDef.title,
        handNumber: st.handNumber,
        isHandComplete,
        isMatchOver: st.phase === 'match_over',
        winnerId: winnerPlayer.id,
        winnerName: winnerPlayer.name,
        headline: isHandComplete ? st.headline : 'LIVE HAND LEDGER & TURN LOG',
        subheadline: st.detail,
        undosUsed: st.undosUsed,
        recentPlays,
        standings: sorted.map((p, ix) => ({
          playerId: p.id,
          name: p.name,
          score: isClassic ? (p.safeWins ?? (p.isSafe ? 1 : 0)) : p.score,
          deltaText: isClassic
            ? p.id === st.oldMaidLoserId
              ? 'Old Maid'
              : p.isSafe || isHandComplete
                ? 'Safe'
                : `${p.hand.length}c`
            : p.id === st.oldMaidLoserId
              ? 'Caught Q♠'
              : p.isSafe
                ? 'Safe!'
                : `${p.hand.length}c`,
          detail: `${pluralUnit(p.pairsCount, 'pair')} discarded`,
          isWinner: isMatchOverWithWinner
            ? p.id === winnerPlayer.id
            : p.id !== st.oldMaidLoserId &&
              (isHandComplete
                ? p.id === winnerPlayer.id
                : ix === 0 && !isClassic && p.score > sorted[sorted.length - 1].score),
        })),
        highlights: [
          { label: 'Pairs Cleared', value: `${st.pairStacks.length}` },
          {
            label: 'Old Maid Holder',
            value: isHandComplete
              ? st.players.find((p) => p.id === st.oldMaidLoserId)?.name ?? 'None'
              : 'In Play (Hidden)',
          },
        ],
      };
    }

    if (this.ginState) {
      const st = this.ginState;
      const sorted = [...st.players].sort((a, b) => b.score - a.score);
      const fmtCard = (c: Card) => `${getRankShortLabel(c.rank)}${getSuitSymbol(c.suit)}`;
      const sd = st.showdown;
      const knocker = sd?.knockerId ? st.players.find((p) => p.id === sd.knockerId) ?? st.players[0] : st.players[0];
      const defender = st.players.find((p) => p.id !== knocker.id) ?? st.players[1];
      const isWallDraw = st.phase === 'hand_over' && sd?.outcome === 'wall_draw';
      const handWinnerPlayer =
        st.phase === 'hand_over' && sd?.winnerId
          ? st.players.find((p) => p.id === sd.winnerId)
          : undefined;
      const summaryWinnerId = isWallDraw
        ? 'draw'
        : (handWinnerPlayer?.id ?? sorted[0].id);
      const summaryWinnerName = isWallDraw
        ? 'Draw (Stock Wall)'
        : (handWinnerPlayer?.name ?? sorted[0].name);
      return {
        gameId: 'gin_rummy',
        gameTitle: st.config.mode === 'oklahoma' ? 'Oklahoma Gin' : gDef.title,
        handNumber: st.handNumber,
        isHandComplete,
        isMatchOver: st.phase === 'match_over',
        winnerId: summaryWinnerId,
        winnerName: summaryWinnerName,
        headline: isHandComplete ? st.headline : 'LIVE HAND LEDGER & TURN LOG',
        subheadline: st.detail,
        undosUsed: st.undosUsed,
        recentPlays,
        standings: sorted.map((p, ix) => ({
          playerId: p.id,
          name: p.name,
          score: p.score,
          deltaText: pluralUnit(p.ginsCount, 'Gin'),
          detail: `${pluralUnit(p.handsWon, 'hand')} • ${pluralUnit(p.undercutsCount, 'undercut')}`,
          isWinner: isWallDraw
            ? false
            : handWinnerPlayer
              ? p.id === handWinnerPlayer.id
              : ix === 0 && (isHandComplete || p.score > sorted[sorted.length - 1].score),
        })),
        highlights: [
          {
            label: isHandComplete ? 'Showdown' : 'Hand Status',
            value: st.showdown?.outcome.replace(/_/g, ' ').toUpperCase() ?? (isHandComplete ? 'COMPLETE' : `IN PROGRESS (STOCK ${st.stock.length})`),
          },
          { label: 'Points Awarded', value: `+${st.showdown?.pointsAwarded ?? 0}` },
          ...(st.scoreMultiplier === 2 ? [{ label: 'Stakes', value: '2×♠ Oklahoma' }] : []),
        ],
        ginShowdown: sd
          ? {
              outcome: sd.outcome.replace(/_/g, ' ').toUpperCase(),
              knockerName: knocker.name,
              defenderName: defender.name,
              knockerMelds: sd.knockerMelds.map((m) =>
                [...m.cards].sort((a, b) => ginRunOrder(a.rank) - ginRunOrder(b.rank)).map(fmtCard),
              ),
              knockerDeadwood: sd.knockerDeadwood.map(fmtCard),
              knockerDeadwoodPts: sd.knockerDeadwoodPts,
              defenderMelds: sd.defenderMelds.map((m) =>
                [...m.cards].sort((a, b) => ginRunOrder(a.rank) - ginRunOrder(b.rank)).map(fmtCard),
              ),
              defenderLayoffs: sd.defenderLayoffs.map(fmtCard),
              defenderDeadwood: sd.defenderDeadwood.map(fmtCard),
              defenderNetDeadwoodPts: sd.defenderNetDeadwoodPts,
              pointsAwarded: sd.pointsAwarded,
            }
          : undefined,
      };
    }

    if (this.pokerState) {
      const st = this.pokerState;
      const xray = st.postHandXRay;
      const sorted = [...st.seats].sort((a, b) => b.stack - a.stack);
      const winners = xray?.winnerSeatIds ?? [];
      const topWinner =
        winners.length > 0
          ? st.seats.find((s) => s.id === winners[0]) ?? sorted[0]
          : sorted[0];
      const topRank = xray?.showdownRankings[0];
      const confession = xray?.bluffConfessions[0];
      return {
        gameId: 'poker_holdem',
        gameTitle: gDef.title,
        handNumber: st.handNumber,
        isHandComplete,
        isMatchOver: st.phase === 'match_over',
        winnerId: winners.length > 1 && winners.includes('human') ? 'draw' : topWinner.id,
        winnerName:
          winners.length > 1
            ? winners.map((id) => st.seats.find((s) => s.id === id)?.name ?? id).join(' & ')
            : topWinner.name,
        headline: isHandComplete ? st.headline : 'LIVE HOLD’EM TABLE LEDGER',
        subheadline: st.detail,
        undosUsed: 0,
        recentPlays,
        standings: sorted.map((s) => {
          const delta = s.stack - s.startingHandStack;
          const rankRow = xray?.showdownRankings.find((r) => r.seatId === s.id);
          const primaryShowdownWinner =
            winners.length > 0 ? st.seats.find((seat) => seat.id === winners[0]) : undefined;
          const runnerUpShowdownRank = xray?.showdownRankings
            .filter((r) => !winners.includes(r.seatId))
            .sort((a, b) => b.score - a.score)[0];
          const runnerUpShowdownSeat = runnerUpShowdownRank
            ? st.seats.find((seat) => seat.id === runnerUpShowdownRank.seatId)
            : undefined;
          const compareSeat =
            winners.includes(s.id) ? runnerUpShowdownSeat : primaryShowdownWinner;
          const compareCards =
            compareSeat && st.communityCards.length >= 3 && compareSeat.holeCards.length === 2
              ? [...compareSeat.holeCards, ...st.communityCards]
              : undefined;
          return {
            playerId: s.id,
            name: s.name,
            score: s.stack,
            scoreText: formatChipUsd(s.stack),
            deltaText: formatSignedChipUsd(delta),
            detail: rankRow
              ? st.communityCards.length >= 3 && s.holeCards.length === 2
                ? MultiGameController.formatPokerDetailedHandLabel(
                    [...s.holeCards, ...st.communityCards],
                    compareCards,
                  )
                : rankRow.categoryLabel
              : s.eliminated
                ? 'Eliminated'
                : s.folded
                  ? 'Folded'
                  : 'In Hand',
            isWinner: winners.length > 0 ? winners.includes(s.id) : s.id === sorted[0].id,
          };
        }),
        highlights: [
          { label: 'Total Pot', value: formatChipUsd(xray?.totalPotChips ?? st.potChips) },
          {
            label: 'Winning Hand',
            value:
              this.buildPokerShowdownRevealHud(st)?.winningHandLabel ??
              (topRank ? topRank.categoryLabel : isHandComplete ? 'Uncontested Pot' : st.street.toUpperCase()),
          },
          ...(this.buildPokerShowdownRevealHud(st)?.whatBeatWhatSummary
            ? [{ label: 'Showdown', value: this.buildPokerShowdownRevealHud(st)!.whatBeatWhatSummary! }]
            : []),
          ...(confession ? [{ label: `${confession.actorName} Says`, value: confession.line }] : []),
        ],
      };
    }

    if (this.blackjackState) {
      const st = this.blackjackState;
      const sideBet = this.activeBlackjackSideBetResult;
      const sideBetNet = sideBet ? sideBet.netPayoutChips : 0;
      const net =
        st.humanHands.reduce((acc, h) => acc + (h.netPayoutChips ?? 0), 0) +
        st.humanInsuranceNetPayoutChips +
        sideBetNet;
      const dealerEval =
        st.dealerHoleRevealed && st.dealerCards.length > 0
          ? evaluateBlackjackHand(st.dealerCards, false)
          : null;
      const isBigSideBetJackpot = Boolean(sideBet && sideBet.multiplier >= 30);
      const winnerId = net > 0 ? 'human' : net < 0 ? 'dealer' : 'draw';
      const winnerName = net > 0 ? st.humanName : net < 0 ? 'House Dealer' : 'Push';
      const baseHeadline = isBigSideBetJackpot
        ? `21+3 ${sideBet!.label} (+${formatChipUsd(sideBet!.netPayoutChips)})`
        : st.headline;
      return {
        gameId: 'blackjack',
        gameTitle: gDef.title,
        handNumber: st.handNumber,
        isHandComplete,
        isMatchOver: false,
        winnerId,
        winnerName,
        headline: isHandComplete ? baseHeadline : 'LIVE BLACKJACK TABLE LEDGER',
        subheadline:
          sideBet && sideBet.netPayoutChips > 0
            ? `${st.detail} • 21+3 Paid +${formatChipUsd(sideBet.netPayoutChips)}`
            : st.detail,
        undosUsed: 0,
        recentPlays,
        standings: [
          {
            playerId: 'human',
            name: st.humanName,
            score: st.humanBankrollChips,
            scoreText: formatChipUsd(st.humanBankrollChips),
            deltaText: formatSignedChipUsd(net),
            detail:
              st.humanHands
                .map((h) => `${h.total}${h.outcome ? ` (${h.outcome.toUpperCase()})` : ''}`)
                .join(' • ') || `Bet ${formatChipUsd(st.pendingBetChips)}`,
            isWinner: net > 0,
          },
          ...st.tablemates.map((tm) => {
            const tmNet =
              tm.hands.reduce((acc, h) => acc + (h.netPayoutChips ?? 0), 0) +
              tm.insuranceNetPayoutChips;
            return {
              playerId: tm.seatId,
              name: tm.name,
              score: tm.bankrollChips,
              scoreText: formatChipUsd(tm.bankrollChips),
              deltaText: formatSignedChipUsd(tmNet),
              detail:
                tm.hands
                  .map((h) => `${h.total}${h.outcome ? ` (${h.outcome.toUpperCase()})` : ''}`)
                  .join(' • ') || 'Seated',
              isWinner: tmNet > 0,
            };
          }),
        ],
        highlights: [
          ...(sideBet && sideBet.wagerChips > 0
            ? [
                {
                  label: '21+3 Side Bet',
                  value:
                    sideBet.netPayoutChips > 0
                      ? `${sideBet.label} (+${formatChipUsd(sideBet.netPayoutChips)})`
                      : `No match (-${formatChipUsd(sideBet.wagerChips)})`,
                },
              ]
            : []),
          {
            label: 'Dealer Hand',
            value: dealerEval
              ? dealerEval.isBust
                ? `BUST (${dealerEval.total})`
                : `${dealerEval.total}`
              : 'Hole Hidden',
          },
          { label: 'Table Rules', value: `${st.config.deckCount}D ${st.config.ruleSet.toUpperCase()} • ${st.config.payoutRatio}` },
          { label: 'Shoe Left', value: `${st.shoe.length} / ${st.totalShoeCards}` },
        ],
      };
    }

    const st = this.heartsState!;
    const sorted = [...st.players].sort((a, b) => a.totalScore - b.totalScore); // LOWEST wins Hearts!
    const jackHolder =
      st.config.mode === 'jack_diamonds'
        ? st.players.find((p) => p.capturedCards.some((c) => c.id === JACK_OF_DIAMONDS_ID))
        : undefined;
    return {
      gameId: 'hearts',
      gameTitle: st.config.mode === 'jack_diamonds' ? 'Hearts · J♦ (-10)' : gDef.title,
      handNumber: st.handNumber,
      isHandComplete,
      isMatchOver: st.phase === 'match_over',
      winnerId: sorted[0].id,
      winnerName: sorted[0].name,
      headline: isHandComplete ? st.headline : 'LIVE HAND LEDGER & TURN LOG',
      subheadline: st.detail,
      undosUsed: st.undosUsed,
      recentPlays,
      standings: sorted.map((p) => ({
        playerId: p.id,
        name: p.name,
        score: p.totalScore,
        deltaText: `${p.handPoints >= 0 ? '+' : ''}${p.handPoints} hand`,
        detail: `${pluralUnit(p.tricksWonThisHand, 'trick')} • ${pluralUnit(p.moonsShot, 'Moon')}`,
        isWinner:
          p.totalScore === sorted[0].totalScore &&
          (isHandComplete || sorted[0].totalScore < sorted[sorted.length - 1].totalScore),
      })),
      highlights: [
        { label: 'Moon Shot', value: st.moonShooterId ? st.players.find((p) => p.id === st.moonShooterId)!.name : 'None' },
        {
          label: 'Pass Rotation',
          value: st.config.heartsPassing === 'none' ? 'NO PASS' : st.passDirection.toUpperCase(),
        },
        ...(st.config.mode === 'jack_diamonds'
          ? [{ label: 'Jack ♦ (-10)', value: jackHolder ? jackHolder.name : 'In Play' }]
          : []),
      ],
    };
  }

  private buildSeatRankChipsForPlayer(playerId: string): {
    rankChipsPrefix?: string;
    rankChips?: SeatRankChip[];
    rankChipsOverflowCount?: number;
  } {
    if (this.oldMaidState) {
      const st = this.oldMaidState;
      const owned = st.pairStacks.filter((ps) => ps.ownerId === playerId);
      if (owned.length === 0) return {};
      const lastPairId = st.pairStacks[st.pairStacks.length - 1]?.id;
      const maxShown = playerId !== 'human' && st.players.length >= 3 ? 3 : 5;
      const shown = owned.slice(-maxShown);
      return {
        rankChipsPrefix: 'Pairs',
        rankChips: shown.map((ps) => ({
          label: getRankShortLabel(ps.rank),
          isNew: ps.id === lastPairId,
          tone: ps.id === lastPairId ? 'amber' : 'neutral',
        })),
        rankChipsOverflowCount: owned.length > maxShown ? owned.length - maxShown : undefined,
      };
    }

    if (this.goFishSession) {
      const st = this.goFishSession.getState();
      const owned = st.melds.filter((m) => m.ownerId === playerId);
      if (owned.length === 0) return {};
      const lastMeldId = st.melds[st.melds.length - 1]?.id;
      const maxShown = playerId !== 'human' && st.players.length >= 3 ? 3 : 5;
      const shown = owned.slice(-maxShown);
      return {
        rankChipsPrefix: st.config.rulePreset === 'club' ? 'Sets' : 'Books',
        rankChips: shown.map((m) => {
          const isComplete = m.kind === 'book' || m.cards.length >= 4 || Boolean(m.cappedById);
          return {
            label: isComplete ? `${getRankShortLabel(m.rank)}★` : `${getRankShortLabel(m.rank)}×3`,
            isNew: m.id === lastMeldId,
            tone: isComplete ? 'amber' : 'neutral',
          };
        }),
        rankChipsOverflowCount: owned.length > maxShown ? owned.length - maxShown : undefined,
      };
    }

    if (this.ginState) {
      const taken = this.ginState.publicPickedByPlayer[playerId] ?? [];
      if (taken.length === 0) return {};
      const maxShown = 4;
      const shown = taken.slice(-maxShown);
      return {
        rankChipsPrefix: 'Took',
        rankChips: shown.map((c, idx) => ({
          label: formatCardBadge(c),
          isNew: idx === shown.length - 1,
          tone: c.suit === 'hearts' || c.suit === 'diamonds' ? 'suit_red' : 'amber',
        })),
        rankChipsOverflowCount: taken.length > maxShown ? taken.length - maxShown : undefined,
      };
    }

    if (this.heartsState) {
      const player = this.heartsState.players.find((p) => p.id === playerId);
      if (!player || player.capturedCards.length === 0) return {};
      const hasQueen = player.capturedCards.some((c) => c.id === QUEEN_OF_SPADES_ID);
      const hasJack =
        this.heartsState.config.mode === 'jack_diamonds' &&
        player.capturedCards.some((c) => c.id === JACK_OF_DIAMONDS_ID);
      const heartsCnt = player.capturedCards.filter((c) => c.suit === 'hearts').length;
      const chips: SeatRankChip[] = [];
      if (hasQueen) chips.push({ label: 'Q♠', tone: 'danger', isNew: true });
      if (hasJack) chips.push({ label: 'J♦', tone: 'amber' });
      if (heartsCnt > 0) chips.push({ label: `♥×${heartsCnt}`, tone: 'suit_red' });
      if (chips.length === 0) return {};
      return {
        rankChipsPrefix: 'Taken',
        rankChips: chips,
      };
    }

    return {};
  }

  private buildTableCardsTrackerModel(
    humanHand: readonly VisualHandCard[],
  ): TableCardsTrackerModel {
    const ALL_RANKS_A_TO_K: readonly Rank[] = [14, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];
    const humanRankFreq = new Map<Rank, number>();
    for (const h of humanHand) {
      humanRankFreq.set(h.card.rank, (humanRankFreq.get(h.card.rank) ?? 0) + 1);
    }

    if (this.oldMaidState) {
      const st = this.oldMaidState;
      const pc = st.players.length as 2 | 3 | 4;
      const outByRank = new Map<Rank, number>();
      const lastPairId = st.pairStacks[st.pairStacks.length - 1]?.id;
      for (const ps of st.pairStacks) {
        outByRank.set(ps.rank, (outByRank.get(ps.rank) ?? 0) + ps.cards.length);
      }

      const rankGrid: RankDeductionCell[] = ALL_RANKS_A_TO_K.map((rk) => {
        const totalInDeck = rk === 12 ? 3 : 4;
        const outCount = outByRank.get(rk) ?? 0;
        const status: RankDeductionCell['status'] =
          rk === 12 && outCount >= 2
            ? 'odd_queen_alert'
            : outCount >= totalInDeck
              ? 'all_out'
              : outCount > 0
                ? 'partial_out'
                : 'all_live';
        return {
          rank: rk,
          shortLabel: getRankShortLabel(rk),
          outCount,
          totalInDeck,
          status,
          heldByHumanCount: humanRankFreq.get(rk) ?? 0,
        };
      });

      const seatGroups: SeatCollectedSetGroup[] = st.players.map((p, ix) => ({
        seatId: p.id,
        seatName: p.name,
        compass: resolveSeatCompass(ix, pc),
        isHuman: p.isHuman,
        sets: st.pairStacks
          .filter((ps) => ps.ownerId === p.id)
          .map((ps) => ({
            id: ps.id,
            label: `Pair of ${getRankPluralLabel(ps.rank)}`,
            cards: [...ps.cards],
            isRecent: ps.id === lastPairId,
          })),
      }));

      return {
        buttonLabel: `Pairs • ${st.pairStacks.length}/25`,
        buttonShortLabel: `Pairs ${st.pairStacks.length}/25`,
        sheetTitle: `PAIRS OUT & QUEEN TRACKER (${st.pairStacks.length} / 25 PAIRS)`,
        sheetSubtitle:
          st.config.mode === 'classic'
            ? 'Every rank starts with 4 cards except Queens (3 Queens — Q♣ removed; whichever odd Queen remains is the Old Maid).'
            : 'Every rank starts with 4 cards except Queens (3 Queens — Q♣ removed, leaving Q♠ as the Old Maid).',
        rankGrid,
        seatGroups,
      };
    }

    if (this.goFishSession) {
      const st = this.goFishSession.getState();
      const pc = st.players.length as 2 | 3;
      const isClub = st.config.rulePreset === 'club';
      const lastMeldId = st.melds[st.melds.length - 1]?.id;
      const rankGrid: RankDeductionCell[] = ALL_RANKS_A_TO_K.map((rk) => {
        const m = st.melds.find((x) => x.rank === rk);
        const outCount = m ? m.cards.length : 0;
        const owner = m ? st.players.find((p) => p.id === m.ownerId) : undefined;
        return {
          rank: rk,
          shortLabel: getRankShortLabel(rk),
          outCount,
          totalInDeck: 4,
          status: outCount >= 4 ? 'all_out' : outCount > 0 ? 'partial_out' : 'all_live',
          heldByHumanCount: humanRankFreq.get(rk) ?? 0,
          ownerTag: m
            ? outCount < 4
              ? `${shortPartnerName(owner?.name ?? 'Set')} ×3`
              : shortPartnerName(owner?.name ?? 'Book')
            : undefined,
        };
      });

      const capableNow = this.goFishSession.isHumanTurn() && st.phase === 'awaiting_ask'
        ? this.goFishSession.getCapableRanksForHuman()
        : [];
      const seatGroups: SeatCollectedSetGroup[] = st.players.map((p, ix) => ({
        seatId: p.id,
        seatName: p.name,
        compass: resolveSeatCompass(ix, pc),
        isHuman: p.isHuman,
        sets: st.melds
          .filter((m) => m.ownerId === p.id)
          .map((m) => {
            const isComplete = m.kind === 'book' || m.cards.length >= 4 || Boolean(m.cappedById);
            const canCapHere = !isComplete && capableNow.includes(m.rank);
            const rkPts = m.rank === 14 ? 15 : m.rank >= 11 ? 10 : m.rank;
            return {
              id: m.id,
              label: isComplete
                ? `Book of ${getRankPluralLabel(m.rank)}`
                : `Trio of ${getRankPluralLabel(m.rank)} (Open ×3)`,
              cards: [...m.cards],
              isRecent: m.id === lastMeldId,
              capActionId: canCapHere ? `cap:${m.rank}` : undefined,
              capBonusLabel: canCapHere ? `Cap 4th (+${rkPts + 15}) ▸` : undefined,
            };
          }),
      }));

      const recentNotes = st.history
        .filter((e) => e.kind === 'ask_hit' || e.kind === 'ask_miss' || e.kind === 'fished_wish')
        .slice(-5)
        .reverse()
        .map((e) => e.message);

      return {
        buttonLabel: `${isClub ? 'Sets' : 'Books'} • ${st.melds.length}/13`,
        buttonShortLabel: `${isClub ? 'Sets' : 'Books'} ${st.melds.length}/13`,
        sheetTitle: `${isClub ? 'TABLE SETS' : 'TABLE BOOKS'} & ASK TRACKER (${st.melds.length} / 13 RANKS)`,
        sheetSubtitle: isClub
          ? 'Uncapped 3-card Trios (×3) can be capped with the 4th card (+15 + rank pts). Tap Cap 4th whenever you hold the 4th!'
          : 'Completed 4-card Books exit play. Watch recent asks to deduce which ranks your rivals are collecting.',
        rankGrid,
        seatGroups,
        recentNotes,
      };
    }

    if (this.ginState) {
      const st = this.ginState;
      const seenRankCounts = new Map<Rank, number>();
      for (const c of st.discardPile) {
        seenRankCounts.set(c.rank, (seenRankCounts.get(c.rank) ?? 0) + 1);
      }
      const discardIds = new Set(st.discardPile.map((c) => c.id));
      const seenTakenIds = new Set<string>();
      const stillTaken: Array<{ card: Card; playerId: string; playerName: string }> = [];
      for (const p of st.players) {
        const picked = st.publicPickedByPlayer[p.id] ?? [];
        for (const c of picked) {
          if (discardIds.has(c.id) || seenTakenIds.has(c.id)) continue;
          seenTakenIds.add(c.id);
          stillTaken.push({ card: c, playerId: p.id, playerName: p.name });
          seenRankCounts.set(c.rank, (seenRankCounts.get(c.rank) ?? 0) + 1);
        }
      }

      const rankGrid: RankDeductionCell[] = ALL_RANKS_A_TO_K.map((rk) => {
        const outCount = seenRankCounts.get(rk) ?? 0;
        return {
          rank: rk,
          shortLabel: getRankShortLabel(rk),
          outCount,
          totalInDeck: 4,
          status: outCount >= 4 ? 'all_out' : outCount > 0 ? 'partial_out' : 'all_live',
          heldByHumanCount: humanRankFreq.get(rk) ?? 0,
        };
      });

      const discardGraveyard: NonNullable<TableCardsTrackerModel['discardGraveyard']> = [];
      for (let i = st.discardPile.length - 1; i >= 0; i -= 1) {
        const c = st.discardPile[i];
        const isTop = i === st.discardPile.length - 1;
        discardGraveyard.push({
          card: { ...c },
          statusLabel: isTop ? 'Top Upcard (Live)' : 'Buried in Discard',
          isTop,
        });
      }
      for (let i = stillTaken.length - 1; i >= 0; i -= 1) {
        const t = stillTaken[i];
        discardGraveyard.push({
          card: { ...t.card },
          statusLabel: `Taken by ${t.playerName}`,
          takenByRival: t.playerId !== 'human',
        });
      }

      return {
        buttonLabel: `Cards Out • ${st.discardPile.length + stillTaken.length}`,
        buttonShortLabel: `Out ${st.discardPile.length + stillTaken.length}`,
        sheetTitle:
          st.config.mode === 'oklahoma'
            ? st.knockLimit === 0
              ? `DISCARD GRAVEYARD (OKLAHOMA GIN ONLY${st.scoreMultiplier === 2 ? ' • 2×♠' : ''})`
              : `DISCARD GRAVEYARD (OKLAHOMA KNOCK ≤ ${st.knockLimit}${st.scoreMultiplier === 2 ? ' • 2×♠' : ''})`
            : st.knockLimit === 0
              ? `DISCARD GRAVEYARD (STRAIGHT GIN • 0 DW ONLY)`
              : `DISCARD GRAVEYARD & TAKEN UPCARDS`,
        sheetSubtitle:
          'Buried discards are dead for runs & sets. Cards marked "Taken by" reveal melds currently being built.',
        rankGrid,
        discardGraveyard,
      };
    }

    if (this.heartsState) {
      const st = this.heartsState;
      const allCaptured = st.players.flatMap((p) => p.capturedCards);
      const queenOwner = st.players.find((p) =>
        p.capturedCards.some((c) => c.id === QUEEN_OF_SPADES_ID),
      );
      const queenInTrick = st.currentTrick.some((t) => t.card.id === QUEEN_OF_SPADES_ID);
      const aceKingOut: string[] = [];
      if (
        allCaptured.some((c) => c.suit === 'spades' && c.rank === 14) ||
        st.currentTrick.some((t) => t.card.suit === 'spades' && t.card.rank === 14)
      ) {
        aceKingOut.push('A♠ Out');
      }
      if (
        allCaptured.some((c) => c.suit === 'spades' && c.rank === 13) ||
        st.currentTrick.some((t) => t.card.suit === 'spades' && t.card.rank === 13)
      ) {
        aceKingOut.push('K♠ Out');
      }
      const seenHeartIds = new Set<string>();
      const heartsOutRanks: Rank[] = [];
      for (const c of allCaptured) {
        if (c.suit === 'hearts' && !seenHeartIds.has(c.id)) {
          seenHeartIds.add(c.id);
          heartsOutRanks.push(c.rank);
        }
      }
      for (const t of st.currentTrick) {
        if (t.card.suit === 'hearts' && !seenHeartIds.has(t.card.id)) {
          seenHeartIds.add(t.card.id);
          heartsOutRanks.push(t.card.rank);
        }
      }
      heartsOutRanks.sort((a, b) => a - b);

      const seatGroups: SeatCollectedSetGroup[] = st.players.map((p, ix) => {
        const penaltyCards = p.capturedCards.filter(
          (c) =>
            c.suit === 'hearts' ||
            c.id === QUEEN_OF_SPADES_ID ||
            (st.config.mode === 'jack_diamonds' && c.id === JACK_OF_DIAMONDS_ID),
        );
        return {
          seatId: p.id,
          seatName: p.name,
          compass: resolveSeatCompass(ix, 4),
          isHuman: p.isHuman,
          sets:
            penaltyCards.length > 0
              ? [
                  {
                    id: `hrt-pen-${p.id}`,
                    label: `${pluralUnit(p.tricksWonThisHand, 'trick')} won`,
                    cards: penaltyCards,
                  },
                ]
              : [],
        };
      });

      const jackOwner =
        st.config.mode === 'jack_diamonds'
          ? st.players.find((p) => p.capturedCards.some((c) => c.id === JACK_OF_DIAMONDS_ID))
          : undefined;
      const jackInTrick =
        st.config.mode === 'jack_diamonds' &&
        st.currentTrick.some((t) => t.card.id === JACK_OF_DIAMONDS_ID);
      const jackNote =
        st.config.mode === 'jack_diamonds'
          ? jackOwner
            ? ` • J♦ (-10) taken by ${jackOwner.name}.`
            : jackInTrick
              ? ' • J♦ (-10) ON THE TABLE!'
              : ' • J♦ (-10) still live!'
          : '';

      const isPassingPhase = st.phase === 'passing';
      const passDirLabel = st.passDirection.toUpperCase();
      return {
        buttonLabel: isPassingPhase ? 'Cards Out • Pass' : `Cards Out • T${st.trickNumber}`,
        buttonShortLabel: isPassingPhase ? 'Pass 3' : `Out T${st.trickNumber}`,
        sheetTitle: isPassingPhase
          ? `SPADES & HEARTS TRACKER (PASS ${passDirLabel})`
          : `SPADES & HEARTS TRACKER (TRICK ${st.trickNumber} / 13)`,
        sheetSubtitle: jackNote
          ? `Know whether Q♠ (13 pts), A♠, and K♠ are lurking${jackNote}`
          : 'Know whether Q♠ (13 pts), A♠, and K♠ are still lurking before leading high spades.',
        heartsTracker: {
          queenOfSpadesStatus: queenOwner
            ? `Q♠ Taken by ${queenOwner.name}`
            : queenInTrick
              ? 'Q♠ ON THE TABLE RIGHT NOW!'
              : 'Q♠ Still Live in Hand!',
          queenTaken: Boolean(queenOwner),
          aceKingSpadesOut: aceKingOut,
          heartsBroken: st.heartsBroken,
          heartsOutRanks,
        },
        seatGroups,
      };
    }

    if (this.crazyState) {
      const st = this.crazyState;
      const suitCounts: Record<Suit, number> = {
        spades: 0,
        hearts: 0,
        diamonds: 0,
        clubs: 0,
      };
      let wildEightsPlayed = 0;
      for (const c of st.discardPile) {
        suitCounts[c.suit] += 1;
        if (c.rank === 8) wildEightsPlayed += 1;
      }
      const isActionClub = st.config.mode === 'countdown_club';
      const actionClubSuffix = isActionClub
        ? `${st.pendingDrawCount > 0 ? ` • Draw +${st.pendingDrawCount} Live!` : ''}${
            st.players.length >= 3 ? ` • Turn Order: ${st.direction === 1 ? 'CW' : 'CCW'}` : ''
          }`
        : '';
      return {
        buttonLabel: `Cards Out • ${st.discardPile.length}`,
        buttonShortLabel: `Out ${st.discardPile.length}`,
        sheetTitle: `PLAYED SUITS & WILD EIGHTS (${st.discardPile.length} PLAYED)`,
        sheetSubtitle: `Active Suit: ${formatSuitTitleWithSymbol(st.activeSuit)} • Wild Eights Played: ${wildEightsPlayed} / 4${actionClubSuffix}`,
        crazyEightsTracker: {
          activeSuit: st.activeSuit,
          wildEightsPlayed,
          suitCounts,
          recentDiscards: st.discardPile.slice(-8).reverse(),
        },
      };
    }

    if (this.pokerState) {
      const st = this.pokerState;
      const boardText =
        st.communityCards.length > 0
          ? st.communityCards.map(formatCardBadge).join(' ')
          : 'Preflop (No Board Yet)';
      return {
        buttonLabel: `Pot • ${formatChipUsd(st.potChips)}`,
        buttonShortLabel: `Pot ${formatChipUsd(st.potChips)}`,
        sheetTitle: `TEXAS HOLD’EM TABLE LEDGER (HAND ${st.handNumber})`,
        sheetSubtitle: `Blinds ${formatChipUsd(st.config.smallBlind)}/${formatChipUsd(st.config.bigBlind)}${st.config.ante > 0 ? ` • Ante ${formatChipUsd(st.config.ante)}` : ''} • Board: ${boardText}`,
        recentNotes: st.history
          .slice(-6)
          .reverse()
          .map((e) => e.message),
      };
    }

    if (this.blackjackState) {
      const st = this.blackjackState;
      const snap = toBlackjackBroadcastSnapshot(st);
      const bustNote = snap.dealerBustOdds
        ? ` • Dealer Bust ${Math.round(snap.dealerBustOdds.bustPct)}%`
        : '';
      return {
        buttonLabel: `Shoe • ${st.shoe.length}`,
        buttonShortLabel: `Shoe ${st.shoe.length}`,
        sheetTitle: `BLACKJACK SHOE & TABLE LEDGER (HAND ${st.handNumber})`,
        sheetSubtitle: `${st.config.deckCount}-Deck ${st.config.ruleSet.toUpperCase()} (${st.config.payoutRatio}) • ${st.shoe.length}/${st.totalShoeCards} cards left${bustNote}`,
        recentNotes: st.history
          .slice(-6)
          .reverse()
          .map((e) => e.message),
      };
    }

    const warSt = this.warState!;
    const warCpuName = warSt.players[1]?.name ?? 'Rival';
    const warNotes = warSt.history
      .slice(-6)
      .reverse()
      .map((h) =>
        h.kind === 'war_tie'
          ? `WAR TIE! ${formatCardBadge(h.humanCard)} vs ${formatCardBadge(h.cpuCard)}`
          : h.winnerId === 'human'
            ? `${formatPossessive(this.playerName)} ${formatCardBadge(h.humanCard)} beat ${formatPossessive(warCpuName)} ${formatCardBadge(h.cpuCard)} (+${h.potSize})`
            : `${formatPossessive(warCpuName)} ${formatCardBadge(h.cpuCard)} beat ${formatPossessive(this.playerName)} ${formatCardBadge(h.humanCard)} (+${h.potSize})`,
      );
    const warHuman = warSt.players[0];
    const warCpu = warSt.players[1];
    const isFaceDownTracker = warSt.config.mode !== 'tactical';
    const hDrawCount = isFaceDownTracker
      ? warHuman.drawDeck.length + warHuman.reserve.length
      : warHuman.drawDeck.length;
    const cDrawCount = isFaceDownTracker
      ? warCpu.drawDeck.length + warCpu.reserve.length
      : warCpu.drawDeck.length;
    const warBalanceSummary = `${this.playerName}: ${hDrawCount} Draw · ${warHuman.spoils.length} Won | ${shortPartnerName(warCpuName)}: ${cDrawCount} Draw · ${warCpu.spoils.length} Won`;
    const isBlitzWar = warSt.config.mode === 'blitz';
    const isBlitzTiebreak = isBlitzWar && warSt.roundNumber > warSt.maxRounds;
    return {
      buttonLabel: isBlitzWar
        ? isBlitzTiebreak
          ? 'Blitz • Tiebreak'
          : `Blitz • R${warSt.roundNumber}/${warSt.maxRounds}`
        : `Skirmishes • R${warSt.roundNumber}`,
      buttonShortLabel: isBlitzWar
        ? isBlitzTiebreak
          ? 'Tiebreak'
          : `R${warSt.roundNumber}/${warSt.maxRounds}`
        : `War R${warSt.roundNumber}`,
      sheetTitle: isBlitzWar
        ? isBlitzTiebreak
          ? 'BLITZ 26 • SUDDEN-DEATH TIEBREAK'
          : `BLITZ 26 LEDGER (ROUND ${warSt.roundNumber} / ${warSt.maxRounds})`
        : `DUEL & SPOILS LEDGER (ROUND ${warSt.roundNumber} / ${warSt.maxRounds})`,
      sheetSubtitle: `${warBalanceSummary}${
        warSt.config.warTieBurnCount === 1 ? ' (1-down, 1-up ties)' : ''
      }.`,
      recentNotes: warNotes,
    };
  }
}
