import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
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
  clampAtmosphereMood,
  normalizeDirectorShotRequest,
  normalizePokerSeatKey,
  resolveDirectorBeatPlan,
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
  type PokerBlackjackVisualState,
  type PokerSeatKey,
  type ResolvedAtmosphereMood,
  type XRayTableSnapshot,
} from './DirectorVisualContract';
import { LivingPartnerRigManager } from './partners/LivingPartnerRig';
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

export interface SeatScreenProjection {
  playerId: string;
  compass: SeatCompass;
  headBounds: { minX: number; maxX: number; minY: number; maxY: number };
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
  triggerRiffleShuffleCut(durationMs?: number): void;
  setHoleCardSqueeze(cardId: string, amount01: number): void;
  clearHoleCardSqueezes(): void;
  syncPokerBlackjackVisuals(state: PokerBlackjackVisualState | null): void;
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
    rimIntensity: 0.96,
    hemiIntensity: 0.64,
    poolIntensity: 1.06,
  },
  kitchen_morning: {
    keyPos: [-1.65, 2.55, -0.65],
    rimPos: [-1.85, 1.85, -1.95],
    rimIntensity: 0.78,
    hemiIntensity: 0.56,
    poolIntensity: 1.08,
  },
  aquarium_slate: {
    keyPos: [1.15, 2.55, 0.75],
    rimPos: [0.20, 2.10, -2.35],
    rimIntensity: 0.92,
    hemiIntensity: 0.46,
    poolIntensity: 1.22,
  },
  conservatory_hearth: {
    keyPos: [1.55, 2.42, 0.62],
    rimPos: [-1.95, 1.52, -1.65],
    rimIntensity: 0.82,
    hemiIntensity: 0.50,
    poolIntensity: 1.16,
  },
  pullman_express: {
    keyPos: [1.18, 2.26, 0.68],
    rimPos: [0.22, 1.65, -2.25],
    rimIntensity: 0.86,
    hemiIntensity: 0.44,
    poolIntensity: 1.24,
  },
  velvet_club: {
    keyPos: [0.68, 2.68, 0.68],
    rimPos: [-0.25, 1.80, -2.28],
    rimIntensity: 0.72,
    hemiIntensity: 0.46,
    poolIntensity: 1.28,
  },
};

const PLAY_ZONE_DRAG_UP_THRESHOLD_PX = -52;
const HORIZONTAL_DRAG_THRESHOLD_PX = 10;
const TOUCH_HOLD_REORDER_MS = 175;

function solveCameraPose(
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
      return {
        fov: 42,
        position: new THREE.Vector3(0, 0.96, 1.12),
        target: new THREE.Vector3(0, -0.02, -0.08),
        viewOffsetPx: 10,
      };
    }
    return {
      fov: 40,
      position: new THREE.Vector3(0, 1.06, 1.31),
      target: new THREE.Vector3(0, 0.072, -0.08),
      viewOffsetPx: 30,
    };
  }

  // Intimate Desktop & Landscape Texas Hold'em Poker framing (~18% tighter with full headroom above Beau's crown!):
  if (!isLobby && !isPortrait && pokerBlackjackMode === 'poker' && cameraMode !== 'topdown' && layoutMode !== 'L2') {
    if (isMobileLandscape) {
      return {
        fov: 43,
        position: new THREE.Vector3(0, 1.06, 1.32),
        target: new THREE.Vector3(0, 0.02, -0.08),
        viewOffsetPx: 12,
      };
    }
    return {
      fov: 42,
      position: new THREE.Vector3(0, 1.24, 1.62),
      target: new THREE.Vector3(0, -0.02, -0.08),
      viewOffsetPx: 28,
    };
  }

  // Tight Mobile Portrait Poker & Blackjack framing: pulls camera cleanly so BOTH Hank & Camille's full faces sit inside 390x844
  // while keeping Flop huge & leaving the lower ~28% open for LARGE Hi-DPI foreground Player Hole Cards!
  if (!isLobby && isPortrait && pokerBlackjackMode !== 'inactive' && cameraMode !== 'topdown' && layoutMode !== 'L2') {
    if (pokerBlackjackMode === 'blackjack') {
      return {
        fov: 47,
        position: new THREE.Vector3(0, 1.32, 1.32),
        target: new THREE.Vector3(0, 0.01, -0.03),
        viewOffsetPx: 14,
      };
    }
    if (rivalCount >= 4) {
      return {
        fov: 66,
        position: new THREE.Vector3(0, 2.22, 2.74),
        target: new THREE.Vector3(0, -0.02, -0.06),
        viewOffsetPx: 36,
      };
    }
    return {
      fov: 64,
      position: new THREE.Vector3(0, 1.72, 2.26),
      target: new THREE.Vector3(0, -0.01, -0.06),
      viewOffsetPx: 26,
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
      if (isMobileLandscape) {
        return {
          fov: 48,
          position: new THREE.Vector3(0, 1.32, 1.78),
          target: new THREE.Vector3(0, 0.02, -0.08),
          viewOffsetPx: 16,
        };
      }
      return {
        fov: 45,
        position: new THREE.Vector3(0, 1.24, 1.66),
        target: new THREE.Vector3(0, 0.02, -0.08),
        viewOffsetPx: 20,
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
        fov: 48,
        position: new THREE.Vector3(0, 1.46, 1.88),
        target: new THREE.Vector3(0, 0.0, -0.08),
        viewOffsetPx: 18,
      };
    }
    return {
      fov: 45,
      position: new THREE.Vector3(0, 1.38, 1.76),
      target: new THREE.Vector3(0, 0.0, -0.08),
      viewOffsetPx: 22,
    };
  }

  if (isLobby) {
    if (isPortrait) {
      return {
        fov: 48,
        position: new THREE.Vector3(0, 1.12, 1.48),
        target: new THREE.Vector3(0, 0.06, -0.18),
        viewOffsetPx: 0,
      };
    }
    if (isMobileLandscape) {
      return {
        fov: 43,
        position: new THREE.Vector3(0, 0.90, 1.56),
        target: new THREE.Vector3(0, 0.12, -0.18),
        viewOffsetPx: 0,
      };
    }
    // Wide Desktop (1280x800+): dead-center hero symmetry (x = 50%!) framing Gus, the wooden table, tuck box & collector spread
    // squarely beneath THE CLASSICS crest and cleanly above the centered bottom 6-card sculpted Game Card fan!
    return {
      fov: 44,
      position: new THREE.Vector3(0, 0.90, 1.54),
      target: new THREE.Vector3(0, 0.12, -0.18),
      viewOffsetPx: 0,
    };
  }

  if (cameraMode === 'topdown' || layoutMode === 'L2') {
    if (isPortrait) {
      return {
        fov: 59,
        position: new THREE.Vector3(0, 1.94, 1.20),
        target: new THREE.Vector3(0, 0.00, -0.02),
        viewOffsetPx: 40,
      };
    }
    if (isMobileLandscape) {
      return {
        fov: 45,
        position: new THREE.Vector3(0, 1.34, 0.86),
        target: new THREE.Vector3(0, 0.00, -0.02),
        viewOffsetPx: 32,
      };
    }
    return {
      fov: 45,
      position: new THREE.Vector3(0, 1.38, 0.88),
      target: new THREE.Vector3(0, 0.00, -0.02),
      viewOffsetPx: 36,
    };
  }

  if (cameraMode === 'seated') {
    if (isPortrait) {
      return {
        fov: 62,
        position: new THREE.Vector3(0, 1.00, 1.76),
        target: new THREE.Vector3(0, 0.06, -0.04),
        viewOffsetPx: 48,
      };
    }
    if (isMobileLandscape) {
      return {
        fov: 43,
        position: new THREE.Vector3(0, 0.68, 1.14),
        target: new THREE.Vector3(0, 0.05, -0.04),
        viewOffsetPx: 34,
      };
    }
    return {
      fov: 43,
      position: new THREE.Vector3(0, 0.72, 1.14),
      target: new THREE.Vector3(0, 0.05, -0.04),
      viewOffsetPx: 38,
    };
  }

  // Default 'eye_level':
  // - Portrait (aspect < 0.85): Tight, elevated "Hero Table & Cards" view (~40 deg pitch, ZERO dead top sky!)
  //   so tabletop cards/piles/tricks/melds & foreground hand are HUGE and crystal clear, with North framed across top rim!
  //   (Full 3-rival room shot is reserved for establishing / cold_open and wide CinemaScope Landscape!)
  // - Landscape (844x390): Wide CinemaScope framing with zero wasted vertical sky, showcasing all seated rivals & prominent cards!
  if (isPortrait) {
    if (hasSideRivals) {
      return {
        fov: 49,
        position: new THREE.Vector3(0, 1.16, 1.54),
        target: new THREE.Vector3(0, -0.03, -0.12),
        viewOffsetPx: 8,
      };
    }
    return {
      fov: 48,
      position: new THREE.Vector3(0, 1.12, 1.44),
      target: new THREE.Vector3(0, 0.00, -0.14),
      viewOffsetPx: 16,
    };
  }
  if (isMobileLandscape) {
    return {
      fov: 42,
      position: new THREE.Vector3(0, 0.90, 1.38),
      target: new THREE.Vector3(0, 0.04, -0.10),
      viewOffsetPx: 26,
    };
  }
  return {
    fov: 42,
    position: new THREE.Vector3(0, 0.96, 1.38),
    target: new THREE.Vector3(0, 0.06, -0.11),
    viewOffsetPx: 42,
  };
}

