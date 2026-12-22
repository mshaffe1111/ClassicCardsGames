import * as THREE from 'three';
import type { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { getWorldDef, resolveWorldId } from '../../core/catalog';
import type {
  CanonicalWorldId,
  PokerTableAnchors,
  SeatCompass6Max,
  Suit,
  TableLayoutMode,
  WorldId,
} from '../../core/types';
import type { VisualCoinControl, VisualScorepadModel } from '../../games/adapter';
import {
  isNavigatorOffline,
  loadOfflineSafeHtmlImage,
  lookupCachedArrayBuffer,
} from '../../pwa/offlineImages';
import { IndoorLivingWorld, isSupportedIndoorLivingWorld } from './IndoorLivingWorld';
import { ParkBenchLivingWorld } from './ParkBenchLivingWorld';
import { SurfacePbrLibrary, makeSoftCircularMoteTexture } from './SurfacePbrFactory';
import type { ResolvedAtmosphereMood } from '../DirectorVisualContract';
import { withAssetVersion } from '../assetVersion';

export interface CompartmentRect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface BayCompartmentRect extends CompartmentRect {
  axis: 'horizontal' | 'vertical';
  yawRad: number;
}

export interface TableCompartmentBounds {
  centerWell: CompartmentRect;
  bays: Record<'north' | 'south' | 'west' | 'east', BayCompartmentRect>;
}

export const TABLE_COMPARTMENT_BOUNDS: TableCompartmentBounds = {
  centerWell: { minX: -0.175, maxX: 0.175, minZ: -0.120, maxZ: 0.120 },
  bays: {
    north: { minX: -0.195, maxX: 0.195, minZ: -0.285, maxZ: -0.145, axis: 'horizontal', yawRad: 0 },
    south: { minX: -0.195, maxX: 0.195, minZ: 0.145, maxZ: 0.285, axis: 'horizontal', yawRad: 0 },
    west: { minX: -0.365, maxX: -0.178, minZ: -0.195, maxZ: 0.195, axis: 'vertical', yawRad: Math.PI / 2 },
    east: { minX: 0.178, maxX: 0.365, minZ: -0.195, maxZ: 0.195, axis: 'vertical', yawRad: -Math.PI / 2 },
  },
};

export interface SeatPoseSpec {
  seatPos: [number, number, number];
  bustPos: [number, number, number];
  forearmsPos: [number, number, number];
  handAnchorPos: [number, number, number];
  rotY: number;
  betZonePos?: [number, number, number];
  stackPos?: [number, number, number];
  dealerPuckPos?: [number, number, number];
  compass6Max?: SeatCompass6Max;
}

export interface TableWorldSpec {
  id: CanonicalWorldId;
  glbUrl: string;
  backdropUrl: string;
  seats: Record<1 | 2 | 3 | 4 | 5, SeatPoseSpec[]>;
  pokerAnchors: PokerTableAnchors;
  beamColor: string;
  beamOpacity: number;
  particleColor: string;
}

export const DEFAULT_POKER_ANCHORS: PokerTableAnchors = {
  // 1.72x broadcast scale (0.68 -> 1.17) positioned at z = -0.068 so North SB puck (z = -0.232),
  // Main Pot (z = +0.058), and desktop foreground Hole Cards (z = +0.218) maintain wide-open green felt separation!
  communitySlots: [
    [-0.292, 0.0026, -0.068],
    [-0.146, 0.0026, -0.068],
    [0.0, 0.0026, -0.068],
    [0.146, 0.0026, -0.068],
    [0.292, 0.0026, -0.068],
  ],
  mainPotPos: [0.0, 0.0026, 0.058],
  sidePotPositions: [
    [-0.135, 0.0026, 0.058],
    [0.135, 0.0026, 0.058],
  ],
  communityCardScale: 1.17,
  holeCardSpacingM: 0.132,
};

export const HUMAN_SOUTH_POKER_SEAT: SeatPoseSpec = {
  seatPos: [0.0, 0.0, 0.62],
  bustPos: [0.0, 0.25, 0.54],
  forearmsPos: [0.0, 0.075, 0.38],
  handAnchorPos: [0.0, 0.075, 0.34],
  rotY: Math.PI,
  betZonePos: [0.15, 0.0026, 0.185],
  stackPos: [-0.20, 0.0026, 0.215],
  dealerPuckPos: [0.235, 0.003, 0.145],
  compass6Max: 'south',
};

const COMPASS_NORTH_SEAT: SeatPoseSpec = {
  seatPos: [0.0, 0.0, -0.62],
  bustPos: [0.0, 0.25, -0.53],
  forearmsPos: [0.0, 0.075, -0.37],
  handAnchorPos: [0.0, 0.075, -0.33],
  rotY: 0.0,
  betZonePos: [0.0, 0.0026, -0.19],
  stackPos: [0.11, 0.0026, -0.225],
  dealerPuckPos: [-0.145, 0.003, -0.232],
  compass6Max: 'north',
};

const COMPASS_WEST_SEAT: SeatPoseSpec = {
  seatPos: [-0.71, 0.0, -0.09],
  bustPos: [-0.64, 0.25, -0.02],
  forearmsPos: [-0.40, 0.075, 0.01],
  handAnchorPos: [-0.34, 0.075, 0.02],
  rotY: 0.72,
  betZonePos: [-0.25, 0.0026, 0.105],
  stackPos: [-0.32, 0.0026, 0.155],
  dealerPuckPos: [-0.332, 0.003, 0.062],
  compass6Max: 'west_near',
};

const COMPASS_EAST_SEAT: SeatPoseSpec = {
  seatPos: [0.71, 0.0, -0.09],
  bustPos: [0.64, 0.25, -0.02],
  forearmsPos: [0.40, 0.075, 0.01],
  handAnchorPos: [0.34, 0.075, 0.02],
  rotY: -0.72,
  betZonePos: [0.25, 0.0026, 0.105],
  stackPos: [0.32, 0.0026, 0.155],
  dealerPuckPos: [0.332, 0.003, 0.062],
  compass6Max: 'east_near',
};

const POKER_WEST_NEAR_SEAT: SeatPoseSpec = {
  seatPos: [-0.74, 0.0, 0.04],
  bustPos: [-0.66, 0.25, 0.04],
  forearmsPos: [-0.50, 0.075, 0.05],
  handAnchorPos: [-0.43, 0.075, 0.05],
  rotY: 1.24,
  betZonePos: [-0.25, 0.0026, 0.105],
  stackPos: [-0.32, 0.0026, 0.155],
  dealerPuckPos: [-0.332, 0.003, 0.062],
  compass6Max: 'west_near',
};

const POKER_WEST_FAR_SEAT: SeatPoseSpec = {
  seatPos: [-0.51, 0.0, -0.54],
  bustPos: [-0.46, 0.25, -0.46],
  forearmsPos: [-0.36, 0.075, -0.34],
  handAnchorPos: [-0.30, 0.075, -0.29],
  rotY: 0.22,
  betZonePos: [-0.185, 0.0026, -0.175],
  stackPos: [-0.205, 0.0026, -0.220],
  dealerPuckPos: [-0.245, 0.003, -0.145],
  compass6Max: 'west_far',
};

const POKER_NORTH_SEAT: SeatPoseSpec = {
  seatPos: [0.0, 0.0, -0.59],
  bustPos: [0.0, 0.25, -0.51],
  forearmsPos: [0.0, 0.075, -0.37],
  handAnchorPos: [0.0, 0.075, -0.33],
  rotY: 0.0,
  betZonePos: [0.0, 0.0026, -0.185],
  stackPos: [0.065, 0.0026, -0.225],
  dealerPuckPos: [-0.145, 0.003, -0.232],
  compass6Max: 'north',
};

const POKER_EAST_FAR_SEAT: SeatPoseSpec = {
  seatPos: [0.51, 0.0, -0.54],
  bustPos: [0.46, 0.25, -0.46],
  forearmsPos: [0.36, 0.075, -0.34],
  handAnchorPos: [0.30, 0.075, -0.29],
  rotY: -0.22,
  betZonePos: [0.185, 0.0026, -0.175],
  stackPos: [0.205, 0.0026, -0.220],
  dealerPuckPos: [0.245, 0.003, -0.145],
  compass6Max: 'east_far',
};

const POKER_EAST_NEAR_SEAT: SeatPoseSpec = {
  seatPos: [0.74, 0.0, 0.04],
  bustPos: [0.66, 0.25, 0.04],
  forearmsPos: [0.50, 0.075, 0.05],
  handAnchorPos: [0.43, 0.075, 0.05],
  rotY: -1.24,
  betZonePos: [0.25, 0.0026, 0.105],
  stackPos: [0.32, 0.0026, 0.155],
  dealerPuckPos: [0.332, 0.003, 0.062],
  compass6Max: 'east_near',
};

function makeCompassSeats(): Record<1 | 2 | 3 | 4 | 5, SeatPoseSpec[]> {
  return {
    1: [COMPASS_NORTH_SEAT],
    2: [COMPASS_WEST_SEAT, COMPASS_EAST_SEAT],
    3: [COMPASS_WEST_SEAT, COMPASS_NORTH_SEAT, COMPASS_EAST_SEAT],
    4: [POKER_WEST_NEAR_SEAT, POKER_WEST_FAR_SEAT, POKER_EAST_FAR_SEAT, POKER_EAST_NEAR_SEAT],
    5: [
      POKER_WEST_NEAR_SEAT,
      POKER_WEST_FAR_SEAT,
      POKER_NORTH_SEAT,
      POKER_EAST_FAR_SEAT,
      POKER_EAST_NEAR_SEAT,
    ],
  };
}

export const TABLE_WORLD_SPECS: Record<CanonicalWorldId, TableWorldSpec> = {
  park_bench: {
    id: 'park_bench',
    glbUrl: './models/park_bench_table.glb',
    backdropUrl: './art/backdrops/park_bench.webp',
    seats: makeCompassSeats(),
    pokerAnchors: DEFAULT_POKER_ANCHORS,
    beamColor: '#FFF0BA',
    beamOpacity: 0.07,
    particleColor: '#FFE8A6',
  },
  kitchen_morning: {
    id: 'kitchen_morning',
    glbUrl: './models/kitchen_morning_table.glb',
    backdropUrl: './art/backdrops/kitchen_morning.webp',
    seats: makeCompassSeats(),
    pokerAnchors: DEFAULT_POKER_ANCHORS,
    beamColor: '#FFE8BA',
    beamOpacity: 0.08,
    particleColor: '#FFF6DE',
  },
  aquarium_slate: {
    id: 'aquarium_slate',
    glbUrl: './models/aquarium_slate_table.glb',
    backdropUrl: './art/backdrops_clean/aquarium_gallery.webp',
    seats: makeCompassSeats(),
    pokerAnchors: DEFAULT_POKER_ANCHORS,
    beamColor: '#6EE2F5',
    beamOpacity: 0.07,
    particleColor: '#9FF2FF',
  },
  conservatory_hearth: {
    id: 'conservatory_hearth',
    glbUrl: './models/conservatory_hearth_table.glb',
    backdropUrl: './art/backdrops/conservatory_hearth.webp',
    seats: makeCompassSeats(),
    pokerAnchors: DEFAULT_POKER_ANCHORS,
    beamColor: '#FFD59E',
    beamOpacity: 0.07,
    particleColor: '#FFC478',
  },
  pullman_express: {
    id: 'pullman_express',
    glbUrl: './models/pullman_express_table.glb',
    backdropUrl: './art/backdrops/pullman_express.webp',
    seats: makeCompassSeats(),
    pokerAnchors: DEFAULT_POKER_ANCHORS,
    beamColor: '#FFC980',
    beamOpacity: 0.06,
    particleColor: '#BFD7F0',
  },
  velvet_club: {
    id: 'velvet_club',
    glbUrl: './models/velvet_club_table.glb',
    backdropUrl: './art/backdrops/velvet_club.webp',
    seats: makeCompassSeats(),
    pokerAnchors: DEFAULT_POKER_ANCHORS,
    beamColor: '#FFE0A3',
    beamOpacity: 0.07,
    particleColor: '#FFE5B2',
  },
};

export type DiegeticControlHit = 'scorepad' | 'eraser_undo' | 'brass_loupe' | 'pond_pebble' | 'hook_coin';

export const FLOOR_Y = -0.74;
/** BUG-053: Canonical ergonomic parlor side-chair vertical scale anchored on FLOOR_Y (-0.740m -> seat pan top = -0.2648m = 47.5cm!). */
export const SIDE_CHAIR_Y_SCALE = 1.145;
export const SIDE_CHAIR_SEAT_PAN_Y = FLOOR_Y + (-0.325 - FLOOR_Y) * SIDE_CHAIR_Y_SCALE;
const WALL_BACK_Z = -1.56;
const WALL_HALF_SPAN_X = 2.85;
const WALL_FLAT_HALF_X = 2.48;

interface TabletopPropDisc {
  cx: number;
  cz: number;
  r: number;
  matFilter?: string;
  minY?: number;
  maxY?: number;
  wholeComponent?: boolean;
  alwaysHide?: boolean;
}

/**
 * Exact tabletop decorative-prop footprints inside merged <World>StaticTable meshes (lanterns,
 * espresso cups, votive candles, call-bells, tea glasses, sugar pots, compasses) isolated with
 * >= 8mm margin from structural rails/bolsters so Blackjack shoe & discard tray never collide!
 */
const VENUE_DECORATIVE_PROP_DISCS: Readonly<
  Record<CanonicalWorldId, ReadonlyArray<TabletopPropDisc>>
> = {
  park_bench: [], // Handled via pbrLibrary.setHideParkCornerProps (also clears baked tabletop cast shadows)
  kitchen_morning: [
    { cx: -0.258, cz: -0.286, r: 0.068 },
    { cx: 0.258, cz: -0.286, r: 0.056 },
  ],
  aquarium_slate: [
    { cx: -0.254, cz: -0.258, r: 0.056 },
    { cx: 0.254, cz: -0.258, r: 0.056 },
  ],
  conservatory_hearth: [
    { cx: 0.278, cz: -0.264, r: 0.056 },
    { cx: -0.278, cz: -0.264, r: 0.064 },
    { cx: -0.214, cz: -0.324, r: 0.052 },
  ],
  pullman_express: [
    { cx: 0.264, cz: -0.296, r: 0.060, matFilter: 'MasterMetallicPBR' },
    { cx: -0.264, cz: -0.296, r: 0.060, matFilter: 'MasterMetallicPBR' },
    // Permanently hide stray Pullman boarding ticket & dark matchbox across ALL layouts (Lobby, Classic-4, Poker, Blackjack),
    // while keeping pocket watch hidden during Poker/Blackjack!
    { cx: -0.242, cz: -0.205, r: 0.082, minY: -0.004, maxY: 0.036, wholeComponent: true, alwaysHide: true },
    { cx: -0.210, cz: -0.290, r: 0.095, minY: -0.004, maxY: 0.042, wholeComponent: true, alwaysHide: true },
    { cx: 0.238, cz: -0.220, r: 0.088, minY: -0.004, maxY: 0.042, wholeComponent: true },
  ],
  velvet_club: [
    // Exact post-BUG-041 positions of coaster (-0.220,-0.204) & candle (+0.218,-0.202) using whole-component filtering (0.0% bolster clip!)
    { cx: 0.218, cz: -0.202, r: 0.056, matFilter: 'MasterMetallicPBR', wholeComponent: true },
    { cx: -0.216, cz: -0.200, r: 0.060, matFilter: 'MasterMetallicPBR', wholeComponent: true },
    { cx: -0.220, cz: -0.204, r: 0.068, minY: -0.001, maxY: 0.006, matFilter: 'MasterWoodPBR', wholeComponent: true },
    { cx: 0.218, cz: -0.202, r: 0.036, minY: 0.008, maxY: 0.060, matFilter: 'MasterWoodPBR', wholeComponent: true },
  ],
};

interface BackdropCropSpec {
  srcTop: number;
  srcBottom: number;
  zenithTint: string;
  midTint: string;
  baseTint: string;
}

function resolveBackdropCropSpec(url: string): BackdropCropSpec {
  if (url.includes('park_bench')) {
    return { srcTop: 0.00, srcBottom: 0.85, zenithTint: '#25331C', midTint: '#3D512E', baseTint: '#28251A' };
  }
  if (url.includes('kitchen_morning')) {
    return { srcTop: 0.00, srcBottom: 0.84, zenithTint: '#4E3C2A', midTint: '#7A5F42', baseTint: '#3A2A1D' };
  }
  if (url.includes('aquarium')) {
    return { srcTop: 0.00, srcBottom: 0.82, zenithTint: '#0A2430', midTint: '#14495C', baseTint: '#0D1E26' };
  }
  if (url.includes('hearth_lobby')) {
    return { srcTop: 0.00, srcBottom: 0.78, zenithTint: '#1E120C', midTint: '#3B2216', baseTint: '#21130D' };
  }
  if (url.includes('conservatory')) {
    return { srcTop: 0.00, srcBottom: 0.89, zenithTint: '#281912', midTint: '#4B2E1E', baseTint: '#241610' };
  }
  if (url.includes('pullman')) {
    return { srcTop: 0.00, srcBottom: 0.92, zenithTint: '#1B110D', midTint: '#2B3342', baseTint: '#1D120E' };
  }
  return { srcTop: 0.00, srcBottom: 0.86, zenithTint: '#1C110D', midTint: '#3A1F18', baseTint: '#1E120E' };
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

function applyFloorVertexColors(geom: THREE.BufferGeometry, bakeParkContactAo: boolean): void {
  const pos = geom.getAttribute('position') as THREE.BufferAttribute;
  const col = geom.getAttribute('color') as THREE.BufferAttribute;
  if (!pos || !col) return;

  const parkFootprints: ReadonlyArray<[number, number, number, number, number]> = [
    // [cx, cz, rx, rz, strength] — grounded physical contact AO beneath cedar table, legs & chairs!
    [0.0, 0.0, 0.72, 0.54, 0.38],     // Under-table picnic canopy shadow
    [-0.42, -0.315, 0.24, 0.24, 0.52], // Table A-frame feet
    [0.42, -0.315, 0.24, 0.24, 0.52],
    [-0.42, 0.315, 0.24, 0.24, 0.52],
    [0.42, 0.315, 0.24, 0.24, 0.52],
    [0.0, -0.62, 0.30, 0.26, 0.36],    // North chair
    [-0.68, -0.13, 0.36, 0.34, 0.44],  // West heavy cedar park chair
    [0.68, -0.13, 0.36, 0.34, 0.44],   // East heavy cedar park chair
    [-0.56, 0.06, 0.24, 0.22, 0.40],   // West seated character boot floor contact AO
    [0.56, 0.06, 0.24, 0.22, 0.40],    // East seated character boot floor contact AO
    [-0.74, 0.04, 0.24, 0.22, 0.24],   // 6-max wing chairs
    [0.74, 0.04, 0.24, 0.22, 0.24],
    [-0.56, -0.50, 0.24, 0.22, 0.24],
    [0.56, -0.50, 0.24, 0.22, 0.24],
  ];

  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x * 0.82, z + 0.12);
    let shade = r <= 1.32 ? 1.0 : Math.max(0.58, 1.0 - ((r - 1.32) / 1.95) * 0.40);

    if (bakeParkContactAo) {
      let ao = 1.0;
      for (const [fx, fz, rx, rz, str] of parkFootprints) {
        const d = Math.hypot((x - fx) / rx, (z - fz) / rz);
        if (d < 1.0) {
          const w = 1.0 - d * d * (3.0 - 2.0 * d);
          ao *= 1.0 - str * w;
        }
      }
      if (z < -1.42) {
        const edgeT = Math.max(0, Math.min(1, (-1.42 - z) / 0.18));
        ao *= 1.0 - 0.18 * edgeT;
      }
      shade *= ao;
    }

    col.setXYZ(i, shade, shade, shade);
  }
  col.needsUpdate = true;
}

