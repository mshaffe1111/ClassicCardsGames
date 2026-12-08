import * as THREE from 'three';
import type { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { getWorldDef, resolveWorldId } from '../../core/catalog';
import type { CanonicalWorldId, WorldId } from '../../core/types';
import type { VisualCoinControl, VisualScorepadModel } from '../../games/adapter';
import {
  isNavigatorOffline,
  loadOfflineSafeHtmlImage,
  lookupCachedArrayBuffer,
} from '../../pwa/offlineImages';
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
    beamOpacity: 0.07,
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
    beamOpacity: 0.08,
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
    beamOpacity: 0.07,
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
    beamOpacity: 0.07,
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
    beamOpacity: 0.06,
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
    beamOpacity: 0.07,
    particleColor: '#FFE5B2',
  },
};

export type DiegeticControlHit = 'scorepad' | 'eraser_undo' | 'brass_loupe' | 'pond_pebble' | 'hook_coin';

const FLOOR_Y = -0.74;
const WALL_BACK_Z = -1.56;
const WALL_HALF_SPAN_X = 2.85;
const WALL_FLAT_HALF_X = 2.48;

interface BackdropCropSpec {
  srcTop: number;
  srcBottom: number;
  zenithTint: string;
  midTint: string;
  baseTint: string;
}

function resolveBackdropCropSpec(url: string): BackdropCropSpec {
  if (url.includes('park_bench')) {
    return { srcTop: 0.00, srcBottom: 0.78, zenithTint: '#25331C', midTint: '#3D512E', baseTint: '#28251A' };
  }
  if (url.includes('kitchen_morning')) {
    return { srcTop: 0.00, srcBottom: 0.72, zenithTint: '#4E3C2A', midTint: '#7A5F42', baseTint: '#3A2A1D' };
  }
  if (url.includes('aquarium')) {
    return { srcTop: 0.00, srcBottom: 0.74, zenithTint: '#0A2430', midTint: '#14495C', baseTint: '#0D1E26' };
  }
  if (url.includes('hearth_lobby')) {
    return { srcTop: 0.00, srcBottom: 0.71, zenithTint: '#1E120C', midTint: '#3B2216', baseTint: '#21130D' };
  }
  if (url.includes('conservatory')) {
    return { srcTop: 0.02, srcBottom: 0.85, zenithTint: '#281912', midTint: '#4B2E1E', baseTint: '#241610' };
  }
  if (url.includes('pullman')) {
    return { srcTop: 0.00, srcBottom: 0.88, zenithTint: '#1B110D', midTint: '#2B3342', baseTint: '#1D120E' };
  }
  return { srcTop: 0.00, srcBottom: 0.77, zenithTint: '#1C110D', midTint: '#3A1F18', baseTint: '#1E120E' };
}

/**
 * Evaluates the 3-wall architectural room proscenium contour for x in [-WALL_HALF_SPAN_X .. +WALL_HALF_SPAN_X]:
 * - Straight rectilinear architectural wall across the entire central & rival stage (|x| <= 1.45m -> z = -1.56m, zero circular fishbowl warp!)
 * - Smooth C1-filleted 28-deg side-wall returns out to x = +/-2.85m so even 844x390 ultra-wide has seamless peripheral side walls.
 */
function sampleProsceniumWall(x: number): { x: number; z: number; nx: number; nz: number } {
  const ax = Math.abs(x);
  const dx = Math.max(0, ax - WALL_FLAT_HALF_X);
  const denom = 0.36 + dx;
  const z = WALL_BACK_Z + (0.52 * dx * dx) / denom;
  let dzdx = 0;
  if (dx > 0) {
    const dZ_dDx = (0.52 * (2 * dx * denom - dx * dx)) / (denom * denom);
    dzdx = x >= 0 ? dZ_dDx : -dZ_dDx;
  }
  // Inward room normal pointing toward +Z (toward table & camera)
  const invLen = 1.0 / Math.hypot(dzdx, 1.0);
  return {
    x,
    z,
    nx: -dzdx * invLen,
    nz: 1.0 * invLen,
  };
}

