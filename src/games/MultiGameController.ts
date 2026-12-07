import {
  GAMES_CATALOG,
  conjugateSubject,
  formatPossessive,
  getGameDef,
  getRankPluralLabel,
  getRankShortLabel,
  getSuitSymbol,
  resolveDeckId,
  resolveWorldId,
} from '../core/catalog';
import { mulberry32 } from '../core/rng';
import type {
  AudioEventId,
  Card,
  GameState,
  GoFishConfig,
  MascotId,
  PostHandAnalysis,
  Rank,
  Suit,
} from '../core/types';
import type {
  ClubTableConfig,
  HandGroupKind,
  TableSceneVisualState,
  UniversalPostHandSummary,
  VisualCenterCard,
  VisualHandCard,
  VisualRivalSeat,
  VisualTableStack,
} from './adapter';
import {
  computeWarHint,
  createInitialWarState,
  getTotalWarCards,
  playWarDuelStep,
  type WarMode,
  type WarState,
} from './classic-war';
import {
  applyCrazyEightsAction,
  chooseCrazyEightsCpuAction,
  computeCrazyEightsHint,
  createInitialCrazyEightsState,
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
  ginRunOrder,
  solveOptimalGinMelds,
  toGinCpuPublicView,
  type GinRummyMode,
  type GinRummyState,
} from './gin-rummy';
import { getDistinctRanksInHand } from './go-fish/rules';
import { GoFishSession } from './go-fish/session';
import {
  applyHeartsAction,
  chooseHeartsCpuCard,
  computeHeartsHint,
  createInitialHeartsState,
  getHeartsEndThreshold,
  getLegalHeartsCards,
  toHeartsCpuPublicView,
  type HeartsMode,
  type HeartsState,
} from './hearts';
import {
  OLD_MAID_CARD_ID,
  applyOldMaidAction,
  chooseOldMaidCpuSlot,
  computeOldMaidHint,
  createInitialOldMaidState,
  getDonorIndex,
  toOldMaidCpuPublicView,
  type OldMaidMode,
  type OldMaidState,
} from './old-maid';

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
}

