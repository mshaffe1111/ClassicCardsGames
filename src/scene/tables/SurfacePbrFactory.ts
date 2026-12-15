import * as THREE from 'three';
import type { CanonicalWorldId, Suit } from '../../core/types';

export type PbrSurfaceKind =
  | 'wood_grain'
  | 'park_cedar'
  | 'burled_wood'
  | 'linen_weave'
  | 'veined_slate'
  | 'honed_stone'
  | 'pebbled_leather'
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
  repeat?: [number, number];
}

const CURATED_PBR_SETS: Partial<Record<PbrSurfaceKind, CuratedPbrAssetUrls>> = {
  park_cedar: {
    albedo: './art/worlds_v2/park_bench/cedar_planks_albedo.webp',
    normal: './art/worlds_v2/park_bench/cedar_planks_normal.webp',
    contrast: 0.42,
    warmth: [1.04, 1.0, 0.94],
    preserveColor: true,
    repeat: [1.55, 1.55],
  },
  wood_grain: {
    // Blend fine micro-pore roughness/normal from curated walnut set over straight linear heartwood grain (zero giant burl eyes on straight planks!)
    roughness: './textures/walnut_wood_roughness.webp',
    contrast: 0.42,
    warmth: [1.03, 0.99, 0.94],
    linearGrainBlend: true,
  },
  burled_wood: {
    albedo: './textures/walnut_wood.jpg',
    normal: './textures/walnut_wood_normal.webp',
    roughness: './textures/walnut_wood_roughness.webp',
    contrast: 0.44,
    warmth: [1.04, 0.98, 0.94],
  },
  brushed_metal: {
    albedo: './textures/antique_brass.jpg',
    normal: './textures/antique_brass_normal.webp',
    roughness: './textures/antique_brass_roughness.webp',
    contrast: 0.45,
    warmth: [1.02, 1.0, 0.96],
  },
  linen_weave: {
    albedo: './textures/card_linen.jpg',
    normal: './textures/card_linen_normal.webp',
    roughness: './textures/card_linen_roughness.webp',
    contrast: 0.42,
    warmth: [0.99, 1.01, 0.99],
  },
  wool_baize: {
    albedo: './textures/felt_baize_neutral.jpg',
    normal: './textures/felt_baize_normal.webp',
    roughness: './textures/felt_baize_roughness.webp',
    contrast: 0.36,
    warmth: [0.98, 1.02, 0.99],
  },
  veined_slate: {
    albedo: './textures/marble_emerald_albedo.jpg',
    normal: './textures/marble_emerald_normal.jpg',
    roughness: './textures/marble_emerald_roughness.jpg',
    contrast: 0.32,
    warmth: [0.97, 1.0, 1.03],
  },
  honed_stone: {
    albedo: './textures/marble_emerald_albedo.jpg',
    normal: './textures/marble_emerald_normal.jpg',
    roughness: './textures/marble_emerald_roughness.jpg',
    contrast: 0.36,
    warmth: [1.01, 0.99, 0.97],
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

      if (kind === 'pebbled_leather') {
        roughness = 0.84;
        normalStrength = 2.2;
        normalScale = 0.24;
        const pebble = fbmTileable(u, v, 36, 3, 167);
        const hideCrease = fbmTileable(u, v, 10, 2, 193);
        const dome = Math.pow(pebble, 0.86);
        hVal = dome * 0.72 + hideCrease * 0.28;
        lum = 0.84 + (dome - 0.5) * 0.11 + (hideCrease - 0.5) * 0.05;
        rTint = 1.02;
        gTint = 0.99;
        bTint = 0.96;
      } else if (kind === 'brushed_metal') {
        roughness = 0.26;
        metalness = 0.90;
        normalStrength = 1.3;
        normalScale = 0.18;
        const brush = valueNoiseTileable(u * 16, v * 128, 128, 277);
        const patina = fbmTileable(u, v, 6, 3, 307);
        hVal = brush * 0.55 + patina * 0.45;
        lum = 0.88 + (brush - 0.5) * 0.08 + (patina - 0.5) * 0.08;
        rTint = 1.02;
        gTint = 1.0;
        bTint = 0.95;
      } else if (kind === 'linen_weave') {
        roughness = 0.92;
        normalStrength = 2.1;
        normalScale = 0.26;
        const warp = Math.sin(u * size * Math.PI * 0.5) * 0.5 + 0.5;
        const weft = Math.sin(v * size * Math.PI * 0.5) * 0.5 + 0.5;
        const slub = fbmTileable(u, v, 24, 3, 53);
        const fine = valueNoiseTileable(u * 96, v * 96, 96, 71);
        hVal = fine * 0.50 + slub * 0.32 + (warp * 0.09 + weft * 0.09);
        lum = 0.86 + (fine - 0.5) * 0.07 + (slub - 0.5) * 0.05;
      } else if (kind === 'wool_baize') {
        roughness = 0.94;
        normalStrength = 1.9;
        normalScale = 0.22;
        const fiber = valueNoiseTileable(u * 128, v * 128, 128, 211);
        const brush = fbmTileable(u, v, 16, 3, 239);
        hVal = fiber * 0.65 + brush * 0.35;
        lum = 0.86 + (fiber - 0.5) * 0.08 + (brush - 0.5) * 0.06;
      } else if (kind === 'veined_slate' || kind === 'honed_stone') {
        roughness = kind === 'honed_stone' ? 0.58 : 0.78;
        normalStrength = 1.4;
        normalScale = 0.14;
        const baseStone = fbmTileable(u, v, 8, 4, 89);
        const vein = Math.max(0, 1.0 - Math.abs(fbmTileable(u + baseStone * 0.08, v, 6, 3, 131) - 0.5) * 26);
        hVal = baseStone * 0.88 - vein * 0.08;
        lum = 0.85 + (baseStone - 0.5) * 0.10 + vein * 0.09;
      } else {
        // Straight planed linear timber grain for wood_grain / park_cedar (and initial fallback for burled_wood)
        roughness = kind === 'park_cedar' ? 0.48 : kind === 'burled_wood' ? 0.66 : 0.78;
        normalStrength = kind === 'park_cedar' ? 1.9 : 1.6;
        normalScale = kind === 'park_cedar' ? 0.58 : kind === 'burled_wood' ? 0.16 : 0.20;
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
  const map = new THREE.CanvasTexture(c);
  configureTiledTexture(map, true, anisotropy, 2.0, 2.0);

  const normalMap = buildNormalFromHeight(height, size, normalStrength, anisotropy, 2.0, 2.0);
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
    img.src = url;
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
  private readonly seatOccFlagsUniform = { value: new THREE.Vector4(0, 0, 0, 0) };
  private readonly hideParkCornerPropsUniform = { value: new THREE.Vector2(0, 0) };
  // Zero-draw-call Crazy Eights woven chalk baize suit watermark (0=none, 1=spades, 2=hearts, 3=diamonds, 4=clubs)
  private readonly baizeWatermarkSuitUniform = { value: 0.0 };
  private activeBaizeWatermarkSuit: Suit | null = null;
  // Zero-draw-call damped Table-Cam / tactical inspect felt highlight bloom (0..1)
  private readonly feltTacticalBloomUniform = { value: 0.0 };
  private targetFeltTacticalBloom = 0.0;
  private readonly dappleHookedMaterials = new WeakSet<THREE.Material>();
  private readonly parkWoodHookedMaterials = new WeakSet<THREE.Material>();
  private readonly indoorWoodHookedMaterials = new WeakSet<THREE.Material>();
  private readonly metalCausticHookedMaterials = new WeakSet<THREE.Material>();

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

  public setFeltTacticalBloom(active: boolean): void {
    this.targetFeltTacticalBloom = active ? 1.0 : 0.0;
  }

  public tickPlayfieldEffects(deltaSec: number): void {
    const dt = Number.isFinite(deltaSec) && deltaSec > 0 ? Math.min(0.1, deltaSec) : 0.016;
    const lerpA = 1.0 - Math.exp(-8.5 * dt);
    const cur = this.feltTacticalBloomUniform.value;
    const diff = this.targetFeltTacticalBloom - cur;
    this.feltTacticalBloomUniform.value = Math.abs(diff) < 0.002 ? this.targetFeltTacticalBloom : cur + diff * lerpA;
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
      shader.uniforms.uSeatOccFlags = this.seatOccFlagsUniform;
      shader.uniforms.uHideParkCornerProps = this.hideParkCornerPropsUniform;
      shader.uniforms.uBaizeWatermarkSuit = this.baizeWatermarkSuitUniform;
      shader.uniforms.uFeltTacticalBloom = this.feltTacticalBloomUniform;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           varying vec3 vPlayfieldDapplePos;
           varying vec3 vPlayfieldWorldNormal;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           vPlayfieldDapplePos = (modelMatrix * vec4(transformed, 1.0)).xyz;
           vPlayfieldWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uDappleTime;
           uniform float uDappleStrength;
           uniform float uPlayfieldWorldMode;
           uniform vec4 uSeatOccFlags;
           uniform vec2 uHideParkCornerProps;
           uniform float uBaizeWatermarkSuit;
           uniform float uFeltTacticalBloom;
           varying vec3 vPlayfieldDapplePos;
           varying vec3 vPlayfieldWorldNormal;
           float gCedarRawMapLuma = 0.20;
           float gCedarFiberRidge = 0.5;
           float gCedarShadFactor = 1.0;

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
             // 1) Crisp unobstructed woven-chalk foreground suit sigil at (0, +0.232m) cleanly BELOW the Crazy Eights prompt line!
             // 2) Subtle outer chalk compass ring (r = 0.190m) framing the center playfield!
             vec2 u = vec2(xz.x, -(xz.y - 0.232)) / 0.064;
             float rQ = length(u);
             float rCenter = length(xz) / 0.190;
             float centerRing = smoothstep(0.955, 0.985, rCenter) * (1.0 - smoothstep(1.015, 1.045, rCenter)) * 0.48;
             if (rQ > 1.24) return centerRing;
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
               // Hearts
               vec2 h = vec2(abs(u.x), u.y + 0.06);
               float hLobe = length(h - vec2(0.28, 0.22)) - 0.34;
               float hTip = max(h.x * 0.86 - (h.y + 0.62) * 0.64, h.y - 0.24);
               dSuit = min(hLobe, hTip);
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
             float fillM = 1.0 - smoothstep(-0.028, 0.028, dSuit);
             float ringM = smoothstep(0.96, 1.01, rQ) * (1.0 - smoothstep(1.06, 1.11, rQ));
             return clamp(max(centerRing, fillM * 0.92 + ringM * 0.64), 0.0, 1.0);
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
             // Capture TRUE linear albedo-map grain luminance BEFORE vertex-color darkening!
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

             // 1. Hand-planed Western Red Cedar cathedral wood-grain & fine pore relief unique to each plank!
             float grainWarp = pfNoise(vec2(p.x * 2.4 + plankSeed * 7.1, p.y * 12.0 + plankSeed * 3.7)) * 0.65;
             float ringPhase = (p.y * 54.0 + plankSeed * 19.0) + sin(p.x * 4.8 + plankSeed * 6.2) * 2.1 + grainWarp * 3.2;
             float cathedral = 0.5 + 0.5 * sin(ringPhase);
             float fineFibers = pfNoise(vec2(p.x * 16.0 + plankSeed * 13.0, p.y * 145.0));
             gCedarFiberRidge = clamp(cathedral * 0.62 + fineFibers * 0.38, 0.0, 1.0);
             // Rich oiled heartwood warm-amber vs deep redwood latewood grain modulation
             vec3 grainMod = mix(vec3(0.84, 0.77, 0.72), vec3(1.14, 1.06, 0.96), gCedarFiberRidge);
             diffuseColor.rgb *= mix(vec3(1.0), grainMod, upMask * 0.85);

             // 2. Sculpted 5-plank seam shadow grooves + sunward chamfer catchlights + recessed bronze-bolt countersink AO
             float dSeam = min(
               min(abs(p.y + 0.2232), abs(p.y + 0.0744)),
               min(abs(p.y - 0.0744), abs(p.y - 0.2232))
             );
             float seamGroove = 1.0 - smoothstep(0.0014, 0.0076, dSeam);
             // Sun at +X, +Y, -Z illuminates the +Z-facing lip of each groove (just south of the seam!)
             float lipA = exp(-pow((p.y + 0.2232 - 0.0058) / 0.0040, 2.0));
             float lipB = exp(-pow((p.y + 0.0744 - 0.0058) / 0.0040, 2.0));
             float lipC = exp(-pow((p.y - 0.0744 - 0.0058) / 0.0040, 2.0));
             float lipD = exp(-pow((p.y - 0.2232 - 0.0058) / 0.0040, 2.0));
             float seamCatch = (lipA + lipB + lipC + lipD) * upMask;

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

             // 3. Shared organic domain-warped animated willow-canopy dappled sunlight & cool shade
             float dapple = pfWillowDapple(p, uDappleTime);
             vec3 canopyMod = mix(vec3(0.76, 0.79, 0.88), vec3(1.22, 1.12, 0.93), dapple);

             // 4. Per-pixel tabletop contact AO rings & forward-left directional cast shadows (-0.474, +0.368)
             float propShad = 1.0;
             // Far-left antique compass & tartan cloth (-0.365, -0.275)
             if (uHideParkCornerProps.x < 0.5) {
               vec2 dc = p - vec2(-0.365, -0.275);
               float cMatAo = 1.0 - smoothstep(0.050, 0.078, max(abs(dc.x), abs(dc.y)));
               float cMatCast = 1.0 - smoothstep(0.052, 0.084, max(abs(dc.x + 0.014), abs(dc.y - 0.011)));
               propShad *= (1.0 - cMatAo * 0.54) * (1.0 - cMatCast * 0.30);
             }

             // Vintage thermos (+0.294, -0.332) & speckled-enamel camp mug (+0.370, -0.305)
             if (uHideParkCornerProps.y < 0.5) {
               vec2 tBase = vec2(0.294, -0.332);
               vec2 tTip = tBase + vec2(-0.072, 0.056);
               float tAo = 1.0 - smoothstep(0.018, 0.038, length(p - tBase));
               float tCast = 1.0 - smoothstep(0.017, 0.036, pfSegDist(p, tBase, tTip));
               propShad *= (1.0 - tAo * 0.66) * (1.0 - tCast * 0.46);

               vec2 mBase = vec2(0.370, -0.305);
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
               float nEdgeAo = (1.0 - smoothstep(-0.37, -0.22, p.y)) * (1.0 - smoothstep(0.15, 0.34, abs(p.x)));
               rivalShad *= (1.0 - nTorso * 0.36) * (1.0 - nEdgeAo * 0.26);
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

             float combinedShad = propShad * rivalShad;
             gCedarShadFactor = clamp(combinedShad * (1.0 - seamGroove * 0.75) * (0.45 + 0.55 * dapple), 0.10, 1.0);

             // Subtle hand-worn center patina on oiled cedar tabletop (natural whether center cards are present or empty!)
             float centerWellAo = (1.0 - smoothstep(0.08, 0.28, length((p - vec2(0.0, 0.0)) * vec2(0.85, 1.25)))) * 0.07;

             diffuseColor.rgb *= canopyMod;
             diffuseColor.rgb *= mix(1.0, 0.28, seamGroove * upMask);
             diffuseColor.rgb *= (1.0 - boltRecess * 0.52) * (1.0 - boltCast * 0.28);
             diffuseColor.rgb += vec3(0.056, 0.035, 0.014) * seamCatch * (0.45 + 0.55 * dapple);
             diffuseColor.rgb += vec3(0.048, 0.030, 0.011) * rimEdge * sunwardBevel * 0.72;
             // Apply cool-tinted outdoor shadow color on rival & prop cast shadows
             vec3 rivalCoolTint = mix(vec3(0.84, 0.88, 0.96), vec3(1.0), rivalShad);
             diffuseColor.rgb *= combinedShad * rivalCoolTint * (1.0 - centerWellAo);
           } else if (abs(uPlayfieldWorldMode - 2.0) < 0.4) {
             // GRANDMA'S MORNING KITCHEN: Crisp hunter-sage woven linen micro-grain + 8:30 AM diagonal golden sunbeams + prop & rival directional cast shadows!
             vec2 p = vPlayfieldDapplePos.xz;
             float upMask = smoothstep(0.45, 0.90, vPlayfieldWorldNormal.y);
             // 1. Tactile hand-loomed linen warp/weft micro-grain & subtle double-stitched hem relief along x = +-0.376
             float warp = sin(p.x * 420.0) * 0.5 + 0.5;
             float weft = sin(p.y * 420.0) * 0.5 + 0.5;
             float slub = pfNoise(p * 34.0 + vec2(2.1, 4.7));
             float weaveTex = 0.93 + (warp * 0.035 + weft * 0.035 + (slub - 0.5) * 0.08);
             float dHem = min(abs(p.x + 0.369), abs(p.x - 0.369));
             float hemGroove = (1.0 - smoothstep(0.001, 0.0045, dHem)) * upMask;
             diffuseColor.rgb *= mix(1.0, weaveTex, upMask) * (1.0 - hemGroove * 0.24);

             // 2. Soft animated 8:30 AM diagonal golden morning window sunbeams streaming from upper-left (-1.65, 2.55, -0.65)!
             float beamU = p.x * 2.15 - p.y * 1.15;
             float sunA = pow(0.5 + 0.5 * sin(beamU * 2.8 - uDappleTime * 0.22), 2.2);
             float sunB = pow(0.5 + 0.5 * sin(beamU * 5.1 + uDappleTime * 0.16 + 1.1), 2.8);
             float leftWindowFalloff = 1.0 - smoothstep(-0.34, 0.42, p.x * 0.85 + p.y * 0.32);
             float morningBeam = (sunA * 0.62 + sunB * 0.38) * (0.35 + 0.65 * leftWindowFalloff) * upMask;
             vec3 morningMod = mix(vec3(0.92, 0.93, 0.95), vec3(1.16, 1.10, 0.96), morningBeam);
             diffuseColor.rgb *= morningMod;

             // 3. Per-pixel breakfast prop contact AO & forward-right (+0.647, +0.255) morning sun cast shadows!
             vec2 sunDirK = vec2(0.647, 0.255);
             float propShadK = 1.0;
             // Far-right stoneware teacup & saucer (+0.365, -0.285)
             vec2 cupBase = vec2(0.365, -0.285);
             float cupAo = 1.0 - smoothstep(0.036, 0.064, length(p - cupBase));
             float cupCast = 1.0 - smoothstep(0.028, 0.056, pfSegDist(p, cupBase, cupBase + sunDirK * 0.058));
             propShadK *= (1.0 - cupAo * 0.58) * (1.0 - cupCast * 0.36);
             // Glazed cream sugar pot (+0.285, -0.322)
             vec2 sugBase = vec2(0.285, -0.322);
             float sugAo = 1.0 - smoothstep(0.020, 0.042, length(p - sugBase));
             float sugCast = 1.0 - smoothstep(0.018, 0.040, pfSegDist(p, sugBase, sugBase + sunDirK * 0.052));
             propShadK *= (1.0 - sugAo * 0.56) * (1.0 - sugCast * 0.34);
             // Far-left amber marmalade jar (-0.362, -0.285) & butter dish (-0.292, -0.320)
             vec2 jamBase = vec2(-0.362, -0.285);
             float jamAo = 1.0 - smoothstep(0.020, 0.044, length(p - jamBase));
             float jamCast = 1.0 - smoothstep(0.018, 0.042, pfSegDist(p, jamBase, jamBase + sunDirK * 0.058));
             propShadK *= (1.0 - jamAo * 0.56) * (1.0 - jamCast * 0.36);
             vec2 butBase = vec2(-0.292, -0.320);
             float butAo = 1.0 - smoothstep(0.024, 0.048, length(p - butBase));
             float butCast = 1.0 - smoothstep(0.020, 0.044, pfSegDist(p, butBase, butBase + sunDirK * 0.026));
             propShadK *= (1.0 - butAo * 0.48) * (1.0 - butCast * 0.28);

             // 4. Soft Directional Morning Rival-to-Tabletop Cast Shadows (sunward West rival projects gently right onto linen!)
             float rivalShadK = 1.0;
             if (uSeatOccFlags.x > 0.5) {
               vec2 nBase = vec2(0.0, -0.40);
               vec2 nTip = nBase + sunDirK * 0.24;
               float nTorso = 1.0 - smoothstep(0.11, 0.28, pfSegDist(p, nBase, nTip));
               float nEdgeAo = (1.0 - smoothstep(-0.37, -0.22, p.y)) * (1.0 - smoothstep(0.15, 0.34, abs(p.x)));
               rivalShadK *= (1.0 - nTorso * 0.30) * (1.0 - nEdgeAo * 0.24);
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
             // ABYSSAL AQUARIUM GALLERY: Honed Atlantic charcoal slate cleavage micro-grain + subtle caustic rim sheen + prop & rival shadows!
             vec2 p = vPlayfieldDapplePos.xz;
             float upMask = smoothstep(0.45, 0.90, vPlayfieldWorldNormal.y) * smoothstep(-0.08, -0.01, vPlayfieldDapplePos.y);
             float rSlate = length(p);
             // 1. Authentic honed slate stone cleavage strata & subtle mineral variation (calm high-contrast playfield!)
             float strataA = pfNoise(vec2(p.x * 14.0 + p.y * 5.0, p.y * 26.0));
             float strataB = pfNoise(vec2(p.x * 44.0, p.y * 52.0));
             float cleavage = 0.88 + (strataA * 0.62 + strataB * 0.38) * 0.24;
             diffuseColor.rgb *= mix(1.0, cleavage, upMask);

             // 2. Subtle live turquoise underwater caustic shimmer kissing outer slate rim (r in [0.27..0.415m], keeping center crisp!)
             float rimBand = smoothstep(0.24, 0.405, rSlate) * (1.0 - smoothstep(0.410, 0.435, rSlate)) * upMask;
             float cw1 = sin(p.x * 16.0 + sin(p.y * 12.0 + uDappleTime * 0.95) * 1.6 + uDappleTime * 1.15);
             float cw2 = sin(p.y * 19.0 - sin(p.x * 14.0 - uDappleTime * 0.80) * 1.4 - uDappleTime * 0.90);
             float causticEdge = pow(max(0.0, cw1 * 0.5 + cw2 * 0.5), 3.0);
             // Stronger toward the rear giant tank arches (-Z)
             float tankBias = 0.45 + 0.55 * (1.0 - smoothstep(-0.36, 0.32, p.y));
             diffuseColor.rgb += vec3(0.032, 0.145, 0.170) * causticEdge * rimBand * tankBias;

             // 3. Per-pixel nautical prop contact AO & soft back-left (-0.451, -0.294) warm-gallery key cast shadows!
             vec2 keyDirA = vec2(-0.451, -0.294);
             float propShadA = 1.0;
             // Far-left brass compass/chronometer box (-0.285, -0.275)
             vec2 chBase = vec2(-0.285, -0.275);
             float chAo = 1.0 - smoothstep(0.036, 0.064, max(abs(p.x - chBase.x), abs(p.y - chBase.y)));
             float chCast = 1.0 - smoothstep(0.026, 0.054, pfSegDist(p, chBase, chBase + keyDirA * 0.042));
             propShadA *= (1.0 - chAo * 0.62) * (1.0 - chCast * 0.34);
             // Far-right crystal water tumbler on hammered verdigris coaster (+0.285, -0.275)
             vec2 glBase = vec2(0.285, -0.275);
             float glAo = 1.0 - smoothstep(0.034, 0.058, length(p - glBase));
             float glCast = 1.0 - smoothstep(0.024, 0.050, pfSegDist(p, glBase, glBase + keyDirA * 0.052));
             propShadA *= (1.0 - glAo * 0.58) * (1.0 - glCast * 0.30);

             // 4. Soft Rival-to-Slate Rim Occlusion
             float rivalShadA = 1.0;
             if (uSeatOccFlags.x > 0.5) {
               float nRim = (1.0 - smoothstep(-0.42, -0.24, p.y)) * (1.0 - smoothstep(0.14, 0.32, abs(p.x)));
               rivalShadA *= (1.0 - nRim * 0.32);
             }
             if (uSeatOccFlags.y > 0.5) {
               float wRim = (1.0 - smoothstep(-0.42, -0.24, p.x)) * (1.0 - smoothstep(0.14, 0.30, abs(p.y + 0.05)));
               rivalShadA *= (1.0 - wRim * 0.30);
             }
             if (uSeatOccFlags.z > 0.5) {
               float eRim = smoothstep(0.24, 0.42, p.x) * (1.0 - smoothstep(0.14, 0.30, abs(p.y + 0.05)));
               rivalShadA *= (1.0 - eRim * 0.34);
             }
             diffuseColor.rgb *= mix(1.0, propShadA * rivalShadA, upMask);
           } else if (abs(uPlayfieldWorldMode - 4.0) < 0.4) {
             // SUNLIT GLASS CONSERVATORY: Burled oxblood-mahogany playfield + honed Emperador stone outer bevel rim + dual hearth/garden lighting + prop & rival shadows!
             vec2 p = vPlayfieldDapplePos.xz;
             float upMask = smoothstep(0.45, 0.90, vPlayfieldWorldNormal.y) * smoothstep(-0.045, -0.008, vPlayfieldDapplePos.y);
             float rOct = length(p);
             float isStoneRim = smoothstep(0.398, 0.415, rOct);
             // 1. Rich multi-octave burled walnut-mahogany & burnished saddle-leather playfield patina + octagonal blind-tooled inset border vs honed Emperador stone veins!
             float burlSwirl = pfNoise(vec2(p.x * 18.0 + sin(p.y * 12.0) * 0.9, p.y * 18.0 + cos(p.x * 11.0) * 0.9));
             float fineMahog = pfNoise(vec2(p.x * 52.0 + p.y * 8.0, p.y * 16.0 + burlSwirl * 2.4));
             float leatherPore = pfNoise(p * 145.0);
             float centerLampPool = 1.0 - smoothstep(0.08, 0.42, rOct);
             float woodPatina = 0.74 + burlSwirl * 0.28 + fineMahog * 0.18 + leatherPore * 0.10 + centerLampPool * 0.10;
             // Subtle recessed octagonal perimeter tooling groove just inside brass inlay (eliminates flat brown tabletop look!)
             vec2 octP = abs(p);
             float octMetric = max(max(octP.x, octP.y), (octP.x + octP.y) * 0.7071);
             float innerBevelGroove = (1.0 - smoothstep(0.002, 0.007, abs(octMetric - 0.352))) * (1.0 - isStoneRim) * upMask;
             float edgeVignette = smoothstep(0.31, 0.40, octMetric) * (1.0 - isStoneRim) * upMask;
             float stoneVein = pfNoise(vec2(p.x * 24.0 + p.y * 9.0, p.y * 28.0));
             diffuseColor.rgb *= mix(woodPatina * (1.0 - innerBevelGroove * 0.32 - edgeVignette * 0.18), 0.85 + stoneVein * 0.26, isStoneRim);
             diffuseColor.rgb += vec3(0.032, 0.022, 0.008) * centerLampPool * (1.0 - isStoneRim) * upMask;

             // 2. Dual-temperature illumination: flickering hearth firelight from left + golden afternoon garden sunbeams from right!
             float flk = 0.58 + 0.24 * sin(uDappleTime * 7.8) + 0.18 * cos(uDappleTime * 13.1 + 0.9);
             float hearthSide = (1.0 - smoothstep(-0.34, 0.24, p.x)) * upMask;
             float gardenSide = smoothstep(-0.18, 0.38, p.x) * upMask;
             float beamDiag = pow(0.5 + 0.5 * sin((p.x * 2.2 - p.y * 1.1) * 3.0 - uDappleTime * 0.24), 2.2);
             diffuseColor.rgb += vec3(0.036, 0.015, 0.003) * hearthSide * flk;
             diffuseColor.rgb += vec3(0.026, 0.022, 0.009) * gardenSide * (0.45 + 0.55 * beamDiag);

             // 3. Per-pixel tabletop prop contact AO, warm hurricane lantern glow pool & soft back-left (-0.55, -0.25) garden cast shadows!
             vec2 keyDirC = vec2(-0.55, -0.25);
             float propShadC = 1.0;
             // Far-left brass hurricane lantern (-0.295, -0.215) + warm candle halo on wood/stone around base
             vec2 hBase = vec2(-0.295, -0.215);
             float dHurr = length(p - hBase);
             float hAo = 1.0 - smoothstep(0.032, 0.058, dHurr);
             float hCast = 1.0 - smoothstep(0.022, 0.048, pfSegDist(p, hBase, hBase + keyDirC * 0.048));
             propShadC *= (1.0 - hAo * 0.62) * (1.0 - hCast * 0.26);
             float lanternGlow = smoothstep(0.030, 0.055, dHurr) * (1.0 - smoothstep(0.055, 0.22, dHurr)) * upMask;
             diffuseColor.rgb += vec3(0.068, 0.038, 0.010) * lanternGlow * (0.78 + 0.22 * flk);

             // Far-right bone-china espresso cup & saucer (+0.295, -0.215)
             vec2 eBase = vec2(0.295, -0.215);
             float eAo = 1.0 - smoothstep(0.036, 0.064, length(p - eBase));
             float eCast = 1.0 - smoothstep(0.026, 0.052, pfSegDist(p, eBase, eBase + keyDirC * 0.054));
             propShadC *= (1.0 - eAo * 0.60) * (1.0 - eCast * 0.34);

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
             diffuseColor.rgb *= mix(1.0, propShadC * rivalShadC, upMask);
           } else if (abs(uPlayfieldWorldMode - 5.0) < 0.4) {
             // RAINY ORIENT EXPRESS PULLMAN: Matte tobacco saddle-leather inset + subtle blind-tooled leather border + glowing lamp pool & moonlight kiss!
             vec2 p = vPlayfieldDapplePos.xz;
             float upMask = smoothstep(0.45, 0.90, vPlayfieldWorldNormal.y);
             // 1. Fine pebbled saddle-leather micro-grain + authentic blind-tooled perimeter border crease (1.8cm inset — ZERO interior grid!)
             float peb = pfNoise(p * 115.0 + vec2(3.2, 6.8));
             float hide = pfNoise(p * 18.0 + vec2(1.4, 8.1));
             diffuseColor.rgb *= mix(1.0, 0.91 + peb * 0.09 + (hide - 0.5) * 0.08, upMask);
             float borderD = max(abs(p.x) - 0.368, abs(p.y) - 0.278);
             float blindCrease = (1.0 - smoothstep(0.001, 0.0045, abs(borderD))) * upMask;
             diffuseColor.rgb *= (1.0 - blindCrease * 0.28);

             // 2. Warm glowing Pullman brass table-lamp bounce right beneath (+0.360, -0.255) + gentle outer amber spill & cool alpine moonlight!
             float railSway = sin(uDappleTime * 1.9) * 0.014;
             float lampDist = length(p - vec2(0.34 + railSway, -0.23));
             float lampPool = (1.0 - smoothstep(0.06, 0.52, lampDist)) * upMask;
             float moonBack = (1.0 - smoothstep(-0.30, -0.04, p.y)) * (1.0 - smoothstep(0.02, 0.36, p.x)) * upMask;
             diffuseColor.rgb += vec3(0.056, 0.034, 0.010) * lampPool;
             diffuseColor.rgb += vec3(0.008, 0.018, 0.034) * moonBack;

             // 3. Per-pixel prop contact AO & soft directional shadows (-0.42, -0.28)
             vec2 keyDirP = vec2(-0.42, -0.28);
             float propShadP = 1.0;
             vec2 lBase = vec2(0.360, -0.255);
             float lAo = 1.0 - smoothstep(0.030, 0.056, length(p - lBase));
             propShadP *= (1.0 - lAo * 0.62);
             vec2 tBase = vec2(-0.360, -0.255);
             float tAo = 1.0 - smoothstep(0.028, 0.052, length(p - tBase));
             float tCast = 1.0 - smoothstep(0.022, 0.046, pfSegDist(p, tBase, tBase + keyDirP * 0.052));
             propShadP *= (1.0 - tAo * 0.60) * (1.0 - tCast * 0.32);

             // 4. Soft Rival-to-Leather Rim Shadows
             float rivalShadP = 1.0;
             if (uSeatOccFlags.x > 0.5) {
               float nRim = (1.0 - smoothstep(-0.34, -0.18, p.y)) * (1.0 - smoothstep(0.14, 0.32, abs(p.x)));
               rivalShadP *= (1.0 - nRim * 0.30);
             }
             if (uSeatOccFlags.y > 0.5) {
               float wRim = (1.0 - smoothstep(-0.40, -0.24, p.x)) * (1.0 - smoothstep(0.14, 0.28, abs(p.y + 0.04)));
               rivalShadP *= (1.0 - wRim * 0.28);
             }
             if (uSeatOccFlags.z > 0.5) {
               float eRim = smoothstep(0.24, 0.40, p.x) * (1.0 - smoothstep(0.14, 0.28, abs(p.y + 0.04)));
               rivalShadP *= (1.0 - eRim * 0.32);
             }
             diffuseColor.rgb *= mix(1.0, propShadP * rivalShadP, upMask);
             // Warm amber radial bounce pool (#ffae42) directly beneath miniature Pullman brass table lamp shade (r = 0.14m, 0 extra draw calls!)
             float lampCoreBounce = (1.0 - smoothstep(0.022, 0.145, length(p - lBase))) * (1.0 - lAo * 0.55) * upMask;
             diffuseColor.rgb += vec3(0.195, 0.118, 0.030) * lampCoreBounce;
           } else if (abs(uPlayfieldWorldMode - 6.0) < 0.4) {
             // MIDNIGHT JAZZ & VELVET PARLOR: Authentic tactile British racing-emerald wool baize micro-nap sheen + candlelight glow + prop & bolster shadows!
             vec2 p = vPlayfieldDapplePos.xz;
             float upMask = smoothstep(0.45, 0.90, vPlayfieldWorldNormal.y);
             // 1. Fine woven worsted wool baize micro-nap & gentle warm-lit parlor center patina (ZERO casino brass grid lines!)
             float nap = pfNoise(p * 140.0 + vec2(5.1, 2.3));
             float brushed = pfNoise(vec2(p.x * 22.0, p.y * 36.0));
             float centerGlow = 1.0 - smoothstep(0.06, 0.38, length(p * vec2(0.88, 1.10)));
             diffuseColor.rgb *= mix(1.0, 0.90 + nap * 0.08 + brushed * 0.08 + centerGlow * 0.06, upMask);
             // Soft bolster overhang crevice AO hugging the outer baize edge
             float edgeEllip = length(p / vec2(0.415, 0.335));
             float bolsterAo = smoothstep(0.84, 1.02, edgeEllip) * upMask;
             diffuseColor.rgb *= (1.0 - bolsterAo * 0.36);

             // 2. Live flickering warm votive candlelight pool hugging the crystal votive (-0.310, -0.200)!
             float cFlk = 0.72 + 0.18 * sin(uDappleTime * 8.6) + 0.10 * cos(uDappleTime * 13.4 + 0.7);
             vec2 vBase = vec2(-0.310, -0.200);
             float dVot = length(p - vBase);
             float votHalo = smoothstep(0.028, 0.052, dVot) * (1.0 - smoothstep(0.052, 0.24, dVot)) * upMask;
             diffuseColor.rgb += vec3(0.072, 0.044, 0.012) * votHalo * cFlk;

             // 3. Per-pixel prop contact AO & directional cast shadows (-0.24, -0.24)
             vec2 keyDirV = vec2(-0.24, -0.24);
             float propShadV = 1.0;
             float vAo = 1.0 - smoothstep(0.030, 0.055, dVot);
             propShadV *= (1.0 - vAo * 0.62);
             vec2 bBase = vec2(0.310, -0.200);
             float bAo = 1.0 - smoothstep(0.034, 0.060, length(p - bBase));
             float bCast = 1.0 - smoothstep(0.024, 0.048, pfSegDist(p, bBase, bBase + keyDirV * 0.042));
             propShadV *= (1.0 - bAo * 0.62) * (1.0 - bCast * 0.32);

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
                 bool isRedSuit = (abs(uBaizeWatermarkSuit - 2.0) < 0.4 || abs(uBaizeWatermarkSuit - 3.0) < 0.4);
                 vec3 chalkTint = isRedSuit ? vec3(1.0, 0.60, 0.50) : vec3(0.92, 0.96, 0.90);
                 diffuseColor.rgb = mix(diffuseColor.rgb, chalkTint, wm * chalkWeave * 0.56 * pfUp);
                 diffuseColor.rgb += chalkTint * wm * 0.09 * pfUp;
               }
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
             float inGroove = 1.0 - smoothstep(0.001, 0.007, dSeamR);
             float edgeBurnish = max(smoothstep(0.41, 0.46, abs(vPlayfieldDapplePos.x)), smoothstep(0.33, 0.37, abs(vPlayfieldDapplePos.z)));
             float baseCedarRough = mix(0.62, 0.36, oilGrain) - edgeBurnish * 0.04 + inGroove * 0.36;
             // Suppress specular glare inside prop shadows & cool canopy shade so sunlit wood gleams while shadowed wood feels rich!
             roughnessFactor = clamp(mix(0.78, baseCedarRough, gCedarShadFactor), 0.34, 0.94);
           } else if (abs(uPlayfieldWorldMode - 2.0) < 0.4) {
             // Crisp dead-matte hand-loomed hunter-sage woven linen runner (zero specular sheen glare!)
             roughnessFactor = 0.90;
           } else if (abs(uPlayfieldWorldMode - 3.0) < 0.4) {
             // Authentic honed matte Atlantic charcoal slate (eliminates wet-marble specular glare hotspot on topdown & 6-Max!)
             float slR = pfNoise(vPlayfieldDapplePos.xz * 22.0 + vec2(4.1, 2.7));
             roughnessFactor = mix(0.68, 0.79, slR);
           } else if (abs(uPlayfieldWorldMode - 4.0) < 0.4) {
             // Satin oiled burled oxblood-mahogany playfield vs honed Emperador stone outer bezel rim (zero plastic hotspot!)
             float isStoneR = smoothstep(0.398, 0.415, length(vPlayfieldDapplePos.xz));
             float burlR = pfNoise(vPlayfieldDapplePos.xz * 20.0 + vec2(2.3, 5.1));
             roughnessFactor = mix(mix(0.52, 0.62, burlR), 0.64, isStoneR);
           } else if (abs(uPlayfieldWorldMode - 5.0) < 0.4) {
             // Rich dead-matte pebbled tobacco saddle-leather booth inset
             roughnessFactor = 0.85;
           } else if (abs(uPlayfieldWorldMode - 6.0) < 0.4) {
             // Authentic tactile woven British racing-emerald wool baize (dead-matte wool nap!)
             roughnessFactor = 0.93;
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
             vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
             mapN.xy *= normalScale * (uDappleStrength > 0.01 ? 0.56 : 1.0);
             normal = normalize( tbn * mapN );
           #elif defined( USE_BUMPMAP )
             normal = perturbNormalArb( - vViewPosition, normal, dHdxy_fwd(), faceDirection );
           #endif`,
        );
    };
    mat.customProgramCacheKey = () => 'playfield-sun-dapple-v10';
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
             totalEmissiveRadiance += vec3(0.06, 0.28, 0.32) * caust * isRim * upFacing * tankSide;
           }`,
        );
    };
    mat.customProgramCacheKey = () => 'metal-caustic-sheen-v1';
    mat.needsUpdate = true;
  }

  private ensureAquariumDialShader(mat: THREE.MeshStandardMaterial): void {
    if (this.metalCausticHookedMaterials.has(mat)) return;
    this.metalCausticHookedMaterials.add(mat);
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
             // Crisp engraved Art-Deco nautical compass/chronometer rose dial at (-0.285, -0.275), r = 0.0255m!
             vec2 dl = (vDialWorldPos.xz - vec2(-0.285, -0.275)) / 0.0255;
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
             float rD2 = length((vDialWorldPos.xz - vec2(-0.285, -0.275)) / 0.0255);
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
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
           if (abs(uIndoorWoodMode - 2.0) < 0.4) {
             // Calm hand-rubbed satin oiled honey-walnut planks & matte painted cream chairs (eliminates blown-out white plank glare on right orbit!)
             roughnessFactor = clamp(max(roughnessFactor, 0.64), 0.62, 0.88);
           } else if (abs(uIndoorWoodMode - 3.0) < 0.4) {
             // Art-Deco walnut gallery chair frames & matte deep-teal leather upholstery
             roughnessFactor = clamp(max(roughnessFactor, 0.56), 0.56, 0.78);
           } else if (abs(uIndoorWoodMode - 4.0) < 0.4) {
             // Carved conservatory oxblood-mahogany chairs & warm matte Chesterfield leather
             roughnessFactor = clamp(max(roughnessFactor, 0.56), 0.56, 0.80);
           } else if (abs(uIndoorWoodMode - 5.0) < 0.4) {
             // French-polished walnut Pullman booth chassis & matte emerald velvet railway chairs
             roughnessFactor = clamp(max(roughnessFactor, 0.50), 0.50, 0.84);
           } else if (abs(uIndoorWoodMode - 6.0) < 0.4) {
             // Regency walnut club chassis, matte tufted saddle-leather bolster & deep emerald club chairs
             roughnessFactor = clamp(max(roughnessFactor, 0.54), 0.54, 0.82);
           }`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
           if (abs(uIndoorWoodMode - 5.0) < 0.4 && vIndoorWoodPos.y > 0.092) {
             // Glowing backlit pleated amber-silk Pullman table lamp shade at (+0.360, -0.255)!
             vec2 ld = vIndoorWoodPos.xz - vec2(0.360, -0.255);
             if (length(ld) < 0.068) {
               float ang = atan(ld.y, ld.x);
               float pleats = 0.82 + 0.18 * sin(ang * 24.0);
               float coreGlow = 1.0 - smoothstep(0.115, 0.168, vIndoorWoodPos.y);
               float breath = 0.90 + 0.10 * sin(uIndoorWoodTime * 2.1);
               totalEmissiveRadiance += vec3(0.95, 0.56, 0.16) * pleats * (0.48 + 0.52 * coreGlow) * breath;
             }
           } else if (abs(uIndoorWoodMode - 6.0) < 0.4 && vIndoorWoodPos.y > 0.006 && vIndoorWoodPos.y < 0.048) {
             // Warm glowing backlit beeswax votive candle inside crystal holder at (-0.310, -0.200)!
             vec2 vd = vIndoorWoodPos.xz - vec2(-0.310, -0.200);
             if (length(vd) < 0.022) {
               float topGlow = smoothstep(0.012, 0.041, vIndoorWoodPos.y);
               float flk = 0.84 + 0.16 * sin(uIndoorWoodTime * 8.6);
               totalEmissiveRadiance += vec3(0.92, 0.54, 0.16) * (0.30 + 0.70 * topGlow) * flk;
             }
           }`,
        );
    };
    mat.customProgramCacheKey = () => 'indoor-wood-satin-v2';
    mat.needsUpdate = true;
  }

  private ensurePullmanCupShader(mat: THREE.MeshStandardMaterial): void {
    if (this.metalCausticHookedMaterials.has(mat)) return;
    this.metalCausticHookedMaterials.add(mat);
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
           if (abs(uPullCupMode - 5.0) < 0.4 && vPullCupPos.y > 0.001) {
             // Authentic Orient-Express Art-Deco Filigree Brass Podstakannik Tea-Glass Holder at (-0.360, -0.255)
             vec2 cd = vPullCupPos.xz - vec2(-0.360, -0.255);
             float rCup = length(cd);
             if (rCup < 0.058) {
               float angC = atan(cd.y, cd.x);
               float flutes = 0.78 + 0.22 * cos(angC * 16.0);
               float filigreeArch = 0.84 + 0.16 * sin(angC * 8.0 + vPullCupPos.y * 120.0);
               vec3 antiqueBrass = vec3(0.72, 0.53, 0.22) * flutes * filigreeArch;
               if (vPullCupPos.y < 0.011 || vPullCupPos.y > 0.048) {
                 // Burnished hammered gold-brass foot ring & rolled upper bezel lip
                 diffuseColor.rgb = vec3(0.78, 0.59, 0.26) * (0.90 + 0.10 * cos(angC * 12.0));
               } else {
                 // Midnight-navy railway enamel collar band framed by twin gold pinstripes
                 float navyBand = smoothstep(0.030, 0.032, vPullCupPos.y) * (1.0 - smoothstep(0.042, 0.044, vPullCupPos.y));
                 float goldBeadA = exp(-pow((vPullCupPos.y - 0.029) / 0.0014, 2.0));
                 float goldBeadB = exp(-pow((vPullCupPos.y - 0.045) / 0.0014, 2.0));
                 vec3 holder = mix(antiqueBrass, vec3(0.07, 0.13, 0.26) * flutes, navyBand * 0.88);
                 holder = mix(holder, vec3(0.86, 0.68, 0.30), clamp(goldBeadA + goldBeadB, 0.0, 1.0) * 0.92);
                 diffuseColor.rgb = holder;
               }
             }
           }`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
           if (abs(uPullCupMode - 5.0) < 0.4 && vPullCupPos.y > 0.001 && length(vPullCupPos.xz - vec2(-0.360, -0.255)) < 0.058) {
             roughnessFactor = 0.23;
           }`,
        )
        .replace(
          '#include <metalnessmap_fragment>',
          `#include <metalnessmap_fragment>
           if (abs(uPullCupMode - 5.0) < 0.4 && vPullCupPos.y > 0.001 && length(vPullCupPos.xz - vec2(-0.360, -0.255)) < 0.058) {
             float navyM = smoothstep(0.030, 0.032, vPullCupPos.y) * (1.0 - smoothstep(0.042, 0.044, vPullCupPos.y));
             metalnessFactor = mix(0.86, 0.18, navyM);
           }`,
        );
    };
    mat.customProgramCacheKey = () => 'pullman-podstakannik-brass-v2';
    mat.needsUpdate = true;
  }

  private ensurePullmanTeaGlassShader(mat: THREE.MeshStandardMaterial): void {
    if (this.metalCausticHookedMaterials.has(mat)) return;
    this.metalCausticHookedMaterials.add(mat);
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
           if (abs(uPullGlassMode - 5.0) < 0.4 && vPullGlassPos.y > 0.004) {
             vec2 gd = vPullGlassPos.xz - vec2(-0.360, -0.255);
             float rG = length(gd);
             if (rG < 0.052) {
               float angG = atan(gd.y, gd.x);
               float facets = 0.72 + 0.28 * pow(abs(cos(angG * 6.0)), 1.6);
               // Rich translucent Darjeeling amber tea filling glass up to y=0.072m + crisp crystal rim above
               float teaFill = 1.0 - smoothstep(0.068, 0.074, vPullGlassPos.y);
               float meniscus = exp(-pow((vPullGlassPos.y - 0.071) / 0.0022, 2.0));
               float rimEdge = smoothstep(0.080, 0.088, vPullGlassPos.y);
               vec3 amberTea = mix(vec3(0.46, 0.16, 0.04), vec3(0.84, 0.42, 0.11), facets * 0.75 + meniscus * 0.45);
               vec3 clearCrystal = vec3(0.88, 0.90, 0.86) * (0.78 + 0.22 * facets);
               diffuseColor.rgb = mix(clearCrystal, amberTea, teaFill);
               diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.98, 0.80, 0.42), meniscus * 0.65);
               diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.96, 0.94, 0.88), rimEdge * 0.55);
               diffuseColor.a = clamp(mix(0.24, 0.72, teaFill) + meniscus * 0.22 + rimEdge * 0.18, 0.18, 0.88);
             }
           }`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
           if (abs(uPullGlassMode - 5.0) < 0.4 && vPullGlassPos.y > 0.004 && length(vPullGlassPos.xz - vec2(-0.360, -0.255)) < 0.052) {
             roughnessFactor = 0.05;
           }`,
        );
    };
    mat.customProgramCacheKey = () => 'pullman-amber-tea-glass-v1';
    mat.needsUpdate = true;
  }

  private ensureAquariumCrystalTumblerShader(mat: THREE.MeshStandardMaterial): void {
    if (this.metalCausticHookedMaterials.has(mat)) return;
    this.metalCausticHookedMaterials.add(mat);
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
             // Faceted Etched Art-Deco Crystal Water Tumbler at (+0.285, -0.275) with shimmering water meniscus!
             vec2 gd = vGlassWorldPos.xz - vec2(0.285, -0.275);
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
    if (this.metalCausticHookedMaterials.has(mat)) return;
    this.metalCausticHookedMaterials.add(mat);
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
           if (abs(uWaxMode - 4.0) < 0.4 && vWaxWorldPos.y > 0.014 && vWaxWorldPos.y < 0.056) {
             if (length(vWaxWorldPos.xz - vec2(-0.295, -0.215)) < 0.020) {
               float topW = smoothstep(0.022, 0.052, vWaxWorldPos.y);
               float flk = 0.84 + 0.16 * sin(uWaxTime * 9.8);
               totalEmissiveRadiance += vec3(0.94, 0.56, 0.16) * (0.28 + 0.72 * topW) * flk;
             }
           }`,
        );
    };
    mat.customProgramCacheKey = () => 'conservatory-wax-glow-v1';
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
           varying vec3 vParkWoodLocalPos;
           varying vec3 vParkWoodNormal;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           vec3 pwWpInit = (modelMatrix * vec4(transformed, 1.0)).xyz;
           if (uParkWoodActive > 0.5 && pwWpInit.y > -0.001 && abs(pwWpInit.x) < 0.455 && abs(pwWpInit.z) < 0.365) {
             bool isBoltV = abs(abs(pwWpInit.x) - 0.422) < 0.012 && pwWpInit.y < 0.0042;
             bool hideWestProp = uHideParkCornerProps.x > 0.5 && !isBoltV && length(pwWpInit.xz - vec2(-0.365, -0.275)) < 0.095;
             bool hideEastProp = uHideParkCornerProps.y > 0.5 && !isBoltV && (length(pwWpInit.xz - vec2(0.294, -0.332)) < 0.038 || length(pwWpInit.xz - vec2(0.370, -0.305)) < 0.055);
             if (hideWestProp || hideEastProp) {
               transformed.y = -0.024;
               pwWpInit = (modelMatrix * vec4(transformed, 1.0)).xyz;
             }
           }
           vParkWoodLocalPos = transformed;
           vParkWoodWorldPos = pwWpInit;
           vParkWoodNormal = normalize(mat3(modelMatrix) * objectNormal);`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uParkWoodTime;
           uniform float uParkWoodActive;
           varying vec3 vParkWoodWorldPos;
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
             gPropIsAboveTable = (uParkWoodActive > 0.5 && vParkWoodWorldPos.y > 0.0008 && abs(vParkWoodWorldPos.x) < 0.455 && abs(vParkWoodWorldPos.z) < 0.365) ? 1.0 : 0.0;
             gIsNonWoodPart = (gPropIsAboveTable > 0.5 || (uParkWoodActive > 0.5 && vParkWoodWorldPos.y < -0.714)) ? 1.0 : 0.0;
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
               vec3 wp = vParkWoodWorldPos;
               vec2 xz = wp.xz;
               float dThermos = length(xz - vec2(0.294, -0.332));
               float dMug = length(xz - vec2(0.370, -0.305));
               float dCompass = length(xz - vec2(-0.365, -0.275));

               if (abs(xz.x) > 0.405 && wp.y < 0.0055) {
                 // Hammered bronze carriage bolts
                 gPropKind = 1.0;
               } else if (dCompass < 0.090) {
                 if (wp.y < 0.0085) {
                   // Folded forest tartan wool cloth: subtle woven plaid threads
                   gPropKind = 5.0;
                   vec2 tc = (xz - vec2(-0.365, -0.275)) * 110.0;
                   float stripeA = smoothstep(0.65, 0.92, abs(sin(tc.x)));
                   float stripeB = smoothstep(0.65, 0.92, abs(sin(tc.y)));
                   float goldThread = smoothstep(0.92, 0.99, abs(sin(tc.x * 0.5 + 0.4))) + smoothstep(0.92, 0.99, abs(sin(tc.y * 0.5 + 0.4)));
                   diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.55, 0.72, 0.65), (stripeA + stripeB) * 0.26);
                   diffuseColor.rgb += vec3(0.14, 0.09, 0.02) * min(1.0, goldThread) * 0.35;
                 } else if (dCompass < 0.0242 && wp.y > 0.021 && vParkWoodNormal.y > 0.65) {
                   // Ivory compass dial face + crisp engraved rose lines & blued needle!
                   gPropKind = 8.0;
                   vec2 dl = (xz - vec2(-0.365, -0.275)) / 0.0235;
                   float rDial = length(dl);
                   float ring = smoothstep(0.76, 0.82, rDial) * (1.0 - smoothstep(0.86, 0.92, rDial));
                   float crossHair = (1.0 - smoothstep(0.02, 0.07, abs(dl.x))) * step(rDial, 0.78)
                                   + (1.0 - smoothstep(0.02, 0.07, abs(dl.y))) * step(rDial, 0.78);
                   float needleN = (1.0 - smoothstep(0.03, 0.11, abs(dl.x * 0.8 + dl.y * 0.6))) * step(0.0, -dl.y * 0.8 + dl.x * 0.6) * step(rDial, 0.68);
                   diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.08, 0.06, 0.04), clamp(ring * 0.75 + crossHair * 0.42, 0.0, 0.85));
                   diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.52, 0.06, 0.04), needleN * 0.88);
                 } else {
                   // Antique brass compass bezel & bow ring
                   gPropKind = 1.0;
                 }
               } else if (dThermos < 0.042) {
                 // Handcrafted Heritage Park Thermos: fluted antique-brass cup cap + porous cork stopper ring + woven Scottish tartan enamel barrel + hammered brass base!
                 float angT = atan(xz.y + 0.332, xz.x - 0.294);
                 if (wp.y > 0.098) {
                   // Burnished fluted antique-brass drinking cup cap with vertical grip flutes
                   gPropKind = 1.0;
                   float flutes = 0.86 + 0.14 * cos(angT * 18.0);
                   float capRing = 1.0 - 0.22 * exp(-pow((wp.y - 0.114) / 0.0022, 2.0));
                   diffuseColor.rgb = vec3(0.62, 0.45, 0.19) * flutes * capRing;
                 } else if (wp.y > 0.088) {
                   // Warm speckled natural cork collar stopper ring
                   gPropKind = 6.0;
                   float corkGrain = pwHash(floor(vec2(angT * 42.0, wp.y * 420.0)));
                   diffuseColor.rgb = vec3(0.46, 0.31, 0.17) * (0.80 + 0.32 * corkGrain);
                 } else if (wp.y < 0.022) {
                   // Ribbed weathered antique-brass bottom bumper foot
                   gPropKind = 1.0;
                   float baseRib = 0.88 + 0.12 * sin(wp.y * 480.0);
                   diffuseColor.rgb = vec3(0.48, 0.34, 0.15) * baseRib;
                 } else {
                   // Woven heritage Scottish tartan enamel wrap (deep forest green, burgundy red & woven gold overcheck!) with embossed horizontal barrel ribs
                   gPropKind = 5.0;
                   gThermosLeatherBlend = 0.55;
                   float tx = fract(angT * 2.5465);
                   float ty = fract((wp.y - 0.022) * 32.0);
                   float bandX = smoothstep(0.18, 0.24, tx) * (1.0 - smoothstep(0.48, 0.54, tx));
                   float bandY = smoothstep(0.18, 0.24, ty) * (1.0 - smoothstep(0.48, 0.54, ty));
                   float goldX = smoothstep(0.70, 0.74, tx) * (1.0 - smoothstep(0.76, 0.80, tx));
                   float goldY = smoothstep(0.70, 0.74, ty) * (1.0 - smoothstep(0.76, 0.80, ty));
                   float twill = 0.92 + 0.08 * sin((angT * 36.0 + wp.y * 540.0));
                   vec3 tartanBase = vec3(0.08, 0.21, 0.13);
                   vec3 tartanCrimson = vec3(0.44, 0.07, 0.08);
                   vec3 tartanNavy = vec3(0.06, 0.10, 0.18);
                   vec3 colT = mix(tartanBase, tartanCrimson, clamp(bandX * 0.72 + bandY * 0.72, 0.0, 1.0));
                   colT = mix(colT, tartanNavy, bandX * bandY * 0.65);
                   colT = mix(colT, vec3(0.72, 0.56, 0.20), clamp(goldX + goldY, 0.0, 1.0) * 0.82);
                   float collarGroove = 1.0 - 0.28 * (exp(-pow((wp.y - 0.025) / 0.0016, 2.0)) + exp(-pow((wp.y - 0.085) / 0.0016, 2.0)));
                   float barrelRib = 0.94 + 0.06 * sin(wp.y * 340.0);
                   diffuseColor.rgb = colT * twill * collarGroove * barrelRib;
                 }
               } else if (dMug < 0.074) {
                 if (wp.y < 0.0040) {
                   // Porous cork coaster
                   gPropKind = 6.0;
                   float grain = pwHash(floor(xz * 260.0));
                   diffuseColor.rgb *= 0.84 + 0.26 * grain;
                 } else if (wp.y > 0.051 && wp.y < 0.059 && dMug < 0.0282 && vParkWoodNormal.y > 0.65) {
                   // Glossy hot black coffee surface with warm golden meniscus rim sheen!
                   gPropKind = 7.0;
                   float meniscus = smoothstep(0.020, 0.0272, dMug);
                   diffuseColor.rgb += vec3(0.085, 0.048, 0.018) * meniscus;
                 } else if (wp.y > 0.0608 && dMug > 0.0274) {
                   // Rolled brushed-steel enamel mug rim
                   gPropKind = 2.0;
                 } else {
                   // Glossy hand-speckled ceramic camp mug (smooth fwidth-antialiased organic enamel flecks — zero 1px salt noise!)
                   gPropKind = 3.0;
                   float angM = atan(xz.y + 0.305, xz.x - 0.370);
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
                 float underSeatDip = 1.0 - 0.28 * isChairZone * exp(-pow((wp.y + 0.378) / 0.068, 2.0)) * (1.0 - smoothstep(0.25, 0.75, vParkWoodNormal.y));
                 float underTableShad = 1.0 - 0.28 * smoothstep(-0.32, -0.06, wp.y) * (1.0 - smoothstep(0.32, 0.56, abs(wp.x))) * (1.0 - smoothstep(0.26, 0.44, abs(wp.z)));
                 float slatSunEdge = smoothstep(0.48, 0.94, dot(normalize(vParkWoodNormal), normalize(vec3(0.41, 0.85, -0.32))));
                 diffuseColor.rgb *= vec3(1.12, 1.06, 0.96) * mix(0.62, 1.0, floorAo) * underSeatDip * underTableShad;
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
               mapN.xy *= normalScale * (uParkWoodActive > 0.5 ? 0.44 : 1.0);
               normal = normalize( tbn * mapN );
             }
           #elif defined( USE_BUMPMAP )
             if (gIsNonWoodPart < 0.5) {
               normal = perturbNormalArb( - vViewPosition, normal, dHdxy_fwd(), faceDirection );
             }
           #endif`,
        );
    };
    mat.customProgramCacheKey = () => 'park-wood-props-v5';
    mat.needsUpdate = true;
  }

  private isCompactMobile(): boolean {
    const shortEdge =
      typeof window !== 'undefined'
        ? Math.min(window.innerWidth || 1280, window.innerHeight || 800)
        : 800;
    return shortEdge < 500;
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

    const dim = this.isCompactMobile() ? 256 : 512;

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
        const rc = document.createElement('canvas');
        rc.width = dim;
        rc.height = dim;
        const rctx = rc.getContext('2d')!;
        rctx.drawImage(roughImg, 0, 0, dim, dim);
        const rData = rctx.getImageData(0, 0, dim, dim).data;

        const ac = document.createElement('canvas');
        ac.width = dim;
        ac.height = dim;
        const actx = ac.getContext('2d')!;
        const img = actx.createImageData(dim, dim);
        const height = new Float32Array(dim * dim);

        for (let y = 0; y < dim; y += 1) {
          const v = y / dim;
          for (let x = 0; x < dim; x += 1) {
            const u = x / dim;
            const o = (y * dim + x) * 4;
            const pore = rData[o] / 255;
            const wave = fbmTileable(u, v, 6, 3, 17) * 0.07;
            const streak = fbmTileable(u * 0.35, v * 2.6 + wave, 14, 4, 19);
            const fine = valueNoiseTileable(u * 128, v * 32, 128, 29);
            const hVal = streak * 0.54 + fine * 0.24 + (1.0 - pore) * 0.22;
            height[y * dim + x] = hVal;
            const lum = Math.max(0.66, Math.min(1.02, 0.87 + (streak - 0.5) * 0.14 + (0.5 - pore) * 0.08));
            img.data[o] = Math.min(255, Math.round(lum * spec.warmth[0] * 255));
            img.data[o + 1] = Math.min(255, Math.round(lum * spec.warmth[1] * 255));
            img.data[o + 2] = Math.min(255, Math.round(lum * spec.warmth[2] * 255));
            img.data[o + 3] = 255;
          }
        }
        actx.putImageData(img, 0, 0);
        newMap = new THREE.CanvasTexture(ac);
        configureTiledTexture(newMap, true, this.maxAnisotropy, 2.0, 2.0);
        newNormal = buildNormalFromHeight(height, dim, 1.45, this.maxAnisotropy, 2.0, 2.0);
      } else if (albedoImg && normalImg) {
        const repX = spec.repeat ? spec.repeat[0] : 2.0;
        const repY = spec.repeat ? spec.repeat[1] : 2.0;
        const mobileCompact = this.isCompactMobile();
        const outW = spec.preserveColor
          ? mobileCompact
            ? 512
            : Math.min(1024, Math.max(dim, albedoImg.naturalWidth || dim))
          : dim;
        const outH = spec.preserveColor
          ? mobileCompact
            ? 256
            : Math.min(512, Math.max(dim >> 1, albedoImg.naturalHeight || dim))
          : dim;
        const ac = document.createElement('canvas');
        ac.width = outW;
        ac.height = outH;
        const actx = ac.getContext('2d')!;
        actx.drawImage(albedoImg, 0, 0, outW, outH);
        if (!spec.preserveColor) {
          // Luminance-normalize curated 1K photographic albedo around 0.88 neutral so deep GLB vertexColors stay calm & high-contrast!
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
            const norm = Math.max(0.64, Math.min(1.04, 0.88 + (lum - meanLum) * spec.contrast));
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
        nc.getContext('2d')!.drawImage(normalImg, 0, 0, outW, outH);
        newNormal = new THREE.CanvasTexture(nc);
        configureTiledTexture(newNormal, false, this.maxAnisotropy, repX, repY);
      } else {
        return;
      }

      let newRough: THREE.CanvasTexture | null = null;
      if (roughImg) {
        const rc = document.createElement('canvas');
        rc.width = Math.max(128, dim >> 1);
        rc.height = Math.max(128, dim >> 1);
        rc.getContext('2d')!.drawImage(roughImg, 0, 0, rc.width, rc.height);
        newRough = new THREE.CanvasTexture(rc);
        configureTiledTexture(newRough, false, this.maxAnisotropy, 2.0, 2.0);
      }

      const oldMap = targetSet.map;
      const oldNormal = targetSet.normalMap;
      const oldRough = targetSet.roughnessMap;
      targetSet.map = newMap;
      targetSet.normalMap = newNormal;
      targetSet.roughnessMap = newRough;

      const mats = this.boundMaterials.get(kind);
      if (mats) {
        for (const mat of mats) {
          const definesChanged =
            Boolean(mat.map) !== Boolean(newMap) ||
            Boolean(mat.normalMap) !== Boolean(newNormal) ||
            (Boolean(newRough) && !mat.roughnessMap);
          mat.map = newMap;
          mat.normalMap = newNormal;
          if (newRough) mat.roughnessMap = newRough;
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
        return 'pebbled_leather';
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
          if (playfieldKind === 'park_cedar') {
            this.ensureParkWoodAndPropsShader(mat);
          } else {
            this.ensureIndoorWoodRoughnessShader(mat);
          }
        } else if (mat.name === 'MasterMetallicPBR') {
          this.bindMat('brushed_metal', mat, metal);
          if (playfieldKind === 'veined_slate') {
            this.ensureMetalCausticSheenShader(mat);
          } else if (playfieldKind === 'pebbled_leather') {
            this.ensurePullmanCupShader(mat);
          }
        } else if (mat.name === 'MasterPlayfieldPBR') {
          this.bindMat(playfieldKind, mat, playfield);
          this.ensurePlayfieldSunDappleShader(mat);
        } else if (mat.name === 'MasterFabricLeatherPBR') {
          this.bindMat('pebbled_leather', mat, leather);
        } else if (mat.name === 'MasterSmoothPBR') {
          this.bindMat('smooth_ceramic', mat, smooth);
          if (playfieldKind === 'veined_slate') {
            this.ensureAquariumDialShader(mat);
          } else if (playfieldKind === 'burled_wood') {
            this.ensureConservatoryWaxGlowShader(mat);
          } else if (playfieldKind === 'pebbled_leather') {
            this.ensurePullmanCupShader(mat);
          }
        } else if (mat.name === 'MasterStonePBR') {
          this.bindMat('honed_stone', mat, stone);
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
          mat.envMapIntensity = 1.3;
          mat.depthWrite = false;
          mat.forceSinglePass = true;
          if (playfieldKind === 'veined_slate') {
            this.ensureAquariumCrystalTumblerShader(mat);
          } else if (playfieldKind === 'pebbled_leather') {
            this.ensurePullmanTeaGlassShader(mat);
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

    const size = this.isCompactMobile() ? 256 : 512;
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
          // Honed 1920s Art Deco deep petrol-slate terrazzo slabs with subtle dark bronze hairline joints (zero bright grid glare!)
          baseRoughness = 0.34;
          baseMetalness = 0.08;
          normalStrength = 1.35;
          normalScale = 0.20;
          repeat = 3.2;

          const su = u % 1;
          const sv = v % 1;
          const edge = Math.min(su, 1 - su, sv, 1 - sv);
          const jointLine = 1.0 - smoothstep(0.005, 0.015, edge);

          const cloud = fbmTileable(u, v, 6, 4, 149);
          const chipA = Math.pow(valueNoiseTileable(u * 48, v * 48, 48, 157), 3.2);
          const chipB = Math.pow(valueNoiseTileable(u * 72, v * 72, 72, 163), 3.8);

          const tr = lerp(14, 27, cloud) + chipA * 14 + chipB * 22;
          const tg = lerp(27, 47, cloud) + chipA * 20 + chipB * 24;
          const tb = lerp(34, 56, cloud) + chipA * 22 + chipB * 18;

          r = lerp(tr, 62, jointLine * 0.36);
          g = lerp(tg, 58, jointLine * 0.36);
          b = lerp(tb, 44, jointLine * 0.36);
          hVal = 0.52 + cloud * 0.08 + chipA * 0.03 - jointLine * 0.08;
          rough = lerp(0.34, 0.24, jointLine);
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

          r = lerp(52, 86, grain) * blockTone * parityLift * seamShade;
          g = lerp(30, 51, grain) * blockTone * parityLift * seamShade;
          b = lerp(18, 32, grain) * blockTone * parityLift * seamShade;
          hVal = 0.42 + seam * 0.28 + grain * 0.09;
          rough = lerp(0.54, 0.32, seam);
        } else {
          // kitchen_morning (warm sunlit honey-oak planks) & conservatory_hearth (aged dark English oak planks)
          const isKitchen = worldId === 'kitchen_morning';
          baseRoughness = isKitchen ? 0.46 : 0.42;
          baseMetalness = 0.03;
          normalStrength = 1.75;
          normalScale = 0.30;
          repeat = 4.8;

          // Lengthwise floorboards running along Z (vertical in texture V) with staggered end joints!
          const planksAcross = 6;
          const pF = u * planksAcross;
          const pIdx = Math.floor(pF);
          const pu = pF - pIdx;
          const vShift = hash2d(pIdx, 3, 41);
          const bF = (v + vShift) * 2.0;
          const bIdx = Math.floor(bF);
          const pv = bF - bIdx;

          const sideSeam = smoothstep(0.0, 0.045, pu) * smoothstep(0.0, 0.045, 1.0 - pu);
          const endSeam = smoothstep(0.0, 0.018, pv) * smoothstep(0.0, 0.018, 1.0 - pv);
          const seam = sideSeam * endSeam;

          const boardTone = lerp(0.85, 1.15, hash2d(pIdx, bIdx % 2, 53));
          const grain = fbmTileable(u * 2.4, v * 0.45, 12, 4, 61);
          const pores = valueNoiseTileable(u * 96, v * 32, 96, 67);
          const seamShade = 0.58 + 0.42 * seam;

          if (isKitchen) {
            r = lerp(84, 128, grain * 0.78 + pores * 0.22) * boardTone * seamShade;
            g = lerp(54, 84, grain * 0.78 + pores * 0.22) * boardTone * seamShade;
            b = lerp(32, 50, grain * 0.78 + pores * 0.22) * boardTone * seamShade;
          } else {
            r = lerp(58, 92, grain * 0.78 + pores * 0.22) * boardTone * seamShade;
            g = lerp(34, 55, grain * 0.78 + pores * 0.22) * boardTone * seamShade;
            b = lerp(21, 35, grain * 0.78 + pores * 0.22) * boardTone * seamShade;
          }
          hVal = 0.40 + seam * 0.30 + grain * 0.10;
          rough = lerp(0.66, baseRoughness - 0.04, seam);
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
        let newMap: THREE.Texture;
        let newNormal: THREE.Texture;
        if (this.isCompactMobile()) {
          const fc = document.createElement('canvas');
          fc.width = 768;
          fc.height = 384;
          const fctx = fc.getContext('2d')!;
          fctx.imageSmoothingEnabled = true;
          fctx.imageSmoothingQuality = 'high';
          fctx.drawImage(albedoImg, 0, 0, 768, 384);
          newMap = new THREE.CanvasTexture(fc);
          const fn = document.createElement('canvas');
          fn.width = 768;
          fn.height = 384;
          const fnctx = fn.getContext('2d')!;
          fnctx.imageSmoothingEnabled = true;
          fnctx.imageSmoothingQuality = 'high';
          fnctx.drawImage(normalImg, 0, 0, 768, 384);
          newNormal = new THREE.CanvasTexture(fn);
        } else {
          newMap = new THREE.Texture(albedoImg);
          newNormal = new THREE.Texture(normalImg);
        }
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

    const w = this.isCompactMobile() ? 256 : 512;
    const h = this.isCompactMobile() ? 192 : 384;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d')!;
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
    }

    // Subtle aged-linen short warp fringe along left & right ends
    ctx.strokeStyle = 'rgba(116, 102, 82, 0.46)';
    ctx.lineWidth = 1.2;
    for (let fy = bodyY + 3; fy < bodyY + bodyH - 3; fy += 4) {
      ctx.beginPath();
      ctx.moveTo(2, fy);
      ctx.lineTo(bodyX, fy);
      ctx.moveTo(bodyX + bodyW, fy);
      ctx.lineTo(w - 2, fy);
      ctx.stroke();
    }

    // Woven wool pile slub micro-grain so the rug never looks like flat vector paint
    const idata = ctx.getImageData(0, 0, w, h);
    const d = idata.data;
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const o = (y * w + x) * 4;
        if (d[o + 3] === 0) continue;
        const n = hash2d(x, y, 313);
        const knot = 0.88 + n * 0.22;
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
    const ctx = c.getContext('2d')!;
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
      for (const sx of [-0.45, 0.0, 0.45]) {
        stampBlob(sx, -0.78, 0.26, 0.24, 0.38);
      }
    } else if (worldId === 'aquarium_slate') {
      stampBlob(0.0, 0.0, 0.48, 0.48, 0.68);
      for (const ang of [-2.18, -Math.PI * 0.5, -0.96]) {
        stampBlob(Math.cos(ang) * 0.80, Math.sin(ang) * 0.80, 0.28, 0.26, 0.44);
      }
    } else if (worldId === 'conservatory_hearth') {
      stampBlob(0.0, 0.0, 0.54, 0.54, 0.64);
      for (let i = 0; i < 4; i += 1) {
        const la = i * (Math.PI * 0.5) + Math.PI * 0.25;
        stampBlob(Math.cos(la) * 0.49, Math.sin(la) * 0.49, 0.13, 0.13, 0.60);
      }
      for (const sx of [-0.46, 0.0, 0.46]) {
        stampBlob(sx, -0.78, 0.27, 0.25, 0.42);
      }
    } else if (worldId === 'pullman_express') {
      for (const px of [-0.48, 0.48]) {
        stampBlob(px, 0.0, 0.25, 0.25, 0.66);
      }
      stampBlob(0.0, -0.73, 0.86, 0.28, 0.56);
    } else if (worldId === 'velvet_club') {
      for (const px of [-0.44, 0.44]) {
        stampBlob(px, -0.02, 0.34, 0.34, 0.62);
      }
      for (const sx of [-0.46, 0.0, 0.46]) {
        stampBlob(sx, -0.74, 0.28, 0.26, 0.44);
      }
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter;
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
    const ctx = c.getContext('2d')!;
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