function createRoomFloorGeometry(cols = 56, rows = 18): THREE.BufferGeometry {
  const frontZ = 1.85;
  const vertCount = (cols + 1) * (rows + 1);
  const pos = new Float32Array(vertCount * 3);
  const norm = new Float32Array(vertCount * 3);
  const uv = new Float32Array(vertCount * 2);
  const col = new Float32Array(vertCount * 3);
  const indices: number[] = [];

  for (let ix = 0; ix <= cols; ix += 1) {
    const u = ix / cols;
    const x = -WALL_HALF_SPAN_X + u * (WALL_HALF_SPAN_X * 2);
    const wpt = sampleProsceniumWall(x);
    const zBack = wpt.z - 0.012;
    for (let iz = 0; iz <= rows; iz += 1) {
      const v = iz / rows;
      const z = zBack + v * (frontZ - zBack);
      const idx = ix * (rows + 1) + iz;
      pos[idx * 3] = x;
      pos[idx * 3 + 1] = 0;
      pos[idx * 3 + 2] = z;

      norm[idx * 3] = 0;
      norm[idx * 3 + 1] = 1;
      norm[idx * 3 + 2] = 0;

      // World-scale rectilinear planar UVs (zero circular stretching!)
      uv[idx * 2] = x * 0.24 + 0.5;
      uv[idx * 2 + 1] = z * 0.24 + 0.5;

      const r = Math.hypot(x * 0.82, z + 0.12);
      const vig = r <= 1.32 ? 1.0 : Math.max(0.58, 1.0 - ((r - 1.32) / 1.95) * 0.40);
      col[idx * 3] = vig;
      col[idx * 3 + 1] = vig;
      col[idx * 3 + 2] = vig;
    }
  }

  for (let ix = 0; ix < cols; ix += 1) {
    for (let iz = 0; iz < rows; iz += 1) {
      const a = ix * (rows + 1) + iz;
      const b = (ix + 1) * (rows + 1) + iz;
      const c = (ix + 1) * (rows + 1) + (iz + 1);
      const d = ix * (rows + 1) + (iz + 1);
      indices.push(a, d, c, a, c, b);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geom.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  geom.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geom.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geom.setIndex(indices);
  geom.computeBoundingSphere();
  return geom;
}

function createProsceniumBackdropGeometry(cols = 64): THREE.BufferGeometry {
  const yBot = FLOOR_Y + 0.11; // -0.63m (tucked cleanly behind & below top of 3D baseboard/curb!)
  const yTop = 0.86;
  const vertCount = (cols + 1) * 2;
  const pos = new Float32Array(vertCount * 3);
  const norm = new Float32Array(vertCount * 3);
  const uv = new Float32Array(vertCount * 2);
  const indices: number[] = [];

  for (let i = 0; i <= cols; i += 1) {
    const u = i / cols;
    const x = -WALL_HALF_SPAN_X + u * (WALL_HALF_SPAN_X * 2);
    const wpt = sampleProsceniumWall(x);

    const bx = wpt.x - wpt.nx * 0.024;
    const bz = wpt.z - wpt.nz * 0.024;
    const tx = wpt.x - wpt.nx * 0.34;
    const tz = wpt.z - wpt.nz * 0.34;

    const bi = i * 2;
    const ti = bi + 1;
    pos[bi * 3] = bx;
    pos[bi * 3 + 1] = yBot;
    pos[bi * 3 + 2] = bz;

    pos[ti * 3] = tx;
    pos[ti * 3 + 1] = yTop;
    pos[ti * 3 + 2] = tz;

    norm[bi * 3] = wpt.nx;
    norm[bi * 3 + 1] = 0.21;
    norm[bi * 3 + 2] = wpt.nz;
    norm[ti * 3] = wpt.nx;
    norm[ti * 3 + 1] = 0.21;
    norm[ti * 3 + 2] = wpt.nz;

    uv[bi * 2] = u;
    uv[bi * 2 + 1] = 0;
    uv[ti * 2] = u;
    uv[ti * 2 + 1] = 1;
  }

  for (let i = 0; i < cols; i += 1) {
    const b0 = i * 2;
    const t0 = b0 + 1;
    const b1 = (i + 1) * 2;
    const t1 = b1 + 1;
    indices.push(b0, b1, t1, b0, t1, t0);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geom.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  geom.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geom.setIndex(indices);
  geom.computeBoundingSphere();
  return geom;
}

function createProsceniumMoldingGeometry(
  frontOffset: number,
  backOffset: number,
  yBot: number,
  yTop: number,
  xMin = -WALL_HALF_SPAN_X,
  xMax = WALL_HALF_SPAN_X,
  segs = 52,
): THREE.BufferGeometry {
  // Cross-section loop around each station: front-bottom -> front-top -> back-top -> back-bottom
  const ringCount = segs + 1;
  const pos = new Float32Array(ringCount * 8 * 3);
  const norm = new Float32Array(ringCount * 8 * 3);
  const indices: number[] = [];

  for (let i = 0; i <= segs; i += 1) {
    const t = i / segs;
    const x = xMin + (xMax - xMin) * t;
    const wpt = sampleProsceniumWall(x);
    const fx = wpt.x + wpt.nx * frontOffset;
    const fz = wpt.z + wpt.nz * frontOffset;
    const bx = wpt.x + wpt.nx * backOffset;
    const bz = wpt.z + wpt.nz * backOffset;

    const base = i * 8;
    // Front face (normals = +inward normal)
    const setV = (slot: number, px: number, py: number, pz: number, nx: number, ny: number, nz: number) => {
      const vi = (base + slot) * 3;
      pos[vi] = px;
      pos[vi + 1] = py;
      pos[vi + 2] = pz;
      norm[vi] = nx;
      norm[vi + 1] = ny;
      norm[vi + 2] = nz;
    };
    setV(0, fx, yBot, fz, wpt.nx, 0, wpt.nz);
    setV(1, fx, yTop, fz, wpt.nx, 0, wpt.nz);
    // Top cap (normals = +Y)
    setV(2, fx, yTop, fz, 0, 1, 0);
    setV(3, bx, yTop, bz, 0, 1, 0);
    // Back face (normals = -inward normal)
    setV(4, bx, yTop, bz, -wpt.nx, 0, -wpt.nz);
    setV(5, bx, yBot, bz, -wpt.nx, 0, -wpt.nz);
    // Chamfered top-front highlight lip
    setV(6, fx, yTop - Math.min(0.008, (yTop - yBot) * 0.22), fz, wpt.nx * 0.7, 0.7, wpt.nz * 0.7);
    setV(7, fx - wpt.nx * 0.006, yTop, fz - wpt.nz * 0.006, wpt.nx * 0.7, 0.7, wpt.nz * 0.7);
  }

  for (let i = 0; i < segs; i += 1) {
    const a = i * 8;
    const b = (i + 1) * 8;
    // Front vertical face (0..6)
    indices.push(a + 0, b + 0, b + 6, a + 0, b + 6, a + 6);
    // Bevel lip (6..7)
    indices.push(a + 6, b + 6, b + 7, a + 6, b + 7, a + 7);
    // Top ledge (7..3)
    indices.push(a + 7, b + 7, b + 3, a + 7, b + 3, a + 3);
    // Back face (4..5)
    indices.push(a + 4, b + 4, b + 5, a + 4, b + 5, a + 5);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geom.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  geom.setIndex(indices);
  return geom;
}

/**
 * Merges static non-interactive meshes sharing the same material inside a group into 1 BufferGeometry per material
 * (keeps 3D room wainscoting / stone terrace curbs / brass gallery balustrades at <= 2 draw calls total!).
 */
function compactArchitecturalGroup(group: THREE.Group): void {
  group.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const relMat = new THREE.Matrix4();
  const buckets = new Map<THREE.Material, { geoms: THREE.BufferGeometry[]; meshes: THREE.Mesh[] }>();

  group.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh || Array.isArray(mesh.material) || !mesh.geometry) return;
    let b = buckets.get(mesh.material);
    if (!b) {
      b = { geoms: [], meshes: [] };
      buckets.set(mesh.material, b);
    }
    relMat.multiplyMatrices(invRoot, mesh.matrixWorld);
    const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    g.applyMatrix4(relMat);
    b.geoms.push(g);
    b.meshes.push(mesh);
  });

  for (const [mat, b] of buckets.entries()) {
    let totalVerts = 0;
    for (const g of b.geoms) totalVerts += g.getAttribute('position').count;
    const pos = new Float32Array(totalVerts * 3);
    const norm = new Float32Array(totalVerts * 3);
    const uv = new Float32Array(totalVerts * 2);
    const col = new Float32Array(totalVerts * 3);
    let vOff = 0;

    for (const g of b.geoms) {
      const pAttr = g.getAttribute('position') as THREE.BufferAttribute;
      const nAttr = g.getAttribute('normal') as THREE.BufferAttribute | undefined;
      const cAttr = g.getAttribute('color') as THREE.BufferAttribute | undefined;
      pos.set(pAttr.array as ArrayLike<number>, vOff * 3);
      if (nAttr && nAttr.itemSize === 3) {
        norm.set(nAttr.array as ArrayLike<number>, vOff * 3);
      }
      for (let i = 0; i < pAttr.count; i += 1) {
        const px = pAttr.getX(i);
        const py = pAttr.getY(i);
        const pz = pAttr.getZ(i);
        uv[(vOff + i) * 2] = (px + pz) * 0.85;
        uv[(vOff + i) * 2 + 1] = py * 0.85;
        if (cAttr) {
          col[(vOff + i) * 3] = cAttr.getX(i);
          col[(vOff + i) * 3 + 1] = cAttr.getY(i);
          col[(vOff + i) * 3 + 2] = cAttr.getZ(i);
        } else {
          col[(vOff + i) * 3] = 1;
          col[(vOff + i) * 3 + 1] = 1;
          col[(vOff + i) * 3 + 2] = 1;
        }
      }
      vOff += pAttr.count;
      g.dispose();
    }

    for (const m of b.meshes) {
      m.geometry.dispose();
      m.removeFromParent();
    }

    const merged = new THREE.BufferGeometry();
    merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    merged.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
    merged.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    merged.setAttribute('color', new THREE.BufferAttribute(col, 3));
    merged.computeBoundingSphere();

    const mergedMesh = new THREE.Mesh(merged, mat);
    mergedMesh.castShadow = false;
    mergedMesh.receiveShadow = true;
    group.add(mergedMesh);
  }
}

function tintGeometry(geom: THREE.BufferGeometry, hexColor: string, aoBottom = 0.72): THREE.BufferGeometry {
  const c = new THREE.Color(hexColor);
  const pos = geom.getAttribute('position') as THREE.BufferAttribute;
  geom.computeBoundingBox();
  const minY = geom.boundingBox?.min.y ?? -0.5;
  const maxY = geom.boundingBox?.max.y ?? 0.5;
  const spanY = Math.max(0.01, maxY - minY);
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i += 1) {
    const t = Math.max(0, Math.min(1, (pos.getY(i) - minY) / spanY));
    const shade = aoBottom + (1.0 - aoBottom) * Math.pow(t, 0.55);
    colors[i * 3] = c.r * shade;
    colors[i * 3 + 1] = c.g * shade;
    colors[i * 3 + 2] = c.b * shade;
  }
  geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return geom;
}

