import * as THREE from 'three';
import type { CanonicalWorldId, Suit } from '../../core/types';
import { withAssetVersion } from '../assetVersion';

export type PbrSurfaceKind =
  | 'wood_grain'
  | 'park_cedar'
  | 'burled_wood'
  | 'linen_weave'
  | 'veined_slate'
  | 'honed_stone'
  | 'pebbled_leather'
  | 'pullman_baize'
  | 'pullman_silk'
  | 'wool_baize'
  | 'brushed_metal'
  | 'smooth_ceramic';

export interface PbrTextureSet {
  map: THREE.Texture | null;
  normalMap: THREE.Texture | null;
  roughnessMap?: THREE.Texture | null;
  roughness: number;
  metalness: number;
  normalScale: number;
}

interface CuratedPbrAssetUrls {
  albedo?: string;
  normal?: string;
  roughness?: string;
  contrast: number;
  warmth: [number, number, number];
  linearGrainBlend?: boolean;
  preserveColor?: boolean;
  liftToNeutralMean?: number;
  roughnessDirect?: boolean;
  repeat?: [number, number];
}

const CURATED_PBR_SETS: Partial<Record<PbrSurfaceKind, CuratedPbrAssetUrls>> = {
  park_cedar: {
    // Stage 4 Wave 4.3 Warm Oiled Honey-Walnut Cedar Planks (`01b`/`04b` TARGET: kills reddish-plum cherry bias, pops golden walnut grain!)
    albedo: './art/worlds_v2/park_bench/cedar_planks_albedo.webp',
    normal: './art/worlds_v2/park_bench/cedar_planks_normal.webp',
    contrast: 1.50,
    warmth: [0.88, 1.08, 0.86],
    preserveColor: true,
    repeat: [1.65, 1.65],
  },
  pebbled_leather: {
    albedo: './textures/pebbled_leather_albedo.webp',
    normal: './textures/pebbled_leather_normal.webp',
    roughness: './textures/pebbled_leather_roughness.webp',
    contrast: 0.78,
    warmth: [1.0, 1.0, 1.0],
    preserveColor: true,
    roughnessDirect: true,
    repeat: [4.8, 3.8],
  },
  pullman_baize: {
    // Stage 4 Rich Jewel-Emerald Woven Wool Baize + Gleaming Antique-Gold Filigree (03c TARGET!)
    albedo: './textures/pullman_baize_albedo.webp',
    normal: './textures/pullman_baize_normal.webp',
    roughness: './textures/pullman_baize_roughness.webp',
    contrast: 1.40,
    warmth: [0.94, 1.06, 0.96],
    preserveColor: true,
    roughnessDirect: true,
    repeat: [1.0, 1.0],
  },
  pullman_silk: {
    albedo: './textures/pullman_silk_albedo.webp',
    normal: './textures/pullman_silk_normal.webp',
    roughness: './textures/pullman_silk_roughness.webp',
    contrast: 0.85,
    warmth: [1.0, 1.0, 1.0],
    preserveColor: true,
    roughnessDirect: true,
    repeat: [1.0, 1.0],
  },
  wood_grain: {
    // Real artist-authored 1024px oiled antique espresso-walnut cathedral hardwood grain + bump normal + satin clearcoat roughness!
    albedo: './textures/walnut_rail_albedo.webp',
    normal: './textures/walnut_rail_normal.webp',
    roughness: './textures/walnut_rail_roughness.webp',
    contrast: 1.08,
    warmth: [1.04, 0.94, 0.84],
    preserveColor: true,
    liftToNeutralMean: 0.36,
    repeat: [3.0, 3.0],
  },
  burled_wood: {
    albedo: './textures/conservatory_mahogany_albedo.webp',
    normal: './textures/conservatory_mahogany_normal.webp',
    roughness: './textures/walnut_wood_roughness.webp',
    contrast: 0.92,
    warmth: [1.04, 0.99, 0.95],
    preserveColor: true,
    repeat: [2.2, 2.2],
  },
  brushed_metal: {
    albedo: './textures/antique_brass.jpg',
    normal: './textures/antique_brass_normal.webp',
    roughness: './textures/antique_brass_roughness.webp',
    contrast: 0.84,
    warmth: [1.02, 1.0, 0.96],
    preserveColor: true,
    liftToNeutralMean: 0.84,
    repeat: [4.0, 4.0],
  },
  linen_weave: {
    albedo: './textures/kitchen_linen_albedo.webp',
    normal: './textures/kitchen_linen_normal.webp',
    roughness: './textures/card_linen_roughness.webp',
    contrast: 0.90,
    warmth: [1.0, 1.01, 1.0],
    preserveColor: true,
    repeat: [4.6, 4.6],
  },
  wool_baize: {
    albedo: './textures/velvet_baize_albedo.webp',
    normal: './textures/velvet_baize_normal.webp',
    roughness: './textures/felt_baize_roughness.webp',
    contrast: 0.92,
    warmth: [0.99, 1.02, 0.99],
    preserveColor: true,
    repeat: [5.2, 5.2],
  },
  veined_slate: {
    // Stage 4 Deep Marine Teal-Emerald Woven Wool Baize + Sunlit Antique-Gold Filigree (02b TARGET: kills milky faded grey-teal!)
    albedo: './textures/aquarium_baize_albedo.webp',
    normal: './textures/aquarium_baize_normal.webp',
    roughness: './textures/aquarium_baize_roughness.webp',
    contrast: 1.24,
    warmth: [0.92, 1.05, 1.06],
    preserveColor: true,
    roughnessDirect: true,
    repeat: [1.0, 1.0],
  },
  honed_stone: {
    albedo: './textures/aquarium_slate_albedo.webp',
    normal: './textures/aquarium_slate_normal.webp',
    contrast: 0.76,
    warmth: [1.01, 1.0, 0.98],
    preserveColor: true,
    liftToNeutralMean: 0.86,
    repeat: [3.8, 3.8],
  },
};

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp01((x - e0) / Math.max(1e-6, e1 - e0));
  return t * t * (3 - 2 * t);
}

function hash2d(ix: number, iy: number, seed: number): number {
  let n = (ix * 374761393 + iy * 668265263 + seed * 1442695041) | 0;
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function valueNoiseTileable(x: number, y: number, period: number, seed: number): number {
  const fx = ((x % period) + period) % period;
  const fy = ((y % period) + period) % period;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = fx - x0;
  const ty = fy - y0;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);
  const x1 = (x0 + 1) % period;
  const y1 = (y0 + 1) % period;

  const v00 = hash2d(x0, y0, seed);
  const v10 = hash2d(x1, y0, seed);
  const v01 = hash2d(x0, y1, seed);
  const v11 = hash2d(x1, y1, seed);
  const ix0 = v00 + (v10 - v00) * sx;
  const ix1 = v01 + (v11 - v01) * sx;
  return ix0 + (ix1 - ix0) * sy;
}

function fbmTileable(u: number, v: number, basePeriod: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let p = basePeriod;
  for (let o = 0; o < octaves; o += 1) {
    sum += amp * valueNoiseTileable(u * p, v * p, p, seed + o * 97);
    norm += amp;
    amp *= 0.5;
    p *= 2;
  }
  return sum / Math.max(1e-5, norm);
}

function configureTiledTexture(
  tex: THREE.Texture,
  isColor: boolean,
  anisotropy: number,
  repeatX = 2.0,
  repeatY = 2.0,
): void {
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
}

function buildNormalFromHeight(
  height: Float32Array,
  size: number,
  strength: number,
  anisotropy: number,
  repeatX = 2.0,
  repeatY = 2.0,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);

  for (let y = 0; y < size; y += 1) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x += 1) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const tl = height[ym * size + xm];
      const tc = height[ym * size + x];
      const tr = height[ym * size + xp];
      const ml = height[y * size + xm];
      const mr = height[y * size + xp];
      const bl = height[yp * size + xm];
      const bc = height[yp * size + x];
      const br = height[yp * size + xp];

      const dx = ((tr + 2 * mr + br) - (tl + 2 * ml + bl)) * 0.25 * strength;
      const dy = ((bl + 2 * bc + br) - (tl + 2 * tc + tr)) * 0.25 * strength;
      let nx = -dx;
      let ny = dy;
      let nz = 1.0;
      const invLen = 1.0 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;
      const o = (y * size + x) * 4;
      img.data[o] = Math.round((nx * 0.5 + 0.5) * 255);
      img.data[o + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      img.data[o + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      img.data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(c);
  configureTiledTexture(tex, false, anisotropy, repeatX, repeatY);
  return tex;
}

function buildInitialFallbackSet(
  kind: PbrSurfaceKind,
  anisotropy: number,
  size = 256,
): PbrTextureSet {
  if (kind === 'smooth_ceramic') {
    const height = new Float32Array(64 * 64);
    for (let y = 0; y < 64; y += 1) {
      for (let x = 0; x < 64; x += 1) {
        height[y * 64 + x] = valueNoiseTileable(x, y, 64, 401) * 0.12;
      }
    }
    const normalMap = buildNormalFromHeight(height, 64, 0.45, anisotropy, 2.0, 2.0);
    return {
      map: null,
      normalMap,
      roughness: 0.30,
      metalness: 0.02,
      normalScale: 0.06,
    };
  }

  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const height = new Float32Array(size * size);

  let roughness = 0.78;
  let metalness = 0.02;
  let normalStrength = 1.8;
  let normalScale = 0.22;

  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      let lum = 0.88;
      let rTint = 1.0;
      let gTint = 1.0;
      let bTint = 1.0;
      let hVal = 0.5;

      if (kind === 'pullman_baize') {
        roughness = 0.89;
        normalStrength = 2.2;
        normalScale = 0.62;
        const nap = fbmTileable(u, v, 42, 3, 173);
        hVal = nap;
        lum = 0.42 + (nap - 0.5) * 0.12;
        rTint = 0.24;
        gTint = 0.76;
        bTint = 0.48;
      } else if (kind === 'pebbled_leather') {
        roughness = 0.72;
        normalStrength = 2.6;
        normalScale = 0.72;
        const pebble = fbmTileable(u, v, 36, 3, 167);
        const hideCrease = fbmTileable(u, v, 10, 2, 193);
        const dome = Math.pow(pebble, 0.86);
        hVal = dome * 0.72 + hideCrease * 0.28;
        lum = 0.84 + (dome - 0.5) * 0.14 + (hideCrease - 0.5) * 0.06;
        rTint = 1.02;
        gTint = 0.99;
        bTint = 0.96;
      } else if (kind === 'pullman_silk') {
        roughness = 0.52;
        metalness = 0.04;
        normalStrength = 2.4;
        normalScale = 0.68;
        const pleat = 0.5 + 0.5 * Math.cos(u * 28 * Math.PI * 2);
        const vUp = 1.0 - v;
        const isTrim = vUp < 0.11 || vUp > 0.90;
        const bulb = Math.exp(-Math.pow((vUp - 0.40) / 0.34, 2));
        hVal = isTrim ? 0.82 : 0.25 + pleat * 0.65;
        lum = isTrim ? 0.68 : (0.64 + 0.22 * bulb) * (0.72 + 0.28 * pleat);
        rTint = isTrim ? 0.96 : 1.0;
        gTint = isTrim ? 0.72 : 0.68;
        bTint = isTrim ? 0.30 : 0.28;
      } else if (kind === 'brushed_metal') {
        roughness = 0.26;
        metalness = 0.90;
        normalStrength = 1.5;
        normalScale = 0.52;
        const brush = valueNoiseTileable(u * 16, v * 128, 128, 277);
        const patina = fbmTileable(u, v, 6, 3, 307);
        hVal = brush * 0.55 + patina * 0.45;
        lum = 0.88 + (brush - 0.5) * 0.08 + (patina - 0.5) * 0.08;
        rTint = 1.02;
        gTint = 1.0;
        bTint = 0.95;
      } else if (kind === 'linen_weave') {
        roughness = 0.90;
        normalStrength = 2.1;
        normalScale = 0.58;
        const warp = Math.sin(u * size * Math.PI * 0.5) * 0.5 + 0.5;
        const weft = Math.sin(v * size * Math.PI * 0.5) * 0.5 + 0.5;
        const slub = fbmTileable(u, v, 24, 3, 53);
        const fine = valueNoiseTileable(u * 96, v * 96, 96, 71);
        hVal = fine * 0.50 + slub * 0.32 + (warp * 0.09 + weft * 0.09);
        lum = 0.86 + (fine - 0.5) * 0.07 + (slub - 0.5) * 0.05;
      } else if (kind === 'wool_baize') {
        roughness = 0.92;
        normalStrength = 1.9;
        normalScale = 0.56;
        const fiber = valueNoiseTileable(u * 128, v * 128, 128, 211);
        const brush = fbmTileable(u, v, 16, 3, 239);
        hVal = fiber * 0.65 + brush * 0.35;
        lum = 0.86 + (fiber - 0.5) * 0.08 + (brush - 0.5) * 0.06;
      } else if (kind === 'veined_slate') {
        // North Star 02b matte marine-teal wool baize fallback (roughness >= 0.94, metalness 0.0 -> zero glossy plastic!)
        roughness = 0.94;
        metalness = 0.0;
        normalStrength = 1.9;
        normalScale = 0.44;
        const fiber = valueNoiseTileable(u * 128, v * 128, 128, 211);
        const brush = fbmTileable(u, v, 16, 3, 239);
        hVal = fiber * 0.65 + brush * 0.35;
        lum = 0.85 + (fiber - 0.5) * 0.08 + (brush - 0.5) * 0.06;
      } else if (kind === 'honed_stone') {
        roughness = 0.58;
        normalStrength = 1.6;
        normalScale = 0.55;
        const baseStone = fbmTileable(u, v, 8, 4, 89);
        const vein = Math.max(0, 1.0 - Math.abs(fbmTileable(u + baseStone * 0.08, v, 6, 3, 131) - 0.5) * 26);
        hVal = baseStone * 0.88 - vein * 0.08;
        lum = 0.85 + (baseStone - 0.5) * 0.10 + vein * 0.09;
      } else {
        // Straight planed linear timber grain for wood_grain / park_cedar (and initial fallback for burled_wood)
        // [BUG-S3-C3-03 FIX]: Deep weathered matte cedar (roughness 0.76, normalScale 1.25) matching 01b_park_hector_TARGET.jpg!
        roughness = kind === 'park_cedar' ? 0.76 : kind === 'burled_wood' ? 0.58 : 0.68;
        normalStrength = kind === 'park_cedar' ? 2.6 : 1.7;
        normalScale = kind === 'park_cedar' ? 1.25 : kind === 'burled_wood' ? 0.58 : 0.55;
        // Warp along X (plank length!) with fine hardwood vessel pores
        const wave = fbmTileable(u, v, 6, 3, 17) * 0.08;
        const ribbon = fbmTileable(u * 0.35, v * 2.4 + wave, 12, 4, 19);
        const pores = valueNoiseTileable(u * 128, v * 32, 128, 29);
        hVal = ribbon * 0.64 + pores * 0.36;
        lum = 0.85 + (ribbon - 0.5) * 0.13 + (pores - 0.5) * 0.06;
        rTint = 1.03;
        gTint = 0.99;
        bTint = 0.95;
      }

      height[y * size + x] = hVal;
      const o = (y * size + x) * 4;
      img.data[o] = Math.max(0, Math.min(255, Math.round(lum * rTint * 255)));
      img.data[o + 1] = Math.max(0, Math.min(255, Math.round(lum * gTint * 255)));
      img.data[o + 2] = Math.max(0, Math.min(255, Math.round(lum * bTint * 255)));
      img.data[o + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const specRep = CURATED_PBR_SETS[kind]?.repeat;
  const repX = specRep ? specRep[0] : 2.0;
  const repY = specRep ? specRep[1] : 2.0;
  const map = new THREE.CanvasTexture(c);
  configureTiledTexture(map, true, anisotropy, repX, repY);

  const normalMap = buildNormalFromHeight(height, size, normalStrength, anisotropy, repX, repY);
  return { map, normalMap, roughness, metalness, normalScale };
}

async function loadImageAsync(url: string): Promise<HTMLImageElement | null> {
  if (typeof Image === 'undefined') return null;

  const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
  if (isOffline) {
    // Offline PWA path: resolve from Service Worker CacheStorage if previously cached,
    // without firing uncached network requests that trigger ERR_INTERNET_DISCONNECTED!
    if (typeof caches !== 'undefined' && typeof caches.match === 'function') {
      try {
        let resp = await caches.match(url);
        if (!resp && typeof window !== 'undefined' && window.location?.href) {
          resp = await caches.match(new URL(url, window.location.href).href);
        }
        if (resp && resp.ok) {
          const blob = await resp.blob();
          let imgSrc = '';
          let usedObjUrl = false;
          if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
            try {
              imgSrc = URL.createObjectURL(blob);
              usedObjUrl = true;
            } catch {
              usedObjUrl = false;
            }
          }
          if (!imgSrc) {
            const ab =
              typeof blob.arrayBuffer === 'function'
                ? await blob.arrayBuffer()
                : await new Response(blob).arrayBuffer();
            const bytes = new Uint8Array(ab);
            let bin = '';
            for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
            imgSrc = `data:${blob.type || 'image/jpeg'};base64,${btoa(bin)}`;
          }
          return await new Promise<HTMLImageElement | null>((resolve) => {
            const img = new Image();
            const cleanup = () => {
              if (usedObjUrl) {
                try {
                  URL.revokeObjectURL(imgSrc);
                } catch {
                  // ignore
                }
              }
            };
            img.onload = () => {
              cleanup();
              resolve(img);
            };
            img.onerror = () => {
              cleanup();
              resolve(null);
            };
            img.src = imgSrc;
          });
        }
      } catch {
        return null;
      }
    }
    return null;
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = withAssetVersion(url);
  });
}

export class SurfacePbrLibrary {
  private readonly cache = new Map<PbrSurfaceKind, PbrTextureSet>();
  private readonly boundMaterials = new Map<PbrSurfaceKind, Set<THREE.MeshStandardMaterial>>();
  private readonly loadingKinds = new Set<PbrSurfaceKind>();
  private floorPbrWorld: CanonicalWorldId | null = null;
  private floorPbrSet: PbrTextureSet | null = null;
  private boundFloorMat: THREE.MeshStandardMaterial | null = null;
  private floorUpgradeSeq = 0;
  private rugCache = new Map<CanonicalWorldId, THREE.CanvasTexture>();
  private contactShadowCache = new Map<CanonicalWorldId, THREE.CanvasTexture>();
  private floorCache = new Map<string, THREE.CanvasTexture>();
  private readonly maxAnisotropy: number;
  private disposed = false;
  private readonly dappleTimeUniform = { value: 0 };
  private readonly dappleStrengthUniform = { value: 0 };
  // 0 = legacy, 1 = park_bench, 2 = kitchen_morning, 3 = aquarium_slate, 4 = conservatory_hearth, 5 = pullman_express, 6 = velvet_club
  private readonly playfieldWorldModeUniform = { value: 0 };
  private readonly parkPokerBaizeUniform = { value: 0.0 };
  private readonly seatOccFlagsUniform = { value: new THREE.Vector4(0, 0, 0, 0) };
  private readonly hideParkCornerPropsUniform = { value: new THREE.Vector2(0, 0) };
  private readonly suppressTabletopPropAoUniform = { value: 0.0 };
  // Zero-draw-call Crazy Eights woven chalk baize suit watermark (0=none, 1=spades, 2=hearts, 3=diamonds, 4=clubs)
  private readonly baizeWatermarkSuitUniform = { value: 0.0 };
  private readonly baizeWatermarkFourColorUniform = { value: 0.0 };
  private activeBaizeWatermarkSuit: Suit | null = null;
  // Stage 11: Zero-draw-call Hearts Broken crimson-ruby felt perimeter vignette (0..1)
  private readonly heartsBrokenPulseUniform = { value: 0.0 };
  private targetHeartsBrokenPulse = 0.0;
  // Stage 11 Round 2: Zero-draw-call Crazy Eights Action Club Reverse (CW/CCW) brushed-velvet specular ring sweep!
  private readonly directionSweepStateUniform = { value: new THREE.Vector3(1.0, 1.0, 0.0) }; // (age01, dirSign, strength)
  private directionSweepAgeSec = 1.0;
  private directionSweepDurationSec = 0.76;
  private directionSweepDirSign = 1.0;
  private directionSweepStrength = 0.0;
  // Zero-draw-call damped Table-Cam / tactical inspect felt highlight bloom (0..1)
  private readonly feltTacticalBloomUniform = { value: 0.0 };
  private targetFeltTacticalBloom = 0.0;
  private readonly pebbledLeatherLoadedUniform = { value: 0.0 };
  // (linen_weave, veined_slate, burled_wood, wool_baize) -> 1.0 once full-color curated photographic PBR map finishes loading!
  private readonly curatedPlayfieldLoadedUniform = { value: new THREE.Vector4(0, 0, 0, 0) };
  // Zero-draw-call expanding radial felt slam impact shockwave (x=wx, y=wz, z=age01, w=strength)
  private readonly feltImpactStateUniform = { value: new THREE.Vector4(0, 0, 1.0, 0.0) };
  private readonly feltImpactColorUniform = { value: new THREE.Color(1.45, 1.12, 0.56) };
  private feltImpactAgeSec = 1.0;
  private feltImpactDurationSec = 0.58;
  private feltImpactStrength = 0.0;
  private readonly dappleHookedMaterials = new WeakSet<THREE.Material>();
  private readonly parkWoodHookedMaterials = new WeakSet<THREE.Material>();
  private readonly indoorWoodHookedMaterials = new WeakSet<THREE.Material>();
  private readonly metalCausticHookedMaterials = new WeakSet<THREE.Material>();
  private readonly aquariumDialHookedMaterials = new WeakSet<THREE.Material>();
  private readonly pullmanCupHookedMaterials = new WeakSet<THREE.Material>();
  private readonly pullmanTeaHookedMaterials = new WeakSet<THREE.Material>();
  private readonly aquariumTumblerHookedMaterials = new WeakSet<THREE.Material>();
  private readonly conservatoryWaxHookedMaterials = new WeakSet<THREE.Material>();
  private readonly crystalGlassHookedMaterials = new WeakSet<THREE.Material>();
  private readonly pullmanSilkHookedMaterials = new WeakSet<THREE.Material>();

  constructor(maxAnisotropy = 4) {
    this.maxAnisotropy = Math.max(1, maxAnisotropy);
  }

  public setSunDappleState(enabled: boolean, elapsedSec?: number): void {
    this.dappleStrengthUniform.value = enabled ? 1.0 : 0.0;
    if (enabled) {
      this.playfieldWorldModeUniform.value = 1.0;
    } else if (this.playfieldWorldModeUniform.value === 1.0) {
      this.playfieldWorldModeUniform.value = 0.0;
    }
    if (typeof elapsedSec === 'number') {
      this.dappleTimeUniform.value = elapsedSec;
    }
  }

  /**
   * North Star 04b Park 6-Max Tournament Table Upgrade:
   * Enables recessed deep emerald-forest outdoor baize + crisp antique-gold Art-Deco filigree corner inlays
   * framed inside a thick rounded oiled-walnut/cedar brass-studded rail during 6-Max Poker on Park Bench
   * (while keeping 01b weathered 5-plank oiled cedar for Classic games!).
   */
  public setParkPokerBaizeMode(active: boolean): void {
    this.parkPokerBaizeUniform.value = active ? 1.0 : 0.0;
  }

  public setLivingPlayfieldMode(worldId: CanonicalWorldId, elapsedSec?: number): void {
    const isPark = worldId === 'park_bench';
    this.dappleStrengthUniform.value = isPark ? 1.0 : 0.0;
    this.playfieldWorldModeUniform.value =
      worldId === 'park_bench'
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
    if (typeof elapsedSec === 'number') {
      this.dappleTimeUniform.value = elapsedSec;
    }
  }

  public setSeatOccupancyFlags(
    northOccupied: boolean,
    westOccupied: boolean,
    eastOccupied: boolean,
    isPortraitTuck: boolean,
  ): void {
    this.seatOccFlagsUniform.value.set(
      northOccupied ? 1.0 : 0.0,
      westOccupied ? 1.0 : 0.0,
      eastOccupied ? 1.0 : 0.0,
      isPortraitTuck ? 1.0 : 0.0,
    );
  }

  public setHideParkCornerProps(hideWestCorner: boolean, hideEastCorner: boolean): void {
    this.hideParkCornerPropsUniform.value.set(hideWestCorner ? 1.0 : 0.0, hideEastCorner ? 1.0 : 0.0);
  }

  public setSuppressTabletopPropAo(suppress: boolean): void {
    this.suppressTabletopPropAoUniform.value = suppress ? 1.0 : 0.0;
  }

  public setCrazyEightsBaizeWatermark(suit: Suit | null): void {
    this.activeBaizeWatermarkSuit = suit;
    this.baizeWatermarkSuitUniform.value =
      suit === 'spades'
        ? 1.0
        : suit === 'hearts'
          ? 2.0
          : suit === 'diamonds'
            ? 3.0
            : suit === 'clubs'
              ? 4.0
              : 0.0;
  }

  public getCrazyEightsBaizeWatermark(): Suit | null {
    return this.activeBaizeWatermarkSuit;
  }

  public setFourColorSuits(enabled: boolean): void {
    this.baizeWatermarkFourColorUniform.value = enabled ? 1.0 : 0.0;
  }

  public getFourColorSuits(): boolean {
    return this.baizeWatermarkFourColorUniform.value > 0.5;
  }