function getDynamicFocusOffset(seat: SeatCompass, isPortrait: boolean): DynamicFocusOffset {
  if (isPortrait) {
    switch (seat) {
      case 'north':
        return { yawRad: 0, targetOffset: new THREE.Vector3(0, 0.02, -0.10) };
      case 'west':
        return { yawRad: 0.24, targetOffset: new THREE.Vector3(-0.43, 0.03, -0.02) };
      case 'east':
        return { yawRad: -0.24, targetOffset: new THREE.Vector3(0.43, 0.03, -0.02) };
      case 'south':
      default:
        return { yawRad: 0, targetOffset: new THREE.Vector3(0, 0, 0) };
    }
  }
  switch (seat) {
    case 'north':
      return { yawRad: 0, targetOffset: new THREE.Vector3(0, 0.015, -0.05) };
    case 'west':
      return { yawRad: 0.10, targetOffset: new THREE.Vector3(-0.08, 0.01, -0.03) };
    case 'east':
      return { yawRad: -0.10, targetOffset: new THREE.Vector3(0.08, 0.01, -0.03) };
    case 'south':
    default:
      return { yawRad: 0, targetOffset: new THREE.Vector3(0, 0, 0) };
  }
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
  preset: 'eyes_over_cards' | 'table_cam' | 'macro_felt' | 'whip_pan_chain' | 'cold_open';
  width: number;
  height: number;
  worldId?: WorldId;
  focusSeatOrId?: string | null;
  matchedAnchor?: DirectorSeatWorldAnchor | null;
  requestedYawRad?: number;
  basePose?: CameraPose;
}): DirectorPresetOpticsResult {
  const viewportClass = classifyDirectorViewport(params.width, params.height);
  const computePitchDeg = (pos: THREE.Vector3, tgt: THREE.Vector3): number => {
    const horiz = Math.max(0.001, Math.hypot(pos.x - tgt.x, pos.z - tgt.z));
    return THREE.MathUtils.radToDeg(Math.atan2(pos.y - tgt.y, horiz));
  };

  if (params.preset === 'table_cam') {
    if (viewportClass === 'portrait') {
      // Tight 4-edge overhead tabletop framing (~78.5 deg pitch): crops empty North wooden chair 100% OFF
      // the top edge behind the toolbar while keeping 100% of North, West & East resting rim stacks unclipped inside 390px!
      const position = new THREE.Vector3(0, 1.28, 0.56);
      const target = new THREE.Vector3(0, 0.0, 0.30);
      return {
        preset: 'table_cam',
        viewportClass,
        fov: 56,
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
      const position = new THREE.Vector3(0, 1.12, 0.44);
      const target = new THREE.Vector3(0, 0.0, 0.0);
      return {
        preset: 'table_cam',
        viewportClass,
        fov: 40,
        position,
        target,
        viewOffsetPx: 0,
        zoomFactor: 1.0,
        clampedYawRad: 0,
        lateralTruckX: 0,
        pitchDeg: computePitchDeg(position, target),
      };
    }
    const position = new THREE.Vector3(0, 1.48, 0.56);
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

  if (params.preset === 'macro_felt') {
    if (viewportClass === 'portrait') {
      const position = new THREE.Vector3(0, 0.16, 0.62);
      const target = new THREE.Vector3(0, 0.04, -0.02);
      return {
        preset: 'macro_felt',
        viewportClass,
        fov: 52,
        position,
        target,
        viewOffsetPx: 0,
        zoomFactor: 1.0,
        clampedYawRad: 0,
        lateralTruckX: 0,
        pitchDeg: computePitchDeg(position, target),
      };
    }
    const position = new THREE.Vector3(0, 0.14, 0.66);
    const target = new THREE.Vector3(0, 0.03, -0.02);
    return {
      preset: 'macro_felt',
      viewportClass,
      fov: 32,
      position,
      target,
      viewOffsetPx: 0,
      zoomFactor: 1.0,
      clampedYawRad: 0,
      lateralTruckX: 0,
      pitchDeg: computePitchDeg(position, target),
    };
  }

  if (params.preset === 'eyes_over_cards') {
    const compass = resolveWhipSeatCompass(params.focusSeatOrId, params.matchedAnchor);
    const fallbackAnchorX = compass === 'west' ? -0.69 : compass === 'east' ? 0.69 : 0;
    const fallbackAnchorZ = compass === 'west' || compass === 'east' ? -0.04 : -0.52;
    const fallbackFanX = compass === 'west' ? -0.44 : compass === 'east' ? 0.44 : 0;
    const fallbackFanZ = compass === 'west' || compass === 'east' ? 0.01 : -0.34;
    const anchorX = params.matchedAnchor ? params.matchedAnchor.eyeWorldPos[0] : fallbackAnchorX;
    const anchorZ = params.matchedAnchor ? params.matchedAnchor.eyeWorldPos[2] : fallbackAnchorZ;
    const fanX = params.matchedAnchor ? params.matchedAnchor.cardFanWorldPos[0] : fallbackFanX;
    const fanZ = params.matchedAnchor ? params.matchedAnchor.cardFanWorldPos[2] : fallbackFanZ;
    const safeAzim = compass === 'west' ? 0.18 : compass === 'east' ? -0.18 : 0.0;

    if (viewportClass === 'portrait') {
      const isSideSeat = compass === 'west' || compass === 'east';
      const dist = isSideSeat ? 1.48 : 1.84;
      const targetY = isSideSeat ? 0.15 : 0.18;
      const elev = isSideSeat ? 0.21 : 0.25;
      const sideAzim = compass === 'west' ? 0.14 : compass === 'east' ? -0.14 : 0.0;
      // Frame BOTH full rival head/ears (anchorX ~ +-0.69) AND full held card fan (fanX ~ +-0.44)
      // symmetrically inside 390px Portrait width (~0.58m visible span) with zero edge clipping & zero empty North chair!
      const target = isSideSeat
        ? new THREE.Vector3(anchorX * 0.58 + fanX * 0.42, targetY, anchorZ * 0.50 + fanZ * 0.50)
        : new THREE.Vector3(fanX * 0.76, targetY, fanZ * 0.76);
      const position = isSideSeat
        ? new THREE.Vector3(
            target.x + dist * Math.cos(elev) * Math.sin(sideAzim),
            targetY + dist * Math.sin(elev),
            target.z + dist * Math.cos(elev) * Math.cos(sideAzim),
          )
        : new THREE.Vector3(
            anchorX + dist * Math.cos(elev) * Math.sin(safeAzim),
            targetY + dist * Math.sin(elev),
            anchorZ + dist * Math.cos(elev) * Math.cos(safeAzim),
          );
      return {
        preset: 'eyes_over_cards',
        viewportClass,
        fov: 46,
        position,
        target,
        viewOffsetPx: isSideSeat ? 22 : 26,
        zoomFactor: 1.0,
        clampedYawRad: 0,
        lateralTruckX: 0,
        pitchDeg: computePitchDeg(position, target),
      };
    }
    if (viewportClass === 'mobile_landscape') {
      const dist = 1.38;
      const targetY = 0.16;
      const elev = 0.23;
      const target = new THREE.Vector3(fanX * 0.76, targetY, fanZ * 0.76);
      const position = new THREE.Vector3(
        anchorX + dist * Math.cos(elev) * Math.sin(safeAzim),
        targetY + dist * Math.sin(elev),
        anchorZ + dist * Math.cos(elev) * Math.cos(safeAzim),
      );
      return {
        preset: 'eyes_over_cards',
        viewportClass,
        fov: 30,
        position,
        target,
        viewOffsetPx: 6,
        zoomFactor: 1.0,
        clampedYawRad: 0,
        lateralTruckX: 0,
        pitchDeg: computePitchDeg(position, target),
      };
    }
    const zoomFactor = 0.72;
    const dist = 1.85 * zoomFactor;
    const targetY = 0.21;
    const elev = 0.25;
    const target = new THREE.Vector3(fanX * 0.78, targetY, fanZ * 0.78);
    const position = new THREE.Vector3(
      target.x + dist * Math.cos(elev) * Math.sin(safeAzim),
      targetY + dist * Math.sin(elev),
      target.z + dist * Math.cos(elev) * Math.cos(safeAzim),
    );
    return {
      preset: 'eyes_over_cards',
      viewportClass,
      fov: 29,
      position,
      target,
      viewOffsetPx: 0,
      zoomFactor,
      clampedYawRad: 0,
      lateralTruckX: 0,
      pitchDeg: computePitchDeg(position, target),
    };
  }

  if (params.preset === 'whip_pan_chain') {
    const compass = resolveWhipSeatCompass(params.focusSeatOrId, params.matchedAnchor);
    const base =
      params.basePose ?? solveCameraPose('L3', 'eye_level', false, params.width, params.height, false);
    const lateralTruckX =
      compass === 'west'
        ? -WHIP_PAN_MAX_LATERAL_TRUCK_M
        : compass === 'east'
          ? WHIP_PAN_MAX_LATERAL_TRUCK_M
          : 0.0;
    const maxYaw = compass === 'north' ? WHIP_PAN_MAX_YAW_NORTH_RAD : WHIP_PAN_MAX_YAW_SIDE_RAD;
    const rawYaw =
      typeof params.requestedYawRad === 'number' && Number.isFinite(params.requestedYawRad)
        ? params.requestedYawRad
        : compass === 'west'
          ? 0.19
          : compass === 'east'
            ? -0.19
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
      zoomFactor: 0.86,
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
): TableSceneVisualState {
  // Tasteful collector centerpiece on the open wide-desktop 3D venue table: 4 fanned Aces
  // cleanly clear of both the North rival's Paw Sandwich fan & the Collector Tuck Box at (0.21, 0.013, 0.05)!
  const aces: Array<{ card: Card; ox: number; oz: number; oy: number; ry: number }> = showCenterpieceCards
    ? [
        { card: { id: 'clubs-14', suit: 'clubs', rank: 14 }, ox: -0.13, oz: 0.065, oy: 0.0014, ry: 0.24 },
        { card: { id: 'diamonds-14', suit: 'diamonds', rank: 14 }, ox: -0.075, oz: 0.048, oy: 0.0030, ry: 0.09 },
        { card: { id: 'hearts-14', suit: 'hearts', rank: 14 }, ox: -0.02, oz: 0.048, oy: 0.0046, ry: -0.07 },
        { card: { id: 'spades-14', suit: 'spades', rank: 14 }, ox: 0.035, oz: 0.065, oy: 0.0062, ry: -0.22 },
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
  lastMoveAtMs?: number;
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
  private envRenderTarget!: THREE.WebGLRenderTarget;

  private hemiLight!: THREE.HemisphereLight;
  private keyDirLight!: THREE.DirectionalLight;
  private rimLight!: THREE.DirectionalLight;
  private tablePoolSpotLight!: THREE.SpotLight;
  private venueAccentLight!: THREE.PointLight;

  private loader!: GLTFLoader;
  private pbrLibrary!: SurfacePbrLibrary;
  private activePokerBlackjackMode: 'inactive' | 'poker' | 'blackjack' = 'inactive';
  private rifflePromptHideTimer: number | null = null;
  private atlasComposer!: CardAtlasComposer;
  private cardPool!: CardInstancedPool;
  private pokerBlackjackRig!: PokerBlackjackPropsRig;
  private worldController!: WorldTableStageController;
  private partnerManager!: LivingPartnerRigManager;
  private lobbyStage!: DiegeticLobbyStage;
  private governor!: QualityGovernor;

  // Broadcast TV Director Camera & Damped Atmosphere State (0 extra draw calls!)
  private directorApiCache: DirectorVisualApi | null = null;
  private directorShot: DirectorShotState = {
    activePreset: null,
    isDirectorOwned: false,
    focusSeatOrId: null,
    yawOffsetRad: 0,
    pitchOffsetRad: 0,
    zoomFactor: 1.0,
    fov: 45,
    holdUntilMs: 0,
  };
  private directorBlendMs = 420;
  private directorFovOverride: number | null = null;
  private directorHasCustomYaw = false;
  private directorHasCustomPitch = false;
  private directorHasCustomZoom = false;
  private tableCamActive = false;
  private tableCamLocked = false;
  private rivalTurnHandDipActive = false;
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
  private baseVenueLightIntensities = {
    hemi: 0.64,
    key: 2.25,
    rim: 0.96,
    pool: 1.06,
    poolAngle: 0.62,
  };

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
  private manualFocusSeat: SeatCompass | null = null;
  private activeFocusSeat: SeatCompass = 'south';
  private effectiveFocusYawRad = 0;
  private lastTurnIdentityKey = '';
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
    { pos: THREE.Vector3; rotY: number; isV3GripLocked?: boolean; fanWidthScale?: number }
  >();

  private stagedHandCard: StagedHandCardSelection | null = null;
  private lastStagedAtMs = 0;
  private hoveredHandCard: StagedHandCardSelection | null = null;
  private activeGesture: ActivePointerGesture | null = null;
  private activeDropElement: HTMLElement | null = null;

  private currentCamPos = new THREE.Vector3(0, 1.46, 1.24);
  private currentCamTarget = new THREE.Vector3(0, 0.02, -0.07);
  private currentCamFov = 40;
  private currentBaseCamPos = new THREE.Vector3(0, 1.46, 1.24);
  private currentBaseCamTarget = new THREE.Vector3(0, 0.02, -0.07);
  private desiredBaseCamPos = new THREE.Vector3(0, 1.46, 1.24);
  private desiredBaseCamTarget = new THREE.Vector3(0, 0.02, -0.07);
  private currentFocusTargetOffset = new THREE.Vector3(0, 0, 0);
  private desiredFocusTargetOffset = new THREE.Vector3(0, 0, 0);
  private currentTotalYawRad = 0;
  private desiredTotalYawRad = 0;
  private currentOrbitPitchRad = 0;
  private desiredOrbitPitchRad = 0;
  private currentZoomFactor = 1.0;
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
    this.currentOrbitPitchRad = 0;
    this.desiredOrbitPitchRad = 0;
    this.currentZoomFactor = 1.0;
    this.desiredZoomFactor = 1.0;
    this.currentCamPos.copy(this.desiredCamPose.position);
    this.currentCamTarget.copy(this.desiredCamPose.target);
    this.currentCamFov = this.desiredCamPose.fov;

    this.camera = new THREE.PerspectiveCamera(this.currentCamFov, width / height, 0.06, 40);
    this.camera.position.copy(this.currentCamPos);
    this.camera.lookAt(this.currentCamTarget);
    this.camera.updateMatrixWorld();

    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRenderTarget = this.pmremGenerator.fromScene(roomEnv, 0.04);
    roomEnv.dispose();
    this.scene.environment = this.envRenderTarget.texture;
    this.scene.environmentIntensity = 0.24;

    const world = getWorldDef(initialWorldId);
    const canonicalWorld = resolveWorldId(initialWorldId);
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
    this.ensurePartnerSyncRivalsHook();
    this.cardPool = new CardInstancedPool(this.scene, maxAniso);
    this.pokerBlackjackRig = new PokerBlackjackPropsRig(this.scene, this.loader, maxAniso);
    this.pokerBlackjackRig.setWorldId(canonicalWorld);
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
    });
    const initGov = this.governor.getSettings();
    this.governor.applyToRenderer(this.renderer, this.keyDirLight, this.scene);
    this.worldController.setParticleScale(initGov.particleScale);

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

  private applyVenueLighting(worldId: WorldId): void {
    const world = getWorldDef(worldId);
    const canonical = resolveWorldId(worldId);
    const rig = VENUE_LIGHT_RIGS[canonical];
    const isPark = canonical === 'park_bench';

    this.scene.background = new THREE.Color(isPark ? '#B5D6E6' : world.ambientGroundHex);
    this.scene.fog = isPark ? new THREE.Fog(0xd8cfb6, 7.5, 24.0) : null;
    this.hemiLight.color.set(world.ambientSkyHex);
    this.hemiLight.groundColor.set(world.ambientGroundHex);
    this.hemiLight.intensity = rig.hemiIntensity;

    this.keyDirLight.color.set(world.keyLightHex);
    this.keyDirLight.intensity = world.keyLightIntensity * 0.92;
    this.keyDirLight.position.set(...rig.keyPos);

    this.rimLight.color.set(world.accentLightHex);
    this.rimLight.intensity = rig.rimIntensity;
    this.rimLight.position.set(...rig.rimPos);

    const poolTint = new THREE.Color(isPark ? '#FFF1D4' : '#FFE5BC').lerp(
      new THREE.Color(world.keyLightHex),
      0.35,
    );
    this.tablePoolSpotLight.color.copy(poolTint);
    this.tablePoolSpotLight.intensity = rig.poolIntensity;
    if (isPark) {
      this.tablePoolSpotLight.position.set(0.0, 2.18, 0.44);
      this.tablePoolSpotLight.angle = 0.62;
    } else {
      this.tablePoolSpotLight.position.set(0.0, 2.30, -0.04);
      this.tablePoolSpotLight.angle = 0.48;
    }
    this.baseVenueLightIntensities = {
      hemi: rig.hemiIntensity,
      key: world.keyLightIntensity * 0.92,
      rim: rig.rimIntensity,
      pool: rig.poolIntensity,
      poolAngle: this.tablePoolSpotLight.angle,
    };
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
      this.partnerManager.setRivalThinkingFidget(lobbyRival.playerId, 0.35, false);
      this.clearPartnerCoasterBudgetSuppression();
    }

    const lobbyState = buildLobbyVenuePreviewState(
      canonicalWorld,
      canonicalDeck,
      isWideDesktop,
      lobbyRival,
    );
    this.lastLobbyVisualState = lobbyState;

    this.cardPool.setViewportAndFocus(w, h, false);
    this.cardPool.setRivalHandAnchors(this.rivalAnchors);
    if (this.partnerManager) {
      this.cardPool.setRivalFanModifiers(this.partnerManager.getLiveRivalFanModifiers());
      this.cardPool.setRivalFidgetStates(this.partnerManager.getLiveRivalFidgetStates());
    }
    this.cardPool.syncVisualState(lobbyState, this.camera);

    this.lobbyStage?.applyViewportMode?.(isPortrait);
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
    this.activeWorldId = options.worldId;
    this.activeDeckId = options.deckId;
    this.jumboIndex = options.jumboIndex;
    if (options.fourColorSuits !== undefined) {
      this.fourColorSuits = Boolean(options.fourColorSuits);
    }
    if (options.partnerPreviewId !== undefined) {
      this.lobbyPreviewMascotId = options.partnerPreviewId;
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
    const rivalCount = Math.max(1, Math.min(5, state.rivals.length)) as 1 | 2 | 3 | 4 | 5;
    const hasExplicitCompass = state.rivals.some((r) => Boolean(r.seatCompass ?? r.compass));
    const northSeatOccupied = hasExplicitCompass
      ? state.rivals.some((r) => (r.seatCompass ?? r.compass) === 'north')
      : state.rivals.length === 1 || state.rivals.length >= 3;
    const seatBackRivalCount = northSeatOccupied ? (state.rivals.length >= 3 ? Math.min(5, state.rivals.length) : 1) : 2;
    const w0 = Math.max(320, this.container.clientWidth || window.innerWidth);
    const h0 = Math.max(240, this.container.clientHeight || window.innerHeight);
    const isPortrait0 = w0 / h0 < 0.85;
    this.worldController.setActiveSeatCount(seatBackRivalCount);
    this.worldController.syncSeatBackVisibility(seatBackRivalCount, isPortrait0, false);

    const posesPromise = this.worldController.setWorld(canonicalWorld);
    void posesPromise.then((spec) => {
      if (this.disposed || this.isLobbyView) return;
      const w = Math.max(320, this.container.clientWidth || window.innerWidth);
      const h = Math.max(240, this.container.clientHeight || window.innerHeight);
      const isPortrait = w / h < 0.85;
      this.worldController.setActiveSeatCount(seatBackRivalCount);
      this.worldController.syncSeatBackVisibility(seatBackRivalCount, isPortrait, false);
      const seatPoses = this.worldController.getSeatsForViewport(spec, rivalCount, isPortrait);
      this.partnerManager.setVisible(true);
      this.rivalAnchors = this.partnerManager.syncRivals(
        state.rivals,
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
      this.worldController.setHideParkCornerProps(hasWestFar, hasEastFar);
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
    durationMs = 400,
  ): void {
    this.cardPool?.triggerTrickSweepToSeat(cardIds, seatDir, durationMs);
  }

  public triggerCardFlightSpec(spec: CardFlightSpec, durationScale = 1.0): void {
    this.cardPool?.triggerFlightSpec(spec, durationScale);
  }

  public triggerCardFlight(
    card: Card,
    faceUp: boolean,
    from: 'pond' | 'discard' | 'human' | { rivalId: string },
    to: 'pond' | 'discard' | 'human' | 'meld_left' | 'meld_right' | { rivalId: string },
    durationMs = 320,
  ): void {
    const resolveEndpoint = (ep: typeof from | typeof to): THREE.Vector3 => {
      if (ep === 'pond') return new THREE.Vector3(0, 0.03, -0.02);
      if (ep === 'discard') return new THREE.Vector3(0.072, 0.02, 0.0);
      if (ep === 'meld_left') return new THREE.Vector3(-0.14, 0.02, 0.21);
      if (ep === 'meld_right') return new THREE.Vector3(0.14, 0.02, 0.21);
      if (ep === 'human') return new THREE.Vector3(0, 0.25, 0.58);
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

  public syncPokerBlackjackVisuals(state: PokerBlackjackVisualState | null): void {
    if (this.disposed) return;
    const nextMode = state?.mode ?? 'inactive';
    const modeChanged = this.activePokerBlackjackMode !== nextMode;
    this.activePokerBlackjackMode = nextMode;
    let isPortraitViewport = false;
    if (this.container) {
      const cw = Math.max(320, this.container.clientWidth || window.innerWidth);
      const ch = Math.max(240, this.container.clientHeight || window.innerHeight);
      isPortraitViewport = cw / ch < 0.85;
      this.pokerBlackjackRig?.setPortraitScale(isPortraitViewport);
    }
    this.pokerBlackjackRig?.syncVisualState(state);
    this.cardPool?.syncPokerBlackjackVisuals(state);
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
    // Center-cupped North Poker hand posture + tucked Mobile Portrait Poker semicircle so Hank & Camille fit 100% unclipped in 390px!
    this.partnerManager?.setPokerNorthCupActive(state?.mode === 'poker');
    this.partnerManager?.setPortraitPokerSemicircle(Boolean(isPortraitViewport && state?.mode === 'poker'));
    if (state?.mode === 'blackjack' && state.blackjackShoe?.dealerPeekingHoleCard) {
      this.partnerManager?.triggerDirectorAction('north', 'poker_peek', 1100);
    }
    if (modeChanged) {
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
    const isEyesOverCardsPortrait =
      isPortrait &&
      this.directorShot.isDirectorOwned &&
      this.directorShot.activePreset === 'eyes_over_cards';
    const isDesktopDollyWithCenter =
      isDesktop &&
      (this.rivalTurnHandDipActive ||
        (this.directorShot.isDirectorOwned &&
          (this.directorShot.activePreset === 'eyes_over_cards' ||
            this.directorShot.activePreset === 'whip_pan_chain')));
    const dipPx = this.tableCamActive
      ? -180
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
    const isPortrait = w / h < 0.85;

    if (this.isLobbyView || this.tableLayoutMode === 'poker_6max') {
      this.partnerManager.setLobbyMode(this.isLobbyView);
      this.partnerManager.setDirectorSeatFilter({ isolate: null, hide: null });
      this.cardPool?.setDirectorHiddenRivalIds(new Set());
      return;
    }
    this.partnerManager.setLobbyMode(false);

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
      if (preset === 'eyes_over_cards') {
        // NEVER vanish North or side rivals on wide Landscape (844x390) or Desktop (1280x800) where their chairs remain in frame!
        // Only isolate single rival on narrow Portrait where non-focused chairs sit off-axis.
        if (isPortrait) {
          const iso: 'north' | 'west' | 'east' = resolvedCompass ?? 'north';
          this.partnerManager.setDirectorSeatFilter({ isolate: iso, hide: null });
        } else {
          this.partnerManager.setDirectorSeatFilter({ isolate: null, hide: null });
        }
      } else if (preset === 'whip_pan_chain') {
        if (isPortrait) {
          const hideSeat: 'west' | 'east' | null =
            resolvedCompass === 'west' ? 'east' : resolvedCompass === 'east' ? 'west' : null;
          this.partnerManager.setDirectorSeatFilter({ isolate: null, hide: hideSeat });
        } else {
          this.partnerManager.setDirectorSeatFilter({ isolate: null, hide: null });
        }
      } else if (preset === 'establishing' || preset === 'cold_open' || preset === 'table_cam' || preset === 'showdown_overhead') {
        this.partnerManager.setDirectorSeatFilter({ isolate: null, hide: null });
      } else if (isPortrait && (preset === 'close_up_rival' || preset === 'dramatic_low')) {
        this.partnerManager.setDirectorSeatFilter({ isolate: resolvedCompass, hide: null });
      } else {
        this.partnerManager.setDirectorSeatFilter({ isolate: null, hide: null });
      }
      this.cardPool?.setDirectorHiddenRivalIds(this.partnerManager.getDirectorHiddenRivalIds());
      return;
    }

    // Active TV Portrait Choreography (non-Director-owned gameplay turns):
    // - On tight Portrait Hero Table (human/north focus), cleanly hide off-axis West/East side busts so ZERO edge-sliced elbows/boots appear!
    // - On Portrait West/East active turn or Old Maid blind-donor pluck, isolate THAT side rival cleanly (ZERO stray opposite boot!)
    if (isPortrait && (this.lastVisualState?.rivals.length ?? 0) >= 2 && this.cameraMode === 'eye_level') {
      if (this.activeFocusSeat === 'west' || this.activeFocusSeat === 'east') {
        this.partnerManager.setDirectorSeatFilter({ isolate: this.activeFocusSeat, hide: null });
      } else {
        this.partnerManager.setDirectorSeatFilter({ isolate: 'north', hide: null });
      }
    } else {
      this.partnerManager.setDirectorSeatFilter({ isolate: null, hide: null });
    }
    this.cardPool?.setDirectorHiddenRivalIds(this.partnerManager.getDirectorHiddenRivalIds());
  }

  private syncOverheadPitchFeatherFromCamera(): void {
    // ONLY fade/flatten rivals on true steep overhead shots (> 58 deg: table_cam / showdown_overhead)!
    // NEVER vanish North during low/medium-angle macro_felt punch-ins where the empty North chair dominates the upper viewport!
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
    const feather =
      pitchDeg > OVERHEAD_PITCH_FEATHER_START_DEG
        ? THREE.MathUtils.clamp((pitchDeg - OVERHEAD_PITCH_FEATHER_START_DEG) / 10.0, 0, 1)
        : 0;
    this.partnerManager?.setOverheadPitchFeather(feather);
    this.cardPool?.setTableCamOverheadFlatten(feather);
  }

  private snapCurrentCameraToDesired(): void {
    this.currentBaseCamPos.copy(this.desiredBaseCamPos);
    this.currentBaseCamTarget.copy(this.desiredBaseCamTarget);
    this.currentFocusTargetOffset.copy(this.desiredFocusTargetOffset);
    this.currentTotalYawRad = this.desiredTotalYawRad;
    this.currentOrbitPitchRad = this.desiredOrbitPitchRad;
    this.currentZoomFactor = this.desiredZoomFactor;
    this.currentCamPos.copy(this.desiredCamPose.position);
    this.currentCamTarget.copy(this.desiredCamPose.target);
    this.currentCamFov = this.desiredCamPose.fov;
    if (this.camera) {
      this.camera.fov = this.currentCamFov;
      this.camera.position.copy(this.currentCamPos);
      this.camera.lookAt(this.currentCamTarget);
      this.camera.updateProjectionMatrix();
      this.camera.updateMatrixWorld(true);
    }
    this.syncOverheadPitchFeatherFromCamera();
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

  public triggerBystanderReaction(
    seatOrId: string,
    expr: DirectorExpressionKey,
    delayMs = 0,
    durationMs = 950,
  ): boolean {
    return this.partnerManager?.triggerBystanderReaction(seatOrId, expr, delayMs, durationMs) ?? false;
  }

  public triggerTabletopSlamImpulse(intensity01: number): void {
    this.worldController?.triggerTabletopSlamImpulse(intensity01);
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
    this.triggerRiffleShuffleCut(480);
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

  public setXRayTableSnapshot(snapshot: XRayTableSnapshot | null): void {
    this.cardPool?.setXRayTableSnapshot(snapshot);
  }

  private syncDirectorHumanHandVisibility(): void {
    const directorCloseUpHide =
      this.directorShot.isDirectorOwned &&
      (this.directorShot.activePreset === 'close_up_rival' ||
        this.directorShot.activePreset === 'macro_felt' ||
        (this.directorShot.activePreset === 'showdown_overhead' &&
          (this.lastVisualState?.phase === 'hand_over' ||
            this.lastVisualState?.phase === 'match_over')));
    const hideHand = !this.userHandVisible || directorCloseUpHide;
    this.cardPool?.setDirectorHideHumanHand(hideHand);
    if (typeof document !== 'undefined' && document.body) {
      document.body.classList.toggle('director-cinematic-closeup', directorCloseUpHide);
    }
  }

  private setDirectorShot(req: DirectorShotRequest): DirectorShotState {
    const extReq = req as DirectorShotRequest & { targetSeat?: string; focusSeat?: string };
    const aliasSeat = extReq.focusSeat ?? extReq.targetSeat;
    const norm = normalizeDirectorShotRequest(
      req.focusSeatOrId || !aliasSeat
        ? req
        : { ...req, focusSeatOrId: aliasSeat },
    );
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
    this.directorShot = {
      activePreset: norm.preset,
      isDirectorOwned: true,
      focusSeatOrId: norm.focusSeatOrId,
      yawOffsetRad: norm.yawOffsetRad,
      pitchOffsetRad: norm.pitchOffsetRad,
      zoomFactor: norm.zoomFactor,
      fov: norm.fov ?? this.currentCamFov,
      holdUntilMs: norm.holdMs > 0 ? performance.now() + norm.holdMs : 0,
    };
    this.updateDesiredCameraPose();
    this.lastProjectedRefScreen = [];
    if (norm.blendMs <= 0) {
      this.snapCurrentCameraToDesired();
    }
    this.syncForegroundHandDip();
    this.syncDirectorSeatIsolation();
    this.syncOverheadPitchFeatherFromCamera();
    this.syncDirectorHumanHandVisibility();
    this.directorShot.fov = this.desiredCamPose.fov;
    if (norm.blendMs <= 0 && !this.isLobbyView) {
      this.onCameraProjectionChangeCb?.();
    }
    return { ...this.directorShot };
  }

  private releaseDirectorCamera(blendMs = 420): void {
    this.directorBlendMs = Math.max(0, Math.min(3000, Math.round(Number.isFinite(blendMs) ? blendMs : 420)));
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
      yawOffsetRad: 0,
      pitchOffsetRad: 0,
      zoomFactor: 1.0,
      fov: this.currentCamFov,
      holdUntilMs: 0,
    };
    this.updateDesiredCameraPose();
    this.lastProjectedRefScreen = [];
    if (this.directorBlendMs <= 0) {
      this.snapCurrentCameraToDesired();
    }
    this.syncForegroundHandDip();
    this.syncDirectorSeatIsolation();
    this.syncOverheadPitchFeatherFromCamera();
    this.syncDirectorHumanHandVisibility();
    if (this.directorBlendMs <= 0 && !this.isLobbyView) {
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
    if (plan.cameraCue) {
      // Never allow a short timed beat (e.g. hand_showdown_start / match_win with holdMs > 0) to clobber & release
      // an active indefinite (holdUntilMs === 0) Table-Cam or Showdown-Overhead lock!
      const isIndefiniteOverheadLock =
        this.directorShot.isDirectorOwned &&
        this.directorShot.holdUntilMs === 0 &&
        (this.directorShot.activePreset === 'table_cam' ||
          this.directorShot.activePreset === 'showdown_overhead');
      if (!isIndefiniteOverheadLock || (plan.cameraCue.holdMs ?? 0) === 0) {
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
    };
    return this.directorApiCache;
  }

  public setLayoutMode(mode: LayoutMode): void {
    this.layoutMode = mode;
    this.updateDesiredCameraPose();
    if (this.lastVisualState && !this.isLobbyView) {
      this.syncVisualState(this.lastVisualState);
    }
  }

  public setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
    this.orbitYawRad = 0;
    this.orbitPitchRad = 0;
    this.cameraZoomFactor = 1.0;
    this.manualOrbitHoldUntilMs = 0;
    this.updateDesiredCameraPose();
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
    const order: CameraMode[] = ['eye_level', 'seated', 'topdown'];
    const next = order[(order.indexOf(this.cameraMode) + 1) % order.length];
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
      this.activePokerBlackjackMode = 'inactive';
      this.partnerManager?.setBlackjackDealerActive(false);
    } else {
      this.lastLobbyVisualState = null;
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
      this.cardPool?.setTableCamOverheadFlatten(0);
      this.cardPool?.setForegroundHandDipPx(0);
      this.cardPool?.setPileSplayInspect(null);
      this.cardPool?.setXRayTableSnapshot(null);
      this.userHandVisible = true;
      this.releaseDirectorCamera(0);
      this.resetAtmosphereMood();
      this.syncPokerBlackjackVisuals(null);
    }
    this.syncStageVisibility();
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
      this.currentBaseCamPos.copy(this.desiredBaseCamPos);
      this.currentBaseCamTarget.copy(this.desiredBaseCamTarget);
      this.currentFocusTargetOffset.copy(this.desiredFocusTargetOffset);
      this.currentTotalYawRad = this.desiredTotalYawRad;
      this.currentOrbitPitchRad = this.desiredOrbitPitchRad;
      this.currentZoomFactor = this.desiredZoomFactor;
      this.currentCamPos.copy(this.desiredCamPose.position);
      this.currentCamTarget.copy(this.desiredCamPose.target);
      this.currentCamFov = this.desiredCamPose.fov;
      this.camera.fov = this.currentCamFov;
      this.camera.position.copy(this.currentCamPos);
      this.camera.lookAt(this.currentCamTarget);
      this.camera.updateProjectionMatrix();
      this.camera.updateMatrixWorld(true);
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
    const seatScreenAnchors: PokerSeatScreenAnchor[] = [southPose, ...rivalPoses].map((pose) => ({
      compass: pose.compass6Max ?? 'north',
      seatPos: projectPoint(pose.seatPos),
      handAnchorPos: projectPoint(pose.handAnchorPos),
      betZonePos: projectPoint(pose.betZonePos ?? pose.handAnchorPos),
      stackPos: projectPoint(pose.stackPos ?? pose.forearmsPos),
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

    for (const obj of this.cardPool.getRaycastProxies()) {
      const cp = obj.userData.cardHitProxy as CardHitProxy | undefined;
      if (cp) projectObj(obj, cp.kind, cp.key);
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
    const out: SeatScreenProjection[] = [];
    const proj = new THREE.Vector3();
    const viewPos = new THREE.Vector3();

    for (const hb of boundsList) {
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const corner of hb.corners) {
        proj.copy(corner).project(this.camera);
        if (proj.z > 1) continue;
        const sx = rect.left + (proj.x * 0.5 + 0.5) * rect.width;
        const sy = rect.top + (-proj.y * 0.5 + 0.5) * rect.height;
        if (sx < minX) minX = sx;
        if (sx > maxX) maxX = sx;
        if (sy < minY) minY = sy;
        if (sy > maxY) maxY = sy;
      }
      if (!Number.isFinite(minX)) {
        proj.copy(hb.center).project(this.camera);
        const cx = rect.left + (proj.x * 0.5 + 0.5) * rect.width;
        const cy = rect.top + (-proj.y * 0.5 + 0.5) * rect.height;
        minX = cx - 24;
        maxX = cx + 24;
        minY = cy - 24;
        maxY = cy + 24;
      }
      viewPos.copy(hb.center).applyMatrix4(this.camera.matrixWorldInverse);
      proj.copy(hb.center).project(this.camera);
      const isBehindCam = viewPos.z >= -0.05 || proj.z > 1;
      const rawNdcX = isBehindCam ? (viewPos.x >= 0 ? 2.0 : -2.0) : proj.x;
      const rawAnchorX = rect.left + (rawNdcX * 0.5 + 0.5) * rect.width;
      let anchorX = rawAnchorX;
      const anchorY = rect.top + (-proj.y * 0.5 + 0.5) * rect.height;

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
      if (isNarrowPortrait) {
        const northFloorY = isWideEstablishing
          ? rect.top + Math.round(Math.min(162, rect.height * 0.195))
          : rect.top + 114;
        const sideBandY = rect.top + Math.round(Math.min(126, rect.height * 0.155));
        if (hb.compass === 'north') {
          // Sit North nameplate cleanly right ABOVE ears/crown (`minY >= 114px` so `idealY = minY - 48 >= 66px`, clearing top bar & never kicking below chin!)
          const headSpanY = Math.max(0, maxY - minY);
          minY = isWideEstablishing
            ? Math.max(northFloorY, Math.min(anchorY - 10, minY + headSpanY * 0.16))
            : Math.max(northFloorY, Math.min(minY, rect.top + 122));
          minX = rect.left + rect.width * 0.31;
          maxX = rect.left + rect.width * 0.69;
        } else {
          // Anchor West/East nameplates symmetrically right below top chrome & strictly above North's nameplate band
          // so ParlorTableChrome NEVER kicks Glimmer (A02) or Hank (A08) down onto the tabletop/lap!
          minY = Math.max(sideBandY - 8, Math.min(minY - 10, sideBandY));
          if (hb.compass === 'west') {
            anchorX = Math.max(rect.left + 14, Math.min(anchorX, rect.left + rect.width * 0.14));
            minX = Math.max(rect.left + 8, Math.min(minX, rect.left + rect.width * 0.06));
            maxX = Math.min(rect.left + rect.width * 0.30, Math.max(maxX, anchorX + 24));
          } else if (hb.compass === 'east') {
            // Keep East nameplate far clear of North's ears/tail feather while staying cleanly inside right margin!
            anchorX = Math.min(
              rect.right - 14,
              Math.max(anchorX, rect.left + rect.width * 0.865) + 3,
            );
            minX = Math.max(rect.left + rect.width * 0.70, minX + 3);
            maxX = Math.min(rect.right - 8, Math.max(maxX, anchorX));
          }
        }
      } else if (isShortLandscapeViewport) {
        // Short Mobile Landscape (844x390):
        // - North centers cleanly in the top sky row above Gus.
        // - West & East park cleanly in the open outer sky flanks (y = 52..88px, strictly below You/Parlor y<=46px,
        //   clear of Cleo/Glimmer faces & beaks, and 75px above the mid-right Table-Cam button!)
        if (hb.compass === 'west') {
          anchorX = isDollyShot ? Math.max(rect.left + 16, Math.min(rawAnchorX, rect.left + 180)) : rect.left + 96;
          minX = rect.left + 12;
          maxX = rect.left + 180;
          minY = rect.top + 100;
          maxY = rect.top + 140;
        } else if (hb.compass === 'east') {
          anchorX = isDollyShot ? Math.min(rect.right - 16, Math.max(rawAnchorX, rect.right - 180)) : rect.right - 92;
          minX = rect.right - 176;
          maxX = rect.right - 12;
          minY = rect.top + 100;
          maxY = rect.top + 140;
        }
      } else if (isDesktopViewport) {
        // Desktop 1280x800 centered nameplate anchoring:
        // - Keep West (Hector/Hank), North (Hank/Hector) & East (Beau) squarely centered over the TRUE visual center
        //   of their own heads (zero stale +-54px sconce shove over the pond water!).
        // - Floor West minY at rect.top + 92 so West seats cleanly below the top-left `You` pill directly over Hector's head!
        if (hb.compass === 'north') {
          anchorX = rawAnchorX;
          minY = Math.max(rect.top + 54, minY - 10);
        } else if (hb.compass === 'west') {
          anchorX = rawAnchorX;
          minY = Math.max(rect.top + 92, minY - 4);
        } else {
          anchorX = rawAnchorX;
          minY = Math.max(rect.top + 56, minY - 10);
        }
      }

      // Clean overhead Table-Cam & Showdown-Overhead label anchoring:
      // Park North's non-colliding head anchor right along the top table rim line (~0.145*H on Portrait) so ParlorTableChrome
      // places Hank cleanly ABOVE melds, stock, discard & rim stacks (y <= 0.14*H) and NEVER kicks it down onto the center felt!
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
            anchorX: hb.compass === 'west' ? rect.left - 80 : rect.right + 80,
            anchorY,
            isOffscreenLeft: hb.compass === 'west',
            isOffscreenRight: hb.compass === 'east',
          });
          continue;
        }
        const sideAnchorX =
          hb.compass === 'west' ? rect.left + 86 : rect.right - 86;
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
          anchorX: sideAnchorX,
          anchorY: sideTopY + 14,
          isOffscreenLeft: false,
          isOffscreenRight: false,
        });
        continue;
      }

      // Distinguish side rivals legitimately parked near the frame edge from rivals genuinely panned off-screen
      // by lateral dollies (eyes_over_cards / whip_pan_chain / close_up_rival) — pinning off-screen side rivals to the
      // outer screen edge so they NEVER drift inward over North's face or ear!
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

    // 2. Active Go Fish selected target (on Portrait when targetable)
    if (isPortrait && state.gameId === 'go_fish') {
      const targetIdx = state.rivals.findIndex(
        (r) => Boolean(r.isSelectedTarget && r.isTargetable),
      );
      if (targetIdx >= 0) {
        return this.resolveRivalCompass(state.rivals[targetIdx], targetIdx, total);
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
        this.lastVisualState &&
        this.lastVisualState.rivals.length >= 2,
    );
    const isShowdownOverhead =
      this.directorShot.isDirectorOwned && this.directorShot.activePreset === 'showdown_overhead';
    const effectiveCamMode: CameraMode = isShowdownOverhead
      ? 'eye_level'
      : this.directorShot.isDirectorOwned &&
          (this.directorShot.activePreset === 'seated' ||
            this.directorShot.activePreset === 'close_up_rival' ||
            this.directorShot.activePreset === 'dramatic_low')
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
        : this.manualFocusSeat ?? this.resolveAutoFocusSeat(this.lastVisualState, isPortrait);
    this.activeFocusSeat = focusSeat;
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
      activePreset === 'table_cam' ||
      activePreset === 'macro_felt' ||
      activePreset === 'whip_pan_chain' ||
      activePreset === 'cold_open';
    const isCompletedHandShowdown = Boolean(
      this.lastVisualState &&
        (this.lastVisualState.phase === 'hand_over' || this.lastVisualState.phase === 'match_over'),
    );
    let effectiveViewOffsetPx =
      isCloseUpRival || isShowdownOverhead ? 0 : basePose.viewOffsetPx;

    // Portrait Active Side-Rival TV Close-Up (auto-focus Old Maid blind-donor pluck, Go Fish target, or West/East CPU turn!)
    if (
      !this.directorShot.isDirectorOwned &&
      !this.manualFocusSeat &&
      isPortrait &&
      this.cameraMode === 'eye_level' &&
      (focusSeat === 'west' || focusSeat === 'east')
    ) {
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
      });
      basePose.position.copy(sideOptics.position);
      basePose.target.copy(sideOptics.target);
      targetOffsetVec.set(0, 0, 0);
      totalYawRad = this.orbitYawRad;
      effFov = sideOptics.fov;
      effectiveViewOffsetPx = sideOptics.viewOffsetPx;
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
      } else if (activePreset === 'eyes_over_cards' && anchors.length > 0) {
        matched = anchors.find((a) => a.compass === 'north') ?? anchors[0];
      }

      const optics = solveDirectorPresetOptics({
        preset: activePreset,
        width: w,
        height: h,
        worldId: this.activeWorldId,
        focusSeatOrId: this.directorShot.focusSeatOrId,
        matchedAnchor: matched,
        requestedYawRad: this.directorHasCustomYaw ? this.directorShot.yawOffsetRad : undefined,
        basePose,
      });

      if (activePreset === 'table_cam' && isPortrait && isCompletedHandShowdown) {
        // Decoupled Portrait Completed-Hand Showdown / X-Ray overhead pose (never inherits active-play chair-crop target.z=0.30!):
        // Frames ALL 10 North stacks + Stock/Discard + ALL 10 South stacks cleanly inside y = 135..410px strictly above
        // the bottom Hand Showdown / X-Ray dock with ZERO top cropping!
        basePose.position.set(0, 1.50, 0.50);
        basePose.target.set(0, 0.0, 0.02);
        targetOffsetVec.set(0, 0, 0);
        effectiveViewOffsetPx = Math.round(h * 0.165);
        effFov = this.directorFovOverride ?? 54;
      } else {
        basePose.position.copy(optics.position);
        basePose.target.copy(optics.target);
        targetOffsetVec.set(0, 0, 0);
        effectiveViewOffsetPx = optics.viewOffsetPx;
        effFov = this.directorFovOverride ?? optics.fov;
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
        // Portrait wide establishing breath: shows all 3 seated rivals & rotated chairs cleanly with ZERO wasted top sky!
        basePose.position.set(0, 1.30, 2.34);
        basePose.target.set(0, -0.25, -0.04);
        targetOffsetVec.set(0, 0, 0);
        effFov = this.directorFovOverride ?? 62;
        effectiveViewOffsetPx = 42;
      } else if (isCloseUpRival) {
        // Generous broadcast portrait framing so tall crests & ears (Beau, Camille, Hank, Shelldon, Bramwell)
        // sit cleanly inside the 8%..88% vertical band with zero top-edge clipping!
        totalZoom = Math.max(totalZoom, 0.78);
        effFov = this.directorFovOverride ?? (isPortrait ? 56 : 45);
      } else if (isShowdownOverhead) {
        if (isPortrait) {
          // Dedicated Portrait Showdown / X-Ray overhead boom (matched 1:1 with completed-hand table_cam):
          // Frames ALL 10 North stacks + Stock/Discard + ALL 10 South stacks cleanly inside y = 135..410px
          // strictly above the bottom Hand Showdown / X-Ray dock with ZERO top cropping!
          basePose.position.set(0, 1.50, 0.50);
          basePose.target.set(0, 0.0, 0.02);
          targetOffsetVec.set(0, 0, 0);
          totalPitchRad = 0;
          totalZoom = 1.0;
          effFov = this.directorFovOverride ?? 54;
          effectiveViewOffsetPx = Math.round(h * 0.165);
        } else {
          // Desktop/Landscape high-3/4 table angle (~42-46 deg pitch, centered at (0, 0.05, -0.12)):
          // keeps North rival's ENTIRE head, ears, crest & nameplate inside viewport with >= 28px headroom while showing full tabletop + riffle shuffle!
          totalPitchRad = THREE.MathUtils.clamp(totalPitchRad, 0.12, 0.21);
          totalZoom = Math.max(totalZoom, 1.12);
          targetOffsetVec.set(
            0.0 - basePose.target.x,
            0.05 - basePose.target.y,
            -0.12 - basePose.target.z,
          );
          if (this.directorFovOverride !== null) {
            effFov = this.directorFovOverride;
          }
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
      } else if (isCloseUpRival && anchors.length > 0) {
        matched = anchors.find((a) => a.compass === 'north') ?? anchors[0];
      }
      if (matched) {
        if (isCloseUpRival) {
          // Aim directly at rival face/head center (+0.17m raised target Y -> 0.28..0.36m across North/West/East seats!)
          const faceTargetY = THREE.MathUtils.clamp(
            (matched.eyeWorldPos[1] - 0.10) * 0.65 + 0.17,
            0.28,
            0.36,
          );
          targetOffsetVec.set(
            matched.eyeWorldPos[0] * (isPortrait && matched.compass !== 'north' ? 0.92 : 0.85) -
              basePose.target.x,
            faceTargetY - basePose.target.y,
            matched.eyeWorldPos[2] * 0.80 - basePose.target.z,
          );
        } else {
          targetOffsetVec.set(
            matched.eyeWorldPos[0] * 0.72 - basePose.target.x,
            (matched.eyeWorldPos[1] - 0.10) * 0.65 - basePose.target.y,
            matched.eyeWorldPos[2] * 0.62 - basePose.target.z,
          );
        }
        if (Math.abs(this.directorShot.yawOffsetRad) < 0.01) {
          totalYawRad =
            matched.compass === 'west' ? 0.24 : matched.compass === 'east' ? -0.24 : 0.0;
        }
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
    this.desiredCamPose = {
      fov: effFov,
      position: composed.position,
      target: composed.target,
      viewOffsetPx: effectiveViewOffsetPx,
    };

    this.camera.aspect = w / h;
    if (effectiveViewOffsetPx === 0) {
      this.camera.clearViewOffset();
    } else {
      this.camera.setViewOffset(w, h, 0, effectiveViewOffsetPx, w, h);
    }
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
    this.renderer.setSize(w, h, false);
    this.syncDirectorSeatIsolation();
  }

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

    // 3. Snap-recompute CameraPose + overhead pitch feather immediately within 1 frame (0ms stale offset) while preserving CardAtlasComposer slots!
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
  ): { clickKey: string; cardId: string; slotIndex: number } | null {
    const hit = this.pickSceneHit(clientX, clientY);
    if (hit?.cardProxy?.kind === 'hand_card' && hit.cardProxy.cardId) {
      return {
        clickKey: hit.cardProxy.key,
        cardId: hit.cardProxy.cardId,
        slotIndex: hit.cardProxy.slotIndex ?? 0,
      };
    }

    // Fallback to exact 2D screen bounds for smooth horizontal thumb-scrubbing across neighbor gaps
    const bounds = this.getHandCardScreenBounds();
    if (bounds.length === 0) return null;
    let bestIdx = -1;
    let bestDist = Infinity;
    for (let i = 0; i < bounds.length; i += 1) {
      const b = bounds[i];
      if (clientY < b.minY - 22 || clientY > b.maxY + 22) continue;
      if (clientX >= b.minX && clientX <= b.maxX) {
        bestIdx = i;
        bestDist = 0;
      } else {
        const d = Math.min(Math.abs(clientX - b.minX), Math.abs(clientX - b.maxX));
        if (d < 18 && d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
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
          this.renderer.domElement.style.cursor = 'grabbing';
        } else {
          return;
        }
      } else {
        return;
      }
    }

    if (g.mode === 'camera_orbit') {
      if (this.tableCamActive && this.tableCamLocked) {
        return;
      }
      if (this.directorShot.isDirectorOwned) {
        if (this.tableCamActive) {
          this.tableCamActive = false;
          this.tableCamLocked = false;
          this.setFeltTacticalBloom(false);
          this.syncForegroundHandDip();
        }
        this.directorShot.isDirectorOwned = false;
        this.directorShot.activePreset = null;
        this.directorShot.holdUntilMs = 0;
        this.directorFovOverride = null;
        this.syncDirectorHumanHandVisibility();
      }
      const vw = Math.max(360, this.container.clientWidth || window.innerWidth);
      const vh = Math.max(260, this.container.clientHeight || window.innerHeight);
      const nextYaw = (g.orbitStartYaw ?? 0) - (dx / vw) * 1.35;
      const nextPitch = (g.orbitStartPitch ?? 0) + (dy / vh) * 0.85;
      this.manualOrbitHoldUntilMs = performance.now() + 3000;
      this.setCameraOrbitAndZoom(nextYaw, nextPitch);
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
      const underFinger = this.findHandCardFromScreenPoint(e.clientX, e.clientY);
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
      this.manualOrbitHoldUntilMs = performance.now() + 3000;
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
          // Also check if dragged directly onto a 3D rival card fan or clickable table Trio/Layoff meld!
          const dropHit = this.pickSceneHit(e.clientX, e.clientY);
          if (
            dropHit?.cardProxy?.kind === 'rival_blind_slot' &&
            dropHit.cardProxy.rivalId &&
            this.lastVisualState?.gameId === 'go_fish'
          ) {
            this.callbacks.onHandCardDropOnRival?.(g.initialCardId, dropHit.cardProxy.rivalId);
          } else if (
            dropHit?.cardProxy?.kind === 'table_stack' &&
            (dropHit.cardProxy.key.startsWith('cap:') ||
              dropHit.cardProxy.key.startsWith('layoff:'))
          ) {
            this.callbacks.onTableStackClick?.(dropHit.cardProxy.key);
          } else {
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

    const cardHits = this.raycaster.intersectObjects(this.cardPool.getRaycastProxies(), false);
    if (cardHits.length > 0) {
      return { cardProxy: cardHits[0].object.userData.cardHitProxy as CardHitProxy };
    }

    const partnerHits = this.raycaster.intersectObjects(
      this.partnerManager.getRaycastProxies(),
      false,
    );
    if (partnerHits.length > 0) {
      const rid = partnerHits[0].object.userData.rivalSeatHitId as string | undefined;
      if (rid) return { rivalSeatId: rid };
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
    const cardFrames: THREE.Object3D[] = [];
    const handShadows: THREE.Object3D[] = [];
    const cookbooks: THREE.Object3D[] = [];
    const particles: THREE.Object3D[] = [];
    const waxSeals: THREE.Object3D[] = [];
    const brassClips: THREE.Object3D[] = [];
    const envelopeWaxes: THREE.Object3D[] = [];
    const cardShadowCasters: THREE.Object3D[] = [];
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
            if (nextInCardPool) {
              cardShadowCasters.push(obj);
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
            } else if (inst.isInstancedMesh && obj.renderOrder === 8) {
              cardFrames.push(obj);
            } else if (inst.isInstancedMesh && obj.renderOrder === 7) {
              handShadows.push(obj);
            } else if (inst.isInstancedMesh && inst.instanceMatrix.count === 24) {
              waxSeals.push(obj);
            } else if (inst.isInstancedMesh && inst.instanceMatrix.count === 36) {
              brassClips.push(obj);
            }
          } else if (nextInWorld && pts.isPoints) {
            particles.push(obj);
          }
        }
      }

      for (const child of obj.children) {
        visit(child, nextInPartner, nextInCardPool, nextInWorld);
      }
    };

    visit(this.scene, false, false, false);

    const MAX_PARK_BENCH_DRAWS = 19;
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

    // Priority order: cosmetic pollen particles -> extra turn coasters -> active frame -> hand shadow -> last coaster -> cookbook props -> seals/clips -> envelope decorative wax -> temporary card shadow pass (never hides PassEnvelope body/label!)
    shed(particles, 0);
    shed(coasters, 1);
    shed(cardFrames, 0);
    shed(handShadows, 0);
    shed(coasters, 0);
    shed(cookbooks, 0);
    shed(waxSeals, 0);
    shed(brassClips, 0);
    shed(envelopeWaxes, 0);
    for (let i = 0; i < cardShadowCasters.length && drawCount > MAX_PARK_BENCH_DRAWS; i += 1) {
      const target = cardShadowCasters[i];
      if (target.castShadow) {
        target.castShadow = false;
        target.userData.__budgetShadowSuppressed = true;
        this.budgetShadowDisabledObjs.add(target);
        drawCount -= 1;
      }
    }
  }

  private startRenderLoop(): void {
    const tick = (nowMs: number) => {
      if (this.disposed) return;
      this.rafId = requestAnimationFrame(tick);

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

      // Release timed Director camera hold cleanly once holdUntilMs expires
      if (
        this.directorShot.isDirectorOwned &&
        this.directorShot.holdUntilMs > 0 &&
        nowMs >= this.directorShot.holdUntilMs
      ) {
        this.releaseDirectorCamera(450);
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

      // Critically damp camera position, look-at target, and yaw (or step skippable 2.2s venue cold-open / 580ms Lobby->Match deal glide!)
      if (this.coldOpenState) {
        const { track, startedAtMs } = this.coldOpenState;
        const u = THREE.MathUtils.clamp((nowMs - startedAtMs) / Math.max(1, track.durationMs), 0, 1);
        const ease = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
        this.currentCamPos.lerpVectors(track.startPosition, track.endPosition, ease);
        this.currentCamTarget.lerpVectors(track.startTarget, track.endTarget, ease);
        this.currentCamFov = THREE.MathUtils.lerp(track.startFov, track.endFov, ease);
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
        this.currentBaseCamPos.copy(this.currentCamPos);
        this.currentBaseCamTarget.copy(this.currentCamTarget);
        this.desiredCamPose.position.copy(tx.endPos);
        this.desiredCamPose.target.copy(tx.endTarget);
        this.desiredCamPose.fov = tx.endFov;
        if (u >= 1) {
          this.finishLobbyDealTransition(tx);
        }
      } else {
        const camRate = this.directorShot.isDirectorOwned
          ? this.directorBlendMs <= 0
            ? 60
            : 2.3 / Math.max(0.08, this.directorBlendMs / 1000)
          : 5.5;
        const camLerp =
          this.directorShot.isDirectorOwned && this.directorBlendMs <= 0
            ? 1.0
            : 1 - Math.exp(-camRate * deltaSec);
        this.currentBaseCamPos.lerp(this.desiredBaseCamPos, camLerp);
        this.currentBaseCamTarget.lerp(this.desiredBaseCamTarget, camLerp);
        this.currentFocusTargetOffset.lerp(this.desiredFocusTargetOffset, camLerp);
        const orbitDynamicYaw =
          this.directorShot.isDirectorOwned && this.directorShot.activePreset === 'orbit'
            ? Math.sin(elapsedSec * 0.45) * 0.22
            : 0;
        this.currentTotalYawRad +=
          (this.desiredTotalYawRad + orbitDynamicYaw - this.currentTotalYawRad) * camLerp;
        this.currentOrbitPitchRad += (this.desiredOrbitPitchRad - this.currentOrbitPitchRad) * camLerp;
        this.currentZoomFactor += (this.desiredZoomFactor - this.currentZoomFactor) * camLerp;
        this.currentCamFov += (this.desiredCamPose.fov - this.currentCamFov) * camLerp;

        if (this.isLobbyView && this.tableLayoutMode === 'classic_4' && !this.hasCustomCameraOrbit()) {
          this.currentCamPos.lerp(this.desiredCamPose.position, camLerp);
          this.currentCamTarget.lerp(this.desiredCamPose.target, camLerp);
        } else {
          const composed = this.composeCameraPose(
            this.currentBaseCamPos,
            this.currentBaseCamTarget,
            this.currentFocusTargetOffset,
            this.currentTotalYawRad,
            this.currentOrbitPitchRad,
            this.currentZoomFactor,
          );
          this.currentCamPos.copy(composed.position);
          this.currentCamTarget.copy(composed.target);
        }
      }
      this.syncOverheadPitchFeatherFromCamera();
      const posDist = this.currentCamPos.distanceTo(this.desiredCamPose.position);
      const targetDist = this.currentCamTarget.distanceTo(this.desiredCamPose.target);

      if (
        this.isLobbyView &&
        this.tableLayoutMode === 'classic_4' &&
        !this.hasCustomCameraOrbit() &&
        !this.coldOpenState &&
        !this.lobbyDealTransition
      ) {
        // Gentle breathing parlor sway on the live 3D venue table
        const swayX = Math.sin(elapsedSec * 0.46) * 0.024;
        const swayY = Math.cos(elapsedSec * 0.34) * 0.010;
        this.camera.position.set(
          this.currentCamPos.x + swayX,
          this.currentCamPos.y + swayY,
          this.currentCamPos.z,
        );
      } else {
        // Keep camera & cards rock-steady on all worlds (zero motion nausea; Pullman rail rhythm breathes through lamp light pool + window parallax!)
        this.camera.position.copy(this.currentCamPos);
      }

      // Transient crisp broadcast camera micro-jolt on big slams (Q♠, War slam, Gin Knock)
      if (this.cameraMicroJolt) {
        const uJolt = (nowMs - this.cameraMicroJolt.startedAtMs) / this.cameraMicroJolt.durationMs;
        if (uJolt >= 1) {
          this.cameraMicroJolt = null;
        } else {
          const dist = Math.max(0.4, this.currentCamPos.distanceTo(this.currentCamTarget));
          const vh = Math.max(240, this.container.clientHeight || window.innerHeight);
          const worldPerPx =
            (2 * dist * Math.tan(THREE.MathUtils.degToRad(this.currentCamFov * 0.5))) / vh;
          const env = Math.pow(1 - uJolt, 1.8) * Math.sin(uJolt * Math.PI * 2.5);
          const joltM = this.cameraMicroJolt.amplitudePx * worldPerPx * env;
          this.camera.position.y -= joltM;
          this.camera.position.x += joltM * 0.25 * this.cameraMicroJolt.sign;
        }
      }
      this.camera.lookAt(this.currentCamTarget);
      if (Math.abs(this.camera.fov - this.currentCamFov) > 0.015) {
        this.camera.fov = this.currentCamFov;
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

      // Live venue atmospheric PointLight & Director Mood choreography (hearth fire flicker, candle breath, passing train lanterns, water caustics!)
      const activeCanonical = resolveWorldId(this.activeWorldId);
      const mood = this.currentAtmosphereMood;
      this.hemiLight.intensity =
        this.baseVenueLightIntensities.hemi * (1.0 - 0.32 * mood.tensionVignette);
      this.keyDirLight.intensity =
        this.baseVenueLightIntensities.key *
        THREE.MathUtils.lerp(1.0, mood.sunbeamWarmth, activeCanonical === 'park_bench' || activeCanonical === 'kitchen_morning' ? 0.55 : 0.22);
      this.tablePoolSpotLight.intensity =
        this.baseVenueLightIntensities.pool * mood.spotlightFocus;
      this.tablePoolSpotLight.angle =
        this.baseVenueLightIntensities.poolAngle *
        (1.0 - 0.16 * THREE.MathUtils.clamp(mood.spotlightFocus - 1.0, 0, 1));

      if (activeCanonical === 'conservatory_hearth') {
        const flicker =
          0.55 + 0.25 * Math.sin(elapsedSec * 8.1) + 0.20 * Math.cos(elapsedSec * 13.4 + 0.8);
        this.venueAccentLight.color.set('#FF8B36');
        this.venueAccentLight.position.set(-1.22, 0.54 + Math.sin(elapsedSec * 6.0) * 0.03, -0.48);
        this.venueAccentLight.intensity = (0.48 + flicker * 0.46) * mood.hearthFlare;
      } else if (activeCanonical === 'velvet_club') {
        const candle = 0.5 + 0.3 * Math.sin(elapsedSec * 6.6) + 0.2 * Math.cos(elapsedSec * 11.2);
        this.venueAccentLight.color.set('#FFB858');
        this.venueAccentLight.position.set(-0.38, 0.24, -0.22);
        this.venueAccentLight.intensity = (0.32 + candle * 0.24) * mood.hearthFlare;
      } else if (activeCanonical === 'pullman_express') {
        // Gentle rail-car micro-sway in the overhead table-lamp pool & brass corner lamp (camera & cards stay rock-steady!)
        const swayX = Math.sin(elapsedSec * 1.65) * 0.055;
        const swayZ = Math.cos(elapsedSec * 3.3) * 0.026;
        this.tablePoolSpotLight.position.set(swayX, 2.30, -0.04 + swayZ);
        const passSweep = Math.pow(Math.max(0, Math.sin(elapsedSec * 0.55)), 6.0);
        this.venueAccentLight.color.set(passSweep > 0.15 ? '#FFD48C' : '#FFAD56');
        this.venueAccentLight.position.set(0.42 + swayX * 0.35, 0.34, -0.26 - passSweep * 0.32);
        this.venueAccentLight.intensity = (0.34 + passSweep * 0.52) * mood.spotlightFocus;
      } else if (activeCanonical === 'aquarium_slate') {
        const wave = 0.5 + 0.5 * Math.sin(elapsedSec * 1.45) * 0.65 + 0.35 * Math.cos(elapsedSec * 2.15 + 0.7);
        this.venueAccentLight.color.set('#45DDF5');
        this.venueAccentLight.position.set(Math.sin(elapsedSec * 0.65) * 0.55, 1.15, -0.85);
        this.venueAccentLight.intensity = (0.38 + wave * 0.20) * mood.causticPulse;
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

      const hasLivingRivalCards = Boolean(
        this.lastVisualState?.rivals.some(
          (r) =>
            r.handCount > 0 ||
            r.isActiveTurn ||
            (r.decisionPosture !== undefined && r.decisionPosture !== 'idle'),
        ),
      );
      if (
        !this.isLobbyView &&
        (posDist > 0.002 ||
          this.cardPool.hasActiveFlights() ||
          hasLivingRivalCards ||
          this.partnerManager.hasActiveActionBurst() ||
          this.coldOpenState !== null ||
          this.cameraMicroJolt !== null) &&
        this.lastVisualState
      ) {
        this.cardPool.setRivalFanModifiers(this.partnerManager.getLiveRivalFanModifiers());
        this.cardPool.setRivalFidgetStates(this.partnerManager.getLiveRivalFidgetStates());
        this.cardPool.syncVisualState(this.lastVisualState, this.camera);
      }

      this.worldController.update(elapsedSec, deltaSec);
      this.pokerBlackjackRig.update(elapsedSec, deltaSec);
      if (this.isLobbyView) {
        if (this.lastLobbyVisualState && this.cardPool && this.camera) {
          this.cardPool.setRivalFanModifiers(this.partnerManager.getLiveRivalFanModifiers());
          this.cardPool.setRivalFidgetStates(this.partnerManager.getLiveRivalFidgetStates());
          this.cardPool.syncVisualState(this.lastLobbyVisualState, this.camera);
        }
        this.lobbyStage?.update?.(deltaSec);
        this.partnerManager.update(elapsedSec, deltaSec, this.camera.position);
        this.cardPool.tickFlights();
      } else {
        this.partnerManager.update(elapsedSec, deltaSec, this.camera.position);
        this.cardPool.tickFlights();
      }

      this.enforceParkBenchDrawBudget();
      this.renderer.render(this.scene, this.camera);

      // Publish live GPU telemetry right after render (before next render resets renderer.info.render)
      const info = this.renderer.info;
      this.lastRenderDrawCalls = info.render.calls;
      this.lastRenderTriangles = info.render.triangles;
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
        drawCalls: info.render.calls,
        triangles: info.render.triangles,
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
    this.envRenderTarget?.dispose();
    this.pmremGenerator?.dispose();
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