export class WorldTableStageController {
  private readonly root = new THREE.Group();
  private readonly loader: GLTFLoader;
  private readonly pbrLibrary: SurfacePbrLibrary;
  private readonly maxAnisotropy: number;
  private readonly texLoader = new THREE.TextureLoader();

  private activeWorldId: CanonicalWorldId | null = null;
  private floorWorldOverride: CanonicalWorldId | null = null;
  private builtArchWorldId: CanonicalWorldId | null = null;
  private tableModelRoot: THREE.Group | null = null;
  private lastRivalCount = 1;
  private lastIsPortrait = false;
  private lastIsLobby = false;
  private seatBackBaseX = new Map<string, number>();
  private seatBackBaseY = new Map<string, number>();

  private backdropMesh: THREE.Mesh;
  private backdropTexture: THREE.Texture | null = null;
  private currentBackdropUrl = '';
  private currentBackdropIsFallback = false;
  private pendingBackdropUrl = '';

  // Lit, shadow-receiving 3D architectural room floor + rectangular parlor rug + multi-leg contact AO + 3D wainscoting/balustrade!
  private floorMesh: THREE.Mesh;
  private rugMesh: THREE.Mesh;
  private contactAoMesh: THREE.Mesh;
  private readonly roomArchGroup = new THREE.Group();
  private readonly archPrimaryMat: THREE.MeshStandardMaterial;
  private readonly archMetalMat: THREE.MeshStandardMaterial;

  private beamMesh: THREE.Mesh;
  private particles: THREE.Points;
  private moteTexture: THREE.CanvasTexture;
  private particleScale = 1.0;

  // Live dynamic 512x768 Atlas CanvasTexture mapped onto DiegeticScorepadPage + EraserUndo + LoupeHint (1 draw call!)
  private readonly scorepadCanvas = document.createElement('canvas');
  private readonly scorepadTexture: THREE.CanvasTexture;
  private lastScorepadHash = '';
  private activeCoachHint: string | null = null;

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

    // 1. Opaque Depth-Writing 3-Wall Filleted Scenic Vista Proscenium (tucked cleanly behind 3D baseboard/terrace curb — ZERO floor overwrite, ZERO circular fishbowl warp!)
    const prosceniumGeom = createProsceniumBackdropGeometry(64);
    const prosceniumMat = new THREE.MeshBasicMaterial({
      color: '#FFFFFF',
      side: THREE.FrontSide,
      depthWrite: true,
    });
    this.backdropMesh = new THREE.Mesh(prosceniumGeom, prosceniumMat);
    this.root.add(this.backdropMesh);

