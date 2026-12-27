import * as THREE from 'three';
import type { CanonicalWorldId } from '../../core/types';
import type { ResolvedAtmosphereMood } from '../DirectorVisualContract';
import {
  isNavigatorOffline,
  loadOfflineSafeHtmlImage,
  lookupCachedAssetUrl,
} from '../../pwa/offlineImages';
import { withAssetVersion } from '../assetVersion';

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
  /** Optional Stage 3 Portrait-first (`412x915`–`448x998 @ 3x DPR`) architectural room plate (0px side-crop!). */
  portraitVistaUrl?: string;
  atlasUrl: string;
  alpineParallaxUrl?: string;
  flankLeftUrl?: string;
  flankRightUrl?: string;
  fallbackRgb: [number, number, number];
}

const INDOOR_WORLD_CONFIGS: Readonly<Record<IndoorLivingWorldId, IndoorWorldConfig>> = {
  kitchen_morning: {
    id: 'kitchen_morning',
    modeIndex: 1,
    vistaUrl: './art/worlds_v2/kitchen_morning/vista_full.webp',
    portraitVistaUrl: './art/worlds_v2/kitchen_morning/vista_portrait.webp',
    atlasUrl: './art/worlds_v2/kitchen_morning/living_atlas.webp',
    flankLeftUrl: './art/worlds_v2/kitchen_morning/flank_left.webp',
    flankRightUrl: './art/worlds_v2/kitchen_morning/flank_right.webp',
    fallbackRgb: [198, 178, 146],
  },
  aquarium_slate: {
    id: 'aquarium_slate',
    modeIndex: 2,
    vistaUrl: './art/worlds_v2/aquarium_slate/vista_full.webp',
    portraitVistaUrl: './art/worlds_v2/aquarium_slate/vista_portrait.webp',
    atlasUrl: './art/worlds_v2/aquarium_slate/living_atlas.webp',
    flankLeftUrl: './art/worlds_v2/aquarium_slate/flank_left.webp',
    flankRightUrl: './art/worlds_v2/aquarium_slate/flank_right.webp',
    fallbackRgb: [22, 82, 102],
  },
  conservatory_hearth: {
    id: 'conservatory_hearth',
    modeIndex: 3,
    vistaUrl: './art/worlds_v2/conservatory_hearth/vista_full.webp',
    portraitVistaUrl: './art/worlds_v2/conservatory_hearth/vista_portrait.webp',
    atlasUrl: './art/worlds_v2/conservatory_hearth/living_atlas.webp',
    flankLeftUrl: './art/worlds_v2/conservatory_hearth/flank_left.webp',
    flankRightUrl: './art/worlds_v2/conservatory_hearth/flank_right.webp',
    fallbackRgb: [132, 92, 58],
  },
  pullman_express: {
    id: 'pullman_express',
    modeIndex: 4,
    vistaUrl: './art/worlds_v2/pullman_express/vista_full.webp',
    portraitVistaUrl: './art/worlds_v2/pullman_express/vista_portrait.webp',
    atlasUrl: './art/worlds_v2/pullman_express/living_atlas.webp',
    alpineParallaxUrl: './art/worlds_v2/pullman_express/alpine_parallax.webp',
    flankLeftUrl: './art/worlds_v2/pullman_express/flank_left.webp',
    flankRightUrl: './art/worlds_v2/pullman_express/flank_right.webp',
    fallbackRgb: [38, 42, 56],
  },
  velvet_club: {
    id: 'velvet_club',
    modeIndex: 5,
    vistaUrl: './art/worlds_v2/velvet_club/vista_full.webp',
    portraitVistaUrl: './art/worlds_v2/velvet_club/vista_portrait.webp',
    atlasUrl: './art/worlds_v2/velvet_club/living_atlas.webp',
    flankLeftUrl: './art/worlds_v2/velvet_club/flank_left.webp',
    flankRightUrl: './art/worlds_v2/velvet_club/flank_right.webp',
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
};

const CONSERVATORY_UV = {
  flame_a: [0.125977, 0.558594, 0.387695, 0.949219] as const,
  flame_b: [0.612305, 0.554688, 0.90625, 0.957031] as const,
  fern_canopy: [0.014, 0.071289, 0.398, 0.439453] as const,
  petals: [0.611328, 0.091797, 0.876953, 0.415039] as const,
};

const PULLMAN_UV = {
  steam_plume: [0.521484, 0.645508, 0.942383, 0.84375] as const,
};

const VELVET_UV = {
  flame_a: [0.123047, 0.607422, 0.375, 0.876953] as const,
  flame_b: [0.62207, 0.604492, 0.875977, 0.900391] as const,
};

// Shared cyclorama coordinates: radius 15.0m centered at z = 12.45m -> front apex z = -2.55m
// Stays cleanly 80..99cm behind the 3D dado rail / gallery curb across the entire +-2.85m floor & +-0.52 rad orbits!
const CYCLO_RADIUS = 15.0;
const CYCLO_CENTER_Z = 12.45;
const VISTA_HALF_X = 2.42;
const VISTA_SPAN_X = VISTA_HALF_X * 2.0; // 4.84m
const AQUARIUM_Y_BOT = -0.76;
const AQUARIUM_Y_SPAN = 1.48;
const AQUARIUM_U_CENTER = 0.538;
const AQUARIUM_U_SPAN_X = 2.76;
const AQUARIUM_ROOT_Z_SHIFT = 0.96;
const CONSERVATORY_Y_BOT = -1.32;
const PULLMAN_Y_BOT = -1.24;
const VISTA_Y_SPAN = 1.88;
const CONSERVATORY_Y_SPAN = 2.30;
const PULLMAN_Y_SPAN = 2.20;

function vistaUvToWorld(
  u: number,
  v: number,
  zFrontOffset = 0.22,
  yBot = AQUARIUM_Y_BOT,
  ySpan = VISTA_Y_SPAN,
): [number, number, number] {
  const x = (u - 0.5) * VISTA_SPAN_X;
  const y = yBot + v * ySpan;
  // Stage 13 [BUG-TESTER-47]: True flat architectural back wall across |x| <= 3.60m (zero banana-curved horizontal shelves/cornices!)
  const flatHalfSpan = 3.60;
  const excessX = Math.max(0, Math.abs(x) - flatHalfSpan);
  const clampedExcess = Math.min(CYCLO_RADIUS * 0.80, excessX);
  const z =
    CYCLO_CENTER_Z -
    Math.sqrt(CYCLO_RADIUS * CYCLO_RADIUS - clampedExcess * clampedExcess) +
    zFrontOffset;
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
  // Stage 3 Modern High-DPI Phone Law: NEVER downsample HD venue vistas on 3x DPR flagships (e.g. Pixel 11 Pro XL 448x998 @ 3x = 1344px)!
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  return Math.min(window.innerWidth || 1280, window.innerHeight || 800) * dpr < 900;
}

function buildTextureFromImage(
  img: HTMLImageElement,
  maxAnisotropy: number,
  mobileMaxDim?: number,
  repeatS = false,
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
  // Stage 4 C6 [BUG-S4-C5-01]: True periodic RepeatWrapping on seamless alpine_parallax.webp (kills right-window butterfly mirror peak!)
  tex.wrapS = repeatS ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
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
  segsX = 40,
  segsY = 18,
  yBot = -5.50,
  yTop = 6.20,
  maxAng = 0.78,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  // Stage 13 [BUG-TESTER-47]: Flat primary back wall across |x| <= 3.60m so horizontal wainscoting, bookshelves,
  // window cornices, and mullions render dead-straight (gently curving ONLY on extreme >3.60m peripheral wings!).
  const flatHalfSpan = 3.60;
  const totalHalfSpan = Math.sin(maxAng) * radius;

  for (let iy = 0; iy <= segsY; iy += 1) {
    const ty = iy / segsY;
    const y = yBot + (yTop - yBot) * ty;
    for (let ix = 0; ix <= segsX; ix += 1) {
      const tx = ix / segsX;
      const x = (tx * 2 - 1) * totalHalfSpan;
      const excessX = Math.max(0, Math.abs(x) - flatHalfSpan);
      const clampedExcess = Math.min(radius * 0.85, excessX);
      const z = CYCLO_CENTER_Z - Math.sqrt(radius * radius - clampedExcess * clampedExcess);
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

  // Stage 3 Max-Push C6: New centered-window Kitchen plates (vista_portrait & vista_full) already feature crisp painted
  // red-and-cream gingham curtains & matched beadboard — suppress legacy left-corner white lace curtains (propKind 0)
  // & off-register wall kettle steam (propKind 1) so ZERO white lace or steam puffs float over oak shelves/floorboards!

  // 3. Portrait-safe curling backlit morning coffee steam rising out of the right ceramic mug (+0.258, 0.068, -0.286) (+0 draw calls!)
  const mugX = 0.258;
  const mugY = 0.068;
  const mugZ = -0.286;
  for (let i = 0; i < 2; i += 1) {
    const sw = 0.052 + i * 0.010;
    const sh = 0.135 + i * 0.020;
    appendSubdividedPatch(b, {
      x0: mugX - sw * 0.5,
      x1: mugX + sw * 0.5,
      y0: mugY,
      y1: mugY + sh,
      zOffset: mugZ,
      followCyclo: false,
      cols: 3,
      rows: 5,
      uvRect: KITCHEN_UV.steam,
      propKind: 34,
      params: [mugX, mugY, mugZ, i * 0.5],
      flipU: i === 1,
      rotY: i === 0 ? 0.18 : 1.75,
    });
  }

  // 4. Stage 11 Producer P0 ("why do we have floating dots everywhere"): Purged ALL mid-air circular kitchenMotes!
  const kitchenMotes: Array<[number, number, number, number]> = [];
  for (const [mx, my, mz, mph] of kitchenMotes) {
    const r = 0.0075;
    appendSubdividedPatch(b, {
      x0: mx - r,
      x1: mx + r,
      y0: my - r,
      y1: my + r,
      zOffset: mz,
      followCyclo: false,
      cols: 1,
      rows: 1,
      uvRect: KITCHEN_UV.steam,
      propKind: 35,
      params: [mx, my, mz, mph],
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
function aquariumVistaUvToWorld(
  u: number,
  v: number,
  zFrontOffset = 0.16,
): [number, number, number] {
  const x = (u - AQUARIUM_U_CENTER) * AQUARIUM_U_SPAN_X;
  const y = AQUARIUM_Y_BOT + v * AQUARIUM_Y_SPAN;
  const clampedX = Math.max(-CYCLO_RADIUS * 0.82, Math.min(CYCLO_RADIUS * 0.82, x));
  const z = CYCLO_CENTER_Z - Math.sqrt(CYCLO_RADIUS * CYCLO_RADIUS - clampedX * clampedX) + zFrontOffset;
  return [x, y, z];
}

function createAquariumLivingGeometry(): THREE.BufferGeometry {
  const b = createBuilder();

  // 1. (Kelp billboard cutouts removed: prevented green cutout blobs hovering across the front Aquarium balcony railing
  //    and stretched vertical green streaks behind East-seat Cleo close-ups. Pelagic Manta Ray, Moon Jellyfish,
  //    reef fish schools & rising micro-bubbles remain 100% active behind the Art-Deco tank glass!)

  // 2. Two translucent pulsing Moon Jellyfish framed cleanly per North Star 02b:
  //    jellies[0] floats beside Gus's viewer-left ear inside the sunlit main bay; jellies[1] in the right arched bay!
  const jellies: Array<{ u: number; v: number; w: number; phase: number; zOff: number }> = [
    { u: 0.435, v: 0.545, w: 0.23, phase: 0.6, zOff: 0.16 },
    { u: 0.822, v: 0.575, w: 0.18, phase: 3.5, zOff: 0.16 },
  ];
  for (const j of jellies) {
    const h = j.w / 0.737;
    const [jx, jy, jz] = aquariumVistaUvToWorld(j.u, j.v, j.zOff);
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
    const w = 0.28;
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
      params: [1.0, AQUARIUM_Y_BOT + 0.54 * AQUARIUM_Y_SPAN, 0.20, 0.62],
      flipU: true,
    });
  }

  // 4. Graceful gliding Ocean Manta Ray sweeping across the upper-mid sunlit pelagic tank span!
  {
    const w = 0.52;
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
      params: [0.0, AQUARIUM_Y_BOT + 0.62 * AQUARIUM_Y_SPAN, 0.0, 1.0],
    });
  }

  // 5. Foreground left-to-right school of 5 golden-amber & turquoise reef fish cruising mid-water!
  {
    const w = 0.36;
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
      params: [0.0, AQUARIUM_Y_BOT + 0.44 * AQUARIUM_Y_SPAN, 0.28, 0.24],
    });
  }

  // 6. Stage 11 Producer P0 ("why do we have floating dots everywhere"): Purged ALL floating aqBubbles plankton dots!
  const aqBubbles: Array<[number, number, number, number]> = [];
  for (const [bx, by, bz, bph] of aqBubbles) {
    const r = 0.011;
    appendSubdividedPatch(b, {
      x0: bx - r,
      x1: bx + r,
      y0: by - r,
      y1: by + r,
      zOffset: bz,
      followCyclo: false,
      cols: 1,
      rows: 1,
      uvRect: AQUARIUM_UV.jellyfish,
      propKind: 14,
      params: [bx, by, bz, bph],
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

  // 1. Cross-fading leaping hearth flames pinned FLUSH (zOffset = 0.04..0.05m) STRICTLY ABOVE the -0.74m floor
  //    inside the Wide limestone firebox (u=0.125..0.245, y >= -0.70m -> ZERO flames burning on the wooden floor!).
  //    Portrait mode (`uPortraitVista > 0.5`) suppresses these Wide-mapped quads in the vertex shader since the
  //    Conservatory panorama shader already animates live crackling firelight directly inside Portrait's firebox!
  const [fx0, rawFy0] = vistaUvToWorld(0.125, 0.068, 0.04, CONSERVATORY_Y_BOT, CONSERVATORY_Y_SPAN);
  const [fx1, rawFy1] = vistaUvToWorld(0.245, 0.272, 0.04, CONSERVATORY_Y_BOT, CONSERVATORY_Y_SPAN);
  const fy0 = Math.max(-0.70, rawFy0);
  const fy1 = Math.max(fy0 + 0.14, rawFy1);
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

  // 2. Wind-swaying sunlit Boston fern & parlor palm fronds anchored FLUSH off the right glasshouse arch border (u1 > 1.0 so clipped sprite left edge NEVER floats mid-air!)
  const ferns: Array<{ u0: number; u1: number; v0: number; v1: number; phase: number; dir: number; flip?: boolean }> = [
    // Tucked strictly into the far upper-right glasshouse corner so ZERO fern fronds ever sprout out of North/East rivals' heads!
    { u0: 0.895, u1: 1.015, v0: 0.78, v1: 0.985, phase: 0.4, dir: -0.95, flip: true },
    { u0: 0.925, u1: 1.018, v0: 0.68, v1: 0.895, phase: 2.3, dir: -0.82, flip: true },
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

  // 3. Conservatory glasshouse stays clean & sunlit (removed snowing pink rose petal stickers; warm hearth + garden shafts carry atmosphere!)

  // 4. Living tabletop brass hurricane lantern wick flame at Portrait-safe RIGHT corner (+0.278, 0.052, -0.264)
  // Positioned flush atop the WarmBeeswax pillar top (y = 0.052m) cleanly inside the crystal chimney (y = 0.016..0.090m)!
  const lx = 0.278;
  const ly = 0.0515;
  const lz = -0.264;
  for (let qi = 0; qi < 2; qi += 1) {
    appendSubdividedPatch(b, {
      x0: lx - 0.028,
      x1: lx + 0.028,
      y0: ly,
      y1: ly + 0.052,
      zOffset: lz,
      followCyclo: false,
      cols: 2,
      rows: 3,
      uvRect: qi === 0 ? CONSERVATORY_UV.flame_a : CONSERVATORY_UV.flame_b,
      propKind: 23,
      params: [lx, ly, lz, qi * 1.57],
      rotY: qi === 0 ? 0.22 : 1.79,
    });
  }

  // 5. Stage 11 Producer P0 ("why do we have floating dots everywhere"): Purged ALL floating conservMotes dots!
  const conservMotes: Array<[number, number, number, number]> = [];
  for (const [mx, my, mz, mph] of conservMotes) {
    const r = 0.0082;
    appendSubdividedPatch(b, {
      x0: mx - r,
      x1: mx + r,
      y0: my - r,
      y1: my + r,
      zOffset: mz,
      followCyclo: false,
      cols: 1,
      rows: 1,
      uvRect: CONSERVATORY_UV.flame_a,
      propKind: 35,
      params: [mx, my, mz, mph],
    });
  }

  return finalizeLivingGeometry(b);
}

/**
 * Single-draw-call merged living elements geometry for Rainy Orient Express Pullman:
 *  - propKind 33: Subtle feathered moonlit silver locomotive steam/mist wisps drifting across upper glass panes
 * ZERO AI lantern, pine-sticker, house-bokeh, or floating polka-dot sprites — live Pullman motion lives
 * physically in the passing railway-signal light sweep across the cabin, rain rivulets & tabletop!
 */
function createPullmanLivingGeometry(): THREE.BufferGeometry {
  const b = createBuilder();

  // Subtle moonlit silver-blue locomotive steam/mist wisps drifting cleanly across upper window glass!
  for (let i = 0; i < 2; i += 1) {
    const w = 1.12 + i * 0.14;
    const h = 0.30 + i * 0.04;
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
      params: [PULLMAN_Y_BOT + (0.62 + i * 0.055) * PULLMAN_Y_SPAN, 0.18 + i * 0.03, i * 0.48, 0.08],
      flipU: i === 1,
    });
  }

  // Portrait-safe curling translucent Russian tea steam wisps clamped strictly left above teacup (x = -0.34 < -0.25, zero drift over Cleo/Gus head!)
  const teaX = -0.34;
  const teaY = 0.078;
  const teaZ = -0.282;
  for (let i = 0; i < 2; i += 1) {
    const sw = 0.058 + i * 0.012;
    const sh = 0.145 + i * 0.022;
    appendSubdividedPatch(b, {
      x0: teaX - sw * 0.5,
      x1: teaX + sw * 0.5,
      y0: teaY,
      y1: teaY + sh,
      zOffset: teaZ,
      followCyclo: false,
      cols: 3,
      rows: 5,
      uvRect: PULLMAN_UV.steam_plume,
      propKind: 34,
      params: [teaX, teaY, teaZ, i * 0.5],
      flipU: i === 1,
      rotY: i === 0 ? 0.18 : 1.75,
    });
  }

  // Stage 11 Producer P0 ("why do we have floating dots everywhere"): Purged ALL floating Pullman lampMotes dots!
  const lampMotes: Array<[number, number, number, number]> = [];
  for (const [mx, my, mz, mph] of lampMotes) {
    const r = 0.0085;
    appendSubdividedPatch(b, {
      x0: mx - r,
      x1: mx + r,
      y0: my - r,
      y1: my + r,
      zOffset: mz,
      followCyclo: false,
      cols: 1,
      rows: 1,
      uvRect: PULLMAN_UV.steam_plume,
      propKind: 35,
      params: [mx, my, mz, mph],
    });
  }

  return finalizeLivingGeometry(b);
}

/**
 * Single-draw-call merged living elements geometry for Midnight Jazz & Velvet Parlor:
 *  - propKind 42: Living cross-fading flickering tabletop crystal votive candle flame at Portrait-safe right corner (+0.258, 0.056, -0.254)
 *  (Deleted stamped harbor_glints patches & floating bokeh_motes blobs for clean cinema realism!)
 */
function createVelvetClubLivingGeometry(): THREE.BufferGeometry {
  const b = createBuilder();

  // Living cross-fading flickering tabletop crystal votive candle-lamp flame at Portrait-safe RIGHT corner (+0.218, 0.056, -0.202)
  const vx = 0.218;
  const vy = 0.056;
  const vz = -0.202;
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

  // Stage 11 Producer P0 ("why do we have floating dots everywhere"): Purged ALL floating Velvet candle velvetMotes dots!
  const velvetMotes: Array<[number, number, number, number]> = [];
  for (const [mx, my, mz, mph] of velvetMotes) {
    const r = 0.0082;
    appendSubdividedPatch(b, {
      x0: mx - r,
      x1: mx + r,
      y0: my - r,
      y1: my + r,
      zOffset: mz,
      followCyclo: false,
      cols: 1,
      rows: 1,
      uvRect: VELVET_UV.flame_a,
      propKind: 35,
      params: [mx, my, mz, mph],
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
  private readonly lensBlurUniform = { value: 0.0 };
  private readonly clutchLevelUniform = { value: 0.0 };
  private readonly victorySpectacleUniform = { value: new THREE.Vector4(0, 0, 0, 0) };
  private readonly studioMonitorBackdropUniform = { value: 0.0 };
  private readonly monitorBackdropShiftUniform = { value: 0.0 };
  private readonly portraitVistaUniform = { value: 0.0 };

  private readonly vistaFallbackTex: THREE.DataTexture;
  private readonly atlasFallbackTex: THREE.DataTexture;
  private activeVistaTex: THREE.Texture | null = null;
  private activeAtlasTex: THREE.Texture | null = null;
  private activePullmanAlpineTex: THREE.Texture | null = null;
  private activeFlankLeftTex: THREE.Texture | null = null;
  private activeFlankRightTex: THREE.Texture | null = null;
  private readonly vistaTexUniform: { value: THREE.Texture };
  private readonly atlasTexUniform: { value: THREE.Texture };
  private readonly pullmanAlpineTexUniform: { value: THREE.Texture };
  private readonly pullmanAlpineReadyUniform = { value: 0.0 };
  private readonly flankLeftTexUniform: { value: THREE.Texture };
  private readonly flankRightTexUniform: { value: THREE.Texture };
  private readonly flankLeftReadyUniform = { value: 0.0 };
  private readonly flankRightReadyUniform = { value: 0.0 };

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
    this.pullmanAlpineTexUniform = { value: this.vistaFallbackTex };
    this.flankLeftTexUniform = { value: this.vistaFallbackTex };
    this.flankRightTexUniform = { value: this.vistaFallbackTex };

    // 1. Horizon-True Curved Architectural Panorama (renderOrder = 0, 1 draw call)
    this.panoramaGeom = createIndoorPanoramaGeometry(CYCLO_RADIUS, 40, 18, -5.50, 6.20, 0.78);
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
      shader.uniforms.uPullmanAlpineMap = this.pullmanAlpineTexUniform;
      shader.uniforms.uPullmanAlpineReady = this.pullmanAlpineReadyUniform;
      shader.uniforms.uMoodA = this.moodAUniform;
      shader.uniforms.uMoodB = this.moodBUniform;
      shader.uniforms.uLensBlur = this.lensBlurUniform;
      shader.uniforms.uClutchLevel = this.clutchLevelUniform;
      shader.uniforms.uVictorySpectacle = this.victorySpectacleUniform;
      shader.uniforms.uStudioMonitorBackdrop = this.studioMonitorBackdropUniform;
      shader.uniforms.uMonitorBackdropShift = this.monitorBackdropShiftUniform;
      shader.uniforms.uPortraitVista = this.portraitVistaUniform;
      shader.uniforms.uFlankLeftMap = this.flankLeftTexUniform;
      shader.uniforms.uFlankRightMap = this.flankRightTexUniform;
      shader.uniforms.uFlankLeftReady = this.flankLeftReadyUniform;
      shader.uniforms.uFlankRightReady = this.flankRightReadyUniform;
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
           uniform sampler2D uPullmanAlpineMap;
           uniform float uPullmanAlpineReady;
           uniform vec4 uMoodA;
           uniform vec2 uMoodB;
           uniform float uLensBlur;
           uniform float uClutchLevel;
           uniform vec4 uVictorySpectacle;
           uniform float uStudioMonitorBackdrop;
           uniform float uMonitorBackdropShift;
           uniform float uPortraitVista;
           uniform sampler2D uFlankLeftMap;
           uniform sampler2D uFlankRightMap;
           uniform float uFlankLeftReady;
           uniform float uFlankRightReady;
           varying vec3 vIndoorWorld;

           float indPullmanRoundBox(vec2 p, vec2 b, float r) {
             vec2 q = abs(p) - b + vec2(r);
             return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
           }
           float indPullmanWindowMask(float u, float v) {
             // Stage 13 [BUG-TESTER-18]: Overscan alpine window mask cleanly to outer brass mullions (Left u=[0.340..0.582], Right u=[0.658..0.902]) -> ZERO vertical double-horizon glass cutoff!
             float dML = indPullmanRoundBox((vec2(u, v) - vec2(0.461, 0.483)) * vec2(1.0, 0.5625), vec2(0.121, 0.113), 0.020);
             float curtainL = smoothstep(mix(0.338, 0.362, smoothstep(0.32, 0.68, v)), mix(0.346, 0.370, smoothstep(0.32, 0.68, v)), u);
             float paneML = (1.0 - smoothstep(-0.003, 0.003, dML)) * curtainL;

             float dMR = indPullmanRoundBox((vec2(u, v) - vec2(0.780, 0.483)) * vec2(1.0, 0.5625), vec2(0.122, 0.113), 0.020);
             float curtainR = 1.0 - smoothstep(mix(0.898, 0.884, smoothstep(0.38, 0.68, v)), mix(0.905, 0.892, smoothstep(0.38, 0.68, v)), u);
             float paneMR = (1.0 - smoothstep(-0.003, 0.003, dMR)) * curtainR;
             return clamp(max(paneML, paneMR), 0.0, 1.0);
           }
           float indPullmanPortWindowMask(float u, float v) {
             // Stage 13 [BUG-TESTER-18]: Overscan Portrait Pullman alpine mask cleanly to outer brass mullions -> ZERO vertical glass cutoff!
             float dPL = indPullmanRoundBox((vec2(u, v) - vec2(0.360, 0.525)) * vec2(0.75, 1.0), vec2(0.140, 0.229), 0.034);
             float drapeL = smoothstep(mix(0.174, 0.284, smoothstep(0.30, 0.75, v)), mix(0.184, 0.294, smoothstep(0.30, 0.75, v)), u);
             float panePL = (1.0 - smoothstep(-0.003, 0.004, dPL)) * drapeL;

             float dPR = indPullmanRoundBox((vec2(u, v) - vec2(0.870, 0.525)) * vec2(0.75, 1.0), vec2(0.108, 0.229), 0.034);
             float panePR = 1.0 - smoothstep(-0.003, 0.004, dPR);
             return clamp(max(panePL, panePR), 0.0, 1.0);
           }
           float indVelvetArchBay(float u, float v, float cx, float hw) {
             float rectMask = (1.0 - smoothstep(hw - 0.005, hw + 0.004, abs(u - cx)))
                            * smoothstep(0.200, 0.214, v) * (1.0 - smoothstep(0.655, 0.670, v));
             vec2 ad = vec2((u - cx) / hw, (v - 0.655) / 0.118);
             float archMask = (1.0 - smoothstep(0.95, 1.03, length(ad))) * smoothstep(0.645, 0.665, v);
             return clamp(max(rectMask, archMask), 0.0, 1.0);
           }
           float indVelvetWindowMask(float u, float v) {
             // Matches Stage 4 UHD 1920s Manhattan Art-Deco parlor twin arched windows (Wide cx=0.392 / 0.608)
             float curL = smoothstep(0.312, 0.322, u);
             float curR = 1.0 - smoothstep(0.678, 0.688, u);
             float bL = indVelvetArchBay(u, v, 0.392, 0.077) * curL;
             float bR = indVelvetArchBay(u, v, 0.608, 0.077) * curR;
             return clamp(max(bL, bR), 0.0, 1.0);
           }`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           // Monotonic soft-knee horizontal mapping: 1:1 undistorted across center span, smooth edge compression on +-0.52 rad orbits!
           float isAqMode = step(abs(uIndoorMode - 2.0), 0.4);
           float isKitchenMode = step(abs(uIndoorMode - 1.0), 0.4);
           float isPortVista = step(0.5, uPortraitVista);
           float isPullmanPort = step(abs(uIndoorMode - 4.0), 0.4) * isPortVista;
           // Stage 9 CRITIC-GFX-03 + Stage 11 (step_90 / step_218 915x412 3-Up/2-Up monitor horizontal smear KILLER):
           // Damp horizontal shift on Portrait Pullman (0.42x) AND Wide Landscape Studio Monitors (0.34x), widen isotropic uSpanX,
           // and use seamless mirrored-repeat wrap inside wide monitors so outer 15% edges NEVER clamp-smear horizontally!
           float isWideMon = step(0.5, uStudioMonitorBackdrop) * (1.0 - isPortVista);
           // Stage 13 [U1-GFX-07B / BUG-TESTER-16 / BUG-TESTER-24]: Extend seamless wide vista_full.webp across ALL 5 indoor rooms
           // on 915x412 & 1280x800 main room passes (BOTH [TV] and [Classic] modes!) + distinct non-cloned wide Studio Monitor shifts (0.96x)!
           float isWideAllMain = (1.0 - isPortVista) * (1.0 - step(0.5, uStudioMonitorBackdrop));
           float effMonitorShift = uMonitorBackdropShift * mix(mix(0.42, 0.28, isWideMon), 0.36, isPullmanPort);
           float shiftedWx = vIndoorWorld.x + effMonitorShift;
           float absWx = abs(shiftedWx);
           float signWx = shiftedWx >= 0.0 ? 1.0 : -1.0;
           float kneeStartX = mix(mix(2.32 + isWideAllMain * 1.12, 1.44 + isWideAllMain * 1.48, isAqMode) + isWideMon * 1.40, mix(1.18, 1.32, isPullmanPort), isPortVista);
           float excessX = max(0.0, absWx - kneeStartX);
           float exK = exp(-2.0 * excessX / mix(1.45 + isWideAllMain * 0.65, 0.88 + isWideAllMain * 0.65, max(isAqMode, isPortVista)));
           float softKnee = (1.0 - exK) / (1.0 + exK);
           float compressedX = signWx * (min(absWx, kneeStartX) + mix(0.56, 0.28, max(isAqMode, isPortVista)) * softKnee);
           float maxU = 0.995;
           float uCenter = isPortVista > 0.5
                         ? (isAqMode > 0.5 ? 0.512 : 0.50)
                         : mix(0.5, 0.538, isAqMode);
           float uSpanX = isPortVista > 0.5
                        ? (isAqMode > 0.5 ? 2.02 : 2.26)
                        : mix(mix(4.84 + isWideAllMain * 1.66, 5.15, isWideMon), mix(2.76 + isWideAllMain * 2.85, 3.65, isWideMon), isAqMode);
           float rawUnclampedU = uCenter + compressedX / uSpanX;
           float wrappedWideU = clamp(1.0 - abs(mod(rawUnclampedU, 2.0) - 1.0), 0.006, 0.994);
           float uVista = mix(clamp(rawUnclampedU, 0.005, maxU), wrappedWideU, max(isWideMon, isWideAllMain));
           float edgeSoftW = mix(0.095, 0.055, isAqMode * (1.0 - isPortVista));
           float uEdgeClampBlend = max(
             1.0 - smoothstep(0.015, edgeSoftW, rawUnclampedU),
             smoothstep(maxU - edgeSoftW, maxU - 0.015, rawUnclampedU)
           ) * (1.0 - isWideMon) * (1.0 - isWideAllMain);
           float flankBlend = clamp(max(
             mix(
               mix(smoothstep(2.04 + isWideMon * 1.35, 2.36 + isWideMon * 1.55, absWx), smoothstep(1.30 + isWideMon * 0.95, 1.44 + isWideMon * 1.15, absWx), isAqMode),
               mix(smoothstep(1.18, 1.38, absWx), smoothstep(1.28, 1.56, absWx), isPullmanPort),
               isPortVista
             ),
             uEdgeClampBlend
           ), 0.0, 1.0) * (1.0 - isWideAllMain);

           float isVelvetPort = step(abs(uIndoorMode - 5.0), 0.4);
           float vBaseY = isPortVista > 0.5
                        ? (isAqMode > 0.5 ? -0.56 : (isVelvetPort > 0.5 ? -0.96 : -0.74))
                        : (abs(uIndoorMode - 1.0) < 0.4 ? -1.25
                        : (isAqMode > 0.5 ? -0.76
                        : (abs(uIndoorMode - 3.0) < 0.4 ? -0.94 : -1.24)));
           float vSpanY = isPortVista > 0.5
                        ? (isAqMode > 0.5 ? 1.72 : (isVelvetPort > 0.5 ? 2.18 : 2.02))
                        : (abs(uIndoorMode - 1.0) < 0.4 ? 1.88
                        : (isAqMode > 0.5 ? 1.48
                        : (abs(uIndoorMode - 3.0) < 0.4 ? 2.30 : 2.20)));
           float rawV = (vIndoorWorld.y - vBaseY) / vSpanY;
           float imgV = clamp(rawV, 0.005, 0.995);
           vec2 sampleUv = vec2(uVista, imgV);

           // Stage 13 [BUG-TESTER-47 — PRODUCER LIVE P0]: ZERO sin/cos UV coordinate displacement on ANY room backdrop!
           // Solid floor tiles, brass submarine mullions, fireplace stonework, and window frames stay 100% razor-straight!
           float aqBayMask = 0.0;
           if (abs(uIndoorMode - 2.0) < 0.4) {
             float inMainBay = isPortVista > 0.5
               ? (smoothstep(0.015, 0.035, uVista) * (1.0 - smoothstep(0.575, 0.595, uVista)))
               : (smoothstep(0.084, 0.098, uVista) * (1.0 - smoothstep(0.542, 0.556, uVista)));
             float inRightBay = isPortVista > 0.5
               ? 0.0
               : (smoothstep(0.734, 0.748, uVista) * (1.0 - smoothstep(0.904, 0.918, uVista)));
             float inVertBay = smoothstep(mix(0.112, 0.175, isPortVista), mix(0.142, 0.205, isPortVista), imgV)
                             * (1.0 - smoothstep(mix(0.775, 0.735, isPortVista), mix(0.835, 0.785, isPortVista), imgV))
                             * step(0.0, rawV);
             aqBayMask = clamp(inMainBay + inRightBay, 0.0, 1.0) * inVertBay;
           }

           // Stage 4 Producer Zero-Blur Sharpness Law: ALWAYS sample full mip-0 sharpness (ZERO mipmap blur-soup!)
           // and apply crisp 5-tap architectural micro-contrast across BOTH vista & Studio Monitors!
           float dofLodBias = 0.0;
           vec3 col = texture2D(uVistaMap, sampleUv, dofLodBias).rgb;
           if (rawV > 0.02 && rawV < 0.96 && flankBlend < 0.5) {
             vec2 duv = vec2(1.0 / 1600.0, 1.0 / 900.0);
             vec3 avg4 = 0.25 * (
               texture2D(uVistaMap, sampleUv + vec2(duv.x, 0.0), 0.0).rgb +
               texture2D(uVistaMap, sampleUv - vec2(duv.x, 0.0), 0.0).rgb +
               texture2D(uVistaMap, sampleUv + vec2(0.0, duv.y), 0.0).rgb +
               texture2D(uVistaMap, sampleUv - vec2(0.0, duv.y), 0.0).rgb
             );
             float isKitchenSharp = step(abs(uIndoorMode - 1.0), 0.4);
             float isAqSharp = step(abs(uIndoorMode - 2.0), 0.4);
             float isPullmanSharp = step(abs(uIndoorMode - 4.0), 0.4);
             float isVelvetSharp = step(abs(uIndoorMode - 5.0), 0.4);
             float vistaSharpGain = mix(1.12, 1.54, isKitchenSharp);
             vistaSharpGain = mix(vistaSharpGain, 1.56, isPullmanSharp);
             vistaSharpGain = mix(vistaSharpGain, 1.94, isVelvetSharp);
             vistaSharpGain = mix(vistaSharpGain, 1.76, isAqSharp);
             col = clamp(col + clamp((col - avg4) * vistaSharpGain, vec3(-0.12), vec3(0.38)), vec3(0.0), vec3(1.5));
             if (isAqSharp > 0.5) {
               // Stage 6 C2 [BUG-S6-C1-09]: Subtle brushed patina-iron & marine caustic micro-relief on upper Aquarium corners at 3x DPR!
               float aqMicro = 0.965 + 0.035 * sin(uVista * 340.0 + imgV * 120.0) * cos(imgV * 260.0 - uVista * 90.0);
               col *= mix(1.0, aqMicro, smoothstep(0.18, 0.55, imgV));
             }
             if (isVelvetSharp > 0.5) {
               // Stage 6 C3 [BUG-S6-C1-09]: Crisp fluted walnut pilaster & leaded drapery micro-rib across BOTH Landscape (r1c3) & Portrait (s6_09 r1c1)!
               float sidePilaster = isPortVista > 0.5
                 ? smoothstep(0.12, 0.50, imgV)
                 : smoothstep(0.14, 0.36, abs(uVista - 0.50)) * smoothstep(0.04, 0.20, imgV);
               float velvetAmp = isPortVista > 0.5 ? 0.045 : 0.085;
               float velvetFlute = (1.0 - velvetAmp) + velvetAmp * sin(uVista * 310.0) * (0.62 + 0.38 * cos(imgV * 165.0));
               col *= mix(1.0, velvetFlute, sidePilaster * 0.92);
             }
           }

           if (abs(uIndoorMode - 1.0) < 0.4) {
             // GRANDMA'S MORNING KITCHEN (Stage 4 C7 UHD Farmhouse Upgrade):
             // 1. Live warm 8:30 AM sunlit casement window glow breath (Wide u=0.31..0.56, Portrait u=0.22..0.78)
             float winZone = (isPortVista > 0.5
               ? smoothstep(0.20, 0.26, uVista) * (1.0 - smoothstep(0.74, 0.80, uVista))
               : smoothstep(0.29, 0.34, uVista) * (1.0 - smoothstep(0.54, 0.59, uVista)))
               * smoothstep(0.34, 0.84, imgV) * step(0.0, rawV);
             float sunBreath = 0.5 + 0.5 * sin(uIndoorTime * 0.65 + uVista * 2.2);
             float rayDiag = pow(0.5 + 0.5 * sin((uVista * 18.0 - imgV * 7.5) + uIndoorTime * 0.35), 3.0);
             // Stage 11 Producer P0 ("why do we have floating dots everywhere"): Zeroed procedural sunMote dust dots!
             float sunMote = 0.0;
             col += vec3(0.064, 0.049, 0.023) * winZone * (0.45 + 0.42 * sunBreath + 0.25 * rayDiag) * uMoodA.w;
             col += vec3(0.18, 0.145, 0.085) * sunMote * uMoodA.w;

             // Subtle gleaming hammered copper kettle & brass wall-sconce glow breaths aligned to UHD Kitchen architecture
             float kettleDist = length((vec2(uVista, imgV) - vec2(0.805, 0.435)) * vec2(1.4, 1.0));
             float kettleGleam = (1.0 - smoothstep(0.015, 0.075, kettleDist)) * (0.5 + 0.5 * sin(uIndoorTime * 1.4)) * (1.0 - isPortVista);
             float kitScL = 1.0 - smoothstep(0.015, 0.090, length((vec2(uVista, imgV) - vec2(0.233, 0.625)) * vec2(1.5, 1.0)));
             float kitScM = 1.0 - smoothstep(0.015, 0.090, length((vec2(uVista, imgV) - vec2(0.635, 0.625)) * vec2(1.5, 1.0)));
             // Stage 13 [BUG-TESTER-08.1]: Remove far-right wall white glow blotch (kitScR = 0.0) keeping clean sunlit farmhouse plaster!
             float kitScR = 0.0;
             float kitPortScL = 1.0 - smoothstep(0.015, 0.095, length((vec2(uVista, imgV) - vec2(0.184, 0.580)) * vec2(1.1, 1.0)));
             float kitPortScR = 1.0 - smoothstep(0.015, 0.095, length((vec2(uVista, imgV) - vec2(0.816, 0.580)) * vec2(1.1, 1.0)));
             float kitScPulse = 0.82 + 0.18 * sin(uIndoorTime * 2.3 + 0.4);
             col += vec3(0.080, 0.044, 0.015) * kettleGleam;
             col += vec3(0.16, 0.098, 0.030) * mix(max(max(kitScL, kitScM), kitScR), max(kitPortScL, kitPortScR), isPortVista) * kitScPulse;

             // 2. Clean architectural orbital flank continuation (warm ochre plaster + sage-olive beadboard aligned at v=0.35 Wide / 0.31 Portrait)
             // Stage 12 [CRITIC-S12-GFX-01]: Suppress flat procedural cream-plaster wall band whenever painted Kitchen flanks are ready (matches Aquarium L1228!).
             float kitPaintedFlankReady = vIndoorWorld.x < 0.0 ? uFlankLeftReady : uFlankRightReady;
             if (flankBlend > 0.001 && kitPaintedFlankReady < 0.5) {
               float railV = mix(0.350, 0.310, isPortVista);
               float beadGroove = 0.5 + 0.5 * sin(vIndoorWorld.x * 46.0);
               float isBead = 1.0 - smoothstep(railV - 0.015, railV + 0.015, imgV);
               float capRail = 1.0 - smoothstep(0.004, 0.014, abs(imgV - railV));
               float leftSun = vIndoorWorld.x < 0.0 ? 1.08 : 0.86;
               vec3 plasterCol = vec3(0.40, 0.34, 0.24) * leftSun;
               vec3 beadCol = vec3(0.23, 0.27, 0.17) * (0.91 + 0.09 * beadGroove) * leftSun;
               vec3 flankCol = mix(plasterCol, beadCol, isBead);
               flankCol = mix(flankCol, vec3(0.26, 0.17, 0.10) * leftSun, capRail * 0.80);
               col = mix(col, flankCol, flankBlend);
             }

             // 3. Seamless Architectural Honey-Oak Crown Molding & Sunlit Whitewashed Farmhouse Plaster Ceiling
             //    Stage 5 C4 ([BUG-C3-P1-12] Kitchen Monitor top-corner brown beam blotch FIX): push ceiling start above 1.32 inside
             //    Studio Monitors so 3-Up/2-Up Kitchen backdrops stay 100% crisp sunlit country kitchen walls & windows!
             float kitchenCeilStart = mix(0.955, 1.32, step(0.5, uStudioMonitorBackdrop));
             if (rawV > kitchenCeilStart) {
               float ceilT = smoothstep(kitchenCeilStart + 0.003, kitchenCeilStart + 0.070, rawV);
               float vaultRise = smoothstep(0.98, 1.75, rawV);
               float depthScale = 1.0 + max(0.0, rawV - 0.98) * 1.15;
               float perspU = 0.50 + (uVista - 0.50) / depthScale;
               float corniceBand = smoothstep(0.962, 0.982, rawV) * (1.0 - smoothstep(1.015, 1.035, rawV));
               float corniceShadow = 1.0 - smoothstep(0.002, 0.012, abs(rawV - 1.015));
               float joistDist = abs(fract((perspU - 0.08) * 3.5) - 0.5);
               float oakJoist = (1.0 - smoothstep(0.014, 0.032, joistDist)) * smoothstep(1.02, 1.09, rawV);
               float plasterGrain = 0.985 + 0.015 * sin(vIndoorWorld.x * 11.0 + vIndoorWorld.y * 14.0) * cos(vIndoorWorld.x * 7.0 - vIndoorWorld.y * 9.0);
               vec3 plasterBase = mix(vec3(0.46, 0.40, 0.32), vec3(0.30, 0.25, 0.19), vaultRise) * plasterGrain;
               vec3 honeyOak = vec3(0.20, 0.13, 0.08) * (1.0 - vaultRise * 0.30);
               vec3 kitchenCeil = mix(plasterBase, honeyOak, clamp(oakJoist * 0.55 + corniceBand * 0.58, 0.0, 0.78));
               kitchenCeil *= 1.0 - corniceShadow * 0.22;
               col = mix(col, kitchenCeil, ceilT);
             }

             // 4. Below rawV < 0.015 (behind cabinet toe-kick): smooth architectural oak-shadow plinth (ZERO vertical CLAMP_TO_EDGE barcode smear!)
             if (rawV < 0.015) {
               float botT = 1.0 - smoothstep(-0.025, 0.015, rawV);
               float botDepth = smoothstep(0.0, 0.28, max(0.0, -rawV));
               vec3 oakPlinth = mix(vec3(0.095, 0.068, 0.044), vec3(0.038, 0.026, 0.017), botDepth);
               col = mix(col, oakPlinth, botT);
             }
           } else if (abs(uIndoorMode - 2.0) < 0.4) {
             // ABYSSAL AQUARIUM GALLERY (BT.709 Greyscale Calibrated vs 02b_TARGET):
             // 1. Soft underwater sun-shaft shimmer inside the 2 glass bays (attenuated over bright upper water so zero white >225 clip!)
             float shaftCoord = uVista * 11.5 - imgV * 2.8;
             float sA = pow(0.5 + 0.5 * sin(shaftCoord + uIndoorTime * 0.55), 3.0);
             float sB = pow(0.5 + 0.5 * sin(shaftCoord * 1.65 - uIndoorTime * 0.42 + 1.3), 3.4);
             float topWaterFade = smoothstep(0.18, 0.72, imgV);
             float preWaterLum = dot(col, vec3(0.2126, 0.7152, 0.0722));
             float brightWaterDamp = 1.0 - smoothstep(0.24, 0.58, preWaterLum);
             col += vec3(0.032, 0.125, 0.158) * (sA * 0.58 + sB * 0.42) * aqBayMask * topWaterFade * (0.45 + 0.55 * brightWaterDamp) * (0.80 * uMoodA.z);

             // 1b. [PROD-GREYSCALE-CAL + Stage 3 Anti-Neon-Cyan]: Pull down blown-white upper aquarium glass & tame
             //     excessive OLED cyan saturation (neonSat>0.78 <= 7% matching 02b_TARGET) while keeping warm lanterns golden!
             float waterLum = dot(col, vec3(0.2126, 0.7152, 0.0722));
             float upperWaterMask = smoothstep(0.36, 0.86, imgV) * step(0.0, rawV);
             float brightGlassMask = smoothstep(0.16, 0.56, waterLum);
             col *= mix(vec3(1.0), vec3(0.68, 0.82, 0.86), upperWaterMask * brightGlassMask * 0.74);
             float cyanOverSat = smoothstep(0.08, 0.34, max(col.b, col.g) - col.r) * (1.0 - smoothstep(0.64, 0.74, uVista));
             col = mix(col, vec3(waterLum * 0.94, waterLum * 1.00, waterLum * 1.04), cyanOverSat * (isPortVista > 0.5 ? 0.36 : 0.22));
             float skylightDim = smoothstep(0.84, 0.995, imgV) * step(0.0, rawV);
             col = mix(col, col * vec3(0.66, 0.82, 0.88) + vec3(0.012, 0.030, 0.038), skylightDim * 0.62);

             // 2. North Star 02b + Stage 13 [BUG-TESTER-44]: Rich warm 2700K incandescent bulkhead ship lanterns
             //    bathing the riveted bronze/iron cabin piers & lower wainscoting in warm golden ship light (B/R ~ 0.72),
             //    keeping blue strictly inside the exterior ocean glass bays (aqBayMask)!
             vec2 shipMainPos = mix(vec2(0.654, 0.415), vec2(0.736, 0.429), isPortVista);
             vec2 shipTopPos = mix(vec2(0.688, 0.702), vec2(0.914, 0.575), isPortVista);
             float dShipMain = length((vec2(uVista, imgV) - shipMainPos) * vec2(1.55, 1.0));
             float dShipTop = length((vec2(uVista, imgV) - shipTopPos) * vec2(1.95, 1.10));
             float dSconceL = length((vec2(uVista, imgV) - vec2(0.045, 0.480)) * vec2(1.8, 1.0));
             float dSconceR = length((vec2(uVista, imgV) - vec2(0.955, 0.480)) * vec2(1.8, 1.0));
             float shipMainCore = (1.0 - smoothstep(0.008, 0.062, dShipMain)) * 0.52 + (1.0 - smoothstep(0.018, 0.240, dShipMain)) * 0.34;
             float shipTopCore = (1.0 - smoothstep(0.006, 0.050, dShipTop)) * 0.46 + (1.0 - smoothstep(0.016, 0.195, dShipTop)) * 0.28;
             float outerSconce = max(1.0 - smoothstep(0.014, 0.145, dSconceL), 1.0 - smoothstep(0.014, 0.145, dSconceR));
             float sconceBreath = 0.96 + 0.04 * sin(uIndoorTime * 2.1);
             float darkIronBoost = smoothstep(0.012, 0.22, dot(col, vec3(0.3, 0.5, 0.2)));
             float dryCabinWall = 1.0 - aqBayMask;
             // Warm golden-bronze cabin wash across non-water piers, arches, and lower wainscoting (de-blues painted walls!)
             col *= mix(vec3(1.0), vec3(1.16, 0.98, 0.74), dryCabinWall * 0.62);
             // 2b. Apply Ansel-Adams highlight shoulder STRICTLY to water glass bays BEFORE adding warm 2700K lanterns!
             float aqLumWater = dot(col, vec3(0.2126, 0.7152, 0.0722));
             if (aqLumWater > 0.22 && aqBayMask > 0.01) {
               float aqSoftPeak = 0.22 + (aqLumWater - 0.22) / (1.0 + (aqLumWater - 0.22) * 1.25);
               col = mix(col, col * (aqSoftPeak / max(aqLumWater, 0.0001)), aqBayMask);
             }
             float inLanternBulb = clamp((1.0 - smoothstep(0.010, 0.058, dShipMain)) + (1.0 - smoothstep(0.008, 0.048, dShipTop)), 0.0, 1.0);
             col *= mix(vec3(1.0), vec3(0.96, 0.78, 0.44), inLanternBulb * 0.62);
             col += vec3(0.84, 0.48, 0.12) * (shipMainCore + shipTopCore * 0.94) * (0.52 + 0.48 * darkIronBoost) * sconceBreath;
             col += vec3(0.42, 0.24, 0.065) * outerSconce * sconceBreath * mix(0.62, 1.0, isPortVista) * dryCabinWall;

             // 2c. Warm dark mahogany/bronze lower cabin wainscot & gentle warm shadow-toe (kills cyan lower wall wash!)
             float lowerWallVignette = 1.0 - smoothstep(0.04, 0.18, imgV);
             col *= mix(vec3(1.0), vec3(0.92, 0.78, 0.62), lowerWallVignette * 0.55);
             col = max(col, mix(vec3(0.024, 0.017, 0.012), vec3(0.016, 0.030, 0.036), aqBayMask));

             // 3. [BUG-RM1-04B / Producer P0 #3] Skip procedural gray steel fallback when painted 360-deg Nautilus flank is ready!
             float aqPaintedFlankReady = vIndoorWorld.x < 0.0 ? uFlankLeftReady : uFlankRightReady;
             if (flankBlend > 0.001 && aqPaintedFlankReady < 0.5) {
               float wallVignette = mix(0.98, 0.62, smoothstep(1.85, 4.40, absWx));
               float panelSeamV = 1.0 - smoothstep(0.005, 0.018, abs(fract(vIndoorWorld.x * 1.15 + vIndoorWorld.z * 0.45) - 0.5));
               float panelSeamH = 1.0 - smoothstep(0.005, 0.018, abs(fract(vIndoorWorld.y * 1.40) - 0.5));
               float rivetX = abs(fract(vIndoorWorld.x * 1.15 + vIndoorWorld.z * 0.45) - 0.45);
               float rivetY = abs(fract(vIndoorWorld.y * 8.4) - 0.5);
               float rivetDot = (1.0 - smoothstep(0.012, 0.024, rivetX)) * (1.0 - smoothstep(0.14, 0.26, rivetY));
               float dadoBand = smoothstep(0.22, 0.25, imgV) * (1.0 - smoothstep(0.27, 0.31, imgV));
               float ironGrain = 0.88 + 0.12 * sin(vIndoorWorld.x * 38.0 + vIndoorWorld.y * 24.0) * cos(vIndoorWorld.x * 19.0 - vIndoorWorld.y * 31.0);
               float sconcePool = exp(-pow(fract(vIndoorWorld.x * 0.35 + vIndoorWorld.z * 0.35) - 0.5, 2.0) * 14.0 - pow((imgV - 0.54) * 3.0, 2.0));
               vec3 steelPanel = mix(vec3(0.026, 0.048, 0.056), vec3(0.048, 0.076, 0.084), smoothstep(0.14, 0.82, imgV)) * ironGrain;
               steelPanel *= 1.0 - max(panelSeamV, panelSeamH * 0.7) * 0.48;
               steelPanel += vec3(0.11, 0.082, 0.042) * (rivetDot * 0.62 + dadoBand * 0.48);
               steelPanel += vec3(0.18, 0.105, 0.032) * sconcePool * 0.72;
               col = mix(col, steelPanel * wallVignette, flankBlend);
             }

             // 4. Rich Lit Art-Deco Verdigris-Bronze Rotunda Soffit raised to rawV > 0.955 ([BUG-RM2-04B] zero crushed #000000 ceiling band!)
             if (rawV > 0.955) {
               float domeT = smoothstep(0.958, 1.030, rawV);
               float vaultDepth = smoothstep(0.97, 1.55, rawV);
               // Stage 4 Gold Master [c7_10 Aquarium Diagonal Split-Screen Top-Left Void FIX]:
               // Replace flat grey-slate ceiling fill with riveted Art-Deco dark-bronze skylight ribs + sunlit teal underwater skylight glass!
               float aqScale = 1.0 + max(0.0, rawV - 0.96) * 1.15;
               float aqPerspU = 0.50 + (uVista - 0.50) / aqScale;
               float aqRibX = 1.0 - smoothstep(0.008, 0.020, abs(fract(aqPerspU * 6.0) - 0.5));
               float aqRibZ = 1.0 - smoothstep(0.014, 0.032, abs(fract(log(aqScale) * 3.0) - 0.5));
               float aqFrame = clamp(max(aqRibX, aqRibZ * 0.85), 0.0, 1.0);
               float aqSkyRipple = 0.88 + 0.12 * sin(aqPerspU * 24.0 + uIndoorTime * 0.85) * cos(log(aqScale) * 14.0 - uIndoorTime * 0.65);
               vec3 aqGlassSky = mix(vec3(0.058, 0.155, 0.188), vec3(0.034, 0.095, 0.118), vaultDepth) * aqSkyRipple;
               vec3 aqBronzeRib = vec3(0.042, 0.056, 0.052) * (1.0 - vaultDepth * 0.25);
               vec3 deepCoffer = mix(aqGlassSky, aqBronzeRib, aqFrame);
               col = mix(col, deepCoffer, domeT);
             }

             // 5. Below rawV < 0.015 (behind dark basalt gallery curb): rich slate basalt plinth (ZERO vertical CLAMP_TO_EDGE barcode smear or dead black!)
             if (rawV < 0.015) {
               float botT = 1.0 - smoothstep(-0.025, 0.015, rawV);
               float botDepth = smoothstep(0.0, 0.32, max(0.0, -rawV));
               vec3 basaltPlinth = mix(vec3(0.032, 0.052, 0.058), vec3(0.022, 0.038, 0.044), botDepth);
               col = mix(col, basaltPlinth, botT);
             }
           } else if (abs(uIndoorMode - 3.0) < 0.4) {
             // SUNLIT GLASS CONSERVATORY (Stage 4 Gold Master Polish — Aligned Portrait/Wide Firebox + Live Rainy Twilight Conservatory Glass!):
             // 1. Live flickering orange-amber hearth firelight aligned to BOTH Wide (u=0.11..0.27) AND Portrait (u=0.24..0.46) stone firebox!
             float flk = 0.55 + 0.25 * sin(uIndoorTime * 7.8) + 0.20 * cos(uIndoorTime * 13.1 + 0.9);
             float fbMinU = mix(0.092, 0.235, isPortVista);
             float fbMaxU = mix(0.272, 0.465, isPortVista);
             float firebox = smoothstep(fbMinU, fbMinU + 0.020, uVista) * (1.0 - smoothstep(fbMaxU - 0.020, fbMaxU, uVista))
                           * smoothstep(0.005, 0.045, imgV) * (1.0 - smoothstep(0.285, 0.315, imgV)) * step(0.0, rawV);
             // Boost ONLY existing warm embers & inner brick (never wash out black cast-iron fireback & charred oak logs into milky tan!)
             float emberMask = smoothstep(0.045, 0.28, col.r) * (1.0 - smoothstep(0.18, 0.30, imgV));
             col += vec3(0.32, 0.125, 0.020) * firebox * emberMask * (0.45 + 0.55 * flk) * uMoodA.x;
             // Natural albedo-weighted warm firelight reflection across surrounding French limestone jambs, mantel & left wall
             float hearthReachU = mix(0.50, 0.60, isPortVista);
             float hearthBounce = (1.0 - smoothstep(0.05, hearthReachU, uVista)) * (1.0 - smoothstep(0.08, 0.68, imgV)) * (1.0 - firebox * 0.92) * step(0.0, rawV);
             col *= 1.0 + vec3(0.22, 0.105, 0.024) * hearthBounce * (0.40 + 0.60 * flk) * uMoodA.x;

             // 2. Live Rainy Twilight Glasshouse Window: cool twilight raindrop shimmer + glowing garden path lanterns outside wet glass!
             float consWinMinU = mix(0.665, 0.615, isPortVista);
             float consWinMask = smoothstep(consWinMinU, consWinMinU + 0.035, uVista) * smoothstep(0.28, 0.95, imgV) * step(0.0, rawV);
             float rainCol = fract(uVista * 64.0);
             float rainStream = sin((imgV + uIndoorTime * (0.28 + 0.14 * fract(sin(floor(uVista * 64.0) * 19.7) * 437.2))) * 42.0);
             float rainGlint = smoothstep(0.84, 0.99, rainStream) * (1.0 - smoothstep(0.08, 0.26, abs(rainCol - 0.5))) * consWinMask * smoothstep(0.10, 0.40, col.b);
             col += vec3(0.14, 0.22, 0.34) * rainGlint * 0.45;
             // Stage 12 Phase 1B [CRITIC-SWEEP4-03]: Kill floating procedural orange blobs on Conservatory glass window (step_25_shot_1)!
             float gLanGlow = 0.0;
             float gLanBreath = 0.85 + 0.15 * sin(uIndoorTime * 2.2 + 0.7);
             col += vec3(0.22, 0.135, 0.038) * gLanGlow * gLanBreath;
             // 2b. Grounded architectural floor-junction ambient occlusion dissolving the wall-floor join seamlessly!
             float floorSeamAo = smoothstep(-0.745, -0.54, vIndoorWorld.y);
             col *= mix(0.46, 1.0, floorSeamAo);

             // 3. Clean Architectural Side-Wall Paneling & Conservatory Iron-Mullion Continuation on 844x390 & Orbits
             //    (KILLED ping-pong mirror wallpaper fold that mirrored potted ferns & warped the right floor-to-glass seam!)
             float consPaintedFlankReady = vIndoorWorld.x < 0.0 ? uFlankLeftReady : uFlankRightReady;
             float consFlank = clamp(max(smoothstep(2.32, 3.05, absWx), uEdgeClampBlend), 0.0, 1.0);
             if (consFlank > 0.001 && consPaintedFlankReady < 0.5) {
               float depthFade = mix(0.90, 0.46, smoothstep(2.32, 4.60, absWx));
               if (vIndoorWorld.x < 0.0) {
                 // Recessed carved French limestone ashlar pilasters & warm hearth shadow falloff (zero mirrored ferns/ledges!)
                 float ashlarCourse = 1.0 - smoothstep(0.006, 0.016, abs(fract(vIndoorWorld.y * 2.8) - 0.5));
                 float pilasterFlute = 0.94 + 0.06 * sin(vIndoorWorld.x * 8.5);
                 float dadoCap = 1.0 - smoothstep(0.005, 0.018, abs(imgV - 0.24));
                 vec3 stoneBase = mix(vec3(0.145, 0.115, 0.088), vec3(0.205, 0.168, 0.128), smoothstep(0.18, 0.78, imgV));
                 stoneBase *= pilasterFlute * (1.0 - ashlarCourse * 0.12);
                 stoneBase += vec3(0.035, 0.026, 0.016) * dadoCap;
                 stoneBase *= (1.0 + vec3(0.14, 0.06, 0.015) * flk * (1.0 - smoothstep(0.15, 0.72, imgV)));
                 col = mix(col, stoneBase * depthFade, consFlank);
               } else {
                 // Clean dark wrought-iron conservatory wainscot plinth (imgV < 0.18) + deep dusk garden greenery behind regular iron mullions (zero floor-to-glass warp!)
                 float isPlinth = 1.0 - smoothstep(0.15, 0.19, imgV);
                 float mullionX = 1.0 - smoothstep(0.014, 0.034, abs(fract(vIndoorWorld.x * 1.45) - 0.5));
                 float transomY = 1.0 - smoothstep(0.012, 0.028, abs(fract(imgV * 4.0) - 0.5));
                 float foliageDapple = 0.5 + 0.5 * sin(vIndoorWorld.x * 3.8 + imgV * 6.5) * cos(vIndoorWorld.x * 2.1 - imgV * 4.8);
                 vec3 gardenPane = mix(vec3(0.042, 0.072, 0.044), vec3(0.135, 0.175, 0.098), foliageDapple * smoothstep(0.15, 0.85, imgV));
                 vec3 ironFrame = vec3(0.024, 0.028, 0.026);
                 vec3 glassWall = mix(gardenPane, ironFrame, clamp(mullionX * 0.88 + transomY * 0.62, 0.0, 0.92));
                 vec3 wainscotBase = vec3(0.058, 0.042, 0.030) * (0.94 + 0.06 * sin(vIndoorWorld.x * 14.0));
                 vec3 rightFlank = mix(glassWall, wainscotBase, isPlinth);
                 col = mix(col, rightFlank * depthFade, consFlank);
               }
             }

             // 4. Seamless Architectural Conservatory Cornice & Iron Glasshouse Ceiling starting at rawV = 0.90 -> 0.965
             //    (strictly BEFORE imgV ever hits 0.995 -> ZERO top-edge vertical barcode smear!)
             if (rawV > 0.90) {
               float roofT = smoothstep(0.905, 0.965, rawV);
               float vaultRise = smoothstep(0.94, 1.68, rawV);
               float isGlassRoof = smoothstep(0.36, 0.44, uVista);
               float corniceBand = smoothstep(0.91, 0.93, rawV) * (1.0 - smoothstep(0.955, 0.975, rawV));
               float depthScale = 1.0 + max(0.0, rawV - 0.93) * 1.10;
               float perspU = 0.58 + (uVista - 0.58) / depthScale;
               float rafterX = 1.0 - smoothstep(0.005, 0.013, abs(fract((perspU - 0.04) * 5.2) - 0.5));
               float purlinV = log(depthScale) * 2.8;
               float purlinY = 1.0 - smoothstep(0.014, 0.032, abs(fract(purlinV) - 0.5));
               float ironGrid = clamp(rafterX * 0.88 + purlinY * 0.58, 0.0, 0.92);
               float canopyDapple = 0.86 + 0.14 * sin(perspU * 22.0 + purlinV * 5.0) * cos(perspU * 12.0 - purlinV * 8.0);
               // Stage 5 C4 (Lead 15_hearts4p_pass3 TOP_BLACK_BAND L=32.9 FIX): Lift twilight glasshouse roof panes & iron mullions
               // with warm ambient conservatory lamp bounce so top cornice band reads as luminous architectural glass (L >= 44, zero pitch-black bar!)
               vec3 glassPane = mix(vec3(0.22, 0.27, 0.21), vec3(0.11, 0.14, 0.12), clamp(0.16 + vaultRise * 0.84, 0.0, 1.0)) * canopyDapple;
               vec3 ironBar = vec3(0.068, 0.064, 0.056);
               vec3 glasshouseRoof = mix(glassPane, ironBar, ironGrid * smoothstep(0.93, 0.99, rawV));
               float stoneGrain = 0.94 + 0.06 * sin(vIndoorWorld.x * 16.0 + vIndoorWorld.y * 18.0);
               vec3 limestoneVault = mix(vec3(0.24, 0.19, 0.145), vec3(0.125, 0.100, 0.078), clamp(0.20 + vaultRise * 0.80, 0.0, 1.0)) * stoneGrain;
               vec3 roofCol = mix(limestoneVault, glasshouseRoof, isGlassRoof);
               roofCol = mix(roofCol, vec3(0.19, 0.148, 0.105), corniceBand * 0.62);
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
             // RAINY ORIENT EXPRESS PULLMAN — *INSCRYPTION*-MEETS-1930s-ORIENT-EXPRESS CINEMA LIGHTING & SHALLOW DOF:
             // 1. Warm frosted-glass Art-Deco Lalique brass wall sconce glow breath on left (0.160, 0.575) on Wide Pullman!
             float dScL = length((vec2(uVista, imgV) - vec2(0.160, 0.575)) * vec2(1.6, 1.0));
             float scMask = (1.0 - smoothstep(0.018, 0.145, dScL)) * (1.0 - isPortVista);
             float scBreath = 0.78 + 0.22 * sin(uIndoorTime * 2.4 + 0.5);
             col += vec3(0.22, 0.135, 0.042) * scMask * scBreath;

             // 1b. Rich volumetric 3000K warm amber glow halo blooming softly behind the right brass silk table lamp (clamped to keep 03c hot>165 <= 3.9%!)
             float dLampHalo = length((vec2(uVista, imgV) - vec2(0.755, 0.34)) * vec2(1.15, 0.95));
             float lampHalo = pow(max(0.0, 1.0 - smoothstep(0.0, 0.32, dLampHalo)), 2.1);
             col += vec3(0.20, 0.118, 0.036) * lampHalo * (0.90 + 0.10 * sin(uIndoorTime * 2.15));

             // 2. Unmistakable Moving Orient Express (TRUE 2-LAYER ALPINE PARALLAX ON BOTH WIDE & PORTRAIT — ZERO frozen mountains!):
             // Preserves crisp crystalline ice-frost corner filigree from col directly ON TOP of moving rose-gold twilight Swiss Alps!
             // [BUG-S4-C4-09 / BUG-S4-C5-01 / C7-DEFECT-01 PEPPER-DOT KILLER]:
             // indPullmanWindowMask & indPullmanPortWindowMask already clip BOTH rounded brass frames & emerald drapes cleanly;
             // removing color-keyed isEmeraldVelvetGuard kills 100% of black evergreen-needle pepper noise inside left window!
             // Stage 13 [BUG-TESTER-18]: Push pullmanFlank outside both alpine window bays so moving Swiss Alps fill 100% to outer brass mullions!
             float pullmanFlank = clamp(max(smoothstep(3.55, 3.95, absWx), uEdgeClampBlend), 0.0, 1.0);
             float winM = mix(indPullmanWindowMask(uVista, imgV), indPullmanPortWindowMask(uVista, imgV), isPortVista)
                        * step(0.0, rawV) * (1.0 - pullmanFlank);
             if (winM > 0.005) {
               // Normalized vertical coordinate strictly spanning the Pullman window panes (aligns shoreline cleanly on Wide & Portrait!)
               float winV = isPortVista > 0.5
                 ? clamp((imgV - 0.298) / 0.454, 0.015, 0.985)
                 : clamp((imgV - 0.286) / 0.394, 0.015, 0.985);
               vec3 extCol = col;
               if (uPullmanAlpineReady > 0.5) {
                 // Layer 1 (Far Majestic Rose-Gold Twilight Snow-Dusted Alps, Lakeside Chalet Lights & Glassy Lake):
                 float alpineU = uVista * mix(1.08, 0.72, isPortVista) + uIndoorTime * 0.028;
                 extCol = texture2D(uPullmanAlpineMap, vec2(alpineU, winV), 0.0).rgb;
                 // Subtle glassy lake shimmer across lower water band (winV < 0.24)
                 float lakeMask = 1.0 - smoothstep(0.18, 0.25, winV);
                 float shimmer = sin(uVista * 36.0 + uIndoorTime * 2.1 + winV * 68.0) * 0.022 * lakeMask;
                 extCol += vec3(0.22, 0.24, 0.36) * max(0.0, shimmer);
                 // Stage 10E Phase 1B (Critic step_59_shot_2_hub_915x412.png Pullman diagonal window scratch streaks KILLER):
                 // Removed procedural sine-grid snowA/snowB/frostStreak diagonal scratch overlays over the alpine sky;
                 // keep the crisp photographic moving Swiss Alps, glassy lake shimmer, and corner frost filigree 100% pure!
               }
               // Layer 2 (Faster Midground Silhouetted Nocturnal Pine-Treeline gliding smoothly in front of distant Alpine peaks!)
               float pineU = uVista * 7.6 + uIndoorTime * 0.22;
               float spruceSpire = abs(fract(pineU * 2.4) - 0.5) * 2.0;
               float spruceCluster = 0.5 + 0.5 * sin(pineU * 1.7 + 0.8) + 0.32 * sin(pineU * 4.3 + 2.1);
               float pineH = 0.235 + 0.030 * spruceCluster + 0.012 * (1.0 - spruceSpire) * (0.4 + 0.6 * spruceCluster);
               float pineMask = (1.0 - smoothstep(pineH - 0.009, pineH + 0.009, winV)) * smoothstep(0.14, 0.245, winV);
               // Periodic dark carriage-side telegraph pole shadow flicking swiftly right->left outside glass (~3.4s beat)
               float polePhase = fract(uIndoorTime / 3.40);
               float poleU = mix(0.96, 0.18, clamp(polePhase / 0.18, 0.0, 1.0));
               float poleShadow = exp(-pow((uVista - poleU) / 0.015, 2.0)) * step(polePhase, 0.18) * 0.30;
               extCol = mix(extCol, vec3(0.025, 0.036, 0.056), pineMask * 0.62);
               extCol *= (1.0 - poleShadow);
               // Stage 11 (Critic step_132_shot_2/3 Pullman upper window white diagonal frost smear KILLER):
               // Keep the moving nocturnal Swiss Alps 100% pure crystal glass all the way to the beveled brass mullions!
               float frostKeep = 0.0;
               extCol = mix(extCol, max(extCol, col * 1.04), frostKeep);
               // Subtle warm glass-edge cabin tint reflection so moving Alps sit naturally behind beveled brass glass
               float glassEdgeShadow = smoothstep(0.02, 0.18, winM);
               extCol *= mix(0.80, 1.0, glassEdgeShadow);
               col = mix(col, extCol, winM);
             }
             // (b) Synchronized 7.4s diagonal warm amber passing-station / railway-signal light shaft across wet glass AND mahogany walls!
             float sigCycle = fract(uIndoorTime / 7.4);
             float sigT = clamp((sigCycle - 0.06) / 0.32, 0.0, 1.0);
             float sigEnv = sin(sigT * 3.14159265);
             sigEnv *= sigEnv;
             float sigU = mix(0.94, 0.16, sigT) - (imgV - 0.45) * 0.14;
             float sigBeam = exp(-pow((uVista - sigU) / 0.135, 2.0)) * sigEnv * (1.0 - pullmanFlank) * step(0.0, rawV);
             float wallGraze = exp(-pow((uVista - (sigU - 0.06)) / 0.20, 2.0)) * sigEnv * (1.0 - winM) * (1.0 - pullmanFlank) * step(0.0, rawV);
             // Keep warm amber station graze strictly on interior mahogany walls (ZERO dirty yellow wash over the blue Alpine sky!)
             col += vec3(0.18, 0.24, 0.34) * sigBeam * winM * 0.16;
             col += vec3(0.24, 0.138, 0.042) * wallGraze * 0.68;

             // 3. Seamless 1920s Art-Deco Burl-Mahogany & Brass Wainscot Side Paneling (crisp carved stiles & marquetry for Dual Monitors!)
             if (pullmanFlank > 0.001) {
               float depthFade = mix(0.96, 0.52, smoothstep(2.26, 4.50, absWx));
               float panelCoordX = vIndoorWorld.x * 1.65 + vIndoorWorld.z * 0.55;
               float panelRib = 1.0 - smoothstep(0.010, 0.032, abs(fract(panelCoordX) - 0.5));
               float panelInset = 1.0 - smoothstep(0.005, 0.015, abs(fract(panelCoordX) - 0.38))
                                + 1.0 - smoothstep(0.005, 0.015, abs(fract(panelCoordX) - 0.62));
               float brassPin = (1.0 - smoothstep(0.003, 0.010, abs(imgV - 0.76)))
                              + (1.0 - smoothstep(0.003, 0.010, abs(imgV - 0.34))) * 0.75;
               float woodGrain = 0.86 + 0.14 * sin(panelCoordX * 26.0 + sin(vIndoorWorld.y * 14.0) * 1.6)
                               * cos(vIndoorWorld.y * 22.0 + panelCoordX * 8.0);
               vec3 mahogPanel = vec3(0.125, 0.062, 0.030) * woodGrain * (1.0 - panelRib * 0.30);
               mahogPanel += vec3(0.065, 0.036, 0.016) * clamp(panelInset, 0.0, 1.0);
               mahogPanel += vec3(0.26, 0.185, 0.068) * clamp(brassPin, 0.0, 1.0) * 0.72;
               col = mix(col, mahogPanel * depthFade, pullmanFlank);
             }

             // 4. Seamless Curved Cream-Ivory & Brushed-Brass 1920s Wagons-Lits Carriage Vault starting at rawV = 0.90 -> 0.965 (ZERO top barcode smear!)
             if (rawV > 0.90) {
               float vaultT = smoothstep(0.905, 0.965, rawV);
               float vaultRise = smoothstep(0.94, 1.66, rawV);
               float friezeLine = 1.0 - smoothstep(0.003, 0.012, abs(rawV - 0.935));
               float depthScale = 1.0 + max(0.0, rawV - 0.93) * 0.95;
               float pU = 0.50 + (uVista - 0.50) / depthScale;
               float dRib = min(min(abs(pU - 0.12), abs(pU - 0.305)), min(abs(pU - 0.695), abs(pU - 0.88)));
               float brassRib = 1.0 - smoothstep(0.004, 0.011, dRib);
               float brassEdge = 1.0 - smoothstep(0.0015, 0.0045, abs(dRib - 0.010));
               float cofferZ = log(depthScale) * 2.4;
               float cofferBand = 1.0 - smoothstep(0.016, 0.036, abs(fract(cofferZ) - 0.5));
               vec3 creamVault = mix(vec3(0.24, 0.19, 0.145), vec3(0.085, 0.064, 0.046), clamp(0.16 + vaultRise * 0.84, 0.0, 1.0));
               vec3 darkMahog = vec3(0.075, 0.038, 0.020) * (1.0 - vaultRise * 0.38);
               vec3 carriageRoof = mix(creamVault, darkMahog, clamp(brassRib * 0.72 + cofferBand * 0.24, 0.0, 0.86));
               carriageRoof += vec3(0.18, 0.125, 0.048) * clamp(brassEdge * 0.78 + brassRib * 0.35 + friezeLine * 0.65, 0.0, 0.92) * (1.0 - vaultRise * 0.45);
               col = mix(col, carriageRoof, vaultT);
             }

             // 5. Balanced carriage vignette (North Star 03c anti-crushed-black toe >= 0.028 so outer mahogany stays rich, NEVER pitch-black soup!)
             float chiDist = length(vec2((uVista - 0.54) * 1.48, (clamp(rawV, 0.0, 1.2) - 0.36) * 1.15));
             float chiVig = mix(1.0, 0.68, smoothstep(0.36, 0.98, chiDist));
             float closeUpDim = mix(1.0, 0.84, clamp(uLensBlur, 0.0, 1.0));
             col *= chiVig * closeUpDim;
             col = max(col, vec3(0.028, 0.020, 0.015));

             // 5b. Below rawV < 0.015 (behind carriage dado/floor): warm dark mahogany plinth (ZERO barcode smear or pitch-black crush!)
             if (rawV < 0.015) {
               float botT = 1.0 - smoothstep(-0.025, 0.015, rawV);
               float botDepth = smoothstep(0.0, 0.28, max(0.0, -rawV));
               vec3 mahogPlinth = mix(vec3(0.088, 0.052, 0.032), vec3(0.044, 0.028, 0.018), botDepth);
               col = mix(col, mahogPlinth, botT);
             }
           } else if (abs(uIndoorMode - 5.0) < 0.4) {
             // MIDNIGHT JAZZ & VELVET PARLOR (Stage 4 UHD 1920s Manhattan Library & Penthouse Lounge):
             // 1. Exact measured warm Art-Deco fluted-glass brass wall sconces (Wide: 0.195/0.797; Portrait: 0.047/0.952) + crystal bar alcove!
             vec2 vcScLPos = mix(vec2(0.195, 0.546), vec2(0.047, 0.481), isPortVista);
             vec2 vcScRPos = mix(vec2(0.797, 0.567), vec2(0.952, 0.483), isPortVista);
             float dScL = length((vec2(uVista, imgV) - vcScLPos) * vec2(1.7, 1.0));
             float dScR = length((vec2(uVista, imgV) - vcScRPos) * vec2(1.7, 1.0));
             float dBar = length((vec2(uVista, imgV) - vec2(0.928, 0.470)) * vec2(1.6, 0.80));
             float scM = max(1.0 - smoothstep(0.018, 0.125, dScL), 1.0 - smoothstep(0.016, 0.115, dScR));
             float barGlow = (1.0 - smoothstep(0.025, 0.15, dBar)) * 0.34 * (1.0 - isPortVista);
             float scPulse = 0.84 + 0.16 * sin(uIndoorTime * 1.7);
             col += vec3(0.20, 0.128, 0.042) * (scM + barGlow) * scPulse * uMoodB.x;

             // Subtle organic Manhattan skyscraper window twinkle (masked strictly to existing warm lit tower windows!) + East River ripple
             float velvetFlank = clamp(max(smoothstep(2.08, 2.38, absWx), uEdgeClampBlend), 0.0, 1.0);
             float vcWin = indVelvetWindowMask(uVista, imgV) * step(0.0, rawV) * (1.0 - velvetFlank);
             float warmTowerLit = smoothstep(0.32, 0.65, col.r) * smoothstep(0.04, 0.24, col.r - col.b) * smoothstep(0.24, 0.56, imgV);
             float cityTwinkle = 0.68 + 0.32 * sin(uIndoorTime * 2.4 + floor(uVista * 140.0) * 1.7 + floor(imgV * 95.0) * 2.3);
             col += vec3(0.165, 0.112, 0.038) * warmTowerLit * cityTwinkle * (0.52 + 0.40 * isPortVista);
             float riverBand = vcWin * smoothstep(0.200, 0.245, imgV) * (1.0 - smoothstep(0.320, 0.365, imgV));
             float riverRipple = 0.5 + 0.5 * sin(uVista * 26.0 + uIndoorTime * 0.95 + sin(imgV * 44.0 - uIndoorTime * 0.65) * 1.4);
             col += vec3(0.085, 0.068, 0.040) * pow(riverRipple, 2.6) * riverBand * 0.42;

             // Deepen the bright tan/blonde horizontal wainscot window-sill band (~28% toward rich espresso-walnut)
             // so the left crystal bourbon tumbler, right amber candle flame & Cleo's shoulders silhouette crisply!
             float wainscotSillBand = smoothstep(0.08, 0.15, imgV) * (1.0 - smoothstep(0.215, 0.268, imgV)) * (1.0 - vcWin);
             col *= mix(vec3(1.0), vec3(0.68, 0.65, 0.62), wainscotSillBand);

             // 2. Clean Dark Carved Walnut Pilaster & Emerald Velvet Side Paneling (Stage 5 C4 c3_16 Desktop Velvet Start crisp fluted grain!)
             if (velvetFlank > 0.001) {
               float depthFade = mix(0.92, 0.44, smoothstep(2.36, 4.60, absWx));
               float flute = 0.84 + 0.16 * sin(vIndoorWorld.x * 28.0) + 0.08 * sin(vIndoorWorld.x * 74.0 + vIndoorWorld.y * 18.0);
               float giltRule = 1.0 - smoothstep(0.003, 0.009, abs(imgV - 0.78));
               float panelBead = 1.0 - smoothstep(0.004, 0.012, abs(fract(vIndoorWorld.x * 1.45) - 0.5));
               vec3 walnutPil = mix(vec3(0.056, 0.036, 0.022), vec3(0.028, 0.058, 0.044), smoothstep(0.26, 0.76, imgV)) * flute;
               walnutPil += vec3(0.20, 0.145, 0.055) * clamp(giltRule * 0.72 + panelBead * 0.42, 0.0, 0.90);
               col = mix(col, walnutPil * depthFade, velvetFlank);
             }

             // 3. Seamless 1920s Art-Deco Dark-Emerald Penthouse Ceiling raised to rawV > 0.958 (ZERO loud diagonal/gilded ceiling stripes in Split-Screen!)
             if (rawV > 0.958) {
               float ceilT = smoothstep(0.960, 1.030, rawV);
               float vaultRise = smoothstep(0.98, 1.66, rawV);
               float depthScale = 1.0 + max(0.0, rawV - 0.98) * 1.08;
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

           // Stage 3 Max-Push C7 [BUG-S3-C5-06 + Kitchen Beadboard Rail Alignment FIX]:
           // Match Kitchen flank vertical origin cleanly to vista_full's sage beadboard wainscot rail & tighten Wide crossfade (4 deg)
           // so zero stepped chair-rail or double-exposure seam haze appears behind Sunny/Hank!
           {
             float az = atan(shiftedWx, -vIndoorWorld.z);
             float isKitchenFlank = step(abs(uIndoorMode - 1.0), 0.4);
             float defaultFlankV = clamp((vIndoorWorld.y + 0.78) / 2.24, 0.008, 0.992);
             float kitchenFlankV = isPortVista > 0.5
               ? clamp((vIndoorWorld.y + 0.76) / 2.08, 0.008, 0.992)
               : clamp((vIndoorWorld.y + 1.18) / 1.96, 0.008, 0.992);
             float vFlank = mix(defaultFlankV, kitchenFlankV, isKitchenFlank);
             float isWideAqFlank = isAqMode * (1.0 - isPortVista);
             float isWideConsFlank = step(abs(uIndoorMode - 3.0), 0.4) * (1.0 - isPortVista);
             float isWidePullmanFlank = step(abs(uIndoorMode - 4.0), 0.4) * (1.0 - isPortVista);
             float isWideKitchenFlank = isKitchenFlank * (1.0 - isPortVista);
             // [BUG-S4-C4-09 / BUG-S4-C5-01 / C7-KITCHEN-FLANK-GHOST / Stage 5 C5 Kitchen 3-Up Corner Blotch FIX]:
             // Inside Kitchen Studio Monitors (uStudioMonitorBackdrop > 0.5), snap flank transition cleanly at 0.14..0.18
             // so Center stays 100% vista, Left stays 100% crisp stove alcove & Right stays 100% crisp china hutch (0% corner crossfade smudge!)
             // Stage 9 Conservatory Wide Flank Fireplace Dedup: delay left flank blend to az=0.64..0.76 AND clamp uL <= 0.66
             // so Conservatory Landscape 915x412 NEVER shows flank_left.webp's right-edge second fireplace beside vista_full's hearth!
             float isWideVelvetFlank = step(abs(uIndoorMode - 5.0), 0.4) * (1.0 - isPortVista);
             float isWideMainPass = (1.0 - isPortVista) * (1.0 - step(0.5, uStudioMonitorBackdrop));
             // Stage 13 [U1-GFX-07B / BUG-TESTER-01 / BUG-TESTER-04 / BUG-TESTER-16 / BUG-TESTER-24]:
             // 1) Zero kitLockLeft/Right & isKitchenMonFlank so Morning Kitchen PiPs/Monitors pan across unified sunlit vista_full.webp (0 alien brick fireplace/hallway!).
             // 2) Push wide main-pass flank seams outside 915x412 & 1280x800 frustums (1.26..1.42 rad) across ALL 5 indoor rooms!
             float isKitchenMonFlank = 0.0;
             float kitLockLeft = 0.0;
             float kitLockRight = 0.0;
             float fStartL = isWideMainPass > 0.5 ? 1.26 : (isWideAqFlank > 0.5 ? 0.65 : (isWidePullmanFlank > 0.5 ? 0.78 : (isWideConsFlank > 0.5 ? 0.64 : (isKitchenFlank > 0.5 ? 1.16 : mix(0.45, 0.32, isPortVista)))));
             float fEndL = isWideMainPass > 0.5 ? 1.42 : (isWideAqFlank > 0.5 ? 0.76 : (isWidePullmanFlank > 0.5 ? 0.92 : (isWideConsFlank > 0.5 ? 0.76 : (isKitchenFlank > 0.5 ? 1.30 : mix(0.53, 0.44, isPortVista)))));
             float fStartR = isWideMainPass > 0.5 ? 1.26 : (isWideAqFlank > 0.5 ? 0.56 : (isWidePullmanFlank > 0.5 ? 0.80 : (isWideConsFlank > 0.5 ? 0.66 : (isKitchenFlank > 0.5 ? 1.16 : fStartL))));
             float fEndR = isWideMainPass > 0.5 ? 1.42 : (isWideAqFlank > 0.5 ? 0.67 : (isWidePullmanFlank > 0.5 ? 0.94 : (isWideConsFlank > 0.5 ? 0.78 : (isKitchenFlank > 0.5 ? 1.30 : fEndL))));
             vec2 fDuv = vec2(1.0 / 1280.0, 1.0 / 1024.0);
             if (kitLockLeft > 0.5 || (uFlankLeftReady > 0.5 && kitLockRight < 0.5 && (az < -fStartL || (shiftedWx < 0.0 && uEdgeClampBlend > 0.01)))) {
               float wL = kitLockLeft > 0.5 ? 1.0 : clamp(max(1.0 - smoothstep(-fEndL, -fStartL, az), uEdgeClampBlend), 0.0, 1.0);
               // On Wide Pullman left flank, start cleanly at the dark emerald drape border (u=0.76) -> avoids double sconce on Desktop Start!
               // On Wide Conservatory left flank, start cleanly at the stone pilaster/sconce (u=0.66) -> avoids duplicate hearth fireplace!
               float uL = kitLockLeft > 0.5
                 ? clamp(0.48 + vIndoorWorld.x / (isPortVista > 0.5 ? 2.40 : 4.20), 0.02, 0.98)
                 : isWidePullmanFlank > 0.5
                   ? clamp(0.76 - max(0.0, -az - fStartL) * 0.52, 0.006, 0.76)
                   : (isWideConsFlank > 0.5
                     ? clamp(0.66 - max(0.0, -az - fStartL) * 0.52, 0.006, 0.66)
                     : clamp((az + 1.96) / 1.64, 0.006, 0.994));
               vec2 flUv = vec2(uL, vFlank);
               vec3 fL = texture2D(uFlankLeftMap, flUv, 0.0).rgb;
               vec3 fLAvg = 0.25 * (
                 texture2D(uFlankLeftMap, flUv + vec2(fDuv.x, 0.0), 0.0).rgb +
                 texture2D(uFlankLeftMap, flUv - vec2(fDuv.x, 0.0), 0.0).rgb +
                 texture2D(uFlankLeftMap, flUv + vec2(0.0, fDuv.y), 0.0).rgb +
                 texture2D(uFlankLeftMap, flUv - vec2(0.0, fDuv.y), 0.0).rgb
               );
               float isVelvetFlankBoost = step(abs(uIndoorMode - 5.0), 0.4);
               float flSharpGain = mix(1.05, 1.48, isVelvetFlankBoost);
               fL = clamp(fL + clamp((fL - fLAvg) * flSharpGain, vec3(-0.08), vec3(0.22)), vec3(0.0), vec3(1.5));
               // Stage 10 [S10-CRITIC2-GFX-04]: Removed procedural vBeadL/vRibL gold stripes over Velvet Club bookshelves!
               if (isKitchenFlank > 0.5) {
                 fL *= vec3(1.03, 1.01, 0.96);
               }
               col = mix(col, fL, wL);
             } else if (kitLockRight > 0.5 || (uFlankRightReady > 0.5 && (az > fStartR || (shiftedWx > 0.0 && uEdgeClampBlend > 0.01)))) {
               float wR = kitLockRight > 0.5 ? 1.0 : clamp(max(smoothstep(fStartR, fEndR, az), uEdgeClampBlend), 0.0, 1.0);
               // [BUG-S4-C4-09 FIX]: On Wide Pullman right flank, skip duplicate window (u=0.08..0.42) so twin alpine windows
               // transition cleanly onto the burl-wood sconces & PARIS-VENISE-ISTANBUL brass mirror (u=0.45..0.994)!
               float uR = kitLockRight > 0.5
                 ? clamp(0.46 + vIndoorWorld.x / (isPortVista > 0.5 ? 2.40 : 4.20), 0.02, 0.98)
                 : isWidePullmanFlank > 0.5
                   ? clamp(0.45 + max(0.0, az - fStartR) * 0.60, 0.45, 0.994)
                   : clamp((az - 0.32) / 1.64, 0.006, 0.994);
               vec2 frUv = vec2(uR, vFlank);
               vec3 fR = texture2D(uFlankRightMap, frUv, 0.0).rgb;
               vec3 fRAvg = 0.25 * (
                 texture2D(uFlankRightMap, frUv + vec2(fDuv.x, 0.0), 0.0).rgb +
                 texture2D(uFlankRightMap, frUv - vec2(fDuv.x, 0.0), 0.0).rgb +
                 texture2D(uFlankRightMap, frUv + vec2(0.0, fDuv.y), 0.0).rgb +
                 texture2D(uFlankRightMap, frUv - vec2(0.0, fDuv.y), 0.0).rgb
               );
               float isVelvetFlankBoostR = step(abs(uIndoorMode - 5.0), 0.4);
               float frSharpGain = mix(1.05, 1.48, isVelvetFlankBoostR);
               fR = clamp(fR + clamp((fR - fRAvg) * frSharpGain, vec3(-0.08), vec3(0.22)), vec3(0.0), vec3(1.5));
               // Stage 10 [S10-CRITIC2-GFX-04]: Removed procedural vBeadR/vRibR gold stripes over Velvet Club walnut paneling!
               col = mix(col, fR, wR);
             }
           }

           // Stage 4 Crisp Studio Monitor / PiP / Diagonal-Split Figure-Ground Separation (kills washed-out milky cyan haze in COMPARE_08!):
           if (uStudioMonitorBackdrop > 0.5) {
             float monLum = dot(col, vec3(0.2126, 0.7152, 0.0722));
             float monVig = smoothstep(0.10, 0.68, abs(uVista - 0.50) * 1.85);
             // Stage 4 Wave 4.5 (c4_03_velvet_bj_live fix): Preserve rich gilded moldings, sconces & alpine detail inside Split/Monitors!
             col = mix(vec3(monLum * 0.94), col, 0.92);
             col *= mix(isAqMode > 0.5 ? 0.74 : 0.86, isAqMode > 0.5 ? 0.56 : 0.72, monVig);
             if (isAqMode > 0.5) {
               // Neutralize washed-out cyan tank mist behind Aquarium monitor portraits into rich deep midnight-teal marine glass!
               col *= vec3(0.92, 0.84, 0.82);
             }
           }

           // Stage 13 [DELIVERABLE 4]: Tripod Clutch Pool Spotlight (-34% outer room perimeter recession so table & spotlighted rival glow!)
           if (uClutchLevel > 0.001) {
             float clutchWallDim = mix(0.28, 0.42, smoothstep(0.12, 0.82, abs(uVista - 0.5) * 2.0));
             col *= (1.0 - clutchWallDim * uClutchLevel);
           }
           if (uMoodB.y > 0.001) {
             float edgeDram = smoothstep(0.24, 0.92, abs(uVista - 0.5) * 2.0);
             col *= mix(1.0, 1.0 - 0.42 * uMoodB.y, edgeDram);
           }

           // [PROD-GREYSCALE-CAL] Universal luminance-preserving highlight shoulder for Kitchen window, Pullman lampshade/snow,
           // Conservatory hearth & Velvet sconces (Aquarium already applies its calibrated 0.22 shoulder above) — ZERO >225 white blowouts!
           if (abs(uIndoorMode - 2.0) >= 0.4) {
             float roomLumPost = dot(col, vec3(0.2126, 0.7152, 0.0722));
             float roomKnee = abs(uIndoorMode - 4.0) < 0.4 ? 0.21 : 0.28;
             float roomSlope = abs(uIndoorMode - 4.0) < 0.4 ? 1.85 : 1.25;
             if (roomLumPost > roomKnee) {
               float roomSoftPeak = roomKnee + (roomLumPost - roomKnee) / (1.0 + (roomLumPost - roomKnee) * roomSlope);
               col *= roomSoftPeak / max(roomLumPost, 0.0001);
             }
           }

           // Stage 5 C5 Superstar Pillar 1 (Plate 21 Theatrical Midnight-Dim + Volumetric Golden Overhead Tungsten Spotlight Cone, 0 extra draws!):
           // Applied right after room highlight compression so the golden overhead trapezoid cone & -72% dark perimeter read unmistakably on ALL 6 venues!
           if (uClutchLevel > 0.005) {
             float cLvl = clamp(uClutchLevel, 0.0, 1.0);
             float cCenter = abs(uVista - 0.5) * 2.0;
             float cPerimDim = smoothstep(0.12, 0.78, cCenter);
             col *= mix(1.0 - 0.10 * cLvl, 1.0 - 0.72 * cLvl, cPerimDim);
             float beamHalfW = mix(0.34, 0.09, clamp(imgV, 0.0, 1.0));
             float coneCore = 1.0 - smoothstep(beamHalfW * 0.20, beamHalfW, abs(uVista - 0.5));
             float coneVert = smoothstep(0.05, 0.30, imgV) * (1.0 - smoothstep(0.92, 1.0, imgV) * 0.10);
             float monDamp = mix(1.0, 0.45, step(0.5, uStudioMonitorBackdrop));
             col += vec3(0.46, 0.31, 0.11) * coneCore * coneVert * cLvl * monDamp;
           }

           // Stage 14 Tier-3 Marathon Victory Exterior Window Fireworks & Pelagic Lightshow (VENUE_SPECTACLE_STAGING_BY_WORLD, +0 draws!)
           if (uVictorySpectacle.x > 0.005 && uStudioMonitorBackdrop < 0.5) {
             float fwInt = clamp(uVictorySpectacle.x, 0.0, 1.0);
             float fwT = uVictorySpectacle.y;
             float winMask = 0.0;
             if (isAqMode > 0.5) {
               winMask = aqBayMask;
             } else if (abs(uIndoorMode - 5.0) < 0.4) {
               winMask = indVelvetWindowMask(uVista, imgV);
             } else if (abs(uIndoorMode - 4.0) < 0.4) {
               winMask = smoothstep(0.38, 0.44, imgV) * (1.0 - smoothstep(0.76, 0.82, imgV)) * smoothstep(0.08, 0.16, abs(uVista - 0.5));
             } else if (abs(uIndoorMode - 3.0) < 0.4) {
               winMask = smoothstep(0.34, 0.42, imgV) * smoothstep(0.08, 0.14, uVista) * (1.0 - smoothstep(0.86, 0.92, uVista));
             } else {
               winMask = smoothstep(0.36, 0.44, imgV) * (1.0 - smoothstep(0.84, 0.90, imgV)) * (1.0 - smoothstep(0.28, 0.36, abs(uVista - 0.5)));
             }
             if (winMask > 0.01) {
               vec3 fwAcc = vec3(0.0);
               for (int bi = 0; bi < 3; bi++) {
                 vec2 bCtr = bi == 0 ? vec2(0.28, 0.68) : (bi == 1 ? vec2(0.72, 0.68) : vec2(0.50, 0.74));
                 float cyc = fract(fwT * 0.50 + float(bi) * 0.33);
                 float rad = cyc * 0.14;
                 vec2 dv = vec2((uVista - bCtr.x) * 1.4, imgV - bCtr.y);
                 float r = length(dv);
                 float ang = atan(dv.y, dv.x);
                 float spokes = pow(0.5 + 0.5 * cos(ang * 16.0 + float(bi) * 1.9), 2.8);
                 float shell = exp(-abs(r - rad) * 46.0) * (1.0 - cyc) * spokes;
                 vec3 c1 = isAqMode > 0.5 ? vec3(0.48, 0.92, 1.0) : vec3(1.0, 0.86, 0.52);
                 vec3 c2 = isAqMode > 0.5 ? vec3(1.0, 0.83, 0.47) : vec3(1.0, 0.56, 0.34);
                 fwAcc += mix(c1, c2, float(bi) * 0.45) * shell;
               }
               col += fwAcc * fwInt * winMask;
             }
           }

           diffuseColor.rgb = col;`,
        );
    };
    this.panoramaMat.customProgramCacheKey = () => 'indoor-living-panorama-v7';
    this.panoramaMesh = new THREE.Mesh(this.panoramaGeom, this.panoramaMat);
    this.panoramaMesh.name = 'IndoorLivingPanorama';
    this.panoramaMesh.frustumCulled = false;
    this.panoramaMesh.renderOrder = 0;
    this.root.add(this.panoramaMesh);

    // 2. Real-Time Atmospheric Sunbeams / Underwater Caustics & Pullman Glass Rain Overlay (renderOrder = 1, 1 draw call)
    // Placed tightly at CYCLO_RADIUS - 0.025 (2.5cm inside panorama glass, STRICTLY BEHIND wainscot dado walls, carpet & chair posts!)
    this.atmosphereGeom = createIndoorPanoramaGeometry(CYCLO_RADIUS - 0.025, 28, 8, -1.35, 1.45, 0.54);
    this.atmosphereMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      fog: false,
      uniforms: {
        uTime: this.timeUniform,
        uMode: this.modeUniform,
        uVistaMap: this.vistaTexUniform,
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
        uniform sampler2D uVistaMap;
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
          float sillClip = smoothstep(0.188, 0.210, v);
          float dML = atmPullmanRoundBox((vec2(u, v) - vec2(0.486, 0.432)) * vec2(1.0, 0.5625), vec2(0.097, 0.136), 0.022);
          float curtainL = smoothstep(mix(0.386, 0.408, smoothstep(0.28, 0.68, v)), mix(0.394, 0.416, smoothstep(0.28, 0.68, v)), u);
          float paneML = (1.0 - smoothstep(-0.004, 0.004, dML)) * curtainL * sillClip;

          float dMR = atmPullmanRoundBox((vec2(u, v) - vec2(0.746, 0.432)) * vec2(1.0, 0.5625), vec2(0.096, 0.136), 0.022);
          float curtainR = 1.0 - smoothstep(mix(0.844, 0.834, smoothstep(0.46, 0.68, v)), mix(0.850, 0.840, smoothstep(0.46, 0.68, v)), u);
          float paneMR = (1.0 - smoothstep(-0.004, 0.004, dMR)) * curtainR * sillClip;

          // Strictly restrict rain to the two main alpine glass bays (zero far-left curtain/chair-post overlap!)
          return clamp(max(paneML, paneMR), 0.0, 1.0);
        }
        float atmVelvetArchBay(float u, float v, float cx, float hw) {
          float rectMask = (1.0 - smoothstep(hw - 0.005, hw + 0.004, abs(u - cx)))
                         * smoothstep(0.220, 0.232, v) * (1.0 - smoothstep(0.675, 0.688, v));
          vec2 ad = vec2((u - cx) / hw, (v - 0.675) / 0.118);
          float archMask = (1.0 - smoothstep(0.95, 1.03, length(ad))) * smoothstep(0.665, 0.682, v);
          return clamp(max(rectMask, archMask), 0.0, 1.0);
        }
        float atmVelvetWindowMask(float u, float v) {
          float curL = smoothstep(0.342, 0.352, u);
          float curR = 1.0 - smoothstep(0.748, 0.758, u);
          float bL = atmVelvetArchBay(u, v, 0.432, 0.082) * curL;
          float bR = atmVelvetArchBay(u, v, 0.668, 0.082) * curR;
          return clamp(max(bL, bR), 0.0, 1.0);
        }
        float atmValueNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(atmHash(i), atmHash(i + vec2(1.0, 0.0)), u.x),
            mix(atmHash(i + vec2(0.0, 1.0)), atmHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }
        float aqOrganicCaustic(vec2 uv, float t) {
          vec2 w = vec2(
            atmValueNoise(uv * 0.65 + vec2(t * 0.24, -t * 0.16) + vec2(2.3, 4.1)),
            atmValueNoise(uv * 0.65 + vec2(-t * 0.19, t * 0.22) + vec2(8.7, 1.9))
          ) - 0.5;
          vec2 q1 = uv + w * 1.45 + vec2(t * 0.16, -t * 0.10);
          vec2 uvRot = vec2(uv.x * 0.80 - uv.y * 0.60, uv.x * 0.60 + uv.y * 0.80);
          vec2 q2 = uvRot * 1.38 - w * 1.15 + vec2(-t * 0.12, t * 0.18) + vec2(5.1, 7.3);
          float r1 = 1.0 - abs(atmValueNoise(q1) * 2.0 - 1.0);
          float r2 = 1.0 - abs(atmValueNoise(q2) * 2.0 - 1.0);
          return clamp(pow(r1, 3.8) * 0.58 + pow(r2, 4.2) * 0.42, 0.0, 1.0);
        }

        void main() {
          // Project fragment ray onto panorama cylinder R=15 for Aquarium (2) + Conservatory (3) + Pullman (4) + Velvet (5)
          // so arched windows, bronze columns, curtains & firebox masks have ZERO parallax drift across all camera angles!
          bool useRayProj = uMode > 1.5;
          bool isAqAtm = abs(uMode - 2.0) < 0.4;
          vec3 pRef = useRayProj ? atmProjectToPanorama(vAtmWorld) : vAtmWorld;
          float maxU = abs(uMode - 4.0) < 0.4 ? 0.952 : 0.995;
          float u;
          if (isAqAtm) {
            // [BUG-RM1-01] Sync 1:1 with panorama 2-bay Nautilus coordinates (uCenter=0.538, spanX=2.76, yBot=-0.76, ySpan=1.48) — KILLS milky white bayM box behind Gus's ear!
            float absAx = abs(pRef.x);
            float signAx = pRef.x >= 0.0 ? 1.0 : -1.0;
            float exAx = max(0.0, absAx - 1.44);
            float kAx = exp(-2.0 * exAx / 0.95);
            float compAx = signAx * (min(absAx, 1.44) + 0.32 * ((1.0 - kAx) / (1.0 + kAx)));
            u = clamp(0.538 + compAx / 2.76, 0.005, maxU);
          } else {
            u = useRayProj ? atmSoftKneeU(pRef.x, maxU) : (0.5 + vAtmWorld.x / 4.84);
          }
          float atmBaseY = abs(uMode - 1.0) < 0.4 ? -1.25
                         : (isAqAtm ? -0.76
                         : (abs(uMode - 3.0) < 0.4 ? -1.32 : -1.24));
          float atmSpanY = abs(uMode - 1.0) < 0.4 ? 1.88
                         : (isAqAtm ? 1.48
                         : (abs(uMode - 3.0) < 0.4 ? 2.30 : 2.20));
          float v = (pRef.y - atmBaseY) / atmSpanY;
          if (!useRayProj && (u < 0.005 || u > 0.995 || v < 0.01 || v > 1.15)) discard;
          if (useRayProj && (abs(pRef.x) > (isAqAtm ? 1.82 : 2.46) || v < 0.005 || v > 1.05)) discard;

          if (abs(uMode - 1.0) < 0.4) {
            // GRANDMA'S MORNING KITCHEN:
            // Crisp multi-layered diagonal 8:30 AM sunlit window mullion god-ray shafts streaming across kitchen air!
            float diag = u * 1.48 + v * 0.72;
            float beamA = pow(0.5 + 0.5 * sin(diag * 7.2 - uTime * 0.24), 2.8);
            float beamB = pow(0.5 + 0.5 * sin(diag * 13.0 + uTime * 0.19 + 1.4), 3.6);
            float godShaft = pow(max(0.0, sin((u * 2.15 + v * 0.92) * 5.2 - uTime * 0.14)), 4.0);
            // Soft centered window-originated morning sunbeam glow (clamped <= 0.14 alpha so warm plaster stays crisp!)
            float srcCenter = smoothstep(0.28, 0.42, u) * (1.0 - smoothstep(0.62, 0.76, u));
            float vertEnv = smoothstep(0.14, 0.40, v) * (1.0 - smoothstep(0.84, 1.06, v));
            float dustShimmer = 0.86 + 0.14 * sin(uTime * 0.9 + u * 6.0);
            float intensity = (beamA * 0.48 + beamB * 0.32 + godShaft * 0.38) * srcCenter * vertEnv * dustShimmer * 0.14;
            float windowBloom = srcCenter * smoothstep(0.26, 0.80, v) * (1.0 - smoothstep(0.86, 1.02, v)) * 0.045;
            float totalA = clamp((intensity + windowBloom) * uMoodA.w, 0.0, 0.14);
            if (totalA < 0.006) discard;
            vec3 sunCol = mix(vec3(1.0, 0.93, 0.76), vec3(1.10, 1.02, 0.84), godShaft * 0.5);
            gl_FragColor = vec4(sunCol, totalA);
          } else if (abs(uMode - 2.0) < 0.4) {
            // ABYSSAL AQUARIUM GALLERY ([BUG-RM1-01] FIX): Strictly inside the 2 real Nautilus glass bays (u=[0.09..0.542] & [0.742..0.906]),
            // ZERO caustic haze over the riveted iron bulkhead pier u=[0.55..0.735] behind Gus's ear & lanterns!
            float noAqFlank = 1.0 - smoothstep(1.48, 1.72, abs(pRef.x));
            float bayMain = smoothstep(0.088, 0.110, u) * (1.0 - smoothstep(0.525, 0.546, u));
            float bayRight = smoothstep(0.742, 0.760, u) * (1.0 - smoothstep(0.892, 0.908, u));
            float vertBay = smoothstep(0.130, 0.175, v) * (1.0 - smoothstep(0.735, 0.785, v));
            float bayMask = clamp(bayMain + bayRight, 0.0, 1.0) * vertBay * noAqFlank;
            if (bayMask < 0.01) discard;

            // Subtle, crisp deep-turquoise underwater caustic ribbons (never milky white!)
            vec2 caustUv = vec2(u * 9.5 + sin(v * 4.5 + uTime * 0.42) * 0.22, v * 5.8 - uTime * 0.14);
            float ribWeb = aqOrganicCaustic(caustUv, uTime);
            float sunShaft = pow(0.5 + 0.5 * sin((u + sin(v * 8.5 + uTime * 0.62) * 0.014) * 20.0 - v * 4.8 + uTime * 0.58), 4.0);
            float causticWeb = (ribWeb * 0.11 + sunShaft * 0.07) * smoothstep(0.14, 0.72, v);

            float totalA = clamp(causticWeb * uMoodA.z * bayMask, 0.0, 0.16);
            if (totalA < 0.008) discard;
            vec3 aqCol = mix(vec3(0.14, 0.68, 0.84), vec3(0.42, 0.88, 0.98), clamp(ribWeb * 0.65, 0.0, 1.0));
            gl_FragColor = vec4(aqCol, totalA);
          } else if (abs(uMode - 3.0) < 0.4) {
            // SUNLIT GLASS CONSERVATORY:
            // Dual-temperature volumetric magic: subtle warm hearth rim bloom around carved limestone mantel (preserving dark firebox contrast!) + crisp golden afternoon garden sunbeams on right!
            float flk = 0.58 + 0.24 * sin(uTime * 7.8) + 0.18 * cos(uTime * 13.1 + 0.9);
            float dHearth = length((vec2(u, v) - vec2(0.185, 0.170)) * vec2(1.45, 1.15));
            float insideDarkBox = smoothstep(0.095, 0.125, u) * (1.0 - smoothstep(0.260, 0.285, u))
                                * smoothstep(0.01, 0.06, v) * (1.0 - smoothstep(0.25, 0.30, v));
            float hearthBloom = pow(max(0.0, 1.0 - smoothstep(0.04, 0.36, dHearth)), 1.85) * flk * mix(0.115, 0.025, insideDarkBox);

            // Subtle cool blue-hour twilight window mist on right glasshouse arch (replaces clashing yellow daytime sunbeams!)
            float srcRight = smoothstep(0.56, 0.92, u);
            float vertR = smoothstep(0.16, 0.44, v) * (1.0 - smoothstep(0.86, 1.02, v));
            float twilightMist = srcRight * vertR * (0.88 + 0.12 * sin(uTime * 0.75 + u * 4.0)) * 0.028;

            float totalA = clamp(hearthBloom * uMoodA.x + twilightMist * uMoodA.w, 0.0, 0.22);
            if (totalA < 0.006) discard;
            float warmFrac = clamp(hearthBloom / max(0.001, hearthBloom + twilightMist), 0.0, 1.0);
            vec3 outCol = mix(vec3(0.46, 0.64, 0.88), vec3(1.0, 0.56, 0.16), warmFrac);
            gl_FragColor = vec4(outCol, totalA);
          } else if (abs(uMode - 4.0) < 0.4) {
            // RAINY ORIENT EXPRESS PULLMAN:
            // 1. Razor-slim, sparse, asymmetric glass rain rivulets strictly locked to exterior alpine glass panes
            //    (dual aperture + real vista cool-blue glass chroma gate -> 0.0% indoor rain on curtains or mahogany wood!)
            float noFlank = 1.0 - smoothstep(2.22, 2.32, abs(pRef.x));
            vec3 vistaPx = texture2D(uVistaMap, vec2(clamp(u, 0.005, 0.952), clamp(v, 0.005, 0.995))).rgb;
            float glassChroma = smoothstep(0.006, 0.036, vistaPx.b - max(vistaPx.r, vistaPx.g * 0.95));
            float winM = atmPullmanWindowMask(u, v) * noFlank * glassChroma;
            float sigCycleR = fract(uTime / 7.4);
            float sigTR = clamp((sigCycleR - 0.06) / 0.32, 0.0, 1.0);
            float sigEnvR = sin(sigTR * 3.14159265);
            sigEnvR *= sigEnvR;
            float sigUR = mix(0.94, 0.16, sigTR) - (v - 0.45) * 0.14;
            float sigGlassHit = exp(-pow((u - sigUR) / 0.13, 2.0)) * sigEnvR;

            float rainLayer = 0.0;
            float beadSpec = 0.0;
            if (winM > 0.01) {
              // Stage 10 Extension (step_48_shot_1 & step_59_shot_2 Pullman diagonal window scratch streaks KILLER):
              // Zero procedural tilted rain scratch-streaks & diagonal glint over the snowy alpine night window!
              float rainAcc = 0.0;
              float diagonalWindowGlint = 0.0;
              beadSpec = 0.0;
              rainLayer = 0.0;
            }

            // 2. Stage 10 [S10-CRITIC2-GFX-04] KILLER: Removed orphaned legacy (0.213, 0.577) sconceHalo fog blob & diagonal sconceBeam
            //    that floated over the rebuilt Pullman vista wood/window! Keep crisp exterior window rain & passing signal glints 100% pure!
            float totalSconce = 0.0;

            float totalA = clamp(rainLayer * uMoodA.y + totalSconce * uMoodB.x, 0.0, 0.68);
            if (totalA < 0.008) discard;
            vec3 rainCol = mix(vec3(0.54, 0.74, 0.94), vec3(0.94, 0.97, 1.0), clamp(beadSpec, 0.0, 1.0));
            // Rivulets catch warm amber refraction from left compartment sconce AND passing railway signal sweep!
            float amberRefract = clamp((1.0 - smoothstep(0.36, 0.54, u)) * 0.24 + sigGlassHit * 0.78, 0.0, 0.92);
            rainCol = mix(rainCol, vec3(1.0, 0.82, 0.48), amberRefract);
            float scWeight = clamp(totalSconce / max(0.001, rainLayer + totalSconce), 0.0, 1.0);
            vec3 finalCol = mix(rainCol, vec3(1.32, 0.92, 0.44), scWeight);
            gl_FragColor = vec4(finalCol, totalA);
          } else if (abs(uMode - 5.0) < 0.4) {
            // MIDNIGHT JAZZ & VELVET PARLOR (Asymmetric 1920s Manhattan Lounge):
            // 1. Stage 10 [S10-CRITIC2-GFX-04] KILLER: Removed orphaned legacy sconceBloom fog blobs (0.236/0.828) & diagonal jazzConeL/R streaks
            //    that floated across empty mahogany bookshelves & walls!
            float sconceBloom = 0.0;
            float jazzConeL = 0.0;
            float jazzConeR = 0.0;

            // 2. Calm cool indigo twilight mist strictly inside the 2 asymmetric Manhattan bay windows (ZERO polka-dots / ZERO loud wave slabs!)
            float vcWin = atmVelvetWindowMask(u, v);
            float harborWave = 0.5 + 0.5 * sin(u * 22.0 + uTime * 1.05 + sin(v * 18.0 - uTime * 0.6));
            float harborGlow = vcWin * smoothstep(0.220, 0.255, v) * (1.0 - smoothstep(0.330, 0.375, v))
                             * (0.045 + 0.065 * pow(harborWave, 2.6));
            float twilightMist = vcWin * smoothstep(0.38, 0.62, v) * (1.0 - smoothstep(0.72, 0.80, v))
                               * (0.028 + 0.016 * sin(u * 8.0 - uTime * 0.36));

            float totalA = clamp((sconceBloom + jazzConeL + jazzConeR + harborGlow) * uMoodB.x + twilightMist, 0.0, 0.46);
            if (totalA < 0.006) discard;
            vec3 warmCol = vec3(1.26, 0.90, 0.46);
            vec3 coolCol = vec3(0.38, 0.54, 0.88);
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
        uPortraitVista: this.portraitVistaUniform,
      },
      vertexShader: `
        attribute vec2 aLocal;
        attribute float aPropKind;
        attribute vec4 aPropParam;

        uniform float uTime;
        uniform vec3 uMantaPos;
        uniform float uMantaFacing;
        uniform float uPortraitVista;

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
          } else if (aPropKind < 14.5) {
            // 14 (Aquarium): Gently rising luminescent pelagic micro-bubbles / plankton motes inside sunlit glass tank!
            float ph = aPropParam.w;
            float riseCycle = fract(uTime * 0.085 + ph);
            pos.x += sin(uTime * 1.1 + ph * 6.283 + riseCycle * 5.0) * 0.045;
            pos.y += (riseCycle - 0.35) * 0.72;
            float envB = smoothstep(0.0, 0.16, riseCycle) * (1.0 - smoothstep(0.80, 1.0, riseCycle));
            vAlphaMul = 0.62 * envB;
            vTint = vec3(0.58, 1.18, 1.32);
          } else if (aPropKind < 20.5) {
            // 20 (Conservatory): Cross-fading, organically leaping hearth flames pinned STRICTLY inside Wide firebox (y >= -0.70m)!
            // Stage 10 [S10-CRITIC-GFX-02] Producer-flagged floor-flames KILLER:
            // Suppress Wide-mapped firebox quads in Portrait (uPortraitVista > 0.5) where firebox sits at different UV/Y
            // (Portrait vista shader already renders live flickering hearth firelight inside Portrait's firebox!) and clamp y >= -0.70m!
            float layerIdx = aPropParam.x;
            float ph = aPropParam.y;
            float tipWeight = pow(clamp(aLocal.y, 0.0, 1.0), 1.15);
            float lickX = sin(uTime * 8.4 - aLocal.y * 6.8 + ph * 2.3) * 0.022 * tipWeight
                        + cos(uTime * 13.2 - aLocal.y * 9.5 + layerIdx * 1.7) * 0.010 * tipWeight;
            float stretchY = sin(uTime * 7.2 + ph * 1.9) * 0.022 * tipWeight;
            pos.x += lickX;
            pos.y = max(-0.70, pos.y + stretchY);
            float cross = 0.5 + 0.5 * sin(uTime * 5.8 + ph * 2.0);
            float wideOnly = 1.0 - step(0.5, uPortraitVista);
            vAlphaMul = mix(0.48, 1.0, layerIdx < 0.5 ? cross : (1.0 - cross)) * aPropParam.w * wideOnly;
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
            // 23 (Conservatory): Tabletop brass hurricane lantern live luminous flickering wick flame at (+0.278, 0.0515, -0.264)
            vec3 base = aPropParam.xyz;
            float ph = aPropParam.w;
            float tip = clamp(aLocal.y, 0.0, 1.0);
            pos.x += sin(uTime * 9.8 + ph + tip * 3.5) * 0.0022 * tip;
            pos.y += (sin(uTime * 12.6 + ph) * 0.0024) * tip;
            float flicker = mix(0.88, 1.0, 0.5 + 0.5 * sin(uTime * 7.4 + ph * 2.0));
            vAlphaMul = flicker;
            vTint = vec3(1.68, 1.24, 0.68);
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
          } else if (aPropKind < 34.5) {
            // 34 (Pullman): Gently curling warm backlit Russian tea steam rising right out of the Portrait-safe left rail crystal glass!
            float ph = aPropParam.w;
            float rise = clamp(aLocal.y, 0.0, 1.0);
            float cycle = fract(uTime * 0.36 + ph);
            float curl = sin(uTime * 2.2 + rise * 5.2 + ph * 6.283) * 0.015 * rise;
            float drift = cos(uTime * 1.4 + rise * 3.8 + ph * 3.14) * 0.008 * rise;
            pos.x += curl + drift + rise * 0.010;
            pos.y += cycle * 0.028;
            pos.z += sin(uTime * 1.6 + rise * 4.0) * 0.006 * rise;
            float env = sin(cycle * 3.14159265) * (1.0 - smoothstep(0.68, 1.0, rise)) * smoothstep(0.0, 0.18, rise);
            vAlphaMul = 0.52 * env;
            vTint = vec3(1.06, 0.94, 0.78);
          } else if (aPropKind < 35.5) {
            // 35 (Pullman): Delicate warm 3000K golden air dust motes drifting lazily through the brass silk lamp cone!
            float ph = aPropParam.w;
            pos.x += sin(uTime * 0.42 + ph * 1.9) * 0.024;
            pos.y += cos(uTime * 0.31 + ph * 1.3) * 0.018;
            pos.z += sin(uTime * 0.27 + ph * 2.4) * 0.014;
            float glintM = 0.45 + 0.55 * sin(uTime * 1.75 + ph * 3.1);
            vAlphaMul = 0.62 * glintM;
            vTint = vec3(1.55, 1.15, 0.58);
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
          float aqZShift = abs(uMode - 2.0) < 0.4 ? 0.96 : 0.0;
          vec2 o = vec2(cameraPosition.x, cameraPosition.z - (12.45 + aqZShift));
          vec2 dxz = d.xz;
          float a = max(1e-5, dot(dxz, dxz));
          float b = dot(o, dxz);
          float c = dot(o, o) - 225.0;
          float disc = max(0.0, b * b - a * c);
          float t = (-b + sqrt(disc)) / a;
          return cameraPosition + d * t;
        }
        float livSoftKneeU(float wx, float maxU) {
          float isAqM = step(abs(uMode - 2.0), 0.4);
          float absWx = abs(wx);
          float signWx = wx >= 0.0 ? 1.0 : -1.0;
          float kneeStart = mix(2.32, 1.44, isAqM);
          float excessX = max(0.0, absWx - kneeStart);
          float exK = exp(-2.0 * excessX / mix(1.45, 0.95, isAqM));
          float softKnee = (1.0 - exK) / (1.0 + exK);
          float compressedX = signWx * (min(absWx, kneeStart) + mix(0.56, 0.32, isAqM) * softKnee);
          // [BUG-RM2-07A] Exact 1:1 parity with panorama uCenter=0.538, spanX=2.76 so Manta Ray & reef fish NEVER swim out of the tank onto solid walls!
          return clamp(mix(0.5, 0.538, isAqM) + compressedX / mix(4.84, 2.76, isAqM), 0.005, maxU);
        }
        float livPullmanRoundBox(vec2 p, vec2 b, float r) {
          vec2 q = abs(p) - b + vec2(r);
          return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
        }
        float livPullmanWindowMask(float u, float v) {
          float dML = livPullmanRoundBox((vec2(u, v) - vec2(0.486, 0.426)) * vec2(1.0, 0.5625), vec2(0.100, 0.141), 0.022);
          float curtainL = smoothstep(mix(0.380, 0.404, smoothstep(0.28, 0.68, v)), mix(0.386, 0.410, smoothstep(0.28, 0.68, v)), u);
          float paneML = (1.0 - smoothstep(-0.004, 0.004, dML)) * curtainL;

          float dMR = livPullmanRoundBox((vec2(u, v) - vec2(0.748, 0.426)) * vec2(1.0, 0.5625), vec2(0.100, 0.141), 0.022);
          float curtainR = 1.0 - smoothstep(mix(0.854, 0.844, smoothstep(0.46, 0.68, v)), mix(0.860, 0.850, smoothstep(0.46, 0.68, v)), u);
          float paneMR = (1.0 - smoothstep(-0.004, 0.004, dMR)) * curtainR;

          float farEdge = mix(0.048, 0.022, smoothstep(0.18, 0.68, v));
          float paneFL = smoothstep(0.004, 0.010, u) * (1.0 - smoothstep(farEdge - 0.006, farEdge + 0.002, u))
                       * smoothstep(0.165, 0.178, v) * (1.0 - smoothstep(0.674, 0.688, v));
          return clamp(max(max(paneML, paneMR), paneFL), 0.0, 1.0);
        }
        float livVelvetArchBay(float u, float v, float cx, float hw) {
          float rectMask = (1.0 - smoothstep(hw - 0.005, hw + 0.004, abs(u - cx)))
                         * smoothstep(0.220, 0.232, v) * (1.0 - smoothstep(0.675, 0.688, v));
          vec2 ad = vec2((u - cx) / hw, (v - 0.675) / 0.118);
          float archMask = (1.0 - smoothstep(0.95, 1.03, length(ad))) * smoothstep(0.665, 0.682, v);
          return clamp(max(rectMask, archMask), 0.0, 1.0);
        }
        float livVelvetWindowMask(float u, float v) {
          float curL = smoothstep(0.342, 0.352, u);
          float curR = 1.0 - smoothstep(0.748, 0.758, u);
          float bL = livVelvetArchBay(u, v, 0.432, 0.082) * curL;
          float bR = livVelvetArchBay(u, v, 0.668, 0.082) * curR;
          return clamp(max(bL, bR), 0.0, 1.0);
        }

        void main() {
          vec4 tex = texture2D(uAtlas, vUv);
          float alpha = tex.a * vAlphaMul;
          bool isConservLanternWick = abs(uMode - 3.0) < 0.4 && vKind > 22.5 && vKind < 23.5;
          bool isVelvetCandleWick = abs(uMode - 5.0) < 0.4 && vKind > 41.5;
          bool isProceduralSteamOrMote = (vKind > 13.5 && vKind < 14.5) || (vKind > 33.5 && vKind < 35.5);
          if (!isConservLanternWick && !isVelvetCandleWick && !isProceduralSteamOrMote && alpha < 0.015) discard;
          vec3 col = tex.rgb * vTint;

          if (vKind > 33.5 && vKind < 34.5) {
            // Delicate twin-filament backlit tea/coffee steam (kills smudged grey cotton-ball blob on Pullman!)
            float swayA = sin(vLocal.y * 6.8 - uTime * 2.2) * 0.13 + sin(vLocal.y * 13.5 - uTime * 3.4) * 0.04;
            float swayB = cos(vLocal.y * 5.4 - uTime * 1.8 + 1.4) * 0.15;
            float strandA = 1.0 - smoothstep(0.018, 0.145, abs(vLocal.x - 0.46 - swayA));
            float strandB = (1.0 - smoothstep(0.015, 0.115, abs(vLocal.x - 0.56 - swayB))) * 0.65;
            float ribbonX = clamp(strandA + strandB, 0.0, 1.0);
            float ribbonY = smoothstep(0.02, 0.24, vLocal.y) * (1.0 - smoothstep(0.58, 0.98, vLocal.y));
            float wispNoise = 0.52 + 0.48 * sin(vLocal.y * 12.0 - uTime * 3.0 + vLocal.x * 8.0);
            alpha = clamp(ribbonX * ribbonY * wispNoise * vAlphaMul * 0.36, 0.0, 0.28);
            if (alpha < 0.012) discard;
            vec3 steamBase = abs(uMode - 1.0) < 0.4 ? vec3(0.95, 0.97, 0.99) : vec3(0.96, 0.88, 0.76);
            vec3 steamTip = abs(uMode - 1.0) < 0.4 ? vec3(1.06, 1.05, 1.03) : vec3(1.12, 1.02, 0.88);
            col = mix(steamBase, steamTip, strandA) * vTint;
          } else if (vKind > 34.5 && vKind < 35.5) {
            // Stage 11 Producer P0 ("why do we have floating dots everywhere"): Discard ALL mid-air circular mote quads!
            discard;
          } else if (abs(uMode - 1.0) < 0.4) {
            if (vKind > 0.5 && vKind < 1.5) {
              // Strictly luminous backlit white morning vapor (never grey-brown chimney soot against cream beadboard!)
              col = vec3(0.98, 0.96, 0.92);
              alpha = clamp(alpha * 0.72, 0.0, 0.56);
            } else if (vKind > 1.5 && vKind < 2.5) {
              discard;
            }
          } else if (abs(uMode - 2.0) < 0.4) {
            // Strict camera-ray-projected Nautilus Aquarium 2-curved-arch glass bay occlusion mask:
            // Fish, Manta & Jellyfish swim strictly BEHIND the left-center bay (u=0.09..0.545) and right bay (u=0.735..0.908)
            // and NEVER bleed across the solid riveted copper-piped ship-lantern pier (u=0.55..0.735) or bottom basalt curb!
            vec3 pPanoAq = livProjectToPanorama(vWorldPos);
            float paneU = livSoftKneeU(pPanoAq.x, 0.995);
            float paneV = (pPanoAq.y - (-0.76)) / 1.48;
            float noAqFlank = 1.0 - smoothstep(1.50, 1.88, abs(pPanoAq.x));

            float mainBaySpan = abs((paneU - 0.318) / 0.228);
            float vTopMain = 0.812 - 0.082 * mainBaySpan * mainBaySpan;
            float bayMain = smoothstep(0.088, 0.102, paneU) * (1.0 - smoothstep(0.538, 0.552, paneU))
                          * (1.0 - smoothstep(vTopMain - 0.016, vTopMain + 0.004, paneV));

            float rightBaySpan = abs((paneU - 0.822) / 0.088);
            float vTopRight = 0.808 - 0.095 * rightBaySpan * rightBaySpan;
            float bayR = smoothstep(0.736, 0.748, paneU) * (1.0 - smoothstep(0.900, 0.914, paneU))
                       * (1.0 - smoothstep(vTopRight - 0.016, vTopRight + 0.004, paneV));

            // BUG-NS-CIRCLED-01 FIX: Strict bottom curb cutoff (paneV >= 0.132) + solid pier masking
            float glassMask = clamp(bayMain + bayR, 0.0, 1.0) * smoothstep(0.128, 0.160, paneV) * noAqFlank;
            if (vKind > 13.5 && vKind < 14.5) {
              discard;
            } else {
              alpha *= glassMask;
              if (alpha < 0.015) discard;

              // Gentle underwater deep-teal depth integration + subtle dancing caustic highlights across swimming creatures!
              float causticHit = pow(0.5 + 0.5 * sin(paneU * 26.0 - paneV * 8.0 + uTime * 1.45), 3.0);
              vec3 waterFog = vec3(0.04, 0.22, 0.31);
              float fogAmt = vKind > 12.5 ? 0.16 : (vKind > 11.5 ? 0.12 : 0.18);
              col = mix(col, waterFog, fogAmt);
              col += vec3(0.14, 0.42, 0.48) * causticHit * 0.24;
            }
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
            } else if (vKind > 20.5 && vKind < 21.5) {
              // Softly feather the right-anchored stem boundary (vLocal.x -> 1.0) so clipped fern edge never reads as a hard line
              alpha *= 1.0 - smoothstep(0.86, 1.0, vLocal.x);
              if (alpha < 0.015) discard;
            } else if (vKind > 21.5 && vKind < 22.5) {
              discard;
            } else if (vKind > 22.5 && vKind < 23.5) {
              // Tabletop hurricane lantern wick flame (Pass I fix!): unmistakable HDR luminous golden-amber teardrop flame + warm chimney aura!
              float tipSw = sin(uTime * 10.2 + vLocal.y * 5.0) * 0.065 * vLocal.y;
              vec2 fc = vec2(0.5 + tipSw, 0.42);
              float taper = mix(0.32, 0.082, clamp((vLocal.y - 0.14) / 0.70, 0.0, 1.0));
              vec2 fd = vec2((vLocal.x - fc.x) / max(0.04, taper), (vLocal.y - fc.y) / 0.40);
              float teardrop = 1.0 - smoothstep(0.18, 1.02, length(fd));
              float hotCore = 1.0 - smoothstep(0.0, 0.58, length((vLocal - vec2(fc.x, 0.34)) * vec2(3.1, 2.0)));
              float warmAura = pow(max(0.0, 1.0 - length((vLocal - vec2(0.5, 0.44)) * vec2(1.55, 1.38))), 1.75);
              float wickStem = (1.0 - smoothstep(0.025, 0.055, abs(vLocal.x - 0.5)))
                             * smoothstep(0.01, 0.04, vLocal.y)
                             * (1.0 - smoothstep(0.12, 0.17, vLocal.y));
              alpha = clamp((teardrop * 0.99 + warmAura * 0.64 + wickStem * 0.92) * vAlphaMul, 0.0, 1.0);
              if (alpha < 0.02) discard;
              col = mix(vec3(1.95, 0.78, 0.14), vec3(2.85, 1.82, 0.52), clamp(teardrop * 0.90, 0.0, 1.0));
              col = mix(col, vec3(3.45, 3.05, 2.25), hotCore * 0.94);
              col = mix(col, vec3(0.09, 0.06, 0.04), wickStem * (1.0 - hotCore * 0.85));
            }
          } else if (abs(uMode - 4.0) < 0.4) {
            // RAINY ORIENT EXPRESS PULLMAN:
            // ONLY subtle moonlit silver locomotive steam/mist wisps strictly behind window mullions (ZERO polka dots, lanterns, or pine stickers!)
            vec3 pPano = livProjectToPanorama(vWorldPos);
            float paneU = livSoftKneeU(pPano.x, 0.952);
            float paneV = (pPano.y - (-1.24)) / 2.20;
            float noFlank = 1.0 - smoothstep(2.24, 2.34, abs(pPano.x));
            float glassMask = livPullmanWindowMask(paneU, paneV) * noFlank;

            if (vKind > 32.5 && vKind < 33.5) {
              // Stage 10E Phase 1B (Critic step_50.png white smoke smudge above Cleo head KILLER):
              // Suppress locomotive window smoke plume quads so zero white smudge drifts over Cleo/Gus head crown!
              discard;
            } else if (vKind > 33.5 && vKind < 34.5) {
              // Soft feathered curling Russian tea steam ribbon rising off the left corner glass (warm lamp-kissed wisps!)
              float ribbonX = 1.0 - smoothstep(0.08, 0.48, abs(vLocal.x - 0.5 - sin(vLocal.y * 5.6 - uTime * 2.1) * 0.12));
              float ribbonY = smoothstep(0.0, 0.22, vLocal.y) * (1.0 - smoothstep(0.66, 1.0, vLocal.y));
              float wispNoise = 0.55 + 0.45 * sin(vLocal.y * 11.0 - uTime * 3.1 + vLocal.x * 6.0);
              alpha = clamp(ribbonX * ribbonY * wispNoise * vAlphaMul * 0.66, 0.0, 0.52);
              if (alpha < 0.012) discard;
              col = mix(vec3(0.86, 0.78, 0.66), vec3(1.05, 0.95, 0.80), ribbonX) * vTint;
            } else if (vKind > 34.5 && vKind < 35.5) {
              discard;
            } else {
              discard;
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
              discard;
            } else if (vKind > 41.5) {
              // Tabletop crystal votive candle flame: pure procedural luminous golden-amber teardrop core (zero muddy grey-brown sprite halo!)
              float tipSw = sin(uTime * 9.8 + vLocal.y * 5.2) * 0.07 * vLocal.y;
              vec2 fc = vec2(0.5 + tipSw, 0.34);
              float taper = mix(0.24, 0.055, clamp((vLocal.y - 0.16) / 0.72, 0.0, 1.0));
              vec2 fd = vec2((vLocal.x - fc.x) / max(0.04, taper), (vLocal.y - fc.y) / 0.38);
              float teardrop = 1.0 - smoothstep(0.20, 1.04, length(fd));
              float hotCore = 1.0 - smoothstep(0.0, 0.54, length((vLocal - vec2(fc.x, 0.28)) * vec2(3.8, 2.2)));
              float warmAura = pow(max(0.0, 1.0 - length((vLocal - vec2(0.5, 0.40)) * vec2(1.95, 1.55))), 2.2);
              alpha = clamp((teardrop * 0.96 + warmAura * 0.42) * vAlphaMul, 0.0, 1.0);
              if (alpha < 0.02) discard;
              col = mix(vec3(1.38, 0.68, 0.16), vec3(1.98, 1.52, 0.76), clamp(teardrop * 0.86, 0.0, 1.0));
              col = mix(col, vec3(2.35, 2.18, 1.70), hotCore * 0.88);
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
    this.pullmanAlpineTexUniform.value = this.vistaFallbackTex;
    this.pullmanAlpineReadyUniform.value = 0.0;
    this.flankLeftTexUniform.value = this.vistaFallbackTex;
    this.flankRightTexUniform.value = this.vistaFallbackTex;
    this.flankLeftReadyUniform.value = 0.0;
    this.flankRightReadyUniform.value = 0.0;
    if (this.activeVistaTex) {
      this.activeVistaTex.dispose();
      this.activeVistaTex = null;
    }
    if (this.activeAtlasTex) {
      this.activeAtlasTex.dispose();
      this.activeAtlasTex = null;
    }
    if (this.activePullmanAlpineTex) {
      this.activePullmanAlpineTex.dispose();
      this.activePullmanAlpineTex = null;
    }
    if (this.activeFlankLeftTex) {
      this.activeFlankLeftTex.dispose();
      this.activeFlankLeftTex = null;
    }
    if (this.activeFlankRightTex) {
      this.activeFlankRightTex.dispose();
      this.activeFlankRightTex = null;
    }
  }

  private hydrateImageOfflineSafe(url: string): Promise<HTMLImageElement | null> {
    const cached = this.imageCache.get(url);
    if (cached && cached.complete && cached.naturalWidth > 0) {
      return Promise.resolve(cached);
    }
    return loadOfflineSafeHtmlImage(withAssetVersion(url)).then((img) => {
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
  private activeUsePortraitVista: boolean | null = null;
  private backdropOnlyLatched = false;

  public setBackdropOnly(backdropOnly: boolean): void {
    this.backdropOnlyLatched = Boolean(backdropOnly);
    this.atmosphereMesh.visible = !backdropOnly;
    const isAqOrVelvetNoDecal =
      (this.activeWorldId === 'aquarium_slate' && this.portraitVistaUniform.value > 0.5) ||
      this.activeWorldId === 'velvet_club';
    this.livingMesh.visible = !backdropOnly && !isAqOrVelvetNoDecal;
  }

  /** Stage 4: Activates f/2.0 shallow-DOF studio bokeh & deepened background contrast inside PiP, Dual/3-Up Monitors & Diagonal Split passes. */
  public setStudioMonitorBackdrop(active: boolean): void {
    this.studioMonitorBackdropUniform.value = active ? 1.0 : 0.0;
  }

  /** Stage 4 Non-Cloned Studio Monitor Sightline Shift (world-X offset so West/North/East monitors frame distinct room views!). */
  public setMonitorBackdropShift(shiftX: number): void {
    this.monitorBackdropShiftUniform.value = Number.isFinite(shiftX) ? shiftX : 0.0;
  }

  public deactivate(): void {
    this.loadSeq += 1;
    this.activeWorldId = null;
    this.livingReady = false;
    this.modeUniform.value = 0;
    this.root.position.z = 0;
    this.root.visible = false;
    this.disposeActiveTextures();
  }

  private activateWorldImmediate(worldId: IndoorLivingWorldId, seq: number): boolean {
    const cfg = INDOOR_WORLD_CONFIGS[worldId];
    if (!cfg) {
      this.deactivate();
      return false;
    }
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
    // Stage 3 Portrait-First Room Positioning:
    // Pull BOTH Aquarium (+0.96m -> z=-1.59m) AND Velvet Club (+0.88m -> z=-1.67m) forward so rivals frame directly
    // against real sunlit Aquarium glass/lanterns & Manhattan twilight arched windows instead of distant floor tiles!
    const isPortraitNow =
      typeof window !== 'undefined' && (window.innerWidth || 1280) < (window.innerHeight || 800);
    const usePortraitVista = Boolean(isPortraitNow && cfg.portraitVistaUrl);
    this.activeUsePortraitVista = usePortraitVista;
    const resolvedVistaUrl = usePortraitVista && cfg.portraitVistaUrl ? cfg.portraitVistaUrl : cfg.vistaUrl;
    this.portraitVistaUniform.value = usePortraitVista ? 1.0 : 0.0;
    this.root.position.z =
      worldId === 'aquarium_slate'
        ? AQUARIUM_ROOT_Z_SHIFT
        : worldId === 'velvet_club' && usePortraitVista
          ? 0.88
          : 0;
    // Stage 13 [BUG-TESTER-30.2 + BUG-TESTER-52a]: Hide ungrounded Velvet votive dots & Conservatory displaced wide-floor flame decals!
    if ((worldId === 'aquarium_slate' && usePortraitVista) || worldId === 'velvet_club' || worldId === 'conservatory_hearth') {
      this.livingMesh.visible = false;
    } else {
      this.livingMesh.visible = !this.backdropOnlyLatched;
    }
    this.root.visible = true;

    // Hydrate vista & atlas textures (synchronously from RAM cache if already visited, else async offline-safe!)
    const cachedVistaImg = this.imageCache.get(resolvedVistaUrl);
    const cachedAtlasImg = this.imageCache.get(cfg.atlasUrl);
    if (cachedVistaImg && cachedVistaImg.complete && cachedVistaImg.naturalWidth > 0) {
      const tex = buildTextureFromImage(cachedVistaImg, this.maxAnisotropy);
      this.activeVistaTex = tex;
      this.vistaTexUniform.value = tex;
    } else {
      void this.hydrateImageOfflineSafe(resolvedVistaUrl).then((img) => {
        if (!img || this.disposed || this.loadSeq !== seq || this.activeWorldId !== worldId) return;
        const tex = buildTextureFromImage(img, this.maxAnisotropy);
        if (this.activeVistaTex) this.activeVistaTex.dispose();
        this.activeVistaTex = tex;
        this.vistaTexUniform.value = tex;
      });
    }

    if (cachedAtlasImg && cachedAtlasImg.complete && cachedAtlasImg.naturalWidth > 0) {
      const tex = buildTextureFromImage(cachedAtlasImg, this.maxAnisotropy);
      this.activeAtlasTex = tex;
      this.atlasTexUniform.value = tex;
    } else {
      void this.hydrateImageOfflineSafe(cfg.atlasUrl).then((img) => {
        if (!img || this.disposed || this.loadSeq !== seq || this.activeWorldId !== worldId) return;
        const tex = buildTextureFromImage(img, this.maxAnisotropy);
        if (this.activeAtlasTex) this.activeAtlasTex.dispose();
        this.activeAtlasTex = tex;
        this.atlasTexUniform.value = tex;
      });
    }

    if (cfg.alpineParallaxUrl) {
      const alpineUrl = cfg.alpineParallaxUrl;
      const cachedAlpineImg = this.imageCache.get(alpineUrl);
      if (cachedAlpineImg && cachedAlpineImg.complete && cachedAlpineImg.naturalWidth > 0) {
        const tex = buildTextureFromImage(cachedAlpineImg, this.maxAnisotropy, undefined, true);
        this.activePullmanAlpineTex = tex;
        this.pullmanAlpineTexUniform.value = tex;
        this.pullmanAlpineReadyUniform.value = 1.0;
      } else {
        void this.hydrateImageOfflineSafe(alpineUrl).then((img) => {
          if (!img || this.disposed || this.loadSeq !== seq || this.activeWorldId !== worldId) return;
          const tex = buildTextureFromImage(img, this.maxAnisotropy, undefined, true);
          if (this.activePullmanAlpineTex) this.activePullmanAlpineTex.dispose();
          this.activePullmanAlpineTex = tex;
          this.pullmanAlpineTexUniform.value = tex;
          this.pullmanAlpineReadyUniform.value = 1.0;
        });
      }
    }

    // Stage 3 Max-Push 360° Painted Left/Right Side-Wall Flanks (lazy-streamed per venue, ZERO 404s when unset!)
    if (cfg.flankLeftUrl) {
      const flUrl = cfg.flankLeftUrl;
      const cachedFl = this.imageCache.get(flUrl);
      if (cachedFl && cachedFl.complete && cachedFl.naturalWidth > 0) {
        const tex = buildTextureFromImage(cachedFl, this.maxAnisotropy);
        this.activeFlankLeftTex = tex;
        this.flankLeftTexUniform.value = tex;
        this.flankLeftReadyUniform.value = 1.0;
      } else {
        void this.hydrateImageOfflineSafe(flUrl).then((img) => {
          if (!img || this.disposed || this.loadSeq !== seq || this.activeWorldId !== worldId) return;
          const tex = buildTextureFromImage(img, this.maxAnisotropy);
          if (this.activeFlankLeftTex) this.activeFlankLeftTex.dispose();
          this.activeFlankLeftTex = tex;
          this.flankLeftTexUniform.value = tex;
          this.flankLeftReadyUniform.value = 1.0;
        });
      }
    }
    if (cfg.flankRightUrl) {
      const frUrl = cfg.flankRightUrl;
      const cachedFr = this.imageCache.get(frUrl);
      if (cachedFr && cachedFr.complete && cachedFr.naturalWidth > 0) {
        const tex = buildTextureFromImage(cachedFr, this.maxAnisotropy);
        this.activeFlankRightTex = tex;
        this.flankRightTexUniform.value = tex;
        this.flankRightReadyUniform.value = 1.0;
      } else {
        void this.hydrateImageOfflineSafe(frUrl).then((img) => {
          if (!img || this.disposed || this.loadSeq !== seq || this.activeWorldId !== worldId) return;
          const tex = buildTextureFromImage(img, this.maxAnisotropy);
          if (this.activeFlankRightTex) this.activeFlankRightTex.dispose();
          this.activeFlankRightTex = tex;
          this.flankRightTexUniform.value = tex;
          this.flankRightReadyUniform.value = 1.0;
        });
      }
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
    if (!cfg) {
      this.deactivate();
      return false;
    }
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
    if (!cfg) {
      this.deactivate();
      return false;
    }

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

  private syncViewportAspect(): void {
    if (this.disposed || !this.activeWorldId || typeof window === 'undefined') return;
    const worldId = this.activeWorldId;
    const cfg = INDOOR_WORLD_CONFIGS[worldId];
    if (!cfg) return;
    const isPortraitNow = (window.innerWidth || 1280) < (window.innerHeight || 800);
    const usePortraitVista = Boolean(isPortraitNow && cfg.portraitVistaUrl);
    if (this.activeUsePortraitVista === usePortraitVista) return;
    this.activeUsePortraitVista = usePortraitVista;
    this.portraitVistaUniform.value = usePortraitVista ? 1.0 : 0.0;
    this.root.position.z =
      worldId === 'aquarium_slate'
        ? AQUARIUM_ROOT_Z_SHIFT
        : worldId === 'velvet_club' && usePortraitVista
          ? 0.88
          : 0;
    const hideLiving = (worldId === 'aquarium_slate' && usePortraitVista) || worldId === 'velvet_club' || worldId === 'conservatory_hearth';
    this.livingMesh.visible = !this.backdropOnlyLatched && !hideLiving;
    const resolvedVistaUrl = usePortraitVista && cfg.portraitVistaUrl ? cfg.portraitVistaUrl : cfg.vistaUrl;
    const seq = this.loadSeq;
    const cachedVistaImg = this.imageCache.get(resolvedVistaUrl);
    if (cachedVistaImg && cachedVistaImg.complete && cachedVistaImg.naturalWidth > 0) {
      const tex = buildTextureFromImage(cachedVistaImg, this.maxAnisotropy);
      if (this.activeVistaTex) this.activeVistaTex.dispose();
      this.activeVistaTex = tex;
      this.vistaTexUniform.value = tex;
    } else {
      void this.hydrateImageOfflineSafe(resolvedVistaUrl).then((img) => {
        if (!img || this.disposed || this.loadSeq !== seq || this.activeWorldId !== worldId) return;
        const tex = buildTextureFromImage(img, this.maxAnisotropy);
        if (this.activeVistaTex) this.activeVistaTex.dispose();
        this.activeVistaTex = tex;
        this.vistaTexUniform.value = tex;
      });
    }
  }

  public update(elapsedSec: number): void {
    this.syncViewportAspect();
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

  public setLensBlur(amount01: number): void {
    this.lensBlurUniform.value = THREE.MathUtils.clamp(amount01, 0, 1);
  }

  public setClutchSpotlight(level01: number): void {
    this.clutchLevelUniform.value = THREE.MathUtils.clamp(Number.isFinite(level01) ? level01 : 0, 0, 1);
  }

  public setVictorySpectacle(intensity01: number, elapsedSec: number): void {
    this.victorySpectacleUniform.value.set(
      THREE.MathUtils.clamp(Number.isFinite(intensity01) ? intensity01 : 0, 0, 1),
      Number.isFinite(elapsedSec) ? elapsedSec : 0,
      0,
      intensity01 > 0.005 ? 1 : 0,
    );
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
