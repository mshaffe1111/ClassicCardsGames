import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { getWorldDef, resolveDeckId, resolveWorldId } from '../core/catalog';
import type {
  CameraMode,
  CanonicalDeckId,
  CanonicalWorldId,
  Card,
  DeckId,
  GameId,
  LayoutMode,
  MascotId,
  QualityTier,
  Rank,
  Suit,
  WorldId,
} from '../core/types';
import type {
  CardFlightSpec,
  PartnerDecisionPosture,
  SeatCompass,
  TableSceneVisualState,
  VisualHandCard,
  VisualRivalSeat,
} from '../games/adapter';
import { CardAtlasComposer } from './cards/CardAtlasComposer';
import {
  CardInstancedPool,
  type CardHitProxy,
  type HandCardScreenBound,
  type SeatCompassDirection,
  type TableStackScreenBound,
} from './cards/CardInstancedPool';
import { DiegeticLobbyStage, type LobbyHitAction, type LobbyUtilityId } from './lobby/DiegeticLobbyStage';
import { LivingPartnerRigManager } from './partners/LivingPartnerRig';
import { QualityGovernor } from './QualityGovernor';
import { SurfacePbrLibrary } from './tables/SurfacePbrFactory';
import {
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
    keyPos: [1.15, 2.65, 0.85],
    rimPos: [-1.75, 1.65, -2.10],
    rimIntensity: 0.52,
    hemiIntensity: 0.44,
    poolIntensity: 1.05,
  },
  kitchen_morning: {
    keyPos: [-1.35, 2.38, 0.72],
    rimPos: [1.65, 1.55, -1.95],
    rimIntensity: 0.48,
    hemiIntensity: 0.45,
    poolIntensity: 1.12,
  },
  aquarium_slate: {
    keyPos: [0.48, 2.78, 0.58],
    rimPos: [-1.62, 1.85, -2.25],
    rimIntensity: 0.62,
    hemiIntensity: 0.38,
    poolIntensity: 1.24,
  },
  conservatory_hearth: {
    keyPos: [1.38, 2.28, 0.64],
    rimPos: [-1.85, 1.72, -1.92],
    rimIntensity: 0.54,
    hemiIntensity: 0.42,
    poolIntensity: 1.16,
  },
  pullman_express: {
    keyPos: [0.96, 2.22, 0.68],
    rimPos: [-1.70, 1.52, -2.06],
    rimIntensity: 0.50,
    hemiIntensity: 0.36,
    poolIntensity: 1.22,
  },
  velvet_club: {
    keyPos: [0.64, 2.70, 0.64],
    rimPos: [-1.68, 1.60, -2.15],
    rimIntensity: 0.52,
    hemiIntensity: 0.38,
    poolIntensity: 1.26,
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
): CameraPose {
  const safeH = Math.max(1, height);
  const aspect = width / safeH;
  const isPortrait = aspect < 0.85;
  const isMobileLandscape = aspect > 1.65 && safeH < 520;
  const isWideDesktop = width >= 960 && safeH >= 540;

  if (isLobby) {
    if (isPortrait) {
      return {
        fov: 49,
        position: new THREE.Vector3(0, 1.44, 1.42),
        target: new THREE.Vector3(0, -0.02, -0.04),
        viewOffsetPx: 0,
      };
    }
    if (isMobileLandscape) {
      return {
        fov: 41,
        position: new THREE.Vector3(-0.10, 1.32, 1.38),
        target: new THREE.Vector3(-0.08, 0.02, -0.05),
        viewOffsetPx: 0,
      };
    }
    // Wide Desktop: frame the live 3D venue table & collector deck spread cleanly in the open right ~65% stage (clearing left game blades)!
    const xShift = isWideDesktop ? -0.43 : 0;
    return {
      fov: 40,
      position: new THREE.Vector3(xShift, 1.34, 1.38),
      target: new THREE.Vector3(xShift * 0.92, 0.03, -0.06),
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

  // Default 'eye_level' (Parlor View)
  if (isPortrait) {
    return {
      fov: 59,
      position: new THREE.Vector3(0, 1.40, 1.90),
      target: new THREE.Vector3(0, 0.02, -0.04),
      viewOffsetPx: 54,
    };
  }
  if (isMobileLandscape) {
    return {
      fov: 45,
      position: new THREE.Vector3(0, 0.98, 1.36),
      target: new THREE.Vector3(0, 0.04, -0.04),
      viewOffsetPx: 38,
    };
  }
  return {
    fov: 45,
    position: new THREE.Vector3(0, 1.02, 1.36),
    target: new THREE.Vector3(0, 0.04, -0.04),
    viewOffsetPx: 44,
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

function buildLobbyVenuePreviewState(
  worldId: CanonicalWorldId,
  deckId: CanonicalDeckId,
  showCenterpieceCards = true,
): TableSceneVisualState {
  // Tasteful collector centerpiece on the open wide-desktop 3D venue table: neat stock stack + 4 fanned Aces!
  const aces: Array<{ card: Card; ox: number; oz: number; oy: number; ry: number }> = showCenterpieceCards
    ? [
        { card: { id: 'clubs-14', suit: 'clubs', rank: 14 }, ox: 0.02, oz: 0.04, oy: 0.0014, ry: 0.24 },
        { card: { id: 'diamonds-14', suit: 'diamonds', rank: 14 }, ox: 0.09, oz: 0.02, oy: 0.0030, ry: 0.09 },
        { card: { id: 'hearts-14', suit: 'hearts', rank: 14 }, ox: 0.16, oz: 0.02, oy: 0.0046, ry: -0.07 },
        { card: { id: 'spades-14', suit: 'spades', rank: 14 }, ox: 0.23, oz: 0.04, oy: 0.0062, ry: -0.22 },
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
      visible: showCenterpieceCards,
      count: showCenterpieceCards ? 14 : 0,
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
    rivals: [],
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
  private atlasComposer!: CardAtlasComposer;
  private cardPool!: CardInstancedPool;
  private worldController!: WorldTableStageController;
  private partnerManager!: LivingPartnerRigManager;
  private lobbyStage!: DiegeticLobbyStage;
  private governor!: QualityGovernor;

  private activeWorldId: WorldId = 'park_bench';
  private activeDeckId: DeckId = 'hoyle_heritage';
  private jumboIndex = true;
  private customBackUrl?: string;
  private equippedTrimId?: string;

  private layoutMode: LayoutMode = 'L3';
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
  private handFocusLatched = false;
  private themeSeq = 0;
  private lastVisualState: TableSceneVisualState | null = null;
  private rivalAnchors = new Map<string, { pos: THREE.Vector3; rotY: number }>();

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

    this.camera = new THREE.PerspectiveCamera(this.currentCamFov, width / height, 0.06, 22);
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
    this.scene.background = new THREE.Color(world.ambientGroundHex);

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
    this.keyDirLight.shadow.bias = -0.0005;
    this.keyDirLight.shadow.normalBias = 0.012;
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
    this.cardPool = new CardInstancedPool(this.scene, maxAniso);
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
    this.clockStartMs = performance.now();
    this.lastFrameMs = this.clockStartMs;
    this.startRenderLoop();
  }

  private applyVenueLighting(worldId: WorldId): void {
    const world = getWorldDef(worldId);
    const canonical = resolveWorldId(worldId);
    const rig = VENUE_LIGHT_RIGS[canonical];

    this.scene.background = new THREE.Color(world.ambientGroundHex);
    this.hemiLight.color.set(world.ambientSkyHex);
    this.hemiLight.groundColor.set(world.ambientGroundHex);
    this.hemiLight.intensity = rig.hemiIntensity;

    this.keyDirLight.color.set(world.keyLightHex);
    this.keyDirLight.intensity = world.keyLightIntensity * 0.92;
    this.keyDirLight.position.set(...rig.keyPos);

    this.rimLight.color.set(world.accentLightHex);
    this.rimLight.intensity = rig.rimIntensity;
    this.rimLight.position.set(...rig.rimPos);

    const poolTint = new THREE.Color('#FFE5BC').lerp(new THREE.Color(world.keyLightHex), 0.35);
    this.tablePoolSpotLight.color.copy(poolTint);
    this.tablePoolSpotLight.intensity = rig.poolIntensity;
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

    // [V3] Always hide indoor chair backrests while Start Screen hub is active
    this.worldController.syncSeatBackVisibility(0, isPortrait, true);
    this.worldController.updatePebbleControl(false, '');
    this.hideRetiredDiegeticTableProps(true);

    this.cardPool.setViewportAndFocus(w, h, false);
    this.cardPool.syncVisualState(
      buildLobbyVenuePreviewState(canonicalWorld, canonicalDeck, isWideDesktop),
      this.camera,
    );
  }

  public async applyTheme(options: {
    worldId: WorldId;
    deckId: DeckId;
    jumboIndex: boolean;
    partnerPreviewId?: MascotId;
    customBackDataUrl?: string;
    equippedTrimId?: string;
  }): Promise<void> {
    if (this.disposed) return;
    const seq = ++this.themeSeq;
    this.activeWorldId = options.worldId;
    this.activeDeckId = options.deckId;
    this.jumboIndex = options.jumboIndex;
    if (options.customBackDataUrl !== undefined) this.customBackUrl = options.customBackDataUrl;
    if (options.equippedTrimId !== undefined) this.equippedTrimId = options.equippedTrimId;

    this.applyVenueLighting(options.worldId);

    const [atlasTex] = await Promise.all([
      this.atlasComposer.ensureDeckAtlas(options.deckId, {
        jumboIndex: this.jumboIndex,
        qualityTier: this.governor.getEffectiveTier(),
        customBackDataUrl: this.customBackUrl,
        equippedTrimId: this.equippedTrimId,
      }),
      this.worldController.setWorld(options.worldId),
    ]);

    if (this.disposed || seq !== this.themeSeq) return;
    this.cardPool.setAtlasTexture(atlasTex, this.atlasComposer);
    this.hideRetiredDiegeticTableProps(this.isLobbyView);

    if (this.isLobbyView) {
      this.syncStageVisibility();
    } else if (this.lastVisualState) {
      this.syncVisualState(this.lastVisualState);
    }
  }

  private syncStageVisibility(): void {
    if (!this.container) return;

    // Retire tilted 3D lobby plaques & floating 2.5D animal cutouts permanently:
    // StartScreenHub renders upright fine-press blades directly over the live active 3D venue table!
    this.lobbyStage.setVisible(false);
    this.partnerManager.setVisible(!this.isLobbyView);

    this.worldController.setTableVisible(true);
    this.worldController.setFloorWorldOverride(null);
    this.worldController.setBackdropOverride(getWorldDef(this.activeWorldId).backdropPath);
    this.cardPool.setVisible(true);

    this.updateDesiredCameraPose();
    if (this.isLobbyView) {
      this.syncLobbyPreviewCards();
    } else {
      this.hideRetiredDiegeticTableProps(false);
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
    const rivalCount = Math.max(1, Math.min(3, state.rivals.length)) as 1 | 2 | 3;
    const hasExplicitCompass = state.rivals.some((r) => Boolean(r.seatCompass ?? r.compass));
    const northSeatOccupied = hasExplicitCompass
      ? state.rivals.some((r) => (r.seatCompass ?? r.compass) === 'north')
      : state.rivals.length === 1 || state.rivals.length >= 3;
    const seatBackRivalCount = northSeatOccupied ? (state.rivals.length >= 3 ? 3 : 1) : 2;
    const w0 = Math.max(320, this.container.clientWidth || window.innerWidth);
    const h0 = Math.max(240, this.container.clientHeight || window.innerHeight);
    const isPortrait0 = w0 / h0 < 0.85;
    this.worldController.syncSeatBackVisibility(seatBackRivalCount, isPortrait0, false);

    const posesPromise = this.worldController.setWorld(canonicalWorld);
    void posesPromise.then((spec) => {
      if (this.disposed || this.isLobbyView) return;
      const w = Math.max(320, this.container.clientWidth || window.innerWidth);
      const h = Math.max(240, this.container.clientHeight || window.innerHeight);
      const isPortrait = w / h < 0.85;
      this.worldController.syncSeatBackVisibility(seatBackRivalCount, isPortrait, false);
      const seatPoses = this.worldController.getSeatsForViewport(spec, rivalCount, isPortrait);
      this.partnerManager.setVisible(true);
      this.rivalAnchors = this.partnerManager.syncRivals(
        state.rivals,
        seatPoses,
        canonicalWorld,
        isPortrait,
      );
      this.cardPool.setRivalHandAnchors(this.rivalAnchors);
      this.worldController.updatePebbleControl(
        state.pond.visible && state.gameId !== 'classic_war',
        state.pond.pebbleLabel,
      );
      this.worldController.updateCoinControl({ ...state.coin, visible: false });
      this.hideRetiredDiegeticTableProps(false);

      const shouldFocus =
        this.layoutMode === 'L3' && (this.handFocusLatched || state.isHandFocusReady);
      this.cardPool.setViewportAndFocus(w, h, shouldFocus);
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
    );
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
    this.isLobbyView = isLobby;
    this.handFocusLatched = false;
    this.stagedHandCard = null;
    this.setHoveredHandCard(null);
    this.cancelActiveGesture();
    if (isLobby) {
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
    }
    this.syncStageVisibility();
  }

  public async triggerLobbyDealFlight(_gameId: GameId = 'go_fish'): Promise<void> {
    // 1-tap instant deal: camera glides smoothly over 380ms directly onto the live seated venue table with zero black cut!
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

    const boundsList = this.partnerManager.getPartnerHeadWorldBounds();
    const out: SeatScreenProjection[] = [];
    const proj = new THREE.Vector3();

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
      proj.copy(hb.center).project(this.camera);
      const anchorX = rect.left + (proj.x * 0.5 + 0.5) * rect.width;
      const anchorY = rect.top + (-proj.y * 0.5 + 0.5) * rect.height;

      const isOffscreenLeft = minX < rect.left + 8 || anchorX < rect.left + 32;
      const isOffscreenRight = maxX > rect.right - 8 || anchorX > rect.right - 32;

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

    const basePose = solveCameraPose(
      this.layoutMode,
      this.cameraMode,
      shouldFocus,
      w,
      h,
      this.isLobbyView,
    );

    if (this.isLobbyView) {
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
      this.manualFocusSeat ?? this.resolveAutoFocusSeat(this.lastVisualState, isPortrait);
    this.activeFocusSeat = focusSeat;
    const focusOffset = getDynamicFocusOffset(focusSeat, isPortrait);
    const totalYawRad = focusOffset.yawRad + this.orbitYawRad;
    this.effectiveFocusYawRad = totalYawRad;

    this.desiredBaseCamPos.copy(basePose.position);
    this.desiredBaseCamTarget.copy(basePose.target);
    this.desiredFocusTargetOffset.copy(focusOffset.targetOffset);
    this.desiredTotalYawRad = totalYawRad;
    this.desiredOrbitPitchRad = this.orbitPitchRad;
    this.desiredZoomFactor = this.cameraZoomFactor;

    const composed = this.composeCameraPose(
      this.desiredBaseCamPos,
      this.desiredBaseCamTarget,
      this.desiredFocusTargetOffset,
      this.desiredTotalYawRad,
      this.desiredOrbitPitchRad,
      this.desiredZoomFactor,
    );
    this.desiredCamPose = {
      fov: basePose.fov,
      position: composed.position,
      target: composed.target,
      viewOffsetPx: basePose.viewOffsetPx,
    };

    this.camera.aspect = w / h;
    this.camera.setViewOffset(w, h, 0, basePose.viewOffsetPx, w, h);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
    this.renderer.setSize(w, h, false);
  }

  private readonly onWindowResize = (): void => {
    this.lastProjectedRefScreen = [];
    this.syncStageVisibility();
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

  private readonly onPointerDown = (e: PointerEvent): void => {
    if (this.disposed || this.isLobbyView) return;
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
    if (this.disposed || this.isLobbyView) return;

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
    if (this.disposed || this.isLobbyView) return;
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

      // Critically damp camera position, look-at target, and yaw (~400ms settle via 1 - exp(-5.5 * dt))
      const camLerp = 1 - Math.exp(-5.5 * deltaSec);
      this.currentBaseCamPos.lerp(this.desiredBaseCamPos, camLerp);
      this.currentBaseCamTarget.lerp(this.desiredBaseCamTarget, camLerp);
      this.currentFocusTargetOffset.lerp(this.desiredFocusTargetOffset, camLerp);
      this.currentTotalYawRad += (this.desiredTotalYawRad - this.currentTotalYawRad) * camLerp;
      this.currentOrbitPitchRad += (this.desiredOrbitPitchRad - this.currentOrbitPitchRad) * camLerp;
      this.currentZoomFactor += (this.desiredZoomFactor - this.currentZoomFactor) * camLerp;
      this.currentCamFov += (this.desiredCamPose.fov - this.currentCamFov) * camLerp;

      if (this.isLobbyView) {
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
      const posDist = this.currentCamPos.distanceTo(this.desiredCamPose.position);
      const targetDist = this.currentCamTarget.distanceTo(this.desiredCamPose.target);

      if (this.isLobbyView) {
        // Gentle breathing parlor sway on the live 3D venue table
        const swayX = Math.sin(elapsedSec * 0.46) * 0.024;
        const swayY = Math.cos(elapsedSec * 0.34) * 0.010;
        this.camera.position.set(
          this.currentCamPos.x + swayX,
          this.currentCamPos.y + swayY,
          this.currentCamPos.z,
        );
      } else {
        // Gentle Pullman sleeper-car rhythmic micro-sway when seated on the night train
        const canonicalNow = resolveWorldId(this.activeWorldId);
        const railSwayX =
          canonicalNow === 'pullman_express' ? Math.sin(elapsedSec * 1.9) * 0.0022 : 0;
        const railSwayY =
          canonicalNow === 'pullman_express' ? Math.cos(elapsedSec * 3.8) * 0.0011 : 0;
        this.camera.position.set(
          this.currentCamPos.x + railSwayX,
          this.currentCamPos.y + railSwayY,
          this.currentCamPos.z,
        );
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

      // Live venue atmospheric PointLight choreography (hearth fire flicker, candle breath, passing train lanterns, water caustics!)
      const activeCanonical = resolveWorldId(this.activeWorldId);
      if (activeCanonical === 'conservatory_hearth') {
        const flicker =
          0.55 + 0.25 * Math.sin(elapsedSec * 8.1) + 0.20 * Math.cos(elapsedSec * 13.4 + 0.8);
        this.venueAccentLight.color.set('#FF8B36');
        this.venueAccentLight.position.set(-1.18, 0.56 + Math.sin(elapsedSec * 6.0) * 0.03, -0.46);
        this.venueAccentLight.intensity = 0.42 + flicker * 0.46;
      } else if (activeCanonical === 'velvet_club') {
        const candle = 0.5 + 0.3 * Math.sin(elapsedSec * 6.6) + 0.2 * Math.cos(elapsedSec * 11.2);
        this.venueAccentLight.color.set('#FFB654');
        this.venueAccentLight.position.set(-0.62, 0.44, -0.32);
        this.venueAccentLight.intensity = 0.28 + candle * 0.26;
      } else if (activeCanonical === 'pullman_express') {
        const passSweep = Math.pow(Math.max(0, Math.sin(elapsedSec * 0.55)), 6.0);
        this.venueAccentLight.color.set(passSweep > 0.15 ? '#FFD28A' : '#FFA954');
        this.venueAccentLight.position.set(0.85, 0.68, -0.35 - passSweep * 0.4);
        this.venueAccentLight.intensity = 0.26 + passSweep * 0.58;
      } else if (activeCanonical === 'aquarium_slate') {
        const wave = 0.5 + 0.5 * Math.sin(elapsedSec * 1.65);
        this.venueAccentLight.color.set('#4CE2F7');
        this.venueAccentLight.position.set(Math.sin(elapsedSec * 0.7) * 0.45, 1.05, -0.52);
        this.venueAccentLight.intensity = 0.30 + wave * 0.26;
      } else {
        const sunBreath = 0.5 + 0.5 * Math.sin(elapsedSec * 0.85);
        this.venueAccentLight.color.set('#FFE6B0');
        this.venueAccentLight.position.set(
          activeCanonical === 'kitchen_morning' ? -1.05 : 0.95,
          0.95,
          -0.38,
        );
        this.venueAccentLight.intensity = 0.20 + sunBreath * 0.16;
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
        (posDist > 0.002 || this.cardPool.hasActiveFlights() || hasLivingRivalCards) &&
        this.lastVisualState
      ) {
        this.cardPool.syncVisualState(this.lastVisualState, this.camera);
      }

      this.worldController.update(elapsedSec, deltaSec);
      if (!this.isLobbyView) {
        this.partnerManager.update(elapsedSec, deltaSec, this.camera.position);
        this.cardPool.tickFlights();
      }

      this.renderer.render(this.scene, this.camera);

      // Publish live GPU telemetry
      const info = this.renderer.info;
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
    this.cancelActiveGesture();

    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }

    const dom = this.renderer?.domElement;
    if (dom) {
      dom.removeEventListener('pointerdown', this.onPointerDown);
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
    this.worldController?.dispose();
    this.pbrLibrary?.dispose();
    this.partnerManager?.dispose();
    this.cardPool?.dispose();
    this.atlasComposer?.dispose();
    this.envRenderTarget?.dispose();
    this.pmremGenerator?.dispose();
    this.renderer?.dispose();
  }
}

export function createTableStage(): TableStage {
  return new ParlorTableStage();
}
