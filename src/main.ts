import './styles/tokens.css';
import './styles/app.css';

import { createAudioEngine, type AudioEngine } from './audio';
import { getGameDef, getMascotDef } from './core/catalog';
import type {
  DeckId,
  GameId,
  LayoutMode,
  MascotId,
  SaveState,
  Suit,
  WorldId,
} from './core/types';
import type { ClubTableConfig } from './games/adapter';
import { MultiGameController, type StepExecutionResult } from './games/MultiGameController';
import { registerPwaServiceWorker } from './pwa/updater';
import type { HandCardScreenBound } from './scene/cards/CardInstancedPool';
import { createTableStage, type TableStage } from './scene/index';
import type { LobbyUtilityId } from './scene/lobby/DiegeticLobbyStage';
import type { DiegeticControlHit } from './scene/tables/TableRegistry';
import { loadCustomPhoto } from './storage/photoStore';
import {
  loadSaveState,
  recordHandCompletion,
  recordUniversalMatchCompletion,
  updateSaveAudio,
  updateSaveProfile,
} from './storage/saveStore';
import {
  getVariantsForGame,
  renderLobbyDomMirror,
  renderParlorFolioModal,
  renderPostHandParchmentLedger,
  renderTableCornerMedallions,
  type FolioTabId,
  type PostHandLedgerHandle,
} from './ui';

type AppMode = 'lobby' | 'table';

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
      getDecodedAudioBytes: () => number;
      getPartnerLineup: () => MascotId[];
      openPostHandPreview: () => void;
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

class ClassicsApp {
  private readonly appShell = document.getElementById('app') as HTMLElement;
  private readonly stageRoot = document.getElementById('stage-root') as HTMLElement;
  private readonly uiRoot = document.getElementById('ui-root') as HTMLElement;
  private readonly modalRoot = document.getElementById('modal-root') as HTMLElement;

  private save: SaveState;
  private config: ClubTableConfig;
  private audioEngine: AudioEngine;
  private tableStage: TableStage;

  private mode: AppMode = 'lobby';
  private controller: MultiGameController | null = null;
  private stagedFolioConfig: ClubTableConfig | null = null;
  private partnerLineup: [MascotId, MascotId, MascotId] = ['barnaby', 'vesper', 'pip'];
  private postHandHandle: PostHandLedgerHandle | null = null;
  private isResolving = false;
  private cpuLoopActive = false;
  private isFolioOpen = false;
  private runToken = 0;
  private recordedHandKeys = new Set<string>();
  private customCardBackUrl?: string;

  constructor() {
    this.save = loadSaveState();
    // Studio Recommended Defaults: Sunlit Park Bench + Vintage Hoyle Heritage + Barnaby & Vesper + L3 Smart Camera!
    this.config = {
      gameId: 'go_fish',
      variantId: 'club',
      playerCount: 2,
      opponents: ['barnaby', 'vesper', 'pip'],
      difficulty: 'club',
      targetMode: 'standard',
      worldId: 'park_bench',
      deckId: 'hoyle_heritage',
      jumboIndex: this.save.profile.jumboIndex,
      autoPond: this.save.profile.autoPond,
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
        onHandCardClick: (clickKey: string) => void this.handleUserResult(this.controller?.handleHandCardClick(clickKey) ?? null),
        onRivalSeatClick: (playerId: string) => void this.handleUserResult(this.controller?.handleRivalSeatClick(playerId) ?? null),
        onRivalBlindSlotClick: (rivalId: string, slotIndex: number) =>
          void this.handleUserResult(this.controller?.handleRivalBlindSlotClick(rivalId, slotIndex) ?? null),
        onPondClick: () => void this.handleUserResult(this.controller?.handlePondClick() ?? null),
        onCenterCardClick: (actionId: string) =>
          void this.handleUserResult(this.controller?.handleCenterCardClick(actionId) ?? null),
        onTableStackClick: (actionId: string) =>
          void this.handleUserResult(this.controller?.handleTableStackClick(actionId) ?? null),
        onWildSuitClick: (suit: Suit) =>
          void this.handleUserResult(this.controller?.handleWildSuitClick(suit) ?? null),
        onPassEnvelopeClick: () =>
          void this.handleUserResult(this.controller?.handlePassEnvelopeClick() ?? null),
        onDiegeticControlClick: (control: DiegeticControlHit) => this.handleDiegeticControl(control),
      },
    );