  public setHeartsBroken(broken: boolean): void {
    this.targetHeartsBrokenPulse = broken ? 1.0 : 0.0;
  }

  public getHeartsBrokenValue(): number {
    return this.heartsBrokenPulseUniform.value;
  }

  public triggerDirectionReverseShimmer(direction: 1 | -1, strength = 0.85): void {
    this.directionSweepAgeSec = 0;
    this.directionSweepDurationSec = 0.76;
    this.directionSweepDirSign = direction < 0 ? -1.0 : 1.0;
    this.directionSweepStrength = THREE.MathUtils.clamp(strength, 0.1, 1.0);
    this.directionSweepStateUniform.value.set(0.0, this.directionSweepDirSign, this.directionSweepStrength);
  }

  public getDirectionReverseShimmerStrength(): number {
    return this.directionSweepStateUniform.value.z;
  }

  public setFeltTacticalBloom(active: boolean): void {
    this.targetFeltTacticalBloom = active ? 1.0 : 0.0;
  }

  public triggerFeltImpactRipple(
    wx: number,
    wz: number,
    r = 1.45,
    g = 1.12,
    b = 0.56,
    strength01 = 0.85,
  ): void {
    const s = clamp01(Number.isFinite(strength01) ? strength01 : 0.8);
    if (s <= 0.01) return;
    this.feltImpactAgeSec = 0;
    this.feltImpactDurationSec = 0.54 + s * 0.14;
    this.feltImpactStrength = s;
    this.feltImpactColorUniform.value.setRGB(r, g, b);
    this.feltImpactStateUniform.value.set(
      Number.isFinite(wx) ? wx : 0,
      Number.isFinite(wz) ? wz : 0,
      0,
      s,
    );
  }

  public getFeltImpactStrength(): number {
    return this.feltImpactStateUniform.value.w;
  }

  public tickPlayfieldEffects(deltaSec: number): void {
    const dt = Number.isFinite(deltaSec) && deltaSec > 0 ? Math.min(0.1, deltaSec) : 0.016;
    const lerpA = 1.0 - Math.exp(-8.5 * dt);
    const cur = this.feltTacticalBloomUniform.value;
    const diff = this.targetFeltTacticalBloom - cur;
    this.feltTacticalBloomUniform.value = Math.abs(diff) < 0.002 ? this.targetFeltTacticalBloom : cur + diff * lerpA;

    const curHb = this.heartsBrokenPulseUniform.value;
    const diffHb = this.targetHeartsBrokenPulse - curHb;
    this.heartsBrokenPulseUniform.value =
      Math.abs(diffHb) < 0.002 ? this.targetHeartsBrokenPulse : curHb + diffHb * lerpA;

    if (this.feltImpactStrength > 0.001) {
      this.feltImpactAgeSec += dt;
      const age01 = clamp01(this.feltImpactAgeSec / Math.max(0.1, this.feltImpactDurationSec));
      if (age01 >= 1.0) {
        this.feltImpactStrength = 0;
        this.feltImpactStateUniform.value.z = 1.0;
        this.feltImpactStateUniform.value.w = 0.0;
      } else {
        this.feltImpactStateUniform.value.z = age01;
        this.feltImpactStateUniform.value.w = this.feltImpactStrength * (1.0 - age01) * (1.0 - age01);
      }
    }

    if (this.directionSweepStrength > 0.001) {
      this.directionSweepAgeSec += dt;
      const age01 = clamp01(this.directionSweepAgeSec / Math.max(0.1, this.directionSweepDurationSec));
      if (age01 >= 1.0) {
        this.directionSweepStrength = 0;
        this.directionSweepStateUniform.value.set(1.0, this.directionSweepDirSign, 0.0);
      } else {
        const env = Math.sin(age01 * Math.PI) * (1.0 - age01 * 0.35);
        this.directionSweepStateUniform.value.set(age01, this.directionSweepDirSign, this.directionSweepStrength * env);
      }
    }
  }

  public getFeltTacticalBloomValue(): number {
    return this.feltTacticalBloomUniform.value;
  }

  public getFeltTacticalBloomTarget(): number {
    return this.targetFeltTacticalBloom;
  }

  private ensurePlayfieldSunDappleShader(mat: THREE.MeshStandardMaterial): void {
    if (this.dappleHookedMaterials.has(mat)) return;
    this.dappleHookedMaterials.add(mat);
    const prevCompile = mat.onBeforeCompile;
    mat.onBeforeCompile = (shader, renderer) => {
      if (prevCompile) {
        prevCompile(shader, renderer);
      }
      shader.uniforms.uDappleTime = this.dappleTimeUniform;
      shader.uniforms.uDappleStrength = this.dappleStrengthUniform;
      shader.uniforms.uPlayfieldWorldMode = this.playfieldWorldModeUniform;
      shader.uniforms.uParkPokerBaize = this.parkPokerBaizeUniform;
      shader.uniforms.uSeatOccFlags = this.seatOccFlagsUniform;
      shader.uniforms.uHideParkCornerProps = this.hideParkCornerPropsUniform;
      shader.uniforms.uSuppressTabletopPropAo = this.suppressTabletopPropAoUniform;
      shader.uniforms.uBaizeWatermarkSuit = this.baizeWatermarkSuitUniform;
      shader.uniforms.uBaizeWatermarkFourColor = this.baizeWatermarkFourColorUniform;
      shader.uniforms.uHeartsBrokenPulse = this.heartsBrokenPulseUniform;
      shader.uniforms.uDirectionSweepState = this.directionSweepStateUniform;
      shader.uniforms.uFeltTacticalBloom = this.feltTacticalBloomUniform;
      shader.uniforms.uPebbledLeatherLoaded = this.pebbledLeatherLoadedUniform;
      shader.uniforms.uCuratedPlayfieldLoaded = this.curatedPlayfieldLoadedUniform;
      shader.uniforms.uFeltImpactState = this.feltImpactStateUniform;
      shader.uniforms.uFeltImpactColor = this.feltImpactColorUniform;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           varying vec3 vPlayfieldDapplePos;
           varying vec2 vPlayfieldLocalPos;
           varying vec3 vPlayfieldWorldNormal;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           vPlayfieldDapplePos = (modelMatrix * vec4(transformed, 1.0)).xyz;
           vPlayfieldLocalPos = transformed.xz;
           vPlayfieldWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uDappleTime;
           uniform float uDappleStrength;
           uniform float uPlayfieldWorldMode;
           uniform float uParkPokerBaize;
           uniform vec4 uSeatOccFlags;
           uniform vec2 uHideParkCornerProps;
           uniform float uSuppressTabletopPropAo;
           uniform float uBaizeWatermarkSuit;
           uniform float uBaizeWatermarkFourColor;
           uniform float uHeartsBrokenPulse;
           uniform vec3 uDirectionSweepState;
           uniform float uFeltTacticalBloom;
           uniform float uPebbledLeatherLoaded;
           uniform vec4 uCuratedPlayfieldLoaded;
           uniform vec4 uFeltImpactState;
           uniform vec3 uFeltImpactColor;
           varying vec3 vPlayfieldDapplePos;
           varying vec2 vPlayfieldLocalPos;
           varying vec3 vPlayfieldWorldNormal;
           float gCedarRawMapLuma = 0.20;
           float gCedarFiberRidge = 0.5;
           float gCedarShadFactor = 1.0;
           float gInParkBaize = 0.0;
           vec3 gRawPlayfieldMapRgb = vec3(1.0);

           float pfHash21(vec2 p) {
             p = fract(p * vec2(123.34, 456.21));
             p += dot(p, p + 45.32);
             return fract(p.x * p.y);
           }
           float pfNoise(vec2 p) {
             vec2 i = floor(p);
             vec2 f = fract(p);
             vec2 u = f * f * (3.0 - 2.0 * f);
             return mix(
               mix(pfHash21(i), pfHash21(i + vec2(1.0, 0.0)), u.x),
               mix(pfHash21(i + vec2(0.0, 1.0)), pfHash21(i + vec2(1.0, 1.0)), u.x),
               u.y
             );
           }
           float pfWillowDapple(vec2 xz, float t) {
             vec2 drift = vec2(t * 0.09, -t * 0.05);
             vec2 warp = vec2(
               pfNoise(xz * 1.15 + drift + vec2(3.1, 1.7)),
               pfNoise(xz * 1.15 - drift * 0.7 + vec2(7.4, 5.2))
             ) - 0.5;
             vec2 q = xz * 1.75 + warp * 1.15 + drift;
             float n1 = pfNoise(q);
             float n2 = pfNoise(q * 2.15 + vec2(11.3, 4.8) - drift * 1.4);
             float raw = n1 * 0.64 + n2 * 0.36;
             return smoothstep(0.32, 0.72, raw);
           }
           float pfSegDist(vec2 p, vec2 a, vec2 b) {
             vec2 pa = p - a;
             vec2 ba = b - a;
             float h = clamp(dot(pa, ba) / max(1e-5, dot(ba, ba)), 0.0, 1.0);
             return length(pa - ba * h);
           }
           float pfSuitWatermarkMask(vec2 xz, float suitCode) {
             // Stage 11: Refined woven-chalk suit sigil centered cleanly in open mid-felt (z=-0.012) completely clear of
             // BOTH upper Stock/Discard (z=-0.12) AND Hero's foreground hand arc!
             vec2 u = vec2(xz.x, -(xz.y + 0.012)) / 0.056;
             float rQ = length(u);
             if (rQ > 1.24) return 0.0;
             float dSuit = 1.0;
             if (abs(suitCode - 1.0) < 0.4) {
               // Spades
               vec2 s = vec2(abs(u.x), -u.y + 0.08);
               float sLobe = length(s - vec2(0.27, 0.20)) - 0.31;
               float sTip = max(s.x * 0.86 - (s.y + 0.62) * 0.64, s.y - 0.22);
               float stemW = mix(0.055, 0.22, clamp((-u.y - 0.16) / 0.50, 0.0, 1.0));
               float stem = max(abs(u.x) - stemW, max(-u.y - 0.64, u.y + 0.14));
               dSuit = min(min(sLobe, sTip), stem);
             } else if (abs(suitCode - 2.0) < 0.4) {
               // Hearts (smooth-min lobe-to-tip blend eliminates cusp stairstepping up close on Velvet Club baize!)
               vec2 h = vec2(abs(u.x), u.y + 0.06);
               float hLobe = length(h - vec2(0.28, 0.22)) - 0.34;
               float hTip = max(h.x * 0.86 - (h.y + 0.62) * 0.64, h.y - 0.24);
               float hk = clamp(0.5 + 0.5 * (hTip - hLobe) / 0.075, 0.0, 1.0);
               dSuit = mix(hTip, hLobe, hk) - 0.075 * hk * (1.0 - hk);
             } else if (abs(suitCode - 3.0) < 0.4) {
               // Diamonds
               vec2 ap = abs(u);
               dSuit = pow(ap.x * 1.18 + 0.0001, 0.86) + pow(ap.y * 0.92 + 0.0001, 0.86) - 0.72;
             } else if (abs(suitCode - 4.0) < 0.4) {
               // Clubs
               float cTop = length(u - vec2(0.0, 0.34)) - 0.27;
               float cSide = length(vec2(abs(u.x), u.y) - vec2(0.27, -0.02)) - 0.26;
               float cCore = length(u - vec2(0.0, 0.04)) - 0.16;
               float stemW = mix(0.055, 0.22, clamp((-u.y - 0.16) / 0.50, 0.0, 1.0));
               float cStem = max(abs(u.x) - stemW, max(-u.y - 0.64, u.y + 0.14));
               dSuit = min(min(cTop, cSide), min(cCore, cStem));
             }
             // Screen-space derivative anti-aliasing keeps chalk suit emblems buttery-smooth at every zoom level!
             float aaSuit = max(0.032, fwidth(dSuit) * 1.55);
             float fillM = 1.0 - smoothstep(-aaSuit, aaSuit, dSuit);
             return clamp(fillM * 0.65, 0.0, 1.0);
           }`,
        )
        .replace(
          '#include <map_fragment>',
          `#ifdef USE_MAP
             vec2 cedarUv = vMapUv;
             if (uDappleStrength > 0.01) {
               // Unique per-plank grain offset so none of the 5 cedar planks share identical stretched streaks!
               float pIdxMap = floor((vPlayfieldDapplePos.z + 0.372) / 0.1488);
               cedarUv += vec2(pfHash21(vec2(pIdxMap, 1.7)) * 0.73, pfHash21(vec2(pIdxMap, 4.3)) * 0.41);
             }
             vec4 sampledDiffuseColor = texture2D( map, cedarUv );
             // Capture TRUE linear albedo-map grain luminance & full RGB BEFORE vertex-color darkening!
             gRawPlayfieldMapRgb = sampledDiffuseColor.rgb;
             gCedarRawMapLuma = dot(sampledDiffuseColor.rgb, vec3(0.299, 0.587, 0.114));
             diffuseColor *= sampledDiffuseColor;
           #endif`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           if (uDappleStrength > 0.01) {
             vec2 p = vPlayfieldDapplePos.xz;
             float upMask = smoothstep(0.45, 0.90, vPlayfieldWorldNormal.y);
             float plankIdx = clamp(floor((p.y + 0.372) / 0.1488), 0.0, 4.0);
             float plankSeed = pfHash21(vec2(plankIdx, 9.13));

             // 1. Hand-planed Western Red Cedar cathedral wood-grain & fine pore relief unique to each plank (North Star 01b/04b!)
             float grainWarp = pfNoise(vec2(p.x * 2.4 + plankSeed * 7.1, p.y * 12.0 + plankSeed * 3.7)) * 0.65;
             float ringPhase = (p.y * 54.0 + plankSeed * 19.0) + sin(p.x * 4.8 + plankSeed * 6.2) * 2.1 + grainWarp * 3.2;
             float cathedral = 0.5 + 0.5 * sin(ringPhase);
             float fineFibers = pfNoise(vec2(p.x * 16.0 + plankSeed * 13.0, p.y * 145.0));
             gCedarFiberRidge = clamp(cathedral * 0.64 + fineFibers * 0.36, 0.0, 1.0);
             // Rich weathered honey-cedar vs deep toasted-walnut latewood grain contrast (01b Hector!)
             vec3 grainMod = mix(vec3(0.70, 0.48, 0.28), vec3(1.44, 1.14, 0.72), gCedarFiberRidge);
             diffuseColor.rgb *= mix(vec3(1.0), grainMod, upMask * 0.96);

             // 2. Deep 3D beveled 5-plank shadow grooves + warm golden sunward chamfer catchlights + bolt countersink AO
             float dSeam = min(
               min(abs(p.y + 0.2232), abs(p.y + 0.0744)),
               min(abs(p.y - 0.0744), abs(p.y - 0.2232))
             );
             float seamGroove = 1.0 - smoothstep(0.0022, 0.0115, dSeam);
             // Sun at +X, +Y, -Z illuminates the +Z-facing lip of each groove (just south of the seam!)
             float lipA = exp(-pow((p.y + 0.2232 - 0.0068) / 0.0048, 2.0));
             float lipB = exp(-pow((p.y + 0.0744 - 0.0068) / 0.0048, 2.0));
             float lipC = exp(-pow((p.y - 0.0744 - 0.0068) / 0.0048, 2.0));
             float lipD = exp(-pow((p.y - 0.2232 - 0.0068) / 0.0048, 2.0));
             float seamCatch = (lipA + lipB + lipC + lipD) * upMask * 1.65;

             // Recessed dark-wood countersink contact collars around all 10 bronze carriage bolts (x = +-0.422, plank centers)
             float plankCenterZ = -0.2976 + plankIdx * 0.1488;
             float dBolt = min(length(p - vec2(-0.422, plankCenterZ)), length(p - vec2(0.422, plankCenterZ)));
             float boltRecess = (1.0 - smoothstep(0.0082, 0.0175, dBolt)) * upMask;
             float dBoltCast = min(
               length(p - (vec2(-0.422, plankCenterZ) + vec2(-0.004, 0.003))),
               length(p - (vec2(0.422, plankCenterZ) + vec2(-0.004, 0.003)))
             );
             float boltCast = (1.0 - smoothstep(0.0075, 0.0155, dBoltCast)) * upMask;

             // Subtle warm weathered edge burnish along outer tabletop rim bevels
             float rimEdge = max(smoothstep(0.420, 0.458, abs(p.x)), smoothstep(0.336, 0.368, abs(p.y)));
             float sunwardBevel = smoothstep(0.10, 0.85, dot(normalize(vPlayfieldWorldNormal), normalize(vec3(0.41, 0.85, -0.32))));

             // 3. Wave 4.3 Warm Golden-Hour Oiled Honey-Walnut Sunbeam (kills reddish-plum cherry skew -> authentic 01b golden cedar!)
             float dapple = pfWillowDapple(p, uDappleTime);
             float diagSunShaft = smoothstep(-0.24, 0.26, p.x - p.y * 0.68);
             float warmSunMix = clamp(dapple * 0.50 + diagSunShaft * 0.50, 0.0, 1.0);
             vec3 canopyMod = mix(vec3(0.62, 0.60, 0.46), vec3(1.22, 1.18, 0.86), warmSunMix);

             // 4. Per-pixel tabletop contact AO rings & forward-left directional cast shadows (-0.474, +0.368)
             float propShad = 1.0;
             // Portrait-safe left tartan cloth, scorecard & compass (-0.284, -0.298)
             if (uHideParkCornerProps.x < 0.5) {
               vec2 dc = p - vec2(-0.284, -0.298);
               float cMatAo = 1.0 - smoothstep(0.050, 0.080, max(abs(dc.x), abs(dc.y)));
               float cMatCast = 1.0 - smoothstep(0.052, 0.084, max(abs(dc.x + 0.014), abs(dc.y - 0.011)));
               propShad *= (1.0 - cMatAo * 0.54) * (1.0 - cMatCast * 0.30);
             }

             // Portrait-safe vintage thermos (+0.258, -0.304) & speckled-enamel camp mug (+0.326, -0.286)
             if (uHideParkCornerProps.y < 0.5) {
               vec2 tBase = vec2(0.258, -0.304);
               vec2 tTip = tBase + vec2(-0.072, 0.056);
               float tAo = 1.0 - smoothstep(0.018, 0.038, length(p - tBase));
               float tCast = 1.0 - smoothstep(0.017, 0.036, pfSegDist(p, tBase, tTip));
               propShad *= (1.0 - tAo * 0.66) * (1.0 - tCast * 0.46);

               vec2 mBase = vec2(0.326, -0.286);
               vec2 mTip = mBase + vec2(-0.036, 0.028);
               float mAo = 1.0 - smoothstep(0.029, 0.052, length(p - mBase));
               float mCast = 1.0 - smoothstep(0.026, 0.049, pfSegDist(p, mBase, mTip));
               propShad *= (1.0 - mAo * 0.64) * (1.0 - mCast * 0.40);
             }

             // 4b. Soft Directional Analytic Character-to-Tabletop Cast Shadows along golden-hour sun vector (-0.474, +0.368)!
             // Physically grounds occupied North, West & East rivals onto the sunlit cedar planks (0 extra draw calls!)
             float rivalShad = 1.0;
             if (uSeatOccFlags.x > 0.5) {
               // North rival torso & card-fan soft directional shadow projecting forward-left onto rear cedar planks
               vec2 nBase = vec2(0.0, -0.42);
               vec2 nTip = nBase + vec2(-0.22, 0.17);
               float nTorso = 1.0 - smoothstep(0.11, 0.28, pfSegDist(p, nBase, nTip));
               float nEdgeAo = (1.0 - smoothstep(-0.38, -0.20, p.y)) * (1.0 - smoothstep(0.14, 0.34, abs(p.x)));
               rivalShad *= (1.0 - nTorso * 0.40) * (1.0 - nEdgeAo * 0.42);
             }
             if (uSeatOccFlags.z > 0.5) {
               // East rival (sunward right side) casts a rich soft torso + elbow + card-fan shadow across right cedar planks!
               float eSeatX = uSeatOccFlags.w > 0.5 ? 0.56 : 0.63;
               vec2 eBase = vec2(eSeatX, -0.14);
               vec2 eTip = eBase + vec2(-0.40, 0.30);
               float eTorso = 1.0 - smoothstep(0.11, 0.30, pfSegDist(p, eBase, eTip));
               float eArmAo = smoothstep(0.28, 0.46, p.x) * (1.0 - smoothstep(0.15, 0.32, abs(p.y + 0.05)));
               rivalShad *= (1.0 - eTorso * 0.44) * (1.0 - eArmAo * 0.30);
             }
             if (uSeatOccFlags.y > 0.5) {
               // West rival soft arm & card-fan near-rim ambient shadow hugging the left edge of the planks
               float wRimAo = (1.0 - smoothstep(-0.46, -0.28, p.x)) * (1.0 - smoothstep(0.15, 0.31, abs(p.y + 0.04)));
               rivalShad *= (1.0 - wRimAo * 0.30);
             }

             // VS1-FINAL-05 + DEFECT-LIVE-1802-C1 + e04 FIX: Compute Park emerald baize mask across BOTH flat planks AND
             // tilted 45-deg beveled cedar plank groove walls (baizeTopMask) so ZERO plank grooves ever bleed into 04b Park emerald baize!
             float baizeTopMask = smoothstep(0.25, 0.55, vPlayfieldWorldNormal.y) * smoothstep(-0.025, -0.006, vPlayfieldDapplePos.y);
             vec2 pLocalPre = vPlayfieldLocalPos;
             vec2 qBaizePre = abs(pLocalPre) - vec2(0.352, 0.262);
             float dBaizePre = length(max(qBaizePre, 0.0)) + min(max(qBaizePre.x, qBaizePre.y), 0.0) - 0.042;
             float preInBaize = uParkPokerBaize > 0.5 ? (1.0 - smoothstep(-0.005, 0.005, dBaizePre)) * baizeTopMask : 0.0;
             float effPropShad = mix(propShad, 1.0, preInBaize);
             float combinedShad = effPropShad * rivalShad;
             gCedarShadFactor = clamp(combinedShad * (1.0 - seamGroove * (1.0 - preInBaize) * 0.75) * (0.45 + 0.55 * dapple), 0.10, 1.0);

             // Subtle hand-worn center patina on oiled cedar tabletop (natural whether center cards are present or empty!)
             float centerWellAo = (1.0 - smoothstep(0.08, 0.28, length((p - vec2(0.0, 0.0)) * vec2(0.85, 1.25)))) * 0.07;

             diffuseColor.rgb *= canopyMod;
             if (uParkPokerBaize > 0.5 && baizeTopMask > 0.05) {
               // North Star 04b Park 6-Max Outdoor Tournament Table:
               // Recessed deep forest-emerald baize + antique-gold Art-Deco corner filigree scroll inlays & betting lines
               // framed inside a rounded oiled-walnut/cedar rail with antique-brass corner brackets!
               // BUG-PLAY-03B + e04 FIX: Use unscaled local XZ (pLocal) + baizeTopMask so BOTH flat planks AND beveled plank grooves
               // flatten 100% seamlessly into taut matte emerald baize on steep Portrait & Landscape cameras!
               vec2 pLocal = vPlayfieldLocalPos;
               vec2 qBaize = abs(pLocal) - vec2(0.352, 0.262);
               float dBaize = length(max(qBaize, 0.0)) + min(max(qBaize.x, qBaize.y), 0.0) - 0.042;
               float inBaize = 1.0 - smoothstep(-0.005, 0.005, dBaize);
               gInParkBaize = inBaize * baizeTopMask;
               float railGroove = 1.0 - smoothstep(0.002, 0.015, abs(dBaize));
               float railHighlight = exp(-pow((dBaize - 0.022) / 0.018, 2.0)) * (0.45 + 0.55 * dapple);
               float pBaizeNap = pfNoise(p * 185.0) * 0.55 + pfNoise(p * 38.0 + vec2(2.3, 6.1)) * 0.45;
               vec3 emeraldBase = mix(vec3(0.015, 0.068, 0.054), vec3(0.032, 0.114, 0.090), pBaizeNap) * canopyMod;
               float aaB = max(0.0009, fwidth(dBaize) * 1.4);
               float goldBorderA = 1.0 - smoothstep(0.0008, 0.0022 + aaB, abs(dBaize + 0.022));
               float goldBorderB = 1.0 - smoothstep(0.0006, 0.0017 + aaB, abs(dBaize + 0.032));
               float cornerMask = smoothstep(0.24, 0.34, abs(pLocal.x)) * smoothstep(0.16, 0.24, abs(pLocal.y));
               float cornerFiligree = (1.0 - smoothstep(0.001, 0.0032 + aaB, abs(dBaize + 0.045 + sin((pLocal.x + pLocal.y) * 58.0) * 0.007))) * cornerMask;
               float goldMask = clamp(goldBorderA + goldBorderB * 0.68 + cornerFiligree * 0.90, 0.0, 1.0) * inBaize;
               vec3 antiqueGold = vec3(0.38, 0.29, 0.12) * (0.86 + 0.28 * dapple);
               vec3 baizeCol = mix(emeraldBase, antiqueGold, goldMask * 0.78);
               vec3 walnutRail = diffuseColor.rgb * vec3(0.76, 0.62, 0.52) * (1.0 + railHighlight * 0.36);
               float brassStrap = (1.0 - smoothstep(0.004, 0.011, abs(abs(pLocal.x) - 0.34))) * smoothstep(0.28, 0.32, abs(pLocal.y)) * (1.0 - inBaize);
               walnutRail = mix(walnutRail, vec3(0.36, 0.26, 0.11) * (0.85 + 0.30 * dapple), brassStrap * 0.78);
               vec3 tourneySurface = mix(walnutRail, baizeCol, inBaize) * (1.0 - railGroove * 0.48);
               diffuseColor.rgb = mix(diffuseColor.rgb, tourneySurface, baizeTopMask);
             } else {
               // Stage 5 C3 (01b_park_hector_TARGET.jpg + Plate 15 warm honey-cedar tone): warm slightly purplish-grey planks into rich golden-hour cedar!
               diffuseColor.rgb *= mix(vec3(1.0), vec3(1.08, 1.01, 0.90), upMask * 0.85);
               diffuseColor.rgb *= mix(1.0, 0.28, seamGroove * upMask);
               diffuseColor.rgb *= (1.0 - boltRecess * 0.52) * (1.0 - boltCast * 0.28);
               diffuseColor.rgb += vec3(0.056, 0.035, 0.014) * seamCatch * (0.45 + 0.55 * dapple);
               diffuseColor.rgb += vec3(0.048, 0.030, 0.011) * rimEdge * sunwardBevel * 0.72;
             }
             // Apply cool-tinted outdoor shadow color on rival & prop cast shadows
             vec3 rivalCoolTint = mix(vec3(0.84, 0.88, 0.96), vec3(1.0), rivalShad);
             diffuseColor.rgb *= combinedShad * rivalCoolTint * (1.0 - centerWellAo);
           } else if (abs(uPlayfieldWorldMode - 2.0) < 0.4) {
             // GRANDMA'S MORNING KITCHEN: Direct full-color 1024px hand-loomed herringbone sage-linen tablecloth + sunlit 8:30 AM diagonal morning sunbeam + prop & rival shadows!
             vec2 p = vPlayfieldDapplePos.xz;
             float upMask = smoothstep(0.45, 0.90, vPlayfieldWorldNormal.y);
             if (uCuratedPlayfieldLoaded.x > 0.5) {
               // Wave 4.3 Provençal Heritage Olive-Forest Woven Linen (kills washed-out pale mint-grey -> >= 10:1 card pop + rich tactile weave!)
               #if defined( USE_COLOR_ALPHA ) || defined( USE_COLOR )
                 float isBorderStripe = smoothstep(0.06, 0.16, vColor.r - vColor.g * 0.65) + smoothstep(0.28, 0.52, dot(vColor.rgb, vec3(0.33)));
                 vec3 directLinen = mix(gRawPlayfieldMapRgb * vec3(0.44, 0.56, 0.43), diffuseColor.rgb * 1.18, clamp(isBorderStripe, 0.0, 1.0));
               #else
                 vec3 directLinen = gRawPlayfieldMapRgb * vec3(0.44, 0.56, 0.43);
               #endif
               diffuseColor.rgb = mix(diffuseColor.rgb, directLinen, upMask);
             }
             // 1. Multi-scale woven linen yarn texture readable on 448x998 mobile (deepened warp/weft twill + woven cream selvedge hem!)
             float warpMacro = sin(p.x * 138.0 + pfNoise(p * 18.0) * 1.4) * 0.5 + 0.5;
             float weftMacro = sin(p.y * 138.0 + pfNoise(p * 18.0 + vec2(4.2, 1.7)) * 1.4) * 0.5 + 0.5;
             float threadX = pfNoise(vec2(p.x * 168.0, p.y * 20.0));
             float threadY = pfNoise(vec2(p.x * 20.0, p.y * 168.0));
             float slubMacro = pfNoise(p * 26.0 + vec2(2.1, 4.7));
             float crossWeave = (warpMacro * 0.34 + weftMacro * 0.34 + threadX * 0.16 + threadY * 0.16) - 0.5;
             float weaveTex = 0.90 + crossWeave * 0.34 + (slubMacro - 0.5) * 0.18;
             // Authentic French kitchen linen cream-oatmeal woven border stripe along outer runner selvedges (x = +-0.354)
             float dSelvA = min(abs(p.x + 0.354), abs(p.x - 0.354));
             float dSelvB = min(abs(p.x + 0.340), abs(p.x - 0.340));
             float selvStripe = ((1.0 - smoothstep(0.0022, 0.0052, dSelvA)) + (1.0 - smoothstep(0.0012, 0.0032, dSelvB)) * 0.72) * upMask;
             float dHem = min(abs(p.x + 0.369), abs(p.x - 0.369));
             float hemGroove = (1.0 - smoothstep(0.001, 0.0045, dHem)) * upMask;
             diffuseColor.rgb *= mix(1.0, weaveTex, upMask) * (1.0 - hemGroove * 0.28);
             diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.56, 0.53, 0.42) * weaveTex, clamp(selvStripe * 0.54, 0.0, 0.54));

