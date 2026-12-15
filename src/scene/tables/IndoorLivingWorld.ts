import * as THREE from 'three';
import type { CanonicalWorldId } from '../../core/types';
import type { ResolvedAtmosphereMood } from '../DirectorVisualContract';
import {
  isNavigatorOffline,
  loadOfflineSafeHtmlImage,
  lookupCachedAssetUrl,
} from '../../pwa/offlineImages';

export type IndoorLivingWorldId =
  | 'kitchen_morning'
  | 'aquarium_slate'
  | 'conservatory_hearth'
  | 'pullman_express'
  | 'velvet_club';

export interface IndoorLivingWorldStats {
  worldId: IndoorLivingWorldId | null;
  panoramaTris: number;
  atmosphereTris: number;
  livingTris: number;
  drawCalls: number;
}

export function isSupportedIndoorLivingWorld(
  worldId: CanonicalWorldId | null | undefined,
): worldId is IndoorLivingWorldId {
  return (
    worldId === 'kitchen_morning' ||
    worldId === 'aquarium_slate' ||
    worldId === 'conservatory_hearth' ||
    worldId === 'pullman_express' ||
    worldId === 'velvet_club'
  );
}

interface IndoorWorldConfig {
  id: IndoorLivingWorldId;
  modeIndex: number; // 1=kitchen_morning, 2=aquarium_slate, 3=conservatory_hearth, 4=pullman_express, 5=velvet_club
  vistaUrl: string;
  atlasUrl: string;
  fallbackRgb: [number, number, number];
}

const INDOOR_WORLD_CONFIGS: Readonly<Record<IndoorLivingWorldId, IndoorWorldConfig>> = {
  kitchen_morning: {
    id: 'kitchen_morning',
    modeIndex: 1,
    vistaUrl: './art/worlds_v2/kitchen_morning/vista_full.webp',
    atlasUrl: './art/worlds_v2/kitchen_morning/living_atlas.webp',
    fallbackRgb: [198, 178, 146],
  },
  aquarium_slate: {
    id: 'aquarium_slate',
    modeIndex: 2,
    vistaUrl: './art/worlds_v2/aquarium_slate/vista_full.webp',
    atlasUrl: './art/worlds_v2/aquarium_slate/living_atlas.webp',
    fallbackRgb: [22, 82, 102],
  },
  conservatory_hearth: {
    id: 'conservatory_hearth',
    modeIndex: 3,
    vistaUrl: './art/worlds_v2/conservatory_hearth/vista_full.webp',
    atlasUrl: './art/worlds_v2/conservatory_hearth/living_atlas.webp',
    fallbackRgb: [132, 92, 58],
  },
  pullman_express: {
    id: 'pullman_express',
    modeIndex: 4,
    vistaUrl: './art/worlds_v2/pullman_express/vista_full.webp',
    atlasUrl: './art/worlds_v2/pullman_express/living_atlas.webp',
    fallbackRgb: [38, 42, 56],
  },
  velvet_club: {
    id: 'velvet_club',
    modeIndex: 5,
    vistaUrl: './art/worlds_v2/velvet_club/vista_full.webp',
    atlasUrl: './art/worlds_v2/velvet_club/living_atlas.webp',
    fallbackRgb: [22, 34, 30],
  },
};

const KITCHEN_UV = {
  curtain_left: [0.138672, 0.529297, 0.40918, 0.96582] as const,
  curtain_right: [0.647461, 0.529297, 0.856445, 0.96582] as const,
  steam: [0.172852, 0.078125, 0.350586, 0.467773] as const,
  motes: [0.661133, 0.163086, 0.845703, 0.349609] as const,
};

const AQUARIUM_UV = {
  manta: [0.025391, 0.649414, 0.458984, 0.864258] as const,
  fish_school: [0.545898, 0.607422, 0.945312, 0.876953] as const,
  jellyfish: [0.109375, 0.060547, 0.382812, 0.431641] as const,
  kelp: [0.591797, 0.03125, 0.90625, 0.462891] as const,
};

const CONSERVATORY_UV = {
  flame_a: [0.125977, 0.558594, 0.387695, 0.949219] as const,
  flame_b: [0.612305, 0.554688, 0.90625, 0.957031] as const,
  fern_canopy: [0.0, 0.071289, 0.401367, 0.439453] as const,
  petals: [0.611328, 0.091797, 0.876953, 0.415039] as const,
};

const PULLMAN_UV = {
  village_bokeh: [0.036133, 0.631836, 0.470703, 0.84668] as const,
  steam_plume: [0.521484, 0.645508, 0.942383, 0.84375] as const,
  pine_ridge: [0.038086, 0.134766, 0.467773, 0.366211] as const,
  lanterns: [0.610352, 0.149414, 0.882812, 0.356445] as const,
};

const VELVET_UV = {
  flame_a: [0.123047, 0.607422, 0.375, 0.876953] as const,
  flame_b: [0.62207, 0.604492, 0.875977, 0.900391] as const,
  bokeh_motes: [0.053711, 0.114258, 0.451172, 0.393555] as const,
  harbor_glints: [0.53418, 0.201172, 0.963867, 0.288086] as const,
};

// Shared cyclorama coordinates: radius 15.0m centered at z = 12.45m -> front apex z = -2.55m
// Stays cleanly 80..99cm behind the 3D dado rail / gallery curb across the entire +-2.85m floor & +-0.52 rad orbits!
const CYCLO_RADIUS = 15.0;
const CYCLO_CENTER_Z = 12.45;
const VISTA_HALF_X = 2.42;
const VISTA_SPAN_X = VISTA_HALF_X * 2.0; // 4.84m
const KITCHEN_Y_BOT = -1.25;
const AQUARIUM_Y_BOT = -1.20;
const CONSERVATORY_Y_BOT = -1.32;
const PULLMAN_Y_BOT = -1.24;
const VELVET_Y_BOT = -1.24;
const VISTA_Y_SPAN = 1.88;
const CONSERVATORY_Y_SPAN = 2.30;
const PULLMAN_Y_SPAN = 2.20;
const VELVET_Y_SPAN = 2.20;

function vistaUvToWorld(
  u: number,
  v: number,
  zFrontOffset = 0.22,
  yBot = AQUARIUM_Y_BOT,
  ySpan = VISTA_Y_SPAN,
): [number, number, number] {
  const x = (u - 0.5) * VISTA_SPAN_X;
  const y = yBot + v * ySpan;
  const clampedX = Math.max(-CYCLO_RADIUS * 0.82, Math.min(CYCLO_RADIUS * 0.82, x));
  const z = CYCLO_CENTER_Z - Math.sqrt(CYCLO_RADIUS * CYCLO_RADIUS - clampedX * clampedX) + zFrontOffset;
  return [x, y, z];
}