function createRoomFloorGeometry(
  cols = 56,
  rows = 22,
  halfSpanX = WALL_HALF_SPAN_X,
  straightBackWall = false,
  backZOverride?: number,
): THREE.BufferGeometry {
  const frontZ = 3.40;
  const vertCount = (cols + 1) * (rows + 1);
  const pos = new Float32Array(vertCount * 3);
  const norm = new Float32Array(vertCount * 3);
  const uv = new Float32Array(vertCount * 2);
  const col = new Float32Array(vertCount * 3);
  const indices: number[] = [];

  for (let ix = 0; ix <= cols; ix += 1) {
    const u = ix / cols;
    const x = -halfSpanX + u * (halfSpanX * 2);
    const clampedX = Math.max(-WALL_HALF_SPAN_X, Math.min(WALL_HALF_SPAN_X, x));
    const zBack =
      typeof backZOverride === 'number'
        ? backZOverride
        : straightBackWall
          ? WALL_BACK_Z - 0.012
          : sampleProsceniumWall(clampedX).z - 0.012;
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
  applyFloorVertexColors(geom, false);
  geom.setIndex(indices);
  geom.computeBoundingSphere();
  return geom;
}

function createProsceniumBackdropGeometry(cols = 64): THREE.BufferGeometry {
  // Full 2.52m architectural ceiling height (-0.66m .. +1.86m -> true 16:9 room proportion across seated eye-level & free-look orbit!)
  const yBot = FLOOR_Y + 0.08;
  const yTop = 1.86;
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
    const tx = wpt.x - wpt.nx * 0.16;
    const tz = wpt.z - wpt.nz * 0.16;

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
 * Sweeps a beveled architectural wainscoting / brass skirting molding smoothly along
 * IndoorLivingWorld's curved cyclorama arc (R = 15.0m, centerZ = 12.45m, front apex z = -2.55m),
 * completely eliminating floor-to-horizon Z-gaps across all camera pitches & +-0.52 rad orbits.
 */
function sampleCycloramaArc(x: number): { x: number; z: number; nx: number; nz: number } {
  const r = 15.0;
  const cz = 12.45;
  const cx = Math.max(-12.3, Math.min(12.3, x));
  const dz = Math.sqrt(Math.max(1.0, r * r - cx * cx));
  const z = cz - dz;
  // Inward radial normal pointing toward room center (0, 12.45) -> (-cx/r, +dz/r)
  return { x, z, nx: -cx / r, nz: dz / r };
}

function createCycloramaCurvedMoldingGeometry(
  frontOffset: number,
  backOffset: number,
  yBot: number,
  yTop: number,
  xMin = -6.8,
  xMax = 6.8,
  segs = 48,
): THREE.BufferGeometry {
  const ringCount = segs + 1;
  const pos = new Float32Array(ringCount * 8 * 3);
  const norm = new Float32Array(ringCount * 8 * 3);
  const indices: number[] = [];

  for (let i = 0; i <= segs; i += 1) {
    const t = i / segs;
    const x = xMin + (xMax - xMin) * t;
    const wpt = sampleCycloramaArc(x);
    const fx = wpt.x + wpt.nx * frontOffset;
    const fz = wpt.z + wpt.nz * frontOffset;
    const bx = wpt.x + wpt.nx * backOffset;
    const bz = wpt.z + wpt.nz * backOffset;

    const base = i * 8;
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
    setV(2, fx, yTop, fz, 0, 1, 0);
    setV(3, bx, yTop, bz, 0, 1, 0);
    setV(4, bx, yTop, bz, -wpt.nx, 0, -wpt.nz);
    setV(5, bx, yBot, bz, -wpt.nx, 0, -wpt.nz);
    setV(6, fx, yTop - Math.min(0.008, (yTop - yBot) * 0.24), fz, wpt.nx * 0.707, 0.707, wpt.nz * 0.707);
    setV(7, fx - wpt.nx * 0.007, yTop, fz - wpt.nz * 0.007, wpt.nx * 0.707, 0.707, wpt.nz * 0.707);
  }

  for (let i = 0; i < segs; i += 1) {
    const a = i * 8;
    const b = (i + 1) * 8;
    indices.push(a + 0, b + 0, b + 6, a + 0, b + 6, a + 6);
    indices.push(a + 6, b + 6, b + 7, a + 6, b + 7, a + 7);
    indices.push(a + 7, b + 7, b + 3, a + 7, b + 3, a + 3);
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
  private tableLayoutMode: TableLayoutMode = 'classic_4';
  private floorWorldOverride: CanonicalWorldId | null = null;
  private builtArchWorldId: CanonicalWorldId | null = null;
  private setWorldSeq = 0;
  private disposed = false;
  private tableModelRoot: THREE.Group | null = null;
  private lastRivalCount = 1;
  private activeSeatCountOverride: number | null = null;
  private overheadChairHide = false;
  private portraitNorthChairOnly = false;
  private isolateChairCompass: 'north' | 'west' | 'east' | 'none' | null = null;
  private monitorMinimalPass = false;
  private monitorSavedVis: Array<{ obj: THREE.Object3D; vis: boolean }> = [];
  private dualMainTrimActive = false;
  private dualMainSavedVis: Array<{ obj: THREE.Object3D; vis: boolean }> = [];
  private overheadHideDecorProps = false;
  private pullmanDiscardTrayVisible = true;
  private pullmanDiscardTrayTargetZ = -0.128;
  private occupiedSeats: {
    north: boolean;
    west: boolean;
    east: boolean;
    westNear: boolean;
    westFar: boolean;
    eastNear: boolean;
    eastFar: boolean;
    northMascot?: string;
    westMascot?: string;
    eastMascot?: string;
  } | null = null;
  private lastIsPortrait = false;
  private lastIsLobby = false;
  private tableDecorativePropsVisible = true;
  private hideParkWestCorner = false;
  private hideParkEastCorner = false;
  private desiredTableSteamVisible = false;
  private slamImpulseAgeSec = 0;
  private slamImpulseIntensity = 0;
  private slamImpulseOffsetY = 0;
  private readonly propFilteredIndexCache = new WeakMap<
    THREE.BufferGeometry,
    { original: THREE.BufferAttribute; filtered: THREE.BufferAttribute }
  >();
  private readonly wings6MaxMaskIndexCache = new WeakMap<
    THREE.BufferGeometry,
    { original: THREE.BufferAttribute; byMask: Map<number, THREE.BufferAttribute> }
  >();
  private readonly seatBackBaseX = new Map<string, number>();
  private readonly seatBackBaseY = new Map<string, number>();
  private readonly seatBackBaseZ = new Map<string, number>();

  private readonly parkLivingWorld: ParkBenchLivingWorld;
  private readonly indoorLivingWorld: IndoorLivingWorld;
  private readonly archTimeUniform = { value: 0 };
  private readonly archIsParkBenchUniform = { value: 0 };
  private readonly archWorldModeUniform = { value: 0 }; // 0=legacy, 1=park_bench, 2=kitchen_morning, 3=aquarium_slate, 4=conservatory_hearth, 5=pullman_express, 6=velvet_club
  private readonly floorTimeUniform = { value: 0 };
  private readonly floorIsParkUniform = { value: 0 };
  private readonly floorWorldModeUniform = { value: 0 }; // 0=legacy, 1=park_bench, 2=kitchen_morning, 3=aquarium_slate, 4=conservatory_hearth, 5=pullman_express, 6=velvet_club
  // (hasNorthChair, hasSideChairs, isPortraitTuck, is6Max)
  private readonly floorSeatFlagsUniform = { value: new THREE.Vector4(0, 0, 0, 0) };
  // (hasSideOccupantsBoots, isPortraitBoots, 0, 0)
  private readonly floorBootFlagsUniform = { value: new THREE.Vector4(0, 0, 0, 0) };
  // Exact live world-space foot sole XZ anchors from LivingPartnerRig: (frontX, frontZ, rearX, rearZ), z > 50 = inactive
  private readonly floorWestFeetUniform = { value: new THREE.Vector4(0, 99, 0, 99) };
  private readonly floorEastFeetUniform = { value: new THREE.Vector4(0, 99, 0, 99) };
  private readonly indoorFloorGeom: THREE.BufferGeometry;
  private readonly parkFloorGeom: THREE.BufferGeometry;
  private readonly livingIndoorFloorGeom: THREE.BufferGeometry;
  private readonly pullmanFloorGeom: THREE.BufferGeometry;

  private backdropMesh: THREE.Mesh;
  private backdropTexture: THREE.Texture | null = null;
  private currentBackdropUrl = '';
  private currentBackdropIsFallback = false;
  private pendingBackdropUrl = '';
  private readonly backdropTimeUniform = { value: 0 };
  private readonly backdropWorldKindUniform = { value: 0 };
  private readonly tableAmbianceMesh: THREE.Mesh;
  private readonly tableAmbianceTimeUniform = { value: 0 };
  private readonly tableAmbianceKindUniform = { value: 0 };
  private readonly tableSteamMesh: THREE.Mesh;
  private readonly tableSteamTimeUniform = { value: 0 };
  private readonly tableSteamModeUniform = { value: 0 }; // 0=hidden, 1=mug steam, 2=candle flame halo

  // Lit, shadow-receiving 3D architectural room floor + rectangular parlor rug + multi-leg contact AO + 3D wainscoting/balustrade!
  private floorMesh: THREE.Mesh;
  private rugMesh: THREE.Mesh;
  private contactAoMesh: THREE.Mesh;
  private readonly roomArchGroup = new THREE.Group();
  private readonly archPrimaryMat: THREE.MeshStandardMaterial;
  private readonly archMetalMat: THREE.MeshStandardMaterial;

  private beamMesh: THREE.Mesh;
  private beamTexture: THREE.CanvasTexture;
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

    // 1. Opaque Depth-Writing 3-Wall Filleted Scenic Vista Proscenium with Real-Time Venue Ambiance Shader!
    const prosceniumGeom = createProsceniumBackdropGeometry(64);
    const prosceniumMat = new THREE.MeshBasicMaterial({
      color: '#FFFFFF',
      side: THREE.FrontSide,
      depthWrite: true,
    });
    prosceniumMat.onBeforeCompile = (shader) => {
      shader.uniforms.uVistaTime = this.backdropTimeUniform;
      shader.uniforms.uVistaWorldKind = this.backdropWorldKindUniform;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nvarying vec2 vVistaUv;`)
        .replace('#include <uv_vertex>', `#include <uv_vertex>\nvVistaUv = uv;`);
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uVistaTime;
           uniform float uVistaWorldKind;
           varying vec2 vVistaUv;
           float vistaHash(vec2 p) {
             return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
           }`,
        )
        .replace(
          '#include <map_fragment>',
          `#ifdef USE_MAP
             vec2 vistaUv = vVistaUv;
             float wk = uVistaWorldKind;
             // 0: Park Bench — breeze-swaying upper willow canopy & subtle lower pond water shimmer (never warping boathouse!)
             if (abs(wk - 0.0) < 0.4) {
               float canopyMask = smoothstep(0.64, 0.82, vistaUv.y)
                 + smoothstep(0.42, 0.64, vistaUv.y) * (1.0 - smoothstep(0.12, 0.24, vistaUv.x) * (1.0 - smoothstep(0.78, 0.90, vistaUv.x)));
               vistaUv.x += sin(uVistaTime * 1.25 + vistaUv.y * 8.0 + vistaUv.x * 5.0) * 0.0022 * clamp(canopyMask, 0.0, 1.0);
               float pondMask = smoothstep(0.30, 0.38, vistaUv.x) * (1.0 - smoothstep(0.78, 0.86, vistaUv.x))
                              * smoothstep(0.15, 0.19, vistaUv.y) * (1.0 - smoothstep(0.24, 0.28, vistaUv.y));
               vistaUv.x += sin(vistaUv.y * 170.0 + uVistaTime * 2.5) * 0.00065 * pondMask;
             }
             // 3: Conservatory Hearth — dancing flame heat-shimmer inside left stone fireplace + breezy right garden leaves
             if (abs(wk - 3.0) < 0.4) {
               float fireZone = smoothstep(0.08, 0.14, vistaUv.x) * (1.0 - smoothstep(0.25, 0.31, vistaUv.x))
                              * smoothstep(0.08, 0.14, vistaUv.y) * (1.0 - smoothstep(0.38, 0.46, vistaUv.y));
               vistaUv.x += sin(vistaUv.y * 52.0 - uVistaTime * 7.8) * 0.0024 * fireZone;
               vistaUv.y += cos(vistaUv.x * 46.0 - uVistaTime * 6.4) * 0.0020 * fireZone;
               float gardenMask = smoothstep(0.70, 0.78, vistaUv.x) * smoothstep(0.24, 0.40, vistaUv.y) * (1.0 - smoothstep(0.76, 0.86, vistaUv.y));
               vistaUv.x += sin(uVistaTime * 1.5 + vistaUv.y * 9.0) * 0.0018 * gardenMask;
             }
             // 2: Aquarium Gallery — gentle underwater refraction ripple across turquoise tank arches
             if (abs(wk - 2.0) < 0.4) {
               float tankArch = smoothstep(0.20, 0.32, vistaUv.y) * smoothstep(0.16, 0.24, vistaUv.x) * (1.0 - smoothstep(0.76, 0.84, vistaUv.x));
               vistaUv.x += sin(vistaUv.y * 28.0 + uVistaTime * 1.4) * 0.0014 * tankArch;
             }
             vec4 sampledDiffuseColor = texture2D(map, vistaUv);

             // Additive / blended living environmental lighting & motion effects per venue:
             if (abs(wk - 0.0) < 0.4) {
               // Park pond sun-glint sparkles confined strictly to the water band below boathouse
               float pondMask = smoothstep(0.30, 0.38, vVistaUv.x) * (1.0 - smoothstep(0.78, 0.86, vVistaUv.x))
                              * smoothstep(0.15, 0.19, vVistaUv.y) * (1.0 - smoothstep(0.24, 0.28, vVistaUv.y));
               float glintWave = sin(vVistaUv.x * 165.0 + uVistaTime * 2.2) * cos(vVistaUv.y * 240.0 - uVistaTime * 2.7);
               float sparkle = pow(max(0.0, glintWave), 10.0) * pondMask;
               sampledDiffuseColor.rgb += vec3(1.0, 0.93, 0.70) * sparkle * 0.38;
               float sunPulse = 0.5 + 0.5 * sin(uVistaTime * 0.75 + vVistaUv.x * 3.0);
               sampledDiffuseColor.rgb *= 1.0 + sunPulse * 0.04 * smoothstep(0.40, 0.90, vVistaUv.y);
             } else if (abs(wk - 1.0) < 0.4) {
               // Grandma's Kitchen: swinging brass wall-clock pendulum + rising kettle steam + morning sunbeam breath
               vec2 pendPivot = vec2(0.494, 0.695);
               float swing = sin(uVistaTime * 3.14159) * 0.011;
               vec2 bobPos = vec2(pendPivot.x + swing, 0.635);
               float bobDist = length((vVistaUv - bobPos) * vec2(1.8, 1.0));
               float inClockBox = smoothstep(0.476, 0.482, vVistaUv.x) * (1.0 - smoothstep(0.506, 0.512, vVistaUv.x))
                                * smoothstep(0.615, 0.625, vVistaUv.y) * (1.0 - smoothstep(0.680, 0.692, vVistaUv.y));
               float bobGlow = (1.0 - smoothstep(0.003, 0.009, bobDist)) * inClockBox;
               sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb, vec3(0.96, 0.80, 0.42), bobGlow * 0.85);
               // Rising copper-kettle steam plume
               float steamX = (vVistaUv.x - 0.745 - sin(vVistaUv.y * 22.0 - uVistaTime * 2.4) * 0.008) / 0.032;
               float steamY = clamp((vVistaUv.y - 0.46) / 0.24, 0.0, 1.0);
               float steamWisp = exp(-steamX * steamX * 1.8) * sin(steamY * 3.14159)
                               * (0.55 + 0.45 * sin(vVistaUv.y * 34.0 - uVistaTime * 3.2));
               sampledDiffuseColor.rgb += vec3(1.0, 0.97, 0.90) * max(0.0, steamWisp) * 0.16;
               // Morning lace-window sunbeam breath
               float windowSun = smoothstep(0.12, 0.44, 1.0 - abs(vVistaUv.x - 0.27)) * smoothstep(0.32, 0.86, vVistaUv.y);
               sampledDiffuseColor.rgb += vec3(1.0, 0.92, 0.74) * windowSun * (0.03 + 0.03 * sin(uVistaTime * 0.85));
             } else if (abs(wk - 2.0) < 0.4) {
               // Aquarium Gallery: sweeping underwater caustic light shafts + gliding pelagic fish silhouettes
               float isCyanWater = clamp((sampledDiffuseColor.b - sampledDiffuseColor.r) * 2.4, 0.0, 1.0)
                                 * smoothstep(0.18, 0.30, vVistaUv.y);
               float rayA = sin((vVistaUv.x * 19.0 + vVistaUv.y * 5.5) - uVistaTime * 1.15);
               float rayB = cos((vVistaUv.x * 29.0 - vVistaUv.y * 7.2) + uVistaTime * 0.85);
               float caustics = pow(max(0.0, rayA * 0.5 + rayB * 0.5), 3.0) * isCyanWater;
               sampledDiffuseColor.rgb += vec3(0.38, 0.92, 1.0) * caustics * 0.22;
               // Gliding school of 3 pelagic fish silhouettes behind the bronze tank arches
               for (int fi = 0; fi < 3; fi++) {
                 float fIdx = float(fi);
                 float fx = fract(0.20 + fIdx * 0.27 + uVistaTime * (0.022 + fIdx * 0.005)) * 0.62 + 0.19;
                 float fy = 0.46 + fIdx * 0.11 + sin(uVistaTime * 0.9 + fIdx * 2.1) * 0.018;
                 vec2 fd = (vVistaUv - vec2(fx, fy)) / vec2(0.020, 0.0065);
                 float body = 1.0 - smoothstep(0.65, 1.05, length(fd));
                 sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb, sampledDiffuseColor.rgb * 0.56, body * isCyanWater * 0.62);
               }
             } else if (abs(wk - 3.0) < 0.4) {
               // Conservatory Hearth: crackling fire flicker & rising embers on left + warm hearth bounce
               float fireFlicker = 0.55 + 0.25 * sin(uVistaTime * 8.3) + 0.20 * cos(uVistaTime * 13.7 + 1.1);
               float hearthRegion = smoothstep(0.06, 0.13, vVistaUv.x) * (1.0 - smoothstep(0.24, 0.32, vVistaUv.x))
                                  * smoothstep(0.08, 0.14, vVistaUv.y) * (1.0 - smoothstep(0.36, 0.45, vVistaUv.y));
               float warmPixel = clamp((sampledDiffuseColor.r - sampledDiffuseColor.b) * 2.2, 0.15, 1.0);
               sampledDiffuseColor.rgb += vec3(1.0, 0.46, 0.10) * hearthRegion * warmPixel * fireFlicker * 0.32;
               // Subtle warm hearth bounce across left room stonework & bookshelves
               float hearthBounce = (1.0 - smoothstep(0.08, 0.52, vVistaUv.x)) * (1.0 - smoothstep(0.10, 0.68, vVistaUv.y));
               sampledDiffuseColor.rgb += vec3(1.0, 0.52, 0.18) * hearthBounce * (fireFlicker - 0.45) * 0.11;
             } else if (abs(wk - 4.0) < 0.4) {
               // Rainy Orient Express Pullman: trickling rain streaks strictly masked to alpine glass panes (0% indoor curtain/wood rain!)
               float paneL = smoothstep(0.392, 0.408, vVistaUv.x) * (1.0 - smoothstep(0.584, 0.596, vVistaUv.x));
               float paneR = smoothstep(0.638, 0.650, vVistaUv.x) * (1.0 - smoothstep(0.842, 0.856, vVistaUv.x));
               float inPane = clamp(paneL + paneR, 0.0, 1.0)
                            * smoothstep(0.168, 0.186, vVistaUv.y) * (1.0 - smoothstep(0.672, 0.690, vVistaUv.y));
               float isCoolGlass = smoothstep(0.012, 0.052, sampledDiffuseColor.b - max(sampledDiffuseColor.r, sampledDiffuseColor.g * 0.95)) * inPane;
               // Multi-column trickling rain streaks
               float colA = floor(vVistaUv.x * 115.0);
               float speedA = 0.22 + vistaHash(vec2(colA, 1.0)) * 0.28;
               float dropY = fract(vVistaUv.y + uVistaTime * speedA + vistaHash(vec2(colA, 2.0)));
               float colCenter = (colA + 0.5) / 115.0;
               float dxStreak = abs(vVistaUv.x - colCenter) * 115.0;
               float streak = (1.0 - smoothstep(0.08, 0.36, dxStreak))
                            * smoothstep(0.0, 0.12, dropY) * (1.0 - smoothstep(0.12, 0.55, dropY));
               // Secondary finer rain layer
               float colB = floor(vVistaUv.x * 190.0 + 0.4);
               float dropYB = fract(vVistaUv.y + uVistaTime * (0.34 + vistaHash(vec2(colB, 4.0)) * 0.30) + vistaHash(vec2(colB, 5.0)));
               float streakB = (1.0 - smoothstep(0.10, 0.42, abs((vVistaUv.x * 190.0 + 0.4) - (colB + 0.5))))
                             * smoothstep(0.0, 0.08, dropYB) * (1.0 - smoothstep(0.08, 0.38, dropYB));
               sampledDiffuseColor.rgb += vec3(0.68, 0.84, 1.0) * (streak * 0.30 + streakB * 0.20) * isCoolGlass;

               // Passing distant warm station/village lantern lights drifting outside the moving train!
               for (int li = 0; li < 3; li++) {
                 float lIdx = float(li);
                 float lx = 0.88 - fract(uVistaTime * (0.045 + lIdx * 0.011) + lIdx * 0.33) * 0.42;
                 float ly = 0.28 + lIdx * 0.075 + sin(lIdx * 3.7) * 0.03;
                 float dLantern = length((vVistaUv - vec2(lx, ly)) * vec2(1.35, 1.0));
                 float bokeh = pow(max(0.0, 1.0 - dLantern / 0.048), 2.2);
                 sampledDiffuseColor.rgb += vec3(1.0, 0.72, 0.32) * bokeh * isCoolGlass * 0.34;
               }
               // Warm silk compartment wall-lamp breath
               float sconceDist = length((vVistaUv - vec2(0.28, 0.58)) * vec2(1.3, 1.0));
               float sconcePulse = 0.5 + 0.5 * sin(uVistaTime * 3.1);
               sampledDiffuseColor.rgb += vec3(1.0, 0.76, 0.38) * max(0.0, 1.0 - sconceDist / 0.18) * (0.04 + 0.04 * sconcePulse);
             } else if (abs(wk - 5.0) < 0.4) {
               // Velvet Parlor Club: warm flickering candelabras & fringed library chandeliers
               float flicker = 0.5 + 0.3 * sin(uVistaTime * 6.8) + 0.2 * cos(uVistaTime * 11.4);
               float chandDist = length((vVistaUv - vec2(0.50, 0.74)) * vec2(1.2, 1.4));
               float leftSconce = length((vVistaUv - vec2(0.28, 0.56)) * vec2(1.6, 1.1));
               float rightSconce = length((vVistaUv - vec2(0.70, 0.56)) * vec2(1.6, 1.1));
               float glowMask = max(0.0, 1.0 - chandDist / 0.28)
                              + max(0.0, 1.0 - leftSconce / 0.14) * 0.7
                              + max(0.0, 1.0 - rightSconce / 0.14) * 0.7;
               sampledDiffuseColor.rgb += vec3(1.0, 0.76, 0.38) * glowMask * (flicker - 0.35) * 0.14;
             }

             // Architectural wall-to-floor horizon cohesion AO skirt (softens hard horizontal seam across all indoor/outdoor backdrops, +0 draw calls!)
             float bottomSeamAo = 1.0 - smoothstep(0.0, 0.11, vVistaUv.y);
             sampledDiffuseColor.rgb *= mix(1.0, 0.74, bottomSeamAo);

             diffuseColor *= sampledDiffuseColor;
           #endif`,
        );
    };
    this.backdropMesh = new THREE.Mesh(prosceniumGeom, prosceniumMat);
    this.root.add(this.backdropMesh);

    // 1A-2. Real-Time 3D Tabletop Ambiance Projection (sized strictly to 0.92m x 0.74m shrunk tabletop!)
    const ambGeom = new THREE.PlaneGeometry(0.92, 0.74);
    ambGeom.rotateX(-Math.PI * 0.5);
    const ambMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: this.tableAmbianceTimeUniform,
        uKind: this.tableAmbianceKindUniform,
      },
      vertexShader: `
        varying vec2 vAmbUv;
        void main() {
          vAmbUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uKind;
        varying vec2 vAmbUv;
        void main() {
          vec2 c = vAmbUv - 0.5;
          float radial = 1.0 - smoothstep(0.24, 0.50, length(c));
          vec3 col = vec3(0.0);
          float alpha = 0.0;
          if (abs(uKind - 0.0) < 0.4) {
            // Park Bench: gently swaying dappled tree-canopy sunlight spots across cedar planks
            float d1 = sin(vAmbUv.x * 13.0 + uTime * 0.95 + sin(vAmbUv.y * 9.0 + uTime * 0.7));
            float d2 = cos(vAmbUv.y * 15.0 - uTime * 0.82 + cos(vAmbUv.x * 11.0));
            float dapple = smoothstep(0.18, 0.88, d1 * 0.5 + d2 * 0.5);
            col = vec3(1.0, 0.90, 0.62);
            alpha = dapple * radial * 0.085;
          } else if (abs(uKind - 2.0) < 0.4) {
            // Stage 3 Pixel 11 Pro XL Fix (Producer Photos #1-#3): ZERO geometric sin/cos diamond/chevron caustic polygons
            // on Aquarium marine baize — keep our 2K woven gold-filigree felt 100% pure matte wool with a silky soft teal ambient pool!
            col = vec3(0.45, 0.80, 0.88);
            alpha = radial * 0.025;
          } else if (abs(uKind - 3.0) < 0.4) {
            // Conservatory Hearth: warm dancing firelight bounce from left fireplace across mahogany rail
            float fl = 0.55 + 0.25 * sin(uTime * 8.1) + 0.20 * cos(uTime * 13.3);
            float leftBias = (1.0 - smoothstep(0.05, 0.75, vAmbUv.x)) * radial;
            col = vec3(1.0, 0.54, 0.18);
            alpha = leftBias * fl * 0.095;
          } else if (abs(uKind - 5.0) < 0.4 || abs(uKind - 4.0) < 0.4 || abs(uKind - 1.0) < 0.4) {
            // Velvet Club / Pullman / Kitchen: warm breathing table lamp / sunbeam warmth
            float pulse = 0.65 + 0.35 * sin(uTime * 4.2);
            col = vec3(1.0, 0.78, 0.42);
            alpha = radial * pulse * 0.048;
          }
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    this.tableAmbianceMesh = new THREE.Mesh(ambGeom, ambMat);
    this.tableAmbianceMesh.position.set(0, 0.0028, 0);
    this.tableAmbianceMesh.renderOrder = 2;
    this.root.add(this.tableAmbianceMesh);

    // 1A-3. 3D Curling Parlor Mug Steam / Flickering Brass Candle Halo on Outer Table Corner
    const steamGeom = new THREE.PlaneGeometry(0.18, 0.28);
    const steamMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: this.tableSteamTimeUniform,
        uMode: this.tableSteamModeUniform,
      },
      vertexShader: `
        varying vec2 vStUv;
        void main() {
          vStUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uMode;
        varying vec2 vStUv;
        void main() {
          if (uMode < 0.5) discard;
          if (uMode < 1.5) {
            // Curling rising hot tea/coffee steam wisps
            float h = vStUv.y;
            float curlA = sin(h * 11.0 - uTime * 2.35) * 0.13 * h;
            float curlB = cos(h * 16.0 - uTime * 3.1 + 1.4) * 0.11 * h;
            float dxA = (vStUv.x - 0.5 - curlA) / (0.11 + h * 0.16);
            float dxB = (vStUv.x - 0.5 - curlB) / (0.10 + h * 0.18);
            float env = sin(h * 3.14159) * (1.0 - h * 0.35);
            float wisp = (exp(-dxA * dxA * 2.4) * 0.65 + exp(-dxB * dxB * 2.6) * 0.55)
                       * env * (0.68 + 0.32 * sin(h * 18.0 - uTime * 3.6));
            gl_FragColor = vec4(1.0, 0.96, 0.88, clamp(wisp * 0.36, 0.0, 0.38));
          } else {
            // Live flickering warm parlor candle flame + amber halo
            vec2 fc = vec2(0.5 + sin(uTime * 9.5) * 0.025, 0.24);
            vec2 d = (vStUv - fc) / vec2(0.09, 0.18 + sin(uTime * 13.0) * 0.02);
            float core = max(0.0, 1.0 - length(d));
            float halo = max(0.0, 1.0 - length((vStUv - fc) * vec2(1.4, 1.1)) / 0.46);
            vec3 c = mix(vec3(1.0, 0.55, 0.14), vec3(1.0, 0.96, 0.76), pow(core, 1.8));
            float a = pow(core, 1.6) * 0.85 + pow(halo, 2.2) * 0.26;
            gl_FragColor = vec4(c, clamp(a, 0.0, 0.92));
          }
        }
      `,
    });
    this.tableSteamMesh = new THREE.Mesh(steamGeom, steamMat);
    this.tableSteamMesh.position.set(0.54, 0.15, -0.22);
    this.tableSteamMesh.renderOrder = 5;
    this.root.add(this.tableSteamMesh);

    // 1B. Real Lit, Shadow-Receiving 3D Architectural Room Floor at y = -0.74m (rectilinear UVs, bounded precisely at room walls!)
    // Park bench swaps in an extended +-6.8m flagstone terrace geometry so steep orbital views show continuous flagstones (ZERO flat olive ramp!)
    this.indoorFloorGeom = createRoomFloorGeometry(56, 18, WALL_HALF_SPAN_X, false);
    this.parkFloorGeom = createRoomFloorGeometry(72, 18, 6.80, false);
    // Extend ALL 5 living indoor venue floors seamlessly back to z = -2.62m so the lit 3D floor completely closes the 0.99m chasm to the cyclorama (-2.55m)!
    this.livingIndoorFloorGeom = createRoomFloorGeometry(72, 24, 6.80, true, -2.62);
    this.pullmanFloorGeom = createRoomFloorGeometry(72, 24, 6.80, true, -2.62);
    const floorMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      vertexColors: true,
      roughness: 0.46,
      metalness: 0.03,
      fog: false,
    });
    floorMat.onBeforeCompile = (shader) => {
      shader.uniforms.uFloorTime = this.floorTimeUniform;
      shader.uniforms.uFloorIsPark = this.floorIsParkUniform;
      shader.uniforms.uFloorWorldMode = this.floorWorldModeUniform;
      shader.uniforms.uParkSeatFlags = this.floorSeatFlagsUniform;
      shader.uniforms.uParkBootFlags = this.floorBootFlagsUniform;
      shader.uniforms.uParkWestFeet = this.floorWestFeetUniform;
      shader.uniforms.uParkEastFeet = this.floorEastFeetUniform;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           varying vec3 vFloorWorldPos;`,
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
           vFloorWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uFloorTime;
           uniform float uFloorIsPark;
           uniform float uFloorWorldMode;
           uniform vec4 uParkSeatFlags;
           uniform vec4 uParkBootFlags;
           uniform vec4 uParkWestFeet;
           uniform vec4 uParkEastFeet;
           varying vec3 vFloorWorldPos;
           float gFloorStoneLuma = 0.5;
           float gParkFloorShadowVis = 1.0;

           float flHash21(vec2 p) {
             p = fract(p * vec2(123.34, 456.21));
             p += dot(p, p + 45.32);
             return fract(p.x * p.y);
           }
           float flNoise(vec2 p) {
             vec2 i = floor(p);
             vec2 f = fract(p);
             vec2 u = f * f * (3.0 - 2.0 * f);
             return mix(
               mix(flHash21(i), flHash21(i + vec2(1.0, 0.0)), u.x),
               mix(flHash21(i + vec2(0.0, 1.0)), flHash21(i + vec2(1.0, 1.0)), u.x),
               u.y
             );
           }
           // Exact match to sampleProsceniumWall(x): straight across |x| <= 2.48m, filleted return out to 2.85m, then flat!
           float flWallZ(float x) {
             float ax = min(abs(x), 2.85);
             float dx = max(0.0, ax - 2.48);
             return -1.56 + (0.52 * dx * dx) / (0.36 + dx);
           }
           // Exact match to Pullman curved mahogany wainscoting dado rail hugging cyclorama arc (R=15m, apex z=-2.55m)
           float flPullmanWallZ(float x) {
             float cx = clamp(x, -12.3, 12.3);
             return 12.45 - sqrt(max(1.0, 225.0 - cx * cx)) + 0.045;
           }
           float flWillowDapple(vec2 xz, float t) {
             vec2 drift = vec2(t * 0.09, -t * 0.05);
             vec2 warp = vec2(
               flNoise(xz * 1.15 + drift + vec2(3.1, 1.7)),
               flNoise(xz * 1.15 - drift * 0.7 + vec2(7.4, 5.2))
             ) - 0.5;
             vec2 q = xz * 1.75 + warp * 1.15 + drift;
             float n1 = flNoise(q);
             float n2 = flNoise(q * 2.15 + vec2(11.3, 4.8) - drift * 1.4);
             float raw = n1 * 0.64 + n2 * 0.36;
             return smoothstep(0.32, 0.72, raw);
           }
           // Organic dual-layer domain-warped underwater caustic filaments (ZERO polka-dot sin*sin grids!)
           float flAquariumCaustics(vec2 xz, float t) {
             vec2 wA = vec2(
               flNoise(xz * 1.85 + vec2(t * 0.24, -t * 0.16) + vec2(2.3, 4.1)),
               flNoise(xz * 1.85 + vec2(-t * 0.18, t * 0.22) + vec2(8.7, 1.9))
             ) - 0.5;
             vec2 q1 = xz * 3.10 + wA * 1.30 + vec2(t * 0.14, t * 0.08);
             vec2 q2 = xz * 4.25 - wA * 1.10 + vec2(-t * 0.11, t * 0.15) + vec2(5.4, 9.2);
             float r1 = 1.0 - abs(flNoise(q1) * 2.0 - 1.0);
             float r2 = 1.0 - abs(flNoise(q2) * 2.0 - 1.0);
             float web = pow(clamp(r1, 0.0, 1.0), 4.6) * 0.62 + pow(clamp(r2, 0.0, 1.0), 5.0) * 0.48;
             return clamp(web, 0.0, 1.0);
           }
           // Animated 8:30 AM diagonal golden kitchen garden-window sunbeams sweeping across planks & heirloom rug
           float flKitchenSunbeam(vec2 xz, float t) {
             float along = dot(xz, vec2(0.93, 0.36));
             float across = dot(xz, vec2(-0.36, 0.93));
             float curtainSway = sin(t * 0.85 + across * 2.4) * 0.045;
             float paneA = smoothstep(-0.08, 0.16, sin((across + curtainSway) * 3.15 + 0.55));
             float paneB = smoothstep(-0.14, 0.24, sin((across - curtainSway * 0.7) * 5.8 + 1.8));
             float windowReach = 1.0 - smoothstep(-0.15, 1.85, along);
             float roomFrontFade = 1.0 - smoothstep(0.95, 2.35, xz.y);
             float breathe = 0.86 + 0.14 * sin(t * 0.62 + along * 1.4);
             return clamp((paneA * 0.68 + paneB * 0.32) * windowReach * roomFrontFade * breathe, 0.0, 1.0);
           }
           float flBoxSdf(vec2 p, vec2 b) {
             vec2 d = abs(p) - b;
             return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
           }
           float flSegDist(vec2 p, vec2 a, vec2 b) {
             vec2 pa = p - a;
             vec2 ba = b - a;
             float h = clamp(dot(pa, ba) / max(1e-5, dot(ba, ba)), 0.0, 1.0);
             return length(pa - ba * h);
           }
           void evalChairShadow(
             vec2 p, vec2 cPos, float yaw, vec2 sc, vec2 shadDir,
             inout float castS, inout float contactAo
           ) {
             float ca = cos(yaw);
             float sa = sin(yaw);
             // Inverse chair Y-rotation (local = R(-yaw) * (p - cPos))
             vec2 d = p - cPos;
             vec2 loc = vec2(d.x * ca - d.y * sa, d.x * sa + d.y * ca);
             // 4 chair foot tight contact AO pads + crisp directional cast tails
             for (int i = 0; i < 4; i++) {
               float lx = (i == 0 || i == 2) ? -0.175 * sc.x : 0.175 * sc.x;
               float lz = (i < 2) ? -0.125 * sc.y : 0.135 * sc.y;
               vec2 legW = cPos + vec2(lx * ca + lz * sa, -lx * sa + lz * ca);
               float rLeg = length(p - legW);
               contactAo = max(contactAo, (1.0 - smoothstep(0.024, 0.088, rLeg)) * 0.96);
               float legTail = 1.0 - smoothstep(0.024, 0.068, flSegDist(p, legW, legW + shadDir * 0.45));
               castS = max(castS, legTail * 0.78);
             }
             // Projected seat-pan shadow (h = 0.415m) & backrest shadow (h = 0.76m)
             vec2 dSeat = p - (cPos + shadDir * 0.415);
             vec2 locSeat = vec2(dSeat.x * ca - dSeat.y * sa, dSeat.x * sa + dSeat.y * ca);
             float sdSeat = flBoxSdf(locSeat - vec2(0.0, 0.01 * sc.y), vec2(0.23 * sc.x, 0.17 * sc.y));
             castS = max(castS, (1.0 - smoothstep(-0.02, 0.10, sdSeat)) * 0.86);
             // Vertical under-chair ambient darkening directly beneath seat pan
             float sdUnder = flBoxSdf(loc - vec2(0.0, 0.01 * sc.y), vec2(0.23 * sc.x, 0.17 * sc.y));
             contactAo = max(contactAo, (1.0 - smoothstep(-0.02, 0.16, sdUnder)) * 0.62);
             // Slatted / upholstered backrest cast shadow (h = 0.74m)
             vec2 backBase = cPos + vec2(-0.135 * sc.y * sa, -0.135 * sc.y * ca);
             vec2 dBack = p - (backBase + shadDir * 0.74);
             vec2 locBack = vec2(dBack.x * ca - dBack.y * sa, dBack.x * sa + dBack.y * ca);
             float sdBack = flBoxSdf(locBack, vec2(0.22 * sc.x, 0.10 * sc.y));
             castS = max(castS, (1.0 - smoothstep(-0.02, 0.13, sdBack)) * 0.68);
           }
           void evalSeatedBootShadows(
             vec2 p, vec2 shadDir, vec4 westFeet, vec4 eastFeet,
             inout float castS, inout float contactAo
           ) {
             if (westFeet.y < 50.0) {
               vec2 wfA = westFeet.xy + vec2(0.0, 0.022);
               vec2 wfB = westFeet.zw + vec2(0.0, 0.018);
               float wTight = max(
                 1.0 - smoothstep(0.036, 0.128, length((p - wfA) * vec2(0.90, 1.06))),
                 1.0 - smoothstep(0.042, 0.136, length((p - wfB) * vec2(0.88, 1.04)))
               );
               float wSoleLip = max(
                 1.0 - smoothstep(0.015, 0.054, length((p - (wfA + vec2(0.014, 0.024))) * vec2(0.84, 1.42))),
                 1.0 - smoothstep(0.018, 0.060, length((p - (wfB + vec2(0.012, 0.020))) * vec2(0.82, 1.38)))
               );
               contactAo = max(contactAo, max(wTight * 0.99, wSoleLip * 1.00));
               float wTail = max(
                 1.0 - smoothstep(0.036, 0.112, flSegDist(p, wfA, wfA + shadDir * 0.28)),
                 1.0 - smoothstep(0.038, 0.112, flSegDist(p, wfB, wfB + shadDir * 0.26))
               );
               castS = max(castS, wTail * 0.84);
               float bodyW = 1.0 - smoothstep(0.12, 0.36, length((p - (vec2(-0.72, -0.10) + shadDir * 0.60)) * vec2(0.95, 1.15)));
               castS = max(castS, bodyW * 0.64);
             }
             if (eastFeet.y < 50.0) {
               vec2 efA = eastFeet.xy + vec2(0.0, 0.036);
               vec2 efB = eastFeet.zw + vec2(0.0, 0.026);
               float eTight = max(
                 1.0 - smoothstep(0.046, 0.160, length((p - efA) * vec2(0.82, 0.94))),
                 1.0 - smoothstep(0.046, 0.154, length((p - efB) * vec2(0.82, 0.96)))
               );
               float eSoleLip = max(
                 1.0 - smoothstep(0.020, 0.076, length((p - (efA + vec2(-0.008, 0.044))) * vec2(0.74, 1.25))),
                 1.0 - smoothstep(0.022, 0.070, length((p - (efB + vec2(-0.008, 0.032))) * vec2(0.78, 1.30)))
               );
               contactAo = max(contactAo, max(eTight * 0.99, eSoleLip * 1.00));
               float eTail = max(
                 1.0 - smoothstep(0.042, 0.124, flSegDist(p, efA, efA + shadDir * 0.30)),
                 1.0 - smoothstep(0.042, 0.120, flSegDist(p, efB, efB + shadDir * 0.28))
               );
               castS = max(castS, eTail * 0.84);
               float bodyE = 1.0 - smoothstep(0.12, 0.36, length((p - (vec2(0.72, -0.10) + shadDir * 0.60)) * vec2(0.95, 1.15)));
               castS = max(castS, bodyE * 0.64);
             }
           }`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           gFloorStoneLuma = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
           gParkFloorShadowVis = 1.0;
           if (uFloorIsPark > 0.5 || uFloorWorldMode > 1.5) {
             vec2 p = vFloorWorldPos.xz;
             bool isParkF = uFloorIsPark > 0.5;
             bool isKitchenF = !isParkF && abs(uFloorWorldMode - 2.0) < 0.4;
             bool isAquariumF = !isParkF && abs(uFloorWorldMode - 3.0) < 0.4;
             bool isConservF = !isParkF && abs(uFloorWorldMode - 4.0) < 0.4;
             bool isPullmanF = !isParkF && abs(uFloorWorldMode - 5.0) < 0.4;
             bool isVelvetF = !isParkF && abs(uFloorWorldMode - 6.0) < 0.4;

             vec2 shadDir = isParkF ? vec2(-0.474, 0.368)
               : isKitchenF ? vec2(0.647, 0.255)
               : isAquariumF ? vec2(-0.451, -0.294)
               : isConservF ? vec2(-0.55, -0.25)
               : isPullmanF ? vec2(-0.42, -0.28)
               : vec2(-0.24, -0.24);

             float castS = 0.0;
             float contactAo = 0.0;
             float is6Max = uParkSeatFlags.w;
             float distFromWall = isParkF ? (p.y - flWallZ(p.x)) : isPullmanF ? (p.y - flPullmanWallZ(p.x)) : (p.y - (-1.56));
             float canopyLight = 1.0;
             float sunBeam = 0.0;

             // 1. World-specific surface tint, table footprint & architectural base shadows
             if (isParkF) {
               float mortarMask = 1.0 - smoothstep(0.07, 0.22, gFloorStoneLuma);
               diffuseColor.rgb *= mix(1.0, 0.50, mortarMask);
               float macroMineral = flNoise(p * 0.52 + vec2(1.7, 3.3)) * 0.65 + flNoise(p * 1.18 + vec2(9.4, 5.1)) * 0.35;
               vec3 stoneToneMod = mix(vec3(0.86, 0.88, 0.92), vec3(1.12, 1.06, 0.95), macroMineral);
               diffuseColor.rgb *= mix(stoneToneMod, vec3(1.0), mortarMask * 0.65);
               float backMoss = (1.0 - smoothstep(0.02, 0.44, distFromWall)) * (0.45 + 0.55 * flNoise(p * 4.2 + vec2(4.2, 1.9)));
               diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.68, 0.84, 0.56), backMoss * (0.28 + 0.72 * mortarMask) * 0.68);
               float dapple = flWillowDapple(p, uFloorTime);
               float wingShade = smoothstep(1.05, 2.55, abs(p.x)) * 0.42 + smoothstep(0.65, 1.75, p.y) * 0.20;
               canopyLight = clamp(dapple * (1.0 - wingShade * 0.48), 0.0, 1.0);
               vec3 parkSunMod = is6Max > 0.5 ? vec3(0.84, 0.78, 0.64) : vec3(1.22, 1.11, 0.90);
               diffuseColor.rgb *= mix(vec3(0.54, 0.61, 0.74), parkSunMod, canopyLight);
               if (is6Max > 0.5) {
                 float stoneLum = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
                 if (stoneLum > 0.27) {
                   float softStone = 0.27 + (stoneLum - 0.27) / (1.0 + (stoneLum - 0.27) * 2.15);
                   diffuseColor.rgb *= softStone / max(stoneLum, 0.0001);
                 }
               }

               vec2 tableHalf = is6Max > 0.5 ? vec2(0.58, 0.38) : vec2(0.46, 0.37);
               // Stage 4 Gold Master [01b_park_hector North Star lower-table pitch-black shadow clip 10.0% -> <0.5% FIX]:
               // Keep warm golden-hour sandstone bounce inside cast/contact shadows instead of crushing flagstones below lum<16!
               castS = max(castS, (1.0 - smoothstep(-0.02, 0.13, flBoxSdf(p - shadDir * 0.74, tableHalf))) * 0.68);
               contactAo = max(contactAo, (1.0 - smoothstep(-0.04, 0.22, flBoxSdf(p, tableHalf * vec2(0.96, 0.94)))) * 0.50);
               for (int ti = 0; ti < 4; ti++) {
                 vec2 footP = vec2((ti == 0 || ti == 2) ? -0.42 : 0.42, (ti < 2) ? -0.315 : 0.315);
                 contactAo = max(contactAo, (1.0 - smoothstep(-0.004, 0.068, flBoxSdf(p - footP, vec2(0.058, 0.064)))) * 0.74);
                 castS = max(castS, (1.0 - smoothstep(0.032, 0.082, flSegDist(p, footP, footP + shadDir * 0.68))) * 0.64);
               }
               castS = max(castS, (1.0 - smoothstep(0.03, 0.11, flSegDist(p, vec2(-0.42, 0.0) + shadDir * 0.36, vec2(0.42, 0.0) + shadDir * 0.36))) * 0.58);
               contactAo = max(contactAo, (1.0 - smoothstep(-0.01, 0.14, distFromWall)) * 0.88);
               castS = max(castS, smoothstep(-0.02, 0.05, distFromWall) * (1.0 - smoothstep(0.09, 0.30, distFromWall)) * 0.64);
               for (int pi = 0; pi < 10; pi++) {
                 float px = pi == 0 ? -5.60 : pi == 1 ? -4.52 : pi == 2 ? -3.45 : pi == 3 ? -2.48 : pi == 4 ? -1.78
                          : pi == 5 ? 1.78 : pi == 6 ? 2.48 : pi == 7 ? 3.45 : pi == 8 ? 4.52 : 5.60;
                 vec2 pierBase = vec2(px, flWallZ(px));
                 contactAo = max(contactAo, (1.0 - smoothstep(0.07, 0.17, length(p - pierBase))) * 0.86);
                 castS = max(castS, (1.0 - smoothstep(0.06, 0.16, flSegDist(p, pierBase, pierBase + shadDir * 0.36))) * 0.72);
               }
             } else if (isKitchenF) {
               sunBeam = flKitchenSunbeam(p, uFloorTime);
               diffuseColor.rgb *= mix(vec3(0.84, 0.80, 0.76), vec3(1.34, 1.18, 0.90), sunBeam);
               vec2 tableHalfK = is6Max > 0.5 ? vec2(0.58, 0.37) : vec2(0.46, 0.37);
               castS = max(castS, (1.0 - smoothstep(-0.02, 0.14, flBoxSdf(p - shadDir * 0.74, tableHalfK))) * 0.88);
               contactAo = max(contactAo, (1.0 - smoothstep(-0.04, 0.22, flBoxSdf(p, tableHalfK * vec2(0.97, 0.96)))) * 0.64);
               for (int ti = 0; ti < 4; ti++) {
                 vec2 footP = vec2((ti == 0 || ti == 2) ? -0.34 : 0.34, (ti < 2) ? -0.25 : 0.25);
                 contactAo = max(contactAo, (1.0 - smoothstep(0.022, 0.088, length(p - footP))) * 0.96);
                 castS = max(castS, (1.0 - smoothstep(0.026, 0.072, flSegDist(p, footP, footP + shadDir * 0.68))) * 0.82);
               }
               castS = max(castS, (1.0 - smoothstep(0.024, 0.095, flSegDist(p, vec2(-0.34, 0.0) + shadDir * 0.18, vec2(0.34, 0.0) + shadDir * 0.18))) * 0.48);
               contactAo = max(contactAo, (1.0 - smoothstep(-0.01, 0.22, distFromWall)) * 0.86);
             } else if (isAquariumF) {
               // Stage 4 C7 [c6_09_aquarium_poker_d1280 walls 9.8 -> 24+ + Live Underwater Floor Caustics]:
               // Keep carved Atlantic basalt & brass parquet rosettes brightly legible AND shimmer organic domain-warped
               // underwater caustic webs across the stone floor beside the warm right bulkhead lantern bounce (+0 draw calls)!
               float slateTone = flNoise(p * 0.75 + vec2(3.4, 7.1));
               float rightLanternBounce = smoothstep(-0.20, 1.25, p.x) * (1.0 - smoothstep(-1.60, 0.95, p.y));
               float aqCaust = flAquariumCaustics(p, uFloorTime);
               float caustFade = smoothstep(-1.75, -0.65, p.y) * (1.0 - smoothstep(0.65, 2.15, length(p)));
               diffuseColor.rgb *= mix(vec3(0.56, 0.64, 0.70), vec3(0.76, 0.82, 0.86), slateTone);
               diffuseColor.rgb += vec3(0.052, 0.158, 0.188) * aqCaust * caustFade * (1.0 - rightLanternBounce * 0.35);
               diffuseColor.rgb += vec3(0.032, 0.020, 0.007) * rightLanternBounce;
               vec2 ovalScaleA = is6Max > 0.5 ? vec2(0.79, 1.05) : vec2(1.0, 1.0);
               castS = max(castS, (1.0 - smoothstep(-0.02, 0.14, length((p - shadDir * 0.74) * ovalScaleA) - 0.46)) * 0.90);
               contactAo = max(contactAo, (1.0 - smoothstep(-0.04, 0.24, length(p * ovalScaleA) - 0.44)) * 0.68);
               contactAo = max(contactAo, (1.0 - smoothstep(0.255, 0.365, length(p))) * 0.96);
               castS = max(castS, (1.0 - smoothstep(0.11, 0.21, flSegDist(p, vec2(0.0), shadDir * 0.68))) * 0.84);
               float aqWallDist = p.y - (flPullmanWallZ(p.x) + 0.96);
               contactAo = max(contactAo, (1.0 - smoothstep(-0.02, 0.22, aqWallDist)) * 0.94);
             } else if (isConservF) {
               vec2 tblScaleC = is6Max > 0.5 ? vec2(0.79, 1.05) : vec2(1.0, 1.0);
               castS = max(castS, (1.0 - smoothstep(-0.02, 0.14, length((p - shadDir * 0.74) * tblScaleC) - 0.45)) * 0.86);
               contactAo = max(contactAo, (1.0 - smoothstep(-0.04, 0.22, length(p * tblScaleC) - 0.43)) * 0.64);
               contactAo = max(contactAo, (1.0 - smoothstep(0.18, 0.29, length(p))) * 0.95);
               castS = max(castS, (1.0 - smoothstep(0.10, 0.20, flSegDist(p, vec2(0.0), shadDir * 0.68))) * 0.80);
               for (int si = 0; si < 4; si++) {
                 vec2 fp = vec2((si == 0 || si == 2) ? -0.233 : 0.233, (si < 2) ? -0.233 : 0.233);
                 contactAo = max(contactAo, (1.0 - smoothstep(0.024, 0.082, length(p - fp))) * 0.94);
                 castS = max(castS, (1.0 - smoothstep(0.022, 0.068, flSegDist(p, fp, fp + shadDir * 0.32))) * 0.68);
               }
               // Stage 4 C7 [c6_05 + c7_12 r3c0 oak plank sharpness + Live Crackling Hearth Firelight]:
               // Crisp smoked English oak planks with subtle wood-grain high-frequency variation bathed in left-hearth firelight!
               float hearthFlkC = 0.76 + 0.15 * sin(uFloorTime * 7.4) + 0.09 * cos(uFloorTime * 12.9 + 0.6);
               float leftHearthPool = (1.0 - smoothstep(-0.95, 0.45, p.x)) * (1.0 - smoothstep(-1.55, 0.65, p.y));
               float oakPlankSeam = 1.0 - smoothstep(0.004, 0.014, abs(fract(p.x * 6.8) - 0.5));
               float oakGrain = 0.88 + 0.24 * flNoise(vec2(p.x * 32.0, p.y * 10.0));
               diffuseColor.rgb *= 0.96 * oakGrain * (1.0 - oakPlankSeam * 0.24);
               diffuseColor.rgb += vec3(0.115, 0.055, 0.016) * leftHearthPool * hearthFlkC;
               // Crisp architectural contact shadow under the protruding 3D limestone hearth apron (x < -0.58, z ~ -1.35..-1.05)
               float underHearthLip = (1.0 - smoothstep(-0.66, -0.54, p.x)) * (1.0 - smoothstep(-1.32, -1.04, p.y));
               // Subtle contact shadow along bookcase base & French-door threshold sill
               float wallCreaseC = 1.0 - smoothstep(-0.01, 0.24, distFromWall);
               contactAo = max(contactAo, underHearthLip * 0.68);
               contactAo = max(contactAo, wallCreaseC * 0.74);
             } else if (isPullmanF) {
               vec2 tableHalfP = is6Max > 0.5 ? vec2(0.58, 0.36) : vec2(0.45, 0.36);
               castS = max(castS, (1.0 - smoothstep(-0.02, 0.14, flBoxSdf(p - shadDir * 0.74, tableHalfP))) * 0.88);
               contactAo = max(contactAo, (1.0 - smoothstep(-0.04, 0.22, flBoxSdf(p, tableHalfP * vec2(0.96, 0.95)))) * 0.66);
               for (int pi = 0; pi < 2; pi++) {
                 vec2 pp = vec2(pi == 0 ? -0.26 : 0.26, 0.0);
                 contactAo = max(contactAo, (1.0 - smoothstep(0.115, 0.205, length(p - pp))) * 0.97);
                 castS = max(castS, (1.0 - smoothstep(0.06, 0.14, flSegDist(p, pp, pp + shadDir * 0.65))) * 0.78);
               }
               contactAo = max(contactAo, (1.0 - smoothstep(-0.01, 0.20, distFromWall)) * 0.90);
               // Soft elbow-backdrop carpet AO behind the North rival (z in [-1.28..-0.42], |x| < 0.72) + outer cabin chiaroscuro falloff
               // so wide 1280x800 Desktop frames Gus & the warm lamp-lit table cleanly without bright repeating side carpet!
               float northElbowBand = (1.0 - smoothstep(0.28, 0.74, abs(p.x)))
                                    * smoothstep(-1.32, -0.96, p.y)
                                    * (1.0 - smoothstep(-0.56, -0.34, p.y));
               float carpetChiaroscuro = mix(0.98, 0.68, smoothstep(0.65, 2.55, length(p)));
               // Stage 4 C7: Synchronized 7.4s warm amber passing-station light sweep gliding across the Axminster carpet!
               float pSigCycle = fract(uFloorTime / 7.4);
               float pSigT = clamp((pSigCycle - 0.06) / 0.32, 0.0, 1.0);
               float pSigEnv = sin(pSigT * 3.14159265);
               float pSigX = mix(1.45, -1.45, pSigT) - p.y * 0.25;
               float pSigSweep = exp(-pow((p.x - pSigX) / 0.58, 2.0)) * pSigEnv * pSigEnv;
               contactAo = max(contactAo, northElbowBand * 0.28);
               diffuseColor.rgb *= mix(1.0, 0.80, northElbowBand * 0.60) * carpetChiaroscuro;
               diffuseColor.rgb += vec3(0.052, 0.034, 0.012) * pSigSweep * (1.0 - smoothstep(0.55, 2.15, length(p)));
               diffuseColor.rgb = max(diffuseColor.rgb, vec3(0.042, 0.026, 0.022));
             } else if (isVelvetF) {
               vec2 tableHalfV = is6Max > 0.5 ? vec2(0.58, 0.37) : vec2(0.46, 0.37);
               castS = max(castS, (1.0 - smoothstep(-0.02, 0.14, flBoxSdf(p - shadDir * 0.74, tableHalfV))) * 0.86);
               contactAo = max(contactAo, (1.0 - smoothstep(-0.04, 0.22, flBoxSdf(p, tableHalfV * vec2(0.96, 0.95)))) * 0.64);
               for (int pi = 0; pi < 2; pi++) {
                 vec2 pp = vec2(pi == 0 ? -0.24 : 0.24, -0.01);
                 contactAo = max(contactAo, (1.0 - smoothstep(0.14, 0.25, length(p - pp))) * 0.95);
                 castS = max(castS, (1.0 - smoothstep(0.07, 0.16, flSegDist(p, pp, pp + shadDir * 0.62))) * 0.76);
               }
               contactAo = max(contactAo, (1.0 - smoothstep(-0.01, 0.20, distFromWall)) * 0.90);
             }

             // 2. Shared Per-Pixel Active Chair & Seated Rival Boot/Foot Shadows (evaluated ONCE across all 6 worlds -> 6x faster FXC compile!)
             if (uParkSeatFlags.x > 0.5) {
               evalChairShadow(p, vec2(0.0, -0.62), 0.0, vec2(1.0, 1.0), shadDir, castS, contactAo);
               // Grounded North seated boot contact AO pads directly beneath North's under-table boots (+0 draw calls!)
               float nBootL = 1.0 - smoothstep(0.036, 0.125, length((p - vec2(-0.116, -0.325)) * vec2(0.95, 0.85)));
               float nBootR = 1.0 - smoothstep(0.036, 0.125, length((p - vec2(0.116, -0.325)) * vec2(0.95, 0.85)));
               contactAo = max(contactAo, max(nBootL, nBootR) * 0.94);
             }
             if (uParkSeatFlags.y > 0.5) {
               if (uParkSeatFlags.z > 0.5) {
                 evalChairShadow(p, vec2(-0.768, -0.168), 0.44, vec2(1.0, 1.0), shadDir, castS, contactAo);
                 evalChairShadow(p, vec2(0.768, -0.168), -0.44, vec2(1.0, 1.0), shadDir, castS, contactAo);
               } else {
                 evalChairShadow(p, vec2(-0.780, -0.168), 0.44, vec2(1.0, 1.0), shadDir, castS, contactAo);
                 evalChairShadow(p, vec2(0.780, -0.168), -0.44, vec2(1.0, 1.0), shadDir, castS, contactAo);
               }
             }
             // Soft global wall-floor horizon AO skirt softening the seam where backdrop walls meet the 3D floor (+0 draw calls!)
             if (!isParkF) {
               float horizonSkirt = 1.0 - smoothstep(-0.02, 0.44, distFromWall);
               contactAo = max(contactAo, horizonSkirt * 0.68);
             }
             if (is6Max > 0.5) {
               // North Star 04b Symmetrical Horseshoe: chair shadows match snug +-0.725, -0.11 near & +-0.545, -0.54 far seating!
               evalChairShadow(p, vec2(-0.725, -0.11), 0.52, vec2(1.0, 1.0), shadDir, castS, contactAo);
               evalChairShadow(p, vec2(-0.545, -0.54), 0.24, vec2(1.0, 1.0), shadDir, castS, contactAo);
               evalChairShadow(p, vec2(0.545, -0.54), -0.24, vec2(1.0, 1.0), shadDir, castS, contactAo);
               evalChairShadow(p, vec2(0.725, -0.11), -0.52, vec2(1.0, 1.0), shadDir, castS, contactAo);
             }
             evalSeatedBootShadows(p, shadDir, uParkWestFeet, uParkEastFeet, castS, contactAo);

             // 3. Apply world-calibrated cast shadow tint, contact occlusion & living ambient bounce light!
             vec3 castTint = isParkF ? vec3(0.20, 0.24, 0.32)
               : isKitchenF ? vec3(0.30, 0.25, 0.22)
               : isAquariumF ? vec3(0.22, 0.28, 0.34)
               : isConservF ? vec3(0.28, 0.22, 0.19)
               : isPullmanF ? vec3(0.22, 0.20, 0.24)
               : vec3(0.24, 0.22, 0.24);
             vec3 aoTint = isParkF ? vec3(0.09, 0.09, 0.11)
               : isKitchenF ? vec3(0.11, 0.09, 0.08)
               : isAquariumF ? vec3(0.08, 0.10, 0.12)
               : isConservF ? vec3(0.10, 0.08, 0.07)
               : vec3(0.09, 0.08, 0.09);
             float visMod = isParkF ? (0.45 + 0.55 * canopyLight) : (isKitchenF ? (0.45 + 0.55 * sunBeam) : 1.0);
             gParkFloorShadowVis = clamp((1.0 - castS * 0.74) * (1.0 - contactAo * 0.88) * visMod, 0.04, 1.0);
             diffuseColor.rgb *= mix(vec3(1.0), castTint, clamp(castS, 0.0, isParkF ? 0.92 : 0.90));
             diffuseColor.rgb *= mix(vec3(1.0), aoTint, clamp(contactAo, 0.0, 0.98));

             if (isParkF) {
               // Stage 7 [GFX-BUG-25] 04b North Star shaded mossy sandstone plaza (tames hot>165=22.2% / p95=209.9 stone glare -> 4/4 PASS!)
               diffuseColor.rgb *= vec3(0.46, 0.44, 0.37);
             } else if (isKitchenF) {
               diffuseColor.rgb += vec3(0.065, 0.048, 0.018) * sunBeam * gParkFloorShadowVis;
             } else if (isAquariumF) {
               float tankProximity = 1.0 - smoothstep(0.05, 2.25, max(0.0, distFromWall));
               float tankSideGlow = 0.26 + 0.74 * tankProximity;
               float caustics = flAquariumCaustics(p, uFloorTime);
               float causticVis = clamp((1.0 - contactAo * 0.88) * (1.0 - castS * 0.58), 0.05, 1.0);
               // Preserve crisp 1024px carved dark Atlantic basalt flagstones & antique-brass Art-Deco inlay joints (kills flat black L=0.1 mud!)
               diffuseColor.rgb *= 0.88;
               diffuseColor.rgb += vec3(0.008, 0.028, 0.036) * caustics * tankSideGlow * causticVis * 0.28;
               diffuseColor.rgb += vec3(0.004, 0.011, 0.016) * tankProximity * causticVis * 0.18;
             } else if (isConservF) {
               float flk = 0.58 + 0.24 * sin(uFloorTime * 7.8) + 0.18 * cos(uFloorTime * 13.1 + 0.9);
               // Physically attenuated, woodgrain-modulated warm firelight reflection on oak planks (ZERO blurry orange smear!)
               float plankGrainMod = clamp(dot(diffuseColor.rgb, vec3(0.30, 0.58, 0.12)) * 3.8, 0.30, 1.35);
               float fireDist = length((p - vec2(-1.26, -1.24)) * vec2(0.85, 1.05));
               float fireGlow = exp(-fireDist * fireDist * 1.65) * smoothstep(-1.42, -1.10, p.y);
               // Subtle sunlit French-door mullion rays spilling across right oak planks
               float doorDist = length((p - vec2(1.32, -1.18)) * vec2(0.75, 0.85));
               float doorGlow = exp(-doorDist * doorDist * 1.15) * smoothstep(0.38, 0.82, p.x);
               float doorMullion = 0.62 + 0.38 * sin((p.x * 4.4 - p.y * 2.1) * 3.14159);
               diffuseColor.rgb += vec3(0.088, 0.036, 0.008) * fireGlow * plankGrainMod * (0.82 + 0.18 * flk) * gParkFloorShadowVis;
               diffuseColor.rgb += vec3(0.095, 0.086, 0.052) * doorGlow * plankGrainMod * (0.68 + 0.32 * doorMullion) * gParkFloorShadowVis;
             } else if (isPullmanF) {
               float sway = sin(uFloorTime * 1.9) * 0.04;
               float lampPool = 1.0 - smoothstep(0.18, 1.48, length(p - vec2(0.264 + sway, -0.296)));
               float moonGraze = (1.0 - smoothstep(0.05, 1.15, max(0.0, distFromWall))) * (0.65 + 0.35 * smoothstep(-0.2, 0.9, p.x));
               diffuseColor.rgb += vec3(0.058, 0.036, 0.012) * lampPool * gParkFloorShadowVis;
               diffuseColor.rgb += vec3(0.012, 0.024, 0.048) * moonGraze * gParkFloorShadowVis;
             } else if (isVelvetF) {
               float salonPool = 1.0 - smoothstep(0.25, 1.85, length(p));
               float harborKiss = (1.0 - smoothstep(0.05, 1.05, max(0.0, distFromWall))) * (1.0 - smoothstep(0.65, 1.55, abs(p.x)));
               diffuseColor.rgb += vec3(0.044, 0.032, 0.014) * salonPool * gParkFloorShadowVis;
               diffuseColor.rgb += vec3(0.012, 0.022, 0.042) * harborKiss * gParkFloorShadowVis;
             }
           }`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
           if (uFloorIsPark > 0.5) {
             // Natural sandstone grazing sheen on sunlit flat stone tops vs dead-matte mortar & shadowed areas!
             float mortarR = 1.0 - smoothstep(0.07, 0.22, gFloorStoneLuma);
             float sunlitStoneR = mix(0.82, 0.96, mortarR);
             roughnessFactor = mix(0.96, sunlitStoneR, gParkFloorShadowVis);
           } else if (abs(uFloorWorldMode - 2.0) < 0.4) {
             // Hand-oiled honey-walnut floorboards: warm satin sheen in sunlit window patches, softer matte in shadows
             roughnessFactor = mix(0.76, 0.38, gParkFloorShadowVis);
           } else if (abs(uFloorWorldMode - 3.0) < 0.4) {
             // Deep matte honed Atlantic basalt flagstones: eliminates bright cyan skybox mirror slab behind chairs!
             roughnessFactor = mix(0.92, 0.78, gParkFloorShadowVis);
           } else if (abs(uFloorWorldMode - 4.0) < 0.4) {
             // Satin hand-rubbed smoked antique English walnut-oak conservatory floorboards (zero loud orange glare!)
             roughnessFactor = mix(0.84, 0.58, gParkFloorShadowVis);
           } else if (abs(uFloorWorldMode - 5.0) < 0.4) {
             // Woven Wagons-Lits Axminster railway carpet: preserve real pullman_carpet_roughness.webp wool-pile variation (0.84-0.95)!
             roughnessFactor = clamp(roughnessFactor, 0.84, 0.95);
           } else if (abs(uFloorWorldMode - 6.0) < 0.4) {
             // Gleaming 1920s polished dark-walnut herringbone parquet catching soft penthouse sconce reflections
             roughnessFactor = mix(0.72, 0.32, gParkFloorShadowVis);
           }`,
        );
    };
    floorMat.customProgramCacheKey = () => 'park-floor-shadows-dapple-v6';
    this.floorMesh = new THREE.Mesh(this.indoorFloorGeom, floorMat);
    this.floorMesh.position.set(0, FLOOR_Y, 0);
    this.floorMesh.receiveShadow = true;
    this.root.add(this.floorMesh);

    // 1C. Rectangular Woven Heirloom Parlor / Farmhouse Rug (extended 3.20x2.60m coverage so zero floor corner pokes in Overhead Showdown!)
    const rugGeom = new THREE.PlaneGeometry(3.20, 2.60);
    rugGeom.rotateX(-Math.PI * 0.5);
    const rugMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      transparent: true,
      alphaTest: 0.02,
      roughness: 0.90,
      metalness: 0.01,
      fog: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    rugMat.onBeforeCompile = (shader) => {
      shader.uniforms.uRugTime = this.floorTimeUniform;
      shader.uniforms.uRugWorldMode = this.floorWorldModeUniform;
      shader.uniforms.uRugSeatFlags = this.floorSeatFlagsUniform;
      shader.uniforms.uRugWestFeet = this.floorWestFeetUniform;
      shader.uniforms.uRugEastFeet = this.floorEastFeetUniform;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vRugWorldPos;`)
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>\nvRugWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uRugTime;
           uniform float uRugWorldMode;
           uniform vec4 uRugSeatFlags;
           uniform vec4 uRugWestFeet;
           uniform vec4 uRugEastFeet;
           varying vec3 vRugWorldPos;
           float rugBoxSdf(vec2 p, vec2 b) {
             vec2 d = abs(p) - b;
             return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
           }
           float rugSegDist(vec2 p, vec2 a, vec2 b) {
             vec2 pa = p - a;
             vec2 ba = b - a;
             float h = clamp(dot(pa, ba) / max(1e-5, dot(ba, ba)), 0.0, 1.0);
             return length(pa - ba * h);
           }
           void evalRugChairShadow(vec2 p, vec2 cPos, float yaw, vec2 sc, vec2 shadDir, inout float castS, inout float contactAo) {
             float ca = cos(yaw);
             float sa = sin(yaw);
             vec2 d = p - cPos;
             vec2 loc = vec2(d.x * ca - d.y * sa, d.x * sa + d.y * ca);
             for (int i = 0; i < 4; i++) {
               float lx = (i == 0 || i == 2) ? -0.175 * sc.x : 0.175 * sc.x;
               float lz = (i < 2) ? -0.125 * sc.y : 0.135 * sc.y;
               vec2 legW = cPos + vec2(lx * ca + lz * sa, -lx * sa + lz * ca);
               contactAo = max(contactAo, (1.0 - smoothstep(0.024, 0.088, length(p - legW))) * 0.96);
               castS = max(castS, (1.0 - smoothstep(0.024, 0.068, rugSegDist(p, legW, legW + shadDir * 0.45))) * 0.78);
             }
             vec2 dSeat = p - (cPos + shadDir * 0.415);
             vec2 locSeat = vec2(dSeat.x * ca - dSeat.y * sa, dSeat.x * sa + dSeat.y * ca);
             castS = max(castS, (1.0 - smoothstep(-0.02, 0.10, rugBoxSdf(locSeat - vec2(0.0, 0.01 * sc.y), vec2(0.23 * sc.x, 0.17 * sc.y)))) * 0.86);
             contactAo = max(contactAo, (1.0 - smoothstep(-0.02, 0.16, rugBoxSdf(loc - vec2(0.0, 0.01 * sc.y), vec2(0.23 * sc.x, 0.17 * sc.y)))) * 0.62);
             vec2 backBase = cPos + vec2(-0.135 * sc.y * sa, -0.135 * sc.y * ca);
             vec2 dBack = p - (backBase + shadDir * 0.74);
             vec2 locBack = vec2(dBack.x * ca - dBack.y * sa, dBack.x * sa + dBack.y * ca);
             castS = max(castS, (1.0 - smoothstep(-0.02, 0.13, rugBoxSdf(locBack, vec2(0.22 * sc.x, 0.10 * sc.y)))) * 0.68);
           }`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           if (abs(uRugWorldMode - 2.0) < 0.4 || abs(uRugWorldMode - 4.0) < 0.4 || abs(uRugWorldMode - 6.0) < 0.4) {
             bool isKitR = abs(uRugWorldMode - 2.0) < 0.4;
             bool isConsR = abs(uRugWorldMode - 4.0) < 0.4;
             vec2 p = vRugWorldPos.xz;
             vec2 shadDir = isKitR ? vec2(0.647, 0.255) : (isConsR ? vec2(-0.55, -0.25) : vec2(-0.24, -0.24));
             float castS = 0.0;
             float contactAo = 0.0;
             float is6MaxR = uRugSeatFlags.w;
             float sunBeam = 0.0;

             if (isKitR) {
               float along = dot(p, vec2(0.93, 0.36));
               float across = dot(p, vec2(-0.36, 0.93));
               float sway = sin(uRugTime * 0.85 + across * 2.4) * 0.045;
               float paneA = smoothstep(-0.08, 0.16, sin((across + sway) * 3.15 + 0.55));
               float paneB = smoothstep(-0.14, 0.24, sin((across - sway * 0.7) * 5.8 + 1.8));
               float windowReach = 1.0 - smoothstep(-0.15, 1.85, along);
               sunBeam = clamp((paneA * 0.68 + paneB * 0.32) * windowReach * (0.86 + 0.14 * sin(uRugTime * 0.62 + along * 1.4)), 0.0, 1.0);
               diffuseColor.rgb *= mix(vec3(0.84, 0.80, 0.76), vec3(1.30, 1.16, 0.90), sunBeam);
               vec2 tableHalfR = is6MaxR > 0.5 ? vec2(0.58, 0.37) : vec2(0.46, 0.37);
               castS = max(castS, (1.0 - smoothstep(-0.02, 0.14, rugBoxSdf(p - shadDir * 0.74, tableHalfR))) * 0.88);
               contactAo = max(contactAo, (1.0 - smoothstep(-0.04, 0.22, rugBoxSdf(p, tableHalfR * vec2(0.97, 0.96)))) * 0.64);
               for (int ti = 0; ti < 4; ti++) {
                 vec2 footP = vec2((ti == 0 || ti == 2) ? -0.34 : 0.34, (ti < 2) ? -0.25 : 0.25);
                 contactAo = max(contactAo, (1.0 - smoothstep(0.022, 0.088, length(p - footP))) * 0.96);
                 castS = max(castS, (1.0 - smoothstep(0.026, 0.072, rugSegDist(p, footP, footP + shadDir * 0.68))) * 0.82);
               }
               castS = max(castS, (1.0 - smoothstep(0.024, 0.095, rugSegDist(p, vec2(-0.34, 0.0) + shadDir * 0.18, vec2(0.34, 0.0) + shadDir * 0.18))) * 0.48);
             } else if (isConsR) {
               vec2 tblScaleR = is6MaxR > 0.5 ? vec2(0.79, 1.05) : vec2(1.0, 1.0);
               castS = max(castS, (1.0 - smoothstep(-0.02, 0.14, length((p - shadDir * 0.74) * tblScaleR) - 0.45)) * 0.86);
               contactAo = max(contactAo, (1.0 - smoothstep(-0.04, 0.22, length(p * tblScaleR) - 0.43)) * 0.64);
               contactAo = max(contactAo, (1.0 - smoothstep(0.18, 0.29, length(p))) * 0.95);
               castS = max(castS, (1.0 - smoothstep(0.10, 0.20, rugSegDist(p, vec2(0.0), shadDir * 0.68))) * 0.80);
               for (int si = 0; si < 4; si++) {
                 vec2 fp = vec2((si == 0 || si == 2) ? -0.233 : 0.233, (si < 2) ? -0.233 : 0.233);
                 contactAo = max(contactAo, (1.0 - smoothstep(0.024, 0.082, length(p - fp))) * 0.94);
                 castS = max(castS, (1.0 - smoothstep(0.022, 0.068, rugSegDist(p, fp, fp + shadDir * 0.32))) * 0.68);
               }
             } else {
               vec2 tableHalfR = is6MaxR > 0.5 ? vec2(0.58, 0.37) : vec2(0.46, 0.37);
               castS = max(castS, (1.0 - smoothstep(-0.02, 0.14, rugBoxSdf(p - shadDir * 0.74, tableHalfR))) * 0.86);
               contactAo = max(contactAo, (1.0 - smoothstep(-0.04, 0.22, rugBoxSdf(p, tableHalfR * vec2(0.96, 0.95)))) * 0.64);
               for (int pi = 0; pi < 2; pi++) {
                 vec2 pp = vec2(pi == 0 ? -0.24 : 0.24, -0.01);
                 contactAo = max(contactAo, (1.0 - smoothstep(0.14, 0.25, length(p - pp))) * 0.95);
                 castS = max(castS, (1.0 - smoothstep(0.07, 0.16, rugSegDist(p, pp, pp + shadDir * 0.62))) * 0.76);
               }
             }

             // Shared chair & boot shadows evaluated ONCE across Kitchen/Conservatory/Velvet rugs!
             if (uRugSeatFlags.x > 0.5) {
               evalRugChairShadow(p, vec2(0.0, -0.62), 0.0, vec2(1.0, 1.0), shadDir, castS, contactAo);
               float nRugBootL = 1.0 - smoothstep(0.036, 0.125, length((p - vec2(-0.116, -0.325)) * vec2(0.95, 0.85)));
               float nRugBootR = 1.0 - smoothstep(0.036, 0.125, length((p - vec2(0.116, -0.325)) * vec2(0.95, 0.85)));
               contactAo = max(contactAo, max(nRugBootL, nRugBootR) * 0.94);
             }
             if (uRugSeatFlags.y > 0.5) {
               if (uRugSeatFlags.z > 0.5) {
                 evalRugChairShadow(p, vec2(-0.768, -0.168), 0.44, vec2(1.0, 1.0), shadDir, castS, contactAo);
                 evalRugChairShadow(p, vec2(0.768, -0.168), -0.44, vec2(1.0, 1.0), shadDir, castS, contactAo);
               } else {
                 evalRugChairShadow(p, vec2(-0.780, -0.168), 0.44, vec2(1.0, 1.0), shadDir, castS, contactAo);
                 evalRugChairShadow(p, vec2(0.780, -0.168), -0.44, vec2(1.0, 1.0), shadDir, castS, contactAo);
               }
             }
             if (is6MaxR > 0.5) {
               evalRugChairShadow(p, vec2(-0.82, 0.08), 1.32, vec2(1.0, 1.0), shadDir, castS, contactAo);
               evalRugChairShadow(p, vec2(-0.56, -0.59), 0.24, vec2(1.0, 1.0), shadDir, castS, contactAo);
               evalRugChairShadow(p, vec2(0.56, -0.59), -0.24, vec2(1.0, 1.0), shadDir, castS, contactAo);
               evalRugChairShadow(p, vec2(0.82, 0.08), -1.32, vec2(1.0, 1.0), shadDir, castS, contactAo);
             }
             if (uRugWestFeet.y < 50.0) {
               vec2 wfA = uRugWestFeet.xy + vec2(0.0, 0.022);
               vec2 wfB = uRugWestFeet.zw + vec2(0.0, 0.018);
               float wTight = max(1.0 - smoothstep(0.036, 0.128, length((p - wfA) * vec2(0.90, 1.06))), 1.0 - smoothstep(0.042, 0.136, length((p - wfB) * vec2(0.88, 1.04))));
               float wSoleLip = max(1.0 - smoothstep(0.015, 0.054, length((p - (wfA + vec2(0.014, 0.024))) * vec2(0.84, 1.42))), 1.0 - smoothstep(0.018, 0.060, length((p - (wfB + vec2(0.012, 0.020))) * vec2(0.82, 1.38))));
               contactAo = max(contactAo, max(wTight * 0.99, wSoleLip * 1.00));
               castS = max(castS, max(1.0 - smoothstep(0.036, 0.112, rugSegDist(p, wfA, wfA + shadDir * 0.28)), 1.0 - smoothstep(0.038, 0.112, rugSegDist(p, wfB, wfB + shadDir * 0.26))) * 0.85);
               castS = max(castS, (1.0 - smoothstep(0.12, 0.36, length((p - (vec2(-0.72, -0.10) + shadDir * 0.60)) * vec2(0.95, 1.15)))) * 0.64);
             }
             if (uRugEastFeet.y < 50.0) {
               vec2 efA = uRugEastFeet.xy + vec2(0.0, 0.036);
               vec2 efB = uRugEastFeet.zw + vec2(0.0, 0.026);
               float eTight = max(1.0 - smoothstep(0.046, 0.160, length((p - efA) * vec2(0.82, 0.94))), 1.0 - smoothstep(0.046, 0.154, length((p - efB) * vec2(0.82, 0.96))));
               float eSoleLip = max(1.0 - smoothstep(0.020, 0.076, length((p - (efA + vec2(-0.008, 0.044))) * vec2(0.74, 1.25))), 1.0 - smoothstep(0.022, 0.070, length((p - (efB + vec2(-0.008, 0.032))) * vec2(0.78, 1.30))));
               contactAo = max(contactAo, max(eTight * 0.99, eSoleLip * 1.00));
               castS = max(castS, max(1.0 - smoothstep(0.042, 0.124, rugSegDist(p, efA, efA + shadDir * 0.30)), 1.0 - smoothstep(0.042, 0.120, rugSegDist(p, efB, efB + shadDir * 0.28))) * 0.85);
               castS = max(castS, (1.0 - smoothstep(0.12, 0.36, length((p - (vec2(0.72, -0.10) + shadDir * 0.60)) * vec2(0.95, 1.15)))) * 0.64);
             }
             float visR = clamp((1.0 - castS * 0.76) * (1.0 - contactAo * 0.90), 0.05, 1.0);
             diffuseColor.rgb *= mix(vec3(1.0), isKitR ? vec3(0.28, 0.23, 0.20) : vec3(0.22, 0.18, 0.17), clamp(castS, 0.0, 0.92));
             diffuseColor.rgb *= mix(vec3(1.0), isKitR ? vec3(0.08, 0.06, 0.06) : vec3(0.06, 0.05, 0.05), clamp(contactAo, 0.0, 0.98));
             if (isKitR) {
               diffuseColor.rgb += vec3(0.055, 0.040, 0.015) * sunBeam * visR;
             } else if (isConsR) {
               float flkR = 0.58 + 0.24 * sin(uRugTime * 7.8) + 0.18 * cos(uRugTime * 13.1 + 0.9);
               float hearthR = (1.0 - smoothstep(-0.90, 0.85, p.x)) * (1.0 - smoothstep(-0.50, 1.20, p.y));
               float gardenR = smoothstep(-0.30, 1.10, p.x);
               diffuseColor.rgb += vec3(0.072, 0.032, 0.007) * hearthR * flkR * visR;
               diffuseColor.rgb += vec3(0.036, 0.030, 0.014) * gardenR * visR;
             } else {
               float salonR = 1.0 - smoothstep(0.25, 1.50, length(p));
               diffuseColor.rgb += vec3(0.038, 0.028, 0.012) * salonR * visR;
             }
           }`,
        );
    };
    rugMat.customProgramCacheKey = () => 'indoor-rug-living-shadows-v4';
    this.rugMesh = new THREE.Mesh(rugGeom, rugMat);
    this.rugMesh.position.set(0, FLOOR_Y + 0.0022, 0.0);
    this.rugMesh.receiveShadow = true;
    this.rugMesh.visible = false;
    this.root.add(this.rugMesh);

    // 1D. World-Accurate Multi-Footprint Table-Leg & Chair-Leg Contact Ambient Occlusion Decal
    const aoGeom = new THREE.PlaneGeometry(1.70, 1.48);
    aoGeom.rotateX(-Math.PI * 0.5);
    const aoMat = new THREE.MeshBasicMaterial({
      color: '#FFFFFF',
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    this.contactAoMesh = new THREE.Mesh(aoGeom, aoMat);
    this.contactAoMesh.position.set(0, FLOOR_Y + 0.0045, -0.08);
    this.contactAoMesh.renderOrder = 1;
    this.root.add(this.contactAoMesh);

    // 1E. 3D Architectural Room Wainscoting / Stone Terrace Curb / Art Deco Gallery Balustrade (<= 2 draw calls!)
    this.roomArchGroup.name = 'RoomArchitecturalPerimeter';
    this.archPrimaryMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      vertexColors: true,
      roughness: 0.62,
      metalness: 0.03,
      fog: false,
    });
    this.archPrimaryMat.onBeforeCompile = (shader) => {
      shader.uniforms.uArchTime = this.archTimeUniform;
      shader.uniforms.uArchIsParkBench = this.archIsParkBenchUniform;
      shader.uniforms.uArchWorldMode = this.archWorldModeUniform;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uArchTime;
           uniform float uArchIsParkBench;
           uniform float uArchWorldMode;
           varying vec3 vArchWorldPos;
           varying vec3 vArchWorldNormal;`,
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
           vArchWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
           vArchWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uArchTime;
           uniform float uArchIsParkBench;
           uniform float uArchWorldMode;
           varying vec3 vArchWorldPos;
           varying vec3 vArchWorldNormal;
           float gArchIsIron = 0.0;
           float gArchMossMask = 0.0;

           float archHash(vec2 p) {
             p = fract(p * vec2(127.1, 311.7));
             p += dot(p, p + 34.23);
             return fract(p.x * p.y);
           }
           float archNoise(vec2 p) {
             vec2 i = floor(p);
             vec2 f = fract(p);
             vec2 u = f * f * (3.0 - 2.0 * f);
             return mix(
               mix(archHash(i), archHash(i + vec2(1.0, 0.0)), u.x),
               mix(archHash(i + vec2(0.0, 1.0)), archHash(i + vec2(1.0, 1.0)), u.x),
               u.y
             );
           }
           // True 3D chiseled weathered limestone relief heightfield (used for BOTH albedo AND analytic 3D normal perturbation!)
           float archStoneRelief(vec3 wp, vec3 wn) {
             float isTop = smoothstep(0.45, 0.82, abs(wn.y));
             vec2 st = isTop > 0.5 ? wp.xz : vec2(wp.x + wp.z * 0.45, wp.y);
             float courseY = (wp.y + 0.74) * 9.5;
             float rowId = floor(courseY);
             float rowF = fract(courseY);
             float colC = (wp.x + wp.z * 0.35) * 2.5 + mod(rowId, 2.0) * 0.47;
             float colF = fract(colC);
             float hJ = 1.0 - smoothstep(0.008, 0.032, min(rowF, 1.0 - rowF));
             float vJ = 1.0 - smoothstep(0.006, 0.024, min(colF, 1.0 - colF));
             float slabF = fract(wp.x * 1.78 + 0.14);
             float slabJ = (1.0 - smoothstep(0.005, 0.020, min(slabF, 1.0 - slabF))) * isTop;
             float jnt = max(max(hJ, vJ) * (1.0 - isTop), slabJ);
             float n1 = archNoise(st * 16.0 + vec2(2.4, 1.1));
             float n2 = archNoise(st * 44.0 + vec2(5.1, 2.7));
             float n3 = archNoise(st * 110.0 + vec2(9.3, 6.2));
             float pits = smoothstep(0.68, 0.94, n2 * 0.55 + n3 * 0.45) * 0.35;
             return (n1 * 0.45 + n2 * 0.35 + n3 * 0.20) * 0.55 - pits - jnt * 1.25;
           }`,
        )
        .replace(
          '#include <map_fragment>',
          `#ifdef USE_MAP
             // Bypass UV-stretched honed_stone texture on park_bench balustrade (we render crisp 3D world-space normal-mapped limestone!)
             if (uArchIsParkBench < 0.5) {
               vec4 sampledDiffuseColor = texture2D( map, vMapUv );
               diffuseColor *= sampledDiffuseColor;
             }
           #endif`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           if (uArchIsParkBench > 0.5) {
             vec3 wp = vArchWorldPos;
             vec3 wn = normalize(vArchWorldNormal);
             float baseLuma = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
             // Wrought-iron railings & balusters have dark charcoal vertex colors (#222726 -> linear ~0.02); limestone > 0.07
             gArchIsIron = (baseLuma < 0.055 && wp.y > -0.605) ? 1.0 : 0.0;

             if (gArchIsIron > 0.5) {
               // Hand-forged oiled charcoal-bronze wrought iron catching crisp warm golden-hour rim highlights
               float forgeNoise = archNoise(wp.xy * 36.0 + wp.z * 22.0);
               diffuseColor.rgb = vec3(0.052, 0.050, 0.044) * (0.82 + 0.36 * forgeNoise);
               float topRim = smoothstep(0.28, 0.90, wn.y);
               float sideSun = max(0.0, dot(wn, normalize(vec3(1.35, 2.85, -1.05))));
               diffuseColor.rgb += vec3(0.11, 0.088, 0.048) * (topRim * 0.72 + sideSun * 0.38);
             } else {
               // True 3D World-Space Weathered European Cotswold/Bath Limestone matching the 3-arch stone bridge!
               float isTopFace = smoothstep(0.45, 0.82, abs(wn.y));
               float isVerticalWall = 1.0 - isTopFace;
               vec2 stCoord = isTopFace > 0.5 ? wp.xz : vec2(wp.x + wp.z * 0.45, wp.y);

               // 1. Crisp carved ashlar joints & narrow transverse cut-stone coping joints (ZERO blurry blotches!)
               float courseY = (wp.y + 0.74) * 9.5;
               float rowId = floor(courseY);
               float rowFrac = fract(courseY);
               float colCoord = (wp.x + wp.z * 0.35) * 2.5 + mod(rowId, 2.0) * 0.47;
               float colId = floor(colCoord);
               float colFrac = fract(colCoord);
               float hJoint = 1.0 - smoothstep(0.008, 0.032, min(rowFrac, 1.0 - rowFrac));
               float vJoint = 1.0 - smoothstep(0.006, 0.024, min(colFrac, 1.0 - colFrac));

               float slabCoord = wp.x * 1.78 + 0.14;
               float slabId = floor(slabCoord);
               float slabFrac = fract(slabCoord);
               float slabJoint = (1.0 - smoothstep(0.005, 0.020, min(slabFrac, 1.0 - slabFrac))) * isTopFace;
               float jointMask = max(max(hJoint, vJoint) * isVerticalWall, slabJoint);

               // Natural per-block stone variation & fine weathered mineral grain matching the bridge masonry
               float blockSeed = isTopFace > 0.5 ? archHash(vec2(slabId, 7.3)) : archHash(vec2(colId, rowId));
               vec3 blockTone = mix(vec3(0.76, 0.74, 0.68), vec3(1.14, 1.07, 0.93), blockSeed);
               float pitA = archNoise(stCoord * 16.0 + vec2(2.4, 1.1));
               float pitB = archNoise(stCoord * 44.0 + vec2(5.1, 2.7));
               float pitC = archNoise(stCoord * 110.0 + vec2(9.3, 6.2));
               float stoneGrain = 0.70 + (pitA * 0.44 + pitB * 0.34 + pitC * 0.22) * 0.52;
               float mineralSpeck = smoothstep(0.76, 0.92, pitB * 0.5 + pitC * 0.5) * 0.14;
               diffuseColor.rgb *= blockTone * stoneGrain;
               diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.56, 0.54, 0.45), mineralSpeck);

               // Crisp deep carved mortar grooves
               diffuseColor.rgb *= mix(1.0, 0.26, jointMask);

               // Fine-grained dark forest-olive velvet moss strictly hugging crevices, damp floor base & tight cracks (ZERO mint airbrush blobs!)
               float mossCluster = archNoise(wp.xz * 7.5 + vec2(wp.y * 8.0, 1.8));
               float mossVelvet = archNoise(wp.xz * 26.0 + vec2(wp.y * 18.0, 7.1));
               float mossTex = smoothstep(0.36, 0.76, mossCluster * 0.58 + mossVelvet * 0.42);
               float lowCrevice = 1.0 - smoothstep(-0.738, -0.655, wp.y);
               float underLipZone = (1.0 - smoothstep(-0.642, -0.624, wp.y)) * smoothstep(-0.685, -0.652, wp.y) * isVerticalWall;
               float copingCreviceMoss = isTopFace * slabJoint * mossTex * 0.72;
               gArchMossMask = clamp((lowCrevice * 0.92 + jointMask * 0.75 + underLipZone * 0.45) * mossTex + copingCreviceMoss, 0.0, 0.85);
               diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.068, 0.102, 0.038), gArchMossMask * 0.82);

               // Crisp architectural shading: deep under-coping overhang shadow + floor crevice AO + sunlit front coping bevel catchlight!
               float underCopingShadow = (1.0 - smoothstep(-0.642, -0.625, wp.y)) * smoothstep(-0.688, -0.648, wp.y) * smoothstep(0.32, 0.85, wn.z);
               float baseFloorAo = 1.0 - 0.66 * (1.0 - smoothstep(-0.742, -0.672, wp.y));
               diffuseColor.rgb *= (1.0 - underCopingShadow * 0.62) * baseFloorAo;

               // Shared willow-canopy dappled sunlight across balustrade coping & piers!
               vec2 drift = vec2(uArchTime * 0.09, -uArchTime * 0.05);
               float archDapple = smoothstep(0.32, 0.72, archNoise(wp.xz * 1.75 + drift) * 0.65 + archNoise(wp.xz * 3.7 - drift) * 0.35);
               float topSun = smoothstep(0.45, 0.92, wn.y);
               diffuseColor.rgb *= mix(vec3(0.72, 0.77, 0.85), vec3(1.20, 1.11, 0.92), archDapple);
               diffuseColor.rgb += vec3(0.095, 0.072, 0.034) * topSun * (0.40 + 0.60 * archDapple) * (1.0 - jointMask);
             }
           } else if (abs(uArchWorldMode - 2.0) < 0.4) {
             // GRANDMA'S MORNING KITCHEN: Shadowed matte cabinet toe-kick & walnut floor shoe (ZERO bright white pipe in front of stove!)
             vec3 wp = vArchWorldPos;
             float floorAo = mix(0.56, 1.0, smoothstep(-0.742, -0.706, wp.y));
             float topShadowLip = mix(1.0, 0.72, smoothstep(-0.696, -0.684, wp.y));
             float leftSun = 1.0 - smoothstep(-1.4, 1.6, wp.x);
             diffuseColor.rgb *= floorAo * topShadowLip;
             diffuseColor.rgb += vec3(0.018, 0.013, 0.005) * leftSun * (0.75 + 0.25 * sin(uArchTime * 0.75));
           } else if (abs(uArchWorldMode - 3.0) < 0.4) {
             // ABYSSAL AQUARIUM GALLERY: Compacted 1-draw honed Atlantic basalt curb + patinated verdigris-bronze coping w/ subtle underwater caustic kiss!
             vec3 wp = vArchWorldPos;
             vec3 wn = normalize(vArchWorldNormal);
             float isBronzeCap = smoothstep(-0.650, -0.642, wp.y);
             float floorAo = mix(0.52, 1.0, smoothstep(-0.742, -0.680, wp.y));
             float slateGran = 0.90 + 0.20 * archNoise(wp.xz * 18.0 + wp.y * 22.0);
             float cWave = pow(0.5 + 0.5 * sin(wp.x * 8.5 + wp.y * 14.0 + uArchTime * 1.15), 3.0)
                         * 0.55 + pow(0.5 + 0.5 * cos(wp.x * 13.0 - uArchTime * 0.92 + 1.1), 3.4) * 0.45;
             float topKiss = 0.28 + 0.72 * smoothstep(0.15, 0.85, wn.y);
             diffuseColor.rgb *= floorAo * mix(slateGran, 0.96, isBronzeCap);
             diffuseColor.rgb += vec3(0.040, 0.185, 0.220) * cWave * topKiss * mix(0.34, 0.46, isBronzeCap);
           } else if (abs(uArchWorldMode - 4.0) < 0.4) {
             // SUNLIT GLASS CONSERVATORY: World-space weathered carved French limestone hearthstone (left, ZERO UV stretch!)
             // with warm dancing firelight bounce & grounded contact AO vs low dark-bronze French-door sill (right)!
             vec3 wp = vArchWorldPos;
             vec3 wn = normalize(vArchWorldNormal);
             float isHearthStone = 1.0 - smoothstep(-0.52, -0.46, wp.x);
             float floorAo = mix(0.42, 1.0, smoothstep(-0.742, -0.710, wp.y));
             float flkA = 0.58 + 0.24 * sin(uArchTime * 7.8) + 0.18 * cos(uArchTime * 13.1 + 0.9);
             if (isHearthStone > 0.01) {
               // Deeply weathered chiseled French limestone matching the carved mantel blocks right above it (ZERO smooth beige slab!)
               float sCoarse = archNoise(wp.xz * 6.5 + vec2(wp.y * 14.0, 2.1));
               float sMed = archNoise(wp.xz * 19.0 + vec2(3.3, wp.y * 18.0));
               float sFine = archNoise(wp.xz * 48.0 + vec2(4.7, wp.y * 32.0));
               float sPit = smoothstep(0.55, 0.85, archNoise(wp.xz * 82.0 + vec2(9.1, 1.4)));
               float jointLine = 1.0 - 0.34 * (1.0 - smoothstep(0.0, 0.016, abs(fract((wp.x + 0.20) * 1.48) - 0.5)));
               float frontBevel = mix(0.68, 1.0, smoothstep(0.10, 0.75, wn.y));
               float rightEdgeAo = mix(0.50, 1.0, 1.0 - smoothstep(-0.62, -0.48, wp.x));
               float sootShadow = mix(0.58, 1.0, smoothstep(-1.55, -1.26, wp.z));
               vec3 stoneCol = mix(vec3(0.20, 0.18, 0.15), vec3(0.36, 0.32, 0.27), sCoarse * 0.45 + sMed * 0.32 + sFine * 0.23);
               stoneCol *= (1.0 - sPit * 0.16) * jointLine * frontBevel * floorAo * rightEdgeAo * sootShadow;
               // Warm dancing amber-orange firelight reflection kissing the carved limestone hearth right below the flames!
               float fireDist = length((wp.xz - vec2(-1.26, -1.46)) * vec2(0.92, 1.55));
               float fireBounce = exp(-fireDist * fireDist * 1.55) * (0.76 + 0.24 * flkA);
               stoneCol += vec3(0.38, 0.16, 0.026) * fireBounce * (0.50 + 0.50 * sMed);
               diffuseColor.rgb = mix(diffuseColor.rgb * floorAo, stoneCol, isHearthStone);
             } else {
               float doorKiss = (1.0 - smoothstep(0.20, 1.20, abs(wp.x - 1.24))) * 0.055;
               diffuseColor.rgb *= floorAo;
               diffuseColor.rgb += vec3(0.42, 0.40, 0.30) * doorKiss;
             }
           } else if (abs(uArchWorldMode - 5.0) < 0.4) {
             // RAINY ORIENT EXPRESS PULLMAN: Hand-rubbed Art-Deco burl-mahogany carriage wainscoting dado + subtle vertical panel recess + dual lamp/moonlight grazing!
             vec3 wp = vArchWorldPos;
             vec3 wn = normalize(vArchWorldNormal);
             float floorAo = mix(0.70, 1.0, smoothstep(-0.742, -0.680, wp.y));
             float underSillAo = 1.0 - 0.18 * smoothstep(-0.650, -0.624, wp.y) * (1.0 - smoothstep(0.35, 0.85, wn.y));
             float panelGroove = 1.0 - 0.16 * (1.0 - smoothstep(0.015, 0.042, abs(fract(wp.x * 1.08 + 0.5) - 0.5)));
             float sillCatch = smoothstep(0.45, 0.92, wn.y) * smoothstep(-0.630, -0.598, wp.y);
             float moonKiss = (1.0 - smoothstep(0.2, 2.2, abs(wp.x - 0.35))) * (0.35 + 0.65 * sillCatch);
             float lampKiss = (1.0 - smoothstep(0.2, 2.4, abs(wp.x - 0.55))) * (0.40 + 0.60 * sillCatch);
             diffuseColor.rgb *= floorAo * underSillAo * panelGroove;
             diffuseColor.rgb += vec3(0.014, 0.028, 0.052) * moonKiss * 0.45;
             diffuseColor.rgb += vec3(0.036, 0.022, 0.008) * lampKiss * 0.50;
           } else if (abs(uArchWorldMode - 6.0) < 0.4) {
             // MIDNIGHT JAZZ & VELVET PARLOR: Deep espresso-walnut penthouse baseboard (~28% richer/darker so crystal tumbler & amber candle silhouette cleanly!)
             vec3 wp = vArchWorldPos;
             float isGiltBead = smoothstep(-0.678, -0.672, wp.y);
             float floorAo = mix(0.46, 0.72, smoothstep(-0.742, -0.692, wp.y));
             float sconceWarm = max(1.0 - smoothstep(0.15, 0.95, abs(wp.x + 1.65)), 1.0 - smoothstep(0.15, 0.95, abs(wp.x - 1.65)));
             diffuseColor.rgb *= floorAo;
             diffuseColor.rgb += vec3(0.024, 0.016, 0.006) * sconceWarm * (0.55 + 0.45 * isGiltBead);
           }`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
           if (uArchIsParkBench > 0.5) {
             if (gArchIsIron > 0.5) {
               roughnessFactor = 0.28;
             } else {
               roughnessFactor = mix(0.74, 0.97, gArchMossMask);
             }
           } else if (abs(uArchWorldMode - 2.0) < 0.4) {
             // Dead-matte shadowed farmhouse toe-kick & walnut floor shoe
             roughnessFactor = 0.88;
           } else if (abs(uArchWorldMode - 3.0) < 0.4) {
             // Honed Atlantic basalt below (-0.646m) + calm satin patinated verdigris-bronze coping above (ZERO bright chrome bumper glare!)
             float isBronzeCapR = smoothstep(-0.650, -0.642, vArchWorldPos.y);
             roughnessFactor = mix(0.68, 0.46, isBronzeCapR);
           } else if (abs(uArchWorldMode - 4.0) < 0.4) {
             roughnessFactor = 0.72;
           } else if (abs(uArchWorldMode - 5.0) < 0.4) {
             // Hand-rubbed French-polished mahogany carriage wainscoting dado (brass skirting & bead use dedicated archMetalMat!)
             roughnessFactor = clamp(roughnessFactor, 0.40, 0.58);
           } else if (abs(uArchWorldMode - 6.0) < 0.4) {
             float isGiltR = smoothstep(-0.678, -0.672, vArchWorldPos.y);
             roughnessFactor = mix(0.54, 0.30, isGiltR);
           }`,
        )
        .replace(
          '#include <metalnessmap_fragment>',
          `#include <metalnessmap_fragment>
           if (uArchIsParkBench > 0.5 && gArchIsIron > 0.5) {
             metalnessFactor = 0.80;
           } else if (abs(uArchWorldMode - 3.0) < 0.4) {
             float isBronzeCapM = smoothstep(-0.650, -0.642, vArchWorldPos.y);
             metalnessFactor = mix(0.04, 0.62, isBronzeCapM);
           } else if (abs(uArchWorldMode - 4.0) < 0.4) {
             float isDoorM = smoothstep(0.56, 0.60, vArchWorldPos.x);
             float isBronzeSaddleM = isDoorM * smoothstep(-0.718, -0.715, vArchWorldPos.y);
             metalnessFactor = mix(0.02, 0.68, isBronzeSaddleM);
           } else if (abs(uArchWorldMode - 5.0) < 0.4) {
             metalnessFactor = 0.03;
           } else if (abs(uArchWorldMode - 6.0) < 0.4) {
             float isGiltM = smoothstep(-0.678, -0.672, vArchWorldPos.y);
             metalnessFactor = mix(0.03, 0.78, isGiltM);
           }`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#ifdef USE_NORMALMAP_OBJECTSPACE
             if (uArchIsParkBench < 0.5) {
               normal = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
               #ifdef FLIP_SIDED
                 normal = - normal;
               #endif
               #ifdef DOUBLE_SIDED
                 normal = normal * faceDirection;
               #endif
               normal = normalize( normalMatrix * normal );
             }
           #elif defined( USE_NORMALMAP_TANGENTSPACE )
             if (uArchIsParkBench < 0.5) {
               vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
               mapN.xy *= normalScale;
               normal = normalize( tbn * mapN );
             }
           #elif defined( USE_BUMPMAP )
             if (uArchIsParkBench < 0.5) {
               normal = perturbNormalArb( - vViewPosition, normal, dHdxy_fwd(), faceDirection );
             }
           #endif
           if (uArchIsParkBench > 0.5) {
             // Analytic 3D world-space normal perturbation for real chiseled limestone pores, coping joints & hammered iron!
             vec3 wnArch = normalize(vArchWorldNormal);
             float eps = 0.0035;
             float h0 = archStoneRelief(vArchWorldPos, wnArch);
             vec3 gWorld = vec3(
               archStoneRelief(vArchWorldPos + vec3(eps, 0.0, 0.0), wnArch) - h0,
               archStoneRelief(vArchWorldPos + vec3(0.0, eps, 0.0), wnArch) - h0,
               archStoneRelief(vArchWorldPos + vec3(0.0, 0.0, eps), wnArch) - h0
             ) / eps;
             // Project gradient strictly onto surface tangent plane so geometric face normals stay clean
             gWorld -= wnArch * dot(gWorld, wnArch);
             float bumpGain = gArchIsIron > 0.5 ? 0.008 : 0.042;
             vec3 bumpedWorldN = normalize(wnArch - gWorld * bumpGain);
             normal = normalize((viewMatrix * vec4(bumpedWorldN, 0.0)).xyz);
           }`,
        )
        .replace(
          '#include <dithering_fragment>',
          `#include <dithering_fragment>
           if (uArchIsParkBench > 0.5) {
             float archDist = length(cameraPosition - vArchWorldPos);
             float archHaze = smoothstep(4.2, 17.0, archDist);
             gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.85, 0.81, 0.70), archHaze * 0.58);
           }`,
        );
    };
    this.archPrimaryMat.customProgramCacheKey = () => 'arch-park-living-v8';
    this.archMetalMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      vertexColors: true,
      roughness: 0.26,
      metalness: 0.88,
      envMapIntensity: 0.85,
      fog: false,
    });
    this.archMetalMat.onBeforeCompile = (shader) => {
      shader.uniforms.uArchMetalTime = this.archTimeUniform;
      shader.uniforms.uArchMetalMode = this.archWorldModeUniform;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vArchMetalPos;\nvarying vec3 vArchMetalNorm;`)
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>\nvArchMetalPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvArchMetalNorm = normalize(mat3(modelMatrix) * objectNormal);`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>\nuniform float uArchMetalTime;\nuniform float uArchMetalMode;\nvarying vec3 vArchMetalPos;\nvarying vec3 vArchMetalNorm;`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
           if (abs(uArchMetalMode - 3.0) < 0.4) {
             // Subtle underwater gallery caustic sheen across bronze trim & floor curb
             float upMask = 0.30 + 0.70 * smoothstep(0.10, 0.85, vArchMetalNorm.y);
             float cA = pow(0.5 + 0.5 * sin(vArchMetalPos.x * 7.8 + uArchMetalTime * 1.15), 3.2);
             float cB = pow(0.5 + 0.5 * cos(vArchMetalPos.x * 12.6 - uArchMetalTime * 0.88 + 1.3), 3.6);
             totalEmissiveRadiance += vec3(0.055, 0.24, 0.28) * (cA * 0.58 + cB * 0.42) * upMask * 0.36;
           }`,
        );
    };
    this.archMetalMat.customProgramCacheKey = () => 'arch-metal-caustic-v2';
    this.root.add(this.roomArchGroup);

    // 1F. Real-Time Procedural WebGL2 Living World for park_bench + Reusable Indoor Living World for kitchen_morning & aquarium_slate!
    this.parkLivingWorld = new ParkBenchLivingWorld(this.maxAnisotropy);
    this.parkLivingWorld.setActive(false);
    this.root.add(this.parkLivingWorld.root);
    this.indoorLivingWorld = new IndoorLivingWorld(this.maxAnisotropy);
    this.root.add(this.indoorLivingWorld.root);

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
    this.beamTexture = beamTex;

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
      // Strictly 1 compacted mesh (archPrimaryMat only -> 1 draw call, <= 4,800 tris) for lakeside terrace, wings, bridge, pier, far bank, trunks & moored rowboat!
      // 1. Solid sculpted European limestone terrace parapet wall + beveled coping sealing patio -> pond horizon cleanly
      //    (raises parapet to FLOOR_Y + 0.34..0.395m so ZERO flat 2D grassy bank/dock slices through open iron bars behind West/East rivals!)
      const retainingWall = new THREE.Mesh(
        tintGeometry(createProsceniumMoldingGeometry(0.056, -0.056, FLOOR_Y - 0.22, FLOOR_Y), '#534C3E', 0.58),
        this.archPrimaryMat,
      );
      // [BUG-S4-C4-13 PRODUCER P0 FIX]: Flush warm weathered mossy sandstone terrace edging (height 0.028m, warm sandstone tone)
      // killing the glaring pale-white concrete curb wall that created a double-patio seam behind 6-Max chairs!
      const plinth = new THREE.Mesh(
        tintGeometry(createProsceniumMoldingGeometry(0.056, -0.036, FLOOR_Y, FLOOR_Y + 0.020), '#564E3F', 0.62),
        this.archPrimaryMat,
      );
      const coping = new THREE.Mesh(
        tintGeometry(createProsceniumMoldingGeometry(0.064, -0.042, FLOOR_Y + 0.020, FLOOR_Y + 0.028), '#685E4C', 0.72),
        this.archPrimaryMat,
      );
      this.roomArchGroup.add(retainingWall, plinth, coping);

      const edgePt = sampleProsceniumWall(WALL_HALF_SPAN_X);
      for (const side of [-1, 1] as const) {
        const flankW = 6.4;
        const flankCx = side * (WALL_HALF_SPAN_X - 0.01 + flankW * 0.5);
        const apron = new THREE.Mesh(
          tintGeometry(new THREE.BoxGeometry(flankW, 0.22, 4.96), '#524A3C', 0.66),
          this.archPrimaryMat,
        );
        apron.position.set(flankCx, FLOOR_Y - 0.132, edgePt.z + 2.48);

        const flankCoping = new THREE.Mesh(
          tintGeometry(new THREE.BoxGeometry(flankW, 0.028, 0.14), '#655B4A', 0.72),
          this.archPrimaryMat,
        );
        flankCoping.position.set(flankCx, FLOOR_Y + 0.014, edgePt.z - 0.01);
        this.roomArchGroup.add(apron, flankCoping);
      }
      // Background stone arch bridge, willow grove, antique boathouse, carved balustrade & 360-deg flanks render in Ultra-HD inside ParkBenchLivingWorld!
    } else if (worldId === 'aquarium_slate') {
      // North Star 02b Abyssal Nautilus Gallery: Sleek low dark riveted-iron baseboard hugging the z=-1.59m Nautilus bulkhead wall
      // (kills the bright green mid-wall verdigrisCoping shelf behind Gus!)
      const basaltCurb = new THREE.Mesh(
        tintGeometry(
          createCycloramaCurvedMoldingGeometry(0.072, 0.012, FLOOR_Y, FLOOR_Y + 0.056, -6.8, 6.8, 48),
          '#0D151A',
          0.62,
        ),
        this.archPrimaryMat,
      );
      const bronzeFillet = new THREE.Mesh(
        tintGeometry(
          createCycloramaCurvedMoldingGeometry(0.076, 0.052, FLOOR_Y + 0.055, FLOOR_Y + 0.068, -6.8, 6.8, 48),
          '#4B3C22',
          0.78,
        ),
        this.archPrimaryMat,
      );
      basaltCurb.position.z = 0.96;
      bronzeFillet.position.z = 0.96;
      this.roomArchGroup.add(basaltCurb, bronzeFillet);
    } else if (worldId === 'kitchen_morning') {
      // Curved recessed shadowed farmhouse cabinet toe-kick & oiled-walnut floor shoe hugging the cyclorama seamlessly (closes 0.99m floor chasm, 1 compacted draw call!)
      const shoeMolding = new THREE.Mesh(
        tintGeometry(
          createCycloramaCurvedMoldingGeometry(0.072, 0.012, FLOOR_Y, FLOOR_Y + 0.018, -6.8, 6.8, 48),
          '#4B3320',
          0.68,
        ),
        this.archPrimaryMat,
      );
      const toeKickPlinth = new THREE.Mesh(
        tintGeometry(
          createCycloramaCurvedMoldingGeometry(0.064, 0.010, FLOOR_Y + 0.018, FLOOR_Y + 0.052, -6.8, 6.8, 48),
          '#72604B',
          0.80,
        ),
        this.archPrimaryMat,
      );
      const shadowBead = new THREE.Mesh(
        tintGeometry(
          createCycloramaCurvedMoldingGeometry(0.070, 0.010, FLOOR_Y + 0.050, FLOOR_Y + 0.060, -6.8, 6.8, 48),
          '#806E58',
          0.84,
        ),
        this.archPrimaryMat,
      );
      this.roomArchGroup.add(shoeMolding, toeKickPlinth, shadowBead);
    } else if (worldId === 'conservatory_hearth') {
      // Conservatory Hearth: Recessed dark smoked-walnut shoe hugging cyclorama flush (Stage 4 C7: 0.032m flush #140F0B kills pale curved lip!)
      const hearthPlinth = new THREE.Mesh(
        tintGeometry(
          createCycloramaCurvedMoldingGeometry(0.032, 0.008, FLOOR_Y, FLOOR_Y + 0.014, -6.8, -0.48, 28),
          '#140F0B',
          0.24,
        ),
        this.archPrimaryMat,
      );
      const bookcaseShadowShoe = new THREE.Mesh(
        tintGeometry(
          createCycloramaCurvedMoldingGeometry(0.054, 0.010, FLOOR_Y, FLOOR_Y + 0.020, -0.50, 0.50, 12),
          '#160E09',
          0.42,
        ),
        this.archPrimaryMat,
      );
      const doorSill = new THREE.Mesh(
        tintGeometry(
          createCycloramaCurvedMoldingGeometry(0.10, 0.010, FLOOR_Y, FLOOR_Y + 0.022, 0.48, 6.8, 28),
          '#1C1510',
          0.46,
        ),
        this.archPrimaryMat,
      );
      const doorBrassTrack = new THREE.Mesh(
        tintGeometry(
          createCycloramaCurvedMoldingGeometry(0.088, 0.062, FLOOR_Y + 0.020, FLOOR_Y + 0.026, 0.48, 6.8, 28),
          '#3A2C19',
          0.62,
        ),
        this.archPrimaryMat,
      );
      this.roomArchGroup.add(hearthPlinth, bookcaseShadowShoe, doorSill, doorBrassTrack);
    } else if (worldId === 'pullman_express') {
      // Curved 1920s Art-Deco burl-mahogany carriage wainscoting dado wall + beveled window-sill cap + raised panel stiles (archPrimaryMat)
      // paired with genuine metallic brushed-brass skirting kickplate & dado inlay bead (archMetalMat) following IndoorLivingWorld's cyclorama arc!
      // Compacts cleanly to 2 draw calls total, sealing 100% of the floor-to-horizon junction across all camera pitches & +-0.52 rad orbits.
      this.archPrimaryMat.envMapIntensity = 0.56;
      this.archMetalMat.envMapIntensity = 0.85;
      const wainscotWall = new THREE.Mesh(
        tintGeometry(
          createCycloramaCurvedMoldingGeometry(0.088, 0.020, FLOOR_Y, FLOOR_Y + 0.122, -6.8, 6.8, 48),
          '#7D4425',
          0.88,
        ),
        this.archPrimaryMat,
      );
      const sillCap = new THREE.Mesh(
        tintGeometry(
          createCycloramaCurvedMoldingGeometry(0.118, 0.018, FLOOR_Y + 0.120, FLOOR_Y + 0.146, -6.8, 6.8, 48),
          '#8E522E',
          0.92,
        ),
        this.archPrimaryMat,
      );
      this.roomArchGroup.add(wainscotWall, sillCap);
      // (Omitted flat BoxGeometry stiles — their flat face normals rendered as pitch-black rectangular cutouts along the curved mahogany dado!)
      // Genuine metallic brushed-brass floor skirting kickplate molding + upper dado inlay fillet bead
      const brassSkirting = new THREE.Mesh(
        tintGeometry(
          createCycloramaCurvedMoldingGeometry(0.104, 0.080, FLOOR_Y, FLOOR_Y + 0.024, -6.8, 6.8, 48),
          '#C29642',
          0.74,
        ),
        this.archMetalMat,
      );
      const brassDadoBead = new THREE.Mesh(
        tintGeometry(
          createCycloramaCurvedMoldingGeometry(0.106, 0.082, FLOOR_Y + 0.108, FLOOR_Y + 0.120, -6.8, 6.8, 48),
          '#CCA04A',
          0.84,
        ),
        this.archMetalMat,
      );
      this.roomArchGroup.add(brassSkirting, brassDadoBead);
    } else {
      // Curved 1920s Art-Deco dark-walnut penthouse baseboard & gilded-brass trim strip hugging the cyclorama seamlessly (closes 0.99m floor chasm, 1 compacted draw call!)
      const baseboard = new THREE.Mesh(
        tintGeometry(
          createCycloramaCurvedMoldingGeometry(0.084, 0.012, FLOOR_Y, FLOOR_Y + 0.068, -6.8, 6.8, 48),
          '#2B1710',
          0.68,
        ),
        this.archPrimaryMat,
      );
      const giltStrip = new THREE.Mesh(
        tintGeometry(
          createCycloramaCurvedMoldingGeometry(0.090, 0.064, FLOOR_Y + 0.066, FLOOR_Y + 0.078, -6.8, 6.8, 48),
          '#B88D3E',
          0.88,
        ),
        this.archPrimaryMat,
      );
      this.roomArchGroup.add(baseboard, giltStrip);
    }

    compactArchitecturalGroup(this.roomArchGroup);
  }

  private applyFloorAndRoomStage(worldId: CanonicalWorldId): void {
    const isPark = worldId === 'park_bench';
    const worldMode = isPark
      ? 1.0
      : worldId === 'kitchen_morning'
        ? 2.0
        : worldId === 'aquarium_slate'
          ? 3.0
          : worldId === 'conservatory_hearth'
            ? 4.0
            : worldId === 'pullman_express'
              ? 5.0
              : 6.0;
    const isLivingFloor = worldMode > 0.5;
    this.archIsParkBenchUniform.value = isPark ? 1.0 : 0.0;
    this.archWorldModeUniform.value = worldMode;
    this.floorIsParkUniform.value = isPark ? 1.0 : 0.0;
    this.floorWorldModeUniform.value = worldMode;
    // Keep archPrimaryMat.fog = false across all venues (perimeter curb sits at z=-1.55m, well inside park fog near=7.5m,
    // and indoor worlds have scene.fog = null) to avoid multi-second D3D11 HLSL shader recompiles on every venue switch!
    if (this.archPrimaryMat.fog) {
      this.archPrimaryMat.fog = false;
      this.archPrimaryMat.needsUpdate = true;
    }

    const targetFloorGeom = isPark
      ? this.parkFloorGeom
      : worldId === 'pullman_express'
        ? this.pullmanFloorGeom
        : isLivingFloor
          ? this.livingIndoorFloorGeom
          : this.indoorFloorGeom;
    if (this.floorMesh.geometry !== targetFloorGeom) {
      this.floorMesh.geometry = targetFloorGeom;
    }
    const floorMat = this.floorMesh.material as THREE.MeshStandardMaterial;
    this.pbrLibrary.bindArchitecturalFloorMaterial(worldId, floorMat);
    // All 3 living worlds use crisp per-pixel analytic directional cast shadows + contact AO in floorMat/rugMat shaders!
    applyFloorVertexColors(this.floorMesh.geometry, false);

    const rugTex = this.pbrLibrary.getParlorRugTexture(worldId);
    if (rugTex) {
      const rugMat = this.rugMesh.material as THREE.MeshStandardMaterial;
      const hadRugMap = Boolean(rugMat.map);
      rugMat.map = rugTex;
      if (!hadRugMap) rugMat.needsUpdate = true;
      this.rugMesh.visible = true;
    } else {
      this.rugMesh.visible = false;
    }

    this.contactAoMesh.visible = !isLivingFloor;
    if (!isLivingFloor) {
      const aoMat = this.contactAoMesh.material as THREE.MeshBasicMaterial;
      const hadAoMap = Boolean(aoMat.map);
      aoMat.map = this.pbrLibrary.getTableContactShadowTexture(worldId);
      if (!hadAoMap) aoMat.needsUpdate = true;
    }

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
    const ctx = c.getContext('2d');
    if (!ctx) return;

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
    const hadMap = Boolean(mat.map);
    mat.map = tex;
    if (!hadMap) mat.needsUpdate = true;
    if (old && old !== tex) old.dispose();
  }

  public isProceduralLivingWorld(worldId: WorldId): boolean {
    return resolveWorldId(worldId) === 'park_bench';
  }

  public isIndoorLivingWorld(worldId: WorldId): boolean {
    return isSupportedIndoorLivingWorld(resolveWorldId(worldId));
  }

  public isLivingWorldActive(): boolean {
    if (!this.activeWorldId) return false;
    return (
      this.activeWorldId === 'park_bench' ||
      this.indoorLivingWorld.isActiveFor(this.activeWorldId)
    );
  }

  public setTableLayoutMode(mode: TableLayoutMode): void {
    if (this.tableLayoutMode === mode) return;
    this.tableLayoutMode = mode;
    // Stage 3 C5 (Lead Kill-List #5): Keep Park Bench 6-Max on genuine sunlit beveled cedar planks (no pale green sheet over 3D plank slots!)
    this.pbrLibrary.setParkPokerBaizeMode(false);
    if (mode === 'classic_4') {
      this.activeSeatCountOverride = null;
    }
    this.syncSeatBackVisibility(this.lastRivalCount, this.lastIsPortrait, this.lastIsLobby);
  }

  /**
   * Explicitly updates active rival seat count so unoccupied 6-Max wing chairs (NW/NE) are NEVER visible
   * when fewer than 4 rivals are seated!
   */
  public setActiveSeatCount(rivalCount: number): void {
    const cleanCount = Math.max(0, Math.min(5, Math.round(rivalCount)));
    this.activeSeatCountOverride = cleanCount;
    this.syncSeatBackVisibility(cleanCount, this.lastIsPortrait, this.lastIsLobby);
  }

  public setOverheadChairHide(hide: boolean): void {
    const next = Boolean(hide);
    if (this.overheadChairHide === next) return;
    this.overheadChairHide = next;
    this.syncSeatBackVisibility(this.lastRivalCount, this.lastIsPortrait, this.lastIsLobby);
  }

  public setPortraitNorthChairOnly(enabled: boolean): void {
    const next = Boolean(enabled);
    if (this.portraitNorthChairOnly === next) return;
    this.portraitNorthChairOnly = next;
    this.syncSeatBackVisibility(this.lastRivalCount, this.lastIsPortrait, this.lastIsLobby);
  }

  public setIsolateChairCompass(compass: 'north' | 'west' | 'east' | 'none' | null): void {
    if (this.isolateChairCompass === compass) return;
    this.isolateChairCompass = compass;
    this.syncSeatBackVisibility(this.lastRivalCount, this.lastIsPortrait, this.lastIsLobby);
  }

  /**
   * BUG-VS2-07 FIX: During tight Rival TV Monitor & Split-Screen head-and-shoulders passes,
   * temporarily hide off-frame floor/rug/contact-AO/perimeter-curb/beam/particle meshes so
   * each monitor renders ONLY cyclorama + chair + isolated rival + cards (slashing 12-16 draws!).
   */
  public setMonitorPassMinimal(minimal: boolean, hideStaticTable = false): void {
    const next = Boolean(minimal);
    if (this.monitorMinimalPass === next && !hideStaticTable) return;
    this.monitorMinimalPass = next;
    if (next) {
      if (this.monitorSavedVis.length > 0) {
        for (const entry of this.monitorSavedVis) {
          entry.obj.visible = entry.vis;
        }
      }
      this.monitorSavedVis = [];
      const hideList: Array<THREE.Object3D | null | undefined> = [
        this.floorMesh,
        this.rugMesh,
        this.contactAoMesh,
        this.roomArchGroup,
        this.beamMesh,
        this.particles,
        this.tableAmbianceMesh,
        this.tableSteamMesh,
      ];
      if (hideStaticTable && this.tableModelRoot) {
        this.tableModelRoot.traverse((obj) => {
          if (obj === this.tableModelRoot) return;
          const nm = obj.name || '';
          const parentNm = obj.parent?.name || '';
          const combined = `${parentNm}_${nm}`;
          const mesh = obj as THREE.Mesh;
          const matName = ((mesh.material as THREE.Material | undefined)?.name ?? '');
          if (
            nm.includes('StaticTable') ||
            nm.includes('TableLeaf_6Max') ||
            nm.includes('Diegetic') ||
            nm.includes('PullmanDiscardTray') ||
            (mesh.isMesh && matName === 'MasterMetallicPBR' && (combined.includes('SeatBack') || combined.includes('Chair'))) ||
            (mesh.isMesh && !combined.includes('SeatBack') && !combined.includes('Chair') && !combined.includes('Backrest'))
          ) {
            hideList.push(obj);
          }
        });
      }
      // Stage 6 C3 (`s6c2_05` Glimmer forehead floating lantern mote FIX): ALWAYS hide airborne foreground
      // living particles (Conservatory motes/petals, Kitchen dust, Pullman steam) during Studio Monitor / PiP passes!
      this.indoorLivingWorld.setBackdropOnly(true);
      this.parkLivingWorld.setBackdropOnly(true);
      for (const obj of hideList) {
        if (!obj) continue;
        this.monitorSavedVis.push({ obj, vis: obj.visible });
        obj.visible = false;
      }
      this.indoorLivingWorld.setStudioMonitorBackdrop(true);
      this.parkLivingWorld.setStudioMonitorBackdrop(true);
    } else {
      this.indoorLivingWorld.setStudioMonitorBackdrop(false);
      this.parkLivingWorld.setStudioMonitorBackdrop(false);
      this.indoorLivingWorld.setBackdropOnly(false);
      this.parkLivingWorld.setBackdropOnly(false);
      for (const entry of this.monitorSavedVis) {
        entry.obj.visible = entry.vis;
      }
      this.monitorSavedVis = [];
    }
  }

  /**
   * [BUG-S3-C3-05] During Dual TV Monitor Overhead Main Pass (Go Fish 08/09), hides off-frame room floor/rug/arch/living
   * overlays occluded behind the top Dual Monitor bezels so total 3-pass Go Fish Dual stays <= 20 draws & <= 45k tris!
   */
  public setMonitorBackdropShift(shiftX: number): void {
    this.indoorLivingWorld.setMonitorBackdropShift(shiftX);
    this.parkLivingWorld.setMonitorBackdropShift(shiftX);
  }

  /** Stage 5 C4 Superstar Pillar 1 (Plate 21): Smooth perimeter dim (-38%) & volumetric golden overhead spotlight cone across all 6 venues! */
  public setClutchSpotlight(level01: number): void {
    const c = THREE.MathUtils.clamp(Number.isFinite(level01) ? level01 : 0, 0, 1);
    this.indoorLivingWorld.setClutchSpotlight(c);
    this.parkLivingWorld.setClutchSpotlight(c);
  }

  public setOverheadDualMainTrim(active: boolean): void {
    const next = Boolean(active);
    if (this.dualMainTrimActive === next) return;
    this.dualMainTrimActive = next;
    if (next) {
      this.dualMainSavedVis = [];
      // [BUG-S3-C5-14 / BUG-S3-C5-02 FIX]: NEVER hide floorMesh or livingWorld roots during overhead_felt_action + PiP!
      // Keep floorMesh & livingWorld visible (0% baby-blue Park sky void!) while trimming rugMesh/roomArchGroup to stay <= 20 draws!
      const hideList: Array<THREE.Object3D | null | undefined> = [
        this.rugMesh,
        this.roomArchGroup,
        this.contactAoMesh,
        this.beamMesh,
        this.particles,
        this.tableAmbianceMesh,
        this.tableSteamMesh,
      ];
      if (this.tableModelRoot) {
        this.tableModelRoot.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (!mesh.isMesh) return;
          const mName = ((mesh.material as THREE.Material | undefined)?.name ?? '');
          if (mName === 'MasterGlassPBR' || mName === 'PullmanLampSilk') {
            hideList.push(obj);
          }
        });
      }
      for (const obj of hideList) {
        if (!obj) continue;
        this.dualMainSavedVis.push({ obj, vis: obj.visible });
        obj.visible = false;
      }
      this.indoorLivingWorld.setBackdropOnly(true);
      this.parkLivingWorld.setBackdropOnly(true);
      // Stage 4 Auditor Catch (`slop_game_04_hearts` / `05_crazy8s`): hide edge-grazing corner decorative props
      // (green Conservatory box, Kitchen plate) during Overhead Felt + Monitor passes so ZERO chopped props poke at x=0!
      this.overheadHideDecorProps = true;
      this.applyTableDecorativePropsVisibility();
    } else {
      this.overheadHideDecorProps = false;
      this.applyTableDecorativePropsVisibility();
      this.indoorLivingWorld.setBackdropOnly(false);
      this.parkLivingWorld.setBackdropOnly(false);
      for (const entry of this.dualMainSavedVis) {
        entry.obj.visible = entry.vis;
      }
      this.dualMainSavedVis = [];
    }
  }

  /**
   * [CAND3-P0-03 / BUG-S3-C3-05] Aligns North Star 03c PullmanDiscardTray strictly under Gin/Crazy Eights discard piles
   * (Portrait z=-0.128, Landscape z=-0.036) and hides it cleanly on Go Fish, Poker, Blackjack, War, Hearts & Old Maid!
   */
  public setPullmanDiscardTrayPose(visible: boolean, isPortrait: boolean): void {
    this.pullmanDiscardTrayVisible = Boolean(visible);
    this.pullmanDiscardTrayTargetZ = isPortrait ? -0.128 : -0.036;
    this.applyTableDecorativePropsVisibility();
  }

  public setOccupiedSeats(
    flags: {
      north: boolean;
      west: boolean;
      east: boolean;
      westNear: boolean;
      westFar: boolean;
      eastNear: boolean;
      eastFar: boolean;
      northMascot?: string;
      westMascot?: string;
      eastMascot?: string;
    } | null,
  ): void {
    this.occupiedSeats = flags ? { ...flags } : null;
  }

  public getTableLayoutMode(): TableLayoutMode {
    return this.tableLayoutMode;
  }

  public getPokerAnchors(): PokerTableAnchors {
    return TABLE_WORLD_SPECS[this.activeWorldId ?? 'park_bench'].pokerAnchors;
  }

  public getActiveSeatPoses(rivalCount: 1 | 2 | 3 | 4 | 5): SeatPoseSpec[] {
    return TABLE_WORLD_SPECS[this.activeWorldId ?? 'park_bench'].seats[rivalCount];
  }

  public getSouthSeatPose(): SeatPoseSpec {
    return HUMAN_SOUTH_POKER_SEAT;
  }

  public getLivingWorldDiagnostics(): {
    worldId: CanonicalWorldId;
    isRealTimeLivingWorld: boolean;
    hasStaticPhotoBackdrop: boolean;
    animatedUniformTime: number;
    activeLayoutMode: TableLayoutMode;
  } {
    const worldId = this.activeWorldId ?? 'park_bench';
    const isPark = this.isProceduralLivingWorld(worldId);
    const isIndoorLiving = !isPark && this.indoorLivingWorld.isActiveFor(worldId);
    const isRealTimeLivingWorld = isPark || isIndoorLiving;
    return {
      worldId,
      isRealTimeLivingWorld,
      hasStaticPhotoBackdrop: !isRealTimeLivingWorld,
      animatedUniformTime: isPark
        ? this.parkLivingWorld.getAnimatedUniformTime()
        : isIndoorLiving
          ? this.indoorLivingWorld.getAnimatedUniformTime()
          : this.backdropTimeUniform.value,
      activeLayoutMode: this.tableLayoutMode,
    };
  }

  public setBackdropOverride(backdropUrl: string): void {
    if (this.activeWorldId && this.isProceduralLivingWorld(this.activeWorldId)) {
      this.currentBackdropUrl = `procedural://${this.activeWorldId}`;
      this.currentBackdropIsFallback = false;
      this.pendingBackdropUrl = '';
      this.backdropMesh.visible = false;
      return;
    }
    if (this.activeWorldId && this.indoorLivingWorld.isActiveFor(this.activeWorldId)) {
      this.currentBackdropUrl = `living://${this.activeWorldId}`;
      this.currentBackdropIsFallback = false;
      this.pendingBackdropUrl = '';
      this.backdropMesh.visible = false;
      return;
    }
    this.backdropMesh.visible = true;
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
        const ctx = c.getContext('2d');
    if (!ctx) return;

        // 1. Base atmospheric room zenith/ceiling shadow + seamless 1D vertical color continuation (ZERO upside-down mirror flip!)
        ctx.fillStyle = crop.zenithTint;
        ctx.fillRect(0, 0, outW, outH);

        const vistaTopY = Math.round(outH * 0.06);
        const vistaH = outH - vistaTopY;
        const centerX = Math.round(outW * 0.08);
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
      const hadMap = Boolean(mat.map);
      mat.map = tex;
      if (!hadMap) mat.needsUpdate = true;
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

    this.texLoader.load(withAssetVersion(backdropUrl), applyLoadedBackdrop, undefined, handleBackdropMissing);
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
    this.particles.visible = !this.isLivingWorldActive() && this.particleScale > 0.05;
  }

  public setAtmosphereMood(mood: ResolvedAtmosphereMood): void {
    this.parkLivingWorld.setAtmosphereMood(mood);
    this.indoorLivingWorld.setAtmosphereMood(mood);
  }

  public setBackgroundLensBlur(amount01: number): void {
    this.parkLivingWorld.setLensBlur(amount01);
    this.indoorLivingWorld.setLensBlur(amount01);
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
      const gltf = await this.loader.loadAsync(withAssetVersion(glbUrl));
      return gltf.scene;
    } catch {
      return null;
    }
  }

  public async setWorld(worldId: WorldId): Promise<TableWorldSpec> {
    const seq = ++this.setWorldSeq;
    const canonical = resolveWorldId(worldId);
    const spec = TABLE_WORLD_SPECS[canonical];
    const isPark = canonical === 'park_bench';
    const supportsIndoorLiving = isSupportedIndoorLivingWorld(canonical);

    let indoorActive = false;
    if (supportsIndoorLiving) {
      const syncAct = this.indoorLivingWorld.tryActivateWorldSync(canonical);
      if (syncAct !== null) {
        indoorActive = syncAct;
      } else {
        indoorActive = await this.indoorLivingWorld.activateWorld(canonical);
        if (seq !== this.setWorldSeq || this.disposed) {
          return spec;
        }
      }
    } else {
      this.indoorLivingWorld.deactivate();
    }
    const isAnyLiving = isPark || indoorActive;

    if (this.activeWorldId === canonical && this.tableModelRoot?.name === `WorldTable_${canonical}`) {
      this.parkLivingWorld.setActive(isPark);
      this.pbrLibrary.setLivingPlayfieldMode(canonical);
      this.backdropMesh.visible = !isAnyLiving;
      this.beamMesh.visible = !isAnyLiving;
      this.tableAmbianceMesh.visible = !isAnyLiving;
      this.particles.visible = !isAnyLiving && this.particleScale > 0.05;
      if (isPark) {
        this.tableSteamModeUniform.value = 0;
        this.desiredTableSteamVisible = false;
        this.tableSteamMesh.visible = false;
        this.currentBackdropUrl = 'procedural://park_bench';
        this.currentBackdropIsFallback = false;
        this.pendingBackdropUrl = '';
      } else if (indoorActive) {
        // Indoor living worlds render authentic curling steam & aquatic micro-bubbles directly inside
        // IndoorLivingWorld's single merged living-elements pass (saving 1 extra draw call on kitchen_morning!).
        this.tableSteamModeUniform.value = 0;
        this.desiredTableSteamVisible = false;
        this.tableSteamMesh.visible = false;
        this.currentBackdropUrl = `living://${canonical}`;
        this.currentBackdropIsFallback = false;
        this.pendingBackdropUrl = '';
      } else {
        this.setBackdropOverride(spec.backdropUrl);
      }
      this.applyTableDecorativePropsVisibility();
      return spec;
    }

    this.activeWorldId = canonical;
    this.parkLivingWorld.setActive(isPark);
    this.pbrLibrary.setLivingPlayfieldMode(canonical);
    this.backdropMesh.visible = !isAnyLiving;
    this.beamMesh.visible = !isAnyLiving;
    this.tableAmbianceMesh.visible = !isAnyLiving;

    const worldKindIndex =
      canonical === 'park_bench'
        ? 0
        : canonical === 'kitchen_morning'
          ? 1
          : canonical === 'aquarium_slate'
            ? 2
            : canonical === 'conservatory_hearth'
              ? 3
              : canonical === 'pullman_express'
                ? 4
                : 5;
    this.backdropWorldKindUniform.value = worldKindIndex;
    this.tableAmbianceKindUniform.value = worldKindIndex;
    if (isPark) {
      this.tableSteamModeUniform.value = 0;
      this.desiredTableSteamVisible = false;
      this.tableSteamMesh.visible = false;
      this.currentBackdropUrl = 'procedural://park_bench';
      this.currentBackdropIsFallback = false;
      this.pendingBackdropUrl = '';
    } else if (indoorActive) {
      // Indoor living worlds render authentic curling steam & aquatic micro-bubbles directly inside
      // IndoorLivingWorld's single merged living-elements pass (saving 1 extra draw call on kitchen_morning!).
      this.tableSteamModeUniform.value = 0;
      this.desiredTableSteamVisible = false;
      this.tableSteamMesh.visible = false;
      this.currentBackdropUrl = `living://${canonical}`;
      this.currentBackdropIsFallback = false;
      this.pendingBackdropUrl = '';
    } else if (
      canonical === 'kitchen_morning' ||
      canonical === 'conservatory_hearth' ||
      canonical === 'pullman_express'
    ) {
      this.tableSteamModeUniform.value = 1;
      this.desiredTableSteamVisible = true;
      this.tableSteamMesh.visible = this.tableDecorativePropsVisible;
      // Aligned directly over Portrait-safe corner porcelain teacup / coffee mug on each venue table!
      if (canonical === 'conservatory_hearth') {
        this.tableSteamMesh.position.set(-0.278, 0.115, -0.264);
      } else if (canonical === 'kitchen_morning') {
        this.tableSteamMesh.position.set(0.258, 0.125, -0.286);
      } else {
        this.tableSteamMesh.position.set(-0.264, 0.132, -0.296);
      }
      this.setBackdropOverride(spec.backdropUrl);
    } else if (canonical === 'velvet_club') {
      this.tableSteamModeUniform.value = 2;
      this.desiredTableSteamVisible = true;
      this.tableSteamMesh.visible = this.tableDecorativePropsVisible;
      this.tableSteamMesh.position.set(0.218, 0.118, -0.202);
      this.setBackdropOverride(spec.backdropUrl);
    } else {
      this.tableSteamModeUniform.value = 0;
      this.desiredTableSteamVisible = false;
      this.tableSteamMesh.visible = false;
      this.setBackdropOverride(spec.backdropUrl);
    }
    this.applyFloorAndRoomStage(this.floorWorldOverride ?? canonical);

    const beamMat = this.beamMesh.material as THREE.MeshBasicMaterial;
    beamMat.color.set(spec.beamColor);
    beamMat.opacity = spec.beamOpacity;
    // Living worlds render their own authentic sunlit dust motes / champagne micro-bubbles inside ParkBenchLivingWorld / IndoorLivingWorld;
    // disable the legacy foreground THREE.Points cloud so zero oversized bokeh circles float across cards!
    this.particles.visible = !isAnyLiving && this.particleScale > 0.05;
    (this.particles.material as THREE.PointsMaterial).color.set(spec.particleColor);

    const model = await this.loadWorldGltfOfflineSafe(spec.glbUrl);
    if (seq !== this.setWorldSeq || this.disposed) {
      if (model) {
        this.disposeObjectTree(model);
      }
      return spec;
    }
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
    this.seatBackBaseZ.clear();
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
        // Velvet Club mid-hand polish: tuck/hide the lower brass pedestal foot-ring (y < -0.44m) so no bright gold leg ring peeks between player cards at y=775px!
        if (
          canonical === 'velvet_club' &&
          matName === 'MasterMetallicPBR' &&
          /VelvetClubStaticTable/i.test(combinedName) &&
          mesh.geometry.index &&
          mesh.geometry.attributes.position
        ) {
          const posAttr = mesh.geometry.attributes.position as THREE.BufferAttribute;
          const idxAttr = mesh.geometry.index;
          const keepIdx: number[] = [];
          for (let ti = 0; ti + 2 < idxAttr.count; ti += 3) {
            const a = idxAttr.getX(ti);
            const b = idxAttr.getX(ti + 1);
            const c = idxAttr.getX(ti + 2);
            const avgY = (posAttr.getY(a) + posAttr.getY(b) + posAttr.getY(c)) / 3;
            if (avgY < -0.44) continue;
            keepIdx.push(a, b, c);
          }
          if (keepIdx.length > 0 && keepIdx.length < idxAttr.count) {
            mesh.geometry.setIndex(keepIdx);
          }
        }
        // BUG-041: Move Velvet Club rocks glass + coaster (-0.266,-0.260 -> -0.216,-0.200) and crystal candle-lamp (+0.266,-0.260 -> +0.218,-0.202)
        // cleanly inward onto the flat emerald wool baize well inside the curved padded leather bolster rail (ZERO rail-rim straddling!)
        if (
          canonical === 'velvet_club' &&
          /VelvetClubStaticTable/i.test(combinedName) &&
          mesh.geometry.attributes.position &&
          (matName === 'MasterGlassPBR' || matName === 'MasterWoodPBR' || matName === 'MasterMetallicPBR')
        ) {
          const posAttr = mesh.geometry.attributes.position as THREE.BufferAttribute;
          const idxAttr = mesh.geometry.getIndex();
          // Restrict vertex relocation strictly to small isolated prop connected-components (<= 180 verts)
          // so NO vertex of the 722-vert curved navy bolster or outer brass rim can EVER be dragged inward into dark rail spikes!
          let allowVert: Uint8Array | null = null;
          if (idxAttr && (matName === 'MasterWoodPBR' || matName === 'MasterMetallicPBR')) {
            const vCount = posAttr.count;
            const uf = new Int32Array(vCount);
            for (let i = 0; i < vCount; i += 1) uf[i] = i;
            const find = (x: number): number => {
              let cur = x;
              while (uf[cur] !== cur) {
                uf[cur] = uf[uf[cur]];
                cur = uf[cur];
              }
              return cur;
            };
            for (let i = 0; i + 2 < idxAttr.count; i += 3) {
              const ra = find(idxAttr.getX(i));
              const rb = find(idxAttr.getX(i + 1));
              const rc = find(idxAttr.getX(i + 2));
              if (ra !== rb) uf[rb] = ra;
              if (ra !== rc) uf[rc] = ra;
            }
            const compCounts = new Map<number, number>();
            for (let i = 0; i < vCount; i += 1) {
              const r = find(i);
              compCounts.set(r, (compCounts.get(r) ?? 0) + 1);
            }
            allowVert = new Uint8Array(vCount);
            for (let i = 0; i < vCount; i += 1) {
              if ((compCounts.get(find(i)) ?? 0) <= 180) {
                allowVert[i] = 1;
              }
            }
          }
          let movedAny = false;
          for (let vi = 0; vi < posAttr.count; vi += 1) {
            if (allowVert && !allowVert[vi]) continue;
            const vx = posAttr.getX(vi);
            const vy = posAttr.getY(vi);
            const vz = posAttr.getZ(vi);
            // Left rocks glass + ceramic coaster + brass rim (cleanly disjoint from bolster y>=0.011 & studs y∈[0.017..0.021])
            const isLeftProp =
              (matName === 'MasterGlassPBR' && vx < 0) ||
              (matName === 'MasterWoodPBR' &&
                vx >= -0.322 &&
                vx <= -0.218 &&
                vz >= -0.315 &&
                vz <= -0.214 &&
                vy >= -0.001 &&
                vy <= 0.005) ||
              (matName === 'MasterMetallicPBR' &&
                vx >= -0.308 &&
                vx <= -0.224 &&
                vz >= -0.302 &&
                vz <= -0.218 &&
                vy >= 0.001 &&
                vy <= 0.012);
            if (isLeftProp) {
              // Slightly trim oversized coaster perimeter (0.86x around center) so all 4 corners sit 100% flat inside gold piping!
              const sx = matName === 'MasterWoodPBR' ? -0.270 + (vx + 0.270) * 0.86 : vx;
              const sz = matName === 'MasterWoodPBR' ? -0.264 + (vz + 0.264) * 0.86 : vz;
              posAttr.setXYZ(vi, sx + 0.050, vy, sz + 0.060);
              movedAny = true;
              continue;
            }
            // Right crystal candle-lamp + wax pillar + brass base & crown ring
            const isRightProp =
              (matName === 'MasterGlassPBR' && vx > 0) ||
              (matName === 'MasterWoodPBR' &&
                vx >= 0.244 &&
                vx <= 0.288 &&
                vz >= -0.282 &&
                vz <= -0.238 &&
                vy >= 0.010 &&
                vy <= 0.058) ||
              (matName === 'MasterMetallicPBR' &&
                vx >= 0.222 &&
                vx <= 0.310 &&
                vz >= -0.305 &&
                vz <= -0.215 &&
                ((vy >= 0.000 && vy <= 0.0155) || vy >= 0.068));
            if (isRightProp) {
              posAttr.setXYZ(vi, vx - 0.048, vy, vz + 0.058);
              movedAny = true;
            }
          }
          if (movedAny) {
            posAttr.needsUpdate = true;
            mesh.geometry.computeBoundingBox();
            mesh.geometry.computeBoundingSphere();
          }
        }
        // BUG-005: Trim the protruding stepped center headrest blocks (y > 0.224, |x| < 0.145) from Pullman SeatBack_Center
        // so narrow-headed rivals (Glimmer) NEVER show an off-center mahogany block sticking up beside their ear!
        if (
          canonical === 'pullman_express' &&
          /SeatBack_Center/i.test(combinedName) &&
          mesh.geometry.index &&
          mesh.geometry.attributes.position
        ) {
          const posAttr = mesh.geometry.attributes.position as THREE.BufferAttribute;
          const idxAttr = mesh.geometry.index;
          const keepIdx: number[] = [];
          for (let ti = 0; ti + 2 < idxAttr.count; ti += 3) {
            const a = idxAttr.getX(ti);
            const b = idxAttr.getX(ti + 1);
            const c = idxAttr.getX(ti + 2);
            const avgY = (posAttr.getY(a) + posAttr.getY(b) + posAttr.getY(c)) / 3;
            const avgX = (posAttr.getX(a) + posAttr.getX(b) + posAttr.getX(c)) / 3;
            if (avgY > 0.256 || (avgY > 0.224 && Math.abs(avgX) < 0.148)) continue;
            keepIdx.push(a, b, c);
          }
          if (keepIdx.length > 0 && keepIdx.length < idxAttr.count) {
            mesh.geometry.setIndex(keepIdx);
          }
        }
        // Stage 3 C5 [s3_05a/s3_05c]: Trim protruding wooden armrest knobs (y in [-0.135, -0.005], |x| > 0.165)
        // from Aquarium SeatBack_Left & SeatBack_Right so the front armrest peg NEVER slices through Gus's cards/hooves!
        if (
          canonical === 'aquarium_slate' &&
          /(SeatBack_Left|SeatBack_Right)/i.test(combinedName) &&
          mesh.geometry.index &&
          mesh.geometry.attributes.position
        ) {
          const isLeftSeat = /SeatBack_Left/i.test(combinedName);
          const posAttr = mesh.geometry.attributes.position as THREE.BufferAttribute;
          const idxAttr = mesh.geometry.index;
          const keepIdx: number[] = [];
          for (let ti = 0; ti + 2 < idxAttr.count; ti += 3) {
            const a = idxAttr.getX(ti);
            const b = idxAttr.getX(ti + 1);
            const c = idxAttr.getX(ti + 2);
            const avgY = (posAttr.getY(a) + posAttr.getY(b) + posAttr.getY(c)) / 3;
            const avgX = (posAttr.getX(a) + posAttr.getX(b) + posAttr.getX(c)) / 3;
            const isArmrestPeg =
              avgY > -0.135 && avgY < -0.005 && (isLeftSeat ? avgX > 0.165 : avgX < -0.165);
            if (isArmrestPeg) continue;
            keepIdx.push(a, b, c);
          }
          if (keepIdx.length > 0 && keepIdx.length < idxAttr.count) {
            mesh.geometry.setIndex(keepIdx);
          }
        }
        // Cast real directional shadows from primary tabletop structural timber/rim & metallic props across ALL 6 venues
        // (keeping chair/off-table shadow trim strictly within the <= 19 mobile draw-call budget!)
        const isChairMesh = /(SeatBack|Chair)/i.test(combinedName);
        const isPrimaryTableCaster =
          canonical === 'park_bench' &&
          /StaticTable/i.test(combinedName) &&
          (matName === 'MasterWoodPBR' || matName === 'MasterMetallicPBR') &&
          maxY > 0.045;
        const isOpaqueStructuralMat =
          matName === 'MasterWoodPBR' ||
          matName === 'MasterPlayfieldPBR' ||
          matName === 'MasterStonePBR' ||
          matName === 'MasterFabricLeatherPBR' ||
          matName === 'MasterMetallicPBR' ||
          (canonical === 'pullman_express' && matName === 'PullmanLampSilk');
        const isPullmanShadowCaster =
          canonical === 'pullman_express' &&
          !isChairMesh &&
          (/PullmanStaticTable|TableLeaf/i.test(combinedName)) &&
          (minY < -0.10 || maxY > 0.012);
        mesh.castShadow =
          isOpaqueStructuralMat &&
          (isPullmanShadowCaster || (!isChairMesh && isPrimaryTableCaster)) &&
          !/(Page|Face|Label|Plate|Diegetic|Top)/i.test(combinedName);
        mesh.receiveShadow = matName !== 'MasterGlassPBR';
        if (mat) {
          if (mesh.geometry.attributes.color) {
            // BUG-005: Unify Pullman Express lounge chairs into cohesive dark burled mahogany (eliminates cyan/turquoise
            // backrest gap & pale tan headrest blocks cleanly regardless of Uint16/Uint8/Float32 normalized vertex color encoding!)
            if (canonical === 'pullman_express' && isChairMesh) {
              const cAttr = mesh.geometry.attributes.color;
              const pAttr = mesh.geometry.attributes.position;
              const tmpC = new THREE.Color();
              const isUint16 = cAttr.array instanceof Uint16Array;
              const isUint8 = cAttr.array instanceof Uint8Array;
              // Three.js BufferAttribute.setXYZ() auto-normalizes [0..1] when cAttr.normalized === true!
              const writeScale = cAttr.normalized ? 1 : isUint16 ? 65535 : isUint8 ? 255 : 1;
              for (let vi = 0; vi < cAttr.count; vi += 1) {
                tmpC.fromBufferAttribute(cAttr, vi);
                // Smooth warm-mahogany height shading (darker lower cushion/legs, rich satin walnut upper backrest)
                const vy = pAttr ? pAttr.getY(vi) : 0;
                const hShade = THREE.MathUtils.clamp(0.62 + (vy + 0.74) * 0.32, 0.52, 0.94);
                const isCyanGap = tmpC.b > tmpC.r + 0.05 && tmpC.g > 0.15;
                const isBrassTack = tmpC.r > 0.55 && tmpC.g > 0.40 && tmpC.b < 0.34;
                const isCognacLeather = tmpC.r > 0.26 && tmpC.g > 0.13 && tmpC.b < 0.11;
                if (isBrassTack) {
                  // North Star 03c: Preserve gleaming antique-brass upholstery tack studs!
                  cAttr.setXYZ(vi, 0.92 * hShade * writeScale, 0.72 * hShade * writeScale, 0.30 * hShade * writeScale);
                } else if (isCognacLeather || isCyanGap) {
                  // North Star 03c: Preserve warm burnished cognac-chestnut tufted leather backrest cushion!
                  cAttr.setXYZ(vi, 0.34 * hShade * writeScale, 0.165 * hShade * writeScale, 0.075 * hShade * writeScale);
                } else {
                  // Cohesive hand-rubbed dark Pullman burled walnut mahogany frame
                  cAttr.setXYZ(vi, 0.145 * hShade * writeScale, 0.058 * hShade * writeScale, 0.025 * hShade * writeScale);
                }
              }
              cAttr.needsUpdate = true;
            } else if (canonical === 'kitchen_morning' && isChairMesh) {
              // Unify Kitchen Morning farmhouse chair: replace stark pale-cream vertical side-stile stripes flanking North rival's cheeks
              // with warm cohesive oiled honey-oak wood matching the kitchen shelves & floor!
              const cAttr = mesh.geometry.attributes.color;
              const pAttr = mesh.geometry.attributes.position;
              const tmpC = new THREE.Color();
              const isUint16 = cAttr.array instanceof Uint16Array;
              const isUint8 = cAttr.array instanceof Uint8Array;
              const writeScale = cAttr.normalized ? 1 : isUint16 ? 65535 : isUint8 ? 255 : 1;
              for (let vi = 0; vi < cAttr.count; vi += 1) {
                tmpC.fromBufferAttribute(cAttr, vi);
                const vy = pAttr ? pAttr.getY(vi) : 0;
                const hShade = THREE.MathUtils.clamp(0.68 + (vy + 0.74) * 0.28, 0.58, 0.96);
                if (tmpC.r > 0.42 && tmpC.g > 0.36 && tmpC.b > 0.26) {
                  cAttr.setXYZ(vi, 0.235 * hShade * writeScale, 0.128 * hShade * writeScale, 0.062 * hShade * writeScale);
                }
              }
              cAttr.needsUpdate = true;
            } else if (canonical === 'velvet_club' && isChairMesh) {
              // [BUG-S4-C4-12 P0 FIX]: Deepen ALL pale/white chair post & upright vertices from floor to finial into rich cohesive
              // dark espresso-walnut (removed `vy > 0.14` guard that left glaring white-striped zebra posts behind Hank's elbows!).
              const cAttr = mesh.geometry.attributes.color;
              const tmpC = new THREE.Color();
              const isUint16 = cAttr.array instanceof Uint16Array;
              const isUint8 = cAttr.array instanceof Uint8Array;
              const writeScale = cAttr.normalized ? 1 : isUint16 ? 65535 : isUint8 ? 255 : 1;
              for (let vi = 0; vi < cAttr.count; vi += 1) {
                tmpC.fromBufferAttribute(cAttr, vi);
                if (tmpC.r > 0.24 && tmpC.g > 0.16) {
                  cAttr.setXYZ(vi, 0.105 * writeScale, 0.052 * writeScale, 0.028 * writeScale);
                }
              }
              cAttr.needsUpdate = true;
            } else if (canonical === 'aquarium_slate' && matName === 'MasterMetallicPBR' && !isChairMesh) {
              // North Star 02b: Keep dark gunmetal-patinated pedestal matte/deep (kills glowing cyan pedestal ring [BUG-P2-CLIP-11]) while bronze studs stay rich antique gold!
              const cAttr = mesh.geometry.attributes.color;
              const tmpC = new THREE.Color();
              const isUint16 = cAttr.array instanceof Uint16Array;
              const isUint8 = cAttr.array instanceof Uint8Array;
              const writeScale = cAttr.normalized ? 1 : isUint16 ? 65535 : isUint8 ? 255 : 1;
              for (let vi = 0; vi < cAttr.count; vi += 1) {
                tmpC.fromBufferAttribute(cAttr, vi);
                if (tmpC.g > tmpC.r * 1.15 && tmpC.b > tmpC.r * 1.05) {
                  cAttr.setXYZ(vi, 0.072 * writeScale, 0.092 * writeScale, 0.088 * writeScale);
                }
              }
              cAttr.needsUpdate = true;
            } else if (canonical === 'park_bench' && isChairMesh) {
              // Deepen & warm Park Bench chair backrests/slats from pale tan-grey into rich weathered dark cedar matching the tabletop!
              const cAttr = mesh.geometry.attributes.color;
              const pAttr = mesh.geometry.attributes.position;
              const tmpC = new THREE.Color();
              const isUint16 = cAttr.array instanceof Uint16Array;
              const isUint8 = cAttr.array instanceof Uint8Array;
              const writeScale = cAttr.normalized ? 1 : isUint16 ? 65535 : isUint8 ? 255 : 1;
              for (let vi = 0; vi < cAttr.count; vi += 1) {
                tmpC.fromBufferAttribute(cAttr, vi);
                const vy = pAttr ? pAttr.getY(vi) : 0;
                const hShade = THREE.MathUtils.clamp(0.62 + (vy + 0.74) * 0.28, 0.50, 0.92);
                const warmR = Math.min(0.115 * hShade, tmpC.r * 0.56 + 0.035 * hShade);
                const warmG = Math.min(0.062 * hShade, tmpC.g * 0.44 + 0.016 * hShade);
                const warmB = Math.min(0.032 * hShade, tmpC.b * 0.34 + 0.008 * hShade);
                cAttr.setXYZ(vi, Math.max(0.02, warmR) * writeScale, Math.max(0.012, warmG) * writeScale, Math.max(0.006, warmB) * writeScale);
              }
              cAttr.needsUpdate = true;
            } else if (canonical === 'aquarium_slate' && isChairMesh) {
              // North Star 02b: Sculpted weathered oak-and-iron marine captain's armchair (bright walnut woodgrain carrier tint, dark wrought-iron, gleaming antique-brass rivets!)
              const cAttr = mesh.geometry.attributes.color;
              const pAttr = mesh.geometry.attributes.position;
              const tmpC = new THREE.Color();
              const isUint16 = cAttr.array instanceof Uint16Array;
              const isUint8 = cAttr.array instanceof Uint8Array;
              const writeScale = cAttr.normalized ? 1 : isUint16 ? 65535 : isUint8 ? 255 : 1;
              for (let vi = 0; vi < cAttr.count; vi += 1) {
                tmpC.fromBufferAttribute(cAttr, vi);
                const vy = pAttr ? pAttr.getY(vi) : 0;
                const hShade = THREE.MathUtils.clamp(0.70 + (vy + 0.65) * 0.30, 0.56, 1.0);
                if (tmpC.r > 0.50 && tmpC.g > 0.36 && tmpC.b < 0.36) {
                  // Gleaming antique-brass crest & armrest rivets
                  cAttr.setXYZ(vi, 0.94 * hShade * writeScale, 0.76 * hShade * writeScale, 0.36 * hShade * writeScale);
                } else if (tmpC.b >= tmpC.r * 1.04 || tmpC.g >= tmpC.r * 1.06) {
                  // [BUG-RM2-04B / PROD-P0-CHAR-SHADOW] Rich riveted verdigris-iron captain's hoop & cushion (visible metallic relief above lum<36!)
                  cAttr.setXYZ(vi, 0.36 * hShade * writeScale, 0.42 * hShade * writeScale, 0.46 * hShade * writeScale);
                } else {
                  // Hand-rubbed weathered oak-walnut captain's chair slats (crisp warm woodgrain matching 02b_TARGET!)
                  cAttr.setXYZ(vi, 0.78 * hShade * writeScale, 0.60 * hShade * writeScale, 0.44 * hShade * writeScale);
                }
              }
              cAttr.needsUpdate = true;
            } else if (canonical === 'aquarium_slate' && matName === 'MasterWoodPBR' && !isChairMesh) {
              // North Star 02b: Wrap crisp cylindrical-arc woodgrain UVs cleanly around the carved mahogany-walnut poker rail + carry full 2K wood contrast!
              const cAttr = mesh.geometry.attributes.color;
              const pAttr = mesh.geometry.attributes.position;
              const uvAttr = mesh.geometry.attributes.uv;
              const isUint16 = cAttr.array instanceof Uint16Array;
              const isUint8 = cAttr.array instanceof Uint8Array;
              const writeScale = cAttr.normalized ? 1 : isUint16 ? 65535 : isUint8 ? 255 : 1;
              for (let vi = 0; vi < cAttr.count; vi += 1) {
                const vy = pAttr ? pAttr.getY(vi) : 0;
                const hShade = THREE.MathUtils.clamp(0.84 + vy * 5.0, 0.66, 1.0);
                // Rich oiled dark mahogany-walnut poker rail matching 02b_TARGET (kills pale blond pine!)
                cAttr.setXYZ(vi, 0.58 * hShade * writeScale, 0.38 * hShade * writeScale, 0.25 * hShade * writeScale);
              }
              cAttr.needsUpdate = true;
              if (pAttr && uvAttr) {
                const railUvs = new Float32Array(pAttr.count * 2);
                for (let vi = 0; vi < pAttr.count; vi += 1) {
                  const vx = pAttr.getX(vi);
                  const vy = pAttr.getY(vi);
                  const vz = pAttr.getZ(vi);
                  const ang = Math.atan2(vz, vx);
                  const r = Math.hypot(vx, vz);
                  // Seamless mirrored cylindrical-arc UVs (zero front-right atan2 discontinuity seam!)
                  railUvs[vi * 2] = Math.abs(ang / Math.PI) * 3.0;
                  railUvs[vi * 2 + 1] = (r - 0.40) * 10.0 + vy * 5.5;
                }
                mesh.geometry.setAttribute('uv', new THREE.BufferAttribute(railUvs, 2));
              }
            } else if ((canonical === 'aquarium_slate' || canonical === 'pullman_express') && matName === 'MasterPlayfieldPBR') {
              // North Star 02b/03c: Neutral white top-cap vertex carrier + exact 1:1 planar Float32 UVs mapping our 1024px artist-authored
              // baize_albedo.webp (marine wool / emerald wool + razor-crisp Art-Deco hairline antique-gold filigree!) dead-center!
              const cAttr = mesh.geometry.attributes.color;
              const pAttr = mesh.geometry.attributes.position;
              const nAttr = mesh.geometry.attributes.normal;
              const uvAttr = mesh.geometry.attributes.uv;
              const isUint16 = cAttr.array instanceof Uint16Array;
              const isUint8 = cAttr.array instanceof Uint8Array;
              const writeScale = cAttr.normalized ? 1 : isUint16 ? 65535 : isUint8 ? 255 : 1;
              const uvSpanX = canonical === 'pullman_express' ? 0.780 : 0.844;
              const uvSpanZ = canonical === 'pullman_express' ? 0.600 : 0.844;
              for (let vi = 0; vi < cAttr.count; vi += 1) {
                const vy = pAttr ? pAttr.getY(vi) : 0;
                if (vy > -0.025) {
                  cAttr.setXYZ(vi, 1.0 * writeScale, 1.0 * writeScale, 1.0 * writeScale);
                }
              }
              cAttr.needsUpdate = true;
              if (nAttr && pAttr) {
                const floatNorms = new Float32Array(nAttr.count * 3);
                const floatUvs = uvAttr ? new Float32Array(uvAttr.count * 2) : null;
                for (let vi = 0; vi < nAttr.count; vi += 1) {
                  const vx = pAttr.getX(vi);
                  const vy = pAttr.getY(vi);
                  const vz = pAttr.getZ(vi);
                  const ny = nAttr.getY(vi);
                  if (vy > -0.018 && ny > 0.55) {
                    floatNorms[vi * 3] = 0;
                    floatNorms[vi * 3 + 1] = 1;
                    floatNorms[vi * 3 + 2] = 0;
                    if (floatUvs) {
                      floatUvs[vi * 2] = vx / uvSpanX + 0.5;
                      floatUvs[vi * 2 + 1] = vz / uvSpanZ + 0.5;
                    }
                  } else {
                    floatNorms[vi * 3] = nAttr.getX(vi);
                    floatNorms[vi * 3 + 1] = ny;
                    floatNorms[vi * 3 + 2] = nAttr.getZ(vi);
                    if (floatUvs && uvAttr) {
                      floatUvs[vi * 2] = uvAttr.getX(vi);
                      floatUvs[vi * 2 + 1] = uvAttr.getY(vi);
                    }
                  }
                }
                mesh.geometry.setAttribute('normal', new THREE.BufferAttribute(floatNorms, 3));
                if (floatUvs) {
                  mesh.geometry.setAttribute('uv', new THREE.BufferAttribute(floatUvs, 2));
                }
              }
            } else if (canonical === 'conservatory_hearth' && matName === 'MasterPlayfieldPBR') {
              // Ensure smooth planar (0,1,0) up-normals on Conservatory mahogany top playfield (eliminates quantized triangle normal facets!)
              const pAttr = mesh.geometry.attributes.position;
              const nAttr = mesh.geometry.attributes.normal;
              if (nAttr && pAttr) {
                const nScale = nAttr.normalized ? 1 : nAttr.array instanceof Int8Array ? 127 : 1;
                for (let vi = 0; vi < nAttr.count; vi += 1) {
                  const vy = pAttr.getY(vi);
                  const ny = nAttr.getY(vi);
                  if (vy > -0.015 && ny > 0.72) {
                    nAttr.setXYZ(vi, 0, 1.0 * nScale, 0);
                  }
                }
                nAttr.needsUpdate = true;
              }
            }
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
        this.seatBackBaseZ.set(obj.name, obj.position.z);
      }
    });

    this.root.add(model);
    this.tableModelRoot = model;
    this.installDiegeticControlProxies(model);
    this.syncSeatBackVisibility(this.lastRivalCount, this.lastIsPortrait);
    this.applyTableDecorativePropsVisibility();
    return spec;
  }

  private installDiegeticControlProxies(model: THREE.Group): void {
    const mappings: Array<[string, DiegeticControlHit, [number, number, number]]> = [
      ['DiegeticScorepadBody', 'scorepad', [0.20, 0.05, 0.24]],
      ['DiegeticEraser', 'eraser_undo', [0.08, 0.04, 0.07]],
      ['DiegeticLoupe', 'brass_loupe', [0.09, 0.04, 0.09]],
      ['DiegeticPondPebble', 'pond_pebble', [0.09, 0.04, 0.09]],
      ['DiegeticHookCoin', 'hook_coin', [0.11, 0.04, 0.11]],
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

  public getSeatsForViewport(
    spec: TableWorldSpec,
    rivalCount: 1 | 2 | 3 | 4 | 5,
    _isPortrait: boolean,
  ): SeatPoseSpec[] {
    return spec.seats[rivalCount];
  }

  /**
   * Resolves per-rival SeatPoseSpec[] while pinning any explicit North rival or Blackjack House Dealer
   * (`playerId === 'dealer'` or `seatCompass === 'north'` / `seatCompass6Max === 'north'`) dead-center NORTH
   * in BOTH 2-rival (2P Blackjack: [West, North]) and 4-rival (4P Blackjack: [WestNear, WestFar, North, EastNear]) tables!
   */
  public getSeatsForRivals(
    spec: TableWorldSpec,
    rivals: ReadonlyArray<{
      playerId: string;
      compass?: 'south' | 'north' | 'west' | 'east';
      seatCompass?: 'south' | 'north' | 'west' | 'east';
      seatCompass6Max?: SeatCompass6Max;
    }>,
    isPortrait: boolean,
  ): SeatPoseSpec[] {
    const count = Math.max(1, Math.min(5, rivals.length)) as 1 | 2 | 3 | 4 | 5;
    const isDealerOrNorth = (r: (typeof rivals)[number]): boolean =>
      r.playerId.toLowerCase() === 'dealer' ||
      r.seatCompass === 'north' ||
      r.compass === 'north' ||
      r.seatCompass6Max === 'north';
    const hasNorthOrDealer = rivals.some(isDealerOrNorth);

    if (count === 2 && hasNorthOrDealer) {
      const [westPose, northPose, eastPose] = spec.seats[3];
      return rivals.map((r) => {
        if (isDealerOrNorth(r)) return northPose;
        if ((r.seatCompass ?? r.compass) === 'east' || r.seatCompass6Max === 'east_near' || r.seatCompass6Max === 'east_far') {
          return eastPose;
        }
        return westPose;
      });
    }

    if (count === 4 && hasNorthOrDealer) {
      const seats5 = spec.seats[5]; // [west_near, west_far, north, east_far, east_near]
      const byKey: Record<Exclude<SeatCompass6Max, 'south'>, SeatPoseSpec> = {
        west_near: seats5[0],
        west_far: seats5[1],
        north: seats5[2],
        east_far: seats5[3],
        east_near: seats5[4],
      };
      const remainingOrder: Array<Exclude<SeatCompass6Max, 'south'>> = [
        'west_near',
        'west_far',
        'east_near',
        'east_far',
      ];
      const used = new Set<string>();
      return rivals.map((r) => {
        if (isDealerOrNorth(r)) {
          used.add('north');
          return byKey.north;
        }
        const explicit6 = r.seatCompass6Max;
        if (explicit6 && explicit6 !== 'south' && explicit6 !== 'north' && !used.has(explicit6)) {
          used.add(explicit6);
          return byKey[explicit6];
        }
        const comp = r.seatCompass ?? r.compass;
        if (comp === 'east') {
          const pick = !used.has('east_near') ? 'east_near' : 'east_far';
          used.add(pick);
          return byKey[pick];
        }
        if (comp === 'west') {
          const pick = !used.has('west_near') ? 'west_near' : 'west_far';
          used.add(pick);
          return byKey[pick];
        }
        const nextFree = remainingOrder.find((k) => !used.has(k)) ?? 'west_near';
        used.add(nextFree);
        return byKey[nextFree];
      });
    }

    return this.getSeatsForViewport(spec, count, isPortrait);
  }

  public setParkFloorFootShadows(
    westFeet: [number, number, number, number] | null,
    eastFeet: [number, number, number, number] | null,
  ): void {
    if (westFeet) {
      this.floorWestFeetUniform.value.set(westFeet[0], westFeet[1], westFeet[2], westFeet[3]);
    } else {
      this.floorWestFeetUniform.value.set(0, 99, 0, 99);
    }
    if (eastFeet) {
      this.floorEastFeetUniform.value.set(eastFeet[0], eastFeet[1], eastFeet[2], eastFeet[3]);
    } else {
      this.floorEastFeetUniform.value.set(0, 99, 0, 99);
    }
  }

  public setParkTableSeatOccupancy(
    northOccupied: boolean,
    westOccupied: boolean,
    eastOccupied: boolean,
    isPortraitTuck: boolean,
  ): void {
    this.pbrLibrary.setSeatOccupancyFlags(northOccupied, westOccupied, eastOccupied, isPortraitTuck);
  }

  public setHideParkCornerProps(hideWestCorner: boolean, hideEastCorner: boolean): void {
    this.hideParkWestCorner = Boolean(hideWestCorner);
    this.hideParkEastCorner = Boolean(hideEastCorner);
    const forceHide = !this.tableDecorativePropsVisible;
    this.pbrLibrary.setHideParkCornerProps(
      this.hideParkWestCorner || forceHide,
      this.hideParkEastCorner || forceHide,
    );
    if (this.activeWorldId === 'park_bench' && (this.hideParkEastCorner || forceHide)) {
      this.tableSteamModeUniform.value = 0;
      this.tableSteamMesh.visible = false;
    }
  }

  /**
   * Hides or restores decorative tabletop props (hurricane lanterns + candle flames, porcelain cups,
   * votive candles, call-bells, mugs, thermos, compasses) without touching the table or chairs,
   * guaranteeing zero prop collisions with the Blackjack dealing shoe & discard tray across all 6 venues.
   */
  public setTableDecorativePropsVisible(visible: boolean): void {
    const next = Boolean(visible);
    if (this.tableDecorativePropsVisible === next) {
      // Still ensure newly mounted living/table geometries match when called right after world switch
      this.applyTableDecorativePropsVisibility();
      return;
    }
    this.tableDecorativePropsVisible = next;
    this.applyTableDecorativePropsVisibility();
  }

  private applyTableDecorativePropsVisibility(): void {
    const visible = this.tableDecorativePropsVisible && !this.overheadHideDecorProps;
    const forceHide = !visible;

    // 1. Park Bench shader-driven corner props + universal tabletop prop AO/glow suppression for Poker/Blackjack!
    this.pbrLibrary.setHideParkCornerProps(
      this.hideParkWestCorner || forceHide,
      this.hideParkEastCorner || forceHide,
    );
    this.pbrLibrary.setSuppressTabletopPropAo(forceHide);

    // 2. Fallback mug steam / candle glow mesh
    this.tableSteamMesh.visible =
      this.desiredTableSteamVisible &&
      visible &&
      !(this.activeWorldId === 'park_bench' && this.hideParkEastCorner);

    // 3. Living tabletop wick flames inside IndoorLivingElements (propKind 23 Conservatory hurricane, 42 Velvet votive)
    const livingObj = this.root.getObjectByName('IndoorLivingElements') as THREE.Mesh | undefined;
    if (livingObj && livingObj.isMesh && livingObj.geometry) {
      const geom = livingObj.geometry;
      const propKindAttr = geom.getAttribute('aPropKind') as THREE.BufferAttribute | undefined;
      const idxAttr = geom.getIndex();
      if (propKindAttr && idxAttr) {
        let cached = this.propFilteredIndexCache.get(geom);
        if (!cached) {
          const kept: number[] = [];
          const count = idxAttr.count;
          for (let i = 0; i + 2 < count; i += 3) {
            const a = idxAttr.getX(i);
            const kind = Math.round(propKindAttr.getX(a));
            if (kind === 23 || kind === 34 || kind === 42) continue;
            kept.push(a, idxAttr.getX(i + 1), idxAttr.getX(i + 2));
          }
          const filtered =
            kept.length < count
              ? new THREE.BufferAttribute(
                  idxAttr.array instanceof Uint32Array
                    ? new Uint32Array(kept)
                    : new Uint16Array(kept),
                  1,
                )
              : idxAttr;
          cached = { original: idxAttr, filtered };
          this.propFilteredIndexCache.set(geom, cached);
        }
        const targetIdx = visible ? cached.original : cached.filtered;
        if (geom.getIndex() !== targetIdx) {
          geom.setIndex(targetIdx);
        }
      }
    }

    // 4. Venue <World>StaticTable decorative tabletop sub-meshes & baked far-corner prop triangles
    if (!this.tableModelRoot || !this.activeWorldId) return;
    this.tableModelRoot.updateMatrixWorld(true);
    const discs = VENUE_DECORATIVE_PROP_DISCS[this.activeWorldId] ?? [];

    this.tableModelRoot.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || !mesh.geometry) return;
      const parentName = obj.parent?.name ?? '';
      const combinedName = `${parentName}_${obj.name}`;
      if (/PullmanDiscardTray/i.test(combinedName)) {
        // North Star 03c stitched leather discard tray: ONLY visible on active Gin/Crazy Eights (NEVER on Start Hub!),
        // scaled 1.42x X / 1.36x Z symmetrically around local [0,0,0] so stitched brown leather frames all 4 sides of discard cards!
        mesh.visible = visible && this.pullmanDiscardTrayVisible && !this.lastIsLobby;
        mesh.scale.set(1.42, 1.0, 1.36);
        const baseZ = (mesh.userData.pullmanTrayBaseZ as number | undefined) ?? mesh.position.z;
        if (mesh.userData.pullmanTrayBaseZ === undefined) {
          mesh.userData.pullmanTrayBaseZ = baseZ;
        }
        const deltaZ = this.pullmanDiscardTrayTargetZ - -0.128;
        mesh.position.z = baseZ + deltaZ;
        return;
      }
      if (!/StaticTable/i.test(combinedName)) return;

      const mat = mesh.material as THREE.MeshStandardMaterial | undefined;
      const matName = mat?.name ?? '';

      // Pure decorative tabletop sub-meshes (glass chimneys/votive/tumbler, pleated silk lamp shade, porcelain cups/candles/dials)
      // toggling .visible saves 1-2 draw calls during Blackjack!
      if (matName === 'MasterGlassPBR' || matName === 'MasterSmoothPBR' || matName === 'PullmanLampSilk') {
        if (!mesh.geometry.boundingBox) {
          mesh.geometry.computeBoundingBox();
        }
        const bb = mesh.geometry.boundingBox;
        const me = mesh.matrixWorld.elements;
        const scaleY = Math.hypot(me[4], me[5], me[6]) || 1;
        const minY = (bb?.min.y ?? 0) * scaleY + me[13];
        const maxY = (bb?.max.y ?? 0) * scaleY + me[13];
        if (minY >= -0.002 && maxY > 0.006) {
          mesh.visible = visible;
          return;
        }
      }

      if (
        discs.length === 0 ||
        (matName !== 'MasterMetallicPBR' && matName !== 'MasterWoodPBR' && matName !== 'MasterMattePBR')
      ) {
        return;
      }

      const geom = mesh.geometry;
      const posAttr = geom.getAttribute('position') as THREE.BufferAttribute | undefined;
      const idxAttr = geom.getIndex();
      if (!posAttr || !idxAttr) return;

      let cached = this.propFilteredIndexCache.get(geom);
      if (!cached) {
        const applicableDiscs = discs.filter((d) => !d.matFilter || d.matFilter === matName);
        if (applicableDiscs.length === 0) return;

        const me = mesh.matrixWorld.elements;
        const scaleX = Math.hypot(me[0], me[1], me[2]) || 1;
        const invScaleX = scaleX > 1.02 ? 1 / scaleX : 1;

        const isVertInDisc = (vi: number, d: TabletopPropDisc): boolean => {
          const lx = posAttr.getX(vi);
          const ly = posAttr.getY(vi);
          const lz = posAttr.getZ(vi);
          const wy = me[1] * lx + me[5] * ly + me[9] * lz + me[13];
          if (wy < (d.minY ?? -0.006)) return false;
          if (d.maxY !== undefined && wy > d.maxY) return false;
          const wx = (me[0] * lx + me[4] * ly + me[8] * lz + me[12]) * invScaleX;
          const wz = me[2] * lx + me[6] * ly + me[10] * lz + me[14];
          const dx = wx - d.cx;
          const dz = wz - d.cz;
          return dx * dx + dz * dz <= d.r * d.r;
        };

        const wholeDiscs = applicableDiscs.filter((d) => d.wholeComponent);
        const triDiscs = applicableDiscs.filter((d) => !d.wholeComponent);
        let droppedWholeComps: Set<number> | null = null;
        let droppedAlwaysComps: Set<number> | null = null;
        let findRoot: ((x: number) => number) | null = null;

        if (wholeDiscs.length > 0) {
          const vCount = posAttr.count;
          const uf = new Int32Array(vCount);
          for (let vi = 0; vi < vCount; vi += 1) uf[vi] = vi;
          const find = (x: number): number => {
            let cur = x;
            while (uf[cur] !== cur) {
              uf[cur] = uf[uf[cur]];
              cur = uf[cur];
            }
            return cur;
          };
          const count = idxAttr.count;
          for (let i = 0; i + 2 < count; i += 3) {
            const ra = find(idxAttr.getX(i));
            const rb = find(idxAttr.getX(i + 1));
            const rc = find(idxAttr.getX(i + 2));
            if (ra !== rb) uf[rb] = ra;
            if (ra !== rc) uf[rc] = ra;
          }
          // Track which connected components have 100% of their vertices inside a wholeComponent prop disc
          const compVerts = new Map<number, number[]>();
          for (let vi = 0; vi < vCount; vi += 1) {
            const r = find(vi);
            let list = compVerts.get(r);
            if (!list) {
              list = [];
              compVerts.set(r, list);
            }
            list.push(vi);
          }
          droppedWholeComps = new Set<number>();
          droppedAlwaysComps = new Set<number>();
          for (const [root, verts] of compVerts.entries()) {
            if (verts.length < 3) continue;
            if (wholeDiscs.some((d) => verts.every((vi) => isVertInDisc(vi, d)))) {
              droppedWholeComps.add(root);
            }
            if (wholeDiscs.some((d) => d.alwaysHide && verts.every((vi) => isVertInDisc(vi, d)))) {
              droppedAlwaysComps.add(root);
            }
          }
          findRoot = find;
        }

        const isVertInTriDisc = (vi: number): boolean => {
          for (let di = 0; di < triDiscs.length; di += 1) {
            if (isVertInDisc(vi, triDiscs[di])) return true;
          }
          return false;
        };

        const keptVisible: number[] = [];
        const keptFiltered: number[] = [];
        const count = idxAttr.count;
        for (let i = 0; i + 2 < count; i += 3) {
          const a = idxAttr.getX(i);
          const b = idxAttr.getX(i + 1);
          const c = idxAttr.getX(i + 2);
          const compRoot = findRoot ? findRoot(a) : -1;
          if (!droppedAlwaysComps || !droppedAlwaysComps.has(compRoot)) {
            keptVisible.push(a, b, c);
          }
          if (droppedWholeComps && findRoot && droppedWholeComps.has(compRoot)) {
            continue;
          }
          if (triDiscs.length > 0 && isVertInTriDisc(a) && isVertInTriDisc(b) && isVertInTriDisc(c)) {
            continue;
          }
          keptFiltered.push(a, b, c);
        }

        const makeIdxAttr = (arr: number[]): THREE.BufferAttribute =>
          new THREE.BufferAttribute(
            idxAttr.array instanceof Uint32Array ? new Uint32Array(arr) : new Uint16Array(arr),
            1,
          );
        const visibleAttr = keptVisible.length < count ? makeIdxAttr(keptVisible) : idxAttr;
        const filtered = keptFiltered.length < count ? makeIdxAttr(keptFiltered) : idxAttr;
        cached = { original: visibleAttr, filtered };
        this.propFilteredIndexCache.set(geom, cached);
      }

      const targetIdx = visible ? cached.original : cached.filtered;
      if (geom.getIndex() !== targetIdx) {
        geom.setIndex(targetIdx);
      }
    });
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
    const leaf6Max = this.tableModelRoot.getObjectByName('TableLeaf_6Max');
    const wings6Max = this.tableModelRoot.getObjectByName('SeatBack_6MaxWings');
    const hideAllChairs = isLobby || this.overheadChairHide || this.isolateChairCompass === 'none';
    const isLivingV3World =
      this.activeWorldId === 'park_bench' ||
      this.activeWorldId === 'kitchen_morning' ||
      this.activeWorldId === 'aquarium_slate' ||
      this.activeWorldId === 'conservatory_hearth' ||
      this.activeWorldId === 'pullman_express' ||
      this.activeWorldId === 'velvet_club';
    const isLiving6Max = isLivingV3World && this.tableLayoutMode === 'poker_6max';
    if (hideAllChairs) {
      this.activeSeatCountOverride = null;
    }
    const isoCompass = this.isolateChairCompass;
    // Only show extra 6-Max wing chairs (NW/NE/SW/SE) when >= 4 rivals occupy them (or no explicit <4 seat constraint is active)
    // AND NOT isolated to North-only Portrait Master / Split-Screen single-seat pass!
    const show6MaxWings =
      isLiving6Max &&
      !hideAllChairs &&
      !this.portraitNorthChairOnly &&
      isoCompass === null &&
      (this.occupiedSeats
        ? this.occupiedSeats.westNear ||
          this.occupiedSeats.westFar ||
          this.occupiedSeats.eastNear ||
          this.occupiedSeats.eastFar
        : this.activeSeatCountOverride === null || this.activeSeatCountOverride >= 4);
    const hasNorthOccupant =
      !hideAllChairs &&
      (isoCompass === null || isoCompass === 'north') &&
      (this.occupiedSeats ? this.occupiedSeats.north : rivalCount === 1 || rivalCount >= 3);
    // [BUG-S3-C3-PIP-CHAIR FIX]: Explicit PiP/Monitor/Split-Screen seat isolation (`isoCompass !== null`) MUST override
    // `portraitNorthChairOnly` so Sunny/Gus/Cleo side-seat chairs NEVER pop out during Portrait PiP frames!
    const hasWestOccupant =
      !hideAllChairs &&
      (isoCompass !== null || !this.portraitNorthChairOnly) &&
      (isoCompass === null || isoCompass === 'west') &&
      !show6MaxWings &&
      (this.occupiedSeats ? this.occupiedSeats.west : rivalCount >= 2);
    const hasEastOccupant =
      !hideAllChairs &&
      (isoCompass !== null || !this.portraitNorthChairOnly) &&
      (isoCompass === null || isoCompass === 'east') &&
      !show6MaxWings &&
      (this.occupiedSeats ? this.occupiedSeats.east : rivalCount >= 2);
    const hasSideOccupants = hasWestOccupant || hasEastOccupant;
    const isPortraitSideTuck = isLivingV3World && !show6MaxWings && isPortrait;
    this.floorSeatFlagsUniform.value.set(
      hasNorthOccupant ? 1.0 : 0.0,
      hasSideOccupants ? 1.0 : 0.0,
      isPortraitSideTuck ? 1.0 : 0.0,
      show6MaxWings ? 1.0 : 0.0,
    );
    this.floorBootFlagsUniform.value.set(
      hasSideOccupants ? 1.0 : 0.0,
      isPortraitSideTuck ? 1.0 : 0.0,
      0.0,
      0.0,
    );
    this.pbrLibrary.setSeatOccupancyFlags(
      hasNorthOccupant && !show6MaxWings,
      hasWestOccupant,
      hasEastOccupant,
      isPortraitSideTuck,
    );
    const yScale = 1.0;
    const sideYScale = isLivingV3World && !show6MaxWings ? SIDE_CHAIR_Y_SCALE : 1.0;

    if (leaf6Max) {
      // Across ALL 6 living worlds, hide detached bolted untrimmed TableLeaf_6Max flaps and seamlessly widen the framed hero StaticTable itself in 6-Max!
      leaf6Max.visible = false;
    }
    const staticTableNode =
      this.tableModelRoot.getObjectByName('AquariumStaticTable') ??
      this.tableModelRoot.getObjectByName('ConservatoryStaticTable') ??
      this.tableModelRoot.getObjectByName('PullmanStaticTable') ??
      this.tableModelRoot.getObjectByName('ParkBenchStaticTable') ??
      this.tableModelRoot.getObjectByName('KitchenStaticTable') ??
      this.tableModelRoot.getObjectByName('VelvetClubStaticTable');
    if (staticTableNode) {
      const expand6Max = isLiving6Max && !hideAllChairs;
      const isRectTable =
        this.activeWorldId === 'pullman_express' ||
        this.activeWorldId === 'park_bench' ||
        this.activeWorldId === 'kitchen_morning';
      const targetScaleX = isRectTable ? 1.16 : 1.14;
      staticTableNode.scale.set(expand6Max ? targetScaleX : 1.0, 1.0, 1.0);
    }
    if (wings6Max) {
      wings6Max.visible = show6MaxWings;
      // Stage 3 Max-Push (`Producer #2 Order` — wide_batch1/2/3 fix): Pack SeatBack_6MaxWings tightly onto the table rail
      // (scaleX=0.86, scaleZ=0.86, posZ=-0.045 preserving original GLB Y scale on FLOOR_Y) so all 4 wing chair cushions sit
      // DEAD-CENTER underneath Gus/Shelldon/Hank/Glimmer/Camille with ZERO empty wooden chair cushions sticking out!
      if (wings6Max.userData.origScaleY === undefined) {
        wings6Max.userData.origScaleY = wings6Max.scale.y || 1.06;
        wings6Max.userData.origPosZ = wings6Max.position.z || 0;
      }
      if (show6MaxWings) {
        wings6Max.scale.set(0.86, wings6Max.userData.origScaleY as number, 0.86);
        wings6Max.position.z = (wings6Max.userData.origPosZ as number) - 0.045;
      }
      // r2_04 fix: Per-quadrant Voronoi triangle mask on merged SeatBack_6MaxWings (+0 draw calls) so unoccupied
      // wing seats (e.g. empty east_far chair in 4P Blackjack!) vanish cleanly while 5-rival 6-Max stays untouched!
      if (show6MaxWings) {
        const occ = this.occupiedSeats;
        const wingMask = occ
          ? (occ.westNear ? 1 : 0) |
            (occ.westFar ? 2 : 0) |
            (occ.eastFar ? 4 : 0) |
            (occ.eastNear ? 8 : 0)
          : 15;
        const wingAnchors: ReadonlyArray<readonly [number, number, number]> = [
          [-0.82, 0.08, 1], // west_near
          [-0.56, -0.59, 2], // west_far
          [0.56, -0.59, 4], // east_far
          [0.82, 0.08, 8], // east_near
        ];
        wings6Max.traverse((child) => {
          const mesh = child as THREE.Mesh;
          if (!mesh.isMesh || !mesh.geometry) return;
          const geom = mesh.geometry as THREE.BufferGeometry;
          const posAttr = geom.getAttribute('position') as THREE.BufferAttribute | undefined;
          const idxAttr = geom.getIndex();
          if (!posAttr || !idxAttr) return;
          let cached = this.wings6MaxMaskIndexCache.get(geom);
          if (!cached) {
            cached = { original: idxAttr, byMask: new Map() };
            this.wings6MaxMaskIndexCache.set(geom, cached);
          }
          if (wingMask === 15) {
            if (geom.getIndex() !== cached.original) {
              geom.setIndex(cached.original);
            }
            return;
          }
          let filtered = cached.byMask.get(wingMask);
          if (!filtered) {
            const src = cached.original;
            const kept: number[] = [];
            for (let i = 0; i + 2 < src.count; i += 3) {
              const a = src.getX(i);
              const b = src.getX(i + 1);
              const c = src.getX(i + 2);
              const cx = (posAttr.getX(a) + posAttr.getX(b) + posAttr.getX(c)) / 3;
              const cz = (posAttr.getZ(a) + posAttr.getZ(b) + posAttr.getZ(c)) / 3;
              let bestBit = 1;
              let bestD2 = Infinity;
              for (let k = 0; k < wingAnchors.length; k += 1) {
                const dx = cx - wingAnchors[k][0];
                const dz = cz - wingAnchors[k][1];
                const d2 = dx * dx + dz * dz;
                if (d2 < bestD2) {
                  bestD2 = d2;
                  bestBit = wingAnchors[k][2];
                }
              }
              if ((wingMask & bestBit) !== 0) {
                kept.push(a, b, c);
              }
            }
            filtered = new THREE.BufferAttribute(
              src.array instanceof Uint32Array ? new Uint32Array(kept) : new Uint16Array(kept),
              1,
            );
            cached.byMask.set(wingMask, filtered);
          }
          if (geom.getIndex() !== filtered) {
            geom.setIndex(filtered);
          }
        });
      }
    }
    // Also support per-seat split 6-Max chair meshes if authored by GLB pipeline
    const wingVisibility: Record<string, boolean> = {
      SeatBack_NW: show6MaxWings && (this.occupiedSeats ? this.occupiedSeats.westFar : true),
      SeatBack_WestFar: show6MaxWings && (this.occupiedSeats ? this.occupiedSeats.westFar : true),
      SeatBack_NE: show6MaxWings && (this.occupiedSeats ? this.occupiedSeats.eastFar : true),
      SeatBack_EastFar: show6MaxWings && (this.occupiedSeats ? this.occupiedSeats.eastFar : true),
      SeatBack_SW: show6MaxWings && (this.occupiedSeats ? this.occupiedSeats.westNear : true),
      SeatBack_WestNear: show6MaxWings && (this.occupiedSeats ? this.occupiedSeats.westNear : true),
      SeatBack_SE: show6MaxWings && (this.occupiedSeats ? this.occupiedSeats.eastNear : true),
      SeatBack_EastNear: show6MaxWings && (this.occupiedSeats ? this.occupiedSeats.eastNear : true),
    };
    for (const [wingName, vis] of Object.entries(wingVisibility)) {
      const wingObj = this.tableModelRoot.getObjectByName(wingName);
      if (wingObj) {
        wingObj.visible = vis;
      }
    }

    const northMascot = this.occupiedSeats?.northMascot;

    if (center) {
      center.visible = hasNorthOccupant;
      const baseY = this.seatBackBaseY.get('SeatBack_Center') ?? 0;
      const baseZ = this.seatBackBaseZ.get('SeatBack_Center') ?? -0.58;
      const parkChairScale = this.activeWorldId === 'park_bench' ? 1.08 : 1.0;
      // BUG-041: Narrow North chair slightly behind Hector's wide shoulders so headrest corners never poke behind his ears!
      const mascotWidthScale = northMascot === 'bramwell' ? 0.84 : 1.0;
      // BUG-036 / BUG-041 / BUG-065: Snug SeatBack_Center closely behind North rival (~4.5cm cushion depth instead of 11-16cm air gap!)
      // while preserving Beau's wide peacock tail clearance (-0.118m on Park Bench cedar slats, -0.082m indoors!) & Hector (-0.018m)!
      const mascotBackClearanceZ =
        northMascot === 'peacock'
          ? this.activeWorldId === 'park_bench'
            ? -0.118
            : -0.082
          : northMascot === 'bramwell'
            ? -0.018
            : 0.0;
      center.scale.set(parkChairScale * mascotWidthScale, yScale * parkChairScale, 1.0);
      center.position.y = FLOOR_Y + (baseY - FLOOR_Y) * yScale * parkChairScale;
      // Snug SeatBack_Center flush behind North rival per venue table depth (closes 6.2cm of floating parallax gap!)
      if (isLivingV3World) {
        const venueCenterChairZ =
          this.activeWorldId === 'aquarium_slate'
            ? -0.562
            : this.activeWorldId === 'conservatory_hearth'
              ? -0.528
              : this.activeWorldId === 'kitchen_morning' || this.activeWorldId === 'velvet_club'
                ? -0.502
                : -0.468;
        center.position.z = Math.max(baseZ, venueCenterChairZ) + mascotBackClearanceZ;
      }
    }
    if (left) {
      left.visible = hasWestOccupant;
      const baseX = this.seatBackBaseX.get('SeatBack_Left') ?? -0.745;
      const baseY = this.seatBackBaseY.get('SeatBack_Left') ?? 0;
      // BUG-053: Canonical ergonomic parlor seat height (SIDE_CHAIR_Y_SCALE = 1.145 -> seat pan top = -0.265m, feet strictly on FLOOR_Y = -0.740m!)
      // and 1:1 unified chair origin/yaw (+0.44 rad) shared with LivingPartnerRig for ALL 10 cast members (ZERO uncoupled peacock/bird drift!).
      left.scale.set(1, sideYScale, 1);
      left.rotation.y = 0;
      left.position.y = FLOOR_Y + (baseY - FLOOR_Y) * sideYScale;
      if (isLivingV3World && show6MaxWings) {
        // [BUG-S4-C4-13 PRODUCER 6-MAX FIX]: Recess 6-Max side chair backrests cleanly BEHIND Gus/Glimmer's shoulders
        // so ZERO diagonal chair rails ever stab across Gus's cheek or Glimmer's wing!
        left.position.x = -0.805;
        left.position.z = -0.175;
      } else if (isLivingV3World && !show6MaxWings && isPortrait) {
        left.position.x = this.activeWorldId === 'aquarium_slate' ? -0.725 : -0.695;
        left.position.z = this.activeWorldId === 'aquarium_slate' ? -0.130 : -0.120;
      } else if (isLivingV3World) {
        left.position.x = -0.695;
        left.position.z = -0.118;
      } else {
        left.position.x = baseX;
      }
    }
    if (right) {
      right.visible = hasEastOccupant;
      const baseX = this.seatBackBaseX.get('SeatBack_Right') ?? 0.745;
      const baseY = this.seatBackBaseY.get('SeatBack_Right') ?? 0;
      right.scale.set(1, sideYScale, 1);
      right.rotation.y = 0;
      right.position.y = FLOOR_Y + (baseY - FLOOR_Y) * sideYScale;
      if (isLivingV3World && show6MaxWings) {
        right.position.x = 0.805;
        right.position.z = -0.175;
      } else if (isLivingV3World && !show6MaxWings && isPortrait) {
        right.position.x = this.activeWorldId === 'aquarium_slate' ? 0.725 : 0.695;
        right.position.z = this.activeWorldId === 'aquarium_slate' ? -0.130 : -0.120;
      } else if (isLivingV3World) {
        right.position.x = 0.695;
        right.position.z = -0.118;
      } else {
        right.position.x = baseX;
      }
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

  public setCrazyEightsBaizeWatermark(suit: Suit | null): void {
    this.pbrLibrary.setCrazyEightsBaizeWatermark(suit);
  }

  public getCrazyEightsBaizeWatermark(): Suit | null {
    return this.pbrLibrary.getCrazyEightsBaizeWatermark();
  }

  public setFeltTacticalBloom(active: boolean): void {
    this.pbrLibrary.setFeltTacticalBloom(active);
  }

  public getFeltTacticalBloomValue(): number {
    return this.pbrLibrary.getFeltTacticalBloomValue();
  }

  public getFeltTacticalBloomTarget(): number {
    return this.pbrLibrary.getFeltTacticalBloomTarget();
  }

  /**
   * Triggers a crisp <= 1.5mm damped vertical shiver on the tabletop & decorative props
   * + an expanding radial 3D felt slam impact shockwave when heavy cards slam (Q♠ drop, War slam, Gin Knock).
   */
  public triggerTabletopSlamImpulse(
    intensity01: number,
    impactPos?: [number, number],
    impactRgb?: [number, number, number],
  ): void {
    const clamped = THREE.MathUtils.clamp(Number.isFinite(intensity01) ? intensity01 : 0.7, 0, 1);
    if (clamped <= 0.005) return;
    this.slamImpulseIntensity = clamped;
    this.slamImpulseAgeSec = 0;
    const wx = impactPos ? impactPos[0] : 0;
    const wz = impactPos ? impactPos[1] : 0;
    const r = impactRgb ? impactRgb[0] : 1.45;
    const g = impactRgb ? impactRgb[1] : 1.12;
    const b = impactRgb ? impactRgb[2] : 0.54;
    this.pbrLibrary.triggerFeltImpactRipple(wx, wz, r, g, b, clamped);
  }

  public triggerFeltImpactRipple(
    wx: number,
    wz: number,
    r = 1.45,
    g = 1.12,
    b = 0.54,
    strength01 = 0.85,
  ): void {
    this.pbrLibrary.triggerFeltImpactRipple(wx, wz, r, g, b, strength01);
  }

  public getFeltImpactStrength(): number {
    return this.pbrLibrary.getFeltImpactStrength();
  }

  public getTabletopSlamOffsetY(): number {
    return this.slamImpulseOffsetY;
  }

  public update(elapsedSec: number, deltaSec: number): void {
    this.backdropTimeUniform.value = elapsedSec;
    this.tableAmbianceTimeUniform.value = elapsedSec;
    this.tableSteamTimeUniform.value = elapsedSec;
    this.archTimeUniform.value = elapsedSec;
    this.floorTimeUniform.value = elapsedSec;
    this.pbrLibrary.tickPlayfieldEffects(deltaSec);

    if (this.slamImpulseIntensity > 0.001) {
      this.slamImpulseAgeSec += Math.max(0, Number.isFinite(deltaSec) ? deltaSec : 0);
      const dur = 0.24;
      if (this.slamImpulseAgeSec >= dur) {
        this.slamImpulseIntensity = 0;
        this.slamImpulseOffsetY = 0;
      } else {
        const p = this.slamImpulseAgeSec / dur;
        // <= 1.5mm (0.0015m) damped vertical table shiver
        this.slamImpulseOffsetY =
          -Math.sin(p * Math.PI * 3.5) * Math.exp(-p * 4.2) * 0.0015 * this.slamImpulseIntensity;
      }
      if (this.tableModelRoot) {
        this.tableModelRoot.position.y = this.slamImpulseOffsetY;
      }
    } else if (this.tableModelRoot && this.tableModelRoot.position.y !== 0) {
      this.tableModelRoot.position.y = 0;
    }

    if (this.activeWorldId === 'park_bench') {
      this.parkLivingWorld.update(elapsedSec);
      this.pbrLibrary.setLivingPlayfieldMode('park_bench', elapsedSec);
    } else if (this.activeWorldId && this.indoorLivingWorld.isActiveFor(this.activeWorldId)) {
      this.indoorLivingWorld.update(elapsedSec);
      this.pbrLibrary.setLivingPlayfieldMode(this.activeWorldId, elapsedSec);
    } else if (this.activeWorldId) {
      this.pbrLibrary.setLivingPlayfieldMode(this.activeWorldId, elapsedSec);
    }

    if (this.particles.visible) {
      const posAttr = this.particles.geometry.getAttribute('position') as THREE.BufferAttribute;
      const isBubbles = this.activeWorldId === 'aquarium_slate';
      for (let i = 0; i < posAttr.count; i += 1) {
        let y = posAttr.getY(i);
        let x = posAttr.getX(i);
        y += (isBubbles ? 0.16 : 0.032) * deltaSec;
        x += Math.sin(elapsedSec * 0.85 + i) * 0.018 * deltaSec;
        if (y > 1.85) y = 0.08;
        posAttr.setXY(i, x, y);
      }
      posAttr.needsUpdate = true;
    }

    if (this.coinNode && this.coinNode.visible) {
      this.coinNode.rotation.y = this.coinArmed ? elapsedSec * 1.8 : 0;
    }

    if (this.activeWorldId === 'conservatory_hearth') {
      const bm = this.beamMesh.material as THREE.MeshBasicMaterial;
      bm.opacity = 0.072 + Math.sin(elapsedSec * 5.3) * 0.018;
    } else if (this.activeWorldId === 'aquarium_slate') {
      const bm = this.beamMesh.material as THREE.MeshBasicMaterial;
      bm.opacity = 0.068 + Math.sin(elapsedSec * 1.8) * 0.016;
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
    this.disposed = true;
    this.setWorldSeq += 1;
    if (this.tableModelRoot) {
      this.pbrLibrary.unbindMaterials(this.tableModelRoot);
      this.disposeObjectTree(this.tableModelRoot);
    }
    this.parkLivingWorld.dispose();
    this.indoorLivingWorld.dispose();
    this.disposeRoomArchChildren();
    this.archPrimaryMat.dispose();
    this.archMetalMat.dispose();
    this.backdropMesh.geometry.dispose();
    (this.backdropMesh.material as THREE.Material).dispose();
    this.backdropTexture?.dispose();
    this.tableAmbianceMesh.geometry.dispose();
    (this.tableAmbianceMesh.material as THREE.Material).dispose();
    this.tableSteamMesh.geometry.dispose();
    (this.tableSteamMesh.material as THREE.Material).dispose();
    this.indoorFloorGeom.dispose();
    this.parkFloorGeom.dispose();
    this.livingIndoorFloorGeom.dispose();
    this.pullmanFloorGeom.dispose();
    (this.floorMesh.material as THREE.Material).dispose();
    this.rugMesh.geometry.dispose();
    (this.rugMesh.material as THREE.Material).dispose();
    this.contactAoMesh.geometry.dispose();
    (this.contactAoMesh.material as THREE.Material).dispose();
    this.beamMesh.geometry.dispose();
    (this.beamMesh.material as THREE.Material).dispose();
    this.beamTexture.dispose();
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
