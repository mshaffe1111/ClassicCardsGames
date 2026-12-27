import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  VENUE_SPECTACLE_STAGING_BY_WORLD,
  type VictoryCelebrationPlan,
} from '../core/victoryCelebrations';
import { getDeckDef, getMascotDef, getWorldDef, resolveDeckId, resolveWorldId } from '../core/catalog';
import type {
  CameraMode,
  CanonicalDeckId,
  CanonicalWorldId,
  Card,
  DeckId,
  GameId,
  LayoutMode,
  MascotId,
  PokerSeatScreenAnchor,
  PokerTableDebugState,
  QualityTier,
  Rank,
  ScreenPoint2D,
  Suit,
  TableLayoutMode,
  WorldId,
} from '../core/types';
import type {
  BystanderWatchTarget,
  CardFlightEndpoint,
  CardFlightSpec,
  PartnerDecisionPosture,
  SeatCompass,
  TableSceneVisualState,
  VisualHandCard,
  VisualRivalSeat,
} from '../games/adapter';
import { CardAtlasComposer, getCardBackUvRect } from './cards/CardAtlasComposer';
import {
  CardInstancedPool,
  type CardHitProxy,
  type HandCardScreenBound,
  type SeatCompassDirection,
  type TableStackScreenBound,
} from './cards/CardInstancedPool';
import {
  DiegeticLobbyStage,
  TUCK_BOX_WORLD_POS,
  type LobbyHitAction,
  type LobbyUtilityId,
} from './lobby/DiegeticLobbyStage';
import {
  DEFAULT_ATMOSPHERE_MOOD,
  STAGE_2_CAMERA_RIG_CONTRACT,
  clampAtmosphereMood,
  clampNormalizedViewportRect,
  deduplicateMultiFeedSeats,
  getDefaultDiagonalCutLine,
  normalizeDirectorShotRequest,
  normalizePokerSeatKey,
  resolveDirectorBeatPlan,
  type ActiveMultiFeedLayoutState,
  type BroadcastMonitorFeedSpec,
  type BroadcastPipFeedSpec,
  type ChipDragPreviewState,
  type ChipTransferSpec,
  type DecisionBeatLensSpec,
  type DirectorActionKey,
  type DirectorAtmosphereMood,
  type DirectorExpressionKey,
  type DirectorGameplayBeat,
  type DirectorGazeTarget,
  type DirectorSeatWorldAnchor,
  type DirectorShotPreset,
  type DirectorShotRequest,
  type DirectorShotState,
  type DirectorVisualApi,
  type FeltGhostSlipSpec,
  type LobbySpatialAnchor,
  type LobbySpatialTargetKind,
  type NormalizedViewportRect,
  type PlayerTableEmoteId,
  type PokerBlackjackVisualState,
  type PokerSeatKey,
  type ResolvedAtmosphereMood,
  type RivalTemperamentState,
  type RivalThinkingPhase,
  type SouthChipStackScreenAnchor,
  type StageArrivalHighlightTone,
  type StageImpactJuiceKind,
  type StareDownTellType,
  type XRayTableSnapshot,
} from './DirectorVisualContract';
import { LivingPartnerRigManager } from './partners/LivingPartnerRig';
import { CinemaPostPipeline } from './post/CinemaPostPipeline';
import { PokerBlackjackPropsRig } from './props/PokerBlackjackPropsRig';
import { QualityGovernor } from './QualityGovernor';
import { SurfacePbrLibrary } from './tables/SurfacePbrFactory';
import {
  TABLE_WORLD_SPECS,
  WorldTableStageController,
  type DiegeticControlHit,
} from './tables/TableRegistry';

export interface StagedHandCardSelection {
  clickKey: string;
  cardId: string;
}

export interface TableStageCallbacks {
  // Lobby interactions
  onLobbySelectGame?: (gameId: GameId) => void;
  onLobbyOpenUtility?: (utilityId: LobbyUtilityId) => void;
  // In-game 3D tabletop interactions
  onHandCardClick?: (clickKey: string) => void;
  onHandCardPlayCommit?: (cardId: string) => void;
  onPairOrSlamHandCards?: (cardIdA: string, cardIdB: string, rank: Rank) => void;
  onStagedHandCardChange?: (staged: StagedHandCardSelection | null) => void;
  onHoverHandCardChange?: (hovered: StagedHandCardSelection | null) => void;
  onHandOrderChange?: (orderedCardIds: string[] | null) => void;
  onHandReorderSlide?: () => void;
  onHandCardDropOnRival?: (clickKey: string, rivalPlayerId: string) => void;
  onHandCardDropOnKnock?: (clickKey: string) => void;
  onRivalSeatClick?: (playerId: string) => void;
  onRivalBlindSlotClick?: (rivalId: string, slotIndex: number, insertSlot?: number) => void;
  onPondClick?: (pondSlot?: number, insertSlot?: number) => void;
  onCenterCardClick?: (actionId: string, insertSlot?: number) => void;
  onTableStackClick?: (actionId: string) => void;
  onWildSuitClick?: (suit: Suit) => void;
  onPassEnvelopeClick?: () => void;
  onDiegeticControlClick?: (control: DiegeticControlHit) => void;
  onBaizeTapDuringCpuTurn?: () => void;
}

export interface ClassicsPerfTelemetry {
  drawCalls: number;
  triangles: number;
  textures: number;
  geometries: number;
  estimatedVramMB: number;
  qualityTier: string;
  layoutMode: LayoutMode;
  isLobby: boolean;
  worldId: string;
  deckId: string;
}

declare global {
  interface Window {
    __CLASSICS_PERF__?: ClassicsPerfTelemetry;
  }
}

export interface KeyboardFocusCue {
  scope: 'lobby' | 'table';
  label: string;
  lobbyAction?: LobbyHitAction;
  cardTarget?: { kind: CardHitProxy['kind']; key: string };
  diegeticControl?: DiegeticControlHit;
}

export interface CameraFocusState {
  activeFocusSeat: SeatCompass;
  manualFocusSeat: SeatCompass | null;
  effectiveYawRad: number;
  orbitYawRad: number;
  cameraMode: CameraMode;
}

export interface SafeHeadRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface SafeNameplateAnchor {
  x: number;
  y: number;
  side: 'top' | 'left' | 'right' | 'bottom';
  prefer?: 'above' | 'below' | 'left' | 'right';
}

export interface SeatScreenProjection {
  playerId: string;
  compass: SeatCompass;
  headBounds: { minX: number; maxX: number; minY: number; maxY: number };
  safeHeadRect?: SafeHeadRect;
  safeNameplateAnchor?: SafeNameplateAnchor;
  anchorX: number;
  anchorY: number;
  isOffscreenLeft: boolean;
  isOffscreenRight: boolean;
}

export interface TableStage {
  init(
    container: HTMLElement,
    initialWorldId: WorldId,
    initialDeckId: DeckId,
    callbacks: TableStageCallbacks,
  ): Promise<void>;
  applyTheme(options: {
    worldId: WorldId;
    deckId: DeckId;
    jumboIndex: boolean;
    partnerPreviewId?: MascotId;
    customBackDataUrl?: string;
    equippedTrimId?: string;
    fourColorSuits?: boolean;
  }): Promise<void>;
  syncVisualState(state: TableSceneVisualState): void;
  setDiegeticCoachHint(hint: string | null): void;
  setKeyboardFocusCue(cue: KeyboardFocusCue | null): void;
  setDimUnplayableCards(enabled: boolean): void;
  setCustomHandOrder(orderedCardIds: string[] | null): void;
  getCustomHandOrder(): string[] | null;
  getStagedHandCard(): StagedHandCardSelection | null;
  clearStagedHandCard(): void;
  triggerCardRejectShake(cardId: string, durationMs?: number): void;
  triggerCardIllegalDropBounce(cardId: string): void;
  triggerTrickSweepToSeat(
    cardIds: string[],
    seatDir: SeatCompassDirection,
    durationMs?: number,
  ): void;
  triggerCardFlight(
    card: Card,
    faceUp: boolean,
    from: 'pond' | 'discard' | 'human' | { rivalId: string },
    to: 'pond' | 'discard' | 'human' | 'meld_left' | 'meld_right' | { rivalId: string },
    durationMs?: number,
  ): void;
  triggerCardFlightSpec(spec: CardFlightSpec, durationScale?: number): void;
  setLayoutMode(mode: LayoutMode): void;
  setCameraMode(mode: CameraMode): void;
  getCameraMode(): CameraMode;
  cycleCameraMode(): CameraMode;
  setCameraOrbitAndZoom(yawRad: number, pitchRad: number, zoomFactor?: number): void;
  resetCameraOrbitAndZoom(): void;
  resetCameraView(): void;
  hasCustomCameraOrbit(): boolean;
  focusSeatCompass(compass: SeatCompass | null): void;
  setTargetLockSeat(seatOrIndex: SeatCompass | number | null): void;
  getCameraFocusState(): CameraFocusState;
  setOnCameraProjectionChange(cb: (() => void) | null): void;
  setPartnerDebugExpression(
    playerIdOrIndex: string | number,
    opts: {
      blink?: number | null;
      gaze?: [number, number] | null;
      posture?: PartnerDecisionPosture;
    },
  ): void;
  setLobbyMode(isLobby: boolean): void;
  triggerLobbyDealFlight(gameId?: GameId): Promise<void>;
  setTableLayoutMode(mode: TableLayoutMode): void;
  getTableLayoutMode(): TableLayoutMode;
  getPokerTableDebugState(): PokerTableDebugState;
  setQualityTier(tier: QualityTier): void;
  getPerfTelemetry(): ClassicsPerfTelemetry;
  getProjectedTargets(): Array<{ kind: string; id: string; x: number; y: number }>;
  getSeatScreenProjections(): SeatScreenProjection[];
  getHandCardScreenBounds(): HandCardScreenBound[];
  getTableStackScreenBounds(): TableStackScreenBound[];
  getSceneVisibilitySnapshot(): {
    seatBackCenter: boolean;
    seatBackLeft: boolean;
    seatBackRight: boolean;
    passEnvelopeVisible: boolean;
  };
  getBackdropState(): { url: string; isFallback: boolean };
  getDirectorApi(): DirectorVisualApi;
  setDecisionBeatLensOffset?(
    specOrFovDeltaDeg: DecisionBeatLensSpec | number | null,
    hoverYawRad?: number,
    breathingScale?: number,
  ): void;
  getDecisionBeatLensState?(): {
    fovDeltaDeg: number;
    hoverYawRad: number;
    breathingScale: number;
    heatIntensity01: number;
  };
  triggerRiffleShuffleCut(durationMs?: number): void;
  setHoleCardSqueeze(cardId: string, amount01: number): void;
  clearHoleCardSqueezes(): void;
  syncPokerBlackjackVisuals(state: PokerBlackjackVisualState | null): void;
  triggerChipTransfer(spec: ChipTransferSpec): void;
  triggerBlackjackDiscardSweep(): void;
  triggerBlackjackReshuffleCeremony(): void;
  getBlackjackShoeMouthWorldPos(): [number, number, number];
  triggerStareDown(seatOrId: string, tellType: StareDownTellType, durationMs?: number): boolean;
  releaseStareDown(): void;
  triggerRabbitHunt(cards: Card[]): void;
  setChipDragPreview(preview: ChipDragPreviewState | null): void;
  getSouthChipStackScreenAnchor(): SouthChipStackScreenAnchor | null;
  setTableHeatTier(tier: 0 | 1 | 2 | 3): void;
  triggerFeltCheckTap(normX?: number, normY?: number): void;
  triggerHoleCardFoldFlick(bounceBackFreeCheck?: boolean): void;
  setAtmosphereMood(mood: DirectorAtmosphereMood): ResolvedAtmosphereMood;
  resetAtmosphereMood(): ResolvedAtmosphereMood;
  // v2.0 Mobile-First Broadcast Cinematography & Card-Theater API
  setTableCamActive(active: boolean, locked?: boolean, blendMs?: number): void;
  isTableCamActive(): boolean;
  isTableCamLocked(): boolean;
  setFeltTacticalBloom(active: boolean): void;
  triggerCameraMicroJolt(px?: number, ms?: number): void;
  triggerVenueColdOpen(worldId?: WorldId, onComplete?: () => void): void;
  cancelVenueColdOpen(): void;
  setRivalTurnHandDip(active: boolean): void;
  setRivalThinkingFidget(seatOrId: string, intensity01: number, falsePull?: boolean): boolean;
  triggerBystanderReaction(
    seatOrId: string,
    expr: DirectorExpressionKey,
    delayMs?: number,
    durationMs?: number,
  ): boolean;
  triggerTabletopSlamImpulse(intensity01: number): void;
  setPileSplayInspect(stackId: string | null): void;
  triggerHeroPickupPeel(
    card: Card,
    fromEndpoint: CardFlightEndpoint | [number, number, number] | string,
    durationMs?: number,
  ): void;
  triggerWarSpoilsDominoFlip(cards: Card[], stolenRoyalIds: string[], durationMs?: number): void;
  setCrazyEightsBaizeWatermark(suit: Suit | null): void;
  triggerFeltGhostSlip(spec: FeltGhostSlipSpec): void;
  // v2.0 Phase 2 Second-0 Living Lobby & Spatial Tap Targets
  setLobbyPreviewRival(mascotId: MascotId): void;
  getLobbySpatialAnchors(): LobbySpatialAnchor[];
  onLobbySpatialTap(cb: ((kind: LobbySpatialTargetKind) => void) | null): void;
  triggerLobbyDealTransition(gameId: GameId, onComplete?: () => void): void;
  setFourColorSuits(enabled: boolean): void;
  setHandVisible(visible: boolean): void;
  setXRayTableSnapshot(snapshot: XRayTableSnapshot | null): void;
  // --- Stage 3 Zero-Duplicate Main-Pass Seat Visibility Query ---
  getVisibleMainPassSeatIds(): string[];
  dispose(): void;
}

interface CameraPose {
  fov: number;
  position: THREE.Vector3;
  target: THREE.Vector3;
  viewOffsetPx: number;
}

interface DynamicFocusOffset {
  yawRad: number;
  targetOffset: THREE.Vector3;
}

interface VenueLightRig {
  keyPos: [number, number, number];
  rimPos: [number, number, number];
  rimIntensity: number;
  hemiIntensity: number;
  poolIntensity: number;
}

const VENUE_LIGHT_RIGS: Readonly<Record<CanonicalWorldId, VenueLightRig>> = {
  park_bench: {
    keyPos: [1.35, 2.85, -1.05],
    rimPos: [1.45, 1.85, -2.20],
    rimIntensity: 0.92,
    hemiIntensity: 0.96,
    poolIntensity: 0.94,
  },
  kitchen_morning: {
    keyPos: [-1.65, 2.55, -0.65],
    rimPos: [-1.85, 1.85, -1.95],
    rimIntensity: 0.78,
    hemiIntensity: 0.98,
    poolIntensity: 0.92,
  },
  aquarium_slate: {
    keyPos: [0.36, 2.55, 1.38],
    rimPos: [0.20, 2.10, -2.35],
    rimIntensity: 1.10,
    hemiIntensity: 0.88,
    poolIntensity: 1.24,
  },
  conservatory_hearth: {
    keyPos: [0.78, 2.48, 1.12],
    rimPos: [-1.95, 1.52, -1.65],
    rimIntensity: 0.90,
    hemiIntensity: 0.94,
    poolIntensity: 1.22,
  },
  pullman_express: {
    keyPos: [0.92, 1.50, -0.26],
    rimPos: [-1.45, 1.15, -1.55],
    rimIntensity: 1.12,
    hemiIntensity: 0.86,
    poolIntensity: 1.34,
  },
  velvet_club: {
    keyPos: [0.38, 2.68, 1.12],
    rimPos: [-0.25, 1.80, -2.28],
    rimIntensity: 0.92,
    hemiIntensity: 0.96,
    poolIntensity: 1.24,
  },
};

const PLAY_ZONE_DRAG_UP_THRESHOLD_PX = -52;
const HORIZONTAL_DRAG_THRESHOLD_PX = 10;
const TOUCH_HOLD_REORDER_MS = 175;

export function solveCameraPose(
  layoutMode: LayoutMode,
  cameraMode: CameraMode,
  _handFocused: boolean,
  width: number,
  height: number,
  isLobby: boolean,
  tableLayoutMode: TableLayoutMode = 'classic_4',
  hasSideRivals = false,
  pokerBlackjackMode: 'inactive' | 'poker' | 'blackjack' = 'inactive',
  rivalCount = 0,
): CameraPose {
  const safeH = Math.max(1, height);
  const aspect = width / safeH;
  const isPortrait = aspect < 0.85;
  const isMobileLandscape = aspect > 1.65 && safeH < 520;

  // Intimate Desktop & Landscape Monte Carlo Blackjack framing: octagonal table fills ~60-65% of the screen so Dealer & Split-Hand indices read in 0.15s!
  if (!isLobby && !isPortrait && pokerBlackjackMode === 'blackjack' && cameraMode !== 'topdown' && layoutMode !== 'L2') {
    if (isMobileLandscape) {
      // r2_04 fix: pull 4P/5P Blackjack back cleanly so back-row NW/NE rivals (e.g. Hector) never clip their crown at y=0px!
      if (tableLayoutMode === 'poker_6max' || rivalCount >= 4) {
        return {
          fov: 45,
          position: new THREE.Vector3(0, 1.04, 1.48),
          target: new THREE.Vector3(0, 0.145, -0.08),
          viewOffsetPx: 6,
        };
      }
      return {
        // Stage 5 C3 (`c2_12d` Landscape Blackjack bottom carpet void FIX): pull closer & flatter so plush emerald felt fills down to the dock!
        fov: 39,
        position: new THREE.Vector3(0, 0.82, 1.04),
        target: new THREE.Vector3(0, 0.055, -0.09),
        viewOffsetPx: 4,
      };
    }
    return {
      fov: 40,
      position: new THREE.Vector3(0, 1.06, 1.38),
      target: new THREE.Vector3(0, 0.095, -0.08),
      viewOffsetPx: 30,
    };
  }

  // Intimate Desktop & Landscape Texas Hold'em Poker framing (~18% tighter with full headroom above Beau's crown!):
  // DEFECT-06-01 FIX: On Desktop 1280x800 (aspect 1.60) in 6-Max Poker (`poker_6max` or >= 4 rivals), pull camera cleanly back
  // to `pos=(0, 1.30, 1.72), target=(0, 0.02, -0.08), fov=46, viewOffsetPx=8` so ALL 5 rivals + chair arms + Hero hole cards fit cleanly (04b!).
  if (!isLobby && !isPortrait && pokerBlackjackMode === 'poker' && cameraMode !== 'topdown' && layoutMode !== 'L2') {
    if (isMobileLandscape) {
      // Stage 4 Producer 15/100 6-Max P0 FIX (`BUG-S4-C4-13`): Drop 6-Max Landscape from high steep crane down to
      // true seated eye-level (`04b` perspective: y=0.88, z=1.44, tgtY=0.145, fov=42) -> kills 60% bare floor void,
      // frames sunlit balustrade + golden pond directly behind chairs & gives Hank's ears clean top headroom!
      if (tableLayoutMode !== 'poker_6max' && rivalCount < 4) {
        return {
          fov: 44,
          position: new THREE.Vector3(0, 0.94, 1.44),
          target: new THREE.Vector3(0, 0.165, -0.12),
          viewOffsetPx: 0,
        };
      }
      return {
        fov: 42,
        position: new THREE.Vector3(0, 0.88, 1.44),
        target: new THREE.Vector3(0, 0.145, -0.14),
        viewOffsetPx: 0,
      };
    }
    if (tableLayoutMode === 'poker_6max' || rivalCount >= 4) {
      return {
        fov: 43,
        position: new THREE.Vector3(0, 0.96, 1.56),
        target: new THREE.Vector3(0, 0.135, -0.14),
        viewOffsetPx: 4,
      };
    }
    return {
      fov: 43,
      position: new THREE.Vector3(0, 1.22, 1.66),
      target: new THREE.Vector3(0, 0.06, -0.08),
      viewOffsetPx: 8,
    };
  }

  // Stage 3 Wave 3.1 (#5) Modern High-DPI Portrait Phone Camera Rig (`412x915`–`448x998 @ 3x DPR` + `48px` top / `24px` bottom safe-area):
  // Lower seated eye height & flatter ~24-27 deg sightline so:
  //   1) Table front apron fills cleanly down behind bottom controls (0px dark under-table leg void — kills Producer circled Pixel Pro XL gap!)
  //   2) Real venue windows & architecture (velvet_club arched skyline, aquarium glass, pullman alps, park bridge) fill upper 50% behind rivals (NEVER diamond floor!)
  //   3) Rival heads have clean breathing headroom beneath top brass cornice + 48px notch safe-area!
  if (!isLobby && isPortrait && pokerBlackjackMode !== 'inactive' && cameraMode !== 'topdown' && layoutMode !== 'L2') {
    if (pokerBlackjackMode === 'blackjack') {
      // Stage 5 C5 (`[BUG-C4-P0-03]` Portrait Blackjack Shelldon eyelids/shell cornice clip + Zonal Blur r1c1 FIX):
      // Pull Portrait Blackjack cleanly back ~15% to (0, 0.84, 1.24, fov=45, tgt=(0, 0.135, -0.12)) so Shelldon's
      // FULL shell & eyes clear the top cornice bar cleanly (matching Plate 12) with 1:1 crisp texture density!
      return {
        fov: 45,
        position: new THREE.Vector3(0, 0.84, 1.24),
        target: new THREE.Vector3(0, 0.135, -0.12),
        viewOffsetPx: 0,
      };
    }
    if (rivalCount >= 4) {
      return {
        fov: 46,
        position: new THREE.Vector3(0, 0.88, 1.32),
        target: new THREE.Vector3(0, 0.14, -0.18),
        viewOffsetPx: 10,
      };
    }
    return {
      fov: 47,
      position: new THREE.Vector3(0, 0.86, 1.38),
      target: new THREE.Vector3(0, 0.14, -0.14),
      viewOffsetPx: 10,
    };
  }

  if (tableLayoutMode === 'poker_6max') {
    if (cameraMode === 'topdown' || layoutMode === 'L2') {
      if (isPortrait) {
        return {
          fov: 65,
          position: new THREE.Vector3(0, 3.26, 2.32),
          target: new THREE.Vector3(0, 0.0, -0.04),
          viewOffsetPx: 20,
        };
      }
      if (isMobileLandscape) {
        return {
          fov: 48,
          position: new THREE.Vector3(0, 1.84, 1.32),
          target: new THREE.Vector3(0, 0.0, -0.10),
          viewOffsetPx: 14,
        };
      }
      return {
        fov: 46,
        position: new THREE.Vector3(0, 1.88, 1.34),
        target: new THREE.Vector3(0, 0.0, -0.12),
        viewOffsetPx: 16,
      };
    }

    if (cameraMode === 'seated') {
      if (isPortrait) {
        return {
          fov: 65,
          position: new THREE.Vector3(0, 2.64, 3.38),
          target: new THREE.Vector3(0, 0.02, -0.06),
          viewOffsetPx: 24,
        };
      }
      // Stage 13 [BUG-TESTER-10]: North Star 04b eye-level seated 6-Max framing (kills high ceiling-security-cam tilt!)
      if (isMobileLandscape) {
        return {
          fov: 43.5,
          position: new THREE.Vector3(0, 0.84, 1.44),
          target: new THREE.Vector3(0, 0.11, -0.12),
          viewOffsetPx: 14,
        };
      }
      return {
        fov: 42.5,
        position: new THREE.Vector3(0, 0.86, 1.46),
        target: new THREE.Vector3(0, 0.11, -0.12),
        viewOffsetPx: 18,
      };
    }

    // Default 'eye_level' (L1/L3) in poker_6max
    if (isPortrait) {
      return {
        fov: 65,
        position: new THREE.Vector3(0, 2.74, 3.34),
        target: new THREE.Vector3(0, 0.0, -0.06),
        viewOffsetPx: 28,
      };
    }
    if (isMobileLandscape) {
      return {
        fov: 44.0,
        position: new THREE.Vector3(0, 0.88, 1.48),
        target: new THREE.Vector3(0, 0.10, -0.12),
        viewOffsetPx: 14,
      };
    }
    return {
      fov: 43.0,
      position: new THREE.Vector3(0, 0.90, 1.50),
      target: new THREE.Vector3(0, 0.10, -0.12),
      viewOffsetPx: 18,
    };
  }

  if (isLobby) {
    if (isPortrait) {
      // Stage 4 Intimate Hero Portrait Diorama: lowered eye-line (0.70 vs 0.94 kills bare carpet gap behind Gus's shoulders!),
      // frames Gus + glowing brass lamp + beveled table + 4 Aces + Tuck Box (safely >= 24px inside 390px edge!) inside Mobile UI's 13%-66.5% vh window!
      return {
        fov: 43.5,
        position: new THREE.Vector3(-0.068, 0.70, 1.21),
        target: new THREE.Vector3(0.012, 0.145, -0.22),
        viewOffsetPx: 66,
      };
    }
    if (isMobileLandscape) {
      // Stage 4 Intimate CinemaScope Start Screen Diorama: kills bare side carpet & frames Gus + table + glowing window cleanly above bottom deck!
      return {
        fov: 35,
        position: new THREE.Vector3(-0.065, 0.54, 1.12),
        target: new THREE.Vector3(0.015, 0.19, -0.22),
        viewOffsetPx: 32,
      };
    }
    // Stage 4 Wide Desktop (1280x800+) Intimate Studio Diorama (`BUG-S4-GFX-03` + `[BUG-S4-C1-13]` KILLER!):
    // Lower -14.2 deg seated parlor eye-line + tighter 36 deg telephoto lens kills the infinite stretched carpet floor,
    // tiny floating table, and cut-off top-right Pullman window, while viewOffsetPx=106 lifts all 4 Aces 100% above the 8 game covers!
    return {
      fov: 36,
      position: new THREE.Vector3(-0.075, 0.56, 1.16),
      target: new THREE.Vector3(0.015, 0.21, -0.22),
      viewOffsetPx: 106,
    };
  }

  if (cameraMode === 'topdown' || layoutMode === 'L2') {
    if (isPortrait) {
      // BUG-016: Tight seated lean-over tabletop overview (pitch = 63.1 deg in 62..65 deg band, >58 deg rival fade):
      // fills ~92%+ of vertical Portrait screen with tabletop felt & razor-sharp cards (ZERO 25% wasted carpet + table pedestal legs!)
      return {
        fov: 44,
        position: new THREE.Vector3(0, 1.30, 0.64),
        target: new THREE.Vector3(0, 0.00, -0.02),
        viewOffsetPx: 14,
      };
    }
    if (isMobileLandscape) {
      // Natural seated lean-over tabletop overview: pitch = 64.1 deg (62..65 deg)
      return {
        fov: 44,
        position: new THREE.Vector3(0, 1.32, 0.62),
        target: new THREE.Vector3(0, 0.00, -0.02),
        viewOffsetPx: 22,
      };
    }
    // Desktop Overhead: natural seated lean-over pitch = 63.8 deg (62..65 deg)
    return {
      fov: 44,
      position: new THREE.Vector3(0, 1.38, 0.66),
      target: new THREE.Vector3(0, 0.00, -0.02),
      viewOffsetPx: 24,
    };
  }

  if (cameraMode === 'seated') {
    if (isPortrait) {
      return {
        fov: 60,
        position: new THREE.Vector3(0, 1.02, 1.68),
        target: new THREE.Vector3(0, 0.06, -0.06),
        viewOffsetPx: 32,
      };
    }
    if (isMobileLandscape) {
      // Wide CinemaScope seated span so all 3 rivals sit 100% unclipped side-by-side!
      return {
        fov: 46,
        position: new THREE.Vector3(0, 0.74, 1.38),
        target: new THREE.Vector3(0, 0.09, -0.06),
        viewOffsetPx: 20,
      };
    }
    return {
      fov: 46,
      position: new THREE.Vector3(0, 0.76, 1.38),
      target: new THREE.Vector3(0, 0.09, -0.06),
      viewOffsetPx: 24,
    };
  }

  // Default 'eye_level' (Cinematic Angled Over-The-Shoulder Hero Broadcast):
  // - Portrait (390x844 & 360x660): Low-slung asymmetric 3/4 seated Hero angle (kills flat straight-on 0 deg security webcam!),
  //   sweeping diagonally across the warm-lit playfield with curved 3D hand foreground & living rival companionship!
  // - Portrait (390x844): Tight rail-edge Broadcast Hero across ALL 6 games (BUG-049: ZERO 2m dollhouse carpet/pedestal-leg void!)
  // - Landscape (844x390) & Desktop (1280x800): Subtle asymmetric CinemaScope Hero; 1v1 pulls tighter with Stock/Upcard cleanly above hand!
  if (isPortrait) {
    if (!hasSideRivals) {
      // BUG-049: Tight rail-edge 1v1 Portrait Hero (Gin/War/2P) — HUGE readable Stock/Upcard with ZERO carpet void
      // AND guaranteed >= 42px headroom above Hank's tall mule ears during hero_laydown_follow!
      return {
        fov: 47,
        position: new THREE.Vector3(-0.06, 0.80, 1.14),
        target: new THREE.Vector3(0.02, 0.178, -0.155),
        viewOffsetPx: 0,
      };
    }
    return {
      fov: 48,
      position: new THREE.Vector3(-0.105, 0.825, 1.215),
      target: new THREE.Vector3(0.030, 0.115, -0.145),
      viewOffsetPx: 0,
    };
  }
  if (isMobileLandscape) {
    if (!hasSideRivals) {
      // Tight CinemaScope 1v1 Mobile Landscape (Go Fish/Gin/War/2P): kills 55% empty side-carpet dollhouse waste!
      return {
        fov: 39,
        position: new THREE.Vector3(-0.06, 0.72, 1.04),
        target: new THREE.Vector3(0.02, 0.135, -0.15),
        viewOffsetPx: 4,
      };
    }
    if (pokerBlackjackMode === 'poker') {
      // 4P Poker Mobile Landscape (915x412 / 844x390): lower eye (0.78) + higher aim (target.y = 0.215) tilts net pitch up so North Gus drops cleanly below the top blinds/pot bar!
      return {
        fov: 47,
        position: new THREE.Vector3(0.0, 0.78, 1.48),
        target: new THREE.Vector3(0.0, 0.215, -0.14),
        viewOffsetPx: 4,
      };
    }
    return {
      fov: 45,
      position: new THREE.Vector3(-0.10, 0.78, 1.32),
      target: new THREE.Vector3(0.03, 0.145, -0.14),
      viewOffsetPx: 4,
    };
  }
  if (!hasSideRivals) {
    // Tight 1v1 Desktop CinemaScope (Gin/War/2P): keeps BOTH Stock/Upcard cleanly ABOVE 10-card hand AND Gus's full hair/ears unclipped!
    return {
      fov: 40,
      position: new THREE.Vector3(-0.08, 0.84, 1.24),
      target: new THREE.Vector3(0.02, 0.088, -0.10),
      viewOffsetPx: 22,
    };
  }
  // BUG-058: Near-square / narrow tablet aspect ratios (0.85..1.22, e.g. 768x860):
  // For narrow near-square (< 0.98, e.g. 768x860), tighten naturally to fov 42 / z 1.07 so side card-fan edge slivers
  // stay cleanly off-screen until the camera pans on rival turns, with ZERO pedestal legs & crisp North headroom!
  if (aspect >= 0.85 && aspect < 0.98) {
    return {
      fov: 42,
      position: new THREE.Vector3(0, 0.84, 1.07),
      target: new THREE.Vector3(0, 0.110, -0.18),
      viewOffsetPx: 0,
    };
  }
  if (aspect >= 0.98 && aspect < 1.22) {
    return {
      fov: 44,
      position: new THREE.Vector3(-0.06, 0.86, 1.12),
      target: new THREE.Vector3(0.02, 0.095, -0.18),
      viewOffsetPx: 0,
    };
  }
  return {
    fov: 42,
    position: new THREE.Vector3(-0.11, 0.84, 1.38),
    target: new THREE.Vector3(0.03, 0.10, -0.12),
    viewOffsetPx: 24,
  };
}

function getDynamicFocusOffset(seat: SeatCompass, isPortrait: boolean): DynamicFocusOffset {
  if (isPortrait) {
    switch (seat) {
      case 'north':
        return { yawRad: 0, targetOffset: new THREE.Vector3(0, 0.03, -0.08) };
      case 'west':
        return { yawRad: 0.18, targetOffset: new THREE.Vector3(-0.54, 0.06, -0.02) };
      case 'east':
        return { yawRad: -0.18, targetOffset: new THREE.Vector3(0.54, 0.06, -0.02) };
      case 'south':
      default:
        return { yawRad: 0, targetOffset: new THREE.Vector3(0, 0, 0) };
    }
  }
  switch (seat) {
    case 'north':
      return { yawRad: 0, targetOffset: new THREE.Vector3(0, 0.015, -0.04) };
    case 'west':
      return { yawRad: 0.07, targetOffset: new THREE.Vector3(-0.08, 0.01, -0.02) };
    case 'east':
      return { yawRad: -0.07, targetOffset: new THREE.Vector3(0.08, 0.01, -0.02) };
    case 'south':
    default:
      return { yawRad: 0, targetOffset: new THREE.Vector3(0, 0, 0) };
  }
}

/**
 * Analytical 2nd-order critically-damped Steadicam spring step (zero overshoot, C1 continuous velocity).
 * Drives position, target, FOV, and viewOffsetPx with one identical natural frequency omega!
 */
function stepCriticallyDamped(
  current: number,
  target: number,
  velocity: number,
  omega: number,
  dt: number,
): [number, number] {
  const delta = current - target;
  const temp = (velocity + omega * delta) * dt;
  const exp = Math.exp(-omega * dt);
  const nextVel = (velocity - omega * temp) * exp;
  const nextVal = target + (delta + temp) * exp;
  return [nextVal, nextVel];
}

export type DirectorViewportClass = 'portrait' | 'mobile_landscape' | 'desktop';

export function classifyDirectorViewport(width: number, height: number): DirectorViewportClass {
  const safeW = Math.max(1, width);
  const safeH = Math.max(1, height);
  if (safeW / safeH < 0.85) return 'portrait';
  if (safeW > safeH && safeH <= 500) return 'mobile_landscape';
  return 'desktop';
}

export interface VenueColdOpenTrack {
  worldId: CanonicalWorldId;
  viewportClass: DirectorViewportClass;
  durationMs: number;
  startPosition: THREE.Vector3;
  startTarget: THREE.Vector3;
  startFov: number;
  endPosition: THREE.Vector3;
  endTarget: THREE.Vector3;
  endFov: number;
}

const COLD_OPEN_WORLD_PROFILES: Readonly<
  Record<
    CanonicalWorldId,
    {
      startPos: [number, number, number];
      startTarget: [number, number, number];
      portraitFov: number;
      landscapeFov: number;
    }
  >
> = {
  park_bench: {
    startPos: [0.10, 1.62, 2.38],
    startTarget: [0.0, 0.56, -0.94],
    portraitFov: 54,
    landscapeFov: 44,
  },
  velvet_club: {
    startPos: [-0.18, 1.50, 2.18],
    startTarget: [0.0, 0.48, -0.78],
    portraitFov: 52,
    landscapeFov: 42,
  },
  pullman_express: {
    startPos: [-0.26, 1.34, 2.08],
    startTarget: [-0.14, 0.36, -0.72],
    portraitFov: 53,
    landscapeFov: 42,
  },
  kitchen_morning: {
    startPos: [0.20, 1.44, 2.12],
    startTarget: [0.12, 0.44, -0.68],
    portraitFov: 53,
    landscapeFov: 43,
  },
  aquarium_slate: {
    startPos: [0.0, 1.66, 2.32],
    startTarget: [0.0, 0.54, -0.92],
    portraitFov: 54,
    landscapeFov: 43,
  },
  conservatory_hearth: {
    startPos: [-0.24, 1.40, 2.14],
    startTarget: [-0.16, 0.38, -0.74],
    portraitFov: 52,
    landscapeFov: 42,
  },
};

export function solveVenueColdOpenTrack(
  worldId: WorldId,
  width: number,
  height: number,
  endPose?: { position: THREE.Vector3; target: THREE.Vector3; fov: number },
): VenueColdOpenTrack {
  const canonical = resolveWorldId(worldId);
  const viewportClass = classifyDirectorViewport(width, height);
  const profile = COLD_OPEN_WORLD_PROFILES[canonical];
  const fallbackEnd = solveCameraPose('L3', 'eye_level', false, width, height, false);
  const endPosition = (endPose?.position ?? fallbackEnd.position).clone();
  const endTarget = (endPose?.target ?? fallbackEnd.target).clone();
  const endFov = endPose?.fov ?? fallbackEnd.fov;

  const isPortrait = viewportClass === 'portrait';
  const startPosition = new THREE.Vector3(
    profile.startPos[0] * (isPortrait ? 0.65 : 1.0),
    profile.startPos[1] + (isPortrait ? 0.24 : 0.0),
    profile.startPos[2] + (isPortrait ? 0.36 : -0.18),
  );
  const startTarget = new THREE.Vector3(
    profile.startTarget[0] * (isPortrait ? 0.65 : 1.0),
    profile.startTarget[1] + (isPortrait ? 0.14 : 0.0),
    profile.startTarget[2],
  );
  return {
    worldId: canonical,
    viewportClass,
    durationMs: 2200,
    startPosition,
    startTarget,
    startFov: isPortrait ? profile.portraitFov : profile.landscapeFov,
    endPosition,
    endTarget,
    endFov,
  };
}

export interface DirectorPresetOpticsResult {
  preset: DirectorShotPreset;
  viewportClass: DirectorViewportClass;
  fov: number;
  position: THREE.Vector3;
  target: THREE.Vector3;
  viewOffsetPx: number;
  zoomFactor: number;
  clampedYawRad: number;
  lateralTruckX: number;
  pitchDeg: number;
}

export const WHIP_PAN_MAX_YAW_SIDE_RAD = 0.244; // <= +-14 deg West/East (safe 2.5D stop-motion cone)
export const WHIP_PAN_MAX_YAW_NORTH_RAD = 0.279; // <= +-16 deg North
export const WHIP_PAN_MAX_LATERAL_TRUCK_M = 0.28;
export const OVERHEAD_PITCH_FEATHER_START_DEG = 58;

function resolveWhipSeatCompass(
  focusSeatOrId: string | null | undefined,
  matchedAnchor: DirectorSeatWorldAnchor | null | undefined,
): 'north' | 'west' | 'east' {
  if (matchedAnchor) return matchedAnchor.compass;
  const raw = (focusSeatOrId ?? '').toLowerCase();
  if (raw === 'west' || raw === 'west_near' || raw === 'west_far' || raw === 'north_west' || raw.includes('west')) {
    return 'west';
  }
  if (raw === 'east' || raw === 'east_near' || raw === 'east_far' || raw === 'north_east' || raw.includes('east')) {
    return 'east';
  }
  return 'north';
}

export function solveDirectorPresetOptics(params: {
  preset:
    | 'eyes_over_cards'
    | 'close_up_rival'
    | 'table_cam'
    | 'macro_felt'
    | 'whip_pan_chain'
    | 'cold_open'
    | 'rail_left'
    | 'rail_right'
    | 'table_showcase_overhead'
    | 'cross_table_cam'
    | 'classic_seated'
    | 'player_ots'
    | 'side_duel_angle'
    | 'rival_pan_iso'
    | 'overhead_set_showcase'
    | 'master_establishing'
    | 'split_screen_duel'
    | 'iso_actor_0deg'
    | 'overhead_felt_action'
    | 'head_turn_pov'
    | 'table_rail_pot_cam'
    | 'macro_card_reveal_cam'
    | 'chip_rail_macro'
    | 'card_laydown_overhead'
    | 'war_4th_card_split'
    | 'room_establisher_brief'
    | 'calm_tell_closeup'
    | 'wsop_rail_holecam';
  width: number;
  height: number;
  worldId?: WorldId;
  focusSeatOrId?: string | null;
  matchedAnchor?: DirectorSeatWorldAnchor | null;
  requestedYawRad?: number;
  requestedFov?: number;
  basePose?: CameraPose;
  preserveFeltContext?: boolean;
  pokerBlackjackMode?: 'inactive' | 'poker' | 'blackjack';
  tableLayoutMode?: TableLayoutMode;
  gazePivotOnly?: boolean;
  studioFrontEyePos?: [number, number, number] | null;
  /** Stage 10: Active gameId & Studio Monitor flag so Gin Rummy / Multi-Seat Blackjack lock rock-steady framing. */
  gameId?: string;
  hasDualMonitors?: boolean;
}): DirectorPresetOpticsResult {
  const viewportClass = classifyDirectorViewport(params.width, params.height);
  const computePitchDeg = (pos: THREE.Vector3, tgt: THREE.Vector3): number => {
    const horiz = Math.max(0.001, Math.hypot(pos.x - tgt.x, pos.z - tgt.z));
    return THREE.MathUtils.radToDeg(Math.atan2(pos.y - tgt.y, horiz));
  };

  if (params.preset === 'player_ots') {
    // CAM 2B — North Star Dead-Level Symmetrical Player Turn (`x = 0.0`, `04b` invariant):
    // Kills crooked diagonal table skew while keeping crisp seated-player depth, elevation & FOV separation!
    if (params.pokerBlackjackMode && params.pokerBlackjackMode !== 'inactive' && params.basePose) {
      const position = new THREE.Vector3(
        0.0,
        Math.max(0.58, params.basePose.position.y - (viewportClass === 'portrait' ? 0.04 : 0.05)),
        params.basePose.position.z + 0.02,
      );
      const target = new THREE.Vector3(0.0, params.basePose.target.y, params.basePose.target.z);
      return {
        preset: 'player_ots',
        viewportClass,
        fov: params.basePose.fov,
        position,
        target,
        viewOffsetPx: params.basePose.viewOffsetPx,
        zoomFactor: 1.0,
        clampedYawRad: 0,
        lateralTruckX: 0,
        pitchDeg: computePitchDeg(position, target),
      };
    }
    if (viewportClass === 'portrait') {
      const position = new THREE.Vector3(0.0, 0.82, 1.18);
      const target = new THREE.Vector3(0.0, 0.120, -0.15);
      return {
        preset: 'player_ots',
        viewportClass,
        fov: 47,
        position,
        target,
        viewOffsetPx: 0,
        zoomFactor: 1.0,
        clampedYawRad: 0,
        lateralTruckX: 0,
        pitchDeg: computePitchDeg(position, target),
      };
    }
    if (viewportClass === 'mobile_landscape') {
      const position = new THREE.Vector3(0.0, 0.66, 1.12);
      const target = new THREE.Vector3(0.0, 0.145, -0.15);
      return {
        preset: 'player_ots',
        viewportClass,
        fov: 41,
        position,
        target,
        viewOffsetPx: 4,
        zoomFactor: 1.0,
        clampedYawRad: 0,
        lateralTruckX: 0,
        pitchDeg: computePitchDeg(position, target),
      };
    }
    const position = new THREE.Vector3(0.0, 0.72, 1.20);
    const target = new THREE.Vector3(0.0, 0.135, -0.15);
    return {
      preset: 'player_ots',
      viewportClass,
      fov: 41,
      position,
      target,
      viewOffsetPx: 10,
      zoomFactor: 1.0,
      clampedYawRad: 0,
      lateralTruckX: 0,
      pitchDeg: computePitchDeg(position, target),
    };
  }

  if (params.preset === 'side_duel_angle') {
    // CAM 5 — Dead-Level Low Ringside Poker-Rail Duel Lens (`x = 0.0`, `04b` symmetry):
    // Delivers dramatic low ringside elevation (`y = 0.54..0.56`) + tight telephoto focal length (`fov 36..42`)
    // with ZERO crooked diagonal table skew and ZERO sideways character wafering!
    if (viewportClass === 'portrait') {
      // Broadcast play_03_gin_mid_turn fix: keep low ringside drama for Poker/Blackjack (no foreground card fan),
      // while lifting classic card-hand Portrait side_duel_angle to y = 0.76 / target.y = 0.125 / fov = 44.5
      // so Stock & Discard stay 100% clear above Hero's 10-card fan across Gin Rummy, Crazy Eights & Go Fish!
      const isPbNoHandFan =
        params.pokerBlackjackMode === 'poker' || params.pokerBlackjackMode === 'blackjack';
      const position = new THREE.Vector3(0.0, isPbNoHandFan ? 0.60 : 0.76, 1.14);
      const target = new THREE.Vector3(0.0, isPbNoHandFan ? 0.155 : 0.125, isPbNoHandFan ? -0.18 : -0.15);
      return {
        preset: 'side_duel_angle',
        viewportClass,
        fov: isPbNoHandFan ? 42 : 44.5,
        position,
        target,
        viewOffsetPx: 0,
        zoomFactor: 1.0,
        clampedYawRad: 0,
        lateralTruckX: 0,
        pitchDeg: computePitchDeg(position, target),
      };
    }
    if (viewportClass === 'mobile_landscape') {
      // BUG-Q24-03 FIX: Keep low ringside elevation (y = 0.54, fov = 38) strictly for Poker/Blackjack (no foreground 10-card fan),
      // while lifting classic card-hand games (Gin Rummy, Crazy Eights, Go Fish, Hearts) so Stock & Discard stay 100% clear above Hero's hand!
      const isPbNoHandFan =
        params.pokerBlackjackMode === 'poker' || params.pokerBlackjackMode === 'blackjack';
      const position = new THREE.Vector3(0.0, isPbNoHandFan ? 0.54 : 0.68, 1.18);
      const target = new THREE.Vector3(0.0, isPbNoHandFan ? 0.14 : 0.135, isPbNoHandFan ? -0.16 : -0.15);
      return {
        preset: 'side_duel_angle',
        viewportClass,
        fov: isPbNoHandFan ? 38 : 42,
        position,
        target,
        viewOffsetPx: 4,
        zoomFactor: 1.0,
        clampedYawRad: 0,
        lateralTruckX: 0,
        pitchDeg: computePitchDeg(position, target),
      };
    }
    if (params.tableLayoutMode === 'poker_6max' && viewportClass === 'desktop') {
      const position = new THREE.Vector3(0.0, 1.30, 1.72);
      const target = new THREE.Vector3(0.0, 0.02, -0.08);
      return {
        preset: 'side_duel_angle',
        viewportClass,
        fov: 46,
        position,
        target,
        viewOffsetPx: 8,
        zoomFactor: 1.0,
        clampedYawRad: 0,
        lateralTruckX: 0,
        pitchDeg: computePitchDeg(position, target),
      };
    }
    // BUG-Q24-03 FIX: Desktop classic card-hand games (Gin Rummy Turn 2+, Crazy Eights, Hearts, Go Fish) stay elevated (y = 0.78, z = 1.28, fov = 43)
    // so Stock & Discard NEVER drop behind Hero's foreground hand or hijack Stock hit-testing, while Poker/Blackjack keep the low ringside lens!
    const isPbNoHandFanDesk =
      params.pokerBlackjackMode === 'poker' || params.pokerBlackjackMode === 'blackjack';
    const position = isPbNoHandFanDesk
      ? new THREE.Vector3(0.0, 0.56, 1.18)
      : new THREE.Vector3(0.0, 0.78, 1.28);
    const target = isPbNoHandFanDesk
      ? new THREE.Vector3(0.0, 0.13, -0.16)
      : new THREE.Vector3(0.0, 0.13, -0.14);
    return {
      preset: 'side_duel_angle',
      viewportClass,
      fov: isPbNoHandFanDesk ? 36 : 43,
      position,
      target,
      viewOffsetPx: isPbNoHandFanDesk ? 8 : 10,
      zoomFactor: 1.0,
      clampedYawRad: 0,
      lateralTruckX: 0,
      pitchDeg: computePitchDeg(position, target),
    };
  }

  if (params.preset === 'rival_pan_iso') {
    // CAM 3 — North Star Straight-On 0-Deg Rival Iso OR Seated Human Head-Turn POV (`gazePivotOnly: true`):
    const compass = resolveWhipSeatCompass(params.focusSeatOrId, params.matchedAnchor);
    const rawKey = (params.focusSeatOrId ?? '').trim().toLowerCase();
    const isFarWing6Max =
      params.matchedAnchor?.seat6Max === 'west_far' ||
      params.matchedAnchor?.seat6Max === 'east_far' ||
      rawKey === 'west_far' ||
      rawKey === 'north_west' ||
      rawKey === 'east_far' ||
      rawKey === 'north_east';
    const isSideSeat = !isFarWing6Max && (compass === 'west' || compass === 'east');
    const sideSign =
      params.matchedAnchor?.seat6Max === 'west_far' || rawKey === 'west_far' || rawKey === 'north_west' || compass === 'west'
        ? -1
        : 1;
    const anchorX =
      params.matchedAnchor?.eyeWorldPos[0] ?? (isFarWing6Max ? sideSign * 0.56 : isSideSeat ? sideSign * 0.66 : 0.0);
    const anchorY = params.matchedAnchor?.eyeWorldPos[1] ?? (isSideSeat ? 0.34 : 0.38);
    const anchorZ =
      params.matchedAnchor?.eyeWorldPos[2] ?? (isFarWing6Max ? -0.495 : isSideSeat ? -0.12 : -0.44);

    if (!params.gazePivotOnly && params.studioFrontEyePos) {
      // Producer Stage 5 Live Order: ZERO side-view/oblique 2.5D cutouts in TV Broadcast — shoot side rivals dead-on 0°!
      const [sx, sy, sz] = params.studioFrontEyePos;
      const dist = viewportClass === 'portrait' ? 1.60 : viewportClass === 'mobile_landscape' ? 1.70 : 1.76;
      const clampedFov =
        typeof params.requestedFov === 'number' && Number.isFinite(params.requestedFov)
          ? THREE.MathUtils.clamp(params.requestedFov, 26, 40)
          : viewportClass === 'portrait'
            ? 35
            : viewportClass === 'mobile_landscape'
              ? 33
              : 32;
      const visibleH = 2 * dist * Math.tan(THREE.MathUtils.degToRad(clampedFov * 0.5));
      const targetY = Math.max(0.15, sy - 0.12 * visibleH);
      const position = new THREE.Vector3(sx, Math.max(0.30, targetY + 0.07), sz + dist);
      const target = new THREE.Vector3(sx, targetY, sz);
      return {
        preset: 'rival_pan_iso',
        viewportClass,
        fov: clampedFov,
        position,
        target,
        viewOffsetPx: 0,
        zoomFactor: 1.0,
        clampedYawRad: 0,
        lateralTruckX: 0,
        pitchDeg: computePitchDeg(position, target),
      };
    }

    // Seated Human Head-Turn POV: anchor camera strictly at seated eye position (`x = 0`) and gently pivot look target
    // toward the active rival like a real person turning their head at the table (ZERO rollercoaster camera flying!).
    if (params.gazePivotOnly && params.basePose) {
      const position = new THREE.Vector3(0.0, params.basePose.position.y, params.basePose.position.z);
      const target = new THREE.Vector3(
        THREE.MathUtils.clamp(anchorX * 0.52, -0.34, 0.34),
        Math.max(params.basePose.target.y, anchorY - 0.14),
        THREE.MathUtils.lerp(params.basePose.target.z, anchorZ, 0.42),
      );
      const clampedFov =
        typeof params.requestedFov === 'number' && Number.isFinite(params.requestedFov)
          ? THREE.MathUtils.clamp(params.requestedFov, 28, params.basePose.fov)
          : Math.max(30, params.basePose.fov - 2);
      return {
        preset: 'rival_pan_iso',
        viewportClass,
        fov: clampedFov,
        position,
        target,
        viewOffsetPx: params.basePose.viewOffsetPx,
        zoomFactor: 1.0,
        clampedYawRad: 0,
        lateralTruckX: 0,
        pitchDeg: computePitchDeg(position, target),
      };
    }

    const isTelephotoStare =
      typeof params.requestedFov === 'number' &&
      Number.isFinite(params.requestedFov) &&
      params.requestedFov <= 33;
    const isPortraitPokerIso =
      viewportClass === 'portrait' && params.pokerBlackjackMode === 'poker';
    const eyeAimDropY = isPortraitPokerIso ? 0.06 : isTelephotoStare ? 0.085 : 0.12;
    if (viewportClass === 'portrait') {
      // q23_03 Old Maid Portrait side-seat fix: widen Portrait side-seat Iso FOV (39 deg, min 37 deg),
      // pull back slightly (1.33m), and center target between rival head & outstretched card fan (`anchorX - sideSign * 0.115`)
      // so ALL 5 pluckable Old Maid cards sit 100% unclipped inside 390px/412px viewports!
      const baseFov = isSideSeat ? 39 : 33;
      const clampedFov =
        typeof params.requestedFov === 'number' && Number.isFinite(params.requestedFov)
          ? THREE.MathUtils.clamp(params.requestedFov, isSideSeat ? 37 : 26, 44)
          : baseFov;
      // Straight-on 0 deg TV seat iso (North dead-center x = anchorX; far wings aligned with ~20 deg inward seat normal!)
      const position = isFarWing6Max
        ? new THREE.Vector3(anchorX - sideSign * 0.28, 0.58, 1.02)
        : isSideSeat
          ? new THREE.Vector3(anchorX - sideSign * 0.68, 0.58, anchorZ + 1.14)
          : new THREE.Vector3(anchorX, 0.58, 1.08);
      // Plate 07 Go Fish Live Ask / Rival Pan Iso: keep targeted side-seat rival DEAD-CENTER horizontally (zero ear/cheek clip!)
      const target = isSideSeat
        ? new THREE.Vector3(anchorX, Math.max(0.18, anchorY - eyeAimDropY), anchorZ)
        : new THREE.Vector3(anchorX, Math.max(0.21, anchorY - eyeAimDropY), anchorZ);
      return {
        preset: 'rival_pan_iso',
        viewportClass,
        fov: clampedFov,
        position,
        target,
        viewOffsetPx: 0,
        zoomFactor: 1.0,
        clampedYawRad: 0,
        lateralTruckX: 0,
        pitchDeg: computePitchDeg(position, target),
      };
    }
    if (viewportClass === 'mobile_landscape') {
      const baseFov = isSideSeat ? 29 : 28;
      const clampedFov =
        typeof params.requestedFov === 'number' && Number.isFinite(params.requestedFov)
          ? THREE.MathUtils.clamp(params.requestedFov, 24, 36)
          : baseFov;
      const position = isFarWing6Max
        ? new THREE.Vector3(anchorX - sideSign * 0.28, 0.56, 1.02)
        : isSideSeat
          ? new THREE.Vector3(anchorX - sideSign * 0.56, 0.54, anchorZ + 0.96)
          : new THREE.Vector3(anchorX, 0.56, 1.08);
      const target = isSideSeat
        ? new THREE.Vector3(anchorX - sideSign * 0.04, Math.max(0.20, anchorY - eyeAimDropY), anchorZ)
        : new THREE.Vector3(anchorX, Math.max(0.21, anchorY - eyeAimDropY), anchorZ);
      return {
        preset: 'rival_pan_iso',
        viewportClass,
        fov: clampedFov,
        position,
        target,
        viewOffsetPx: 0,
        zoomFactor: 1.0,
        clampedYawRad: 0,
        lateralTruckX: 0,
        pitchDeg: computePitchDeg(position, target),
      };
    }
    const baseFov = isSideSeat ? 28 : 27;
    const clampedFov =
      typeof params.requestedFov === 'number' && Number.isFinite(params.requestedFov)
        ? THREE.MathUtils.clamp(params.requestedFov, 24, 36)
        : baseFov;
    const position = isFarWing6Max
      ? new THREE.Vector3(anchorX - sideSign * 0.28, 0.58, 1.06)
      : isSideSeat
        ? new THREE.Vector3(anchorX - sideSign * 0.58, 0.56, anchorZ + 1.00)
        : new THREE.Vector3(anchorX, 0.58, 1.12);
    const target = isSideSeat
      ? new THREE.Vector3(anchorX - sideSign * 0.04, Math.max(0.21, anchorY - eyeAimDropY), anchorZ)
      : new THREE.Vector3(anchorX, Math.max(0.22, anchorY - eyeAimDropY), anchorZ);
    return {
      preset: 'rival_pan_iso',
      viewportClass,
      fov: clampedFov,
      position,
      target,
      viewOffsetPx: 0,
      zoomFactor: 1.0,
      clampedYawRad: 0,
      lateralTruckX: 0,
      pitchDeg: computePitchDeg(position, target),
    };
  }

  if (params.preset === 'overhead_set_showcase') {
    // CAM 4 — Automatic Overhead Set / Pair / Book / Meld / War Clash Showcase (Dead-Level `x = 0.0`!):
    if (viewportClass === 'portrait') {
      const position = new THREE.Vector3(0.0, 1.24, 1.08);
      const target = new THREE.Vector3(0.0, 0.04, -0.14);
      return {
        preset: 'overhead_set_showcase',
        viewportClass,
        fov: 49,
        position,
        target,
        viewOffsetPx: 0,
        zoomFactor: 1.0,
        clampedYawRad: 0,
        lateralTruckX: 0,
        pitchDeg: computePitchDeg(position, target),
      };
    }
    if (viewportClass === 'mobile_landscape') {
      const position = new THREE.Vector3(0.0, 1.06, 1.06);
      const target = new THREE.Vector3(0.0, 0.13, -0.13);
      return {
        preset: 'overhead_set_showcase',
        viewportClass,
        fov: 44,
        position,
        target,
        viewOffsetPx: 4,
        zoomFactor: 1.0,
        clampedYawRad: 0,
        lateralTruckX: 0,
        pitchDeg: computePitchDeg(position, target),
      };
    }
    const position = new THREE.Vector3(0.0, 1.14, 0.94);
    const target = new THREE.Vector3(0.0, 0.03, -0.07);
    return {
      preset: 'overhead_set_showcase',
      viewportClass,
      fov: 42,
      position,
      target,
      viewOffsetPx: 10,
      zoomFactor: 1.0,
      clampedYawRad: 0,
      lateralTruckX: 0,
      pitchDeg: computePitchDeg(position, target),
    };
  }

  if (params.preset === 'iso_actor_0deg' || params.preset === 'calm_tell_closeup') {
    const isCalmTell = params.preset === 'calm_tell_closeup';
    const calmFovDelta = isCalmTell ? -2 : 0;
    // Producer Stage 5 Live Order (Universal 0° Straight-On Broadcast):
    // When `studioFrontEyePos` is active for ANY side seat, lock camera dead-on 0° along x = 0 facing their 1024px front portrait!
    // Distinct framing variety:
    //  - `calm_tell_closeup`: Tight intimate 0° tell portrait (bust/eyes/top card edge, zero clutter)
    //  - `iso_actor_0deg` w/ `preserveFeltContext`: Medium 0° table-edge shot keeping felt, Pond/Stock & Hero hand interactive
    //  - `iso_actor_0deg` rival cut: Medium-tight 0° broadcast iso framing shoulders, held cards & rail
    if (params.studioFrontEyePos) {
      const [sx, sy, sz] = params.studioFrontEyePos;
      if (!isCalmTell && params.preserveFeltContext) {
        const isPbHero = params.pokerBlackjackMode === 'poker' || params.pokerBlackjackMode === 'blackjack';
        const pos =
          viewportClass === 'portrait'
            ? isPbHero
              ? new THREE.Vector3(0.0, 0.88, 1.48)
              : new THREE.Vector3(0.0, 0.80, 1.36)
            : viewportClass === 'mobile_landscape'
              ? new THREE.Vector3(0.0, 0.77, 1.10)
              : new THREE.Vector3(0.0, 0.79, 1.14);
        const tgt =
          viewportClass === 'portrait'
            ? isPbHero
              ? new THREE.Vector3(0.0, 0.145, -0.13)
              : new THREE.Vector3(0.0, 0.165, -0.155)
            : new THREE.Vector3(0.0, 0.172, -0.18);
        const fov = viewportClass === 'portrait' ? (isPbHero ? 49 : 47) : 39;
        return {
          preset: params.preset,
          viewportClass,
          fov,
          position: pos,
          target: tgt,
          viewOffsetPx: 0,
          zoomFactor: 1.0,
          clampedYawRad: 0,
          lateralTruckX: 0,
          pitchDeg: computePitchDeg(pos, tgt),
        };
      }
      const spec = STAGE_2_CAMERA_RIG_CONTRACT.iso_actor_0deg[viewportClass];
      // Stage 5 C4 + Stage 6 C2 [BUG-S6-C1-09]: Give Portrait straight-on 0° single-rival Iso/Calm-Tell
      // crisp ~1:1 native 1024px breathing distance (eliminates 1.55x over-magnification blur & forehead banner clip on 3x DPR phones!).
      const wideEarScale =
        viewportClass === 'portrait' && params.matchedAnchor?.mascotId === 'bramwell' ? 1.06 : 1.0;
      const dist =
        (isCalmTell
          ? viewportClass === 'portrait'
            ? 1.54
            : viewportClass === 'mobile_landscape'
              ? 1.44
              : 1.48
          : viewportClass === 'portrait'
            ? 1.78
            : viewportClass === 'mobile_landscape'
              ? 1.72
              : 1.78) * wideEarScale;
      const clampedFov =
        typeof params.requestedFov === 'number' && Number.isFinite(params.requestedFov)
          ? THREE.MathUtils.clamp(params.requestedFov, 28, 42)
          : Math.max(28, spec.fov + calmFovDelta);
      const visibleH = 2 * dist * Math.tan(THREE.MathUtils.degToRad(clampedFov * 0.5));
      const targetY = isCalmTell
        ? Math.max(0.20, sy - 0.08 * visibleH)
        : Math.max(0.13, sy - 0.145 * visibleH);
      const position = new THREE.Vector3(sx, Math.max(isCalmTell ? 0.28 : 0.32, targetY + (isCalmTell ? 0.04 : 0.08)), sz + dist);
      const target = new THREE.Vector3(sx, targetY, sz);
      return {
        preset: params.preset,
        viewportClass,
        fov: clampedFov,
        position,
        target,
        viewOffsetPx: 0,
        zoomFactor: 1.0,
        clampedYawRad: 0,
        lateralTruckX: 0,
        pitchDeg: computePitchDeg(position, target),
      };
    }
    // Positions camera squarely along the rival's own straight-on facing vector (`0°` perpendicular to bust plane —
    // ZERO oblique 3/4 cardboard skew!) filling ~60–70% Portrait width / ~45% Landscape & Desktop width.
    const spec = STAGE_2_CAMERA_RIG_CONTRACT.iso_actor_0deg[viewportClass];
    const compass = resolveWhipSeatCompass(params.focusSeatOrId, params.matchedAnchor);
    const rawKey = (params.focusSeatOrId ?? '').trim().toLowerCase();
    const isFarWing6Max =
      params.matchedAnchor?.seat6Max === 'west_far' ||
      params.matchedAnchor?.seat6Max === 'east_far' ||
      rawKey === 'west_far' ||
      rawKey === 'north_west' ||
      rawKey === 'east_far' ||
      rawKey === 'north_east';
    const isSideSeat = !isFarWing6Max && (compass === 'west' || compass === 'east');
    const sideSign =
      params.matchedAnchor?.seat6Max === 'west_far' || rawKey === 'west_far' || rawKey === 'north_west' || compass === 'west'
        ? -1
        : 1;
    const anchorX =
      params.matchedAnchor?.eyeWorldPos[0] ?? (isFarWing6Max ? sideSign * 0.56 : isSideSeat ? sideSign * 0.66 : 0.0);
    const anchorY = params.matchedAnchor?.eyeWorldPos[1] ?? (isSideSeat ? 0.35 : 0.39);
    const anchorZ =
      params.matchedAnchor?.eyeWorldPos[2] ?? (isFarWing6Max ? -0.495 : isSideSeat ? -0.12 : -0.44);
    const facingYaw =
      typeof params.matchedAnchor?.rotY === 'number' && Number.isFinite(params.matchedAnchor.rotY)
        ? params.matchedAnchor.rotY
        : isFarWing6Max
          ? -sideSign * 0.34
          : isSideSeat
            ? -sideSign * 0.62
            : 0.0;
    // North Star 02b / 03c Hero-Turn Straight-On 0° Framing (`preserveFeltContext === true` on North 1v1 Heads-Up):
    // Keeps North rival dead-on 0° in the upper frame AND pulls back cleanly across Portrait (`02b`), Landscape, AND Desktop (`03c` Pullman Cleo Gin!)
    // so the tabletop baize, Stock/Discard or pot chips & Hero's cards stay 100% visible & interactive!
    // Stage 4 C7 [05_narrow_390x844_poker4p + 15_conservatory_poker4p_p448 P0 FIX]:
    // On Portrait Poker/Blackjack Hero turns (`preserveFeltContext === true`), ALWAYS stay centered straight-on at 0°
    // even if a side rival was the last aggressor so Hero's hole cards & felt NEVER dip behind [Fold/Call/Raise]!
    const isPortraitPbHeroTurn =
      viewportClass === 'portrait' &&
      Boolean(params.preserveFeltContext) &&
      (params.pokerBlackjackMode === 'poker' || params.pokerBlackjackMode === 'blackjack');
    const is02bHeroTurnNorth =
      isPortraitPbHeroTurn || (Boolean(params.preserveFeltContext) && !isSideSeat && !isFarWing6Max);
    const isPortrait02bHeroTurn = viewportClass === 'portrait' && is02bHeroTurnNorth;
    const dist = is02bHeroTurnNorth
      ? 1.80
      : isSideSeat
        ? viewportClass === 'portrait'
          ? 2.02
          : viewportClass === 'mobile_landscape'
            ? 2.08
            : 2.12
        : viewportClass === 'portrait'
          ? 1.82
          : viewportClass === 'mobile_landscape'
            ? 1.88
            : 1.92;
    const isDesktopClassic02b =
      is02bHeroTurnNorth &&
      viewportClass === 'desktop' &&
      params.pokerBlackjackMode !== 'poker' &&
      params.pokerBlackjackMode !== 'blackjack';
    const isMobLandClassic02b =
      is02bHeroTurnNorth &&
      viewportClass === 'mobile_landscape' &&
      params.pokerBlackjackMode !== 'poker' &&
      params.pokerBlackjackMode !== 'blackjack';
    const isPortraitPoker2pHeroTurn =
      isPortraitPbHeroTurn && params.pokerBlackjackMode === 'poker';
    const isPortraitBjHeroTurn =
      isPortraitPbHeroTurn && params.pokerBlackjackMode === 'blackjack';
    const isMobLandBj02b =
      is02bHeroTurnNorth &&
      viewportClass === 'mobile_landscape' &&
      params.pokerBlackjackMode === 'blackjack';
    const isMobLandGin02b =
      isMobLandClassic02b && params.gameId === 'gin_rummy';
    // Stage 9 RC2 `[S9-RC-GFX-02]`: On Portrait 2P Poker CPU-action beats (`iso_actor_0deg`, `preserveFeltContext=false`, e.g. `HECTOR CHECKS`),
    // keep a crisp 1:1 medium-two-shot (`pos 0, 0.80, 1.28, fov 45, tgtY 0.165`) instead of over-magnifying Hector past native texel density
    // (`r2c1 lap=32.68` blur fail) and slicing 55% off Hero's bottom hole cards!
    const isPortraitPoker2pCpuTurn =
      viewportClass === 'portrait' &&
      !isPortrait02bHeroTurn &&
      !isSideSeat &&
      !isFarWing6Max &&
      params.pokerBlackjackMode === 'poker' &&
      params.preset === 'iso_actor_0deg';
    // Stage 10 `[S10-GFX-01]` Rock-Steady 2P Gin Rummy Belt-and-Suspenders Lock:
    // Hold identical full-table framing across BOTH Hero and Cleo turns so Hero's 10-card hand + Stock/Discard NEVER bounce or vanish!
    const isPortraitGin2pCpuTurn =
      viewportClass === 'portrait' &&
      !isPortrait02bHeroTurn &&
      !isSideSeat &&
      !isFarWing6Max &&
      params.gameId === 'gin_rummy' &&
      params.preset === 'iso_actor_0deg';
    const clampedFov = isPortrait02bHeroTurn
      ? isPortraitPoker2pHeroTurn
        ? 47
        : isPortraitBjHeroTurn
          ? 45.5
          : isPortraitPbHeroTurn
            ? 49
            : 45
      : isPortraitPoker2pCpuTurn || isPortraitGin2pCpuTurn
        ? 45
        : is02bHeroTurnNorth
          ? viewportClass === 'mobile_landscape'
            ? isMobLandBj02b
              ? 41.5
              : isMobLandGin02b
                ? 38.5
                : isMobLandClassic02b
                  ? 39
                  : 40
            : isDesktopClassic02b
              ? 38
              : 39
          : typeof params.requestedFov === 'number' && Number.isFinite(params.requestedFov)
            ? THREE.MathUtils.clamp(params.requestedFov, 25, 42)
            : Math.max(25, spec.fov + calmFovDelta);
    const camY = isPortrait02bHeroTurn
      ? isPortraitBjHeroTurn
        ? 0.82
        : isPortraitPbHeroTurn
          ? 0.74
          : 0.76
      : isPortraitPoker2pCpuTurn
        ? 0.80
        : isPortraitGin2pCpuTurn
          ? 0.76
          : is02bHeroTurnNorth
            ? isMobLandBj02b
              ? 0.84
              : isMobLandGin02b
                ? 0.66
                : isMobLandClassic02b
                  ? 0.63
                  : viewportClass === 'mobile_landscape'
                    ? 0.74
                    : isDesktopClassic02b
                      ? 0.67
                      : 0.70
            : spec.position[1];
    // Shift side-seat iso framing slightly toward the rival's held card fan so BOTH face and both cards center at ~64% width (ZERO right/left card clip [BUG-P2-G1-05]!)
    const sideCardBias = isSideSeat ? -sideSign * 0.068 : 0.0;
    const biasX = sideCardBias * Math.cos(facingYaw);
    const biasZ = -sideCardBias * Math.sin(facingYaw);
    const position = isPortrait02bHeroTurn
      // Stage 9 Alpha (`s9_06a` 2P Portrait Hold'em) + Stage 10 Auditor `bj_1p_active_play` (`25%` black table-legs void KILLER!):
      // Pull Portrait 1P Blackjack forward (`0, 0.82, 1.24, fov=45.5, tgtY=0.128`) so ZERO bottom carpet/table-legs appear while Shelldon clears cornice!
      ? isPortraitPoker2pHeroTurn
        ? new THREE.Vector3(0.0, 0.82, 1.32)
        : isPortraitBjHeroTurn
          ? new THREE.Vector3(0.0, 0.82, 1.24)
          : isPortraitPbHeroTurn
            ? new THREE.Vector3(0.0, 0.88, 1.48)
            : new THREE.Vector3(0.0, 0.76, 1.21)
      : isPortraitPoker2pCpuTurn
        ? new THREE.Vector3(0.0, 0.80, 1.28)
        : isPortraitGin2pCpuTurn
          ? new THREE.Vector3(0.0, 0.76, 1.21)
          : is02bHeroTurnNorth
            // Stage 10 Extension `[S10E-GFX-06]`: Tighten Landscape 915x412 Blackjack (`0, 0.84, 1.10, fov=41.5, tgtY=0.130`)
            // killing bottom bowling-pin table legs while keeping full Dealer headroom & Bet Circle clear;
            // Tighten Landscape 915x412 Gin Rummy (`0, 0.66, 0.92, fov=38.5, tgtY=0.175`) killing 60% empty brown carpet!
            ? new THREE.Vector3(
                0.0,
                isMobLandBj02b
                  ? 0.84
                  : isMobLandGin02b
                    ? 0.66
                    : isMobLandClassic02b
                      ? 0.63
                      : viewportClass === 'mobile_landscape'
                        ? 0.74
                        : isDesktopClassic02b
                          ? 0.67
                          : 0.70,
                isMobLandBj02b
                  ? 1.10
                  : isMobLandGin02b
                    ? 0.92
                    : isMobLandClassic02b
                      ? 0.95
                      : viewportClass === 'mobile_landscape'
                        ? 1.24
                        : isDesktopClassic02b
                          ? 0.99
                          : 1.18,
              )
            : new THREE.Vector3(
                anchorX + biasX + Math.sin(facingYaw) * dist,
                camY,
                anchorZ + biasZ + Math.cos(facingYaw) * dist,
              );
    // North Star 02b / 03c Hero-Turn Framing: Gus/Cleo below top chrome, window & practical lanterns visible, full baize + cards clear!
    const target = isPortrait02bHeroTurn
      ? isPortraitPoker2pHeroTurn
        ? new THREE.Vector3(0.0, 0.142, -0.15)
        : isPortraitBjHeroTurn
          ? new THREE.Vector3(0.0, 0.128, -0.13)
          : isPortraitPbHeroTurn
            ? new THREE.Vector3(0.0, 0.122, -0.13)
            : new THREE.Vector3(0.0, 0.172, -0.165)
      : isPortraitPoker2pCpuTurn
        ? new THREE.Vector3(0.0, 0.165, -0.15)
        : isPortraitGin2pCpuTurn
          ? new THREE.Vector3(0.0, 0.172, -0.165)
          : is02bHeroTurnNorth
        ? new THREE.Vector3(
            0.0,
            isMobLandBj02b
              ? 0.130
              : isMobLandGin02b
                ? 0.175
                : isMobLandClassic02b
                  ? 0.155
                  : viewportClass === 'mobile_landscape'
                    ? 0.23
                    : isDesktopClassic02b
                      ? 0.155
                      : 0.245,
            isMobLandBj02b ? -0.11 : isMobLandGin02b ? -0.150 : isMobLandClassic02b ? -0.16 : -0.18,
          )
        : new THREE.Vector3(
            anchorX + biasX,
            Math.max(0.16, anchorY - (isSideSeat ? 0.12 : viewportClass === 'portrait' ? 0.16 : 0.14)),
            anchorZ + biasZ,
          );
    return {
      preset: params.preset,
      viewportClass,
      fov: clampedFov,
      position,
      target,
      viewOffsetPx: 0,
      zoomFactor: 1.0,
      clampedYawRad: 0,
      lateralTruckX: 0,
      pitchDeg: computePitchDeg(position, target),
    };
  }

  if (params.preset === 'head_turn_pov') {
    // TRUE FIXED-EYE SEATED HEAD-TURN POV: Lock camera.position strictly at seated human eyes (deltaPos = 0.000m!)
    // and smoothly pivot ONLY head look direction (yaw/pitch) toward active speaker or felt — ZERO clunky orbit/boom translation!
    // Stage 4 C7 [Broadcast h07_head_turn_pov_holdem_p448 FIX]: Slightly higher eye & gentler downward look on Portrait Poker
    // Head-Turn POV keeps Cleo + Park Bench crisp AND lifts Hero's two hole cards cleanly ABOVE [Fold/Call/Raise]!
    const isPortraitPokerPov = viewportClass === 'portrait' && params.pokerBlackjackMode === 'poker';
    const eyeY = params.basePose?.position.y ?? (isPortraitPokerPov ? 0.85 : viewportClass === 'portrait' ? 0.80 : 0.82);
    const eyeZ = params.basePose?.position.z ?? (isPortraitPokerPov ? 1.34 : viewportClass === 'portrait' ? 1.24 : 1.18);
    const position = new THREE.Vector3(0.0, eyeY, eyeZ);
    const compass = resolveWhipSeatCompass(params.focusSeatOrId, params.matchedAnchor);
    const rawKey = (params.focusSeatOrId ?? '').trim().toLowerCase();
    const isFeltLook = rawKey === 'felt' || rawKey === 'table' || rawKey === 'pot' || rawKey === 'south';
    const baseTgtX = isFeltLook || isPortraitPokerPov
      ? 0.0
      : params.matchedAnchor
        ? THREE.MathUtils.clamp(params.matchedAnchor.eyeWorldPos[0] * 0.82, -0.68, 0.68)
        : compass === 'west'
          ? -0.56
          : compass === 'east'
            ? 0.56
            : 0.0;
    const baseTgtY = isFeltLook
      ? 0.04
      : params.matchedAnchor
        ? THREE.MathUtils.clamp(
            params.matchedAnchor.eyeWorldPos[1] - (isPortraitPokerPov ? 0.185 : 0.12),
            0.12,
            0.34,
          )
        : isPortraitPokerPov
          ? 0.165
          : 0.22;
    const baseTgtZ = isFeltLook
      ? 0.06
      : params.matchedAnchor
        ? isPortraitPokerPov
          ? Math.max(params.matchedAnchor.eyeWorldPos[2], -0.24)
          : params.matchedAnchor.eyeWorldPos[2]
        : isPortraitPokerPov
          ? -0.22
          : -0.34;
    const target = new THREE.Vector3(baseTgtX, baseTgtY, baseTgtZ);
    const clampedFov =
      typeof params.requestedFov === 'number' && Number.isFinite(params.requestedFov)
        ? THREE.MathUtils.clamp(params.requestedFov, 36, 54)
        : viewportClass === 'portrait'
          ? 49
          : 44;
    return {
      preset: 'head_turn_pov',
      viewportClass,
      fov: clampedFov,
      position,
      target,
      viewOffsetPx: 0,
      zoomFactor: 1.0,
      clampedYawRad: 0,
      lateralTruckX: 0,
      pitchDeg: computePitchDeg(position, target),
    };
  }

  if (params.preset === 'overhead_felt_action') {
    // PHASE 2 STAGE 2.0 CAM B — Crisp Overhead PBR Felt Action Cam (strictly 48°–62° pitch, dead-level x = 0):
    // Maximizes tabletop card legibility, curled hole-card corners & clay chips while leaving clean upper-right room for ~96x96 0° PiP!
    // Stage 10 `[S10-GFX-03]`: When Broadcast mounts 2-Up/3-Up/4-Up Studio Monitors on multi-seat Blackjack (`hasDualMonitors`),
    // use true steep `overhead_felt_action` cleanly BELOW the monitors (`0%` side-views, ZERO duplicate Shelldon behind monitors!);
    // keep crisp `(0, 0.82, 1.24, fov=45.5)` ONLY for Solo 1P Blackjack without Studio Monitors!
    if (params.pokerBlackjackMode === 'blackjack' && viewportClass === 'portrait' && !params.hasDualMonitors) {
      const posBj = new THREE.Vector3(0.0, 0.82, 1.24);
      const tgtBj = new THREE.Vector3(0.0, 0.128, -0.13);
      return {
        preset: 'overhead_felt_action',
        viewportClass,
        fov: 45.5,
        position: posBj,
        target: tgtBj,
        viewOffsetPx: 0,
        zoomFactor: 1.0,
        clampedYawRad: 0,
        lateralTruckX: 0,
        pitchDeg: computePitchDeg(posBj, tgtBj),
      };
    }
    // Stage 10 Phase 1B (`alpha_bj4p_04_l998.png` Gameplay catch): On Landscape multi-seat Blackjack with 4-Up Monitors,
    // aim steeper & slightly further north (`tgt.z=-0.125, viewOffsetPx=12`) so 100% of Dealer's cards & Discard Tray clear the top monitor strip!
    if (params.pokerBlackjackMode === 'blackjack' && params.hasDualMonitors && viewportClass === 'mobile_landscape') {
      // Stage 13 [U1-CAM-01 / S13_08]: Closer 68-75% viewport-width Landscape Blackjack table framing (pitch = 61.9 deg in [60, 68]!)
      const posBjLandMon = new THREE.Vector3(0.0, 0.78, 0.36);
      const tgtBjLandMon = new THREE.Vector3(0.0, 0.0, -0.055);
      return {
        preset: 'overhead_felt_action',
        viewportClass,
        fov: 39.5,
        position: posBjLandMon,
        target: tgtBjLandMon,
        viewOffsetPx: 12,
        zoomFactor: 1.0,
        clampedYawRad: 0,
        lateralTruckX: 0,
        pitchDeg: computePitchDeg(posBjLandMon, tgtBjLandMon),
      };
    }
    const spec = STAGE_2_CAMERA_RIG_CONTRACT.overhead_felt_action[viewportClass];
    const clampedFov =
      typeof params.requestedFov === 'number' && Number.isFinite(params.requestedFov)
        ? THREE.MathUtils.clamp(params.requestedFov, 34, 52)
        : spec.fov;
    const position = new THREE.Vector3(spec.position[0], spec.position[1], spec.position[2]);
    const target = new THREE.Vector3(spec.target[0], spec.target[1], spec.target[2]);
    return {
      preset: 'overhead_felt_action',
      viewportClass,
      fov: clampedFov,
      position,
      target,
      viewOffsetPx: viewportClass === 'portrait' ? 0 : viewportClass === 'mobile_landscape' ? 2 : 6,
      zoomFactor: 1.0,
      clampedYawRad: 0,
      lateralTruckX: 0,
      pitchDeg: computePitchDeg(position, target),
    };
  }

  if (params.preset === 'table_rail_pot_cam') {
    // Stage 5 C3 (Broadcast `c2_01`/`c2_03` oblique brown-carpet skew FIX + Producer Universal 0° Law):
    // ALWAYS lock camera.position.x = 0 and target.x = 0 dead-level straight down the center felt & pot across ALL viewports!
    const pos =
      viewportClass === 'portrait'
        ? new THREE.Vector3(0.0, 0.54, 0.84)
        : viewportClass === 'mobile_landscape'
          ? new THREE.Vector3(0.0, 0.44, 0.76)
          : new THREE.Vector3(0.0, 0.48, 0.80);
    const tgt = new THREE.Vector3(0.0, viewportClass === 'portrait' ? 0.045 : 0.035, -0.09);
    const clampedFov =
      typeof params.requestedFov === 'number' && Number.isFinite(params.requestedFov)
        ? THREE.MathUtils.clamp(params.requestedFov, 28, 46)
        : viewportClass === 'portrait'
          ? 41
          : 35;
    return {
      preset: 'table_rail_pot_cam',
      viewportClass,
      fov: clampedFov,
      position: pos,
      target: tgt,
      viewOffsetPx: 0,
      zoomFactor: 1.0,
      clampedYawRad: 0,
      lateralTruckX: 0,
      pitchDeg: computePitchDeg(pos, tgt),
    };
  }

  if (params.preset === 'macro_card_reveal_cam') {
    // STAGE 3 MAX-PUSH CAM 6 — Tight Dramatic Card-Reveal Macro (River flip, BJ Dealer flip, War 3-burn clash, Gin/Hearts Q♠ slam!):
    // On Portrait (aspect < 0.7) for board/war, pull back cleanly (y=0.78m, FOV=46) so all 3-5 Turn/River cards fit edge-to-edge!
    const rawKey = (params.focusSeatOrId ?? 'board').trim().toLowerCase();
    let tx = 0.0;
    let tz = -0.050;
    let camY = viewportClass === 'portrait' ? 0.78 : 0.54;
    let camZOff = viewportClass === 'portrait' ? 0.36 : 0.30;
    let baseFov = viewportClass === 'portrait' ? 46 : 31;
    if (rawKey === 'dealer') {
      // Stage 4 Wave 4.5 (`c4_03b_velvet_bj_settle_p448` Gameplay catch): Pull Portrait Dealer Macro Reveal cleanly back
      // so Dealer's 2-4 card hand (A♠ K♠) sits centered with crisp breathing margins on BOTH sides (0px edge clip!).
      tx = 0.0;
      tz = -0.18;
      camY = viewportClass === 'portrait' ? 0.70 : 0.50;
      camZOff = viewportClass === 'portrait' ? 0.34 : 0.29;
      baseFov = viewportClass === 'portrait' ? 42 : 31;
    } else if (rawKey === 'war') {
      tx = 0.0;
      tz = -0.02;
      camY = viewportClass === 'portrait' ? 0.74 : 0.50;
      camZOff = 0.34;
      baseFov = viewportClass === 'portrait' ? 44 : 30;
    } else if (rawKey === 'discard') {
      tx = 0.04;
      tz = -0.095;
      camY = viewportClass === 'portrait' ? 0.56 : 0.48;
      camZOff = 0.29;
      baseFov = viewportClass === 'portrait' ? 35 : 29;
    }
    const pos = new THREE.Vector3(tx, camY, tz + camZOff);
    const tgt = new THREE.Vector3(tx, 0.008, tz);
    const clampedFov =
      typeof params.requestedFov === 'number' && Number.isFinite(params.requestedFov)
        ? THREE.MathUtils.clamp(params.requestedFov, 24, 50)
        : baseFov;
    return {
      preset: 'macro_card_reveal_cam',
      viewportClass,
      fov: clampedFov,
      position: pos,
      target: tgt,
      viewOffsetPx: 0,
      zoomFactor: 1.0,
      clampedYawRad: 0,
      lateralTruckX: 0,
      pitchDeg: computePitchDeg(pos, tgt),
    };
  }

  if (params.preset === 'chip_rail_macro') {
    // STAGE 5 (#11) — Low High Stakes Poker Chip-Rail Macro Angle:
    // Looks low across Hero's hole cards & chip stacks straight toward the center pot & active rival!
    const rawKey = (params.focusSeatOrId ?? '').trim().toLowerCase();
    const isBoardTarget = !rawKey || rawKey === 'board' || rawKey === 'pot' || rawKey === 'felt';
    const focusX =
      viewportClass === 'portrait'
        ? 0.0
        : !isBoardTarget && params.matchedAnchor
          ? THREE.MathUtils.clamp(params.matchedAnchor.eyeWorldPos[0] * 0.24, -0.22, 0.22)
          : 0.0;
    // Stage 5 C2 [Defect G4 FIX]: Aim low-oblique cleanly across the felt, clay chips & cards (instead of slicing Gus's ears at top!)
    const pos =
      viewportClass === 'portrait'
        ? new THREE.Vector3(0.0, 0.38, 0.78)
        : viewportClass === 'mobile_landscape'
          ? new THREE.Vector3(-focusX * 0.34, 0.30, 0.80)
          : new THREE.Vector3(-focusX * 0.34, 0.32, 0.82);
    const tgt = new THREE.Vector3(
      focusX * 0.55,
      viewportClass === 'portrait' ? 0.012 : 0.018,
      viewportClass === 'portrait' ? -0.10 : -0.11,
    );
    const clampedFov =
      typeof params.requestedFov === 'number' && Number.isFinite(params.requestedFov)
        ? THREE.MathUtils.clamp(params.requestedFov, 28, 46)
        : viewportClass === 'portrait'
          ? 40
          : viewportClass === 'mobile_landscape'
            ? 34
            : 33;
    return {
      preset: 'chip_rail_macro',
      viewportClass,
      fov: clampedFov,
      position: pos,
      target: tgt,
      viewOffsetPx: 0,
      zoomFactor: 1.0,
      clampedYawRad: 0,
      lateralTruckX: 0,
      pitchDeg: computePitchDeg(pos, tgt),
    };
  }

  if (params.preset === 'wsop_rail_holecam') {
    // STAGE 5 C5 SUPERSTAR PILLAR 5 (`Plate 19` Ultra-Low WSOP Rail Hole-Cam):
    // Dead-level x = 0 rail vantage framing active 0° rival cleanly waist-up in upper 45% (exact Plate 19 scale!)
    // while skimming across curled foreground hole cards, clay chip stacks & 5-card board above [Fold/Call/Raise]!
    const pos =
      viewportClass === 'portrait'
        ? new THREE.Vector3(0.0, 0.54, 1.24)
        : viewportClass === 'mobile_landscape'
          ? new THREE.Vector3(0.0, 0.38, 0.96)
          : new THREE.Vector3(0.0, 0.42, 1.00);
    const tgt = new THREE.Vector3(
      0.0,
      viewportClass === 'portrait' ? 0.13 : viewportClass === 'mobile_landscape' ? 0.12 : 0.13,
      viewportClass === 'portrait' ? -0.18 : -0.22,
    );
    const clampedFov =
      typeof params.requestedFov === 'number' && Number.isFinite(params.requestedFov)
        ? THREE.MathUtils.clamp(params.requestedFov, 28, 48)
        : viewportClass === 'portrait'
          ? 45
          : 36;
    return {
      preset: 'wsop_rail_holecam',
      viewportClass,
      fov: clampedFov,
      position: pos,
      target: tgt,
      viewOffsetPx: 0,
      zoomFactor: 1.0,
      clampedYawRad: 0,
      lateralTruckX: 0,
      pitchDeg: computePitchDeg(pos, tgt),
    };
  }

  if (params.preset === 'card_laydown_overhead') {
    // Stage 9 Alpha (`pk2p_showdown` zero headless torso + `s9_06b` unclipped left `[D]`/`[SB]` pucks):
    // Pull Portrait laydown overhead cleanly to (`0, 1.03, 0.47`, `fov=42.8`) so `[D]`/`[SB]` stay 100% unclipped with 0% carpet void!
    const pos =
      viewportClass === 'portrait'
        ? new THREE.Vector3(0.0, 1.03, 0.47)
        : viewportClass === 'mobile_landscape'
          ? new THREE.Vector3(0.0, 0.76, 0.32)
          : new THREE.Vector3(0.0, 0.82, 0.35);
    const tgt = new THREE.Vector3(0.0, 0.015, viewportClass === 'portrait' ? 0.012 : -0.005);
    const baseFov = viewportClass === 'portrait' ? 42.8 : viewportClass === 'mobile_landscape' ? 38 : 38;
    const clampedFov =
      typeof params.requestedFov === 'number' && Number.isFinite(params.requestedFov)
        ? THREE.MathUtils.clamp(params.requestedFov, 34, 52)
        : baseFov;
    return {
      preset: 'card_laydown_overhead',
      viewportClass,
      fov: clampedFov,
      position: pos,
      target: tgt,
      viewOffsetPx: viewportClass === 'portrait' ? 0 : 4,
      zoomFactor: 1.0,
      clampedYawRad: 0,
      lateralTruckX: 0,
      pitchDeg: computePitchDeg(pos, tgt),
    };
  }

  if (params.preset === 'war_4th_card_split') {
    // STAGE 5 C5 (`Plate 16` + `[DEFECT-C4-05]` Gus top-ear headroom FIX):
    // Keep Rival visibly seated 0° cleanly BELOW [REC NOIR 24P]/[GUS · 26 CARDS] while framing BOTH 4th champion cards + spoils + flanking draw decks!
    const pos =
      viewportClass === 'portrait'
        ? new THREE.Vector3(0.0, 0.84, 1.16)
        : viewportClass === 'mobile_landscape'
          ? new THREE.Vector3(0.0, 0.76, 0.86)
          : new THREE.Vector3(0.0, 0.80, 0.90);
    const tgt = new THREE.Vector3(0.0, viewportClass === 'portrait' ? 0.115 : 0.03, viewportClass === 'portrait' ? -0.14 : -0.05);
    const baseFov = viewportClass === 'portrait' ? 46 : 39;
    const clampedFov =
      typeof params.requestedFov === 'number' && Number.isFinite(params.requestedFov)
        ? THREE.MathUtils.clamp(params.requestedFov, 30, 50)
        : baseFov;
    return {
      preset: 'war_4th_card_split',
      viewportClass,
      fov: clampedFov,
      position: pos,
      target: tgt,
      viewOffsetPx: 0,
      zoomFactor: 1.0,
      clampedYawRad: 0,
      lateralTruckX: 0,
      pitchDeg: computePitchDeg(pos, tgt),
    };
  }

  if (params.preset === 'master_establishing' || params.preset === 'split_screen_duel' || params.preset === 'room_establisher_brief') {
    // CAM 1 — North Star Dead-Level Symmetrical Establishing Jib (`x = 0.0`, `04b` invariant):
    if (viewportClass === 'portrait') {
      const position = new THREE.Vector3(0.0, 1.22, 1.54);
      const target = new THREE.Vector3(0.0, 0.10, -0.14);
      return {
        preset: params.preset,
        viewportClass,
        fov: 47,
        position,
        target,
        viewOffsetPx: 0,
        zoomFactor: 1.0,
        clampedYawRad: 0,
        lateralTruckX: 0,
        pitchDeg: computePitchDeg(position, target),
      };
    }
    if (viewportClass === 'mobile_landscape') {
      // q5d_01 fix: give 4P Landscape Poker clean North headroom below the top-center blinds pill while keeping 6-Max (04b) untouched!
      const is4PLandscapePoker =
        params.pokerBlackjackMode === 'poker' && params.tableLayoutMode !== 'poker_6max';
      const position = new THREE.Vector3(0.0, is4PLandscapePoker ? 1.04 : 1.16, 1.58);
      const target = new THREE.Vector3(0.0, is4PLandscapePoker ? 0.215 : 0.15, -0.14);
      return {
        preset: params.preset,
        viewportClass,
        fov: is4PLandscapePoker ? 45 : 44,
        position,
        target,
        viewOffsetPx: 4,
        zoomFactor: 1.0,
        clampedYawRad: 0,
        lateralTruckX: 0,
        pitchDeg: computePitchDeg(position, target),
      };
    }
    if (params.tableLayoutMode === 'poker_6max' && viewportClass === 'desktop') {
      const position = new THREE.Vector3(0.0, 1.30, 1.72);
      const target = new THREE.Vector3(0.0, 0.02, -0.08);
      return {
        preset: params.preset,
        viewportClass,
        fov: 46,
        position,
        target,
        viewOffsetPx: 8,
        zoomFactor: 1.0,
        clampedYawRad: 0,
        lateralTruckX: 0,
        pitchDeg: computePitchDeg(position, target),
      };
    }
    const position = new THREE.Vector3(0.0, 1.18, 1.62);
    const target = new THREE.Vector3(0.0, 0.12, -0.14);
    return {
      preset: params.preset,
      viewportClass,
      fov: 43,
      position,
      target,
      viewOffsetPx: 10,
      zoomFactor: 1.0,
      clampedYawRad: 0,
      lateralTruckX: 0,
      pitchDeg: computePitchDeg(position, target),
    };
  }

  if (params.preset === 'rail_left' || params.preset === 'rail_right') {
    // Stage 8 Bloat Cut: unify legacy diagonal rail presets cleanly onto dead-level classic_seated framing (0% ear crop!).
    const base = solveDirectorPresetOptics({ ...params, preset: 'classic_seated' });
    return { ...base, preset: params.preset };
  }

  if (params.preset === 'table_showcase_overhead') {
    // Elevated Above-Table Broadcast Crane (~48-52 deg Portrait, ~38 deg Landscape, strictly < 58 deg rival fade!):
    // Showcases Old Maid pairs, Go Fish Books, War Spoils, Gin Melds, Hearts tricks & Wild-8 bursts while keeping tall rival ears/crests 100% unclipped!
    if (viewportClass === 'portrait') {
      const position = new THREE.Vector3(-0.06, 1.18, 0.96);
      const target = new THREE.Vector3(0.0, 0.01, -0.06);
      return {
        preset: 'table_showcase_overhead',
        viewportClass,
        fov: 49,
        position,
        target,
        viewOffsetPx: 14,
        zoomFactor: 1.0,
        clampedYawRad: 0,
        lateralTruckX: 0,
        pitchDeg: computePitchDeg(position, target),
      };
    }
    if (viewportClass === 'mobile_landscape') {
      const position = new THREE.Vector3(-0.06, 1.06, 1.08);
      const target = new THREE.Vector3(0.0, 0.14, -0.14);
      return {
        preset: 'table_showcase_overhead',
        viewportClass,
        fov: 49,
        position,
        target,
        viewOffsetPx: 4,
        zoomFactor: 1.0,
        clampedYawRad: 0,
        lateralTruckX: 0,
        pitchDeg: computePitchDeg(position, target),
      };
    }
    const position = new THREE.Vector3(-0.08, 1.14, 0.96);
    const target = new THREE.Vector3(0.0, 0.04, -0.08);
    return {
      preset: 'table_showcase_overhead',
      viewportClass,
      fov: 44,
      position,
      target,
      viewOffsetPx: 12,
      zoomFactor: 1.0,
      clampedYawRad: 0,
      lateralTruckX: 0,
      pitchDeg: computePitchDeg(position, target),
    };
  }

  if (params.preset === 'cross_table_cam') {
    // 3P/4P Social Two-Shot: frames two interacting rivals cleanly across a table corner during cross-table banter, Go Fish asks, or Hearts Q♠ dumps!
    const compass = resolveWhipSeatCompass(params.focusSeatOrId, params.matchedAnchor);
    const sideSign = compass === 'west' ? -1 : compass === 'east' ? 1 : 0;
    if (viewportClass === 'portrait') {
      const position =
        sideSign === 0
          ? new THREE.Vector3(0.0, 0.84, 1.44)
          : new THREE.Vector3(-sideSign * 0.36, 0.80, 1.42);
      const target =
        sideSign === 0
          ? new THREE.Vector3(0.0, 0.16, -0.22)
          : new THREE.Vector3(sideSign * 0.38, 0.17, -0.18);
      return {
        preset: 'cross_table_cam',
        viewportClass,
        fov: 50,
        position,
        target,
        viewOffsetPx: 0,
        zoomFactor: 1.0,
        clampedYawRad: 0,
        lateralTruckX: 0,
        pitchDeg: computePitchDeg(position, target),
      };
    }
    if (viewportClass === 'mobile_landscape') {
      const position = new THREE.Vector3(-sideSign * 0.34, 0.76, 1.38);
      const target = new THREE.Vector3(sideSign * 0.16, 0.19, -0.18);
      return {
        preset: 'cross_table_cam',
        viewportClass,
        fov: 46,
        position,
        target,
        viewOffsetPx: 4,
        zoomFactor: 1.0,
        clampedYawRad: 0,
        lateralTruckX: 0,
        pitchDeg: computePitchDeg(position, target),
      };
    }
    const position = new THREE.Vector3(-sideSign * 0.40, 0.78, 1.38);
    const target = new THREE.Vector3(sideSign * 0.22, 0.16, -0.18);
    return {
      preset: 'cross_table_cam',
      viewportClass,
      fov: 44,
      position,
      target,
      viewOffsetPx: 14,
      zoomFactor: 1.0,
      clampedYawRad: 0,
      lateralTruckX: 0,
      pitchDeg: computePitchDeg(position, target),
    };
  }

  if (params.preset === 'classic_seated') {
    // Rock-steady purist seated view (ZERO Steadicam float, zero aggressive cuts!)
    if (viewportClass === 'portrait') {
      // BUG-049: Tight rail-edge purist seated framing (ZERO bottom carpet/pedestal-leg void!)
      const position = new THREE.Vector3(0.0, 0.80, 1.12);
      const target = new THREE.Vector3(0.0, 0.13, -0.15);
      return {
        preset: 'classic_seated',
        viewportClass,
        fov: 46,
        position,
        target,
        viewOffsetPx: 0,
        zoomFactor: 1.0,
        clampedYawRad: 0,
        lateralTruckX: 0,
        pitchDeg: computePitchDeg(position, target),
      };
    }
    if (viewportClass === 'mobile_landscape') {
      // Stage 12 Critic Sweep #3 (`step_51_shot_1` Classic War [Table] 915x412 microscopic cards KILLER):
      const isWarMobSeated = params.gameId === 'classic_war';
      const position = isWarMobSeated
        ? new THREE.Vector3(0.0, 0.68, 0.94)
        : new THREE.Vector3(0.0, 0.80, 1.38);
      const target = isWarMobSeated
        ? new THREE.Vector3(0.0, 0.11, -0.13)
        : new THREE.Vector3(0.0, 0.175, -0.14);
      return {
        preset: 'classic_seated',
        viewportClass,
        fov: isWarMobSeated ? 38 : 46,
        position,
        target,
        viewOffsetPx: isWarMobSeated ? 0 : 4,
        zoomFactor: 1.0,
        clampedYawRad: 0,
        lateralTruckX: 0,
        pitchDeg: computePitchDeg(position, target),
      };
    }
    if (params.tableLayoutMode === 'poker_6max' && viewportClass === 'desktop') {
      const position = new THREE.Vector3(0.0, 1.30, 1.72);
      const target = new THREE.Vector3(0.0, 0.02, -0.08);
      return {
        preset: 'classic_seated',
        viewportClass,
        fov: 46,
        position,
        target,
        viewOffsetPx: 8,
        zoomFactor: 1.0,
        clampedYawRad: 0,
        lateralTruckX: 0,
        pitchDeg: computePitchDeg(position, target),
      };
    }
    const position = new THREE.Vector3(0.0, 0.84, 1.40);
    const target = new THREE.Vector3(0.0, 0.10, -0.12);
    return {
      preset: 'classic_seated',
      viewportClass,
      fov: 43,
      position,
      target,
      viewOffsetPx: 20,
      zoomFactor: 1.0,
      clampedYawRad: 0,
      lateralTruckX: 0,
      pitchDeg: computePitchDeg(position, target),
    };
  }

  if (params.preset === 'table_cam') {
    if (viewportClass === 'portrait') {
      // BUG-016: Tight seated lean-over tabletop overview (pitch = 63.4 deg in 62..65.5 deg band, >58 deg rival fade!):
      // Kills 42% bottom carpet void by shifting target North (-0.04) & pulling camera tighter so tabletop fills ~86%+ of 390x844!
      const position = new THREE.Vector3(0, 1.32, 0.62);
      const target = new THREE.Vector3(0, 0.0, -0.04);
      return {
        preset: 'table_cam',
        viewportClass,
        fov: 45,
        position,
        target,
        viewOffsetPx: 0,
        zoomFactor: 1.0,
        clampedYawRad: 0,
        lateralTruckX: 0,
        pitchDeg: computePitchDeg(position, target),
      };
    }
    if (viewportClass === 'mobile_landscape') {
      // Natural seated lean-over tabletop overview (pitch = 63.8 deg in 62..65 deg band)
      const position = new THREE.Vector3(0, 1.22, 0.60);
      const target = new THREE.Vector3(0, 0.0, 0.0);
      return {
        preset: 'table_cam',
        viewportClass,
        fov: 42,
        position,
        target,
        viewOffsetPx: 0,
        zoomFactor: 1.0,
        clampedYawRad: 0,
        lateralTruckX: 0,
        pitchDeg: computePitchDeg(position, target),
      };
    }
    // Desktop seated lean-over tabletop overview (pitch = 63.7 deg in 62..65 deg band)
    const position = new THREE.Vector3(0, 1.46, 0.72);
    const target = new THREE.Vector3(0, 0.0, 0.0);
    return {
      preset: 'table_cam',
      viewportClass,
      fov: 43,
      position,
      target,
      viewOffsetPx: 0,
      zoomFactor: 1.0,
      clampedYawRad: 0,
      lateralTruckX: 0,
      pitchDeg: computePitchDeg(position, target),
    };
  }

  if (params.preset === 'macro_felt') {
    // DRAMATIC MACRO CARD SHOWCASE (1.55x tight center felt close-up):
    // On Portrait, clean 45.0 deg pitch + south target (+0.015m Z) stops neatly at the mahogany rail (ZERO severed chin/toothpick sliver above the felt!),
    // while War clashes, Q♠ drops, Old Maid pairs & Go Fish books command the screen with warm 3000K lamp sheen!
    if (viewportClass === 'portrait') {
      // Steeper ~54 deg overhead macro angle with +-0.212m horizontal felt span (fov 44):
      // War burn stakes/spoils, Go Fish 4-card Books & Hearts tricks fit 100% unclipped left/right AND North rival's chin stays cleanly ABOVE top bezel (ndcY > 1.15)!
      const position = new THREE.Vector3(-0.10, 0.92, 0.72);
      const target = new THREE.Vector3(0.0, 0.005, 0.068);
      return {
        preset: 'macro_felt',
        viewportClass,
        fov: 44,
        position,
        target,
        viewOffsetPx: 0,
        zoomFactor: 1.0,
        clampedYawRad: 0,
        lateralTruckX: 0,
        pitchDeg: computePitchDeg(position, target),
      };
    }
    const position = new THREE.Vector3(-0.16, 0.60, 0.78);
    const target = new THREE.Vector3(0.0, 0.015, -0.025);
    return {
      preset: 'macro_felt',
      viewportClass,
      fov: 35,
      position,
      target,
      viewOffsetPx: 0,
      zoomFactor: 1.0,
      clampedYawRad: 0,
      lateralTruckX: 0,
      pitchDeg: computePitchDeg(position, target),
    };
  }

  if (params.preset === 'eyes_over_cards' || params.preset === 'close_up_rival') {
    const isReactionCloseUp = params.preset === 'close_up_rival';
    // Producer Stage 5 Live Order (Universal 0° Broadcast): when a side rival is promoted to Studio Front 0°,
    // frame dead-on 0° with distinct medium felt-context (`eyes_over_cards`) vs tight intimate close-up (`close_up_rival`)!
    if (params.studioFrontEyePos) {
      const [sx, sy, sz] = params.studioFrontEyePos;
      if (params.preserveFeltContext && !isReactionCloseUp) {
        const pos =
          viewportClass === 'portrait'
            ? new THREE.Vector3(0.0, 0.78, 1.18)
            : viewportClass === 'mobile_landscape'
              ? new THREE.Vector3(0.0, 0.77, 1.10)
              : new THREE.Vector3(0.0, 0.79, 1.14);
        const tgt =
          viewportClass === 'portrait'
            ? new THREE.Vector3(0.0, 0.165, -0.155)
            : new THREE.Vector3(0.0, 0.170, -0.18);
        const fov = viewportClass === 'portrait' ? 45.5 : 39;
        return {
          preset: params.preset,
          viewportClass,
          fov,
          position: pos,
          target: tgt,
          viewOffsetPx: 0,
          zoomFactor: 1.0,
          clampedYawRad: 0,
          lateralTruckX: 0,
          pitchDeg: computePitchDeg(pos, tgt),
        };
      }
      const dist = isReactionCloseUp
        ? viewportClass === 'portrait'
          ? 1.18
          : viewportClass === 'mobile_landscape'
            ? 1.26
            : 1.32
        : viewportClass === 'portrait'
          ? 1.46
          : viewportClass === 'mobile_landscape'
            ? 1.56
            : 1.62;
      const fov = isReactionCloseUp
        ? viewportClass === 'portrait'
          ? 27
          : 25.5
        : viewportClass === 'portrait'
          ? 32
          : 30;
      const visibleH = 2 * dist * Math.tan(THREE.MathUtils.degToRad(fov * 0.5));
      const targetY = isReactionCloseUp
        ? Math.max(0.24, sy - 0.042 * visibleH)
        : Math.max(0.17, sy - 0.105 * visibleH);
      const pos = new THREE.Vector3(sx, Math.max(0.28, targetY + (isReactionCloseUp ? 0.035 : 0.065)), sz + dist);
      const tgt = new THREE.Vector3(sx, targetY, sz);
      return {
        preset: params.preset,
        viewportClass,
        fov,
        position: pos,
        target: tgt,
        viewOffsetPx: 0,
        zoomFactor: 1.0,
        clampedYawRad: 0,
        lateralTruckX: 0,
        pitchDeg: computePitchDeg(pos, tgt),
      };
    }
    const compass = resolveWhipSeatCompass(params.focusSeatOrId, params.matchedAnchor);
    const isSideSeat = compass === 'west' || compass === 'east';
    const sideSign = compass === 'west' ? -1 : 1;
    const anchorX = params.matchedAnchor?.eyeWorldPos[0] ?? (isSideSeat ? sideSign * 0.66 : 0.0);
    const anchorY = params.matchedAnchor?.eyeWorldPos[1] ?? (isSideSeat ? 0.36 : 0.42);
    const anchorZ = params.matchedAnchor?.eyeWorldPos[2] ?? (isSideSeat ? -0.112 : -0.422);

    if (viewportClass === 'portrait') {
      // MATHEMATICALLY CERTIFIED ZERO-DECAPITATION / ZERO-EAR-CROP PORTRAIT WSOP TELEPHOTO FRAMING (390x844 & 360x660):
      // Anchor-locked to the rival's live head/ear world position so 100% of BOTH ears (even Hector's +-0.265m elephant ears!),
      // crown top (y_screen >= 52px / ndcY <= 0.84), eyes, AND top rim of their held card fan stay cleanly inside |ndcX| <= 0.90!
      // When preserveFeltContext is true (active-turn / target-lock play in 3P/4P Go Fish, Hearts, Old Maid, Crazy Eights!),
      // frame ACROSS the table corner so tabletop + Go Fish Pond / Hearts Trick ALWAYS stay anchored cleanly in lower-center
      // frame while the seated West/East rival's face, upper torso & cards shine above the rail (ZERO losing the table or exposing chair legs!).
      if (params.preserveFeltContext && !isReactionCloseUp) {
        // [BUG-PLAY-OM-01] Center targeted side rival & pluckable Old Maid fan cleanly in Portrait (zero far-right shove / blank left pond!)
        const target = isSideSeat
          ? new THREE.Vector3(
              anchorX * 0.94,
              Math.max(0.15, anchorY - 0.17),
              anchorZ * 0.85,
            )
          : new THREE.Vector3(
              anchorX,
              // Gameplay q26_02 Portrait Gin Turn-2 fix: dead-level x=0 + lower target.y (~0.165 for Gus)
              // lifts Stock & Discard cleanly into open leather daylight above Hero's 10-card fan while keeping Gus below the top prompt!
              Math.max(0.145, anchorY - 0.255),
              -0.15,
            );
        const position = isSideSeat
          ? new THREE.Vector3(-sideSign * 0.08, 0.74, 1.26)
          : new THREE.Vector3(0.0, 0.80, 1.16);
        return {
          preset: params.preset,
          viewportClass,
          fov: isSideSeat ? 46 : 45.5,
          position,
          target,
          viewOffsetPx: 0,
          zoomFactor: 1.0,
          clampedYawRad: 0,
          lateralTruckX: 0,
          pitchDeg: computePitchDeg(position, target),
        };
      }
      const target = isSideSeat
        ? new THREE.Vector3(
            anchorX - sideSign * (isReactionCloseUp ? 0.035 : 0.055),
            Math.max(isReactionCloseUp ? 0.18 : 0.17, anchorY - (isReactionCloseUp ? 0.16 : 0.17)),
            anchorZ,
          )
        : new THREE.Vector3(
            anchorX,
            Math.max(isReactionCloseUp ? 0.22 : 0.20, anchorY - (isReactionCloseUp ? 0.15 : 0.16)),
            anchorZ,
          );
      const position = isSideSeat
        ? new THREE.Vector3(-sideSign * 0.28, 0.72, 1.44)
        : new THREE.Vector3(0.12, 0.70, 1.50);
      return {
        preset: params.preset,
        viewportClass,
        fov: isSideSeat ? 38 : 35,
        position,
        target,
        viewOffsetPx: 0,
        zoomFactor: 1.0,
        clampedYawRad: 0,
        lateralTruckX: 0,
        pitchDeg: computePitchDeg(position, target),
      };
    }
    if (viewportClass === 'mobile_landscape') {
      // When preserveFeltContext is true (active-turn play in 3P/4P Go Fish, Hearts, Old Maid, Crazy Eights!),
      // frame ACROSS the table so the Pond/Trick & felt stay prominently anchored alongside the active West/East rival (ZERO vanished table or exposed chair legs!).
      if (params.preserveFeltContext && !isReactionCloseUp && isSideSeat) {
        const target = new THREE.Vector3(
          anchorX * 0.42,
          Math.max(0.14, anchorY - 0.16),
          -0.06,
        );
        const position = new THREE.Vector3(-sideSign * 0.16, 0.72, 1.24);
        return {
          preset: params.preset,
          viewportClass,
          fov: 40,
          position,
          target,
          viewOffsetPx: 4,
          zoomFactor: 1.0,
          clampedYawRad: 0,
          lateralTruckX: 0,
          pitchDeg: computePitchDeg(position, target),
        };
      }
      // Tight WSOP CinemaScope over-the-shoulder cutaway anchored squarely to rival head & held fan!
      const target = isSideSeat
        ? new THREE.Vector3(anchorX - sideSign * 0.14, Math.max(0.24, anchorY - 0.07), anchorZ)
        : new THREE.Vector3(anchorX, Math.max(0.28, anchorY - 0.08), anchorZ);
      const position = isSideSeat
        ? new THREE.Vector3(-sideSign * 0.24, 0.58, 1.12)
        : new THREE.Vector3(0.14, 0.58, 1.06);
      return {
        preset: params.preset,
        viewportClass,
        fov: isReactionCloseUp ? 33 : isSideSeat ? 35 : 34,
        position,
        target,
        viewOffsetPx: isReactionCloseUp ? 0 : 8,
        zoomFactor: 1.0,
        clampedYawRad: 0,
        lateralTruckX: 0,
        pitchDeg: computePitchDeg(position, target),
      };
    }
    // BUG-Q24-03 FIX: Preserve felt context on Desktop active-turn `eyes_over_cards` (matching Portrait/Landscape)
    // so Stock & Discard stay 100% clear above Hero's foreground hand whenever Hero needs tabletop interaction!
    if (params.preserveFeltContext && !isReactionCloseUp) {
      const target = isSideSeat
        ? new THREE.Vector3(anchorX * 0.42, Math.max(0.14, anchorY - 0.18), -0.08)
        : new THREE.Vector3(anchorX, Math.max(0.14, anchorY - 0.24), -0.12);
      const position = isSideSeat
        ? new THREE.Vector3(-sideSign * 0.16, 0.78, 1.28)
        : new THREE.Vector3(0.0, 0.78, 1.28);
      return {
        preset: params.preset,
        viewportClass,
        fov: 42,
        position,
        target,
        viewOffsetPx: 10,
        zoomFactor: 1.0,
        clampedYawRad: 0,
        lateralTruckX: 0,
        pitchDeg: computePitchDeg(position, target),
      };
    }
    // Tight WSOP Desktop over-the-shoulder rival cutaway (unmistakable 1.5x telephoto push-in with 100% headroom!)
    const target = isSideSeat
      ? new THREE.Vector3(anchorX - sideSign * 0.14, Math.max(0.25, anchorY - 0.06), anchorZ)
      : new THREE.Vector3(anchorX, Math.max(0.29, anchorY - 0.07), anchorZ);
    const position = isSideSeat
      ? new THREE.Vector3(-sideSign * 0.24, 0.62, 1.18)
      : new THREE.Vector3(0.16, 0.62, 1.12);
    return {
      preset: params.preset,
      viewportClass,
      fov: isReactionCloseUp ? 33 : isSideSeat ? 35 : 34,
      position,
      target,
      viewOffsetPx: isReactionCloseUp ? 0 : 14,
      zoomFactor: 1.0,
      clampedYawRad: 0,
      lateralTruckX: 0,
      pitchDeg: computePitchDeg(position, target),
    };
  }

  if (params.preset === 'whip_pan_chain') {
    const compass = resolveWhipSeatCompass(params.focusSeatOrId, params.matchedAnchor);
    const base =
      params.basePose ?? solveCameraPose('L3', 'eye_level', false, params.width, params.height, false);
    const isWide = viewportClass !== 'portrait';
    const truckMag = isWide ? WHIP_PAN_MAX_LATERAL_TRUCK_M * 0.45 : WHIP_PAN_MAX_LATERAL_TRUCK_M;
    const lateralTruckX =
      compass === 'west'
        ? -truckMag
        : compass === 'east'
          ? truckMag
          : 0.0;
    const maxYaw = compass === 'north' ? WHIP_PAN_MAX_YAW_NORTH_RAD : WHIP_PAN_MAX_YAW_SIDE_RAD;
    const rawYaw =
      typeof params.requestedYawRad === 'number' && Number.isFinite(params.requestedYawRad)
        ? params.requestedYawRad
        : compass === 'west'
          ? isWide ? 0.08 : 0.16
          : compass === 'east'
            ? isWide ? -0.08 : -0.16
            : 0.0;
    const clampedYawRad = THREE.MathUtils.clamp(rawYaw, -maxYaw, maxYaw);
    const position = base.position.clone();
    const target = base.target.clone();
    position.x += lateralTruckX;
    target.x += lateralTruckX;
    return {
      preset: 'whip_pan_chain',
      viewportClass,
      fov: base.fov,
      position,
      target,
      viewOffsetPx: base.viewOffsetPx,
      zoomFactor: isWide ? 0.97 : 0.94,
      clampedYawRad,
      lateralTruckX,
      pitchDeg: computePitchDeg(position, target),
    };
  }

  // cold_open
  const track = solveVenueColdOpenTrack(
    params.worldId ?? 'park_bench',
    params.width,
    params.height,
    params.basePose,
  );
  return {
    preset: 'cold_open',
    viewportClass,
    fov: track.startFov,
    position: track.startPosition,
    target: track.startTarget,
    viewOffsetPx: 0,
    zoomFactor: 1.0,
    clampedYawRad: 0,
    lateralTruckX: 0,
    pitchDeg: computePitchDeg(track.startPosition, track.startTarget),
  };
}

function buildLobbyVenuePreviewState(
  worldId: CanonicalWorldId,
  deckId: CanonicalDeckId,
  showCenterpieceCards = true,
  lobbyRival?: VisualRivalSeat,
  isPortraitLayout = false,
  isMobileLandscape = false,
): TableSceneVisualState {
  // Tasteful collector centerpiece on BOTH Desktop/Landscape AND Mobile Portrait (390x844 / 360x660):
  // 4 fanned collector Aces cleanly clear of the North rival's Paw Sandwich fan, Collector Tuck Box & bottom 6-card Game Card fan!
  const aces: Array<{ card: Card; ox: number; oz: number; oy: number; ry: number }> = showCenterpieceCards
    ? isPortraitLayout
      ? [
          // Flat (tiltX=0) 78mm wide museum spread with strictly ascending oy (+2.6mm/card) so right cards cleanly clear left cards
          // and ALL FOUR top-left Ace indices (A♣, A♦, A♥, A♠) shine 100% unobstructed (never slicing A♦ into "7♦"!)
          { card: { id: 'clubs-14', suit: 'clubs', rank: 14 }, ox: -0.132, oz: 0.048, oy: 0.0012, ry: 0.25 },
          { card: { id: 'diamonds-14', suit: 'diamonds', rank: 14 }, ox: -0.054, oz: 0.038, oy: 0.0038, ry: 0.08 },
          { card: { id: 'hearts-14', suit: 'hearts', rank: 14 }, ox: 0.024, oz: 0.038, oy: 0.0064, ry: -0.08 },
          { card: { id: 'spades-14', suit: 'spades', rank: 14 }, ox: 0.102, oz: 0.048, oy: 0.0090, ry: -0.25 },
        ]
      : isMobileLandscape
        ? [
            // Shifted -0.130m up-table on short 844x390 landscape so ALL 4 Aces sit 100% unobstructed above the elevated Go Fish card!
            { card: { id: 'clubs-14', suit: 'clubs', rank: 14 }, ox: -0.156, oz: -0.076, oy: 0.0012, ry: 0.25 },
            { card: { id: 'diamonds-14', suit: 'diamonds', rank: 14 }, ox: -0.078, oz: -0.086, oy: 0.0038, ry: 0.08 },
            { card: { id: 'hearts-14', suit: 'hearts', rank: 14 }, ox: 0.000, oz: -0.086, oy: 0.0064, ry: -0.08 },
            { card: { id: 'spades-14', suit: 'spades', rank: 14 }, ox: 0.078, oz: -0.076, oy: 0.0090, ry: -0.25 },
          ]
        : [
            // Candidate #2 `[BUG-S4-C1-13]`: shifted -0.038m north so ALL 4 Aces sit 100% uncovered above Desktop's 8 bright game covers!
            { card: { id: 'clubs-14', suit: 'clubs', rank: 14 }, ox: -0.156, oz: -0.012, oy: 0.0012, ry: 0.25 },
            { card: { id: 'diamonds-14', suit: 'diamonds', rank: 14 }, ox: -0.078, oz: -0.022, oy: 0.0038, ry: 0.08 },
            { card: { id: 'hearts-14', suit: 'hearts', rank: 14 }, ox: 0.000, oz: -0.022, oy: 0.0064, ry: -0.08 },
            { card: { id: 'spades-14', suit: 'spades', rank: 14 }, ox: 0.078, oz: -0.012, oy: 0.0090, ry: -0.25 },
          ]
    : [];
  return {
    gameId: 'go_fish',
    worldId,
    deckId,
    isHumanTurn: false,
    isHandFocusReady: false,
    phase: 'playing',
    pond: {
      visible: false,
      count: 0,
      style: 'neat_stock',
      isClickable: false,
      shimmer: false,
      pebbleLabel: '',
    },
    centerCards: aces.map((a, idx) => ({
      id: `lobby-ace-${idx}-${a.card.id}`,
      card: a.card,
      faceUp: true,
      offsetX: a.ox,
      offsetZ: a.oz,
      offsetY: a.oy,
      rotY: a.ry,
      tiltX: 0,
      highlight: 'none',
    })),
    tableStacks: [],
    rivals: lobbyRival ? [lobbyRival] : [],
    humanHand: [],
    scorepad: {
      gameTitle: 'The Classics',
      subtitle: '',
      rows: [],
      footerPrompt: '',
    },
    coin: {
      visible: false,
      topLabel: '',
      subLabel: '',
      armed: false,
      enabled: false,
    },
    canUndo: false,
    canHint: false,
  };
}

interface ActivePointerGesture {
  pointerId: number;
  isTouch: boolean;
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  startedAtMs: number;
  mode:
    | 'table_tap'
    | 'camera_orbit'
    | 'pulling_table_card'
    | 'mouse_card_press'
    | 'touch_card_press'
    | 'touch_scrub'
    | 'dragging_card';
  orbitStartYaw?: number;
  orbitStartPitch?: number;
  orbitLastX?: number;
  orbitLastY?: number;
  lastMoveAtMs?: number;
  vxPxPerSec?: number;
  vyPxPerSec?: number;
  tablePullSource?: {
    kind: 'pond' | 'discard' | 'rival_blind_slot';
    actionKey?: string;
    pondSlot?: number;
    rivalId?: string;
    rivalSlotIndex?: number;
    faceUpCard?: Card | null;
  };
  initialCardId?: string;
  initialClickKey?: string;
  initialSlotIndex?: number;
  scrubbedClickKey?: string;
  scrubbedCardId?: string;
  wasAlreadyStaged?: boolean;
  holdReorderLatched?: boolean;
  lastHoverSlot?: number;
  hadEnteredPlayZone?: boolean;
  playZoneMaxClientY?: number;
  holdTimer?: ReturnType<typeof setTimeout>;
}

export class ParlorTableStage implements TableStage {
  private container!: HTMLElement;
  private callbacks: TableStageCallbacks = {};

  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private pmremGenerator!: THREE.PMREMGenerator;
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;
  private readonly venueEnvTargets = new Map<CanonicalWorldId, THREE.WebGLRenderTarget>();

  private hemiLight!: THREE.HemisphereLight;
  private keyDirLight!: THREE.DirectionalLight;
  private rimLight!: THREE.DirectionalLight;
  private tablePoolSpotLight!: THREE.SpotLight;
  private venueAccentLight!: THREE.PointLight;

  private loader!: GLTFLoader;
  private pbrLibrary!: SurfacePbrLibrary;
  private activePokerBlackjackMode: 'inactive' | 'poker' | 'blackjack' = 'inactive';
  private lastPokerBlackjackState: PokerBlackjackVisualState | null = null;
  private tableHeatTier: 0 | 1 | 2 | 3 = 0;
  private lastSyncedStareDownSig = '';
  private lastIdleCardPoolSyncMs = 0;
  private readonly potWarmScratchColor = new THREE.Color('#FFD27D');
  private rifflePromptHideTimer: number | null = null;
  private atlasComposer!: CardAtlasComposer;
  private cardPool!: CardInstancedPool;
  private pokerBlackjackRig!: PokerBlackjackPropsRig;
  private worldController!: WorldTableStageController;
  private partnerManager!: LivingPartnerRigManager;
  private lobbyStage!: DiegeticLobbyStage;
  private governor!: QualityGovernor;
  private cinemaPost!: CinemaPostPipeline;

  // Broadcast TV Director Camera & Damped Atmosphere State (0 extra draw calls!)
  private directorApiCache: DirectorVisualApi | null = null;
  private directorShot: DirectorShotState = {
    activePreset: null,
    isDirectorOwned: false,
    focusSeatOrId: null,
    splitMode: 'rival_vs_felt',
    splitLayout: 'auto',
    secondaryFocusSeatOrId: null,
    yawOffsetRad: 0,
    pitchOffsetRad: 0,
    zoomFactor: 1.0,
    fov: 45,
    holdUntilMs: 0,
    gazePivotOnly: false,
    shallowDofBokeh: false,
  };
  private directorBlendMs = 420;
  private lastShotWasHardCut = false;
  private readonly splitCamPrimary = new THREE.PerspectiveCamera(32, 1, 0.05, 80);
  private readonly splitCamSecondary = new THREE.PerspectiveCamera(40, 1, 0.05, 80);
  private readonly overlayFeedCams: [
    THREE.PerspectiveCamera,
    THREE.PerspectiveCamera,
    THREE.PerspectiveCamera,
    THREE.PerspectiveCamera,
    THREE.PerspectiveCamera,
  ] = [
    new THREE.PerspectiveCamera(28, 1, 0.05, 80),
    new THREE.PerspectiveCamera(28, 1, 0.05, 80),
    new THREE.PerspectiveCamera(28, 1, 0.05, 80),
    new THREE.PerspectiveCamera(28, 1, 0.05, 80),
    new THREE.PerspectiveCamera(28, 1, 0.05, 80),
  ];
  // North Star Sweep 0 Multi-Viewport Scissor Feeds, Seat Departure & Audio VO Lip-Sync State
  private activePipFeed: BroadcastPipFeedSpec | null = null;
  private activeDualMonitorFeeds: BroadcastMonitorFeedSpec[] = [];
  // Stage 9: Live camera-unprojected Studio Monitor bezel felt anchors + monotonic check-tap guard (`+0` draws!)
  private readonly monitorWorldAnchors = new Map<string, { pos: THREE.Vector3; screenNormX: number }>();
  private lastMonitorAnchorSig = '';
  private lastCheckSeatSeq = -1;
  private lastChipLaunchGazeSeq = -1;
  private lastFoldMuckGazeSeq = -1;
  private readonly _monUnprojVec = new THREE.Vector3();
  private readonly _monRayDir = new THREE.Vector3();
  private readonly departedSeatKeys = new Set<string>();
  private readonly highlightedHeroCardIds = new Set<string>();
  private directorFovOverride: number | null = null;
  private directorHasCustomYaw = false;
  private directorHasCustomPitch = false;
  private directorHasCustomZoom = false;
  private tableCamActive = false;
  private tableCamLocked = false;
  private lastOverheadPitchFeather = 0;
  private rivalTurnHandDipActive = false;
  private steadicamEnabled = true;
  // Broadcast Wave-2/3 Living Decision-Beat Lens (heat-coupled FOV tighten, Steadicam breathing scale, Old Maid hover yaw & table pool focus)
  private targetDecisionFovDeltaDeg = 0;
  private targetDecisionHoverYawRad = 0;
  private targetDecisionBreathingScale = 1.0;
  private targetDecisionHeat01 = 0;
  private curDecisionFovDeltaDeg = 0;
  private curDecisionHoverYawRad = 0;
  private curDecisionBreathingScale = 1.0;
  private curDecisionHeat01 = 0;
  // Stage 5 C4 Superstar Pillar 1: Clutch Spotlight Dim + Overhead Cone + Deciding Card Slow-Mo + Pot Sweep guards
  private explicitClutchLevel01 = 0;
  private curClutchLevel01 = 0;
  private activeVictoryPlan: VictoryCelebrationPlan | null = null;
  private victorySpectacleStartMs = -1;
  private lastAutoVictorySig = '';
  private lastClutchSlowMoCardId = '';
  private lastClutchPotSweepSig = '';
  private cameraMicroJolt: {
    startedAtMs: number;
    durationMs: number;
    amplitudePx: number;
    sign: number;
  } | null = null;
  private microJoltSeq = 0;
  private coldOpenState: {
    track: VenueColdOpenTrack;
    startedAtMs: number;
    onComplete?: () => void;
  } | null = null;
  private currentAtmosphereMood: ResolvedAtmosphereMood = { ...DEFAULT_ATMOSPHERE_MOOD };
  private targetAtmosphereMood: ResolvedAtmosphereMood = { ...DEFAULT_ATMOSPHERE_MOOD };
  private atmosphereMoodResetAtMs = 0;
  private crimsonSpotlightStingUntilMs = 0;
  private baseVenueLightIntensities = {
    hemi: 0.64,
    key: 2.25,
    rim: 0.96,
    pool: 1.06,
    poolAngle: 0.62,
  };
  private baseVenuePoolColor = new THREE.Color('#FFF3DC');
  private baseVenuePoolTarget = new THREE.Vector3(0, 0, -0.04);
  private readonly stingScratchColor = new THREE.Color('#FF4B5C');

  private activeWorldId: WorldId = 'park_bench';
  private activeDeckId: DeckId = 'hoyle_heritage';
  private jumboIndex = true;
  private fourColorSuits = false;
  private userHandVisible = true;
  private customBackUrl?: string;
  private equippedTrimId?: string;

  private layoutMode: LayoutMode = 'L3';
  private tableLayoutMode: TableLayoutMode = 'classic_4';
  private cameraMode: CameraMode = 'eye_level';
  private orbitYawRad = 0;
  private orbitPitchRad = 0;
  private cameraZoomFactor = 1.0;
  private manualOrbitHoldUntilMs = 0;
  private thumbDragActive = false;
  private thumbLeanOverhead01 = 0;
  private playerLaydownFollow: { startedAtMs: number; durationMs: number } | null = null;
  private lastBystanderWatchKey = '';
  private manualFocusSeat: SeatCompass | null = null;
  private targetLockSeat: SeatCompass | null = null;
  private activeFocusSeat: SeatCompass = 'south';
  private effectiveFocusYawRad = 0;
  private currentAskSpotBlend = 0;
  private currentAskSpotPos = new THREE.Vector3(0, 0.42, -0.45);
  private lastTurnIdentityKey = '';
  // Stage 6 Gameplay Clarity, Human Thinking & Impact Micro-Juice tracking (+0 draws!)
  private lastActionHighlightSig = '';
  private lastThinkingTurnRivalId = '';
  private lastMicroVictoryJuiceSig = '';
  // Stage 11 + Round 2: Hearts & Crazy Eights live 3D storytelling trackers
  private lastCrazyEightsRecycleSeq = 0;
  private lastCrazyEightsActiveSuit: Suit | null = null;
  private lastCrazyEightsDirection: 1 | -1 | null = null;
  private lastCrazyEightsActionClubSeq = 0;
  private lastHeartsBrokenFeltState = false;
  private lastHeartsDramaRippleSig = '';
  private lastHeartsPassArrivalSig = '';
  private lastHeartsPassSelectedCards: Card[] = [];
  private lastHeartsPassRecipientKey = 'west';
  private lastHeartsPassDirection: 'left' | 'right' | 'across' | 'hold' = 'left';
  private lastHeartsQSpadeTableActive = false;
  private lastPhaseOutcomeExprSig = '';
  private lastWarReactionSig = '';
  private lastOldMaidReactionSig = '';
  private lastSyncedBjSideBet21Plus3 = -1;
  // Stage 8 #1 Priority: Live Poker & Go Fish gaze/reaction transition trackers
  private lastPokerCommunityCount = 0;
  private readonly lastPokerSeatBets = new Map<string, number>();
  private readonly lastPokerAllInSeats = new Set<string>();
  private readonly lastPokerMuckedSeats = new Set<string>();
  private impactLightPulseUntilMs = 0;
  private impactLightPulseDurMs = 580;
  private impactLightPulseStrength = 0;
  private onCameraProjectionChangeCb: (() => void) | null = null;
  private lastProjectedRefScreen: Array<{ x: number; y: number }> = [];
  private isLobbyView = true;
  private lobbyPreviewMascotId: MascotId = 'vesper';
  private lastLobbyVisualState: TableSceneVisualState | null = null;
  private lobbySpatialTapCb: ((kind: LobbySpatialTargetKind) => void) | null = null;
  private lobbyPointerDown: { pointerId: number; startX: number; startY: number } | null = null;
  private lobbyDealTransition: {
    gameId: GameId;
    startedAtMs: number;
    durationMs: number;
    startPos: THREE.Vector3;
    startTarget: THREE.Vector3;
    startFov: number;
    endPos: THREE.Vector3;
    endTarget: THREE.Vector3;
    endFov: number;
    timerId: ReturnType<typeof setTimeout> | null;
    onComplete?: () => void;
    completed: boolean;
  } | null = null;
  private handFocusLatched = false;
  private themeSeq = 0;
  private lastVisualState: TableSceneVisualState | null = null;
  private rivalAnchors = new Map<
    string,
    {
      pos: THREE.Vector3;
      rotY: number;
      isV3GripLocked?: boolean;
      fanWidthScale?: number;
      isTextureReady?: boolean;
    }
  >();

  private stagedHandCard: StagedHandCardSelection | null = null;
  private lastStagedAtMs = 0;
  private hoveredHandCard: StagedHandCardSelection | null = null;
  private activeGesture: ActivePointerGesture | null = null;
  private activeDropElement: HTMLElement | null = null;

  private currentCamPos = new THREE.Vector3(0, 1.46, 1.24);
  private currentCamTarget = new THREE.Vector3(0, 0.02, -0.07);
  private currentCamFov = 40;
  private currentViewOffsetPx = 0;
  private appliedViewOffsetPx = 0;
  private velCamPos = new THREE.Vector3();
  private velCamTarget = new THREE.Vector3();
  private velCamFov = 0;
  private velViewOffsetPx = 0;
  private lastAppliedViewportW = 1280;
  private lastAppliedViewportH = 800;
  private currentBaseCamPos = new THREE.Vector3(0, 1.46, 1.24);
  private currentBaseCamTarget = new THREE.Vector3(0, 0.02, -0.07);
  private desiredBaseCamPos = new THREE.Vector3(0, 1.46, 1.24);
  private desiredBaseCamTarget = new THREE.Vector3(0, 0.02, -0.07);
  private currentFocusTargetOffset = new THREE.Vector3(0, 0, 0);
  private desiredFocusTargetOffset = new THREE.Vector3(0, 0, 0);
  private currentTotalYawRad = 0;
  private desiredTotalYawRad = 0;
  private desiredOrbitPitchRad = 0;
  private desiredZoomFactor = 1.0;
  private desiredCamPose: CameraPose = {
    fov: 40,
    position: new THREE.Vector3(0, 1.46, 1.24),
    target: new THREE.Vector3(0, 0.02, -0.07),
    viewOffsetPx: 0,
  };

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private readonly projScratch = new THREE.Vector3();
  private readonly projRefWorldPts = [
    new THREE.Vector3(-0.58, 0.35, -0.02),
    new THREE.Vector3(0, 0.35, -0.52),
    new THREE.Vector3(0.58, 0.35, -0.02),
  ];
  private resizeObserver?: ResizeObserver;
  private rafId = 0;
  private clockStartMs = 0;
  private lastFrameMs = 0;
  private lastRenderDrawCalls = 0;
  private lastRenderTriangles = 0;
  private readonly budgetHiddenObjs = new Set<THREE.Object3D>();
  private readonly budgetShadowDisabledObjs = new Set<THREE.Object3D>();
  private liveTableHeat = 0.15;
  private liveDoubleWar = false;
  private webglContextLost = false;
  private disposed = false;

  private lastTelemetry: ClassicsPerfTelemetry = {
    drawCalls: 0,
    triangles: 0,
    textures: 0,
    geometries: 0,
    estimatedVramMB: 0,
    qualityTier: 'high',
    layoutMode: 'L3',
    isLobby: true,
    worldId: 'park_bench',
    deckId: 'hoyle_heritage',
  };

  constructor() {
    // Bind optional stage-extension & director-callable methods so detached calls (e.g. `const fn = stage.triggerPlayerLaydownFollow; fn(420);`)
    // NEVER drop `this` and crash live gameplay loops!
    this.triggerPlayerLaydownFollow = this.triggerPlayerLaydownFollow.bind(this);
    this.setSteadicamEnabled = this.setSteadicamEnabled.bind(this);
    this.applyThumbCameraDrag = this.applyThumbCameraDrag.bind(this);
    this.releaseThumbCameraDrag = this.releaseThumbCameraDrag.bind(this);
    this.setRivalThinkingState = this.setRivalThinkingState.bind(this);
    this.setRivalThinkingPhase = this.setRivalThinkingPhase.bind(this);
    this.setBystanderWatchTarget = this.setBystanderWatchTarget.bind(this);
    this.setFourColorSuits = this.setFourColorSuits.bind(this);
    this.setHandVisible = this.setHandVisible.bind(this);
    this.setXRayTableSnapshot = this.setXRayTableSnapshot.bind(this);
    this.setDecisionBeatLensOffset = this.setDecisionBeatLensOffset.bind(this);
    this.getDecisionBeatLensState = this.getDecisionBeatLensState.bind(this);
  }

  public async init(
    container: HTMLElement,
    initialWorldId: WorldId,
    initialDeckId: DeckId,
    callbacks: TableStageCallbacks,
  ): Promise<void> {
    this.container = container;
    this.callbacks = callbacks;
    this.activeWorldId = initialWorldId;
    this.activeDeckId = initialDeckId;
    this.disposed = false;

    const width = Math.max(320, container.clientWidth || window.innerWidth);
    const height = Math.max(240, container.clientHeight || window.innerHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(width, height, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.touchAction = 'none';

    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.addEventListener('webglcontextlost', this.onWebglContextLost, false);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.onWebglContextRestored, false);
    this.cinemaPost = new CinemaPostPipeline(this.renderer);

    this.scene = new THREE.Scene();

    this.desiredCamPose = solveCameraPose(
      this.layoutMode,
      this.cameraMode,
      false,
      width,
      height,
      true,
      this.tableLayoutMode,
    );
    this.desiredBaseCamPos.copy(this.desiredCamPose.position);
    this.desiredBaseCamTarget.copy(this.desiredCamPose.target);
    this.currentBaseCamPos.copy(this.desiredCamPose.position);
    this.currentBaseCamTarget.copy(this.desiredCamPose.target);
    this.currentFocusTargetOffset.set(0, 0, 0);
    this.desiredFocusTargetOffset.set(0, 0, 0);
    this.currentTotalYawRad = 0;
    this.desiredTotalYawRad = 0;
    this.desiredOrbitPitchRad = 0;
    this.desiredZoomFactor = 1.0;
    this.currentCamPos.copy(this.desiredCamPose.position);
    this.currentCamTarget.copy(this.desiredCamPose.target);
    this.currentCamFov = this.desiredCamPose.fov;

    this.camera = new THREE.PerspectiveCamera(this.currentCamFov, width / height, 0.06, 40);
    this.camera.position.copy(this.currentCamPos);
    this.camera.lookAt(this.currentCamTarget);
    this.camera.updateMatrixWorld();

    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    // Stage 7 [GFX-BUG-24]: Skip dead RoomEnvironment PMREM cubemap compile immediately overwritten 3 lines later by syncSceneEnvironmentForWorld!
    const world = getWorldDef(initialWorldId);
    const canonicalWorld = resolveWorldId(initialWorldId);
    this.syncSceneEnvironmentForWorld(canonicalWorld);
    const rig = VENUE_LIGHT_RIGS[canonicalWorld];
    const isInitPark = canonicalWorld === 'park_bench';
    this.scene.background = new THREE.Color(isInitPark ? '#B5D6E6' : world.ambientGroundHex);
    this.scene.fog = isInitPark ? new THREE.Fog(0xd8cfb6, 7.5, 24.0) : null;

    this.hemiLight = new THREE.HemisphereLight(
      world.ambientSkyHex,
      world.ambientGroundHex,
      rig.hemiIntensity,
    );
    this.scene.add(this.hemiLight);

    this.keyDirLight = new THREE.DirectionalLight(world.keyLightHex, world.keyLightIntensity * 0.92);
    this.keyDirLight.position.set(...rig.keyPos);
    this.keyDirLight.castShadow = true;
    this.keyDirLight.shadow.mapSize.set(1024, 1024);
    this.keyDirLight.shadow.camera.near = 0.4;
    this.keyDirLight.shadow.camera.far = 6.2;
    this.keyDirLight.shadow.camera.left = -1.35;
    this.keyDirLight.shadow.camera.right = 1.35;
    this.keyDirLight.shadow.camera.top = 1.25;
    this.keyDirLight.shadow.camera.bottom = -1.65;
    this.keyDirLight.shadow.bias = -0.00025;
    this.keyDirLight.shadow.normalBias = 0.004;
    this.scene.add(this.keyDirLight);

    this.rimLight = new THREE.DirectionalLight(world.accentLightHex, rig.rimIntensity);
    this.rimLight.position.set(...rig.rimPos);
    this.scene.add(this.rimLight);

    // Warm overhead Tabletop Pool SpotLight (chiaroscuro pool, zero central PointLight specular glare!)
    this.tablePoolSpotLight = new THREE.SpotLight(
      '#FFE5BC',
      rig.poolIntensity,
      4.8,
      0.48,
      0.86,
      1.15,
    );
    this.tablePoolSpotLight.position.set(0, 2.30, -0.04);
    this.tablePoolSpotLight.target.position.set(0, 0, -0.04);
    this.tablePoolSpotLight.castShadow = false;
    this.scene.add(this.tablePoolSpotLight);
    this.scene.add(this.tablePoolSpotLight.target);

    // Dynamic living venue accent PointLight (flickering hearth firelight, parlor candle, passing train lantern, aquarium caustics!)
    this.venueAccentLight = new THREE.PointLight('#FF9642', 0.45, 4.2, 1.4);
    this.venueAccentLight.position.set(-1.15, 0.56, -0.45);
    this.venueAccentLight.castShadow = false;
    this.scene.add(this.venueAccentLight);

    this.loader = new GLTFLoader();
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.pbrLibrary = new SurfacePbrLibrary(maxAniso);
    this.atlasComposer = new CardAtlasComposer(maxAniso);
    this.worldController = new WorldTableStageController(
      this.scene,
      this.loader,
      this.pbrLibrary,
      maxAniso,
    );
    this.partnerManager = new LivingPartnerRigManager(this.scene);
    this.partnerManager.setVisible(false);
    this.partnerManager.setOnTextureReady(() => {
      if (this.disposed) return;
      if (this.isLobbyView) {
        this.syncLobbyPreviewCards();
      } else if (this.lastVisualState && this.cardPool && this.camera) {
        const unready = this.partnerManager.getUnreadyV3RivalIds();
        for (const [rid, anc] of this.rivalAnchors.entries()) {
          anc.isTextureReady = !unready.has(rid);
        }
        this.cardPool.setRivalHandAnchors(this.rivalAnchors);
      }
    });
    // Preload the North Start-Screen hero rival IMMEDIATELY at t=0ms alongside GLB/deck downloads (zero empty chair on cold boot!)
    this.partnerManager.preloadMascotNorthHero(this.lobbyPreviewMascotId);
    this.ensurePartnerSyncRivalsHook();
    this.cardPool = new CardInstancedPool(this.scene, maxAniso);
    this.cardPool.setWorldLightRig(canonicalWorld);
    this.cardPool.setDeckMaterialProfile(resolveDeckId(this.activeDeckId));
    this.cardPool.setOnPokerBlackjackCardLanded((wx, wz, dramatic) => {
      if (this.disposed) return;
      if (dramatic) {
        this.worldController?.triggerFeltImpactRipple(wx, wz, 0.68, 0.96, 0.72, 0.34);
      } else {
        this.worldController?.triggerFeltImpactRipple(wx, wz, 0.36, 0.88, 0.68, 0.32);
      }
    });
    this.cardPool.setOnSlowMoCardSnap((wx, wz) => {
      if (this.disposed) return;
      this.triggerCameraMicroJolt(3.5, 130);
      this.worldController?.triggerFeltImpactRipple(wx, wz, 1.35, 1.15, 0.88, 0.45);
    });
    this.pokerBlackjackRig = new PokerBlackjackPropsRig(this.scene, this.loader, maxAniso);
    this.pokerBlackjackRig.setWorldId(canonicalWorld);
    this.pokerBlackjackRig.setOnBlackjackShoeMounted(() => {
      this.partnerManager?.setBlackjackShoeShadowsVisible(
        Boolean(
          this.activePokerBlackjackMode === 'blackjack' &&
            this.pokerBlackjackRig?.isBlackjackShoeMounted(),
        ),
      );
    });
    this.lobbyStage = new DiegeticLobbyStage(
      this.scene,
      this.loader,
      this.pbrLibrary,
      maxAniso,
    );

    this.governor = new QualityGovernor('auto', (settings) => {
      if (this.disposed) return;
      this.governor.applyToRenderer(this.renderer, this.keyDirLight, this.scene);
      this.worldController.setParticleScale(settings.particleScale);
      this.cinemaPost?.setQualityTier(this.governor.getEffectiveTier());
    });
    const initGov = this.governor.getSettings();
    this.governor.applyToRenderer(this.renderer, this.keyDirLight, this.scene);
    this.worldController.setParticleScale(initGov.particleScale);
    this.cinemaPost?.setQualityTier(this.governor.getEffectiveTier());

    await Promise.all([
      this.lobbyStage.loadModels(),
      this.applyTheme({
        worldId: initialWorldId,
        deckId: initialDeckId,
        jumboIndex: true,
      }),
    ]);

    if (this.disposed) return;
    this.syncStageVisibility();
    this.bindEvents();
    if (typeof window !== 'undefined') {
      window.__CLASSICS_DIRECTOR__ = this.getDirectorApi();
    }
    this.clockStartMs = performance.now();
    this.lastFrameMs = this.clockStartMs;
    this.startRenderLoop();
  }

  /**
   * Builds a bespoke venue-matched HDR light-probe scene passed to PMREMGenerator for EVERY canonical venue
   * (zero flat gray studio reflection across brass compasses, crystal candles, hurricane lanterns, thermos steel, clay chips & 24k gilt/holo cards!).
   */
  private buildVenuePmremTarget(canonical: CanonicalWorldId): THREE.WebGLRenderTarget {
    const probeScene = new THREE.Scene();
    const tempGeoms: THREE.BufferGeometry[] = [];
    const tempMats: THREE.Material[] = [];

    const addHdrPanel = (
      geom: THREE.BufferGeometry,
      r: number,
      g: number,
      b: number,
      pos: [number, number, number],
      lookAtOrigin = true,
      side: THREE.Side = THREE.FrontSide,
    ): void => {
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color().setRGB(r, g, b),
        side,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(geom, mat);
      mesh.position.set(pos[0], pos[1], pos[2]);
      if (lookAtOrigin) {
        mesh.lookAt(0, 0, 0);
      }
      probeScene.add(mesh);
      tempGeoms.push(geom);
      tempMats.push(mat);
    };

    if (canonical === 'pullman_express') {
      // Nocturnal Orient Express Pullman: warm right brass lamp hotspot + cool rainy alpine window + deep mahogany bounce
      addHdrPanel(new THREE.BoxGeometry(20, 12, 20), 0.10, 0.06, 0.045, [0, 0.5, 0], false, THREE.BackSide);
      addHdrPanel(new THREE.SphereGeometry(0.95, 16, 12), 14.0, 8.2, 2.8, [3.8, 3.2, -1.6], false);
      addHdrPanel(new THREE.PlaneGeometry(3.2, 2.2), 4.6, 2.4, 0.72, [3.6, 2.1, -1.4], true);
      addHdrPanel(new THREE.PlaneGeometry(4.8, 5.2), 1.4, 3.4, 6.2, [-4.8, 1.8, -2.2], true);
      addHdrPanel(new THREE.PlaneGeometry(3.6, 3.8), 0.95, 2.2, 4.4, [-2.4, 2.1, -5.2], true);
      addHdrPanel(new THREE.PlaneGeometry(14, 14), 0.9, 0.45, 0.22, [0, 5.2, 0], true);
      addHdrPanel(new THREE.PlaneGeometry(10, 6), 0.75, 0.34, 0.16, [5.4, 1.2, 1.0], true);
      addHdrPanel(new THREE.PlaneGeometry(10, 5), 0.55, 0.24, 0.14, [0.8, 1.0, 5.2], true);
      addHdrPanel(new THREE.PlaneGeometry(14, 14), 0.22, 0.14, 0.09, [0, -4.5, 0], true);
    } else if (canonical === 'velvet_club') {
      // Midnight Jazz & Velvet Parlor: blazing right crystal votive candle + cool Manhattan indigo bay windows + emerald baize bounce!
      addHdrPanel(new THREE.BoxGeometry(20, 12, 20), 0.08, 0.07, 0.09, [0, 0.5, 0], false, THREE.BackSide);
      addHdrPanel(new THREE.SphereGeometry(0.9, 14, 10), 12.0, 6.8, 2.2, [3.6, 2.6, -1.8], false);
      addHdrPanel(new THREE.PlaneGeometry(3.4, 2.4), 3.8, 2.1, 0.65, [-3.8, 2.4, -2.6], true);
      addHdrPanel(new THREE.PlaneGeometry(5.2, 4.8), 1.1, 2.2, 5.4, [0.4, 2.0, -5.4], true);
      addHdrPanel(new THREE.PlaneGeometry(14, 14), 0.65, 0.44, 0.24, [0, 5.2, 0], true);
      addHdrPanel(new THREE.PlaneGeometry(14, 14), 0.12, 0.28, 0.18, [0, -4.5, 0], true);
    } else if (canonical === 'conservatory_hearth') {
      // Sunlit Glass Conservatory: blazing left limestone fireplace + bright right sunlit garden glass arch + oxblood mahogany bounce!
      addHdrPanel(new THREE.BoxGeometry(20, 12, 20), 0.14, 0.10, 0.08, [0, 0.5, 0], false, THREE.BackSide);
      addHdrPanel(new THREE.SphereGeometry(1.0, 14, 10), 13.5, 5.4, 1.4, [-4.2, 1.8, -2.4], false);
      addHdrPanel(new THREE.PlaneGeometry(4.8, 5.0), 4.8, 4.4, 3.2, [4.6, 2.6, -1.6], true);
      addHdrPanel(new THREE.SphereGeometry(0.85, 14, 10), 9.2, 5.8, 2.0, [3.0, 2.2, -1.8], false);
      addHdrPanel(new THREE.PlaneGeometry(14, 14), 1.2, 1.0, 0.78, [0, 5.2, 0], true);
      addHdrPanel(new THREE.PlaneGeometry(14, 14), 0.28, 0.16, 0.11, [0, -4.5, 0], true);
    } else if (canonical === 'aquarium_slate') {
      // Stage 13 [BUG-TESTER-44]: Nautilus Ship Cabin PMREM — warm 2850K golden bulkhead ship lanterns & warm mahogany deck bounce
      // (keeps deep pelagic blue strictly behind the tank glass so oak rails, brass tacks, chairs & cards never turn cyan!)
      addHdrPanel(new THREE.BoxGeometry(20, 12, 20), 0.10, 0.08, 0.06, [0, 0.5, 0], false, THREE.BackSide);
      addHdrPanel(new THREE.PlaneGeometry(6.8, 4.6), 0.55, 1.85, 2.35, [0.0, 2.0, -5.2], true);
      addHdrPanel(new THREE.SphereGeometry(0.95, 14, 10), 12.8, 8.2, 3.4, [3.4, 2.4, -1.6], false);
      addHdrPanel(new THREE.SphereGeometry(0.75, 12, 10), 6.2, 4.0, 1.7, [-3.4, 2.2, -1.4], false);
      addHdrPanel(new THREE.PlaneGeometry(14, 14), 0.85, 0.68, 0.48, [0, 5.2, 0], true);
      addHdrPanel(new THREE.PlaneGeometry(14, 14), 0.34, 0.22, 0.14, [0, -4.5, 0], true);
    } else if (canonical === 'kitchen_morning') {
      // Grandma's Morning Kitchen: crisp airy 8:30 AM sunlit left garden window + cream beadboard fill + sage linen table bounce!
      addHdrPanel(new THREE.BoxGeometry(20, 12, 20), 0.42, 0.44, 0.44, [0, 0.5, 0], false, THREE.BackSide);
      addHdrPanel(new THREE.PlaneGeometry(5.6, 4.8), 6.4, 6.6, 6.2, [-4.6, 2.4, -1.8], true);
      addHdrPanel(new THREE.PlaneGeometry(4.2, 3.4), 2.4, 2.4, 2.2, [4.6, 2.2, -1.2], true);
      addHdrPanel(new THREE.PlaneGeometry(14, 14), 1.8, 1.85, 1.80, [0, 5.2, 0], true);
      addHdrPanel(new THREE.PlaneGeometry(14, 14), 0.32, 0.42, 0.34, [0, -4.5, 0], true);
    } else {
      // Park Bench: crisp golden-hour blue sky dome + warm sun disc + lush emerald pond & cedar bounce!
      addHdrPanel(new THREE.BoxGeometry(20, 12, 20), 0.36, 0.44, 0.52, [0, 0.5, 0], false, THREE.BackSide);
      addHdrPanel(new THREE.SphereGeometry(1.1, 14, 10), 11.0, 8.6, 4.8, [4.4, 4.2, -2.8], false);
      addHdrPanel(new THREE.PlaneGeometry(14, 14), 2.8, 3.8, 5.6, [0, 5.2, 0], true);
      addHdrPanel(new THREE.PlaneGeometry(6.0, 3.2), 1.4, 2.0, 1.5, [0, 0.8, -5.4], true);
      addHdrPanel(new THREE.PlaneGeometry(14, 14), 0.28, 0.30, 0.22, [0, -4.5, 0], true);
    }

    const rt = this.pmremGenerator.fromScene(probeScene, 0.03);
    for (const g of tempGeoms) g.dispose();
    for (const m of tempMats) m.dispose();
    return rt;
  }

  private syncSceneEnvironmentForWorld(canonical: CanonicalWorldId): void {
    if (!this.scene) return;
    if (this.pmremGenerator) {
      let target = this.venueEnvTargets.get(canonical);
      if (!target) {
        target = this.buildVenuePmremTarget(canonical);
        this.venueEnvTargets.set(canonical, target);
      }
      this.scene.environment = target.texture;
    } else if (this.envRenderTarget) {
      this.scene.environment = this.envRenderTarget.texture;
    }
    const baseIntensity =
      canonical === 'pullman_express'
        ? 0.84
        : canonical === 'aquarium_slate'
          ? 0.54
          : canonical === 'conservatory_hearth'
            ? 0.78
            : canonical === 'velvet_club'
              ? 0.74
              : 0.62;
    this.scene.userData.envIntensityOverride = baseIntensity;
    const tierMult = this.governor?.getEffectiveTier() === 'battery' ? 0.85 : 1.0;
    this.scene.environmentIntensity = baseIntensity * tierMult;
  }

  private applyVenueLighting(worldId: WorldId): void {
    const world = getWorldDef(worldId);
    const canonical = resolveWorldId(worldId);
    const rig = VENUE_LIGHT_RIGS[canonical];
    const isPark = canonical === 'park_bench';
    const isPullman = canonical === 'pullman_express';

    this.syncSceneEnvironmentForWorld(canonical);
    this.cardPool?.setWorldLightRig(canonical);
    this.cinemaPost?.setWorld(canonical);

    this.scene.background = new THREE.Color(isPark ? '#B5D6E6' : world.ambientGroundHex);
    this.scene.fog = isPark ? new THREE.Fog(0xd8cfb6, 7.5, 24.0) : null;

    if (isPullman) {
      // Sculptural 3-Point Motivated Pullman Express Rig:
      // 1) Warm brass table-lamp key (right-front/upper-right) with razor-crisp 1.50m x 1.50m shadow frustum (~1.46mm/texel @ 1024px)
      // 2) Cool blue-teal rainy alpine window directional fill (left/rear) for lush warm-vs-cool chiaroscuro
      // 3) Very low hemisphere floor + tightly focused brass lamp shade pool (venueAccentLight muted to 0!)
      this.hemiLight.color.set('#96B4D6');
      this.hemiLight.groundColor.set('#4D3B2F');
      this.hemiLight.intensity = rig.hemiIntensity;

      this.keyDirLight.color.set('#FFE4B8');
      this.keyDirLight.intensity = 2.05;
      this.keyDirLight.position.set(...rig.keyPos);
      this.keyDirLight.userData.customShadowFrustum = true;
      if (this.keyDirLight.shadow?.camera) {
        const sc = this.keyDirLight.shadow.camera;
        sc.left = -0.75;
        sc.right = 0.75;
        sc.top = 0.75;
        sc.bottom = -0.75;
        sc.near = 0.3;
        sc.far = 4.5;
        sc.updateProjectionMatrix();
        this.keyDirLight.shadow.bias = -0.00018;
        this.keyDirLight.shadow.normalBias = 0.0025;
      }

      this.rimLight.color.set('#6FA8E8');
      this.rimLight.intensity = rig.rimIntensity;
      this.rimLight.position.set(...rig.rimPos);

      this.tablePoolSpotLight.color.set('#FFBB5C');
      this.tablePoolSpotLight.intensity = rig.poolIntensity;
      this.tablePoolSpotLight.position.set(0.264, 0.28, -0.296);
      this.tablePoolSpotLight.target.position.set(0.04, 0.0, 0.01);
      this.tablePoolSpotLight.angle = 0.88;
      this.tablePoolSpotLight.penumbra = 0.90;
      this.tablePoolSpotLight.distance = 1.85;
      this.tablePoolSpotLight.decay = 1.35;

      if (this.venueAccentLight) {
        this.venueAccentLight.intensity = 0;
      }
      if (this.renderer) {
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        this.renderer.toneMappingExposure = 1.02;
      }

      this.baseVenueLightIntensities = {
        hemi: rig.hemiIntensity,
        key: 2.05,
        rim: rig.rimIntensity,
        pool: rig.poolIntensity,
        poolAngle: this.tablePoolSpotLight.angle,
      };
      this.baseVenuePoolColor.copy(this.tablePoolSpotLight.color);
      this.baseVenuePoolTarget.copy(this.tablePoolSpotLight.target.position);
      this.partnerManager?.applyWorldLighting(canonical);
      return;
    }

    if (canonical === 'aquarium_slate') {
      // Stage 13 [BUG-TESTER-44]: Warm Nautilus ship-cabin tungsten ceiling & oiled mahogany plank floor bounce (zero cyan wash!)
      this.hemiLight.color.set('#D8C6AE');
      this.hemiLight.groundColor.set('#4A3322');
    } else if (canonical === 'velvet_club') {
      // Stage 3 Luminous Manhattan Salon: airy neutral-blue twilight sky + lifted warm walnut bounce (ZERO gloomy brown/purple mud!)
      this.hemiLight.color.set('#B4C2D4');
      this.hemiLight.groundColor.set('#52443B');
    } else if (canonical === 'conservatory_hearth') {
      this.hemiLight.color.set('#E6DFD2');
      this.hemiLight.groundColor.set('#584A3E');
    } else {
      this.hemiLight.color.set(world.ambientSkyHex);
      this.hemiLight.groundColor.set(world.ambientGroundHex);
    }
    this.hemiLight.intensity = rig.hemiIntensity;

    this.keyDirLight.color.set(
      canonical === 'aquarium_slate'
        ? '#FFE0B2'
        : canonical === 'velvet_club' || canonical === 'conservatory_hearth'
          ? '#FFF1DC'
          : world.keyLightHex,
    );
    this.keyDirLight.intensity = world.keyLightIntensity * 0.88;
    this.keyDirLight.position.set(...rig.keyPos);
    this.keyDirLight.userData.customShadowFrustum = true;
    if (this.keyDirLight.shadow?.camera) {
      // Tightened 2.16m x 2.08m shadow frustum (2.35x sharper card, chip & tabletop prop shadows across all 5 non-Pullman venues!)
      const sc = this.keyDirLight.shadow.camera;
      sc.left = -1.08;
      sc.right = 1.08;
      sc.top = 1.00;
      sc.bottom = -1.08;
      sc.near = 0.35;
      sc.far = 5.0;
      sc.updateProjectionMatrix();
      this.keyDirLight.shadow.bias = -0.00020;
      this.keyDirLight.shadow.normalBias = 0.0028;
    }

    this.rimLight.color.set(world.accentLightHex);
    this.rimLight.intensity = rig.rimIntensity;
    this.rimLight.position.set(...rig.rimPos);

    // Venue-motivated practical pool spotlight direction & color temperature (replaces generic ceiling downlight!)
    if (canonical === 'velvet_club') {
      this.tablePoolSpotLight.color.set('#FFBA62');
      this.tablePoolSpotLight.position.set(0.32, 1.48, -0.22);
      this.tablePoolSpotLight.target.position.set(0.0, 0.0, 0.0);
      this.tablePoolSpotLight.angle = 0.56;
    } else if (canonical === 'conservatory_hearth') {
      this.tablePoolSpotLight.color.set('#FFC574');
      this.tablePoolSpotLight.position.set(0.28, 1.56, -0.20);
      this.tablePoolSpotLight.target.position.set(-0.02, 0.0, 0.0);
      this.tablePoolSpotLight.angle = 0.54;
    } else if (canonical === 'aquarium_slate') {
      this.tablePoolSpotLight.color.set('#FFD494');
      this.tablePoolSpotLight.position.set(0.30, 1.52, -0.22);
      this.tablePoolSpotLight.target.position.set(0.0, 0.0, 0.0);
      this.tablePoolSpotLight.angle = 0.56;
    } else if (canonical === 'kitchen_morning') {
      this.tablePoolSpotLight.color.set('#FFFBF2');
      this.tablePoolSpotLight.position.set(-0.42, 1.95, -0.18);
      this.tablePoolSpotLight.target.position.set(0.04, 0.0, 0.0);
      this.tablePoolSpotLight.angle = 0.58;
    } else {
      this.tablePoolSpotLight.color.set('#FFF3DC');
      this.tablePoolSpotLight.position.set(0.22, 2.10, 0.34);
      this.tablePoolSpotLight.target.position.set(0, 0, -0.04);
      this.tablePoolSpotLight.angle = 0.60;
    }
    this.tablePoolSpotLight.intensity = rig.poolIntensity;
    this.tablePoolSpotLight.penumbra = 0.86;
    this.tablePoolSpotLight.distance = 4.8;
    this.tablePoolSpotLight.decay = 1.15;
    if (this.renderer) {
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure =
        canonical === 'aquarium_slate'
          ? 1.02
          : canonical === 'velvet_club' || canonical === 'conservatory_hearth'
            ? 1.02
            : 1.01;
    }
    this.baseVenueLightIntensities = {
      hemi: rig.hemiIntensity,
      key: world.keyLightIntensity * 0.88,
      rim: rig.rimIntensity,
      pool: rig.poolIntensity,
      poolAngle: this.tablePoolSpotLight.angle,
    };
    this.baseVenuePoolColor.copy(this.tablePoolSpotLight.color);
    this.baseVenuePoolTarget.copy(this.tablePoolSpotLight.target.position);
    this.partnerManager?.applyWorldLighting(canonical);
  }

  /**
   * Hides legacy microscopic off-screen 3D text props (DiegeticScorepad*, DiegeticLoupe*, DiegeticEraser*,
   * DiegeticHookCoin*, promptMesh) after GLB load without modifying TableRegistry.ts!
   */
  private hideRetiredDiegeticTableProps(hidePebble = false): void {
    if (!this.scene) return;
    this.worldController.updateDiegeticCoachAndPrompt(null, '');
    this.scene.traverse((obj) => {
      if (
        /^(DiegeticScorepad|DiegeticLoupe|DiegeticEraser|DiegeticHookCoin)/i.test(obj.name) ||
        (hidePebble && /^DiegeticPondPebble/i.test(obj.name))
      ) {
        obj.visible = false;
      }
      const hitKind = obj.userData?.diegeticControlHit as DiegeticControlHit | undefined;
      if (
        hitKind === 'scorepad' ||
        hitKind === 'eraser_undo' ||
        hitKind === 'brass_loupe' ||
        hitKind === 'hook_coin' ||
        (hidePebble && hitKind === 'pond_pebble')
      ) {
        obj.visible = false;
      }
    });
  }

  private syncLobbyPreviewCards(): void {
    if (!this.isLobbyView || !this.cardPool || !this.camera || !this.container) return;
    const w = Math.max(320, this.container.clientWidth || window.innerWidth);
    const h = Math.max(240, this.container.clientHeight || window.innerHeight);
    const canonicalWorld = resolveWorldId(this.activeWorldId);
    const canonicalDeck = resolveDeckId(this.activeDeckId);
    const isPortrait = w / h < 0.85;
    const isWideDesktop = w >= 960 && h >= 540;

    // Second-0 Living Lobby: seat our active lead stop-motion rival in North SeatBack_Center ONLY (0 empty side chairs!)
    // holding a live 5-card fanned hand inside their 3-Layer Paw Sandwich, breathing/blinking/glancing & gently fidgeting!
    const mascot = getMascotDef(this.lobbyPreviewMascotId);
    const lobbyRival: VisualRivalSeat = {
      playerId: `lobby-preview-${this.lobbyPreviewMascotId}`,
      name: mascot.name,
      secondaryLabel: '',
      mascotId: this.lobbyPreviewMascotId,
      handCount: 5,
      score: 0,
      isActiveTurn: false,
      isTargetable: false,
      isSelectedTarget: false,
      allowBlindSlotPick: false,
      compass: 'north',
      seatCompass: 'north',
      decisionPosture: 'idle',
    };

    this.worldController.setOccupiedSeats({
      north: true,
      west: false,
      east: false,
      westNear: false,
      westFar: false,
      eastNear: false,
      eastFar: false,
      northMascot: this.lobbyPreviewMascotId,
    });
    this.worldController.syncSeatBackVisibility(1, isPortrait, false);
    this.worldController.setActiveSeatCount(1);
    this.worldController.setParkFloorFootShadows(null, null);
    this.worldController.setParkTableSeatOccupancy(true, false, false, false);
    this.worldController.setHideParkCornerProps(false, false);
    this.worldController.updatePebbleControl(false, '');
    this.hideRetiredDiegeticTableProps(true);

    if (this.partnerManager) {
      const spec = TABLE_WORLD_SPECS[canonicalWorld];
      const seatPoses = this.worldController.getSeatsForViewport(spec, 1, isPortrait);
      this.partnerManager.setVisible(true);
      this.partnerManager.applyWorldLighting(canonicalWorld);
      this.rivalAnchors = this.partnerManager.syncRivals(
        [lobbyRival],
        seatPoses,
        canonicalWorld,
        isPortrait,
        'classic_4',
      );
      // Gentle living Lobby fan sway (CardInstancedPool gates single-card step pops off on lobby-preview-* so top arc stays razor-even!)
      this.partnerManager.setRivalThinkingFidget(lobbyRival.playerId, 0.35, false);
      this.clearPartnerCoasterBudgetSuppression();
    }

    const isMobileLandscapeLobby = !isPortrait && h <= 460;
    const lobbyState = buildLobbyVenuePreviewState(
      canonicalWorld,
      canonicalDeck,
      isWideDesktop || isPortrait || w >= 600,
      lobbyRival,
      isPortrait,
      isMobileLandscapeLobby,
    );
    this.lastLobbyVisualState = lobbyState;

    this.cardPool.setViewportAndFocus(w, h, false);
    this.cardPool.setRivalHandAnchors(this.rivalAnchors);
    if (this.partnerManager) {
      this.cardPool.setRivalFanModifiers(this.partnerManager.getLiveRivalFanModifiers());
      this.cardPool.setRivalFidgetStates(this.partnerManager.getLiveRivalFidgetStates());
    }
    this.cardPool.syncVisualState(lobbyState, this.camera);

    this.lobbyStage?.applyViewportMode?.(isPortrait, isMobileLandscapeLobby);
    this.lobbyStage?.setDeckPreview?.(this.activeDeckId);
    this.lobbyStage?.setContextPreview?.(this.lobbyPreviewMascotId, this.activeWorldId);
    this.lobbyStage?.setVisible(true);
  }

  private shouldHidePondPebble(): boolean {
    return (
      this.isLobbyView ||
      this.tableLayoutMode === 'poker_6max' ||
      Boolean(this.worldController?.isLivingWorldActive())
    );
  }

  public async applyTheme(options: {
    worldId: WorldId;
    deckId: DeckId;
    jumboIndex: boolean;
    partnerPreviewId?: MascotId;
    customBackDataUrl?: string;
    equippedTrimId?: string;
    fourColorSuits?: boolean;
  }): Promise<void> {
    if (this.disposed) return;
    const seq = ++this.themeSeq;
    // Stage 7 [BUG-GFX-03]: Reset QualityGovernor warmup on every venue/deck/game switch so decode frames never drop flagship 3x phones to battery tier!
    this.governor?.resetWarmup(performance.now(), 3500);
    this.activeWorldId = options.worldId;
    this.activeDeckId = options.deckId;
    this.jumboIndex = options.jumboIndex;
    if (options.fourColorSuits !== undefined) {
      this.fourColorSuits = Boolean(options.fourColorSuits);
      this.cardPool?.setFourColorSuits(this.fourColorSuits);
      this.worldController?.setFourColorSuits(this.fourColorSuits);
    }
    if (options.partnerPreviewId !== undefined) {
      this.lobbyPreviewMascotId = options.partnerPreviewId;
      this.partnerManager?.preloadMascotNorthHero(this.lobbyPreviewMascotId);
    }
    if (options.customBackDataUrl !== undefined) this.customBackUrl = options.customBackDataUrl;
    if (options.equippedTrimId !== undefined) this.equippedTrimId = options.equippedTrimId;

    const [atlasTex] = await Promise.all([
      this.atlasComposer.ensureDeckAtlas(options.deckId, {
        jumboIndex: this.jumboIndex,
        qualityTier: this.governor.getEffectiveTier(),
        customBackDataUrl: this.customBackUrl,
        equippedTrimId: this.equippedTrimId,
        fourColorSuits: this.fourColorSuits,
        // Stage 7 [BUG-GFX-04]: Universal crisp 2-corner indices across ALL 8 games (kills mismatched giant+tiny 4-corner Poker/BJ indices!)
        squeezeFourCorner: false,
        preferCompactAtlas: this.isLobbyView,
      }),
      this.worldController.setWorld(options.worldId),
    ]);

    if (this.disposed || seq !== this.themeSeq) return;
    // Apply venue lighting & fog atomically AFTER setWorld() completes so mid-await frames never
    // trigger a multi-second D3D11 shader recompile of the outgoing venue with flipped USE_FOG state!
    this.applyVenueLighting(options.worldId);
    this.pokerBlackjackRig?.setWorldId(resolveWorldId(options.worldId));
    const backRect = getCardBackUvRect();
    this.pokerBlackjackRig?.setDeckBackTexture(
      atlasTex,
      new THREE.Vector4(backRect[0], backRect[1], backRect[2], backRect[3]),
    );
    this.cardPool.setAtlasTexture(atlasTex, this.atlasComposer);
    this.cardPool.setDeckMaterialProfile(resolveDeckId(options.deckId));
    this.governor?.resetWarmup(performance.now(), 3500);
    this.lobbyStage?.setDeckPreview?.(options.deckId);
    this.lobbyStage?.setContextPreview?.(this.lobbyPreviewMascotId, options.worldId);
    this.hideRetiredDiegeticTableProps(this.shouldHidePondPebble());

    if (this.isLobbyView) {
      this.syncStageVisibility();
    } else if (this.lastVisualState) {
      this.syncVisualState(this.lastVisualState);
    }
  }

  private syncStageVisibility(): void {
    if (!this.container) return;

    // Second-0 Living Lobby: keep DiegeticLobbyStage (3D Collector Tuck Box) visible in Lobby & hidden in active matches;
    // keep partnerManager visible in BOTH Lobby (North preview rival) and active matches (seamless handoff!).
    this.lobbyStage?.setVisible(this.isLobbyView);
    this.partnerManager?.setLobbyMode(this.isLobbyView);
    this.partnerManager?.setVisible(true);

    this.worldController.setTableVisible(true);
    this.worldController.setFloorWorldOverride(null);
    if (!this.worldController.isLivingWorldActive()) {
      this.worldController.setBackdropOverride(getWorldDef(this.activeWorldId).backdropPath);
    }
    this.cardPool.setVisible(true);

    this.updateDesiredCameraPose();
    if (this.isLobbyView) {
      this.syncLobbyPreviewCards();
    } else {
      this.lastLobbyVisualState = null;
      this.lobbyPointerDown = null;
      this.hideRetiredDiegeticTableProps(this.shouldHidePondPebble());
    }
  }

  private reconcileStagedCardAndCustomOrder(state: TableSceneVisualState): TableSceneVisualState {
    // Authoritatively sync custom hand order with MultiGameController when telemetry is present
    if (state.hasCustomHandOrder === false) {
      if (this.cardPool.getCustomHandOrder() !== null) {
        this.cardPool.setCustomHandOrder(null);
      }
    } else if (
      state.hasCustomHandOrder === true &&
      Array.isArray(state.customHandOrder) &&
      state.customHandOrder.length > 0
    ) {
      const curOrder = this.cardPool.getCustomHandOrder();
      if (
        !curOrder ||
        curOrder.length !== state.customHandOrder.length ||
        curOrder.some((id, idx) => id !== state.customHandOrder![idx])
      ) {
        this.cardPool.setCustomHandOrder([...state.customHandOrder]);
      }
    } else {
      // Standalone fallback when TableSceneVisualState omits hasCustomHandOrder
      const existingOrder = this.cardPool.getCustomHandOrder();
      if (existingOrder && existingOrder.length > 0 && state.humanHand.length > 1) {
        const liveIds = new Set(state.humanHand.map((h) => h.card.id));
        const kept = existingOrder.filter((id) => liveIds.has(id));
        if (kept.length > 0) {
          const keptSet = new Set(kept);
          for (const h of state.humanHand) {
            if (!keptSet.has(h.card.id)) {
              kept.push(h.card.id);
              keptSet.add(h.card.id);
            }
          }
          if (kept.length !== existingOrder.length || kept.some((id, i) => id !== existingOrder[i])) {
            this.cardPool.setCustomHandOrder(kept);
          }
        }
      }
    }

    if (
      this.hoveredHandCard &&
      !state.humanHand.some((h) => h.card.id === this.hoveredHandCard!.cardId)
    ) {
      this.setHoveredHandCard(null);
    }

    // Clear staged touch selection if card left hand or round ended
    if (this.stagedHandCard) {
      const match = state.humanHand.find(
        (h) =>
          h.card.id === this.stagedHandCard!.cardId ||
          h.clickKey === this.stagedHandCard!.clickKey,
      );
      if (!match || state.phase === 'hand_over' || state.phase === 'match_over') {
        this.stagedHandCard = null;
        this.callbacks.onStagedHandCardChange?.(null);
      } else if (!match.isSelected) {
        // Visually lift & frame the staged touch card in 3D hand without mutating game engine state
        return {
          ...state,
          humanHand: state.humanHand.map((h) =>
            h.card.id === match.card.id ? { ...h, isSelected: true } : h,
          ),
        };
      }
    }

    return state;
  }

  public syncVisualState(rawState: TableSceneVisualState): void {
    if (this.disposed) return;
    const state = this.reconcileStagedCardAndCustomOrder(rawState);
    this.lastVisualState = state;
    this.syncTabledShowdownSeatsFromVisualState();
    const activeRivalId = state.rivals.find((r) => r.isActiveTurn)?.playerId ?? '';
    const blindDonorId = state.rivals.find((r) => r.allowBlindSlotPick)?.playerId ?? '';
    const turnKey = `${state.gameId}|${state.phase}|${state.isHumanTurn ? 'H' : 'C'}|${activeRivalId}|${blindDonorId}`;
    if (this.lastTurnIdentityKey && this.lastTurnIdentityKey !== turnKey) {
      this.manualFocusSeat = null;
    }
    this.lastTurnIdentityKey = turnKey;
    if (this.isLobbyView) {
      this.isLobbyView = false;
      this.syncStageVisibility();
    } else {
      this.updateDesiredCameraPose();
    }

    const canonicalWorld = resolveWorldId(this.activeWorldId);
    const isDealerOrNorthRival = (r: VisualRivalSeat): boolean =>
      r.playerId.toLowerCase() === 'dealer' ||
      (r.seatCompass ?? r.compass) === 'north' ||
      r.seatCompass6Max === 'north';
    const hasNorthOrDealer = state.rivals.some(isDealerOrNorthRival);
    const hasExplicitCompass =
      hasNorthOrDealer || state.rivals.some((r) => Boolean(r.seatCompass ?? r.compass));
    const prelimSpec = TABLE_WORLD_SPECS[canonicalWorld] ?? TABLE_WORLD_SPECS.park_bench;
    const prelimPoses = this.worldController.getSeatsForRivals(prelimSpec, state.rivals, false);
    const findRivalMascotAt = (compass: 'north' | 'west' | 'east'): MascotId | undefined => {
      if (compass === 'north' && hasNorthOrDealer) {
        return state.rivals.find(isDealerOrNorthRival)?.mascotId;
      }
      if (hasExplicitCompass) {
        const hit = state.rivals.find((r, idx) => {
          if (isDealerOrNorthRival(r)) return compass === 'north';
          const c = r.seatCompass ?? r.compass;
          if (c) return c === compass;
          const p = prelimPoses[idx];
          if (!p) return false;
          if (compass === 'west') return p.bustPos[0] < -0.2;
          if (compass === 'east') return p.bustPos[0] > 0.2;
          return Math.abs(p.bustPos[0]) <= 0.2;
        });
        return hit?.mascotId;
      }
      if (state.rivals.length === 1) return compass === 'north' ? state.rivals[0]?.mascotId : undefined;
      if (state.rivals.length === 2) {
        return compass === 'west' ? state.rivals[0]?.mascotId : compass === 'east' ? state.rivals[1]?.mascotId : undefined;
      }
      if (compass === 'west') return state.rivals[0]?.mascotId;
      if (compass === 'north') return state.rivals[1]?.mascotId;
      return state.rivals[2]?.mascotId;
    };
    const is4PlusWingTable =
      state.rivals.length >= 4 && (this.tableLayoutMode === 'poker_6max' || hasNorthOrDealer);
    const occupiedSeats = {
      north: hasNorthOrDealer
        ? true
        : hasExplicitCompass
          ? state.rivals.some((r) => (r.seatCompass ?? r.compass) === 'north')
          : state.rivals.length === 1 || state.rivals.length >= 3,
      west: hasNorthOrDealer
        ? prelimPoses.some((p) => p.bustPos[0] < -0.2)
        : hasExplicitCompass
          ? state.rivals.some((r) => (r.seatCompass ?? r.compass) === 'west')
          : state.rivals.length >= 2,
      east: hasNorthOrDealer
        ? prelimPoses.some((p) => p.bustPos[0] > 0.2)
        : hasExplicitCompass
          ? state.rivals.some((r) => (r.seatCompass ?? r.compass) === 'east')
          : state.rivals.length >= 2,
      westNear: is4PlusWingTable && prelimPoses.some((p) => p.compass6Max === 'west_near'),
      westFar: is4PlusWingTable && prelimPoses.some((p) => p.compass6Max === 'west_far'),
      eastNear: is4PlusWingTable && prelimPoses.some((p) => p.compass6Max === 'east_near'),
      eastFar: is4PlusWingTable && prelimPoses.some((p) => p.compass6Max === 'east_far'),
      northMascot: findRivalMascotAt('north'),
      westMascot: findRivalMascotAt('west'),
      eastMascot: findRivalMascotAt('east'),
    };
    const northSeatOccupied = occupiedSeats.north;
    const seatBackRivalCount = northSeatOccupied ? (state.rivals.length >= 3 ? Math.min(5, state.rivals.length) : state.rivals.length === 2 ? 3 : 1) : 2;
    const w0 = Math.max(320, this.container.clientWidth || window.innerWidth);
    const h0 = Math.max(240, this.container.clientHeight || window.innerHeight);
    const isPortrait0 = w0 / h0 < 0.85;
    this.worldController.setOccupiedSeats(occupiedSeats);
    this.worldController.setActiveSeatCount(seatBackRivalCount);
    this.worldController.syncSeatBackVisibility(seatBackRivalCount, isPortrait0, false);
    this.worldController.setPullmanDiscardTrayPose(
      state.gameId === 'gin_rummy',
      isPortrait0,
      !isPortrait0 && h0 < 520,
    );

    // Stage 13 [BUG-TESTER-56a + step_267]: In non-Tactical Classic War, all 26+ cards sit in table deck stacks (0 held fan cards!) ->
    // force table_rest / handCount: 0 on partner rig so rivals rest arms naturally on the table instead of clutching invisible air!
    const isDeckStackClassicWar =
      state.gameId === 'classic_war' && state.humanHand.length < 2;
    const partnerRivals = isDeckStackClassicWar
      ? state.rivals.map((r) => ({ ...r, handCount: 0, handPose: 'table_rest' as const }))
      : state.rivals;
    const posesPromise = this.worldController.setWorld(canonicalWorld);
    void posesPromise.then((spec) => {
      if (this.disposed || this.isLobbyView) return;
      const w = Math.max(320, this.container.clientWidth || window.innerWidth);
      const h = Math.max(240, this.container.clientHeight || window.innerHeight);
      const isPortrait = w / h < 0.85;
      this.worldController.setOccupiedSeats(occupiedSeats);
      this.worldController.setActiveSeatCount(seatBackRivalCount);
      this.worldController.syncSeatBackVisibility(seatBackRivalCount, isPortrait, false);
      this.worldController.setPullmanDiscardTrayPose(
        state.gameId === 'gin_rummy',
        isPortrait,
        !isPortrait && h < 520,
      );
      const seatPoses = this.worldController.getSeatsForRivals(spec, partnerRivals, isPortrait);
      this.partnerManager.setVisible(true);
      this.rivalAnchors = this.partnerManager.syncRivals(
        partnerRivals,
        seatPoses,
        canonicalWorld,
        isPortrait,
        this.tableLayoutMode,
      );
      const liveFeet = this.partnerManager.getParkFloorFootShadows();
      this.worldController.setParkFloorFootShadows(liveFeet.westFeet, liveFeet.eastFeet);
      const isLivingClassicPortrait =
        (canonicalWorld === 'park_bench' ||
          canonicalWorld === 'kitchen_morning' ||
          canonicalWorld === 'aquarium_slate' ||
          canonicalWorld === 'conservatory_hearth' ||
          canonicalWorld === 'pullman_express' ||
          canonicalWorld === 'velvet_club') &&
        this.tableLayoutMode === 'classic_4' &&
        isPortrait;
      const westOcc = hasExplicitCompass
        ? state.rivals.some((r) => (r.seatCompass ?? r.compass) === 'west')
        : state.rivals.length >= 2;
      const eastOcc = hasExplicitCompass
        ? state.rivals.some((r) => (r.seatCompass ?? r.compass) === 'east')
        : state.rivals.length >= 2;
      this.worldController.setParkTableSeatOccupancy(
        northSeatOccupied,
        westOcc,
        eastOcc,
        isLivingClassicPortrait,
      );
      const is6MaxActive = this.tableLayoutMode === 'poker_6max' || state.rivals.length >= 4;
      const hasWestFar = is6MaxActive && seatPoses.some((sp) => sp.compass6Max === 'west_far');
      const hasEastFar = is6MaxActive && seatPoses.some((sp) => sp.compass6Max === 'east_far');
      // On narrow Portrait Park Bench, hide BOTH far-left (-0.31m) compass/notepad AND far-right (+0.31m) green mug/thermos cleanly so zero props slice off screen edges (`step_60`, `step_113`)!
      this.worldController.setHideParkCornerProps(
        hasWestFar || (canonicalWorld === 'park_bench' && isPortrait),
        hasEastFar || (canonicalWorld === 'park_bench' && isPortrait),
      );
      this.clearPartnerCoasterBudgetSuppression();
      this.cardPool.setRivalHandAnchors(this.rivalAnchors);
      const hidePebble = this.shouldHidePondPebble();
      this.worldController.updatePebbleControl(
        !hidePebble && state.pond.visible && state.gameId !== 'classic_war',
        state.pond.pebbleLabel,
      );
      this.worldController.updateCoinControl({ ...state.coin, visible: false });
      this.hideRetiredDiegeticTableProps(hidePebble);

      const shouldFocus =
        this.layoutMode === 'L3' && (this.handFocusLatched || state.isHandFocusReady);
      this.cardPool.setViewportAndFocus(w, h, shouldFocus);
      this.syncDirectorSeatIsolation();
      // Auto-sync Gameplay's live Wave-1 tableHeat, Double War escalation, thinkingGestureKind & bystander telemetry!
      this.liveTableHeat = THREE.MathUtils.clamp(state.tableHeat ?? 0.15, 0, 1);
      this.liveDoubleWar = Boolean(
        state.warChoreography?.isDoubleWar || (state.warChoreography?.warDepth ?? 0) >= 2,
      );
      if (state.thinkingRivalId && state.rivalThinkingPhase) {
        const thinkingRival = state.rivals.find((r) => r.playerId === state.thinkingRivalId);
        this.partnerManager.setRivalThinkingState(state.thinkingRivalId, state.rivalThinkingPhase, {
          falsePull: Boolean(
            (state.rivalThinkingPhase === 'considering_card' && thinkingRival?.isDeliberatingHeavy) ||
              thinkingRival?.thinkingGestureKind === 'decoy_slide',
          ),
          gestureKind: thinkingRival?.thinkingGestureKind ?? null,
        });
      }
      // Stage 6 #2: Automatically fire organic pre-action thinking glance/blink/tilt whenever a new rival begins acting!
      const activeRivalNow =
        state.thinkingRivalId ||
        state.rivals.find((r) => r.isActiveTurn)?.playerId ||
        '';
      if (activeRivalNow && activeRivalNow !== this.lastThinkingTurnRivalId && state.phase === 'playing') {
        this.lastThinkingTurnRivalId = activeRivalNow;
        this.onRivalThinkingStart(activeRivalNow, state.tablePace === 'fast' ? 680 : 1400);
      } else if (!activeRivalNow && this.lastThinkingTurnRivalId) {
        this.lastThinkingTurnRivalId = '';
      }
      // Stage 6 #1: Auto-sync Gameplay's `actionStatement.highlightCardIds` / `highlightCardIds` into our decaying 1.3s golden arrival rim!
      const extState = state as TableSceneVisualState & {
        highlightCardIds?: string[];
        actionStatement?: { highlightCardIds?: string[]; tone?: string; headline?: string } | null;
      };
      const recentActionIds =
        (extState.actionStatement?.highlightCardIds && extState.actionStatement.highlightCardIds.length > 0
          ? extState.actionStatement.highlightCardIds
          : extState.highlightCardIds) ?? null;
      if (recentActionIds && recentActionIds.length > 0) {
        const sig = `${state.gameId}|${recentActionIds.join(',')}`;
        if (sig !== this.lastActionHighlightSig) {
          this.lastActionHighlightSig = sig;
          const headlineUpper = (extState.actionStatement?.headline ?? '').toUpperCase();
          const tone: StageArrivalHighlightTone =
            headlineUpper.includes('Q♠') || headlineUpper.includes('+13')
              ? 'crimson'
              : headlineUpper.includes('WILD')
                ? 'wild'
                : 'gold';
          this.highlightRecentCardIds(recentActionIds, { durationMs: 1320, tone });
        }
      } else if (state.phase !== 'playing') {
        this.lastActionHighlightSig = '';
      }
      // Stage 6 #3: Auto-fire +0-draw impact micro-juice on Go Fish Books, Old Maid Pairs, Hearts Q♠, Crazy 8s Wild 8 & War Clashes!
      if (state.microVictoryBeat) {
        const mv = state.microVictoryBeat;
        const mvSig = `${mv.id}|${mv.kind}`;
        if (mvSig !== this.lastMicroVictoryJuiceSig) {
          this.lastMicroVictoryJuiceSig = mvSig;
          if (mv.kind === 'go_fish_book' || mv.kind === 'gin_meld_formed') {
            this.triggerImpactMicroJuice('book');
            if (mv.kind === 'go_fish_book') {
              this.worldController?.triggerTabletopSlamImpulse(0.85);
              const winGazeX = this.resolveMonitorGazeX(mv.winnerId, 0);
              this.partnerManager?.trackTableFocalPoint(winGazeX, -0.02, 1.55, {
                excludeSeatOrId: mv.winnerId === 'human' ? undefined : mv.winnerId,
                kind: 'board_reveal',
              });
            }
          }
          else if (mv.kind === 'old_maid_pair') this.triggerImpactMicroJuice('pair');
          else if (mv.kind === 'hearts_qspade' || mv.kind === 'hearts_broken') {
            this.triggerImpactMicroJuice('hearts_queen');
            this.worldController?.triggerFeltImpactRipple(0, -0.06, 1.55, 0.18, 0.24, 0.92);
            this.worldController?.triggerTabletopSlamImpulse(0.75);
          }
          else if (mv.kind === 'wild_eight_slam') this.triggerImpactMicroJuice('wild_eight');
          else if (mv.kind === 'war_royal_clash' || mv.kind === 'war_near_miss') this.triggerImpactMicroJuice('war_clash');
          const mvCardIds: string[] =
            'cards' in mv && Array.isArray(mv.cards)
              ? mv.cards.map((c) => c.id)
              : 'card' in mv && mv.card
                ? [mv.card.id]
                : [];
          if (mvCardIds.length > 0) {
            this.highlightRecentCardIds(mvCardIds, {
              durationMs: 1400,
              tone:
                mv.kind === 'hearts_qspade' || mv.kind === 'hearts_broken'
                  ? 'crimson'
                  : mv.kind === 'wild_eight_slam'
                    ? 'wild'
                    : 'gold',
            });
          }
        }
      }
      if (state.bystanderWatchTarget) {
        const bw = state.bystanderWatchTarget;
        const bwKey = `${bw.seatId}:${bw.eventKind}`;
        if (bwKey !== this.lastBystanderWatchKey) {
          this.lastBystanderWatchKey = bwKey;
          this.partnerManager.setBystanderWatchTarget(bw);
        }
      }
      if (state.camaraderieReactions && state.camaraderieReactions.length > 0) {
        this.partnerManager.applyCamaraderieReactions(state.camaraderieReactions);
      }
      // North Star Sweep 0: Sync seat departure flags & glowing target/winning hero cards from Gameplay telemetry
      for (const rival of state.rivals) {
        if (typeof rival.seatDeparted === 'boolean') {
          this.setSeatDeparted(rival.playerId, rival.seatDeparted);
        }
      }
      const goFishGlow = state.northStarTelemetry?.goFishMonitor?.highlightMatchingCardIds;
      const winningGlow = state.handOutcome?.winningCardIds;
      if (goFishGlow && goFishGlow.length > 0) {
        this.setHighlightedHeroCardIds(goFishGlow);
      } else if (winningGlow && winningGlow.length > 0) {
        this.setHighlightedHeroCardIds(winningGlow);
      } else if (state.phase === 'playing') {
        this.setHighlightedHeroCardIds(null);
      }
      // Stage 5 (#15): Drive universal 8-game physical winning-card spotlighting & non-winner dim directly from state.handOutcome!
      if (winningGlow && winningGlow.length > 0) {
        this.cardPool.setWinningCardSpotlight(winningGlow, { dimOthers: true });
      } else if (state.phase === 'playing') {
        this.cardPool.setWinningCardSpotlight(null);
      }
      // Stage 5 C4 + Stage 13 [DELIVERABLE 4]: Auto-drive Tripod Clutch Pool Spotlight (`0px` camera motion!), deciding-card golden rim, Slow-Mo flip & clay Pot Sweep!
      const clutch = state.clutchDrama;
      if (clutch?.active) {
        const lvl = THREE.MathUtils.clamp(typeof clutch.level01 === 'number' ? clutch.level01 : 0.78, 0.35, 1.0);
        this.setClutchSpotlight(lvl);
        if (clutch.decidingCardId) {
          this.highlightRecentCardIds([clutch.decidingCardId], { durationMs: 1600, tone: 'gold' });
          if (clutch.decidingCardId !== this.lastClutchSlowMoCardId) {
            this.lastClutchSlowMoCardId = clutch.decidingCardId;
            this.triggerSlowMoCardFlip(clutch.decidingCardId, 450);
          }
        }
        if (clutch.potSweepWinnerSeatId) {
          const sweepSig = `${state.phase}|${clutch.potSweepWinnerSeatId}|${clutch.reason}`;
          if (sweepSig !== this.lastClutchPotSweepSig) {
            this.lastClutchPotSweepSig = sweepSig;
            this.triggerPotSweepToSeat(clutch.potSweepWinnerSeatId);
          }
        }
      } else {
        this.setClutchSpotlight(0);
        this.lastClutchSlowMoCardId = '';
        this.lastClutchPotSweepSig = '';
      }
      // Stage 14: Auto-trigger venue-authentic Victory Spectacle from state.handOutcome.victoryCelebration when present
      const autoVic = (
        state.handOutcome as (typeof state.handOutcome & { victoryCelebration?: VictoryCelebrationPlan | null }) | undefined
      )?.victoryCelebration;
      if (autoVic && (state.phase === 'hand_over' || state.phase === 'match_over')) {
        const vicSig = `${state.gameId}|${state.phase}|${autoVic.tier}|${autoVic.styleId}|${autoVic.bannerHeadline}`;
        if (vicSig !== this.lastAutoVictorySig) {
          this.lastAutoVictorySig = vicSig;
          this.triggerVictorySpectacle(autoVic);
        }
      } else if (state.phase === 'playing') {
        this.lastAutoVictorySig = '';
        if (this.activeVictoryPlan) {
          this.triggerVictorySpectacle(null);
        }
      }
      // Stage 13 [DELIVERABLE 1 + RC1-TESTER-P1-04]: Wire canonical 6-state Gameplay `state.rivalReactions`, `rival.emotionalReaction`,
      // AND 4-Up Blackjack `seatSnapshots` / `secondaryLabel` BUST/WIN reactions so busted tablemates wince/groan in Studio Monitors!
      const bjSnaps = state.blackjackHud?.seatSnapshots ?? [];
      for (const rv of state.rivals) {
        const rx =
          state.rivalReactions?.[rv.playerId] ??
          (rv as VisualRivalSeat & { emotionalReaction?: { reaction?: string; intensity01?: number; expiresAtMs?: number; gazeTarget?: string } }).emotionalReaction ??
          null;
        const matchedBjSnap =
          state.gameId === 'blackjack'
            ? bjSnaps.find(
                (s) =>
                  s.role === 'tablemate' &&
                  (s.seatId === rv.playerId || s.mascotId === rv.mascotId || s.name === rv.name),
              )
            : undefined;
        const bjTag = rv.blackjackLastActionTag ?? matchedBjSnap?.lastActionTag ?? null;
        const bjOutcome = (matchedBjSnap?.outcome ?? '').toLowerCase();
        const bjText = `${rv.secondaryLabel ?? ''} ${rv.lastActionShort ?? ''} ${matchedBjSnap?.totalLabel ?? ''} ${matchedBjSnap?.lastActionShort ?? ''}`.toUpperCase();
        const isBjBustOrLoss =
          bjTag === 'BUST' ||
          bjOutcome === 'bust' ||
          /\bBUST\b/.test(bjText) ||
          (state.phase === 'hand_over' && (bjTag === 'LOSS' || bjOutcome === 'lose'));
        const isBjWin =
          bjTag === 'BLACKJACK' ||
          bjTag === 'WIN' ||
          bjOutcome === 'blackjack' ||
          bjOutcome === 'win';
        if (isBjBustOrLoss) {
          this.partnerManager?.triggerDirectorExpression(rv.playerId, 'busted_groan', 4200);
        } else if (isBjWin) {
          this.partnerManager?.triggerDirectorExpression(rv.playerId, 'smug_win', 4200);
        } else if (rx && rx.reaction && rx.reaction !== 'neutral') {
          const mappedExpr: DirectorExpressionKey =
            rx.reaction === 'sweat_pressure'
              ? 'sweat_pressure'
              : rx.reaction === 'study_cards'
                ? 'study_cards'
                : rx.reaction === 'smug_win'
                  ? 'smug_win'
                  : rx.reaction === 'busted_groan'
                    ? 'busted_groan'
                    : rx.reaction === 'shock_jolt'
                      ? 'shock_jolt'
                      : 'idle';
          if (mappedExpr !== 'idle') {
            const rxAny = rx as { holdMs?: number; durationMs?: number; expiresAtMs?: number };
            const holdDurMs =
              rxAny.holdMs ??
              rxAny.durationMs ??
              (typeof rxAny.expiresAtMs === 'number' ? Math.max(700, rxAny.expiresAtMs - Date.now()) : 2200);
            this.partnerManager?.triggerDirectorExpression(
              rv.playerId,
              mappedExpr,
              Math.max(850, Math.min(4800, Math.round(holdDurMs))),
            );
          }
          if (rx.gazeTarget) {
            const mappedGaze: DirectorGazeTarget =
              rx.gazeTarget === 'own_cards'
                ? 'hand'
                : rx.gazeTarget === 'player'
                  ? 'player'
                  : 'table';
            this.partnerManager?.setDirectorGazeTarget(rv.playerId, mappedGaze);
          }
        }
      }
      // Stage 11 + Round 2: Live Hearts (`heartsHud`) & Crazy Eights (`crazyEightsHud`) 3D Physical Storytelling!
      const s11State = state as TableSceneVisualState & {
        heartsBroken?: boolean;
        heartsHud?: {
          passDirection?: 'left' | 'right' | 'across' | 'hold';
          passRecipientSeatId?: string | null;
          receivedPassCardIds?: string[];
          receivedFromSeatId?: string | null;
          heartsBroken?: boolean;
          heartsJustBroken?: boolean;
          queenOfSpadesPlayed?: boolean;
          qSpadeOnTable?: boolean;
          completedTrickSummary?: { seq?: number; hasQueenOfSpades?: boolean } | null;
        } | null;
        crazyEightsHud?: {
          activeSuit?: Suit | null;
          wildDeclared?: boolean;
          direction?: 1 | -1;
          lastRecycleSeq?: number;
          oneCardWarningSeatIds?: string[];
          lastActionClubBeat?: {
            kind?: 'draw_two_stack' | 'skip' | 'reverse' | 'stock_recycle';
            seq?: number;
          } | null;
        } | null;
      };
      if (state.gameId === 'hearts') {
        const heartsBrokenNow = Boolean(s11State.heartsHud?.heartsBroken || s11State.heartsBroken);
        if (heartsBrokenNow !== this.lastHeartsBrokenFeltState) {
          this.lastHeartsBrokenFeltState = heartsBrokenNow;
          this.worldController?.setHeartsBroken(heartsBrokenNow);
        }
        const hbJust = Boolean(s11State.heartsHud?.heartsJustBroken);
        const qsOnTableNow = Boolean(
          s11State.heartsHud?.qSpadeOnTable ||
            state.centerCards.some((c) => c.faceUp && c.card.suit === 'spades' && c.card.rank === 12),
        );
        const qsJustLanded = qsOnTableNow && !this.lastHeartsQSpadeTableActive;
        this.lastHeartsQSpadeTableActive = qsOnTableNow;
        const qsJust = Boolean(
          qsJustLanded ||
            s11State.heartsHud?.queenOfSpadesPlayed ||
            s11State.heartsHud?.completedTrickSummary?.hasQueenOfSpades,
        );
        const dramaSig = `${hbJust ? 'HB' : ''}|${qsJust ? 'QS' : ''}|${s11State.heartsHud?.completedTrickSummary?.seq ?? 0}|${qsJustLanded ? state.centerCards.length : 0}`;
        if ((hbJust || qsJust) && dramaSig !== this.lastHeartsDramaRippleSig) {
          this.lastHeartsDramaRippleSig = dramaSig;
          this.worldController?.triggerFeltImpactRipple(0, -0.06, 1.55, 0.18, 0.24, qsJust ? 0.96 : 0.88);
          this.worldController?.triggerTabletopSlamImpulse(qsJust ? 0.86 : 0.64);
          // Stage 11 Round 2 Critic #8: Visible Studio-Monitor rival expressions on Hearts Broken & Q♠ (+13) drop!
          const trickWinnerId =
            (s11State.heartsHud?.completedTrickSummary as { winnerId?: string } | null | undefined)?.winnerId ?? null;
          for (const rv of state.rivals) {
            if (qsJust) {
              const expr: DirectorExpressionKey =
                trickWinnerId && rv.playerId === trickWinnerId
                  ? 'busted_groan'
                  : rv.isActiveTurn
                    ? 'smug_win'
                    : 'shock_jolt';
              this.partnerManager?.triggerDirectorExpression(rv.playerId, expr, 2300);
            } else {
              this.partnerManager?.triggerDirectorExpression(
                rv.playerId,
                rv.isActiveTurn ? 'smug_win' : 'shock_jolt',
                1900,
              );
            }
          }
        }
        if (state.phase === 'passing_cards') {
          this.lastHeartsPassArrivalSig = '';
          const tray = state.passEnvelope?.passTrayCards;
          const picked =
            tray && tray.length > 0
              ? tray
              : state.humanHand.filter((h) => h.isSelected).map((h) => h.card);
          if (picked.length > 0) {
            this.lastHeartsPassSelectedCards = picked.slice(0, 3);
          }
          const pDir = s11State.heartsHud?.passDirection ?? 'left';
          this.lastHeartsPassDirection = pDir;
          this.lastHeartsPassRecipientKey =
            s11State.heartsHud?.passRecipientSeatId ??
            (pDir === 'right' ? 'east' : pDir === 'across' ? 'north' : 'west');
        }
        const passArrIds = s11State.heartsHud?.receivedPassCardIds ?? [];
        if (passArrIds.length > 0) {
          const arrSig = passArrIds.join(',');
          if (arrSig !== this.lastHeartsPassArrivalSig) {
            this.lastHeartsPassArrivalSig = arrSig;
            const incomingCards = state.humanHand
              .filter((h) => passArrIds.includes(h.card.id))
              .map((h) => h.card);
            const fallbackDonor =
              this.lastHeartsPassDirection === 'right'
                ? 'west'
                : this.lastHeartsPassDirection === 'across'
                  ? 'north'
                  : 'east';
            const donorKey = s11State.heartsHud?.receivedFromSeatId ?? fallbackDonor;
            if (this.lastHeartsPassSelectedCards.length > 0 || incomingCards.length > 0) {
              this.cardPool?.triggerHeartsPassSlideExchange({
                outgoingCards: this.lastHeartsPassSelectedCards,
                outgoingToSeatOrCompass: this.lastHeartsPassRecipientKey,
                incomingCards,
                incomingFromSeatOrCompass: donorKey,
              });
              this.lastHeartsPassSelectedCards = [];
            }
            this.highlightRecentCardIds(passArrIds, { durationMs: 2200, tone: 'gold' });
            // Stage 11 Round 2 Critic #8: Pass-3 arrival reaction across 3-Up Studio Monitors!
            this.partnerManager?.triggerDirectorExpression(donorKey, 'smug_win', 1700);
            this.partnerManager?.triggerDirectorExpression(this.lastHeartsPassRecipientKey, 'tell_signature', 1600);
          }
        }
      } else {
        if (this.lastHeartsBrokenFeltState) {
          this.lastHeartsBrokenFeltState = false;
          this.worldController?.setHeartsBroken(false);
        }
        this.lastHeartsDramaRippleSig = '';
        this.lastHeartsPassArrivalSig = '';
        this.lastHeartsPassSelectedCards = [];
        this.lastHeartsQSpadeTableActive = false;
      }
      if (state.gameId === 'crazy_eights') {
        const c8Hud = s11State.crazyEightsHud;
        if (c8Hud?.activeSuit && this.worldController?.getCrazyEightsBaizeWatermark() !== c8Hud.activeSuit) {
          this.setCrazyEightsBaizeWatermark(c8Hud.activeSuit);
        }
        if (c8Hud?.activeSuit) {
          if (
            this.lastCrazyEightsActiveSuit !== null &&
            this.lastCrazyEightsActiveSuit !== c8Hud.activeSuit
          ) {
            this.cardPool?.triggerWildSuitCoinFlip(c8Hud.activeSuit, this.lastCrazyEightsActiveSuit);
            this.worldController?.triggerFeltImpactRipple(0.18, -0.09, 1.25, 0.94, 0.44, 0.56);
          }
          this.lastCrazyEightsActiveSuit = c8Hud.activeSuit;
        }
        const curDir = c8Hud?.direction;
        const beat = c8Hud?.lastActionClubBeat;
        const beatSeq = typeof beat?.seq === 'number' ? beat.seq : 0;
        const isNewBeat = beatSeq > this.lastCrazyEightsActionClubSeq;
        if (
          (curDir !== undefined && this.lastCrazyEightsDirection !== null && curDir !== this.lastCrazyEightsDirection) ||
          (isNewBeat && beat?.kind === 'reverse')
        ) {
          this.worldController?.triggerDirectionReverseShimmer(curDir ?? -1, 0.88);
        }
        if (curDir !== undefined) {
          this.lastCrazyEightsDirection = curDir;
        }
        const wantsRecycleRiffle =
          (typeof c8Hud?.lastRecycleSeq === 'number' && c8Hud.lastRecycleSeq > this.lastCrazyEightsRecycleSeq) ||
          (isNewBeat && beat?.kind === 'stock_recycle');
        if (wantsRecycleRiffle) {
          if (typeof c8Hud?.lastRecycleSeq === 'number') {
            this.lastCrazyEightsRecycleSeq = Math.max(this.lastCrazyEightsRecycleSeq, c8Hud.lastRecycleSeq);
          }
          this.cardPool?.triggerRiffleShuffleCut(640);
        }
        if (isNewBeat) {
          this.lastCrazyEightsActionClubSeq = beatSeq;
          const beatMeta = beat as {
            kind?: 'draw_two_stack' | 'skip' | 'reverse' | 'stock_recycle';
            actorSeatId?: string | null;
            affectedSeatId?: string | null;
          } | null;
          if (
            beatMeta &&
            (beatMeta.kind === 'draw_two_stack' || beatMeta.kind === 'skip' || beatMeta.kind === 'reverse')
          ) {
            if (beatMeta.actorSeatId && beatMeta.actorSeatId !== 'human') {
              this.partnerManager?.triggerDirectorExpression(beatMeta.actorSeatId, 'smug_win', 1700);
            }
            if (beatMeta.affectedSeatId && beatMeta.affectedSeatId !== 'human') {
              this.partnerManager?.triggerDirectorExpression(beatMeta.affectedSeatId, 'shock_jolt', 1900);
            }
          }
        }
        const lowCardWarning = Boolean(
          c8Hud?.oneCardWarningSeatIds?.includes('human') && state.humanHand.length === 1,
        );
        if (lowCardWarning && state.humanHand[0]) {
          this.setHighlightedHeroCardIds([state.humanHand[0].card.id]);
        }
      } else {
        this.lastCrazyEightsRecycleSeq = 0;
        this.lastCrazyEightsActiveSuit = null;
        this.lastCrazyEightsDirection = null;
        this.lastCrazyEightsActionClubSeq = 0;
      }
      // Stage 11 (`step_178_shot_1` BJ 21+3 side-bet call-order sync): re-sync PokerBlackjackPropsRig whenever blackjackHud.sideBet21Plus3Chips changes!
      if (state.gameId === 'blackjack' && this.lastPokerBlackjackState?.mode === 'blackjack') {
        const liveSb =
          (state as TableSceneVisualState & { blackjackHud?: { sideBet21Plus3Chips?: number } }).blackjackHud
            ?.sideBet21Plus3Chips ?? 0;
        if (liveSb !== this.lastSyncedBjSideBet21Plus3) {
          this.lastSyncedBjSideBet21Plus3 = liveSb;
          this.pokerBlackjackRig?.syncVisualState({
            ...this.lastPokerBlackjackState,
            blackjackSideBet21Plus3Chips: liveSb,
          });
        }
      } else {
        this.lastSyncedBjSideBet21Plus3 = -1;
      }
      // Stage 12 [S12-P0-GFX-03 / S12-WAR-03 / S12-P0-GFX-04]: Live Classic War & Old Maid Rival Facial Expressions & Gaze Shifts!
      const s12State = state as TableSceneVisualState & {
        classicWarHud?: {
          warState?: 'idle' | 'duel' | 'war_burn' | 'war_flip' | 'spoils_collect' | 'game_over';
          warDepth?: number;
          warBurnsLaid?: number;
          duelWinner?: string | null;
          humanFlipCard?: Card | null;
          rivalFlipCard?: Card | null;
          awaitingSpoilsCollect?: boolean;
        } | null;
        oldMaidHud?: {
          phase?: 'opening_pairs' | 'drawing' | 'final_two' | 'game_over';
          donorSeatId?: string | null;
          drawerSeatId?: string | null;
          isFinalTwo?: boolean;
          hoverTellState?: { seatId?: string | null; intensity?: number } | null;
        } | null;
      };
      if (state.gameId === 'classic_war' && state.rivals.length > 0) {
        const warRivalId = state.rivals[0].playerId;
        const warHud = s12State.classicWarHud;
        const warStateKey = warHud?.warState ?? '';
        const isWarTieNow =
          warStateKey === 'war_burn' ||
          warStateKey === 'war_flip' ||
          Boolean(state.warChoreography && (state.warChoreography.stage === 'laying_stakes' || state.warChoreography.stage === 'champion_flip')) ||
          (state.centerCards.length === 2 &&
            state.centerCards[0].faceUp &&
            state.centerCards[1].faceUp &&
            state.centerCards[0].card.rank === state.centerCards[1].card.rank);
        const faceUpCenter = state.centerCards.filter((c) => c.faceUp);
        const warHumanCard =
          warHud?.humanFlipCard ??
          faceUpCenter.find((c) => c.compass === 'south' || c.id.includes('-h-') || c.id.includes('human'))?.card ??
          null;
        const warRivalCard =
          warHud?.rivalFlipCard ??
          faceUpCenter.find((c) => c.compass === 'north' || c.id.includes('-c-') || c.id.includes('cpu'))?.card ??
          null;
        let warWinnerKey: string | null = warHud?.duelWinner ?? null;
        if (!warWinnerKey && state.warChoreography?.winnerId) {
          warWinnerKey = state.warChoreography.winnerId;
        }
        if (!warWinnerKey && warHumanCard && warRivalCard && warHumanCard.rank !== warRivalCard.rank) {
          warWinnerKey = warHumanCard.rank > warRivalCard.rank ? 'human' : warRivalId;
        }
        const warSig = `${warStateKey}|${state.warChoreography?.stage ?? ''}|${isWarTieNow ? 'TIE' : 'CLASH'}|${warWinnerKey ?? ''}|${warHumanCard?.id ?? ''}|${warRivalCard?.id ?? ''}|${warHud?.warBurnsLaid ?? 0}`;
        if (warSig !== this.lastWarReactionSig && (isWarTieNow || (warWinnerKey !== null && warWinnerKey !== 'tie'))) {
          this.lastWarReactionSig = warSig;
          if (isWarTieNow) {
            this.partnerManager?.triggerDirectorExpression(warRivalId, 'shock_jolt', 2200);
            this.partnerManager?.trackTableFocalPoint(0, 0, 1.85, { kind: 'board_reveal' });
          } else if (warWinnerKey === 'human') {
            this.partnerManager?.triggerDirectorExpression(warRivalId, 'busted_groan', 1750);
            this.partnerManager?.trackTableFocalPoint(0, 0.04, 1.45, { kind: 'board_reveal' });
          } else if (warWinnerKey) {
            this.partnerManager?.triggerDirectorExpression(warRivalId, 'smug_win', 1750);
            this.partnerManager?.trackTableFocalPoint(0, -0.04, 1.45, { kind: 'board_reveal' });
          }
        }
      } else {
        this.lastWarReactionSig = '';
      }
      if (state.gameId === 'old_maid' && state.rivals.length > 0) {
        const omHud = s12State.oldMaidHud;
        const mvKind = state.microVictoryBeat?.kind ?? '';
        const mvWinner =
          state.microVictoryBeat && 'winnerId' in state.microVictoryBeat
            ? String((state.microVictoryBeat as { winnerId?: string }).winnerId ?? '')
            : '';
        const donorId =
          omHud?.donorSeatId ??
          state.rivals.find((r) => Boolean(r.allowBlindSlotPick))?.playerId ??
          '';
        const isFinal2 = Boolean(
          omHud?.isFinalTwo ||
            (state.rivals.filter((r) => !r.isEliminated && !r.seatDeparted && r.handCount > 0).length === 1 &&
              state.humanHand.length + (state.rivals.find((r) => r.handCount > 0)?.handCount ?? 0) <= 3),
        );
        const omSig = `${omHud?.phase ?? ''}|${donorId}|${isFinal2 ? 1 : 0}|${mvKind}|${mvWinner}`;
        if (omSig !== this.lastOldMaidReactionSig) {
          this.lastOldMaidReactionSig = omSig;
          if (mvKind === 'old_maid_pair' && mvWinner && mvWinner !== 'human') {
            this.partnerManager?.triggerDirectorExpression(mvWinner, 'smug_win', 1650);
          } else if (isFinal2 && donorId && donorId !== 'human') {
            this.partnerManager?.triggerDirectorExpression(donorId, 'tell_signature', 2400);
          }
        }
      } else {
        this.lastOldMaidReactionSig = '';
      }
      // Stage 11 Round 2 Critic #8: Sustained Showdown / Hand-Over / Match-Over Studio-Monitor expressions (`DEFEATED` droop vs `WINNER` smirk)!
      if (state.phase === 'hand_over' || state.phase === 'match_over') {
        const outcomeWinnerId = state.handOutcome?.winnerId ?? state.handOutcome?.winnerSeatId ?? null;
        const heroWon = state.handOutcome?.heroOutcome === 'win';
        const leaderName = state.scorepad?.rows?.find((row) => row.isLeader)?.name ?? null;
        const phaseSig = `${state.gameId}|${state.phase}|${outcomeWinnerId ?? ''}|${heroWon ? 1 : 0}|${state.rivals.map((r) => `${r.playerId}:${r.score}:${r.isEliminated ? 1 : 0}`).join(',')}`;
        if (phaseSig !== this.lastPhaseOutcomeExprSig) {
          this.lastPhaseOutcomeExprSig = phaseSig;
          for (const rv of state.rivals) {
            const isRivalWinner =
              !heroWon &&
              !rv.isEliminated &&
              ((outcomeWinnerId !== null && rv.playerId === outcomeWinnerId) ||
                (outcomeWinnerId === null && leaderName !== null && rv.name === leaderName));
            this.partnerManager?.triggerDirectorExpression(
              rv.playerId,
              isRivalWinner ? 'smug_win' : 'busted_groan',
              4800,
            );
          }
        }
      } else {
        this.lastPhaseOutcomeExprSig = '';
      }
      this.cardPool.setRivalFanModifiers(this.partnerManager.getLiveRivalFanModifiers());
      this.cardPool.setRivalFidgetStates(this.partnerManager.getLiveRivalFidgetStates());
      this.updateDesiredCameraPose();
      this.cardPool.syncVisualState(state, this.camera);
    });
  }

  public setDiegeticCoachHint(_hint: string | null): void {
    // Structured >= 14px Coach Reasoning Popover in ParlorTableChrome replaces tiny 3D tabletop text slip
    this.worldController?.updateDiegeticCoachAndPrompt(null, '');
  }

  public setKeyboardFocusCue(cue: KeyboardFocusCue | null): void {
    if (!cue || cue.scope === 'lobby') {
      this.cardPool?.setKeyboardFocusedTarget(null);
      this.worldController?.setKeyboardFocusedControl(null);
      return;
    }
    this.cardPool.setKeyboardFocusedTarget(cue.cardTarget ?? null);
    this.worldController.setKeyboardFocusedControl(
      cue.diegeticControl === 'pond_pebble' ? 'pond_pebble' : null,
    );
  }

  public setDimUnplayableCards(enabled: boolean): void {
    this.cardPool?.setDimUnplayableCards(enabled);
  }

  public setCustomHandOrder(orderedCardIds: string[] | null): void {
    this.cardPool?.setCustomHandOrder(orderedCardIds);
  }

  public getCustomHandOrder(): string[] | null {
    return this.cardPool?.getCustomHandOrder() ?? null;
  }

  public getStagedHandCard(): StagedHandCardSelection | null {
    return this.stagedHandCard ? { ...this.stagedHandCard } : null;
  }

  public clearStagedHandCard(): void {
    const hadStaged = Boolean(this.stagedHandCard);
    this.stagedHandCard = null;
    this.cardPool?.setHoveredHandKey(this.hoveredHandCard?.cardId ?? null);
    if (hadStaged) {
      this.callbacks.onStagedHandCardChange?.(null);
    }
    if (this.lastVisualState && !this.isLobbyView) {
      this.cardPool?.syncVisualState(this.lastVisualState, this.camera);
    }
  }

  private setHoveredHandCard(next: StagedHandCardSelection | null): void {
    const changed =
      this.hoveredHandCard?.cardId !== next?.cardId ||
      this.hoveredHandCard?.clickKey !== next?.clickKey;
    this.hoveredHandCard = next ? { ...next } : null;
    if (changed) {
      this.callbacks.onHoverHandCardChange?.(this.hoveredHandCard ? { ...this.hoveredHandCard } : null);
    }
  }

  private setStagedHandCard(next: StagedHandCardSelection | null): void {
    const changed =
      this.stagedHandCard?.clickKey !== next?.clickKey ||
      this.stagedHandCard?.cardId !== next?.cardId;
    this.stagedHandCard = next ? { ...next } : null;
    if (changed) {
      this.callbacks.onStagedHandCardChange?.(this.getStagedHandCard());
      if (this.lastVisualState && !this.isLobbyView) {
        const decorated = this.reconcileStagedCardAndCustomOrder(this.lastVisualState);
        this.cardPool?.syncVisualState(decorated, this.camera);
      }
    }
  }

  public triggerCardRejectShake(cardId: string, durationMs?: number): void {
    // [G4] Never leave a rejected illegal card persistently staged or elevated ~30px!
    if (this.stagedHandCard?.cardId === cardId || this.stagedHandCard?.clickKey === cardId) {
      this.stagedHandCard = null;
      this.callbacks.onStagedHandCardChange?.(null);
    }
    if (this.hoveredHandCard?.cardId === cardId || this.hoveredHandCard?.clickKey === cardId) {
      this.setHoveredHandCard(null);
    }
    this.cardPool?.setHoveredHandKey(this.stagedHandCard?.cardId ?? null);
    this.cardPool?.triggerCardRejectShake(cardId, durationMs);
  }

  public triggerCardIllegalDropBounce(cardId: string): void {
    this.cardPool?.triggerIllegalDropBounce(cardId);
  }

  public triggerTrickSweepToSeat(
    cardIds: string[],
    seatDir: SeatCompassDirection,
    durationMs = 460,
  ): void {
    const winnerRival =
      seatDir !== 'south'
        ? this.lastVisualState?.rivals.find((r) => (r.compass ?? r.seatCompass) === seatDir)
        : undefined;
    this.cardPool?.triggerTrickSweepToSeat(cardIds, seatDir, durationMs, winnerRival?.playerId);
  }

  public triggerCardFlightSpec(spec: CardFlightSpec, durationScale = 1.0): void {
    this.cardPool?.triggerFlightSpec(spec, durationScale);
    // Stage 6 #2: Smooth look-up & release nod whenever a rival releases a card onto felt or to another player!
    if (typeof spec.from === 'object' && 'rivalId' in spec.from) {
      const targetHint =
        spec.to === 'human'
          ? 'player'
          : typeof spec.to === 'object' && 'rivalId' in spec.to
            ? spec.to.rivalId
            : 'felt';
      this.onRivalActionRelease(spec.from.rivalId, targetHint);
    }
    const isPondDraw =
      spec.from === 'pond' || (typeof spec.from === 'object' && 'pondSlot' in spec.from);
    const isGoFishTransfer =
      this.lastVisualState?.gameId === 'go_fish' &&
      !isPondDraw &&
      spec.faceUp &&
      ((typeof spec.from === 'object' && 'rivalId' in spec.from) ||
        (typeof spec.to === 'object' && 'rivalId' in spec.to));
    const landsOnFelt =
      spec.to === 'discard' ||
      spec.to === 'meld_left' ||
      spec.to === 'meld_right' ||
      (typeof spec.to === 'object' && 'centerCardId' in spec.to);
    if (isGoFishTransfer) {
      this.triggerImpactMicroJuice('go_fish_hit');
      // Stage 8/9: Distinct Go Fish Hit reactions (donor wince + taker proud nod + sibling monitors track bezel-to-bezel flight!)
      const donorId = typeof spec.from === 'object' && 'rivalId' in spec.from ? spec.from.rivalId : null;
      const takerId = typeof spec.to === 'object' && 'rivalId' in spec.to ? spec.to.rivalId : null;
      if (donorId) {
        this.partnerManager?.triggerSeatMicroReaction(donorId, 'gofish_hit_donor');
      }
      if (takerId) {
        this.partnerManager?.triggerSeatMicroReaction(takerId, 'gofish_hit_taker');
      }
      const transferGazeX = this.resolveMonitorGazeX(takerId ?? donorId, 0);
      this.partnerManager?.trackTableFocalPoint(transferGazeX, -0.02, 1.25, {
        excludeSeatOrId: takerId ?? undefined,
        kind: 'flying_card',
      });
    } else if (isPondDraw && this.lastVisualState?.gameId === 'go_fish') {
      this.triggerImpactMicroJuice('go_fish_pond');
      // Stage 8/9: Go Fish Denial reaction (asked rival sly head-shake + sibling monitors track Pond -> drawing monitor!)
      const drawerId = typeof spec.to === 'object' && 'rivalId' in spec.to ? spec.to.rivalId : 'human';
      const denier =
        this.lastVisualState.rivals.find((r) => r.isSelectedTarget && r.playerId !== drawerId) ??
        this.lastVisualState.rivals.find((r) => !r.isActiveTurn && r.playerId !== drawerId);
      if (denier) {
        this.partnerManager?.triggerSeatMicroReaction(denier.playerId, 'gofish_deny');
      }
      const drawGazeX = drawerId !== 'human' ? this.resolveMonitorGazeX(drawerId, 0) : 0;
      this.partnerManager?.trackTableFocalPoint(drawGazeX, -0.04, 1.20, {
        excludeSeatOrId: drawerId !== 'human' ? drawerId : denier?.playerId,
        kind: 'flying_card',
      });
    } else if (landsOnFelt) {
      const isQueenSpades = spec.card.suit === 'spades' && spec.card.rank === 12 && this.lastVisualState?.gameId === 'hearts';
      const isWildEight = spec.card.rank === 8 && this.lastVisualState?.gameId === 'crazy_eights';
      if (isQueenSpades) {
        this.triggerImpactMicroJuice('hearts_queen');
      } else if (isWildEight) {
        this.triggerImpactMicroJuice('wild_eight');
      } else {
        this.worldController?.triggerFeltImpactRipple(0.03, 0.0, 1.38, 1.08, 0.56, 0.42);
      }
    }
  }

  public triggerCardFlight(
    card: Card,
    faceUp: boolean,
    from: 'pond' | 'discard' | 'human' | { rivalId: string },
    to: 'pond' | 'discard' | 'human' | 'meld_left' | 'meld_right' | { rivalId: string },
    durationMs = 320,
  ): void {
    // Stage 9 Auditor Catch (`gf3p_cpu_vs_cpu`): route through `triggerCardFlightSpec` whenever live Studio Monitors
    // are mounted so CPU-vs-CPU & Pond-to-Monitor flights ALWAYS originate/land cleanly at unprojected monitor bezels!
    if (this.monitorWorldAnchors.size > 0 || this.activeDualMonitorFeeds.length > 0) {
      this.triggerCardFlightSpec({
        card,
        faceUp,
        from,
        to,
        durationMs,
      });
      return;
    }
    const resolveEndpoint = (ep: typeof from | typeof to): THREE.Vector3 => {
      if (ep === 'pond') return new THREE.Vector3(0, 0.03, -0.02);
      if (ep === 'discard') return new THREE.Vector3(0.072, 0.02, 0.0);
      if (ep === 'meld_left') return new THREE.Vector3(-0.14, 0.02, 0.21);
      if (ep === 'meld_right') return new THREE.Vector3(0.14, 0.02, 0.21);
      if (ep === 'human') return new THREE.Vector3(0, 0.25, 0.58);
      const monPos = this.getMonitorFeltWorldPos(ep.rivalId);
      if (monPos) return new THREE.Vector3(monPos[0], monPos[1] + 0.024, monPos[2]);
      const anchor = this.rivalAnchors.get(ep.rivalId);
      return anchor
        ? anchor.pos.clone().add(new THREE.Vector3(0, 0.06, 0))
        : new THREE.Vector3(0, 0.075, -0.33);
    };
    this.cardPool.triggerFlight(
      card,
      faceUp,
      resolveEndpoint(from),
      resolveEndpoint(to),
      durationMs,
      from === 'pond',
    );
  }

  public triggerRiffleShuffleCut(durationMs = 550): void {
    this.cardPool?.triggerRiffleShuffleCut(durationMs);
    if (typeof document !== 'undefined' && document.body) {
      if (this.rifflePromptHideTimer !== null) {
        window.clearTimeout(this.rifflePromptHideTimer);
        this.rifflePromptHideTimer = null;
      }
      document.body.classList.add('is-riffle-shuffling');
      const holdMs = Math.max(200, Math.min(2400, Number.isFinite(durationMs) ? durationMs : 550)) + 120;
      this.rifflePromptHideTimer = window.setTimeout(() => {
        this.rifflePromptHideTimer = null;
        if (!this.disposed && document.body) {
          document.body.classList.remove('is-riffle-shuffling');
        }
      }, holdMs);
    }
  }

  public setHoleCardSqueeze(cardId: string, amount01: number): void {
    this.cardPool?.setHoleCardSqueeze(cardId, amount01);
  }

  public clearHoleCardSqueezes(): void {
    this.cardPool?.clearHoleCardSqueezes();
  }

  public triggerChipTransfer(spec: ChipTransferSpec): void {
    if (this.disposed) return;
    this.pokerBlackjackRig?.triggerChipTransfer(spec);
  }

  public triggerBlackjackDiscardSweep(): void {
    if (this.disposed) return;
    this.cardPool?.triggerBlackjackDiscardSweep();
  }

  public triggerBlackjackReshuffleCeremony(): void {
    if (this.disposed) return;
    // Stage 12 Producer Live P0 Guard (Blackjack 3rd-deal Rebet & Deal empty-table KILLER):
    // When a brand-new hand is already dealt on the felt, fire ONLY the subtle felt ripple — NEVER sweep live dealt cards!
    if (!this.cardPool?.hasLiveBlackjackTableCards()) {
      this.cardPool?.triggerBlackjackDiscardSweep();
      this.cardPool?.triggerRiffleShuffleCut(560);
    }
    this.worldController?.triggerFeltImpactRipple(0.10, -0.10, 1.05, 1.0, 0.82, 0.44);
  }

  public getBlackjackShoeMouthWorldPos(): [number, number, number] {
    return (
      this.pokerBlackjackRig?.getBlackjackShoeMouthWorldPos() ?? [0.242, 0.024, -0.118]
    );
  }

  public triggerStareDown(
    seatOrId: string,
    tellType: StareDownTellType,
    durationMs = 2400,
  ): boolean {
    if (this.disposed || !this.partnerManager) return false;
    return this.partnerManager.triggerStareDownTell(seatOrId, tellType, durationMs);
  }

  public releaseStareDown(): void {
    if (this.disposed) return;
    this.partnerManager?.releaseStareDownTell();
  }

  public triggerRabbitHunt(cards: Card[]): void {
    if (this.disposed) return;
    this.cardPool?.triggerRabbitHunt(cards);
  }

  public setChipDragPreview(preview: ChipDragPreviewState | null): void {
    if (this.disposed) return;
    this.pokerBlackjackRig?.setChipDragPreview(preview);
    if (preview?.isAllIn) {
      this.worldController?.triggerFeltImpactRipple(0.20, 0.15, 0.92, 1.12, 0.84, 0.36);
    }
  }

  public getSouthChipStackScreenAnchor(): SouthChipStackScreenAnchor | null {
    if (this.disposed || !this.camera || !this.container || !this.pokerBlackjackRig?.isActive()) {
      return null;
    }
    const [wx, wy, wz] = this.pokerBlackjackRig.getSouthChipStackWorldPos();
    const v = new THREE.Vector3(wx, wy + 0.02, wz).project(this.camera);
    const w = Math.max(320, this.container.clientWidth || window.innerWidth);
    const h = Math.max(240, this.container.clientHeight || window.innerHeight);
    return {
      screenX: Number(((v.x * 0.5 + 0.5) * w).toFixed(1)),
      screenY: Number(((-v.y * 0.5 + 0.5) * h).toFixed(1)),
      radiusPx: w < 500 ? 46 : 54,
      visible: v.z >= -1 && v.z <= 1,
    };
  }

  public setTableHeatTier(tier: 0 | 1 | 2 | 3): void {
    if (this.disposed) return;
    const clamped = Math.max(0, Math.min(3, Math.round(tier))) as 0 | 1 | 2 | 3;
    this.tableHeatTier = clamped;
  }

  public triggerFeltCheckTap(normX = 0.5, normY = 0.62): void {
    if (this.disposed) return;
    const wx = THREE.MathUtils.clamp((normX - 0.5) * 0.58, -0.26, 0.26);
    const wz = THREE.MathUtils.clamp((normY - 0.5) * 0.44, -0.18, 0.22);
    this.worldController?.triggerFeltImpactRipple(wx, wz, 1.25, 1.15, 0.88, 0.38);
  }

  public triggerHoleCardFoldFlick(bounceBackFreeCheck = false): void {
    if (this.disposed) return;
    this.cardPool?.triggerHoleCardFoldFlick(bounceBackFreeCheck);
  }

  public syncPokerBlackjackVisuals(state: PokerBlackjackVisualState | null): void {
    if (this.disposed) return;
    this.lastPokerBlackjackState = state;
    const nextMode = state?.mode ?? 'inactive';
    const modeChanged = this.activePokerBlackjackMode !== nextMode;
    this.activePokerBlackjackMode = nextMode;
    if (state?.tableHeatTier !== undefined) {
      this.setTableHeatTier(state.tableHeatTier);
    } else if (nextMode === 'inactive') {
      this.tableHeatTier = 0;
    }
    if (state?.pokerStareDown) {
      const sd = state.pokerStareDown;
      const targetKey = sd.targetCompass ?? sd.targetSeatId ?? sd.mascotId ?? 'north';
      const sig = `${targetKey}:${sd.tellType}:${sd.durationMs ?? 2400}`;
      if (sig !== this.lastSyncedStareDownSig) {
        this.lastSyncedStareDownSig = sig;
        this.triggerStareDown(targetKey, sd.tellType, sd.durationMs ?? 2400);
      }
    } else if (this.lastSyncedStareDownSig) {
      this.lastSyncedStareDownSig = '';
      this.releaseStareDown();
    }
    let isPortraitViewport = false;
    if (this.container) {
      const cw = Math.max(320, this.container.clientWidth || window.innerWidth);
      const ch = Math.max(240, this.container.clientHeight || window.innerHeight);
      isPortraitViewport = cw / ch < 0.85;
      this.pokerBlackjackRig?.setPortraitScale(isPortraitViewport);
    }
    // Stage 11 (`step_92`): Forward live Blackjack 21+3 side-bet amount so empty unbet felt diamond stays cleanly hidden!
    const liveSideBet21Plus3 =
      state?.mode === 'blackjack' && state.blackjackSideBet21Plus3Chips === undefined
        ? ((this.lastVisualState as (TableSceneVisualState & { blackjackHud?: { sideBet21Plus3Chips?: number } }) | null)
            ?.blackjackHud?.sideBet21Plus3Chips ?? 0)
        : state?.blackjackSideBet21Plus3Chips;
    const effectivePbState =
      state && state.mode === 'blackjack' && state.blackjackSideBet21Plus3Chips === undefined
        ? { ...state, blackjackSideBet21Plus3Chips: liveSideBet21Plus3 }
        : state;
    this.pokerBlackjackRig?.syncVisualState(effectivePbState);
    this.cardPool?.syncPokerBlackjackVisuals(effectivePbState);
    // Hide decorative venue tabletop props (lanterns, candle flames, cups, call-bells, mugs, thermos, watch)
    // during BOTH Poker AND Blackjack so chips, pucks, community cards & dealing shoe sit cleanly on open felt!
    this.worldController?.setTableDecorativePropsVisible(
      state?.mode !== 'blackjack' && state?.mode !== 'poker',
    );
    const activeRivalCount = this.lastVisualState?.rivals.length ?? 0;
    if (!this.isLobbyView) {
      this.worldController?.setActiveSeatCount(activeRivalCount);
    }
    // Rest North Blackjack Dealer calmly at table edge (poker_check frame, grip cap hidden) whenever Dealer cards are live
    this.partnerManager?.setBlackjackDealerActive(
      Boolean(state?.mode === 'blackjack' && (state.blackjackDealerCards?.length ?? 0) > 0),
    );
    // Batch 3D Blackjack Dealing Shoe & Discard Tray soft tabletop contact shadows inside 1-draw V3GroundingContactBatch (+0 draws!)
    // Broadcast Q11 fix: NEVER stamp an orphaned dark oval shoe shadow onto empty green felt before blackjack_shoe.glb finishes mounting!
    this.partnerManager?.setBlackjackShoeShadowsVisible(
      Boolean(state?.mode === 'blackjack' && this.pokerBlackjackRig?.isBlackjackShoeMounted()),
    );
    // Center-cupped North Poker hand posture + tucked Mobile Portrait Poker semicircle so Hank & Camille fit 100% unclipped in 390px!
    this.partnerManager?.setPokerNorthCupActive(state?.mode === 'poker');
    this.partnerManager?.setPortraitPokerSemicircle(Boolean(isPortraitViewport && state?.mode === 'poker'));
    // [BUG-S3-C4-05] Whenever rival hole cards are tabled flat on the felt at Poker Showdown, switch those seats to `table_rest`
    // and hide Layer-3 grip caps so ZERO 4-paw double fists ever appear above tabled cards!
    const tabledShowdownIds = new Set<string>();
    if (state?.mode === 'poker' && state.revealedRivalHoleCards) {
      const anchorsNow = this.partnerManager?.getDirectorSeatWorldAnchors() ?? [];
      for (const [seatKey, cards] of Object.entries(state.revealedRivalHoleCards)) {
        if (!cards || cards.length === 0) continue;
        const cleanKey = seatKey.trim().toLowerCase();
        tabledShowdownIds.add(cleanKey);
        const norm = normalizePokerSeatKey(seatKey as PokerSeatKey);
        if (norm) tabledShowdownIds.add(norm);
        const matched = this.resolveAnchorForSeatKey(seatKey, anchorsNow);
        if (matched?.playerId) tabledShowdownIds.add(matched.playerId.toLowerCase());
      }
    }
    // Stage 10 Extension + Stage 12 Critic `step_105/109` (Instant-Reject #7 Hank 4-hooves at Old Maid Showdown & X-RAY KILLER!):
    // Mark rivals as tabled (`north_table_rest` + Layer-3 gripping paws hidden) during Gin Showdown, Old Maid Showdown,
    // AND whenever X-RAY reveals hands flat on the felt so ZERO double-hoof / 4-paw ghosts ever render!
    const isOldMaidShowdownNow = Boolean(
      this.lastVisualState?.gameId === 'old_maid' &&
        (this.lastVisualState.phase === 'hand_over' || this.lastVisualState.phase === 'match_over'),
    );
    if (
      this.isXRaySnapshotActive ||
      isOldMaidShowdownNow ||
      (this.lastVisualState?.gameId === 'gin_rummy' &&
        (Boolean(this.lastVisualState.showdownCards) || Boolean(this.lastVisualState.ginShowdownSequence)))
    ) {
      tabledShowdownIds.add('north');
      for (const r of this.lastVisualState?.rivals ?? []) {
        if (r.playerId) tabledShowdownIds.add(r.playerId.toLowerCase());
        if (r.compass) tabledShowdownIds.add(String(r.compass).toLowerCase());
        if (r.seatCompass) tabledShowdownIds.add(String(r.seatCompass).toLowerCase());
      }
    }
    this.partnerManager?.setTabledShowdownSeatIds(tabledShowdownIds);
    // Stage 8 #1 Priority: Living Poker gaze & micro-reactions (Flop/Turn/River watch, Raiser/All-In lock, Fold drop!)
    if (state?.mode === 'poker') {
      const anchorsNow = this.partnerManager?.getDirectorSeatWorldAnchors() ?? [];
      const commLen = state.communityCards?.length ?? 0;
      if (commLen > this.lastPokerCommunityCount && commLen >= 3) {
        this.partnerManager?.trackTableFocalPoint(0, -0.05, 1.55, { kind: 'board_reveal' });
        const topBoard = state.communityCards?.[commLen - 1];
        const liveRivals = (this.lastVisualState?.rivals ?? []).filter((r) => !r.isFolded && !r.seatDeparted);
        if (topBoard && liveRivals.length > 0) {
          const hitIdx = topBoard.rank % liveRivals.length;
          this.partnerManager?.triggerSeatMicroReaction(liveRivals[hitIdx].playerId, 'poker_flop_hit');
        }
      }
      this.lastPokerCommunityCount = commLen;

      const allInNow = new Set((state.pokerAllInSeats ?? []).map((s) => normalizePokerSeatKey(s)));
      for (const [seatKey, betAmt] of Object.entries(state.seatBetChips ?? {}) as Array<[PokerSeatKey, number | undefined]>) {
        const cleanSeat = normalizePokerSeatKey(seatKey);
        const amt = Math.max(0, Number(betAmt ?? 0));
        const prevAmt = this.lastPokerSeatBets.get(cleanSeat) ?? 0;
        const newlyAllIn = allInNow.has(cleanSeat) && !this.lastPokerAllInSeats.has(cleanSeat);
        if (amt > prevAmt || newlyAllIn) {
          const anchor = this.resolveAnchorForSeatKey(cleanSeat, anchorsNow);
          const fallbackX = anchor ? anchor.eyeWorldPos[0] : 0;
          const fx = this.resolveMonitorGazeX(anchor?.playerId ?? cleanSeat, fallbackX);
          const fz = anchor ? anchor.eyeWorldPos[2] : cleanSeat === 'south' ? 0.42 : -0.35;
          this.partnerManager?.trackTableFocalPoint(fx, fz, newlyAllIn ? 1.65 : 1.30, {
            excludeSeatOrId: anchor?.playerId ?? cleanSeat,
            kind: newlyAllIn ? 'all_in' : 'raiser',
          });
          if (newlyAllIn && anchor?.playerId) {
            this.partnerManager?.triggerSeatMicroReaction(anchor.playerId, 'poker_all_in');
          }
        }
        this.lastPokerSeatBets.set(cleanSeat, amt);
      }
      if (state.lastChipLaunch && state.lastChipLaunch.seq !== this.lastChipLaunchGazeSeq) {
        this.lastChipLaunchGazeSeq = state.lastChipLaunch.seq;
        const evKey = state.lastChipLaunch.seatId || state.lastChipLaunch.compass || 'north';
        const anchor = this.resolveAnchorForSeatKey(evKey, anchorsNow);
        const fx = this.resolveMonitorGazeX(anchor?.playerId ?? evKey, anchor ? anchor.eyeWorldPos[0] : 0);
        const isAllInEv = state.lastChipLaunch.kind === 'all_in';
        this.partnerManager?.trackTableFocalPoint(fx, -0.10, isAllInEv ? 1.65 : 1.30, {
          excludeSeatOrId: anchor?.playerId ?? evKey,
          kind: isAllInEv ? 'all_in' : 'raiser',
        });
        if (isAllInEv && anchor?.playerId) {
          this.partnerManager?.triggerSeatMicroReaction(anchor.playerId, 'poker_all_in');
        }
      }
      this.lastPokerAllInSeats.clear();
      for (const s of allInNow) this.lastPokerAllInSeats.add(s);

      const muckedNow = new Set((state.muckedRivalSeats ?? []).map((s) => normalizePokerSeatKey(s)));
      for (const s of muckedNow) {
        if (!this.lastPokerMuckedSeats.has(s)) {
          const anchor = this.resolveAnchorForSeatKey(s, anchorsNow);
          if (anchor?.playerId) {
            this.partnerManager?.triggerSeatMicroReaction(anchor.playerId, 'poker_fold');
            const fx = this.resolveMonitorGazeX(anchor.playerId, anchor.eyeWorldPos[0]);
            this.partnerManager?.trackTableFocalPoint(fx, -0.06, 0.90, {
              excludeSeatOrId: anchor.playerId,
              kind: 'flying_card',
            });
          }
        }
      }
      if (state.lastFoldMuck && state.lastFoldMuck.seq !== this.lastFoldMuckGazeSeq) {
        this.lastFoldMuckGazeSeq = state.lastFoldMuck.seq;
        const evKey = state.lastFoldMuck.seatId || state.lastFoldMuck.compass || '';
        const anchor = evKey ? this.resolveAnchorForSeatKey(evKey, anchorsNow) : null;
        if (anchor?.playerId) {
          this.partnerManager?.triggerSeatMicroReaction(anchor.playerId, 'poker_fold');
        }
      }
      if (state.lastCheckSeat && state.lastCheckSeat.seq !== this.lastCheckSeatSeq) {
        this.lastCheckSeatSeq = state.lastCheckSeat.seq;
        const evKey = state.lastCheckSeat.seatId || state.lastCheckSeat.compass || '';
        if (evKey) {
          this.triggerRivalCheckTap(evKey);
        }
      }
      this.lastPokerMuckedSeats.clear();
      for (const s of muckedNow) this.lastPokerMuckedSeats.add(s);
    } else {
      this.lastPokerCommunityCount = 0;
      this.lastPokerSeatBets.clear();
      this.lastPokerAllInSeats.clear();
      this.lastPokerMuckedSeats.clear();
    }
    if (state?.mode === 'blackjack' && state.blackjackShoe?.dealerPeekingHoleCard) {
      this.partnerManager?.triggerDirectorAction('north', 'poker_peek', 1100);
    }
    // North Star Sweep 0: Sync empty-chair departed seats & highlighted matching hero cards
    if (state) {
      if (state.departedSeatKeys || state.departedPlayerIds) {
        const nextDeparted = new Set<string>();
        for (const k of state.departedSeatKeys ?? []) {
          if (k) nextDeparted.add(k.trim().toLowerCase());
        }
        for (const id of state.departedPlayerIds ?? []) {
          if (id) nextDeparted.add(id.trim().toLowerCase());
        }
        for (const k of nextDeparted) {
          this.departedSeatKeys.add(k);
        }
      }
      if (state.highlightMatchingCardIds) {
        this.setHighlightedHeroCardIds(state.highlightMatchingCardIds);
      }
    } else {
      this.departedSeatKeys.clear();
      this.highlightedHeroCardIds.clear();
    }
    if (modeChanged) {
      if (this.atlasComposer && this.cardPool) {
        void this.atlasComposer
          .ensureDeckAtlas(this.activeDeckId, {
            jumboIndex: this.jumboIndex,
            qualityTier: this.governor.getEffectiveTier(),
            customBackDataUrl: this.customBackUrl,
            equippedTrimId: this.equippedTrimId,
            fourColorSuits: this.fourColorSuits,
            squeezeFourCorner: false,
            preferCompactAtlas: this.isLobbyView,
          })
          .then((tex) => {
            if (!this.disposed && this.cardPool && this.atlasComposer) {
              this.cardPool.setAtlasTexture(tex, this.atlasComposer);
            }
          });
      }
      this.updateDesiredCameraPose();
      if (this.lastVisualState && !this.isLobbyView && this.cardPool && this.camera) {
        this.cardPool.setRivalFanModifiers(
          this.partnerManager?.getLiveRivalFanModifiers() ?? new Map(),
        );
        this.cardPool.setRivalFidgetStates(
          this.partnerManager?.getLiveRivalFidgetStates() ?? new Map(),
        );
        this.cardPool.syncVisualState(this.lastVisualState, this.camera);
      }
    }
  }

  public setAtmosphereMood(mood: DirectorAtmosphereMood): ResolvedAtmosphereMood {
    const merged: DirectorAtmosphereMood = {
      hearthFlare: mood.hearthFlare ?? this.targetAtmosphereMood.hearthFlare,
      rainIntensity: mood.rainIntensity ?? this.targetAtmosphereMood.rainIntensity,
      causticPulse: mood.causticPulse ?? this.targetAtmosphereMood.causticPulse,
      spotlightFocus: mood.spotlightFocus ?? this.targetAtmosphereMood.spotlightFocus,
      sunbeamWarmth: mood.sunbeamWarmth ?? this.targetAtmosphereMood.sunbeamWarmth,
      tensionVignette: mood.tensionVignette ?? this.targetAtmosphereMood.tensionVignette,
    };
    this.targetAtmosphereMood = clampAtmosphereMood(merged);
    if (typeof mood.durationMs === 'number' && Number.isFinite(mood.durationMs) && mood.durationMs > 0) {
      this.atmosphereMoodResetAtMs = performance.now() + Math.min(15000, Math.round(mood.durationMs));
    } else {
      this.atmosphereMoodResetAtMs = 0;
    }
    return { ...this.targetAtmosphereMood };
  }

  public resetAtmosphereMood(): ResolvedAtmosphereMood {
    this.targetAtmosphereMood = { ...DEFAULT_ATMOSPHERE_MOOD };
    this.atmosphereMoodResetAtMs = 0;
    return { ...this.targetAtmosphereMood };
  }

  private syncForegroundHandDip(): void {
    const w = Math.max(320, this.container?.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 1280));
    const h = Math.max(240, this.container?.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 800));
    const isPortrait = w / h < 0.85;
    const isDesktop = !isPortrait && h > 500;
    const isMobileLand = !isPortrait && h <= 500;
    const isEyesOverCardsPortrait =
      isPortrait &&
      this.directorShot.isDirectorOwned &&
      this.directorShot.activePreset === 'eyes_over_cards';
    const isRivalPanIsoPortrait =
      isPortrait &&
      this.directorShot.isDirectorOwned &&
      this.directorShot.activePreset === 'rival_pan_iso';
    // BUG-063: On 844x390 Mobile Landscape during rival ISO/pan/side cams on non-human turns, dip foreground hand -48px
    // so rival laid-down Books/Melds on Velvet/Park felt remain 100% unobstructed!
    const isMobileLandRivalIso =
      isMobileLand &&
      (!this.lastVisualState?.isHumanTurn || this.directorShot.activePreset === 'rival_pan_iso') &&
      this.directorShot.isDirectorOwned &&
      (this.directorShot.activePreset === 'rival_pan_iso' ||
        this.directorShot.activePreset === 'rail_left' ||
        this.directorShot.activePreset === 'rail_right' ||
        this.directorShot.activePreset === 'eyes_over_cards' ||
        this.directorShot.activePreset === 'side_duel_angle');
    const isDesktopDollyWithCenter =
      isDesktop &&
      (this.rivalTurnHandDipActive ||
        (this.directorShot.isDirectorOwned &&
          (this.directorShot.activePreset === 'eyes_over_cards' ||
            this.directorShot.activePreset === 'rival_pan_iso' ||
            this.directorShot.activePreset === 'whip_pan_chain')));
    const isOldMaidBlindPluck = Boolean(
      this.lastVisualState?.gameId === 'old_maid' &&
        this.lastVisualState.isHumanTurn &&
        this.lastVisualState.rivals.some((r) => Boolean(r.allowBlindSlotPick)),
    );
    const isOldMaidGame = this.lastVisualState?.gameId === 'old_maid';
    const dipPx = this.tableCamActive
      ? isPortrait
        ? -42
        : -34
      : isOldMaidBlindPluck
        ? isPortrait
          ? this.activeDualMonitorFeeds.length > 0
            ? -6
            : -14
          : h <= 500
            ? 0
            : -10
        : isOldMaidGame
          // Stage 12 Phase 1B [S12A-07 / CRITIC-S12-GFX-02]: Zero downward chop on 915x412 3P/4P Old Maid & gentle Portrait guard!
          ? isPortrait
            ? -4
            : h <= 500
              ? 0
              : -8
          : isMobileLandRivalIso
            ? -48
            : isRivalPanIsoPortrait
              ? -40
              : isEyesOverCardsPortrait
                ? -16
                : isDesktopDollyWithCenter
                  ? -54
                  : this.rivalTurnHandDipActive
                    ? isPortrait
                      ? -28
                      : -22
                    : 0;
    this.cardPool?.setForegroundHandDipPx(dipPx);
  }

  private syncDirectorSeatIsolation(): void {
    if (!this.partnerManager) return;
    const w = Math.max(320, this.container?.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 1280));
    const h = Math.max(240, this.container?.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 800));
    const aspect = w / h;
    const isPortrait = aspect < 0.85;
    const isNarrowNearSquareTablet = aspect >= 0.85 && aspect < 0.98;

    if (this.isLobbyView) {
      this.partnerManager.setLobbyMode(true);
      this.partnerManager.setDirectorSeatFilter({ isolate: null, hide: null, isolatePlayerId: null, hidePlayerIds: null });
      this.worldController?.setPortraitNorthChairOnly(false);
      this.worldController?.setIsolateChairCompass(null);
      this.cardPool?.setDirectorHiddenRivalIds(new Set());
      return;
    }
    this.partnerManager.setLobbyMode(false);

    // BUG-VS1-02B + BUG-VS2-07 FIX: When Dual Straight-On Rival TV Monitors (08/09) are mounted, hide the monitored rivals
    // AND empty background chairs from the Main 3D Pass so Cleo & Gus NEVER render twice AND zero empty velvet chairs sit behind monitors!
    const isSteepTvMainTable =
      this.directorShot.isDirectorOwned &&
      (this.directorShot.activePreset === 'overhead_felt_action' || this.directorShot.steepTableOnlyOverhead);
    if (!this.tableCamActive && !this.thumbDragActive && (this.activeDualMonitorFeeds.length > 0 || isSteepTvMainTable)) {
      const anchors = this.partnerManager.getDirectorSeatWorldAnchors();
      // Stage 13 [BUG-TESTER-50 + BUG-TESTER-81B]: Hide 100% of perimeter 3D standees & 3D rival hand fans on the Main Pass
      // immediately at t=0ms in [TV] monitor/overhead mode so 5x2=10 upright Hold'em hole cards NEVER form a center pyramid!
      const monitoredIds = new Set<string>(anchors.map((a) => a.playerId));
      if (this.lastVisualState) {
        for (const rv of this.lastVisualState.rivals) {
          monitoredIds.add(rv.playerId);
        }
      }
      for (const feed of this.activeDualMonitorFeeds) {
        const a = this.resolveAnchorForSeatKey(feed.seatOrId, anchors);
        if (a) monitoredIds.add(a.playerId);
      }
      if (monitoredIds.size > 0) {
        this.partnerManager.setDirectorSeatFilter({
          isolate: null,
          hide: null,
          isolatePlayerId: null,
          hidePlayerIds: monitoredIds,
        });
        this.worldController?.setPortraitNorthChairOnly(false);
        this.worldController?.setIsolateChairCompass('none');
        this.cardPool?.setDirectorHiddenRivalIds(this.partnerManager.getDirectorHiddenRivalIds());
        return;
      }
    }
    this.worldController?.setIsolateChairCompass(null);

    // DEFECT-LIVE-01 + q6_05 + BUG-Q15-01 FIX: On centered Portrait 4P Blackjack AND 4P/6P Poker (448x998 / 412x915),
    // isolate North rival & chair cleanly ONLY when the camera is genuinely centered on North!
    // Whenever a side rival is focused via Director head-turn glance (`gazePivotOnly` / `focusSeatOrId`), manual tap,
    // or active turn auto-focus (`west`/`east`), NEVER isolate North and erase the side rival the camera just turned to!
    const focusAnchorsNow = this.partnerManager.getDirectorSeatWorldAnchors();
    const directorFocusAnchor =
      this.directorShot.isDirectorOwned && this.directorShot.focusSeatOrId
        ? this.resolveAnchorForSeatKey(this.directorShot.focusSeatOrId, focusAnchorsNow)
        : null;
    const rawFocusKey = (this.directorShot.focusSeatOrId ?? '').trim().toLowerCase();
    const isDirectorFocusingSideSeat =
      this.directorShot.isDirectorOwned &&
      ((directorFocusAnchor !== null && directorFocusAnchor.compass !== 'north') ||
        rawFocusKey === 'west' ||
        rawFocusKey === 'east' ||
        rawFocusKey.includes('west') ||
        rawFocusKey.includes('east') ||
        (Boolean(this.directorShot.gazePivotOnly) && rawFocusKey !== '' && rawFocusKey !== 'north' && rawFocusKey !== 'south'));
    // [BUG-RM4-01 / Producer Circled Check #4] + [fr_06 BJ EMPTY-WALL FIX]:
    // On Portrait Poker/Blackjack, whenever the camera is centered on x = 0 (including `showdown_overhead` even when a side seat won,
    // `eyes_over_cards`/`iso_actor_0deg` aimed at North/null, `master_establishing`, `classic_seated`, or default centered seated view),
    // ALWAYS isolate North (`isolate: 'north'`) + `setPortraitNorthChairOnly(true)` so ZERO severed Sunny/Glimmer paws poke into Portrait edges!
    const isManualSideFocus =
      this.tableLayoutMode !== 'poker_6max' &&
      (this.manualFocusSeat === 'west' || this.manualFocusSeat === 'east');
    const isPortraitAutoSideSwing =
      isPortrait &&
      !this.directorShot.isDirectorOwned &&
      this.cameraMode === 'eye_level' &&
      (this.activeFocusSeat === 'west' || this.activeFocusSeat === 'east');
    const activeDirPreset = this.directorShot.isDirectorOwned ? this.directorShot.activePreset : null;
    const isCenteredX0PortraitPreset =
      activeDirPreset === 'showdown_overhead' ||
      activeDirPreset === 'overhead_felt_action' ||
      activeDirPreset === 'card_laydown_overhead' ||
      activeDirPreset === 'war_4th_card_split' ||
      activeDirPreset === 'chip_rail_macro' ||
      activeDirPreset === 'wsop_rail_holecam' ||
      activeDirPreset === 'master_establishing' ||
      activeDirPreset === 'room_establisher_brief' ||
      activeDirPreset === 'establishing' ||
      activeDirPreset === 'table_showcase_overhead' ||
      activeDirPreset === 'classic_seated' ||
      activeDirPreset === 'cross_table_cam' ||
      ((activeDirPreset === 'eyes_over_cards' || activeDirPreset === 'iso_actor_0deg' || activeDirPreset === 'calm_tell_closeup') && !isDirectorFocusingSideSeat);
    const isCenteredPortraitPb =
      isPortrait &&
      (this.activePokerBlackjackMode === 'blackjack' || this.activePokerBlackjackMode === 'poker') &&
      !this.thumbDragActive &&
      Math.abs(this.orbitYawRad) <= 0.04 &&
      !isManualSideFocus &&
      (isCenteredX0PortraitPreset ||
        (!isDirectorFocusingSideSeat &&
          !isPortraitAutoSideSwing &&
          (!this.directorShot.isDirectorOwned ||
            (activeDirPreset !== 'rival_pan_iso' &&
              activeDirPreset !== 'iso_actor_0deg' &&
              activeDirPreset !== 'calm_tell_closeup' &&
              activeDirPreset !== 'close_up_rival' &&
              activeDirPreset !== 'eyes_over_cards' &&
              activeDirPreset !== 'head_turn_pov' &&
              activeDirPreset !== 'rail_left' &&
              activeDirPreset !== 'rail_right' &&
              activeDirPreset !== 'side_duel_angle' &&
              activeDirPreset !== 'whip_pan_chain' &&
              activeDirPreset !== 'split_screen_duel'))));
    if (isCenteredPortraitPb) {
      // [Gameplay rmq10_c5_02 FIX] On Portrait Poker Showdown when a NON-NORTH rival (e.g. West Gus) won
      // and North folded (zero revealed Showdown cards at North), hide folded North so a folded bystander never photobombs the winner banner!
      const isNonNorthRivalShowdownWinner =
        activeDirPreset === 'showdown_overhead' &&
        directorFocusAnchor !== null &&
        directorFocusAnchor.compass !== 'north' &&
        this.activePokerBlackjackMode === 'poker';
      const northRevealedCards = this.lastPokerBlackjackState?.revealedRivalHoleCards?.north;
      const hideFoldedNorthShowdown =
        isNonNorthRivalShowdownWinner && (!northRevealedCards || northRevealedCards.length === 0);
      if (hideFoldedNorthShowdown) {
        const allIds = new Set(focusAnchorsNow.map((a) => a.playerId));
        this.partnerManager.setDirectorSeatFilter({ isolate: null, hide: null, isolatePlayerId: null, hidePlayerIds: allIds });
        this.worldController?.setPortraitNorthChairOnly(false);
        this.worldController?.setIsolateChairCompass('none');
      } else {
        this.partnerManager.setDirectorSeatFilter({ isolate: 'north', hide: null, isolatePlayerId: null, hidePlayerIds: null });
        this.worldController?.setPortraitNorthChairOnly(true);
      }
      this.cardPool?.setDirectorHiddenRivalIds(this.partnerManager.getDirectorHiddenRivalIds());
      return;
    }

    if (this.tableLayoutMode === 'poker_6max') {
      // Phase 2 Stage 2.0 cleanup: removed unreachable duplicate `isCenteredPortraitMaster` branch (already handled above
      // by `isCenteredPortraitPb`), keeping strict Portrait/Wide `iso_actor_0deg` / `rival_pan_iso` / `close_up_rival` pass-through!
      const isDirectorIsoOn6Max =
        !this.thumbDragActive &&
        Math.abs(this.orbitYawRad) <= 0.04 &&
        this.directorShot.isDirectorOwned &&
        (this.directorShot.activePreset === 'iso_actor_0deg' ||
          this.directorShot.activePreset === 'calm_tell_closeup' ||
          this.directorShot.activePreset === 'wsop_rail_holecam' ||
          (isPortrait &&
            (this.directorShot.activePreset === 'rival_pan_iso' ||
              this.directorShot.activePreset === 'close_up_rival')));
      if (!isDirectorIsoOn6Max) {
        this.worldController?.setPortraitNorthChairOnly(false);
        this.partnerManager.setDirectorSeatFilter({ isolate: null, hide: null, isolatePlayerId: null, hidePlayerIds: null });
        this.cardPool?.setDirectorHiddenRivalIds(this.partnerManager.getDirectorHiddenRivalIds());
        return;
      }
    }
    this.worldController?.setPortraitNorthChairOnly(false);

    // Whenever user is thumb-panning across the table, NEVER hide any seated rival so West <-> North <-> East stay 100% present!
    if (this.thumbDragActive || Math.abs(this.orbitYawRad) > 0.04) {
      this.partnerManager.setDirectorSeatFilter({ isolate: null, hide: null });
      this.cardPool?.setDirectorHiddenRivalIds(new Set());
      return;
    }

    if (this.directorShot.isDirectorOwned) {
      const preset = this.directorShot.activePreset;
      const focusKey = (this.directorShot.focusSeatOrId ?? '').trim().toLowerCase();
      const anchors = this.partnerManager.getDirectorSeatWorldAnchors();
      const matchedAnchor = focusKey
        ? anchors.find(
            (a) =>
              a.playerId.toLowerCase() === focusKey ||
              a.mascotId.toLowerCase() === focusKey ||
              a.compass === focusKey ||
              a.seat6Max === focusKey ||
              a.seat6Max === normalizePokerSeatKey(focusKey as PokerSeatKey),
          ) ?? null
        : null;
      const resolvedCompass: 'north' | 'west' | 'east' | null = matchedAnchor
        ? matchedAnchor.compass
        : focusKey === 'west' || focusKey.includes('west')
          ? 'west'
          : focusKey === 'east' || focusKey.includes('east')
            ? 'east'
            : focusKey === 'north' || focusKey.includes('north')
              ? 'north'
              : null;
      if (preset === 'split_screen_duel') {
        // Keep ALL rivals visible during Dual-Viewport Split-Screen (supports both rival_vs_felt AND rival_vs_rival face-offs!)
        this.partnerManager.setDirectorSeatFilter({ isolate: null, hide: null });
      } else if (
        preset === 'iso_actor_0deg' ||
        preset === 'calm_tell_closeup' ||
        preset === 'wsop_rail_holecam' ||
        preset === 'eyes_over_cards' ||
        preset === 'rival_pan_iso' ||
        preset === 'close_up_rival'
      ) {
        // Phase 2 Stage 2.0 Cam A (`iso_actor_0deg` / `calm_tell_closeup` / `wsop_rail_holecam`) + Portrait `rival_pan_iso` / `close_up_rival`:
        // Cleanly isolate ONLY the active rival & hide neighbor chairs across ALL viewports on `iso_actor_0deg`/`calm_tell_closeup`/`wsop_rail_holecam`
        // so zero neighboring arms/ears/cards photobomb a straight-on 0° TV Iso!
        if (
          matchedAnchor &&
          (preset === 'iso_actor_0deg' ||
            preset === 'calm_tell_closeup' ||
            preset === 'wsop_rail_holecam' ||
            (isPortrait && (preset === 'rival_pan_iso' || preset === 'close_up_rival')))
        ) {
          this.partnerManager.setDirectorSeatFilter({
            isolate: null,
            hide: null,
            isolatePlayerId: matchedAnchor.playerId,
            hidePlayerIds: null,
          });
          this.worldController?.setIsolateChairCompass(
            matchedAnchor.seat6Max === 'west_far' || matchedAnchor.seat6Max === 'east_far'
              ? 'none'
              : matchedAnchor.compass,
          );
        } else if (isPortrait || isNarrowNearSquareTablet) {
          if (resolvedCompass === 'east') {
            this.partnerManager.setDirectorSeatFilter({ isolate: null, hide: 'west' });
          } else if (resolvedCompass === 'west') {
            this.partnerManager.setDirectorSeatFilter({ isolate: null, hide: 'east' });
          } else if (isNarrowNearSquareTablet) {
            this.partnerManager.setDirectorSeatFilter({ isolate: 'north', hide: null });
          } else {
            this.partnerManager.setDirectorSeatFilter({ isolate: null, hide: null });
          }
        } else {
          this.partnerManager.setDirectorSeatFilter({ isolate: null, hide: null });
        }
      } else if (preset === 'whip_pan_chain') {
        if (isPortrait || isNarrowNearSquareTablet) {
          const hideSeat: 'west' | 'east' | null =
            resolvedCompass === 'west' ? 'east' : resolvedCompass === 'east' ? 'west' : null;
          this.partnerManager.setDirectorSeatFilter(
            hideSeat
              ? { isolate: null, hide: hideSeat }
              : isNarrowNearSquareTablet
                ? { isolate: 'north', hide: null }
                : { isolate: null, hide: null },
          );
        } else {
          this.partnerManager.setDirectorSeatFilter({ isolate: null, hide: null });
        }
      } else if (preset === 'establishing' || preset === 'cold_open' || preset === 'table_cam' || preset === 'showdown_overhead') {
        const isCompletedPortraitShowdown =
          isPortrait &&
          !this.tableCamActive &&
          (preset === 'showdown_overhead' || preset === 'table_cam') &&
          Boolean(
            this.lastVisualState &&
              (this.lastVisualState.phase === 'hand_over' || this.lastVisualState.phase === 'match_over'),
          );
        // BUG-033 / BUG-036 / Step 3 Tablet: In Portrait Showdowns OR centered near-square Tablet (aspect 0.85..0.98),
        // isolate North rival cleanly so off-screen West/East claws/paws NEVER poke awkwardly into screen borders!
        if (isCompletedPortraitShowdown || (isNarrowNearSquareTablet && !this.tableCamActive && preset !== 'table_cam')) {
          this.partnerManager.setDirectorSeatFilter({ isolate: 'north', hide: null });
        } else {
          this.partnerManager.setDirectorSeatFilter({ isolate: null, hide: null });
        }
      } else if ((isPortrait || isNarrowNearSquareTablet) && preset === 'dramatic_low') {
        if (resolvedCompass === 'east') {
          this.partnerManager.setDirectorSeatFilter({ isolate: null, hide: 'west' });
        } else if (resolvedCompass === 'west') {
          this.partnerManager.setDirectorSeatFilter({ isolate: null, hide: 'east' });
        } else if (isNarrowNearSquareTablet) {
          this.partnerManager.setDirectorSeatFilter({ isolate: 'north', hide: null });
        } else {
          this.partnerManager.setDirectorSeatFilter({ isolate: null, hide: null });
        }
      } else if (isNarrowNearSquareTablet) {
        this.partnerManager.setDirectorSeatFilter({ isolate: 'north', hide: null });
      } else {
        this.partnerManager.setDirectorSeatFilter({ isolate: null, hide: null });
      }
      this.cardPool?.setDirectorHiddenRivalIds(this.partnerManager.getDirectorHiddenRivalIds());
      return;
    }

    // Active TV Portrait Choreography (non-Director-owned gameplay turns):
    // NEVER pop Cleo (East) or Hector (West) off a visible chair when focus returns to North/South!
    // Only hide the opposite off-screen side seat when actively panned onto West or East AND the camera has already cleared that flank!
    const rivalsList = this.lastVisualState?.rivals ?? [];
    const isCompletedPortraitShowdown =
      isPortrait &&
      !this.tableCamActive &&
      Boolean(
        this.lastVisualState &&
          (this.lastVisualState.phase === 'hand_over' || this.lastVisualState.phase === 'match_over'),
      );
    if (isCompletedPortraitShowdown) {
      this.partnerManager.setDirectorSeatFilter({ isolate: 'north', hide: null });
    } else if (isNarrowNearSquareTablet && rivalsList.length >= 2 && this.cameraMode !== 'topdown') {
      // Step 3 Tablet (768x860, aspect 0.85..0.98): isolate North on centered shots so ZERO disembodied side-rival paws
      // poke into the far left/right borders; reveal West/East seamlessly the moment they take focus or user thumb-drags!
      if (this.activeFocusSeat === 'west') {
        this.partnerManager.setDirectorSeatFilter({ isolate: null, hide: 'east' });
      } else if (this.activeFocusSeat === 'east') {
        this.partnerManager.setDirectorSeatFilter({ isolate: null, hide: 'west' });
      } else {
        this.partnerManager.setDirectorSeatFilter({ isolate: 'north', hide: null });
      }
    } else if (isPortrait && rivalsList.length >= 2 && this.cameraMode !== 'topdown') {
      if (this.activeFocusSeat === 'west' && this.currentCamTarget.x <= 0.04) {
        this.partnerManager.setDirectorSeatFilter({ isolate: null, hide: 'east' });
      } else if (this.activeFocusSeat === 'east' && this.currentCamTarget.x >= -0.04) {
        this.partnerManager.setDirectorSeatFilter({ isolate: null, hide: 'west' });
      } else {
        this.partnerManager.setDirectorSeatFilter({ isolate: null, hide: null });
      }
    } else {
      this.partnerManager.setDirectorSeatFilter({ isolate: null, hide: null });
    }
    this.cardPool?.setDirectorHiddenRivalIds(this.partnerManager.getDirectorHiddenRivalIds());
  }

  private syncOverheadPitchFeatherFromCamera(): void {
    // Fade/flatten rival plates strictly above 58 deg -> 1.0 (0% alpha) by 62 deg so topdown (>= 62 deg) & Table-Cam
    // render pure tabletop overview with ZERO decapitated edge torsos!
    const horiz = Math.max(
      0.001,
      Math.hypot(
        this.currentCamPos.x - this.currentCamTarget.x,
        this.currentCamPos.z - this.currentCamTarget.z,
      ),
    );
    const pitchDeg = THREE.MathUtils.radToDeg(
      Math.atan2(this.currentCamPos.y - this.currentCamTarget.y, horiz),
    );
    const isHandOverPhase =
      this.lastVisualState?.phase === 'hand_over' || this.lastVisualState?.phase === 'match_over';
    const vwBj = Math.max(320, this.container?.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 1280));
    const vhBj = Math.max(240, this.container?.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 800));
    const isPortraitViewportNow = vwBj / vhBj < 0.85;
    // Stage 5 C5 (`[DEFECT-C4-01]` `03_bj_velvet_overhead` vanished Hector FIX):
    // Portrait Blackjack `overhead_felt_action` is straight-on 0° eye-level (`0, 0.72, 1.04`) — NEVER vanish the Dealer on Portrait BJ!
    const isBjSteepOverhead = Boolean(
      !isHandOverPhase &&
        !isPortraitViewportNow &&
        this.activePokerBlackjackMode === 'blackjack' &&
        this.directorShot.isDirectorOwned &&
        (this.directorShot.activePreset === 'overhead_felt_action' || this.directorShot.steepTableOnlyOverhead),
    );
    // Stage 9 Auditor Catch (`pk2p_showdown.png` headless Hector torso in top 20% on 2P Hold'em Showdown):
    // NEVER allow `isCompletedShowdownKeepRival` to keep a decapitated torso visible on steep Poker overhead presets!
    const isPokerSteepOverhead = Boolean(
      this.activePokerBlackjackMode === 'poker' &&
        this.directorShot.isDirectorOwned &&
        (this.directorShot.activePreset === 'card_laydown_overhead' ||
          this.directorShot.activePreset === 'overhead_felt_action' ||
          this.directorShot.activePreset === 'macro_card_reveal_cam' ||
          this.directorShot.steepTableOnlyOverhead ||
          (isPortraitViewportNow && this.directorShot.activePreset === 'showdown_overhead') ||
          pitchDeg >= 52.0),
    );
    const isCompletedShowdownKeepRival = Boolean(
      (isHandOverPhase && !this.tableCamActive && !isBjSteepOverhead && !isPokerSteepOverhead) ||
        this.lastVisualState?.gameId === 'classic_war' ||
        (this.activePokerBlackjackMode === 'blackjack' && !this.tableCamActive && !isBjSteepOverhead),
    );
    const isSteepTableOnlyOverhead = Boolean(
      this.directorShot.isDirectorOwned &&
        (this.directorShot.activePreset === 'overhead_felt_action' ||
          this.directorShot.activePreset === 'card_laydown_overhead' ||
          this.directorShot.activePreset === 'macro_card_reveal_cam' ||
          this.directorShot.steepTableOnlyOverhead ||
          isPokerSteepOverhead) &&
        !isCompletedShowdownKeepRival,
    );
    const isMacroReveal =
      this.directorShot.isDirectorOwned &&
      (this.directorShot.activePreset === 'macro_card_reveal_cam' ||
        this.directorShot.activePreset === 'card_laydown_overhead');
    const isDirectSingleRivalShot =
      this.directorShot.isDirectorOwned &&
      this.activeDualMonitorFeeds.length === 0 &&
      (this.directorShot.activePreset === 'iso_actor_0deg' ||
        this.directorShot.activePreset === 'calm_tell_closeup' ||
        this.directorShot.activePreset === 'close_up_rival' ||
        this.directorShot.activePreset === 'wsop_rail_holecam' ||
        this.directorShot.activePreset === 'rival_pan_iso' ||
        this.directorShot.activePreset === 'eyes_over_cards');
    const hasMountedMultiMonitors =
      this.activeDualMonitorFeeds.length >= 1 && !this.tableCamActive && !this.thumbDragActive;
    // Producer 2:02 PM Zero Side-View Hard Law: Outside opt-in `Table View` (`seated`), NEVER leak oblique side-chair
    // cutouts during TV Broadcast (`eye_level`) on 3P/4P/6-Max overhead/cold-open/establisher/Book-Slam/Showdown beats!
    const isTvBroadcastMultiRivalNoSideView = Boolean(
      !this.isLobbyView &&
        this.cameraMode === 'eye_level' &&
        !this.tableCamActive &&
        !this.thumbDragActive &&
        (this.lastVisualState?.rivals.length ?? 0) >= 2 &&
        this.directorShot.isDirectorOwned &&
        (this.directorShot.activePreset === 'overhead_felt_action' ||
          this.directorShot.activePreset === 'card_laydown_overhead' ||
          this.directorShot.activePreset === 'showdown_overhead' ||
          this.directorShot.activePreset === 'table_rail_pot_cam' ||
          this.directorShot.activePreset === 'chip_rail_macro' ||
          this.directorShot.activePreset === 'cold_open' ||
          this.directorShot.activePreset === 'room_establisher_brief'),
    );
    const feather =
      hasMountedMultiMonitors || isSteepTableOnlyOverhead || isMacroReveal || isPokerSteepOverhead || isTvBroadcastMultiRivalNoSideView
        ? 1.0
        : isDirectSingleRivalShot
          ? 0.0
          : pitchDeg > OVERHEAD_PITCH_FEATHER_START_DEG
            ? THREE.MathUtils.clamp((pitchDeg - OVERHEAD_PITCH_FEATHER_START_DEG) / 4.0, 0, 1)
            : 0;
    // Stage 5 C4 + Stage 9 (`pk2p_showdown.png` + Producer Zero Side-View Law):
    // - Mounted Studio Monitors, steep Poker Showdown overheads & TV Broadcast multi-rival non-single shots ALWAYS force effectiveFeather = 1.0!
    // - Direct 0° single-rival shots ALWAYS force effectiveFeather = 0.0 (zero semi-transparent double-paw ghosts!).
    const effectiveFeather =
      hasMountedMultiMonitors || isMacroReveal || isPokerSteepOverhead || isTvBroadcastMultiRivalNoSideView
        ? 1.0
        : isDirectSingleRivalShot || isCompletedShowdownKeepRival
          ? 0
          : feather;
    this.lastOverheadPitchFeather = effectiveFeather;
    this.partnerManager?.setOverheadPitchFeather(effectiveFeather);
    // When rivals feather out cleanly on pure user Table-Cam overhead (>= 62 deg), hide 3D chairs AND ghost rival fans cleanly!
    this.worldController?.setOverheadChairHide(effectiveFeather >= 0.65);
    this.cardPool?.setTableCamOverheadFlatten(effectiveFeather);
  }

  private applyCameraViewOffsetPx(offsetPx: number, w: number, h: number): void {
    if (!this.camera) return;
    if (Math.abs(offsetPx) < 0.05) {
      this.camera.clearViewOffset();
      this.appliedViewOffsetPx = 0;
    } else {
      this.camera.setViewOffset(w, h, 0, offsetPx, w, h);
      this.appliedViewOffsetPx = offsetPx;
    }
    this.lastAppliedViewportW = w;
    this.lastAppliedViewportH = h;
  }

  private snapCurrentCameraToDesired(): void {
    this.currentBaseCamPos.copy(this.desiredBaseCamPos);
    this.currentBaseCamTarget.copy(this.desiredBaseCamTarget);
    this.currentFocusTargetOffset.copy(this.desiredFocusTargetOffset);
    this.currentTotalYawRad = this.desiredTotalYawRad;
    this.currentCamPos.copy(this.desiredCamPose.position);
    this.currentCamTarget.copy(this.desiredCamPose.target);
    this.currentCamFov = this.desiredCamPose.fov;
    this.currentViewOffsetPx = this.desiredCamPose.viewOffsetPx;
    this.velCamPos.set(0, 0, 0);
    this.velCamTarget.set(0, 0, 0);
    this.velCamFov = 0;
    this.velViewOffsetPx = 0;
    if (this.camera) {
      const w = Math.max(320, this.container?.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 1280));
      const h = Math.max(240, this.container?.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 800));
      this.camera.aspect = w / h;
      this.camera.fov = this.currentCamFov;
      this.applyCameraViewOffsetPx(this.currentViewOffsetPx, w, h);
      this.camera.position.copy(this.currentCamPos);
      this.camera.lookAt(this.currentCamTarget);
      this.camera.updateProjectionMatrix();
      this.camera.updateMatrixWorld(true);
    }
    this.syncOverheadPitchFeatherFromCamera();
  }

  public setSteadicamEnabled(enabled: boolean): void {
    this.steadicamEnabled = Boolean(enabled);
  }

  /**
   * Living Broadcast Decision-Beat Lens API (accepts either a `DecisionBeatLensSpec | null` object from `src/main.ts`
   * OR positional `(fovDeltaDeg, hoverYawRad, breathingScale)` arguments). Smoothly drives non-accumulating FOV tightening,
   * Old Maid hover yaw steering, Steadicam breathing modulation, and warm table-pool spotlight focus across ALL shots,
   * automatically yielding during Table-Cam, Top-Down, Classic Seated, Steady mode, Lobby, and thumb camera drags!
   */
  public setDecisionBeatLensOffset(
    specOrFovDeltaDeg: DecisionBeatLensSpec | number | null,
    hoverYawRad?: number,
    breathingScale?: number,
  ): void {
    if (specOrFovDeltaDeg === null || specOrFovDeltaDeg === undefined) {
      this.targetDecisionFovDeltaDeg = 0;
      this.targetDecisionHoverYawRad = 0;
      this.targetDecisionBreathingScale = 1.0;
      this.targetDecisionHeat01 = 0;
      return;
    }
    if (typeof specOrFovDeltaDeg === 'number') {
      const fovD = Number.isFinite(specOrFovDeltaDeg) ? specOrFovDeltaDeg : 0;
      const yawR = typeof hoverYawRad === 'number' && Number.isFinite(hoverYawRad) ? hoverYawRad : 0;
      const bScale =
        typeof breathingScale === 'number' && Number.isFinite(breathingScale)
          ? breathingScale
          : 1.0;
      this.targetDecisionFovDeltaDeg = THREE.MathUtils.clamp(fovD, -3.6, 1.2);
      this.targetDecisionHoverYawRad = THREE.MathUtils.clamp(yawR, -0.085, 0.085);
      this.targetDecisionBreathingScale = THREE.MathUtils.clamp(bScale, 0.5, 1.55);
      this.targetDecisionHeat01 = THREE.MathUtils.clamp(Math.abs(fovD) / 3.2, 0, 1);
      return;
    }
    const fovD =
      typeof specOrFovDeltaDeg.fovDeltaDeg === 'number' && Number.isFinite(specOrFovDeltaDeg.fovDeltaDeg)
        ? specOrFovDeltaDeg.fovDeltaDeg
        : 0;
    const yawR =
      typeof specOrFovDeltaDeg.hoverYawRad === 'number' && Number.isFinite(specOrFovDeltaDeg.hoverYawRad)
        ? specOrFovDeltaDeg.hoverYawRad
        : 0;
    const bScale =
      typeof specOrFovDeltaDeg.breathingScale === 'number' &&
      Number.isFinite(specOrFovDeltaDeg.breathingScale)
        ? specOrFovDeltaDeg.breathingScale
        : 1.0;
    const heat =
      typeof specOrFovDeltaDeg.heatIntensity01 === 'number' &&
      Number.isFinite(specOrFovDeltaDeg.heatIntensity01)
        ? specOrFovDeltaDeg.heatIntensity01
        : Math.abs(fovD) / 3.2;
    this.targetDecisionFovDeltaDeg = THREE.MathUtils.clamp(fovD, -3.6, 1.2);
    this.targetDecisionHoverYawRad = THREE.MathUtils.clamp(yawR, -0.085, 0.085);
    this.targetDecisionBreathingScale = THREE.MathUtils.clamp(bScale, 0.5, 1.55);
    this.targetDecisionHeat01 = THREE.MathUtils.clamp(heat, 0, 1);
  }

  public getDecisionBeatLensState(): {
    fovDeltaDeg: number;
    hoverYawRad: number;
    breathingScale: number;
    heatIntensity01: number;
  } {
    return {
      fovDeltaDeg: this.curDecisionFovDeltaDeg,
      hoverYawRad: this.curDecisionHoverYawRad,
      breathingScale: this.curDecisionBreathingScale,
      heatIntensity01: this.curDecisionHeat01,
    };
  }

  public setTableCamActive(active: boolean, locked = false, blendMs = 240): void {
    const nextActive = Boolean(active);
    const nextLocked = nextActive ? Boolean(locked) : false;
    const safeBlend = Math.max(0, Math.min(3000, Math.round(Number.isFinite(blendMs) ? blendMs : 240)));
    this.tableCamActive = nextActive;
    this.tableCamLocked = nextLocked;
    if (nextActive) {
      if (this.coldOpenState) {
        this.cancelVenueColdOpen();
      }
      this.setDirectorShot({ preset: 'table_cam', blendMs: safeBlend });
      this.tableCamActive = true;
      this.tableCamLocked = nextLocked;
      this.setFeltTacticalBloom(true);
      this.syncForegroundHandDip();
    } else {
      this.setFeltTacticalBloom(false);
      this.syncForegroundHandDip();
      if (this.directorShot.isDirectorOwned && this.directorShot.activePreset === 'table_cam') {
        this.releaseDirectorCamera(safeBlend);
      } else {
        this.syncOverheadPitchFeatherFromCamera();
      }
    }
  }

  public isTableCamActive(): boolean {
    return this.tableCamActive;
  }

  public isTableCamLocked(): boolean {
    return this.tableCamLocked;
  }

  public setFeltTacticalBloom(active: boolean): void {
    this.worldController?.setFeltTacticalBloom(Boolean(active));
  }

  public triggerCameraMicroJolt(px = 4, ms = 110): void {
    const amp = Number.isFinite(px) ? Math.max(0, Math.min(24, px)) : 4;
    const dur = Number.isFinite(ms) ? Math.max(30, Math.min(500, ms)) : 110;
    if (amp <= 0) {
      this.cameraMicroJolt = null;
      return;
    }
    this.microJoltSeq += 1;
    this.cameraMicroJolt = {
      startedAtMs: performance.now(),
      durationMs: dur,
      amplitudePx: amp,
      sign: this.microJoltSeq % 2 === 0 ? 1 : -1,
    };
  }

  public triggerVenueColdOpen(worldId?: WorldId, onComplete?: () => void): void {
    if (this.coldOpenState) {
      this.cancelVenueColdOpen();
    }
    const w = Math.max(320, this.container?.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 1280));
    const h = Math.max(240, this.container?.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 800));
    const hasSideRivals = Boolean(!this.isLobbyView && this.lastVisualState && this.lastVisualState.rivals.length >= 2);
    const endPose = solveCameraPose(
      this.layoutMode,
      this.cameraMode,
      false,
      w,
      h,
      this.isLobbyView,
      this.tableLayoutMode,
      hasSideRivals,
      this.activePokerBlackjackMode,
      this.lastVisualState?.rivals.length ?? 0,
    );
    const track = solveVenueColdOpenTrack(worldId ?? this.activeWorldId, w, h, endPose);
    this.tableCamActive = false;
    this.tableCamLocked = false;
    this.setFeltTacticalBloom(false);
    this.syncForegroundHandDip();
    this.coldOpenState = {
      track,
      startedAtMs: performance.now(),
      onComplete,
    };
    this.directorHasCustomYaw = false;
    this.directorHasCustomPitch = false;
    this.directorHasCustomZoom = false;
    this.directorFovOverride = null;
    this.directorBlendMs = 0;
    this.directorShot = {
      activePreset: 'cold_open',
      isDirectorOwned: true,
      focusSeatOrId: null,
      yawOffsetRad: 0,
      pitchOffsetRad: 0,
      zoomFactor: 1.0,
      fov: track.startFov,
      holdUntilMs: 0,
    };
    this.desiredBaseCamPos.copy(track.startPosition);
    this.desiredBaseCamTarget.copy(track.startTarget);
    this.desiredFocusTargetOffset.set(0, 0, 0);
    this.desiredTotalYawRad = 0;
    this.desiredOrbitPitchRad = 0;
    this.desiredZoomFactor = 1.0;
    this.desiredCamPose = {
      fov: track.startFov,
      position: track.startPosition.clone(),
      target: track.startTarget.clone(),
      viewOffsetPx: 0,
    };
    this.snapCurrentCameraToDesired();
    this.syncDirectorHumanHandVisibility();
  }

  public cancelVenueColdOpen(): void {
    if (!this.coldOpenState) return;
    const cb = this.coldOpenState.onComplete;
    this.coldOpenState = null;
    if (this.directorShot.isDirectorOwned && this.directorShot.activePreset === 'cold_open') {
      this.releaseDirectorCamera(180);
    }
    cb?.();
  }

  public setRivalTurnHandDip(active: boolean): void {
    this.rivalTurnHandDipActive = Boolean(active);
    this.syncForegroundHandDip();
  }

  public setRivalThinkingFidget(
    seatOrId: string,
    intensity01: number,
    falsePull = false,
  ): boolean {
    const ok = this.partnerManager?.setRivalThinkingFidget(seatOrId, intensity01, falsePull) ?? false;
    if (this.partnerManager && this.cardPool) {
      this.cardPool.setRivalFidgetStates(this.partnerManager.getLiveRivalFidgetStates());
      if (this.lastVisualState && !this.isLobbyView && this.camera) {
        this.cardPool.syncVisualState(this.lastVisualState, this.camera);
      }
    }
    return ok;
  }

  public setRivalThinkingState(
    seatOrId: string,
    phase: RivalThinkingPhase,
    opts?: { falsePull?: boolean; candidateSlot?: number },
  ): boolean {
    const ok = this.partnerManager?.setRivalThinkingState(seatOrId, phase, opts) ?? false;
    if (this.partnerManager && this.cardPool) {
      this.cardPool.setRivalFidgetStates(this.partnerManager.getLiveRivalFidgetStates());
      if (this.lastVisualState && !this.isLobbyView && this.camera) {
        this.cardPool.syncVisualState(this.lastVisualState, this.camera);
      }
    }
    return ok;
  }

  public setRivalThinkingPhase(seatOrId: string, phase: RivalThinkingPhase): boolean {
    const rival = this.lastVisualState?.rivals.find(
      (r) =>
        r.playerId === seatOrId ||
        r.mascotId === seatOrId ||
        (r.seatCompass ?? r.compass) === seatOrId,
    );
    return this.setRivalThinkingState(seatOrId, phase, {
      falsePull: Boolean(phase === 'considering_card' && rival?.isDeliberatingHeavy),
    });
  }

  public setBystanderWatchTarget(target: BystanderWatchTarget | null): void {
    this.partnerManager?.setBystanderWatchTarget(target);
  }

  /**
   * Subtle seated glance-down breath (+5.8 deg pitch / +6.5cm subtle lean over ~420ms) following YOUR card
   * as it lands cleanly on the felt, then easing organically back to eye-level with zero foreground hand jump!
   */
  public triggerPlayerLaydownFollow(durationMs = 420): void {
    if (this.isLobbyView || this.tableCamActive) return;
    const cleanMs = THREE.MathUtils.clamp(Number.isFinite(durationMs) ? durationMs : 420, 220, 750);
    this.playerLaydownFollow = {
      startedAtMs: performance.now(),
      durationMs: cleanMs,
    };
  }

  /**
   * [BUG-RM2-07A] 1:1 Head-Turn POV Yaw Clamp Contract synced with Broadcast (7e20b448):
   * - Portrait 2P (1 rival): +-0.30 rad (+-17.2 deg) — keeps Gus & Nautilus window framed, zero bare-wall smear!
   * - Portrait 3P-6P (2+ rivals): +-0.44 rad (+-25.2 deg) — glances cleanly to West/East without over-rotating past flanks!
   * - Wide (Landscape/Desktop) 2P: +-0.38 rad (+-21.8 deg); 3P-6P: +-0.48 rad (+-27.5 deg).
   */
  private resolveHeadTurnMaxYawRad(): number {
    const vw = Math.max(320, this.container?.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 390));
    const vh = Math.max(240, this.container?.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 844));
    const isPortrait = vw / vh < 0.85;
    const rivalCount = this.lastVisualState?.rivals?.length ?? 1;
    if (isPortrait) {
      return rivalCount <= 1 ? 0.16 : 0.44;
    }
    return rivalCount <= 1 ? 0.38 : 0.48;
  }

  /**
   * Mobile-first Direct Thumb-Drag Camera Look & Lean-Over Overhead:
   * - Horizontal `dxPx`: smoothly turns seated head across West <-> North <-> East (clamped naturally to +-26 deg = +-0.4538 rad).
   * - Vertical `dyPx`: smoothly leans forward & up from seated Broadcast (~38 deg) toward 64 deg Overhead Table-Cam!
   */
  public applyThumbCameraDrag(dxPx: number, dyPx: number): void {
    if (this.isLobbyView || !this.container) return;
    const vw = Math.max(320, this.container.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 390));
    const vh = Math.max(240, this.container.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 844));
    this.thumbDragActive = true;
    this.manualOrbitHoldUntilMs = performance.now() + 2400;

    // Release active Director shot smoothly when player grabs camera directly (unless un-latching Table-Cam)
    if (this.directorShot.isDirectorOwned && !this.tableCamActive) {
      this.directorShot.isDirectorOwned = false;
      this.directorShot.activePreset = null;
      this.directorShot.holdUntilMs = 0;
      this.directorFovOverride = null;
      this.syncDirectorHumanHandVisibility();
    }

    const isHeadTurnPovMode =
      this.cameraMode === 'head_turn_pov' ||
      (this.directorShot.isDirectorOwned &&
        (this.directorShot.activePreset === 'head_turn_pov' || Boolean(this.directorShot.fixedEyeHeadTurn)));
    // [BUG-RM2-07A] 1:1 viewport/seat-aware Head-Turn POV yaw clamp matching Broadcast (0.30/0.44 Portrait, 0.38/0.48 Wide)
    const SEATED_MAX_YAW_RAD = isHeadTurnPovMode ? this.resolveHeadTurnMaxYawRad() : THREE.MathUtils.degToRad(26);
    const deltaYaw = -(dxPx / vw) * (isHeadTurnPovMode ? 1.55 : 1.18);
    const nextYaw = THREE.MathUtils.clamp(this.orbitYawRad + deltaYaw, -SEATED_MAX_YAW_RAD, SEATED_MAX_YAW_RAD);
    this.orbitYawRad = nextYaw;

    if (isHeadTurnPovMode) {
      // Natural Head-Turn POV: vertical drag gently nods your head up/down in place (-18..+12 deg) — ZERO clunky camera crane lift!
      const deltaPitch = (dyPx / Math.max(180, vh * 0.55)) * 0.45;
      this.orbitPitchRad = THREE.MathUtils.clamp(
        this.orbitPitchRad + deltaPitch,
        THREE.MathUtils.degToRad(-18),
        THREE.MathUtils.degToRad(12),
      );
      this.thumbLeanOverhead01 = 0;
      this.syncDirectorSeatIsolation();
      this.updateDesiredCameraPose();
      return;
    }

    // Vertical pull: dragging down (dyPx > 0) leans forward & up into 64 deg Overhead; dragging up (dyPx < 0) eases back down!
    const baseLean = this.tableCamActive ? 1.0 : this.thumbLeanOverhead01;
    const deltaLean = dyPx / Math.max(180, vh * 0.34);
    const nextLean = THREE.MathUtils.clamp(baseLean + deltaLean, 0, 1);
    this.thumbLeanOverhead01 = nextLean;
    if (this.tableCamActive && nextLean < 0.72) {
      this.tableCamActive = false;
      this.tableCamLocked = false;
      this.directorShot.isDirectorOwned = false;
      this.directorShot.activePreset = null;
      this.setFeltTacticalBloom(false);
    }
    this.cardPool?.setTableCamOverheadFlatten(nextLean);
    this.syncDirectorSeatIsolation();
    this.updateDesiredCameraPose();
  }

  /**
   * Releases thumb-drag camera with silky spring-damped inertia:
   * - Vertical lean >= 65% (or downward flick >= 420 px/s while >= 35%) latches cleanly into Overhead Table-Cam.
   * - Upward flick while latched in Overhead smoothly releases back to seated Broadcast.
   * - Horizontal glance holds briefly (~1.8s) with gentle coast inertia, then eases smoothly back to center!
   */
  public releaseThumbCameraDrag(velXPxPerSec = 0, velYPxPerSec = 0): void {
    this.thumbDragActive = false;
    const vw = Math.max(320, this.container?.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 390));
    const isHeadTurnPovMode =
      this.cameraMode === 'head_turn_pov' ||
      (this.directorShot.isDirectorOwned &&
        (this.directorShot.activePreset === 'head_turn_pov' || Boolean(this.directorShot.fixedEyeHeadTurn)));
    const SEATED_MAX_YAW_RAD = isHeadTurnPovMode ? this.resolveHeadTurnMaxYawRad() : THREE.MathUtils.degToRad(26);

    // Subtle horizontal coast inertia clamped within +-33.2 deg (Head-Turn POV) or +-26 deg
    if (Number.isFinite(velXPxPerSec) && Math.abs(velXPxPerSec) > 40) {
      const coastYaw = -(velXPxPerSec * 0.085 / vw) * (isHeadTurnPovMode ? 1.40 : 1.15);
      this.orbitYawRad = THREE.MathUtils.clamp(this.orbitYawRad + coastYaw, -SEATED_MAX_YAW_RAD, SEATED_MAX_YAW_RAD);
    }
    if (isHeadTurnPovMode) {
      this.thumbLeanOverhead01 = 0;
      this.manualOrbitHoldUntilMs = performance.now() + 2600;
      this.updateDesiredCameraPose();
      return;
    }

    const wantLatchOverhead =
      this.thumbLeanOverhead01 >= 0.65 ||
      (this.thumbLeanOverhead01 >= 0.35 && velYPxPerSec >= 420);
    const wantUnlatchOverhead =
      this.tableCamActive && (this.thumbLeanOverhead01 < 0.65 || velYPxPerSec <= -380);

    if (wantLatchOverhead && !wantUnlatchOverhead) {
      this.thumbLeanOverhead01 = 0;
      this.orbitYawRad = 0;
      this.orbitPitchRad = 0;
      this.manualOrbitHoldUntilMs = 0;
      this.setTableCamActive(true, true, 340);
      return;
    }

    if (wantUnlatchOverhead) {
      this.thumbLeanOverhead01 = 0;
      this.orbitYawRad = 0;
      this.orbitPitchRad = 0;
      this.manualOrbitHoldUntilMs = 0;
      this.setTableCamActive(false, false, 480);
      return;
    }

    // Spring lean smoothly back to seated Broadcast; hold horizontal glance for ~1.8s then ease smoothly back!
    this.thumbLeanOverhead01 = 0;
    this.orbitPitchRad = 0;
    this.cardPool?.setTableCamOverheadFlatten(0);
    this.manualOrbitHoldUntilMs = Math.abs(this.orbitYawRad) > 0.03 ? performance.now() + 1800 : 0;
    this.syncDirectorSeatIsolation();
    this.updateDesiredCameraPose();
  }

  public triggerBystanderReaction(
    seatOrId: string,
    expr: DirectorExpressionKey,
    delayMs = 0,
    durationMs = 950,
  ): boolean {
    return this.partnerManager?.triggerBystanderReaction(seatOrId, expr, delayMs, durationMs) ?? false;
  }

  public triggerTabletopSlamImpulse(intensity01: number): void {
    const isCrimson = this.crimsonSpotlightStingUntilMs > performance.now();
    this.worldController?.triggerTabletopSlamImpulse(
      intensity01,
      [0, 0],
      isCrimson ? [1.95, 0.24, 0.30] : [1.55, 1.18, 0.56],
    );
  }

  public setPileSplayInspect(stackId: string | null): void {
    this.cardPool?.setPileSplayInspect(stackId);
    if (this.lastVisualState && !this.isLobbyView && this.cardPool && this.camera) {
      this.cardPool.syncVisualState(this.lastVisualState, this.camera);
    }
  }

  public triggerHeroPickupPeel(
    card: Card,
    fromEndpoint: CardFlightEndpoint | [number, number, number] | string,
    durationMs = 340,
  ): void {
    this.cardPool?.triggerHeroPickupPeel(card, fromEndpoint, durationMs);
  }

  public triggerWarSpoilsDominoFlip(
    cards: Card[],
    stolenRoyalIds: string[],
    durationMs = 1100,
  ): void {
    this.cardPool?.triggerWarSpoilsDominoFlip(cards, stolenRoyalIds, durationMs);
  }

  public setCrazyEightsBaizeWatermark(suit: Suit | null): void {
    this.worldController?.setCrazyEightsBaizeWatermark(suit);
    this.cardPool?.setCrazyEightsWildSuit(suit, this.fourColorSuits);
  }

  public triggerFeltGhostSlip(spec: FeltGhostSlipSpec): void {
    this.cardPool?.triggerFeltGhostSlip(spec);
  }

  public setLobbyPreviewRival(mascotId: MascotId): void {
    this.lobbyPreviewMascotId = mascotId;
    this.lobbyStage?.setContextPreview?.(mascotId, this.activeWorldId);
    if (this.isLobbyView && !this.disposed) {
      this.syncLobbyPreviewCards();
      this.partnerManager?.triggerDirectorExpression('north', 'smug_win', 1100);
      this.partnerManager?.setDirectorGazeTarget('north', 'player');
    }
  }

  public getLobbySpatialAnchors(): LobbySpatialAnchor[] {
    if (!this.isLobbyView || !this.camera || !this.renderer) return [];
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return [];
    this.scene?.updateMatrixWorld(true);
    this.camera.updateMatrixWorld(true);

    const minDim = Math.min(rect.width, rect.height);
    const projectPoint = (wx: number, wy: number, wz: number) => {
      const p = new THREE.Vector3(wx, wy, wz).project(this.camera);
      const normX = THREE.MathUtils.clamp(p.x * 0.5 + 0.5, 0, 1);
      const normY = THREE.MathUtils.clamp(-p.y * 0.5 + 0.5, 0, 1);
      return {
        screenX: Math.round((rect.left + normX * rect.width) * 10) / 10,
        screenY: Math.round((rect.top + normY * rect.height) * 10) / 10,
        normX: Number(normX.toFixed(4)),
        normY: Number(normY.toFixed(4)),
      };
    };

    // 1. Seated North Rival (torso/head/fan projection center)
    const seatAnchors = this.partnerManager?.getDirectorSeatWorldAnchors() ?? [];
    const northSeat = seatAnchors.find((a) => a.compass === 'north') ?? seatAnchors[0];
    const rivalProj = northSeat
      ? projectPoint(
          northSeat.eyeWorldPos[0],
          northSeat.eyeWorldPos[1] * 0.62 + northSeat.cardFanWorldPos[1] * 0.38,
          northSeat.eyeWorldPos[2] * 0.65 + northSeat.cardFanWorldPos[2] * 0.35,
        )
      : projectPoint(0, 0.24, -0.50);
    const rivalRadiusPx = Math.max(60, Math.round(minDim * 0.16));
    const rivalAnchor: LobbySpatialAnchor = {
      kind: 'rival',
      ...rivalProj,
      radiusPx: rivalRadiusPx,
      label: getMascotDef(this.lobbyPreviewMascotId).name,
    };

    // 2. Collector Tuck Box on tabletop
    const tuckWorldPos =
      this.lobbyStage?.getTuckBoxWorldPos?.() ??
      new THREE.Vector3(TUCK_BOX_WORLD_POS[0], TUCK_BOX_WORLD_POS[1], TUCK_BOX_WORLD_POS[2]);
    const tuckProj = projectPoint(tuckWorldPos.x, tuckWorldPos.y, tuckWorldPos.z);
    const tuckRadiusPx = Math.max(48, Math.round(minDim * 0.11));
    const tuckAnchor: LobbySpatialAnchor = {
      kind: 'deck_tuck_box',
      ...tuckProj,
      radiusPx: tuckRadiusPx,
      label: getDeckDef(this.activeDeckId).name,
    };

    // 3. Upper room window / horizon vista (cleanly inside normY [0.08..0.52] & clear of rival hit radius)
    const rawWinProj = projectPoint(0.0, 0.56, -2.4);
    const maxSafeWinNormY = Math.max(
      0.12,
      Math.min(0.36, rivalAnchor.normY - (rivalRadiusPx + 12) / rect.height),
    );
    const winNormY = THREE.MathUtils.clamp(rawWinProj.normY, 0.12, maxSafeWinNormY);
    const windowAnchor: LobbySpatialAnchor = {
      kind: 'window_venue',
      screenX: rawWinProj.screenX,
      screenY: Math.round((rect.top + winNormY * rect.height) * 10) / 10,
      normX: rawWinProj.normX,
      normY: Number(winNormY.toFixed(4)),
      radiusPx: Math.max(56, Math.round(minDim * 0.14)),
      label: getWorldDef(this.activeWorldId).name,
    };

    return [rivalAnchor, windowAnchor, tuckAnchor];
  }

  public onLobbySpatialTap(cb: ((kind: LobbySpatialTargetKind) => void) | null): void {
    this.lobbySpatialTapCb = cb;
  }

  private cancelLobbyDealTransition(): void {
    const tx = this.lobbyDealTransition;
    if (!tx) return;
    tx.completed = true;
    if (tx.timerId !== null) {
      clearTimeout(tx.timerId);
      tx.timerId = null;
    }
    this.lobbyDealTransition = null;
  }

  private finishLobbyDealTransition(
    tx: NonNullable<ParlorTableStage['lobbyDealTransition']>,
  ): void {
    if (this.disposed || tx.completed || this.lobbyDealTransition !== tx) return;
    tx.completed = true;
    if (tx.timerId !== null) {
      clearTimeout(tx.timerId);
      tx.timerId = null;
    }
    this.currentCamPos.copy(tx.endPos);
    this.currentCamTarget.copy(tx.endTarget);
    this.currentCamFov = tx.endFov;
    this.currentBaseCamPos.copy(tx.endPos);
    this.currentBaseCamTarget.copy(tx.endTarget);
    this.desiredBaseCamPos.copy(tx.endPos);
    this.desiredBaseCamTarget.copy(tx.endTarget);
    this.desiredCamPose = {
      fov: tx.endFov,
      position: tx.endPos.clone(),
      target: tx.endTarget.clone(),
      viewOffsetPx: 0,
    };
    if (this.camera) {
      this.camera.fov = tx.endFov;
      this.camera.position.copy(tx.endPos);
      this.camera.lookAt(tx.endTarget);
      this.camera.updateProjectionMatrix();
      this.camera.updateMatrixWorld(true);
    }
    this.lobbyDealTransition = null;
    tx.onComplete?.();
  }

  public triggerLobbyDealTransition(gameId: GameId, onComplete?: () => void): void {
    this.cancelLobbyDealTransition();
    if (this.disposed) return;

    const w = Math.max(
      320,
      this.container?.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 1280),
    );
    const h = Math.max(
      240,
      this.container?.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 800),
    );
    const endPose = solveCameraPose(
      this.layoutMode,
      'eye_level',
      false,
      w,
      h,
      false,
      this.tableLayoutMode,
      false,
      'inactive',
      1,
    );

    const startPos = this.camera ? this.camera.position.clone() : this.currentCamPos.clone();
    const startTarget = this.currentCamTarget.clone();
    const startFov = this.camera ? this.camera.fov : this.currentCamFov;

    if (this.isLobbyView) {
      this.lobbyStage?.setVisible(true);
    }
    this.lobbyStage?.triggerDealOpenAnimation?.(gameId, 460);
    // Casino Blackjack deals strictly from its 3D Acrylic Shoe — NEVER trigger a floating center-felt riffle tower!
    if (gameId !== 'blackjack') {
      this.triggerRiffleShuffleCut(480);
    }
    this.partnerManager?.triggerDirectorAction('north', 'reach_draw', 460);

    const durationMs = 580;
    const tx: NonNullable<ParlorTableStage['lobbyDealTransition']> = {
      gameId,
      startedAtMs: performance.now(),
      durationMs,
      startPos,
      startTarget,
      startFov,
      endPos: endPose.position.clone(),
      endTarget: endPose.target.clone(),
      endFov: endPose.fov,
      timerId: null,
      onComplete,
      completed: false,
    };
    this.lobbyDealTransition = tx;
    tx.timerId = setTimeout(() => {
      this.finishLobbyDealTransition(tx);
    }, durationMs);
  }

  private pickLobbySpatialTarget(clientX: number, clientY: number): LobbySpatialTargetKind | null {
    if (!this.isLobbyView || !this.renderer || !this.camera) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    const anchors = this.getLobbySpatialAnchors();
    const rivalAnchor = anchors.find((a) => a.kind === 'rival');
    const tuckAnchor = anchors.find((a) => a.kind === 'deck_tuck_box');

    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);

    // 1. Seated North Rival (3D proxy raycast OR generous >= 60px screen distance around torso/head/fan)
    const partnerProxies = this.partnerManager?.getRaycastProxies() ?? [];
    if (partnerProxies.length > 0 && this.raycaster.intersectObjects(partnerProxies, false).length > 0) {
      return 'rival';
    }
    if (rivalAnchor) {
      const distRival = Math.hypot(clientX - rivalAnchor.screenX, clientY - rivalAnchor.screenY);
      if (distRival <= Math.max(60, rivalAnchor.radiusPx)) {
        return 'rival';
      }
    }

    // 2. Collector Tuck Box (3D mesh raycast OR >= 48px screen distance around projected box center)
    const lobbyProxies = this.lobbyStage?.getRaycastProxies?.() ?? [];
    if (lobbyProxies.length > 0 && this.raycaster.intersectObjects(lobbyProxies, false).length > 0) {
      return 'deck_tuck_box';
    }
    if (tuckAnchor) {
      const distTuck = Math.hypot(clientX - tuckAnchor.screenX, clientY - tuckAnchor.screenY);
      if (distTuck <= Math.max(48, tuckAnchor.radiusPx)) {
        return 'deck_tuck_box';
      }
    }

    // 3. Upper room window / horizon vista (normY in [0.08..0.52], clear of rival & tuck box!)
    const normY = (clientY - rect.top) / rect.height;
    if (normY >= 0.08 && normY <= 0.52) {
      return 'window_venue';
    }

    return null;
  }

  public setFourColorSuits(enabled: boolean): void {
    const next = Boolean(enabled);
    if (this.fourColorSuits === next) return;
    this.fourColorSuits = next;
    this.cardPool?.setFourColorSuits(this.fourColorSuits);
    void this.applyTheme({
      worldId: this.activeWorldId,
      deckId: this.activeDeckId,
      jumboIndex: this.jumboIndex,
      customBackDataUrl: this.customBackUrl,
      equippedTrimId: this.equippedTrimId,
      fourColorSuits: this.fourColorSuits,
    });
  }

  public setHandVisible(visible: boolean): void {
    const next = Boolean(visible);
    if (this.userHandVisible === next) return;
    this.userHandVisible = next;
    this.syncDirectorHumanHandVisibility();
  }

  private isXRaySnapshotActive = false;

  public setXRayTableSnapshot(snapshot: XRayTableSnapshot | null): void {
    const nextActive = snapshot !== null;
    const changed = nextActive !== this.isXRaySnapshotActive;
    this.isXRaySnapshotActive = nextActive;
    this.cardPool?.setXRayTableSnapshot(snapshot);
    // Stage 12 Critic `step_105/109` (4-hooves & Hank X-RAY decapitation KILLER):
    // Immediately switch rivals cleanly to `table_rest` (hiding Layer-3 gripping hooves) and refresh camera pose!
    if (nextActive) {
      const tabled = new Set<string>(['north']);
      for (const r of this.lastVisualState?.rivals ?? []) {
        if (r.playerId) tabled.add(r.playerId.toLowerCase());
        if (r.compass) tabled.add(String(r.compass).toLowerCase());
        if (r.seatCompass) tabled.add(String(r.seatCompass).toLowerCase());
      }
      this.partnerManager?.setTabledShowdownSeatIds(tabled);
    } else if (changed) {
      this.syncTabledShowdownSeatsFromVisualState();
    }
    if (changed) {
      this.updateDesiredCameraPose();
    }
  }

  private syncTabledShowdownSeatsFromVisualState(): void {
    const st = this.lastVisualState;
    const isOldMaidShowdownNow = Boolean(
      st?.gameId === 'old_maid' && (st.phase === 'hand_over' || st.phase === 'match_over'),
    );
    const isGinShowdownNow = Boolean(
      st?.gameId === 'gin_rummy' && (Boolean(st.showdownCards) || Boolean(st.ginShowdownSequence)),
    );
    if (this.isXRaySnapshotActive || isOldMaidShowdownNow || isGinShowdownNow) {
      const tabled = new Set<string>(['north']);
      for (const r of st?.rivals ?? []) {
        if (r.playerId) tabled.add(r.playerId.toLowerCase());
        if (r.compass) tabled.add(String(r.compass).toLowerCase());
        if (r.seatCompass) tabled.add(String(r.seatCompass).toLowerCase());
      }
      this.partnerManager?.setTabledShowdownSeatIds(tabled);
    } else if (this.activePokerBlackjackMode !== 'poker') {
      this.partnerManager?.setTabledShowdownSeatIds(null);
    }
  }

  private resolveAnchorForSeatKey(
    seatOrId: string | null | undefined,
    anchors: readonly DirectorSeatWorldAnchor[],
  ): DirectorSeatWorldAnchor | null {
    const k = (seatOrId ?? '').trim().toLowerCase();
    if (!k) return null;
    // BUG-P2-S21-01 FIX: Check exact playerId, mascotId, compass & seat6Max across ALL anchors first!
    // Never let normalizePokerSeatKey()'s default fallback match anchors[0] (Gus) when searching for Sunny/Cleo by playerId!
    const byPlayerId = anchors.find((a) => a.playerId.toLowerCase() === k);
    if (byPlayerId) return byPlayerId;
    const byMascot = anchors.find((a) => a.mascotId.toLowerCase() === k);
    if (byMascot) return byMascot;
    const byCompassOr6Max = anchors.find((a) => a.compass === k || a.seat6Max === k);
    if (byCompassOr6Max) return byCompassOr6Max;
    const isKnownSeatKey =
      k === 'west' ||
      k === 'east' ||
      k === 'north' ||
      k === 'south' ||
      k === 'west_near' ||
      k === 'east_near' ||
      k === 'west_far' ||
      k === 'east_far' ||
      k === 'north_west' ||
      k === 'north_east' ||
      k === 'northwest' ||
      k === 'northeast';
    if (isKnownSeatKey) {
      const norm = normalizePokerSeatKey(k as PokerSeatKey);
      return anchors.find((a) => a.seat6Max === norm) ?? null;
    }
    return null;
  }

  /**
   * North Star Sweep 0 (`07`): Mount or clear the live WebGL2 scissor Picture-in-Picture reaction feed.
   * Enforces the hard Zero-Duplicate Character Guard against tight single-rival main shots.
   */
  public setPipFeed(spec: BroadcastPipFeedSpec | null): void {
    if (!spec || !spec.seatOrId || !spec.seatOrId.trim()) {
      if (this.activePipFeed !== null) {
        this.activePipFeed = null;
        this.updateDesiredCameraPose();
        this.syncDirectorSeatIsolation();
        this.syncMonitorWorldAnchors(true);
      }
      return;
    }
    this.activePipFeed = {
      seatOrId: spec.seatOrId.trim(),
      rectNorm: clampNormalizedViewportRect(spec.rectNorm),
      label: spec.label,
      shallowDofBokeh: Boolean(spec.shallowDofBokeh),
    };
    this.updateDesiredCameraPose();
    this.syncDirectorSeatIsolation();
    this.syncMonitorWorldAnchors(true);
    if (this.lastVisualState && this.cardPool) {
      this.cardPool.syncVisualState(this.lastVisualState, this.camera);
    }
  }

  /**
   * North Star Sweep 0 + Stage 4 3-Up (`08`/`09` + 4P Triple Monitors): Mount or clear 1..3 Straight-On (0-deg)
   * Rival TV Monitor scissor feeds. Hard-deduplicated so NO two monitors can show the same rival twice!
   */
  public setDualMonitorFeeds(feeds: BroadcastMonitorFeedSpec[] | null): void {
    const hadFeeds = this.activeDualMonitorFeeds.length > 0;
    if (!feeds || feeds.length === 0) {
      if (hadFeeds) {
        this.activeDualMonitorFeeds = [];
        this.updateDesiredCameraPose();
        this.syncDirectorSeatIsolation();
        this.syncMonitorWorldAnchors(true);
      }
      return;
    }
    const anchors = this.partnerManager?.getDirectorSeatWorldAnchors() ?? [];
    const candidates = feeds
      .slice(0, 5)
      .filter((f) => Boolean(f && f.seatOrId && f.seatOrId.trim()))
      .map((f) => {
        const key = f.seatOrId.trim();
        const anchor = this.resolveAnchorForSeatKey(key, anchors);
        return {
          seatId: anchor?.playerId ?? key,
          mascotId: anchor?.mascotId ?? null,
          spec: {
            seatOrId: key,
            rectNorm: clampNormalizedViewportRect(f.rectNorm),
            label: f.label,
            isSelected: Boolean(f.isSelected),
            isTargetable: Boolean(f.isTargetable),
          } as BroadcastMonitorFeedSpec,
        };
      });
    const deduped = deduplicateMultiFeedSeats(candidates);
    this.activeDualMonitorFeeds = deduped.map((d) => d.spec);
    this.updateDesiredCameraPose();
    this.syncDirectorSeatIsolation();
    this.syncMonitorWorldAnchors(true);
    if (this.lastVisualState && this.cardPool) {
      this.cardPool.syncVisualState(this.lastVisualState, this.camera);
    }
  }

  /**
   * Stage 9 Live Monitor-Bezel World Unprojection Engine (`+0` draws, zero steady-state GC):
   * Raycasts the exact bottom-center bezel of every active Studio Monitor (or PiP) onto the `y = 0.012` felt plane
   * through `this.camera`, indexing every alias (`seatOrId`, `playerId`, `mascotId`, `compass`, `seat6Max`) so Go Fish cards,
   * Hold'em chips, Fold Mucks & Showdown flips launch literally OUT OF each rival's live brass monitor bezel!
   */
  private syncMonitorWorldAnchors(force = false): void {
    const hasMonitors =
      !this.isLobbyView &&
      !this.tableCamActive &&
      !this.thumbDragActive &&
      (this.activeDualMonitorFeeds.length > 0 || this.activePipFeed !== null);
    if (!hasMonitors) {
      if (this.monitorWorldAnchors.size > 0 || this.lastMonitorAnchorSig !== '') {
        this.monitorWorldAnchors.clear();
        this.lastMonitorAnchorSig = '';
        this.cardPool?.setMonitorWorldAnchors(null);
        this.pokerBlackjackRig?.setMonitorWorldAnchors(null);
      }
      return;
    }
    const vw = Math.max(320, this.container?.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 1280));
    const vh = Math.max(240, this.container?.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 800));
    const isPortrait = vw < vh;
    const feedsToProject: Array<{ seatOrId: string; rectNorm: NormalizedViewportRect }> =
      this.activeDualMonitorFeeds.length > 0
        ? this.activeDualMonitorFeeds
        : this.activePipFeed
          ? [this.activePipFeed]
          : [];
    const camPos = this.camera.position;
    const sig =
      `${vw}x${vh}|${camPos.x.toFixed(3)},${camPos.y.toFixed(3)},${camPos.z.toFixed(3)}|` +
      `${this.camera.fov.toFixed(2)}|${this.camera.quaternion.x.toFixed(3)},${this.camera.quaternion.y.toFixed(3)}|` +
      feedsToProject
        .map((f) => `${f.seatOrId}:${f.rectNorm.x.toFixed(3)},${f.rectNorm.y.toFixed(3)},${f.rectNorm.w.toFixed(3)},${f.rectNorm.h.toFixed(3)}`)
        .join(';');
    if (!force && sig === this.lastMonitorAnchorSig) {
      return;
    }
    this.lastMonitorAnchorSig = sig;
    this.camera.updateMatrixWorld();
    this.camera.updateProjectionMatrix();

    const anchors = this.partnerManager?.getDirectorSeatWorldAnchors() ?? [];
    const planeY = 0.012;
    const maxX = isPortrait ? 0.225 : 0.355;
    const minZ = isPortrait ? -0.225 : -0.240;
    const maxZ = isPortrait ? -0.115 : -0.135;

    this.monitorWorldAnchors.clear();
    const chipMap = new Map<string, [number, number, number]>();

    for (const f of feedsToProject) {
      const sx = THREE.MathUtils.clamp(f.rectNorm.x + f.rectNorm.w * 0.5, 0.08, 0.92);
      const sy = THREE.MathUtils.clamp(f.rectNorm.y + f.rectNorm.h + 0.016, 0.14, 0.48);
      const screenNormX = sx * 2 - 1;
      const ndcX = screenNormX;
      const ndcY = 1 - sy * 2;
      let wx = screenNormX * (isPortrait ? 0.175 : 0.315);
      let wz = isPortrait ? -0.175 : -0.185;
      // Stage 9 Alpha (`s9_11` Landscape 5-Up X-clamp FIX): on wide multi-monitor Landscape (`>= 4` monitors),
      // map each monitor's horizontal screenNormX proportionally across the visible table span (`±0.345m`) so all 5 monitors
      // have 5 distinct bezel launch coordinates instead of clamping both left seats onto `-0.355`!
      const useProportionalWideX = !isPortrait && feedsToProject.length >= 4;
      this._monUnprojVec.set(ndcX, ndcY, 0.5).unproject(this.camera);
      this._monRayDir.copy(this._monUnprojVec).sub(this.camera.position);
      if (this._monRayDir.lengthSq() > 1e-6) {
        this._monRayDir.normalize();
        if (this._monRayDir.y < -0.05) {
          const t = (planeY - this.camera.position.y) / this._monRayDir.y;
          if (Number.isFinite(t) && t > 0.05 && t < 6.0) {
            const hitX = this.camera.position.x + this._monRayDir.x * t;
            const hitZ = this.camera.position.z + this._monRayDir.z * t;
            if (Number.isFinite(hitX) && Number.isFinite(hitZ)) {
              wx = useProportionalWideX
                ? THREE.MathUtils.clamp(screenNormX * 0.345, -maxX, maxX)
                : THREE.MathUtils.clamp(hitX, -maxX, maxX);
              wz = THREE.MathUtils.clamp(hitZ, minZ, maxZ);
            }
          }
        }
      }
      const worldVec = new THREE.Vector3(wx, 0.0026, wz);
      const entry = { pos: worldVec, screenNormX };
      const chipTuple: [number, number, number] = [wx, 0.0026, wz];

      const keySet = new Set<string>();
      const rawKey = f.seatOrId.trim().toLowerCase();
      if (rawKey) keySet.add(rawKey);
      const normRaw = normalizePokerSeatKey(rawKey as PokerSeatKey);
      if (normRaw && normRaw !== 'south') keySet.add(normRaw);
      const matched = this.resolveAnchorForSeatKey(f.seatOrId, anchors);
      if (matched) {
        if (matched.playerId) keySet.add(matched.playerId.toLowerCase());
        if (matched.mascotId) keySet.add(matched.mascotId.toLowerCase());
        if (matched.compass) keySet.add(matched.compass.toLowerCase());
        if (matched.seat6Max) keySet.add(matched.seat6Max.toLowerCase());
      }
      const rivalRow = this.lastVisualState?.rivals.find(
        (r) =>
          r.playerId.toLowerCase() === rawKey ||
          r.mascotId.toLowerCase() === rawKey ||
          (matched && r.playerId === matched.playerId),
      );
      if (rivalRow) {
        keySet.add(rivalRow.playerId.toLowerCase());
        keySet.add(rivalRow.mascotId.toLowerCase());
        if (rivalRow.seatCompass) keySet.add(rivalRow.seatCompass.toLowerCase());
        if (rivalRow.compass) keySet.add(rivalRow.compass.toLowerCase());
        if (rivalRow.seatCompass6Max) keySet.add(rivalRow.seatCompass6Max.toLowerCase());
      }
      for (const k of keySet) {
        this.monitorWorldAnchors.set(k, entry);
        chipMap.set(k, chipTuple);
      }
    }
    this.cardPool?.setMonitorWorldAnchors(this.monitorWorldAnchors);
    this.pokerBlackjackRig?.setMonitorWorldAnchors(chipMap);
  }

  /** Stage 9: Resolves a seat/rival ID to its live monitor horizontal gaze X (`screenNormX * 0.85`), falling back to 3D table X. */
  private resolveMonitorGazeX(seatOrId: string | null | undefined, fallbackWorldX: number): number {
    if (!seatOrId || this.monitorWorldAnchors.size === 0) return fallbackWorldX;
    const raw = seatOrId.trim().toLowerCase();
    const hit =
      this.monitorWorldAnchors.get(raw) ??
      this.monitorWorldAnchors.get(normalizePokerSeatKey(raw as PokerSeatKey));
    return hit ? hit.screenNormX * 0.85 : fallbackWorldX;
  }

  /** Stage 9 API: Returns live camera-unprojected felt world `[x, y, z]` directly beneath `seatOrId`'s Studio Monitor bezel. */
  public getMonitorFeltWorldPos(seatOrId: string): [number, number, number] | null {
    if (!seatOrId) return null;
    if (this.monitorWorldAnchors.size === 0 && (this.activeDualMonitorFeeds.length > 0 || this.activePipFeed !== null)) {
      this.syncMonitorWorldAnchors(true);
    }
    const raw = seatOrId.trim().toLowerCase();
    const hit =
      this.monitorWorldAnchors.get(raw) ??
      this.monitorWorldAnchors.get(normalizePokerSeatKey(raw as PokerSeatKey));
    return hit ? [hit.pos.x, hit.pos.y, hit.pos.z] : null;
  }

  /** Stage 9 API: Fires a crisp 950ms staggered `+7mm` warm-gold Best-5 Hand-Ignition wave across upgraded board + hole cards (`+0` draws!). */
  public triggerHandUpgradePulse(cardIds: readonly string[], durationMs = 950): void {
    if (this.disposed) return;
    this.cardPool?.triggerHandUpgradePulse(cardIds, durationMs);
  }

  /** Stage 9 API: Triggers subtle double-nod check reaction + warm felt double-ripple beneath the checking rival's live monitor bezel! */
  public triggerRivalCheckTap(seatOrId: string): boolean {
    if (this.disposed || !seatOrId) return false;
    const ok = this.partnerManager?.triggerSeatMicroReaction(seatOrId, 'poker_check_tap') ?? false;
    const monPos = this.getMonitorFeltWorldPos(seatOrId);
    const rx = monPos ? monPos[0] : 0;
    const rz = monPos ? Math.min(0.05, monPos[2] + 0.045) : -0.06;
    this.worldController?.triggerFeltImpactRipple(rx, rz, 1.48, 1.24, 0.72, 0.36);
    const gazeX = this.resolveMonitorGazeX(seatOrId, rx);
    this.partnerManager?.trackTableFocalPoint(gazeX, rz, 0.85, {
      excludeSeatOrId: seatOrId,
      kind: 'board_reveal',
    });
    return ok;
  }

  /** Stage 9 API: Arms golden apex flash (`MATCH! GO AGAIN`) on the next Ocean Pond draw flying into `seatOrId`'s live monitor! */
  public triggerPondDrawWishFlash(seatOrId: string): void {
    if (this.disposed) return;
    this.cardPool?.triggerPondDrawWishFlash(seatOrId);
  }

  /** Stage 4 canonical alias supporting 1..3 straight-on 0-deg Studio Monitor feeds. */
  public setMonitorFeeds(feeds: BroadcastMonitorFeedSpec[] | null): void {
    this.setDualMonitorFeeds(feeds);
  }

  private resolveLiveSplitVertical(vw: number, vh: number): boolean {
    // [BUG-PLAY-SPLIT-01] Portrait (vw < vh) stacks top-over-bottom (two full-width horizontal halves, matching
    // Producer's stacked Portrait split-screen plate) so narrow 206px vertical strips NEVER slice eyes/ears/cards!
    // Landscape (vw >= vh) ALWAYS renders side_by_side (matching 05_tv_idea_poker_allin_splitscreen.jpg).
    if (vw >= vh) {
      return false;
    }
    return this.directorShot.splitLayout !== 'side_by_side';
  }

  /** Returns active normalized scissor rects so Mobile UI brass TV bezels align 1:1 with WebGL2 feeds. */
  public getActiveMultiFeedLayout(): ActiveMultiFeedLayoutState {
    const anchors = this.partnerManager?.getDirectorSeatWorldAnchors() ?? [];
    const resolveIds = (keys: readonly (string | null | undefined)[]) => {
      const seatIds: string[] = [];
      const mascotIds: MascotId[] = [];
      for (const k of keys) {
        if (!k) continue;
        const anchor = this.resolveAnchorForSeatKey(k, anchors);
        seatIds.push(anchor?.playerId ?? k);
        if (anchor?.mascotId) mascotIds.push(anchor.mascotId);
      }
      return { activeSeatIds: seatIds, activeMascotIds: mascotIds };
    };
    const isSplit =
      !this.isLobbyView &&
      this.directorShot.isDirectorOwned &&
      this.directorShot.activePreset === 'split_screen_duel' &&
      !this.tableCamActive &&
      !this.thumbDragActive;
    if (isSplit) {
      const vw = Math.max(320, this.container?.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 1280));
      const vh = Math.max(240, this.container?.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 800));
      const isDiagonal = this.directorShot.splitLayout === 'diagonal';
      const splitVertical = isDiagonal ? vw < vh : this.resolveLiveSplitVertical(vw, vh);
      const primaryFrac = isDiagonal
        ? splitVertical
          ? 0.45
          : 0.5
        : splitVertical
          ? this.directorShot.splitMode === 'rival_vs_rival'
            ? 0.5
            : 0.46
          : 0.5;
      const diagonalCutLineNorm = isDiagonal
        ? this.directorShot.diagonalCutLineNorm ?? getDefaultDiagonalCutLine(vw / vh)
        : null;
      const ids = resolveIds([
        this.directorShot.focusSeatOrId ?? 'north',
        this.directorShot.splitMode === 'rival_vs_rival' ? this.directorShot.secondaryFocusSeatOrId : null,
      ]);
      return {
        splitLeftRect: splitVertical
          ? { x: 0, y: 0, w: 1, h: primaryFrac }
          : { x: 0, y: 0, w: primaryFrac, h: 1 },
        splitRightRect: splitVertical
          ? { x: 0, y: primaryFrac, w: 1, h: 1 - primaryFrac }
          : { x: primaryFrac, y: 0, w: 1 - primaryFrac, h: 1 },
        diagonalCutLineNorm,
        pipRect: null,
        dualMonitorRects: [],
        ...ids,
      };
    }
    if (!this.isLobbyView && this.activeDualMonitorFeeds.length > 0) {
      const ids = resolveIds(this.activeDualMonitorFeeds.map((f) => f.seatOrId));
      return {
        splitLeftRect: null,
        splitRightRect: null,
        pipRect: null,
        dualMonitorRects: this.activeDualMonitorFeeds.map((f) => ({ ...f.rectNorm })),
        ...ids,
      };
    }
    if (!this.isLobbyView && this.activePipFeed) {
      // [rm_07 FIX] Mirror render()'s exact `!isWideAllSeatsVisible` guard 1:1 so Mobile UI NEVER mounts an empty black PiP bezel when WebGL2 skips PiP on wide Landscape / Head-Turn POV!
      const vw = Math.max(320, this.container?.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 1280));
      const vh = Math.max(240, this.container?.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 800));
      const isTightMainRivalShot =
        this.directorShot.isDirectorOwned &&
        (this.directorShot.activePreset === 'rival_pan_iso' ||
          this.directorShot.activePreset === 'iso_actor_0deg' ||
          this.directorShot.activePreset === 'calm_tell_closeup' ||
          this.directorShot.activePreset === 'close_up_rival');
      const isSteepTableOnlyMain = Boolean(
        this.directorShot.isDirectorOwned &&
          (this.directorShot.activePreset === 'overhead_felt_action' ||
            this.directorShot.activePreset === 'card_laydown_overhead' ||
            this.directorShot.activePreset === 'war_4th_card_split' ||
            this.directorShot.steepTableOnlyOverhead),
      );
      const isWideAllSeatsVisible = vw > vh && !isTightMainRivalShot && !isSteepTableOnlyMain;
      if (!isWideAllSeatsVisible) {
        const ids = resolveIds([this.activePipFeed.seatOrId]);
        return {
          splitLeftRect: null,
          splitRightRect: null,
          pipRect: { ...this.activePipFeed.rectNorm },
          dualMonitorRects: [],
          ...ids,
        };
      }
    }
    return {
      splitLeftRect: null,
      splitRightRect: null,
      pipRect: null,
      dualMonitorRects: [],
      activeSeatIds: [],
      activeMascotIds: [],
    };
  }

  /**
   * Empty-Chair Seat Departure: marks a busted ($0 Poker) or early-exit (Old Maid) seat as departed
   * so their bust/fan vacates cleanly leaving an empty chair instead of a frozen empty-handed mannequin.
   */
  public setSeatDeparted(
    seatOrId: string,
    departed: boolean,
    opts?: { bustReactionMs?: number },
  ): boolean {
    const key = seatOrId.trim().toLowerCase();
    if (!key) return false;
    if (departed) {
      this.departedSeatKeys.add(key);
    } else {
      this.departedSeatKeys.delete(key);
    }
    const ok = this.partnerManager?.setSeatDeparted(seatOrId, departed, opts) ?? true;
    this.cardPool?.setDirectorHiddenRivalIds(this.partnerManager?.getDirectorHiddenRivalIds() ?? new Set());
    return ok;
  }

  /** Highlights matching Go Fish target rank cards or showdown winning hero cards with warm gold rim glow. */
  public setHighlightedHeroCardIds(cardIds: string[] | null): void {
    this.highlightedHeroCardIds.clear();
    if (cardIds) {
      for (const id of cardIds) {
        if (id) this.highlightedHeroCardIds.add(id);
      }
    }
    this.cardPool?.setHighlightedHeroCardIds(cardIds);
  }

  /**
   * Stage 5 (#15): Universal 8-Game 3-Beat Result Stage On-Felt Proof Spotlight.
   * Lifts + warm-gold-rims deciding cards while subtly dimming non-winning cards across Poker, BJ, War, Go Fish, Old Maid, Gin, Hearts, Crazy 8s!
   */
  public setWinningCardSpotlight(
    cardIds: readonly string[] | null,
    opts?: { winnerSeatOrId?: string; dimOthers?: boolean },
  ): void {
    this.cardPool?.setWinningCardSpotlight(cardIds, { dimOthers: opts?.dimOthers !== false });
  }

  public setHighlightedWinningCardIds(cardIds: readonly string[] | null): void {
    this.setWinningCardSpotlight(cardIds, { dimOthers: true });
  }

  /** Zero-Voice Stage 4/8: inert compatibility stub (all 290 voices permanently purged). */
  public setVocalEnvelopeProvider(_provider: ((mascotId?: MascotId) => number) | null): void {}

  /** Zero-Voice Stage 4/8: inert compatibility stub (all 290 voices permanently purged). */
  public setRivalVocalEnvelope(_seatOrMascotId: string, _rms01: number): void {}

  private syncDirectorHumanHandVisibility(): void {
    const activeGameId = this.lastVisualState?.gameId;
    // Stage 10 P0 Catch (`p0_02_gin2p_p448_mid.png` — Broadcast `7e20b448`):
    // NEVER hide Hero's 10-card Gin Rummy hand or Blackjack hand during routine rival/dealer `iso_actor_0deg` turns
    // (nor whenever Broadcast explicitly requests `preserveFeltContext: true`)!
    const keepFeltHandVisible =
      Boolean(this.directorShot.preserveFeltContext) ||
      activeGameId === 'gin_rummy' ||
      activeGameId === 'blackjack';
    // Stage 12 Auditor `[S12A-18]` (Plate `06` Portrait Final-2 `rival_vs_felt` split-screen):
    // Keep Hero's 1 remaining card visible in the lower felt pane while Hero chooses [CARD A] vs [CARD B]!
    const isOldMaidFinalTwoHeroSplit = Boolean(
      activeGameId === 'old_maid' &&
        this.directorShot.isDirectorOwned &&
        this.directorShot.activePreset === 'split_screen_duel' &&
        this.directorShot.splitMode === 'rival_vs_felt' &&
        this.lastVisualState?.isHumanTurn,
    );
    const directorCloseUpHide =
      this.directorShot.isDirectorOwned &&
      (this.directorShot.activePreset === 'close_up_rival' ||
        this.directorShot.activePreset === 'calm_tell_closeup' ||
        this.directorShot.activePreset === 'macro_felt' ||
        this.directorShot.activePreset === 'card_laydown_overhead' ||
        this.directorShot.activePreset === 'war_4th_card_split' ||
        (this.directorShot.activePreset === 'split_screen_duel' && !isOldMaidFinalTwoHeroSplit) ||
        ((this.directorShot.activePreset === 'rival_pan_iso' ||
          this.directorShot.activePreset === 'iso_actor_0deg') &&
          !this.lastVisualState?.isHumanTurn &&
          !keepFeltHandVisible) ||
        (this.directorShot.activePreset === 'showdown_overhead' &&
          (this.lastVisualState?.phase === 'hand_over' ||
            this.lastVisualState?.phase === 'match_over')));
    const hideHand = !this.userHandVisible || directorCloseUpHide;
    this.cardPool?.setDirectorHideHumanHand(hideHand);
    this.cardPool?.setDirectorAllowAllRivalFans(
      this.directorShot.isDirectorOwned && this.directorShot.activePreset === 'split_screen_duel',
    );
    if (typeof document !== 'undefined' && document.body) {
      document.body.classList.toggle('director-cinematic-closeup', directorCloseUpHide);
    }
  }

  /**
   * Stage 3 Zero-Duplicate PiP Law: returns exact rival `playerId`s rendered inside the current main-camera frustum
   * (excluding seats hidden by `overheadPitchFeather >= 0.85` or `directorSeatFilter`, and projecting both chest & eye
   * world anchors through `this.camera`). Consumed by Broadcast (`7e20b448`), Lead (`main.ts`), AND `TableStage` internally!
   */
  public getVisibleMainPassSeatIds(): string[] {
    if (this.disposed || this.isLobbyView || !this.camera || !this.partnerManager) return [];
    // [BUG-S3-C3-DUP-PIP FIX]: Only return [] when rival plates are ACTUALLY feathered out (`lastOverheadPitchFeather >= 0.85`)!
    // Never blindly short-circuit on `overhead_felt_action` in Landscape Blackjack where West/North/East rivals remain visibly rendered!
    if (this.lastOverheadPitchFeather >= 0.85) {
      return [];
    }
    const anchors = this.partnerManager.getDirectorSeatWorldAnchors();
    if (anchors.length === 0) return [];
    const hiddenIds = this.partnerManager.getDirectorHiddenRivalIds();
    this.camera.updateMatrixWorld();
    const visibleIds: string[] = [];
    const proj = new THREE.Vector3();
    for (const a of anchors) {
      if (!a.playerId || hiddenIds.has(a.playerId)) continue;
      const samples: Array<[number, number, number]> = [
        a.eyeWorldPos,
        [a.eyeWorldPos[0], Math.max(0.08, a.eyeWorldPos[1] - 0.14), a.eyeWorldPos[2]],
      ];
      let inView = false;
      for (const s of samples) {
        proj.set(s[0], s[1], s[2]).project(this.camera);
        if (
          Number.isFinite(proj.x) &&
          Number.isFinite(proj.y) &&
          Number.isFinite(proj.z) &&
          proj.z >= -1.0 &&
          proj.z <= 1.0 &&
          Math.abs(proj.x) <= 0.94 &&
          Math.abs(proj.y) <= 0.94
        ) {
          inView = true;
          break;
        }
      }
      if (inView) {
        visibleIds.push(a.playerId);
      }
    }
    return visibleIds;
  }

  private solveSplitScreenRivalCam(
    cam: THREE.PerspectiveCamera,
    seatOrId: string | null | undefined,
    anchors: DirectorSeatWorldAnchor[],
    paneAspect: number,
    paneRole: 'primary' | 'secondary' | 'monitor' | 'pip_headshot' = 'primary',
    diagOpts?: { isDiagonal: boolean; fullAspect: number },
  ): void {
    let matched: DirectorSeatWorldAnchor | null = null;
    if (seatOrId) {
      const k = seatOrId.trim().toLowerCase();
      matched =
        anchors.find(
          (a) =>
            a.playerId.toLowerCase() === k ||
            a.mascotId.toLowerCase() === k ||
            a.compass === k ||
            a.seat6Max === k ||
            a.seat6Max === normalizePokerSeatKey(k as PokerSeatKey),
        ) ?? null;
    }
    if (!matched && anchors.length > 0) {
      matched = anchors.find((a) => a.compass === 'north') ?? anchors[0];
    }
    const compass = matched?.compass ?? resolveWhipSeatCompass(seatOrId, matched);
    const rawSeatKey = (seatOrId ?? '').trim().toLowerCase();
    const isFarWing6Max =
      matched?.seat6Max === 'west_far' ||
      matched?.seat6Max === 'east_far' ||
      rawSeatKey === 'west_far' ||
      rawSeatKey === 'north_west' ||
      rawSeatKey === 'east_far' ||
      rawSeatKey === 'north_east';
    const isSide = !isFarWing6Max && (compass === 'west' || compass === 'east');
    const sideSign =
      matched?.seat6Max === 'west_far' || rawSeatKey === 'west_far' || rawSeatKey === 'north_west' || compass === 'west'
        ? -1
        : 1;
    const ax = matched?.eyeWorldPos[0] ?? (isFarWing6Max ? sideSign * 0.545 : isSide ? sideSign * 0.66 : 0.0);
    const ay = matched?.eyeWorldPos[1] ?? (isSide ? 0.34 : 0.38);
    const az = matched?.eyeWorldPos[2] ?? (isFarWing6Max ? -0.525 : isSide ? -0.12 : -0.44);
    const isTallPane = paneAspect < 0.95;
    const isMonitorFeed = paneRole === 'monitor';
    const isPipHeadshot = paneRole === 'pip_headshot';
    const isSecondaryRivalPane = paneRole === 'secondary';
    // Stage 4 Triple-Leap Studio Optics: Straight-On 0° Telephoto Portrait Framing for EVERY PiP, Dual/3-Up Monitor, & Diagonal Split-Screen!
    // Frames portraits cleanly at ~80-84% height with ears safely below top bezel, held cards crisp, and ZERO Aquarium top ceiling band!
    const studioAnchor = this.partnerManager?.getStudioFrontAnchor(matched?.playerId ?? seatOrId ?? '') ?? null;
    if (studioAnchor) {
      const [sx, sy, sz] = studioAnchor.eyeWorldPos;
      if (isPipHeadshot) {
        // Stage 7 [BUG-GFX-05]: Clean +5% PiP headshot headroom so ears, crests & chins clear both top bezel and lower nameplate cleanly across all 10 cast!
        const dist = 1.22;
        const pipFov = THREE.MathUtils.clamp(isTallPane ? 28.0 : 26.5, 22, 30.5);
        const visH = 2 * dist * Math.tan(THREE.MathUtils.degToRad(pipFov * 0.5));
        const topClearY = studioAnchor.headTopY + 0.036;
        const targetY = THREE.MathUtils.clamp(topClearY - 0.46 * visH, 0.135, sy - 0.055 * visH);
        cam.position.set(sx, targetY + 0.018, sz + dist);
        cam.fov = pipFov;
        cam.lookAt(sx, targetY, sz);
        cam.updateMatrixWorld();
        return;
      }
      if (diagOpts?.isDiagonal) {
        // Stage 4 Candidate #4 `[BUG-S4-C1-11 / 02b]` Tight Studio Diagonal Portrait Framing:
        // Zoomed cleanly to 0.96m on Portrait cropping right below Cleo/Gus's resting paws (hides bare chair seat cushion in 02b!)
        const fullAsp = Math.max(0.35, diagOpts.fullAspect);
        const isPortraitFull = fullAsp < 1.0;
        const bustSpanY = Math.max(0.42, (studioAnchor.headTopY - (studioAnchor.gripWorldPos[1] - 0.06)));
        if (isPortraitFull) {
          // Stage 12 [S12-WAR-02] (Hank 2.5x forehead/eye zoom KILLER on Portrait Diagonal Split-Screen!):
          // Account for BOTH horizontal bust width (wide ears/shoulders: 0.56..0.62m / fullAsp) AND tall ear headroom
          // (`studioAnchor.headTopY + 0.042` clearing top safe-area & broadcast banner) so Hank's full head, tall ears & shoulders frame cleanly!
          const isWideOrTallHead =
            studioAnchor.mascotId === 'mochi' ||
            studioAnchor.mascotId === 'bramwell' ||
            studioAnchor.mascotId === 'aldous' ||
            studioAnchor.mascotId === 'peacock';
          const minVisHForWidth = (isWideOrTallHead ? 0.62 : 0.56) / Math.max(0.36, fullAsp);
          const visHFull = Math.max(bustSpanY / 0.44, minVisHForWidth);
          const dist = 1.16;
          const diagFov = THREE.MathUtils.clamp(
            THREE.MathUtils.radToDeg(2 * Math.atan((visHFull * 0.5) / dist)),
            44,
            62,
          );
          const actualVisH = 2 * dist * Math.tan(THREE.MathUtils.degToRad(diagFov * 0.5));
          const earHeadroomTargetY = studioAnchor.headTopY + 0.042 - 0.145 * actualVisH;
          const targetY = THREE.MathUtils.clamp(earHeadroomTargetY, 0.20, sy - 0.015);
          cam.position.set(sx, targetY + 0.018, sz + dist);
          cam.fov = diagFov;
          cam.lookAt(sx, targetY, sz);
          cam.updateMatrixWorld();
          return;
        }
        // Landscape / Desktop diagonal split: each half spans full height & ~48% width -> lush 85mm telephoto studio portrait!
        const visHForHeight = bustSpanY / 0.80;
        const minVisHForHalfWidth = 0.48 / Math.max(0.38, fullAsp * 0.46);
        const visHFull = Math.max(visHForHeight, minVisHForHalfWidth);
        const dist = 1.14;
        const diagFov = THREE.MathUtils.clamp(
          THREE.MathUtils.radToDeg(2 * Math.atan((visHFull * 0.5) / dist)),
          23,
          33,
        );
        const targetY = Math.max(0.15, sy - 0.115 * visHFull);
        // Slightly downward sightline (+0.026m) guarantees ZERO Aquarium top teal ceiling band on Desktop/Landscape!
        cam.position.set(sx, targetY + 0.026, sz + dist);
        cam.fov = diagFov;
        cam.lookAt(sx, targetY, sz);
        cam.updateMatrixWorld();
        return;
      }
      if (isMonitorFeed) {
        // Stage 7 [BUG-GFX-05 + BUG-GFX-08]: Universal 10-Cast Portrait & Wide-Short Landscape Studio Monitor Framing!
        // Wide/short Landscape monitors (aspect >= 1.55: 5-Up Poker, 2-Up Go Fish) have a ~35% bottom nameplate bar,
        // so anchor an upper-bust headshot cleanly in the visible top 65% (0% chin/nose/snout clipping into the bottom bar!).
        const dist = 1.06;
        const isWideShortMonitor = paneAspect >= 1.55;
        // Stage 12 [S12-PRE-04B] (`de19_pre04_bj_824.png` shallow 2x2 monitor chin/mouth chop KILLER):
        // Ultra-shallow panes (`paneAspect >= 1.95`, e.g., 824x738 2x2 BJ monitors) need slightly wider vertical span
        // and lower aim target so BOTH ear tips AND full mouths/chins sit cleanly above the bottom nameplate!
        const isUltraShallowMonitor = paneAspect >= 1.95;
        const isWideSilhouette =
          studioAnchor.mascotId === 'bramwell' ||
          studioAnchor.mascotId === 'aldous' ||
          studioAnchor.mascotId === 'peacock';
        const desiredHalfHorizDeg = isTallPane
          ? (isWideSilhouette ? 14.0 : 12.2)
          : (isWideSilhouette ? 15.2 : 13.4);
        const minFovForWidth = THREE.MathUtils.radToDeg(
          2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(desiredHalfHorizDeg)) / Math.max(0.55, paneAspect)),
        );
        const isHectorWideShort = isWideShortMonitor && studioAnchor.mascotId === 'bramwell';
        // Stage 13 [U1-GFX-MON-01]: Extra top headroom (+0.048) for Hector in 4-Up wide-short monitors (0 forehead chop!) + tighter expressive face zoom!
        const subjectTopY = studioAnchor.headTopY + (studioAnchor.mascotId === 'bramwell' ? 0.048 : studioAnchor.mascotId === 'peacock' ? 0.042 : isWideShortMonitor ? 0.032 : 0.028);
        const subjectBotY = isWideShortMonitor
          ? Math.max(studioAnchor.gripWorldPos[1] - (isHectorWideShort ? 0.032 : isUltraShallowMonitor ? 0.048 : 0.038), sy - (isHectorWideShort ? 0.195 : isUltraShallowMonitor ? 0.228 : 0.218))
          : Math.min(studioAnchor.gripWorldPos[1] - 0.088, sy - 0.245);
        const neededSpanY = isUltraShallowMonitor
          ? Math.max(0.52, (subjectTopY - subjectBotY) / 0.50)
          : isWideShortMonitor
            ? Math.max(0.47, (subjectTopY - subjectBotY) / 0.64)
            : Math.max(0.44, (subjectTopY - subjectBotY) / 0.78);
        const minFovForSpan = THREE.MathUtils.radToDeg(2 * Math.atan((neededSpanY * 0.5) / dist));
        const baseFov = isUltraShallowMonitor ? 31.5 : isWideShortMonitor ? 27.6 : isTallPane ? 25.8 : 24.4;
        const monFov = THREE.MathUtils.clamp(Math.max(baseFov, minFovForWidth, minFovForSpan), 20.5, isUltraShallowMonitor ? 42.5 : 38.5);
        const visH = 2 * dist * Math.tan(THREE.MathUtils.degToRad(monFov * 0.5));
        const midY =
          0.5 * (subjectTopY + subjectBotY) -
          (isHectorWideShort ? 0.168 : isUltraShallowMonitor ? 0.155 : isWideShortMonitor ? 0.106 : 0.058) * visH;
        const targetY = THREE.MathUtils.clamp(
          midY,
          isUltraShallowMonitor ? 0.045 : isHectorWideShort ? 0.068 : isWideShortMonitor ? 0.072 : 0.102,
          isWideShortMonitor ? sy - 0.025 * visH : sy - 0.072 * visH,
        );
        // Gentle downward sightline (+0.022m) eliminates top Aquarium cyan ceiling band!
        cam.position.set(sx, targetY + 0.022, sz + dist);
        cam.fov = monFov;
        cam.lookAt(sx, targetY, sz);
        cam.updateMatrixWorld();
        return;
      }
      // Classic side-by-side / stacked Split-Screen (`05`/`06`): lush studio bust + held cards + zero Aquarium top ceiling band!
      const desiredHalfHorizDeg = 16.2;
      const minFovForWidth = THREE.MathUtils.radToDeg(
        2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(desiredHalfHorizDeg)) / Math.max(0.46, paneAspect)),
      );
      const dist = 1.20;
      const baseFov = isTallPane ? 31.0 : 27.5;
      const splitFov = THREE.MathUtils.clamp(Math.max(baseFov, minFovForWidth), 24, 44);
      const visH = 2 * dist * Math.tan(THREE.MathUtils.degToRad(splitFov * 0.5));
      // Stage 12 [S12-WAR-02]: Enforce explicit ear headroom (`headTopY + 0.036`) so Hank's tall mule ears & full head NEVER clip top split bar!
      const eyeFracFromCenter = isTallPane ? 0.062 : isSecondaryRivalPane ? 0.088 : 0.088;
      const earClearTargetY = studioAnchor.headTopY + 0.036 - 0.44 * visH;
      const targetY = Math.max(0.14, Math.min(sy - eyeFracFromCenter * visH, earClearTargetY));
      cam.position.set(sx, targetY + 0.042, sz + dist);
      cam.fov = splitFov;
      cam.lookAt(sx, targetY, sz);
      cam.updateMatrixWorld();
      return;
    }
    // Fallback if non-V3 slot: keep crisp front-ish framing
    if (isPipHeadshot) {
      const pipTargetY = Math.max(0.24, ay - 0.014);
      const pipCamY = pipTargetY + 0.010;
      const pipFov = THREE.MathUtils.clamp(isTallPane ? 26.0 : 24.5, 22, 28);
      if (isFarWing6Max) {
        cam.position.set(ax - sideSign * 0.25, pipCamY, az + 1.00);
      } else if (isSide) {
        cam.position.set(ax - sideSign * 0.62, pipCamY, az + 0.76);
      } else {
        cam.position.set(ax, pipCamY, az + 1.00);
      }
      cam.fov = pipFov;
      cam.lookAt(ax, pipTargetY, az);
      cam.updateMatrixWorld();
      return;
    }
    const desiredHalfHorizDeg = isMonitorFeed ? 15.8 : 16.8;
    const minFovForWidth = THREE.MathUtils.radToDeg(
      2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(desiredHalfHorizDeg)) / Math.max(0.46, paneAspect)),
    );
    const splitLookDropY = isMonitorFeed ? 0.078 : isSecondaryRivalPane ? 0.082 : 0.078;
    const splitMinLookY = isMonitorFeed ? 0.195 : isSecondaryRivalPane ? 0.215 : 0.220;
    const splitCamY = isMonitorFeed ? 0.44 : isSecondaryRivalPane ? 0.49 : 0.49;
    const baseSplitFov = isMonitorFeed
      ? isTallPane
        ? 26.5
        : 23.5
      : isTallPane
        ? 28
        : 25;
    const splitFov = THREE.MathUtils.clamp(Math.max(baseSplitFov, minFovForWidth), 22, 50);
    if (isFarWing6Max) {
      cam.position.set(ax - sideSign * 0.26, splitCamY, isMonitorFeed ? 0.96 : 1.02);
      cam.fov = splitFov;
      cam.lookAt(ax, Math.max(splitMinLookY, ay - splitLookDropY), az);
    } else if (isSide) {
      // Straight-on 3/4 side-seat portrait cam framing BOTH rival face/ears AND active held card fan crisply (08/09 sharpness >= 0.70x!)
      cam.position.set(ax - sideSign * (isMonitorFeed ? 0.64 : 0.72), isMonitorFeed ? 0.42 : 0.46, az + (isMonitorFeed ? 0.80 : 0.90));
      cam.fov = THREE.MathUtils.clamp(Math.max(isMonitorFeed ? 25.0 : 26, minFovForWidth), 22, 50);
      cam.lookAt(ax - sideSign * 0.04, Math.max(0.18, ay - splitLookDropY), az);
    } else {
      cam.position.set(ax, splitCamY, isMonitorFeed ? 0.96 : 1.02);
      cam.fov = splitFov;
      cam.lookAt(ax, Math.max(splitMinLookY, ay - splitLookDropY), az);
    }
    cam.updateMatrixWorld();
  }

  private solveSplitScreenFeltCam(
    cam: THREE.PerspectiveCamera,
    paneAspect: number,
    diagOpts?: { isDiagonal: boolean; fullAspect: number },
  ): void {
    // Pure steep tabletop action lens (~71 deg pitch): frames 100% of center baize, candle, drink, tricks, War clash & Books
    // cleanly edge-to-edge with ZERO rival chin, knuckles, or card-fan tip peeking beneath the brass split seam!
    if (diagOpts?.isDiagonal) {
      // Stage 4 Candidate #2 `[BUG-S4-C1-11]`: Zoom bottom Diagonal Split felt pane ~1.48x closer so the table & duel cards
      // fill 100% of the bottom half dramatically with ZERO tiny dollhouse table floating in 60% empty carpet/floor!
      const isPortraitFull = diagOpts.fullAspect < 1.0;
      if (this.activePokerBlackjackMode === 'poker' || this.activePokerBlackjackMode === 'blackjack') {
        if (isPortraitFull) {
          // Stage 8 [S8-BASE-09]: Shift Portrait diagonal_split lower felt camera north (lookAt z=-0.155, y=1.16, fov=46.5)
          // so all 5 Community Board cards (K♥/Q♠) sit cleanly BELOW the diagonal cut (y>=0.54) AND Hero's hole cards stay clear of the bottom safe-area!
          cam.position.set(0.0, 1.16, 0.06);
          cam.fov = 46.5;
          cam.lookAt(0.0, 0.0, -0.155);
        } else {
          cam.position.set(0.0, 0.90, 0.19);
          cam.fov = 33.5;
          cam.lookAt(0.0, 0.0, 0.045);
        }
        cam.updateMatrixWorld();
        return;
      }
      if (this.lastVisualState?.gameId === 'old_maid') {
        // Stage 12 Auditor `[S12A-18]` (Plate `06` Final-2 Portrait/Landscape): frame BOTH clickable Final-2 blind cards
        // AND Hero's 1 held card 100% inside the lower/right felt pane with ZERO top-seam slicing!
        cam.position.set(0.0, isPortraitFull ? 1.14 : 1.08, isPortraitFull ? 0.46 : 0.44);
        cam.fov = isPortraitFull ? 48.0 : 41.0;
        cam.lookAt(0.0, 0.0, 0.015);
        cam.updateMatrixWorld();
        return;
      }
      cam.position.set(0.0, isPortraitFull ? 0.86 : 0.84, isPortraitFull ? 0.27 : 0.30);
      cam.fov = isPortraitFull ? 39.5 : 30.5;
      cam.lookAt(0.0, 0.0, 0.055);
      cam.updateMatrixWorld();
      return;
    }
    const isTallPane = paneAspect < 0.95;
    if (this.lastVisualState?.gameId === 'old_maid') {
      // Stage 12 Auditor `[S12A-18]` (Plate `06` Final-2 Stacked Split): pull back & center cleanly on z=-0.024 blind fan
      // so BOTH [CARD A] & [CARD B] AND Hero's 1 held card sit 100% clear inside the bottom half-pane!
      cam.position.set(0.0, isTallPane ? 1.14 : 1.08, isTallPane ? 0.46 : 0.44);
      cam.fov = isTallPane ? 48.0 : 41.0;
      cam.lookAt(0.0, 0.0, 0.015);
      cam.updateMatrixWorld();
      return;
    }
    if (this.activePokerBlackjackMode === 'poker' || this.activePokerBlackjackMode === 'blackjack') {
      // Stage 7 [BUG-S7-HOLDEM-05-VIS]: Tighten Portrait stacked split-screen felt lens (`y=0.96, z=0.16, fov=38.5`)
      // so the front Pullman/Velvet table rail anchors flush at the bottom with 0px bare carpet strip below!
      // Keep Landscape 50/50 wide (`y=1.18, fov=42`) so all tabled All-In hole cards stay 100% unclipped!
      if (isTallPane) {
        cam.position.set(0.0, 0.96, 0.16);
        cam.fov = 38.5;
        cam.lookAt(0.0, 0.0, 0.015);
      } else {
        cam.position.set(0.0, 1.18, 0.22);
        cam.fov = 42.0;
        cam.lookAt(0.0, 0.0, 0.025);
      }
      cam.updateMatrixWorld();
      return;
    }
    cam.position.set(-0.02, 0.96, 0.44);
    cam.fov = isTallPane ? 37 : 31;
    cam.lookAt(0.0, 0.0, 0.11);
    cam.updateMatrixWorld();
  }

  private setDirectorShot(req: DirectorShotRequest): DirectorShotState {
    const extReq = req as DirectorShotRequest & { targetSeat?: string; focusSeat?: string };
    const aliasSeat = extReq.focusSeat ?? extReq.targetSeat;
    const norm = normalizeDirectorShotRequest(
      req.focusSeatOrId || !aliasSeat
        ? req
        : { ...req, focusSeatOrId: aliasSeat },
    );
    const wasColdOpen = Boolean(this.coldOpenState || this.directorShot.activePreset === 'cold_open');
    if (norm.preset !== 'cold_open' && this.coldOpenState) {
      this.cancelVenueColdOpen();
    }
    this.directorHasCustomYaw =
      typeof req.yawOffsetRad === 'number' && Number.isFinite(req.yawOffsetRad);
    this.directorHasCustomPitch =
      typeof req.pitchOffsetRad === 'number' && Number.isFinite(req.pitchOffsetRad);
    this.directorHasCustomZoom =
      typeof req.zoomFactor === 'number' && Number.isFinite(req.zoomFactor);
    this.directorBlendMs = norm.blendMs;
    this.lastShotWasHardCut = norm.blendMs <= 60;
    this.directorFovOverride = norm.fov;
    if (norm.preset === 'table_cam') {
      this.tableCamActive = true;
      this.setFeltTacticalBloom(true);
      this.syncForegroundHandDip();
    } else if (this.tableCamActive) {
      this.tableCamActive = false;
      this.tableCamLocked = false;
      this.setFeltTacticalBloom(false);
      this.syncForegroundHandDip();
    }
    // Hard Zero-Duplicate Character Guard on `split_screen_duel` (`rival_vs_rival`):
    // Never render the same seat/mascot twice across Pane A and Pane B!
    let resolvedSplitMode = norm.splitMode;
    let resolvedSecondary = norm.secondaryFocusSeatOrId;
    if (norm.preset === 'split_screen_duel' && resolvedSplitMode === 'rival_vs_rival') {
      const anchors = this.partnerManager?.getDirectorSeatWorldAnchors() ?? [];
      const resolveIdentity = (key: string | null | undefined): string => {
        const k = (key ?? '').trim().toLowerCase();
        if (!k) return '';
        const hit = anchors.find(
          (a) =>
            a.playerId.toLowerCase() === k ||
            a.mascotId.toLowerCase() === k ||
            a.compass === k ||
            a.seat6Max === k ||
            a.seat6Max === normalizePokerSeatKey(k as PokerSeatKey),
        );
        return hit ? hit.playerId.toLowerCase() : k;
      };
      const primaryId = resolveIdentity(norm.focusSeatOrId ?? 'north');
      const secondaryId = resolveIdentity(resolvedSecondary);
      if (!secondaryId || (primaryId && primaryId === secondaryId)) {
        const alt = anchors.find((a) => a.playerId.toLowerCase() !== primaryId);
        if (alt) {
          resolvedSecondary = alt.playerId;
        } else {
          resolvedSplitMode = 'rival_vs_felt';
          resolvedSecondary = null;
        }
      }
    }
    this.directorShot = {
      activePreset: norm.preset,
      isDirectorOwned: true,
      focusSeatOrId: norm.focusSeatOrId,
      splitMode: resolvedSplitMode,
      splitLayout: norm.splitLayout,
      diagonalCutLineNorm: norm.diagonalCutLineNorm,
      triptychSeatIds: norm.triptychSeatIds,
      spotlightDim01: norm.spotlightDim01,
      secondaryFocusSeatOrId: resolvedSecondary,
      yawOffsetRad: norm.yawOffsetRad,
      pitchOffsetRad: norm.pitchOffsetRad,
      zoomFactor: norm.zoomFactor,
      fov: norm.fov ?? this.currentCamFov,
      holdUntilMs: norm.holdMs > 0 ? performance.now() + norm.holdMs : 0,
      gazePivotOnly: norm.gazePivotOnly,
      fixedEyeHeadTurn: norm.fixedEyeHeadTurn,
      headYawRad: norm.headYawRad,
      headPitchRad: norm.headPitchRad,
      headRollRad: norm.headRollRad,
      preserveFeltContext: norm.preserveFeltContext,
      steepTableOnlyOverhead: norm.steepTableOnlyOverhead,
      shallowDofBokeh: norm.shallowDofBokeh,
      bokehStrength01: norm.bokehStrength01,
      thinkingHoldMs: norm.thinkingHoldMs,
    };
    this.updateDesiredCameraPose();
    this.lastProjectedRefScreen = [];
    // Program Bus Atomic Hard Cut (blendMs <= 60ms) OR exiting Cold Open: snaps pose, FOV & seat isolation cleanly on Frame 0
    // (kills Broadcast `c3_01` oblique 25° Frame-1 cold-open skew on overhead_felt_action!)
    if (norm.blendMs <= 60 || wasColdOpen) {
      this.snapCurrentCameraToDesired();
    }
    this.syncForegroundHandDip();
    this.syncDirectorSeatIsolation();
    this.syncOverheadPitchFeatherFromCamera();
    this.syncDirectorHumanHandVisibility();
    this.directorShot.fov = this.desiredCamPose.fov;
    if (norm.blendMs <= 60 && !this.isLobbyView) {
      this.onCameraProjectionChangeCb?.();
    }
    return { ...this.directorShot };
  }

  private releaseDirectorCamera(blendMs = 420): void {
    this.directorBlendMs = Math.max(0, Math.min(3000, Math.round(Number.isFinite(blendMs) ? blendMs : 420)));
    this.lastShotWasHardCut = false;
    this.directorFovOverride = null;
    this.directorHasCustomYaw = false;
    this.directorHasCustomPitch = false;
    this.directorHasCustomZoom = false;
    if (this.tableCamActive || this.tableCamLocked) {
      this.tableCamActive = false;
      this.tableCamLocked = false;
      this.setFeltTacticalBloom(false);
      this.syncForegroundHandDip();
    }
    this.directorShot = {
      activePreset: null,
      isDirectorOwned: false,
      focusSeatOrId: null,
      splitMode: 'rival_vs_felt',
      splitLayout: 'auto',
      triptychSeatIds: null,
      spotlightDim01: 0,
      secondaryFocusSeatOrId: null,
      yawOffsetRad: 0,
      pitchOffsetRad: 0,
      zoomFactor: 1.0,
      fov: this.currentCamFov,
      holdUntilMs: 0,
      gazePivotOnly: false,
      fixedEyeHeadTurn: false,
      headYawRad: 0,
      headPitchRad: 0,
      headRollRad: 0,
      steepTableOnlyOverhead: false,
      shallowDofBokeh: false,
    };
    this.updateDesiredCameraPose();
    this.lastProjectedRefScreen = [];
    if (this.directorBlendMs <= 60) {
      this.snapCurrentCameraToDesired();
    }
    this.syncForegroundHandDip();
    this.syncDirectorSeatIsolation();
    this.syncOverheadPitchFeatherFromCamera();
    this.syncDirectorHumanHandVisibility();
    if (this.directorBlendMs <= 60 && !this.isLobbyView) {
      this.onCameraProjectionChangeCb?.();
    }
  }

  private dispatchDirectorBeat(beat: DirectorGameplayBeat): void {
    const beatType = beat.type ?? beat.beat;
    const actorSeatOrId = beat.actorSeatOrId ?? beat.actorSeat;
    const targetSeatOrId = beat.targetSeatOrId ?? beat.targetSeat;
    const plan = resolveDirectorBeatPlan(beat);
    const anchors = this.partnerManager?.getDirectorSeatWorldAnchors() ?? [];
    const defaultActor = actorSeatOrId ?? beat.mascotId ?? anchors[0]?.playerId ?? 'north';

    if (beatType === 'old_maid_hover_tell' && this.partnerManager) {
      this.partnerManager.triggerOldMaidHoverTell(
        defaultActor,
        Boolean(beat.isQueenCard),
        beat.intensity ?? 1.0,
        beat.slotNormX,
      );
    }
    if (plan.triggerRiffleShuffle) {
      this.triggerRiffleShuffleCut(plan.riffleDurationMs);
    }
    if (plan.action && this.partnerManager) {
      this.partnerManager.triggerDirectorAction(defaultActor, plan.action, plan.actionDurationMs);
      if (this.cardPool) {
        this.cardPool.setRivalFanModifiers(this.partnerManager.getLiveRivalFanModifiers());
        this.cardPool.setRivalFidgetStates(this.partnerManager.getLiveRivalFidgetStates());
        if (this.lastVisualState && !this.isLobbyView) {
          this.cardPool.syncVisualState(this.lastVisualState, this.camera);
        }
      }
    }
    if (plan.expression && beatType !== 'old_maid_hover_tell' && this.partnerManager) {
      const exprTarget = actorSeatOrId ?? targetSeatOrId ?? beat.mascotId ?? defaultActor;
      this.partnerManager.triggerDirectorExpression(exprTarget, plan.expression, plan.expressionDurationMs);
    }
    if (plan.gaze && this.partnerManager) {
      this.partnerManager.setDirectorGazeTarget(defaultActor, plan.gaze);
    }
    if (plan.mood) {
      this.setAtmosphereMood(plan.mood);
    }
    if (beatType === 'hearts_queen_drop' || beatType === 'caught_old_maid') {
      this.crimsonSpotlightStingUntilMs = performance.now() + 780;
    }
    if (plan.cameraCue) {
      // Stage 10 Lead Smoking-Gun Kill (`bjSolo1p` 19 `showdown_overhead` flips & `bj_3p_settled_h1` monitor drop into 45% carpet void):
      // NEVER let `hand_showdown_start` / beat `plan.cameraCue` bypass BroadcastDirector in Blackjack, Gin Rummy, or active multi-monitor bays!
      const suppressBeatCameraCue =
        this.lastVisualState?.gameId === 'blackjack' ||
        this.lastVisualState?.gameId === 'gin_rummy' ||
        this.activeDualMonitorFeeds.length >= 2;
      // Never allow a short timed beat (e.g. hand_showdown_start / match_win with holdMs > 0) to clobber & release
      // an active indefinite (holdUntilMs === 0) Table-Cam or Showdown-Overhead lock!
      const isIndefiniteOverheadLock =
        this.directorShot.isDirectorOwned &&
        this.directorShot.holdUntilMs === 0 &&
        (this.directorShot.activePreset === 'table_cam' ||
          this.directorShot.activePreset === 'showdown_overhead');
      if (!suppressBeatCameraCue && (!isIndefiniteOverheadLock || (plan.cameraCue.holdMs ?? 0) === 0)) {
        this.setDirectorShot(plan.cameraCue);
      }
    }
  }

  public getDirectorApi(): DirectorVisualApi {
    if (this.directorApiCache) return this.directorApiCache;
    this.directorApiCache = {
      version: '2.0',
      setShot: (req: DirectorShotRequest) => this.setDirectorShot(req),
      transitionToShot: (req: DirectorShotRequest) => this.setDirectorShot(req),
      releaseCamera: (blendMs?: number) => this.releaseDirectorCamera(blendMs),
      getShotState: (): DirectorShotState => ({ ...this.directorShot }),
      getSeatAnchors: (): DirectorSeatWorldAnchor[] =>
        this.partnerManager?.getDirectorSeatWorldAnchors() ?? [],
      triggerRivalExpression: (
        seatOrId: string,
        expressionKey: DirectorExpressionKey,
        durationMs?: number,
      ) => this.partnerManager?.triggerDirectorExpression(seatOrId, expressionKey, durationMs) ?? false,
      triggerRivalAction: (
        seatOrId: string,
        actionKey: DirectorActionKey,
        durationMs?: number,
      ) => {
        const ok = this.partnerManager?.triggerDirectorAction(seatOrId, actionKey, durationMs) ?? false;
        if (ok && this.partnerManager && this.cardPool) {
          this.cardPool.setRivalFanModifiers(this.partnerManager.getLiveRivalFanModifiers());
          this.cardPool.setRivalFidgetStates(this.partnerManager.getLiveRivalFidgetStates());
          if (this.lastVisualState && !this.isLobbyView) {
            this.cardPool.syncVisualState(this.lastVisualState, this.camera);
          }
        }
        return ok;
      },
      setRivalGaze: (seatOrId: string, target: DirectorGazeTarget | null) =>
        this.partnerManager?.setDirectorGazeTarget(seatOrId, target) ?? false,
      triggerOldMaidHoverTell: (
        playerIdOrMascot: string,
        isQueenCard: boolean,
        intensity?: number,
        slotNormX?: number,
      ) =>
        this.partnerManager?.triggerOldMaidHoverTell(
          playerIdOrMascot,
          isQueenCard,
          intensity,
          slotNormX,
        ) ?? false,
      dispatchBeat: (beat: DirectorGameplayBeat) => this.dispatchDirectorBeat(beat),
      setAtmosphereMood: (mood: DirectorAtmosphereMood) => this.setAtmosphereMood(mood),
      resetAtmosphereMood: () => this.resetAtmosphereMood(),
      getAtmosphereMood: (): ResolvedAtmosphereMood => ({ ...this.currentAtmosphereMood }),
      syncPokerBlackjackVisuals: (state: PokerBlackjackVisualState | null) =>
        this.syncPokerBlackjackVisuals(state),
      triggerChipTransfer: (spec: ChipTransferSpec) => this.triggerChipTransfer(spec),
      triggerBlackjackDiscardSweep: () => this.triggerBlackjackDiscardSweep(),
      triggerBlackjackReshuffleCeremony: () => this.triggerBlackjackReshuffleCeremony(),
      getBlackjackShoeMouthWorldPos: () => this.getBlackjackShoeMouthWorldPos(),
      triggerStareDown: (seatOrId: string, tellType: StareDownTellType, durationMs?: number) =>
        this.triggerStareDown(seatOrId, tellType, durationMs),
      releaseStareDown: () => this.releaseStareDown(),
      triggerRabbitHunt: (cards: Card[]) => this.triggerRabbitHunt(cards),
      setChipDragPreview: (preview: ChipDragPreviewState | null) => this.setChipDragPreview(preview),
      getSouthChipStackScreenAnchor: () => this.getSouthChipStackScreenAnchor(),
      setTableHeatTier: (tier: 0 | 1 | 2 | 3) => this.setTableHeatTier(tier),
      triggerFeltCheckTap: (normX?: number, normY?: number) => this.triggerFeltCheckTap(normX, normY),
      triggerHoleCardFoldFlick: (bounceBackFreeCheck?: boolean) =>
        this.triggerHoleCardFoldFlick(bounceBackFreeCheck),
      triggerRiffleShuffleCut: (durationMs?: number) => this.triggerRiffleShuffleCut(durationMs),
      setHoleCardSqueeze: (cardId: string, amount01: number) =>
        this.setHoleCardSqueeze(cardId, amount01),
      clearHoleCardSqueezes: () => this.clearHoleCardSqueezes(),
      // v2.0 Mobile-First Broadcast Cinematography & Card-Theater API
      setTableCamActive: (active: boolean, locked?: boolean, blendMs?: number) =>
        this.setTableCamActive(active, locked, blendMs),
      isTableCamActive: () => this.isTableCamActive(),
      isTableCamLocked: () => this.isTableCamLocked(),
      setFeltTacticalBloom: (active: boolean) => this.setFeltTacticalBloom(active),
      triggerCameraMicroJolt: (px?: number, ms?: number) => this.triggerCameraMicroJolt(px, ms),
      triggerVenueColdOpen: (worldId?: WorldId, onComplete?: () => void) =>
        this.triggerVenueColdOpen(worldId, onComplete),
      cancelVenueColdOpen: () => this.cancelVenueColdOpen(),
      setRivalTurnHandDip: (active: boolean) => this.setRivalTurnHandDip(active),
      setRivalThinkingFidget: (seatOrId: string, intensity01: number, falsePull?: boolean) =>
        this.setRivalThinkingFidget(seatOrId, intensity01, falsePull),
      triggerBystanderReaction: (
        seatOrId: string,
        expr: DirectorExpressionKey,
        delayMs?: number,
        durationMs?: number,
      ) => this.triggerBystanderReaction(seatOrId, expr, delayMs, durationMs),
      triggerTabletopSlamImpulse: (intensity01: number) => this.triggerTabletopSlamImpulse(intensity01),
      setPileSplayInspect: (stackId: string | null) => this.setPileSplayInspect(stackId),
      triggerHeroPickupPeel: (
        card: Card,
        fromEndpoint: CardFlightEndpoint | [number, number, number] | string,
        durationMs?: number,
      ) => this.triggerHeroPickupPeel(card, fromEndpoint, durationMs),
      triggerWarSpoilsDominoFlip: (cards: Card[], stolenRoyalIds: string[], durationMs?: number) =>
        this.triggerWarSpoilsDominoFlip(cards, stolenRoyalIds, durationMs),
      setCrazyEightsBaizeWatermark: (suit: Suit | null) => this.setCrazyEightsBaizeWatermark(suit),
      setActiveWildSuit: (suit: Suit | null) => this.setCrazyEightsBaizeWatermark(suit),
      triggerFeltGhostSlip: (spec: FeltGhostSlipSpec) => this.triggerFeltGhostSlip(spec),
      // v2.0 Phase 2 Second-0 Living Lobby & Spatial Tap Targets
      setLobbyPreviewRival: (mascotId: MascotId) => this.setLobbyPreviewRival(mascotId),
      getLobbySpatialAnchors: () => this.getLobbySpatialAnchors(),
      onLobbySpatialTap: (cb: ((kind: LobbySpatialTargetKind) => void) | null) =>
        this.onLobbySpatialTap(cb),
      triggerLobbyDealTransition: (gameId: GameId, onComplete?: () => void) =>
        this.triggerLobbyDealTransition(gameId, onComplete),
      setFourColorSuits: (enabled: boolean) => this.setFourColorSuits(enabled),
      setHandVisible: (visible: boolean) => this.setHandVisible(visible),
      setXRayTableSnapshot: (snapshot: XRayTableSnapshot | null) =>
        this.setXRayTableSnapshot(snapshot),
      setRivalThinkingState: (
        seatOrId: string,
        phase: RivalThinkingPhase,
        opts?: { falsePull?: boolean; candidateSlot?: number },
      ) => this.setRivalThinkingState(seatOrId, phase, opts),
      setRivalThinkingPhase: (seatOrId: string, phase: RivalThinkingPhase) =>
        this.setRivalThinkingPhase(seatOrId, phase),
      setBystanderWatchTarget: (target: BystanderWatchTarget | null) =>
        this.setBystanderWatchTarget(target),
      triggerPlayerLaydownFollow: (durationMs?: number) => this.triggerPlayerLaydownFollow(durationMs),
      applyThumbCameraDrag: (dxPx: number, dyPx: number) => this.applyThumbCameraDrag(dxPx, dyPx),
      releaseThumbCameraDrag: (velXPxPerSec?: number, velYPxPerSec?: number) =>
        this.releaseThumbCameraDrag(velXPxPerSec, velYPxPerSec),
      setSteadicamEnabled: (enabled: boolean) => this.setSteadicamEnabled(enabled),
      setDecisionBeatLensOffset: (
        specOrFovDeltaDeg: DecisionBeatLensSpec | number | null,
        hoverYawRad?: number,
        breathingScale?: number,
      ) => this.setDecisionBeatLensOffset(specOrFovDeltaDeg, hoverYawRad, breathingScale),
      // North Star Sweep 0 + Stage 4 3-Up Multi-Viewport Scissor Feeds, Seat Departure, Hero Highlights & Audio VO RMS Lip-Sync
      setPipFeed: (spec: BroadcastPipFeedSpec | null) => this.setPipFeed(spec),
      setDualMonitorFeeds: (feeds: BroadcastMonitorFeedSpec[] | null) =>
        this.setDualMonitorFeeds(feeds),
      setMonitorFeeds: (feeds: BroadcastMonitorFeedSpec[] | null) =>
        this.setMonitorFeeds(feeds),
      getVisibleMainPassSeatIds: () => this.getVisibleMainPassSeatIds(),
      getActiveMultiFeedLayout: (): ActiveMultiFeedLayoutState => this.getActiveMultiFeedLayout(),
      setSeatDeparted: (seatOrId: string, departed: boolean, opts?: { bustReactionMs?: number }) =>
        this.setSeatDeparted(seatOrId, departed, opts),
      setHighlightedHeroCardIds: (cardIds: string[] | null) =>
        this.setHighlightedHeroCardIds(cardIds),
      setVocalEnvelopeProvider: (provider: ((mascotId?: MascotId) => number) | null) =>
        this.setVocalEnvelopeProvider(provider),
      setRivalVocalEnvelope: (seatOrId: string, amplitude01: number) =>
        this.setRivalVocalEnvelope(seatOrId, amplitude01),
      // Stage 5 C4 Superstar Wave Pillars 1, 2 & 4
      setClutchSpotlight: (level01: number) => this.setClutchSpotlight(level01),
      triggerSlowMoCardFlip: (cardId: string, holdMs?: number) =>
        this.triggerSlowMoCardFlip(cardId, holdMs),
      triggerPotSweepToSeat: (seatOrId: string, amount?: number) =>
        this.triggerPotSweepToSeat(seatOrId, amount),
      setRivalTemperament: (seatOrId: string, state: RivalTemperamentState) =>
        this.setRivalTemperament(seatOrId, state),
      triggerRivalEmoteReaction: (emote: PlayerTableEmoteId) =>
        this.triggerRivalEmoteReaction(emote),
      // Stage 6 Gameplay Clarity, Human Thinking & Impact Micro-Juice (+0 draws!)
      highlightRecentCardIds: (
        cardIds: readonly string[] | null,
        opts?: { durationMs?: number; tone?: StageArrivalHighlightTone },
      ) => this.highlightRecentCardIds(cardIds, opts),
      onRivalThinkingStart: (seatOrId: string, durationMs?: number) =>
        this.onRivalThinkingStart(seatOrId, durationMs),
      onRivalActionRelease: (seatOrId: string, targetSeatOrFelt?: string | 'felt' | 'player') =>
        this.onRivalActionRelease(seatOrId, targetSeatOrFelt),
      triggerImpactMicroJuice: (
        kind: StageImpactJuiceKind,
        opts?: { x?: number; z?: number; intensity?: number },
      ) => this.triggerImpactMicroJuice(kind, opts),
      // Stage 9 Rock-Steady Physical Storytelling & Bezel-Break APIs (`+0` draws!)
      getMonitorFeltWorldPos: (seatOrId: string) => this.getMonitorFeltWorldPos(seatOrId),
      triggerHandUpgradePulse: (cardIds: readonly string[], durationMs?: number) =>
        this.triggerHandUpgradePulse(cardIds, durationMs),
      triggerRivalCheckTap: (seatOrId: string) => this.triggerRivalCheckTap(seatOrId),
      triggerPondDrawWishFlash: (seatOrId: string) => this.triggerPondDrawWishFlash(seatOrId),
      triggerVictorySpectacle: (plan: VictoryCelebrationPlan | null) => this.triggerVictorySpectacle(plan),
    };
    const api = this.directorApiCache;
    (api as DirectorVisualApi & {
      setTargetLockSeat?: (seatOrIndex: SeatCompass | number | null) => void;
      setWinningCardSpotlight?: (cardIds: readonly string[] | null, opts?: { winnerSeatOrId?: string; dimOthers?: boolean }) => void;
      setHighlightedWinningCardIds?: (cardIds: readonly string[] | null) => void;
    }).setTargetLockSeat = (seatOrIndex: SeatCompass | number | null) =>
      this.setTargetLockSeat(seatOrIndex);
    (api as DirectorVisualApi & {
      setWinningCardSpotlight?: (cardIds: readonly string[] | null, opts?: { winnerSeatOrId?: string; dimOthers?: boolean }) => void;
      setHighlightedWinningCardIds?: (cardIds: readonly string[] | null) => void;
    }).setWinningCardSpotlight = (cardIds: readonly string[] | null, opts?: { winnerSeatOrId?: string; dimOthers?: boolean }) =>
      this.setWinningCardSpotlight(cardIds, opts);
    (api as DirectorVisualApi & {
      setHighlightedWinningCardIds?: (cardIds: readonly string[] | null) => void;
    }).setHighlightedWinningCardIds = (cardIds: readonly string[] | null) =>
      this.setHighlightedWinningCardIds(cardIds);
    return api;
  }

  /** Stage 5 C4 Pillar 1: Dims room perimeter & focuses golden overhead tungsten spotlight cone (`Plate 21`). */
  public setClutchSpotlight(level01: number): void {
    this.explicitClutchLevel01 = THREE.MathUtils.clamp(
      Number.isFinite(level01) ? level01 : 0,
      0,
      1,
    );
  }

  /**
   * Stage 14 Effort-Scaled Victory Celebration Spectacle (`VENUE_SPECTACLE_STAGING_BY_WORLD`, `+0` draws!):
   * Drives venue-authentic exterior sky/window fireworks & pelagic bioluminescent lightshows on Tier-3 marathon wins,
   * plus warm theater table spotlight & rival cheer/groan reactions on Tier 2/3 match finales.
   */
  public triggerVictorySpectacle(plan: VictoryCelebrationPlan | null): void {
    if (this.disposed) return;
    if (!plan) {
      this.activeVictoryPlan = null;
      this.victorySpectacleStartMs = -1;
      this.worldController?.setVictorySpectacle(0, 0);
      return;
    }
    const canonicalWorld = resolveWorldId(plan.worldId ?? this.activeWorldId);
    const staging = plan.venueStaging ?? VENUE_SPECTACLE_STAGING_BY_WORLD[canonicalWorld];
    this.activeVictoryPlan = { ...plan, worldId: canonicalWorld, venueStaging: staging };
    this.victorySpectacleStartMs = performance.now();
    if (plan.tier !== 'quick_hand_spark') {
      const holdMs = Math.max(1800, Math.min(4800, plan.durationMs || 3200));
      for (const rv of this.lastVisualState?.rivals ?? []) {
        this.partnerManager?.triggerDirectorExpression(rv.playerId, 'busted_groan', holdMs);
      }
    }
  }

  /** Stage 5 C4 Pillar 1: Lifts deciding River/War-4th/BJ-hole card +26mm with golden edge halo for `holdMs`, then snaps onto felt + micro-jolt! */
  public triggerSlowMoCardFlip(cardId: string, holdMs = 450): boolean {
    if (this.disposed || !cardId) return false;
    return this.cardPool.triggerSlowMoCardFlip(cardId, holdMs);
  }

  /** Stage 5 C4 Pillar 1 + Stage 7.5 [P0-BJ-CRASH]: Physically arcs the center clay pot stack straight to the winning seat (`Plate 22`)! */
  public triggerPotSweepToSeat(seatOrId: string, amount = 250): boolean {
    if (this.disposed) return false;
    const raw = (seatOrId ?? '').trim().toLowerCase();
    if (!raw || raw === 'push' || raw === 'tie' || raw === 'split' || raw === 'none') return false;
    let targetSeat: PokerSeatKey = 'south';
    if (raw === 'human' || raw === 'south' || raw === 'hero' || raw === 'you' || raw === 'player') {
      targetSeat = 'south';
    } else if (raw === 'dealer' || raw === 'house' || raw === 'banker' || raw === 'north') {
      targetSeat = 'north';
    } else {
      const anchors = this.partnerManager?.getDirectorSeatWorldAnchors() ?? [];
      const hit = this.resolveAnchorForSeatKey(raw, anchors);
      if (hit?.seat6Max) {
        targetSeat = hit.seat6Max;
      } else if (hit?.compass) {
        targetSeat = hit.compass;
      } else {
        targetSeat = normalizePokerSeatKey(raw as PokerSeatKey);
      }
    }
    const safeAmount = Math.max(25, Math.round(Number.isFinite(amount) ? amount : 250));
    // Stage 10 `[S10-RC1-GFX-01]` (`rc_09_bj4p_p448_settled.png` green `$25` chip on Dealer `3♦` KILLER):
    // In Blackjack, route House/Dealer sweeps strictly to outboard `dealer_tray` (`+0.215, -0.258`, `bj_loss` rack tuck)
    // and Player wins from `dealer_tray` -> `bj_hand_0` (`blackjack_payout`), NEVER to `north` `(0, -0.18)`!
    if (this.activePokerBlackjackMode === 'blackjack') {
      this.pokerBlackjackRig?.triggerChipTransfer(
        targetSeat === 'north'
          ? {
              from: 'bj_hand_0',
              to: 'dealer_tray',
              amount: safeAmount,
              style: 'bj_loss',
            }
          : {
              from: 'dealer_tray',
              to: 'bj_hand_0',
              amount: safeAmount,
              style: 'blackjack_payout',
            },
      );
    } else {
      this.pokerBlackjackRig?.triggerChipTransfer({
        from: 'main_pot',
        to: targetSeat,
        amount: safeAmount,
        style: 'pot_sweep',
      });
    }
    this.triggerImpactMicroJuice('pot_sweep', { x: 0, z: -0.02, intensity: 0.75 });
    // Stage 8/9: Watching rivals organically track the pot sweep directly toward the winning monitor / seat!
    const sweepAnchors = this.partnerManager?.getDirectorSeatWorldAnchors() ?? [];
    const sweepHit = targetSeat === 'south' ? null : this.resolveAnchorForSeatKey(targetSeat, sweepAnchors);
    const sweepGazeX =
      targetSeat === 'south'
        ? 0
        : this.resolveMonitorGazeX(sweepHit?.playerId ?? targetSeat, sweepHit ? sweepHit.eyeWorldPos[0] : 0);
    this.partnerManager?.trackTableFocalPoint(
      sweepGazeX,
      sweepHit ? sweepHit.eyeWorldPos[2] : 0.42,
      1.35,
      { excludeSeatOrId: sweepHit?.playerId ?? raw, kind: 'pot_sweep' },
    );
    return true;
  }

  /** Stage 5 C4 Pillar 2: Drives living rival temperament (`calm` | `tilted` | `ice_cold`) across GPU shader & breathing/tilt cadence. */
  public setRivalTemperament(seatOrId: string, state: RivalTemperamentState): boolean {
    if (this.disposed || !this.partnerManager) return false;
    return this.partnerManager.setRivalTemperament(seatOrId, state);
  }

  /** Stage 5 C4 Pillar 4: Triggers immediate species-authentic 3D visual reaction across ALL seated rivals! */
  public triggerRivalEmoteReaction(emote: PlayerTableEmoteId): number {
    if (this.disposed || !this.partnerManager) return 0;
    if (emote === 'tap_felt') {
      this.triggerFeltCheckTap(0.5, 0.62);
    }
    return this.partnerManager.triggerRivalEmoteReaction(emote);
  }

  /** Stage 6 #1: Luminous decaying golden arrival highlight rim (`1.1–1.4s`) + gentle settle lift on just-played/transferred/winning cards! */
  public highlightRecentCardIds(
    cardIds: readonly string[] | null,
    opts?: { durationMs?: number; tone?: StageArrivalHighlightTone },
  ): void {
    if (this.disposed) return;
    this.cardPool?.highlightRecentCardIds(cardIds, opts);
  }

  /** Stage 6 #2: Trigger organic pre-action human thinking body language (onset blink, downward fan glance, curious head-tilt & weight shift). */
  public onRivalThinkingStart(seatOrId: string, durationMs = 1350): boolean {
    if (this.disposed || !seatOrId) return false;
    return this.partnerManager?.onRivalThinkingStart(seatOrId, durationMs) ?? false;
  }

  /** Stage 6 #2: Crisp look-up toward target/felt & micro-nod as a rival releases a card or action. */
  public onRivalActionRelease(seatOrId: string, targetSeatOrFelt?: string | 'felt' | 'player'): boolean {
    if (this.disposed || !seatOrId) return false;
    return this.partnerManager?.onRivalActionRelease(seatOrId, targetSeatOrFelt) ?? false;
  }

  /** Stage 6 #3: Zero-extra-draw-call table-felt golden/crimson/wild pulse + smooth overhead pool swell + tactile micro-jolt! */
  public triggerImpactMicroJuice(
    kind: StageImpactJuiceKind,
    opts?: { x?: number; z?: number; intensity?: number },
  ): void {
    if (this.disposed) return;
    const x = opts?.x ?? 0.0;
    const z = opts?.z ?? 0.0;
    const mult = THREE.MathUtils.clamp(opts?.intensity ?? 1.0, 0.4, 1.4);
    const nowMs = performance.now();
    switch (kind) {
      case 'hearts_queen':
        // Stage 6 C2 + Stage 12 Producer Live P0 ("camera moves too much when cards are played"):
        // Keep rich ruby-crimson felt ripple & overhead spotlight swell with ZERO camera screen-shake jolt!
        this.worldController?.triggerFeltImpactRipple(x, z, 1.65, 0.04, 0.38, 1.05 * mult);
        this.crimsonSpotlightStingUntilMs = Math.max(this.crimsonSpotlightStingUntilMs, nowMs + 780);
        this.impactLightPulseDurMs = 660;
        this.impactLightPulseUntilMs = nowMs + 660;
        this.impactLightPulseStrength = 0.26 * mult;
        break;
      case 'wild_eight':
        this.worldController?.triggerFeltImpactRipple(x, z, 0.62, 1.55, 1.72, 0.84 * mult);
        this.impactLightPulseDurMs = 580;
        this.impactLightPulseUntilMs = nowMs + 580;
        this.impactLightPulseStrength = 0.22 * mult;
        break;
      case 'book':
      case 'pair':
      case 'pot_sweep':
      case 'win_hand':
        this.worldController?.triggerFeltImpactRipple(x, z, 1.18, 0.88, 0.24, 0.58 * mult);
        this.impactLightPulseDurMs = 560;
        this.impactLightPulseUntilMs = nowMs + 560;
        this.impactLightPulseStrength = 0.18 * mult;
        break;
      case 'war_clash':
        this.worldController?.triggerFeltImpactRipple(x, z, 1.92, 1.24, 0.42, 0.88 * mult);
        this.impactLightPulseDurMs = 560;
        this.impactLightPulseUntilMs = nowMs + 560;
        this.impactLightPulseStrength = 0.22 * mult;
        break;
      case 'go_fish_hit':
        this.worldController?.triggerFeltImpactRipple(x, z, 1.65, 1.35, 0.56, 0.64 * mult);
        this.impactLightPulseDurMs = 480;
        this.impactLightPulseUntilMs = nowMs + 480;
        this.impactLightPulseStrength = 0.16 * mult;
        break;
      case 'go_fish_pond':
        this.worldController?.triggerFeltImpactRipple(x, z, 0.48, 1.18, 1.38, 0.58 * mult);
        break;
    }
  }

  public setLayoutMode(mode: LayoutMode): void {
    this.layoutMode = mode;
    this.updateDesiredCameraPose();
    if (this.lastVisualState && !this.isLobbyView) {
      this.syncVisualState(this.lastVisualState);
    }
  }

  public setCameraMode(mode: CameraMode): void {
    // Stage 8 /grill-me Lock: 2 cameras ONLY — TV Broadcast ('eye_level') & Table View ('seated' / classic_seated).
    // Auto-map legacy 'head_turn_pov' and 'topdown' saves cleanly onto 'seated' so 04b Horseshoe & old saves stay intact!
    const normalizedMode: CameraMode =
      mode === 'head_turn_pov' || mode === 'topdown' ? 'seated' : mode;
    this.cameraMode = normalizedMode;
    this.orbitYawRad = 0;
    this.orbitPitchRad = 0;
    this.cameraZoomFactor = 1.0;
    this.manualOrbitHoldUntilMs = 0;
    this.thumbLeanOverhead01 = 0;
    // Stage 8 [S8-LIVE-P0-01]: ONLY clear active PiP / Dual Monitors / Director shots when switching AWAY from TV Broadcast ('eye_level')
    // into Table View ('seated')! Calling setCameraMode('eye_level') while Dual Monitors are live must NEVER hollow out the monitors!
    if (normalizedMode !== 'eye_level') {
      if (this.tableCamActive || this.tableCamLocked) {
        this.tableCamActive = false;
        this.tableCamLocked = false;
        this.setFeltTacticalBloom(false);
      }
      if (this.activePipFeed || this.activeDualMonitorFeeds.length > 0) {
        this.activePipFeed = null;
        this.activeDualMonitorFeeds = [];
      }
      if (this.directorShot.isDirectorOwned) {
        this.releaseDirectorCamera(60);
      }
    }
    this.updateDesiredCameraPose();
    this.syncDirectorSeatIsolation();
    this.syncOverheadPitchFeatherFromCamera();
    this.syncDirectorHumanHandVisibility();
    if (this.lastVisualState && !this.isLobbyView) {
      this.syncVisualState(this.lastVisualState);
    }
  }

  public getCameraMode(): CameraMode {
    return this.cameraMode;
  }

  public hasCustomCameraOrbit(): boolean {
    return (
      Math.abs(this.orbitYawRad) > 0.02 ||
      Math.abs(this.orbitPitchRad) > 0.02 ||
      Math.abs(this.cameraZoomFactor - 1.0) > 0.03
    );
  }

  public resetCameraOrbitAndZoom(): void {
    this.orbitYawRad = 0;
    this.orbitPitchRad = 0;
    this.cameraZoomFactor = 1.0;
    this.manualOrbitHoldUntilMs = 0;
    this.manualFocusSeat = null;
    this.updateDesiredCameraPose();
  }

  public resetCameraView(): void {
    this.resetCameraOrbitAndZoom();
  }

  public setCameraOrbitAndZoom(yawRad: number, pitchRad: number, zoomFactor?: number): void {
    this.orbitYawRad = THREE.MathUtils.clamp(yawRad, -0.62, 0.62);
    this.orbitPitchRad = THREE.MathUtils.clamp(pitchRad, -0.20, 0.24);
    if (zoomFactor !== undefined) {
      this.cameraZoomFactor = THREE.MathUtils.clamp(zoomFactor, 0.72, 1.36);
    }
    this.updateDesiredCameraPose();
  }

  public focusSeatCompass(compass: SeatCompass | null): void {
    if (compass === null) {
      this.manualFocusSeat = null;
    } else {
      this.manualFocusSeat = this.manualFocusSeat === compass ? null : compass;
    }
    this.orbitYawRad = 0;
    this.orbitPitchRad = 0;
    this.cameraZoomFactor = 1.0;
    this.manualOrbitHoldUntilMs = 0;
    this.updateDesiredCameraPose();
  }

  /**
   * Go Fish Portrait Opponent Target-Lock ("Ask Cam"):
   * Smoothly swings the Broadcast Steadicam onto the locked opponent (by SeatCompass or rival index 0..N-1)
   * and aims a subtle warm-brass accent focus glow onto their 3D seat. Pass null or 'south' to release.
   */
  public setTargetLockSeat(seatOrIndex: SeatCompass | number | null): void {
    let resolved: SeatCompass | null = null;
    if (seatOrIndex === null || seatOrIndex === 'south') {
      resolved = null;
    } else if (typeof seatOrIndex === 'number') {
      const rivals = this.lastVisualState?.rivals ?? [];
      if (seatOrIndex >= 0 && seatOrIndex < rivals.length) {
        resolved = this.resolveRivalCompass(rivals[seatOrIndex], seatOrIndex, rivals.length);
      } else if (seatOrIndex === 0) {
        resolved = rivals.length <= 1 ? 'north' : 'west';
      } else if (seatOrIndex === 1) {
        resolved = rivals.length === 2 ? 'east' : 'north';
      } else if (seatOrIndex === 2) {
        resolved = 'east';
      }
    } else {
      const rivals = this.lastVisualState?.rivals ?? [];
      if (rivals.length > 0) {
        const hasRequestedSeat = rivals.some(
          (r, i) => this.resolveRivalCompass(r, i, rivals.length) === seatOrIndex,
        );
        resolved = hasRequestedSeat
          ? seatOrIndex
          : this.resolveRivalCompass(rivals[0], 0, rivals.length);
      } else {
        resolved = seatOrIndex;
      }
    }
    if (this.targetLockSeat === resolved) return;
    this.targetLockSeat = resolved;
    this.orbitYawRad = 0;
    this.orbitPitchRad = 0;
    this.cameraZoomFactor = 1.0;
    this.manualOrbitHoldUntilMs = 0;
    // Release ONLY a lingering cold-open / establishing Director intro shot so Go Fish Ask-Cam locks cleanly,
    // NEVER clobbering active Showrunner broadcast shots (`player_ots`, `side_duel_angle`, `split_screen_duel`, etc.)!
    if (
      resolved &&
      this.directorShot.isDirectorOwned &&
      !this.tableCamActive &&
      (this.directorShot.activePreset === 'cold_open' || this.directorShot.activePreset === 'establishing')
    ) {
      this.directorShot.isDirectorOwned = false;
      this.directorShot.activePreset = null;
      this.directorShot.focusSeatOrId = null;
    }
    // Only trigger motivated eye contact when actively switching target across multiple rivals (3P/4P),
    // NEVER locking a 1v1 Go Fish opponent into a permanent creepy stare!
    if (resolved && this.partnerManager && (this.lastVisualState?.rivals.length ?? 0) > 1) {
      this.partnerManager.setDirectorGazeTarget(resolved, 'player');
    }
    this.updateDesiredCameraPose();
    this.syncDirectorSeatIsolation();
  }

  public getCameraFocusState(): CameraFocusState {
    return {
      activeFocusSeat: this.activeFocusSeat,
      manualFocusSeat: this.manualFocusSeat,
      effectiveYawRad: this.effectiveFocusYawRad,
      orbitYawRad: this.orbitYawRad,
      cameraMode: this.cameraMode,
    };
  }

  public setOnCameraProjectionChange(cb: (() => void) | null): void {
    this.onCameraProjectionChangeCb = cb;
  }

  public cycleCameraMode(): CameraMode {
    if (this.hasCustomCameraOrbit()) {
      this.resetCameraOrbitAndZoom();
      return this.cameraMode;
    }
    // Stage 8 /grill-me Lock: 2 Cameras ONLY — TV Broadcast ('eye_level') <-> Table View ('seated')!
    const next: CameraMode = this.cameraMode === 'seated' ? 'eye_level' : 'seated';
    this.setCameraMode(next);
    return next;
  }

  public setPartnerDebugExpression(
    playerIdOrIndex: string | number,
    opts: {
      blink?: number | null;
      gaze?: [number, number] | null;
      posture?: PartnerDecisionPosture;
    },
  ): void {
    this.partnerManager?.setPartnerDebugExpression(playerIdOrIndex, opts);
  }

  public setLobbyMode(isLobby: boolean): void {
    if (this.isLobbyView === isLobby) return;
    this.cancelLobbyDealTransition();
    this.lobbyPointerDown = null;
    this.isLobbyView = isLobby;
    if (isLobby) {
      this.partnerManager?.setBlackjackDealerActive(false);
    } else {
      this.lastLobbyVisualState = null;
      // Stage 7 [BUG-GFX-03]: Reset QualityGovernor warmup when entering live gameplay from Lobby + guard async HD atlas upgrade!
      this.governor?.resetWarmup(performance.now(), 3500);
      if (this.atlasComposer && this.cardPool && this.governor) {
        const lobbyExitSeq = this.themeSeq;
        void this.atlasComposer
          .ensureDeckAtlas(this.activeDeckId, {
            jumboIndex: this.jumboIndex,
            qualityTier: this.governor.getEffectiveTier(),
            customBackDataUrl: this.customBackUrl,
            equippedTrimId: this.equippedTrimId,
            fourColorSuits: this.fourColorSuits,
            squeezeFourCorner: false,
            preferCompactAtlas: false,
          })
          .then((atlasTex) => {
            if (!this.disposed && lobbyExitSeq === this.themeSeq && this.cardPool && this.atlasComposer) {
              const backRect = getCardBackUvRect();
              this.pokerBlackjackRig?.setDeckBackTexture(
                atlasTex,
                new THREE.Vector4(backRect[0], backRect[1], backRect[2], backRect[3]),
              );
              this.cardPool.setAtlasTexture(atlasTex, this.atlasComposer);
              this.governor?.resetWarmup(performance.now(), 2500);
            }
          });
      }
    }
    this.handFocusLatched = false;
    this.stagedHandCard = null;
    this.setHoveredHandCard(null);
    this.cancelActiveGesture();
    if (isLobby) {
      this.tableLayoutMode = 'classic_4';
      this.worldController?.setTableLayoutMode('classic_4');
      this.lastVisualState = null;
      this.manualFocusSeat = null;
      this.targetLockSeat = null;
      this.currentAskSpotBlend = 0;
      this.activeFocusSeat = 'south';
      this.effectiveFocusYawRad = 0;
      this.lastTurnIdentityKey = '';
      this.orbitYawRad = 0;
      this.orbitPitchRad = 0;
      this.cameraZoomFactor = 1.0;
      this.manualOrbitHoldUntilMs = 0;
      this.lastProjectedRefScreen = [];
      this.coldOpenState = null;
      this.cameraMicroJolt = null;
      this.tableCamActive = false;
      this.tableCamLocked = false;
      this.rivalTurnHandDipActive = false;
      this.worldController?.setFeltTacticalBloom(false);
      this.worldController?.setCrazyEightsBaizeWatermark(null);
      this.partnerManager?.setOverheadPitchFeather(0);
      // Stage 7 [GFX-BUG-26 / S7-EXEC-02]: Restore Overhead-hidden decor props (Pullman leather mat, lamp, tea glass, chairs),
      // clear stale Director pass isolation/hidden rivals, snap Lobby camera cleanly BEFORE syncing 4 Aces & Collector Tuck Box!
      this.worldController?.setOverheadChairHide(false);
      this.worldController?.setTableDecorativePropsVisible(true);
      this.cardPool?.setTableCamOverheadFlatten(0);
      this.cardPool?.setDirectorPassIsolation(null);
      this.cardPool?.setDirectorHiddenRivalIds(new Set());
      this.cardPool?.setForegroundHandDipPx(0);
      this.cardPool?.setPileSplayInspect(null);
      this.cardPool?.setXRayTableSnapshot(null);
      this.cardPool?.resetTransientAnimations();
      this.userHandVisible = true;
      this.activePipFeed = null;
      this.activeDualMonitorFeeds = [];
      this.departedSeatKeys.clear();
      this.highlightedHeroCardIds.clear();
      for (const anchor of this.partnerManager?.getDirectorSeatWorldAnchors() ?? []) {
        this.partnerManager?.setSeatDeparted(anchor.playerId, false, { bustReactionMs: 0 });
      }
      this.releaseDirectorCamera(0);
      this.resetAtmosphereMood();
      this.syncPokerBlackjackVisuals(null);
      this.activePokerBlackjackMode = 'inactive';
      this.syncDirectorSeatIsolation();
    }
    this.syncStageVisibility();
    if (isLobby && this.camera && this.container) {
      this.snapCurrentCameraToDesired();
      this.syncLobbyPreviewCards();
    }
  }

  public async triggerLobbyDealFlight(gameId: GameId = 'go_fish'): Promise<void> {
    if (!this.isLobbyView || this.disposed) return;
    await new Promise<void>((resolve) => {
      this.triggerLobbyDealTransition(gameId, resolve);
    });
  }

  public setQualityTier(tier: QualityTier): void {
    this.governor?.setTier(tier);
    const s = this.governor.getSettings();
    if (this.renderer) {
      this.governor.applyToRenderer(this.renderer, this.keyDirLight, this.scene);
      this.worldController.setParticleScale(s.particleScale);
      this.cinemaPost?.setQualityTier(this.governor.getEffectiveTier());
    }
  }

  public getHandCardScreenBounds(): HandCardScreenBound[] {
    if (!this.renderer || !this.camera || !this.cardPool || this.isLobbyView) return [];
    const rect = this.renderer.domElement.getBoundingClientRect();
    return this.cardPool.getHandCardScreenBounds(this.camera, rect);
  }

  public getTableStackScreenBounds(): TableStackScreenBound[] {
    if (!this.renderer || !this.camera || !this.cardPool || this.isLobbyView) return [];
    const rect = this.renderer.domElement.getBoundingClientRect();
    return this.cardPool.getTableStackScreenBounds(this.camera, rect);
  }

  public getSceneVisibilitySnapshot(): {
    seatBackCenter: boolean;
    seatBackLeft: boolean;
    seatBackRight: boolean;
    passEnvelopeVisible: boolean;
  } {
    let seatBackCenter = false;
    let seatBackLeft = false;
    let seatBackRight = false;
    let passEnvelopeVisible = false;
    this.scene?.traverse((obj) => {
      if (obj.name === 'SeatBack_Center') seatBackCenter = obj.visible;
      else if (obj.name === 'SeatBack_Left') seatBackLeft = obj.visible;
      else if (obj.name === 'SeatBack_Right') seatBackRight = obj.visible;
      else if (obj.name === 'PassEnvelopeLabel') {
        passEnvelopeVisible = Boolean(obj.parent?.visible && obj.visible);
      }
    });
    return {
      seatBackCenter,
      seatBackLeft,
      seatBackRight,
      passEnvelopeVisible,
    };
  }

  public setTableLayoutMode(mode: TableLayoutMode): void {
    this.tableLayoutMode = mode;
    this.worldController?.setTableLayoutMode(mode);
    if (!this.isLobbyView && this.lastVisualState) {
      this.worldController?.setActiveSeatCount(this.lastVisualState.rivals.length);
    }
    this.hideRetiredDiegeticTableProps(this.shouldHidePondPebble());
    this.updateDesiredCameraPose();
    if (this.camera && this.container) {
      this.snapCurrentCameraToDesired();
    }
    if (this.isLobbyView) {
      this.syncLobbyPreviewCards();
    } else if (this.lastVisualState) {
      this.syncVisualState(this.lastVisualState);
    }
  }

  public getTableLayoutMode(): TableLayoutMode {
    return this.tableLayoutMode;
  }

  public getPokerTableDebugState(): PokerTableDebugState {
    const fallbackW = Math.max(320, this.container?.clientWidth || window.innerWidth || 1280);
    const fallbackH = Math.max(240, this.container?.clientHeight || window.innerHeight || 800);
    const rect = this.renderer?.domElement?.getBoundingClientRect();
    const width = rect && rect.width > 0 ? Math.round(rect.width) : fallbackW;
    const height = rect && rect.height > 0 ? Math.round(rect.height) : fallbackH;
    const left = rect && rect.width > 0 ? rect.left : 0;
    const top = rect && rect.height > 0 ? rect.top : 0;

    if (this.scene && this.camera) {
      this.scene.updateMatrixWorld(true);
      this.camera.updateMatrixWorld(true);
    }

    const tmp = new THREE.Vector3();
    const projectPoint = (pt: readonly [number, number, number]): ScreenPoint2D & { inBounds: boolean } => {
      if (!this.camera) return { x: 0, y: 0, inBounds: false };
      tmp.set(pt[0], pt[1], pt[2]).project(this.camera);
      const sx = left + (tmp.x * 0.5 + 0.5) * width;
      const sy = top + (-tmp.y * 0.5 + 0.5) * height;
      const inBounds =
        tmp.z >= -1 &&
        tmp.z <= 1 &&
        sx >= left + 4 &&
        sx <= left + width - 4 &&
        sy >= top + 4 &&
        sy <= top + height - 4;
      return {
        x: Math.round(sx * 10) / 10,
        y: Math.round(sy * 10) / 10,
        inBounds,
      };
    };

    const projectCornersBox = (
      corners3D: ReadonlyArray<readonly [number, number, number]>,
    ) => {
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      const corners: Array<ScreenPoint2D & { inBounds: boolean }> = [];
      for (const c of corners3D) {
        const p = projectPoint(c);
        corners.push(p);
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
      return {
        minX: Number.isFinite(minX) ? minX : 0,
        maxX: Number.isFinite(maxX) ? maxX : 0,
        minY: Number.isFinite(minY) ? minY : 0,
        maxY: Number.isFinite(maxY) ? maxY : 0,
        corners,
      };
    };

    const is6Max = this.tableLayoutMode === 'poker_6max';
    const tx = is6Max ? 0.58 : 0.46;
    const tz = is6Max ? 0.38 : 0.37;
    const tableCornerScreenBounds = projectCornersBox([
      [-tx, 0, -tz],
      [tx, 0, -tz],
      [tx, 0, tz],
      [-tx, 0, tz],
    ]);

    const chairMinZ = -0.785;
    const chairMaxZ = is6Max ? 0.36 : 0.20;
    const chairHalfX = is6Max ? 1.01 : 0.945;
    const chairCornerScreenBounds = projectCornersBox([
      [-chairHalfX, -0.74, chairMinZ],
      [chairHalfX, -0.74, chairMinZ],
      [chairHalfX, -0.74, chairMaxZ],
      [-chairHalfX, -0.74, chairMaxZ],
      [-chairHalfX, 0.48, chairMinZ],
      [chairHalfX, 0.48, chairMinZ],
      [chairHalfX, 0.48, chairMaxZ],
      [-chairHalfX, 0.48, chairMaxZ],
    ]);

    const diag = this.worldController.getLivingWorldDiagnostics();
    const anchors = this.worldController.getPokerAnchors();
    const southPose = this.worldController.getSouthSeatPose();
    const rivalCount = is6Max
      ? 5
      : (Math.max(1, Math.min(3, this.lastVisualState?.rivals.length ?? 3)) as 1 | 2 | 3);
    const rivalPoses = this.worldController.getActiveSeatPoses(rivalCount);
    const seatScreenAnchors: PokerSeatScreenAnchor[] = [southPose, ...rivalPoses]
      .filter((pose): pose is NonNullable<typeof pose> => Boolean(pose))
      .map((pose) => ({
        compass: pose.compass6Max ?? 'north',
        seatPos: projectPoint(pose.seatPos),
        handAnchorPos: projectPoint(pose.handAnchorPos),
        betZonePos: projectPoint(pose.betZonePos ?? pose.handAnchorPos),
        stackPos: projectPoint(pose.stackPos ?? pose.forearmsPos ?? pose.handAnchorPos),
        dealerPuckPos: pose.dealerPuckPos ? projectPoint(pose.dealerPuckPos) : undefined,
      }));

    const communitySlotScreenAnchors = anchors.communitySlots.map((slot) => projectPoint(slot));
    const mainPotScreenAnchor = projectPoint(anchors.mainPotPos);

    return {
      worldId: diag.worldId,
      tableLayoutMode: this.tableLayoutMode,
      viewport: { width, height },
      drawCalls: this.lastRenderDrawCalls || this.lastTelemetry.drawCalls,
      triangles: this.lastRenderTriangles || this.lastTelemetry.triangles,
      isRealTimeLivingWorld: diag.isRealTimeLivingWorld,
      hasStaticPhotoBackdrop: diag.hasStaticPhotoBackdrop,
      animatedUniformTime: diag.animatedUniformTime,
      tableCornerScreenBounds,
      chairCornerScreenBounds,
      seatScreenAnchors,
      communitySlotScreenAnchors,
      mainPotScreenAnchor,
    };
  }

  public getBackdropState(): { url: string; isFallback: boolean } {
    return this.worldController?.getBackdropState() ?? { url: '', isFallback: false };
  }

  public getPerfTelemetry(): ClassicsPerfTelemetry {
    return { ...this.lastTelemetry };
  }

  public getProjectedTargets(): Array<{ kind: string; id: string; x: number; y: number }> {
    if (!this.renderer || !this.camera) return [];
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return [];
    this.scene.updateMatrixWorld(true);
    this.camera.updateMatrixWorld(true);

    const out: Array<{ kind: string; id: string; x: number; y: number }> = [];

    if (this.isLobbyView) {
      // Return exact screen centers of upright StartScreenHub blades & utility tabs
      document.querySelectorAll<HTMLElement>('[data-game-id]').forEach((el) => {
        const gid = el.dataset.gameId;
        const r = el.getBoundingClientRect();
        if (gid && r.width > 2 && r.height > 2) {
          out.push({
            kind: 'lobby_game',
            id: gid,
            x: Math.round(r.left + r.width * 0.5),
            y: Math.round(r.top + r.height * 0.5),
          });
        }
      });
      document.querySelectorAll<HTMLElement>('[data-lobby-util]').forEach((el) => {
        const uid = el.dataset.lobbyUtil;
        const r = el.getBoundingClientRect();
        if (uid && r.width > 2 && r.height > 2) {
          out.push({
            kind: 'lobby_utility',
            id: uid,
            x: Math.round(r.left + r.width * 0.5),
            y: Math.round(r.top + r.height * 0.5),
          });
        }
      });
      return out;
    }

    const wp = new THREE.Vector3();
    const projectObj = (obj: THREE.Object3D, kind: string, id: string) => {
      if (!obj.visible) return;
      obj.getWorldPosition(wp);
      wp.project(this.camera);
      if (wp.z < -1 || wp.z > 1) return;
      const x = rect.left + (wp.x * 0.5 + 0.5) * rect.width;
      const y = rect.top + (-wp.y * 0.5 + 0.5) * rect.height;
      out.push({ kind, id, x: Math.round(x), y: Math.round(y) });
    };

    const blindPickView = this.resolveBlindSlotPickCameraAndRect(rect);
    for (const target of this.cardPool.getProjectedRivalBlindSlotTargets(
      blindPickView.cam,
      blindPickView.rect,
    )) {
      out.push(target);
    }
    for (const obj of this.cardPool.getRaycastProxies()) {
      const cp = obj.userData.cardHitProxy as CardHitProxy | undefined;
      if (cp && cp.kind !== 'rival_blind_slot') projectObj(obj, cp.kind, cp.key);
    }
    for (const obj of this.worldController.getControlRaycastProxies()) {
      const dc = obj.userData.diegeticControlHit as DiegeticControlHit | undefined;
      if (dc === 'pond_pebble') projectObj(obj, 'diegetic_control', dc);
    }
    document.querySelectorAll<HTMLElement>('[data-rival-seat]').forEach((el) => {
      const rid = el.dataset.rivalSeat;
      const r = el.getBoundingClientRect();
      if (rid && r.width > 2 && r.height > 2) {
        out.push({
          kind: 'rival_seat',
          id: rid,
          x: Math.round(r.left + r.width * 0.5),
          y: Math.round(r.top + r.height * 0.5),
        });
      }
    });
    return out;
  }

  public getSeatScreenProjections(): SeatScreenProjection[] {
    if (!this.renderer || !this.camera || !this.partnerManager || this.isLobbyView) return [];
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return [];
    this.scene.updateMatrixWorld(true);
    this.camera.updateMatrixWorld(true);

    const isOverheadView =
      this.tableCamActive ||
      (this.directorShot.isDirectorOwned &&
        (this.directorShot.activePreset === 'table_cam' ||
          this.directorShot.activePreset === 'showdown_overhead'));
    const boundsList = this.partnerManager.getPartnerHeadWorldBounds(isOverheadView);
    const proj = new THREE.Vector3();
    const viewPos = new THREE.Vector3();

    const isNarrowPortrait = rect.width < 520 && rect.height > rect.width;
    const isShortLandscapeViewport = rect.height < 500 && rect.width > rect.height;
    const isDesktopViewport = rect.width >= 900 && rect.height >= 540;
    const isDollyShot =
      this.directorShot.isDirectorOwned &&
      (this.directorShot.activePreset === 'eyes_over_cards' ||
        this.directorShot.activePreset === 'whip_pan_chain' ||
        this.directorShot.activePreset === 'close_up_rival');
    const isWideEstablishing =
      this.directorShot.isDirectorOwned &&
      (this.directorShot.activePreset === 'establishing' ||
        this.directorShot.activePreset === 'cold_open');

    // Pass 1: Project true un-eroded 3D head corners -> safeHeadRect (0px erosion — NEVER shrunk or faked!)
    const rawEntries = boundsList.map((hb) => {
      let rawMinX = Infinity;
      let rawMaxX = -Infinity;
      let rawMinY = Infinity;
      let rawMaxY = -Infinity;
      for (const corner of hb.corners) {
        proj.copy(corner).project(this.camera);
        if (proj.z > 1) continue;
        const sx = rect.left + (proj.x * 0.5 + 0.5) * rect.width;
        const sy = rect.top + (-proj.y * 0.5 + 0.5) * rect.height;
        if (sx < rawMinX) rawMinX = sx;
        if (sx > rawMaxX) rawMaxX = sx;
        if (sy < rawMinY) rawMinY = sy;
        if (sy > rawMaxY) rawMaxY = sy;
      }
      if (!Number.isFinite(rawMinX)) {
        proj.copy(hb.center).project(this.camera);
        const cx = rect.left + (proj.x * 0.5 + 0.5) * rect.width;
        const cy = rect.top + (-proj.y * 0.5 + 0.5) * rect.height;
        rawMinX = cx - 24;
        rawMaxX = cx + 24;
        rawMinY = cy - 24;
        rawMaxY = cy + 24;
      }
      viewPos.copy(hb.center).applyMatrix4(this.camera.matrixWorldInverse);
      proj.copy(hb.center).project(this.camera);
      const isBehindCam = viewPos.z >= -0.05 || proj.z > 1;
      const rawNdcX = isBehindCam ? (viewPos.x >= 0 ? 2.0 : -2.0) : proj.x;
      const rawAnchorX = rect.left + (rawNdcX * 0.5 + 0.5) * rect.width;
      const rawAnchorY = rect.top + (-proj.y * 0.5 + 0.5) * rect.height;
      const safeHeadRect: SafeHeadRect = {
        left: rawMinX,
        top: rawMinY,
        right: rawMaxX,
        bottom: rawMaxY,
        minX: rawMinX,
        maxX: rawMaxX,
        minY: rawMinY,
        maxY: rawMaxY,
      };
      return {
        hb,
        rawMinX,
        rawMaxX,
        rawMinY,
        rawMaxY,
        isBehindCam,
        rawNdcX,
        rawAnchorX,
        rawAnchorY,
        safeHeadRect,
      };
    });

    const solveSafeNameplateAnchor = (
      entryIdx: number,
      compass: SeatCompass,
      ownHead: SafeHeadRect,
    ): SafeNameplateAnchor => {
      const margin = 10; // >= 8px strict clearance outside safeHeadRect
      const plateHalfW = isShortLandscapeViewport ? 48 : 54;
      const plateHalfH = 13;
      const topSafeY =
        rect.top +
        (isDesktopViewport
          ? 14
          : isShortLandscapeViewport
            ? 14
            : 52);
      const botSafeY = rect.bottom - (isShortLandscapeViewport ? 36 : 72);
      const cx = (ownHead.left + ownHead.right) * 0.5;
      const cy = (ownHead.top + ownHead.bottom) * 0.5;

      const buildCandidate = (side: SafeNameplateAnchor['side']): SafeNameplateAnchor => {
        const prefer: SafeNameplateAnchor['prefer'] =
          side === 'top' ? 'above' : side === 'bottom' ? 'below' : side;
        if (side === 'top') {
          return {
            x: THREE.MathUtils.clamp(cx, rect.left + plateHalfW + 8, rect.right - plateHalfW - 8),
            y: ownHead.top - margin - plateHalfH,
            side,
            prefer,
          };
        }
        if (side === 'bottom') {
          return {
            x: THREE.MathUtils.clamp(cx, rect.left + plateHalfW + 8, rect.right - plateHalfW - 8),
            y: ownHead.bottom + margin + plateHalfH,
            side,
            prefer,
          };
        }
        if (side === 'left') {
          return {
            x: ownHead.left - margin - plateHalfW,
            y: THREE.MathUtils.clamp(cy, topSafeY + plateHalfH, botSafeY - plateHalfH),
            side,
            prefer,
          };
        }
        return {
          x: ownHead.right + margin + plateHalfW,
          y: THREE.MathUtils.clamp(cy, topSafeY + plateHalfH, botSafeY - plateHalfH),
          side,
          prefer,
        };
      };

      const preferredOrder: Array<SafeNameplateAnchor['side']> = isDesktopViewport
        ? compass === 'west'
          ? ['top', 'left', 'right']
          : compass === 'east'
            ? ['top', 'right', 'left']
            : ['top', 'left', 'right']
        : isShortLandscapeViewport
          ? compass === 'west'
            ? ['top', 'left', 'right']
            : compass === 'east'
              ? ['top', 'right', 'left']
              : ['top', 'left', 'right']
          : compass === 'west'
            ? ['top', 'left', 'right']
            : compass === 'east'
              ? ['top', 'right', 'left']
              : ['top', 'right', 'left'];

      const overlapAreaAgainstHeads = (cand: SafeNameplateAnchor): number => {
        const l = cand.x - plateHalfW;
        const r = cand.x + plateHalfW;
        const t = cand.y - plateHalfH;
        const b = cand.y + plateHalfH;
        let area = 0;
        for (let j = 0; j < rawEntries.length; j += 1) {
          const h = rawEntries[j].safeHeadRect;
          const pad = j === entryIdx ? 8 : 8;
          const ox = Math.max(0, Math.min(r, h.right + pad) - Math.max(l, h.left - pad));
          const oy = Math.max(0, Math.min(b, h.bottom + pad) - Math.max(t, h.top - pad));
          area += ox * oy;
        }
        return area;
      };

      const midScreenX = rect.left + rect.width * 0.5;
      let bestCand = buildCandidate(preferredOrder[0]);
      let bestScore = Infinity;
      for (const side of preferredOrder) {
        const cand = buildCandidate(side);
        const headOverlap = overlapAreaAgainstHeads(cand);
        const outLeft = Math.max(0, rect.left + 8 - (cand.x - plateHalfW));
        const outRight = Math.max(0, cand.x + plateHalfW - (rect.right - 8));
        const outTop = Math.max(0, topSafeY - (cand.y - plateHalfH));
        const outBot = Math.max(0, cand.y + plateHalfH - botSafeY);
        const clipPenalty = (outLeft + outRight + outTop + outBot) * 40;
        // Strict side-hemisphere invariant: West nameplate NEVER crosses into East half & East NEVER crosses into West half!
        const crossHalfPenalty =
          (compass === 'west' && cand.x > midScreenX - 24) ||
          (compass === 'east' && cand.x < midScreenX + 24)
            ? 50000
            : 0;
        const score = headOverlap * 10 + clipPenalty + crossHalfPenalty;
        if (score === 0) {
          return cand;
        }
        if (score < bestScore) {
          bestScore = score;
          bestCand = cand;
        }
      }
      return bestCand;
    };

    const out: SeatScreenProjection[] = [];
    for (let idx = 0; idx < rawEntries.length; idx += 1) {
      const entry = rawEntries[idx];
      const { hb, isBehindCam, rawNdcX, rawAnchorX, rawAnchorY, safeHeadRect } = entry;
      let minX = entry.rawMinX;
      let maxX = entry.rawMaxX;
      let minY = entry.rawMinY;
      let maxY = entry.rawMaxY;
      let anchorX = rawAnchorX;
      const anchorY = rawAnchorY;
      const safeNameplateAnchor = solveSafeNameplateAnchor(idx, hb.compass, safeHeadRect);

      if (isNarrowPortrait) {
        if (isWideEstablishing) {
          // Preserve wide-establishing Portrait 3-seat separation while keeping safeHeadRect 100% un-eroded!
          const northFloorY = rect.top + Math.round(Math.min(162, rect.height * 0.195));
          const sideBandY = rect.top + Math.round(Math.min(126, rect.height * 0.155));
          if (hb.compass === 'north') {
            const headSpanY = Math.max(0, maxY - minY);
            minY = Math.max(northFloorY, Math.min(anchorY - 10, minY + headSpanY * 0.16));
            minX = rect.left + rect.width * 0.31;
            maxX = rect.left + rect.width * 0.69;
          } else {
            minY = Math.max(sideBandY - 8, Math.min(minY - 10, sideBandY));
            if (hb.compass === 'west') {
              anchorX = Math.max(rect.left + 14, Math.min(anchorX, rect.left + rect.width * 0.14));
              minX = Math.max(rect.left + 8, Math.min(minX, rect.left + rect.width * 0.06));
              maxX = Math.min(rect.left + rect.width * 0.30, Math.max(maxX, anchorX + 24));
            } else if (hb.compass === 'east') {
              anchorX = Math.min(
                rect.right - 14,
                Math.max(anchorX, rect.left + rect.width * 0.865) + 3,
              );
              minX = Math.max(rect.left + rect.width * 0.70, minX + 3);
              maxX = Math.min(rect.right - 8, Math.max(maxX, anchorX));
            }
          }
        }
      } else if (isDesktopViewport) {
        // Desktop 1280x800+: keep honest projected bounds & true head center without shifting onto faces
        anchorX = rawAnchorX;
      }
      // NOTE: Short Mobile Landscape (<500px) uses 100% honest projected 3D bounds & safeHeadRect (deleted fake hardcoded boxes!)

      if (isOverheadView) {
        if (hb.compass === 'north') {
          anchorX = rect.left + rect.width * 0.50;
          const rimLineY = rect.top + (isNarrowPortrait ? Math.min(124, Math.round(rect.height * 0.148)) : 52);
          minX = anchorX - 64;
          maxX = anchorX + 64;
          minY = rimLineY;
          maxY = rimLineY + 2;
          out.push({
            playerId: hb.playerId,
            compass: hb.compass,
            headBounds: { minX, maxX, minY, maxY },
            safeHeadRect,
            safeNameplateAnchor: {
              x: anchorX,
              y: Math.max(rect.top + 20, rimLineY - 22),
              side: 'top',
              prefer: 'above',
            },
            anchorX,
            anchorY: Math.max(rect.top + 14, rimLineY - 24),
            isOffscreenLeft: false,
            isOffscreenRight: false,
          });
          continue;
        }
        if (isNarrowPortrait) {
          out.push({
            playerId: hb.playerId,
            compass: hb.compass,
            headBounds: { minX, maxX, minY, maxY },
            safeHeadRect,
            safeNameplateAnchor,
            anchorX: hb.compass === 'west' ? rect.left - 80 : rect.right + 80,
            anchorY,
            isOffscreenLeft: hb.compass === 'west',
            isOffscreenRight: hb.compass === 'east',
          });
          continue;
        }
        const sideAnchorX = hb.compass === 'west' ? rect.left + 86 : rect.right - 86;
        const sideTopY = rect.top + Math.round(rect.height * 0.44);
        out.push({
          playerId: hb.playerId,
          compass: hb.compass,
          headBounds: {
            minX: sideAnchorX - 62,
            maxX: sideAnchorX + 62,
            minY: sideTopY,
            maxY: sideTopY + 28,
          },
          safeHeadRect,
          safeNameplateAnchor: {
            x: sideAnchorX,
            y: sideTopY + 14,
            side: hb.compass === 'west' ? 'left' : 'right',
          },
          anchorX: sideAnchorX,
          anchorY: sideTopY + 14,
          isOffscreenLeft: false,
          isOffscreenRight: false,
        });
        continue;
      }

      const isWhipPan =
        this.directorShot.isDirectorOwned && this.directorShot.activePreset === 'whip_pan_chain';
      const portraitOffPad = isWhipPan ? -12 : 36;
      const dollyEdgeClippedLeft =
        isDollyShot && hb.compass === 'west' && (isBehindCam || rawNdcX < -0.86 || minX < rect.left - 10);
      const dollyEdgeClippedRight =
        isDollyShot && hb.compass === 'east' && (isBehindCam || rawNdcX > 0.86 || maxX > rect.right + 10);
      const isOffscreenLeft =
        dollyEdgeClippedLeft ||
        (isNarrowPortrait
          ? rawAnchorX < rect.left - portraitOffPad
          : rawAnchorX < rect.left + 12);
      const isOffscreenRight =
        dollyEdgeClippedRight ||
        (isNarrowPortrait
          ? rawAnchorX > rect.right + portraitOffPad
          : rawAnchorX > rect.right - 12);
      if (isOffscreenLeft && hb.compass === 'west') {
        anchorX = rect.left + 16;
      } else if (isOffscreenRight && hb.compass === 'east') {
        anchorX = rect.right - 16;
      }

      out.push({
        playerId: hb.playerId,
        compass: hb.compass,
        headBounds: { minX, maxX, minY, maxY },
        safeHeadRect,
        safeNameplateAnchor,
        anchorX,
        anchorY,
        isOffscreenLeft,
        isOffscreenRight,
      });
    }

    return out;
  }

  private resolveRivalCompass(
    rival: VisualRivalSeat,
    idx: number,
    totalRivals: number,
  ): 'north' | 'west' | 'east' {
    const raw = rival.seatCompass ?? rival.compass;
    if (raw === 'north' || raw === 'west' || raw === 'east') return raw;
    if (totalRivals <= 1) return 'north';
    if (totalRivals === 2) return idx === 0 ? 'west' : 'east';
    return idx === 0 ? 'west' : idx === 1 ? 'north' : 'east';
  }

  private resolveAutoFocusSeat(state: TableSceneVisualState | null, isPortrait: boolean): SeatCompass {
    if (!state || state.rivals.length === 0) return 'south';
    const total = state.rivals.length;

    // 1. Active Old Maid blind-pick donor
    const blindDonorIdx = state.rivals.findIndex((r) => Boolean(r.allowBlindSlotPick));
    if (blindDonorIdx >= 0) {
      return this.resolveRivalCompass(state.rivals[blindDonorIdx], blindDonorIdx, total);
    }

    // 2. Active Go Fish selected target (on Portrait when targetable OR during human turn Ask Cam!)
    // Stage 9 Auditor Catch (`gf3p_table_view.png`): on 3P Go Fish Portrait Table View (`seated`),
    // glance cleanly toward the active/selected rival instead of staring at empty center wallpaper between West & East!
    if (isPortrait && state.gameId === 'go_fish' && !this.tableCamActive) {
      const targetIdx = state.rivals.findIndex(
        (r) => Boolean(r.isSelectedTarget && (r.isTargetable || state.isHumanTurn)),
      );
      if (targetIdx >= 0) {
        return this.resolveRivalCompass(state.rivals[targetIdx], targetIdx, total);
      }
      if (total === 2 && this.cameraMode === 'seated') {
        const activeOrFirstIdx = Math.max(0, state.rivals.findIndex((r) => Boolean(r.isActiveTurn)));
        return this.resolveRivalCompass(state.rivals[activeOrFirstIdx], activeOrFirstIdx, total);
      }
    }

    // 3. Active rival turn
    const activeRivalIdx = state.rivals.findIndex((r) => Boolean(r.isActiveTurn));
    if (activeRivalIdx >= 0) {
      return this.resolveRivalCompass(state.rivals[activeRivalIdx], activeRivalIdx, total);
    }

    // 4. Human turn / Idle
    return 'south';
  }

  private composeCameraPose(
    basePos: THREE.Vector3,
    baseTarget: THREE.Vector3,
    focusTargetOffset: THREE.Vector3,
    totalYawRad: number,
    orbitPitchRad: number,
    zoomFactor: number,
  ): { position: THREE.Vector3; target: THREE.Vector3 } {
    const isFixedEyeHeadTurn =
      !this.isLobbyView &&
      !this.tableCamActive &&
      (this.cameraMode === 'head_turn_pov' ||
        (this.directorShot.isDirectorOwned &&
          (this.directorShot.activePreset === 'head_turn_pov' ||
            Boolean(this.directorShot.fixedEyeHeadTurn) ||
            Boolean(this.directorShot.gazePivotOnly))));
    if (isFixedEyeHeadTurn) {
      // TRUE SEATED HUMAN HEAD-TURN POV: lock camera.position strictly at seated human eyes (deltaPos = 0.000m!)
      // and rotate ONLY the forward gaze ray in place (natural neck yaw +-52 deg + gentle pitch nod — ZERO boom/orbit translation!).
      const position = basePos.clone();
      const baseLook = baseTarget.clone().add(focusTargetOffset).sub(position);
      const lookLen = Math.max(0.65, baseLook.length());
      const baseYaw = Math.atan2(baseLook.x, -baseLook.z);
      const basePitch = Math.asin(THREE.MathUtils.clamp(baseLook.y / lookLen, -0.95, 0.95));
      const reqHeadYaw = this.directorShot.isDirectorOwned ? (this.directorShot.headYawRad ?? 0) : 0;
      const reqHeadPitch = this.directorShot.isDirectorOwned ? (this.directorShot.headPitchRad ?? 0) : 0;
      const maxHeadYaw = this.resolveHeadTurnMaxYawRad();
      const effYaw = THREE.MathUtils.clamp(baseYaw - totalYawRad + reqHeadYaw, -maxHeadYaw, maxHeadYaw);
      const effPitch = THREE.MathUtils.clamp(basePitch - orbitPitchRad + reqHeadPitch, -0.68, 0.24);
      const cosP = Math.cos(effPitch);
      const target = new THREE.Vector3(
        position.x + Math.sin(effYaw) * cosP * lookLen,
        position.y + Math.sin(effPitch) * lookLen,
        position.z - Math.cos(effYaw) * cosP * lookLen,
      );
      return { position, target };
    }
    const target = baseTarget.clone().add(focusTargetOffset);
    if (orbitPitchRad < 0) {
      target.y += -orbitPitchRad * 0.42;
    }
    const baseOffset = basePos.clone().sub(baseTarget).multiplyScalar(zoomFactor);
    const r = Math.max(0.55, baseOffset.length());
    const baseElev = Math.asin(THREE.MathUtils.clamp(baseOffset.y / r, -0.98, 0.98));
    const baseAzim = Math.atan2(baseOffset.x, baseOffset.z);
    const elev = THREE.MathUtils.clamp(baseElev + orbitPitchRad, 0.09, 1.28);
    const azim = baseAzim + totalYawRad;
    const position = new THREE.Vector3(
      target.x + r * Math.cos(elev) * Math.sin(azim),
      target.y + r * Math.sin(elev),
      target.z + r * Math.cos(elev) * Math.cos(azim),
    );
    return { position, target };
  }

  private updateDesiredCameraPose(): void {
    if (!this.container || !this.camera) return;
    const w = Math.max(320, this.container.clientWidth || window.innerWidth);
    const h = Math.max(240, this.container.clientHeight || window.innerHeight);
    const isPortrait = w / h < 0.85;
    const shouldFocus =
      !this.isLobbyView &&
      this.layoutMode === 'L3' &&
      (this.handFocusLatched || Boolean(this.lastVisualState?.isHandFocusReady));

    const hasSideRivals = Boolean(
      !this.isLobbyView &&
        ((this.lastVisualState && this.lastVisualState.rivals.length >= 2) ||
          (this.partnerManager && this.partnerManager.getDirectorSeatWorldAnchors().length >= 2)),
    );
    const isShowdownOverhead =
      this.directorShot.isDirectorOwned && this.directorShot.activePreset === 'showdown_overhead';
    const effectiveCamMode: CameraMode = isShowdownOverhead
      ? 'eye_level'
      : this.directorShot.isDirectorOwned &&
          (this.directorShot.activePreset === 'seated' ||
            this.directorShot.activePreset === 'close_up_rival' ||
            (!isPortrait && this.directorShot.activePreset === 'dramatic_low'))
        ? 'seated'
        : this.cameraMode;
    const basePose = solveCameraPose(
      this.layoutMode,
      effectiveCamMode,
      shouldFocus,
      w,
      h,
      this.isLobbyView,
      this.tableLayoutMode,
      hasSideRivals,
      this.activePokerBlackjackMode,
      this.lastVisualState?.rivals.length ?? 0,
    );
    // Stage 9 Auditor Catch (`pk2p_showdown.png`): Frame Portrait Poker `showdown_overhead` as a clean pure-tabletop
    // steep overhead (`0, 0.98, 0.46`, `fov=41.5`, `effectiveFeather=1.0`) so ZERO headless Hector belly peeks into the top 20%
    // AND ALL 5 Community cards + Tabled Rival pairs + Hero Hole cards fill cleanly with zero bottom carpet void!
    if (isShowdownOverhead && isPortrait && this.activePokerBlackjackMode === 'poker') {
      basePose.position.set(0.0, 0.98, 0.46);
      basePose.target.set(0.0, 0.015, 0.015);
      basePose.fov = 41.5;
    }

    // BUG-015 & PM #2: Classic War is a 1v1 tabletop battle with ZERO 13-card player hand fan & ZERO West/East rivals!
    // Tighten BOTH Portrait (390x844) & Mobile Landscape (844x390) Classic War framing ~28-32% closer so the table,
    // all 4 War piles, South-vs-North clash & rival fill ~90%+ of screen height/width with ZERO 25% legs/55% carpet waste!
    if (
      !this.isLobbyView &&
      this.lastVisualState?.gameId === 'classic_war' &&
      effectiveCamMode === 'eye_level' &&
      !this.tableCamActive &&
      !this.directorShot.isDirectorOwned
    ) {
      const isMobLandWar = !isPortrait && w > h && h <= 500;
      if (isPortrait) {
        // Trig-certified Portrait Classic War Hero: Gus + HUD clear at top (8.5%), front wood rail at y=95% (ZERO pedestal legs!)
        basePose.fov = 46;
        basePose.position.set(-0.045, 0.78, 1.06);
        basePose.target.set(0.01, 0.155, -0.16);
        basePose.viewOffsetPx = 0;
      } else if (isMobLandWar) {
        // Stage 13 [BUG-TESTER-24 step_271 + Exec Driver V05]: Pull 915x412 Classic War ~28% closer & lift view (-18px) so bottom-left 26-card Draw stack clears bottom bar!
        basePose.fov = 35.5;
        basePose.position.set(-0.03, 0.58, 0.78);
        basePose.target.set(0.01, 0.085, -0.11);
        basePose.viewOffsetPx = -18;
      } else {
        basePose.fov = 38;
        basePose.position.set(-0.07, 0.76, 1.08);
        basePose.target.set(0.015, 0.095, -0.12);
        basePose.viewOffsetPx = 6;
      }
    }

    if (
      this.isLobbyView &&
      this.tableLayoutMode === 'classic_4' &&
      !this.hasCustomCameraOrbit() &&
      !this.directorShot.isDirectorOwned
    ) {
      this.activeFocusSeat = 'south';
      this.effectiveFocusYawRad = 0;
      this.desiredBaseCamPos.copy(basePose.position);
      this.desiredBaseCamTarget.copy(basePose.target);
      this.desiredFocusTargetOffset.set(0, 0, 0);
      this.desiredTotalYawRad = 0;
      this.desiredOrbitPitchRad = 0;
      this.desiredZoomFactor = 1.0;
      this.desiredCamPose = basePose;
      this.camera.aspect = w / h;
      this.camera.clearViewOffset();
      this.camera.updateProjectionMatrix();
      this.camera.updateMatrixWorld();
      this.renderer.setSize(w, h, false);
      return;
    }

    const focusSeat: SeatCompass =
      this.isLobbyView || this.tableLayoutMode === 'poker_6max'
        ? 'south'
        : this.targetLockSeat ??
          this.manualFocusSeat ??
          this.resolveAutoFocusSeat(this.lastVisualState, isPortrait);
    const prevFocusSeat = this.activeFocusSeat;
    this.activeFocusSeat = focusSeat;
    if (prevFocusSeat !== focusSeat) {
      this.syncDirectorSeatIsolation();
    }
    const focusOffset = getDynamicFocusOffset(focusSeat, isPortrait);
    let totalYawRad = focusOffset.yawRad + this.orbitYawRad;
    let totalPitchRad = this.orbitPitchRad;
    let totalZoom = this.cameraZoomFactor;
    const targetOffsetVec = focusOffset.targetOffset.clone();
    let effFov = basePose.fov;

    const isCloseUpRival =
      this.directorShot.isDirectorOwned && this.directorShot.activePreset === 'close_up_rival';
    const isEstablishingWide =
      this.directorShot.isDirectorOwned && this.directorShot.activePreset === 'establishing';
    const activePreset = this.directorShot.isDirectorOwned ? this.directorShot.activePreset : null;
    const isV2DirectPreset =
      activePreset === 'eyes_over_cards' ||
      activePreset === 'close_up_rival' ||
      activePreset === 'table_cam' ||
      activePreset === 'macro_felt' ||
      activePreset === 'whip_pan_chain' ||
      activePreset === 'cold_open' ||
      activePreset === 'rail_left' ||
      activePreset === 'rail_right' ||
      activePreset === 'table_showcase_overhead' ||
      activePreset === 'cross_table_cam' ||
      activePreset === 'classic_seated' ||
      activePreset === 'player_ots' ||
      activePreset === 'side_duel_angle' ||
      activePreset === 'rival_pan_iso' ||
      activePreset === 'overhead_set_showcase' ||
      activePreset === 'master_establishing' ||
      activePreset === 'split_screen_duel' ||
      activePreset === 'iso_actor_0deg' ||
      activePreset === 'overhead_felt_action' ||
      activePreset === 'head_turn_pov' ||
      activePreset === 'table_rail_pot_cam' ||
      activePreset === 'macro_card_reveal_cam' ||
      activePreset === 'chip_rail_macro' ||
      activePreset === 'card_laydown_overhead' ||
      activePreset === 'war_4th_card_split' ||
      activePreset === 'room_establisher_brief' ||
      activePreset === 'calm_tell_closeup' ||
      activePreset === 'wsop_rail_holecam';
    const isCompletedHandShowdown = Boolean(
      this.lastVisualState &&
        (this.lastVisualState.phase === 'hand_over' || this.lastVisualState.phase === 'match_over'),
    );
    let effectiveViewOffsetPx =
      isCloseUpRival || isShowdownOverhead ? 0 : basePose.viewOffsetPx;

    // Portrait Active Rival Broadcast Swing & Go Fish Ask-Cam Target Lock:
    // Confident, unmistakable TV camera framing on West/East (and North Ask-Cam push-in) while keeping FOV locked at 46 deg
    // so the player's foreground hand NEVER swims or rescales during broadcast Steadicam swings!
    const isPortraitGoFishAskLock = Boolean(
      isPortrait &&
        this.cameraMode === 'eye_level' &&
        !this.tableCamActive &&
        !this.directorShot.isDirectorOwned &&
        (this.targetLockSeat !== null ||
          (this.lastVisualState?.gameId === 'go_fish' &&
            this.lastVisualState.isHumanTurn &&
            this.lastVisualState.rivals.some((r) => Boolean(r.isSelectedTarget)))),
    );
    if (
      !this.directorShot.isDirectorOwned &&
      !this.manualFocusSeat &&
      isPortrait &&
      this.cameraMode === 'eye_level' &&
      (focusSeat === 'west' || focusSeat === 'east' || (focusSeat === 'north' && isPortraitGoFishAskLock))
    ) {
      if (focusSeat === 'north') {
        basePose.position.set(0.09, 0.78, 1.16);
        basePose.target.set(0, 0.22, -0.26);
        targetOffsetVec.set(0, 0, 0);
        totalYawRad = this.orbitYawRad;
        effFov = 45;
        effectiveViewOffsetPx = 0;
      } else {
        const anchors = this.partnerManager?.getDirectorSeatWorldAnchors() ?? [];
        const sideAnchor = anchors.find((a) => a.compass === focusSeat) ?? null;
        const sideOptics = solveDirectorPresetOptics({
          preset: 'eyes_over_cards',
          width: w,
          height: h,
          worldId: this.activeWorldId,
          focusSeatOrId: focusSeat,
          matchedAnchor: sideAnchor,
          basePose,
          preserveFeltContext: true,
        });
        basePose.position.copy(sideOptics.position);
        basePose.target.copy(sideOptics.target);
        targetOffsetVec.set(0, 0, 0);
        totalYawRad = this.orbitYawRad;
        effFov = sideOptics.fov;
        effectiveViewOffsetPx = sideOptics.viewOffsetPx;
      }
    }

    if (this.directorShot.isDirectorOwned && isV2DirectPreset && activePreset) {
      const anchors = this.partnerManager?.getDirectorSeatWorldAnchors() ?? [];
      let matched = null as (typeof anchors)[number] | null;
      if (this.directorShot.focusSeatOrId) {
        const key = this.directorShot.focusSeatOrId.toLowerCase();
        matched =
          anchors.find(
            (a) =>
              a.playerId.toLowerCase() === key ||
              a.mascotId.toLowerCase() === key ||
              a.compass === key ||
              a.seat6Max === key ||
              a.seat6Max === normalizePokerSeatKey(key as PokerSeatKey),
          ) ?? null;
      } else if ((activePreset === 'eyes_over_cards' || activePreset === 'close_up_rival') && anchors.length > 0) {
        matched = anchors.find((a) => a.compass === 'north') ?? anchors[0];
      }

      // Stage 4 C7 + Stage 10 + Stage 12 Producer Rock-Steady Lock: Preserve full table felt view across Hero & rival turns
      // on Gin Rummy, Old Maid, Classic War, & Blackjack `iso_actor_0deg` so the camera NEVER zooms in/out on every turn!
      const preserveFeltNow =
        Boolean(this.directorShot.preserveFeltContext) ||
        ((activePreset === 'eyes_over_cards' || activePreset === 'iso_actor_0deg') &&
          (Boolean(this.lastVisualState?.isHumanTurn) ||
            this.lastVisualState?.gameId === 'gin_rummy' ||
            this.lastVisualState?.gameId === 'old_maid' ||
            this.lastVisualState?.gameId === 'classic_war')) ||
        (this.activePokerBlackjackMode === 'blackjack' && activePreset === 'iso_actor_0deg');
      // Producer Stage 5 Live Order: promote ALL single-rival TV Broadcast shots (`iso_actor_0deg`, `calm_tell_closeup`,
      // `close_up_rival`, `rival_pan_iso`, `eyes_over_cards`) to dead-on 0° Studio Front whenever NOT in manual POV (`gazePivotOnly`)!
      const isTvSingleRival0DegPreset =
        activePreset === 'iso_actor_0deg' ||
        activePreset === 'calm_tell_closeup' ||
        activePreset === 'close_up_rival' ||
        activePreset === 'rival_pan_iso' ||
        activePreset === 'eyes_over_cards';
      const isPortraitBjMultiSeatLock =
        isPortrait &&
        this.activePokerBlackjackMode === 'blackjack' &&
        activePreset === 'iso_actor_0deg' &&
        this.activeDualMonitorFeeds.length === 0;
      const studioIsoAnchor =
        isTvSingleRival0DegPreset &&
        !this.directorShot.gazePivotOnly &&
        !isPortraitBjMultiSeatLock &&
        matched
          ? this.partnerManager?.getStudioFrontAnchor(matched.playerId) ?? null
          : null;
      const optics = solveDirectorPresetOptics({
        preset: activePreset,
        width: w,
        height: h,
        worldId: this.activeWorldId,
        focusSeatOrId: this.directorShot.focusSeatOrId,
        matchedAnchor: matched,
        requestedYawRad: this.directorHasCustomYaw ? this.directorShot.yawOffsetRad : undefined,
        requestedFov: this.directorFovOverride ?? undefined,
        basePose,
        pokerBlackjackMode: this.activePokerBlackjackMode,
        tableLayoutMode: this.tableLayoutMode,
        gazePivotOnly: this.directorShot.gazePivotOnly,
        preserveFeltContext: preserveFeltNow,
        studioFrontEyePos: studioIsoAnchor?.isSideOrigin ? studioIsoAnchor.eyeWorldPos : null,
        gameId: this.lastVisualState?.gameId,
        hasDualMonitors: this.activeDualMonitorFeeds.length > 0,
      });

      if (activePreset === 'macro_felt' && this.lastVisualState?.gameId === 'classic_war') {
        // Producer Zero-Whiplash Classic War Push-In: tight, commanding framing with ZERO carpet/table-leg waste!
        if (isPortrait) {
          basePose.position.set(-0.05, 0.78, 0.90);
          basePose.target.set(0.01, 0.065, -0.08);
          targetOffsetVec.set(0, 0, 0);
          effectiveViewOffsetPx = 0;
          effFov = this.directorFovOverride ?? 42;
        } else {
          basePose.position.set(-0.06, 0.64, 0.88);
          basePose.target.set(0.01, 0.085, -0.10);
          targetOffsetVec.set(0, 0, 0);
          effectiveViewOffsetPx = 0;
          effFov = this.directorFovOverride ?? 36;
        }
      } else if (activePreset === 'table_showcase_overhead' && isPortrait && this.lastVisualState?.gameId === 'classic_war') {
        // BUG-047 #3: Tight Portrait Classic War Spoils Showcase (~53 deg pitch < 58 deg rival fade) — 100% wood/felt edge-to-edge, ZERO bottom pedestal legs!
        basePose.position.set(-0.04, 1.04, 0.72);
        basePose.target.set(0.0, 0.025, -0.07);
        targetOffsetVec.set(0, 0, 0);
        effectiveViewOffsetPx = 8;
        effFov = this.directorFovOverride ?? 44;
      } else if (activePreset === 'table_cam' && isPortrait && this.lastVisualState?.gameId === 'classic_war') {
        // BUG-016: Tight High-3/4 Classic War Top-Cam (~56.8 deg pitch < 58 deg fade): front wood rail sits at y=93.5%
        // (KILLS 42% bottom carpet void!) while BOTH 3D paper-edged stacks, South-vs-North clash & North rival stay crisp & unclipped!
        basePose.position.set(0, 1.06, 0.62);
        basePose.target.set(0, 0.02, -0.06);
        targetOffsetVec.set(0, 0, 0);
        effectiveViewOffsetPx = 0;
        effFov = this.directorFovOverride ?? 44;
      } else if (activePreset === 'table_cam' && isCompletedHandShowdown) {
        const isMobLandShowdown = !isPortrait && w > h && h <= 500;
        if (isPortrait) {
          if (this.lastVisualState?.gameId === 'gin_rummy') {
            // Gin Rummy Knock Showdown Portrait: High-3/4 Broadcast Showdown angle (~44 deg pitch < 58 deg!)
            // Keeps North rival (Hector) 100% visibly seated & reacting above BOTH players' fanned showdown melds!
            basePose.position.set(0, 1.18, 1.08);
            basePose.target.set(0, 0.03, -0.15);
            targetOffsetVec.set(0, 0, 0);
            effectiveViewOffsetPx = Math.round(h * 0.085);
            effFov = this.directorFovOverride ?? 51;
          } else if (this.lastVisualState?.gameId === 'old_maid') {
            // Stage 12 Critic `step_105/109`: Keep Hank's full head & tall mule ears 100% uncropped during Portrait Old Maid Showdown & X-RAY!
            basePose.position.set(0, 1.06, 1.30);
            basePose.target.set(0, 0.135, -0.14);
            targetOffsetVec.set(0, 0, 0);
            effectiveViewOffsetPx = Math.round(h * 0.020);
            effFov = this.directorFovOverride ?? 51;
          } else {
            // BUG-040 / BUG-041: High-3/4 Completed-Hand Showdown Broadcast angle (~46 deg pitch < 58 deg!):
            // Frames 100% of Hearts penalty cards, Old Maid pairs & Go Fish Books cleanly in y=14%..66% above .bc-showdown!
            basePose.position.set(0, 1.22, 1.04);
            basePose.target.set(0, 0.03, -0.14);
            targetOffsetVec.set(0, 0, 0);
            effectiveViewOffsetPx = Math.round(h * 0.095);
            effFov = this.directorFovOverride ?? 52;
          }
        } else if (isMobLandShowdown) {
          // BUG-042: Mobile Landscape (844x390) High-3/4 Broadcast Jib (~39 deg pitch < 58 deg rival fade!):
          // Keeps North rival (Hector) + full crown/ears visible at top while Books/Melds/Penalties sit cleanly above .bc-showdown!
          basePose.position.set(0, 1.06, 1.06);
          basePose.target.set(0, 0.075, -0.15);
          targetOffsetVec.set(0, 0, 0);
          effectiveViewOffsetPx = Math.round(h * 0.055);
          effFov = this.directorFovOverride ?? 44;
        } else {
          // Desktop Completed-Hand Showdown: Elevated ~44 deg High-3/4 showcasing full tabletop + rival reactions!
          basePose.position.set(0, 1.12, 1.14);
          basePose.target.set(0, 0.04, -0.14);
          targetOffsetVec.set(0, 0, 0);
          effectiveViewOffsetPx = Math.round(h * 0.065);
          effFov = this.directorFovOverride ?? 42;
        }
      } else {
        basePose.position.copy(optics.position);
        basePose.target.copy(optics.target);
        targetOffsetVec.set(0, 0, 0);
        effectiveViewOffsetPx = optics.viewOffsetPx;
        // Stage 4 C7 SMOKING-GUN FIX [05_narrow_390x844_poker4p + 15_conservatory_poker4p_p448 + p04_landscape_gin_2p_l998]:
        // NEVER let Broadcast's narrow portrait closeup directorFovOverride (38 deg) crush our calibrated felt-preserving
        // iso_actor_0deg (49 deg Portrait / 42 deg Landscape Gin) or Portrait Poker head_turn_pov optics!
        const keepCalibratedOpticsFov =
          activePreset === 'rival_pan_iso' ||
          (activePreset === 'iso_actor_0deg' && preserveFeltNow) ||
          (activePreset === 'iso_actor_0deg' &&
            (this.activePokerBlackjackMode === 'blackjack' ||
              this.lastVisualState?.gameId === 'gin_rummy' ||
              this.lastVisualState?.gameId === 'old_maid' ||
              this.lastVisualState?.gameId === 'classic_war')) ||
          (isPortrait && activePreset === 'iso_actor_0deg' && this.activePokerBlackjackMode === 'poker') ||
          (isPortrait && activePreset === 'head_turn_pov' && this.activePokerBlackjackMode === 'poker');
        effFov = keepCalibratedOpticsFov ? optics.fov : (this.directorFovOverride ?? optics.fov);
        // Stage 12 [S12-OM-04 / S12-P0-GFX-01]: Slightly widen Portrait Old Maid overhead (46.0 deg) so 3P/4P West/East pair columns
        // & Hero's South laid pairs sit with generous breathing room inside 448x998 (0px edge chop & 0px hand burial!).
        if (isPortrait && activePreset === 'overhead_felt_action' && this.lastVisualState?.gameId === 'old_maid') {
          effFov = Math.max(effFov, 46.0);
        }
      }

      if (
        isPortrait &&
        this.activePokerBlackjackMode === 'blackjack' &&
        activePreset === 'iso_actor_0deg' &&
        preserveFeltNow &&
        this.activeDualMonitorFeeds.length === 0
      ) {
        // Stage 10 Auditor `bj_1p_active_play` (`25%` black table-legs / bare carpet void KILLER!):
        // Pull Portrait 1P Blackjack snugly to (0, 0.82, 1.24, fov=45.5, tgtY=0.128) — ZERO bottom table-leg void while Shelldon clears cornice!
        basePose.position.set(0.0, 0.82, 1.24);
        basePose.target.set(0.0, 0.128, -0.13);
        effFov = 45.5;
      }

      if (activePreset === 'whip_pan_chain') {
        totalYawRad = optics.clampedYawRad;
        this.directorShot.yawOffsetRad = optics.clampedYawRad;
        totalPitchRad = this.directorHasCustomPitch ? this.directorShot.pitchOffsetRad : 0;
        totalZoom = this.directorHasCustomZoom ? this.directorShot.zoomFactor : optics.zoomFactor;
      } else {
        totalYawRad = this.directorHasCustomYaw
          ? this.directorShot.yawOffsetRad
          : optics.clampedYawRad;
        totalPitchRad = this.directorHasCustomPitch ? this.directorShot.pitchOffsetRad : 0;
        totalZoom = this.directorHasCustomZoom ? this.directorShot.zoomFactor : 1.0;
      }
    } else if (this.directorShot.isDirectorOwned) {
      totalYawRad = this.directorShot.yawOffsetRad;
      totalPitchRad = this.directorShot.pitchOffsetRad;
      totalZoom = this.directorShot.zoomFactor;
      if (isEstablishingWide && isPortrait) {
        // BUG-049: 1v1 games (Gin Rummy, War, 2P — lastVisualState.rivals.length === 1) stay rail-edge tight
        // (z=1.14, fov=47 — ZERO 2m dollhouse carpet/pedestal-leg void!);
        // 3P/4P establishing frames all 3 seated rivals cleanly inside 390px (eastProj.isOffscreenRight === false)!
        const isKnown1v1Portrait = Boolean(
          this.lastVisualState && this.lastVisualState.rivals.length === 1,
        );
        if (isKnown1v1Portrait) {
          basePose.position.set(0, 0.80, 1.14);
          basePose.target.set(0, 0.175, -0.155);
          effFov = this.directorFovOverride ?? 47;
          effectiveViewOffsetPx = 0;
        } else {
          basePose.position.set(0, 1.28, 2.34);
          basePose.target.set(0, -0.18, -0.06);
          effFov = this.directorFovOverride ?? 62;
          effectiveViewOffsetPx = 36;
        }
        targetOffsetVec.set(0, 0, 0);
      } else if (isShowdownOverhead) {
        const isMobLandShowdown = !isPortrait && w > h && h <= 500;
        if (isPortrait) {
          if (this.lastVisualState?.gameId === 'gin_rummy') {
            // Gin Rummy Knock Showdown Portrait: High-3/4 Broadcast Showdown angle (~44 deg pitch < 58 deg!)
            // Keeps North rival (Hector) 100% visibly seated & reacting above BOTH players' fanned melds & deadwood!
            basePose.position.set(0, 1.18, 1.08);
            basePose.target.set(0, 0.03, -0.15);
            targetOffsetVec.set(0, 0, 0);
            totalPitchRad = 0;
            totalZoom = 1.0;
            effFov = this.directorFovOverride ?? 51;
            effectiveViewOffsetPx = Math.round(h * 0.085);
          } else if (this.lastVisualState?.gameId === 'old_maid') {
            // Stage 12 Critic `step_105/109`: Keep Hank's full head & tall mule ears 100% uncropped during Portrait Old Maid Showdown & X-RAY!
            basePose.position.set(0, 1.06, 1.30);
            basePose.target.set(0, 0.135, -0.14);
            targetOffsetVec.set(0, 0, 0);
            totalPitchRad = 0;
            totalZoom = 1.0;
            effFov = this.directorFovOverride ?? 51;
            effectiveViewOffsetPx = Math.round(h * 0.020);
          } else {
            // BUG-040 / BUG-041: High-3/4 Completed-Hand Showdown Broadcast angle (~46 deg pitch < 58 deg!):
            // Keeps seated rival reaction visible at upper rim while Hearts penalties / Books sit cleanly in y=14%..66% above .bc-showdown!
            basePose.position.set(0, 1.22, 1.04);
            basePose.target.set(0, 0.03, -0.14);
            targetOffsetVec.set(0, 0, 0);
            totalPitchRad = 0;
            totalZoom = 1.0;
            effFov = this.directorFovOverride ?? 52;
            effectiveViewOffsetPx = Math.round(h * 0.095);
          }
        } else if (isMobLandShowdown) {
          // BUG-042: Mobile Landscape (844x390) High-3/4 Broadcast Jib (~39 deg pitch < 58 deg rival fade!):
          // Keeps North rival (Hector) + full crown/ears visible at top & Books/Melds 100% above .bc-showdown!
          basePose.position.set(0, 1.06, 1.06);
          basePose.target.set(0, 0.075, -0.15);
          targetOffsetVec.set(0, 0, 0);
          totalPitchRad = 0;
          totalZoom = 1.0;
          effFov = this.directorFovOverride ?? 44;
          effectiveViewOffsetPx = Math.round(h * 0.055);
        } else {
          // [BUG-RM4-03] Desktop high-3/4 Showdown angle (~43 deg pitch): full tabletop + rival reactions with clean Cleo ear clearance below top brass cornice!
          basePose.position.set(0, 1.16, 1.24);
          basePose.target.set(0, 0.095, -0.16);
          targetOffsetVec.set(0, 0, 0);
          totalPitchRad = 0;
          totalZoom = 1.0;
          effFov = this.directorFovOverride ?? 44;
          effectiveViewOffsetPx = Math.round(h * 0.040);
        }
      } else if (this.directorFovOverride !== null) {
        effFov = this.directorFovOverride;
      }
      const anchors = this.partnerManager?.getDirectorSeatWorldAnchors() ?? [];
      let matched = null as (typeof anchors)[number] | null;
      if (this.directorShot.focusSeatOrId) {
        const key = this.directorShot.focusSeatOrId.toLowerCase();
        matched =
          anchors.find(
            (a) =>
              a.playerId.toLowerCase() === key ||
              a.mascotId.toLowerCase() === key ||
              a.compass === key ||
              a.seat6Max === key ||
              a.seat6Max === normalizePokerSeatKey(key as PokerSeatKey),
          ) ?? null;
      }
      // Stage 12 RC2 (`step_66` 3P Old Maid Pullman Showdown off-right carpet yaw KILLER):
      // NEVER swing a centered `showdown_overhead` camera sideways toward a West/East rival!
      if (matched && !isShowdownOverhead) {
        targetOffsetVec.set(
          matched.eyeWorldPos[0] * 0.72 - basePose.target.x,
          (matched.eyeWorldPos[1] - 0.10) * 0.65 - basePose.target.y,
          matched.eyeWorldPos[2] * 0.62 - basePose.target.z,
        );
        if (Math.abs(this.directorShot.yawOffsetRad) < 0.01) {
          totalYawRad =
            matched.compass === 'west' ? 0.24 : matched.compass === 'east' ? -0.24 : 0.0;
        }
      }
    }

    // Stage 12.1 Critic `step_56` + `step_109` (BOTH `[TV]` AND `[Table]` Portrait 2P Old Maid X-RAY Hank decapitation KILLER):
    // Placed AFTER `isV2DirectPreset` / `isDirectorOwned` so BOTH `[TV]` mode AND `[Table]` mode pull back cleanly
    // keeping Hank's full head, eyes, forehead & tall mule ears 100% uncropped inside 448x998!
    if (
      !this.isLobbyView &&
      isPortrait &&
      this.isXRaySnapshotActive &&
      this.lastVisualState?.gameId === 'old_maid' &&
      this.activeDualMonitorFeeds.length === 0
    ) {
      basePose.position.set(0.0, 0.96, 1.38);
      basePose.target.set(0.0, 0.165, -0.14);
      targetOffsetVec.set(0, 0, 0);
      totalYawRad = 0;
      totalPitchRad = 0;
      totalZoom = 1.0;
      effFov = 50;
      effectiveViewOffsetPx = 0;
    }

    // STAGE 4 WAVE 4.3 `[BUG-S4-C1-07 / BUG-S4-C2-04]` KILLER (Lead + Broadcast + Auditor + Gameplay):
    // Whenever 2-Up or 3-Up Straight-On Studio Monitors are active, lock the Main Pass to steep dead-level Overhead Felt (`~60.5-61 deg`, x=0)
    // and dynamically align `effectiveViewOffsetPx` directly against `maxMonitorBottomNorm`, differentiating rectangular tables
    // (Park, Pullman, Kitchen -> flush right under monitor bezel, 0px flagstone/carpet/plank strip!) from round tables (Aquarium/Velvet/Conservatory)!
    if (
      !this.isLobbyView &&
      !this.tableCamActive &&
      !this.thumbDragActive &&
      this.activeDualMonitorFeeds.length > 0
    ) {
      const maxMonBottomNorm = this.activeDualMonitorFeeds.reduce(
        (acc, f) => Math.max(acc, f.rectNorm.y + f.rectNorm.h),
        0.33,
      );
      const canonW = resolveWorldId(this.activeWorldId);
      const isRoundVenue =
        canonW === 'aquarium_slate' ||
        canonW === 'velvet_club' ||
        canonW === 'conservatory_hearth';
      if (isPortrait) {
        if (isRoundVenue) {
          // Stage 11: Slightly tighter round-table Overhead trims exposed floor corners while keeping 4-card Hearts cross & Hold'em River wide open!
          basePose.position.set(0.0, 1.22, 0.64);
          basePose.target.set(0.0, 0.0, -0.04);
          effFov = 45.5;
          const targetNorthRailNorm = THREE.MathUtils.clamp(maxMonBottomNorm + 0.002, 0.308, 0.362);
          effectiveViewOffsetPx = -Math.round((targetNorthRailNorm - 0.276) * h);
        } else {
          // Stage 11 (`p0_03` Pullman top/bottom carpet stripe KILLER): pull rectangular 3-Up Portrait Overhead tighter
          // (`y=1.12, z=0.58, fov=43.5`) so wooden top rail docks flush under monitors with zero bare carpet strips!
          basePose.position.set(0.0, 1.12, 0.58);
          basePose.target.set(0.0, 0.0, -0.036);
          effFov = 43.5;
          const targetNorthRailNorm = THREE.MathUtils.clamp(maxMonBottomNorm - 0.018, 0.285, 0.348);
          effectiveViewOffsetPx = -Math.round((targetNorthRailNorm - 0.236) * h);
        }
      } else if (w > h && h <= 500) {
        // Stage 10 `[S10-ALPHA-GFX-02]` (`15_bj4p_l915.png` & `alpha_bj4p_04_l998.png` Dealer Top-50% Crop KILLER):
        // On Landscape multi-seat Blackjack with 2-Up..4-Up Studio Monitors, elevate & shift downward (-11..15% h)
        // so 100% of Dealer's cards, Discard Tray, Shoe, separated Tablemates & Hero cards sit cleanly BELOW the top monitor strip!
        const isMultiSeatLandscapePoker = this.activePokerBlackjackMode === 'poker';
        const isLandscapeHeartsOrCrazy8 =
          this.lastVisualState?.gameId === 'hearts' || this.lastVisualState?.gameId === 'crazy_eights';
        if (this.activePokerBlackjackMode === 'blackjack') {
          // Stage 13 [U1-CAM-01 / BUG-TESTER-87B]: Keep Dealer's 2♣ top index >= 18px clear below 4-Up monitor bezel on 915x412!
          basePose.position.set(0.0, 0.83, 0.47);
          basePose.target.set(0.0, 0.0, -0.042);
          effFov = 40.0;
          const bjLandOffFrac = THREE.MathUtils.clamp(maxMonBottomNorm - 0.135, 0.082, 0.122);
          effectiveViewOffsetPx = -Math.round(bjLandOffFrac * h);
        } else if (isMultiSeatLandscapePoker) {
          // Stage 13 [U1-CAM-01 / U1-CAM-02 / S13_07]: 68-75% viewport-width Landscape Hold'em 4P & 6-Max framing on round & racecourse tables!
          basePose.position.set(0.0, 0.80, 0.45);
          basePose.target.set(0.0, 0.0, 0.010);
          effFov = 39.0;
          const pkLandOffFrac = THREE.MathUtils.clamp(maxMonBottomNorm - 0.168, 0.048, 0.084);
          effectiveViewOffsetPx = -Math.round(pkLandOffFrac * h);
        } else if (isLandscapeHeartsOrCrazy8) {
          const isLandC8 = this.lastVisualState?.gameId === 'crazy_eights';
          basePose.position.set(0.0, isLandC8 ? 0.84 : 0.80, isLandC8 ? 0.45 : 0.43);
          basePose.target.set(0.0, 0.0, isLandC8 ? -0.036 : -0.012);
          effFov = isLandC8 ? 39.0 : 38.5;
          const hcLandOffFrac = isLandC8
            ? THREE.MathUtils.clamp(maxMonBottomNorm - 0.150, 0.062, 0.096)
            : THREE.MathUtils.clamp(maxMonBottomNorm - 0.165, 0.050, 0.085);
          effectiveViewOffsetPx = -Math.round(hcLandOffFrac * h);
        } else {
          basePose.position.set(0.0, 0.74, 0.38);
          basePose.target.set(0.0, 0.0, -0.022);
          effFov = 36.5;
          const landOffFrac = THREE.MathUtils.clamp(maxMonBottomNorm - 0.172, 0.032, 0.062);
          effectiveViewOffsetPx = -Math.round(landOffFrac * h);
        }
      } else {
        // Stage 10 `[S10-ALPHA-GFX-02]` (`16_bj4p_d1280.png` Desktop 4-Up Monitors Burying Dealer Cards KILLER):
        // Aim north toward Dealer (`tgt.z=-0.035`) with `-11..16.5% h` downward offset so Discard Tray, Dealer J♠+Hole,
        // Shoe, all 3 tablemates & Hero cards sit 100% BELOW the 4-Up Desktop monitors!
        const isDesktopHeartsOrCrazy8 =
          this.lastVisualState?.gameId === 'hearts' || this.lastVisualState?.gameId === 'crazy_eights';
        if (this.activePokerBlackjackMode === 'blackjack') {
          // Stage 10 `[S10-RC1-GFX-02]` (Synced with Broadcast `21.6%` Desktop 4-Up bay trim — centered big cards, zero top parquet void!):
          basePose.position.set(0.0, 1.10, 0.56);
          basePose.target.set(0.0, 0.0, 0.020);
          effFov = 41.5;
          const bjDeskOffFrac = THREE.MathUtils.clamp(maxMonBottomNorm - 0.165, 0.040, 0.060);
          effectiveViewOffsetPx = -Math.round(bjDeskOffFrac * h);
        } else if (isDesktopHeartsOrCrazy8) {
          // Stage 11 (`[S11-C8-03]` & `[S11-HRT-04]` Desktop 1280x800 Hearts/Crazy Eights 3-Up top rail & hand clearance!):
          basePose.position.set(0.0, 1.12, 0.56);
          basePose.target.set(0.0, 0.0, 0.015);
          effFov = 41.5;
          const hcDeskOffFrac = THREE.MathUtils.clamp(maxMonBottomNorm - 0.155, 0.045, 0.072);
          effectiveViewOffsetPx = -Math.round(hcDeskOffFrac * h);
        } else {
          // Stage 4 Wave 4.5 (`03_6max_park_d1280` + Broadcast `c4_01_poker_6max_5up_d1280` FIX): Desktop (1280x800+) Overhead
          // with 2-Up..5-Up Monitors: shift target.z=+0.085 & clamp offsetY >= -0.060*h so Hero's hole cards sit cleanly ABOVE [Fold/Call/Raise]!
          basePose.position.set(0.0, 1.06, 0.56);
          basePose.target.set(0.0, 0.0, 0.085);
          effFov = 40.5;
          const targetNorthRailNorm = THREE.MathUtils.clamp(
            maxMonBottomNorm - (isRoundVenue ? 0.012 : 0.036),
            0.205,
            0.245,
          );
          effectiveViewOffsetPx = Math.max(-Math.round(0.055 * h), -Math.round((targetNorthRailNorm - 0.195) * h));
        }
      }
      targetOffsetVec.set(0, 0, 0);
      totalYawRad = 0;
      totalPitchRad = 0;
      totalZoom = 1.0;
    } else if (
      !this.isLobbyView &&
      !this.tableCamActive &&
      !this.thumbDragActive &&
      this.activePipFeed !== null &&
      this.lastVisualState?.gameId === 'go_fish' &&
      (!this.directorShot.isDirectorOwned ||
        (this.directorShot.activePreset !== 'overhead_felt_action' &&
          this.directorShot.activePreset !== 'overhead_set_showcase' &&
          this.directorShot.activePreset !== 'table_showcase_overhead' &&
          this.directorShot.activePreset !== 'showdown_overhead' &&
          this.directorShot.activePreset !== 'macro_felt' &&
          this.directorShot.activePreset !== 'iso_actor_0deg'))
    ) {
      // BUG-PLAY-07A FIX: In 3P Go Fish Tight + PiP (07), when Cleo is in the top-right PiP and there is NO North rival,
      // ensure the Main Pass camera aims straight onto the asked non-PiP rival (e.g. Gus at East) instead of staring at an empty window!
      const anchors = this.partnerManager?.getDirectorSeatWorldAnchors() ?? [];
      const pipAnchor = this.resolveAnchorForSeatKey(this.activePipFeed.seatOrId, anchors);
      const hasNorthSeat = anchors.some((a) => a.compass === 'north');
      const curFocusAnchor = this.directorShot.focusSeatOrId
        ? this.resolveAnchorForSeatKey(this.directorShot.focusSeatOrId, anchors)
        : null;
      const needsNonPipTarget =
        !curFocusAnchor ||
        (pipAnchor !== null && curFocusAnchor.playerId === pipAnchor.playerId) ||
        (!this.directorShot.isDirectorOwned && !hasNorthSeat);
      if (needsNonPipTarget && anchors.length > 0) {
        const heroRival =
          anchors.find((a) => !pipAnchor || a.playerId !== pipAnchor.playerId) ?? anchors[0];
        const pipMainOptics = solveDirectorPresetOptics({
          preset: 'rival_pan_iso',
          width: w,
          height: h,
          worldId: this.activeWorldId,
          focusSeatOrId: heroRival.playerId,
          matchedAnchor: heroRival,
          basePose,
          pokerBlackjackMode: this.activePokerBlackjackMode,
          tableLayoutMode: this.tableLayoutMode,
        });
        basePose.position.copy(pipMainOptics.position);
        basePose.target.copy(pipMainOptics.target);
        effFov = pipMainOptics.fov;
        effectiveViewOffsetPx = pipMainOptics.viewOffsetPx;
        targetOffsetVec.set(0, 0, 0);
        totalYawRad = 0;
        totalPitchRad = 0;
        totalZoom = 1.0;
      }
    }

    this.effectiveFocusYawRad = totalYawRad;

    this.desiredBaseCamPos.copy(basePose.position);
    this.desiredBaseCamTarget.copy(basePose.target);
    this.desiredFocusTargetOffset.copy(targetOffsetVec);
    this.desiredTotalYawRad = totalYawRad;
    this.desiredOrbitPitchRad = totalPitchRad;
    this.desiredZoomFactor = totalZoom;

    const composed = this.composeCameraPose(
      this.desiredBaseCamPos,
      this.desiredBaseCamTarget,
      this.desiredFocusTargetOffset,
      this.desiredTotalYawRad,
      this.desiredOrbitPitchRad,
      this.desiredZoomFactor,
    );
    if (this.thumbLeanOverhead01 > 0.005 && !this.tableCamActive) {
      // Smoothly lean seated Broadcast camera up toward our certified 64 deg Overhead Table-Cam as the player's thumb pulls!
      const overheadTargetPose = solveCameraPose(
        this.layoutMode,
        'topdown',
        shouldFocus,
        w,
        h,
        false,
        this.tableLayoutMode,
        hasSideRivals,
        this.activePokerBlackjackMode,
        this.lastVisualState?.rivals.length ?? 0,
      );
      const leanEase = THREE.MathUtils.smoothstep(this.thumbLeanOverhead01, 0, 1);
      composed.position.lerp(overheadTargetPose.position, leanEase);
      composed.target.lerp(overheadTargetPose.target, leanEase);
      effFov = THREE.MathUtils.lerp(effFov, overheadTargetPose.fov, leanEase);
      effectiveViewOffsetPx = THREE.MathUtils.lerp(
        effectiveViewOffsetPx,
        overheadTargetPose.viewOffsetPx,
        leanEase,
      );
    }
    this.desiredCamPose = {
      fov: effFov,
      position: composed.position,
      target: composed.target,
      viewOffsetPx: effectiveViewOffsetPx,
    };

    this.camera.aspect = w / h;
    if (w !== this.lastAppliedViewportW || h !== this.lastAppliedViewportH) {
      this.applyCameraViewOffsetPx(this.currentViewOffsetPx, w, h);
    }
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
    this.renderer.setSize(w, h, false);
    this.syncDirectorSeatIsolation();
  }

  // Stage 7 [GFX-BUG-10]: Full mobile/PWA WebGL2 context-loss & seamless resume pipeline (prevents permanent black screen after phone lock/app switch!)
  private readonly onWebglContextLost = (event: Event): void => {
    event.preventDefault();
    this.webglContextLost = true;
    this.cinemaPost?.handleContextLost();
  };

  private readonly onWebglContextRestored = (): void => {
    if (this.disposed) return;
    this.webglContextLost = false;
    this.governor?.resetWarmup(performance.now(), 4000);
    // Rebuild cached PMREM venue environments safely on the fresh WebGL context
    for (const rt of this.venueEnvTargets.values()) {
      rt.dispose();
    }
    this.venueEnvTargets.clear();
    if (this.renderer && this.scene) {
      this.governor?.applyToRenderer(this.renderer, this.keyDirLight, this.scene);
      this.applyVenueLighting(this.activeWorldId);
    }
    const activeAtlas = this.atlasComposer?.getActiveTexture();
    if (activeAtlas) {
      activeAtlas.needsUpdate = true;
    }
    const activeHandAtlas = this.atlasComposer?.getForegroundHandTexture();
    if (activeHandAtlas) {
      activeHandAtlas.needsUpdate = true;
    }
    this.onWindowResize();
  };

  private readonly onWindowResize = (): void => {
    if (this.disposed || !this.container) return;
    // Zero-glitch mid-hand Portrait <-> Landscape rotation:
    // 1. Cancel any in-flight cold-open, whip-pan, or micro-jolt immediately.
    if (this.coldOpenState) {
      this.cancelVenueColdOpen();
    }
    if (this.directorShot.isDirectorOwned && this.directorShot.activePreset === 'whip_pan_chain') {
      this.releaseDirectorCamera(0);
    }
    this.cameraMicroJolt = null;

    // 2. Preserve tableCamActive, tableCamLocked & showdown_overhead across orientation flip!
    const preservedTableCamActive = this.tableCamActive;
    const preservedTableCamLocked = this.tableCamLocked;
    const preservedShowdownOverhead =
      this.directorShot.isDirectorOwned && this.directorShot.activePreset === 'showdown_overhead';
    if (preservedTableCamActive) {
      this.directorShot.isDirectorOwned = true;
      this.directorShot.activePreset = 'table_cam';
    } else if (preservedShowdownOverhead) {
      this.directorShot.isDirectorOwned = true;
      this.directorShot.activePreset = 'showdown_overhead';
    }

    // 3. Refresh DPR & shadow/env settings BEFORE resize & snapCurrentCameraToDesired() so mobile NEVER locks at 1.25 DPR!
    if (this.renderer) {
      if (this.governor) {
        this.governor.refreshViewportTier();
        this.governor.applyToRenderer(this.renderer, this.keyDirLight, this.scene);
      } else if (typeof this.renderer.setPixelRatio === 'function') {
        const rawDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
        this.renderer.setPixelRatio(Math.max(1.0, Math.min(rawDpr, 3.0)));
      }
    }

    const w = Math.max(320, this.container.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 1280));
    const h = Math.max(240, this.container.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 800));
    const isPortrait = w / h < 0.85;
    this.pokerBlackjackRig?.setPortraitScale(isPortrait);
    this.partnerManager?.setPortraitPokerSemicircle(
      Boolean(isPortrait && this.activePokerBlackjackMode === 'poker'),
    );
    this.syncForegroundHandDip();

    this.lastProjectedRefScreen = [];
    this.syncStageVisibility();

    // 4. Snap-recompute CameraPose + overhead pitch feather immediately within 1 frame (0ms stale offset) while preserving CardAtlasComposer slots!
    this.tableCamActive = preservedTableCamActive;
    this.tableCamLocked = preservedTableCamLocked;
    this.snapCurrentCameraToDesired();
    this.syncDirectorSeatIsolation();
    this.syncOverheadPitchFeatherFromCamera();
    if (!this.isLobbyView && this.lastVisualState) {
      this.syncVisualState(this.lastVisualState);
    }
  };

  // ==========================================================================
  // POINTER-CAPTURE HAND GESTURE STATE MACHINE (TOUCH SCRUB, REORDER & FLICK)
  // ==========================================================================

  private findHandCardFromScreenPoint(
    clientX: number,
    clientY: number,
    allowLooseFallback = false,
  ): { clickKey: string; cardId: string; slotIndex: number } | null {
    const hit = this.pickSceneHit(clientX, clientY);
    if (hit?.cardProxy?.kind === 'hand_card' && hit.cardProxy.cardId) {
      return {
        clickKey: hit.cardProxy.key,
        cardId: hit.cardProxy.cardId,
        slotIndex: hit.cardProxy.slotIndex ?? 0,
      };
    }
    // BUG-035: If exact 3D scene hit ALREADY landed cleanly on a Stock Pile, Discard Pile, Pond, Rival Fan, or Wild Suit,
    // NEVER allow the hand bounding-box fallback to reach upward and steal the Stock Pile tap!
    if (hit?.cardProxy && hit.cardProxy.kind !== 'hand_card') {
      return null;
    }

    // Fallback to exact 2D screen bounds:
    // - On pointerdown tap (!allowLooseFallback): ZERO upward minY steal above the hand (only tight 4px horizontal gap tiebreaker)
    // - During active horizontal touch_scrub (allowLooseFallback): smooth +-20px band scrubbing across neighbor gaps
    const bounds = this.getHandCardScreenBounds();
    if (bounds.length === 0) return null;
    const padTop = allowLooseFallback ? 18 : 0;
    const padBottom = allowLooseFallback ? 22 : 10;
    const maxHorizGap = allowLooseFallback ? 18 : 4;
    let bestIdx = -1;
    let bestDist = Infinity;
    let bestRow = -1;
    let bestPlayable = false;
    for (let i = 0; i < bounds.length; i += 1) {
      const b = bounds[i];
      if (clientY < b.minY - padTop || clientY > b.maxY + padBottom) continue;
      const d =
        clientX >= b.minX && clientX <= b.maxX
          ? 0
          : Math.min(Math.abs(clientX - b.minX), Math.abs(clientX - b.maxX));
      if (d > maxHorizGap) continue;
      const entry = this.findVisualHandEntry(b.clickKey, b.cardId);
      const playable = Boolean(entry?.isPlayable);
      const isBetter =
        bestIdx < 0 ||
        (d === 0 && bestDist > 0) ||
        (d === bestDist && b.row > bestRow) ||
        (d === bestDist && b.row === bestRow && playable && !bestPlayable) ||
        (d === bestDist && b.row === bestRow && playable === bestPlayable && i > bestIdx) ||
        (d > 0 && d < bestDist);
      if (isBetter) {
        bestDist = d;
        bestRow = b.row;
        bestPlayable = playable;
        bestIdx = i;
      }
    }
    if (bestIdx >= 0) {
      const b = bounds[bestIdx];
      return { clickKey: b.clickKey, cardId: b.cardId, slotIndex: bestIdx };
    }
    return null;
  }

  private findVisualHandEntry(clickKey: string, cardId?: string): VisualHandCard | undefined {
    if (!this.lastVisualState) return undefined;
    return this.lastVisualState.humanHand.find(
      (h) => (cardId && h.card.id === cardId) || h.clickKey === clickKey,
    );
  }

  private findDomDropTarget(clientX: number, clientY: number): {
    el: HTMLElement;
    kind: 'rival' | 'knock';
    rivalId?: string;
  } | null {
    if (typeof document === 'undefined') return null;
    const knockEl = document.querySelector<HTMLElement>('[data-drop-knock]');
    if (knockEl) {
      const r = knockEl.getBoundingClientRect();
      if (
        r.width > 0 &&
        clientX >= r.left - 10 &&
        clientX <= r.right + 10 &&
        clientY >= r.top - 10 &&
        clientY <= r.bottom + 10
      ) {
        return { el: knockEl, kind: 'knock' };
      }
    }

    const rivalEls = document.querySelectorAll<HTMLElement>('[data-drop-rival]');
    for (const el of rivalEls) {
      const r = el.getBoundingClientRect();
      if (
        r.width > 0 &&
        clientX >= r.left - 10 &&
        clientX <= r.right + 10 &&
        clientY >= r.top - 10 &&
        clientY <= r.bottom + 10
      ) {
        return { el, kind: 'rival', rivalId: el.dataset.dropRival };
      }
    }
    // Stage 7.5 [GFX-P0-02]: Studio Monitors hide [data-drop-rival] strips via app.css; allow dragging cards directly onto
    // any live non-disabled, non-folded .bc-dual-monitor[data-seat-id] pane in Go Fish!
    const monEls = document.querySelectorAll<HTMLElement>(
      '.bc-dual-monitor[data-seat-id]:not(.is-disabled):not([data-folded="true"])',
    );
    for (const el of monEls) {
      const seatId = el.dataset.seatId?.trim();
      if (!seatId) continue;
      const r = el.getBoundingClientRect();
      if (
        r.width > 0 &&
        r.height > 0 &&
        clientX >= r.left - 10 &&
        clientX <= r.right + 10 &&
        clientY >= r.top - 10 &&
        clientY <= r.bottom + 10
      ) {
        return { el, kind: 'rival', rivalId: seatId };
      }
    }
    return null;
  }

  private setDropHoverElement(el: HTMLElement | null): void {
    if (this.activeDropElement === el) return;
    this.activeDropElement?.classList.remove('is-drop-hover');
    this.activeDropElement = el;
    this.activeDropElement?.classList.add('is-drop-hover');
  }

  private cancelActiveGesture(): void {
    if (this.activeGesture?.holdTimer) {
      clearTimeout(this.activeGesture.holdTimer);
    }
    this.activeGesture = null;
    this.setDropHoverElement(null);
    this.cardPool?.setDraggedHandCard(null);
    this.cardPool?.setPulledTableCard(null);
    this.partnerManager?.setHoveredRivalTarget(null);
  }

  private shouldTouchBypassStaging(hc: VisualHandCard): boolean {
    const st = this.lastVisualState;
    if (!st) return true;
    // 0. Old Maid live defensive bait-jutting during rival turns acts in 1 instant tap
    if (st.gameId === 'old_maid' && !st.isHumanTurn) return true;
    // 1. Illegal / unplayable card taps immediately shake & explain the rule!
    if (!hc.isPlayable) return true;
    // 2. 1-card Classic Flip War flips immediately on 1st tap
    if (st.gameId === 'classic_war' && st.humanHand.length <= 1) return true;
    // 3. Hearts Pass-3 phase toggles card selection (0..3) directly on 1st tap
    if (st.gameId === 'hearts' && st.phase === 'passing_cards') return true;
    return false;
  }

  private readonly onTouchStart = (): void => {
    if (this.disposed) return;
    if (this.coldOpenState) {
      this.cancelVenueColdOpen();
    }
  };

  private readonly onPointerDown = (e: PointerEvent): void => {
    if (this.disposed) return;
    if (this.coldOpenState) {
      this.cancelVenueColdOpen();
    }
    if (this.isLobbyView) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const targetEl = e.target as Node | null;
      if (targetEl && this.renderer?.domElement && targetEl !== this.renderer.domElement) return;
      if (typeof document !== 'undefined' && document.querySelector('#modal-root.is-open')) return;
      this.lobbyPointerDown = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
      };
      return;
    }
    const isOrbitMouseBtn =
      e.pointerType === 'mouse' && (e.button === 1 || e.button === 2 || (e.button === 0 && e.altKey));
    if (e.pointerType === 'mouse' && e.button !== 0 && !isOrbitMouseBtn) return;

    this.cancelActiveGesture();

    try {
      this.renderer.domElement.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic pointer events in headless tests may omit active pointerId capture
    }

    const isTouch = e.pointerType !== 'mouse';
    if (isOrbitMouseBtn) {
      this.activeGesture = {
        pointerId: e.pointerId,
        isTouch,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        startedAtMs: performance.now(),
        mode: 'camera_orbit',
        orbitStartYaw: this.orbitYawRad,
        orbitStartPitch: this.orbitPitchRad,
      };
      this.renderer.domElement.style.cursor = 'grabbing';
      return;
    }

    const handHit = this.findHandCardFromScreenPoint(e.clientX, e.clientY);

    // Instant 1-frame smooth yield back to Broadcast Home Rail when player touches their hand during a passive
    // rival pan/whip-pan (never interrupting Go Fish Ask-Cam target lock or locked Table-Cam!).
    if (
      handHit &&
      this.directorShot.isDirectorOwned &&
      !this.tableCamLocked &&
      this.targetLockSeat === null &&
      (this.directorShot.activePreset === 'eyes_over_cards' ||
        this.directorShot.activePreset === 'whip_pan_chain' ||
        this.directorShot.activePreset === 'close_up_rival')
    ) {
      this.releaseDirectorCamera(260);
    }

    if (handHit) {
      const wasAlreadyStaged =
        this.stagedHandCard !== null && this.stagedHandCard.cardId === handHit.cardId;

      const bounds = this.getHandCardScreenBounds();
      const hasMultipleRows = bounds.some((b) => b.row > 0);
      const row0Bounds = hasMultipleRows ? bounds.filter((b) => b.row === 0) : [];
      const row0TopY =
        row0Bounds.length > 0 ? Math.min(...row0Bounds.map((b) => b.minY)) : undefined;
      const playZoneMaxClientY =
        row0TopY !== undefined
          ? Math.min(row0TopY - 10, e.clientY + PLAY_ZONE_DRAG_UP_THRESHOLD_PX)
          : e.clientY + PLAY_ZONE_DRAG_UP_THRESHOLD_PX;

      const gesture: ActivePointerGesture = {
        pointerId: e.pointerId,
        isTouch,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        startedAtMs: performance.now(),
        mode: isTouch ? 'touch_card_press' : 'mouse_card_press',
        initialCardId: handHit.cardId,
        initialClickKey: handHit.clickKey,
        initialSlotIndex: handHit.slotIndex,
        scrubbedClickKey: handHit.clickKey,
        scrubbedCardId: handHit.cardId,
        wasAlreadyStaged,
        holdReorderLatched: false,
        lastHoverSlot: handHit.slotIndex,
        hadEnteredPlayZone: false,
        playZoneMaxClientY,
      };

      this.handFocusLatched = true;
      this.cardPool.setHoveredHandKey(handHit.cardId);
      this.cardPool.setHoveredBlindSlot(null);

      if (isTouch && !wasAlreadyStaged) {
        // Holding stationary for 175ms latches horizontal grab-to-reorder without treating a slow 1st tap as a 2nd-tap commit!
        gesture.holdTimer = setTimeout(() => {
          if (
            this.activeGesture === gesture &&
            gesture.mode === 'touch_card_press' &&
            gesture.initialCardId
          ) {
            gesture.holdReorderLatched = true;
          }
        }, TOUCH_HOLD_REORDER_MS);
      }

      this.activeGesture = gesture;
      return;
    }

    const st = this.lastVisualState;
    const tableHit = this.pickSceneHit(e.clientX, e.clientY);
    let tablePullSource: ActivePointerGesture['tablePullSource'];
    if (st?.isHumanTurn && tableHit?.cardProxy) {
      const cp = tableHit.cardProxy;
      if (cp.kind === 'pond' && st.pond.isClickable) {
        tablePullSource = {
          kind: 'pond',
          pondSlot: cp.slotIndex,
          faceUpCard: null,
        };
      } else if (cp.kind === 'center_card' && cp.key === 'gin_draw_discard') {
        const upcard = st.centerCards.find((cc) => cc.clickActionId === 'gin_draw_discard');
        if (upcard?.isClickable) {
          tablePullSource = {
            kind: 'discard',
            actionKey: cp.key,
            faceUpCard: upcard.card,
          };
        }
      } else if (
        cp.kind === 'rival_blind_slot' &&
        cp.rivalId &&
        cp.slotIndex !== undefined &&
        st.gameId === 'old_maid'
      ) {
        const donor = st.rivals.find((r) => r.playerId === cp.rivalId && r.allowBlindSlotPick);
        if (donor) {
          tablePullSource = {
            kind: 'rival_blind_slot',
            rivalId: cp.rivalId,
            rivalSlotIndex: cp.slotIndex,
            faceUpCard: null,
          };
        }
      }
    }

    this.activeGesture = {
      pointerId: e.pointerId,
      isTouch,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      startedAtMs: performance.now(),
      lastMoveAtMs: performance.now(),
      vyPxPerSec: 0,
      mode: 'table_tap',
      tablePullSource,
    };
  };

  private readonly onPointerMove = (e: PointerEvent): void => {
    if (this.disposed) return;
    if (this.isLobbyView) {
      if (e.pointerType === 'mouse' && !this.lobbyPointerDown && this.renderer?.domElement) {
        const hover = this.pickLobbySpatialTarget(e.clientX, e.clientY);
        this.renderer.domElement.style.cursor =
          hover === 'rival' || hover === 'deck_tuck_box' ? 'pointer' : 'default';
      }
      return;
    }

    const g = this.activeGesture;
    if (!g) {
      // Hover inspection (Mouse only): highlight exact cardId & emit live preview!
      if (e.pointerType === 'mouse') {
        const hit = this.pickSceneHit(e.clientX, e.clientY);
        this.renderer.domElement.style.cursor = hit ? 'pointer' : 'default';
        if (hit?.cardProxy?.kind === 'hand_card' && hit.cardProxy.cardId) {
          this.cardPool.setHoveredHandKey(hit.cardProxy.cardId);
          this.cardPool.setHoveredBlindSlot(null);
          this.partnerManager.setHoveredRivalTarget(null);
          this.cardPool.setHoveredPondSlot(null);
          this.setHoveredHandCard({
            clickKey: hit.cardProxy.key,
            cardId: hit.cardProxy.cardId,
          });
        } else if (
          hit?.cardProxy?.kind === 'rival_blind_slot' &&
          hit.cardProxy.rivalId !== undefined &&
          hit.cardProxy.slotIndex !== undefined
        ) {
          this.cardPool.setHoveredHandKey(
            this.stagedHandCard?.cardId ?? this.stagedHandCard?.clickKey ?? null,
          );
          this.cardPool.setHoveredBlindSlot({
            rivalId: hit.cardProxy.rivalId,
            slotIndex: hit.cardProxy.slotIndex,
          });
          const rv = this.lastVisualState?.rivals.find(
            (r) => r.playerId === hit.cardProxy!.rivalId,
          );
          const rvCnt = Math.max(1, Math.min(14, rv?.handCount ?? 1));
          const slotNormX = rvCnt > 1 ? (hit.cardProxy.slotIndex / (rvCnt - 1) - 0.5) * 2.0 : 0.0;
          this.partnerManager.setHoveredRivalTarget({
            rivalId: hit.cardProxy.rivalId,
            slotNormX,
          });
          this.cardPool.setHoveredPondSlot(null);
          this.setHoveredHandCard(null);
        } else if (hit?.rivalSeatId) {
          this.cardPool.setHoveredHandKey(
            this.stagedHandCard?.cardId ?? this.stagedHandCard?.clickKey ?? null,
          );
          this.cardPool.setHoveredBlindSlot(null);
          this.partnerManager.setHoveredRivalTarget({
            rivalId: hit.rivalSeatId,
            slotNormX: 0,
          });
          this.cardPool.setHoveredPondSlot(null);
          this.setHoveredHandCard(null);
        } else if (hit?.cardProxy?.kind === 'pond') {
          this.cardPool.setHoveredHandKey(
            this.stagedHandCard?.cardId ?? this.stagedHandCard?.clickKey ?? null,
          );
          this.cardPool.setHoveredBlindSlot(null);
          this.partnerManager.setHoveredRivalTarget(null);
          this.cardPool.setHoveredPondSlot(hit.cardProxy.slotIndex ?? 0);
          this.setHoveredHandCard(null);
        } else {
          this.cardPool.setHoveredHandKey(
            this.stagedHandCard?.cardId ?? this.stagedHandCard?.clickKey ?? null,
          );
          this.cardPool.setHoveredBlindSlot(null);
          this.partnerManager.setHoveredRivalTarget(null);
          this.cardPool.setHoveredPondSlot(null);
          this.setHoveredHandCard(null);
        }
      }
      return;
    }

    if (e.pointerId !== g.pointerId) return;
    const nowMoveMs = performance.now();
    const dtMoveSec = Math.max(0.004, (nowMoveMs - (g.lastMoveAtMs ?? g.startedAtMs)) / 1000);
    const instVy = (e.clientY - g.lastY) / dtMoveSec;
    g.vyPxPerSec = g.vyPxPerSec !== undefined ? g.vyPxPerSec * 0.45 + instVy * 0.55 : instVy;
    g.lastMoveAtMs = nowMoveMs;
    g.lastX = e.clientX;
    g.lastY = e.clientY;
    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;

    if (g.mode === 'table_tap') {
      if (g.tablePullSource && Math.hypot(dx, dy) > 10) {
        g.mode = 'pulling_table_card';
      } else if (!g.tablePullSource && Math.hypot(dx, dy) > 14) {
        // Dragging on open room / backdrop / felt smoothly turns & tilts the player's seated gaze!
        const startHit = this.pickSceneHit(g.startX, g.startY);
        if (!startHit) {
          g.mode = 'camera_orbit';
          g.orbitStartYaw = this.orbitYawRad;
          g.orbitStartPitch = this.orbitPitchRad;
          g.orbitLastX = e.clientX;
          g.orbitLastY = e.clientY;
          this.renderer.domElement.style.cursor = 'grabbing';
        } else {
          return;
        }
      } else {
        return;
      }
    }

    if (g.mode === 'camera_orbit') {
      const stepDx = e.clientX - (g.orbitLastX ?? g.startX);
      const stepDy = e.clientY - (g.orbitLastY ?? g.startY);
      g.orbitLastX = e.clientX;
      g.orbitLastY = e.clientY;
      const instVx = stepDx / dtMoveSec;
      g.vxPxPerSec = g.vxPxPerSec !== undefined ? g.vxPxPerSec * 0.45 + instVx * 0.55 : instVx;
      this.applyThumbCameraDrag(stepDx, stepDy);
      return;
    }

    if (g.mode === 'pulling_table_card' && g.tablePullSource) {
      if (
        g.tablePullSource.kind === 'rival_blind_slot' &&
        g.tablePullSource.rivalId &&
        g.tablePullSource.rivalSlotIndex !== undefined
      ) {
        const rv = this.lastVisualState?.rivals.find(
          (r) => r.playerId === g.tablePullSource!.rivalId,
        );
        const rvCnt = Math.max(1, Math.min(14, rv?.handCount ?? 1));
        const slotNormX =
          rvCnt > 1 ? (g.tablePullSource.rivalSlotIndex / (rvCnt - 1) - 0.5) * 2.0 : 0.0;
        this.partnerManager.setHoveredRivalTarget({
          rivalId: g.tablePullSource.rivalId,
          slotNormX,
        });
      }
      this.cardPool.setPulledTableCard({
        sourceKind: g.tablePullSource.kind,
        pondSlot: g.tablePullSource.pondSlot,
        rivalId: g.tablePullSource.rivalId,
        rivalSlotIndex: g.tablePullSource.rivalSlotIndex,
        faceUpCard: g.tablePullSource.faceUpCard,
        dxPx: dx,
        dyPx: dy,
        clientX: e.clientX,
        clientY: e.clientY,
        isTouch: g.isTouch,
      });
      return;
    }

    if (g.mode === 'mouse_card_press' && g.initialCardId) {
      if (Math.abs(dx) > HORIZONTAL_DRAG_THRESHOLD_PX || dy < -14) {
        g.mode = 'dragging_card';
      }
    } else if (g.mode === 'touch_card_press' && g.initialCardId) {
      if (dy < -18) {
        // Upward flick/drag onto table play zone!
        if (g.holdTimer) clearTimeout(g.holdTimer);
        g.mode = 'dragging_card';
      } else if (Math.abs(dx) > HORIZONTAL_DRAG_THRESHOLD_PX) {
        if (g.holdTimer) clearTimeout(g.holdTimer);
        g.mode = g.wasAlreadyStaged || g.holdReorderLatched ? 'dragging_card' : 'touch_scrub';
      }
    } else if (g.mode === 'touch_scrub' && dy <= -32 && g.scrubbedCardId) {
      // Transition cleanly from horizontal thumb-scrub directly into upward drag-to-play of the scrubbed card!
      g.initialCardId = g.scrubbedCardId;
      g.initialClickKey = g.scrubbedClickKey;
      g.mode = 'dragging_card';
    }

    if (g.mode === 'touch_scrub') {
      const underFinger = this.findHandCardFromScreenPoint(e.clientX, e.clientY, true);
      if (
        underFinger &&
        (underFinger.cardId !== g.scrubbedCardId || underFinger.clickKey !== g.scrubbedClickKey)
      ) {
        g.scrubbedClickKey = underFinger.clickKey;
        g.scrubbedCardId = underFinger.cardId;
        this.cardPool.setHoveredHandKey(underFinger.cardId);
        this.setStagedHandCard({ clickKey: underFinger.clickKey, cardId: underFinger.cardId });
        this.callbacks.onHandReorderSlide?.();
      }
      return;
    }

    if (g.mode === 'dragging_card' && g.initialCardId) {
      if (g.initialClickKey) {
        this.setHoveredHandCard({ clickKey: g.initialClickKey, cardId: g.initialCardId });
      }
      const playMaxY = g.playZoneMaxClientY ?? g.startY + PLAY_ZONE_DRAG_UP_THRESHOLD_PX;
      const isPlayZoneReady = e.clientY <= playMaxY;
      if (isPlayZoneReady) {
        g.hadEnteredPlayZone = true;
      }
      this.cardPool.setDraggedHandCard(g.initialCardId, {
        x: dx,
        y: dy,
        space: 'pixels',
        playZoneReady: isPlayZoneReady,
      });

      const dragState = this.cardPool.getDraggedHandState();
      if (
        dragState &&
        !isPlayZoneReady &&
        g.lastHoverSlot !== undefined &&
        dragState.hoverSlotIndex !== g.lastHoverSlot
      ) {
        g.lastHoverSlot = dragState.hoverSlotIndex;
        this.callbacks.onHandReorderSlide?.();
      }

      const dropTarget = isPlayZoneReady ? this.findDomDropTarget(e.clientX, e.clientY) : null;
      this.setDropHoverElement(dropTarget?.el ?? null);
    }
  };

  private readonly onPointerUp = (e: PointerEvent): void => {
    if (this.disposed) return;
    if (this.isLobbyView) {
      const down = this.lobbyPointerDown;
      this.lobbyPointerDown = null;
      if (!down || down.pointerId !== e.pointerId) return;
      const targetEl = e.target as Node | null;
      if (targetEl && this.renderer?.domElement && targetEl !== this.renderer.domElement) return;
      if (typeof document !== 'undefined' && document.querySelector('#modal-root.is-open')) return;
      const travelPx = Math.hypot(e.clientX - down.startX, e.clientY - down.startY);
      if (travelPx > 10) return;
      const hitKind = this.pickLobbySpatialTarget(e.clientX, e.clientY);
      if (!hitKind) return;
      if (hitKind === 'rival') {
        this.partnerManager?.triggerDirectorExpression('north', 'smug_win', 900);
        this.partnerManager?.setDirectorGazeTarget('north', 'player');
      } else if (hitKind === 'deck_tuck_box') {
        this.lobbyStage?.triggerTuckBoxTapBounce?.();
      } else if (hitKind === 'window_venue') {
        this.setAtmosphereMood({ sunbeamWarmth: 1.24, spotlightFocus: 1.12, durationMs: 700 });
      }
      this.lobbySpatialTapCb?.(hitKind);
      return;
    }
    const g = this.activeGesture;
    if (!g || e.pointerId !== g.pointerId) return;

    if (g.holdTimer) clearTimeout(g.holdTimer);
    try {
      if (this.renderer.domElement.hasPointerCapture(e.pointerId)) {
        this.renderer.domElement.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore synthetic events
    }

    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;
    const playMaxY = g.playZoneMaxClientY ?? g.startY + PLAY_ZONE_DRAG_UP_THRESHOLD_PX;
    const isUpwardMomentumFlick =
      dy <= -34 && (g.vyPxPerSec ?? 0) <= -620 && Math.abs(dy) > Math.abs(dx) * 0.85;
    const isReleasedInPlayZone = e.clientY <= playMaxY || isUpwardMomentumFlick;
    const dropTarget = isReleasedInPlayZone ? this.findDomDropTarget(e.clientX, e.clientY) : null;

    this.setDropHoverElement(null);
    this.partnerManager.setHoveredRivalTarget(null);
    this.activeGesture = null;

    if (g.mode === 'camera_orbit') {
      this.releaseThumbCameraDrag(g.vxPxPerSec ?? 0, g.vyPxPerSec ?? 0);
      this.renderer.domElement.style.cursor = 'default';
      return;
    }

    // 0. Bidirectional Table-to-Hand Pull Release (Stock / Discard / Pond / Neighbor Fan -> Chosen Hand Slot!)
    if (g.mode === 'pulling_table_card' && g.tablePullSource) {
      const insertSlot = this.cardPool.getPulledTableInsertSlot() ?? undefined;
      this.cardPool.setPulledTableCard(null);
      const src = g.tablePullSource;
      const rect = this.renderer.domElement.getBoundingClientRect();
      const inLowerHalf = rect.height > 0 && e.clientY >= rect.top + rect.height * 0.44;
      const isWarDeckFlip =
        this.lastVisualState?.gameId === 'classic_war' && src.kind === 'pond';
      const pulledTowardHand = isWarDeckFlip
        ? Math.hypot(dx, dy) >= 12
        : dy >= 14 || inLowerHalf || Math.hypot(dx, dy) >= 24;
      if (!pulledTowardHand) {
        return;
      }
      this.clearStagedHandCard();
      if (src.kind === 'pond') {
        this.callbacks.onPondClick?.(src.pondSlot, insertSlot);
      } else if (src.kind === 'discard' && src.actionKey) {
        this.callbacks.onCenterCardClick?.(src.actionKey, insertSlot);
      } else if (
        src.kind === 'rival_blind_slot' &&
        src.rivalId &&
        src.rivalSlotIndex !== undefined
      ) {
        this.callbacks.onRivalBlindSlotClick?.(src.rivalId, src.rivalSlotIndex, insertSlot);
      }
      return;
    }

    // 1. Tabletop tap (Pond, Center Discard, Rival Blind Slot, Wild Suit, Pass Envelope, Poise-Then-Tap-Baize, or Tap-to-Hasten)
    if (g.mode === 'table_tap') {
      if (Math.hypot(dx, dy) > 16) return;
      const hit = this.pickSceneHit(e.clientX, e.clientY);
      const st = this.lastVisualState;
      const staged = this.stagedHandCard;

      if (!hit) {
        if (st && !st.isHumanTurn) {
          this.callbacks.onBaizeTapDuringCpuTurn?.();
          return;
        }
        // Poise-Then-Tap-Baize: if a playable card is lifted/poised and user taps the upper felt play zone, play it onto the baize!
        const rect = this.renderer.domElement.getBoundingClientRect();
        const isPlayBaizeTap =
          rect.height > 0 && e.clientY <= rect.top + rect.height * 0.62;
        if (
          staged &&
          isPlayBaizeTap &&
          st?.isHumanTurn &&
          st.phase === 'playing' &&
          (st.gameId === 'hearts' ||
            st.gameId === 'crazy_eights' ||
            st.gameId === 'gin_rummy' ||
            st.gameId === 'classic_war' ||
            st.gameId === 'old_maid' ||
            (st.gameId === 'go_fish' &&
              (st.rivals.length === 1 ||
                Boolean(
                  (() => {
                    const e = this.findVisualHandEntry(staged.clickKey, staged.cardId);
                    return Boolean(e?.isGoFishSetReady || e?.isGoFishCapReady);
                  })(),
                ))))
        ) {
          const entry = this.findVisualHandEntry(staged.clickKey, staged.cardId);
          if (entry?.isPlayable) {
            const commitId = staged.cardId;
            this.clearStagedHandCard();
            (this.callbacks.onHandCardPlayCommit ?? this.callbacks.onHandCardClick)?.(commitId);
            return;
          }
        }
        this.clearStagedHandCard();
        if (this.handFocusLatched || this.manualFocusSeat !== null) {
          this.handFocusLatched = false;
          this.manualFocusSeat = null;
          this.updateDesiredCameraPose();
        }
        return;
      }
      if (hit.cardProxy) {
        const cp = hit.cardProxy;
        if (cp.kind === 'pond') {
          this.manualFocusSeat = null;
          this.updateDesiredCameraPose();
          this.cardPool.setHoveredPondSlot(null);
          this.clearStagedHandCard();
          this.callbacks.onPondClick?.(cp.slotIndex);
        } else if (cp.kind === 'center_card') {
          this.manualFocusSeat = null;
          this.updateDesiredCameraPose();
          // If a playable card is poised in Crazy Eights / Hearts / Gin (discarding), tapping the center pile plays that poised card directly onto it!
          if (
            staged &&
            st?.isHumanTurn &&
            st.phase === 'playing' &&
            cp.key !== 'gin_draw_discard'
          ) {
            const entry = this.findVisualHandEntry(staged.clickKey, staged.cardId);
            if (entry?.isPlayable) {
              const commitId = staged.cardId;
              this.clearStagedHandCard();
              (this.callbacks.onHandCardPlayCommit ?? this.callbacks.onHandCardClick)?.(commitId);
              return;
            }
          }
          this.clearStagedHandCard();
          this.callbacks.onCenterCardClick?.(cp.key);
        } else if (cp.kind === 'table_stack') {
          this.manualFocusSeat = null;
          this.updateDesiredCameraPose();
          this.clearStagedHandCard();
          this.callbacks.onTableStackClick?.(cp.key);
        } else if (cp.kind === 'rival_blind_slot' && cp.rivalId && cp.slotIndex !== undefined) {
          if (staged && st?.gameId === 'go_fish' && st.isHumanTurn) {
            const commitId = staged.cardId;
            this.clearStagedHandCard();
            this.callbacks.onHandCardDropOnRival?.(commitId, cp.rivalId);
            return;
          }
          this.clearStagedHandCard();
          this.callbacks.onRivalBlindSlotClick?.(cp.rivalId, cp.slotIndex);
        } else if (cp.kind === 'wild_suit') {
          this.clearStagedHandCard();
          this.callbacks.onWildSuitClick?.(cp.key as Suit);
        } else if (cp.kind === 'pass_envelope') {
          this.clearStagedHandCard();
          this.callbacks.onPassEnvelopeClick?.();
        }
        return;
      }
      if (hit.diegeticControl === 'pond_pebble') {
        this.clearStagedHandCard();
        this.callbacks.onPondClick?.();
      }
      if (hit.rivalSeatId) {
        this.manualFocusSeat = null;
        const stagedForRival = this.stagedHandCard;
        if (stagedForRival && st?.gameId === 'go_fish' && st.isHumanTurn) {
          const cid = stagedForRival.cardId;
          this.clearStagedHandCard();
          this.callbacks.onHandCardDropOnRival?.(cid, hit.rivalSeatId);
        } else {
          this.callbacks.onRivalSeatClick?.(hit.rivalSeatId);
        }
        this.updateDesiredCameraPose();
      }
      return;
    }

    // 2. Touch Scrub Release inside hand band -> latches the scrubbed card as Selected/Staged (zero blind-fire!)
    if (g.mode === 'touch_scrub') {
      const targetKey = g.scrubbedClickKey ?? g.initialClickKey;
      const targetId = g.scrubbedCardId ?? g.initialCardId;
      if (!targetKey || !targetId) return;
      const scrubbedEntry = this.findVisualHandEntry(targetKey, targetId);
      if (
        scrubbedEntry &&
        !scrubbedEntry.isPlayable &&
        this.lastVisualState?.phase !== 'passing_cards'
      ) {
        this.setStagedHandCard(null);
        this.cardPool.setHoveredHandKey(null);
        this.callbacks.onHandCardClick?.(targetId);
        return;
      }
      this.setStagedHandCard({ clickKey: targetKey, cardId: targetId });
      this.cardPool.setHoveredHandKey(targetId);
      return;
    }

    // 3. Active Card Drag Release (Horizontal Reorder OR Upward Table Play / Rival Drop / Knock Drop)
    if (g.mode === 'dragging_card' && g.initialClickKey && g.initialCardId) {
      this.setHoveredHandCard(null);
      if (isReleasedInPlayZone) {
        // Snapshot exact 3D release pose BEFORE clearing dragInputState so card flies/bounces with 0.0px snap-back teleport!
        this.cardPool.snapshotDraggedCardRelease();
        this.cardPool.setDraggedHandCard(null);
        this.setStagedHandCard(null);
        const stNow = this.lastVisualState;
        const draggedHc = this.findVisualHandEntry(g.initialClickKey, g.initialCardId);
        // Hearts Pass-3 One-Way Upward Drag Law: dragging an unselected card upward stages it into the Pass Tray; dragging an already-selected card upward keeps it staged!
        if (stNow?.gameId === 'hearts' && stNow.phase === 'passing_cards') {
          if (!draggedHc?.isSelected) {
            this.callbacks.onHandCardClick?.(g.initialCardId);
          }
          return;
        }
        if (dropTarget?.kind === 'knock') {
          this.callbacks.onHandCardDropOnKnock?.(g.initialCardId);
        } else if (dropTarget?.kind === 'rival' && dropTarget.rivalId) {
          this.callbacks.onHandCardDropOnRival?.(g.initialCardId, dropTarget.rivalId);
        } else {
          // Stage 7.5 [GFX-P0-02]: Check 3D rival card fan, 3D rival body/Studio Monitor/PiP seat hit, OR table Trio/Layoff meld!
          const dropHit = this.pickSceneHit(e.clientX, e.clientY);
          const droppedRivalId =
            dropHit?.cardProxy?.kind === 'rival_blind_slot'
              ? dropHit.cardProxy.rivalId
              : dropHit?.rivalSeatId;
          if (droppedRivalId && this.lastVisualState?.gameId === 'go_fish') {
            this.callbacks.onHandCardDropOnRival?.(g.initialCardId, droppedRivalId);
          } else if (
            dropHit?.cardProxy?.kind === 'table_stack' &&
            (dropHit.cardProxy.key.startsWith('cap:') ||
              dropHit.cardProxy.key.startsWith('layoff:'))
          ) {
            this.callbacks.onTableStackClick?.(dropHit.cardProxy.key);
          } else {
            this.triggerPlayerLaydownFollow(420);
            (this.callbacks.onHandCardPlayCommit ?? this.callbacks.onHandCardClick)?.(g.initialCardId);
          }
        }
        return;
      }

      // Released back inside the hand band:
      // Check for tactile In-Hand "Drag-Kiss" Twin Pairing (dragging a card directly onto its matching-rank twin in Old Maid or slammable Go Fish set!)
      const stNowInHand = this.lastVisualState;
      const draggedHcInHand = this.findVisualHandEntry(g.initialClickKey, g.initialCardId);
      if (
        this.callbacks.onPairOrSlamHandCards &&
        draggedHcInHand &&
        draggedHcInHand.card.id !== 'spades-12' &&
        ((stNowInHand?.gameId === 'old_maid' && draggedHcInHand.isPlayable) ||
          (stNowInHand?.gameId === 'go_fish' &&
            Boolean(stNowInHand.slammableGoFishRanks?.includes(draggedHcInHand.card.rank))))
      ) {
        const handBounds = this.getHandCardScreenBounds();
        const kissedTwinBound = handBounds.find((b) => {
          if (b.cardId === g.initialCardId) return false;
          if (
            e.clientX < b.minX - 16 ||
            e.clientX > b.maxX + 16 ||
            e.clientY < b.minY - 26 ||
            e.clientY > b.maxY + 26
          ) {
            return false;
          }
          const otherHc = this.findVisualHandEntry(b.clickKey, b.cardId);
          return (
            Boolean(otherHc) &&
            otherHc!.card.id !== 'spades-12' &&
            otherHc!.card.rank === draggedHcInHand.card.rank
          );
        });
        if (kissedTwinBound) {
          this.cardPool.snapshotDraggedCardRelease();
          this.cardPool.setDraggedHandCard(null);
          this.setStagedHandCard(null);
          this.callbacks.onPairOrSlamHandCards(
            g.initialCardId,
            kissedTwinBound.cardId,
            draggedHcInHand.card.rank,
          );
          return;
        }
      }

      const dragState = this.cardPool.getDraggedHandState();
      if (
        g.hadEnteredPlayZone &&
        dragState &&
        g.initialSlotIndex !== undefined &&
        dragState.hoverSlotIndex === g.initialSlotIndex
      ) {
        // Pulled dragged card back down into hand band -> cancel safely without playing!
        this.cardPool.setDraggedHandCard(null);
        return;
      }

      const committedOrder = this.cardPool.commitDraggedHandReorder();
      this.callbacks.onHandReorderSlide?.();
      if (committedOrder) {
        this.callbacks.onHandOrderChange?.(committedOrder);
      }
      return;
    }

    // 4. Clean Tap / Click on a Hand Card — Desktop 1-Click + Drag / Touch 2-Stage Poise-or-Pull
    const clickKey = g.initialClickKey;
    const cardId = g.initialCardId;
    if (!clickKey || !cardId) return;
    if (this.manualFocusSeat !== null) {
      this.manualFocusSeat = null;
      this.updateDesiredCameraPose();
    }

    const hc = this.findVisualHandEntry(clickKey, cardId);
    const stNow = this.lastVisualState;
    const isMultiRivalGoFish =
      stNow?.gameId === 'go_fish' &&
      stNow.isHumanTurn &&
      stNow.rivals.filter((r) => r.handCount > 0).length >= 2 &&
      !(
        hc &&
        (hc.groupSize >= 4 ||
          hc.isGoFishSetReady ||
          hc.isGoFishCapReady ||
          (hc.badgeText && hc.badgeText.includes('SLAM')))
      );

    if (!g.isTouch) {
      // Mouse hover already disambiguated & previewed the lifted card -> 1-click direct tactile play/ask
      // (in 3P Go Fish with 2+ active rivals, 1st click stages rank so player can tap either 3D rival or click again!)
      if (isMultiRivalGoFish && !g.wasAlreadyStaged) {
        this.lastStagedAtMs = performance.now();
        this.setStagedHandCard({ clickKey, cardId });
        this.cardPool.setHoveredHandKey(cardId);
        return;
      }
      this.setStagedHandCard(null);
      (this.callbacks.onHandCardPlayCommit ?? this.callbacks.onHandCardClick)?.(cardId);
      return;
    }

    // Touch 2-Stage Poise-or-Pull Confirm:
    if (hc && !hc.isPlayable && stNow?.phase !== 'passing_cards') {
      this.setStagedHandCard(null);
      this.cardPool.setHoveredHandKey(null);
      this.callbacks.onHandCardClick?.(cardId);
      return;
    }
    if (!hc || this.shouldTouchBypassStaging(hc)) {
      this.setStagedHandCard(null);
      this.cardPool.setHoveredHandKey(null);
      this.callbacks.onHandCardClick?.(cardId);
      return;
    }

    const sinceStagedMs = performance.now() - this.lastStagedAtMs;
    if (
      !g.wasAlreadyStaged &&
      this.stagedHandCard &&
      this.stagedHandCard.cardId !== cardId &&
      this.callbacks.onPairOrSlamHandCards
    ) {
      const stagedEntry = this.findVisualHandEntry(
        this.stagedHandCard.clickKey,
        this.stagedHandCard.cardId,
      );
      if (
        stagedEntry &&
        hc &&
        stagedEntry.card.rank === hc.card.rank &&
        stagedEntry.card.id !== 'spades-12' &&
        hc.card.id !== 'spades-12' &&
        ((stNow?.gameId === 'old_maid' && hc.isPlayable) ||
          (stNow?.gameId === 'go_fish' &&
            Boolean(stNow.slammableGoFishRanks?.includes(hc.card.rank))))
      ) {
        // Touch 2-Tap "Pop-&-Clap" Twin Pairing: tapping the matching twin claps both cards onto the felt!
        const firstId = stagedEntry.card.id;
        this.stagedHandCard = null;
        this.callbacks.onStagedHandCardChange?.(null);
        this.callbacks.onPairOrSlamHandCards(firstId, hc.card.id, hc.card.rank);
        return;
      }
    }
    if (g.wasAlreadyStaged) {
      if (sinceStagedMs < 125) {
        return;
      }
      // 2nd tap in-place on the already-poised card commits cleanly!
      this.stagedHandCard = null;
      this.callbacks.onStagedHandCardChange?.(null);
      (this.callbacks.onHandCardPlayCommit ?? this.callbacks.onHandCardClick)?.(cardId);
    } else {
      // 1st touch tap poises card (+28px lift) & updates live Whisper Preview + Primary Action Blade!
      this.lastStagedAtMs = performance.now();
      this.setStagedHandCard({ clickKey, cardId });
      this.cardPool.setHoveredHandKey(cardId);
      this.callbacks.onHandReorderSlide?.();
    }
  };

  private readonly onPointerCancel = (e: PointerEvent): void => {
    if (this.lobbyPointerDown && e.pointerId === this.lobbyPointerDown.pointerId) {
      this.lobbyPointerDown = null;
    }
    if (this.activeGesture && e.pointerId === this.activeGesture.pointerId) {
      this.cancelActiveGesture();
    }
    this.setHoveredHandCard(null);
  };

  private readonly onPointerLeave = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse' && !this.activeGesture) {
      this.renderer.domElement.style.cursor = 'default';
      this.cardPool?.setHoveredHandKey(
        this.stagedHandCard?.cardId ?? this.stagedHandCard?.clickKey ?? null,
      );
      this.cardPool?.setHoveredBlindSlot(null);
      this.cardPool?.setHoveredPondSlot(null);
      this.setHoveredHandCard(null);
    }
  };

  private resolveBlindSlotPickCameraAndRect(fullRect: DOMRect): {
    cam: THREE.PerspectiveCamera;
    rect: DOMRect;
  } {
    const isOldMaidFeltSplit = Boolean(
      !this.isLobbyView &&
        this.lastVisualState?.gameId === 'old_maid' &&
        this.directorShot.isDirectorOwned &&
        this.directorShot.activePreset === 'split_screen_duel' &&
        this.directorShot.splitMode === 'rival_vs_felt' &&
        !this.tableCamActive &&
        !this.thumbDragActive,
    );
    if (!isOldMaidFeltSplit) {
      return { cam: this.camera, rect: fullRect };
    }
    const vw = Math.max(320, fullRect.width);
    const vh = Math.max(240, fullRect.height);
    const isDiagonal = this.directorShot.splitLayout === 'diagonal';
    const splitVertical = isDiagonal ? vw < vh : this.resolveLiveSplitVertical(vw, vh);
    const primaryFrac = isDiagonal ? (splitVertical ? 0.45 : 0.5) : splitVertical ? 0.46 : 0.5;
    const subLeft = splitVertical ? fullRect.left : fullRect.left + fullRect.width * primaryFrac;
    const subTop = splitVertical ? fullRect.top + fullRect.height * primaryFrac : fullRect.top;
    const subW = splitVertical ? fullRect.width : fullRect.width * (1 - primaryFrac);
    const subH = splitVertical ? fullRect.height * (1 - primaryFrac) : fullRect.height;
    const paneRect = {
      left: subLeft,
      top: subTop,
      right: subLeft + subW,
      bottom: subTop + subH,
      width: subW,
      height: subH,
      x: subLeft,
      y: subTop,
      toJSON: () => ({}),
    } as DOMRect;
    this.splitCamSecondary.aspect = subW / Math.max(1, subH);
    this.splitCamSecondary.updateProjectionMatrix();
    this.splitCamSecondary.updateMatrixWorld(true);
    return { cam: this.splitCamSecondary, rect: paneRect };
  }

  private pickSceneHit(
    clientX: number,
    clientY: number,
  ): {
    cardProxy?: CardHitProxy;
    diegeticControl?: DiegeticControlHit;
    rivalSeatId?: string;
  } | null {
    if (this.isLobbyView) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);

    // 1. Exact WYSIWYG 2D projected-quad foreground hand picking first:
    //    Guarantees elevated legal cards (e.g. A♦) strictly win over adjacent tucked illegal cards on tap!
    const handPick = this.cardPool.pickHandCardAtScreenPoint(this.camera, rect, clientX, clientY);
    if (handPick) {
      return { cardProxy: handPick };
    }

    // 2. Exact WYSIWYG 2D projected-quad + 3D ray-plane depth picking for rival Old Maid / Go Fish card fans:
    //    Ensures every card 0..N-1 in angled 3/4 West & East fans AND Plate `06` Final-2 split-screen lower felt pane picks reliably!
    const blindPickView = this.resolveBlindSlotPickCameraAndRect(rect);
    const blindSlotPick = this.cardPool.pickRivalBlindSlotAtScreenPoint(
      blindPickView.cam,
      blindPickView.rect,
      clientX,
      clientY,
    );
    if (blindSlotPick) {
      return { cardProxy: blindSlotPick };
    }

    const nonHandProxies = this.cardPool
      .getRaycastProxies()
      .filter((obj) => (obj.userData?.cardHitProxy as CardHitProxy | undefined)?.kind !== 'hand_card');
    const cardHits = this.raycaster.intersectObjects(nonHandProxies, false);
    if (cardHits.length > 0) {
      return { cardProxy: cardHits[0].object.userData.cardHitProxy as CardHitProxy };
    }

    // Stage 7.5 [GFX-P0-01]: Hit-test live WebGL2 Studio Monitors & PiP scissor rects on the 3D canvas!
    // In Overhead + Dual Monitors mode, rivals are hidden from main pass and outside main camera frustum, so canvas taps
    // and card drops inside any live monitor/PiP rect MUST resolve directly to that rival's playerId.
    const monitorRivalId = this.pickMonitorOrPipRivalAtScreenPoint(rect, clientX, clientY);
    if (monitorRivalId) {
      return { rivalSeatId: monitorRivalId };
    }

    // Stage 7.5 [EMERG-P1-GF-L915-06B]: When Dual Studio Monitors are active, NEVER let clicks on the dark monitor-bay
    // wall pierce through into hidden 3D rival meshes seated behind the bay!
    const dualMonitorBayActive =
      !this.tableCamActive && !this.thumbDragActive && this.activeDualMonitorFeeds.length > 0;
    if (dualMonitorBayActive) {
      let bayMaxYNorm = 0;
      for (const feed of this.activeDualMonitorFeeds) {
        bayMaxYNorm = Math.max(bayMaxYNorm, feed.rectNorm.y + feed.rectNorm.h);
      }
      const clickYNorm = (clientY - rect.top) / Math.max(1, rect.height);
      if (clickYNorm <= bayMaxYNorm + 0.035) {
        return null;
      }
    }

    if (!dualMonitorBayActive) {
      const partnerHits = this.raycaster.intersectObjects(
        this.partnerManager.getRaycastProxies(),
        false,
      );
      if (partnerHits.length > 0) {
        const rid = partnerHits[0].object.userData.rivalSeatHitId as string | undefined;
        if (rid) return { rivalSeatId: rid };
      }
    }

    // Stage 7.5 [GFX-P0-01B]: Generous 2D projected-body fallback for visible targetable rivals in Head-Turn POV,
    // Iso 0-deg, Classic Seated, and Overhead cameras so tapping ears/shoulders/chest never falls through to empty baize!
    const projectedRivalId = this.pickProjectedTargetableRivalAtScreenPoint(rect, clientX, clientY);
    if (projectedRivalId) {
      return { rivalSeatId: projectedRivalId };
    }

    const ctrlHits = this.raycaster.intersectObjects(
      this.worldController.getControlRaycastProxies(),
      false,
    );
    if (ctrlHits.length > 0) {
      const dc = ctrlHits[0].object.userData.diegeticControlHit as DiegeticControlHit;
      if (dc === 'pond_pebble') {
        return { diegeticControl: dc };
      }
    }

    return null;
  }

  /**
   * Stage 7.5 [GFX-P0-01]: Maps 3D canvas taps & upward card drags inside active WebGL2 Studio Monitors or PiP
   * scissor rects directly back to the monitored rival's `playerId`, even while main camera is Overhead Felt!
   */
  private pickMonitorOrPipRivalAtScreenPoint(
    rect: DOMRect,
    clientX: number,
    clientY: number,
  ): string | null {
    if (rect.width <= 0 || rect.height <= 0) return null;
    const nx = (clientX - rect.left) / rect.width;
    const ny = (clientY - rect.top) / rect.height;
    if (nx < 0 || nx > 1 || ny < 0 || ny > 1) return null;

    const anchors = this.partnerManager?.getDirectorSeatWorldAnchors() ?? [];
    const rivals = this.lastVisualState?.rivals ?? [];
    const resolveTargetablePlayerId = (seatOrId: string, feedTargetable?: boolean): string | null => {
      const anchor = this.resolveAnchorForSeatKey(seatOrId, anchors);
      const pid = anchor?.playerId ?? seatOrId.trim();
      if (!pid) return null;
      const rv = rivals.find((r) => r.playerId === pid);
      if (rv) {
        if (rv.allowBlindSlotPick) return null;
        if (rv.isTargetable) return rv.playerId;
        if (this.lastVisualState?.gameId === 'go_fish' && rv.handCount > 0) return rv.playerId;
        if (this.lastVisualState?.pokerHud?.canStareDownSeatIds?.includes(rv.playerId)) {
          return rv.playerId;
        }
        return feedTargetable ? rv.playerId : null;
      }
      return feedTargetable ? pid : null;
    };

    const pad = 0.008;
    if (!this.tableCamActive && !this.thumbDragActive && this.activeDualMonitorFeeds.length > 0) {
      for (const feed of this.activeDualMonitorFeeds) {
        const r = feed.rectNorm;
        if (
          nx >= r.x - pad &&
          nx <= r.x + r.w + pad &&
          ny >= r.y - pad &&
          ny <= r.y + r.h + pad
        ) {
          const pid = resolveTargetablePlayerId(feed.seatOrId, feed.isTargetable);
          if (pid) return pid;
        }
      }
    }
    if (this.activePipFeed) {
      const r = this.activePipFeed.rectNorm;
      if (
        nx >= r.x - pad &&
        nx <= r.x + r.w + pad &&
        ny >= r.y - pad &&
        ny <= r.y + r.h + pad
      ) {
        const pid = resolveTargetablePlayerId(this.activePipFeed.seatOrId, true);
        if (pid) return pid;
      }
    }
    return null;
  }

  /**
   * Stage 7.5 [GFX-P0-01B]: Generous 2D projected-body hit fallback for visible seated targetable rivals
   * across Head-Turn POV, Straight-On 0-deg Iso, Classic Seated & Overhead cameras (zero missed taps on ears/shoulders!).
   */
  private pickProjectedTargetableRivalAtScreenPoint(
    rect: DOMRect,
    clientX: number,
    clientY: number,
  ): string | null {
    if (!this.partnerManager || !this.camera || rect.width <= 0 || rect.height <= 0) return null;
    if (!this.tableCamActive && !this.thumbDragActive && this.activeDualMonitorFeeds.length > 0) {
      return null;
    }
    const rivals = this.lastVisualState?.rivals ?? [];
    if (rivals.length === 0) return null;
    const headBounds = this.partnerManager.getPartnerHeadWorldBounds(false);
    if (headBounds.length === 0) return null;

    this.camera.updateMatrixWorld(true);
    const tmp = new THREE.Vector3();
    let bestId: string | null = null;
    let bestDistSq = Number.POSITIVE_INFINITY;

    for (const hb of headBounds) {
      const rv = rivals.find((r) => r.playerId === hb.playerId);
      if (!rv || rv.allowBlindSlotPick) continue;
      const canTarget =
        rv.isTargetable ||
        (this.lastVisualState?.gameId === 'go_fish' && rv.handCount > 0) ||
        Boolean(this.lastVisualState?.pokerHud?.canStareDownSeatIds?.includes(rv.playerId));
      if (!canTarget) continue;

      let minX = Number.POSITIVE_INFINITY;
      let maxX = Number.NEGATIVE_INFINITY;
      let minY = Number.POSITIVE_INFINITY;
      let maxY = Number.NEGATIVE_INFINITY;
      let validPts = 0;

      const pts = [
        ...hb.corners,
        new THREE.Vector3(hb.center.x, hb.min.y - 0.22, hb.center.z),
      ];
      for (const p of pts) {
        tmp.copy(p).project(this.camera);
        if (tmp.z < -1 || tmp.z > 1) continue;
        const sx = rect.left + (tmp.x * 0.5 + 0.5) * rect.width;
        const sy = rect.top + (-tmp.y * 0.5 + 0.5) * rect.height;
        if (sx < minX) minX = sx;
        if (sx > maxX) maxX = sx;
        if (sy < minY) minY = sy;
        if (sy > maxY) maxY = sy;
        validPts += 1;
      }
      if (validPts < 2) continue;

      if (
        clientX >= minX - 18 &&
        clientX <= maxX + 18 &&
        clientY >= minY - 14 &&
        clientY <= maxY + 14
      ) {
        const cx = (minX + maxX) * 0.5;
        const cy = (minY + maxY) * 0.5;
        const dSq = (clientX - cx) * (clientX - cx) + (clientY - cy) * (clientY - cy);
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestId = rv.playerId;
        }
      }
    }
    return bestId;
  }

  private readonly onWheel = (e: WheelEvent): void => {
    if (this.disposed || this.isLobbyView) return;
    e.preventDefault();
    const step = e.deltaY > 0 ? 0.065 : -0.065;
    this.setCameraOrbitAndZoom(
      this.orbitYawRad,
      this.orbitPitchRad,
      this.cameraZoomFactor + step,
    );
  };

  private readonly onContextMenu = (e: MouseEvent): void => {
    if (!this.isLobbyView) {
      e.preventDefault();
    }
  };

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    dom.addEventListener('touchstart', this.onTouchStart, { passive: true });
    dom.addEventListener('pointermove', this.onPointerMove);
    dom.addEventListener('pointerup', this.onPointerUp);
    dom.addEventListener('pointercancel', this.onPointerCancel);
    dom.addEventListener('pointerleave', this.onPointerLeave);
    dom.addEventListener('wheel', this.onWheel, { passive: false });
    dom.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('resize', this.onWindowResize);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        this.onWindowResize();
      });
      this.resizeObserver.observe(this.container);
    }
  }

  private clearPartnerCoasterBudgetSuppression(): void {
    for (const obj of this.budgetHiddenObjs) {
      if (obj.parent?.name.startsWith('LivingPartner_')) {
        delete obj.userData.__budgetSuppressed;
      }
    }
  }

  private ensurePartnerSyncRivalsHook(): void {
    const pm = this.partnerManager as
      | (LivingPartnerRigManager & { __budgetSyncWrapped?: boolean })
      | undefined;
    if (!pm || pm.__budgetSyncWrapped) return;
    pm.__budgetSyncWrapped = true;
    const origSync = pm.syncRivals.bind(pm);
    pm.syncRivals = (...args: Parameters<LivingPartnerRigManager['syncRivals']>) => {
      const res = origSync(...args);
      this.clearPartnerCoasterBudgetSuppression();
      return res;
    };
  }

  private enforceParkBenchDrawBudget(): void {
    this.ensurePartnerSyncRivalsHook();
    for (const obj of this.budgetHiddenObjs) {
      if (obj.userData?.__budgetSuppressed === true) {
        obj.visible = true;
        delete obj.userData.__budgetSuppressed;
      }
    }
    this.budgetHiddenObjs.clear();
    for (const obj of this.budgetShadowDisabledObjs) {
      if (obj.userData?.__budgetShadowSuppressed === true) {
        obj.castShadow = true;
        delete obj.userData.__budgetShadowSuppressed;
      }
    }
    this.budgetShadowDisabledObjs.clear();
    if (this.governor && this.worldController) {
      this.worldController.setParticleScale(this.governor.getSettings().particleScale);
    }
    if (!this.scene || !this.worldController?.isLivingWorldActive()) {
      return;
    }

    const coasters: THREE.Object3D[] = [];
    const focusRings: THREE.Object3D[] = [];
    const cookbooks: THREE.Object3D[] = [];
    const particles: THREE.Object3D[] = [];
    const waxSeals: THREE.Object3D[] = [];
    const brassClips: THREE.Object3D[] = [];
    const envelopeWaxes: THREE.Object3D[] = [];
    const worldShadowCasters: THREE.Mesh[] = [];
    const shadowsActive = Boolean(this.renderer?.shadowMap?.enabled);
    let drawCount = 0;

    const hasVisibleMaterial = (obj: THREE.Object3D): boolean => {
      const mat = (obj as THREE.Mesh).material;
      if (!mat) return false;
      if (Array.isArray(mat)) return mat.some((m) => m && m.visible !== false);
      return mat.visible !== false;
    };

    const visit = (obj: THREE.Object3D, inPartner: boolean, inCardPool: boolean, inWorld: boolean): void => {
      if (!obj.visible) return;
      const nextInPartner = inPartner || obj.name === 'LivingPartnerRigsRoot';
      const nextInCardPool = inCardPool || obj.name === 'CardInstancedPoolRoot';
      const nextInWorld = inWorld || obj.name === 'WorldTableStageRoot';

      const mesh = obj as THREE.Mesh;
      const inst = obj as THREE.InstancedMesh;
      const pts = obj as THREE.Points;
      const line = obj as THREE.Line;

      if (mesh.isMesh || pts.isPoints || line.isLine) {
        const instanceActive = !inst.isInstancedMesh || inst.count > 0;
        if (instanceActive && hasVisibleMaterial(obj)) {
          // Account for Three.js 2-pass rendering on DoubleSide transparent materials (unless forceSinglePass is true)
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          let passCost = 0;
          for (const m of mats) {
            if (!m || m.visible === false) continue;
            const isDoublePass =
              Boolean(m.transparent) &&
              m.side === THREE.DoubleSide &&
              !(m as THREE.Material & { forceSinglePass?: boolean }).forceSinglePass;
            passCost += isDoublePass ? 2 : 1;
          }
          drawCount += Math.max(1, passCost);
          if (shadowsActive && mesh.isMesh && mesh.castShadow) {
            drawCount += 1;
            if (nextInWorld) {
              worldShadowCasters.push(mesh);
            }
          }
          if (nextInPartner) {
            if (obj.parent?.name.startsWith('LivingPartner_')) {
              coasters.push(obj);
            } else if (obj.parent?.name === 'CookbookStack') {
              cookbooks.push(obj);
            }
          } else if (nextInCardPool) {
            if (obj.name === 'PassEnvelopeWax') {
              envelopeWaxes.push(obj);
            } else if (!inst.isInstancedMesh && mesh.geometry?.type === 'RingGeometry') {
              focusRings.push(obj);
            } else if (inst.isInstancedMesh && inst.instanceMatrix.count === 24) {
              waxSeals.push(obj);
            } else if (inst.isInstancedMesh && inst.instanceMatrix.count === 36) {
              brassClips.push(obj);
            }
          } else if ((nextInWorld && pts.isPoints) || obj.name === 'IndoorLivingAtmosphere') {
            particles.push(obj);
          }
        }
      }

      for (const child of obj.children) {
        visit(child, nextInPartner, nextInCardPool, nextInWorld);
      }
    };

    visit(this.scene, false, false, false);

    const isPokerOrBlackjack = this.activePokerBlackjackMode !== 'inactive';
    const MAX_PARK_BENCH_DRAWS = isPokerOrBlackjack
      ? 20
      : resolveWorldId(this.activeWorldId) === 'pullman_express'
        ? 25
        : 19;
    if (drawCount <= MAX_PARK_BENCH_DRAWS) return;

    const shed = (list: THREE.Object3D[], keepCount = 0): void => {
      for (let i = keepCount; i < list.length && drawCount > MAX_PARK_BENCH_DRAWS; i += 1) {
        const target = list[i];
        if (target.visible) {
          target.visible = false;
          target.userData.__budgetSuppressed = true;
          this.budgetHiddenObjs.add(target);
          drawCount -= 1;
        }
      }
    };

    // Priority order: cosmetic pollen particles -> extra turn coasters -> cookbook props -> seals/clips -> envelope decorative wax
    // NEVER shed activeCardFrameMesh (cardFrames), handShadowMesh (handShadows), or cardMesh.castShadow —
    // cards, highlight frames, inter-card contact shadows & tabletop shadows are core visual craft!
    shed(particles, 0);
    shed(coasters, 1);
    shed(coasters, 0);
    shed(cookbooks, 0);
    shed(waxSeals, 0);
    shed(brassClips, 0);
    shed(envelopeWaxes, 0);
    shed(focusRings, 0);
    // In Poker 6-Max & Blackjack (strict <= 20 draw ceiling across ALL 6 venues including Pullman!),
    // temporarily trim redundant world-table/chair shadow passes while keeping V3GroundingContactBatch, baked chip/puck AO & CardShadowMesh 100% intact!
    if (isPokerOrBlackjack && drawCount > MAX_PARK_BENCH_DRAWS) {
      for (const caster of worldShadowCasters) {
        if (drawCount <= MAX_PARK_BENCH_DRAWS) break;
        if (caster.castShadow) {
          caster.castShadow = false;
          caster.userData.__budgetShadowSuppressed = true;
          this.budgetShadowDisabledObjs.add(caster);
          drawCount -= 1;
        }
      }
    }
  }

  private startRenderLoop(): void {
    const tick = (nowMs: number) => {
      if (this.disposed) return;
      this.rafId = requestAnimationFrame(tick);
      if (this.webglContextLost) {
        this.lastFrameMs = nowMs;
        return;
      }

      const deltaMs = Math.min(100, Math.max(1, nowMs - this.lastFrameMs));
      this.lastFrameMs = nowMs;
      const elapsedSec = (nowMs - this.clockStartMs) / 1000;
      const deltaSec = deltaMs / 1000;

      this.governor.recordFrame(deltaMs, nowMs);

      // Release timed manual canvas-drag orbit hold smoothly once 3000ms elapse after drag release
      if (
        !this.isLobbyView &&
        this.manualOrbitHoldUntilMs > 0 &&
        nowMs >= this.manualOrbitHoldUntilMs &&
        this.activeGesture?.mode !== 'camera_orbit'
      ) {
        this.manualOrbitHoldUntilMs = 0;
        this.orbitYawRad = 0;
        this.orbitPitchRad = 0;
        this.updateDesiredCameraPose();
      }

      // Release timed Director camera hold cleanly once holdUntilMs expires (hard cut back if entered via hard TV cut!)
      if (
        this.directorShot.isDirectorOwned &&
        this.directorShot.holdUntilMs > 0 &&
        nowMs >= this.directorShot.holdUntilMs
      ) {
        this.releaseDirectorCamera(this.lastShotWasHardCut ? 0 : 450);
      }

      // Release timed Director atmosphere mood swell cleanly
      if (this.atmosphereMoodResetAtMs > 0 && nowMs >= this.atmosphereMoodResetAtMs) {
        this.atmosphereMoodResetAtMs = 0;
        this.targetAtmosphereMood = { ...DEFAULT_ATMOSPHERE_MOOD };
      }

      // Critically damp atmosphere mood uniforms & venue lighting (ZERO extra draw calls!)
      const moodLerp = 1 - Math.exp(-4.5 * deltaSec);
      this.currentAtmosphereMood.hearthFlare +=
        (this.targetAtmosphereMood.hearthFlare - this.currentAtmosphereMood.hearthFlare) * moodLerp;
      this.currentAtmosphereMood.rainIntensity +=
        (this.targetAtmosphereMood.rainIntensity - this.currentAtmosphereMood.rainIntensity) * moodLerp;
      this.currentAtmosphereMood.causticPulse +=
        (this.targetAtmosphereMood.causticPulse - this.currentAtmosphereMood.causticPulse) * moodLerp;
      this.currentAtmosphereMood.spotlightFocus +=
        (this.targetAtmosphereMood.spotlightFocus - this.currentAtmosphereMood.spotlightFocus) * moodLerp;
      this.currentAtmosphereMood.sunbeamWarmth +=
        (this.targetAtmosphereMood.sunbeamWarmth - this.currentAtmosphereMood.sunbeamWarmth) * moodLerp;
      this.currentAtmosphereMood.tensionVignette +=
        (this.targetAtmosphereMood.tensionVignette - this.currentAtmosphereMood.tensionVignette) * moodLerp;
      this.worldController.setAtmosphereMood(this.currentAtmosphereMood);

      // Synchronized 2nd-order critically-damped Steadicam motion (identical omega across pos, target, fov & viewOffsetPx!)
      if (this.coldOpenState) {
        const { track, startedAtMs } = this.coldOpenState;
        const u = THREE.MathUtils.clamp((nowMs - startedAtMs) / Math.max(1, track.durationMs), 0, 1);
        const ease = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
        this.currentCamPos.lerpVectors(track.startPosition, track.endPosition, ease);
        this.currentCamTarget.lerpVectors(track.startTarget, track.endTarget, ease);
        this.currentCamFov = THREE.MathUtils.lerp(track.startFov, track.endFov, ease);
        this.currentViewOffsetPx = THREE.MathUtils.lerp(0, this.desiredCamPose.viewOffsetPx, ease);
        this.velCamPos.set(0, 0, 0);
        this.velCamTarget.set(0, 0, 0);
        this.velCamFov = 0;
        this.velViewOffsetPx = 0;
        this.currentBaseCamPos.copy(this.currentCamPos);
        this.currentBaseCamTarget.copy(this.currentCamTarget);
        this.desiredCamPose.position.copy(track.endPosition);
        this.desiredCamPose.target.copy(track.endTarget);
        this.desiredCamPose.fov = track.endFov;
        if (u >= 1) {
          const cb = this.coldOpenState.onComplete;
          this.coldOpenState = null;
          this.releaseDirectorCamera(0);
          cb?.();
        }
      } else if (this.lobbyDealTransition) {
        const tx = this.lobbyDealTransition;
        const u = THREE.MathUtils.clamp((nowMs - tx.startedAtMs) / Math.max(1, tx.durationMs), 0, 1);
        const ease = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
        this.currentCamPos.lerpVectors(tx.startPos, tx.endPos, ease);
        this.currentCamTarget.lerpVectors(tx.startTarget, tx.endTarget, ease);
        this.currentCamFov = THREE.MathUtils.lerp(tx.startFov, tx.endFov, ease);
        this.currentViewOffsetPx = 0;
        this.velCamPos.set(0, 0, 0);
        this.velCamTarget.set(0, 0, 0);
        this.velCamFov = 0;
        this.velViewOffsetPx = 0;
        this.currentBaseCamPos.copy(this.currentCamPos);
        this.currentBaseCamTarget.copy(this.currentCamTarget);
        this.desiredCamPose.position.copy(tx.endPos);
        this.desiredCamPose.target.copy(tx.endTarget);
        this.desiredCamPose.fov = tx.endFov;
        if (u >= 1) {
          this.finishLobbyDealTransition(tx);
        }
      } else {
        const orbitDynamicYaw =
          this.directorShot.isDirectorOwned && this.directorShot.activePreset === 'orbit'
            ? Math.sin(elapsedSec * 0.45) * 0.22
            : 0;
        const goalComposed =
          Math.abs(orbitDynamicYaw) > 1e-4
            ? this.composeCameraPose(
                this.desiredBaseCamPos,
                this.desiredBaseCamTarget,
                this.desiredFocusTargetOffset,
                this.desiredTotalYawRad + orbitDynamicYaw,
                this.desiredOrbitPitchRad,
                this.desiredZoomFactor,
              )
            : {
                position: this.desiredCamPose.position,
                target: this.desiredCamPose.target,
              };

        if (this.directorShot.isDirectorOwned && this.directorBlendMs <= 0) {
          this.currentCamPos.copy(goalComposed.position);
          this.currentCamTarget.copy(goalComposed.target);
          this.currentCamFov = this.desiredCamPose.fov;
          this.currentViewOffsetPx = this.desiredCamPose.viewOffsetPx;
          this.velCamPos.set(0, 0, 0);
          this.velCamTarget.set(0, 0, 0);
          this.velCamFov = 0;
          this.velViewOffsetPx = 0;
          this.currentTotalYawRad = this.desiredTotalYawRad + orbitDynamicYaw;
        } else {
          // Heavy WSOP Poker-TV Steadicam critically-damped frequency omega:
          // - Active thumb-drag: responsive omega=16.5 attached smoothly to your finger
          // - Normal Broadcast rival glides & resolution settles: velvet heavy Steadicam omega=5.4 (~0.72-0.85s S-curve, ZERO jerky whips!)
          // - Director-owned shots: smooth heavy broadcast ease clamped in [4.2..11.0]
          const isThumbFollowing = this.thumbDragActive || this.activeGesture?.mode === 'camera_orbit';
          const omega = isThumbFollowing
            ? 16.5
            : this.directorShot.isDirectorOwned
              ? THREE.MathUtils.clamp(3.9 / Math.max(0.24, this.directorBlendMs / 1000), 4.2, 11.0)
              : 5.4;
          [this.currentCamPos.x, this.velCamPos.x] = stepCriticallyDamped(
            this.currentCamPos.x,
            goalComposed.position.x,
            this.velCamPos.x,
            omega,
            deltaSec,
          );
          [this.currentCamPos.y, this.velCamPos.y] = stepCriticallyDamped(
            this.currentCamPos.y,
            goalComposed.position.y,
            this.velCamPos.y,
            omega,
            deltaSec,
          );
          [this.currentCamPos.z, this.velCamPos.z] = stepCriticallyDamped(
            this.currentCamPos.z,
            goalComposed.position.z,
            this.velCamPos.z,
            omega,
            deltaSec,
          );
          [this.currentCamTarget.x, this.velCamTarget.x] = stepCriticallyDamped(
            this.currentCamTarget.x,
            goalComposed.target.x,
            this.velCamTarget.x,
            omega,
            deltaSec,
          );
          [this.currentCamTarget.y, this.velCamTarget.y] = stepCriticallyDamped(
            this.currentCamTarget.y,
            goalComposed.target.y,
            this.velCamTarget.y,
            omega,
            deltaSec,
          );
          [this.currentCamTarget.z, this.velCamTarget.z] = stepCriticallyDamped(
            this.currentCamTarget.z,
            goalComposed.target.z,
            this.velCamTarget.z,
            omega,
            deltaSec,
          );
          [this.currentCamFov, this.velCamFov] = stepCriticallyDamped(
            this.currentCamFov,
            this.desiredCamPose.fov,
            this.velCamFov,
            omega,
            deltaSec,
          );
          [this.currentViewOffsetPx, this.velViewOffsetPx] = stepCriticallyDamped(
            this.currentViewOffsetPx,
            this.desiredCamPose.viewOffsetPx,
            this.velViewOffsetPx,
            omega,
            deltaSec,
          );
          const yawAlpha = 1 - Math.exp(-omega * deltaSec);
          this.currentTotalYawRad +=
            (this.desiredTotalYawRad + orbitDynamicYaw - this.currentTotalYawRad) * yawAlpha;
        }
        this.currentBaseCamPos.copy(this.desiredBaseCamPos);
        this.currentBaseCamTarget.copy(this.desiredBaseCamTarget);
        this.currentFocusTargetOffset.copy(this.desiredFocusTargetOffset);
      }
      this.syncOverheadPitchFeatherFromCamera();
      const posDist = this.currentCamPos.distanceTo(this.desiredCamPose.position);
      const targetDist = this.currentCamTarget.distanceTo(this.desiredCamPose.target);

      // Smoothly damp Broadcast living decision-beat lens offsets (strictly yields on Lobby/Table-Cam/Seated/Steady/Thumb-Drag!)
      const decisionLensAllowed =
        this.steadicamEnabled &&
        this.cameraMode !== 'seated' &&
        this.cameraMode !== 'topdown' &&
        this.directorShot.activePreset !== 'classic_seated' &&
        !this.isLobbyView &&
        !this.tableCamActive &&
        !this.thumbDragActive &&
        !this.activeGesture &&
        !this.coldOpenState &&
        !this.hasCustomCameraOrbit();
      const decisionAlpha = 1 - Math.exp(-7.5 * deltaSec);
      const goalDecFov = decisionLensAllowed ? this.targetDecisionFovDeltaDeg : 0;
      const goalDecYaw = decisionLensAllowed ? this.targetDecisionHoverYawRad : 0;
      const goalDecBreath = decisionLensAllowed ? this.targetDecisionBreathingScale : 1.0;
      const goalDecHeat = decisionLensAllowed ? this.targetDecisionHeat01 : 0;
      this.curDecisionFovDeltaDeg += (goalDecFov - this.curDecisionFovDeltaDeg) * decisionAlpha;
      this.curDecisionHoverYawRad += (goalDecYaw - this.curDecisionHoverYawRad) * decisionAlpha;
      this.curDecisionBreathingScale += (goalDecBreath - this.curDecisionBreathingScale) * decisionAlpha;
      this.curDecisionHeat01 += (goalDecHeat - this.curDecisionHeat01) * decisionAlpha;
      if (Math.abs(this.curDecisionFovDeltaDeg) < 1e-4 && goalDecFov === 0) this.curDecisionFovDeltaDeg = 0;
      if (Math.abs(this.curDecisionHoverYawRad) < 1e-5 && goalDecYaw === 0) this.curDecisionHoverYawRad = 0;
      if (Math.abs(this.curDecisionHeat01) < 1e-4 && goalDecHeat === 0) this.curDecisionHeat01 = 0;

      if (
        this.isLobbyView &&
        this.tableLayoutMode === 'classic_4' &&
        !this.hasCustomCameraOrbit() &&
        !this.coldOpenState &&
        !this.lobbyDealTransition
      ) {
        // Calmed breathing parlor sway on the live 3D venue table (minimal horizontal parallax against chair backrest!)
        const swayX = Math.sin(elapsedSec * 0.42) * 0.009;
        const swayY = Math.cos(elapsedSec * 0.34) * 0.008;
        this.camera.position.set(
          this.currentCamPos.x + swayX,
          this.currentCamPos.y + swayY,
          this.currentCamPos.z,
        );
      } else {
        // Stage 12 Producer Live P0 ("why is the camera moves too much when the cards are being played?"):
        // Lock ALL active-table cameras rock-steady on a studio tripod during gameplay — ZERO Steadicam idle bob,
        // ZERO micro-jolt shake, ZERO card-play Z-lunge/pitch-dip/FOV-zoom (`playerLaydownFollow`), and ZERO hover yaw/FOV drift!
        this.camera.position.copy(this.currentCamPos);
        this.cameraMicroJolt = null;
        if (this.playerLaydownFollow) {
          this.playerLaydownFollow = null;
        }
      }
      const isRockSteadyActiveTable = !this.isLobbyView;

      const laydownTargetYOffset = 0;
      const laydownFovOffset = 0;
      // Subtle biological head-bank roll (strictly <= +-1.2 deg = +-0.0209 rad) during seated Head-Turn POV!
      const isHeadTurnBankActive =
        !this.isLobbyView &&
        !this.tableCamActive &&
        (this.cameraMode === 'head_turn_pov' ||
          (this.directorShot.isDirectorOwned &&
            (this.directorShot.activePreset === 'head_turn_pov' || Boolean(this.directorShot.fixedEyeHeadTurn))));
      if (isHeadTurnBankActive) {
        const reqRoll = this.directorShot.isDirectorOwned ? (this.directorShot.headRollRad ?? 0) : 0;
        const lookDx = this.currentCamTarget.x - this.camera.position.x;
        const autoRoll = THREE.MathUtils.clamp(-lookDx * 0.018, -0.018, 0.018);
        const effRoll = THREE.MathUtils.clamp(Math.abs(reqRoll) > 1e-4 ? reqRoll : autoRoll, -0.02095, 0.02095);
        this.camera.up.set(Math.sin(effRoll), Math.cos(effRoll), 0);
      } else {
        this.camera.up.set(0, 1, 0);
      }
      const effDecisionHoverYaw = isRockSteadyActiveTable ? 0 : this.curDecisionHoverYawRad;
      const effDecisionFovDelta = isRockSteadyActiveTable ? 0 : this.curDecisionFovDeltaDeg;
      if (Math.abs(laydownTargetYOffset) > 1e-4 || Math.abs(effDecisionHoverYaw) > 1e-5) {
        let lookX = this.currentCamTarget.x;
        let lookZ = this.currentCamTarget.z;
        if (Math.abs(effDecisionHoverYaw) > 1e-5) {
          const dx = lookX - this.camera.position.x;
          const dz = lookZ - this.camera.position.z;
          const cosY = Math.cos(effDecisionHoverYaw);
          const sinY = Math.sin(effDecisionHoverYaw);
          lookX = this.camera.position.x + (dx * cosY - dz * sinY);
          lookZ = this.camera.position.z + (dx * sinY + dz * cosY);
        }
        this.camera.lookAt(lookX, this.currentCamTarget.y + laydownTargetYOffset, lookZ);
      } else {
        this.camera.lookAt(this.currentCamTarget);
      }
      let needsProjUpdate = false;
      const effectiveCamFov = THREE.MathUtils.clamp(
        this.currentCamFov + laydownFovOffset + effDecisionFovDelta,
        24,
        68,
      );
      if (Math.abs(this.camera.fov - effectiveCamFov) > 0.015) {
        this.camera.fov = effectiveCamFov;
        needsProjUpdate = true;
      }
      if (Math.abs(this.appliedViewOffsetPx - this.currentViewOffsetPx) > 0.05) {
        const vw = Math.max(320, this.container.clientWidth || window.innerWidth);
        const vh = Math.max(240, this.container.clientHeight || window.innerHeight);
        this.applyCameraViewOffsetPx(this.currentViewOffsetPx, vw, vh);
        needsProjUpdate = true;
      }
      if (needsProjUpdate) {
        this.camera.updateProjectionMatrix();
      }
      this.camera.updateMatrixWorld();

      if (!this.isLobbyView && this.onCameraProjectionChangeCb) {
        const isDampingOrDragging =
          posDist > 0.0005 ||
          targetDist > 0.0005 ||
          Math.abs(this.desiredTotalYawRad - this.currentTotalYawRad) > 0.0005 ||
          Math.abs(this.camera.fov - this.desiredCamPose.fov) > 0.015 ||
          this.activeGesture?.mode === 'camera_orbit';
        const rect = this.renderer.domElement.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0 && (isDampingOrDragging || this.lastProjectedRefScreen.length === 0)) {
          const curScreenPts: Array<{ x: number; y: number }> = [];
          for (const pt of this.projRefWorldPts) {
            this.projScratch.copy(pt).project(this.camera);
            curScreenPts.push({
              x: rect.left + (this.projScratch.x * 0.5 + 0.5) * rect.width,
              y: rect.top + (-this.projScratch.y * 0.5 + 0.5) * rect.height,
            });
          }
          let maxDelta = this.lastProjectedRefScreen.length === 0 ? Infinity : 0;
          if (this.lastProjectedRefScreen.length === curScreenPts.length) {
            for (let i = 0; i < curScreenPts.length; i += 1) {
              const d = Math.hypot(
                curScreenPts[i].x - this.lastProjectedRefScreen[i].x,
                curScreenPts[i].y - this.lastProjectedRefScreen[i].y,
              );
              if (d > maxDelta) maxDelta = d;
            }
          }
          if (maxDelta > 0.5) {
            this.lastProjectedRefScreen = curScreenPts;
            this.onCameraProjectionChangeCb();
          }
        }
      }

      // Live venue atmospheric PointLight, Shallow DOF Lens Blur & Shot-Reactive Broadcast Spotlight Choreography!
      const activeCanonical = resolveWorldId(this.activeWorldId);
      const mood = this.currentAtmosphereMood;
      const activeDirPreset = this.directorShot.isDirectorOwned ? this.directorShot.activePreset : null;
      const isTightCinematicShot =
        activeDirPreset === 'close_up_rival' ||
        activeDirPreset === 'macro_felt' ||
        activeDirPreset === 'iso_actor_0deg' ||
        activeDirPreset === 'table_rail_pot_cam' ||
        activeDirPreset === 'macro_card_reveal_cam';
      // Stage 4 Producer Zero-Blur Sharpness Law: ALWAYS lock bokeh & lens-blur strictly to 0.0 across ALL shots
      // so our 1000-5200 Laplacian UHD venues stay razor-sharp & luminous on close-ups (kills -24% Pullman closeUpDim!).
      const activeBokeh01 = 0.0;
      const targetLensBlur = 0.0;
      this.worldController.setBackgroundLensBlur(targetLensBlur);

      const activeStareDown = !this.isLobbyView ? this.partnerManager.getActiveStareDownTell() : null;
      const stareDownEnv = activeStareDown ? 1.0 : 0.0;
      const squeezeBreath01 = !this.isLobbyView ? this.cardPool.getActiveMaxSqueeze01() : 0.0;
      const tierHeat01 = !this.isLobbyView ? this.tableHeatTier / 3.0 : 0.0;
      const potGravity01 = THREE.MathUtils.clamp((mood.spotlightFocus - 1.0) / 0.65, 0, 1);
      // Stage 4 Wave 4.5 Unified Broadcast + Gameplay 3D Studio Lighting & TV Spotlight Dimmer:
      // Reads BOTH BroadcastDirector.spotlightDim01 AND Gameplay tvBroadcastDirector.spotlightSweat + televisedStyle!
      const tvDirMeta = !this.isLobbyView ? this.lastVisualState?.tvBroadcastDirector : undefined;
      const gpSweatDim01 =
        tvDirMeta?.spotlightSweat?.active
          ? THREE.MathUtils.clamp((tvDirMeta.spotlightSweat.intensity01 ?? 0) * 0.72, 0, 0.78)
          : 0;
      const tvSpotDim01 =
        !this.isLobbyView
          ? Math.max(
              this.directorShot.isDirectorOwned ? THREE.MathUtils.clamp(this.directorShot.spotlightDim01 ?? 0, 0, 1) : 0,
              gpSweatDim01,
            )
          : 0;
      // Stage 8 Unified Heirloom Studio Look ('championship_wsop' canonical antique-brass lighting)
      const tvStyleKeyMul = 1.04;
      const tvStylePoolMul = 1.08;

      // Stage 5 C4 Superstar Pillar 1 (`Plate 21` Clutch Spotlight Dim + Overhead Tungsten Cone, +0 draws!):
      const targetClutch01 = this.isLobbyView
        ? 0
        : Math.max(
            this.explicitClutchLevel01,
            this.lastVisualState?.clutchDrama?.active
              ? THREE.MathUtils.clamp(this.lastVisualState.clutchDrama.level01 ?? 1.0, 0, 1)
              : 0,
          );
      const clutchLerp = 1 - Math.exp(-deltaSec * 7.5);
      this.curClutchLevel01 += (targetClutch01 - this.curClutchLevel01) * clutchLerp;
      if (Math.abs(this.curClutchLevel01) < 1e-4 && targetClutch01 === 0) {
        this.curClutchLevel01 = 0;
      }
      const clutch01 = this.curClutchLevel01;
      this.worldController?.setClutchSpotlight(clutch01);
      this.partnerManager?.setClutchSpotlight(clutch01);

      if (this.activeVictoryPlan && this.victorySpectacleStartMs > 0) {
        const vicElapsedMs = Math.max(0, nowMs - this.victorySpectacleStartMs);
        const vicDurMs = Math.max(800, this.activeVictoryPlan.durationMs || 4600);
        if (vicElapsedMs <= vicDurMs) {
          const fadeOut = 1.0 - THREE.MathUtils.smoothstep(vicElapsedMs / vicDurMs, 0.76, 1.0);
          const specInt = (this.activeVictoryPlan.backdropSpectacleIntensity01 || 0) * fadeOut;
          this.worldController?.setVictorySpectacle(specInt, vicElapsedMs * 0.001);
        } else {
          this.activeVictoryPlan = null;
          this.victorySpectacleStartMs = -1;
          this.worldController?.setVictorySpectacle(0, 0);
        }
      }

      const heatDrama = this.isLobbyView
        ? 0
        : Math.max(
            THREE.MathUtils.smoothstep(this.liveTableHeat, 0.45, 0.96),
            this.curDecisionHeat01 * 0.65,
            tierHeat01 * 0.85,
            tvSpotDim01 * 0.92,
            clutch01 * 0.95,
          );
      const doubleWarBoost = !this.isLobbyView && this.liveDoubleWar ? 1.0 : 0.0;
      const macroSpotSwell =
        (activeDirPreset === 'macro_felt' ? 1.42 : isTightCinematicShot ? 1.18 : 1.0) *
        (1.0 + heatDrama * 0.24 + doubleWarBoost * 0.18 + squeezeBreath01 * 0.14 + tvSpotDim01 * 0.32 + clutch01 * 0.38);
      const crimsonRemMs = this.crimsonSpotlightStingUntilMs - nowMs;
      const crimsonEnv = crimsonRemMs > 0 ? Math.sin(THREE.MathUtils.clamp(crimsonRemMs / 780, 0, 1) * Math.PI) : 0;
      const impactPulseRemMs = this.impactLightPulseUntilMs - nowMs;
      const impactPulseEnv =
        impactPulseRemMs > 0
          ? Math.sin(THREE.MathUtils.clamp(impactPulseRemMs / Math.max(120, this.impactLightPulseDurMs), 0, 1) * Math.PI) *
            this.impactLightPulseStrength
          : 0;
      // Stage 3 (#4) Luminous Color-Science + Stage 4 TV Spotlight Dimmer + Stage 5 C4 Clutch Spotlight Cone!
      const macroHemiCut =
        (activeDirPreset === 'macro_felt' ? 0.90 : 1.0) *
        (1.0 - 0.14 * crimsonEnv) *
        (1.0 - stareDownEnv * 0.12) *
        (1.0 - tvSpotDim01 * 0.40) *
        (1.0 - clutch01 * 0.48);
      this.hemiLight.intensity =
        this.baseVenueLightIntensities.hemi * macroHemiCut;
      this.keyDirLight.intensity =
        this.baseVenueLightIntensities.key *
        tvStyleKeyMul *
        (1.0 - stareDownEnv * 0.10) *
        (1.0 - tvSpotDim01 * 0.24) *
        (1.0 - clutch01 * 0.22) *
        THREE.MathUtils.lerp(1.0, mood.sunbeamWarmth, activeCanonical === 'park_bench' || activeCanonical === 'kitchen_morning' ? 0.35 : 0.14);
      const maxPoolFocus = clutch01 > 0.05 ? 1.62 : 1.28;
      const maxPoolSwell = clutch01 > 0.05 ? 1.68 : 1.38;
      this.tablePoolSpotLight.intensity =
        this.baseVenueLightIntensities.pool *
        tvStylePoolMul *
        Math.min(maxPoolFocus, mood.spotlightFocus + tvSpotDim01 * 0.34 + clutch01 * 0.38) *
        Math.min(maxPoolSwell, macroSpotSwell) *
        (1.0 + 0.18 * crimsonEnv + impactPulseEnv);
      if (crimsonEnv > 0.01 || doubleWarBoost > 0.5) {
        const stingBlend = Math.max(crimsonEnv * 0.52, doubleWarBoost * 0.22);
        this.tablePoolSpotLight.color.copy(this.baseVenuePoolColor).lerp(this.stingScratchColor, stingBlend);
      } else if (potGravity01 > 0.04 || tierHeat01 > 0.04 || squeezeBreath01 > 0.04 || tvSpotDim01 > 0.04 || clutch01 > 0.04) {
        // Pot-Gravity Spotlight Warming (3200K -> 2850K) + TV Spotlight Dimmer + Clutch Tungsten Golden Key!
        const warmBlend = Math.min(0.56, potGravity01 * 0.26 + tierHeat01 * 0.20 + squeezeBreath01 * 0.16 + tvSpotDim01 * 0.32 + clutch01 * 0.44);
        this.tablePoolSpotLight.color.copy(this.baseVenuePoolColor).lerp(this.potWarmScratchColor, warmBlend);
      } else {
        // Unconditionally restore canonical base spotlight color across ALL 6 venues (kills permanent red/amber stain!)
        this.tablePoolSpotLight.color.copy(this.baseVenuePoolColor);
      }
      // Pot-Gravity & Clutch Spotlight Narrowing (0.54 -> 0.38 rad on big pots / All-Ins / Clutch / Dealer Peek!)
      this.tablePoolSpotLight.angle =
        this.baseVenueLightIntensities.poolAngle *
        Math.max(
          0.52,
          1.0 -
            0.24 * Math.max(potGravity01, THREE.MathUtils.clamp(mood.spotlightFocus * macroSpotSwell - 1.0, 0, 1)) -
            heatDrama * 0.08 -
            stareDownEnv * 0.10 -
            squeezeBreath01 * 0.07 -
            clutch01 * 0.18,
        );

      if (activeCanonical === 'conservatory_hearth') {
        const flicker =
          0.55 + 0.25 * Math.sin(elapsedSec * 8.1) + 0.20 * Math.cos(elapsedSec * 13.4 + 0.8);
        this.venueAccentLight.color.set('#FF8B36');
        this.venueAccentLight.position.set(-1.22, 0.54 + Math.sin(elapsedSec * 6.0) * 0.03, -0.48);
        this.venueAccentLight.intensity = (0.48 + flicker * 0.46) * mood.hearthFlare;
      } else if (activeCanonical === 'velvet_club') {
        // BUG-041 sync: Aligned directly above the re-grounded 3D crystal tabletop candle on the emerald baize (+0.218, 0.056, -0.202)!
        const candle = 0.5 + 0.3 * Math.sin(elapsedSec * 6.6) + 0.2 * Math.cos(elapsedSec * 11.2);
        this.venueAccentLight.color.set('#FFB858');
        this.venueAccentLight.position.set(0.218, 0.14, -0.202);
        this.venueAccentLight.intensity = (0.34 + candle * 0.26) * mood.hearthFlare;
      } else if (activeCanonical === 'pullman_express') {
        // Signature Pullman Train-Cabin Motion (Motion IN THE LIGHT & PHYSICAL OBJECTS — zero pasted bokeh!):
        // 1. Ultra-subtle ~0.5mm rhythmic railway-joint clack-clack sway on brass lamp pool & shadow!
        const railBeat = Math.sin(elapsedSec * 2.15) * 0.0045 + Math.sin(elapsedSec * 8.6) * 0.00055;
        const railPitch = Math.cos(elapsedSec * 4.3) * 0.0028 + Math.cos(elapsedSec * 8.6 + 0.7) * 0.00045;
        this.tablePoolSpotLight.position.set(0.264 + railBeat * 0.5, 0.28, -0.296 + railPitch * 0.5);
        this.tablePoolSpotLight.target.position.set(0.04 + railBeat, 0.0, 0.01 + railPitch);
        // 2. Real Moving Train-Cabin Passing Station / Railway Signal Light Sweep every 7.4s (~2.35s smooth right->left wash
        //    synchronized 1:1 with IndoorLivingWorld window/walls & LivingPartnerRig rival cheek/fur sweep!)
        const sigCycle = (elapsedSec % 7.4) / 7.4;
        const sigT = THREE.MathUtils.clamp((sigCycle - 0.06) / 0.32, 0.0, 1.0);
        const sigSin = Math.sin(sigT * Math.PI);
        const sigEnv = sigSin * sigSin;
        if (sigEnv > 0.005) {
          this.venueAccentLight.color.set('#FFAD4C');
          this.venueAccentLight.position.set(THREE.MathUtils.lerp(2.2, -2.2, sigT), 0.92, -1.08);
          this.venueAccentLight.intensity = 0.88 * sigEnv;
        } else {
          this.venueAccentLight.intensity = 0;
        }
      } else if (activeCanonical === 'aquarium_slate') {
        // North Star 02b: Warm 2700K incandescent bulkhead ship-lantern light mounted right behind Gus's right shoulder
        // (+0.68, +0.44, -0.58) contrasting lush golden warmth against cool cyan left-bay underwater rim light!
        const lanternGlow = 0.88 + 0.12 * Math.sin(elapsedSec * 2.1) * 0.65 + 0.08 * Math.cos(elapsedSec * 4.3 + 0.7);
        this.venueAccentLight.color.set('#FFAC48');
        this.venueAccentLight.position.set(0.68, 0.44, -0.58);
        this.venueAccentLight.intensity = 1.65 * lanternGlow;
      } else if (activeCanonical === 'park_bench') {
        const sunBreath = 0.5 + 0.5 * Math.sin(elapsedSec * 0.72);
        this.venueAccentLight.color.set('#FFEBD0');
        this.venueAccentLight.position.set(-0.78, 1.18, 0.88);
        this.venueAccentLight.intensity = (0.38 + sunBreath * 0.10) * mood.sunbeamWarmth;
      } else if (activeCanonical === 'kitchen_morning') {
        const sunBreath = 0.5 + 0.5 * Math.sin(elapsedSec * 0.68);
        this.venueAccentLight.color.set('#FFE7B6');
        this.venueAccentLight.position.set(-1.25, 1.05, -0.45);
        this.venueAccentLight.intensity = (0.34 + sunBreath * 0.08) * mood.sunbeamWarmth;
      } else {
        const sunBreath = 0.5 + 0.5 * Math.sin(elapsedSec * 0.85);
        this.venueAccentLight.color.set('#FFE6B0');
        this.venueAccentLight.position.set(0.95, 0.95, -0.38);
        this.venueAccentLight.intensity = (0.20 + sunBreath * 0.16) * mood.sunbeamWarmth;
      }

      // Go Fish Ask-Cam Physical Spotlight Bump: softly focus warm brass highlight onto locked rival's 3D seat!
      let askCompass: SeatCompass | null = this.targetLockSeat;
      if (
        !askCompass &&
        !this.isLobbyView &&
        !this.tableCamActive &&
        this.lastVisualState?.gameId === 'go_fish' &&
        this.lastVisualState.isHumanTurn
      ) {
        const selIdx = this.lastVisualState.rivals.findIndex((r) => Boolean(r.isSelectedTarget));
        if (selIdx >= 0) {
          askCompass = this.resolveRivalCompass(
            this.lastVisualState.rivals[selIdx],
            selIdx,
            this.lastVisualState.rivals.length,
          );
        }
      }
      const askTargetBlend = !this.isLobbyView && askCompass && askCompass !== 'south' ? 1.0 : 0.0;
      const askLerp = 1 - Math.exp(-7.5 * deltaSec);
      this.currentAskSpotBlend += (askTargetBlend - this.currentAskSpotBlend) * askLerp;
      if (askTargetBlend > 0.5 && askCompass) {
        const seatAnchors = this.partnerManager?.getDirectorSeatWorldAnchors() ?? [];
        const seatA = seatAnchors.find((a) => a.compass === askCompass);
        const tx = seatA ? seatA.eyeWorldPos[0] : askCompass === 'west' ? -0.64 : askCompass === 'east' ? 0.64 : 0.0;
        const ty = seatA ? seatA.eyeWorldPos[1] + 0.08 : 0.42;
        const tz = seatA ? seatA.eyeWorldPos[2] : askCompass === 'north' ? -0.48 : -0.02;
        this.currentAskSpotPos.lerp(new THREE.Vector3(tx, ty, tz), askLerp);
      }
      if (activeStareDown) {
        // Chiaroscuro Casino Royale Stare-Down rim-spotlight focused cleanly onto ONLY the stared-down rival's face & hands!
        const seatAnchors = this.partnerManager.getDirectorSeatWorldAnchors();
        const sdAnchor =
          seatAnchors.find((a) => a.playerId === activeStareDown.slotPlayerId) ?? seatAnchors[0];
        if (sdAnchor) {
          this.venueAccentLight.color.set('#FFD78A');
          this.venueAccentLight.position.set(
            sdAnchor.eyeWorldPos[0] * 0.80,
            Math.max(0.46, sdAnchor.eyeWorldPos[1] + 0.16),
            sdAnchor.eyeWorldPos[2] + 0.34,
          );
          this.venueAccentLight.intensity = Math.max(this.venueAccentLight.intensity, 0.82);
        }
      }

      if (this.currentAskSpotBlend > 0.01) {
        const b = this.currentAskSpotBlend;
        this.tablePoolSpotLight.target.position
          .copy(this.baseVenuePoolTarget)
          .lerp(
            new THREE.Vector3(this.currentAskSpotPos.x * 0.55, 0.04, this.currentAskSpotPos.z * 0.55),
            0.38 * b,
          );
        this.tablePoolSpotLight.target.updateMatrixWorld();
        this.venueAccentLight.color.set('#FFD480');
        this.venueAccentLight.position.set(
          this.currentAskSpotPos.x * 0.72,
          Math.max(0.36, this.currentAskSpotPos.y),
          this.currentAskSpotPos.z * 0.72 + 0.22,
        );
        this.venueAccentLight.intensity = Math.max(this.venueAccentLight.intensity, 0.58 * b);
      } else if (activeCanonical !== 'pullman_express') {
        // Unconditionally restore spotlight target on all non-Pullman venues after Go Fish Ask-Cam ends!
        this.tablePoolSpotLight.target.position.copy(this.baseVenuePoolTarget);
        this.tablePoolSpotLight.target.updateMatrixWorld();
      }

      this.worldController.update(elapsedSec, deltaSec);
      this.pokerBlackjackRig.update(elapsedSec, deltaSec);
      // Stage 9: Keep live Monitor-Bezel world unprojection strictly locked to current camera & viewport (zero steady-state GC)!
      this.syncMonitorWorldAnchors(false);
      // Stage 8/9: Sweep watching rivals' eyes & heads smoothly along airborne Go Fish cards AND airborne Poker clay chips!
      if (!this.isLobbyView && (this.lastVisualState?.gameId === 'go_fish' || this.activePokerBlackjackMode === 'poker')) {
        const liveFlightPos = this.cardPool.getPrimaryAirborneFlightWorldPos();
        if (liveFlightPos) {
          this.partnerManager.trackTableFocalPoint(liveFlightPos.x, liveFlightPos.z, 0.30, {
            kind: 'flying_card',
            staggerSec: 0,
          });
        } else if (this.activePokerBlackjackMode === 'poker') {
          const liveChipPos = this.pokerBlackjackRig.getPrimaryAirborneChipWorldPos();
          if (liveChipPos) {
            this.partnerManager.trackTableFocalPoint(liveChipPos.x, liveChipPos.z, 0.28, {
              kind: 'flying_card',
              staggerSec: 0,
            });
          }
        }
      }
      // Update living partner rigs FIRST so Frame-0 hands-up actions (`win_cheer`, `toss_play`) immediately sync `hideFan`/tuck into CardInstancedPool!
      this.partnerManager.update(elapsedSec, deltaSec, this.camera.position);

      const hasLivingRivalCards = Boolean(
        this.lastVisualState?.rivals.some(
          (r) =>
            r.handCount > 0 ||
            r.isActiveTurn ||
            (r.decisionPosture !== undefined && r.decisionPosture !== 'idle'),
        ),
      );
      // Stage 5 (#6 Go Fish 13-Book Endgame Perf): Only run full 60Hz cardPool.syncVisualState when a real animation/move is active!
      // Throttle calm idle rival-only resyncs to ~11Hz (>= 90ms) — slashes 52-card Go Fish endgame CPU/WebGL upload churn by ~82%!
      const hasRealtimeCardMotion =
        posDist > 0.002 ||
        this.cardPool.hasActiveFlights() ||
        this.partnerManager.hasActiveActionBurst() ||
        this.coldOpenState !== null ||
        this.cameraMicroJolt !== null;
      const frameNowMs = performance.now();
      const idleSyncDue = hasLivingRivalCards && (frameNowMs - this.lastIdleCardPoolSyncMs >= 90);
      if (!this.isLobbyView && (hasRealtimeCardMotion || idleSyncDue) && this.lastVisualState) {
        this.lastIdleCardPoolSyncMs = frameNowMs;
        this.cardPool.setRivalFanModifiers(this.partnerManager.getLiveRivalFanModifiers());
        this.cardPool.setRivalFidgetStates(this.partnerManager.getLiveRivalFidgetStates());
        this.cardPool.syncVisualState(this.lastVisualState, this.camera);
      }

      if (this.isLobbyView) {
        if (this.lastLobbyVisualState && this.cardPool && this.camera) {
          this.cardPool.setRivalFanModifiers(this.partnerManager.getLiveRivalFanModifiers());
          this.cardPool.setRivalFidgetStates(this.partnerManager.getLiveRivalFidgetStates());
          this.cardPool.syncVisualState(this.lastLobbyVisualState, this.camera);
        }
        this.lobbyStage?.update?.(deltaSec);
        this.cardPool.tickFlights();
      } else {
        this.cardPool.tickFlights();
      }

      this.enforceParkBenchDrawBudget();

      // Sync V3 stop-motion character felt-bounce flash (Q♠ crimson sting / Double War gold / tabletop slam pulse!)
      const feltImp = this.worldController?.getFeltImpactStrength?.() ?? 0;
      if (crimsonEnv > 0.01) {
        this.partnerManager.setEventLightBounce(1.45, 0.18, 0.24, Math.min(1.0, crimsonEnv * 0.85));
      } else if (doubleWarBoost > 0.5) {
        this.partnerManager.setEventLightBounce(1.25, 0.86, 0.32, 0.38 + feltImp * 0.42);
      } else if (tierHeat01 > 0.05) {
        this.partnerManager.setEventLightBounce(1.24, 0.88, 0.42, tierHeat01 * 0.34 + feltImp * 0.28);
      } else if (feltImp > 0.02) {
        this.partnerManager.setEventLightBounce(1.22, 0.92, 0.48, feltImp * 0.44);
      } else {
        this.partnerManager.setEventLightBounce(0, 0, 0, 0);
      }

      // Render through 35mm HDR CinemaPostPipeline (Karis Dual-Kawase Selective Bloom + Kodak 5219 Halation + Shallow-DOF Bokeh!)
      this.cinemaPost?.updateFrameMood({
        elapsedSec,
        exposure: this.renderer.toneMappingExposure,
        tableHeat01: heatDrama,
        tensionVignette01: Math.min(0.88, mood.tensionVignette + squeezeBreath01 * 0.12 + stareDownEnv * 0.18),
        isTightShot: isTightCinematicShot,
        isMacroFelt: activeDirPreset === 'macro_felt',
        crimsonEnv01: crimsonEnv,
        bokehStrength01: activeBokeh01,
      });
      // TRUE WEBGL2 DUAL-VIEWPORT 3D SPLIT-SCREEN (`split_screen_duel`) OR Standard 35mm HDR CinemaPostPipeline Render!
      const isSplitScreenActive =
        !this.isLobbyView &&
        this.directorShot.isDirectorOwned &&
        this.directorShot.activePreset === 'split_screen_duel' &&
        !this.tableCamActive &&
        !this.thumbDragActive;

      // Stage 5 (#14 KILL DEAD STARE!): NEVER suppress GPU shader blinks or eye-gaze during Split-Screen / PiP / Dual Monitors!
      // Smooth GPU shader blinks have 0.0px head-snap, keeping all 10 cast genuinely alive inside Monitors, PiP, War & Split-Screen!
      this.partnerManager?.setSuppressIdleBlinksForBroadcast(false);

      let renderStats: { drawCalls: number; triangles: number; usedPostPipeline: boolean };
      if (isSplitScreenActive) {
        const vw = Math.max(320, this.container.clientWidth || window.innerWidth);
        const vh = Math.max(240, this.container.clientHeight || window.innerHeight);
        const fullAspect = vw / Math.max(1, vh);
        const isDiagonalSplit = this.directorShot.splitLayout === 'diagonal';
        const splitVertical = isDiagonalSplit ? vw < vh : this.resolveLiveSplitVertical(vw, vh);
        const isTriptychSplit = this.directorShot.splitLayout === 'triptych';
        if (isTriptychSplit && this.cinemaPost) {
          // Stage 4 Creative 3-Pane TV Triptych (`splitLayout: 'triptych'`):
          // Top-Left Rival A 0° + Top-Right Rival B 0° + Bottom Full-Width Razor-Sharp Overhead Felt!
          const anchors = this.partnerManager?.getDirectorSeatWorldAnchors() ?? [];
          const reqPair = this.directorShot.triptychSeatIds;
          const seatA = reqPair?.[0] ?? this.directorShot.focusSeatOrId ?? anchors[0]?.playerId ?? 'north';
          const seatB =
            reqPair?.[1] ??
            this.directorShot.secondaryFocusSeatOrId ??
            anchors.find((a) => a.playerId !== seatA)?.playerId ??
            'east';
          const isPortTrip = vw < vh;
          const topRects: Array<{ seat: string; rect: { x: number; y: number; w: number; h: number }; shiftX: number }> = [
            {
              seat: seatA,
              // Broadcast 0.0px lock (`bc-triptych-seam`): Portrait clears 48px notch + 52px cornice (yTop=0.106, ySplit=0.462)!
              rect: isPortTrip ? { x: 0.012, y: 0.106, w: 0.482, h: 0.356 } : { x: 0.012, y: 0.072, w: 0.482, h: 0.390 },
              shiftX: -1.15,
            },
            {
              seat: seatB,
              rect: isPortTrip ? { x: 0.506, y: 0.106, w: 0.482, h: 0.356 } : { x: 0.506, y: 0.072, w: 0.482, h: 0.390 },
              shiftX: 1.15,
            },
          ];
          this.solveSplitScreenFeltCam(this.splitCamSecondary, vw / Math.max(1, vh));
          this.splitCamSecondary.setViewOffset(vw, vh, 0, -Math.round(vh * 0.22), vw, vh);
          this.splitCamSecondary.updateProjectionMatrix();
          const tripOverlays = topRects.map((item, idx) => {
            const cam = this.overlayFeedCams[idx] ?? this.overlayFeedCams[0];
            const anc = this.resolveAnchorForSeatKey(item.seat, anchors);
            const seatId = anc?.playerId ?? item.seat;
            const feedAsp = (item.rect.w * vw) / Math.max(1, item.rect.h * vh);
            this.solveSplitScreenRivalCam(cam, item.seat, anchors, feedAsp, 'monitor');
            let prevPbVis = false;
            return {
              camera: cam,
              rectNorm: item.rect,
              onBeforePass: () => {
                this.partnerManager?.setStudioFrontPassSeat(null);
                this.cardPool?.setStudioFrontRivalOverride(null, null);
                this.partnerManager?.setOverheadPitchFeather(0);
                this.partnerManager?.setMonitorPassTrim(true);
                this.partnerManager?.setBroadcastStudioPass(true);
                this.partnerManager?.setDirectorSeatFilter({
                  isolate: null,
                  hide: null,
                  isolatePlayerId: seatId,
                  hidePlayerIds: null,
                });
                const stRes = this.partnerManager?.setStudioFrontPassSeat(seatId, {
                  hideCards: false,
                  cameraPos: cam.position,
                });
                this.worldController?.setMonitorBackdropShift(item.shiftX);
                this.worldController?.setMonitorPassMinimal(true, true);
                this.worldController?.setIsolateChairCompass(stRes ? 'north' : (anc?.compass ?? 'north'));
                if (stRes?.usedStudioFront) {
                  this.cardPool?.setStudioFrontRivalOverride(seatId, stRes.gripWorldPos, stRes.fanWidthScale);
                }
                this.cardPool?.setDirectorPassIsolation(seatId);
                prevPbVis = this.pokerBlackjackRig?.root.visible ?? false;
                if (this.pokerBlackjackRig) this.pokerBlackjackRig.root.visible = false;
              },
              onAfterPass: () => {
                if (this.pokerBlackjackRig) this.pokerBlackjackRig.root.visible = prevPbVis;
                this.worldController?.setMonitorBackdropShift(0);
                this.cardPool?.setStudioFrontRivalOverride(null, null);
                this.cardPool?.setDirectorPassIsolation(null);
                this.partnerManager?.setStudioFrontPassSeat(null);
                this.partnerManager?.setBroadcastStudioPass(false);
                this.worldController?.setMonitorPassMinimal(false, false);
                this.partnerManager?.setBroadcastStudioPass(false);
                this.partnerManager?.setMonitorPassTrim(false);
              },
            };
          });
          this.partnerManager?.setOverheadPitchFeather(1.0);
          this.cardPool?.setTableCamOverheadFlatten(1.0);
          this.worldController?.setOverheadChairHide(true);
          this.worldController?.setOverheadDualMainTrim(true);
          try {
            renderStats = this.cinemaPost.renderWithOverlayFeeds(this.scene, this.splitCamSecondary, tripOverlays);
          } finally {
            this.splitCamSecondary.clearViewOffset();
            this.worldController?.setOverheadDualMainTrim(false);
            this.worldController?.setOverheadChairHide(false);
            this.cardPool?.setTableCamOverheadFlatten(this.lastOverheadPitchFeather);
            this.partnerManager?.setOverheadPitchFeather(0);
            this.syncDirectorSeatIsolation();
            this.syncDirectorHumanHandVisibility();
            this.syncOverheadPitchFeatherFromCamera();
          }
        } else {
        const primaryFrac = splitVertical ? (this.directorShot.splitMode === 'rival_vs_rival' ? 0.50 : 0.46) : 0.50;
        const paneAAspect = splitVertical ? vw / Math.max(1, vh * primaryFrac) : (vw * primaryFrac) / Math.max(1, vh);
        const paneBAspect = splitVertical ? vw / Math.max(1, vh * (1 - primaryFrac)) : (vw * (1 - primaryFrac)) / Math.max(1, vh);
        const diagOpts = isDiagonalSplit ? { isDiagonal: true, fullAspect } : undefined;
        const anchors = this.partnerManager?.getDirectorSeatWorldAnchors() ?? [];
        this.partnerManager?.setOverheadPitchFeather(0);
        const primarySeatKey = this.directorShot.focusSeatOrId ?? 'north';
        this.solveSplitScreenRivalCam(
          this.splitCamPrimary,
          primarySeatKey,
          anchors,
          paneAAspect,
          'primary',
          diagOpts,
        );
        // Hard Zero-Duplicate Character Guard: never render the same rival in both split panes!
        let useRivalVsRival = this.directorShot.splitMode === 'rival_vs_rival';
        let secondarySeatKey: string | null = this.directorShot.secondaryFocusSeatOrId ?? null;
        if (useRivalVsRival) {
          const primaryAnchor = this.resolveAnchorForSeatKey(primarySeatKey, anchors);
          const secondaryAnchor = this.resolveAnchorForSeatKey(secondarySeatKey ?? 'east', anchors);
          const deduped = deduplicateMultiFeedSeats([
            { seatId: primaryAnchor?.playerId ?? primarySeatKey, mascotId: primaryAnchor?.mascotId ?? null, raw: primarySeatKey },
            {
              seatId: secondaryAnchor?.playerId ?? (secondarySeatKey ?? 'east'),
              mascotId: secondaryAnchor?.mascotId ?? null,
              raw: secondarySeatKey ?? 'east',
            },
          ]);
          if (deduped.length >= 2) {
            secondarySeatKey = deduped[1].raw;
          } else {
            const excludeSeat = deduped[0]?.seatId.toLowerCase();
            const excludeMascot = deduped[0]?.mascotId?.toLowerCase();
            const alt = anchors.find(
              (a) =>
                a.playerId.toLowerCase() !== excludeSeat &&
                (!excludeMascot || a.mascotId.toLowerCase() !== excludeMascot),
            );
            if (alt) {
              secondarySeatKey = alt.playerId;
            } else {
              useRivalVsRival = false;
            }
          }
        }
        if (useRivalVsRival && secondarySeatKey) {
          this.solveSplitScreenRivalCam(
            this.splitCamSecondary,
            secondarySeatKey,
            anchors,
            paneBAspect,
            'secondary',
            diagOpts,
          );
        } else {
          this.solveSplitScreenFeltCam(this.splitCamSecondary, paneBAspect, diagOpts);
        }
        const isFeltSecondaryPane = !useRivalVsRival;
        const primaryAnchorObj =
          this.resolveAnchorForSeatKey(primarySeatKey, anchors) ??
          anchors.find((a) => a.compass === 'north') ??
          anchors[0] ??
          null;
        const secondaryAnchorObj = secondarySeatKey ? this.resolveAnchorForSeatKey(secondarySeatKey, anchors) : null;
        const primaryIsolateId = primaryAnchorObj?.playerId ?? primarySeatKey;
        const secondaryIsolateId = secondaryAnchorObj?.playerId ?? secondarySeatKey;
        // VS1-FINAL-04 FIX: In 6-Max Poker Split-Screen, hide non-North wing chair backs (`'none'`) so misaligned
        // empty wooden bench slats NEVER cut across Cleo's/Sunny's close-up panes or stand down the center divider!
        const is6MaxSplit = this.tableLayoutMode === 'poker_6max';
        const primaryChairCompass =
          is6MaxSplit && (primaryAnchorObj?.compass ?? 'north') !== 'north'
            ? 'none'
            : (primaryAnchorObj?.compass ?? 'north');
        const secondaryChairCompass =
          is6MaxSplit && (secondaryAnchorObj?.compass ?? 'east') !== 'north'
            ? 'none'
            : (secondaryAnchorObj?.compass ?? 'east');
        let prevSplitPbVis = false;
        const onBeforePrimaryPass = () => {
          this.partnerManager?.setOverheadPitchFeather(0);
          this.partnerManager?.setBroadcastStudioPass(true);
          this.partnerManager?.setDirectorSeatFilter({
            isolate: null,
            hide: null,
            isolatePlayerId: primaryIsolateId,
            hidePlayerIds: null,
          });
          const studioRes = this.partnerManager?.setStudioFrontPassSeat(primaryIsolateId, {
            hideCards: false,
            cameraPos: this.camera.position,
          });
          // Stage 4 Non-Cloned Split-Screen Sightline (`p4_01d` fix): shift rival A & B onto opposite room halves!
          this.worldController?.setMonitorBackdropShift(useRivalVsRival ? -0.95 : 0.0);
          // Stage 4 Candidate #2 `[BUG-S4-C1-11]`: hide off-frame table & Conservatory hearth flame in diagonal split portrait panes!
          this.worldController?.setMonitorPassMinimal(true, isDiagonalSplit);
          this.worldController?.setIsolateChairCompass(studioRes ? 'north' : primaryChairCompass);
          if (studioRes?.usedStudioFront) {
            this.cardPool?.setStudioFrontRivalOverride(primaryIsolateId, studioRes.gripWorldPos, studioRes.fanWidthScale);
          }
          this.cardPool?.setDirectorPassIsolation(primaryIsolateId);
          prevSplitPbVis = this.pokerBlackjackRig?.root.visible ?? false;
          if (this.pokerBlackjackRig) this.pokerBlackjackRig.root.visible = false;
        };
        const onAfterPrimaryPass = () => {
          if (this.pokerBlackjackRig) this.pokerBlackjackRig.root.visible = prevSplitPbVis;
          this.worldController?.setMonitorBackdropShift(0);
          this.cardPool?.setStudioFrontRivalOverride(null, null);
          this.cardPool?.setDirectorPassIsolation(null);
          this.partnerManager?.setStudioFrontPassSeat(null);
          this.partnerManager?.setBroadcastStudioPass(false);
          this.worldController?.setMonitorPassMinimal(false);
          this.syncDirectorSeatIsolation();
        };
        const onBeforeSecondaryPass = isFeltSecondaryPane
          ? () => {
              this.partnerManager?.setOverheadPitchFeather(1.0);
              this.cardPool?.setTableCamOverheadFlatten(1.0);
              this.worldController?.setOverheadChairHide(true);
              this.worldController?.setOverheadDualMainTrim(true);
              if (this.lastVisualState?.gameId === 'old_maid' && this.cardPool) {
                this.splitCamSecondary.aspect = paneBAspect;
                this.splitCamSecondary.updateProjectionMatrix();
                this.splitCamSecondary.updateMatrixWorld(true);
                this.cardPool.syncVisualState(this.lastVisualState, this.splitCamSecondary);
              }
            }
          : () => {
              this.partnerManager?.setOverheadPitchFeather(0);
              this.partnerManager?.setBroadcastStudioPass(true);
              this.partnerManager?.setDirectorSeatFilter({
                isolate: null,
                hide: null,
                isolatePlayerId: secondaryIsolateId,
                hidePlayerIds: null,
              });
              const studioRes = this.partnerManager?.setStudioFrontPassSeat(secondaryIsolateId, {
                hideCards: false,
                cameraPos: this.splitCamSecondary.position,
              });
              this.worldController?.setMonitorBackdropShift(1.05);
              this.worldController?.setMonitorPassMinimal(true, isDiagonalSplit);
              this.worldController?.setIsolateChairCompass(studioRes ? 'north' : secondaryChairCompass);
              if (studioRes?.usedStudioFront && secondaryIsolateId) {
                this.cardPool?.setStudioFrontRivalOverride(secondaryIsolateId, studioRes.gripWorldPos, studioRes.fanWidthScale);
              }
              this.cardPool?.setDirectorPassIsolation(secondaryIsolateId);
              prevSplitPbVis = this.pokerBlackjackRig?.root.visible ?? false;
              if (this.pokerBlackjackRig) this.pokerBlackjackRig.root.visible = false;
            };
        const onAfterSecondaryPass = () => {
          if (isFeltSecondaryPane) {
            this.worldController?.setOverheadDualMainTrim(false);
            this.worldController?.setOverheadChairHide(false);
            const keepOldMaidSplitBlindPlacements = this.lastVisualState?.gameId === 'old_maid';
            this.cardPool?.setTableCamOverheadFlatten(
              this.lastOverheadPitchFeather,
              keepOldMaidSplitBlindPlacements,
            );
          } else {
            if (this.pokerBlackjackRig) this.pokerBlackjackRig.root.visible = prevSplitPbVis;
            this.worldController?.setMonitorBackdropShift(0);
            this.cardPool?.setStudioFrontRivalOverride(null, null);
            this.cardPool?.setDirectorPassIsolation(null);
            this.partnerManager?.setStudioFrontPassSeat(null);
            this.partnerManager?.setBroadcastStudioPass(false);
            this.worldController?.setMonitorPassMinimal(false);
          }
          this.partnerManager?.setOverheadPitchFeather(0);
          this.syncDirectorSeatIsolation();
        };
        if (this.cinemaPost && isDiagonalSplit) {
          const cutLineNorm = this.directorShot.diagonalCutLineNorm ?? getDefaultDiagonalCutLine(fullAspect);
          const primaryCenterNorm = fullAspect < 1.0 ? { x: 0.50, y: 0.232 } : { x: 0.255, y: 0.50 };
          const secondaryCenterNorm = fullAspect < 1.0 ? { x: 0.50, y: 0.735 } : { x: 0.745, y: 0.50 };
          renderStats = this.cinemaPost.renderDiagonalSplitScreen(
            this.scene,
            this.splitCamPrimary,
            this.splitCamSecondary,
            {
              cutLineNorm,
              primaryCenterNorm,
              secondaryCenterNorm,
              onBeforePrimaryPass,
              onAfterPrimaryPass,
              onBeforeSecondaryPass,
              onAfterSecondaryPass,
            },
          );
        } else {
          renderStats = this.cinemaPost
            ? this.cinemaPost.renderSplitScreen(this.scene, this.splitCamPrimary, this.splitCamSecondary, {
                splitVertical,
                primaryFrac,
                gutterPx: 3,
                onBeforePrimaryPass,
                onAfterPrimaryPass,
                onBeforeSecondaryPass,
                onAfterSecondaryPass,
              })
            : (() => {
                this.renderer.render(this.scene, this.splitCamPrimary);
                return {
                  drawCalls: this.renderer.info.render.calls,
                  triangles: this.renderer.info.render.triangles,
                  usedPostPipeline: false,
                };
              })();
        }
        }
      } else {
        // North Star Multi-Viewport Overlay Scissor Feeds: Live PiP (`07`) or Dual Rival Monitors (`08`/`09`)
        // Stage 5 C3 (Lead `06` naked floating scissor boxes when Music Popover opens + `27 -> <=18` draw hygiene FIX):
        // Suppress WebGL2 scissor overlay passes whenever a modal OR `.parlor-popover` (Music/Hint/Log/Pairs) is open,
        // OR when `activeDualMonitorFeeds` HTML frame `.bc-dual-monitors` is absent/hidden in DOM,
        // OR when a non-overhead single-rival/macro/split shot owns the main camera!
        // Stage 10E Phase 1B (Gameplay P0 `a01b_gofish_hint_p448.png` — Go Fish Hint blanking BOTH 2-Up Studio Monitors KILLER!):
        // Exempt compact bottom Coach Hint popover (`.parlor-popover--hint` / `[data-testid="coach-hint-popover"]`) to match
        // `main.ts:4604` (`activePopover !== 'hint'`) so live Gus & Cleo WebGL2 Studio Monitors NEVER go blank while Hint is open!
        // Stage 13 [U1-UI-04B + RC1-P0-UI-01b]: NEVER blank live WebGL2 Studio Monitors / PiP for compact bottom popovers
        // (.parlor-popover--hint, .parlor-popover--music, .parlor-radio-popover, [data-popover="music"]) — only when a top-overlapping folio/modal/popover covers the upper 32% of the screen!
        const hasDomOverlayCover =
          typeof document !== 'undefined' &&
          Array.from(
            document.querySelectorAll<HTMLElement>(
              '.parlor-folio, .parlor-modal, .parlor-popover:not(.parlor-popover--hint):not(.parlor-popover--music):not(.parlor-radio-popover):not([data-popover="music"]):not([data-testid="coach-hint-popover"]):not([data-testid="table-music-popover"])',
            ),
          ).some((el) => {
            const st = window.getComputedStyle(el);
            if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity || '1') < 0.05) {
              return false;
            }
            const r = el.getBoundingClientRect();
            return r.width > 24 && r.height > 24 && r.top < (window.innerHeight || 800) * 0.32;
          });
        // Stage 5 C4 (`07_gofish3p` / `13_gofish_dual` C3 P0 Hollow Dual Monitors FIX + `05_table_rail_pot` 29->16 draws + `Plate 19` wsop_rail_holecam):
        // ONLY suppress Dual Monitors on dedicated full-frame Split / Rail / Macro shots — NEVER on `eyes_over_cards` or `iso_actor_0deg`
        // when Broadcast has mounted live `.bc-dual-monitors` bezels in DOM!
        const isMainSingleRivalOrMacro =
          this.directorShot.isDirectorOwned &&
          (this.directorShot.activePreset === 'wsop_rail_holecam' ||
            this.directorShot.activePreset === 'chip_rail_macro' ||
            this.directorShot.activePreset === 'table_rail_pot_cam' ||
            this.directorShot.activePreset === 'split_screen_duel');
        let dualMonitorsDomVisible = true;
        if (this.activeDualMonitorFeeds.length > 0 && typeof document !== 'undefined') {
          const monEl = document.querySelector<HTMLElement>('[data-testid="bc-dual-monitors"], .bc-dual-monitors');
          if (!monEl) {
            dualMonitorsDomVisible = false;
          } else {
            const st = window.getComputedStyle(monEl);
            const mr = monEl.getBoundingClientRect();
            dualMonitorsDomVisible =
              st.display !== 'none' &&
              st.visibility !== 'hidden' &&
              parseFloat(st.opacity || '1') > 0.05 &&
              mr.width >= 20 &&
              mr.height >= 12;
          }
        }
        const allowDualMonitorsNow =
          this.activeDualMonitorFeeds.length > 0 && dualMonitorsDomVisible && !isMainSingleRivalOrMacro;
        const canOverlayScissor =
          !this.isLobbyView &&
          !this.tableCamActive &&
          !this.thumbDragActive &&
          !hasDomOverlayCover &&
          (allowDualMonitorsNow || this.activePipFeed !== null);
        const overlayPasses: Array<{
          camera: THREE.PerspectiveCamera;
          rectNorm: { x: number; y: number; w: number; h: number };
          onBeforePass?: () => void;
          onAfterPass?: () => void;
        }> = [];
        if (canOverlayScissor) {
          const vw = Math.max(320, this.container.clientWidth || window.innerWidth);
          const vh = Math.max(240, this.container.clientHeight || window.innerHeight);
          const anchors = this.partnerManager?.getDirectorSeatWorldAnchors() ?? [];
          const isTightMainRivalShot =
            this.directorShot.isDirectorOwned &&
            (this.directorShot.activePreset === 'rival_pan_iso' ||
              this.directorShot.activePreset === 'iso_actor_0deg' ||
              this.directorShot.activePreset === 'calm_tell_closeup' ||
              this.directorShot.activePreset === 'close_up_rival');
          const isSteepTableOnlyMain = Boolean(
            this.directorShot.isDirectorOwned &&
              (this.directorShot.activePreset === 'overhead_felt_action' || this.directorShot.steepTableOnlyOverhead),
          );
          const isWideAllSeatsVisible =
            vw > vh &&
            !isTightMainRivalShot &&
            !isSteepTableOnlyMain &&
            !allowDualMonitorsNow;
          const rawSpecs = allowDualMonitorsNow
            ? this.activeDualMonitorFeeds.slice(0, 5).map((f) => ({
                seatOrId: f.seatOrId,
                rectNorm: f.rectNorm,
              }))
            : this.activePipFeed && !isWideAllSeatsVisible
              ? [{ seatOrId: this.activePipFeed.seatOrId, rectNorm: this.activePipFeed.rectNorm }]
              : [];
          // Stage 3 Zero-Duplicate PiP Law: exclude EVERY rival already rendered in the main camera pass
          // (not just `isTightMainRivalShot` — kills duplicate headless-Hector PiP over `[TV]/[Gear]` in Portrait Blackjack!)
          const visibleMainIds = this.getVisibleMainPassSeatIds();
          const excludeSet: Array<{ seatId: string; mascotId: MascotId | null }> = [];
          const seenExclude = new Set<string>();
          for (const vid of visibleMainIds) {
            const va = this.resolveAnchorForSeatKey(vid, anchors);
            const sid = va?.playerId ?? vid;
            if (!seenExclude.has(sid)) {
              seenExclude.add(sid);
              excludeSet.push({ seatId: sid, mascotId: va?.mascotId ?? null });
            }
          }
          if (isTightMainRivalShot && this.directorShot.focusSeatOrId) {
            const mainFocusAnchor = this.resolveAnchorForSeatKey(this.directorShot.focusSeatOrId, anchors);
            const sid = mainFocusAnchor?.playerId ?? this.directorShot.focusSeatOrId;
            if (!seenExclude.has(sid)) {
              seenExclude.add(sid);
              excludeSet.push({ seatId: sid, mascotId: mainFocusAnchor?.mascotId ?? null });
            }
          }
          const excludeMain =
            this.activeDualMonitorFeeds.length === 0 && excludeSet.length > 0 ? excludeSet : undefined;
          const overlayCandidates = rawSpecs.map((s) => {
            const a = this.resolveAnchorForSeatKey(s.seatOrId, anchors);
            return {
              seatId: a?.playerId ?? s.seatOrId,
              mascotId: a?.mascotId ?? null,
              rawSeatOrId: s.seatOrId,
              rectNorm: s.rectNorm,
            };
          });
          // Stage 6 Showdown Bust Hold (Gameplay b01840e6 note): Keep `$0` busted rival visible inside their
          // `DEFEATED` Showdown monitor through `hand_over` / `match_over` / Showdown reveal so the frame never blanks to empty wallpaper!
          const isShowdownHoldPhase =
            this.lastVisualState?.phase === 'hand_over' ||
            this.lastVisualState?.phase === 'match_over' ||
            this.lastVisualState?.pokerHud?.street === 'showdown' ||
            Boolean(this.lastVisualState?.pokerBlackjackState?.revealedRivalHoleCards);
          const dedupedOverlays = deduplicateMultiFeedSeats(overlayCandidates, excludeMain).filter(
            (item) => isShowdownHoldPhase || !this.partnerManager?.isSeatDepartedOrHidden(item.seatId),
          );
          for (let i = 0; i < dedupedOverlays.length; i += 1) {
            const feedItem = dedupedOverlays[i];
            const rect = feedItem.rectNorm;
            const feedAspect = (rect.w * vw) / Math.max(1, rect.h * vh);
            const cam = this.overlayFeedCams[i] ?? this.overlayFeedCams[0];
            const isTinyPipOverlay =
              this.activeDualMonitorFeeds.length === 0 && this.activePipFeed !== null;
            const pipWantsBust = this.activePipFeed?.framingMode === 'bust';
            // Stage 5 C4 Superstar Pillar 5 (`Plate 20` RedZone 1-Big + 3-Side Asymmetric Mosaic):
            // Small right-column RedZone tiles (height < 142px in >=3-feed mosaic) auto-frame tight 0° headshots with hidden hands,
            // while the 60% big left spotlight tile stays full waist-up `'monitor'`!
            const isCompactRedZoneTile =
              this.activeDualMonitorFeeds.length >= 3 && rect.h * vh < 142;
            const useHeadshotFraming = (isTinyPipOverlay && !pipWantsBust) || isCompactRedZoneTile;
            this.solveSplitScreenRivalCam(
              cam,
              feedItem.rawSeatOrId,
              anchors,
              feedAspect,
              useHeadshotFraming ? 'pip_headshot' : 'monitor',
            );
            const feedAnchor = this.resolveAnchorForSeatKey(feedItem.rawSeatOrId, anchors);
            const feedChairCompass = feedAnchor?.compass ?? 'north';
            const seat6 = feedAnchor?.seat6Max;
            // Stage 4 C7 [02_6max_park_tv_l998 CLONE_NCC 0.788 -> <0.45]: Wide asymmetric 5-Up Park sightlines
            // (slot 0..4 = [-2.55, -1.55, 0.0, +1.55, +2.55]) placing gazebo / willow bank / bridge / lagoon / boathouse cleanly per rival!
            // Stage 13 [S13_08 Pullman 3-Up BJ Clone KILLER]: Always assign deterministic per-slot room sightline shifts across 2-Up..5-Up
            // (so Blackjack 3-Up [Dealer | Seat 1 | Seat 2] NEVER clones the same sconce/window across multiple monitors!)
            const fiveUpShifts = [-2.55, -1.55, 0.0, 1.55, 2.55];
            const monitorShiftX =
              dedupedOverlays.length >= 4
                ? (fiveUpShifts[i] ?? (i - (dedupedOverlays.length - 1) * 0.5) * 1.45)
                : dedupedOverlays.length >= 2
                  ? (i - (dedupedOverlays.length - 1) * 0.5) * 1.42
                  : seat6 === 'west_far'
                    ? -1.55
                    : seat6 === 'west_near' || feedChairCompass === 'west'
                      ? -1.18
                      : seat6 === 'east_far'
                        ? 1.55
                        : seat6 === 'east_near' || feedChairCompass === 'east'
                          ? 1.18
                          : 0.0;
            const hideOffFrameTableAndFauna =
              isTinyPipOverlay || this.activeDualMonitorFeeds.length > 0;
            let prevPbVisible = false;
            overlayPasses.push({
              camera: cam,
              rectNorm: rect,
              // [BUG-RM3-06] Isolate ONLY this feed's target rival, card fan & chair AND hide off-frame static table & fauna
              // inside BOTH ~96x96 PiP AND Dual TV Monitor head-and-shoulders passes (slashing 18-22 draws & ~20k tris on Landscape Go Fish Dual Monitors!).
              onBeforePass: () => {
                // Stage 4 P0 Photobomb Killer (`c3_hearts_pass_p448.png`): ALWAYS clear any Main-Pass Studio Front actor
                // BEFORE isolating the overlay PiP/Monitor seat so a prior main-pass Iso actor NEVER looms behind the PiP rival!
                this.partnerManager?.setStudioFrontPassSeat(null);
                this.cardPool?.setStudioFrontRivalOverride(null, null);
                this.partnerManager?.setOverheadPitchFeather(0);
                this.partnerManager?.setMonitorPassTrim(true);
                this.partnerManager?.setBroadcastStudioPass(true);
                this.partnerManager?.setDirectorSeatFilter({
                  isolate: null,
                  hide: null,
                  isolatePlayerId: feedItem.seatId,
                  hidePlayerIds: null,
                });
                // Stage 3 Max-Push (`Producer #1 Order`): Dead-on 0° Front-Facing 1024px Studio Portrait for ALL PiPs & Dual Monitors!
                const studioRes = this.partnerManager?.setStudioFrontPassSeat(feedItem.seatId, {
                  hideCards: useHeadshotFraming,
                  cameraPos: cam.position,
                });
                this.worldController?.setMonitorBackdropShift(monitorShiftX);
                this.worldController?.setMonitorPassMinimal(true, hideOffFrameTableAndFauna);
                this.worldController?.setIsolateChairCompass(studioRes ? 'north' : feedChairCompass);
                if (studioRes?.usedStudioFront && !useHeadshotFraming) {
                  this.cardPool?.setStudioFrontRivalOverride(feedItem.seatId, studioRes.gripWorldPos, studioRes.fanWidthScale);
                }
                this.cardPool?.setDirectorPassIsolation(
                  useHeadshotFraming ? '__pip_headshot_no_cards__' : feedItem.seatId,
                );
                prevPbVisible = this.pokerBlackjackRig?.root.visible ?? false;
                if (this.pokerBlackjackRig) this.pokerBlackjackRig.root.visible = false;
              },
              onAfterPass: () => {
                if (this.pokerBlackjackRig) this.pokerBlackjackRig.root.visible = prevPbVisible;
                this.worldController?.setMonitorBackdropShift(0);
                this.cardPool?.setStudioFrontRivalOverride(null, null);
                this.cardPool?.setDirectorPassIsolation(null);
                this.partnerManager?.setStudioFrontPassSeat(null);
                this.worldController?.setMonitorPassMinimal(false, false);
                this.partnerManager?.setBroadcastStudioPass(false);
                this.partnerManager?.setMonitorPassTrim(false);
                this.syncDirectorSeatIsolation();
                this.syncDirectorHumanHandVisibility();
                this.syncOverheadPitchFeatherFromCamera();
              },
            });
          }
        }
        const isSteepOverheadWithOverlay =
          Boolean(
            this.directorShot.isDirectorOwned &&
              (this.directorShot.activePreset === 'overhead_felt_action' ||
                this.directorShot.activePreset === 'macro_card_reveal_cam' ||
                this.directorShot.steepTableOnlyOverhead),
          ) && overlayPasses.length > 0;
        const trimDualMainPass =
          (this.activeDualMonitorFeeds.length > 0 && overlayPasses.length > 0) ||
          isSteepOverheadWithOverlay;
        if (trimDualMainPass) {
          this.worldController?.setOverheadDualMainTrim(true);
        }
        // Producer Stage 5 + Stage 9 (`2:02 PM` Zero Side-View Hard Law):
        // Promote EVERY single-rival TV shot (including any legacy side/rail/whip/dramatic fallback in TV Broadcast!)
        // to dead-on 0° Studio Front behind SeatBack_Center — ZERO oblique side-view characters outside opt-in `Table View`!
        const activePst = this.directorShot.activePreset;
        const isSingleRivalTvBroadcastPreset =
          activePst === 'iso_actor_0deg' ||
          activePst === 'calm_tell_closeup' ||
          activePst === 'wsop_rail_holecam' ||
          activePst === 'close_up_rival' ||
          activePst === 'rival_pan_iso' ||
          activePst === 'eyes_over_cards' ||
          (this.cameraMode === 'eye_level' &&
            (activePst === 'side_duel_angle' ||
              activePst === 'whip_pan_chain' ||
              activePst === 'dramatic_low' ||
              activePst === 'rail_left' ||
              activePst === 'rail_right' ||
              activePst === 'cross_table_cam'));
        const mainVpW = Math.max(320, this.container.clientWidth || window.innerWidth);
        const mainVpH = Math.max(240, this.container.clientHeight || window.innerHeight);
        const isPortraitBjLockNow =
          mainVpH > mainVpW &&
          this.activePokerBlackjackMode === 'blackjack' &&
          activePst === 'iso_actor_0deg' &&
          !allowDualMonitorsNow;
        // Stage 5 C4: NEVER render a Main-Pass Studio Front actor behind active Dual/3-Up/5-Up TV Monitors!
        const wantMainIsoStudioFront =
          !this.isLobbyView &&
          !this.tableCamActive &&
          !this.thumbDragActive &&
          !allowDualMonitorsNow &&
          this.directorShot.isDirectorOwned &&
          !this.directorShot.gazePivotOnly &&
          !isPortraitBjLockNow &&
          isSingleRivalTvBroadcastPreset &&
          Boolean(this.directorShot.focusSeatOrId);
        let mainStudioActive = false;
        if (wantMainIsoStudioFront && this.directorShot.focusSeatOrId) {
          const isoRes = this.partnerManager?.setStudioFrontPassSeat(this.directorShot.focusSeatOrId, {
            hideCards: false,
            cameraPos: this.camera.position,
          });
          if (isoRes?.usedStudioFront) {
            mainStudioActive = true;
            const mainAnchors = this.partnerManager?.getDirectorSeatWorldAnchors() ?? [];
            const focusedAnchor = this.resolveAnchorForSeatKey(this.directorShot.focusSeatOrId, mainAnchors);
            const focusSeat6 = focusedAnchor?.seat6Max;
            const seatBackdropShift =
              focusSeat6 === 'west_near' || (!focusSeat6 && focusedAnchor?.compass === 'west')
                ? -0.86
                : focusSeat6 === 'west_far'
                  ? -0.48
                  : focusSeat6 === 'east_far'
                    ? 0.48
                    : focusSeat6 === 'east_near' || (!focusSeat6 && focusedAnchor?.compass === 'east')
                      ? 0.86
                      : 0.0;
            this.worldController?.setMonitorBackdropShift(seatBackdropShift);
            this.worldController?.setIsolateChairCompass('north');
            // Guarantee ZERO ghost floating neighbor card fans while a side rival renders dead-on 0° Studio Front!
            if (focusedAnchor) {
              const hideOthers = new Set(
                mainAnchors.filter((a) => a.playerId !== focusedAnchor.playerId).map((a) => a.playerId),
              );
              this.cardPool?.setDirectorHiddenRivalIds(hideOthers);
            }
            this.cardPool?.setStudioFrontRivalOverride(
              focusedAnchor?.playerId ?? this.directorShot.focusSeatOrId,
              isoRes.gripWorldPos,
              isoRes.fanWidthScale,
            );
          }
        }
        // Stage 5 C4 (`[BUG-C3-P0-02]` River `$975` pot chips vanished on macro_card_reveal_cam FIX):
        // Keep Poker center pot chips visible during Flop/Turn/River card reveals; only clear chips for Blackjack dealer macro peeks!
        const hideChipsForMacroCardReveal = Boolean(
          this.directorShot.isDirectorOwned &&
            this.directorShot.activePreset === 'macro_card_reveal_cam' &&
            this.activePokerBlackjackMode === 'blackjack' &&
            this.pokerBlackjackRig?.root.visible,
        );
        if (hideChipsForMacroCardReveal) {
          this.pokerBlackjackRig?.setMacroCardRevealChipHide(true);
        }
        try {
          renderStats = this.cinemaPost
            ? overlayPasses.length > 0
              ? this.cinemaPost.renderWithOverlayFeeds(this.scene, this.camera, overlayPasses)
              : this.cinemaPost.render(this.scene, this.camera)
            : (() => {
                this.renderer.render(this.scene, this.camera);
                return {
                  drawCalls: this.renderer.info.render.calls,
                  triangles: this.renderer.info.render.triangles,
                  usedPostPipeline: false,
                };
              })();
        } finally {
          if (hideChipsForMacroCardReveal) {
            this.pokerBlackjackRig?.setMacroCardRevealChipHide(false);
          }
          if (mainStudioActive) {
            this.worldController?.setMonitorBackdropShift(0);
            this.cardPool?.setStudioFrontRivalOverride(null, null);
            this.partnerManager?.setStudioFrontPassSeat(null);
            this.syncDirectorSeatIsolation();
          }
          if (trimDualMainPass) {
            this.worldController?.setOverheadDualMainTrim(false);
          }
        }
      }

      // Publish live GPU telemetry right after render (preserving exact 3D scene draw calls & triangles!)
      const info = this.renderer.info;
      this.lastRenderDrawCalls = renderStats.drawCalls;
      this.lastRenderTriangles = renderStats.triangles;
      const seenTex = new Set<THREE.Texture>();
      let sceneTexBytes = 0;
      const accumTex = (t: THREE.Texture | null | undefined) => {
        if (!t || seenTex.has(t)) return;
        seenTex.add(t);
        const img = t.image as { width?: number; height?: number } | undefined;
        const w = img?.width ?? 0;
        const h = img?.height ?? 0;
        if (w > 0 && h > 0) {
          const mipFactor = t.generateMipmaps !== false ? 1.333 : 1.0;
          sceneTexBytes += w * h * 4 * mipFactor;
        }
      };
      accumTex(this.atlasComposer.getActiveTexture());
      if (!this.isLobbyView) {
        accumTex(this.atlasComposer.getForegroundHandTexture());
      }
      this.scene.traverseVisible((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh || !mesh.material) return;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          const std = m as THREE.MeshStandardMaterial;
          accumTex(std.map);
          accumTex(std.normalMap);
          accumTex(std.roughnessMap);
        }
      });
      const pmremMB = 1.4;
      const exactVramMB = sceneTexBytes / (1024 * 1024) + pmremMB;

      this.lastTelemetry = {
        drawCalls: renderStats.drawCalls,
        triangles: renderStats.triangles,
        textures: info.memory.textures,
        geometries: info.memory.geometries,
        estimatedVramMB: Number(exactVramMB.toFixed(1)),
        qualityTier: this.governor.getEffectiveTier(),
        layoutMode: this.layoutMode,
        isLobby: this.isLobbyView,
        worldId: resolveWorldId(this.activeWorldId),
        deckId: this.activeDeckId,
      };
      if (typeof window !== 'undefined') {
        window.__CLASSICS_PERF__ = this.lastTelemetry;
      }
    };

    this.rafId = requestAnimationFrame(tick);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.coldOpenState = null;
    this.cancelLobbyDealTransition();
    this.lobbySpatialTapCb = null;
    this.lobbyPointerDown = null;
    this.cameraMicroJolt = null;
    this.cancelActiveGesture();
    if (this.rifflePromptHideTimer !== null) {
      window.clearTimeout(this.rifflePromptHideTimer);
      this.rifflePromptHideTimer = null;
    }
    if (typeof document !== 'undefined' && document.body) {
      document.body.classList.remove('director-cinematic-closeup');
      document.body.classList.remove('is-riffle-shuffling');
    }

    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    this.budgetHiddenObjs.clear();

    const dom = this.renderer?.domElement;
    if (dom) {
      dom.removeEventListener('webglcontextlost', this.onWebglContextLost, false);
      dom.removeEventListener('webglcontextrestored', this.onWebglContextRestored, false);
      dom.removeEventListener('pointerdown', this.onPointerDown);
      dom.removeEventListener('touchstart', this.onTouchStart);
      dom.removeEventListener('pointermove', this.onPointerMove);
      dom.removeEventListener('pointerup', this.onPointerUp);
      dom.removeEventListener('pointercancel', this.onPointerCancel);
      dom.removeEventListener('pointerleave', this.onPointerLeave);
      dom.removeEventListener('wheel', this.onWheel);
      dom.removeEventListener('contextmenu', this.onContextMenu);
    }
    window.removeEventListener('resize', this.onWindowResize);
    this.resizeObserver?.disconnect();

    this.lobbyStage?.dispose();
    this.pokerBlackjackRig?.dispose();
    this.worldController?.dispose();
    this.pbrLibrary?.dispose();
    this.partnerManager?.dispose();
    this.cardPool?.dispose();
    this.atlasComposer?.dispose();
    for (const rt of this.venueEnvTargets.values()) {
      rt.dispose();
    }
    this.venueEnvTargets.clear();
    this.envRenderTarget?.dispose();
    this.pmremGenerator?.dispose();
    this.cinemaPost?.dispose();
    this.renderer?.dispose();
    if (typeof window !== 'undefined' && window.__CLASSICS_DIRECTOR__ === this.directorApiCache) {
      delete window.__CLASSICS_DIRECTOR__;
    }
    this.directorApiCache = null;
  }
}

export function createTableStage(): TableStage {
  return new ParlorTableStage();
}