    this.tableStage.setQualityTier(this.save.profile.qualityTier);
    this.tableStage.setCameraMode(this.save.profile.cameraMode);
    this.tableStage.setLayoutMode(this.save.profile.layoutMode ?? 'L3');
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
  }

  private installWindowDebugApi(): void {
    window.__CLASSICS_APP__ = {
      startGame: async (gameId: GameId, patch?: Partial<ClubTableConfig>) => {
        await this.startGameById(gameId, patch);
      },
      setWorldAndDeck: async (worldId: WorldId, deckId: DeckId) => {
        this.config = { ...this.config, worldId, deckId };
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
      getHandCardScreenBounds: (): HandCardScreenBound[] => this.tableStage.getHandCardScreenBounds(),
      getDecodedAudioBytes: () => this.audioEngine.getDecodedPcmBytes(),
      getPartnerLineup: () => [...this.partnerLineup],
      openPostHandPreview: () => this.openPostHandCeremony(),
    };
  }

  private syncShellAttributes(): void {
    this.appShell.dataset.mode = this.mode;
    this.appShell.dataset.handed = this.save.profile.handedness;
    this.appShell.dataset.game = this.config.gameId;
  }

  private bindGlobalEvents(): void {
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.modalRoot.classList.contains('is-open')) {
        if (this.postHandHandle && !this.isFolioOpen) {
          // Toggle between unobstructed 3D table inspection and the Post-Hand Score Ledger (NEVER soft-locking!)
          this.postHandHandle.toggleInspectTable();
          return;
        }
        const closingFolio = this.isFolioOpen;
        this.isFolioOpen = false;
        this.stagedFolioConfig = null;
        this.modalRoot.classList.remove('is-open', 'is-inspecting');
        this.modalRoot.innerHTML = '';
        this.renderScreen();
        if (closingFolio && this.mode === 'table' && this.controller) {
          void this.driveCpuTurnsIfNeeded(this.runToken);
        }
        return;
      }
      if (this.mode !== 'table' || !this.controller || this.isResolving) return;
      if (this.modalRoot.classList.contains('is-open')) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      const key = e.key.toLowerCase();
      if (key === 'h') {
        this.handleRequestHint();
      } else if (key === 'u') {
        this.handleUndo();
      } else if (key === 'c') {
        const order: LayoutMode[] = ['L3', 'L2', 'L1'];
        const cur = this.save.profile.layoutMode ?? 'L3';
        const next = order[(order.indexOf(cur) + 1) % order.length];
        this.handleUpdateProfile({ layoutMode: next });
      }
    });
  }

  private handleDiegeticControl(control: DiegeticControlHit): void {
    if (control === 'scorepad') {
      void this.audioEngine.play('scorepad_pencil');
      this.openParlorFolio('rules_daily');
    } else if (control === 'eraser_undo') {
      this.handleUndo();
    } else if (control === 'brass_loupe') {
      this.handleRequestHint();
    } else if (control === 'hook_coin') {
      void this.handleUserResult(this.controller?.handlePrimaryCoinClick() ?? null);
    }
  }

  private handleUndo(): void {
    if (!this.controller || this.isResolving || !this.controller.canUndo()) return;
    this.runToken += 1;
    void this.audioEngine.play('eraser_undo');
    this.tableStage.setDiegeticCoachHint(null);
    this.controller.undo();
    this.renderScreen();
  }

  private handleRequestHint(): void {
    if (!this.controller || this.isResolving) return;
    const reason = this.controller.requestHint();
    if (reason) {
      void this.audioEngine.play('loupe_chime');
      this.tableStage.setDiegeticCoachHint(reason);
      this.renderScreen();
    }
  }

  private async startGameById(gameId: GameId, override?: Partial<ClubTableConfig>): Promise<void> {
    const def = getGameDef(gameId);
    const defaultVariant = getVariantsForGame(gameId)[0].id;
    const nextCount = def.supportedPlayerCounts.includes(this.config.playerCount)
      ? this.config.playerCount
      : def.supportedPlayerCounts[0];

    const merged: ClubTableConfig = {
      ...this.config,
      gameId,
      variantId: gameId === this.config.gameId ? this.config.variantId : defaultVariant,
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
    this.isResolving = false;
    this.cpuLoopActive = false;
    this.isFolioOpen = false;
    this.postHandHandle = null;
    this.stagedFolioConfig = null;
    this.modalRoot.classList.remove('is-open', 'is-inspecting');
    this.modalRoot.innerHTML = '';
    this.tableStage.setDiegeticCoachHint(null);
    this.tableStage.setKeyboardFocusCue(null);

    if (!matchConfig.isDailyChallenge) {
      this.partnerLineup = normalizePartnerLineup(matchConfig.opponents, this.partnerLineup);
    }
    const rosterForConfig = matchConfig.isDailyChallenge
      ? [...matchConfig.opponents]
      : [...this.partnerLineup];

    this.config = { ...matchConfig, opponents: rosterForConfig };
    this.mode = 'table';
    this.recordedHandKeys.clear();
    this.controller = new MultiGameController(this.config, this.save.profile.playerName);

    this.tableStage.setLobbyMode(false);
    await this.tableStage.applyTheme({
      worldId: this.config.worldId,
      deckId: this.config.deckId,
      jumboIndex: this.config.jumboIndex,
      partnerPreviewId: this.partnerLineup[0],
      customBackDataUrl: this.customCardBackUrl,
      equippedTrimId: this.save.profile.equippedTrimId,
    });
    await this.audioEngine.setWorld(this.config.worldId);
    void this.audioEngine.play('card_riffle');

    if (token !== this.runToken) return;
    this.renderScreen();
    await this.driveCpuTurnsIfNeeded(token);
  }

  private returnToLobby(): void {
    this.runToken += 1;
    this.isResolving = false;
    this.cpuLoopActive = false;
    this.isFolioOpen = false;
    this.postHandHandle = null;
    this.stagedFolioConfig = null;
    this.controller = null;
    this.mode = 'lobby';
    this.modalRoot.classList.remove('is-open', 'is-inspecting');
    this.modalRoot.innerHTML = '';
    this.tableStage.setDiegeticCoachHint(null);
    this.tableStage.setKeyboardFocusCue(null);
    this.tableStage.setLobbyMode(true);
    this.renderScreen();
  }

  private async handleUserResult(res: StepExecutionResult | null): Promise<void> {
    if (!res || !this.controller || this.isFolioOpen) return;
    const token = this.runToken;
    this.tableStage.setDiegeticCoachHint(null);
    this.playStepAudioAndFlight(res);
    this.renderScreen();

    // If the human player's move just closed the hand or match, dwell 620ms on the 3D showdown spread before opening the Ledger!
    if (this.controller.isRoundOrMatchOver()) {
      this.isResolving = true;
      await this.delay(620);
      if (token !== this.runToken) return;
      this.isResolving = false;
      if (!this.isFolioOpen && this.controller?.isRoundOrMatchOver()) {
        this.openPostHandCeremony();
      }
      return;
    }

    if (!this.cpuLoopActive) {
      await this.driveCpuTurnsIfNeeded(token);
    }
  }

  private playStepAudioAndFlight(res: StepExecutionResult): void {
    if (res.useSurfaceCardSlap) {
      void this.audioEngine.playSurfaceCardFoley('slap');
    } else if (res.useSurfaceCardSlide) {
      void this.audioEngine.playSurfaceCardFoley('slide');
    }
    for (const ev of res.audioEvents) {
      void this.audioEngine.play(ev);
    }
    if (res.flight) {
      this.tableStage.triggerCardFlight(
        res.flight.card,
        res.flight.faceUp,
        res.flight.from,
        res.flight.to,
      );
    }
  }

  private async driveCpuTurnsIfNeeded(token: number): Promise<void> {
    if (!this.controller || token !== this.runToken || this.cpuLoopActive || this.isFolioOpen) return;

    if (this.controller.isRoundOrMatchOver()) {
      this.openPostHandCeremony();
      return;
    }

    this.cpuLoopActive = true;
    try {
      while (this.controller && token === this.runToken && !this.isFolioOpen && this.controller.isCpuTurn()) {
        this.isResolving = true;
        await this.delay(460);
        if (!this.controller || token !== this.runToken || this.isFolioOpen) return;

        const cpuMascot = this.controller.getActiveCpuMascotId();
        if (cpuMascot) {
          void this.audioEngine.play(getMascotDef(cpuMascot).audioEvent, { gain: 0.68 });
        }

        const stepRes = this.controller.stepCpuTurn();
        this.playStepAudioAndFlight(stepRes);
        this.renderScreen();

        if (this.controller.isRoundOrMatchOver()) {
          this.isResolving = false;
          await this.delay(620);
          if (token === this.runToken && !this.isFolioOpen) {
            this.openPostHandCeremony();
          }
          return;
        }
      }
    } finally {
      if (token === this.runToken) {
        this.cpuLoopActive = false;
        this.isResolving = false;
      }
    }

    if (!this.isFolioOpen) {
      this.renderScreen();
    }
  }

  private openPostHandCeremony(): void {
    if (!this.controller) return;
    void this.audioEngine.play('win_ceremony');
    const summary = this.controller.getPostHandSummary();
    const recordKey = `${summary.gameId}-${summary.handNumber}-${summary.isMatchOver}`;
    let newlyUnlocked: string[] = [];

    if (!this.recordedHandKeys.has(recordKey)) {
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

    this.postHandHandle = renderPostHandParchmentLedger(this.modalRoot, summary, newlyUnlocked, {
      onNextHand: () => {
        this.postHandHandle = null;
        if (!this.controller) return;
        this.runToken += 1;
        const token = this.runToken;
        const res = this.controller.startNextHand();
        this.playStepAudioAndFlight(res);
        this.renderScreen();
        void this.driveCpuTurnsIfNeeded(token);
      },
      onRematch: () => {
        this.postHandHandle = null;
        void this.startMatch(this.config);
      },
      onReturnLobby: () => {
        this.postHandHandle = null;
        this.returnToLobby();
      },
    });
  }

  private renderScreen(): void {
    this.syncShellAttributes();

    if (this.mode === 'lobby' || !this.controller) {
      renderLobbyDomMirror(this.uiRoot, {
        onSelectGame: (gameId) => {
          void this.audioEngine.play('leather_box_open');
          void this.startGameById(gameId);
        },
        onOpenFolio: (tab) => {
          void this.audioEngine.play('ui_click');
          this.openParlorFolio(tab);
        },
        onKeyboardFocus: (cue) => this.tableStage.setKeyboardFocusCue(cue),
      });
      return;
    }

    const visual = this.controller.getVisualState();
    this.tableStage.syncVisualState(visual);

    renderTableCornerMedallions(this.uiRoot, visual, {
      onReturnLobby: () => {
        void this.audioEngine.play('ui_click');
        this.returnToLobby();
      },
      onOpenFolio: (tab) => {
        void this.audioEngine.play('scorepad_pencil');
        this.openParlorFolio(tab);
      },
      onHandCard: (key) => void this.handleUserResult(this.controller?.handleHandCardClick(key) ?? null),
      onPond: () => void this.handleUserResult(this.controller?.handlePondClick() ?? null),
      onPrimaryCoin: () => void this.handleUserResult(this.controller?.handlePrimaryCoinClick() ?? null),
      onRivalSeat: (id) => void this.handleUserResult(this.controller?.handleRivalSeatClick(id) ?? null),
      onRivalBlindSlot: (id, slot) =>
        void this.handleUserResult(this.controller?.handleRivalBlindSlotClick(id, slot) ?? null),
      onWildSuit: (suit) => void this.handleUserResult(this.controller?.handleWildSuitClick(suit) ?? null),
      onCenterCard: (actionId) =>
        void this.handleUserResult(this.controller?.handleCenterCardClick(actionId) ?? null),
      onTableStack: (actionId) =>
        void this.handleUserResult(this.controller?.handleTableStackClick(actionId) ?? null),
      onPassEnvelope: () => void this.handleUserResult(this.controller?.handlePassEnvelopeClick() ?? null),
      onUndo: () => this.handleUndo(),
      onHint: () => this.handleRequestHint(),
      onKeyboardFocus: (cue) => this.tableStage.setKeyboardFocusCue(cue),
    });
  }

  private handleUpdateConfig(patch: Partial<ClubTableConfig>): void {
    const inLiveMatch = this.mode === 'table' && Boolean(this.controller);

    const normalizedPatch = patch.opponents
      ? { ...patch, opponents: normalizePartnerLineup(patch.opponents, this.partnerLineup) }
      : patch;
    if (normalizedPatch.opponents) {
      this.partnerLineup = normalizedPatch.opponents as [MascotId, MascotId, MascotId];
    }

    // Always stage full selection for the Folio UI & next Deal button
    if (inLiveMatch) {
      const base = this.stagedFolioConfig ?? this.config;
      this.stagedFolioConfig = { ...base, ...normalizedPatch, opponents: [...this.partnerLineup] };
    } else {
      this.config = { ...this.config, ...normalizedPatch, opponents: [...this.partnerLineup] };
    }

    // Hot-apply strictly cosmetic / ergonomic table preferences to an ongoing match without corrupting its gameId/seat rules!
    const cosmeticPatch: Partial<Pick<ClubTableConfig, 'worldId' | 'deckId' | 'jumboIndex' | 'autoPond'>> = {};
    if (normalizedPatch.worldId !== undefined) cosmeticPatch.worldId = normalizedPatch.worldId;
    if (normalizedPatch.deckId !== undefined) cosmeticPatch.deckId = normalizedPatch.deckId;
    if (normalizedPatch.jumboIndex !== undefined) cosmeticPatch.jumboIndex = normalizedPatch.jumboIndex;
    if (normalizedPatch.autoPond !== undefined) cosmeticPatch.autoPond = normalizedPatch.autoPond;

    if (Object.keys(cosmeticPatch).length > 0) {
      this.config = { ...this.config, ...cosmeticPatch };
      if (this.controller) {
        this.controller.updateThemePreferences(cosmeticPatch);
      }
    }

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
    }
    if (normalizedPatch.worldId) {
      void this.audioEngine.setWorld(normalizedPatch.worldId);
    }
  }

  private handleUpdateProfile(patch: Partial<SaveState['profile']>): void {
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

  private handleUpdateAudio(patch: Partial<SaveState['audio']>): void {
    this.save = updateSaveAudio(patch);
    this.audioEngine.applySettings(this.save.audio);
  }

  private openParlorFolio(initialTab: FolioTabId): void {
    const inActiveMatch = this.mode === 'table' && Boolean(this.controller);
    // Pause any in-flight CPU turn timers while the Folio is open so CPU completion never clobbers modalRoot!
    this.runToken += 1;
    this.isResolving = false;
    this.cpuLoopActive = false;
    this.isFolioOpen = true;
    this.postHandHandle = null;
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
        void this.startMatch({ ...dealBase, ...override });
      },
      onReturnLobby: () => this.returnToLobby(),
      onClose: () => {
        this.isFolioOpen = false;
        this.stagedFolioConfig = null;
        this.renderScreen();
        if (this.mode === 'table' && this.controller) {
          void this.driveCpuTurnsIfNeeded(this.runToken);
        }
      },
    });
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

const app = new ClassicsApp();
void app.init();
