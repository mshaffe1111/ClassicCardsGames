import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { getWorldDef, resolveWorldId } from '../core/catalog';
import type {
  CameraMode,
  Card,
  DeckId,
  GameId,
  LayoutMode,
  MascotId,
  QualityTier,
  Suit,
  WorldId,
} from '../core/types';
import type { TableSceneVisualState } from '../games/adapter';
import { CardAtlasComposer } from './cards/CardAtlasComposer';
import {
  CardInstancedPool,
  type CardHitProxy,
  type HandCardScreenBound,
} from './cards/CardInstancedPool';
import { DiegeticLobbyStage, type LobbyHitAction, type LobbyUtilityId } from './lobby/DiegeticLobbyStage';
import { LivingPartnerRigManager } from './partners/LivingPartnerRig';
import { QualityGovernor } from './QualityGovernor';
import { SurfacePbrLibrary } from './tables/SurfacePbrFactory';
import {
  WorldTableStageController,
  type DiegeticControlHit,
} from './tables/TableRegistry';

export interface TableStageCallbacks {
  // Lobby 3D interactions
  onLobbySelectGame?: (gameId: GameId) => void;
  onLobbyOpenUtility?: (utilityId: LobbyUtilityId) => void;
  // In-game 3D tabletop interactions
  onHandCardClick?: (clickKey: string) => void;
  onRivalSeatClick?: (playerId: string) => void;
  onRivalBlindSlotClick?: (rivalId: string, slotIndex: number) => void;
  onPondClick?: () => void;
  onCenterCardClick?: (actionId: string) => void;
  onTableStackClick?: (actionId: string) => void;
  onWildSuitClick?: (suit: Suit) => void;
  onPassEnvelopeClick?: () => void;
  onDiegeticControlClick?: (control: DiegeticControlHit) => void;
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
  triggerCardFlight(
    card: Card,
    faceUp: boolean,
    from: 'pond' | 'discard' | 'human' | { rivalId: string },
    to: 'pond' | 'discard' | 'human' | 'meld_left' | 'meld_right' | { rivalId: string },
    durationMs?: number,
  ): void;
  setLayoutMode(mode: LayoutMode): void;
  setCameraMode(mode: CameraMode): void;
  setLobbyMode(isLobby: boolean): void;
  triggerLobbyDealFlight(gameId?: GameId): Promise<void>;
  setQualityTier(tier: QualityTier): void;
  getPerfTelemetry(): ClassicsPerfTelemetry;
  getProjectedTargets(): Array<{ kind: string; id: string; x: number; y: number }>;
  getHandCardScreenBounds(): HandCardScreenBound[];
  dispose(): void;
}

interface CameraPose {
  fov: number;
  position: THREE.Vector3;
  target: THREE.Vector3;
}

