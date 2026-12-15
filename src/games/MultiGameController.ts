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
  PostHandAnalysis,
  Rank,
  Suit,
} from '../core/types';
import {
  resolveSeatCompass,
  type CardFlightEndpoint,
  type CardFlightSpec,
  type ClubTableConfig,
  type CompletedTrickHold,
  type CompletedTrickPlayCard,
  type DirectorBeatKind,
  type DirectorGameplayBeat,
  type HandGroupKind,
  type HandSortMode,
  type HumanQuickReactionId,
  type PartnerDecisionPosture,
  type RankDeductionCell,
  type RecentPlayEntry,
  type RuleRejectionEvent,
  type SeatCollectedSetGroup,
  type SeatCompass,
  type SeatRankChip,
  type SeatSummary,
  type SelectedCardPreview,
  type StructuredCoachHint,
  type TableCardsTrackerModel,
  type TableSceneState,
  type TableSceneVisualState,
  type TableSpotlightReveal,
  type TableStackKind,
  type UniversalPostHandSummary,
  type VisualCenterCard,
  type VisualHandCard,
  type VisualRivalSeat,
  type VisualTableStack,
  type WarTieBeatCard,
  type WarTieStagePhase,
  type WarTieStageState,
} from './adapter';
import { advanceSeedState, createGameRng } from './cardPhysicsRng';
import {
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
  type GinRummyMode,
  type GinRummyState,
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
  buildDecisionDramaSpec,
  getPersonalityProfile,
  type CpuDecisionDramaSpec,
  type CpuDecisionDramaTier,
} from './personalities';
import {
  ParlorBanterEngine,
  type BanterContext,
  type BanterFrequency,
  type BanterTrigger,
} from '../ui/ParlorBanterEngine';

export {
  resolveSeatCompass,
  type CardFlightEndpoint,
  type CardFlightSpec,
  type CompletedTrickHold,
  type CompletedTrickPlayCard,
  type DirectorBeatKind,
  type DirectorGameplayBeat,
  type HandSortMode,
  type HumanQuickReactionId,
  type RecentPlayEntry,
  type RuleRejectionEvent,
  type SeatCompass,
  type SeatSummary,
  type SelectedCardPreview,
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
  preStepWakeMs?: number;
  /** True when a defensive off-turn action (e.g. Old Maid bait-jut or fan mix) should not interrupt an active CPU beat. */
  isPassiveDuringCpuTurn?: boolean;
}

const DEFAULT_ROSTER_FALLBACK: readonly MascotId[] = ['barnaby', 'vesper', 'pip', 'mochi'];
const HAND_SORT_CYCLE: readonly HandSortMode[] = ['melds', 'rank', 'suit'];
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

function ensureOpponentCount(opponents: readonly MascotId[], needed: number): MascotId[] {
  const out: MascotId[] = [];
  for (const m of [...opponents, ...DEFAULT_ROSTER_FALLBACK]) {
    if (!out.includes(m)) out.push(m);
    if (out.length === needed) break;
  }
  return out;
}

