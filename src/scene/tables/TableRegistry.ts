import * as THREE from 'three';
import type { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { getWorldDef, resolveWorldId } from '../../core/catalog';
import type { CanonicalWorldId, WorldId } from '../../core/types';
import type { VisualCoinControl, VisualScorepadModel } from '../../games/adapter';
import { SurfacePbrLibrary, makeSoftCircularMoteTexture } from './SurfacePbrFactory';

export interface SeatPoseSpec {
  seatPos: [number, number, number];
  bustPos: [number, number, number];
  forearmsPos: [number, number, number];
  handAnchorPos: [number, number, number];
  rotY: number;
}

export interface TableWorldSpec {
  id: CanonicalWorldId;
  glbUrl: string;
  backdropUrl: string;
  seats: Record<1 | 2 | 3, SeatPoseSpec[]>;
  beamColor: string;
  beamOpacity: number;
  particleColor: string;
}

export const TABLE_WORLD_SPECS: Record<CanonicalWorldId, TableWorldSpec> = {
  park_bench: {
    id: 'park_bench',
    glbUrl: './models/park_bench_table.glb',
    backdropUrl: './art/backdrops/park_bench.webp',
    seats: {
      1: [
        {
          seatPos: [0.0, 0.0, -0.96],
          bustPos: [0.0, 0.25, -0.66],
          forearmsPos: [0.0, 0.075, -0.46],
          handAnchorPos: [0.0, 0.015, -0.43],
          rotY: 0.0,
        },
      ],
      2: [
        {
          seatPos: [-0.43, 0.0, -0.96],
          bustPos: [-0.42, 0.25, -0.66],
          forearmsPos: [-0.40, 0.075, -0.46],
          handAnchorPos: [-0.39, 0.015, -0.43],
          rotY: 0.20,
        },
        {
          seatPos: [0.43, 0.0, -0.96],
          bustPos: [0.42, 0.25, -0.66],
          forearmsPos: [0.40, 0.075, -0.46],
          handAnchorPos: [0.39, 0.015, -0.43],
          rotY: -0.20,
        },
      ],
      3: [
        {
          seatPos: [-0.54, 0.0, -0.94],
          bustPos: [-0.52, 0.24, -0.64],
          forearmsPos: [-0.49, 0.072, -0.45],
          handAnchorPos: [-0.47, 0.015, -0.42],
          rotY: 0.30,
        },
        {
          seatPos: [0.0, 0.0, -0.96],
          bustPos: [0.0, 0.25, -0.67],
          forearmsPos: [0.0, 0.075, -0.47],
          handAnchorPos: [0.0, 0.015, -0.44],
          rotY: 0.0,
        },
        {
          seatPos: [0.54, 0.0, -0.94],
          bustPos: [0.52, 0.24, -0.64],
          forearmsPos: [0.49, 0.072, -0.45],
          handAnchorPos: [0.47, 0.015, -0.42],
          rotY: -0.30,
        },
      ],
    },
    beamColor: '#FFF0BA',
    beamOpacity: 0.08,
    particleColor: '#FFE8A6',
  },
  kitchen_morning: {
    id: 'kitchen_morning',
    glbUrl: './models/kitchen_morning_table.glb',
    backdropUrl: './art/backdrops/kitchen_morning.webp',
    seats: {
      1: [
        {
          seatPos: [0.0, 0.0, -0.88],
          bustPos: [0.0, 0.25, -0.65],
          forearmsPos: [0.0, 0.075, -0.46],
          handAnchorPos: [0.0, 0.015, -0.43],
          rotY: 0.0,
        },
      ],
      2: [
        {
          seatPos: [-0.45, 0.0, -0.88],
          bustPos: [-0.43, 0.25, -0.65],
          forearmsPos: [-0.41, 0.075, -0.46],
          handAnchorPos: [-0.40, 0.015, -0.43],
          rotY: 0.20,
        },
        {
          seatPos: [0.45, 0.0, -0.88],
          bustPos: [0.43, 0.25, -0.65],
          forearmsPos: [0.41, 0.075, -0.46],
          handAnchorPos: [0.40, 0.015, -0.43],
          rotY: -0.20,
        },
      ],
      3: [
        {
          seatPos: [-0.52, 0.0, -0.88],
          bustPos: [-0.50, 0.24, -0.64],
          forearmsPos: [-0.47, 0.072, -0.45],
          handAnchorPos: [-0.45, 0.015, -0.42],
          rotY: 0.28,
        },
        {
          seatPos: [0.0, 0.0, -0.88],
          bustPos: [0.0, 0.25, -0.66],
          forearmsPos: [0.0, 0.075, -0.47],
          handAnchorPos: [0.0, 0.015, -0.44],
          rotY: 0.0,
        },
        {
          seatPos: [0.52, 0.0, -0.88],
          bustPos: [0.50, 0.24, -0.64],
          forearmsPos: [0.47, 0.072, -0.45],
          handAnchorPos: [0.45, 0.015, -0.42],
          rotY: -0.28,
        },
      ],
    },
    beamColor: '#FFE8BA',
    beamOpacity: 0.09,
    particleColor: '#FFF6DE',
  },
  aquarium_slate: {
    id: 'aquarium_slate',
    glbUrl: './models/aquarium_slate_table.glb',
    backdropUrl: './art/backdrops_clean/aquarium_gallery.webp',
    seats: {
      1: [
        {
          seatPos: [0.0, 0.0, -0.94],
          bustPos: [0.0, 0.25, -0.74],
          forearmsPos: [0.0, 0.075, -0.58],
          handAnchorPos: [0.0, 0.015, -0.54],
          rotY: 0.0,
        },
      ],
      2: [
        {
          seatPos: [-0.54, 0.0, -0.77],
          bustPos: [-0.46, 0.25, -0.62],
          forearmsPos: [-0.36, 0.075, -0.49],
          handAnchorPos: [-0.34, 0.015, -0.46],
          rotY: 0.56,
        },
        {
          seatPos: [0.54, 0.0, -0.77],
          bustPos: [0.46, 0.25, -0.62],
          forearmsPos: [0.36, 0.075, -0.49],
          handAnchorPos: [0.34, 0.015, -0.46],
          rotY: -0.56,
        },
      ],
      3: [
        {
          seatPos: [-0.58, 0.0, -0.72],
          bustPos: [-0.50, 0.24, -0.58],
          forearmsPos: [-0.40, 0.072, -0.46],
          handAnchorPos: [-0.38, 0.015, -0.43],
          rotY: 0.62,
        },
        {
          seatPos: [0.0, 0.0, -0.94],
          bustPos: [0.0, 0.25, -0.74],
          forearmsPos: [0.0, 0.075, -0.58],
          handAnchorPos: [0.0, 0.015, -0.54],
          rotY: 0.0,
        },
        {
          seatPos: [0.58, 0.0, -0.72],
          bustPos: [0.50, 0.24, -0.58],
          forearmsPos: [0.40, 0.072, -0.46],
          handAnchorPos: [0.38, 0.015, -0.43],
          rotY: -0.62,
        },
      ],
    },
    beamColor: '#6EE2F5',
    beamOpacity: 0.08,
    particleColor: '#9FF2FF',
  },
  conservatory_hearth: {
    id: 'conservatory_hearth',
    glbUrl: './models/conservatory_hearth_table.glb',
    backdropUrl: './art/backdrops/conservatory_hearth.webp',
    seats: {
      1: [
        {
          seatPos: [0.0, 0.0, -0.92],
          bustPos: [0.0, 0.25, -0.70],
          forearmsPos: [0.0, 0.075, -0.53],
          handAnchorPos: [0.0, 0.015, -0.49],
          rotY: 0.0,
        },
      ],
      2: [
        {
          seatPos: [-0.46, 0.0, -0.84],
          bustPos: [-0.42, 0.25, -0.64],
          forearmsPos: [-0.34, 0.075, -0.49],
          handAnchorPos: [-0.32, 0.015, -0.45],
          rotY: 0.34,
        },
        {
          seatPos: [0.46, 0.0, -0.84],
          bustPos: [0.42, 0.25, -0.64],
          forearmsPos: [0.34, 0.075, -0.49],
          handAnchorPos: [0.32, 0.015, -0.45],
          rotY: -0.34,
        },
      ],
      3: [
        {
          seatPos: [-0.52, 0.0, -0.78],
          bustPos: [-0.47, 0.24, -0.60],
          forearmsPos: [-0.38, 0.072, -0.46],
          handAnchorPos: [-0.36, 0.015, -0.43],
          rotY: 0.44,
        },
        {
          seatPos: [0.0, 0.0, -0.92],
          bustPos: [0.0, 0.25, -0.70],
          forearmsPos: [0.0, 0.075, -0.53],
          handAnchorPos: [0.0, 0.015, -0.49],
          rotY: 0.0,
        },
        {
          seatPos: [0.52, 0.0, -0.78],
          bustPos: [0.47, 0.24, -0.60],
          forearmsPos: [0.38, 0.072, -0.46],
          handAnchorPos: [0.36, 0.015, -0.43],
          rotY: -0.44,
        },
      ],
    },
    beamColor: '#FFD59E',
    beamOpacity: 0.08,
    particleColor: '#FFC478',
  },
  pullman_express: {
    id: 'pullman_express',
    glbUrl: './models/pullman_express_table.glb',
    backdropUrl: './art/backdrops/pullman_express.webp',
    seats: {
      1: [
        {
          seatPos: [0.0, 0.0, -0.84],
          bustPos: [0.0, 0.25, -0.62],
          forearmsPos: [0.0, 0.075, -0.42],
          handAnchorPos: [0.0, 0.015, -0.39],
          rotY: 0.0,
        },
      ],
      2: [
        {
          seatPos: [-0.44, 0.0, -0.84],
          bustPos: [-0.41, 0.25, -0.62],
          forearmsPos: [-0.39, 0.075, -0.42],
          handAnchorPos: [-0.37, 0.015, -0.39],
          rotY: 0.18,
        },
        {
          seatPos: [0.44, 0.0, -0.84],
          bustPos: [0.41, 0.25, -0.62],
          forearmsPos: [0.39, 0.075, -0.42],
          handAnchorPos: [0.37, 0.015, -0.39],
          rotY: -0.18,
        },
      ],
      3: [
        {
          seatPos: [-0.50, 0.0, -0.84],
          bustPos: [-0.48, 0.24, -0.61],
          forearmsPos: [-0.45, 0.072, -0.42],
          handAnchorPos: [-0.43, 0.015, -0.39],
          rotY: 0.25,
        },
        {
          seatPos: [0.0, 0.0, -0.84],
          bustPos: [0.0, 0.25, -0.63],
          forearmsPos: [0.0, 0.075, -0.43],
          handAnchorPos: [0.0, 0.015, -0.40],
          rotY: 0.0,
        },
        {
          seatPos: [0.50, 0.0, -0.84],
          bustPos: [0.48, 0.24, -0.61],
          forearmsPos: [0.45, 0.072, -0.42],
          handAnchorPos: [0.43, 0.015, -0.39],
          rotY: -0.25,
        },
      ],
    },
    beamColor: '#FFC980',
    beamOpacity: 0.07,
    particleColor: '#BFD7F0',
  },
  velvet_club: {
    id: 'velvet_club',
    glbUrl: './models/velvet_club_table.glb',
    backdropUrl: './art/backdrops/velvet_club.webp',
    seats: {
      1: [
        {
          seatPos: [0.0, 0.0, -0.88],
          bustPos: [0.0, 0.25, -0.66],
          forearmsPos: [0.0, 0.075, -0.47],
          handAnchorPos: [0.0, 0.015, -0.44],
          rotY: 0.0,
        },
      ],
      2: [
        {
          seatPos: [-0.46, 0.0, -0.82],
          bustPos: [-0.43, 0.25, -0.62],
          forearmsPos: [-0.38, 0.075, -0.45],
          handAnchorPos: [-0.36, 0.015, -0.42],
          rotY: 0.28,
        },
        {
          seatPos: [0.46, 0.0, -0.82],
          bustPos: [0.43, 0.25, -0.62],
          forearmsPos: [0.38, 0.075, -0.45],
          handAnchorPos: [0.36, 0.015, -0.42],
          rotY: -0.28,
        },
      ],
      3: [
        {
          seatPos: [-0.52, 0.0, -0.80],
          bustPos: [-0.49, 0.24, -0.60],
          forearmsPos: [-0.44, 0.072, -0.44],
          handAnchorPos: [-0.42, 0.015, -0.41],
          rotY: 0.34,
        },
        {
          seatPos: [0.0, 0.0, -0.88],
          bustPos: [0.0, 0.25, -0.66],
          forearmsPos: [0.0, 0.075, -0.47],
          handAnchorPos: [0.0, 0.015, -0.44],
          rotY: 0.0,
        },
        {
          seatPos: [0.52, 0.0, -0.80],
          bustPos: [0.49, 0.24, -0.60],
          forearmsPos: [0.44, 0.072, -0.44],
          handAnchorPos: [0.42, 0.015, -0.41],
          rotY: -0.34,
        },
      ],
    },
    beamColor: '#FFE0A3',
    beamOpacity: 0.09,
    particleColor: '#FFE5B2',
  },
};

export type DiegeticControlHit = 'scorepad' | 'eraser_undo' | 'brass_loupe' | 'pond_pebble' | 'hook_coin';

export class WorldTableStageController {
  private readonly root = new THREE.Group();
  private readonly loader: GLTFLoader;
  private readonly pbrLibrary: SurfacePbrLibrary;
  private readonly maxAnisotropy: number;
  private readonly texLoader = new THREE.TextureLoader();

  private activeWorldId: CanonicalWorldId | null = null;
  private floorWorldOverride: CanonicalWorldId | null = null;
  private tableModelRoot: THREE.Group | null = null;
  private lastRivalCount = 1;
  private lastIsPortrait = false;
  private seatBackBaseX = new Map<string, number>();
  private backdropMesh: THREE.Mesh;
  private backdropTexture: THREE.Texture | null = null;
  private currentBackdropUrl = '';
  private pendingBackdropUrl = '';
  private floorMesh: THREE.Mesh;
  private beamMesh: THREE.Mesh;
  private particles: THREE.Points;
  private moteTexture: THREE.CanvasTexture;
  private particleScale = 1.0;

  // Live dynamic CanvasTextures mapped directly onto the physical 3D GLB diegetic props!
  private readonly scorepadCanvas = document.createElement('canvas');
  private readonly scorepadTexture: THREE.CanvasTexture;
  private lastScorepadHash = '';
  private activeCoachHint: string | null = null;

  // Diegetic 3D Tabletop Vellum/Brass Prompt Ribbon + Loupe Spotlight Halo + Keyboard Focus Ring (0 HTML HUD boxes!)
  private readonly promptCanvas = document.createElement('canvas');
  private readonly promptTexture: THREE.CanvasTexture;
  private readonly promptMesh: THREE.Mesh;
  private lastPromptKey = '';
  private readonly loupeHaloMesh: THREE.Mesh;
  private readonly controlFocusRingMesh: THREE.Mesh;

  private readonly pebbleCanvas = document.createElement('canvas');
  private readonly pebbleTexture: THREE.CanvasTexture;
  private lastPebbleLabel = '';
  private pebbleProxy: THREE.Object3D | null = null;

  private readonly coinCanvas = document.createElement('canvas');
  private readonly coinTexture: THREE.CanvasTexture;
  private lastCoinHash = '';
  private coinNode: THREE.Object3D | null = null;
  private coinArmed = false;

  // Expanded >= 48px raycast hit proxies over physical diegetic props
  private readonly controlProxies = new THREE.Group();
  private readonly proxyGeom = new THREE.BoxGeometry(1, 1, 1);
  private readonly proxyMat = new THREE.MeshBasicMaterial({
    visible: false,
  });

  constructor(
    parentScene: THREE.Scene,
    loader: GLTFLoader,
    pbrLibrary: SurfacePbrLibrary,
    maxAnisotropy = 4,
  ) {
    this.loader = loader;
    this.pbrLibrary = pbrLibrary;
    this.maxAnisotropy = Math.max(1, maxAnisotropy);
    this.root.name = 'WorldTableStageRoot';
    parentScene.add(this.root);
    this.root.add(this.controlProxies);

    // 1. Curved Perspective-Matched Bokeh Room Cyclorama (unstretched 2:1 horizon behind rivals & chairs!)
    const cylGeom = new THREE.CylinderGeometry(
      5.4,
      5.4,
      7.8,
      56,
      1,
      true,
      Math.PI * 0.24,
      Math.PI * 1.52,
    );
    // Flip inward & mirror U so panorama reads left-to-right from inside!
    cylGeom.scale(-1, 1, 1);
    const cylMat = new THREE.MeshBasicMaterial({
      color: '#FFFFFF',
      side: THREE.FrontSide,
      depthWrite: false,
    });
    this.backdropMesh = new THREE.Mesh(cylGeom, cylMat);
    this.backdropMesh.position.set(0, -0.35, 0.65);
    this.backdropMesh.renderOrder = -10;
    this.root.add(this.backdropMesh);

    // 1B. Wide 7.6m Perspective-Grounded Room Floor at y = -0.74m + Under-Table Contact Shadow:
    // Opaque across foreground, under-table, and lower corners (0 cyclorama cutoff!), feathering smoothly into the far vista behind chair backs!
    const floorGeom = new THREE.CircleGeometry(7.6, 56);
    const floorMat = new THREE.MeshBasicMaterial({
      color: '#FFFFFF',
      transparent: true,
      depthWrite: false,
    });
    this.floorMesh = new THREE.Mesh(floorGeom, floorMat);
    this.floorMesh.rotation.x = -Math.PI * 0.5;
    this.floorMesh.position.set(0, -0.74, 0.0);
    this.floorMesh.renderOrder = -9;
    this.root.add(this.floorMesh);

    // 2. Soft Feathered Volumetric Sunbeam / Chandelier Glow (Zero hard geometric cone edges!)
    const beamCanvas = document.createElement('canvas');
    beamCanvas.width = 64;
    beamCanvas.height = 128;
    const bCtx = beamCanvas.getContext('2d')!;
    const bImg = bCtx.createImageData(64, 128);
    for (let y = 0; y < 128; y += 1) {
      const vFade = Math.sin((y / 127) * Math.PI);
      for (let x = 0; x < 64; x += 1) {
        const uFade = Math.pow(Math.sin((x / 63) * Math.PI), 2.2);
        const a = Math.round(255 * vFade * uFade);
        const o = (y * 64 + x) * 4;
        bImg.data[o] = 255;
        bImg.data[o + 1] = 255;
        bImg.data[o + 2] = 255;
        bImg.data[o + 3] = a;
      }
    }
    bCtx.putImageData(bImg, 0, 0);
    const beamTex = new THREE.CanvasTexture(beamCanvas);
    beamTex.generateMipmaps = false;
    beamTex.minFilter = THREE.LinearFilter;

    const beamGeom = new THREE.PlaneGeometry(2.1, 3.2);
    const beamMat = new THREE.MeshBasicMaterial({
      color: '#FFE8B0',
      map: beamTex,
      transparent: true,
      opacity: 0.08,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.beamMesh = new THREE.Mesh(beamGeom, beamMat);
    this.beamMesh.position.set(0.28, 1.35, -0.35);
    this.beamMesh.rotation.z = 0.24;
    this.root.add(this.beamMesh);

    // 3. Atmospheric Natural Particles (Soft radial circular motes/bubbles/embers — zero hard squares!)
    this.moteTexture = makeSoftCircularMoteTexture();
    const pCount = 54;
    const pPositions = new Float32Array(pCount * 3);
    for (let i = 0; i < pCount; i += 1) {
      pPositions[i * 3] = (Math.random() - 0.5) * 2.8;
      pPositions[i * 3 + 1] = 0.12 + Math.random() * 1.65;
      pPositions[i * 3 + 2] = -1.4 + Math.random() * 2.2;
    }
    const pGeom = new THREE.BufferGeometry();
    pGeom.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));
    const pMat = new THREE.PointsMaterial({
      color: '#FFE8A6',
      map: this.moteTexture,
      size: 0.036,
      transparent: true,
      alphaTest: 0.01,
      opacity: 0.62,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.particles = new THREE.Points(pGeom, pMat);
    this.root.add(this.particles);

    // Live CanvasTextures for 3D Scorepad, Pond Pebble & Brass Coin (mipmapped + anisotropic!)
    this.scorepadCanvas.width = 512;
    this.scorepadCanvas.height = 640;
    this.scorepadTexture = new THREE.CanvasTexture(this.scorepadCanvas);
    this.scorepadTexture.colorSpace = THREE.SRGBColorSpace;
    this.scorepadTexture.flipY = false;
    this.scorepadTexture.generateMipmaps = true;
    this.scorepadTexture.minFilter = THREE.LinearMipmapLinearFilter;
    this.scorepadTexture.anisotropy = this.maxAnisotropy;

    this.pebbleCanvas.width = 128;
    this.pebbleCanvas.height = 128;
    this.pebbleTexture = new THREE.CanvasTexture(this.pebbleCanvas);
    this.pebbleTexture.colorSpace = THREE.SRGBColorSpace;
    this.pebbleTexture.flipY = false;
    this.pebbleTexture.generateMipmaps = true;
    this.pebbleTexture.minFilter = THREE.LinearMipmapLinearFilter;
    this.pebbleTexture.anisotropy = this.maxAnisotropy;

    this.coinCanvas.width = 256;
    this.coinCanvas.height = 256;
    this.coinTexture = new THREE.CanvasTexture(this.coinCanvas);
    this.coinTexture.colorSpace = THREE.SRGBColorSpace;
    this.coinTexture.flipY = false;
    this.coinTexture.generateMipmaps = true;
    this.coinTexture.minFilter = THREE.LinearMipmapLinearFilter;
    this.coinTexture.anisotropy = this.maxAnisotropy;

    // Diegetic 3D Tabletop Vellum & Brass Prompt Slip (replaces flat HTML top-left hint box!)
    this.promptCanvas.width = 768;
    this.promptCanvas.height = 144;
    this.promptTexture = new THREE.CanvasTexture(this.promptCanvas);
    this.promptTexture.colorSpace = THREE.SRGBColorSpace;
    this.promptTexture.generateMipmaps = true;
    this.promptTexture.minFilter = THREE.LinearMipmapLinearFilter;
    this.promptTexture.anisotropy = this.maxAnisotropy;

    const promptGeom = new THREE.PlaneGeometry(0.46, 0.068);
    promptGeom.rotateX(-Math.PI * 0.5);
    const promptMat = new THREE.MeshStandardMaterial({
      map: this.promptTexture,
      transparent: true,
      roughness: 0.72,
      metalness: 0.12,
      depthWrite: false,
    });
    this.promptMesh = new THREE.Mesh(promptGeom, promptMat);
    this.promptMesh.position.set(0, 0.0038, 0.112);
    this.promptMesh.renderOrder = 3;
    this.promptMesh.visible = false;
    this.root.add(this.promptMesh);

    const loupeHaloGeom = new THREE.RingGeometry(0.036, 0.052, 28);
    loupeHaloGeom.rotateX(-Math.PI * 0.5);
    this.loupeHaloMesh = new THREE.Mesh(
      loupeHaloGeom,
      new THREE.MeshBasicMaterial({
        color: '#FAD46B',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      }),
    );
    this.loupeHaloMesh.visible = false;
    this.loupeHaloMesh.renderOrder = 8;
    this.root.add(this.loupeHaloMesh);

    const focusGeom = new THREE.RingGeometry(0.068, 0.084, 32);
    focusGeom.rotateX(-Math.PI * 0.5);
    this.controlFocusRingMesh = new THREE.Mesh(
      focusGeom,
      new THREE.MeshBasicMaterial({
        color: '#FBE082',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
      }),
    );
    this.controlFocusRingMesh.visible = false;
    this.controlFocusRingMesh.renderOrder = 14;
    this.root.add(this.controlFocusRingMesh);
  }

  public setVisible(visible: boolean): void {
    this.root.visible = visible;
  }

  public setFloorWorldOverride(worldId: CanonicalWorldId | null): void {
    if (this.floorWorldOverride === worldId && this.floorMesh.material) {
      const mat = this.floorMesh.material as THREE.MeshBasicMaterial;
      if (mat.map) return;
    }
    this.floorWorldOverride = worldId;
    const effective = worldId ?? this.activeWorldId ?? 'park_bench';
    const floorMat = this.floorMesh.material as THREE.MeshBasicMaterial;
    floorMat.map = this.pbrLibrary.getGroundedFloorTexture(effective);
    floorMat.needsUpdate = true;
  }

  public setBackdropOverride(backdropUrl: string): void {
    // URL equality guard prevents re-loading & re-uploading 5+ MB CanvasTextures on every turn!
    if (
      (this.currentBackdropUrl === backdropUrl && this.backdropTexture !== null) ||
      this.pendingBackdropUrl === backdropUrl
    ) {
      return;
    }
    this.pendingBackdropUrl = backdropUrl;
    this.texLoader.load(backdropUrl, (loadedTex) => {
      if (this.pendingBackdropUrl !== backdropUrl) {
        loadedTex.dispose();
        return;
      }
      let tex: THREE.Texture = loadedTex;
      const shortEdge =
        typeof window !== 'undefined'
          ? Math.min(window.innerWidth || 1280, window.innerHeight || 800)
          : 800;
      const maxW = shortEdge <= 500 ? 1024 : 1600;
      const img = loadedTex.image as HTMLImageElement | undefined;
      if (img && img.width > maxW) {
        const scale = maxW / img.width;
        const c = document.createElement('canvas');
        c.width = maxW;
        c.height = Math.max(1, Math.round(img.height * scale));
        c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
        loadedTex.dispose();
        tex = new THREE.CanvasTexture(c);
      }
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.generateMipmaps = false;
      tex.minFilter = THREE.LinearFilter;
      const old = this.backdropTexture;
      this.backdropTexture = tex;
      this.currentBackdropUrl = backdropUrl;
      this.pendingBackdropUrl = '';
      const mat = this.backdropMesh.material as THREE.MeshBasicMaterial;
      mat.map = tex;
      mat.needsUpdate = true;
      if (old && old !== tex) old.dispose();
    });
  }

  public setTableVisible(visible: boolean): void {
    if (this.tableModelRoot) this.tableModelRoot.visible = visible;
    this.controlProxies.visible = visible;
    if (!visible) {
      this.promptMesh.visible = false;
      this.loupeHaloMesh.visible = false;
      this.controlFocusRingMesh.visible = false;
    }
  }

  public setParticleScale(scale: number): void {
    this.particleScale = Math.max(0, Math.min(1, scale));
    this.particles.visible = this.particleScale > 0.05;
  }

  public getControlRaycastProxies(): THREE.Object3D[] {
    return this.controlProxies.visible ? this.controlProxies.children.filter((c) => c.visible) : [];
  }

  public async setWorld(worldId: WorldId): Promise<TableWorldSpec> {
    const canonical = resolveWorldId(worldId);
    const spec = TABLE_WORLD_SPECS[canonical];
    if (this.activeWorldId === canonical && this.tableModelRoot) {
      this.setBackdropOverride(spec.backdropUrl);
      return spec;
    }

    // Dispose previous world GLB cleanly (Zero VRAM/geometry leak across world switches!)
    if (this.tableModelRoot) {
      this.disposeObjectTree(this.tableModelRoot);
      this.root.remove(this.tableModelRoot);
      this.tableModelRoot = null;
    }

    this.activeWorldId = canonical;
    this.setBackdropOverride(spec.backdropUrl);
    const floorMat = this.floorMesh.material as THREE.MeshBasicMaterial;
    floorMat.map = this.pbrLibrary.getGroundedFloorTexture(this.floorWorldOverride ?? canonical);
    floorMat.needsUpdate = true;

    const beamMat = this.beamMesh.material as THREE.MeshBasicMaterial;
    beamMat.color.set(spec.beamColor);
    beamMat.opacity = spec.beamOpacity;
    (this.particles.material as THREE.PointsMaterial).color.set(spec.particleColor);

    const gltf = await this.loader.loadAsync(spec.glbUrl);
    const model = gltf.scene;
    model.name = `WorldTable_${canonical}`;
    this.coinNode = null;
    this.pebbleProxy = null;
    this.seatBackBaseX.clear();
    this.controlProxies.clear();

    // Decorate MasterWoodPBR, MasterPlayfieldPBR, MasterFabricLeatherPBR & MasterMetallicPBR with real grain/weave/vein/normal maps!
    this.pbrLibrary.decorateGltfMaterials(model, this.pbrLibrary.getPlayfieldKindForWorld(canonical));

    model.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry.computeBoundingBox();
        const maxY = mesh.geometry.boundingBox?.max.y ?? 0;
        const parentName = obj.parent?.name ?? '';
        const combinedName = `${parentName}_${obj.name}`;
        // Only above-table props (> 2.8cm tall) cast directional shadows onto the tabletop; flat decals/discs/chair-backs skip shadow pass!
        mesh.castShadow =
          maxY > 0.028 && !/(Page|Face|Label|Plate|SeatBack|Diegetic)/i.test(combinedName);
        mesh.receiveShadow = true;
        const mat = mesh.material as THREE.MeshStandardMaterial;
        if (mat) {
          if (mesh.geometry.attributes.color) {
            mat.vertexColors = true;
          }
          if (obj.name === 'DiegeticScorepadPage') {
            mat.map = this.scorepadTexture;
            mat.vertexColors = false;
            mat.roughness = 0.85;
            mat.needsUpdate = true;
          } else if (obj.name === 'DiegeticPondPebbleTop') {
            mat.map = this.pebbleTexture;
            mat.transparent = true;
            mat.vertexColors = false;
            mat.needsUpdate = true;
          } else if (obj.name === 'DiegeticHookCoinTop') {
            mat.map = this.coinTexture;
            mat.transparent = true;
            mat.vertexColors = false;
            mat.needsUpdate = true;
          }
        }
      }
      if (obj.name === 'DiegeticHookCoin') {
        this.coinNode = obj;
      }
      if (obj.name === 'SeatBack_Left' || obj.name === 'SeatBack_Right' || obj.name === 'SeatBack_Center') {
        this.seatBackBaseX.set(obj.name, obj.position.x);
      }
    });

    this.root.add(model);
    this.tableModelRoot = model;
    this.installDiegeticControlProxies(model);
    this.syncSeatBackVisibility(this.lastRivalCount, this.lastIsPortrait);
    return spec;
  }

  private installDiegeticControlProxies(model: THREE.Group): void {
    const mappings: Array<[string, DiegeticControlHit, [number, number, number]]> = [
      ['DiegeticScorepadBody', 'scorepad', [0.26, 0.06, 0.31]],
      ['DiegeticEraser', 'eraser_undo', [0.10, 0.05, 0.08]],
      ['DiegeticLoupe', 'brass_loupe', [0.11, 0.05, 0.11]],
      ['DiegeticPondPebble', 'pond_pebble', [0.11, 0.05, 0.11]],
      ['DiegeticHookCoin', 'hook_coin', [0.14, 0.05, 0.14]],
    ];
    model.updateMatrixWorld(true);
    for (const [nodeName, hitKind, sz] of mappings) {
      const target = model.getObjectByName(nodeName);
      if (!target) continue;
      const worldPos = new THREE.Vector3();
      target.getWorldPosition(worldPos);
      const proxy = new THREE.Mesh(this.proxyGeom, this.proxyMat);
      proxy.position.copy(worldPos);
      proxy.position.y += 0.02;
      proxy.scale.set(sz[0], sz[1], sz[2]);
      proxy.userData = { diegeticControlHit: hitKind };
      if (hitKind === 'pond_pebble') {
        this.pebbleProxy = proxy;
      }
      if (hitKind === 'brass_loupe') {
        this.loupeHaloMesh.position.set(worldPos.x, 0.004, worldPos.z);
      }
      this.controlProxies.add(proxy);
    }
  }

  public setKeyboardFocusedControl(control: DiegeticControlHit | null): void {
    if (!control || !this.controlProxies.visible) {
      this.controlFocusRingMesh.visible = false;
      return;
    }
    const match = this.controlProxies.children.find(
      (c) => c.visible && c.userData.diegeticControlHit === control,
    );
    if (!match) {
      this.controlFocusRingMesh.visible = false;
      return;
    }
    this.controlFocusRingMesh.position.set(match.position.x, 0.008, match.position.z);
    this.controlFocusRingMesh.visible = true;
  }

  public updateDiegeticCoachAndPrompt(coachHint: string | null, turnPrompt: string): void {
    const cleanCoach = coachHint?.trim() || null;
    const cleanPrompt = turnPrompt.trim();
    if (this.activeCoachHint !== cleanCoach) {
      this.activeCoachHint = cleanCoach;
      this.lastScorepadHash = ''; // Trigger Scorepad ink refresh with Loupe Coach note
    }
    this.loupeHaloMesh.visible = Boolean(cleanCoach) && Boolean(this.tableModelRoot?.visible);

    const activeText = cleanCoach ?? cleanPrompt;
    if (!activeText || !this.tableModelRoot?.visible) {
      this.promptMesh.visible = false;
      return;
    }
    this.promptMesh.visible = true;
    const key = `${cleanCoach ? 'COACH:' : 'TURN:'}${activeText}`;
    if (key === this.lastPromptKey) return;
    this.lastPromptKey = key;

    const ctx = this.promptCanvas.getContext('2d')!;
    const w = this.promptCanvas.width;
    const h = this.promptCanvas.height;
    ctx.clearRect(0, 0, w, h);

    // Deckle-edged toasted vellum slip with antique brass corner pins lying directly on the tabletop
    ctx.fillStyle = cleanCoach ? 'rgba(249, 238, 208, 0.96)' : 'rgba(244, 234, 212, 0.90)';
    ctx.beginPath();
    ctx.roundRect(10, 12, w - 20, h - 24, 10);
    ctx.fill();

    ctx.strokeStyle = cleanCoach ? '#B58326' : '#8B6A3A';
    ctx.lineWidth = cleanCoach ? 4.5 : 3;
    ctx.stroke();

    for (const [px, py] of [
      [24, 26],
      [w - 24, 26],
      [24, h - 26],
      [w - 24, h - 26],
    ]) {
      ctx.fillStyle = '#C99A3B';
      ctx.beginPath();
      ctx.arc(px, py, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = cleanCoach ? '#6E181B' : '#261A10';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Word-wrap up to 2 crisp lines (convert FOCUS: prefix to clean KEYBOARD FOCUS: without double LOUPE HINT: prefix!)
    const isFocusCue = /^(FOCUS:|KEYBOARD FOCUS:)/i.test(activeText);
    const normalizedText = isFocusCue
      ? activeText.replace(/^FOCUS:\s*/i, 'KEYBOARD FOCUS: ')
      : activeText;
    const prefix = cleanCoach && !isFocusCue ? 'LOUPE HINT: ' : '';
    const full = `${prefix}${normalizedText}`;
    ctx.font = 'bold 26px Georgia, serif';
    const words = full.split(/\s+/);
    const lines: string[] = [];
    let current = '';
    const maxLineW = w - 84;
    for (const word of words) {
      const cand = current ? `${current} ${word}` : word;
      if (ctx.measureText(cand).width > maxLineW && current) {
        lines.push(current);
        current = word;
      } else {
        current = cand;
      }
    }
    if (current) lines.push(current);

    if (lines.length <= 1) {
      ctx.fillText(lines[0] ?? '', w * 0.5, h * 0.52, maxLineW);
    } else {
      ctx.font = 'bold 23px Georgia, serif';
      ctx.fillText(lines[0], w * 0.5, h * 0.36, maxLineW);
      ctx.fillText(lines.slice(1).join(' '), w * 0.5, h * 0.68, maxLineW);
    }

    this.promptTexture.needsUpdate = true;
  }

  public getSeatsForViewport(spec: TableWorldSpec, rivalCount: 1 | 2 | 3, isPortrait: boolean): SeatPoseSpec[] {
    const base = spec.seats[rivalCount];
    if (!isPortrait || rivalCount <= 1) return base;
    const xScale = rivalCount === 3 ? 0.68 : 0.78;
    return base.map((p) => ({
      seatPos: [p.seatPos[0] * xScale, p.seatPos[1], p.seatPos[2]],
      bustPos: [p.bustPos[0] * xScale, p.bustPos[1], p.bustPos[2]],
      forearmsPos: [p.forearmsPos[0] * xScale, p.forearmsPos[1], p.forearmsPos[2]],
      handAnchorPos: [p.handAnchorPos[0] * xScale, p.handAnchorPos[1], p.handAnchorPos[2]],
      rotY: p.rotY * 0.75,
    }));
  }

  public syncSeatBackVisibility(rivalCount: number, isPortrait = this.lastIsPortrait): void {
    this.lastRivalCount = rivalCount;
    this.lastIsPortrait = isPortrait;
    if (!this.tableModelRoot) return;
    const center = this.tableModelRoot.getObjectByName('SeatBack_Center');
    const left = this.tableModelRoot.getObjectByName('SeatBack_Left');
    const right = this.tableModelRoot.getObjectByName('SeatBack_Right');
    const xScale = isPortrait && rivalCount > 1 ? (rivalCount >= 3 ? 0.68 : 0.78) : 1.0;
    if (left && this.seatBackBaseX.has('SeatBack_Left')) {
      left.position.x = this.seatBackBaseX.get('SeatBack_Left')! * xScale;
    }
    if (right && this.seatBackBaseX.has('SeatBack_Right')) {
      right.position.x = this.seatBackBaseX.get('SeatBack_Right')! * xScale;
    }
    if (rivalCount <= 1) {
      if (center) center.visible = true;
      if (left) left.visible = false;
      if (right) right.visible = false;
    } else if (rivalCount === 2) {
      if (center) center.visible = false;
      if (left) left.visible = true;
      if (right) right.visible = true;
    } else {
      if (center) center.visible = true;
      if (left) left.visible = true;
      if (right) right.visible = true;
    }
  }

  public updateScorepadTexture(pad: VisualScorepadModel): void {
    const hash = JSON.stringify(pad);
    if (hash === this.lastScorepadHash) return;
    this.lastScorepadHash = hash;

    const ctx = this.scorepadCanvas.getContext('2d')!;
    const w = this.scorepadCanvas.width;
    const h = this.scorepadCanvas.height;

    // Warm cream ruled field notebook paper
    ctx.fillStyle = '#F7F0DF';
    ctx.fillRect(0, 0, w, h);

    // Subtle blue horizontal ledger rules + red left margin rule
    ctx.strokeStyle = 'rgba(72, 118, 168, 0.24)';
    ctx.lineWidth = 2;
    for (let ry = 128; ry < h - 40; ry += 58) {
      ctx.beginPath();
      ctx.moveTo(20, ry);
      ctx.lineTo(w - 20, ry);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(182, 64, 64, 0.34)';
    ctx.beginPath();
    ctx.moveTo(64, 20);
    ctx.lineTo(64, h - 20);
    ctx.stroke();

    // Handwritten graphite/ink header
    ctx.fillStyle = '#241B14';
    ctx.textAlign = 'left';
    ctx.font = 'bold 42px Georgia, serif';
    ctx.fillText(pad.gameTitle.toUpperCase(), 76, 66);

    ctx.fillStyle = '#6A523B';
    ctx.font = '600 24px Georgia, serif';
    ctx.fillText(pad.subtitle, 76, 104);

    // Player rows
    pad.rows.slice(0, 4).forEach((row, idx) => {
      const baseY = 172 + idx * 102;
      if (row.isActive) {
        ctx.fillStyle = 'rgba(212, 168, 71, 0.22)';
        ctx.fillRect(22, baseY - 38, w - 44, 86);
      }
      ctx.fillStyle = row.isLeader ? '#8F1D1D' : '#231C16';
      ctx.textAlign = 'left';
      ctx.font = 'bold 32px Georgia, serif';
      // Never chop words mid-syllable ("Captain Barn")! Abbreviate honorifics cleanly if long, and enforce pixel maxWidth clamp!
      const displayName =
        row.name.length > 14
          ? row.name.replace(/^Captain\s+/i, 'Capt. ').replace(/^Professor\s+/i, 'Prof. ')
          : row.name;
      ctx.fillText(displayName, 76, baseY, w - 188);

      ctx.textAlign = 'right';
      ctx.font = 'bold 36px Georgia, serif';
      ctx.fillText(row.scoreText, w - 30, baseY, 96);

      ctx.textAlign = 'left';
      ctx.fillStyle = '#5B4A3A';
      ctx.font = '600 21px Georgia, serif';
      ctx.fillText(row.detailText, 76, baseY + 34, w - 106);
    });

    // Footer pencil prompt (or active Loupe Coach note inked directly onto Scorepad!)
    const footerLine = this.activeCoachHint ?? pad.footerPrompt;
    ctx.fillStyle = this.activeCoachHint ? '#7C1A1D' : '#3B2C1E';
    ctx.textAlign = 'center';
    ctx.font = 'italic 600 21px Georgia, serif';
    ctx.fillText(footerLine, w * 0.5, h - 26, w - 44);

    this.scorepadTexture.needsUpdate = true;
  }

  public updatePebbleControl(visible: boolean, label: string): void {
    const pebBody = this.tableModelRoot?.getObjectByName('DiegeticPondPebble');
    const pebTop = this.tableModelRoot?.getObjectByName('DiegeticPondPebbleTop');
    if (pebBody) pebBody.visible = visible;
    if (pebTop) pebTop.visible = visible;
    if (this.pebbleProxy) this.pebbleProxy.visible = visible;
    if (!visible) return;
    this.updatePebbleTexture(label);
  }

  public updatePebbleTexture(label: string): void {
    if (label === this.lastPebbleLabel) return;
    this.lastPebbleLabel = label;

    const ctx = this.pebbleCanvas.getContext('2d')!;
    ctx.clearRect(0, 0, 128, 128);
    ctx.fillStyle = '#2B1B10';
    ctx.beginPath();
    ctx.arc(64, 64, 58, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#D9B15F';
    ctx.lineWidth = 6;
    ctx.stroke();

    ctx.fillStyle = '#FCEFD2';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 48px Georgia, serif';
    ctx.fillText(label, 64, 67);
    this.pebbleTexture.needsUpdate = true;
  }

  public updateCoinControl(coin: VisualCoinControl): void {
    this.coinArmed = coin.armed;
    if (this.coinNode) {
      this.coinNode.visible = coin.visible;
    }
    const topNode = this.tableModelRoot?.getObjectByName('DiegeticHookCoinTop');
    if (topNode) topNode.visible = coin.visible;

    const hash = `${coin.visible}|${coin.topLabel}|${coin.subLabel}|${coin.armed}|${coin.enabled}`;
    if (hash === this.lastCoinHash) return;
    this.lastCoinHash = hash;

    const ctx = this.coinCanvas.getContext('2d')!;
    ctx.clearRect(0, 0, 256, 256);

    const grad = ctx.createRadialGradient(128, 110, 16, 128, 128, 120);
    if (coin.armed) {
      grad.addColorStop(0, '#FFF5C0');
      grad.addColorStop(0.6, '#E8B84B');
      grad.addColorStop(1, '#8C5E14');
    } else if (coin.enabled) {
      grad.addColorStop(0, '#F0D58C');
      grad.addColorStop(0.7, '#B88930');
      grad.addColorStop(1, '#5E4110');
    } else {
      grad.addColorStop(0, '#9E9078');
      grad.addColorStop(1, '#4F4638');
    }

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(128, 128, 118, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = coin.armed ? '#9E1B22' : '#3E2908';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(128, 128, 102, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#241604';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 42px Georgia, serif';
    ctx.fillText(coin.topLabel, 128, 106);
    ctx.font = 'bold 34px Georgia, serif';
    ctx.fillText(coin.subLabel, 128, 156);

    this.coinTexture.needsUpdate = true;
  }

  public update(elapsedSec: number, deltaSec: number): void {
    // Gentle atmospheric mote/bubble/pollen drift
    if (this.particles.visible) {
      const posAttr = this.particles.geometry.getAttribute('position') as THREE.BufferAttribute;
      const isBubbles = this.activeWorldId === 'aquarium_slate';
      for (let i = 0; i < posAttr.count; i += 1) {
        let y = posAttr.getY(i);
        let x = posAttr.getX(i);
        y += (isBubbles ? 0.14 : 0.03) * deltaSec;
        x += Math.sin(elapsedSec * 0.8 + i) * 0.015 * deltaSec;
        if (y > 1.85) y = 0.10;
        posAttr.setXY(i, x, y);
      }
      posAttr.needsUpdate = true;
    }

    // Armed Brass Coin warm float & gentle spin
    if (this.coinNode && this.coinNode.visible) {
      this.coinNode.rotation.y = this.coinArmed ? elapsedSec * 1.8 : 0;
    }

    // Conservatory hearth subtle warmth breathe
    if (this.activeWorldId === 'conservatory_hearth') {
      const bm = this.beamMesh.material as THREE.MeshBasicMaterial;
      bm.opacity = 0.075 + Math.sin(elapsedSec * 5.3) * 0.014;
    }
  }

  private disposeObjectTree(root: THREE.Object3D): void {
    // Note: do NOT dispose shared SurfacePbrLibrary maps attached to materials; only dispose geometry & material instances!
    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.geometry?.dispose();
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mat of mats) {
          if (mat) mat.dispose();
        }
      }
    });
  }

  public dispose(): void {
    if (this.tableModelRoot) {
      this.disposeObjectTree(this.tableModelRoot);
    }
    this.backdropMesh.geometry.dispose();
    (this.backdropMesh.material as THREE.Material).dispose();
    this.backdropTexture?.dispose();
    this.floorMesh.geometry.dispose();
    (this.floorMesh.material as THREE.Material).dispose();
    this.beamMesh.geometry.dispose();
    (this.beamMesh.material as THREE.Material).dispose();
    this.particles.geometry.dispose();
    (this.particles.material as THREE.Material).dispose();
    this.moteTexture.dispose();
    this.scorepadTexture.dispose();
    this.pebbleTexture.dispose();
    this.coinTexture.dispose();
    this.promptTexture.dispose();
    this.promptMesh.geometry.dispose();
    (this.promptMesh.material as THREE.Material).dispose();
    this.loupeHaloMesh.geometry.dispose();
    (this.loupeHaloMesh.material as THREE.Material).dispose();
    this.controlFocusRingMesh.geometry.dispose();
    (this.controlFocusRingMesh.material as THREE.Material).dispose();
    this.proxyGeom.dispose();
    this.proxyMat.dispose();
  }
}

export function getWorldLightingColors(worldId: WorldId) {
  return getWorldDef(worldId);
}