function solveCameraPose(
  layoutMode: LayoutMode,
  cameraMode: CameraMode,
  handFocused: boolean,
  width: number,
  height: number,
  isLobby: boolean,
): CameraPose {
  const safeH = Math.max(1, height);
  const aspect = width / safeH;
  const isPortrait = aspect < 0.85;
  const isMobileLandscape = aspect > 1.65 && safeH < 520;

  if (isLobby) {
    if (isPortrait) {
      // Option C: Hero framing on Fireside Hearth Lap Tray (0px side utility clipping + hearth glow above + crimson parlor rug below!)
      return {
        fov: 51,
        position: new THREE.Vector3(0, 1.24, 1.50),
        target: new THREE.Vector3(0, -0.02, 0.07),
      };
    }
    // Option A: Heirloom Circular Oak Club Table angled vista showing warm indoor parlor backdrop above outer chair backs
    return {
      fov: isMobileLandscape ? 42 : 41,
      position: new THREE.Vector3(0, 1.24, 1.46),
      target: new THREE.Vector3(0, 0.06, -0.08),
    };
  }

  if (cameraMode === 'topdown' || layoutMode === 'L2') {
    // Option L2: Elevated 45° Tactile Tabletop Spread
    if (isPortrait) {
      return {
        fov: 50,
        position: new THREE.Vector3(0, 1.72, 1.42),
        target: new THREE.Vector3(0, 0.02, -0.06),
      };
    }
    return {
      fov: isMobileLandscape ? 42 : 40,
      position: new THREE.Vector3(0, 1.48, 1.32),
      target: new THREE.Vector3(0, 0.04, -0.08),
    };
  }

  // Option L3 (Adaptive Split-Focus Smart Camera) or Option L1 (First-Person Seated Cinema POV)
  if (layoutMode === 'L3' && handFocused) {
    // Auto-eases +12 deg steeper & zooms cleanly on hand touch / active turn pick!
    if (isPortrait) {
      return {
        fov: 48,
        position: new THREE.Vector3(0, 1.56, 1.56),
        target: new THREE.Vector3(0, 0.02, -0.05),
      };
    }
    return {
      fov: isMobileLandscape ? 41 : 39,
      position: new THREE.Vector3(0, 1.32, 1.48),
      target: new THREE.Vector3(0, 0.08, -0.08),
    };
  }

  // L1 Wide Room Vista Cinema POV
  if (isPortrait) {
    return {
      fov: 50,
      position: new THREE.Vector3(0, 1.38, 1.82),
      target: new THREE.Vector3(0, 0.08, -0.10),
    };
  }
  if (isMobileLandscape) {
    return {
      fov: 42,
      position: new THREE.Vector3(0, 1.18, 1.62),
      target: new THREE.Vector3(0, 0.14, -0.12),
    };
  }
  return {
    fov: 41,
    position: new THREE.Vector3(0, 1.16, 1.58),
    target: new THREE.Vector3(0, 0.14, -0.12),
  };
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
  private tableFillLight!: THREE.PointLight;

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
  private cameraMode: CameraMode = 'seated';
  private isLobbyView = true;
  private handFocusLatched = false;
  private themeSeq = 0;
  private lastVisualState: TableSceneVisualState | null = null;
  private diegeticCoachHint: string | null = null;
  private keyboardFocusCaption: string | null = null;
  private rivalAnchors = new Map<string, { pos: THREE.Vector3; rotY: number }>();

  private currentCamPos = new THREE.Vector3(0, 1.42, 1.08);
  private currentCamTarget = new THREE.Vector3(0, 0.02, -0.04);
  private currentCamFov = 40;
  private desiredCamPose: CameraPose = {
    fov: 40,
    position: new THREE.Vector3(0, 1.42, 1.08),
    target: new THREE.Vector3(0, 0.02, -0.04),
  };

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private pointerDownPos: { x: number; y: number } | null = null;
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
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(width, height, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.touchAction = 'manipulation';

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
    this.currentCamPos.copy(this.desiredCamPose.position);
    this.currentCamTarget.copy(this.desiredCamPose.target);
    this.currentCamFov = this.desiredCamPose.fov;

    this.camera = new THREE.PerspectiveCamera(this.currentCamFov, width / height, 0.06, 22);
    this.camera.position.copy(this.currentCamPos);
    this.camera.lookAt(this.currentCamTarget);

    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRenderTarget = this.pmremGenerator.fromScene(roomEnv, 0.04);
    roomEnv.dispose();
    this.scene.environment = this.envRenderTarget.texture;
    this.scene.environmentIntensity = 0.30;

    const world = getWorldDef(initialWorldId);
    this.scene.background = new THREE.Color(world.ambientGroundHex);

    this.hemiLight = new THREE.HemisphereLight(world.ambientSkyHex, world.ambientGroundHex, 0.42);
    this.scene.add(this.hemiLight);

    // Tight-frustum DirectionalLight (1024x1024 = 2.6mm/texel razor-sharp card & prop shadows!)
    this.keyDirLight = new THREE.DirectionalLight(world.keyLightHex, world.keyLightIntensity);
    this.keyDirLight.position.set(0.85, 2.55, 0.95);
    this.keyDirLight.castShadow = true;
    this.keyDirLight.shadow.mapSize.set(1024, 1024);
    this.keyDirLight.shadow.camera.near = 0.4;
    this.keyDirLight.shadow.camera.far = 5.5;
    this.keyDirLight.shadow.camera.left = -1.25;
    this.keyDirLight.shadow.camera.right = 1.25;
    this.keyDirLight.shadow.camera.top = 1.15;
    this.keyDirLight.shadow.camera.bottom = -1.15;
    this.keyDirLight.shadow.bias = -0.0005;
    this.keyDirLight.shadow.normalBias = 0.012;
    this.scene.add(this.keyDirLight);

    this.rimLight = new THREE.DirectionalLight(world.accentLightHex, 0.55);
    this.rimLight.position.set(-1.8, 1.7, -2.2);
    this.scene.add(this.rimLight);

    this.tableFillLight = new THREE.PointLight('#FFE8C2', 0.72, 3.8, 1.2);
    this.tableFillLight.position.set(0.0, 0.92, 0.35);
    this.scene.add(this.tableFillLight);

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

    const world = getWorldDef(options.worldId);
    this.scene.background = new THREE.Color(world.ambientGroundHex);
    this.hemiLight.color.set(world.ambientSkyHex);
    this.hemiLight.groundColor.set(world.ambientGroundHex);
    this.keyDirLight.color.set(world.keyLightHex);
    this.keyDirLight.intensity = world.keyLightIntensity;
    this.rimLight.color.set(world.accentLightHex);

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
    this.lobbyStage.setContextPreview(
      options.partnerPreviewId ?? 'barnaby',
      options.worldId,
    );

    if (this.isLobbyView) {
      this.syncStageVisibility();
    } else if (this.lastVisualState) {
      this.syncVisualState(this.lastVisualState);
    }
  }

  private syncStageVisibility(): void {
    if (!this.container) return;
    const w = Math.max(320, this.container.clientWidth || window.innerWidth);
    const h = Math.max(240, this.container.clientHeight || window.innerHeight);
    const isPortrait = w / h < 0.85;

    this.lobbyStage.setVisible(this.isLobbyView);
    this.lobbyStage.applyViewportMode(isPortrait);

    this.worldController.setTableVisible(!this.isLobbyView);
    this.partnerManager.setVisible(!this.isLobbyView);
    this.cardPool.setVisible(!this.isLobbyView);

    if (this.isLobbyView) {
      // Indoor Heirloom Oak Club Table & Fireside Hearth Tray always pair with warm indoor mahogany parquet + parlor rug (never outdoor flagstones!)
      this.worldController.setFloorWorldOverride('conservatory_hearth');
      this.worldController.setBackdropOverride(
        isPortrait
          ? './art/backdrops/hearth_lobby.webp'
          : './art/backdrops/conservatory_hearth.webp',
      );
    } else {
      this.worldController.setFloorWorldOverride(null);
      this.worldController.setBackdropOverride(getWorldDef(this.activeWorldId).backdropPath);
    }

    this.updateDesiredCameraPose();
  }

  public syncVisualState(state: TableSceneVisualState): void {
    if (this.disposed) return;
    this.lastVisualState = state;
    if (this.isLobbyView) {
      this.isLobbyView = false;
      this.syncStageVisibility();
    }

    const canonicalWorld = resolveWorldId(this.activeWorldId);
    const rivalCount = Math.max(1, Math.min(3, state.rivals.length)) as 1 | 2 | 3;
    const w0 = Math.max(320, this.container.clientWidth || window.innerWidth);
    const h0 = Math.max(240, this.container.clientHeight || window.innerHeight);
    const isPortrait0 = w0 / h0 < 0.85;
    this.worldController.syncSeatBackVisibility(state.rivals.length, isPortrait0);

    // Fetch exact seat poses from TABLE_WORLD_SPECS via worldController
    const posesPromise = this.worldController.setWorld(canonicalWorld);
    void posesPromise.then((spec) => {
      if (this.disposed || this.isLobbyView) return;
      const w = Math.max(320, this.container.clientWidth || window.innerWidth);
      const h = Math.max(240, this.container.clientHeight || window.innerHeight);
      const isPortrait = w / h < 0.85;
      this.worldController.syncSeatBackVisibility(state.rivals.length, isPortrait);
      const seatPoses = this.worldController.getSeatsForViewport(spec, rivalCount, isPortrait);
      this.rivalAnchors = this.partnerManager.syncRivals(
        state.rivals,
        seatPoses,
        canonicalWorld,
        isPortrait,
      );
      this.cardPool.setRivalHandAnchors(this.rivalAnchors);
      const activeHint = this.keyboardFocusCaption
        ? `FOCUS: ${this.keyboardFocusCaption}`
        : this.diegeticCoachHint;
      const turnPrompt = state.diegeticPrompt ?? '';
      this.worldController.updateDiegeticCoachAndPrompt(activeHint, turnPrompt);
      this.worldController.updateScorepadTexture(state.scorepad);
      this.worldController.updatePebbleControl(state.pond.visible, state.pond.pebbleLabel);
      this.worldController.updateCoinControl(state.coin);

      // Option L3 Smart Camera Focus: focus gently when human has selected/active hand interaction
      const shouldFocus = this.layoutMode === 'L3' && (this.handFocusLatched || state.isHandFocusReady);
      this.cardPool.setViewportAndFocus(w, h, shouldFocus);
      this.updateDesiredCameraPose();
      this.cardPool.syncVisualState(state, this.camera);
    });
  }

  public setDiegeticCoachHint(hint: string | null): void {
    this.diegeticCoachHint = hint;
    if (!this.isLobbyView && this.lastVisualState) {
      const activeHint = this.keyboardFocusCaption
        ? `FOCUS: ${this.keyboardFocusCaption}`
        : this.diegeticCoachHint;
      this.worldController.updateDiegeticCoachAndPrompt(
        activeHint,
        this.lastVisualState.diegeticPrompt ?? '',
      );
      this.worldController.updateScorepadTexture(this.lastVisualState.scorepad);
    }
  }

  public setKeyboardFocusCue(cue: KeyboardFocusCue | null): void {
    if (!cue) {
      this.keyboardFocusCaption = null;
      this.lobbyStage?.setKeyboardFocusedAction(null);
      this.cardPool?.setKeyboardFocusedTarget(null);
      this.worldController?.setKeyboardFocusedControl(null);
      if (!this.isLobbyView && this.lastVisualState) {
        this.worldController.updateDiegeticCoachAndPrompt(
          this.diegeticCoachHint,
          this.lastVisualState.diegeticPrompt ?? '',
        );
      }
      return;
    }

    this.keyboardFocusCaption = cue.label;
    if (cue.scope === 'lobby') {
      this.lobbyStage.setKeyboardFocusedAction(cue.lobbyAction ?? null);
      this.cardPool.setKeyboardFocusedTarget(null);
      this.worldController.setKeyboardFocusedControl(null);
    } else {
      this.lobbyStage.setKeyboardFocusedAction(null);
      this.cardPool.setKeyboardFocusedTarget(cue.cardTarget ?? null);
      this.worldController.setKeyboardFocusedControl(cue.diegeticControl ?? null);
      if (this.lastVisualState) {
        this.worldController.updateDiegeticCoachAndPrompt(
          `FOCUS: ${cue.label}`,
          this.lastVisualState.diegeticPrompt ?? '',
        );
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
    const resolveEndpoint = (ep: typeof from | typeof to): THREE.Vector3 => {
      if (ep === 'pond') return new THREE.Vector3(0, 0.03, -0.02);
      if (ep === 'discard') return new THREE.Vector3(0.11, 0.03, -0.02);
      if (ep === 'meld_left') return new THREE.Vector3(-0.42, 0.02, 0.04);
      if (ep === 'meld_right') return new THREE.Vector3(0.42, 0.02, 0.04);
      if (ep === 'human') return new THREE.Vector3(0, 0.25, 0.58);
      const anchor = this.rivalAnchors.get(ep.rivalId);
      return anchor ? anchor.pos.clone().add(new THREE.Vector3(0, 0.06, 0)) : new THREE.Vector3(0, 0.14, -0.45);
    };
    this.cardPool.triggerFlight(card, faceUp, resolveEndpoint(from), resolveEndpoint(to), durationMs);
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
    this.updateDesiredCameraPose();
    if (this.lastVisualState && !this.isLobbyView) {
      this.syncVisualState(this.lastVisualState);
    }
  }

  public setLobbyMode(isLobby: boolean): void {
    if (this.isLobbyView === isLobby) return;
    this.isLobbyView = isLobby;
    this.handFocusLatched = false;
    this.syncStageVisibility();
  }

  public async triggerLobbyDealFlight(gameId: GameId = 'go_fish'): Promise<void> {
    if (!this.isLobbyView) return;
    this.lobbyStage.triggerDealOpenAnimation(gameId, 650);
    await new Promise((resolve) => setTimeout(resolve, 650));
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

    if (this.isLobbyView) {
      for (const obj of this.lobbyStage.getRaycastProxies()) {
        const act = obj.userData.lobbyHitAction as LobbyHitAction | undefined;
        if (!act) continue;
        if (act.kind === 'game') {
          projectObj(obj, 'lobby_game', act.gameId);
        } else if (act.kind === 'box_deal') {
          projectObj(obj, 'lobby_box_deal', act.gameId);
        } else {
          projectObj(obj, 'lobby_utility', act.utilityId);
        }
      }
      return out;
    }

    for (const obj of this.cardPool.getRaycastProxies()) {
      const cp = obj.userData.cardHitProxy as CardHitProxy | undefined;
      if (cp) projectObj(obj, cp.kind, cp.key);
    }
    for (const obj of this.worldController.getControlRaycastProxies()) {
      const dc = obj.userData.diegeticControlHit as DiegeticControlHit | undefined;
      if (dc) projectObj(obj, 'diegetic_control', dc);
    }
    for (const obj of this.partnerManager.getRaycastProxies()) {
      const rid = obj.userData.rivalSeatHitId as string | undefined;
      if (rid) projectObj(obj, 'rival_seat', rid);
    }
    return out;
  }

  private updateDesiredCameraPose(): void {
    if (!this.container || !this.camera) return;
    const w = Math.max(320, this.container.clientWidth || window.innerWidth);
    const h = Math.max(240, this.container.clientHeight || window.innerHeight);
    const shouldFocus =
      !this.isLobbyView &&
      this.layoutMode === 'L3' &&
      (this.handFocusLatched || Boolean(this.lastVisualState?.isHandFocusReady));

    this.desiredCamPose = solveCameraPose(
      this.layoutMode,
      this.cameraMode,
      shouldFocus,
      w,
      h,
      this.isLobbyView,
    );
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  private readonly onWindowResize = (): void => {
    this.syncStageVisibility();
    if (!this.isLobbyView && this.lastVisualState) {
      this.syncVisualState(this.lastVisualState);
    }
  };

  private readonly onPointerDown = (e: PointerEvent): void => {
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
  };

  private readonly onPointerMove = (e: PointerEvent): void => {
    if (this.disposed) return;
    const hit = this.pickSceneHit(e.clientX, e.clientY);
    this.renderer.domElement.style.cursor = hit ? 'pointer' : 'default';

    if (this.isLobbyView) {
      this.lobbyStage.setHoveredAction(hit?.lobbyAction ?? null);
      return;
    }

    if (hit?.cardProxy?.kind === 'hand_card') {
      this.cardPool.setHoveredHandKey(hit.cardProxy.key);
      this.cardPool.setHoveredBlindSlot(null);
    } else if (hit?.cardProxy?.kind === 'rival_blind_slot' && hit.cardProxy.rivalId !== undefined && hit.cardProxy.slotIndex !== undefined) {
      this.cardPool.setHoveredHandKey(null);
      this.cardPool.setHoveredBlindSlot({
        rivalId: hit.cardProxy.rivalId,
        slotIndex: hit.cardProxy.slotIndex,
      });
    } else {
      this.cardPool.setHoveredHandKey(null);
      this.cardPool.setHoveredBlindSlot(null);
    }
  };

  private readonly onPointerUp = (e: PointerEvent): void => {
    if (this.disposed || !this.pointerDownPos) return;
    const dx = e.clientX - this.pointerDownPos.x;
    const dy = e.clientY - this.pointerDownPos.y;
    this.pointerDownPos = null;
    if (Math.hypot(dx, dy) > 14) return;

    const hit = this.pickSceneHit(e.clientX, e.clientY);
    if (!hit) {
      if (!this.isLobbyView && this.handFocusLatched) {
        this.handFocusLatched = false;
        this.updateDesiredCameraPose();
      }
      return;
    }

    if (this.isLobbyView && hit.lobbyAction) {
      if (hit.lobbyAction.kind === 'game' || hit.lobbyAction.kind === 'box_deal') {
        this.callbacks.onLobbySelectGame?.(hit.lobbyAction.gameId);
      } else {
        this.callbacks.onLobbyOpenUtility?.(hit.lobbyAction.utilityId);
      }
      return;
    }

    if (hit.cardProxy) {
      const cp = hit.cardProxy;
      if (cp.kind === 'hand_card') {
        this.handFocusLatched = true;
        this.callbacks.onHandCardClick?.(cp.key);
      } else if (cp.kind === 'pond') {
        this.handFocusLatched = false;
        this.callbacks.onPondClick?.();
      } else if (cp.kind === 'center_card') {
        this.handFocusLatched = false;
        this.callbacks.onCenterCardClick?.(cp.key);
      } else if (cp.kind === 'table_stack') {
        this.handFocusLatched = false;
        this.callbacks.onTableStackClick?.(cp.key);
      } else if (cp.kind === 'rival_blind_slot' && cp.rivalId && cp.slotIndex !== undefined) {
        this.handFocusLatched = false;
        this.callbacks.onRivalBlindSlotClick?.(cp.rivalId, cp.slotIndex);
      } else if (cp.kind === 'wild_suit') {
        this.handFocusLatched = false;
        this.callbacks.onWildSuitClick?.(cp.key as Suit);
      } else if (cp.kind === 'pass_envelope') {
        this.handFocusLatched = false;
        this.callbacks.onPassEnvelopeClick?.();
      }
      return;
    }

    if (hit.rivalId) {
      this.handFocusLatched = false;
      this.callbacks.onRivalSeatClick?.(hit.rivalId);
      return;
    }

    if (hit.diegeticControl) {
      if (hit.diegeticControl === 'pond_pebble') {
        this.callbacks.onPondClick?.();
      } else {
        this.callbacks.onDiegeticControlClick?.(hit.diegeticControl);
      }
    }
  };

  private pickSceneHit(
    clientX: number,
    clientY: number,
  ): {
    lobbyAction?: LobbyHitAction;
    cardProxy?: CardHitProxy;
    rivalId?: string;
    diegeticControl?: DiegeticControlHit;
  } | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);

    if (this.isLobbyView) {
      const hits = this.raycaster.intersectObjects(this.lobbyStage.getRaycastProxies(), false);
      if (hits.length > 0) {
        return { lobbyAction: hits[0].object.userData.lobbyHitAction as LobbyHitAction };
      }
      return null;
    }

    // Priority 1: Foreground Hand & Tabletop Card Proxies
    const cardHits = this.raycaster.intersectObjects(this.cardPool.getRaycastProxies(), false);
    if (cardHits.length > 0) {
      return { cardProxy: cardHits[0].object.userData.cardHitProxy as CardHitProxy };
    }

    // Priority 2: Diegetic Tabletop Controls (Scorepad, Eraser, Loupe, Brass Coin, Pebble)
    const ctrlHits = this.raycaster.intersectObjects(
      this.worldController.getControlRaycastProxies(),
      false,
    );
    if (ctrlHits.length > 0) {
      return {
        diegeticControl: ctrlHits[0].object.userData.diegeticControlHit as DiegeticControlHit,
      };
    }

    // Priority 3: Seated Rival Busts
    const rivalHits = this.raycaster.intersectObjects(this.partnerManager.getRaycastProxies(), false);
    if (rivalHits.length > 0) {
      return { rivalId: rivalHits[0].object.userData.rivalSeatHitId as string };
    }

    return null;
  }

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    dom.addEventListener('pointermove', this.onPointerMove);
    dom.addEventListener('pointerup', this.onPointerUp);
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

      // Smooth damped camera transition (~280ms settle; re-syncs camera-locked foreground hand during settle!)
      const camLerp = 1 - Math.exp(-deltaSec * 11.5);
      const posDist = this.currentCamPos.distanceTo(this.desiredCamPose.position);
      this.currentCamPos.lerp(this.desiredCamPose.position, camLerp);
      this.currentCamTarget.lerp(this.desiredCamPose.target, camLerp);
      this.currentCamFov += (this.desiredCamPose.fov - this.currentCamFov) * camLerp;

      this.camera.position.copy(this.currentCamPos);
      this.camera.lookAt(this.currentCamTarget);
      if (Math.abs(this.camera.fov - this.currentCamFov) > 0.015) {
        this.camera.fov = this.currentCamFov;
        this.camera.updateProjectionMatrix();
      }

      if (!this.isLobbyView && (posDist > 0.002 || this.cardPool.hasActiveFlights()) && this.lastVisualState) {
        this.cardPool.syncVisualState(this.lastVisualState, this.camera);
      }

      if (this.isLobbyView) {
        this.lobbyStage.update(deltaSec);
      } else {
        this.worldController.update(elapsedSec, deltaSec);
        this.partnerManager.update(elapsedSec);
        this.cardPool.tickFlights();
      }

      this.renderer.render(this.scene, this.camera);

      // Publish live GPU telemetry for automated Gate 1-4 verification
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

    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }

    const dom = this.renderer?.domElement;
    if (dom) {
      dom.removeEventListener('pointerdown', this.onPointerDown);
      dom.removeEventListener('pointermove', this.onPointerMove);
      dom.removeEventListener('pointerup', this.onPointerUp);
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
