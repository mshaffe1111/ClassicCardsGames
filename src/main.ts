import './styles/tokens.css';
import './styles/app.css';
import './presentation/broadcast.css';
import { withAssetVersion } from './scene/assetVersion';
import {
  buildStageMultiFeedPayloads,
  createCompleteBroadcastAudioBridge,
  hasPhysicalCardLaydownBeat,
  isHeroSpectatingOrShowdown,
  isPlayerTurnShotEligible,
  resolvePipReactionStatusLabel,
  resolvePreActionThinkDelayMs,
  resolveTableCamStageAction,
} from './orchestration/TableCameraOrchestrator';

import {
  createAudioEngine,
  type AnimalVocalMood,
  type AnySeatCompass,
  type AudioEngine,
  type BroadcastMicroFoleyId,
  type CamaraderieReactionItem,
  type MicroWinCelebrationKind,
  type SeatCompass,
} from './audio';
import {
  resolveVictoryCelebrationPlan,
  type VictoryCelebrationPlan,
} from './core/victoryCelebrations';
import {
  ACHIEVEMENTS_CATALOG,
  DECKS_CATALOG,
  WORLDS_CATALOG,
  getDeckDef,
  getGameDef,
  getMascotDef,
  getRankShortLabel,
  getSignatureOpponentsForGame,
  getSuitSymbol,
  resolveDeckId,
  resolveWorldId,
} from './core/catalog';
import type {
  CameraMode,
  Card,
  DeckId,
  GameId,
  MascotId,
  PlayerTableEmoteId,
  PokerTableDebugState,
  SaveState,
  SeatCompass6Max,
  Suit,
  TableLayoutMode,
  WorldId,
} from './core/types';
import {
  resolveSeatCompass,
  type ClubTableConfig,
  type CompletedTrickHold,
  type DirectorGameplayBeat,
  type PartnerDecisionPosture,
  type RivalActionBeat,
  type SelectedCardPreview,
  type StructuredCoachHint,
  type TableSceneVisualState,
  type VisualRivalSeat,
} from './games/adapter';
import {
  BLACKJACK_DEALER_CARD_STEP_MS,
  BROADCAST_TURN_COMPREHENSION_MAX_MS,
  BROADCAST_TURN_COMPREHENSION_MIN_MS,
  EDGE_SWIPE_SAFE_INSET_PX,
  GO_FISH_CPU_ASK_DWELL_MS,
  OLD_MAID_PULL_PLUCK_PX,
  PILE_SPLAY_HOLD_MS,
  POST_HUMAN_LAYDOWN_SETTLE_MS,
  SPECTATOR_TURN_BEAT_MS,
  WAR_PEEL_COMMIT_THRESHOLD,
  type BroadcastPacePreset,
  type BystanderReactionExpr,
  type BystanderWatchTarget,
  type CamaraderieEmotion,
  type CamaraderieReaction,
  type HumanTimingDecisionSpec,
  type MicroVictoryBeat,
  type PostHandShowdownCallback,
  type RivalThinkingPhase,
  type TablePaceSetting,
  type WarChoreographyState,
} from './games/BroadcastTelemetryContract';
import type {
  MultiGameController,
  StepExecutionResult,
} from './games/MultiGameController';

type MultiGameControllerCtor = (typeof import('./games/MultiGameController'))['MultiGameController'];
let cachedMultiGameControllerCtor: MultiGameControllerCtor | null = null;
let multiGameControllerPromise: Promise<MultiGameControllerCtor> | null = null;

async function loadMultiGameControllerCtor(): Promise<MultiGameControllerCtor> {
  if (cachedMultiGameControllerCtor) return cachedMultiGameControllerCtor;
  if (!multiGameControllerPromise) {
    multiGameControllerPromise = import('./games/MultiGameController').then((mod) => {
      cachedMultiGameControllerCtor = mod.MultiGameController;
      return mod.MultiGameController;
    });
  }
  return multiGameControllerPromise;
}
import {
  buildAllInEquityStateFromHud,
  classifyViewportProfile,
  createBroadcastChrome,
  createBroadcastDirector,
  getGameBroadcastProfile,
  resolveBroadcastCameraViewMode,
  resolveHumanReadingCpuDwellMs,
  type BanterPriority,
  type BroadcastAudioBridge,
  type BroadcastCameraViewMode,
  type BroadcastChrome,
  type BroadcastDirector,
  type BroadcastGameBugState,
  type BroadcastOrientation,
  type BroadcastShowdownBlackjackBreakdown,
  type BroadcastShowdownBlackjackHand,
  type BroadcastShowdownGinBreakdown,
  type BroadcastShowdownPokerBreakdown,
  type BroadcastShowdownPokerPot,
  type BroadcastShowdownRevealedHand,
  type BroadcastShowdownStanding,
  type BroadcastShowdownState,
  type BroadcastSuitAccent,
  type DecisionBeatCameraSpec,
  type MacroShowcaseReason,
  type ReactionCutawayEmotion,
  type TableCamSnapshot,
  type XRayBluffConfession,
  type XRayReplayStep,
  type XRayTurningPoint,
} from './presentation';
import { purgeStaleAssetCaches, registerPwaServiceWorker } from './pwa/updater';
import type {
  HandCardScreenBound,
  TableStackScreenBound,
} from './scene/cards/CardInstancedPool';
import type {
  ChipTransferSpec,
  DirectorExpressionKey,
  LobbySpatialTargetKind,
} from './scene/DirectorVisualContract';
import {
  createTableStage,
  type DirectorGameplayBeatType,
  type TableStage,
} from './scene/index';
import type { LobbyUtilityId } from './scene/lobby/DiegeticLobbyStage';
import type {
  CameraFocusState,
  KeyboardFocusCue,
  SeatScreenProjection,
  StagedHandCardSelection,
} from './scene/TableStage';
import type { DiegeticControlHit } from './scene/tables/TableRegistry';
import { loadCustomPhoto } from './storage/photoStore';
import {
  DEFAULT_HERO_DECK_ID,
  DEFAULT_HERO_WORLD_ID,
  SAVE_STORAGE_KEY,
  clearResumableMatchMeta,
  getCameraIntensity,
  getFourColorSuitMode,
  getGamePaceMultiplier,
  getHandedness,
  getHighlightLegalMoves,
  getHouseRules,
  getManualTableReplies,
  getOddsMode,
  getPacePreset,
  getPreferredSortMode,
  getTablePace,
  getVenueColdOpensEnabled,
  loadResumableMatchMeta,
  loadSaveState,
  recordHandCompletion,
  recordUniversalMatchCompletion,
  saveResumableMatchMeta,
  scaleMsByGamePace,
  updateGameplayOptions,
  updateHouseRules,
  updateSaveAudio,
  updateSaveProfile,
  updateSavedCasinoBankroll,
  type ExtendedSaveState,
  type GameplayOptions,
  type HouseRulesOptions,
} from './storage/saveStore';
import {
  getVariantsForGame,
  renderParlorFolioModal,
  renderParlorTableChrome,
  renderPregameSetupModal,
  renderStartScreenHub,
  type FolioTabId,
  type ParlorTableChromeState,
  type PostHandLedgerHandle,
  type TableConsolePopoverId,
} from './ui';
import {
  hasSeenGameQuickStart,
  mountBeginnerQuickStartOverlay,
  renderHomeConfirmModal,
} from './ui/ParlorFolios';
import {
  closePokerBetDrawer,
  formatWarSpoilsCallout,
  isPokerBetDrawerOpen,
  resetCasinoChromeTransientState,
  syncBroadcastPostRenderChrome,
  syncLiveCameraProjectionChrome,
} from './ui/ParlorTableChrome';

type TableStageCycle2Ext = TableStage & {
  setHandVisible?: (visible: boolean) => void;
  setXRayTableSnapshot?: (snapshot: unknown) => void;
  setFourColorSuits?: (enabled: boolean) => void;
  applyThumbCameraDrag?: (dx: number, dy: number) => void;
  releaseThumbCameraDrag?: (vx: number, vy: number) => void;
  triggerPlayerLaydownFollow?: (durationMs?: number) => void;
  setRivalThinkingPhase?: (seatOrId: string, phase: RivalThinkingPhase) => void;
  setBystanderWatchTarget?: (target: BystanderWatchTarget | null) => void;
  setWarChoreography?: (choreo: WarChoreographyState | null) => void;
  setMicroVictoryBeat?: (beat: MicroVictoryBeat | null) => void;
  applyCamaraderieReactions?: (reactions: CamaraderieReaction[]) => void;
  applySilentReactions?: (reactions: unknown) => void;
  setDecisionBeatLensOffset?: (spec: DecisionBeatCameraSpec | null) => void;
  getVisibleMainPassSeatIds?: () => string[];
  getOverheadPitchFeather?: () => number;
  triggerHandUpgradePulse?: (cardIds: string[]) => void;
};

type AudioEngineExt = AudioEngine & {
  unlockFromUserGesture?: () => Promise<boolean>;
  setActiveGame?: (gameId: GameId | null) => void;
  setClutchMode?: (level01: number) => void;
  playPlayerTableEmoteFoley?: (id: PlayerTableEmoteId) => Promise<void>;
  playGoFishBeat?: (
    beat: 'ask' | 'hit' | 'go_fish',
    seatCompass?: AnySeatCompass,
    cardCount?: number,
    toCompass?: AnySeatCompass,
  ) => Promise<void>;
  playPokerBetAction?: (
    action: 'check' | 'call' | 'bet' | 'raise' | 'all_in' | 'fold',
    seatCompass?: AnySeatCompass,
    opts?: { betRatioPot?: number },
  ) => Promise<void>;
  playShowdownCardFlip?: (
    seatIndex: number,
    totalSeats: number,
    opts?: { seatCompass?: AnySeatCompass; isWinner?: boolean },
  ) => Promise<void>;
  playHoldemHandUpgrade?: (
    tier: 'pair' | 'two_pair' | 'trips' | 'monster',
    opts?: { street?: string; isFlopCascade?: boolean },
  ) => Promise<void>;
  triggerPreClimaxSilenceDrop?: (durationMs?: number) => void;
  playRivalThinkFidget?: (seatCompass?: AnySeatCompass, mascotId?: MascotId, opts?: { isCasino?: boolean; intensity01?: number }) => Promise<void>;
  playGinMeldCountTick?: (stepIndex: number, isComplete?: boolean, seatCompass?: AnySeatCompass) => Promise<void>;
  playWarSplitRevealSting?: (isTie: boolean, isRoyal?: boolean, seatCompass?: AnySeatCompass) => Promise<void>;
  playHotStreakFanfare?: (multiplier: number) => Promise<void>;
  playCareerCoinTally?: (stepIndex: number, isFinal?: boolean) => Promise<void>;
  getTrackList?: () => ReturnType<AudioEngine['getSnapshot']>['tracks'];
  getMusicLoopMode?: () => ReturnType<AudioEngine['getSnapshot']>['musicLoopMode'];
  setMusicLoopMode?: (m: 'radio' | 'loop_one') => void;
};

type BroadcastDirectorExt = BroadcastDirector & {
  setActionStatement?: (spec: Record<string, unknown>, nowMs: number) => void;
  requestCardLaydownReveal?: (req: { gameId?: GameId; headline?: string | null; holdMs?: number }, nowMs?: number) => { accepted?: boolean; shotRequest?: unknown };
  requestWarFourthCardReveal?: (req: { awaitingSpoilsCollect?: boolean; holdMs?: number }, nowMs?: number) => { accepted?: boolean; shotRequest?: unknown };
  requestChipRailMacro?: (req: { gameId?: GameId; focusSeatOrId?: string | null; holdMs?: number }, nowMs?: number) => { accepted?: boolean; shotRequest?: unknown };
  syncEliminatedSeats?: (seatIds: readonly string[]) => void;
};

type ClubTableConfigWithHouseRules = ClubTableConfig & {
  houseRules?: Partial<HouseRulesOptions>;
};

const HIDDEN_INFO_NO_UNDO_GAMES = new Set<GameId>([
  'go_fish',
  'classic_war',
  'crazy_eights',
  'old_maid',
  'gin_rummy',
  'hearts',
  'poker_holdem',
  'blackjack',
]);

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
    const validDeck =
      parsed.deckId && DECKS_CATALOG.some((d) => d.id === resolveDeckId(parsed.deckId as DeckId))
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
      getSeatScreenProjections: () => SeatScreenProjection[];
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
      openPostHandPreview: (forceCompleted?: boolean) => void;
      reorderHandCard: (cardId: string, toIndex: number) => string[] | null;
      selectHandCard: (cardIdOrClickKey: string | null) => SelectedCardPreview | null;
      previewCardAction: (cardIdOrClickKey: string) => SelectedCardPreview | null;
      commitSelectedCard: () => Promise<void>;
      cycleHandSort: () => void;
      hastenCpuBeat: () => void;
      setCameraMode: (mode: CameraMode) => void;
      setCameraViewMode: (mode: BroadcastCameraViewMode) => void;
      getCameraViewMode: () => BroadcastCameraViewMode;
      setRawStagePreset?: (preset: string) => void;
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
      onLobbyFanScrub?: (cardIndex: number, totalCards?: number) => void;
      getCameraBudgetTelemetry?: () => ReturnType<BroadcastDirector['getCameraBudgetTelemetry']>;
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
  'peacock',
  'chameleon',
];

const VALID_MASCOT_ID_SET = new Set<string>(FALLBACK_LINEUP);
const MASCOT_DISPLAY_ALIASES: Record<string, MascotId> = {
  gus: 'barnaby',
  cleo: 'vesper',
  pip: 'pip',
  glimmer: 'pip',
  hank: 'mochi',
  shelldon: 'aldous',
  hector: 'bramwell',
  rocco: 'rocco',
  jinx: 'rocco',
  sunny: 'clover',
  beau: 'peacock',
  camille: 'chameleon',
};

function canonicalizeMascotId(raw: unknown): MascotId | null {
  if (typeof raw !== 'string') return null;
  const clean = raw.trim().toLowerCase();
  if (!clean) return null;
  if (VALID_MASCOT_ID_SET.has(clean)) return clean as MascotId;
  return MASCOT_DISPLAY_ALIASES[clean] ?? null;
}

function formatCasinoDollar(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, amount) : 0;
  const hasCents = Math.abs(safe - Math.round(safe)) > 0.004;
  return `$${
    hasCents
      ? safe.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
      : Math.round(safe).toLocaleString('en-US')
  }`;
}

function formatSignedCasinoDollar(delta: number, zeroLabel = 'PUSH'): string {
  if (!Number.isFinite(delta) || Math.abs(delta) < 0.004) return zeroLabel;
  return delta > 0
    ? `+${formatCasinoDollar(delta)}`
    : `-${formatCasinoDollar(Math.abs(delta))}`;
}

function normalizeCasinoCurrencyText(text: string): string {
  return text
    .replace(/\$-(\d[\d,]*(?:\.\d+)?)/g, '-$$$1')
    .replace(/([+-]?\$)(\d[\d,]*)\.(\d)(?!\d)/g, '$1$2.$30');
}

function normalizePartnerLineup(
  incoming: readonly MascotId[],
  previous: readonly MascotId[] = [],
): [MascotId, MascotId, MascotId] {
  const out: MascotId[] = [];
  for (const raw of [...incoming, ...previous, ...FALLBACK_LINEUP]) {
    const m = canonicalizeMascotId(raw);
    if (m && !out.includes(m)) out.push(m);
    if (out.length === 3) break;
  }
  return out as [MascotId, MascotId, MascotId];
}

export function buildMatchOpponentRoster(
  gameId: GameId,
  playerCount: 1 | 2 | 3 | 4 | 5 | 6,
  incoming: readonly MascotId[],
  previous: readonly MascotId[] = [],
): MascotId[] {
  const desiredCount =
    gameId === 'blackjack'
      ? Math.max(0, Math.min(3, playerCount - 1))
      : Math.max(1, Math.min(5, playerCount - 1));
  if (desiredCount === 0) return [];
  const out: MascotId[] = [];
  for (const raw of [...incoming, ...previous, ...FALLBACK_LINEUP]) {
    const m = canonicalizeMascotId(raw);
    if (m && !out.includes(m)) out.push(m);
    if (out.length === desiredCount) break;
  }
  return out;
}

export function resolveDesiredTableLayoutMode(
  gameId: GameId,
  playerCount: 1 | 2 | 3 | 4 | 5 | 6,
): TableLayoutMode {
  if (gameId === 'poker_holdem' && playerCount >= 5) return 'poker_6max';
  if (gameId === 'blackjack' && playerCount >= 4) return 'poker_6max';
  return 'classic_4';
}

const BJ_DEALER_MASCOT_PREFERENCE: readonly MascotId[] = [
  'vesper',
  'aldous',
  'bramwell',
  'mochi',
  'barnaby',
];

/**
 * Ensures Casino Blackjack always presents the North House Dealer (Cleo by default) cleanly
 * above the dealer cards while mapping tablemates strictly to West/East side seats
 * so North Dealer never collides with tablemates or renders `1000 pts • 0c`.
 */
export function normalizeCasinoVisualState(visual: TableSceneVisualState): TableSceneVisualState {
  if (visual.gameId !== 'blackjack') return visual;
  const map6MaxToCardinal = (c6?: SeatCompass6Max, fallback?: SeatCompass): SeatCompass => {
    if (c6 === 'west_near' || c6 === 'west_far') return 'west';
    if (c6 === 'east_near' || c6 === 'east_far') return 'east';
    if (c6 === 'north') return 'north';
    return fallback === 'west' || fallback === 'east' ? fallback : 'west';
  };
  let dealerSeat: VisualRivalSeat | null = null;
  const westTablemates: VisualRivalSeat[] = [];
  const eastTablemates: VisualRivalSeat[] = [];
  const usedMascots = new Set<MascotId>();
  for (const r of visual.rivals) {
    const isDealer =
      r.playerId === 'dealer' ||
      Boolean(r.isDealer) ||
      /^dealer$/i.test(r.secondaryLabel?.trim() ?? '');
    usedMascots.add(r.mascotId);
    if (isDealer) {
      dealerSeat = {
        ...r,
        seatCompass: 'north',
        compass: 'north',
        seatCompass6Max: 'north',
        isDealer: true,
        secondaryLabel: r.secondaryLabel || 'Dealer',
      };
      continue;
    }
    const cardinal = map6MaxToCardinal(r.seatCompass6Max, r.seatCompass ?? r.compass);
    const normalizedSeat: VisualRivalSeat = {
      ...r,
      seatCompass: cardinal,
      compass: cardinal,
    };
    if (cardinal === 'east') {
      eastTablemates.push(normalizedSeat);
    } else {
      westTablemates.push(normalizedSeat);
    }
  }
  if (!dealerSeat) {
    const preferredFromHud = visual.blackjackHud?.dealerMascotId;
    const dealerMascot =
      (preferredFromHud && !usedMascots.has(preferredFromHud) ? preferredFromHud : undefined) ??
      BJ_DEALER_MASCOT_PREFERENCE.find((m) => !usedMascots.has(m)) ??
      'vesper';
    const dealerDef = getMascotDef(dealerMascot);
    const rawDealerName =
      visual.blackjackHud?.dealerName?.replace(/\s*\(Dealer\)\s*$/i, '').trim() ?? '';
    const dealerLabelName =
      rawDealerName && !/^house\s+dealer$/i.test(rawDealerName)
        ? rawDealerName
        : dealerDef.name;
    dealerSeat = {
      playerId: 'dealer',
      seatIndex: westTablemates.length,
      seatCompass: 'north',
      compass: 'north',
      seatCompass6Max: 'north',
      name: dealerLabelName,
      mascotId: dealerMascot,
      score: 0,
      secondaryLabel: 'Dealer',
      handCount: 0,
      isActiveTurn: visual.blackjackHud?.phase === 'dealer_peek',
      isTargetable: false,
      isSelectedTarget: false,
      isDealer: true,
    };
  }
  // Canonical [West..., North Dealer, East...] ordering matches TableRegistry seats[1]=[N], seats[3]=[W,N,E],
  // avoids 2P chair stacking ([W, E]), and keeps Dealer in a front-facing rear seat on 4P tables!
  const normalizedRivals: VisualRivalSeat[] = [...westTablemates, dealerSeat, ...eastTablemates];
  return {
    ...visual,
    rivals: normalizedRivals,
  };
}

/**
 * Resolve fresh-boot vs carried casino bankroll cleanly per venue stakes:
 * - Uninitialized Poker saves (`pokerBankrollInitialized !== true`) ALWAYS receive the venue's full 50BB buy-in
 *   (Pullman / Aquarium / Conservatory = `$2,500`, Velvet = `$10,000`, Park / Kitchen = `$500`, Turbo = `$1,000`)
 *   so brand-new players NEVER sit short-stacked at `$1,000`!
 */
export function resolveInitialCasinoBankrollForMatch(
  matchConfig: Pick<ClubTableConfig, 'gameId' | 'worldId' | 'variantId' | 'targetMode' | 'startingBankroll'>,
  stats: Pick<SaveState['stats'], 'pokerBankroll' | 'pokerBankrollInitialized' | 'blackjackBankroll'>,
): number | undefined {
  if (typeof matchConfig.startingBankroll === 'number' && Number.isFinite(matchConfig.startingBankroll)) {
    return Math.max(0, Math.floor(matchConfig.startingBankroll));
  }
  if (matchConfig.gameId === 'poker_holdem') {
    const canonWorld = resolveWorldId(matchConfig.worldId);
    const isTurbo = matchConfig.variantId === 'turbo_blinds';
    const venueBuyIn = isTurbo
      ? matchConfig.targetMode === 'quick'
        ? 600
        : matchConfig.targetMode === 'grand'
          ? 2500
          : 1000
      : canonWorld === 'park_bench' || canonWorld === 'kitchen_morning'
        ? matchConfig.targetMode === 'quick'
          ? 300
          : matchConfig.targetMode === 'grand'
            ? 1000
            : 500
        : canonWorld === 'velvet_club'
          ? matchConfig.targetMode === 'quick'
            ? 6000
            : matchConfig.targetMode === 'grand'
              ? 20000
              : 10000
          : matchConfig.targetMode === 'quick'
            ? 1500
            : matchConfig.targetMode === 'grand'
              ? 5000
              : 2500;
    const saved = stats.pokerBankroll;
    const isInitialized = stats.pokerBankrollInitialized === true;
    if (!isInitialized || typeof saved !== 'number' || !Number.isFinite(saved)) {
      return venueBuyIn;
    }
    const bigBlind = isTurbo
      ? 30
      : canonWorld === 'park_bench' || canonWorld === 'kitchen_morning'
        ? 10
        : canonWorld === 'velvet_club'
          ? 200
          : 50;
    const minCarryStack = bigBlind * 10;
    const clampedSaved = Math.max(0, Math.floor(saved));
    return clampedSaved >= minCarryStack ? clampedSaved : venueBuyIn;
  }
  if (matchConfig.gameId === 'blackjack') {
    return typeof stats.blackjackBankroll === 'number' && Number.isFinite(stats.blackjackBankroll)
      ? Math.max(0, Math.floor(stats.blackjackBankroll))
      : undefined;
  }
  return undefined;
}

/**
 * Honest Hero settlement check on Blackjack Dealer Bust (`r6_v3`):
 * Prevents green victory flashes / table cheers / streak ticks when Hero already busted earlier!
 */
export function resolveHeroOutcomeOnDealerBust(
  bjHud: TableSceneVisualState['blackjackHud'],
  bjSnap: TableSceneVisualState['blackjackBroadcastSnapshot'],
): { heroWon: boolean; heroBusted: boolean; heroSurrendered: boolean; netChips: number } {
  const hudHands = bjHud?.playerHandTotals ?? [];
  const snapHands = bjSnap?.humanHands ?? [];
  const hasHudSettled = hudHands.some(
    (h) =>
      typeof h.netPayoutChips === 'number' ||
      Boolean(h.outcome) ||
      h.status === 'busted' ||
      h.status === 'surrendered' ||
      /\bbust\b/i.test(h.totalLabel),
  );
  if (hasHudSettled && hudHands.length > 0) {
    const hasNet = hudHands.some((h) => typeof h.netPayoutChips === 'number');
    const net = hudHands.reduce((s, h) => s + (typeof h.netPayoutChips === 'number' ? h.netPayoutChips : 0), 0);
    const isBusted = (h: (typeof hudHands)[number]) =>
      h.outcome === 'bust' || h.status === 'busted' || /\bbust\b/i.test(h.totalLabel);
    const isSurr = (h: (typeof hudHands)[number]) =>
      h.outcome === 'surrender' || h.status === 'surrendered';
    const isWin = (h: (typeof hudHands)[number]) =>
      h.outcome === 'win' ||
      h.outcome === 'blackjack' ||
      (typeof h.netPayoutChips === 'number' && h.netPayoutChips > 0);
    const allBusted = hudHands.every(isBusted);
    const allSurr = hudHands.every(isSurr);
    const wonAny = hudHands.some(isWin);
    return {
      heroWon: !allBusted && !allSurr && (hasNet ? net > 0 : wonAny),
      heroBusted: allBusted || (!wonAny && hudHands.some(isBusted)),
      heroSurrendered: allSurr,
      netChips: net,
    };
  }
  if (snapHands.length > 0) {
    const hasNet = snapHands.some((h) => typeof h.netPayoutChips === 'number');
    const net = snapHands.reduce((s, h) => s + (typeof h.netPayoutChips === 'number' ? h.netPayoutChips : 0), 0);
    const isBusted = (h: (typeof snapHands)[number]) =>
      h.outcome === 'bust' || h.status === 'busted' || h.total > 21;
    const isSurr = (h: (typeof snapHands)[number]) =>
      h.outcome === 'surrender' || h.status === 'surrendered';
    const isWin = (h: (typeof snapHands)[number]) =>
      h.outcome === 'win' ||
      h.outcome === 'blackjack' ||
      (typeof h.netPayoutChips === 'number' && h.netPayoutChips > 0);
    const allBusted = snapHands.every(isBusted);
    const allSurr = snapHands.every(isSurr);
    const wonAny = snapHands.some(isWin);
    return {
      heroWon: !allBusted && !allSurr && (hasNet ? net > 0 : wonAny),
      heroBusted: allBusted || (!wonAny && snapHands.some(isBusted)),
      heroSurrendered: allSurr,
      netChips: net,
    };
  }
  return { heroWon: true, heroBusted: false, heroSurrendered: false, netChips: 0 };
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
    case 'poker_holdem':
      return 6;
    case 'blackjack':
      return 4;
    case 'go_fish':
    default:
      return 7;
  }
}

function mapBystanderExprToDirector(expr: BystanderReactionExpr): DirectorExpressionKey {
  switch (expr) {
    case 'smug_win':
      return 'smug_win';
    case 'shock_jolt':
      return 'shock_jolt';
    case 'busted_groan':
      return 'busted_groan';
    case 'suspicious_squint':
      return 'gaze_table';
    case 'ear_perk':
    case 'shell_retract':
    case 'glint':
    default:
      return 'tell_signature';
  }
}

function mapCamaraderieEmotionToDirector(emotion: CamaraderieEmotion): DirectorExpressionKey {
  switch (emotion) {
    case 'smug':
    case 'cheer':
      return 'smug_win';
    case 'shock':
      return 'shock_jolt';
    case 'wince':
      return 'busted_groan';
    case 'amused':
    default:
      return 'tell_signature';
  }
}

export const PULLMAN_RAIL_PASS_CYCLE_MS = 7400;

export function mapCamaraderieEmotionToVocalMood(emotion: CamaraderieEmotion): AnimalVocalMood {
  switch (emotion) {
    case 'smug':
      return 'smug';
    case 'shock':
      return 'shock';
    case 'cheer':
      return 'cheer';
    case 'wince':
      return 'salty';
    case 'amused':
    default:
      return 'sly';
  }
}

export function mapMicroVictoryToAudioKind(
  kind: MicroVictoryBeat['kind'],
): MicroWinCelebrationKind {
  switch (kind) {
    case 'go_fish_book':
      return 'go_fish_book';
    case 'old_maid_pair':
      return 'old_maid_pair';
    case 'gin_meld_formed':
      return 'gin_meld_lock';
    case 'wild_eight_slam':
      return 'crazy_eight_wild';
    case 'hearts_qspade':
      return 'qspade';
    case 'hearts_broken':
      return 'hearts_broken';
    case 'war_royal_clash':
    case 'war_near_miss':
      return 'old_maid_pair';
  }
}

export function buildCamaraderieAudioChain(
  reactions: ReadonlyArray<CamaraderieReaction>,
  rivals: ReadonlyArray<{
    playerId: string;
    mascotId: MascotId;
    seatCompass?: SeatCompass;
    compass?: SeatCompass;
  }>,
  opts?: { initialDelayMs?: number; strideMs?: number; excludeSeatIds?: ReadonlyArray<string> },
): CamaraderieReactionItem[] {
  const initialDelayMs = Math.max(0, Math.round(opts?.initialDelayMs ?? 90));
  const strideMs = Math.max(360, Math.round(opts?.strideMs ?? 380));
  const excluded = new Set(opts?.excludeSeatIds ?? []);
  const seenMascots = new Set<MascotId>();
  const out: CamaraderieReactionItem[] = [];

  for (const cr of reactions) {
    if (!cr || cr.seatId === 'human' || cr.seatId === 'south' || excluded.has(cr.seatId)) {
      continue;
    }
    const rival = rivals.find(
      (r) =>
        r.playerId === cr.seatId ||
        r.mascotId === cr.seatId ||
        (r.seatCompass ?? r.compass) === cr.seatId,
    );
    if (!rival || seenMascots.has(rival.mascotId)) continue;
    seenMascots.add(rival.mascotId);
    out.push({
      mascotId: rival.mascotId,
      mood: mapCamaraderieEmotionToVocalMood(cr.emotion),
      seatCompass: rival.seatCompass ?? rival.compass ?? 'north',
      delayMs: initialDelayMs + out.length * strideMs,
    });
  }
  return out;
}

function isAnySplitPreset(preset: string | null | undefined): boolean {
  return preset === 'split_screen_duel' || preset === 'diagonal_split';
}

function pickTankFoleyForMascot(mascotId?: MascotId): BroadcastMicroFoleyId {
  switch (mascotId) {
    case 'barnaby':
    case 'rocco':
      return 'hoof_tap';
    case 'clover':
    case 'pip':
      return 'tail_thump';
    case 'vesper':
    case 'aldous':
    case 'mochi':
      return 'chip_riffle';
    default:
      return 'chair_creak';
  }
}

function formatShortCardChip(card: Card): string {
  return `${getRankShortLabel(card.rank)}${getSuitSymbol(card.suit)}`;
}

function detectViewportBroadcastOrientation(): {
  orientation: BroadcastOrientation;
  width: number;
  height: number;
  isMobileViewport: boolean;
} {
  const width = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const height = typeof window !== 'undefined' ? window.innerHeight : 800;
  const orientation: BroadcastOrientation = width > height && height <= 540 ? 'landscape' : 'portrait';
  const isMobileViewport = width <= 860 || height <= 540;
  return { orientation, width, height, isMobileViewport };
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
    case 'old_maid_hover_tension':
      mappedType = 'old_maid_hover_tell';
      break;
    case 'war_tie_clash':
    case 'war_tie_buildup':
    case 'war_burn_step':
    case 'war_spoils_reveal':
    case 'go_fish_wish':
    case 'gofish_hook_armed':
    case 'gofish_caught_on_line':
    case 'hearts_moon_watch':
    case 'hearts_queen_danger':
    case 'match_point_tension':
    case 'lead_change':
    case 'poker_all_in_runout':
    case 'poker_river_sweat':
    case 'poker_bluff_caught':
    case 'blackjack_natural_21':
    case 'blackjack_split_spotlight':
    case 'blackjack_double_down_flip':
      mappedType = 'big_score_or_book';
      break;
    case 'gin_knock_reveal_buildup':
    case 'gin_layoff_cascade':
      mappedType = 'hand_showdown_start';
      break;
    case 'go_fish_refill':
      mappedType = beat.actorId && beat.actorId !== 'human' ? 'rival_draw' : null;
      break;
    case 'crazy_eights_recycle':
    case 'war_recycle_won_pile':
      mappedType = 'hand_deal_shuffle';
      break;
    case 'crazy_draw_chain':
    case 'crazy_eights_one_card_alert':
    case 'poker_hero_tank':
    case 'blackjack_dealer_peek_suspense':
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
      allowCameraCue: true,
    },
    postExpressions,
    postActions,
  };
}

function formatSuitUpperName(suit: Suit): string {
  switch (suit) {
    case 'spades':
      return 'SPADES';
    case 'hearts':
      return 'HEARTS';
    case 'diamonds':
      return 'DIAMONDS';
    case 'clubs':
      return 'CLUBS';
  }
}

/**
 * Minimum upward vertical drag distance (px) required before Classic War's corner-peel gesture
 * engages and cancels a normal tap on the player's draw stack.
 */
export const WAR_CORNER_PEEL_MIN_DRAG_PX = 24;

export const POKER_HOLE_SQUEEZE_REVEAL_THRESHOLD = 0.7;
export const POKER_DOUBLE_TAP_CHECK_MAX_MS = 320;
export const POKER_FOLD_FLICK_MIN_DY_PX = 75;

export function isPointInPokerHoleCardZone(
  clientX: number,
  clientY: number,
  vw: number,
  vh: number,
  handBounds: readonly HandCardScreenBound[] = [],
): boolean {
  const hitBound = handBounds.some(
    (b) =>
      Number.isFinite(b.minX) &&
      Number.isFinite(b.maxX) &&
      b.maxX > b.minX + 6 &&
      clientX >= b.minX - 18 &&
      clientX <= b.maxX + 18 &&
      clientY >= b.minY - 18 &&
      clientY <= b.maxY + 18,
  );
  if (hitBound) return true;
  return (
    clientX >= vw * 0.24 &&
    clientX <= vw * 0.76 &&
    clientY >= vh * 0.54 &&
    clientY <= vh * 0.9
  );
}

export function shouldEngageWarCornerPeel(
  startX: number,
  startY: number,
  curX: number,
  curY: number,
): boolean {
  const dragUpPx = Math.max(0, startY - curY);
  if (dragUpPx < WAR_CORNER_PEEL_MIN_DRAG_PX) return false;
  return Math.abs(curX - startX) <= dragUpPx * 0.85;
}

/**
 * Keeps the live tabletop quiet (<= 4 HUD pieces) by suppressing redundant floating Show Bugs
 * whenever the table already shows the state diegetically or on the player ledger.
 */
export function shouldShowLiveBroadcastGameBug(
  visual: TableSceneVisualState,
  opts?: {
    oldMaidEyesOverCardsActive?: boolean;
    actionClubDirectionChanged?: boolean;
    actionClubReverseFlashSeq?: number;
  },
): boolean {
  switch (visual.gameId) {
    case 'classic_war':
      return true;
    case 'hearts':
      return true;
    case 'gin_rummy': {
      // Standard Gin Deadwood lives solely inside the unified bottom-left player ledger (zero duplicate DW pill!).
      // [BUG-056] Oklahoma Gin surfaces a crisp persistent `KNOCK ≤ X` / `GIN ONLY` (+ `♠ 2×` when active!) chip in Row-0!
      return (
        /oklahoma/i.test(visual.scorepad.gameTitle) ||
        /oklahoma/i.test(visual.tableTracker?.sheetTitle ?? '')
      );
    }
    case 'go_fish':
      // Books & Pond are already visible on medallions + felt pond (zero redundant 4th Books pill!)
      return false;
    case 'old_maid':
      return true;
    case 'crazy_eights': {
      const wild = visual.activeWildSuit;
      const topCard = visual.centerCards[visual.centerCards.length - 1]?.card;
      const explicitWildDeclared = (
        visual as TableSceneVisualState & { crazyEightsWildDeclared?: boolean }
      ).crazyEightsWildDeclared;
      const isWildDeclared =
        typeof explicitWildDeclared === 'boolean'
          ? explicitWildDeclared
          : Boolean(wild && (!topCard || topCard.rank === 8 || topCard.suit !== wild));
      const oneCardRival =
        (visual.oneCardDangerSeats && visual.oneCardDangerSeats.length > 0) ||
        visual.rivals.some((r) => r.handCount === 1);
      // [BUG-057 + Stage 11 R2]: Crazy Eights Action Club 3P/4P live `↻ CW` / `↺ CCW` direction indicator in Row-0!
      const c8HudPre = visual.crazyEightsHud;
      const dirMatch = visual.tableTracker?.sheetSubtitle?.match(
        /Turn Order:\s*(Counter-Clockwise|Clockwise|CCW|CW)\b/i,
      );
      const actionClubDir: 'cw' | 'ccw' | null = c8HudPre?.isActionClub
        ? c8HudPre.direction === -1
          ? 'ccw'
          : 'cw'
        : dirMatch
          ? /ccw|counter/i.test(dirMatch[1])
            ? 'ccw'
            : 'cw'
          : null;
      const showActionClubDir = Boolean(
        actionClubDir !== null ||
          opts?.actionClubDirectionChanged ||
          (opts?.actionClubReverseFlashSeq ?? 0) > 0,
      );
      // Always populate the sculpted top obsidian cornice bay in Crazy Eights (`ACTIVE SUIT` / `WILD SUIT` / `CW`/`CCW`) so it never renders blank black!
      return Boolean(isWildDeclared || oneCardRival || showActionClubDir || visual.gameId === 'crazy_eights');
    }
    case 'poker_holdem':
      return true;
    case 'blackjack':
      return true;
  }
}

export function buildBroadcastGameBug(
  visual: TableSceneVisualState,
  opts?: {
    oldMaidEyesOverCardsActive?: boolean;
    actionClubDirectionChanged?: boolean;
    actionClubReverseFlashSeq?: number;
  },
): BroadcastGameBugState {
  const hasTacticalChip = Boolean(
    (visual.gameId === 'gin_rummy' &&
      ((visual.isHumanTurn && visual.ginFirstUpcardOption?.canPass) || visual.coin.enabled)) ||
      (visual.gameId === 'go_fish' && visual.coin.visible && visual.coin.enabled) ||
      visual.gameId === 'old_maid' ||
      (visual.gameId === 'crazy_eights' && visual.canHoldAndPass) ||
      (visual.gameId === 'classic_war' &&
        visual.phase !== 'match_over' &&
        visual.coin.enabled &&
        visual.humanHand.length > 1 &&
        !visual.humanHand[0]?.faceDown &&
        !visual.warTieStage?.active &&
        !visual.coin.armed),
  );

  switch (visual.gameId) {
    case 'classic_war': {
      const wt = visual.warTieStage;
      const warHud = visual.classicWarHud;
      if (wt?.active || warHud?.warState === 'war_burn' || warHud?.warState === 'war_flip') {
        const depth = Math.max(1, warHud?.warDepth ?? wt?.warDepth ?? 1);
        const pot = Math.max(2, warHud?.potAtStake ?? wt?.potSizeAtStake ?? 0);
        return {
          gameId: 'classic_war',
          primaryText: `⚔ WAR #${depth}`,
          secondaryText: `${pot} AT STAKE`,
          isPulse: true,
          hasTacticalChip,
        };
      }
      const humanCards =
        warHud?.humanCards ??
        (visual.warVisualState
          ? visual.warVisualState.humanDrawPileCount + visual.warVisualState.humanWonPileCount
          : undefined);
      const rivalCards =
        warHud?.rivalCards ??
        (visual.warVisualState
          ? visual.warVisualState.cpuDrawPileCount + visual.warVisualState.cpuWonPileCount
          : undefined);
      const scorePair =
        typeof humanCards === 'number' && typeof rivalCards === 'number'
          ? `${humanCards}–${rivalCards}`
          : undefined;
      if (warHud?.mode === 'blitz26') {
        const roundNum = Math.max(1, warHud.roundNumber || 1);
        const maxRounds = Math.max(26, warHud.maxRounds || 26);
        return {
          gameId: 'classic_war',
          primaryText: `BLITZ R${roundNum}/${maxRounds}`,
          secondaryText: scorePair,
          isPulse: roundNum >= maxRounds - 2 || Boolean(visual.coin.armed),
          hasTacticalChip,
        };
      }
      if (warHud?.mode === 'tactical') {
        return {
          gameId: 'classic_war',
          primaryText: 'TACTICAL WAR',
          secondaryText: scorePair,
          isPulse: Boolean(visual.coin.armed),
          hasTacticalChip,
        };
      }
      const roundMatch = visual.tableTracker?.buttonLabel.match(/R(\d+)/i);
      const roundNum = warHud?.roundNumber ?? (roundMatch ? Number(roundMatch[1]) : 1);
      return {
        gameId: 'classic_war',
        primaryText: scorePair ? 'CLASSIC WAR' : `⚔ DUEL • R${roundNum}`,
        secondaryText: scorePair,
        isPulse: Boolean(visual.coin.armed),
        hasTacticalChip,
      };
    }

    case 'hearts': {
      const ht = visual.tableTracker?.heartsTracker;
      const heartsHud = visual.heartsHud;
      const heartsBroken = Boolean(heartsHud?.heartsBroken ?? ht?.heartsBroken);
      const queenOut = Boolean(heartsHud?.queenOfSpadesPlayed ?? ht?.queenTaken);
      if (visual.phase === 'passing_cards' || heartsHud?.phase === 'passing') {
        const dirRaw =
          heartsHud?.passDirection ??
          ((visual.diegeticPrompt ?? '').match(/\b(left|right|across)\b/i)?.[1]?.toLowerCase() as
            | 'left'
            | 'right'
            | 'across'
            | undefined);
        const dirText =
          dirRaw === 'left'
            ? 'PASS LEFT'
            : dirRaw === 'right'
              ? 'PASS RIGHT'
              : dirRaw === 'across'
                ? 'PASS ACROSS'
                : 'PASS 3 CARDS';
        return {
          gameId: 'hearts',
          primaryText: dirText,
          secondaryText: heartsHud?.jackOfDiamondsEnabled ? 'J♦ -10 · ♥ LOCKED' : '♥ LOCKED',
          isPulse: false,
          hasTacticalChip,
        };
      }
      const isRoundEndedHearts =
        visual.phase === 'hand_over' ||
        visual.phase === 'match_over' ||
        heartsHud?.phase === 'hand_over' ||
        heartsHud?.phase === 'match_over';
      return {
        gameId: 'hearts',
        primaryText: heartsBroken ? '♥ BROKEN' : '♥ LOCKED',
        secondaryText: heartsHud?.jackOfDiamondsEnabled
          ? queenOut
            ? 'Q♠ OUT · J♦ -10'
            : 'Q♠ LIVE · J♦ -10'
          : queenOut
            ? 'Q♠ TAKEN'
            : 'Q♠ IN PLAY',
        isPulse: !isRoundEndedHearts && heartsBroken && !queenOut,
        hasTacticalChip,
      };
    }

    case 'old_maid': {
      const omHud = visual.oldMaidHud;
      const laidPairs =
        omHud?.pairsLaidTotal ??
        (visual.tableTracker?.seatGroups ?? []).reduce((sum, sg) => sum + sg.sets.length, 0);
      if (omHud?.isFinalTwo && omHud.phase !== 'game_over') {
        return {
          gameId: 'old_maid',
          primaryText: 'FINAL TWO',
          secondaryText: '50/50',
          isPulse: true,
          focusVignette: false,
          hasTacticalChip,
        };
      }
      return {
        gameId: 'old_maid',
        primaryText: '♠ OLD MAID',
        secondaryText: `${laidPairs} ${laidPairs === 1 ? 'PAIR' : 'PAIRS'}`,
        focusVignette: false,
        hasTacticalChip,
      };
    }

    case 'gin_rummy': {
      // [BUG-056] Oklahoma Gin persistent compact `KNOCK ≤ X` / `GIN ONLY` + `♠ 2×` Row-0 status badge
      if (
        /oklahoma/i.test(visual.scorepad.gameTitle) ||
        /oklahoma/i.test(visual.tableTracker?.sheetTitle ?? '')
      ) {
        const sub = visual.scorepad.subtitle || '';
        const sheetTitle = visual.tableTracker?.sheetTitle || '';
        const sheetSub = visual.tableTracker?.sheetSubtitle || '';
        const knockMatch =
          sub.match(/Knock\s*≤\s*(\d+)/i) ??
          sheetTitle.match(/KNOCK\s*≤\s*(\d+)/i) ??
          sheetSub.match(/KNOCK\s*≤\s*(\d+)/i) ??
          visual.coin.subLabel?.match(/≤\s*(\d+)/);
        const isGinOnly =
          /Gin\s+Only|Straight\s+Gin|\(0\s*DW\)/i.test(sub) ||
          /GIN\s+ONLY/i.test(sheetTitle) ||
          /GIN\s+ONLY/i.test(sheetSub) ||
          visual.coin.topLabel === 'GIN ONLY' ||
          (knockMatch !== null && Number(knockMatch[1]) === 0);
        const knockLimit = isGinOnly
          ? 0
          : knockMatch
            ? Math.max(1, Math.min(10, Number(knockMatch[1])))
            : 10;
        const doubleSpades =
          /2×\s*♠|♠\s*2×/i.test(sub) ||
          /2×\s*♠|♠\s*2×/i.test(sheetTitle) ||
          /2×\s*♠|♠\s*2×/i.test(sheetSub);
        const okStockCount = Math.max(
          0,
          Math.round(visual.ginHud?.stockRemaining ?? visual.pond?.count ?? 0),
        );
        return {
          gameId: 'gin_rummy',
          primaryText: `STOCK ${okStockCount}`,
          knockLimit,
          doubleSpades,
          isReady: Boolean(doubleSpades || isGinOnly),
          isPulse: false,
          hasTacticalChip,
        };
      }
      const dw = visual.humanHud?.ginDeadwood;
      const pts = dw?.points ?? 0;
      const isGin = dw?.status === 'gin' || (dw !== undefined && pts === 0);
      const isKnockReady = dw?.status === 'knock_ready' || isGin || (dw !== undefined && pts <= 10);
      const meterPct = Math.round(Math.max(8, Math.min(100, (1 - Math.min(pts, 40) / 40) * 100)));
      return {
        gameId: 'gin_rummy',
        primaryText: `DW ${pts}`,
        secondaryText: isGin ? 'GIN READY' : isKnockReady ? 'KNOCK READY' : undefined,
        isReady: isKnockReady,
        isPulse: isGin,
        meterPct,
        hasTacticalChip,
      };
    }

    case 'go_fish': {
      const groups = visual.tableTracker?.seatGroups ?? [];
      const humanCount = groups.find((g) => g.isHuman)?.sets.length ?? 0;
      const isBooks = !(visual.tableTracker?.buttonLabel ?? '').startsWith('Sets');
      if (visual.rivals.length > 1) {
        const totalSets = groups.reduce((sum, g) => sum + g.sets.length, 0);
        return {
          gameId: 'go_fish',
          primaryText: `🐟 ${totalSets} / 13 ${isBooks ? 'BOOKS' : 'SETS'}`,
          hasTacticalChip,
        };
      }
      const bestRival = groups
        .filter((g) => !g.isHuman)
        .reduce((mx, g) => Math.max(mx, g.sets.length), 0);
      return {
        gameId: 'go_fish',
        primaryText: `🐟 ${isBooks ? 'BOOKS' : 'SETS'} ${humanCount}–${bestRival}`,
        hasTacticalChip,
      };
    }

    case 'crazy_eights': {
      const wild = visual.activeWildSuit;
      const topCard = visual.centerCards[visual.centerCards.length - 1]?.card;
      const topCardSuit = topCard?.suit;
      const explicitWildDeclared = (
        visual as TableSceneVisualState & { crazyEightsWildDeclared?: boolean }
      ).crazyEightsWildDeclared;
      const isWildDeclared =
        typeof explicitWildDeclared === 'boolean'
          ? explicitWildDeclared
          : Boolean(wild && (!topCard || topCard.rank === 8 || topCard.suit !== wild));
      const c8Hud = visual.crazyEightsHud;
      const activeSuit = c8Hud?.activeSuit ?? wild ?? topCardSuit;
      const isRoundEndedC8 =
        visual.phase === 'hand_over' ||
        visual.phase === 'match_over' ||
        c8Hud?.phase === 'hand_over' ||
        c8Hud?.phase === 'match_over';
      const oneCardRival =
        !isRoundEndedC8 &&
        ((c8Hud?.oneCardWarningSeatIds && c8Hud.oneCardWarningSeatIds.length > 0) ||
          (visual.oneCardDangerSeats && visual.oneCardDangerSeats.length > 0) ||
          visual.rivals.some((r) => r.handCount === 1));
      const c8StockCount = Math.max(
        0,
        Math.round(c8Hud?.stockCount ?? visual.pond?.count ?? 0),
      );
      const c8StockSecondary = !isRoundEndedC8 ? `STOCK ${c8StockCount}` : undefined;
      // [BUG-057 + Stage 11 R2]: Crazy Eights Action Club 3P/4P live `↻ CW` / `↺ CCW` turn-direction & Jack Reverse flash seq
      const dirMatch = visual.tableTracker?.sheetSubtitle?.match(
        /Turn Order:\s*(Counter-Clockwise|Clockwise|CCW|CW)\b/i,
      );
      const turnDirection: 'cw' | 'ccw' | undefined = isRoundEndedC8
        ? undefined
        : c8Hud?.isActionClub
          ? c8Hud.direction === -1
            ? 'ccw'
            : 'cw'
          : dirMatch
            ? /ccw|counter/i.test(dirMatch[1])
              ? 'ccw'
              : 'cw'
            : undefined;
      const reverseFlashSeq: number | undefined = turnDirection
        ? typeof opts?.actionClubReverseFlashSeq === 'number'
          ? Math.max(0, Math.round(opts.actionClubReverseFlashSeq))
          : turnDirection === 'ccw' || opts?.actionClubDirectionChanged
            ? 1
            : 0
        : undefined;
      if (activeSuit && (c8Hud?.wildDeclared ?? isWildDeclared)) {
        return {
          gameId: 'crazy_eights',
          primaryText: `WILD ${getSuitSymbol(activeSuit)} ${formatSuitUpperName(activeSuit)}`,
          secondaryText: c8StockSecondary,
          turnDirection,
          reverseFlashSeq,
          alertText: oneCardRival ? '1 CARD!' : undefined,
          isPulse: !isRoundEndedC8,
          isReady: true,
          hasTacticalChip,
        };
      }
      return {
        gameId: 'crazy_eights',
        primaryText: activeSuit
          ? turnDirection
            ? `${getSuitSymbol(activeSuit)} ${formatSuitUpperName(activeSuit)}`
            : `SUIT: ${getSuitSymbol(activeSuit)} ${formatSuitUpperName(activeSuit)}`
          : 'CRAZY 8s',
        secondaryText: c8StockSecondary,
        turnDirection,
        reverseFlashSeq,
        alertText: oneCardRival ? '1 CARD!' : undefined,
        isPulse: oneCardRival,
        hasTacticalChip,
      };
    }

    case 'poker_holdem': {
      const hud = visual.pokerHud;
      const snap = visual.pokerBroadcastSnapshot;
      const rawStreet = (snap?.street ?? hud?.streetLabel ?? 'preflop').toLowerCase();
      // Check `'pre'` BEFORE `'flop'` so `'preflop'` NEVER matches `'flop'` and prints `'FLOP'` with 0 board cards!
      const pokerStreet: BroadcastGameBugState['pokerStreet'] = rawStreet.includes('showdown')
        ? 'SHOWDOWN'
        : rawStreet.includes('river')
          ? 'RIVER'
          : rawStreet.includes('turn')
            ? 'TURN'
            : rawStreet.includes('pre')
              ? 'PRE'
              : rawStreet.includes('flop')
                ? 'FLOP'
                : 'PRE';
      const rawPot = hud?.potSize ?? snap?.potChips ?? 0;
      const pot = Math.max(
        0,
        Math.round(rawPot > 0 ? rawPot : pokerStreet === 'SHOWDOWN' ? (hud?.showdownReveal?.potChips ?? 0) : 0),
      );
      const blindsText = hud?.blindsLabel?.trim() || '10/20';
      const isAllIn = Boolean(hud?.isAllInRunout || snap?.allInRunout);
      return {
        gameId: 'poker_holdem',
        primaryText: `POT $${pot.toLocaleString('en-US')}`,
        secondaryText: pokerStreet,
        pokerBlindsText: blindsText,
        pokerPotAmount: pot,
        pokerStreet,
        pokerAllIn: isAllIn,
        isPulse: isAllIn,
        hasTacticalChip: false,
      };
    }

    case 'blackjack': {
      const hud = visual.blackjackHud;
      const snap = visual.blackjackBroadcastSnapshot;
      const shoeRemaining = Math.max(
        0,
        Math.round(hud?.shoeRemaining ?? snap?.shoe.remainingCards ?? 312),
      );
      const bankroll = Math.max(0, hud?.bankroll ?? snap?.humanBankrollChips ?? 1000);
      const betAmount = Math.max(
        0,
        Math.round((hud?.currentBet ?? 0) + (hud?.sideBet21Plus3Chips ?? 0)),
      );
      const totalHands = Math.max(
        1,
        hud?.playerHandTotals?.length ?? snap?.humanHands?.length ?? 1,
      );
      // BroadcastChrome.ts expects 1-based `blackjackActiveHandIndex` (`HAND 1/2`, `HAND 2/2`)!
      const activeHandIdx1Based = Math.min(
        totalHands,
        Math.max(1, (hud?.activeSplitHandIndex ?? snap?.activeSplitIndex ?? 0) + 1),
      );
      const isPeeking = Boolean(
        hud?.dealerPeekBeat === 'peeking_ace' || hud?.dealerPeekBeat === 'peeking_ten',
      );
      return {
        gameId: 'blackjack',
        primaryText: `BANK ${formatCasinoDollar(bankroll)}`,
        secondaryText: betAmount > 0 ? `BET ${formatCasinoDollar(betAmount)}` : undefined,
        alertText: hud?.cutCardReached ? 'CUT CARD' : undefined,
        blackjackShoeRemaining: shoeRemaining,
        blackjackBankroll: bankroll,
        blackjackBetAmount: betAmount > 0 ? betAmount : undefined,
        blackjackActiveHandIndex: totalHands > 1 ? activeHandIdx1Based : undefined,
        blackjackTotalHands: totalHands > 1 ? totalHands : undefined,
        isPulse: isPeeking,
        hasTacticalChip: false,
      };
    }
  }
}

/**
 * Guarantees spoken broadcast banter is ALWAYS a complete grammatical sentence <= 52 chars
 * (ZERO mid-clause truncation on Desktop OR Mobile, whether raw > 52 chars or upstream-clamped!).
 */
export function ensureCompleteBanterSentence(rawHeadline: string, maxChars = 52): string {
  const clean = rawHeadline.replace(/\s+/g, ' ').trim();
  if (!clean) return '';

  const needsSentenceSnap =
    clean.length > maxChars || (clean.length >= Math.max(36, maxChars - 6) && !/[.!?…"”'’)]$/.test(clean));
  if (!needsSentenceSnap) return clean;

  const windowSlice = clean.slice(0, maxChars).trimEnd();
  // 1. Prefer snapping to the last complete sentence boundary (. ! ?) inside maxChars
  const sentenceMatches = Array.from(windowSlice.matchAll(/[.!?](?=\s|$)/g));
  const lastSentence = sentenceMatches.length > 0 ? sentenceMatches[sentenceMatches.length - 1] : null;
  if (lastSentence && typeof lastSentence.index === 'number' && lastSentence.index >= 14) {
    return windowSlice.slice(0, lastSentence.index + 1).trim();
  }

  // 2. Fall back to the last clean clause boundary (— , ; :) >= 18 chars and punctuate cleanly
  const clauseMatches = Array.from(windowSlice.matchAll(/[—,:;](?=\s|$)/g));
  const lastClause = clauseMatches.length > 0 ? clauseMatches[clauseMatches.length - 1] : null;
  if (lastClause && typeof lastClause.index === 'number' && lastClause.index >= 18) {
    const stem = windowSlice
      .slice(0, lastClause.index)
      .replace(/[\s,—:;–-]+$/, '')
      .trim();
    if (stem.length >= 14) {
      return /[.!?]$/.test(stem) ? stem : `${stem}!`;
    }
  }

  // 3. Single-clause > maxChars fallback: snap cleanly to the last complete word boundary (never mid-word!)
  const wordBudget = Math.max(8, maxChars - 1);
  let candidate = clean.slice(0, wordBudget);
  if (clean.length > wordBudget && !/\s/.test(clean[wordBudget])) {
    const lastSpace = candidate.lastIndexOf(' ');
    if (lastSpace >= 10) {
      candidate = candidate.slice(0, lastSpace);
    }
  }
  candidate = candidate.replace(/[\s,—:;–-]+$/, '').trim();
  const danglingTail = /\s+(?:a|an|the|to|of|in|on|at|for|with|and|or|but|by|from|my|your|our|that|this|across|over|under|i'm|you're|we're|it's)$/i;
  while (danglingTail.test(candidate) && candidate.length > 14) {
    candidate = candidate.replace(danglingTail, '').replace(/[\s,—:;–-]+$/, '').trim();
  }
  if (!candidate) return windowSlice;
  return /[.!?]$/.test(candidate) ? candidate : `${candidate}.`;
}

export interface StageVisualSyncMaskOptions {
  nowMs: number;
  humanLaydownSettleUntilMs: number;
  crazyEightsLegalGlintUntilMs: number;
  xrayWarCounts?: { humanCount: number; rivalCount: number } | null;
}

/**
 * Pure stage visual mask enforcing:
 * 1. Full >= 420ms post-human laydown settle lock (masks `rivals[].isActiveTurn = false` so TableStage never auto-pans at t=0ms!).
 * 2. 3P Go Fish Pond unblock (masks `rivals[].isSelectedTarget = false` when Pond is clickable or no rival is targetable).
 * 3. Crazy Eights rejected Stock tap feedback (keeps Stock raycast clickable + applies golden `isHinted` glint on playable cards).
 * 4. Classic War X-Ray scrub live deck-count chip sync (`pond.count` + `war-draw-cpu` `sealLabel` update live on every turn detent!).
 */
export function resolveStageVisualStateForSync(
  visual: TableSceneVisualState,
  opts: StageVisualSyncMaskOptions,
): TableSceneVisualState {
  const suppressRivalAutoPan = opts.nowMs < opts.humanLaydownSettleUntilMs;
  const releaseGoFishPondFocus =
    visual.gameId === 'go_fish' &&
    visual.rivals.length > 1 &&
    visual.phase === 'playing' &&
    (visual.pond.isClickable || !visual.rivals.some((r) => r.isTargetable));
  const keepCrazyStockClickableForReject =
    visual.gameId === 'crazy_eights' &&
    visual.isHumanTurn &&
    visual.phase === 'playing' &&
    visual.pond.visible &&
    !visual.pond.isClickable;
  const applyCrazyLegalGlint =
    visual.gameId === 'crazy_eights' &&
    visual.isHumanTurn &&
    visual.phase === 'playing' &&
    opts.nowMs < opts.crazyEightsLegalGlintUntilMs;
  const applyWarXRayCounts =
    visual.gameId === 'classic_war' && Boolean(opts.xrayWarCounts);

  if (
    !suppressRivalAutoPan &&
    !releaseGoFishPondFocus &&
    !keepCrazyStockClickableForReject &&
    !applyCrazyLegalGlint &&
    !applyWarXRayCounts
  ) {
    return visual;
  }

  const nextRivals =
    suppressRivalAutoPan || releaseGoFishPondFocus || applyWarXRayCounts
      ? visual.rivals.map((r, idx) => ({
          ...r,
          isActiveTurn: suppressRivalAutoPan ? false : r.isActiveTurn,
          isSelectedTarget: releaseGoFishPondFocus ? false : r.isSelectedTarget,
          ...(applyWarXRayCounts && opts.xrayWarCounts && idx === 0
            ? {
                score: opts.xrayWarCounts.rivalCount,
                handCount: opts.xrayWarCounts.rivalCount,
              }
            : {}),
        }))
      : visual.rivals;

  let nextPond = keepCrazyStockClickableForReject
    ? { ...visual.pond, isClickable: true, shimmer: false }
    : visual.pond;

  let nextTableStacks = visual.tableStacks;
  let nextHumanHud = visual.humanHud;

  if (applyWarXRayCounts && opts.xrayWarCounts) {
    const hc = Math.max(0, Math.round(opts.xrayWarCounts.humanCount));
    const rc = Math.max(0, Math.round(opts.xrayWarCounts.rivalCount));
    nextPond = {
      ...nextPond,
      visible: hc > 0,
      count: hc,
    };
    const filteredStacks = visual.tableStacks.filter(
      (st) => st.id !== 'war-spoils-human' && st.id !== 'war-spoils-cpu',
    );
    const existingCpuDeck = filteredStacks.find((st) => st.id === 'war-draw-cpu');
    if (rc > 0) {
      if (existingCpuDeck) {
        nextTableStacks = filteredStacks.map((st) =>
          st.id === 'war-draw-cpu' ? { ...st, sealLabel: String(rc) } : st,
        );
      } else {
        const placeholderCard =
          visual.centerCards[0]?.card ??
          visual.humanHand[0]?.card ?? { id: 'spades-14', suit: 'spades' as const, rank: 14 as const };
        nextTableStacks = [
          ...filteredStacks,
          {
            id: 'war-draw-cpu',
            ownerId: visual.rivals[0]?.playerId ?? 'cpu-1',
            ownerCompass: 'north',
            stackKind: 'war_deck',
            side: 'right',
            cards: [placeholderCard],
            faceUp: false,
            sealLabel: String(rc),
            sealColor: '#9E1B22',
          },
        ];
      }
    } else {
      nextTableStacks = filteredStacks.filter((st) => st.id !== 'war-draw-cpu');
    }
    if (nextHumanHud) {
      const prefix = nextHumanHud.summaryLabel.split(/[•·]/)[0]?.trim() || 'You';
      nextHumanHud = {
        ...nextHumanHud,
        summaryLabel: `${prefix} • ${hc} cards`,
      };
    }
  }

  const nextHumanHand = applyCrazyLegalGlint
    ? visual.humanHand.map((h) => (h.isPlayable ? { ...h, isHinted: true } : h))
    : visual.humanHand;

  return {
    ...visual,
    rivals: nextRivals,
    pond: nextPond,
    tableStacks: nextTableStacks,
    humanHud: nextHumanHud,
    humanHand: nextHumanHand,
  };
}

/**
 * Pure Portrait 3P Go Fish Ask-Cam target-lock predicate:
 * Releases immediately whenever `pond.isClickable` ("Go Fish! Tap center Pond to draw")
 * or zero rivals are targetable so the center Pond glides smoothly back onto screen!
 */
export function shouldLockGoFishPortraitTarget(
  visual: TableSceneVisualState,
  opts: {
    mode: AppMode;
    activeShowdown: boolean;
    tableCamActive: boolean;
    cameraMode: CameraMode;
    viewportWidth: number;
    viewportHeight: number;
  },
): boolean {
  return (
    opts.mode === 'table' &&
    visual.gameId === 'go_fish' &&
    visual.rivals.length > 1 &&
    visual.phase === 'playing' &&
    visual.isHumanTurn &&
    !visual.pond.isClickable &&
    visual.rivals.some((r) => r.isTargetable) &&
    !opts.activeShowdown &&
    !opts.tableCamActive &&
    opts.cameraMode !== 'topdown' &&
    opts.viewportWidth < opts.viewportHeight
  );
}

/**
 * Enforces authentic Poker-TV CPU thinking pauses (`snap >= 550ms`, `consider >= 1050ms`, `dramatic >= 1850ms`)
 * including Trick 1's very first CPU turn right after Human's lead (`>= 420ms settle + >= 550ms snap = >= 970ms` total!).
 */
export function resolveEnforcedCpuThinkMs(
  timing: Pick<HumanTimingDecisionSpec, 'tier' | 'thinkMs'>,
  dramaThinkMs: number | undefined,
  pacePreset: BroadcastPacePreset,
  isFirstCpuAfterHuman: boolean,
): number {
  const rawThinkMs = Number.isFinite(timing.thinkMs)
    ? timing.thinkMs
    : Number.isFinite(dramaThinkMs)
      ? dramaThinkMs!
      : 550;
  // Producer 95/100 Pacing Law: Normal ('broadcast') slows human reading cadence by ~1.35-1.55x
  // so players comfortably track every play & banter exchange, while Fast ('snappy') stays crisp!
  const scaledThinkMs =
    pacePreset === 'broadcast'
      ? Math.round(rawThinkMs * 1.35)
      : pacePreset === 'cinema'
        ? Math.round(rawThinkMs * 1.45)
        : Math.round(rawThinkMs);
  const tierFloorMs =
    pacePreset === 'snappy'
      ? timing.tier === 'dramatic'
        ? 1150
        : timing.tier === 'consider'
          ? 650
          : isFirstCpuAfterHuman
            ? 550
            : 340
      : timing.tier === 'dramatic'
        ? 2350
        : timing.tier === 'consider'
          ? 1420
          : 780;
  return Math.max(tierFloorMs, scaledThinkMs);
}

export class ClassicsApp {
  private readonly appShell = document.getElementById('app') as HTMLElement;
  private readonly stageRoot = document.getElementById('stage-root') as HTMLElement;
  private readonly uiRoot = document.getElementById('ui-root') as HTMLElement;
  private readonly modalRoot = document.getElementById('modal-root') as HTMLElement;
  private readonly broadcastRoot: HTMLElement;

  private save: ExtendedSaveState;
  private config: ClubTableConfigWithHouseRules;
  private audioEngine: AudioEngine;
  private tableStage: TableStage;
  private broadcastDirector: BroadcastDirector;
  private broadcastChrome: BroadcastChrome;

  private mode: AppMode = 'lobby';
  private controller: MultiGameController | null = null;
  private stagedFolioConfig: ClubTableConfigWithHouseRules | null = null;
  private partnerLineup: [MascotId, MascotId, MascotId] = ['barnaby', 'vesper', 'pip'];
  private hasUserCustomizedRivals = false;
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
  private cpuStepSeq = 0;
  private lastCpuProgressAtMs = 0;
  private cpuAutoKickTimer: ReturnType<typeof setTimeout> | null = null;
  private isFolioOpen = false;
  private runToken = 0;
  private recordedHandKeys = new Set<string>();
  private customCardBackUrl?: string;
  private slowPlayNeedleTimer: ReturnType<typeof setTimeout> | null = null;
  private ephemeralChromeTimer: ReturnType<typeof setTimeout> | null = null;
  private broadcastTickTimer: ReturnType<typeof setInterval> | null = null;
  private pullmanRailPassLeadTimer: ReturnType<typeof setTimeout> | null = null;
  private pullmanRailPassTimer: ReturnType<typeof setInterval> | null = null;
  private lobbyFanObserver: MutationObserver | null = null;
  private lastLobbyFanIndex = -1;
  private lastHandScrubCardId: string | null = null;
  private lastHandScrubTsMs = 0;
  private humanMicroWinStreak = 0;
  private lastSyncedMinHandY = -1;

  private seenColdOpenWorlds = new Set<WorldId>();
  private humanTurnStartedAtMs = 0;
  private lastBroadcastBanterKey = '';
  private lastBroadcastLayoutKey = '';
  private macroMedallionHoldUntilMs = 0;
  private macroMedallionHoldTimer: ReturnType<typeof setTimeout> | null = null;
  private atmosphereResetTimer: ReturnType<typeof setTimeout> | null = null;
  private lastBroadcastChyronKey = '';
  private lastOldMaidTellChyronExpiresAtMs = 0;
  private lastOldMaidHoverHudSig = '';
  private omDesktopHoverDonorId: string | null = null;
  private omDesktopHoverSlot = -1;
  private lastPendingGoFishReplyKey = '';
  private lastGhostSlipId = '';
  private lastWarSpoilsKey = '';
  private lastGoFishHandoverKey = '';
  private deferGoFishBeat2Audio = false;
  private lastGoFishBonusResyncKey = '';
  private lastCrazyRecycleKey = '';
  private lastCrazyActionClubBeatKey = '';
  private lastCrazyActionAudioMs = 0;
  private lastHeartsBrokenPulseKey = '';
  private lastHeartsMoonWatchKey = '';
  private lastWarChoreographyKey = '';
  private lastWarDuelCameraKey = '';
  private lastLaydownRevealSeq = -1;
  private lastWarFourthCardRevealSeq = -1;
  private lastClutchLevel01 = 0;
  private lastClutchHushAtMs = 0;
  private lastClutchDecidingCardKey = '';
  private lastClutchPotSweepKey = '';
  private lastPersistentReactionSigBySeat = new Map<string, string>();
  private lastPersistentReactionRefreshAtBySeat = new Map<string, number>();
  private lastTellFoleyAtMs = 0;
  private lastBossCrownVictoryKey = '';
  private lastTableEmoteAtMs = 0;
  private lastHotStreakFanfareCount = 0;
  private lastMicroVictoryId = '';
  private lastDweltMicroVictoryId = '';
  private lastCamaraderieKey = '';
  private qSpadeShockFiredThisHand = false;
  private qSpadeStingFiredThisHand = false;
  private lastGoFishCaughtChimeMs = 0;
  private lastCrazyRecycleAudioMs = 0;
  private themeApplySeq = 0;
  private themeApplyInFlight: Promise<void> | null = null;
  private themeApplyQueuedOpts: { partnerPreviewId?: MascotId } | null = null;
  private activeXRayWarCounts: { humanCount: number; rivalCount: number } | null = null;
  private activeShowdownSummary: ReturnType<MultiGameController['getPostHandSummary']> | null = null;
  private activePileSplayTimer: ReturnType<typeof setTimeout> | null = null;
  private pileSplayActive = false;
  private ginShowdownTimers: Array<ReturnType<typeof setTimeout>> = [];
  private reactionCutawayTimers: Array<ReturnType<typeof setTimeout>> = [];
  private cardLandingTimer: ReturnType<typeof setTimeout> | null = null;
  private humanLaydownSettleUntilMs = 0;
  private lastHumanLaidCardBeforeCpu = false;
  private crazyEightsLegalGlintUntilMs = 0;
  private crazyEightsLegalGlintTimer: ReturnType<typeof setTimeout> | null = null;
  private ephemeralFeedbackTimer: ReturnType<typeof setTimeout> | null = null;
  private ephemeralTableFeedback: {
    reason: string;
    timestamp: number;
    cardId?: string;
    target?: string;
    tone?: 'error' | 'status';
  } | null = null;
  private fullscreenSettleTimer: ReturnType<typeof setTimeout> | null = null;
  private oldMaidEyesOverCardsDonor: string | null = null;
  private goFishTargetLockKey: string | null = null;
  private isSyncingGoFishTelemetry = false;
  private actionClubDirectionReversedThisHand = false;
  private lastActionClubTurnDir: 'cw' | 'ccw' | null = null;
  private actionClubReverseFlashSeq = 0;
  private lastSplitScreenTriggerKey = '';
  private lastMicroWinChoreoHoldMs = 0;
  private lastDecisionLensSig = '';
  private oldMaidLensYawSteerActive = false;
  private oldMaidBaseEyesFov: number | null = null;
  private isThumbCamDragging = false;
  private pwaUpdateReady = false;
  private warNormalSweepTimer: ReturnType<typeof setTimeout> | null = null;
  private warSpoilsHoldActive = false;
  private warSpoilsEarliestCollectAtMs = 0;
  private warSpoilsEarlyWakeup: (() => void) | null = null;
  private lastWarChampionFlipAudioMs = -Infinity;
  private lastRivalActionKey = '';
  private lastRivalActionAtMs = 0;
  private lastPokerStreetBeatKey = '';
  private lastPokerSplitPotBeatKey = '';
  private lastPokerAiReraiseSeq = -1;
  private lastPokerAiBetStreetKey = '';
  private lastPokerAiBetActorId = '';
  private lastBlackjackPeekBeatKey = '';
  private lastBlackjackDealerRunoutKey = '';
  private lastBlackjackDealerBustKey = '';
  private lastBlackjackCutCardHand = -1;
  private prevBlackjackShoeRemaining = -1;
  private prevBlackjackDealerHoleRevealed = false;
  private lastPokerNotifiedHandNumber = -1;
  private lastPokerStareDownSeq = -1;
  private lastPokerUpgradeGlintKey = '';
  private lastGoFishWishFlashSeq = -1;
  private lastGinMeldCompletedSeq = -1;
  private lastGinRivalMoveSeq = -1;
  private lastBjRevealStepKey = '';
  private lastBjChipSettlementSeq = -1;
  private lastSunnyTailThumpKey = '';
  private lastPokerRiverSweatCueKey = '';
  private lastBjDoublePeelCueKey = '';
  private pokerStareDownTimer: ReturnType<typeof setTimeout> | null = null;
  private pokerShowdownRevealTimer: ReturnType<typeof setTimeout> | null = null;
  private stareDownHintRetired = false;
  private stareDownAudioFiredViaBridge = false;
  private cutCardFlickFiredViaBridge = false;
  private lastBlackjackDealerBustCelebratedHand = -1;
  private pokerPeekedHandNumber = -1;
  private isContinuousCardSqueezeActive = false;
  private pendingStareDownAudioOpts: Parameters<AudioEngine['startStareDown']>[0] | null = null;
  private pausedMatchSession: {
    controller: MultiGameController;
    config: ClubTableConfig;
    lastCompletedTrickSnapshot: CompletedTrickHold | null;
    handReplaySnapshots: Array<{
      turn: number;
      hands: BroadcastShowdownRevealedHand[];
      snapshot: unknown;
    }>;
  } | null = null;
  private handReplaySnapshots: Array<{
    turn: number;
    hands: BroadcastShowdownRevealedHand[];
    snapshot: unknown;
  }> = [];

  private getTableStageExt(): TableStageCycle2Ext {
    return this.tableStage as TableStageCycle2Ext;
  }

  private getAudioExt(): AudioEngineExt {
    return this.audioEngine as AudioEngineExt;
  }

  private getBroadcastExt(): BroadcastDirectorExt | undefined {
    return this.broadcastDirector as BroadcastDirectorExt | undefined;
  }

  private playPostHandCareerAudio(
    hotStreak: number,
    hotMult: number,
    careerDelta: number | null,
    tallyDelaysMs: readonly number[],
  ): void {
    const audioToken = this.runToken;
    if (hotStreak >= 2 && hotMult > 1 && hotStreak > this.lastHotStreakFanfareCount) {
      this.lastHotStreakFanfareCount = hotStreak;
      setTimeout(() => {
        if (audioToken !== this.runToken || this.mode !== 'table') return;
        void this.getAudioExt().playHotStreakFanfare?.(hotMult);
      }, 740);
    } else if (hotStreak === 0) {
      this.lastHotStreakFanfareCount = 0;
    }
    if ((careerDelta ?? 0) > 0) {
      tallyDelaysMs.forEach((delayMs, idx) => {
        setTimeout(() => {
          if (audioToken !== this.runToken || this.mode !== 'table') return;
          const isFinal = idx === tallyDelaysMs.length - 1;
          void this.getAudioExt().playCareerCoinTally?.(isFinal ? 2 : idx, isFinal);
        }, delayMs);
      });
    }
  }

  private recordTurnReplaySnapshot(visual: TableSceneVisualState): void {
    if (visual.phase === 'hand_over' || visual.phase === 'match_over') return;
    const humanCards = visual.humanHand.map((h) => formatShortCardChip(h.card));
    const humanKey = humanCards.join(',');
    const prev = this.handReplaySnapshots[this.handReplaySnapshots.length - 1];
    const centerIds = visual.centerCards.map((c) => c.card.id).join(',');
    const prevSnap = prev?.snapshot as { humanKey?: string; centerIds?: string } | undefined;
    if (prevSnap && prevSnap.humanKey === humanKey && prevSnap.centerIds === centerIds) {
      return;
    }
    const turnNum = this.handReplaySnapshots.length + 1;
    const hands: BroadcastShowdownRevealedHand[] = [
      {
        seatName: this.save.profile.playerName || 'You',
        cards: humanCards,
      },
    ];
    const humanCardsRaw = visual.humanHand.map((h) => h.card);
    const discardTop =
      visual.centerCards.length > 0
        ? visual.centerCards[visual.centerCards.length - 1]?.card ?? null
        : null;
    this.handReplaySnapshots.push({
      turn: turnNum,
      hands,
      snapshot: {
        turnNumber: turnNum,
        humanKey,
        centerIds,
        discardTop,
        deadwoodBySeat: humanCardsRaw.length > 0 ? { south: humanCardsRaw } : undefined,
        humanHand: humanCardsRaw,
        centerCards: visual.centerCards.map((c) => ({
          id: c.id,
          card: c.card,
          faceUp: c.faceUp,
          compass: c.compass,
        })),
        pondCount: visual.pond.count,
      },
    });
    if (this.handReplaySnapshots.length > 48) {
      this.handReplaySnapshots.shift();
    }
  }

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

    const defaultDeck: DeckId = prefs.deckId ?? DEFAULT_HERO_DECK_ID;

    this.config = {
      gameId: 'go_fish',
      variantId: 'classic',
      playerCount: 2,
      opponents: [...this.partnerLineup],
      difficulty: 'club',
      targetMode: 'standard',
      worldId: prefs.worldId ?? DEFAULT_HERO_WORLD_ID,
      deckId: defaultDeck,
      jumboIndex: this.save.profile.jumboIndex,
      // Default to tactile manual Pond picking in live play unless player explicitly enabled Auto-Draw Pond!
      autoPond: this.explicitAutoPondPref ?? false,
      interactiveTableMode: getManualTableReplies(this.save),
      houseRules: getHouseRules(this.save),
    };
    this.audioEngine = createAudioEngine(this.save.audio);
    this.tableStage = createTableStage();
    this.tableStage.getDirectorApi?.()?.setVocalEnvelopeProvider?.((mascotId) =>
      this.audioEngine.getActiveVocalEnvelope?.(mascotId) ?? 0,
    );

    // Mount dedicated sibling #broadcast-root inside #app so ParlorTableChrome re-renders NEVER destroy Table-Cam or riffle capture!
    let bcRoot = document.getElementById('broadcast-root');
    if (!bcRoot) {
      bcRoot = document.createElement('div');
      bcRoot.id = 'broadcast-root';
      bcRoot.className = 'broadcast-root';
      if (this.appShell && this.modalRoot && this.modalRoot.parentNode === this.appShell) {
        this.appShell.insertBefore(bcRoot, this.modalRoot);
      } else if (this.appShell) {
        this.appShell.appendChild(bcRoot);
      }
    }
    this.broadcastRoot = bcRoot;

    const broadcastAudioBridge: BroadcastAudioBridge = createCompleteBroadcastAudioBridge({
      audioEngine: this.audioEngine,
      getVisualState: () => this.controller?.getVisualState?.() ?? null,
      onStareDownFired: (opts) => {
        this.stareDownAudioFiredViaBridge = true;
        const merged = this.pendingStareDownAudioOpts
          ? { ...opts, ...this.pendingStareDownAudioOpts }
          : opts;
        this.pendingStareDownAudioOpts = null;
        return merged;
      },
      onCutCardFlickFired: () => {
        this.cutCardFlickFiredViaBridge = true;
      },
    });

    this.broadcastDirector = createBroadcastDirector({
      preferences: {
        cameraIntensity: getCameraIntensity(this.save),
        oddsMode: getOddsMode(this.save),
        pacePreset: getPacePreset(this.save),
        handedness: getHandedness(this.save),
      },
      audioBridge: broadcastAudioBridge,
      onBeatLeaseExpired: () => this.handleBroadcastWatchdogExpired(),
    });
    // Stage 4 Producer Mandate: 100% ZERO talking/vocal foley & ZERO word-salad banter permanently.
    this.broadcastDirector.setVoiceFoleyEnabled(false);
    this.broadcastDirector.setZeroWordSaladMode?.(true);
    const vp = detectViewportBroadcastOrientation();
    if (typeof document !== 'undefined') {
      document.body.dataset.viewportProfile = classifyViewportProfile(vp.width, vp.height);
    }
    this.broadcastDirector.setOrientation(vp.orientation, { width: vp.width, height: vp.height });
    if (typeof document !== 'undefined') {
      this.broadcastDirector.watchdog.attachDocumentVisibility(document, () => performance.now());
    }

    this.broadcastChrome = createBroadcastChrome({
      onTableCamPointerDown: (nowMs: number) => {
        this.applyTableCamSnapshotToStage(this.broadcastDirector.onTableCamPointerDown(nowMs));
        this.renderBroadcastHud();
      },
      onTableCamPointerUp: (nowMs: number) => {
        this.applyTableCamSnapshotToStage(this.broadcastDirector.onTableCamPointerUp(nowMs));
        this.renderBroadcastHud();
      },
      onTableCamPointerCancel: () => {
        this.applyTableCamSnapshotToStage(this.broadcastDirector.onTableCamPointerCancel());
        this.renderBroadcastHud();
      },
      onTableCamToggleLock: () => {
        this.applyTableCamSnapshotToStage(this.broadcastDirector.onTableCamToggleLock());
        this.renderBroadcastHud();
      },
      onDealNextHand: () => this.handleShowdownNextHand(),
      onToggleXRay: () => {
        const next = this.broadcastDirector.toggleShowdownXRay();
        if (next?.xrayOpen) {
          void this.audioEngine.playBroadcastInstantReplaySting?.();
          const curStep = next.replaySteps[next.selectedReplayIndex];
          this.getTableStageExt().setXRayTableSnapshot?.(curStep?.tableSnapshot ?? null);
          this.syncXRayWarCountsOverlay(curStep?.tableSnapshot ?? null);
        } else {
          void this.audioEngine.playMenuUiFoley('toggle_snap');
          this.getTableStageExt().setXRayTableSnapshot?.(null);
          this.syncXRayWarCountsOverlay(null);
        }
        // [Auditor `[BUG-C4-P0-17]`]: Lock pure `steepTableOnlyOverhead: true` felt view while
        // X-Ray / Slow-Mo Replay is open so rivals NEVER appear decapitated behind the top cornice bar!
        if (this.activeShowdownSummary) {
          const director = this.tableStage.getDirectorApi?.();
          const liveXRayVis = this.controller?.getVisualState?.();
          const normXRayRivals = liveXRayVis ? normalizeCasinoVisualState(liveXRayVis).rivals : [];
          const isRockSteadyXRayGame =
            this.config.gameId === 'hearts' ||
            this.config.gameId === 'crazy_eights' ||
            this.config.gameId === 'poker_holdem' ||
            this.config.gameId === 'blackjack' ||
            this.config.gameId === 'go_fish' ||
            this.config.gameId === 'gin_rummy' ||
            this.config.gameId === 'old_maid' ||
            this.config.gameId === 'classic_war';
          const keepMultiSeatXRayOverhead = Boolean(
            isRockSteadyXRayGame &&
              normXRayRivals.length >= 2 &&
              getCameraIntensity(this.save) !== 'steady',
          );
          // Stage 12 Critic Sweep #3 #2 Fix (`step_29_shot_1/2`): On solo 2P rock-steady games
          // (Old Maid / Classic War / Gin Rummy / Solo BJ / 2P Poker / 2P Go Fish / 2P C8), keep
          // straight-on `iso_actor_0deg (preserveFeltContext: true)` BOTH when opening AND closing
          // X-Ray/Replay so the seated rival is NEVER decapitated or left with a floating-torso gap!
          const keepSoloZeroDegXRay = Boolean(
            isRockSteadyXRayGame &&
              normXRayRivals.length === 1 &&
              (this.config.gameId === 'old_maid' || !normXRayRivals[0]?.seatDeparted) &&
              getCameraIntensity(this.save) !== 'steady',
          );
          if (keepSoloZeroDegXRay) {
            director?.setShot?.({
              preset: 'iso_actor_0deg',
              focusSeatOrId: normXRayRivals[0]?.playerId ?? 'north',
              preserveFeltContext: true,
              steepTableOnlyOverhead: false,
              shallowDofBokeh: false,
              blendMs: next?.xrayOpen ? 120 : 180,
              holdMs: 0,
            });
          } else {
            director?.setShot?.({
              preset: next?.xrayOpen || keepMultiSeatXRayOverhead ? 'overhead_felt_action' : 'table_cam',
              steepTableOnlyOverhead: Boolean(next?.xrayOpen || keepMultiSeatXRayOverhead),
              shallowDofBokeh: false,
              blendMs: next?.xrayOpen ? 160 : keepMultiSeatXRayOverhead ? 0 : 280,
              holdMs: 0,
            });
          }
          director?.setFeltTacticalBloom?.(true);
        }
        this.syncDirectorMultiFeeds();
        this.renderBroadcastHud();
      },
      onScrubReplayTurn: (stepIndex: number) => {
        const next = this.broadcastDirector.scrubShowdownReplay(stepIndex);
        const curStep = next?.replaySteps[next.selectedReplayIndex];
        this.getTableStageExt().setXRayTableSnapshot?.(curStep?.tableSnapshot ?? null);
        this.syncXRayWarCountsOverlay(curStep?.tableSnapshot ?? null);
        this.renderBroadcastHud();
      },
      onDismissBanter: () => {
        this.broadcastDirector.dismissBanter();
        this.renderBroadcastHud();
      },
      onDismissSplitScreen: () => {
        this.broadcastDirector?.dismissActiveSplitScreen?.(performance.now());
        this.renderBroadcastHud();
      },
      onAdvanceShowdownResultBeat: () => {
        (
          this.broadcastDirector as BroadcastDirector & {
            advanceShowdownToResultStrip?: () => unknown;
          }
        )?.advanceShowdownToResultStrip?.();
        this.renderBroadcastHud();
      },
      onRematch: () => {
        this.handleRematchFromTable();
      },
      onReturnLobby: () => {
        void this.audioEngine.play('ui_click');
        this.returnToLobby();
      },
      onDualMonitorAsk: (seatId: string) => {
        if (!this.controller || this.mode !== 'table') return;
        const vis = this.controller.getVisualState();
        if (this.config.gameId === 'go_fish') {
          const switched = this.handleGoFishRivalTargetSwitch(seatId, {
            allowCommitIfAlreadySelected: false,
            fromEdgeCue: false,
          });
          if (!switched) {
            // If already targeted and a card/rank is selected, commit the Go Fish ask cleanly!
            const selectedCardId =
              this.stagedHandCard?.cardId ??
              vis.humanHand.find((h) => h.isSelected)?.card.id ??
              vis.selectedCardId ??
              null;
            if (selectedCardId) {
              this.handleGoFishDragAsk(selectedCardId, seatId);
            }
          }
        }
      },
      onScissorRectsChanged: ({ pipRectNorm, dualMonitorRectsNorm }) => {
        const dir = this.tableStage.getDirectorApi?.();
        if (!dir) return;
        const bcNow = this.broadcastDirector.getRenderState(performance.now());
        const liveVisNow = this.controller?.getVisualState?.() ?? null;
        const activeStagePresetForPip = dir.getShotState?.().activePreset ?? '';
        const isWideMultiRivalPreset =
          !activeStagePresetForPip ||
          activeStagePresetForPip === 'classic_seated' ||
          activeStagePresetForPip === 'master_establishing' ||
          activeStagePresetForPip === 'establishing';
        const stageVisibleMainSeats = this.syncBroadcastSafeAreaAndVisibleSeats(liveVisNow);
        const normPipSeat = (bcNow.pipFeed?.seatId ?? '').trim().toLowerCase();
        const isDuplicateMainPassPip = Boolean(
          normPipSeat &&
            stageVisibleMainSeats.some((s) => {
              const ns = (s ?? '').trim().toLowerCase();
              return (
                ns === normPipSeat ||
                (normPipSeat === 'dealer' && (ns === 'north' || ns === 'dealer'))
              );
            }),
        );
        const isBlockingPopoverNow =
          this.activePopover !== null && this.activePopover !== 'hint' && this.activePopover !== 'music';
        const overlayCoversBroadcastNow = Boolean(
          isBlockingPopoverNow ||
            this.isFolioOpen ||
            (typeof document !== 'undefined' &&
              ((document.body.classList.contains('has-popover-open') &&
                this.activePopover !== 'hint' &&
                this.activePopover !== 'music') ||
                document.body.classList.contains('has-modal-open'))),
        );
        if (overlayCoversBroadcastNow) {
          dir.setPipFeed?.(null);
          dir.setDualMonitorFeeds?.(null);
          return;
        }
        const isBjShowdownDealerPip = Boolean(
          (bcNow.pipFeed as (typeof bcNow.pipFeed & { showdownReaction?: boolean }) | undefined)
            ?.showdownReaction,
        );
        const suppressBjBettingPip = Boolean(
          this.tableStage.hasCustomCameraOrbit?.() ||
            getCameraIntensity(this.save) === 'steady' ||
            isWideMultiRivalPreset ||
            isDuplicateMainPassPip ||
            (this.config.gameId === 'blackjack' &&
              (liveVisNow?.blackjackHud?.phase === 'betting' ||
                (liveVisNow?.blackjackHud?.phase === 'hand_over' && !isBjShowdownDealerPip))),
        );
        if (isDuplicateMainPassPip) {
          this.broadcastDirector.clearPipReactionFeed?.();
        }
        if (pipRectNorm && bcNow.pipFeed?.active && !suppressBjBettingPip) {
          dir.setPipFeed?.({
            seatOrId: bcNow.pipFeed.seatId,
            rectNorm: pipRectNorm,
            label: bcNow.pipFeed.name,
            // Producer 12:22 PM Zero-Blur Mandate: keep every live WebGL2 PiP razor-sharp (0 artificial bokeh blur!)
            shallowDofBokeh: false,
            framingMode: bcNow.pipFeed.framingMode ?? 'headshot_telephoto',
          });
        } else if (!pipRectNorm || suppressBjBettingPip) {
          dir.setPipFeed?.(null);
          if (suppressBjBettingPip && bcNow.pipFeed?.active) {
            this.broadcastDirector.clearPipReactionFeed?.();
          }
        }
        const isGoFishAwaitingHumanReplyNow = Boolean(
          liveVisNow?.gameId === 'go_fish' &&
            liveVisNow.pendingGoFishReply &&
            liveVisNow.rivals.length < 2,
        );
        const isInteractiveGoFishDualNow = Boolean(
          !isGoFishAwaitingHumanReplyNow &&
            (bcNow.dualMonitors?.mode === 'interactive_target' ||
              bcNow.dualMonitors?.gameId === 'go_fish'),
        );
        if (
          isInteractiveGoFishDualNow &&
          getCameraIntensity(this.save) !== 'steady' &&
          !this.tableStage.hasCustomCameraOrbit?.() &&
          (activeStagePresetForPip === 'classic_seated' ||
            activeStagePresetForPip === 'eyes_over_cards' ||
            activeStagePresetForPip === 'master_establishing' ||
            activeStagePresetForPip === 'establishing')
        ) {
          // `[BUG-TESTER-27]` P0 Fix: Never leave 3D stage on wide `classic_seated` or `eyes_over_cards`
          // behind Go Fish `2-Up`/`3-Up` Studio Monitors (which rendered transparent glass rectangles slicing over 3D heads!).
          dir.setShot?.({
            preset: 'overhead_felt_action',
            steepTableOnlyOverhead: true,
            shallowDofBokeh: false,
            blendMs: 0,
            holdMs: 0,
          });
        }
        const effectiveStagePresetForDual = dir.getShotState?.().activePreset ?? activeStagePresetForPip;
        const isAllowedMonitorPresetNow =
          effectiveStagePresetForDual === '' ||
          effectiveStagePresetForDual === 'overhead_felt_action' ||
          activeStagePresetForPip === 'showdown_overhead' ||
          effectiveStagePresetForDual === 'showdown_overhead' ||
          effectiveStagePresetForDual === 'table_cam' ||
          effectiveStagePresetForDual === 'card_laydown_overhead' ||
          effectiveStagePresetForDual === 'table_showcase_overhead' ||
          effectiveStagePresetForDual === 'overhead_set_showcase';
        const suppressDualMonitorsForPreset = Boolean(
          isGoFishAwaitingHumanReplyNow ||
            this.tableStage.hasCustomCameraOrbit?.() ||
            getCameraIntensity(this.save) === 'steady' ||
            (!isInteractiveGoFishDualNow && !isAllowedMonitorPresetNow),
        );
        if (
          !suppressDualMonitorsForPreset &&
          dualMonitorRectsNorm.length >= 2 &&
          bcNow.dualMonitors?.active
        ) {
          dir.setDualMonitorFeeds?.(
            dualMonitorRectsNorm.slice(0, 5).map((entry, idx) => {
              const feed = bcNow.dualMonitors?.feeds[idx];
              return {
                seatOrId: entry.seatId,
                rectNorm: entry.rectNorm,
                label: feed?.name ?? entry.seatId,
                isSelected: feed?.isSelected,
                isTargetable: feed?.isTargetable,
              };
            }),
          );
        } else {
          if (suppressDualMonitorsForPreset && bcNow.dualMonitors?.active) {
            this.broadcastDirector.clearDualMonitorFeeds?.();
          }
          dir.setDualMonitorFeeds?.(null);
        }
      },
    });
    this.broadcastChrome.mount(this.broadcastRoot);
    this.broadcastChrome.setVisible(false);
  }

  public async init(): Promise<void> {
    this.syncShellAttributes();
    // Proactively flush any stale `classics-parlor-assets-*` CacheStorage buckets (e.g. legacy v1)
    // before registering SW or loading textures/cards — preserves 100% of localStorage & IndexedDB!
    await purgeStaleAssetCaches();
    registerPwaServiceWorker(() => {
      this.handlePwaUpdateReady();
    });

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
          const tabMap: Record<LobbyUtilityId, FolioTabId> = {
            worlds: 'worlds_decks',
            partners: 'partners',
            rules_daily: 'daily',
            audio: 'audio',
          };
          this.openParlorFolio(tabMap[utilityId]);
        },
        onHandCardClick: (clickKey: string) => {
          if (this.tryConsumeWarSpoilsTap()) return;
          this.flushPendingNormalWarSweepImmediate();
          void this.handleUserResult(this.controller?.handleHandCardClick(clickKey) ?? null);
        },
        onHandCardPlayCommit: (cardId: string) => {
          if (this.tryConsumeWarSpoilsTap()) return;
          this.flushPendingNormalWarSweepImmediate();
          void this.handleUserResult(this.commitHandCardImmediate(cardId));
        },
        onPairOrSlamHandCards: (cardIdA, cardIdB, rank) => {
          if (!this.controller) return;
          if (this.config.gameId === 'old_maid') {
            void this.handleUserResult(this.controller.handleLayOldMaidPairs(cardIdA, cardIdB));
          } else if (this.config.gameId === 'go_fish') {
            void this.handleUserResult(this.controller.handleGoFishSlamMeld(rank));
          }
        },
        onStagedHandCardChange: (staged) => {
          const preStageVis = this.controller?.getVisualState() ?? null;
          const isGoFishHumanAskStaging = Boolean(
            this.mode === 'table' &&
              this.config.gameId === 'go_fish' &&
              preStageVis?.isHumanTurn &&
              !preStageVis.pond.isClickable &&
              preStageVis.rivals.some((r) => r.isTargetable),
          );
          if (!isGoFishHumanAskStaging) {
            this.notifyPlayerCameraYield();
          }
          this.stagedHandCard = staged;
          // Clear any stray hover-lift on non-selected cards whenever a card selection locks!
          if (staged) {
            this.hoveredHandCard = null;
            if (this.ephemeralTableFeedback?.tone === 'status') {
              this.ephemeralTableFeedback = null;
            }
          }
          if (this.controller) {
            this.controller.selectHandCard(staged ? staged.cardId : null);
          }
          if (this.mode === 'table' && this.controller) {
            const vis = this.controller.getVisualState();
            if (staged) {
              this.triggerHandFanScrubAudio(staged.cardId, vis);
              this.syncCanvasHoverToLockedSelection();
            } else {
              this.lastHandScrubCardId = null;
            }
            this.syncStageVisualState(vis);
            if (isGoFishHumanAskStaging) {
              this.syncGoFishTargetLockCamera(vis);
            }
            this.renderTableChromeOnly(vis);
          }
        },
        onHoverHandCardChange: (hovered) => {
          // While a card selection is actively locked (e.g. Go Fish `Ask Gus for 7s`), never let a
          // stray pointer hover over another card (`8♣`) desync the preview or override the locked card!
          const lockedCardId =
            this.stagedHandCard?.cardId ?? this.controller?.getVisualState().selectedCardId ?? null;
          if (hovered && lockedCardId && hovered.cardId !== lockedCardId) {
            this.hoveredHandCard = null;
            this.syncCanvasHoverToLockedSelection();
            return;
          }
          this.hoveredHandCard = hovered;
          if (this.mode === 'table' && this.controller) {
            const vis = this.controller.getVisualState();
            if (hovered) {
              this.triggerHandFanScrubAudio(hovered.cardId, vis);
            } else {
              this.lastHandScrubCardId = null;
            }
            this.renderTableChromeOnly(vis);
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
          if (performance.now() - this.lastHandScrubTsMs >= 35) {
            void this.audioEngine.playSeatedCardAction('slide', 'south');
          }
        },
        onHandCardDropOnRival: (clickKey: string, rivalPlayerId: string) => {
          this.handleGoFishDragAsk(clickKey, rivalPlayerId);
        },
        onHandCardDropOnKnock: (clickKey: string) => {
          void this.handleUserResult(this.controller?.handleKnockWithCard(clickKey) ?? null);
        },
        onRivalSeatClick: (playerId: string) => {
          this.hoveredHandCard = null;
          this.syncCanvasHoverToLockedSelection();
          if (
            this.mode === 'table' &&
            this.controller &&
            this.config.gameId === 'poker_holdem' &&
            this.controller.getVisualState().pokerHud?.canStareDownSeatIds?.includes(playerId)
          ) {
            this.handlePokerStareDownAction(playerId);
            return;
          }
          if (
            this.handleGoFishRivalTargetSwitch(playerId, {
              allowCommitIfAlreadySelected: true,
            })
          ) {
            return;
          }
          void this.handleUserResult(this.controller?.handleRivalSeatClick(playerId) ?? null);
        },
        onRivalBlindSlotClick: (rivalId: string, slotIndex: number, insertSlot?: number) => {
          this.resetOldMaidHoverTelemetry(true);
          if (this.config.gameId === 'old_maid') {
            const srDonor = this.controller?.getVisualState().rivals.find((r) => r.playerId === rivalId);
            void this.audioEngine.playOldMaidBeat?.('donor_pluck', srDonor?.seatCompass ?? 'north');
          }
          void this.handleUserResult(
            this.controller?.handleRivalBlindSlotClick(rivalId, slotIndex, insertSlot) ?? null,
          );
        },
        onPondClick: (pondSlot?: number, insertSlot?: number) => {
          if (this.tryConsumeWarSpoilsTap()) return;
          this.flushPendingNormalWarSweepImmediate();
          this.handlePondInteraction(pondSlot, insertSlot);
        },
        onCenterCardClick: (actionId: string, insertSlot?: number) => {
          if (this.tryConsumeWarSpoilsTap()) return;
          this.flushPendingNormalWarSweepImmediate();
          void this.handleUserResult(
            this.controller?.handleCenterCardClick(actionId, insertSlot) ?? null,
          );
        },
        onTableStackClick: (actionId: string) => {
          if (actionId.startsWith('inspect:')) {
            this.handleTogglePairsPopover();
            return;
          }
          void this.handleUserResult(this.controller?.handleTableStackClick(actionId) ?? null);
        },
        onWildSuitClick: (suit: Suit) => this.handleWildSuitSelection(suit),
        onPassEnvelopeClick: () =>
          void this.handleUserResult(this.controller?.handlePassEnvelopeClick() ?? null),
        onDiegeticControlClick: (control: DiegeticControlHit) =>
          this.handleDiegeticControl(control),
        onBaizeTapDuringCpuTurn: () => {
          if (this.tryConsumeWarSpoilsTap()) return;
          this.hastenActiveCpuBeat();
          this.resumeCpuLoopIfNeeded();
        },
      },
    );

    this.tableStage.setQualityTier(this.save.profile.qualityTier);
    this.tableStage.setCameraMode('eye_level');
    this.tableStage.setLayoutMode(this.save.profile.layoutMode ?? 'L3');
    this.tableStage.setDimUnplayableCards(getHighlightLegalMoves(this.save));
    this.tableStage.setOnCameraProjectionChange(() => {
      if (this.mode === 'table' && this.controller && !this.isFolioOpen) {
        this.syncLiveCameraChrome(this.controller.getVisualState());
      }
    });

    // Phase 2 Living Lobby Spatial Taps (Rival Chair / Collector Tuck Box / Window Venue)
    const directorApi = this.tableStage.getDirectorApi?.();
    directorApi?.setLobbyPreviewRival?.(this.partnerLineup[0]);
    directorApi?.onLobbySpatialTap?.((kind: LobbySpatialTargetKind) => {
      if (this.mode !== 'lobby' || this.isFolioOpen) return;
      if (kind === 'rival') {
        this.openParlorFolio('partners');
      } else if (kind === 'deck_tuck_box') {
        this.openParlorFolio('decks');
      } else {
        this.openParlorFolio('worlds_decks');
      }
    });

    // Mount brief mahogany-gold boot reveal veil so initial rival & lobby cards NEVER pop in over an empty chair!
    let bootCurtain: HTMLElement | null = null;
    if (typeof document !== 'undefined' && document.body && this.mode === 'lobby') {
      bootCurtain = document.createElement('div');
      bootCurtain.className = 'boot-reveal-curtain';
      bootCurtain.dataset.testid = 'boot-reveal-curtain';
      bootCurtain.setAttribute('aria-hidden', 'true');
      bootCurtain.innerHTML =
        '<div class="boot-reveal-curtain__suits">♠ <em>♥</em> <em>♦</em> ♣</div><div>Setting the Table…</div>';
      document.body.appendChild(bootCurtain);
    }

    // Preload initial Start Screen rival hero art in parallel with deck atlas & venue (capped at 1.4s max!)
    const preloadLobbyHeroArt = (): Promise<void> => {
      if (typeof Image === 'undefined') return Promise.resolve();
      const mascot = getMascotDef(this.partnerLineup[0]);
      const urls = [
        withAssetVersion(mascot.artPath),
        withAssetVersion(mascot.artPath.replace(/avatar\.webp$/i, 'north_base.webp')),
      ];
      const imgLoads = urls.map(
        (u) =>
          new Promise<void>((resolve) => {
            const img = new Image();
            img.onload = () => resolve();
            img.onerror = () => resolve();
            img.src = u;
          }),
      );
      return Promise.race([
        Promise.all(imgLoads).then(() => undefined),
        new Promise<void>((resolve) => setTimeout(resolve, 1400)),
      ]);
    };

    await Promise.all([
      this.applyStageThemeNow(this.partnerLineup[0]),
      preloadLobbyHeroArt(),
    ]);

    void this.audioEngine.setWorld(this.config.worldId);
    this.syncPullmanRailPassScheduler();
    void this.audioEngine.preloadCore();

    this.bindGlobalEvents();
    this.bindBroadcastTouchGestures();
    this.installWindowDebugApi();
    this.renderScreen();
    if (bootCurtain) {
      const curtainEl = bootCurtain;
      requestAnimationFrame(() => {
        curtainEl.classList.add('is-fading');
        setTimeout(() => curtainEl.remove(), 260);
      });
    }
    this.resumeCpuLoopIfNeeded();
  }

  private resumeCpuLoopIfNeeded(): void {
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

  private applyStageThemeNow(partnerPreviewId: MascotId = this.partnerLineup[0]): Promise<void> {
    const safeWorldId = resolveWorldId(this.config.worldId);
    if (safeWorldId !== this.config.worldId) {
      this.config = { ...this.config, worldId: safeWorldId };
    }
    return this.tableStage.applyTheme({
      worldId: safeWorldId,
      deckId: this.config.deckId,
      jumboIndex: this.config.jumboIndex,
      partnerPreviewId,
      customBackDataUrl: this.customCardBackUrl,
      equippedTrimId: this.save.profile.equippedTrimId,
      fourColorSuits:
        getFourColorSuitMode(this.save) || Boolean(getDeckDef(this.config.deckId).fourColor),
    });
  }

  private setDirectorWinningCards(ids: string[] | null): void {
    (
      this.tableStage?.getDirectorApi?.() as
        | { setHighlightedWinningCardIds?: (cardIds: string[] | null) => void }
        | undefined
    )?.setHighlightedWinningCardIds?.(ids);
  }

  private dispatchActionStatement(spec: Record<string, unknown>, nowMs: number): void {
    this.getBroadcastExt()?.setActionStatement?.(spec, nowMs);
  }

  private resetForNextBlackjackHand(): void {
    this.runToken += 1;
    this.cancelActiveCpuLoopAndDeliberation();
    this.clearGinShowdownTimers();
    this.clearReactionCutawayTimers();
    this.resetHandPresentationTrackers();
    this.resetCasinoPerHandTrackers();
    this.activeShowdownSummary = null;
    this.activeXRayWarCounts = null;
    this.lastBroadcastBanterKey = '';
    this.tableStage.setCustomHandOrder(null);
    this.tableStage.clearStagedHandCard();
    this.getTableStageExt().setXRayTableSnapshot?.(null);
    this.getTableStageExt().setHandVisible?.(true);
    this.broadcastDirector?.setShowdownState(null);
    this.broadcastDirector?.clearChyron?.();
    this.broadcastDirector?.dismissBanter?.();
    this.broadcastDirector?.clearPipReactionFeed?.();
    this.broadcastDirector?.clearSplitScreenDuel?.(performance.now());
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
        this.clearWarCollectState();
        this.controller.collectWarPotToWonPile();
      } else if (!warStage.interactiveStepByStep) {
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
        await this.startGameById(gameId, patch, { skipColdOpen: true });
      },
      setWorldAndDeck: async (worldId: WorldId, deckId: DeckId) => {
        this.config = { ...this.config, worldId, deckId };
        this.persistTablePreferences();
        this.controller?.updateThemePreferences({ worldId, deckId });
        void this.audioEngine.setWorld(worldId);
        this.syncPullmanRailPassScheduler();
        await this.applyStageThemeNow(this.config.opponents[0]);
        this.renderScreen();
      },
      returnToLobby: () => this.returnToLobby(),
      getVisualState: () => (this.controller ? this.controller.getVisualState() : null),
      openFolio: (tab: FolioTabId) => this.openParlorFolio(tab),
      getProjectedTargets: () => this.tableStage.getProjectedTargets(),
      getSeatScreenProjections: () => this.tableStage.getSeatScreenProjections(),
      getHandCardScreenBounds: (): HandCardScreenBound[] =>
        this.tableStage.getHandCardScreenBounds(),
      getTableStackScreenBounds: (): TableStackScreenBound[] =>
        this.tableStage.getTableStackScreenBounds(),
      getSceneVisibilitySnapshot: () => this.tableStage.getSceneVisibilitySnapshot(),
      getCameraBudgetTelemetry: () => this.broadcastDirector.getCameraBudgetTelemetry(performance.now()),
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
      setCameraViewMode: (mode: BroadcastCameraViewMode) => {
        this.applyBroadcastCameraViewMode(mode);
      },
      setRawStagePreset: (preset: string) => {
        const dir = this.tableStage.getDirectorApi?.();
        type RawPreset = Parameters<
          NonNullable<NonNullable<ReturnType<TableStage['getDirectorApi']>>['setShot']>
        >[0]['preset'];
        dir?.setShot?.({
          preset: preset as RawPreset,
          blendMs: 0,
          holdMs: 0,
        });
      },
      getCameraViewMode: (): BroadcastCameraViewMode =>
        resolveBroadcastCameraViewMode(
          this.tableStage.getCameraMode(),
          getCameraIntensity(this.save),
          Boolean(this.broadcastDirector?.tableCam.getSnapshot().active),
        ),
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
            this.syncStageVisualState(this.controller.getVisualState());
          }
        }
      },
      triggerSlowPlayNeedle: () => {
        if (!this.controller || this.mode !== 'table') return false;
        const fired = this.controller.triggerSlowPlayNeedle();
        if (fired) {
          const nextVis = this.controller.getVisualState();
          this.syncStageVisualState(nextVis);
          this.renderTableChromeOnly(nextVis);
          this.armEphemeralChromeTimer(nextVis);
        }
        return fired;
      },
      onLobbyFanScrub: (cardIndex: number, totalCards = 6) => {
        this.onLobbyFanScrub(cardIndex, totalCards);
      },
    };
  }

  public onLobbyFanScrub(cardIndex: number, totalCards = 6): void {
    void this.audioEngine.playLobbyFanTick(cardIndex, totalCards);
  }

  private disconnectLobbyFanAudioObserver(): void {
    if (this.lobbyFanObserver) {
      this.lobbyFanObserver.disconnect();
      this.lobbyFanObserver = null;
    }
    this.lastLobbyFanIndex = -1;
  }

  private bindLobbyFanAudioObserver(): void {
    this.disconnectLobbyFanAudioObserver();
    if (this.mode !== 'lobby' || typeof MutationObserver === 'undefined') return;
    const fanEl = this.uiRoot.querySelector<HTMLElement>('[data-testid="start-game-fan"]');
    if (!fanEl) return;
    const parseIdx = () => {
      const raw = Number.parseInt(fanEl.dataset.activeIndex ?? '', 10);
      return Number.isFinite(raw) ? raw : -1;
    };
    this.lastLobbyFanIndex = parseIdx();
    const totalCards = Math.max(
      1,
      fanEl.querySelectorAll('[data-game-id]').length || 6,
    );
    this.lobbyFanObserver = new MutationObserver(() => {
      if (this.mode !== 'lobby') {
        this.disconnectLobbyFanAudioObserver();
        return;
      }
      const nextIdx = parseIdx();
      if (nextIdx >= 0 && nextIdx !== this.lastLobbyFanIndex) {
        this.lastLobbyFanIndex = nextIdx;
        this.onLobbyFanScrub(nextIdx, totalCards);
      }
    });
    this.lobbyFanObserver.observe(fanEl, {
      attributes: true,
      attributeFilter: ['data-active-index'],
    });
  }

  private triggerHandFanScrubAudio(
    cardId: string | null,
    visual?: TableSceneVisualState | null,
  ): void {
    if (!cardId || this.mode !== 'table' || !this.controller) {
      this.lastHandScrubCardId = null;
      return;
    }
    if (cardId === this.lastHandScrubCardId) return;
    const vis = visual ?? this.controller.getVisualState();
    const handCount = vis.humanHand.length;
    if (handCount <= 0) return;
    const cardIndex = vis.humanHand.findIndex(
      (h) => h.card.id === cardId || h.clickKey === cardId,
    );
    if (cardIndex < 0) return;
    const nowMs = performance.now();
    const dtMs =
      this.lastHandScrubTsMs > 0 ? Math.max(12, nowMs - this.lastHandScrubTsMs) : 140;
    const velocity01 = Math.max(0.25, Math.min(1, 1 - Math.min(260, dtMs - 16) / 280));
    this.lastHandScrubCardId = cardId;
    this.lastHandScrubTsMs = nowMs;
    void this.audioEngine.playHandFanScrub(cardIndex, handCount, velocity01);
  }

  private stopPullmanRailPassScheduler(): void {
    if (this.pullmanRailPassLeadTimer !== null) {
      clearTimeout(this.pullmanRailPassLeadTimer);
      this.pullmanRailPassLeadTimer = null;
    }
    if (this.pullmanRailPassTimer !== null) {
      clearInterval(this.pullmanRailPassTimer);
      this.pullmanRailPassTimer = null;
    }
  }

  private syncPullmanRailPassScheduler(): void {
    if (resolveWorldId(this.config.worldId) !== 'pullman_express') {
      this.stopPullmanRailPassScheduler();
      return;
    }
    if (this.pullmanRailPassLeadTimer !== null || this.pullmanRailPassTimer !== null) {
      return;
    }
    const cycleMs = PULLMAN_RAIL_PASS_CYCLE_MS;
    const onsetOffsetMs = Math.round(cycleMs * 0.06);
    const nowPhaseMs = performance.now() % cycleMs;
    const firstDelayMs =
      nowPhaseMs <= onsetOffsetMs
        ? onsetOffsetMs - nowPhaseMs
        : cycleMs - nowPhaseMs + onsetOffsetMs;
    const fireRailPass = () => {
      if (resolveWorldId(this.config.worldId) !== 'pullman_express') {
        this.stopPullmanRailPassScheduler();
        return;
      }
      if (typeof document !== 'undefined' && document.hidden) return;
      const intensity01 = this.mode === 'lobby' ? 0.55 : 0.65;
      void this.audioEngine.triggerPullmanRailPass({ direction: -1, intensity01 });
    };
    this.pullmanRailPassLeadTimer = setTimeout(() => {
      this.pullmanRailPassLeadTimer = null;
      fireRailPass();
      this.pullmanRailPassTimer = setInterval(fireRailPass, cycleMs);
    }, Math.max(80, Math.round(firstDelayMs)));
  }

  private resolveCompassForSeatId(
    visual: TableSceneVisualState,
    seatId?: string | null,
  ): SeatCompass {
    if (!seatId || seatId === 'human' || seatId === 'south') return 'south';
    if (seatId === 'west' || seatId === 'north' || seatId === 'east') return seatId;
    const rival = visual.rivals.find(
      (r) => r.playerId === seatId || r.mascotId === seatId,
    );
    return rival?.seatCompass ?? rival?.compass ?? 'north';
  }

  private syncShellAttributes(): void {
    this.appShell.dataset.mode = this.mode;
    this.appShell.dataset.handed = getHandedness(this.save);
    this.appShell.dataset.game = this.config.gameId;
    this.appShell.dataset.broadcastStyle = 'championship_wsop';
    const effectiveFourColor =
      getFourColorSuitMode(this.save) || Boolean(getDeckDef(this.config.deckId).fourColor);
    this.appShell.dataset.fourColorSuits = effectiveFourColor ? '1' : '0';
    if (typeof document !== 'undefined' && document.body) {
      document.body.dataset.broadcastStyle = 'championship_wsop';
      document.body.dataset.tvBroadcastStyle = 'championship_wsop';
      document.body.dataset.tvTelevisedStyle = 'championship_wsop';
      document.body.dataset.fourColorSuits = effectiveFourColor ? '1' : '0';
    }
    this.broadcastDirector?.setBroadcastStylePreference?.('championship_wsop');
    this.audioEngine.setBroadcastStyle?.('championship_wsop');
  }

  private unlockAudioFromUserGesture(): void {
    const engine = this.getAudioExt();
    void (typeof engine.unlockFromUserGesture === 'function'
      ? engine.unlockFromUserGesture()
      : this.audioEngine.unlock());
  }

  private clearNormalWarSweepTimer(): void {
    if (this.warNormalSweepTimer !== null) {
      clearTimeout(this.warNormalSweepTimer);
      this.warNormalSweepTimer = null;
    }
  }

  private clearWarCollectState(): void {
    this.clearNormalWarSweepTimer();
    this.warSpoilsHoldActive = false;
    this.warSpoilsEarliestCollectAtMs = 0;
    const wake = this.warSpoilsEarlyWakeup;
    this.warSpoilsEarlyWakeup = null;
    if (wake) wake();
  }

  private tryConsumeWarSpoilsTap(): boolean {
    if (!this.warSpoilsHoldActive) {
      // Stage 5 `#13`: Also honor interactive War 4th-Card Split Reveal spoils hold (`awaitingSpoilsCollect`)
      // when player taps directly on the felt/deck instead of the Collect button!
      const liveWarFourth =
        this.config?.gameId === 'classic_war'
          ? this.controller?.getVisualState?.()?.warFourthCardReveal
          : null;
      if (liveWarFourth?.awaitingSpoilsCollect) {
        const collectRes = this.controller?.collectWarSpoils?.() ?? null;
        if (collectRes) {
          void this.handleUserResult(collectRes);
        } else {
          this.controller?.collectWarPotToWonPile?.();
          this.renderScreen();
        }
        return true;
      }
      return false;
    }
    const now = performance.now();
    if (now < this.warSpoilsEarliestCollectAtMs) {
      // Protect first 450ms of War spoils reveal against accidental double-taps!
      return true;
    }
    const wake = this.warSpoilsEarlyWakeup;
    this.warSpoilsEarlyWakeup = null;
    if (wake) wake();
    return true;
  }

  private awaitWarSpoilsHold(holdMs: number, minEarlyTapMs: number, token: number): Promise<void> {
    if (holdMs <= 0 || token !== this.runToken) return Promise.resolve();
    return new Promise((resolve) => {
      let settled = false;
      this.warSpoilsHoldActive = true;
      this.warSpoilsEarliestCollectAtMs = performance.now() + Math.max(0, minEarlyTapMs);
      const finish = () => {
        if (settled) return;
        settled = true;
        this.warSpoilsHoldActive = false;
        this.warSpoilsEarliestCollectAtMs = 0;
        if (this.warSpoilsEarlyWakeup === finish) {
          this.warSpoilsEarlyWakeup = null;
        }
        clearTimeout(timer);
        resolve();
      };
      this.warSpoilsEarlyWakeup = finish;
      const timer = setTimeout(finish, holdMs);
    });
  }

  private flushPendingNormalWarSweepImmediate(): void {
    this.clearNormalWarSweepTimer();
    if (
      this.config?.gameId !== 'classic_war' ||
      !this.controller ||
      this.controller.isRoundOrMatchOver()
    ) {
      return;
    }
    const curVis = this.controller.getVisualState();
    const curWvs = curVis.warVisualState;
    if (!curWvs || !curWvs.collectPending || curWvs.lastRoundWasWar) return;
    const potIds = curWvs.lastRoundPotCards.map((c) => c.id);
    const winnerCompass: SeatCompass = curWvs.lastRoundWinnerCompass ?? 'south';
    if (potIds.length > 0) {
      this.tableStage.triggerTrickSweepToSeat(potIds, winnerCompass, 260);
    }
    if (typeof this.audioEngine.playWarPotSweep === 'function') {
      void this.audioEngine.playWarPotSweep(Math.max(2, potIds.length), winnerCompass);
    } else {
      void this.audioEngine.playSeatedCardAction('slide', winnerCompass);
    }
    this.controller.collectWarPotToWonPile();
  }

  private armNormalWarWinnerSweep(
    visual: TableSceneVisualState,
    token: number,
  ): void {
    this.clearNormalWarSweepTimer();
    const wvs = visual.warVisualState;
    if (
      visual.gameId !== 'classic_war' ||
      !wvs ||
      !wvs.collectPending ||
      wvs.lastRoundWasWar ||
      !this.controller ||
      this.controller.isRoundOrMatchOver()
    ) {
      return;
    }
    const pacePreset = getPacePreset(this.save);
    // [Stage 7 BUG-WAR-HOLD] Allow up to 2200ms clash hold so normal War cards stay cleanly face-up
    // while `buildWarActionStatement` displays `[K♠] > [9♦]` (1600-1900ms read window).
    const baseHold = Math.max(780, Math.min(2200, wvs.recommendedCollectHoldMs || 1450));
    const delayMs = pacePreset === 'snappy' ? Math.max(520, Math.round(baseHold * 0.65)) : baseHold;
    this.warNormalSweepTimer = setTimeout(() => {
      this.warNormalSweepTimer = null;
      if (
        token !== this.runToken ||
        this.mode !== 'table' ||
        this.isFolioOpen ||
        !this.controller ||
        this.controller.isRoundOrMatchOver()
      ) {
        return;
      }
      const curVis = this.controller.getVisualState();
      const curWvs = curVis.warVisualState;
      if (!curWvs || !curWvs.collectPending || curWvs.lastRoundWasWar) return;
      const potIds = curWvs.lastRoundPotCards.map((c) => c.id);
      const winnerCompass: SeatCompass = curWvs.lastRoundWinnerCompass ?? 'south';
      const sweepMs = Math.max(240, scaleMsByGamePace(380, this.save));
      if (potIds.length > 0) {
        this.tableStage.triggerTrickSweepToSeat(potIds, winnerCompass, sweepMs);
      }
      if (typeof this.audioEngine.playWarPotSweep === 'function') {
        void this.audioEngine.playWarPotSweep(Math.max(2, potIds.length), winnerCompass);
      } else {
        void this.audioEngine.playSeatedCardAction('slide', winnerCompass);
      }
      this.controller.collectWarPotToWonPile();
      this.renderScreen();
    }, delayMs);
  }

  private syncCameraViewModeToStage(opts?: { blendMs?: number }): void {
    const director = this.tableStage.getDirectorApi?.();
    if (!director) return;
    // Stage 8 2-Camera Architecture: strictly 'tv_broadcast' or 'classic_seated' (auto-normalizing legacy saved modes).
    const viewMode: BroadcastCameraViewMode =
      getCameraIntensity(this.save) === 'steady' ? 'classic_seated' : 'tv_broadcast';
    const stageSyncNowMs = performance.now();
    const syncedDirector =
      this.broadcastDirector && this.broadcastDirector.getCameraViewMode?.() !== viewMode
        ? this.broadcastDirector.syncCameraViewMode?.(viewMode, stageSyncNowMs) ?? null
        : null;
    director.setSteadicamEnabled?.(viewMode === 'tv_broadcast');
    if (this.mode !== 'table' || this.activeShowdownSummary) return;
    const rawLiveVis = this.controller?.getVisualState?.() ?? null;
    const liveVis = rawLiveVis ? normalizeCasinoVisualState(rawLiveVis) : null;
    if (viewMode === 'classic_seated') {
      // Stage 14 Producer Quality Law (`🂡 Felt Max` replacing wide multi-seat `Table View`):
      // Retire the wide 2.5D cardboard-chair horseshoe from player gameplay and deliver pure
      // Full-Screen Giant-Card Overhead Felt (`steepTableOnlyOverhead: true`) with zero monitor occlusion!
      this.broadcastDirector?.clearPipReactionFeed?.();
      this.broadcastDirector?.clearDualMonitorFeeds?.();
      director.setPipFeed?.(null);
      director.setDualMonitorFeeds?.(null);
      director.setShot?.({
        preset: 'overhead_felt_action',
        steepTableOnlyOverhead: true,
        shallowDofBokeh: false,
        blendMs: opts?.blendMs ?? 260,
        holdMs: 0,
      });
      this.syncBodyCameraPresetDataset(liveVis);
      return;
    }
    const curStagePreset = director.getShotState?.().activePreset;
    const seatedRivalCountNow = liveVis
      ? liveVis.rivals.filter(
          (r) =>
            !r.isEliminated &&
            !r.seatDeparted &&
            !(r as VisualRivalSeat & { isOut?: boolean }).isOut,
        ).length
      : 0;
    const isMultiRivalTvMount =
      seatedRivalCountNow >= 2 &&
      !this.broadcastDirector?.getRenderState?.(stageSyncNowMs)?.splitScreen?.active;
    const monitorsMissingOnMultiOverhead = Boolean(
      isMultiRivalTvMount &&
        (curStagePreset === 'overhead_felt_action' || this.config.gameId === 'blackjack') &&
        !this.broadcastDirector?.getRenderState?.(stageSyncNowMs)?.dualMonitors?.active,
    );
    if (
      curStagePreset === 'classic_seated' ||
      monitorsMissingOnMultiOverhead ||
      (isMultiRivalTvMount &&
        curStagePreset !== 'overhead_felt_action' &&
        curStagePreset !== 'split_screen_duel' &&
        curStagePreset !== 'iso_actor_0deg')
    ) {
      if (isMultiRivalTvMount && this.broadcastDirector) {
        if (
          this.config.gameId === 'go_fish' &&
          liveVis?.northStarTelemetry?.goFishMonitor?.mode === 'dual_target_select'
        ) {
          this.syncBroadcastVisualTelemetry(liveVis);
        } else {
          this.broadcastDirector.activateStudioMonitorsForMatch?.(
            { gameId: this.config.gameId, activeSeatId: null, emitLowerThird: false },
            stageSyncNowMs,
          );
        }
      }
      director.setShot?.(
        syncedDirector?.shotRequest ?? {
          preset: 'overhead_felt_action',
          steepTableOnlyOverhead: true,
          blendMs: 0,
          holdMs: 0,
        },
      );
      this.syncDirectorMultiFeeds(stageSyncNowMs);
      this.syncBodyCameraPresetDataset(liveVis);
    }
  }

  private handleRematchFromTable(): void {
    void this.audioEngine.play('leather_box_open');
    this.persistCasinoBankrollIfApplicable();
    this.activePopover = null;
    this.clearWarCollectState();
    this.clearGinShowdownTimers();
    this.clearReactionCutawayTimers();
    this.activeXRayWarCounts = null;
    this.broadcastDirector?.setShowdownState(null);
    this.activeShowdownSummary = null;
    this.tableStage.resetCameraOrbitAndZoom?.();
    this.getTableStageExt().setXRayTableSnapshot?.(null);
    this.getTableStageExt().setHandVisible?.(true);
    this.tableStage.getDirectorApi?.()?.setFeltTacticalBloom?.(false);
    this.tableStage.getDirectorApi?.()?.releaseCamera(220);
    void this.startMatch(
      {
        ...this.config,
        startingBankroll: undefined,
        seed: undefined,
        isDailyChallenge: false,
      },
      { skipColdOpen: true },
    );
  }

  private cycleBroadcastCameraViewMode(): void {
    void this.audioEngine.playMenuUiFoley('toggle_snap');
    const isTableView = getCameraIntensity(this.save) === 'steady';
    this.applyBroadcastCameraViewMode(isTableView ? 'tv_broadcast' : 'classic_seated');
  }

  private applyBroadcastCameraViewMode(rawViewMode: BroadcastCameraViewMode): void {
    // Stage 8 2-Camera Architecture: strictly 'tv_broadcast' <-> 'classic_seated' (auto-normalize legacy modes).
    const nextViewMode: BroadcastCameraViewMode =
      rawViewMode === 'tv_broadcast' ? 'tv_broadcast' : 'classic_seated';
    const nowMs = performance.now();
    const tcActive = Boolean(this.broadcastDirector?.tableCam.getSnapshot().active);
    const director = this.tableStage.getDirectorApi?.();
    const synced = this.broadcastDirector?.syncCameraViewMode?.(nextViewMode, nowMs);

    if (nextViewMode === 'classic_seated') {
      this.tableStage.setCameraMode('eye_level');
      this.tableStage.setTargetLockSeat?.(null);
      this.tableStage.resetCameraOrbitAndZoom?.();
      this.handleUpdateProfile({ cameraMode: 'eye_level' });
      this.handleUpdateGameplayOptions({ cameraIntensity: 'steady' });
      if (synced) {
        this.applyTableCamSnapshotToStage(synced.tableCam);
        director?.setSteadicamEnabled?.(synced.steadicamEnabled);
      }
      this.broadcastDirector?.clearPipReactionFeed?.();
      this.broadcastDirector?.clearDualMonitorFeeds?.();
      director?.setPipFeed?.(null);
      director?.setDualMonitorFeeds?.(null);
      director?.setShot?.({
        preset: 'overhead_felt_action',
        steepTableOnlyOverhead: true,
        shallowDofBokeh: false,
        blendMs: 260,
        holdMs: 0,
      });
      this.syncDirectorMultiFeeds(nowMs);
      this.syncBodyCameraPresetDataset(this.controller?.getVisualState?.() ?? null);
      if (this.mode === 'table' && this.controller) {
        this.renderBroadcastHud();
        this.renderTableChromeOnly(this.controller.getVisualState());
      }
      if (this.controller && this.config.gameId === 'go_fish') {
        this.goFishTargetLockKey = null;
        this.syncGoFishTargetLockCamera(this.controller.getVisualState(), true);
      }
    } else {
      if (synced) {
        this.applyTableCamSnapshotToStage(synced.tableCam);
      } else if (tcActive && this.broadcastDirector) {
        this.applyTableCamSnapshotToStage(this.broadcastDirector.tableCam.release());
      }
      this.tableStage.setCameraMode('eye_level');
      this.tableStage.resetCameraOrbitAndZoom?.();
      this.handleUpdateProfile({ cameraMode: 'eye_level' });
      if (getCameraIntensity(this.save) === 'steady') {
        this.handleUpdateGameplayOptions({ cameraIntensity: 'balanced' });
      } else {
        this.syncCameraViewModeToStage({ blendMs: 360 });
      }
      if (synced) {
        director?.setSteadicamEnabled?.(synced.steadicamEnabled);
        const rawTvVisual = this.controller?.getVisualState?.() ?? null;
        const tvVisual = rawTvVisual ? normalizeCasinoVisualState(rawTvVisual) : null;
        const turnDec =
          this.mode === 'table' && tvVisual && !this.controller?.isCpuTurn?.()
            ? this.requestBroadcastPlayerTurnShot(tvVisual, false)
            : null;
        if (!(turnDec?.accepted && turnDec?.shotRequest)) {
          const tvNowMs = performance.now();
          const tvBeat = tvVisual
            ? this.broadcastDirector?.requestControlRoomBeat?.(
                {
                  kind: 'overhead_felt',
                  gameId: this.config.gameId,
                  actorSeatId: tvVisual.rivals[0]?.playerId ?? null,
                  postActionHoldMs: 1600,
                  activeRivalCount: tvVisual.rivals.length,
                },
                tvNowMs,
              )
            : null;
          director?.setShot?.(
            tvBeat?.accepted && tvBeat.shotRequest
              ? tvBeat.shotRequest
              : synced.shotRequest ?? {
                  preset: 'overhead_felt_action',
                  steepTableOnlyOverhead: true,
                  blendMs: 0,
                  holdMs: 0,
                },
          );
          this.syncBodyCameraPresetDataset(tvVisual);
        }
      }
      this.syncDirectorMultiFeeds(nowMs);
    }
    if (this.mode === 'table') {
      this.renderBroadcastHud();
      this.renderScreen();
    }
  }

  private handleTriggerTableEmote(emote: PlayerTableEmoteId): void {
    if (!this.controller || this.mode !== 'table') return;
    const nowMs = performance.now();
    if (nowMs - this.lastTableEmoteAtMs < 1800) return;
    this.lastTableEmoteAtMs = nowMs;
    this.unlockAudioFromUserGesture();
    const audioEmoteExt = this.getAudioExt();
    if (typeof audioEmoteExt.playPlayerTableEmoteFoley === 'function') {
      void audioEmoteExt.playPlayerTableEmoteFoley(emote);
    } else {
      const fallbackSfx =
        emote === 'chip_riffle'
          ? 'chip_clink'
          : emote === 'tap_felt'
            ? 'ui_click'
            : 'card_slide';
      void this.audioEngine.play(fallbackSfx, { gain: 0.72 });
    }
    const dir = this.tableStage.getDirectorApi?.() as
      | (ReturnType<typeof this.tableStage.getDirectorApi> & {
          triggerRivalEmoteReaction?: (id: PlayerTableEmoteId) => void;
        })
      | undefined;
    dir?.triggerRivalEmoteReaction?.(emote);
    (this.controller as { triggerPlayerTableEmote?: (id: PlayerTableEmoteId) => void })?.triggerPlayerTableEmote?.(emote);
    const vis = this.controller.getVisualState();
    for (const rv of vis.rivals) {
      if ((rv as VisualRivalSeat & { isOut?: boolean; seatDeparted?: boolean }).seatDeparted) continue;
      const expr: DirectorExpressionKey =
        emote === 'bluff_stare'
          ? rv.mascotId === 'vesper' || rv.mascotId === 'bramwell'
            ? 'smug_win'
            : 'shock_jolt'
          : emote === 'tip_hat'
            ? 'smug_win'
            : emote === 'chip_riffle'
              ? 'shock_jolt'
              : 'busted_groan';
      dir?.triggerRivalExpression?.(rv.playerId, expr, 1650);
    }
  }

  private bindGlobalEvents(): void {
    const onAudioGestureUnlock = () => this.unlockAudioFromUserGesture();
    window.addEventListener('pointerdown', onAudioGestureUnlock, { capture: true, passive: true });
    window.addEventListener('click', onAudioGestureUnlock, { capture: true, passive: true });
    window.addEventListener('keydown', onAudioGestureUnlock, { capture: true, passive: true });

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
          if (typeof document !== 'undefined') {
            document.body.classList.remove('has-modal-open');
          }
          if (closingFolio) {
            void this.audioEngine.playMenuUiFoley('tray_close');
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
        if (isPokerBetDrawerOpen()) {
          closePokerBetDrawer();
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
        this.cycleBroadcastCameraViewMode();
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

    const onViewportSync = () => this.syncViewportOrientation();
    const onFullscreenViewportSync = () => {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('resize'));
        if (this.fullscreenSettleTimer !== null) {
          clearTimeout(this.fullscreenSettleTimer);
        }
        // Android Chrome / PWA hides navigation bars asynchronously (~120ms after fullscreenchange)
        this.fullscreenSettleTimer = setTimeout(() => {
          this.fullscreenSettleTimer = null;
          window.dispatchEvent(new Event('resize'));
        }, 140);
      } else {
        this.syncViewportOrientation();
      }
    };
    window.addEventListener('resize', onViewportSync);
    window.addEventListener('orientationchange', onViewportSync);
    window.visualViewport?.addEventListener('resize', onViewportSync);
    if (typeof document !== 'undefined') {
      document.addEventListener('fullscreenchange', onFullscreenViewportSync);
      document.addEventListener('webkitfullscreenchange', onFullscreenViewportSync);
    }
  }

  private handlePwaUpdateReady(): void {
    this.pwaUpdateReady = true;
    // Never blind-reload or touch localStorage saves — gently flag Start Screen update control when visible
    if (this.mode !== 'lobby' || !this.uiRoot) return;
    const updateBtn = this.uiRoot.querySelector<HTMLButtonElement>(
      '[data-testid="start-check-updates-btn"]',
    );
    const updateLbl = this.uiRoot.querySelector<HTMLElement>(
      '[data-testid="start-update-status-label"]',
    );
    if (updateBtn && updateBtn.dataset.updateStatus === 'idle') {
      updateBtn.dataset.updateStatus = 'update_available';
      if (updateLbl) {
        updateLbl.textContent = 'Update Ready • Tap to Check';
      }
    }
  }

  private syncViewportOrientation(): void {
    const vp = detectViewportBroadcastOrientation();
    if (typeof document !== 'undefined') {
      document.body.dataset.viewportProfile = classifyViewportProfile(vp.width, vp.height);
    }
    const snap = this.broadcastDirector?.setOrientation(vp.orientation, {
      width: vp.width,
      height: vp.height,
    });
    if (snap && this.mode === 'table') {
      this.applyTableCamSnapshotToStage(snap);
      if (this.controller) {
        const liveVis = this.controller.getVisualState();
        this.syncGoFishTargetLockCamera(liveVis);
        this.syncLiveCameraChrome(liveVis);
      }
      // [Stage 7 LEAD-16] Re-sync WebGL2 PiP / Studio Monitor scissor rects immediately on
      // Portrait <-> Landscape rotation so GPU cutouts never lag at the old orientation!
      this.syncDirectorMultiFeeds();
      this.renderBroadcastHud();
    }
  }

  private applyTableCamSnapshotToStage(snap: TableCamSnapshot): void {
    const director = this.tableStage.getDirectorApi?.();
    const activePreset = director?.getShotState?.().activePreset;
    const isActiveSplitDuelNow = Boolean(
      isAnySplitPreset(activePreset) ||
        this.broadcastDirector?.getRenderState(performance.now()).splitScreen?.active,
    );
    const plan = resolveTableCamStageAction({
      snapActive: snap.active,
      snapLocked: snap.isLocked,
      isPlayableTopdown: false,
      activePreset,
      hasActiveShowdownSummary: Boolean(this.activeShowdownSummary),
      oldMaidEyesOverCardsDonor: this.oldMaidEyesOverCardsDonor,
      isActiveSplitDuel: isActiveSplitDuelNow,
    });
    if (typeof document !== 'undefined') {
      document.body.classList.toggle('is-table-cam-active', plan.bodyTableCamActive);
      document.body.classList.toggle('is-hand-hidden-table-cam', plan.bodyHandHiddenTableCam);
    }
    if (!director) return;
    if (plan.directive.kind === 'preserve_showdown_overhead') {
      const keepMonitorsOnRotate = Boolean(
        this.activeShowdownSummary &&
          this.broadcastDirector?.getRenderState?.(performance.now())?.dualMonitors?.active,
      );
      director.setShot(
        keepMonitorsOnRotate
          ? {
              preset: 'overhead_felt_action',
              steepTableOnlyOverhead: true,
              shallowDofBokeh: false,
              blendMs: 0,
              holdMs: 0,
            }
          : { preset: 'table_cam', blendMs: plan.directive.blendMs, holdMs: 0 },
      );
      director.setFeltTacticalBloom(true);
    } else if (plan.directive.kind === 'preserve_old_maid_eyes_over_cards') {
      director.setTableCamActive(false, false, 240);
      director.setShot({
        preset: 'eyes_over_cards',
        focusSeatOrId: plan.directive.compass,
        blendMs: plan.directive.blendMs,
        holdMs: 0,
      });
    } else if (plan.directive.kind === 'preserve_active_split_duel') {
      director.setTableCamActive(false, false, 0);
      director.setFeltTacticalBloom(false);
    } else {
      director.setTableCamActive(plan.directive.active, plan.directive.locked, plan.directive.blendMs);
      director.setFeltTacticalBloom(plan.directive.active);
      if (plan.directive.syncViewModeAfter) {
        this.syncCameraViewModeToStage({ blendMs: 260 });
      }
    }
    if (this.mode === 'table' && this.controller && !this.isFolioOpen) {
      this.renderTableChromeOnly(this.controller.getVisualState());
      requestAnimationFrame(() => {
        if (this.mode === 'table' && this.controller && !this.isFolioOpen) {
          this.syncLiveCameraChrome(this.controller.getVisualState());
        }
      });
    }
  }

  private clearCardLandingTimer(): void {
    if (this.cardLandingTimer !== null) {
      clearTimeout(this.cardLandingTimer);
      this.cardLandingTimer = null;
    }
  }

  private clearReactionCutawayTimers(): void {
    if (!Array.isArray(this.reactionCutawayTimers)) {
      this.reactionCutawayTimers = [];
      return;
    }
    for (const t of this.reactionCutawayTimers) {
      clearTimeout(t);
    }
    this.reactionCutawayTimers = [];
  }

  private scheduleBroadcastCameraStep(delayMs: number, token: number, fn: () => void): void {
    if (!Array.isArray(this.reactionCutawayTimers)) {
      this.reactionCutawayTimers = [];
    }
    const timer = setTimeout(() => {
      this.reactionCutawayTimers = this.reactionCutawayTimers.filter((t) => t !== timer);
      if (
        token !== this.runToken ||
        this.mode !== 'table' ||
        this.isFolioOpen ||
        this.activeShowdownSummary ||
        this.broadcastDirector?.tableCam.getSnapshot().active ||
        (this.save && getCameraIntensity(this.save) === 'steady')
      ) {
        return;
      }
      fn();
    }, Math.max(0, Math.round(delayMs)));
    this.reactionCutawayTimers.push(timer);
  }

  private triggerRivalReactionCutaway(
    seatId: string | undefined,
    emotion: ReactionCutawayEmotion,
    opts?: {
      priority?: BanterPriority;
      holdMs?: number;
      blendMs?: number;
      compass?: SeatCompass;
      expressionMs?: number;
    },
  ): boolean {
    if (!seatId || seatId === 'human' || !this.broadcastDirector) return false;
    const director = this.tableStage.getDirectorApi?.();
    if (!director) return false;
    const expr: DirectorExpressionKey =
      emotion === 'shock' ? 'shock_jolt' : emotion === 'smug' ? 'smug_win' : 'busted_groan';
    // Stage 6 Law 1 (Sticky Stage — KILL Routine `calm_tell_closeup` Camera Whips!):
    // Always animate the rival's living 3D expression right inside their visible 0° frame or Studio Monitor!
    // Only cut the camera on genuine `P0` climaxes (and NEVER while Go Fish awaits a human reply or Studio Monitors hold routine play).
    director.triggerRivalExpression?.(seatId, expr, opts?.expressionMs ?? 1650);
    const visNow = this.controller?.getVisualState?.() ?? null;
    if (
      opts?.priority !== 'P0' ||
      (visNow?.gameId === 'go_fish' && Boolean(visNow.pendingGoFishReply)) ||
      Boolean(this.broadcastDirector.getRenderState(performance.now()).dualMonitors?.active)
    ) {
      return true;
    }
    const dec = this.broadcastDirector.requestReactionCutaway(
      {
        focusSeatOrId: seatId,
        seatCompass: opts?.compass,
        emotion,
        priority: opts?.priority ?? 'P0',
        gameId: this.config?.gameId,
        holdMs: opts?.holdMs,
        blendMs: opts?.blendMs,
      },
      performance.now(),
    );
    if (!dec.accepted || !dec.shotRequest) return false;
    director.setShot?.(dec.shotRequest);
    this.syncBodyCameraPresetDataset(visNow);
    if (
      visNow &&
      !this.isFolioOpen &&
      this.uiRoot &&
      typeof this.tableStage.getCameraMode === 'function' &&
      typeof this.tableStage.getCameraFocusState === 'function'
    ) {
      this.syncLiveCameraChrome(visNow);
    }
    return true;
  }

  private dispatchRivalActionBeat(action: RivalActionBeat | null | undefined): void {
    if (!action) return;
    const director = this.tableStage.getDirectorApi?.();
    if (!director?.triggerRivalAction) return;
    const nowMs = performance.now();
    const key = `${action.seatId}:${action.actionKey}:${action.compass}:${action.durationMs ?? 0}`;
    if (key === this.lastRivalActionKey && nowMs - this.lastRivalActionAtMs < 350) {
      return;
    }
    this.lastRivalActionKey = key;
    this.lastRivalActionAtMs = nowMs;
    director.triggerRivalAction(action.seatId, action.actionKey, action.durationMs);
  }

  private persistCasinoBankrollIfApplicable(
    visual?: TableSceneVisualState | null,
    options?: { isRebuy?: boolean },
  ): void {
    const vis = visual ?? this.controller?.getVisualState?.() ?? null;
    if (!vis) return;
    // [Stage 7 LEAD-13 / BUG-P0-BANKROLL] Settled Hold'em & Blackjack hands ALREADY commit exact
    // signed chip deltas (and Hot Streak multipliers) atomically via `recordUniversalMatchCompletion`.
    // Calling `updateSavedCasinoBankroll(humanStack)` on `returnToLobby()` or `handleRematchFromTable()`
    // was WIPING a `$5,000` Career Club Bankroll down to Hold'em's `$500` table buy-in (and erasing
    // Blackjack Hot Streak multipliers)! Only sync on genuine bust-out Rebuy top-ups (`options.isRebuy`).
    if (!options?.isRebuy) return;
    const currentCareerBankroll = this.save?.career?.clubBankroll ?? 0;
    if (vis.gameId === 'poker_holdem' && vis.pokerHud) {
      if (vis.pokerHud.humanStack > currentCareerBankroll) {
        this.save = updateSavedCasinoBankroll('poker_holdem', vis.pokerHud.humanStack, {
          isRebuy: true,
        });
      }
    } else if (vis.gameId === 'blackjack' && vis.blackjackHud) {
      if (vis.blackjackHud.bankroll > currentCareerBankroll) {
        this.save = updateSavedCasinoBankroll('blackjack', vis.blackjackHud.bankroll, {
          isRebuy: true,
        });
      }
    }
  }

  private clearCasinoBeatTimers(): void {
    if (this.pokerStareDownTimer !== null) {
      clearTimeout(this.pokerStareDownTimer);
      this.pokerStareDownTimer = null;
    }
    if (this.pokerShowdownRevealTimer !== null) {
      clearTimeout(this.pokerShowdownRevealTimer);
      this.pokerShowdownRevealTimer = null;
    }
  }

  private resetCasinoPerHandTrackers(): void {
    this.clearCasinoBeatTimers();
    resetCasinoChromeTransientState();
    this.lastRivalActionKey = '';
    this.lastRivalActionAtMs = 0;
    this.lastPokerStreetBeatKey = '';
    this.lastPokerSplitPotBeatKey = '';
    this.lastPokerAiReraiseSeq = -1;
    this.lastPokerAiBetStreetKey = '';
    this.lastPokerAiBetActorId = '';
    this.lastPokerStareDownSeq = -1;
    this.lastPokerUpgradeGlintKey = '';
    this.lastGoFishWishFlashSeq = -1;
    this.lastSunnyTailThumpKey = '';
    this.lastPokerRiverSweatCueKey = '';
    this.lastBjDoublePeelCueKey = '';
    this.lastBlackjackPeekBeatKey = '';
    this.lastBlackjackDealerRunoutKey = '';
    this.lastBlackjackDealerBustKey = '';
    this.lastBlackjackDealerBustCelebratedHand = -1;
    this.cutCardFlickFiredViaBridge = false;
    this.pokerPeekedHandNumber = -1;
    this.isContinuousCardSqueezeActive = false;
    this.prevBlackjackDealerHoleRevealed = false;
    this.broadcastDirector?.endPokerStareDownBeat?.(performance.now());
    this.broadcastDirector?.banterQueue?.clear?.();
    this.broadcastDirector?.dismissBanter?.();
    this.broadcastDirector?.clearChyron?.();
    this.broadcastDirector?.setCardSqueezeProgress?.(0);
    this.broadcastDirector?.setPokerSizingHeat?.(0);
    this.audioEngine?.endCardSqueeze?.();
    this.audioEngine?.stopStareDown?.();
    const dir = this.tableStage?.getDirectorApi?.();
    dir?.releaseStareDown?.();
    dir?.setChipDragPreview?.(null);
    (
      dir as { setHighlightedWinningCardIds?: (ids: string[] | null) => void } | undefined
    )?.setHighlightedWinningCardIds?.(null);
  }

  private syncStageVisualState(visual: TableSceneVisualState): void {
    const normalized = normalizeCasinoVisualState(visual);
    const masked = resolveStageVisualStateForSync(normalized, {
      nowMs: performance.now(),
      humanLaydownSettleUntilMs: this.humanLaydownSettleUntilMs,
      crazyEightsLegalGlintUntilMs: this.crazyEightsLegalGlintUntilMs,
      xrayWarCounts: this.activeXRayWarCounts,
    });
    // Stage 10 Physical Storytelling Enrichment (Gin Rummy melds/layoffs + Blackjack push tap-back)
    const ginHudForStage = masked.gameId === 'gin_rummy' ? masked.ginHud : null;
    const ginMeldGroupsForStage = ginHudForStage?.meldGroups?.length ? ginHudForStage.meldGroups : undefined;
    const ginMeldCardIdsForStage = ginMeldGroupsForStage
      ? ginMeldGroupsForStage.flat()
      : undefined;
    const ginLayoffFlightsForStage =
      masked.gameId === 'gin_rummy' && masked.ginShowdownSequence?.defenderLayoffs?.length
        ? masked.ginShowdownSequence.defenderLayoffs.map((l, idx) => ({
            seq: (ginHudForStage?.handNumber ?? 1) * 100 + idx + 1,
            card: l.card,
            fromSeat: masked.ginShowdownSequence?.defenderId === 'human' ? 'human' : 'cpu',
            targetMeldIndex: l.targetMeldIndex,
          }))
        : undefined;
    const stageSyncPayload =
      ginMeldGroupsForStage || ginHudForStage?.upcardExtendsMeld || ginLayoffFlightsForStage
        ? ({
            ...masked,
            ...(ginMeldCardIdsForStage ? { ginMeldCardIds: ginMeldCardIdsForStage } : {}),
            ...(ginMeldGroupsForStage ? { ginMeldGroups: ginMeldGroupsForStage } : {}),
            ...(ginHudForStage?.upcardExtendsMeld ? { ginUpcardExtendsMeld: true } : {}),
            ...(ginLayoffFlightsForStage ? { ginLayoffFlights: ginLayoffFlightsForStage } : {}),
          } as TableSceneVisualState)
        : masked;
    this.tableStage.syncVisualState(stageSyncPayload);
    const director = this.tableStage.getDirectorApi?.();
    const isCasino = masked.gameId === 'poker_holdem' || masked.gameId === 'blackjack';
    const bjPushSeqNow =
      masked.gameId === 'blackjack' && masked.blackjackHud?.lastChipSettlement?.kind === 'push'
        ? masked.blackjackHud.lastChipSettlement.seq
        : undefined;
    const pbVisualForStage =
      isCasino && masked.pokerBlackjackState
        ? {
            ...masked.pokerBlackjackState,
            ...(masked.pokerHud?.lastChipLaunch ? { lastChipLaunch: masked.pokerHud.lastChipLaunch } : {}),
            ...(masked.pokerHud?.lastFoldMuck ? { lastFoldMuck: masked.pokerHud.lastFoldMuck } : {}),
            ...(masked.pokerHud?.liveHandRank?.handUpgradedThisStreet ||
            masked.pokerHud?.liveHandRank?.justImproved
              ? { handUpgradedThisStreet: true }
              : {}),
            ...(masked.pokerHud?.showdownReveal?.revealQueue?.length
              ? {
                  showdownRevealOrder: masked.pokerHud.showdownReveal.revealQueue
                    .map((step) => step.compass)
                    .filter((c) => c !== 'south'),
                }
              : {}),
            ...(typeof bjPushSeqNow === 'number' ? { blackjackPushSeq: bjPushSeqNow } : {}),
          }
        : null;
    director?.syncPokerBlackjackVisuals?.(pbVisualForStage);
    // Stage 10 Monotonic Audio Storytelling Triggers (Gin Rummy meld/draw + Blackjack dealer peek/flip)
    const stage10AudioExt = this.getAudioExt() as ReturnType<typeof this.getAudioExt> & {
      playGinMeldComplete?: (tier: 'meld' | 'knock_ready' | 'gin_ready') => void;
      playGinDrawAction?: (kind: 'discard_snatch' | 'stock_pull', compass?: AnySeatCompass) => void;
      playBlackjackDealerPeek?: (stage: 'peek_lift' | 'no_bj_settle' | 'hole_flip', compass?: AnySeatCompass) => void;
    };
    if (ginHudForStage) {
      if (
        ginHudForStage.meldJustCompleted &&
        ginHudForStage.meldCompletedSeq > 0 &&
        ginHudForStage.meldCompletedSeq !== this.lastGinMeldCompletedSeq
      ) {
        this.lastGinMeldCompletedSeq = ginHudForStage.meldCompletedSeq;
        const meldTier: 'meld' | 'knock_ready' | 'gin_ready' =
          ginHudForStage.ginReady || ginHudForStage.bigGinReady
            ? 'gin_ready'
            : ginHudForStage.knockReady
              ? 'knock_ready'
              : 'meld';
        void stage10AudioExt?.playGinMeldComplete?.(meldTier);
      }
      const rivalMove = ginHudForStage.lastRivalMove;
      if (rivalMove && rivalMove.seq > 0 && rivalMove.seq !== this.lastGinRivalMoveSeq) {
        this.lastGinRivalMoveSeq = rivalMove.seq;
        if (rivalMove.kind === 'draw_discard') {
          void stage10AudioExt?.playGinDrawAction?.('discard_snatch', 'north');
        } else if (rivalMove.kind === 'draw_stock') {
          void stage10AudioExt?.playGinDrawAction?.('stock_pull', 'north');
        }
      }
    }
    if (masked.gameId === 'blackjack' && masked.blackjackHud) {
      const bjHudSync = masked.blackjackHud;
      const bjHandNo = masked.blackjackBroadcastSnapshot?.handNumber ?? 0;
      const revealStepKey = `${bjHandNo}:${bjHudSync.dealerRevealStep ?? ''}:${bjHudSync.dealerPeekBeat ?? ''}`;
      if (revealStepKey !== this.lastBjRevealStepKey) {
        this.lastBjRevealStepKey = revealStepKey;
        if (bjHudSync.dealerRevealStep === 'hole_flip') {
          void stage10AudioExt?.playBlackjackDealerPeek?.('hole_flip', 'north');
        } else if (
          bjHudSync.dealerPeekBeat === 'peeking_ace' ||
          bjHudSync.dealerPeekBeat === 'peeking_ten'
        ) {
          void stage10AudioExt?.playBlackjackDealerPeek?.('peek_lift', 'north');
        } else if (bjHudSync.dealerPeekBeat === 'safe_continue') {
          void stage10AudioExt?.playBlackjackDealerPeek?.('no_bj_settle', 'north');
        }
      }
      if (
        bjHudSync.lastChipSettlement &&
        bjHudSync.lastChipSettlement.seq !== this.lastBjChipSettlementSeq
      ) {
        this.lastBjChipSettlementSeq = bjHudSync.lastChipSettlement.seq;
      }
    }
    const gfMonWish =
      masked.gameId === 'go_fish' ? masked.northStarTelemetry?.goFishMonitor : null;
    const wishSeq = gfMonWish?.pondDrawSeq ?? -1;
    if (gfMonWish?.fishedYourWishSeatId && wishSeq !== this.lastGoFishWishFlashSeq) {
      this.lastGoFishWishFlashSeq = wishSeq;
      (
        director as
          | (typeof director & { triggerPondDrawWishFlash?: (seatOrId: string) => void })
          | undefined
      )?.triggerPondDrawWishFlash?.(gfMonWish.fishedYourWishSeatId);
    }
    const heat = typeof masked.tableHeat === 'number' ? masked.tableHeat : 0;
    const explicitTier =
      typeof masked.tableHeatTier === 'number'
        ? Math.max(0, Math.min(3, Math.round(masked.tableHeatTier)))
        : typeof masked.pokerBlackjackState?.tableHeatTier === 'number'
          ? Math.max(0, Math.min(3, Math.round(masked.pokerBlackjackState.tableHeatTier)))
          : 0;
    const scalarTier = heat >= 0.82 ? 3 : heat >= 0.58 ? 2 : heat >= 0.3 ? 1 : 0;
    const heatTier: 0 | 1 | 2 | 3 = !isCasino
      ? 0
      : (Math.max(explicitTier, scalarTier) as 0 | 1 | 2 | 3);
    director?.setTableHeatTier?.(heatTier);
    this.audioEngine?.setTableHeatTier?.(heatTier);

    // Stage 5 Superstar Pillar 1 (Clutch Mode 3D Lighting + Silence Drop + Slow-Mo Deciding Card + Chip Sweep)
    // & Pillar 2 (Living Rival Psychology Temperament & Visual Tells)
    const dirSuperstar = director as
      | (typeof director & {
          setClutchSpotlight?: (level01: number) => void;
          triggerSlowMoCardFlip?: (cardId: string, holdMs?: number) => void;
          triggerPotSweepToSeat?: (seatId: string) => void;
          setRivalTemperament?: (
            seatId: string,
            state: 'calm' | 'tilted' | 'ice_cold',
            activeVisualTell?: string | null,
          ) => void;
        })
      | undefined;
    const audioSuperstar = this.audioEngine as
      | (AudioEngine & {
          setClutchMode?: (level01: number) => void;
          playClutchCardSnap?: () => Promise<void>;
          playClutchAnticipationHush?: (intensity01?: number) => Promise<void>;
          playClutchDecidingCardImpact?: (outcome: 'win' | 'loss' | 'shock') => Promise<void>;
          playCharacterTellFoley?: (
            kind: 'sweat_pressure' | 'shock_jolt' | 'busted_groan' | 'smug_win',
            seatCompass?: AnySeatCompass,
          ) => Promise<void>;
          playReactionTellFoley?: (
            reaction: string,
            seatCompass?: AnySeatCompass,
          ) => Promise<void>;
          playBossCrownVictory?: (seatCompass?: AnySeatCompass) => Promise<void>;
        })
      | undefined;
    const nowPerfMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const clutch = masked.clutchDrama ?? null;
    const bcClutchLevel =
      (
        this.broadcastDirector as BroadcastDirector & {
          getActiveClutchSpotlightLevel?: (nowMs?: number) => number;
        }
      )?.getActiveClutchSpotlightLevel?.(nowPerfMs) ?? 0;
    const rawDramaLevel = clutch?.active ? Math.max(0, Math.min(1, clutch.level01 ?? 0.85)) : 0;
    const prevClutchLevel = this.lastClutchLevel01 ?? 0;
    const clutchLevel = Math.max(0, Math.min(1, Math.max(rawDramaLevel, bcClutchLevel)));
    if (Math.abs(clutchLevel - prevClutchLevel) > 0.01) {
      this.lastClutchLevel01 = clutchLevel;
      dirSuperstar?.setClutchSpotlight?.(clutchLevel);
      (
        this.tableStage as TableStage & {
          setClutchSpotlight?: (level01: number) => void;
        }
      )?.setClutchSpotlight?.(clutchLevel);
      audioSuperstar?.setClutchMode?.(clutchLevel);
      if (
        clutchLevel >= 0.72 &&
        prevClutchLevel < 0.45 &&
        nowPerfMs - (this.lastClutchHushAtMs ?? 0) >= 2200
      ) {
        this.lastClutchHushAtMs = nowPerfMs;
        void audioSuperstar?.playClutchAnticipationHush?.(clutchLevel);
      }
    }
    if (clutch?.active && clutch.decidingCardId) {
      const cardKey = `${this.config.gameId}:${clutch.reason}:${clutch.decidingCardId}`;
      if (cardKey !== this.lastClutchDecidingCardKey) {
        this.lastClutchDecidingCardKey = cardKey;
        const snapToken = this.runToken;
        this.broadcastDirector?.triggerClimaxSilenceDrop?.(240);
        dirSuperstar?.triggerSlowMoCardFlip?.(clutch.decidingCardId, 450);
        // [MIX-01] Land the bass-weighted acoustic card snap + hush release cleanly AFTER the 240ms silence drop
        // right as the 450ms slow-mo deciding card hits the baize!
        setTimeout(() => {
          if (snapToken !== this.runToken || this.mode !== 'table') return;
          if (typeof audioSuperstar?.playClutchDecidingCardImpact === 'function') {
            const impactOutcome: 'win' | 'loss' | 'shock' =
              clutch.potSweepWinnerSeatId === 'human' || clutch.potSweepWinnerSeatId === 'south'
                ? 'win'
                : clutch.potSweepWinnerSeatId
                  ? 'loss'
                  : 'shock';
            void audioSuperstar.playClutchDecidingCardImpact(impactOutcome);
          } else {
            void audioSuperstar?.playClutchCardSnap?.();
          }
        }, 410);
      }
    }
    if (clutch?.potSweepWinnerSeatId) {
      const sweepHandNum =
        masked.pokerBroadcastSnapshot?.handNumber ??
        masked.blackjackBroadcastSnapshot?.handNumber ??
        0;
      const sweepKey = `${this.config.gameId}:${sweepHandNum}:${clutch.potSweepWinnerSeatId}`;
      if (
        sweepKey !== this.lastClutchPotSweepKey &&
        !/^(?:push|tie|draw|none)$/i.test(String(clutch.potSweepWinnerSeatId ?? '').trim())
      ) {
        this.lastClutchPotSweepKey = sweepKey;
        try {
          dirSuperstar?.triggerPotSweepToSeat?.(clutch.potSweepWinnerSeatId);
        } catch {
          // Never let a 3D chip-sweep animation crash live table telemetry!
        }
      }
    }
    if (dirSuperstar?.setRivalTemperament) {
      if (!this.lastPersistentReactionSigBySeat) {
      this.lastPersistentReactionSigBySeat = new Map<string, string>();
    }
    if (!this.lastPersistentReactionRefreshAtBySeat) {
      this.lastPersistentReactionRefreshAtBySeat = new Map<string, number>();
    }
    for (const rv of masked.rivals) {
        dirSuperstar.setRivalTemperament(
          rv.playerId,
          rv.temperament ?? 'calm',
          rv.activeVisualTell ?? null,
        );
      }
    }

    // Stage 13 Ultra Live PiP & Table Reaction Sync:
    // Bridges Gameplay's 6-state `rivalReactions` + persistent Blackjack `BUST`/`21` + CPU thinking `gaze_hand`
    // so PiP monitors NEVER snap back to a frozen happy grin under a red `BUST` badge (`[BUG-TESTER-01]`)
    // and thinking CPUs look down at their cards instead of dead-staring into the lens!
    const maskedExt = masked as typeof masked & {
      rivalReactions?: Readonly<
        Record<
          string,
          {
            reaction?: string;
            intensity01?: number;
            expiresAtMs?: number;
          }
        >
      >;
      activeBossChallenge?: {
        roomId?: string;
        bossMascotId?: string;
        justDefeatedBoss?: boolean;
      } | null;
    };
    const bjSnapshots = masked.blackjackHud?.seatSnapshots ?? [];
    const bjPhaseNow = String(masked.blackjackHud?.phase ?? '');
    const isBjSettledPhase = /hand_over|settle|dealer|payout|complete|done/i.test(bjPhaseNow);
    const dirReactionExt = director as
      | (typeof director & {
          setPartnerReaction?: (seatOrId: string, reactionKey: string, durationMs?: number) => boolean;
        })
      | undefined;

    if (!this.lastPersistentReactionSigBySeat) {
      this.lastPersistentReactionSigBySeat = new Map<string, string>();
    }
    if (!this.lastPersistentReactionRefreshAtBySeat) {
      this.lastPersistentReactionRefreshAtBySeat = new Map<string, number>();
    }
    for (const rv of masked.rivals) {
      if ((rv as VisualRivalSeat & { seatDeparted?: boolean }).seatDeparted) continue;
      const isRivalActiveTurn = Boolean(
        rv.isActiveTurn ||
          visual.rivals.some((origR) => origR.playerId === rv.playerId && origR.isActiveTurn),
      );
      const gpEntry = maskedExt.rivalReactions?.[rv.playerId];
      const gpRaw =
        gpEntry && (!gpEntry.expiresAtMs || gpEntry.expiresAtMs >= Date.now() - 50)
          ? String(gpEntry.reaction ?? '').trim()
          : '';

      let desiredRaw = gpRaw && gpRaw !== 'neutral' ? gpRaw : '';
      if (!desiredRaw && masked.gameId === 'blackjack' && bjSnapshots.length > 0) {
        const snap = bjSnapshots.find(
          (s) => s.seatId === rv.playerId || s.name?.toLowerCase() === rv.name?.toLowerCase(),
        ) as
          | {
              seatId?: string;
              name?: string;
              status?: string;
              outcome?: string;
              total?: number;
            }
          | undefined;
        const st = String(snap?.status ?? '').toLowerCase();
        const out = String(snap?.outcome ?? '').toLowerCase();
        if (st.includes('bust') || (isBjSettledPhase && (out.includes('loss') || out.includes('lose') || out.includes('bust')))) {
          desiredRaw = 'busted_groan';
        } else if (st.includes('blackjack') || (isBjSettledPhase && (out.includes('win') || out.includes('blackjack')))) {
          desiredRaw = 'smug_win';
        } else if (!masked.isHumanTurn && isRivalActiveTurn && (snap?.total === 15 || snap?.total === 16)) {
          desiredRaw = 'sweat_pressure';
        }
      }
      if (!desiredRaw && !masked.isHumanTurn && isRivalActiveTurn && !this.postHandHandle) {
        desiredRaw = 'study_cards';
      }

      const prevSig = this.lastPersistentReactionSigBySeat.get(rv.playerId) ?? '';
      const lastRefreshAt = this.lastPersistentReactionRefreshAtBySeat.get(rv.playerId) ?? 0;

      if (desiredRaw) {
        const mappedExpr: DirectorExpressionKey =
          desiredRaw === 'shock_jolt'
            ? 'shock_jolt'
            : desiredRaw === 'smug_win'
              ? 'smug_win'
              : desiredRaw === 'busted_groan'
                ? 'busted_groan'
                : desiredRaw === 'sweat_pressure' || desiredRaw === 'tell_signature'
                  ? 'tell_signature'
                  : 'gaze_hand';
        const isChanged = prevSig !== desiredRaw;
        if (isChanged || nowPerfMs - lastRefreshAt >= 1200) {
          this.lastPersistentReactionSigBySeat.set(rv.playerId, desiredRaw);
          this.lastPersistentReactionRefreshAtBySeat.set(rv.playerId, nowPerfMs);
          const holdMs =
            desiredRaw === 'busted_groan' || desiredRaw === 'smug_win' ? 3600 : desiredRaw === 'study_cards' ? 2200 : 2400;
          if (desiredRaw === 'study_cards' || mappedExpr === 'gaze_hand') {
            director?.setRivalGaze?.(rv.playerId, 'hand');
          } else {
            director?.setRivalGaze?.(rv.playerId, null);
          }
          dirReactionExt?.setPartnerReaction?.(rv.playerId, desiredRaw, holdMs);
          director?.triggerRivalExpression?.(rv.playerId, mappedExpr, holdMs);

          if (
            isChanged &&
            (desiredRaw === 'sweat_pressure' ||
              desiredRaw === 'shock_jolt' ||
              desiredRaw === 'busted_groan' ||
              desiredRaw === 'smug_win' ||
              desiredRaw === 'study_cards') &&
            nowPerfMs - (this.lastTellFoleyAtMs ?? 0) >= 1450
          ) {
            this.lastTellFoleyAtMs = nowPerfMs;
            const seatCompass = (rv.seatCompass6Max ?? rv.seatCompass ?? 'north') as AnySeatCompass;
            if (typeof audioSuperstar?.playReactionTellFoley === 'function') {
              void audioSuperstar.playReactionTellFoley(desiredRaw, seatCompass);
            } else if (desiredRaw !== 'study_cards') {
              void audioSuperstar?.playCharacterTellFoley?.(desiredRaw, seatCompass);
            }
          }
        }
      } else if (prevSig) {
        this.lastPersistentReactionSigBySeat.delete(rv.playerId);
        this.lastPersistentReactionRefreshAtBySeat.delete(rv.playerId);
        if (prevSig === 'study_cards' || prevSig === 'gaze_hand') {
          director?.setRivalGaze?.(rv.playerId, null);
        }
      }
    }

    if (maskedExt.activeBossChallenge?.justDefeatedBoss) {
      const bossKey = `${maskedExt.activeBossChallenge.roomId ?? this.config?.worldId ?? ''}:${maskedExt.activeBossChallenge.bossMascotId ?? 'boss'}`;
      if (bossKey !== (this.lastBossCrownVictoryKey ?? '')) {
        this.lastBossCrownVictoryKey = bossKey;
        void audioSuperstar?.playBossCrownVictory?.();
      }
    }
    if (typeof document !== 'undefined' && document.body) {
      if (heatTier === 3) document.body.dataset.tableHeat = 'molten';
      else if (heatTier === 2) document.body.dataset.tableHeat = 'hot';
      else if (heatTier === 1) document.body.dataset.tableHeat = 'warm';
      else delete document.body.dataset.tableHeat;
    }
    if (masked.gameId === 'poker_holdem' && masked.pokerHud) {
      const pHud = masked.pokerHud;
      const holeCardsNow = masked.pokerBlackjackState?.pokerHoleCards ?? [];
      const holeBridgeFaceUp =
        holeCardsNow.length > 0 && holeCardsNow.every((c) => c.faceUp === true);
      if (pHud.holeCardSqueeze >= 0.55 || holeBridgeFaceUp) {
        const curPkHand = masked.pokerBroadcastSnapshot?.handNumber ?? -1;
        if (curPkHand > 0) this.pokerPeekedHandNumber = curPkHand;
      }
      const bbMatch = pHud.blindsLabel?.match(/\/\s*\$?([\d,]+)/);
      const bigBlind = bbMatch ? Math.max(1, Number(bbMatch[1].replace(/,/g, '')) || 20) : 20;
      const potBigBlinds = (pHud.potSize ?? 0) / bigBlind;
      const isShortStack = pHud.humanStack > 0 && pHud.humanStack <= bigBlind * 5;
      this.audioEngine?.setPotGravityMix?.(potBigBlinds, isShortStack);
      if (typeof document !== 'undefined' && document.body) {
        if (isShortStack) document.body.dataset.shortStack = '1';
        else delete document.body.dataset.shortStack;
      }
      // Sunny (and any rival) audible under-table tail-thump tell!
      const thumpRival = masked.rivals.find((r) => Boolean(r.tailThumpAudio));
      if (thumpRival) {
        const thumpKey = `${masked.pokerBroadcastSnapshot?.handNumber ?? 1}:${pHud.street}:${thumpRival.playerId}`;
        if (thumpKey !== this.lastSunnyTailThumpKey) {
          this.lastSunnyTailThumpKey = thumpKey;
          void this.audioEngine?.playSunnyTailThumpTell?.(
            thumpRival.seatCompass6Max ?? thumpRival.seatCompass ?? 'north',
          );
        }
      }
      // Stage 9 Balatro-Grade Hand Ignition: 3D best-5 gold lift + subtle organic acoustic upgrade breath!
      const upBadge = pHud.liveHandRank as
        | (NonNullable<typeof pHud.liveHandRank> & {
            handUpgradedThisStreet?: boolean;
            bestFiveCardIds?: string[];
          })
        | undefined;
      if (upBadge?.justImproved || upBadge?.handUpgradedThisStreet) {
        const upKey = `${masked.pokerBroadcastSnapshot?.handNumber ?? 1}:${pHud.street}:${upBadge.madeLabel}`;
        if (upKey !== this.lastPokerUpgradeGlintKey) {
          this.lastPokerUpgradeGlintKey = upKey;
          const bestFive = upBadge.bestFiveCardIds ?? upBadge.liveBestFiveCardIds ?? [];
          if (bestFive.length > 0) {
            const dirUp = this.tableStage?.getDirectorApi?.() as
              | { triggerHandUpgradePulse?: (cardIds: string[]) => void }
              | undefined;
            if (typeof dirUp?.triggerHandUpgradePulse === 'function') {
              dirUp.triggerHandUpgradePulse(bestFive);
            } else {
              this.getTableStageExt().triggerHandUpgradePulse?.(bestFive);
            }
          }
          const upgradeAudio = this.getAudioExt();
          if (typeof upgradeAudio.playHoldemHandUpgrade === 'function') {
            const upLabel = String(upBadge.madeLabel ?? '');
            const upTier: 'pair' | 'two_pair' | 'trips' | 'monster' =
              upBadge.tier === 'monster' || /flush|straight|full house|quads|royal/i.test(upLabel)
                ? 'monster'
                : /three|trips|set/i.test(upLabel)
                  ? 'trips'
                  : /two pair/i.test(upLabel)
                    ? 'two_pair'
                    : 'pair';
            void upgradeAudio.playHoldemHandUpgrade(upTier, {
              street: pHud.street,
              isFlopCascade: pHud.street === 'flop',
            });
          } else {
            const glintTier: 1 | 2 | 3 =
              upBadge.tier === 'monster'
                ? 3
                : upBadge.tier === 'strong'
                  ? 2
                  : 1;
            void this.audioEngine?.playPokerHandUpgradeGlint?.(glintTier);
          }
        }
      }
    } else {
      if (typeof document !== 'undefined' && document.body) {
        delete document.body.dataset.shortStack;
      }
      if (!isCasino) {
        this.audioEngine?.setPotGravityMix?.(0, false);
      }
    }
    if (masked.rivalAction) {
      this.dispatchRivalActionBeat(masked.rivalAction);
    }
    // Cross-Game Empty-Chair Seat Departure (Poker $0 bust-out, Old Maid early clear-out):
    // Physically vacate departed seats instead of leaving frozen empty-handed mannequins on chairs,
    // while NEVER vacating an active All-In Poker contender mid-pot OR a rival who just busted on the
    // current Poker Showdown (keep them visibly seated reacting in the Showdown monitor until Next Hand!).
    if (director?.setSeatDeparted) {
      const holdBustedSeatsDuringPokerShowdown = Boolean(
        masked.gameId === 'poker_holdem' &&
          (Boolean(this.activeShowdownSummary) ||
            masked.pokerHud?.street === 'showdown' ||
            masked.phase === 'hand_over' ||
            masked.phase === 'match_over'),
      );
      if (!this.lastPersistentReactionSigBySeat) {
      this.lastPersistentReactionSigBySeat = new Map<string, string>();
    }
    if (!this.lastPersistentReactionRefreshAtBySeat) {
      this.lastPersistentReactionRefreshAtBySeat = new Map<string, number>();
    }
    for (const rv of masked.rivals) {
        const pokerSeatSnap =
          masked.gameId === 'poker_holdem'
            ? masked.pokerHud?.seatStacks?.find((s) => s.seatId === rv.playerId)
            : undefined;
        const isLivePokerAllIn = Boolean(
          masked.gameId === 'poker_holdem' &&
            (rv.isAllIn || pokerSeatSnap?.allIn) &&
            !rv.isEliminated &&
            !rv.isFolded &&
            !pokerSeatSnap?.folded,
        );
        const keepVisibleForShowdown = Boolean(
          holdBustedSeatsDuringPokerShowdown &&
            !rv.isFolded &&
            !pokerSeatSnap?.folded,
        );
        const departed =
          !isLivePokerAllIn &&
          !keepVisibleForShowdown &&
          Boolean(
            rv.seatDeparted ||
              (pokerSeatSnap && pokerSeatSnap.stack <= 0 && pokerSeatSnap.folded && !pokerSeatSnap.allIn),
          );
        director.setSeatDeparted(rv.playerId, departed);
      }
      if (masked.seatDepartedEvents && masked.seatDepartedEvents.length > 0) {
        for (const dep of masked.seatDepartedEvents) {
          const matchingRival = masked.rivals.find((r) => r.playerId === dep.seatId);
          if (matchingRival?.isAllIn && !matchingRival.isEliminated && !matchingRival.isFolded) continue;
          if (holdBustedSeatsDuringPokerShowdown && matchingRival && !matchingRival.isFolded) continue;
          director.setSeatDeparted(dep.seatId, true);
        }
      }
    }
    // Go Fish, Hearts Pass-3 Arrival Reveal, & cross-game matching/winning Hero card gold rim-glow (strictly cleared when empty!)
    if (director?.setHighlightedHeroCardIds) {
      const glowIds = masked.northStarTelemetry?.goFishMonitor?.highlightMatchingCardIds;
      const heartsPassGlow =
        masked.gameId === 'hearts' ? masked.heartsHud?.receivedPassCardIds : undefined;
      const winningGlow = masked.handOutcome?.winningCardIds;
      const activeGlowIds =
        glowIds && glowIds.length > 0
          ? [...glowIds]
          : heartsPassGlow && heartsPassGlow.length > 0
            ? [...heartsPassGlow]
            : winningGlow && winningGlow.length > 0
              ? [...winningGlow]
              : null;
      director.setHighlightedHeroCardIds(activeGlowIds);
    }
  }

  private handlePokerFoldWithFreeCheckGuard(): void {
    if (!this.controller) return;
    const vis = this.controller.getVisualState();
    const director = this.tableStage.getDirectorApi?.();
    if (vis.pokerHud?.freeCheckGuard) {
      director?.triggerHoleCardFoldFlick?.(true);
      void this.audioEngine.playInvalidTapReject?.();
      this.showEphemeralTableFeedback('Free check!', 1800);
      return;
    }
    director?.triggerHoleCardFoldFlick?.(false);
    void this.audioEngine.playMicroTactileTick('snap_commit');
    void this.handleUserResult(this.controller.pokerFold());
  }

  private handlePokerStareDownAction(seatId: string): void {
    if (!this.controller || this.config.gameId !== 'poker_holdem') return;
    this.stareDownHintRetired = true;
    const res = this.controller.pokerStareDown?.(seatId) ?? null;
    if (!res) return;
    void this.handleUserResult(res);
  }

  private handlePokerRabbitHuntAction(): void {
    if (!this.controller || this.config.gameId !== 'poker_holdem') return;
    const res = this.controller.pokerRabbitHunt?.() ?? null;
    if (!res) return;
    const vis = this.controller.getVisualState();
    const cards = vis.pokerHud?.rabbitHuntResult?.cards ?? vis.pokerHud?.rabbitHuntCards ?? [];
    const cardsLabel = cards.map(formatShortCardChip).join(' ');
    const director = this.tableStage.getDirectorApi?.();
    if (cards.length > 0) {
      director?.triggerRabbitHunt?.(cards);
    }
    const beat = this.broadcastDirector?.requestPokerRabbitHuntBeat?.(
      {
        cardsLabel: cardsLabel || undefined,
        detailText: vis.pokerHud?.rabbitHuntResult?.headline,
      },
      performance.now(),
    );
    if (beat?.decision.accepted && beat.decision.shotRequest) {
      director?.setShot?.(beat.decision.shotRequest);
      this.syncBodyCameraPresetDataset(vis);
    } else if (!this.broadcastDirector) {
      void this.audioEngine.playPokerRabbitHuntReveal?.();
    }
    void this.handleUserResult(res);
  }

  private handlePokerFlashBluffAction(): void {
    if (!this.controller || this.config.gameId !== 'poker_holdem') return;
    const res = this.controller.pokerFlashBluff?.() ?? null;
    if (!res) return;
    const vis = this.controller.getVisualState();
    const flashRes = vis.pokerHud?.flashedBluffResult;
    const cardsLabel = flashRes?.cards ? flashRes.cards.map(formatShortCardChip).join(' ') : undefined;
    const director = this.tableStage.getDirectorApi?.();
    const beat = this.broadcastDirector?.requestPokerFlashBluffBeat?.(
      {
        cardsLabel,
        victimSeatOrId: flashRes?.tiltedSeatIds?.[0],
      },
      performance.now(),
    );
    if (beat?.decision.accepted && beat.decision.shotRequest) {
      director?.setShot?.(beat.decision.shotRequest);
      this.syncBodyCameraPresetDataset(vis);
    }
    if (!this.broadcastDirector) {
      const reactors = vis.rivals
        .filter((r) => !flashRes?.tiltedSeatIds?.length || flashRes.tiltedSeatIds.includes(r.playerId))
        .slice(0, 3)
        .map((r) => ({
          mascotId: r.mascotId,
          seatCompass: (r.seatCompass6Max ?? r.seatCompass ?? 'north') as AnySeatCompass,
        }));
      void this.audioEngine.playFlashBluffReveal?.(reactors);
    }
    void this.handleUserResult(res);
  }

  private handlePokerSkipToNextHandAction(): void {
    if (!this.controller) return;
    const vis = this.controller.getVisualState();
    const canGenericSpectatorSkip = Boolean(vis.spectatorFlow?.canSkipToHandEnd);
    if (this.config.gameId !== 'poker_holdem' && !canGenericSpectatorSkip) return;
    this.clearCasinoBeatTimers();
    this.lastPokerStreetBeatKey = '';
    this.lastPokerStareDownSeq = -1;
    this.lastPokerUpgradeGlintKey = '';
    this.lastGoFishWishFlashSeq = -1;
    this.lastSunnyTailThumpKey = '';
    this.lastPokerRiverSweatCueKey = '';
    this.audioEngine?.stopStareDown?.();
    this.broadcastDirector?.cancelCutawaysForFastForward?.(performance.now());
    const dir = this.tableStage.getDirectorApi?.();
    dir?.releaseStareDown?.();
    const keepMultiRivalOverheadOnSkip = Boolean(
      this.config.gameId === 'poker_holdem' &&
        normalizeCasinoVisualState(vis).rivals.length >= 2 &&
        getCameraIntensity(this.save) !== 'steady' &&
        !this.tableStage.hasCustomCameraOrbit?.(),
    );
    if (keepMultiRivalOverheadOnSkip) {
      // Stage 11 RC2 `[RC1-P0-01]` Fix: NEVER call `dir.releaseCamera(0)` on 4P/6-Max Hold'em Skip-to-Next-Hand,
      // which dropped the camera off `overhead_felt_action` to oblique wide room view and wiped 3-Up/5-Up monitors!
      dir?.setShot?.({
        preset: 'overhead_felt_action',
        steepTableOnlyOverhead: true,
        shallowDofBokeh: false,
        blendMs: 0,
        holdMs: 0,
      });
    } else {
      dir?.releaseCamera?.(0);
    }
    const ctrlExt = this.controller as unknown as {
      skipSpectatorToHandEnd?: () => StepExecutionResult | boolean | null;
    };
    const res =
      this.config.gameId === 'poker_holdem'
        ? (this.controller.pokerSkipToNextHand?.() ?? null)
        : ctrlExt.skipSpectatorToHandEnd?.() ?? null;
    if (!res) return;
    if (this.config.gameId === 'poker_holdem' && !this.controller.isRoundOrMatchOver()) {
      this.broadcastDirector?.notifyNewPokerHand?.();
    }
    if (typeof res === 'object') {
      void this.handleUserResult(res);
    } else {
      this.renderScreen();
    }
  }

  private clearCrazyEightsLegalCardGlint(): void {
    if (this.crazyEightsLegalGlintTimer !== null) {
      clearTimeout(this.crazyEightsLegalGlintTimer);
      this.crazyEightsLegalGlintTimer = null;
    }
    if (this.ephemeralFeedbackTimer !== null) {
      clearTimeout(this.ephemeralFeedbackTimer);
      this.ephemeralFeedbackTimer = null;
    }
    this.ephemeralTableFeedback = null;
    this.crazyEightsLegalGlintUntilMs = 0;
  }

  private armCrazyEightsLegalCardGlint(reason: string, durationMs = 1450): void {
    this.clearCrazyEightsLegalCardGlint();
    this.crazyEightsLegalGlintUntilMs = performance.now() + durationMs;
    const feedbackTs = Date.now();
    this.ephemeralTableFeedback = {
      reason,
      timestamp: feedbackTs,
      target: 'pond',
    };
    void this.audioEngine.playInvalidTapReject();
    if (this.mode === 'table' && this.controller) {
      const vis = this.controller.getVisualState();
      this.syncStageVisualState(vis);
      this.renderTableChromeOnly(vis);
    }
    const armedToken = this.runToken;
    this.crazyEightsLegalGlintTimer = setTimeout(() => {
      this.crazyEightsLegalGlintTimer = null;
      this.crazyEightsLegalGlintUntilMs = 0;
      if (armedToken === this.runToken && this.mode === 'table' && this.controller && !this.isFolioOpen) {
        const vis = this.controller.getVisualState();
        this.syncStageVisualState(vis);
        this.renderTableChromeOnly(vis);
      }
    }, durationMs + 40);
    // Auto-clear ephemeral rejection whisper cleanly after TTL so it never stays frozen on idle tables
    this.ephemeralFeedbackTimer = setTimeout(() => {
      this.ephemeralFeedbackTimer = null;
      if (this.ephemeralTableFeedback?.timestamp === feedbackTs) {
        this.ephemeralTableFeedback = null;
        if (armedToken === this.runToken && this.mode === 'table' && this.controller && !this.isFolioOpen) {
          this.renderTableChromeOnly(this.controller.getVisualState());
        }
      }
    }, 3650);
  }

  private showEphemeralTableFeedback(
    reason: string,
    ttlMs = 2200,
    tone: 'error' | 'status' = 'error',
  ): void {
    if (this.ephemeralFeedbackTimer) {
      clearTimeout(this.ephemeralFeedbackTimer);
      this.ephemeralFeedbackTimer = null;
    }
    const feedbackTs = Date.now();
    this.ephemeralTableFeedback = {
      reason,
      timestamp: feedbackTs,
      tone,
    };
    if (this.mode === 'table' && this.controller && !this.isFolioOpen) {
      this.renderTableChromeOnly(this.controller.getVisualState());
    }
    const armedToken = this.runToken;
    this.ephemeralFeedbackTimer = setTimeout(() => {
      this.ephemeralFeedbackTimer = null;
      if (this.ephemeralTableFeedback?.timestamp === feedbackTs) {
        this.ephemeralTableFeedback = null;
        if (armedToken === this.runToken && this.mode === 'table' && this.controller && !this.isFolioOpen) {
          this.renderTableChromeOnly(this.controller.getVisualState());
        }
      }
    }, ttlMs);
  }

  private handleWildSuitSelection(suit: Suit): void {
    const res = this.controller?.handleWildSuitClick(suit) ?? null;
    if (res) {
      void this.audioEngine.playCrazyEightsAction?.('suit_declared', 'south');
    }
    void this.handleUserResult(res);
  }

  private handlePondInteraction(pondSlot?: number, insertSlot?: number): void {
    const preVis = this.controller?.getVisualState() ?? null;
    const res = this.controller?.handlePondClick(pondSlot, insertSlot) ?? null;
    if (!res && preVis?.gameId === 'crazy_eights' && preVis.isHumanTurn) {
      const hasPlayable = preVis.humanHand.some((h) => h.isPlayable);
      const rej = this.controller?.getLastRejection();
      if (hasPlayable || rej) {
        const msg =
          rej?.reason ||
          'Play a matching card or Wild 8 from your hand!';
        if (rej) {
          this.lastHandledRejectionTs = rej.timestamp;
        }
        this.armCrazyEightsLegalCardGlint(msg, 1450);
        return;
      }
    }
    void this.handleUserResult(res);
    if (res && preVis?.gameId === 'crazy_eights') {
      void this.audioEngine.playCrazyEightsAction?.('stock_draw', 'south');
    }
    if (res && preVis?.gameId === 'go_fish') {
      // Stage 6 Law 1 & 2: Stay calmly on current Pond / Overhead view with tactile water-ripple micro-juice
      // instead of snapping into a jarring 660ms `macro_felt` cutaway (`s6b_01_gofish_t0`)!
      this.tableStage.getDirectorApi?.()?.triggerImpactMicroJuice?.('go_fish_pond');
    }
  }

  private handleGoFishRivalTargetSwitch(
    rivalIdOrCompass: string,
    opts?: { allowCommitIfAlreadySelected?: boolean; fromEdgeCue?: boolean },
  ): boolean {
    if (this.mode !== 'table' || !this.controller || this.config.gameId !== 'go_fish') {
      return false;
    }
    const vis = this.controller.getVisualState();
    if (
      !vis.isHumanTurn ||
      vis.pond.isClickable ||
      vis.pendingGoFishReply ||
      vis.rivals.length < 2
    ) {
      return false;
    }
    const queryLower = rivalIdOrCompass.trim().toLowerCase();
    const rival = vis.rivals.find(
      (r) =>
        r.playerId === rivalIdOrCompass ||
        (r.seatCompass ?? r.compass)?.toLowerCase() === queryLower,
    );
    if (!rival || !rival.isTargetable) return false;
    const comp = (rival.seatCompass ?? rival.compass ?? 'north') as SeatCompass;
    const wasAlreadySelected = Boolean(rival.isSelectedTarget);
    const hasStagedOrSelectedBefore = Boolean(
      this.stagedHandCard || vis.selectedCardId || vis.humanHand.some((h) => h.isSelected),
    );
    const shouldSwitchOnly = opts?.fromEdgeCue || !wasAlreadySelected || !hasStagedOrSelectedBefore;
    if (!shouldSwitchOnly && opts?.allowCommitIfAlreadySelected) {
      return false;
    }
    const switched = Boolean(
      this.controller.setSelectedTarget?.(rival.playerId) ||
        this.controller.setGoFishTarget?.(rival.playerId) ||
        this.controller.setSelectedTarget?.(comp) ||
        this.controller.setGoFishTarget?.(comp),
    );
    if (!switched && !wasAlreadySelected) return false;
    // Clear manualFocusSeat + stale lock key so Portrait Ask-Cam pans immediately & unambiguously
    // to the newly locked rival instead of firing a surprise Ask on the first tap!
    this.tableStage.focusSeatCompass(null);
    this.goFishTargetLockKey = null;
    this.tableStage.setTargetLockSeat?.(comp);
    void this.audioEngine.play('ui_click');
    const updatedVis = this.controller.getVisualState();
    this.syncGoFishTargetLockCamera(updatedVis, true);
    const shortName = rival.name.replace(/^Captain\s+/i, '').replace(/^Professor\s+/i, '').split(/\s+/)[0] || rival.name;
    const hasStagedOrSelected = Boolean(
      this.stagedHandCard || updatedVis.selectedCardId || updatedVis.humanHand.some((h) => h.isSelected),
    );
    this.showEphemeralTableFeedback(
      hasStagedOrSelected
        ? `Target locked: ${shortName} — tap Ask or rival again`
        : `Target locked: ${shortName} — pick a card to Ask`,
      1750,
      'status',
    );
    this.renderScreen();
    return true;
  }

  private syncGoFishTargetLockCamera(
    visual: TableSceneVisualState,
    forceUserSwitch = false,
    fromTelemetrySync = false,
  ): void {
    const tcActive = Boolean(this.broadcastDirector?.tableCam.getSnapshot().active);
    if (!forceUserSwitch && this.broadcastDirector?.hasActiveProtectedShot(performance.now())) {
      // Never kill an active Go Fish 4-Card Book macro showcase or heist reaction cutaway!
      return;
    }
    if (
      !forceUserSwitch &&
      (this.isThumbCamDragging || this.tableStage.hasCustomCameraOrbit?.())
    ) {
      // Never yank the camera back out of the player's thumb while they look around!
      return;
    }
    const isLiveGoFishTvMulti = Boolean(
      this.controller &&
        visual.gameId === 'go_fish' &&
        visual.rivals.length >= 2 &&
        !visual.pendingGoFishReply &&
        !visual.pond.isClickable &&
        getCameraIntensity(this.save) !== 'steady' &&
        Boolean(this.broadcastDirector),
    );
    if (isLiveGoFishTvMulti && this.broadcastDirector) {
      // [BUG-S6-C1-01] Stage 6 Law 2: On 3P/4P Go Fish TV Broadcast Hero Turn, ALWAYS guarantee
      // 2-Up/3-Up Straight-On 0° Dual Studio Monitors over Overhead Pond — NEVER hijack Turn 0
      // into single-rival `eyes_over_cards` even if `syncGoFishTargetLockCamera` runs before monitors mount!
      const gfMonNowMs = performance.now();
      const dirGfMon = this.tableStage.getDirectorApi?.();
      const curGfDual = this.broadcastDirector.getRenderState?.(gfMonNowMs)?.dualMonitors;
      const needsInteractiveGfUpgrade =
        !curGfDual?.active || (visual.isHumanTurn && curGfDual.mode !== 'interactive_target');
      if (needsInteractiveGfUpgrade) {
        if (
          !fromTelemetrySync &&
          !this.isSyncingGoFishTelemetry &&
          visual.northStarTelemetry?.goFishMonitor?.rivals?.length
        ) {
          this.isSyncingGoFishTelemetry = true;
          try {
            this.syncBroadcastVisualTelemetry(visual);
          } finally {
            this.isSyncingGoFishTelemetry = false;
          }
        }
        const postSyncDual = this.broadcastDirector.getRenderState?.(gfMonNowMs)?.dualMonitors;
        if (!postSyncDual?.active || (visual.isHumanTurn && postSyncDual.mode !== 'interactive_target')) {
          this.broadcastDirector.activateStudioMonitorsForMatch?.(
            {
              gameId: 'go_fish',
              activeSeatId: null,
              emitLowerThird: false,
            },
            gfMonNowMs,
          );
        }
      }
      if (dirGfMon?.setShot && dirGfMon.getShotState?.().activePreset !== 'overhead_felt_action') {
        dirGfMon.setShot({
          preset: 'overhead_felt_action',
          steepTableOnlyOverhead: true,
          blendMs: 0,
          holdMs: 0,
        });
      }
      this.syncDirectorMultiFeeds(gfMonNowMs);
      this.syncBodyCameraPresetDataset(visual);
      this.tableStage.setTargetLockSeat?.(null);
      this.goFishTargetLockKey = null;
      return;
    }
    const vp = detectViewportBroadcastOrientation();
    const shouldLockTarget = shouldLockGoFishPortraitTarget(visual, {
      mode: this.mode,
      activeShowdown: Boolean(this.activeShowdownSummary),
      tableCamActive: tcActive,
      cameraMode: this.tableStage.getCameraMode?.() ?? 'cinematic',
      viewportWidth: vp.width,
      viewportHeight: vp.height,
    });

    if (!shouldLockTarget) {
      this.tableStage.setTargetLockSeat?.(null);
      if (this.goFishTargetLockKey !== null) {
        this.goFishTargetLockKey = null;
        const dir = this.tableStage.getDirectorApi?.();
        if (
          visual.gameId === 'go_fish' &&
          visual.rivals.length >= 2 &&
          visual.pond.isClickable &&
          (dir?.getShotState?.().activePreset === 'eyes_over_cards' ||
            dir?.getShotState?.().activePreset === 'iso_actor_0deg')
        ) {
          this.broadcastDirector?.notifyPlayerInteraction(performance.now());
          const isTvNow = getCameraIntensity(this.save) !== 'steady';
          if (isTvNow && dir?.setShot) {
            // [BUG-PLAY-GF-01] When Hero must TAP POND after GO FISH!, cut immediately from tight
            // waist-up `iso_actor_0deg` onto Steep Above-Table `overhead_felt_action` so the Ocean/Pond
            // stack sits dead-center & unmistakable instead of buried behind Hero's hand!
            const pondNowMs = performance.now();
            const pondBeat = this.broadcastDirector?.requestControlRoomBeat?.(
              {
                kind: 'overhead_felt',
                gameId: 'go_fish',
                actorSeatId: visual.rivals[0]?.playerId ?? null,
                postActionHoldMs: 1400,
                activeRivalCount: visual.rivals.length,
              },
              pondNowMs,
            );
            if (pondBeat?.accepted && pondBeat.shotRequest) {
              dir.setShot(pondBeat.shotRequest);
              this.syncDirectorMultiFeeds(pondNowMs);
            } else {
              dir.setShot({
                preset: 'overhead_felt_action',
                blendMs: 0,
                holdMs: 0,
              });
            }
            this.syncBodyCameraPresetDataset(visual);
          } else {
            dir.releaseCamera(260);
          }
        }
      }
      if (visual.gameId === 'go_fish' && visual.pond.isClickable) {
        this.tableStage.focusSeatCompass(null);
        const isTvPondNow =
          visual.rivals.length >= 2 &&
          !visual.pendingGoFishReply &&
          getCameraIntensity(this.save) !== 'steady' &&
          Boolean(this.broadcastDirector);
        if (isTvPondNow && this.broadcastDirector) {
          // Stage 6 Law 2 (`01b` Fix): Keep 2-Up/3-Up Studio Monitors alive above the Overhead Pond
          // while Hero taps the Pond — ZERO empty aquarium wall & ZERO camera jump!
          const pondMonNowMs = performance.now();
          const dirPond = this.tableStage.getDirectorApi?.();
          if (!this.broadcastDirector.getRenderState(pondMonNowMs).dualMonitors?.active) {
            this.broadcastDirector.activateStudioMonitorsForMatch?.(
              {
                gameId: 'go_fish',
                activeSeatId: null,
                emitLowerThird: false,
              },
              pondMonNowMs,
            );
          }
          if (dirPond?.setShot && dirPond.getShotState?.().activePreset !== 'overhead_felt_action') {
            dirPond.setShot({
              preset: 'overhead_felt_action',
              steepTableOnlyOverhead: true,
              blendMs: 0,
              holdMs: 0,
            });
          }
          this.syncDirectorMultiFeeds(pondMonNowMs);
          this.syncBodyCameraPresetDataset(visual);
        }
      }
      return;
    }
    const targetRival =
      visual.rivals.find((r) => r.isSelectedTarget) ??
      visual.rivals.find((r) => r.isTargetable) ??
      null;
    const targetCompass: SeatCompass | null = targetRival
      ? (targetRival.seatCompass ?? targetRival.compass ?? null)
      : null;
    this.tableStage.setTargetLockSeat?.(targetCompass);
    if (targetRival && targetCompass) {
      // `[BUG-TESTER-27]` P0 Fix: In `[TV]` mode on 3P/4P Go Fish (`visual.rivals.length >= 2`),
      // NEVER fire `eyes_over_cards` when selecting a rival target (which tore down `2-Up` Studio Monitors
      // and aimed Portrait dead-center at empty NYC windows with an empty PiP square!).
      // Keep `overhead_felt_action` + live `2-Up`/`3-Up` `0°` Studio Monitors rock-steady!
      if (
        visual.gameId === 'go_fish' &&
        visual.rivals.length >= 2 &&
        getCameraIntensity(this.save) !== 'steady'
      ) {
        this.goFishTargetLockKey = `${targetRival.playerId}:${targetCompass}`;
        const dirGf = this.tableStage.getDirectorApi?.();
        if (dirGf?.getShotState?.().activePreset !== 'overhead_felt_action') {
          dirGf?.setShot?.({
            preset: 'overhead_felt_action',
            steepTableOnlyOverhead: true,
            shallowDofBokeh: false,
            blendMs: 0,
            holdMs: 0,
          });
        }
        this.syncDirectorMultiFeeds();
        this.syncBodyCameraPresetDataset(visual);
        return;
      }
      if (forceUserSwitch && this.tableStage.hasCustomCameraOrbit?.()) {
        this.tableStage.resetCameraOrbitAndZoom?.();
      }
      const lockKey = `${targetRival.playerId}:${targetCompass}`;
      const dir = this.tableStage.getDirectorApi?.();
      const activeLockPreset = dir?.getShotState?.().activePreset;
      const alreadyFramed =
        !forceUserSwitch &&
        this.goFishTargetLockKey === lockKey &&
        (vp.orientation === 'landscape' ||
          activeLockPreset === 'eyes_over_cards' ||
          activeLockPreset === 'iso_actor_0deg' ||
          activeLockPreset === 'overhead_felt_action');
      if (!alreadyFramed) {
        const nowMs = performance.now();
        if (forceUserSwitch) {
          this.broadcastDirector?.notifyPlayerInteraction(nowMs);
        }
        const lockDec = this.broadcastDirector?.requestTargetLockFocus?.(
          {
            focusSeatOrId: targetRival.playerId,
            seatCompass: targetCompass,
            gameId: visual.gameId,
            holdMs: 0,
          },
          nowMs,
        );
        const classic3pNoNorthPortrait =
          vp.orientation === 'portrait' &&
          visual.gameId === 'go_fish' &&
          !visual.rivals.some((r) => (r.seatCompass ?? r.compass) === 'north') &&
          !this.broadcastDirector?.getRenderState?.(nowMs)?.dualMonitors?.active;
        if (lockDec?.accepted && lockDec.shotRequest) {
          this.goFishTargetLockKey = lockKey;
          dir?.setShot?.(lockDec.shotRequest);
          this.syncBodyCameraPresetDataset(visual);
        } else if ((forceUserSwitch || classic3pNoNorthPortrait) && dir?.setShot) {
          // Explicit user target switch OR Classic 3P Portrait (zero North seat) MUST always aim seated
          // gaze cleanly onto the chosen rival instead of staring straight ahead at an empty wall!
          this.goFishTargetLockKey = lockKey;
          dir.setShot({
            preset: 'eyes_over_cards',
            focusSeatOrId: targetRival.playerId,
            blendMs: 260,
            holdMs: 0,
          });
          this.syncBodyCameraPresetDataset(visual);
        }
      }
    }
  }

  /**
   * Broadcast Wave 4 Showrunner Hook #1:
   * Requests a player-playable TV home angle (`player_ots` / `side_duel_angle` / `master_establishing`)
   * when human turns settle, respecting Table-Cam, Overhead, Steady mode, Showdown, and active target locks!
   */
  private syncDirectorMultiFeeds(nowMs = performance.now()): void {
    if (!this.broadcastDirector) return;
    const director = this.tableStage.getDirectorApi?.();
    if (!director) return;
    const liveVisNow = this.controller?.getVisualState?.() ?? null;
    const isOrbitOrSteadyMulti = Boolean(
      this.tableStage.hasCustomCameraOrbit?.() || getCameraIntensity(this.save) === 'steady',
    );
    const activePresetMulti = director.getShotState?.().activePreset ?? '';
    const isWidePresetMulti =
      !activePresetMulti ||
      activePresetMulti === 'classic_seated' ||
      activePresetMulti === 'master_establishing' ||
      activePresetMulti === 'establishing';
    const isBlockingPopoverMulti =
      this.activePopover !== null && this.activePopover !== 'hint' && this.activePopover !== 'music';
    const overlayCoversBroadcast = Boolean(
      isBlockingPopoverMulti ||
        this.isFolioOpen ||
        (typeof document !== 'undefined' &&
          ((document.body.classList.contains('has-popover-open') &&
            this.activePopover !== 'hint' &&
            this.activePopover !== 'music') ||
            document.body.classList.contains('has-modal-open'))),
    );
    if (overlayCoversBroadcast) {
      // [Stage 5 C3 Fix] CSS hides `#broadcast-root` bezels when popovers/modals open (`app.css:76-83`);
      // suspend WebGL2 scissor cutouts on the EXACT same frame so naked unframed portraits never bleed through!
      director.setPipFeed?.(null);
      director.setDualMonitorFeeds?.(null);
      return;
    }
    const visibleMainSeatsMulti = this.syncBroadcastSafeAreaAndVisibleSeats(liveVisNow);
    const bcRenderNow = this.broadcastDirector.getRenderState(nowMs);
    const isBjShowdownReactionPipNow = Boolean(
      (bcRenderNow.pipFeed as (typeof bcRenderNow.pipFeed & { showdownReaction?: boolean }) | undefined)
        ?.showdownReaction,
    );
    const suppressPip = Boolean(
      isOrbitOrSteadyMulti ||
        isWidePresetMulti ||
        (this.config.gameId === 'blackjack' &&
          (liveVisNow?.blackjackHud?.phase === 'betting' ||
            (liveVisNow?.blackjackHud?.phase === 'hand_over' && !isBjShowdownReactionPipNow))),
    );
    const isGoFishAwaitingHumanReplyMulti = Boolean(
      liveVisNow?.gameId === 'go_fish' &&
        liveVisNow.pendingGoFishReply &&
        liveVisNow.rivals.length < 2,
    );
    const isInteractiveGoFishDualMulti = Boolean(
      !isGoFishAwaitingHumanReplyMulti &&
        (bcRenderNow.dualMonitors?.mode === 'interactive_target' ||
          (bcRenderNow.dualMonitors?.gameId === 'go_fish' && !bcRenderNow.dualMonitors?.mode)),
    );
    const isAllowedMonitorPresetMulti =
      activePresetMulti === 'overhead_felt_action' ||
      activePresetMulti === 'showdown_overhead' ||
      activePresetMulti === 'table_cam' ||
      activePresetMulti === 'card_laydown_overhead' ||
      activePresetMulti === 'table_showcase_overhead' ||
      activePresetMulti === 'overhead_set_showcase';
    const isNoMonitorPresetMulti = Boolean(
      isGoFishAwaitingHumanReplyMulti ||
        (!isInteractiveGoFishDualMulti && !isAllowedMonitorPresetMulti),
    );
    const suppressDualMonitors = Boolean(isOrbitOrSteadyMulti || isNoMonitorPresetMulti);
    if (suppressPip && suppressDualMonitors) {
      const hadDualActive = Boolean(bcRenderNow.dualMonitors?.active);
      this.broadcastDirector.clearPipReactionFeed?.();
      this.broadcastDirector.clearDualMonitorFeeds?.();
      director.setPipFeed?.(null);
      director.setDualMonitorFeeds?.(null);
      if (hadDualActive && this.mode === 'table' && !this.isFolioOpen) {
        this.renderBroadcastHud();
      }
      return;
    }
    const isPortraitVpNow =
      typeof window !== 'undefined' ? window.innerWidth < window.innerHeight : true;
    const multiFeeds = buildStageMultiFeedPayloads(
      bcRenderNow,
      isPortraitVpNow,
      visibleMainSeatsMulti,
    );
    const effectivePip = suppressPip ? null : multiFeeds.pipFeed;
    const effectiveDual = suppressDualMonitors ? null : multiFeeds.dualMonitorFeeds;
    if (suppressPip || (bcRenderNow.pipFeed?.active && !multiFeeds.pipFeed)) {
      this.broadcastDirector.clearPipReactionFeed?.();
    }
    let clearedStaleDualMonitors = false;
    if (
      bcRenderNow.dualMonitors?.active &&
      (suppressDualMonitors ||
        !multiFeeds.dualMonitorFeeds ||
        multiFeeds.dualMonitorFeeds.length < 2)
    ) {
      this.broadcastDirector.clearDualMonitorFeeds?.();
      clearedStaleDualMonitors = true;
    }
    // [C2-FIX-03] Ensure HTML `.bc-pip` / Dual-Monitor brass bezels mount/unmount on the EXACT same frame
    // as WebGL2 scissor cutouts (kills unframed floating Gus PiP cutout & `c4_05b` hollow 3-Up over Gus!).
    if ((effectivePip || effectiveDual || clearedStaleDualMonitors) && this.mode === 'table' && !this.isFolioOpen) {
      this.renderBroadcastHud();
    }
    director.setPipFeed?.(effectivePip);
    director.setDualMonitorFeeds?.(effectiveDual);
  }

  private requestBroadcastPlayerTurnShot(
    visual: TableSceneVisualState | null,
    isHandOpening: boolean,
  ): ReturnType<BroadcastDirector['requestPlayerTurnShot']> | null {
    if (
      !isPlayerTurnShotEligible({
        mode: this.mode,
        hasDirector: Boolean(this.broadcastDirector),
        hasVisual: Boolean(visual),
        hasActiveShowdownSummary: Boolean(this.activeShowdownSummary),
        isFolioOpen: this.isFolioOpen,
        isThumbCamDragging: this.isThumbCamDragging,
        hasCustomCameraOrbit: Boolean(this.tableStage.hasCustomCameraOrbit?.()),
        tableCamActive: Boolean(this.broadcastDirector?.tableCam.getSnapshot().active),
        isTopdown: false,
        isHeadTurnPov: false,
        cameraIntensity: getCameraIntensity(this.save),
        oldMaidEyesOverCardsDonor: this.oldMaidEyesOverCardsDonor,
        goFishTargetLockKey: this.goFishTargetLockKey,
      }) ||
      !this.broadcastDirector ||
      !visual
    ) {
      return null;
    }
    const director = this.tableStage.getDirectorApi?.();
    if (!director?.setShot) return null;
    const normVisual = normalizeCasinoVisualState(visual);
    const survivingRivals = normVisual.rivals.filter(
      (r) =>
        !r.isEliminated &&
        !r.seatDeparted &&
        !(r as VisualRivalSeat & { isOut?: boolean }).isOut,
    );
    const activeRivals = survivingRivals.filter(
      (r) => r.handCount > 0 || Boolean(r.isDealer) || (this.config.gameId === 'poker_holdem' && !r.isFolded),
    );
    const fallbackLiveRival = activeRivals[0] ?? survivingRivals[0] ?? normVisual.rivals[0];
    const rivalCount =
      this.config.gameId === 'poker_holdem' && survivingRivals.length > 0
        ? Math.max(activeRivals.length, survivingRivals.length)
        : Math.max(activeRivals.length, normVisual.rivals.length);
    const nowMs = performance.now();
    // [BUG-P2-S21-03] Hero's playable turn MUST preempt any lingering rival tight iso/closeup (`forceRotate: true`)
    // so Broadcast routes cleanly onto Portrait `02b` (`iso_actor_0deg` w/ `preserveFeltContext: true`) or Landscape `overhead_felt_action`!
    const curShotPreset = director.getShotState?.().activePreset;
    const splitProtectedRemMs =
      isAnySplitPreset(curShotPreset)
        ? this.broadcastDirector.getRemainingProtectedShotMs(nowMs)
        : 0;
    const isBlackjackHeroDecisionNow =
      this.config.gameId === 'blackjack' &&
      visual.isHumanTurn &&
      (visual.blackjackHud?.phase === 'player_turn' || visual.blackjackHud?.phase === 'betting');
    const isBlockingSplitOnHeroTurn =
      isAnySplitPreset(curShotPreset) &&
      visual.isHumanTurn &&
      this.config.gameId !== 'old_maid' &&
      (isBlackjackHeroDecisionNow || splitProtectedRemMs <= 60);
    if (isBlackjackHeroDecisionNow && isAnySplitPreset(curShotPreset)) {
      // [BUG-S4-C5-19] Never let a stale BJ dealer_reveal / diagonal split linger across Hero's Hit/Stand decision!
      this.broadcastDirector.clearSplitScreenDuel?.(nowMs);
    }
    // Stage 9 Rock-Steady Go Fish Law: When a rival is asking YOU (`pendingGoFishReply`):
    // - 3P (`rivalCount >= 2`): Keep 2-Up Studio Monitors + Ocean Pond ROCK-STEADY with asker highlighted!
    // - 2P (`rivalCount === 1`): Keep straight-on 0° on the single rival!
    if (this.config.gameId === 'go_fish' && visual.pendingGoFishReply) {
      if (rivalCount >= 2) {
        this.broadcastDirector.clearPipReactionFeed?.();
        this.broadcastDirector.activateStudioMonitorsForMatch?.(
          {
            gameId: 'go_fish',
            activeSeatId: visual.pendingGoFishReply.askerId,
            emitLowerThird: false,
          },
          nowMs,
        );
        if (director.getShotState?.().activePreset !== 'overhead_felt_action') {
          director.setShot({
            preset: 'overhead_felt_action',
            steepTableOnlyOverhead: true,
            blendMs: 0,
            holdMs: 0,
          });
        }
        this.syncDirectorMultiFeeds(nowMs);
        this.syncBodyCameraPresetDataset(visual);
        this.renderBroadcastHud();
      }
      return null;
    }
    // [Stage 7.5 P0 Go Fish Turn 2/3/N Guarantee]: When a 3P/4P Go Fish CPU turn finishes and hands
    // control back to Hero to Ask a rival, ALWAYS exit `iso_actor_0deg` + stale PiP and restore
    // clickable `interactive_target` Dual/3-Up Monitors over `overhead_felt_action`!
    if (
      this.config.gameId === 'go_fish' &&
      rivalCount >= 2 &&
      visual.isHumanTurn &&
      !visual.pendingGoFishReply &&
      !visual.pond.isClickable
    ) {
      this.broadcastDirector.clearPipReactionFeed?.();
      this.syncBroadcastVisualTelemetry(visual);
      const gfDualNow = this.broadcastDirector.getRenderState(nowMs).dualMonitors;
      if (!gfDualNow?.active || gfDualNow.mode !== 'interactive_target') {
        this.broadcastDirector.activateStudioMonitorsForMatch?.(
          {
            gameId: 'go_fish',
            activeSeatId: null,
            emitLowerThird: false,
          },
          nowMs,
        );
      }
      const gfHeroShot = {
        preset: 'overhead_felt_action' as const,
        steepTableOnlyOverhead: true,
        blendMs: 0,
        holdMs: 0,
      };
      director.setShot(gfHeroShot);
      this.syncDirectorMultiFeeds(nowMs);
      this.syncBodyCameraPresetDataset(visual);
      this.renderBroadcastHud();
      return {
        accepted: true,
        reason: 'applied',
        tier: 1,
        cutawayKind: 'overhead_felt_action',
        directorOwned: true,
        shotRequest: gfHeroShot,
        leanDeg: 0,
        cooldownRemainingMs: 0,
      };
    }
    // Stage 10 + Stage 11 Rock-Steady Camera Law:
    // - Multi-rival tables (`blackjack`, `hearts`, `crazy_eights` w/ `rivalCount >= 2`):
    //   Keep `0°` Studio Monitors + Overhead Felt 100% locked (`0%` oblique side-views, `0` stale rival `[● LIVE]` badges!).
    //   During Hearts Pass-3, spotlight the pass-recipient monitor (`west`/`east`/`north`) so players immediately see who receives their 3 cards!
    // - Solo 1v1 tables (`gin_rummy`, `1P` Blackjack, `2P` Crazy Eights):
    //   Stay dead-steady straight-on `iso_actor_0deg` with `preserveFeltContext: true`!
    const isMultiRivalMonitorTable = rivalCount >= 2;
    if (
      (this.config.gameId === 'blackjack' ||
        this.config.gameId === 'hearts' ||
        this.config.gameId === 'crazy_eights' ||
        this.config.gameId === 'old_maid' ||
        (this.config.gameId === 'poker_holdem' && !visual.pokerHud?.isAllInRunout)) &&
      rivalCount >= 2 &&
      getCameraIntensity(this.save) !== 'steady'
    ) {
      this.broadcastDirector.clearPipReactionFeed?.();
      let turnMonitorActiveSeatId: string | null = null;
      if (this.config.gameId === 'blackjack') {
        turnMonitorActiveSeatId = visual.blackjackHud?.phase === 'dealer_peek' ? 'dealer' : null;
      } else if (this.config.gameId === 'old_maid') {
        const omDonor =
          visual.oldMaidHud?.donorSeatId ??
          normVisual.rivals.find((r) => r.allowBlindSlotPick && r.handCount > 0)?.playerId ??
          null;
        turnMonitorActiveSeatId =
          visual.holdableOldMaidPairCount && visual.holdableOldMaidPairCount > 0 ? null : omDonor;
      } else if (this.config.gameId === 'hearts' && visual.phase === 'passing_cards') {
        if (visual.heartsHud?.passRecipientSeatId) {
          turnMonitorActiveSeatId = visual.heartsHud.passRecipientSeatId;
        } else {
          const heartsPassDirRaw =
            visual.heartsHud?.passDirection ??
            ((visual.diegeticPrompt ?? '').match(/\b(left|right|across)\b/i)?.[1]?.toLowerCase() as
              | 'left'
              | 'right'
              | 'across'
              | undefined);
          const passTargetCompass =
            heartsPassDirRaw === 'left'
              ? 'west'
              : heartsPassDirRaw === 'right'
                ? 'east'
                : heartsPassDirRaw === 'across'
                  ? 'north'
                  : null;
          if (passTargetCompass) {
            turnMonitorActiveSeatId =
              normVisual.rivals.find(
                (r) => (r.seatCompass ?? r.compass) === passTargetCompass,
              )?.playerId ?? null;
          }
        }
      }
      const bjMonMounted = this.broadcastDirector.activateStudioMonitorsForMatch?.(
        {
          gameId: this.config.gameId,
          activeSeatId: turnMonitorActiveSeatId,
          emitLowerThird: false,
        },
        nowMs,
      );
      if (bjMonMounted && bjMonMounted.feeds.length >= 2) {
        if (director.getShotState?.().activePreset !== 'overhead_felt_action') {
          director.setShot({
            preset: 'overhead_felt_action',
            steepTableOnlyOverhead: true,
            shallowDofBokeh: false,
            blendMs: 0,
            holdMs: 0,
          });
        }
      } else {
        // Safety fallback (`[BUG-S10A-07]` + `[BUG-TESTER-14]`): NEVER hide 3D characters into `steepTableOnlyOverhead`
        // unless >=2 Studio Monitors mounted, and NEVER target an eliminated/departed empty chair!
        const targetRivalId = fallbackLiveRival?.playerId ?? 'dealer';
        director.setShot({
          preset: 'iso_actor_0deg',
          focusSeatOrId: targetRivalId,
          preserveFeltContext: true,
          steepTableOnlyOverhead: false,
          shallowDofBokeh: false,
          blendMs: 0,
          holdMs: 0,
        });
      }
      this.syncDirectorMultiFeeds(nowMs);
      this.syncBodyCameraPresetDataset(visual);
      this.renderBroadcastHud();
      return null;
    }
    if (
      (this.config.gameId === 'gin_rummy' ||
        this.config.gameId === 'classic_war' ||
        ((this.config.gameId === 'blackjack' ||
          this.config.gameId === 'crazy_eights' ||
          this.config.gameId === 'old_maid' ||
          (this.config.gameId === 'poker_holdem' && !visual.pokerHud?.isAllInRunout)) &&
          rivalCount <= 1)) &&
      getCameraIntensity(this.save) !== 'steady'
    ) {
      const targetRivalId = fallbackLiveRival?.playerId ?? 'dealer';
      this.broadcastDirector.clearPipReactionFeed?.();
      this.broadcastDirector.clearDualMonitorFeeds?.();
      director.setShot({
        preset: 'iso_actor_0deg',
        focusSeatOrId: targetRivalId,
        preserveFeltContext: true,
        steepTableOnlyOverhead: false,
        shallowDofBokeh: false,
        blendMs: 0,
        holdMs: 0,
      });
      this.syncDirectorMultiFeeds(nowMs);
      this.syncBodyCameraPresetDataset(visual);
      this.renderBroadcastHud();
      return null;
    }
    const stuckOnTightRivalIso =
      (curShotPreset === 'iso_actor_0deg' && (isHandOpening || isMultiRivalMonitorTable)) ||
      curShotPreset === 'calm_tell_closeup' ||
      (curShotPreset as string) === 'wsop_rail_holecam' ||
      curShotPreset === 'rival_pan_iso' ||
      curShotPreset === 'close_up_rival' ||
      curShotPreset === 'classic_seated' ||
      isBlockingSplitOnHeroTurn;
    const turnDec = this.broadcastDirector.requestPlayerTurnShot(
      {
        gameId: this.config.gameId,
        rivalCount,
        focusSeatOrId: fallbackLiveRival?.playerId,
        isHandOpening,
        ...(this.config.gameId === 'blackjack' && visual.blackjackHud?.phase
          ? { blackjackPhase: visual.blackjackHud.phase }
          : {}),
        ...(stuckOnTightRivalIso ? { forceRotate: true } : {}),
      },
      nowMs,
    );
    if (turnDec.accepted && turnDec.shotRequest) {
      director.setShot(turnDec.shotRequest);
      if (
        this.config.gameId === 'old_maid' &&
        rivalCount >= 2 &&
        !this.oldMaidEyesOverCardsDonor &&
        turnDec.shotRequest.preset === 'overhead_felt_action' &&
        !this.broadcastDirector.getRenderState(nowMs).dualMonitors?.active
      ) {
        // [live_s6_09_oldmaid_3p_p448.png Fix] Never leave 3P/4P Old Maid on an empty top wall!
        this.broadcastDirector.activateStudioMonitorsForMatch?.(
          {
            gameId: 'old_maid',
            activeSeatId: null,
            emitLowerThird: false,
          },
          nowMs,
        );
      }
      this.syncDirectorMultiFeeds(nowMs);
      this.syncBodyCameraPresetDataset(visual);
    }
    return turnDec;
  }

  private notifyPlayerCameraYield(forceReleaseForThumbDrag = false): void {
    this.clearCardLandingTimer();
    this.clearReactionCutawayTimers();
    if (!this.broadcastDirector) return;
    const dec = this.broadcastDirector.notifyPlayerInteraction(performance.now());
    if (!forceReleaseForThumbDrag && dec.reason === 'player_angle_preserved') return;
    const director = this.tableStage.getDirectorApi?.();
    const tcActive = this.broadcastDirector.tableCam.getSnapshot().active;
    const keepOldMaidFaceOff =
      !forceReleaseForThumbDrag &&
      this.oldMaidEyesOverCardsDonor !== null &&
      director?.getShotState?.().activePreset === 'eyes_over_cards';
    const curVis = this.controller?.getVisualState() ?? null;
    const keepClassicSeated =
      !forceReleaseForThumbDrag &&
      getCameraIntensity(this.save) === 'steady' &&
      director?.getShotState?.().activePreset === 'classic_seated';
    const keepGoFishTargetLock =
      !forceReleaseForThumbDrag &&
      Boolean(
        curVis &&
          this.config.gameId === 'go_fish' &&
          curVis.isHumanTurn &&
          !curVis.pond.isClickable &&
          curVis.rivals.some((r) => r.isTargetable),
      );
    if (forceReleaseForThumbDrag) {
      // [C2-FIX-04] Manual camera drag reveals rivals in main viewport — clear PiP immediately
      // so an empty black `SUNNY` PiP bezel NEVER floats over the dragged view (`rm_07`)!
      this.broadcastDirector.clearPipReactionFeed?.();
      director?.setPipFeed?.(null);
      if (this.mode === 'table' && !this.isFolioOpen) {
        this.renderBroadcastHud();
      }
    }
    const activePresetNow = director?.getShotState?.().activePreset;
    const keepPlayableBroadcastCam =
      !forceReleaseForThumbDrag &&
      getCameraIntensity(this.save) !== 'steady' &&
      (activePresetNow === 'iso_actor_0deg' || activePresetNow === 'overhead_felt_action');
    if (
      !tcActive &&
      !this.activeShowdownSummary &&
      !keepOldMaidFaceOff &&
      !keepClassicSeated &&
      !keepPlayableBroadcastCam &&
      !keepGoFishTargetLock &&
      (forceReleaseForThumbDrag || dec.accepted || director?.getShotState?.().isDirectorOwned)
    ) {
      director?.releaseCamera(180);
    }
  }

  private syncBroadcastChromeLayoutIfChanged(
    state: ReturnType<BroadcastDirector['tick']>,
  ): void {
    const bug = state.gameBug;
    const ch = state.chyron;
    const layoutKey = `${state.banter?.id ?? 0}|${bug ? `${bug.gameId}:${bug.primaryText}:${bug.secondaryText ?? ''}:${bug.hasTacticalChip ? 1 : 0}` : '0'}|${ch ? `${ch.badge}:${ch.startedAtMs}` : '0'}|${state.tableCam.active ? 1 : 0}|${state.showdown?.active ? 1 : 0}`;
    if (layoutKey !== this.lastBroadcastLayoutKey) {
      this.lastBroadcastLayoutKey = layoutKey;
      if (this.controller && !this.isFolioOpen) {
        this.syncLiveCameraChrome(this.controller.getVisualState());
      }
    }
  }

  private syncBodyCameraPresetDataset(
    visual?: TableSceneVisualState | null,
  ): void {
    if (typeof document === 'undefined' || !document.body) return;
    if (this.mode !== 'table') {
      this.macroMedallionHoldUntilMs = 0;
      if (this.macroMedallionHoldTimer !== null) {
        clearTimeout(this.macroMedallionHoldTimer);
        this.macroMedallionHoldTimer = null;
      }
      delete document.body.dataset.cameraPreset;
      delete document.body.dataset.cameraFocusSeat;
      delete document.body.dataset.macroMedallionHold;
      return;
    }
    const shotState = this.tableStage.getDirectorApi?.()?.getShotState?.();
    const bcCam = this.broadcastDirector?.getCameraState(performance.now());
    const activePreset = shotState?.isDirectorOwned
      ? shotState.activePreset
      : bcCam?.directorOwned && bcCam.shotRequest
        ? bcCam.shotRequest.preset
        : null;
    const nowMs = performance.now();
    if (
      activePreset === 'macro_felt' ||
      activePreset === 'overhead_set_showcase' ||
      isAnySplitPreset(activePreset)
    ) {
      // Keep medallions faded +190ms past showcase/split-screen release so ◆ Hank never flashes across K♣ mid-return!
      this.macroMedallionHoldUntilMs = nowMs + 190;
      document.body.dataset.macroMedallionHold = '1';
      if (this.macroMedallionHoldTimer !== null) {
        clearTimeout(this.macroMedallionHoldTimer);
        this.macroMedallionHoldTimer = null;
      }
    } else if (nowMs < this.macroMedallionHoldUntilMs) {
      document.body.dataset.macroMedallionHold = '1';
      if (this.macroMedallionHoldTimer === null) {
        const waitMs = Math.max(20, Math.ceil(this.macroMedallionHoldUntilMs - nowMs) + 12);
        this.macroMedallionHoldTimer = setTimeout(() => {
          this.macroMedallionHoldTimer = null;
          if (typeof document !== 'undefined' && performance.now() >= this.macroMedallionHoldUntilMs) {
            delete document.body.dataset.macroMedallionHold;
          }
        }, waitMs);
      }
    } else {
      delete document.body.dataset.macroMedallionHold;
    }
    if (!activePreset) {
      delete document.body.dataset.cameraPreset;
      delete document.body.dataset.cameraFocusSeat;
      return;
    }
    document.body.dataset.cameraPreset = activePreset;
    const rawFocus =
      (shotState?.isDirectorOwned ? shotState.focusSeatOrId : bcCam?.focusSeatOrId) ?? '';
    let resolvedCompass = '';
    if (rawFocus) {
      const low = rawFocus.toLowerCase();
      if (
        low === 'north' ||
        low === 'west' ||
        low === 'east' ||
        low === 'west_near' ||
        low === 'west_far' ||
        low === 'east_far' ||
        low === 'east_near'
      ) {
        resolvedCompass = low;
      } else if (visual) {
        const matched = visual.rivals.find(
          (r) =>
            (r.playerId ?? '').toLowerCase() === low ||
            (r.mascotId ?? '').toLowerCase() === low ||
            (r.seatCompass6Max ?? '').toLowerCase() === low,
        );
        // Preserve exact 6-Max seat identity (`west_near` / `west_far` / `east_far` / `east_near`) so `close_up_rival`
        // NEVER collapses Gus + Sunny onto coarse `'west'` and stacks two medallions!
        resolvedCompass =
          matched?.seatCompass6Max ?? matched?.seatCompass ?? matched?.compass ?? matched?.playerId ?? '';
      }
    }
    if (resolvedCompass) {
      document.body.dataset.cameraFocusSeat = resolvedCompass;
    } else {
      delete document.body.dataset.cameraFocusSeat;
    }
  }

  /**
   * Broadcast Wave 2 Living Lens Hook:
   * Feeds `BroadcastDirector.getDecisionBeatCameraSpec(gameId)` into `TableStage`'s Steadicam/lens API
   * (`setDecisionBeatLensOffset` when exposed, or subtle `eyes_over_cards` hover yaw steer via `director`),
   * strictly yielding on user thumb-drags, custom orbit, steady mode, top-down, Table-Cam, or Showdown!
   */
  private syncDecisionBeatLensToStage(): void {
    const stageExt = this.getTableStageExt();
    const director = this.tableStage.getDirectorApi?.();
    const directorExt = director as
      | (ReturnType<TableStage['getDirectorApi']> & {
          setDecisionBeatLensOffset?: (spec: DecisionBeatCameraSpec | null) => void;
        })
      | undefined;
    const applyLensOffset =
      typeof stageExt?.setDecisionBeatLensOffset === 'function'
        ? (s: DecisionBeatCameraSpec | null) => stageExt.setDecisionBeatLensOffset?.(s)
        : typeof directorExt?.setDecisionBeatLensOffset === 'function'
          ? (s: DecisionBeatCameraSpec | null) => directorExt.setDecisionBeatLensOffset?.(s)
          : null;

    const camFocus = this.tableStage.getCameraFocusState?.();
    const userControllingCamera = Boolean(
      this.isThumbCamDragging ||
        this.tableStage.hasCustomCameraOrbit?.() ||
        camFocus?.manualFocusSeat,
    );
    const isRoutineTripodLock = Boolean(
      this.config.gameId === 'classic_war' ||
        (this.config.gameId === 'old_maid' && !this.controller?.getVisualState?.()?.oldMaidHud?.isFinalTwo),
    );
    const blocked =
      this.mode !== 'table' ||
      this.isFolioOpen ||
      Boolean(this.activeShowdownSummary) ||
      userControllingCamera ||
      isRoutineTripodLock ||
      getCameraIntensity(this.save) === 'steady' ||
      Boolean(this.broadcastDirector?.tableCam.getSnapshot().active);

    if (blocked || !this.broadcastDirector) {
      if (this.lastDecisionLensSig !== 'off') {
        this.lastDecisionLensSig = 'off';
        if (applyLensOffset) {
          applyLensOffset(null);
        }
      }
      this.oldMaidLensYawSteerActive = false;
      this.oldMaidBaseEyesFov = null;
      return;
    }

    const spec = this.broadcastDirector.getDecisionBeatCameraSpec?.(this.config.gameId) ?? null;
    if (!spec) return;

    const sig = `${spec.escalationTier}|${spec.fovDeltaDeg.toFixed(2)}|${spec.breathingScale.toFixed(2)}|${spec.hoverYawRad.toFixed(4)}|${spec.hoverSeatOrId ?? ''}|${spec.heatIntensity01.toFixed(2)}`;
    if (sig === this.lastDecisionLensSig) return;
    this.lastDecisionLensSig = sig;

    if (applyLensOffset) {
      applyLensOffset(spec);
      return;
    }

    // Compatible fallback via `director` (zero drag-fighting, zero Portrait FOV yanks):
    // Apply smooth horizontal hover yaw steer + bounded non-accumulating FOV tighten strictly while
    // already framed in Old Maid `eyes_over_cards`!
    const stageShot = director?.getShotState?.();
    if (
      this.config.gameId === 'old_maid' &&
      director &&
      stageShot?.activePreset === 'eyes_over_cards'
    ) {
      const hasActiveHoverSteer = Boolean(
        spec.hoverSeatOrId && (Math.abs(spec.hoverYawRad) >= 0.002 || spec.fovDeltaDeg <= -0.35),
      );
      if (hasActiveHoverSteer && spec.hoverSeatOrId) {
        if (!this.oldMaidLensYawSteerActive) {
          this.oldMaidBaseEyesFov =
            typeof stageShot.fov === 'number' && Number.isFinite(stageShot.fov) && stageShot.fov >= 26
              ? stageShot.fov
              : null;
        }
        this.oldMaidLensYawSteerActive = true;
        const clampedFovDelta = Math.max(-2.6, Math.min(0, spec.fovDeltaDeg));
        const tightenedFov =
          this.oldMaidBaseEyesFov !== null && clampedFovDelta <= -0.2
            ? Math.max(32, Number((this.oldMaidBaseEyesFov + clampedFovDelta).toFixed(2)))
            : undefined;
        director.setShot({
          preset: 'eyes_over_cards',
          focusSeatOrId: spec.hoverSeatOrId,
          yawOffsetRad: spec.hoverYawRad,
          ...(tightenedFov !== undefined ? { fov: tightenedFov } : {}),
          blendMs: 140,
          holdMs: 0,
        });
      } else if (this.oldMaidLensYawSteerActive) {
        this.oldMaidLensYawSteerActive = false;
        this.oldMaidBaseEyesFov = null;
        director.setShot({
          preset: 'eyes_over_cards',
          focusSeatOrId: stageShot.focusSeatOrId ?? undefined,
          yawOffsetRad: 0,
          blendMs: 240,
          holdMs: 0,
        });
      }
    } else {
      this.oldMaidLensYawSteerActive = false;
      this.oldMaidBaseEyesFov = null;
    }
  }

  private resetOldMaidHoverTelemetry(clearDirectorTension = false): void {
    this.lastOldMaidTellChyronExpiresAtMs = 0;
    this.lastOldMaidHoverHudSig = '';
    this.omDesktopHoverDonorId = null;
    this.omDesktopHoverSlot = -1;
    if ((this.lastBroadcastChyronKey ?? '').startsWith('oldmaid-tell-')) {
      this.lastBroadcastChyronKey = '';
    }
    if (clearDirectorTension) {
      this.broadcastDirector?.setOldMaidHoverTension?.(null, 0.5, 0, performance.now());
      this.syncDecisionBeatLensToStage?.();
    }
  }

  /**
   * Stage 3 Wave 3.1 Live Safe-Area & Zero-Duplicate Main-Pass Seat Bridge:
   * Feeds real Pixel 11 Pro XL / iPhone safe-area insets + measured `.table-topbar` cornice bottom
   * AND live `TableStage.getVisibleMainPassSeatIds()` straight into `BroadcastDirector` BEFORE tick/render.
   */
  private syncBroadcastSafeAreaAndVisibleSeats(
    liveVis: TableSceneVisualState | null,
  ): string[] {
    const dir = this.tableStage.getDirectorApi?.();
    const activePreset = dir?.getShotState?.().activePreset ?? '';
    const stageSeats: string[] =
      (dir as { getVisibleMainPassSeatIds?: () => string[] } | undefined)?.getVisibleMainPassSeatIds?.() ??
      this.getTableStageExt().getVisibleMainPassSeatIds?.() ??
      (this.config.gameId === 'blackjack' &&
      activePreset !== 'table_cam' &&
      activePreset !== 'overhead_felt_action'
        ? ['dealer', 'north']
        : []);

    if (this.broadcastDirector) {
      if (typeof document !== 'undefined' && typeof window !== 'undefined') {
        const parseCssPx = (raw: string | null | undefined): number | undefined => {
          if (!raw) return undefined;
          const trimmed = raw.trim();
          if (!trimmed || trimmed.includes('env(') || trimmed.includes('calc(')) return undefined;
          const n = Number.parseFloat(trimmed);
          return Number.isFinite(n) && n >= 0 ? Math.round(n) : undefined;
        };
        const measureEnvSafeInsetPx = (edge: 'top' | 'bottom' | 'left' | 'right'): number | undefined => {
          let probe = document.getElementById('parlor-safe-area-probe') as HTMLDivElement | null;
          if (!probe && document.body) {
            probe = document.createElement('div');
            probe.id = 'parlor-safe-area-probe';
            probe.setAttribute('aria-hidden', 'true');
            probe.style.cssText =
              'position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;pointer-events:none;' +
              'padding-top:env(safe-area-inset-top, 0px);' +
              'padding-bottom:env(safe-area-inset-bottom, 0px);' +
              'padding-left:env(safe-area-inset-left, 0px);' +
              'padding-right:env(safe-area-inset-right, 0px);';
            document.body.appendChild(probe);
          }
          if (!probe) return undefined;
          const cs = window.getComputedStyle(probe);
          const prop =
            edge === 'top'
              ? cs.paddingTop
              : edge === 'bottom'
                ? cs.paddingBottom
                : edge === 'left'
                  ? cs.paddingLeft
                  : cs.paddingRight;
          const n = Number.parseFloat(prop);
          return Number.isFinite(n) && n >= 0 ? Math.round(n) : undefined;
        };
        const rootStyle = window.getComputedStyle(document.documentElement);
        const mergeInset = (edge: 'top' | 'bottom' | 'left' | 'right'): number | undefined => {
          const cssPx = parseCssPx(rootStyle.getPropertyValue(`--safe-${edge}`));
          const envPx = measureEnvSafeInsetPx(edge);
          return cssPx !== undefined && envPx !== undefined ? Math.max(cssPx, envPx) : cssPx ?? envPx;
        };
        const safeTopPx = mergeInset('top');
        const safeBottomPx = mergeInset('bottom');
        const safeLeftPx = mergeInset('left');
        const safeRightPx = mergeInset('right');
        const cssCorniceBottom = parseCssPx(rootStyle.getPropertyValue('--cornice-bottom'));
        // Measure the REAL Stage 3 top walnut cornice + top-right TV/Gear pins so PiP NEVER overlaps [TV] or Gear on real Pixel/iPhone hardware!
        const topChromeSelector =
          '.parlor-top-cornice, [data-testid="parlor-top-cornice"], .brass-pin--top-right, [data-testid="pin-folio"], .table-cam-switch, .table-topbar, .parlor-topbar, [data-testid="table-topbar"]';
        const topEls = Array.from(
          (this.uiRoot ?? document).querySelectorAll<HTMLElement>(topChromeSelector),
        );
        let domCorniceBottom: number | undefined;
        for (const el of topEls) {
          const r = el.getBoundingClientRect();
          if (r.height > 0 && r.bottom > 0 && r.top < 180) {
            const b = Math.ceil(r.bottom);
            domCorniceBottom = domCorniceBottom === undefined ? b : Math.max(domCorniceBottom, b);
          }
        }
        const corniceBottomPx =
          cssCorniceBottom !== undefined && domCorniceBottom !== undefined
            ? Math.max(cssCorniceBottom, domCorniceBottom)
            : domCorniceBottom ?? cssCorniceBottom;
        const bottomBarEl =
          this.uiRoot?.querySelector<HTMLElement>(
            '.parlor-bottom-bar, .parlor-hud-footer, .hud-bottom-bar, .table-footer-bar, .table-bottom-rail',
          ) ??
          document.querySelector<HTMLElement>(
            '.parlor-bottom-bar, .parlor-hud-footer, .hud-bottom-bar, .table-footer-bar, .table-bottom-rail',
          );
        const bottomRect = bottomBarEl?.getBoundingClientRect();
        const bottomRailHeightPx =
          bottomRect && bottomRect.height > 0 ? Math.ceil(bottomRect.height) : undefined;
        this.broadcastDirector.syncSafeAreaInsets?.({
          safeTopPx,
          corniceBottomPx,
          safeBottomPx,
          bottomRailHeightPx,
          safeLeftPx,
          safeRightPx,
        });
      }

      const enrichedSeats = stageSeats.map((seatId) => {
        const norm = seatId.trim().toLowerCase();
        const matchedRival = liveVis?.rivals?.find((r) => {
          const idNorm = (r.playerId ?? '').trim().toLowerCase();
          const compNorm = (r.seatCompass ?? r.compass ?? '').trim().toLowerCase();
          return (
            idNorm === norm ||
            compNorm === norm ||
            (norm === 'dealer' && (compNorm === 'north' || idNorm.includes('dealer')))
          );
        });
        return {
          seatId,
          mascotId: matchedRival?.mascotId ?? null,
        };
      });
      // [PRODUCER media_1 FAIL-SAFE]: In Blackjack whenever the Dealer isn't fully feathered out by steep overhead,
      // ALWAYS register Dealer's exact playerId + 'dealer' + 'north' + mascotId as visible in main pass so Duplicate Hector PiP can NEVER render!
      if (this.config.gameId === 'blackjack') {
        const dealerRival = liveVis?.rivals?.find((r) => {
          const idNorm = (r.playerId ?? '').trim().toLowerCase();
          const compNorm = (r.seatCompass ?? r.compass ?? '').trim().toLowerCase();
          return compNorm === 'north' || idNorm.includes('dealer');
        });
        const featherVal = this.getTableStageExt().getOverheadPitchFeather?.() ?? 0;
        if (dealerRival && featherVal < 0.85 && activePreset !== 'overhead_felt_action') {
          enrichedSeats.push(
            { seatId: dealerRival.playerId, mascotId: dealerRival.mascotId ?? null },
            { seatId: 'dealer', mascotId: dealerRival.mascotId ?? null },
            { seatId: 'north', mascotId: dealerRival.mascotId ?? null },
          );
        }
      }
      this.broadcastDirector.syncVisibleMainPassSeats?.(enrichedSeats);
      const isPokerShowdownActive = Boolean(
        this.config.gameId === 'poker_holdem' &&
          (this.activeShowdownSummary ||
            liveVis?.phase === 'hand_over' ||
            liveVis?.phase === 'match_over' ||
            liveVis?.pokerHud?.street === 'showdown'),
      );
      const eliminatedSeats: string[] = [];
      for (const r of liveVis?.rivals ?? []) {
        const rExt = r as VisualRivalSeat & { isDeparted?: boolean; eliminated?: boolean; chips?: number };
        // [Stage 8 `[S8-BASE-03]`]: Keep newly-busted Hold'em rivals visible through Showdown; only mark seats
        // eliminated when `isEliminated`/`seatDeparted` is set (pre-hand busted) or outside active Showdown!
        const isDeparted = Boolean(
          r.isEliminated ||
            r.seatDeparted ||
            rExt.isDeparted ||
            rExt.eliminated ||
            (!isPokerShowdownActive &&
              this.config.gameId === 'poker_holdem' &&
              typeof rExt.chips === 'number' &&
              rExt.chips <= 0 &&
              (r.handCount ?? 0) <= 0),
        );
        if (isDeparted && r.playerId) eliminatedSeats.push(r.playerId);
      }
      this.getBroadcastExt()?.syncEliminatedSeats?.(eliminatedSeats);
    }

    return stageSeats;
  }

  private renderBroadcastHud(nowMs?: number): void {
    if (!this.broadcastDirector || !this.broadcastChrome) return;
    if (
      this.mode !== 'table' ||
      this.isFolioOpen ||
      Boolean(
        this.activePopover &&
          this.activePopover !== 'hint' &&
          this.activePopover !== 'music',
      )
    ) {
      this.broadcastChrome.setVisible(false);
      if (this.mode !== 'table') {
        this.lastBroadcastLayoutKey = '';
        this.syncBodyCameraPresetDataset(null);
        this.syncDecisionBeatLensToStage();
      }
      return;
    }
    const tickNowMs = typeof nowMs === 'number' && Number.isFinite(nowMs) ? nowMs : performance.now();
    const liveVis = this.controller?.getVisualState() ?? null;
    this.syncBroadcastSafeAreaAndVisibleSeats(liveVis);
    this.broadcastChrome.setVisible(true);
    this.syncBodyCameraPresetDataset(liveVis);
    const state = this.broadcastDirector.tick(tickNowMs);
    this.broadcastChrome.render(state);
    const dirHudFeed = this.tableStage.getDirectorApi?.();
    if (dirHudFeed) {
      if (!state.pipFeed?.active) dirHudFeed.setPipFeed?.(null);
      if (!state.dualMonitors?.active) dirHudFeed.setDualMonitorFeeds?.(null);
    }
    this.syncOldMaidShowdownDangerDeltaChips();
    syncBroadcastPostRenderChrome(this.broadcastRoot);
    this.syncBroadcastChromeLayoutIfChanged(state);
    this.syncDecisionBeatLensToStage();
  }

  /**
   * Live-paints Gameplay's P0 Old Maid `TELL READ • <Name> flinched on #<slot>` chyron and
   * peripheral decision-heat aura directly into `BroadcastChrome` while hovering/scrubbing
   * a rival's blind fan — diffed by hover signature & chyron expiry so unchanged moves cause
   * zero DOM thrash!
   */
  private syncOldMaidHoverBroadcastChrome(
    hoverSpec: ReturnType<MultiGameController['setOldMaidHoverTension']>,
    nowMs: number = performance.now(),
  ): boolean {
    if (!this.broadcastDirector || !this.broadcastChrome) return false;
    const sig = hoverSpec
      ? `${hoverSpec.donorId}:${hoverSpec.slotIndex}:${hoverSpec.shouldTriggerTell ? 1 : 0}:${Math.round(hoverSpec.intensity * 10)}`
      : 'none';
    let didPushTellChyron = false;
    if (hoverSpec?.shouldTriggerTell) {
      const ch = this.controller?.getPublicBroadcastChyron?.() ?? null;
      if (ch && ch.id.startsWith('oldmaid-tell-')) {
        const chKey = `${ch.id}:${ch.badge}:${ch.detail ?? ''}`;
        const tellExpired = nowMs >= (this.lastOldMaidTellChyronExpiresAtMs ?? 0);
        if (chKey !== this.lastBroadcastChyronKey || tellExpired) {
          const shown = this.broadcastDirector.showChyron(
            {
              badge: ch.badge,
              detail: ch.detail ?? '',
              tone: ch.tone === 'slate' ? 'neutral' : ch.tone,
              priority: ch.priority,
              durationMs: ch.ttlMs,
              analystOnly: ch.analystOnly,
              isOdds: Boolean(ch.analystOnly),
              gameId: 'old_maid',
            },
            nowMs,
          );
          if (shown) {
            this.lastBroadcastChyronKey = chKey;
            this.lastOldMaidTellChyronExpiresAtMs = shown.expiresAtMs;
            didPushTellChyron = true;
          } else {
            this.lastOldMaidTellChyronExpiresAtMs = 0;
          }
        }
      }
    }
    if (!didPushTellChyron && sig === (this.lastOldMaidHoverHudSig ?? '')) {
      return false;
    }
    this.lastOldMaidHoverHudSig = sig;
    this.renderBroadcastHud(nowMs);
    return true;
  }

  /**
   * [BUG-033] Ensure Old Maid Showdown `Caught Q♠` / `Old Maid` standing pills render in unmistakable
   * danger crimson/amber (never celebratory mint-green!) without editing `src/presentation/**`.
   */
  private syncOldMaidShowdownDangerDeltaChips(): void {
    if (this.config?.gameId !== 'old_maid') return;
    if (!this.broadcastRoot) return;
    this.broadcastRoot
      .querySelectorAll<HTMLElement>('.bc-standing-chip__delta')
      .forEach((el) => {
        const txt = (el.textContent ?? '').trim();
        if (/caught|old\s*maid/i.test(txt)) {
          el.classList.add('is-penalty');
          el.classList.remove('is-clean');
          el.style.color = '#ff9c8a';
          el.style.background = 'rgba(154, 28, 34, 0.42)';
          el.style.border = '1px solid rgba(244, 114, 102, 0.72)';
          el.style.borderRadius = '999px';
          el.style.padding = '1px 7px';
        }
      });
  }

  private startBroadcastTickLoop(): void {
    this.stopBroadcastTickLoop();
    this.broadcastTickTimer = setInterval(() => {
      if (this.mode !== 'table' || !this.broadcastDirector || !this.broadcastChrome) return;
      const tickNowMs = performance.now();
      const liveVis = this.controller?.getVisualState() ?? null;
      const state = this.broadcastDirector.tick(tickNowMs);
      this.broadcastChrome.render(state);
      const dirTickFeed = this.tableStage.getDirectorApi?.();
      if (dirTickFeed) {
        if (!state.pipFeed?.active) dirTickFeed.setPipFeed?.(null);
        if (!state.dualMonitors?.active) dirTickFeed.setDualMonitorFeeds?.(null);
      }
      this.syncOldMaidShowdownDangerDeltaChips();
      syncBroadcastPostRenderChrome(this.broadcastRoot);
      // Keep body[data-camera-preset] & [data-camera-focus-seat] synced on EVERY tick so
      // `macro_felt` hides nameplates & `close_up_rival` docks lower-third with zero lag!
      const prevBodyPreset =
        typeof document !== 'undefined' ? document.body?.dataset.cameraPreset ?? '' : '';
      this.syncBodyCameraPresetDataset(liveVis);
      const nextBodyPreset =
        typeof document !== 'undefined' ? document.body?.dataset.cameraPreset ?? '' : '';
      this.syncBroadcastChromeLayoutIfChanged(state);
      this.syncDecisionBeatLensToStage();
      // Release camera cleanly back to head-safe Hero Table view whenever a timed director shot expires!
      // (Check TableStage's live `isDirectorOwned` directly instead of comparing `before.directorOwned`
      // after `getCameraState()` already expired it, preventing stuck zoomed/pitched shots on ANY game!)
      const after = this.broadcastDirector.getCameraState(performance.now());
      const stageShot = this.tableStage.getDirectorApi?.()?.getShotState?.();
      // Cam 8 Multi-Beat Championship Showdown Auto-Advance: seamlessly transition Beat 1 (`macro_card_reveal_cam`)
      // -> Beat 2 (`iso_actor_0deg` Winner 0-deg Victory Reaction) whenever BroadcastDirector advances the showdown shot!
      if (
        state.showdown?.active &&
        after.directorOwned &&
        after.shotRequest &&
        stageShot?.activePreset !== after.shotRequest.preset
      ) {
        this.tableStage.getDirectorApi?.()?.setShot?.(after.shotRequest);
      }
      const shouldReleaseExpiredStageShot =
        !after.directorOwned &&
        Boolean(stageShot?.isDirectorOwned) &&
        !state.tableCam.active &&
        !state.showdown?.active &&
        !this.oldMaidEyesOverCardsDonor &&
        stageShot?.activePreset !== 'table_cam' &&
        stageShot?.activePreset !== 'showdown_overhead' &&
        stageShot?.activePreset !== 'establishing' &&
        !(
          stageShot?.activePreset === 'classic_seated' &&
          getCameraIntensity(this.save) === 'steady'
        );
      if (shouldReleaseExpiredStageShot) {
        const isTvModeNow = getCameraIntensity(this.save) !== 'steady';
        const dirExp = this.tableStage.getDirectorApi?.();
        if (isTvModeNow && dirExp?.setShot && liveVis && !this.isFolioOpen) {
          // [REMAKE-GAP-06] NEVER drop an expiring TV showcase (`overhead_set_showcase`, `split_screen_duel`)
          // back into blank `""` wide table view — hand off cleanly into Control Room `overhead_felt_action` / player-turn shot!
          const handoffTurn = !this.controller?.isCpuTurn?.()
            ? this.requestBroadcastPlayerTurnShot(liveVis, false)
            : null;
          if (!handoffTurn?.accepted) {
            const expNowMs = performance.now();
            const feltBeat = this.broadcastDirector.requestControlRoomBeat?.(
              {
                kind: 'overhead_felt',
                gameId: this.config.gameId,
                actorSeatId: liveVis.rivals[0]?.playerId ?? null,
                postActionHoldMs: 1400,
                activeRivalCount: liveVis.rivals.length,
              },
              expNowMs,
            );
            if (feltBeat?.accepted && feltBeat.shotRequest) {
              dirExp.setShot(feltBeat.shotRequest);
              this.syncDirectorMultiFeeds(expNowMs);
            } else {
              dirExp.setShot({ preset: 'overhead_felt_action', blendMs: 0, holdMs: 0 });
            }
          }
        } else {
          dirExp?.releaseCamera(280);
        }
        this.syncBodyCameraPresetDataset(liveVis);
        if (liveVis && !this.isFolioOpen) {
          this.syncLiveCameraChrome(liveVis);
        }
      }
      if (prevBodyPreset !== nextBodyPreset && liveVis && !this.isFolioOpen) {
        this.syncLiveCameraChrome(liveVis);
      }
      // Re-sync live hand-bound clearance once a dipped 2-row hand springs back up to its resting top edge
      if (this.controller && !this.isFolioOpen) {
        const hb = this.tableStage.getHandCardScreenBounds?.() ?? [];
        const curMinHandY =
          hb.length > 0 ? Math.round(Math.min(...hb.map((b) => b.minY))) : -1;
        if (
          curMinHandY >= 0 &&
          this.lastSyncedMinHandY >= 0 &&
          Math.abs(curMinHandY - this.lastSyncedMinHandY) >= 4
        ) {
          this.lastSyncedMinHandY = curMinHandY;
          this.syncLiveCameraChrome(this.controller.getVisualState());
        }
      }
    }, 140);
  }

  private stopBroadcastTickLoop(): void {
    if (this.broadcastTickTimer !== null) {
      clearInterval(this.broadcastTickTimer);
      this.broadcastTickTimer = null;
    }
  }

  private handleBroadcastWatchdogExpired(): void {
    if (
      this.mode !== 'table' ||
      this.isFolioOpen ||
      !this.controller ||
      this.controller.isRoundOrMatchOver() ||
      !this.controller.isCpuTurn()
    ) {
      return;
    }
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      return;
    }
    if ((this.cpuLoopActive || this.isResolving) && this.activeCpuBeatWakeup) {
      const wake = this.activeCpuBeatWakeup;
      this.activeCpuBeatWakeup = null;
      this.lastCpuProgressAtMs = performance.now();
      this.broadcastDirector?.watchdog.startBeat(`cpu-wake-${this.runToken}`, 2400, performance.now());
      wake();
      return;
    }
    if (!this.cpuLoopActive && !this.isResolving) {
      void this.driveCpuTurnsIfNeeded(this.runToken);
      return;
    }
    console.warn('[ClassicsApp] BeatLeaseWatchdog expired — forcing safe CPU turn recovery.');
    this.runToken += 1;
    const recoveryToken = this.runToken;
    this.cancelActiveCpuLoopAndDeliberation();
    const cpuSpatialCompass = this.resolveActiveCpuSpatialCompass();
    const recovered = this.controller.recoverStuckCpuTurnFallback();
    if (recovered.completedTrickHold) {
      this.isResolving = true;
    }
    this.playStepAudioAndFlight(recovered, cpuSpatialCompass);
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
  }

  private clearGinShowdownTimers(): void {
    for (const t of this.ginShowdownTimers) {
      clearTimeout(t);
    }
    this.ginShowdownTimers = [];
  }

  private syncCanvasHoverToLockedSelection(): void {
    const fireLeave = () => {
      const canvas = this.stageRoot?.querySelector('canvas');
      if (!canvas || typeof PointerEvent === 'undefined') return;
      canvas.dispatchEvent(
        new PointerEvent('pointerleave', {
          bubbles: false,
          cancelable: false,
          pointerType: 'mouse',
        }),
      );
    };
    fireLeave();
    // Also re-fire after bubble-phase TableStage.onPointerUp clears `activeGesture`, so `onPointerLeave`
    // is never skipped as a no-op and stray non-selected card hover-lift is ALWAYS cleared!
    queueMicrotask(fireLeave);
  }

  private scheduleAtmosphereMoodReset(durationMs: number): void {
    if (this.atmosphereResetTimer !== null) {
      clearTimeout(this.atmosphereResetTimer);
      this.atmosphereResetTimer = null;
    }
    const clampedMs = Math.max(400, Math.min(2000, Math.round(durationMs)));
    this.atmosphereResetTimer = setTimeout(() => {
      this.atmosphereResetTimer = null;
      this.tableStage.getDirectorApi?.()?.resetAtmosphereMood?.();
    }, clampedMs + 80);
  }

  private clearActivePileSplay(): void {
    if (this.activePileSplayTimer !== null) {
      clearTimeout(this.activePileSplayTimer);
      this.activePileSplayTimer = null;
    }
    if (this.pileSplayActive) {
      this.pileSplayActive = false;
      this.tableStage.getDirectorApi?.()?.setPileSplayInspect(null);
    }
  }

  private bindBroadcastTouchGestures(): void {
    if (!this.stageRoot) return;

    let warPeelActive = false;
    let warPeelPointerId: number | null = null;
    let warPeelEngaged = false;
    let warCommitFired = false;
    let warStartX = 0;
    let warStartY = 0;
    let warMidTickFired = false;
    let warPeakTickFired = false;
    let warPeelCardId: string | null = null;

    let omScrubActive = false;
    let omScrubPointerId: number | null = null;
    let omScrubEngaged = false;
    let omDonorId: string | null = null;
    let omDonorCount = 0;
    let omFanMinX = EDGE_SWIPE_SAFE_INSET_PX;
    let omFanMaxX = 368;
    let omStartX = 0;
    let omStartY = 0;
    let omLastSlot = -1;
    let omLeanRequested = false;

    let heartsHoldPointerId: number | null = null;
    let heartsHoldStartX = 0;
    let heartsHoldStartY = 0;
    let swallowNextUpPointerId: number | null = null;
    let ignoringSyntheticCancel = false;

    // Tactile Texas Hold'em gestures (strictly non-conflicting with UI buttons & thumb camera!)
    let pokerSqueezeActive = false;
    let pokerSqueezePointerId: number | null = null;
    let pokerSqueezeEngaged = false;
    let pokerSqueezeStartX = 0;
    let pokerSqueezeStartY = 0;
    let pokerSqueezeLastY = 0;
    let pokerSqueezeLastMs = 0;
    let pokerSqueezeCardIds: string[] = [];
    let pokerSqueezeMidTickFired = false;
    let pokerSqueezePeakTickFired = false;

    let riverSweatActive = false;
    let riverSweatPointerId: number | null = null;
    let riverSweatStartY = 0;
    let riverSweatLastY = 0;
    let riverSweatLastMs = 0;
    let riverSweatEngaged = false;

    let bjDoublePeelActive = false;
    let bjDoublePeelPointerId: number | null = null;
    let bjDoublePeelStartY = 0;
    let bjDoublePeelLastY = 0;
    let bjDoublePeelLastMs = 0;
    let bjDoublePeelEngaged = false;

    let chipDragActive = false;
    let chipDragPointerId: number | null = null;
    let chipDragStartY = 0;
    let chipDragEngaged = false;
    let chipDragMinBet = 0;
    let chipDragMaxBet = 0;
    let chipDragDraft = 0;
    let chipDragLastFrac = -1;

    let bjHighRiskTapPointerId: number | null = null;
    let bjHighRiskTapStartX = 0;
    let bjHighRiskTapStartY = 0;

    let pokerFoldFlickActive = false;
    let pokerFoldFlickPointerId: number | null = null;
    let pokerFoldFlickStartX = 0;
    let pokerFoldFlickStartY = 0;
    let pokerFoldFlickEngaged = false;

    let pokerFeltTapPointerId: number | null = null;
    let pokerFeltTapStartX = 0;
    let pokerFeltTapStartY = 0;
    let lastPokerFeltTapAtMs = 0;
    let lastPokerFeltTapX = 0;
    let lastPokerFeltTapY = 0;

    const resetPokerSqueeze = (revertPeek: boolean) => {
      if (!pokerSqueezeActive) return;
      const wasEngaged = pokerSqueezeEngaged;
      pokerSqueezeActive = false;
      pokerSqueezePointerId = null;
      pokerSqueezeEngaged = false;
      pokerSqueezeCardIds = [];
      pokerSqueezeMidTickFired = false;
      pokerSqueezePeakTickFired = false;
      this.isContinuousCardSqueezeActive = false;
      this.tableStage.getDirectorApi?.()?.clearHoleCardSqueezes?.();
      this.broadcastDirector?.setCardSqueezeProgress?.(0);
      this.audioEngine?.endCardSqueeze?.();
      this.syncDecisionBeatLensToStage();
      if (revertPeek && wasEngaged && this.controller && this.config.gameId === 'poker_holdem') {
        const visBeforeRevert = this.controller.getVisualState();
        const curPkHand = visBeforeRevert.pokerBroadcastSnapshot?.handNumber ?? -1;
        const holeCardsBefore = visBeforeRevert.pokerBlackjackState?.pokerHoleCards ?? [];
        const holeBridgeFaceUp =
          holeCardsBefore.length > 0 && holeCardsBefore.every((c) => c.faceUp === true);
        const alreadyRevealedThisHand =
          (visBeforeRevert.pokerHud?.holeCardSqueeze ?? 0) >= 0.55 ||
          holeBridgeFaceUp ||
          (curPkHand > 0 && this.pokerPeekedHandNumber === curPkHand);
        if (alreadyRevealedThisHand) {
          if (curPkHand > 0) this.pokerPeekedHandNumber = curPkHand;
          if ((visBeforeRevert.pokerHud?.holeCardSqueeze ?? 0) < 1) {
            this.controller.pokerSetHolePeek(1);
            if (this.mode === 'table' && !this.isFolioOpen) {
              this.syncStageVisualState(this.controller.getVisualState());
              this.renderTableChromeOnly(this.controller.getVisualState());
            }
          }
        } else {
          this.controller.pokerSetHolePeek(0);
          if (this.mode === 'table' && !this.isFolioOpen) {
            this.syncStageVisualState(this.controller.getVisualState());
            this.renderTableChromeOnly(this.controller.getVisualState());
          }
        }
      }
    };

    const resetRiverSweatPeel = (revert: boolean) => {
      if (!riverSweatActive) return;
      const wasEngaged = riverSweatEngaged;
      riverSweatActive = false;
      riverSweatPointerId = null;
      riverSweatEngaged = false;
      this.broadcastDirector?.setCardSqueezeProgress?.(0);
      this.audioEngine?.endCardSqueeze?.();
      this.syncDecisionBeatLensToStage();
      if (revert && wasEngaged && this.controller && this.config.gameId === 'poker_holdem') {
        this.controller.pokerSetRiverSweat?.(0);
        if (this.mode === 'table' && !this.isFolioOpen) {
          this.syncStageVisualState(this.controller.getVisualState());
        }
      }
    };

    const resetBjDoublePeel = (revert: boolean) => {
      if (!bjDoublePeelActive) return;
      const wasEngaged = bjDoublePeelEngaged;
      bjDoublePeelActive = false;
      bjDoublePeelPointerId = null;
      bjDoublePeelEngaged = false;
      this.broadcastDirector?.setCardSqueezeProgress?.(0);
      this.audioEngine?.endCardSqueeze?.();
      this.syncDecisionBeatLensToStage();
      if (revert && wasEngaged && this.controller && this.config.gameId === 'blackjack') {
        this.controller.blackjackSetDoubleSqueeze?.(0);
        if (this.mode === 'table' && !this.isFolioOpen) {
          this.syncStageVisualState(this.controller.getVisualState());
        }
      }
    };

    const resetChipStackDrag = () => {
      if (!chipDragActive) return;
      chipDragActive = false;
      chipDragPointerId = null;
      chipDragEngaged = false;
      chipDragDraft = 0;
      chipDragLastFrac = -1;
      this.tableStage.getDirectorApi?.()?.setChipDragPreview?.(null);
      this.broadcastDirector?.setPokerSizingHeat?.(0);
      this.syncDecisionBeatLensToStage();
    };

    const resetPokerFoldFlick = () => {
      pokerFoldFlickActive = false;
      pokerFoldFlickPointerId = null;
      pokerFoldFlickEngaged = false;
    };

    const cancelCanvasGesture = (pointerId: number) => {
      const canvas = this.stageRoot.querySelector('canvas');
      if (!canvas) return;
      ignoringSyntheticCancel = true;
      try {
        const EvCtor = typeof PointerEvent !== 'undefined' ? PointerEvent : Event;
        const cancelEv =
          EvCtor === PointerEvent
            ? new PointerEvent('pointercancel', { pointerId, bubbles: false })
            : new Event('pointercancel', { bubbles: false });
        canvas.dispatchEvent(cancelEv);
      } catch {
        // Ignore synthetic event fallback errors
      } finally {
        ignoringSyntheticCancel = false;
      }
    };

    const resetWarPeel = () => {
      if (!warPeelActive) return;
      warPeelActive = false;
      warPeelPointerId = null;
      warPeelEngaged = false;
      warCommitFired = false;
      warMidTickFired = false;
      warPeakTickFired = false;
      warPeelCardId = null;
      this.tableStage.getDirectorApi?.()?.clearHoleCardSqueezes();
      if (this.controller && this.config.gameId === 'classic_war') {
        this.controller.setWarPeelSqueezeProgress(0);
      }
    };

    const resetOmScrub = () => {
      if (!omScrubActive) return;
      omScrubActive = false;
      omScrubPointerId = null;
      omScrubEngaged = false;
      omDonorId = null;
      omDonorCount = 0;
      omLastSlot = -1;
      omLeanRequested = false;
      this.omDesktopHoverDonorId = null;
      this.omDesktopHoverSlot = -1;
      this.controller?.setOldMaidHoverTension(null, null);
      this.broadcastDirector?.setOldMaidHoverTension?.(null, 0.5, 0, performance.now());
      this.syncDecisionBeatLensToStage();
      this.syncOldMaidHoverBroadcastChrome(null);
    };

    // 4. Direct Thumb-Drag Camera Look & Lean-Over Overhead Tilt (open felt/backdrop only!)
    let thumbCamPointerId: number | null = null;
    let thumbCamStartX = 0;
    let thumbCamStartY = 0;
    let thumbCamLastX = 0;
    let thumbCamLastY = 0;
    let thumbCamLastMs = 0;
    let thumbCamVx = 0;
    let thumbCamVy = 0;
    let thumbCamEngaged = false;

    const resetThumbCamDrag = (releaseMomentum = false) => {
      if (thumbCamPointerId === null) return;
      const wasEngaged = thumbCamEngaged;
      const vx = thumbCamVx;
      const vy = thumbCamVy;
      thumbCamPointerId = null;
      thumbCamEngaged = false;
      this.isThumbCamDragging = false;
      thumbCamVx = 0;
      thumbCamVy = 0;
      if (releaseMomentum && wasEngaged) {
        this.getTableStageExt().releaseThumbCameraDrag?.(vx, vy);
        // Reconcile BroadcastDirector.tableCam + HUD body classes if vertical thumb-drag latched/unlatched Overhead Table-Cam!
        const stageTcActive = Boolean(this.tableStage.getDirectorApi?.()?.isTableCamActive?.());
        const dirTcActive = Boolean(this.broadcastDirector?.tableCam.getSnapshot().active);
        if (this.broadcastDirector && stageTcActive !== dirTcActive) {
          const syncedSnap = stageTcActive
            ? this.broadcastDirector.tableCam.toggleLock()
            : this.broadcastDirector.tableCam.release();
          this.applyTableCamSnapshotToStage(syncedSnap);
          this.renderBroadcastHud();
          if (this.mode === 'table' && this.controller) {
            this.renderTableChromeOnly(this.controller.getVisualState());
          }
        }
      }
    };

    const resolveOldMaidDonorFanBounds = (
      donorId: string,
      vw: number,
    ): { minX: number; maxX: number; minY?: number; maxY?: number; hasProjectedSlots: boolean } => {
      const targets = this.tableStage.getProjectedTargets?.() ?? [];
      const slotTargets = targets.filter(
        (t) =>
          t.kind === 'rival_blind_slot' &&
          t.id.startsWith(`${donorId}:`) &&
          Number.isFinite(t.x) &&
          Number.isFinite(t.y),
      );
      if (slotTargets.length >= 1) {
        const slotXs = slotTargets.map((t) => t.x);
        const slotYs = slotTargets.map((t) => t.y);
        const minX = Math.max(EDGE_SWIPE_SAFE_INSET_PX, Math.min(...slotXs) - 24);
        const maxX = Math.min(vw - EDGE_SWIPE_SAFE_INSET_PX, Math.max(...slotXs) + 24);
        const minY = Math.min(...slotYs) - 56;
        const maxY = Math.max(...slotYs) + 56;
        if (maxX - minX >= 36) {
          return { minX, maxX, minY, maxY, hasProjectedSlots: true };
        }
      }
      const seatProj = this.tableStage
        .getSeatScreenProjections?.()
        .find((p) => p.playerId === donorId);
      if (seatProj) {
        const span = Math.max(120, seatProj.headBounds.maxX - seatProj.headBounds.minX + 48);
        const minX = Math.max(EDGE_SWIPE_SAFE_INSET_PX, seatProj.anchorX - span * 0.5);
        const maxX = Math.min(vw - EDGE_SWIPE_SAFE_INSET_PX, seatProj.anchorX + span * 0.5);
        if (maxX - minX >= 60) {
          return { minX, maxX, hasProjectedSlots: false };
        }
      }
      return {
        minX: EDGE_SWIPE_SAFE_INSET_PX,
        maxX: Math.max(EDGE_SWIPE_SAFE_INSET_PX + 80, vw - EDGE_SWIPE_SAFE_INSET_PX),
        hasProjectedSlots: false,
      };
    };

    // Capture-phase arbitration on #stage-root prevents TableStage's camera orbit / blind-pull
    // from fighting War touch-peel, Old Maid tell-scrubbing, or Hearts elbow splay hold!
    this.stageRoot.addEventListener(
      'pointerdown',
      (e) => {
        if (this.mode !== 'table' || !this.controller || this.isFolioOpen) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        // During Classic War's 2.4s face-up spoils reveal, tapping ANYWHERE on the felt/cards
        // protects the first 650ms against accidental taps and collects immediately after 650ms!
        if (this.warSpoilsHoldActive) {
          this.tryConsumeWarSpoilsTap();
          e.stopPropagation();
          return;
        }
        const vw = window.innerWidth || 390;
        const vh = window.innerHeight || 844;

        // Ignore OS edge-swipe back zone (< 22px from left/right screen edge)
        if (e.clientX < EDGE_SWIPE_SAFE_INSET_PX || e.clientX > vw - EDGE_SWIPE_SAFE_INSET_PX) {
          return;
        }

        const vis = this.controller.getVisualState();

        // Instant 1-frame player yield the millisecond the player touches ANY card, deck, or opponent
        // (preserving active Go Fish Ask-Cam target lock when tapping hand cards to stage an Ask rank!).
        const isGoFishAskTargetLocked =
          this.config.gameId === 'go_fish' &&
          vis.isHumanTurn &&
          !vis.pond.isClickable &&
          vis.rivals.some((r) => r.isTargetable);
        const handBoundsNow = this.tableStage.getHandCardScreenBounds?.() ?? [];
        if (handBoundsNow.length > 0) {
          const minHandYNow = Math.min(...handBoundsNow.map((b) => b.minY));
          if (!isGoFishAskTargetLocked && (e.clientY >= minHandYNow - 12 || !this.isResolving)) {
            this.notifyPlayerCameraYield();
          }
        } else if (!this.isResolving && !isGoFishAskTargetLocked) {
          this.notifyPlayerCameraYield();
        }

        // 1. Hearts Tap-and-Hold Elbow Stack -> Pile Splay Inspect (>= 180ms)
        if (this.config.gameId === 'hearts' && vis.lastCompletedTrick) {
          const stackBounds = this.tableStage.getTableStackScreenBounds?.() ?? [];
          const hitTrickStack = stackBounds.some(
            (b) =>
              /trick/i.test(b.stackId) &&
              e.clientX >= b.minX - 18 &&
              e.clientX <= b.maxX + 18 &&
              e.clientY >= b.minY - 18 &&
              e.clientY <= b.maxY + 18,
          );
          const inElbowBand =
            hitTrickStack ||
            (e.clientY >= vh * 0.42 &&
              e.clientY <= vh * 0.78 &&
              (e.clientX <= vw * 0.28 || e.clientX >= vw * 0.72));
          if (inElbowBand) {
            this.clearActivePileSplay();
            heartsHoldPointerId = e.pointerId;
            heartsHoldStartX = e.clientX;
            heartsHoldStartY = e.clientY;
            const heldPid = e.pointerId;
            this.activePileSplayTimer = setTimeout(() => {
              this.activePileSplayTimer = null;
              if (this.mode === 'table' && this.config.gameId === 'hearts' && heartsHoldPointerId === heldPid) {
                this.pileSplayActive = true;
                swallowNextUpPointerId = heldPid;
                cancelCanvasGesture(heldPid);
                this.tableStage.getDirectorApi?.()?.setPileSplayInspect('last_trick');
                void this.audioEngine.playMicroTactileTick('scrub_detent');
              }
            }, PILE_SPLAY_HOLD_MS);
          }
        }

        // 2. Classic War Corner-Peel Gesture (scoped strictly to corner peel zone / War champion card
        //    and >= 24px upward drag so normal deck taps NEVER get swallowed!)
        const isFaceDownClassicWar =
          this.config.gameId === 'classic_war' &&
          (vis.warTieStage?.stage === 'awaiting_champion' ||
            (vis.humanHand.length <= 1 && vis.humanHand.every((h) => h.faceDown)));
        if (
          isFaceDownClassicWar &&
          !this.isResolving &&
          vis.isHumanTurn &&
          (vis.warTieStage?.stage === 'awaiting_champion' || vis.coin.enabled)
        ) {
          const stackBounds = this.tableStage.getTableStackScreenBounds?.() ?? [];
          const playerWarStack =
            stackBounds.find((b) => /human|south|player|draw/i.test(b.stackId)) ??
            handBoundsNow[0];
          const inCornerPeelZone =
            vis.warTieStage?.stage === 'awaiting_champion'
              ? e.clientY >= vh * 0.42
              : playerWarStack
                ? e.clientX >= playerWarStack.minX - 10 &&
                  e.clientX <= playerWarStack.maxX + 10 &&
                  e.clientY >= playerWarStack.minY - 10 &&
                  e.clientY <= playerWarStack.maxY + 10 &&
                  (e.clientY <=
                    playerWarStack.minY + (playerWarStack.maxY - playerWarStack.minY) * 0.42 ||
                    e.clientX >=
                      playerWarStack.minX + (playerWarStack.maxX - playerWarStack.minX) * 0.58)
                : e.clientY >= vh * 0.52;
          if (inCornerPeelZone) {
            warPeelActive = true;
            warPeelPointerId = e.pointerId;
            warPeelEngaged = false;
            warCommitFired = false;
            warStartX = e.clientX;
            warStartY = e.clientY;
            warMidTickFired = false;
            warPeakTickFired = false;
            // Match exact CardInstancedPool `holeCardSqueezes.get(cc.card.id)` lookup key!
            const decidingCenterCard = [...vis.centerCards]
              .reverse()
              .find((cc) => !cc.faceUp && cc.compass !== 'north');
            warPeelCardId =
              decidingCenterCard?.card.id ??
              vis.humanHand[0]?.card.id ??
              vis.centerCards[vis.centerCards.length - 1]?.card.id ??
              null;
          }
        }

        // 3. Old Maid Rival Blind-Fan Direct 1-Tap Pluck + Touch Scrub + Pull-to-Pluck (>= 36px)
        //    Intercepts taps over donor's fan BEFORE TableStage so tapping donor fan NEVER triggers player's `Tuck 4♥`!
        if (
          this.config.gameId === 'old_maid' &&
          !this.isResolving &&
          vis.isHumanTurn &&
          !(vis.holdableOldMaidPairCount && vis.holdableOldMaidPairCount > 0)
        ) {
          const donor = vis.rivals.find((r) => r.allowBlindSlotPick && r.handCount > 0);
          if (donor) {
            const seatProjsForOm = this.tableStage.getSeatScreenProjections?.() ?? [];
            const donorProj = seatProjsForOm.find((sp) => sp.playerId === donor.playerId);
            const donorIsOffscreen = Boolean(
              donorProj && (donorProj.isOffscreenLeft || donorProj.isOffscreenRight),
            );
            const fanRect = (donorProj as (typeof donorProj & { heldFanRect?: { minX: number; maxX: number; minY: number; maxY: number } }) | undefined)?.heldFanRect;
            const bounds = resolveOldMaidDonorFanBounds(donor.playerId, vw);
            const fanMinX = bounds.hasProjectedSlots
              ? bounds.minX
              : fanRect
                ? Math.min(bounds.minX, fanRect.minX)
                : bounds.minX;
            const fanMaxX = bounds.hasProjectedSlots
              ? bounds.maxX
              : fanRect
                ? Math.max(bounds.maxX, fanRect.maxX)
                : bounds.maxX;
            const fanMinY =
              bounds.hasProjectedSlots && typeof bounds.minY === 'number'
                ? Math.max(vh * 0.08, bounds.minY)
                : fanRect
                  ? Math.max(vh * 0.10, fanRect.minY - 18)
                  : vh * 0.12;
            const safeFanMaxCap =
              handBoundsNow.length > 0
                ? Math.min(vh * 0.78, Math.min(...handBoundsNow.map((b) => b.minY)) - 10)
                : vh * 0.74;
            const fanMaxY =
              bounds.hasProjectedSlots && typeof bounds.maxY === 'number'
                ? Math.min(safeFanMaxCap, bounds.maxY)
                : fanRect
                  ? Math.min(safeFanMaxCap, fanRect.maxY + 22)
                  : safeFanMaxCap;
            if (
              (bounds.hasProjectedSlots || !donorIsOffscreen) &&
              e.clientY >= fanMinY &&
              e.clientY <= fanMaxY &&
              e.clientX >= fanMinX - 28 &&
              e.clientX <= fanMaxX + 28
            ) {
              omScrubActive = true;
              omScrubPointerId = e.pointerId;
              omScrubEngaged = false;
              omDonorId = donor.playerId;
              omDonorCount = donor.handCount;
              omFanMinX = fanMinX;
              omFanMaxX = fanMaxX;
              omStartX = e.clientX;
              omStartY = e.clientY;
              omLastSlot = -1;
              omLeanRequested = false;
              e.stopPropagation();
            }
          }
        }

        // 3.5. Texas Hold'em Physical Gestures:
        //      (a) 3D Hole-Card Corner Squeeze (face-down South hole cards: drag upward -> peek, >= 0.70 reveals)
        //      (b) Deliberate Upward Flick on Revealed South Hole Cards -> Fold (dy < -75px)
        //      (c) Quick Double-Tap on Open Felt (< 320ms) -> Check
        const pointerTargetEl = e.target as HTMLElement | null;
        const hitDomControl = Boolean(
          pointerTargetEl?.closest(
            'button, [role="slider"], .casino-dock-anchor, .poker-action-dock, .poker-bet-drawer, .bj-wager-dock, .bj-action-dock, .parlor-thumb-console, .bc-layer, .seat-medallion-anchor, .popover-sheet',
          ),
        );
        if (
          this.config.gameId === 'poker_holdem' &&
          !hitDomControl &&
          !this.activeShowdownSummary &&
          this.activePopover === null &&
          !isPokerBetDrawerOpen() &&
          vis.phase === 'playing' &&
          vis.pokerHud
        ) {
          const inHoleZone = isPointInPokerHoleCardZone(e.clientX, e.clientY, vw, vh, handBoundsNow);
          const holeCards = vis.pokerBlackjackState?.pokerHoleCards ?? [];
          const hasFaceDownHole =
            vis.pokerHud.holeCardSqueeze < POKER_HOLE_SQUEEZE_REVEAL_THRESHOLD &&
            ((holeCards.length > 0 && holeCards.some((c) => c.faceUp !== true)) ||
              (vis.humanHand.length > 0 && vis.humanHand.some((c) => Boolean(c.faceDown))));

          const chipAnchor = this.tableStage.getDirectorApi?.()?.getSouthChipStackScreenAnchor?.() ?? null;
          const hitSouthChips = Boolean(
            chipAnchor &&
              chipAnchor.visible &&
              vis.pokerHud.canBetOrRaise &&
              !this.isResolving &&
              Math.hypot(e.clientX - chipAnchor.screenX, e.clientY - chipAnchor.screenY) <=
                Math.max(38, chipAnchor.radiusPx + 14),
          );

          if (vis.pokerHud.riverSweatPending && !this.isResolving) {
            riverSweatActive = true;
            riverSweatPointerId = e.pointerId;
            riverSweatStartY = e.clientY;
            riverSweatLastY = e.clientY;
            riverSweatLastMs = performance.now();
            riverSweatEngaged = false;
          } else if (hitSouthChips) {
            chipDragActive = true;
            chipDragPointerId = e.pointerId;
            chipDragStartY = e.clientY;
            chipDragEngaged = false;
            chipDragMinBet = Math.max(1, Math.floor(vis.pokerHud.minRaise));
            chipDragMaxBet = Math.max(chipDragMinBet, Math.floor(vis.pokerHud.maxRaise));
            chipDragDraft = chipDragMinBet;
            chipDragLastFrac = -1;
          } else if (inHoleZone && hasFaceDownHole) {
            pokerSqueezeActive = true;
            pokerSqueezePointerId = e.pointerId;
            pokerSqueezeEngaged = false;
            pokerSqueezeStartX = e.clientX;
            pokerSqueezeStartY = e.clientY;
            pokerSqueezeLastY = e.clientY;
            pokerSqueezeLastMs = performance.now();
            pokerSqueezeMidTickFired = false;
            pokerSqueezePeakTickFired = false;
            pokerSqueezeCardIds =
              holeCards.length > 0
                ? holeCards.map((c) => c.id)
                : vis.humanHand.map((h) => h.card.id);
          } else if (inHoleZone && !hasFaceDownHole && !this.isResolving && vis.pokerHud.canFold) {
            pokerFoldFlickActive = true;
            pokerFoldFlickPointerId = e.pointerId;
            pokerFoldFlickStartX = e.clientX;
            pokerFoldFlickStartY = e.clientY;
            pokerFoldFlickEngaged = false;
          } else if (!inHoleZone && !this.isResolving && vis.pokerHud.canCheck) {
            const seatProjsForTap = this.tableStage.getSeatScreenProjections?.() ?? [];
            const hitRivalHead = seatProjsForTap.some((sp) => {
              if (sp.isOffscreenLeft || sp.isOffscreenRight) return false;
              const hd = sp.safeHeadRect ?? sp.headBounds;
              return (
                e.clientX >= hd.minX - 16 &&
                e.clientX <= hd.maxX + 16 &&
                e.clientY >= hd.minY - 12 &&
                e.clientY <= hd.maxY + 48
              );
            });
            if (!hitRivalHead) {
              pokerFeltTapPointerId = e.pointerId;
              pokerFeltTapStartX = e.clientX;
              pokerFeltTapStartY = e.clientY;
            }
          }
        } else if (
          this.config.gameId === 'blackjack' &&
          !hitDomControl &&
          !this.activeShowdownSummary &&
          this.activePopover === null &&
          vis.blackjackHud
        ) {
          if (vis.blackjackHud.doubleDownSqueezePending || vis.blackjackHud.canPeelDoubleDown) {
            bjDoublePeelActive = true;
            bjDoublePeelPointerId = e.pointerId;
            bjDoublePeelStartY = e.clientY;
            bjDoublePeelLastY = e.clientY;
            bjDoublePeelLastMs = performance.now();
            bjDoublePeelEngaged = false;
          } else if (
            vis.blackjackHud.phase === 'player_turn' &&
            vis.blackjackHud.isHighRiskHit &&
            !this.isResolving
          ) {
            bjHighRiskTapPointerId = e.pointerId;
            bjHighRiskTapStartX = e.clientX;
            bjHighRiskTapStartY = e.clientY;
          }
        }

        // 4. Direct Thumb-Drag Camera Look & Lean-Over Overhead Tilt on open canvas/felt/backdrop
        //    (strictly ignores hand cards, draw decks, War peel, Old Maid blind fan, Poker hole cards, overlays, and Hearts elbow hold!)
        const stageExt = this.getTableStageExt();
        const isCompactLandscapeDrag = vh < 540 && vw > vh;
        const minHandTopForDeadzone =
          handBoundsNow.length > 0
            ? Math.min(...handBoundsNow.map((b) => b.minY))
            : vh;
        const hitPokerHoleZoneForThumb =
          this.config.gameId === 'poker_holdem' &&
          isPointInPokerHoleCardZone(e.clientX, e.clientY, vw, vh, handBoundsNow);
        if (
          typeof stageExt.applyThumbCameraDrag === 'function' &&
          !hitDomControl &&
          this.activePopover === null &&
          !isPokerBetDrawerOpen() &&
          !this.activeShowdownSummary &&
          !warPeelActive &&
          !omScrubActive &&
          !pokerSqueezeActive &&
          !riverSweatActive &&
          !bjDoublePeelActive &&
          !chipDragActive &&
          !pokerFoldFlickActive &&
          !hitPokerHoleZoneForThumb &&
          heartsHoldPointerId !== e.pointerId &&
          thumbCamPointerId === null
        ) {
          const handPadY = isCompactLandscapeDrag ? 2 : 6;
          const hitHandCard = handBoundsNow.some(
            (b) =>
              e.clientX >= b.minX - 6 &&
              e.clientX <= b.maxX + 6 &&
              e.clientY >= b.minY - handPadY &&
              e.clientY <= b.maxY + 6,
          );
          const stackBoundsNow = this.tableStage.getTableStackScreenBounds?.() ?? [];
          const hitTableStack = stackBoundsNow.some(
            (b) =>
              e.clientX >= b.minX - 8 &&
              e.clientX <= b.maxX + 8 &&
              e.clientY >= b.minY - 8 &&
              e.clientY <= b.maxY + 8,
          );
          const projectedTargetsNow = this.tableStage.getProjectedTargets?.() ?? [];
          const hitInteractiveTarget = projectedTargetsNow.some(
            (t) =>
              t.kind !== 'hand_card' &&
              Math.hypot(e.clientX - t.x, e.clientY - t.y) <= (isCompactLandscapeDrag ? 44 : 62),
          );
          const seatProjsNow = this.tableStage.getSeatScreenProjections?.() ?? [];
          const hitRivalBodyOrFan = seatProjsNow.some((sp) => {
            if (sp.isOffscreenLeft || sp.isOffscreenRight) return false;
            const head = sp.safeHeadRect ?? sp.headBounds;
            return (
              e.clientX >= head.minX - 18 &&
              e.clientX <= head.maxX + 18 &&
              e.clientY >= head.minY - 12 &&
              e.clientY <= head.maxY + (isCompactLandscapeDrag ? 68 : 120)
            );
          });
          if (!hitHandCard && !hitTableStack && !hitInteractiveTarget && !hitRivalBodyOrFan) {
            thumbCamPointerId = e.pointerId;
            thumbCamStartX = e.clientX;
            thumbCamStartY = e.clientY;
            thumbCamLastX = e.clientX;
            thumbCamLastY = e.clientY;
            thumbCamLastMs = performance.now();
            thumbCamVx = 0;
            thumbCamVy = 0;
            thumbCamEngaged = false;
            // On 844x390 Landscape, stop upper-felt deadzone presses (`[minHandY - 28 .. minHandY - 2]`)
            // from reaching TableStage's `-22px` hand-card hit pad so orbiting NEVER lifts hand cards!
            if (
              isCompactLandscapeDrag &&
              e.clientY < minHandTopForDeadzone - 2 &&
              e.clientY >= minHandTopForDeadzone - 28
            ) {
              e.stopPropagation();
            }
          }
        }
      },
      { capture: true },
    );

    const advanceThumbCamMove = (e: PointerEvent, stopOnHandle: boolean): boolean => {
      if (thumbCamPointerId === null || thumbCamPointerId !== e.pointerId || this.mode !== 'table') {
        return false;
      }
      const stageExt = this.getTableStageExt();
      if (typeof stageExt.applyThumbCameraDrag !== 'function') return false;
      const totalDist = Math.hypot(e.clientX - thumbCamStartX, e.clientY - thumbCamStartY);
      const engagePx = window.innerHeight < 540 && window.innerWidth > window.innerHeight ? 6 : 10;
      if (!thumbCamEngaged && totalDist >= engagePx) {
        thumbCamEngaged = true;
        this.isThumbCamDragging = true;
        swallowNextUpPointerId = e.pointerId;
        // Clear pending felt-tap / high-risk tap timers so camera look NEVER triggers Check or Hit!
        pokerFeltTapPointerId = null;
        lastPokerFeltTapAtMs = 0;
        bjHighRiskTapPointerId = null;
        // Re-seed last coordinates on engagement so the first frame NEVER snaps across the deadzone!
        thumbCamLastX = e.clientX;
        thumbCamLastY = e.clientY;
        thumbCamLastMs = performance.now();
        thumbCamVx = 0;
        thumbCamVy = 0;
        cancelCanvasGesture(e.pointerId);
        this.notifyPlayerCameraYield(true);
        this.syncDecisionBeatLensToStage();
        if (stopOnHandle) e.stopPropagation();
        return true;
      }
      if (thumbCamEngaged) {
        if (stopOnHandle) e.stopPropagation();
        const nowMove = performance.now();
        const dtSec = Math.max(0.008, (nowMove - thumbCamLastMs) / 1000);
        const stepDx = e.clientX - thumbCamLastX;
        const stepDy = e.clientY - thumbCamLastY;
        thumbCamVx = thumbCamVx * 0.45 + (stepDx / dtSec) * 0.55;
        thumbCamVy = thumbCamVy * 0.45 + (stepDy / dtSec) * 0.55;
        thumbCamLastX = e.clientX;
        thumbCamLastY = e.clientY;
        thumbCamLastMs = nowMove;
        stageExt.applyThumbCameraDrag(stepDx, stepDy);
        return true;
      }
      return false;
    };

    this.stageRoot.addEventListener(
      'pointermove',
      (e) => {
        if (this.mode !== 'table' || !this.controller || this.isFolioOpen) return;

        // Cancel pending Hearts elbow hold if user starts dragging (> 10px)
        if (
          heartsHoldPointerId === e.pointerId &&
          this.activePileSplayTimer !== null &&
          Math.hypot(e.clientX - heartsHoldStartX, e.clientY - heartsHoldStartY) > 10
        ) {
          clearTimeout(this.activePileSplayTimer);
          this.activePileSplayTimer = null;
          heartsHoldPointerId = null;
        }

        if (warPeelActive && warPeelPointerId === e.pointerId) {
          const dragUpPx = Math.max(0, warStartY - e.clientY);
          const progress = Math.max(0, Math.min(1, dragUpPx / 120));
          if (warPeelEngaged || shouldEngageWarCornerPeel(warStartX, warStartY, e.clientX, e.clientY)) {
            if (!warPeelEngaged) {
              warPeelEngaged = true;
              swallowNextUpPointerId = e.pointerId;
              cancelCanvasGesture(e.pointerId);
            }
            e.stopPropagation();
            if (warPeelCardId) {
              this.tableStage.getDirectorApi?.()?.setHoleCardSqueeze(warPeelCardId, progress);
            }
            if (progress >= 0.35 && !warMidTickFired) {
              warMidTickFired = true;
              void this.audioEngine.playMicroTactileTick('peel_mid');
            }
            if (progress >= 0.62 && !warPeakTickFired) {
              warPeakTickFired = true;
              void this.audioEngine.playMicroTactileTick('peel_peak');
            }
            if (progress >= WAR_PEEL_COMMIT_THRESHOLD && !warCommitFired) {
              warCommitFired = true;
              this.broadcastDirector?.triggerClimaxSilenceDrop(260);
              void this.audioEngine.playMicroTactileTick('snap_commit');
            }
            const peelRes = this.controller.setWarPeelSqueezeProgress(progress);
            if (peelRes.committed && peelRes.result) {
              warPeelActive = false;
              warPeelPointerId = null;
              warPeelEngaged = false;
              warPeelCardId = null;
              this.tableStage.getDirectorApi?.()?.clearHoleCardSqueezes();
              void this.handleUserResult(peelRes.result);
            }
          }
          return;
        }

        if (omScrubActive && omScrubPointerId === e.pointerId && omDonorId && omDonorCount > 0) {
          const dx = e.clientX - omStartX;
          const dy = e.clientY - omStartY;
          // [BUG-032] Require deliberate scrub (>= 14px X or >= 16px Y) so natural mobile thumb jitter
          // on a single-tap NEVER silently swallows a clean Old Maid card pluck!
          if (!omScrubEngaged && (Math.abs(dx) >= 14 || dy >= 16)) {
            omScrubEngaged = true;
            swallowNextUpPointerId = e.pointerId;
            cancelCanvasGesture(e.pointerId);
          }
          if (!omScrubEngaged) return;
          e.stopPropagation();

          const usableW = Math.max(48, omFanMaxX - omFanMinX);
          const normX = Math.max(0, Math.min(1, (e.clientX - omFanMinX) / usableW));
          const slotIndex = Math.min(omDonorCount - 1, Math.floor(normX * omDonorCount));
          if (slotIndex !== omLastSlot) {
            omLastSlot = slotIndex;
            const hoverSpec = this.controller.setOldMaidHoverTension(omDonorId, slotIndex, normX, true);
            const nowScrubMs = performance.now();
            if (hoverSpec) {
              this.broadcastDirector?.setOldMaidHoverTension?.(
                omDonorId,
                hoverSpec.slotNormX,
                hoverSpec.intensity,
                nowScrubMs,
              );
            }
            void this.audioEngine.playMicroTactileTick('scrub_detent');
            const director = this.tableStage.getDirectorApi?.();
            if (hoverSpec && director) {
              // Convert controller [0..1] slotNormX -> LivingPartnerRig [-1..+1] gaze sweep
              const signedSlotNormX = (hoverSpec.slotNormX - 0.5) * 2;
              director.triggerOldMaidHoverTell(
                omDonorId,
                Boolean(hoverSpec.shouldTriggerTell),
                hoverSpec.intensity,
                signedSlotNormX,
              );
              if (!omLeanRequested) {
                omLeanRequested = true;
              }
              // Stage 12 Rock-Steady Old Maid Law: NEVER yank 2P/3P/4P camera into `eyes_over_cards` on routine scrub!
              // Keep 3P/4P permanent Studio Monitors & 2P `iso_actor_0deg` rock-steady while firing facial/hover tells!
            }
            if (hoverSpec) {
              this.syncDecisionBeatLensToStage();
              this.syncOldMaidHoverBroadcastChrome(hoverSpec, nowScrubMs);
            }
          }
          if (dy >= OLD_MAID_PULL_PLUCK_PX && omLastSlot >= 0) {
            const donorId = omDonorId;
            const slot = omLastSlot;
            const donorCompass = this.resolveCompassForSeatId(this.controller.getVisualState(), donorId);
            resetOmScrub();
            this.resetOldMaidHoverTelemetry(false);
            void this.audioEngine.playOldMaidBeat?.('donor_pluck', donorCompass);
            void this.handleUserResult(this.controller.handleRivalBlindSlotClick(donorId, slot));
          }
          return;
        }

        // Interactive River Sweat 3D Peel (drag upward -> squeeze progress; >= 0.80 flips!)
        if (riverSweatActive && riverSweatPointerId === e.pointerId) {
          const dragUpPx = Math.max(0, riverSweatStartY - e.clientY);
          if (!riverSweatEngaged && dragUpPx >= 10) {
            riverSweatEngaged = true;
            swallowNextUpPointerId = e.pointerId;
            cancelCanvasGesture(e.pointerId);
          }
          if (riverSweatEngaged) {
            e.stopPropagation();
            const nowMs = performance.now();
            const dtMs = Math.max(12, nowMs - riverSweatLastMs);
            const vel01 = Math.min(1, Math.abs(riverSweatLastY - e.clientY) / dtMs * 2.4);
            riverSweatLastY = e.clientY;
            riverSweatLastMs = nowMs;
            const progress = Math.max(0, Math.min(1, dragUpPx / 120));
            this.broadcastDirector?.setCardSqueezeProgress?.(progress);
            this.syncDecisionBeatLensToStage();
            void this.audioEngine.updateCardSqueezeProgress?.(progress, vel01, 'poker_river');
            this.controller.pokerSetRiverSweat?.(progress);
            if (progress >= 0.8) {
              resetRiverSweatPeel(false);
              void this.audioEngine.playMicroTactileTick('snap_commit');
              void this.handleUserResult(this.controller.pokerCommitRiverSweat?.() ?? null);
            } else {
              this.syncStageVisualState(this.controller.getVisualState());
            }
          }
          return;
        }

        // Interactive Blackjack Double-Down 90-deg Card Peel (drag upward -> squeeze progress; >= 0.80 reveals!)
        if (bjDoublePeelActive && bjDoublePeelPointerId === e.pointerId) {
          const dragUpPx = Math.max(0, bjDoublePeelStartY - e.clientY);
          if (!bjDoublePeelEngaged && dragUpPx >= 10) {
            bjDoublePeelEngaged = true;
            swallowNextUpPointerId = e.pointerId;
            cancelCanvasGesture(e.pointerId);
          }
          if (bjDoublePeelEngaged) {
            e.stopPropagation();
            const nowMs = performance.now();
            const dtMs = Math.max(12, nowMs - bjDoublePeelLastMs);
            const vel01 = Math.min(1, Math.abs(bjDoublePeelLastY - e.clientY) / dtMs * 2.4);
            bjDoublePeelLastY = e.clientY;
            bjDoublePeelLastMs = nowMs;
            const progress = Math.max(0, Math.min(1, dragUpPx / 115));
            this.broadcastDirector?.setCardSqueezeProgress?.(progress);
            this.syncDecisionBeatLensToStage();
            void this.audioEngine.updateCardSqueezeProgress?.(progress, vel01, 'blackjack_double');
            this.controller.blackjackSetDoubleSqueeze?.(progress);
            if (progress >= 0.8) {
              resetBjDoublePeel(false);
              void this.audioEngine.playMicroTactileTick('snap_commit');
              void this.handleUserResult(this.controller.blackjackRevealDoubleCard?.() ?? null);
            } else {
              this.syncStageVisualState(this.controller.getVisualState());
            }
          }
          return;
        }

        // Direct 3D South Chip-Stack Forward Drag Betting (glows gold ALL-IN line at >= 0.88!)
        if (chipDragActive && chipDragPointerId === e.pointerId) {
          const dragUpPx = Math.max(0, chipDragStartY - e.clientY);
          if (!chipDragEngaged && dragUpPx >= 14) {
            chipDragEngaged = true;
            swallowNextUpPointerId = e.pointerId;
            cancelCanvasGesture(e.pointerId);
          }
          if (chipDragEngaged) {
            e.stopPropagation();
            const dragProgress01 = Math.max(0, Math.min(1, (dragUpPx - 12) / 145));
            const isAllIn = dragProgress01 >= 0.88;
            const raw = chipDragMinBet + dragProgress01 * (chipDragMaxBet - chipDragMinBet);
            chipDragDraft = isAllIn
              ? chipDragMaxBet
              : Math.max(chipDragMinBet, Math.min(chipDragMaxBet, Math.round(raw / 5) * 5));
            this.tableStage.getDirectorApi?.()?.setChipDragPreview?.({
              amountChips: chipDragDraft,
              dragProgress01,
              isAllIn,
            });
            this.broadcastDirector?.setPokerSizingHeat?.(dragProgress01);
            this.syncDecisionBeatLensToStage();
            if (Math.abs(dragProgress01 - chipDragLastFrac) >= 0.08 || (isAllIn && chipDragLastFrac < 0.88)) {
              chipDragLastFrac = dragProgress01;
              void this.audioEngine.playBetScrubTick?.(dragProgress01, isAllIn, 'south');
            }
          }
          return;
        }

        // Texas Hold'em 3D Hole-Card Corner Squeeze (upward drag -> peel; >= 0.70 reveals!)
        if (pokerSqueezeActive && pokerSqueezePointerId === e.pointerId) {
          const dragUpPx = Math.max(0, pokerSqueezeStartY - e.clientY);
          const dxAbs = Math.abs(e.clientX - pokerSqueezeStartX);
          if (!pokerSqueezeEngaged && dragUpPx >= 10 && dxAbs <= Math.max(48, dragUpPx * 1.25)) {
            pokerSqueezeEngaged = true;
            swallowNextUpPointerId = e.pointerId;
            cancelCanvasGesture(e.pointerId);
          }
          if (pokerSqueezeEngaged) {
            e.stopPropagation();
            const nowSqMs = performance.now();
            const dtMs = Math.max(12, nowSqMs - pokerSqueezeLastMs);
            const vel01 = Math.min(1, Math.abs(pokerSqueezeLastY - e.clientY) / dtMs * 2.4);
            pokerSqueezeLastY = e.clientY;
            pokerSqueezeLastMs = nowSqMs;
            const progress = Math.max(0, Math.min(1, dragUpPx / 115));
            const director = this.tableStage.getDirectorApi?.();
            for (const cid of pokerSqueezeCardIds) {
              director?.setHoleCardSqueeze?.(cid, progress);
            }
            this.broadcastDirector?.setCardSqueezeProgress?.(progress);
            this.syncDecisionBeatLensToStage();
            const continuousSqueezeEngaged =
              typeof this.audioEngine.updateCardSqueezeProgress === 'function';
            if (continuousSqueezeEngaged) {
              this.isContinuousCardSqueezeActive = true;
            }
            void this.audioEngine.updateCardSqueezeProgress?.(progress, vel01, 'poker_hole');
            if (progress >= 0.35 && !pokerSqueezeMidTickFired) {
              pokerSqueezeMidTickFired = true;
              void this.audioEngine.playMicroTactileTick('peel_mid');
            }
            if (progress >= 0.62 && !pokerSqueezePeakTickFired) {
              pokerSqueezePeakTickFired = true;
              void this.audioEngine.playMicroTactileTick('peel_peak');
            }
            const peekRes = this.controller.pokerSetHolePeek(progress);
            if (peekRes?.audioEvents?.length) {
              for (const ev of peekRes.audioEvents) {
                if (ev === 'poker_hole_squeeze' && continuousSqueezeEngaged) continue;
                void this.audioEngine.play(ev, { seatCompass: 'south' });
              }
            }
            if (progress >= POKER_HOLE_SQUEEZE_REVEAL_THRESHOLD) {
              this.controller.pokerSetHolePeek(1);
              const revealedHandNum =
                this.controller.getVisualState().pokerBroadcastSnapshot?.handNumber ?? -1;
              if (revealedHandNum > 0) {
                this.pokerPeekedHandNumber = revealedHandNum;
              }
              resetPokerSqueeze(false);
              void this.audioEngine.playMicroTactileTick('snap_commit');
              this.renderScreen();
            } else {
              const visNow = this.controller.getVisualState();
              this.syncStageVisualState(visNow);
            }
          }
          return;
        }

        // Texas Hold'em Upward Flick on Revealed South Hole Cards -> Fold (dy < -75px, with Free-Check Soft-Bounce Guard!)
        if (pokerFoldFlickActive && pokerFoldFlickPointerId === e.pointerId) {
          const dy = e.clientY - pokerFoldFlickStartY;
          const dx = e.clientX - pokerFoldFlickStartX;
          if (!pokerFoldFlickEngaged && dy < -20 && Math.abs(dx) <= Math.abs(dy) * 0.85) {
            pokerFoldFlickEngaged = true;
            swallowNextUpPointerId = e.pointerId;
            cancelCanvasGesture(e.pointerId);
          }
          if (pokerFoldFlickEngaged) {
            e.stopPropagation();
            if (dy < -POKER_FOLD_FLICK_MIN_DY_PX && Math.abs(dx) <= Math.abs(dy) * 0.75) {
              resetPokerFoldFlick();
              this.handlePokerFoldWithFreeCheckGuard();
            }
          }
          return;
        }

        if (advanceThumbCamMove(e, true)) {
          return;
        }

        // Desktop Mouse Hover over Old Maid rival's blind fan -> live personality tells across ALL hand sizes!
        if (
          this.config.gameId === 'old_maid' &&
          !this.isResolving &&
          e.pointerType === 'mouse' &&
          e.buttons === 0
        ) {
          const visNow = this.controller.getVisualState();
          const donor = visNow.isHumanTurn
            ? visNow.rivals.find((r) => r.allowBlindSlotPick && r.handCount > 0)
            : undefined;
          const vwNow = window.innerWidth || 1280;
          const vhNow = window.innerHeight || 800;
          if (donor && e.clientY >= vhNow * 0.12 && e.clientY <= vhNow * 0.76) {
            const bounds = resolveOldMaidDonorFanBounds(donor.playerId, vwNow);
            if (e.clientX >= bounds.minX - 18 && e.clientX <= bounds.maxX + 18) {
              const usableW = Math.max(48, bounds.maxX - bounds.minX);
              const normX = Math.max(0, Math.min(1, (e.clientX - bounds.minX) / usableW));
              const slotIndex = Math.min(donor.handCount - 1, Math.floor(normX * donor.handCount));
              const activeHover = visNow.oldMaidHoverTension;
              if (
                (this.omDesktopHoverDonorId ?? null) !== donor.playerId ||
                (this.omDesktopHoverSlot ?? -1) !== slotIndex ||
                !activeHover ||
                activeHover.donorId !== donor.playerId ||
                activeHover.slotIndex !== slotIndex
              ) {
                this.omDesktopHoverDonorId = donor.playerId;
                this.omDesktopHoverSlot = slotIndex;
                const hoverSpec = this.controller.setOldMaidHoverTension(
                  donor.playerId,
                  slotIndex,
                  normX,
                  false,
                );
                if (hoverSpec) {
                  const nowHoverMs = performance.now();
                  this.broadcastDirector?.setOldMaidHoverTension?.(
                    donor.playerId,
                    hoverSpec.slotNormX,
                    hoverSpec.intensity,
                    nowHoverMs,
                  );
                  this.syncDecisionBeatLensToStage();
                  this.syncOldMaidHoverBroadcastChrome(hoverSpec, nowHoverMs);
                }
                const director = this.tableStage.getDirectorApi?.();
                if (hoverSpec && director) {
                  const signedSlotNormX = (hoverSpec.slotNormX - 0.5) * 2;
                  director.triggerOldMaidHoverTell(
                    donor.playerId,
                    Boolean(hoverSpec.shouldTriggerTell),
                    hoverSpec.intensity,
                    signedSlotNormX,
                  );
                }
              }
              return;
            }
          }
          if ((this.omDesktopHoverDonorId ?? null) !== null) {
            this.omDesktopHoverDonorId = null;
            this.omDesktopHoverSlot = -1;
            this.controller.setOldMaidHoverTension(null, null);
            this.broadcastDirector?.setOldMaidHoverTension?.(null, 0.5, 0, performance.now());
            this.syncDecisionBeatLensToStage();
            this.syncOldMaidHoverBroadcastChrome(null);
          }
        }
      },
      { capture: true },
    );

    this.stageRoot.addEventListener('pointerleave', () => {
      if ((this.omDesktopHoverDonorId ?? null) !== null) {
        this.omDesktopHoverDonorId = null;
        this.omDesktopHoverSlot = -1;
        this.controller?.setOldMaidHoverTension(null, null);
        this.broadcastDirector?.setOldMaidHoverTension?.(null, 0.5, 0, performance.now());
        this.syncDecisionBeatLensToStage();
        this.syncOldMaidHoverBroadcastChrome(null);
      }
    });

    const onCaptureEnd = (e: PointerEvent) => {
      if (ignoringSyntheticCancel) return;
      if (swallowNextUpPointerId !== null && e.pointerId === swallowNextUpPointerId) {
        swallowNextUpPointerId = null;
        e.stopPropagation();
      }
      if (heartsHoldPointerId === e.pointerId) {
        heartsHoldPointerId = null;
      }
      this.clearActivePileSplay();
      if (warPeelPointerId === e.pointerId) resetWarPeel();
      if (riverSweatPointerId === e.pointerId) {
        const shouldTapCommitRiver =
          e.type === 'pointerup' &&
          riverSweatActive &&
          !riverSweatEngaged &&
          !thumbCamEngaged &&
          Math.abs(e.clientY - riverSweatStartY) < 12 &&
          Boolean(this.controller) &&
          !this.isResolving;
        if (shouldTapCommitRiver && this.controller) {
          resetRiverSweatPeel(false);
          e.stopPropagation();
          void this.audioEngine.playMicroTactileTick('snap_commit');
          void this.handleUserResult(this.controller.pokerCommitRiverSweat?.() ?? null);
        } else {
          resetRiverSweatPeel(true);
        }
      }
      if (bjDoublePeelPointerId === e.pointerId) {
        const shouldTapRevealDouble =
          e.type === 'pointerup' &&
          bjDoublePeelActive &&
          !bjDoublePeelEngaged &&
          !thumbCamEngaged &&
          Math.abs(e.clientY - bjDoublePeelStartY) < 12 &&
          Boolean(this.controller) &&
          !this.isResolving;
        if (shouldTapRevealDouble && this.controller) {
          resetBjDoublePeel(false);
          e.stopPropagation();
          void this.audioEngine.playMicroTactileTick('snap_commit');
          void this.handleUserResult(this.controller.blackjackRevealDoubleCard?.() ?? null);
        } else {
          resetBjDoublePeel(true);
        }
      }
      if (chipDragPointerId === e.pointerId) {
        const shouldCommit =
          e.type === 'pointerup' &&
          chipDragActive &&
          chipDragEngaged &&
          chipDragStartY - e.clientY >= 36 &&
          chipDragDraft > 0;
        const commitAmt = chipDragDraft;
        const commitAllIn = commitAmt >= chipDragMaxBet;
        resetChipStackDrag();
        if (shouldCommit && this.controller && !this.isResolving) {
          e.stopPropagation();
          if (commitAllIn && this.controller.getVisualState().pokerHud?.canAllIn) {
            void this.handleUserResult(this.controller.pokerAllIn());
          } else {
            void this.handleUserResult(this.controller.pokerBetOrRaise(commitAmt));
          }
        }
      }
      if (bjHighRiskTapPointerId === e.pointerId) {
        bjHighRiskTapPointerId = null;
        if (
          e.type === 'pointerup' &&
          !thumbCamEngaged &&
          this.config.gameId === 'blackjack' &&
          this.controller &&
          !this.isResolving &&
          Math.hypot(e.clientX - bjHighRiskTapStartX, e.clientY - bjHighRiskTapStartY) < 18 &&
          this.controller.getVisualState().blackjackHud?.isHighRiskHit
        ) {
          void this.audioEngine.playInvalidTapReject?.();
          this.showEphemeralTableFeedback('Standing on 18+ — tap Hit button to confirm', 2000);
        }
      }
      if (pokerSqueezePointerId === e.pointerId) {
        // Early release before 0.70 threshold snaps corners cleanly back down
        resetPokerSqueeze(true);
      }
      if (pokerFoldFlickPointerId === e.pointerId) {
        const dy = e.clientY - pokerFoldFlickStartY;
        const dx = e.clientX - pokerFoldFlickStartX;
        const shouldFoldOnRelease =
          e.type === 'pointerup' &&
          pokerFoldFlickActive &&
          dy < -POKER_FOLD_FLICK_MIN_DY_PX &&
          Math.abs(dx) <= Math.abs(dy) * 0.75;
        resetPokerFoldFlick();
        if (shouldFoldOnRelease && this.controller && !this.isResolving) {
          e.stopPropagation();
          this.handlePokerFoldWithFreeCheckGuard();
        }
      }
      if (pokerFeltTapPointerId === e.pointerId) {
        pokerFeltTapPointerId = null;
        if (
          e.type === 'pointerup' &&
          !thumbCamEngaged &&
          this.config.gameId === 'poker_holdem' &&
          this.controller &&
          !this.isResolving &&
          !isPokerBetDrawerOpen() &&
          Math.hypot(e.clientX - pokerFeltTapStartX, e.clientY - pokerFeltTapStartY) < 20
        ) {
          const visTap = this.controller.getVisualState();
          if (visTap.pokerHud?.canCheck) {
            const nowTapMs = performance.now();
            if (
              lastPokerFeltTapAtMs > 0 &&
              nowTapMs - lastPokerFeltTapAtMs < POKER_DOUBLE_TAP_CHECK_MAX_MS &&
              Math.hypot(e.clientX - lastPokerFeltTapX, e.clientY - lastPokerFeltTapY) < 56
            ) {
              lastPokerFeltTapAtMs = 0;
              e.stopPropagation();
              const vwTap = Math.max(1, window.innerWidth || 390);
              const vhTap = Math.max(1, window.innerHeight || 844);
              this.tableStage.getDirectorApi?.()?.triggerFeltCheckTap?.(
                e.clientX / vwTap,
                e.clientY / vhTap,
              );
              void this.handleUserResult(this.controller.pokerCheck());
            } else {
              lastPokerFeltTapAtMs = nowTapMs;
              lastPokerFeltTapX = e.clientX;
              lastPokerFeltTapY = e.clientY;
            }
          }
        }
      }
      if (omScrubPointerId === e.pointerId) {
        const moveDist = Math.hypot(e.clientX - omStartX, e.clientY - omStartY);
        const wasScrubbing = omScrubEngaged;
        const shouldDirectPluck =
          e.type === 'pointerup' &&
          omScrubActive &&
          omDonorId &&
          omDonorCount > 0 &&
          moveDist < 22;
        const tapDonorId = omDonorId;
        const tapCount = omDonorCount;
        const tapMinX = omFanMinX;
        const tapMaxX = omFanMaxX;
        resetOmScrub();
        if (shouldDirectPluck && tapDonorId && this.controller) {
          e.stopPropagation();
          const usableW = Math.max(48, tapMaxX - tapMinX);
          const normX = Math.max(0, Math.min(1, (e.clientX - tapMinX) / usableW));
          const slotIndex = Math.min(tapCount - 1, Math.floor(normX * tapCount));
          const tapCompass = this.resolveCompassForSeatId(this.controller.getVisualState(), tapDonorId);
          this.resetOldMaidHoverTelemetry(false);
          void this.audioEngine.playOldMaidBeat?.('donor_pluck', tapCompass);
          void this.handleUserResult(this.controller.handleRivalBlindSlotClick(tapDonorId, slotIndex));
        } else if (e.type === 'pointerup' && wasScrubbing && tapDonorId) {
          // [BUG-032] After a peek/scrub release without pulling down, give unmistakable guidance!
          this.showEphemeralTableFeedback('Tap again or pull down to pluck!');
        }
      }
      if (thumbCamPointerId === e.pointerId) resetThumbCamDrag(e.type === 'pointerup');
      // On touch/pen release, clear stray hover-lift so ONLY the locked selected card stands raised!
      if (e.pointerType !== 'mouse' || this.stagedHandCard) {
        this.hoveredHandCard = null;
        this.syncCanvasHoverToLockedSelection();
      }
    };
    this.stageRoot.addEventListener('pointerup', onCaptureEnd, { capture: true });
    this.stageRoot.addEventListener('pointercancel', onCaptureEnd, { capture: true });

    const onWindowThumbCamMove = (e: PointerEvent) => {
      if (thumbCamPointerId === null || e.pointerId !== thumbCamPointerId || this.mode !== 'table') {
        return;
      }
      // Continue (or engage!) smooth camera look if finger crosses over HUD overlays outside #stage-root!
      if (this.stageRoot.contains(e.target as Node | null)) return;
      advanceThumbCamMove(e, false);
    };
    window.addEventListener('pointermove', onWindowThumbCamMove);

    const onWindowPointerEnd = (e: PointerEvent) => {
      const pid = e.pointerId;
      if (heartsHoldPointerId === pid) {
        heartsHoldPointerId = null;
        this.clearActivePileSplay();
      }
      if (swallowNextUpPointerId === pid) swallowNextUpPointerId = null;
      if (bjHighRiskTapPointerId === pid) bjHighRiskTapPointerId = null;
      if (warPeelPointerId === pid) resetWarPeel();
      if (omScrubPointerId === pid) resetOmScrub();
      if (pokerSqueezePointerId === pid) resetPokerSqueeze(true);
      if (riverSweatPointerId === pid) resetRiverSweatPeel(true);
      if (bjDoublePeelPointerId === pid) resetBjDoublePeel(true);
      if (chipDragPointerId === pid) resetChipStackDrag();
      if (pokerFoldFlickPointerId === pid) resetPokerFoldFlick();
      if (pokerFeltTapPointerId === pid) pokerFeltTapPointerId = null;
      if (thumbCamPointerId === pid) {
        resetThumbCamDrag(e.type === 'pointerup');
      }
      if (this.mode === 'table' && this.controller) {
        this.syncCanvasHoverToLockedSelection();
      }
    };
    window.addEventListener('pointerup', onWindowPointerEnd);
    window.addEventListener('pointercancel', onWindowPointerEnd);
  }

  private resetHandPresentationTrackers(opts?: { clearBroadcastFeeds?: boolean }): void {
    this.lastCompletedTrickSnapshot = null;
    this.lastBroadcastBanterKey = '';
    this.lastBroadcastChyronKey = '';
    this.lastOldMaidTellChyronExpiresAtMs = 0;
    this.lastOldMaidHoverHudSig = '';
    this.omDesktopHoverDonorId = null;
    this.omDesktopHoverSlot = -1;
    this.lastPendingGoFishReplyKey = '';
    this.lastWarChoreographyKey = '';
    this.lastWarDuelCameraKey = '';
    this.lastLaydownRevealSeq = -1;
    this.lastWarFourthCardRevealSeq = -1;
    this.lastClutchLevel01 = 0;
    this.lastClutchDecidingCardKey = '';
    this.lastClutchPotSweepKey = '';
    const dir = this.tableStage?.getDirectorApi?.() as
      | (ReturnType<TableStage['getDirectorApi']> & {
          setClutchSpotlight?: (level01: number) => void;
          setHighlightedWinningCardIds?: (ids: string[] | null) => void;
        })
      | undefined;
    dir?.setClutchSpotlight?.(0);
    dir?.setHighlightedWinningCardIds?.(null);
    this.getAudioExt().setClutchMode?.(0);
    this.lastMicroVictoryId = '';
    this.lastDweltMicroVictoryId = '';
    this.lastCamaraderieKey = '';
    this.oldMaidEyesOverCardsDonor = null;
    this.goFishTargetLockKey = null;
    this.clearCrazyEightsLegalCardGlint();
    this.actionClubDirectionReversedThisHand = false;
    this.lastActionClubTurnDir = null;
    this.actionClubReverseFlashSeq = 0;
    this.lastSplitScreenTriggerKey = '';
    this.lastMicroWinChoreoHoldMs = 0;
    this.lastDecisionLensSig = '';
    this.oldMaidLensYawSteerActive = false;
    this.oldMaidBaseEyesFov = null;
    this.isThumbCamDragging = false;
    this.broadcastDirector?.setOldMaidHoverTension?.(null, 0.5, 0, performance.now());
    this.qSpadeShockFiredThisHand = false;
    this.qSpadeStingFiredThisHand = false;
    this.lastGoFishCaughtChimeMs = 0;
    this.lastCrazyRecycleAudioMs = 0;
    this.lastCrazyRecycleKey = '';
    this.lastCrazyActionClubBeatKey = '';
    this.lastCrazyActionAudioMs = 0;
    this.lastHeartsBrokenPulseKey = '';
    this.lastHeartsMoonWatchKey = '';
    this.humanMicroWinStreak = 0;
    this.lastHandScrubCardId = null;
    this.stagedHandCard = null;
    this.hoveredHandCard = null;
    if (opts?.clearBroadcastFeeds) {
      this.broadcastDirector?.clearPipReactionFeed?.();
      this.broadcastDirector?.clearDualMonitorFeeds?.();
      this.broadcastDirector?.clearChyron?.();
      this.broadcastDirector?.dismissBanter?.();
      dir?.setPipFeed?.(null);
      dir?.setDualMonitorFeeds?.(null);
      dir?.setHighlightedHeroCardIds?.(null);
      this.audioEngine.setTensionHeartbeatBpm?.(null);
      this.audioEngine.stopStareDown?.();
      this.deferGoFishBeat2Audio = false;
      this.lastSyncedMinHandY = -1;
    }
  }

  private handleShowdownNextHand(): void {
    this.clearGinShowdownTimers();
    this.clearReactionCutawayTimers();
    this.activeXRayWarCounts = null;
    this.postHandHandle = null;
    this.activeShowdownSummary = null;
    this.handReplaySnapshots = [];
    this.broadcastDirector?.setShowdownState(null);
    this.broadcastDirector?.clearAllInRunoutEquity?.();
    this.tableStage.resetCameraOrbitAndZoom?.();
    this.getTableStageExt().setXRayTableSnapshot?.(null);
    this.getTableStageExt().setHandVisible?.(true);
    this.tableStage.getDirectorApi?.()?.setFeltTacticalBloom?.(false);
    const nextHandVis = this.controller?.getVisualState?.();
    const nextHandNormRivals = nextHandVis ? normalizeCasinoVisualState(nextHandVis).rivals : [];
    const keepRockSteadyOnNextHand = Boolean(
      getCameraIntensity(this.save) !== 'steady' &&
        (this.config.gameId === 'hearts' ||
          this.config.gameId === 'crazy_eights' ||
          this.config.gameId === 'poker_holdem' ||
          this.config.gameId === 'blackjack' ||
          this.config.gameId === 'go_fish' ||
          this.config.gameId === 'old_maid') &&
        nextHandNormRivals.length >= 2,
    );
    const keepSoloZeroDegOnNextHand = Boolean(
      getCameraIntensity(this.save) !== 'steady' &&
        (this.config.gameId === 'classic_war' ||
          this.config.gameId === 'old_maid' ||
          this.config.gameId === 'gin_rummy' ||
          this.config.gameId === 'crazy_eights' ||
          this.config.gameId === 'blackjack') &&
        nextHandNormRivals.length <= 1,
    );
    if (keepRockSteadyOnNextHand) {
      this.tableStage.getDirectorApi?.()?.setShot?.({
        preset: 'overhead_felt_action',
        steepTableOnlyOverhead: true,
        shallowDofBokeh: false,
        blendMs: 0,
        holdMs: 0,
      });
    } else if (keepSoloZeroDegOnNextHand) {
      this.tableStage.getDirectorApi?.()?.setShot?.({
        preset: 'iso_actor_0deg',
        focusSeatOrId: nextHandNormRivals[0]?.playerId ?? 'north',
        preserveFeltContext: true,
        steepTableOnlyOverhead: false,
        shallowDofBokeh: false,
        blendMs: 0,
        holdMs: 0,
      });
    } else {
      this.tableStage.getDirectorApi?.()?.releaseCamera(220);
    }
    this.resetHandPresentationTrackers();
    this.resetCasinoPerHandTrackers();
    if (this.config.gameId === 'poker_holdem') {
      this.broadcastDirector?.notifyNewPokerHand?.();
    }
    this.tableStage.setCustomHandOrder(null);
    this.tableStage.clearStagedHandCard();
    if (!this.controller) return;
    if (!this.controller.isRoundOrMatchOver()) {
      this.renderScreen();
      return;
    }
    if (this.controller.isMatchOver()) {
      void this.startMatch(
        {
          ...this.config,
          seed: undefined,
          isDailyChallenge: false,
        },
        { skipColdOpen: true },
      );
      return;
    }
    this.runToken += 1;
    const token = this.runToken;
    this.clearNormalWarSweepTimer();
    this.cancelActiveCpuLoopAndDeliberation();
    const res = this.controller.startNextHand();
    this.playStepAudioAndFlight(res, 'south');
    this.dispatchDirectorBeats(res.directorBeats);
    this.renderScreen();
    if (!this.controller.isCpuTurn()) {
      this.humanTurnStartedAtMs = performance.now();
      this.requestBroadcastPlayerTurnShot(this.controller.getVisualState(), true);
    }
    void this.driveCpuTurnsIfNeeded(token);
  }

  private handleDiegeticControl(control: DiegeticControlHit): void {
    if (control === 'scorepad') {
      this.handleToggleLogPopover();
    } else if (control === 'eraser_undo') {
      this.handleUndo();
    } else if (control === 'brass_loupe') {
      this.handleToggleHintPopover();
    } else if (control === 'hook_coin') {
      if (this.tryConsumeWarSpoilsTap()) return;
      this.flushPendingNormalWarSweepImmediate();
      void this.handleUserResult(this.controller?.handlePrimaryCoinClick() ?? null);
    }
  }

  private handleCycleSort(): void {
    if (!this.controller) return;
    this.tableStage.setCustomHandOrder(null);
    this.controller.cycleHandSort();
    void this.audioEngine.playSeatedCardAction('slide', 'south');
    this.renderScreen();
    this.resumeCpuLoopIfNeeded();
  }

  private handleUndo(): void {
    if (HIDDEN_INFO_NO_UNDO_GAMES.has(this.config.gameId)) return;
    if (!this.controller || !this.controller.canUndo()) return;
    this.runToken += 1;
    this.clearWarCollectState();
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
      this.activeStructuredHint = null;
      this.controller.clearHint?.();
      this.tableStage.setDiegeticCoachHint(null);
      this.renderScreen();
      this.syncDirectorMultiFeeds();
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
    this.syncDirectorMultiFeeds();
    this.resumeCpuLoopIfNeeded();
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
    this.resumeCpuLoopIfNeeded();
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
    this.resumeCpuLoopIfNeeded();
  }

  /**
   * Synchronously wipes Start Screen & drawer DOM before ANY async launch await
   * so the lobby never flashes over a newly dealt table (0ms transition leak!).
   */
  private clearLobbyChromeForLaunch(): void {
    this.disconnectLobbyFanAudioObserver();
    this.isFolioOpen = false;
    this.modalRoot.classList.remove('is-open', 'is-inspecting', 'is-drawer-mode');
    this.modalRoot.innerHTML = '';
    this.uiRoot.innerHTML = '';
    if (typeof document !== 'undefined') {
      document.body.classList.remove('has-modal-open', 'has-popover-open');
    }
  }

  private async startGameById(
    gameId: GameId,
    override?: Partial<ClubTableConfig>,
    options?: { skipColdOpen?: boolean },
  ): Promise<void> {
    const def = getGameDef(gameId);
    const variants = getVariantsForGame(gameId);
    const defaultVariant = variants[0].id;
    const validCurrent =
      gameId === this.config.gameId && variants.some((v) => v.id === this.config.variantId)
        ? this.config.variantId
        : defaultVariant;
    const nextCount: 1 | 2 | 3 | 4 | 5 | 6 =
      gameId === this.config.gameId && def.supportedPlayerCounts.includes(this.config.playerCount)
        ? this.config.playerCount
        : gameId === 'poker_holdem'
          ? 6
          : gameId === 'blackjack'
            ? 1
            : def.supportedPlayerCounts.includes(this.config.playerCount)
              ? this.config.playerCount
              : def.supportedPlayerCounts[0];

    const useSignatureOpponents =
      !this.hasUserCustomizedRivals &&
      !(override?.opponents && override.opponents.length > 0);
    const defaultOpponentsForGame = useSignatureOpponents
      ? buildMatchOpponentRoster(
          gameId,
          override?.playerCount ?? nextCount,
          getSignatureOpponentsForGame(gameId),
          this.partnerLineup,
        )
      : this.config.opponents;
    const merged: ClubTableConfig = {
      ...this.config,
      gameId,
      variantId: validCurrent,
      playerCount: nextCount,
      opponents: defaultOpponentsForGame,
      isDailyChallenge: false,
      seed: undefined,
      ...override,
    };

    const wasLobby = this.mode === 'lobby';
    // Synchronously clear Start Screen & drawer chrome BEFORE lobby deal flight or theme awaits!
    this.clearLobbyChromeForLaunch();
    if (wasLobby) {
      await this.tableStage.triggerLobbyDealFlight(gameId);
    }
    await this.startMatch(merged, options);
  }

  private async runVenueColdOpenIfEligible(token: number): Promise<void> {
    const director = this.tableStage.getDirectorApi?.();
    if (!director) return;
    if (!getVenueColdOpensEnabled(this.save)) return;
    if (getCameraIntensity(this.save) === 'steady') return;

    const vp = detectViewportBroadcastOrientation();
    const isRockSteadyColdOpenSkip =
      getCameraIntensity(this.save) !== 'steady' ||
      this.config.gameId === 'hearts' ||
      this.config.gameId === 'crazy_eights' ||
      this.config.gameId === 'poker_holdem' ||
      this.config.gameId === 'go_fish' ||
      this.config.gameId === 'gin_rummy' ||
      this.config.gameId === 'blackjack' ||
      this.config.gameId === 'old_maid' ||
      this.config.gameId === 'classic_war';
    if (vp.width < vp.height || isRockSteadyColdOpenSkip) {
      // Producer Universal 0° TV Broadcast Law + Stage 11 Cold-Boot Ghost-Room Fix (`915×412` & `1280×800`):
      // NEVER run a 2.4s empty-room fly-in (`triggerVenueColdOpen`) on Landscape/Desktop rock-steady TV games!
      // Query Broadcast's own 0° establisher only; if rejected, mount Studio Monitors / 0° iso immediately on Frame 0.
      this.seenColdOpenWorlds.add(this.config.worldId);
      const establishDec = (
        this.broadcastDirector as BroadcastDirector & {
          requestBriefRoomEstablisher?: (
            gameId?: GameId,
            nowMs?: number,
          ) => { accepted?: boolean; shotRequest?: unknown };
        }
      )?.requestBriefRoomEstablisher?.(this.config.gameId, performance.now());
      if (!establishDec?.accepted || !establishDec.shotRequest) {
        return;
      }
      director.setShot?.(
        establishDec.shotRequest as Parameters<NonNullable<typeof director>['setShot']>[0],
      );
      await new Promise<void>((resolve) => {
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          window.removeEventListener('pointerdown', onSkip, true);
          window.removeEventListener('touchstart', onSkip, true);
          clearTimeout(timer);
          resolve();
        };
        const onSkip = () => {
          finish();
        };
        const timer = setTimeout(finish, 900);
        window.addEventListener('pointerdown', onSkip, { capture: true, once: true });
        window.addEventListener('touchstart', onSkip, { capture: true, once: true });
      });
      if (token !== this.runToken) return;
      director.releaseCamera?.(360);
      return;
    }

    if (!director.triggerVenueColdOpen) return;
    if (this.seenColdOpenWorlds.has(this.config.worldId)) return;

    this.seenColdOpenWorlds.add(this.config.worldId);
    await new Promise<void>((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        window.removeEventListener('pointerdown', onSkip, true);
        window.removeEventListener('touchstart', onSkip, true);
        clearTimeout(safetyTimer);
        resolve();
      };
      const onSkip = () => {
        director.cancelVenueColdOpen?.();
        finish();
      };
      const safetyTimer = setTimeout(() => {
        director.cancelVenueColdOpen?.();
        finish();
      }, 2400);
      window.addEventListener('pointerdown', onSkip, { capture: true, once: true });
      window.addEventListener('touchstart', onSkip, { capture: true, once: true });
      director.triggerVenueColdOpen(this.config.worldId, finish);
    });
    if (token !== this.runToken) return;
    director.triggerRiffleShuffleCut?.(420);
  }

  private async startMatch(
    matchConfig: ClubTableConfigWithHouseRules,
    options?: { skipColdOpen?: boolean },
  ): Promise<void> {
    this.runToken += 1;
    const token = this.runToken;
    this.clearLobbyChromeForLaunch();
    this.cancelActiveCpuLoopAndDeliberation();
    this.clearWarCollectState();
    this.clearGinShowdownTimers();
    this.clearReactionCutawayTimers();
    this.activeXRayWarCounts = null;
    this.clearActivePileSplay();
    this.postHandHandle = null;
    this.activeShowdownSummary = null;
    this.pausedMatchSession = null;
    this.handReplaySnapshots = [];
    clearResumableMatchMeta();
    if (typeof document !== 'undefined') {
      document.body.classList.remove(
        'is-table-cam-active',
        'is-hand-hidden-table-cam',
        'has-modal-open',
        'has-popover-open',
      );
    }
    this.tableStage.resetCameraOrbitAndZoom?.();
    this.getTableStageExt().setXRayTableSnapshot?.(null);
    this.getTableStageExt().setHandVisible?.(true);
    this.stagedFolioConfig = null;
    this.activePopover = null;
    this.activeStructuredHint = null;
    this.lastGhostSlipId = '';
    this.lastWarSpoilsKey = '';
    this.lastGoFishHandoverKey = '';
    this.lastGoFishBonusResyncKey = '';
    this.lastCrazyRecycleKey = '';
    this.lastCrazyActionClubBeatKey = '';
    this.lastCrazyActionAudioMs = 0;
    this.lastHeartsBrokenPulseKey = '';
    this.lastHeartsMoonWatchKey = '';
    this.resetHandPresentationTrackers({ clearBroadcastFeeds: true });
    this.humanTurnStartedAtMs = 0;
    this.resetCasinoPerHandTrackers();

    this.tableStage.setTargetLockSeat?.(null);
    this.tableStage.setDiegeticCoachHint(null);
    this.tableStage.setKeyboardFocusCue(null);
    this.tableStage.setCustomHandOrder(null);
    this.tableStage.clearStagedHandCard();

    const director = this.tableStage.getDirectorApi?.();
    director?.setCrazyEightsBaizeWatermark?.(null);
    director?.syncPokerBlackjackVisuals?.(null);
    director?.setTableHeatTier?.(0);
    this.audioEngine.setTableHeatTier?.(0);
    this.audioEngine.setPotGravityMix?.(0, false);
    if (typeof document !== 'undefined' && document.body) {
      delete document.body.dataset.tableHeat;
      delete document.body.dataset.shortStack;
    }
    director?.setRivalTurnHandDip?.(false);
    director?.setFeltTacticalBloom?.(false);
    director?.clearHoleCardSqueezes?.();
    director?.setPileSplayInspect?.(null);
    director?.resetAtmosphereMood?.();
    director?.releaseCamera?.(160);
    this.broadcastDirector?.resetMatchPresentation();

    if (!matchConfig.isDailyChallenge && matchConfig.opponents.length > 0) {
      this.partnerLineup = normalizePartnerLineup(matchConfig.opponents, this.partnerLineup);
    }
    const rosterForConfig = matchConfig.isDailyChallenge
      ? [...matchConfig.opponents]
      : buildMatchOpponentRoster(
          matchConfig.gameId,
          matchConfig.playerCount,
          matchConfig.opponents,
          this.partnerLineup,
        );

    // Stage 5 `#3`: Refresh authoritative save (including Career bankroll & Daily House Reload) before resolving match buy-in!
    this.save = loadSaveState();
    const resolvedStartingBankroll = resolveInitialCasinoBankrollForMatch(
      matchConfig,
      this.save.stats,
    );
    this.config = {
      ...matchConfig,
      opponents: rosterForConfig,
      // Never pin a resolved session bankroll onto persistent `this.config`, otherwise spreading `this.config`
      // on Rematch or switching Poker <-> Blackjack leaks stale startingBankroll across matches!
      startingBankroll: undefined,
      interactiveTableMode:
        matchConfig.interactiveTableMode ?? getManualTableReplies(this.save),
      houseRules: {
        ...getHouseRules(this.save),
        ...(matchConfig.houseRules ?? {}),
      },
    };
    this.persistTablePreferences();
    this.mode = 'table';
    this.recordedHandKeys.clear();
    this.lastPokerNotifiedHandNumber = -1;
    this.lastBlackjackCutCardHand = -1;
    this.prevBlackjackShoeRemaining = -1;
    if (this.config.gameId === 'poker_holdem') {
      this.broadcastDirector?.notifyNewPokerHand?.();
    }
    const MultiGameControllerClass = await loadMultiGameControllerCtor();
    if (token !== this.runToken) return;
    this.controller = new MultiGameControllerClass(
      {
        ...this.config,
        ...(typeof resolvedStartingBankroll === 'number'
          ? { startingBankroll: resolvedStartingBankroll }
          : {}),
      },
      this.save.profile.playerName,
    );
    this.controller.setHighlightLegalMoves(getHighlightLegalMoves(this.save));
    this.controller.setBroadcastPacePreset(getPacePreset(this.save));
    this.controller.setBroadcastOddsMode(getOddsMode(this.save));
    this.broadcastDirector?.setBroadcastStylePreference?.('championship_wsop');
    if (this.hasExplicitPreferredSort) {
      this.controller.setHandSortMode(getPreferredSortMode(this.save));
    }

    this.tableStage.setLobbyMode(false);
    this.tableStage.setTableLayoutMode?.(
      resolveDesiredTableLayoutMode(this.config.gameId, this.config.playerCount),
    );
    this.tableStage.setDimUnplayableCards(getHighlightLegalMoves(this.save));
    await this.applyStageThemeNow(this.partnerLineup[0]);
    this.getAudioExt().setActiveGame?.(this.config.gameId);
    await this.audioEngine.setWorld(this.config.worldId);
    this.syncPullmanRailPassScheduler();
    if (token !== this.runToken) return;

    // Sync initial seated rivals AND paint table chrome IMMEDIATELY on deal start (t=0ms)
    // so 844x390 Landscape Hearts & all venues show top/bottom HUD immediately instead of waiting for cold open!
    const preOpenVis = this.controller.getVisualState();
    this.syncStageVisualState(preOpenVis);
    this.syncCameraViewModeToStage({ blendMs: 260 });
    this.startBroadcastTickLoop();
    this.renderScreen();

    if (!options?.skipColdOpen) {
      await this.runVenueColdOpenIfEligible(token);
      if (token !== this.runToken) return;
    }

    void this.audioEngine.playDealCascade(
      estimateDealCascadeCount(this.config.gameId),
      scaleMsByGamePace(46, this.save),
    );

    const openingRes = this.controller.triggerOpeningDealBeat();
    const cpuOpensFirst = this.controller.isCpuTurn();
    if (cpuOpensFirst) {
      this.isResolving = true;
    }
    try {
      this.renderScreen();
      this.dispatchDirectorBeats(openingRes.directorBeats);
      for (const ev of openingRes.audioEvents) {
        if (
          ev === 'card_riffle' ||
          ev === 'cap_fanfare' ||
          ev === 'trio_chime' ||
          ev === 'hook_call' ||
          ev === 'hook_win' ||
          ev === 'hook_miss' ||
          String(ev).startsWith('mascot_')
        ) {
          continue;
        }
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
    if (
      !options?.skipColdOpen &&
      !this.config.isDailyChallenge &&
      !hasSeenGameQuickStart(this.config.gameId, this.save)
    ) {
      await new Promise<void>((resolve) => {
        mountBeginnerQuickStartOverlay(this.config.gameId, {
          onDismiss: () => {
            this.save = loadSaveState();
            resolve();
          },
        });
      });
      if (token !== this.runToken) return;
    }
    if (!this.controller.isCpuTurn()) {
      this.humanTurnStartedAtMs = performance.now();
      this.requestBroadcastPlayerTurnShot(this.controller.getVisualState(), true);
    }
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
      this.syncStageVisualState(nextVis);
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
    if (this.cpuAutoKickTimer !== null) {
      clearTimeout(this.cpuAutoKickTimer);
      this.cpuAutoKickTimer = null;
    }
  }

  private cancelActiveCpuLoopAndDeliberation(): void {
    this.clearCardLandingTimer();
    this.clearReactionCutawayTimers();
    this.clearCpuWatchdogTimer();
    this.clearCrazyEightsLegalCardGlint();
    this.humanLaydownSettleUntilMs = 0;
    this.broadcastDirector?.watchdog.completeBeat();
    this.cpuLoopActive = false;
    this.cpuLoopOwnerToken = 0;
    this.isResolving = false;
    this.lastCpuProgressAtMs = 0;
    if (this.activeCpuBeatWakeup) {
      const wake = this.activeCpuBeatWakeup;
      this.activeCpuBeatWakeup = null;
      wake();
    }
    this.tableStage?.getDirectorApi?.()?.setRivalTurnHandDip?.(false);
    this.controller?.setCpuDeliberationState(null);
    this.controller?.setOldMaidProwlSlot(null);
  }

  private markCpuLoopProgress(leaseMs?: number): void {
    this.lastCpuProgressAtMs = performance.now();
    this.armCpuTurnWatchdog(leaseMs);
  }

  private armCpuTurnWatchdog(leaseMs?: number): void {
    this.clearCpuWatchdogTimer();
    if (
      this.mode !== 'table' ||
      this.isFolioOpen ||
      !this.controller ||
      this.controller.isRoundOrMatchOver() ||
      !this.controller.isCpuTurn()
    ) {
      this.lastCpuProgressAtMs = 0;
      this.broadcastDirector?.watchdog.completeBeat();
      return;
    }
    const armedToken = this.runToken;
    if (!this.cpuLoopActive && !this.isResolving) {
      this.cpuAutoKickTimer = setTimeout(() => {
        this.cpuAutoKickTimer = null;
        if (armedToken === this.runToken) this.resumeCpuLoopIfNeeded();
      }, 45);
    }
    const nowMs = performance.now();
    if (this.lastCpuProgressAtMs <= 0) {
      this.lastCpuProgressAtMs = nowMs;
    }
    // Single canonical lease-based BeatLeaseWatchdog (visibility-paused via BroadcastDirector.watchdog)
    const plannedMs = Math.max(900, leaseMs ?? 2400);
    const curStatus = this.broadcastDirector?.watchdog.getStatus(nowMs);
    if (curStatus?.active && curStatus.beatId) {
      this.broadcastDirector?.watchdog.renewHeartbeat(curStatus.beatId, plannedMs, nowMs);
    } else {
      this.broadcastDirector?.watchdog.startBeat(`cpu-turn-${armedToken}`, plannedMs, nowMs);
    }
  }

  private requestReturnToLobbyFromTable(): void {
    const inMidHand =
      this.mode === 'table' &&
      Boolean(this.controller) &&
      !this.controller!.isRoundOrMatchOver() &&
      !this.activeShowdownSummary;
    if (!inMidHand) {
      this.returnToLobby({ stashResumable: false });
      return;
    }

    this.runToken += 1;
    this.clearWarCollectState();
    this.cancelActiveCpuLoopAndDeliberation();
    this.isFolioOpen = true;
    this.activePopover = null;
    this.syncDirectorMultiFeeds();
    if (typeof document !== 'undefined') {
      document.body.classList.remove('has-popover-open');
    }

    const gameDef = getGameDef(this.config.gameId);
    renderHomeConfirmModal(this.modalRoot, {
      gameTitle: gameDef.title,
      onKeepPlaying: () => {
        void this.audioEngine.playMenuUiFoley('tray_close');
        this.isFolioOpen = false;
        this.renderScreen();
        if (this.mode === 'table' && this.controller && this.controller.isCpuTurn()) {
          void this.driveCpuTurnsIfNeeded(this.runToken);
        }
      },
      onLeaveToLobby: () => {
        void this.audioEngine.play('ui_click');
        this.returnToLobby({ stashResumable: true });
      },
    });
  }

  private async resumePausedMatch(): Promise<void> {
    if (this.pausedMatchSession) {
      const saved = this.pausedMatchSession;
      this.pausedMatchSession = null;
      clearResumableMatchMeta();
      this.runToken += 1;
      const token = this.runToken;
      this.isFolioOpen = false;
      this.activePopover = null;
      this.activeShowdownSummary = null;
      this.config = { ...saved.config };
      this.controller = saved.controller;
      this.lastCompletedTrickSnapshot = saved.lastCompletedTrickSnapshot;
      this.handReplaySnapshots = [...saved.handReplaySnapshots];
      this.mode = 'table';
      this.modalRoot.classList.remove('is-open', 'is-inspecting');
      this.modalRoot.innerHTML = '';
      if (typeof document !== 'undefined') {
        document.body.classList.remove('has-modal-open', 'has-popover-open', 'is-table-cam-active');
      }
      this.tableStage.setLobbyMode(false);
      this.tableStage.setTableLayoutMode?.(
        resolveDesiredTableLayoutMode(this.config.gameId, this.config.playerCount),
      );
      this.tableStage.resetCameraOrbitAndZoom?.();
      this.getTableStageExt().setXRayTableSnapshot?.(null);
      this.getTableStageExt().setHandVisible?.(true);
      await this.applyStageThemeNow(this.partnerLineup[0]);
      this.getAudioExt().setActiveGame?.(this.config.gameId);
      await this.audioEngine.setWorld(this.config.worldId);
      this.syncPullmanRailPassScheduler();
      if (token !== this.runToken) return;
      // [Stage 7 LEAD-15] Restore Broadcast HUD visibility, seated stage state, TV camera mode,
      // and 2-Up..5-Up Studio Monitors on Resume (matching `startMatch` so paused games NEVER
      // resume with invisible Broadcast HUD or zero monitors!).
      const resumedVis = this.controller.getVisualState();
      this.syncStageVisualState(resumedVis);
      this.broadcastChrome.setVisible(true);
      this.syncCameraViewModeToStage({ blendMs: 0 });
      this.startBroadcastTickLoop();
      this.renderScreen();
      this.syncDirectorMultiFeeds();
      if (this.controller.isCpuTurn()) {
        void this.driveCpuTurnsIfNeeded(token);
      }
      return;
    }

    const meta = loadResumableMatchMeta();
    clearResumableMatchMeta();
    if (meta) {
      await this.startGameById(meta.gameId);
    }
  }

  private returnToLobby(opts?: { stashResumable?: boolean }): void {
    this.clearSlowPlayNeedleTimer();
    this.clearEphemeralChromeTimer();
    this.clearGinShowdownTimers();
    this.clearReactionCutawayTimers();
    this.activeXRayWarCounts = null;
    this.clearCrazyEightsLegalCardGlint();
    this.ephemeralTableFeedback = null;
    this.humanLaydownSettleUntilMs = 0;
    this.lastHumanLaidCardBeforeCpu = false;
    this.stopBroadcastTickLoop();
    this.clearActivePileSplay();
    this.runToken += 1;
    this.clearWarCollectState();
    this.cancelActiveCpuLoopAndDeliberation();

    this.persistCasinoBankrollIfApplicable();
    this.resetCasinoPerHandTrackers();
    this.getAudioExt().setActiveGame?.(null);

    if (opts?.stashResumable && this.controller && !this.controller.isRoundOrMatchOver()) {
      this.pausedMatchSession = {
        controller: this.controller,
        config: { ...this.config, opponents: [...this.config.opponents] },
        lastCompletedTrickSnapshot: this.lastCompletedTrickSnapshot,
        handReplaySnapshots: [...this.handReplaySnapshots],
      };
      const def = getGameDef(this.config.gameId);
      saveResumableMatchMeta({
        gameId: this.config.gameId,
        gameTitle: def.title,
        savedAtMs: Date.now(),
      });
    } else {
      this.pausedMatchSession = null;
      clearResumableMatchMeta();
    }

    this.config = {
      ...this.config,
      seed: undefined,
      isDailyChallenge: false,
    };
    this.isFolioOpen = false;
    this.postHandHandle = null;
    this.activeShowdownSummary = null;
    this.oldMaidEyesOverCardsDonor = null;
    if (typeof document !== 'undefined') {
      document.body.classList.remove(
        'is-table-cam-active',
        'is-hand-hidden-table-cam',
        'has-modal-open',
        'has-popover-open',
      );
    }
    this.stagedFolioConfig = null;
    this.activePopover = null;
    this.activeStructuredHint = null;
    this.resetHandPresentationTrackers({ clearBroadcastFeeds: true });
    this.handReplaySnapshots = [];
    this.controller = null;
    this.mode = 'lobby';
    this.modalRoot.classList.remove('is-open', 'is-inspecting');
    this.modalRoot.innerHTML = '';

    const director = this.tableStage.getDirectorApi?.();
    director?.setCrazyEightsBaizeWatermark?.(null);
    director?.syncPokerBlackjackVisuals?.(null);
    director?.setTableHeatTier?.(0);
    this.audioEngine.setTableHeatTier?.(0);
    this.audioEngine.setPotGravityMix?.(0, false);
    if (typeof document !== 'undefined' && document.body) {
      delete document.body.dataset.tableHeat;
      delete document.body.dataset.shortStack;
    }
    director?.setRivalTurnHandDip?.(false);
    director?.setFeltTacticalBloom?.(false);
    director?.clearHoleCardSqueezes?.();
    director?.setPileSplayInspect?.(null);
    director?.resetAtmosphereMood?.();
    director?.releaseCamera?.(160);
    director?.setLobbyPreviewRival?.(this.partnerLineup[0]);
    this.broadcastDirector?.resetMatchPresentation();
    this.broadcastChrome?.setVisible(false);

    this.tableStage.resetCameraOrbitAndZoom?.();
    this.getTableStageExt().setXRayTableSnapshot?.(null);
    this.getTableStageExt().setHandVisible?.(true);
    this.tableStage.setTableLayoutMode?.('classic_4');
    this.tableStage.setTargetLockSeat?.(null);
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
      if (this.config?.gameId === 'crazy_eights' && rej.target === 'pond') {
        this.armCrazyEightsLegalCardGlint(rej.reason, 1450);
      } else {
        void this.audioEngine.playInvalidTapReject();
        if (rej.cardId) {
          this.tableStage.triggerCardRejectShake(rej.cardId);
        }
      }
    }
    this.renderScreen();
    this.resumeCpuLoopIfNeeded();
  }

  private async resolveCompletedTrickHoldIfNeeded(
    res: StepExecutionResult,
    token: number,
  ): Promise<void> {
    const hold = res.completedTrickHold;
    if (!hold || !this.controller) return;

    this.lastCompletedTrickSnapshot = hold;
    this.renderScreen();

    const director = this.tableStage.getDirectorApi?.();
    this.isResolving = true;

    if (hold.hasQueenOfSpades) {
      const victimCompassForQ = this.resolveCompassForSeatId(
        this.controller.getVisualState(),
        hold.winnerId,
      );
      this.fireHeartsQSpadeStingOnce(victimCompassForQ);
      this.broadcastDirector?.setTension(0.92, 240);
      this.broadcastDirector?.triggerHeartsBrokenPulse(performance.now(), 1150);
      director?.triggerCameraMicroJolt?.(5, 130);
      director?.setAtmosphereMood?.({
        tensionVignette: 0.34,
        spotlightFocus: 1.38,
        hearthFlare: 1.32,
        durationMs: 1200,
      });
      this.scheduleAtmosphereMoodReset(1200);

      const qPlay = hold.plays.find((p) => p.card.id === 'spades-12');
      const dumperId = qPlay?.playerId;
      const victimId = hold.winnerId;

      // Stage 11 Rock-Steady 4P Hearts Law: Keep 3-Up 0° Studio Monitors + Overhead Felt 100% LOCKED
      // across Q♠ trick drops and big penalty tricks (ZERO mid-hand split/reaction cutaways that tear down monitors!).
      // Fire micro-jolt, slam impulse, atmosphere flare, and simultaneous victim/dumper monitor reactions live!
      director?.triggerCameraMicroJolt?.(5.5, 140);
      director?.triggerTabletopSlamImpulse?.(0.92);
      if (victimId && victimId !== 'human') {
        director?.triggerRivalExpression?.(victimId, 'shock_jolt', 1900);
      }
      if (dumperId && dumperId !== victimId && dumperId !== 'human') {
        director?.triggerRivalExpression?.(dumperId, 'smug_win', 1800);
      }
      const isFastQHearts = getTablePace(this.save) === 'fast';
      const qDwellMs = isFastQHearts ? 720 : Math.max(1750, scaleMsByGamePace(1850, this.save));
      await this.delay(qDwellMs);
      if (!this.controller || token !== this.runToken || this.isFolioOpen) return;
    } else if (hold.pointsInTrick >= 4) {
      // Big Hearts penalty trick (>= 4 pts): keep 3-Up Studio Monitors locked, react live on victim, & give generous dwell!
      if (hold.winnerId && hold.winnerId !== 'human') {
        director?.triggerRivalExpression?.(hold.winnerId, 'shock_jolt', 1650);
      }
      const isFastPenHearts = getTablePace(this.save) === 'fast';
      const dwellMs = isFastPenHearts ? 560 : Math.max(1450, scaleMsByGamePace(1550, this.save));
      await this.delay(dwellMs);
      if (!this.controller || token !== this.runToken || this.isFolioOpen) return;
    } else {
      // Stage 6 + Stage 11 R2 Rock-Steady Hearts Trick-Read Hold:
      // Keep 3-Up Studio Monitors + Overhead Felt calm & show clear rival reaction (`shock_jolt` on penalty, `smug_win` on clean)!
      if (hold.winnerId && hold.winnerId !== 'human') {
        director?.triggerRivalExpression?.(
          hold.winnerId,
          hold.pointsInTrick > 0 ? 'shock_jolt' : 'smug_win',
          1250,
        );
      }
      const isFastHearts = getTablePace(this.save) === 'fast';
      const dwellMs = isFastHearts ? 460 : Math.max(1320, scaleMsByGamePace(1420, this.save));
      await this.delay(dwellMs);
      if (!this.controller || token !== this.runToken || this.isFolioOpen) return;
    }

    const sweepMs = Math.max(220, scaleMsByGamePace(420, this.save));
    this.tableStage.triggerTrickSweepToSeat(hold.cardIds, hold.winnerCompass, sweepMs);
    if (typeof this.audioEngine.playHeartsTrickSweep === 'function') {
      void this.audioEngine.playHeartsTrickSweep(hold.winnerCompass, hold.pointsInTrick);
    } else {
      void this.audioEngine.playSeatedCardAction('sweep', hold.winnerCompass);
    }
    this.controller.clearCompletedTrickHold();
    this.renderScreen();
    // Stage 11 R2 Critic P1 Fix: Let the 4-card sweep arc finish visibly gliding to the winning monitor
    // BEFORE the next trick's lead card hits the empty felt!
    await this.delay(Math.min(460, sweepMs + 40));
    if (!this.controller || token !== this.runToken || this.isFolioOpen) return;

    // Stage 11 Rock-Steady Hearts Law: NEVER call `requestRivalBroadcastFocus` or `director.releaseCamera(300)`
    // after a Hearts trick sweep (which yanked Hearts off 3-Up Studio Monitors into oblique/isolated views on every trick!).
    // Simply update the live spotlight on the locked 3-Up Studio Monitors for the next trick leader!
    this.broadcastDirector?.clearProtectedShot();
    if (this.config.gameId === 'hearts' && getCameraIntensity(this.save) !== 'steady') {
      const nextLeadId = this.controller.isCpuTurn?.()
        ? (this.controller.getActiveCpuPlayerId?.() ?? null)
        : null;
      const nowPostSweepMs = performance.now();
      this.broadcastDirector?.clearPipReactionFeed?.();
      this.broadcastDirector?.activateStudioMonitorsForMatch?.(
        {
          gameId: 'hearts',
          activeSeatId: nextLeadId,
          emitLowerThird: false,
        },
        nowPostSweepMs,
      );
      if (director?.getShotState?.().activePreset !== 'overhead_felt_action') {
        director?.setShot?.({
          preset: 'overhead_felt_action',
          steepTableOnlyOverhead: true,
          shallowDofBokeh: false,
          blendMs: 0,
          holdMs: 0,
        });
      }
      this.syncDirectorMultiFeeds(nowPostSweepMs);
      this.syncBodyCameraPresetDataset(this.controller.getVisualState?.() ?? null);
      this.renderBroadcastHud();
    } else if (this.controller.isCpuTurn?.() && !this.broadcastDirector?.tableCam.getSnapshot().active) {
      const nextLeadId = this.controller.getActiveCpuPlayerId?.();
      const nextLeadCompass = this.resolveActiveCpuCompass();
      if (nextLeadId && this.broadcastDirector) {
        const preCut = this.broadcastDirector.requestRivalBroadcastFocus(
          {
            gameId: this.config.gameId,
            focusSeatOrId: nextLeadId,
            seatCompass: nextLeadCompass,
            isDramatic: true,
            isThinkingFocus: true,
            blendMs: 320,
            holdMs: 1350,
          },
          performance.now(),
        );
        if (preCut.accepted && preCut.shotRequest) {
          director?.setShot(preCut.shotRequest);
        }
      }
    } else if (!this.controller.isCpuTurn?.() && !this.broadcastDirector?.tableCam.getSnapshot().active) {
      director?.releaseCamera?.(300);
    }
    this.syncBodyCameraPresetDataset(this.controller.getVisualState?.() ?? null);

    await this.delay(Math.max(140, scaleMsByGamePace(220, this.save)));
    if (!this.controller || token !== this.runToken || this.isFolioOpen) return;
  }

  private async resolveWarTieStageIfNeeded(
    res: StepExecutionResult,
    token: number,
  ): Promise<void> {
    const initial = res.warTieStage;
    if (!initial || !initial.active || !this.controller) return;
    const director = this.tableStage.getDirectorApi?.();

    const isZeroBurnImmediateWar = Boolean(
      initial.stage === 'awaiting_champion' &&
        initial.interactiveStepByStep &&
        (initial.warRequiredBurnCount ?? 0) === 0,
    );
    if (initial.stage === 'tie_clash' || isZeroBurnImmediateWar) {
      this.broadcastDirector?.setTension(0.86, 360);
      const nowMs = performance.now();
      const isDoubleWar = (initial.warDepth ?? 1) >= 2;
      // On Double War, the player just flipped their Champion card and tied again — fire flip impact!
      if (isDoubleWar && nowMs - this.lastWarChampionFlipAudioMs > 450) {
        this.lastWarChampionFlipAudioMs = nowMs;
        void this.audioEngine.playWarEscalationStep('flip', Math.max(1, (initial.warDepth ?? 2) - 1));
      }
      // Stage 12 Producer Live P0 Camera Whiplash Fix (`[S12-WAR-02]`):
      // Keep Classic War 100% rock-steady on straight-on `iso_actor_0deg (preserveFeltContext: true)`
      // during `I-DECLARE-WAR!` ties — ZERO jarring macro-zooms or 2.5x forehead crops!
      void this.audioEngine.playWarAction?.('war_tie_depth', { warDepth: Math.max(1, initial.warDepth ?? 1) });
      const tieRival = this.controller.getVisualState?.()?.rivals?.[0];
      if (tieRival?.playerId) {
        director?.triggerRivalExpression?.(tieRival.playerId, 'shock_jolt', 1800);
      }

      // Interactive Step-by-Step War Laying (`1... 2... 3... FLIP!`):
      // Do NOT auto-advance burn cards on a timer — each player tap lays 1 face-down burn step!
      // [Stage 7 BUG-LEAD-11 / BUG-S7-WAR-01] Suppress duplicate `⚔ WAR!` Broadcast chyron here:
      // ParlorTableChrome's primary Action Statement (`WAR ON KINGS!`) + deck prompt (`Lay Burn 1/3`)
      // already announce the tie cleanly without burying the tied `K♣ K♦` cards under double banners!
      if (initial.interactiveStepByStep) {
        this.renderScreen();
        if (token === this.runToken) {
          this.isResolving = false;
        }
        return;
      }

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
        const stepMs = Math.max(260, scaleMsByGamePace(cur.recommendedStepMs || 300, this.save));
        await this.delay(stepMs);
        if (!this.controller || token !== this.runToken || this.isFolioOpen) return;

        const next = this.controller.advanceWarTieStage();
        if (next && next.stage !== 'awaiting_champion') {
          const stepNum = Math.min(3, Math.max(1, next.stepIndex || safety)) as 1 | 2 | 3;
          director?.triggerCameraMicroJolt?.(2.5 + stepNum * 0.85, 105);
          this.broadcastDirector?.showChyron(
            {
              badge: `⚔ WAR • ${stepNum}...`,
              detail: stepNum === 3 ? 'Deciding card next!' : 'Stakes down on the felt',
              tone: 'gold',
              priority: 'P0',
              durationMs: 700,
            },
            performance.now(),
          );
          void this.audioEngine.playWarEscalationStep(stepNum, Math.max(1, next.warDepth || 1));
        } else if (next && next.stage === 'awaiting_champion') {
          this.broadcastDirector?.showChyron(
            {
              badge: '⚔ FLIP FOR WAR!',
              detail: 'Reveal the deciding champion card',
              tone: 'crimson',
              priority: 'P0',
              durationMs: 1100,
            },
            performance.now(),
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

    if (initial.stage === 'war_resolved') {
      const isMatchEndingWar = this.controller.isRoundOrMatchOver();
      this.isResolving = true;
      this.broadcastDirector?.setTension(0.25, 420);
      const nowMs = performance.now();
      const visBeforeSweep = this.controller.getVisualState();
      const warDepth = Math.max(1, initial.warDepth || 1);
      // Fire ear-certified war_flip_impact.mp3 on Champion Flip resolution (avoid duplicate if wc already fired)
      if (nowMs - this.lastWarChampionFlipAudioMs > 450) {
        this.lastWarChampionFlipAudioMs = nowMs;
        void this.audioEngine.playWarEscalationStep('flip', warDepth);
      }

      const winnerCompass: SeatCompass = initial.winnerCompass ?? 'south';
      const humanWonWar = winnerCompass === 'south';

      // Stage 12 Rock-Steady War Spoils Law: Keep straight-on `iso_actor_0deg (preserveFeltContext: true)`
      // locked steady so Hank's face/reactions + outboard 1-2-3 burns + center 4th Champion cards stay 100% readable!
      const warResRival = visBeforeSweep.rivals[0];
      if (warResRival?.playerId) {
        director?.triggerRivalExpression?.(
          warResRival.playerId,
          humanWonWar ? 'shock_jolt' : 'smug_win',
          1850,
        );
      }

      const spoilsCallout = formatWarSpoilsCallout(visBeforeSweep);
      const totalWon = Math.max(
        initial.spoilsWon ?? 0,
        initial.cardIds.length,
        visBeforeSweep.warVisualState?.lastRoundPotCards.length ?? 0,
      );
      const warPaceNow = getTablePace(this.save);
      // Stage 5 `[BUG-S5-C1-08]` Fix: When War's dedicated spoils collect dock (`awaitingWarCollect` / `warFourthCardReveal`)
      // is already visible on screen, clear lower-third chyrons so `[Gus Takes 10 · Continue]` NEVER collides with a sliced chyron!
      const hasDedicatedWarCollectDock = Boolean(
        visBeforeSweep.awaitingWarCollect || visBeforeSweep.warFourthCardReveal?.awaitingSpoilsCollect,
      );
      if (hasDedicatedWarCollectDock) {
        this.broadcastDirector?.clearChyron?.();
      } else {
        const warCollectSuffix = isMatchEndingWar ? '' : ' · Tap felt to collect';
        this.broadcastDirector?.showChyron(
          {
            badge: humanWonWar ? '⚔ WAR WON!' : '⚔ WAR LOST!',
            detail: `${spoilsCallout ?? `${humanWonWar ? 'You' : initial.winnerName || 'Rival'} claim +${totalWon} cards`}${warCollectSuffix}`,
            tone: humanWonWar ? 'gold' : 'crimson',
            priority: 'P0',
            durationMs: isMatchEndingWar ? 2400 : warPaceNow === 'fast' ? 2200 : 6500,
          },
          nowMs,
        );
      }
      this.renderBroadcastHud();

      // Stage 5 `#13`: Keep won War spoils visible face-up with generous reading time (6.5s Broadcast / 9.0s Relaxed)
      // and player-paced tap-to-collect unlocked cleanly after 450ms!
      const defaultWarHoldMs =
        warPaceNow === 'fast' ? 2200 : warPaceNow === 'relaxed' ? 9000 : 6500;
      const rawHoldMs = Math.max(
        defaultWarHoldMs,
        visBeforeSweep.warVisualState?.recommendedCollectHoldMs ?? defaultWarHoldMs,
      );
      const holdMs = isMatchEndingWar ? Math.min(2200, rawHoldMs) : rawHoldMs;
      await this.awaitWarSpoilsHold(holdMs, 450, token);
      if (!this.controller || token !== this.runToken || this.isFolioOpen) return;

      // Automatic physical sweep into winner's 3D Won/Capture Pile + card_slide foley!
      const potIds =
        initial.cardIds.length > 0
          ? initial.cardIds
          : (visBeforeSweep.warVisualState?.lastRoundPotCards ?? []).map((c) => c.id);
      const sweepMs = Math.max(260, scaleMsByGamePace(440, this.save));
      if (potIds.length > 0) {
        this.tableStage.triggerTrickSweepToSeat(potIds, winnerCompass, sweepMs);
      }
      if (typeof this.audioEngine.playWarPotSweep === 'function') {
        void this.audioEngine.playWarPotSweep(Math.max(2, totalWon, potIds.length), winnerCompass);
      } else {
        void this.audioEngine.playSeatedCardAction('slide', winnerCompass);
      }
      this.controller.collectWarPotToWonPile();
      this.broadcastDirector?.clearProtectedShot();
      this.renderScreen();

      if (isMatchEndingWar) {
        if (token === this.runToken) {
          this.isResolving = false;
        }
        return;
      }

      // Stage 12 Living Rival Reaction (Zero Camera Jump): keep camera rock-steady on `iso_actor_0deg`
      // while rival holds an unmistakable >= 1,400ms shock/salty/smug expression!
      const warRival = visBeforeSweep.rivals[0];
      if (warRival?.playerId) {
        const warChoreo = visBeforeSweep.warChoreography;
        const stoleRoyals =
          (visBeforeSweep.warSpoilsReveal?.stolenFromLoserRoyals?.length ?? 0) > 0 ||
          (warChoreo?.highlightRoyals?.length ?? 0) > 0;
        director?.triggerRivalExpression?.(
          warRival.playerId,
          humanWonWar ? (stoleRoyals ? 'shock_jolt' : 'busted_groan') : 'smug_win',
          1600,
        );
      }

      await this.delay(Math.max(160, scaleMsByGamePace(240, this.save)));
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

    // 1-frame player yield + human decision latency EMA tracking
    this.notifyPlayerCameraYield();
    if (this.humanTurnStartedAtMs > 0 && !res.isPassiveDuringCpuTurn) {
      const deltaMs = performance.now() - this.humanTurnStartedAtMs;
      this.controller.recordHumanActionLatency(deltaMs);
      this.broadcastDirector?.recordHumanLatency(deltaMs);
      this.humanTurnStartedAtMs = 0;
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
    this.clearNormalWarSweepTimer();
    this.cancelActiveCpuLoopAndDeliberation();
    if (this.activePopover === 'hint') {
      this.activePopover = null;
    }
    this.stagedHandCard = null;
    this.hoveredHandCard = null;
    this.ephemeralTableFeedback = null;
    this.clearCrazyEightsLegalCardGlint();
    this.tableStage.clearStagedHandCard();
    this.tableStage.setDiegeticCoachHint(null);
    if (!res.isPassiveDuringCpuTurn) {
      // [BUG-018] Advance broadcast banter turn counter on human turns too (critical for Classic War
      // where simultaneous flips never enter `driveCpuTurnsIfNeeded`, otherwise P2 banter freezes at turn 0!).
      this.broadcastDirector?.banterQueue.advanceTurn();
    }
    this.playStepAudioAndFlight(res, 'south');
    this.dispatchDirectorBeats(res.directorBeats);
    // Beat 2 (YOU Lay a Card): smooth seated glance down at your landing card + honor FULL postHumanSettleMs (>= 420ms)
    // BEFORE allowing TableStage or the next AI turn to swing away from the felt!
    // Covers ALL unified human play commits (drag-release, tap, double-tap, primary CTA, War flip, Gin knock, Go Fish slam, Old Maid pairs)!
    const humanLaidCard = Boolean(
      (res.flights &&
        res.flights.length > 0 &&
        res.flights.some(
          (f) =>
            f.from === 'human' ||
            (f.from as string) === 'south' ||
            f.to === 'discard' ||
            f.to === 'meld_left' ||
            f.to === 'meld_right' ||
            (typeof f.to === 'object' && f.to !== null && 'centerCardId' in f.to),
        )) ||
        (res.flight &&
          (res.flight.from === 'human' ||
            (res.flight.from as string) === 'south' ||
            res.flight.to === 'discard' ||
            res.flight.to === 'meld_left' ||
            res.flight.to === 'meld_right')),
    );
    const visualAfterHuman = this.controller.getVisualState();
    const rawPostSettleMs = humanLaidCard
      ? Math.max(
          POST_HUMAN_LAYDOWN_SETTLE_MS,
          (res as StepExecutionResult & { recommendedPostHumanSettleMs?: number })
            .recommendedPostHumanSettleMs ??
            visualAfterHuman.postHumanSettleMs ??
            this.controller.getPostHumanLaydownSettleMs?.() ??
            POST_HUMAN_LAYDOWN_SETTLE_MS,
        )
      : 0;
    const freshHumanMicroBeat =
      visualAfterHuman.microVictoryBeat &&
      visualAfterHuman.microVictoryBeat.id !== this.lastDweltMicroVictoryId
        ? visualAfterHuman.microVictoryBeat
        : null;
    if (humanLaidCard && !res.isPassiveDuringCpuTurn) {
      // Guard TableStage.syncVisualState against rival auto-pan during the ENTIRE >= 420ms post-human settle beat!
      this.humanLaydownSettleUntilMs = performance.now() + rawPostSettleMs;
      this.lastHumanLaidCardBeforeCpu = true;
      const stageExt = this.getTableStageExt();
      if (typeof stageExt.triggerPlayerLaydownFollow === 'function') {
        stageExt.triggerPlayerLaydownFollow(rawPostSettleMs);
      } else {
        this.tableStage.getDirectorApi?.()?.triggerPlayerLaydownFollow?.(rawPostSettleMs);
      }
      stageExt.setBystanderWatchTarget?.({ seatId: 'human', eventKind: 'card_landed' });
      // Hold Hero Table (`eye_level`) framing cleanly during the full >= 420ms settle beat:
      // Release any prior rival cutaway shot instead of forcing `preset: 'seated'` (which would yank Portrait FOV 46 -> 60 deg!),
      // while `humanLaydownSettleUntilMs` keeps `rivals[].isActiveTurn` masked false so TableStage never auto-pans at t=0ms!
      const tcActiveNow = Boolean(this.broadcastDirector?.tableCam.getSnapshot().active);
      const directorForSettle = this.tableStage.getDirectorApi?.();
      const activeShotPreset = directorForSettle?.getShotState?.().activePreset;
      if (
        !this.controller.isRoundOrMatchOver() &&
        !res.completedTrickHold &&
        !res.warTieStage?.active &&
        !tcActiveNow &&
        !freshHumanMicroBeat &&
        !visualAfterHuman.warChoreography &&
        directorForSettle?.getShotState?.().isDirectorOwned &&
        activeShotPreset !== 'table_cam' &&
        activeShotPreset !== 'macro_felt' &&
        activeShotPreset !== 'iso_actor_0deg' &&
        activeShotPreset !== 'overhead_felt_action' &&
        activeShotPreset !== 'close_up_rival' &&
        activeShotPreset !== 'showdown_overhead' &&
        activeShotPreset !== 'table_showcase_overhead' &&
        activeShotPreset !== 'overhead_set_showcase' &&
        !isAnySplitPreset(activeShotPreset) &&
        activeShotPreset !== 'player_ots' &&
        activeShotPreset !== 'side_duel_angle' &&
        activeShotPreset !== 'master_establishing' &&
        !(activeShotPreset === 'classic_seated' && getCameraIntensity(this.save) === 'steady') &&
        !this.broadcastDirector?.hasActiveProtectedShot(performance.now())
      ) {
        directorForSettle.releaseCamera(140);
      }
    } else {
      this.humanLaydownSettleUntilMs = 0;
      this.lastHumanLaidCardBeforeCpu = false;
    }
    const heartsReceivedIds =
      this.config.gameId === 'hearts'
        ? (visualAfterHuman.heartsHud?.receivedPassCardIds ?? [])
        : [];
    const isHeartsPassReveal = Boolean(
      this.config.gameId === 'hearts' &&
        (visualAfterHuman.activeSpotlightReveal?.kickerLabel?.toUpperCase().startsWith('PASSED FROM') ||
          (heartsReceivedIds.length > 0 && Boolean(res.flights?.some((f) => f.to === 'human')))),
    );
    if (isHeartsPassReveal && heartsReceivedIds.length > 0) {
      const passDirRaw =
        visualAfterHuman.heartsHud?.passDirection ??
        ((visualAfterHuman.diegeticPrompt ?? '').match(/\b(left|right|across)\b/i)?.[1]?.toLowerCase() as
          | 'left'
          | 'right'
          | 'across'
          | undefined) ??
        'left';
      if (passDirRaw === 'left' || passDirRaw === 'right' || passDirRaw === 'across') {
        void this.audioEngine.playHeartsPassExchange?.(passDirRaw);
      }
      const receivedCardLabels = heartsReceivedIds
        .map((cid) => visualAfterHuman.humanHand.find((h) => h.card.id === cid)?.card)
        .filter((c): c is Card => Boolean(c))
        .map((c) => formatShortCardChip(c));
      const fromName = visualAfterHuman.heartsHud?.receivedFromName ?? 'Neighbor';
      this.tableStage.getDirectorApi?.()?.highlightRecentCardIds?.(heartsReceivedIds, {
        durationMs: 2500,
        tone: 'gold',
      });
      if (receivedCardLabels.length > 0) {
        // Stage 11 R2 `[S11R2-H-01]`: Let the outgoing 3-card fan leave & incoming 3 cards land (~560ms)
        // BEFORE flashing `FROM <Name>` so it never spoils or covers the outgoing Pass-3 fan mid-flight!
        const passChyronToken = token;
        const passRevealDelayMs = Math.max(220, scaleMsByGamePace(560, this.save));
        setTimeout(() => {
          if (passChyronToken !== this.runToken || this.mode !== 'table' || this.isFolioOpen) return;
          this.broadcastDirector?.showChyron(
            {
              badge: `FROM ${fromName.toUpperCase()}`,
              detail: `Received ${receivedCardLabels.join(' · ')}`,
              tone: 'gold',
              priority: 'P1',
              durationMs: 1120,
            },
            performance.now(),
          );
          this.renderBroadcastHud();
        }, passRevealDelayMs);
      }
    }
    const isHumanGoFishPondDraw = Boolean(
      this.config.gameId === 'go_fish' &&
        (res.flights?.some((f) => f.to === 'human' && f.from === 'pond') ||
          res.flight?.to === 'human' ||
          res.audioEvents?.includes('pond_splash')),
    );
    const willPreCpuDwell =
      !this.controller.isRoundOrMatchOver() &&
      !res.completedTrickHold &&
      !res.warTieStage?.active &&
      (isHeartsPassReveal ||
        (isHumanGoFishPondDraw && this.controller.isCpuTurn()) ||
        Boolean(
          ((res.recommendedDwellMs &&
            ((res.flights && res.flights.length > 0) || Boolean(res.flight))) ||
            rawPostSettleMs > 0 ||
            Boolean(freshHumanMicroBeat)) &&
            this.controller.isCpuTurn(),
        ));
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
      } else if (
        visualAfterHuman.gameId === 'classic_war' &&
        visualAfterHuman.warVisualState?.collectPending &&
        !visualAfterHuman.warVisualState.lastRoundWasWar &&
        !this.controller.isRoundOrMatchOver()
      ) {
        // Automatic physical winner sweep after a ~850ms skirmish read pause
        // (center felt clears cleanly BEFORE the player's next tap!).
        this.armNormalWarWinnerSweep(visualAfterHuman, token);
      }

      if (this.controller.isRoundOrMatchOver()) {
        this.isResolving = true;
        const fastBjVis =
          this.config.gameId === 'blackjack' ? this.controller.getVisualState() : null;
        const isFastBjRebet = Boolean(
          fastBjVis?.blackjackHud &&
            fastBjVis.blackjackHud.phase === 'hand_over' &&
            fastBjVis.blackjackHud.canRebetAndDeal &&
            !fastBjVis.blackjackHud.canRebuy &&
            !this.controller.isMatchOver(),
        );
        const isBjDealerBust = Boolean(
          isFastBjRebet && /\bbust\b/i.test(fastBjVis?.blackjackHud?.dealerTotalLabel ?? ''),
        );
        await this.delay(
          isFastBjRebet
            ? isBjDealerBust
              ? 360
              : 420
            : scaleMsByGamePace(620, this.save),
        );
        if (token !== this.runToken) return;
        this.isResolving = false;
        if (!this.isFolioOpen && this.controller?.isRoundOrMatchOver()) {
          // [Stage 7.5 P0 Blackjack]: For routine non-match-over Blackjack hands (`canRebetAndDeal && !canRebuy`),
          // ALWAYS settle directly on the live table across ALL camera modes instead of slamming Broadcast's
          // full-screen `RIVAL WINS` Showdown modal over `New Bet / 2× Rebet / Rebet & Deal`!
          if (!this.handleBlackjackFastOnTableSettlement()) {
            this.openPostHandCeremony();
          }
        }
        return;
      }

      if (
        willPreCpuDwell &&
        (isHeartsPassReveal ||
          isHumanGoFishPondDraw ||
          res.recommendedDwellMs ||
          rawPostSettleMs > 0 ||
          freshHumanMicroBeat)
      ) {
        const scaledRec = res.recommendedDwellMs
          ? scaleMsByGamePace(res.recommendedDwellMs, this.save)
          : 0;
        const isFastHumanLaydown =
          getTablePace(this.save) === 'fast' || getPacePreset(this.save) === 'snappy';
        const laydownTarget = isFastHumanLaydown ? 360 : Math.max(POST_HUMAN_LAYDOWN_SETTLE_MS, 1150);
        let dwellMs = Math.min(2400, Math.max(scaledRec, rawPostSettleMs, laydownTarget));
        let floorMs = Math.min(dwellMs, isFastHumanLaydown ? 280 : Math.max(950, rawPostSettleMs));
        if (isHumanGoFishPondDraw) {
          // Stage 9 Auditor `[gf3p_pond_peel_t0 -> t450ms.png]` Fix: Give Hero >= 1,200ms uninterrupted settle
          // to actually SEE their drawn Ocean Pond card peel, land, and sort BEFORE a CPU asks!
          dwellMs = Math.max(dwellMs, isFastHumanLaydown ? 380 : 1220);
          floorMs = Math.max(floorMs, isFastHumanLaydown ? 300 : 1050);
        }
        if (isHeartsPassReveal) {
          // Stage 11 R2 `[S11-HRT-07 / S11R2-H-01]` Pass-3 Arrival Reveal: Hold >= 1,780ms (560ms flights
          // + 1,120ms `FROM <Name>` reveal + gold hand highlight) BEFORE Trick 1 leads!
          dwellMs = Math.max(dwellMs, isFastHumanLaydown ? 650 : 1780);
          floorMs = Math.max(floorMs, isFastHumanLaydown ? 480 : 1550);
        }
        if (freshHumanMicroBeat) {
          this.lastDweltMicroVictoryId = freshHumanMicroBeat.id;
          const humanPace = getPacePreset(this.save);
          const choreoHold = this.lastMicroWinChoreoHoldMs || freshHumanMicroBeat.durationMs || 1850;
          this.lastMicroWinChoreoHoldMs = 0;
          const microDwell =
            humanPace === 'snappy'
              ? Math.min(1150, Math.max(950, choreoHold))
              : Math.max(1850, Math.min(2500, choreoHold));
          dwellMs = Math.max(dwellMs, microDwell);
          floorMs = Math.min(dwellMs, humanPace === 'snappy' ? 560 : 950);
        }
        if (dwellMs > 0) {
          this.isResolving = true;
          await this.awaitCpuBeat(dwellMs, token, floorMs);
          if (token !== this.runToken || !this.controller) return;
        }
        if (isHeartsPassReveal) {
          // Stage 11 R2 Critic Catch (`step_325_shot_3`): Clear the Pass-3 `FROM <Name>` arrival banner
          // cleanly BEFORE Trick 1's `2♣`/`3♣` lands on center felt so it never touches center trick cards!
          this.broadcastDirector?.clearChyron?.();
          this.renderBroadcastHud();
        }
        this.humanLaydownSettleUntilMs = 0;
        this.isResolving = false;
      }
    } finally {
      if (token === this.runToken) {
        this.isResolving = false;
      }
    }

    if (token === this.runToken && !this.cpuLoopActive && !this.isFolioOpen && this.controller) {
      if (!this.controller.isCpuTurn()) {
        this.humanTurnStartedAtMs = performance.now();
      }
      await this.driveCpuTurnsIfNeeded(token);
    }
  }

  private dispatchDirectorBeats(beats?: DirectorGameplayBeat[]): void {
    if (!beats || beats.length === 0) return;
    const director = this.tableStage.getDirectorApi?.();
    if (!director) return;

    const visualRivals = this.controller?.getVisualState().rivals ?? [];
    const nowMs = performance.now();
    const cameraIntensity = this.save ? getCameraIntensity(this.save) : 'balanced';
    const tableCamActive = Boolean(this.broadcastDirector?.tableCam.getSnapshot().active);

    // [BUG-018] Coalesce simultaneous Human + Rival War Won-Pile refills into ONE dual toast
    // so Rival's refill chyron never silently overwrites Human's refill toast on the same round!
    const warRecycleBeats = beats.filter((b) => b.kind === 'war_recycle_won_pile');
    const humanRecycledWar = warRecycleBeats.some((b) => b.actorId === 'human');
    const rivalRecycledWar = warRecycleBeats.some((b) => b.actorId !== 'human');
    let warRecycleHandled = false;

    for (const beat of beats) {
      const resolved = resolveDirectorBeatDispatchPlan(beat, visualRivals);
      if (!resolved) continue;
      // Avoid double camera conflict when BroadcastDirector directly drives a v2.0 cutaway below
      const handledByBroadcastCamera =
        beat.kind === 'war_tie_buildup' ||
        beat.kind === 'war_burn_step' ||
        beat.kind === 'war_recycle_won_pile' ||
        beat.kind === 'crazy_draw_chain' ||
        beat.kind === 'caught_old_maid' ||
        beat.kind === 'gin_knock' ||
        beat.kind === 'undercut' ||
        beat.kind === 'hearts_queen_drop' ||
        beat.kind === 'poker_all_in_runout' ||
        beat.kind === 'poker_river_sweat' ||
        beat.kind === 'poker_bluff_caught' ||
        beat.kind === 'blackjack_dealer_peek_suspense' ||
        beat.kind === 'blackjack_natural_21' ||
        beat.kind === 'blackjack_split_spotlight' ||
        beat.kind === 'blackjack_double_down_flip' ||
        (beat.kind === 'rival_play' &&
          Boolean(beat.cards?.some((c) => c.rank === 11)) &&
          this.config?.gameId === 'crazy_eights');
      // Stage 10 + Stage 11 Rock-Steady Broadcast Guard: On rock-steady Broadcast games (`blackjack`, `gin_rummy`,
      // `poker_holdem`, `go_fish`, `hearts`, `crazy_eights`), NEVER allow legacy `DirectorVisualContract` beats
      // (`hand_showdown_start` -> `showdown_overhead`, `dramatic_low`, `close_up_rival`) to hijack `TableStage`!
      const isRockSteadyBroadcastGame =
        this.config?.gameId === 'blackjack' ||
        this.config?.gameId === 'gin_rummy' ||
        this.config?.gameId === 'poker_holdem' ||
        this.config?.gameId === 'go_fish' ||
        this.config?.gameId === 'hearts' ||
        this.config?.gameId === 'crazy_eights' ||
        this.config?.gameId === 'old_maid' ||
        this.config?.gameId === 'classic_war';
      resolved.beatPayload.allowCameraCue =
        !isRockSteadyBroadcastGame &&
        !handledByBroadcastCamera &&
        cameraIntensity !== 'steady' &&
        !tableCamActive;
      director.dispatchBeat(resolved.beatPayload);
      for (const pe of resolved.postExpressions) {
        director.triggerRivalExpression(pe.target, pe.expr, pe.ms);
      }
      for (const pa of resolved.postActions) {
        director.triggerRivalAction?.(pa.target, pa.action, pa.ms);
      }

      // Parallel bystander reactions carried on beat
      if (beat.bystanderReactions && beat.bystanderReactions.length > 0) {
        for (const br of beat.bystanderReactions) {
          director.triggerBystanderReaction?.(
            br.seatId,
            mapBystanderExprToDirector(br.expr),
            br.delayMs,
            br.durationMs,
          );
        }
      }

      // Per-game signature tactile & camera choreography
      if (beat.kind === 'seat_departed' && beat.actorId) {
        if (this.config?.gameId === 'old_maid') {
          void this.audioEngine.playOldMaidBeat?.('safe_exit', beat.actorCompass ?? 'north');
        }
        const depLabel =
          beat.label && beat.label.trim().length > 0
            ? beat.label.trim()
            : this.config?.gameId === 'poker_holdem'
              ? 'Busted out — vacated seat'
              : 'Safe out — empty hand!';
        this.broadcastDirector?.showChyron(
          {
            badge: this.config?.gameId === 'poker_holdem' ? 'OUT!' : 'SAFE!',
            detail: depLabel,
            tone: this.config?.gameId === 'poker_holdem' ? 'crimson' : 'emerald',
            priority: 'P1',
            durationMs: 1850,
          },
          nowMs,
        );
        const departedSeatId = beat.actorId;
        const departToken = this.runToken;
        setTimeout(() => {
          if (departToken !== this.runToken || this.mode !== 'table') return;
          const liveVisDep = this.controller?.getVisualState?.();
          const inPokerShowdownDep = Boolean(
            this.config?.gameId === 'poker_holdem' &&
              (Boolean(this.activeShowdownSummary) ||
                liveVisDep?.pokerHud?.street === 'showdown' ||
                liveVisDep?.phase === 'hand_over' ||
                liveVisDep?.phase === 'match_over'),
          );
          if (inPokerShowdownDep) return;
          this.tableStage.getDirectorApi?.()?.setSeatDeparted?.(departedSeatId, true);
        }, 420);
      } else if (beat.kind === 'gin_knock') {
        // Stage 10 Rock-Steady Gin Rummy: Trigger 240ms silence drop + knock wood-rap + tabletop slam
        // WITHOUT yanking into a broken cutaway before the step-by-step Knock-Off reveal!
        this.broadcastDirector?.triggerClimaxSilenceDrop?.(240);
        const ginAud = this.getAudioExt() as
          | (ReturnType<typeof this.getAudioExt> & {
              playGinKnockRap?: (isGin?: boolean, compass?: AnySeatCompass) => void;
            })
          | undefined;
        ginAud?.triggerPreClimaxSilenceDrop?.(240);
        ginAud?.playGinKnockRap?.(false, beat.actorCompass ?? 'south');
        director.triggerTabletopSlamImpulse?.(0.95);
        director.triggerCameraMicroJolt?.(4, 120);
      } else if (beat.kind === 'undercut') {
        director.triggerCameraMicroJolt?.(4.5, 130);
        // Stage 10 Rock-Steady Gin Rummy: Keep Cleo/Hector + laid melds framed steady (no jarring cutaway jump!)
      } else if (beat.kind === 'caught_old_maid') {
        director.triggerCameraMicroJolt?.(4, 120);
        void this.audioEngine.playOldMaidBeat?.('queen_caught', beat.actorCompass ?? 'north');
        const caughtSeat =
          beat.actorId && beat.actorId !== 'human' ? beat.actorId : beat.targetId;
        if (caughtSeat && caughtSeat !== 'human') {
          director.triggerRivalExpression?.(caughtSeat, 'shock_jolt', 1650);
        }
      } else if (beat.kind === 'crazy_eights_recycle') {
        this.playCrazyRecycleRiffleOnce(nowMs);
        director.triggerRiffleShuffleCut?.(450);
      } else if (beat.kind === 'war_recycle_won_pile') {
        if (warRecycleHandled) continue;
        warRecycleHandled = true;
        const recycleCompass: SeatCompass =
          humanRecycledWar && rivalRecycledWar
            ? 'south'
            : beat.actorCompass ?? (beat.actorId === 'human' ? 'south' : 'north');
        if (typeof this.audioEngine?.playWarPileRecycle === 'function') {
          void this.audioEngine.playWarPileRecycle(recycleCompass);
        } else {
          void this.audioEngine?.play?.('card_riffle');
        }
        director.triggerRiffleShuffleCut?.(380);
        const refillDetail =
          humanRecycledWar && rivalRecycledWar
            ? 'Both Won Piles Reshuffled!'
            : humanRecycledWar
              ? beat.label || 'Your Won Pile Reshuffled!'
              : beat.label || 'Won pile shuffled into draw stack';
        this.broadcastDirector?.showChyron(
          {
            badge: humanRecycledWar && rivalRecycledWar ? 'BOTH REFILLED!' : 'REFILL!',
            detail: refillDetail,
            tone: 'gold',
            priority: 'P1',
            durationMs: humanRecycledWar && rivalRecycledWar ? 2050 : 1650,
          },
          nowMs,
        );
      } else if (beat.kind === 'war_burn_step') {
        const curVis = this.controller?.getVisualState?.();
        const warDepth = Math.max(1, curVis?.warTieStage?.warDepth ?? 1);
        const reqBurns = Math.max(
          1,
          curVis?.warVisualState?.warRequiredBurnCount ??
            curVis?.warTieStage?.warRequiredBurnCount ??
            3,
        );
        const stepNum = Math.min(3, Math.max(1, beat.stepIndex ?? 1)) as 1 | 2 | 3;
        void this.audioEngine?.playWarEscalationStep?.(stepNum, warDepth);
        director.triggerCameraMicroJolt?.(2.2 + stepNum * 0.65, 105);
        const readyToFlip = stepNum >= reqBurns;
        this.broadcastDirector?.showChyron(
          {
            badge: readyToFlip ? '⚔ FLIP WAR!' : `⚔ BURN ${stepNum}/${reqBurns}`,
            detail: readyToFlip
              ? 'Tap deck to flip champion!'
              : `Tap deck — Lay Burn ${stepNum + 1}/${reqBurns}`,
            tone: readyToFlip ? 'crimson' : 'gold',
            priority: 'P0',
            durationMs: readyToFlip ? 2200 : 1650,
          },
          nowMs,
        );
      } else if (
        beat.kind === 'crazy_draw_chain' ||
        (beat.kind === 'rival_play' &&
          beat.cards?.some((c) => c.rank === 11 || c.rank === 12) &&
          this.config?.gameId === 'crazy_eights')
      ) {
        // Stage 11 R2 Rock-Steady Crazy Eights Law: Keep Studio Monitors / 2P 0° iso 100% locked across
        // Action Club +2/+4/+6 Draw-Two stacks, Queen Skips, & Jack Reverses — fire bespoke acoustic & tactile cues!
        const c8Compass = beat.actorCompass ?? 'north';
        const isDrawChain = beat.kind === 'crazy_draw_chain';
        const isQueenSkip = !isDrawChain && Boolean(beat.cards?.some((c) => c.rank === 12));
        const isJackReverse = !isDrawChain && Boolean(beat.cards?.some((c) => c.rank === 11));
        if (nowMs - this.lastCrazyActionAudioMs >= 160) {
          this.lastCrazyActionAudioMs = nowMs;
          if (isDrawChain) {
            void this.audioEngine.playCrazyEightsAction?.('draw_stack', c8Compass, {
              stackCount: Math.max(2, beat.pointsDelta ?? 2),
            });
          } else if (isQueenSkip) {
            void this.audioEngine.playCrazyEightsAction?.('skip_tap', c8Compass);
          } else if (isJackReverse) {
            void this.audioEngine.playCrazyEightsAction?.('reverse_spin', c8Compass);
          } else {
            void this.audioEngine.playCrazyEightsAction?.('play_match', c8Compass);
          }
        }
        if ((beat.pointsDelta ?? 0) >= 4) {
          director.triggerCameraMicroJolt?.(4.5, 130);
          director.triggerTabletopSlamImpulse?.(0.88);
        } else if (isJackReverse) {
          director.triggerTabletopSlamImpulse?.(0.42);
        }
        if (beat.targetId && beat.targetId !== 'human') {
          director.triggerRivalExpression?.(beat.targetId, 'shock_jolt', 1500);
        }
        director.triggerImpactMicroJuice?.('wild_eight');
      } else if (
        beat.kind === 'crazy_eights_one_card_alert' ||
        beat.kind === 'gofish_hook_armed' ||
        beat.kind === 'hearts_queen_danger'
      ) {
        this.broadcastDirector?.setTension(0.72, 380);
        if (beat.kind === 'crazy_eights_one_card_alert') {
          void this.audioEngine.playLastCardAlert?.(beat.actorCompass ?? 'north');
        }
      } else if (beat.kind === 'gofish_caught_on_line') {
        this.playGoFishCaughtOnTheLineChimeOnce(nowMs);
        this.broadcastDirector?.showChyron(
          {
            badge: 'CAUGHT!',
            detail: 'On the Line!',
            tone: 'gold',
            priority: 'P0',
            durationMs: 2400,
          },
          nowMs,
        );
        const robbedSeat =
          beat.targetId && beat.targetId !== 'human' ? beat.targetId : beat.actorId;
        if (robbedSeat && robbedSeat !== 'human') {
          this.triggerRivalReactionCutaway(robbedSeat, 'shock', {
            priority: 'P0',
            holdMs: 760,
            blendMs: 220,
          });
        }
      } else if (beat.kind === 'hearts_moon_watch') {
        this.broadcastDirector?.setTension(0.86, 450);
        void this.audioEngine.playLastCardAlert?.(beat.actorCompass ?? 'north');
        const mood = {
          tensionVignette: 0.28,
          spotlightFocus: 1.32,
          rainIntensity: 1.35,
          hearthFlare: 1.25,
          durationMs: 1200,
        };
        director.setAtmosphereMood?.(mood);
        this.broadcastDirector?.syncAtmosphere(mood);
        this.scheduleAtmosphereMoodReset(1200);
      } else if (beat.kind === 'war_tie_buildup') {
        this.broadcastDirector?.setTension(0.86, 360);
        const dec = this.broadcastDirector?.requestMacroCardShowcase(
          {
            reason: 'war_tie_stakes',
            gameId: 'classic_war',
            durationMs: 1550,
            blendMs: 420,
            fov: 46,
          },
          nowMs,
        );
        if (dec?.accepted && dec.shotRequest) {
          director.setShot?.(dec.shotRequest);
        }
      } else if (beat.kind === 'war_spoils_reveal') {
        director.triggerCameraMicroJolt?.(3.2, 110);
      } else if (beat.kind === 'hearts_queen_drop') {
        this.triggerHeartsQueenOfSpadesShockBeat(beat.actorId, nowMs, beat.targetId);
      } else if (
        beat.kind === 'poker_all_in_runout' ||
        beat.kind === 'poker_river_sweat' ||
        beat.kind === 'poker_bluff_caught'
      ) {
        const curVis = this.controller?.getVisualState?.();
        const pHud = curVis?.pokerHud;
        const potAmount = pHud?.potSize ?? curVis?.pokerBroadcastSnapshot?.potChips;
        const primaryRival =
          (beat.actorId && beat.actorId !== 'human' ? beat.actorId : undefined) ??
          (beat.targetId && beat.targetId !== 'human' ? beat.targetId : undefined) ??
          visualRivals[0]?.playerId;
        const isAiVsAi = Boolean(
          beat.kind === 'poker_all_in_runout' &&
            beat.actorId &&
            beat.actorId !== 'human' &&
            beat.targetId &&
            beat.targetId !== 'human' &&
            beat.actorId !== beat.targetId,
        );
        const actorSeatSnap = pHud?.seatStacks?.find((s) => s.seatId === beat.actorId);
        const targetSeatSnap = pHud?.seatStacks?.find((s) => s.seatId === beat.targetId);
        const formatSplitSeatTag = (
          snap: typeof actorSeatSnap,
          fallbackVerb: string,
        ): string | undefined => {
          if (!snap) return undefined;
          const verb = snap.allIn ? 'ALL-IN' : snap.lastActionTag ?? fallbackVerb;
          const rawAmt =
            typeof snap.lastActionAmount === 'number' && snap.lastActionAmount > 0
              ? snap.lastActionAmount
              : typeof snap.streetBet === 'number' && snap.streetBet > 0
                ? snap.streetBet
                : 0;
          const amtTxt =
            rawAmt > 0 && !verb.includes('$')
              ? ` $${Math.round(rawAmt).toLocaleString('en-US')}`
              : '';
          return `${snap.name.toUpperCase()} • ${verb}${amtTxt}`;
        };
        const primaryTag = formatSplitSeatTag(actorSeatSnap, 'BET');
        const secondaryTag = formatSplitSeatTag(targetSeatSnap, 'CALL');
        // [BUG-076] `poker_all_in_runout` beats are ALWAYS called All-In board runouts -> pass `isCalledAllInRunout: true`
        // & `isAllInClimax: true` so BroadcastDirector locks `rival_vs_felt` (Pane A = rival face, Pane B = 5-card Board + ESPN Equity Strip)!
        const isCalledAllInRunout = beat.kind === 'poker_all_in_runout';
        if (isCalledAllInRunout) {
          this.getAudioExt().triggerPreClimaxSilenceDrop?.(250);
        }
        // Stage 9 Rock-Steady Hold'em Law (`[BUG-S9A-06]`): On multi-rival Hold'em (`>= 2` rivals, 4P/6-Max),
        // NEVER tear down Studio Monitors or trigger `split_screen_duel` for non-All-In beats
        // (`poker_river_sweat`, `poker_bluff_caught`, or big non-All-In calls like `$800`!).
        // Reserve Plate 05 Split-Screen strictly for TRUE called All-In runouts (`isCalledAllInRunout || pHud?.isAllInRunout`)!
        const isMultiRivalNonAllInPokerBeat = Boolean(
          (curVis?.rivals.length ?? 0) >= 2 &&
            !isCalledAllInRunout &&
            !pHud?.isAllInRunout,
        );
        if (isMultiRivalNonAllInPokerBeat) {
          director.triggerCameraMicroJolt?.(0.012, 140);
          return;
        }
        const pokerChoreo = this.broadcastDirector?.requestPokerStreetBeat?.(
          {
            beat:
              beat.kind === 'poker_bluff_caught'
                ? 'bluff_caught'
                : beat.kind === 'poker_river_sweat'
                  ? 'river_sweat'
                  : isAiVsAi
                    ? 'ai_vs_ai_allin'
                    : 'hero_allin',
            actorId: beat.actorId,
            victimId: beat.targetId,
            focusSeatOrId: primaryRival,
            secondaryFocusSeatOrId: isAiVsAi ? beat.targetId : undefined,
            potAmount,
            primaryTag,
            secondaryTag,
            isCalledAllInRunout,
            isAllInClimax:
              beat.kind === 'poker_all_in_runout' ? true : Boolean(pHud?.isAllInRunout),
            interactiveSweat:
              beat.kind === 'poker_river_sweat' ? Boolean(pHud?.riverSweatPending) : undefined,
          },
          nowMs,
        );
        if (pokerChoreo?.allInThreeBeatTimings) {
          void this.audioEngine.playAllInThreeBeatDrop?.(
            actorSeatSnap?.compass ?? 'south',
          );
        }
        if (pokerChoreo?.decision.accepted && pokerChoreo.decision.shotRequest) {
          director.setShot?.(pokerChoreo.decision.shotRequest);
          this.syncBodyCameraPresetDataset(curVis ?? null);
        }
        if (pokerChoreo) {
          director.triggerCameraMicroJolt?.(
            pokerChoreo.microJoltPx,
            pokerChoreo.timing.hitstopMs,
          );
          director.triggerTabletopSlamImpulse?.(pokerChoreo.slamImpulse01);
        }
      } else if (
        beat.kind === 'blackjack_dealer_peek_suspense' ||
        beat.kind === 'blackjack_natural_21' ||
        beat.kind === 'blackjack_split_spotlight' ||
        beat.kind === 'blackjack_double_down_flip'
      ) {
        const curVis = this.controller?.getVisualState?.();
        const bjHudNow = curVis?.blackjackHud;
        const bjChoreo = this.broadcastDirector?.requestBlackjackBeat?.(
          {
            beat:
              beat.kind === 'blackjack_dealer_peek_suspense'
                ? 'dealer_peek'
                : beat.kind === 'blackjack_natural_21'
                  ? 'natural_21'
                  : beat.kind === 'blackjack_split_spotlight'
                    ? 'split_spotlight'
                    : 'double_down',
            dealerSeatOrId: 'dealer',
            handIndex: bjHudNow ? bjHudNow.activeSplitHandIndex + 1 : undefined,
            totalHands: bjHudNow?.playerHandTotals.length,
            payoutText: beat.label,
            interactivePeel:
              beat.kind === 'blackjack_double_down_flip'
                ? Boolean(bjHudNow?.doubleDownSqueezePending || bjHudNow?.canPeelDoubleDown)
                : undefined,
          },
          nowMs,
        );
        // Stage 10 Rock-Steady Blackjack Law (kills 23-flip `split_screen_duel`/`card_laydown_overhead` strobe!):
        // Keep straight-on 0° Dealer + Felt (1P) OR 0° Studio Monitors + Overhead Felt (2P/3P/4P) 100% LOCKED
        // across dealer_peek, split_spotlight, double_down, and natural_21! Fire tactile impulse + silence drop only.
        if (
          beat.kind === 'blackjack_natural_21' ||
          beat.kind === 'blackjack_double_down_flip' ||
          beat.kind === 'blackjack_dealer_peek_suspense'
        ) {
          this.getAudioExt()?.triggerPreClimaxSilenceDrop?.(250);
        }
        if (bjChoreo) {
          director.triggerCameraMicroJolt?.(bjChoreo.microJoltPx, bjChoreo.timing.hitstopMs);
          director.triggerTabletopSlamImpulse?.(bjChoreo.slamImpulse01);
        }
      }
    }
  }

  /** Audio Director Bug #1: Single authoritative Hearts Q♠ shock sting routed to actual victim seat. */
  private fireHeartsQSpadeStingOnce(victimCompass: SeatCompass): void {
    if (this.qSpadeStingFiredThisHand) return;
    this.qSpadeStingFiredThisHand = true;
    void this.audioEngine?.playMicroWinCelebration?.('qspade', { seatCompass: victimCompass });
  }

  /** Producer Mandate: Pure crisp card-slide on Go Fish catches (ZERO musical harp/chime riffs!). */
  private playGoFishCaughtOnTheLineChimeOnce(nowMs: number): void {
    if (nowMs - this.lastGoFishCaughtChimeMs < 1200) return;
    this.lastGoFishCaughtChimeMs = nowMs;
    void this.audioEngine?.play?.('card_slide', { gain: 0.56 });
  }

  /** Audio Director Bug #5: Deduplicated riffle audio paired with Crazy Eights stock recycle visuals. */
  private playCrazyRecycleRiffleOnce(nowMs: number): void {
    if (nowMs - this.lastCrazyRecycleAudioMs < 600) return;
    this.lastCrazyRecycleAudioMs = nowMs;
    if (typeof this.audioEngine?.playCrazyEightsAction === 'function') {
      void this.audioEngine.playCrazyEightsAction('stock_recycle');
    } else {
      void this.audioEngine?.play?.('card_riffle');
    }
  }

  /**
   * Pass O #1 + Phase 2 Broadcast Hook #1 + Audio Bug #1:
   * Unmistakable 4P Hearts Queen of Spades Shock Beat (`Q♠ DROPPED! (+13)`):
   * Fires ONCE per hand via authoritative `requestMicroWinChoreography` + single `'qspade'` sting
   * routed to the actual victim seat!
   */
  private triggerHeartsQueenOfSpadesShockBeat(
    actorId: string | undefined,
    nowMs: number,
    victimId?: string,
  ): void {
    if (this.config?.gameId !== 'hearts') return;
    const vis = this.controller?.getVisualState?.();
    // NEVER false-fire `Q♠ DROPPED!` during Hearts 3-card pass before Trick 1!
    if (vis?.phase === 'passing_cards') return;
    if (this.qSpadeShockFiredThisHand) return;
    this.qSpadeShockFiredThisHand = true;
    const resolvedVictimId =
      victimId ??
      (vis?.microVictoryBeat && 'victimId' in vis.microVictoryBeat
        ? vis.microVictoryBeat.victimId
        : undefined);
    const victimCompass: SeatCompass = vis
      ? this.resolveCompassForSeatId(vis, resolvedVictimId ?? actorId)
      : 'north';

    const director = this.tableStage?.getDirectorApi?.();
    const qChoreo = this.broadcastDirector?.requestMicroWinChoreography(
      {
        reason: 'hearts_qspade',
        gameId: 'hearts',
        actorId,
        victimId: resolvedVictimId,
        focusSeatOrId: actorId,
        seatCompass: victimCompass,
        durationMs: 1850,
        suitAccent: 'spades',
        chyronBadge: 'Q♠ DROPPED!',
        chyronDetail: '+13 penalty on the felt',
      },
      nowMs,
    );
    director?.triggerCameraMicroJolt?.(
      qChoreo?.microJoltPx ?? 5.5,
      qChoreo?.timing.hitstopMs ?? 140,
    );
    if (qChoreo) {
      director?.triggerTabletopSlamImpulse?.(qChoreo.slamImpulse01);
      this.lastMicroWinChoreoHoldMs = Math.max(
        qChoreo.timing.totalHoldMs,
        qChoreo.decision.shotRequest?.holdMs ?? 0,
      );
    }
    // Stage 11 Rock-Steady 4P Hearts Law: Keep 3-Up Studio Monitors + Overhead Felt locked on Q♠ Shock
    // (fire 200ms pre-climax silence drop + rebuilt Q♠ acoustic sting + all 3 live monitor reactions — zero camera teardown!).
    this.broadcastDirector?.triggerClimaxSilenceDrop?.(200);
    this.getAudioExt()?.triggerPreClimaxSilenceDrop?.(200);
    this.fireHeartsQSpadeStingOnce(victimCompass);
    director?.setAtmosphereMood?.({
      tensionVignette: 0.34,
      spotlightFocus: 1.42,
    });
    this.scheduleAtmosphereMoodReset(1200);
    for (const rv of vis?.rivals ?? []) {
      const expr = rv.playerId === actorId ? 'smug_win' : 'shock_jolt';
      director?.triggerRivalExpression?.(rv.playerId, expr, 1500);
      director?.triggerBystanderReaction?.(rv.playerId, expr, 80, 1400);
    }
    this.renderBroadcastHud();
  }

  private syncBroadcastVisualTelemetry(visual: TableSceneVisualState): void {
    const director = this.tableStage.getDirectorApi?.();
    const nowMs = performance.now();

    // 1. Crazy Eights Baize Watermark (strictly cleared outside Crazy Eights!)
    if (director?.setCrazyEightsBaizeWatermark) {
      director.setCrazyEightsBaizeWatermark(
        this.config.gameId === 'crazy_eights' ? (visual.activeWildSuit ?? null) : null,
      );
    }

    // 2. Gin Rummy / Go Fish Felt Ghost Slips
    // Stage 10E `[S10E-GP-P0-01]`: Never paint a duplicate phantom card over empty Gin Discard after
    // `gin_upcard_take` (real 3D snatch flight already carries the card straight into the player's hand!).
    if (visual.feltGhostSlip && visual.feltGhostSlip.id !== this.lastGhostSlipId) {
      this.lastGhostSlipId = visual.feltGhostSlip.id;
      if (visual.feltGhostSlip.kind !== 'gin_upcard_take') {
        director?.triggerFeltGhostSlip?.({
          card: visual.feltGhostSlip.visibleCards[0],
          label: visual.feltGhostSlip.label,
          durationMs: visual.feltGhostSlip.ttlMs,
        });
      }
    }

    // 3. Classic War Spoils Domino Burn-Card Flip + Stolen Royal Chime
    if (visual.warSpoilsReveal) {
      const ws = visual.warSpoilsReveal;
      const wsKey = `${ws.winnerId}:${ws.warDepth}:${ws.spoilsCount}:${ws.burnedCardsRevealed.map((c) => c.id).join(',')}`;
      if (wsKey !== this.lastWarSpoilsKey) {
        this.lastWarSpoilsKey = wsKey;
        const stolenIds = ws.stolenFromLoserRoyals.map((c) => c.id);
        director?.triggerWarSpoilsDominoFlip?.(ws.burnedCardsRevealed, stolenIds, 950);
        director?.triggerCameraMicroJolt?.(4, 110);
        const handledByRoyalReveal =
          visual.warChoreography?.stage === 'spoils_reveal' &&
          visual.warChoreography.winnerId === 'human' &&
          (visual.warChoreography.highlightRoyals?.length ?? 0) > 0;
        if (stolenIds.length > 0 && !handledByRoyalReveal) {
          void this.audioEngine.play('card_snap', { gain: 0.58 });
        }
      }
    }

    // 4. Go Fish Staggered 130ms One-by-One Heist Peels + "Caught on the Line!" Chime
    const gfAskBeatNow = visual.northStarTelemetry?.goFishMonitor?.activeAskBeat;
    if (
      visual.gameId === 'go_fish' &&
      visual.isHumanTurn &&
      gfAskBeatNow &&
      gfAskBeatNow.outcome === 'gave_cards'
    ) {
      const gfBonusKey = `${gfAskBeatNow.askerId}:${gfAskBeatNow.targetId}:${gfAskBeatNow.rank}:${gfAskBeatNow.count ?? 0}:${visual.humanHand.length}`;
      if (gfBonusKey !== this.lastGoFishBonusResyncKey) {
        this.lastGoFishBonusResyncKey = gfBonusKey;
        const armedToken = this.runToken;
        setTimeout(() => {
          if (this.mode !== 'table' || !this.controller || armedToken !== this.runToken || this.isFolioOpen) return;
          if (!this.controller.getVisualState().isHumanTurn) return;
          this.renderScreen();
        }, 2450);
      }
    }
    if (visual.goFishHandoverBeat) {
      const hb = visual.goFishHandoverBeat;
      const hbKey = `${hb.askerId}:${hb.targetId}:${hb.rank}:${hb.cards.map((c) => c.id).join(',')}:${hb.caughtOnTheLine}`;
      if (hbKey !== this.lastGoFishHandoverKey) {
        this.lastGoFishHandoverKey = hbKey;
        const stepMs = Math.max(80, hb.staggerMs || 130);
        const targetCompassForHit = this.resolveCompassForSeatId(visual, hb.targetId);
        const askerCompassForHit = this.resolveCompassForSeatId(visual, hb.askerId);
        const goFishAudioExt = this.getAudioExt();
        if (!this.deferGoFishBeat2Audio) {
          if (typeof goFishAudioExt.playGoFishBeat === 'function') {
            void goFishAudioExt.playGoFishBeat(
              'hit',
              targetCompassForHit,
              hb.cards.length,
              askerCompassForHit,
            );
          } else {
            const hitAudioToken = this.runToken;
            hb.cards.forEach((_card, idx) => {
              setTimeout(() => {
                if (this.mode !== 'table' || hitAudioToken !== this.runToken || this.isFolioOpen) return;
                void this.audioEngine.play('card_slide', {
                  gain: 0.72 + Math.min(0.22, idx * 0.08),
                  pitchJitter: 0.04 + idx * 0.05,
                });
              }, idx * stepMs);
            });
          }
        }
        if (hb.caughtOnTheLine) {
          this.playGoFishCaughtOnTheLineChimeOnce(nowMs);
          this.broadcastDirector?.showChyron(
            {
              badge: 'CAUGHT!',
              detail: 'On the Line!',
              tone: 'gold',
              priority: 'P0',
              durationMs: 2400,
            },
            nowMs,
          );
        }
        // Stage 9 Rock-Steady Go Fish Law: ZERO mid-hand split-screen camera cuts on Go Fish handovers!
        // 3P stays locked on 2-Up Studio Monitors + Ocean Pond while Graphics flies stolen cards bezel-to-bezel;
        // 2P stays locked straight-on 0° on the single rival + Pond. Only 4-Card Book Slams & Showdown cut!
      }
    }

    // 5. Crazy Eights Stock Recycle Riffle (Visual + Deduped Audio Bug #5)
    if (visual.crazyEightsRecycleBeat) {
      const rb = visual.crazyEightsRecycleBeat;
      const rbKey = `${rb.recycledCount}:${rb.keptTopCardId}:${rb.newStockCount}`;
      if (rbKey !== this.lastCrazyRecycleKey) {
        this.lastCrazyRecycleKey = rbKey;
        this.playCrazyRecycleRiffleOnce(nowMs);
        director?.triggerRiffleShuffleCut?.(440);
      }
    }

    // 5.45. Stage 11 R2 Crazy Eights Action Club Acoustic & Tactile Choreography (Draw +2/+4/+6, Queen Skip, Jack Reverse)
    if (visual.gameId === 'crazy_eights' && visual.crazyEightsHud?.lastActionClubBeat) {
      const acb = visual.crazyEightsHud.lastActionClubBeat;
      const acbKey = `${acb.seq ?? 0}:${acb.kind}:${acb.actorSeatId}:${acb.victimSeatId ?? ''}:${acb.stackTotal ?? 0}`;
      if (acbKey !== this.lastCrazyActionClubBeatKey) {
        this.lastCrazyActionClubBeatKey = acbKey;
        const actorCompass = this.resolveCompassForSeatId(visual, acb.actorSeatId);
        if (acb.kind === 'stock_recycle') {
          this.playCrazyRecycleRiffleOnce(nowMs);
          director?.triggerRiffleShuffleCut?.(440);
        } else if (nowMs - this.lastCrazyActionAudioMs >= 160) {
          this.lastCrazyActionAudioMs = nowMs;
          if (acb.kind === 'draw_two_stack') {
            const stackTotal = Math.max(2, acb.stackTotal ?? visual.crazyEightsHud.pendingDrawCount ?? 2);
            void this.audioEngine.playCrazyEightsAction?.('draw_stack', actorCompass, { stackCount: stackTotal });
            if (stackTotal >= 4) {
              director?.triggerCameraMicroJolt?.(4.2, 125);
              director?.triggerTabletopSlamImpulse?.(0.82);
            }
          } else if (acb.kind === 'reverse') {
            void this.audioEngine.playCrazyEightsAction?.('reverse_spin', actorCompass);
            director?.triggerTabletopSlamImpulse?.(0.42);
          } else if (acb.kind === 'skip') {
            void this.audioEngine.playCrazyEightsAction?.('skip_tap', actorCompass);
          }
        }
        if (acb.victimSeatId && acb.victimSeatId !== 'human') {
          director?.triggerRivalExpression?.(acb.victimSeatId, 'shock_jolt', 1400);
        }
      }
    }

    // 5.5. Hearts Broken Diegetic Crimson Edge Pulse + Dread Sting + Table Flash (fires ONCE on the exact break beat!)
    let heartsBrokenStingFiredThisSync = false;
    if (visual.gameId === 'hearts') {
      if (!visual.tableTracker?.heartsTracker?.heartsBroken) {
        this.lastHeartsBrokenPulseKey = '';
      } else if (visual.heartsJustBroken) {
        const breakKey = `${visual.trickLeadCard ?? ''}:${visual.trickHighCard ?? ''}:${visual.centerCards.map((c) => c.card.id).join(',')}`;
        if (breakKey !== this.lastHeartsBrokenPulseKey) {
          this.lastHeartsBrokenPulseKey = breakKey;
          heartsBrokenStingFiredThisSync = true;
          const breakerActorId =
            visual.microVictoryBeat?.kind === 'hearts_broken'
              ? visual.microVictoryBeat.actorId
              : visual.centerCards[visual.centerCards.length - 1]?.ownerId;
          const breakerName =
            breakerActorId === 'human'
              ? 'You'
              : breakerActorId
                ? (visual.rivals.find((r) => r.playerId === breakerActorId)?.name ?? null)
                : null;
          const breakerCompass: SeatCompass =
            visual.microVictoryBeat?.kind === 'hearts_broken'
              ? this.resolveCompassForSeatId(visual, visual.microVictoryBeat.actorId)
              : visual.centerCards[visual.centerCards.length - 1]?.compass ?? 'north';
          void this.audioEngine.playMicroWinCelebration('hearts_broken', {
            seatCompass: breakerCompass,
          });
          const hbChoreo = this.broadcastDirector?.requestMicroWinChoreography(
            {
              reason: 'hearts_broken',
              gameId: 'hearts',
              actorId: breakerActorId,
              seatCompass: breakerCompass,
              durationMs: 1120,
              suitAccent: 'hearts',
              chyronBadge: breakerName ? `${breakerName.toUpperCase()} BREAKS ♥` : '♥ BROKEN',
              chyronDetail: 'Hearts may now be led',
            },
            nowMs,
          );
          director?.triggerCameraMicroJolt?.(
            hbChoreo?.microJoltPx ?? 4.2,
            hbChoreo?.timing.hitstopMs ?? 130,
          );
          if (hbChoreo) {
            director?.triggerTabletopSlamImpulse?.(hbChoreo.slamImpulse01);
          }
          director?.setAtmosphereMood?.({
            tensionVignette: 0.30,
            spotlightFocus: 1.34,
            hearthFlare: 1.28,
            durationMs: 1180,
          });
          this.scheduleAtmosphereMoodReset(1180);
          // Stage 11 Rock-Steady 4P Hearts Law: Keep 3-Up Studio Monitors locked on Hearts Broken ignition!
        }
      }
      // 5.55. Stage 11 R2 Hearts Shoot-the-Moon Watch Choreography (`>= 18/26` with all rivals at 0)
      const moonSeat = visual.heartsHud?.moonWatchSeatId ?? null;
      const moonPts = visual.heartsHud?.moonWatchPts ?? 0;
      if (!moonSeat || moonPts < 18) {
        if ((visual.heartsHud?.trickNumber ?? 1) <= 1) {
          this.lastHeartsMoonWatchKey = '';
        }
      } else {
        const moonKey = `${visual.heartsHud?.handNumber ?? 1}:${moonSeat}`;
        if (moonKey !== this.lastHeartsMoonWatchKey) {
          this.lastHeartsMoonWatchKey = moonKey;
          const moonCompass = this.resolveCompassForSeatId(visual, moonSeat);
          const moonName =
            moonSeat === 'human'
              ? 'You'
              : (visual.rivals.find((r) => r.playerId === moonSeat)?.name ?? 'Rival');
          this.broadcastDirector?.setTension(0.84, 420);
          void this.audioEngine.playLastCardAlert?.(moonCompass);
          this.broadcastDirector?.showChyron(
            {
              badge: `MOON WATCH · ${moonPts}/26`,
              detail: `${moonName} chasing Shoot the Moon!`,
              tone: 'crimson',
              priority: 'P1',
              durationMs: 1850,
            },
            nowMs,
          );
          director?.setAtmosphereMood?.({
            tensionVignette: 0.28,
            spotlightFocus: 1.32,
            hearthFlare: 1.22,
            durationMs: 1350,
          });
          this.scheduleAtmosphereMoodReset(1350);
        }
      }
    }

    // 5.6. Classic War Choreography (1-2-3 Escalating Stakes -> Champion Flip -> Staggered Royal Spoils Shimmer!)
    const stageExt = this.getTableStageExt();
    if (visual.warChoreography) {
      const wc = visual.warChoreography;
      const warDepth = Math.max(
        1,
        visual.warTieStage?.warDepth ?? visual.warSpoilsReveal?.warDepth ?? 1,
      );
      const wcKey = `${wc.stage}:${warDepth}:${wc.burnTotal}:${wc.winnerId ?? ''}:${(wc.capturedCards ?? []).map((c) => c.id).join(',')}`;
      if (wcKey !== this.lastWarChoreographyKey) {
        this.lastWarChoreographyKey = wcKey;
        stageExt.setWarChoreography?.(wc);
        if (wc.stage === 'laying_stakes') {
          // Stage 12 Rock-Steady War Law: zero macro-zoom camera whips on burn steps — keep `iso_actor_0deg` tripod-steady!
          void this.audioEngine.playWarAction?.('war_tie_depth', { warDepth });
          if (!visual.warTieStage?.interactiveStepByStep) {
            const stakeCount = Math.min(3, Math.max(1, wc.burnTotal || 3));
            const armedToken = this.runToken;
            for (let i = 0; i < stakeCount; i += 1) {
              const step = (i + 1) as 1 | 2 | 3;
              setTimeout(() => {
                if (this.mode !== 'table' || armedToken !== this.runToken) return;
                void this.audioEngine.playWarEscalationStep(step, warDepth);
                director?.triggerCameraMicroJolt?.(2.2 + step * 0.65, 105);
              }, i * 240);
            }
          }
        } else if (wc.stage === 'champion_flip') {
          const isAwaitingInteractiveFlip = Boolean(
            visual.warVisualState?.awaitingChampionFlip ||
              (visual.warTieStage?.interactiveStepByStep &&
                visual.warTieStage.stage === 'awaiting_champion'),
          );
          if (!isAwaitingInteractiveFlip) {
            this.broadcastDirector?.triggerClimaxSilenceDrop?.(260);
            director?.triggerCameraMicroJolt?.(4.0, 120);
            director?.triggerTabletopSlamImpulse?.(0.92);
            this.lastWarChampionFlipAudioMs = performance.now();
            void this.audioEngine.playWarEscalationStep('flip', warDepth);
          }
        } else if (wc.stage === 'spoils_reveal') {
          const royals = wc.highlightRoyals ?? [];
          director?.triggerCameraMicroJolt?.(royals.length > 0 ? 3.5 : 2.2, 110);
          director?.triggerTabletopSlamImpulse?.(royals.length > 0 ? 0.78 : 0.45);
          if (visual.rivals[0]?.playerId) {
            director?.triggerRivalExpression?.(
              visual.rivals[0].playerId,
              wc.winnerId === 'human' ? 'shock_jolt' : 'smug_win',
              1650,
            );
          }
          if (wc.winnerId === 'human') {
            const armedToken = this.runToken;
            if (royals.length > 0) {
              const totalRoyals = royals.length;
              royals.forEach((royalCard, idx) => {
                const isAce = royalCard.rank === 14;
                if (idx === 0) {
                  void this.audioEngine.playWarSpoilsRoyalReveal(0, totalRoyals, isAce);
                } else {
                  setTimeout(() => {
                    if (this.mode !== 'table' || armedToken !== this.runToken) return;
                    void this.audioEngine.playWarSpoilsRoyalReveal(idx, totalRoyals, isAce);
                  }, idx * 145);
                }
              });
            } else {
              void this.audioEngine.play('card_snap', { gain: 0.62 });
            }
            if ((wc.capturedCards?.length ?? 0) >= 8) {
              setTimeout(() => {
                if (this.mode !== 'table' || armedToken !== this.runToken) return;
                void this.audioEngine.play('book_thump', { gain: 0.60 });
              }, Math.max(220, (royals.length || 1) * 145 + 180));
            }
          }
        }
      }
    }

    // 5.65. Emergency P0 Classic War Whiplash Fix: routine 1-card War flips stay on calm, stable Hero table framing
    //       (ZERO per-flip 40-deg vertical macro_felt camera slams — only firing rival face reaction on Royal steals!).
    const hasWarMicroBeat = Boolean(
      visual.microVictoryBeat &&
        (visual.microVictoryBeat.kind === 'war_royal_clash' ||
          visual.microVictoryBeat.kind === 'war_near_miss'),
    );
    if (
      visual.gameId === 'classic_war' &&
      visual.phase === 'playing' &&
      !visual.warTieStage?.active &&
      !visual.warChoreography &&
      !hasWarMicroBeat &&
      visual.centerCards.length >= 2
    ) {
      const faceUpClash = visual.centerCards.filter((c) => c.faceUp);
      if (faceUpClash.length >= 2) {
        const duelKey = `${faceUpClash.map((c) => c.card.id).join(',')}:${visual.pond.count}`;
        if (duelKey !== this.lastWarDuelCameraKey) {
          this.lastWarDuelCameraKey = duelKey;
          const humanCard =
            faceUpClash.find((c) => c.compass === 'south' || c.id.includes('human'))?.card ??
            faceUpClash[faceUpClash.length - 1]?.card;
          const cpuCard =
            faceUpClash.find((c) => c.compass === 'north' || c.id.includes('cpu'))?.card ??
            faceUpClash[0]?.card;
          const warRival = visual.rivals[0];
          if (
            humanCard &&
            cpuCard &&
            warRival &&
            humanCard.rank !== cpuCard.rank &&
            (humanCard.rank >= 11 || cpuCard.rank >= 11)
          ) {
            const humanStoleRoyal = humanCard.rank > cpuCard.rank && cpuCard.rank >= 11;
            const rivalStoleRoyal = cpuCard.rank > humanCard.rank && humanCard.rank >= 11;
            if (humanStoleRoyal || rivalStoleRoyal) {
              const armedToken = this.runToken;
              const rivalId = warRival.playerId;
              const rivalComp = warRival.seatCompass ?? warRival.compass ?? 'north';
              this.scheduleBroadcastCameraStep(520, armedToken, () => {
                this.triggerRivalReactionCutaway(
                  rivalId,
                  humanStoleRoyal ? 'shock' : 'smug',
                  {
                    priority: cpuCard.rank === 14 || humanCard.rank === 14 ? 'P0' : 'P1',
                    compass: rivalComp,
                    holdMs: 720,
                    blendMs: 210,
                  },
                );
              });
            }
          }
        }
      }
    }

    // 5.7. Producer's Micro-Win Celebrations (Authoritative Phase 2 `requestMicroWinChoreography` across all 6 games!)
    if (visual.microVictoryBeat && visual.microVictoryBeat.id !== this.lastMicroVictoryId) {
      const mv = visual.microVictoryBeat;
      this.lastMicroVictoryId = mv.id;
      stageExt.setMicroVictoryBeat?.(mv);
      const isOverheadShowcaseKind =
        mv.kind === 'go_fish_book' ||
        mv.kind === 'old_maid_pair' ||
        mv.kind === 'gin_meld_formed' ||
        mv.kind === 'hearts_qspade';
      const showcaseDurationMs = isOverheadShowcaseKind
        ? Math.max(1850, Math.min(2450, mv.durationMs || 1950))
        : Math.max(1150, Math.min(2000, mv.durationMs || 1350));
      const macroReason: MacroShowcaseReason =
        mv.kind === 'hearts_qspade'
          ? 'hearts_qspade'
          : mv.kind === 'hearts_broken'
            ? 'hearts_broken'
            : mv.kind === 'old_maid_pair'
              ? 'old_maid_pair'
              : mv.kind === 'go_fish_book'
                ? 'go_fish_book'
                : mv.kind === 'gin_meld_formed'
                  ? 'gin_meld_or_knock'
                  : mv.kind === 'war_royal_clash'
                    ? 'war_royal_clash'
                    : mv.kind === 'war_near_miss'
                      ? 'war_near_miss'
                      : 'wild_eight_slam';

      const actorSeatId = 'winnerId' in mv ? mv.winnerId : mv.actorId;
      const humanScored = actorSeatId === 'human';
      const seatCompass = this.resolveCompassForSeatId(visual, actorSeatId);
      const victimId =
        mv.kind === 'hearts_qspade'
          ? mv.victimId
          : mv.kind === 'wild_eight_slam'
            ? mv.targetSeatId
            : mv.kind === 'war_royal_clash' || mv.kind === 'war_near_miss'
              ? mv.winnerId === 'human'
                ? visual.rivals[0]?.playerId
                : 'human'
              : undefined;

      if (
        mv.kind === 'go_fish_book' ||
        mv.kind === 'old_maid_pair' ||
        mv.kind === 'gin_meld_formed' ||
        mv.kind === 'wild_eight_slam'
      ) {
        if (humanScored) {
          this.humanMicroWinStreak = Math.min(5, this.humanMicroWinStreak + 1);
        } else {
          this.humanMicroWinStreak = 0;
        }
      }

      const suitAccent: BroadcastSuitAccent | undefined =
        mv.kind === 'wild_eight_slam'
          ? mv.declaredSuit
          : mv.kind === 'hearts_qspade'
            ? 'spades'
            : mv.kind === 'hearts_broken'
              ? 'hearts'
              : undefined;
      const warDepthForChoreo =
        visual.gameId === 'classic_war' && visual.warTieStage?.active
          ? Math.max(1, visual.warTieStage.warDepth || 1)
          : undefined;
      const royalCountForChoreo =
        mv.kind === 'war_royal_clash' || mv.kind === 'war_near_miss'
          ? (mv.humanCard.rank >= 11 ? 1 : 0) + (mv.cpuCard.rank >= 11 ? 1 : 0)
          : undefined;
      const streakCountForChoreo =
        mv.kind === 'war_royal_clash' || mv.kind === 'war_near_miss'
          ? mv.streakCount
          : humanScored && this.humanMicroWinStreak > 0
            ? this.humanMicroWinStreak
            : undefined;

      let chyronBadge: string | undefined;
      let chyronDetail: string | undefined;
      if (mv.kind === 'go_fish_book') {
        const rankLbl = getRankShortLabel(mv.rank);
        const isTrio = mv.cards.length === 3;
        const actorName = humanScored
          ? 'You'
          : visual.rivals.find((r) => r.playerId === actorSeatId)?.name?.split(/\s+/)[0] ?? 'Rival';
        chyronBadge = isTrio ? `TRIO OF ${rankLbl}s!` : `BOOK OF ${rankLbl}s!`;
        chyronDetail = humanScored
          ? isTrio
            ? 'You laid a Trio on the table!'
            : 'You laid a full 4-card Book!'
          : `${actorName} laid down ${rankLbl}s!`;
      }

      // Skip duplicate Q♠ choreography (and NEVER fire during Hearts 3-card pass phase!)
      const skipAlreadyHandledQSpade =
        mv.kind === 'hearts_qspade' &&
        (this.qSpadeShockFiredThisHand || visual.phase === 'passing_cards');
      if (mv.kind === 'hearts_qspade' && visual.phase !== 'passing_cards') {
        this.qSpadeShockFiredThisHand = true;
      }

      const choreo = skipAlreadyHandledQSpade
        ? null
        : this.broadcastDirector?.requestMicroWinChoreography(
            {
              reason: macroReason,
              gameId: visual.gameId,
              actorId: actorSeatId,
              victimId,
              focusSeatOrId: actorSeatId !== 'human' ? actorSeatId : undefined,
              seatCompass,
              durationMs: showcaseDurationMs,
              warDepth: warDepthForChoreo,
              royalCount: royalCountForChoreo,
              streakCount: streakCountForChoreo,
              suitAccent,
              chyronBadge,
              chyronDetail,
            },
            nowMs,
          ) ?? null;

      if (choreo) {
        this.lastMicroWinChoreoHoldMs = Math.max(
          choreo.timing.totalHoldMs,
          choreo.decision.shotRequest?.holdMs ?? 0,
        );
        if (choreo.chyron) {
          this.lastOldMaidTellChyronExpiresAtMs = 0;
          if ((this.lastBroadcastChyronKey ?? '').startsWith('oldmaid-tell-')) {
            this.lastBroadcastChyronKey = '';
          }
        }
      }
      // Stage 6 Law 1 (Sticky Stage — Kill Old Maid & Routine Micro-Win Camera Ping-Pong!):
      // Routine `old_maid_pair` and non-climax micro-wins still fire full celebratory audio, big callouts,
      // and tabletop impulse WITHOUT yanking the camera into `card_laydown_overhead` every turn!
      const suppressRoutineMicroWinCamCut = Boolean(
        mv.kind === 'old_maid_pair' ||
          mv.kind === 'wild_eight_slam' ||
          mv.kind === 'hearts_broken' ||
          mv.kind === 'hearts_qspade' ||
          mv.kind === 'war_near_miss' ||
          mv.kind === 'war_royal_clash' ||
          (mv.kind === 'go_fish_book' && !humanScored),
      );
      if (
        !suppressRoutineMicroWinCamCut &&
        choreo?.decision.accepted &&
        choreo.decision.shotRequest
      ) {
        director?.setShot?.(choreo.decision.shotRequest);
        this.syncBodyCameraPresetDataset(visual);
      }
      if (choreo) {
        director?.triggerCameraMicroJolt?.(choreo.microJoltPx, choreo.timing.hitstopMs);
        director?.triggerTabletopSlamImpulse?.(choreo.slamImpulse01);
      }

      if (
        mv.kind === 'go_fish_book' ||
        mv.kind === 'old_maid_pair' ||
        mv.kind === 'gin_meld_formed' ||
        mv.kind === 'wild_eight_slam'
      ) {
        const streak = humanScored ? this.humanMicroWinStreak : 1;
        void this.audioEngine.playMicroWinCelebration(mapMicroVictoryToAudioKind(mv.kind), {
          seatCompass,
          streak,
        });
      } else if (mv.kind === 'war_royal_clash' || mv.kind === 'war_near_miss') {
        const isRoyalClash = mv.kind === 'war_royal_clash';
        if (isRoyalClash && mv.winnerId === 'human') {
          const isAce = mv.humanCard.rank === 14 || mv.cpuCard.rank === 14;
          void this.audioEngine.playWarSpoilsRoyalReveal(0, 1, isAce);
        } else if (!isRoyalClash) {
          void this.audioEngine.playWarAction?.('war_near_miss', { seatCompass });
        }
        const warRival = visual.rivals[0];
        if (warRival?.playerId) {
          // Stage 12 Living Rival Reaction (Zero Camera Jump): hold visible face reaction >= 1,200ms!
          director?.triggerRivalExpression?.(
            warRival.playerId,
            mv.winnerId === 'human' ? (isRoyalClash ? 'shock_jolt' : 'busted_groan') : 'smug_win',
            1350,
          );
        }
      } else if (mv.kind === 'hearts_qspade') {
        director?.setAtmosphereMood?.({
          tensionVignette: 0.34,
          spotlightFocus: 1.38,
          hearthFlare: 1.32,
          durationMs: 1200,
        });
        this.scheduleAtmosphereMoodReset(1200);
        const qCompass = this.resolveCompassForSeatId(visual, mv.victimId ?? mv.actorId);
        this.fireHeartsQSpadeStingOnce(qCompass);
        // Stage 11 Rock-Steady 4P Hearts Law: Keep 3-Up Studio Monitors locked on mid-trick Q♠ (trigger live monitor reaction only!)
        if (visual.centerCards.length < 4) {
          const reactSeat =
            mv.victimId && mv.victimId !== 'human'
              ? mv.victimId
              : mv.actorId && mv.actorId !== 'human'
                ? mv.actorId
                : null;
          if (reactSeat) {
            const expr = reactSeat === mv.victimId ? 'shock_jolt' : 'smug_win';
            director?.triggerRivalExpression?.(reactSeat, expr, 1600);
          }
        }
      } else if (mv.kind === 'hearts_broken') {
        if (!heartsBrokenStingFiredThisSync) {
          heartsBrokenStingFiredThisSync = true;
          void this.audioEngine.playMicroWinCelebration('hearts_broken', { seatCompass });
        }
      }
    }

    // 5.8. Simultaneous Cross-Table Camaraderie Reactions + Stereo-Staggered Gemini Cast Vocals
    if (visual.camaraderieReactions && visual.camaraderieReactions.length > 0) {
      const camKey = visual.camaraderieReactions
        .map((r) => `${r.seatId}:${r.emotion}:${r.lookAtSeatId ?? ''}:${r.lookAtFelt ? 1 : 0}:${r.durationMs}`)
        .join('|');
      if (camKey !== this.lastCamaraderieKey) {
        this.lastCamaraderieKey = camKey;
        stageExt.applyCamaraderieReactions?.(visual.camaraderieReactions);
        for (const cr of visual.camaraderieReactions) {
          director?.triggerBystanderReaction?.(
            cr.seatId,
            mapCamaraderieEmotionToDirector(cr.emotion),
            60,
            cr.durationMs,
          );
        }
        // Stage 4 Producer Mandate: silent visual eye-glances & facial camaraderie ONLY — ZERO animal vocal audio.
      }
    }

    // 6. Active Broadcast Chyron (priority-filtered & oddsMode-filtered inside BroadcastDirector)
    if (visual.activeBroadcastChyron) {
      const ch = visual.activeBroadcastChyron;
      const chKey = `${ch.id}:${ch.badge}:${ch.detail ?? ''}`;
      if (chKey !== this.lastBroadcastChyronKey) {
        const shown = this.broadcastDirector?.showChyron(
          {
            badge: ch.badge,
            detail: (ch.detail ?? '').replace(
              /\bYou(?:\s+is)?\s+one\s+card\s+away\b/gi,
              "You're one card away",
            ),
            tone: ch.tone === 'slate' ? 'neutral' : ch.tone,
            priority: ch.priority,
            durationMs: ch.ttlMs,
            analystOnly: ch.analystOnly,
            isOdds: Boolean(ch.analystOnly),
            gameId: visual.gameId,
          },
          nowMs,
        );
        if (shown) {
          this.lastBroadcastChyronKey = chKey;
          this.lastOldMaidTellChyronExpiresAtMs = ch.id.startsWith('oldmaid-tell-')
            ? shown.expiresAtMs
            : 0;
        }
      }
    }

    // 7. Single-Slot Broadcast Banter Rail + Cross-Seat 850ms Air-Pocket Exchanges + Real Studio-Orchestra Animal Vocals
    //    NEVER concatenate archetype tags (`— Reckless`, `— Cunning`) onto spoken dialogue text!
    //    When Go Fish `pendingGoFishReply` is active, `[data-testid="turn-whisper-pill"]` already owns the asker's
    //    live spoken ask (`Cleo: “Don’t play coy—slide your Kings.”`), so preempt/clear any stale prior-turn rival
    //    banter (and pending air-pocket reply) from `bc-banter-rail` so an animal NEVER contradicts itself in the
    //    same frame — while preserving explicit human-sent `[💬]` player quips!
    if (visual.gameId === 'go_fish' && visual.pendingGoFishReply) {
      const rep = visual.pendingGoFishReply;
      const pendingKey = `${rep.askerId}:${rep.rank}:${rep.matchingCount}:${rep.callHook ? 1 : 0}:${rep.headline ?? ''}`;
      if (pendingKey !== this.lastPendingGoFishReplyKey) {
        this.lastPendingGoFishReplyKey = pendingKey;
        this.broadcastDirector?.banterQueue.clear();
        this.lastBroadcastBanterKey = '';
        // Stage 6 Law 2 & Law 3: When a CPU asks YOU in Go Fish:
        // 1) Fire warm non-intrusive ask knock foley (`0` voices)
        // 2) Route BIG 22px Hero Action Stage Plaque (`GUS ▸ YOU: "GOT ANY 7s?"`) directly into Broadcast!
        // 3) Lock straight-on 0° camera directly on `rep.askerId` until Hero taps [Hand Over] or [Go Fish!]!
        const askerRival = visual.rivals.find((r) => r.playerId === rep.askerId);
        const askerNameShort = (
          askerRival?.name ?? rep.askerName ?? 'Rival'
        )
          .replace(/^Captain\s+/i, '')
          .replace(/^Professor\s+/i, '')
          .split(/\s+/)[0]
          .toUpperCase();
        const askerCompass = this.resolveCompassForSeatId(visual, rep.askerId);
        void this.getAudioExt().playGoFishBeat?.('ask', askerCompass);
        const rankLabelAsk =
          rep.rank === 14
            ? 'A'
            : rep.rank === 13
              ? 'K'
              : rep.rank === 12
                ? 'Q'
                : rep.rank === 11
                  ? 'J'
                  : String(rep.rank);
        const stmtPending = visual.actionStatement ?? visual.northStarTelemetry?.actionStatement ?? null;
        const askHeadline =
          stmtPending?.headline || `${askerNameShort}: "GOT ANY ${rankLabelAsk}s?"`;
        this.dispatchActionStatement(
          {
            seq: stmtPending?.seq ?? Math.floor(nowMs),
            gameId: 'go_fish',
            actorName: askerNameShort,
            targetName: 'YOU',
            text: askHeadline,
            headline: askHeadline,
            actorSeatId: rep.askerId,
            targetSeatId: 'human',
            rankLabel: rankLabelAsk,
            outcomeKind: 'ask_pending',
            phase: 'ask',
            tone: 'gold',
            triggerDiagonalSplit: false,
            durationMs: 12000,
          },
          nowMs,
        );
        if (
          this.broadcastDirector &&
          director?.setShot &&
          getCameraIntensity(this.save) !== 'steady' &&
          !this.broadcastDirector.tableCam.getSnapshot().active
        ) {
          // Stage 9 Rock-Steady 3P Go Fish Law: Keep 3P locked on 2-Up Studio Monitors + Overhead Pond
          // with the asking rival spotlighted — ZERO full-screen `iso_actor_0deg` flip!
          if (visual.rivals.length >= 2) {
            this.broadcastDirector.clearPipReactionFeed?.();
            this.broadcastDirector.activateStudioMonitorsForMatch?.(
              {
                gameId: 'go_fish',
                activeSeatId: rep.askerId,
                emitLowerThird: false,
              },
              nowMs,
            );
            if (director.getShotState?.().activePreset !== 'overhead_felt_action') {
              director.setShot({
                preset: 'overhead_felt_action',
                steepTableOnlyOverhead: true,
                blendMs: 0,
                holdMs: 0,
              });
            }
            this.syncDirectorMultiFeeds(nowMs);
            this.syncBodyCameraPresetDataset(visual);
          } else {
            // Stage 9 Rock-Steady 2P Go Fish Law (Critic `e953845e` Catch): NEVER zoom tight onto
            // Hector's face with `shallowDofBokeh: true` — that tilts away the green felt & shoves
            // Hero's hand off-screen behind the ask modal! Keep full-felt straight-on `iso_actor_0deg`.
            director.setShot({
              preset: 'iso_actor_0deg',
              focusSeatOrId: rep.askerId,
              preserveFeltContext: true,
              steepTableOnlyOverhead: false,
              shallowDofBokeh: false,
              blendMs: 0,
              holdMs: 0,
            });
            this.syncDirectorMultiFeeds(nowMs);
            this.syncBodyCameraPresetDataset(visual);
          }
        }
      }
    } else {
      this.lastPendingGoFishReplyKey = '';
      // Stage 4 Producer Mandate: 100% KILL chatty word-salad banter in live play!
      // Route ONLY crisp, large (>=18px) zero-overlap Action & Output Statements (`visual.actionStatement`)
      // + silent non-verbal reactions (`visual.silentReactions`) + `diagonal_split` head-to-head cuts!
      this.broadcastDirector?.banterQueue.clear();
      const stmt = visual.actionStatement ?? visual.northStarTelemetry?.actionStatement ?? null;
      if (stmt) {
        const sKey = `${stmt.seq}:${stmt.actorSeatId}:${stmt.headline}|${stmt.responseHeadline ?? ''}`;
        if (sKey !== this.lastBroadcastBanterKey) {
          this.lastBroadcastBanterKey = sKey;
          this.dispatchActionStatement(
            {
              seq: stmt.seq,
              gameId: stmt.gameId,
              actorName: stmt.actorName,
              targetName: stmt.targetName ?? null,
              text: stmt.text || stmt.headline,
              headline: stmt.headline,
              responseText: stmt.responseText ?? stmt.responseHeadline,
              responseHeadline: stmt.responseHeadline,
              actorSeatId: stmt.actorSeatId,
              targetSeatId: stmt.targetSeatId ?? null,
              rankLabel: stmt.rankLabel,
              cardLabel: stmt.cardLabel,
              highlightCardIds: stmt.highlightCardIds,
              inlineCardLabels: stmt.inlineCardLabels,
              naturalThinkMs: stmt.naturalThinkMs,
              postActionHoldMs: stmt.postActionHoldMs,
              goFishExchange: stmt.goFishExchange,
              outcomeKind: stmt.outcomeKind,
              phase: stmt.phase,
              tone: stmt.tone,
              triggerDiagonalSplit: Boolean(stmt.triggerDiagonalSplit),
              durationMs: stmt.durationMs,
            },
            nowMs,
          );
          if (stmt.highlightCardIds && stmt.highlightCardIds.length > 0) {
            const hlTone =
              stmt.tone === 'crimson'
                ? 'crimson'
                : stmt.gameId === 'crazy_eights' && stmt.headline.includes('8')
                  ? 'wild'
                  : stmt.tone === 'cobalt'
                    ? 'cool'
                    : 'gold';
            director?.highlightRecentCardIds?.(stmt.highlightCardIds, {
              durationMs: 1350,
              tone: hlTone,
            });
          }
          // Stage 8 `[S8-BASE-07]` + Stage 11 Rock-Steady Law: Never fire routine diagonal splits on Hold'em, Hearts, or Crazy Eights!
          if (
            visual.gameId !== 'poker_holdem' &&
            visual.gameId !== 'hearts' &&
            visual.gameId !== 'crazy_eights' &&
            isHeroSpectatingOrShowdown(visual) &&
            stmt.triggerDiagonalSplit &&
            stmt.actorSeatId &&
            stmt.targetSeatId &&
            stmt.actorSeatId !== 'human' &&
            stmt.targetSeatId !== 'human' &&
            stmt.actorSeatId !== stmt.targetSeatId &&
            visual.rivals.length >= 2 &&
            this.broadcastDirector &&
            !this.broadcastDirector.hasActiveProtectedShot(nowMs)
          ) {
            const actorRival = visual.rivals.find((r) => r.playerId === stmt.actorSeatId);
            const crossDec = this.broadcastDirector.requestCrossTableTwoShot(
              {
                focusSeatOrId: stmt.actorSeatId,
                secondaryFocusSeatOrId: stmt.targetSeatId,
                seatCompass: actorRival?.seatCompass ?? actorRival?.compass ?? 'north',
                gameId: visual.gameId,
                blendMs: 0,
                holdMs: Math.max(2000, Math.min(3200, stmt.durationMs || 2400)),
              },
              nowMs,
            );
            if (crossDec.accepted && crossDec.shotRequest) {
              director?.setShot?.(crossDec.shotRequest);
              this.syncBodyCameraPresetDataset(visual);
              if (isAnySplitPreset(crossDec.shotRequest.preset)) {
                this.lastMicroWinChoreoHoldMs = Math.max(
                  this.lastMicroWinChoreoHoldMs,
                  crossDec.shotRequest.holdMs ?? 2400,
                );
              }
            }
          }
        }
      }
      const silentReacts = visual.silentReactions ?? visual.northStarTelemetry?.silentReactions;
      if (silentReacts && silentReacts.length > 0) {
        stageExt.applySilentReactions?.(silentReacts);
      }
    }

    // 7.5. Broadcast Wave 4 Showrunner Hook #2: True 3D Split-Screen (`rival_vs_felt`) on High-Drama 2P / Final-2 Beats!
    //      (Old Maid Final 2, Gin Rummy Knock / low-deadwood draw, 1v1 Go Fish Hook/steal, 1v1 Crazy Eights `1 CARD!`)
    if (
      this.broadcastDirector &&
      !this.activeShowdownSummary &&
      visual.phase === 'playing' &&
      !this.broadcastDirector.tableCam.getSnapshot().active &&
      !this.broadcastDirector.hasActiveProtectedShot(nowMs)
    ) {
      const activeRivalsNow = visual.rivals.filter(
        (r) => !(r as VisualRivalSeat & { isOut?: boolean }).isOut && r.handCount > 0,
      );
      if (activeRivalsNow.length === 1) {
        const duelRival = activeRivalsNow[0];
        let splitSpec:
          | {
              key: string;
              reason: 'old_maid_final_two' | 'gin_knock_duel' | 'go_fish_1v1_steal' | 'crazy_1v1_climax';
              priority: BanterPriority;
            }
          | null = null;
        if (
          visual.gameId === 'old_maid' &&
          !this.oldMaidEyesOverCardsDonor &&
          !visual.northStarTelemetry?.oldMaidFinalDraw?.active &&
          (visual.rivals.length >= 2 || (visual.humanHand.length <= 2 && duelRival.handCount <= 2))
        ) {
          splitSpec = {
            key: `om_final2:${duelRival.playerId}:${visual.humanHand.length <= 2 && duelRival.handCount <= 2 ? 'end' : 'two'}`,
            reason: 'old_maid_final_two',
            priority: 'P1',
          };
        }
        if (splitSpec && splitSpec.key !== this.lastSplitScreenTriggerKey) {
          const splitDec = this.broadcastDirector.requestSplitScreenDuel(
            {
              gameId: visual.gameId,
              reason: splitSpec.reason,
              splitMode: 'rival_vs_felt',
              focusSeatOrId: duelRival.playerId,
              activeRivalCount: 1,
              priority: splitSpec.priority,
            },
            nowMs,
          );
          if (splitDec.accepted && splitDec.shotRequest) {
            this.lastSplitScreenTriggerKey = splitSpec.key;
            director?.setShot?.(splitDec.shotRequest);
            this.syncBodyCameraPresetDataset(visual);
            this.lastMicroWinChoreoHoldMs = Math.max(
              this.lastMicroWinChoreoHoldMs,
              splitDec.shotRequest.holdMs ?? 2400,
            );
          }
        }
      }
    }

    // 7.45. North Star Vertical Slice Telemetry Sync (Plate 05 Poker All-In Split-Screen, Plate 06 Old Maid Final-2,
    //       Plate 07 Go Fish Live PiP Reaction Cam, Plates 08–09 Dual Straight-On Rival TV Monitors & Live BPM Heartbeat)
    if (this.broadcastDirector && !this.activeShowdownSummary) {
      const nsTelemetry = visual.northStarTelemetry ?? null;
      // Stage 4/10 2-Up/3-Up/4-Up Lock: Always normalize Blackjack Dealer + Tablemates FIRST
      // so 2P Blackjack (`1` tablemate + `1` Dealer = `2` feeds) NEVER drops back to 1v1 Shelldon!
      const normRivalsForNs = normalizeCasinoVisualState(visual).rivals;
      const activeRivalCountNow = normRivalsForNs.filter(
        (r) =>
          !r.seatDeparted &&
          !(r as VisualRivalSeat & { isOut?: boolean }).isOut &&
          (visual.gameId === 'poker_holdem' || visual.gameId === 'blackjack' ? true : r.handCount > 0),
      ).length;
      const boardCardsNow = visual.pokerBlackjackState?.communityCards ?? [];
      const selectedTargetSeatIdNow =
        normRivalsForNs.find((r) => Boolean((r as VisualRivalSeat & { isSelectedTarget?: boolean }).isSelectedTarget))
          ?.playerId ?? null;
      const manualFocusSeatNow = this.tableStage.getCameraFocusState?.()?.manualFocusSeat ?? null;
      const bjSnapBySeatId = new Map(
        (visual.blackjackHud?.seatSnapshots ?? []).map((s) => [s.seatId, s]),
      );
      const heartsSnapBySeatId = new Map(
        (visual.heartsHud?.seatSnapshots ?? []).map((s) => [s.seatId, s]),
      );
      const c8SnapBySeatId = new Map(
        (visual.crazyEightsHud?.seatSnapshots ?? []).map((s) => [s.seatId, s]),
      );
      const ginMoveForStats = visual.gameId === 'gin_rummy' ? visual.ginHud?.lastRivalMove : null;
      const rivalStatsNow = normRivalsForNs.map((r) => {
        const bjSnapSeat =
          visual.gameId === 'blackjack'
            ? bjSnapBySeatId.get(r.playerId) ??
              (r.seatCompass === 'north' || r.compass === 'north' ? bjSnapBySeatId.get('dealer') : undefined)
            : undefined;
        const heartsSnapSeat = visual.gameId === 'hearts' ? heartsSnapBySeatId.get(r.playerId) : undefined;
        const c8SnapSeat = visual.gameId === 'crazy_eights' ? c8SnapBySeatId.get(r.playerId) : undefined;
        const ginShortLabel =
          ginMoveForStats && ginMoveForStats.kind === 'draw_discard' && ginMoveForStats.card
            ? `TOOK ${formatShortCardChip(ginMoveForStats.card)}`
            : ginMoveForStats && ginMoveForStats.kind === 'draw_stock'
              ? 'DREW STOCK'
              : ginMoveForStats && ginMoveForStats.kind === 'discard' && ginMoveForStats.card
                ? `TOSS ${formatShortCardChip(ginMoveForStats.card)}`
                : null;
        const heartsStatLabel =
          heartsSnapSeat !== undefined
            ? `♥ ${heartsSnapSeat.handPenaltyPts ?? 0}`
            : undefined;
        const heartsActionTag =
          visual.heartsHud?.moonThreatSeatId === r.playerId
            ? 'MOON!'
            : heartsSnapSeat?.lastActionTag;
        const c8ActionTag = c8SnapSeat?.isOneCardDanger ? '1 CARD!' : c8SnapSeat?.lastActionTag;
        return {
          seatId: r.playerId,
          name: r.name,
          mascotId: r.mascotId,
          handCount: r.handCount,
          score: r.score,
          stackChips: bjSnapSeat?.bankrollChips ?? r.stackChips,
          betChips: bjSnapSeat?.betChips ?? r.betChips,
          isFolded: r.isFolded,
          isAllIn: r.isAllIn,
          lastActionTag: bjSnapSeat?.lastActionTag ?? heartsActionTag ?? c8ActionTag ?? r.lastActionTag ?? null,
          lastActionAmount: r.lastActionAmount ?? null,
          lastActionShort: bjSnapSeat?.lastActionShort ?? ginShortLabel ?? r.lastActionShort ?? null,
          secondaryStatLabel: bjSnapSeat?.totalLabel ?? heartsStatLabel ?? r.secondaryLabel ?? null,
          temperament: r.temperament ?? 'calm',
          temperamentLabel: r.temperamentLabel ?? null,
          activeVisualTell: r.activeVisualTell ?? null,
        };
      });
      const humanPokerSeatNow = visual.pokerHud?.seatStacks?.find((s) => s.seatId === 'human');
      const heroSpectatingForNs = isHeroSpectatingOrShowdown(visual);
      const nsSyncRes = this.broadcastDirector.syncNorthStarTelemetry?.(
        nsTelemetry,
        {
          gameId: visual.gameId,
          phase: visual.phase,
          activeRivalCount: activeRivalCountNow || normRivalsForNs.length,
          boardCards: boardCardsNow,
          selectedTargetSeatId: selectedTargetSeatIdNow,
          manualFocusSeat: manualFocusSeatNow,
          isHumanTurn: visual.isHumanTurn,
          heroParticipationState:
            visual.heroParticipationState ??
            nsTelemetry?.heroParticipationState ??
            (heroSpectatingForNs ? 'spectating_folded' : 'active'),
          isHeroSpectating: heroSpectatingForNs,
          heroFolded: Boolean(humanPokerSeatNow?.folded),
          clutchDrama: visual.clutchDrama ?? null,
          rivalStats: rivalStatsNow,
          blackjackPhase: visual.blackjackHud?.phase ?? null,
          blackjackSeatSnapshots: visual.blackjackHud?.seatSnapshots ?? null,
          ginLastRivalMove: visual.ginHud?.lastRivalMove ?? null,
          heartsHud: visual.heartsHud ?? null,
          crazyEightsHud: visual.crazyEightsHud ?? null,
          oldMaidHud: visual.oldMaidHud ?? null,
        } as Parameters<NonNullable<BroadcastDirector['syncNorthStarTelemetry']>>[1],
        nowMs,
      ) as { accepted?: boolean; shotRequest?: unknown } | void;
      const hasManualSeatFocusNow = Boolean(manualFocusSeatNow);
      const isForcedNorthStarSplitNow = Boolean(
        nsTelemetry?.pokerAllInSplit?.active || nsTelemetry?.oldMaidFinalDraw?.active,
      );
      const nsShotReq = nsSyncRes?.shotRequest as
        | (Parameters<NonNullable<typeof director>['setShot']>[0] & { preset?: string })
        | undefined;
      const isBlockedActiveDiagSplit = Boolean(
        !isForcedNorthStarSplitNow &&
          (visual.gameId === 'poker_holdem' ||
            visual.gameId === 'go_fish' ||
            visual.gameId === 'gin_rummy' ||
            visual.gameId === 'blackjack' ||
            visual.gameId === 'hearts' ||
            visual.gameId === 'crazy_eights' ||
            visual.gameId === 'old_maid' ||
            visual.gameId === 'classic_war' ||
            !heroSpectatingForNs) &&
          isAnySplitPreset(nsShotReq?.preset),
      );
      if (
        nsSyncRes &&
        nsSyncRes.accepted &&
        nsShotReq &&
        !isBlockedActiveDiagSplit &&
        (!hasManualSeatFocusNow || isForcedNorthStarSplitNow)
      ) {
        director?.setShot?.(nsShotReq);
        this.syncBodyCameraPresetDataset(visual);
        if (nsTelemetry?.pokerAllInSplit?.active) {
          void this.audioEngine.playBroadcastSplitScreenStinger?.('poker_allin');
        } else if (nsTelemetry?.oldMaidFinalDraw?.active) {
          void this.audioEngine.playOldMaidBeat?.('final_two_enter');
        }
      }
      // Mirror Broadcast's zero-duplicate PiP / Dual Monitor feeds straight to Graphics WebGL2 scissor pipeline!
      this.syncDirectorMultiFeeds(nowMs);

      // Stage 5 `#12` Physical Card-Laydown Overhead Reveal (Old Maid pair, Go Fish book, Gin melds, etc.)
      const laydownBeat = visual.laydownRevealBeat ?? nsTelemetry?.laydownRevealBeat ?? null;
      if (laydownBeat && laydownBeat.seq !== this.lastLaydownRevealSeq) {
        this.lastLaydownRevealSeq = laydownBeat.seq;
        const laydownCardIds = laydownBeat.cards.map((c) => c.id);
        this.setDirectorWinningCards(laydownCardIds.length > 0 ? laydownCardIds : null);
        const stickyMonitorsShowingTable = Boolean(
          this.broadcastDirector?.getRenderState?.(nowMs)?.dualMonitors?.active,
        );
        const skipStickyLaydownCut =
          stickyMonitorsShowingTable ||
          visual.gameId === 'old_maid' ||
          visual.gameId === 'blackjack' ||
          visual.gameId === 'classic_war';
        if (
          laydownBeat.requestOverheadCam &&
          !skipStickyLaydownCut &&
          getCameraIntensity(this.save) !== 'steady'
        ) {
          const layDec = this.getBroadcastExt()?.requestCardLaydownReveal?.(
            { gameId: visual.gameId, headline: laydownBeat.headline, holdMs: laydownBeat.dwellMs },
            nowMs,
          );
          if (layDec?.accepted && layDec.shotRequest) {
            director?.setShot?.(
              layDec.shotRequest as Parameters<NonNullable<typeof director>['setShot']>[0],
            );
            this.syncBodyCameraPresetDataset(visual);
          }
        }
        const layAudioExt = this.getAudioExt();
        if (laydownBeat.kind === 'gin_melds' && typeof layAudioExt.playGinMeldCountTick === 'function') {
          void layAudioExt.playGinMeldCountTick(0, true);
        } else {
          void this.audioEngine.play('card_slide', { gain: 0.8 });
        }
      }

      // Stage 5 `#13` Classic War 4th-Card Split Reveal + Face-Up Spoils Hold
      const warFourth = visual.warFourthCardReveal ?? nsTelemetry?.warFourthCardReveal ?? null;
      if (warFourth && warFourth.seq !== this.lastWarFourthCardRevealSeq) {
        this.lastWarFourthCardRevealSeq = warFourth.seq;
        this.setDirectorWinningCards([warFourth.heroCard.id, warFourth.rivalCard.id]);
        if (getCameraIntensity(this.save) !== 'steady') {
          const warDec = this.getBroadcastExt()?.requestWarFourthCardReveal?.(
            { awaitingSpoilsCollect: warFourth.awaitingSpoilsCollect, holdMs: 2800 },
            nowMs,
          );
          if (warDec?.accepted && warDec.shotRequest) {
            director?.setShot?.(
              warDec.shotRequest as Parameters<NonNullable<typeof director>['setShot']>[0],
            );
            this.syncBodyCameraPresetDataset(visual);
          }
        }
        const isRoyalFourth = warFourth.heroCard.rank >= 11 || warFourth.rivalCard.rank >= 11;
        void this.getAudioExt().playWarSplitRevealSting?.(false, isRoyalFourth);
      }
      const tvDir = visual.tvBroadcastDirector ?? nsTelemetry?.tvBroadcastDirector ?? null;
      if (tvDir) {
        if (typeof document !== 'undefined' && document.body) {
          document.body.dataset.tvBroadcastStyle = 'championship_wsop';
          document.body.dataset.tvTelevisedStyle = 'championship_wsop';
          document.body.dataset.tvChannelCode = tvDir.channel?.code ?? '';
          document.body.dataset.tvShotVariant = tvDir.cameraShotVariant;
        }
      }
    }

    // 7.5. HOLDEM_WSOP & BLACKJACK_VIP Broadcast Showrunner Telemetry Beats
    if (visual.gameId === 'poker_holdem' && this.broadcastDirector) {
      const pSnap = visual.pokerBroadcastSnapshot;
      const pHud = visual.pokerHud;
      const handNum = pSnap?.handNumber ?? 1;
      if (handNum !== this.lastPokerNotifiedHandNumber) {
        this.lastPokerNotifiedHandNumber = handNum;
        this.broadcastDirector.notifyNewPokerHand?.();
      }
      // Sergio Leone / Casino Royale Stare-Down (physical rival tell + audio + telephoto <= 1.35x, ZERO text slop!)
      if (visual.pokerStareDown && visual.pokerStareDown.seq !== this.lastPokerStareDownSeq) {
        const sd = visual.pokerStareDown;
        this.lastPokerStareDownSeq = sd.seq;
        const stareCardinal: SeatCompass =
          sd.targetCompass === 'west_near' || sd.targetCompass === 'west_far'
            ? 'west'
            : sd.targetCompass === 'east_near' || sd.targetCompass === 'east_far'
              ? 'east'
              : sd.targetCompass === 'south'
                ? 'south'
                : 'north';
        this.stareDownAudioFiredViaBridge = false;
        this.pendingStareDownAudioOpts = {
          seatCompass: sd.targetCompass,
          tellKind: sd.audioTellKind,
          mascotId: sd.targetMascotId,
          tellDelayMs: 480,
        };
        const stareRes = this.broadcastDirector.requestPokerStareDownBeat?.(
          {
            targetSeatId: sd.targetSeatId,
            targetName: sd.targetName,
            mascotId: sd.targetMascotId,
            seatCompass: stareCardinal,
            tellType: sd.tellType,
            durationMs: sd.durationMs,
          },
          nowMs,
        );
        this.pendingStareDownAudioOpts = null;
        // Stage 9 Rock-Steady Hold'em Law: On multi-rival Hold'em (4P/6-Max), NEVER cut away from
        // Studio Monitors + Felt for a routine mid-hand Stare-Down; trigger in-monitor tell pulse only!
        if (
          visual.rivals.length < 2 &&
          stareRes?.decision.accepted &&
          stareRes.decision.shotRequest
        ) {
          director?.setShot?.(stareRes.decision.shotRequest);
          this.syncBodyCameraPresetDataset(visual);
        }
        director?.triggerStareDown?.(sd.targetSeatId, sd.tellType, sd.durationMs);
        // Fire directly ONLY if broadcastAudioBridge did not already start Stare-Down audio (prevents async double heartbeat leak!)
        if (!this.stareDownAudioFiredViaBridge) {
          void this.audioEngine.startStareDown?.({
            seatCompass: sd.targetCompass,
            tellKind: sd.audioTellKind,
            mascotId: sd.targetMascotId,
            tellDelayMs: stareRes?.tellSyncOnsetMs ?? 480,
          });
        }
        if (this.pokerStareDownTimer !== null) {
          clearTimeout(this.pokerStareDownTimer);
        }
        const stareToken = this.runToken;
        this.pokerStareDownTimer = setTimeout(() => {
          this.pokerStareDownTimer = null;
          if (stareToken !== this.runToken) return;
          this.broadcastDirector?.endPokerStareDownBeat?.(performance.now());
          this.audioEngine.stopStareDown?.();
          this.tableStage.getDirectorApi?.()?.releaseStareDown?.();
          this.renderBroadcastHud();
        }, Math.max(1200, sd.durationMs || 2400));
      }
      // Honest Live WSOP All-In Equity Strip (strictly gated to legally face-up all_in_runout!)
      if (pHud?.isAllInRunout && pHud.allInEquity) {
        const eqState = buildAllInEquityStateFromHud(pHud.allInEquity, {
          isFaceUpRunout: true,
          potAmount: pHud.potSize ?? pSnap?.potChips,
        });
        this.broadcastDirector.setAllInRunoutEquity?.(eqState);
      } else {
        this.broadcastDirector.clearAllInRunoutEquity?.();
      }
      // Interactive River Sweat cue when All-In runout awaits River peel!
      if (pHud?.riverSweatPending) {
        const sweatKey = `${handNum}:river_sweat`;
        if (sweatKey !== this.lastPokerRiverSweatCueKey) {
          this.lastPokerRiverSweatCueKey = sweatKey;
          const sweatRivalId =
            visual.northStarTelemetry?.recommendedCameraBeat?.actorSeatId ??
            visual.rivals.find(
              (r) =>
                r.isAllIn ||
                (!r.isFolded &&
                  !(r as VisualRivalSeat & { isOut?: boolean }).isOut &&
                  r.handCount > 0),
            )?.playerId;
          const sweatChoreo = this.broadcastDirector.requestPokerStreetBeat?.(
            {
              beat: 'river_sweat',
              potAmount: pHud.potSize ?? pSnap?.potChips,
              focusSeatOrId: sweatRivalId,
              isCalledAllInRunout: false,
              isAllInClimax: true,
              interactiveSweat: true,
            },
            nowMs,
          );
          if (sweatChoreo?.decision.accepted && sweatChoreo.decision.shotRequest) {
            director?.setShot?.(sweatChoreo.decision.shotRequest);
            this.syncDirectorMultiFeeds(nowMs);
            this.syncBodyCameraPresetDataset(visual);
          }
        }
      }
      const street = pSnap?.street ?? (pHud?.streetLabel?.toLowerCase() as 'preflop' | 'flop' | 'turn' | 'river' | 'showdown' | undefined);
      if (street === 'flop' || street === 'turn' || street === 'river') {
        const streetKey = `${handNum}:${street}`;
        if (streetKey !== this.lastPokerStreetBeatKey) {
          this.lastPokerStreetBeatKey = streetKey;
          // Stage 9 Rock-Steady Hold'em Law: Keep ALL multi-rival Hold'em tables (`>= 2` rivals, 4P/6-Max)
          // 100% LOCKED on Studio Monitors + Overhead Felt across Flop / Turn / River with ZERO 244ms glitch-blink!
          const isStickyMultiRivalPokerMonitorLock =
            visual.rivals.length >= 2 &&
            !pHud?.isAllInRunout &&
            getCameraIntensity(this.save) !== 'steady';
          if (isStickyMultiRivalPokerMonitorLock) {
            this.broadcastDirector.activateStudioMonitorsForMatch?.(
              {
                gameId: this.config.gameId,
                activeSeatId: null,
                emitLowerThird: false,
              },
              nowMs,
            );
            const curStreetPreset = director?.getShotState?.().activePreset;
            if (curStreetPreset !== 'overhead_felt_action') {
              director?.setShot?.({
                preset: 'overhead_felt_action',
                steepTableOnlyOverhead: true,
                blendMs: 0,
                holdMs: 0,
              });
            }
            this.syncDirectorMultiFeeds(nowMs);
            this.syncBodyCameraPresetDataset(visual);
          } else {
            if (Boolean(pHud?.isAllInRunout)) {
              this.getAudioExt().triggerPreClimaxSilenceDrop?.(250);
            }
            const streetChoreo = this.broadcastDirector.requestPokerStreetBeat?.(
              {
                beat: street,
                potAmount: pHud?.potSize ?? pSnap?.potChips,
                isAllInClimax: Boolean(pHud?.isAllInRunout),
              },
              nowMs,
            );
            if (
              Boolean(pHud?.isAllInRunout) &&
              streetChoreo?.decision.accepted &&
              streetChoreo.decision.shotRequest
            ) {
              director?.setShot?.(streetChoreo.decision.shotRequest);
              this.syncDirectorMultiFeeds(nowMs);
              this.syncBodyCameraPresetDataset(visual);
            }
          }
        }
      }
      if (pSnap?.lastBeat && pSnap.lastBeat.seq !== this.lastPokerAiReraiseSeq) {
        const lb = pSnap.lastBeat;
        this.lastPokerAiReraiseSeq = lb.seq;
        const betStreetKey = `${handNum}:${lb.street}`;
        const actorSnapNow = pHud?.seatStacks?.find((s) => s.seatId === lb.actorId);
        // [Stage 7 BUG-S7-SPLIT-01] Reset stale AI-vs-AI aggression tracker whenever Hero acts aggressively
        // or the prior aggressor folds — NEVER fabricate a `RE-RAISE WAR` when Hero shoved and rivals folded!
        if (lb.actorId === 'human') {
          if (lb.actionBeat === 'chip_push_bet' || lb.actionBeat === 'all_in_shove') {
            this.lastPokerAiBetActorId = '';
            this.lastPokerAiBetStreetKey = betStreetKey;
          }
        } else if (actorSnapNow?.folded) {
          if (this.lastPokerAiBetActorId === lb.actorId) {
            this.lastPokerAiBetActorId = '';
          }
        }
        const actorTagNow = String(actorSnapNow?.lastActionTag ?? '').trim();
        const isTrueRaiseOrBet =
          lb.actionBeat === 'all_in_shove' ||
          (lb.actionBeat === 'chip_push_bet' &&
            !/\b(call|check|fold|blind|sb|bb)\b/i.test(actorTagNow));
        const isAiAggression =
          lb.actorId !== 'human' &&
          !actorSnapNow?.folded &&
          visual.phase !== 'hand_over' &&
          visual.phase !== 'match_over' &&
          pHud?.street !== 'showdown' &&
          isTrueRaiseOrBet;
        if (isAiAggression) {
          const victimSnap = pHud?.seatStacks?.find((s) => s.seatId === this.lastPokerAiBetActorId);
          // Stage 8 `[S8-BASE-07]`: NEVER hijack routine Poker raises/reraises into a broken diagonal split!
          // Reserve AI-vs-AI split-screen strictly for genuine called ALL-IN runouts (`Plate 05`)!
          const isCalledAllInRunout = Boolean(
            lb.actionBeat === 'all_in_shove' && (pHud?.isAllInRunout || pSnap?.allInRunout),
          );
          if (
            isCalledAllInRunout &&
            this.lastPokerAiBetStreetKey === betStreetKey &&
            this.lastPokerAiBetActorId &&
            this.lastPokerAiBetActorId !== lb.actorId &&
            victimSnap &&
            !victimSnap.folded
          ) {
            const victimRival = visual.rivals.find((r) => r.playerId === this.lastPokerAiBetActorId);
            const amtLabel =
              typeof lb.amountChips === 'number' && lb.amountChips > 0
                ? ` $${Math.round(lb.amountChips).toLocaleString('en-US')}`
                : '';
            const primaryTag = `${lb.actorName.toUpperCase()} • ALL-IN${amtLabel}`;
            const victimAmt =
              typeof victimSnap?.lastActionAmount === 'number' && victimSnap.lastActionAmount > 0
                ? victimSnap.lastActionAmount
                : typeof victimSnap?.streetBet === 'number' && victimSnap.streetBet > 0
                  ? victimSnap.streetBet
                  : 0;
            const victimVerb = victimSnap?.allIn ? 'ALL-IN' : victimSnap?.lastActionTag ?? 'BET';
            const victimAmtLabel =
              victimAmt > 0 && !victimVerb.includes('$')
                ? ` $${Math.round(victimAmt).toLocaleString('en-US')}`
                : '';
            const secondaryTag = victimSnap
              ? `${victimSnap.name.toUpperCase()} • ${victimVerb}${victimAmtLabel}`
              : victimRival
                ? `${victimRival.name.toUpperCase()} • BET`
                : undefined;
            const reraiseChoreo = this.broadcastDirector.requestPokerStreetBeat?.(
              {
                beat: 'ai_vs_ai_allin',
                actorId: lb.actorId,
                victimId: this.lastPokerAiBetActorId,
                focusSeatOrId: lb.actorId,
                secondaryFocusSeatOrId: this.lastPokerAiBetActorId,
                potAmount: lb.potAfterChips,
                primaryTag,
                secondaryTag,
                isCalledAllInRunout: true,
                isAllInClimax: true,
              },
              nowMs,
            );
            if (reraiseChoreo?.allInThreeBeatTimings) {
              void this.audioEngine.playAllInThreeBeatDrop?.(lb.actorCompass);
            }
            if (reraiseChoreo?.decision.accepted && reraiseChoreo.decision.shotRequest) {
              director?.setShot?.(reraiseChoreo.decision.shotRequest);
              this.syncDirectorMultiFeeds(nowMs);
              this.syncBodyCameraPresetDataset(visual);
            }
          }
          this.lastPokerAiBetStreetKey = betStreetKey;
          this.lastPokerAiBetActorId = lb.actorId;
        }
      }
      if (pSnap?.postHandXRay && pSnap.postHandXRay.winnerSeatIds.length > 1) {
        const splitKey = `${handNum}:split:${pSnap.postHandXRay.winnerSeatIds.join(',')}`;
        if (splitKey !== this.lastPokerSplitPotBeatKey) {
          this.lastPokerSplitPotBeatKey = splitKey;
          this.broadcastDirector.requestPokerStreetBeat?.(
            {
              beat: 'split_pot',
              potAmount: pSnap.postHandXRay.totalPotChips,
            },
            nowMs,
          );
        }
      }
    } else if (visual.gameId === 'blackjack' && this.broadcastDirector) {
      this.broadcastDirector.clearAllInRunoutEquity?.();
      const bjSnap = visual.blackjackBroadcastSnapshot;
      const bjHudNow = visual.blackjackHud;
      const handNum = bjSnap?.handNumber ?? 1;
      // Cut-Card Warning (ZERO camera yank, ZERO flash!) & Shoe Reshuffle Ceremony between hands.
      // [PRODUCER LIVE P0 FIX — Blackjack Shoe Reshuffle Empty-Table Killer]:
      // When the player clicks `Rebet & Deal` right as the shoe reshuffles (e.g. Deal #3/#4 in 1-deck/2-deck),
      // `blackjackRebetAndDeal()` reshuffles AND synchronously deals the NEW hand BEFORE `renderScreen()` runs.
      // Calling `director.triggerBlackjackReshuffleCeremony()` after cards were already dealt swept ALL of the
      // brand-new hand's cards into `CardInstancedPool.sweptBjCardIds` — leaving ZERO cards visible for the entire hand!
      // Only trigger the 3D discard-sweep reshuffle ceremony when the felt has ZERO live dealt cards (`phase === 'betting'`).
      const shoeRem = bjHudNow?.shoeRemaining ?? bjSnap?.shoe?.remainingCards ?? -1;
      const hasLiveBlackjackCardsOnTable = Boolean(
        bjSnap?.dealerUpcard ||
          (visual.pokerBlackjackState?.blackjackDealerCards?.length ?? 0) > 0 ||
          (bjSnap?.humanHands?.some((h) => h.cards.length > 0) ?? false) ||
          (bjHudNow && bjHudNow.phase !== 'betting'),
      );
      if (
        this.prevBlackjackShoeRemaining > 0 &&
        shoeRem > this.prevBlackjackShoeRemaining + 20
      ) {
        this.broadcastDirector.requestBlackjackBeat?.(
          {
            beat: 'shoe_reshuffle',
            dealerSeatOrId: 'dealer',
          },
          nowMs,
        );
        if (!hasLiveBlackjackCardsOnTable) {
          director?.triggerBlackjackReshuffleCeremony?.();
        }
      }
      if (shoeRem >= 0) {
        this.prevBlackjackShoeRemaining = shoeRem;
      }
      if (
        (bjHudNow?.cutCardReached || bjSnap?.shoe?.cutCardReached) &&
        this.lastBlackjackCutCardHand !== handNum
      ) {
        this.lastBlackjackCutCardHand = handNum;
        this.cutCardFlickFiredViaBridge = false;
        this.broadcastDirector.requestBlackjackBeat?.(
          {
            beat: 'cut_card_warning',
            dealerSeatOrId: 'dealer',
          },
          nowMs,
        );
        if (!this.cutCardFlickFiredViaBridge) {
          void this.audioEngine.playBlackjackCutCardFlick?.();
        }
      }
      // Interactive Sideways Double-Down Peel cue (Stage 10 Rock-Steady: fire 250ms silence drop + banner, ZERO camera flip!)
      if (bjHudNow?.doubleDownSqueezePending) {
        const dblKey = `${handNum}:double_peel:${bjHudNow.doubleDownCardId ?? bjHudNow.activeSplitHandIndex}`;
        if (dblKey !== this.lastBjDoublePeelCueKey) {
          this.lastBjDoublePeelCueKey = dblKey;
          this.getAudioExt()?.triggerPreClimaxSilenceDrop?.(250);
          this.broadcastDirector.requestBlackjackBeat?.(
            {
              beat: 'double_down',
              dealerSeatOrId: 'dealer',
              handIndex: bjHudNow.activeSplitHandIndex + 1,
              totalHands: bjHudNow.playerHandTotals.length,
              interactivePeel: true,
            },
            nowMs,
          );
        }
      }
      const bjDealerRival =
        visual.rivals.find((r) => r.seatCompass === 'north' || r.playerId === 'dealer') ??
        visual.rivals[0] ??
        null;
      const bjDealerSeatOrId = bjDealerRival?.playerId ?? 'dealer';
      const peekBeat = bjHudNow?.dealerPeekBeat ?? bjSnap?.dealerPeekBeat ?? 'none';
      const bjPhaseNow = bjHudNow?.phase ?? '';
      if (
        (peekBeat === 'peeking_ace' || peekBeat === 'peeking_ten') &&
        (bjPhaseNow === 'dealer_peek' || bjPhaseNow === '')
      ) {
        const peekKey = `${handNum}:${peekBeat}`;
        if (peekKey !== this.lastBlackjackPeekBeatKey) {
          this.lastBlackjackPeekBeatKey = peekKey;
          // Stage 6 Law 1 (Sticky Stage — Blackjack): Keep straight-on 0° Dealer + Felt locked across
          // routine dealer peek / runout / bust — fire full audio & Broadcast banners without mid-hand camera whips!
          this.broadcastDirector.requestBlackjackBeat?.(
            {
              beat: 'dealer_peek',
              dealerSeatOrId: bjDealerSeatOrId,
            },
            nowMs,
          );
        }
      }
      const triggerDealerBustCelebrate = (total: number) => {
        const bustKey = `${handNum}:dealer_bust:${total}`;
        if (bustKey === this.lastBlackjackDealerBustKey) return;
        this.lastBlackjackDealerBustKey = bustKey;
        const heroBustOutcome = resolveHeroOutcomeOnDealerBust(bjHudNow, bjSnap);
        const heroWonBust = heroBustOutcome.heroWon;
        const bustChoreo = this.broadcastDirector?.requestBlackjackBeat?.(
          {
            beat: 'dealer_bust',
            dealerSeatOrId: bjDealerSeatOrId,
            heroWon: heroWonBust,
            streakCount: heroWonBust ? Math.max(1, bjHudNow?.hotStreakCount ?? 1) : 0,
            payoutText: heroWonBust
              ? `Dealer busts with ${total}!`
              : heroBustOutcome.heroBusted
                ? `Dealer busts (${total}) — you busted earlier`
                : `Dealer busts (${total})`,
          },
          nowMs,
        );
        const survivors = (bjSnap?.tablemates ?? [])
          .filter((tm) => tm.hands.some((h) => h.status !== 'busted' && h.outcome !== 'bust'))
          .map((tm) => ({
            mascotId: tm.mascotId,
            seatCompass: tm.compass as AnySeatCompass,
          }));
        if (heroWonBust) {
          this.lastBlackjackDealerBustCelebratedHand = handNum;
          void this.audioEngine.playBlackjackDealerBustTableCelebrate?.(survivors, false);
        }
        // Stage 6 Law 1 (Sticky Stage — Blackjack): Keep straight-on 0° Dealer + Felt locked on dealer bust!
        // Celebration banners + audio still fire without snapping into a jarring mid-hand split-screen!
        void bustChoreo;
      };
      const dealerRevealed = Boolean(bjSnap?.dealerHoleRevealed);
      const dealerTotal = bjSnap?.dealerTotal ?? null;
      const visibleDealerLabel = bjHudNow?.dealerTotalLabel ?? '';
      const visibleLabelNumMatch = visibleDealerLabel.match(/\d+/);
      const visibleLabelNum = visibleLabelNumMatch ? Number(visibleLabelNumMatch[0]) : null;
      // [BUG-S4-C4-14] NEVER fire `DEALER BUSTS! OVER 21` during step-by-step dealer reveal staging
      // before the busting card actually hits the felt (visibleDealerLabel still says `Soft 16`, etc.)!
      const dealerBustVisibleOnFelt =
        dealerTotal !== null &&
        dealerTotal > 21 &&
        (/^bust\b/i.test(visibleDealerLabel) ||
          (visibleLabelNum !== null && visibleLabelNum > 21) ||
          !visibleDealerLabel ||
          bjPhaseNow === 'hand_over' ||
          visual.phase === 'match_over');
      if (dealerRevealed && !this.prevBlackjackDealerHoleRevealed) {
        if (dealerBustVisibleOnFelt && dealerTotal !== null) {
          triggerDealerBustCelebrate(dealerTotal);
        } else {
          const runoutKey = `${handNum}:dealer_runout`;
          if (runoutKey !== this.lastBlackjackDealerRunoutKey) {
            this.lastBlackjackDealerRunoutKey = runoutKey;
            // Stage 6 Law 1 (Sticky Stage — Blackjack): Keep straight-on 0° Dealer + Felt locked through dealer runout!
            this.broadcastDirector.requestBlackjackBeat?.(
              {
                beat: 'dealer_runout',
                dealerSeatOrId: bjDealerSeatOrId,
              },
              nowMs,
            );
          }
        }
      } else if (dealerRevealed && dealerBustVisibleOnFelt && dealerTotal !== null) {
        triggerDealerBustCelebrate(dealerTotal);
      }
      this.prevBlackjackDealerHoleRevealed = dealerRevealed;
    }

    // 8. Phase 2 Broadcast Hook #5: Live Hand Momentum Audio/Tension Sync across all 8 games
    const warDepthSignal =
      visual.gameId === 'classic_war' && visual.warTieStage?.active
        ? Math.max(1, visual.warTieStage.warDepth || 1)
        : 0;
    const oneCardDangerSignal = Boolean(
      visual.oneCardDangerSeats && visual.oneCardDangerSeats.length > 0,
    );
    const humanSeatScore =
      this.controller?.getSeats?.().find((s) => s.isHuman)?.score ?? 0;
    const moonStalkingSignal = Boolean(
      visual.gameId === 'hearts' &&
        visual.tableTracker?.heartsTracker?.heartsBroken &&
        (visual.rivalryArc?.kind === 'hearts_queen_stalking' ||
          (!visual.tableTracker.heartsTracker.queenTaken &&
            (visual.rivals.some((r) => (r.score ?? 0) >= 13) || humanSeatScore >= 13)) ||
          (visual.tableTracker.heartsTracker.heartsOutRanks?.length ?? 0) >= 8),
    );
    const ginLowDeadwoodSignal = Boolean(
      visual.gameId === 'gin_rummy' &&
        (visual.humanHud?.ginDeadwood?.status === 'knock_ready' ||
          visual.humanHud?.ginDeadwood?.status === 'gin'),
    );
    const isFinalStretchSignal = Boolean(
      visual.gameId === 'classic_war' &&
        visual.diegeticPrompt &&
        /final blitz|sudden-death|blitz sprint/i.test(visual.diegeticPrompt),
    );
    const pokerAllInSignal = Boolean(
      visual.gameId === 'poker_holdem' &&
        (visual.pokerHud?.isAllInRunout || visual.pokerBroadcastSnapshot?.allInRunout),
    );
    const pokerStreetSignal =
      visual.gameId === 'poker_holdem' ? visual.pokerBroadcastSnapshot?.street : undefined;
    const bjDealerPeekSignal = Boolean(
      visual.gameId === 'blackjack' &&
        (visual.blackjackHud?.dealerPeekBeat === 'peeking_ace' ||
          visual.blackjackHud?.dealerPeekBeat === 'peeking_ten'),
    );
    const bjNaturalSignal = Boolean(
      visual.gameId === 'blackjack' &&
        visual.blackjackBroadcastSnapshot?.humanHands?.some((h) => h.isNaturalBlackjack),
    );
    const rawHeatScalar = typeof visual.tableHeat === 'number' ? visual.tableHeat : 0;
    const explicitHeatTier =
      typeof visual.tableHeatTier === 'number'
        ? Math.max(0, Math.min(3, Math.round(visual.tableHeatTier)))
        : typeof visual.pokerBlackjackState?.tableHeatTier === 'number'
          ? Math.max(0, Math.min(3, Math.round(visual.pokerBlackjackState.tableHeatTier)))
          : 0;
    const scalarHeatTier =
      rawHeatScalar >= 0.82 ? 3 : rawHeatScalar >= 0.58 ? 2 : rawHeatScalar >= 0.3 ? 1 : 0;
    const tableHeatTierSignal: 0 | 1 | 2 | 3 = Math.max(explicitHeatTier, scalarHeatTier) as
      | 0
      | 1
      | 2
      | 3;
    this.broadcastDirector?.syncHandMomentum?.(
      {
        warDepth: warDepthSignal,
        oneCardDanger: oneCardDangerSignal,
        moonStalking: moonStalkingSignal,
        ginLowDeadwood: ginLowDeadwoodSignal,
        isFinalStretch: isFinalStretchSignal,
        pokerAllIn: pokerAllInSignal,
        pokerStreet: pokerStreetSignal,
        blackjackDealerPeek: bjDealerPeekSignal,
        blackjackNatural: bjNaturalSignal,
        tableHeatTier: tableHeatTierSignal,
      },
      visual.gameId,
    );

    // 9. Old Maid Auto `eyes_over_cards` Donor Target-Lock via Phase 2 `requestTargetLockFocus`
    //    (auto-respects `protectedMicroWinUntilMs` so `old_maid_pair` NEVER aborts in <250ms,
    //     and respects manual seat-cue focus `[BUG-032]` so tapping `◄ Cleo` stays smoothly on Cleo!)
    const tcActive = Boolean(this.broadcastDirector?.tableCam.getSnapshot().active);
    const manualFocusActive = Boolean(this.tableStage.getCameraFocusState?.()?.manualFocusSeat);
    const isActivePlate06Split = Boolean(
      isAnySplitPreset(director?.getShotState?.().activePreset) ||
        this.broadcastDirector?.getRenderState(nowMs).splitScreen?.active,
    );
    const omPluckDonor =
      this.config.gameId === 'old_maid' &&
      visual.phase === 'playing' &&
      visual.isHumanTurn &&
      !this.activeShowdownSummary &&
      !isActivePlate06Split &&
      !(visual.holdableOldMaidPairCount && visual.holdableOldMaidPairCount > 0)
        ? visual.rivals.find((r) => Boolean(r.allowBlindSlotPick) && r.handCount > 0) ?? null
        : null;
    // Stage 12 Rock-Steady Old Maid (`[S12-OM-01]` & Producer Live P0 Camera Whiplash Fix):
    // - On 3P/4P Old Maid (`visual.rivals.length >= 2`) in TV Broadcast mode: NEVER rip down `2-Up`/`3-Up`
    //   Studio Monitors into `eyes_over_cards` or `releaseCamera(320)`! Keep permanent Studio Monitors locked
    //   with ONLY the active donor highlighted (`activeSeatId: omPluckDonor?.playerId ?? null`).
    // - On 2P Old Maid (`visual.rivals.length === 1`) in TV Broadcast mode: keep dead-steady `iso_actor_0deg`
    //   (`preserveFeltContext: true`) instead of zooming in/out of `eyes_over_cards` on every draw!
    // - Only Classic Seated (`steady`) mode keeps seated head-turn donor focus.
    const isOldMaidBroadcastSteady = Boolean(
      visual.gameId === 'old_maid' && getCameraIntensity(this.save) !== 'steady',
    );
    if (isOldMaidBroadcastSteady && !tcActive && !manualFocusActive) {
      this.oldMaidEyesOverCardsDonor = null;
      if (visual.rivals.length >= 2) {
        this.broadcastDirector?.activateStudioMonitorsForMatch?.(
          {
            gameId: 'old_maid',
            activeSeatId: omPluckDonor?.playerId ?? null,
            emitLowerThird: false,
          },
          nowMs,
        );
        if (director?.getShotState?.().activePreset !== 'overhead_felt_action') {
          director?.setShot?.({
            preset: 'overhead_felt_action',
            steepTableOnlyOverhead: true,
            shallowDofBokeh: false,
            blendMs: 0,
            holdMs: 0,
          });
        }
        this.syncDirectorMultiFeeds(nowMs);
        this.syncBodyCameraPresetDataset(visual);
      } else if (visual.rivals.length === 1 && !visual.oldMaidHud?.isFinalTwo) {
        if (director?.getShotState?.().activePreset !== 'iso_actor_0deg') {
          director?.setShot?.({
            preset: 'iso_actor_0deg',
            focusSeatOrId: visual.rivals[0].playerId,
            preserveFeltContext: true,
            steepTableOnlyOverhead: false,
            shallowDofBokeh: false,
            blendMs: 0,
            holdMs: 0,
          });
          this.syncBodyCameraPresetDataset(visual);
        }
      }
    } else if (omPluckDonor && !tcActive && !manualFocusActive) {
      const donorCompass = omPluckDonor.seatCompass ?? omPluckDonor.compass ?? 'north';
      const donorKey = `${omPluckDonor.playerId}:${donorCompass}`;
      const alreadyFramingDonor =
        this.oldMaidEyesOverCardsDonor === donorKey &&
        director?.getShotState?.().activePreset === 'eyes_over_cards';
      if (!alreadyFramingDonor) {
        const lockDec = this.broadcastDirector?.requestTargetLockFocus?.(
          {
            focusSeatOrId: omPluckDonor.playerId,
            seatCompass: donorCompass,
            gameId: 'old_maid',
            blendMs: 340,
            holdMs: 0,
          },
          nowMs,
        );
        if (lockDec?.accepted && lockDec.shotRequest) {
          this.oldMaidEyesOverCardsDonor = donorKey;
          director?.setShot?.(lockDec.shotRequest);
          this.syncBodyCameraPresetDataset(visual);
        }
      }
    } else if (this.oldMaidEyesOverCardsDonor !== null) {
      this.oldMaidEyesOverCardsDonor = null;
      this.broadcastDirector?.setOldMaidHoverTension?.(null, 0.5, 0, performance.now());
      if (
        !tcActive &&
        !this.activeShowdownSummary &&
        director?.getShotState?.().activePreset === 'eyes_over_cards'
      ) {
        director.releaseCamera(320);
      }
    }

    // 9.5. Portrait Go Fish Target-Lock ("Ask Cam"): swing smoothly onto locked rival on human turn!
    this.syncGoFishTargetLockCamera(visual, false, true);

    // 10. Quiet Per-Game TV Show Broadcast Bug (suppresses redundant pills in War/standard Gin/Go Fish/normal Crazy 8s,
    //     while surfacing Oklahoma Gin `KNOCK ≤ X` / `GIN ONLY` / `♠ 2×` & Action Club `↻ CW` / `↺ CCW` + Jack Reverse flash!)
    if (visual.gameId === 'crazy_eights') {
      const dirMatch = visual.tableTracker?.sheetSubtitle?.match(/Turn Order:\s*(CW|CCW)\b/i);
      const liveDir = dirMatch ? (dirMatch[1].toLowerCase() as 'cw' | 'ccw') : null;
      if (liveDir) {
        if (this.lastActionClubTurnDir !== null && liveDir !== this.lastActionClubTurnDir) {
          this.actionClubDirectionReversedThisHand = true;
          this.actionClubReverseFlashSeq = (this.actionClubReverseFlashSeq ?? 0) + 1;
        } else if (this.lastActionClubTurnDir === null && liveDir === 'ccw') {
          this.actionClubDirectionReversedThisHand = true;
          this.actionClubReverseFlashSeq = Math.max(1, this.actionClubReverseFlashSeq ?? 0);
        }
        this.lastActionClubTurnDir = liveDir;
      }
    }
    const bugOpts = {
      oldMaidEyesOverCardsActive: Boolean(omPluckDonor && !tcActive),
      actionClubDirectionChanged: this.actionClubDirectionReversedThisHand,
      actionClubReverseFlashSeq: this.actionClubReverseFlashSeq ?? 0,
    };
    const showLiveBug = shouldShowLiveBroadcastGameBug(visual, bugOpts);
    this.broadcastDirector?.setGameBug(
      showLiveBug ? buildBroadcastGameBug(visual, bugOpts) : null,
    );

    this.renderBroadcastHud();
  }

  private resolveActiveCpuCompass(): SeatCompass {
    if (!this.controller) return 'north';
    if (this.config.gameId === 'blackjack') {
      const bjVis = this.controller.getVisualState?.();
      if (bjVis) {
        const normVis = normalizeCasinoVisualState(bjVis);
        const activeBjRival = normVis.rivals.find((r) => r.isActiveTurn);
        if (activeBjRival?.seatCompass) return activeBjRival.seatCompass;
      }
    }
    const seats = this.controller.getSeats();
    const activeCpu = seats.find((s) => !s.isHuman && s.isActiveTurn);
    return activeCpu?.seatCompass ?? resolveSeatCompass(1, this.config.playerCount);
  }

  private resolveActiveCpuSpatialCompass(): AnySeatCompass {
    if (!this.controller) return 'north';
    const rawVis = this.controller.getVisualState?.();
    const normVis = rawVis && this.config.gameId === 'blackjack' ? normalizeCasinoVisualState(rawVis) : rawVis;
    const activeRival = normVis?.rivals.find((r) => r.isActiveTurn);
    if (activeRival?.seatCompass6Max) return activeRival.seatCompass6Max;
    if (activeRival?.seatCompass) return activeRival.seatCompass;
    return this.resolveActiveCpuCompass();
  }

  private playStepAudioAndFlight(res: StepExecutionResult, seatCompass: AnySeatCompass): void {
    const activeSpatialCompass: AnySeatCompass = res.rivalAction?.compass ?? seatCompass;
    if (res.rivalAction) {
      this.dispatchRivalActionBeat(res.rivalAction);
    }
    // Stage 4 Producer Mandate: 100% ZERO talking / spoken call audio — visual action statements & crisp tactile SFX only!

    const CHIP_TRANSFER_STYLE_BY_KIND: Partial<Record<string, ChipTransferSpec['style']>> = {
      all_in: 'all_in_splash',
      pot_sweep: 'pot_sweep',
      bj_wager: 'bj_wager',
      bj_payout: 'blackjack_payout',
      bj_insurance: 'bj_insurance',
      bj_loss: 'bj_loss',
    };
    const directorForCasino = this.tableStage.getDirectorApi?.();
    let handledChipTellAudio = false;
    if (res.chipTransferEvents && res.chipTransferEvents.length > 0) {
      for (const ct of res.chipTransferEvents) {
        const style: ChipTransferSpec['style'] = CHIP_TRANSFER_STYLE_BY_KIND[ct.kind] ?? 'bet_slide';
        directorForCasino?.triggerChipTransfer?.({
          from: ct.fromSeat,
          to: ct.toSeatOrPot,
          amount: ct.amountChips,
          style,
          ...(typeof ct.tellSloppiness01 === 'number'
            ? { tellSloppiness01: ct.tellSloppiness01 }
            : {}),
        });
        if (
          ct.kind === 'bet' ||
          ct.kind === 'call' ||
          ct.kind === 'raise' ||
          ct.kind === 'all_in' ||
          ct.kind === 'bj_wager'
        ) {
          const chipSeat: AnySeatCompass =
            ct.fromSeat !== 'pot' && ct.fromSeat !== 'house'
              ? ct.fromSeat
              : activeSpatialCompass;
          const pokerAudioDirect = this.getAudioExt();
          if (
            this.config.gameId === 'poker_holdem' &&
            ct.kind !== 'bj_wager' &&
            typeof pokerAudioDirect.playPokerBetAction === 'function'
          ) {
            handledChipTellAudio = true;
            const livePotNow = this.controller?.getVisualState?.()?.pokerHud?.potSize ?? 0;
            const potBefore = Math.max(1, livePotNow - Math.max(0, ct.amountChips ?? 0));
            const betRatioPot =
              typeof ct.amountChips === 'number' && ct.amountChips > 0
                ? ct.amountChips / potBefore
                : undefined;
            void pokerAudioDirect.playPokerBetAction(
              ct.kind,
              chipSeat,
              betRatioPot !== undefined ? { betRatioPot } : undefined,
            );
          } else if (typeof this.audioEngine.playChipBetWithTell === 'function') {
            handledChipTellAudio = true;
            const tellTier: 'single' | 'stack' | 'all_in' =
              ct.kind === 'all_in' ? 'all_in' : ct.amountChips >= 50 ? 'stack' : 'single';
            void this.audioEngine.playChipBetWithTell(
              tellTier,
              ct.tellSloppiness01 ?? 0,
              chipSeat,
            );
          }
        }
        // Stage 9 Rock-Steady Hold'em Law: NEVER yank multi-rival Studio Monitors into a chip-rail macro
        // on an uncalled shove; Plate 05 All-In Split-Screen owns called All-In climaxes cleanly!
        const hasMultiRivalMonitorsNow = Boolean(
          this.broadcastDirector?.getRenderState?.(performance.now())?.dualMonitors?.active,
        );
        if (
          this.config.gameId === 'poker_holdem' &&
          ct.kind === 'all_in' &&
          !hasMultiRivalMonitorsNow &&
          getCameraIntensity(this.save) !== 'steady' &&
          this.broadcastDirector &&
          !this.broadcastDirector.hasActiveProtectedShot(performance.now())
        ) {
          const chipMac = this.getBroadcastExt()?.requestChipRailMacro?.(
            { gameId: this.config.gameId, focusSeatOrId: res.rivalAction?.seatId ?? null, holdMs: 1900 },
            performance.now(),
          );
          if (chipMac?.accepted && chipMac.shotRequest) {
            directorForCasino?.setShot?.(
              chipMac.shotRequest as Parameters<NonNullable<typeof directorForCasino>['setShot']>[0],
            );
          }
        }
      }
    }

    let handledPokerBetActionAudio = false;
    if (this.config.gameId === 'poker_holdem' && !handledChipTellAudio) {
      const pIntent = res.spokenCall?.intent;
      if (
        pIntent === 'check' ||
        pIntent === 'fold' ||
        pIntent === 'call' ||
        pIntent === 'raise' ||
        pIntent === 'all_in'
      ) {
        const pokerAudioExt = this.getAudioExt();
        if (typeof pokerAudioExt.playPokerBetAction === 'function') {
          handledPokerBetActionAudio = true;
          void pokerAudioExt.playPokerBetAction(pIntent, activeSpatialCompass);
        }
        if (pIntent === 'check' && res.rivalAction?.seatId) {
          (
            directorForCasino as
              | (typeof directorForCasino & { triggerRivalCheckTap?: (seatOrId: string) => void })
              | undefined
          )?.triggerRivalCheckTap?.(res.rivalAction.seatId);
        }
      }
    }

    let handledBlackjackShoeSlide = false;
    if (res.streetDealEvent) {
      if (res.streetDealEvent.street === 'flop') {
        void this.audioEngine.playPokerFlopCascade?.(120, undefined, true);
      } else {
        const isAllInSweat = Boolean(this.controller?.getVisualState?.().pokerHud?.isAllInRunout);
        void this.audioEngine.playPokerStreetReveal?.(res.streetDealEvent.street, isAllInSweat);
      }
    }
    if (
      typeof res.blackjackShoeDealCount === 'number' &&
      res.blackjackShoeDealCount > 0 &&
      typeof this.audioEngine.playBlackjackShoeHit === 'function'
    ) {
      handledBlackjackShoeSlide = true;
      void this.audioEngine.playBlackjackShoeHit(
        Math.min(4, Math.max(0, res.blackjackShoeDealCount - 1)),
        activeSpatialCompass,
      );
    }
    if (this.config.gameId === 'blackjack' && res.rivalAction) {
      const bjActTxt = `${res.actionStatement?.headline ?? ''} ${res.rivalAction.actionKey ?? ''}`.toUpperCase();
      const bjCpuAud = this.getAudioExt() as
        | (ReturnType<typeof this.getAudioExt> & {
            playBlackjackAction?: (
              a: 'bet' | 'hit' | 'stand' | 'double' | 'split' | 'insurance' | 'bust',
              c?: AnySeatCompass,
            ) => void;
          })
        | undefined;
      if (/\bBUST/.test(bjActTxt)) {
        void bjCpuAud?.playBlackjackAction?.('bust', activeSpatialCompass);
      } else if (/\bDOUBLE/.test(bjActTxt)) {
        void bjCpuAud?.playBlackjackAction?.('double', activeSpatialCompass);
      } else if (/\bSPLIT/.test(bjActTxt)) {
        void bjCpuAud?.playBlackjackAction?.('split', activeSpatialCompass);
      } else if (/\bSTAND/.test(bjActTxt)) {
        void bjCpuAud?.playBlackjackAction?.('stand', activeSpatialCompass);
      } else if (!handledBlackjackShoeSlide && /\bHIT/.test(bjActTxt)) {
        void bjCpuAud?.playBlackjackAction?.('hit', activeSpatialCompass);
      }
    }
    if (
      typeof res.blackjackSideBetWinMultiplier === 'number' &&
      res.blackjackSideBetWinMultiplier > 0
    ) {
      void this.audioEngine.playBlackjackSideBetWin?.(res.blackjackSideBetWinMultiplier);
    }

    const isGinRivalDrawAudioStep = Boolean(
      this.config.gameId === 'gin_rummy' &&
        (res.actionStatement?.actorSeatId && res.actionStatement.actorSeatId !== 'human') &&
        /\b(DRAWS\s+STOCK|TAKES\b)/i.test(res.actionStatement.headline ?? ''),
    );
    const ginHumanDrawKind: 'discard_snatch' | 'stock_pull' | null =
      this.config.gameId === 'gin_rummy' &&
      (!res.actionStatement?.actorSeatId || res.actionStatement.actorSeatId === 'human')
        ? res.flight?.from === 'discard' ||
          /\bYOU\s+TAKE\b/i.test(res.actionStatement?.headline ?? '')
          ? 'discard_snatch'
          : res.flight?.from === 'pond' ||
              /\bYOU\s+DRAW\s+STOCK\b/i.test(res.actionStatement?.headline ?? '')
            ? 'stock_pull'
            : null
        : null;
    if (ginHumanDrawKind) {
      const ginHumanAud = this.getAudioExt() as
        | (ReturnType<typeof this.getAudioExt> & {
            playGinDrawAction?: (kind: 'discard_snatch' | 'stock_pull', compass?: AnySeatCompass) => void;
          })
        | undefined;
      void ginHumanAud?.playGinDrawAction?.(ginHumanDrawKind, 'south');
    }
    const isGinDrawHandledByStage10 = isGinRivalDrawAudioStep || ginHumanDrawKind !== null;
    // Stage 11 R2 Audio P2 Fix: Suppress duplicate 4ms `card_slide` when clicking a Hearts Pass-3 card
    // right after `triggerHandFanScrubAudio()` already played the lift slide, AND never double-fire raw
    // `ev === 'card_slide'` after `res.useSurfaceCardSlide` already played `playSeatedCardAction('slide')`!
    const isRecentHeartsPassScrub = Boolean(
      this.config.gameId === 'hearts' &&
        this.controller?.getVisualState?.()?.phase === 'passing_cards' &&
        performance.now() - this.lastHandScrubTsMs < 85,
    );
    const hasMeldThump = res.audioEvents.includes('book_thump');
    let playedSurfaceCardSlide = false;
    if (hasMeldThump) {
      void this.audioEngine.playSeatedCardAction('meld', activeSpatialCompass);
    } else if (res.useSurfaceCardSlap) {
      void this.audioEngine.playSeatedCardAction('slap', activeSpatialCompass);
    } else if (res.useSurfaceCardSlide && !isGinDrawHandledByStage10 && !isRecentHeartsPassScrub) {
      playedSurfaceCardSlide = true;
      void this.audioEngine.playSeatedCardAction('slide', activeSpatialCompass);
    }

    if (this.config.gameId === 'hearts') {
      // Strictly gate Q♠ shock on face-up trick plays onto the felt (`discard` / `centerCardId`),
      // NEVER during 3-card pass flights (`to: { rivalId }` / `to: 'human'`) which would false-fire
      // `Q♠ DROPPED!` and permanently silence the real trick drop later in the hand!
      const isTrickDropQSpade = (f: { card: Card; faceUp?: boolean; to: unknown }): boolean =>
        f.card.suit === 'spades' &&
        f.card.rank === 12 &&
        Boolean(f.faceUp) &&
        (f.to === 'discard' ||
          (typeof f.to === 'object' && f.to !== null && 'centerCardId' in f.to));
      const qSpadeFlight =
        res.flights?.find(isTrickDropQSpade) ??
        (res.flight && isTrickDropQSpade(res.flight) ? res.flight : null);
      if (qSpadeFlight && this.controller?.getVisualState?.()?.phase !== 'passing_cards') {
        const actorFrom =
          typeof qSpadeFlight.from === 'string'
            ? qSpadeFlight.from
            : qSpadeFlight.from && typeof qSpadeFlight.from === 'object' && 'rivalId' in qSpadeFlight.from
              ? (qSpadeFlight.from as { rivalId: string }).rivalId
              : undefined;
        this.triggerHeartsQueenOfSpadesShockBeat(
          actorFrom,
          performance.now(),
          res.completedTrickHold?.winnerId,
        );
      }
    }

    if (res.warTieStage?.stage === 'tie_clash') {
      void this.audioEngine.playShowdownStinger('war_tie');
    }

    const pendingMicroBeat = this.controller?.getVisualState().microVictoryBeat;
    const hasPendingBespokeMicroWin = Boolean(
      pendingMicroBeat &&
        pendingMicroBeat.id !== this.lastMicroVictoryId &&
        (pendingMicroBeat.kind === 'go_fish_book' ||
          pendingMicroBeat.kind === 'old_maid_pair' ||
          pendingMicroBeat.kind === 'gin_meld_formed' ||
          pendingMicroBeat.kind === 'wild_eight_slam'),
    );
    const bjVisForAudio =
      this.config.gameId === 'blackjack' ? this.controller?.getVisualState() : null;
    const curBjHandForAudio = bjVisForAudio?.blackjackBroadcastSnapshot?.handNumber ?? -1;
    const heroWonBjDealerBustForAudio = bjVisForAudio
      ? resolveHeroOutcomeOnDealerBust(
          bjVisForAudio.blackjackHud,
          bjVisForAudio.blackjackBroadcastSnapshot,
        ).heroWon
      : false;
    const suppressRawBjDealerBust = Boolean(
      this.config.gameId === 'blackjack' &&
        (this.lastBlackjackDealerBustCelebratedHand === curBjHandForAudio ||
          !heroWonBjDealerBustForAudio ||
          (Boolean(this.broadcastDirector) &&
            typeof this.audioEngine.playBlackjackDealerBustTableCelebrate === 'function')),
    );
    const gfHumanAskEx =
      this.config.gameId === 'go_fish' ? res.actionStatement?.goFishExchange : undefined;
    if (
      gfHumanAskEx &&
      gfHumanAskEx.askerSeatId === 'human' &&
      (gfHumanAskEx.beat === 'ask' ||
        gfHumanAskEx.beat === 'reply_hit' ||
        gfHumanAskEx.beat === 'reply_miss')
    ) {
      const gfTargetCompass =
        this.controller && gfHumanAskEx.targetSeatId
          ? this.resolveCompassForSeatId(this.controller.getVisualState(), gfHumanAskEx.targetSeatId)
          : activeSpatialCompass;
      void this.getAudioExt().playGoFishBeat?.('ask', gfTargetCompass);
    }
    for (const ev of res.audioEvents) {
      if (ev === 'book_thump') continue;
      // Producer Zero-Action-Music Mandate: NEVER fire cartoon chimes/fanfares (`cap_fanfare`, `trio_chime`, `hook_*`, `mascot_*`) on gameplay actions!
      if (
        ev === 'cap_fanfare' ||
        ev === 'trio_chime' ||
        ev === 'hook_call' ||
        ev === 'hook_win' ||
        ev === 'hook_miss' ||
        String(ev).startsWith('mascot_')
      ) {
        if ((ev === 'cap_fanfare' || ev === 'trio_chime') && !hasPendingBespokeMicroWin) {
          void this.audioEngine.play('book_thump', { seatCompass: activeSpatialCompass, gain: 0.56 });
        }
        continue;
      }
      if (ev === 'poker_hole_squeeze' && this.isContinuousCardSqueezeActive) continue;
      if (ev === 'blackjack_dealer_bust' && suppressRawBjDealerBust) continue;
      if (ev === 'blackjack_shoe_slide' && handledBlackjackShoeSlide) continue;
      if (
        ev === 'card_slide' &&
        (isGinDrawHandledByStage10 || playedSurfaceCardSlide || isRecentHeartsPassScrub)
      ) {
        continue;
      }
      // Stage 10 Audio-Visual Sync (`[S10-AUD-ALPHA-02]` Audio `086ef4f8` Catch): Blackjack settlement stings
      // (`playHandOutcomeSting`, `blackjack_dealer_bust.mp3`, `hand_loss_cadence`) own ceramic chip sweeps cleanly —
      // skip raw `res.audioEvents` `chip_pot_sweep` so it NEVER double-fires or fires 2.4s early!
      if (ev === 'chip_pot_sweep' && this.config.gameId === 'blackjack') continue;
      // Stage 9 Audio-Visual Sync (`[S9-AUD-ALPHA-01]` Audio `086ef4f8` Catch): On live Hold'em card Showdowns,
      // defer `chip_pot_sweep` until AFTER the 250ms silence drop + 1-by-1 rival card flips finish!
      if (
        ev === 'chip_pot_sweep' &&
        this.config.gameId === 'poker_holdem' &&
        (this.controller
          ?.getVisualState?.()
          ?.pokerHud?.showdownReveal?.revealedRivalHands?.some((r) => !r.mucked) ??
          false)
      ) {
        continue;
      }
      if (
        (handledChipTellAudio || handledPokerBetActionAudio) &&
        (ev === 'chip_bet_single' ||
          ev === 'chip_stack_push' ||
          ev === 'chip_all_in_shove' ||
          ev === 'poker_check_tap' ||
          ev === 'poker_muck_fold')
      ) {
        continue;
      }
      if (ev === 'pond_splash') {
        if (this.deferGoFishBeat2Audio) {
          continue;
        }
        const goFishPondAudio = this.getAudioExt();
        if (typeof goFishPondAudio.playGoFishBeat === 'function') {
          void goFishPondAudio.playGoFishBeat('go_fish', activeSpatialCompass);
          continue;
        }
      }
      if (ev === 'card_riffle') {
        // Stage 11 R2 Audio Anti-Collision: On Hearts Pass-3 commit (`human -> rival` + `rival -> human`),
        // `playHeartsPassExchange` already plays the directional 3-card fan whoosh + incoming tuck snap —
        // skip the generic 8-card `playDealCascade` so it never collides on top!
        const isHeartsPassExchangeStep = Boolean(
          this.config.gameId === 'hearts' &&
            res.flights?.some((f) => f.from === 'human') &&
            res.flights?.some((f) => f.to === 'human'),
        );
        if (isHeartsPassExchangeStep) {
          continue;
        }
        if (this.config.gameId === 'classic_war') {
          const hasWarRecycleBeat = Boolean(
            res.directorBeats?.some((b) => b.kind === 'war_recycle_won_pile'),
          );
          if (!hasWarRecycleBeat) {
            void this.audioEngine.play('card_riffle');
          }
        } else {
          void this.audioEngine.playDealCascade(
            estimateDealCascadeCount(this.config.gameId),
            scaleMsByGamePace(46, this.save),
          );
        }
        continue;
      }
      void this.audioEngine.play(ev, { seatCompass: activeSpatialCompass });
    }

    const paceMult = getGamePaceMultiplier(this.save);
    const director = this.tableStage.getDirectorApi?.();
    const arrivalCardIds: string[] = [];
    if (res.flights && res.flights.length > 0) {
      let heroPeelTriggered = false;
      for (const spec of res.flights) {
        this.tableStage.triggerCardFlightSpec(spec, paceMult);
        if (spec.faceUp && spec.card?.id) {
          arrivalCardIds.push(spec.card.id);
        }
        // Universal Hero Pickup Peel on human stock/pond/blind draws!
        if (!heroPeelTriggered && spec.to === 'human' && spec.from !== 'human') {
          heroPeelTriggered = true;
          director?.triggerHeroPickupPeel?.(
            spec.card,
            spec.from,
            Math.max(220, scaleMsByGamePace(340, this.save)),
          );
        }
      }
    } else if (res.flight) {
      this.tableStage.triggerCardFlight(
        res.flight.card,
        res.flight.faceUp,
        res.flight.from,
        res.flight.to,
        Math.max(220, scaleMsByGamePace(440, this.save)),
      );
      if (res.flight.faceUp && res.flight.card?.id) {
        arrivalCardIds.push(res.flight.card.id);
      }
      if (res.flight.to === 'human' && res.flight.from !== 'human') {
        director?.triggerHeroPickupPeel?.(
          res.flight.card,
          res.flight.from,
          Math.max(220, scaleMsByGamePace(340, this.save)),
        );
      }
    }
    if (arrivalCardIds.length > 0) {
      const arrivalTone =
        this.config.gameId === 'hearts' && arrivalCardIds.includes('spades-12')
          ? 'crimson'
          : this.config.gameId === 'crazy_eights' && arrivalCardIds.some((id) => id.endsWith('-8'))
            ? 'wild'
            : 'gold';
      director?.highlightRecentCardIds?.(arrivalCardIds, {
        durationMs: 1350,
        tone: arrivalTone,
      });
    }
    if (pendingMicroBeat && pendingMicroBeat.id !== this.lastMicroVictoryId) {
      if (pendingMicroBeat.kind === 'go_fish_book') {
        this.getAudioExt().triggerPreClimaxSilenceDrop?.(250);
        director?.triggerImpactMicroJuice?.('book');
      } else if (pendingMicroBeat.kind === 'old_maid_pair') {
        director?.triggerImpactMicroJuice?.('pair');
      } else if (pendingMicroBeat.kind === 'hearts_qspade') {
        director?.triggerImpactMicroJuice?.('hearts_queen');
      } else if (pendingMicroBeat.kind === 'wild_eight_slam') {
        director?.triggerImpactMicroJuice?.('wild_eight');
      }
    } else if (res.warTieStage?.stage === 'tie_clash') {
      director?.triggerImpactMicroJuice?.('war_clash');
    }
  }

  private activeCpuBeatFloorMs = 260;

  private hastenActiveCpuBeat(): void {
    if (!this.activeCpuBeatWakeup) return;
    // Enforce minimum physical flight floor AND never chop the >= 420ms post-human laydown settle beat!
    const wake = this.activeCpuBeatWakeup;
    const now = performance.now();
    const elapsed = now - this.activeCpuBeatStartMs;
    const remainingSettle = Math.max(0, this.humanLaydownSettleUntilMs - now);
    const remainingFloor = Math.max(remainingSettle, this.activeCpuBeatFloorMs - elapsed);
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
    const director = this.tableStage.getDirectorApi?.();
    if (this.controller.isCpuTurn()) {
      director?.setRivalTurnHandDip?.(true);
    }

    try {
      const firstCpuFollowsHumanLaydown = this.lastHumanLaidCardBeforeCpu;
      this.lastHumanLaidCardBeforeCpu = false;

      // Honor any remaining >= 420ms post-human laydown settle beat BEFORE the first CPU wakes up or pans!
      // Skip redundant `getRecommendedCpuPreLeadMs()` when `handleUserResult` just completed the full post-human settle beat.
      if (this.controller.isCpuTurn()) {
        this.isResolving = true;
        const remainingHumanSettleMs = Math.max(
          0,
          Math.ceil(this.humanLaydownSettleUntilMs - performance.now()),
        );
        const openingWaitMs = firstCpuFollowsHumanLaydown
          ? remainingHumanSettleMs
          : Math.max(
              remainingHumanSettleMs,
              scaleMsByGamePace(this.controller.getRecommendedCpuPreLeadMs(), this.save),
            );
        if (openingWaitMs > 0) {
          await this.awaitCpuBeat(openingWaitMs, token, Math.max(90, remainingHumanSettleMs));
        }
        this.humanLaydownSettleUntilMs = 0;
        this.markCpuLoopProgress();
        if (!this.controller || token !== this.runToken || this.isFolioOpen) return;
      }

      let safetyIterations = 0;
      let prevFocusedCpuId: string | null = null;
      while (
        this.controller &&
        token === this.runToken &&
        !this.isFolioOpen &&
        this.controller.isCpuTurn()
      ) {
        safetyIterations += 1;
        this.cpuStepSeq += 1;
        this.clearCardLandingTimer();
        const currentStepSeq = this.cpuStepSeq;
        if (safetyIterations > 96) {
          console.warn('[ClassicsApp] CPU turn loop exceeded safety iteration bound — forcing recovery.');
          this.controller.recoverStuckCpuTurnFallback();
          break;
        }
        this.isResolving = true;
        this.clearSlowPlayNeedleTimer();
        director?.setRivalTurnHandDip?.(true);

        let stepRes: StepExecutionResult;
        const cpuCompass = this.resolveActiveCpuCompass();
        const cpuSpatialCompass = this.resolveActiveCpuSpatialCompass();
        let timing: HumanTimingDecisionSpec | null = null;
        let activeCpuId: string | null = null;
        let activeMascotId: MascotId | undefined = undefined;
        try {
          // Beat 1: Human-like Entropy-Driven Deliberation, Thinking Fidgets, Motivated Camera & Parallel Bystanders
          activeCpuId = this.controller.getActiveCpuPlayerId() ?? null;
          activeMascotId = this.controller.getActiveCpuMascotId();
          const pacePreset = getPacePreset(this.save);
          timing = this.controller.evaluateHumanTimingDecision(
            pacePreset,
            this.controller.getHumanTempoEmaMs(),
          );
          const drama = this.controller.evaluateActiveCpuDecisionDrama();
          const nowMs = performance.now();

          this.broadcastDirector?.watchdog.startBeat(
            `cpu-${token}-${safetyIterations}`,
            timing.leaseMs,
            nowMs,
          );
          this.markCpuLoopProgress(timing.leaseMs);
          this.broadcastDirector?.banterQueue.advanceTurn();

          // Dispatch parallel bystander micro-reactions while active rival deliberates
          if (timing.bystanderReactions.length > 0 && director?.triggerBystanderReaction) {
            for (const br of timing.bystanderReactions) {
              director.triggerBystanderReaction(
                br.seatId,
                mapBystanderExprToDirector(br.expr),
                br.delayMs,
                br.durationMs,
              );
            }
          }

          // Drive physical thinking phases, fidgets, bystander gaze + subtle Stage 6 pre-action card-rustle foley!
          // Skip fake thinking pause & camera bounce on direct Go Fish Beat-2 replies or silent face-down pond pulls!
          const isDirectGoFishFollowup =
            this.config.gameId === 'go_fish' && this.controller.isGoFishDirectFollowupStep();
          const stageExt = this.getTableStageExt();
          if (activeCpuId && !isDirectGoFishFollowup) {
            director?.onRivalThinkingStart?.(activeCpuId, 1650);
            stageExt.setRivalThinkingPhase?.(activeCpuId, 'scanning_hand');
            stageExt.setBystanderWatchTarget?.({ seatId: activeCpuId, eventKind: 'speaking' });
            director?.setRivalThinkingFidget?.(
              activeCpuId,
              timing.decisionEntropy,
              timing.falsePull,
            );
            const livePacePreThink = getTablePace(this.save);
            if (livePacePreThink !== 'fast') {
              const fidgetAudioExt = this.getAudioExt();
              const isCasinoGameNow =
                this.config.gameId === 'poker_holdem' || this.config.gameId === 'blackjack';
              if (typeof fidgetAudioExt.playRivalThinkFidget === 'function') {
                const armedFidgetToken = token;
                const fidgetSeatNow = cpuSpatialCompass;
                const fidgetMascotNow = activeMascotId;
                const fidgetEntropyNow = timing.decisionEntropy;
                setTimeout(() => {
                  if (
                    this.mode !== 'table' ||
                    armedFidgetToken !== this.runToken ||
                    this.isFolioOpen
                  ) {
                    return;
                  }
                  void fidgetAudioExt.playRivalThinkFidget?.(fidgetSeatNow, fidgetMascotNow, {
                    isCasino: isCasinoGameNow,
                    intensity01: fidgetEntropyNow,
                  });
                }, 280);
              } else if (timing.falsePull) {
                void this.audioEngine.playRivalDecoyFiddle(cpuCompass, activeMascotId);
              }
            } else if (timing.falsePull) {
              void this.audioEngine.playRivalDecoyFiddle(cpuCompass, activeMascotId);
            }
          }

          const omProwlTarget =
            this.config.gameId === 'old_maid' ? this.controller.getOldMaidCpuPreviewTarget() : null;
          const isFirstCpuAfterHuman = safetyIterations === 1 && firstCpuFollowsHumanLaydown;
          const curVisBeforeTurn = this.controller.getVisualState();
          const recBeatBefore = curVisBeforeTurn.northStarTelemetry?.recommendedCameraBeat;
          const liveTablePace: TablePaceSetting = getTablePace(this.save);
          const isTankBeatNow = Boolean(
            recBeatBefore?.isTankDecision || timing.tier === 'dramatic' || drama.tier === 'big_decision',
          );
          const isBjDealerAutoReveal =
            recBeatBefore?.reason === 'blackjack_dealer_reveal_overhead';
          const naturalThinkFromGameplay = (
            recBeatBefore as (typeof recBeatBefore & { naturalThinkMs?: number }) | undefined
          )?.naturalThinkMs;
          const rawThinkMs = isBjDealerAutoReveal
            ? liveTablePace === 'fast'
              ? 240
              : liveTablePace === 'relaxed'
                ? 960
                : 760
            : typeof naturalThinkFromGameplay === 'number' &&
                Number.isFinite(naturalThinkFromGameplay) &&
                naturalThinkFromGameplay > 0
              ? resolvePreActionThinkDelayMs(naturalThinkFromGameplay, liveTablePace, isTankBeatNow, true)
              : recBeatBefore &&
                  Number.isFinite(recBeatBefore.preActionThinkMs) &&
                  recBeatBefore.preActionThinkMs > 0
                ? resolvePreActionThinkDelayMs(
                    recBeatBefore.preActionThinkMs,
                    liveTablePace,
                    isTankBeatNow,
                    true,
                  )
                : resolveEnforcedCpuThinkMs(timing, drama.thinkMs, pacePreset, isFirstCpuAfterHuman);
          // Goldilocks Human-Tempo Calibration (Clubhouse Games / Hoyle / PokerStars UX benchmark):
          // Pre-action think glance: `500–880ms` routine (`440–660ms` Go Fish pre-ask, `1,100–1,500ms` big Poker tank)
          // in default Broadcast so turns feel lively, organic, and responsive — NEVER sluggish!
          const mascotSpreadSeed =
            ((activeMascotId ? activeMascotId.charCodeAt(0) * 19 + activeMascotId.length * 37 : 29) +
              safetyIterations * 53 +
              Math.round((timing.decisionEntropy ?? 0.5) * 100)) %
            100;
          const organicFrac01 = mascotSpreadSeed / 99;
          const isGoFishPreAsk = this.config.gameId === 'go_fish';
          const organicRoutineTargetMs =
            isBjDealerAutoReveal || liveTablePace === 'fast'
              ? 0
              : liveTablePace === 'relaxed'
                ? Math.round(
                    isTankBeatNow
                      ? 1600 + organicFrac01 * 480
                      : isGoFishPreAsk
                        ? 720 + organicFrac01 * 340
                        : 880 + organicFrac01 * 460,
                  )
                : Math.round(
                    isTankBeatNow
                      ? 1220 + organicFrac01 * 420
                      : isGoFishPreAsk
                        ? 620 + organicFrac01 * 240
                        : 680 + organicFrac01 * 380,
                  );
          const effectiveThinkMs = isDirectGoFishFollowup
            ? 0
            : isBjDealerAutoReveal || liveTablePace === 'fast'
              ? rawThinkMs
              : Math.round(
                  Math.max(
                    liveTablePace === 'relaxed' ? 760 : isGoFishPreAsk ? 560 : 620,
                    Math.min(
                      liveTablePace === 'relaxed' ? 2200 : isTankBeatNow ? 1650 : isGoFishPreAsk ? 960 : 1220,
                      rawThinkMs * 0.35 + organicRoutineTargetMs * 0.65,
                    ),
                  ),
                );
          // Protect crisp on-camera Pre-Action Think glance while keeping turns lively!
          const thinkHastenFloorMs = isBjDealerAutoReveal
            ? effectiveThinkMs
            : liveTablePace === 'fast'
              ? Math.min(effectiveThinkMs, Math.max(180, Math.round(effectiveThinkMs * 0.55)))
              : Math.min(effectiveThinkMs, Math.max(400, Math.round(effectiveThinkMs * 0.85)));

          // Beat 1 & Beat 2 (Phase-2 4-Beat TV Control-Room Rhythm — Cut FIRST, Think ON CAMERA, Play SECOND!):
          // Hard 0ms TV cut to Cam A (`iso_actor_0deg`) BEFORE `awaitCpuBeat(effectiveThinkMs)` starts!
          // Permanently eliminates Release-A's `tier2_cooldown_active` deferred cut 140ms before play!
          const showProfile = getGameBroadcastProfile(this.config.gameId);
          const isFreshTrickLead =
            this.config.gameId === 'hearts' &&
            (curVisBeforeTurn.centerCards?.length ?? 0) === 0;
          const isHeartsSeatTurn =
            this.config.gameId === 'hearts' && activeCpuId !== prevFocusedCpuId;
          if (activeCpuId && this.broadcastDirector && director && !isDirectGoFishFollowup) {
            const curVisForTurn = curVisBeforeTurn;
            const isWideViewportNow =
              typeof window !== 'undefined' && window.innerWidth > window.innerHeight;
            // [BUG-Q15-01] In Portrait Casino Blackjack, never pan away from North Dealer onto an empty side wall.
            const isBjNonDealerSideSeat =
              this.config.gameId === 'blackjack' &&
              activeCpuId !== 'dealer' &&
              (!isWideViewportNow || cpuCompass !== 'north');
            const protectedShotActive = this.broadcastDirector.hasActiveProtectedShot(nowMs);
            const isTvBroadcastActive =
              getCameraIntensity(this.save) !== 'steady' &&
              !this.broadcastDirector.tableCam.getSnapshot().active;
            if (isTankBeatNow) {
              const tankFoley = pickTankFoleyForMascot(activeMascotId);
              void this.audioEngine.play(tankFoley, { gain: 0.78, seatCompass: cpuSpatialCompass });
            }
            if (isTvBroadcastActive && !protectedShotActive && !isBjNonDealerSideSeat) {
              const bjDealerMeta =
                this.config.gameId === 'blackjack' && isBjDealerAutoReveal
                  ? (curVisForTurn.rivals.find((r) => r.seatCompass === 'north' || r.playerId === 'dealer') ??
                      curVisForTurn.rivals[0])
                  : null;
              const effectiveActorId = bjDealerMeta?.playerId ?? activeCpuId;
              const effectiveActorCompass = bjDealerMeta ? 'north' : cpuCompass;
              const effectiveActorMascotId = bjDealerMeta?.mascotId ?? activeMascotId;
              const actorRivalMeta =
                bjDealerMeta ?? curVisForTurn.rivals.find((r) => r.playerId === effectiveActorId);
              const thinkingTierNow =
                recBeatBefore?.thinkingTier ??
                (isTankBeatNow ? 'tank' : timing.tier === 'consider' ? 'medium' : 'routine');
              const allowPreActionSplit = isHeroSpectatingOrShowdown(curVisForTurn);
              // Stage 6 Law 1 (Sticky Stage — ZERO Mid-Turn Camera Ping-Pong!) & Law 2 (Producer's Exact Go Fish):
              // - Multi-rival tables with Studio Monitors (`Hold'em`, `Hearts`, `Crazy Eights`, 3P/4P `Old Maid`):
              // Stage 9 Rock-Steady Camera Law (ZERO Routine Flipping in 3P Go Fish & 4P/6-Max Hold'em!):
              // - 3P Go Fish (`rivals.length >= 2`) & 4P/6-Max Hold'em (BOTH active Hero AND post-fold spectate!):
              //   ALWAYS stay 100% LOCKED on Studio Monitors + Steep Overhead Felt across ALL routine turns!
              //   Active seat lights up golden spotlight right on the locked screen; cards & chips physically arc!
              // - Cuts happen STRICTLY on genuine climaxes: All-In Split-Screen (`Plate 05`), 4-Card Book Slam, & Showdown!
              const bcRenderPreTurn = this.broadcastDirector.getRenderState(nowMs);
              const isGoFishTurn = this.config.gameId === 'go_fish';
              const isPokerAllInRunoutNow = Boolean(
                this.config.gameId === 'poker_holdem' && curVisForTurn.pokerHud?.isAllInRunout,
              );
              const normTurnRivals = normalizeCasinoVisualState(curVisForTurn).rivals;
              const isRockSteadyMonitorFocusGame = Boolean(
                normTurnRivals.length >= 2 &&
                  (this.config.gameId === 'go_fish' ||
                    this.config.gameId === 'blackjack' ||
                    this.config.gameId === 'hearts' ||
                    this.config.gameId === 'crazy_eights' ||
                    this.config.gameId === 'old_maid' ||
                    (this.config.gameId === 'poker_holdem' && !isPokerAllInRunoutNow)),
              );
              const hasActiveStudioMonitorsForActor = Boolean(
                bcRenderPreTurn.dualMonitors?.active &&
                  (bcRenderPreTurn.dualMonitors.feeds?.length ?? 0) >= 2 &&
                  bcRenderPreTurn.dualMonitors.feeds.some((f) => f.seatId === effectiveActorId),
              );
              const isMultiRivalMonitorTable = Boolean(
                isRockSteadyMonitorFocusGame ||
                  (!allowPreActionSplit &&
                    normTurnRivals.length >= 2),
              );
              if (isMultiRivalMonitorTable) {
                this.broadcastDirector.clearPipReactionFeed?.();
                this.broadcastDirector.activateStudioMonitorsForMatch?.(
                  {
                    gameId: this.config.gameId,
                    activeSeatId: this.config.gameId === 'blackjack' ? activeCpuId : effectiveActorId,
                    emitLowerThird: false,
                  },
                  nowMs,
                );
              }
              const staySteadyOnStudioMonitors = Boolean(
                isMultiRivalMonitorTable ||
                  (!allowPreActionSplit &&
                    hasActiveStudioMonitorsForActor),
              );
              const preBeatKind =
                this.config.gameId !== 'poker_holdem' &&
                this.config.gameId !== 'go_fish' &&
                this.config.gameId !== 'gin_rummy' &&
                this.config.gameId !== 'blackjack' &&
                this.config.gameId !== 'hearts' &&
                this.config.gameId !== 'crazy_eights' &&
                this.config.gameId !== 'old_maid' &&
                this.config.gameId !== 'classic_war' &&
                allowPreActionSplit &&
                (recBeatBefore?.kind === 'diagonal_split' || recBeatBefore?.triggerDiagonalSplit)
                  ? ('diagonal_split' as const)
                  : staySteadyOnStudioMonitors
                    ? ('overhead_felt' as const)
                    : ('iso_actor_0deg' as const);
              const curStageShotNow = director.getShotState?.();
              const alreadyLockedOnSame0DegActor = Boolean(
                preBeatKind === 'iso_actor_0deg' &&
                  curStageShotNow?.activePreset === 'iso_actor_0deg' &&
                  prevFocusedCpuId === effectiveActorId &&
                  !allowPreActionSplit,
              );
              const fallbackPlate15ReactionRival =
                !bjDealerMeta &&
                !isGoFishTurn &&
                preBeatKind === 'iso_actor_0deg' &&
                !recBeatBefore?.reactionSeatId &&
                curVisForTurn.rivals.length >= 2
                  ? (curVisForTurn.rivals.find((r) => {
                      const ext = r as VisualRivalSeat & {
                        isOut?: boolean;
                        folded?: boolean;
                        isFolded?: boolean;
                      };
                      return (
                        r.playerId !== effectiveActorId &&
                        !ext.isOut &&
                        !ext.folded &&
                        !ext.isFolded &&
                        r.handCount > 0
                      );
                    }) ?? null)
                  : null;
              const resolvedReactionSeatId =
                bjDealerMeta || isGoFishTurn
                  ? null
                  : (recBeatBefore?.reactionSeatId ?? fallbackPlate15ReactionRival?.playerId ?? null);
              const resolvedReactionMascotId =
                bjDealerMeta || isGoFishTurn
                  ? null
                  : (recBeatBefore?.reactionMascotId ?? fallbackPlate15ReactionRival?.mascotId ?? null);
              const resolvedReactionName = bjDealerMeta
                ? bjDealerMeta.name
                : isGoFishTurn
                  ? null
                  : (recBeatBefore?.reactionName ??
                    fallbackPlate15ReactionRival?.name ??
                    actorRivalMeta?.name ??
                    null);
              const resolvedReactionStatusLabel = bjDealerMeta
                ? 'DEALER'
                : isGoFishTurn
                  ? null
                  : (recBeatBefore?.reactionStatusLabel ??
                    (fallbackPlate15ReactionRival
                      ? this.config.gameId === 'poker_holdem'
                        ? 'FACING BET'
                        : null
                      : null));
              if (!alreadyLockedOnSame0DegActor) {
                const ctrlDec = this.broadcastDirector.requestControlRoomBeat?.(
                  {
                    kind: preBeatKind,
                    triggerDiagonalSplit: preBeatKind === 'diagonal_split',
                    gameId: this.config.gameId,
                    actorSeatId: effectiveActorId,
                    actorCompass: effectiveActorCompass,
                    actorMascotId: effectiveActorMascotId,
                    reactionSeatId: resolvedReactionSeatId,
                    reactionMascotId: resolvedReactionMascotId,
                    reactionName: resolvedReactionName,
                    reactionStatusLabel: resolvedReactionStatusLabel,
                    preActionThinkMs: effectiveThinkMs,
                    thinkingTier: thinkingTierNow,
                    postActionHoldMs:
                      recBeatBefore?.postActionHoldMs ?? Math.max(1250, showProfile.rivalCloseUpHoldMs),
                    beatSeq: recBeatBefore?.beatSeq,
                    activeRivalCount: curVisForTurn.rivals.length,
                  },
                  nowMs,
                );
                if (ctrlDec?.accepted && ctrlDec.shotRequest) {
                  // [BUG-S6-C1-07 / Stage 9 Critic Catch] Preserve Hero's hand & full green felt on
                  // 2P Gin Rummy, Go Fish, & Hold'em (`shallowDofBokeh: false`, `preserveFeltContext: true`, `holdMs: 0`)!
                  const keepFullFelt2p =
                    ctrlDec.shotRequest.preset === 'iso_actor_0deg' &&
                    (this.config.gameId === 'gin_rummy' ||
                      this.config.gameId === 'classic_war' ||
                      ((this.config.gameId === 'go_fish' ||
                        this.config.gameId === 'poker_holdem' ||
                        this.config.gameId === 'crazy_eights' ||
                        this.config.gameId === 'old_maid') &&
                        curVisForTurn.rivals.length === 1));
                  const stickyShotReq = keepFullFelt2p
                    ? {
                        ...ctrlDec.shotRequest,
                        preserveFeltContext: true,
                        steepTableOnlyOverhead: false,
                        shallowDofBokeh: false,
                        holdMs: 0,
                      }
                    : ctrlDec.shotRequest;
                  director.setShot(stickyShotReq);
                  this.syncDirectorMultiFeeds(nowMs);
                  this.syncBodyCameraPresetDataset(curVisForTurn);
                  prevFocusedCpuId = activeCpuId;
                }
              }
            // [BUG-S6-C1-04 / BUG-S6-C2-02] Both Portrait & Landscape Blackjack stay 100% LOCKED on
            // straight-on 0° Dealer + Felt during side-seat turns (0 mid-hand cuts, 0 `HECTOR ♥88` PiP pop-ins!).
            } else if (!isTvBroadcastActive && !protectedShotActive && !isBjNonDealerSideSeat) {
              // Classic Steady mode: anchored seated head-turn gaze only (zero camera swinging).
              const focusReq = {
                gameId: this.config.gameId,
                focusSeatOrId: activeCpuId,
                seatCompass: cpuCompass,
                isDramatic: isFreshTrickLead || isHeartsSeatTurn || isTankBeatNow,
                isThinkingFocus: true,
                isRoutineAction: true,
                useSeatedHeadTurn: true,
                isChainedTransition: Boolean(prevFocusedCpuId && prevFocusedCpuId !== activeCpuId),
                thinkMs: effectiveThinkMs,
                blendMs: 0,
                holdMs: Math.min(2600, Math.max(1500, effectiveThinkMs + 850)),
              };
              const dec = this.broadcastDirector.requestRivalBroadcastFocus(focusReq, nowMs);
              if (dec.accepted && dec.shotRequest) {
                director.setShot(dec.shotRequest);
                this.syncBodyCameraPresetDataset(curVisForTurn);
                prevFocusedCpuId = activeCpuId;
              }
            }
          }

          if (isDirectGoFishFollowup) {
            // Direct Go Fish Beat-2 reply or silent face-down deck draw: execute immediately with zero fake thinking pause!
          } else if (
            timing.tier === 'dramatic' ||
            drama.tier === 'big_decision' ||
            (omProwlTarget && omProwlTarget.donorHandCount > 1)
          ) {
            if (omProwlTarget) {
              const decoySlot =
                omProwlTarget.donorHandCount > 1
                  ? (omProwlTarget.chosenSlot +
                      Math.max(1, Math.floor(omProwlTarget.donorHandCount / 2))) %
                    omProwlTarget.donorHandCount
                  : omProwlTarget.chosenSlot;
              this.controller.setOldMaidProwlSlot(omProwlTarget.donorId, decoySlot);
            }
            this.controller.setCpuDeliberationState(
              activeCpuId,
              drama.initialPosture,
              true,
              false,
              effectiveThinkMs,
            );
            this.renderScreen();
            const rawSplit = Number.isFinite(drama.glanceUpSplitFrac)
              ? Math.max(0.25, Math.min(0.75, drama.glanceUpSplitFrac))
              : 0.52;
            const phase1Ms = Math.max(240, Math.round(effectiveThinkMs * rawSplit));
            const phase1FloorMs = Math.min(phase1Ms, Math.round(thinkHastenFloorMs * rawSplit));
            await this.awaitCpuBeat(phase1Ms, token, phase1FloorMs);
            this.markCpuLoopProgress(timing.leaseMs);
            if (!this.controller || token !== this.runToken || this.isFolioOpen) return;

            if (omProwlTarget) {
              this.controller.setOldMaidProwlSlot(omProwlTarget.donorId, omProwlTarget.chosenSlot);
              void this.audioEngine.playSeatedCardAction('slide', cpuSpatialCompass);
            }
            if (activeCpuId) {
              stageExt.setRivalThinkingPhase?.(activeCpuId, 'considering_card');
            }
            this.controller.setCpuDeliberationState(
              activeCpuId,
              drama.hesitationPosture,
              true,
              false,
              effectiveThinkMs,
            );
            this.renderScreen();
            const phase2Ms = Math.max(200, Math.round(effectiveThinkMs * (1 - rawSplit)));
            const phase2FloorMs = Math.min(phase2Ms, Math.max(180, thinkHastenFloorMs - phase1FloorMs));
            await this.awaitCpuBeat(phase2Ms, token, phase2FloorMs);
            this.markCpuLoopProgress(timing.leaseMs);
            if (!this.controller || token !== this.runToken || this.isFolioOpen) return;
          } else {
            if (omProwlTarget) {
              this.controller.setOldMaidProwlSlot(omProwlTarget.donorId, omProwlTarget.chosenSlot);
            }
            this.controller.setCpuDeliberationState(
              activeCpuId,
              drama.initialPosture,
              false,
              false,
              effectiveThinkMs,
            );
            this.renderScreen();
            const preWakeMs = Math.max(340, Math.round(effectiveThinkMs));
            const considerSplitMs =
              timing.thinkingPhaseSchedule?.scanningHandEndMs ?? Math.round(preWakeMs * 0.45);
            if (activeCpuId && preWakeMs >= 260 && considerSplitMs >= 80 && considerSplitMs < preWakeMs - 70) {
              const splitFloor1 = Math.min(
                considerSplitMs,
                Math.round(thinkHastenFloorMs * (considerSplitMs / preWakeMs)),
              );
              const splitFloor2 = Math.min(
                preWakeMs - considerSplitMs,
                Math.max(180, thinkHastenFloorMs - splitFloor1),
              );
              await this.awaitCpuBeat(considerSplitMs, token, splitFloor1);
              this.markCpuLoopProgress(timing.leaseMs);
              if (!this.controller || token !== this.runToken || this.isFolioOpen) return;
              stageExt.setRivalThinkingPhase?.(activeCpuId, 'considering_card');
              await this.awaitCpuBeat(preWakeMs - considerSplitMs, token, splitFloor2);
            } else {
              await this.awaitCpuBeat(preWakeMs, token, thinkHastenFloorMs);
            }
            this.markCpuLoopProgress(timing.leaseMs);
            if (!this.controller || token !== this.runToken || this.isFolioOpen) return;
          }

          // Beat 2: Execute single distinct tabletop beat + launch physical 3D card flights
          if (activeCpuId) {
            stageExt.setRivalThinkingPhase?.(activeCpuId, 'committing');
            director?.setRivalThinkingFidget?.(activeCpuId, 0, false);
          }
          this.controller.setOldMaidProwlSlot(null);
          this.controller.setCpuDeliberationState(null);
          stepRes = this.controller.stepCpuTurn({ splitLiveBeats: true });
          if (activeCpuId) {
            const postStmtTarget =
              this.controller.getVisualState().actionStatement?.targetSeatId ?? null;
            const releaseTarget =
              postStmtTarget === 'human' ? 'player' : (postStmtTarget ?? 'felt');
            director?.onRivalActionRelease?.(activeCpuId, releaseTarget);
            stageExt.setRivalThinkingPhase?.(activeCpuId, 'idle');
            stageExt.setBystanderWatchTarget?.({ seatId: activeCpuId, eventKind: 'card_landed' });
          }
        } catch (err) {
          console.error('[ClassicsApp] CPU turn step error — recovering safely:', err);
          if (!this.controller || token !== this.runToken || this.isFolioOpen) return;
          this.controller.setOldMaidProwlSlot(null);
          this.controller.setCpuDeliberationState(null);
          stepRes = this.controller.recoverStuckCpuTurnFallback();
        }

        this.markCpuLoopProgress(timing?.leaseMs);
        // [S6-SYNC-01] Go Fish CPU-vs-CPU 2-Beat Audio & Single-Cut Discipline:
        // Beat 1 (`outcome === 'pending'`): Stay LOCKED 0° on Asker with soft ask tap (NO cut yet!).
        // Beat 2 MISS (`outcome === 'go_fish'`): Cut ONCE to Target 0° for `"Go Fish!"` while face-down card pulls from deck!
        // Beat 2 HIT (`outcome === 'gave_cards'`): Stay LOCKED 0° on Asker while card passes right over (ZERO flip back-and-forth!).
        const gfStmtBeatPeek = stepRes.actionStatement?.goFishExchange?.beat ?? null;
        // [Stage 7 BUG-LEAD-10] When Go Fish CPU-vs-CPU Beat-2 HIT fires below (`L12334`), defer Beat-2
        // handover audio inside `playStepAudioAndFlight` so `playGoFishBeat('hit')` NEVER double-triggers!
        const isCpuVsCpuGfHitNow = Boolean(
          this.config.gameId === 'go_fish' &&
            gfStmtBeatPeek === 'reply_hit' &&
            stepRes.actionStatement?.actorSeatId !== 'human' &&
            stepRes.actionStatement?.targetSeatId !== 'human',
        );
        this.deferGoFishBeat2Audio = isCpuVsCpuGfHitNow;
        this.playStepAudioAndFlight(stepRes, cpuSpatialCompass);
        this.deferGoFishBeat2Audio = false;
        this.dispatchDirectorBeats(stepRes.directorBeats);
        this.renderScreen();

        // Beat 3/4 Card-Landing Camera Handoff (Rival Close-Up -> Track Down Onto Felt -> Next Rival / Hero):
        // - High-impact beats (Q♠, Hearts Break, War Tie, Books/Pairs/Melds, Wild 8) hold their full 1.1-1.6s low `macro_felt` showcase!
        // - Routine rival card plays track smoothly DOWN onto the felt (`rival_card_track` macro_felt) as the card lands so
        //   you ALWAYS watch the rival's throw slap onto the wood/baize before moving to the next rival or your Hero hand!
        const stepVisualNow = this.controller.getVisualState();
        const freshStepMicroBeat =
          stepVisualNow.microVictoryBeat &&
          stepVisualNow.microVictoryBeat.id !== this.lastDweltMicroVictoryId
            ? stepVisualNow.microVictoryBeat
            : null;
        const hasProtectedBeatActive = Boolean(
          this.broadcastDirector?.hasActiveProtectedShot(performance.now()),
        );
        // Beat 3/4 Phase-2 Control-Room Felt Handoff:
        // After rival commits a card play or bet in TV Broadcast mode, cut cleanly to Cam B (`overhead_felt`)
        // with the acting rival live in the `~96×96` 0° Brass PiP so cards/chips read huge on Portrait & Landscape!
        const stepHadTabletopCommit = Boolean(
          stepRes.flight ||
            (stepRes.flights && stepRes.flights.length > 0) ||
            (stepRes.chipTransferEvents && stepRes.chipTransferEvents.length > 0),
        );
        const stepSpokenIntent = stepRes.spokenCall?.intent;
        const isPassiveNoFeltAction =
          !stepHadTabletopCommit &&
          !stepVisualNow.isHumanTurn &&
          (stepSpokenIntent === 'fold' || stepSpokenIntent === 'check' || stepSpokenIntent === 'stand');
        let controlRoomOverheadApplied = false;
        if (
          this.broadcastDirector &&
          director &&
          !freshStepMicroBeat &&
          !stepRes.completedTrickHold &&
          !hasProtectedBeatActive &&
          getCameraIntensity(this.save) !== 'steady' &&
          !this.broadcastDirector.tableCam.getSnapshot().active &&
          activeCpuId
        ) {
          const heroSpectatingAfter = isHeroSpectatingOrShowdown(stepVisualNow);
          const laydownBeatAfter = hasPhysicalCardLaydownBeat(stepVisualNow, stepRes);
          const gfAskBeatAfter =
            this.config.gameId === 'go_fish'
              ? stepVisualNow.northStarTelemetry?.goFishMonitor?.activeAskBeat ?? null
              : null;
          const isGoFishCpuAskCpu = Boolean(
            this.config.gameId === 'go_fish' &&
              !stepVisualNow.pendingGoFishReply &&
              gfAskBeatAfter &&
              gfAskBeatAfter.askerId !== 'human' &&
              gfAskBeatAfter.targetId !== 'human' &&
              gfAskBeatAfter.askerId !== gfAskBeatAfter.targetId &&
              (gfStmtBeatPeek === 'ask' || gfStmtBeatPeek === 'reply_hit' || gfStmtBeatPeek === 'reply_miss'),
          );
          // Producer's Exact Go Fish Flow (ZERO Back-and-Forth Flipping!):
          // - Beat 1 (`ask` / `pending`): Stay LOCKED `0°` on Asker (`"Camille, do you have any 8s?"`) + soft ask tap.
          // - Beat 2 MISS (`reply_miss` / `go_fish`): Make ONE clean `0°` cut to Target (`Camille`) for `"Go Fish!"`
          //   while the face-down card pulls from deck silently -> moves on!
          // - Beat 2 HIT (`reply_hit` / `gave_cards`): STAY LOCKED `0°` on Asker while the card passes right over ->
          //   Asker keeps turn on the exact same camera with ZERO flip!
          if (this.config.gameId === 'go_fish' && stepVisualNow.pendingGoFishReply) {
            controlRoomOverheadApplied = true;
          } else if (isGoFishCpuAskCpu && gfAskBeatAfter) {
            controlRoomOverheadApplied = true;
            const paceGf = getTablePace(this.save);
            const targetIdGf = gfAskBeatAfter.targetId;
            const targetRivalGf = stepVisualNow.rivals.find((r) => r.playerId === targetIdGf);
            const targetCompassGf = this.resolveCompassForSeatId(stepVisualNow, targetIdGf);
            const goFishBeatAudio = this.getAudioExt();
            if (gfStmtBeatPeek === 'ask' || gfAskBeatAfter.outcome === 'pending') {
              // Beat 1: Stay ROCK-STEADY on 2-Up Monitors + Pond (3P) or 0° Asker (2P)!
              void goFishBeatAudio.playGoFishBeat?.('ask', cpuSpatialCompass);
            } else if (gfStmtBeatPeek === 'reply_miss' || gfAskBeatAfter.outcome === 'go_fish') {
              // Beat 2 MISS (Stage 9 Rock-Steady 3P Law): Keep 2-Up Monitors + Ocean Pond 100% LOCKED!
              // Spotlight Target's monitor for "Go Fish!" while the Ocean Pond visibly launches a card to Asker!
              const gfTargetCutNowMs = performance.now();
              director.triggerImpactMicroJuice?.('go_fish_pond');
              void goFishBeatAudio.playGoFishBeat?.('go_fish', cpuSpatialCompass, 1);
              if (stepVisualNow.rivals.length >= 2) {
                this.broadcastDirector.activateStudioMonitorsForMatch?.(
                  {
                    gameId: 'go_fish',
                    activeSeatId: targetIdGf,
                    emitLowerThird: false,
                  },
                  gfTargetCutNowMs,
                );
                if (director.getShotState?.().activePreset !== 'overhead_felt_action') {
                  director.setShot({
                    preset: 'overhead_felt_action',
                    steepTableOnlyOverhead: true,
                    blendMs: 0,
                    holdMs: 0,
                  });
                }
                this.syncDirectorMultiFeeds(gfTargetCutNowMs);
                this.syncBodyCameraPresetDataset(this.controller.getVisualState());
                this.renderBroadcastHud();
              } else {
                const gfTargetDec = this.broadcastDirector.requestControlRoomBeat?.(
                  {
                    kind: 'iso_actor_0deg',
                    gameId: 'go_fish',
                    actorSeatId: targetIdGf,
                    actorCompass: targetCompassGf,
                    actorMascotId: targetRivalGf?.mascotId,
                    reactionSeatId: null,
                    reactionMascotId: null,
                    reactionName: null,
                    reactionStatusLabel: null,
                    preActionThinkMs: 0,
                    postActionHoldMs: paceGf === 'fast' ? 340 : paceGf === 'relaxed' ? 1400 : 1020,
                    activeRivalCount: stepVisualNow.rivals.length,
                  },
                  gfTargetCutNowMs,
                );
                if (gfTargetDec?.accepted && gfTargetDec.shotRequest) {
                  director.setShot({
                    ...gfTargetDec.shotRequest,
                    preserveFeltContext: true,
                    steepTableOnlyOverhead: false,
                    shallowDofBokeh: false,
                    holdMs: 0,
                  });
                  this.syncDirectorMultiFeeds(gfTargetCutNowMs);
                  this.syncBodyCameraPresetDataset(this.controller.getVisualState());
                  this.renderBroadcastHud();
                  prevFocusedCpuId = targetIdGf;
                }
              }
            } else {
              // Beat 2 HIT: Stay ROCK-STEADY while stolen cards arc bezel-to-bezel & stereo-sweep Donor -> Asker!
              const beat2CardCount =
                stepVisualNow.goFishHandoverBeat?.cards?.length ?? gfAskBeatAfter.count ?? 1;
              director.triggerImpactMicroJuice?.('go_fish_hit');
              void goFishBeatAudio.playGoFishBeat?.(
                'hit',
                targetCompassGf,
                beat2CardCount,
                cpuSpatialCompass,
              );
            }
          } else {
            // Stage 9–12 Rock-Steady Law (`[S12A-04]`): Stay 100% STICKY across ALL 8/8 games!
            // Missing `old_maid`/`classic_war` here caused `om4p.monDrops: 6` & `a_om06_4p_l915.png` oblique side-view!
            const isRockSteadyPostTurn =
              (this.config.gameId === 'poker_holdem' && !stepVisualNow.pokerHud?.isAllInRunout) ||
              (this.config.gameId === 'go_fish' && !laydownBeatAfter) ||
              this.config.gameId === 'gin_rummy' ||
              this.config.gameId === 'blackjack' ||
              this.config.gameId === 'hearts' ||
              this.config.gameId === 'crazy_eights' ||
              this.config.gameId === 'old_maid' ||
              this.config.gameId === 'classic_war';
            const keepCalmStickyAfterTurn =
              isRockSteadyPostTurn || (!heroSpectatingAfter && !laydownBeatAfter);
            if (isPassiveNoFeltAction || keepCalmStickyAfterTurn) {
              controlRoomOverheadApplied = true;
            } else {
              const actorMetaAfter = stepVisualNow.rivals.find((r) => r.playerId === activeCpuId);
              const recBeatAfter = stepVisualNow.northStarTelemetry?.recommendedCameraBeat;
              const reactionLabelAfter = resolvePipReactionStatusLabel(
                stepRes.spokenCall?.intent ?? null,
                actorMetaAfter?.lastActionShort ?? null,
                recBeatAfter?.reactionStatusLabel ?? null,
              );
              const commitOverheadCut = (): void => {
                if (!this.broadcastDirector || !this.controller || token !== this.runToken || this.isFolioOpen) return;
                const liveDir = this.tableStage.getDirectorApi?.();
                if (!liveDir) return;
                const overheadNowMs = performance.now();
                const postActionTriggersDiag = Boolean(
                  this.config.gameId !== 'poker_holdem' &&
                    heroSpectatingAfter &&
                    (recBeatAfter?.kind === 'diagonal_split' ||
                      recBeatAfter?.triggerDiagonalSplit ||
                      stepVisualNow.actionStatement?.triggerDiagonalSplit),
                );
                const diagReactionSeatId = postActionTriggersDiag
                  ? (recBeatAfter?.reactionSeatId && recBeatAfter.reactionSeatId !== activeCpuId
                      ? recBeatAfter.reactionSeatId
                      : stepVisualNow.actionStatement?.targetSeatId &&
                          stepVisualNow.actionStatement.targetSeatId !== activeCpuId &&
                          stepVisualNow.actionStatement.targetSeatId !== 'human'
                        ? stepVisualNow.actionStatement.targetSeatId
                        : null)
                  : activeCpuId;
                const diagReactionMeta = diagReactionSeatId
                  ? stepVisualNow.rivals.find((r) => r.playerId === diagReactionSeatId)
                  : undefined;
                const overheadDec = this.broadcastDirector.requestControlRoomBeat?.(
                  {
                    kind: postActionTriggersDiag ? 'diagonal_split' : 'overhead_felt',
                    triggerDiagonalSplit: postActionTriggersDiag,
                    gameId: this.config.gameId,
                    actorSeatId: activeCpuId,
                    actorCompass: cpuCompass,
                    actorMascotId: activeMascotId,
                    reactionSeatId: diagReactionSeatId,
                    reactionMascotId: postActionTriggersDiag
                      ? (diagReactionMeta?.mascotId ?? recBeatAfter?.reactionMascotId ?? null)
                      : activeMascotId,
                    reactionName: postActionTriggersDiag
                      ? (diagReactionMeta?.name ?? recBeatAfter?.reactionName ?? null)
                      : (actorMetaAfter?.name ?? null),
                    reactionStatusLabel: postActionTriggersDiag
                      ? (diagReactionMeta?.lastActionShort ?? recBeatAfter?.reactionStatusLabel ?? null)
                      : reactionLabelAfter,
                    splitPrimaryTag: postActionTriggersDiag ? reactionLabelAfter : undefined,
                    preActionThinkMs: 0,
                    postActionHoldMs: Math.max(
                      recBeatAfter?.postActionHoldMs ?? 0,
                      stepRes.recommendedDwellMs ?? 0,
                      1450,
                    ),
                    activeRivalCount: stepVisualNow.rivals.length,
                    isHeroDecision: Boolean(this.controller.getVisualState().isHumanTurn),
                  },
                  overheadNowMs,
                );
                if (overheadDec?.accepted && overheadDec.shotRequest) {
                  liveDir.setShot(overheadDec.shotRequest);
                  this.syncDirectorMultiFeeds(overheadNowMs);
                  this.syncBodyCameraPresetDataset(this.controller.getVisualState());
                }
              };
              controlRoomOverheadApplied = true;
              if (stepHadTabletopCommit && !stepVisualNow.isHumanTurn) {
                const isoReleaseMs = getTablePace(this.save) === 'fast' ? 260 : 650;
                this.scheduleBroadcastCameraStep(isoReleaseMs, token, commitOverheadCut);
              } else {
                commitOverheadCut();
              }
            }
          }
        }
        if (
          this.broadcastDirector &&
          director &&
          !freshStepMicroBeat &&
          !stepRes.completedTrickHold &&
          !hasProtectedBeatActive
        ) {
          const stepShowProfile = getGameBroadcastProfile(this.config.gameId);
          const heartsJustBroke = Boolean(
            this.config.gameId === 'hearts' &&
              this.broadcastDirector.getRenderState(performance.now()).heartsBrokenPulseActive,
          );
          const isTrueP0Climax = Boolean(
            stepRes.warTieStage?.active ||
              heartsJustBroke ||
              stepRes.directorBeats?.some(
                (b) =>
                  b.kind === 'hearts_queen_drop' ||
                  b.kind === 'shoot_the_moon' ||
                  b.kind === 'war_tie_clash' ||
                  b.kind === 'war_tie_buildup' ||
                  b.kind === 'war_spoils_reveal' ||
                  b.kind === 'gin_knock' ||
                  b.kind === 'undercut' ||
                  b.kind === 'hand_showdown_start',
              ),
          );
          const nextIsCpuTurn = Boolean(
            this.controller?.isCpuTurn() &&
              !stepRes.completedTrickHold &&
              !this.controller.isRoundOrMatchOver(),
          );
          // Stage 12 Producer Live P0 Camera Whiplash Lock: NEVER swing down to `macro_felt`
          // on routine `classic_war` or `old_maid` turns — keep studio tripod 100% rock-steady!
          const shouldTrackDownToFelt = false;
          const landingToken = token;
          const landingStepSeq = currentStepSeq;
          const baseLandingDelay = Math.min(200, Math.max(120, scaleMsByGamePace(160, this.save)));
          const landingDelayMs = isTrueP0Climax
            ? baseLandingDelay
            : shouldTrackDownToFelt
              ? baseLandingDelay
              : Math.min(
                  760,
                  Math.max(
                    baseLandingDelay,
                    this.broadcastDirector.getPortraitCutRemainingMs(performance.now()),
                  ),
                );
          // [BUG-P2-S20-06] When Phase-2 Control Room already cut cleanly to Cam B (`overhead_felt`),
          // NEVER schedule the legacy `releaseCamera(0)` fallback that rips back to wide Cam D —
          // only keep this timer for true P0 climaxes (Hearts Q♠, War Tie, Gin Knock, etc.).
          if (controlRoomOverheadApplied && !isTrueP0Climax) {
            this.clearCardLandingTimer();
          } else {
          this.clearCardLandingTimer();
          this.cardLandingTimer = setTimeout(() => {
            this.cardLandingTimer = null;
            if (
              landingToken !== this.runToken ||
              landingStepSeq !== this.cpuStepSeq ||
              this.mode !== 'table' ||
              this.isFolioOpen ||
              this.activeShowdownSummary ||
              this.oldMaidEyesOverCardsDonor !== null ||
              !this.broadcastDirector ||
              this.broadcastDirector.hasActiveProtectedShot(performance.now())
            ) {
              return;
            }
            if (isTrueP0Climax) {
              // Strictly map each game to its own macro reason — NEVER fall back to 'war_tie_stakes'
              // on Blackjack/Poker/Go Fish/Old Maid/Crazy Eights (which stamped "WAR CLASH" across Blackjack!).
              const climaxReason =
                this.config.gameId === 'hearts'
                  ? 'hearts_qspade'
                  : this.config.gameId === 'gin_rummy'
                    ? 'gin_meld_or_knock'
                    : this.config.gameId === 'go_fish'
                      ? 'go_fish_book'
                      : this.config.gameId === 'crazy_eights'
                        ? 'wild_eight_slam'
                        : null;
              if (climaxReason) {
                const climaxDec = this.broadcastDirector.requestMacroCardShowcase(
                  {
                    reason: climaxReason,
                    gameId: this.config.gameId,
                    durationMs: 1080,
                    blendMs: 220,
                  },
                  performance.now(),
                );
                if (climaxDec.accepted && climaxDec.shotRequest) {
                  director.setShot(climaxDec.shotRequest);
                }
              }
              return;
            }
            if (shouldTrackDownToFelt) {
              const trackDec = this.broadcastDirector.requestMacroCardShowcase(
                {
                  reason: 'war_duel_flip',
                  gameId: this.config.gameId,
                  durationMs: stepShowProfile.feltTrackHoldMs,
                  blendMs: stepShowProfile.feltTrackBlendMs,
                },
                performance.now(),
              );
              if (trackDec.accepted && trackDec.shotRequest) {
                director.setShot(trackDec.shotRequest);
                this.syncBodyCameraPresetDataset(this.controller?.getVisualState() ?? null);
                return;
              }
            }
            const nowLandMs = performance.now();
            if (!this.broadcastDirector.shouldReleaseCameraAfterCpuAction(nowLandMs)) {
              return;
            }
            const landDec = this.broadcastDirector.requestCardLandingFocus(
              {
                isHighImpact: false,
                chainToNextRival: nextIsCpuTurn,
                blendMs: 0,
                holdMs: 0,
              },
              nowLandMs,
            );
            if (!landDec.accepted) return;
            director.releaseCamera(0);
          }, landingDelayMs);
          }
        }

        if (stepRes.completedTrickHold) {
          // Wait for 4th trick card flight to land on the compass diamond before starting trick-read hold!
          await this.awaitCpuBeat(Math.max(240, scaleMsByGamePace(360, this.save)), token);
          this.markCpuLoopProgress(timing?.leaseMs);
          if (!this.controller || token !== this.runToken || this.isFolioOpen) return;
          await this.resolveCompletedTrickHoldIfNeeded(stepRes, token);
          this.markCpuLoopProgress(timing?.leaseMs);
          if (!this.controller || token !== this.runToken || this.isFolioOpen) return;
        } else {
          // Beat 3: Human-Readable Card-Land / Action Comprehension Pause (Producer Pixel Pro XL Law):
          // Under default 'broadcast' or 'relaxed' pace, ALWAYS hold >= 850–1,200ms after a rival action
          // (and >= 950ms on Blackjack Dealer card flips, >= 1,000ms on Go Fish rival asks, >= 950ms in Spectator mode)
          // so players clearly see who acted and what happened before the next seat begins!
          const hasEngineScaledDwell =
            typeof stepRes.recommendedDwellMs === 'number' &&
            Number.isFinite(stepRes.recommendedDwellMs) &&
            stepRes.recommendedDwellMs > 0;
          const rawDwell = hasEngineScaledDwell
            ? stepRes.recommendedDwellMs!
            : BROADCAST_TURN_COMPREHENSION_MIN_MS;
          const stepPacePreset = getPacePreset(this.save);
          const stepTablePace: TablePaceSetting = getTablePace(this.save);
          const isFastPace = stepTablePace === 'fast' || stepPacePreset === 'snappy';
          const isRelaxedPace = stepTablePace === 'relaxed' || stepPacePreset === 'cinema';
          const overlapTrim = isFastPace
            ? timing?.tier === 'snap'
              ? timing.overlapTailMs
              : Math.round((timing?.overlapTailMs ?? 0) * 0.45)
            : 0;
          // [STAGE 3 TIMING FIX] Gameplay's `recommendedDwellMs` is ALREADY pace-scaled (`MultiGameController.computeHumanizedStepDwellMs`):
          // lift ceiling to 3,800ms and ban 720ms passive Fold/Check/Stand crushes so default Broadcast feels like real TV!
          let dwellMs = hasEngineScaledDwell
            ? Math.round(Math.max(300, Math.min(3800, rawDwell - overlapTrim)))
            : resolveHumanReadingCpuDwellMs(
                Math.max(300, rawDwell - overlapTrim),
                stepPacePreset,
                {
                  hasMicroVictory: Boolean(freshStepMicroBeat),
                  microVictoryDurationMs: freshStepMicroBeat?.durationMs,
                },
              );
          // Stage 9 Asymmetric Human Tempo (UX Dissenter + Auditor BEFORE Baseline Calibration):
          // - Hold'em Fold/Check: crisp 740-840ms backed by persistent monitor residue (zero Hand-10 chore!).
          // - Hold'em Call/Bet/Raise & Flop/Turn/River deals: deliberate 1,180-1,450ms so chip arcs & Hand Ignition land!
          // - Go Fish Beat 1 (Ask) & Beat 2 (Hit / Pond Lift): >= 1,250-1,450ms (fixes 923ms too-short Go Fish dwell!).
          const hadLaydownRevealForDwell = hasPhysicalCardLaydownBeat(stepVisualNow, stepRes);
          const dwellJitterMs = isFastPace ? 0 : Math.round(((safetyIterations * 41) % 140) - 60);
          const isHoldemQuietFoldOrCheck = Boolean(
            this.config.gameId === 'poker_holdem' &&
              isPassiveNoFeltAction &&
              !freshStepMicroBeat &&
              !stepRes.streetDealEvent &&
              !(stepRes.chipTransferEvents && stepRes.chipTransferEvents.length > 0),
          );
          if (isHoldemQuietFoldOrCheck) {
            dwellMs = isFastPace ? 280 : isRelaxedPace ? 1150 + dwellJitterMs : 780 + dwellJitterMs;
          } else if (isPassiveNoFeltAction && !freshStepMicroBeat) {
            dwellMs = isFastPace ? 320 : isRelaxedPace ? 1320 + dwellJitterMs : 880 + dwellJitterMs;
          }
          // Hold crisp readable beat whenever an action statement or call fired in non-fast pace (without inflating quiet Hold'em folds/checks)!
          if (!isFastPace && stepRes.spokenCall && !isHoldemQuietFoldOrCheck) {
            dwellMs = Math.max(dwellMs, (isRelaxedPace ? 1400 : 1020) + dwellJitterMs);
          }
          let beatFloorMs = isFastPace
            ? 220
            : isHoldemQuietFoldOrCheck
              ? 680
              : isPassiveNoFeltAction
                ? 780
                : Math.max(940, BROADCAST_TURN_COMPREHENSION_MIN_MS);
          if (!isFastPace && stepRes.spokenCall && !isHoldemQuietFoldOrCheck) {
            beatFloorMs = Math.max(beatFloorMs, 920);
          }
          if (!isFastPace && !isPassiveNoFeltAction) {
            const isBjDealerStep = this.config.gameId === 'blackjack';
            const gfMonAfter = stepVisualNow.northStarTelemetry?.goFishMonitor;
            const isGoFishAskBeat = Boolean(
              this.config.gameId === 'go_fish' && gfMonAfter?.activeAskBeat,
            );
            const isGoFishBeat2Outcome = Boolean(
              this.config.gameId === 'go_fish' &&
                (gfMonAfter?.cardTransferEvent ||
                  gfMonAfter?.pondDrawSeatId ||
                  stepVisualNow.goFishHandoverBeat ||
                  gfMonAfter?.activeAskBeat?.outcome === 'go_fish' ||
                  gfMonAfter?.activeAskBeat?.outcome === 'gave_cards'),
            );
            const isPokerChipCommit = Boolean(
              this.config.gameId === 'poker_holdem' &&
                stepRes.chipTransferEvents &&
                stepRes.chipTransferEvents.length > 0,
            );
            const isPokerStreetDeal = Boolean(
              this.config.gameId === 'poker_holdem' && stepRes.streetDealEvent,
            );
            const ginMoveAfter =
              this.config.gameId === 'gin_rummy' ? stepVisualNow.ginHud?.lastRivalMove : null;
            const isGinDiscardSnatch = ginMoveAfter?.kind === 'draw_discard';
            const isGinDiscardToss = ginMoveAfter?.kind === 'discard';
            const isGinStockPull = ginMoveAfter?.kind === 'draw_stock';
            const isSpectatingNow = Boolean(stepVisualNow.spectatorFlow?.active);
            const gameSpecificMin = isGoFishBeat2Outcome
              ? 1420
              : isGoFishAskBeat
                ? Math.max(1220, GO_FISH_CPU_ASK_DWELL_MS)
                : isGinDiscardSnatch
                  ? 1280
                  : isGinDiscardToss
                    ? 1060
                    : isGinStockPull
                      ? 840
                      : isPokerStreetDeal
                        ? 1180
                        : isPokerChipCommit
                          ? 1200
                          : isBjDealerStep
                            ? Math.max(1080, BLACKJACK_DEALER_CARD_STEP_MS)
                            : hadLaydownRevealForDwell
                              ? 1260
                              : isSpectatingNow
                                ? Math.max(1020, SPECTATOR_TURN_BEAT_MS)
                                : Math.max(960, BROADCAST_TURN_COMPREHENSION_MIN_MS);
            const paceTargetMin = isRelaxedPace
              ? Math.max(1450, BROADCAST_TURN_COMPREHENSION_MAX_MS, Math.round(gameSpecificMin * 1.25))
              : gameSpecificMin + Math.max(0, dwellJitterMs);
            dwellMs = Math.min(isRelaxedPace ? 2150 : 1680, Math.max(dwellMs, paceTargetMin));
            beatFloorMs = Math.max(beatFloorMs, Math.min(paceTargetMin, isRelaxedPace ? 1400 : 1180));
          }
          if (freshStepMicroBeat || this.lastMicroWinChoreoHoldMs > 0) {
            if (freshStepMicroBeat) {
              this.lastDweltMicroVictoryId = freshStepMicroBeat.id;
            }
            const choreoHoldTarget =
              this.lastMicroWinChoreoHoldMs || freshStepMicroBeat?.durationMs || 1400;
            this.lastMicroWinChoreoHoldMs = 0;
            const calmHoldMs = isFastPace
              ? Math.min(820, Math.max(640, choreoHoldTarget))
              : Math.max(1250, Math.min(1800, choreoHoldTarget));
            dwellMs = Math.max(dwellMs, calmHoldMs);
            beatFloorMs = isFastPace ? 480 : 820;
          }
          await this.awaitCpuBeat(dwellMs, token, beatFloorMs);
          this.markCpuLoopProgress(timing?.leaseMs);
          if (!this.controller || token !== this.runToken || this.isFolioOpen) return;
        }

        if (this.controller.isRoundOrMatchOver()) {
          this.isResolving = true;
          const fastBjVis =
            this.config.gameId === 'blackjack' ? this.controller.getVisualState() : null;
          const isFastBjRebet = Boolean(
            fastBjVis?.blackjackHud &&
              fastBjVis.blackjackHud.phase === 'hand_over' &&
              fastBjVis.blackjackHud.canRebetAndDeal &&
              !fastBjVis.blackjackHud.canRebuy &&
              !this.controller.isMatchOver(),
          );
          const settlePaceFast = getTablePace(this.save) === 'fast';
          await this.delay(
            isFastBjRebet
              ? settlePaceFast
                ? 420
                : BLACKJACK_DEALER_CARD_STEP_MS
              : scaleMsByGamePace(Math.max(760, BROADCAST_TURN_COMPREHENSION_MIN_MS), this.save),
          );
          if (token === this.runToken) {
            this.isResolving = false;
            if (!this.isFolioOpen && this.controller?.isRoundOrMatchOver()) {
              // [Stage 7.5 P0 Blackjack]: Re-check `isRoundOrMatchOver()` after settlement dwell AND keep
              // routine Blackjack hands on the live felt Rebet dock across ALL camera modes!
              if (!this.handleBlackjackFastOnTableSettlement()) {
                this.openPostHandCeremony();
              }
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
        this.broadcastDirector?.watchdog.completeBeat();
        director?.setRivalTurnHandDip?.(false);
        if (!this.controller || !this.controller.isCpuTurn()) {
          // Cancel any delayed rival card-landing timer BEFORE releasing so a stale `macro_felt`
          // NEVER fires onto the player's turn and leaves a rival half-sliced at y=0!
          this.clearCardLandingTimer();
          this.lastCpuProgressAtMs = 0;
          this.humanTurnStartedAtMs = performance.now();
          const tcNow = Boolean(this.broadcastDirector?.tableCam.getSnapshot().active);
          const protectedRemMs =
            this.broadcastDirector?.getRemainingProtectedShotMs(performance.now()) ?? 0;
          if (
            !tcNow &&
            !this.activeShowdownSummary &&
            !this.oldMaidEyesOverCardsDonor &&
            !(
              (director?.getShotState?.().activePreset === 'classic_seated' ||
                director?.getShotState?.().activePreset === 'overhead_felt_action') &&
              getCameraIntensity(this.save) === 'steady'
            ) &&
            director?.getShotState?.().isDirectorOwned
          ) {
            const activePresetForHero = director?.getShotState?.().activePreset;
            const visAtHeroResume = this.controller?.getVisualState?.() ?? null;
            // Stage 3 Wave 3.1: Honor Broadcast's protected 2.4-3.2s Split-Screen hold (1-tap [SKIP ▸] dismisses early)
            // instead of murdering dramatic Split-Screens on Frame 0 before players can read them!
            const mustPreemptRivalSplit =
              isAnySplitPreset(activePresetForHero) &&
              protectedRemMs <= 60 &&
              Boolean(visAtHeroResume?.isHumanTurn) &&
              this.config.gameId !== 'old_maid';
            if (protectedRemMs > 60 && !mustPreemptRivalSplit) {
              // Preserve active Macro Card Showcase, Overhead Set Showcase, or 3D Split-Screen to completion (yields in 1 frame on player touch!)
              this.scheduleBroadcastCameraStep(protectedRemMs + 40, token, () => {
                const dirNow = this.tableStage.getDirectorApi?.();
                const remNow =
                  this.broadcastDirector?.getRemainingProtectedShotMs(performance.now()) ?? 0;
                const visNow = this.controller?.getVisualState?.() ?? null;
                if (
                  remNow <= 40 &&
                  !this.oldMaidEyesOverCardsDonor &&
                  !this.isThumbCamDragging &&
                  !this.tableStage.hasCustomCameraOrbit?.() &&
                  dirNow?.getShotState?.().isDirectorOwned
                ) {
                  const turnDec = this.requestBroadcastPlayerTurnShot(visNow, false);
                  if (
                    this.config.gameId === 'go_fish' &&
                    visNow?.isHumanTurn &&
                    !visNow.pendingGoFishReply &&
                    !visNow.pond.isClickable
                  ) {
                    this.syncGoFishTargetLockCamera(visNow, true);
                  }
                  const presetNow = dirNow.getShotState?.().activePreset;
                  const alreadyOnPlayableTvCam =
                    getCameraIntensity(this.save) !== 'steady' &&
                    (presetNow === 'iso_actor_0deg' || presetNow === 'overhead_felt_action');
                  if (
                    !turnDec?.accepted &&
                    !alreadyOnPlayableTvCam &&
                    turnDec?.reason !== 'calm_hold_preserved' &&
                    turnDec?.reason !== 'player_angle_preserved'
                  ) {
                    dirNow.releaseCamera(340);
                    this.syncBodyCameraPresetDataset(visNow);
                  }
                }
              });
            } else if (!this.isThumbCamDragging && !this.tableStage.hasCustomCameraOrbit?.()) {
              const visNow = visAtHeroResume;
              const turnDec = this.requestBroadcastPlayerTurnShot(visNow, false);
              if (
                this.config.gameId === 'go_fish' &&
                visNow?.isHumanTurn &&
                !visNow.pendingGoFishReply &&
                !visNow.pond.isClickable
              ) {
                this.syncGoFishTargetLockCamera(visNow, true);
              }
              const presetNow = director.getShotState?.().activePreset;
              const alreadyOnPlayableTvCam =
                getCameraIntensity(this.save) !== 'steady' &&
                (presetNow === 'iso_actor_0deg' || presetNow === 'overhead_felt_action');
              if (
                !turnDec?.accepted &&
                !alreadyOnPlayableTvCam &&
                turnDec?.reason !== 'calm_hold_preserved' &&
                turnDec?.reason !== 'player_angle_preserved'
              ) {
                director.releaseCamera(mustPreemptRivalSplit ? 180 : 300);
                this.syncBodyCameraPresetDataset(visNow);
              }
            }
          } else if (
            !tcNow &&
            !this.activeShowdownSummary &&
            !this.oldMaidEyesOverCardsDonor &&
            !this.goFishTargetLockKey &&
            !this.isThumbCamDragging &&
            !this.tableStage.hasCustomCameraOrbit?.()
          ) {
            this.requestBroadcastPlayerTurnShot(this.controller?.getVisualState?.() ?? null, false);
          }
        }
        this.controller?.setOldMaidProwlSlot(null);
        this.controller?.setCpuDeliberationState(null);
        if (token === this.runToken && !this.isFolioOpen && this.mode === 'table') {
          this.renderScreen();
        }
      }
    }
  }

  /**
   * [BUG-081] Zero-Modal Blackjack Fast On-Table Settlement:
   * On standard non-match-over, non-rebuy settled Blackjack rounds (`canRebetAndDeal === true`),
   * keep the live 3D table uncovered and surface our instant 1-tap `Rebet $25 & Deal ▸` / `2× Rebet ▸`
   * dock directly on the open felt (unlocking <= 400ms on Dealer Bust!) instead of slamming a 2-tap modal!
   */
  private handleBlackjackFastOnTableSettlement(): boolean {
    if (!this.controller || this.config.gameId !== 'blackjack' || this.controller.isMatchOver()) {
      return false;
    }
    const vis = this.controller.getVisualState();
    const bjHud = vis.blackjackHud;
    if (!bjHud || bjHud.phase !== 'hand_over' || !bjHud.canRebetAndDeal || bjHud.canRebuy) {
      return false;
    }
    const summary = this.controller.getPostHandSummary();
    const recordKey = `${summary.gameId}-${summary.handNumber}-${summary.isMatchOver}`;
    let bjPostCommitBankroll: number | null = null;
    let bjPostCommitDelta: number | null = null;
    let bjPostCommitLabel: string | null = null;
    let bjPostCommitTier: string | null = null;
    if (summary.isHandComplete && !this.recordedHandKeys.has(recordKey)) {
      this.recordedHandKeys.add(recordKey);
      const milestones = this.controller.getHandProgressionMilestones();
      const bjPreOutcome = vis.handOutcome ?? summary.handOutcome ?? null;
      const bjIsPush = bjPreOutcome?.heroOutcome === 'push';
      const outcome = recordUniversalMatchCompletion(
        summary.gameId,
        summary.winnerId === 'human',
        this.config.playerCount,
        {
          isMatchOver: summary.isMatchOver,
          isDailyChallenge: Boolean(this.config.isDailyChallenge),
          dailySeed: this.config.seed,
          variantId: this.config.variantId,
          difficulty: this.config.difficulty,
          worldId: this.config.worldId,
          isPush: bjIsPush,
          casinoNetChips:
            typeof bjPreOutcome?.payoutChips === 'number' ? bjPreOutcome.payoutChips : undefined,
          opponents: this.config.opponents,
          score: summary.standings.find((s) => s.playerId === 'human')?.score ?? 0,
          undosUsed: summary.undosUsed,
          milestones,
        },
      );
      this.save = outcome.save;
      bjPostCommitBankroll = outcome.careerSnapshot?.clubBankroll ?? this.save.career?.clubBankroll ?? null;
      bjPostCommitDelta = outcome.careerDeltaChips ?? null;
      bjPostCommitLabel = outcome.careerBreakdownLabel ?? null;
      bjPostCommitTier = outcome.careerSnapshot?.careerTier ?? null;
      this.playPostHandCareerAudio(
        outcome.careerSnapshot?.hotStreakCount ?? 0,
        outcome.careerSnapshot?.hotStreakMultiplier ?? 1,
        outcome.careerDeltaChips ?? null,
        [240, 380],
      );
    }
    // [BUG-P0-BANKROLL] Do NOT call `persistCasinoBankrollIfApplicable(vis)` here after `recordUniversalMatchCompletion`:
    // `recordUniversalMatchCompletion` ALREADY commits the exact Hot-Streak-multiplied Career & Blackjack bankroll atomically —
    // calling `updateSavedCasinoBankroll(vis.blackjackHud.bankroll)` right after clobbered 2x/3x Hot Streak payouts!
    const freshBjVis = this.controller.getVisualState();
    const authoritativeBjBankroll =
      bjPostCommitBankroll ??
      this.save.career?.clubBankroll ??
      freshBjVis.blackjackHud?.bankroll ??
      null;
    if (freshBjVis.handOutcome) {
      freshBjVis.handOutcome = {
        ...freshBjVis.handOutcome,
        ...(authoritativeBjBankroll !== null ? { careerBankrollAfter: authoritativeBjBankroll } : {}),
        ...(bjPostCommitDelta !== null ? { payoutChips: bjPostCommitDelta, lastHandCareerDelta: bjPostCommitDelta } : {}),
        ...(bjPostCommitLabel ? { payoutLabel: bjPostCommitLabel } : {}),
        ...(bjPostCommitTier ? { careerTierLabel: bjPostCommitTier } : {}),
      };
    }
    // Stage 10 Rock-Steady Blackjack Settlement: Keep 2P/3P/4P Studio Monitors + Overhead Felt OR 1P 0° Dealer
    // 100% locked across hand_over / Rebet (zero monitor teardown or split-screen flicker)!
    this.broadcastDirector?.clearPipReactionFeed?.();
    this.broadcastDirector?.clearSplitScreenDuel?.(performance.now());
    this.broadcastDirector?.clearChyron?.();
    this.broadcastDirector?.dismissBanter?.();
    const bjDirApi = this.tableStage.getDirectorApi?.();
    bjDirApi?.setPipFeed?.(null);
    if (
      bjDirApi?.setShot &&
      !this.tableStage.hasCustomCameraOrbit?.() &&
      getCameraIntensity(this.save) !== 'steady'
    ) {
      const freshBjRivals = normalizeCasinoVisualState(freshBjVis).rivals;
      if (freshBjRivals.length >= 2) {
        const bjSettleMon = this.broadcastDirector?.activateStudioMonitorsForMatch?.(
          { gameId: 'blackjack', activeSeatId: null, emitLowerThird: false },
          performance.now(),
        );
        if (bjSettleMon && bjSettleMon.feeds.length >= 2) {
          bjDirApi.setShot({
            preset: 'overhead_felt_action',
            steepTableOnlyOverhead: true,
            shallowDofBokeh: false,
            blendMs: 0,
            holdMs: 0,
          });
        } else {
          bjDirApi.setShot({
            preset: 'iso_actor_0deg',
            focusSeatOrId: freshBjVis.rivals[0]?.playerId ?? 'north',
            preserveFeltContext: true,
            steepTableOnlyOverhead: false,
            shallowDofBokeh: false,
            blendMs: 0,
            holdMs: 0,
          });
        }
      } else {
        this.broadcastDirector?.clearDualMonitorFeeds?.();
        bjDirApi.setDualMonitorFeeds?.(null);
        bjDirApi.setShot({
          preset: 'iso_actor_0deg',
          focusSeatOrId: freshBjVis.rivals[0]?.playerId ?? 'north',
          preserveFeltContext: true,
          steepTableOnlyOverhead: false,
          shallowDofBokeh: false,
          blendMs: 0,
          holdMs: 0,
        });
      }
      this.syncDirectorMultiFeeds();
      this.syncBodyCameraPresetDataset(freshBjVis);
    }
    const bjOutcome = freshBjVis.handOutcome ?? summary.handOutcome ?? null;
    if (bjOutcome?.winningCardIds && bjOutcome.winningCardIds.length > 0) {
      this.setDirectorWinningCards(bjOutcome.winningCardIds);
    }
    if (bjOutcome?.heroOutcome === 'win' || bjOutcome?.heroOutcome === 'loss') {
      try {
        (
          this.tableStage.getDirectorApi?.() as
            | { triggerPotSweepToSeat?: (seatId: string) => void }
            | undefined
        )?.triggerPotSweepToSeat?.(bjOutcome.heroOutcome === 'win' ? 'human' : 'north');
      } catch {
        // Never let a 3D chip-sweep prop abort Blackjack post-hand settlement!
      }
    }
    const bjAudioCue = bjOutcome?.audioCue;
    const dealerBusted = /\bbust\b/i.test(bjHud.dealerTotalLabel ?? '');
    const bustAlreadyCelebrated =
      dealerBusted &&
      this.lastBlackjackDealerBustCelebratedHand === (freshBjVis.blackjackBroadcastSnapshot?.handNumber ?? -1);
    if (!bustAlreadyCelebrated) {
      const outcomeCue =
        bjAudioCue ??
        (bjOutcome?.heroOutcome === 'push'
          ? 'push_hand'
          : summary.winnerId === 'human'
            ? 'win_hand'
            : 'loss_hand');
      const isNat21 = Boolean(
        freshBjVis.blackjackBroadcastSnapshot?.humanHands?.some((h) => h.isNaturalBlackjack),
      );
      if (typeof this.audioEngine.playHandOutcomeSting === 'function') {
        void (this.audioEngine.playHandOutcomeSting as (
          cue: typeof outcomeCue,
          opts?: { isNatural21?: boolean; isMatchWin?: boolean; isDealerBust?: boolean },
        ) => Promise<void>)(outcomeCue, {
          isNatural21: isNat21 && outcomeCue === 'win_hand',
          isMatchWin: outcomeCue === 'win_match',
          isDealerBust: dealerBusted,
        });
      } else {
        void this.audioEngine.playShowdownStinger(
          outcomeCue === 'push_hand'
            ? 'hand_push'
            : outcomeCue === 'win_hand' || outcomeCue === 'win_match'
              ? 'hand_win'
              : 'hand_loss',
        );
      }
    }
    this.activeShowdownSummary = null;
    this.broadcastDirector?.setShowdownState(null);
    this.syncStageVisualState(freshBjVis);
    this.syncBroadcastVisualTelemetry(freshBjVis);
    this.renderTableChromeOnly(freshBjVis);
    return true;
  }

  private openPostHandCeremony(options?: { forceCompleted?: boolean }): void {
    if (!this.controller) return;
    this.clearWarCollectState();
    this.activePopover = null;
    this.clearActivePileSplay();
    this.goFishTargetLockKey = null;
    this.oldMaidEyesOverCardsDonor = null;
    this.tableStage.setTargetLockSeat?.(null);
    const summary = this.controller.getPostHandSummary(options);
    this.activeShowdownSummary = summary;
    const isComplete = Boolean(summary.isHandComplete);

    if (isComplete) {
      const ginOutcome = summary.ginShowdown?.outcome ?? '';
      const universalOutcome = summary.handOutcome ?? this.controller.getVisualState().handOutcome ?? null;
      const humanWonHand =
        universalOutcome ? universalOutcome.heroOutcome === 'win' : summary.winnerId === 'human';
      const isPushOutcome =
        universalOutcome?.heroOutcome === 'push' || universalOutcome?.audioCue === 'push_hand';
      const ginSeqForDefer =
        summary.gameId === 'gin_rummy' && isComplete
          ? this.controller.getVisualState().ginShowdownSequence
          : null;
      if (/undercut/i.test(ginOutcome)) {
        if (!ginSeqForDefer) {
          void this.audioEngine.playShowdownStinger('undercut');
        }
      } else if (/gin/i.test(ginOutcome)) {
        if (!ginSeqForDefer) {
          this.broadcastDirector?.triggerClimaxSilenceDrop?.(240);
          void this.audioEngine.playShowdownStinger('gin');
        }
      } else if (
        summary.gameId === 'hearts' &&
        /moon/i.test(`${summary.headline} ${summary.subheadline}`)
      ) {
        this.broadcastDirector?.triggerClimaxSilenceDrop?.(260);
        this.getAudioExt()?.triggerPreClimaxSilenceDrop?.(260);
        void this.audioEngine.playShowdownStinger('shoot_moon');
      } else {
        const liveVisForVictory = this.controller.getVisualState() as TableSceneVisualState & {
          activeBossChallenge?: { justDefeatedBoss?: boolean } | null;
        };
        const resolvedVictoryPlan: VictoryCelebrationPlan | null =
          humanWonHand && !isPushOutcome
            ? ((universalOutcome as (typeof universalOutcome & { victoryCelebration?: VictoryCelebrationPlan | null }) | null)
                ?.victoryCelebration ??
              resolveVictoryCelebrationPlan({
                gameId: summary.gameId,
                worldId: this.config.worldId,
                isMatchOver: Boolean(summary.isMatchOver),
                elapsedSec: summary.isMatchOver ? 420 : 42,
                roundsOrTurnsPlayed: Math.max(1, summary.handNumber ?? 1),
                variantId: this.config.variantId,
                isBossDethrone: Boolean(liveVisForVictory.activeBossChallenge?.justDefeatedBoss),
                netChipsWon: Math.max(0, Math.round(universalOutcome?.payoutChips ?? 0)),
              }))
            : null;
        const fireVictoryVisualAndAudio = (): void => {
          if (resolvedVictoryPlan) {
            const stageVictory = this.getTableStageExt() as ReturnType<ClassicsApp['getTableStageExt']> & {
              triggerVictorySpectacle?: (plan: VictoryCelebrationPlan) => void;
            };
            const dirVictory = this.tableStage.getDirectorApi?.() as
              | (ReturnType<NonNullable<TableStage['getDirectorApi']>> & {
                  triggerVictorySpectacle?: (plan: VictoryCelebrationPlan) => void;
                })
              | undefined;
            stageVictory.triggerVictorySpectacle?.(resolvedVictoryPlan);
            dirVictory?.triggerVictorySpectacle?.(resolvedVictoryPlan);
            const audVictory = this.getAudioExt() as ReturnType<ClassicsApp['getAudioExt']> & {
              playVictoryCelebration?: (plan: VictoryCelebrationPlan) => Promise<void>;
            };
            if (
              typeof audVictory.playVictoryCelebration === 'function' &&
              resolvedVictoryPlan.tier === 'grand_marathon_spectacle'
            ) {
              void audVictory.playVictoryCelebration(resolvedVictoryPlan);
              return;
            }
          }
          fireHandOutcomeAudio();
        };
        const fireHandOutcomeAudio = (): void => {
          if (typeof this.audioEngine.playHandOutcomeSting === 'function') {
            const outcomeCue =
              universalOutcome?.audioCue ??
              (isPushOutcome
                ? 'push_hand'
                : summary.isMatchOver
                  ? humanWonHand
                    ? 'win_match'
                    : 'loss_match'
                  : humanWonHand
                    ? 'win_hand'
                    : 'loss_hand');
            void this.audioEngine.playHandOutcomeSting(outcomeCue, {
              isMatchWin: Boolean(summary.isMatchOver && humanWonHand),
            });
          } else if (isPushOutcome) {
            void this.audioEngine.playShowdownStinger('hand_push');
          } else if (
            universalOutcome?.audioCue === 'win_match' ||
            (summary.isMatchOver && humanWonHand)
          ) {
            void this.audioEngine.playShowdownStinger('match_win');
          } else if (
            universalOutcome?.audioCue === 'loss_match' ||
            (summary.isMatchOver && !humanWonHand)
          ) {
            void this.audioEngine.playShowdownStinger('match_loss');
          } else if (humanWonHand) {
            void this.audioEngine.playShowdownStinger('hand_win');
          } else {
            // Audio Director Bug #3: NEVER blast victory fanfare when human loses or gets stuck with the Old Maid!
            void this.audioEngine.playShowdownStinger('hand_loss');
          }
        };
        // Stage 9 Audio-Visual Sync (Audio `086ef4f8` Catch): On live Hold'em card Showdowns,
        // NEVER spoil the winner at t=0ms before the 250ms silence drop + 1-by-1 rival card flips!
        const liveShowdownFlipCount =
          summary.gameId === 'poker_holdem' && !options?.forceCompleted
            ? (this.controller
                .getVisualState()
                .pokerHud?.showdownReveal?.revealedRivalHands?.filter((r) => !r.mucked).length ?? 0)
            : 0;
        if (liveShowdownFlipCount > 0) {
          const outcomeToken = this.runToken;
          const deferOutcomeMs = 240 + liveShowdownFlipCount * 460 + 220;
          setTimeout(() => {
            if (outcomeToken !== this.runToken || this.mode !== 'table') return;
            // Stage 9 Audio-Visual Sync (`[S9-AUD-ALPHA-01]` + Audio `26ms` dedup catch):
            // `hand_win`/`match_win` inside `fireHandOutcomeAudio()` already fires `chip_pot_sweep` once;
            // fire it here strictly on rival wins so neither wins nor losses ever double-rake!
            if (!humanWonHand && !isPushOutcome) {
              void this.audioEngine.play('chip_pot_sweep', {
                seatCompass: 'north',
              });
            }
            fireVictoryVisualAndAudio();
          }, deferOutcomeMs);
        } else if (ginSeqForDefer) {
          // Stage 10 Audio-Visual Sync (Audio `086ef4f8` Catch): Defer normal `knock_win` outcome sting too
          // so ALL 3 Gin outcomes (`knock_win`, `undercut`, `gin`/`big_gin`) fire strictly AFTER Beat-2 Layoffs!
          const outcomeToken = this.runToken;
          const gfLayoffCount = ginSeqForDefer.defenderLayoffs.length;
          const deferGinMs = scaleMsByGamePace(
            gfLayoffCount > 0 ? 1280 + Math.min(4, gfLayoffCount) * 180 : 1220,
            this.save,
          );
          this.ginShowdownTimers.push(
            setTimeout(() => {
              if (outcomeToken !== this.runToken || this.mode !== 'table') return;
              fireVictoryVisualAndAudio();
            }, deferGinMs),
          );
        } else {
          fireVictoryVisualAndAudio();
        }
      }
    } else {
      void this.audioEngine.play('scorepad_pencil');
    }

    const recordKey = `${summary.gameId}-${summary.handNumber}-${summary.isMatchOver}`;
    let newlyUnlocked: string[] = [];
    let recordedCareerDelta: number | null = null;
    let recordedCareerLabel: string | null = null;
    let recordedCareerBankrollAfter: number | null = null;
    let recordedCareerTierLabel: string | null = null;

    if (isComplete && !this.recordedHandKeys.has(recordKey)) {
      this.recordedHandKeys.add(recordKey);
      const gfPair = this.controller.getGoFishAnalyticsPair();
      const outcome = gfPair
        ? recordHandCompletion(gfPair.state, gfPair.analysis, 'human')
        : (() => {
            const rawMilestones = this.controller!.getHandProgressionMilestones();
            const visForPot = this.controller!.getVisualState();
            const milestones =
              summary.gameId === 'poker_holdem' &&
              rawMilestones.pokerBankrollAfter === undefined &&
              typeof visForPot.pokerHud?.humanStack === 'number'
                ? { ...rawMilestones, pokerBankrollAfter: visForPot.pokerHud.humanStack }
                : rawMilestones;
            const pokerPotWon =
              summary.gameId === 'poker_holdem' && summary.winnerId === 'human'
                ? (visForPot.pokerHud?.showdownReveal?.potChips ?? visForPot.pokerHud?.potSize ?? undefined)
                : undefined;
            const preRecordOutcome = summary.handOutcome ?? visForPot.handOutcome ?? null;
            const signedCasinoNet =
              (summary.gameId === 'poker_holdem' || summary.gameId === 'blackjack') &&
              typeof preRecordOutcome?.payoutChips === 'number'
                ? preRecordOutcome.payoutChips
                : undefined;
            return recordUniversalMatchCompletion(
              summary.gameId,
              summary.winnerId === 'human',
              this.config.playerCount,
              {
                isMatchOver: summary.isMatchOver,
                isDailyChallenge: Boolean(this.config.isDailyChallenge),
                dailySeed: this.config.seed,
                variantId: this.config.variantId,
                difficulty: this.config.difficulty,
                worldId: this.config.worldId,
                isPush: preRecordOutcome?.heroOutcome === 'push',
                casinoNetChips: signedCasinoNet,
                opponents: this.config.opponents,
                potWonChips: pokerPotWon,
                score: summary.standings.find((s) => s.playerId === 'human')?.score ?? 0,
                undosUsed: summary.undosUsed,
                milestones,
              },
            );
          })();
      this.save = outcome.save;
      newlyUnlocked = outcome.newlyUnlockedAchievements;
      recordedCareerDelta = outcome.careerDeltaChips ?? null;
      recordedCareerLabel = outcome.careerBreakdownLabel ?? null;
      recordedCareerBankrollAfter = outcome.careerSnapshot?.clubBankroll ?? null;
      recordedCareerTierLabel = outcome.careerSnapshot?.careerTier ?? null;
      const visForCareerDefer = this.controller.getVisualState();
      const ginSeqForCareerDefer =
        summary.gameId === 'gin_rummy' && !options?.forceCompleted
          ? visForCareerDefer.ginShowdownSequence
          : null;
      const pokerFlipsForCareerDefer =
        summary.gameId === 'poker_holdem' && !options?.forceCompleted
          ? (visForCareerDefer.pokerHud?.showdownReveal?.revealedRivalHands?.filter((r) => !r.mucked).length ?? 0)
          : 0;
      const careerDeferOffsetMs = ginSeqForCareerDefer
        ? scaleMsByGamePace(
            ginSeqForCareerDefer.defenderLayoffs.length > 0
              ? 1280 + Math.min(4, ginSeqForCareerDefer.defenderLayoffs.length) * 180
              : 1220,
            this.save,
          )
        : pokerFlipsForCareerDefer > 0
          ? 240 + pokerFlipsForCareerDefer * 460 + 220
          : 0;
      this.playPostHandCareerAudio(
        outcome.careerSnapshot?.hotStreakCount ?? (gfPair ? this.save.career?.hotStreakCount ?? 0 : 0),
        outcome.careerSnapshot?.hotStreakMultiplier ?? (gfPair ? this.save.career?.hotStreakMultiplier ?? 1 : 1),
        recordedCareerDelta,
        [240 + careerDeferOffsetMs, 340 + careerDeferOffsetMs, 440 + careerDeferOffsetMs],
      );
    }

    // Retire the cream HTML parchment spreadsheet! Keep live 3D table & splayed cards 100% visible,
    // and hide foreground hand completely so ZERO old hand tops peek beneath the Showdown dock!
    this.clearGinShowdownTimers();
    this.clearReactionCutawayTimers();
    this.activeXRayWarCounts = null;
    const visual = this.controller.getVisualState();
    const keepRockSteadyShowdownMonitors = Boolean(
      getCameraIntensity(this.save) !== 'steady' &&
        (summary.gameId === 'blackjack' ||
          summary.gameId === 'poker_holdem' ||
          summary.gameId === 'hearts' ||
          summary.gameId === 'crazy_eights' ||
          summary.gameId === 'go_fish') &&
        normalizeCasinoVisualState(visual).rivals.length >= 2,
    );
    this.broadcastDirector?.clearPipReactionFeed?.();
    if (!keepRockSteadyShowdownMonitors) {
      this.broadcastDirector?.clearDualMonitorFeeds?.();
    }
    this.broadcastDirector?.clearChyron?.();
    this.broadcastDirector?.dismissBanter?.();
    this.audioEngine.setTensionHeartbeatBpm?.(null);
    this.getTableStageExt().setHandVisible?.(false);
    // [BUG-P0-BANKROLL] `recordUniversalMatchCompletion` already committed exact Career & casino bankrolls atomically —
    // NEVER overwrite Career bankroll with Hold'em's table buy-in (`$500`) or un-multiplied BJ bankroll here!
    const director = this.tableStage.getDirectorApi?.();
    director?.setPipFeed?.(null);
    if (!keepRockSteadyShowdownMonitors) {
      director?.setDualMonitorFeeds?.(null);
    }
    director?.setHighlightedHeroCardIds?.(null);
    const ginSeq =
      summary.gameId === 'gin_rummy' && isComplete ? visual.ginShowdownSequence : null;
    director?.setRivalTurnHandDip?.(false);
    if (ginSeq) {
      // Stage 10 Gin Rummy Step-by-Step "The Knock-Off" Ceremony (ZERO t=0ms Undercut/Gin audio spoilers!):
      // Keep Cleo/Hector straight-on 0° with full felt (`preserveFeltContext: true`, never decapitating in `table_cam`!),
      // fire Beat 1 (Knock rap + Knocker melds) -> Beat 2 (staggered Layoffs + count ticks) -> Beat 3 (deferred Undercut/Gin verdict sting!).
      director?.setShot?.({
        preset: 'iso_actor_0deg',
        focusSeatOrId: visual.rivals[0]?.playerId ?? 'cpu-1',
        preserveFeltContext: true,
        steepTableOnlyOverhead: false,
        shallowDofBokeh: false,
        blendMs: 0,
        holdMs: 0,
      });
      director?.setFeltTacticalBloom?.(true);
      const sdToken = this.runToken;
      const nowMs = performance.now();
      const ginAudioExt = this.getAudioExt() as ReturnType<typeof this.getAudioExt> & {
        playGinKnockRap?: (isGin?: boolean, compass?: AnySeatCompass) => void;
        playGinLayoffFlight?: (idx: number, total: number, from?: AnySeatCompass, to?: AnySeatCompass) => void;
        playGinMeldCountTick?: (index: number, isComplete?: boolean, compass?: AnySeatCompass) => void;
      };
      const isGinClimax = ginSeq.outcome === 'gin' || ginSeq.outcome === 'big_gin';
      const beat1Badge =
        ginSeq.outcome === 'big_gin'
          ? 'BIG GIN!'
          : ginSeq.outcome === 'gin'
            ? 'GIN!'
            : 'KNOCK!';
      this.broadcastDirector?.showChyron(
        {
          badge: beat1Badge,
          detail: `${ginSeq.knockerName}: ${ginSeq.knockerDwPts} DW`,
          tone: 'gold',
          priority: 'P0',
          durationMs: 1400,
        },
        nowMs,
      );
      if (typeof ginAudioExt?.playGinKnockRap === 'function') {
        void ginAudioExt.playGinKnockRap(isGinClimax, ginSeq.knockerId === 'human' ? 'south' : 'north');
      } else {
        void this.audioEngine?.play?.('card_slide');
      }

      const layoffCount = ginSeq.defenderLayoffs.length;
      const beat2DelayMs = scaleMsByGamePace(640, this.save);
      const beat3DelayMs = scaleMsByGamePace(layoffCount > 0 ? 1280 + Math.min(4, layoffCount) * 180 : 1220, this.save);

      this.ginShowdownTimers.push(
        setTimeout(() => {
          if (sdToken !== this.runToken || this.mode !== 'table') return;
          const layoffChips = ginSeq.defenderLayoffs
            .slice(0, 4)
            .map((l) => formatShortCardChip(l.card))
            .join(' ');
          this.broadcastDirector?.showChyron(
            {
              badge: layoffCount > 0 ? 'LAYOFFS' : 'DEFENDER',
              detail:
                layoffCount > 0
                  ? `${ginSeq.defenderName}: ${layoffChips} → ${ginSeq.defenderFinalDwPts} DW`
                  : `${ginSeq.defenderName}: ${ginSeq.defenderFinalDwPts} DW`,
              tone: layoffCount > 0 ? 'emerald' : 'neutral',
              priority: 'P0',
              durationMs: 1400,
            },
            performance.now(),
          );
          if (layoffCount > 0) {
            const fromC: AnySeatCompass = ginSeq.defenderId === 'human' ? 'south' : 'north';
            const toC: AnySeatCompass = ginSeq.knockerId === 'human' ? 'south' : 'north';
            for (let li = 0; li < Math.min(4, layoffCount); li++) {
              this.ginShowdownTimers.push(
                setTimeout(() => {
                  if (sdToken !== this.runToken || this.mode !== 'table') return;
                  if (typeof ginAudioExt?.playGinLayoffFlight === 'function') {
                    void ginAudioExt.playGinLayoffFlight(li, Math.min(4, layoffCount), fromC, toC);
                  } else if (typeof ginAudioExt?.playGinMeldCountTick === 'function') {
                    void ginAudioExt.playGinMeldCountTick(li, li === Math.min(4, layoffCount) - 1, toC);
                  } else {
                    void this.audioEngine?.play?.('card_slide', { pitchJitter: 0.08 });
                  }
                }, li * 165),
              );
            }
          } else {
            void this.audioEngine.play('card_slide', { pitchJitter: 0.06 });
          }
          this.renderBroadcastHud();
        }, beat2DelayMs),
      );

      this.ginShowdownTimers.push(
        setTimeout(() => {
          if (sdToken !== this.runToken || this.mode !== 'table') return;
          const isUndercut = ginSeq.outcome === 'undercut';
          this.broadcastDirector?.showChyron(
            {
              badge: isUndercut ? 'UNDERCUT!' : beat1Badge,
              detail: `+${ginSeq.netPointsAwarded} pts awarded`,
              tone: isUndercut ? 'crimson' : 'gold',
              priority: 'P0',
              durationMs: 2200,
            },
            performance.now(),
          );
          if (isUndercut) {
            void this.audioEngine.playShowdownStinger('undercut');
            director?.triggerCameraMicroJolt?.(4.5, 130);
          } else if (isGinClimax) {
            void this.audioEngine.playShowdownStinger('gin');
            director?.triggerCameraMicroJolt?.(4, 120);
          }
          this.renderBroadcastHud();
        }, beat3DelayMs),
      );
    } else {
      // Universal Hand-Winner Ceremony Camera Cut (ALL 8 GAMES):
      // Cut crisply (0ms) to the ACTUAL winning seat (never staring at Sunny while offscreen Glimmer wins!),
      // or overhead felt showcase when Hero wins / pushes / splits!
      const resolvedWinnerId =
        summary.winnerId ||
        visual.pokerHud?.showdownReveal?.winnerSeatIds?.[0] ||
        summary.standings.find((s) => s.isWinner)?.playerId ||
        '';
      const winnerRival = visual.rivals.find((r) => r.playerId === resolvedWinnerId) ?? null;
      const isHeroWinnerNow = resolvedWinnerId === 'human';
      const outcomeSpecNow = summary.handOutcome ?? visual.handOutcome ?? null;
      const isPushOrSplitNow = Boolean(
        outcomeSpecNow?.heroOutcome === 'push' ||
          (summary.gameId === 'poker_holdem' &&
            (visual.pokerHud?.showdownReveal?.winnerSeatIds?.length ?? 0) > 1),
      );
      const rivalStandings = summary.standings.filter((s) => s.playerId !== 'human');
      const allRivalsBustedByStandings =
        summary.gameId === 'poker_holdem' &&
        rivalStandings.length > 0 &&
        rivalStandings.every((s) => s.score <= 0);
      const allRivalsDepartedNow =
        allRivalsBustedByStandings ||
        (summary.gameId === 'poker_holdem' && summary.isMatchOver && isHeroWinnerNow) ||
        (visual.rivals.length > 0 &&
          visual.rivals.every(
            (r) =>
              Boolean(r.seatDeparted) ||
              Boolean((r as VisualRivalSeat & { isOut?: boolean }).isOut) ||
              (summary.gameId === 'poker_holdem' &&
                typeof r.stackChips === 'number' &&
                r.stackChips <= 0),
          ));
      const preferSteepFeltShowdown =
        summary.gameId === 'classic_war' ||
        summary.gameId === 'blackjack' ||
        allRivalsDepartedNow ||
        (summary.gameId === 'poker_holdem' && isHeroWinnerNow);
      const ceremonyDec = this.broadcastDirector?.requestHandWinnerCeremonyShot?.(
        {
          gameId: summary.gameId,
          winnerSeatOrId: winnerRival?.playerId ?? resolvedWinnerId,
          winnerMascotId: winnerRival?.mascotId ?? null,
          winnerCompass: winnerRival
            ? (winnerRival.seatCompass ?? winnerRival.compass ?? 'north')
            : 'north',
          isHeroWinner: isHeroWinnerNow,
          isPushOrSplit: isPushOrSplitNow,
          preferTableShowcase: preferSteepFeltShowdown,
          durationMs: 2400,
        },
        performance.now(),
      );
      const useReactionPresenceShowdown =
        summary.gameId === 'hearts' ||
        summary.gameId === 'old_maid' ||
        summary.gameId === 'crazy_eights' ||
        summary.gameId === 'poker_holdem' ||
        summary.gameId === 'blackjack';
      const isRockSteadyShowdownGame =
        summary.gameId === 'blackjack' ||
        summary.gameId === 'hearts' ||
        summary.gameId === 'crazy_eights' ||
        summary.gameId === 'go_fish' ||
        (summary.gameId === 'poker_holdem' && !allRivalsDepartedNow);
      if (isRockSteadyShowdownGame && getCameraIntensity(this.save) !== 'steady') {
        // Stage 10 + Stage 11 Rock-Steady Multi-Rival Showdown Law (closes Critic `step_131` hollow Hold'em monitors!):
        // Keep `2-Up`/`3-Up`/`4-Up`/`5-Up` Studio Monitors + `overhead_felt_action` mounted live across Showdown
        // on Blackjack, Hold'em, Hearts, Crazy Eights, & Go Fish (zero hollow carpet frames, zero camera flips!),
        // and keep 1v1 solo tables (`1P` BJ, `2P` Hold'em/C8/Go Fish) steady on `iso_actor_0deg (preserveFeltContext: true)`!
        const bjNormRivals = normalizeCasinoVisualState(visual).rivals;
        const nowShowdownMs = performance.now();
        if (bjNormRivals.length >= 2) {
          this.broadcastDirector?.activateStudioMonitorsForMatch?.(
            {
              gameId: summary.gameId,
              activeSeatId: winnerRival?.playerId ?? null,
              emitLowerThird: false,
            },
            nowShowdownMs,
          );
          director?.setShot?.({
            preset: 'overhead_felt_action',
            steepTableOnlyOverhead: true,
            shallowDofBokeh: false,
            blendMs: 0,
            holdMs: 0,
          });
        } else {
          this.broadcastDirector?.clearDualMonitorFeeds?.();
          director?.setDualMonitorFeeds?.(null);
          director?.setShot?.({
            preset: 'iso_actor_0deg',
            focusSeatOrId: visual.rivals[0]?.playerId ?? 'north',
            preserveFeltContext: true,
            steepTableOnlyOverhead: false,
            shallowDofBokeh: false,
            blendMs: 0,
            holdMs: 0,
          });
        }
        this.syncDirectorMultiFeeds(nowShowdownMs);
        this.syncBodyCameraPresetDataset(visual);
      } else if (allRivalsDepartedNow && summary.gameId === 'poker_holdem') {
        // [BUG-S4-C5-13] When the last rival busts ($0 / match over / seatDeparted) at Final Showdown,
        // NEVER frame an empty busted chair behind `FINAL SHOWDOWN` or `X-RAY` — lock Steep Overhead Felt
        // with a 12s hold so subsequent RAF camera ticks cannot snap back to the vacated north chair!
        director?.setShot?.({
          preset: 'overhead_felt_action',
          steepTableOnlyOverhead: true,
          blendMs: 0,
          holdMs: 12_000,
        });
        this.syncBodyCameraPresetDataset(visual);
      } else if (ceremonyDec?.accepted && ceremonyDec.shotRequest) {
        director?.setShot?.(ceremonyDec.shotRequest);
        this.syncBodyCameraPresetDataset(visual);
      } else {
        director?.setShot?.(
          useReactionPresenceShowdown
            ? {
                preset: 'showdown_overhead',
                ...(winnerRival ? { focusSeatOrId: winnerRival.playerId } : {}),
                blendMs: 0,
                holdMs: 0,
              }
            : {
                preset: 'table_cam',
                ...(summary.gameId === 'classic_war'
                  ? { pitchOffsetRad: -0.1, zoomFactor: 1.08 }
                  : {}),
                blendMs: 0,
                holdMs: 0,
              },
        );
        this.syncBodyCameraPresetDataset(visual);
      }
      if (useReactionPresenceShowdown) {
        const winnerIds = new Set(
          summary.standings.filter((s) => s.isWinner).map((s) => s.playerId),
        );
        // [BUG-033] In Old Maid Showdown, trigger unmistakable `busted_groan` on the Old Maid loser
        // with a long showdown-length hold (never expiring back to a smiling idle while reading Showdown!)
        const oldMaidLoserId =
          summary.gameId === 'old_maid'
            ? summary.standings.find((s) => /caught|old\s*maid/i.test(s.deltaText ?? ''))?.playerId ?? null
            : null;
        for (const rv of visual.rivals) {
          const isOmLoser = oldMaidLoserId !== null && rv.playerId === oldMaidLoserId;
          const expr: DirectorExpressionKey =
            summary.gameId === 'old_maid'
              ? isOmLoser
                ? 'busted_groan'
                : 'smug_win'
              : winnerIds.has(rv.playerId)
                ? 'smug_win'
                : 'shock_jolt';
          director?.triggerRivalExpression?.(
            rv.playerId,
            expr,
            summary.gameId === 'old_maid' ? 16000 : 4800,
          );
        }
      }
      director?.setFeltTacticalBloom?.(true);
    }
    this.broadcastDirector?.setTension(0, 320);
    this.broadcastDirector?.clearAllInRunoutEquity?.();

    const bcSummary =
      visual.postHandBroadcastSummary ?? this.controller.getPostHandBroadcastSummary();

    const standings: BroadcastShowdownStanding[] = summary.standings.map((st) => ({
      name: st.name,
      score: st.score,
      deltaText: st.deltaText ? normalizeCasinoCurrencyText(st.deltaText) : undefined,
      isWinner: st.isWinner,
    }));

    const curve = bcSummary?.winProbCurve ?? [];
    const goFishFrames = summary.goFishCoaching?.replayFrames ?? [];

    let turningPoint: XRayTurningPoint | null = null;
    if (bcSummary?.turningPoint) {
      const tp = bcSummary.turningPoint;
      const tpIdx = curve.findIndex((c) => c.isTurningPoint);
      const afterPct =
        tpIdx >= 0
          ? Math.round(curve[tpIdx].humanWinPct)
          : Math.min(99, Math.max(1, 50 + Math.round(tp.swingPct)));
      const beforePct =
        tpIdx > 0
          ? Math.round(curve[tpIdx - 1].humanWinPct)
          : Math.min(99, Math.max(1, afterPct - Math.round(tp.swingPct)));
      const actorStanding = summary.standings.find((s) => s.playerId === tp.actorId);
      const actorRival = visual.rivals.find((r) => r.playerId === tp.actorId);
      turningPoint = {
        turnNumber: Math.max(1, tp.seq || tpIdx + 1),
        beforeWinPct: beforePct,
        afterWinPct: afterPct,
        actorName: actorStanding?.name ?? actorRival?.name ?? 'Table',
        actorMascotId: actorRival?.mascotId,
        summary: `${tp.headline} — ${tp.subline}`,
      };
    }

    const bluffConfessions: XRayBluffConfession[] = (bcSummary?.bluffConfessions ?? []).map(
      (bc) => ({
        mascotId: bc.mascotId,
        speakerName: bc.actorName,
        wasBluff: true,
        caption: bc.line,
      }),
    );

    const revealedHands: BroadcastShowdownRevealedHand[] = [];
    const meldGroupsBySeat = (
      bcSummary as
        | (typeof bcSummary & {
            meldGroupsBySeat?: Record<
              string,
              {
                melds?: Card[][];
                layoffs?: Card[];
                deadwood?: Card[];
                deadwoodPts?: number;
              }
            >;
          })
        | null
        | undefined
    )?.meldGroupsBySeat;

    const calcDeadwoodPts = (cards: Card[] | undefined): number | undefined => {
      if (!cards) return undefined;
      return cards.reduce((acc, c) => acc + (c.rank === 14 ? 1 : Math.min(10, c.rank)), 0);
    };

    const preserveZeroCardShowdownSeat =
      summary.gameId === 'go_fish' ||
      summary.gameId === 'crazy_eights' ||
      summary.gameId === 'old_maid';
    if (bcSummary?.revealedHands) {
      for (const [seatId, cards] of Object.entries(bcSummary.revealedHands)) {
        // Keep 0-card winning/completed seats in Go Fish, Crazy Eights (`0 cards (Out!)`) & Old Maid!
        if (!cards || (cards.length === 0 && !preserveZeroCardShowdownSeat)) continue;
        const rival = visual.rivals.find((r) => r.playerId === seatId);
        const st = summary.standings.find((s) => s.playerId === seatId);
        const seatName = rival?.name ?? st?.name ?? seatId;
        const mg = meldGroupsBySeat?.[seatId];

        const isGinSummary = summary.gameId === 'gin_rummy';
        let meldGroups: string[][] | undefined = isGinSummary
          ? mg?.melds?.map((g) => g.map(formatShortCardChip))
          : undefined;
        let layoffs: string[] | undefined = isGinSummary
          ? mg?.layoffs?.map(formatShortCardChip)
          : undefined;
        let deadwood: string[] | undefined = isGinSummary
          ? mg?.deadwood?.map(formatShortCardChip)
          : undefined;
        let deadwoodPts: number | undefined = isGinSummary
          ? mg?.deadwoodPts ?? calcDeadwoodPts(mg?.deadwood)
          : undefined;

        // Fallback to `summary.ginShowdown` meld/deadwood groupings when `meldGroupsBySeat` isn't attached
        if (isGinSummary && !meldGroups && summary.ginShowdown) {
          const gs = summary.ginShowdown;
          const seatNorm = seatName.trim().toLowerCase();
          if (seatNorm === gs.knockerName.trim().toLowerCase()) {
            meldGroups = gs.knockerMelds;
            deadwood = gs.knockerDeadwood;
            deadwoodPts = gs.knockerDeadwoodPts;
          } else if (seatNorm === gs.defenderName.trim().toLowerCase()) {
            meldGroups = gs.defenderMelds;
            layoffs = gs.defenderLayoffs;
            deadwood = gs.defenderDeadwood;
            deadwoodPts = gs.defenderNetDeadwoodPts;
          }
        }

        revealedHands.push({
          seatId,
          seatName,
          mascotId: rival?.mascotId,
          cards: cards.map(formatShortCardChip),
          meldGroups,
          layoffs,
          deadwood,
          deadwoodPts,
        });
      }
    }

    const resolveSeatCompassKey = (seatId: string): 'south' | 'north' | 'west' | 'east' => {
      const low = seatId.trim().toLowerCase();
      if (low === 'human' || low === 'south' || low === 'you') return 'south';
      if (low === 'west' || low === 'east' || low === 'north') return low;
      const rival = visual.rivals.find((r) => r.playerId === seatId || r.name.toLowerCase() === low);
      return rival?.compass ?? 'north';
    };

    // Build per-step revealedHands + Graphics-compatible XRayTableSnapshot for live Turn-by-Turn X-Ray rewind!
    const extractSnapshotData = (
      snap: unknown,
      isFinalStep: boolean,
    ): { hands?: BroadcastShowdownRevealedHand[]; xraySnap?: Record<string, unknown> } => {
      if (!snap || typeof snap !== 'object') return {};
      const rec = snap as {
        humanHand?: Card[];
        rivalHands?: Record<string, Card[]>;
        discardTop?: Card | null;
        meldsBySeat?: Record<string, Card[][]>;
        deadwoodBySeat?: Record<string, Card[]>;
        layoffCardIds?: string[];
        humanCount?: number;
        rivalCount?: number;
        stackCountsBySeat?: Record<string, number>;
        warClash?: unknown;
        revealedHands?: Record<string, Array<Card | string>>;
        hands?: Record<string, Array<Card | string>>;
        handsBySeat?: Record<string, Array<Card | string>>;
      };

      const isGinGame = summary.gameId === 'gin_rummy';
      const outHands: BroadcastShowdownRevealedHand[] = [];
      const meldsByCompass: Record<string, Card[][]> = {};
      const deadwoodByCompass: Record<string, Card[]> = {};
      const layoffCardIds: string[] = Array.isArray(rec.layoffCardIds) ? [...rec.layoffCardIds] : [];

      const pushSeatCards = (seatId: string, cards: Card[]) => {
        const comp = resolveSeatCompassKey(seatId);
        const rival = visual.rivals.find((r) => r.playerId === seatId);
        const st = summary.standings.find((s) => s.playerId === seatId);
        const seatName =
          seatId === 'human'
            ? this.save.profile.playerName || 'You'
            : rival?.name ?? st?.name ?? seatId;
        const rawMelds =
          rec.meldsBySeat?.[seatId] ??
          rec.meldsBySeat?.[comp] ??
          (isFinalStep ? meldGroupsBySeat?.[seatId]?.melds : undefined);
        const rawLayoffs = isGinGame && isFinalStep ? meldGroupsBySeat?.[seatId]?.layoffs : undefined;
        const meldedIds = new Set<string>();
        if (rawMelds && rawMelds.length > 0) {
          meldsByCompass[comp] = rawMelds;
          for (const grp of rawMelds) {
            for (const c of grp) meldedIds.add(c.id);
          }
        }
        if (rawLayoffs && rawLayoffs.length > 0) {
          for (const c of rawLayoffs) {
            meldedIds.add(c.id);
            layoffCardIds.push(c.id);
          }
        }
        const dwCards =
          (isGinGame && isFinalStep ? meldGroupsBySeat?.[seatId]?.deadwood : undefined) ??
          cards.filter((c) => !meldedIds.has(c.id));
        // Gate deadwoodByCompass strictly on Gin Rummy so Go Fish Books NEVER leak `10 DW / 30 DW` badges!
        if (isGinGame && dwCards.length > 0) {
          deadwoodByCompass[comp] = dwCards;
        }
        outHands.push({
          seatName,
          mascotId: rival?.mascotId,
          cards: cards.map(formatShortCardChip),
          meldGroups:
            isGinGame && rawMelds && rawMelds.length > 0
              ? rawMelds.map((g) => g.map(formatShortCardChip))
              : undefined,
          layoffs:
            isGinGame && rawLayoffs && rawLayoffs.length > 0
              ? rawLayoffs.map(formatShortCardChip)
              : undefined,
          deadwood:
            isGinGame && dwCards.length > 0
              ? dwCards.map(formatShortCardChip)
              : undefined,
          deadwoodPts:
            isGinGame && (dwCards.length > 0 || (rawMelds && rawMelds.length > 0))
              ? calcDeadwoodPts(dwCards)
              : undefined,
        });
      };

      const keepZeroCardSeat =
        summary.gameId === 'go_fish' ||
        summary.gameId === 'crazy_eights' ||
        summary.gameId === 'old_maid';
      if (Array.isArray(rec.humanHand) || (rec.rivalHands && typeof rec.rivalHands === 'object')) {
        const humanHasMelds =
          (rec.meldsBySeat?.human?.length ?? 0) > 0 ||
          (rec.meldsBySeat?.south?.length ?? 0) > 0;
        if (
          Array.isArray(rec.humanHand) &&
          (rec.humanHand.length > 0 || humanHasMelds || keepZeroCardSeat)
        ) {
          pushSeatCards('human', rec.humanHand);
        }
        if (rec.rivalHands && typeof rec.rivalHands === 'object') {
          for (const [seatId, cards] of Object.entries(rec.rivalHands)) {
            const seatComp = resolveSeatCompassKey(seatId);
            const seatHasMelds =
              (rec.meldsBySeat?.[seatId]?.length ?? 0) > 0 ||
              (rec.meldsBySeat?.[seatComp]?.length ?? 0) > 0;
            if (Array.isArray(cards) && (cards.length > 0 || seatHasMelds || keepZeroCardSeat)) {
              pushSeatCards(seatId, cards);
            }
          }
        }
      } else {
        const rawMap = rec.revealedHands ?? rec.hands ?? rec.handsBySeat;
        if (rawMap && typeof rawMap === 'object') {
          for (const [seatId, rawCards] of Object.entries(rawMap)) {
            if (!Array.isArray(rawCards)) continue;
            const rival = visual.rivals.find((r) => r.playerId === seatId);
            const st = summary.standings.find((s) => s.playerId === seatId);
            outHands.push({
              seatName: rival?.name ?? st?.name ?? seatId,
              mascotId: rival?.mascotId,
              cards: rawCards.map((c) => (typeof c === 'string' ? c : formatShortCardChip(c))),
            });
          }
        }
      }

      // Normalize Gameplay's War Clash burnedCards (`{ ownerId, card, faceUp }[]` -> `Card[]` expected by 3D X-Ray pool!)
      const normalizedWarClash = (() => {
        if (!rec.warClash || typeof rec.warClash !== 'object') return undefined;
        const wc = rec.warClash as {
          humanCard?: Card | null;
          cpuCard?: Card | null;
          winnerId?: string;
          wasWar?: boolean;
          warDepth?: number;
          burnedCards?: Array<Card | { ownerId: string; card: Card; faceUp: boolean }>;
          potSize?: number;
          roundNumber?: number;
        };
        const unwrappedBurned: Card[] = Array.isArray(wc.burnedCards)
          ? wc.burnedCards
              .map((entry) =>
                entry && typeof entry === 'object' && 'card' in entry ? entry.card : (entry as Card),
              )
              .filter((c): c is Card => Boolean(c && typeof c === 'object' && 'id' in c))
          : [];
        return {
          ...wc,
          burnedCards: unwrappedBurned,
        };
      })();

      const derivedHumanCount =
        typeof rec.humanCount === 'number'
          ? rec.humanCount
          : typeof rec.stackCountsBySeat?.human === 'number'
            ? rec.stackCountsBySeat.human
            : undefined;
      const derivedRivalCount =
        typeof rec.rivalCount === 'number'
          ? rec.rivalCount
          : rec.stackCountsBySeat
            ? Object.entries(rec.stackCountsBySeat).find(
                ([k, v]) => k !== 'human' && k !== 'south' && typeof v === 'number',
              )?.[1]
            : undefined;

      const hasXrayFields =
        rec.discardTop !== undefined ||
        Object.keys(meldsByCompass).length > 0 ||
        Boolean(rec.meldsBySeat) ||
        Object.keys(deadwoodByCompass).length > 0 ||
        (isGinGame && Boolean(rec.deadwoodBySeat)) ||
        derivedHumanCount !== undefined ||
        derivedRivalCount !== undefined ||
        Boolean(rec.stackCountsBySeat) ||
        Boolean(normalizedWarClash);

      const xraySnap = hasXrayFields
        ? {
            discardTop: rec.discardTop,
            meldsBySeat:
              Object.keys(meldsByCompass).length > 0
                ? meldsByCompass
                : rec.meldsBySeat
                  ? {}
                  : undefined,
            deadwoodBySeat:
              isGinGame
                ? Object.keys(deadwoodByCompass).length > 0
                  ? deadwoodByCompass
                  : rec.deadwoodBySeat
                : undefined,
            layoffCardIds: layoffCardIds.length > 0 ? layoffCardIds : undefined,
            ...(derivedHumanCount !== undefined ? { humanCount: derivedHumanCount } : {}),
            ...(derivedRivalCount !== undefined ? { rivalCount: derivedRivalCount } : {}),
            ...(rec.stackCountsBySeat ? { stackCountsBySeat: rec.stackCountsBySeat } : {}),
            ...(normalizedWarClash ? { warClash: normalizedWarClash } : {}),
          }
        : undefined;

      return {
        hands: outHands.length > 0 ? outHands : undefined,
        xraySnap,
      };
    };

    const recordedSnaps = this.handReplaySnapshots;
    const mapRecordedForStep = (
      idx: number,
      totalSteps: number,
    ): { hands?: BroadcastShowdownRevealedHand[]; snapshot?: unknown } => {
      if (recordedSnaps.length === 0) return {};
      if (idx === totalSteps - 1 && revealedHands.length > 0) {
        return {
          hands: revealedHands,
          snapshot: recordedSnaps[recordedSnaps.length - 1]?.snapshot,
        };
      }
      const mappedIdx =
        totalSteps <= 1
          ? recordedSnaps.length - 1
          : Math.min(
              recordedSnaps.length - 1,
              Math.floor((idx / Math.max(1, totalSteps - 1)) * (recordedSnaps.length - 1)),
            );
      const rec = recordedSnaps[mappedIdx];
      return rec ? { hands: rec.hands, snapshot: rec.snapshot } : {};
    };

    const replaySteps: XRayReplayStep[] =
      curve.length > 0
        ? curve.map((pt, idx) => {
            const isFinal = idx === curve.length - 1;
            const ptSnap = (pt as typeof pt & { tableSnapshot?: unknown }).tableSnapshot;
            const snapData = extractSnapshotData(ptSnap, isFinal);
            const fallbackRec = snapData.hands ? {} : mapRecordedForStep(idx, curve.length);
            return {
              turnNumber: pt.step || idx + 1,
              label: pt.label ?? `Turn ${pt.step || idx + 1}`,
              winPct: Math.round(pt.humanWinPct),
              isTurningPoint: pt.isTurningPoint,
              revealedHands:
                isFinal && revealedHands.length > 0
                  ? revealedHands
                  : snapData.hands ?? fallbackRec.hands,
              tableSnapshot: snapData.xraySnap ?? fallbackRec.snapshot,
            };
          })
        : goFishFrames.map((f, idx) => ({
            turnNumber: f.turnNumber || idx + 1,
            label: f.message,
            winPct: 50,
            isTurningPoint: idx === goFishFrames.length - 1,
            revealedHands:
              f.humanHandLabels && f.humanHandLabels.length > 0
                ? [
                    {
                      seatName: this.save.profile.playerName || 'You',
                      cards: f.humanHandLabels,
                    },
                  ]
                : undefined,
            tableSnapshot: mapRecordedForStep(idx, goFishFrames.length).snapshot,
          }));

    let ginBreakdown: BroadcastShowdownGinBreakdown | null = null;
    if (summary.ginShowdown) {
      const gs = summary.ginShowdown;
      ginBreakdown = {
        outcome: gs.outcome,
        knockerLabel: `${gs.knockerName}: ${gs.knockerDeadwoodPts} DW`,
        defenderLabel: `${gs.defenderName}: ${gs.defenderNetDeadwoodPts} DW`,
        layoffsLabel:
          gs.defenderLayoffs.length > 0 ? gs.defenderLayoffs.join(' ') : undefined,
      };
    }

    let pokerBreakdown: BroadcastShowdownPokerBreakdown | undefined;
    const pokerXRay =
      summary.gameId === 'poker_holdem'
        ? visual.pokerBroadcastSnapshot?.postHandXRay ?? null
        : null;
    const pokerReveal =
      summary.gameId === 'poker_holdem' ? visual.pokerHud?.showdownReveal ?? null : null;
    if (summary.gameId === 'poker_holdem' && (pokerXRay || pokerReveal)) {
      const cardById = new Map<string, Card>();
      for (const c of pokerXRay?.boardCards ?? []) cardById.set(c.id, c);
      for (const c of visual.pokerBlackjackState?.communityCards ?? []) cardById.set(c.id, c);
      for (const c of visual.pokerBlackjackState?.pokerHoleCards ?? []) cardById.set(c.id, c);
      for (const h of visual.humanHand) cardById.set(h.card.id, h.card);
      for (const rk of pokerXRay?.showdownRankings ?? []) {
        for (const c of rk.holeCards) cardById.set(c.id, c);
      }
      for (const rv of pokerReveal?.revealedRivalHands ?? []) {
        for (const c of rv.cards ?? []) cardById.set(c.id, c);
      }
      const exactWinningFive: string[] = [];
      for (const cid of pokerReveal?.winningCardIds ?? []) {
        const found = cardById.get(cid);
        if (found) exactWinningFive.push(formatShortCardChip(found));
      }

      if (pokerXRay) {
        const seatNameMap = new Map<string, string>();
        seatNameMap.set('human', this.save.profile.playerName || 'You');
        for (const rv of visual.rivals) seatNameMap.set(rv.playerId, rv.name);
        for (const st of summary.standings) seatNameMap.set(st.playerId, st.name);
        const topWinner =
          pokerXRay.showdownRankings.find((r) => pokerXRay.winnerSeatIds.includes(r.seatId)) ??
          pokerXRay.showdownRankings[0];
        const pots: BroadcastShowdownPokerPot[] = pokerXRay.sidePots.map((sp) => ({
          label: sp.label,
          amount: Math.max(0, Math.round(sp.amount)),
          winnerNames: (sp.winnerSeatIds && sp.winnerSeatIds.length > 0
            ? sp.winnerSeatIds
            : pokerXRay.winnerSeatIds
          ).map((id) => seatNameMap.get(id) ?? id),
        }));
        pokerBreakdown = {
          winningHandRank:
            pokerReveal?.winningHandLabel ||
            topWinner?.categoryLabel ||
            visual.pokerHud?.bestHandRankLabel ||
            'Pot Awarded',
          winningCards:
            exactWinningFive.length > 0
              ? exactWinningFive.slice(0, 5)
              : topWinner?.holeCards
                ? topWinner.holeCards.map(formatShortCardChip)
                : undefined,
          boardCards:
            pokerXRay.boardCards.length > 0
              ? pokerXRay.boardCards.map(formatShortCardChip)
              : undefined,
          pots: pots.length > 0 ? pots : undefined,
          // [BUG-TESTER-53 P0 Fix]: Never mark a multi-pot hand as a Split Pot (`[PUSH]`) when one player won the Main Pot
          // (`+$1,470`) and Hero lost `-$485` net (only recovering a `$10` side-pot scrap)! True split requires tied main-pot winners.
          isSplitPot:
            summary.handOutcome?.heroOutcome === 'push' ||
            (pokerXRay.sidePots.length > 0
              ? (pokerXRay.sidePots[0]?.winnerSeatIds?.length ?? 0) > 1
              : pokerXRay.winnerSeatIds.length > 1 && summary.handOutcome?.heroOutcome !== 'loss'),
        };
        if (bluffConfessions.length === 0 && pokerXRay.bluffConfessions.length > 0) {
          for (const bc of pokerXRay.bluffConfessions) {
            bluffConfessions.push({
              mascotId: bc.mascotId,
              speakerName: bc.actorName,
              wasBluff: bc.kind === 'river_bluff' || bc.kind === 'slowplay_trap',
              caption: bc.line,
            });
          }
        }
      } else if (pokerReveal) {
        const winnerNames = pokerReveal.revealedRivalHands
          .filter((e) => e.isWinner)
          .map((e) => e.name);
        const boardPool = visual.pokerBlackjackState?.communityCards ?? [];
        pokerBreakdown = {
          winningHandRank:
            pokerReveal.winningHandLabel || visual.pokerHud?.bestHandRankLabel || 'Pot Awarded',
          winningCards: exactWinningFive.length > 0 ? exactWinningFive.slice(0, 5) : undefined,
          boardCards:
            boardPool.length > 0 ? boardPool.map(formatShortCardChip) : undefined,
          pots:
            pokerReveal.potChips > 0
              ? [
                  {
                    label: 'Main Pot',
                    amount: Math.max(0, Math.round(pokerReveal.potChips)),
                    winnerNames: winnerNames.length > 0 ? winnerNames : [summary.winnerName],
                  },
                ]
              : undefined,
          isSplitPot:
            summary.handOutcome?.heroOutcome === 'push' ||
            (pokerReveal.winnerSeatIds.length > 1 && summary.handOutcome?.heroOutcome !== 'loss'),
        };
      }

      if (pokerReveal?.revealedRivalHands && pokerReveal.revealedRivalHands.length > 0) {
        revealedHands.length = 0;
        for (const entry of pokerReveal.revealedRivalHands) {
          const rv = visual.rivals.find((r) => r.playerId === entry.seatId);
          revealedHands.push({
            seatId: entry.seatId,
            seatName: entry.name,
            mascotId: entry.mascotId ?? rv?.mascotId,
            cards: entry.mucked || !entry.cards ? [] : entry.cards.map(formatShortCardChip),
            handRankLabel: entry.handRankLabel,
            mucked: entry.mucked,
            isWinner: entry.isWinner,
          });
        }
      } else if (revealedHands.length === 0 && pokerXRay && pokerXRay.showdownRankings.length > 0) {
        for (const rk of pokerXRay.showdownRankings) {
          const rv = visual.rivals.find((r) => r.playerId === rk.seatId);
          revealedHands.push({
            seatId: rk.seatId,
            seatName: rk.name,
            mascotId: rv?.mascotId,
            cards: rk.holeCards.map(formatShortCardChip),
            handRankLabel: rk.categoryLabel,
            mucked: false,
            isWinner: pokerXRay.winnerSeatIds.includes(rk.seatId),
          });
        }
      }
    }

    let blackjackBreakdown: BroadcastShowdownBlackjackBreakdown | undefined;
    const bjSnap =
      summary.gameId === 'blackjack' ? visual.blackjackBroadcastSnapshot ?? null : null;
    if (bjSnap) {
      const bjHands: BroadcastShowdownBlackjackHand[] = bjSnap.humanHands.map((h, idx) => {
        const net = h.netPayoutChips ?? 0;
        const payoutText = formatSignedCasinoDollar(net, 'PUSH');
        const outcome: BroadcastShowdownBlackjackHand['outcome'] =
          h.outcome ??
          (h.isNaturalBlackjack
            ? 'blackjack'
            : h.status === 'busted'
              ? 'bust'
              : h.status === 'surrendered'
                ? 'surrender'
                : net > 0
                  ? 'win'
                  : net < 0
                    ? 'lose'
                    : 'push');
        return {
          handLabel: bjSnap.humanHands.length > 1 ? `Hand ${idx + 1}` : 'Your Hand',
          totalText: h.isNaturalBlackjack
            ? 'BJ 21'
            : h.total > 21
              ? `Bust ${h.total}`
              : h.isSoft
                ? `Soft ${h.total}`
                : `${h.total}`,
          outcome,
          payoutText,
          wasDoubled: Boolean(h.doubleDownCardId || h.status === 'doubled'),
        };
      });
      const sideBetRes = visual.blackjackHud?.sideBet21Plus3Result ?? null;
      const sideBetNet = sideBetRes ? (sideBetRes.netPayoutChips ?? 0) : 0;
      if (sideBetRes && sideBetRes.wagerChips > 0) {
        bjHands.push({
          handLabel: '21+3 Side Bet',
          totalText:
            sideBetRes.outcome !== 'lose' && sideBetRes.label
              ? sideBetRes.label
              : 'Missed',
          outcome: sideBetNet > 0 ? 'win' : sideBetNet < 0 ? 'lose' : 'push',
          payoutText: formatSignedCasinoDollar(sideBetNet, 'PUSH'),
          wasDoubled: false,
        });
      }
      const handsNet = bjSnap.humanHands.reduce((acc, h) => acc + (h.netPayoutChips ?? 0), 0);
      const totalNet =
        typeof visual.handOutcome?.heroDeltaValue === 'number'
          ? visual.handOutcome.heroDeltaValue
          : handsNet + sideBetNet;
      const dealerTotalText =
        bjSnap.dealerTotal !== null
          ? bjSnap.dealerTotal > 21
            ? `Bust ${bjSnap.dealerTotal}`
            : `${bjSnap.dealerTotal}`
          : visual.blackjackHud?.dealerTotalLabel || '—';
      const bjDealerCardsRaw =
        visual.pokerBlackjackState?.blackjackDealerCards ??
        bjSnap.sceneVisual?.blackjackDealerCards ??
        [];
      const bjDealerCardsFormatted = bjDealerCardsRaw.map((dc) => formatShortCardChip(dc.card));
      blackjackBreakdown = {
        dealerTotalText,
        dealerCards: bjDealerCardsFormatted.length > 0 ? bjDealerCardsFormatted : undefined,
        hands: bjHands,
        netDeltaText: formatSignedCasinoDollar(totalNet, 'EVEN'),
      };
    }

    const formattedTrophyTitles = newlyUnlocked.map((id) => {
      const found = ACHIEVEMENTS_CATALOG.find((a) => a.id === id);
      if (found) return found.title;
      if (/^[a-z0-9]+(?:_[a-z0-9]+)+$/i.test(id)) {
        return id
          .split('_')
          .map((w) => (w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : ''))
          .join(' ');
      }
      return id;
    });

    const cleanShowdownSubtitle = (() => {
      const rawSub = (summary.subheadline ?? '')
        .trim()
        .replace(/\bYou\s+leads\b/g, 'You lead')
        .replace(/\bYou\s+claims\b/g, 'You claim')
        .replace(/\bYou\s+wins\b/g, 'You win');
      const isStaleTurnPrompt =
        !rawSub ||
        /^(?:tap\b|click\b|your turn|it'?s your turn|pick\b|ask a rival|draw\b|select\b|choose\b|play\b|flip\b|discard\b|lead\b|pass\b|drag\b|\d+\s+cards?\s+dealt\b)/i.test(
          rawSub,
        ) ||
        /\bfirst option on\b/i.test(rawSub);
      if (!isStaleTurnPrompt) return rawSub;
      const leader = standings.find((s) => s.isWinner) ?? standings[0];
      if (leader) {
        const stat = leader.deltaText ? leader.deltaText : `${leader.score} pts`;
        const isYou = /^you$/i.test(leader.name.trim());
        const verbClaim = isYou ? 'claim' : 'claims';
        const verbLead = isYou ? 'lead' : 'leads';
        return summary.isMatchOver
          ? `${leader.name} ${verbClaim} the table (${stat})`
          : `Hand ${summary.handNumber} settled • ${leader.name} ${verbLead} (${stat})`;
      }
      return summary.isMatchOver ? 'Match complete' : `Hand ${summary.handNumber} settled`;
    })();

    const rawShowdownCallback =
      bcSummary?.showdownCallback ?? this.controller.getPostHandBroadcastSummary()?.showdownCallback;
    const showdownCallback: PostHandShowdownCallback | undefined = rawShowdownCallback
      ? { ...rawShowdownCallback }
      : undefined;
    const pokerDossierUnlockNote =
      summary.gameId === 'poker_holdem'
        ? visual.pokerHud?.dossierUnlockNote ?? pokerReveal?.rivalReadNote ?? null
        : null;
    const universalHandOutcome = summary.handOutcome ?? visual.handOutcome ?? null;
    const pokerWhatBeatWhat =
      summary.gameId === 'poker_holdem'
        ? pokerReveal?.whatBeatWhatSummary || universalHandOutcome?.reasonLine
        : universalHandOutcome?.reasonLine;
    const winningHighlightCardIds: string[] = Array.from(
      new Set([
        ...(universalHandOutcome?.winningCardIds ?? []),
        ...(pokerReveal?.winningCardIds ?? []),
        ...(visual.laydownRevealBeat?.cards?.map((c) => c.id) ?? []),
      ]),
    );
    if (winningHighlightCardIds.length > 0) {
      this.setDirectorWinningCards(winningHighlightCardIds);
    }
    const isPushOutcomeNow = universalHandOutcome?.heroOutcome === 'push';
    if (
      isComplete &&
      !isPushOutcomeNow &&
      (summary.gameId === 'poker_holdem' || summary.gameId === 'blackjack') &&
      summary.winnerId &&
      !/^(?:push|tie|draw|none)$/i.test(String(summary.winnerId).trim())
    ) {
      try {
        (
          director as
            | { triggerPotSweepToSeat?: (seatId: string) => void }
            | undefined
        )?.triggerPotSweepToSeat?.(summary.winnerId);
      } catch {
        // Never let a 3D chip-sweep throw abort `setShowdownState()` and leave a dead buttonless table!
      }
    }
    // Stage 5 C1 Cold-Eye Fix (Defect C1-11A): NEVER fall back to stale prior-hand `save.career.lastHandCareerDelta`
    // on a Push or $0 hand! Only display a payout tag when THIS hand actually recorded/computed a real chip delta.
    const rawHandPayout =
      recordedCareerDelta !== null
        ? recordedCareerDelta
        : typeof universalHandOutcome?.payoutChips === 'number'
          ? universalHandOutcome.payoutChips
          : null;
    const resolvedPayoutChips = isPushOutcomeNow
      ? 0
      : rawHandPayout !== null && rawHandPayout !== 0
        ? rawHandPayout
        : null;
    const resolvedPayoutLabel =
      resolvedPayoutChips !== null && resolvedPayoutChips !== 0
        ? (recordedCareerLabel ?? universalHandOutcome?.payoutLabel ?? null)
        : null;
    const liveHoldemHeroStack =
      summary.gameId === 'poker_holdem'
        ? (visual.pokerHud?.humanStack ??
            visual.pokerHud?.seatStacks?.find((s) => s.seatId === 'human')?.stack ??
            null)
        : null;
    const rawCareerBankroll =
      recordedCareerBankrollAfter ??
      universalHandOutcome?.careerBankrollAfter ??
      this.save.career?.clubBankroll ??
      null;
    const resolvedCareerBankroll =
      liveHoldemHeroStack !== null && liveHoldemHeroStack > 0
        ? Math.max(rawCareerBankroll ?? 0, liveHoldemHeroStack)
        : rawCareerBankroll;
    const resolvedCareerTier =
      universalHandOutcome?.careerTierLabel ?? recordedCareerTierLabel ?? null;
    const showdownState: BroadcastShowdownState & {
      showdownCallback?: PostHandShowdownCallback;
      tapeBreakdownLine?: string | null;
      bountyLabel?: string | null;
      hotStreakCount?: number;
      hotStreakMultiplier?: number;
    } = {
      active: true,
      gameId: summary.gameId,
      winnerLabel: normalizeCasinoCurrencyText(universalHandOutcome?.headline || summary.headline),
      scoreSummary: normalizeCasinoCurrencyText(pokerWhatBeatWhat || cleanShowdownSubtitle),
      canDealNextHand: isComplete,
      xrayOpen: false,
      turningPoint,
      bluffConfessions,
      replaySteps,
      selectedReplayIndex: Math.max(0, replaySteps.length - 1),
      isMatchOver: Boolean(summary.isMatchOver),
      showMatchActions:
        summary.gameId === 'poker_holdem' || summary.gameId === 'blackjack'
          ? Boolean(summary.isMatchOver)
          : true,
      fourColorSuits: getFourColorSuitMode(this.save) || getDeckDef(this.config.deckId).fourColor,
      suppressRedundantCardPills: summary.gameId === 'hearts' || summary.gameId === 'classic_war',
      standings,
      revealedHands,
      ginBreakdown,
      pokerBreakdown,
      blackjackBreakdown,
      dossierUnlockNote: pokerDossierUnlockNote,
      newlyUnlockedTitles: formattedTrophyTitles,
      // Stage 5 `#15`: Omit `resultStageBeat` so BroadcastDirector runs the full 3-Beat Tabletop Result Stage
      // (`proof_on_felt` 0-1.35s -> `payout_reaction` 1.35-2.55s -> `result_strip` 2.55s+, 1-tap skip anytime)!
      payoutChips: resolvedPayoutChips,
      payoutLabel: resolvedPayoutLabel,
      careerBankrollAfter: resolvedCareerBankroll,
      lastHandCareerDelta: resolvedPayoutChips,
      careerTierLabel: resolvedCareerTier,
      matchHighlight: universalHandOutcome?.matchHighlight ?? null,
      tapeBreakdownLine: universalHandOutcome?.tapeBreakdownLine ?? null,
      bountyLabel: universalHandOutcome?.bountyLabel ?? null,
      hotStreakCount:
        universalHandOutcome?.hotStreakCount ?? this.save.career?.hotStreakCount ?? 0,
      hotStreakMultiplier:
        universalHandOutcome?.hotStreakMultiplier ?? this.save.career?.hotStreakMultiplier ?? 1,
      winnerSeatId: summary.winnerId ?? null,
      winningCardIds: winningHighlightCardIds.length > 0 ? winningHighlightCardIds : undefined,
      ...(showdownCallback ? { showdownCallback } : {}),
    };

    this.modalRoot.classList.remove('is-open', 'is-inspecting');
    this.modalRoot.innerHTML = '';
    if (typeof document !== 'undefined') {
      document.body.classList.remove('has-modal-open', 'has-popover-open');
    }
    this.postHandHandle = null;

    // 3D Felt Showdown Staging Beat (`requestPokerShowdownBeat`):
    // Hold ~1,650ms unobstructed overhead felt showdown (rival flips -> winning 5 +16mm lift -> pot sweep)
    // BEFORE ESPN X-Ray glides in!
    const hasPokerCardShowdown = Boolean(
      summary.gameId === 'poker_holdem' &&
        isComplete &&
        !options?.forceCompleted &&
        typeof this.broadcastDirector?.requestPokerShowdownBeat === 'function' &&
        ((pokerReveal?.winningCardIds?.length ?? 0) > 0 ||
          (pokerReveal?.revealedRivalHands?.filter((r) => !r.mucked).length ?? 0) >= 2),
    );
    if (hasPokerCardShowdown && this.broadcastDirector) {
      // Stage 9 Climax Theater: Crisp 250ms pre-climax silence drop + 1-by-1 Showdown card-flip snap cadence!
      const sdAudioExt = this.getAudioExt();
      sdAudioExt.triggerPreClimaxSilenceDrop?.(250);
      const liveFlipHands = (pokerReveal?.revealedRivalHands ?? []).filter((r) => !r.mucked);
      if (liveFlipHands.length > 0 && typeof sdAudioExt.playShowdownCardFlip === 'function') {
        const flipToken = this.runToken;
        const winnerSet = new Set(pokerReveal?.winnerSeatIds ?? (summary.winnerId ? [summary.winnerId] : []));
        liveFlipHands.forEach((rev, idx) => {
          const revCompass = this.resolveCompassForSeatId(visual, rev.seatId);
          setTimeout(() => {
            if (flipToken !== this.runToken || this.mode !== 'table' || this.isFolioOpen) return;
            void sdAudioExt.playShowdownCardFlip?.(idx, liveFlipHands.length, {
              seatCompass: revCompass,
              isWinner: winnerSet.has(rev.seatId),
            });
          }, 240 + idx * 460);
        });
      }
      const sdBeat = this.broadcastDirector.requestPokerShowdownBeat(
        {
          winnerName: summary.winnerName,
          potAmount: pokerReveal?.potChips ?? pokerXRay?.totalPotChips ?? visual.pokerHud?.potSize,
          winningHandRank: pokerBreakdown?.winningHandRank,
          runnerUpHandRank: pokerReveal?.runnerUpHandLabel,
          isSplitPot: Boolean(pokerBreakdown?.isSplitPot),
          revealedRivalCount: pokerReveal?.revealedRivalHands?.filter((r) => !r.mucked).length,
        },
        performance.now(),
      );
      if (sdBeat.decision.accepted && sdBeat.decision.shotRequest) {
        const sdWinnerId =
          summary.winnerId ||
          pokerReveal?.winnerSeatIds?.[0] ||
          summary.standings.find((s) => s.isWinner)?.playerId ||
          '';
        const sdWinnerRival = visual.rivals.find((r) => r.playerId === sdWinnerId) ?? null;
        // Stage 9 Auditor `[pk2p_showdown.png]` Fix: On 2P Hold'em (`rivals.length === 1`), NEVER cut to
        // `card_laydown_overhead` (which decapitates Hector's head leaving a headless belly in top 20%)!
        // Keep full-head straight-on `iso_actor_0deg` with `preserveFeltContext: true` on 2P; keep overhead + monitors on 4P/6-Max!
        const showdownShot =
          visual.rivals.length === 1
            ? {
                preset: 'iso_actor_0deg' as const,
                focusSeatOrId: visual.rivals[0].playerId,
                preserveFeltContext: true,
                steepTableOnlyOverhead: false,
                shallowDofBokeh: false,
                blendMs: 0,
                holdMs: 0,
              }
            : {
                preset: 'overhead_felt_action' as const,
                steepTableOnlyOverhead: true,
                shallowDofBokeh: false,
                blendMs: 0,
                holdMs: 0,
                ...(sdWinnerRival ? { focusSeatOrId: sdWinnerRival.playerId } : {}),
              };
        director?.setShot?.(showdownShot);
        this.syncBodyCameraPresetDataset(visual);
      }
      // [Stage 8 `[S8-BASE-04]` / Stage 9 Zero-Headless-Torso Showdown Law]: Keep calm 0° Studio Monitors
      // mounted across ALL multi-rival Hold'em Showdowns (Portrait & Landscape) so zero headless 3D torsos appear!
      this.broadcastDirector.clearPipReactionFeed?.();
      if (visual.rivals.length >= 2 && getCameraIntensity(this.save) !== 'steady') {
        this.broadcastDirector.activateStudioMonitorsForMatch?.(
          { gameId: 'poker_holdem', activeSeatId: null, emitLowerThird: false },
          performance.now(),
        );
      } else {
        this.broadcastDirector.clearDualMonitorFeeds?.();
      }
      this.syncDirectorMultiFeeds();
      this.renderBroadcastHud();
      this.renderTableChromeOnly(visual);
      if (this.pokerShowdownRevealTimer !== null) {
        clearTimeout(this.pokerShowdownRevealTimer);
      }
      const revealToken = this.runToken;
      this.pokerShowdownRevealTimer = setTimeout(() => {
        this.pokerShowdownRevealTimer = null;
        if (
          revealToken !== this.runToken ||
          this.mode !== 'table' ||
          this.activeShowdownSummary !== summary
        ) {
          return;
        }
        this.broadcastDirector?.setShowdownState(showdownState);
        const postPokerSdNow = performance.now();
        const liveVisSd = this.controller?.getVisualState() ?? visual;
        if (
          summary.gameId === 'poker_holdem' &&
          liveVisSd.rivals.length >= 2 &&
          getCameraIntensity(this.save) !== 'steady' &&
          !this.broadcastDirector?.getRenderState?.(postPokerSdNow)?.dualMonitors?.active
        ) {
          this.broadcastDirector?.activateStudioMonitorsForMatch?.(
            { gameId: 'poker_holdem', activeSeatId: null, emitLowerThird: false },
            postPokerSdNow,
          );
        }
        if (
          getCameraIntensity(this.save) !== 'steady' &&
          !this.tableStage.hasCustomCameraOrbit?.()
        ) {
          // Stage 9 Critic Catch: NEVER let `postPokerSdCam.shotRequest` overwrite 2P `iso_actor_0deg`
          // back to `card_laydown_overhead` (which crops Hector's 9♥ 3♥ in Landscape & decapitates Portrait!),
          // and NEVER drop `overhead_felt_action` + Studio Monitors on 4P/6-Max Showdowns!
          const sdShotReq =
            liveVisSd.rivals.length === 1
              ? {
                  preset: 'iso_actor_0deg' as const,
                  focusSeatOrId: liveVisSd.rivals[0].playerId,
                  preserveFeltContext: true,
                  steepTableOnlyOverhead: false,
                  shallowDofBokeh: false,
                  blendMs: 0,
                  holdMs: 0,
                }
              : {
                  preset: 'overhead_felt_action' as const,
                  steepTableOnlyOverhead: true,
                  shallowDofBokeh: false,
                  blendMs: 0,
                  holdMs: 0,
                };
          director?.setShot?.(sdShotReq);
          this.syncBodyCameraPresetDataset(liveVisSd);
        }
        this.syncDirectorMultiFeeds();
        this.renderBroadcastHud();
        this.renderTableChromeOnly(liveVisSd);
      }, sdBeat.xrayRevealDelayMs);
      return;
    }

    if (ginSeq && !options?.forceCompleted) {
      // Stage 10 Auditor `[S10-GIN-08]` Unobstructed "The Knock-Off" Staging:
      // Let Beat 1 (Knock rap + Knocker melds) & Beat 2 (staggered Layoffs flying across felt) play 100% unobstructed
      // before the compact lower-rail Showdown dock glides in on Beat 3 alongside the deferred verdict sting!
      const ginDockToken = this.runToken;
      const ginLayoffLen = ginSeq.defenderLayoffs.length;
      const ginDockDelayMs = scaleMsByGamePace(
        ginLayoffLen > 0 ? 1280 + Math.min(4, ginLayoffLen) * 180 : 1220,
        this.save,
      );
      this.syncDirectorMultiFeeds();
      this.renderBroadcastHud();
      this.renderTableChromeOnly(visual);
      this.ginShowdownTimers.push(
        setTimeout(() => {
          if (
            ginDockToken !== this.runToken ||
            this.mode !== 'table' ||
            this.activeShowdownSummary !== summary
          ) {
            return;
          }
          const liveVisGinSd = this.controller?.getVisualState() ?? visual;
          this.broadcastDirector?.setShowdownState(showdownState);
          this.syncDirectorMultiFeeds();
          this.renderBroadcastHud();
          this.renderTableChromeOnly(liveVisGinSd);
        }, ginDockDelayMs),
      );
      return;
    }

    this.broadcastDirector?.setShowdownState(showdownState);
    const postSdNow = performance.now();
    const postSdNormRivals = normalizeCasinoVisualState(visual).rivals;
    const isMultiSeatRockSteadyShowdown = Boolean(
      (summary.gameId === 'poker_holdem' ||
        summary.gameId === 'blackjack' ||
        summary.gameId === 'hearts' ||
        summary.gameId === 'crazy_eights' ||
        summary.gameId === 'go_fish' ||
        summary.gameId === 'old_maid') &&
        postSdNormRivals.length >= 2 &&
        getCameraIntensity(this.save) !== 'steady',
    );
    const isSoloZeroDegShowdown = Boolean(
      (summary.gameId === 'old_maid' ||
        summary.gameId === 'classic_war' ||
        summary.gameId === 'gin_rummy' ||
        summary.gameId === 'crazy_eights' ||
        summary.gameId === 'blackjack') &&
        postSdNormRivals.length <= 1 &&
        getCameraIntensity(this.save) !== 'steady',
    );
    const needsMultiSeatShowdownMonitors = Boolean(
      isMultiSeatRockSteadyShowdown &&
        !this.broadcastDirector?.getRenderState?.(postSdNow)?.dualMonitors?.active,
    );
    if (needsMultiSeatShowdownMonitors) {
      this.broadcastDirector?.activateStudioMonitorsForMatch?.(
        { gameId: summary.gameId, activeSeatId: summary.winnerId && summary.winnerId !== 'human' ? summary.winnerId : null, emitLowerThird: false },
        postSdNow,
      );
    }
    const postSdCam = this.broadcastDirector?.getCameraState?.(postSdNow);
    if (
      isMultiSeatRockSteadyShowdown &&
      !this.tableStage.hasCustomCameraOrbit?.()
    ) {
      // Stage 11 Auditor `[S11A-05]` + Stage 12 `[S12-OM-01]` Fix: NEVER let a stale `postSdCam.shotRequest`
      // overwrite `overhead_felt_action` on multi-seat Showdowns!
      director?.setShot?.({
        preset: 'overhead_felt_action',
        steepTableOnlyOverhead: true,
        shallowDofBokeh: false,
        blendMs: 0,
        holdMs: 0,
      });
      this.syncBodyCameraPresetDataset(visual);
    } else if (
      isSoloZeroDegShowdown &&
      !this.tableStage.hasCustomCameraOrbit?.()
    ) {
      // Stage 12 Auditor `[S12-OM-07]` Fix: NEVER let `showdown_overhead` decapitate 2P Old Maid / Classic War rival!
      director?.setShot?.({
        preset: 'iso_actor_0deg',
        focusSeatOrId: postSdNormRivals[0]?.playerId ?? 'north',
        preserveFeltContext: true,
        steepTableOnlyOverhead: false,
        shallowDofBokeh: false,
        blendMs: 0,
        holdMs: 0,
      });
      this.syncBodyCameraPresetDataset(visual);
    } else if (
      postSdCam?.shotRequest?.steepTableOnlyOverhead &&
      getCameraIntensity(this.save) !== 'steady' &&
      !this.tableStage.hasCustomCameraOrbit?.()
    ) {
      director?.setShot?.(postSdCam.shotRequest);
      this.syncBodyCameraPresetDataset(visual);
    }
    // Stage 11 R2 Critic #8 Soul Fix: Give winning & defeated rivals live Studio Monitor reactions at Showdown!
    for (const rv of postSdNormRivals) {
      if (!rv.playerId || rv.seatDeparted) continue;
      const isRivalSdWinner = Boolean(
        summary.winnerId === rv.playerId ||
          summary.standings.some((s) => s.playerId === rv.playerId && s.isWinner),
      );
      director?.triggerRivalExpression?.(
        rv.playerId,
        isRivalSdWinner ? 'smug_win' : 'shock_jolt',
        3600,
      );
    }
    this.syncDirectorMultiFeeds();
    this.renderBroadcastHud();
    this.renderTableChromeOnly(visual);
  }

  private syncXRayWarCountsOverlay(snapshot: unknown): void {
    if (this.mode !== 'table' || this.config.gameId !== 'classic_war' || !this.controller) return;
    const vis = this.controller.getVisualState();
    const rec =
      snapshot && typeof snapshot === 'object'
        ? (snapshot as {
            humanCount?: number;
            rivalCount?: number;
            stackCountsBySeat?: Record<string, number>;
          })
        : null;
    const rawHumanCount =
      rec?.humanCount ?? rec?.stackCountsBySeat?.human ?? rec?.stackCountsBySeat?.south;
    const rawRivalCount =
      rec?.rivalCount ??
      (rec?.stackCountsBySeat
        ? Object.entries(rec.stackCountsBySeat).find(
            ([k, v]) => k !== 'human' && k !== 'south' && typeof v === 'number',
          )?.[1]
        : undefined);
    const humanCount =
      typeof rawHumanCount === 'number' && Number.isFinite(rawHumanCount)
        ? Math.max(0, Math.round(rawHumanCount))
        : null;
    const rivalCount =
      typeof rawRivalCount === 'number' && Number.isFinite(rawRivalCount)
        ? Math.max(0, Math.round(rawRivalCount))
        : null;

    // Live 3D tabletop deck-count medallion sync (emerald South pile count + ruby North pile count!)
    this.activeXRayWarCounts =
      humanCount !== null && rivalCount !== null ? { humanCount, rivalCount } : null;
    this.syncStageVisualState(vis);

    const humanScoreEl = this.uiRoot.querySelector<HTMLElement>(
      '[data-testid="human-ledger-pill"] .human-ledger-pill__score',
    );
    if (humanScoreEl) {
      if (humanCount !== null) {
        const playerName = this.save.profile.playerName || 'You';
        humanScoreEl.textContent = `${playerName} • ${humanCount} cards`;
      } else {
        humanScoreEl.textContent = vis.humanHud?.summaryLabel ?? 'You';
      }
    }
    const northStatEl = this.uiRoot.querySelector<HTMLElement>(
      '[data-testid="seat-medallion-north"] .seat-medallion__stats',
    );
    if (northStatEl) {
      const innerSpan = northStatEl.querySelector<HTMLElement>('span:last-of-type') ?? northStatEl;
      if (rivalCount !== null) {
        innerSpan.textContent = `${rivalCount} cards`;
      } else {
        const northRival = vis.rivals.find((r) => (r.seatCompass ?? r.compass) === 'north') ?? vis.rivals[0];
        if (northRival) innerSpan.textContent = `${northRival.score} cards`;
      }
    }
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
    const normalizedVisual = normalizeCasinoVisualState(visual);
    const hoverPreview =
      !this.stagedHandCard && this.hoveredHandCard && this.controller
        ? this.controller.previewCardAction(this.hoveredHandCard.cardId)
        : null;
    // [Auditor `[BUG-C4-P0-01/P0-07]`]: Keep `showdownActive = true` throughout the 1.65s felt-flip
    // staging window (`activeShowdownSummary !== null`) so `.hand-outcome-ceremony` NEVER steals
    // the screen from Broadcast's Plate `13`/`22` Result Stage (Sparkline + Slow-Mo Replay + Monitors)!
    const showdownActive = Boolean(
      this.activeShowdownSummary ||
        this.broadcastDirector?.getRenderState(performance.now()).showdown?.active,
    );
    const directorShotState = this.tableStage.getDirectorApi?.()?.getShotState?.();
    const bcCamState = this.broadcastDirector?.getCameraState(performance.now());
    const directorPreset = directorShotState?.isDirectorOwned
      ? directorShotState.activePreset
      : bcCamState?.directorOwned && bcCamState.shotRequest
        ? bcCamState.shotRequest.preset
        : null;
    const camMode = this.tableStage.getCameraMode();
    const camFocus = this.tableStage.getCameraFocusState();
    const tableCamActive = Boolean(
      this.broadcastDirector?.tableCam.getSnapshot().active ||
        (!showdownActive &&
          (directorPreset === 'table_cam' ||
            directorPreset === 'showdown_overhead' ||
            (camFocus?.cameraMode as string | undefined) === 'table_cam')),
    );
    if (typeof document !== 'undefined') {
      document.body.classList.toggle('is-table-cam-active', tableCamActive);
      // Keep Sort • Suit / Sort • Rank cleanly visible in playable Overhead (`topdown`) and interactive `table_cam`;
      // hide hand-rail affordances strictly during `showdown_overhead` / `macro_felt` cutaways!
      const hideHandRailForPreset =
        directorPreset === 'showdown_overhead' || directorPreset === 'macro_felt';
      document.body.classList.toggle('is-hand-hidden-table-cam', hideHandRailForPreset);
      this.syncBodyCameraPresetDataset(normalizedVisual);
    }
    const handCardBounds = this.tableStage.getHandCardScreenBounds();
    this.lastSyncedMinHandY =
      handCardBounds.length > 0
        ? Math.round(Math.min(...handCardBounds.map((b) => b.minY)))
        : -1;
    return {
      visual: normalizedVisual,
      worldId: this.config.worldId,
      stagedCard: this.stagedHandCard,
      hoverPreview,
      activePopover: this.activePopover,
      activeHint: this.activeStructuredHint,
      lastCompletedTrick: this.lastCompletedTrickSnapshot,
      handedness: getHandedness(this.save),
      fourColorSuits:
        getFourColorSuitMode(this.save) || Boolean(getDeckDef(this.config.deckId).fourColor),
      cameraMode: camMode,
      cameraIntensity: getCameraIntensity(this.save),
      hasCustomCameraOrbit: this.tableStage.hasCustomCameraOrbit(),
      seatProjections: this.tableStage.getSeatScreenProjections(),
      handCardBounds,
      tableStackBounds: this.tableStage.getTableStackScreenBounds(),
      projectedTargets: this.tableStage.getProjectedTargets?.(),
      ephemeralFeedback: this.ephemeralTableFeedback,
      cameraFocusState: camFocus,
      useBroadcastHud: Boolean(this.broadcastChrome),
      showdownActive,
      tableCamActive,
      activeCameraPreset: directorPreset,
      isMatchOver: Boolean(
        this.controller?.isMatchOver?.() || normalizedVisual.phase === 'match_over',
      ),
      stareDownHintRetired: this.stareDownHintRetired,
      splitScreenActive: Boolean(
        isAnySplitPreset(directorPreset) ||
          this.broadcastDirector?.getRenderState?.(performance.now())?.splitScreen?.active,
      ),
      musicState: (() => {
        const snap = this.audioEngine?.getSnapshot?.();
        const audioExt = this.getAudioExt();
        const tracks = snap?.tracks ?? audioExt?.getTrackList?.() ?? [];
        const idx =
          typeof snap?.currentTrackIndex === 'number'
            ? snap.currentTrackIndex
            : tracks.findIndex((t) => t.id === snap?.currentTrack?.id);
        return {
          currentTrackId: snap?.currentTrack?.id,
          currentTrackTitle: snap?.currentTrack?.title,
          currentTrackGenre: snap?.currentTrack?.genre,
          currentTrackIndex: idx >= 0 ? idx : 0,
          isPaused: Boolean(snap?.isMusicPaused),
          loopMode: snap?.musicLoopMode ?? audioExt?.getMusicLoopMode?.() ?? 'radio',
          ownMusicMode: Boolean(this.save?.audio?.ownMusicMode),
          tracks,
        };
      })(),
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
          this.requestReturnToLobbyFromTable();
        },
        onOpenFolio: (tab) => {
          this.openParlorFolio(tab);
        },
        onCycleSort: () => this.handleCycleSort(),
        onTogglePairsPopover: () => this.handleTogglePairsPopover(),
        onToggleHintPopover: () => this.handleToggleHintPopover(),
        onUndo: () => this.handleUndo(),
        onToggleLogPopover: () => this.handleToggleLogPopover(),
        onToggleMusicPopover: () => {
          this.activePopover = this.activePopover === 'music' ? null : 'music';
          void this.audioEngine.playMenuUiFoley('toggle_snap');
          if (this.controller) this.renderTableChromeOnly(this.controller.getVisualState());
          this.syncDirectorMultiFeeds();
        },
        onSelectMusicTrack: (idx: number) => {
          void this.audioEngine.playMenuUiFoley('toggle_snap');
          void Promise.resolve(this.audioEngine.selectTrack?.(idx)).finally(() => {
            if (this.mode === 'table' && this.controller) this.renderTableChromeOnly(this.controller.getVisualState());
          });
        },
        onPrevMusicTrack: () => {
          void this.audioEngine.playMenuUiFoley('toggle_snap');
          const list = this.getAudioExt()?.getTrackList?.() ?? [];
          const cur = this.audioEngine?.getSnapshot?.()?.currentTrackIndex ?? 0;
          const prevIdx = list.length > 0 ? (cur - 1 + list.length) % list.length : 0;
          void Promise.resolve(this.audioEngine?.selectTrack?.(prevIdx)).finally(() => {
            if (this.mode === 'table' && this.controller) this.renderTableChromeOnly(this.controller.getVisualState());
          });
        },
        onNextMusicTrack: () => {
          void this.audioEngine.playMenuUiFoley('toggle_snap');
          void Promise.resolve(this.audioEngine.nextTrack?.()).finally(() => {
            if (this.mode === 'table' && this.controller) this.renderTableChromeOnly(this.controller.getVisualState());
          });
        },
        onToggleMusicPause: () => {
          void this.audioEngine.playMenuUiFoley('toggle_snap');
          this.audioEngine.toggleMusicPaused();
          if (this.controller) this.renderTableChromeOnly(this.controller.getVisualState());
        },
        onSetMusicLoopMode: (mode: 'radio' | 'loop_one') => {
          void this.audioEngine.playMenuUiFoley('toggle_snap');
          this.getAudioExt()?.setMusicLoopMode?.(mode);
          if (this.controller) this.renderTableChromeOnly(this.controller.getVisualState());
        },
        onCollectWarSpoils: () => {
          if (this.tryConsumeWarSpoilsTap()) return;
          this.flushPendingNormalWarSweepImmediate();
          const collectRes = this.controller?.collectWarSpoils?.() ?? null;
          if (collectRes) {
            void this.handleUserResult(collectRes);
          } else {
            this.controller?.collectWarPotToWonPile?.();
            this.renderScreen();
          }
        },
        onClosePopover: () => {
          void this.audioEngine.playMenuUiFoley('tray_close');
          if (this.activePopover === 'hint') {
            this.activeStructuredHint = null;
            this.controller?.clearHint?.();
            this.tableStage.setDiegeticCoachHint(null);
          }
          this.activePopover = null;
          this.renderScreen();
          this.syncDirectorMultiFeeds();
        },
        onRematch: () => this.handleRematchFromTable(),
        onClaimTram: () =>
          void this.handleUserResult(this.controller?.claimRemainingTricks() ?? null),
        onHandCard: (key) => {
          if (this.tryConsumeWarSpoilsTap()) return;
          this.flushPendingNormalWarSweepImmediate();
          void this.handleUserResult(this.controller?.handleHandCardClick(key) ?? null);
        },
        onCommitHandCard: (key) => {
          if (this.tryConsumeWarSpoilsTap()) return;
          this.flushPendingNormalWarSweepImmediate();
          void this.handleUserResult(this.commitHandCardImmediate(key));
        },
        onPond: () => {
          if (this.tryConsumeWarSpoilsTap()) return;
          this.flushPendingNormalWarSweepImmediate();
          this.handlePondInteraction();
        },
        onPrimaryCoin: () => {
          if (this.tryConsumeWarSpoilsTap()) return;
          this.flushPendingNormalWarSweepImmediate();
          void this.handleUserResult(this.controller?.handlePrimaryCoinClick() ?? null);
        },
        onRivalSeat: (id) => {
          if (this.tryConsumeWarSpoilsTap()) return;
          if (
            this.mode === 'table' &&
            this.controller &&
            this.config.gameId === 'poker_holdem' &&
            this.controller.getVisualState().pokerHud?.canStareDownSeatIds?.includes(id)
          ) {
            this.handlePokerStareDownAction(id);
            return;
          }
          if (
            this.handleGoFishRivalTargetSwitch(id, {
              allowCommitIfAlreadySelected: true,
            })
          ) {
            return;
          }
          void this.handleUserResult(this.controller?.handleRivalSeatClick(id) ?? null);
        },
        onRivalBlindSlot: (id, slot) => {
          this.resetOldMaidHoverTelemetry(true);
          void this.handleUserResult(
            this.controller?.handleRivalBlindSlotClick(id, slot) ?? null,
          );
        },
        onWildSuit: (suit) => this.handleWildSuitSelection(suit),
        onCenterCard: (actionId) => {
          if (this.tryConsumeWarSpoilsTap()) return;
          this.flushPendingNormalWarSweepImmediate();
          void this.handleUserResult(this.controller?.handleCenterCardClick(actionId) ?? null);
        },
        onTableStack: (actionId) => {
          if (this.tryConsumeWarSpoilsTap()) return;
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
        onQuickReaction: () => {},
        onSituationalChat: () => {},
        onTriggerTableEmote: (emote: PlayerTableEmoteId) => {
          this.handleTriggerTableEmote(emote);
        },
        onCycleCameraView: () => {
          this.cycleBroadcastCameraViewMode();
        },
        onResetCameraView: () => {
          void this.audioEngine.play('ui_click');
          this.tableStage.resetCameraView();
          this.applyBroadcastCameraViewMode('tv_broadcast');
        },
        onFocusSeatCue: (compass) => {
          if (
            compass &&
            this.handleGoFishRivalTargetSwitch(compass, {
              fromEdgeCue: true,
            })
          ) {
            return;
          }
          void this.audioEngine.play('ui_click');
          // [BUG-032] Yield BroadcastDirector + release Director camera BEFORE `focusSeatCompass(compass)`
          // so tapping `◄ Cleo · 7c` in Old Maid (or any 4P table) actually pans cleanly to that seat
          // instead of flipping to `Reset` while frozen on the locked donor!
          const directorForCue = this.tableStage.getDirectorApi?.();
          if (this.config.gameId === 'old_maid' && compass) {
            const liveVis = this.controller?.getVisualState?.();
            const liveDonor = liveVis?.rivals.find(
              (r) => Boolean(r.allowBlindSlotPick) && r.handCount > 0,
            );
            const activeDonorCompass =
              (liveDonor ? (liveDonor.seatCompass ?? liveDonor.compass) : null) ??
              this.oldMaidEyesOverCardsDonor?.split(':')[1] ??
              null;
            if (activeDonorCompass === compass && liveVis?.isHumanTurn) {
              // Tapping the active donor restores clean donor framing (clearing any away-seat manual focus)
              this.tableStage.focusSeatCompass(null);
              if (liveDonor) {
                this.oldMaidEyesOverCardsDonor = `${liveDonor.playerId}:${compass}`;
              }
              directorForCue?.setShot?.({
                preset: 'eyes_over_cards',
                focusSeatOrId: liveDonor?.playerId ?? compass,
                blendMs: 280,
                holdMs: 0,
              });
            } else {
              this.oldMaidEyesOverCardsDonor = null;
              this.broadcastDirector?.notifyPlayerInteraction(performance.now());
              directorForCue?.releaseCamera?.(260);
              this.tableStage.focusSeatCompass(compass);
            }
          } else {
            this.broadcastDirector?.notifyPlayerInteraction(performance.now());
            directorForCue?.releaseCamera?.(260);
            this.tableStage.focusSeatCompass(compass);
          }
          if (this.mode === 'table' && this.controller) {
            const visAfterCue = this.controller.getVisualState();
            this.renderTableChromeOnly(visAfterCue);
            this.syncLiveCameraChrome(visAfterCue);
          }
        },
        onKeyboardFocus: (cue) => this.handleTableKeyboardFocus(cue),
        onPokerFold: () => this.handlePokerFoldWithFreeCheckGuard(),
        onPokerCheck: () => {
          this.tableStage.getDirectorApi?.()?.triggerFeltCheckTap?.(0.5, 0.56);
          void this.handleUserResult(this.controller?.pokerCheck() ?? null);
        },
        onPokerCall: () =>
          void this.handleUserResult(this.controller?.pokerCall() ?? null),
        onPokerBetOrRaise: (amountChips) => {
          this.broadcastDirector?.setPokerSizingHeat?.(0);
          this.tableStage.getDirectorApi?.()?.setChipDragPreview?.(null);
          void this.handleUserResult(this.controller?.pokerBetOrRaise(amountChips) ?? null);
        },
        onPokerAllIn: () => {
          this.broadcastDirector?.setPokerSizingHeat?.(0);
          this.tableStage.getDirectorApi?.()?.setChipDragPreview?.(null);
          void this.handleUserResult(this.controller?.pokerAllIn() ?? null);
        },
        onPokerStareDown: (seatId) => this.handlePokerStareDownAction(seatId),
        onPokerRabbitHunt: () => this.handlePokerRabbitHuntAction(),
        onPokerFlashBluff: () => this.handlePokerFlashBluffAction(),
        onPokerSkipToNextHand: () => this.handlePokerSkipToNextHandAction(),
        onPokerCommitRiverSweat: () => {
          this.broadcastDirector?.setCardSqueezeProgress?.(0);
          this.audioEngine?.endCardSqueeze?.();
          void this.handleUserResult(this.controller?.pokerCommitRiverSweat?.() ?? null);
        },
        onPokerBetScrubChange: (fraction01, isAllInLock, isNotchSnap, draftChips) => {
          void this.audioEngine.playBetScrubTick?.(fraction01, isAllInLock, 'south', isNotchSnap);
          this.broadcastDirector?.setPokerSizingHeat?.(fraction01);
          this.syncDecisionBeatLensToStage();
          this.tableStage.getDirectorApi?.()?.setChipDragPreview?.({
            amountChips: draftChips,
            dragProgress01: fraction01,
            isAllIn: isAllInLock,
          });
        },
        onPokerBetDrawerToggle: (open) => {
          if (open && this.config.gameId === 'poker_holdem' && this.controller) {
            const visOpen = this.controller.getVisualState();
            const curHand = visOpen.pokerBroadcastSnapshot?.handNumber ?? -1;
            const holeCardsOpen = visOpen.pokerBlackjackState?.pokerHoleCards ?? [];
            const holeBridgeFaceUp =
              holeCardsOpen.length > 0 && holeCardsOpen.every((c) => c.faceUp === true);
            const hasPeeked =
              (visOpen.pokerHud?.holeCardSqueeze ?? 0) >= 0.55 ||
              holeBridgeFaceUp ||
              (curHand > 0 && this.pokerPeekedHandNumber === curHand);
            if (hasPeeked) {
              if (curHand > 0) this.pokerPeekedHandNumber = curHand;
              this.controller.pokerSetHolePeek(1);
              const refreshedVis = this.controller.getVisualState();
              this.syncStageVisualState(refreshedVis);
              if (!this.uiRoot.querySelector('[data-testid="poker-raise-hand-pill"]')) {
                this.renderTableChromeOnly(refreshedVis);
              }
            }
          } else if (!open) {
            this.broadcastDirector?.setPokerSizingHeat?.(0);
            this.syncDecisionBeatLensToStage();
            this.tableStage.getDirectorApi?.()?.setChipDragPreview?.(null);
          }
        },
        onPokerRebuy: (amountChips) => {
          const res = this.controller?.pokerRebuy(amountChips) ?? null;
          this.persistCasinoBankrollIfApplicable(undefined, { isRebuy: true });
          if (res && this.controller?.isRoundOrMatchOver()) {
            this.playStepAudioAndFlight(res, 'south');
            this.handleShowdownNextHand();
            return;
          }
          void this.handleUserResult(res);
        },
        onBlackjackPlaceBet: (amountChips) =>
          void this.handleUserResult(this.controller?.blackjackPlaceBet(amountChips) ?? null),
        onBlackjackPlaceSideBet: (amountChips) =>
          void this.handleUserResult(this.controller?.blackjackPlaceSideBet?.(amountChips) ?? null),
        onBlackjackRebetAndDeal: (multiplier) => {
          this.resetForNextBlackjackHand();
          void this.handleUserResult(this.controller?.blackjackRebetAndDeal?.(multiplier ?? 1) ?? null);
        },
        onBlackjackNewBet: () => {
          if (!this.controller || this.config.gameId !== 'blackjack') return;
          this.resetForNextBlackjackHand();
          void this.handleUserResult(this.controller.startNextHand());
        },
        onBlackjackDeal: (betChips) => {
          this.resetForNextBlackjackHand();
          (this.getAudioExt() as { playBlackjackAction?: (a: 'bet' | 'hit' | 'stand' | 'double' | 'split' | 'insurance' | 'bust', c?: AnySeatCompass) => void } | undefined)?.playBlackjackAction?.('bet', 'south');
          void this.handleUserResult(this.controller?.blackjackDeal(betChips) ?? null);
        },
        onBlackjackHit: () => {
          (this.getAudioExt() as { playBlackjackAction?: (a: 'bet' | 'hit' | 'stand' | 'double' | 'split' | 'insurance' | 'bust', c?: AnySeatCompass) => void } | undefined)?.playBlackjackAction?.('hit', 'south');
          void this.handleUserResult(this.controller?.blackjackHit() ?? null);
        },
        onBlackjackStand: () => {
          (this.getAudioExt() as { playBlackjackAction?: (a: 'bet' | 'hit' | 'stand' | 'double' | 'split' | 'insurance' | 'bust', c?: AnySeatCompass) => void } | undefined)?.playBlackjackAction?.('stand', 'south');
          void this.handleUserResult(this.controller?.blackjackStand() ?? null);
        },
        onBlackjackDouble: () => {
          (this.getAudioExt() as { playBlackjackAction?: (a: 'bet' | 'hit' | 'stand' | 'double' | 'split' | 'insurance' | 'bust', c?: AnySeatCompass) => void } | undefined)?.playBlackjackAction?.('double', 'south');
          void this.handleUserResult(
            this.controller?.blackjackDouble({ interactivePeel: true }) ?? null,
          );
        },
        onBlackjackRevealDoubleCard: () => {
          this.broadcastDirector?.setCardSqueezeProgress?.(0);
          this.audioEngine?.endCardSqueeze?.();
          void this.handleUserResult(this.controller?.blackjackRevealDoubleCard?.() ?? null);
        },
        onBlackjackSplit: () => {
          (this.getAudioExt() as { playBlackjackAction?: (a: 'bet' | 'hit' | 'stand' | 'double' | 'split' | 'insurance' | 'bust', c?: AnySeatCompass) => void } | undefined)?.playBlackjackAction?.('split', 'south');
          void this.handleUserResult(this.controller?.blackjackSplit() ?? null);
        },
        onBlackjackInsurance: (accept, evenMoney) => {
          if (accept || evenMoney) {
            (this.getAudioExt() as { playBlackjackAction?: (a: 'bet' | 'hit' | 'stand' | 'double' | 'split' | 'insurance' | 'bust', c?: AnySeatCompass) => void } | undefined)?.playBlackjackAction?.('insurance', 'south');
          }
          void this.handleUserResult(
            this.controller?.blackjackInsurance(accept, Boolean(evenMoney)) ?? null,
          );
        },
        onBlackjackSurrender: () =>
          void this.handleUserResult(this.controller?.blackjackSurrender() ?? null),
        onBlackjackRebuy: (amountChips) => {
          const res = this.controller?.blackjackRebuy(amountChips) ?? null;
          this.persistCasinoBankrollIfApplicable(undefined, { isRebuy: true });
          if (res && this.controller?.isRoundOrMatchOver()) {
            this.playStepAudioAndFlight(res, 'south');
            this.handleShowdownNextHand();
            return;
          }
          void this.handleUserResult(res);
        },
      },
    );
  }

  private renderScreen(): void {
    this.syncShellAttributes();

    if (this.mode === 'lobby' || !this.controller) {
      this.tableStage.getDirectorApi?.()?.syncPokerBlackjackVisuals?.(null);
      this.broadcastChrome?.setVisible(false);
      const savedResume = this.pausedMatchSession
        ? {
            gameId: this.pausedMatchSession.config.gameId,
            gameTitle: getGameDef(this.pausedMatchSession.config.gameId).title,
          }
        : loadResumableMatchMeta();
      const audioSnap = this.audioEngine.getSnapshot();
      renderStartScreenHub(
        this.uiRoot,
        {
          worldId: this.config.worldId,
          deckId: this.config.deckId,
          leadPartnerId: this.partnerLineup[0],
          dailyStreak: this.save.dailyStreak,
          featuredGameId: this.config.gameId,
          resumableMatch: savedResume,
          isMusicPaused: audioSnap.isMusicPaused,
          isMasterMuted: audioSnap.isMasterMuted,
        },
        {
          onSelectGame: (gameId) => {
            this.openPregameSetup(gameId);
          },
          onQuickDeal: (gameId) => {
            void this.audioEngine.play('leather_box_open');
            void this.startGameById(gameId);
          },
          onResumeMatch: () => {
            void this.audioEngine.play('leather_box_open');
            void this.resumePausedMatch();
          },
          onToggleMute: () => {
            const muted = this.audioEngine.toggleMasterMuted();
            if (!muted) void this.audioEngine.playMenuUiFoley('toggle_snap');
            return muted;
          },
          onToggleMusicPause: () => {
            void this.audioEngine.playMenuUiFoley('toggle_snap');
            return this.audioEngine.toggleMusicPaused();
          },
          onOpenFolio: (tab) => {
            this.openParlorFolio(tab);
          },
          onKeyboardFocus: (cue) => this.tableStage.setKeyboardFocusCue(cue),
        },
      );
      this.bindLobbyFanAudioObserver();
      if (this.pwaUpdateReady) {
        this.handlePwaUpdateReady();
      }
      return;
    }

    const visual = this.controller.getVisualState();
    this.recordTurnReplaySnapshot(visual);
    this.tableStage.setCustomHandOrder(this.controller.getCustomHandOrder());
    this.syncStageVisualState(visual);
    this.stagedHandCard = this.tableStage.getStagedHandCard();
    this.syncBroadcastVisualTelemetry(visual);
    this.renderTableChromeOnly(visual);
    this.armSlowPlayNeedleTimer();
    this.armEphemeralChromeTimer(visual);
    this.armCpuTurnWatchdog();
  }

  /**
   * [BUG-020] Single-flight serialized theme & suit-ink rebuild:
   * Eliminates concurrent `setFourColorSuits` + `applyTheme` races so toggling `2-Color` <-> `4-Color`
   * and swapping decks (e.g. `Edo Ukiyo-e Woodblock`) ALWAYS applies the latest authoritative suit ink
   * and immediately refreshes both table and foreground hand textures!
   */
  private applyActiveThemeAndSync(opts?: { partnerPreviewId?: MascotId }): Promise<void> {
    this.themeApplyQueuedOpts = opts ?? {};
    if (this.themeApplyInFlight) {
      return this.themeApplyInFlight;
    }
    const runQueue = async (): Promise<void> => {
      while (this.themeApplyQueuedOpts !== null) {
        const nextOpts = this.themeApplyQueuedOpts;
        this.themeApplyQueuedOpts = null;
        const seq = ++this.themeApplySeq;
        const want4Color = getFourColorSuitMode(this.save);
        await this.applyStageThemeNow(nextOpts.partnerPreviewId ?? this.partnerLineup[0]);
        const curShowdown = this.broadcastDirector?.getRenderState(performance.now()).showdown;
        if (curShowdown?.active) {
          this.broadcastDirector?.setShowdownState({
            ...curShowdown,
            fourColorSuits: want4Color || getDeckDef(this.config.deckId).fourColor,
          });
        }
        if (seq === this.themeApplySeq) {
          if (this.mode === 'table' && this.controller) {
            const vis = this.controller.getVisualState();
            this.syncStageVisualState(vis);
            if (!this.isFolioOpen) {
              this.renderTableChromeOnly(vis);
            }
          } else if (this.mode === 'lobby' && !this.isFolioOpen) {
            this.renderScreen();
          }
        }
      }
    };
    const p = runQueue().finally(() => {
      if (this.themeApplyInFlight === p) {
        this.themeApplyInFlight = null;
      }
    });
    this.themeApplyInFlight = p;
    return p;
  }

  private handleUpdateConfig(patch: Partial<ClubTableConfigWithHouseRules>): void {
    const inLiveMatch = this.mode === 'table' && Boolean(this.controller);

    // Stage 5 `#2/#9`: Preserve all 1..5 explicit rival seat picks (e.g. 6-Max Poker Seat 1..5) instead of
    // truncating to 3 via `normalizePartnerLineup`, while keeping `this.partnerLineup` synced to the first 3!
    let preservedOpponents: MascotId[] | undefined;
    if (patch.opponents) {
      const deduped: MascotId[] = [];
      for (const raw of patch.opponents) {
        const canon = canonicalizeMascotId(raw);
        if (canon && !deduped.includes(canon)) deduped.push(canon);
        if (deduped.length === 5) break;
      }
      this.hasUserCustomizedRivals = true;
      this.partnerLineup = normalizePartnerLineup(deduped, this.partnerLineup);
      preservedOpponents = deduped.length > 0 ? deduped : [...this.partnerLineup];
    }
    const normalizedPatch = preservedOpponents
      ? { ...patch, opponents: preservedOpponents }
      : patch;
    if (normalizedPatch.houseRules) {
      this.save = updateHouseRules(normalizedPatch.houseRules);
    }

    if (inLiveMatch) {
      const base = this.stagedFolioConfig ?? this.config;
      const nextOpps = preservedOpponents ?? (base.opponents.length > 0 ? [...base.opponents] : [...this.partnerLineup]);
      this.stagedFolioConfig = {
        ...base,
        ...normalizedPatch,
        opponents: nextOpps,
      };
    } else {
      const nextOpps = preservedOpponents ?? (this.config.opponents.length > 0 ? [...this.config.opponents] : [...this.partnerLineup]);
      this.config = { ...this.config, ...normalizedPatch, opponents: nextOpps };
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
      if (normalizedPatch.opponents) {
        this.tableStage.getDirectorApi?.()?.setLobbyPreviewRival?.(this.partnerLineup[0]);
      }
      void this.applyActiveThemeAndSync({ partnerPreviewId: this.partnerLineup[0] });
      if (this.mode === 'lobby') {
        this.renderScreen();
      }
    }
    if (
      normalizedPatch.worldId !== undefined ||
      normalizedPatch.deckId !== undefined ||
      normalizedPatch.jumboIndex !== undefined ||
      normalizedPatch.autoPond !== undefined ||
      normalizedPatch.variantId !== undefined ||
      normalizedPatch.playerCount !== undefined ||
      normalizedPatch.difficulty !== undefined ||
      normalizedPatch.targetMode !== undefined ||
      normalizedPatch.opponents !== undefined
    ) {
      void this.audioEngine.playMenuUiFoley('toggle_snap');
    }
    if (normalizedPatch.worldId) {
      void this.audioEngine.setWorld(normalizedPatch.worldId);
      this.syncPullmanRailPassScheduler();
    }
  }

  private handleUpdateHouseRules(patch: Partial<HouseRulesOptions>): void {
    this.save = updateHouseRules(patch);
    void this.audioEngine.playMenuUiFoley('toggle_snap');
    const nextHouseRules = getHouseRules(this.save);
    this.config = { ...this.config, houseRules: nextHouseRules };
    if (this.stagedFolioConfig) {
      this.stagedFolioConfig = { ...this.stagedFolioConfig, houseRules: nextHouseRules };
    }
  }

  private handleUpdateGameplayOptions(patch: Partial<GameplayOptions>): void {
    this.save = updateGameplayOptions(patch);
    void this.audioEngine.playMenuUiFoley('toggle_snap');
    this.syncShellAttributes();

    if (patch.highlightLegalMoves !== undefined) {
      const enabled = getHighlightLegalMoves(this.save);
      this.tableStage.setDimUnplayableCards(enabled);
      this.controller?.setHighlightLegalMoves(enabled);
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
      // [BUG-020] Single serialized theme rebuild — NEVER fire racing setFourColorSuits() + applyTheme()!
      void this.applyActiveThemeAndSync({ partnerPreviewId: this.partnerLineup[0] });
    }

    // Wire all 5 Broadcast Presentation settings cleanly into BroadcastDirector, MultiGameController & AudioEngine
    if (patch.cameraIntensity !== undefined) {
      const ci = getCameraIntensity(this.save);
      this.broadcastDirector?.updatePreferences({ cameraIntensity: ci });
      if (ci === 'steady') {
        this.broadcastDirector?.notifyPlayerInteraction(performance.now());
      }
      this.syncCameraViewModeToStage({ blendMs: 360 });
    }
    if (patch.oddsMode !== undefined) {
      const om = getOddsMode(this.save);
      this.broadcastDirector?.updatePreferences({ oddsMode: om });
      this.controller?.setBroadcastOddsMode(om);
    }
    if (
      patch.tablePace !== undefined ||
      patch.pacePreset !== undefined ||
      patch.gamePace !== undefined
    ) {
      const tp = getTablePace(this.save);
      const pp = getPacePreset(this.save);
      this.broadcastDirector?.updatePreferences({ pacePreset: pp });
      this.controller?.setBroadcastPacePreset(pp);
      const ctrlExt = this.controller as unknown as {
        setTablePace?: (pace: TablePaceSetting) => void;
      };
      ctrlExt?.setTablePace?.(tp);
    }
    if (patch.handedness !== undefined) {
      this.broadcastDirector?.updatePreferences({ handedness: getHandedness(this.save) });
      if (this.mode === 'table' && this.controller) {
        this.renderTableChromeOnly(this.controller.getVisualState());
      }
    }
    if (patch.voiceFoleyEnabled !== undefined) {
      // Stage 4 Producer Mandate: 100% ZERO talking/vocal audio permanently.
      this.broadcastDirector?.setVoiceFoleyEnabled(false);
    }

    if (this.mode === 'table') {
      this.renderBroadcastHud();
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
      // Stage 8 2-Camera Architecture: normalize any legacy 'head_turn_pov' / 'topdown' / 'seated' -> 'eye_level'.
      if (this.broadcastDirector?.tableCam.getSnapshot().active) {
        this.applyTableCamSnapshotToStage(this.broadcastDirector.tableCam.release());
      }
      this.tableStage.setCameraMode('eye_level');
      this.syncCameraViewModeToStage({ blendMs: 360 });
    }
    if (patch.layoutMode) {
      this.tableStage.setLayoutMode(patch.layoutMode);
    }
    if ('equippedTrimId' in patch || 'fourColorSuitMode' in patch) {
      void this.applyActiveThemeAndSync();
    }
    if (
      patch.qualityTier !== undefined ||
      patch.cameraMode !== undefined ||
      patch.layoutMode !== undefined ||
      'equippedTrimId' in patch ||
      'fourColorSuitMode' in patch
    ) {
      void this.audioEngine.playMenuUiFoley('toggle_snap');
    }
  }

  private handleUpdateAudio(patch: Partial<ExtendedSaveState['audio']>): void {
    this.save = updateSaveAudio(patch);
    this.audioEngine.applySettings(this.save.audio);
    if (patch.ownMusicMode !== undefined || patch.partnerChimes !== undefined) {
      void this.audioEngine.playMenuUiFoley('toggle_snap');
    }
  }

  private openPregameSetup(gameId: GameId): void {
    void this.audioEngine.playMenuUiFoley('tray_open');
    const def = getGameDef(gameId);
    const variants = getVariantsForGame(gameId);
    const validVariant =
      gameId === this.config.gameId && variants.some((v) => v.id === this.config.variantId)
        ? this.config.variantId
        : variants[0].id;
    const nextCount: 1 | 2 | 3 | 4 | 5 | 6 =
      gameId === this.config.gameId && def.supportedPlayerCounts.includes(this.config.playerCount)
        ? this.config.playerCount
        : gameId === 'poker_holdem'
          ? 6
          : gameId === 'blackjack'
            ? 1
            : def.supportedPlayerCounts.includes(this.config.playerCount)
              ? this.config.playerCount
              : def.supportedPlayerCounts[0];

    const setupOpponentsSource = this.hasUserCustomizedRivals
      ? this.config.opponents
      : getSignatureOpponentsForGame(gameId);
    this.config = {
      ...this.config,
      gameId,
      variantId: validVariant,
      playerCount: nextCount,
      opponents: buildMatchOpponentRoster(gameId, nextCount, setupOpponentsSource, this.partnerLineup),
      isDailyChallenge: false,
      seed: undefined,
    };
    this.isFolioOpen = true;
    this.stagedFolioConfig = null;

    renderPregameSetupModal(this.modalRoot, {
      getConfig: () => this.config,
      getSave: () => this.save,
      audioEngine: this.audioEngine,
      onUpdateConfig: (patch) => this.handleUpdateConfig(patch),
      onUpdateHouseRules: (patch) => this.handleUpdateHouseRules(patch),
      onDeal: () => {
        this.isFolioOpen = false;
        void this.startGameById(this.config.gameId, {
          variantId: this.config.variantId,
          playerCount: this.config.playerCount,
          difficulty: this.config.difficulty,
          targetMode: this.config.targetMode,
          worldId: this.config.worldId,
          deckId: this.config.deckId,
          opponents: [...this.config.opponents],
        });
      },
      onCancel: () => {
        void this.audioEngine.playMenuUiFoley('tray_close');
        this.isFolioOpen = false;
        this.renderScreen();
      },
    });
  }

  private openParlorFolio(initialTab: FolioTabId): void {
    void this.audioEngine.playMenuUiFoley('tray_open');
    const inActiveMatch = this.mode === 'table' && Boolean(this.controller);
    this.runToken += 1;
    this.clearWarCollectState();
    this.cancelActiveCpuLoopAndDeliberation();
    this.isFolioOpen = true;
    this.activePopover = null;
    this.syncDirectorMultiFeeds();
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
      onUpdateHouseRules: (patch) => this.handleUpdateHouseRules(patch),
      onUpdateAudio: (patch) => this.handleUpdateAudio(patch),
      getCustomCardBackUrl: () => this.customCardBackUrl,
      onCustomCardBackChanged: (dataUrl) => {
        this.customCardBackUrl = dataUrl;
        void this.applyActiveThemeAndSync();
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
      onReturnLobby: () =>
        this.returnToLobby({
          stashResumable: Boolean(
            this.controller && !this.controller.isRoundOrMatchOver() && !this.activeShowdownSummary,
          ),
        }),
      onClose: () => {
        void this.audioEngine.playMenuUiFoley('tray_close');
        this.save = loadSaveState();
        this.isFolioOpen = false;
        this.stagedFolioConfig = null;
        this.flushInterruptedTableHolds();
        this.renderScreen();
        this.syncDirectorMultiFeeds();
        if (this.mode === 'table' && this.controller) {
          if (this.controller.isRoundOrMatchOver()) {
            if (!this.handleBlackjackFastOnTableSettlement()) {
              this.openPostHandCeremony();
            }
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

function installSafeVibrateGuard(): void {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  const nativeVibrate = navigator.vibrate.bind(navigator);
  try {
    Object.defineProperty(navigator, 'vibrate', {
      configurable: true,
      writable: true,
      value: (pattern: VibratePattern): boolean => {
        const navWithAct = navigator as Navigator & {
          userActivation?: { hasBeenActive?: boolean; isActive?: boolean };
        };
        if (navWithAct.userActivation && !navWithAct.userActivation.hasBeenActive) {
          return false;
        }
        try {
          return nativeVibrate(pattern);
        } catch {
          return false;
        }
      },
    });
  } catch {
    // Non-fatal if browser locks navigator.vibrate property descriptor
  }
}

if (
  typeof document !== 'undefined' &&
  document.getElementById('app') &&
  document.getElementById('stage-root')
) {
  installSafeVibrateGuard();
  const app = new ClassicsApp();
  void app.init();
}
