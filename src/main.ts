import './styles/tokens.css';
import './styles/app.css';

import { createAudioEngine, type AudioEngine, type SeatCompass } from './audio';
import { DECKS_CATALOG, WORLDS_CATALOG, getGameDef, resolveDeckId } from './core/catalog';
import type {
  CameraMode,
  DeckId,
  GameId,
  MascotId,
  PokerTableDebugState,
  Suit,
  TableLayoutMode,
  WorldId,
} from './core/types';
import type {
  ClubTableConfig,
  CompletedTrickHold,
  DirectorGameplayBeat,
  HumanQuickReactionId,
  PartnerDecisionPosture,
  SelectedCardPreview,
  StructuredCoachHint,
} from './games/adapter';
import {
  MultiGameController,
  resolveSeatCompass,
  type StepExecutionResult,
} from './games/MultiGameController';
import { registerPwaServiceWorker } from './pwa/updater';
import type {
  HandCardScreenBound,
  TableStackScreenBound,
} from './scene/cards/CardInstancedPool';
import {
  createTableStage,
  type DirectorGameplayBeatType,
  type TableStage,
} from './scene/index';
import type { LobbyUtilityId } from './scene/lobby/DiegeticLobbyStage';
import type {
  CameraFocusState,
  KeyboardFocusCue,
  StagedHandCardSelection,
} from './scene/TableStage';
import type { DiegeticControlHit } from './scene/tables/TableRegistry';
import { loadCustomPhoto } from './storage/photoStore';
import {
  SAVE_STORAGE_KEY,
  getBanterFrequency,
  getFourColorSuitMode,
  getGamePaceMultiplier,
  getHandedness,
  getHighlightLegalMoves,
  getManualTableReplies,
  getPreferredSortMode,
  loadSaveState,
  recordHandCompletion,
  recordUniversalMatchCompletion,
  scaleMsByGamePace,
  updateGameplayOptions,
  updateSaveAudio,
  updateSaveProfile,
  type ExtendedSaveState,
  type GameplayOptions,
} from './storage/saveStore';
import {
  getVariantsForGame,
  renderParlorFolioModal,
  renderParlorTableChrome,
  renderPostHandParchmentLedger,
  renderPregameSetupModal,
  renderStartScreenHub,
  type FolioTabId,
  type ParlorTableChromeState,
  type PostHandLedgerHandle,
  type TableConsolePopoverId,
} from './ui';
import { syncLiveCameraProjectionChrome } from './ui/ParlorTableChrome';

type AppMode = 'lobby' | 'table';

const TABLE_PREFS_STORAGE_KEY = 'the_classics_table_prefs_v1';

interface SavedTablePrefs {
  worldId?: WorldId;
  deckId?: DeckId;
  opponents?: MascotId[];
  hasExplicitSortPref?: boolean;
  explicitAutoPond?: boolean;
}