             // 2. Sculpted 8:30 AM diagonal golden morning window sunbeam & crisp mullion shadow contrast streaming from upper-left!
             float beamDiag = p.x * 1.42 - p.y * 0.88;
             float paneLight = smoothstep(-0.35, 0.45, sin(beamDiag * 3.1 + 0.42 - uDappleTime * 0.12));
             float leafShimmer = 0.86 + 0.14 * pfNoise(p * 6.5 + vec2(uDappleTime * 0.18, -uDappleTime * 0.12));
             float leftWindowGrad = 1.0 - smoothstep(-0.36, 0.44, p.x * 0.88 + p.y * 0.28);
             float morningBeam = (0.34 + 0.66 * paneLight) * leftWindowGrad * leafShimmer * upMask;
             vec3 morningMod = mix(vec3(0.74, 0.80, 0.86), vec3(1.26, 1.18, 0.96), morningBeam);
             diffuseColor.rgb *= morningMod;
             diffuseColor.rgb += vec3(0.032, 0.028, 0.016) * morningBeam * (0.75 + 0.50 * clamp(crossWeave + 0.5, 0.0, 1.0));

             // 3. Per-pixel Portrait-safe morning diorama prop contact AO & forward-right (+0.647, +0.255) sun cast shadows!
             vec2 sunDirK = vec2(0.647, 0.255);
             float propShadK = 1.0;
             if (uSuppressTabletopPropAo < 0.5) {
               // Portrait-safe right ceramic coffee mug & saucer (+0.258, -0.286)
               vec2 cupBase = vec2(0.258, -0.286);
               float cupAo = 1.0 - smoothstep(0.034, 0.060, length(p - cupBase));
               float cupCast = 1.0 - smoothstep(0.026, 0.054, pfSegDist(p, cupBase, cupBase + sunDirK * 0.058));
               propShadK *= (1.0 - cupAo * 0.58) * (1.0 - cupCast * 0.36);
               // Portrait-safe left folded linen tea towel & ceramic creamer (-0.258, -0.286)
               vec2 twlBase = vec2(-0.258, -0.286);
               float twlAo = 1.0 - smoothstep(0.042, 0.072, max(abs(p.x - twlBase.x), abs(p.y - twlBase.y) * 1.2));
               float crmCast = 1.0 - smoothstep(0.020, 0.046, pfSegDist(p, twlBase, twlBase + sunDirK * 0.052));
               propShadK *= (1.0 - twlAo * 0.50) * (1.0 - crmCast * 0.32);
             }