function createSolidFallbackTexture(
  r: number,
  g: number,
  b: number,
  a: number,
  isColor: boolean,
): THREE.DataTexture {
  const data = new Uint8Array([r, g, b, a, r, g, b, a, r, g, b, a, r, g, b, a]);
  const tex = new THREE.DataTexture(data, 2, 2, THREE.RGBAFormat);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function isCompactMobileViewport(): boolean {
  if (typeof window === 'undefined') return false;
  return Math.min(window.innerWidth || 1280, window.innerHeight || 800) < 520;
}

function buildTextureFromImage(
  img: HTMLImageElement,
  maxAnisotropy: number,
  mobileMaxDim?: number,
): THREE.Texture {
  let tex: THREE.Texture;
  if (
    mobileMaxDim &&
    isCompactMobileViewport() &&
    Math.max(img.naturalWidth, img.naturalHeight) > mobileMaxDim
  ) {
    const scale = mobileMaxDim / Math.max(img.naturalWidth, img.naturalHeight);
    const cw = Math.max(64, Math.round(img.naturalWidth * scale));
    const ch = Math.max(64, Math.round(img.naturalHeight * scale));
    const c = document.createElement('canvas');
    c.width = cw;
    c.height = ch;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, cw, ch);
      tex = new THREE.CanvasTexture(c);
    } else {
      tex = new THREE.Texture(img);
    }
  } else {
    tex = new THREE.Texture(img);
  }
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = Math.max(1, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Horizon-true gently curved indoor architectural panorama cyclorama (1 draw call).
 * Extends well below floor curb sightlines (yBot = -5.5m) and high overhead (yTop = +3.4m)
 * across +-0.64 rad so ZERO background void ever appears on Desktop, Portrait, Landscape, 6-Max, or +-0.52 rad orbits.
 */
function createIndoorPanoramaGeometry(
  radius = CYCLO_RADIUS,
  segsX = 36,
  segsY = 14,
  yBot = -5.50,
  yTop = 3.40,
  maxAng = 0.64,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iy = 0; iy <= segsY; iy += 1) {
    const ty = iy / segsY;
    const y = yBot + (yTop - yBot) * ty;
    for (let ix = 0; ix <= segsX; ix += 1) {
      const tx = ix / segsX;
      const ang = -maxAng + tx * maxAng * 2;
      const x = Math.sin(ang) * radius;
      const z = CYCLO_CENTER_Z - Math.cos(ang) * radius;
      positions.push(x, y, z);
      uvs.push(tx, ty);
    }
  }

  const stride = segsX + 1;
  for (let iy = 0; iy < segsY; iy += 1) {
    for (let ix = 0; ix < segsX; ix += 1) {
      const a = iy * stride + ix;
      const b = a + 1;
      const c = (iy + 1) * stride + ix;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

interface LivingMeshBuilder {
  positions: number[];
  uvs: number[];
  localCoords: number[];
  propKinds: number[];
  propParams: number[];
  indices: number[];
}

function createBuilder(): LivingMeshBuilder {
  return {
    positions: [],
    uvs: [],
    localCoords: [],
    propKinds: [],
    propParams: [],
    indices: [],
  };
}

function appendSubdividedPatch(
  b: LivingMeshBuilder,
  opts: {
    x0: number;
    x1: number;
    y0: number;
    y1: number;
    zOffset: number;
    followCyclo: boolean;
    cols: number;
    rows: number;
    uvRect: readonly [number, number, number, number];
    propKind: number;
    params: [number, number, number, number];
    flipU?: boolean;
    rotY?: number;
  },
): void {
  const { x0, x1, y0, y1, zOffset, followCyclo, cols, rows, uvRect, propKind, params, flipU, rotY } = opts;
  const [u0, v0, u1, v1] = uvRect;
  const base = b.positions.length / 3;
  const stride = cols + 1;
  const cxPatch = (x0 + x1) * 0.5;
  const hasRotY = !followCyclo && typeof rotY === 'number' && Math.abs(rotY) > 1e-4;
  const cosR = hasRotY ? Math.cos(rotY!) : 1.0;
  const sinR = hasRotY ? Math.sin(rotY!) : 0.0;

  for (let r = 0; r <= rows; r += 1) {
    const ty = r / rows; // 0 = bottom, 1 = top
    const y = y0 + (y1 - y0) * ty;
    const tv = v0 + (v1 - v0) * ty;
    for (let c = 0; c <= cols; c += 1) {
      const tx = c / cols; // 0 = left, 1 = right
      let x = x0 + (x1 - x0) * tx;
      const tu = flipU ? u1 + (u0 - u1) * tx : u0 + (u1 - u0) * tx;
      let z = zOffset;
      if (followCyclo) {
        const cx = Math.max(-CYCLO_RADIUS * 0.82, Math.min(CYCLO_RADIUS * 0.82, x));
        z = CYCLO_CENTER_Z - Math.sqrt(CYCLO_RADIUS * CYCLO_RADIUS - cx * cx) + zOffset;
      } else if (hasRotY) {
        const dx = x - cxPatch;
        x = cxPatch + dx * cosR;
        z = zOffset - dx * sinR;
      }
      b.positions.push(x, y, z);
      b.uvs.push(tu, tv);
      b.localCoords.push(tx, ty);
      b.propKinds.push(propKind);
      b.propParams.push(params[0], params[1], params[2], params[3]);
    }
  }

  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const i00 = base + r * stride + c;
      const i10 = i00 + 1;
      const i01 = i00 + stride;
      const i11 = i01 + 1;
      b.indices.push(i00, i10, i11, i00, i11, i01);
    }
  }
}

function finalizeLivingGeometry(b: LivingMeshBuilder): THREE.BufferGeometry {
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(b.positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(b.uvs, 2));
  geom.setAttribute('aLocal', new THREE.Float32BufferAttribute(b.localCoords, 2));
  geom.setAttribute('aPropKind', new THREE.Float32BufferAttribute(b.propKinds, 1));
  geom.setAttribute('aPropParam', new THREE.Float32BufferAttribute(b.propParams, 4));
  geom.setIndex(b.indices);
  return geom;
}

/**
 * Single-draw-call merged living elements geometry for Grandma's Morning Kitchen:
 *  - propKind 0: Wind-billowing sunlit sheer white embroidered lace curtains pinned at window tops
 *  - propKind 1: Curling rising sunlit copper-kettle steam plumes above spout (u=0.630, v=0.315)
 *  - propKind 2: Drifting sunlit dandelion seeds & golden morning dust motes in upper-left sunbeam air
 */
function createKitchenLivingGeometry(): THREE.BufferGeometry {
  const b = createBuilder();

  // 1. Billowing sheer white lace curtains anchored cleanly at window tops & strictly ABOVE the windowsill herb pots!
  const curtains: Array<{
    u0: number;
    u1: number;
    v0: number;
    v1: number;
    uv: readonly [number, number, number, number];
    dir: number;
    phase: number;
    zOff: number;
    alpha: number;
  }> = [
    // Left garden window outer-left billowing sheer lace drape
    { u0: 0.006, u1: 0.118, v0: 0.35, v1: 0.960, uv: KITCHEN_UV.curtain_left, dir: 1.0, phase: 0.2, zOff: 0.24, alpha: 0.78 },
    // Left garden window right-edge tie-back lace drape (strictly above terracotta rosemary pots at v=0.45!)
    { u0: 0.212, u1: 0.282, v0: 0.45, v1: 0.900, uv: KITCHEN_UV.curtain_right, dir: -0.75, phase: 1.7, zOff: 0.23, alpha: 0.72 },
    // Center-left garden window left billowing sheer lace drape (strictly above terracotta basil pots at v=0.45!)
    { u0: 0.322, u1: 0.398, v0: 0.45, v1: 0.892, uv: KITCHEN_UV.curtain_left, dir: 0.90, phase: 3.1, zOff: 0.25, alpha: 0.74 },
    // Center-left garden window right tie-back lace drape
    { u0: 0.422, u1: 0.490, v0: 0.45, v1: 0.892, uv: KITCHEN_UV.curtain_right, dir: -0.72, phase: 4.5, zOff: 0.24, alpha: 0.72 },
  ];

  for (const c of curtains) {
    const [x0, y0] = vistaUvToWorld(c.u0, c.v0, c.zOff, KITCHEN_Y_BOT);
    const [x1, y1] = vistaUvToWorld(c.u1, c.v1, c.zOff, KITCHEN_Y_BOT);
    appendSubdividedPatch(b, {
      x0,
      x1,
      y0,
      y1,
      zOffset: c.zOff,
      followCyclo: true,
      cols: 4,
      rows: 7,
      uvRect: c.uv,
      propKind: 0,
      params: [c.dir, c.phase, y1, c.alpha],
    });
  }

  // 2. Two staggered curling rising copper-kettle steam plumes emerging DIRECTLY from the measured copper spout tip (u=0.631, v=0.318)
  const [spoutX, spoutY, spoutZ] = vistaUvToWorld(0.631, 0.318, 0.26, KITCHEN_Y_BOT);
  for (let i = 0; i < 2; i += 1) {
    const w = 0.16 + i * 0.03;
    const h = 0.30 + i * 0.05;
    appendSubdividedPatch(b, {
      x0: -w * 0.5,
      x1: w * 0.5,
      y0: -0.012,
      y1: h,
      zOffset: 0.0,
      followCyclo: false,
      cols: 2,
      rows: 5,
      uvRect: KITCHEN_UV.steam,
      propKind: 1,
      params: [spoutX, spoutY, spoutZ + i * 0.02, i * 0.5],
      flipU: i === 1,
    });
  }

  // 3. Soft drifting sunlit dandelion seeds & morning sparkles in diagonal golden window air
  const motes: Array<[number, number, number, number]> = [
    [0.16, 0.68, 0.14, 0.4],
    [0.26, 0.56, 0.12, 1.9],
    [0.37, 0.74, 0.15, 3.2],
    [0.44, 0.52, 0.12, 4.7],
    [0.52, 0.64, 0.13, 5.8],
    [0.22, 0.80, 0.13, 2.5],
    [0.48, 0.79, 0.11, 0.9],
  ];
  for (const [mu, mv, sz, ph] of motes) {
    const [mx, my, mz] = vistaUvToWorld(mu, mv, 0.30, KITCHEN_Y_BOT);
    const hr = sz * 0.5;
    appendSubdividedPatch(b, {
      x0: mx - hr,
      x1: mx + hr,
      y0: my - hr,
      y1: my + hr,
      zOffset: mz,
      followCyclo: false,
      cols: 1,
      rows: 1,
      uvRect: KITCHEN_UV.motes,
      propKind: 2,
      params: [mx, my, mz, ph],
    });
  }

  return finalizeLivingGeometry(b);
}

/**
 * Single-draw-call merged living underwater fauna & flora geometry for Abyssal Aquarium Gallery:
 *  - propKind 10: Gliding ocean Manta Ray with smooth wing-tip wave undulation & direction flip
 *  - propKind 11: Foreground & midground golden-amber/turquoise reef fish schools with tail-swish wave
 *  - propKind 12: Translucent pulsing bioluminescent Moon Jellyfish with lagging tentacle sway
 *  - propKind 13: Giant ocean kelp clusters anchored to lower basalt seabed corners swaying in current
 * All underwater creatures are column-masked in fragment shader so they swim authentically BEHIND
 * the solid Art-Deco verdigris-bronze divider columns!
 */
function createAquariumLivingGeometry(): THREE.BufferGeometry {
  const b = createBuilder();

  // 1. Swaying Giant Ocean Kelp clusters anchored along lower basalt seabed corners (back layer)
  const kelpSpots: Array<{ u: number; vBot: number; w: number; h: number; phase: number; flip?: boolean }> = [
    { u: 0.120, vBot: 0.082, w: 0.42, h: 0.60, phase: 0.3, flip: false },
    { u: 0.292, vBot: 0.088, w: 0.34, h: 0.46, phase: 2.1, flip: true },
    { u: 0.712, vBot: 0.088, w: 0.34, h: 0.46, phase: 4.0, flip: false },
    { u: 0.878, vBot: 0.082, w: 0.42, h: 0.60, phase: 1.4, flip: true },
  ];
  for (const k of kelpSpots) {
    const [kx, ky] = vistaUvToWorld(k.u, k.vBot, 0.18, AQUARIUM_Y_BOT);
    appendSubdividedPatch(b, {
      x0: kx - k.w * 0.5,
      x1: kx + k.w * 0.5,
      y0: ky,
      y1: ky + k.h,
      zOffset: 0.18,
      followCyclo: true,
      cols: 3,
      rows: 6,
      uvRect: AQUARIUM_UV.kelp,
      propKind: 13,
      params: [kx, ky, k.phase, 1.0],
      flipU: k.flip,
    });
  }

  // 2. Two translucent pulsing Moon Jellyfish framed cleanly in the open turquoise water gaps clear of Gus & Hector!
  const jellies: Array<{ u: number; v: number; w: number; phase: number; zOff: number }> = [
    { u: 0.242, v: 0.57, w: 0.25, phase: 0.6, zOff: 0.22 },
    { u: 0.712, v: 0.59, w: 0.23, phase: 3.5, zOff: 0.22 },
  ];
  for (const j of jellies) {
    const h = j.w / 0.737;
    const [jx, jy, jz] = vistaUvToWorld(j.u, j.v, j.zOff, AQUARIUM_Y_BOT);
    appendSubdividedPatch(b, {
      x0: -j.w * 0.5,
      x1: j.w * 0.5,
      y0: -h * 0.5,
      y1: h * 0.5,
      zOffset: 0.0,
      followCyclo: false,
      cols: 3,
      rows: 5,
      uvRect: AQUARIUM_UV.jellyfish,
      propKind: 12,
      params: [jx, jy, jz, j.phase],
    });
  }

  // 3. Distant right-to-left school of shimmering reef fish (upper pelagic depth)
  {
    const w = 0.34;
    const h = w / 1.482;
    appendSubdividedPatch(b, {
      x0: -w * 0.5,
      x1: w * 0.5,
      y0: -h * 0.5,
      y1: h * 0.5,
      zOffset: 0.0,
      followCyclo: false,
      cols: 4,
      rows: 2,
      uvRect: AQUARIUM_UV.fish_school,
      propKind: 11,
      // params: [laneIdx=1 (distant R->L), yBase, speed, phase]
      params: [1.0, AQUARIUM_Y_BOT + 0.56 * VISTA_Y_SPAN, 0.20, 0.62],
      flipU: true,
    });
  }

  // 4. Graceful gliding Ocean Manta Ray sweeping across the upper-mid sunlit pelagic tank span!
  {
    const w = 0.62;
    const h = w / 2.018;
    appendSubdividedPatch(b, {
      x0: -w * 0.5,
      x1: w * 0.5,
      y0: -h * 0.5,
      y1: h * 0.5,
      zOffset: 0.0,
      followCyclo: false,
      cols: 6,
      rows: 2,
      uvRect: AQUARIUM_UV.manta,
      propKind: 10,
      params: [0.0, AQUARIUM_Y_BOT + 0.61 * VISTA_Y_SPAN, 0.0, 1.0],
    });
  }

  // 5. Foreground left-to-right school of 5 golden-amber & turquoise reef fish cruising mid-water!
  {
    const w = 0.46;
    const h = w / 1.482;
    appendSubdividedPatch(b, {
      x0: -w * 0.5,
      x1: w * 0.5,
      y0: -h * 0.5,
      y1: h * 0.5,
      zOffset: 0.0,
      followCyclo: false,
      cols: 4,
      rows: 2,
      uvRect: AQUARIUM_UV.fish_school,
      propKind: 11,
      // params: [laneIdx=0 (foreground L->R), yBase, speed, phase]
      params: [0.0, AQUARIUM_Y_BOT + 0.51 * VISTA_Y_SPAN, 0.28, 0.24],
    });
  }

  return finalizeLivingGeometry(b);
}

/**
 * Single-draw-call merged living elements geometry for Sunlit Glass Conservatory:
 *  - propKind 20: Cross-fading, organically undulating limestone hearth flames (flame_a & flame_b) pinned cleanly above charred oak logs
 *  - propKind 21: Wind-swaying sunlit overhanging Boston fern & parlor palm fronds framing upper-right glasshouse conservatory arches
 *  - propKind 22: Softly drifting pale-pink garden rose petals & golden pollen floating in through open French garden doors
 *  - propKind 23: Living tabletop brass hurricane lantern wick flame at (-0.295, 0.050, -0.215) visible across all orbit angles
 */
function createConservatoryLivingGeometry(): THREE.BufferGeometry {
  const b = createBuilder();

  // 1. Cross-fading leaping hearth flames pinned FLUSH (zOffset = 0.04..0.05m) directly above the charred oak logs inside the dark limestone firebox!
  //    Flush depth + ray-projected firebox clipping guarantees ZERO flame detachment onto the walnut bookcase even on steep topdown views!
  const [fx0, fy0] = vistaUvToWorld(0.104, 0.032, 0.04, CONSERVATORY_Y_BOT, CONSERVATORY_Y_SPAN);
  const [fx1, fy1] = vistaUvToWorld(0.268, 0.298, 0.04, CONSERVATORY_Y_BOT, CONSERVATORY_Y_SPAN);
  appendSubdividedPatch(b, {
    x0: fx0,
    x1: fx1,
    y0: fy0,
    y1: fy1,
    zOffset: 0.04,
    followCyclo: true,
    cols: 4,
    rows: 6,
    uvRect: CONSERVATORY_UV.flame_a,
    propKind: 20,
    params: [0.0, 0.0, 1.0, 1.0],
  });
  appendSubdividedPatch(b, {
    x0: fx0 + 0.014,
    x1: fx1 + 0.014,
    y0: fy0 + 0.008,
    y1: fy1 + 0.014,
    zOffset: 0.05,
    followCyclo: true,
    cols: 4,
    rows: 6,
    uvRect: CONSERVATORY_UV.flame_b,
    propKind: 20,
    params: [1.0, 1.57, 1.0, 0.96],
  });

  // 2. Wind-swaying sunlit Boston fern & parlor palm fronds overhanging upper glasshouse conservatory arch corners
  const ferns: Array<{ u0: number; u1: number; v0: number; v1: number; phase: number; dir: number; flip?: boolean }> = [
    { u0: 0.625, u1: 0.795, v0: 0.72, v1: 0.992, phase: 0.4, dir: 1.0, flip: false },
    { u0: 0.815, u1: 0.992, v0: 0.74, v1: 0.996, phase: 2.3, dir: -0.9, flip: true },
  ];
  for (const f of ferns) {
    const [x0, y0] = vistaUvToWorld(f.u0, f.v0, 0.14, CONSERVATORY_Y_BOT, CONSERVATORY_Y_SPAN);
    const [x1, y1] = vistaUvToWorld(f.u1, f.v1, 0.14, CONSERVATORY_Y_BOT, CONSERVATORY_Y_SPAN);
    appendSubdividedPatch(b, {
      x0,
      x1,
      y0,
      y1,
      zOffset: 0.14,
      followCyclo: true,
      cols: 4,
      rows: 5,
      uvRect: CONSERVATORY_UV.fern_canopy,
      propKind: 21,
      params: [f.dir, f.phase, y1, 0.88],
      flipU: f.flip,
    });
  }

  // 3. Softly drifting pale-pink garden rose petals & sunlit pollen floating in through open French doors
  const petals: Array<[number, number, number, number]> = [
    [0.68, 0.72, 0.16, 0.2],
    [0.76, 0.56, 0.15, 1.6],
    [0.84, 0.76, 0.17, 3.1],
    [0.91, 0.46, 0.14, 4.4],
    [0.72, 0.38, 0.15, 5.5],
    [0.86, 0.62, 0.14, 2.4],
  ];
  for (const [pu, pv, sz, ph] of petals) {
    const [px, py, pz] = vistaUvToWorld(pu, pv, 0.20, CONSERVATORY_Y_BOT, CONSERVATORY_Y_SPAN);
    const hr = sz * 0.5;
    appendSubdividedPatch(b, {
      x0: px - hr,
      x1: px + hr,
      y0: py - hr,
      y1: py + hr,
      zOffset: pz,
      followCyclo: false,
      cols: 1,
      rows: 1,
      uvRect: CONSERVATORY_UV.petals,
      propKind: 22,
      params: [px, py, pz, ph],
    });
  }

  // 4. Living tabletop brass hurricane lantern wick flame at (-0.295, 0.049, -0.215) (vivid glowing teardrop core inside crystal chimney!)
  const lx = -0.295;
  const ly = 0.049;
  const lz = -0.215;
  for (let qi = 0; qi < 2; qi += 1) {
    appendSubdividedPatch(b, {
      x0: lx - 0.015,
      x1: lx + 0.015,
      y0: ly,
      y1: ly + 0.040,
      zOffset: lz,
      followCyclo: false,
      cols: 2,
      rows: 3,
      uvRect: qi === 0 ? CONSERVATORY_UV.flame_a : CONSERVATORY_UV.flame_b,
      propKind: 23,
      params: [lx, ly, lz, qi * 1.57],
      rotY: qi === 0 ? 0.20 : 1.38,
    });
  }

  return finalizeLivingGeometry(b);
}

/**
 * Single-draw-call merged living elements geometry for Rainy Orient Express Pullman:
 *  - propKind 30: Gliding dark-indigo misty alpine pine ridges moving right-to-left outside panoramic windows
 *  - propKind 31: Sweeping warm golden alpine village/station bokeh streaks along far lake shoreline
 *  - propKind 32: Fast close-track passing amber railway signal light streaks along shoreline embankment
 *  - propKind 33: Billowing moonlit silver-white locomotive steam plumes sweeping rapidly across upper glass panes
 * ALL 4 layers sit tight behind the window glass (zOffset = 0.05..0.09m) and use camera-ray-projected
 * architectural occlusion masking so ZERO pixels bleed onto mahogany mullions or emerald velvet curtains!
 */
function createPullmanLivingGeometry(): THREE.BufferGeometry {
  const b = createBuilder();

  // 1. Gliding dark-indigo misty alpine pine ridges along mid-lower window bays (2 staggered Parallax-A passes)
  for (let i = 0; i < 2; i += 1) {
    const w = 1.48;
    const h = 0.44;
    appendSubdividedPatch(b, {
      x0: -w * 0.5,
      x1: w * 0.5,
      y0: -h * 0.5,
      y1: h * 0.5,
      zOffset: 0.0,
      followCyclo: false,
      cols: 4,
      rows: 2,
      uvRect: PULLMAN_UV.pine_ridge,
      propKind: 30,
      // params: [yBase, speed, phase, zFrontOffset]
      params: [PULLMAN_Y_BOT + 0.355 * PULLMAN_Y_SPAN, 0.095, i * 0.50, 0.05],
      flipU: i === 1,
    });
  }

  // 2. Sweeping blurred warm golden alpine village/station bokeh streaks along far lake shore
  for (let i = 0; i < 2; i += 1) {
    const w = 0.92;
    const h = 0.28;
    appendSubdividedPatch(b, {
      x0: -w * 0.5,
      x1: w * 0.5,
      y0: -h * 0.5,
      y1: h * 0.5,
      zOffset: 0.0,
      followCyclo: false,
      cols: 2,
      rows: 2,
      uvRect: PULLMAN_UV.village_bokeh,
      propKind: 31,
      params: [PULLMAN_Y_BOT + 0.315 * PULLMAN_Y_SPAN, 0.135, 0.15 + i * 0.52, 0.06],
    });
  }

  // 3. Fast close-track passing amber railway signal light streaks rushing past low shoreline embankment
  for (let i = 0; i < 2; i += 1) {
    const w = 0.22;
    const h = 0.13;
    appendSubdividedPatch(b, {
      x0: -w * 0.5,
      x1: w * 0.5,
      y0: -h * 0.5,
      y1: h * 0.5,
      zOffset: 0.0,
      followCyclo: false,
      cols: 2,
      rows: 2,
      uvRect: PULLMAN_UV.lanterns,
      propKind: 32,
      params: [PULLMAN_Y_BOT + 0.210 * PULLMAN_Y_SPAN, 0.31, 0.28 + i * 0.50, 0.07],
    });
  }

  // 4. Billowing moonlit silver-white locomotive steam plumes drifting rapidly right-to-left across upper window glass!
  for (let i = 0; i < 3; i += 1) {
    const w = 1.12 + i * 0.12;
    const h = 0.36 + i * 0.04;
    appendSubdividedPatch(b, {
      x0: -w * 0.5,
      x1: w * 0.5,
      y0: -h * 0.5,
      y1: h * 0.5,
      zOffset: 0.0,
      followCyclo: false,
      cols: 4,
      rows: 3,
      uvRect: PULLMAN_UV.steam_plume,
      propKind: 33,
      params: [PULLMAN_Y_BOT + (0.565 + i * 0.045) * PULLMAN_Y_SPAN, 0.24 + i * 0.03, i * 0.34, 0.09],
      flipU: i === 1,
    });
  }

  return finalizeLivingGeometry(b);
}

/**
 * Single-draw-call merged living elements geometry for Midnight Jazz & Velvet Parlor:
 *  - propKind 40: Twinkling warm amber & pearl-gold harbor water & suspension-bridge reflection glints inside arched windows
 *  - propKind 41: Softly floating champagne-gold chandelier bokeh & backlit jazz-salon dust motes (central luminous air!)
 *  - propKind 42: Living cross-fading flickering tabletop crystal votive candle flame at (-0.310, 0.043, -0.200)
 */
function createVelvetClubLivingGeometry(): THREE.BufferGeometry {
  const b = createBuilder();

  // 1. Twinkling golden & pearl harbor water reflection bands across center & right arched windows (masked strictly inside arches!)
  const glints: Array<{ u0: number; u1: number; v0: number; v1: number; phase: number; zOff: number }> = [
    { u0: 0.420, u1: 0.580, v0: 0.140, v1: 0.265, phase: 0.4, zOff: 0.05 },
    { u0: 0.608, u1: 0.758, v0: 0.135, v1: 0.275, phase: 2.1, zOff: 0.06 },
    { u0: 0.560, u1: 0.754, v0: 0.275, v1: 0.365, phase: 4.3, zOff: 0.06 },
  ];
  for (const g of glints) {
    const [x0, y0] = vistaUvToWorld(g.u0, g.v0, g.zOff, VELVET_Y_BOT, VELVET_Y_SPAN);
    const [x1, y1] = vistaUvToWorld(g.u1, g.v1, g.zOff, VELVET_Y_BOT, VELVET_Y_SPAN);
    appendSubdividedPatch(b, {
      x0,
      x1,
      y0,
      y1,
      zOffset: g.zOff,
      followCyclo: true,
      cols: 4,
      rows: 2,
      uvRect: VELVET_UV.harbor_glints,
      propKind: 40,
      params: [g.phase, (x0 + x1) * 0.5, (y0 + y1) * 0.5, 0.92],
    });
  }

  // 2. Soft champagne-gold chandelier bokeh & floating backlit dust motes strictly in central luminous salon air (clear of dark curtains!)
  const motes: Array<[number, number, number, number]> = [
    [0.34, 0.70, 0.24, 0.3],
    [0.44, 0.62, 0.22, 1.8],
    [0.51, 0.76, 0.26, 3.0],
    [0.61, 0.65, 0.23, 4.5],
    [0.67, 0.73, 0.22, 5.7],
    [0.48, 0.50, 0.20, 2.2],
  ];
  for (const [mu, mv, sz, ph] of motes) {
    const [mx, my, mz] = vistaUvToWorld(mu, mv, 0.18, VELVET_Y_BOT, VELVET_Y_SPAN);
    const hw = sz * 0.58;
    const hh = sz * 0.42;
    appendSubdividedPatch(b, {
      x0: mx - hw,
      x1: mx + hw,
      y0: my - hh,
      y1: my + hh,
      zOffset: mz,
      followCyclo: false,
      cols: 1,
      rows: 1,
      uvRect: VELVET_UV.bokeh_motes,
      propKind: 41,
      params: [mx, my, mz, ph],
    });
  }

  // 3. Living cross-fading flickering tabletop crystal votive candle flame at (-0.310, 0.043, -0.200) (cleanly above wax top 0.041m!)
  const vx = -0.310;
  const vy = 0.043;
  const vz = -0.200;
  for (let qi = 0; qi < 2; qi += 1) {
    appendSubdividedPatch(b, {
      x0: vx - 0.022,
      x1: vx + 0.022,
      y0: vy,
      y1: vy + 0.048,
      zOffset: vz,
      followCyclo: false,
      cols: 2,
      rows: 3,
      uvRect: qi === 0 ? VELVET_UV.flame_a : VELVET_UV.flame_b,
      propKind: 42,
      params: [vx, vy, vz, qi * 1.57],
      rotY: qi === 0 ? 0.20 : 1.38,
    });
  }

  return finalizeLivingGeometry(b);
}

export class IndoorLivingWorld {
  public readonly root = new THREE.Group();

  private readonly maxAnisotropy: number;
  private readonly imageCache = new Map<string, HTMLImageElement>();
  private disposed = false;
  private loadSeq = 0;

  private activeWorldId: IndoorLivingWorldId | null = null;
  private livingReady = false;

  private readonly timeUniform = { value: 0 };
  private readonly modeUniform = { value: 0 }; // 0=inactive, 1=kitchen_morning, 2=aquarium_slate, 3=conservatory_hearth, 4=pullman_express, 5=velvet_club
  private readonly mantaPosUniform = { value: new THREE.Vector3(-0.35, -0.05, -2.30) };
  private readonly mantaFacingUniform = { value: 1.0 };
  // (hearthFlare, rainIntensity, causticPulse, sunbeamWarmth) & (spotlightFocus, tensionVignette)
  private readonly moodAUniform = { value: new THREE.Vector4(1.0, 1.0, 1.0, 1.0) };
  private readonly moodBUniform = { value: new THREE.Vector2(1.0, 0.0) };

  private readonly vistaFallbackTex: THREE.DataTexture;
  private readonly atlasFallbackTex: THREE.DataTexture;
  private activeVistaTex: THREE.Texture | null = null;
  private activeAtlasTex: THREE.Texture | null = null;
  private readonly vistaTexUniform: { value: THREE.Texture };
  private readonly atlasTexUniform: { value: THREE.Texture };

  private readonly panoramaGeom: THREE.BufferGeometry;
  private readonly panoramaMat: THREE.MeshBasicMaterial;
  private readonly panoramaMesh: THREE.Mesh;

  private readonly atmosphereGeom: THREE.BufferGeometry;
  private readonly atmosphereMat: THREE.ShaderMaterial;
  private readonly atmosphereMesh: THREE.Mesh;

  private readonly kitchenLivingGeom: THREE.BufferGeometry;
  private readonly aquariumLivingGeom: THREE.BufferGeometry;
  private readonly conservatoryLivingGeom: THREE.BufferGeometry;
  private readonly pullmanLivingGeom: THREE.BufferGeometry;
  private readonly velvetLivingGeom: THREE.BufferGeometry;
  private readonly livingMat: THREE.ShaderMaterial;
  private readonly livingMesh: THREE.Mesh;

  constructor(maxAnisotropy = 4) {
    this.maxAnisotropy = Math.max(1, maxAnisotropy);
    this.root.name = 'IndoorLivingWorldRoot';
    this.root.visible = false;

    this.vistaFallbackTex = createSolidFallbackTexture(120, 120, 120, 255, true);
    this.atlasFallbackTex = createSolidFallbackTexture(0, 0, 0, 0, true);
    this.vistaTexUniform = { value: this.vistaFallbackTex };
    this.atlasTexUniform = { value: this.atlasFallbackTex };

    // 1. Horizon-True Curved Architectural Panorama (renderOrder = 0, 1 draw call)
    this.panoramaGeom = createIndoorPanoramaGeometry(CYCLO_RADIUS, 36, 14, -5.50, 3.40, 0.64);
    this.panoramaMat = new THREE.MeshBasicMaterial({
      color: '#FFFFFF',
      side: THREE.DoubleSide,
      depthWrite: true,
      fog: false,
    });
    this.panoramaMat.onBeforeCompile = (shader) => {
      shader.uniforms.uIndoorTime = this.timeUniform;
      shader.uniforms.uIndoorMode = this.modeUniform;
      shader.uniforms.uVistaMap = this.vistaTexUniform;
      shader.uniforms.uMoodA = this.moodAUniform;
      shader.uniforms.uMoodB = this.moodBUniform;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vIndoorWorld;`)
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>\nvIndoorWorld = (modelMatrix * vec4(position, 1.0)).xyz;`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uIndoorTime;
           uniform float uIndoorMode;
           uniform sampler2D uVistaMap;
           uniform vec4 uMoodA;
           uniform vec2 uMoodB;
           varying vec3 vIndoorWorld;

           float indPullmanRoundBox(vec2 p, vec2 b, float r) {
             vec2 q = abs(p) - b + vec2(r);
             return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
           }
           float indPullmanWindowMask(float u, float v) {
             // Pixel-measured Pullman rounded panoramic window glass panes strictly clipped inside mahogany mullions & emerald curtains!
             float dML = indPullmanRoundBox((vec2(u, v) - vec2(0.483, 0.426)) * vec2(1.0, 0.5625), vec2(0.107, 0.148), 0.024);
             float curtainL = smoothstep(mix(0.372, 0.398, smoothstep(0.32, 0.68, v)), mix(0.378, 0.404, smoothstep(0.32, 0.68, v)), u);
             float paneML = (1.0 - smoothstep(-0.004, 0.005, dML)) * curtainL;

             float dMR = indPullmanRoundBox((vec2(u, v) - vec2(0.750, 0.426)) * vec2(1.0, 0.5625), vec2(0.107, 0.148), 0.024);
             float curtainR = 1.0 - smoothstep(mix(0.860, 0.850, smoothstep(0.50, 0.68, v)), mix(0.866, 0.856, smoothstep(0.50, 0.68, v)), u);
             float paneMR = (1.0 - smoothstep(-0.004, 0.005, dMR)) * curtainR;

             float farEdge = mix(0.056, 0.027, smoothstep(0.18, 0.68, v));
             float paneFL = smoothstep(0.002, 0.008, u) * (1.0 - smoothstep(farEdge - 0.006, farEdge + 0.002, u))
                          * smoothstep(0.155, 0.168, v) * (1.0 - smoothstep(0.684, 0.698, v));
             return clamp(max(max(paneML, paneMR), paneFL), 0.0, 1.0);
           }
           float indVelvetArchBay(float u, float v, float cx, float hw) {
             float rectMask = (1.0 - smoothstep(hw - 0.005, hw + 0.004, abs(u - cx)))
                            * smoothstep(0.114, 0.126, v) * (1.0 - smoothstep(0.612, 0.625, v));
             vec2 ad = vec2((u - cx) / hw, (v - 0.614) / 0.156);
             float archMask = (1.0 - smoothstep(0.95, 1.03, length(ad))) * smoothstep(0.600, 0.618, v);
             return clamp(max(rectMask, archMask), 0.0, 1.0);
           }
           float indVelvetWindowMask(float u, float v) {
             float curL = smoothstep(mix(0.240, 0.272, smoothstep(0.24, 0.68, v)), mix(0.248, 0.280, smoothstep(0.24, 0.68, v)), u);
             float curR = 1.0 - smoothstep(mix(0.752, 0.722, smoothstep(0.24, 0.68, v)), mix(0.760, 0.730, smoothstep(0.24, 0.68, v)), u);
             float bL = indVelvetArchBay(u, v, 0.314, 0.076) * curL;
             float bM = indVelvetArchBay(u, v, 0.500, 0.080);
             float bR = indVelvetArchBay(u, v, 0.686, 0.076) * curR;
             return clamp(max(max(bL, bM), bR), 0.0, 1.0);
           }`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           // Monotonic soft-knee horizontal mapping: 1:1 undistorted across |x| <= 2.32m, smooth edge compression on +-0.52 rad orbits!
           float absWx = abs(vIndoorWorld.x);
           float signWx = vIndoorWorld.x >= 0.0 ? 1.0 : -1.0;
           float excessX = max(0.0, absWx - 2.32);
           float exK = exp(-2.0 * excessX / 1.45);
           float softKnee = (1.0 - exK) / (1.0 + exK);
           float compressedX = signWx * (min(absWx, 2.32) + 0.56 * softKnee);
           // On Pullman, stop main vista right edge cleanly at u=0.952 before the cut-off bright sconce at u=0.968..1.0!
           float maxU = abs(uIndoorMode - 4.0) < 0.4 ? 0.952 : 0.995;
           float uVista = clamp(0.5 + compressedX / 4.84, 0.005, maxU);
           float flankBlend = smoothstep(2.42, 3.85, absWx);

           float vBaseY = abs(uIndoorMode - 1.0) < 0.4 ? -1.25
                        : (abs(uIndoorMode - 2.0) < 0.4 ? -1.20
                        : (abs(uIndoorMode - 3.0) < 0.4 ? -1.32 : -1.24));
           float vSpanY = abs(uIndoorMode - 1.0) < 0.4 || abs(uIndoorMode - 2.0) < 0.4 ? 1.88
                        : (abs(uIndoorMode - 3.0) < 0.4 ? 2.30 : 2.20);
           float rawV = (vIndoorWorld.y - vBaseY) / vSpanY;
           float imgV = clamp(rawV, 0.005, 0.995);
           vec2 sampleUv = vec2(uVista, imgV);

           // Subtle live underwater glass refraction strictly inside the 3 Aquarium tank bays
           float aqBayMask = 0.0;
           if (abs(uIndoorMode - 2.0) < 0.4) {
             float inLeftBay = smoothstep(0.070, 0.082, uVista) * (1.0 - smoothstep(0.330, 0.342, uVista));
             float inMidBay = smoothstep(0.368, 0.380, uVista) * (1.0 - smoothstep(0.620, 0.632, uVista));
             float inRightBay = smoothstep(0.656, 0.668, uVista) * (1.0 - smoothstep(0.918, 0.930, uVista));
             float inVertBay = smoothstep(0.078, 0.105, imgV) * (1.0 - smoothstep(0.755, 0.815, imgV)) * step(0.0, rawV);
             aqBayMask = clamp(inLeftBay + inMidBay + inRightBay, 0.0, 1.0) * inVertBay;
             float refrX = sin(imgV * 32.0 + uVista * 16.0 + uIndoorTime * 1.15) * 0.00085
                         + cos(imgV * 54.0 - uVista * 22.0 - uIndoorTime * 1.55) * 0.00045;
             sampleUv.x = clamp(sampleUv.x + refrX * aqBayMask, 0.005, 0.995);
           } else if (abs(uIndoorMode - 3.0) < 0.4) {
             // Conservatory Hearth: subtle rising heat shimmer inside fireplace opening + gentle garden foliage breeze on right
             float fireHeat = smoothstep(0.095, 0.125, uVista) * (1.0 - smoothstep(0.255, 0.285, uVista))
                            * smoothstep(0.02, 0.08, imgV) * (1.0 - smoothstep(0.28, 0.33, imgV)) * step(0.0, rawV);
             sampleUv.x = clamp(sampleUv.x + sin(imgV * 58.0 - uIndoorTime * 8.4) * 0.0014 * fireHeat, 0.005, 0.995);
             float gardenZone = smoothstep(0.64, 0.70, uVista) * smoothstep(0.10, 0.25, imgV) * (1.0 - smoothstep(0.86, 0.95, imgV)) * step(0.0, rawV);
             sampleUv.x = clamp(sampleUv.x + sin(uIndoorTime * 1.35 + imgV * 8.5 + uVista * 6.0) * 0.00085 * gardenZone, 0.005, 0.995);
           }

           vec3 col = texture2D(uVistaMap, sampleUv).rgb;

           if (abs(uIndoorMode - 1.0) < 0.4) {
             // GRANDMA'S MORNING KITCHEN:
             // 1. Live warm 8:30 AM sunlit window glow breath & soft kitchen plaster warmth
             float winZone = (1.0 - smoothstep(0.42, 0.54, uVista)) * smoothstep(0.24, 0.88, imgV) * step(0.0, rawV);
             float sunBreath = 0.5 + 0.5 * sin(uIndoorTime * 0.65 + uVista * 2.2);
             col += vec3(0.055, 0.042, 0.020) * winZone * (0.45 + 0.55 * sunBreath) * uMoodA.w;

             // Subtle gleaming copper-kettle highlight pulse on stove
             float kettleDist = length((vec2(uVista, imgV) - vec2(0.675, 0.295)) * vec2(1.4, 1.0));
             float kettleGleam = (1.0 - smoothstep(0.02, 0.09, kettleDist)) * (0.5 + 0.5 * sin(uIndoorTime * 1.4));
             col += vec3(0.075, 0.040, 0.014) * kettleGleam;

             // 2. Clean architectural orbital flank continuation (warm cream lime-plaster + beadboard wainscoting aligned at v=0.455)
             if (flankBlend > 0.001) {
               float beadGroove = 0.5 + 0.5 * sin(vIndoorWorld.x * 46.0);
               float isBead = 1.0 - smoothstep(0.435, 0.468, imgV);
               float capRail = 1.0 - smoothstep(0.004, 0.014, abs(imgV - 0.455));
               float leftSun = vIndoorWorld.x < 0.0 ? 1.08 : 0.84;
               vec3 plasterCol = vec3(0.36, 0.30, 0.22) * leftSun;
               vec3 beadCol = vec3(0.41, 0.34, 0.24) * (0.91 + 0.09 * beadGroove) * leftSun;
               vec3 flankCol = mix(plasterCol, beadCol, isBead);
               flankCol = mix(flankCol, vec3(0.46, 0.39, 0.28) * leftSun, capRail * 0.72);
               col = mix(col, flankCol, flankBlend * 0.90);
             }

             // 3. Seamless upper sunlit country-kitchen lime-plaster continuation above rawV > 0.94 (horizontally smoothed -> ZERO corner-stripe extrusion on Portrait!)
             if (rawV > 0.94) {
               float ceilT = smoothstep(0.95, 1.08, rawV);
               vec3 avgTop = (
                 texture2D(uVistaMap, vec2(clamp(uVista - 0.14, 0.02, 0.98), 0.985)).rgb +
                 texture2D(uVistaMap, vec2(clamp(uVista - 0.06, 0.02, 0.98), 0.985)).rgb +
                 texture2D(uVistaMap, vec2(uVista, 0.985)).rgb +
                 texture2D(uVistaMap, vec2(clamp(uVista + 0.06, 0.02, 0.98), 0.985)).rgb +
                 texture2D(uVistaMap, vec2(clamp(uVista + 0.14, 0.02, 0.98), 0.985)).rgb
               ) * 0.20;
               float plasterGrain = 0.97 + 0.03 * sin(vIndoorWorld.x * 13.0 + vIndoorWorld.y * 19.0) * cos(vIndoorWorld.x * 7.0 - vIndoorWorld.y * 11.0);
               float vaultRise = smoothstep(0.98, 1.48, rawV);
               float leftWarmth = mix(0.86, 1.08, 1.0 - smoothstep(0.15, 0.85, uVista));
               vec3 ceilingTone = vec3(0.27, 0.21, 0.15) * leftWarmth;
               vec3 warmVault = mix(avgTop, ceilingTone, clamp(0.35 + vaultRise * 0.65, 0.0, 1.0)) * plasterGrain * mix(1.0, 0.66, vaultRise);
               col = mix(col, warmVault, ceilT);
             }

             // 4. Below rawV < 0.015 (behind cabinet toe-kick): smooth architectural oak-shadow plinth (ZERO vertical CLAMP_TO_EDGE barcode smear!)
             if (rawV < 0.015) {
               float botT = 1.0 - smoothstep(-0.025, 0.015, rawV);
               float botDepth = smoothstep(0.0, 0.28, max(0.0, -rawV));
               vec3 oakPlinth = mix(vec3(0.095, 0.068, 0.044), vec3(0.038, 0.026, 0.017), botDepth);
               col = mix(col, oakPlinth, botT);
             }
           } else if (abs(uIndoorMode - 2.0) < 0.4) {
             // ABYSSAL AQUARIUM GALLERY:
             // 1. Soft underwater sun-shaft shimmer & turquoise water luminance breathing inside the 3 glass bays
             float shaftCoord = uVista * 11.5 - imgV * 2.8;
             float sA = pow(0.5 + 0.5 * sin(shaftCoord + uIndoorTime * 0.55), 3.0);
             float sB = pow(0.5 + 0.5 * sin(shaftCoord * 1.65 - uIndoorTime * 0.42 + 1.3), 3.4);
             float topWaterFade = smoothstep(0.18, 0.72, imgV);
             col += vec3(0.055, 0.205, 0.245) * (sA * 0.58 + sB * 0.42) * aqBayMask * topWaterFade * (0.85 * uMoodA.z);

             // 1b. Gently dim harsh bright-white upper skylight glass (imgV > 0.90) toward atmospheric deepwater gallery cyan glass
             float skylightDim = smoothstep(0.89, 0.98, imgV) * step(0.0, rawV);
             col = mix(col, col * vec3(0.26, 0.46, 0.54) + vec3(0.015, 0.042, 0.050), skylightDim * 0.76);

             // 2. Warm 2900K maritime amber sconce pulse on outer left/right columns
             float dSconceL = length((vec2(uVista, imgV) - vec2(0.052, 0.50)) * vec2(1.8, 1.0));
             float dSconceR = length((vec2(uVista, imgV) - vec2(0.948, 0.50)) * vec2(1.8, 1.0));
             float sconceMask = max(1.0 - smoothstep(0.02, 0.11, dSconceL), 1.0 - smoothstep(0.02, 0.11, dSconceR));
             float sconceBreath = 0.72 + 0.28 * sin(uIndoorTime * 2.1);
             col += vec3(0.18, 0.11, 0.032) * sconceMask * sconceBreath;

             // 3. Clean architectural orbital flank continuation (dark fluted verdigris-bronze Art-Deco pilasters)
             if (flankBlend > 0.001) {
               float flute = 0.5 + 0.5 * sin(vIndoorWorld.x * 24.0);
               vec3 bronzeCol = mix(vec3(0.024, 0.038, 0.036), vec3(0.058, 0.084, 0.074), flute);
               col = mix(col, bronzeCol, flankBlend * 0.92);
             }

             // 4. Crisp Sculpted Art-Deco Verdigris-Bronze Rotunda Cornice & Coffered Museum Dome above rawV > 0.93 (razor-sharp on Portrait!)
             if (rawV > 0.93) {
               float domeT = smoothstep(0.932, 0.988, rawV);
               float corniceBand = smoothstep(0.935, 0.950, rawV) * (1.0 - smoothstep(0.992, 1.012, rawV));
               float brassFilletA = 1.0 - smoothstep(0.002, 0.007, abs(rawV - 0.952));
               float brassFilletB = 1.0 - smoothstep(0.002, 0.007, abs(rawV - 0.994));
               float dColA = min(abs(uVista - 0.062), abs(uVista - 0.356));
               float dColB = min(abs(uVista - 0.644), abs(uVista - 0.938));
               float minColD = min(dColA, dColB);
               float colRib = 1.0 - smoothstep(0.006, 0.014, minColD);
               float colBevel = 1.0 - smoothstep(0.002, 0.006, abs(minColD - 0.011));
               float ringDist = abs(fract((rawV - 1.01) * 2.8) - 0.5);
               float crossBeam = 1.0 - smoothstep(0.018, 0.042, ringDist);
               float crossBevel = 1.0 - smoothstep(0.008, 0.020, abs(ringDist - 0.034));
               float vaultDepth = smoothstep(0.98, 1.48, rawV);
               vec3 deepCoffer = mix(vec3(0.018, 0.044, 0.052), vec3(0.007, 0.017, 0.023), vaultDepth);
               vec3 bronzeRib = vec3(0.042, 0.072, 0.062) * (1.0 - vaultDepth * 0.42);
               vec3 domeCol = mix(deepCoffer, bronzeRib, clamp(colRib * 0.86 + crossBeam * 0.52, 0.0, 0.90));
               domeCol += vec3(0.038, 0.058, 0.044) * clamp(colBevel * 0.55 + crossBevel * 0.36, 0.0, 0.70) * (1.0 - vaultDepth * 0.5);
               domeCol = mix(domeCol, vec3(0.046, 0.078, 0.066), corniceBand * 0.88);
               domeCol += vec3(0.068, 0.082, 0.052) * clamp(brassFilletA + brassFilletB, 0.0, 1.0) * 0.72;
               col = mix(col, domeCol, domeT);
             }

             // 5. Below rawV < 0.015 (behind dark basalt gallery curb): smooth abyssal basalt plinth (ZERO vertical CLAMP_TO_EDGE barcode smear!)
             if (rawV < 0.015) {
               float botT = 1.0 - smoothstep(-0.025, 0.015, rawV);
               float botDepth = smoothstep(0.0, 0.32, max(0.0, -rawV));
               vec3 basaltPlinth = mix(vec3(0.018, 0.032, 0.036), vec3(0.008, 0.014, 0.017), botDepth);
               col = mix(col, basaltPlinth, botT);
             }
           } else if (abs(uIndoorMode - 3.0) < 0.4) {
             // SUNLIT GLASS CONSERVATORY:
             // 1. Live flickering orange-amber hearth firelight: preserve deep charcoal soot inside firebox while pulsing warm embers & limestone mantel bounce!
             float flk = 0.55 + 0.25 * sin(uIndoorTime * 7.8) + 0.20 * cos(uIndoorTime * 13.1 + 0.9);
             float firebox = smoothstep(0.092, 0.112, uVista) * (1.0 - smoothstep(0.270, 0.292, uVista))
                           * smoothstep(0.005, 0.045, imgV) * (1.0 - smoothstep(0.285, 0.315, imgV)) * step(0.0, rawV);
             // Boost ONLY existing warm embers & inner brick (never wash out black cast-iron fireback & charred oak logs into milky tan!)
             float emberMask = smoothstep(0.045, 0.28, col.r) * (1.0 - smoothstep(0.18, 0.30, imgV));
             col += vec3(0.28, 0.11, 0.018) * firebox * emberMask * (0.45 + 0.55 * flk) * uMoodA.x;
             // Natural albedo-weighted warm firelight reflection across surrounding French limestone jambs, mantel & left bookcase
             float hearthBounce = (1.0 - smoothstep(0.05, 0.50, uVista)) * (1.0 - smoothstep(0.08, 0.66, imgV)) * (1.0 - firebox * 0.92) * step(0.0, rawV);
             col *= 1.0 + vec3(0.20, 0.095, 0.022) * hearthBounce * (0.40 + 0.60 * flk) * uMoodA.x;

             // 2. Soft golden-afternoon sunlight breath inside open right-side conservatory glasshouse doors
             float gardenSun = smoothstep(0.62, 0.74, uVista) * smoothstep(0.12, 0.84, imgV) * step(0.0, rawV);
             float sunPulse = 0.5 + 0.5 * sin(uIndoorTime * 0.68 + uVista * 2.5);
             col += vec3(0.048, 0.040, 0.018) * gardenSun * (0.45 + 0.55 * sunPulse) * uMoodA.w;
             // 2b. Grounded architectural floor-junction ambient occlusion dissolving the wall-floor join seamlessly!
             float floorSeamAo = smoothstep(-0.745, -0.54, vIndoorWorld.y);
             col *= mix(0.46, 1.0, floorSeamAo);

             // 3. Photorealistic architectural orbital flank continuation (mirrored real carved limestone left, mirrored real sunlit glasshouse panes right!)
             float consFlank = smoothstep(2.34, 3.05, absWx);
             if (consFlank > 0.001) {
               float exSpan = max(0.0, absWx - 2.34);
               if (vIndoorWorld.x < 0.0) {
                 float ping = abs(fract(exSpan * 0.42) * 2.0 - 1.0);
                 float mirrorU = mix(0.008, 0.092, ping);
                 vec3 stoneSample = texture2D(uVistaMap, vec2(mirrorU, imgV)).rgb;
                 float depthFade = mix(0.92, 0.52, smoothstep(2.34, 4.40, absWx));
                 vec3 stoneFlank = stoneSample * depthFade * (1.0 + vec3(0.10, 0.045, 0.010) * flk * (1.0 - smoothstep(0.15, 0.70, imgV)));
                 col = mix(col, stoneFlank, consFlank);
               } else {
                 float ping = abs(fract(exSpan * 0.36) * 2.0 - 1.0);
                 float mirrorU = mix(0.986, 0.768, ping);
                 vec3 glassSample = texture2D(uVistaMap, vec2(mirrorU, imgV)).rgb;
                 float depthFade = mix(0.88, 0.44, smoothstep(2.34, 4.40, absWx));
                 col = mix(col, glassSample * depthFade, consFlank);
               }
             }

             // 4. Seamless Portrait-only Conservatory Ceiling Continuation strictly above rawV > 0.985 (0% visible on Desktop Lobby!)
             if (rawV > 0.985) {
               float roofT = smoothstep(0.985, 1.055, rawV);
               float vaultRise = smoothstep(0.99, 1.56, rawV);
               float isGlassRoof = smoothstep(0.36, 0.44, uVista);
               // Smooth horizontal-averaged base color (eliminates vertical mullion-smear stripes on Portrait!)
               vec3 limBase = texture2D(uVistaMap, vec2(0.24, 0.985)).rgb * 0.85;
               vec3 glassBase = (
                 texture2D(uVistaMap, vec2(0.56, 0.985)).rgb +
                 texture2D(uVistaMap, vec2(0.72, 0.985)).rgb +
                 texture2D(uVistaMap, vec2(0.90, 0.985)).rgb
               ) / 3.0;
               // Perspective-converging dark wrought-iron skylight rafters receding overhead!
               float depthScale = 1.0 + max(0.0, rawV - 0.985) * 1.10;
               float perspU = 0.58 + (uVista - 0.58) / depthScale;
               float rafterX = 1.0 - smoothstep(0.005, 0.013, abs(fract((perspU - 0.04) * 5.2) - 0.5));
               float purlinV = log(depthScale) * 2.8;
               float purlinY = 1.0 - smoothstep(0.014, 0.032, abs(fract(purlinV) - 0.5));
               float ironGrid = clamp(rafterX * 0.88 + purlinY * 0.58, 0.0, 0.92);
               float canopyDapple = 0.86 + 0.14 * sin(perspU * 22.0 + purlinV * 5.0) * cos(perspU * 12.0 - purlinV * 8.0);
               vec3 glassPane = mix(glassBase * vec3(0.68, 0.74, 0.62), vec3(0.032, 0.044, 0.036), clamp(0.20 + vaultRise * 0.80, 0.0, 1.0)) * canopyDapple;
               vec3 ironBar = vec3(0.020, 0.023, 0.022);
               vec3 glasshouseRoof = mix(glassPane, ironBar, ironGrid * smoothstep(0.99, 1.04, rawV));
               float stoneGrain = 0.96 + 0.04 * sin(vIndoorWorld.x * 16.0 + vIndoorWorld.y * 18.0);
               vec3 limestoneVault = mix(limBase * 0.78, vec3(0.048, 0.038, 0.030), clamp(0.24 + vaultRise * 0.76, 0.0, 1.0)) * stoneGrain;
               vec3 roofCol = mix(limestoneVault, glasshouseRoof, isGlassRoof);
               col = mix(col, roofCol, roofT);
             }

             // 5. Below rawV < 0.015 (safely behind 3D floor molding): smooth dark walnut-limestone plinth (ZERO vertical CLAMP_TO_EDGE barcode smear!)
             if (rawV < 0.015) {
               float botT = 1.0 - smoothstep(-0.025, 0.015, rawV);
               float botDepth = smoothstep(0.0, 0.28, max(0.0, -rawV));
               vec3 consPlinth = mix(vec3(0.072, 0.048, 0.032), vec3(0.028, 0.019, 0.013), botDepth);
               col = mix(col, consPlinth, botT);
             }
           } else if (abs(uIndoorMode - 4.0) < 0.4) {
             // RAINY ORIENT EXPRESS PULLMAN:
             // 1. Warm frosted-glass Art-Deco brass wall sconce glow breath on left (0.213, 0.577) — right cut-off sconce clamped cleanly out!
             float dScL = length((vec2(uVista, imgV) - vec2(0.213, 0.577)) * vec2(1.6, 1.0));
             float scMask = 1.0 - smoothstep(0.018, 0.15, dScL);
             float scBreath = 0.78 + 0.22 * sin(uIndoorTime * 2.4 + 0.5);
             col += vec3(0.22, 0.135, 0.042) * scMask * scBreath;

             // 2. Subtle alpine moonlight shimmer strictly inside panoramic glass windows (and NEVER on orbital flanks!)
             float pullmanFlank = smoothstep(2.26, 2.86, absWx);
             float winM = indPullmanWindowMask(uVista, imgV) * step(0.0, rawV) * (1.0 - pullmanFlank);
             float lakeZone = winM * smoothstep(0.16, 0.24, imgV) * (1.0 - smoothstep(0.36, 0.43, imgV));
             float rippleGlint = pow(0.5 + 0.5 * sin(uVista * 68.0 + uIndoorTime * 5.2 + imgV * 24.0), 4.0);
             col += vec3(0.055, 0.095, 0.165) * rippleGlint * lakeZone * 0.72;

             // 3. Photorealistic 1920s Art-Deco burl-mahogany & brass marquetry flank continuation (ZERO bright sconce smear on 844x390 & orbits!)
             if (pullmanFlank > 0.001) {
               float exSpan = max(0.0, absWx - 2.26);
               float ping = abs(fract(exSpan * 0.45) * 2.0 - 1.0);
               // Sample clean inlaid burl-mahogany & brass Art-Deco marquetry strip (u=0.248..0.296, strictly clear of left sconce bulb & curtains!)
               float marqU = mix(0.248, 0.296, ping);
               vec3 woodSample = texture2D(uVistaMap, vec2(marqU, imgV)).rgb;
               float depthFade = mix(0.94, 0.48, smoothstep(2.26, 4.30, absWx));
               col = mix(col, woodSample * depthFade, pullmanFlank);
             }

             // 4. Seamless Portrait-only Curved Cream-Ivory & Brushed-Brass 1920s Wagons-Lits Carriage Vault strictly above rawV > 0.985!
             if (rawV > 0.985) {
               float vaultT = smoothstep(0.985, 1.050, rawV);
               float vaultRise = smoothstep(0.99, 1.56, rawV);
               // Sample clean central cream-ivory ceiling paint (clear of painted brass ribs so zero ghost stripes!)
               vec3 topCream = (
                 texture2D(uVistaMap, vec2(0.45, 0.992)).rgb +
                 texture2D(uVistaMap, vec2(0.58, 0.992)).rgb +
                 texture2D(uVistaMap, vec2(0.72, 0.992)).rgb
               ) / 3.0;
               // Symmetrical perspective-receding brushed-brass & mahogany transverse railway arch ribs aligned to vista ribs!
               float depthScale = 1.0 + max(0.0, rawV - 0.985) * 0.95;
               float pU = 0.50 + (uVista - 0.50) / depthScale;
               float dRib = min(min(abs(pU - 0.12), abs(pU - 0.305)), min(abs(pU - 0.695), abs(pU - 0.88)));
               float brassRib = 1.0 - smoothstep(0.004, 0.011, dRib);
               float brassEdge = 1.0 - smoothstep(0.0015, 0.0045, abs(dRib - 0.010));
               float cofferZ = log(depthScale) * 2.4;
               float cofferBand = 1.0 - smoothstep(0.016, 0.036, abs(fract(cofferZ) - 0.5));
               vec3 creamVault = mix(topCream, vec3(0.095, 0.072, 0.052), clamp(0.18 + vaultRise * 0.82, 0.0, 1.0));
               vec3 darkMahog = vec3(0.075, 0.038, 0.020) * (1.0 - vaultRise * 0.38);
               vec3 carriageRoof = mix(creamVault, darkMahog, clamp(brassRib * 0.72 + cofferBand * 0.24, 0.0, 0.86));
               carriageRoof += vec3(0.16, 0.115, 0.045) * clamp(brassEdge * 0.78 + brassRib * 0.35, 0.0, 0.90) * (1.0 - vaultRise * 0.45);
               col = mix(col, carriageRoof, vaultT);
             }

             // 5. Below rawV < 0.015 (behind carriage dado/floor): smooth dark mahogany plinth (ZERO vertical CLAMP_TO_EDGE barcode smear!)
             if (rawV < 0.015) {
               float botT = 1.0 - smoothstep(-0.025, 0.015, rawV);
               float botDepth = smoothstep(0.0, 0.28, max(0.0, -rawV));
               vec3 mahogPlinth = mix(vec3(0.046, 0.024, 0.014), vec3(0.018, 0.010, 0.006), botDepth);
               col = mix(col, mahogPlinth, botT);
             }
           } else if (abs(uIndoorMode - 5.0) < 0.4) {
             // MIDNIGHT JAZZ & VELVET PARLOR:
             // 1. Warm Art-Deco alabaster wall sconces on fluted walnut columns (0.148, 0.425) & (0.852, 0.424) + cut-crystal bar alcove sparkle!
             float dScL = length((vec2(uVista, imgV) - vec2(0.148, 0.425)) * vec2(1.7, 1.0));
             float dScR = length((vec2(uVista, imgV) - vec2(0.852, 0.424)) * vec2(1.7, 1.0));
             float scM = max(1.0 - smoothstep(0.018, 0.13, dScL), 1.0 - smoothstep(0.018, 0.13, dScR));
             float scPulse = 0.78 + 0.22 * sin(uIndoorTime * 1.9);
             col += vec3(0.22, 0.14, 0.045) * scM * scPulse * uMoodB.x;

             // Subtle twinkle on distant twilight skyscrapers & suspension bridge inside the 3 arched cathedral windows
             float velvetFlank = smoothstep(2.36, 3.05, absWx);
             float vcWin = indVelvetWindowMask(uVista, imgV) * step(0.0, rawV) * (1.0 - velvetFlank);
             float skyBand = vcWin * smoothstep(0.13, 0.20, imgV) * (1.0 - smoothstep(0.42, 0.52, imgV));
             float cityTwinkle = pow(0.5 + 0.5 * sin(uVista * 120.0 + uIndoorTime * 2.1) * cos(imgV * 95.0 - uIndoorTime * 1.7), 6.0);
             col += vec3(0.28, 0.20, 0.085) * cityTwinkle * skyBand * 0.75;

             // 2. Photorealistic fluted Art-Deco walnut pilaster orbital flank continuation (strictly clear of the glowing sconce bulbs at u=0.148 & 0.852!)
             if (velvetFlank > 0.001) {
               float exSpan = max(0.0, absWx - 2.36);
               float ping = abs(fract(exSpan * 0.85) * 2.0 - 1.0);
               float pilU = vIndoorWorld.x < 0.0 ? mix(0.164, 0.186, ping) : mix(0.814, 0.836, ping);
               vec3 pilSample = texture2D(uVistaMap, vec2(pilU, imgV)).rgb;
               float depthFade = mix(0.84, 0.40, smoothstep(2.36, 4.40, absWx));
               col = mix(col, pilSample * depthFade, velvetFlank);
             }

             // 3. Seamless Portrait-only 1920s Art-Deco Recessed Gilded-Coffer & Dark-Emerald Penthouse Ceiling strictly above rawV > 0.985 (0% double-seam on Desktop Lobby!)
             if (rawV > 0.985) {
               float ceilT = smoothstep(0.985, 1.040, rawV);
               float vaultRise = smoothstep(0.99, 1.56, rawV);
               float depthScale = 1.0 + max(0.0, rawV - 0.985) * 1.08;
               float pU = 0.50 + (uVista - 0.50) / depthScale;
               float dPil = min(min(abs(pU - 0.150), abs(pU - 0.404)), min(abs(pU - 0.596), abs(pU - 0.850)));
               float cofferRib = 1.0 - smoothstep(0.004, 0.0095, dPil);
               float cofferRibGold = 1.0 - smoothstep(0.0012, 0.0038, abs(dPil - 0.0085));
               float crossDist = abs(fract(log(depthScale) * 2.6) - 0.5);
               float cofferCross = 1.0 - smoothstep(0.012, 0.026, crossDist);
               float cofferCrossGold = 1.0 - smoothstep(0.004, 0.010, abs(crossDist - 0.024));
               vec3 deepEmeraldCoffer = mix(vec3(0.016, 0.042, 0.032), vec3(0.006, 0.015, 0.012), vaultRise);
               vec3 walnutBeam = vec3(0.056, 0.038, 0.019) * (1.0 - vaultRise * 0.42);
               vec3 clubCeil = mix(deepEmeraldCoffer, walnutBeam, clamp(cofferRib * 0.90 + cofferCross * 0.68, 0.0, 0.92));
               clubCeil += vec3(0.16, 0.115, 0.042) * clamp(cofferRibGold * 0.72 + cofferCrossGold * 0.48, 0.0, 0.85) * (1.0 - vaultRise * 0.45);
               col = mix(col, clubCeil, ceilT);
             }

             // 4. Below rawV < 0.015 (behind walnut floor molding): smooth dark walnut-emerald plinth (ZERO vertical CLAMP_TO_EDGE barcode smear!)
             if (rawV < 0.015) {
               float botT = 1.0 - smoothstep(-0.025, 0.015, rawV);
               float botDepth = smoothstep(0.0, 0.28, max(0.0, -rawV));
               vec3 velvetPlinth = mix(vec3(0.032, 0.024, 0.018), vec3(0.012, 0.009, 0.007), botDepth);
               col = mix(col, velvetPlinth, botT);
             }
           }

           if (uMoodB.y > 0.001) {
             float edgeDram = smoothstep(0.24, 0.92, abs(uVista - 0.5) * 2.0);
             col *= mix(1.0, 1.0 - 0.42 * uMoodB.y, edgeDram);
           }

           diffuseColor.rgb = col;`,
        );
    };
    this.panoramaMat.customProgramCacheKey = () => 'indoor-living-panorama-v5';
    this.panoramaMesh = new THREE.Mesh(this.panoramaGeom, this.panoramaMat);
    this.panoramaMesh.name = 'IndoorLivingPanorama';
    this.panoramaMesh.frustumCulled = false;
    this.panoramaMesh.renderOrder = 0;
    this.root.add(this.panoramaMesh);

    // 2. Real-Time Atmospheric Sunbeams / Underwater Caustics & Champagne Micro-Bubbles Overlay (renderOrder = 1, 1 draw call)
    this.atmosphereGeom = createIndoorPanoramaGeometry(CYCLO_RADIUS - 0.16, 28, 8, -1.35, 1.45, 0.54);
    this.atmosphereMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      fog: false,
      uniforms: {
        uTime: this.timeUniform,
        uMode: this.modeUniform,
        uMoodA: this.moodAUniform,
        uMoodB: this.moodBUniform,
      },
      vertexShader: `
        varying vec3 vAtmWorld;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vAtmWorld = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uMode;
        uniform vec4 uMoodA;
        uniform vec2 uMoodB;
        varying vec3 vAtmWorld;

        float atmHash(vec2 p) {
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 34.23);
          return fract(p.x * p.y);
        }

        vec3 atmProjectToPanorama(vec3 wp) {
          vec3 d = wp - cameraPosition;
          vec2 o = vec2(cameraPosition.x, cameraPosition.z - 12.45);
          vec2 dxz = d.xz;
          float a = max(1e-5, dot(dxz, dxz));
          float b = dot(o, dxz);
          float c = dot(o, o) - 225.0;
          float disc = max(0.0, b * b - a * c);
          float t = (-b + sqrt(disc)) / a;
          return cameraPosition + d * t;
        }
        float atmSoftKneeU(float wx, float maxU) {
          float absWx = abs(wx);
          float signWx = wx >= 0.0 ? 1.0 : -1.0;
          float excessX = max(0.0, absWx - 2.32);
          float exK = exp(-2.0 * excessX / 1.45);
          float softKnee = (1.0 - exK) / (1.0 + exK);
          float compressedX = signWx * (min(absWx, 2.32) + 0.56 * softKnee);
          return clamp(0.5 + compressedX / 4.84, 0.005, maxU);
        }
        float atmPullmanRoundBox(vec2 p, vec2 b, float r) {
          vec2 q = abs(p) - b + vec2(r);
          return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
        }
        float atmPullmanWindowMask(float u, float v) {
          float dML = atmPullmanRoundBox((vec2(u, v) - vec2(0.483, 0.426)) * vec2(1.0, 0.5625), vec2(0.107, 0.148), 0.024);
          float curtainL = smoothstep(mix(0.372, 0.398, smoothstep(0.32, 0.68, v)), mix(0.378, 0.404, smoothstep(0.32, 0.68, v)), u);
          float paneML = (1.0 - smoothstep(-0.004, 0.005, dML)) * curtainL;

          float dMR = atmPullmanRoundBox((vec2(u, v) - vec2(0.750, 0.426)) * vec2(1.0, 0.5625), vec2(0.107, 0.148), 0.024);
          float curtainR = 1.0 - smoothstep(mix(0.860, 0.850, smoothstep(0.50, 0.68, v)), mix(0.866, 0.856, smoothstep(0.50, 0.68, v)), u);
          float paneMR = (1.0 - smoothstep(-0.004, 0.005, dMR)) * curtainR;

          float farEdge = mix(0.056, 0.027, smoothstep(0.18, 0.68, v));
          float paneFL = smoothstep(0.002, 0.008, u) * (1.0 - smoothstep(farEdge - 0.006, farEdge + 0.002, u))
                       * smoothstep(0.155, 0.168, v) * (1.0 - smoothstep(0.684, 0.698, v));
          return clamp(max(max(paneML, paneMR), paneFL), 0.0, 1.0);
        }
        float atmVelvetArchBay(float u, float v, float cx, float hw) {
          float rectMask = (1.0 - smoothstep(hw - 0.005, hw + 0.004, abs(u - cx)))
                         * smoothstep(0.114, 0.126, v) * (1.0 - smoothstep(0.612, 0.625, v));
          vec2 ad = vec2((u - cx) / hw, (v - 0.614) / 0.156);
          float archMask = (1.0 - smoothstep(0.95, 1.03, length(ad))) * smoothstep(0.600, 0.618, v);
          return clamp(max(rectMask, archMask), 0.0, 1.0);
        }
        float atmVelvetWindowMask(float u, float v) {
          float curL = smoothstep(mix(0.240, 0.272, smoothstep(0.24, 0.68, v)), mix(0.248, 0.280, smoothstep(0.24, 0.68, v)), u);
          float curR = 1.0 - smoothstep(mix(0.752, 0.722, smoothstep(0.24, 0.68, v)), mix(0.760, 0.730, smoothstep(0.24, 0.68, v)), u);
          float bL = atmVelvetArchBay(u, v, 0.314, 0.076) * curL;
          float bM = atmVelvetArchBay(u, v, 0.500, 0.080);
          float bR = atmVelvetArchBay(u, v, 0.686, 0.076) * curR;
          return clamp(max(max(bL, bM), bR), 0.0, 1.0);
        }

        void main() {
          // For Wave B (modes 3..5), project fragment ray exactly onto panorama cylinder R=15 so window/curtain/firebox masks have ZERO parallax drift across all orbits & camera angles!
          bool isWaveB = uMode > 2.5;
          vec3 pRef = isWaveB ? atmProjectToPanorama(vAtmWorld) : vAtmWorld;
          float maxU = abs(uMode - 4.0) < 0.4 ? 0.952 : 0.995;
          float u = isWaveB ? atmSoftKneeU(pRef.x, maxU) : (0.5 + vAtmWorld.x / 4.84);
          float atmBaseY = abs(uMode - 1.0) < 0.4 ? -1.25
                         : (abs(uMode - 2.0) < 0.4 ? -1.20
                         : (abs(uMode - 3.0) < 0.4 ? -1.32 : -1.24));
          float atmSpanY = abs(uMode - 1.0) < 0.4 || abs(uMode - 2.0) < 0.4 ? 1.88
                         : (abs(uMode - 3.0) < 0.4 ? 2.30 : 2.20);
          float v = (pRef.y - atmBaseY) / atmSpanY;
          if (!isWaveB && (u < 0.005 || u > 0.995 || v < 0.01 || v > 1.15)) discard;
          if (isWaveB && (abs(pRef.x) > 2.46 || v < 0.005 || v > 1.05)) discard;

          if (abs(uMode - 1.0) < 0.4) {
            // GRANDMA'S MORNING KITCHEN:
            // Soft diagonal 8:30 AM golden sunbeams streaming from upper-left garden windows across the room air!
            float diag = u * 1.48 + v * 0.72;
            float beamA = pow(0.5 + 0.5 * sin(diag * 7.2 - uTime * 0.24), 2.6);
            float beamB = pow(0.5 + 0.5 * sin(diag * 12.4 + uTime * 0.19 + 1.4), 3.4);
            // Soft window-originated envelope: strongest upper-left, sweeping diagonally down-right
            float srcLeft = 1.0 - smoothstep(0.18, 0.86, u - (1.0 - v) * 0.34);
            float vertEnv = smoothstep(0.12, 0.42, v) * (1.0 - smoothstep(0.86, 1.12, v));
            float dustShimmer = 0.84 + 0.16 * sin(uTime * 0.9 + u * 6.0);
            float intensity = (beamA * 0.58 + beamB * 0.42) * srcLeft * vertEnv * dustShimmer * 0.24;
            // Warm backlit window air haze right near left garden panes
            float windowBloom = (1.0 - smoothstep(0.05, 0.50, u)) * smoothstep(0.24, 0.85, v) * (1.0 - smoothstep(0.88, 1.05, v)) * 0.075;
            float totalA = clamp((intensity + windowBloom) * uMoodA.w, 0.0, 0.44);
            if (totalA < 0.006) discard;
            vec3 sunCol = vec3(1.0, 0.91, 0.68);
            gl_FragColor = vec4(sunCol, totalA);
          } else if (abs(uMode - 2.0) < 0.4) {
            // ABYSSAL AQUARIUM GALLERY:
            // Strict 3-glass-bay mask (respects Art-Deco verdigris-bronze columns at 0.339..0.374 & 0.626..0.661!)
            float bayL = smoothstep(0.072, 0.084, u) * (1.0 - smoothstep(0.330, 0.342, u));
            float bayM = smoothstep(0.368, 0.380, u) * (1.0 - smoothstep(0.620, 0.632, u));
            float bayR = smoothstep(0.656, 0.668, u) * (1.0 - smoothstep(0.916, 0.928, u));
            float bayMask = clamp(bayL + bayM + bayR, 0.0, 1.0)
                          * smoothstep(0.080, 0.115, v)
                          * (1.0 - smoothstep(0.755, 0.825, v));
            if (bayMask < 0.01) discard;

            // 1. Domain-warped organic underwater sun shafts & shimmering turquoise caustics (ZERO sin*sin dot grids!)
            float xWarp = u + sin(v * 9.5 + uTime * 0.72) * 0.022 + cos(v * 15.0 - uTime * 0.55) * 0.012;
            float ray1 = pow(0.5 + 0.5 * sin(xWarp * 22.0 - v * 5.2 + uTime * 0.85), 3.4);
            float ray2 = pow(0.5 + 0.5 * sin(xWarp * 34.0 + v * 6.8 - uTime * 0.68 + 1.9), 4.0);
            float causticWeb = (ray1 * 0.60 + ray2 * 0.40) * smoothstep(0.12, 0.68, v) * 0.24;

            // 2. Fine rising champagne micro-bubble streams in 5 natural underwater vents (left/center/right bays!)
            float bubbles = 0.0;
            for (int bi = 0; bi < 5; bi++) {
              float fb = float(bi);
              float streamU = bi == 0 ? 0.165 : bi == 1 ? 0.285 : bi == 2 ? 0.495 : bi == 3 ? 0.715 : 0.845;
              float speed = 0.11 + atmHash(vec2(fb, 3.1)) * 0.055;
              float cellRow = floor((v - uTime * speed) * 20.0 + fb * 3.7);
              float localY = fract((v - uTime * speed) * 20.0 + fb * 3.7);
              float rndX = (atmHash(vec2(cellRow, fb + 1.3)) - 0.5) * 0.024;
              float wobble = sin(uTime * 2.2 + cellRow * 1.7 + fb) * 0.006;
              vec2 bd = vec2((u - (streamU + rndX + wobble)) * 3.1, (localY - 0.5) * 0.055);
              float br = mix(0.0038, 0.0072, atmHash(vec2(cellRow, fb + 7.9)));
              float dotB = 1.0 - smoothstep(br * 0.45, br, length(bd));
              float specMask = smoothstep(0.28, 0.88, atmHash(vec2(cellRow, fb + 11.4)));
              bubbles += dotB * specMask * 0.52;
            }

            float totalA = clamp((causticWeb * uMoodA.z + bubbles * mix(0.7, 1.35, clamp(uMoodA.z * 0.5, 0.0, 1.0))) * bayMask, 0.0, 0.62);
            if (totalA < 0.008) discard;
            vec3 aqCol = mix(vec3(0.32, 0.88, 0.98), vec3(0.84, 0.98, 1.0), clamp(bubbles * 1.5, 0.0, 1.0));
            gl_FragColor = vec4(aqCol, totalA);
          } else if (abs(uMode - 3.0) < 0.4) {
            // SUNLIT GLASS CONSERVATORY:
            // Dual-temperature volumetric magic: subtle warm hearth rim bloom around carved limestone mantel (preserving dark firebox contrast!) + crisp golden afternoon garden sunbeams on right!
            float flk = 0.58 + 0.24 * sin(uTime * 7.8) + 0.18 * cos(uTime * 13.1 + 0.9);
            float dHearth = length((vec2(u, v) - vec2(0.185, 0.170)) * vec2(1.45, 1.15));
            float insideDarkBox = smoothstep(0.095, 0.125, u) * (1.0 - smoothstep(0.260, 0.285, u))
                                * smoothstep(0.01, 0.06, v) * (1.0 - smoothstep(0.25, 0.30, v));
            float hearthBloom = pow(max(0.0, 1.0 - smoothstep(0.04, 0.36, dHearth)), 1.85) * flk * mix(0.115, 0.025, insideDarkBox);

            // Golden afternoon sunbeams streaming diagonally down-left through open glasshouse French doors!
            float diagR = (1.0 - u) * 1.55 + v * 0.72;
            float beamA = pow(0.5 + 0.5 * sin(diagR * 7.8 - uTime * 0.26), 2.5);
            float beamB = pow(0.5 + 0.5 * sin(diagR * 13.4 + uTime * 0.20 + 1.2), 3.2);
            float srcRight = smoothstep(0.42, 0.88, u + (1.0 - v) * 0.22);
            float vertR = smoothstep(0.08, 0.38, v) * (1.0 - smoothstep(0.88, 1.03, v));
            float sunIntensity = (beamA * 0.58 + beamB * 0.42) * srcRight * vertR * (0.85 + 0.15 * sin(uTime * 0.85 + u * 5.0)) * 0.24;
            float gardenHaze = smoothstep(0.64, 0.96, u) * smoothstep(0.18, 0.82, v) * (1.0 - smoothstep(0.88, 1.02, v)) * 0.068;

            float totalA = clamp(hearthBloom * uMoodA.x + (sunIntensity + gardenHaze) * uMoodA.w, 0.0, 0.48);
            if (totalA < 0.006) discard;
            float warmFrac = clamp(hearthBloom / max(0.001, hearthBloom + sunIntensity + gardenHaze), 0.0, 1.0);
            vec3 outCol = mix(vec3(1.0, 0.92, 0.70), vec3(1.0, 0.56, 0.16), warmFrac);
            gl_FragColor = vec4(outCol, totalA);
          } else if (abs(uMode - 4.0) < 0.4) {
            // RAINY ORIENT EXPRESS PULLMAN:
            // 1. Real-time sliding & beading midnight raindrops strictly ray-locked inside the curved panoramic window glass (ZERO rain on curtains, woodwork, or orbital flanks!)
            float noFlank = 1.0 - smoothstep(2.24, 2.34, abs(pRef.x));
            float winM = atmPullmanWindowMask(u, v) * noFlank;
            float rainLayer = 0.0;
            float beadSpec = 0.0;
            if (winM > 0.01) {
              // Layer A: Slimmer crisp gravity-sliding glass rain streaks with fine beaded tips (~0.35x width, zero thick blurry comets!)
              float slantU = u + v * 0.044;
              float colsA = 132.0;
              float colIdA = floor(slantU * colsA);
              float locXA = fract(slantU * colsA) - 0.5;
              float spdA = 0.18 + atmHash(vec2(colIdA, 1.7)) * 0.22;
              float rowY = (v + uTime * spdA) * 6.2 + atmHash(vec2(colIdA, 4.3)) * 8.0;
              float cellRowA = floor(rowY);
              float locYA = fract(rowY);
              float wiggle = sin(locYA * 6.283 + cellRowA * 2.1 + colIdA) * 0.08;
              float dxA = abs(locXA - wiggle);
              float hasDrop = smoothstep(0.36, 0.58, atmHash(vec2(colIdA, cellRowA + 9.2)));
              // Fine sharp glass droplet tip + razor-slim wet specular streak above it
              float headDist = length(vec2(dxA * 4.1, (locYA - 0.18) * 4.6));
              float bead = (1.0 - smoothstep(0.045, 0.135, headDist)) * hasDrop;
              float trail = (1.0 - smoothstep(0.012, 0.050, dxA)) * smoothstep(0.16, 0.24, locYA) * (1.0 - smoothstep(0.32, 0.84, locYA)) * hasDrop;

              // Layer B: Hairline fast outer-glass rain streaks with sharp edge falloff
              float slantUB = u + v * 0.072;
              float colsB = 240.0;
              float colIdB = floor(slantUB * colsB);
              float locXB = fract(slantUB * colsB) - 0.5;
              float spdB = 0.34 + atmHash(vec2(colIdB, 7.1)) * 0.30;
              float locYB = fract((v + uTime * spdB) * 9.0 + atmHash(vec2(colIdB, 2.9)) * 12.0);
              float streakB = (1.0 - smoothstep(0.018, 0.085, abs(locXB)))
                            * smoothstep(0.02, 0.10, locYB) * (1.0 - smoothstep(0.16, 0.50, locYB))
                            * smoothstep(0.32, 0.68, atmHash(vec2(colIdB, floor((v + uTime * spdB) * 9.0) + 5.0)));

              // Subtle cool moonlit condensation sheen along outer glass border
              float glassSheen = (0.5 + 0.5 * sin(u * 9.0 - uTime * 1.2 + v * 4.0)) * 0.032;
              beadSpec = bead * 0.78;
              rainLayer = (bead * 0.44 + trail * 0.18 + streakB * 0.20 + glassSheen) * winM;
            }

            // 2. Warm Art-Deco frosted wall-sconce volumetric bloom (strictly outside glass on left panel!)
            float dSc = length((vec2(u, v) - vec2(0.213, 0.577)) * vec2(1.5, 1.0));
            float sconceHalo = pow(max(0.0, 1.0 - smoothstep(0.02, 0.19, dSc)), 1.9) * (0.82 + 0.18 * sin(uTime * 2.4)) * 0.16;

            float totalA = clamp(rainLayer * uMoodA.y + sconceHalo * uMoodB.x, 0.0, 0.72);
            if (totalA < 0.008) discard;
            vec3 rainCol = mix(vec3(0.56, 0.76, 0.96), vec3(0.95, 0.98, 1.0), clamp(beadSpec, 0.0, 1.0));
            // Pick up subtle warm amber glint from compartment sconce near left window edge
            rainCol = mix(rainCol, vec3(1.0, 0.84, 0.56), (1.0 - smoothstep(0.36, 0.54, u)) * 0.26);
            float scWeight = clamp(sconceHalo / max(0.001, rainLayer + sconceHalo), 0.0, 1.0);
            vec3 finalCol = mix(rainCol, vec3(1.0, 0.78, 0.38), scWeight);
            gl_FragColor = vec4(finalCol, totalA);
          } else if (abs(uMode - 5.0) < 0.4) {
            // MIDNIGHT JAZZ & VELVET PARLOR:
            // 1. Soft warm amber Art-Deco alabaster sconce halation on left & right fluted walnut columns
            float dScL = length((vec2(u, v) - vec2(0.148, 0.425)) * vec2(1.6, 1.0));
            float dScR = length((vec2(u, v) - vec2(0.852, 0.424)) * vec2(1.6, 1.0));
            float sconceBloom = max(
              pow(max(0.0, 1.0 - smoothstep(0.02, 0.17, dScL)), 1.85),
              pow(max(0.0, 1.0 - smoothstep(0.02, 0.17, dScR)), 1.85)
            ) * (0.84 + 0.16 * sin(uTime * 1.9)) * 0.18;

            // 2. Cool twilight-indigo skyscraper atmospheric mist & shimmering golden harbor water glow strictly inside the 3 cathedral arches!
            float vcWin = atmVelvetWindowMask(u, v);
            float harborWave = 0.5 + 0.5 * sin(u * 28.0 + uTime * 1.35 + sin(v * 22.0 - uTime * 0.8));
            float harborGlow = vcWin * smoothstep(0.115, 0.18, v) * (1.0 - smoothstep(0.32, 0.44, v))
                             * smoothstep(0.38, 0.62, u) * (0.06 + 0.10 * pow(harborWave, 2.4));
            float twilightMist = vcWin * smoothstep(0.28, 0.56, v) * (1.0 - smoothstep(0.68, 0.78, v))
                               * (0.032 + 0.022 * sin(u * 9.0 - uTime * 0.42));

            float totalA = clamp((sconceBloom + harborGlow) * uMoodB.x + twilightMist, 0.0, 0.48);
            if (totalA < 0.006) discard;
            vec3 warmCol = vec3(1.0, 0.82, 0.48);
            vec3 coolCol = vec3(0.42, 0.56, 0.86);
            float coolShare = clamp(twilightMist / max(0.001, totalA), 0.0, 1.0);
            vec3 outCol = mix(warmCol, coolCol, coolShare);
            gl_FragColor = vec4(outCol, totalA);
          } else {
            discard;
          }
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    this.atmosphereMesh = new THREE.Mesh(this.atmosphereGeom, this.atmosphereMat);
    this.atmosphereMesh.name = 'IndoorLivingAtmosphere';
    this.atmosphereMesh.frustumCulled = false;
    this.atmosphereMesh.renderOrder = 1;
    this.root.add(this.atmosphereMesh);

    // 3. Single-Draw Merged Living Elements Mesh (renderOrder = 2, 1 draw call!)
    this.kitchenLivingGeom = createKitchenLivingGeometry();
    this.aquariumLivingGeom = createAquariumLivingGeometry();
    this.conservatoryLivingGeom = createConservatoryLivingGeometry();
    this.pullmanLivingGeom = createPullmanLivingGeometry();
    this.velvetLivingGeom = createVelvetClubLivingGeometry();
    this.livingMat = new THREE.ShaderMaterial({
      transparent: true,
      depthTest: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      fog: false,
      uniforms: {
        uAtlas: this.atlasTexUniform,
        uTime: this.timeUniform,
        uMode: this.modeUniform,
        uMantaPos: this.mantaPosUniform,
        uMantaFacing: this.mantaFacingUniform,
        uMoodA: this.moodAUniform,
      },
      vertexShader: `
        attribute vec2 aLocal;
        attribute float aPropKind;
        attribute vec4 aPropParam;

        uniform float uTime;
        uniform vec3 uMantaPos;
        uniform float uMantaFacing;

        varying vec2 vUv;
        varying vec2 vLocal;
        varying float vKind;
        varying float vAlphaMul;
        varying vec3 vTint;
        varying vec3 vWorldPos;

        void main() {
          vUv = uv;
          vLocal = aLocal;
          vKind = aPropKind;
          vAlphaMul = 1.0;
          vTint = vec3(1.0);
          vec3 pos = position;

          if (aPropKind < 0.5) {
            // 0 (Kitchen): Sunlit sheer embroidered lace curtain — pinned solidly at top rod (aLocal.y=1), cloth-tip wave below!
            float freeAmt = pow(clamp(1.0 - aLocal.y, 0.0, 1.0), 1.35);
            float dir = aPropParam.x;
            float ph = aPropParam.y;
            float billowX = (sin(uTime * 1.15 + ph + aLocal.y * 3.8) * 0.55 + 0.45) * 0.068 * dir
                          + sin(uTime * 2.25 - aLocal.y * 6.5 + ph * 1.3) * 0.022;
            float billowZ = (sin(uTime * 1.45 + ph * 1.1 + aLocal.x * 3.2 - aLocal.y * 4.4) * 0.5 + 0.5) * 0.055;
            pos.x += billowX * freeAmt;
            pos.z += billowZ * freeAmt;
            pos.y += abs(billowX) * 0.14 * freeAmt;
            vAlphaMul = aPropParam.w * (0.86 + 0.14 * aLocal.y);
            vTint = vec3(1.04, 1.00, 0.92);
          } else if (aPropKind < 1.5) {
            // 1 (Kitchen): Curling rising copper-kettle steam plume emerging directly from copper spout tip!
            vec3 spout = aPropParam.xyz;
            float phase = aPropParam.w;
            float cycle = fract(uTime * 0.22 + phase);
            float riseY = cycle * 0.14;
            float expand = mix(0.64, 1.24, cycle);
            float curlX = sin(cycle * 6.283 + aLocal.y * 4.8 + phase * 6.0) * 0.028 * (0.25 + aLocal.y) - 0.014 * aLocal.y;
            vec3 lp = pos;
            lp.x = lp.x * expand + curlX;
            lp.y = lp.y * mix(0.72, 1.08, cycle) + riseY;
            pos = spout + lp;
            float fadeIn = smoothstep(0.0, 0.16, cycle);
            float fadeOut = 1.0 - smoothstep(0.56, 1.0, cycle);
            vAlphaMul = fadeIn * fadeOut * 0.72;
            vTint = vec3(1.02, 0.99, 0.92);
          } else if (aPropKind < 2.5) {
            // 2 (Kitchen): Floating sunlit dandelion seeds & golden morning dust sparkles
            vec3 center = aPropParam.xyz;
            float ph = aPropParam.w;
            vec3 rel = pos - center;
            float rot = sin(uTime * 0.55 + ph) * 0.28;
            float cr = cos(rot);
            float sr = sin(rot);
            rel.xy = vec2(rel.x * cr - rel.y * sr, rel.x * sr + rel.y * cr);
            vec3 drift = vec3(
              sin(uTime * 0.38 + ph) * 0.14 + cos(uTime * 0.21 + ph * 1.7) * 0.06,
              cos(uTime * 0.46 + ph * 1.3) * 0.09,
              sin(uTime * 0.32 + ph * 0.9) * 0.05
            );
            pos = center + drift + rel;
            vAlphaMul = 0.54 + 0.34 * (0.5 + 0.5 * sin(uTime * 1.55 + ph * 2.4));
            vTint = vec3(1.12, 1.06, 0.92);
          } else if (aPropKind < 10.5) {
            // 10 (Aquarium): Gliding Ocean Manta Ray with graceful wingtip wave undulation & direction flip!
            vec3 lp = pos;
            float wingSpan = abs(aLocal.x - 0.5) * 2.0;
            float flap = sin(uTime * 2.15 - aLocal.x * 4.4) * 0.026 * (0.25 + 0.75 * wingSpan);
            float pitch = sin(uTime * 0.65) * 0.04;
            lp.y += flap + lp.x * pitch;
            lp.x *= uMantaFacing;
            pos = uMantaPos + lp;
            vAlphaMul = 0.92;
            vTint = vec3(0.84, 0.96, 1.02);
          } else if (aPropKind < 11.5) {
            // 11 (Aquarium): Parallax-depth swimming schools of golden-amber & turquoise reef fish!
            float lane = aPropParam.x; // 0 = foreground L->R, 1 = distant R->L
            float yBase = aPropParam.y;
            float spd = aPropParam.z;
            float ph = aPropParam.w;
            float prog = fract(uTime * spd * 0.16 + ph);
            float dir = lane < 0.5 ? 1.0 : -1.0;
            float wx = mix(-2.45, 2.45, dir > 0.0 ? prog : (1.0 - prog));
            float wy = yBase + sin(uTime * 0.85 + ph * 9.0 + prog * 6.283) * 0.065;
            float cx = clamp(wx, -12.0, 12.0);
            float wz = 12.45 - sqrt(225.0 - cx * cx) + (lane < 0.5 ? 0.25 : 0.19);
            vec3 lp = pos;
            // Subtle organic swimming tail-swish wave along school width
            lp.y += sin(uTime * 4.6 + aLocal.x * 6.5 + ph * 5.0) * 0.008;
            lp.z += cos(uTime * 4.6 + aLocal.x * 6.5 + ph * 5.0) * 0.012;
            pos = vec3(wx, wy, wz) + lp;
            float edgeFade = smoothstep(0.0, 0.08, prog) * (1.0 - smoothstep(0.92, 1.0, prog));
            vAlphaMul = (lane < 0.5 ? 0.94 : 0.76) * edgeFade;
            vTint = lane < 0.5 ? vec3(0.96, 1.00, 0.98) : vec3(0.66, 0.88, 0.96);
          } else if (aPropKind < 12.5) {
            // 12 (Aquarium): Translucent bioluminescent Moon Jellyfish — rhythmic bell pulse + trailing tentacles!
            vec3 center = aPropParam.xyz;
            float ph = aPropParam.w;
            float pulse = sin(uTime * 1.85 + ph);
            float isBell = smoothstep(0.42, 0.78, aLocal.y);
            float isTentacle = 1.0 - smoothstep(0.15, 0.58, aLocal.y);
            vec3 lp = pos;
            lp.x *= 1.0 + pulse * 0.095 * isBell;
            lp.y *= 1.0 - pulse * 0.065 * isBell;
            lp.x += sin(uTime * 2.1 + ph - aLocal.y * 5.5) * 0.022 * isTentacle;
            float bobY = sin(uTime * 0.58 + ph) * 0.085 + sin(uTime * 1.85 + ph - 0.6) * 0.014;
            float driftX = cos(uTime * 0.34 + ph * 1.4) * 0.065;
            pos = center + vec3(driftX, bobY, 0.0) + lp;
            vAlphaMul = 0.78 + 0.14 * (0.5 + 0.5 * pulse);
            vTint = vec3(0.82, 0.98, 1.08);
          } else if (aPropKind < 13.5) {
            // 13 (Aquarium): Giant Ocean Kelp clusters anchored to basalt seabed (aLocal.y=0 locked, fronds sway!)
            float ph = aPropParam.z;
            float swayWeight = pow(clamp(aLocal.y, 0.0, 1.0), 1.45);
            float currX = sin(uTime * 0.95 + ph + aLocal.y * 3.4) * 0.055
                        + cos(uTime * 1.65 - aLocal.y * 5.2 + ph) * 0.020;
            float currZ = sin(uTime * 0.80 + ph * 1.3 + aLocal.y * 2.8) * 0.025;
            pos.x += currX * swayWeight;
            pos.z += currZ * swayWeight;
            vAlphaMul = 0.92;
            float rootAo = mix(0.54, 1.0, smoothstep(0.0, 0.28, aLocal.y));
            vTint = vec3(0.54, 0.82, 0.68) * rootAo;
          } else if (aPropKind < 20.5) {
            // 20 (Conservatory): Cross-fading, organically leaping hearth flames pinned above charred oak logs!
            float layerIdx = aPropParam.x;
            float ph = aPropParam.y;
            float tipWeight = pow(clamp(aLocal.y, 0.0, 1.0), 1.15);
            float lickX = sin(uTime * 8.4 - aLocal.y * 6.8 + ph * 2.3) * 0.028 * tipWeight
                        + cos(uTime * 13.2 - aLocal.y * 9.5 + layerIdx * 1.7) * 0.012 * tipWeight;
            float stretchY = sin(uTime * 7.2 + ph * 1.9) * 0.026 * tipWeight;
            pos.x += lickX;
            pos.y += stretchY;
            float cross = 0.5 + 0.5 * sin(uTime * 5.8 + ph * 2.0);
            vAlphaMul = mix(0.48, 1.0, layerIdx < 0.5 ? cross : (1.0 - cross)) * aPropParam.w;
            vTint = vec3(1.18, 0.96, 0.72);
          } else if (aPropKind < 21.5) {
            // 21 (Conservatory): Wind-swaying sunlit overhanging Boston fern & parlor palm fronds (pinned at top aLocal.y=1!)
            float freeAmt = pow(clamp(1.0 - aLocal.y, 0.0, 1.0), 1.35);
            float dir = aPropParam.x;
            float ph = aPropParam.y;
            float swayX = sin(uTime * 1.25 + ph + aLocal.y * 3.2) * 0.048 * dir
                        + cos(uTime * 2.10 - aLocal.y * 5.0 + ph) * 0.016;
            float swayZ = sin(uTime * 1.05 + ph * 1.4 + aLocal.x * 2.6) * 0.026;
            pos.x += swayX * freeAmt;
            pos.z += swayZ * freeAmt;
            vAlphaMul = aPropParam.w;
            vTint = vec3(1.04, 1.05, 0.92);
          } else if (aPropKind < 22.5) {
            // 22 (Conservatory): Softly drifting & fluttering sunlit garden rose petals & golden pollen
            vec3 center = aPropParam.xyz;
            float ph = aPropParam.w;
            vec3 rel = pos - center;
            float rot = sin(uTime * 1.05 + ph) * 0.52 + uTime * 0.25 * (mod(ph, 2.0) > 1.0 ? 1.0 : -1.0);
            float cr = cos(rot);
            float sr = sin(rot);
            rel.xy = vec2(rel.x * cr - rel.y * sr, rel.x * sr + rel.y * cr);
            float fallCycle = fract(uTime * 0.085 + ph * 0.16);
            vec3 drift = vec3(
              sin(uTime * 0.72 + ph) * 0.14 - fallCycle * 0.28,
              (0.5 - fallCycle) * 0.34 + cos(uTime * 0.95 + ph * 1.4) * 0.04,
              sin(uTime * 0.55 + ph) * 0.04
            );
            pos = center + drift + rel;
            float edgeFade = smoothstep(0.0, 0.14, fallCycle) * (1.0 - smoothstep(0.84, 1.0, fallCycle));
            vAlphaMul = 0.86 * edgeFade;
            vTint = vec3(1.06, 1.00, 0.96);
          } else if (aPropKind < 23.5) {
            // 23 (Conservatory): Tabletop brass hurricane lantern live flickering wick flame at (-0.295, 0.050, -0.215)
            vec3 base = aPropParam.xyz;
            float ph = aPropParam.w;
            float tip = clamp(aLocal.y, 0.0, 1.0);
            pos.x += sin(uTime * 9.8 + ph + tip * 3.5) * 0.0024 * tip;
            pos.y += (sin(uTime * 12.6 + ph) * 0.0028) * tip;
            float flicker = 0.65 + 0.35 * sin(uTime * 7.4 + ph * 2.0);
            vAlphaMul = clamp(flicker, 0.45, 1.0);
            vTint = vec3(1.38, 1.12, 0.72);
          } else if (aPropKind < 30.5) {
            // 30 (Pullman): Gliding misty dark-indigo alpine pine ridges moving right-to-left outside windows
            float yBase = aPropParam.x;
            float spd = aPropParam.y;
            float ph = aPropParam.z;
            float zOff = aPropParam.w;
            float prog = fract(uTime * spd + ph);
            float wx = mix(2.85, -2.85, prog);
            float wy = yBase + sin(prog * 6.283 + ph * 4.0) * 0.018;
            float cx = clamp(wx, -12.0, 12.0);
            float wz = 12.45 - sqrt(225.0 - cx * cx) + zOff;
            pos = vec3(wx, wy, wz) + pos;
            float edgeFade = smoothstep(0.0, 0.08, prog) * (1.0 - smoothstep(0.92, 1.0, prog));
            vAlphaMul = 0.84 * edgeFade;
            vTint = vec3(0.24, 0.36, 0.54);
          } else if (aPropKind < 31.5) {
            // 31 (Pullman): Sweeping blurred warm golden alpine village/station bokeh along far lake shore
            float yBase = aPropParam.x;
            float spd = aPropParam.y;
            float ph = aPropParam.z;
            float zOff = aPropParam.w;
            float prog = fract(uTime * spd + ph);
            float wx = mix(2.75, -2.75, prog);
            float wy = yBase + sin(prog * 6.283) * 0.012;
            float cx = clamp(wx, -12.0, 12.0);
            float wz = 12.45 - sqrt(225.0 - cx * cx) + zOff;
            pos = vec3(wx, wy, wz) + pos;
            float edgeFade = smoothstep(0.0, 0.08, prog) * (1.0 - smoothstep(0.92, 1.0, prog));
            vAlphaMul = 0.88 * edgeFade;
            vTint = vec3(1.18, 0.94, 0.62);
          } else if (aPropKind < 32.5) {
            // 32 (Pullman): Fast foreground passing amber railway signal lanterns
            float yBase = aPropParam.x;
            float spd = aPropParam.y;
            float ph = aPropParam.z;
            float zOff = aPropParam.w;
            float prog = fract(uTime * spd + ph);
            float wx = mix(2.65, -2.65, prog);
            float wy = yBase + sin(uTime * 3.8 + ph * 6.0) * 0.008;
            float cx = clamp(wx, -12.0, 12.0);
            float wz = 12.45 - sqrt(225.0 - cx * cx) + zOff;
            pos = vec3(wx, wy, wz) + pos;
            float edgeFade = smoothstep(0.0, 0.06, prog) * (1.0 - smoothstep(0.94, 1.0, prog));
            vAlphaMul = 0.92 * edgeFade;
            vTint = vec3(1.25, 0.96, 0.64);
          } else if (aPropKind < 33.5) {
            // 33 (Pullman): Billowing moonlit silver-white locomotive steam plumes drifting rapidly right-to-left across upper panes!
            float yBase = aPropParam.x;
            float spd = aPropParam.y;
            float ph = aPropParam.z;
            float zOff = aPropParam.w;
            float prog = fract(uTime * spd + ph);
            float wx = mix(2.85, -2.85, prog);
            float wy = yBase + prog * 0.085 + sin(uTime * 1.8 + aLocal.x * 4.0 + ph * 5.0) * 0.025;
            float cx = clamp(wx, -12.0, 12.0);
            float wz = 12.45 - sqrt(225.0 - cx * cx) + zOff;
            vec3 lp = pos;
            lp.x *= mix(0.86, 1.24, prog);
            lp.y *= mix(0.82, 1.18, prog);
            pos = vec3(wx, wy, wz) + lp;
            float edgeFade = smoothstep(0.0, 0.12, prog) * (1.0 - smoothstep(0.84, 1.0, prog));
            vAlphaMul = 0.62 * edgeFade;
            vTint = vec3(0.74, 0.86, 1.02);
          } else if (aPropKind < 40.5) {
            // 40 (Velvet Club): Twinkling golden & pearl harbor water & bridge reflection glints inside arched windows
            float ph = aPropParam.x;
            pos.x += sin(uTime * 0.85 + ph + aLocal.y * 4.0) * 0.018;
            float shimmer = 0.55 + 0.45 * sin(uTime * 2.4 + ph * 2.1 + aLocal.x * 5.0);
            vAlphaMul = aPropParam.w * shimmer;
            vTint = vec3(1.22, 1.05, 0.78);
          } else if (aPropKind < 41.5) {
            // 41 (Velvet Club): Floating champagne-gold chandelier bokeh & backlit jazz salon dust motes
            vec3 center = aPropParam.xyz;
            float ph = aPropParam.w;
            vec3 rel = pos - center;
            float rot = sin(uTime * 0.42 + ph) * 0.22;
            float cr = cos(rot);
            float sr = sin(rot);
            rel.xy = vec2(rel.x * cr - rel.y * sr, rel.x * sr + rel.y * cr);
            vec3 drift = vec3(
              sin(uTime * 0.34 + ph) * 0.12,
              cos(uTime * 0.40 + ph * 1.3) * 0.075,
              sin(uTime * 0.28 + ph * 0.8) * 0.04
            );
            pos = center + drift + rel;
            vAlphaMul = 0.22 + 0.18 * (0.5 + 0.5 * sin(uTime * 1.45 + ph * 2.2));
            vTint = vec3(1.16, 1.00, 0.72);
          } else {
            // 42 (Velvet Club): Living cross-fading flickering tabletop crystal votive candle flame at (-0.310, 0.043, -0.200)
            float ph = aPropParam.w;
            float tip = clamp(aLocal.y, 0.0, 1.0);
            pos.x += sin(uTime * 8.6 + ph + tip * 3.8) * 0.0032 * tip;
            pos.y += sin(uTime * 11.4 + ph) * 0.0036 * tip;
            float cross = 0.5 + 0.5 * sin(uTime * 6.2 + ph * 2.0);
            vAlphaMul = mix(0.72, 1.0, cross);
            vTint = vec3(1.65, 1.18, 0.62);
          }

          vec4 wp = modelMatrix * vec4(pos, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform sampler2D uAtlas;
        uniform float uTime;
        uniform float uMode;
        uniform vec4 uMoodA;
        varying vec2 vUv;
        varying vec2 vLocal;
        varying float vKind;
        varying float vAlphaMul;
        varying vec3 vTint;
        varying vec3 vWorldPos;

        vec3 livProjectToPanorama(vec3 wp) {
          vec3 d = wp - cameraPosition;
          vec2 o = vec2(cameraPosition.x, cameraPosition.z - 12.45);
          vec2 dxz = d.xz;
          float a = max(1e-5, dot(dxz, dxz));
          float b = dot(o, dxz);
          float c = dot(o, o) - 225.0;
          float disc = max(0.0, b * b - a * c);
          float t = (-b + sqrt(disc)) / a;
          return cameraPosition + d * t;
        }
        float livSoftKneeU(float wx, float maxU) {
          float absWx = abs(wx);
          float signWx = wx >= 0.0 ? 1.0 : -1.0;
          float excessX = max(0.0, absWx - 2.32);
          float exK = exp(-2.0 * excessX / 1.45);
          float softKnee = (1.0 - exK) / (1.0 + exK);
          float compressedX = signWx * (min(absWx, 2.32) + 0.56 * softKnee);
          return clamp(0.5 + compressedX / 4.84, 0.005, maxU);
        }
        float livPullmanRoundBox(vec2 p, vec2 b, float r) {
          vec2 q = abs(p) - b + vec2(r);
          return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
        }
        float livPullmanWindowMask(float u, float v) {
          float dML = livPullmanRoundBox((vec2(u, v) - vec2(0.483, 0.426)) * vec2(1.0, 0.5625), vec2(0.107, 0.148), 0.024);
          float curtainL = smoothstep(mix(0.372, 0.398, smoothstep(0.32, 0.68, v)), mix(0.378, 0.404, smoothstep(0.32, 0.68, v)), u);
          float paneML = (1.0 - smoothstep(-0.004, 0.005, dML)) * curtainL;

          float dMR = livPullmanRoundBox((vec2(u, v) - vec2(0.750, 0.426)) * vec2(1.0, 0.5625), vec2(0.107, 0.148), 0.024);
          float curtainR = 1.0 - smoothstep(mix(0.860, 0.850, smoothstep(0.50, 0.68, v)), mix(0.866, 0.856, smoothstep(0.50, 0.68, v)), u);
          float paneMR = (1.0 - smoothstep(-0.004, 0.005, dMR)) * curtainR;

          float farEdge = mix(0.056, 0.027, smoothstep(0.18, 0.68, v));
          float paneFL = smoothstep(0.002, 0.008, u) * (1.0 - smoothstep(farEdge - 0.006, farEdge + 0.002, u))
                       * smoothstep(0.155, 0.168, v) * (1.0 - smoothstep(0.684, 0.698, v));
          return clamp(max(max(paneML, paneMR), paneFL), 0.0, 1.0);
        }
        float livVelvetArchBay(float u, float v, float cx, float hw) {
          float rectMask = (1.0 - smoothstep(hw - 0.005, hw + 0.004, abs(u - cx)))
                         * smoothstep(0.114, 0.126, v) * (1.0 - smoothstep(0.612, 0.625, v));
          vec2 ad = vec2((u - cx) / hw, (v - 0.614) / 0.156);
          float archMask = (1.0 - smoothstep(0.95, 1.03, length(ad))) * smoothstep(0.600, 0.618, v);
          return clamp(max(rectMask, archMask), 0.0, 1.0);
        }
        float livVelvetWindowMask(float u, float v) {
          float curL = smoothstep(mix(0.240, 0.272, smoothstep(0.24, 0.68, v)), mix(0.248, 0.280, smoothstep(0.24, 0.68, v)), u);
          float curR = 1.0 - smoothstep(mix(0.752, 0.722, smoothstep(0.24, 0.68, v)), mix(0.760, 0.730, smoothstep(0.24, 0.68, v)), u);
          float bL = livVelvetArchBay(u, v, 0.314, 0.076) * curL;
          float bM = livVelvetArchBay(u, v, 0.500, 0.080);
          float bR = livVelvetArchBay(u, v, 0.686, 0.076) * curR;
          return clamp(max(max(bL, bM), bR), 0.0, 1.0);
        }

        void main() {
          vec4 tex = texture2D(uAtlas, vUv);
          float alpha = tex.a * vAlphaMul;
          bool isConservLanternWick = abs(uMode - 3.0) < 0.4 && vKind > 22.5 && vKind < 23.5;
          if (!isConservLanternWick && alpha < 0.015) discard;
          vec3 col = tex.rgb * vTint;

          if (abs(uMode - 1.0) < 0.4) {
            if (vKind > 0.5 && vKind < 1.5) {
              // Remap copper-kettle steam sprite toward bright sunlit backlit ivory-cream steam (never dark gray smoke!)
              float luma = dot(tex.rgb, vec3(0.299, 0.587, 0.114));
              col = mix(vec3(0.95, 0.91, 0.83), vec3(1.0, 0.98, 0.92), clamp(luma, 0.0, 1.0));
            } else if (vKind > 1.5 && vKind < 2.5) {
              // Lift backlit sunlit dandelion seed filaments warmly
              col = mix(col, vec3(1.0, 0.96, 0.84), 0.38);
            }
          } else if (abs(uMode - 2.0) < 0.4) {
            // Strict Aquarium 3-glass-bay architectural occlusion mask:
            // Fish, Manta, Jellyfish & Kelp swim seamlessly BEHIND the solid Art-Deco verdigris-bronze columns!
            float paneU = 0.5 + vWorldPos.x / 4.84;
            float paneV = (vWorldPos.y - (-1.20)) / 1.88;
            float bayL = smoothstep(0.072, 0.084, paneU) * (1.0 - smoothstep(0.330, 0.342, paneU));
            float bayM = smoothstep(0.368, 0.380, paneU) * (1.0 - smoothstep(0.620, 0.632, paneU));
            float bayR = smoothstep(0.656, 0.668, paneU) * (1.0 - smoothstep(0.916, 0.928, paneU));
            float vertBay = smoothstep(0.075, 0.095, paneV) * (1.0 - smoothstep(0.755, 0.805, paneV));
            float glassMask = clamp(bayL + bayM + bayR, 0.0, 1.0) * vertBay;
            alpha *= glassMask;
            if (alpha < 0.015) discard;

            // Gentle underwater deep-teal depth integration + subtle dancing caustic highlights across swimming creatures!
            float causticHit = pow(0.5 + 0.5 * sin(paneU * 26.0 - paneV * 8.0 + uTime * 1.45), 3.0);
            vec3 waterFog = vec3(0.04, 0.22, 0.31);
            float fogAmt = vKind > 12.5 ? 0.16 : (vKind > 11.5 ? 0.12 : 0.18);
            col = mix(col, waterFog, fogAmt);
            col += vec3(0.14, 0.42, 0.48) * causticHit * 0.24;
          } else if (abs(uMode - 3.0) < 0.4) {
            // SUNLIT GLASS CONSERVATORY:
            if (vKind > 19.5 && vKind < 20.5) {
              // Camera-ray-projected limestone firebox opening clip: hearth flames NEVER detach onto the walnut bookcase even on steep topdown views!
              vec3 pPano = livProjectToPanorama(vWorldPos);
              float paneU = livSoftKneeU(pPano.x, 0.995);
              float paneV = (pPano.y - (-1.32)) / 2.30;
              float boxMask = smoothstep(0.094, 0.114, paneU) * (1.0 - smoothstep(0.262, 0.284, paneU))
                            * smoothstep(0.015, 0.048, paneV) * (1.0 - smoothstep(0.278, 0.305, paneV))
                            * (1.0 - smoothstep(2.36, 2.50, abs(pPano.x)));
              alpha *= boxMask;
              if (alpha < 0.015) discard;
              // Vivid glowing fire core popping crisply against the deep charcoal brick fireback!
              float flkL = (0.92 + 0.26 * sin(uTime * 11.5 + paneV * 10.0)) * uMoodA.x;
              col = mix(col * vec3(1.42, 1.06, 0.62), vec3(1.0, 0.80, 0.28), 0.28) * flkL;
            } else if (vKind > 22.5 && vKind < 23.5) {
              // Tabletop hurricane lantern wick flame: vivid luminous candle teardrop core + glowing warm amber aura cleanly readable through crystal glass!
              float tipSw = sin(uTime * 10.2 + vLocal.y * 5.0) * 0.07 * vLocal.y;
              vec2 fc = vec2(0.5 + tipSw, 0.34);
              float taper = mix(0.24, 0.06, clamp((vLocal.y - 0.18) / 0.72, 0.0, 1.0));
              vec2 fd = vec2((vLocal.x - fc.x) / max(0.04, taper), (vLocal.y - fc.y) / 0.38);
              float teardrop = 1.0 - smoothstep(0.22, 1.05, length(fd));
              float hotCore = 1.0 - smoothstep(0.0, 0.56, length((vLocal - vec2(fc.x, 0.28)) * vec2(3.8, 2.2)));
              float warmAura = pow(max(0.0, 1.0 - length((vLocal - vec2(0.5, 0.42)) * vec2(1.9, 1.5))), 2.1);
              float texFire = tex.a * 0.42;
              alpha = clamp((teardrop * 0.96 + warmAura * 0.44 + texFire * 0.35) * vAlphaMul, 0.0, 1.0);
              if (alpha < 0.02) discard;
              col = mix(vec3(1.35, 0.64, 0.14), vec3(1.95, 1.48, 0.72), clamp(teardrop * 0.85, 0.0, 1.0));
              col = mix(col, vec3(2.30, 2.15, 1.65), hotCore * 0.88);
            }
          } else if (abs(uMode - 4.0) < 0.4) {
            // RAINY ORIENT EXPRESS PULLMAN:
            // Camera-ray-projected panoramic window occlusion mask — pine ridges, village bokeh, signal lights & steam stay 100% BEHIND mahogany mullions & emerald curtains from every angle!
            vec3 pPano = livProjectToPanorama(vWorldPos);
            float paneU = livSoftKneeU(pPano.x, 0.952);
            float paneV = (pPano.y - (-1.24)) / 2.20;
            float noFlank = 1.0 - smoothstep(2.24, 2.34, abs(pPano.x));
            float glassMask = livPullmanWindowMask(paneU, paneV) * noFlank;
            alpha *= glassMask;
            if (alpha < 0.015) discard;

            if (vKind > 29.5 && vKind < 30.5) {
              // Deep midnight-alpine indigo atmospheric blend on scrolling misty pine ridges
              float luma = dot(tex.rgb, vec3(0.299, 0.587, 0.114));
              col = mix(vec3(0.035, 0.075, 0.145), vec3(0.14, 0.23, 0.36), clamp(luma, 0.0, 1.0));
              alpha *= 0.82;
            } else if (vKind > 31.5 && vKind < 32.5) {
              // Fast motion-streaked amber trackside railway signal glow (softens literal lantern cages into authentic passing rainy-night track lights!)
              float luma = dot(tex.rgb, vec3(0.299, 0.587, 0.114));
              float radialSoft = 1.0 - smoothstep(0.15, 0.50, length((vLocal - 0.5) * vec2(1.0, 1.35)));
              col = mix(vec3(1.10, 0.58, 0.16), vec3(1.55, 1.18, 0.62), smoothstep(0.30, 0.88, luma));
              alpha *= radialSoft * 0.72;
              if (alpha < 0.015) discard;
            } else if (vKind > 32.5 && vKind < 33.5) {
              // Moonlit silver-blue locomotive steam plume
              float luma = dot(tex.rgb, vec3(0.299, 0.587, 0.114));
              col = mix(vec3(0.26, 0.38, 0.54), vec3(0.76, 0.86, 0.98), clamp(luma, 0.0, 1.0));
            }
          } else if (abs(uMode - 5.0) < 0.4) {
            // MIDNIGHT JAZZ & VELVET PARLOR:
            if (vKind > 39.5 && vKind < 40.5) {
              // Harbor water & bridge reflection glints strictly ray-locked inside the 3 arched cathedral windows!
              vec3 pPano = livProjectToPanorama(vWorldPos);
              float paneU = livSoftKneeU(pPano.x, 0.995);
              float paneV = (pPano.y - (-1.24)) / 2.20;
              float vcMask = livVelvetWindowMask(paneU, paneV) * (1.0 - smoothstep(2.36, 2.50, abs(pPano.x)));
              float twinkle = 0.62 + 0.38 * sin(uTime * 4.2 + paneU * 48.0 + paneV * 32.0);
              alpha *= vcMask * twinkle;
              if (alpha < 0.015) discard;
              col = mix(col, vec3(1.0, 0.86, 0.54), 0.32);
            } else if (vKind > 40.5 && vKind < 41.5) {
              // Luminous champagne-gold chandelier bokeh & fine dust motes (warm lift -> zero murky grey blobs!)
              float luma = dot(tex.rgb, vec3(0.299, 0.587, 0.114));
              col = mix(vec3(0.95, 0.76, 0.38), vec3(1.18, 1.02, 0.68), smoothstep(0.25, 0.85, luma));
              alpha *= smoothstep(0.18, 0.65, luma) * 0.72;
              if (alpha < 0.015) discard;
            } else if (vKind > 41.5) {
              // Tabletop crystal votive candle flame: luminous golden-amber teardrop core
              col = mix(col * vec3(1.55, 1.12, 0.58), vec3(1.0, 0.88, 0.46), 0.38);
            }
          }

          gl_FragColor = vec4(col, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });

    this.livingMesh = new THREE.Mesh(this.kitchenLivingGeom, this.livingMat);
    this.livingMesh.name = 'IndoorLivingElements';
    this.livingMesh.castShadow = false;
    this.livingMesh.receiveShadow = false;
    this.livingMesh.frustumCulled = false;
    this.livingMesh.renderOrder = 2;
    this.root.add(this.livingMesh);
  }

  private disposeActiveTextures(): void {
    this.vistaTexUniform.value = this.vistaFallbackTex;
    this.atlasTexUniform.value = this.atlasFallbackTex;
    if (this.activeVistaTex) {
      this.activeVistaTex.dispose();
      this.activeVistaTex = null;
    }
    if (this.activeAtlasTex) {
      this.activeAtlasTex.dispose();
      this.activeAtlasTex = null;
    }
  }

  private hydrateImageOfflineSafe(url: string): Promise<HTMLImageElement | null> {
    const cached = this.imageCache.get(url);
    if (cached && cached.complete && cached.naturalWidth > 0) {
      return Promise.resolve(cached);
    }
    return loadOfflineSafeHtmlImage(url).then((img) => {
      if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
        this.imageCache.set(url, img);
        return img;
      }
      return null;
    });
  }

  /**
   * Synchronously deactivates the indoor living world and disposes active GPU textures (0 microtask yield, 0 GPU texture leaks).
   */
  public deactivate(): void {
    this.loadSeq += 1;
    this.activeWorldId = null;
    this.livingReady = false;
    this.modeUniform.value = 0;
    this.root.visible = false;
    this.disposeActiveTextures();
  }

  private activateWorldImmediate(worldId: IndoorLivingWorldId, seq: number): boolean {
    const cfg = INDOOR_WORLD_CONFIGS[worldId];
    this.disposeActiveTextures();
    this.activeWorldId = worldId;
    this.livingReady = true;
    this.modeUniform.value = cfg.modeIndex;

    // Tint 2x2 fallback to venue-matched warm/aquatic tone during brief async decode
    const fb = this.vistaFallbackTex.image.data as Uint8Array;
    for (let i = 0; i < 4; i += 1) {
      fb[i * 4] = cfg.fallbackRgb[0];
      fb[i * 4 + 1] = cfg.fallbackRgb[1];
      fb[i * 4 + 2] = cfg.fallbackRgb[2];
      fb[i * 4 + 3] = 255;
    }
    this.vistaFallbackTex.needsUpdate = true;

    const targetGeom =
      worldId === 'kitchen_morning'
        ? this.kitchenLivingGeom
        : worldId === 'aquarium_slate'
          ? this.aquariumLivingGeom
          : worldId === 'conservatory_hearth'
            ? this.conservatoryLivingGeom
            : worldId === 'pullman_express'
              ? this.pullmanLivingGeom
              : this.velvetLivingGeom;
    if (this.livingMesh.geometry !== targetGeom) {
      this.livingMesh.geometry = targetGeom;
    }
    this.root.visible = true;

    // Hydrate vista & atlas textures (synchronously from RAM cache if already visited, else async offline-safe!)
    const cachedVistaImg = this.imageCache.get(cfg.vistaUrl);
    const cachedAtlasImg = this.imageCache.get(cfg.atlasUrl);
    if (cachedVistaImg && cachedVistaImg.complete && cachedVistaImg.naturalWidth > 0) {
      const tex = buildTextureFromImage(cachedVistaImg, this.maxAnisotropy, 1024);
      this.activeVistaTex = tex;
      this.vistaTexUniform.value = tex;
    } else {
      void this.hydrateImageOfflineSafe(cfg.vistaUrl).then((img) => {
        if (!img || this.disposed || this.loadSeq !== seq || this.activeWorldId !== worldId) return;
        const tex = buildTextureFromImage(img, this.maxAnisotropy, 1024);
        if (this.activeVistaTex) this.activeVistaTex.dispose();
        this.activeVistaTex = tex;
        this.vistaTexUniform.value = tex;
      });
    }

    if (cachedAtlasImg && cachedAtlasImg.complete && cachedAtlasImg.naturalWidth > 0) {
      const tex = buildTextureFromImage(cachedAtlasImg, this.maxAnisotropy, 1024);
      this.activeAtlasTex = tex;
      this.atlasTexUniform.value = tex;
    } else {
      void this.hydrateImageOfflineSafe(cfg.atlasUrl).then((img) => {
        if (!img || this.disposed || this.loadSeq !== seq || this.activeWorldId !== worldId) return;
        const tex = buildTextureFromImage(img, this.maxAnisotropy, 1024);
        if (this.activeAtlasTex) this.activeAtlasTex.dispose();
        this.activeAtlasTex = tex;
        this.atlasTexUniform.value = tex;
      });
    }

    return true;
  }

  /**
   * Synchronously activates when online or already in RAM cache; returns `null` only if cold-offline
   * and an async CacheStorage lookup is needed before deciding between living world vs fallback.
   */
  public tryActivateWorldSync(worldId: IndoorLivingWorldId): boolean | null {
    if (this.disposed) return false;
    if (this.activeWorldId === worldId && this.livingReady && this.root.visible) {
      return true;
    }
    const cfg = INDOOR_WORLD_CONFIGS[worldId];
    if (isNavigatorOffline()) {
      const hasRam = this.imageCache.has(cfg.vistaUrl) && this.imageCache.has(cfg.atlasUrl);
      if (!hasRam) return null;
    }
    const seq = ++this.loadSeq;
    return this.activateWorldImmediate(worldId, seq);
  }

  /**
   * Activates an indoor living world (`kitchen_morning` or `aquarium_slate`), or deactivates & disposes
   * active GPU textures cleanly when switching away (`worldId = null`), guaranteeing 0 GPU texture leaks!
   * Returns `true` if the living world is active (online or cached in CacheStorage/RAM), or `false` if
   * cold-offline & uncached so WorldTableStageController can fall back cleanly without firing network errors.
   */
  public async activateWorld(worldId: IndoorLivingWorldId | null): Promise<boolean> {
    if (this.disposed) return false;

    if (!worldId) {
      this.deactivate();
      return false;
    }

    const syncRes = this.tryActivateWorldSync(worldId);
    if (syncRes !== null) return syncRes;

    const seq = ++this.loadSeq;
    const cfg = INDOOR_WORLD_CONFIGS[worldId];

    // Cold-offline guard: verify vista exists first (1 single CacheStorage lookup on cold-offline miss!),
    // then verify atlas and pre-decode cached Blob URLs into imageCache so warm-offline reload mounts real Ultra-HD art on frame 1!
    const cachedVista = await lookupCachedAssetUrl(cfg.vistaUrl);
    if (this.disposed || this.loadSeq !== seq) return false;
    if (!cachedVista) {
      this.deactivate();
      return false;
    }
    const cachedAtlas = await lookupCachedAssetUrl(cfg.atlasUrl);
    if (this.disposed || this.loadSeq !== seq) return false;
    if (!cachedAtlas) {
      this.deactivate();
      return false;
    }

    await Promise.all([
      this.hydrateImageOfflineSafe(cfg.vistaUrl),
      this.hydrateImageOfflineSafe(cfg.atlasUrl),
    ]);
    if (this.disposed || this.loadSeq !== seq) return false;

    return this.activateWorldImmediate(worldId, seq);
  }

  public isActiveFor(worldId: CanonicalWorldId | null): boolean {
    return Boolean(worldId && this.activeWorldId === worldId && this.livingReady && this.root.visible);
  }

  public setAtmosphereMood(mood: ResolvedAtmosphereMood): void {
    this.moodAUniform.value.set(
      mood.hearthFlare,
      mood.rainIntensity,
      mood.causticPulse,
      mood.sunbeamWarmth,
    );
    this.moodBUniform.value.set(mood.spotlightFocus, mood.tensionVignette);
  }

  public update(elapsedSec: number): void {
    this.timeUniform.value = elapsedSec;
    if (this.activeWorldId === 'aquarium_slate') {
      const t = elapsedSec;
      // Serene figure-8 pelagic glide across all 3 arched glass bays (~28s smooth cycle!)
      const mantaX = Math.sin(t * 0.22 + 0.35) * 1.72;
      const mantaVx = Math.cos(t * 0.22 + 0.35) * 1.72 * 0.22;
      const mantaY = AQUARIUM_Y_BOT + 0.60 * VISTA_Y_SPAN + Math.sin(t * 0.44 + 0.8) * 0.085;
      const cx = Math.max(-12.0, Math.min(12.0, mantaX));
      const mantaZ = CYCLO_CENTER_Z - Math.sqrt(CYCLO_RADIUS * CYCLO_RADIUS - cx * cx) + 0.24;
      this.mantaPosUniform.value.set(mantaX, mantaY, mantaZ);
      this.mantaFacingUniform.value = mantaVx >= 0 ? 1.0 : -1.0;
    }
  }

  public getAnimatedUniformTime(): number {
    return this.timeUniform.value;
  }

  public getStats(): IndoorLivingWorldStats {
    const triCount = (g: THREE.BufferGeometry): number =>
      Math.round((g.index ? g.index.count : g.getAttribute('position').count) / 3);
    return {
      worldId: this.activeWorldId,
      panoramaTris: triCount(this.panoramaGeom),
      atmosphereTris: triCount(this.atmosphereGeom),
      livingTris: triCount(this.livingMesh.geometry),
      drawCalls: this.root.visible ? 3 : 0,
    };
  }

  public dispose(): void {
    this.disposed = true;
    this.loadSeq += 1;
    this.disposeActiveTextures();
    this.vistaFallbackTex.dispose();
    this.atlasFallbackTex.dispose();
    this.imageCache.clear();
    this.panoramaGeom.dispose();
    this.panoramaMat.dispose();
    this.atmosphereGeom.dispose();
    this.atmosphereMat.dispose();
    this.kitchenLivingGeom.dispose();
    this.aquariumLivingGeom.dispose();
    this.conservatoryLivingGeom.dispose();
    this.pullmanLivingGeom.dispose();
    this.velvetLivingGeom.dispose();
    this.livingMat.dispose();
    this.root.removeFromParent();
  }
}