function loadSavedTablePrefs(): SavedTablePrefs {
  try {
    const raw = globalThis.localStorage?.getItem(TABLE_PREFS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as SavedTablePrefs;
    const validWorld = WORLDS_CATALOG.some((w) => w.id === parsed.worldId)
      ? parsed.worldId
      : undefined;
    const validDeck = DECKS_CATALOG.some((d) => d.id === parsed.deckId)
      ? parsed.deckId
      : undefined;
    return {
      worldId: validWorld,
      deckId: validDeck,
      opponents: Array.isArray(parsed.opponents) ? parsed.opponents : undefined,
      hasExplicitSortPref: Boolean(parsed.hasExplicitSortPref),
      explicitAutoPond:
        typeof parsed.explicitAutoPond === 'boolean' ? parsed.explicitAutoPond : undefined,
    };
  } catch {
    return {};
  }
}

function saveTablePrefs(prefs: SavedTablePrefs): void {
  try {
    globalThis.localStorage?.setItem(TABLE_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore private-mode storage quota failures
  }
}

declare global {
  interface Window {
    __CLASSICS_APP__?: {
      startGame: (gameId: GameId, patch?: Partial<ClubTableConfig>) => Promise<void>;
      setWorldAndDeck: (worldId: WorldId, deckId: DeckId) => Promise<void>;
      returnToLobby: () => void;
      getVisualState: () => ReturnType<MultiGameController['getVisualState']> | null;
      openFolio: (tab: FolioTabId) => void;
      getProjectedTargets: () => Array<{ kind: string; id: string; x: number; y: number }>;
      getHandCardScreenBounds: () => HandCardScreenBound[];
      getTableStackScreenBounds: () => TableStackScreenBound[];
      getSceneVisibilitySnapshot: () => {
        seatBackCenter: boolean;
        seatBackLeft: boolean;
        seatBackRight: boolean;
        passEnvelopeVisible: boolean;
      };
      getBackdropState: () => { url: string; isFallback: boolean };
      getDecodedAudioBytes: () => number;
      getPartnerLineup: () => MascotId[];
      openPostHandPreview: () => void;
      reorderHandCard: (cardId: string, toIndex: number) => string[] | null;
      selectHandCard: (cardIdOrClickKey: string | null) => SelectedCardPreview | null;
      previewCardAction: (cardIdOrClickKey: string) => SelectedCardPreview | null;
      commitSelectedCard: () => Promise<void>;
      cycleHandSort: () => void;
      hastenCpuBeat: () => void;
      setCameraMode: (mode: CameraMode) => void;
      setTableLayoutMode: (mode: TableLayoutMode) => void;
      getTableLayoutMode: () => TableLayoutMode;
      getPokerTableDebugState: () => PokerTableDebugState;
      setCameraOrbitAndZoom: (yawRad: number, pitchRad: number, zoomFactor?: number) => void;
      resetCameraOrbitAndZoom: () => void;
      getCameraFocusState: () => CameraFocusState;
      focusSeat: (compass: SeatCompass | null) => void;
      setPartnerDebugExpression: (
        playerIdOrIndex: string | number,
        opts: {
          blink?: number | null;
          gaze?: [number, number] | null;
          posture?: PartnerDecisionPosture;
        },
      ) => void;
      triggerSlowPlayNeedle?: () => boolean;
    };
  }
}

const FALLBACK_LINEUP: readonly MascotId[] = [
  'barnaby',
  'vesper',
  'pip',
  'mochi',
  'aldous',
  'bramwell',
  'rocco',
  'clover',
];

function normalizePartnerLineup(
  incoming: readonly MascotId[],
  previous: readonly MascotId[] = [],
): [MascotId, MascotId, MascotId] {
  const out: MascotId[] = [];
  for (const m of [...incoming, ...previous, ...FALLBACK_LINEUP]) {
    if (!out.includes(m)) out.push(m);
    if (out.length === 3) break;
  }
  return out as [MascotId, MascotId, MascotId];
}

function estimateDealCascadeCount(gameId: GameId): number {
  switch (gameId) {
    case 'hearts':
      return 13;
    case 'gin_rummy':
      return 10;
    case 'old_maid':
      return 12;
    case 'crazy_eights':
      return 7;
    case 'classic_war':
      return 6;
    case 'go_fish':
    default:
      return 7;
  }
}

export interface ResolvedDirectorBeatDispatch {
  beatPayload: {
    type: DirectorGameplayBeatType;
    actorSeatOrId?: string;
    targetSeatOrId?: string;
    mascotId?: MascotId;
    intensity: number;
    isQueenCard?: boolean;
    allowCameraCue: boolean;
  };
  postExpressions: Array<{
    target: string;
    expr: 'shock_jolt' | 'smug_win' | 'busted_groan';
    ms: number;
  }>;
  postActions: Array<{
    target: string;
    action: 'toss_play';
    ms: number;
  }>;
}

export function resolveDirectorBeatDispatchPlan(
  beat: DirectorGameplayBeat,
  visualRivals: readonly { playerId: string }[],
): ResolvedDirectorBeatDispatch | null {
  let mappedType: DirectorGameplayBeatType | null = null;
  switch (beat.kind) {
    case 'hand_deal_shuffle':
    case 'rival_draw':
    case 'rival_play':
    case 'old_maid_hover_tell':
    case 'big_score_or_book':
    case 'caught_old_maid':
    case 'hearts_queen_drop':
    case 'gin_knock':
    case 'undercut':
    case 'shoot_the_moon':
    case 'hand_showdown_start':
    case 'match_win':
    case 'match_bust':
      mappedType = beat.kind;
      break;
    case 'war_tie_clash':
    case 'go_fish_wish':
      mappedType = 'big_score_or_book';
      break;
    case 'go_fish_refill':
      mappedType = beat.actorId && beat.actorId !== 'human' ? 'rival_draw' : null;
      break;
    case 'crazy_draw_chain':
      mappedType =
        beat.actorId && beat.actorId !== 'human' ? 'rival_play' : 'big_score_or_book';
      break;
  }
  if (!mappedType) return null;

  const numericIntensity =
    beat.intensity === 'subtle' ? 0.55 : beat.intensity === 'dramatic' ? 1.2 : 0.85;
  const rivalActorId =
    beat.actorId && beat.actorId !== 'human'
      ? beat.actorId
      : beat.actorCompass && beat.actorCompass !== 'south'
        ? beat.actorCompass
        : undefined;
  const rivalTargetId =
    beat.targetId && beat.targetId !== 'human'
      ? beat.targetId
      : beat.targetCompass && beat.targetCompass !== 'south'
        ? beat.targetCompass
        : undefined;

  // Resolve human-actor & multi-rival beats cleanly so LivingPartnerRig never skips valid rival reactions
  // or triggers inverted expressions (e.g. a dumper or CPU Moon shooter playing 'shock_jolt').
  let actorSeatOrId: string | undefined = rivalActorId ?? beat.actorCompass;
  let targetSeatOrId: string | undefined = rivalTargetId;
  const postExpressions: ResolvedDirectorBeatDispatch['postExpressions'] = [];
  const postActions: ResolvedDirectorBeatDispatch['postActions'] = [];

  if (mappedType === 'hand_deal_shuffle') {
    actorSeatOrId = undefined;
  } else if (mappedType === 'shoot_the_moon') {
    const rivalVictims = visualRivals.filter((r) => r.playerId !== beat.actorId);
    actorSeatOrId = rivalVictims[0]?.playerId;
    targetSeatOrId = rivalVictims[0]?.playerId;
    for (const rv of rivalVictims) {
      postExpressions.push({ target: rv.playerId, expr: 'shock_jolt', ms: 2200 });
    }
    if (rivalActorId) {
      postExpressions.push({ target: rivalActorId, expr: 'smug_win', ms: 2200 });
    }
  } else if (mappedType === 'hearts_queen_drop') {
    if (rivalTargetId) {
      actorSeatOrId = rivalTargetId;
      targetSeatOrId = rivalTargetId;
      if (rivalActorId && rivalActorId !== rivalTargetId) {
        postExpressions.push({ target: rivalActorId, expr: 'smug_win', ms: 1500 });
        postActions.push({ target: rivalActorId, action: 'toss_play', ms: 420 });
      }
    } else if (rivalActorId) {
      actorSeatOrId = rivalActorId;
      postExpressions.push({ target: rivalActorId, expr: 'smug_win', ms: 1600 });
    } else {
      actorSeatOrId = 'south';
      if (visualRivals.length > 0) {
        for (const rv of visualRivals) {
          postExpressions.push({ target: rv.playerId, expr: 'shock_jolt', ms: 1600 });
        }
      } else {
        postExpressions.push({ target: beat.mascotId ?? 'north', expr: 'shock_jolt', ms: 1600 });
      }
    }
  } else if (mappedType === 'undercut' && beat.targetId === 'human') {
    actorSeatOrId = 'south';
    postExpressions.push({ target: rivalActorId ?? beat.mascotId ?? 'north', expr: 'smug_win', ms: 1700 });
  } else if (mappedType === 'match_win' && beat.actorId === 'human') {
    actorSeatOrId = 'south';
    postExpressions.push({ target: beat.mascotId ?? 'north', expr: 'busted_groan', ms: 2400 });
  } else if (mappedType === 'match_bust' && beat.actorId && beat.actorId !== 'human') {
    actorSeatOrId = 'south';
    postExpressions.push({ target: rivalActorId ?? beat.mascotId ?? 'north', expr: 'smug_win', ms: 2400 });
  }

  return {
    beatPayload: {
      type: mappedType,
      actorSeatOrId,
      targetSeatOrId,
      mascotId: beat.mascotId,
      intensity: numericIntensity,
      isQueenCard: beat.cards?.some((c) => c.id === 'spades-12'),
      allowCameraCue: false,
    },
    postExpressions,
    postActions,
  };
}

export class ClassicsApp {
  private readonly appShell = document.getElementById('app') as HTMLElement;
  private readonly stageRoot = document.getElementById('stage-root') as HTMLElement;
  private readonly uiRoot = document.getElementById('ui-root') as HTMLElement;
  private readonly modalRoot = document.getElementById('modal-root') as HTMLElement;

  private save: ExtendedSaveState;
  private config: ClubTableConfig;
  private audioEngine: AudioEngine;
  private tableStage: TableStage;

  private mode: AppMode = 'lobby';
  private controller: MultiGameController | null = null;
  private stagedFolioConfig: ClubTableConfig | null = null;
  private partnerLineup: [MascotId, MascotId, MascotId] = ['barnaby', 'vesper', 'pip'];
  private hasExplicitPreferredSort = false;
  private explicitAutoPondPref?: boolean;
  private activeCpuBeatWakeup: (() => void) | null = null;
  private activeCpuBeatStartMs = 0;
  private postHandHandle: PostHandLedgerHandle | null = null;

  private stagedHandCard: StagedHandCardSelection | null = null;
  private hoveredHandCard: StagedHandCardSelection | null = null;
  private activePopover: TableConsolePopoverId = null;
  private activeStructuredHint: StructuredCoachHint | null = null;
  private lastCompletedTrickSnapshot: CompletedTrickHold | null = null;
  private lastHandledRejectionTs = 0;

  private isResolving = false;
  private cpuLoopActive = false;
  private cpuLoopOwnerToken = 0;
  private lastCpuProgressAtMs = 0;
  private cpuWatchdogTimer: ReturnType<typeof setTimeout> | null = null;
  private cpuAutoKickTimer: ReturnType<typeof setTimeout> | null = null;
  private isFolioOpen = false;
  private runToken = 0;
  private recordedHandKeys = new Set<string>();
  private customCardBackUrl?: string;
  private slowPlayNeedleTimer: ReturnType<typeof setTimeout> | null = null;
  private ephemeralChromeTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    this.save = loadSaveState();
    const prefs = loadSavedTablePrefs();
    if (prefs.opponents && prefs.opponents.length > 0) {
      this.partnerLineup = normalizePartnerLineup(prefs.opponents);
    }
    this.hasExplicitPreferredSort = Boolean(prefs.hasExplicitSortPref);
    this.explicitAutoPondPref = prefs.explicitAutoPond;

    // Check if localStorage already contained an explicit preferredSortMode from saveStore
    try {
      const rawSave = globalThis.localStorage?.getItem(SAVE_STORAGE_KEY);
      if (rawSave && rawSave.includes('"preferredSortMode"')) {
        // Keep user's explicit sort preference if they set it previously
      }
    } catch {
      // Ignore storage access errors
    }

    const defaultDeck: DeckId =
      prefs.deckId ??
      (getFourColorSuitMode(this.save) ? 'tudor_tournament' : 'hoyle_heritage');

    this.config = {
      gameId: 'go_fish',
      variantId: 'classic',
      playerCount: 2,
      opponents: [...this.partnerLineup],
      difficulty: 'club',
      targetMode: 'standard',
      worldId: prefs.worldId ?? 'park_bench',
      deckId: defaultDeck,
      jumboIndex: this.save.profile.jumboIndex,
      // Default to tactile manual Pond picking in live play unless player explicitly enabled Auto-Draw Pond!
      autoPond: this.explicitAutoPondPref ?? false,
      interactiveTableMode: getManualTableReplies(this.save),
    };
    this.audioEngine = createAudioEngine(this.save.audio);
    this.tableStage = createTableStage();
  }

  public async init(): Promise<void> {
    this.syncShellAttributes();
    registerPwaServiceWorker();

    this.customCardBackUrl = await loadCustomPhoto('card_back');

    await this.tableStage.init(
      this.stageRoot,
      this.config.worldId,
      this.config.deckId,
      {
        onLobbySelectGame: (gameId: GameId) => {
          void this.audioEngine.play('leather_box_open');
          void this.startGameById(gameId);
        },
        onLobbyOpenUtility: (utilityId: LobbyUtilityId) => {
          void this.audioEngine.play('ui_click');
          const tabMap: Record<LobbyUtilityId, FolioTabId> = {
            worlds: 'worlds_decks',
            partners: 'partners',
            rules_daily: 'rules_daily',
            audio: 'audio',
          };
          this.openParlorFolio(tabMap[utilityId]);
        },
        onHandCardClick: (clickKey: string) =>
          void this.handleUserResult(this.controller?.handleHandCardClick(clickKey) ?? null),
        onHandCardPlayCommit: (cardId: string) =>
          void this.handleUserResult(this.commitHandCardImmediate(cardId)),
        onPairOrSlamHandCards: (cardIdA, cardIdB, rank) => {
          if (!this.controller) return;
          if (this.config.gameId === 'old_maid') {
            void this.handleUserResult(this.controller.handleLayOldMaidPairs(cardIdA, cardIdB));
          } else if (this.config.gameId === 'go_fish') {
            void this.handleUserResult(this.controller.handleGoFishSlamMeld(rank));
          }
        },
        onStagedHandCardChange: (staged) => {
          this.stagedHandCard = staged;
          if (this.controller) {
            this.controller.selectHandCard(staged ? staged.cardId : null);
          }
          if (this.mode === 'table' && this.controller) {
            const vis = this.controller.getVisualState();
            this.tableStage.syncVisualState(vis);
            this.renderTableChromeOnly(vis);
          }
        },
        onHoverHandCardChange: (hovered) => {
          this.hoveredHandCard = hovered;
          if (this.mode === 'table' && this.controller) {
            this.renderTableChromeOnly(this.controller.getVisualState());
          }
        },
        onHandOrderChange: (orderedCardIds) => {
          if (!this.controller) return;
          this.controller.setCustomHandOrder(orderedCardIds);
          if (this.mode === 'table') {
            this.renderScreen();
          }
        },
        onHandReorderSlide: () => {
          void this.audioEngine.playSeatedCardAction('slide', 'south');
        },
        onHandCardDropOnRival: (clickKey: string, rivalPlayerId: string) => {
          this.handleGoFishDragAsk(clickKey, rivalPlayerId);
        },
        onHandCardDropOnKnock: (clickKey: string) => {
          void this.handleUserResult(this.controller?.handleKnockWithCard(clickKey) ?? null);
        },
        onRivalSeatClick: (playerId: string) =>
          void this.handleUserResult(this.controller?.handleRivalSeatClick(playerId) ?? null),
        onRivalBlindSlotClick: (rivalId: string, slotIndex: number, insertSlot?: number) =>
          void this.handleUserResult(
            this.controller?.handleRivalBlindSlotClick(rivalId, slotIndex, insertSlot) ?? null,
          ),
        onPondClick: (pondSlot?: number, insertSlot?: number) =>
          void this.handleUserResult(
            this.controller?.handlePondClick(pondSlot, insertSlot) ?? null,
          ),
        onCenterCardClick: (actionId: string, insertSlot?: number) =>
          void this.handleUserResult(
            this.controller?.handleCenterCardClick(actionId, insertSlot) ?? null,
          ),
        onTableStackClick: (actionId: string) => {
          if (actionId.startsWith('inspect:')) {
            this.handleTogglePairsPopover();
            return;
          }
          void this.handleUserResult(this.controller?.handleTableStackClick(actionId) ?? null);
        },
        onWildSuitClick: (suit: Suit) =>
          void this.handleUserResult(this.controller?.handleWildSuitClick(suit) ?? null),
        onPassEnvelopeClick: () =>
          void this.handleUserResult(this.controller?.handlePassEnvelopeClick() ?? null),
        onDiegeticControlClick: (control: DiegeticControlHit) =>
          this.handleDiegeticControl(control),
        onBaizeTapDuringCpuTurn: () => {
          this.hastenActiveCpuBeat();
          if (
            this.mode === 'table' &&
            !this.isFolioOpen &&
            !this.cpuLoopActive &&
            !this.isResolving &&
            this.controller?.isCpuTurn()
          ) {
            void this.driveCpuTurnsIfNeeded(this.runToken);
          }
        },
      },
    );

    this.tableStage.setQualityTier(this.save.profile.qualityTier);
    this.tableStage.setCameraMode(this.save.profile.cameraMode);
    this.tableStage.setLayoutMode(this.save.profile.layoutMode ?? 'L3');
    this.tableStage.setDimUnplayableCards(getHighlightLegalMoves(this.save));
    this.tableStage.setOnCameraProjectionChange(() => {
      if (this.mode === 'table' && this.controller && !this.isFolioOpen) {
        this.syncLiveCameraChrome(this.controller.getVisualState());
      }
    });
    await this.tableStage.applyTheme({
      worldId: this.config.worldId,
      deckId: this.config.deckId,
      jumboIndex: this.config.jumboIndex,
      partnerPreviewId: this.partnerLineup[0],
      customBackDataUrl: this.customCardBackUrl,
      equippedTrimId: this.save.profile.equippedTrimId,
    });

    void this.audioEngine.setWorld(this.config.worldId);
    void this.audioEngine.preloadCore();

    this.bindGlobalEvents();
    this.installWindowDebugApi();
    this.renderScreen();
    if (
      this.mode === 'table' &&
      !this.isFolioOpen &&
      !this.cpuLoopActive &&
      !this.isResolving &&
      this.controller?.isCpuTurn()
    ) {
      void this.driveCpuTurnsIfNeeded(this.runToken);
    }
  }

  private persistTablePreferences(): void {
    saveTablePrefs({
      worldId: this.config.worldId,
      deckId: this.config.deckId,
      opponents: [...this.partnerLineup],
      hasExplicitSortPref: this.hasExplicitPreferredSort,
      explicitAutoPond: this.explicitAutoPondPref,
    });
  }

  private commitHandCardImmediate(cardIdOrClickKey: string): StepExecutionResult | null {
    if (!this.controller) return null;
    return this.controller.directPlayOrAskHandCard(cardIdOrClickKey);
  }

  private flushInterruptedTableHolds(): void {
    if (!this.controller) return;
    const hold = this.controller.getCompletedTrickHold();
    if (hold) {
      this.lastCompletedTrickSnapshot = hold;
      this.controller.clearCompletedTrickHold();
    }
    const warStage = this.controller.getWarTieStage();
    if (warStage?.active) {
      if (warStage.stage === 'war_resolved') {
        this.controller.clearWarTieStage();
      } else {
        let safety = 0;
        while (safety < 6) {
          safety += 1;
          const cur = this.controller.getWarTieStage();
          if (!cur || cur.stage === 'awaiting_champion' || cur.stage === 'war_resolved') break;
          this.controller.advanceWarTieStage();
        }
      }
    }
  }

  private handleGoFishDragAsk(clickKey: string, rivalPlayerId: string): void {
    if (!this.controller || this.config.gameId !== 'go_fish') {
      void this.handleUserResult(this.controller?.handleRivalSeatClick(rivalPlayerId) ?? null);
      return;
    }
    const vis = this.controller.getVisualState();
    const draggedEntry = vis.humanHand.find(
      (h) => h.clickKey === clickKey || h.card.id === clickKey,
    );
    if (draggedEntry) {
      // Select dragged card/rank cleanly without prematurely firing ask against old target!
      this.controller.selectHandCard(draggedEntry.card.id);
    }
    void this.handleUserResult(this.controller.handleRivalSeatClick(rivalPlayerId));
  }

  private installWindowDebugApi(): void {
    window.__CLASSICS_APP__ = {
      startGame: async (gameId: GameId, patch?: Partial<ClubTableConfig>) => {
        await this.startGameById(gameId, patch);
      },
      setWorldAndDeck: async (worldId: WorldId, deckId: DeckId) => {
        this.config = { ...this.config, worldId, deckId };
        this.persistTablePreferences();
        this.controller?.updateThemePreferences({ worldId, deckId });
        void this.audioEngine.setWorld(worldId);
        await this.tableStage.applyTheme({
          worldId,
          deckId,
          jumboIndex: this.config.jumboIndex,
          partnerPreviewId: this.config.opponents[0],
          customBackDataUrl: this.customCardBackUrl,
          equippedTrimId: this.save.profile.equippedTrimId,
        });
        this.renderScreen();
      },
      returnToLobby: () => this.returnToLobby(),
      getVisualState: () => (this.controller ? this.controller.getVisualState() : null),
      openFolio: (tab: FolioTabId) => this.openParlorFolio(tab),
      getProjectedTargets: () => this.tableStage.getProjectedTargets(),
      getHandCardScreenBounds: (): HandCardScreenBound[] =>
        this.tableStage.getHandCardScreenBounds(),
      getTableStackScreenBounds: (): TableStackScreenBound[] =>
        this.tableStage.getTableStackScreenBounds(),
      getSceneVisibilitySnapshot: () => this.tableStage.getSceneVisibilitySnapshot(),
      getBackdropState: () => this.tableStage.getBackdropState(),
      getDecodedAudioBytes: () => this.audioEngine.getDecodedPcmBytes(),
      getPartnerLineup: () => [...this.partnerLineup],
      openPostHandPreview: (forceCompleted?: boolean) =>
        this.openPostHandCeremony({ forceCompleted }),
      reorderHandCard: (cardId: string, toIndex: number) => {
        if (!this.controller) return null;
        const next = this.controller.reorderHandCard(cardId, toIndex);
        this.tableStage.setCustomHandOrder(next);
        this.renderScreen();
        return next;
      },
      selectHandCard: (cardIdOrClickKey: string | null) => {
        if (!this.controller) return null;
        const preview = this.controller.selectHandCard(cardIdOrClickKey);
        this.renderScreen();
        return preview;
      },
      previewCardAction: (cardIdOrClickKey: string) =>
        this.controller ? this.controller.previewCardAction(cardIdOrClickKey) : null,
      commitSelectedCard: async () => {
        await this.handleUserResult(this.controller?.commitSelectedCard() ?? null);
      },
      cycleHandSort: () => this.handleCycleSort(),
      hastenCpuBeat: () => this.hastenActiveCpuBeat(),
      setCameraMode: (mode: CameraMode) => {
        this.handleUpdateProfile({ cameraMode: mode });
        if (this.mode === 'table') this.renderScreen();
      },
      setTableLayoutMode: (mode: TableLayoutMode) => {
        this.tableStage.setTableLayoutMode(mode);
        if (this.mode === 'table' && this.controller) {
          this.syncLiveCameraChrome(this.controller.getVisualState());
        }
      },
      getTableLayoutMode: () => this.tableStage.getTableLayoutMode(),
      getPokerTableDebugState: () => this.tableStage.getPokerTableDebugState(),
      setCameraOrbitAndZoom: (yawRad: number, pitchRad: number, zoomFactor?: number) => {
        this.tableStage.setCameraOrbitAndZoom(yawRad, pitchRad, zoomFactor);
        if (this.mode === 'table' && this.controller) {
          this.syncLiveCameraChrome(this.controller.getVisualState());
        }
      },
      resetCameraOrbitAndZoom: () => {
        this.tableStage.resetCameraOrbitAndZoom();
        if (this.mode === 'table' && this.controller) {
          this.syncLiveCameraChrome(this.controller.getVisualState());
        }
      },
      getCameraFocusState: () => this.tableStage.getCameraFocusState(),
      focusSeat: (compass: SeatCompass | null) => {
        this.tableStage.focusSeatCompass(compass);
        if (this.mode === 'table' && this.controller) {
          this.syncLiveCameraChrome(this.controller.getVisualState());
        }
      },
      setPartnerDebugExpression: (
        playerIdOrIndex: string | number,
        opts: {
          blink?: number | null;
          gaze?: [number, number] | null;
          posture?: PartnerDecisionPosture;
        },
      ) => {
        this.tableStage.setPartnerDebugExpression(playerIdOrIndex, opts);
        if (opts.posture && this.controller) {
          const vis = this.controller.getVisualState();
          const rv =
            typeof playerIdOrIndex === 'number'
              ? vis.rivals[playerIdOrIndex]
              : vis.rivals.find(
                  (r) => r.playerId === playerIdOrIndex || r.mascotId === playerIdOrIndex,
                );
          if (rv) {
            this.controller.triggerPartnerReaction(rv.playerId, opts.posture, 3600);
            this.tableStage.syncVisualState(this.controller.getVisualState());
          }
        }
      },
      triggerSlowPlayNeedle: () => {
        if (!this.controller || this.mode !== 'table') return false;
        const fired = this.controller.triggerSlowPlayNeedle();
        if (fired) {
          const nextVis = this.controller.getVisualState();
          this.tableStage.syncVisualState(nextVis);
          this.renderTableChromeOnly(nextVis);
          this.armEphemeralChromeTimer(nextVis);
        }
        return fired;
      },
    };
  }

  private syncShellAttributes(): void {
    this.appShell.dataset.mode = this.mode;
    this.appShell.dataset.handed = getHandedness(this.save);
    this.appShell.dataset.game = this.config.gameId;
  }

  private bindGlobalEvents(): void {
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (this.modalRoot.classList.contains('is-open')) {
          if (this.postHandHandle && !this.isFolioOpen) {
            this.postHandHandle.toggleInspectTable();
            return;
          }
          const closingFolio = this.isFolioOpen;
          this.isFolioOpen = false;
          this.stagedFolioConfig = null;
          this.modalRoot.classList.remove('is-open', 'is-inspecting');
          this.modalRoot.innerHTML = '';
          if (closingFolio) {
            this.flushInterruptedTableHolds();
          }
          this.renderScreen();
          if (closingFolio && this.mode === 'table' && this.controller) {
            if (this.controller.isRoundOrMatchOver()) {
              this.openPostHandCeremony();
            } else if (!this.cpuLoopActive && !this.isResolving && this.controller.isCpuTurn()) {
              void this.driveCpuTurnsIfNeeded(this.runToken);
            }
          }
          return;
        }
        if (this.activePopover !== null) {
          this.activePopover = null;
          this.renderScreen();
          return;
        }
      }
      if (this.mode !== 'table' || !this.controller) return;
      if (this.modalRoot.classList.contains('is-open')) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      const key = e.key.toLowerCase();
      if (key === 'u') {
        this.handleUndo();
        return;
      }
      if (this.isResolving) return;
      if (key === 'h') {
        this.handleToggleHintPopover();
      } else if (key === 'p') {
        this.handleTogglePairsPopover();
      } else if (key === 's') {
        this.handleCycleSort();
      } else if (key === 'c' || key === 'v') {
        const nextMode = this.tableStage.cycleCameraMode();
        this.handleUpdateProfile({ cameraMode: nextMode });
        if (this.mode === 'table') this.renderScreen();
      }
    });

    document.addEventListener('visibilitychange', () => {
      if (
        !document.hidden &&
        this.mode === 'table' &&
        !this.isFolioOpen &&
        this.controller?.isCpuTurn()
      ) {
        if ((this.cpuLoopActive || this.isResolving) && this.activeCpuBeatWakeup) {
          const elapsed = performance.now() - this.activeCpuBeatStartMs;
          if (elapsed > 2200) {
            const wake = this.activeCpuBeatWakeup;
            this.activeCpuBeatWakeup = null;
            wake();
          }
        } else if (!this.cpuLoopActive && !this.isResolving) {
          void this.driveCpuTurnsIfNeeded(this.runToken);
        }
      }
    });
  }

  private handleDiegeticControl(control: DiegeticControlHit): void {
    if (control === 'scorepad') {
      this.handleToggleLogPopover();
    } else if (control === 'eraser_undo') {
      this.handleUndo();
    } else if (control === 'brass_loupe') {
      this.handleToggleHintPopover();
    } else if (control === 'hook_coin') {
      void this.handleUserResult(this.controller?.handlePrimaryCoinClick() ?? null);
    }
  }

  private handleCycleSort(): void {
    if (!this.controller || this.isResolving) return;
    this.tableStage.setCustomHandOrder(null);
    this.controller.cycleHandSort();
    void this.audioEngine.playSeatedCardAction('slide', 'south');
    this.renderScreen();
    if (
      this.mode === 'table' &&
      !this.isFolioOpen &&
      !this.cpuLoopActive &&
      !this.isResolving &&
      this.controller?.isCpuTurn()
    ) {
      void this.driveCpuTurnsIfNeeded(this.runToken);
    }
  }

  private handleUndo(): void {
    if (!this.controller || !this.controller.canUndo()) return;
    this.runToken += 1;
    this.cancelActiveCpuLoopAndDeliberation();
    this.activePopover = null;
    this.stagedHandCard = null;
    this.hoveredHandCard = null;
    this.tableStage.clearStagedHandCard();
    void this.audioEngine.play('eraser_undo');
    this.tableStage.setDiegeticCoachHint(null);
    this.controller.undo();
    this.renderScreen();
    void this.driveCpuTurnsIfNeeded(this.runToken);
  }

  private handleToggleHintPopover(): void {
    if (!this.controller || this.isResolving) return;
    if (this.activePopover === 'hint') {
      this.activePopover = null;
      this.renderScreen();
      return;
    }
    if (this.stagedHandCard) {
      this.stagedHandCard = null;
      this.tableStage.clearStagedHandCard();
      this.controller.selectHandCard(null);
    }
    this.hoveredHandCard = null;
    const structured = this.controller.requestStructuredHint();
    this.activeStructuredHint = structured;
    this.activePopover = 'hint';
    void this.audioEngine.play('loupe_chime');
    this.renderScreen();
    if (
      this.mode === 'table' &&
      !this.isFolioOpen &&
      !this.cpuLoopActive &&
      !this.isResolving &&
      this.controller?.isCpuTurn()
    ) {
      void this.driveCpuTurnsIfNeeded(this.runToken);
    }
  }

  private handleToggleLogPopover(): void {
    if (!this.controller) return;
    if (this.activePopover === 'log') {
      this.activePopover = null;
    } else {
      this.activePopover = 'log';
      void this.audioEngine.play('scorepad_pencil');
    }
    this.renderScreen();
    if (
      this.mode === 'table' &&
      !this.isFolioOpen &&
      !this.cpuLoopActive &&
      !this.isResolving &&
      this.controller?.isCpuTurn()
    ) {
      void this.driveCpuTurnsIfNeeded(this.runToken);
    }
  }

  private handleTogglePairsPopover(): void {
    if (!this.controller) return;
    if (this.activePopover === 'pairs') {
      this.activePopover = null;
    } else {
      this.activePopover = 'pairs';
      void this.audioEngine.play('scorepad_pencil');
    }
    this.renderScreen();
    if (
      this.mode === 'table' &&
      !this.isFolioOpen &&
      !this.cpuLoopActive &&
      !this.isResolving &&
      this.controller?.isCpuTurn()
    ) {
      void this.driveCpuTurnsIfNeeded(this.runToken);
    }
  }

  private async startGameById(
    gameId: GameId,
    override?: Partial<ClubTableConfig>,
  ): Promise<void> {
    const def = getGameDef(gameId);
    const variants = getVariantsForGame(gameId);
    const defaultVariant = variants[0].id;
    const validCurrent =
      gameId === this.config.gameId && variants.some((v) => v.id === this.config.variantId)
        ? this.config.variantId
        : defaultVariant;
    const nextCount = def.supportedPlayerCounts.includes(this.config.playerCount)
      ? this.config.playerCount
      : def.supportedPlayerCounts[0];

    const merged: ClubTableConfig = {
      ...this.config,
      gameId,
      variantId: validCurrent,
      playerCount: nextCount,
      isDailyChallenge: false,
      seed: undefined,
      ...override,
    };

    if (this.mode === 'lobby') {
      await this.tableStage.triggerLobbyDealFlight(gameId);
    }
    await this.startMatch(merged);
  }

  private async startMatch(matchConfig: ClubTableConfig): Promise<void> {
    this.runToken += 1;
    const token = this.runToken;
    this.cancelActiveCpuLoopAndDeliberation();
    this.isFolioOpen = false;
    this.postHandHandle = null;
    this.stagedFolioConfig = null;
    this.stagedHandCard = null;
    this.hoveredHandCard = null;
    this.activePopover = null;
    this.activeStructuredHint = null;
    this.lastCompletedTrickSnapshot = null;
    this.modalRoot.classList.remove('is-open', 'is-inspecting');
    this.modalRoot.innerHTML = '';
    this.tableStage.setDiegeticCoachHint(null);
    this.tableStage.setKeyboardFocusCue(null);
    this.tableStage.setCustomHandOrder(null);
    this.tableStage.clearStagedHandCard();

    if (!matchConfig.isDailyChallenge) {
      this.partnerLineup = normalizePartnerLineup(matchConfig.opponents, this.partnerLineup);
    }
    const rosterForConfig = matchConfig.isDailyChallenge
      ? [...matchConfig.opponents]
      : [...this.partnerLineup];

    this.config = {
      ...matchConfig,
      opponents: rosterForConfig,
      interactiveTableMode:
        matchConfig.interactiveTableMode ?? getManualTableReplies(this.save),
    };
    this.persistTablePreferences();
    this.mode = 'table';
    this.recordedHandKeys.clear();
    this.controller = new MultiGameController(this.config, this.save.profile.playerName);
    this.controller.setBanterFrequency(getBanterFrequency(this.save));
    this.controller.setHighlightLegalMoves(getHighlightLegalMoves(this.save));
    if (this.hasExplicitPreferredSort) {
      this.controller.setHandSortMode(getPreferredSortMode(this.save));
    }

    this.tableStage.setLobbyMode(false);
    this.tableStage.setDimUnplayableCards(getHighlightLegalMoves(this.save));
    await this.tableStage.applyTheme({
      worldId: this.config.worldId,
      deckId: this.config.deckId,
      jumboIndex: this.config.jumboIndex,
      partnerPreviewId: this.partnerLineup[0],
      customBackDataUrl: this.customCardBackUrl,
      equippedTrimId: this.save.profile.equippedTrimId,
    });
    await this.audioEngine.setWorld(this.config.worldId);
    void this.audioEngine.playDealCascade(
      estimateDealCascadeCount(this.config.gameId),
      scaleMsByGamePace(46, this.save),
    );

    if (token !== this.runToken) return;
    const openingRes = this.controller.triggerOpeningDealBeat();
    const cpuOpensFirst = this.controller.isCpuTurn();
    if (cpuOpensFirst) {
      this.isResolving = true;
    }
    try {
      this.renderScreen();
      this.dispatchDirectorBeats(openingRes.directorBeats);
      for (const ev of openingRes.audioEvents) {
        if (ev === 'card_riffle') continue;
        void this.audioEngine.play(ev);
      }
      const openingFlights = openingRes.flights ?? this.controller.getOpeningDealFlights();
      const paceMult = getGamePaceMultiplier(this.save);
      for (const df of openingFlights) {
        this.tableStage.triggerCardFlightSpec(df, paceMult);
      }
      this.renderScreen();
      requestAnimationFrame(() => {
        if (token === this.runToken && this.mode === 'table' && this.controller && !this.isFolioOpen) {
          this.syncLiveCameraChrome(this.controller.getVisualState());
        }
      });
      if (cpuOpensFirst && this.controller.isCpuTurn()) {
        await this.awaitCpuBeat(scaleMsByGamePace(520, this.save), token);
      }
    } finally {
      if (cpuOpensFirst && token === this.runToken) {
        this.isResolving = false;
      }
    }
    if (token !== this.runToken) return;
    await this.driveCpuTurnsIfNeeded(token);
  }

  private clearSlowPlayNeedleTimer(): void {
    if (this.slowPlayNeedleTimer !== null) {
      clearTimeout(this.slowPlayNeedleTimer);
      this.slowPlayNeedleTimer = null;
    }
  }

  private clearEphemeralChromeTimer(): void {
    if (this.ephemeralChromeTimer !== null) {
      clearTimeout(this.ephemeralChromeTimer);
      this.ephemeralChromeTimer = null;
    }
  }

  private armEphemeralChromeTimer(visual: ReturnType<MultiGameController['getVisualState']>): void {
    this.clearEphemeralChromeTimer();
    const hasEphemeral =
      Boolean(visual.activeSpotlightReveal) ||
      visual.rivals.some((r) => Boolean(r.speechSlip?.headline));
    if (!hasEphemeral || this.mode !== 'table') return;
    const armedToken = this.runToken;
    const delayMs = this.controller?.getNextEphemeralExpiryDelayMs?.() ?? 2600;
    this.ephemeralChromeTimer = setTimeout(() => {
      this.ephemeralChromeTimer = null;
      if (armedToken !== this.runToken || this.mode !== 'table' || !this.controller || this.isFolioOpen) {
        return;
      }
      const nextVis = this.controller.getVisualState();
      this.tableStage.syncVisualState(nextVis);
      this.renderTableChromeOnly(nextVis);
      this.armEphemeralChromeTimer(nextVis);
    }, delayMs);
  }

  private armSlowPlayNeedleTimer(): void {
    this.clearSlowPlayNeedleTimer();
    if (
      this.mode !== 'table' ||
      !this.controller ||
      this.isFolioOpen ||
      this.activePopover !== null ||
      this.isResolving ||
      this.controller.isRoundOrMatchOver() ||
      this.controller.isCpuTurn()
    ) {
      return;
    }
    const armedToken = this.runToken;
    const armedWallClock = performance.now();
    this.slowPlayNeedleTimer = setTimeout(() => {
      this.slowPlayNeedleTimer = null;
      // Guard against synthetic fast-timer harnesses: require real >= 8s wall-clock idle time!
      if (performance.now() - armedWallClock < 8000) return;
      if (
        armedToken !== this.runToken ||
        this.mode !== 'table' ||
        !this.controller ||
        this.isFolioOpen ||
        this.activePopover !== null ||
        this.isResolving ||
        this.controller.isRoundOrMatchOver() ||
        this.controller.isCpuTurn()
      ) {
        return;
      }
      if (this.controller.triggerSlowPlayNeedle()) {
        this.renderScreen();
      }
    }, 12500);
  }

  private clearCpuWatchdogTimer(): void {
    if (this.cpuWatchdogTimer !== null) {
      clearTimeout(this.cpuWatchdogTimer);
      this.cpuWatchdogTimer = null;
    }
    if (this.cpuAutoKickTimer !== null) {
      clearTimeout(this.cpuAutoKickTimer);
      this.cpuAutoKickTimer = null;
    }
  }

  private cancelActiveCpuLoopAndDeliberation(): void {
    this.clearCpuWatchdogTimer();
    this.cpuLoopActive = false;
    this.cpuLoopOwnerToken = 0;
    this.isResolving = false;
    this.lastCpuProgressAtMs = 0;
    if (this.activeCpuBeatWakeup) {
      const wake = this.activeCpuBeatWakeup;
      this.activeCpuBeatWakeup = null;
      wake();
    }
    this.controller?.setCpuDeliberationState(null);
    this.controller?.setOldMaidProwlSlot(null);
  }

  private markCpuLoopProgress(): void {
    this.lastCpuProgressAtMs = performance.now();
    this.armCpuTurnWatchdog();
  }

  private armCpuTurnWatchdog(): void {
    this.clearCpuWatchdogTimer();
    if (
      this.mode !== 'table' ||
      this.isFolioOpen ||
      !this.controller ||
      this.controller.isRoundOrMatchOver() ||
      !this.controller.isCpuTurn()
    ) {
      this.lastCpuProgressAtMs = 0;
      return;
    }
    const armedToken = this.runToken;
    if (!this.cpuLoopActive && !this.isResolving) {
      this.cpuAutoKickTimer = setTimeout(() => {
        this.cpuAutoKickTimer = null;
        if (
          armedToken === this.runToken &&
          this.mode === 'table' &&
          !this.isFolioOpen &&
          !this.cpuLoopActive &&
          !this.isResolving &&
          this.controller?.isCpuTurn()
        ) {
          void this.driveCpuTurnsIfNeeded(this.runToken);
        }
      }, 45);
    }
    if (this.lastCpuProgressAtMs <= 0) {
      this.lastCpuProgressAtMs = performance.now();
    }
    this.cpuWatchdogTimer = setTimeout(() => {
      this.cpuWatchdogTimer = null;
      if (
        armedToken !== this.runToken ||
        this.mode !== 'table' ||
        this.isFolioOpen ||
        !this.controller ||
        this.controller.isRoundOrMatchOver() ||
        !this.controller.isCpuTurn()
      ) {
        return;
      }
      const idleMs = performance.now() - this.lastCpuProgressAtMs;
      if (idleMs < 3100) {
        this.armCpuTurnWatchdog();
        return;
      }
      if ((this.cpuLoopActive || this.isResolving) && this.activeCpuBeatWakeup) {
        const wake = this.activeCpuBeatWakeup;
        this.activeCpuBeatWakeup = null;
        this.lastCpuProgressAtMs = performance.now();
        wake();
        this.armCpuTurnWatchdog();
        return;
      }
      console.warn('[ClassicsApp] CPU turn watchdog triggered — forcing safe turn completion.');
      this.runToken += 1;
      const recoveryToken = this.runToken;
      this.cancelActiveCpuLoopAndDeliberation();
      const cpuCompass = this.resolveActiveCpuCompass();
      const recovered = this.controller.recoverStuckCpuTurnFallback();
      if (recovered.completedTrickHold) {
        this.isResolving = true;
      }
      this.playStepAudioAndFlight(recovered, cpuCompass);
      this.dispatchDirectorBeats(recovered.directorBeats);
      this.renderScreen();
      void (async () => {
        try {
          if (recovered.completedTrickHold) {
            await this.resolveCompletedTrickHoldIfNeeded(recovered, recoveryToken);
          }
        } finally {
          if (recovered.completedTrickHold && recoveryToken === this.runToken) {
            this.isResolving = false;
          }
        }
        if (recoveryToken !== this.runToken || !this.controller || this.isFolioOpen) return;
        if (this.controller.isRoundOrMatchOver()) {
          this.openPostHandCeremony();
        } else if (this.controller.isCpuTurn()) {
          await this.driveCpuTurnsIfNeeded(recoveryToken);
        }
      })();
    }, 3400);
  }

  private returnToLobby(): void {
    this.clearSlowPlayNeedleTimer();
    this.clearEphemeralChromeTimer();
    this.runToken += 1;
    this.cancelActiveCpuLoopAndDeliberation();
    this.config = {
      ...this.config,
      seed: undefined,
      isDailyChallenge: false,
    };
    this.isFolioOpen = false;
    this.postHandHandle = null;
    this.stagedFolioConfig = null;
    this.stagedHandCard = null;
    this.hoveredHandCard = null;
    this.activePopover = null;
    this.activeStructuredHint = null;
    this.lastCompletedTrickSnapshot = null;
    this.controller = null;
    this.mode = 'lobby';
    this.modalRoot.classList.remove('is-open', 'is-inspecting');
    this.modalRoot.innerHTML = '';
    this.tableStage.setDiegeticCoachHint(null);
    this.tableStage.setKeyboardFocusCue(null);
    this.tableStage.setLobbyMode(true);
    this.renderScreen();
  }

  private handleRejectionIfAny(): void {
    if (!this.controller) return;
    const rej = this.controller.getLastRejection();
    if (!rej) return;
    if (rej.cardId) {
      this.stagedHandCard = null;
      this.hoveredHandCard = null;
      this.tableStage.clearStagedHandCard();
    }
    if (rej.timestamp !== this.lastHandledRejectionTs) {
      this.lastHandledRejectionTs = rej.timestamp;
      void this.audioEngine.playInvalidTapReject();
      if (rej.cardId) {
        this.tableStage.triggerCardRejectShake(rej.cardId);
      }
    }
    this.renderScreen();
    if (
      this.mode === 'table' &&
      !this.isFolioOpen &&
      !this.cpuLoopActive &&
      !this.isResolving &&
      this.controller?.isCpuTurn()
    ) {
      void this.driveCpuTurnsIfNeeded(this.runToken);
    }
  }

  private async resolveCompletedTrickHoldIfNeeded(
    res: StepExecutionResult,
    token: number,
  ): Promise<void> {
    const hold = res.completedTrickHold;
    if (!hold || !this.controller) return;

    this.lastCompletedTrickSnapshot = hold;
    this.renderScreen();

    if (hold.hasQueenOfSpades) {
      void this.audioEngine.playShowdownStinger('queen_spades');
    }

    const dwellMs = scaleMsByGamePace(700, this.save);
    this.isResolving = true;
    await this.delay(dwellMs);
    if (!this.controller || token !== this.runToken || this.isFolioOpen) return;

    const sweepMs = Math.max(200, scaleMsByGamePace(400, this.save));
    this.tableStage.triggerTrickSweepToSeat(hold.cardIds, hold.winnerCompass, sweepMs);
    void this.audioEngine.playSeatedCardAction('sweep', hold.winnerCompass);
    this.controller.clearCompletedTrickHold();
    this.renderScreen();

    await this.delay(Math.max(140, scaleMsByGamePace(220, this.save)));
  }

  private async resolveWarTieStageIfNeeded(
    res: StepExecutionResult,
    token: number,
  ): Promise<void> {
    const initial = res.warTieStage;
    if (!initial || !initial.active || !this.controller) return;

    if (initial.stage === 'tie_clash') {
      this.isResolving = true;
      let safety = 0;
      while (
        safety < 6 &&
        this.controller &&
        token === this.runToken &&
        !this.isFolioOpen
      ) {
        safety += 1;
        const cur = this.controller.getWarTieStage();
        if (
          !cur ||
          !cur.active ||
          cur.stage === 'awaiting_champion' ||
          cur.stage === 'war_resolved' ||
          cur.stage === 'idle'
        ) {
          break;
        }
        const stepMs = Math.max(110, scaleMsByGamePace(cur.recommendedStepMs || 220, this.save));
        await this.delay(stepMs);
        if (!this.controller || token !== this.runToken || this.isFolioOpen) return;

        const next = this.controller.advanceWarTieStage();
        if (next && next.stage !== 'awaiting_champion') {
          void this.audioEngine.playSeatedCardAction(
            'slide',
            next.stepIndex % 2 === 1 ? 'south' : 'north',
          );
        }
        this.renderScreen();
        if (!next || next.stage === 'awaiting_champion') break;
      }
      if (token === this.runToken) {
        this.isResolving = false;
      }
      return;
    }

    if (initial.stage === 'war_resolved' && !this.controller.isRoundOrMatchOver()) {
      this.isResolving = true;
      const holdMs = scaleMsByGamePace(initial.recommendedStepMs || 700, this.save);
      await this.delay(holdMs);
      if (!this.controller || token !== this.runToken || this.isFolioOpen) return;

      const winnerCompass: SeatCompass = initial.winnerCompass ?? 'south';
      const sweepMs = Math.max(200, scaleMsByGamePace(420, this.save));
      this.tableStage.triggerTrickSweepToSeat(initial.cardIds, winnerCompass, sweepMs);
      void this.audioEngine.playSeatedCardAction('sweep', winnerCompass);
      this.controller.clearWarTieStage();
      this.renderScreen();

      await this.delay(Math.max(140, scaleMsByGamePace(220, this.save)));
      if (token === this.runToken) {
        this.isResolving = false;
      }
    }
  }

  private async handleUserResult(res: StepExecutionResult | null): Promise<void> {
    if (!this.controller || this.isFolioOpen) return;
    if (!res) {
      this.handleRejectionIfAny();
      return;
    }

    if (res.isPassiveDuringCpuTurn && this.cpuLoopActive && this.controller.isCpuTurn()) {
      this.stagedHandCard = null;
      this.hoveredHandCard = null;
      this.tableStage.clearStagedHandCard();
      this.playStepAudioAndFlight(res, 'south');
      this.dispatchDirectorBeats(res.directorBeats);
      this.renderScreen();
      return;
    }

    this.runToken += 1;
    const token = this.runToken;
    this.cancelActiveCpuLoopAndDeliberation();
    if (this.activePopover === 'hint') {
      this.activePopover = null;
    }
    this.stagedHandCard = null;
    this.hoveredHandCard = null;
    this.tableStage.clearStagedHandCard();
    this.tableStage.setDiegeticCoachHint(null);
    this.playStepAudioAndFlight(res, 'south');
    this.dispatchDirectorBeats(res.directorBeats);
    const willPreCpuDwell =
      !this.controller.isRoundOrMatchOver() &&
      !res.completedTrickHold &&
      !res.warTieStage?.active &&
      Boolean(res.recommendedDwellMs && res.flights && res.flights.length > 0 && this.controller.isCpuTurn());
    if (res.completedTrickHold || res.warTieStage?.active || willPreCpuDwell) {
      this.isResolving = true;
    }
    this.renderScreen();

    try {
      if (res.completedTrickHold) {
        await this.resolveCompletedTrickHoldIfNeeded(res, token);
        if (token !== this.runToken || !this.controller) return;
        this.isResolving = false;
      }

      if (res.warTieStage?.active) {
        await this.resolveWarTieStageIfNeeded(res, token);
        if (token !== this.runToken || !this.controller) return;
        this.isResolving = false;
      }

      if (this.controller.isRoundOrMatchOver()) {
        this.isResolving = true;
        await this.delay(scaleMsByGamePace(620, this.save));
        if (token !== this.runToken) return;
        this.isResolving = false;
        if (!this.isFolioOpen && this.controller?.isRoundOrMatchOver()) {
          this.openPostHandCeremony();
        }
        return;
      }

      if (willPreCpuDwell && res.recommendedDwellMs) {
        const dwellMs = Math.min(720, scaleMsByGamePace(res.recommendedDwellMs, this.save));
        if (dwellMs > 0) {
          this.isResolving = true;
          await this.awaitCpuBeat(dwellMs, token, 180);
          if (token !== this.runToken || !this.controller) return;
        }
        this.isResolving = false;
      }
    } finally {
      if (token === this.runToken) {
        this.isResolving = false;
      }
    }

    if (token === this.runToken && !this.cpuLoopActive && !this.isFolioOpen && this.controller) {
      await this.driveCpuTurnsIfNeeded(token);
    }
  }

  private dispatchDirectorBeats(beats?: DirectorGameplayBeat[]): void {
    if (!beats || beats.length === 0) return;
    const director = this.tableStage.getDirectorApi?.();
    if (!director) return;

    const visualRivals = this.controller?.getVisualState().rivals ?? [];
    for (const beat of beats) {
      const resolved = resolveDirectorBeatDispatchPlan(beat, visualRivals);
      if (!resolved) continue;
      director.dispatchBeat(resolved.beatPayload);
      for (const pe of resolved.postExpressions) {
        director.triggerRivalExpression(pe.target, pe.expr, pe.ms);
      }
      for (const pa of resolved.postActions) {
        director.triggerRivalAction?.(pa.target, pa.action, pa.ms);
      }
    }
  }

  private resolveActiveCpuCompass(): SeatCompass {
    if (!this.controller) return 'north';
    const seats = this.controller.getSeats();
    const activeCpu = seats.find((s) => !s.isHuman && s.isActiveTurn);
    return activeCpu?.seatCompass ?? resolveSeatCompass(1, this.config.playerCount);
  }

  private playStepAudioAndFlight(res: StepExecutionResult, seatCompass: SeatCompass): void {
    const hasMeldThump = res.audioEvents.includes('book_thump');
    if (hasMeldThump) {
      void this.audioEngine.playSeatedCardAction('meld', seatCompass);
    } else if (res.useSurfaceCardSlap) {
      void this.audioEngine.playSeatedCardAction('slap', seatCompass);
    } else if (res.useSurfaceCardSlide) {
      void this.audioEngine.playSeatedCardAction('slide', seatCompass);
    }

    if (res.warTieStage?.stage === 'tie_clash') {
      void this.audioEngine.playShowdownStinger('war_tie');
    } else if (res.audioEvents.includes('hook_win')) {
      void this.audioEngine.playShowdownStinger('hook_win');
    }

    for (const ev of res.audioEvents) {
      if (ev === 'book_thump') continue;
      if (ev === 'card_riffle') {
        void this.audioEngine.playDealCascade(
          estimateDealCascadeCount(this.config.gameId),
          scaleMsByGamePace(46, this.save),
        );
        continue;
      }
      void this.audioEngine.play(ev);
    }

    const paceMult = getGamePaceMultiplier(this.save);
    if (res.flights && res.flights.length > 0) {
      for (const spec of res.flights) {
        this.tableStage.triggerCardFlightSpec(spec, paceMult);
      }
    } else if (res.flight) {
      this.tableStage.triggerCardFlight(
        res.flight.card,
        res.flight.faceUp,
        res.flight.from,
        res.flight.to,
        Math.max(220, scaleMsByGamePace(440, this.save)),
      );
    }
  }

  private activeCpuBeatFloorMs = 260;

  private hastenActiveCpuBeat(): void {
    if (!this.activeCpuBeatWakeup) return;
    // Enforce minimum physical flight floor (>= 260ms on flight beats, 60ms on pre-wake) so tap-to-hasten speeds up dead dwell without 0ms teleport!
    const wake = this.activeCpuBeatWakeup;
    const elapsed = performance.now() - this.activeCpuBeatStartMs;
    const remainingFloor = Math.max(0, this.activeCpuBeatFloorMs - elapsed);
    if (remainingFloor <= 0) {
      this.activeCpuBeatWakeup = null;
      wake();
    } else {
      setTimeout(() => {
        if (this.activeCpuBeatWakeup === wake) {
          this.activeCpuBeatWakeup = null;
          wake();
        }
      }, remainingFloor);
    }
  }

  private awaitCpuBeat(ms: number, token: number, minFloorMs = 260): Promise<void> {
    if (ms <= 0 || token !== this.runToken) return Promise.resolve();
    return new Promise((resolve) => {
      this.activeCpuBeatStartMs = performance.now();
      this.activeCpuBeatFloorMs = minFloorMs;
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        if (this.activeCpuBeatWakeup === finish) {
          this.activeCpuBeatWakeup = null;
        }
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(finish, ms);
      this.activeCpuBeatWakeup = finish;
    });
  }

  private async driveCpuTurnsIfNeeded(token: number): Promise<void> {
    if (
      !this.controller ||
      token !== this.runToken ||
      this.cpuLoopActive ||
      this.isResolving ||
      this.isFolioOpen
    ) {
      return;
    }

    if (this.controller.isRoundOrMatchOver()) {
      this.openPostHandCeremony();
      return;
    }

    this.cpuLoopActive = true;
    this.cpuLoopOwnerToken = token;
    this.markCpuLoopProgress();
    try {
      // Give human player's own flight a clean beat to land before the first CPU wakes up!
      if (this.controller.isCpuTurn()) {
        this.isResolving = true;
        const openingWaitMs = scaleMsByGamePace(this.controller.getRecommendedCpuPreLeadMs(), this.save);
        await this.awaitCpuBeat(openingWaitMs, token, 90);
        this.markCpuLoopProgress();
        if (!this.controller || token !== this.runToken || this.isFolioOpen) return;
      }

      let safetyIterations = 0;
      while (
        this.controller &&
        token === this.runToken &&
        !this.isFolioOpen &&
        this.controller.isCpuTurn()
      ) {
        safetyIterations += 1;
        if (safetyIterations > 96) {
          console.warn('[ClassicsApp] CPU turn loop exceeded safety iteration bound — forcing recovery.');
          this.controller.recoverStuckCpuTurnFallback();
          break;
        }
        this.isResolving = true;
        this.clearSlowPlayNeedleTimer();
        this.markCpuLoopProgress();

        let stepRes: StepExecutionResult;
        const cpuCompass = this.resolveActiveCpuCompass();
        try {
          // Beat 1: Human-like Decision Deliberation & Hesitation (snap on forced singletons; lean in, squint & scan cards on big moments!)
          const activeCpuId = this.controller.getActiveCpuPlayerId() ?? null;
          const drama = this.controller.evaluateActiveCpuDecisionDrama();
          const omProwlTarget =
            this.config.gameId === 'old_maid' ? this.controller.getOldMaidCpuPreviewTarget() : null;
          if (drama.tier === 'big_decision' || (omProwlTarget && omProwlTarget.donorHandCount > 1)) {
            if (omProwlTarget) {
              const decoySlot =
                omProwlTarget.donorHandCount > 1
                  ? (omProwlTarget.chosenSlot +
                      Math.max(1, Math.floor(omProwlTarget.donorHandCount / 2))) %
                    omProwlTarget.donorHandCount
                  : omProwlTarget.chosenSlot;
              this.controller.setOldMaidProwlSlot(omProwlTarget.donorId, decoySlot);
            }
            // Beat 1 showcases pure physical acting (head tilt down, brow furrow, thumbing 3D cards)
            // without emitting a 0.3s throwaway text line that Beat 2 would immediately overwrite!
            this.controller.setCpuDeliberationState(
              activeCpuId,
              drama.initialPosture,
              drama.tier === 'big_decision',
              false,
            );
            this.renderScreen();
            const rawThink = Number.isFinite(drama.thinkMs) ? drama.thinkMs : 520;
            const rawSplit = Number.isFinite(drama.glanceUpSplitFrac)
              ? Math.max(0.25, Math.min(0.75, drama.glanceUpSplitFrac))
              : 0.52;
            const phase1Ms = Math.max(
              180,
              scaleMsByGamePace(Math.round(rawThink * rawSplit), this.save),
            );
            await this.awaitCpuBeat(phase1Ms, token, 70);
            this.markCpuLoopProgress();
            if (!this.controller || token !== this.runToken || this.isFolioOpen) return;

            if (omProwlTarget) {
              this.controller.setOldMaidProwlSlot(omProwlTarget.donorId, omProwlTarget.chosenSlot);
              void this.audioEngine.playSeatedCardAction('slide', this.resolveActiveCpuCompass());
            }
            this.controller.setCpuDeliberationState(
              activeCpuId,
              drama.hesitationPosture,
              drama.tier === 'big_decision',
              false,
            );
            this.renderScreen();
            const phase2Ms = Math.max(
              130,
              scaleMsByGamePace(Math.round(rawThink * (1 - rawSplit)), this.save),
            );
            await this.awaitCpuBeat(phase2Ms, token, 60);
            this.markCpuLoopProgress();
            if (!this.controller || token !== this.runToken || this.isFolioOpen) return;
          } else {
            if (omProwlTarget) {
              this.controller.setOldMaidProwlSlot(omProwlTarget.donorId, omProwlTarget.chosenSlot);
            }
            this.controller.setCpuDeliberationState(activeCpuId, drama.initialPosture, false, false);
            this.renderScreen();
            const safeThink = Number.isFinite(drama.thinkMs) ? drama.thinkMs : 360;
            const preWakeMs = Math.max(150, scaleMsByGamePace(safeThink, this.save));
            await this.awaitCpuBeat(preWakeMs, token, 60);
            this.markCpuLoopProgress();
            if (!this.controller || token !== this.runToken || this.isFolioOpen) return;
          }

          // Beat 2: Execute single distinct tabletop beat + launch physical 3D card flights
          this.controller.setOldMaidProwlSlot(null);
          this.controller.setCpuDeliberationState(null);
          stepRes = this.controller.stepCpuTurn({ splitLiveBeats: true });
        } catch (err) {
          console.error('[ClassicsApp] CPU turn step error — recovering safely:', err);
          if (!this.controller || token !== this.runToken || this.isFolioOpen) return;
          this.controller.setOldMaidProwlSlot(null);
          this.controller.setCpuDeliberationState(null);
          stepRes = this.controller.recoverStuckCpuTurnFallback();
        }

        this.markCpuLoopProgress();
        this.playStepAudioAndFlight(stepRes, cpuCompass);
        this.dispatchDirectorBeats(stepRes.directorBeats);
        this.renderScreen();

        if (stepRes.completedTrickHold) {
          // Wait for 4th trick card flight to land on the compass diamond before starting trick-read hold!
          await this.awaitCpuBeat(Math.max(240, scaleMsByGamePace(360, this.save)), token);
          this.markCpuLoopProgress();
          if (!this.controller || token !== this.runToken || this.isFolioOpen) return;
          await this.resolveCompletedTrickHoldIfNeeded(stepRes, token);
          this.markCpuLoopProgress();
          if (!this.controller || token !== this.runToken || this.isFolioOpen) return;
        } else {
          // Beat 3: Physical Card Flight Arrival + Readable Callout Digest Dwell (clamped >= 540ms even on Fast!)
          const rawDwell = stepRes.recommendedDwellMs ?? 880;
          const dwellMs = Math.max(540, scaleMsByGamePace(rawDwell, this.save));
          await this.awaitCpuBeat(dwellMs, token);
          this.markCpuLoopProgress();
          if (!this.controller || token !== this.runToken || this.isFolioOpen) return;
        }

        if (this.controller.isRoundOrMatchOver()) {
          this.isResolving = true;
          await this.delay(scaleMsByGamePace(640, this.save));
          if (token === this.runToken) {
            this.isResolving = false;
            if (!this.isFolioOpen) {
              this.openPostHandCeremony();
            }
          }
          return;
        }
      }
    } finally {
      if (this.cpuLoopOwnerToken === token) {
        this.cpuLoopActive = false;
        this.cpuLoopOwnerToken = 0;
        this.isResolving = false;
        if (!this.controller || !this.controller.isCpuTurn()) {
          this.lastCpuProgressAtMs = 0;
        }
        this.controller?.setOldMaidProwlSlot(null);
        this.controller?.setCpuDeliberationState(null);
        if (token === this.runToken && !this.isFolioOpen && this.mode === 'table') {
          this.renderScreen();
        }
      }
    }
  }

  private openPostHandCeremony(options?: { forceCompleted?: boolean }): void {
    if (!this.controller) return;
    this.activePopover = null;
    const summary = this.controller.getPostHandSummary(options);
    const isComplete = Boolean(summary.isHandComplete);

    if (isComplete) {
      const ginOutcome = summary.ginShowdown?.outcome ?? '';
      if (/undercut/i.test(ginOutcome)) {
        void this.audioEngine.playShowdownStinger('undercut');
      } else if (/gin/i.test(ginOutcome)) {
        void this.audioEngine.playShowdownStinger('gin');
      } else if (
        summary.gameId === 'hearts' &&
        /moon/i.test(`${summary.headline} ${summary.subheadline}`)
      ) {
        void this.audioEngine.playShowdownStinger('shoot_moon');
      } else {
        void this.audioEngine.playShowdownStinger('hand_win');
      }
    } else {
      void this.audioEngine.play('scorepad_pencil');
    }

    const recordKey = `${summary.gameId}-${summary.handNumber}-${summary.isMatchOver}`;
    let newlyUnlocked: string[] = [];

    if (isComplete && !this.recordedHandKeys.has(recordKey)) {
      this.recordedHandKeys.add(recordKey);
      const gfPair = this.controller.getGoFishAnalyticsPair();
      if (gfPair) {
        const outcome = recordHandCompletion(gfPair.state, gfPair.analysis, 'human');
        this.save = outcome.save;
        newlyUnlocked = outcome.newlyUnlockedAchievements;
      } else if (summary.isMatchOver) {
        const outcome = recordUniversalMatchCompletion(
          summary.gameId,
          summary.winnerId === 'human',
          this.config.playerCount,
        );
        this.save = outcome.save;
        newlyUnlocked = outcome.newlyUnlockedAchievements;
      }
    }

    this.postHandHandle = renderPostHandParchmentLedger(
      this.modalRoot,
      summary,
      newlyUnlocked,
      {
        onNextHand: () => {
          this.postHandHandle = null;
          this.lastCompletedTrickSnapshot = null;
          this.stagedHandCard = null;
          this.hoveredHandCard = null;
          this.tableStage.setCustomHandOrder(null);
          this.tableStage.clearStagedHandCard();
          if (!this.controller) return;
          if (!this.controller.isRoundOrMatchOver()) {
            this.renderScreen();
            return;
          }
          this.runToken += 1;
          const token = this.runToken;
          this.cancelActiveCpuLoopAndDeliberation();
          const res = this.controller.startNextHand();
          this.playStepAudioAndFlight(res, 'south');
          this.dispatchDirectorBeats(res.directorBeats);
          this.renderScreen();
          void this.driveCpuTurnsIfNeeded(token);
        },
        onRematch: () => {
          this.postHandHandle = null;
          void this.startMatch({
            ...this.config,
            seed: undefined,
            isDailyChallenge: false,
          });
        },
        onReturnLobby: () => {
          this.postHandHandle = null;
          this.returnToLobby();
        },
        onReturnToTable: () => {
          this.postHandHandle = null;
          this.renderScreen();
        },
      },
    );
  }

  private handleTableKeyboardFocus(cue: KeyboardFocusCue | null): void {
    this.tableStage.setKeyboardFocusCue(cue);
    if (this.mode !== 'table' || !this.controller) return;
    const pill = this.uiRoot.querySelector<HTMLElement>('[data-testid="turn-whisper-pill"]');
    if (!pill || pill.classList.contains('is-rejection')) return;
    if (cue?.scope === 'table' && cue.cardTarget?.kind === 'hand_card') {
      const preview = this.controller.previewCardAction(cue.cardTarget.key);
      if (preview) {
        pill.textContent = preview.canCommit
          ? `${preview.actionLabel} — ${preview.detailLabel}`
          : `${preview.actionLabel}: ${preview.detailLabel}`;
        pill.dataset.selectedCardId = preview.cardId;
        pill.dataset.previewAction = preview.actionLabel;
        return;
      }
    }
    const vis = this.controller.getVisualState();
    const fallback = vis.diegeticPrompt || vis.scorepad.footerPrompt || '';
    if (fallback) {
      pill.textContent = fallback;
    }
  }

  private buildTableChromeState(
    visual: ReturnType<MultiGameController['getVisualState']>,
  ): ParlorTableChromeState {
    const hoverPreview =
      this.hoveredHandCard && this.controller
        ? this.controller.previewCardAction(this.hoveredHandCard.cardId)
        : null;
    return {
      visual,
      stagedCard: this.stagedHandCard,
      hoverPreview,
      activePopover: this.activePopover,
      activeHint: this.activeStructuredHint,
      lastCompletedTrick: this.lastCompletedTrickSnapshot,
      handedness: getHandedness(this.save),
      fourColorSuits: getFourColorSuitMode(this.save),
      cameraMode: this.tableStage.getCameraMode(),
      hasCustomCameraOrbit: this.tableStage.hasCustomCameraOrbit(),
      seatProjections: this.tableStage.getSeatScreenProjections(),
      cameraFocusState: this.tableStage.getCameraFocusState(),
    };
  }

  private syncLiveCameraChrome(
    visual: ReturnType<MultiGameController['getVisualState']>,
  ): void {
    syncLiveCameraProjectionChrome(this.uiRoot, this.buildTableChromeState(visual));
  }

  private renderTableChromeOnly(
    visual: ReturnType<MultiGameController['getVisualState']>,
  ): void {
    renderParlorTableChrome(
      this.uiRoot,
      this.buildTableChromeState(visual),
      {
        onReturnLobby: () => {
          void this.audioEngine.play('ui_click');
          this.returnToLobby();
        },
        onOpenFolio: (tab) => {
          void this.audioEngine.play('scorepad_pencil');
          this.openParlorFolio(tab);
        },
        onCycleSort: () => this.handleCycleSort(),
        onTogglePairsPopover: () => this.handleTogglePairsPopover(),
        onToggleHintPopover: () => this.handleToggleHintPopover(),
        onUndo: () => this.handleUndo(),
        onToggleLogPopover: () => this.handleToggleLogPopover(),
        onClosePopover: () => {
          this.activePopover = null;
          this.renderScreen();
        },
        onClaimTram: () =>
          void this.handleUserResult(this.controller?.claimRemainingTricks() ?? null),
        onHandCard: (key) =>
          void this.handleUserResult(this.controller?.handleHandCardClick(key) ?? null),
        onCommitHandCard: (key) =>
          void this.handleUserResult(this.commitHandCardImmediate(key)),
        onPond: () => void this.handleUserResult(this.controller?.handlePondClick() ?? null),
        onPrimaryCoin: () =>
          void this.handleUserResult(this.controller?.handlePrimaryCoinClick() ?? null),
        onRivalSeat: (id) =>
          void this.handleUserResult(this.controller?.handleRivalSeatClick(id) ?? null),
        onRivalBlindSlot: (id, slot) =>
          void this.handleUserResult(
            this.controller?.handleRivalBlindSlotClick(id, slot) ?? null,
          ),
        onWildSuit: (suit) =>
          void this.handleUserResult(this.controller?.handleWildSuitClick(suit) ?? null),
        onCenterCard: (actionId) =>
          void this.handleUserResult(this.controller?.handleCenterCardClick(actionId) ?? null),
        onTableStack: (actionId) => {
          if (actionId.startsWith('inspect:')) {
            this.handleTogglePairsPopover();
            return;
          }
          void this.handleUserResult(this.controller?.handleTableStackClick(actionId) ?? null);
        },
        onPassEnvelope: () =>
          void this.handleUserResult(this.controller?.handlePassEnvelopeClick() ?? null),
        onHoldAndPass: () =>
          void this.handleUserResult(this.controller?.handleHoldAndPassAfterDraw() ?? null),
        onLayOldMaidPairs: () =>
          void this.handleUserResult(this.controller?.handleLayOldMaidPairs() ?? null),
        onMixOldMaidHand: () =>
          void this.handleUserResult(this.controller?.handleOldMaidDefensiveMix() ?? null),
        onGoFishReply: () =>
          void this.handleUserResult(this.controller?.handleGoFishHumanReply() ?? null),
        onGoFishSlamMeld: (rk) =>
          void this.handleUserResult(this.controller?.handleGoFishSlamMeld(rk) ?? null),
        onWarShuffleDeck: () =>
          void this.handleUserResult(this.controller?.handleWarShuffleDeck() ?? null),
        onGinPassUpcard: () =>
          void this.handleUserResult(this.controller?.handleGinPassUpcard() ?? null),
        onQuickReaction: (reaction: HumanQuickReactionId) => {
          const res = this.controller?.triggerHumanQuickReaction(reaction) ?? null;
          if (!res) return;
          this.playStepAudioAndFlight(res, 'south');
          this.dispatchDirectorBeats(res.directorBeats);
          this.renderScreen();
        },
        onCycleCameraView: () => {
          void this.audioEngine.play('ui_click');
          const nextMode = this.tableStage.cycleCameraMode();
          this.handleUpdateProfile({ cameraMode: nextMode });
          if (this.mode === 'table') this.renderScreen();
        },
        onResetCameraView: () => {
          void this.audioEngine.play('ui_click');
          this.tableStage.resetCameraView();
          if (this.mode === 'table' && this.controller) {
            this.syncLiveCameraChrome(this.controller.getVisualState());
          }
        },
        onFocusSeatCue: (compass) => {
          void this.audioEngine.play('ui_click');
          this.tableStage.focusSeatCompass(compass);
          if (this.mode === 'table' && this.controller) {
            this.syncLiveCameraChrome(this.controller.getVisualState());
          }
        },
        onKeyboardFocus: (cue) => this.handleTableKeyboardFocus(cue),
      },
    );
  }

  private renderScreen(): void {
    this.syncShellAttributes();

    if (this.mode === 'lobby' || !this.controller) {
      renderStartScreenHub(
        this.uiRoot,
        {
          worldId: this.config.worldId,
          deckId: this.config.deckId,
          leadPartnerId: this.partnerLineup[0],
          dailyStreak: this.save.dailyStreak,
        },
        {
          onSelectGame: (gameId) => {
            void this.audioEngine.play('leather_box_open');
            this.openPregameSetup(gameId);
          },
          onOpenFolio: (tab) => {
            void this.audioEngine.play('ui_click');
            this.openParlorFolio(tab);
          },
          onKeyboardFocus: (cue) => this.tableStage.setKeyboardFocusCue(cue),
        },
      );
      return;
    }

    const visual = this.controller.getVisualState();
    this.tableStage.setCustomHandOrder(this.controller.getCustomHandOrder());
    this.tableStage.syncVisualState(visual);
    this.stagedHandCard = this.tableStage.getStagedHandCard();
    this.renderTableChromeOnly(visual);
    this.armSlowPlayNeedleTimer();
    this.armEphemeralChromeTimer(visual);
    this.armCpuTurnWatchdog();
  }

  private handleUpdateConfig(patch: Partial<ClubTableConfig>): void {
    const inLiveMatch = this.mode === 'table' && Boolean(this.controller);

    const normalizedPatch = patch.opponents
      ? { ...patch, opponents: normalizePartnerLineup(patch.opponents, this.partnerLineup) }
      : patch;
    if (normalizedPatch.opponents) {
      this.partnerLineup = normalizedPatch.opponents as [MascotId, MascotId, MascotId];
    }

    if (inLiveMatch) {
      const base = this.stagedFolioConfig ?? this.config;
      this.stagedFolioConfig = {
        ...base,
        ...normalizedPatch,
        opponents: [...this.partnerLineup],
      };
    } else {
      this.config = { ...this.config, ...normalizedPatch, opponents: [...this.partnerLineup] };
    }

    const cosmeticPatch: Partial<
      Pick<ClubTableConfig, 'worldId' | 'deckId' | 'jumboIndex' | 'autoPond'>
    > = {};
    if (normalizedPatch.worldId !== undefined) cosmeticPatch.worldId = normalizedPatch.worldId;
    if (normalizedPatch.deckId !== undefined) cosmeticPatch.deckId = normalizedPatch.deckId;
    if (normalizedPatch.jumboIndex !== undefined)
      cosmeticPatch.jumboIndex = normalizedPatch.jumboIndex;
    if (normalizedPatch.autoPond !== undefined) {
      cosmeticPatch.autoPond = normalizedPatch.autoPond;
      this.explicitAutoPondPref = normalizedPatch.autoPond;
      this.save = updateSaveProfile({ autoPond: normalizedPatch.autoPond });
    }

    if (Object.keys(cosmeticPatch).length > 0) {
      this.config = { ...this.config, ...cosmeticPatch };
      if (this.controller) {
        this.controller.updateThemePreferences(cosmeticPatch);
      }
    }

    this.persistTablePreferences();

    if (
      normalizedPatch.worldId ||
      normalizedPatch.deckId ||
      normalizedPatch.jumboIndex !== undefined ||
      normalizedPatch.opponents
    ) {
      void this.tableStage.applyTheme({
        worldId: this.config.worldId,
        deckId: this.config.deckId,
        jumboIndex: this.config.jumboIndex,
        partnerPreviewId: this.partnerLineup[0],
        customBackDataUrl: this.customCardBackUrl,
        equippedTrimId: this.save.profile.equippedTrimId,
      });
      if (this.mode === 'lobby') {
        this.renderScreen();
      }
    }
    if (normalizedPatch.worldId) {
      void this.audioEngine.setWorld(normalizedPatch.worldId);
    }
  }

  private handleUpdateGameplayOptions(patch: Partial<GameplayOptions>): void {
    this.save = updateGameplayOptions(patch);
    this.syncShellAttributes();

    if (patch.highlightLegalMoves !== undefined) {
      const enabled = getHighlightLegalMoves(this.save);
      this.tableStage.setDimUnplayableCards(enabled);
      this.controller?.setHighlightLegalMoves(enabled);
    }

    if (patch.banterFrequency !== undefined) {
      this.controller?.setBanterFrequency(getBanterFrequency(this.save));
    }

    if (patch.manualTableReplies !== undefined) {
      this.config = { ...this.config, interactiveTableMode: getManualTableReplies(this.save) };
    }

    if (patch.preferredSortMode !== undefined) {
      this.hasExplicitPreferredSort = true;
      this.persistTablePreferences();
      this.tableStage.setCustomHandOrder(null);
      this.controller?.setHandSortMode(patch.preferredSortMode);
    }

    if (patch.fourColorSuitMode !== undefined) {
      const want4Color = getFourColorSuitMode(this.save);
      const curDeck = resolveDeckId(this.config.deckId);
      if (want4Color && curDeck !== 'tudor_tournament') {
        this.handleUpdateConfig({ deckId: 'tudor_tournament' });
      } else if (!want4Color && curDeck === 'tudor_tournament') {
        this.handleUpdateConfig({ deckId: 'hoyle_heritage' });
      }
    }

    if (!this.isFolioOpen) {
      this.renderScreen();
    }
  }

  private handleUpdateProfile(patch: Partial<ExtendedSaveState['profile']>): void {
    this.save = updateSaveProfile(patch);
    if (patch.playerName !== undefined) {
      this.controller?.updatePlayerName(this.save.profile.playerName);
    }
    this.syncShellAttributes();
    if (patch.qualityTier) {
      this.tableStage.setQualityTier(patch.qualityTier);
    }
    if (patch.cameraMode) {
      this.tableStage.setCameraMode(patch.cameraMode);
    }
    if (patch.layoutMode) {
      this.tableStage.setLayoutMode(patch.layoutMode);
    }
    if ('equippedTrimId' in patch) {
      void this.tableStage.applyTheme({
        worldId: this.config.worldId,
        deckId: this.config.deckId,
        jumboIndex: this.config.jumboIndex,
        customBackDataUrl: this.customCardBackUrl,
        equippedTrimId: this.save.profile.equippedTrimId,
      });
    }
  }

  private handleUpdateAudio(patch: Partial<ExtendedSaveState['audio']>): void {
    this.save = updateSaveAudio(patch);
    this.audioEngine.applySettings(this.save.audio);
  }

  private openPregameSetup(gameId: GameId): void {
    const def = getGameDef(gameId);
    const variants = getVariantsForGame(gameId);
    const validVariant =
      gameId === this.config.gameId && variants.some((v) => v.id === this.config.variantId)
        ? this.config.variantId
        : variants[0].id;
    const nextCount = def.supportedPlayerCounts.includes(this.config.playerCount)
      ? this.config.playerCount
      : def.supportedPlayerCounts[0];

    this.config = {
      ...this.config,
      gameId,
      variantId: validVariant,
      playerCount: nextCount,
      opponents: [...this.partnerLineup],
      isDailyChallenge: false,
      seed: undefined,
    };
    this.isFolioOpen = true;
    this.stagedFolioConfig = null;

    renderPregameSetupModal(this.modalRoot, {
      getConfig: () => this.config,
      audioEngine: this.audioEngine,
      onUpdateConfig: (patch) => this.handleUpdateConfig(patch),
      onDeal: () => {
        this.isFolioOpen = false;
        void this.startGameById(this.config.gameId);
      },
      onCancel: () => {
        this.isFolioOpen = false;
        this.renderScreen();
      },
    });
  }

  private openParlorFolio(initialTab: FolioTabId): void {
    const inActiveMatch = this.mode === 'table' && Boolean(this.controller);
    this.runToken += 1;
    this.cancelActiveCpuLoopAndDeliberation();
    this.isFolioOpen = true;
    this.activePopover = null;
    this.postHandHandle = null;
    this.flushInterruptedTableHolds();
    this.stagedFolioConfig = inActiveMatch
      ? { ...this.config, opponents: [...this.partnerLineup] }
      : null;

    renderParlorFolioModal(this.modalRoot, initialTab, {
      getConfig: () => this.stagedFolioConfig ?? this.config,
      getSave: () => this.save,
      audioEngine: this.audioEngine,
      inActiveMatch,
      onUpdateConfig: (patch) => this.handleUpdateConfig(patch),
      onUpdateProfile: (patch) => this.handleUpdateProfile(patch),
      onUpdateGameplayOptions: (patch) => this.handleUpdateGameplayOptions(patch),
      onUpdateAudio: (patch) => this.handleUpdateAudio(patch),
      onCustomCardBackChanged: (dataUrl) => {
        this.customCardBackUrl = dataUrl;
        void this.tableStage.applyTheme({
          worldId: this.config.worldId,
          deckId: this.config.deckId,
          jumboIndex: this.config.jumboIndex,
          customBackDataUrl: this.customCardBackUrl,
          equippedTrimId: this.save.profile.equippedTrimId,
        });
      },
      onDealGame: (override) => {
        const dealBase = this.stagedFolioConfig ?? this.config;
        this.isFolioOpen = false;
        this.stagedFolioConfig = null;
        const nextMatchConfig: ClubTableConfig = override?.isDailyChallenge
          ? { ...dealBase, ...override, isDailyChallenge: true }
          : {
              ...dealBase,
              ...override,
              seed: override?.seed,
              isDailyChallenge: false,
            };
        void this.startMatch(nextMatchConfig);
      },
      onReturnLobby: () => this.returnToLobby(),
      onClose: () => {
        this.isFolioOpen = false;
        this.stagedFolioConfig = null;
        this.flushInterruptedTableHolds();
        this.renderScreen();
        if (this.mode === 'table' && this.controller) {
          if (this.controller.isRoundOrMatchOver()) {
            this.openPostHandCeremony();
          } else if (!this.cpuLoopActive && !this.isResolving && this.controller.isCpuTurn()) {
            void this.driveCpuTurnsIfNeeded(this.runToken);
          }
        }
      },
    });
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

if (
  typeof document !== 'undefined' &&
  document.getElementById('app') &&
  document.getElementById('stage-root')
) {
  const app = new ClassicsApp();
  void app.init();
}