             // 4. Soft Directional Morning Rival-to-Tabletop Cast Shadows (sunward West rival projects gently right onto linen!)
             float rivalShadK = 1.0;
             if (uSeatOccFlags.x > 0.5) {
               vec2 nBase = vec2(0.0, -0.40);
               vec2 nTip = nBase + sunDirK * 0.24;
               float nTorso = 1.0 - smoothstep(0.11, 0.28, pfSegDist(p, nBase, nTip));
               float nEdgeAo = (1.0 - smoothstep(-0.38, -0.20, p.y)) * (1.0 - smoothstep(0.14, 0.34, abs(p.x)));
               rivalShadK *= (1.0 - nTorso * 0.36) * (1.0 - nEdgeAo * 0.44);
             }
             if (uSeatOccFlags.y > 0.5) {
               float wSeatX = uSeatOccFlags.w > 0.5 ? -0.56 : -0.63;
               vec2 wBase = vec2(wSeatX, -0.13);
               vec2 wTip = wBase + sunDirK * 0.42;
               float wTorso = 1.0 - smoothstep(0.11, 0.30, pfSegDist(p, wBase, wTip));
               float wRimAo = (1.0 - smoothstep(-0.46, -0.28, p.x)) * (1.0 - smoothstep(0.15, 0.31, abs(p.y + 0.05)));
               rivalShadK *= (1.0 - wTorso * 0.38) * (1.0 - wRimAo * 0.28);
             }
             if (uSeatOccFlags.z > 0.5) {
               float eRimAo = smoothstep(0.28, 0.46, p.x) * (1.0 - smoothstep(0.15, 0.31, abs(p.y + 0.05)));
               rivalShadK *= (1.0 - eRimAo * 0.26);
             }
             diffuseColor.rgb *= mix(1.0, propShadK * rivalShadK, upMask);
           } else if (abs(uPlayfieldWorldMode - 3.0) < 0.4) {
             // NORTH STAR 02b ABYSSAL NAUTILUS GALLERY:
             // Real Artist-Authored 1024px Marine Wool Baize + Hairline Antique-Gold Art-Deco Filigree (aquarium_baize_albedo.webp — ZERO blurry procedural GLSL twigs!)
             vec2 p = vPlayfieldDapplePos.xz;
             vec2 pAqLocal = vPlayfieldLocalPos;
             float upMask = smoothstep(0.45, 0.90, vPlayfieldWorldNormal.y) * smoothstep(-0.08, -0.01, vPlayfieldDapplePos.y);
             float rSlate = length(pAqLocal);
             // 1. Preserve 100% of the crisp artist-authored woven marine wool baize & hairline gold filigree, adding tactile worsted wool micro-nap (Stage 6 C2 [BUG-S6-C1-09] r3c3 3x DPR sharpness!)
             float baizeNap = pfNoise(p * 320.0) * 0.56 + pfNoise(p * 96.0 + vec2(3.1, 7.4)) * 0.44;
             float fineAqWool = pfNoise(p * 460.0 + vec2(1.7, 8.4));
             vec3 rawBaize = gRawPlayfieldMapRgb;
             // Detect inlaid antique-gold Art-Deco filigree lines (warm yellow-gold vs cool marine teal!)
             float goldMask = smoothstep(0.06, 0.20, rawBaize.r - rawBaize.b) * smoothstep(0.08, 0.24, rawBaize.g);
             // Enhance tactile micro-weave sharpness on wool felt + crisp warm-lantern metallic sheen on inlaid gold leaf!
             vec3 silkySlate = rawBaize * mix(0.78 + 0.24 * baizeNap + 0.24 * fineAqWool, 1.18 + 0.28 * smoothstep(-0.34, 0.38, p.x - p.y * 0.25), goldMask);
             // Deep grounded contact shadow & chamfered bevel AO where the baize tucks under the sculpted mahogany-walnut rail
             float outerBevelAo = smoothstep(0.376, 0.418, rSlate) * upMask;
             silkySlate *= (1.0 - outerBevelAo * 0.58);
             diffuseColor.rgb = mix(diffuseColor.rgb, silkySlate, upMask);

             // 2. Dual-temperature 02b Nautilus Chiaroscuro: warm 2700K viewer-right bulkhead lantern pool vs deeper cool pelagic left shadow!
             float rightLanternGrad = smoothstep(-0.38, 0.40, p.x);
             diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(0.76, 0.87, 0.95), vec3(1.22, 1.11, 0.92), rightLanternGrad), upMask * 0.78);
             diffuseColor.rgb += vec3(0.044, 0.026, 0.008) * smoothstep(-0.08, 0.40, p.x) * (1.0 - smoothstep(0.08, 0.42, abs(p.y + 0.04))) * upMask;
             diffuseColor.rgb += vec3(0.075, 0.052, 0.018) * goldMask * smoothstep(-0.22, 0.40, p.x) * upMask;

             // 3. Overhead gallery pool + directional forward-left cast shadows away from viewer-right bulkhead lantern!
             vec2 keyDirA = vec2(-0.74, 0.52);
             float propShadA = 1.0;
             float aqCenterPool = 1.0 - smoothstep(0.08, 0.45, rSlate);
             vec3 aqPoolTint = mix(vec3(0.70, 0.80, 0.88), vec3(1.18, 1.12, 1.01), aqCenterPool);
             diffuseColor.rgb *= mix(vec3(1.0), aqPoolTint, upMask);

             // 4. Grounded 02b Directional Rival-to-Baize Cast Shadows (North Gus elbows & torso cast real dark shadow forward-left onto baize!)
             float rivalShadA = 1.0;
             if (uSeatOccFlags.x > 0.5) {
               vec2 nBaseA = vec2(0.02, -0.41);
               vec2 nCastTipA = nBaseA + keyDirA * 0.22;
               float nTorsoCast = 1.0 - smoothstep(0.11, 0.27, pfSegDist(p, nBaseA, nCastTipA));
               float nRim = (1.0 - smoothstep(-0.42, -0.22, p.y)) * (1.0 - smoothstep(0.15, 0.34, abs(p.x)));
               rivalShadA *= (1.0 - nTorsoCast * 0.44) * (1.0 - nRim * 0.46);
             }
             if (uSeatOccFlags.y > 0.5) {
               float wRim = (1.0 - smoothstep(-0.42, -0.23, p.x)) * (1.0 - smoothstep(0.14, 0.30, abs(p.y + 0.05)));
               rivalShadA *= (1.0 - wRim * 0.38);
             }
             if (uSeatOccFlags.z > 0.5) {
               vec2 eBaseA = vec2(0.41, -0.06);
               float eCast = 1.0 - smoothstep(0.09, 0.24, pfSegDist(p, eBaseA, eBaseA + keyDirA * 0.18));
               float eRim = smoothstep(0.23, 0.42, p.x) * (1.0 - smoothstep(0.14, 0.30, abs(p.y + 0.05)));
               rivalShadA *= (1.0 - eCast * 0.34) * (1.0 - eRim * 0.38);
             }
             diffuseColor.rgb *= mix(vec3(1.0), vec3(propShadA * rivalShadA), upMask);
           } else if (abs(uPlayfieldWorldMode - 4.0) < 0.4) {
             // SUNLIT GLASS CONSERVATORY: Unleash full-color French-polished swirling burled oxblood-mahogany + honed Emperador stone outer bevel rim + gleaming antique-brass marquetry inlay!
             vec2 p = vPlayfieldDapplePos.xz;
             float upMask = smoothstep(0.45, 0.90, vPlayfieldWorldNormal.y) * smoothstep(-0.045, -0.008, vPlayfieldDapplePos.y);
             float rOct = length(p);
             float isStoneRim = smoothstep(0.398, 0.415, rOct);
             if (uCuratedPlayfieldLoaded.z > 0.5) {
               // Wave 4.3 French-Polished Swirling Burl Mahogany + Warm Honed Emperador Stone Bevel (deeper grain contrast & antique gold sparkle!)
               vec3 directBurl = pow(max(gRawPlayfieldMapRgb, vec3(0.004)), vec3(1.06)) * vec3(1.24, 1.02, 0.86);
               vec3 emperadorStone = vec3(0.18, 0.15, 0.12) * (0.74 + 0.58 * dot(gRawPlayfieldMapRgb, vec3(0.3, 0.5, 0.2)));
               diffuseColor.rgb = mix(diffuseColor.rgb, mix(directBurl, emperadorStone, isStoneRim), upMask);
             }
             float centerLampPool = 1.0 - smoothstep(0.06, 0.42, rOct);
             vec2 octP = abs(p);
             float octMetric = max(max(octP.x, octP.y), (octP.x + octP.y) * 0.7071);
             float innerBevelGroove = (1.0 - smoothstep(0.0018, 0.0072, abs(octMetric - 0.352))) * (1.0 - isStoneRim) * upMask;
             float brassInlayLine = (1.0 - smoothstep(0.0007, 0.0026, abs(octMetric - 0.366))) * (1.0 - isStoneRim) * upMask;
             float brassInnerFillet = (1.0 - smoothstep(0.0005, 0.0018, abs(octMetric - 0.340))) * (1.0 - isStoneRim) * upMask;
             float edgeVignette = smoothstep(0.28, 0.40, octMetric) * (1.0 - isStoneRim) * upMask;
             float stoneVein = pfNoise(vec2(p.x * 24.0 + p.y * 9.0, p.y * 28.0));
             float woodMod = (0.82 + centerLampPool * 0.34) * (1.0 - innerBevelGroove * 0.40 - edgeVignette * 0.38);
             diffuseColor.rgb *= mix(1.0, mix(woodMod, 0.85 + stoneVein * 0.26, isStoneRim), upMask);
             vec3 marquetryBrass = vec3(0.76, 0.56, 0.22) * (0.85 + 0.30 * smoothstep(-0.35, 0.35, p.x - p.y * 0.4));
             diffuseColor.rgb = mix(diffuseColor.rgb, marquetryBrass, clamp(brassInlayLine * 0.76 + brassInnerFillet * 0.45, 0.0, 1.0));
             diffuseColor.rgb += vec3(0.064, 0.038, 0.013) * centerLampPool * (1.0 - isStoneRim) * upMask;

             // 2. Dual-temperature illumination: rich flickering hearth firelight from left + golden afternoon garden sunbeams from right!
             float flk = 0.58 + 0.24 * sin(uDappleTime * 7.8) + 0.18 * cos(uDappleTime * 13.1 + 0.9);
             float hearthSide = (1.0 - smoothstep(-0.34, 0.24, p.x)) * upMask;
             float gardenSide = smoothstep(-0.18, 0.38, p.x) * upMask;
             float beamDiag = pow(0.5 + 0.5 * sin((p.x * 2.2 - p.y * 1.1) * 3.0 - uDappleTime * 0.24), 2.2);
             diffuseColor.rgb += vec3(0.068, 0.028, 0.006) * hearthSide * flk;
             diffuseColor.rgb += vec3(0.042, 0.034, 0.014) * gardenSide * (0.45 + 0.55 * beamDiag);

             // 3. Per-pixel Portrait-safe tabletop prop contact AO, warm hurricane lantern glow pool & soft cast shadows!
             vec2 keyDirC = vec2(-0.55, -0.25);
             float propShadC = 1.0;
             if (uSuppressTabletopPropAo < 0.5) {
               // Portrait-safe right brass hurricane lantern (+0.278, -0.264) + warm flickering candle halo on wood/stone!
               vec2 hBase = vec2(0.278, -0.264);
               float dHurr = length(p - hBase);
               float hAo = 1.0 - smoothstep(0.032, 0.058, dHurr);
               float hCast = 1.0 - smoothstep(0.022, 0.048, pfSegDist(p, hBase, hBase + keyDirC * 0.048));
               propShadC *= (1.0 - hAo * 0.62) * (1.0 - hCast * 0.24);
               float lanternGlow = smoothstep(0.030, 0.055, dHurr) * (1.0 - smoothstep(0.055, 0.24, dHurr)) * upMask;
               diffuseColor.rgb += vec3(0.076, 0.044, 0.012) * lanternGlow * (0.78 + 0.22 * flk);

               // Portrait-safe left botanical teacup (-0.278, -0.264) & herbarium book (-0.214, -0.324)
               vec2 eBase = vec2(-0.278, -0.264);
               float eAo = 1.0 - smoothstep(0.034, 0.062, length(p - eBase));
               float eCast = 1.0 - smoothstep(0.024, 0.050, pfSegDist(p, eBase, eBase + keyDirC * 0.050));
               float bkAo = 1.0 - smoothstep(0.030, 0.052, length(p - vec2(-0.214, -0.324)));
               propShadC *= (1.0 - eAo * 0.60) * (1.0 - eCast * 0.34) * (1.0 - bkAo * 0.45);
             }

             // 4. Soft Rival-to-Tabletop Rim Shadows
             float rivalShadC = 1.0;
             if (uSeatOccFlags.x > 0.5) {
               float nRim = (1.0 - smoothstep(-0.42, -0.24, p.y)) * (1.0 - smoothstep(0.14, 0.32, abs(p.x)));
               rivalShadC *= (1.0 - nRim * 0.30);
             }
             if (uSeatOccFlags.y > 0.5) {
               float wRim = (1.0 - smoothstep(-0.42, -0.24, p.x)) * (1.0 - smoothstep(0.14, 0.30, abs(p.y + 0.05)));
               rivalShadC *= (1.0 - wRim * 0.28);
             }
             if (uSeatOccFlags.z > 0.5) {
               float eRim = smoothstep(0.24, 0.42, p.x) * (1.0 - smoothstep(0.14, 0.30, abs(p.y + 0.05)));
               rivalShadC *= (1.0 - eRim * 0.34);
             }
             // Stage 4 C7: Live crackling left-hearth amber firelight breathing softly across the burled mahogany tabletop (+0 draws)!
             float cFireFlk = 0.76 + 0.15 * sin(uDappleTime * 7.4) + 0.09 * cos(uDappleTime * 12.9 + 0.6);
             float cFireReach = (1.0 - smoothstep(-0.38, 0.26, p.x)) * (1.0 - smoothstep(0.18, 0.42, abs(p.y)));
             diffuseColor.rgb += vec3(0.052, 0.025, 0.008) * cFireReach * cFireFlk * upMask;
             diffuseColor.rgb *= mix(1.0, propShadC * rivalShadC, upMask);
           } else if (abs(uPlayfieldWorldMode - 5.0) < 0.4) {
             // NORTH STAR 03c RAINY ORIENT EXPRESS PULLMAN:
             // Real Artist-Authored 1024px Jewel-Emerald Wool Baize + Inlaid Antique-Gold Art-Deco Filigree (pullman_baize_albedo.webp)!
             vec2 p = vPlayfieldDapplePos.xz;
             float upMask = smoothstep(0.45, 0.90, vPlayfieldWorldNormal.y);
             float baizeNapP = pfNoise(p * 380.0) * 0.48 + pfNoise(p * 136.0 + vec2(4.2, 6.1)) * 0.52;
             float fineWoolWeave = pfNoise(p * 860.0) * 0.55 + pfNoise(vec2(p.x * 1260.0, p.y * 620.0)) * 0.45;
             if (uPebbledLeatherLoaded > 0.5) {
               vec3 rawPullBaize = gRawPlayfieldMapRgb;
               float goldFiligreeP = smoothstep(0.05, 0.18, rawPullBaize.r - rawPullBaize.b) * smoothstep(0.06, 0.20, rawPullBaize.g);
               float napContrast = 0.60 + 0.42 * baizeNapP + 0.44 * fineWoolWeave;
               vec3 plushEmerald = rawPullBaize * mix(napContrast, 1.48 + 0.38 * smoothstep(-0.32, 0.34, p.x - p.y * 0.30), goldFiligreeP);
               diffuseColor.rgb = mix(diffuseColor.rgb, plushEmerald, upMask);
             }
             // Crisp perimeter shadow bevel where emerald baize meets mahogany rail
             vec2 pPull = vPlayfieldLocalPos;
             float borderD = max(abs(pPull.x) - 0.368, abs(pPull.y) - 0.278);
             float railTuckAo = smoothstep(-0.018, 0.008, borderD) * upMask;
             diffuseColor.rgb *= (1.0 - railTuckAo * 0.52);

             // Dramatic 3000K brass silk lamp pool & chiaroscuro outer corner falloff matching 03c_TARGET!
             vec2 lampPoolCenter = vec2(0.16, -0.14);
             float dLampPool = length((p - lampPoolCenter) * vec2(1.05, 1.18));
             float warmLampPool = pow(max(0.0, 1.0 - smoothstep(0.0, 0.68, dLampPool)), 1.45);
             float lampHotSpot = uSuppressTabletopPropAo < 0.5
               ? pow(max(0.0, 1.0 - smoothstep(0.02, 0.34, length(p - vec2(0.264, -0.260)))), 1.8)
               : 0.0;
             float leftAlpineRim = (1.0 - smoothstep(-0.42, -0.18, p.x)) * (1.0 - smoothstep(0.24, 0.36, abs(p.y))) * upMask;
             float cornerChiaroscuro = mix(0.62, 1.32, warmLampPool);
             // Stage 5 C3 (03c_pullman_cleo_TARGET_emerald.jpg + Plate 16 parity): Deeper British-racing velvet emerald baize
             // (eliminates cool pale-cyan mint tint completely) paired with a richer 2950K antique-brass lampshade glow pool!
             vec3 pullmanPoolColor = mix(vec3(0.62, 0.95, 0.76), vec3(1.22, 1.05, 0.64), warmLampPool);
             diffuseColor.rgb *= mix(vec3(1.0), pullmanPoolColor * cornerChiaroscuro, upMask * 0.88);
             diffuseColor.rgb += vec3(0.17, 0.105, 0.030) * lampHotSpot * upMask;
             diffuseColor.rgb += vec3(0.018, 0.042, 0.075) * leftAlpineRim;
             // Stage 4 C7: Synchronized 7.4s diagonal warm passing-station light sweep gliding across emerald baize & gold filigree!
             float pullSigCyc = fract(uDappleTime / 7.4);
             float pullSigT = clamp((pullSigCyc - 0.06) / 0.32, 0.0, 1.0);
             float pullSigEnv = sin(pullSigT * 3.14159265);
             float pullSigX = mix(0.46, -0.46, pullSigT) - p.y * 0.30;
             float pullSigBar = exp(-pow((p.x - pullSigX) / 0.16, 2.0)) * pullSigEnv * pullSigEnv * upMask;
             diffuseColor.rgb += vec3(0.046, 0.030, 0.011) * pullSigBar;

             // 2. Tight physical micro-contact AO aligned 1:1 beneath the brass lamp foot (+0.264, -0.296) & brass tea coaster (-0.264, -0.296)!
             float propAoP = 1.0;
             if (uSuppressTabletopPropAo < 0.5) {
               vec2 lBase = vec2(0.264, -0.296);
               float lAo = 1.0 - smoothstep(0.026, 0.048, length(p - lBase));
               propAoP *= (1.0 - lAo * 0.54);
               vec2 tBase = vec2(-0.264, -0.296);
               float tAo = 1.0 - smoothstep(0.026, 0.048, length(p - tBase));
               propAoP *= (1.0 - tAo * 0.52);
             }

             // 3. Soft Rival-to-Leather Rim Proximity Occlusion
             float rivalShadP = 1.0;
             if (uSeatOccFlags.x > 0.5) {
               float nRim = (1.0 - smoothstep(-0.34, -0.18, p.y)) * (1.0 - smoothstep(0.14, 0.32, abs(p.x)));
               rivalShadP *= (1.0 - nRim * 0.24);
             }
             if (uSeatOccFlags.y > 0.5) {
               float wRim = (1.0 - smoothstep(-0.40, -0.24, p.x)) * (1.0 - smoothstep(0.14, 0.28, abs(p.y + 0.04)));
               rivalShadP *= (1.0 - wRim * 0.22);
             }
             if (uSeatOccFlags.z > 0.5) {
               float eRim = smoothstep(0.24, 0.40, p.x) * (1.0 - smoothstep(0.14, 0.28, abs(p.y + 0.04)));
               rivalShadP *= (1.0 - eRim * 0.24);
             }
             diffuseColor.rgb *= mix(1.0, propAoP * rivalShadP, upMask);
           } else if (abs(uPlayfieldWorldMode - 6.0) < 0.4) {
             // MIDNIGHT JAZZ & VELVET PARLOR: Direct full-color British racing-emerald worsted wool baize + candlelight glow + prop & bolster shadows!
             vec2 p = vPlayfieldDapplePos.xz;
             float upMask = smoothstep(0.45, 0.90, vPlayfieldWorldNormal.y);
             if (uCuratedPlayfieldLoaded.w > 0.5) {
               // Direct full-color woven emerald wool baize (preserving woven gold piping from GLB vertex colors!)
               #if defined( USE_COLOR_ALPHA ) || defined( USE_COLOR )
                 float isGoldPipe = smoothstep(0.04, 0.12, vColor.r - vColor.b * 1.15);
                 vec3 directBaize = mix(gRawPlayfieldMapRgb * vec3(0.68, 0.92, 0.72), diffuseColor.rgb * 1.6, clamp(isGoldPipe, 0.0, 1.0));
               #else
                 vec3 directBaize = gRawPlayfieldMapRgb * vec3(0.68, 0.92, 0.72);
               #endif
               diffuseColor.rgb = mix(diffuseColor.rgb, directBaize, upMask);
             }
             // 1. Fine woven worsted wool baize anisotropic brushed-nap & dramatic Pullman-grade chiaroscuro center lamp pool!
             // Stage 4 Gold Master [c7_03/03c Velvet BJ felt 14.4-17.4 -> 22+ CRISP FIX]: Crisp high-frequency wool weave micro-relief!
             float nap = pfNoise(p * 185.0 + vec2(5.1, 2.3));
             float fineWool = pfNoise(p * 420.0 + vec2(1.7, 8.4));
             float brushed = pfNoise(vec2(p.x * 24.0 + sin(p.y * 14.0) * 0.35, p.y * 52.0));
             float centerGlow = 1.0 - smoothstep(0.05, 0.46, length((p - vec2(0.04, -0.04)) * vec2(0.92, 1.12)));
             diffuseColor.rgb *= mix(1.0, mix(0.58, 1.32, centerGlow) * (0.80 + nap * 0.16 + fineWool * 0.14 + brushed * 0.12), upMask);
             // Soft bolster overhang crevice AO + subtle antique-gold double fillet hugging the outer baize edge
             float edgeEllip = length(p / vec2(0.415, 0.335));
             float bolsterAo = smoothstep(0.80, 1.02, edgeEllip) * upMask;
             float velvetGoldEdge = (1.0 - smoothstep(0.004, 0.015, abs(edgeEllip - 0.905))) * upMask;
             float velvetGoldInner = (1.0 - smoothstep(0.003, 0.010, abs(edgeEllip - 0.865))) * upMask;
             diffuseColor.rgb *= (1.0 - bolsterAo * 0.50);
             diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.52, 0.38, 0.16), clamp(velvetGoldEdge * 0.42 + velvetGoldInner * 0.24, 0.0, 1.0));

             // 2. Live flickering warm crystal candle-lamp pool hugging the Portrait-safe RIGHT corner (+0.218, -0.202) & spilling across center wool!
             float propShadV = 1.0;
             if (uSuppressTabletopPropAo < 0.5) {
               float cFlk = 0.76 + 0.16 * sin(uDappleTime * 8.6) + 0.08 * cos(uDappleTime * 13.4 + 0.7);
               vec2 vBase = vec2(0.218, -0.202);
               float dVot = length(p - vBase);
               float votHalo = smoothstep(0.028, 0.054, dVot) * (1.0 - smoothstep(0.054, 0.38, dVot)) * upMask;
               diffuseColor.rgb += vec3(0.155, 0.094, 0.028) * votHalo * cFlk;

               // 3. Per-pixel Portrait-safe prop contact AO & directional cast shadows (-0.28, +0.20 from right candle-lamp!)
               vec2 keyDirV = vec2(-0.28, 0.20);
               float vAo = 1.0 - smoothstep(0.030, 0.056, dVot);
               propShadV *= (1.0 - vAo * 0.62);
               vec2 bBase = vec2(-0.216, -0.200);
               float bAo = 1.0 - smoothstep(0.034, 0.062, length(p - bBase));
               float bCast = 1.0 - smoothstep(0.024, 0.048, pfSegDist(p, bBase, bBase + keyDirV * 0.042));
               propShadV *= (1.0 - bAo * 0.60) * (1.0 - bCast * 0.30);
             }

             // 4. Soft Rival-to-Baize Rim Shadows
             float rivalShadV = 1.0;
             if (uSeatOccFlags.x > 0.5) {
               float nRim = (1.0 - smoothstep(-0.35, -0.20, p.y)) * (1.0 - smoothstep(0.14, 0.32, abs(p.x)));
               rivalShadV *= (1.0 - nRim * 0.30);
             }
             if (uSeatOccFlags.y > 0.5) {
               float wRim = (1.0 - smoothstep(-0.42, -0.24, p.x)) * (1.0 - smoothstep(0.14, 0.30, abs(p.y + 0.04)));
               rivalShadV *= (1.0 - wRim * 0.28);
             }
             if (uSeatOccFlags.z > 0.5) {
               float eRim = smoothstep(0.24, 0.42, p.x) * (1.0 - smoothstep(0.14, 0.30, abs(p.y + 0.04)));
               rivalShadV *= (1.0 - eRim * 0.30);
             }
             diffuseColor.rgb *= mix(1.0, propShadV * rivalShadV, upMask);
           }
           {
             // Zero-draw-call Crazy Eights woven chalk suit watermark & Table-Cam tactical felt bloom
             vec2 pfXz = vPlayfieldDapplePos.xz;
             float pfUp = smoothstep(0.45, 0.90, vPlayfieldWorldNormal.y);
             if (uBaizeWatermarkSuit > 0.5 && pfUp > 0.01) {
               float wm = pfSuitWatermarkMask(pfXz, uBaizeWatermarkSuit);
               if (wm > 0.005) {
                 float chalkWeave = 0.82 + 0.18 * (sin(pfXz.x * 360.0) * sin(pfXz.y * 360.0) * 0.5 + 0.5);
                 vec3 chalkTint;
                 if (uBaizeWatermarkFourColor > 0.5) {
                   if (abs(uBaizeWatermarkSuit - 2.0) < 0.4) {
                     chalkTint = vec3(1.0, 0.50, 0.46);
                   } else if (abs(uBaizeWatermarkSuit - 3.0) < 0.4) {
                     chalkTint = vec3(0.32, 0.66, 1.0);
                   } else if (abs(uBaizeWatermarkSuit - 4.0) < 0.4) {
                     chalkTint = vec3(0.32, 0.88, 0.56);
                   } else {
                     chalkTint = vec3(0.92, 0.96, 0.90);
                   }
                 } else {
                   bool isRedSuit = (abs(uBaizeWatermarkSuit - 2.0) < 0.4 || abs(uBaizeWatermarkSuit - 3.0) < 0.4);
                   chalkTint = isRedSuit ? vec3(1.0, 0.60, 0.50) : vec3(0.92, 0.96, 0.90);
                 }
                 // Stage 11 Phase 1B (Gameplay a05/a06/a07): Matte 3D 4-Color Suit Medallion cleanly shows active suit beside Discard;
                 // silence redundant ghost chalk stamp on cedar wood & felt while keeping uniform/API parity.
                 float chalkVis = 0.0;
                 diffuseColor.rgb = mix(diffuseColor.rgb, chalkTint, wm * chalkWeave * 0.28 * pfUp * chalkVis);
                 diffuseColor.rgb += chalkTint * wm * 0.036 * pfUp * chalkVis;
               }
             }
             if (uHeartsBrokenPulse > 0.005 && pfUp > 0.01) {
               float rimR = smoothstep(0.16, 0.44, length(pfXz * vec2(0.88, 1.06)));
               float hbBreath = 0.82 + 0.18 * sin(uDappleTime * 2.4);
               diffuseColor.rgb = mix(
                 diffuseColor.rgb,
                 diffuseColor.rgb * vec3(1.14, 0.84, 0.86) + vec3(0.068, 0.008, 0.014),
                 rimR * hbBreath * uHeartsBrokenPulse * 0.65 * pfUp
               );
             }
             if (uDirectionSweepState.z > 0.005 && pfUp > 0.01) {
               float rDist = length(pfXz * vec2(0.92, 1.06));
               float ringBand = smoothstep(0.12, 0.21, rDist) * (1.0 - smoothstep(0.28, 0.38, rDist));
               float ang = atan(pfXz.y, pfXz.x);
               float sweepHead = uDirectionSweepState.y * (uDirectionSweepState.x * 6.2831853 - 1.5707963);
               float angDelta = atan(sin(ang - sweepHead), cos(ang - sweepHead));
               float trail = smoothstep(-2.1, 0.0, angDelta * uDirectionSweepState.y) * (1.0 - smoothstep(0.0, 0.55, angDelta * uDirectionSweepState.y));
               float satinSheen = ringBand * trail * uDirectionSweepState.z * pfUp;
               diffuseColor.rgb += vec3(0.072, 0.058, 0.026) * satinSheen;
             }
             if (uFeltTacticalBloom > 0.005 && pfUp > 0.01) {
               float centerPool = 1.0 - smoothstep(0.18, 0.45, length(pfXz * vec2(0.86, 1.12)));
               bool isCoolOrEmerald = (abs(uPlayfieldWorldMode - 2.0) < 0.4 || abs(uPlayfieldWorldMode - 3.0) < 0.4 || abs(uPlayfieldWorldMode - 6.0) < 0.4);
               vec3 bloomTint = isCoolOrEmerald ? vec3(0.032, 0.056, 0.038) : vec3(0.056, 0.044, 0.022);
               diffuseColor.rgb += bloomTint * centerPool * uFeltTacticalBloom * pfUp;
             }
           }`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
           if (uDappleStrength > 0.01) {
             // Hand-rubbed satin linseed-oil Western Red Cedar: calibrated to TRUE linear map luminance (0.06..0.28) + cathedral grain ridges!
             float oilGrain = clamp(smoothstep(0.06, 0.28, gCedarRawMapLuma) * 0.58 + gCedarFiberRidge * 0.42, 0.0, 1.0);
             float dSeamR = min(
               min(abs(vPlayfieldDapplePos.z + 0.2232), abs(vPlayfieldDapplePos.z + 0.0744)),
               min(abs(vPlayfieldDapplePos.z - 0.0744), abs(vPlayfieldDapplePos.z - 0.2232))
             );
             float inGroove = (1.0 - smoothstep(0.001, 0.007, dSeamR)) * (1.0 - gInParkBaize);
             float edgeBurnish = max(smoothstep(0.41, 0.46, abs(vPlayfieldDapplePos.x)), smoothstep(0.33, 0.37, abs(vPlayfieldDapplePos.z)));
             float baseCedarRough = mix(0.62, 0.36, oilGrain) - edgeBurnish * 0.04 + inGroove * 0.36;
             // Suppress specular glare inside prop shadows & cool canopy shade so sunlit wood gleams while shadowed wood feels rich!
             float cedarFinalRough = clamp(mix(0.78, baseCedarRough, gCedarShadFactor), 0.34, 0.94);
             // BUG-PLAY-03B FIX: Recessed 04b Park 6-Max emerald tournament baize is taut matte wool felt (0.86), zero plank-groove streaks!
             roughnessFactor = mix(cedarFinalRough, 0.86, gInParkBaize);
           } else if (abs(uPlayfieldWorldMode - 2.0) < 0.4) {
             // Preserve real hand-loomed linen weave roughnessMap variation without plastic glare!
             roughnessFactor = clamp(roughnessFactor, 0.78, 0.95);
           } else if (abs(uPlayfieldWorldMode - 3.0) < 0.4) {
             // North Star 02b brushed marine wool baize (velvety matte 0.84) with gleaming brushed-gold Art-Deco filigree inlays (0.24)!
             float rSlR = length(vPlayfieldLocalPos);
             float isBrassR = clamp((1.0 - smoothstep(0.001, 0.003, abs(rSlR - 0.356))) + (1.0 - smoothstep(0.001, 0.0024, abs(rSlR - 0.340))), 0.0, 1.0);
             roughnessFactor = mix(0.84, 0.24, isBrassR);
           } else if (abs(uPlayfieldWorldMode - 4.0) < 0.4) {
             // French-polish satin-gloss burled oxblood-mahogany (0.24..0.44 modulated by real burl figure!) vs honed Emperador stone outer bezel!
             float isStoneR = smoothstep(0.398, 0.415, length(vPlayfieldDapplePos.xz));
             float burlLuma = dot(gRawPlayfieldMapRgb, vec3(0.299, 0.587, 0.114));
             float burlGloss = smoothstep(0.03, 0.16, burlLuma);
             roughnessFactor = mix(mix(0.44, 0.24, burlGloss), 0.52, isStoneR);
           } else if (abs(uPlayfieldWorldMode - 5.0) < 0.4) {
             // North Star 03c: Matte jewel-emerald wool baize (0.89) driven by pullman_baize_roughness.webp vs satin inlaid gold filigree (0.42)!
             roughnessFactor = clamp(roughnessFactor, 0.38, 0.94);
           } else if (abs(uPlayfieldWorldMode - 6.0) < 0.4) {
             // Preserve real woven British racing-emerald wool baize roughnessMap micro-nap variation!
             roughnessFactor = clamp(roughnessFactor, 0.82, 0.96);
           }`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#ifdef USE_NORMALMAP_OBJECTSPACE
             normal = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
             #ifdef FLIP_SIDED
               normal = - normal;
             #endif
             #ifdef DOUBLE_SIDED
               normal = normal * faceDirection;
             #endif
             normal = normalize( normalMatrix * normal );
           #elif defined( USE_NORMALMAP_TANGENTSPACE )
             // BUG-NS-CIRCLED-05 KILLER (Faceted Diamond Felt on Mobile GPUs):
             // On flat horizontal tabletop playfields (Aquarium, Park, Velvet), compute an analytic planar TBN frame
             // via viewMatrix (always declared in WebGL2 fragment shaders!) instead of screen-space dFdx/dFdy cotangentFrame!
             vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
             if (gInParkBaize > 0.35) {
               // e04 FIX: Force dead-flat planar up normal across BOTH flat cedar planks AND 45-deg beveled 3D plank grooves inside 04b Park emerald baize!
               normal = normalize( (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz );
             } else if (abs(uPlayfieldWorldMode - 3.0) < 0.4 && vPlayfieldWorldNormal.y > 0.82) {
               vec3 flatN = normalize( (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz );
               vec3 flatT = normalize( (viewMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz );
               vec3 flatB = normalize( (viewMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz );
               mapN.xy *= normalScale * 0.28;
               normal = normalize( flatT * mapN.x + flatB * mapN.y + flatN * max(0.2, mapN.z) );
             } else if (vPlayfieldWorldNormal.y > 0.85) {
               vec3 flatN = normalize( (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz );
               vec3 flatT = normalize( (viewMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz );
               vec3 flatB = normalize( (viewMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz );
               // BUG-PLAY-03B + BUG-S3-C3-03 FIX: Keep full crisp cedar plank grain & bevel normal relief (1.18x) on Park wood
               // while completely flattening grooves inside 04b Park emerald baize!
               float parkBaizeFlatten = 1.0 - gInParkBaize * 0.96;
               mapN.xy *= normalScale * (uDappleStrength > 0.01 ? 1.18 * parkBaizeFlatten : (abs(uPlayfieldWorldMode - 5.0) < 0.4 ? 2.15 : 1.0));
               normal = normalize( flatT * mapN.x + flatB * mapN.y + flatN * max(0.2, mapN.z) );
             } else {
               mapN.xy *= normalScale * (uDappleStrength > 0.01 ? 1.05 : 1.0);
               normal = normalize( tbn * mapN );
             }
           #elif defined( USE_BUMPMAP )
             normal = perturbNormalArb( - vViewPosition, normal, dHdxy_fwd(), faceDirection );
           #endif`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
           // Stage 7 [GFX-BUG-20B]: Refined localized felt slam accent (eliminates blown-out white spotlight ball on Pullman/emerald felt!)
           if (uFeltImpactState.w > 0.005) {
             float impUp = smoothstep(0.45, 0.90, vPlayfieldWorldNormal.y);
             float impDist = length(vPlayfieldDapplePos.xz - uFeltImpactState.xy);
             float impAge = uFeltImpactState.z;
             float ringR = 0.028 + impAge * 0.24;
             float ringW = mix(0.010, 0.032, impAge);
             float ringWave = exp(-pow((impDist - ringR) / max(0.004, ringW), 2.0));
             float centerFlash = exp(-pow(impDist / 0.064, 2.0)) * (1.0 - smoothstep(0.0, 0.34, impAge));
             float edgeKeep = 1.0 - smoothstep(0.36, 0.44, length(vPlayfieldDapplePos.xz));
             float impMask = (ringWave * 0.36 + centerFlash * 0.16) * uFeltImpactState.w * impUp * edgeKeep;
             totalEmissiveRadiance += uFeltImpactColor * impMask * 0.42;
           }
           // Stage 4 C9 Gold Master [01b_park_hector lower-table pitch-black shadow clip 10.2% -> <0.5% FIX]:
           // Physically grounded warm sandstone patio bounce light kissing the shaded front +Z edge lip of Park cedar planks (lum ~55-70, 0% <24 crush!)
           if (uDappleStrength > 0.01) {
             float frontLipMask = (1.0 - smoothstep(0.15, 0.55, vPlayfieldWorldNormal.y)) * smoothstep(0.05, 0.50, vPlayfieldWorldNormal.z);
             totalEmissiveRadiance += (diffuseColor.rgb * vec3(0.46, 0.38, 0.28) + vec3(0.032, 0.025, 0.017)) * frontLipMask;
           }`,
        );
    };
    mat.customProgramCacheKey = () => 'playfield-sun-dapple-v15';
    mat.needsUpdate = true;
  }

  private ensureMetalCausticSheenShader(mat: THREE.MeshStandardMaterial): void {
    if (this.metalCausticHookedMaterials.has(mat)) return;
    this.metalCausticHookedMaterials.add(mat);
    const prevCompile = mat.onBeforeCompile;
    mat.onBeforeCompile = (shader, renderer) => {
      if (prevCompile) {
        prevCompile(shader, renderer);
      }
      shader.uniforms.uMetalTime = this.dappleTimeUniform;
      shader.uniforms.uMetalWorldMode = this.playfieldWorldModeUniform;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vMetalWorldPos;\nvarying vec3 vMetalWorldNormal;`)
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>\nvMetalWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvMetalWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>\nuniform float uMetalTime;\nuniform float uMetalWorldMode;\nvarying vec3 vMetalWorldPos;\nvarying vec3 vMetalWorldNormal;`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
           if (abs(uMetalWorldMode - 3.0) < 0.4) {
             // Subtle live turquoise underwater caustic edge sheen kissing the outer verdigris-bronze Art-Deco rim!
             float rRim = length(vMetalWorldPos.xz);
             float isRim = smoothstep(-0.06, 0.005, vMetalWorldPos.y) * smoothstep(0.39, 0.445, rRim);
             float upFacing = smoothstep(0.15, 0.85, vMetalWorldNormal.y);
             float cw1 = sin(vMetalWorldPos.x * 15.0 + sin(vMetalWorldPos.z * 11.0 + uMetalTime * 0.9) * 1.4 + uMetalTime * 1.2);
             float cw2 = sin(vMetalWorldPos.z * 18.0 - sin(vMetalWorldPos.x * 13.0 - uMetalTime * 0.75) * 1.3 - uMetalTime * 0.95);
             float caust = pow(max(0.0, cw1 * 0.5 + cw2 * 0.5), 3.0);
             float tankSide = 0.45 + 0.55 * (1.0 - smoothstep(-0.42, 0.36, vMetalWorldPos.z));
             totalEmissiveRadiance += vec3(0.018, 0.078, 0.095) * caust * isRim * upFacing * tankSide;
           }`,
        );
    };
    mat.customProgramCacheKey = () => 'metal-caustic-sheen-v1';
    mat.needsUpdate = true;
  }

  private ensureAquariumDialShader(mat: THREE.MeshStandardMaterial): void {
    if (this.aquariumDialHookedMaterials.has(mat)) return;
    this.aquariumDialHookedMaterials.add(mat);
    const prevCompile = mat.onBeforeCompile;
    mat.onBeforeCompile = (shader, renderer) => {
      if (prevCompile) {
        prevCompile(shader, renderer);
      }
      shader.uniforms.uDialWorldMode = this.playfieldWorldModeUniform;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vDialWorldPos;\nvarying vec3 vDialWorldNormal;`)
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>\nvDialWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvDialWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>\nuniform float uDialWorldMode;\nvarying vec3 vDialWorldPos;\nvarying vec3 vDialWorldNormal;`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           if (abs(uDialWorldMode - 3.0) < 0.4 && vDialWorldNormal.y > 0.65 && vDialWorldPos.y > 0.014) {
             // Crisp engraved Art-Deco nautical compass/chronometer rose dial at Portrait-safe (-0.254, -0.258), r = 0.024m!
             vec2 dl = (vDialWorldPos.xz - vec2(-0.254, -0.258)) / 0.0240;
             float rD = length(dl);
             if (rD < 1.06) {
               float ang = atan(dl.y, dl.x);
               // Linear-calibrated aged ivory nautical face (never blows out to white under ACES key + pool light!)
               diffuseColor.rgb = mix(vec3(0.38, 0.32, 0.22), vec3(0.26, 0.21, 0.14), smoothstep(0.50, 0.98, rD));
               float outerRing = smoothstep(0.80, 0.85, rD) * (1.0 - smoothstep(0.90, 0.95, rD));
               float innerRing = smoothstep(0.62, 0.66, rD) * (1.0 - smoothstep(0.70, 0.74, rD));
               float ticks = (1.0 - smoothstep(0.08, 0.24, abs(sin(ang * 12.0)))) * smoothstep(0.69, 0.72, rD) * (1.0 - smoothstep(0.84, 0.87, rD));
               float cardCross = (1.0 - smoothstep(0.028, 0.085, abs(dl.x))) * step(rD, 0.74)
                               + (1.0 - smoothstep(0.028, 0.085, abs(dl.y))) * step(rD, 0.74);
               float diagCross = (1.0 - smoothstep(0.022, 0.064, abs(dl.x + dl.y) * 0.707)) * step(rD, 0.56)
                               + (1.0 - smoothstep(0.022, 0.064, abs(dl.x - dl.y) * 0.707)) * step(rD, 0.56);
               float inkMask = clamp(outerRing * 0.90 + innerRing * 0.72 + ticks * 0.78 + cardCross * 0.68 + diagCross * 0.45, 0.0, 0.96);
               diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.022, 0.034, 0.044), inkMask);
               // Blued-steel & crimson-tipped compass needle pointing NNE
               vec2 nDir = vec2(0.52, -0.854);
               vec2 nPerp = vec2(0.854, 0.52);
               float alongN = dot(dl, nDir);
               float perpN = abs(dot(dl, nPerp));
               float halfW = mix(0.13, 0.018, clamp(abs(alongN) / 0.70, 0.0, 1.0));
               float needle = (1.0 - smoothstep(halfW * 0.45, halfW, perpN)) * step(abs(alongN), 0.70);
               vec3 needleCol = alongN >= 0.0 ? vec3(0.46, 0.036, 0.024) : vec3(0.03, 0.075, 0.13);
               diffuseColor.rgb = mix(diffuseColor.rgb, needleCol, needle * 0.96);
               float pivotPin = 1.0 - smoothstep(0.065, 0.115, rD);
               diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.48, 0.34, 0.12), pivotPin);
             }
           }`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
           if (abs(uDialWorldMode - 3.0) < 0.4 && vDialWorldNormal.y > 0.65 && vDialWorldPos.y > 0.014) {
             float rD2 = length((vDialWorldPos.xz - vec2(-0.254, -0.258)) / 0.0240);
             if (rD2 < 1.06) {
               roughnessFactor = 0.14;
             }
           }`,
        );
    };
    mat.customProgramCacheKey = () => 'aquarium-chronometer-dial-v2';
    mat.needsUpdate = true;
  }

  private ensureIndoorWoodRoughnessShader(mat: THREE.MeshStandardMaterial): void {
    if (this.indoorWoodHookedMaterials.has(mat)) return;
    this.indoorWoodHookedMaterials.add(mat);
    const prevCompile = mat.onBeforeCompile;
    mat.onBeforeCompile = (shader, renderer) => {
      if (prevCompile) {
        prevCompile(shader, renderer);
      }
      shader.uniforms.uIndoorWoodMode = this.playfieldWorldModeUniform;
      shader.uniforms.uIndoorWoodTime = this.dappleTimeUniform;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vIndoorWoodPos;`)
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>\nvIndoorWoodPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uIndoorWoodMode;
           uniform float uIndoorWoodTime;
           varying vec3 vIndoorWoodPos;`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           if (abs(uIndoorWoodMode - 3.0) < 0.4 && (abs(vIndoorWoodPos.x) > 0.34 || vIndoorWoodPos.z < -0.44)) {
             // Tactile leather/walnut chair upholstery grain + soft seated-character backrest/seat contact AO (kills flat smooth plastic CG chairs!)
             float grainA = sin(vIndoorWoodPos.x * 84.0 + vIndoorWoodPos.y * 22.0) * cos(vIndoorWoodPos.z * 78.0 - vIndoorWoodPos.y * 36.0);
             float stitchPebble = sin(vIndoorWoodPos.x * 165.0) * sin(vIndoorWoodPos.y * 165.0 + vIndoorWoodPos.z * 140.0);
             float seatBackZone = smoothstep(-0.34, -0.18, vIndoorWoodPos.y) * (1.0 - smoothstep(0.18, 0.34, vIndoorWoodPos.y));
             float chairAo = 1.0 - seatBackZone * 0.42;
             diffuseColor.rgb *= (0.76 + 0.08 * grainA + 0.04 * stitchPebble) * chairAo;
           }
           if (abs(uIndoorWoodMode - 5.0) < 0.4 && vIndoorWoodPos.y > 0.0002 && vIndoorWoodPos.y < 0.008) {
             // Crisp 1928 Compagnie Internationale des Wagons-Lits Orient Express 1st-Class boarding ticket engraving
             // (replaces blurry blank white rectangle next to Pullman tea glass with 0 extra draw calls!)
             vec2 tp = vIndoorWoodPos.xz;
             if (tp.x > -0.286 && tp.x < -0.198 && tp.y > -0.238 && tp.y < -0.172) {
               vec2 tc = (tp - vec2(-0.242, -0.205));
               float cT = 0.970; float sT = 0.242;
               vec2 tu = vec2(tc.x * cT + tc.y * sT, -tc.x * sT + tc.y * cT);
               vec2 uvT = vec2(tu.x / 0.072 + 0.5, tu.y / 0.036 + 0.5);
               if (uvT.x > 0.0 && uvT.x < 1.0 && uvT.y > 0.0 && uvT.y < 1.0) {
                 vec3 stock = mix(vec3(0.58, 0.51, 0.38), vec3(0.46, 0.39, 0.28), smoothstep(0.25, 0.95, length(uvT - 0.5)));
                 float dxE = min(uvT.x, 1.0 - uvT.x);
                 float dyE = min(uvT.y, 1.0 - uvT.y);
                 float edgeMin = min(dxE * 1.9, dyE);
                 float outerBorder = smoothstep(0.055, 0.078, edgeMin) * (1.0 - smoothstep(0.105, 0.132, edgeMin));
                 float innerGold = smoothstep(0.145, 0.165, edgeMin) * (1.0 - smoothstep(0.185, 0.208, edgeMin));
                 float headerBar = smoothstep(0.68, 0.72, uvT.y) * (1.0 - smoothstep(0.84, 0.87, uvT.y)) * step(0.10, uvT.x) * step(uvT.x, 0.68);
                 float ruleA = (1.0 - smoothstep(0.015, 0.038, abs(uvT.y - 0.50))) * step(0.14, uvT.x) * step(uvT.x, 0.64);
                 float ruleB = (1.0 - smoothstep(0.014, 0.036, abs(uvT.y - 0.34))) * step(0.18, uvT.x) * step(uvT.x, 0.58);
                 float perfDash = (1.0 - smoothstep(0.008, 0.022, abs(uvT.x - 0.73))) * step(0.0, sin(uvT.y * 44.0));
                 float punchHole = 1.0 - smoothstep(0.055, 0.085, length((uvT - vec2(0.86, 0.50)) * vec2(1.85, 1.0)));
                 vec3 colT = stock;
                 colT = mix(colT, vec3(0.32, 0.042, 0.038), clamp(outerBorder * 0.90 + headerBar * 0.85, 0.0, 0.92));
                 colT = mix(colT, vec3(0.46, 0.31, 0.095), innerGold * 0.85);
                 colT = mix(colT, vec3(0.14, 0.09, 0.06), clamp((ruleA + ruleB) * 0.62 + perfDash * 0.55, 0.0, 0.78));
                 colT = mix(colT, vec3(0.08, 0.045, 0.025), punchHole * 0.92);
                 diffuseColor.rgb = colT;
               }
             }
           }`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
           if (abs(uIndoorWoodMode - 2.0) < 0.4) {
             // Calm hand-rubbed satin oiled honey-walnut planks & matte painted cream chairs (eliminates blown-out white plank glare on right orbit!)
             roughnessFactor = clamp(max(roughnessFactor, 0.64), 0.62, 0.88);
           } else if (abs(uIndoorWoodMode - 3.0) < 0.4) {
             // Deep matte tufted marine leather & hand-rubbed satin dark walnut-bronze chairs (kills bright glossy blue-plastic reflection!)
             float isChairPos = step(0.34, abs(vIndoorWoodPos.x)) + step(vIndoorWoodPos.z, -0.44);
             roughnessFactor = isChairPos > 0.5
               ? clamp(max(roughnessFactor, 0.88), 0.86, 0.96)
               : clamp(max(roughnessFactor, 0.66), 0.64, 0.84);
           } else if (abs(uIndoorWoodMode - 4.0) < 0.4) {
             // Carved conservatory oxblood-mahogany chairs & warm matte Chesterfield leather
             roughnessFactor = clamp(max(roughnessFactor, 0.56), 0.56, 0.80);
           } else if (abs(uIndoorWoodMode - 5.0) < 0.4) {
             // Hand-rubbed satin walnut Pullman booth & side-chair backrests (kills blown-out white specular glare on West/East split-screen!)
             roughnessFactor = clamp(max(roughnessFactor, 0.62), 0.62, 0.88);
           } else if (abs(uIndoorWoodMode - 6.0) < 0.4) {
             // Regency walnut club chassis, matte tufted saddle-leather bolster & deep emerald club chairs
             roughnessFactor = clamp(max(roughnessFactor, 0.54), 0.54, 0.82);
           }`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
           if (abs(uIndoorWoodMode - 6.0) < 0.4 && vIndoorWoodPos.y > 0.008 && vIndoorWoodPos.y < 0.058) {
             // Warm HDR backlit beeswax votive candle inside Portrait-safe crystal holder at (+0.218, -0.202)!
             vec2 vd = vIndoorWoodPos.xz - vec2(0.218, -0.202);
             if (length(vd) < 0.022) {
               float topGlow = smoothstep(0.016, 0.052, vIndoorWoodPos.y);
               float flk = 0.84 + 0.16 * sin(uIndoorWoodTime * 8.6);
               totalEmissiveRadiance += vec3(1.55, 0.88, 0.24) * (0.34 + 0.66 * topGlow) * flk;
             }
           }`,
        );
    };
    mat.customProgramCacheKey = () => 'indoor-wood-satin-v3';
    mat.needsUpdate = true;
  }

  private ensurePullmanSilkLampShader(mat: THREE.MeshStandardMaterial): void {
    if (this.pullmanSilkHookedMaterials.has(mat)) return;
    this.pullmanSilkHookedMaterials.add(mat);
    const prevCompile = mat.onBeforeCompile;
    mat.onBeforeCompile = (shader, renderer) => {
      if (prevCompile) {
        prevCompile(shader, renderer);
      }
      shader.uniforms.uSilkTime = this.dappleTimeUniform;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nvarying vec2 vSilkShadeUv;`)
        .replace('#include <uv_vertex>', `#include <uv_vertex>\nvSilkShadeUv = uv;`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\nuniform float uSilkTime;\nvarying vec2 vSilkShadeUv;`)
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
           // Translucent HDR backlit amber-silk glow strongest around inner bulb core, silhouetted cleanly by opaque bullion brass trim bands!
           // Radiates > 1.25 linear HDR radiance in center silk so 35mm CinemaPostPipeline produces real silky optical bloom & Kodak halation!
           float silkCore = exp(-pow((vSilkShadeUv.y - 0.42) / 0.34, 2.0));
           float notBottomTrim = smoothstep(0.095, 0.135, vSilkShadeUv.y);
           float notTopTrim = 1.0 - smoothstep(0.875, 0.915, vSilkShadeUv.y);
           float pleatTrans = 0.74 + 0.26 * cos(vSilkShadeUv.x * 175.929);
           float railWarmth = 0.94 + 0.06 * sin(uSilkTime * 2.1);
           float backlitFactor = (0.38 + 0.86 * silkCore) * notBottomTrim * notTopTrim * pleatTrans * railWarmth;
           vec3 bulbCoreBoost = vec3(1.18, 0.92, 0.56) * silkCore * silkCore * notBottomTrim * notTopTrim * pleatTrans * 0.55;
           totalEmissiveRadiance = totalEmissiveRadiance * backlitFactor + bulbCoreBoost;`,
        );
    };
    mat.customProgramCacheKey = () => 'pullman-silk-lamp-v2';
    mat.needsUpdate = true;
  }

  private ensurePullmanCupShader(mat: THREE.MeshStandardMaterial): void {
    if (this.pullmanCupHookedMaterials.has(mat)) return;
    this.pullmanCupHookedMaterials.add(mat);
    const prevCompile = mat.onBeforeCompile;
    mat.onBeforeCompile = (shader, renderer) => {
      if (prevCompile) {
        prevCompile(shader, renderer);
      }
      shader.uniforms.uPullCupMode = this.playfieldWorldModeUniform;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vPullCupPos;\nvarying vec3 vPullCupNorm;`)
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>\nvPullCupPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvPullCupNorm = normalize(mat3(modelMatrix) * objectNormal);`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\nuniform float uPullCupMode;\nvarying vec3 vPullCupPos;\nvarying vec3 vPullCupNorm;`)
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           if (abs(uPullCupMode - 5.0) < 0.4 && vPullCupPos.y > 0.0005) {
             // Portrait-safe left (-0.264, -0.296): Turned antique-brass saucer coaster (y < 0.006) + Sculpted scalloped sterling-silver filigree podstakannik!
             vec2 cd = vPullCupPos.xz - vec2(-0.264, -0.296);
             float rCup = length(cd);
             if (rCup < 0.058) {
               float angC = atan(cd.y, cd.x);
               float pbrGrain = clamp(dot(diffuseColor.rgb, vec3(0.30, 0.59, 0.11)) * 1.45, 0.58, 1.24);
               if (vPullCupPos.y < 0.0060) {
                 // Tiny turned antique-brass saucer coaster beneath podstakannik
                 diffuseColor.rgb = vec3(0.72, 0.52, 0.21) * pbrGrain;
               } else {
                 // Scalloped brushed sterling-silver filigree cup holder with subtle oxidized Art-Deco arches & midnight-navy Wagons-Lits crest band
                 float flutes = 0.82 + 0.18 * cos(angC * 16.0);
                 float filigreeArch = 0.85 + 0.15 * sin(angC * 8.0 + vPullCupPos.y * 140.0);
                 vec3 sterlingSilver = vec3(0.76, 0.78, 0.83) * flutes * filigreeArch * pbrGrain;
                 float navyBand = smoothstep(0.028, 0.030, vPullCupPos.y) * (1.0 - smoothstep(0.038, 0.040, vPullCupPos.y));
                 float goldBeadA = exp(-pow((vPullCupPos.y - 0.0275) / 0.0012, 2.0));
                 float goldBeadB = exp(-pow((vPullCupPos.y - 0.0405) / 0.0012, 2.0));
                 vec3 holder = mix(sterlingSilver, vec3(0.06, 0.11, 0.24) * flutes, navyBand * 0.76);
                 holder = mix(holder, vec3(0.84, 0.66, 0.28), clamp(goldBeadA + goldBeadB, 0.0, 1.0) * 0.85);
                 diffuseColor.rgb = holder;
               }
             }
           }`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
           if (abs(uPullCupMode - 5.0) < 0.4 && vPullCupPos.y > 0.0005 && length(vPullCupPos.xz - vec2(-0.264, -0.296)) < 0.058) {
             roughnessFactor = clamp(roughnessFactor, 0.18, 0.34);
           }`,
        )
        .replace(
          '#include <metalnessmap_fragment>',
          `#include <metalnessmap_fragment>
           if (abs(uPullCupMode - 5.0) < 0.4 && vPullCupPos.y > 0.0005 && length(vPullCupPos.xz - vec2(-0.264, -0.296)) < 0.058) {
             float navyM = smoothstep(0.028, 0.030, vPullCupPos.y) * (1.0 - smoothstep(0.038, 0.040, vPullCupPos.y));
             metalnessFactor = mix(0.90, 0.22, navyM);
           }`,
        );
    };
    mat.customProgramCacheKey = () => 'pullman-podstakannik-silver-v4';
    mat.needsUpdate = true;
  }

  private ensurePullmanTeaGlassShader(mat: THREE.MeshStandardMaterial): void {
    if (this.pullmanTeaHookedMaterials.has(mat)) return;
    this.pullmanTeaHookedMaterials.add(mat);
    const prevCompile = mat.onBeforeCompile;
    mat.onBeforeCompile = (shader, renderer) => {
      if (prevCompile) {
        prevCompile(shader, renderer);
      }
      shader.uniforms.uPullGlassMode = this.playfieldWorldModeUniform;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vPullGlassPos;\nvarying vec3 vPullGlassNorm;`)
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>\nvPullGlassPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvPullGlassNorm = normalize(mat3(modelMatrix) * objectNormal);`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\nuniform float uPullGlassMode;\nvarying vec3 vPullGlassPos;\nvarying vec3 vPullGlassNorm;`)
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           if (abs(uPullGlassMode - 5.0) < 0.4 && vPullGlassPos.y > 0.008) {
             vec2 gd = vPullGlassPos.xz - vec2(-0.264, -0.296);
             float rG = length(gd);
             if (rG < 0.048) {
               float angG = atan(gd.y, gd.x);
               float facets = 0.70 + 0.30 * pow(abs(cos(angG * 6.0)), 1.8);
               // BUG-004 + Stage 4 C4: Rich luminous Darjeeling amber-ruby tea filled cleanly inside crystal rim (kills pale grey cup cylinder!)
               float teaFill = 1.0 - smoothstep(0.064, 0.069, vPullGlassPos.y);
               float meniscus = exp(-pow((vPullGlassPos.y - 0.0665) / 0.0024, 2.0));
               float rimEdge = smoothstep(0.071, 0.076, vPullGlassPos.y);
               float topLiquidMask = smoothstep(0.58, 0.88, vPullGlassNorm.y) * teaFill;
               float radialEdge = smoothstep(0.010, 0.025, rG);
               vec3 amberSide = mix(vec3(0.36, 0.08, 0.012), vec3(0.92, 0.44, 0.08), facets * 0.72 + meniscus * 0.48);
               vec3 darkTeaSurface = mix(vec3(0.18, 0.036, 0.008), vec3(0.84, 0.40, 0.09), radialEdge * 0.85);
               vec3 amberTea = mix(amberSide, darkTeaSurface, topLiquidMask);
               vec3 clearCrystal = vec3(0.76, 0.82, 0.86) * (0.72 + 0.28 * facets);
               diffuseColor.rgb = mix(clearCrystal, amberTea, teaFill);
               diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.84, 0.42), max(meniscus * 0.72, topLiquidMask * radialEdge * 0.55));
               diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.96, 0.94, 0.88), rimEdge * 0.55);
               diffuseColor.a = clamp(mix(0.28, 0.86, teaFill) + meniscus * 0.20 + rimEdge * 0.18, 0.22, 0.92);
             } else if (vPullGlassPos.y > 0.108 && length(vPullGlassPos.xz - vec2(0.264, -0.296)) < 0.034) {
               // Warm frosted inner opal lamp bulb inside pleated silk shade at (+0.264, -0.296)!
               diffuseColor.rgb = vec3(1.0, 0.90, 0.68);
               diffuseColor.a = 0.92;
             }
           }`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
           if (abs(uPullGlassMode - 5.0) < 0.4) {
             if (vPullGlassPos.y > 0.108 && length(vPullGlassPos.xz - vec2(0.264, -0.296)) < 0.034) {
               totalEmissiveRadiance += vec3(1.18, 0.82, 0.36);
             } else if (vPullGlassPos.y > 0.012 && length(vPullGlassPos.xz - vec2(-0.264, -0.296)) < 0.046) {
               vec3 tV = normalize(cameraPosition - vPullGlassPos);
               vec3 tN = normalize(vPullGlassNorm);
               float fresT = pow(1.0 - abs(dot(tN, tV)), 2.8);
               float specRim = smoothstep(0.052, 0.060, vPullGlassPos.y) * (1.0 - smoothstep(0.060, 0.070, vPullGlassPos.y));
               totalEmissiveRadiance += vec3(0.92, 0.62, 0.24) * (fresT * 0.36 + specRim * 0.26);
             }
           }`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
           if (abs(uPullGlassMode - 5.0) < 0.4 && vPullGlassPos.y > 0.008 && length(vPullGlassPos.xz - vec2(-0.264, -0.296)) < 0.048) {
             roughnessFactor = 0.04;
           }`,
        );
    };
    mat.customProgramCacheKey = () => 'pullman-amber-tea-glass-v3';
    mat.needsUpdate = true;
  }

  private ensureAquariumCrystalTumblerShader(mat: THREE.MeshStandardMaterial): void {
    if (this.aquariumTumblerHookedMaterials.has(mat)) return;
    this.aquariumTumblerHookedMaterials.add(mat);
    const prevCompile = mat.onBeforeCompile;
    mat.onBeforeCompile = (shader, renderer) => {
      if (prevCompile) {
        prevCompile(shader, renderer);
      }
      shader.uniforms.uGlassMode = this.playfieldWorldModeUniform;
      shader.uniforms.uGlassTime = this.dappleTimeUniform;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vGlassWorldPos;\nvarying vec3 vGlassWorldNorm;`)
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>\nvGlassWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvGlassWorldNorm = normalize(mat3(modelMatrix) * objectNormal);`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\nuniform float uGlassMode;\nuniform float uGlassTime;\nvarying vec3 vGlassWorldPos;\nvarying vec3 vGlassWorldNorm;`)
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           if (abs(uGlassMode - 3.0) < 0.4) {
             // Aligned 1:1 to Portrait-safe right nautical glass/porthole lamp (+0.254, -0.258)!
             vec2 gd = vGlassWorldPos.xz - vec2(0.254, -0.258);
             if (length(gd) < 0.062) {
               float angG = atan(gd.y, gd.x);
               float facetRidge = pow(abs(sin(angG * 6.0)), 3.0);
               float diamondEtch = smoothstep(0.058, 0.062, vGlassWorldPos.y) * (1.0 - smoothstep(0.074, 0.078, vGlassWorldPos.y))
                                 * smoothstep(0.45, 0.85, abs(sin(angG * 12.0 + vGlassWorldPos.y * 280.0)) * abs(sin(angG * 12.0 - vGlassWorldPos.y * 280.0)));
               float waterBody = 1.0 - smoothstep(0.050, 0.056, vGlassWorldPos.y);
               float meniscus = exp(-pow((vGlassWorldPos.y - 0.053) / 0.0028, 2.0));
               float heavyBase = 1.0 - smoothstep(0.010, 0.020, vGlassWorldPos.y);
               float shimmer = 0.85 + 0.15 * sin(uGlassTime * 2.4 + angG * 4.0);
               vec3 crystalTint = mix(vec3(0.68, 0.86, 0.90), vec3(0.32, 0.72, 0.80), waterBody * 0.65);
               crystalTint += vec3(0.28, 0.34, 0.36) * (facetRidge * 0.55 + diamondEtch * 0.65 + heavyBase * 0.35);
               crystalTint += vec3(0.35, 0.52, 0.58) * meniscus * shimmer;
               diffuseColor.rgb = clamp(crystalTint, 0.0, 1.0);
               diffuseColor.a = clamp(0.26 + facetRidge * 0.24 + meniscus * 0.38 + heavyBase * 0.28 + diamondEtch * 0.22, 0.22, 0.86);
             }
           }`,
        );
    };
    mat.customProgramCacheKey = () => 'aquarium-crystal-tumbler-v1';
    mat.needsUpdate = true;
  }

  private ensureConservatoryWaxGlowShader(mat: THREE.MeshStandardMaterial): void {
    if (this.conservatoryWaxHookedMaterials.has(mat)) return;
    this.conservatoryWaxHookedMaterials.add(mat);
    const prevCompile = mat.onBeforeCompile;
    mat.onBeforeCompile = (shader, renderer) => {
      if (prevCompile) {
        prevCompile(shader, renderer);
      }
      shader.uniforms.uWaxMode = this.playfieldWorldModeUniform;
      shader.uniforms.uWaxTime = this.dappleTimeUniform;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vWaxWorldPos;`)
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>\nvWaxWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\nuniform float uWaxMode;\nuniform float uWaxTime;\nvarying vec3 vWaxWorldPos;`)
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
           if (abs(uWaxMode - 4.0) < 0.4 && vWaxWorldPos.y > 0.014 && vWaxWorldPos.y < 0.058) {
             // Portrait-safe right hurricane lantern beeswax pillar at (+0.278, -0.264) glowing warmly from the teardrop wick flame above!
             if (length(vWaxWorldPos.xz - vec2(0.278, -0.264)) < 0.022) {
               float topW = smoothstep(0.020, 0.052, vWaxWorldPos.y);
               float flk = 0.84 + 0.16 * sin(uWaxTime * 9.8);
               totalEmissiveRadiance += vec3(1.62, 0.94, 0.26) * (0.36 + 0.64 * topW) * flk;
             }
           }`,
        );
    };
    mat.customProgramCacheKey = () => 'conservatory-wax-glow-v2';
    mat.needsUpdate = true;
  }

  private ensureCrystalCandleGlassShader(mat: THREE.MeshStandardMaterial): void {
    if (this.crystalGlassHookedMaterials.has(mat)) return;
    this.crystalGlassHookedMaterials.add(mat);
    const prevCompile = mat.onBeforeCompile;
    mat.onBeforeCompile = (shader, renderer) => {
      if (prevCompile) {
        prevCompile(shader, renderer);
      }
      shader.uniforms.uGlassMode = this.playfieldWorldModeUniform;
      shader.uniforms.uGlassTime = this.dappleTimeUniform;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vGlassWPos;\nvarying vec3 vGlassWNorm;`)
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>\nvGlassWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvGlassWNorm = normalize(mat3(modelMatrix) * objectNormal);`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>\nuniform float uGlassMode;\nuniform float uGlassTime;\nvarying vec3 vGlassWPos;\nvarying vec3 vGlassWNorm;`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
           vec3 gV = normalize(cameraPosition - vGlassWPos);
           vec3 gN = normalize(vGlassWNorm);
           float fresG = pow(1.0 - abs(dot(gN, gV)), 2.6);
           if (abs(uGlassMode - 3.0) < 0.4) {
             // North Star 02b Aquarium tabletop brass hurricane ship lantern (+0.254, -0.258): warm glowing 2700K incandescent filament core!
             float dAqL = length(vGlassWPos.xz - vec2(0.254, -0.258));
             if (dAqL < 0.068 || vGlassWPos.x > 0.14) {
               float filamentBand = exp(-pow((vGlassWPos.y - 0.068) / 0.032, 2.0));
               float flkAq = 0.92 + 0.08 * sin(uGlassTime * 6.4);
               totalEmissiveRadiance += vec3(2.20, 1.32, 0.36) * (0.34 + filamentBand * 0.74 + fresG * 0.50) * flkAq;
             }
           } else if (abs(uGlassMode - 4.0) < 0.4) {
             // Conservatory borosilicate hurricane chimney at (+0.278, -0.264): warm amber flame refraction + crisp Fresnel glass edge sparkle!
             float dH = length(vGlassWPos.xz - vec2(0.278, -0.264));
             if (dH < 0.042) {
               float flameBand = exp(-pow((vGlassWPos.y - 0.064) / 0.028, 2.0));
               float flkG = 0.86 + 0.14 * sin(uGlassTime * 9.8);
               totalEmissiveRadiance += vec3(1.55, 0.92, 0.32) * (flameBand * 0.42 + fresG * 0.48) * flkG;
             }
           } else if (abs(uGlassMode - 6.0) < 0.4) {
             // Velvet Club faceted crystal candle-lamp (+0.266, -0.260) & cut-crystal bourbon rocks tumbler (-0.266, -0.260)
             if (vGlassWPos.x > 0.0) {
               float flkV = 0.86 + 0.14 * sin(uGlassTime * 8.6);
               float bandV = exp(-pow((vGlassWPos.y - 0.056) / 0.026, 2.0));
               totalEmissiveRadiance += vec3(1.48, 0.88, 0.30) * (bandV * 0.34 + fresG * 0.52) * flkV;
             } else {
               // Suppress overhead flat-top glare on bourbon tumbler/ice cube so zero pale-white artifact glows from top-down camera!
               float sideWallMask = 1.0 - smoothstep(0.65, 0.92, abs(gN.y));
               totalEmissiveRadiance += vec3(0.45, 0.34, 0.18) * fresG * 0.28 * sideWallMask;
             }
           }`,
        );
    };
    mat.customProgramCacheKey = () => 'crystal-candle-glass-fresnel-v2';
    mat.needsUpdate = true;
  }

  private ensureParkWoodAndPropsShader(mat: THREE.MeshStandardMaterial): void {
    if (this.parkWoodHookedMaterials.has(mat)) return;
    this.parkWoodHookedMaterials.add(mat);
    const prevCompile = mat.onBeforeCompile;
    mat.onBeforeCompile = (shader, renderer) => {
      if (prevCompile) {
        prevCompile(shader, renderer);
      }
      shader.uniforms.uParkWoodTime = this.dappleTimeUniform;
      shader.uniforms.uParkWoodActive = this.dappleStrengthUniform;
      shader.uniforms.uHideParkCornerProps = this.hideParkCornerPropsUniform;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uParkWoodActive;
           uniform vec2 uHideParkCornerProps;
           varying vec3 vParkWoodWorldPos;
           varying vec3 vParkWoodUnscaledPos;
           varying vec3 vParkWoodLocalPos;
           varying vec3 vParkWoodNormal;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           vec3 pwWpInit = (modelMatrix * vec4(transformed, 1.0)).xyz;
           float pwScaleX = max(0.001, length(modelMatrix[0].xyz));
           float pwScaleZ = max(0.001, length(modelMatrix[2].xyz));
           vec3 pwUnscaledInit = vec3(pwWpInit.x / pwScaleX, pwWpInit.y, pwWpInit.z / pwScaleZ);
           if (uParkWoodActive > 0.5 && pwUnscaledInit.y > -0.001 && abs(pwUnscaledInit.x) < 0.455 && abs(pwUnscaledInit.z) < 0.365) {
             bool isBoltV = abs(abs(pwUnscaledInit.x) - 0.422) < 0.012 && pwUnscaledInit.y < 0.0042;
             // Synced 1:1 with exact Portrait-safe GLB prop coordinates even when StaticTable.scale.x = 1.16 in 6-Max Poker!
             bool hideWestProp = uHideParkCornerProps.x > 0.5 && !isBoltV &&
               (length(pwUnscaledInit.xz - vec2(-0.310, -0.308)) < 0.052 || max(abs(pwUnscaledInit.x + 0.284), abs(pwUnscaledInit.z + 0.298)) < 0.076);
             bool hideEastProp = uHideParkCornerProps.y > 0.5 && !isBoltV &&
               (length(pwUnscaledInit.xz - vec2(0.258, -0.304)) < 0.054 || length(pwUnscaledInit.xz - vec2(0.326, -0.286)) < 0.064);
             if (hideWestProp || hideEastProp) {
               transformed.y = -0.024;
               pwWpInit = (modelMatrix * vec4(transformed, 1.0)).xyz;
               pwUnscaledInit = vec3(pwWpInit.x / pwScaleX, pwWpInit.y, pwWpInit.z / pwScaleZ);
             }
           }
           vParkWoodLocalPos = transformed;
           vParkWoodWorldPos = pwWpInit;
           vParkWoodUnscaledPos = pwUnscaledInit;
           vParkWoodNormal = normalize(mat3(modelMatrix) * objectNormal);`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uParkWoodTime;
           uniform float uParkWoodActive;
           varying vec3 vParkWoodWorldPos;
           varying vec3 vParkWoodUnscaledPos;
           varying vec3 vParkWoodLocalPos;
           varying vec3 vParkWoodNormal;
           float gPropIsAboveTable = 0.0;
           float gIsNonWoodPart = 0.0;
           float gPropKind = 0.0; // 0=cedar, 1=brass/bolt, 2=steel, 3=enamel_mug, 4=leather, 5=tartan, 6=cork, 7=coffee, 8=dial, 9=weathered_bronze_shoe
           float gThermosLeatherBlend = -1.0;
           float gWoodGrainLuma = 0.5;

           float pwHash(vec2 p) {
             p = fract(p * vec2(127.1, 311.7));
             p += dot(p, p + 34.23);
             return fract(p.x * p.y);
           }`,
        )
        .replace(
          '#include <map_fragment>',
          `#ifdef USE_MAP
             gPropIsAboveTable = (uParkWoodActive > 0.5 && vParkWoodUnscaledPos.y > 0.0008 && abs(vParkWoodUnscaledPos.x) < 0.455 && abs(vParkWoodUnscaledPos.z) < 0.365) ? 1.0 : 0.0;
             gIsNonWoodPart = (gPropIsAboveTable > 0.5 || (uParkWoodActive > 0.5 && vParkWoodUnscaledPos.y < -0.714)) ? 1.0 : 0.0;
             if (gIsNonWoodPart < 0.5) {
               vec4 sampledDiffuseColor = texture2D(map, vMapUv);
               gWoodGrainLuma = dot(sampledDiffuseColor.rgb, vec3(0.299, 0.587, 0.114));
               diffuseColor *= sampledDiffuseColor;
             }
           #endif`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           if (uParkWoodActive > 0.5) {
             if (gPropIsAboveTable > 0.5) {
               vec3 wp = vParkWoodUnscaledPos;
               vec2 xz = wp.xz;
               // Synced 1:1 to Portrait-safe Park Bench GLB diorama prop centers (park_bench_table.glb)!
               float dThermos = length(xz - vec2(0.258, -0.304));
               float dMug = length(xz - vec2(0.326, -0.286));
               float dClothBox = max(abs(xz.x + 0.284), abs(xz.y + 0.298));
               float dCompass = length(xz - vec2(-0.310, -0.308));

               if (abs(xz.x) > 0.405 && wp.y < 0.0055) {
                 // Hammered bronze carriage bolts
                 gPropKind = 1.0;
               } else if (dCompass < 0.032 || dClothBox < 0.056) {
                 if (wp.y < 0.0074) {
                   // Folded forest tartan wool cloth: rich woven plaid threads
                   gPropKind = 5.0;
                   vec2 tc = (xz - vec2(-0.284, -0.298)) * 115.0;
                   float stripeA = smoothstep(0.65, 0.92, abs(sin(tc.x)));
                   float stripeB = smoothstep(0.65, 0.92, abs(sin(tc.y)));
                   float goldThread = smoothstep(0.92, 0.99, abs(sin(tc.x * 0.5 + 0.4))) + smoothstep(0.92, 0.99, abs(sin(tc.y * 0.5 + 0.4)));
                   diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.55, 0.72, 0.65), (stripeA + stripeB) * 0.28);
                   diffuseColor.rgb += vec3(0.14, 0.09, 0.02) * min(1.0, goldThread) * 0.35;
                 } else if (dCompass < 0.0205 && wp.y > 0.0195 && vParkWoodNormal.y > 0.65) {
                   // Ivory pocket compass dial face + crisp engraved rose lines, cardinal ticks & crimson North needle!
                   gPropKind = 8.0;
                   vec2 dl = (xz - vec2(-0.310, -0.308)) / 0.0190;
                   float rDial = length(dl);
                   float ring = smoothstep(0.76, 0.82, rDial) * (1.0 - smoothstep(0.86, 0.92, rDial));
                   float crossHair = (1.0 - smoothstep(0.02, 0.075, abs(dl.x))) * step(rDial, 0.80)
                                   + (1.0 - smoothstep(0.02, 0.075, abs(dl.y))) * step(rDial, 0.80);
                   float needleN = (1.0 - smoothstep(0.03, 0.115, abs(dl.x * 0.8 + dl.y * 0.6))) * step(0.0, -dl.y * 0.8 + dl.x * 0.6) * step(rDial, 0.72);
                   float needleS = (1.0 - smoothstep(0.03, 0.105, abs(dl.x * 0.8 + dl.y * 0.6))) * step(0.0, dl.y * 0.8 - dl.x * 0.6) * step(rDial, 0.66);
                   diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.08, 0.06, 0.04), clamp(ring * 0.80 + crossHair * 0.46 + needleS * 0.75, 0.0, 0.88));
                   diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.08, 0.05), needleN * 0.92);
                 } else if (dCompass > 0.0265 && wp.y < 0.0102) {
                   // Matte cream park scorecard sheet with fine ruled score lines (ZERO metallic reflection!)
                   gPropKind = 5.0;
                   float lineY = 1.0 - smoothstep(0.0, 0.12, abs(fract((xz.y + 0.33) * 85.0) - 0.5));
                   diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.48, 0.56), lineY * 0.18);
                 } else {
                   // Stepped antique-brass pocket compass bezel, winding crown & bow ring
                   gPropKind = 1.0;
                 }
               } else if (dThermos < 0.038) {
                 // Handcrafted Heritage Park Thermos: ribbed brushed-steel drinking cup cap + antique-brass collar bands + woven forest-green hammertone/tartan enamel barrel + brass base!
                 float angT = atan(xz.y + 0.304, xz.x - 0.258);
                 if (wp.y > 0.114) {
                   // Ribbed brushed-steel vintage drinking cup cap with crisp vertical knurled grip flutes
                   gPropKind = 2.0;
                   float flutes = 0.84 + 0.16 * cos(angT * 20.0);
                   float rimBand = 1.0 - 0.26 * exp(-pow((wp.y - 0.119) / 0.0022, 2.0));
                   diffuseColor.rgb = vec3(0.76, 0.78, 0.80) * flutes * rimBand;
                 } else if (wp.y > 0.098) {
                   // Tapered brushed stainless shoulder & machined antique-brass neck collar
                   float isBrassCollar = step(0.107, wp.y);
                   gPropKind = isBrassCollar > 0.5 ? 1.0 : 2.0;
                   float brush = 0.92 + 0.08 * sin(angT * 32.0 + wp.y * 280.0);
                   diffuseColor.rgb = mix(vec3(0.72, 0.74, 0.77), vec3(0.68, 0.50, 0.21), isBrassCollar) * brush;
                 } else if (wp.y > 0.087) {
                   // Warm antique-brass upper collar ring & natural cork accent groove
                   gPropKind = 1.0;
                   float rib = 0.88 + 0.12 * sin(wp.y * 540.0);
                   diffuseColor.rgb = vec3(0.66, 0.49, 0.20) * rib;
                 } else if (wp.y < 0.021) {
                   // Ribbed weathered antique-brass bottom bumper foot
                   gPropKind = 1.0;
                   float baseRib = 0.86 + 0.14 * sin(wp.y * 520.0);
                   diffuseColor.rgb = vec3(0.56, 0.41, 0.18) * baseRib;
                 } else {
                   // Heritage forest-green hammertone & woven Scottish tartan enamel sleeve with tactile saddle-leather stitched waist band
                   gPropKind = 5.0;
                   gThermosLeatherBlend = 0.46;
                   float tx = fract(angT * 2.5465);
                   float ty = fract((wp.y - 0.021) * 34.0);
                   float bandX = smoothstep(0.18, 0.24, tx) * (1.0 - smoothstep(0.48, 0.54, tx));
                   float bandY = smoothstep(0.18, 0.24, ty) * (1.0 - smoothstep(0.48, 0.54, ty));
                   float goldX = smoothstep(0.70, 0.74, tx) * (1.0 - smoothstep(0.76, 0.80, tx));
                   float goldY = smoothstep(0.70, 0.74, ty) * (1.0 - smoothstep(0.76, 0.80, ty));
                   float hammer = 0.90 + 0.10 * sin(angT * 28.0 + sin(wp.y * 220.0) * 1.4) * cos(wp.y * 310.0);
                   vec3 tartanBase = vec3(0.09, 0.26, 0.16);
                   vec3 tartanCrimson = vec3(0.46, 0.09, 0.09);
                   vec3 tartanNavy = vec3(0.06, 0.12, 0.20);
                   vec3 colT = mix(tartanBase, tartanCrimson, clamp(bandX * 0.68 + bandY * 0.68, 0.0, 1.0));
                   colT = mix(colT, tartanNavy, bandX * bandY * 0.60);
                   colT = mix(colT, vec3(0.76, 0.60, 0.22), clamp(goldX + goldY, 0.0, 1.0) * 0.84);
                   float collarGroove = 1.0 - 0.30 * (exp(-pow((wp.y - 0.024) / 0.0018, 2.0)) + exp(-pow((wp.y - 0.084) / 0.0018, 2.0)));
                   float barrelRib = 0.93 + 0.07 * sin(wp.y * 360.0);
                   diffuseColor.rgb = colT * hammer * collarGroove * barrelRib;
                 }
               } else if (dMug < 0.064) {
                 if (wp.y < 0.0044) {
                   // Matte toasted porous cork coaster (ZERO metallic yellow pancake!)
                   gPropKind = 6.0;
                   float grain = pwHash(floor(xz * 260.0));
                   diffuseColor.rgb = vec3(0.36, 0.23, 0.12) * (0.82 + 0.32 * grain);
                 } else if (wp.y > 0.050 && wp.y < 0.058 && dMug < 0.0285 && vParkWoodNormal.y > 0.65) {
                   // Glossy hot black coffee surface with warm golden crema meniscus rim sheen!
                   gPropKind = 7.0;
                   float meniscus = smoothstep(0.019, 0.0272, dMug);
                   diffuseColor.rgb += vec3(0.11, 0.062, 0.022) * meniscus;
                 } else if (wp.y > 0.0605 && dMug > 0.0265) {
                   // Rolled brushed-steel enamel mug rim
                   gPropKind = 2.0;
                 } else {
                   // Glossy hand-speckled ceramic camp mug (smooth fwidth-antialiased organic enamel flecks — zero 1px salt noise!)
                   gPropKind = 3.0;
                   float angM = atan(xz.y + 0.286, xz.x - 0.326);
                   vec2 spUv = vec2(angM * 12.0, wp.y * 165.0);
                   vec2 spId = floor(spUv);
                   vec2 spLoc = fract(spUv) - 0.5;
                   float hA = pwHash(spId + vec2(3.1, 7.7));
                   float hB = pwHash(spId + vec2(19.4, 2.3));
                   vec2 jitter = (vec2(hA, hB) - 0.5) * 0.45;
                   float rFleck = length(spLoc - jitter);
                   float fleckSize = mix(0.11, 0.20, hB);
                   float aaF = max(0.03, length(fwidth(spUv)) * 0.85);
                   float hasFleck = smoothstep(0.76, 0.86, hA);
                   float sp = (1.0 - smoothstep(fleckSize - aaF, fleckSize + aaF, rFleck)) * hasFleck;
                   diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.72, 0.78, 0.72), sp * 0.48);
                 }
               } else {
                 gPropKind = 1.0;
               }
             } else {
               // Cedar chairs, table A-frame legs, cross-battens & bronze shoes unified with oiled Western Red Cedar!
               vec3 wp = vParkWoodWorldPos;
               float isBronzeShoe = (wp.y < -0.714) ? 1.0 : 0.0;
               if (isBronzeShoe > 0.5) {
                 // Calm dark weathered cast-bronze terrace shoe (NO wood map/normalMap -> ZERO orange specular glitter fireflies!)
                 gPropKind = 9.0;
                 float shoeFloorAo = mix(0.60, 1.0, smoothstep(-0.740, -0.716, wp.y));
                 diffuseColor.rgb = vec3(0.145, 0.105, 0.064) * shoeFloorAo;
               } else {
                 // Physical joinery shading: sunlit top slat bevel catchlights + under-seat & floor-contact darkening + warm cedar harmony
                 float floorAo = smoothstep(-0.742, -0.56, wp.y);
                 float isChairZone = step(0.46, max(abs(wp.x), abs(wp.z)));
                 float underSeatDip = 1.0 - 0.22 * isChairZone * exp(-pow((wp.y + 0.378) / 0.068, 2.0)) * (1.0 - smoothstep(0.25, 0.75, vParkWoodNormal.y));
                 float underTableShad = 1.0 - 0.10 * smoothstep(-0.32, -0.06, wp.y) * (1.0 - smoothstep(0.32, 0.56, abs(wp.x))) * (1.0 - smoothstep(0.26, 0.44, abs(wp.z)));
                 float slatSunEdge = smoothstep(0.48, 0.94, dot(normalize(vParkWoodNormal), normalize(vec3(0.41, 0.85, -0.32))));
                 diffuseColor.rgb *= vec3(1.16, 1.09, 0.98) * mix(0.76, 1.0, floorAo) * underSeatDip * underTableShad;
                 diffuseColor.rgb += vec3(0.048, 0.030, 0.012) * slatSunEdge * smoothstep(-0.46, 0.20, wp.y);
               }
             }
           }`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
           if (uParkWoodActive > 0.5) {
             if (gThermosLeatherBlend >= 0.0) {
               roughnessFactor = mix(0.18, 0.68, gThermosLeatherBlend);
             } else if (gPropKind > 0.5) {
               if (gPropKind < 1.5) roughnessFactor = 0.24;       // Antique brass / bolts
               else if (gPropKind < 2.5) roughnessFactor = 0.18;  // Brushed stainless steel
               else if (gPropKind < 3.5) roughnessFactor = 0.11;  // Glossy speckled enamel mug
               else if (gPropKind < 4.5) roughnessFactor = 0.68;  // Matte saddle leather
               else if (gPropKind < 5.5) roughnessFactor = 0.92;  // Woven tartan wool cloth
               else if (gPropKind < 6.5) roughnessFactor = 0.94;  // Porous cork coaster
               else if (gPropKind < 7.5) roughnessFactor = 0.06;  // Glossy black coffee
               else if (gPropKind < 8.5) roughnessFactor = 0.16;  // Compass glass crystal dial
               else roughnessFactor = 0.50;                       // Calm weathered terrace bronze leg shoe (ZERO fireflies!)
             } else {
               // Satin oiled cedar chair & leg wood luster (smooth hand-rubbed satin finish — zero harsh micro-normal glitter!)
               roughnessFactor = clamp(mix(0.70, 0.46, smoothstep(0.06, 0.28, gWoodGrainLuma)), 0.44, 0.76);
             }
           }`,
        )
        .replace(
          '#include <metalnessmap_fragment>',
          `#include <metalnessmap_fragment>
           if (uParkWoodActive > 0.5 && gThermosLeatherBlend >= 0.0) {
             metalnessFactor = mix(0.86, 0.02, gThermosLeatherBlend);
           } else if (uParkWoodActive > 0.5 && gPropKind > 0.5) {
             if (gPropKind < 1.5) metalnessFactor = 0.84;       // Antique brass / bolts
             else if (gPropKind < 2.5) metalnessFactor = 0.86;  // Brushed stainless steel
             else if (gPropKind < 3.5) metalnessFactor = 0.08;  // Glazed enamel mug
             else if (gPropKind > 8.5) metalnessFactor = 0.52;  // Calm weathered terrace bronze leg shoe
             else if (gPropKind > 7.5) metalnessFactor = 0.16;  // Compass crystal sheen
             else metalnessFactor = 0.02;
           }`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#ifdef USE_NORMALMAP_OBJECTSPACE
             if (gIsNonWoodPart < 0.5) {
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
             if (gIsNonWoodPart < 0.5) {
               vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
               // Stage 3 (#10): Restore full sculpted cedar grain normal relief (0.96 vs legacy 0.44 flat killer!)
               mapN.xy *= normalScale * (uParkWoodActive > 0.5 ? 0.96 : 1.0);
               normal = normalize( tbn * mapN );
             }
           #elif defined( USE_BUMPMAP )
             if (gIsNonWoodPart < 0.5) {
               normal = perturbNormalArb( - vViewPosition, normal, dHdxy_fwd(), faceDirection );
             }
           #endif`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
           // Stage 4 C9 Gold Master [01b_park_hector lower-table pitch-black shadow clip 10.2% -> <0.5% FIX]:
           // Warm golden-hour sandstone patio ground-bounce lighting the shaded Park Bench underside apron beam & front cedar legs (lum ~54-72!)
           if (uParkWoodActive > 0.5 && gIsNonWoodPart < 0.5) {
             float underApronZone = 1.0 - smoothstep(-0.02, 0.05, vParkWoodUnscaledPos.y);
             float shadedSide = 1.0 - smoothstep(0.25, 0.75, vParkWoodNormal.y);
             float bounceMask = underApronZone * (0.45 + 0.55 * shadedSide);
             totalEmissiveRadiance += (diffuseColor.rgb * vec3(0.46, 0.38, 0.28) + vec3(0.034, 0.027, 0.018)) * bounceMask;
           }`,
        );
    };
    mat.customProgramCacheKey = () => 'park-wood-props-v6';
    mat.needsUpdate = true;
  }

  private isCompactMobile(): boolean {
    const shortEdge =
      typeof window !== 'undefined'
        ? Math.min(window.innerWidth || 1280, window.innerHeight || 800)
        : 800;
    const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 3) : 1;
    // Stage 3: Modern 3x DPR phones (412x915-448x998 @ 3x = 1236-1344px) get full 1024px tabletop albedo/normal maps (NOT 512px mush!)
    return shortEdge * dpr < 820;
  }

  public getPair(kind: PbrSurfaceKind): PbrTextureSet {
    const existing = this.cache.get(kind);
    if (existing) return existing;
    const built = buildInitialFallbackSet(kind, this.maxAnisotropy, 256);
    this.cache.set(kind, built);
    this.upgradeWithCurated1kPbr(kind, built);
    return built;
  }

  private upgradeWithCurated1kPbr(kind: PbrSurfaceKind, targetSet: PbrTextureSet): void {
    const spec = CURATED_PBR_SETS[kind];
    if (!spec || this.loadingKinds.has(kind)) return;
    // Same-origin curated assets in ./textures/ load seamlessly both online AND offline via Service Worker / HTTP cache!
    this.loadingKinds.add(kind);

    const mobileCompact = this.isCompactMobile();
    const dim = mobileCompact ? 512 : 1024;
    const repX = spec.repeat ? spec.repeat[0] : 4.2;
    const repY = spec.repeat ? spec.repeat[1] : 4.2;

    void Promise.all([
      spec.albedo ? loadImageAsync(spec.albedo) : Promise.resolve(null),
      spec.normal ? loadImageAsync(spec.normal) : Promise.resolve(null),
      spec.roughness ? loadImageAsync(spec.roughness) : Promise.resolve(null),
    ]).then(([albedoImg, normalImg, roughImg]) => {
      if (this.disposed) return;

      let newMap: THREE.CanvasTexture | null = null;
      let newNormal: THREE.CanvasTexture | null = null;

      if (spec.linearGrainBlend && roughImg) {
        // Straight planed plank timber enhanced with real 1K walnut pore roughness/micro-grain (zero circular burl eyes!)
        const linDim = mobileCompact ? 512 : 512;
        const rc = document.createElement('canvas');
        rc.width = linDim;
        rc.height = linDim;
        const rctx = rc.getContext('2d', { willReadFrequently: true })!;
        rctx.drawImage(roughImg, 0, 0, linDim, linDim);
        const rData = rctx.getImageData(0, 0, linDim, linDim).data;

        const ac = document.createElement('canvas');
        ac.width = linDim;
        ac.height = linDim;
        const actx = ac.getContext('2d', { willReadFrequently: true })!;
        const img = actx.createImageData(linDim, linDim);
        const height = new Float32Array(linDim * linDim);

        for (let y = 0; y < linDim; y += 1) {
          const v = y / linDim;
          for (let x = 0; x < linDim; x += 1) {
            const u = x / linDim;
            const o = (y * linDim + x) * 4;
            const pore = rData[o] / 255;
            const wave = fbmTileable(u, v, 6, 3, 17) * 0.07;
            const streak = fbmTileable(u * 0.35, v * 2.6 + wave, 14, 4, 19);
            const fine = valueNoiseTileable(u * 128, v * 32, 128, 29);
            const hVal = streak * 0.54 + fine * 0.24 + (1.0 - pore) * 0.22;
            height[y * linDim + x] = hVal;
            const lum = Math.max(0.56, Math.min(1.04, 0.87 + (streak - 0.5) * 0.22 + (0.5 - pore) * 0.14));
            img.data[o] = Math.min(255, Math.round(lum * spec.warmth[0] * 255));
            img.data[o + 1] = Math.min(255, Math.round(lum * spec.warmth[1] * 255));
            img.data[o + 2] = Math.min(255, Math.round(lum * spec.warmth[2] * 255));
            img.data[o + 3] = 255;
          }
        }
        actx.putImageData(img, 0, 0);
        newMap = new THREE.CanvasTexture(ac);
        configureTiledTexture(newMap, true, this.maxAnisotropy, repX, repY);
        newNormal = buildNormalFromHeight(height, linDim, 1.85, this.maxAnisotropy, repX, repY);
      } else if (albedoImg && normalImg) {
        const natW = albedoImg.naturalWidth || albedoImg.width || dim;
        const natH = albedoImg.naturalHeight || albedoImg.height || dim;
        const scale = Math.min(1, dim / Math.max(1, Math.max(natW, natH)));
        const outW = Math.max(64, Math.round(natW * scale));
        const outH = Math.max(64, Math.round(natH * scale));

        const ac = document.createElement('canvas');
        ac.width = outW;
        ac.height = outH;
        const actx = ac.getContext('2d', { willReadFrequently: true })!;
        actx.imageSmoothingEnabled = true;
        actx.imageSmoothingQuality = 'high';
        actx.drawImage(albedoImg, 0, 0, outW, outH);

        if (spec.preserveColor && typeof spec.liftToNeutralMean === 'number') {
          // Preserve 100% full RGB hue & saturation while lifting dark photographic wood/metal albedos
          // so GLB vertex-colored surfaces retain radiant, natural full-color texture without black crushing!
          const idata = actx.getImageData(0, 0, outW, outH);
          const d = idata.data;
          let sumLum = 0;
          const nPx = outW * outH;
          for (let i = 0; i < d.length; i += 4) {
            sumLum += (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
          }
          const meanLum = Math.max(0.06, sumLum / Math.max(1, nPx));
          const gain = spec.liftToNeutralMean / meanLum;
          const softClip = (v: number) => (v <= 0.85 ? v : 0.85 + ((v - 0.85) / (1.0 + (v - 0.85) * 1.4)) * 0.15);
          for (let i = 0; i < d.length; i += 4) {
            const r = softClip((d[i] / 255) * gain * spec.warmth[0]);
            const g = softClip((d[i + 1] / 255) * gain * spec.warmth[1]);
            const b = softClip((d[i + 2] / 255) * gain * spec.warmth[2]);
            d[i] = Math.max(0, Math.min(255, Math.round(r * 255)));
            d[i + 1] = Math.max(0, Math.min(255, Math.round(g * 255)));
            d[i + 2] = Math.max(0, Math.min(255, Math.round(b * 255)));
          }
          actx.putImageData(idata, 0, 0);
        } else if (!spec.preserveColor) {
          // High-contrast luminance normalization around 0.88 neutral for vertex-tinted baize, linen & slate!
          const idata = actx.getImageData(0, 0, outW, outH);
          const d = idata.data;
          let sumLum = 0;
          const nPx = outW * outH;
          for (let i = 0; i < d.length; i += 4) {
            sumLum += (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
          }
          const meanLum = sumLum / Math.max(1, nPx);
          for (let i = 0; i < d.length; i += 4) {
            const lum = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
            const norm = Math.max(0.42, Math.min(1.06, 0.88 + (lum - meanLum) * spec.contrast));
            d[i] = Math.min(255, Math.round(norm * spec.warmth[0] * 255));
            d[i + 1] = Math.min(255, Math.round(norm * spec.warmth[1] * 255));
            d[i + 2] = Math.min(255, Math.round(norm * spec.warmth[2] * 255));
          }
          actx.putImageData(idata, 0, 0);
        }

        newMap = new THREE.CanvasTexture(ac);
        configureTiledTexture(newMap, true, this.maxAnisotropy, repX, repY);

        const nc = document.createElement('canvas');
        nc.width = outW;
        nc.height = outH;
        const nctx = nc.getContext('2d', { willReadFrequently: true })!;
        nctx.imageSmoothingEnabled = true;
        nctx.imageSmoothingQuality = 'high';
        nctx.drawImage(normalImg, 0, 0, outW, outH);
        // Re-normalize bilinearly downsampled tangent-space normal vectors to unit length (restores full micro-relief!)
        try {
          const nImg = nctx.getImageData(0, 0, outW, outH);
          const nd = nImg.data;
          for (let i = 0; i < nd.length; i += 4) {
            const nx = nd[i] / 127.5 - 1.0;
            const ny = nd[i + 1] / 127.5 - 1.0;
            const nz = Math.max(0.05, nd[i + 2] / 127.5 - 1.0);
            const invLen = 1.0 / Math.hypot(nx, ny, nz);
            nd[i] = Math.max(0, Math.min(255, Math.round((nx * invLen * 0.5 + 0.5) * 255)));
            nd[i + 1] = Math.max(0, Math.min(255, Math.round((ny * invLen * 0.5 + 0.5) * 255)));
            nd[i + 2] = Math.max(0, Math.min(255, Math.round((nz * invLen * 0.5 + 0.5) * 255)));
          }
          nctx.putImageData(nImg, 0, 0);
        } catch {
          // Keep resized normal canvas if CORS/headless blocks pixel readback
        }
        newNormal = new THREE.CanvasTexture(nc);
        configureTiledTexture(newNormal, false, this.maxAnisotropy, repX, repY);
      } else {
        return;
      }

      let newRough: THREE.CanvasTexture | null = null;
      if (roughImg) {
        const rMaxDim = mobileCompact ? 512 : 1024;
        const rNatW = roughImg.naturalWidth || roughImg.width || rMaxDim;
        const rNatH = roughImg.naturalHeight || roughImg.height || rMaxDim;
        const rScale = Math.min(1, rMaxDim / Math.max(1, Math.max(rNatW, rNatH)));
        const rc = document.createElement('canvas');
        rc.width = Math.max(64, Math.round(rNatW * rScale));
        rc.height = Math.max(64, Math.round(rNatH * rScale));
        const rctx = rc.getContext('2d', { willReadFrequently: true })!;
        rctx.imageSmoothingEnabled = true;
        rctx.imageSmoothingQuality = 'high';
        rctx.drawImage(roughImg, 0, 0, rc.width, rc.height);
        newRough = new THREE.CanvasTexture(rc);
        configureTiledTexture(newRough, false, this.maxAnisotropy, repX, repY);
      }

      const oldMap = targetSet.map;
      const oldNormal = targetSet.normalMap;
      const oldRough = targetSet.roughnessMap;
      targetSet.map = newMap;
      targetSet.normalMap = newNormal;
      targetSet.roughnessMap = newRough;
      if (spec.roughnessDirect && newRough) {
        targetSet.roughness = 1.0;
      }
      if (kind === 'pebbled_leather' || kind === 'pullman_baize') {
        this.pebbledLeatherLoadedUniform.value = 1.0;
      } else if (kind === 'linen_weave') {
        this.curatedPlayfieldLoadedUniform.value.x = 1.0;
      } else if (kind === 'veined_slate') {
        this.curatedPlayfieldLoadedUniform.value.y = 1.0;
      } else if (kind === 'burled_wood') {
        this.curatedPlayfieldLoadedUniform.value.z = 1.0;
      } else if (kind === 'wool_baize') {
        this.curatedPlayfieldLoadedUniform.value.w = 1.0;
      }

      const mats = this.boundMaterials.get(kind);
      if (mats) {
        for (const mat of mats) {
          const definesChanged =
            Boolean(mat.map) !== Boolean(newMap) ||
            Boolean(mat.normalMap) !== Boolean(newNormal) ||
            (Boolean(newRough) && !mat.roughnessMap);
          mat.map = newMap;
          mat.normalMap = newNormal;
          if (newRough) {
            mat.roughnessMap = newRough;
            if (spec.roughnessDirect) {
              mat.roughness = 1.0;
            }
          }
          if (definesChanged) {
            mat.needsUpdate = true;
          }
        }
      }

      oldMap?.dispose();
      oldNormal?.dispose();
      oldRough?.dispose();
    });
  }

  public bindMaterialToKind(kind: PbrSurfaceKind, mat: THREE.MeshStandardMaterial): void {
    const target = this.getPair(kind);
    this.bindMat(kind, mat, target);
  }

  private bindMat(kind: PbrSurfaceKind, mat: THREE.MeshStandardMaterial, target: PbrTextureSet): void {
    mat.map = target.map;
    mat.normalMap = target.normalMap;
    if (target.roughnessMap) mat.roughnessMap = target.roughnessMap;
    mat.normalScale = new THREE.Vector2(target.normalScale, target.normalScale);
    mat.roughness = target.roughness;
    mat.metalness = target.metalness;
    mat.needsUpdate = true;
    let set = this.boundMaterials.get(kind);
    if (!set) {
      set = new Set();
      this.boundMaterials.set(kind, set);
    }
    set.add(mat);
  }

  public getPlayfieldKindForWorld(worldId: CanonicalWorldId): PbrSurfaceKind {
    switch (worldId) {
      case 'park_bench':
        return 'park_cedar';
      case 'kitchen_morning':
        return 'linen_weave';
      case 'aquarium_slate':
        return 'veined_slate';
      case 'conservatory_hearth':
        return 'burled_wood';
      case 'pullman_express':
        return 'pullman_baize';
      case 'velvet_club':
        return 'wool_baize';
    }
  }

  public unbindMaterials(root: THREE.Object3D): void {
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || !mesh.material) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        for (const set of this.boundMaterials.values()) {
          set.delete(m as THREE.MeshStandardMaterial);
        }
      }
    });
  }

  public decorateGltfMaterials(root: THREE.Object3D, playfieldKind: PbrSurfaceKind): void {
    const woodKind: PbrSurfaceKind = playfieldKind === 'park_cedar' ? 'park_cedar' : 'wood_grain';
    const wood = this.getPair(woodKind);
    const metal = this.getPair('brushed_metal');
    const playfield = this.getPair(playfieldKind);
    const leather = this.getPair('pebbled_leather');
    const smooth = this.getPair('smooth_ceramic');
    const stone = this.getPair('honed_stone');

    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || !mesh.material) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const rawMat of mats) {
        const mat = rawMat as THREE.MeshStandardMaterial;
        if (!mat || !mat.name) continue;
        // Foreground table/chair meshes sit within 2.5m of camera (< park fog near=7.5m); disabling fog avoids
        // multi-second D3D11 HLSL shader recompiles when switching between park_bench (scene.fog) and indoor venues!
        mat.fog = false;

        if (mat.name === 'MasterWoodPBR' || mat.name === 'MasterMattePBR') {
          this.bindMat(woodKind, mat, wood);
          mat.envMapIntensity =
            playfieldKind === 'veined_slate'
              ? 0.74
              : playfieldKind === 'pebbled_leather' || playfieldKind === 'pullman_baize'
                ? 0.52
                : 0.38;
          if (playfieldKind === 'veined_slate') {
            mat.roughness = 0.36;
          }
          if (playfieldKind === 'park_cedar') {
            this.ensureParkWoodAndPropsShader(mat);
          } else {
            this.ensureIndoorWoodRoughnessShader(mat);
          }
        } else if (mat.name === 'MasterMetallicPBR') {
          this.bindMat('brushed_metal', mat, metal);
          mat.envMapIntensity = playfieldKind === 'veined_slate' ? 0.62 : 1.18;
          if (playfieldKind === 'veined_slate') {
            this.ensureMetalCausticSheenShader(mat);
          } else if (playfieldKind === 'pebbled_leather' || playfieldKind === 'pullman_baize') {
            this.ensurePullmanCupShader(mat);
          }
        } else if (mat.name === 'MasterPlayfieldPBR') {
          this.bindMat(playfieldKind, mat, playfield);
          mat.envMapIntensity =
            playfieldKind === 'burled_wood'
              ? 0.56
              : playfieldKind === 'veined_slate' || playfieldKind === 'pullman_baize'
                ? 0.14
                : playfieldKind === 'pebbled_leather'
                  ? 0.42
                  : 0.32;
          if (playfieldKind === 'veined_slate' || playfieldKind === 'pullman_baize') {
            mat.roughness = 1.0; // Driven directly by baize_roughness.webp (matte 0.89-0.94 felt vs satin 0.42 inlaid gold filigree!)
            mat.metalness = 0.0;
          }
          this.ensurePlayfieldSunDappleShader(mat);
        } else if (mat.name === 'MasterFabricLeatherPBR') {
          this.bindMat('pebbled_leather', mat, leather);
          mat.envMapIntensity = 0.34;
        } else if (mat.name === 'PullmanLampSilk') {
          const silk = this.getPair('pullman_silk');
          this.bindMat('pullman_silk', mat, silk);
          mat.emissive.set('#FFAD42');
          mat.emissiveIntensity = 1.62;
          mat.envMapIntensity = 0.28;
          mat.side = THREE.DoubleSide;
          this.ensurePullmanSilkLampShader(mat);
        } else if (mat.name === 'MasterSmoothPBR') {
          this.bindMat('smooth_ceramic', mat, smooth);
          mat.envMapIntensity = 0.55;
          if (playfieldKind === 'veined_slate') {
            this.ensureAquariumDialShader(mat);
          } else if (playfieldKind === 'burled_wood') {
            this.ensureConservatoryWaxGlowShader(mat);
          } else if (playfieldKind === 'pebbled_leather' || playfieldKind === 'pullman_baize') {
            this.ensurePullmanCupShader(mat);
          }
        } else if (mat.name === 'MasterStonePBR') {
          this.bindMat('honed_stone', mat, stone);
          mat.envMapIntensity = 0.45;
        } else if (mat.name === 'MasterGlassPBR') {
          mat.map = null;
          mat.normalMap = null;
          mat.transparent = true;
          mat.opacity =
            playfieldKind === 'burled_wood'
              ? 0.16
              : playfieldKind === 'veined_slate'
                ? 0.34
                : playfieldKind === 'wool_baize'
                  ? 0.26
                  : 0.36;
          mat.roughness = 0.05;
          mat.metalness = 0.12;
          mat.envMapIntensity = playfieldKind === 'pebbled_leather' ? 0.85 : 1.15;
          mat.depthWrite = false;
          mat.forceSinglePass = true;
          if (playfieldKind === 'veined_slate') {
            this.ensureAquariumCrystalTumblerShader(mat);
          } else if (playfieldKind === 'pebbled_leather') {
            this.ensurePullmanTeaGlassShader(mat);
          } else if (playfieldKind === 'burled_wood' || playfieldKind === 'wool_baize') {
            this.ensureCrystalCandleGlassShader(mat);
          }
          mat.needsUpdate = true;
        }
      }
    });
  }

  private disposeFloorPbr(): void {
    if (!this.floorPbrSet) return;
    this.floorPbrSet.map?.dispose();
    this.floorPbrSet.normalMap?.dispose();
    this.floorPbrSet.roughnessMap?.dispose();
    this.floorPbrSet = null;
    this.floorPbrWorld = null;
  }

  /**
   * Builds a genuine lit, shadow-receiving seamless PBR floor set (albedo + Sobel normalMap + roughnessMap)
   * tailored to each venue's real floor architecture (ZERO bullseye target rings!).
   */
  public getArchitecturalFloorPbr(worldId: CanonicalWorldId): PbrTextureSet {
    if (this.floorPbrWorld === worldId && this.floorPbrSet) {
      return this.floorPbrSet;
    }
    this.disposeFloorPbr();

    const size = 512;
    const ac = document.createElement('canvas');
    ac.width = size;
    ac.height = size;
    const actx = ac.getContext('2d')!;
    const aImg = actx.createImageData(size, size);

    const rc = document.createElement('canvas');
    rc.width = size;
    rc.height = size;
    const rctx = rc.getContext('2d')!;
    const rImg = rctx.createImageData(size, size);

    const height = new Float32Array(size * size);
    let baseRoughness = 0.48;
    let baseMetalness = 0.03;
    let normalStrength = 1.65;
    let normalScale = 0.32;
    let repeat = 5.0;

    for (let y = 0; y < size; y += 1) {
      const v = y / size;
      for (let x = 0; x < size; x += 1) {
        const u = x / size;
        let r = 64;
        let g = 46;
        let b = 34;
        let hVal = 0.5;
        let rough = 0.5;

        if (worldId === 'park_bench') {
          // Running-bond ashlar sandstone & bluestone lakeside terrace pavers with natural cleft normal & mossy mortar joints
          baseRoughness = 0.80;
          baseMetalness = 0.02;
          normalStrength = 2.1;
          normalScale = 0.38;
          repeat = 4.5;

          const rows = 4;
          const cols = 3;
          const rowF = v * rows;
          const rowIdx = Math.floor(rowF);
          const lv = rowF - rowIdx;
          const shift = (rowIdx % 2) * 0.42 + (rowIdx % 3) * 0.14;
          const colF = (u + shift) * cols;
          const colIdx = Math.floor(colF);
          const lu = colF - colIdx;

          const jointU = smoothstep(0.0, 0.032, lu) * smoothstep(0.0, 0.032, 1.0 - lu);
          const jointV = smoothstep(0.0, 0.042, lv) * smoothstep(0.0, 0.042, 1.0 - lv);
          const stoneMask = jointU * jointV;

          const stoneId = hash2d(colIdx % cols, rowIdx % rows, 91);
          const cleft = fbmTileable(u, v, 10, 4, 103);
          const micro = valueNoiseTileable(u * 96, v * 96, 96, 117);
          const warmShift = lerp(0.86, 1.14, stoneId);
          const coolShift = lerp(1.06, 0.90, stoneId);

          const sr = lerp(62, 92, cleft * 0.7 + micro * 0.3) * warmShift;
          const sg = lerp(55, 81, cleft * 0.7 + micro * 0.3);
          const sb = lerp(45, 66, cleft * 0.7 + micro * 0.3) * coolShift;

          // Recessed warm-olive mortar bed
          r = lerp(34, sr, stoneMask);
          g = lerp(33, sg, stoneMask);
          b = lerp(26, sb, stoneMask);
          hVal = stoneMask * (0.55 + cleft * 0.25 + micro * 0.08);
          rough = lerp(0.94, 0.76, stoneMask);
        } else if (worldId === 'aquarium_slate') {
          // North Star 02b: Matte honed dark Atlantic basalt gallery flagstones w/ muted antique-brass strips (kills reflective cyan swimming-pool floor!)
          baseRoughness = 0.74;
          baseMetalness = 0.02;
          normalStrength = 1.65;
          normalScale = 0.28;
          repeat = 3.6;

          const su = u % 1;
          const sv = v % 1;
          const edge = Math.min(su, 1 - su, sv, 1 - sv);
          const groutGroove = 1.0 - smoothstep(0.012, 0.028, edge);
          const brassInlay = 1.0 - smoothstep(0.003, 0.008, edge);
          const cornerDist = Math.hypot(Math.min(su, 1 - su), Math.min(sv, 1 - sv));
          const cornerStud = 1.0 - smoothstep(0.022, 0.036, cornerDist);

          const cloud = fbmTileable(u, v, 8, 4, 149);
          const strata = fbmTileable(u * 1.5, v * 0.8, 12, 3, 173);
          const chipA = Math.pow(valueNoiseTileable(u * 64, v * 64, 64, 157), 3.4);

          const tr = lerp(8, 16, cloud * 0.65 + strata * 0.35) + chipA * 6;
          const tg = lerp(13, 23, cloud * 0.65 + strata * 0.35) + chipA * 8;
          const tb = lerp(17, 29, cloud * 0.65 + strata * 0.35) + chipA * 9;

          const groutedR = lerp(tr, 5, groutGroove * 0.65);
          const groutedG = lerp(tg, 8, groutGroove * 0.65);
          const groutedB = lerp(tb, 10, groutGroove * 0.65);

          const brassMix = Math.max(brassInlay * 0.52, cornerStud * 0.48);
          r = lerp(groutedR, 84, brassMix);
          g = lerp(groutedG, 68, brassMix);
          b = lerp(groutedB, 38, brassMix);
          hVal = 0.56 + cloud * 0.09 + strata * 0.05 - groutGroove * 0.22 + brassMix * 0.05;
          rough = lerp(lerp(0.80, 0.68, cloud), 0.42, brassMix);
        } else if (worldId === 'pullman_express') {
          // Luxury Wagons-Lits woven claret-burgundy & muted antique-bronze Axminster compartment carpet (calm low-contrast weave!)
          baseRoughness = 0.91;
          baseMetalness = 0.01;
          normalStrength = 1.85;
          normalScale = 0.26;
          repeat = 5.5;

          const du = Math.abs(((u * 4) % 1) - 0.5) * 2;
          const dv = Math.abs(((v * 4) % 1) - 0.5) * 2;
          const diamond = Math.abs(du + dv - 1.0);
          const inner = Math.abs(du + dv - 0.52);
          const motif =
            (1.0 - smoothstep(0.04, 0.12, diamond)) * 0.55 +
            (1.0 - smoothstep(0.03, 0.10, inner)) * 0.40;
          const pile = valueNoiseTileable(u * 128, v * 128, 128, 211);
          const wear = fbmTileable(u, v, 6, 3, 223);

          const baseR = lerp(46, 66, wear) * (0.91 + pile * 0.18);
          const baseG = lerp(18, 27, wear) * (0.91 + pile * 0.18);
          const baseB = lerp(19, 27, wear) * (0.91 + pile * 0.18);

          r = lerp(baseR, 92, motif * 0.32);
          g = lerp(baseG, 62, motif * 0.32);
          b = lerp(baseB, 34, motif * 0.32);
          hVal = 0.45 + pile * 0.34 + motif * 0.10;
          rough = 0.89 + (1.0 - motif) * 0.05;
        } else if (worldId === 'velvet_club') {
          // 1920s Polished Dark Walnut Herringbone Parquet Floor
          baseRoughness = 0.36;
          baseMetalness = 0.04;
          normalStrength = 1.75;
          normalScale = 0.30;
          repeat = 5.2;

          const freq = 4;
          const rotU = (u + v) * freq;
          const rotV = (u - v) * freq;
          const cellU = Math.floor(rotU);
          const cellV = Math.floor(rotV);
          const parity = (cellU + cellV) & 1;
          const pCoord = parity ? ((rotU * 2) % 1 + 1) % 1 : ((rotV * 2) % 1 + 1) % 1;
          const lCoord = parity ? ((rotV * 0.5) % 1 + 1) % 1 : ((rotU * 0.5) % 1 + 1) % 1;
          const seam =
            smoothstep(0.0, 0.05, pCoord) *
            smoothstep(0.0, 0.05, 1.0 - pCoord) *
            smoothstep(0.0, 0.03, lCoord) *
            smoothstep(0.0, 0.03, 1.0 - lCoord);
          const blockTone = lerp(0.84, 1.16, hash2d(cellU & 31, cellV & 31, 71));
          const parityLift = parity ? 1.07 : 0.93;
          const grain = fbmTileable(u * 2, v * 2, 12, 3, 79);
          const seamShade = 0.62 + 0.38 * seam;

          r = lerp(34, 58, grain) * blockTone * parityLift * seamShade;
          g = lerp(20, 35, grain) * blockTone * parityLift * seamShade;
          b = lerp(13, 23, grain) * blockTone * parityLift * seamShade;
          hVal = 0.42 + seam * 0.28 + grain * 0.09;
          rough = lerp(0.54, 0.32, seam);
        } else {
          // kitchen_morning (crisp hand-oiled sunlit honey-oak planks) & conservatory_hearth (aged dark English oak planks)
          // Stage 5 C3 (Exec Driver 04_crazy8_action_l998 ZONAL_BLUR_GATE Conservatory floor lap=7.97 FIX):
          // Boost Conservatory oak floorboard repeat, chamfer crispness & oak medullary-ray grain micro-frequency!
          const isKitchen = worldId === 'kitchen_morning';
          baseRoughness = isKitchen ? 0.42 : 0.38;
          baseMetalness = 0.03;
          normalStrength = isKitchen ? 2.65 : 3.25;
          normalScale = isKitchen ? 0.44 : 0.56;
          repeat = isKitchen ? 5.6 : 7.4;

          // Lengthwise floorboards running along Z (vertical in texture V) with sharp chamfered plank joints!
          const planksAcross = isKitchen ? 6 : 8;
          const pF = u * planksAcross;
          const pIdx = Math.floor(pF);
          const pu = pF - pIdx;
          const vShift = hash2d(pIdx, 3, 41);
          const bF = (v + vShift) * (isKitchen ? 2.0 : 3.0);
          const bIdx = Math.floor(bF);
          const pv = bF - bIdx;

          const sideSeam = smoothstep(0.0, isKitchen ? 0.030 : 0.022, pu) * smoothstep(0.0, isKitchen ? 0.030 : 0.022, 1.0 - pu);
          const endSeam = smoothstep(0.0, isKitchen ? 0.014 : 0.012, pv) * smoothstep(0.0, isKitchen ? 0.014 : 0.012, 1.0 - pv);
          const seam = sideSeam * endSeam;

          const boardTone = lerp(isKitchen ? 0.82 : 0.74, isKitchen ? 1.18 : 1.24, hash2d(pIdx, bIdx % 3, 53));
          const cathedral = Math.sin((pu * 7.5 + fbmTileable(u * 3.0, v * 0.6, 12, 4, 61) * 2.2) * Math.PI) * 0.5 + 0.5;
          const grain = fbmTileable(u * 2.6, v * 0.55, 16, 4, 61) * 0.65 + cathedral * 0.35;
          const pores = valueNoiseTileable(u * 128, v * 36, 128, 67);
          const oakRays = valueNoiseTileable(u * 28, v * 144, 144, 83);
          const seamShade = (isKitchen ? 0.42 : 0.34) + (isKitchen ? 0.58 : 0.66) * seam;

          if (isKitchen) {
            r = lerp(88, 142, grain * 0.76 + pores * 0.24) * boardTone * seamShade;
            g = lerp(56, 94, grain * 0.76 + pores * 0.24) * boardTone * seamShade;
            b = lerp(31, 54, grain * 0.76 + pores * 0.24) * boardTone * seamShade;
          } else {
            const crispOak = grain * 0.52 + pores * 0.32 + oakRays * 0.16;
            r = lerp(52, 108, crispOak) * boardTone * seamShade;
            g = lerp(30, 66, crispOak) * boardTone * seamShade;
            b = lerp(18, 40, crispOak) * boardTone * seamShade;
          }
          hVal = 0.30 + seam * 0.44 + grain * 0.14 + pores * 0.10;
          rough = lerp(0.72, baseRoughness - 0.05, seam);
        }

        const o = (y * size + x) * 4;
        aImg.data[o] = Math.max(0, Math.min(255, Math.round(r)));
        aImg.data[o + 1] = Math.max(0, Math.min(255, Math.round(g)));
        aImg.data[o + 2] = Math.max(0, Math.min(255, Math.round(b)));
        aImg.data[o + 3] = 255;

        const rByte = Math.max(0, Math.min(255, Math.round(rough * 255)));
        rImg.data[o] = rByte;
        rImg.data[o + 1] = rByte;
        rImg.data[o + 2] = rByte;
        rImg.data[o + 3] = 255;

        height[y * size + x] = hVal;
      }
    }

    actx.putImageData(aImg, 0, 0);
    rctx.putImageData(rImg, 0, 0);

    const map = new THREE.CanvasTexture(ac);
    configureTiledTexture(map, true, this.maxAnisotropy, repeat, repeat);

    const roughnessMap = new THREE.CanvasTexture(rc);
    configureTiledTexture(roughnessMap, false, this.maxAnisotropy, repeat, repeat);

    const normalMap = buildNormalFromHeight(height, size, normalStrength, this.maxAnisotropy, repeat, repeat);

    this.floorPbrWorld = worldId;
    this.floorPbrSet = {
      map,
      normalMap,
      roughnessMap,
      roughness: baseRoughness,
      metalness: baseMetalness,
      normalScale,
    };

    if (worldId === 'park_bench') {
      const seq = ++this.floorUpgradeSeq;
      void Promise.all([
        loadImageAsync('./art/worlds_v2/park_bench/flagstone_albedo.webp'),
        loadImageAsync('./art/worlds_v2/park_bench/flagstone_normal.webp'),
      ]).then(([albedoImg, normalImg]) => {
        if (this.disposed || this.floorUpgradeSeq !== seq || this.floorPbrWorld !== 'park_bench' || !this.floorPbrSet) {
          return;
        }
        if (!albedoImg || !normalImg || !albedoImg.naturalWidth || !normalImg.naturalWidth) return;
        // Stage 4 Producer Zero-Blur Sharpness Law: ALWAYS upload full 1024x512 carved sandstone on modern 3x DPR phones too!
        const newMap = new THREE.Texture(albedoImg);
        const newNormal = new THREE.Texture(normalImg);
        // flagstone_albedo.webp is 2:1 (1024x512) mapped onto square 1:1 world floor UVs:
        // repeat (2.6, 5.2) cancels the 2:1 aspect ratio -> 100% UN-STRETCHED real sunlit flagstones!
        configureTiledTexture(newMap, true, this.maxAnisotropy, 2.6, 5.2);
        configureTiledTexture(newNormal, false, this.maxAnisotropy, 2.6, 5.2);
        const oldMap = this.floorPbrSet.map;
        const oldNormal = this.floorPbrSet.normalMap;
        this.floorPbrSet.map = newMap;
        this.floorPbrSet.normalMap = newNormal;
        this.floorPbrSet.normalScale = 1.32;
        this.floorPbrSet.roughness = 0.72;
        if (this.boundFloorMat) {
          const definesChanged =
            Boolean(this.boundFloorMat.map) !== Boolean(newMap) ||
            Boolean(this.boundFloorMat.normalMap) !== Boolean(newNormal);
          this.boundFloorMat.map = newMap;
          this.boundFloorMat.normalMap = newNormal;
          this.boundFloorMat.normalScale.set(1.32, 1.32);
          this.boundFloorMat.roughness = 0.72;
          if (definesChanged) {
            this.boundFloorMat.needsUpdate = true;
          }
        }
        oldMap?.dispose();
        oldNormal?.dispose();
      });
    } else if (worldId === 'aquarium_slate') {
      // Stage 4 Wave 4.5 Zero-Blur Killer: 1024x1024 carved Atlantic basalt & antique-brass Art-Deco inlaid parquet floor
      // replaces flat 256px procedural mud (eliminates 10/24 L=0.1 red blur tiles on Landscape/Desktop Aquarium!)
      const seq = ++this.floorUpgradeSeq;
      void Promise.all([
        loadImageAsync('./textures/aquarium_floor_albedo.webp'),
        loadImageAsync('./textures/aquarium_floor_normal.webp'),
      ]).then(([albedoImg, normalImg]) => {
        if (this.disposed || this.floorUpgradeSeq !== seq || this.floorPbrWorld !== 'aquarium_slate' || !this.floorPbrSet) {
          return;
        }
        if (!albedoImg || !normalImg || !(albedoImg.naturalWidth || albedoImg.width) || !(normalImg.naturalWidth || normalImg.width)) {
          return;
        }
        const newMap = new THREE.Texture(albedoImg);
        const newNormal = new THREE.Texture(normalImg);
        configureTiledTexture(newMap, true, this.maxAnisotropy, 4.2, 4.2);
        configureTiledTexture(newNormal, false, this.maxAnisotropy, 4.2, 4.2);
        const oldMap = this.floorPbrSet.map;
        const oldNormal = this.floorPbrSet.normalMap;
        this.floorPbrSet.map = newMap;
        this.floorPbrSet.normalMap = newNormal;
        this.floorPbrSet.normalScale = 1.48;
        this.floorPbrSet.roughness = 0.68;
        this.floorPbrSet.metalness = 0.10;
        if (this.boundFloorMat) {
          const definesChanged =
            Boolean(this.boundFloorMat.map) !== Boolean(newMap) ||
            Boolean(this.boundFloorMat.normalMap) !== Boolean(newNormal);
          this.boundFloorMat.map = newMap;
          this.boundFloorMat.normalMap = newNormal;
          this.boundFloorMat.normalScale.set(1.48, 1.48);
          this.boundFloorMat.roughness = 0.68;
          this.boundFloorMat.metalness = 0.10;
          this.boundFloorMat.envMapIntensity = 0.42;
          if (definesChanged) {
            this.boundFloorMat.needsUpdate = true;
          }
        }
        oldMap?.dispose();
        oldNormal?.dispose();
      });
    } else if (worldId === 'pullman_express') {
      const seq = ++this.floorUpgradeSeq;
      void Promise.all([
        loadImageAsync('./textures/pullman_carpet_albedo.webp'),
        loadImageAsync('./textures/pullman_carpet_normal.webp'),
        loadImageAsync('./textures/pullman_carpet_roughness.webp'),
      ]).then(([albedoImg, normalImg, roughImg]) => {
        if (this.disposed || this.floorUpgradeSeq !== seq || this.floorPbrWorld !== 'pullman_express' || !this.floorPbrSet) {
          return;
        }
        if (!albedoImg || !normalImg || !(albedoImg.naturalWidth || albedoImg.width) || !(normalImg.naturalWidth || normalImg.width)) {
          return;
        }
        const toTex = (img: HTMLImageElement, isColor: boolean): THREE.Texture => {
          const tex = new THREE.Texture(img);
          configureTiledTexture(tex, isColor, this.maxAnisotropy, 5.0, 5.0);
          return tex;
        };
        const newMap = toTex(albedoImg, true);
        const newNormal = toTex(normalImg, false);
        const newRough = roughImg && (roughImg.naturalWidth || roughImg.width) ? toTex(roughImg, false) : null;

        const oldMap = this.floorPbrSet.map;
        const oldNormal = this.floorPbrSet.normalMap;
        const oldRough = this.floorPbrSet.roughnessMap;
        this.floorPbrSet.map = newMap;
        this.floorPbrSet.normalMap = newNormal;
        if (newRough) {
          this.floorPbrSet.roughnessMap = newRough;
          // pullman_carpet_roughness.webp encodes physical wool matte 0.85..0.93 directly (roughness 1.0 * map = 0.88 avg!)
          this.floorPbrSet.roughness = 1.0;
        } else {
          this.floorPbrSet.roughness = 0.88;
        }
        this.floorPbrSet.normalScale = 0.55;
        if (this.boundFloorMat) {
          const definesChanged =
            Boolean(this.boundFloorMat.map) !== Boolean(newMap) ||
            Boolean(this.boundFloorMat.normalMap) !== Boolean(newNormal) ||
            (Boolean(newRough) && !this.boundFloorMat.roughnessMap);
          this.boundFloorMat.map = newMap;
          this.boundFloorMat.normalMap = newNormal;
          if (newRough) {
            this.boundFloorMat.roughnessMap = newRough;
            this.boundFloorMat.roughness = 1.0;
          } else {
            this.boundFloorMat.roughness = 0.88;
          }
          this.boundFloorMat.normalScale.set(0.55, 0.55);
          this.boundFloorMat.envMapIntensity = 0.22;
          if (definesChanged) {
            this.boundFloorMat.needsUpdate = true;
          }
        }
        oldMap?.dispose();
        oldNormal?.dispose();
        if (newRough) oldRough?.dispose();
      });
    }

    return this.floorPbrSet;
  }

  public bindArchitecturalFloorMaterial(worldId: CanonicalWorldId, floorMat: THREE.MeshStandardMaterial): PbrTextureSet {
    this.boundFloorMat = floorMat;
    const floorPbr = this.getArchitecturalFloorPbr(worldId);
    const nextRough = floorPbr.roughnessMap ?? null;
    const definesChanged =
      Boolean(floorMat.map) !== Boolean(floorPbr.map) ||
      Boolean(floorMat.normalMap) !== Boolean(floorPbr.normalMap) ||
      Boolean(floorMat.roughnessMap) !== Boolean(nextRough);
    floorMat.map = floorPbr.map;
    floorMat.normalMap = floorPbr.normalMap;
    floorMat.roughnessMap = nextRough;
    floorMat.normalScale.set(floorPbr.normalScale, floorPbr.normalScale);
    floorMat.roughness = floorPbr.roughness;
    floorMat.metalness = floorPbr.metalness;
    if (definesChanged) {
      floorMat.needsUpdate = true;
    }
    return floorPbr;
  }

  /**
   * Generates a rectangular woven heirloom parlor/farmhouse rug texture (ZERO concentric bullseye circles!)
   * ONLY for indoor wood-plank venues (`conservatory_hearth`, `velvet_club`, `kitchen_morning`).
   */
  public getParlorRugTexture(worldId: CanonicalWorldId): THREE.CanvasTexture | null {
    if (worldId === 'park_bench' || worldId === 'aquarium_slate' || worldId === 'pullman_express') {
      return null;
    }
    const existing = this.rugCache.get(worldId);
    if (existing) return existing;

    for (const old of this.rugCache.values()) old.dispose();
    this.rugCache.clear();

    // Stage 4 C6 [13_conservatory_wide_war_d1280 RED BLUR_FAIL FIX]: Crisp 1024x768 woven hand-knotted wool pile & Persian Heriz
    // geometric field weave across 100% of rug surface (kills solid flat-color corner blur tiles r5c0/r5c3 lap=4.75 -> >90!)
    const w = 1024;
    const h = 768;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.clearRect(0, 0, w, h);

    const fringeW = Math.round(w * 0.026);
    const bodyX = fringeW;
    const bodyY = Math.round(h * 0.02);
    const bodyW = w - fringeW * 2;
    const bodyH = h - bodyY * 2;

    if (worldId === 'kitchen_morning') {
      // Braided / woven farmhouse rag-loom striped hearth runner (matches woven rug in kitchen_morning.webp!)
      ctx.fillStyle = '#584B3B';
      ctx.fillRect(bodyX, bodyY, bodyW, bodyH);
      const stripes = ['#6D5E4B', '#4B5243', '#7A654D', '#473D31', '#655947'];
      const stripeH = Math.max(4, Math.round(bodyH / 34));
      for (let sy = bodyY; sy < bodyY + bodyH; sy += stripeH) {
        const idx = Math.floor((sy - bodyY) / stripeH);
        ctx.fillStyle = stripes[idx % stripes.length];
        ctx.fillRect(bodyX + 3, sy, bodyW - 6, stripeH - 1);
      }
      ctx.strokeStyle = '#3C3227';
      ctx.lineWidth = Math.max(2, w * 0.008);
      ctx.strokeRect(bodyX + 2, bodyY + 2, bodyW - 4, bodyH - 4);
    } else {
      // Rectangular Woven Heirloom Rug:
      // - velvet_club: 1920s Art-Deco deep British racing-emerald & antique-gold penthouse carpet!
      // - conservatory_hearth: Warm aged-terracotta/claret, deep forest-olive & muted gold conservatory Heriz carpet!
      const isClub = worldId === 'velvet_club';
      const fieldCol = isClub ? '#133226' : '#461E19';
      const guardCol = isClub ? '#0B1D17' : '#1E2820';
      const giltCol = isClub ? '#8B6B32' : '#785A30';
      const ivoryCol = isClub ? '#8E7D5A' : '#7A6B54';

      ctx.fillStyle = fieldCol;
      ctx.fillRect(bodyX, bodyY, bodyW, bodyH);

      // Outer dark guard border + wide Heriz geometric border + inner guard border (all rectangular!)
      const b1 = Math.round(w * 0.022);
      const b2 = Math.round(w * 0.068);
      const b3 = Math.round(w * 0.092);

      ctx.strokeStyle = giltCol;
      ctx.lineWidth = Math.max(2, w * 0.005);
      ctx.strokeRect(bodyX + b1, bodyY + b1, bodyW - b1 * 2, bodyH - b1 * 2);

      ctx.strokeStyle = guardCol;
      ctx.lineWidth = Math.max(4, b2 - b1 - 4);
      const midB = (b1 + b2) * 0.5;
      ctx.strokeRect(bodyX + midB, bodyY + midB, bodyW - midB * 2, bodyH - midB * 2);

      // Subtle woven floral blocks along the main border band
      const step = Math.max(12, Math.round(w * 0.045));
      ctx.fillStyle = giltCol;
      for (let rx = bodyX + b1 + 6; rx < bodyX + bodyW - b1 - 8; rx += step) {
        ctx.fillRect(rx, bodyY + midB - 2, 4, 4);
        ctx.fillRect(rx, bodyY + bodyH - midB - 2, 4, 4);
      }
      for (let ry = bodyY + b2; ry < bodyY + bodyH - b2; ry += step) {
        ctx.fillRect(bodyX + midB - 2, ry, 4, 4);
        ctx.fillRect(bodyX + bodyW - midB - 2, ry, 4, 4);
      }

      ctx.strokeStyle = ivoryCol;
      ctx.lineWidth = Math.max(1.5, w * 0.0035);
      ctx.strokeRect(bodyX + b3, bodyY + b3, bodyW - b3 * 2, bodyH - b3 * 2);

      // Subtle low-contrast stepped Heriz diamond lozenge center medallion (mostly tucked under the table)
      const cx = w * 0.5;
      const cy = h * 0.5;
      ctx.fillStyle = guardCol;
      ctx.beginPath();
      ctx.moveTo(cx, cy - bodyH * 0.24);
      ctx.lineTo(cx + bodyW * 0.20, cy);
      ctx.lineTo(cx, cy + bodyH * 0.24);
      ctx.lineTo(cx - bodyW * 0.20, cy);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = giltCol;
      ctx.lineWidth = Math.max(1.5, w * 0.004);
      ctx.stroke();

      // Authentic woven wool pile micro-knotting + repeating Heriz geometric star-trellis across full field (kills flat solid blur corners!)
      const tilePitch = 36;
      ctx.strokeStyle = isClub ? 'rgba(139, 107, 50, 0.24)' : 'rgba(148, 114, 62, 0.28)';
      ctx.lineWidth = 1.4;
      for (let gx = bodyX + b3 + 12; gx < bodyX + bodyW - b3 - 12; gx += tilePitch) {
        for (let gy = bodyY + b3 + 12; gy < bodyY + bodyH - b3 - 12; gy += tilePitch) {
          ctx.beginPath();
          ctx.moveTo(gx, gy - 11);
          ctx.lineTo(gx + 11, gy);
          ctx.lineTo(gx, gy + 11);
          ctx.lineTo(gx - 11, gy);
          ctx.closePath();
          ctx.stroke();
          ctx.fillStyle = isClub ? 'rgba(16, 68, 48, 0.42)' : 'rgba(116, 48, 36, 0.42)';
          ctx.fillRect(gx - 3, gy - 3, 6, 6);
        }
      }
      // Fine warp/weft knotted wool yarn striations across entire rug body (gives genuine textile sharpness at 1:1 Desktop & 3x Mobile!)
      for (let wy = bodyY + 2; wy < bodyY + bodyH - 2; wy += 3) {
        ctx.fillStyle = wy % 6 === 0 ? 'rgba(255, 232, 195, 0.055)' : 'rgba(0, 0, 0, 0.095)';
        ctx.fillRect(bodyX + 2, wy, bodyW - 4, 1);
      }
      for (let wx = bodyX + 2; wx < bodyX + bodyW - 2; wx += 4) {
        ctx.fillStyle = wx % 8 === 0 ? 'rgba(255, 224, 180, 0.045)' : 'rgba(0, 0, 0, 0.075)';
        ctx.fillRect(wx, bodyY + 2, 1, bodyH - 4);
      }
    }

    // Subtle aged-linen short warp fringe along left & right ends (muted emerald-bronze on velvet_club so zero bright beige edge pokes on overhead!)
    ctx.strokeStyle = worldId === 'velvet_club' ? 'rgba(34, 46, 38, 0.42)' : 'rgba(116, 102, 82, 0.46)';
    ctx.lineWidth = 1.2;
    for (let fy = bodyY + 3; fy < bodyY + bodyH - 3; fy += 4) {
      ctx.beginPath();
      ctx.moveTo(2, fy);
      ctx.lineTo(bodyX, fy);
      ctx.moveTo(bodyX + bodyW, fy);
      ctx.lineTo(w - 2, fy);
      ctx.stroke();
    }

    // Crisp woven wool-pile warp/weft rib + knot micro-grain so heirloom rugs read like real loomed fabric!
    const idata = ctx.getImageData(0, 0, w, h);
    const d = idata.data;
    for (let y = 0; y < h; y += 1) {
      const weftRib = (y & 1) === 0 ? 1.03 : 0.96;
      for (let x = 0; x < w; x += 1) {
        const o = (y * w + x) * 4;
        if (d[o + 3] === 0) continue;
        const warpRib = ((x + (y & 1)) & 1) === 0 ? 1.03 : 0.96;
        const n = hash2d(x, y, 313);
        const knot = (0.86 + n * 0.24) * weftRib * warpRib;
        d[o] = Math.min(255, Math.round(d[o] * knot));
        d[o + 1] = Math.min(255, Math.round(d[o + 1] * knot));
        d[o + 2] = Math.min(255, Math.round(d[o + 2] * knot));
      }
    }
    ctx.putImageData(idata, 0, 0);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.anisotropy = this.maxAnisotropy;
    this.rugCache.set(worldId, tex);
    return tex;
  }

  /**
   * World-accurate multi-footprint floor Ambient Occlusion shadow map (mapped onto 2.6m x 2.4m plane at y = -0.735m):
   * Anchors every individual table leg, trestle shoe, pedestal base, and chair leg physically onto the 3D floor!
   */
  public getTableContactShadowTexture(worldId: CanonicalWorldId): THREE.CanvasTexture {
    const existing = this.contactShadowCache.get(worldId);
    if (existing) return existing;

    for (const old of this.contactShadowCache.values()) old.dispose();
    this.contactShadowCache.clear();

    const size = 256;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.clearRect(0, 0, size, size);

    // Map world (wx in [-1.30..+1.30], wz in [-1.35..+1.05], plane centered at (0, -0.15)) to [0..256]
    const spanX = 2.60;
    const spanZ = 2.40;
    const centerZ = -0.15;
    const toPx = (wx: number, wz: number): [number, number] => [
      ((wx + spanX * 0.5) / spanX) * size,
      ((wz - centerZ + spanZ * 0.5) / spanZ) * size,
    ];

    const stampBlob = (wx: number, wz: number, rxMeters: number, rzMeters: number, alpha: number) => {
      const [px, py] = toPx(wx, wz);
      const rx = (rxMeters / spanX) * size;
      const ry = (rzMeters / spanZ) * size;
      ctx.save();
      ctx.translate(px, py);
      ctx.scale(1, ry / Math.max(1, rx));
      const g = ctx.createRadialGradient(0, 0, rx * 0.08, 0, 0, rx);
      g.addColorStop(0.0, `rgba(8, 5, 3, ${alpha})`);
      g.addColorStop(0.48, `rgba(8, 5, 3, ${(alpha * 0.52).toFixed(3)})`);
      g.addColorStop(1.0, 'rgba(8, 5, 3, 0.0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    // 1. Soft broad under-table bounce-light occlusion canopy
    stampBlob(0.0, 0.0, 0.88, 0.62, 0.34);

    // 2. Exact per-world table-leg / pedestal & chair-leg floor contact footprints!
    if (worldId === 'park_bench') {
      for (const bx of [-0.70, 0.70]) {
        for (const fz of [-0.405, 0.405, -0.84, 0.84]) {
          stampBlob(bx, fz, 0.16, 0.16, 0.62);
        }
      }
      stampBlob(0.0, -0.85, 0.72, 0.24, 0.30);
    } else if (worldId === 'kitchen_morning') {
      for (const lx of [-0.73, 0.73]) {
        for (const lz of [-0.41, 0.41]) {
          stampBlob(lx, lz, 0.14, 0.14, 0.64);
        }
      }
      // Grounded North, West & East seated chair contact shadows (aligned 1:1 to real 3D chair positions!)
      stampBlob(0.0, -0.78, 0.28, 0.25, 0.40);
      stampBlob(-0.70, -0.08, 0.26, 0.28, 0.36);
      stampBlob(0.70, -0.08, 0.26, 0.28, 0.36);
    } else if (worldId === 'aquarium_slate') {
      stampBlob(0.0, 0.0, 0.48, 0.48, 0.68);
      stampBlob(0.0, -0.80, 0.28, 0.26, 0.44);
      stampBlob(-0.72, -0.08, 0.26, 0.28, 0.40);
      stampBlob(0.72, -0.08, 0.26, 0.28, 0.40);
    } else if (worldId === 'conservatory_hearth') {
      stampBlob(0.0, 0.0, 0.54, 0.54, 0.64);
      for (let i = 0; i < 4; i += 1) {
        const la = i * (Math.PI * 0.5) + Math.PI * 0.25;
        stampBlob(Math.cos(la) * 0.49, Math.sin(la) * 0.49, 0.13, 0.13, 0.60);
      }
      stampBlob(0.0, -0.78, 0.28, 0.25, 0.42);
      stampBlob(-0.70, -0.08, 0.26, 0.28, 0.38);
      stampBlob(0.70, -0.08, 0.26, 0.28, 0.38);
    } else if (worldId === 'pullman_express') {
      for (const px of [-0.48, 0.48]) {
        stampBlob(px, 0.0, 0.25, 0.25, 0.66);
      }
      stampBlob(0.0, -0.73, 0.86, 0.28, 0.56);
    } else if (worldId === 'velvet_club') {
      for (const px of [-0.44, 0.44]) {
        stampBlob(px, -0.02, 0.34, 0.34, 0.62);
      }
      stampBlob(0.0, -0.76, 0.28, 0.26, 0.44);
      stampBlob(-0.70, -0.08, 0.26, 0.28, 0.40);
      stampBlob(0.70, -0.08, 0.26, 0.28, 0.40);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    this.contactShadowCache.set(worldId, tex);
    return tex;
  }

  /**
   * Backward-compatible floor texture getter (independent cached copy; never points to a disposed floorPbrSet!).
   */
  public getGroundedFloorTexture(worldId: CanonicalWorldId): THREE.CanvasTexture {
    const existing = this.floorCache.get(worldId);
    if (existing) return existing;
    const pbr = this.getArchitecturalFloorPbr(worldId);
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    if (pbr.map?.image) {
      ctx.drawImage(pbr.map.image as CanvasImageSource, 0, 0, 128, 128);
    } else {
      ctx.fillStyle = '#2A1D15';
      ctx.fillRect(0, 0, 128, 128);
    }
    const tex = new THREE.CanvasTexture(c);
    configureTiledTexture(tex, true, this.maxAnisotropy, 4.0, 4.0);
    this.floorCache.set(worldId, tex);
    return tex;
  }

  public dispose(): void {
    this.disposed = true;
    this.disposeFloorPbr();
    for (const p of this.cache.values()) {
      p.map?.dispose();
      p.normalMap?.dispose();
      p.roughnessMap?.dispose();
    }
    this.cache.clear();
    this.boundMaterials.clear();
    for (const r of this.rugCache.values()) r.dispose();
    this.rugCache.clear();
    for (const cs of this.contactShadowCache.values()) cs.dispose();
    this.contactShadowCache.clear();
    for (const f of this.floorCache.values()) f.dispose();
    this.floorCache.clear();
  }
}

export function makeSoftCircularMoteTexture(): THREE.CanvasTexture {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, 'rgba(255, 252, 240, 1.0)');
  g.addColorStop(0.38, 'rgba(255, 244, 214, 0.62)');
  g.addColorStop(0.75, 'rgba(255, 236, 190, 0.16)');
  g.addColorStop(1, 'rgba(255, 236, 190, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  return tex;
}