function pluralUnit(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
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

export class MultiGameController {
  public readonly config: ClubTableConfig;
  private playerName: string;

  // Underlying game engines (strictly 1 active per match)
  private goFishSession: GoFishSession | null = null;
  private warState: WarState | null = null;
  private warUndoStack: WarState[] = [];

  private crazyState: CrazyEightsState | null = null;
  private crazyUndoStack: CrazyEightsState[] = [];

  private oldMaidState: OldMaidState | null = null;
  private oldMaidUndoStack: OldMaidState[] = [];

  private ginState: GinRummyState | null = null;
  private ginUndoStack: GinRummyState[] = [];

  private heartsState: HeartsState | null = null;
  private heartsUndoStack: HeartsState[] = [];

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
  } | null = null;
  private activeReactionPostures = new Map<string, PartnerDecisionPosture>();
  private activeReactionSeqs = new Map<string, number>();
  private activeReactionExpiresAtMs = new Map<string, number>();
  private reactionSeqCounter = 1;
  private activeBanterSlips = new Map<
    string,
    {
      headline: string;
      detail: string;
      tone: 'neutral' | 'positive' | 'warning';
      isHighDrama?: boolean;
    }
  >();
  private lastBanterExpiresAtMs = 0;
  private banterProtectedUntilMs = 0;
  private banterHighDramaLockUntilMs = 0;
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

  private bootActiveEngine(): void {
    const c = this.config;
    if (c.gameId === 'go_fish') {
      const gfCfg: GoFishConfig = {
        rulePreset: c.variantId === 'club' ? 'club' : 'classic',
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
      const mode: WarMode =
        c.variantId === 'tactical' ? 'tactical' : c.variantId === 'blitz' ? 'blitz' : 'classic';
      this.warState = createInitialWarState(
        {
          mode,
          opponent: c.opponents[0],
          difficulty: c.difficulty,
          seed: c.seed,
        },
        this.playerName,
      );
    } else if (c.gameId === 'crazy_eights') {
      const mode: CrazyEightsMode =
        c.variantId === 'countdown_club' || c.variantId === 'standard'
          ? 'countdown_club'
          : 'classic';
      this.crazyState = createInitialCrazyEightsState(
        {
          mode,
          playerCount: c.playerCount,
          opponents: c.opponents,
          difficulty: c.difficulty,
          targetMode: c.targetMode,
          seed: c.seed,
        },
        this.playerName,
      );
    } else if (c.gameId === 'old_maid') {
      const mode: OldMaidMode = c.variantId === 'tell_hunter' ? 'tell_hunter' : 'classic';
      this.oldMaidState = createInitialOldMaidState(
        {
          mode,
          playerCount: c.playerCount,
          opponents: c.opponents,
          difficulty: c.difficulty,
          targetMode: c.targetMode,
          manualHumanPairs: Boolean(c.interactiveTableMode),
          seed: c.seed,
        },
        this.playerName,
      );
    } else if (c.gameId === 'gin_rummy') {
      const mode: GinRummyMode = c.variantId === 'oklahoma' ? 'oklahoma' : 'standard';
      this.ginState = createInitialGinRummyState(
        {
          mode,
          opponent: c.opponents[0],
          difficulty: c.difficulty,
          targetMode: c.targetMode,
          seed: c.seed,
        },
        this.playerName,
      );
    } else if (c.gameId === 'hearts') {
      const mode: HeartsMode = c.variantId === 'jack_diamonds' ? 'jack_diamonds' : 'classic';
      const opps = ensureOpponentCount(c.opponents, 3) as [MascotId, MascotId, MascotId];
      this.heartsState = createInitialHeartsState(
        {
          mode,
          opponents: opps,
          difficulty: c.difficulty,
          targetMode: c.targetMode,
          seed: c.seed,
        },
        this.playerName,
      );
    }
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

  private emitCustomMascotBanter(
    speakerId: string,
    speakerMascot: MascotId,
    headline: string,
    detail: string,
    tone: 'neutral' | 'positive' | 'warning',
    isHighDrama: boolean,
    posture?: PartnerDecisionPosture,
  ): boolean {
    const now = Date.now();
    this.banterSeedCounter = (this.banterSeedCounter * 1664525 + 1013904223) >>> 0;
    if (posture) {
      this.triggerPartnerReaction(speakerId, posture, 2250);
    }
    if (this.activeBanterSlips.size > 0 && now < this.lastBanterExpiresAtMs) {
      if (!isHighDrama && now < this.banterProtectedUntilMs) {
        return false;
      }
      if (isHighDrama && now < this.banterHighDramaLockUntilMs) {
        return false;
      }
    }
    if (!this.banterEngine.shouldEmitForFrequency(this.banterFrequency, isHighDrama, this.banterSeedCounter)) {
      return false;
    }
    this.activeBanterSlips.clear();
    this.banterProtectedUntilMs = now + 4400;
    this.banterHighDramaLockUntilMs = isHighDrama ? now + 2200 : now + 1500;
    this.lastBanterExpiresAtMs = now + 5400;
    this.activeBanterSlips.set(speakerId, {
      headline,
      detail,
      tone,
      isHighDrama,
    });
    this.queueBanterChime(speakerMascot);
    if (!posture) {
      this.triggerPartnerReaction(speakerId, 'speaking', 2400);
    }
    return true;
  }

  private maybeEmitEndOfHandBanterAndBeat(wasRoundOverBefore: boolean): void {
    if (wasRoundOverBefore || !this.isRoundOrMatchOver()) return;
    const summary = this.getPostHandSummary();
    const rivals = this.getSeatedRivalSummaries();
    if (rivals.length === 0) return;

    const humanWon = summary.winnerId === 'human';
    const speaker = humanWon
      ? (this.oldMaidState?.oldMaidLoserId
          ? rivals.find((r) => r.playerId === this.oldMaidState!.oldMaidLoserId)
          : undefined) ?? rivals[0]
      : rivals.find((r) => r.playerId === summary.winnerId) ?? rivals[0];

    const seats = this.getSeats();
    const speakerSeat = seats.find((s) => s.playerId === speaker.playerId);

    this.emitTableBanter(
      {
        trigger: humanWon ? 'hand_loss_groan' : 'hand_win_celebration',
        speakerId: speaker.playerId,
        speakerMascot: speaker.mascotId,
        targetName: this.playerName,
      },
      true,
      humanWon ? 'caught_groan' : 'celebrate_nod',
    );

    if (summary.isMatchOver) {
      this.pushDirectorBeat({
        kind: humanWon ? 'match_win' : 'match_bust',
        actorId: humanWon ? 'human' : speaker.playerId,
        actorCompass: humanWon ? 'south' : speakerSeat?.seatCompass ?? 'north',
        mascotId: speaker.mascotId,
        intensity: 'dramatic',
      });
    } else {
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
          actorId: summary.winnerId,
          actorCompass: humanWon ? 'south' : speakerSeat?.seatCompass ?? 'north',
          mascotId: speaker.mascotId,
          intensity: 'dramatic',
        });
      }
    }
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
      this.pushDirectorBeat({
        kind: 'go_fish_refill',
        actorId: actor.id,
        actorCompass: resolveSeatCompass(actorIdx, pc),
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

    this.banterSeedCounter = (this.banterSeedCounter * 1664525 + 1013904223) >>> 0;
    const activeCpuId = this.getActiveCpuPlayerId();
    const speaker =
      (this.goFishSelectedTargetId
        ? rivals.find((r) => r.playerId === this.goFishSelectedTargetId)
        : undefined) ??
      (activeCpuId ? rivals.find((r) => r.playerId === activeCpuId) : undefined) ??
      rivals[this.banterSeedCounter % rivals.length];

    const exchange = this.banterEngine.generateExchange(
      {
        gameId: this.config.gameId,
        trigger: spec.trigger,
        speakerId: speaker.playerId,
        speakerMascot: speaker.mascotId,
        targetName: this.playerName,
        otherSeatedRivals: rivals,
      },
      this.banterSeedCounter,
    );

    const now = Date.now();
    this.activeBanterSlips.clear();
    this.banterProtectedUntilMs = now + 4400;
    this.banterHighDramaLockUntilMs = now + 2200;
    this.lastBanterExpiresAtMs = now + (exchange.reply ? 6200 : 5400);
    this.activeBanterSlips.set(exchange.primary.playerId, {
      headline: exchange.primary.headline,
      detail: exchange.primary.detail,
      tone: exchange.primary.tone,
      isHighDrama: true,
    });
    this.triggerPartnerReaction(exchange.primary.playerId, spec.posture, 2400);
    this.queueBanterChime(exchange.primary.mascotId);

    if (exchange.reply) {
      this.activeBanterSlips.set(exchange.reply.playerId, {
        headline: exchange.reply.headline,
        detail: exchange.reply.detail,
        tone: exchange.reply.tone,
        isHighDrama: true,
      });
      this.triggerPartnerReaction(exchange.reply.playerId, 'speaking', 2700);
    }

    return {
      audioEvents: this.drainBanterChimes(['ui_click']),
      isPassiveDuringCpuTurn: this.isCpuTurn(),
      directorBeats: this.drainDirectorBeats(),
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
    for (const exp of this.activeReactionExpiresAtMs.values()) {
      if (exp > now) candidates.push(exp - now + 90);
    }
    if (candidates.length === 0) return 2600;
    return Math.max(450, Math.min(...candidates));
  }

  private emitTableBanter(
    ctx: Omit<BanterContext, 'gameId' | 'otherSeatedRivals'>,
    isHighDrama = false,
    posture?: PartnerDecisionPosture,
  ): boolean {
    const now = Date.now();
    this.banterSeedCounter = (this.banterSeedCounter * 1664525 + 1013904223) >>> 0;
    if (posture) {
      this.triggerPartnerReaction(ctx.speakerId, posture, 2250);
    }
    // Check active subtitle protection lock BEFORE mutating BanterEngine frequency step counters!
    if (this.activeBanterSlips.size > 0 && now < this.lastBanterExpiresAtMs) {
      if (!isHighDrama && now < this.banterProtectedUntilMs) {
        return false;
      }
      if (isHighDrama && now < this.banterHighDramaLockUntilMs) {
        return false;
      }
    }
    if (!this.banterEngine.shouldEmitForFrequency(this.banterFrequency, isHighDrama, this.banterSeedCounter)) {
      return false;
    }
    const exchange = this.banterEngine.generateExchange(
      {
        ...ctx,
        gameId: this.config.gameId,
        otherSeatedRivals: this.getSeatedRivalSummaries(),
      },
      this.banterSeedCounter,
    );
    this.activeBanterSlips.clear();
    this.banterProtectedUntilMs = now + 4400;
    this.banterHighDramaLockUntilMs = isHighDrama ? now + 2200 : now + 1500;
    this.lastBanterExpiresAtMs = now + (exchange.reply ? 6200 : 5400);
    this.activeBanterSlips.set(exchange.primary.playerId, {
      headline: exchange.primary.headline,
      detail: exchange.primary.detail,
      tone: exchange.primary.tone,
      isHighDrama,
    });
    this.queueBanterChime(exchange.primary.mascotId);
    if (!posture) {
      this.triggerPartnerReaction(exchange.primary.playerId, 'speaking', 2400);
    }
    if (exchange.reply) {
      this.activeBanterSlips.set(exchange.reply.playerId, {
        headline: exchange.reply.headline,
        detail: exchange.reply.detail,
        tone: exchange.reply.tone,
        isHighDrama,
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
    if (this.activeBanterSlips.size > 0 && now < this.banterProtectedUntilMs) {
      return false;
    }
    const rivals = this.getSeatedRivalSummaries();
    if (rivals.length === 0) return false;
    this.banterSeedCounter = (this.banterSeedCounter + 31) >>> 0;
    const pick = rivals[this.banterSeedCounter % rivals.length];
    const line = this.banterEngine.generateSlowPlayNeedle(
      pick.playerId,
      pick.mascotId,
      this.banterSeedCounter,
    );
    this.activeBanterSlips.clear();
    this.banterProtectedUntilMs = now + 4400;
    this.lastBanterExpiresAtMs = now + 5400;
    this.activeBanterSlips.set(pick.playerId, {
      headline: line.headline,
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
  ): void {
    if (!playerId) {
      this.activeDeliberation = null;
      return;
    }
    this.activeDeliberation = { playerId, posture, isHeavy };
    if (emitThinkingMutter && this.banterFrequency !== 'quiet') {
      const now = Date.now();
      if (this.activeBanterSlips.size > 0 && now < this.banterProtectedUntilMs) {
        return;
      }
      const rival = this.getSeatedRivalSummaries().find((r) => r.playerId === playerId);
      if (rival) {
        this.banterSeedCounter = (this.banterSeedCounter + 53) >>> 0;
        const mutter = this.banterEngine.generateThinkingMutter(
          rival.playerId,
          rival.mascotId,
          this.config.gameId,
          this.banterSeedCounter,
        );
        this.activeBanterSlips.clear();
        this.banterProtectedUntilMs = now + 3800;
        this.lastBanterExpiresAtMs = now + 4800;
        this.activeBanterSlips.set(rival.playerId, {
          headline: mutter.headline,
          detail: mutter.detail,
          tone: mutter.tone,
        });
      }
    }
  }

  public getActiveCpuPlayerId(): string | undefined {
    if (!this.isCpuTurn()) return undefined;
    if (this.goFishSession) return this.goFishSession.getActivePlayer()?.id;
    if (this.crazyState) return this.crazyState.players[this.crazyState.activePlayerIndex]?.id;
    if (this.oldMaidState) return this.oldMaidState.players[this.oldMaidState.activePlayerIndex]?.id;
    if (this.ginState) return this.ginState.players[this.ginState.activePlayerIndex]?.id;
    if (this.heartsState) return this.heartsState.players[this.heartsState.activePlayerIndex]?.id;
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
      const rankCounts = new Map<Rank, number>();
      for (const c of actor?.hand ?? []) {
        rankCounts.set(c.rank, (rankCounts.get(c.rank) ?? 0) + 1);
      }
      const hasPair = Array.from(rankCounts.values()).some((n) => n >= 2);
      const tier: CpuDecisionDramaTier =
        st.pond.length <= 8 || (st.config.rulePreset === 'club' && hasPair && st.turnNumber >= 4)
          ? 'big_decision'
          : 'consider';
      return buildDecisionDramaSpec(tier, mascotId, 'gofish_ask', jit);
    }

    if (this.ginState) {
      const st = this.ginState;
      const actor = st.players[st.activePlayerIndex];
      if (st.phase === 'drawing') {
        const top = st.discardPile[st.discardPile.length - 1];
        const tier: CpuDecisionDramaTier =
          st.stock.length <= 8 || (top && top.rank >= 11) ? 'consider' : 'snap';
        return buildDecisionDramaSpec(tier, mascotId, 'gin_draw', jit);
      }
      const eval11 = evaluateElevenCardKnockOptions(
        actor.hand,
        st.knockLimit,
        st.justPickedDiscardId,
      );
      const tier: CpuDecisionDramaTier =
        eval11.canKnock || st.stock.length <= 12 ? 'big_decision' : 'consider';
      return buildDecisionDramaSpec(tier, mascotId, 'gin_discard_or_knock', jit);
    }

    if (this.heartsState) {
      const st = this.heartsState;
      const seat = st.activePlayerIndex;
      const legal = getLegalHeartsCards(st, seat);
      if (legal.length <= 1) {
        return buildDecisionDramaSpec('snap', mascotId, 'hearts_forced_singleton', jit);
      }
      const hasQueenOrJackInTrick = st.currentTrick.some(
        (t) => t.card.id === QUEEN_OF_SPADES_ID || t.card.id === JACK_OF_DIAMONDS_ID,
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
      const playable = actor.hand.filter((c) => isCrazyEightsCardPlayable(st, c));
      if (playable.length === 0) {
        return buildDecisionDramaSpec('snap', mascotId, 'c8_forced_draw', jit);
      }
      const nextLow = st.players.some((p) => p.id !== actor.id && p.hand.length <= 2);
      const onlyWild = playable.every((c) => c.rank === 8);
      const tier: CpuDecisionDramaTier =
        st.pendingDrawCount > 0 || actor.hand.length <= 2 || nextLow || onlyWild
          ? 'big_decision'
          : playable.length === 1
            ? 'snap'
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
    return undefined;
  }

  private rejectIfInactiveTurn(opts?: { cardId?: string; target?: string }): null | false {
    if (this.isRoundOrMatchOver()) {
      return this.rejectTap(
        this.isMatchOver()
          ? 'Match complete — open the score ledger to start a rematch!'
          : 'Hand complete — deal the next hand to continue!',
        opts,
      );
    }
    if (this.isCpuTurn()) {
      const cpuName = this.getActiveTurnActorName() ?? 'your rival';
      return this.rejectTap(`Wait for ${cpuName} to finish their turn!`, opts);
    }
    return false;
  }

  // ==========================================================================
  // HAND SORTING CONTROLS (BY MELDS / BY RANK / BY SUIT)
  // ==========================================================================
  public getHandSortMode(): HandSortMode {
    return this.handSortMode;
  }

  public getAvailableHandSortModes(): readonly HandSortMode[] {
    return HAND_SORT_CYCLE;
  }

  public setHandSortMode(mode: HandSortMode): HandSortMode {
    if (!HAND_SORT_CYCLE.includes(mode)) return this.handSortMode;
    this.handSortMode = mode;
    this.hasExplicitHandSortOverride = true;
    this.customHandOrder = null;
    this.clearRejection();
    return this.handSortMode;
  }

  public cycleHandSort(): HandSortMode {
    const curIdx = HAND_SORT_CYCLE.indexOf(this.handSortMode);
    const nextMode = HAND_SORT_CYCLE[(curIdx + 1) % HAND_SORT_CYCLE.length];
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
    return 1;
  }

  private getRawHumanCards(): Card[] {
    if (this.goFishSession) return this.goFishSession.getState().players[0]?.hand ?? [];
    if (this.warState) return this.warState.players[0]?.reserve ?? [];
    if (this.crazyState) return this.crazyState.players[0]?.hand ?? [];
    if (this.oldMaidState) return this.oldMaidState.players[0]?.hand ?? [];
    if (this.ginState) return this.ginState.players[0]?.hand ?? [];
    if (this.heartsState) return this.heartsState.players[0]?.hand ?? [];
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

  public setGoFishTarget(rivalId: string): boolean {
    if (!this.goFishSession || typeof rivalId !== 'string' || rivalId.trim().length === 0) {
      return false;
    }
    const st = this.goFishSession.getState();
    const clicked = st.players.find((p) => p.id === rivalId && !p.isHuman);
    if (!clicked || clicked.hand.length === 0) return false;
    const resolved = this.goFishSession.resolveTargetId(rivalId);
    if (!resolved || resolved !== clicked.id) return false;
    this.goFishSelectedTargetId = resolved;
    return true;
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
        ? 'Match complete — open the score ledger to start a rematch!'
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
      const reason = `Wait for ${cpuName} to finish their turn!`;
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
        const reason = 'That set is already on the table — tap Cap 4th instead!';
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
        const reason = 'Choose a new suit (♠, ♥, ♦, or ♣) on the Brass Suit-Compass first!';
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
        const detail =
          card.rank === 8
            ? 'Wild 8 — declare any suit'
            : st.pendingDrawCount > 0
              ? `Stacks onto Draw +${st.pendingDrawCount} chain`
              : `Matches active ${formatSuitTitleWithSymbol(st.activeSuit)} pile`;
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
              : 'Nudge card +14px proud as psychological bait for the next drawer',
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
      const afterSol = solveOptimalGinMelds(st.players[0].hand.filter((c) => c.id !== card.id));
      const knockReadyNote =
        afterSol.deadwoodPoints === 0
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
      const detail =
        st.currentTrick.length === 0
          ? `Opens Trick ${st.trickNumber}`
          : leadSuit && card.suit !== leadSuit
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
      return {
        summaryLabel: `${p.name} • ${p.totalScore} pts • ${pluralUnit(p.tricksWonThisHand, 'trick')}`,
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
        const sol = solveHand(customOrdered ?? p.hand);
        pts = sol.deadwoodPoints;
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
      this.banterProtectedUntilMs = 0;
      this.banterHighDramaLockUntilMs = 0;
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

    const suppressHeartsPassBubbles =
      state.gameId === 'hearts' && state.phase === 'passing_cards';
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
              headline: banterSlip.headline,
              detail: banterSlip.detail,
              tone: banterSlip.tone,
            };
      const seatChips = this.buildSeatRankChipsForPlayer(rival.playerId);
      const prowledBlindSlot =
        this.oldMaidProwl && this.oldMaidProwl.donorId === rival.playerId
          ? this.oldMaidProwl.slotIndex
          : undefined;
      return {
        ...rival,
        decisionPosture: posture,
        reactionSeq,
        isDeliberatingHeavy: isDelib ? this.activeDeliberation!.isHeavy : false,
        prowledBlindSlot,
        ...seatChips,
        speechSlip: resolvedSlip,
      };
    });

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
    const inactive = this.rejectIfInactiveTurn({ target: 'hold_and_pass' });
    if (inactive === null) return null;
    if (!this.crazyState || !this.crazyState.hasDrawnThisTurn) {
      return this.rejectTap('You can only Hold & Pass immediately after drawing a playable card!', {
        target: 'hold_and_pass',
      });
    }
    this.clearHint();
    this.clearRejection();
    this.explicitSelectedCardId = undefined;
    this.crazyUndoStack.push(structuredClone(this.crazyState));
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
    if (!this.oldMaidState || this.oldMaidState.phase !== 'playing') {
      return this.rejectTap('Pair matching is only active in Old Maid!', { target: 'lay_pairs' });
    }
    const wasRoundOver = this.isRoundOrMatchOver();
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
      this.oldMaidUndoStack = [];
    } else {
      this.oldMaidUndoStack.push(prevState);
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
      audioEvents: this.drainBanterChimes(['book_thump', 'trio_chime']),
      useSurfaceCardSlap: true,
      flights,
      directorBeats: this.drainDirectorBeats(),
      recommendedDwellMs: 680,
    };
  }

  public handleGoFishHumanReply(): StepExecutionResult | null {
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

    if (hitEv) {
      const stealCnt = this.banterEngine.recordSteal(pending.askerId, 'human');
      this.triggerPartnerReaction(pending.askerId, 'celebrate_nod', 2100);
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
          newMelds.length > 0
            ? 'gofish_book_slammed'
            : pending.callHook || hookWinEv
              ? 'gofish_hook_called'
              : 'gofish_ask_hit_human';
        this.emitTableBanter(
          {
            trigger: hitTrigger,
            speakerId: asker.id,
            speakerMascot: asker.mascotId,
            targetName: this.playerName,
            rank: newMelds[0]?.rank ?? pending.rank,
            grudgeCount: stealCnt,
          },
          true,
          'celebrate_nod',
        );
      }
      this.pushDirectorBeat({
        kind: newMelds.length > 0 || hookWinEv ? 'big_score_or_book' : 'rival_draw',
        actorId: pending.askerId,
        actorCompass: askerCompass,
        mascotId: asker?.mascotId,
        cards: hitEv.cardsMoved ? hitEv.cardsMoved.map((c) => ({ ...c })) : undefined,
        intensity: newMelds.length > 0 || hookWinEv ? 'dramatic' : 'normal',
      });
    } else {
      this.triggerPartnerReaction(pending.askerId, wishEv ? 'surprised_jolt' : 'caught_groan', 1900);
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
      }
      if (asker?.mascotId) {
        const missTrigger: BanterTrigger =
          newMelds.length > 0
            ? 'gofish_book_slammed'
            : wishEv
              ? 'winning_gloating'
              : hookLossEv
                ? 'losing_grumble'
                : 'gofish_miss_pond';
        this.emitTableBanter(
          {
            trigger: missTrigger,
            speakerId: asker.id,
            speakerMascot: asker.mascotId,
            targetName: this.playerName,
            rank: newMelds[0]?.rank ?? pending.rank,
          },
          Boolean(newMelds.length > 0 || hookLossEv || wishEv),
          newMelds.length > 0 || wishEv ? 'celebrate_nod' : 'caught_groan',
        );
      }
      if (wishEv) {
        this.pushDirectorBeat({
          kind: 'go_fish_wish',
          actorId: pending.askerId,
          actorCompass: askerCompass,
          mascotId: asker?.mascotId,
          intensity: 'dramatic',
        });
      } else if (fishEv) {
        this.pushDirectorBeat({
          kind: 'rival_draw',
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
    this.maybeEmitEndOfHandBanterAndBeat(wasRoundOver);

    return {
      audioEvents: this.drainBanterChimes(audioEvents),
      useSurfaceCardSlap: Boolean(hitEv),
      useSurfaceCardSlide: !hitEv,
      flights: flights.length > 0 ? flights : undefined,
      directorBeats: this.drainDirectorBeats(),
      recommendedDwellMs: newMelds.length > 0 ? 960 : 740,
    };
  }

  public handleGoFishSlamMeld(rank?: Rank): StepExecutionResult | null {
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
      return this.rejectTap('Collect 3 matching cards (Club) or 4 (Classic) to slam a set!', {
        target: 'slam_meld',
      });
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
    if (rivals.length > 0) {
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
    this.maybeEmitEndOfHandBanterAndBeat(wasRoundOver);

    return {
      audioEvents: this.drainBanterChimes(audioEvents),
      useSurfaceCardSlap: true,
      flights,
      directorBeats: this.drainDirectorBeats(),
      recommendedDwellMs: 760,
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
    this.heartsUndoStack = [];
    const prevTrickNum = this.heartsState.trickNumber;
    this.heartsState = applyHeartsAction(this.heartsState, {
      type: 'CLAIM_REMAINING_TRICKS',
      seatIndex: 0,
    });
    const hold = this.buildCompletedTrickHoldFromLast(prevTrickNum);
    this.activeCompletedTrickHold = hold;
    if (this.heartsState.moonShooterId) {
      const shooterIdx = Math.max(
        0,
        this.heartsState.players.findIndex((p) => p.id === this.heartsState!.moonShooterId),
      );
      const shooter = this.heartsState.players[shooterIdx];
      this.pushDirectorBeat({
        kind: 'shoot_the_moon',
        actorId: shooter?.id,
        actorCompass: resolveSeatCompass(shooterIdx, 4),
        mascotId: shooter?.mascotId,
        pointsDelta: 26,
        intensity: 'dramatic',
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
    const hasJackOfDiamonds = plays.some((p) => p.card.id === JACK_OF_DIAMONDS_ID);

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
      recommendedDwellMs: hasQueenOfSpades ? 850 : 700,
    };
  }

  public getWarTieStage(): WarTieStageState | undefined {
    return this.activeWarTieStage;
  }

  public clearWarTieStage(): void {
    if (this.activeWarTieStage?.stage === 'war_resolved') {
      this.activeWarTieStage = undefined;
    }
  }

  public advanceWarTieStage(): WarTieStageState | undefined {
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
        nextStep < cur.totalBurnPairs ? `${nextStep}...` : `${nextStep} — FLIP!`;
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

    const beats: WarTieBeatCard[] = prevPot.map((entry, idx) => ({
      id: `war-staked-${idx}-${entry.card.id}`,
      ownerId: entry.ownerId,
      ownerCompass: entry.ownerId === 'human' ? 'south' : 'north',
      card: { ...entry.card },
      faceUp: entry.faceUp,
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

    const spoilsWon = prevPot.length + 2;
    return {
      active: true,
      warDepth: Math.max(1, prevWarDepth),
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
    return false;
  }

  public isMatchOver(): boolean {
    if (this.goFishSession) return this.goFishSession.getState().phase === 'match_over';
    if (this.warState) return this.warState.phase === 'match_over';
    if (this.crazyState) return this.crazyState.phase === 'match_over';
    if (this.oldMaidState) return this.oldMaidState.phase === 'match_over';
    if (this.ginState) return this.ginState.phase === 'match_over';
    if (this.heartsState) return this.heartsState.phase === 'match_over';
    return false;
  }

  public isCpuTurn(): boolean {
    if (this.isRoundOrMatchOver()) return false;
    if (this.goFishSession) return this.goFishSession.isCpuTurn();
    if (this.warState) return false; // War resolves both duel soldiers simultaneously on human tap!
    if (this.crazyState) {
      return this.crazyState.phase === 'playing' && !this.crazyState.players[this.crazyState.activePlayerIndex].isHuman;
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
    return false;
  }

  public getActiveCpuMascotId(): MascotId | undefined {
    if (this.goFishSession) return this.goFishSession.getActivePlayer()?.mascotId;
    if (this.crazyState) return this.crazyState.players[this.crazyState.activePlayerIndex]?.mascotId;
    if (this.oldMaidState) return this.oldMaidState.players[this.oldMaidState.activePlayerIndex]?.mascotId;
    if (this.ginState) return this.ginState.players[this.ginState.activePlayerIndex]?.mascotId;
    if (this.heartsState) return this.heartsState.players[this.heartsState.activePlayerIndex]?.mascotId;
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
    if (this.goFishSession && !this.goFishStrictUndoLocked && this.goFishSession.canUndo()) {
      this.goFishHookArmed = false;
      this.goFishSession.undo();
      this.restoreCustomOrderAfterUndo();
      this.syncGoFishSelections();
      return true;
    }
    if (this.warState && this.warUndoStack.length > 0) {
      this.warState = this.warUndoStack.pop()!;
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
      this.heartsState.undosUsed += 1;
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
        title: 'Parlor Coach • Hand Complete',
        recommendedLabel: this.isMatchOver() ? 'Start Rematch' : 'Deal Next Hand',
        reason: 'Review the post-hand ledger or deal the next hand to keep playing.',
      };
    }

    if (this.isCpuTurn()) {
      const cpuName = this.getActiveTurnActorName() ?? 'Rival';
      return {
        title: 'Parlor Coach • Rival Turn',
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
          structured = {
            title: 'Go Fish Coach • Tell Them Go Fish!',
            recommendedLabel: 'Tap the Pond — tell them Go Fish!',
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
        title: `Go Fish Coach • ${oddsTag} Hit Odds (EV ${h.expectedPoints.toFixed(1)})`,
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
              : `Crazy Eights Coach • Shed ${getCrazyEightsCardPenalty(card)} Pts`,
          recommendedLabel:
            card.rank === 8 && h.recommendedSuit
              ? `Play ${formatCardBadge(card)} -> ${formatSuitTitleWithSymbol(h.recommendedSuit)}`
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
          reason: `${h.reason} (Current deadwood: ${curSol.deadwoodPoints} pts across ${pluralUnit(curSol.melds.length, 'meld')}.)`,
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
          structured = {
            title: 'Gin Rummy Coach • Deadwood Trim & Defense',
            recommendedLabel: `Discard ${formatCardBadge(card)}`,
            reason: `Discard ${formatCardBadge(card)} (${ginDeadwoodValue(card.rank)} pts) to trim deadwood to ${afterSol.deadwoodPoints} pts (target ≤ ${st.knockLimit}) while starving ${formatPossessive(st.players[1].name)} public pickups.`,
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
          title: 'Hearts Coach • Claim Remaining Tricks (TRAM)',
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
          h.tactic === 'slough_queen' || pick?.id === QUEEN_OF_SPADES_ID
            ? 'Hearts Coach • Queen of Spades Slough!'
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

    return {
      title: 'Parlor Coach',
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
    this.banterProtectedUntilMs = 0;
    this.banterHighDramaLockUntilMs = 0;
    this.pendingBanterChimes = [];
    this.pendingDirectorBeats = [];
    this.pendingOldMaidCpuPick = null;
    this.banterEngine.resetSessionMemory();
    this.customHandOrder = null;
    this.explicitSelectedCardId = undefined;
    this.goFishSelectedCardId = undefined;
    if (this.goFishSession) {
      this.goFishHookArmed = false;
      this.goFishStrictUndoLocked = false;
      this.goFishSession.startNextHand();
      this.syncGoFishSelections();
    } else if (this.crazyState) {
      this.crazyUndoStack = [];
      this.crazyState = applyCrazyEightsAction(this.crazyState, { type: 'START_NEXT_HAND' });
    } else if (this.oldMaidState) {
      this.oldMaidUndoStack = [];
      this.oldMaidState = applyOldMaidAction(this.oldMaidState, { type: 'START_NEXT_HAND' });
    } else if (this.ginState) {
      this.ginUndoStack = [];
      this.ginState = applyGinRummyAction(this.ginState, { type: 'START_NEXT_HAND' });
    } else if (this.heartsState) {
      this.heartsUndoStack = [];
      this.heartsState = applyHeartsAction(this.heartsState, { type: 'START_NEXT_HAND' });
    }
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
            this.warState.players[0].reserve.length <= 1 &&
            this.warState.config.mode !== 'tactical',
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
      if (human.reserve.length === 0) {
        return this.rejectTap('No cards remaining in your Reserve!', { cardId: clickKey });
      }
      if (!clickKey || !human.reserve.some((c) => c.id === clickKey)) {
        return this.rejectTap(
          this.warState.config.mode === 'tactical'
            ? 'Choose one of the Soldiers currently in your 3-Card Reserve!'
            : 'Tap your top Soldier card or the Brass FLIP coin to battle!',
          { cardId: clickKey },
        );
      }
      const wasRoundOver = this.isRoundOrMatchOver();
      this.clearHint();
      this.clearRejection();
      this.explicitSelectedCardId = undefined;
      if (this.isStrictAntiXRayMode()) {
        this.warUndoStack = [];
      } else {
        this.warUndoStack.push(structuredClone(this.warState));
      }
      const prevWarDepth = this.warState.warDepth;
      const prevPot = this.warState.pot.map((e) => ({ ...e, card: { ...e.card } }));

      this.warState = playWarDuelStep(this.warState, clickKey);
      const last = this.warState.lastDuel;
      const warCpu = this.warState.players[1];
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
            },
            true,
            'surprised_jolt',
          );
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
          this.emitTableBanter(
            {
              trigger: 'war_pot_swept',
              speakerId: warCpu.id,
              speakerMascot: warCpu.mascotId,
              rank: last.cpuCard.rank,
              pointsDelta: prevPot.length + 2,
            },
            true,
            'celebrate_nod',
          );
          this.pushDirectorBeat({
            kind: 'big_score_or_book',
            actorId: warCpu.id,
            actorCompass: 'north',
            mascotId: warCpu.mascotId,
            pointsDelta: prevPot.length + 2,
            intensity: 'dramatic',
          });
        } else if (last.wasWar && last.winnerId === 'human') {
          this.triggerPartnerReaction(warCpu.id, 'caught_groan', 2300);
          this.emitTableBanter(
            {
              trigger: 'war_upset',
              speakerId: warCpu.id,
              speakerMascot: warCpu.mascotId,
              rank: last.humanCard.rank,
              pointsDelta: prevPot.length + 2,
            },
            true,
            'caught_groan',
          );
          this.pushDirectorBeat({
            kind: 'big_score_or_book',
            actorId: 'human',
            actorCompass: 'south',
            mascotId: warCpu.mascotId,
            pointsDelta: prevPot.length + 2,
            intensity: 'dramatic',
          });
        } else if (last.winnerId === warCpu.id) {
          this.triggerPartnerReaction(warCpu.id, 'celebrate_nod', 1550);
          this.emitTableBanter(
            {
              trigger: 'war_clash',
              speakerId: warCpu.id,
              speakerMascot: warCpu.mascotId,
              rank: last.cpuCard.rank,
              suit: last.cpuCard.suit,
            },
            false,
            'celebrate_nod',
          );
          this.pushDirectorBeat({
            kind: 'rival_play',
            actorId: warCpu.id,
            actorCompass: 'north',
            mascotId: warCpu.mascotId,
            cards: [last.cpuCard],
            intensity: 'subtle',
          });
        } else if (last.winnerId === 'human') {
          this.triggerPartnerReaction(warCpu.id, 'caught_groan', 1550);
          this.emitTableBanter(
            {
              trigger: last.cpuCard.rank >= 11 ? 'war_upset' : 'war_clash',
              speakerId: warCpu.id,
              speakerMascot: warCpu.mascotId,
              rank: last.humanCard.rank,
              suit: last.humanCard.suit,
            },
            false,
            'caught_groan',
          );
          this.pushDirectorBeat({
            kind: 'rival_play',
            actorId: warCpu.id,
            actorCompass: 'north',
            mascotId: warCpu.mascotId,
            cards: [last.cpuCard],
            intensity: 'subtle',
          });
        }
      }
      this.maybeEmitEndOfHandBanterAndBeat(wasRoundOver);

      if (this.warState.phase === 'in_war_tie') {
        this.activeWarTieStage = this.buildWarTieStageFromPot(prevPot.length, this.warState);
      } else if ((prevWarDepth > 0 || last?.wasWar) && this.warState.warDepth === 0) {
        this.activeWarTieStage = this.buildWarResolvedStage(prevPot, Math.max(1, prevWarDepth), this.warState);
      } else {
        this.activeWarTieStage = undefined;
      }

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
      return {
        audioEvents: this.drainBanterChimes(warAudio),
        useSurfaceCardSlap: true,
        flight: last ? { card: last.humanCard, faceUp: true, from: 'human', to: 'discard' } : undefined,
        flights: warFlights.length > 0 ? warFlights : undefined,
        directorBeats: this.drainDirectorBeats(),
        warTieStage: this.activeWarTieStage,
        recommendedDwellMs: this.activeWarTieStage?.recommendedStepMs ?? 560,
      };
    }

    if (this.crazyState) {
      if (this.crazyState.phase === 'choosing_wild_suit') {
        return this.rejectTap(
          'Choose a new suit (♠, ♥, ♦, or ♣) on the Brass Suit-Compass first!',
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
      this.clearHint();
      this.clearRejection();
      this.explicitSelectedCardId = undefined;
      this.crazyUndoStack.push(structuredClone(this.crazyState));
      this.crazyState = applyCrazyEightsAction(this.crazyState, {
        type: 'PLAY_CARD',
        actorId: 'human',
        cardId: card.id,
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
      this.maybeEmitEndOfHandBanterAndBeat(wasRoundOver);
      const c8Audio: AudioEventId[] = card.rank === 8 ? ['brass_coin'] : [];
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
      this.ginUndoStack.push(structuredClone(this.ginState));
      this.ginState = applyGinRummyAction(this.ginState, {
        type: 'DISCARD',
        actorId: 'human',
        cardId: card.id,
      });
      this.maybeEmitEndOfHandBanterAndBeat(wasRoundOver);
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
        this.clearHint();
        this.clearRejection();
        this.explicitSelectedCardId = undefined;
        const trickLenBefore = this.heartsState.currentTrick.length;
        if (this.isStrictAntiXRayMode() || (trickLenBefore > 0 && trickLenBefore < 3)) {
          this.heartsUndoStack = [];
        } else {
          this.heartsUndoStack.push(structuredClone(this.heartsState));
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
        if (this.isRoundOrMatchOver() || (wasCompletingTrick && this.isCpuTurn())) {
          this.heartsUndoStack = [];
        }
        const justBrokeHearts = !heartsBrokenBefore && this.heartsState.heartsBroken;
        const hold =
          wasCompletingTrick && this.heartsState.currentTrick.length === 0
            ? this.buildCompletedTrickHoldFromLast(completingTrickNum)
            : undefined;
        if (hold) {
          this.activeCompletedTrickHold = hold;
          const trickWinner = this.heartsState.players[hold.winnerSeatIndex];
          if (trickWinner && !trickWinner.isHuman) {
            if (hold.hasQueenOfSpades || hold.rawPenaltyPoints > 0) {
              this.triggerPartnerReaction(trickWinner.id, 'caught_groan', 2200);
            } else {
              this.triggerPartnerReaction(trickWinner.id, 'celebrate_nod', 1750);
            }
          }
          if (hold.hasQueenOfSpades) {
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
            });
            if (dumperPlayer?.isHuman) {
              if (trickWinner && !trickWinner.isHuman && trickWinner.mascotId) {
                this.banterEngine.recordQueenDump('human', trickWinner.id);
                this.emitTableBanter(
                  {
                    trigger: 'hearts_human_dumped_queen',
                    speakerId: trickWinner.id,
                    speakerMascot: trickWinner.mascotId,
                    targetName: this.playerName,
                  },
                  true,
                  'caught_groan',
                );
              }
            } else if (dumperPlayer && !dumperPlayer.isHuman && dumperPlayer.mascotId) {
              if (hold.winnerId !== dumperPlayer.id) {
                const victimIsHuman = Boolean(trickWinner?.isHuman);
                this.banterEngine.recordQueenDump(dumperPlayer.id, hold.winnerId);
                this.emitTableBanter(
                  {
                    trigger: victimIsHuman ? 'hearts_queen_dumped_on_human' : 'hearts_queen_dumped',
                    speakerId: dumperPlayer.id,
                    speakerMascot: dumperPlayer.mascotId,
                    targetPlayerId:
                      trickWinner && !trickWinner.isHuman ? trickWinner.id : undefined,
                    targetMascot: trickWinner?.mascotId,
                    targetName: trickWinner?.name,
                  },
                  true,
                  'confident_lean',
                );
              } else {
                this.emitTableBanter(
                  {
                    trigger: 'hearts_ate_queen',
                    speakerId: dumperPlayer.id,
                    speakerMascot: dumperPlayer.mascotId,
                  },
                  true,
                  'caught_groan',
                );
              }
            }
          } else if (hold.hasJackOfDiamonds && this.heartsState.config.mode === 'jack_diamonds') {
            if (trickWinner && !trickWinner.isHuman && trickWinner.mascotId) {
              this.emitTableBanter(
                {
                  trigger: 'hearts_jack_diamonds',
                  speakerId: trickWinner.id,
                  speakerMascot: trickWinner.mascotId,
                  targetName: trickWinner.name,
                },
                true,
                'celebrate_nod',
              );
            } else {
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
          } else if (justBrokeHearts) {
            const speaker = this.heartsState.players[1];
            if (speaker?.mascotId) {
              this.emitTableBanter(
                {
                  trigger: 'hearts_broken',
                  speakerId: speaker.id,
                  speakerMascot: speaker.mascotId,
                },
                true,
                'surprised_jolt',
              );
            }
          }
        } else if (card.id === QUEEN_OF_SPADES_ID) {
          this.pushDirectorBeat({
            kind: 'hearts_queen_drop',
            actorId: 'human',
            actorCompass: 'south',
            cards: [card],
            pointsDelta: 13,
            intensity: 'dramatic',
          });
          for (const p of this.heartsState.players) {
            if (!p.isHuman) {
              this.triggerPartnerReaction(p.id, 'surprised_jolt', 1800);
            }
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
              },
              true,
              'surprised_jolt',
            );
          }
        }
        if (this.heartsState.moonShooterId) {
          const shooterIdx = Math.max(
            0,
            this.heartsState.players.findIndex((p) => p.id === this.heartsState!.moonShooterId),
          );
          const shooter = this.heartsState.players[shooterIdx];
          this.pushDirectorBeat({
            kind: 'shoot_the_moon',
            actorId: shooter?.id,
            actorCompass: resolveSeatCompass(shooterIdx, 4),
            mascotId: shooter?.mascotId,
            pointsDelta: 26,
            intensity: 'dramatic',
          });
        }
        this.maybeEmitEndOfHandBanterAndBeat(wasRoundOver);
        const hrtAudio: AudioEventId[] = card.id === QUEEN_OF_SPADES_ID ? ['hook_call'] : [];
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
          recommendedDwellMs: hold?.recommendedDwellMs,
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
          : 'Tap your deck or the Brass FLIP coin to battle!',
        { target: playerId },
      );
    }

    if (this.crazyState) {
      const reason =
        this.crazyState.phase === 'choosing_wild_suit'
          ? 'Choose a new suit (♠, ♥, ♦, or ♣) on the Brass Suit-Compass!'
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
        `Pair your matching cards first before ${nextActor} draws!`,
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
        `Tap one of the ${donor.hand.length} fanned card${donor.hand.length === 1 ? '' : 's'} in ${formatPossessive(donor.name)} hand to draw!`,
        { target: `${rivalId}:slot:${slotIndex}` },
      );
    }

    const wasRoundOver = this.isRoundOrMatchOver();
    const donorWasSafe = donor.isSafe;
    this.clearHint();
    this.clearRejection();
    if (this.isStrictAntiXRayMode()) {
      this.oldMaidUndoStack = [];
    } else {
      this.oldMaidUndoStack.push(structuredClone(this.oldMaidState));
    }
    const donorCard =
      donor.hand[Math.min(Math.max(0, slotIndex), Math.max(0, donor.hand.length - 1))];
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
    const humanCaughtOldMaid =
      this.oldMaidState.config.mode === 'tell_hunter'
        ? donorCard?.id === OLD_MAID_CARD_ID
        : Boolean(
            donorCard &&
              donorCard.rank === 12 &&
              !madePair &&
              this.oldMaidState.oldMaidLoserId === 'human',
          );
    if (madePair) {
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
    if (
      donorCard &&
      insertSlot !== undefined &&
      this.oldMaidState.players[0].hand.some((c) => c.id === donorCard.id)
    ) {
      this.insertDrawnCardAtHandSlot(donorCard.id, insertSlot);
    }
    if (donor.mascotId && humanCaughtOldMaid) {
      this.triggerPartnerReaction(donor.id, 'celebrate_nod', 2200);
      this.emitTableBanter(
        {
          trigger: 'winning_gloating',
          speakerId: donor.id,
          speakerMascot: donor.mascotId,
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
    } else if (donor.mascotId && donorEscapedSafe) {
      this.triggerPartnerReaction(donor.id, 'celebrate_nod', 2100);
      this.emitTableBanter(
        {
          trigger: 'oldmaid_safe_escape',
          speakerId: donor.id,
          speakerMascot: donor.mascotId,
        },
        true,
        'celebrate_nod',
      );
    } else if (madePair) {
      this.triggerPartnerReaction(donor.id, 'surprised_jolt', 1750);
      if (donor.mascotId) {
        this.emitTableBanter(
          {
            trigger: 'oldmaid_human_paired',
            speakerId: donor.id,
            speakerMascot: donor.mascotId,
            targetName: this.playerName,
            rank: newPairs[0].rank,
          },
          false,
          'surprised_jolt',
        );
      }
    } else {
      this.triggerPartnerReaction(donor.id, 'protective_clutch', 1500);
    }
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

    const omAudio: AudioEventId[] = madePair
      ? ['book_thump', 'trio_chime']
      : humanCaughtOldMaid
        ? ['hook_miss']
        : [];
    return {
      audioEvents: this.drainBanterChimes(omAudio),
      useSurfaceCardSlide: true,
      flight: donorCard ? { card: donorCard, faceUp: true, from: { rivalId }, to: 'human' } : undefined,
      flights: omFlights.length > 0 ? omFlights : undefined,
      directorBeats: this.drainDirectorBeats(),
      recommendedDwellMs: madePair ? 1020 : 560,
    };
  }

  public handlePondClick(pondSlot?: number, insertSlot?: number): StepExecutionResult | null {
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
        const step = this.goFishSession.drawPond(pondSlot);
        this.syncGoFishSelections();
        const postSt = this.goFishSession.getState();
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
        if (drewWish) {
          if (reactRival?.mascotId) {
            this.emitTableBanter(
              {
                trigger: 'gofish_human_wish',
                speakerId: reactRival.id,
                speakerMascot: reactRival.mascotId,
                targetName: this.playerName,
                rank: drawnCard?.rank ?? askedRank,
              },
              true,
              'surprised_jolt',
            );
          }
          this.pushDirectorBeat({
            kind: 'go_fish_wish',
            actorId: 'human',
            actorCompass: 'south',
            cards: drawnCard ? [drawnCard] : undefined,
            intensity: 'dramatic',
          });
        } else if (newMelds.length > 0) {
          if (reactRival?.mascotId) {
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
        this.maybeEmitEndOfHandBanterAndBeat(wasRoundOver);

        return {
          audioEvents: this.drainBanterChimes(pondEvents),
          useSurfaceCardSlide: true,
          flight: drawnCard
            ? { card: drawnCard, faceUp: true, from: 'pond', to: 'human' }
            : undefined,
          flights: pondFlights.length > 0 ? pondFlights : undefined,
          directorBeats: this.drainDirectorBeats(),
          recommendedDwellMs: madeMeld ? 1040 : drewWish ? 760 : 560,
        };
      }
      return this.rejectTap('Ask a rival for a matching rank before drawing from the Pond!', {
        target: 'pond',
      });
    }

    if (this.warState) {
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
          'Choose a new suit (♠, ♥, ♦, or ♣) on the Brass Suit-Compass first!',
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
        if (this.isStrictAntiXRayMode()) {
          this.crazyUndoStack = [];
        } else {
          this.crazyUndoStack.push(structuredClone(this.crazyState));
        }
        this.crazyState = applyCrazyEightsAction(this.crazyState, { type: 'DRAW', actorId: 'human' });
        const drawnCards = this.crazyState.players[0].hand.filter((c) => !prevHandIds.has(c.id));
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
        const prevHandIds = new Set(this.ginState.players[0].hand.map((c) => c.id));
        if (this.isStrictAntiXRayMode()) {
          this.ginUndoStack = [];
        } else {
          this.ginUndoStack.push(structuredClone(this.ginState));
        }
        this.ginState = applyGinRummyAction(this.ginState, { type: 'DRAW_STOCK', actorId: 'human' });
        const drawnCard = this.ginState.players[0].hand.find((c) => !prevHandIds.has(c.id));
        if (drawnCard && insertSlot !== undefined) {
          this.insertDrawnCardAtHandSlot(drawnCard.id, insertSlot);
        }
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
    this.ginUndoStack.push(structuredClone(this.ginState));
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
        this.ginUndoStack.push(structuredClone(this.ginState));
        const top = this.ginState.discardPile[this.ginState.discardPile.length - 1];
        this.ginState = applyGinRummyAction(this.ginState, {
          type: 'DRAW_DISCARD',
          actorId: 'human',
        });
        if (top) {
          const ginRival = this.ginState.players.find((p) => !p.isHuman);
          if (ginRival) {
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
            : 'Tap your Soldier card or the Brass FLIP coin to battle!',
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
          ? 'Choose a new suit (♠, ♥, ♦, or ♣) on the Brass Suit-Compass!'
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
          if (reactOwner?.mascotId) {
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
    const inactive = this.rejectIfInactiveTurn({ target: `wild_suit:${suit}` });
    if (inactive === null) return null;

    if (!this.crazyState || this.crazyState.phase !== 'choosing_wild_suit') {
      return this.rejectTap('You can only declare a wild suit right after playing an 8!', {
        target: `wild_suit:${suit}`,
      });
    }
    if (!(['spades', 'hearts', 'diamonds', 'clubs'] as readonly Suit[]).includes(suit)) {
      return this.rejectTap(
        'Choose a valid suit (♠, ♥, ♦, or ♣) on the Brass Suit-Compass!',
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
      label: `Wild 8 -> ${suit}`,
    });
    this.maybeEmitEndOfHandBanterAndBeat(wasRoundOver);
    return {
      audioEvents: this.drainBanterChimes(['brass_coin']),
      directorBeats: this.drainDirectorBeats(),
    };
  }

  public handlePassEnvelopeClick(): StepExecutionResult | null {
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
    this.heartsUndoStack = [];
    const senderPlayer = senderRivalId
      ? this.heartsState.players.find((p) => p.id === senderRivalId)
      : undefined;
    this.heartsState = applyHeartsAction(this.heartsState, { type: 'CONFIRM_PASS' });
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
      if (sd.outcome === 'undercut') {
        if (ginRival?.mascotId) {
          this.emitTableBanter(
            {
              trigger: 'gin_undercut',
              speakerId: ginRival.id,
              speakerMascot: ginRival.mascotId,
              targetName: this.playerName,
              pointsDelta: sd.pointsAwarded,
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
      } else {
        if (ginRival?.mascotId) {
          this.emitTableBanter(
            {
              trigger: 'gin_human_knock_or_gin',
              speakerId: ginRival.id,
              speakerMascot: ginRival.mascotId,
              targetName: this.playerName,
              pointsDelta: sd.pointsAwarded,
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
      }
    }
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
      this.ginUndoStack = [];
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
    this.ginUndoStack = [];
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
    this.warUndoStack.push(structuredClone(this.warState));
    this.warState = shuffleHumanWarDeck(this.warState);
    return {
      audioEvents: ['card_riffle'],
      recommendedDwellMs: 320,
    };
  }

  public handlePrimaryCoinClick(): StepExecutionResult | null {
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
      return { audioEvents: [this.goFishHookArmed ? 'hook_call' : 'brass_coin'] };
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
        'Choose a new suit (♠, ♥, ♦, or ♣) on the Brass Suit-Compass first!',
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
        this.ginUndoStack = [];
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

    return this.rejectTap('Table medallion is not active right now!', { target: 'coin' });
  }

  private executeGoFishAsk(targetId: string, rank: Rank): StepExecutionResult | null {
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
    const step = this.goFishSession!.ask(targetId, rank, callHook);
    // Avoid leaving a 0%-odds repeat ask armed against the exact rival just stripped of `rank`
    const postAskState = this.goFishSession!.getState();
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
    const targetRival = postAskState.players.find((p) => p.id === targetId);
    if (hitEv) {
      const stealCnt = this.banterEngine.recordSteal('human', targetId);
      this.triggerPartnerReaction(targetId, 'caught_groan', 2150);
      if (targetRival?.mascotId) {
        this.emitTableBanter(
          {
            trigger: newMelds.length > 0 ? 'gofish_human_meld' : 'gofish_robbed_by_human',
            speakerId: targetRival.id,
            speakerMascot: targetRival.mascotId,
            targetName: this.playerName,
            rank: newMelds[newMelds.length - 1]?.rank ?? rank,
            grudgeCount: stealCnt,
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
      }
    } else {
      // Unmistakable side-to-side "Nope — Go Fish!" head shake (or surprised jolt if human immediately fishes their wish!)
      this.triggerPartnerReaction(
        targetId,
        wishEv ? 'surprised_jolt' : 'head_shake_deny',
        1950,
      );
      if (targetRival?.mascotId) {
        if (wishEv) {
          this.emitTableBanter(
            {
              trigger: 'gofish_human_wish',
              speakerId: targetRival.id,
              speakerMascot: targetRival.mascotId,
              targetName: this.playerName,
              rank,
            },
            true,
            'surprised_jolt',
          );
          this.pushDirectorBeat({
            kind: 'go_fish_wish',
            actorId: 'human',
            actorCompass: 'south',
            intensity: 'dramatic',
          });
        } else if (newMelds.length > 0) {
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
          this.pushDirectorBeat({
            kind: 'big_score_or_book',
            actorId: 'human',
            actorCompass: 'south',
            cards: newMelds[newMelds.length - 1].cards.map((c) => ({ ...c })),
            intensity: 'dramatic',
          });
        } else {
          this.emitTableBanter(
            {
              trigger: 'gofish_human_miss_go_fish',
              speakerId: targetRival.id,
              speakerMascot: targetRival.mascotId,
              targetName: this.playerName,
              rank,
            },
            false,
            'head_shake_deny',
          );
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
    this.clearRejection();
    this.activeDeliberation = null;
    if (this.goFishSession) {
      const wasRoundOver = this.isRoundOrMatchOver();
      const preSt = this.goFishSession.getState();
      const actorPlayer = this.goFishSession.getActivePlayer();
      const actorId = actorPlayer.id;
      const actorMascot = actorPlayer.mascotId;
      const prevMeldsLen = preSt.melds.length;
      const step = this.goFishSession.stepCpuTurn({
        pauseBeforeCpuPondDraw: options?.splitLiveBeats,
      });
      if (this.isStrictAntiXRayMode()) {
        this.goFishStrictUndoLocked = true;
      }
      this.syncGoFishSelections();
      const postSt = this.goFishSession.getState();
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

      const actorSeatIdx = Math.max(0, postSt.players.findIndex((p) => p.id === actorId));
      const actorCompass = resolveSeatCompass(actorSeatIdx, postSt.players.length as 2 | 3);

      if (postSt.phase === 'awaiting_human_reply' && postSt.pendingHumanReply) {
        if (postSt.pendingHumanReply.callHook) {
          events.push('hook_call');
        }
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
            this.triggerPartnerReaction(actorId, 'speaking', 1800);
          }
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
            },
            true,
            'celebrate_nod',
          );
        } else if (capEv) {
          this.triggerPartnerReaction(actorId, 'celebrate_nod', 2150);
          const capLabel = capEv.rank
            ? `Capped the 4th card (${getRankShortLabel(capEv.rank)}) right onto that Trio!`
            : 'Capped the 4th card right onto that Trio!';
          this.emitCustomMascotBanter(
            actorId,
            actorMascot,
            capLabel,
            getMascotDef(actorMascot).badge,
            'positive',
            true,
            'celebrate_nod',
          );
        } else if (hookWinEv || hookLossEv) {
          this.triggerPartnerReaction(actorId, hookWinEv ? 'celebrate_nod' : 'caught_groan', 2150);
          this.emitTableBanter(
            {
              trigger: hookWinEv ? 'gofish_hook_called' : 'losing_grumble',
              speakerId: actorId,
              speakerMascot: actorMascot,
              rank: (hookWinEv ?? hookLossEv)?.rank,
            },
            true,
            hookWinEv ? 'celebrate_nod' : 'caught_groan',
          );
        } else if (hitEv) {
          this.triggerPartnerReaction(actorId, 'celebrate_nod', 2000);
          if (targetPlayer && !targetPlayer.isHuman) {
            this.triggerPartnerReaction(targetPlayer.id, 'caught_groan', 2000);
          }
          const cnt = this.banterEngine.recordSteal(actorId, hitEv.targetId ?? 'human');
          const wasPayback = this.banterEngine.getStealCount(hitEv.targetId ?? 'human', actorId) > 0;
          const grudgeFactor = getPersonalityProfile(actorMascot)?.grudgeFactor ?? 0;
          const useGrudge = wasPayback && grudgeFactor >= 0.55;
          const hitTrigger: BanterTrigger = useGrudge
            ? 'grudge_payback'
            : targetPlayer && !targetPlayer.isHuman
              ? 'winning_gloating'
              : 'gofish_ask_hit_human';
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
        } else if (missEv) {
          if (targetPlayer && !targetPlayer.isHuman) {
            this.triggerPartnerReaction(targetPlayer.id, 'head_shake_deny', 1850);
          }
          this.triggerPartnerReaction(actorId, 'caught_groan', 1650);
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

      if (newMelds.length > 0 || capEv) {
        this.pushDirectorBeat({
          kind: 'big_score_or_book',
          actorId,
          actorCompass,
          mascotId: actorMascot,
          cards: newMelds[0]?.cards ? newMelds[0].cards.map((c) => ({ ...c })) : capEv?.cardsMoved,
          intensity: 'dramatic',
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
        preStepWakeMs: isPausedBeforePond ? 260 : fishEv ? 180 : 280,
        recommendedDwellMs:
          newMelds.length > 0
            ? 1220
            : isPausedBeforePond
              ? 960
              : hitEv
                ? 1120
                : 940,
      };
    }

    if (this.crazyState) {
      const wasRoundOver = this.isRoundOrMatchOver();
      const actorIdx = this.crazyState.activePlayerIndex;
      const actor = this.crazyState.players[actorIdx];
      const actorCompass = resolveSeatCompass(actorIdx, this.crazyState.players.length as 2 | 3 | 4);
      const prevHandIds = new Set(actor.hand.map((c) => c.id));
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
        this.crazyUndoStack = [];
      }
      const afterActor = this.crazyState.players[actorIdx];
      const nextSeat = this.crazyState.players[this.crazyState.activePlayerIndex];
      if (actor.mascotId && playedCard) {
        if (playedCard.rank === 8) {
          this.triggerPartnerReaction(actor.id, 'celebrate_nod', 2000);
          if (nextSeat && !nextSeat.isHuman) {
            this.triggerPartnerReaction(nextSeat.id, 'surprised_jolt', 1800);
          }
          this.emitTableBanter(
            {
              trigger: 'c8_wild_suit_shift',
              speakerId: actor.id,
              speakerMascot: actor.mascotId,
              targetPlayerId: nextSeat && !nextSeat.isHuman ? nextSeat.id : undefined,
              targetMascot: nextSeat?.mascotId,
              targetName: nextSeat?.name,
              suit: this.crazyState.activeSuit,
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
        } else if (this.crazyState.pendingDrawCount > 0 && playedCard.rank === 2) {
          this.triggerPartnerReaction(actor.id, 'celebrate_nod', 2000);
          if (nextSeat && !nextSeat.isHuman) {
            this.triggerPartnerReaction(nextSeat.id, 'caught_groan', 1900);
          }
          this.emitTableBanter(
            {
              trigger: 'c8_draw_two_attack',
              speakerId: actor.id,
              speakerMascot: actor.mascotId,
              targetPlayerId: nextSeat && !nextSeat.isHuman ? nextSeat.id : undefined,
              targetMascot: nextSeat?.mascotId,
              targetName: nextSeat?.name,
              pointsDelta: this.crazyState.pendingDrawCount,
            },
            true,
            'celebrate_nod',
          );
          this.pushDirectorBeat({
            kind: 'crazy_draw_chain',
            actorId: actor.id,
            actorCompass,
            mascotId: actor.mascotId,
            targetId: nextSeat?.id,
            cards: [playedCard],
            pointsDelta: this.crazyState.pendingDrawCount,
            intensity: 'dramatic',
          });
        } else if (afterActor.hand.length === 1) {
          this.triggerPartnerReaction(actor.id, 'confident_lean', 2100);
          this.emitTableBanter(
            {
              trigger: 'c8_one_card_warning',
              speakerId: actor.id,
              speakerMascot: actor.mascotId,
              targetPlayerId: nextSeat && !nextSeat.isHuman ? nextSeat.id : undefined,
              targetMascot: nextSeat?.mascotId,
              targetName: nextSeat?.name,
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
      this.maybeEmitEndOfHandBanterAndBeat(wasRoundOver);
      const drawnCards =
        act.type === 'DRAW' ? afterActor.hand.filter((c) => !prevHandIds.has(c.id)) : [];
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
        preStepWakeMs: 240,
        recommendedDwellMs:
          playedCard?.rank === 8
            ? 1280
            : drawnCards.length > 1
              ? 1040
              : 860,
      };
    }

    if (this.oldMaidState) {
      this.oldMaidProwl = null;
      const wasRoundOver = this.isRoundOrMatchOver();
      const stBefore = this.oldMaidState;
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
        this.oldMaidUndoStack = [];
      }
      const newPairs = this.oldMaidState.pairStacks.slice(prevPairs);
      const madePair = newPairs.length > 0;
      const actorAfter = this.oldMaidState.players[actorSeatIdx];
      const donorAfter = donorIdx >= 0 ? this.oldMaidState.players[donorIdx] : undefined;
      const actorEscapedSafe = !actorWasSafe && Boolean(actorAfter?.isSafe);
      const donorEscapedSafe = !donorWasSafe && Boolean(donorAfter?.isSafe);
      const caughtOldMaid =
        this.oldMaidState.config.mode === 'tell_hunter'
          ? sampleCard?.id === OLD_MAID_CARD_ID
          : Boolean(
              sampleCard &&
                sampleCard.rank === 12 &&
                !madePair &&
                (this.oldMaidState.oldMaidLoserId === actor.id ||
                  (this.oldMaidState.pairStacks.some((ps) => ps.rank === 12) &&
                    actorAfter.hand.length === 1)),
            );
      // Keep CPU->CPU Q♠ transfers strictly hidden mid-hand until showdown or Human involvement!
      const isPublicOldMaidReveal =
        this.isRoundOrMatchOver() || Boolean(actor.isHuman) || Boolean(donor?.isHuman);
      const visibleCaughtOldMaid = caughtOldMaid && isPublicOldMaidReveal;

      if (madePair) {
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
      if (visibleCaughtOldMaid) {
        this.triggerPartnerReaction(actor.id, 'caught_groan', 2100);
        if (donor && !donor.isHuman) {
          this.triggerPartnerReaction(donor.id, 'celebrate_nod', 2000);
        }
        this.pushDirectorBeat({
          kind: 'caught_old_maid',
          actorId: actor.id,
          actorCompass,
          mascotId: actor.mascotId,
          cards: this.isRoundOrMatchOver() && sampleCard ? [{ ...sampleCard }] : undefined,
          intensity: 'dramatic',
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

      if (
        !visibleCaughtOldMaid &&
        !actorEscapedSafe &&
        donor &&
        !donor.isHuman &&
        donor.mascotId &&
        donorEscapedSafe
      ) {
        this.emitTableBanter(
          {
            trigger: 'oldmaid_safe_escape',
            speakerId: donor.id,
            speakerMascot: donor.mascotId,
          },
          true,
          'celebrate_nod',
        );
      } else if (actor.mascotId) {
        const trigger: BanterTrigger = visibleCaughtOldMaid
          ? this.oldMaidState.oldMaidLoserId === actor.id
            ? 'hand_loss_groan'
            : 'losing_grumble'
          : actorEscapedSafe
            ? 'oldmaid_safe_escape'
            : madePair
              ? 'oldmaid_pair_relief'
              : 'oldmaid_pluck_suspense';
        this.emitTableBanter(
          {
            trigger,
            speakerId: actor.id,
            speakerMascot: actor.mascotId,
            targetPlayerId: donor && !donor.isHuman ? donor.id : undefined,
            targetMascot: donor?.mascotId,
            targetName: donor?.name,
            rank: newPairs[0]?.rank,
            handCount: donor?.hand.length,
          },
          visibleCaughtOldMaid || actorEscapedSafe || madePair,
          visibleCaughtOldMaid
            ? 'caught_groan'
            : actorEscapedSafe || madePair
              ? 'celebrate_nod'
              : 'speaking',
        );
      }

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

      const omCpuAudio: AudioEventId[] = madePair
        ? ['book_thump', 'trio_chime']
        : visibleCaughtOldMaid
          ? ['hook_miss']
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
        preStepWakeMs: donor?.isHuman ? 480 : 320,
        recommendedDwellMs: madePair ? 1240 : 880,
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
        this.ginUndoStack = [];
      }

      if (act.type === 'PASS_UPCARD') {
        this.triggerPartnerReaction(actor.id, 'head_shake_deny', 1500);
        return {
          audioEvents: this.drainBanterChimes(['ui_click']),
          useSurfaceCardSlide: true,
          directorBeats: this.drainDirectorBeats(),
          preStepWakeMs: 220,
          recommendedDwellMs: 680,
        };
      }

      if (act.type === 'DRAW_DISCARD' && topDiscardBefore) {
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
      if (actor.mascotId) {
        if (act.type === 'KNOCK_OR_GIN') {
          const undercut = this.ginState.showdown?.outcome === 'undercut';
          this.emitTableBanter(
            {
              trigger: undercut ? 'gin_undercut_shock' : 'gin_knock_or_gin',
              speakerId: actor.id,
              speakerMascot: actor.mascotId,
              pointsDelta: this.ginState.showdown?.pointsAwarded,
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
        } else if (act.type === 'DRAW_DISCARD' && topDiscardBefore) {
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
        preStepWakeMs: act.type === 'DRAW_STOCK' || act.type === 'DRAW_DISCARD' ? 240 : 320,
        recommendedDwellMs:
          act.type === 'DRAW_STOCK' || act.type === 'DRAW_DISCARD'
            ? 880
            : act.type === 'KNOCK_OR_GIN'
              ? 1180
              : 800,
      };
    }

    if (this.heartsState) {
      const wasRoundOver = this.isRoundOrMatchOver();
      const heartsBrokenBefore = this.heartsState.heartsBroken;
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
      const wasCompletingTrick = this.heartsState.currentTrick.length === 3;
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
      this.heartsUndoStack = [];
      const justBrokeHearts = !heartsBrokenBefore && this.heartsState.heartsBroken;
      const hold =
        wasCompletingTrick && this.heartsState.currentTrick.length === 0
          ? this.buildCompletedTrickHoldFromLast(completingTrickNum)
          : undefined;
      if (hold) {
        this.activeCompletedTrickHold = hold;
        const winnerPlayer = this.heartsState.players[hold.winnerSeatIndex];
        if (winnerPlayer && !winnerPlayer.isHuman) {
          this.triggerPartnerReaction(
            winnerPlayer.id,
            hold.hasQueenOfSpades || hold.rawPenaltyPoints > 0 ? 'caught_groan' : 'celebrate_nod',
            2100,
          );
        }
        if (hold.hasQueenOfSpades) {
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
          });
          if (dumperPlayer?.isHuman) {
            if (winnerPlayer && !winnerPlayer.isHuman && winnerPlayer.mascotId) {
              this.banterEngine.recordQueenDump('human', winnerPlayer.id);
              this.emitTableBanter(
                {
                  trigger: 'hearts_human_dumped_queen',
                  speakerId: winnerPlayer.id,
                  speakerMascot: winnerPlayer.mascotId,
                  targetName: this.playerName,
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
              this.emitTableBanter(
                {
                  trigger: victimIsHuman ? 'hearts_queen_dumped_on_human' : 'hearts_queen_dumped',
                  speakerId: dumperPlayer.id,
                  speakerMascot: dumperPlayer.mascotId,
                  targetPlayerId: winnerPlayer && !winnerPlayer.isHuman ? winnerPlayer.id : undefined,
                  targetMascot: winnerPlayer?.mascotId,
                  targetName: winnerPlayer?.name,
                },
                true,
                'confident_lean',
              );
            } else {
              this.emitTableBanter(
                {
                  trigger: 'hearts_ate_queen',
                  speakerId: dumperPlayer.id,
                  speakerMascot: dumperPlayer.mascotId,
                },
                true,
                'caught_groan',
              );
            }
          }
        } else if (hold.hasJackOfDiamonds && this.heartsState.config.mode === 'jack_diamonds') {
          if (winnerPlayer && !winnerPlayer.isHuman && winnerPlayer.mascotId) {
            this.emitTableBanter(
              {
                trigger: 'hearts_jack_diamonds',
                speakerId: winnerPlayer.id,
                speakerMascot: winnerPlayer.mascotId,
                targetName: winnerPlayer.name,
              },
              true,
              'celebrate_nod',
            );
          } else if (actor.mascotId) {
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
        } else if (justBrokeHearts && actor.mascotId) {
          this.emitTableBanter(
            {
              trigger: 'hearts_broken',
              speakerId: actor.id,
              speakerMascot: actor.mascotId,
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
        } else if (
          winnerPlayer &&
          !winnerPlayer.isHuman &&
          winnerPlayer.mascotId &&
          winnerPlayer.capturedCards.reduce((s, c) => s + getRawHeartPenaltyPoints(c), 0) >= 13 &&
          this.heartsState.players.every(
            (q) =>
              q.id === winnerPlayer.id ||
              q.capturedCards.reduce((s, c) => s + getRawHeartPenaltyPoints(c), 0) === 0,
          )
        ) {
          this.emitTableBanter(
            {
              trigger: 'hearts_moon_threat',
              speakerId: winnerPlayer.id,
              speakerMascot: winnerPlayer.mascotId,
            },
            true,
            'confident_lean',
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
      } else if (card.id === QUEEN_OF_SPADES_ID && actor.mascotId) {
        this.triggerPartnerReaction(actor.id, 'confident_lean', 1800);
        this.pushDirectorBeat({
          kind: 'hearts_queen_drop',
          actorId: actor.id,
          actorCompass,
          mascotId: actor.mascotId,
          cards: [card],
          pointsDelta: 13,
          intensity: 'dramatic',
        });
      } else if (justBrokeHearts && actor.mascotId) {
        this.emitTableBanter(
          {
            trigger: 'hearts_broken',
            speakerId: actor.id,
            speakerMascot: actor.mascotId,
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
      if (this.heartsState.moonShooterId) {
        const shooterIdx = Math.max(
          0,
          this.heartsState.players.findIndex((p) => p.id === this.heartsState!.moonShooterId),
        );
        const shooter = this.heartsState.players[shooterIdx];
        this.pushDirectorBeat({
          kind: 'shoot_the_moon',
          actorId: shooter?.id,
          actorCompass: resolveSeatCompass(shooterIdx, 4),
          mascotId: shooter?.mascotId,
          pointsDelta: 26,
          intensity: 'dramatic',
        });
      }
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
        preStepWakeMs: 200,
        recommendedDwellMs: hold?.recommendedDwellMs ?? (card.id === QUEEN_OF_SPADES_ID ? 1150 : 800),
      };
    }

    return { audioEvents: [] };
  }

  /**
   * Fail-safe CPU turn recovery: guarantees forward state progression without throwing if a CPU turn
   * ever stalls, throws, or gets interrupted by a timer drop.
   */
  public recoverStuckCpuTurnFallback(): StepExecutionResult {
    this.clearRejection();
    this.activeDeliberation = null;
    this.oldMaidProwl = null;
    this.pendingOldMaidCpuPick = null;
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

    if (this.goFishSession) {
      this.goFishSession.recoverStuckCpuTurn();
      if (this.isStrictAntiXRayMode()) {
        this.goFishStrictUndoLocked = true;
      }
      this.syncGoFishSelections();
      return { audioEvents: [], useSurfaceCardSlide: true, recommendedDwellMs: 540 };
    }

    if (this.crazyState && this.crazyState.phase === 'playing') {
      const actor = this.crazyState.players[this.crazyState.activePlayerIndex];
      if (actor && !actor.isHuman) {
        const playable = actor.hand.filter((c) => isCrazyEightsCardPlayable(this.crazyState!, c));
        if (playable.length > 0) {
          const card = playable[0];
          this.crazyState = applyCrazyEightsAction(this.crazyState, {
            type: 'PLAY_CARD',
            actorId: actor.id,
            cardId: card.id,
            chosenSuit: card.rank === 8 ? card.suit : undefined,
          });
        } else if (this.crazyState.hasDrawnThisTurn) {
          this.crazyState = applyCrazyEightsAction(this.crazyState, {
            type: 'PASS_AFTER_DRAW',
            actorId: actor.id,
          });
        } else {
          this.crazyState = applyCrazyEightsAction(this.crazyState, {
            type: 'DRAW',
            actorId: actor.id,
          });
        }
        if (this.isStrictAntiXRayMode() || this.isRoundOrMatchOver()) {
          this.crazyUndoStack = [];
        }
        return { audioEvents: [], useSurfaceCardSlide: true, recommendedDwellMs: 540 };
      }
    }

    if (this.oldMaidState && this.oldMaidState.phase === 'playing') {
      const actor = this.oldMaidState.players[this.oldMaidState.activePlayerIndex];
      if (actor && !actor.isHuman) {
        this.oldMaidState = applyOldMaidAction(this.oldMaidState, {
          type: 'PICK_SLOT',
          actorId: actor.id,
          slotIndex: 0,
        });
        if (this.isStrictAntiXRayMode() || this.isRoundOrMatchOver()) {
          this.oldMaidUndoStack = [];
        }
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
        } else {
          const legalDiscard =
            actor.hand.find((c) => c.id !== this.ginState!.justPickedDiscardId) ?? actor.hand[0];
          if (legalDiscard) {
            this.ginState = applyGinRummyAction(this.ginState, {
              type: 'DISCARD',
              actorId: actor.id,
              cardId: legalDiscard.id,
            });
          }
        }
        if (this.isStrictAntiXRayMode() || this.isRoundOrMatchOver()) {
          this.ginUndoStack = [];
        }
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
          this.heartsState = applyHeartsAction(this.heartsState, {
            type: 'PLAY_CARD',
            actorId: actor.id,
            cardId: card.id,
          });
          this.heartsUndoStack = [];
        }
        return { audioEvents: [], useSurfaceCardSlap: true, recommendedDwellMs: 540 };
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
            lastActionShort = `Tied ${formatCardBadge(played)} -> WAR!`;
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
                ? `Wild 8 -> ${getSuitSymbol(lastEv.chosenSuit)}`
                : `Played ${formatCardBadge(lastEv.card)}`;
          } else if (lastEv.kind === 'wild_suit' && lastEv.chosenSuit) {
            lastActionShort = `Called ${formatSuitTitleWithSymbol(lastEv.chosenSuit)}`;
          } else if (lastEv.kind === 'draw_card') {
            lastActionShort = `Drew ${pluralUnit(lastEv.count ?? 1, 'card')}`;
          } else if (lastEv.kind === 'hand_win') {
            lastActionShort = 'Cleared hand!';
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

    const st = this.heartsState!;
    return st.players.map((p, ix) => {
      const compass = resolveSeatCompass(ix, 4);
      const lastEv = [...st.history]
        .reverse()
        .find((e) => e.actorId === p.id && e.kind !== 'deal');
      let lastActionShort: string | undefined;
      if (lastEv) {
        if (lastEv.kind === 'play_card' && lastEv.card) {
          lastActionShort = `Played ${formatCardBadge(lastEv.card)}`;
        } else if (lastEv.kind === 'trick_win') {
          lastActionShort = `Won Trick${lastEv.points ? ` (+${lastEv.points})` : ''}`;
        } else if (lastEv.kind === 'trick_claim') {
          lastActionShort = 'Claimed TRAM!';
        } else if (lastEv.kind === 'shoot_moon') {
          lastActionShort = 'Shot the Moon!';
        } else if (lastEv.kind === 'pass_cards') {
          lastActionShort = `Passed 3 ${st.passDirection}`;
        }
      }
      const rawHandPts = p.capturedCards.reduce((s, c) => s + getRawHeartPenaltyPoints(c), 0);
      const hasJackBonus =
        st.config.mode === 'jack_diamonds' &&
        p.capturedCards.some((c) => c.id === JACK_OF_DIAMONDS_ID);
      const netHandPts = rawHandPts - (hasJackBonus ? 10 : 0);
      const secondaryStatLabel =
        netHandPts > 0
          ? `${pluralUnit(p.tricksWonThisHand, 'trick')} (+${netHandPts}♥)`
          : netHandPts < 0
            ? `${pluralUnit(p.tricksWonThisHand, 'trick')} (${netHandPts}♦)`
            : pluralUnit(p.tricksWonThisHand, 'trick');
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
        return {
          id: `war-${ev.seq}`,
          actorId: winner?.id,
          actorCompass: winnerIdx >= 0 ? resolveSeatCompass(winnerIdx, 2) : undefined,
          actorName: ev.kind === 'war_tie' ? 'WAR!' : winner?.name ?? 'Duel',
          summary: ev.message,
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
      availableHandSortModes: HAND_SORT_CYCLE,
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
    else state = this.projectHeartsVisualState(worldId, deckId);

    return this.attachSelectionAndOrderVisualTelemetry(state);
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
      const isSpeaker =
        Boolean(lastGfEv && lastGfEv.actorId === p.id && lastGfEv.kind !== 'deal') &&
        st.bannerActor === p.name &&
        !/^(Your |You |Tap |Spin |Pass )/i.test(st.bannerHeadline);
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
                : st.bannerHeadline,
      },
      coin: {
        visible: isClub,
        topLabel: 'HOOK',
        subLabel: this.goFishHookArmed ? 'ARMED ×2' : '×2',
        armed: this.goFishHookArmed,
        enabled: isHumanTurn && st.phase === 'awaiting_ask',
      },
      canUndo: this.canUndo(),
      canHint:
        isHumanTurn &&
        (st.phase === 'awaiting_ask' ||
          st.phase === 'awaiting_pond_tap' ||
          st.phase === 'awaiting_human_reply'),
      hintCaption: this.activeHintCaption,
      diegeticPrompt:
        st.phase === 'awaiting_pond_tap'
          ? 'Go Fish! Tap center Pond to draw'
          : isHumanTurn && st.phase === 'awaiting_ask' && this.goFishSelectedRank
            ? `Tap ${getRankShortLabel(this.goFishSelectedRank)} again or tap ${targetName} to ask for ${getRankPluralLabel(this.goFishSelectedRank)}`
            : undefined,
      statusRibbon: {
        actor: st.bannerActor,
        headline: st.bannerHeadline,
        detail: st.bannerDetail,
        tone: st.bannerTone,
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
    } else if (this.activeWarTieStage?.stage === 'war_resolved' && st.lastDuel) {
      // Multi-beat War Showdown Resolution: preserve staked pot + crowning War Champions on mat until cleared/next flip!
      const stakedBeats = this.activeWarTieStage.beats.slice(0, -2).slice(-8);
      stakedBeats.forEach((beat, ix) => {
        const isHumanOwner = beat.ownerCompass === 'south';
        centerCards.push({
          id: beat.id,
          card: beat.card,
          faceUp: beat.faceUp,
          offsetX: -0.18 + Math.floor(ix / 2) * 0.058,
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
          offsetX: 0.14,
          offsetZ: -0.275,
          offsetY: 0.014,
          rotY: 0.05,
          highlight: st.lastDuel.winnerId === 'cpu-1' ? 'winner' : 'none',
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
          offsetX: 0.02,
          offsetZ: -0.275,
          rotY: 0.06,
          highlight: st.lastDuel.winnerId === 'cpu-1' ? 'winner' : 'none',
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

    return {
      ...telemetry,
      gameId: 'classic_war',
      worldId,
      deckId,
      isHumanTurn: st.phase !== 'match_over',
      isHandFocusReady: st.config.mode === 'tactical' && st.phase !== 'match_over',
      phase: st.phase === 'match_over' ? 'match_over' : 'playing',
      pond: {
        visible: (isFaceDownWar ? human.drawDeck.length + human.reserve.length : human.drawDeck.length) > 0,
        count: isFaceDownWar ? human.drawDeck.length + human.reserve.length : human.drawDeck.length,
        style: 'neat_stock',
        isClickable: st.config.mode !== 'tactical' && st.phase !== 'match_over',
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
                  headline: 'WAR! Three down, one up!',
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
        gameTitle: 'Classic War',
        subtitle: `Round ${st.roundNumber} / ${st.maxRounds}`,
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
          st.config.mode === 'tactical'
            ? 'Tap any Soldier in your 3-Card Reserve!'
            : 'Tap Flip Card or your face-down top card!',
      },
      coin: {
        visible: true,
        topLabel: st.phase === 'in_war_tie' ? 'WAR!' : 'FLIP',
        subLabel: st.pot.length > 0 ? `${st.pot.length + 2} POT` : `R${st.roundNumber}`,
        armed: st.phase === 'in_war_tie',
        enabled: st.phase !== 'match_over',
      },
      canUndo: this.canUndo(),
      canHint: st.phase !== 'match_over',
      hintCaption: this.activeHintCaption,
      diegeticPrompt:
        st.phase === 'in_war_tie'
          ? isFaceDownWar
            ? 'WAR! Tap Flip War! or your face-down card'
            : 'WAR! Tap a Reserve Soldier or Flip War!'
          : st.phase !== 'match_over'
            ? st.config.mode === 'tactical'
              ? 'Choose 1 of your 3 Reserve Cards to duel'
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
      centerCards,
      tableStacks: [],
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
                    ? `Wild 8! Suit is ${getSuitSymbol(lastC8.chosenSuit)} ${lastC8.chosenSuit}!`
                    : `Played ${lastC8.card ? `${getRankShortLabel(lastC8.card.rank)}${getSuitSymbol(lastC8.card.suit)}` : 'a card'}!`
                  : lastC8.kind === 'wild_suit'
                    ? `Suit shifts to ${getSuitSymbol(st.activeSuit)} ${st.activeSuit}!`
                    : lastC8.kind === 'draw_card'
                      ? `Drawing ${lastC8.count && lastC8.count > 1 ? `${lastC8.count} cards` : 'from stock'}...`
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
        subtitle: `Suit ${getSuitSymbol(st.activeSuit)} • Goal ${target}`,
        rows: st.players.map((p, ix) => ({
          name: p.name,
          scoreText: `${p.score}`,
          detailText: `${p.hand.length} card${p.hand.length === 1 ? '' : 's'} left`,
          isLeader: p.score === maxScore && maxScore > 0,
          isActive: st.activePlayerIndex === ix,
        })),
        footerPrompt:
          st.phase === 'choosing_wild_suit'
            ? 'Tap Brass Suit-Compass to pick suit!'
            : st.pendingDrawCount > 0
              ? `Draw +${st.pendingDrawCount} armed! Play a 2 or Draw`
              : `Match ${getSuitSymbol(st.activeSuit)} ${st.activeSuit} or top rank`,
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
          ? 'Tap a Suit Petal on the Brass Suit-Compass'
          : isHumanTurn && st.phase === 'playing'
            ? st.pendingDrawCount > 0
              ? `Draw +${st.pendingDrawCount} armed! Play a 2 or Tap Stock`
              : humanHand.some((h) => h.isPlayable)
                ? `Play ${getSuitSymbol(st.activeSuit)} ${st.activeSuit}, match rank, or Wild 8`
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

    const humanHand: VisualHandCard[] = finalizeContiguousHandGroups(
      orderedCards.map((c) => {
        const isOldMaidQueen = isCardUnpairableOldMaid(c, st.config.mode);
        const rkFreq = isOldMaidQueen ? 1 : omRankFreq.get(c.rank) ?? 1;
        return {
          card: c,
          clickKey: c.id,
          groupId: isOldMaidQueen ? c.id : `om-rk-${c.rank}`,
          groupKind: !isOldMaidQueen && rkFreq >= 2 ? 'pair' : 'single',
          indexInGroup: 0,
          groupSize: 1,
          isSelected: st.humanJuttedCardId === c.id,
          isPlayable: Boolean(st.config.manualHumanPairs && !isOldMaidQueen),
          isHinted: this.hintedCardIds.has(c.id),
          hasPairMate: !isOldMaidQueen && rkFreq >= 2,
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
      centerCards: [],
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
                      ? 'Shuffling my fan...'
                      : 'Keeping my poker face...',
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
              ? `Tap any card in ${formatPossessive(st.players[donorIdx]?.name ?? 'Rival')} paws!`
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
      diegeticPrompt:
        holdableOmPairs > 0 && !canHumanDrawNow
          ? `Pair twins (or Lay ${holdableOmPairs === 1 ? 'Pair' : `${holdableOmPairs} Pairs`}) first`
          : holdableOmPairs > 0 && canHumanDrawNow
            ? `Pair twins or pluck ${formatPossessive(st.players[donorIdx]?.name ?? 'Rival')} fan`
            : canHumanDrawNow
              ? `Pluck 1 card from ${formatPossessive(st.players[donorIdx]?.name ?? 'Rival')} fan`
              : undefined,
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

    const sol =
      customOrdered !== null ? solveSpatialFirstGinMelds(customOrdered) : solveOptimalGinMelds(human.hand);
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
          hasPairMate: Boolean(segHit),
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
    if (st.showdown) {
      const knockerIsHuman = st.showdown.knockerId === 'human';
      st.showdown.knockerMelds.forEach((m, ix) => {
        tableStacks.push({
          id: `gin-sd-k-${ix}`,
          ownerId: st.showdown!.knockerId ?? 'human',
          ownerCompass: knockerIsHuman ? 'south' : 'north',
          stackKind: 'gin_meld',
          side: knockerIsHuman ? 'left' : 'right',
          cards: m.cards,
          faceUp: true,
          sealLabel: undefined,
          sealColor: '#2C7A52',
        });
      });
      st.showdown.defenderMelds.forEach((m, ix) => {
        tableStacks.push({
          id: `gin-sd-d-${ix}`,
          ownerId: knockerIsHuman ? 'cpu-1' : 'human',
          ownerCompass: knockerIsHuman ? 'north' : 'south',
          stackKind: 'gin_meld',
          side: knockerIsHuman ? 'right' : 'left',
          cards: m.cards,
          faceUp: true,
          sealLabel: undefined,
          sealColor: '#8B4578',
        });
      });
    }

    const canKnockNow = Boolean(eval11?.canKnock);
    const isGinNow = Boolean(eval11?.canGin);
    const target = getGinTargetScore(st.config.targetMode);

    const displayDeadwoodPts = eval11 ? eval11.bestAfterDiscard.deadwoodPoints : sol.deadwoodPoints;
    const displayMeldsCount = eval11 ? eval11.bestAfterDiscard.melds.length : sol.melds.length;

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
                      ? 'Drawing from the stock...'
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
      humanHand,
      scorepad: {
        gameTitle: 'Gin Rummy',
        subtitle: `Knock ≤ ${st.knockLimit}${st.scoreMultiplier === 2 ? ' • 2×♠' : ''} • Deadwood ${displayDeadwoodPts}`,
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
              ? `Tap Brass ${isGinNow ? 'GIN!' : 'KNOCK'} Token or tap card to discard!`
              : `Deadwood ${displayDeadwoodPts} pts — tap any card in hand to discard`,
      },
      coin: {
        visible: true,
        topLabel: isGinNow ? 'GIN!' : st.knockLimit === 0 ? 'GIN ONLY' : 'KNOCK',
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
              ? `Tap Brass ${isGinNow ? 'GIN!' : 'KNOCK'} Coin or tap a card to discard`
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
        if (this.handSortMode === 'melds') {
          const aCnt = rankCounts.get(a.rank) ?? 1;
          const bCnt = rankCounts.get(b.rank) ?? 1;
          if (bCnt !== aCnt) return bCnt - aCnt;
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
          const isRankCluster = this.handSortMode === 'rank' || this.handSortMode === 'melds';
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
    let liveHeartsTrickLeader:
      | { seatIndex: number; playerName: string; card: Card; leadSuit: Suit }
      | undefined;
    if (!isPassing && st.currentTrick.length > 0) {
      const leadSuit = st.currentTrick[0].card.suit;
      let winPlay = st.currentTrick[0];
      for (const tp of st.currentTrick) {
        if (tp.card.suit === leadSuit && tp.card.rank > winPlay.card.rank) {
          winPlay = tp;
        }
      }
      liveHeartsTrickLeader = {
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
          const isCurrentWinner = liveHeartsTrickLeader?.seatIndex === tp.seatIndex;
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

    return {
      ...telemetry,
      gameId: 'hearts',
      worldId,
      deckId,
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
                    : `My trick${lastHrt.points ? ` (${lastHrt.points > 0 ? '+' : ''}${lastHrt.points} pts)` : ''}.`,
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
        gameTitle: 'Hearts',
        subtitle: `Trick ${st.trickNumber}/13 • Low Wins (<${endLimit})`,
        rows: st.players.map((p, ix) => ({
          name: p.name,
          scoreText: `${p.totalScore}`,
          detailText: `${pluralUnit(p.tricksWonThisHand, 'trick')} won`,
          isLeader: p.totalScore === lowestScore,
          isActive: st.activePlayerIndex === ix,
        })),
        footerPrompt: isPassing
          ? st.selectedPassCardIds.length === 3
            ? 'Tap Leather Envelope or Brass Seal to Pass!'
            : `Tap ${3 - st.selectedPassCardIds.length} more cards to pass ${st.passDirection}`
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
            ? 'Tap Brass CLAIM Coin to sweep all remaining tricks (TRAM)'
            : st.trickNumber === 1 &&
                st.currentTrick.length === 0 &&
                human.hand.some((c) => c.id === TWO_OF_CLUBS_ID)
              ? 'Lead 2♣ to open Trick 1'
              : st.currentTrick.length > 0
                ? `Follow ${getSuitSymbol(st.currentTrick[0].card.suit)} ${st.currentTrick[0].card.suit} if held${
                    liveHeartsTrickLeader
                      ? ` • ${shortPartnerName(liveHeartsTrickLeader.playerName)} leads (${formatCardBadge(liveHeartsTrickLeader.card)})`
                      : ''
                  }`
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
            ? `Perfect (All ${an.totalDecisions} / ${an.totalDecisions} Optimal)`
            : `${an.decisionAccuracyPct}% (${an.optimalCount} / ${an.totalDecisions})`;
      const luckDisplay =
        an.totalDecisions === 0 || an.luckIndex === 0
          ? 'Neutral (0)'
          : `${an.luckIndex > 0 ? '+' : ''}${an.luckIndex}`;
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
        standings: sorted.map((p, ix) => ({
          playerId: p.id,
          name: p.name,
          score: isClub ? p.score : p.meldsCount,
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
          isWinner:
            ix === 0 &&
            (isHandComplete ||
              (isClub
                ? p.score > sorted[sorted.length - 1].score
                : p.meldsCount > sorted[sorted.length - 1].meldsCount)),
        })),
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
                ? `Turn ${an.bestMove.turnNumber}: ${an.bestMove.note} (EV ${an.bestMove.chosenEv.toFixed(1)})`
                : 'No optimal reads yet — tap Coach Hint before asking to compare public EV!',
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
              revealedTellNote: rf.revealedTell
                ? `${tellOwner} tell (${rf.revealedTell.kind.replace(/_/g, ' ')}): ${rf.revealedTell.isBluff ? 'Playful Bluff!' : 'Genuine Tell!'}`
                : undefined,
            };
          }),
        },
      };
    }

    if (this.warState) {
      const st = this.warState;
      const standings = st.players
        .map((p) => ({
          playerId: p.id,
          name: p.name,
          score: getTotalWarCards(p),
          deltaText: pluralUnit(p.warsWon, 'War'),
          detail: `${pluralUnit(p.roundsWon, 'skirmish', 'skirmishes')} won`,
          isWinner: false,
        }))
        .sort((a, b) => b.score - a.score);
      standings[0].isWinner =
        isHandComplete || standings[0].score > standings[standings.length - 1].score;
      return {
        gameId: 'classic_war',
        gameTitle: gDef.title,
        handNumber: 1,
        isHandComplete,
        isMatchOver: st.phase === 'match_over',
        winnerId: standings[0].playerId,
        winnerName: standings[0].name,
        headline: isHandComplete ? st.headline : 'LIVE HAND LEDGER & TURN LOG',
        subheadline: st.detail,
        undosUsed: st.undosUsed,
        recentPlays,
        standings,
        highlights: [
          { label: 'Rounds Fought', value: `${st.history.length}` },
          { label: 'Wars Won', value: `${st.players[0].warsWon}` },
        ],
      };
    }

    if (this.crazyState) {
      const st = this.crazyState;
      const sorted = [...st.players].sort((a, b) => b.score - a.score);
      const nonDealTurns = st.history.filter((e) => e.kind !== 'deal').length;
      return {
        gameId: 'crazy_eights',
        gameTitle: gDef.title,
        handNumber: st.handNumber,
        isHandComplete,
        isMatchOver: st.phase === 'match_over',
        winnerId: sorted[0].id,
        winnerName: sorted[0].name,
        headline: isHandComplete ? st.headline : 'LIVE HAND LEDGER & TURN LOG',
        subheadline: st.detail,
        undosUsed: st.undosUsed,
        recentPlays,
        standings: sorted.map((p, ix) => ({
          playerId: p.id,
          name: p.name,
          score: p.score,
          deltaText: pluralUnit(p.handsWon, 'hand'),
          detail: `${pluralUnit(p.hand.length, 'card')} left`,
          isWinner: ix === 0 && (isHandComplete || p.score > sorted[sorted.length - 1].score),
        })),
        highlights: [
          { label: 'Active Variant', value: st.config.mode === 'countdown_club' ? 'Countdown Club' : 'Classic' },
          { label: 'Turns Played', value: `${nonDealTurns}` },
        ],
      };
    }

    if (this.oldMaidState) {
      const st = this.oldMaidState;
      const isClassic = st.config.mode === 'classic';
      const sorted = [...st.players].sort((a, b) => {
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
      const winnerPlayer =
        (st.winnerId && st.winnerId !== st.oldMaidLoserId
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
          isWinner:
            p.id !== st.oldMaidLoserId &&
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
      return {
        gameId: 'gin_rummy',
        gameTitle: gDef.title,
        handNumber: st.handNumber,
        isHandComplete,
        isMatchOver: st.phase === 'match_over',
        winnerId: sorted[0].id,
        winnerName: sorted[0].name,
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
          isWinner: ix === 0 && (isHandComplete || p.score > sorted[sorted.length - 1].score),
        })),
        highlights: [
          {
            label: isHandComplete ? 'Showdown' : 'Hand Status',
            value: st.showdown?.outcome.replace(/_/g, ' ').toUpperCase() ?? (isHandComplete ? 'COMPLETE' : `IN PROGRESS (STOCK ${st.stock.length})`),
          },
          { label: 'Points Awarded', value: `+${st.showdown?.pointsAwarded ?? 0}` },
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

    const st = this.heartsState!;
    const sorted = [...st.players].sort((a, b) => a.totalScore - b.totalScore); // LOWEST wins Hearts!
    return {
      gameId: 'hearts',
      gameTitle: gDef.title,
      handNumber: st.handNumber,
      isHandComplete,
      isMatchOver: st.phase === 'match_over',
      winnerId: sorted[0].id,
      winnerName: sorted[0].name,
      headline: isHandComplete ? st.headline : 'LIVE HAND LEDGER & TURN LOG',
      subheadline: st.detail,
      undosUsed: st.undosUsed,
      recentPlays,
      standings: sorted.map((p, ix) => ({
        playerId: p.id,
        name: p.name,
        score: p.totalScore,
        deltaText: `${p.handPoints >= 0 ? '+' : ''}${p.handPoints} hand`,
        detail: `${pluralUnit(p.tricksWonThisHand, 'trick')} • ${pluralUnit(p.moonsShot, 'Moon')}`,
        isWinner:
          ix === 0 && (isHandComplete || p.totalScore < sorted[sorted.length - 1].totalScore),
      })),
      highlights: [
        { label: 'Moon Shot', value: st.moonShooterId ? st.players.find((p) => p.id === st.moonShooterId)!.name : 'None' },
        { label: 'Pass Rotation', value: st.passDirection.toUpperCase() },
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
        sheetTitle: `DISCARD GRAVEYARD & TAKEN UPCARDS`,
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
      const heartsOutRanks = allCaptured
        .filter((c) => c.suit === 'hearts')
        .map((c) => c.rank)
        .sort((a, b) => a - b);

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

      return {
        buttonLabel: `Cards Out • T${st.trickNumber}`,
        buttonShortLabel: `Out T${st.trickNumber}`,
        sheetTitle: `SPADES & HEARTS TRACKER (TRICK ${st.trickNumber} / 13)`,
        sheetSubtitle:
          'Know whether Q♠ (13 pts), A♠, and K♠ are still lurking before leading high spades.',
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
      return {
        buttonLabel: `Cards Out • ${st.discardPile.length}`,
        buttonShortLabel: `Out ${st.discardPile.length}`,
        sheetTitle: `PLAYED SUITS & WILD EIGHTS (${st.discardPile.length} PLAYED)`,
        sheetSubtitle: `Active Suit: ${formatSuitTitleWithSymbol(st.activeSuit)} • Wild Eights Played: ${wildEightsPlayed} / 4`,
        crazyEightsTracker: {
          activeSuit: st.activeSuit,
          wildEightsPlayed,
          suitCounts,
          recentDiscards: st.discardPile.slice(-8).reverse(),
        },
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
            ? `${this.playerName} ${formatCardBadge(h.humanCard)} beat ${warCpuName} ${formatCardBadge(h.cpuCard)} (+${h.potSize})`
            : `${warCpuName} ${formatCardBadge(h.cpuCard)} beat ${this.playerName} ${formatCardBadge(h.humanCard)} (+${h.potSize})`,
      );
    return {
      buttonLabel: `Skirmishes • R${warSt.roundNumber}`,
      buttonShortLabel: `War R${warSt.roundNumber}`,
      sheetTitle: `DUEL & SPOILS LEDGER (ROUND ${warSt.roundNumber} / ${warSt.maxRounds})`,
      sheetSubtitle: 'Recent skirmish clashes and spoils balance across both decks.',
      recentNotes: warNotes,
    };
  }
}