const DEFAULT_ROSTER_FALLBACK: readonly MascotId[] = ['barnaby', 'vesper', 'pip', 'mochi'];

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

  private activeHintCaption?: string;
  private hintedCardIds = new Set<string>();
  private hintedRank?: Rank;
  private hintedBlindSlot?: number;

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
    this.bootActiveEngine();
  }

  private bootActiveEngine(): void {
    const c = this.config;
    if (c.gameId === 'go_fish') {
      const gfCfg: GoFishConfig = {
        rulePreset: c.variantId === 'classic' ? 'classic' : 'club',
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
      };
      this.goFishSession = new GoFishSession(gfCfg, this.playerName);
      this.syncGoFishSelections();
    } else if (c.gameId === 'classic_war') {
      const mode: WarMode =
        c.variantId === 'classic' ? 'classic' : c.variantId === 'blitz' ? 'blitz' : 'tactical';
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
      const mode: CrazyEightsMode = c.variantId === 'classic' ? 'classic' : 'countdown_club';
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
      const mode: OldMaidMode = c.variantId === 'classic' ? 'classic' : 'tell_hunter';
      this.oldMaidState = createInitialOldMaidState(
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

  public getGoFishAnalyticsPair(): { state: GameState; analysis: PostHandAnalysis } | null {
    if (!this.goFishSession) return null;
    return {
      state: this.goFishSession.getState(),
      analysis: this.goFishSession.getAnalysis(),
    };
  }

  public clearHint(): void {
    this.activeHintCaption = undefined;
    this.hintedCardIds.clear();
    this.hintedRank = undefined;
    this.hintedBlindSlot = undefined;
  }

  private syncGoFishSelections(): void {
    if (!this.goFishSession) return;
    const st = this.goFishSession.getState();
    const human = st.players.find((p) => p.isHuman);
    const ranks = human ? getDistinctRanksInHand(human.hand) : [];
    if (ranks.length === 0) {
      this.goFishSelectedRank = undefined;
    } else if (!this.goFishSelectedRank || !ranks.includes(this.goFishSelectedRank)) {
      this.goFishSelectedRank = ranks[0];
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
      return this.oldMaidState.phase === 'playing' && !this.oldMaidState.players[this.oldMaidState.activePlayerIndex].isHuman;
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

  public canUndo(): boolean {
    if (this.goFishSession) return this.goFishSession.canUndo();
    if (this.warState) return this.warUndoStack.length > 0;
    if (this.crazyState) return this.crazyUndoStack.length > 0;
    if (this.oldMaidState) return this.oldMaidUndoStack.length > 0;
    if (this.ginState) return this.ginUndoStack.length > 0;
    if (this.heartsState) return this.heartsUndoStack.length > 0;
    return false;
  }

  public undo(): boolean {
    this.clearHint();
    if (this.goFishSession && this.goFishSession.canUndo()) {
      this.goFishHookArmed = false;
      this.goFishSession.undo();
      this.syncGoFishSelections();
      return true;
    }
    if (this.warState && this.warUndoStack.length > 0) {
      this.warState = this.warUndoStack.pop()!;
      this.warState.undosUsed += 1;
      return true;
    }
    if (this.crazyState && this.crazyUndoStack.length > 0) {
      this.crazyState = this.crazyUndoStack.pop()!;
      this.crazyState.undosUsed += 1;
      return true;
    }
    if (this.oldMaidState && this.oldMaidUndoStack.length > 0) {
      this.oldMaidState = this.oldMaidUndoStack.pop()!;
      this.oldMaidState.undosUsed += 1;
      return true;
    }
    if (this.ginState && this.ginUndoStack.length > 0) {
      this.ginState = this.ginUndoStack.pop()!;
      this.ginState.undosUsed += 1;
      return true;
    }
    if (this.heartsState && this.heartsUndoStack.length > 0) {
      this.heartsState = this.heartsUndoStack.pop()!;
      this.heartsState.undosUsed += 1;
      return true;
    }
    return false;
  }

  public requestHint(): string | null {
    this.clearHint();
    if (this.isRoundOrMatchOver() || this.isCpuTurn()) return null;

    if (this.goFishSession) {
      const st = this.goFishSession.getState();
      if (st.phase !== 'awaiting_ask') return null;
      const h = this.goFishSession.getHint();
      if (h.recommendedAction.rank) {
        this.goFishSelectedRank = h.recommendedAction.rank;
        this.hintedRank = h.recommendedAction.rank;
      }
      if (h.recommendedAction.targetId) {
        this.goFishSelectedTargetId = h.recommendedAction.targetId;
      }
      const cleanReason = h.reason.replace(/\bholds a (A|8)\b/g, 'holds an $1');
      this.activeHintCaption = cleanReason;
      return cleanReason;
    }

    if (this.warState) {
      const h = computeWarHint(this.warState);
      if (h.card) this.hintedCardIds.add(h.card.id);
      this.activeHintCaption = h.reason;
      return h.reason;
    }

    if (this.crazyState) {
      const h = computeCrazyEightsHint(this.crazyState);
      if (h.cardId) this.hintedCardIds.add(h.cardId);
      this.activeHintCaption = h.reason;
      return h.reason;
    }

    if (this.oldMaidState) {
      const h = computeOldMaidHint(this.oldMaidState);
      this.hintedBlindSlot = h.slotIndex;
      this.activeHintCaption = h.reason;
      return h.reason;
    }

    if (this.ginState) {
      const h = computeGinHint(this.ginState);
      if (h.cardId) this.hintedCardIds.add(h.cardId);
      this.activeHintCaption = h.reason;
      return h.reason;
    }

    if (this.heartsState) {
      const h = computeHeartsHint(this.heartsState);
      for (const id of h.cardIds) this.hintedCardIds.add(id);
      this.activeHintCaption = h.reason;
      return h.reason;
    }

    return null;
  }

  public startNextHand(): StepExecutionResult {
    this.clearHint();
    if (this.goFishSession) {
      this.goFishHookArmed = false;
      this.goFishSession.startNextHand();
      this.syncGoFishSelections();
      return { audioEvents: ['card_riffle'] };
    }
    if (this.crazyState) {
      this.crazyUndoStack = [];
      this.crazyState = applyCrazyEightsAction(this.crazyState, { type: 'START_NEXT_HAND' });
      return { audioEvents: ['card_riffle'] };
    }
    if (this.oldMaidState) {
      this.oldMaidUndoStack = [];
      this.oldMaidState = applyOldMaidAction(this.oldMaidState, { type: 'START_NEXT_HAND' });
      return { audioEvents: ['card_riffle'] };
    }
    if (this.ginState) {
      this.ginUndoStack = [];
      this.ginState = applyGinRummyAction(this.ginState, { type: 'START_NEXT_HAND' });
      return { audioEvents: ['card_riffle'] };
    }
    if (this.heartsState) {
      this.heartsUndoStack = [];
      this.heartsState = applyHeartsAction(this.heartsState, { type: 'START_NEXT_HAND' });
      return { audioEvents: ['card_riffle'] };
    }
    return { audioEvents: ['card_riffle'] };
  }

  public handleHandCardClick(clickKey: string): StepExecutionResult | null {
    if (this.isRoundOrMatchOver() || this.isCpuTurn()) return null;

    if (this.goFishSession) {
      const st = this.goFishSession.getState();
      if (st.phase !== 'awaiting_ask') return null;
      const rankNum = Number(clickKey.replace('rank:', '')) as Rank;
      if (!Number.isFinite(rankNum)) return null;

      // Ergonomic 1/2-tap Ask: if this rank is ALREADY lifted/selected and a valid target is set, tapping it again immediately asks!
      if (this.goFishSelectedRank === rankNum && this.goFishSelectedTargetId) {
        return this.executeGoFishAsk(this.goFishSelectedTargetId, rankNum);
      }
      this.clearHint();
      this.goFishSelectedRank = rankNum;
      return { audioEvents: [], useSurfaceCardSlide: true };
    }

    if (this.warState) {
      this.clearHint();
      this.warUndoStack.push(structuredClone(this.warState));
      const prevWar = this.warState.warDepth;
      this.warState = playWarDuelStep(this.warState, clickKey);
      const last = this.warState.lastDuel;
      return {
        audioEvents: this.warState.warDepth > prevWar ? ['hook_call'] : last?.wasWar ? ['trio_chime'] : [],
        useSurfaceCardSlap: true,
        flight: last ? { card: last.humanCard, faceUp: true, from: 'human', to: 'discard' } : undefined,
      };
    }

    if (this.crazyState) {
      if (this.crazyState.phase !== 'playing') return null;
      const human = this.crazyState.players[0];
      const card = human.hand.find((c) => c.id === clickKey);
      if (!card || !isCrazyEightsCardPlayable(this.crazyState, card)) return null;
      this.clearHint();
      this.crazyUndoStack.push(structuredClone(this.crazyState));
      this.crazyState = applyCrazyEightsAction(this.crazyState, {
        type: 'PLAY_CARD',
        actorId: 'human',
        cardId: card.id,
      });
      return {
        audioEvents: card.rank === 8 ? ['brass_coin'] : [],
        useSurfaceCardSlap: true,
        flight: { card, faceUp: true, from: 'human', to: 'discard' },
      };
    }

    if (this.oldMaidState) {
      // Tapping own hand in Old Maid shuffles fan order playfully!
      this.oldMaidState = applyOldMaidAction(this.oldMaidState, {
        type: 'SHUFFLE_OWN_FAN',
        actorId: 'human',
      });
      return { audioEvents: [], useSurfaceCardSlide: true };
    }

    if (this.ginState) {
      if (this.ginState.phase !== 'discarding') return null;
      if (clickKey === this.ginState.justPickedDiscardId) return null;
      const human = this.ginState.players[0];
      const card = human.hand.find((c) => c.id === clickKey);
      if (!card) return null;
      this.clearHint();
      this.ginUndoStack.push(structuredClone(this.ginState));
      this.ginState = applyGinRummyAction(this.ginState, {
        type: 'DISCARD',
        actorId: 'human',
        cardId: card.id,
      });
      return {
        audioEvents: [],
        useSurfaceCardSlap: true,
        flight: { card, faceUp: true, from: 'human', to: 'discard' },
      };
    }

    if (this.heartsState) {
      if (this.heartsState.phase === 'passing') {
        this.clearHint();
        this.heartsState = applyHeartsAction(this.heartsState, {
          type: 'TOGGLE_PASS_CARD',
          cardId: clickKey,
        });
        return { audioEvents: [], useSurfaceCardSlide: true };
      }
      if (this.heartsState.phase === 'playing') {
        const legal = getLegalHeartsCards(this.heartsState, 0);
        const card = legal.find((c) => c.id === clickKey);
        if (!card) return null;
        this.clearHint();
        this.heartsUndoStack.push(structuredClone(this.heartsState));
        this.heartsState = applyHeartsAction(this.heartsState, {
          type: 'PLAY_CARD',
          actorId: 'human',
          cardId: card.id,
        });
        return {
          audioEvents: card.id === 'spades-12' ? ['hook_call'] : [],
          useSurfaceCardSlap: true,
          flight: { card, faceUp: true, from: 'human', to: 'discard' },
        };
      }
    }

    return null;
  }

  public handleRivalSeatClick(playerId: string): StepExecutionResult | null {
    if (this.isRoundOrMatchOver() || this.isCpuTurn()) return null;
    if (this.goFishSession) {
      const st = this.goFishSession.getState();
      if (st.phase !== 'awaiting_ask') return null;
      const resolved = this.goFishSession.resolveTargetId(playerId);
      if (!resolved) return null;
      this.goFishSelectedTargetId = resolved;
      if (this.goFishSelectedRank) {
        return this.executeGoFishAsk(resolved, this.goFishSelectedRank);
      }
      return { audioEvents: ['ui_click'] };
    }
    return null;
  }

  public handleRivalBlindSlotClick(rivalId: string, slotIndex: number): StepExecutionResult | null {
    if (!this.oldMaidState || this.isRoundOrMatchOver() || this.isCpuTurn()) return null;
    const donorIdx = getDonorIndex(this.oldMaidState.players, this.oldMaidState.activePlayerIndex);
    if (donorIdx < 0 || this.oldMaidState.players[donorIdx].id !== rivalId) return null;

    this.clearHint();
    this.oldMaidUndoStack.push(structuredClone(this.oldMaidState));
    const donorCard = this.oldMaidState.players[donorIdx].hand[Math.min(slotIndex, this.oldMaidState.players[donorIdx].hand.length - 1)];
    const prevPairs = this.oldMaidState.pairStacks.length;
    this.oldMaidState = applyOldMaidAction(this.oldMaidState, {
      type: 'PICK_SLOT',
      actorId: 'human',
      slotIndex,
    });
    const madePair = this.oldMaidState.pairStacks.length > prevPairs;
    return {
      audioEvents: madePair ? ['book_thump', 'trio_chime'] : donorCard?.id === OLD_MAID_CARD_ID ? ['hook_miss'] : [],
      useSurfaceCardSlide: true,
      flight: donorCard ? { card: donorCard, faceUp: true, from: { rivalId }, to: 'human' } : undefined,
    };
  }

  public handlePondClick(): StepExecutionResult | null {
    if (this.isRoundOrMatchOver() || this.isCpuTurn()) return null;

    if (this.goFishSession) {
      const st = this.goFishSession.getState();
      if (st.phase === 'awaiting_pond_tap') {
        this.clearHint();
        const step = this.goFishSession.drawPond();
        this.syncGoFishSelections();
        const isAquarium = resolveWorldId(this.config.worldId) === 'aquarium_slate';
        const drewWish = step.newEvents.some((e) => e.kind === 'fished_wish');
        const madeMeld = step.newEvents.some((e) => e.kind === 'trio_meld' || e.kind === 'book_meld');
        const pondEvents: AudioEventId[] = [];
        if (madeMeld) pondEvents.push('book_thump', 'trio_chime');
        else if (drewWish) pondEvents.push('trio_chime');
        else if (isAquarium) pondEvents.push('pond_splash');
        return {
          audioEvents: pondEvents,
          useSurfaceCardSlide: true,
        };
      }
      return null;
    }

    if (this.warState) {
      const top = this.warState.players[0].reserve[0];
      return top ? this.handleHandCardClick(top.id) : null;
    }

    if (this.crazyState && this.crazyState.phase === 'playing') {
      this.clearHint();
      this.crazyUndoStack.push(structuredClone(this.crazyState));
      this.crazyState = applyCrazyEightsAction(this.crazyState, { type: 'DRAW', actorId: 'human' });
      return { audioEvents: [], useSurfaceCardSlide: true };
    }

    if (this.ginState && this.ginState.phase === 'drawing') {
      this.clearHint();
      this.ginUndoStack.push(structuredClone(this.ginState));
      this.ginState = applyGinRummyAction(this.ginState, { type: 'DRAW_STOCK', actorId: 'human' });
      return { audioEvents: [], useSurfaceCardSlide: true };
    }

    return null;
  }

  public handleCenterCardClick(actionId: string): StepExecutionResult | null {
    if (this.isRoundOrMatchOver() || this.isCpuTurn()) return null;

    if (this.ginState && actionId === 'gin_draw_discard' && this.ginState.phase === 'drawing') {
      this.clearHint();
      this.ginUndoStack.push(structuredClone(this.ginState));
      const top = this.ginState.discardPile[this.ginState.discardPile.length - 1];
      this.ginState = applyGinRummyAction(this.ginState, { type: 'DRAW_DISCARD', actorId: 'human' });
      return {
        audioEvents: [],
        useSurfaceCardSlide: true,
        flight: top ? { card: top, faceUp: true, from: 'discard', to: 'human' } : undefined,
      };
    }

    if (this.warState) {
      const top = this.warState.players[0].reserve[0];
      return top ? this.handleHandCardClick(top.id) : null;
    }

    return null;
  }

  public handleTableStackClick(actionId: string): StepExecutionResult | null {
    if (this.isRoundOrMatchOver() || this.isCpuTurn()) return null;
    if (this.goFishSession && actionId.startsWith('cap:')) {
      const rk = Number(actionId.slice(4)) as Rank;
      const capable = this.goFishSession.getCapableRanksForHuman();
      if (capable.includes(rk)) {
        this.clearHint();
        this.goFishSession.capFourth(rk);
        this.syncGoFishSelections();
        return { audioEvents: ['book_thump', 'cap_fanfare'], useSurfaceCardSlap: true };
      }
    }
    return null;
  }

  public handleWildSuitClick(suit: Suit): StepExecutionResult | null {
    if (!this.crazyState || this.crazyState.phase !== 'choosing_wild_suit') return null;
    this.clearHint();
    this.crazyState = applyCrazyEightsAction(this.crazyState, {
      type: 'CHOOSE_WILD_SUIT',
      actorId: 'human',
      suit,
    });
    return { audioEvents: ['brass_coin'] };
  }

  public handlePassEnvelopeClick(): StepExecutionResult | null {
    if (!this.heartsState || this.heartsState.phase !== 'passing') return null;
    if (this.heartsState.selectedPassCardIds.length !== 3) return null;
    this.clearHint();
    this.heartsUndoStack.push(structuredClone(this.heartsState));
    this.heartsState = applyHeartsAction(this.heartsState, { type: 'CONFIRM_PASS' });
    return { audioEvents: ['card_riffle'] };
  }

  public handlePrimaryCoinClick(): StepExecutionResult | null {
    if (this.isRoundOrMatchOver()) return null;

    if (this.goFishSession) {
      const st = this.goFishSession.getState();
      if (st.config.rulePreset !== 'club' || !this.goFishSession.isHumanTurn() || st.phase !== 'awaiting_ask') {
        return null;
      }
      this.goFishHookArmed = !this.goFishHookArmed;
      return { audioEvents: [this.goFishHookArmed ? 'hook_call' : 'brass_coin'] };
    }

    if (this.warState) {
      const pick = this.warState.players[0].reserve[0];
      return pick ? this.handleHandCardClick(pick.id) : null;
    }

    if (this.crazyState && !this.isCpuTurn() && this.crazyState.phase === 'playing') {
      return this.handlePondClick();
    }

    if (this.oldMaidState && !this.isCpuTurn() && this.oldMaidState.phase === 'playing') {
      this.oldMaidState = applyOldMaidAction(this.oldMaidState, {
        type: 'SHUFFLE_OWN_FAN',
        actorId: 'human',
      });
      return { audioEvents: ['brass_coin'], useSurfaceCardSlide: true };
    }

    if (this.ginState && !this.isCpuTurn() && this.ginState.phase === 'discarding') {
      const eval11 = evaluateElevenCardKnockOptions(
        this.ginState.players[0].hand,
        this.ginState.knockLimit,
        this.ginState.justPickedDiscardId,
      );
      if (!eval11.canKnock) return null;
      this.clearHint();
      this.ginUndoStack.push(structuredClone(this.ginState));
      this.ginState = applyGinRummyAction(this.ginState, {
        type: 'KNOCK_OR_GIN',
        actorId: 'human',
        discardCardId: eval11.bestDiscardCard?.id,
      });
      return {
        audioEvents: ['book_thump', eval11.canGin ? 'cap_fanfare' : 'trio_chime'],
        useSurfaceCardSlap: true,
      };
    }

    if (this.heartsState && this.heartsState.phase === 'passing') {
      return this.handlePassEnvelopeClick();
    }

    return null;
  }

  private executeGoFishAsk(targetId: string, rank: Rank): StepExecutionResult {
    this.clearHint();
    const callHook =
      this.goFishSession!.getState().config.rulePreset === 'club' ? this.goFishHookArmed : false;
    this.goFishHookArmed = false;
    const step = this.goFishSession!.ask(targetId, rank, callHook);
    this.syncGoFishSelections();

    const events: AudioEventId[] = [];
    for (const ev of step.newEvents) {
      if (ev.kind === 'trio_meld' || ev.kind === 'book_meld') events.push('book_thump', 'trio_chime');
      else if (ev.kind === 'fished_wish') events.push('trio_chime');
      else if (ev.kind === 'hook_win') events.push('hook_win');
      else if (ev.kind === 'hook_loss') events.push('hook_miss');
      else if (ev.kind === 'fish_draw' && resolveWorldId(this.config.worldId) === 'aquarium_slate') events.push('pond_splash');
    }

    const hitEv = step.newEvents.find((e) => e.kind === 'ask_hit');
    return {
      audioEvents: events,
      useSurfaceCardSlap: Boolean(hitEv),
      useSurfaceCardSlide: !hitEv,
      flight: hitEv?.cardsMoved?.[0]
        ? { card: hitEv.cardsMoved[0], faceUp: true, from: { rivalId: targetId }, to: 'human' }
        : undefined,
    };
  }

  public stepCpuTurn(): StepExecutionResult {
    if (this.goFishSession) {
      const actorId = this.goFishSession.getActivePlayer().id;
      const step = this.goFishSession.stepCpuTurn();
      this.syncGoFishSelections();
      const events: AudioEventId[] = [];
      for (const ev of step.newEvents) {
        if (ev.kind === 'trio_meld' || ev.kind === 'book_meld') events.push('book_thump', 'trio_chime');
        else if (ev.kind === 'cap_fourth') events.push('book_thump', 'cap_fanfare');
        else if (ev.kind === 'hook_win') events.push('hook_win');
      }
      const hitEv = step.newEvents.find((e) => e.kind === 'ask_hit');
      return {
        audioEvents: events,
        useSurfaceCardSlide: true,
        flight: hitEv?.cardsMoved?.[0]
          ? {
              card: hitEv.cardsMoved[0],
              faceUp: false,
              from: hitEv.targetId === 'human' ? 'human' : { rivalId: hitEv.targetId ?? actorId },
              to: { rivalId: actorId },
            }
          : undefined,
      };
    }

    if (this.crazyState) {
      const actor = this.crazyState.players[this.crazyState.activePlayerIndex];
      const rng = mulberry32(this.crazyState.seedState || 7);
      const act = chooseCrazyEightsCpuAction(toCrazyEightsCpuPublicView(this.crazyState, actor.id), rng);
      const playedCard =
        act.type === 'PLAY_CARD' ? actor.hand.find((c) => c.id === act.cardId) : undefined;
      this.crazyState = applyCrazyEightsAction(this.crazyState, act);
      return {
        audioEvents: playedCard?.rank === 8 ? ['brass_coin'] : [],
        useSurfaceCardSlap: act.type === 'PLAY_CARD',
        useSurfaceCardSlide: act.type === 'DRAW',
        flight: playedCard
          ? { card: playedCard, faceUp: true, from: { rivalId: actor.id }, to: 'discard' }
          : undefined,
      };
    }

    if (this.oldMaidState) {
      const actor = this.oldMaidState.players[this.oldMaidState.activePlayerIndex];
      const donorIdx = getDonorIndex(this.oldMaidState.players, this.oldMaidState.activePlayerIndex);
      const donor = this.oldMaidState.players[donorIdx];
      const rng = mulberry32(this.oldMaidState.seedState || 13);
      const slot = chooseOldMaidCpuSlot(toOldMaidCpuPublicView(this.oldMaidState), rng);
      const prevPairs = this.oldMaidState.pairStacks.length;
      const sampleCard = donor?.hand[Math.min(slot, Math.max(0, (donor?.hand.length ?? 1) - 1))];
      this.oldMaidState = applyOldMaidAction(this.oldMaidState, {
        type: 'PICK_SLOT',
        actorId: actor.id,
        slotIndex: slot,
      });
      return {
        audioEvents: this.oldMaidState.pairStacks.length > prevPairs ? ['book_thump', 'trio_chime'] : [],
        useSurfaceCardSlide: true,
        flight: sampleCard && donor
          ? {
              card: sampleCard,
              faceUp: false,
              from: donor.isHuman ? 'human' : { rivalId: donor.id },
              to: { rivalId: actor.id },
            }
          : undefined,
      };
    }

    if (this.ginState) {
      const actor = this.ginState.players[this.ginState.activePlayerIndex];
      const rng = mulberry32(this.ginState.seedState || 23);
      const act = chooseGinCpuAction(toGinCpuPublicView(this.ginState, actor.id), rng);
      this.ginState = applyGinRummyAction(this.ginState, act);
      return {
        audioEvents: act.type === 'KNOCK_OR_GIN' ? ['book_thump', 'trio_chime'] : [],
        useSurfaceCardSlap: act.type === 'DISCARD' || act.type === 'KNOCK_OR_GIN',
        useSurfaceCardSlide: act.type === 'DRAW_STOCK' || act.type === 'DRAW_DISCARD',
      };
    }

    if (this.heartsState) {
      const seat = this.heartsState.activePlayerIndex;
      const actor = this.heartsState.players[seat];
      const rng = mulberry32(this.heartsState.seedState || 37);
      const card = chooseHeartsCpuCard(toHeartsCpuPublicView(this.heartsState, seat), rng);
      this.heartsState = applyHeartsAction(this.heartsState, {
        type: 'PLAY_CARD',
        actorId: actor.id,
        cardId: card.id,
      });
      return {
        audioEvents: card.id === 'spades-12' ? ['hook_call'] : [],
        useSurfaceCardSlap: true,
        flight: { card, faceUp: true, from: { rivalId: actor.id }, to: 'discard' },
      };
    }

    return { audioEvents: [] };
  }

  // ==========================================================================
  // UNIFIED 3D VISUAL STATE PROJECTION ACROSS ALL 6 GAMES
  // ==========================================================================
  public getVisualState(): TableSceneVisualState {
    const worldId = resolveWorldId(this.config.worldId);
    const deckId = resolveDeckId(this.config.deckId);

    if (this.goFishSession) return this.projectGoFishVisualState(worldId, deckId);
    if (this.warState) return this.projectWarVisualState(worldId, deckId);
    if (this.crazyState) return this.projectCrazyEightsVisualState(worldId, deckId);
    if (this.oldMaidState) return this.projectOldMaidVisualState(worldId, deckId);
    if (this.ginState) return this.projectGinVisualState(worldId, deckId);
    return this.projectHeartsVisualState(worldId, deckId);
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

    // Group human hand by Rank for Gestalt Pair (x2) & Trio (x3) Brass-Clip Clustering!
    const byRank = new Map<Rank, Card[]>();
    for (const c of [...human.hand].sort((a, b) => a.rank - b.rank)) {
      const arr = byRank.get(c.rank) ?? [];
      arr.push(c);
      byRank.set(c.rank, arr);
    }

    const humanHand: VisualHandCard[] = [];
    for (const [rk, cards] of byRank.entries()) {
      const kind: HandGroupKind = cards.length >= 3 ? 'trio' : cards.length === 2 ? 'pair' : 'single';
      cards.forEach((c, ix) => {
        humanHand.push({
          card: c,
          clickKey: `rank:${rk}`,
          groupId: `gf-rk-${rk}`,
          groupKind: kind,
          indexInGroup: ix,
          groupSize: cards.length,
          isSelected: isHumanTurn && st.phase === 'awaiting_ask' && this.goFishSelectedRank === rk,
          isPlayable: isHumanTurn && st.phase === 'awaiting_ask',
          isHinted: this.hintedRank === rk,
        });
      });
    }

    const lastGfEv = st.history[st.history.length - 1];
    const targetName =
      st.players.find((p) => p.id === this.goFishSelectedTargetId)?.name ?? st.players[1]?.name ?? 'Rival';

    const rivals: VisualRivalSeat[] = st.players.slice(1).map((p, rIdx) => {
      const tell = st.activeTell && st.activeTell.playerId === p.id ? st.activeTell : undefined;
      const isSpeaker =
        Boolean(lastGfEv && lastGfEv.actorId === p.id && lastGfEv.kind !== 'deal') &&
        st.bannerActor === p.name &&
        !/^(Your |You |Tap |Spin |Pass )/i.test(st.bannerHeadline);
      return {
        playerId: p.id,
        name: p.name,
        mascotId: p.mascotId ?? 'mochi',
        score: p.score,
        secondaryLabel: `${p.score} pts • ${pluralUnit(p.meldsCount, 'set')}`,
        handCount: p.hand.length,
        isActiveTurn: st.activePlayerIndex === rIdx + 1,
        isTargetable: isHumanTurn && st.phase === 'awaiting_ask',
        isSelectedTarget: this.goFishSelectedTargetId === p.id,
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
      const canCap = capableRanks.includes(m.rank) && m.kind === 'trio';
      return {
        id: m.id,
        ownerId: m.ownerId,
        side: m.ownerId === human.id ? 'left' : 'right',
        cards: m.cards,
        faceUp: true,
        sealLabel: getRankShortLabel(m.rank),
        sealColor: m.kind === 'book' ? '#9E1B22' : '#B88428',
        isClickable: canCap,
        clickActionId: canCap ? `cap:${m.rank}` : undefined,
        shimmer: canCap,
      };
    });

    const maxScore = Math.max(...st.players.map((p) => p.score));
    const isClub = st.config.rulePreset === 'club';

    return {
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
        isClickable: isHumanTurn && st.phase === 'awaiting_pond_tap',
        shimmer: isHumanTurn && st.phase === 'awaiting_pond_tap',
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
          scoreText: `${p.score}`,
          detailText: `${pluralUnit(p.meldsCount, isClub ? 'set' : 'book')} • ${pluralUnit(p.hand.length, 'card')}`,
          isLeader: p.score === maxScore && maxScore > 0,
          isActive: st.activePlayerIndex === ix,
        })),
        footerPrompt:
          st.phase === 'awaiting_pond_tap'
            ? 'Go Fish! Tap center Pond to draw'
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
      canHint: isHumanTurn && st.phase === 'awaiting_ask',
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

    const humanHand: VisualHandCard[] = human.reserve.map((c) => ({
      card: c,
      clickKey: c.id,
      groupId: c.id,
      groupKind: 'single',
      indexInGroup: 0,
      groupSize: 1,
      isSelected: false,
      isPlayable: st.phase !== 'match_over',
      isHinted: this.hintedCardIds.has(c.id),
    }));

    const centerCards: VisualCenterCard[] = [];
    if (st.pot.length > 0) {
      // Active War Tie Cascade on the Leather Duel Mat (kept <= z=+0.015 so Tabletop Prompt Slip at z=+0.155 is 100% clear!)
      st.pot.slice(-10).forEach((entry, ix) => {
        const isHumanOwner = entry.ownerId === 'human';
        centerCards.push({
          id: `war-pot-${ix}-${entry.card.id}`,
          card: entry.card,
          faceUp: entry.faceUp,
          offsetX: -0.16 + Math.floor(ix / 2) * 0.068,
          offsetZ: isHumanOwner ? 0.015 : -0.145,
          offsetY: ix * 0.0016,
          rotY: (ix % 3 - 1) * 0.05,
          highlight: entry.faceUp ? 'selected' : 'none',
        });
      });
    } else if (st.lastDuel) {
      centerCards.push(
        {
          id: `war-last-h-${st.lastDuel.humanCard.id}`,
          card: st.lastDuel.humanCard,
          faceUp: true,
          offsetX: -0.02,
          offsetZ: -0.012,
          rotY: -0.05,
          isClickable: st.phase !== 'match_over',
          clickActionId: 'war_flip',
          highlight: st.lastDuel.winnerId === 'human' ? 'winner' : 'none',
        },
        {
          id: `war-last-c-${st.lastDuel.cpuCard.id}`,
          card: st.lastDuel.cpuCard,
          faceUp: true,
          offsetX: 0.02,
          offsetZ: -0.17,
          rotY: 0.06,
          highlight: st.lastDuel.winnerId === 'cpu-1' ? 'winner' : 'none',
        },
      );
    }

    const tableStacks: VisualTableStack[] = [];
    if (human.spoils.length > 0) {
      tableStacks.push({
        id: 'war-spoils-human',
        ownerId: 'human',
        side: 'left',
        cards: human.spoils.slice(-4),
        faceUp: false,
        sealLabel: String(human.spoils.length),
        sealColor: '#2C7A52',
      });
    }
    if (cpu.spoils.length > 0) {
      tableStacks.push({
        id: 'war-spoils-cpu',
        ownerId: 'cpu-1',
        side: 'right',
        cards: cpu.spoils.slice(-4),
        faceUp: false,
        sealLabel: String(cpu.spoils.length),
        sealColor: '#9E1B22',
      });
    }

    return {
      gameId: 'classic_war',
      worldId,
      deckId,
      isHumanTurn: st.phase !== 'match_over',
      isHandFocusReady: st.config.mode === 'tactical' && st.phase !== 'match_over',
      phase: st.phase === 'match_over' ? 'match_over' : 'playing',
      pond: {
        visible: human.drawDeck.length > 0,
        count: human.drawDeck.length,
        style: 'neat_stock',
        isClickable: st.config.mode !== 'tactical' && st.phase !== 'match_over',
        shimmer: st.phase === 'in_war_tie',
        pebbleLabel: String(hTotal),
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
            name: cpu.name,
            mascotId: cpu.mascotId ?? 'barnaby',
            score: cTotal,
            secondaryLabel: `${pluralUnit(cTotal, 'card')} • ${pluralUnit(cpu.warsWon, 'War')}`,
            handCount: Math.max(1, cpu.reserve.length),
            isActiveTurn: false,
            isTargetable: false,
            isSelectedTarget: false,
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
            : 'Tap Card or Brass FLIP Seal!',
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
          ? 'WAR! Tap a Reserve Soldier or Brass WAR! Coin'
          : st.phase !== 'match_over'
            ? st.config.mode === 'tactical'
              ? 'Choose 1 of your 3 Reserve Cards to duel'
              : 'Tap Card or Brass FLIP Coin to duel'
            : undefined,
    };
  }

  private projectCrazyEightsVisualState(
    worldId: TableSceneVisualState['worldId'],
    deckId: TableSceneVisualState['deckId'],
  ): TableSceneVisualState {
    const st = this.crazyState!;
    const human = st.players[0];
    const isHumanTurn = st.activePlayerIndex === 0 && (st.phase === 'playing' || st.phase === 'choosing_wild_suit');

    // Sort human hand by Suit then Rank so playable suit lines read instantly
    const suitOrd: Record<Suit, number> = { spades: 0, hearts: 1, diamonds: 2, clubs: 3 };
    const sorted = [...human.hand].sort((a, b) =>
      suitOrd[a.suit] !== suitOrd[b.suit] ? suitOrd[a.suit] - suitOrd[b.suit] : a.rank - b.rank,
    );

    const humanHand: VisualHandCard[] = sorted.map((c) => {
      const playable = isHumanTurn && st.phase === 'playing' && isCrazyEightsCardPlayable(st, c);
      return {
        card: c,
        clickKey: c.id,
        groupId: `c8-${c.suit}`,
        groupKind: 'suit_group',
        indexInGroup: 0,
        groupSize: 1,
        isSelected: false,
        isPlayable: playable,
        isHinted: this.hintedCardIds.has(c.id),
      };
    });

    const centerCards: VisualCenterCard[] = st.discardPile.slice(-3).map((c, ix, arr) => ({
      id: `c8-disc-${ix}-${c.id}`,
      card: c,
      faceUp: true,
      offsetX: 0.13 + (ix - (arr.length - 1)) * 0.008,
      offsetZ: -0.05,
      offsetY: ix * 0.0018,
      rotY: (ix - 1) * 0.10,
      highlight: ix === arr.length - 1 ? 'selected' : 'none',
    }));

    const target = getCrazyEightsTargetScore(st.config.targetMode);
    const maxScore = Math.max(...st.players.map((p) => p.score));

    return {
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
        visible: true,
        count: st.stock.length,
        style: 'neat_stock',
        isClickable: isHumanTurn && st.phase === 'playing',
        shimmer: isHumanTurn && st.phase === 'playing' && !humanHand.some((h) => h.isPlayable),
        pebbleLabel: `${getSuitSymbol(st.activeSuit)}${st.stock.length}`,
      },
      activeWildSuit: st.activeSuit,
      centerCards,
      tableStacks: [],
      rivals: st.players.slice(1).map((p, rIdx) => {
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
          name: p.name,
          mascotId: p.mascotId ?? 'rocco',
          score: p.score,
          secondaryLabel: `${p.hand.length} card${p.hand.length === 1 ? '' : 's'} • ${p.score} pts`,
          handCount: p.hand.length,
          isActiveTurn: st.activePlayerIndex === rIdx + 1,
          isTargetable: false,
          isSelectedTarget: false,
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
        enabled: isHumanTurn && st.phase === 'playing',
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
                ? `Play ${getSuitSymbol(st.activeSuit)} ${st.activeSuit}, match top rank, or play an 8`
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
    const isHumanTurn = st.activePlayerIndex === 0 && st.phase === 'playing';
    const donorIdx = st.phase === 'playing' ? getDonorIndex(st.players, st.activePlayerIndex) : -1;
    const donorId = donorIdx >= 0 ? st.players[donorIdx].id : undefined;

    const humanHand: VisualHandCard[] = human.hand.map((c) => ({
      card: c,
      clickKey: c.id,
      groupId: c.id,
      groupKind: 'single',
      indexInGroup: 0,
      groupSize: 1,
      isSelected: c.id === OLD_MAID_CARD_ID,
      isPlayable: false,
      isHinted: false,
    }));

    const tableStacks: VisualTableStack[] = st.pairStacks.slice(-14).map((ps) => ({
      id: ps.id,
      ownerId: ps.ownerId,
      side: ps.ownerId === 'human' ? 'left' : 'right',
      cards: [...ps.cards],
      faceUp: true,
      sealLabel: getRankShortLabel(ps.rank),
      sealColor: ps.ownerId === 'human' ? '#2C7A52' : '#7D5B38',
    }));

    const maxScore = Math.max(...st.players.map((p) => p.score));

    return {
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
        const isDonorForHuman = isHumanTurn && p.id === donorId;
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
          name: p.name,
          mascotId: p.mascotId ?? 'vesper',
          score: p.score,
          secondaryLabel: p.isSafe ? 'SAFE!' : `${p.hand.length} card${p.hand.length === 1 ? '' : 's'} • ${p.pairsCount} pair${p.pairsCount === 1 ? '' : 's'}`,
          handCount: p.hand.length,
          isActiveTurn: st.activePlayerIndex === rIdx + 1,
          isTargetable: isDonorForHuman,
          isSelectedTarget: isDonorForHuman,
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
        subtitle: `Hand ${st.handNumber} • Dodge Q♠`,
        rows: st.players.map((p, ix) => ({
          name: p.name,
          scoreText: `${p.score}`,
          detailText: p.isSafe ? 'Safe!' : `${p.hand.length} held • ${p.pairsCount} pair${p.pairsCount === 1 ? '' : 's'}`,
          isLeader: p.score === maxScore && maxScore > 0,
          isActive: st.activePlayerIndex === ix,
        })),
        footerPrompt: isHumanTurn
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
      canHint: isHumanTurn,
      hintCaption: this.activeHintCaption,
      diegeticPrompt: isHumanTurn
        ? `Pluck 1 card from ${formatPossessive(st.players[donorIdx]?.name ?? 'Rival')} fanned paws`
        : undefined,
    };
  }

  private projectGinVisualState(
    worldId: TableSceneVisualState['worldId'],
    deckId: TableSceneVisualState['deckId'],
  ): TableSceneVisualState {
    const st = this.ginState!;
    const [human, cpu] = st.players;
    const isHumanTurn = st.activePlayerIndex === 0 && (st.phase === 'drawing' || st.phase === 'discarding');

    const sol = solveOptimalGinMelds(human.hand);
    const eval11 =
      isHumanTurn && st.phase === 'discarding'
        ? evaluateElevenCardKnockOptions(human.hand, st.knockLimit, st.justPickedDiscardId)
        : null;

    // Order human hand: auto-clipped Sets & Runs first (bound by 3D Brass Clasps!), then sorted Deadwood!
    const humanHand: VisualHandCard[] = [];
    sol.melds.forEach((m, mIdx) => {
      const sortedMeld = [...m.cards].sort((a, b) => ginRunOrder(a.rank) - ginRunOrder(b.rank));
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
        });
      });
    });
    sol.deadwood.forEach((c) => {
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

    const centerCards: VisualCenterCard[] = st.discardPile.slice(-2).map((c, ix, arr) => {
      const isTop = ix === arr.length - 1;
      return {
        id: `gin-disc-${ix}-${c.id}`,
        card: c,
        faceUp: true,
        offsetX: 0.12,
        offsetZ: -0.02,
        offsetY: ix * 0.002,
        rotY: (ix - 0.5) * 0.06,
        isClickable: isTop && isHumanTurn && st.phase === 'drawing',
        clickActionId: 'gin_draw_discard',
        highlight: isTop && isHumanTurn && st.phase === 'drawing' ? 'playable' : 'none',
      };
    });

    const tableStacks: VisualTableStack[] = [];
    if (st.showdown) {
      st.showdown.knockerMelds.forEach((m, ix) => {
        tableStacks.push({
          id: `gin-sd-k-${ix}`,
          ownerId: st.showdown!.knockerId ?? 'human',
          side: st.showdown!.knockerId === 'human' ? 'left' : 'right',
          cards: m.cards,
          faceUp: true,
          sealLabel: m.kind === 'set' ? getRankShortLabel(m.cards[0].rank) : 'RUN',
          sealColor: '#2C7A52',
        });
      });
      st.showdown.defenderMelds.forEach((m, ix) => {
        tableStacks.push({
          id: `gin-sd-d-${ix}`,
          ownerId: st.showdown!.knockerId === 'human' ? 'cpu-1' : 'human',
          side: st.showdown!.knockerId === 'human' ? 'right' : 'left',
          cards: m.cards,
          faceUp: true,
          sealLabel: m.kind === 'set' ? getRankShortLabel(m.cards[0].rank) : 'RUN',
          sealColor: '#8B4578',
        });
      });
    }

    const canKnockNow = Boolean(eval11?.canKnock);
    const isGinNow = Boolean(eval11?.canGin);
    const target = getGinTargetScore(st.config.targetMode);

    return {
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
        shimmer: isHumanTurn && st.phase === 'drawing',
        pebbleLabel: String(st.stock.length),
      },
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
            name: cpu.name,
            mascotId: cpu.mascotId ?? 'pip',
            score: cpu.score,
            secondaryLabel: `${cpu.score} / ${target} pts`,
            handCount: cpu.hand.length,
            isActiveTurn: st.activePlayerIndex === 1,
            isTargetable: false,
            isSelectedTarget: false,
            speechSlip: ginSlip,
          };
        })(),
      ],
      humanHand,
      scorepad: {
        gameTitle: 'Gin Rummy',
        subtitle: `Knock ≤ ${st.knockLimit}${st.scoreMultiplier === 2 ? ' • 2×♠' : ''} • Deadwood ${sol.deadwoodPoints}`,
        rows: [
          {
            name: human.name,
            scoreText: `${human.score}`,
            detailText: `${pluralUnit(sol.melds.length, 'meld')} • ${sol.deadwoodPoints} deadwood`,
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
            ? 'Tap Stock (left) or Face-Up Discard (right)'
            : canKnockNow
              ? `Tap Brass ${isGinNow ? 'GIN!' : 'KNOCK'} Token or tap card to discard!`
              : 'Tap any card in hand to discard',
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
          ? 'Tap Stock (left) or Face-Up Discard (right) to draw'
          : isHumanTurn && st.phase === 'discarding'
            ? canKnockNow
              ? `Tap Brass ${isGinNow ? 'GIN!' : 'KNOCK'} Coin or tap a card to discard`
              : `Deadwood ${sol.deadwoodPoints} — Tap a card in hand to discard`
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

    const humanHand: VisualHandCard[] = human.hand.map((c) => ({
      card: c,
      clickKey: c.id,
      groupId: `hrt-${c.suit}`,
      groupKind: 'suit_group',
      indexInGroup: 0,
      groupSize: 1,
      isSelected: isPassing && st.selectedPassCardIds.includes(c.id),
      isPlayable: isPassing || legalIds.has(c.id),
      isHinted: this.hintedCardIds.has(c.id),
    }));

    // 4-Compass Center Trick Formation (0=South, 1=West, 2=North, 3=East — South at z=-0.01 clears Tabletop Prompt Slip at z=+0.112!)
    const compassOffsets: Record<number, [number, number, number]> = {
      0: [0.0, -0.01, 0.0],
      1: [-0.15, -0.11, 0.14],
      2: [0.0, -0.22, -0.04],
      3: [0.15, -0.11, -0.14],
    };
    const trickToRender =
      st.currentTrick.length > 0
        ? st.currentTrick
        : st.trickNumber > 1 && st.lastCompletedTrick
          ? st.lastCompletedTrick.plays
          : [];

    const centerCards: VisualCenterCard[] = isPassing
      ? []
      : trickToRender.map((tp, ix) => {
          const [ox, oz, ry] = compassOffsets[tp.seatIndex] ?? [0, 0, 0];
          return {
            id: `hrt-trick-${tp.seatIndex}-${tp.card.id}`,
            card: tp.card,
            faceUp: true,
            offsetX: ox,
            offsetZ: oz,
            offsetY: ix * 0.0018,
            rotY: ry,
            highlight:
              st.currentTrick.length === 0 && st.lastCompletedTrick?.winnerId === tp.playerId
                ? 'winner'
                : 'none',
          };
        });

    const lowestScore = Math.min(...st.players.map((p) => p.totalScore));
    const endLimit = getHeartsEndThreshold(st.config.targetMode);

    return {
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
        const lastHrt = st.history[st.history.length - 1];
        const spokeLast =
          !isPassing &&
          Boolean(lastHrt && lastHrt.actorId === p.id && lastHrt.kind !== 'deal' && lastHrt.kind !== 'pass_cards');
        const hrtSlip = spokeLast
          ? {
              headline:
                lastHrt.kind === 'play_card'
                  ? `Played ${lastHrt.card ? `${getRankShortLabel(lastHrt.card.rank)}${getSuitSymbol(lastHrt.card.suit)}` : 'a card'}.`
                  : lastHrt.kind === 'shoot_moon'
                    ? 'Shot the Moon!'
                    : `My trick${lastHrt.points ? ` (${lastHrt.points > 0 ? '+' : ''}${lastHrt.points} pts)` : ''}.`,
              detail: `${p.totalScore} pts • ${p.tricksWonThisHand}T`,
              tone: (lastHrt.card?.id === 'spades-12' || lastHrt.kind === 'shoot_moon' ? 'warning' : 'neutral') as
                | 'warning'
                | 'neutral',
            }
          : undefined;
        return {
          playerId: p.id,
          name: p.name,
          mascotId: p.mascotId ?? 'vesper',
          score: p.totalScore,
          secondaryLabel: `${p.totalScore} pts (${p.tricksWonThisHand}T)`,
          handCount: p.hand.length,
          isActiveTurn: st.activePlayerIndex === rIdx + 1,
          isTargetable: false,
          isSelectedTarget: false,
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
          : st.headline,
      },
      coin: {
        visible: true,
        topLabel: isPassing ? 'PASS 3' : st.heartsBroken ? '♥ OPEN' : '♥ LOCK',
        subLabel: isPassing ? `${st.selectedPassCardIds.length} / 3` : `T${st.trickNumber}/13`,
        armed: isPassing && st.selectedPassCardIds.length === 3,
        enabled: isPassing && st.selectedPassCardIds.length === 3,
      },
      canUndo: this.canUndo(),
      canHint: isHumanTurn,
      hintCaption: this.activeHintCaption,
      diegeticPrompt: isPassing
        ? st.selectedPassCardIds.length === 3
          ? 'Tap Leather Pass Envelope or Brass PASS 3 Coin'
          : `Select ${3 - st.selectedPassCardIds.length} more card${3 - st.selectedPassCardIds.length === 1 ? '' : 's'} to pass ${st.passDirection}`
        : isHumanTurn
          ? st.trickNumber === 1 && st.currentTrick.length === 0 && human.hand.some((c) => c.id === 'clubs-2')
            ? 'Lead 2♣ to open Trick 1'
            : st.currentTrick.length > 0
              ? `Follow ${getSuitSymbol(st.currentTrick[0].card.suit)} ${st.currentTrick[0].card.suit} if held`
              : 'Lead a legal card to open the trick'
          : undefined,
    };
  }

  public getPostHandSummary(): UniversalPostHandSummary {
    const gDef = GAMES_CATALOG.find((g) => g.id === this.config.gameId)!;

    if (this.goFishSession) {
      const st = this.goFishSession.getState();
      const an = this.goFishSession.getAnalysis();
      const sorted = [...st.players].sort((a, b) => b.score - a.score);
      const winner = sorted[0];
      const fmtCard = (c: Card) => `${getRankShortLabel(c.rank)}${getSuitSymbol(c.suit)}`;
      return {
        gameId: 'go_fish',
        gameTitle: gDef.title,
        handNumber: st.handNumber,
        isMatchOver: st.phase === 'match_over',
        winnerId: winner.id,
        winnerName: winner.name,
        headline:
          st.phase === 'match_over'
            ? `${conjugateSubject(winner.name, 'Win', 'Wins')} the Match!`
            : `Hand ${st.handNumber} Complete`,
        subheadline: st.bannerDetail,
        accuracyPct: an.decisionAccuracyPct,
        undosUsed: st.undosUsed,
        standings: sorted.map((p, ix) => ({
          playerId: p.id,
          name: p.name,
          score: p.score,
          deltaText: pluralUnit(p.meldsCount, st.config.rulePreset === 'club' ? 'set' : 'Book'),
          detail: `Sets ${p.breakdown.triosOrBooks} • Caps ${p.breakdown.cap4th} • Hooks ${p.breakdown.hookWagers}`,
          isWinner: ix === 0,
        })),
        highlights: [
          { label: 'Decision Accuracy', value: `${an.decisionAccuracyPct}%` },
          { label: 'Luck Index', value: `${an.luckIndex >= 0 ? '+' : ''}${an.luckIndex}` },
          { label: 'Hooks Won', value: `${an.hookSummary.won} / ${an.hookSummary.attempted}` },
        ],
        goFishCoaching: {
          decisionAccuracyPct: an.decisionAccuracyPct,
          optimalCount: an.optimalCount,
          totalDecisions: an.totalDecisions,
          luckIndex: an.luckIndex,
          bestMoveNote:
            an.bestMove && an.bestMove.wasOptimal
              ? `Turn ${an.bestMove.turnNumber}: ${an.bestMove.note} (EV ${an.bestMove.chosenEv.toFixed(1)})`
              : an.totalDecisions > 0
                ? 'No optimal reads yet — tap the Brass Loupe before asking to compare public EV!'
                : 'Clean opening discipline.',
          biggestMissNote:
            an.biggestMiss && !an.biggestMiss.wasOptimal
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
      standings[0].isWinner = true;
      return {
        gameId: 'classic_war',
        gameTitle: gDef.title,
        handNumber: 1,
        isMatchOver: true,
        winnerId: standings[0].playerId,
        winnerName: standings[0].name,
        headline: st.headline,
        subheadline: st.detail,
        undosUsed: st.undosUsed,
        standings,
        highlights: [
          { label: 'Rounds Fought', value: `${st.roundNumber}` },
          { label: 'Wars Won', value: `${st.players[0].warsWon}` },
        ],
      };
    }

    if (this.crazyState) {
      const st = this.crazyState;
      const sorted = [...st.players].sort((a, b) => b.score - a.score);
      return {
        gameId: 'crazy_eights',
        gameTitle: gDef.title,
        handNumber: st.handNumber,
        isMatchOver: st.phase === 'match_over',
        winnerId: sorted[0].id,
        winnerName: sorted[0].name,
        headline: st.headline,
        subheadline: st.detail,
        undosUsed: st.undosUsed,
        standings: sorted.map((p, ix) => ({
          playerId: p.id,
          name: p.name,
          score: p.score,
          deltaText: pluralUnit(p.handsWon, 'hand'),
          detail: `${pluralUnit(p.hand.length, 'card')} left`,
          isWinner: ix === 0,
        })),
        highlights: [
          { label: 'Active Variant', value: st.config.mode === 'countdown_club' ? 'Countdown Club' : 'Classic' },
          { label: 'Turns Played', value: `${st.turnNumber}` },
        ],
      };
    }

    if (this.oldMaidState) {
      const st = this.oldMaidState;
      const sorted = [...st.players].sort((a, b) => b.score - a.score);
      return {
        gameId: 'old_maid',
        gameTitle: gDef.title,
        handNumber: st.handNumber,
        isMatchOver: st.phase === 'match_over',
        winnerId: sorted[0].id,
        winnerName: sorted[0].name,
        headline: st.headline,
        subheadline: st.detail,
        undosUsed: st.undosUsed,
        standings: sorted.map((p, ix) => ({
          playerId: p.id,
          name: p.name,
          score: p.score,
          deltaText: p.id === st.oldMaidLoserId ? 'Caught Q♠' : 'Safe!',
          detail: `${pluralUnit(p.pairsCount, 'pair')} discarded`,
          isWinner: ix === 0,
        })),
        highlights: [
          { label: 'Pairs Cleared', value: `${st.pairStacks.length}` },
          { label: 'Old Maid Holder', value: st.players.find((p) => p.id === st.oldMaidLoserId)?.name ?? 'None' },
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
        isMatchOver: st.phase === 'match_over',
        winnerId: sorted[0].id,
        winnerName: sorted[0].name,
        headline: st.headline,
        subheadline: st.detail,
        undosUsed: st.undosUsed,
        standings: sorted.map((p, ix) => ({
          playerId: p.id,
          name: p.name,
          score: p.score,
          deltaText: pluralUnit(p.ginsCount, 'Gin'),
          detail: `${pluralUnit(p.handsWon, 'hand')} • ${pluralUnit(p.undercutsCount, 'undercut')}`,
          isWinner: ix === 0,
        })),
        highlights: [
          { label: 'Showdown', value: st.showdown?.outcome.replace(/_/g, ' ').toUpperCase() ?? 'COMPLETE' },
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
      isMatchOver: st.phase === 'match_over',
      winnerId: sorted[0].id,
      winnerName: sorted[0].name,
      headline: st.headline,
      subheadline: st.detail,
      undosUsed: st.undosUsed,
      standings: sorted.map((p, ix) => ({
        playerId: p.id,
        name: p.name,
        score: p.totalScore,
        deltaText: `${p.handPoints >= 0 ? '+' : ''}${p.handPoints} hand`,
        detail: `${pluralUnit(p.tricksWonThisHand, 'trick')} • ${pluralUnit(p.moonsShot, 'Moon')}`,
        isWinner: ix === 0,
      })),
      highlights: [
        { label: 'Moon Shot', value: st.moonShooterId ? st.players.find((p) => p.id === st.moonShooterId)!.name : 'None' },
        { label: 'Pass Rotation', value: st.passDirection.toUpperCase() },
      ],
    };
  }
}
