import * as THREE from 'three';
import type { CanonicalWorldId } from '../../core/types';

export type PbrSurfaceKind =
  | 'wood_grain'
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
}

const CURATED_PBR_SETS: Partial<Record<PbrSurfaceKind, CuratedPbrAssetUrls>> = {
  wood_grain: {
    // Blend fine micro-pore roughness/normal from curated walnut set over straight linear heartwood grain (zero giant burl eyes on straight planks!)
    roughness: './textures/walnut_wood_roughness.png',
    contrast: 0.42,
    warmth: [1.03, 0.99, 0.94],
    linearGrainBlend: true,
  },
  burled_wood: {
    albedo: './textures/walnut_wood.jpg',
    normal: './textures/walnut_wood_normal.png',
    roughness: './textures/walnut_wood_roughness.png',
    contrast: 0.44,
    warmth: [1.04, 0.98, 0.94],
  },
  brushed_metal: {
    albedo: './textures/antique_brass.jpg',
    normal: './textures/antique_brass_normal.png',
    roughness: './textures/antique_brass_roughness.png',
    contrast: 0.45,
    warmth: [1.02, 1.0, 0.96],
  },
  linen_weave: {
    albedo: './textures/card_linen.jpg',
    normal: './textures/card_linen_normal.png',
    roughness: './textures/card_linen_roughness.png',
    contrast: 0.42,
    warmth: [0.99, 1.01, 0.99],
  },
  wool_baize: {
    albedo: './textures/felt_baize_neutral.jpg',
    normal: './textures/felt_baize_normal.png',
    roughness: './textures/felt_baize_roughness.png',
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
        // Straight planed linear timber grain for wood_grain (and initial fallback for burled_wood)
        roughness = kind === 'burled_wood' ? 0.66 : 0.78;
        normalStrength = 1.6;
        normalScale = kind === 'burled_wood' ? 0.16 : 0.20;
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
  private rugCache = new Map<CanonicalWorldId, THREE.CanvasTexture>();
  private contactShadowCache = new Map<CanonicalWorldId, THREE.CanvasTexture>();
  private floorCache = new Map<string, THREE.CanvasTexture>();
  private readonly maxAnisotropy: number;
  private disposed = false;

  constructor(maxAnisotropy = 4) {
    this.maxAnisotropy = Math.max(1, maxAnisotropy);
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
        // Luminance-normalize curated 1K photographic albedo around 0.88 neutral so deep GLB vertexColors stay calm & high-contrast!
        const ac = document.createElement('canvas');
        ac.width = dim;
        ac.height = dim;
        const actx = ac.getContext('2d')!;
        actx.drawImage(albedoImg, 0, 0, dim, dim);
        const idata = actx.getImageData(0, 0, dim, dim);
        const d = idata.data;
        let sumLum = 0;
        const nPx = dim * dim;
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

        newMap = new THREE.CanvasTexture(ac);
        configureTiledTexture(newMap, true, this.maxAnisotropy, 2.0, 2.0);

        const nc = document.createElement('canvas');
        nc.width = dim;
        nc.height = dim;
        nc.getContext('2d')!.drawImage(normalImg, 0, 0, dim, dim);
        newNormal = new THREE.CanvasTexture(nc);
        configureTiledTexture(newNormal, false, this.maxAnisotropy, 2.0, 2.0);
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
          mat.map = newMap;
          mat.normalMap = newNormal;
          if (newRough) mat.roughnessMap = newRough;
          mat.needsUpdate = true;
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
        return 'wood_grain';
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
    const wood = this.getPair('wood_grain');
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

        if (mat.name === 'MasterWoodPBR' || mat.name === 'MasterMattePBR') {
          this.bindMat('wood_grain', mat, wood);
        } else if (mat.name === 'MasterMetallicPBR') {
          this.bindMat('brushed_metal', mat, metal);
        } else if (mat.name === 'MasterPlayfieldPBR') {
          this.bindMat(playfieldKind, mat, playfield);
        } else if (mat.name === 'MasterFabricLeatherPBR') {
          this.bindMat('pebbled_leather', mat, leather);
        } else if (mat.name === 'MasterSmoothPBR') {
          this.bindMat('smooth_ceramic', mat, smooth);
        } else if (mat.name === 'MasterStonePBR') {
          this.bindMat('honed_stone', mat, stone);
        } else if (mat.name === 'MasterGlassPBR') {
          mat.map = null;
          mat.normalMap = null;
          mat.transparent = true;
          mat.opacity = 0.36;
          mat.roughness = 0.04;
          mat.metalness = 0.14;
          mat.envMapIntensity = 1.5;
          mat.depthWrite = false;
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
    return this.floorPbrSet;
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
      // Rectangular Woven Persian / Heriz Library Carpet (aged claret-madder, deep indigo & muted umber-ochre)
      const isClub = worldId === 'velvet_club';
      const fieldCol = isClub ? '#381516' : '#421A17';
      const guardCol = '#171E28';
      const giltCol = '#6A502C';
      const ivoryCol = '#6E614E';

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