    // 1B. Real Lit, Shadow-Receiving 3D Architectural Room Floor at y = -0.74m (rectilinear UVs, bounded precisely at room walls!)
    const floorGeom = createRoomFloorGeometry(56, 18);
    const floorMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      vertexColors: true,
      roughness: 0.46,
      metalness: 0.03,
    });
    this.floorMesh = new THREE.Mesh(floorGeom, floorMat);
    this.floorMesh.position.set(0, FLOOR_Y, 0);
    this.floorMesh.receiveShadow = true;
    this.root.add(this.floorMesh);

    // 1C. Rectangular Woven Heirloom Parlor / Farmhouse Rug (only visible in indoor wood-plank venues!)
    const rugGeom = new THREE.PlaneGeometry(2.38, 1.74);
    rugGeom.rotateX(-Math.PI * 0.5);
    const rugMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      transparent: true,
      alphaTest: 0.02,
      roughness: 0.90,
      metalness: 0.01,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.rugMesh = new THREE.Mesh(rugGeom, rugMat);
    this.rugMesh.position.set(0, FLOOR_Y + 0.0022, -0.08);
    this.rugMesh.receiveShadow = true;
    this.rugMesh.visible = false;
    this.root.add(this.rugMesh);

    // 1D. World-Accurate Multi-Footprint Table-Leg & Chair-Leg Contact Ambient Occlusion Decal
    const aoGeom = new THREE.PlaneGeometry(2.60, 2.40);
    aoGeom.rotateX(-Math.PI * 0.5);
    const aoMat = new THREE.MeshBasicMaterial({
      color: '#FFFFFF',
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    this.contactAoMesh = new THREE.Mesh(aoGeom, aoMat);
    this.contactAoMesh.position.set(0, FLOOR_Y + 0.0045, -0.15);
    this.contactAoMesh.renderOrder = 1;
    this.root.add(this.contactAoMesh);

    // 1E. 3D Architectural Room Wainscoting / Stone Terrace Curb / Art Deco Gallery Balustrade (<= 2 draw calls!)
    this.roomArchGroup.name = 'RoomArchitecturalPerimeter';
    this.archPrimaryMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      vertexColors: true,
      roughness: 0.62,
      metalness: 0.03,
    });
    this.archMetalMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      vertexColors: true,
      roughness: 0.26,
      metalness: 0.88,
    });
    this.root.add(this.roomArchGroup);

    // 2. Soft Feathered Volumetric Sunbeam / Chandelier Glow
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
      opacity: 0.07,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.beamMesh = new THREE.Mesh(beamGeom, beamMat);
    this.beamMesh.position.set(0.28, 1.35, -0.35);
    this.beamMesh.rotation.z = 0.24;
    this.root.add(this.beamMesh);

    // 3. Atmospheric Natural Particles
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

    // Live 512x768 Atlas CanvasTexture for 3D Scorepad (0..640) + Undo Blotter (0..256, 640..768) + Loupe Hint Tag (256..512, 640..768)
    this.scorepadCanvas.width = 512;
    this.scorepadCanvas.height = 768;
    this.paintToolsAtlasFooter(this.scorepadCanvas.getContext('2d')!);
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

    // Diegetic 3D Tabletop Vellum & Brass Prompt Slip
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

  private paintToolsAtlasFooter(ctx: CanvasRenderingContext2D): void {
    // Bottom-left [0..256, 640..768]: Gilded Brass & Ebony 'UNDO' Blotter Plaque
    const grad = ctx.createLinearGradient(0, 640, 0, 768);
    grad.addColorStop(0, '#ECC97A');
    grad.addColorStop(0.5, '#C89940');
    grad.addColorStop(1, '#8E641E');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 640, 256, 128);

    ctx.fillStyle = '#22160C';
    ctx.beginPath();
    ctx.roundRect(14, 652, 228, 104, 14);
    ctx.fill();
    ctx.strokeStyle = '#E8C26B';
    ctx.lineWidth = 5;
    ctx.stroke();

    ctx.fillStyle = '#FCEFD2';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 48px Georgia, serif';
    ctx.fillText('UNDO', 128, 706);

    // Bottom-right [256..512, 640..768]: Engraved Brass & Ebony 'HINT' Collar Tag
    ctx.fillStyle = '#20150D';
    ctx.fillRect(256, 640, 256, 128);
    ctx.strokeStyle = '#E4BC64';
    ctx.lineWidth = 8;
    ctx.strokeRect(264, 648, 240, 112);

    ctx.fillStyle = '#FCEFD2';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 54px Georgia, serif';
    ctx.fillText('HINT', 384, 706);
  }

  private disposeRoomArchChildren(): void {
    for (const child of [...this.roomArchGroup.children]) {
      const m = child as THREE.Mesh;
      if (m.isMesh) m.geometry?.dispose();
      child.removeFromParent();
    }
  }

  /**
   * Builds and compacts the venue-authentic 3-wall rectilinear/filleted 3D architectural room perimeter
   * grounded flush on FLOOR_Y = -0.74m so the 3D floor meets the perspective-matched room/terrace vista cleanly
   * with ZERO circular hot-tub rings and <= 2 draw calls!
   */
  private rebuildRoomArchitecture(worldId: CanonicalWorldId): void {
    if (this.builtArchWorldId === worldId && this.roomArchGroup.children.length > 0) {
      return;
    }
    this.disposeRoomArchChildren();
    this.builtArchWorldId = worldId;

    this.pbrLibrary.bindMaterialToKind('brushed_metal', this.archMetalMat);
    const useStone =
      worldId === 'park_bench' ||
      worldId === 'aquarium_slate' ||
      worldId === 'conservatory_hearth';
    this.pbrLibrary.bindMaterialToKind(useStone ? 'honed_stone' : 'wood_grain', this.archPrimaryMat);

    if (worldId === 'park_bench') {
      // Straight Dressed Sandstone Lakeside Terrace Coping Curb (open across central pond/bridge/willow vista!) + Outer Wing Piers
      const plinth = new THREE.Mesh(
        tintGeometry(createProsceniumMoldingGeometry(0.055, -0.05, FLOOR_Y, FLOOR_Y + 0.105), '#685F4F', 0.68),
        this.archPrimaryMat,
      );
      const coping = new THREE.Mesh(
        tintGeometry(createProsceniumMoldingGeometry(0.070, -0.055, FLOOR_Y + 0.105, FLOOR_Y + 0.148), '#837762', 0.82),
        this.archPrimaryMat,
      );
      this.roomArchGroup.add(plinth, coping);

      for (const px of [-2.48, -1.78, 1.78, 2.48]) {
        const wpt = sampleProsceniumWall(px);
        const pier = new THREE.Mesh(
          tintGeometry(new THREE.BoxGeometry(0.16, 0.26, 0.15), '#756A58', 0.72),
          this.archPrimaryMat,
        );
        pier.position.set(wpt.x + wpt.nx * 0.02, FLOOR_Y + 0.13, wpt.z + wpt.nz * 0.02);
        pier.rotation.y = Math.atan2(wpt.nx, wpt.nz);
        const cap = new THREE.Mesh(
          tintGeometry(new THREE.BoxGeometry(0.19, 0.034, 0.18), '#8D806B', 0.86),
          this.archPrimaryMat,
        );
        cap.position.set(wpt.x + wpt.nx * 0.02, FLOOR_Y + 0.275, wpt.z + wpt.nz * 0.02);
        cap.rotation.y = Math.atan2(wpt.nx, wpt.nz);
        this.roomArchGroup.add(pier, cap);
      }

      // Low wrought-iron terrace guard rails only on the outer peripheral wings (|x| >= 1.78m) so center lake view is completely unobstructed!
      for (const [x0, x1] of [
        [-2.48, -1.78],
        [1.78, 2.48],
      ] as const) {
        for (const ry of [FLOOR_Y + 0.19, FLOOR_Y + 0.25]) {
          this.roomArchGroup.add(
            new THREE.Mesh(
              tintGeometry(createProsceniumMoldingGeometry(0.024, 0.004, ry, ry + 0.018, x0, x1, 12), '#3A3F3C', 0.80),
              this.archMetalMat,
            ),
          );
        }
      }
    } else if (worldId === 'aquarium_slate') {
      // Honed Dark Marble Art Deco Gallery Curb + Sleek Open Double Antique-Brass Gallery Guardrail (see-through to kelp & fish!)
      const marbleCurb = new THREE.Mesh(
        tintGeometry(createProsceniumMoldingGeometry(0.055, -0.05, FLOOR_Y, FLOOR_Y + 0.135), '#162830', 0.68),
        this.archPrimaryMat,
      );
      const brassShoe = new THREE.Mesh(
        tintGeometry(createProsceniumMoldingGeometry(0.036, -0.02, FLOOR_Y + 0.135, FLOOR_Y + 0.156), '#B08A3E', 0.82),
        this.archMetalMat,
      );
      const midRail = new THREE.Mesh(
        tintGeometry(createProsceniumMoldingGeometry(0.024, 0.002, FLOOR_Y + 0.24, FLOOR_Y + 0.258), '#839886', 0.84),
        this.archMetalMat,
      );
      const topRail = new THREE.Mesh(
        tintGeometry(createProsceniumMoldingGeometry(0.032, -0.004, FLOOR_Y + 0.33, FLOOR_Y + 0.356), '#CE9F48', 0.88),
        this.archMetalMat,
      );
      this.roomArchGroup.add(marbleCurb, brassShoe, midRail, topRail);

      for (let i = -6; i <= 6; i += 1) {
        const px = (i / 6) * 2.52;
        const wpt = sampleProsceniumWall(px);
        const post = new THREE.Mesh(
          tintGeometry(new THREE.CylinderGeometry(0.012, 0.015, 0.19, 10), '#C29642', 0.78),
          this.archMetalMat,
        );
        post.position.set(wpt.x + wpt.nx * 0.014, FLOOR_Y + 0.245, wpt.z + wpt.nz * 0.014);
        this.roomArchGroup.add(post);
      }
    } else if (worldId === 'kitchen_morning') {
      // True-Scale Rectilinear Farmhouse Skirting Board (6.2cm low profile flush below kitchen stove & cabinets — zero balcony parapet!)
      const shoeMolding = new THREE.Mesh(
        tintGeometry(createProsceniumMoldingGeometry(0.022, -0.035, FLOOR_Y, FLOOR_Y + 0.022), '#8E643D', 0.72),
        this.archPrimaryMat,
      );
      const skirting = new THREE.Mesh(
        tintGeometry(createProsceniumMoldingGeometry(0.016, -0.035, FLOOR_Y + 0.022, FLOOR_Y + 0.064), '#CBB896', 0.86),
        this.archPrimaryMat,
      );
      this.roomArchGroup.add(shoeMolding, skirting);
    } else if (worldId === 'conservatory_hearth') {
      // Flush Honed Marble/Limestone Hearth & Conservatory Floor Skirting + Slim Brass Threshold Strip (zero theater pillars!)
      const stoneSkirting = new THREE.Mesh(
        tintGeometry(createProsceniumMoldingGeometry(0.020, -0.035, FLOOR_Y, FLOOR_Y + 0.066), '#AEA28E', 0.78),
        this.archPrimaryMat,
      );
      const brassThreshold = new THREE.Mesh(
        tintGeometry(createProsceniumMoldingGeometry(0.023, 0.012, FLOOR_Y + 0.056, FLOOR_Y + 0.066), '#C5963E', 0.90),
        this.archMetalMat,
      );
      this.roomArchGroup.add(stoneSkirting, brassThreshold);
    } else {
      // True-Scale Rectilinear Sleeper-Car Sill (pullman_express) & Mahogany Library Baseboard (velvet_club) — zero theater balcony or square blocks!
      const isPullman = worldId === 'pullman_express';
      const baseHex = isPullman ? '#331B10' : '#2C160F';
      const capHex = isPullman ? '#4A2717' : '#402116';
      const topH = isPullman ? 0.060 : 0.072;

      const baseboard = new THREE.Mesh(
        tintGeometry(createProsceniumMoldingGeometry(0.020, -0.035, FLOOR_Y, FLOOR_Y + topH * 0.74), baseHex, 0.70),
        this.archPrimaryMat,
      );
      const plinthCap = new THREE.Mesh(
        tintGeometry(createProsceniumMoldingGeometry(0.022, -0.035, FLOOR_Y + topH * 0.74, FLOOR_Y + topH), capHex, 0.84),
        this.archPrimaryMat,
      );
      const brassInlay = new THREE.Mesh(
        tintGeometry(createProsceniumMoldingGeometry(0.024, 0.014, FLOOR_Y + topH - 0.008, FLOOR_Y + topH), '#BC8E3A', 0.88),
        this.archMetalMat,
      );
      this.roomArchGroup.add(baseboard, plinthCap, brassInlay);
    }

    compactArchitecturalGroup(this.roomArchGroup);
  }

  private applyFloorAndRoomStage(worldId: CanonicalWorldId): void {
    const floorPbr = this.pbrLibrary.getArchitecturalFloorPbr(worldId);
    const floorMat = this.floorMesh.material as THREE.MeshStandardMaterial;
    floorMat.map = floorPbr.map;
    floorMat.normalMap = floorPbr.normalMap;
    floorMat.roughnessMap = floorPbr.roughnessMap ?? null;
    floorMat.normalScale.set(floorPbr.normalScale, floorPbr.normalScale);
    floorMat.roughness = floorPbr.roughness;
    floorMat.metalness = floorPbr.metalness;
    floorMat.needsUpdate = true;

    const rugTex = this.pbrLibrary.getParlorRugTexture(worldId);
    if (rugTex) {
      const rugMat = this.rugMesh.material as THREE.MeshStandardMaterial;
      rugMat.map = rugTex;
      rugMat.needsUpdate = true;
      this.rugMesh.visible = true;
    } else {
      this.rugMesh.visible = false;
    }

    const aoMat = this.contactAoMesh.material as THREE.MeshBasicMaterial;
    aoMat.map = this.pbrLibrary.getTableContactShadowTexture(worldId);
    aoMat.needsUpdate = true;

    this.rebuildRoomArchitecture(worldId);
  }

  public setVisible(visible: boolean): void {
    this.root.visible = visible;
  }

  public setFloorWorldOverride(worldId: CanonicalWorldId | null): void {
    const prevEffective = this.floorWorldOverride ?? this.activeWorldId ?? 'park_bench';
    this.floorWorldOverride = worldId;
    const effective = worldId ?? this.activeWorldId ?? 'park_bench';
    if (prevEffective === effective && this.builtArchWorldId === effective) {
      const mat = this.floorMesh.material as THREE.MeshStandardMaterial;
      if (mat.map) return;
    }
    this.applyFloorAndRoomStage(effective);
  }

  public getBackdropState(): { url: string; isFallback: boolean } {
    return {
      url: this.currentBackdropUrl,
      isFallback: this.currentBackdropIsFallback,
    };
  }

  private applyAtmosphericFallbackBackdrop(backdropUrl: string): void {
    const outW = 512;
    const outH = 256;
    const crop = resolveBackdropCropSpec(backdropUrl);
    const c = document.createElement('canvas');
    c.width = outW;
    c.height = outH;
    const ctx = c.getContext('2d')!;

    const vertGrad = ctx.createLinearGradient(0, 0, 0, outH);
    vertGrad.addColorStop(0.0, crop.zenithTint);
    vertGrad.addColorStop(0.54, crop.midTint);
    vertGrad.addColorStop(1.0, crop.baseTint);
    ctx.fillStyle = vertGrad;
    ctx.fillRect(0, 0, outW, outH);

    const centerGlow = ctx.createRadialGradient(
      outW * 0.5,
      outH * 0.54,
      outW * 0.04,
      outW * 0.5,
      outH * 0.54,
      outW * 0.44,
    );
    centerGlow.addColorStop(0.0, 'rgba(255, 232, 186, 0.16)');
    centerGlow.addColorStop(1.0, 'rgba(12, 8, 5, 0.0)');
    ctx.fillStyle = centerGlow;
    ctx.fillRect(0, 0, outW, outH);

    const leftWingGrad = ctx.createLinearGradient(0, 0, Math.round(outW * 0.16), 0);
    leftWingGrad.addColorStop(0.0, 'rgba(14, 9, 6, 0.56)');
    leftWingGrad.addColorStop(1.0, 'rgba(14, 9, 6, 0.0)');
    ctx.fillStyle = leftWingGrad;
    ctx.fillRect(0, 0, Math.round(outW * 0.16), outH);

    const rightWingGrad = ctx.createLinearGradient(Math.round(outW * 0.84), 0, outW, 0);
    rightWingGrad.addColorStop(0.0, 'rgba(14, 9, 6, 0.0)');
    rightWingGrad.addColorStop(1.0, 'rgba(14, 9, 6, 0.56)');
    ctx.fillStyle = rightWingGrad;
    ctx.fillRect(Math.round(outW * 0.84), 0, Math.round(outW * 0.16), outH);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter;

    const old = this.backdropTexture;
    this.backdropTexture = tex;
    this.currentBackdropUrl = backdropUrl;
    this.currentBackdropIsFallback = true;
    this.pendingBackdropUrl = '';
    const mat = this.backdropMesh.material as THREE.MeshBasicMaterial;
    mat.map = tex;
    mat.needsUpdate = true;
    if (old && old !== tex) old.dispose();
  }

  public setBackdropOverride(backdropUrl: string): void {
    if (
      (this.currentBackdropUrl === backdropUrl &&
        this.backdropTexture !== null &&
        (!this.currentBackdropIsFallback || isNavigatorOffline())) ||
      this.pendingBackdropUrl === backdropUrl
    ) {
      return;
    }
    this.pendingBackdropUrl = backdropUrl;
    const applyLoadedBackdrop = (loadedTex: THREE.Texture) => {
      if (this.pendingBackdropUrl !== backdropUrl) {
        loadedTex.dispose();
        return;
      }
      const shortEdge =
        typeof window !== 'undefined'
          ? Math.min(window.innerWidth || 1280, window.innerHeight || 800)
          : 800;
      const outW = shortEdge <= 500 ? 1024 : 1536;
      const outH = shortEdge <= 500 ? 512 : 768;
      const img = loadedTex.image as HTMLImageElement | undefined;

      let tex: THREE.Texture = loadedTex;
      if (img && img.width > 0 && img.height > 0) {
        const crop = resolveBackdropCropSpec(backdropUrl);
        const sy = Math.round(img.height * crop.srcTop);
        const sh = Math.max(16, Math.round(img.height * (crop.srcBottom - crop.srcTop)));

        const c = document.createElement('canvas');
        c.width = outW;
        c.height = outH;
        const ctx = c.getContext('2d')!;

        // 1. Base atmospheric room zenith/ceiling shadow + seamless 1D vertical color continuation (ZERO upside-down mirror flip!)
        ctx.fillStyle = crop.zenithTint;
        ctx.fillRect(0, 0, outW, outH);

        const vistaTopY = Math.round(outH * 0.26);
        const vistaH = outH - vistaTopY;
        const centerX = Math.round(outW * 0.10);
        const centerW = outW - centerX * 2;
        const sideSrcW = Math.max(8, Math.round(img.width * 0.06));
        const topBandSrcH = Math.max(4, Math.round(sh * 0.025));

        // Extend top-most horizontal color strip smoothly upward into upper ceiling/canopy vault (only visible in L1 Wide!)
        ctx.drawImage(img, 0, sy, img.width, topBandSrcH, centerX, 0, centerW, vistaTopY + 8);
        ctx.drawImage(img, 0, sy, sideSrcW, topBandSrcH, 0, 0, centerX + 4, vistaTopY + 8);
        ctx.drawImage(img, img.width - sideSrcW, sy, sideSrcW, topBandSrcH, centerX + centerW - 4, 0, centerX + 4, vistaTopY + 8);

        // 2. Upright Horizon-Matched Scenic Vista across central 16:9 proscenium bay + subtle wing side-wall extensions for 844x390 ultra-wide!
        ctx.drawImage(img, 0, sy, sideSrcW, sh, 0, vistaTopY, centerX + 4, vistaH);
        ctx.drawImage(img, img.width - sideSrcW, sy, sideSrcW, sh, centerX + centerW - 4, vistaTopY, centerX + 4, vistaH);
        ctx.drawImage(img, 0, sy, img.width, sh, centerX, vistaTopY, centerW, vistaH);

        // Soft peripheral wing vignette so 30-deg side-wall returns recess naturally into cozy parlor shadow
        const leftWingGrad = ctx.createLinearGradient(0, 0, centerX + Math.round(outW * 0.05), 0);
        leftWingGrad.addColorStop(0.0, 'rgba(14, 9, 6, 0.56)');
        leftWingGrad.addColorStop(0.7, 'rgba(14, 9, 6, 0.22)');
        leftWingGrad.addColorStop(1.0, 'rgba(14, 9, 6, 0.0)');
        ctx.fillStyle = leftWingGrad;
        ctx.fillRect(0, 0, centerX + Math.round(outW * 0.05), outH);

        const rightWingGrad = ctx.createLinearGradient(outW - centerX - Math.round(outW * 0.05), 0, outW, 0);
        rightWingGrad.addColorStop(0.0, 'rgba(14, 9, 6, 0.0)');
        rightWingGrad.addColorStop(0.3, 'rgba(14, 9, 6, 0.22)');
        rightWingGrad.addColorStop(1.0, 'rgba(14, 9, 6, 0.56)');
        ctx.fillStyle = rightWingGrad;
        ctx.fillRect(outW - centerX - Math.round(outW * 0.05), 0, centerX + Math.round(outW * 0.05), outH);

        // Smooth atmospheric ceiling/sky zenith fade across upper vault (zero sharp seam!)
        const zenithGrad = ctx.createLinearGradient(0, 0, 0, vistaTopY + Math.round(outH * 0.08));
        zenithGrad.addColorStop(0.0, crop.zenithTint);
        zenithGrad.addColorStop(0.68, 'rgba(16, 11, 8, 0.34)');
        zenithGrad.addColorStop(1.0, 'rgba(16, 11, 8, 0.0)');
        ctx.fillStyle = zenithGrad;
        ctx.fillRect(0, 0, outW, vistaTopY + Math.round(outH * 0.08));

        // Subtle floor-wall ambient contact shadow behind 3D baseboard
        const baseGrad = ctx.createLinearGradient(0, outH - Math.round(outH * 0.08), 0, outH);
        baseGrad.addColorStop(0.0, 'rgba(0, 0, 0, 0.0)');
        baseGrad.addColorStop(1.0, crop.baseTint);
        ctx.fillStyle = baseGrad;
        ctx.fillRect(0, outH - Math.round(outH * 0.08), outW, Math.round(outH * 0.08));

        loadedTex.dispose();
        tex = new THREE.CanvasTexture(c);
      }

      tex.colorSpace = THREE.SRGBColorSpace;
      tex.generateMipmaps = false;
      tex.minFilter = THREE.LinearFilter;
      const old = this.backdropTexture;
      this.backdropTexture = tex;
      this.currentBackdropUrl = backdropUrl;
      this.currentBackdropIsFallback = false;
      this.pendingBackdropUrl = '';
      const mat = this.backdropMesh.material as THREE.MeshBasicMaterial;
      mat.map = tex;
      mat.needsUpdate = true;
      if (old && old !== tex) old.dispose();
    };

    const handleBackdropMissing = () => {
      if (this.pendingBackdropUrl === backdropUrl) {
        this.applyAtmosphericFallbackBackdrop(backdropUrl);
      }
    };

    if (isNavigatorOffline()) {
      void loadOfflineSafeHtmlImage(backdropUrl).then((img) => {
        if (!img) {
          handleBackdropMissing();
          return;
        }
        const offlineTex = new THREE.Texture(img);
        offlineTex.needsUpdate = true;
        applyLoadedBackdrop(offlineTex);
      });
      return;
    }

    this.texLoader.load(backdropUrl, applyLoadedBackdrop, undefined, handleBackdropMissing);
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

  private async loadWorldGltfOfflineSafe(glbUrl: string): Promise<THREE.Group | null> {
    if (isNavigatorOffline() && typeof caches !== 'undefined') {
      let buf = await lookupCachedArrayBuffer(glbUrl);
      if (!buf && glbUrl !== './models/park_bench_table.glb') {
        buf = await lookupCachedArrayBuffer('./models/park_bench_table.glb');
      }
      if (!buf) return null;
      try {
        return await new Promise<THREE.Group>((resolve, reject) => {
          this.loader.parse(
            buf!,
            '',
            (gltf) => resolve(gltf.scene),
            (err) => reject(err),
          );
        });
      } catch {
        return null;
      }
    }

    try {
      const gltf = await this.loader.loadAsync(glbUrl);
      return gltf.scene;
    } catch {
      return null;
    }
  }

  public async setWorld(worldId: WorldId): Promise<TableWorldSpec> {
    const canonical = resolveWorldId(worldId);
    const spec = TABLE_WORLD_SPECS[canonical];
    if (this.activeWorldId === canonical && this.tableModelRoot) {
      this.setBackdropOverride(spec.backdropUrl);
      return spec;
    }

    this.activeWorldId = canonical;
    this.setBackdropOverride(spec.backdropUrl);
    this.applyFloorAndRoomStage(this.floorWorldOverride ?? canonical);

    const beamMat = this.beamMesh.material as THREE.MeshBasicMaterial;
    beamMat.color.set(spec.beamColor);
    beamMat.opacity = spec.beamOpacity;
    (this.particles.material as THREE.PointsMaterial).color.set(spec.particleColor);

    const model = await this.loadWorldGltfOfflineSafe(spec.glbUrl);
    if (!model) {
      if (this.tableModelRoot) {
        this.tableModelRoot.name = `WorldTable_${canonical}`;
        this.pbrLibrary.unbindMaterials(this.tableModelRoot);
        this.pbrLibrary.decorateGltfMaterials(
          this.tableModelRoot,
          this.pbrLibrary.getPlayfieldKindForWorld(canonical),
        );
        this.syncSeatBackVisibility(this.lastRivalCount, this.lastIsPortrait);
      }
      return spec;
    }

    if (this.tableModelRoot) {
      this.pbrLibrary.unbindMaterials(this.tableModelRoot);
      this.disposeObjectTree(this.tableModelRoot);
      this.root.remove(this.tableModelRoot);
      this.tableModelRoot = null;
    }

    model.name = `WorldTable_${canonical}`;
    this.coinNode = null;
    this.pebbleProxy = null;
    this.seatBackBaseX.clear();
    this.seatBackBaseY.clear();
    this.controlProxies.clear();

    this.pbrLibrary.decorateGltfMaterials(model, this.pbrLibrary.getPlayfieldKindForWorld(canonical));

    model.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry.computeBoundingBox();
        const scaleY = Math.abs(obj.scale.y) || 1;
        const maxY = (mesh.geometry.boundingBox?.max.y ?? 0) * scaleY;
        const minY = (mesh.geometry.boundingBox?.min.y ?? 0) * scaleY;
        const parentName = obj.parent?.name ?? '';
        const combinedName = `${parentName}_${obj.name}`;
        const mat = mesh.material as THREE.MeshStandardMaterial;
        const matName = mat?.name ?? '';
        // Cast directional shadows selectively from opaque structural table & chair timber/playfield/leather primitives
        // (keeps mobile 844x390 well below <= 42 draw calls while casting real table-leg & chair-leg shadows onto the 3D floor!)
        const isOpaqueStructuralMat =
          matName === 'MasterWoodPBR' ||
          matName === 'MasterPlayfieldPBR' ||
          matName === 'MasterStonePBR' ||
          matName === 'MasterFabricLeatherPBR';
        mesh.castShadow =
          isOpaqueStructuralMat &&
          (minY < -0.20 || maxY > 0.032) &&
          !/(Page|Face|Label|Plate|Diegetic|Top)/i.test(combinedName);
        mesh.receiveShadow = matName !== 'MasterGlassPBR';
        if (mat) {
          if (mesh.geometry.attributes.color) {
            mat.vertexColors = true;
          }
          if (
            obj.name === 'DiegeticScorepadPage' ||
            obj.name === 'DiegeticEraserTop' ||
            obj.name === 'DiegeticLoupeTop'
          ) {
            mat.map = this.scorepadTexture;
            mat.vertexColors = false;
            mat.roughness = obj.name === 'DiegeticScorepadPage' ? 0.78 : 0.40;
            mat.metalness = obj.name === 'DiegeticScorepadPage' ? 0.02 : 0.28;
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
        this.seatBackBaseY.set(obj.name, obj.position.y);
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
      this.lastScorepadHash = '';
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

    ctx.fillStyle = cleanCoach ? 'rgba(249, 238, 208, 0.96)' : 'rgba(244, 234, 212, 0.92)';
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

  public syncSeatBackVisibility(
    rivalCount: number,
    isPortrait = this.lastIsPortrait,
    isLobby = this.lastIsLobby,
  ): void {
    this.lastRivalCount = rivalCount;
    this.lastIsPortrait = isPortrait;
    this.lastIsLobby = isLobby;
    if (!this.tableModelRoot) return;
    const center = this.tableModelRoot.getObjectByName('SeatBack_Center');
    const left = this.tableModelRoot.getObjectByName('SeatBack_Left');
    const right = this.tableModelRoot.getObjectByName('SeatBack_Right');
    // [V3] Hide indoor dining chair backrests whenever on the Start Screen hub, outdoor park_bench, or underwater aquarium_slate!
    const hideAllChairs =
      isLobby ||
      this.activeWorldId === 'park_bench' ||
      this.activeWorldId === 'aquarium_slate';
    if (left) left.visible = false;
    if (right) right.visible = false;
    const hasNorthOccupant = !hideAllChairs && (rivalCount === 1 || rivalCount >= 3);
    if (center) {
      center.visible = hasNorthOccupant;
      const baseY = this.seatBackBaseY.get('SeatBack_Center') ?? 0;
      const yScale = isPortrait ? 0.54 : 0.74;
      center.scale.y = yScale;
      center.position.y = FLOOR_Y + (baseY - FLOOR_Y) * yScale;
    }
  }

  public updateScorepadTexture(pad: VisualScorepadModel): void {
    const hash = JSON.stringify(pad);
    if (hash === this.lastScorepadHash) return;
    this.lastScorepadHash = hash;

    const ctx = this.scorepadCanvas.getContext('2d')!;
    const w = this.scorepadCanvas.width;
    const h = 640;

    ctx.fillStyle = '#F7F0DF';
    ctx.fillRect(0, 0, w, h);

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

    ctx.fillStyle = '#241B14';
    ctx.textAlign = 'left';
    ctx.font = 'bold 42px Georgia, serif';
    ctx.fillText(pad.gameTitle.toUpperCase(), 76, 66);

    ctx.fillStyle = '#6A523B';
    ctx.font = '600 24px Georgia, serif';
    ctx.fillText(pad.subtitle, 76, 104);

    pad.rows.slice(0, 4).forEach((row, idx) => {
      const baseY = 172 + idx * 102;
      if (row.isActive) {
        ctx.fillStyle = 'rgba(212, 168, 71, 0.22)';
        ctx.fillRect(22, baseY - 38, w - 44, 86);
      }
      ctx.fillStyle = row.isLeader ? '#8F1D1D' : '#231C16';
      ctx.textAlign = 'left';
      ctx.font = 'bold 32px Georgia, serif';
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

    const footerLine = this.activeCoachHint ?? pad.footerPrompt;
    ctx.fillStyle = this.activeCoachHint ? '#7C1A1D' : '#3B2C1E';
    ctx.textAlign = 'center';
    ctx.font = 'italic 600 21px Georgia, serif';
    ctx.fillText(footerLine, w * 0.5, h - 26, w - 44);
    this.paintToolsAtlasFooter(ctx);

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

    if (this.coinNode && this.coinNode.visible) {
      this.coinNode.rotation.y = this.coinArmed ? elapsedSec * 1.8 : 0;
    }

    if (this.activeWorldId === 'conservatory_hearth') {
      const bm = this.beamMesh.material as THREE.MeshBasicMaterial;
      bm.opacity = 0.068 + Math.sin(elapsedSec * 5.3) * 0.014;
    }
  }

  private disposeObjectTree(root: THREE.Object3D): void {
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
      this.pbrLibrary.unbindMaterials(this.tableModelRoot);
      this.disposeObjectTree(this.tableModelRoot);
    }
    this.disposeRoomArchChildren();
    this.archPrimaryMat.dispose();
    this.archMetalMat.dispose();
    this.backdropMesh.geometry.dispose();
    (this.backdropMesh.material as THREE.Material).dispose();
    this.backdropTexture?.dispose();
    this.floorMesh.geometry.dispose();
    (this.floorMesh.material as THREE.Material).dispose();
    this.rugMesh.geometry.dispose();
    (this.rugMesh.material as THREE.Material).dispose();
    this.contactAoMesh.geometry.dispose();
    (this.contactAoMesh.material as THREE.Material).dispose();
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
